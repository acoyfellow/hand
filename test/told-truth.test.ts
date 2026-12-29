import { describe, expect, test } from 'bun:test';
import type { Transport } from '../src/clef.ts';
import { type Device, describeChange, describeStateChange, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';

const control = (role: string, name: string): Candidate => ({ id: 'e1', role, name, backendNodeId: 1, x: 0, y: 0, w: 80, h: 30 }) as Candidate;
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
const OPTIONS = { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: true } as const;

/** One control, on a device that presses through accessibility and can also use the mouse, like a Mac with the mouse allowed. */
function app(role: string) {
  const did = { presses: 0, mouse: 0, reads: 0, on: false, set: [] as string[] };
  const flip = () => {
    did.on = !did.on;
  };
  const device = {
    viewport: () => ({ width: 100, height: 100 }),
    screenshot: async () => '',
    text: async () => 'Settings',
    settle: async () => {},
    candidates: async () => [control(role, 'Alerts')],
    press: async () => {
      did.presses++;
      flip();
    },
    pointerClick: async () => {
      did.mouse++;
      flip();
      return true;
    },
    click: async () => {},
    state: async () => {
      did.reads++;
      return { role, name: 'Alerts', checked: did.on };
    },
    setValue: async (_: Candidate, value: string) => {
      did.set.push(value);
      return true;
    },
  } as unknown as Device;
  return { did, hand: new Hand(noInjection, device, OPTIONS) };
}

describe('hand says what a click did', () => {
  test('one more of a line that was already on screen is new', () => {
    expect(describeChange([], [], 'Adults\n2\nChildren\n1', 'Adults\n2\nChildren\n2')).toBe('new text: "2".');
  });

  test('text that only went away is a change', () => {
    expect(describeChange([], [], 'Saved\nInbox', 'Inbox')).toBe('text gone: "Saved".');
  });

  test('the same things in another order are not a change', () => {
    expect(describeChange([control('button', 'A'), control('button', 'B')], [control('button', 'B'), control('button', 'A')], 'x\ny', 'y\nx')).toBe('');
  });

  test('names each state that changed, and nothing that could not be read', () => {
    const base = { role: 'button', name: 'Day' };
    expect(describeStateChange({ ...base, selected: false, value: '1' }, { ...base, selected: true, value: '2' })).toBe(
      'it is now selected, it now reads "2".',
    );
    expect(describeStateChange({ ...base, checked: true }, { ...base, checked: null })).toBe('');
    expect(describeStateChange({ ...base, checked: true }, undefined)).toBe('');
  });

  test('a check box is not clicked a second time, which would undo the first', async () => {
    const { did, hand } = app('checkbox');
    await hand.outline();
    expect(await hand.act('e1')).toContain('Changed: it is now checked.');
    expect(did).toMatchObject({ presses: 1, mouse: 0, on: true });
  });

  test('other controls are not read on devices where each read is slow', async () => {
    const { did, hand } = app('button');
    await hand.outline();
    await hand.act('e1');
    expect(did.reads).toBe(0);
  });
});

describe('set_value', () => {
  test('sets a field named by its id', async () => {
    const { did, hand } = app('spinbutton');
    await hand.outline();
    expect(await hand.select('08', 'e1')).toBe('Set spinbutton "Alerts" to "08".');
    expect(did.set).toEqual(['08']);
  });

  test('says so when the control cannot be set, without touching it', async () => {
    const { did, hand } = app('button');
    await hand.outline();
    expect(await hand.select('2:00 PM', 'e1')).toStartWith('Could not set button "Alerts": it is not a dropdown or a field.');
    expect(did.set).toEqual([]);
  });

  test('refuses the same text type refuses', async () => {
    const { did, hand } = app('textbox');
    await hand.outline();
    expect(await hand.select('rm -rf /', 'e1')).toStartWith('DENIED');
    expect((await hand.batch([{ kind: 'select', value: 'rm -rf /', into: 'e1' }])).ok).toBe(false);
    expect(did.set).toEqual([]);
  });
});
