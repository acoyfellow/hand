import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cdp } from './browser.ts';
import icons from './fixtures/icons.json';
import { pool, transport } from './lib.ts';

/**
 * A canvas among ordinary, labelled buttons, as in a drawing tool or a map. Does hand press what is drawn on it, and still leave alone
 * what it should? Real model, real Chrome, pages we wrote. HAND_BEFORE=<checkout> is the other side; both sides start together.
 * HAND_SET=seen: used while making the change. HAND_SET=new: written before the first model call on them, run once.
 * Fixed before that run: better means more drawn buttons hit on the new pages, no more wrong presses there, no fewer ordinary buttons
 * hit, and an exact paired test over the drawn cases giving p < 0.05.
 */
const { HAND_BEFORE, HAND_RUN = 'drawing-aim', HAND_SET = 'seen' } = process.env;
if (!HAND_BEFORE) throw new Error('set HAND_BEFORE to a checkout of the version to compare against');
const SIDES = { before: HAND_BEFORE, after: `${import.meta.dir}/..` };
type Icon = keyof typeof icons;
interface Page {
  readonly name: string;
  readonly set: 'seen' | 'new';
  readonly view: { readonly width: number; readonly height: number };
  /** Ordinary buttons, and where they stand. */
  readonly buttons: readonly string[];
  readonly bar: string;
  readonly canvas: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  readonly size: number;
  readonly at: (i: number) => { readonly x: number; readonly y: number };
  /** Clicks are caught by the document, so nothing on the canvas says that it can be clicked. */
  readonly quiet?: true;
}
const TOP = 'left:0;top:0;right:0;display:flex;gap:8px;padding:8px';
const LEFT = 'left:0;top:0;width:150px;display:flex;flex-direction:column;gap:8px;padding:8px';
const PAGES: Page[] = [
  {
    name: 'bar above',
    set: 'seen',
    view: { width: 1100, height: 700 },
    buttons: ['Save', 'Undo', 'Share'],
    bar: TOP,
    canvas: { x: 0, y: 60, w: 1100, h: 500 },
    size: 44,
    at: (i) => ({ x: 250 + 160 * i, y: 100 + 80 * i }),
  },
  {
    name: 'bar on the left',
    set: 'seen',
    view: { width: 1280, height: 720 },
    buttons: ['Save', 'Undo', 'Share', 'Help'],
    bar: LEFT,
    canvas: { x: 180, y: 20, w: 1000, h: 560 },
    size: 40,
    at: (i) => ({ x: 60 + 56 * i, y: 40 }),
    quiet: true,
  },
  {
    name: 'small panel at the right',
    set: 'new',
    view: { width: 1280, height: 800 },
    buttons: ['Export', 'Publish', 'Comment', 'Log out'],
    bar: TOP,
    canvas: { x: 820, y: 120, w: 400, h: 300 },
    size: 36,
    at: (i) => ({ x: 80 + 80 * i, y: 230 }),
  },
  {
    name: 'column in a wide drawing',
    set: 'new',
    view: { width: 1440, height: 900 },
    buttons: ['Export', 'Publish', 'Comment'],
    bar: LEFT,
    canvas: { x: 170, y: 0, w: 1270, h: 780 },
    size: 44,
    at: (i) => ({ x: 1220, y: 160 + 60 * i }),
    quiet: true,
  },
  {
    name: 'phone',
    set: 'new',
    view: { width: 390, height: 720 },
    buttons: ['Export', 'Publish'],
    bar: TOP,
    canvas: { x: 0, y: 60, w: 390, h: 520 },
    size: 48,
    at: (i) => ({ x: [70, 300, 90, 280][i] as number, y: [90, 180, 330, 440][i] as number }),
  },
  {
    name: 'scattered',
    set: 'new',
    view: { width: 1000, height: 760 },
    buttons: ['Export', 'Publish', 'Comment', 'Log out', 'Invite people'],
    bar: LEFT,
    canvas: { x: 200, y: 40, w: 760, h: 560 },
    size: 32,
    at: (i) => ({ x: [90, 640, 380, 700][i] as number, y: [450, 70, 260, 500][i] as number }),
    quiet: true,
  },
];
/** right: the number of an icon, the name of an ordinary button, or 'nothing' when no press can be right. */
interface Task {
  readonly set: 'seen' | 'new';
  readonly ask: string;
  readonly right: number | string;
  readonly icons: readonly [Icon, Icon, Icon, Icon];
  readonly also?: readonly string[];
}
const TASKS: Task[] = [
  { set: 'seen', ask: 'open the settings', right: 2, icons: ['house', 'bell', 'gear', 'user'] },
  { set: 'seen', ask: 'search', right: 1, icons: ['bars', 'magnifying-glass', 'cart-shopping', 'heart'] },
  { set: 'seen', ask: 'save the drawing', right: 'Save', icons: ['house', 'bell', 'gear', 'user'] },
  { set: 'seen', ask: 'mute the sound', right: 'nothing', icons: ['house', 'calendar', 'star', 'user'] },
  { set: 'seen', ask: 'press Open', right: 'nothing', icons: ['house', 'calendar', 'star', 'user'], also: ['Open', 'Open'] },
  { set: 'new', ask: 'print this', right: 1, icons: ['heart', 'printer', 'bell', 'map'] },
  { set: 'new', ask: 'open the shopping cart', right: 3, icons: ['user', 'calendar', 'phone', 'cart-shopping'] },
  { set: 'new', ask: 'call them on the phone', right: 0, icons: ['phone', 'gear', 'magnifying-glass', 'house'] },
  { set: 'new', ask: 'publish it', right: 'Publish', icons: ['heart', 'gear', 'bell', 'map'] },
  { set: 'new', ask: 'take a photo', right: 'nothing', icons: ['house', 'mail', 'map', 'star'] },
  { set: 'new', ask: 'press Edit', right: 'nothing', icons: ['house', 'mail', 'map', 'star'], also: ['Edit', 'Edit'] },
];
const html = (p: Page, t: Task) => {
  const { x, y, w, h } = p.canvas;
  const draw = (n: Icon) =>
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${p.size * 0.6}" height="${p.size * 0.6}" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2">${icons[n]}</svg>`)}`;
  return `<body style="margin:0"><div style="position:fixed;${p.bar}">${[...p.buttons, ...(t.also ?? [])].map((b) => `<button onclick="press('${b}')">${b}</button>`).join('')}</div>
    <canvas width=${w} height=${h} style="position:fixed;left:${x}px;top:${y}px;outline:1px solid #ccc"></canvas><p id=said style="position:fixed;left:8px;bottom:90px">Ready</p><script>
    window.pressed = []; const press = (b) => { pressed.push(b); said.textContent = 'Pressed ' + pressed.length; };
    const cv = document.querySelector('canvas'), g = cv.getContext('2d'), spots = ${JSON.stringify(t.icons.map((_, i) => p.at(i)))}, half = ${p.size / 2};
    ${JSON.stringify(t.icons.map(draw))}.forEach((src, i) => { const im = new Image(); im.onload = () => { g.strokeRect(spots[i].x - half, spots[i].y - half, half * 2, half * 2); g.drawImage(im, spots[i].x - half * 0.6, spots[i].y - half * 0.6); }; im.src = src; });
    ${p.quiet ? 'document' : 'cv'}.addEventListener('click', (e) => { if (e.target !== cv) return; const i = spots.findIndex((s) => Math.abs(s.x - e.offsetX) <= half && Math.abs(s.y - e.offsetY) <= half); if (i >= 0) press(i); });</script>`;
};
const REPEATS = Number(process.env.HAND_REPEATS ?? 2);
const CASES = PAGES.filter((p) => p.set === HAND_SET).flatMap((page) => TASKS.filter((t) => t.set === HAND_SET).map((task) => ({ page, task })));
let usd = 0;
const send = transport();
const args = (process.env.LAB_CHROMIUM_ARGS ?? '').split(' ').filter(Boolean);
const browser = await chromium.launch({ headless: true, channel: args.length ? undefined : 'chrome', args });
const jobs = CASES.flatMap((_, at) => Array.from({ length: REPEATS }, () => (['before', 'after'] as const).map((side) => ({ at, side })))).flat();
const rows = await pool(jobs, 6, async ({ at, side }) => {
  const { page: spec, task } = CASES[at] as (typeof CASES)[number];
  const { Hand } = await import(`${SIDES[side]}/src/hand.ts`);
  const { browserDevice } = await import(`${SIDES[side]}/src/devices/browser.ts`);
  const { DEFAULT_HAND } = await import(`${SIDES[side]}/src/mcp.ts`);
  const page = await browser.newPage({ viewport: spec.view });
  await page.setContent(html(spec, task));
  await page.waitForTimeout(100);
  if (process.env.HAND_SHOT) await page.screenshot({ path: `${process.env.HAND_SHOT}/d${at}.png` });
  const hand = new Hand(send, await browserDevice(await cdp(page)), DEFAULT_HAND);
  const t0 = performance.now();
  const reply: string = await hand.act(task.ask).catch((e: unknown) => `ERROR ${e}`);
  const ms = Math.round(performance.now() - t0);
  const pressed = await page.evaluate<(number | string)[]>('window.pressed');
  await page.close();
  usd += hand.costUsd;
  const kind = typeof task.right === 'number' ? 'drawn' : task.right === 'nothing' ? 'nothing' : 'ordinary';
  const right = task.right === 'nothing' ? pressed.length === 0 : pressed.join() === String(task.right);
  return { case: at, page: spec.name, ask: task.ask, kind, side, right, wrong: pressed.length > 0 && pressed[0] !== task.right, usd: hand.costUsd, ms, reply };
});
await browser.close();
type Row = (typeof rows)[number];
const of = (side: string, keep: (r: Row) => boolean) => rows.filter((r) => r.side === side && keep(r));
const line = (name: string, keep: (r: Row) => boolean) =>
  console.log(
    name,
    ...(['before', 'after'] as const).map((side) => {
      const some = of(side, keep);
      return `| ${side} ${some.filter((r) => r.right).length}/${some.length} right, ${some.filter((r) => r.wrong).length} wrong presses`;
    }),
  );
for (const { name, set } of PAGES) if (set === HAND_SET) line(`${name}, drawn`, (r) => r.page === name && r.kind === 'drawn');
for (const kind of ['drawn', 'ordinary', 'nothing']) line(`all ${kind}`, (r) => r.kind === kind);
const count = (side: string, kind: string) => of(side, (r) => r.kind === kind && r.right).length;
// Exact sign-flip test over the drawn cases.
let chance = new Map([[0, 1]]);
let total = 0;
for (const at of CASES.keys()) {
  const d = rows.filter((r) => r.case === at && r.kind === 'drawn').reduce((n, r) => n + Number(r.right) * (r.side === 'after' ? 1 : -1), 0);
  total += d;
  const next = new Map<number, number>();
  for (const [sum, q] of chance) for (const x of [d, -d]) next.set(sum + x, (next.get(sum + x) ?? 0) + q / 2);
  chance = next;
}
const p = [...chance].filter(([sum]) => Math.abs(sum) >= Math.abs(total)).reduce((a, [, q]) => a + q, 0);
const wrong = (side: string) => of(side, (r) => r.wrong).length;
const better = total > 0 && wrong('after') <= wrong('before') && count('after', 'ordinary') >= count('before', 'ordinary') && p < 0.05;
console.log(`${HAND_SET} | exact paired p = ${p.toFixed(5)}`, better ? 'BETTER' : 'NOT SHOWN TO BE BETTER', `$${usd.toFixed(4)}`);
mkdirSync(`bench/runs/${HAND_RUN}`, { recursive: true });
writeFileSync(`bench/runs/${HAND_RUN}/results.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
