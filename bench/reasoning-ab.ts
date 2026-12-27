// DeepSeek reasons before it answers unless told not to. Does the writer need that?
// Same requests, same prompts, only `reasoning_effort` differs. The order of calls is mixed, so load hits all arms alike.
// Decided before any run: turn reasoning off only if it gets no fewer requests right than today on both sets.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Effect } from 'effect';
import type { Transport } from '../src/clef.ts';
import { textForFields, writerFromSpec } from '../src/writer.ts';
import { DEFAULT_WRITER, pool, transport } from './lib.ts';
import { TEXT_CASES } from './text-cases.ts';
import { WRITER_CASES } from './writer-cases.ts';
import { scoreCase } from './writer-eval.ts';

const run = process.env.HAND_RUN ?? 'reasoning-dev';
const repeats = Number(process.env.HAND_REPEATS ?? 3);
const t = transport();
const ARMS = { today: null, low: 'low', none: 'none' } as const;
type Arm = keyof typeof ARMS;

const withEffort =
  (arm: Arm): Transport =>
  (id, body, signal) =>
    t(id, ARMS[arm] && id.includes('deepseek') ? { ...(body as object), reasoning_effort: ARMS[arm] } : body, signal);

interface Row {
  readonly set: 'writer' | 'text';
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
const jobs = Array.from({ length: repeats }, (_, repeat) =>
  [...WRITER_CASES.map((c) => ({ id: c.id, writer: c, text: null })), ...TEXT_CASES.map((c) => ({ id: c.id, writer: null, text: c }))].flatMap((c) =>
    (Object.keys(ARMS) as Arm[]).map((arm) => ({ ...c, arm, repeat })),
  ),
).flat();

await pool(jobs, 6, async (job) => {
  const tr = withEffort(job.arm);
  const write = writerFromSpec(tr, DEFAULT_WRITER);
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
    const res = await Effect.runPromise(textForFields(tr, write, { task: c.task, fields }));
    const values = Object.fromEntries(labels.map((label, i) => [label, res.fields[`field_${i}`]?.text ?? null]));
    rows.push({
      ...base,
      set: 'text',
      kind: c.kind,
      pass: labels.every((label) => {
        const want = c.fields[label] ?? null;
        const got = values[label] ?? null;
        return want ? got !== null && want.test(got) : got === null;
      }),
      values,
      usd: res.usd.clef + res.usd.clairic + res.usd.writer,
      writerMs: res.written?.ms ?? null,
      writerTokens: res.written?.outputTokens ?? 0,
    });
  } catch (e) {
    rows.push({
      ...base,
      set: job.writer ? 'writer' : 'text',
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
  (['writer', 'text'] as const).map((set) => [
    set,
    Object.fromEntries(
      (Object.keys(ARMS) as Arm[]).map((arm) => {
        const mine = rows.filter((r) => r.set === set && r.arm === arm);
        const ms = mine.flatMap((r) => (r.writerMs === null ? [] : [r.writerMs]));
        const wrong = mine.filter((r) => !r.pass).map((r) => r.id);
        return [
          arm,
          {
            n: mine.length,
            passed: mine.filter((r) => r.pass).length,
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
