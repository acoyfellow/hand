import { describe, expect, test } from 'bun:test';
import { browserCandidates, browserDevice, type Cdp } from '../src/devices/browser.ts';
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

  test('page scans drop elements far outside the view before any per-element round trip', async () => {
    const expressions: string[] = [];
    const cdp: Cdp = {
      async send(method, params = {}) {
        if (method === 'Accessibility.getFullAXTree') return { nodes: [] };
        if (method !== 'Runtime.evaluate') return {};
        if (params.returnByValue === false) expressions.push(String(params.expression));
        return { result: { value: false } };
      },
    };
    await browserCandidates(cdp, { width: 1280, height: 720 });
    const scans = expressions.filter((expression) => expression.includes('nearView'));
    expect(scans.length).toBeGreaterThan(0);
    const element = (top: number) => ({
      localName: 'div',
      matches: (selector: string) => selector.startsWith('a,'),
      getClientRects: () => [1],
      closest: () => null,
      onclick: () => {},
      hasAttribute: () => false,
      getBoundingClientRect: () => ({ top, bottom: top + 20, left: 0, right: 50, width: 50, height: 20 }),
    });
    const inside = element(100);
    const justBelow = element(740);
    const all = [inside, justBelow, element(800), element(5000), element(-5000)];
    const page = {
      body: { contains: () => true },
      createTreeWalker: () => ({ nextNode: () => null }),
      querySelectorAll: (selector: string) => (selector === '*' ? all : []),
    };
    for (const expression of scans) {
      const scan = new Function('document', 'innerWidth', 'innerHeight', 'getComputedStyle', `return ${expression}`);
      const kept = scan(page, 1280, 720, () => ({ visibility: 'visible', display: 'block', cursor: 'auto' }));
      expect([...kept]).toEqual([inside, justBelow]);
      expect(kept.clickable).toEqual([inside, justBelow]);
    }
  });

  const scannedPage = (searchCount: number, vanished = 0) => {
    const calls: string[] = [];
    let failures = vanished;
    const cdp: Cdp = {
      async send(method, params = {}) {
        calls.push(method);
        if (method === 'Runtime.evaluate')
          return String(params.expression).includes('wholeTree') ? { result: { objectId: 'controls' } } : { result: { value: false } };
        if (method === 'DOM.performSearch') return { searchId: 's', resultCount: searchCount };
        if (method === 'Runtime.getProperties')
          return {
            result: [
              { name: '0', value: { objectId: 'one' } },
              { name: 'length', value: { value: 1 } },
              { name: 'size', value: { value: 7 } },
              { name: 'wholeTree', value: { value: false } },
            ],
          };
        if (method === 'Accessibility.getPartialAXTree') {
          if (failures > 0) return { nodes: [{ ignored: true, role: { value: 'none' } }] };
          return { nodes: [{ backendDOMNodeId: 1, role: { value: 'button' }, name: { value: 'Seen' } }] };
        }
        if (method === 'Accessibility.getFullAXTree')
          return { nodes: [1, 2].map((n) => ({ backendDOMNodeId: n, role: { value: 'button' }, name: { value: n === 1 ? 'Seen' : 'In closed root' } })) };
        if (method === 'Runtime.callFunctionOn')
          return { result: { value: { attached: failures-- <= 0, controls: [{ x: 0, y: 0, w: 50, h: 20 }], extras: [] } } };
        if (method === 'DOM.getBoxModel') return { model: { border: [0, 0, 50, 0, 50, 20, 0, 20] } };
        return {};
      },
    };
    return { cdp, count: (method: string) => calls.filter((call) => call === method).length };
  };

  test('controls in view are read one by one when the scan saw the whole page', async () => {
    const { cdp, count } = scannedPage(7);
    expect((await browserCandidates(cdp, { width: 1280, height: 720 })).map((c) => c.name)).toEqual(['Seen']);
    expect(count('Accessibility.getFullAXTree')).toBe(0);
    expect(count('DOM.getBoxModel')).toBe(0);
  });

  test('the whole tree is read when the page holds elements the scan could not see', async () => {
    const { cdp, count } = scannedPage(8);
    expect((await browserCandidates(cdp, { width: 1280, height: 720 })).map((c) => c.name)).toEqual(['Seen', 'In closed root']);
    expect(count('Accessibility.getPartialAXTree')).toBe(0);
  });

  test('a control that vanishes before it is read causes another read', async () => {
    const { cdp, count } = scannedPage(7, 1);
    expect((await browserCandidates(cdp, { width: 1280, height: 720 })).map((c) => c.name)).toEqual(['Seen']);
    expect(count('Accessibility.getPartialAXTree')).toBe(2);
  });

  test('when every quick read fails, the last one reads the whole tree', async () => {
    const { cdp, count } = scannedPage(7, 99);
    expect((await browserCandidates(cdp, { width: 1280, height: 720 })).map((c) => c.name)).toEqual(['Seen', 'In closed root']);
    expect(count('Accessibility.getPartialAXTree')).toBe(2);
  });

  test('fields Chrome draws inside a date input are read without the whole tree, and again if Chrome redraws them', async () => {
    let describes = 0;
    const calls: string[] = [];
    const cdp: Cdp = {
      async send(method, params = {}) {
        calls.push(method);
        if (method === 'Runtime.evaluate') return { result: { objectId: 'scan' } };
        if (method === 'DOM.performSearch') return { searchId: 's', resultCount: 7 };
        if (method === 'Runtime.getProperties')
          return {
            result:
              params.objectId === 'builtIn'
                ? [{ name: '0', value: { objectId: 'date' } }]
                : params.objectId === 'scan'
                  ? [
                      { name: 'builtIn', value: { objectId: 'builtIn' } },
                      { name: 'size', value: { value: 7 } },
                      { name: 'wholeTree', value: { value: false } },
                    ]
                  : [],
          };
        if (method === 'DOM.describeNode') {
          const field = describes++ === 0 ? 10 : 20;
          return {
            node: {
              backendNodeId: 1,
              shadowRoots: [{ backendNodeId: 2, children: [{ backendNodeId: field, localName: 'span', attributes: ['role', 'spinbutton'] }] }],
            },
          };
        }
        if (method === 'Accessibility.getPartialAXTree')
          return {
            nodes: [{ backendDOMNodeId: params.backendNodeId, ignored: params.backendNodeId === 10, role: { value: 'spinbutton' }, name: { value: 'Day' } }],
          };
        if (method === 'Runtime.callFunctionOn') return { result: { value: { attached: true, controls: [], extras: [] } } };
        if (method === 'DOM.getBoxModel') return { model: { border: [0, 0, 50, 0, 50, 20, 0, 20] } };
        return {};
      },
    };
    expect((await browserCandidates(cdp, { width: 1280, height: 720 })).map((c) => [c.name, c.backendNodeId])).toEqual([['Day', 20]]);
    expect(calls).not.toContain('Accessibility.getFullAXTree');
  });

  const rebuildingPage = (connected: boolean, rebuilds: number) => {
    let reads = 0;
    const cdp: Cdp = {
      async send(method, params = {}) {
        if (method === 'Accessibility.getFullAXTree') {
          reads++;
          return { nodes: [1, 2].map((n) => ({ backendDOMNodeId: reads * 10 + n, role: { value: 'button' }, name: { value: `Button ${n}` } })) };
        }
        if (method === 'DOM.getBoxModel') {
          if (reads <= rebuilds && Number(params.backendNodeId) % 10 === 2) throw new Error('Could not compute box model.');
          return { model: { border: [0, 0, 50, 0, 50, 20, 0, 20] } };
        }
        if (method === 'DOM.resolveNode') return { object: { objectId: 'node' } };
        if (method === 'Runtime.callFunctionOn') return { result: { value: connected } };
        return { result: { value: false } };
      },
    };
    return { cdp, reads: () => reads };
  };

  test('a page that rebuilds during a read is read again instead of losing controls', async () => {
    const page = rebuildingPage(false, 1);
    const controls = await browserCandidates(page.cdp, { width: 1280, height: 720 });
    expect(controls.map((c) => c.name)).toEqual(['Button 1', 'Button 2']);
    expect(page.reads()).toBe(2);
  });

  test('a control that is on the page but has no box does not cause another read', async () => {
    const page = rebuildingPage(true, 99);
    expect(await browserCandidates(page.cdp, { width: 1280, height: 720 })).toHaveLength(1);
    expect(page.reads()).toBe(1);
  });

  test('a page that never stops rebuilding is read at most three times', async () => {
    const page = rebuildingPage(false, 99);
    expect(await browserCandidates(page.cdp, { width: 1280, height: 720 })).toHaveLength(1);
    expect(page.reads()).toBe(3);
  });
});

describe('settle waits for the requests an action started', () => {
  test('reads again once the answer is in, even if the page looked still before', async () => {
    const r = recorder([frame('Load'), frame('Load'), frame('Finished'), frame('Finished')]);
    let checks = 0;
    const out = await waitUntilSettled(r.read, {
      pollMs: 35,
      timeoutMs: 800,
      sleep: r.sleep,
      before: candidateFingerprint(frame('Load')),
      busy: () => checks++ < 3,
    });
    expect(out[0]?.name).toBe('Finished');
    expect(r.sleeps).toEqual([55, 20, 20, 35, 35]);
  });

  test('gives up on a request that never ends', async () => {
    const r = recorder([frame('Load')]);
    const out = await waitUntilSettled(r.read, {
      sleep: () => new Promise((resolve) => setTimeout(resolve, 1)),
      before: candidateFingerprint(frame('Load')),
      busy: () => true,
      busyTimeoutMs: 30,
    });
    expect(out[0]?.name).toBe('Load');
    expect(r.reads()).toBe(2);
  });

  const device = async () => {
    const listeners = new Map<string, (params: any) => void>();
    const sent: string[] = [];
    const cdp: Cdp = {
      async send(method) {
        sent.push(method);
        if (method === 'Page.getLayoutMetrics') return { cssVisualViewport: { clientWidth: 100, clientHeight: 100 } };
        if (method === 'Accessibility.getFullAXTree') return { nodes: [] };
        if (method === 'DOM.resolveNode') return { object: { objectId: 'o' } };
        return { result: { value: false } };
      },
      on: (event, listener) => listeners.set(event, listener),
    };
    const dev = await browserDevice(cdp);
    await dev.candidates();
    const request = (requestId: string, type = 'Fetch', loaderId = 'old') =>
      listeners.get('Network.requestWillBeSent')?.({ requestId, type, frameId: 'f', loaderId });
    const settleMs = async () => {
      const start = performance.now();
      await dev.settle();
      return performance.now() - start;
    };
    return { dev, request, settleMs, sent, emit: (event: string, params: object) => listeners.get(event)?.(params) };
  };

  test('waits for a request made after the click, not for one open before it or for images', async () => {
    const d = await device();
    d.request('poll');
    await d.dev.click({ x: 1, y: 1 });
    d.request('picture', 'Image');
    expect(await d.settleMs()).toBeLessThan(150);
    await d.dev.click({ x: 1, y: 1 });
    d.request('save');
    setTimeout(() => d.emit('Network.loadingFinished', { requestId: 'save' }), 250);
    expect(await d.settleMs()).toBeGreaterThan(240);
  });

  test('a new document ends the wait for what the old page asked', async () => {
    const d = await device();
    await d.dev.click({ x: 1, y: 1 });
    d.request('save');
    d.emit('Network.responseReceived', { requestId: 'next', type: 'Document', frameId: 'f', loaderId: 'new' });
    expect(await d.settleMs()).toBeLessThan(150);
  });

  test('after typing in a search box, waits for the pause before suggestions are asked for', async () => {
    const d = await device();
    const box = (role: string) => ({ id: 'e1', role, name: 'Search', x: 0, y: 0, w: 10, h: 10, backendNodeId: 1 });
    await d.dev.typeInto(box('textbox'), 'a').catch(() => undefined);
    expect(await d.settleMs()).toBeLessThan(200);
    await d.dev.typeInto(box('searchbox'), 'false');
    expect(await d.settleMs()).toBeGreaterThan(290);
    await d.dev.click({ x: 1, y: 1 });
    expect(await d.settleMs()).toBeLessThan(200);
  });

  test('Enter and Space carry their text, so forms submit and buttons press', async () => {
    const keys: unknown[] = [];
    const dev = await browserDevice({
      send: async (method, params) => {
        if (method === 'Input.dispatchKeyEvent') keys.push([params?.type, params?.key, params?.text]);
        return { cssVisualViewport: { clientWidth: 1, clientHeight: 1 } };
      },
    });
    for (const key of ['Enter', 'space', 'tab']) await dev.pressKey?.(key);
    expect(keys).toEqual([
      ['keyDown', 'Enter', '\r'],
      ['keyUp', 'Enter', undefined],
      ['keyDown', ' ', ' '],
      ['keyUp', ' ', undefined],
      ['rawKeyDown', 'Tab', undefined],
      ['keyUp', 'Tab', undefined],
    ]);
  });

  test('a session without events works as before', async () => {
    const sent: string[] = [];
    await browserDevice({
      send: async (method) => {
        sent.push(method);
        return { cssVisualViewport: { clientWidth: 1, clientHeight: 1 } };
      },
    });
    expect(sent).not.toContain('Network.enable');
  });
});
