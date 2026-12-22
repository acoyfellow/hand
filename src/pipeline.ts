import type { BatchStep, Hand } from './hand.ts';

export type PipelineLayer = 's0' | 's1' | 's2';

export type StepReversibility = 'reversible' | 'commit_barrier';

export type PipelineStep = BatchStep & {
  readonly barrier?: boolean;
  readonly label?: string;
};

export interface S2Verdict {
  readonly approved: boolean;
  readonly reason?: string;
  readonly patches?: readonly PipelineStep[];
}

export interface AppliedEvent {
  readonly layer: PipelineLayer;
  readonly step: PipelineStep;
  readonly atMs: number;
  readonly result: string;
}

export interface PipelineBlackboard {
  readonly startedAt: number;
  ttfaMs: number | undefined;
  readonly observations: Record<string, string>;
  readonly applied: AppliedEvent[];
  readonly patchesApplied: AppliedEvent[];
  readonly heldAtBarrier: PipelineStep[];
  barrierReleased: boolean;
  s2Verdict?: S2Verdict;
}

export interface SpeculativePipelineResult {
  readonly ok: boolean;
  readonly ttfaMs: number | undefined;
  readonly totalMs: number;
  readonly barrierReleased: boolean;
  readonly patchesApplied: number;
  readonly heldSteps: number;
  readonly verdict: S2Verdict;
  readonly blackboard: PipelineBlackboard;
}

const COMMIT_BARRIER_TARGET_RE =
  /\b(?:post|submit|send|pay|buy|purchase|delete|remove|trash|approve|approval|confirm|publish|merge|transfer|wire|charge|checkout)\b/i;

const ACTIVATION_KEYS = new Set(['enter', 'return', 'space', ' ']);

export function classifyStep(step: PipelineStep): StepReversibility {
  if (step.barrier) return 'commit_barrier';
  if (step.kind === 'key') {
    return ACTIVATION_KEYS.has(step.key.trim().toLowerCase()) ? 'commit_barrier' : 'reversible';
  }
  if (step.kind === 'act') {
    const target = `${step.label ?? ''} ${step.target}`;
    return COMMIT_BARRIER_TARGET_RE.test(target) ? 'commit_barrier' : 'reversible';
  }
  return 'reversible';
}

export interface SpeculativePipelineOptions {
  readonly hand: Pick<Hand, 'batch' | 'act' | 'type' | 'select' | 'pressKey' | 'typeFocused'>;
  /** S0 (Reflex / Scout): ultra-fast reversible opening moves (low TTFA). */
  readonly s0: (bb: PipelineBlackboard) => AsyncIterable<PipelineStep>;
  /** S1 (Streaming Form-Filler): fast multi-field bursts emitted concurrently. */
  readonly s1?: (bb: PipelineBlackboard) => AsyncIterable<PipelineStep>;
  /** S2 (Async Critic & Commit Barrier): verifies cross-tab rules, emits surgical patches, and gates irreversible commits. */
  readonly s2: (bb: PipelineBlackboard) => Promise<S2Verdict>;
}

/**
 * Speculative 3-layer computer-use pipeline (S0 -> S1 -> S2):
 *  - S0 fires zero-regret reversible actions immediately (minimizing Time to First Action).
 *  - S1 streams form-fill bursts concurrently via Hand.batch().
 *  - S2 runs asynchronously in parallel; its surgical patches overwrite speculative mistakes
 *    before the Hard Commit Barrier, which ONLY releases irreversible actions when S2 approves.
 */
export async function runSpeculativePipeline(opts: SpeculativePipelineOptions): Promise<SpeculativePipelineResult> {
  const startedAt = performance.now();
  const bb: PipelineBlackboard = {
    startedAt,
    ttfaMs: undefined,
    observations: {},
    applied: [],
    patchesApplied: [],
    heldAtBarrier: [],
    barrierReleased: false,
  };

  let execChain: Promise<void> = Promise.resolve();

  const enqueueStep = (layer: PipelineLayer, step: PipelineStep, isPatch = false): Promise<void> => {
    const rev = classifyStep(step);
    if (layer !== 's2' && rev === 'commit_barrier') {
      bb.heldAtBarrier.push(step);
      return Promise.resolve();
    }
    const next = execChain.then(async () => {
      const result = await executeOne(opts.hand, step, layer === 's2');
      const atMs = performance.now() - startedAt;
      if (bb.ttfaMs === undefined) bb.ttfaMs = atMs;
      const ev: AppliedEvent = { layer, step, atMs, result };
      bb.applied.push(ev);
      if (isPatch) bb.patchesApplied.push(ev);
    });
    execChain = next.catch(() => {});
    return next;
  };

  // Launch S2 critic immediately in parallel so it overlaps with S0 + S1.
  const s2Promise = opts.s2(bb);

  const drain = async (layer: 's0' | 's1', iter: AsyncIterable<PipelineStep>): Promise<void> => {
    const reversibleBurst: PipelineStep[] = [];
    const flushBurst = async () => {
      if (!reversibleBurst.length) return;
      const chunk = reversibleBurst.splice(0, reversibleBurst.length);
      if (chunk.length === 1) {
        const only = chunk[0];
        if (only) await enqueueStep(layer, only);
        return;
      }
      const next = execChain.then(async () => {
        const batchRes = await opts.hand.batch(chunk);
        const atMs = performance.now() - startedAt;
        if (bb.ttfaMs === undefined) bb.ttfaMs = atMs;
        chunk.forEach((step, idx) => {
          bb.applied.push({ layer, step, atMs, result: batchRes.results[idx] ?? 'ok' });
        });
      });
      execChain = next.catch(() => {});
      await next;
    };

    for await (const step of iter) {
      if (classifyStep(step) === 'commit_barrier') {
        await flushBurst();
        bb.heldAtBarrier.push(step);
        continue;
      }
      // Execute S0's very first step immediately without waiting for a burst so TTFA is minimized.
      if (layer === 's0' && bb.ttfaMs === undefined) {
        await enqueueStep(layer, step);
        continue;
      }
      reversibleBurst.push(step);
      // Flush immediately on layout-changing acts so subsequent steps see settled DOM.
      if (step.kind === 'act') await flushBurst();
    }
    await flushBurst();
  };

  // Run S0 immediately; S1 runs right alongside S0 sharing the ordered execution queue.
  const producers: Promise<void>[] = [drain('s0', opts.s0(bb))];
  if (opts.s1) producers.push(drain('s1', opts.s1(bb)));

  await Promise.all(producers);
  await execChain;

  // Hard Commit Barrier: await S2 verdict before releasing any irreversible step.
  const verdict = await s2Promise;
  bb.s2Verdict = verdict;

  if (verdict.patches?.length) {
    for (const patch of verdict.patches) {
      await enqueueStep('s2', patch, true);
    }
    await execChain;
  }

  if (verdict.approved && bb.heldAtBarrier.length) {
    bb.barrierReleased = true;
    for (const commitStep of bb.heldAtBarrier) {
      const confirmed: PipelineStep = commitStep.kind === 'act' || commitStep.kind === 'key' ? { ...commitStep, confirm: true } : commitStep;
      await enqueueStep('s2', confirmed, false);
    }
    await execChain;
  } else if (verdict.approved && !bb.heldAtBarrier.length) {
    bb.barrierReleased = true;
  }

  return {
    ok: verdict.approved,
    ttfaMs: bb.ttfaMs,
    totalMs: performance.now() - startedAt,
    barrierReleased: bb.barrierReleased,
    patchesApplied: bb.patchesApplied.length,
    heldSteps: bb.heldAtBarrier.length,
    verdict,
    blackboard: bb,
  };
}

async function executeOne(
  hand: Pick<Hand, 'batch' | 'act' | 'type' | 'select' | 'pressKey' | 'typeFocused'>,
  step: PipelineStep,
  fromS2: boolean,
): Promise<string> {
  if (step.kind === 'act') return hand.act(step.target, Boolean(step.confirm || fromS2));
  if (step.kind === 'key') return hand.pressKey(step.key, Boolean(step.confirm || fromS2));
  if (step.kind === 'type') {
    if (!step.into) return hand.typeFocused(step.text);
    const res = await hand.batch([step]);
    return res.results[0] ?? 'typed';
  }
  if (step.kind === 'select') {
    const res = await hand.batch([step]);
    return res.results[0] ?? 'selected';
  }
  const res = await hand.batch([step]);
  return res.results[0] ?? 'ok';
}
