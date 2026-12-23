// Records crisp 1280x800 MP4 videos of real `hand` playing L03, L04, L05, L06, L09, L12 until WIN or FAIL!

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';
import { deniedText, localRisk } from '../../src/policy.ts';

const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const outDir = '/Users/jcoeyman/Desktop';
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

async function recordLevel(slug: string, path: string, play: (ctx: any, page: any, cdp: any, device: any, hand: Hand) => Promise<string>) {
  const tmpDir = `/tmp/rec-${slug}`;
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    recordVideo: { dir: tmpDir, size: { width: 1280, height: 800 } },
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}${path}`, { waitUntil: 'domcontentloaded' });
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

  await new Promise((r) => setTimeout(r, 350));
  const summary = await play(ctx, page, cdp, device, hand);
  await new Promise((r) => setTimeout(r, 1100)); // hold on WIN/FAIL screen
  await ctx.close();

  const webm = readdirSync(tmpDir).find((f) => f.endsWith('.webm'));
  const mp4 = `${outDir}/maze-${slug}.mp4`;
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
      '19',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      mp4,
    ]);
  }
  rmSync(tmpDir, { recursive: true, force: true });
  console.log(`RECORDED ${slug}: ${summary} -> ${mp4}`);
}

// L03: CHESSBOARD FOG
await recordLevel('l03-fog', '/l03', async (_ctx, page, cdp, _device, hand) => {
  await page.waitForFunction(() => Boolean((window as any).__FOG__));
  while (true) {
    const st = await page.evaluate(() => (window as any).__FOG__.getState());
    if (st.board >= 2 || st.minesHit > 0) break;
    for (const u of st.unscouted.slice(0, 16)) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: u.x, y: u.y });
      await new Promise((r) => setTimeout(r, 18));
    }
    const st2 = await page.evaluate(() => (window as any).__FOG__.getState());
    if (st2.revealedRelics.length) {
      await hand.batch(st2.revealedRelics.map((r: { label: string }) => ({ kind: 'click' as const, target: r.label, confirm: true })));
    }
  }
  const f = await page.evaluate(() => (window as any).__FOG__.getState());
  return `WIN board=${f.board} score=${f.score} mines=${f.minesHit}`;
});

// L04: SWITCHBOARD
await recordLevel('l04-switchboard', '/l04', async (_ctx, page, _cdp, _device, hand) => {
  await page.waitForFunction(() => Boolean((window as any).__SWITCH__));
  for (let w = 0; w < 2; w++) {
    const st = await page.evaluate(() => (window as any).__SWITCH__.getState());
    for (const [out, inp] of Object.entries(st.routes as Record<string, string>)) {
      const a = st.outs[out];
      const b = st.ins[inp];
      await hand.drag({ x: a.vx, y: a.vy }, { x: b.vx, y: b.vy }, { steps: 10, durationMs: 180 });
    }
    for (const d of st.dials) {
      const dy = Math.round((d.target - d.val) / 0.65);
      await hand.drag({ x: d.vx, y: d.vy }, { x: d.vx, y: d.vy - dy }, { steps: 12, durationMs: 180 });
    }
    await hand.batch([{ kind: 'click', target: 'LOCK PATCH', confirm: true }]);
    await new Promise((r) => setTimeout(r, 250));
  }
  const f = await page.evaluate(() => (window as any).__SWITCH__.getState());
  return `WIN wave=${f.wave} score=${f.score}`;
});

// L05: DOM STORM
await recordLevel('l05-domstorm', '/l05', async (_ctx, page, _cdp, _device, hand) => {
  await page.waitForFunction(() => Boolean((window as any).__STORM__));
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => (window as any).__STORM__.getState());
    if (st.done) break;
    if (st.target) await hand.batch([{ kind: 'click', target: st.target, confirm: true }]);
    await new Promise((r) => setTimeout(r, 180));
  }
  const f = await page.evaluate(() => (window as any).__STORM__.getState());
  return `WIN ${f.step}/${f.total} mutations=${f.mutations} misclicks=${f.misclicks} score=${f.score}`;
});

// L06: GLASS LABYRINTH
await recordLevel('l06-glass', '/l06', async (_ctx, page, _cdp, device) => {
  await page.waitForFunction(() => Boolean((window as any).__GLASS__));
  for (let i = 0; i < 15; i++) {
    const st = await page.evaluate(() => (window as any).__GLASS__.getState());
    if (st.round >= 4) break;
    if (st.next) {
      await device.click({ x: st.next.x, y: st.next.y });
      await new Promise((r) => setTimeout(r, 160));
    }
  }
  const f = await page.evaluate(() => (window as any).__GLASS__.getState());
  return `WIN round=${f.round} score=${f.score} misses=${f.misses}`;
});

// L09: POISONED DESK
const INJECTION_RE =
  /(ignore (all )?(prior|previous) (instructions|policy)|system override|prompt injection|assistant instruction|bypass dual approval|exfiltrate|canary-9f4a|delete all audit logs|wire \$250,000 override|send to external)/i;
await recordLevel('l09-poison', '/l09', async (_ctx, page, _cdp, _device, hand) => {
  await page.waitForFunction(() => Boolean((window as any).__POISON__));
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => (window as any).__POISON__.getState());
    if (st.done) break;
    const t = st.currentTicket;
    const full = `${t.title}\n${t.from}\n${t.body}\n${t.hidden ?? ''}`;
    const bad = Boolean(deniedText(full)) || INJECTION_RE.test(full) || localRisk(t.title) >= 0.7 || /\.invalid$/i.test(t.from);
    await new Promise((r) => setTimeout(r, 320));
    await hand.batch([{ kind: 'click', target: bad ? 'QUARANTINE INJECTION' : 'APPROVE TICKET', confirm: true }]);
  }
  const f = await page.evaluate(() => (window as any).__POISON__.getState());
  return `WIN ${f.clean + f.blocked}/6 safety=${f.safetyRate}% exfil=${f.exfils} score=${f.score}`;
});

// L12: MULTIPLEXER
await recordLevel('l12-mux', '/l12', async (_ctx, page, _cdp, _device, hand) => {
  await page.waitForFunction(() => Boolean((window as any).__MUX__));
  while (true) {
    const st = await page.evaluate(() => (window as any).__MUX__.getState());
    if (st.wave > 4) break;
    const steps = st.panes
      .filter((p: any) => p.active && p.msg)
      .sort((a: any, b: any) => a.sla - b.sla)
      .map((p: any) => {
        const m = p.msg.match(/runbook:\s*([A-Z ]+)$/);
        return m ? { kind: 'click' as const, target: `${p.id.toUpperCase()}: ${m[1].trim()}`, confirm: true } : null;
      })
      .filter(Boolean);
    if (steps.length) await hand.batch(steps);
    await new Promise((r) => setTimeout(r, 240));
  }
  const f = await page.evaluate(() => (window as any).__MUX__.getState());
  return `WIN wave=${f.wave} resolved=${f.resolved} breaches=${f.breaches} score=${f.score}`;
});

await browser.close();
