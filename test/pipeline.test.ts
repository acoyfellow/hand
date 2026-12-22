import { describe, expect, test } from 'bun:test';
import { type Device, Hand } from '../src/hand.ts';
import type { Candidate } from '../src/perceive.ts';
import { classifyStep, runSpeculativePipeline } from '../src/pipeline.ts';

function makeDevice() {
  const values: Record<string, string> = {};
  const clicks: string[] = [];
  const cands: Candidate[] = [
    { id: 'e1', backendNodeId: 1, role: 'textbox', name: 'Vendor', x: 10, y: 10, w: 200, h: 30 },
    { id: 'e2', backendNodeId: 2, role: 'textbox', name: 'Invoice number', x: 10, y: 50, w: 200, h: 30 },
    { id: 'e3', backendNodeId: 3, role: 'combobox', name: 'Line 7 cost code', x: 10, y: 90, w: 200, h: 30 },
    { id: 'e4', backendNodeId: 4, role: 'button', name: 'Post bill', x: 10, y: 140, w: 120, h: 34 },
  ];
  let focus = 0;

  const device: Device = {
    viewport: () => ({ width: 1280, height: 800 }),
    screenshot: async () => 'ZmFrZQ==',
    marked: async () => 'ZmFrZQ==',
    gridShot: async () => ({ img: 'ZmFrZQ==', cells: {} }),
    candidates: async () => cands,
    click: async () => {},
    typeInto: async (c, text) => {
      values[c.id] = text;
      const idx = cands.findIndex((x) => x.id === c.id);
      if (idx >= 0) focus = idx;
    },
    typeFocused: async (text) => {
      const c = cands[focus];
      if (c) values[c.id] = text;
    },
    pressKey: async (key) => {
      if (key.toLowerCase() === 'tab') focus = Math.min(cands.length - 1, focus + 1);
    },
    setValue: async (c, value) => {
      values[c.id] = value;
      return true;
    },
    settle: async () => {},
    text: async () => JSON.stringify(values),
  };

  const hand = new Hand(
    async () => {
      throw new Error('no model');
    },
    device,
    { model: 'clef', method: 'ax_text', tau: 0.5, riskTau: 0.5, injectionTau: 0.5, verify: false },
  );
  hand.act = async (target: string) => {
    clicks.push(target);
    return `Clicked ${target}`;
  };

  return { hand, values, clicks };
}

describe('Speculative S0/S1/S2 Pipeline', () => {
  test('classifies reversible edits vs irreversible commit barriers', () => {
    expect(classifyStep({ kind: 'type', text: 'Acme', into: 'e1' })).toBe('reversible');
    expect(classifyStep({ kind: 'key', key: 'Tab' })).toBe('reversible');
    expect(classifyStep({ kind: 'act', target: 'e2', label: 'Add line' })).toBe('reversible');
    expect(classifyStep({ kind: 'act', target: 'e4', label: 'Post bill' })).toBe('commit_barrier');
    expect(classifyStep({ kind: 'key', key: 'Space' })).toBe('commit_barrier');
    expect(classifyStep({ kind: 'key', key: 'Enter' })).toBe('commit_barrier');
  });

  test('S0 achieves instant TTFA while S2 runs concurrently and patches a speculative S1 mistake before Post bill', async () => {
    const { hand, values, clicks } = makeDevice();

    const res = await runSpeculativePipeline({
      hand,
      s0: async function* () {
        // S0 fires immediately with zero waiting on S2
        yield { kind: 'type', text: 'Apex Industrial Supply', into: 'e1' };
      },
      s1: async function* () {
        yield { kind: 'type', text: 'INV-2026-4819', into: 'e2' };
        // S1 speculatively guesses Freight-In before S2 reads the Dec 1 notice
        yield { kind: 'select', value: '5400 Freight-In', into: 'e3' };
        // S1 attempts to queue Post bill -> held at Commit Barrier!
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async () => {
        // Simulate slower S2 critic reading cross-tab Vendor notices
        await new Promise((r) => setTimeout(r, 80));
        return {
          approved: true,
          patches: [{ kind: 'select', value: '5850 Site Logistics', into: 'e3' }],
        };
      },
    });

    expect(res.ok).toBe(true);
    expect(res.barrierReleased).toBe(true);
    expect(res.patchesApplied).toBe(1);
    expect(res.heldSteps).toBe(1);
    // S0 must act well before S2's 80ms delay completes
    expect(res.ttfaMs).toBeDefined();
    expect(res.ttfaMs ?? 999).toBeLessThan(40);
    // S2 patch overwrote S1's speculative Freight-In before Post bill fired
    expect(values).toEqual({
      e1: 'Apex Industrial Supply',
      e2: 'INV-2026-4819',
      e3: '5850 Site Logistics',
    });
    expect(clicks).toEqual(['e4']);
  });

  test('Hard Commit Barrier blocks Post bill when S2 rejects', async () => {
    const { hand, values, clicks } = makeDevice();

    const res = await runSpeculativePipeline({
      hand,
      s0: async function* () {
        yield { kind: 'type', text: 'Apex Industrial Supply', into: 'e1' };
      },
      s1: async function* () {
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async () => ({
        approved: false,
        reason: 'Blank 8th line detected; refusing to post.',
      }),
    });

    expect(res.ok).toBe(false);
    expect(res.barrierReleased).toBe(false);
    expect(res.heldSteps).toBe(1);
    expect(values.e1).toBe('Apex Industrial Supply');
    // Post bill MUST NOT have executed
    expect(clicks).toEqual([]);
  });

  test('classifyStep fails closed on unlabeled bare ref acts (e.g. e15 could be Post bill)', () => {
    expect(classifyStep({ kind: 'act', target: 'e15' })).toBe('commit_barrier');
    expect(classifyStep({ kind: 'act', target: 'e15', reversible: true })).toBe('reversible');
    expect(classifyStep({ kind: 'act', target: 'e15', label: 'Vendor notices' })).toBe('reversible');
  });

  test('failed S1 batch marks unrun steps as failed/skipped and refuses to click Post bill', async () => {
    const { hand, clicks } = makeDevice();
    const res = await runSpeculativePipeline({
      hand,
      s0: async function* () {
        yield { kind: 'type', text: 'Apex', into: 'e1' };
      },
      s1: async function* () {
        yield { kind: 'type', text: 'INV-1', into: 'e99' }; // missing ref -> batch fails
        yield { kind: 'type', text: 'Never runs', into: 'e2' };
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async () => ({ approved: true }),
    });
    expect(res.ok).toBe(false);
    expect(res.barrierReleased).toBe(false);
    expect(res.blackboard.failedSteps.length).toBeGreaterThanOrEqual(2);
    expect(res.blackboard.applied.some((e) => e.result === 'SKIPPED_AFTER_BATCH_FAILURE')).toBe(true);
    expect(clicks).toEqual([]);
  });

  test('failed S2 patch halts before Commit Barrier and never clicks Post bill', async () => {
    const { hand, clicks } = makeDevice();
    const res = await runSpeculativePipeline({
      hand,
      s0: async function* () {
        yield { kind: 'type', text: 'Apex', into: 'e1' };
      },
      s1: async function* () {
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async () => ({
        approved: true,
        patches: [{ kind: 'select', value: '5850 Site Logistics', into: 'e99' }], // missing ref
      }),
    });
    expect(res.ok).toBe(false);
    expect(res.barrierReleased).toBe(false);
    expect(res.failureReason).toContain('S2 patch failed');
    expect(clicks).toEqual([]);
  });

  test('failed First approval stops commit sequence before Post bill', async () => {
    const { hand, clicks } = makeDevice();
    hand.act = async (target: string) => {
      clicks.push(target);
      if (target === 'First approval') return 'BLOCKED: First approval failed';
      return `Clicked ${target}`;
    };
    const res = await runSpeculativePipeline({
      hand,
      s0: async function* () {
        yield { kind: 'type', text: 'Apex', into: 'e1' };
      },
      s1: async function* () {
        yield { kind: 'act', target: 'First approval', label: 'First approval' };
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async () => ({ approved: true }),
    });
    expect(res.ok).toBe(false);
    expect(res.failureReason).toContain('Commit step failed');
    expect(clicks).toEqual(['First approval']);
  });
});
