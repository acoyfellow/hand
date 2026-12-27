import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BudgetStop, meter, readLines } from '../lab/real/spend.ts';

const MODEL = '@cf/deepseek-ai/deepseek-v4.1-flash-1214'; // $0.30 in, $1.20 out per million
const url = `https://gateway.ai.cloudflare.com/v1/a/g/workers-ai/${MODEL}`;
const body = JSON.stringify({ messages: [{ role: 'user', content: 'x'.repeat(1000) }], max_tokens: 1000 });
const send = (f: typeof fetch) => f(url, { method: 'POST', body });
const ledger = () => join(mkdtempSync(join(tmpdir(), 'spend-')), 'ledger.jsonl');
const answer = (prompt: number, completion: number, status = 200) =>
  (async () =>
    new Response(JSON.stringify({ result: { usage: { prompt_tokens: prompt, completion_tokens: completion } } }), { status })) as unknown as typeof fetch;

test('counts real usage and refuses the call that could pass the cap', async () => {
  let sent = 0;
  const inner = (async () => (sent++, await answer(500, 500)('' as never))) as unknown as typeof fetch;
  const m = meter(inner, 0.004, ledger());
  let stop: unknown;
  for (let i = 0; i < 100 && !stop; i++) await send(m.fetch).catch((e) => (stop = e));
  expect(stop).toBeInstanceOf(BudgetStop);
  expect(sent).toBe(4);
  expect(m.spent()).toBeCloseTo(4 * 0.00075, 8);
  expect(m.spent()).toBeLessThanOrEqual(0.004);
  await expect(send(m.fetch)).rejects.toBeInstanceOf(BudgetStop);
  expect(sent).toBe(4);
});

test('parallel calls cannot pass the cap together', async () => {
  const slow = (async () => (await Bun.sleep(5), answer(500, 1000)('' as never))) as unknown as typeof fetch;
  const m = meter(slow, 0.005, ledger());
  const results = await Promise.allSettled(Array.from({ length: 50 }, () => send(m.fetch)));
  expect(results.some((r) => r.status === 'rejected')).toBe(true);
  expect(m.spent()).toBeLessThanOrEqual(0.005);
});

test('retries and lost calls count, and a restart keeps the total', async () => {
  const file = ledger();
  const dies = (async () => {
    throw new Error('socket closed');
  }) as unknown as typeof fetch;
  const first = meter(dies, 0.01, file);
  await expect(send(first.fetch)).rejects.toThrow('socket closed');
  await expect(send(first.fetch)).rejects.toThrow('socket closed');
  expect(first.spent()).toBeGreaterThan(0.002);
  expect(readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(2);
  expect(meter(dies, 0.01, file).spent()).toBeCloseTo(first.spent(), 10);
});

test('a model with no known price is never called', async () => {
  let sent = 0;
  const m = meter((async () => (sent++, new Response('{}'))) as unknown as typeof fetch, 1, ledger());
  await expect(m.fetch('https://x.test/v1/chat', { method: 'POST', body: '{"model":"mystery"}' })).rejects.toBeInstanceOf(BudgetStop);
  expect(sent).toBe(0);
});

test('a line cut off by a restart is skipped, counted high, and does not spoil the next one', async () => {
  const file = ledger();
  writeFileSync(file, '{"usd":0.5}\n{"usd":0.0');
  const m = meter(answer(1000, 1000), 1, file);
  expect(m.spent()).toBeCloseTo(0.6, 10);
  await send(m.fetch);
  const lines = readLines<{ usd: number }>(file);
  expect(lines.map((line) => line?.usd)).toEqual([0.5, undefined, 0.0015]);
});
