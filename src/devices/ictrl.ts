import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ElementState } from '../hand.ts';
import { type Box, center, dedupeOverlayElements, synthesizeUnlistedKeys } from '../perceive.ts';
import { waitUntilSettled } from '../settle.ts';
import {
  DEFAULT_BLOCKED_BUNDLES,
  type IosAppInfo,
  type IosCandidate,
  type IosDevice,
  type IosDoctorResult,
  isSecureNode,
  keepUsefulIos,
  type SwipeDirection,
  toIosCandidate,
} from './ios.ts';
import type { AxOutcome, Receipt } from './macos.ts';

export interface SealedEnvelope {
  readonly v: 1;
  readonly tok: string;
  readonly ts: number;
  readonly nonce: string;
  readonly ct: string;
  readonly tag: string;
}

export interface SealedReply {
  readonly ct: string;
  readonly tag: string;
}

function hmacSha256(key: Buffer, data: Buffer): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

export function ictrlTokenId(key: Buffer): string {
  return createHash('sha256').update(key).digest().subarray(0, 4).toString('hex');
}

function macKey(key: Buffer, nonce: Buffer): Buffer {
  return hmacSha256(key, Buffer.concat([Buffer.from('ictrl-v1|mac', 'utf8'), nonce]));
}

export function keystreamXor(key: Buffer, nonce: Buffer, data: Buffer): Buffer {
  const out = Buffer.from(data);
  const block = Buffer.alloc(nonce.length + 4);
  nonce.copy(block, 0);
  let counter = 0;
  for (let offset = 0; offset < out.length; offset += 32) {
    block.writeUInt32BE(counter, nonce.length);
    const pad = hmacSha256(key, block);
    const end = Math.min(offset + 32, out.length);
    for (let i = offset; i < end; i++) out[i] = (out[i] as number) ^ (pad[i - offset] as number);
    counter++;
  }
  return out;
}

export function sealEnvelope(
  body: Buffer | string,
  key: Buffer,
  nonce: Buffer = randomBytes(16),
  timestamp: number = Math.floor(Date.now() / 1000),
): SealedEnvelope {
  const plain = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const tokBytes = createHash('sha256').update(key).digest().subarray(0, 4);
  const encKey = hmacSha256(key, Buffer.concat([Buffer.from('ictrl-v1|enc-req', 'utf8'), nonce]));
  const ciphertext = keystreamXor(encKey, nonce, plain);
  const tsBuf = Buffer.alloc(8);
  tsBuf.writeBigUInt64BE(BigInt(timestamp));
  const signed = Buffer.concat([Buffer.from('v1', 'utf8'), tokBytes, tsBuf, nonce, ciphertext]);
  const tag = hmacSha256(macKey(key, nonce), signed);
  return {
    v: 1,
    tok: tokBytes.toString('hex'),
    ts: timestamp,
    nonce: nonce.toString('hex'),
    ct: ciphertext.toString('base64'),
    tag: tag.toString('hex'),
  };
}

export function sealReply(body: Buffer | string, key: Buffer, nonce: Buffer): SealedReply {
  const plain = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const encKey = hmacSha256(key, Buffer.concat([Buffer.from('ictrl-v1|enc-resp', 'utf8'), nonce]));
  const ciphertext = keystreamXor(encKey, nonce, plain);
  const tag = hmacSha256(macKey(key, nonce), Buffer.concat([Buffer.from('resp', 'utf8'), nonce, ciphertext]));
  return { ct: ciphertext.toString('base64'), tag: tag.toString('hex') };
}

export function openRequestEnvelope(envelope: SealedEnvelope, key: Buffer): Buffer {
  const nonce = Buffer.from(envelope.nonce, 'hex');
  const ciphertext = Buffer.from(envelope.ct, 'base64');
  const tag = Buffer.from(envelope.tag, 'hex');
  const tokBytes = Buffer.from(envelope.tok, 'hex');
  const tsBuf = Buffer.alloc(8);
  tsBuf.writeBigUInt64BE(BigInt(envelope.ts));
  const expected = hmacSha256(macKey(key, nonce), Buffer.concat([Buffer.from('v1', 'utf8'), tokBytes, tsBuf, nonce, ciphertext]));
  if (tag.length !== expected.length || !timingSafeEqual(tag, expected)) {
    throw new Error('iCTRL request MAC verification failed');
  }
  const encKey = hmacSha256(key, Buffer.concat([Buffer.from('ictrl-v1|enc-req', 'utf8'), nonce]));
  return keystreamXor(encKey, nonce, ciphertext);
}

export function openReplyEnvelope(reply: SealedReply, key: Buffer, nonce: Buffer): Buffer {
  const ciphertext = Buffer.from(reply.ct, 'base64');
  const tag = Buffer.from(reply.tag, 'hex');
  const expected = hmacSha256(macKey(key, nonce), Buffer.concat([Buffer.from('resp', 'utf8'), nonce, ciphertext]));
  if (tag.length !== expected.length || !timingSafeEqual(tag, expected)) {
    throw new Error('iCTRL reply MAC verification failed');
  }
  const encKey = hmacSha256(key, Buffer.concat([Buffer.from('ictrl-v1|enc-resp', 'utf8'), nonce]));
  return keystreamXor(encKey, nonce, ciphertext);
}

export interface IctrlClientOptions {
  readonly host?: string;
  readonly port?: number;
  readonly keyHex?: string;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

export class IctrlClient {
  private readonly baseUrl: string;
  private key?: Buffer;
  private nextId = 1;
  private lacksTapPoints = false;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: IctrlClientOptions = {}) {
    const host = opts.host ?? '127.0.0.1';
    const port = opts.port ?? 8200;
    this.baseUrl = `http://${host}:${port}`;
    this.key = opts.keyHex ? Buffer.from(opts.keyHex, 'hex') : undefined;
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  get paired(): boolean {
    return Boolean(this.key);
  }

  async pair(clientName = 'hand'): Promise<string> {
    const res = await this.fetchImpl(`${this.baseUrl}/pair`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: clientName, plain: true }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`iCTRL pair HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = (await res.json()) as { token?: string };
    if (!json.token || Buffer.from(json.token, 'hex').length !== 32) {
      throw new Error('iCTRL pair reply missing 32-byte hex token');
    }
    this.key = Buffer.from(json.token, 'hex');
    return json.token;
  }

  async call<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, timeoutMs = this.timeoutMs): Promise<T> {
    if (!this.key) throw new Error('iCTRL client not paired');
    const id = this.nextId++;
    const nonce = randomBytes(16);
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
    const sealed = sealEnvelope(body, this.key, nonce);
    const res = await this.fetchImpl(`${this.baseUrl}/rpc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sealed),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`iCTRL ${method} HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const reply = (await res.json()) as SealedReply;
    const plain = openReplyEnvelope(reply, this.key, nonce).toString('utf8');
    const rpc = JSON.parse(plain) as { result?: T; error?: { code?: number; message?: string } };
    if (rpc.error) throw new Error(`iCTRL ${method} error (${rpc.error.code ?? -1}): ${rpc.error.message ?? 'unknown'}`);
    return (rpc.result ?? {}) as T;
  }

  async tapPoints(points: readonly { x: number; y: number }[], gapMs = 40): Promise<{ batched: boolean; count: number }> {
    if (!points.length) return { batched: true, count: 0 };
    if (!this.lacksTapPoints) {
      try {
        await this.call('tap_points', { points: points.map((p) => [p.x, p.y]), gap: gapMs / 1000 });
        return { batched: true, count: points.length };
      } catch (error) {
        const msg = (error as Error).message.toLowerCase();
        if (msg.includes('method not found') || msg.includes('unknown method') || msg.includes('-32601')) {
          this.lacksTapPoints = true;
        } else {
          throw error;
        }
      }
    }
    for (const pt of points) await this.call('tap', { x: pt.x, y: pt.y });
    return { batched: false, count: points.length };
  }
}

export interface IctrlDeviceOptions extends IctrlClientOptions {
  readonly bundle?: string;
  readonly display?: { width: number; height: number };
  readonly blockedBundles?: readonly string[];
  readonly allowSensitiveBundles?: boolean;
  readonly settlePollMs?: number;
  readonly settleTimeoutMs?: number;
  readonly onAction?: (event: { phase: 'before' | 'after'; receipt: Receipt }) => void;
}

interface IctrlElement {
  readonly type?: string;
  readonly role?: string;
  readonly label?: string;
  readonly name?: string;
  readonly identifier?: string;
  readonly value?: string | null;
  readonly frame?: { x: number; y: number; width: number; height: number };
  readonly x?: number;
  readonly y?: number;
  readonly w?: number;
  readonly h?: number;
  readonly secure?: boolean;
}

export interface IctrlDevice extends IosDevice {
  readonly client: IctrlClient;
  tapPoints(points: readonly { x: number; y: number }[], gapMs?: number): Promise<{ batched: boolean; count: number }>;
}

export function ictrlDevice(opts: IctrlDeviceOptions = {}): IctrlDevice {
  const client = new IctrlClient(opts);
  let viewport = opts.display ?? { width: 393, height: 852 };
  let activeBundle = opts.bundle;
  let last: IosCandidate[] = [];
  const lastActions: string[] = [];
  const receipts: Receipt[] = [];
  const blocked = new Set(opts.blockedBundles ?? (opts.allowSensitiveBundles ? [] : DEFAULT_BLOCKED_BUNDLES));

  const assertAllowedBundle = (bundle: string) => {
    if (blocked.has(bundle)) throw new Error(`POLICY_DENIED: bundle "${bundle}" is blocked by iOS safety policy`);
  };

  const readCandidates = async (): Promise<IosCandidate[]> => {
    const res = await client.call<{
      bundle?: string;
      bundle_id?: string;
      viewport?: { width: number; height: number };
      screen?: { width: number; height: number };
      elements?: IctrlElement[];
    }>('elements', {});
    const bundle = res.bundle ?? res.bundle_id ?? '';
    if (bundle) {
      assertAllowedBundle(bundle);
      activeBundle = bundle;
    }
    const vp = res.viewport ?? res.screen;
    if (vp && vp.width > 0 && vp.height > 0) viewport = vp;
    const raw = (res.elements ?? []).map((el, i) => {
      const f = el.frame ?? { x: el.x ?? 0, y: el.y ?? 0, width: el.w ?? 0, height: el.h ?? 0 };
      const role = el.role ?? el.type ?? 'button';
      const baseLabel = el.label ?? el.name ?? el.identifier ?? '';
      const val = el.value ?? '';
      const onOff = /switch|toggle|checkbox|radiobutton/i.test(role);
      const label = onOff && val ? `${baseLabel} (${val === '1' ? 'on' : val === '0' ? 'off' : val})` : baseLabel || val;
      return toIosCandidate(
        {
          id: `e${i + 1}`,
          role,
          name: label,
          value: el.value,
          secure: el.secure,
          x: f.x,
          y: f.y,
          w: f.width,
          h: f.height,
          path: [i],
          ref: `ictrl:${i}`,
        },
        i,
      );
    });
    const useful = keepUsefulIos(raw);
    const deduped = dedupeOverlayElements(useful) as IosCandidate[];
    last = synthesizeUnlistedKeys(deduped).map((c, idx) => ({
      ...c,
      id: `e${idx + 1}`,
      path: (c as IosCandidate).path ?? String(idx),
      ref: (c as IosCandidate).ref ?? `ictrl:${idx}`,
    })) as IosCandidate[];
    return last;
  };

  const capture = async (): Promise<string> => {
    const res = await client.call<{ image?: string; data?: string }>('screenshot', {});
    const b64 = res.image ?? res.data ?? '';
    return b64.startsWith('data:') ? b64 : `data:image/jpeg;base64,${b64}`;
  };

  const recordOutcome = (
    action: string,
    target: { role: string; name: string; x: number; y: number; w: number; h: number },
    ok: boolean,
    detail: string,
  ): AxOutcome => {
    const outcome: AxOutcome = { ok, detail, delivery: ok ? 'delivered_unverified' : 'not_delivered', mechanism: 'physical_synthetic' };
    receipts.push({ action, target, outcome });
    opts.onAction?.({ phase: 'after', receipt: { action, target, outcome } });
    return outcome;
  };

  return {
    client,
    lastActions,
    receipts,
    foregroundBundle: () => activeBundle,
    viewport: () => viewport,
    screenshot: () => capture(),
    marked: () => capture(),
    gridShot: async (region: Box) => ({ img: await capture(), cells: { A1: region } }),
    candidates: readCandidates,
    text: async () =>
      last
        .map((c) => c.name)
        .filter(Boolean)
        .join('\n')
        .slice(0, 6000),
    click: async (p) => {
      await client.tapPoints([p]);
      lastActions.push(`tap_xy(${Math.round(p.x)},${Math.round(p.y)})`);
      recordOutcome('tap_xy', { role: 'point', name: '', x: p.x, y: p.y, w: 1, h: 1 }, true, 'tapped');
    },
    press: async (c) => {
      const pt = center(c);
      await client.tapPoints([pt]);
      lastActions.push(`press(${c.role} "${c.name}")`);
      recordOutcome('press', { role: c.role, name: c.name, x: c.x, y: c.y, w: c.w, h: c.h }, true, 'tapped');
    },
    typeInto: async (c, text) => {
      if (isSecureNode(c as unknown as { role: string; secure?: boolean })) {
        throw new Error('POLICY_DENIED: refusing to type into a secure password field');
      }
      await client.tapPoints([center(c)]);
      await client.call('type', { text });
      lastActions.push(`type(${c.role} "${c.name}")`);
      recordOutcome('type', { role: c.role, name: c.name, x: c.x, y: c.y, w: c.w, h: c.h }, true, 'typed');
    },
    setValue: async () => false,
    settle: async () => {
      await waitUntilSettled(readCandidates, { initialMs: 100, pollMs: opts.settlePollMs ?? 120, timeoutMs: opts.settleTimeoutMs ?? 1200 });
    },
    state: async (c): Promise<ElementState> => ({
      role: c.role,
      name: c.name,
      value: null,
      checked: null,
      enabled: true,
      focused: false,
      selected: false,
    }),
    tapPoints: (points, gapMs) => client.tapPoints(points, gapMs),
    openApp: async (bundleId) => {
      assertAllowedBundle(bundleId);
      await client.call('open_app', { bundle_id: bundleId });
      activeBundle = bundleId;
      return recordOutcome('openApp', { role: 'app', name: bundleId, x: 0, y: 0, w: 0, h: 0 }, true, `opened ${bundleId}`);
    },
    home: async () => {
      await client.call('home', {});
      return recordOutcome('home', { role: 'system', name: 'home', x: 0, y: 0, w: 0, h: 0 }, true, 'home');
    },
    swipe: async (direction: SwipeDirection) => {
      await client.call('swipe', { direction });
      return recordOutcome('swipe', { role: 'system', name: direction, x: 0, y: 0, w: 0, h: 0 }, true, `swiped ${direction}`);
    },
    apps: async (): Promise<IosAppInfo[]> => {
      const res = await client.call<{ apps?: IosAppInfo[] }>('apps', {});
      return res.apps ?? [];
    },
    doctor: async (): Promise<IosDoctorResult> => {
      try {
        const info = await client.call<{ udid?: string; ios_version?: string }>('device_info', {});
        return { ok: true, udid: info.udid, iosVersion: info.ios_version, transport: 'usbmuxd', displayService: true, detail: 'iCTRL runner connected' };
      } catch (error) {
        return { ok: false, transport: 'none', detail: (error as Error).message };
      }
    },
  };
}
