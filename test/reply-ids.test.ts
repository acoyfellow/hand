import { describe, expect, test } from 'bun:test';
import type { Transport } from '../src/clef.ts';
import { type Device, describeChange, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';

const control = (id: string, name: string, role = 'button'): Candidate => ({ id, role, name, backendNodeId: Number(id.slice(1)), x: 0, y: 0, w: 10, h: 10 });
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};

/** Each click, key or typed text moves to the next screen. */
function on(screens: { cands: Candidate[]; text: string }[], stableIds = true) {
  let at = 0;
  const clicks: string[] = [];
  const now = () => screens[Math.min(at, screens.length - 1)] as { cands: Candidate[]; text: string };
  const next = async () => void at++;
  const device: Device = {
    stableIds,
    viewport: () => ({ width: 100, height: 100 }),
    screenshot: async () => '',
    marked: async () => '',
    gridShot: async () => ({ img: '', cells: {} }),
    candidates: async () => now().cands,
    text: async () => now().text,
    click: next,
    press: async (c) => {
      clicks.push(c.id);
      at++;
    },
    typeInto: next,
    pressKey: next,
    setValue: async () => true,
    settle: async () => {},
  };
  const hand = new Hand(noInjection, device, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: true });
  return { hand, clicks };
}

const start = { cands: [control('e1', 'Play'), control('e2', 'City', 'textbox')], text: 'Trips' };

describe('replies name new controls with ids that work at once', () => {
  test('after a click, including a control that kept its id and changed its name', async () => {
    const { hand, clicks } = on([start, { cands: [control('e1', 'Pause'), control('e7', 'Skip')], text: 'Trips' }]);
    await hand.outline();
    expect(await hand.act('e1')).toContain('new controls: [e1] button "Pause", [e7] button "Skip"');
    await hand.act('e7');
    await hand.act('e1');
    expect(clicks).toEqual(['e1', 'e7', 'e1']);
  });

  test('after typing: the suggestions, but not the typed text itself', async () => {
    const { hand } = on([start, { cands: [...start.cands, control('e8', 'Oslo, Norway', 'option')], text: 'Trips\nOslo' }]);
    await hand.outline();
    const reply = await hand.type('Oslo', 'e2');
    expect(reply).toEndWith('Changed: new controls: [e8] option "Oslo, Norway".');
  });

  test('after a key, and a key that did nothing says so', async () => {
    const { hand } = on([start, { cands: [...start.cands, control('e9', 'Next page')], text: 'Trips\nPage 2' }]);
    await hand.outline();
    expect(await hand.pressKey('pagedown')).toBe('Pressed pagedown. Changed: new text: "Page 2"; new controls: [e9] button "Next page".');
    expect(await hand.pressKey('pagedown')).toBe('Pressed pagedown. No change in the controls or text.');
  });

  test('a control whose name changed without a reply saying so is still refused', async () => {
    const cut = Array.from({ length: 30 }, (_, i) => control(`e${i + 10}`, `Row ${i}`));
    const renamed = cut.map((c) => ({ ...c, name: `Delete ${c.name}` }));
    const { hand } = on([
      { cands: [control('e1', 'Edit'), ...cut], text: '' },
      { cands: [control('e1', 'Edit'), ...renamed], text: '' },
    ]);
    await hand.outline();
    expect(await hand.act('e1')).toContain('(+5 more)');
    expect(await hand.act('e39')).toStartWith('STALE_REF');
  });

  test('devices whose ids are places in a list keep the old replies', async () => {
    const { hand } = on([start, { cands: [control('e1', 'Skip')], text: 'Trips' }], false);
    await hand.outline();
    expect(await hand.act('e1')).toContain('new controls: button "Skip"');
    expect(await hand.pressKey('pagedown')).toBe('Pressed pagedown.');
  });
});

test('another row like the others is new, a rebuilt one is not', () => {
  const row = (id: string) => control(id, 'Open');
  expect(describeChange([row('e1')], [row('e1'), row('e2')], '', '', true)).toBe('new controls: [e2] button "Open".');
  expect(describeChange([row('e1'), row('e2')], [row('e3'), row('e4')], '', '', true)).toBe('');
});
