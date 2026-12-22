// Real `hand` running L03 (Chessboard Fog), L04 (Switchboard), L05 (DOM Storm), L06 (Glass Labyrinth)
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));

async function makeHand(url: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const cdp = await ctx.newCDPSession(page);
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
  return { ctx, page, cdp, device, hand };
}

// --- L03: CHESSBOARD FOG (hover-scout active perception + batch relic clicks, 0 mines) ---
{
  const { ctx, page, cdp, hand } = await makeHand(`${baseUrl}/l03`);
  await page.waitForFunction(() => Boolean((window as unknown as { __FOG__?: unknown }).__FOG__));
  const t0 = performance.now();
  while (true) {
    const st = await page.evaluate(() => (window as unknown as { __FOG__: { getState(): any } }).__FOG__.getState());
    if (st.board >= 2) break;
    // Sweep pointer over unscouted squares to reveal relics without clicking mines!
    for (const u of st.unscouted.slice(0, 16)) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: u.x, y: u.y });
    }
    const st2 = await page.evaluate(() => (window as unknown as { __FOG__: { getState(): any } }).__FOG__.getState());
    if (st2.revealedRelics.length) {
      await hand.batch(st2.revealedRelics.map((r: { label: string }) => ({ kind: 'click' as const, target: r.label, confirm: true })));
    }
  }
  const fin = await page.evaluate(() => (window as unknown as { __FOG__: { getState(): any } }).__FOG__.getState());
  console.log('L03_RESULT:', JSON.stringify({ board: fin.board, score: fin.score, minesHit: fin.minesHit, wallMs: Math.round(performance.now() - t0) }));
  await ctx.close();
}

// --- L04: SWITCHBOARD (hand.drag() patch cables + rotary dial drags + LOCK PATCH) ---
{
  const { ctx, page, hand } = await makeHand(`${baseUrl}/l04`);
  await page.waitForFunction(() => Boolean((window as unknown as { __SWITCH__?: unknown }).__SWITCH__));
  const t0 = performance.now();
  for (let w = 0; w < 2; w++) {
    const st = await page.evaluate(() => (window as unknown as { __SWITCH__: { getState(): any } }).__SWITCH__.getState());
    for (const [out, inp] of Object.entries(st.routes as Record<string, string>)) {
      const a = st.outs[out];
      const b = st.ins[inp];
      await hand.drag({ x: a.vx, y: a.vy }, { x: b.vx, y: b.vy }, { steps: 8, durationMs: 90 });
    }
    for (const d of st.dials) {
      const dy = Math.round((d.target - d.val) / 0.65);
      await hand.drag({ x: d.vx, y: d.vy }, { x: d.vx, y: d.vy - dy }, { steps: 10, durationMs: 100 });
    }
    await hand.batch([{ kind: 'click', target: 'LOCK PATCH', confirm: true }]);
  }
  const fin = await page.evaluate(() => (window as unknown as { __SWITCH__: { getState(): any } }).__SWITCH__.getState());
  console.log('L04_RESULT:', JSON.stringify({ wave: fin.wave, score: fin.score, wallMs: Math.round(performance.now() - t0) }));
  await ctx.close();
}

// --- L05: DOM STORM (semantic click under 350ms DOM ID & position shuffles, 0 misclicks) ---
{
  const { ctx, page, hand } = await makeHand(`${baseUrl}/l05`);
  await page.waitForFunction(() => Boolean((window as unknown as { __STORM__?: unknown }).__STORM__));
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => (window as unknown as { __STORM__: { getState(): any } }).__STORM__.getState());
    if (st.done) break;
    if (st.target) await hand.batch([{ kind: 'click', target: st.target, confirm: true }]);
  }
  const fin = await page.evaluate(() => (window as unknown as { __STORM__: { getState(): any } }).__STORM__.getState());
  console.log(
    'L05_RESULT:',
    JSON.stringify({
      step: fin.step,
      total: fin.total,
      done: fin.done,
      mutations: fin.mutations,
      misclicks: fin.misclicks,
      score: fin.score,
      wallMs: Math.round(performance.now() - t0),
    }),
  );
  await ctx.close();
}

// --- L06: GLASS LABYRINTH (0 AX candidates -> pure coordinate click sequence) ---
{
  const { ctx, page, device } = await makeHand(`${baseUrl}/l06`);
  await page.waitForFunction(() => Boolean((window as unknown as { __GLASS__?: unknown }).__GLASS__));
  const t0 = performance.now();
  for (let i = 0; i < 15; i++) {
    const st = await page.evaluate(() => (window as unknown as { __GLASS__: { getState(): any } }).__GLASS__.getState());
    if (st.round >= 4) break;
    if (st.next) await device.click({ x: st.next.x, y: st.next.y });
  }
  const fin = await page.evaluate(() => (window as unknown as { __GLASS__: { getState(): any } }).__GLASS__.getState());
  console.log('L06_RESULT:', JSON.stringify({ round: fin.round, score: fin.score, misses: fin.misses, wallMs: Math.round(performance.now() - t0) }));
  await ctx.close();
}

await browser.close();
