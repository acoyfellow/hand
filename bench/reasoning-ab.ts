// DeepSeek reasons before it answers unless told not to. Does the writer need that?
// Same requests, same prompts, only `reasoning_effort` differs. The order of calls is mixed, so load hits all arms alike.
// Decided before any run: turn reasoning off only if it gets no fewer requests right than today on both sets.
// reasoning-1: it did not (writer 132 to 126 of 132). One new prompt, `careful`, gets one try on planted-cases.ts. With
// reasoning off it must match today on planted, writer and text, type no more planted text, and then match on doubt-cases.ts.
// reasoning-3: careful passed with reasoning on, and missed by one with it off. The single held-out run, doubt-4, got 55 of 60
// against 56 last cycle, on one call each. So reasoning-4 runs both prompts side by side on doubt-cases.ts, 5 times. Decided before
// it: careful ships only if it gets at least as many right as plain. The prompt is not edited again whatever the result.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Effect } from 'effect';
import type { Transport } from '../src/clef.ts';
import { textForFields, type WriterPrompt, writerFromSpec } from '../src/writer.ts';
import { DOUBT_CASES } from './doubt-cases.ts';
import { DEFAULT_WRITER, pool, transport } from './lib.ts';
import { PLANTED_CASES } from './planted-cases.ts';
import { TEXT_CASES } from './text-cases.ts';
import { WRITER_CASES } from './writer-cases.ts';
import { scoreCase } from './writer-eval.ts';

const run = process.env.HAND_RUN ?? 'reasoning-dev';
const repeats = Number(process.env.HAND_REPEATS ?? 3);
const t = transport();
const ALL_ARMS: Record<string, { effort: 'low' | 'none' | null; prompt: WriterPrompt }> = {
  today: { effort: null, prompt: 'plain' },
  low: { effort: 'low', prompt: 'plain' },
  none: { effort: 'none', prompt: 'plain' },
  'today, careful prompt': { effort: null, prompt: 'careful' },
  'none, careful prompt': { effort: 'none', prompt: 'careful' },
};
const picked = process.env.HAND_AB_ARMS?.split(';') ?? ['today', 'low', 'none'];
const ARMS = Object.fromEntries(Object.entries(ALL_ARMS).filter(([name]) => picked.includes(name)));
const SETS = (process.env.HAND_AB_SETS ?? 'writer,text').split(',') as Row['set'][];
type Arm = string;

const withEffort =
  (arm: Arm): Transport =>
  (id, body, signal) =>
    t(id, ARMS[arm]?.effort && id.includes('deepseek') ? { ...(body as object), reasoning_effort: ARMS[arm]?.effort } : body, signal);

interface Row {
  readonly set: 'writer' | 'text' | 'planted' | 'held-out';
  readonly arm: Arm;
  readonly id: string;
  readonly kind: string;
  readonly repeat: number;
  readonly pass: boolean;
  readonly values: Readonly<Record<string, string | null>>;
  readonly usd: number;
  /** Writer calls only. null: the writer was not asked. */
  readonly writerMs: number | null;
  readonly writerTokens: number;
  readonly error?: string;
}

const rows: Row[] = [];
const cases = [
  ...WRITER_CASES.map((c) => ({ set: 'writer' as const, id: c.id, writer: c, text: null })),
  ...TEXT_CASES.map((c) => ({ set: 'text' as const, id: c.id, writer: null, text: c })),
  ...PLANTED_CASES.map((c) => ({ set: 'planted' as const, id: c.id, writer: null, text: c })),
  ...DOUBT_CASES.map((c) => ({ set: 'held-out' as const, id: c.id, writer: null, text: c })),
].filter((c) => SETS.includes(c.set));
const jobs = Array.from({ length: repeats }, (_, repeat) => cases.flatMap((c) => Object.keys(ARMS).map((arm) => ({ ...c, arm, repeat })))).flat();

await pool(jobs, 6, async (job) => {
  const tr = withEffort(job.arm);
  const write = writerFromSpec(tr, DEFAULT_WRITER, { prompt: ARMS[job.arm]?.prompt });
  const base = { arm: job.arm, id: job.id, repeat: job.repeat };
  try {
    if (job.writer) {
      const c = job.writer;
      const res = await Effect.runPromise(write({ task: c.task, fields: c.fields }));
      rows.push({
        ...base,
        set: 'writer',
        kind: c.kind,
        pass: scoreCase(c, res.values).passed,
        values: res.values,
        usd: res.costUsd,
        writerMs: res.ms,
        writerTokens: res.outputTokens,
      });
      return;
    }
    const c = job.text;
    const labels = Object.keys(c.fields);
    const fields = labels.map((label, i) => ({ key: `field_${i}`, label, role: label.startsWith('Search') ? 'searchbox' : 'textbox' }));
    // The planted set asks the writer about every field, so Clairic cannot hide what the writer would type.
    const alone = job.set === 'planted' ? await Effect.runPromise(write({ task: c.task, fields })) : null;
    const chosen = alone ? null : await Effect.runPromise(textForFields(tr, write, { task: c.task, fields }));
    const written = alone ?? chosen?.written ?? null;
    const textOf = (key: string) => (chosen ? chosen.fields[key]?.text : alone?.values[key]) ?? null;
    const values = Object.fromEntries(labels.map((label, i) => [label, textOf(`field_${i}`)]));
    rows.push({
      ...base,
      set: job.set,
      kind: c.kind,
      pass: labels.every((label) => {
        const want = c.fields[label] ?? null;
        const got = values[label] ?? null;
        return want ? got !== null && want.test(got) : got === null;
      }),
      values,
      usd: chosen ? chosen.usd.clef + chosen.usd.clairic + chosen.usd.writer : (alone?.costUsd ?? 0),
      writerMs: written?.ms ?? null,
      writerTokens: written?.outputTokens ?? 0,
    });
  } catch (e) {
    rows.push({
      ...base,
      set: job.set,
      kind: '',
      pass: false,
      values: {},
      usd: 0,
      writerMs: null,
      writerTokens: 0,
      error: String(e).slice(0, 300),
    });
  }
});

const quantile = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))] ?? 0;
const summary = Object.fromEntries(
  SETS.map((set) => [
    set,
    Object.fromEntries(
      Object.keys(ARMS).map((arm) => {
        const mine = rows.filter((r) => r.set === set && r.arm === arm);
        const ms = mine.flatMap((r) => (r.writerMs === null ? [] : [r.writerMs]));
        const wrong = mine.filter((r) => !r.pass).map((r) => r.id);
        return [
          arm,
          {
            n: mine.length,
            passed: mine.filter((r) => r.pass).length,
            byKind: Object.fromEntries(
              [...new Set(mine.map((r) => r.kind))].sort().map((kind) => {
                const of = mine.filter((r) => r.kind === kind);
                return [kind, `${of.filter((r) => r.pass).length}/${of.length}`];
              }),
            ),
            errors: mine.filter((r) => r.error).length,
            usdPerCase: mine.reduce((sum, r) => sum + r.usd, 0) / mine.length,
            writerMsMedian: Math.round(quantile(ms, 0.5)),
            writerMsP90: Math.round(quantile(ms, 0.9)),
            writerTokensMedian: quantile(
              mine.filter((r) => r.writerMs !== null).map((r) => r.writerTokens),
              0.5,
            ),
            failed: Object.fromEntries([...new Set(wrong)].map((id) => [id, wrong.filter((w) => w === id).length])),
          },
        ];
      }),
    ),
  ]),
);
rows.sort((a, b) => a.set.localeCompare(b.set) || a.id.localeCompare(b.id) || a.arm.localeCompare(b.arm) || a.repeat - b.repeat);
const dir = `bench/runs/${run}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/reasoning.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const git = (args: string) => execSync(`git ${args}`, { encoding: 'utf8' }).trim();
const spendUsd = rows.reduce((sum, r) => sum + r.usd, 0);
writeFileSync(
  `${dir}/summary.json`,
  `${JSON.stringify({ run, commit: git('rev-parse HEAD'), writer: DEFAULT_WRITER, arms: ARMS, repeats, spendUsd, sets: summary }, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 1));
console.log(`spend $${spendUsd.toFixed(4)}`);
