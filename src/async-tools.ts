/** What `spawn` returns at once, before the tool has done any work. */
export interface AsyncToolHandle {
  readonly id: string;
  readonly name: string;
  readonly status: 'running';
}

interface Settled {
  readonly id: string;
  readonly name: string;
  readonly durationMs: number;
}

export type AsyncToolResult =
  | (Settled & { readonly status: 'completed'; readonly output: unknown })
  | (Settled & { readonly status: 'failed'; readonly error: string })
  | (Settled & { readonly status: 'cancelled' });

/** A tool body. Pass `signal` to fetch, timers and so on: cancelling can only stop work that listens to it. */
export type AsyncToolFn = (signal: AbortSignal) => unknown;

export interface AsyncToolRuntimeOptions {
  /** Called once per completed or failed tool, the first time `poll` or `awaitHandle` hands its result out. */
  readonly onDeliver?: (result: AsyncToolResult) => void;
}

interface ToolRecord {
  readonly handle: AsyncToolHandle;
  readonly startedAt: number;
  readonly controller: AbortController;
  readonly settled: Promise<AsyncToolResult>;
  readonly settle: (result: AsyncToolResult) => void;
  result?: AsyncToolResult;
  delivered: boolean;
}

/**
 * Runs slow tool calls in the background so the caller can keep acting.
 * A tool that throws becomes a `failed` result; it never rejects into the caller.
 */
export class AsyncToolRuntime {
  private readonly records = new Map<string, ToolRecord>();
  private readonly onDeliver: ((result: AsyncToolResult) => void) | undefined;
  private nextId = 1;
  private closed = false;

  constructor(opts: AsyncToolRuntimeOptions = {}) {
    this.onDeliver = opts.onDeliver;
  }

  /** Start `fn` in the background. It begins after the current synchronous code, so `spawn` never waits on it. */
  spawn(name: string, fn: AsyncToolFn): AsyncToolHandle {
    if (this.closed) throw new Error(`Cannot spawn "${name}": the async tool runtime is closed`);
    const handle: AsyncToolHandle = { id: `t${this.nextId++}`, name, status: 'running' };
    const { promise, resolve } = deferred<AsyncToolResult>();
    const rec: ToolRecord = {
      handle,
      startedAt: performance.now(),
      controller: new AbortController(),
      settled: promise,
      settle: resolve,
      delivered: false,
    };
    this.records.set(handle.id, rec);
    void this.run(rec, fn);
    return handle;
  }

  /** Results that finished since they were last handed out, without waiting. Each is returned once. Cancelled tools are left out. */
  poll(id?: string): AsyncToolResult[] {
    const one = id === undefined ? undefined : this.records.get(id);
    const recs = id === undefined ? [...this.records.values()] : one ? [one] : [];
    const fresh: AsyncToolResult[] = [];
    for (const rec of recs) {
      if (!rec.result || rec.delivered || rec.result.status === 'cancelled') continue;
      this.deliver(rec, rec.result);
      fresh.push(rec.result);
    }
    return fresh;
  }

  /**
   * Wait for one tool. Failure and cancellation come back as a status, not a throw.
   * If `timeoutMs` passes first, the still-`running` handle is returned and the tool keeps going.
   */
  async awaitHandle(id: string, timeoutMs?: number): Promise<AsyncToolResult | AsyncToolHandle> {
    const rec = this.records.get(id);
    if (!rec) throw new Error(`Unknown async tool handle "${id}"`);
    let result = rec.result;
    if (!result && timeoutMs === undefined) result = await rec.settled;
    if (!result) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), timeoutMs);
      });
      result = await Promise.race([rec.settled, timeout]);
      clearTimeout(timer);
    }
    if (!result) return rec.handle;
    this.deliver(rec, result);
    return result;
  }

  /** Abort a running tool. Returns false if it is unknown or already finished. Anything it returns later is ignored. */
  cancel(id: string): boolean {
    const rec = this.records.get(id);
    if (!rec || rec.result) return false;
    this.finish(rec, { ...this.base(rec), status: 'cancelled' });
    rec.controller.abort();
    return true;
  }

  /** Cancel everything still running and forget every handle. Returns finished results nobody had collected. */
  drainAll(): AsyncToolResult[] {
    const uncollected = this.poll();
    for (const id of this.records.keys()) this.cancel(id);
    this.records.clear();
    return uncollected;
  }

  /** `drainAll`, and refuse any later `spawn`. */
  close(): AsyncToolResult[] {
    this.closed = true;
    return this.drainAll();
  }

  private async run(rec: ToolRecord, fn: AsyncToolFn): Promise<void> {
    await Promise.resolve();
    if (rec.result) return; // cancelled before it started
    try {
      const output = await fn(rec.controller.signal);
      this.finish(rec, { ...this.base(rec), status: 'completed', output });
    } catch (err) {
      this.finish(rec, { ...this.base(rec), status: 'failed', error: err instanceof Error ? err.message : String(err) });
    }
  }

  private base(rec: ToolRecord): Settled {
    return { id: rec.handle.id, name: rec.handle.name, durationMs: performance.now() - rec.startedAt };
  }

  private finish(rec: ToolRecord, result: AsyncToolResult): void {
    if (rec.result) return;
    rec.result = result;
    rec.settle(result);
  }

  private deliver(rec: ToolRecord, result: AsyncToolResult): void {
    if (rec.delivered) return;
    rec.delivered = true;
    if (result.status !== 'cancelled') this.onDeliver?.(result);
  }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
