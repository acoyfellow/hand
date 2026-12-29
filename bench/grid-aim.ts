import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cdp } from './browser.ts';
import icons from './fixtures/icons.json';
import { pool, transport } from './lib.ts';

/**
 * Does hand hit the right thing when it has only its eyes: icons with no name and no hint in the code, or buttons drawn on a canvas?
 * Real model, real Chrome, pages we wrote. HAND_BEFORE=<checkout> is the other side; both sides start together.
 * Layouts named "new" were not looked at while the change was made. Fixed before the first run: better means more hits on the new layouts,
 * no more presses of a wrong button there, and an exact paired test over their cases giving p < 0.05.
 */
const { HAND_BEFORE, HAND_RUN = 'grid-aim' } = process.env;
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
  readonly canvas?: true;
}
const LAYOUTS: Layout[] = [
  { name: 'bar at the top left', set: 'seen', size: 40, view: { width: 1000, height: 700 }, at: (i) => ({ x: 40 + 64 * i, y: 98 }) },
  { name: 'bar at the top right', set: 'new', size: 36, view: { width: 1280, height: 720 }, at: (i) => ({ x: 1080 + 48 * i, y: 32 }) },
  { name: 'column on the left', set: 'new', size: 40, view: { width: 1280, height: 720 }, at: (i) => ({ x: 34, y: 150 + 56 * i }) },
  { name: 'bar at the bottom', set: 'new', size: 48, view: { width: 420, height: 800 }, at: (i) => ({ x: 52 + 105 * i, y: 765 }) },
  {
    name: 'spread out',
    set: 'new',
    size: 44,
    view: { width: 1280, height: 720 },
    at: (i) => ({ x: [210, 930, 380, 1105][i] as number, y: [210, 145, 560, 480][i] as number }),
  },
  { name: 'canvas', set: 'new', size: 56, view: { width: 1000, height: 700 }, at: (i) => ({ x: 300 + 130 * i, y: 330 }), canvas: true },
];
const TASKS: { ask: string; right: number; icons: readonly [Icon, Icon, Icon, Icon] }[] = [
  { ask: 'open the settings', right: 2, icons: ['house', 'bell', 'gear', 'user'] },
  { ask: 'search', right: 1, icons: ['bars', 'magnifying-glass', 'cart-shopping', 'heart'] },
  { ask: 'download the file', right: 0, icons: ['download', 'printer', 'star', 'pin'] },
  { ask: 'open the calendar', right: 3, icons: ['mail', 'phone', 'map', 'calendar'] },
];
const html = (l: Layout, list: readonly Icon[]) => {
  const press =
    'window.pressed = []; const said = document.getElementById("said"); const press = (i) => { pressed.push(i); said.textContent = "Pressed " + pressed.length; };';
  const spots = JSON.stringify(list.map((_, i) => l.at(i)));
  if (!l.canvas)
    return `<body style="margin:0"><p id=said style="margin:8px">Ready</p>${list.map((n, i) => `<button onclick="press(${i})" style="position:fixed;padding:0;width:${l.size}px;height:${l.size}px;left:${l.at(i).x - l.size / 2}px;top:${l.at(i).y - l.size / 2}px">${draw(n, l.size * 0.6)}</button>`).join('')}<script>${press}</script>`;
  return `<body style="margin:0"><canvas id=c width=${l.view.width} height=${l.view.height - 60}></canvas><p id=said>Ready</p><script>${press}
    const g = c.getContext('2d'), spots = ${spots}, half = ${l.size / 2};
    ${JSON.stringify(list.map((n) => `data:image/svg+xml,${encodeURIComponent(draw(n, l.size * 0.6))}`))}.forEach((src, i) => { const im = new Image(); im.onload = () => { g.strokeRect(spots[i].x - half, spots[i].y - half, half * 2, half * 2); g.drawImage(im, spots[i].x - half * 0.6, spots[i].y - half * 0.6); }; im.src = src; });
    c.onclick = (e) => { const i = spots.findIndex((s) => Math.abs(s.x - e.offsetX) <= half && Math.abs(s.y - e.offsetY) <= half); if (i >= 0) press(i); };</script>`;
};
const REPEATS = Number(process.env.HAND_REPEATS ?? 2);
const CASES = LAYOUTS.flatMap((layout) => TASKS.map((task) => ({ layout, task })));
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
  await page.setContent(html(layout, task.icons));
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
    set: layout.set,
    ask: task.ask,
    side,
    hit: pressed.join() === String(task.right),
    wrong: pressed.length > 0 && pressed[0] !== task.right,
    reply,
  };
});
await browser.close();
const tally = (keep: (r: (typeof rows)[number]) => boolean) => {
  const some = rows.filter(keep);
  return `${some.filter((r) => r.hit).length}/${some.length} hit, ${some.filter((r) => r.wrong).length} wrong`;
};
for (const { name, set } of LAYOUTS)
  console.log(
    set,
    name,
    '| before',
    tally((r) => r.layout === name && r.side === 'before'),
    '| after',
    tally((r) => r.layout === name && r.side === 'after'),
  );
const fresh = rows.filter((r) => r.set === 'new');
const sum = (side: string, key: 'hit' | 'wrong') => fresh.filter((r) => r.side === side && r[key]).length;
const diffs = [...new Set(fresh.map((r) => r.case))].map((at) =>
  fresh.filter((r) => r.case === at).reduce((d, r) => d + Number(r.hit) * (r.side === 'after' ? 1 : -1), 0),
);
const total = Math.abs(diffs.reduce((a, b) => a + b, 0));
let extreme = 0;
for (let signs = 0; signs < 2 ** diffs.length; signs++) if (Math.abs(diffs.reduce((d, x, i) => d + (signs & (1 << i) ? x : -x), 0)) >= total) extreme++;
const p = extreme / 2 ** diffs.length;
const better = sum('after', 'hit') > sum('before', 'hit') && sum('after', 'wrong') <= sum('before', 'wrong') && p < 0.05;
console.log(
  'new layouts | before',
  tally((r) => r.set === 'new' && r.side === 'before'),
  '| after',
  tally((r) => r.set === 'new' && r.side === 'after'),
  `| exact paired p = ${p.toFixed(5)}`,
  better ? 'BETTER' : 'NOT SHOWN TO BE BETTER',
  `$${usd.toFixed(4)}`,
);
mkdirSync(`bench/runs/${HAND_RUN}`, { recursive: true });
writeFileSync(`bench/runs/${HAND_RUN}/results.jsonl`, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
