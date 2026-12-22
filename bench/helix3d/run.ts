// Watch real `hand` play HELIX-9 // 3D Particle Reactor live in a real Chrome window.
// Usage: bun bench/helix3d/run.ts [url]
// Press H (or click "HAND: LIVE (H)" in the top bar) anytime to pause/resume hand and take over the mouse!
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const url = process.argv[2] ?? 'https://helix-9.customer0.dev';
const headless = process.env.HEADLESS === '1';
const maxWaves = Number(process.env.MAX_WAVES ?? '0'); // 0 = endless

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless,
  args: [
    ...(headless ? [] : ['--window-size=1440,900']),
    ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : []),
  ],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));
const context = await browser.newContext({ viewport: headless ? { width: 1440, height: 900 } : null });
const page = await context.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean((window as unknown as { __HELIX3D__?: unknown }).__HELIX3D__));
await page.evaluate(() => (window as unknown as { __HELIX3D__: { setHandAttached(v: boolean): void } }).__HELIX3D__.setHandAttached(true));

const cdp = await context.newCDPSession(page);
const device = await browserDevice(cdp, { showCursor: true });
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

console.log(`hand attached to ${url}`);
console.log('Press H (or click "HAND: LIVE (H)" in the HUD) to toggle hand ON/OFF mid-game. Ctrl+C to quit.');

type NodeInfo = { seq: number; hazard: boolean; locked: boolean; occluded: boolean; x: number; y: number };
type State = {
  wave: number;
  score: number;
  alive: boolean;
  handEnabled: boolean;
  integrity: number;
  timeLeft: number;
  nextSeq: number;
  fps: number;
  nodes: NodeInfo[];
};

let lastWave = 1;
let clicks = 0;
let drags = 0;
const prevPos = new Map<number, { x: number; y: number; at: number }>();

while (!page.isClosed()) {
  let st: State;
  try {
    st = await page.evaluate(() => (window as unknown as { __HELIX3D__: { getState(): State } }).__HELIX3D__.getState());
  } catch {
    break;
  }
  if (!st.handEnabled) {
    prevPos.clear();
    await new Promise((r) => setTimeout(r, 120));
    continue;
  }
  if (!st.alive) {
    await page.evaluate(() => (window as unknown as { __HELIX3D__: { reset(): void } }).__HELIX3D__.reset());
    lastWave = 1;
    prevPos.clear();
    await new Promise((r) => setTimeout(r, 250));
    continue;
  }
  if (st.wave !== lastWave) {
    console.log(`Wave ${lastWave} cleared -> Wave ${st.wave} | score=${st.score} | fps=${st.fps} | clicks=${clicks} | drags=${drags}`);
    lastWave = st.wave;
    prevPos.clear();
    if (maxWaves > 0 && st.wave > maxWaves) break;
  }

  const target = st.nodes.find((n) => !n.hazard && !n.locked && n.seq === st.nextSeq);
  if (!target) {
    await new Promise((r) => setTimeout(r, 40));
    continue;
  }

  if (target.occluded) {
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
    const cx = Math.round(vp.w / 2);
    const cy = Math.round(vp.h / 2);
    await hand.drag({ x: cx, y: cy }, { x: cx + 210, y: cy - 25 }, { steps: 10, durationMs: 130 });
    drags++;
    prevPos.clear();
    continue;
  }

  const now = performance.now();
  const prev = prevPos.get(target.seq);
  let aimX = target.x;
  let aimY = target.y;
  if (prev && now - prev.at > 15 && now - prev.at < 250) {
    const dt = (now - prev.at) / 1000;
    const vx = (target.x - prev.x) / dt;
    const vy = (target.y - prev.y) / dt;
    aimX = target.x + vx * 0.05;
    aimY = target.y + vy * 0.05;
  }
  prevPos.set(target.seq, { x: target.x, y: target.y, at: now });

  const hazardNear = st.nodes.some((n) => n.hazard && Math.hypot(n.x - aimX, n.y - aimY) < 40);
  if (hazardNear) {
    await new Promise((r) => setTimeout(r, 55));
    continue;
  }

  void device.show?.({ x: aimX, y: aimY, label: `NODE #${target.seq}` }).catch(() => {});
  await device.click({ x: aimX, y: aimY });
  clicks++;
  await new Promise((r) => setTimeout(r, 95));
}

await browser.close();
