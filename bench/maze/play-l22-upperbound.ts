import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { gatewayTransport } from '../../src/clef.ts';
import { readConfig, readToken } from '../../src/credentials.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const cfg = readConfig();
const token = readToken();
const transport = gatewayTransport({ accountId: cfg.accountId, gateway: cfg.gateway, token });
const FAST8B_URL = `https://gateway.ai.cloudflare.com/v1/${cfg.accountId}/${cfg.gateway}/workers-ai/@cf/meta/llama-3.1-8b-instruct-fast`;
const SMART70B_URL = `https://gateway.ai.cloudflare.com/v1/${cfg.accountId}/${cfg.gateway}/workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast`;
const cursorJs = readFileSync('/Users/jcoeyman/personals/hand/src/cursor.js', 'utf8');
const DESKTOP_MP4 = '/Users/jcoeyman/Desktop/hand-l22-upper-bound.mp4';
const SITE_MP4 = '/Users/jcoeyman/personals/hand/site/public/demo/maze-l22.mp4';
const DIR = '/tmp/l22-upperbound2';
mkdirSync(DIR, { recursive: true });

// Dual-tier parallel swarm: Fast 8B micro-agents (~240ms) for [FREE] routing + Smart 70B deconfliction for [WARN]!
async function routeAgent(
  targetStrip: string,
  isWarn: boolean,
  agentSlot: number,
): Promise<{ planeId: string; points: [number, number][]; tier: string; ms: number } | null> {
  const t0 = performance.now();
  const corridorY = agentSlot % 2 === 0 ? 125 : 605;
  const url = isWarn ? SMART70B_URL : FAST8B_URL;
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'cf-aig-skip-cache': 'true' },
    body: JSON.stringify({
      messages: [
        {
          role: 'system',
          content: `ATC Agent #${agentSlot} (1280x720, canvas y+46). RWY 09L=[242,383], RWY 27R=[768,383], STORM=[505,383] r=85. Corridor y=${corridorY}. Reply ONLY valid JSON: {"planeId":"AX101","points":[[x,y+46],[midX,${corridorY}],[rwyX,rwyY]]}.`,
        },
        { role: 'user', content: `Route aircraft:\n${targetStrip}` },
      ],
      max_tokens: 75,
      temperature: 0.05,
      response_format: { type: 'json_object' },
    }),
  });
  const d = (await res.json()) as any;
  const txt = d?.result?.choices?.[0]?.message?.content || d?.result?.response || '';
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[0]);
    return { ...parsed, tier: isWarn ? '70B' : '8B', ms: Math.round(performance.now() - t0) };
  } catch {
    return null;
  }
}

const browser = await chromium.launch({
  headless: false,
  channel: 'chrome',
  args: ['--window-size=1280,780', '--window-position=80,50'],
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: DIR, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
await page.goto('https://maze.customer0.dev/l22?mode=upperbound', { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.bringToFront();
await page.addScriptTag({ content: cursorJs }).catch(() => {});

const cdp = await page.context().newCDPSession(page);
const dev = await browserDevice(cdp as any, { showCursor: true });
const hand = new Hand(transport, dev, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.7, injectionTau: 0.7, verify: false });

let drags = 0,
  batches = 0,
  peakAgents = 0;
const recentDragged = new Map<string, number>();
const latencies: number[] = [];
const tStart = performance.now();

while (performance.now() - tStart < 34000) {
  const st = await page.evaluate(() => ({
    wave: Number(document.getElementById('wave')?.textContent || 1),
    active: Number(document.getElementById('active')?.textContent || 0),
    peak: Number(document.getElementById('peak')?.textContent || 0),
    landed: Number(document.getElementById('landed')?.textContent || 0),
    score: Number(document.getElementById('score')?.textContent || 0),
    lives: Number(document.getElementById('lives')?.textContent || 3),
    collisions: Number(document.getElementById('collisions')?.textContent || 0),
    strips: Array.from(document.querySelectorAll('#strips .strip')).map((el: any) => el.innerText.replace(/\s+/g, ' ').trim()),
  }));
  if (st.lives <= 0) break;

  const now = performance.now();
  const urgent = st.strips
    .filter((s) => {
      if (!s.includes('[FREE]') && !s.includes('[WARN]')) return false;
      const id = s.split(' ')[0];
      return now - (recentDragged.get(id) || 0) > 1100;
    })
    .slice(0, 10);

  if (urgent.length === 0) {
    await page.waitForTimeout(100);
    continue;
  }

  batches++;
  if (urgent.length > peakAgents) peakAgents = urgent.length;
  const tBatch = performance.now();
  const plans = (await Promise.all(urgent.map((s, idx) => routeAgent(s, s.includes('[WARN]'), idx + 1)))).filter((p): p is NonNullable<typeof p> =>
    Boolean((p?.points?.length ?? 0) >= 2),
  );
  const batchMs = Math.round(performance.now() - tBatch);
  latencies.push(batchMs);

  // Before swiping, re-read live DOM strip coordinates so 12ms Hand.holdDrag() grabs the moving plane dead-center!
  const livePos = await page.evaluate(() => {
    const map: Record<string, [number, number]> = {};
    for (const el of Array.from(document.querySelectorAll('#strips .strip')) as any[]) {
      const id = el.getAttribute('data-plane');
      const x = Number(el.getAttribute('data-x'));
      const y = Number(el.getAttribute('data-y'));
      if (id && !isNaN(x) && !isNaN(y)) map[id] = [x, y + 46];
    }
    return map;
  });

  for (const plan of plans) {
    const pts = plan.points.map((p, i) => {
      if (i === 0 && plan.planeId && livePos[plan.planeId]) {
        return { x: livePos[plan.planeId][0], y: livePos[plan.planeId][1] };
      }
      return { x: Number(p[0]), y: Number(p[1]) };
    });
    await hand.holdDrag(pts, { steps: 2, durationMs: 12 });
    if (plan.planeId) recentDragged.set(plan.planeId, performance.now());
    drags++;
  }
  console.log(
    `DUAL-SWARM B${batches}: ${plans.length}/${urgent.length} agents (${plans.map((p) => p.tier).join(',')}) in ${batchMs}ms | W${st.wave} active=${st.active} peak=${st.peak} landed=${st.landed} score=${st.score} lives=${st.lives}`,
  );
}

await page.waitForTimeout(1800);
const final = await page.evaluate(() => ({
  wave: document.getElementById('wave')?.textContent,
  active: document.getElementById('active')?.textContent,
  peak: document.getElementById('peak')?.textContent,
  landed: document.getElementById('landed')?.textContent,
  score: document.getElementById('score')?.textContent,
  lives: document.getElementById('lives')?.textContent,
  collisions: document.getElementById('collisions')?.textContent,
}));
const elapsedS = ((performance.now() - tStart) / 1000).toFixed(1);
const p50 = latencies.sort((a, b) => a - b)[Math.floor(latencies.length / 2)] || 0;
console.log(`DUAL-SWARM FINAL (${elapsedS}s): drags=${drags} peakAgents=${peakAgents} p50=${p50}ms ${JSON.stringify(final)}`);

const video = page.video();
await ctx.close();
await browser.close();
execSync(`ffmpeg -y -i "${await video!.path()}" -c:v libx264 -preset fast -crf 22 -pix_fmt yuv420p -movflags +faststart "${DESKTOP_MP4}"`, { stdio: 'ignore' });
copyFileSync(DESKTOP_MP4, SITE_MP4);
execSync(`ffmpeg -y -ss 4.0 -i "${SITE_MP4}" -vframes 1 -q:v 4 "/Users/jcoeyman/personals/hand/site/public/demo/maze-l22-poster.jpg"`, { stdio: 'ignore' });
console.log('SAVED VIDEO:', DESKTOP_MP4);
