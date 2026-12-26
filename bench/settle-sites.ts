// Types into search boxes on real sites, settles, then checks whether the outline hand would report is still right 3 s later.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/devices/browser.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/settle-sites';
const N = Number(process.env.HAND_REPEATS ?? 10);
const arms = { before: await import(base), after: await import('../src/devices/browser.ts') };
type Arm = keyof typeof arms;
const sites = [
  { url: 'https://en.wikipedia.org/wiki/Main_Page', text: 'turing mach' },
  { url: 'https://crates.io/', text: 'serde', enter: true },
  { url: 'https://developer.mozilla.org/en-US/search?q=grid', text: 'flexbox', enter: true },
  { url: 'https://www.wikidata.org/wiki/Wikidata:Main_Page', text: 'alan tur' },
  { url: 'https://pub.dev/', text: 'http', enter: true },
];
const FIELDS = new Set(['textbox', 'searchbox', 'combobox']);
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function run(which: Arm, site: (typeof sites)[number]) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const page = await context.newPage();
    await page.goto(site.url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const device = await arms[which].browserDevice(await context.newCDPSession(page));
    const names = async () => (await device.candidates()).map((c: { role: string; name: string }) => `${c.role} ${c.name}`);
    const field = (await device.candidates()).find((c: { role: string }) => FIELDS.has(c.role));
    if (!field) throw new Error(`no search box on ${site.url}`);
    const start = await names();
    const from = performance.now();
    await device.typeInto(field, site.text);
    if (site.enter) {
      await device.settle();
      await device.pressKey('enter');
    }
    await device.settle();
    const ms = performance.now() - from;
    const soon = await names();
    await page.waitForTimeout(3000);
    const later = await names();
    const missing = later.filter((name: string) => !soon.includes(name));
    return {
      ms,
      right: missing.length === 0 && soon.every((name: string) => later.includes(name)),
      missing: missing.length,
      changed: later.join() !== start.join(),
      example: missing.slice(0, 2),
    };
  } finally {
    await context.close();
  }
}

const median = (v: number[]) => Math.round([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number);
const rows = [];
for (const site of sites) {
  const got: Record<Arm, Awaited<ReturnType<typeof run>>[]> = { before: [], after: [] };
  try {
    for (let i = 0; i < N; i++) for (const which of (i % 2 ? ['after', 'before'] : ['before', 'after']) as Arm[]) got[which].push(await run(which, site));
  } catch (error) {
    console.log(site.url, 'skipped:', String(error).slice(0, 200));
    rows.push({ url: site.url, skipped: String(error).slice(0, 200) });
    continue;
  }
  const row = { url: site.url, runs: N, before: got.before, after: got.after };
  rows.push(row);
  const show = (r: typeof got.before) =>
    `${r.filter((x) => x.right).length}/${N} right, ${median(r.map((x) => x.ms))} ms, missing ${r.map((x) => x.missing).join(',')}`;
  console.log(site.url, '| changed', got.after.filter((x) => x.changed).length, '| before', show(got.before), '| after', show(got.after));
}
await browser.close();
const body = { generatedAt: new Date().toISOString(), rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
process.exit(0);
