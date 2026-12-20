import type { Candidate } from './perceive.ts';

export function candidateFingerprint(cands: readonly Candidate[]): string {
  return cands.map((c) => `${c.role}|${c.name}|${Math.round(c.x)}|${Math.round(c.y)}|${Math.round(c.w)}|${Math.round(c.h)}`).join('\n');
}

export interface SettleOptions {
  readonly initialMs?: number;
  readonly pollMs?: number;
  readonly timeoutMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly before?: string;
  readonly unchangedWaitMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function waitUntilSettled(readCandidates: () => Promise<Candidate[]>, opts: SettleOptions = {}): Promise<Candidate[]> {
  const initialMs = opts.initialMs ?? 40;
  const pollMs = opts.pollMs ?? 50;
  const timeoutMs = opts.timeoutMs ?? 1200;
  const sleep = opts.sleep ?? defaultSleep;
  const start = performance.now();

  if (opts.before !== undefined)
    return changeGatedSettle(readCandidates, opts.before, { pollMs, timeoutMs, sleep, start, unchangedWaitMs: opts.unchangedWaitMs ?? 55 });
  if (initialMs > 0) await sleep(initialMs);
  let previous = await readCandidates();
  let previousKey = candidateFingerprint(previous);

  while (performance.now() - start + pollMs <= timeoutMs) {
    await sleep(pollMs);
    const current = await readCandidates();
    const currentKey = candidateFingerprint(current);
    if (currentKey === previousKey) return current;
    previous = current;
    previousKey = currentKey;
  }
  return previous;
}

async function changeGatedSettle(
  readCandidates: () => Promise<Candidate[]>,
  before: string,
  o: { pollMs: number; timeoutMs: number; sleep: (ms: number) => Promise<void>; start: number; unchangedWaitMs: number },
): Promise<Candidate[]> {
  let previous = await readCandidates();
  let previousKey = candidateFingerprint(previous);
  let wait = o.pollMs;
  if (previousKey === before) {
    await o.sleep(o.unchangedWaitMs);
    const again = await readCandidates();
    const againKey = candidateFingerprint(again);
    if (againKey === previousKey) return again;
    previous = again;
    previousKey = againKey;
  }
  while (performance.now() - o.start + wait <= o.timeoutMs) {
    await o.sleep(wait);
    const current = await readCandidates();
    const currentKey = candidateFingerprint(current);
    if (currentKey === previousKey) return current;
    previous = current;
    previousKey = currentKey;
    wait = o.pollMs;
  }
  return previous;
}
