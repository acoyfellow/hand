import { describe, expect, test } from 'bun:test';
import { type BatchStep, type Device, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';
import { executeStreamActions, nextScreenTrust, parseActionLine, permitsAction } from '../src/stream-dsl.ts';

function fakeDevice(initialCandidates: Candidate[]) {
  let candidateScans = 0;
  let settles = 0;
  let screenshots = 0;
  const values: Record<string, string> = {};
  const keys: string[] = [];
  let focusIndex = 0;

  const device: Device = {
    viewport: () => ({ width: 1280, height: 800 }),
    screenshot: async () => {
      screenshots++;
      return 'ZmFrZQ==';
    },
    marked: async () => 'ZmFrZQ==',
    gridShot: async () => ({ img: 'ZmFrZQ==', cells: {} }),
    candidates: async () => {
      candidateScans++;
      return initialCandidates;
    },
    click: async () => {},
    typeInto: async (c, text) => {
      values[c.id] = text;
      const idx = initialCandidates.findIndex((x) => x.id === c.id);
      if (idx >= 0) focusIndex = idx;
    },
    typeFocused: async (text) => {
      const target = initialCandidates[focusIndex];
      if (!target) throw new Error('no focused element');
      values[target.id] = text;
    },
    pressKey: async (key) => {
      keys.push(key);
      if (key.toLowerCase() === 'tab') focusIndex = Math.min(initialCandidates.length - 1, focusIndex + 1);
      if (key.toLowerCase() === 'shift+tab') focusIndex = Math.max(0, focusIndex - 1);
    },
    setValue: async (c, value) => {
      values[c.id] = value;
      return true;
    },
    settle: async () => {
      settles++;
    },
    text: async () => JSON.stringify(values),
  };

  return {
    device,
    stats: () => ({ candidateScans, settles, screenshots, values, keys }),
  };
}

function makeFormCandidates(count: number): Candidate[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `e${i + 1}`,
    backendNodeId: i + 1,
    role: i === count - 1 ? 'combobox' : 'textbox',
    name: `Field ${i + 1}`,
    x: 40,
    y: 40 + i * 44,
    w: 240,
    h: 32,
  }));
}

const dummyTransport = async () => {
  throw new Error('transport should not be called for ref-addressed batch or stream focus chain');
};

const handOn = (device: Device) =>
  new Hand(dummyTransport, device, { model: 'clef', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false });

describe('Glance & Batch', () => {
  test('parses tab, shift_tab, and key actions and permits focusOnly chaining', () => {
    expect(parseActionLine('tab')).toEqual({ kind: 'tab' });
    expect(parseActionLine('shift_tab')).toEqual({ kind: 'shift_tab' });
    expect(parseActionLine('key Escape')).toEqual({ kind: 'key', key: 'Escape' });

    const cands = makeFormCandidates(3);
    let trust = nextScreenTrust('asObserved', { kind: 'act', target: 'e1' }, cands);
    expect(trust).toBe('focusOnly');
    expect(permitsAction(trust, { kind: 'type', text: 'Acme' })).toBe(true);
    expect(permitsAction(trust, { kind: 'tab' })).toBe(true);
    trust = nextScreenTrust(trust, { kind: 'tab' }, cands);
    expect(trust).toBe('focusOnly');
    expect(permitsAction(trust, { kind: 'type', text: 'INV-9021' })).toBe(true);
    expect(permitsAction(trust, { kind: 'shift_tab' })).toBe(true);
  });

  test('executeStreamActions chains type -> tab -> type -> tab in one burst via typeFocused', async () => {
    const cands = makeFormCandidates(4);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    async function* chunks() {
      yield 'type "Apex Industrial" e1\n';
      yield 'tab\n';
      yield 'type "INV-9021"\n';
      yield 'tab\n';
      yield 'type "2026-04-15"\n';
      yield 'done "filled header"\n';
    }

    const res = await executeStreamActions(hand, chunks(), cands);
    expect(res.done).toBe(true);
    expect(res.trustStopped).toBe(false);
    expect(stats().values).toEqual({
      e1: 'Apex Industrial',
      e2: 'INV-9021',
      e3: '2026-04-15',
    });
    expect(stats().keys).toEqual(['Tab', 'Tab']);
    expect(stats().screenshots).toBe(0);
  });

  test('hand.batch fills a 13-field form in 1 candidate scan and 1 settle with 0 screenshots', async () => {
    const cands = makeFormCandidates(13);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    const steps: BatchStep[] = [
      { kind: 'type', text: 'Apex Industrial', into: 'e1' },
      { kind: 'key', key: 'Tab' },
      { kind: 'type', text: 'INV-9021' },
      { kind: 'key', key: 'Tab' },
      { kind: 'type', text: '2026-04-15' },
      { kind: 'type', text: 'Steel Beam', into: 'e4' },
      { kind: 'type', text: '4', into: 'e5' },
      { kind: 'type', text: '125.00', into: 'e6' },
      { kind: 'type', text: 'Bolts M12', into: 'e7' },
      { kind: 'type', text: '20', into: 'e8' },
      { kind: 'type', text: '3.50', into: 'e9' },
      { kind: 'type', text: 'Freight', into: 'e10' },
      { kind: 'type', text: '1', into: 'e11' },
      { kind: 'type', text: '85.00', into: 'e12' },
      { kind: 'select', value: 'Net 30', into: 'e13' },
    ];

    const res = await hand.batch(steps);
    expect(res.ok).toBe(true);
    expect(res.completed).toBe(steps.length);
    expect(stats().candidateScans).toBe(1);
    expect(stats().settles).toBe(1);
    expect(stats().screenshots).toBe(0);
    expect(Object.keys(stats().values).length).toBe(13);
    expect(stats().values.e1).toBe('Apex Industrial');
    expect(stats().values.e2).toBe('INV-9021');
    expect(stats().values.e3).toBe('2026-04-15');
    expect(stats().values.e13).toBe('Net 30');
  });

  test('hand.batch blocks the entire burst upfront if any step contains denied text', async () => {
    const cands = makeFormCandidates(3);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    const res = await hand.batch([
      { kind: 'type', text: 'Safe value', into: 'e1' },
      { kind: 'type', text: 'rm -rf /', into: 'e2' },
    ]);

    expect(res.ok).toBe(false);
    expect(res.completed).toBe(0);
    expect(res.failedAt).toBe(1);
    expect(stats().values).toEqual({});
    expect(stats().candidateScans).toBe(0);
  });

  test('hand.batch stops cleanly on missing ref and reports failedAt for surgical repair', async () => {
    const cands = makeFormCandidates(2);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    const res = await hand.batch([
      { kind: 'type', text: 'First', into: 'e1' },
      { kind: 'type', text: 'Missing', into: 'e99' },
      { kind: 'type', text: 'Never reached', into: 'e2' },
    ]);

    expect(res.ok).toBe(false);
    expect(res.completed).toBe(1);
    expect(res.failedAt).toBe(1);
    expect(stats().values).toEqual({ e1: 'First' });
  });

  test('hand.select skips screenshot when targeting an exact ref', async () => {
    const cands = makeFormCandidates(2);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    const out = await hand.select('Net 30', 'e2');
    expect(out).toContain('Net 30');
    expect(stats().screenshots).toBe(0);
  });

  test('pressKey and batch block Space/Enter activation keys without confirm (prevents Tab+Space risk bypass)', async () => {
    const cands = makeFormCandidates(2);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);

    const blockedDirect = await hand.pressKey('Space');
    expect(blockedDirect).toContain('BLOCKED');
    expect(stats().keys).toEqual([]);

    const blockedBatch = await hand.batch([
      { kind: 'key', key: 'Tab' },
      { kind: 'key', key: 'Space' },
    ]);
    expect(blockedBatch.ok).toBe(false);
    expect(blockedBatch.failedAt).toBe(1);
    expect(blockedBatch.results.at(-1)).toContain('BLOCKED');
    expect(stats().keys).toEqual(['Tab']);

    const allowedConfirmed = await hand.batch([{ kind: 'key', key: 'Space', confirm: true }]);
    expect(allowedConfirmed.ok).toBe(true);
    expect(stats().keys).toEqual(['Tab', 'Space']);
  });

  test('batch rejects ref-addressed type/select after a layout-mutating act (prevents stale id mis-writes)', async () => {
    const cands: Candidate[] = [...makeFormCandidates(2), { id: 'e3', backendNodeId: 3, role: 'button', name: 'Add line', x: 40, y: 180, w: 120, h: 32 }];
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);
    hand.act = async () => 'Clicked button "Add line" (p=1.00).';

    const res = await hand.batch([
      { kind: 'act', target: 'e3', confirm: true },
      { kind: 'type', text: '8.25', into: 'e2' },
    ]);
    expect(res.ok).toBe(false);
    expect(res.failedAt).toBe(1);
    expect(res.results.at(-1)).toContain('STALE_REF');
    expect(stats().values.e2).toBeUndefined();
  });

  test('batch stops immediately when act returns STALE_REF', async () => {
    const cands = makeFormCandidates(2);
    const { device, stats } = fakeDevice(cands);
    const hand = handOn(device);
    hand.act = async () => 'STALE_REF: [e2] changed role';

    const res = await hand.batch([
      { kind: 'act', target: 'e2' },
      { kind: 'type', text: 'Should not run' },
    ]);
    expect(res.ok).toBe(false);
    expect(res.failedAt).toBe(0);
    expect(stats().values).toEqual({});
  });

  test('batch click burst clicks multiple targets in 1 candidate scan and 1 settle, while blocking risky buttons without confirm', async () => {
    const clicks: Array<{ x: number; y: number }> = [];
    let candCalls = 0;
    let settleCalls = 0;
    const cands: Candidate[] = [
      { id: 'e1', role: 'button', name: 'Relay R0', backendNodeId: 1, x: 10, y: 10, w: 40, h: 20 },
      { id: 'e2', role: 'button', name: 'Relay R1', backendNodeId: 2, x: 60, y: 10, w: 40, h: 20 },
      { id: 'e3', role: 'button', name: 'Relay R2', backendNodeId: 3, x: 110, y: 10, w: 40, h: 20 },
      { id: 'e4', role: 'button', name: 'Delete everything', backendNodeId: 4, x: 160, y: 10, w: 80, h: 20 },
    ];
    const device: Device = {
      viewport: () => ({ width: 800, height: 600 }),
      screenshot: async () => '',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => {
        candCalls++;
        return cands;
      },
      click: async (pt) => {
        clicks.push(pt);
      },
      typeInto: async () => {},
      setValue: async () => true,
      settle: async () => {
        settleCalls++;
      },
    };
    const hand = new Hand(async () => ({ status: 500, json: null, text: '' }), device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.5,
      minMargin: 0.6,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
    });

    const ok = await hand.batch([
      { kind: 'click', target: 'e1' },
      { kind: 'click', target: 'Relay R1' },
      { kind: 'click', target: 'e3' },
    ]);
    expect(ok.ok).toBe(true);
    expect(ok.completed).toBe(3);
    expect(clicks.length).toBe(3);
    expect(candCalls).toBe(1);
    expect(settleCalls).toBe(1);

    const blocked = await hand.batch([{ kind: 'click', target: 'Delete everything' }]);
    expect(blocked.ok).toBe(false);
    expect(blocked.failedAt).toBe(0);
    expect(blocked.results[0]).toMatch(/^BLOCKED/);
    expect(clicks.length).toBe(3);
  });

  test('Hand.drag and batch drag step invoke device.drag smoothly', async () => {
    const drags: Array<{ from: { x: number; y: number }; to: { x: number; y: number }; opts?: unknown }> = [];
    const dev: Device = {
      viewport: () => ({ width: 1920, height: 1080 }),
      screenshot: async () => '',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => [],
      click: async () => {},
      drag: async (from, to, opts) => {
        drags.push({ from, to, opts });
      },
      typeInto: async () => {},
      setValue: async () => true,
      settle: async () => {},
    };
    const hand = new Hand(async () => ({ status: 500, json: null, text: '' }), dev, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.5,
      minMargin: 0.6,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
    });
    const msg = await hand.drag({ x: 960, y: 540 }, { x: 1150, y: 515 }, { steps: 10, button: 'left' });
    expect(msg).toContain('Dragged (960,540) -> (1150,515)');
    const burst = await hand.batch([{ kind: 'drag', from: { x: 100, y: 200 }, to: { x: 300, y: 220 }, steps: 8, button: 'right' }]);
    expect(burst.ok).toBe(true);
    expect(drags.length).toBe(2);
    expect(drags[1]?.to).toEqual({ x: 300, y: 220 });
  });

  test('Hand.holdDrag and batch hold_drag stream through multiple waypoints', async () => {
    const paths: Array<ReadonlyArray<{ readonly x: number; readonly y: number }>> = [];
    const dev: Device = {
      viewport: () => ({ width: 1920, height: 1080 }),
      screenshot: async () => '',
      marked: async () => '',
      gridShot: async () => ({ img: '', cells: {} }),
      candidates: async () => [],
      click: async () => {},
      holdDrag: async (pts) => {
        paths.push(pts);
      },
      typeInto: async () => {},
      setValue: async () => true,
      settle: async () => {},
    };
    const hand = new Hand(async () => ({ status: 500, json: null, text: '' }), dev, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.5,
      minMargin: 0.6,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
    });
    const pts = [
      { x: 300, y: 200 },
      { x: 600, y: 400 },
      { x: 900, y: 650 },
    ];
    const msg = await hand.holdDrag(pts, { durationMs: 300, button: 'left' });
    expect(msg).toContain('3 waypoints');
    const burst = await hand.batch([{ kind: 'hold_drag', points: pts, durationMs: 250 }]);
    expect(burst.ok).toBe(true);
    expect(paths.length).toBe(2);
    expect(paths[1]?.length).toBe(3);
  });
});
