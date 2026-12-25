// Plays L26 on the live site with one real mouse (trusted CDP input).
// Reads: the visible strips and HUD from the page, and storm positions from the canvas pixels. No game variables.
//   bun bench/maze/l26-player/play.ts                      watch it play; landings count toward the public career total
//   bun bench/maze/l26-player/play.ts --test --minutes 20  headless test game; career reporting is blocked
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { browserDevice } from '../../../src/devices/browser.ts';

const { values: opt } = parseArgs({
  options: {
    test: { type: 'boolean', default: false },
    minutes: { type: 'string', default: '30' },
    url: { type: 'string', default: 'https://maze.customer0.dev/l26' },
    out: { type: 'string' },
  },
});
const load = (file: string): Promise<any> => import(new URL(file, import.meta.url).href);
const [{ create }, { EYES }, { padsFor }] = await Promise.all([load('./plan.js'), load('./eyes.js'), load('./pads.js')]);

const browser = await chromium.launch({
  headless: opt.test,
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', ...(opt.test ? [] : ['--window-position=0,0', '--window-size=1280,800', '--kiosk'])],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
if (opt.test) await page.route('**/api/l26/career', (r) => r.fulfill({ json: { ok: true, total: 0 } }));
await page.goto(opt.url, { waitUntil: 'domcontentloaded' });
await page.evaluate(EYES);
await page.evaluate('window.__frames = 0; (function f() { window.__frames++; requestAnimationFrame(f); })()');
const dev = await browserDevice((await page.context().newCDPSession(page)) as any);

const read = () =>
  page.evaluate(() => {
    const r = document.querySelector('canvas')!.getBoundingClientRect();
    const text = (id: string) => document.getElementById(id)!.textContent!;
    const n = (id: string) => Number(text(id).replace(/,/g, ''));
    const at = (e: Element, k: string) => e.getAttribute(`data-${k}`)!;
    return {
      w: r.width,
      h: r.height,
      top: r.top,
      left: r.left,
      lvl: n('lvl'),
      landed: n('landed'),
      active: n('active'),
      lives: n('lives'),
      hostileCount: n('advCount'),
      career: text('totalCareer'),
      map: Number(document.querySelector('.maps .active')!.getAttribute('data-map')),
      dps: Number(text('power').match(/US ([\d.]+)/)![1]),
      hostiles: [...document.querySelectorAll('[data-adv]')].map((e) => ({
        id: at(e, 'adv'),
        x: +at(e, 'x'),
        y: +at(e, 'y'),
        hull: +e.textContent!.match(/HULL (\d+)/)![1]!,
      })),
      ships: [...document.querySelectorAll('[data-ship]')].map((e) => ({
        id: at(e, 'ship'),
        kind: at(e, 'kind'),
        x: +at(e, 'x'),
        y: +at(e, 'y'),
        alt: +at(e, 'alt'),
        pad: at(e, 'pad'),
        fuel: +at(e, 'fuel'),
        state: at(e, 'state').replace(/[[\]]/g, ''),
      })),
    };
  });

const button = (id: string, act: string) =>
  page.evaluate(
    ([i, k]) => {
      const b = document.querySelector(`button[data-id="${i}"][data-act="${k}"]`);
      if (!b) return null;
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    },
    [id, act],
  );

const started = performance.now();
const end = started + Number(opt.minutes) * 60_000;
const rounds: object[] = [];
let pilot = create();
let roundAt = started;
let framesAt = 0;
let storms: { nx: number; ny: number; r: number }[] = [];
let seenAt = -1e9;
let loggedAt = 0;
let shield = 8;
let hits = 0;
let peak = 0;
let clicks = 0;
let drags = 0;
let loops = 0;

async function closeRound(s: Awaited<ReturnType<typeof read>>) {
  const sec = (performance.now() - roundAt) / 1000;
  const frames = (await page.evaluate('window.__frames')) as number;
  const row = {
    landed: s.landed,
    lvl: s.lvl,
    sec: Math.round(sec),
    fps: Math.round((frames - framesAt) / sec),
    loopMs: Math.round((sec * 1000) / loops),
    clicks,
    drags,
    peak,
    hits,
    died: s.lives <= 0,
  };
  rounds.push(row);
  console.log('ROUND', JSON.stringify(row));
  pilot = create();
  roundAt = performance.now();
  framesAt = frames;
  storms = [];
  seenAt = -1e9;
  shield = 8;
  hits = peak = clicks = drags = loops = 0;
}

let last: Awaited<ReturnType<typeof read>> | undefined;
while (performance.now() < end) {
  loops++;
  if (performance.now() - seenAt > 250) {
    seenAt = performance.now();
    storms = ((await page.evaluate('__storms()')) as typeof storms).map(({ nx, ny, r }) => ({ nx, ny, r }));
  }
  const s = await read();
  last = s;
  peak = Math.max(peak, s.active);
  if (s.lives < shield) hits += shield - s.lives;
  shield = s.lives;
  if (performance.now() - loggedAt > 10_000) {
    loggedAt = performance.now();
    console.log(
      `${Math.round((loggedAt - roundAt) / 1000)}s landed=${s.landed} lvl=${s.lvl} map=${s.map + 1} active=${s.active} hostiles=${s.hostileCount} shield=${s.lives} career=${s.career}`,
    );
  }
  if (s.lives <= 0) {
    await closeRound(s);
    last = undefined;
    if (opt.test) break;
    await page.waitForTimeout(1500);
    await page.click('#restartBtn');
    await page.waitForTimeout(300);
    continue;
  }
  const rx = Math.min(s.w, s.h) * 0.44;
  const cx = s.w / 2;
  const cy = s.h * 0.54;
  const plane = (x: number, y: number, alt: number) => ({ nx: (x - cx) / rx, ny: (y + alt * 18 - cy) / (rx * 0.72) });
  const action = pilot.decide({
    t: performance.now() - roundAt,
    lvl: s.lvl,
    landed: s.landed,
    shield: s.lives,
    active: s.active,
    map: s.map,
    dps: s.dps,
    hostileCount: s.hostileCount,
    storms: storms.map((q) => ({ ...q })),
    pads: padsFor(s.map),
    ships: s.ships.map((p) => ({ id: p.id, kind: p.kind, alt: p.alt, pad: p.pad, fuel: p.fuel, state: p.state, ...plane(p.x, p.y, p.alt) })),
    hostiles: s.hostiles.map((p) => ({ id: p.id, hull: p.hull, ...plane(p.x, p.y, 1.5) })),
  });
  if (action?.type === 'press') {
    const at = await button(action.id, action.act);
    if (at) {
      await dev.click(at);
      clicks++;
    }
  } else if (action?.type === 'drag') {
    const p = s.ships.find((q) => q.id === action.id);
    if (p) {
      const at = ([nx, ny]: number[]) => ({ x: s.left + cx + nx! * rx, y: s.top + cy + ny! * rx * 0.72 - p.alt * 18 });
      const from = action.from ? at(action.from) : { x: s.left + p.x, y: s.top + p.y };
      await dev.holdDrag!([from, ...action.path.slice(0, 4).map(at)], { steps: 2, durationMs: 30 });
      drags++;
    }
  }
  await page.waitForTimeout(20);
}
if (last) await closeRound(last);
if (opt.out) await Bun.write(opt.out, `${JSON.stringify(rounds, null, 1)}\n`);
await browser.close();
