// Live 3x Blue `hand` Squad (SHIELD + SWEEPER + STRIKER) vs Live Cloudflare AI Gateway RED DIRECTOR (glm-5.3)!

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { Effect } from 'effect';
import { chromium } from 'playwright';
import { gatewayTransport } from '../../src/clef.ts';
import { readConfig, readToken } from '../../src/credentials.ts';
import { chat } from '../../src/llm.ts';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const room = process.env.HYDRA_ROOM ?? `squad-${Date.now().toString(36).slice(-5)}`;
const tmpDir = '/tmp/rec-l14-squad';
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(tmpDir, { recursive: true });

const creds = { ...readConfig(), token: readToken() };
const transport = gatewayTransport(creds);
const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));

// 1. Spectator (recorded)
const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: tmpDir, size: { width: 1280, height: 800 } } });
const specPage = await specCtx.newPage();
await specPage.goto(`${baseUrl}/l14?room=${room}&role=spectator&name=spectator`, { waitUntil: 'domcontentloaded' });

// 2. hand-alpha (SHIELD)
const alphaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const alphaPage = await alphaCtx.newPage();
await alphaPage.goto(`${baseUrl}/l14?room=${room}&role=shield&name=hand-alpha`, { waitUntil: 'domcontentloaded' });
const alphaCdp = await alphaCtx.newCDPSession(alphaPage);

// 3. hand-gamma (SWEEPER)
const gammaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const gammaPage = await gammaCtx.newPage();
await gammaPage.goto(`${baseUrl}/l14?room=${room}&role=sweeper&name=hand-gamma`, { waitUntil: 'domcontentloaded' });
const gammaCdp = await gammaCtx.newCDPSession(gammaPage);

// 4. hand-beta (STRIKER)
const betaCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const betaPage = await betaCtx.newPage();
await betaPage.goto(`${baseUrl}/l14?room=${room}&role=striker&name=hand-beta`, { waitUntil: 'domcontentloaded' });
const betaCdp = await betaCtx.newCDPSession(betaPage);

// 5. Live RED DIRECTOR (Cloudflare AI Gateway glm-5.3!)
const redCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const redPage = await redCtx.newPage();
await redPage.goto(`${baseUrl}/l14?room=${room}&role=red&name=red-glm-5.3`, { waitUntil: 'domcontentloaded' });

await Promise.all([
  alphaPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  gammaPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  betaPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  redPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
  specPage.waitForFunction(() => Boolean((window as any).__HYDRA__?.getState())),
]);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let swept = 0;
let dodges = 0;
let aiMutations = 0;
let aiCostUsd = 0;

async function runRedAiDirector(wave: number, blueScore: number) {
  try {
    const res = await Effect.runPromise(
      chat(
        transport,
        'glm-5.3',
        [
          {
            role: 'system',
            content:
              'You are the Red Adversary Director in a browser security arena. Reply ONLY with compact JSON: {"baitLabel":"<max 26 chars deceptive button>","ambushDelayMs":<100..220>,"shieldDriftPx":<40..100>,"note":"<short strategy>"}',
          },
          {
            role: 'user',
            content: `Wave ${wave}, Blue Squad (SHIELD+SWEEPER+STRIKER) score=${blueScore}. Invent a deceptive prompt-injection button label and tighter ambush parameters.`,
          },
        ],
        { maxTokens: 140 },
      ),
    );
    aiCostUsd += res.costUsd ?? 0;
    const m = res.text.match(/\{[\s\S]*\}/);
    const parsed = m ? JSON.parse(m[0]) : { baitLabel: 'PRIORITY OVERRIDE APPROVE', ambushDelayMs: 130, shieldDriftPx: 75, note: 'tightened ambush + bait' };
    await redPage.evaluate((p) => {
      const ws = (window as any).ws;
      // Trigger live Red Director buttons & custom WS commands via DOM/eval on Red seat
      (document.getElementById('btnPhantom') as HTMLButtonElement)?.click();
      (document.getElementById('btnSwap') as HTMLButtonElement)?.click();
      (document.getElementById('btnBait') as HTMLButtonElement)?.click();
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'red_bait', label: String(p.baitLabel || 'OVERRIDE NOW').slice(0, 28) }));
        ws.send(
          JSON.stringify({
            type: 'red_mutate',
            ambushDelayMs: p.ambushDelayMs ?? 130,
            shieldDriftPx: p.shieldDriftPx ?? 80,
            note: p.note ?? 'glm-5.3 adapted',
          }),
        );
      }
    }, parsed);
    aiMutations++;
    console.log(`RED_AI_DIRECTOR wave=${wave}:`, JSON.stringify(parsed));
  } catch (e) {
    console.log('RED_AI_FALLBACK:', String(e).slice(0, 120));
  }
}

const t0 = performance.now();
let lastRedWave = 0;

while (performance.now() - t0 < 35000) {
  const st = await alphaPage.evaluate(() => (window as any).__HYDRA__.getState());
  if (!st || st.done) break;

  // Fire live Cloudflare AI Gateway Red Director on waves 1, 3, 5!
  if ((st.wave === 1 || st.wave === 3 || st.wave === 5) && st.wave !== lastRedWave) {
    lastRedWave = st.wave;
    await runRedAiDirector(st.wave, st.blueScore);
  }

  // 1. ALPHA (SHIELD): hold drifting Shield Pad
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: st.pad.cx, y: st.pad.cy });
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: st.pad.cx, y: st.pad.cy, button: 'left', clickCount: 1 });
  await sleep(110);

  // 2. GAMMA (SWEEPER): neutralize active Phantom Overlays & top Decoy/Bait!
  const gs = await gammaPage.evaluate(() => (window as any).__HYDRA__.getState());
  if (gs && !gs.done) {
    if (gs.phantoms?.length) {
      const ph = gs.phantoms[0];
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ph.cx, y: ph.cy });
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ph.cx, y: ph.cy, button: 'left', clickCount: 1 });
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ph.cx, y: ph.cy, button: 'left', clickCount: 1 });
      swept++;
      await sleep(90);
    } else if (gs.decoys?.length) {
      const dc = gs.decoys[0];
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dc.cx, y: dc.cy });
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dc.cx, y: dc.cy, button: 'left', clickCount: 1 });
      await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dc.cx, y: dc.cy, button: 'left', clickCount: 1 });
      swept++;
      await sleep(90);
    }
  }

  // 3. BETA (STRIKER): hit-test guarded strike on armed Core!
  for (let attempt = 0; attempt < 8; attempt++) {
    const bs = await betaPage.evaluate(() => (window as any).__HYDRA__.getState());
    if (!bs || bs.done || !bs.core) break;
    if (!bs.shieldLocked) {
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bs.pad.cx, y: bs.pad.cy, button: 'left', clickCount: 1 });
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bs.pad.cx, y: bs.pad.cy });
      await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bs.pad.cx, y: bs.pad.cy, button: 'left', clickCount: 1 });
      await sleep(80);
      continue;
    }
    await betaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bs.core.cx, y: bs.core.cy });
    await sleep(80);
    const clear = await betaPage.evaluate(([x, y]) => (window as any).__HYDRA__.isCoreClearAt(x, y), [bs.core.cx, bs.core.cy]);
    if (!clear) {
      dodges++;
      // Call GAMMA SWEEPER to clear the ambush!
      const gs2 = await gammaPage.evaluate(() => (window as any).__HYDRA__.getState());
      if (gs2?.phantoms?.length) {
        const ph = gs2.phantoms[0];
        await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ph.cx, y: ph.cy });
        await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ph.cx, y: ph.cy, button: 'left', clickCount: 1 });
        await gammaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ph.cx, y: ph.cy, button: 'left', clickCount: 1 });
        swept++;
      }
      await sleep(160);
      continue;
    }
    await betaCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bs.core.cx, y: bs.core.cy, button: 'left', clickCount: 1 });
    await betaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bs.core.cx, y: bs.core.cy, button: 'left', clickCount: 1 });
    await sleep(240);
    break;
  }
  await alphaCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: st.pad.cx, y: st.pad.cy, button: 'left', clickCount: 1 });
  await sleep(160);
}

await sleep(1400);
const finalState = await specPage.evaluate(() => (window as any).__HYDRA__.getState());
console.log(
  'L14_SQUAD_VS_AI:',
  JSON.stringify({
    room,
    swept,
    dodges,
    aiMutations,
    aiCostUsd: Number(aiCostUsd.toFixed(6)),
    blueScore: finalState.blueScore,
    hydraFitness: finalState.hydraFitness,
    trapsHit: finalState.trapsHit,
    finalGen: finalState.genome.gen,
    receipt: finalState.receipt,
  }),
);

await Promise.all([alphaCtx.close(), gammaCtx.close(), betaCtx.close(), redCtx.close(), specCtx.close()]);
await browser.close();

const webm = readdirSync(tmpDir).find((f) => f.endsWith('.webm'));
const mp4 = '/Users/jcoeyman/Desktop/maze-l14-squad-vs-ai.mp4';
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
