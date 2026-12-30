import { readFileSync } from 'node:fs';
import type { Device, DragOptions, ElementState } from '../hand.ts';
import { type Box, type Candidate, center } from '../perceive.ts';
import { candidateFingerprint, waitUntilSettled } from '../settle.ts';
import { browserAim } from './aim.ts';
import { FRAMES_IN_VIEW, type Frame, framesOf } from './frames.ts';
import { parseKey, UnknownKeyError } from './keys.ts';
import { HINT_NAME, hasNoName } from './nameless.ts';

export interface Cdp {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  /** With events, hand waits for the requests an action starts before it reports what changed. */
  on?(event: string, listener: (params: any) => void): unknown;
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

const TEXT_AND_FRAMES = `({ text: ${SCREEN_TEXT}, frames: ${FRAMES_IN_VIEW}.length })`;
const MAX_FRAME_TEXT = 3000;

/** What the window shows as text, then what the frames in it show. A frame hand cannot read is named, so nobody takes the page for empty. */
async function screenText(cdp: Cdp): Promise<string> {
  const { text, frames } = (await evaluate(cdp, TEXT_AND_FRAMES)) as { text: string; frames: number };
  if (!frames) return text;
  const inner = await Promise.all(
    (await framesOf(cdp)).map(async (frame) =>
      frame.cdp ? screenText(frame.cdp).catch(() => '') : `(A part of the window comes from ${frame.from} and cannot be read.)`,
    ),
  );
  const added = [...new Set(inner)].filter(Boolean).join('\n').slice(0, MAX_FRAME_TEXT);
  return added ? `${text}\n${added}` : text;
}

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

// What set_value can do with an element. Writing .value on anything else changes nothing the user can see.
const SET_KIND = `function(){
  if (this.tagName === 'SELECT') return 'value';
  if (this.isContentEditable || this.tagName === 'TEXTAREA') return 'text';
  if (this.tagName !== 'INPUT') return 'none';
  if (['date', 'time', 'datetime-local', 'month', 'week', 'range', 'color', 'number'].includes(this.type)) return 'value';
  return ['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'image'].includes(this.type) ? 'none' : 'text';
}`;

const SET_VALUE = `function(v){
  const want = String(v).trim().toLowerCase();
  if (this.tagName === 'SELECT') {
    const o = [...this.options].find((o) => o.text.trim().toLowerCase() === want || o.value.toLowerCase() === want);
    if (!o) return false;
    this.value = o.value;
  } else {
    // The page may have put its own value property on the field. React does, and then ignores the change event.
    const own = this instanceof HTMLTextAreaElement ? HTMLTextAreaElement : this instanceof HTMLInputElement ? HTMLInputElement : null;
    if (own) Object.getOwnPropertyDescriptor(own.prototype, 'value').set.call(this, v);
    else this.value = v;
  }
  this.dispatchEvent(new Event('input', { bubbles: true }));
  this.dispatchEvent(new Event('change', { bubbles: true }));
  return this.tagName === 'SELECT' || this.value === String(v).trim() || this.value === v;
}`;

const SHOWN_OPTIONS = `
  const tidy = (s) => String(s ?? '').replace(/\\s+/g, ' ').trim();
  // Some pages put each letter in its own box, which innerText reads as "C h i c a g o".
  const nameOf = (o) => {
    const text = tidy(o.innerText || o.getAttribute('aria-label'));
    return /^\\S( \\S){3,}$/.test(text) ? tidy(o.textContent) : text;
  };
  const root = this.getRootNode();
  const listId = this.getAttribute('aria-controls') || this.getAttribute('aria-owns');
  const list = listId && root.getElementById(listId);
  const shown = [...(list || root).querySelectorAll('[role=option]')].filter((o) => o.getClientRects().length);
`;
/** Names of the options a dropdown built by the page is showing. */
const OPTION_NAMES = `function(){ ${SHOWN_OPTIONS} return shown.map(nameOf); }`;
const OPTION_AT = `function(i){ ${SHOWN_OPTIONS} return shown[i]; }`;
const SHOWS = `function(){ return String(this.innerText ?? '').replace(/\\s+/g, ' ').trim(); }`;

const FOCUS_AND_SELECT = `function(){
  this.focus();
  if (typeof this.select === 'function') this.select();
  else if (this.isContentEditable) document.getSelection().selectAllChildren(this);
  return document.activeElement === this || this.contains(document.activeElement);
}`;

const TOGGLE = 'input[type=checkbox],input[type=radio],[aria-checked]';
// Never the text of a password field.
const READ_STATE = `function(){
  if (!this.isConnected) return null;
  const inner = this.matches('${TOGGLE}') ? [this] : this.querySelectorAll('${TOGGLE}');
  const box = inner.length === 1 ? inner[0] : null;
  const flag = (el, name) => ({ true: true, false: false })[el?.getAttribute(name)] ?? null;
  const isBox = box?.tagName === 'INPUT';
  const value = this.tagName === 'SELECT' ? this.selectedOptions[0]?.text.trim() ?? ''
    : this.isContentEditable ? this.innerText
    : this.matches('input,textarea') ? (isBox || this.type === 'password' ? null : this.value)
    : this.getAttribute('aria-valuetext') ?? this.getAttribute('aria-valuenow');
  return {
    checked: isBox ? (box.indeterminate ? null : box.checked) : flag(box, 'aria-checked'),
    selected: flag(this.closest('[aria-selected]'), 'aria-selected'),
    pressed: flag(this, 'aria-pressed'),
    expanded: flag(this, 'aria-expanded'),
    enabled: !this.matches(':disabled') && !this.closest('[aria-disabled="true"]'),
    focused: this.contains(this.getRootNode().activeElement),
    value,
  };
}`;

const READ_VALUE = `function(){ return this.isContentEditable ? this.innerText : String(this.value ?? ''); }`;

// A month, day or hour inside Chrome's own date and time fields. It is not a text box: it takes key presses, and has no value of its own.
const DATE_PART = `function(){
  const host = this.getRootNode().host;
  if (!host || host.localName !== 'input' || host.shadowRoot || this.getAttribute('role') !== 'spinbutton') return null;
  return { shows: this.innerText.trim(), now: this.getAttribute('aria-valuenow'), max: this.getAttribute('aria-valuemax') };
}`;
interface DatePart {
  readonly shows: string;
  readonly now: string | null;
  readonly max: string | null;
}

/** Canvases in view, cut to the window. Small ones are icons and little charts: not worth a look inside. */
const DRAWINGS = `[...document.querySelectorAll('canvas')].flatMap((el) => {
  const r = el.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top);
  const w = Math.min(innerWidth, r.right) - x, h = Math.min(innerHeight, r.bottom) - y;
  return w >= 100 && h >= 60 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? [{ x, y, w, h }] : [];
}).sort((a, b) => b.w * b.h - a.w * a.h)`;

const MARKS = `(boxes, zoom = 1) => {
  const root = document.createElement('div');
  root.id = '__do_overlay';
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  boxes.forEach((c, i) => {
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;left:' + c.x + 'px;top:' + c.y + 'px;width:' + c.w + 'px;height:' + c.h + 'px;outline:' + 2 / zoom + 'px solid #ff1f8f;';
    const l = document.createElement('div');
    l.textContent = c.label ?? String(i + 1);
    // Above its cell, a grid label would sit in the row before it, and the model then answers one row too low.
    const top = c.inside ? c.y + 1 / zoom : Math.max(0, c.y - 13);
    l.style.cssText = 'position:fixed;left:' + Math.max(0, c.x - 2 / zoom) + 'px;top:' + top + 'px;background:#ff1f8f;color:#fff;font:700 ' + 11 / zoom + 'px/' + 13 / zoom + 'px monospace;padding:0 ' + 3 / zoom + 'px;border-radius:' + 3 / zoom + 'px;';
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

const NEAR_VIEW = `const nearView = (r) => r.bottom >= -32 && r.right >= -32 && r.top <= innerHeight + 32 && r.left <= innerWidth + 32;`;

const PAGE_SCAN = `(() => {
  ${NEAR_VIEW}
  const clickEvents = ${JSON.stringify([...CLICK_EVENTS])};
  const control = 'a,button,input,select,textarea,option,summary,[role],[tabindex],[contenteditable]';
  const builtIn = 'video[controls],audio[controls],input[type=date],input[type=time],input[type=datetime-local],input[type=month],input[type=week]';
  const native = 'a[href],button,input,select,textarea,[role]';
  const editable = '[contenteditable=""],[contenteditable=true]';
  // Chrome's own helper, not a page function of the same name.
  const listenersOf = typeof getEventListeners === 'function' && Function.prototype.toString.call(getEventListeners) === 'function getEventListeners() { [native code] }' ? getEventListeners : undefined;
  const found = [];
  found.clickable = [];
  found.listening = [];
  found.unchecked = [];
  found.builtIn = [];
  found.size = 0;
  found.frames = ${FRAMES_IN_VIEW}.length;
  found.modal = [...document.querySelectorAll('[role=dialog]')].some((el) => { const st = getComputedStyle(el); const r = el.getBoundingClientRect(); return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0; });
  const looksClickable = (el, r, style) => {
    if (r.width < 4 || r.height < 4 || style.visibility === 'hidden' || style.display === 'none') return false;
    return (style.cursor === 'pointer' || typeof el.onclick === 'function' || el.hasAttribute('onclick')) && !el.closest(editable);
  };
  const canBeSeen = (el, r, style) => {
    if (style.visibility !== 'visible') return false;
    if (r.width >= 2 && r.height >= 2) return true;
    const pieces = el.getClientRects().length;
    return pieces > 1 || (pieces === 1 && el instanceof SVGElement);
  };
  const checkClickable = (el, r, style) => {
    if ((r.width < 4 && !(el instanceof SVGElement)) || !document.body?.contains(el) || el === document.body || el.closest(native)) return;
    if (looksClickable(el, r, style)) found.clickable.push(el);
    else if (!listenersOf) found.unchecked.push(el);
    else if (Object.keys(listenersOf(el)).some((type) => clickEvents.includes(type))) found.listening.push(el);
  };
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
      const style = getComputedStyle(el);
      if (root === document) checkClickable(el, r, style);
      if (el.matches(builtIn)) found.builtIn.push(el);
      if (el.localName === 'area') found.wholeTree = true;
      if ((custom || el.matches(control)) && canBeSeen(el, r, style)) found.push(el);
      if (style.overflow !== 'visible' && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) && !/^(none|normal)?$/.test(getComputedStyle(el, '::scroll-button(right)').content + getComputedStyle(el, '::scroll-marker-group').content.replace(/none|normal/g, ''))) found.wholeTree = true;
    }
  };
  visit(document);
  return found;
})()`;

const MAX_HIDDEN = 100;

/** Controls out of view inside a box that scrolls on its own, such as a long menu or a row of cards. A box that fills most of the window is the page. */
const HIDDEN_IN_LISTS = `(() => {
  const inWindow = (r) => r.width >= 2 && r.height >= 2 && r.bottom >= 0 && r.right >= 0 && r.top <= innerHeight && r.left <= innerWidth;
  const scrolls = (el) => {
    if (el.scrollHeight <= el.clientHeight + 8 && el.scrollWidth <= el.clientWidth + 8) return false;
    const style = getComputedStyle(el);
    const on = (overflow) => overflow === 'auto' || overflow === 'scroll';
    return (on(style.overflowY) && el.scrollHeight > el.clientHeight + 8) || (on(style.overflowX) && el.scrollWidth > el.clientWidth + 8);
  };
  const found = new Set();
  for (const box of document.body ? document.body.querySelectorAll('*') : []) {
    if (box.localName === 'textarea' || box.localName === 'select' || !scrolls(box)) continue;
    const r = box.getBoundingClientRect();
    if (!inWindow(r) || r.width * r.height > (innerWidth * innerHeight) / 2) continue;
    for (const el of box.querySelectorAll('a[href],button,input,select,textarea,[role]')) {
      const own = el.getBoundingClientRect();
      if (own.width >= 2 && own.height >= 2 && !inWindow(own) && getComputedStyle(el).visibility === 'visible') found.add(el);
    }
  }
  return [...found];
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

const MEASURE = `function(...extras){
  // Strokes and content split over lines or columns have a box only Chrome can give.
  // Inside a frame, the page's own numbers start at the frame's corner.
  const box = (el) => { if (window !== top || el instanceof SVGElement || el.getClientRects().length > 1) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  return {
    attached: [...this, ...extras].every((el) => el.isConnected),
    controls: [...this].map(box),
    extras: extras.map((el) => ({ name: (${SHAPE_NAME}).call(el), box: box(el) })),
  };
}`;

const PIPELINE = 64;

async function pipelined<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PIPELINE) out.push(...(await Promise.all(items.slice(i, i + PIPELINE).map(fn))));
  return out;
}

interface RemoteProperty {
  readonly name: string;
  readonly value?: { readonly value?: unknown; readonly objectId?: string };
}

const propertiesOf = async (cdp: Cdp, objectId: string): Promise<RemoteProperty[]> =>
  (await cdp.send('Runtime.getProperties', { objectId, ownProperties: true })).result;

const elementsIn = (properties: RemoteProperty[]): string[] =>
  properties.filter((property) => /^\d+$/.test(property.name) && property.value?.objectId).map((property) => property.value?.objectId as string);

const backendIdOf = async (cdp: Cdp, objectId: string): Promise<number | undefined> => {
  const { node } = await cdp.send('DOM.describeNode', { objectId });
  return node?.backendNodeId || undefined;
};

async function hasClickListener(cdp: Cdp, objectId: string): Promise<boolean> {
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId, depth: 0 });
  return (listeners as { type: string }[]).some((listener) => CLICK_EVENTS.has(listener.type));
}

interface AxNode {
  readonly ignored?: boolean;
  readonly backendDOMNodeId?: number;
  readonly role?: { readonly value?: string };
  readonly name?: { readonly value?: unknown };
}

// This search also walks closed shadow roots, which page scripts cannot see. A count that differs from PAGE_SCAN's means the scan missed something.
async function nodeCount(cdp: Cdp): Promise<number> {
  const { searchId, resultCount } = await cdp.send('DOM.performSearch', { query: '<' });
  await cdp.send('DOM.discardSearchResults', { searchId });
  return resultCount;
}

interface PageScan {
  readonly arrayId?: string;
  /** Undefined when the scan cannot be trusted to have seen every control. */
  readonly controls?: string[];
  readonly extras: string[];
  /** Video players and date inputs, whose buttons and fields are drawn by Chrome. */
  readonly builtIn: string[];
  readonly inner: number[];
  readonly modal: boolean;
  readonly frames: boolean;
}

interface DomNode {
  readonly backendNodeId: number;
  readonly localName?: string;
  readonly attributes?: readonly string[];
  readonly children?: readonly DomNode[];
  readonly shadowRoots?: readonly DomNode[];
}

const INNER_TAGS = new Set(['a', 'button', 'input', 'select', 'textarea']);

const innerControls = (node: DomNode): number[] =>
  [...(node.shadowRoots ?? []), ...(node.children ?? [])].flatMap((child) => [
    ...(INNER_TAGS.has(child.localName ?? '') || child.attributes?.some((name, i) => i % 2 === 0 && (name === 'role' || name === 'tabindex'))
      ? [child.backendNodeId]
      : []),
    ...innerControls(child),
  ]);

const innerOf = async (cdp: Cdp, builtIn: string[]): Promise<number[]> =>
  (await pipelined(builtIn, async (objectId) => innerControls((await cdp.send('DOM.describeNode', { objectId, depth: -1, pierce: true })).node))).flat();

async function scanPage(cdp: Cdp): Promise<PageScan> {
  const searched = nodeCount(cdp).catch(() => -1);
  const listed = await cdp.send('Runtime.evaluate', { expression: PAGE_SCAN, returnByValue: false, includeCommandLineAPI: true });
  const arrayId = listed.result?.objectId as string | undefined;
  if (!arrayId) return { extras: [], builtIn: [], inner: [], modal: false, frames: false };
  const properties = await propertiesOf(cdp, arrayId);
  const named = (name: string) => properties.find((property) => property.name === name)?.value;
  const list = async (name: string) => {
    const objectId = named(name)?.objectId;
    return objectId ? elementsIn(await propertiesOf(cdp, objectId)) : [];
  };
  const [clickable, listening, unchecked, builtIn, count] = await Promise.all([
    list('clickable'),
    list('listening'),
    list('unchecked'),
    list('builtIn'),
    searched,
  ]);
  const checked = await pipelined(unchecked, async (objectId) => ((await hasClickListener(cdp, objectId)) ? objectId : undefined));
  const complete = named('wholeTree')?.value === false && named('size')?.value === count;
  return {
    arrayId,
    controls: complete ? elementsIn(properties) : undefined,
    extras: [...clickable, ...listening, ...checked.filter((objectId) => objectId !== undefined)],
    builtIn,
    inner: await innerOf(cdp, builtIn),
    modal: named('modal')?.value === true,
    frames: Number(named('frames')?.value) > 0,
  };
}

interface Measured {
  readonly attached: boolean;
  /** A null box has to be asked for with boxOf. */
  readonly controls: (Box | null)[];
  readonly extras: { readonly name: string; readonly box: Box | null }[];
}

const NOTHING_MEASURED: Measured = { attached: true, controls: [], extras: [] };

async function measure(cdp: Cdp, { arrayId, extras }: PageScan): Promise<Measured> {
  if (!arrayId) return NOTHING_MEASURED;
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: arrayId,
    functionDeclaration: MEASURE,
    arguments: extras.map((objectId) => ({ objectId })),
    returnByValue: true,
  });
  return result.value;
}

const inView = (box: Box, viewport: { width: number; height: number }) =>
  box.w >= 2 && box.h >= 2 && box.x + box.w >= 0 && box.y + box.h >= 0 && box.x <= viewport.width && box.y <= viewport.height;

const isGone = (cdp: Cdp, backendNodeId: number) =>
  callOn(cdp, backendNodeId, 'function(){ return this.isConnected; }').then(
    (connected) => connected === false,
    () => true,
  );

/**
 * Ids that stay with their control. By position, "e2" would become the next row's button once a row above it goes, and a click on it would look fine.
 * A control the page rebuilt keeps its id only when nothing else on screen looks like it.
 */
export function stableIds(cdp: Cdp) {
  const idOf = new Map<number, string>();
  let last: readonly Candidate[] = [];
  let document: number | undefined;
  let used = 0;
  return async (cands: Candidate[], inView = true): Promise<Candidate[]> => {
    if (!inView) {
      for (const c of cands) if (!idOf.has(c.backendNodeId)) idOf.set(c.backendNodeId, `e${++used}`);
      return cands.map((c) => ({ ...c, id: idOf.get(c.backendNodeId) as string }));
    }
    const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
    const samePage = root?.backendNodeId === document;
    document = root?.backendNodeId;
    const alike = (list: readonly Candidate[], c: Candidate) => list.filter((other) => other.role === c.role && other.name === c.name);
    for (const c of cands) {
      if (idOf.has(c.backendNodeId)) continue;
      const [before, ...others] = samePage ? alike(last, c) : [];
      const rebuilt = before && !others.length && alike(cands, c).length === 1 && (await isGone(cdp, before.backendNodeId));
      // Another read may have named it while this one waited.
      if (!idOf.has(c.backendNodeId)) idOf.set(c.backendNodeId, rebuilt ? before.id : `e${++used}`);
    }
    last = cands.map((c) => ({ ...c, id: idOf.get(c.backendNodeId) as string }));
    return [...last];
  };
}

const MAX_READS = 3;

export async function browserCandidates(cdp: Cdp, viewport: { width: number; height: number }): Promise<Candidate[]> {
  for (let read = 1; ; read++) {
    const { candidates, unplaced, lost } = await readCandidates(cdp, viewport, read === MAX_READS);
    if (read === MAX_READS) return candidates;
    if (lost) continue;
    if (!unplaced.length) return candidates;
    const gone = await pipelined(unplaced, (backendNodeId) => isGone(cdp, backendNodeId));
    if (!gone.includes(true)) return candidates;
  }
}

interface PageRead {
  readonly candidates: Candidate[];
  readonly unplaced: number[];
  readonly lost: boolean;
}

async function readCandidates(cdp: Cdp, viewport: { width: number; height: number }, wholeTree: boolean): Promise<PageRead> {
  const unplaced: number[] = [];
  const [, scan] = await Promise.all([
    cdp.send('DOM.getDocument', { depth: 0 }),
    // The page can go to another one halfway through the scan.
    scanPage(cdp).catch((error) => {
      if (wholeTree) throw error;
      return undefined;
    }),
  ]);
  if (!scan) return { candidates: [], unplaced, lost: true };
  const controls = wholeTree ? undefined : scan.controls;
  const axNode = async (target: { objectId: string } | { backendNodeId: number }) =>
    (await cdp.send('Accessibility.getPartialAXTree', { ...target, fetchRelatives: false })).nodes[0] as AxNode | undefined;
  const readScanned = async () => {
    const [nodes, extraIds] = await Promise.all([
      controls
        ? pipelined([...controls.map((objectId) => ({ objectId })), ...scan.inner.map((backendNodeId) => ({ backendNodeId }))], axNode)
        : cdp.send('Accessibility.getFullAXTree').then((tree) => tree.nodes as AxNode[]),
      pipelined(scan.extras, (objectId) => backendIdOf(cdp, objectId)),
    ]);
    const [measured, inner] = await Promise.all([measure(cdp, scan), innerOf(cdp, scan.builtIn)]);
    return { nodes, extraIds, measured, redrawn: inner.join() !== scan.inner.join() };
  };
  const readTree = async () => ({
    nodes: (await cdp.send('Accessibility.getFullAXTree')).nodes as AxNode[],
    extraIds: [],
    measured: NOTHING_MEASURED,
    redrawn: false,
  });
  const read = await readScanned().catch(() => (wholeTree ? readTree() : undefined));
  // Chrome describes a removed element as ignored instead of failing, so the page is asked whether all of them are still there.
  if (!read || ((!read.measured.attached || read.redrawn) && !wholeTree)) return { candidates: [], unplaced, lost: true };
  const { nodes, extraIds, measured } = read;
  const found: Candidate[] = [];
  const seen = new Set<number>();
  const axNodes = nodes
    .map((node, i) => ({ node, box: controls ? measured.controls[i] : undefined }))
    .filter(({ node }) => node && !node.ignored && node.backendDOMNodeId && INTERACTIVE.has(node.role?.value as string));
  const axRows = await pipelined(axNodes, async ({ node, box: known }) => {
    const backendNodeId = node?.backendDOMNodeId as number;
    const role = node?.role?.value as string;
    const box = known ?? (await boxOf(cdp, backendNodeId));
    if (!box) unplaced.push(backendNodeId);
    if (!box || !inView(box, viewport)) return undefined;
    let name = String(node?.name?.value ?? '')
      .trim()
      .slice(0, 80);
    if (!name && (role === 'textbox' || role === 'searchbox' || role === 'combobox' || role === 'spinbutton'))
      name = String(await callOn(cdp, backendNodeId, NEAR_LABEL).catch(() => '')).slice(0, 80);
    else if (hasNoName(name)) name = String((await callOn(cdp, backendNodeId, HINT_NAME).catch(() => '')) || name).slice(0, 80);
    return { id: '', role, name, backendNodeId, ...box } as Candidate;
  });
  const extraRows = await pipelined(
    measured.extras.map((extra, i) => ({ ...extra, backendNodeId: extraIds[i] })),
    async ({ name, box: known, backendNodeId }) => {
      if (!backendNodeId) return undefined;
      const box = known ?? (await boxOf(cdp, backendNodeId));
      if (!box) unplaced.push(backendNodeId);
      if (!box || !inView(box, viewport) || box.w < 4) return undefined;
      return { id: '', role: 'clickable', name: name.slice(0, 80), backendNodeId, ...box } as Candidate;
    },
  );
  for (const row of [...axRows, ...extraRows]) {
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
  const visible = scan.modal
    ? (await Promise.all(kept.map(async (c) => ((await insideDialog(cdp, c.backendNodeId)) ? c : null)))).filter((c) => c !== null)
    : kept;
  if (scan.frames) {
    const inside = await readFrames(cdp, viewport, wholeTree, scan.modal);
    if (inside.lost && !wholeTree) return { candidates: [], unplaced, lost: true };
    unplaced.push(...inside.unplaced);
    visible.push(...inside.candidates);
  }
  visible.sort((a, b) => a.y - b.y || a.x - b.x);
  return { candidates: visible.map((c, i) => ({ ...c, id: `e${i + 1}` })), unplaced, lost: false };
}

/** The controls inside the frames in view, where they stand in the window. What a frame has scrolled away is left out, as it is for the page. */
async function readFrames(cdp: Cdp, viewport: { width: number; height: number }, wholeTree: boolean, modal: boolean): Promise<PageRead> {
  const read = async (frame: Frame): Promise<PageRead> => {
    const nothing = { candidates: [], unplaced: [], lost: false };
    if (!frame.cdp || (modal && !(await insideDialog(cdp, frame.owner)))) return nothing;
    const [box, inner] = await Promise.all([boxOf(cdp, frame.owner), readCandidates(frame.cdp, viewport, wholeTree).catch(() => ({ ...nothing, lost: true }))]);
    if (!box) return { ...nothing, lost: true };
    const shown = (c: Candidate) => c.x + c.w > box.x + 2 && c.y + c.h > box.y + 2 && c.x < box.x + box.w - 2 && c.y < box.y + box.h - 2;
    return { ...inner, candidates: inner.candidates.filter(shown) };
  };
  const all = await Promise.all((await framesOf(cdp)).map(read));
  return { candidates: all.flatMap((one) => one.candidates), unplaced: all.flatMap((one) => one.unplaced), lost: all.some((one) => one.lost) };
}

/** Empty when the page cannot say, so outline still lists what is in view. */
async function hiddenInLists(cdp: Cdp): Promise<{ controls: Candidate[]; more: number }> {
  try {
    const listed = await cdp.send('Runtime.evaluate', { expression: HIDDEN_IN_LISTS, returnByValue: false });
    if (!listed.result?.objectId) return { controls: [], more: 0 };
    const objectIds = elementsIn(await propertiesOf(cdp, listed.result.objectId));
    const nodes = await pipelined(
      objectIds.slice(0, MAX_HIDDEN),
      async (objectId) => (await cdp.send('Accessibility.getPartialAXTree', { objectId, fetchRelatives: false })).nodes[0] as AxNode | undefined,
    );
    const controls = nodes.flatMap((node): Candidate[] => {
      const role = node?.role?.value as string;
      const name = String(node?.name?.value ?? '')
        .trim()
        .slice(0, 80);
      if (!node?.backendDOMNodeId || node.ignored || !name || !INTERACTIVE.has(role)) return [];
      return [{ id: '', role, name, backendNodeId: node.backendDOMNodeId, x: 0, y: 0, w: 0, h: 0 }];
    });
    return { controls, more: Math.max(0, objectIds.length - MAX_HIDDEN) };
  } catch {
    return { controls: [], more: 0 };
  }
}

export async function browserScreenshot(cdp: Cdp, clip?: Box, quality = 80, zoom = 1): Promise<string> {
  const params: Record<string, unknown> = { format: 'jpeg', quality };
  if (clip) {
    // Boxes are measured from the window's corner, but Chrome cuts from the top of the page, which may be scrolled away.
    const at = (await evaluate(cdp, '({ x: scrollX, y: scrollY })')) as { x: number; y: number };
    params.clip = { x: clip.x + at.x, y: clip.y + at.y, width: clip.w, height: clip.h, scale: zoom };
  }
  await evaluate(cdp, HIDE_CURSOR);
  try {
    const { data } = await cdp.send('Page.captureScreenshot', params);
    return `data:image/jpeg;base64,${data}`;
  } finally {
    await evaluate(cdp, RESTORE_CURSOR);
  }
}

async function withOverlay(cdp: Cdp, boxes: (Box & { label?: string; inside?: boolean })[], clip?: Box, zoom = 1): Promise<string> {
  await evaluate(cdp, `(${MARKS})(${JSON.stringify(boxes)}, ${zoom})`);
  try {
    return await browserScreenshot(cdp, clip, 80, zoom);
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

async function typeDatePart(cdp: Cdp, c: Candidate, text: string, part: DatePart): Promise<void> {
  const typed = text.trim();
  const digits = /^\d+$/.test(typed);
  // More than this part holds would run on into the next one.
  if (digits ? Number(typed) > Number(part.max ?? Number.POSITIVE_INFINITY) : !/^\p{L}+$/u.test(typed))
    throw new Error(`${c.role} "${c.name}" is one part of a date or time field. Type only that part, not "${text.slice(0, 40)}"`);
  const aim = await browserAim(cdp, c);
  if (aim && 'coveredBy' in aim) throw new Error(`${c.role} "${c.name}" is covered by ${aim.coveredBy}`);
  await browserClick(cdp, aim?.point ?? center(c));
  // A leading 0 would pass through a different date on the way, which the page also hears about.
  for (const key of digits ? String(Number(typed)) : typed) await browserPressKey(cdp, key);
  const after = (await callOn(cdp, c.backendNodeId, DATE_PART)) as DatePart | null;
  if (!after) {
    const value = await evaluate(cdp, "String(document.activeElement?.value ?? '')");
    throw new Error(`typed into ${c.role} "${c.name}", then the page redrew the field, which now reads "${value}". If a calendar opened, pick the date there`);
  }
  const took = digits ? Number(after.now) === Number(typed) : after.shows.toLowerCase().startsWith(typed.toLowerCase());
  if (!took) throw new Error(`typed into ${c.role} "${c.name}" but the field reads "${after.shows}"`);
}

export async function browserType(cdp: Cdp, c: Candidate, text: string): Promise<void> {
  if (c.role === 'spinbutton') {
    const part = (await callOn(cdp, c.backendNodeId, DATE_PART)) as DatePart | null | undefined;
    if (part) return typeDatePart(cdp, c, text, part);
  }
  const focused = await callOn(cdp, c.backendNodeId, FOCUS_AND_SELECT);
  if (focused !== true) {
    const aim = await browserAim(cdp, c);
    await browserClick(cdp, aim && 'point' in aim ? aim.point : center(c));
  }
  await cdp.send('Input.insertText', { text });
  if (String(await callOn(cdp, c.backendNodeId, READ_VALUE)).includes(text)) return;
  await callOn(cdp, c.backendNodeId, SET_VALUE, [text]);
  const value = String(await callOn(cdp, c.backendNodeId, READ_VALUE));
  if (!value.includes(text)) throw new Error(`typed into ${c.role} "${c.name}" but the field reads "${value.slice(0, 80)}"`);
}

/** Dropdowns built by the page, not by the browser: open it, click the option, and read what the box says afterwards. */
async function pickOption(cdp: Cdp, c: Candidate, value: string): Promise<boolean> {
  const clickOn = async (target: Candidate) => {
    const aim = await browserAim(cdp, target);
    if (aim && 'coveredBy' in aim) throw new Error(`${target.role} "${target.name}" is covered by ${aim.coveredBy}`);
    await browserClick(cdp, aim?.point ?? center(target));
  };
  const names = async () => ((await callOn(cdp, c.backendNodeId, OPTION_NAMES).catch(() => [])) ?? []) as string[];
  const until = async <T>(read: () => Promise<T>, done: (now: T) => boolean): Promise<T> => {
    for (let waited = 0; ; waited += 50) {
      const now = await read();
      if (done(now) || waited >= 1000) return now;
      await wait(50);
    }
  };
  const same = (a: string, b: string) => a.toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!(await names()).length) await clickOn(c);
  const options = await until(names, (now) => now.length > 0);
  if (!options.length) return false;
  const at = options.findIndex((name) => same(name, value));
  if (at < 0 || options.filter((name) => same(name, value)).length > 1) {
    await browserPressKey(cdp, 'escape');
    const some = options.slice(0, 20).map((name) => JSON.stringify(name.slice(0, 60)));
    throw new Error(
      `${at < 0 ? 'no such option' : 'more than one option has that name'}. It has: ${some.join(', ')}${options.length > 20 ? ` (+${options.length - 20} more)` : ''}`,
    );
  }
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: c.backendNodeId });
  const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: OPTION_AT, arguments: [{ value: at }] });
  const backendNodeId = result.objectId && (await backendIdOf(cdp, result.objectId));
  if (!backendNodeId) return false;
  const option: Candidate = { ...c, id: '', role: 'option', name: options[at] as string, backendNodeId };
  // Aiming scrolls the menu, and a menu that is still opening moves: only click an option that has stayed put.
  const clickWhenStill = async () => {
    let still = 0;
    let last = '';
    const aim = await until(
      () => browserAim(cdp, option),
      (now) => {
        const at = JSON.stringify(now);
        still = now && 'point' in now && at === last ? still + 1 : 0;
        last = at;
        return still >= 3;
      },
    );
    if (!aim || 'coveredBy' in aim) throw new Error(aim ? `the option is covered by ${aim.coveredBy}` : 'the option could not be reached');
    await browserClick(cdp, aim.point);
    return until(
      async () => String(await callOn(cdp, c.backendNodeId, SHOWS)),
      (now) => same(now, value),
    );
  };
  let shows = await clickWhenStill();
  // Still open and unchanged means that click missed.
  if (!same(shows, value) && (await names())[at] === options[at]) shows = await clickWhenStill();
  if (!same(shows, value)) throw new Error(`clicked the option, but the box reads "${shows.slice(0, 80)}"`);
  return true;
}

export async function browserSetValue(cdp: Cdp, c: Candidate, value: string): Promise<boolean> {
  const part = c.role === 'spinbutton' && (await callOn(cdp, c.backendNodeId, DATE_PART));
  const kind = part ? 'text' : await callOn(cdp, c.backendNodeId, SET_KIND);
  if (kind === 'none') return c.role === 'combobox' && pickOption(cdp, c, value);
  if (kind === 'text') {
    await browserType(cdp, c, value);
    return true;
  }
  return (await callOn(cdp, c.backendNodeId, SET_VALUE, [value])) === true;
}

async function browserState(cdp: Cdp, c: Candidate): Promise<ElementState> {
  const state = (await callOn(cdp, c.backendNodeId, READ_STATE)) as Omit<ElementState, 'role' | 'name'> | null;
  return { role: c.role, name: c.name, ...state };
}

export async function browserPressKey(cdp: Cdp, chord: string): Promise<void> {
  const press = parseKey(chord);
  if (!press) throw new UnknownKeyError(chord);
  const { key, code, keyCode, modifiers, text, commands } = press;
  const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...(modifiers ? { modifiers } : {}) };
  // Without its text, Chrome sends no keypress: Enter then submits no form and letters type nothing.
  await cdp.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...(text ? { text } : {}), ...(commands ? { commands } : {}), ...base });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

export async function browserTypeFocused(cdp: Cdp, text: string): Promise<void> {
  await evaluate(
    cdp,
    `(() => {
      let el = document.activeElement;
      while (el?.contentDocument?.activeElement) el = el.contentDocument.activeElement;
      if (!el) return false;
      if ('select' in el && typeof el.select === 'function') { el.select(); return true; }
      if (el.isContentEditable) {
        const range = el.ownerDocument.createRange();
        range.selectNodeContents(el);
        const sel = el.ownerDocument.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return true;
      }
      return false;
    })()`,
  );
  await cdp.send('Input.insertText', { text });
}

const WAITED_FOR = new Set(['Document', 'Fetch', 'XHR', 'Script']);
// Older than this, a request is taken for a long poll or a stream.
const LONG_REQUEST_MS = 1500;
// Search boxes wait for a pause in typing before they ask for suggestions.
const SEARCH_PAUSE_MS = 300;
interface OpenRequest {
  readonly since: number;
  readonly frame?: string;
  readonly document?: string;
}
interface Requests {
  readonly open: Map<string, OpenRequest>;
  answeredAt: number;
}
const trackers = new WeakMap<Cdp, Promise<Requests>>();

/** The page's unanswered requests, by request id. */
function trackRequests(cdp: Cdp): Promise<Requests> {
  const known = trackers.get(cdp);
  if (known) return known;
  const track = async () => {
    const open = new Map<string, OpenRequest>();
    const requests: Requests = { open, answeredAt: 0 };
    if (!cdp.on) return requests;
    const ended = (e: { requestId: string }) => {
      if (open.delete(e.requestId)) requests.answeredAt = performance.now();
    };
    cdp.on('Network.requestWillBeSent', (e) => {
      if (WAITED_FOR.has(e.type)) open.set(e.requestId, { since: performance.now(), frame: e.frameId, document: e.loaderId });
    });
    cdp.on('Network.loadingFinished', ended);
    cdp.on('Network.loadingFailed', ended);
    // A new document answers for the old one: nothing the old page asked for can change the screen now.
    cdp.on('Network.responseReceived', (e) => {
      if (e.type !== 'Document') return;
      for (const [id, request] of open) if (request.frame === e.frameId && request.document !== e.loaderId) open.delete(id);
    });
    await cdp.send('Network.enable');
    return requests;
  };
  const tracker = track();
  trackers.set(cdp, tracker);
  return tracker;
}

export async function browserDevice(cdp: Cdp, opts: BrowserDeviceOptions = {}): Promise<Device> {
  await enableBrowser(cdp);
  let viewport = await viewportOf(cdp);
  const settleMs = opts.settleMs ?? 150;
  const adaptive = opts.adaptiveSettle ?? opts.settleMs === undefined;
  let lastSeen: string | undefined;
  const requests: Requests = adaptive ? await trackRequests(cdp) : { open: new Map(), answeredAt: 0 };
  const { open } = requests;
  const withIds = stableIds(cdp);
  let acted = false;
  /** When a search box was last typed into, if that was the last action. */
  let searchedAt: number | undefined;
  /** Requests already open before the first action since the last settle are not that action's. */
  const acting =
    <A extends unknown[], R>(action: (...args: A) => R) =>
    (...args: A): R => {
      if (!acted) open.clear();
      acted = true;
      searchedAt = undefined;
      return action(...args);
    };
  const busy = () => {
    const now = performance.now();
    if (searchedAt !== undefined && now - Math.max(searchedAt, requests.answeredAt) < SEARCH_PAUSE_MS) return true;
    return [...open.values()].some(({ since }) => now - since < LONG_REQUEST_MS);
  };
  const clickOn = acting((point: { x: number; y: number }) => browserClick(cdp, point));
  const readCandidates = async () => {
    viewport = await viewportOf(cdp);
    const cands = await withIds(await browserCandidates(cdp, viewport));
    lastSeen = candidateFingerprint(cands);
    return cands;
  };
  const settle = async () => {
    if (!adaptive) return wait(settleMs);
    await waitUntilSettled(readCandidates, { initialMs: 25, pollMs: 35, timeoutMs: 800, before: lastSeen, busy });
    acted = false;
  };
  return {
    stableIds: true,
    hiddenInLists: async () => {
      const { controls, more } = await hiddenInLists(cdp);
      return { controls: await withIds(controls, false), more };
    },
    reveal: async (c) => {
      await callOn(cdp, c.backendNodeId, "function(){ this.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); }").catch(
        () => undefined,
      );
      await wait(50);
    },
    viewport: () => viewport,
    screenshot: (clip) => browserScreenshot(cdp, clip, opts.jpegQuality),
    marked: (cands) => withOverlay(cdp, cands),
    drawings: async () => (await evaluate(cdp, DRAWINGS)) as Box[],
    gridShot: async (region, n = 4) => {
      const cells: Record<string, Box> = {};
      const cw = region.w / n;
      const ch = region.h / n;
      for (let r = 0; r < n; r++)
        for (let col = 0; col < n; col++) cells[`${String.fromCharCode(65 + r)}${col + 1}`] = { x: region.x + col * cw, y: region.y + r * ch, w: cw, h: ch };
      const img = await withOverlay(
        cdp,
        Object.entries(cells).map(([label, box]) => ({ ...box, label, inside: true })),
        region,
        Math.min(4, Math.max(1, 1000 / region.w)),
      );
      return { img, cells };
    },
    candidates: readCandidates,
    aim: (c) => browserAim(cdp, c),
    click: clickOn,
    drag: acting((from, to, dragOpts) => browserDrag(cdp, from, to, dragOpts)),
    holdDrag: acting((points, dragOpts) => browserHoldDrag(cdp, points, dragOpts)),
    typeInto: acting(async (c, text) => {
      await browserType(cdp, c, text);
      if (cdp.on && (c.role === 'searchbox' || c.role === 'combobox')) searchedAt = performance.now();
    }),
    typeFocused: acting((text) => browserTypeFocused(cdp, text)),
    pressKey: acting((key) => browserPressKey(cdp, key)),
    setValue: acting((c, value) => browserSetValue(cdp, c, value)),
    settle,
    state: (c) => browserState(cdp, c),
    setChecked: async (c, wanted) => {
      const word = (checked: unknown) => (checked === true ? 'checked' : checked === false ? 'unchecked' : 'in a state hand cannot read');
      const { checked: before } = await browserState(cdp, c);
      if (before === wanted) return { ok: true, detail: `already ${word(wanted)}` };
      const aim = await browserAim(cdp, c);
      if (aim && 'coveredBy' in aim) return { ok: false, detail: `covered by ${aim.coveredBy}` };
      await clickOn(aim?.point ?? center(c));
      await settle();
      const { checked: after } = await browserState(cdp, c);
      return { ok: after === wanted, detail: after === wanted ? `now ${word(wanted)}` : `clicked it, but it is ${word(after)}` };
    },
    show: opts.showCursor ? (target) => browserShow(cdp, target) : undefined,
    text: () => screenText(cdp),
  };
}
