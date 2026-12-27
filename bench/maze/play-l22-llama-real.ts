import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { gatewayTransport } from '../../src/clef.ts';
import { readConfig, readToken } from '../../src/credentials.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const cfg = readConfig();
const token = readToken();
const transport = gatewayTransport({ accountId: cfg.accountId, gateway: cfg.gateway, token });
const GW_URL = `https://gateway.ai.cloudflare.com/v1/${cfg.accountId}/${cfg.gateway}/workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast`;
const cursorJs = readFileSync('/Users/jcoeyman/personals/hand/src/cursor.js', 'utf8');
const OUT = '/Users/jcoeyman/personals/hand/site/public/demo';
const DIR = '/tmp/l22-turbo';
mkdirSync(DIR, { recursive: true });

async function askLlama(freeStrips: string): Promise<{ planeId: string; points: [number, number][] } | null> {
  const res = await fetch(GW_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'cf-aig-skip-cache': 'true' },
    body: JSON.stringify({
      messages: [
        {
          role: 'system',
          content:
            'Fast ATC controller on 1280x720 screen. Canvas starts at y=46. RWY 09L=[242,383], RWY 27R=[768,383], STORM=[505,383] r=85. Reply ONLY JSON: {"planeId":"AX101","points":[[x,y+46],[midX,midY],[rwyX,rwyY]]}. Dodge storm by curving y<160 or y>560.',
        },
        {
          role: 'user',
          content: `Pick ONE [FREE] aircraft and return its 3-point path to its target runway:\n${freeStrips}`,
        },
      ],
      max_tokens: 110,
      temperature: 0.1,
    }),
  });
  const d = (await res.json()) as any;
  const txt = d?.result?.choices?.[0]?.message?.content || '';
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--headless=new', '--use-gl=angle', '--use-angle=metal'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: DIR, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
await page.goto('https://maze.customer0.dev/l22', { waitUntil: 'domcontentloaded', timeout: 20000 });
await page.addScriptTag({ content: cursorJs }).catch(() => {});

const cdp = await page.context().newCDPSession(page);
const dev = await browserDevice(cdp as any, { showCursor: true });
const hand = new Hand(transport, dev, { model: 'clef-2', method: 'ax_text', tau: 0.5, riskTau: 0.7, injectionTau: 0.7, verify: false });

let drags = 0;
const tStart = performance.now();
let turn = 0;
while (performance.now() - tStart < 26000 && drags < 24) {
  const st = await page.evaluate(() => ({
    wave: Number(document.getElementById('wave')?.textContent || 1),
    landed: Number(document.getElementById('landed')?.textContent || 0),
    score: Number(document.getElementById('score')?.textContent || 0),
    lives: Number(document.getElementById('lives')?.textContent || 3),
    collisions: Number(document.getElementById('collisions')?.textContent || 0),
    strips: Array.from(document.querySelectorAll('#strips .strip')).map((el: any) => el.innerText.replace(/\s+/g, ' ').trim()),
  }));
  if (st.lives <= 0 || st.wave >= 5) break;

  const free = st.strips.filter((s) => s.includes('[FREE]'));
  if (free.length === 0) {
    await page.waitForTimeout(250);
    continue;
  }
  turn++;
  const t0 = performance.now();
  const plan = await askLlama(free.join('\n'));
  const ms = Math.round(performance.now() - t0);
  if (plan?.points && plan.points.length >= 2) {
    const pts = plan.points.map((p) => ({ x: Number(p[0]), y: Number(p[1]) }));
    await hand.holdDrag(pts, { steps: 3, durationMs: 40 });
    drags++;
    console.log(
      `T${turn} (${ms}ms): Hand.holdDrag(40ms) ${plan.planeId} ${JSON.stringify(plan.points)} | W${st.wave} landed=${st.landed} score=${st.score} lives=${st.lives}`,
    );
  }
}

await page.waitForTimeout(2500);
const final = await page.evaluate(() => ({
  wave: document.getElementById('wave')?.textContent,
  landed: document.getElementById('landed')?.textContent,
  score: document.getElementById('score')?.textContent,
  lives: document.getElementById('lives')?.textContent,
  collisions: document.getElementById('collisions')?.textContent,
}));
console.log(`TURBO L22 FINAL (${Math.round(performance.now() - tStart)}ms): drags=${drags} ${JSON.stringify(final)}`);
const video = page.video();
await ctx.close();
await browser.close();
execSync(`ffmpeg -y -i "${await video!.path()}" -c:v libx264 -preset fast -crf 24 -pix_fmt yuv420p -movflags +faststart "${OUT}/maze-l22.mp4"`, {
  stdio: 'ignore',
});
execSync(`ffmpeg -y -ss 2.5 -i "${OUT}/maze-l22.mp4" -vframes 1 -q:v 4 "${OUT}/maze-l22-poster.jpg"`, { stdio: 'ignore' });
