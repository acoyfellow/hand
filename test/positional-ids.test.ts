import { afterAll, describe, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Transport } from '../src/clef.ts';
import { macosDevice } from '../src/devices/macos.ts';
import { type BatchStep, type Device, Hand } from '../src/hand.ts';

/**
 * On a Mac, "e2" is only the second control in the list. These run the real Mac device against a stand-in for its helper
 * that keeps a list of rows, each with a button of the same name, and writes down which row was pressed.
 */
const dir = mkdtempSync(join(tmpdir(), 'hand-rows-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const helper = join(dir, 'helper');
writeFileSync(
  helper,
  `#!/usr/bin/env bun
import { appendFileSync, readFileSync } from 'node:fs';
const rows = JSON.parse(readFileSync('${dir}/rows.json', 'utf8'));
const [command, , path] = process.argv.slice(2);
const print = (value) => console.log(JSON.stringify(value));
if (command === 'snapshot') print({ app: 'Shop', candidates: rows.map(([, name], i) => ({ id: 'e' + (i + 1), role: name === 'Search' ? 'AXTextField' : 'AXButton', name, x: 10, y: 40 * i, w: 80, h: 30, path: [0, i], ref: name + '@' + i })) });
else if (command === 'text') print({ lines: rows.flat() });
else if (command === 'press') { appendFileSync('${dir}/pressed', rows[Number(path.split('.')[1])][0]); print({ ok: true, detail: 'pressed', delivery: 'delivered_verified', mechanism: 'semantic_api' }); }
else print({ ok: true, detail: '' });
`,
);
chmodSync(helper, 0o755);

const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
type Rows = readonly (readonly [row: string, button: string])[];
const open = (...names: string[]): Rows => names.map((name) => [name, 'Open'] as const);

async function pressed(before: Rows, id: string, after: Rows, steps?: BatchStep[]): Promise<{ row: string; reply: string }> {
  const show = (rows: Rows) => writeFileSync(join(dir, 'rows.json'), JSON.stringify(rows));
  show(before);
  writeFileSync(join(dir, 'pressed'), '');
  const hand = new Hand(noInjection, macosDevice({ helper, app: 'Shop' }), {
    model: 'clef-2',
    method: 'ax_text',
    tau: 0.5,
    riskTau: 0.5,
    injectionTau: 0.5,
    verify: false,
  });
  await hand.outline();
  show(after);
  const reply = steps ? (await hand.batch(steps)).results.join('\n') : await hand.act(id);
  return { row: readFileSync(join(dir, 'pressed'), 'utf8'), reply };
}

describe('an id from an old outline on a Mac', () => {
  const list = open('Apples', 'Bread', 'Cheese', 'Dates');
  const changes: [string, Rows, string, Rows][] = [
    ['a row above went', list, 'e2', open('Bread', 'Cheese', 'Dates')],
    ['a row was added above', list, 'e2', open('Figs', 'Apples', 'Bread', 'Cheese', 'Dates')],
    ['the rows were sorted', list, 'e1', open('Dates', 'Cheese', 'Bread', 'Apples')],
    ['its own row went, one like it is left', open('Apples', 'Bread'), 'e1', open('Bread')],
    ['the list scrolled', list, 'e1', open('Cheese', 'Dates', 'Eggs', 'Figs')],
  ];
  for (const [name, before, id, after] of changes)
    test(`is refused when ${name}`, async () => {
      const { row, reply } = await pressed(before, id, after);
      expect(row).toBe('');
      expect(reply).toStartWith('STALE_REF');
      const inBatch = await pressed(before, id, after, [{ kind: 'click', target: id }]);
      expect(inBatch.row).toBe('');
      expect(inBatch.reply).toContain('STALE_REF');
    });

  test('works when nothing changed', async () => {
    expect((await pressed(list, 'e2', list)).row).toBe('Bread');
    expect((await pressed(list, 'e2', list, [{ kind: 'click', target: 'e2' }])).row).toBe('Bread');
  });

  test('works for a control with a name of its own when other text changed', async () => {
    const page = (count: string): Rows => [...list, [count, 'View cart']];
    expect((await pressed(page('1 item'), 'e5', page('2 items'))).row).toBe('2 items');
  });

  const form = () => {
    const values = ['Name', '', 'Email', '', 'Phone', ''];
    const device: Device = {
      viewport: () => ({ width: 100, height: 100 }),
      screenshot: async () => '',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => [1, 2, 3].map((n) => ({ id: `e${n}`, role: 'textbox', name: '', backendNodeId: n, x: 0, y: 40 * n, w: 80, h: 30 })),
      click: async () => {},
      typeInto: async (c, text) => {
        values[Number(c.id.slice(1)) * 2 - 1] = text;
      },
      setValue: async () => true,
      settle: async () => {},
      text: async () => values.filter(Boolean).join('\n'),
    };
    const hand = new Hand(noInjection, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
    return { values, hand };
  };
  const filled = ['Name', 'Ana', 'Email', 'a@b.c', 'Phone', '1\n2'];

  test('works for each field of a form without labels, one after the other', async () => {
    const { hand, values } = form();
    await hand.outline();
    for (const [id, text] of [
      ['e1', 'Ana'],
      ['e2', 'a@b.c'],
      ['e3', '1\n2'],
    ] as const)
      expect(await hand.type(text, id)).toStartWith('Typed into');
    expect(values).toEqual(filled);
  });

  test('works for the same form in one batch', async () => {
    const { hand, values } = form();
    await hand.outline();
    const steps: BatchStep[] = [
      ['e1', 'Ana'],
      ['e2', 'a@b.c'],
      ['e3', '1\n2'],
    ].map(([into, text]) => ({ kind: 'type', into, text: text as string }));
    expect((await hand.batch(steps)).ok).toBe(true);
    expect(values).toEqual(filled);
  });

  test('typing a row name does not hide that the rows were sorted', async () => {
    const { hand, values } = form();
    await hand.outline();
    await hand.type('Phone', 'e1');
    values.splice(0, 6, 'Phone', '', 'Email', '', 'Name', '');
    expect(await hand.type('x', 'e2')).toStartWith('STALE_REF');
  });
});
