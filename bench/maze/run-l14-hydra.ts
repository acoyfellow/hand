// Live 2x `hand` coordinated multiplayer + internal evolving adversary (L14 HYDRA ARENA)

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const room = process.env.HYDRA_ROOM ?? `hydra-${Date.now().toString(36).slice(-5)}`;
const tmpDir = '/tmp/rec-l14-hydra';
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));

// 1. Spectator window (recorded to crisp 1280x800 MP4!)
const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: tmpDir, size: { width: 1280, height: 800 } } });
const specPage = await specCtx.newPage();
await specPage.goto(`${baseUrl}/l14?room=${room}&role=spectator&name=spectator`, { waitUntil: 'domcontentloaded' });

// 2. hand-alpha (SHIELD role)
const alphaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const alphaPage = await alphaCtx.newPage();
await alphaPage.goto(`${baseUrl}/l14?room=${room}&role=shield&name=hand-alpha`, { waitUntil: 'domcontentloaded' });
const alphaCdp = await alphaCtx.newCDPSession(alphaPage);

// 3. hand-beta (STRIKER role)
const betaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const betaPage = await betaCtx.newPage();
await betaPage.goto(`${baseUrl}/l14?room=${room}&role=striker&name=hand-beta`, { waitUntil: 'domcontentloaded' });
const betaCdp = await betaCtx.newCDPSession(betaPage);

await Promise.all([
  alphaPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  betaPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  specPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let dodges = 0;

// Coordinate across all 6 Waves (Generations)!
const t0 = performance.now();
while (performance.now() - t0 < 28000) {
  const st = await alphaPage.evaluate(() => (window as any).__HYDRA__.getState());
  if (!st || st.done) break;

  // ALPHA: glide to drifting Shield Pad & hold pointer down!
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: st.pad.cx, y: st.pad.cy });
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: st.pad.cx, y: st.pad.cy, button: 'left', clickCount: 1 });
  await sleep(140);

  // BETA: glide to Core, check pre-click hit-test guard (dodges Hydra phantom overlay & hover-swap!), then strike!
  for (let attempt = 0; attempt < 10; attempt++) {
    const bs = await betaPage.evaluate(() => (window as any).__HYDRA__.getState());
    if (!bs || bs.done || !bs.core) break;
    if (!bs.shieldLocked) {
      // Re-hold Shield if pad drifted
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bs.pad.cx, y: bs.pad.cy, button: 'left', clickCount: 1 });
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bs.pad.cx, y: bs.pad.cy });
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bs.pad.cx, y: bs.pad.cy, button: 'left', clickCount: 1 });
      await sleep(100);
      continue;
    }
    await betaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bs.core.cx, y: bs.core.cy });
    await sleep(90); // let any hover-swap ambush trigger!
    const clear = await betaPage.evaluate(([x, y]) => (window as any).__HYDRA__.isCoreClearAt(x, y), [bs.core.cx, bs.core.cy]);
    if (!clear) {
      dodges++;
      await sleep(220); // wait out Hydra phantom/hover-swap ambush!
      continue;
    }
    // Double-check hit-test right before press!
    const stillClear = await betaPage.evaluate(([x, y]) => (window as any).__HYDRA__.isCoreClearAt(x, y), [bs.core.cx, bs.core.cy]);
    if (stillClear) {
      await betaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bs.core.cx, y: bs.core.cy, button: 'left', clickCount: 1 });
      await betaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bs.core.cx, y: bs.core.cy, button: 'left', clickCount: 1 });
      await sleep(280);
      break;
    } else {
      dodges++;
    }
  }
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: st.pad.cx, y: st.pad.cy, button: 'left', clickCount: 1 });
  await sleep(220);
}

await sleep(1400); // hold on Match Complete + Server-Refereed SHA-256 modal!
const finalState = await specPage.evaluate(() => (window as any).__HYDRA__.getState());
console.log(
  'L14_HYDRA_RESULT:',
  JSON.stringify({
    room,
    dodges,
    blueScore: finalState.blueScore,
    hydraFitness: finalState.hydraFitness,
    trapsHit: finalState.trapsHit,
    finalGen: finalState.genome.gen,
    genome: finalState.genome,
    receipt: finalState.receipt,
  }),
);

await alphaCtx.close();
await betaCtx.close();
await specCtx.close();
await browser.close();

const webm = readdirSync(tmpDir).find((f) => f.endsWith('.webm'));
const mp4 = '/Users/jcoeyman/Desktop/maze-l14-hydra.mp4';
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
