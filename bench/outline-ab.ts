import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates as after, type Cdp, enableBrowser } from '../src/devices/browser.ts';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the absolute path of the browser.ts to compare against');
const { browserCandidates: before } = (await import(base)) as { browserCandidates: typeof after };
const out = process.env.HAND_OUT ?? 'bench/runs/outline-ab';
const N = Number(process.env.HAND_REPEATS ?? 40);
const viewport = { width: 1280, height: 720 };
const urls = process.env.HAND_SITES?.split(',') ?? [
  'https://maze.customer0.dev/l21',
  'https://maze.customer0.dev/l24',
  'https://hand.coey.dev/',
  'https://hand.coey.dev/lab/',
  'https://hand.coey.dev/maze/',
  'https://github.com/microsoft/playwright-mcp',
  'https://developer.mozilla.org/en-US/docs/Web/HTML',
];
const stats = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const at = (q: number) => Number((s[Math.min(s.length - 1, Math.floor(s.length * q))] as number).toFixed(2));
  return { median: at(0.5), p95: at(0.95), mean: Number((s.reduce((a, b) => a + b, 0) / s.length).toFixed(2)) };
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const rows = [];
for (const url of urls) {
  for (const scroll of (process.env.HAND_SCROLLS ?? '0,1500').split(',').map(Number)) {
    const page = await (await browser.newContext({ viewport })).newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await page.evaluate((y) => scrollTo(0, y), scroll);
    if (scroll && (await page.evaluate(() => scrollY)) === 0) {
      await page.close();
      continue;
    }
    await page.waitForTimeout(500);
    const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
    await enableBrowser(cdp);
    await before(cdp, viewport);
    await after(cdp, viewport);
    const times = { before: [] as number[], after: [] as number[] };
    let same = 0;
    let controlSame = 0;
    let controls = 0;
    for (let i = 0; i < N; i++) {
      const seen: Record<string, string> = {};
      for (const arm of i % 2 ? (['after', 'before'] as const) : (['before', 'after'] as const)) {
        const start = performance.now();
        const found = await (arm === 'before' ? before : after)(cdp, viewport);
        times[arm].push(performance.now() - start);
        seen[arm] = JSON.stringify(found);
        controls = found.length;
      }
      if (seen.before === seen.after) same++;
      const first = JSON.stringify(await before(cdp, viewport));
      if (first === JSON.stringify(await before(cdp, viewport))) controlSame++;
    }
    const row = {
      url,
      scroll,
      controls,
      identical: `${same}/${N}`,
      controlIdentical: `${controlSame}/${N}`,
      before: stats(times.before),
      after: stats(times.after),
    };
    rows.push(row);
    console.log(JSON.stringify(row));
    await page.close();
  }
}
const chrome = browser.version();
await browser.close();
const body = { generatedAt: new Date().toISOString(), chrome, repeats: N, viewport, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
