import { readFileSync } from 'node:fs';
import type { Device, DragOptions } from '../hand.ts';
import { type Box, type Candidate, center } from '../perceive.ts';
import { candidateFingerprint, waitUntilSettled } from '../settle.ts';

export interface Cdp {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
}

export interface BrowserDeviceOptions {
  readonly settleMs?: number;
  readonly adaptiveSettle?: boolean;
  readonly jpegQuality?: number;
  readonly showCursor?: boolean;
}

const SCREEN_TEXT = `(() => {
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
  const lines = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement;
      if (!parent || skip.has(parent.tagName) || parent.closest('.hand-cursor,.hand-ring,[aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
      if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
      const style = getComputedStyle(parent);
      if (style.visibility === 'hidden' || style.display === 'none') return NodeFilter.FILTER_REJECT;
      const box = parent.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let last = null;
  let line = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const block = node.parentElement.closest('p,li,tr,h1,h2,h3,h4,h5,h6,label,button,a,div,section,article,td,th,dt,dd');
    const piece = node.textContent.replace(/\\s+/g, ' ').trim();
    if (block !== last && line) { lines.push(line); line = ''; }
    line = line ? line + ' ' + piece : piece;
    last = block;
  }
  if (line) lines.push(line);
  const unique = [];
  for (const entry of lines) if (entry !== unique[unique.length - 1]) unique.push(entry);
  return unique.join('\\n').slice(0, 6000);
})()`;

const CURSOR_SCRIPT = readFileSync(new URL('../cursor.js', import.meta.url), 'utf8');
const HIDE_CURSOR = `document.querySelectorAll('.hand-cursor,.hand-ring').forEach((el) => { el.dataset.handVisibility = el.style.visibility; el.style.visibility = 'hidden'; })`;
const RESTORE_CURSOR = `document.querySelectorAll('.hand-cursor,.hand-ring').forEach((el) => { el.style.visibility = el.dataset.handVisibility || ''; })`;

async function browserShow(cdp: Cdp, target: { x: number; y: number; label: string; p?: number }): Promise<void> {
  await cdp.send('Runtime.evaluate', {
    expression: `${CURSOR_SCRIPT}; window.__handCursor.click(${target.x}, ${target.y}, ${JSON.stringify(target.label)}, ${target.p ?? 'undefined'})`,
    awaitPromise: true,
  });
}

const INTERACTIVE = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'switch',
  'checkbox',
  'radio',
  'combobox',
  'tab',
  'menuitem',
  'option',
  'slider',
  'spinbutton',
  'listbox',
]);

const SET_VALUE = `function(v){
  const want = String(v).trim().toLowerCase();
  if (this.tagName === 'SELECT') {
    const o = [...this.options].find((o) => o.text.trim().toLowerCase() === want || o.value.toLowerCase() === want);
    if (!o) return false;
    this.value = o.value;
  } else { this.value = v; }
  this.dispatchEvent(new Event('input', { bubbles: true }));
  this.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}`;

const FOCUS_AND_SELECT = `function(){
  this.focus();
  if (typeof this.select === 'function') this.select();
  else if (this.isContentEditable) document.getSelection().selectAllChildren(this);
  return document.activeElement === this || this.contains(document.activeElement);
}`;

const READ_VALUE = `function(){ return this.isContentEditable ? this.innerText : String(this.value ?? ''); }`;

const MARKS = `(boxes) => {
  const root = document.createElement('div');
  root.id = '__do_overlay';
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  boxes.forEach((c, i) => {
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;left:' + c.x + 'px;top:' + c.y + 'px;width:' + c.w + 'px;height:' + c.h + 'px;outline:2px solid #ff1f8f;';
    const l = document.createElement('div');
    l.textContent = c.label ?? String(i + 1);
    l.style.cssText = 'position:fixed;left:' + Math.max(0, c.x - 2) + 'px;top:' + Math.max(0, c.y - 13) + 'px;background:#ff1f8f;color:#fff;font:700 11px/13px monospace;padding:0 3px;border-radius:3px;';
    root.append(b, l);
  });
  document.body.append(root);
}`;

const CLICK_EVENTS = new Set(['click', 'mousedown', 'mouseup', 'pointerdown']);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function callOn(cdp: Cdp, backendNodeId: number, functionDeclaration: string, args: unknown[] = []): Promise<unknown> {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
  const result = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration,
    arguments: args.map((value) => ({ value })),
    returnByValue: true,
  });
  return result.result.value;
}

async function evaluate(cdp: Cdp, expression: string): Promise<unknown> {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return result.result.value;
}

export async function enableBrowser(cdp: Cdp): Promise<void> {
  await cdp.send('DOM.enable');
  await cdp.send('Accessibility.enable');
}

export async function viewportOf(cdp: Cdp): Promise<{ width: number; height: number }> {
  const metrics = await cdp.send('Page.getLayoutMetrics');
  const view = metrics.cssVisualViewport ?? metrics.layoutViewport;
  return { width: Math.round(view.clientWidth), height: Math.round(view.clientHeight) };
}

async function boxOf(cdp: Cdp, backendNodeId: number): Promise<Box | undefined> {
  try {
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId });
    const quad = model.border as number[];
    const xs = [quad[0], quad[2], quad[4], quad[6]] as number[];
    const ys = [quad[1], quad[3], quad[5], quad[7]] as number[];
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  } catch {
    return undefined;
  }
}

const insideDialog = (cdp: Cdp, backendNodeId: number) =>
  callOn(cdp, backendNodeId, 'function(){return !!this.closest("[role=dialog]")}').then(
    (value) => value === true,
    () => false,
  );

const NEAR_VIEW = `const nearView = (r) => r.bottom >= -200 && r.right >= -200 && r.top <= innerHeight + 200 && r.left <= innerWidth + 200;`;

const CLICKABLE_SCAN = `(() => {
  ${NEAR_VIEW}
  const native = 'a[href],button,input,select,textarea,[role],[contenteditable=""],[contenteditable=true]';
  return [...document.querySelectorAll('body *')].filter((el) => {
    if (el.closest(native)) return false;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') return false;
    if (!(typeof el.onclick === 'function' || el.hasAttribute('onclick') || style.cursor === 'pointer')) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 4 && r.height >= 4 && nearView(r);
  });
})()`;

const CONTROL_SCAN = `(() => {
  ${NEAR_VIEW}
  const control = 'a,button,input,select,textarea,option,summary,[role],[tabindex],[contenteditable]';
  const hidden = 'area,video[controls],audio[controls],input[type=date],input[type=time],input[type=datetime-local],input[type=month],input[type=week]';
  const found = [];
  found.size = 0;
  found.wholeTree = document.designMode === 'on';
  const measure = (root) => {
    found.size += root.querySelectorAll('*').length;
    const text = document.createTreeWalker(root, 4 | 8 | 128);
    while (text.nextNode()) if (text.currentNode.data.includes('<')) found.size++;
  };
  const measureFrame = (root) => {
    measure(root);
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) measureFrame(el.shadowRoot);
      if (el.contentDocument) measureFrame(el.contentDocument);
    }
  };
  const visit = (root) => {
    measure(root);
    for (const el of root.querySelectorAll('*')) {
      if (el.contentDocument) measureFrame(el.contentDocument);
      const custom = el.localName.includes('-');
      if (el.shadowRoot) visit(el.shadowRoot);
      const r = el.getBoundingClientRect();
      if (!nearView(r)) { if (el.localName === 'area') found.wholeTree = true; continue; }
      if (el.matches(hidden)) found.wholeTree = true;
      if ((custom || el.matches(control)) && el.getClientRects().length) found.push(el);
      if ((el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) && !/^(none|normal)?$/.test(getComputedStyle(el, '::scroll-button(right)').content + getComputedStyle(el, '::scroll-marker-group').content.replace(/none|normal/g, ''))) found.wholeTree = true;
    }
  };
  visit(document);
  return found;
})()`;

const NEAR_LABEL = `function(){
  const own = (this.getAttribute('placeholder') || this.getAttribute('title') || '').trim();
  if (own) return own;
  if (this.id) { const l = document.querySelector('label[for="' + CSS.escape(this.id) + '"]'); if (l && l.innerText.trim()) return l.innerText.trim(); }
  let node = this;
  for (let depth = 0; depth < 4 && node; depth++) {
    let prev = node.previousElementSibling;
    while (prev) { const t = (prev.innerText || '').trim(); if (t && t.length <= 60) return t; prev = prev.previousElementSibling; }
    node = node.parentElement;
  }
  return '';
}`;

const SHAPE_NAME = `function(){
  const text = (this.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
  const label = (this.getAttribute('title') || this.getAttribute('aria-label') || this.id || this.getAttribute('class') || '').trim();
  if (text) return label && label !== text && text.length <= 3 ? label + ' ' + text : text;
  const fill = this.getAttribute('fill');
  const shape = ['circle', 'rect', 'polygon', 'path', 'ellipse', 'line'].includes(this.tagName.toLowerCase()) ? this.tagName.toLowerCase() : '';
  return [label, shape, fill && fill !== 'none' ? fill : ''].filter(Boolean).join(' ') || this.tagName.toLowerCase();
}`;

const LISTENER_NAME = `function(){
  return this.closest('a[href],button,input,select,textarea,[role]') || this === document.body ? null : (${SHAPE_NAME}).call(this);
}`;

const PIPELINE = 64;

async function pipelined<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PIPELINE) out.push(...(await Promise.all(items.slice(i, i + PIPELINE).map(fn))));
  return out;
}

const elementObjects = async (cdp: Cdp, arrayId: string): Promise<string[]> => {
  const { result } = await cdp.send('Runtime.getProperties', { objectId: arrayId, ownProperties: true });
  return (result as { name: string; value?: { objectId?: string } }[])
    .filter((property) => /^\d+$/.test(property.name) && property.value?.objectId)
    .map((property) => property.value?.objectId as string);
};

const backendIdOf = async (cdp: Cdp, objectId: string): Promise<number | undefined> => {
  const { node } = await cdp.send('DOM.describeNode', { objectId });
  return node?.backendNodeId || undefined;
};

async function clickableNodes(cdp: Cdp): Promise<number[]> {
  const listed = await cdp.send('Runtime.evaluate', { expression: CLICKABLE_SCAN, returnByValue: false });
  const arrayId = listed.result?.objectId;
  if (!arrayId) return [];
  const ids = await pipelined(await elementObjects(cdp, arrayId), (objectId) => backendIdOf(cdp, objectId));
  return ids.filter((id): id is number => id !== undefined);
}

async function listenerNodes(cdp: Cdp): Promise<number[]> {
  const { result } = await cdp.send('Runtime.evaluate', { expression: 'document.body', returnByValue: false });
  if (!result?.objectId) return [];
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId, depth: -1 });
  const ids = (listeners as { type: string; backendNodeId?: number }[])
    .filter((l) => CLICK_EVENTS.has(l.type) && l.backendNodeId)
    .map((l) => l.backendNodeId as number);
  return [...new Set(ids)];
}

interface AxNode {
  readonly ignored?: boolean;
  readonly backendDOMNodeId?: number;
  readonly role?: { readonly value?: string };
  readonly name?: { readonly value?: unknown };
}

// This search also walks closed shadow roots, which page scripts cannot see. A count that differs from CONTROL_SCAN's means the scan missed something.
async function nodeCount(cdp: Cdp): Promise<number> {
  const { searchId, resultCount } = await cdp.send('DOM.performSearch', { query: '<' });
  await cdp.send('DOM.discardSearchResults', { searchId });
  return resultCount;
}

async function controlNodes(cdp: Cdp): Promise<{ nodes: AxNode[]; lost: boolean }> {
  const wholeTree = async () => ({ nodes: (await cdp.send('Accessibility.getFullAXTree')).nodes as AxNode[], lost: false });
  const searched = nodeCount(cdp).catch(() => -1);
  const listed = await cdp.send('Runtime.evaluate', { expression: CONTROL_SCAN, returnByValue: false });
  if (!listed.result?.objectId) return wholeTree();
  const { result } = await cdp.send('Runtime.getProperties', { objectId: listed.result.objectId, ownProperties: true });
  const properties = result as { name: string; value?: { value?: unknown; objectId?: string } }[];
  const named = (name: string) => properties.find((property) => property.name === name)?.value;
  if (named('wholeTree')?.value !== false) return wholeTree();
  if (named('size')?.value !== (await searched)) return wholeTree();
  const objects = properties
    .filter((property) => /^\d+$/.test(property.name) && property.value?.objectId)
    .map((property) => property.value?.objectId as string);
  const read = pipelined(
    objects,
    async (objectId) => ((await cdp.send('Accessibility.getPartialAXTree', { objectId, fetchRelatives: false })).nodes as AxNode[])[0],
  );
  try {
    const nodes = (await read).filter((node) => node !== undefined);
    // Chrome describes a removed element as ignored instead of failing, so ask the page whether all of them are still there.
    const { result: attached } = await cdp.send('Runtime.callFunctionOn', {
      objectId: listed.result.objectId,
      functionDeclaration: 'function(){ return this.every((el) => el.isConnected); }',
      returnByValue: true,
    });
    return { nodes, lost: attached?.value !== true };
  } catch {
    return { nodes: [], lost: true };
  }
}

const inView = (box: Box, viewport: { width: number; height: number }) =>
  box.w >= 2 && box.h >= 2 && box.x + box.w >= 0 && box.y + box.h >= 0 && box.x <= viewport.width && box.y <= viewport.height;

const isGone = (cdp: Cdp, backendNodeId: number) =>
  callOn(cdp, backendNodeId, 'function(){ return this.isConnected; }').then(
    (connected) => connected === false,
    () => true,
  );

const MAX_READS = 3;

export async function browserCandidates(cdp: Cdp, viewport: { width: number; height: number }): Promise<Candidate[]> {
  for (let read = 1; ; read++) {
    const { candidates, unplaced, lost } = await readCandidates(cdp, viewport);
    if (read === MAX_READS) return candidates;
    if (lost) continue;
    if (!unplaced.length) return candidates;
    const gone = await pipelined(unplaced, (backendNodeId) => isGone(cdp, backendNodeId));
    if (!gone.includes(true)) return candidates;
  }
}

async function readCandidates(cdp: Cdp, viewport: { width: number; height: number }): Promise<{ candidates: Candidate[]; unplaced: number[]; lost: boolean }> {
  const unplaced: number[] = [];
  await cdp.send('DOM.getDocument', { depth: 0 });
  const scans = Promise.all([clickableNodes(cdp).catch(() => []), listenerNodes(cdp).catch(() => [])]);
  const [controls, dialog] = await Promise.all([
    controlNodes(cdp),
    evaluate(
      cdp,
      '[...document.querySelectorAll("[role=dialog]")].some((el) => { const st = getComputedStyle(el); const r = el.getBoundingClientRect(); return st.display !== "none" && st.visibility !== "hidden" && r.width > 0 && r.height > 0; })',
    ),
  ]);
  const modal = dialog === true;
  const found: Candidate[] = [];
  const seen = new Set<number>();
  const axNodes = controls.nodes.filter((node) => !node.ignored && node.backendDOMNodeId && INTERACTIVE.has(node.role?.value as string));
  const axRows = await pipelined(axNodes, async (node) => {
    const backendNodeId = node.backendDOMNodeId as number;
    const role = node.role?.value as string;
    const box = await boxOf(cdp, backendNodeId);
    if (!box) unplaced.push(backendNodeId);
    if (!box || !inView(box, viewport)) return undefined;
    let name = String(node.name?.value ?? '')
      .trim()
      .slice(0, 80);
    if (!name && (role === 'textbox' || role === 'searchbox' || role === 'combobox' || role === 'spinbutton'))
      name = String(await callOn(cdp, backendNodeId, NEAR_LABEL).catch(() => '')).slice(0, 80);
    return { id: '', role, name, backendNodeId, ...box } as Candidate;
  });
  for (const row of axRows) {
    if (!row || seen.has(row.backendNodeId)) continue;
    seen.add(row.backendNodeId);
    found.push(row);
  }
  const [clickable, listened] = await scans;
  const pointed = new Set(clickable);
  const extra = [...new Set([...clickable, ...listened])].filter((backendNodeId) => !seen.has(backendNodeId));
  const boxless: number[] = [];
  const extraRows = await pipelined(extra, async (backendNodeId) => {
    const listenerOnly = !pointed.has(backendNodeId);
    const box = await boxOf(cdp, backendNodeId);
    if (!box) (listenerOnly ? boxless : unplaced).push(backendNodeId);
    if (!box || !inView(box, viewport) || (listenerOnly && box.w < 4)) return undefined;
    const name = await callOn(cdp, backendNodeId, listenerOnly ? LISTENER_NAME : SHAPE_NAME).catch(() => '');
    if (name === null) return undefined;
    return { id: '', role: 'clickable', name: String(name).slice(0, 80), backendNodeId, ...box } as Candidate;
  });
  const stillListening = boxless.length ? new Set(await listenerNodes(cdp).catch(() => [])) : undefined;
  const lost = controls.lost || boxless.some((backendNodeId) => !stillListening?.has(backendNodeId));
  for (const row of extraRows) {
    if (!row || seen.has(row.backendNodeId)) continue;
    seen.add(row.backendNodeId);
    found.push(row);
  }
  const clickables = found.filter((c) => c.role === 'clickable');
  const sameAsChild = (c: Candidate) =>
    c.role === 'clickable' &&
    clickables.some(
      (child) => child !== c && child.name === c.name && c.x <= child.x && c.y <= child.y && c.x + c.w >= child.x + child.w && c.y + c.h >= child.y + child.h,
    );
  const insideOther = (c: Candidate) =>
    sameAsChild(c) ||
    (c.role === 'clickable' &&
      found.some(
        (other) =>
          other !== c && other.role !== 'clickable' && other.x <= c.x && other.y <= c.y && other.x + other.w >= c.x + c.w && other.y + other.h >= c.y + c.h,
      ));
  const kept = found.filter((c) => !insideOther(c));
  const visible = modal ? (await Promise.all(kept.map(async (c) => ((await insideDialog(cdp, c.backendNodeId)) ? c : null)))).filter((c) => c !== null) : kept;
  visible.sort((a, b) => a.y - b.y || a.x - b.x);
  return { candidates: visible.map((c, i) => ({ ...c, id: `e${i + 1}` })), unplaced, lost };
}

export async function browserScreenshot(cdp: Cdp, clip?: Box, quality = 80): Promise<string> {
  const params: Record<string, unknown> = { format: 'jpeg', quality };
  if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.w, height: clip.h, scale: 1 };
  await evaluate(cdp, HIDE_CURSOR);
  try {
    const { data } = await cdp.send('Page.captureScreenshot', params);
    return `data:image/jpeg;base64,${data}`;
  } finally {
    await evaluate(cdp, RESTORE_CURSOR);
  }
}

async function withOverlay(cdp: Cdp, boxes: (Box & { label?: string })[], clip?: Box): Promise<string> {
  await evaluate(cdp, `(${MARKS})(${JSON.stringify(boxes)})`);
  try {
    return await browserScreenshot(cdp, clip);
  } finally {
    await evaluate(cdp, 'document.getElementById("__do_overlay")?.remove()');
  }
}

export async function browserClick(cdp: Cdp, point: { x: number; y: number }): Promise<void> {
  const base = { x: point.x, y: point.y, button: 'left', clickCount: 1 };
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
}

export async function browserDrag(cdp: Cdp, from: { x: number; y: number }, to: { x: number; y: number }, opts: DragOptions = {}): Promise<void> {
  const button = opts.button ?? 'left';
  const buttons = button === 'right' ? 2 : button === 'middle' ? 4 : 1;
  const modifiers = opts.modifiers ?? 0;
  const steps = Math.max(2, Math.min(60, Math.round(opts.steps ?? 10)));
  const stepDelay = opts.durationMs && opts.durationMs > 0 ? Math.max(1, Math.round(opts.durationMs / steps)) : 12;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y, modifiers });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button, buttons, clickCount: 1, modifiers });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons, modifiers });
    await wait(stepDelay);
  }
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button, buttons: 0, clickCount: 1, modifiers });
}

export async function browserHoldDrag(cdp: Cdp, points: ReadonlyArray<{ readonly x: number; readonly y: number }>, opts: DragOptions = {}): Promise<void> {
  if (points.length < 2) return;
  const button = opts.button ?? 'left';
  const buttons = button === 'right' ? 2 : button === 'middle' ? 4 : 1;
  const modifiers = opts.modifiers ?? 0;
  const segSteps = Math.max(2, Math.min(30, Math.round(opts.steps ?? 6)));
  const totalSteps = segSteps * (points.length - 1);
  const stepDelay = opts.durationMs && opts.durationMs > 0 ? Math.max(1, Math.round(opts.durationMs / totalSteps)) : 10;
  const start = points[0]!;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y, modifiers });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: start.x, y: start.y, button, buttons, clickCount: 1, modifiers });
  for (let p = 0; p < points.length - 1; p++) {
    const a = points[p]!;
    const b = points[p + 1]!;
    for (let i = 1; i <= segSteps; i++) {
      const x = a.x + ((b.x - a.x) * i) / segSteps;
      const y = a.y + ((b.y - a.y) * i) / segSteps;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button, buttons, modifiers });
      await wait(stepDelay);
    }
  }
  const end = points[points.length - 1]!;
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: end.x, y: end.y, button, buttons: 0, clickCount: 1, modifiers });
}

export async function browserType(cdp: Cdp, c: Candidate, text: string): Promise<void> {
  const focused = await callOn(cdp, c.backendNodeId, FOCUS_AND_SELECT);
  if (focused !== true) await browserClick(cdp, center(c));
  await cdp.send('Input.insertText', { text });
  if (String(await callOn(cdp, c.backendNodeId, READ_VALUE)).includes(text)) return;
  await browserSetValue(cdp, c, text);
  const value = String(await callOn(cdp, c.backendNodeId, READ_VALUE));
  if (!value.includes(text)) throw new Error(`typed into ${c.role} "${c.name}" but the field reads "${value.slice(0, 80)}"`);
}

export async function browserSetValue(cdp: Cdp, c: Candidate, value: string): Promise<boolean> {
  return (await callOn(cdp, c.backendNodeId, SET_VALUE, [value])) === true;
}

const KEY_MAP: Record<string, { key: string; code: string; keyCode: number; modifiers?: number }> = {
  tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  'shift+tab': { key: 'Tab', code: 'Tab', keyCode: 9, modifiers: 8 },
  shift_tab: { key: 'Tab', code: 'Tab', keyCode: 9, modifiers: 8 },
  enter: { key: 'Enter', code: 'Enter', keyCode: 13 },
  return: { key: 'Enter', code: 'Enter', keyCode: 13 },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  space: { key: ' ', code: 'Space', keyCode: 32 },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
};

export async function browserPressKey(cdp: Cdp, rawKey: string): Promise<void> {
  const norm = rawKey.trim().toLowerCase();
  const spec = KEY_MAP[norm] ?? { key: rawKey, code: rawKey, keyCode: 0 };
  const base = {
    key: spec.key,
    code: spec.code,
    windowsVirtualKeyCode: spec.keyCode,
    nativeVirtualKeyCode: spec.keyCode,
    ...(spec.modifiers ? { modifiers: spec.modifiers } : {}),
  };
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

export async function browserTypeFocused(cdp: Cdp, text: string): Promise<void> {
  await evaluate(
    cdp,
    `(() => {
      const el = document.activeElement;
      if (!el) return false;
      if ('select' in el && typeof el.select === 'function') { el.select(); return true; }
      if (el.isContentEditable) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return true;
      }
      return false;
    })()`,
  );
  await cdp.send('Input.insertText', { text });
}

export async function browserDevice(cdp: Cdp, opts: BrowserDeviceOptions = {}): Promise<Device> {
  await enableBrowser(cdp);
  let viewport = await viewportOf(cdp);
  const settleMs = opts.settleMs ?? 150;
  const adaptive = opts.adaptiveSettle ?? opts.settleMs === undefined;
  let lastSeen: string | undefined;
  const readCandidates = async () => {
    viewport = await viewportOf(cdp);
    const cands = await browserCandidates(cdp, viewport);
    lastSeen = candidateFingerprint(cands);
    return cands;
  };
  return {
    viewport: () => viewport,
    screenshot: (clip) => browserScreenshot(cdp, clip, opts.jpegQuality),
    marked: (cands) => withOverlay(cdp, cands),
    gridShot: async (region, n = 4) => {
      const cells: Record<string, Box> = {};
      const cw = region.w / n;
      const ch = region.h / n;
      for (let r = 0; r < n; r++)
        for (let col = 0; col < n; col++) cells[`${String.fromCharCode(65 + r)}${col + 1}`] = { x: region.x + col * cw, y: region.y + r * ch, w: cw, h: ch };
      const img = await withOverlay(
        cdp,
        Object.entries(cells).map(([label, box]) => ({ ...box, label })),
        region,
      );
      return { img, cells };
    },
    candidates: readCandidates,
    click: (point) => browserClick(cdp, point),
    drag: (from, to, dragOpts) => browserDrag(cdp, from, to, dragOpts),
    holdDrag: (points, dragOpts) => browserHoldDrag(cdp, points, dragOpts),
    typeInto: (c, text) => browserType(cdp, c, text),
    typeFocused: (text) => browserTypeFocused(cdp, text),
    pressKey: (key) => browserPressKey(cdp, key),
    setValue: (c, value) => browserSetValue(cdp, c, value),
    settle: async () => {
      if (adaptive) {
        await waitUntilSettled(readCandidates, { initialMs: 25, pollMs: 35, timeoutMs: 800, before: lastSeen });
        return;
      }
      await wait(settleMs);
    },
    show: opts.showCursor ? (target) => browserShow(cdp, target) : undefined,
    text: async () => String(await evaluate(cdp, SCREEN_TEXT)),
  };
}
