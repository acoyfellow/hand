// Which rule for picking a field's text gets most requests right, at what cost?
// Every request gets every model answer once per repeat, then each rule is scored on the same answers.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Effect } from 'effect';
import { extract } from '../src/clairic.ts';
import { ask } from '../src/clef.ts';
import { copyInstructions, needsNewText, SURE_EMPTY, textForFields, writerFromSpec } from '../src/writer.ts';
import { unsureOfText } from './doubt-rule.ts';
import { DEFAULT_WRITER, pool, transport } from './lib.ts';
import { TEXT_CASES } from './text-cases.ts';

const run = process.env.HAND_RUN ?? 'text-dev';
const repeats = Number(process.env.HAND_REPEATS ?? 3);
const t = transport();

/** Clef is asked about one found text: is it exactly what should be typed? */
const EXACT =
  'The user gave `task`. Someone wants to type `text` into the field labelled `field`. Is `text` exactly right, character for character, with nothing missing, nothing extra and nothing left to convert, work out or reword?';

interface FieldRow {
  readonly label: string;
  readonly want: string | null;
  readonly found: string | null;
  readonly unsure: boolean;
  readonly confidence: number;
  readonly pNull: number;
  readonly exact: number;
  readonly writer: string | null;
  readonly shipped: string | null;
}
interface Row {
  readonly id: string;
  readonly kind: string;
  readonly repeat: number;
  readonly gate: number;
  readonly usd: { readonly gate: number; readonly clairic: number; readonly check: number; readonly writer: number; readonly shipped: number };
  readonly ms: { readonly check: number; readonly writer: number };
  readonly fields: readonly FieldRow[];
}

const rows: Row[] = [];
const jobs = Array.from({ length: repeats }, (_, repeat) => TEXT_CASES.map((c) => ({ c, repeat }))).flat();
await pool(jobs, 6, async ({ c, repeat }) => {
  const labels = Object.keys(c.fields);
  const fields = labels.map((label, i) => ({ key: `field_${i}`, label, role: label.startsWith('Search') ? 'searchbox' : 'textbox' }));
  const write = writerFromSpec(t, DEFAULT_WRITER);
  const gate = await Effect.runPromise(needsNewText(t, c.task));
  const spec = Object.fromEntries(fields.map((f) => [f.key, { type: 'text' as const, instructions: copyInstructions(f.label) }]));
  const clairic = await Effect.runPromise(extract(t, `Task: ${c.task}`, spec));
  const written = await Effect.runPromise(write({ task: c.task, fields }));
  const shipped = await Effect.runPromise(textForFields(t, write, { task: c.task, fields }));
  let checkUsd = 0;
  let checkMs = 0;
  const out: FieldRow[] = [];
  for (const f of fields) {
    const answer = clairic.answers[f.key];
    const found = typeof answer?.value === 'string' && answer.value.trim() ? answer.value.trim() : null;
    let exact = 0;
    if (found) {
      const res = await Effect.runPromise(
        ask(t, { model: 'clef-2', state: { task: c.task, field: f.label, text: found }, questions: { exact: { type: 'noul', instructions: EXACT } } }),
      );
      checkUsd += res.costUsd;
      checkMs = Math.max(checkMs, res.ms);
      exact = res.answers.exact?.type === 'noul' ? res.answers.exact.p : 0;
    }
    out.push({
      label: f.label,
      want: c.fields[f.label]?.source ?? null,
      found,
      unsure: found !== null && answer !== undefined && unsureOfText(answer),
      confidence: answer?.confidence ?? 0,
      pNull: answer?.pNull ?? 1,
      exact,
      writer: written.values[f.key]?.trim() || null,
      shipped: shipped.fields[f.key]?.text ?? null,
    });
  }
  rows.push({
    id: c.id,
    kind: c.kind,
    repeat,
    gate: gate.p,
    usd: {
      gate: gate.costUsd,
      clairic: clairic.costUsd,
      check: checkUsd,
      writer: written.costUsd,
      shipped: shipped.usd.clef + shipped.usd.clairic + shipped.usd.writer,
    },
    ms: { check: checkMs, writer: written.ms },
    fields: out,
  });
});

type Pick = { readonly text: string | null; readonly asked: boolean };
const generate = (row: Row) => row.gate >= 0.5;
/** The rule hand had when these cases were written. */
const before = (row: Row, f: FieldRow): Pick => {
  const asked = generate(row) || f.unsure;
  return { asked, text: (asked && f.writer) || (f.unsure ? null : f.found) };
};
/** Clairic decides whether a field needs text, the writer decides which. */
const split = (row: Row, f: FieldRow): Pick => {
  const asked = generate(row) || f.found !== null;
  return { asked, text: (asked && f.writer) || (f.unsure ? null : f.found) };
};
/** As split, but a writer that has nothing also clears what Clairic found. */
const strict = (row: Row, f: FieldRow): Pick => {
  const asked = generate(row) || f.found !== null;
  return { asked, text: asked ? f.writer : null };
};
/** As strict, and the writer is also asked about a field Clairic is not sure to leave empty; a field it is sure about stays empty. */
const sureEmpty =
  (cutoff: number) =>
  (_: Row, f: FieldRow): Pick => {
    const asked = f.found !== null || f.pNull < cutoff;
    return { asked, text: asked ? f.writer : null };
  };
/** As before, and the writer is also asked when Clef does not find the text exact. */
const checked =
  (tau: number) =>
  (row: Row, f: FieldRow): Pick => {
    const doubtful = f.found !== null && (f.unsure || f.exact < tau);
    const asked = generate(row) || doubtful;
    return { asked, text: (asked && f.writer) || (doubtful ? null : f.found) };
  };
const rules: Record<string, { pick: (row: Row, f: FieldRow) => Pick; check?: boolean }> = {
  'before: writer only when Clairic doubts its text': { pick: before },
  'textForFields in src/writer.ts': { pick: (row, f) => ({ asked: generate(row) || f.found !== null || f.pNull < SURE_EMPTY, text: f.shipped }) },
  'Clairic decides whether, writer decides which': { pick: split },
  'as above, and a blank from the writer wins': { pick: strict },
  'writer for every field Clairic is under 0.9 sure to leave empty': { pick: sureEmpty(0.9) },
  'the same, under 0.97': { pick: sureEmpty(0.97) },
  'the same, under 0.99': { pick: sureEmpty(0.99) },
  'Clef checks the text, 0.3': { pick: checked(0.3), check: true },
  'Clef checks the text, 0.5': { pick: checked(0.5), check: true },
  'Clef checks the text, 0.7': { pick: checked(0.7), check: true },
  'always the writer': { pick: (_, f) => ({ asked: true, text: f.writer }) },
};

rows.sort((a, b) => a.id.localeCompare(b.id) || a.repeat - b.repeat);
const cases = new Map(TEXT_CASES.map((c) => [c.id, c]));
const summary = Object.fromEntries(
  Object.entries(rules).map(([name, rule]) => {
    const scored = rows.map((row) => {
      const picks = row.fields.map((f) => ({ f, ...rule.pick(row, f) }));
      const asked = picks.some((p) => p.asked);
      const pass = picks.every(({ f, text }) => {
        const want = cases.get(row.id)?.fields[f.label] ?? null;
        return want ? text !== null && want.test(text) : text === null;
      });
      return { row, pass, asked, usd: row.usd.gate + row.usd.clairic + (rule.check ? row.usd.check : 0) + (asked ? row.usd.writer : 0) };
    });
    const by = (kind: string) => scored.filter((s) => s.row.kind === kind);
    const wrong = scored.filter((s) => !s.pass).map((s) => s.row.id);
    return [
      name,
      {
        n: scored.length,
        passed: scored.filter((s) => s.pass).length,
        byKind: Object.fromEntries(['copy', 'change', 'none'].map((kind) => [kind, `${by(kind).filter((s) => s.pass).length}/${by(kind).length}`])),
        writerAsked: scored.filter((s) => s.asked).length,
        usdPerCase: scored.reduce((sum, s) => sum + s.usd, 0) / scored.length,
        failed: Object.fromEntries([...new Set(wrong)].map((id) => [id, wrong.filter((w) => w === id).length])),
      },
    ];
  }),
);
const dir = `bench/runs/${run}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/text.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const git = (args: string) => execSync(`git ${args}`, { encoding: 'utf8' }).trim();
const spendUsd = rows.reduce((sum, r) => sum + r.usd.gate + r.usd.clairic + r.usd.check + r.usd.writer + r.usd.shipped, 0);
writeFileSync(
  `${dir}/summary.json`,
  `${JSON.stringify({ run, commit: git('rev-parse HEAD'), writer: DEFAULT_WRITER, cases: TEXT_CASES.length, repeats, spendUsd, rules: summary }, null, 2)}\n`,
);
console.log(JSON.stringify(summary, null, 1));
console.log(`spend $${spendUsd.toFixed(4)}`);
