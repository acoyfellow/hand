import { describe, expect, test } from 'bun:test';
import type { Cdp } from '../src/devices/browser.ts';
import { browserPressKey } from '../src/devices/browser.ts';
import { parseKey, pressesFocused } from '../src/devices/keys.ts';
import { type Device, Hand } from '../src/hand.ts';

describe('parseKey', () => {
  test('every printable character types itself', () => {
    for (let code = 33; code < 127; code++) {
      const c = String.fromCharCode(code);
      expect(parseKey(c)).toMatchObject({ key: c, text: c });
    }
  });

  test('capitals and shifted symbols hold shift, plain ones do not', () => {
    expect(parseKey('A')).toEqual({ key: 'A', code: 'KeyA', keyCode: 65, modifiers: 8, text: 'A' });
    expect(parseKey('shift+a')).toEqual(parseKey('A'));
    expect(parseKey('?')).toEqual({ key: '?', code: 'Slash', keyCode: 191, modifiers: 8, text: '?' });
    expect(parseKey('shift+/')).toEqual(parseKey('?'));
    expect(parseKey('/')?.modifiers).toBe(0);
  });

  test('shortcuts carry modifiers and no text', () => {
    expect(parseKey('Ctrl+K')).toEqual({ key: 'k', code: 'KeyK', keyCode: 75, modifiers: 2 });
    expect(parseKey('cmd+a')).toEqual({ key: 'a', code: 'KeyA', keyCode: 65, modifiers: 4, commands: ['selectAll'] });
    expect(parseKey('ctrl+enter')?.text).toBeUndefined();
    expect(parseKey('ctrl++')).toMatchObject({ code: 'Equal', modifiers: 10 });
    expect(parseKey('shift_tab')).toEqual({ key: 'Tab', code: 'Tab', keyCode: 9, modifiers: 8 });
  });

  test('unknown keys are refused, not sent as nonsense', async () => {
    for (const key of ['', 'banana', 'hyper+a', 'é', 'ab']) expect(parseKey(key)).toBeUndefined();
    const sent: string[] = [];
    const cdp: Cdp = { send: async (method) => void sent.push(method) };
    expect(browserPressKey(cdp, 'banana')).rejects.toThrow('does not know the key "banana"');
    expect(sent).toEqual([]);
  });
});

describe('keys that need confirm', () => {
  const setup = () => {
    const pressed: string[] = [];
    const cdp: Cdp = { send: async () => ({}) };
    const device = {
      pressKey: async (key: string) => {
        await browserPressKey(cdp, key);
        pressed.push(key);
      },
      settle: async () => {},
      candidates: async () => [],
      viewport: () => ({ width: 100, height: 100 }),
    } as unknown as Device;
    return { pressed, hand: new Hand({} as never, device, {} as never) };
  };
  const risky = [
    'Enter',
    'return',
    'space',
    ' ',
    '\n',
    'shift+enter',
    'cmd+enter',
    'Ctrl+Return',
    'control + space',
    'cmd+s',
    'ctrl+s',
    'cmd+v',
    'ctrl+V',
    'cmd+backspace',
    'alt+d',
    'meta+shift+p',
  ];
  const free = ['a', '?', 'Tab', 'shift+tab', 'Escape', 'PageDown', 'Home', 'cmd+a', 'ctrl+a', 'cmd+z', 'shift+left', 'alt+right', 'F2'];

  test('pressKey', async () => {
    const { hand, pressed } = setup();
    for (const key of risky) expect(await hand.pressKey(key)).toContain('BLOCKED');
    expect(pressed).toEqual([]);
    for (const key of [...risky, ...free]) expect(await hand.pressKey(key, risky.includes(key))).toBe(`Pressed ${key}.`);
  });

  test('batch', async () => {
    const { hand, pressed } = setup();
    for (const key of risky) expect((await hand.batch([{ kind: 'key', key }])).results.at(-1)).toContain('BLOCKED');
    expect(pressed).toEqual([]);
    expect((await hand.batch(free.map((key) => ({ kind: 'key' as const, key })))).ok).toBe(true);
  });

  test('an unknown key is reported as a failure', async () => {
    const { hand } = setup();
    expect(await hand.pressKey('banana')).toStartWith('FAILED');
    const batch = await hand.batch([
      { kind: 'key', key: 'banana' },
      { kind: 'key', key: 'a' },
    ]);
    expect(batch).toMatchObject({ ok: false, completed: 0, failedAt: 0 });
  });

  test('pressesFocused sees through modifiers and aliases', () => {
    expect(pressesFocused('cmd+shift+Return')).toBe(true);
    expect(pressesFocused('spacebar')).toBe(true);
    expect(pressesFocused('e')).toBe(false);
  });
});
