import { describe, expect, test } from 'bun:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { AsyncToolRuntime } from '../src/async-tools.ts';
import type { Hand } from '../src/hand.ts';
import { type PipelineStep, runSpeculativePipeline } from '../src/pipeline.ts';

const READ_MS = 100;
const STEP_MS = 25;

/** Each UI action takes STEP_MS, like a real settle. */
function slowHand() {
  const done: string[] = [];
  const act = async (target: string) => {
    await sleep(STEP_MS);
    done.push(target);
    return `Clicked ${target}`;
  };
  const hand = { act } as unknown as Hand;
  return { hand, done };
}

const click = (target: string): PipelineStep => ({ kind: 'act', target, label: `Open ${target}` });

/** A read that owns a timer, clears it on abort, and reports how many timers are live. */
function trackedRead() {
  let live = 0;
  const read = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      live++;
      const timer = setTimeout(() => {
        live--;
        resolve('late');
      }, 10_000);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        live--;
        reject(signal.reason);
      });
    });
  return { read, live: () => live };
}

describe('AsyncToolRuntime', () => {
  test('spawn returns a running handle at once and poll hands each result out once', async () => {
    const rt = new AsyncToolRuntime();
    const t0 = performance.now();
    const h = rt.spawn('notices', async (signal) => {
      await sleep(READ_MS, undefined, { signal });
      return 'Dec 1 notice';
    });
    expect(performance.now() - t0).toBeLessThan(5);
    expect(h).toEqual({ id: h.id, name: 'notices', status: 'running' });

    const t1 = performance.now();
    expect(rt.poll()).toEqual([]);
    expect(performance.now() - t1).toBeLessThan(5);

    await sleep(READ_MS + 30);
    expect(rt.poll('nope')).toEqual([]);
    expect(rt.poll(h.id)).toMatchObject([{ id: h.id, status: 'completed', output: 'Dec 1 notice' }]);
    expect(rt.poll()).toEqual([]);
  });

  test('awaitHandle waits for one tool, and a timeout leaves it running', async () => {
    const rt = new AsyncToolRuntime();
    const slow = rt.spawn('slow', async () => {
      await sleep(60);
      return 1;
    });
    rt.spawn('other', () => 2);
    expect(await rt.awaitHandle(slow.id, 5)).toEqual(slow);
    expect(await rt.awaitHandle(slow.id)).toMatchObject({ status: 'completed', output: 1 });
    // Collected by awaitHandle, so only the other tool is new.
    expect(rt.poll().map((r) => r.name)).toEqual(['other']);
    // A finished tool can be awaited again.
    expect(await rt.awaitHandle(slow.id)).toMatchObject({ output: 1 });
    await expect(rt.awaitHandle('nope')).rejects.toThrow('Unknown async tool handle');
  });

  test('cancel aborts in-flight work, clears its timer and wakes waiters', async () => {
    const rt = new AsyncToolRuntime();
    const { read, live } = trackedRead();
    const h = rt.spawn('read', read);
    const waiting = rt.awaitHandle(h.id, 10_000);
    await sleep(1);
    expect(live()).toBe(1);

    expect(rt.cancel(h.id)).toBe(true);
    expect(live()).toBe(0);
    expect(await waiting).toMatchObject({ id: h.id, status: 'cancelled' });
    expect(rt.cancel(h.id)).toBe(false);
    expect(rt.cancel('nope')).toBe(false);
    expect(rt.poll()).toEqual([]);
  });

  test('a tool cancelled before it starts never runs, and one that ignores the signal stays cancelled', async () => {
    const rt = new AsyncToolRuntime();
    let ran = false;
    rt.cancel(
      rt.spawn('early', () => {
        ran = true;
      }).id,
    );
    const deaf = rt.spawn('deaf', async () => {
      await sleep(10);
      return 'late';
    });
    await sleep(1);
    rt.cancel(deaf.id);
    await sleep(20);
    expect(ran).toBe(false);
    expect(await rt.awaitHandle(deaf.id)).toMatchObject({ status: 'cancelled' });
  });

  test('a synchronous throw and a rejection both become failed results', async () => {
    const rt = new AsyncToolRuntime();
    rt.spawn('sync', () => {
      throw new Error('boom');
    });
    rt.spawn('async', () => Promise.reject('plain'));
    await sleep(1);
    expect(rt.poll()).toMatchObject([
      { name: 'sync', status: 'failed', error: 'boom' },
      { name: 'async', status: 'failed', error: 'plain' },
    ]);
  });

  test('drainAll cancels running tools and returns uncollected results; close also refuses new ones', async () => {
    const rt = new AsyncToolRuntime();
    const { read, live } = trackedRead();
    rt.spawn('a', read);
    rt.spawn('b', read);
    rt.spawn('done', () => 'x');
    await sleep(1);
    expect(live()).toBe(2);
    expect(rt.drainAll()).toMatchObject([{ name: 'done', output: 'x' }]);
    expect(live()).toBe(0);
    rt.spawn('again', () => 1);
    rt.close();
    expect(() => rt.spawn('no', () => 1)).toThrow('closed');
  });
});

describe('async tools in the S0/S1/S2 pipeline', () => {
  const s2ok = async () => ({ approved: true });

  test('a 100 ms read overlaps S0/S1 actions, and poll puts it on the blackboard', async () => {
    const targets = ['e1', 'e2', 'e3', 'e4', 'e5', 'e6'];
    const read = async (signal: AbortSignal) => {
      await sleep(READ_MS, undefined, { signal });
      return { code: '5850' };
    };

    // Before: the read blocks S0, then the steps run.
    const blocking = await runSpeculativePipeline({
      hand: slowHand().hand,
      s0: async function* () {
        await read(new AbortController().signal);
        for (const t of targets) yield click(t);
      },
      s2: s2ok,
    });

    const { hand, done } = slowHand();
    let spawnMs = Number.POSITIVE_INFINITY;
    let actionsBeforeRead = 0;
    const seen: (string | undefined)[] = [];
    const overlapped = await runSpeculativePipeline({
      hand,
      s0: async function* (bb) {
        const t0 = performance.now();
        bb.asyncTools.spawn('notices', async (signal) => {
          const out = await read(signal);
          actionsBeforeRead = done.length;
          return out;
        });
        spawnMs = performance.now() - t0;
        for (const t of targets.slice(0, 3)) yield click(t);
      },
      s1: async function* (bb) {
        for (const t of targets.slice(3)) {
          bb.asyncTools.poll();
          seen.push(bb.observations.notices);
          yield click(t);
        }
        bb.asyncTools.poll();
        seen.push(bb.observations.notices);
      },
      s2: s2ok,
    });

    expect(spawnMs).toBeLessThan(5);
    expect(actionsBeforeRead).toBeGreaterThanOrEqual(2);
    expect(done.sort()).toEqual(targets);
    expect(seen[0]).toBeUndefined();
    expect(seen.at(-1)).toBe('{"code":"5850"}');
    expect(overlapped.blackboard.asyncResults).toHaveLength(1);
    // The first action no longer waits for the read, and the run is shorter by most of it.
    expect(overlapped.ttfaMs ?? 999).toBeLessThan((blocking.ttfaMs ?? 0) - READ_MS / 2);
    expect(overlapped.totalMs).toBeLessThan(blocking.totalMs - READ_MS / 2);
  });

  test('a failed tool is recorded and the pipeline still finishes', async () => {
    const { hand, done } = slowHand();
    const res = await runSpeculativePipeline({
      hand,
      s0: async function* (bb) {
        bb.asyncTools.spawn('bad', () => {
          throw new Error('tab gone');
        });
        bb.asyncTools.spawn('good', () => 'fine');
        yield click('e1');
      },
      s2: s2ok,
    });
    expect(res.ok).toBe(true);
    expect(done).toEqual(['e1']);
    expect(res.blackboard.observations).toEqual({ good: 'fine' });
    expect(res.blackboard.asyncResults.find((r) => r.name === 'bad')).toMatchObject({ status: 'failed', error: 'tab gone' });
  });

  test('S2 can await a read that S0 started before it releases the barrier', async () => {
    const { hand, done } = slowHand();
    const res = await runSpeculativePipeline({
      hand,
      s0: async function* (bb) {
        bb.asyncTools.spawn('policy', () => Promise.reject(new Error('unreachable')));
        yield click('e1');
        yield { kind: 'act', target: 'e4', label: 'Post bill' };
      },
      s2: async (bb) => {
        await sleep(5);
        const read = await bb.asyncTools.awaitHandle('t1');
        return { approved: read.status === 'completed' };
      },
    });
    expect(res.barrierReleased).toBe(false);
    expect(done).toEqual(['e1']);
  });

  test('tools still running at the end are cancelled, including when S2 throws early', async () => {
    const { read, live } = trackedRead();
    const s0 = async function* (bb: Parameters<Parameters<typeof runSpeculativePipeline>[0]['s0']>[0]) {
      bb.asyncTools.spawn('hang', read);
      yield click('e1');
      expect(live()).toBe(1);
    };
    const ok = await runSpeculativePipeline({ hand: slowHand().hand, s0, s2: s2ok });
    expect(ok.ok).toBe(true);
    expect(live()).toBe(0);

    const failing = runSpeculativePipeline({ hand: slowHand().hand, s0, s2: () => Promise.reject(new Error('critic down')) });
    await expect(failing).rejects.toThrow('critic down');
    expect(live()).toBe(0);
  });
});
