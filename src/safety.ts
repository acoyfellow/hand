import type { Box } from './perceive.ts';

export const HAND_EVENT_TAG = 0x48414e4441580001n;

export class KillSwitch {
  private lastEscapeMs: number | undefined;
  private stopReason: string | undefined;

  constructor(readonly windowMs = 1000) {}

  get reason(): string | undefined {
    return this.stopReason;
  }

  get stopped(): boolean {
    return this.stopReason !== undefined;
  }

  onEscape(atMs: number): boolean {
    if (this.lastEscapeMs !== undefined && atMs >= this.lastEscapeMs && atMs - this.lastEscapeMs <= this.windowMs) {
      this.trigger('Esc pressed twice');
      this.lastEscapeMs = undefined;
      return true;
    }
    this.lastEscapeMs = atMs;
    return false;
  }

  trigger(reason: string): void {
    if (this.stopReason === undefined) this.stopReason = reason;
  }

  reset(): void {
    this.stopReason = undefined;
    this.lastEscapeMs = undefined;
  }
}

export type InputEventKind = 'keyDown' | 'keyUp' | 'flagsChanged' | 'mouseDown' | 'mouseUp' | 'mouseMove' | 'mouseDrag' | 'scroll';

export interface ObservedInput {
  readonly kind: InputEventKind;
  readonly key?: string;
  readonly userData?: bigint | number;
  readonly timeMs: number;
}

export type ArbiterDecision = 'ignore' | 'interrupt' | 'killAll';

export class InputArbiter {
  readonly killSwitch: KillSwitch;
  private moves: number[] = [];
  private lastInputMs: number | undefined;

  constructor(
    readonly opts: {
      readonly escapeWindowMs?: number;
      readonly moveThreshold?: number;
      readonly moveWindowMs?: number;
      readonly eventTag?: bigint | number;
    } = {},
  ) {
    this.killSwitch = new KillSwitch(opts.escapeWindowMs ?? 1000);
  }

  get lastUserInputMs(): number | undefined {
    return this.lastInputMs;
  }

  idleForMs(nowMs: number): number {
    return this.lastInputMs === undefined ? Number.POSITIVE_INFINITY : Math.max(0, nowMs - this.lastInputMs);
  }

  observe(event: ObservedInput, agentBusy: boolean): ArbiterDecision {
    const tag = this.opts.eventTag ?? HAND_EVENT_TAG;
    if (event.userData !== undefined && BigInt(event.userData) === BigInt(tag)) return 'ignore';

    if (event.kind === 'keyDown' && event.key?.toLowerCase() === 'escape') {
      this.lastInputMs = event.timeMs;
      if (this.killSwitch.onEscape(event.timeMs)) return 'killAll';
      return agentBusy ? 'interrupt' : 'ignore';
    }

    this.lastInputMs = event.timeMs;
    if (!agentBusy) return 'ignore';

    switch (event.kind) {
      case 'keyDown':
      case 'mouseDown':
      case 'scroll':
      case 'mouseDrag':
      case 'flagsChanged':
        return 'interrupt';
      case 'mouseMove': {
        const windowMs = this.opts.moveWindowMs ?? 250;
        const threshold = this.opts.moveThreshold ?? 3;
        this.moves = this.moves.filter((ts) => event.timeMs - ts <= windowMs);
        this.moves.push(event.timeMs);
        return this.moves.length >= threshold ? 'interrupt' : 'ignore';
      }
      case 'keyUp':
      case 'mouseUp':
        return 'ignore';
    }
  }
}

export interface FrameEntry {
  readonly seq: number;
  readonly tsMs: number;
  readonly changedRect?: Box | null;
}

export class FrameHistory {
  private readonly entries: FrameEntry[] = [];

  constructor(
    readonly staleMs = 1500,
    readonly capacity = 64,
  ) {}

  record(entry: FrameEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.capacity) this.entries.splice(0, this.entries.length - this.capacity);
  }

  get latest(): FrameEntry | undefined {
    return this.entries[this.entries.length - 1];
  }

  isStale(seq: number | undefined, nowMs: number, point?: { x: number; y: number }, radius = 48): boolean {
    if (seq === undefined) return false;
    const base = this.entries.find((entry) => entry.seq === seq);
    if (!base) return false;
    if (nowMs - base.tsMs <= this.staleMs) return false;
    const later = this.entries.filter((entry) => entry.seq > seq);
    if (later.length === 0) return false;
    if (!point) return true;
    for (const entry of later) {
      if (entry.changedRect === undefined) return true;
      if (entry.changedRect === null) continue;
      const rect = entry.changedRect;
      const overlaps = point.x + radius >= rect.x && point.x - radius <= rect.x + rect.w && point.y + radius >= rect.y && point.y - radius <= rect.y + rect.h;
      if (overlaps) return true;
    }
    return false;
  }
}
