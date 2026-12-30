import type { Candidate } from '../perceive.ts';
import type { Cdp } from './browser.ts';

/** Where a click reaches a control, or what is in the way. */
export type Aim = { readonly point: { readonly x: number; readonly y: number }; readonly scrolled: boolean } | { readonly coveredBy: string };

interface Found {
  /** The middle of the part in view now, for when no better answer exists. */
  readonly middle?: { readonly x: number; readonly y: number };
  readonly point?: { readonly x: number; readonly y: number };
  readonly coveredBy?: string;
}

// Runs on the control. Returns {} when it cannot tell.
const FIND_POINT = `function(scroll){
  if (!this.isConnected) return {};
  // The frames around the control, innermost first. A frame of another origin does not say where it stands.
  const frames = [];
  for (let w = window; w !== top; w = w.parent) {
    let frame = null;
    try { frame = w.frameElement; } catch {}
    if (!frame) return {};
    frames.push(frame);
  }
  // A point in this document, as a point in the window. Undefined when out of view; over is what lies on top of a frame there.
  const outward = (at) => {
    let { x, y } = at;
    for (const frame of frames) {
      const r = frame.getBoundingClientRect(), style = getComputedStyle(frame);
      x = r.left + (frame.clientLeft + parseFloat(style.paddingLeft) + x) * (r.width / frame.offsetWidth);
      y = r.top + (frame.clientTop + parseFloat(style.paddingTop) + y) * (r.height / frame.offsetHeight);
      const hit = deepest(frame.ownerDocument, x, y);
      if (!hit) return undefined;
      if (hit !== frame) return { x, y, over: hit };
    }
    return { x, y };
  };
  if (scroll) this.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  const control = 'a[href],button,input,select,textarea,summary,iframe,[role=button],[role=link],[role=checkbox],[role=menuitem],[role=tab]';
  const up = (node) => node.assignedSlot || node.parentNode || node.host;
  // node.contains stops at the edge of a web component; this does not.
  const holds = (outer) => { for (let node = this; node; node = up(node)) if (node === outer) return true; return false; };
  const deepest = (doc, x, y) => {
    let hit = doc.elementFromPoint(x, y);
    while (hit && hit.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit;
  };
  const hosts = [];
  // Not root.mode: reading it on the root inside a date field crashes the tab (Chrome 156).
  for (let root = this.getRootNode(); root.host; root = root.host.getRootNode()) if (root.host.shadowRoot !== root) hosts.push(root.host);
  const labels = [...(this.labels || [])];
  // 2: this control itself. 1: another control inside it. 0: somewhere else.
  const reaches = (hit) => {
    let nested = false;
    for (let node = hit; node; node = up(node)) {
      if (node === this || labels.includes(node) || hosts.includes(node)) return nested ? 1 : 2;
      if (node.matches && node.matches(control)) nested = true;
    }
    return 0;
  };
  const view = this.ownerDocument.defaultView;
  const boxes = [...this.getClientRects()]
    .map((r) => ({ left: Math.max(r.left, 0), top: Math.max(r.top, 0), right: Math.min(r.right, view.innerWidth), bottom: Math.min(r.bottom, view.innerHeight) }))
    .filter((b) => b.right - b.left >= 1 && b.bottom - b.top >= 1)
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top))
    .slice(0, 8);
  const spots = [0.5, 0.25, 0.75, 0.1, 0.9];
  let second, cover, parent;
  for (const fy of spots) for (const fx of spots) for (const b of boxes) {
    const x = b.left + (b.right - b.left) * fx, y = b.top + (b.bottom - b.top) * fy;
    const hit = deepest(this.ownerDocument, x, y);
    if (!hit) continue;
    const reached = reaches(hit);
    if (!reached) { if (holds(hit)) parent = parent || (fx === 0.5 && fy === 0.5); else cover = cover || hit; continue; }
    const at = outward({ x, y });
    if (!at) { parent = true; continue; }
    if (at.over) { cover = cover || at.over; continue; }
    if (reached === 2) return { point: at };
    second = second || at;
  }
  if (second) return { point: second };
  const own = this.getBoundingClientRect();
  const seen = boxes[0] || own;
  const middle = outward({ x: (seen.left + seen.right) / 2, y: (seen.top + seen.bottom) / 2 });
  if (middle) delete middle.over;
  // Out of view, cut off by a box it scrolls in, or it ignores the mouse.
  if (!cover || (parent && cover.ownerDocument === this.ownerDocument)) return { middle, coveredBy: '' };
  // A box, icon or placeholder drawn over a control in the same small wrapper is part of that control.
  let shared = cover;
  while (shared && !holds(shared)) shared = up(shared);
  if (shared && shared.getBoundingClientRect && shared !== this.ownerDocument.body && !cover.closest(control)) {
    const r = shared.getBoundingClientRect();
    if (r.width <= own.width + 80 && r.height <= own.height + 40) return { middle };
  }
  const wordsOf = (node) => (node.getAttribute('aria-label') || node.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
  let named = cover.closest('[role=dialog],[role=alertdialog]') || cover;
  if (holds(named)) named = cover;
  while (!wordsOf(named) && named.parentElement && !holds(named.parentElement)) named = named.parentElement;
  const words = wordsOf(named);
  return { middle, coveredBy: (named.getAttribute('role') || named.localName) + (words ? ' "' + words + '"' : '') };
}`;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Undefined when the page cannot say, so the caller clicks the middle of the box as before. */
export async function browserAim(cdp: Cdp, c: Candidate): Promise<Aim | undefined> {
  const find = async (scroll: boolean): Promise<Found> => {
    try {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: c.backendNodeId });
      const reply = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: FIND_POINT,
        arguments: [{ value: scroll }],
        returnByValue: true,
      });
      return reply.exceptionDetails ? {} : (reply.result?.value ?? {});
    } catch {
      return {};
    }
  };
  let found = await find(false);
  if (found.point) return { point: found.point, scrolled: false };
  if (found.coveredBy === undefined) return undefined;
  // It may be out of view or under a fixed bar. Then something may be fading out.
  for (let look = 0; look < 4; look++) {
    if (look) await wait(100);
    found = await find(look === 0);
    if (found.point) return { point: found.point, scrolled: true };
    if (!found.coveredBy) break;
  }
  if (found.coveredBy) return { coveredBy: found.coveredBy };
  return found.middle ? { point: found.middle, scrolled: true } : undefined;
}
