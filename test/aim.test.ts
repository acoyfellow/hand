import { describe, expect, test } from 'bun:test';
import { type Aim, browserAim } from '../src/devices/aim.ts';
import type { Cdp } from '../src/devices/browser.ts';
import { type Device, Hand } from '../src/hand.ts';
import { DEFAULT_HAND } from '../src/mcp.ts';
import type { Candidate } from '../src/perceive.ts';

const go: Candidate = { id: 'e1', role: 'button', name: 'Go', x: 0, y: 0, w: 100, h: 40, backendNodeId: 1 };

describe('browserAim', () => {
  const page = (answers: unknown[]) => {
    const scrolls: unknown[] = [];
    const cdp: Cdp = {
      send: async (method, params) => {
        if (method === 'DOM.resolveNode') return { object: { objectId: 'o' } };
        const [scroll] = (params?.arguments ?? []) as { value: unknown }[];
        scrolls.push(scroll?.value);
        const value = answers[Math.min(scrolls.length, answers.length) - 1];
        if (value === 'gone') throw new Error('gone');
        return { result: { value } };
      },
    };
    return { cdp, scrolls };
  };
  const point = { x: 5, y: 6 };

  test('a control in the open takes one look and no scrolling', async () => {
    const { cdp, scrolls } = page([{ point }]);
    expect(await browserAim(cdp, go)).toEqual({ point, scrolled: false });
    expect(scrolls).toEqual([false]);
  });

  test('a covered control is scrolled to once, then watched for a cover that goes away', async () => {
    const { cdp, scrolls } = page([{ coveredBy: 'div' }, { coveredBy: 'div' }, { point }]);
    expect(await browserAim(cdp, go)).toEqual({ point, scrolled: true });
    expect(scrolls).toEqual([false, true, false]);
  });

  test('a cover that stays is named', async () => {
    expect(await browserAim(page([{ coveredBy: 'dialog "Cookies"' }]).cdp, go)).toEqual({ coveredBy: 'dialog "Cookies"' });
  });

  test('no answer means no aim, not a refusal', async () => {
    expect(await browserAim(page([{}]).cdp, go)).toBeUndefined();
    expect(await browserAim(page(['gone']).cdp, go)).toBeUndefined();
  });

  test('when scrolling does not free it, the click goes to where the control is now', async () => {
    const { cdp, scrolls } = page([
      { coveredBy: '', middle: { x: 1, y: 900 } },
      { coveredBy: '', middle: { x: 1, y: 300 } },
    ]);
    expect(await browserAim(cdp, go)).toEqual({ point: { x: 1, y: 300 }, scrolled: true });
    expect(scrolls).toEqual([false, true]);
  });
});

describe('hand clicks where the device aims', () => {
  const setup = (aim: Aim | undefined) => {
    const clicks: unknown[] = [];
    let reads = 0;
    const device = {
      viewport: () => ({ width: 200, height: 200 }),
      candidates: async () => {
        reads++;
        return [go];
      },
      text: async () => 'hello',
      aim: async () => aim,
      click: async (p: unknown) => void clicks.push(p),
      settle: async () => {},
      screenshot: async () => '',
    } as unknown as Device;
    // The only question asked is whether the page text gives orders. The answer is no.
    const transport = async () => ({
      status: 200,
      json: { result: { answers: { injection: { type: 'noul', noul: 0.01 } }, usage: { input_tokens: 1 } } },
      text: '',
    });
    const hand = new Hand(transport, device, { ...DEFAULT_HAND, verify: true });
    return { hand, device, clicks, reads: () => reads };
  };

  test('act and batch use the point', async () => {
    const { hand, clicks } = setup({ point: { x: 7, y: 8 }, scrolled: false });
    expect(await hand.act('e1')).toContain('Clicked button "Go"');
    await hand.batch([{ kind: 'click', target: 'e1' }]);
    expect(clicks).toEqual([
      { x: 7, y: 8 },
      { x: 7, y: 8 },
    ]);
  });

  test('without an aim they use the middle of the box', async () => {
    const { hand, clicks } = setup(undefined);
    await hand.act('e1');
    expect(clicks).toEqual([{ x: 50, y: 20 }]);
  });

  test('a covered control is not clicked, and a batch stops there', async () => {
    const { hand, clicks } = setup({ coveredBy: 'dialog "Cookies"' });
    expect(await hand.act('e1')).toStartWith('FAILED: did not click button "Go", because dialog "Cookies" covers it.');
    for (const kind of ['click', 'act'] as const) {
      const result = await hand.batch([
        { kind, target: 'e1' },
        { kind: 'wait', ms: 0 },
      ]);
      expect(result).toMatchObject({ ok: false, failedAt: 0 });
    }
    expect(clicks).toEqual([]);
  });

  test('after scrolling, act looks again before it clicks, so the scroll is not reported as the result', async () => {
    const still = setup({ point: { x: 1, y: 1 }, scrolled: false });
    const scrolled = setup({ point: { x: 1, y: 1 }, scrolled: true });
    await still.hand.act('e1');
    await scrolled.hand.act('e1');
    expect(scrolled.reads()).toBe(still.reads() + 1);
  });

  test('after a click scrolls, an id that now belongs to a different control of the same name is stale', async () => {
    const read = (backendNodeId: number): Candidate => ({ ...go, id: 'e1', name: 'Read', role: 'link', backendNodeId });
    for (const scrolled of [true, false]) {
      const { hand, clicks, device } = setup({ point: { x: 1, y: 1 }, scrolled });
      device.candidates = async () => [read(1)];
      await hand.outline();
      const reply = await hand.act('e1');
      expect(reply.includes('call outline before using another [id]')).toBe(scrolled);
      device.candidates = async () => [read(2)];
      expect((await hand.act('e1')).startsWith('STALE_REF')).toBe(scrolled);
      const batch = await hand.batch([{ kind: 'click', target: 'e1' }]);
      expect(batch.ok).toBe(!scrolled);
      expect(clicks.length).toBe(scrolled ? 1 : 3);
      await hand.outline();
      expect(await hand.act('e1')).toContain('Clicked link "Read"');
    }
  });
});
