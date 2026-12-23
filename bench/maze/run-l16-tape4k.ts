// Real `hand` playing EMA9/EMA21 trend strategy against the live Hand-Wired 6->8->3 Neural Net (L16 TAPE READER 4000)!

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const tmpDir = '/tmp/rec-l16-tape4k';
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: tmpDir, size: { width: 1280, height: 800 } } });
const page = await ctx.newPage();
await page.goto(`${baseUrl}/l16`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean((window as any).__TAPE4K__));
const cdp = await ctx.newCDPSession(page);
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

const t0 = performance.now();
while (performance.now() - t0 < 24000) {
  const st = await page.evaluate(() => (window as any).__TAPE4K__.getState());
  if (st.done) break;
  const spread = st.ema9 - st.ema21;
  const want = spread > 0.35 ? 1 : spread < -0.35 ? -1 : 0;
  if (want !== st.pos) {
    const target = want === 1 ? 'GO LONG' : want === -1 ? 'GO SHORT' : 'FLATTEN';
    await hand.batch([{ kind: 'click', target, confirm: true }]);
  }
  await new Promise((r) => setTimeout(r, 380));
}
await new Promise((r) => setTimeout(r, 1200));
const fin = await page.evaluate(() => (window as any).__TAPE4K__.getState());
console.log('L16_TAPE4K_RESULT:', JSON.stringify(fin));
await ctx.close();
await browser.close();

const webm = readdirSync(tmpDir).find((f) => f.endsWith('.webm'));
const mp4 = '/Users/jcoeyman/Desktop/maze-l16-tape4k.mp4';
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
