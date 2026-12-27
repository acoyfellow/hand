import { type AsyncToolResult, AsyncToolRuntime } from './async-tools.ts';
import type { BatchStep, Hand } from './hand.ts';

export type PipelineLayer = 's0' | 's1' | 's2';

export type StepReversibility = 'reversible' | 'commit_barrier';

export type PipelineStep = BatchStep & {
  readonly barrier?: boolean;
  readonly reversible?: boolean;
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
  readonly ok: boolean;
}

export interface PipelineBlackboard {
  readonly startedAt: number;
  ttfaMs: number | undefined;
  readonly observations: Record<string, string>;
  /**
   * Background reads for any layer: `spawn` one, keep yielding steps, then `poll` or `awaitHandle` it.
   * Completed output lands in `observations` under the tool's name when it is collected, so use distinct names.
   * Tools still running when the pipeline ends are cancelled. Steps do not wait for them, so keep them read-only.
   */
  readonly asyncTools: AsyncToolRuntime;
  /** Every collected tool result, including failures. */
  readonly asyncResults: AsyncToolResult[];
  readonly applied: AppliedEvent[];
  readonly patchesApplied: AppliedEvent[];
  readonly failedSteps: AppliedEvent[];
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
  readonly failureReason?: string;
  readonly verdict: S2Verdict;
  readonly blackboard: PipelineBlackboard;
}

const COMMIT_BARRIER_TARGET_RE =
  /\b(?:post|submit|send|pay|buy|purchase|delete|remove|trash|approve|approval|confirm|publish|merge|transfer|wire|charge|checkout)\b/i;

const ACTIVATION_KEYS = new Set(['enter', 'return', 'space', ' ']);

const BARE_REF_RE = /^e\d+$/i;

const FAILURE_RESULT_RE =
  /^(?:BLOCKED|DENIED|UNSURE|STOP|STALE[_ ]REF|ERROR|SKIPPED|Step \d+ failed|Could not|No text fields|No dropdowns|This device does not support)/i;

export function isFailureResult(result: string): boolean {
  return FAILURE_RESULT_RE.test(result.trim());
}

export function classifyStep(step: PipelineStep): StepReversibility {
  if (step.barrier) return 'commit_barrier';
  if (step.kind === 'key') {
    return ACTIVATION_KEYS.has(step.key.trim().toLowerCase()) ? 'commit_barrier' : 'reversible';
  }
  if (step.kind === 'act') {
    const label = (step.label ?? '').trim();
    // Fail-closed: a bare ref like "e15" with no label could be "Post bill".
    // Require either an explicit reversible: true or a non-destructive semantic label.
    if (!label && BARE_REF_RE.test(step.target.trim()) && !step.reversible) {
      return 'commit_barrier';
    }
    const target = `${label} ${step.target}`;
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
 *    before the Hard Commit Barrier, which ONLY releases irreversible actions when S2 approves
 *    and every preceding burst/patch/commit step succeeded.
 */
export async function runSpeculativePipeline(opts: SpeculativePipelineOptions): Promise<SpeculativePipelineResult> {
  const startedAt = performance.now();
  const observations: Record<string, string> = {};
  const asyncResults: AsyncToolResult[] = [];
  const asyncTools = new AsyncToolRuntime({
    onDeliver: (result) => {
      asyncResults.push(result);
      if (result.status === 'completed') observations[result.name] = observationText(result.output);
    },
  });
  const bb: PipelineBlackboard = {
    startedAt,
    ttfaMs: undefined,
    observations,
    asyncTools,
    asyncResults,
    applied: [],
    patchesApplied: [],
    failedSteps: [],
    heldAtBarrier: [],
    barrierReleased: false,
  };
  try {
    return await runLayers(opts, bb);
  } finally {
    // Collects results nobody polled for, and cancels the rest even when a layer throws.
    asyncTools.close();
  }
}

function observationText(output: unknown): string {
  if (typeof output === 'string') return output;
  try {
    return JSON.stringify(output) ?? String(output);
  } catch {
    return String(output);
  }
}

async function runLayers(opts: SpeculativePipelineOptions, bb: PipelineBlackboard): Promise<SpeculativePipelineResult> {
  const { startedAt } = bb;
  let execChain: Promise<void> = Promise.resolve();

  const enqueueStep = (layer: PipelineLayer, step: PipelineStep, isPatch = false): Promise<AppliedEvent | null> => {
    const rev = classifyStep(step);
    if (layer !== 's2' && rev === 'commit_barrier') {
      bb.heldAtBarrier.push(step);
      return Promise.resolve(null);
    }
    let recorded: AppliedEvent | null = null;
    const next = execChain.then(async () => {
      const result = await executeOne(opts.hand, step, layer === 's2');
      const atMs = performance.now() - startedAt;
      if (bb.ttfaMs === undefined) bb.ttfaMs = atMs;
      const ok = !isFailureResult(result);
      const ev: AppliedEvent = { layer, step, atMs, result, ok };
      bb.applied.push(ev);
      if (isPatch) bb.patchesApplied.push(ev);
      if (!ok) bb.failedSteps.push(ev);
      recorded = ev;
    });
    execChain = next.catch(() => {});
    return next.then(() => recorded);
  };

  // Launch S2 critic immediately in parallel so it overlaps with S0 + S1.
  const s2Promise = opts.s2(bb);
  // S2 can reject while S0/S1 are still acting. It is rethrown at the barrier; this stops an unhandled rejection before then.
  s2Promise.catch(() => {});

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
          const hasResult = idx < batchRes.results.length;
          const result = hasResult ? (batchRes.results[idx] ?? 'ERROR: empty result') : 'SKIPPED_AFTER_BATCH_FAILURE';
          const ok = hasResult && !isFailureResult(result) && (batchRes.failedAt === undefined || idx < batchRes.failedAt);
          const ev: AppliedEvent = { layer, step, atMs, result, ok };
          bb.applied.push(ev);
          if (!ok) bb.failedSteps.push(ev);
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
      if (step.kind === 'act') await flushBurst();
    }
    await flushBurst();
  };

  const producers: Promise<void>[] = [drain('s0', opts.s0(bb))];
  if (opts.s1) producers.push(drain('s1', opts.s1(bb)));

  await Promise.all(producers);
  await execChain;

  // Hard Commit Barrier: await S2 verdict before releasing any irreversible step.
  const verdict = await s2Promise;
  bb.s2Verdict = verdict;

  if (!verdict.approved) {
    return {
      ok: false,
      ttfaMs: bb.ttfaMs,
      totalMs: performance.now() - startedAt,
      barrierReleased: false,
      patchesApplied: bb.patchesApplied.length,
      heldSteps: bb.heldAtBarrier.length,
      failureReason: verdict.reason ?? 'S2 rejected commit barrier',
      verdict,
      blackboard: bb,
    };
  }

  // Apply S2 patches first; abort immediately if any patch fails so we never commit broken state.
  if (verdict.patches?.length) {
    for (const patch of verdict.patches) {
      const ev = await enqueueStep('s2', patch, true);
      if (ev && !ev.ok) {
        return {
          ok: false,
          ttfaMs: bb.ttfaMs,
          totalMs: performance.now() - startedAt,
          barrierReleased: false,
          patchesApplied: bb.patchesApplied.length,
          heldSteps: bb.heldAtBarrier.length,
          failureReason: `S2 patch failed: ${ev.result}`,
          verdict,
          blackboard: bb,
        };
      }
    }
    await execChain;
  }

  // If S0/S1 had unrecovered failures and S2 provided no patches to repair them, refuse commit.
  if (bb.failedSteps.length > 0 && !verdict.patches?.length) {
    const firstErr = bb.failedSteps[0]?.result ?? 'S0/S1 step failed';
    return {
      ok: false,
      ttfaMs: bb.ttfaMs,
      totalMs: performance.now() - startedAt,
      barrierReleased: false,
      patchesApplied: bb.patchesApplied.length,
      heldSteps: bb.heldAtBarrier.length,
      failureReason: `Commit barrier held due to unrecovered S0/S1 failure: ${firstErr}`,
      verdict,
      blackboard: bb,
    };
  }

  // Execute commit barrier steps sequentially, halting immediately on the first failed commit step.
  if (bb.heldAtBarrier.length) {
    bb.barrierReleased = true;
    for (const commitStep of bb.heldAtBarrier) {
      const confirmed: PipelineStep = commitStep.kind === 'act' || commitStep.kind === 'key' ? { ...commitStep, confirm: true } : commitStep;
      const ev = await enqueueStep('s2', confirmed, false);
      if (ev && !ev.ok) {
        return {
          ok: false,
          ttfaMs: bb.ttfaMs,
          totalMs: performance.now() - startedAt,
          barrierReleased: true,
          patchesApplied: bb.patchesApplied.length,
          heldSteps: bb.heldAtBarrier.length,
          failureReason: `Commit step failed: ${ev.result}`,
          verdict,
          blackboard: bb,
        };
      }
    }
    await execChain;
  } else {
    bb.barrierReleased = true;
  }

  return {
    ok: true,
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
    return res.results[0] ?? 'ERROR: batch type returned no result';
  }
  if (step.kind === 'select') {
    const res = await hand.batch([step]);
    return res.results[0] ?? 'ERROR: batch select returned no result';
  }
  const res = await hand.batch([step]);
  return res.results[0] ?? 'ERROR: batch step returned no result';
}
