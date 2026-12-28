import { expect, test } from 'bun:test';
import type { Transport } from '../src/clef.ts';
import { type Device, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';

const item = (n: number): Candidate => ({ id: `e${n}`, role: 'menuitem', name: `${n}:00`, backendNodeId: n, x: 0, y: 40 * n, w: 80, h: 30 }) as Candidate;
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};

/** A menu that shows two items at a time. */
function menu(more = 0) {
  const state = { shown: [1, 2], clicked: [] as number[], revealed: [] as number[] };
  const device = {
    stableIds: true,
    viewport: () => ({ width: 100, height: 100 }),
    screenshot: async () => '',
    text: async () => 'Pick a time',
    settle: async () => {},
    candidates: async () => state.shown.map(item),
    hiddenInLists: async () => ({ controls: [1, 2, 3, 4, 5].map(item), more }),
    reveal: async (c: Candidate) => {
      state.revealed.push(c.backendNodeId);
      state.shown = [c.backendNodeId - 1, c.backendNodeId];
    },
    press: async (c: Candidate) => void state.clicked.push(c.backendNodeId),
    click: async (p: { y: number }) => void state.clicked.push(Math.floor(p.y / 40)),
  } as unknown as Device;
  const hand = new Hand(noInjection, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });
  return { state, hand };
}

test('outline lists what is out of view once, apart from what is on screen, and says how many it left out', async () => {
  const outline = await menu(40).hand.outline();
  expect(outline).toContain('2 controls on screen:\n- [e1]');
  const [, hidden = ''] = outline.split('Out of view');
  expect(hidden).toContain('- [e5] menuitem "5:00"\n(+40 more)');
  expect(hidden).not.toContain('[e2]');
});

test('an id from out of view is scrolled to, then clicked', async () => {
  const { hand, state } = menu();
  await hand.outline();
  expect(await hand.act('e5')).toContain('Clicked menuitem "5:00"');
  expect(state).toMatchObject({ clicked: [5], revealed: [5] });
});

test('an id on screen is clicked without scrolling', async () => {
  const { hand, state } = menu();
  await hand.outline();
  await hand.act('e2');
  expect(state).toMatchObject({ clicked: [2], revealed: [] });
});

test('a batch scrolls to an id from out of view too', async () => {
  const { hand, state } = menu();
  await hand.outline();
  const done = await hand.batch([
    { kind: 'click', target: 'e2' },
    { kind: 'click', target: 'e5' },
  ]);
  expect(done.ok).toBe(true);
  expect(state).toMatchObject({ clicked: [2, 5], revealed: [5] });
});
