// Does hand.act report what a click really did when the page has to ask a server first? Old and new code take turns.
// Clicks go by control id, so no model is called. HAND_BASE_MODULE: hand.ts of the old code, next to its devices/browser.ts.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium, type Page } from 'playwright';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/hand.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/settle-ab';
const N = Number(process.env.HAND_REPEATS ?? 20);

const arm = async (hand: string) => ({ ...(await import(hand)), ...(await import(`${dirname(hand)}/devices/browser.ts`)) });
const arms = { before: await arm(base), after: await arm(`${import.meta.dir}/../src/hand.ts`) };
const noModel = () => {
  throw new Error('this benchmark must not call a model');
};

const page = (script: string) => `<!doctype html><title>t</title><button id=go>Load</button><p id=out>idle</p><script>
const go = document.getElementById('go'), out = document.getElementById('out');
const get = (ms) => fetch('/wait?ms=' + ms).then((r) => r.text());
${script}</script>`;
const pages: Record<string, { html: string; want?: string }> = {
  ...Object.fromEntries(
    [100, 200, 300, 600, 1200].map((ms) => [
      `server answers in ${ms} ms`,
      { want: 'finished', html: page(`go.onclick = async () => { await get(${ms}); out.textContent = 'finished'; };`) },
    ]),
  ),
  'loading message, then 400 ms answer': {
    want: 'finished',
    html: page(`go.onclick = async () => { out.textContent = 'loading'; await get(400); out.textContent = 'finished'; };`),
  },
  'two requests in a row, 200 ms each': {
    want: 'finished',
    html: page(`go.onclick = async () => { await get(200); await get(200); out.textContent = 'finished'; };`),
  },
  'link to a page that takes 400 ms': { want: 'finished', html: `<!doctype html><title>t</title><a href="/slow">Load</a><p>idle</p>` },
  'saves, then opens the next page': { want: 'finished', html: page(`go.onclick = () => { get(5000); location = '/slow'; };`) },
  'timer, 300 ms, no request': { want: 'finished', html: page(`go.onclick = () => setTimeout(() => { out.textContent = 'finished'; }, 300);`) },
  'instant change': { want: 'finished', html: page(`go.onclick = () => { out.textContent = 'finished'; };`) },
  'instant change, page polls all the time': {
    want: 'finished',
    html: page(
      `(async () => { for (;;) { await get(100); await new Promise((r) => setTimeout(r, 100)); } })(); go.onclick = () => { out.textContent = 'finished'; };`,
    ),
  },
  'instant change, long poll open': {
    want: 'finished',
    html: page(`(async () => { for (;;) await get(20000); })(); go.onclick = () => { out.textContent = 'finished'; };`),
  },
  'click does nothing': { html: page('') },
  'click starts a request that never ends': { html: page('go.onclick = () => get(60000);') },
};
const names = Object.keys(pages);
const server = Bun.serve({
  port: 0,
  idleTimeout: 120,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/wait') {
      await Bun.sleep(Number(url.searchParams.get('ms')));
      return new Response('ok');
    }
    const html = { headers: { 'content-type': 'text/html' } };
    if (url.pathname === '/slow') {
      await Bun.sleep(400);
      return new Response('<!doctype html><title>s</title><h1>finished</h1><button>Next</button>', html);
    }
    const found = pages[names[Number(url.pathname.slice(1))] as string];
    return found ? new Response(found.html, html) : new Response('', { status: 404 });
  },
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
async function run(which: keyof typeof arms, index: number) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const tab: Page = await context.newPage();
    const { Hand, browserDevice, DEFAULT_HAND } = arms[which];
    const hand = new Hand(noModel, await browserDevice(await context.newCDPSession(tab)), { ...DEFAULT_HAND, verify: true });
    await tab.goto(`http://127.0.0.1:${server.port}/${index}`, { waitUntil: 'load' });
    await tab.waitForTimeout(150);
    const ref = /\[?(e\d+)\]? (?:button|link) "Load"/.exec(await hand.outline())?.[1];
    if (!ref) throw new Error('no Load control');
    const start = performance.now();
    const reply: string = await hand.act(ref);
    return { ms: performance.now() - start, reply };
  } finally {
    await context.close();
  }
}

const median = (v: number[]) => Math.round([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number);
const rows = [];
for (const [index, name] of names.entries()) {
  const want = pages[name]?.want;
  const got = { before: [] as { ms: number; reply: string }[], after: [] as { ms: number; reply: string }[] };
  for (let i = 0; i < N; i++)
    for (const which of i % 2 ? (['after', 'before'] as const) : (['before', 'after'] as const)) got[which].push(await run(which, index));
  const score = (runs: { ms: number; reply: string }[]) => ({
    right: runs.filter(({ reply }) => (want ? reply.includes(want) : reply.includes('No change'))).length,
    medianMs: median(runs.map(({ ms }) => ms)),
    sample: runs[0]?.reply,
  });
  const row = { page: name, runs: N, before: score(got.before), after: score(got.after) };
  rows.push(row);
  console.log(`${name}: right ${row.before.right} -> ${row.after.right} of ${N}, ${row.before.medianMs} -> ${row.after.medianMs} ms`);
}
await browser.close();
server.stop(true);
const body = { generatedAt: new Date().toISOString(), rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
process.exit(0);
