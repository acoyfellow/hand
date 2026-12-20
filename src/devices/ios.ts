import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Device, ElementState } from '../hand.ts';
import { type Box, type Candidate, inside } from '../perceive.ts';
import type { AxOutcome, Receipt } from './macos.ts';

const run = promisify(execFile);

export interface IosAxNode {
  id: string;
  role: string;
  name: string;
  value?: string | null;
  secure?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  path: number[];
  ref: string;
}

export interface IosAxSnapshot {
  bundle: string;
  app: string;
  viewport?: { width: number; height: number };
  candidates: IosAxNode[];
}

export interface IosAppInfo {
  bundle: string;
  name: string;
  foreground?: boolean;
}

export interface IosDoctorResult {
  ok: boolean;
  udid?: string;
  iosVersion?: string;
  transport?: 'usbmuxd' | 'lan' | 'none';
  displayService?: boolean;
  detail: string;
}

export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export const DEFAULT_BLOCKED_BUNDLES: readonly string[] = ['com.apple.Passbook', 'com.apple.Passwords', 'com.apple.Preferences'];

const IOS_ROLE_NAMES: Record<string, string> = {
  XCUIElementTypeButton: 'button',
  XCUIElementTypeLink: 'link',
  XCUIElementTypeTextField: 'textbox',
  XCUIElementTypeTextView: 'textbox',
  XCUIElementTypeSecureTextField: 'textbox',
  XCUIElementTypeSearchField: 'searchbox',
  XCUIElementTypeSwitch: 'switch',
  XCUIElementTypeCheckBox: 'checkbox',
  XCUIElementTypeCell: 'listitem',
  XCUIElementTypeTab: 'tab',
  XCUIElementTypeSlider: 'slider',
  XCUIElementTypeStepper: 'spinbutton',
  XCUIElementTypeStaticText: 'text',
  XCUIElementTypeNavigationBar: 'navigation',
  XCUIElementTypeHeader: 'heading',
  button: 'button',
  link: 'link',
  textfield: 'textbox',
  textview: 'textbox',
  securetextfield: 'textbox',
  searchfield: 'searchbox',
  switch: 'switch',
  checkbox: 'checkbox',
  cell: 'listitem',
  tab: 'tab',
  slider: 'slider',
  header: 'heading',
};

export interface IosDeviceOptions {
  /** Path to the native hand-ios-ax helper binary (or HAND_IOS_HELPER). */
  readonly helper: string;
  /** Optional device UDID; omits to target the single connected iPhone. */
  readonly udid?: string;
  /** Optional bundle ID lock: aborts actions with FOCUS_LOST if another app is in front. */
  readonly bundle?: string;
  /** Fallback logical viewport before the first snapshot arrives (iPhone 15/16 Pro default). */
  readonly display?: { width: number; height: number };
  /** Bundle IDs blocked at Layer 0 before any model sees the screen. */
  readonly blockedBundles?: readonly string[];
  /** Set true to disable DEFAULT_BLOCKED_BUNDLES when explicitly intended. */
  readonly allowSensitiveBundles?: boolean;
  readonly agent?: string;
  readonly onAction?: (event: { phase: 'before' | 'after'; receipt: Receipt }) => void;
}

export interface IosCandidate extends Candidate {
  readonly path: string;
  readonly ref: string;
  readonly secure?: boolean;
}

export function isSecureNode(node: Pick<IosAxNode, 'role' | 'secure'>): boolean {
  return Boolean(node.secure) || node.role === 'XCUIElementTypeSecureTextField' || node.role.toLowerCase() === 'securetextfield';
}

export function toIosCandidate(node: IosAxNode, index: number): IosCandidate {
  const secure = isSecureNode(node);
  const rawName = secure ? 'Password field' : node.name;
  return {
    id: node.id,
    role: IOS_ROLE_NAMES[node.role] ?? node.role.replace(/^XCUIElementType/, '').toLowerCase(),
    name: rawName.replace(/\s+/g, ' ').trim(),
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
    backendNodeId: index,
    path: node.path.join('.'),
    ref: node.ref,
    ...(secure ? { secure: true } : {}),
  };
}

export function keepUsefulIos(cands: IosCandidate[]): IosCandidate[] {
  const seen = new Set<string>();
  return cands.filter((c) => {
    if (!c.name && c.role !== 'textbox' && c.role !== 'searchbox' && c.role !== 'switch') return false;
    if (c.w <= 0 || c.h <= 0) return false;
    const key = `${c.role}|${c.name}|${Math.round(c.x)}|${Math.round(c.y)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function smallestContainingIos(cands: IosCandidate[], p: { x: number; y: number }): IosCandidate | undefined {
  return cands.filter((c) => inside(p, c)).sort((a, b) => a.w * a.h - b.w * b.h)[0];
}

export interface IosDevice extends Device {
  readonly lastActions: string[];
  readonly receipts: Receipt[];
  foregroundBundle(): string | undefined;
  openApp(bundleId: string): Promise<AxOutcome>;
  home(): Promise<AxOutcome>;
  swipe(direction: SwipeDirection): Promise<AxOutcome>;
  apps(): Promise<IosAppInfo[]>;
  doctor(): Promise<IosDoctorResult>;
}

export function iosDevice(opts: IosDeviceOptions): IosDevice {
  let last: IosCandidate[] = [];
  let viewport = opts.display ?? { width: 393, height: 852 };
  let activeBundle: string | undefined = opts.bundle;
  const lastActions: string[] = [];
  const receipts: Receipt[] = [];
  const blocked = new Set(opts.blockedBundles ?? (opts.allowSensitiveBundles ? [] : DEFAULT_BLOCKED_BUNDLES));

  const baseFlags = [
    ...(opts.udid ? ['--udid', opts.udid] : []),
    ...(opts.bundle ? ['--bundle', opts.bundle] : []),
    ...(opts.agent ? ['--agent', opts.agent] : []),
  ];

  const helper = async <T>(...args: string[]): Promise<T> => {
    try {
      return JSON.parse((await run(opts.helper, [...args, ...baseFlags], { maxBuffer: 64 * 1024 * 1024 })).stdout) as T;
    } catch (error) {
      const stdout = (error as { stdout?: string }).stdout;
      if (stdout?.trim().startsWith('{')) return JSON.parse(stdout) as T;
      throw error;
    }
  };

  const assertAllowedBundle = (bundle: string) => {
    if (blocked.has(bundle)) {
      throw new Error(`POLICY_DENIED: bundle "${bundle}" is blocked by iOS safety policy`);
    }
  };

  const boxOf = (c: IosCandidate) => ({ role: c.role, name: c.name, x: c.x, y: c.y, w: c.w, h: c.h });

  const onTarget = async (action: string, c: IosCandidate, ...rest: string[]): Promise<AxOutcome> => {
    opts.onAction?.({ phase: 'before', receipt: { action, target: boxOf(c), outcome: { ok: true, detail: 'pending' } } });
    const outcome = await helper<AxOutcome>(action, c.path, ...rest, '--ref', c.ref).catch(
      (error: Error): AxOutcome => ({ ok: false, detail: error.message, code: 'HELPER_FAILED', delivery: 'not_delivered', mechanism: 'none' }),
    );
    const receipt = { action, target: boxOf(c), outcome };
    receipts.push(receipt);
    opts.onAction?.({ phase: 'after', receipt });
    return outcome;
  };

  const assertOutcome = (label: string, outcome: AxOutcome) => {
    if (outcome.code === 'STALE_REF') {
      throw new Error(`${label} changed since the snapshot (STALE_REF); take a new outline`);
    }
    if (outcome.code === 'FOCUS_LOST') {
      throw new Error(`FOCUS_LOST: foreground app changed before ${label} could run (${outcome.detail})`);
    }
    if (!outcome.ok) {
      throw new Error(`${label} failed: ${outcome.detail}`);
    }
  };

  const capture = async (clip?: Box): Promise<string> => {
    const args = clip ? ['screenshot', '--clip', `${Math.round(clip.x)},${Math.round(clip.y)},${Math.round(clip.w)},${Math.round(clip.h)}`] : ['screenshot'];
    const res = await helper<{ ok: boolean; dataUrl?: string; detail?: string }>(...args);
    if (!res.ok || !res.dataUrl) throw new Error(`iOS screenshot failed: ${res.detail ?? 'no image returned'}`);
    return res.dataUrl;
  };

  const pressCandidate = async (c: IosCandidate): Promise<AxOutcome> => {
    const outcome = await onTarget('press', c);
    lastActions.push(`press ${c.role} "${c.name}": ${outcome.detail}`);
    return outcome;
  };

  return {
    lastActions,
    receipts,
    foregroundBundle: () => activeBundle,
    viewport: () => viewport,
    screenshot: (clip) => capture(clip),
    marked: () => capture(),
    gridShot: async (region) => ({ img: await capture(region), cells: { a1: region } }),
    text: async () => {
      const res = await helper<{ bundle?: string; lines: string[] }>('text');
      if (res.bundle) {
        assertAllowedBundle(res.bundle);
        activeBundle = res.bundle;
      }
      return res.lines.join('\n').slice(0, 6000);
    },
    candidates: async () => {
      const snap = await helper<IosAxSnapshot>('snapshot');
      assertAllowedBundle(snap.bundle);
      activeBundle = snap.bundle;
      if (snap.viewport && snap.viewport.width > 0 && snap.viewport.height > 0) {
        viewport = snap.viewport;
      }
      last = keepUsefulIos(snap.candidates.map(toIosCandidate));
      return last;
    },
    press: async (c) => {
      const target = c as IosCandidate;
      const outcome = await pressCandidate(target);
      assertOutcome(`${target.role} "${target.name}"`, outcome);
    },
    pointerClick: async (c) => {
      const target = c as IosCandidate;
      const outcome = await helper<AxOutcome>('tap', String(Math.round(target.x + target.w / 2)), String(Math.round(target.y + target.h / 2)));
      receipts.push({ action: 'tap', target: boxOf(target), outcome });
      lastActions.push(`tap ${target.role} "${target.name}": ${outcome.detail}`);
      return outcome.ok;
    },
    click: async (p) => {
      const target = smallestContainingIos(last, p);
      if (target) {
        const outcome = await pressCandidate(target);
        if (outcome.ok) return;
        if (outcome.code === 'STALE_REF' || outcome.code === 'FOCUS_LOST') {
          assertOutcome(`${target.role} "${target.name}"`, outcome);
        }
      }
      const outcome = await helper<AxOutcome>('tap', String(Math.round(p.x)), String(Math.round(p.y)));
      receipts.push({ action: 'tap', outcome });
      lastActions.push(`tap ${Math.round(p.x)},${Math.round(p.y)}: ${outcome.detail}`);
      assertOutcome(`tap ${Math.round(p.x)},${Math.round(p.y)}`, outcome);
    },
    typeInto: async (c, text) => {
      const target = c as IosCandidate;
      if (target.secure) {
        throw new Error('POLICY_DENIED: refusing to type into a secure password field automatically');
      }
      const outcome = await onTarget('type', target, text);
      lastActions.push(`type into ${target.role} "${target.name}": ${outcome.detail}`);
      assertOutcome(`type into ${target.role} "${target.name}"`, outcome);
    },
    setValue: async (c, value) => {
      const target = c as IosCandidate;
      if (target.secure) return false;
      const outcome = await onTarget('set', target, value);
      lastActions.push(`set ${target.role} "${target.name}": ${outcome.detail}`);
      return outcome.ok;
    },
    setChecked: async (c, wanted) => {
      const outcome = await onTarget(wanted ? 'check' : 'uncheck', c as IosCandidate);
      lastActions.push(`${wanted ? 'check' : 'uncheck'}: ${outcome.detail}`);
      return outcome;
    },
    state: async (c) => helper<ElementState>('state', (c as IosCandidate).path, '--ref', (c as IosCandidate).ref),
    gesture: async (action, c, to) => {
      const from = { x: Math.round(c.x + c.w / 2), y: Math.round(c.y + c.h / 2) };
      const outcome =
        action === 'drag' && to
          ? await helper<AxOutcome>('drag', String(from.x), String(from.y), String(Math.round(to.x + to.w / 2)), String(Math.round(to.y + to.h / 2)))
          : await helper<AxOutcome>(action === 'double_click' ? 'doubletap' : 'longpress', String(from.x), String(from.y));
      receipts.push({ action, target: boxOf(c as IosCandidate), outcome });
      lastActions.push(`${action} ${c.role} "${c.name}": ${outcome.detail}`);
      return outcome;
    },
    openApp: async (bundleId) => {
      assertAllowedBundle(bundleId);
      const outcome = await helper<AxOutcome>('activate', bundleId);
      receipts.push({ action: 'activate', outcome });
      lastActions.push(`activate ${bundleId}: ${outcome.detail}`);
      if (outcome.ok) activeBundle = bundleId;
      return outcome;
    },
    home: async () => {
      const outcome = await helper<AxOutcome>('home');
      receipts.push({ action: 'home', outcome });
      lastActions.push(`home: ${outcome.detail}`);
      if (outcome.ok) activeBundle = 'com.apple.springboard';
      return outcome;
    },
    swipe: async (direction) => {
      const outcome = await helper<AxOutcome>('swipe', direction);
      receipts.push({ action: `swipe:${direction}`, outcome });
      lastActions.push(`swipe ${direction}: ${outcome.detail}`);
      return outcome;
    },
    apps: async () => (await helper<{ apps: IosAppInfo[] }>('apps')).apps,
    doctor: async () => helper<IosDoctorResult>('doctor'),
    settle: () => new Promise((resolve) => setTimeout(resolve, 250)),
  };
}
