import { chromium } from "playwright";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { Hand } from "../../src/hand.ts";
import { browserDevice } from "../../src/devices/browser.ts";
import { gatewayTransport } from "../../src/clef.ts";
import { readConfig, readToken } from "../../src/credentials.ts";

const cfg = readConfig();
const token = readToken();
const transport = gatewayTransport({ accountId: cfg.accountId, gateway: cfg.gateway, token });
const GW_URL = `https://gateway.ai.cloudflare.com/v1/${cfg.accountId}/${cfg.gateway}/workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast`;
const cursorJs = readFileSync("/Users/jcoeyman/personals/hand/src/cursor.js", "utf8");
const OUT = "/Users/jcoeyman/personals/hand/site/public/demo";
const DIR = "/tmp/l22-llama-real";
mkdirSync(DIR, { recursive: true });

async function askLlama(stripsText: string, routed: string[]): Promise<{ planeId: string; points: [number, number][] } | null> {
  const res = await fetch(GW_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "cf-aig-skip-cache": "true" },
    body: JSON.stringify({
      messages: [
        {
          role: "system",
          content: "You are an ATC pilot controlling a 1280x720 browser screen. Canvas starts at y=46. RWY 09L is at [242,383]. RWY 27R is at [768,383]. NO-FLY STORM is at center [505,383] radius 85. Reply ONLY with compact JSON: {\"planeId\":\"AX101\",\"points\":[[startX,startY],[midX,midY],[rwyX,rwyY]]}. Note: startY MUST be planeY + 46! Midpoint MUST curve above y=170 or below y=560 to dodge the storm.",
        },
        {
          role: "user",
          content: `Already routed: ${routed.join(", ") || "none"}.\nPick ONE unrouted aircraft from these live flight strips and return its 3-point drag path to its target runway:\n${stripsText}`,
        },
      ],
      max_tokens: 140,
      temperature: 0.1,
    }),
  });
  const d = (await res.json()) as any;
  const txt = d?.result?.choices?.[0]?.message?.content || d?.result?.response || "";
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

const browser = await chromium.launch({
  headless: true,
  channel: "chrome",
  args: ["--headless=new", "--use-gl=angle", "--use-angle=metal"],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: DIR, size: { width: 1280, height: 720 } } });
const page = await ctx.newPage();
await page.goto("https://maze.customer0.dev/l22", { waitUntil: "domcontentloaded", timeout: 20000 });
await page.addScriptTag({ content: cursorJs }).catch(() => {});

const cdp = await page.context().newCDPSession(page);
const dev = await browserDevice(cdp as any, { showCursor: true });
const hand = new Hand(transport, dev, { model: "clef-2", method: "ax_text", tau: 0.5, riskTau: 0.7, injectionTau: 0.7, verify: false });

const routed: string[] = [];
let drags = 0;
for (let turn = 1; turn <= 6; turn++) {
  const st = await page.evaluate(() => ({
    wave: document.getElementById("wave")?.textContent || "1",
    landed: document.getElementById("landed")?.textContent || "0",
    score: document.getElementById("score")?.textContent || "0",
    lives: document.getElementById("lives")?.textContent || "3",
    collisions: document.getElementById("collisions")?.textContent || "0",
    strips: Array.from(document.querySelectorAll("#strips .strip")).map((el: any) => el.innerText.replace(/\s+/g, " ").trim()).join("\n"),
  }));
  if (Number(st.lives) <= 0 || Number(st.wave) >= 3) break;
  const t0 = performance.now();
  const plan = await askLlama(st.strips, routed);
  const ms = Math.round(performance.now() - t0);
  if (plan?.points && plan.points.length >= 2) {
    const pts = plan.points.map((p) => ({ x: Number(p[0]), y: Number(p[1]) }));
    await hand.holdDrag(pts);
    drags++;
    if (plan.planeId) routed.push(plan.planeId);
    console.log(`T${turn} (${ms}ms): Hand.holdDrag ${plan.planeId} ${JSON.stringify(plan.points)} | wave=${st.wave} landed=${st.landed} score=${st.score} lives=${st.lives}`);
  }
}
for (let w = 0; w < 24; w++) {
  const cur = await page.evaluate(() => ({ w: +(document.getElementById("wave")?.textContent||1), l: +(document.getElementById("landed")?.textContent||0), lv: +(document.getElementById("lives")?.textContent||0) }));
  if (cur.w >= 2 || cur.l >= 4 || cur.lv <= 0) break;
  await page.waitForTimeout(500);
}
const final = await page.evaluate(() => ({
  wave: document.getElementById("wave")?.textContent,
  landed: document.getElementById("landed")?.textContent,
  score: document.getElementById("score")?.textContent,
  lives: document.getElementById("lives")?.textContent,
  collisions: document.getElementById("collisions")?.textContent,
}));
console.log(`REAL LLAMA+HAND L22 FINAL: drags=${drags} ${JSON.stringify(final)}`);
const video = page.video();
await ctx.close();
await browser.close();
execSync(`ffmpeg -y -i "${await video!.path()}" -c:v libx264 -preset fast -crf 24 -pix_fmt yuv420p -movflags +faststart "${OUT}/maze-l22.mp4"`, { stdio: "ignore" });
execSync(`ffmpeg -y -ss 2.5 -i "${OUT}/maze-l22.mp4" -vframes 1 -q:v 4 "${OUT}/maze-l22-poster.jpg"`, { stdio: "ignore" });
