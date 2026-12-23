// Real `hand` (CDP pointer tracking) playing L15 CHRONO-PONG 4000 until WIN/FAIL!

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const tmpDir = '/tmp/rec-l15-pong4k';
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: tmpDir, size: { width: 1280, height: 800 } } });
const page = await ctx.newPage();
await page.goto(`${baseUrl}/l15`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean((window as any).__PONG4K__));
const cdp = await ctx.newCDPSession(page);

const t0 = performance.now();
while (performance.now() - t0 < 28000) {
  const st = await page.evaluate(() => (window as any).__PONG4K__.getState());
  if (st.done) break;
  // Pick the most urgent ball heading toward BLUE (vx < 0) and intercept with slight spin offset!
  const threats = st.balls.filter((b: any) => b.vx < 0).sort((a: any, b: any) => (a.x - 56) / Math.abs(a.vx) - (b.x - 56) / Math.abs(b.vx));
  const target = threats[0] ?? st.balls[0];
  const interceptY = Math.max(54, Math.min(st.H + 38, target.y + 46 + (target.y > st.H / 2 ? -14 : 14)));
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 96, y: Math.round(interceptY) });
  await new Promise((r) => setTimeout(r, 28));
}
await new Promise((r) => setTimeout(r, 1200));
const fin = await page.evaluate(() => (window as any).__PONG4K__.getState());
console.log(
  'L15_PONG4K_RESULT:',
  JSON.stringify({ winner: fin.winner, blueScore: fin.blueScore, redScore: fin.redScore, maxRally: fin.maxRally, aiGen: fin.aiGen, wallMs: fin.wallMs }),
);
await ctx.close();
await browser.close();

const webm = readdirSync(tmpDir).find((f) => f.endsWith('.webm'));
const mp4 = '/Users/jcoeyman/Desktop/maze-l15-pong4k.mp4';
if (webm) {
  execFileSync('/opt/homebrew/bin/ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    `${tmpDir}/${webm}`,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4,
  ]);
}
rmSync(tmpDir, { recursive: true, force: true });
console.log('RECORDED:', mp4);
