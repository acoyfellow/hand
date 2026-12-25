import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Cdp, browserCandidates as Read } from '../src/devices/browser.ts';

const modules = { before: process.env.HAND_BASE_MODULE, after: process.env.HAND_NEW_MODULE ?? '../src/devices/browser.ts' };
if (!modules.before) throw new Error('set HAND_BASE_MODULE to the absolute path of the browser.ts to compare against');
const out = process.env.HAND_OUT ?? 'bench/runs/rebuild-ab';
const N = Number(process.env.HAND_REPEATS ?? 1500);
const viewport = { width: 1280, height: 720 };
const arms = {
  before: ((await import(modules.before)) as { browserCandidates: typeof Read }).browserCandidates,
  after: ((await import(modules.after)) as { browserCandidates: typeof Read }).browserCandidates,
};
type Arm = keyof typeof arms;
// 'dates': six date inputs. Every 40 ms the page either replaces them all or makes Chrome redraw the fields inside them.
const DATES = `<div id=box></div><script>
  const fill = () => { box.innerHTML = Array.from({ length: 6 }, (_, i) => '<label>Day ' + i + ' <input type=date></label><br>').join(''); };
  fill();
  let turn = 0;
  setInterval(() => { if (turn++ % 2) fill(); else for (const el of document.querySelectorAll('input')) { el.type = 'text'; el.type = 'date'; } }, 40);
</script>`;
const dates = process.env.HAND_REBUILD_PAGE === 'dates';
const DATE_PARTS = 24;
const at = (v: number[], q: number) => Number(([...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] as number).toFixed(2));
const COUNT_VISIBLE_BUTTONS = `[...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width >= 2 && r.height >= 2 && r.bottom >= 0 && r.top <= innerHeight; }).length`;

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const tally = {
  before: { reads: 0, short: 0, ms: [] as number[], shortCounts: [] as number[] },
  after: { reads: 0, short: 0, ms: [] as number[], shortCounts: [] as number[] },
};
const ROUNDS = 6;
for (let round = 0; round < ROUNDS; round++)
  for (const arm of (round % 2 ? ['after', 'before'] : ['before', 'after']) as Arm[]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await (dates ? page.setContent(DATES) : page.goto('https://maze.customer0.dev/l21', { waitUntil: 'load' }));
    await page.waitForTimeout(1200);
    const cdp = (await context.newCDPSession(page)) as unknown as Cdp;
    await cdp.send('DOM.enable');
    await cdp.send('Accessibility.enable');
    for (let i = 0; i < N / ROUNDS; i++) {
      const expected = dates ? DATE_PARTS : ((await page.evaluate(COUNT_VISIBLE_BUTTONS)) as number);
      const start = performance.now();
      const controls = await arms[arm](cdp, viewport);
      const ms = performance.now() - start;
      const buttons = controls.filter((c) => c.role === 'button' || (dates && c.role === 'spinbutton')).length;
      const t = tally[arm];
      t.reads++;
      t.ms.push(ms);
      if (buttons < expected) {
        t.short++;
        t.shortCounts.push(buttons);
      }
    }
    await context.close();
  }
await browser.close();
const rows = (Object.keys(tally) as Arm[]).map((arm) => {
  const t = tally[arm];
  return { arm, reads: t.reads, incomplete: t.short, buttonsInIncomplete: t.shortCounts, medianMs: at(t.ms, 0.5), p99Ms: at(t.ms, 0.99), maxMs: at(t.ms, 1) };
});
for (const row of rows) console.log(JSON.stringify(row));
const body = { generatedAt: new Date().toISOString(), page: dates ? 'six date inputs, rebuilt every 40 ms' : 'https://maze.customer0.dev/l21', rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
