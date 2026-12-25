import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates, type Cdp, enableBrowser } from '../src/devices/browser.ts';

// Linux only: needs a visible Chrome started with --remote-debugging-port, showing one tab.

const bins = (process.env.HAND_CUA_BINS ?? '').split(',').filter(Boolean);
if (!bins.length) throw new Error('set HAND_CUA_BINS to comma-separated cua-driver binary paths');
const base = process.env.HAND_BASE_MODULE;
const port = process.env.HAND_CDP_PORT ?? '9333';
const out = process.env.HAND_OUT ?? 'bench/runs/cua-browser-ab';
const N = Number(process.env.HAND_REPEATS ?? 20);
const urls = ['https://maze.customer0.dev/l21', 'https://hand.coey.dev/lab/', 'https://github.com/microsoft/playwright-mcp'];
const median = (values: number[]) => Number(([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number).toFixed(1));

async function mcp(bin: string, args: string[]) {
  const child = Bun.spawn([bin, 'mcp', ...args], { stdin: 'pipe', stdout: 'pipe', stderr: 'ignore' });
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

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
const page = browser
  .contexts()[0]
  ?.pages()
  .find((candidate) => candidate.url().startsWith('http'));
if (!page) throw new Error('open one http page in the visible Chrome first');
const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
await enableBrowser(cdp);

type Read = () => Promise<string>;
const arms: { name: string; read: Read }[] = [];
for (const bin of bins) {
  const version = Bun.spawnSync([bin, '--version']).stdout.toString().trim();
  const focusFlag = Bun.spawnSync([bin, 'mcp', '--help']).stdout.toString().includes('--allow-foreground') ? ['--allow-foreground'] : [];
  const client = await mcp(bin, ['--grant', 'existing-profile', ...focusFlag]);
  const read: Read = async () => (await client.call('browser', {})).content.map((part: { text?: string }) => part.text ?? '').join('\n');
  arms.push({ name: version, read });
}
const outline =
  (read: typeof browserCandidates): Read =>
  async () =>
    (await read(cdp, viewport)).map((c) => `${c.id} ${c.role} "${c.name}"`).join('\n');
let viewport = { width: 0, height: 0 };
if (base) arms.push({ name: 'hand before', read: outline(((await import(base)) as { browserCandidates: typeof browserCandidates }).browserCandidates) });
arms.push({ name: 'hand', read: outline(browserCandidates) });

const rows = [];
for (const url of urls) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const seen = arms.map((arm) => ({ arm, ms: [] as number[], first: '', short: 0 }));
  for (const s of seen) s.first = await s.arm.read();
  for (let i = 0; i < N; i++)
    for (const s of i % 2 ? [...seen].reverse() : seen) {
      const start = performance.now();
      const text = await s.arm.read();
      s.ms.push(performance.now() - start);
      if (text.includes('(no page changes)')) s.short++;
    }
  for (const s of seen) {
    const controls = s.arm.name.startsWith('hand') ? s.first.split('\n').length : (s.first.match(/ @\(-?\d+,-?\d+\)/g) ?? []).length;
    const row = {
      tool: s.arm.name,
      url,
      viewport,
      medianMs: median(s.ms),
      p95Ms: Number(([...s.ms].sort((a, b) => a - b)[Math.floor(N * 0.95)] as number).toFixed(1)),
      firstReadChars: s.first.length,
      controlsListed: controls,
      unchangedReplies: s.short,
    };
    rows.push(row);
    console.log(JSON.stringify(row));
  }
  if (process.env.HAND_SHOW) for (const s of seen) console.log(`--- ${s.arm.name}\n${s.first.slice(-900)}`);
}
const body = { generatedAt: new Date().toISOString(), repeats: N, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
process.exit(0);
