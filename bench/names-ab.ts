import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates as after, type Cdp, enableBrowser } from '../src/devices/browser.ts';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the absolute path of the browser.ts to compare against');
const { browserCandidates: before } = (await import(base)) as { browserCandidates: typeof after };
const out = process.env.HAND_OUT ?? 'bench/runs/names-ab';
const N = Number(process.env.HAND_REPEATS ?? 20);
const viewport = { width: 1280, height: 720 };
const urls = [
  ...['l02', 'l03', 'l04', 'l05', 'l06', 'l09', 'l12', 'l13', 'l14', 'l16', 'l17', 'l23', 'l24'].map((level) => `https://maze.customer0.dev/${level}`),
  'https://hand.coey.dev/',
  'https://hand.coey.dev/lab/',
  'https://github.com/microsoft/playwright-mcp',
  'https://developer.mozilla.org/en-US/docs/Web/HTML',
];
const median = (v: number[]) => Number(([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number).toFixed(2));
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const rows = [];
for (const url of urls) {
  const page = await (await browser.newContext({ viewport })).newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
  await enableBrowser(cdp);
  const old = await before(cdp, viewport);
  const now = await after(cdp, viewport);
  const nowById = new Map(now.map((c) => [c.backendNodeId, c]));
  const oldIds = new Set(old.map((c) => c.backendNodeId));
  const renamed = old.flatMap((c) => {
    const match = nowById.get(c.backendNodeId);
    return match && match.name !== c.name ? [{ role: c.role, before: c.name, after: match.name }] : [];
  });
  const removed = old.filter((c) => !nowById.has(c.backendNodeId)).map((c) => `${c.role} ${c.name}`);
  const added = now.filter((c) => !oldIds.has(c.backendNodeId)).map((c) => `${c.role} ${c.name}`);
  const times = { before: [] as number[], after: [] as number[] };
  for (let i = 0; i < N; i++)
    for (const arm of i % 2 ? (['after', 'before'] as const) : (['before', 'after'] as const)) {
      const start = performance.now();
      await (arm === 'before' ? before : after)(cdp, viewport);
      times[arm].push(performance.now() - start);
    }
  const row = { url, controls: [old.length, now.length], renamed, removed, added, beforeMs: median(times.before), afterMs: median(times.after) };
  rows.push(row);
  console.log(JSON.stringify(row).slice(0, 900));
  await page.close();
}
await browser.close();
const body = { generatedAt: new Date().toISOString(), repeats: N, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
