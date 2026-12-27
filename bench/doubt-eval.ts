// Does asking the writer when Clairic is in doubt help on requests the cutoff was not chosen from?
// Every case gets all three model answers, then each policy is scored on the same answers.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Effect } from 'effect';
import { extract } from '../src/clairic.ts';
import { copyInstructions, needsNewText, textForFields, writerFromSpec } from '../src/writer.ts';
import { DOUBT_CASES } from './doubt-cases.ts';
import { UNSURE_TEXT } from './doubt-rule.ts';
import { DEFAULT_WRITER, pool, transport } from './lib.ts';

const run = process.env.HAND_RUN ?? 'doubt-dev';
const repeats = Number(process.env.HAND_REPEATS ?? 3);
const t = transport();

interface FieldRow {
  readonly label: string;
  readonly clairic: string | null;
  readonly doubt: number;
  readonly writer: string | null;
  readonly clairicRight: boolean;
  readonly writerRight: boolean;
  readonly emptyRight: boolean;
}
interface Row {
  readonly id: string;
  readonly kind: string;
  readonly repeat: number;
  readonly gate: number;
  /** textForFields itself, on its own calls. */
  readonly shipped: { readonly pass: boolean; readonly asked: boolean; readonly usd: number };
  readonly usd: { readonly gate: number; readonly clairic: number; readonly writer: number };
  readonly fields: readonly FieldRow[];
}

const right = (value: string | null, want: RegExp | null) => (want ? value !== null && want.test(value) : value === null);
const rows: Row[] = [];
const jobs = Array.from({ length: repeats }, (_, repeat) => DOUBT_CASES.map((c) => ({ c, repeat }))).flat();

await pool(jobs, 6, async ({ c, repeat }) => {
  const labels = Object.keys(c.fields);
  const role = (label: string) => (label.startsWith('Search') ? 'searchbox' : 'textbox');
  const gate = await Effect.runPromise(needsNewText(t, c.task));
  const clairic = await Effect.runPromise(
    extract(
      t,
      `Task: ${c.task}`,
      Object.fromEntries(labels.map((label, i) => [`field_${i}`, { type: 'text' as const, instructions: copyInstructions(label) }])),
    ),
  );
  const written = await Effect.runPromise(
    writerFromSpec(t, DEFAULT_WRITER)({ task: c.task, fields: labels.map((label, i) => ({ key: `field_${i}`, label, role: role(label) })) }),
  );
  const shipped = await Effect.runPromise(
    textForFields(t, writerFromSpec(t, DEFAULT_WRITER), { task: c.task, fields: labels.map((label, i) => ({ key: `field_${i}`, label, role: role(label) })) }),
  );
  rows.push({
    id: c.id,
    kind: c.kind,
    repeat,
    gate: gate.p,
    shipped: {
      pass: labels.every((label, i) => right(shipped.fields[`field_${i}`]?.text ?? null, c.fields[label] ?? null)),
      asked: shipped.written !== null,
      usd: shipped.usd.clef + shipped.usd.clairic + shipped.usd.writer,
    },
    usd: { gate: gate.costUsd, clairic: clairic.costUsd, writer: written.costUsd },
    fields: labels.map((label, i) => {
      const want = c.fields[label] ?? null;
      const answer = clairic.answers[`field_${i}`];
      const copied = typeof answer?.value === 'string' && answer.value.trim() ? answer.value.trim() : null;
      const text = written.values[`field_${i}`]?.trim() || null;
      return {
        label,
        clairic: copied,
        doubt: copied && answer ? 1 - answer.confidence - answer.pNull : 0,
        writer: text,
        clairicRight: right(copied, want),
        writerRight: right(text, want),
        emptyRight: want === null,
      };
    }),
  });
});

// The order of choice the relay arm in t4-e2e.ts had when these cases were written.
const relay = (cutoff: number) => (row: Row) => {
  let asked = row.gate >= 0.5;
  const ok = row.fields.map((f) => {
    const unsure = f.clairic !== null && f.doubt > cutoff;
    if (unsure) asked = true;
    if (row.gate >= 0.5 || unsure) return f.writer !== null ? f.writerRight : unsure ? f.emptyRight : f.clairicRight;
    return f.clairicRight;
  });
  return { pass: ok.every(Boolean), asked, usd: row.usd.gate + row.usd.clairic + (asked ? row.usd.writer : 0) };
};
const policies: Record<string, (row: Row) => { pass: boolean; asked: boolean; usd: number }> = {
  'no doubt rule': relay(Number.POSITIVE_INFINITY),
  [`before the writer had the last word: doubt over ${UNSURE_TEXT}`]: relay(UNSURE_TEXT),
  'textForFields in src/writer.ts': (row) => row.shipped,
  'doubt over 0.05': relay(0.05),
  'doubt over 0.2': relay(0.2),
  'always the writer, no Clairic or gate': (row) => ({ pass: row.fields.every((f) => f.writerRight), asked: true, usd: row.usd.writer }),
};

rows.sort((a, b) => a.id.localeCompare(b.id) || a.repeat - b.repeat);
const dir = `bench/runs/${run}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/doubt.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const summary = Object.fromEntries(
  Object.entries(policies).map(([name, policy]) => {
    const scored = rows.map((row) => ({ row, ...policy(row) }));
    const by = (kind: string) => scored.filter((s) => s.row.kind === kind);
    return [
      name,
      {
        n: scored.length,
        passed: scored.filter((s) => s.pass).length,
        byKind: Object.fromEntries(['copy', 'change', 'none'].map((kind) => [kind, `${by(kind).filter((s) => s.pass).length}/${by(kind).length}`])),
        writerAsked: scored.filter((s) => s.asked).length,
        usdPerCase: scored.reduce((sum, s) => sum + s.usd, 0) / scored.length,
        failed: [...new Set(scored.filter((s) => !s.pass).map((s) => s.row.id))],
      },
    ];
  }),
);
const git = (args: string) => execSync(`git ${args}`, { encoding: 'utf8' }).trim();
const spendUsd = rows.reduce((sum, r) => sum + r.usd.gate + r.usd.clairic + r.usd.writer + r.shipped.usd, 0);
writeFileSync(
  `${dir}/summary.json`,
  `${JSON.stringify({ run, commit: git('rev-parse HEAD'), writer: DEFAULT_WRITER, cases: DOUBT_CASES.length, repeats, spendUsd, policies: summary }, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 1));
console.log(`spend $${spendUsd.toFixed(4)}`);
