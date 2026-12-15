import { describe, expect, test } from 'bun:test';
import { FrameHistory, HAND_EVENT_TAG, InputArbiter, KillSwitch } from '../src/safety.ts';

describe('KillSwitch', () => {
  test('triggers only when Esc is pressed twice within the window', () => {
    const ks = new KillSwitch(1000);
    expect(ks.onEscape(100)).toBe(false);
    expect(ks.stopped).toBe(false);
    expect(ks.onEscape(1500)).toBe(false);
    expect(ks.stopped).toBe(false);
    expect(ks.onEscape(2200)).toBe(true);
    expect(ks.stopped).toBe(true);
    expect(ks.reason).toBe('Esc pressed twice');
    ks.reset();
    expect(ks.stopped).toBe(false);
  });
});

describe('InputArbiter', () => {
  test('ignores agent-tagged events', () => {
    const arbiter = new InputArbiter();
    expect(arbiter.observe({ kind: 'mouseDown', userData: HAND_EVENT_TAG, timeMs: 100 }, true)).toBe('ignore');
    expect(arbiter.lastUserInputMs).toBeUndefined();
  });

  test('kills on double Esc even while idle and interrupts on single user click while busy', () => {
    const arbiter = new InputArbiter();
    expect(arbiter.observe({ kind: 'keyDown', key: 'Escape', timeMs: 100 }, false)).toBe('ignore');
    expect(arbiter.observe({ kind: 'keyDown', key: 'Escape', timeMs: 500 }, false)).toBe('killAll');
    arbiter.killSwitch.reset();
    expect(arbiter.observe({ kind: 'mouseDown', timeMs: 900 }, true)).toBe('interrupt');
    expect(arbiter.idleForMs(1400)).toBe(500);
  });

  test('debounces small trackpad bumps below moveThreshold', () => {
    const arbiter = new InputArbiter({ moveThreshold: 3, moveWindowMs: 250 });
    expect(arbiter.observe({ kind: 'mouseMove', timeMs: 100 }, true)).toBe('ignore');
    expect(arbiter.observe({ kind: 'mouseMove', timeMs: 180 }, true)).toBe('ignore');
    expect(arbiter.observe({ kind: 'mouseMove', timeMs: 220 }, true)).toBe('interrupt');
  });
});

describe('FrameHistory', () => {
  test('flags stale targets only when the screen changed near the click after staleMs', () => {
    const history = new FrameHistory(1500, 16);
    history.record({ seq: 1, tsMs: 0, changedRect: { x: 0, y: 0, w: 1280, h: 800 } });
    history.record({ seq: 2, tsMs: 2000, changedRect: { x: 900, y: 600, w: 100, h: 50 } });
    expect(history.isStale(1, 2100, { x: 100, y: 100 })).toBe(false);
    expect(history.isStale(1, 2100, { x: 920, y: 620 })).toBe(true);
    expect(history.isStale(1, 1000, { x: 920, y: 620 })).toBe(false);
  });

  test('ignores heartbeat frames with null changedRect', () => {
    const history = new FrameHistory(1500, 16);
    history.record({ seq: 1, tsMs: 0, changedRect: null });
    history.record({ seq: 2, tsMs: 2000, changedRect: null });
    expect(history.isStale(1, 2500, { x: 200, y: 200 })).toBe(false);
  });
});
