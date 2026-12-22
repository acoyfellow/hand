// Real `hand` playing L02 // GRAVITY HERDER (25,000-particle 3D sand sculpting) via Hand.holdDrag()
// Usage: bun bench/maze/run-l02.ts [url]
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const url = process.argv[2] ?? 'https://maze.customer0.dev/l02';
const headless = process.env.HEADLESS === '1';
const recordDir = process.env.RECORD_DIR ?? '';
const durationMs = Number(process.env.DURATION_MS ?? '12000');

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless,
  args: [
    ...(headless ? ['--headless=new', '--enable-webgl', '--ignore-gpu-blocklist'] : ['--window-size=1440,900']),
    ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : []),
  ],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));
const context = await browser.newContext({
  viewport: headless ? { width: 1920, height: 1080 } : null,
  deviceScaleFactor: 1,
  ...(recordDir ? { recordVideo: { dir: recordDir, size: { width: 1920, height: 1080 } } } : {}),
});
const page = await context.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean((window as unknown as { __HERDER__?: unknown }).__HERDER__));
await page.evaluate(() => (window as unknown as { __HERDER__: { setHandAttached(v: boolean): void } }).__HERDER__.setHandAttached(true));

const cdp = await context.newCDPSession(page);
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

type Funnel = { id: number; done: boolean; pct: number; x: number; y: number };
type State = {
  wave: number;
  score: number;
  alive: boolean;
  handEnabled: boolean;
  timeLeft: number;
  fps: number;
  particles: number;
  capturedTotal: number;
  emitter: { x: number; y: number };
  funnels: Funnel[];
};

const t0 = performance.now();
let lastWave = 1;
let holdDrags = 0;

while (!page.isClosed() && performance.now() - t0 < durationMs) {
  const st: State = await page.evaluate(() => (window as unknown as { __HERDER__: { getState(): State } }).__HERDER__.getState());
  if (!st.handEnabled) {
    await new Promise((r) => setTimeout(r, 120));
    continue;
  }
  if (!st.alive) break;
  if (st.wave !== lastWave) {
    console.log(`L02 Wave ${lastWave} -> Wave ${st.wave} | score=${st.score} | captured=${st.capturedTotal} | fps=${st.fps} | holdDrags=${holdDrags}`);
    lastWave = st.wave;
  }
  const target = st.funnels.find((f) => !f.done);
  if (!target) {
    await new Promise((r) => setTimeout(r, 40));
    continue;
  }

  // Stream a continuous 3D gravity well from the falling stream into the active funnel!
  const midX = Math.round(st.emitter.x * 0.35 + target.x * 0.65);
  const midY = Math.round(st.emitter.y * 0.35 + target.y * 0.65);
  await hand.holdDrag(
    [
      { x: Math.round(st.emitter.x * 0.6 + target.x * 0.4), y: Math.round(st.emitter.y * 0.6 + target.y * 0.4) },
      { x: midX, y: midY },
      { x: target.x, y: Math.max(80, target.y - 70) },
      { x: target.x, y: Math.max(80, target.y - 35) },
    ],
    { steps: 8, durationMs: 700, button: 'left' },
  );
  holdDrags++;
}

const finalSt: State = await page.evaluate(() => (window as unknown as { __HERDER__: { getState(): State } }).__HERDER__.getState());
const wallMs = Math.round(performance.now() - t0);
console.log(
  'L02_RESULT:',
  JSON.stringify({
    wave: finalSt.wave,
    score: finalSt.score,
    captured: finalSt.capturedTotal,
    particles: finalSt.particles,
    fps: finalSt.fps,
    holdDrags,
    wallMs,
  }),
);

await context.close();
await browser.close();
if (recordDir) {
  const webm = readdirSync(recordDir).find((f) => f.endsWith('.webm'));
  if (webm) console.log('WEBM:', `${recordDir}/${webm}`);
}
