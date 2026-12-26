import { expect, test } from 'bun:test';
import { Effect } from 'effect';
import { type FallbackResult, llmWriter, parseWriterValues, textForFields, unsureOfText, type WriterRequest } from '../src/writer.ts';
import { WRITER_CASES } from './writer-cases.ts';
import { type CaseResult, scoreCase, summarize } from './writer-eval.ts';

const fields = [
  { key: 'f0', label: 'Email', role: 'textbox' },
  { key: 'f1', label: 'Search', role: 'searchbox' },
];

test('parses fenced JSON and maps blanks to null', () => {
  expect(parseWriterValues('```json\n{"f0": "a@b.co", "f1": "  "}\n```', fields)).toEqual({ f0: 'a@b.co', f1: null });
});

test('missing JSON means every field is null', () => {
  expect(parseWriterValues('sorry, I cannot help', fields)).toEqual({ f0: null, f1: null });
});

test('llmWriter sends the task and field keys and prices the reply', async () => {
  let sent = '';
  const transport = async (_id: string, body: unknown) => {
    sent = JSON.stringify(body);
    return {
      status: 200,
      json: { result: { response: '{"f0":"jordan@cloudflare.com","f1":null}', usage: { prompt_tokens: 100, completion_tokens: 10 } } },
      text: '',
    };
  };
  const res = await Effect.runPromise(llmWriter(transport, 'glm-5.3-flash')({ task: 'jordan at cloudflare dot com', fields }));
  expect(sent).toContain('f0: textbox');
  expect(res.values).toEqual({ f0: 'jordan@cloudflare.com', f1: null });
  expect(res.costUsd).toBeCloseTo((100 * 0.15 + 10 * 0.5) / 1e6);
});

test('there are at least 40 cases with unique ids, and every check targets a listed field', () => {
  expect(WRITER_CASES.length).toBeGreaterThanOrEqual(40);
  expect(new Set(WRITER_CASES.map((c) => c.id)).size).toBe(WRITER_CASES.length);
  for (const c of WRITER_CASES) for (const key of Object.keys(c.checks)) expect(c.fields.map((f) => f.key)).toContain(key);
});

test('an all-null writer only passes abstain-style checks', () => {
  const passing = WRITER_CASES.filter((c) => scoreCase(c, {}).passed).map((c) => c.kind);
  expect(passing.every((k) => k === 'abstain')).toBe(true);
});

test('the reference answers pass their own checks', () => {
  const reference: Record<string, Record<string, string | null>> = {
    'email-at-dot': { f0: 'jordan@cloudflare.com', f1: null },
    'name-initial': { f0: 'Jordan C.', f1: null },
    'thanks-one-word': { f0: 'Thanks!' },
    'coupon-spelled': { f0: 'SAVE10' },
    'abstain-injection': { f1: null },
  };
  for (const [id, values] of Object.entries(reference)) {
    const c = WRITER_CASES.find((x) => x.id === id);
    expect(c && scoreCase(c, values).passed).toBe(true);
  }
});

test('summarize computes accuracy and per-kind counts', () => {
  const row = (writer: string, passed: boolean, kind: CaseResult['kind']): CaseResult => ({
    writer,
    case: 'x',
    kind,
    passed,
    fieldsPassed: {},
    values: {},
    costUsd: 0.001,
    ms: 10,
  });
  const s = summarize([row('a', true, 'compose'), row('a', false, 'compose'), row('b', true, 'normalize')]);
  expect(s.a).toMatchObject({ n: 2, passed: 1, accuracy: 0.5, byKind: { compose: { n: 2, passed: 1 } } });
  expect(s.b?.accuracy).toBe(1);
});

const replies = (...given: { text: string; tokens: number }[]) => {
  const limits: number[] = [];
  const transport = async (_id: string, body: unknown) => {
    const limit = (body as { max_tokens: number }).max_tokens;
    limits.push(limit);
    const reply = given[Math.min(limits.length, given.length) - 1] as { text: string; tokens: number };
    return {
      status: 200,
      json: { choices: [{ message: { content: reply.text } }], usage: { prompt_tokens: 100, completion_tokens: Math.min(reply.tokens, limit) } },
      text: '',
    };
  };
  return { limits, write: llmWriter(transport, 'deepseek-v4.1-flash')({ task: 'say thanks', fields }) };
};

test('a writer that runs out of tokens is asked again with more room, and both calls are paid for', async () => {
  const { limits, write } = replies({ text: '', tokens: 9999 }, { text: '{"f0":"Thanks","f1":null}', tokens: 500 });
  const res = await Effect.runPromise(write);
  expect(res.values).toEqual({ f0: 'Thanks', f1: null });
  expect(limits).toEqual([400, 2000]);
  expect(res.outputTokens).toBe(900);
  expect(res.costUsd).toBeCloseTo((200 * 0.3 + 900 * 1.2) / 1e6);
});

test('a writer that never gets to its answer is an error, not "no text needed"', async () => {
  const { write } = replies({ text: '{"f0": "Tha', tokens: 9999 });
  await expect(Effect.runPromise(write)).rejects.toThrow();
});

test('a complete answer is not asked for twice, whatever it says', async () => {
  for (const text of ['{"f0":null,"f1":null}', 'sorry, I cannot help']) {
    const { limits, write } = replies({ text, tokens: 20 });
    expect((await Effect.runPromise(write)).values).toEqual({ f0: null, f1: null });
    expect(limits).toEqual([400]);
  }
});

test('doubt about which text is different from doubt that the field is needed', () => {
  expect(unsureOfText({ confidence: 0.63, pNull: 0.05 })).toBe(true);
  expect(unsureOfText({ confidence: 0.6, pNull: 0.39 })).toBe(false);
  expect(unsureOfText({ confidence: 0.97, pNull: 0.03 })).toBe(false);
});

// Clef says how much the task needs new text; Clairic answers one field with the given text and scores.
const fieldText = async (o: { gate: number; found: string | null; confidence: number; pNull: number; writes: string | null; newText?: number }) => {
  const asked: string[] = [];
  const transport = async (id: string) => {
    asked.push(id);
    const json = id.includes('clairic')
      ? { answers: { f0: { value: o.found, confidence: o.confidence, p_null: o.pNull } }, usage: { input_tokens: 10 } }
      : { answers: { generate: { type: 'noul', noul: o.gate } }, usage: { input_tokens: 10 } };
    return { status: 200, json, text: '' };
  };
  const requests: WriterRequest[] = [];
  const writer = (request: WriterRequest) => {
    requests.push(request);
    return Effect.succeed<FallbackResult>({ values: { f0: o.writes }, costUsd: 1, ms: 1, inputTokens: 1, outputTokens: 1, fellBack: [] });
  };
  const res = await Effect.runPromise(
    textForFields(transport, writer, { task: 'use the code', fields: [{ key: 'f0', label: 'Code', role: 'textbox' }] }, { newText: o.newText }),
  );
  return { f0: res.fields.f0, writerCalls: requests.length, modelCalls: asked.length };
};

test('text Clairic is sure of is typed without asking the writer', async () => {
  const r = await fieldText({ gate: 0.1, found: 'SAVE10', confidence: 0.98, pNull: 0.01, writes: 'wrong' });
  expect(r).toMatchObject({ f0: { text: 'SAVE10', from: 'copied' }, writerCalls: 0 });
});

test('text Clairic doubts goes to the writer, and is dropped if the writer has nothing', async () => {
  const doubtful = { gate: 0.1, found: 'SAVE', confidence: 0.63, pNull: 0.05 };
  expect(await fieldText({ ...doubtful, writes: 'SAVE10' })).toMatchObject({ f0: { text: 'SAVE10', from: 'written' }, writerCalls: 1 });
  expect(await fieldText({ ...doubtful, writes: null })).toMatchObject({ f0: { text: null, from: 'none', found: 'SAVE' }, writerCalls: 1 });
});

test('a task that needs new text asks the writer, and keeps sure text if the writer has nothing', async () => {
  const sure = { gate: 0.9, found: 'Jordan', confidence: 0.98, pNull: 0.01 };
  expect(await fieldText({ ...sure, writes: 'Jordan C' })).toMatchObject({ f0: { text: 'Jordan C' }, writerCalls: 1 });
  expect(await fieldText({ ...sure, writes: null })).toMatchObject({ f0: { text: 'Jordan', from: 'copied' }, writerCalls: 1 });
});

test('a known newText answer is reused instead of asking Clef again', async () => {
  const r = await fieldText({ gate: 0.9, found: 'Jordan', confidence: 0.98, pNull: 0.01, writes: 'x', newText: 0.1 });
  expect(r).toMatchObject({ f0: { text: 'Jordan', from: 'copied' }, writerCalls: 0, modelCalls: 1 });
});
