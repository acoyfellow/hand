// MANY HANDS: 3 simultaneous real `hand` agents in one Cloudflare Durable Object WebSocket room!
// Usage: bun bench/maze/run-multi.ts [room]
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const room = process.argv[2] ?? 'swarm-' + Math.random().toString(36).slice(2, 6);
const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const recordDir = process.env.RECORD_DIR ?? '';
const durationMs = Number(process.env.DURATION_MS ?? '11000');

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless: true,
  args: [
    '--headless=new',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : []),
  ],
  ignoreDefaultArgs: ['--enable-automation'],
};

const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));

const AGENTS = [
  { name: 'hand-alpha', color: '#38bdf8', funnelIdx: 0 },
  { name: 'hand-beta', color: '#f472b6', funnelIdx: 1 },
  { name: 'hand-gamma', color: '#34d399', funnelIdx: 2 },
];

type State = {
  peers: number;
  wave: number;
  score: number;
  capturedTotal: number;
  fps: number;
  emitter: { x: number; y: number };
  funnels: { id: number; done: boolean; pct: number; x: number; y: number }[];
};

const contexts = await Promise.all(
  AGENTS.map((a, idx) =>
    browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      ...(idx === 0 && recordDir ? { recordVideo: { dir: recordDir, size: { width: 1920, height: 1080 } } } : {}),
    }),
  ),
);

const sessions = await Promise.all(
  AGENTS.map(async (a, idx) => {
    const page = await contexts[idx].newPage();
    const u = `${baseUrl}/multi?room=${encodeURIComponent(room)}&name=${encodeURIComponent(a.name)}&color=${encodeURIComponent(a.color)}`;
    await page.goto(u, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __MULTI__?: unknown }).__MULTI__));
    const cdp = await contexts[idx].newCDPSession(page);
    const device = await browserDevice(cdp, { showCursor: false });
    const hand = new Hand(noClef, device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.5,
      minMargin: 0.6,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
    });
    return { ...a, page, hand };
  }),
);

// Wait briefly for all 3 WebSockets to see each other in MazeDO
await new Promise((r) => setTimeout(r, 700));

const t0 = performance.now();
await Promise.all(
  sessions.map(async (s) => {
    while (performance.now() - t0 < durationMs) {
      const st: State = await s.page.evaluate(() => (window as unknown as { __MULTI__: { getState(): State } }).__MULTI__.getState());
      const own = st.funnels[s.funnelIdx];
      const target = own && !own.done ? own : st.funnels.find((f) => !f.done);
      if (!target) {
        await new Promise((r) => setTimeout(r, 40));
        continue;
      }
      await s.hand.holdDrag(
        [
          { x: Math.round(st.emitter.x * 0.55 + target.x * 0.45), y: Math.round(st.emitter.y * 0.55 + target.y * 0.45) },
          { x: Math.round(st.emitter.x * 0.25 + target.x * 0.75), y: Math.round(st.emitter.y * 0.25 + target.y * 0.75) },
          { x: target.x, y: Math.max(80, target.y - 60) },
          { x: target.x, y: Math.max(80, target.y - 30) },
        ],
        { steps: 8, durationMs: 650, button: 'left' },
      );
    }
  }),
);

const finalSt: State = await sessions[0].page.evaluate(() => (window as unknown as { __MULTI__: { getState(): State } }).__MULTI__.getState());
console.log(
  'MULTI_RESULT:',
  JSON.stringify({
    room,
    peers: finalSt.peers,
    wave: finalSt.wave,
    score: finalSt.score,
    captured: finalSt.capturedTotal,
    fps: finalSt.fps,
    wallMs: Math.round(performance.now() - t0),
  }),
);

for (const c of contexts) await c.close();
await browser.close();
if (recordDir) {
  const webm = readdirSync(recordDir).find((f) => f.endsWith('.webm'));
  if (webm) console.log('WEBM:', `${recordDir}/${webm}`);
}
