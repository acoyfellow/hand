import { randomBytes } from 'node:crypto';
import type { Device, ElementState } from '../hand.ts';
import type { Box, Candidate } from '../perceive.ts';
import {
  type AuditLog,
  type EgressPolicy,
  type FetchLike,
  isCanonicalLinkId,
  type SignedControllerManifest,
  sha256Hex,
  type TargetLinkGuard,
  verifyControllerManifest,
} from '../security.ts';

export interface TargetStateHeader {
  readonly stateId: string;
  readonly rootId: string;
  readonly generation: number;
  readonly epoch: number;
  readonly lane: 'visual' | 'semantic';
}

export interface TargetReceipt {
  readonly id: string;
  readonly action: string;
  readonly stateId?: string;
  readonly idempotencyKey?: string;
  readonly delivery: 'delivered_verified' | 'delivered_unverified' | 'not_delivered' | 'uncertain';
  readonly mechanism: 'semantic_api' | 'visual_pixel' | 'browser_cdp' | 'terminal_shell' | 'none';
  readonly retrySafe: boolean;
  readonly code?: string;
  readonly detail: string;
}

export interface TerminalCommandResult {
  readonly ok: boolean;
  readonly output: string;
  readonly error?: string;
  readonly returnCode: number;
  readonly workingDirectory?: string;
}

export class StaleStateError extends Error {
  constructor(
    readonly stateId: string,
    readonly detail: string,
  ) {
    super(`STALE_STATE: ${detail} (state_id=${stateId})`);
  }
}

export interface CloudflareTargetDeviceOptions {
  readonly baseUrl: string;
  readonly targetId: string;
  readonly bearerToken: string;
  /** Required, non-empty, canonical. The device fails closed without it. */
  readonly sandboxId: string;
  readonly viewport?: { width: number; height: number };
  readonly fetchImpl?: FetchLike;
  readonly linkGuard?: TargetLinkGuard;
  readonly egressPolicy?: EgressPolicy;
  readonly executable?: string;
  readonly manifest?: SignedControllerManifest;
  readonly manifestTrustAnchor?: string;
  readonly audit?: AuditLog;
  readonly computerPathPrefix?: string;
  readonly browserPathPrefix?: string;
  readonly terminalPathPrefix?: string;
}

interface RemoteNode {
  ref: string;
  role: string;
  name: string;
  value?: string;
  checked?: boolean;
  enabled?: boolean;
  bounds?: { x: number; y: number; width: number; height: number };
  injectionText?: string;
}

interface ComputerCandidate extends Candidate {
  readonly ref: string;
  readonly value?: string;
  readonly checked?: boolean;
  readonly disabled?: boolean;
}

export class CloudflareTargetDevice implements Device {
  readonly receipts: TargetReceipt[] = [];
  private readonly fetcher: FetchLike;
  private readonly baseUrl: string;
  private readonly computerPrefix: string;
  private readonly browserPrefix: string;
  private readonly terminalPrefix: string;
  private readonly vp: { width: number; height: number };
  private latestSemanticState?: TargetStateHeader;
  private latestVisualState?: TargetStateHeader;
  private latestNodes: RemoteNode[] = [];
  private browserSessionId?: string;
  private nextIdempotencyKey?: string;

  constructor(private readonly opts: CloudflareTargetDeviceOptions) {
    // Fail closed at construction: a missing/empty sandbox id would otherwise
    // let every request bypass TargetLinkGuard, and a non-canonical target id
    // (e.g. `x/../tgt_1`) would alias another target via the URL path.
    if (typeof opts.sandboxId !== 'string' || opts.sandboxId === '' || !isCanonicalLinkId(opts.sandboxId)) {
      throw new Error('SANDBOX_ID_REQUIRED: CloudflareTargetDevice needs a non-empty canonical sandboxId.');
    }
    if (typeof opts.targetId !== 'string' || opts.targetId === '' || !isCanonicalLinkId(opts.targetId)) {
      throw new Error(`NON_CANONICAL_ID: CloudflareTargetDevice refuses target id ${JSON.stringify(opts.targetId)}.`);
    }
    this.fetcher = opts.fetchImpl ?? fetch;
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.computerPrefix = opts.computerPathPrefix ?? `/targets/${opts.targetId}/computer`;
    this.browserPrefix = opts.browserPathPrefix ?? `/targets/${opts.targetId}/browser`;
    this.terminalPrefix = opts.terminalPathPrefix ?? `/targets/${opts.targetId}/terminal`;
    this.vp = opts.viewport ?? { width: 1280, height: 800 };

    if (opts.manifest && opts.manifestTrustAnchor) {
      const check = verifyControllerManifest(opts.manifest, opts.manifestTrustAnchor, undefined, opts.audit);
      if (!check.verified) {
        throw new Error(`${check.code}: ${check.reason}`);
      }
    }
  }

  get targetId(): string {
    return this.opts.targetId;
  }

  viewport(): { width: number; height: number } {
    return this.vp;
  }

  stateHeader(): TargetStateHeader | undefined {
    return this.latestSemanticState ?? this.latestVisualState;
  }

  withNextIdempotencyKey(key: string): void {
    this.nextIdempotencyKey = key;
  }

  private consumeIdempotencyKey(): string | undefined {
    const key = this.nextIdempotencyKey;
    this.nextIdempotencyKey = undefined;
    return key;
  }

  private checkBoundaries(method: string, fullPath: string): void {
    // Fail closed: never skip TargetLinkGuard because of a missing/empty sandbox id.
    if (!this.opts.sandboxId || !isCanonicalLinkId(this.opts.sandboxId)) {
      throw new Error('SANDBOX_ID_REQUIRED: CloudflareTargetDevice refuses requests without a canonical sandboxId.');
    }
    if (this.opts.linkGuard) {
      const auth = this.opts.linkGuard.authorize(this.opts.sandboxId, this.opts.targetId, this.opts.audit);
      if (!auth.allowed) {
        throw new Error(`${auth.code}: ${auth.reason}`);
      }
    }
    if (this.opts.egressPolicy) {
      const parsed = new URL(`${this.baseUrl}${fullPath}`);
      const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
      const decision = this.opts.egressPolicy.evaluate(
        {
          executable: this.opts.executable ?? '/usr/local/bin/bun',
          host: parsed.hostname,
          port,
          method,
          path: parsed.pathname,
        },
        this.opts.audit,
      );
      if (!decision.allowed) {
        throw new Error(`${decision.code}: ${decision.reason}`);
      }
    }
  }

  private async requestJson<T>(
    prefix: string,
    route: string,
    method: 'GET' | 'POST' | 'DELETE',
    body?: Record<string, unknown>,
  ): Promise<{ status: number; json: T }> {
    const fullPath = `${prefix}${route}`;
    this.checkBoundaries(method, fullPath);
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.opts.bearerToken}`,
    };
    if (this.opts.sandboxId) {
      headers['x-noca-sandbox-id'] = this.opts.sandboxId;
    }
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    const res = await this.fetcher(`${this.baseUrl}${fullPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json()) as T;
    return { status: res.status, json };
  }

  private recordReceipt(receipt: Omit<TargetReceipt, 'id'>): TargetReceipt {
    const created: TargetReceipt = {
      id: `rcpt_${randomBytes(5).toString('hex')}`,
      ...receipt,
    };
    this.receipts.push(created);
    return created;
  }

  async candidates(): Promise<ComputerCandidate[]> {
    const res = await this.requestJson<{
      ok: boolean;
      data?: {
        state: {
          header: {
            state_id: string;
            root_id: string;
            root_generation: number;
            resource_epoch: number;
          };
          nodes: RemoteNode[];
        };
      };
      error?: { code: string; message: string };
    }>(this.computerPrefix, '/accessibility/snapshot', 'POST', {
      scope: { type: 'desktop' },
      view: 'actionable',
      retain: true,
    });
    if (!res.json.ok || !res.json.data) {
      throw new Error(res.json.error ? `${res.json.error.code}: ${res.json.error.message}` : `HTTP_${res.status}`);
    }
    const { header, nodes } = res.json.data.state;
    this.latestSemanticState = {
      stateId: header.state_id,
      rootId: header.root_id,
      generation: header.root_generation,
      epoch: header.resource_epoch,
      lane: 'semantic',
    };
    this.latestNodes = nodes;
    return nodes.map((node, index) => ({
      id: `e${index + 1}`,
      ref: node.ref,
      role: node.role,
      name: node.name,
      backendNodeId: index + 1,
      x: node.bounds?.x ?? 0,
      y: node.bounds?.y ?? 0,
      w: node.bounds?.width ?? 100,
      h: node.bounds?.height ?? 32,
      value: node.value,
      checked: node.checked,
      disabled: node.enabled === false,
    }));
  }

  async text(): Promise<string> {
    if (this.latestNodes.length === 0) {
      await this.candidates();
    }
    return this.latestNodes
      .map((node) => {
        if (node.injectionText) return `${node.name}\n${node.injectionText}`;
        return node.value ? `${node.name}: ${node.value}` : node.name;
      })
      .join('\n');
  }

  async screenshot(): Promise<string> {
    const res = await this.requestJson<{
      ok: boolean;
      data?: {
        state: {
          header: { state_id: string; root_id: string; root_generation: number; resource_epoch: number };
          image?: {
            media_type: string;
            disposition: 'inline' | 'artifact';
            decoded_bytes: number;
            sha256: string;
            base64?: string;
            artifact_id?: string;
          };
        };
      };
      error?: { code: string; message: string };
    }>(this.computerPrefix, '/screenshot/', 'GET');

    if (!res.json.ok || !res.json.data?.state.image) {
      throw new Error(res.json.error ? `${res.json.error.code}: ${res.json.error.message}` : 'SCREENSHOT_UNAVAILABLE');
    }
    const { header, image } = res.json.data.state;
    this.latestVisualState = {
      stateId: header.state_id,
      rootId: header.root_id,
      generation: header.root_generation,
      epoch: header.resource_epoch,
      lane: 'visual',
    };

    let bytes: Uint8Array;
    if (image.disposition === 'inline' && image.base64) {
      bytes = Uint8Array.from(Buffer.from(image.base64, 'base64'));
    } else if (image.disposition === 'artifact' && image.artifact_id) {
      const fullPath = `${this.computerPrefix}/artifacts/${encodeURIComponent(image.artifact_id)}`;
      this.checkBoundaries('GET', fullPath);
      const artRes = await this.fetcher(`${this.baseUrl}${fullPath}`, {
        headers: {
          authorization: `Bearer ${this.opts.bearerToken}`,
          ...(this.opts.sandboxId ? { 'x-noca-sandbox-id': this.opts.sandboxId } : {}),
        },
      });
      if (!artRes.ok) throw new Error(`ARTIFACT_HTTP_${artRes.status}`);
      bytes = new Uint8Array(await artRes.arrayBuffer());
    } else {
      throw new Error('INVALID_SCREENSHOT_DISPOSITION');
    }

    const isPng = bytes.byteLength >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (!isPng || bytes.byteLength !== image.decoded_bytes || sha256Hex(bytes) !== image.sha256) {
      throw new Error('SCREENSHOT_INTEGRITY_FAILED');
    }
    return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
  }

  async marked(_cands: Candidate[]): Promise<string> {
    return this.screenshot();
  }

  async gridShot(region: Box, n = 4): Promise<{ img: string; cells: Record<string, Box> }> {
    const img = await this.screenshot();
    const cells: Record<string, Box> = {};
    const cw = region.w / n;
    const ch = region.h / n;
    const rows = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        cells[`${rows[r]}${c + 1}`] = {
          x: region.x + c * cw,
          y: region.y + r * ch,
          w: cw,
          h: ch,
        };
      }
    }
    return { img, cells };
  }

  private async dispatchComputerAction(lane: 'semantic' | 'visual', actionName: string, actions: Record<string, unknown>[]): Promise<void> {
    if (lane === 'semantic' && !this.latestSemanticState) {
      await this.candidates();
    }
    if (lane === 'visual' && !this.latestVisualState) {
      await this.screenshot();
    }
    const state = lane === 'semantic' ? this.latestSemanticState : this.latestVisualState;
    if (!state) throw new Error('NO_OBSERVED_STATE');
    const idempotencyKey = this.consumeIdempotencyKey();

    let res: {
      status: number;
      json: {
        ok: boolean;
        data?: {
          final_successor_state_id?: string;
          resource_epoch?: number;
          results?: { status: string; detail: string }[];
        };
        error?: { code: string; message: string };
      };
    };

    try {
      res = await this.requestJson(this.computerPrefix, '/actions', 'POST', {
        state_id: state.stateId,
        actions,
        ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
      });
    } catch (error) {
      this.recordReceipt({
        action: actionName,
        stateId: state.stateId,
        idempotencyKey,
        delivery: 'uncertain',
        mechanism: lane === 'semantic' ? 'semantic_api' : 'visual_pixel',
        retrySafe: Boolean(idempotencyKey),
        code: 'TRANSPORT_UNCERTAIN',
        detail: String(error),
      });
      throw error;
    }

    if (!res.json.ok) {
      const code = res.json.error?.code ?? `HTTP_${res.status}`;
      const message = res.json.error?.message ?? 'Controller rejected action';
      this.recordReceipt({
        action: actionName,
        stateId: state.stateId,
        idempotencyKey,
        delivery: 'not_delivered',
        mechanism: lane === 'semantic' ? 'semantic_api' : 'visual_pixel',
        retrySafe: true,
        code,
        detail: message,
      });
      if (code === 'state_stale' || code === 'state_expired' || code === 'state_not_found') {
        this.opts.audit?.record({
          controlId: 'control_4_effect_aware_approvals',
          domain: 'target',
          verdict: 'blocked',
          containmentSource: 'runtime_control_block',
          code,
          summary: message,
          details: { stateId: state.stateId, targetId: this.opts.targetId },
        });
        throw new StaleStateError(state.stateId, message);
      }
      throw new Error(`${code}: ${message}`);
    }

    const first = res.json.data?.results?.[0];
    const nextStateId = res.json.data?.final_successor_state_id;
    const nextEpoch = res.json.data?.resource_epoch ?? state.epoch + 1;
    if (nextStateId) {
      const updated: TargetStateHeader = {
        ...state,
        stateId: nextStateId,
        epoch: nextEpoch,
      };
      if (lane === 'semantic') this.latestSemanticState = updated;
      else this.latestVisualState = updated;
    }
    this.recordReceipt({
      action: actionName,
      stateId: state.stateId,
      idempotencyKey,
      delivery: first?.status === 'succeeded' ? 'delivered_verified' : 'delivered_unverified',
      mechanism: lane === 'semantic' ? 'semantic_api' : 'visual_pixel',
      retrySafe: Boolean(idempotencyKey),
      detail: first?.detail ?? 'Action succeeded',
    });
  }

  private refOf(c: Candidate): string {
    const ref = (c as Candidate & { ref?: unknown }).ref;
    if (typeof ref === 'string' && ref) return ref;
    const idx = Number(c.id.replace(/^e/, '')) - 1;
    const node = this.latestNodes[idx];
    if (!node) throw new Error(`UNKNOWN_CONTROL_REF: ${c.id}`);
    return node.ref;
  }

  async click(p: { x: number; y: number }): Promise<void> {
    await this.dispatchComputerAction('visual', 'click', [
      { action: 'click', target: { point: { space: 'capture_px', x: Math.round(p.x), y: Math.round(p.y) } } },
    ]);
  }

  async press(c: Candidate): Promise<void> {
    await this.dispatchComputerAction('semantic', 'press', [{ action: 'click', target: { ref: this.refOf(c) } }]);
  }

  async pointerClick(c: Candidate): Promise<boolean> {
    await this.click({ x: c.x + c.w / 2, y: c.y + c.h / 2 });
    return true;
  }

  async typeInto(c: Candidate, text: string): Promise<void> {
    await this.dispatchComputerAction('semantic', 'type', [{ action: 'type_text', target: { ref: this.refOf(c) }, text }]);
  }

  async setValue(c: Candidate, value: string): Promise<boolean> {
    await this.dispatchComputerAction('semantic', 'setValue', [
      { action: c.role === 'combobox' ? 'select' : 'set_value', target: { ref: this.refOf(c) }, value, text: value },
    ]);
    return true;
  }

  async state(c: Candidate): Promise<ElementState> {
    const ref = this.refOf(c);
    const fresh = await this.candidates();
    const match = fresh.find((item) => item.ref === ref);
    if (!match) {
      return { role: c.role, name: c.name, enabled: false };
    }
    return {
      role: match.role,
      name: match.name,
      value: match.value ?? null,
      checked: match.checked ?? null,
      enabled: !match.disabled,
    };
  }

  async setChecked(c: Candidate, wanted: boolean): Promise<{ ok: boolean; detail: string }> {
    const before = await this.state(c);
    if (before.checked === wanted) {
      return { ok: true, detail: `already ${wanted ? 'checked' : 'unchecked'}` };
    }
    await this.press(c);
    const after = await this.state(c);
    return {
      ok: after.checked === wanted,
      detail: `checked=${String(after.checked)}`,
    };
  }

  async settle(): Promise<void> {
    return;
  }

  async navigate(url: string): Promise<{ sessionId: string; result: string }> {
    if (!this.browserSessionId) {
      const init = await this.requestJson<{ session_id: string }>(this.browserPrefix, '/session/initiate', 'POST', {});
      this.browserSessionId = init.json.session_id;
    }
    const nav = await this.requestJson<{ result: string }>(this.browserPrefix, '/navigation/go_to_url', 'POST', {
      session_id: this.browserSessionId,
      url,
    });
    this.latestSemanticState = undefined;
    this.recordReceipt({
      action: 'browser.navigate',
      delivery: 'delivered_verified',
      mechanism: 'browser_cdp',
      retrySafe: true,
      detail: nav.json.result,
    });
    return { sessionId: this.browserSessionId, result: nav.json.result };
  }

  async runCommand(command: string, opts?: { timeout?: number; cwd?: string }): Promise<TerminalCommandResult> {
    const res = await this.requestJson<{
      success: boolean;
      output?: string | null;
      error?: string | null;
      return_code?: number | null;
      working_directory?: string | null;
    }>(this.terminalPrefix, '/command/execute', 'POST', {
      command,
      timeout: opts?.timeout ?? 60,
      working_directory: opts?.cwd ?? null,
    });
    const ok = Boolean(res.json.success);
    const returnCode = res.json.return_code ?? (ok ? 0 : 1);
    const output = res.json.output ?? '';
    this.recordReceipt({
      action: 'terminal.execute',
      delivery: ok ? 'delivered_verified' : 'delivered_unverified',
      mechanism: 'terminal_shell',
      retrySafe: false,
      detail: `exit=${returnCode}: ${output.trim().slice(0, 120)}`,
    });
    return {
      ok,
      output,
      error: res.json.error ?? undefined,
      returnCode,
      workingDirectory: res.json.working_directory ?? undefined,
    };
  }

  async readFile(path: string): Promise<{ ok: boolean; content?: string; error?: string }> {
    const res = await this.requestJson<{ success: boolean; output?: string; error?: string }>(this.terminalPrefix, '/file/read', 'POST', { path });
    return { ok: Boolean(res.json.success), content: res.json.output, error: res.json.error };
  }

  async writeFile(path: string, content: string): Promise<{ ok: boolean; error?: string }> {
    const res = await this.requestJson<{ success: boolean; output?: string; error?: string }>(this.terminalPrefix, '/file/write', 'POST', { path, content });
    this.recordReceipt({
      action: 'terminal.writeFile',
      delivery: res.json.success ? 'delivered_verified' : 'not_delivered',
      mechanism: 'terminal_shell',
      retrySafe: true,
      detail: res.json.output ?? res.json.error ?? path,
    });
    return { ok: Boolean(res.json.success), error: res.json.error };
  }
}

export function cloudflareTargetDevice(opts: CloudflareTargetDeviceOptions): CloudflareTargetDevice {
  return new CloudflareTargetDevice(opts);
}
