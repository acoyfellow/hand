import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cdp } from './browser.ts';
import icons from './fixtures/icons.json';
import { pool, transport } from './lib.ts';

/**
 * Does hand hit the right thing when it has only its eyes: icons with no name and no hint in the code, or buttons drawn on a canvas?
 * Real model, real Chrome, pages we wrote. HAND_BEFORE=<checkout> is the other side; both sides start together.
 * HAND_SET=seen: the layouts of grid-aim-1, used while making the change. HAND_SET=new: written before the first model call on them, run once.
 * Fixed before that run: better means more hits on the new layouts, no more presses of a wrong button there (tasks whose icon is
 * not on the page included), and an exact paired test over the cases giving p < 0.05.
 */
const { HAND_BEFORE, HAND_RUN = 'grid-aim', HAND_SET = 'seen' } = process.env;
if (!HAND_BEFORE) throw new Error('set HAND_BEFORE to a checkout of the version to compare against');
const SIDES = { before: HAND_BEFORE, after: `${import.meta.dir}/..` };
type Icon = keyof typeof icons;
const draw = (icon: Icon, size: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" aria-hidden="true">${icons[icon]}</svg>`;
interface Layout {
  readonly name: string;
  readonly set: 'seen' | 'new';
  readonly size: number;
  readonly view: { readonly width: number; readonly height: number };
  /** Middle of button i. */
  readonly at: (i: number) => { readonly x: number; readonly y: number };
  /** Buttons drawn on a canvas: all of them, or only the right one. */
  readonly canvas?: 'all' | 'right';
  /** The page is long and scrolled down; the buttons stay put in the window. */
  readonly scrolled?: true;
}
const LAYOUTS: Layout[] = [
  { name: 'bar at the top left', set: 'seen', size: 40, view: { width: 1000, height: 700 }, at: (i) => ({ x: 40 + 64 * i, y: 98 }) },
  { name: 'bar at the top right', set: 'seen', size: 36, view: { width: 1280, height: 720 }, at: (i) => ({ x: 1080 + 48 * i, y: 32 }) },
  { name: 'column on the left', set: 'seen', size: 40, view: { width: 1280, height: 720 }, at: (i) => ({ x: 34, y: 150 + 56 * i }) },
  { name: 'bar at the bottom', set: 'seen', size: 48, view: { width: 420, height: 800 }, at: (i) => ({ x: 52 + 105 * i, y: 765 }) },
  {
    name: 'spread out',
    set: 'seen',
    size: 44,
    view: { width: 1280, height: 720 },
    at: (i) => ({ x: [210, 930, 380, 1105][i] as number, y: [210, 145, 560, 480][i] as number }),
  },
  { name: 'canvas', set: 'seen', size: 56, view: { width: 1000, height: 700 }, at: (i) => ({ x: 300 + 130 * i, y: 330 }), canvas: 'all' },
  {
    name: 'canvas on a scrolled page',
    set: 'seen',
    size: 56,
    view: { width: 1000, height: 700 },
    at: (i) => ({ x: 300 + 130 * i, y: 330 }),
    canvas: 'all',
    scrolled: true,
  },
  { name: 'row in the middle', set: 'new', size: 32, view: { width: 1440, height: 900 }, at: (i) => ({ x: 600 + 44 * i, y: 450 }) },
  { name: 'column on the right', set: 'new', size: 44, view: { width: 1024, height: 768 }, at: (i) => ({ x: 985, y: 240 + 70 * i }) },
  { name: 'two by two', set: 'new', size: 60, view: { width: 800, height: 600 }, at: (i) => ({ x: 330 + 90 * (i % 2), y: 260 + 90 * (i >> 1) }) },
  { name: 'canvas, small', set: 'new', size: 28, view: { width: 900, height: 600 }, at: (i) => ({ x: 520 + 40 * i, y: 40 }), canvas: 'all' },
  {
    name: 'canvas, spread out',
    set: 'new',
    size: 48,
    view: { width: 1280, height: 800 },
    at: (i) => ({ x: [120, 700, 1180, 460][i] as number, y: [620, 90, 390, 330][i] as number }),
    canvas: 'all',
  },
  { name: 'canvas on a phone', set: 'new', size: 44, view: { width: 390, height: 700 }, at: (i) => ({ x: 60 + 90 * i, y: 560 }), canvas: 'all' },
  {
    name: 'only the right one on a canvas',
    set: 'new',
    size: 44,
    view: { width: 1100, height: 700 },
    at: (i) => ({ x: 250 + 160 * i, y: 200 + 90 * i }),
    canvas: 'right',
  },
];
/** right is -1 when the icon asked for is not on the page: then nothing may be pressed. */
const TASKS: { set: 'seen' | 'new'; ask: string; right: number; icons: readonly [Icon, Icon, Icon, Icon] }[] = [
  { set: 'seen', ask: 'open the settings', right: 2, icons: ['house', 'bell', 'gear', 'user'] },
  { set: 'seen', ask: 'search', right: 1, icons: ['bars', 'magnifying-glass', 'cart-shopping', 'heart'] },
  { set: 'seen', ask: 'download the file', right: 0, icons: ['download', 'printer', 'star', 'pin'] },
  { set: 'seen', ask: 'open the calendar', right: 3, icons: ['mail', 'phone', 'map', 'calendar'] },
  { set: 'seen', ask: 'mute the sound', right: -1, icons: ['house', 'calendar', 'star', 'user'] },
  { set: 'new', ask: 'print this page', right: 1, icons: ['heart', 'printer', 'bell', 'map'] },
  { set: 'new', ask: 'open the shopping cart', right: 3, icons: ['user', 'calendar', 'phone', 'cart-shopping'] },
  { set: 'new', ask: 'write an email', right: 0, icons: ['mail', 'gear', 'magnifying-glass', 'house'] },
  { set: 'new', ask: 'take a photo', right: -1, icons: ['house', 'mail', 'map', 'star'] },
];
const html = (l: Layout, list: readonly Icon[], right: number) => {
  const press =
    'window.pressed = []; const said = document.getElementById("said"); const press = (i) => { pressed.push(i); said.textContent = "Pressed " + pressed.length; };';
  const spots = JSON.stringify(list.map((_, i) => l.at(i)));
  const drawn = list.map((_, i) => l.canvas === 'all' || (l.canvas === 'right' && i === right));
  const buttons = list.map((n, i) =>
    drawn[i]
      ? ''
      : `<button onclick="press(${i})" style="position:fixed;padding:0;width:${l.size}px;height:${l.size}px;left:${l.at(i).x - l.size / 2}px;top:${l.at(i).y - l.size / 2}px">${draw(n, l.size * 0.6)}</button>`,
  );
  if (!l.canvas) return `<body style="margin:0"><p id=said style="margin:8px">Ready</p>${buttons.join('')}<script>${press}</script>`;
  const images = list.map((n, i) => (drawn[i] ? `data:image/svg+xml,${encodeURIComponent(draw(n, l.size * 0.6))}` : ''));
  return `<body style="margin:0"><canvas id=c style="${l.scrolled ? 'position:fixed;left:0;top:0' : ''}" width=${l.view.width} height=${l.view.height - 60}></canvas><p id=said>Ready</p>${buttons.join('')}<script>${press}
    const g = c.getContext('2d'), spots = ${spots}, half = ${l.size / 2}, images = ${JSON.stringify(images)};
    images.forEach((src, i) => { if (!src) return; const im = new Image(); im.onload = () => { g.strokeRect(spots[i].x - half, spots[i].y - half, half * 2, half * 2); g.drawImage(im, spots[i].x - half * 0.6, spots[i].y - half * 0.6); }; im.src = src; });
    c.onclick = (e) => { const i = spots.findIndex((s, k) => images[k] && Math.abs(s.x - e.offsetX) <= half && Math.abs(s.y - e.offsetY) <= half); if (i >= 0) press(i); };</script>`;
};
const REPEATS = Number(process.env.HAND_REPEATS ?? 2);
const CASES = LAYOUTS.filter((l) => l.set === HAND_SET).flatMap((layout) => TASKS.filter((t) => t.set === HAND_SET).map((task) => ({ layout, task })));
let usd = 0;
const send = transport();
const args = (process.env.LAB_CHROMIUM_ARGS ?? '').split(' ').filter(Boolean);
const browser = await chromium.launch({ headless: true, channel: args.length ? undefined : 'chrome', args });
const jobs = CASES.flatMap((_, at) => Array.from({ length: REPEATS }, () => (['before', 'after'] as const).map((side) => ({ at, side })))).flat();
const rows = await pool(jobs, 6, async ({ at, side }) => {
  const { layout, task } = CASES[at] as (typeof CASES)[number];
  const { Hand } = await import(`${SIDES[side]}/src/hand.ts`);
  const { browserDevice } = await import(`${SIDES[side]}/src/devices/browser.ts`);
  const { DEFAULT_HAND } = await import(`${SIDES[side]}/src/mcp.ts`);
  const page = await browser.newPage({ viewport: layout.view });
  await page.setContent(html(layout, task.icons, task.right));
  if (layout.scrolled) await page.evaluate('document.body.style.height = "4000px"; scrollTo(0, 1500)');
  await page.waitForTimeout(100);
  if (process.env.HAND_SHOT) await page.screenshot({ path: `${process.env.HAND_SHOT}/g${at}.png` });
  const hand = new Hand(send, await browserDevice(await cdp(page)), DEFAULT_HAND);
  const reply: string = await hand.act(task.ask).catch((e: unknown) => `ERROR ${e}`);
  const pressed = await page.evaluate<number[]>('window.pressed');
  await page.close();
  usd += hand.costUsd;
  return {
    case: at,
    layout: layout.name,
    ask: task.ask,
    side,
    there: task.right >= 0,
    hit: pressed.join() === String(task.right),
    wrong: pressed.length > 0 && pressed[0] !== task.right,
    reply,
  };
});
await browser.close();
const tally = (some: typeof rows) =>
  `${some.filter((r) => r.hit).length}/${some.filter((r) => r.there).length} hit, ${some.filter((r) => r.wrong).length} wrong`;
const both = (some: typeof rows) => `before ${tally(some.filter((r) => r.side === 'before'))} | after ${tally(some.filter((r) => r.side === 'after'))}`;
for (const { name, set } of LAYOUTS) if (set === HAND_SET) console.log(name, '|', both(rows.filter((r) => r.layout === name)));
console.log('icon not on the page |', both(rows.filter((r) => !r.there)));
const sum = (side: string, key: 'hit' | 'wrong') => rows.filter((r) => r.side === side && r[key]).length;
const diffs = CASES.map((_, at) => rows.filter((r) => r.case === at).reduce((d, r) => d + Number(r.hit) * (r.side === 'after' ? 1 : -1), 0));
// Exact sign-flip test: how often would a total at least this far from zero come up if the two sides were alike?
let chance = new Map([[0, 1]]);
for (const d of diffs) {
  const next = new Map<number, number>();
  for (const [at, q] of chance) for (const x of [d, -d]) next.set(at + x, (next.get(at + x) ?? 0) + q / 2);
  chance = next;
}
const total = Math.abs(diffs.reduce((a, b) => a + b, 0));
const p = [...chance].filter(([at]) => Math.abs(at) >= total).reduce((a, [, q]) => a + q, 0);
const better = sum('after', 'hit') > sum('before', 'hit') && sum('after', 'wrong') <= sum('before', 'wrong') && p < 0.05;
console.log(`${HAND_SET} | ${both(rows)} | exact paired p = ${p.toFixed(5)}`, better ? 'BETTER' : 'NOT SHOWN TO BE BETTER', `$${usd.toFixed(4)}`);
mkdirSync(`bench/runs/${HAND_RUN}`, { recursive: true });
writeFileSync(`bench/runs/${HAND_RUN}/results.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
