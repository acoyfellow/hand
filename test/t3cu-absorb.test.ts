import { describe, expect, test } from 'bun:test';
import { browserCandidates, type Cdp } from '../src/devices/browser.ts';
import type { Candidate } from '../src/perceive.ts';
import { candidateFingerprint, waitUntilSettled } from '../src/settle.ts';

const frame = (name: string): Candidate[] => [{ id: 'e1', role: 'button', name, x: 0, y: 0, w: 80, h: 30, backendNodeId: 1 }];

const recorder = (frames: Candidate[][]) => {
  let reads = 0;
  const sleeps: number[] = [];
  return {
    read: async () => frames[Math.min(reads++, frames.length - 1)] as Candidate[],
    sleep: async (ms: number) => {
      sleeps.push(ms);
    },
    reads: () => reads,
    sleeps,
  };
};

describe('change-gated settle', () => {
  test('a change already visible needs one read with no initial wait, then one stability poll', async () => {
    const r = recorder([frame('Ready'), frame('Ready')]);
    const out = await waitUntilSettled(r.read, { pollMs: 35, timeoutMs: 800, sleep: r.sleep, before: candidateFingerprint(frame('Loading')) });
    expect(out[0]?.name).toBe('Ready');
    expect(r.reads()).toBe(2);
    expect(r.sleeps).toEqual([35]);
  });

  test('no visible change waits the bounded unchanged window once, then stops', async () => {
    const r = recorder([frame('Same'), frame('Same')]);
    await waitUntilSettled(r.read, { pollMs: 35, timeoutMs: 800, sleep: r.sleep, before: candidateFingerprint(frame('Same')), unchangedWaitMs: 55 });
    expect(r.reads()).toBe(2);
    expect(r.sleeps).toEqual([55]);
  });

  test('a late change caught by the second read keeps polling until stable', async () => {
    const r = recorder([frame('Same'), frame('Loading'), frame('Ready'), frame('Ready')]);
    const out = await waitUntilSettled(r.read, { pollMs: 35, timeoutMs: 800, sleep: r.sleep, before: candidateFingerprint(frame('Same')) });
    expect(out[0]?.name).toBe('Ready');
    expect(r.reads()).toBe(4);
    expect(r.sleeps).toEqual([55, 35, 35]);
  });

  test('without a before fingerprint the original initial-wait path is unchanged', async () => {
    const r = recorder([frame('Ready'), frame('Ready')]);
    await waitUntilSettled(r.read, { initialMs: 25, pollMs: 35, timeoutMs: 800, sleep: r.sleep });
    expect(r.sleeps).toEqual([25, 35]);
  });
});

describe('pipelined browser outline', () => {
  const fakeCdp = (n: number) => {
    let inFlight = 0;
    let maxInFlight = 0;
    const cdp: Cdp = {
      async send(method, params = {}) {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight--;
        if (method === 'Accessibility.getFullAXTree')
          return {
            nodes: [
              ...Array.from({ length: n }, (_, i) => ({ backendDOMNodeId: i + 1, role: { value: 'button' }, name: { value: `b${i + 1}` } })),
              { backendDOMNodeId: 1, role: { value: 'button' }, name: { value: 'duplicate' } },
              { backendDOMNodeId: 999, role: { value: 'generic' }, name: { value: 'ignored' } },
            ],
          };
        if (method === 'DOM.getBoxModel') {
          const id = params.backendNodeId as number;
          const y = (n - id) * 10;
          return { model: { border: [0, y, 50, y, 50, y + 8, 0, y + 8] } };
        }
        if (method === 'Runtime.evaluate') return { result: { value: false } };
        return {};
      },
    };
    return { cdp, maxInFlight: () => maxInFlight };
  };

  test('keeps first-seen order and dedupe while overlapping CDP round trips', async () => {
    const f = fakeCdp(10);
    const cands = await browserCandidates(f.cdp, { width: 1280, height: 800 });
    expect(cands.map((c) => c.name)).toEqual(Array.from({ length: 10 }, (_, i) => `b${10 - i}`));
    expect(cands.map((c) => c.id)).toEqual(Array.from({ length: 10 }, (_, i) => `e${i + 1}`));
    expect(f.maxInFlight()).toBeGreaterThan(1);
  });
});
