import { expect, test } from 'bun:test';
import { type Cdp, stableIds } from '../src/devices/browser.ts';
import type { Candidate } from '../src/perceive.ts';

const button = (backendNodeId: number, name = 'Open') => ({ id: '', role: 'button', name, backendNodeId, x: 0, y: 0, w: 10, h: 10 }) as Candidate;

function page() {
  const state = { document: 1, gone: new Set<number>() };
  const cdp: Cdp = {
    send: async (method, params) => {
      if (method === 'DOM.getDocument') return { root: { backendNodeId: state.document } };
      if (method === 'DOM.resolveNode') return { object: { objectId: String(params?.backendNodeId) } };
      return { result: { value: !state.gone.has(Number(params?.objectId)) } };
    },
  };
  const name = stableIds(cdp);
  return { state, ids: async (...cands: Candidate[]) => (await name(cands)).map((c) => c.id) };
}

test('an id stays with its control when rows move, and is never given to another one', async () => {
  const { ids, state } = page();
  expect(await ids(button(1), button(2), button(3))).toEqual(['e1', 'e2', 'e3']);
  state.gone.add(1);
  expect(await ids(button(3), button(2))).toEqual(['e3', 'e2']);
  expect(await ids(button(9), button(2))).toEqual(['e4', 'e2']);
});

test('a rebuilt control keeps its id only when nothing looks like it', async () => {
  const { ids, state } = page();
  await ids(button(1, 'Save'), button(2), button(3));
  for (const node of [1, 2, 3]) state.gone.add(node);
  expect(await ids(button(11, 'Save'), button(12), button(13))).toEqual(['e1', 'e4', 'e5']);
});

test('a control that only left the view keeps its id to itself', async () => {
  const { ids } = page();
  await ids(button(1));
  expect(await ids(button(2))).toEqual(['e2']);
  expect(await ids(button(1))).toEqual(['e1']);
});

test('a new page never reuses an id', async () => {
  const { ids, state } = page();
  await ids(button(1, 'Next'));
  state.document = 2;
  state.gone.add(1);
  expect(await ids(button(2, 'Next'))).toEqual(['e2']);
});

test('a control listed out of view keeps its id when it comes into view, and takes none from another', async () => {
  const state = { document: 1 };
  const cdp: Cdp = {
    send: async (method, params) => {
      if (method === 'DOM.getDocument') return { root: { backendNodeId: state.document } };
      if (method === 'DOM.resolveNode') return { object: { objectId: String(params?.backendNodeId) } };
      return { result: { value: true } };
    },
  };
  const name = stableIds(cdp);
  const ids = async (cands: Candidate[], inView = true) => (await name(cands, inView)).map((c) => c.id);
  expect(await ids([button(1, '1:00')])).toEqual(['e1']);
  expect(await ids([button(2, '2:00'), button(3, '3:00')], false)).toEqual(['e2', 'e3']);
  expect(await ids([button(3, '3:00'), button(4, '4:00')])).toEqual(['e3', 'e4']);
});
