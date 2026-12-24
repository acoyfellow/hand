import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates, type Cdp, enableBrowser } from '../src/devices/browser.ts';

const arms = (process.env.HAND_PW_CLIS ?? '').split(',').filter(Boolean);
if (!arms.length) throw new Error('set HAND_PW_CLIS to comma-separated @playwright/mcp package directories');
const out = process.env.HAND_OUT ?? 'bench/runs/playwright-mcp-ab';
const N = Number(process.env.HAND_REPEATS ?? 20);
const urls = ['https://maze.customer0.dev/l21', 'https://hand.coey.dev/lab/', 'https://github.com/microsoft/playwright-mcp'];
const median = (values: number[]) => Number(([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number).toFixed(1));

async function mcp(dir: string) {
  const child = Bun.spawn(['node', `${dir}/cli.js`, '--headless', '--isolated', '--viewport-size=1280,720'], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'ignore',
  });
  const waiting = new Map<number, (value: any) => void>();
  (async () => {
    let buffer = '';
    const decoder = new TextDecoder();
    for await (const chunk of child.stdout as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      for (let at = buffer.indexOf('\n'); at >= 0; at = buffer.indexOf('\n')) {
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 1);
        const message = line.trim() ? JSON.parse(line) : {};
        waiting.get(message.id)?.(message);
      }
    }
  })();
  let id = 0;
  const send = (body: object) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...body })}\n`);
    child.stdin.flush();
  };
  const request = (method: string, params: object) =>
    new Promise<any>((resolve, reject) => {
      const key = ++id;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 45_000);
      waiting.set(key, (message) => {
        clearTimeout(timer);
        if (message.error || message.result?.isError) reject(new Error(JSON.stringify(message.error ?? message.result).slice(0, 400)));
        else resolve(message.result);
      });
      send({ id: key, method, params });
    });
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'hand-bench', version: '1' } });
  send({ method: 'notifications/initialized' });
  return { call: (name: string, args: object) => request('tools/call', { name, arguments: args }), close: () => child.kill() };
}

const rows = [];
for (const dir of arms) {
  const { version } = await Bun.file(`${dir}/package.json`).json();
  const client = await mcp(dir);
  for (const url of urls) {
    await client.call('browser_navigate', { url });
    await client.call('browser_wait_for', { time: 1.5 });
    const times: number[] = [];
    let chars = 0;
    let refs = 0;
    for (let i = 0; i < N; i++) {
      const start = performance.now();
      const result = await client.call('browser_snapshot', {});
      times.push(performance.now() - start);
      const text = result.content.map((part: { text?: string }) => part.text ?? '').join('\n');
      chars = text.length;
      refs = (text.match(/\[ref=/g) ?? []).length;
    }
    const row = { tool: `@playwright/mcp ${version}`, url, scope: 'whole page', medianMs: median(times), chars, refs };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  client.close();
}
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
for (const url of urls) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
  await enableBrowser(cdp);
  const times: number[] = [];
  let text = '';
  let refs = 0;
  for (let i = 0; i < N; i++) {
    const start = performance.now();
    const found = await browserCandidates(cdp, { width: 1280, height: 720 });
    times.push(performance.now() - start);
    text = found.map((c) => `${c.id} ${c.role} "${c.name}"`).join('\n');
    refs = found.length;
  }
  const row = { tool: 'hand outline (library call)', url, scope: 'controls in view', medianMs: median(times), chars: text.length, refs };
  rows.push(row);
  console.log(JSON.stringify(row));
}
await browser.close();
const body = { generatedAt: new Date().toISOString(), repeats: N, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
