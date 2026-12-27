import { describe, expect, test } from 'bun:test';
import { browserType, type Cdp } from '../src/devices/browser.ts';
import type { Candidate } from '../src/perceive.ts';

const month: Candidate = { id: 'e1', role: 'spinbutton', name: 'Month', x: 0, y: 0, w: 20, h: 20, backendNodeId: 1 };

/** A page whose date part shows `after` once keys were pressed. */
const page = (after: string) => {
  const sent: string[] = [];
  const keys: string[] = [];
  const scripts: string[] = [];
  const cdp: Cdp = {
    send: async (method, params) => {
      sent.push(method);
      if (method === 'DOM.resolveNode') return { object: { objectId: 'o' } };
      if (method === 'Input.dispatchKeyEvent' && params?.type === 'keyDown') keys.push(String(params.text));
      if (method !== 'Runtime.callFunctionOn') return {};
      const script = String(params?.functionDeclaration);
      scripts.push(script);
      if (script.includes('aria-valuenow'))
        return { result: { value: { shows: keys.length ? after : 'mm', now: keys.length ? String(Number(after)) : null, max: '12' } } };
      return { result: { value: { point: { x: 10, y: 10 } } } };
    },
  };
  return { cdp, sent, keys, scripts };
};

describe('typing into one part of a date field', () => {
  test('clicks it and presses keys, and never sets a value it does not have', async () => {
    const p = page('07');
    await browserType(p.cdp, month, '07');
    expect(p.keys).toEqual(['7']);
    expect(p.sent).toContain('Input.dispatchMouseEvent');
    expect(p.sent).not.toContain('Input.insertText');
  });

  test('a part that did not take the text is an error, not a success', async () => {
    expect(browserType(page('03').cdp, month, '07')).rejects.toThrow('the field reads "03"');
  });

  test('when the page redraws the field, its real value is reported', async () => {
    const p = page('');
    const send = p.cdp.send;
    const cdp: Cdp = {
      send: async (method, params) => {
        if (method === 'Runtime.evaluate') return { result: { value: '2024-07-18' } };
        if (p.keys.length && String(params?.functionDeclaration).includes('aria-valuenow')) return { result: { value: null } };
        return send(method, params);
      },
    };
    expect(browserType(cdp, month, '8')).rejects.toThrow('now reads "2024-07-18"');
  });

  test('more than the part holds is refused before anything is pressed', async () => {
    for (const text of ['2025-07-19', '0719', '']) {
      const p = page('07');
      expect(browserType(p.cdp, month, text)).rejects.toThrow('Type only that part');
      expect(p.keys).toEqual([]);
    }
  });

  test('aiming never reads the mode of a shadow root, which crashes the tab on a date field', async () => {
    const p = page('07');
    await browserType(p.cdp, month, '07');
    const code = p.scripts.join('\n').replace(/\/\/.*$/gm, '');
    expect(code).toContain('getRootNode');
    expect(code).not.toMatch(/root\.mode/);
  });
});
