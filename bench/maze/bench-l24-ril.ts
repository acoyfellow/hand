import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { browserDevice } from "../../src/devices/browser.ts";

async function runArm(mode: "ril-granite" | "ril-8b" | "hand-ax-local") {
  const browser = await chromium.launch({ headless: true, channel: "chrome", args: ["--headless=new"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.goto("https://maze.customer0.dev/l24", { waitUntil: "domcontentloaded", timeout: 20000 });
  const cdp = await page.context().newCDPSession(page);
  const dev = await browserDevice(cdp as any);

  const reactions: number[] = [];
  for (let i = 0; i < 30; i++) {
    const t0 = performance.now();
    if (mode === "hand-ax-local") {
      // Pure local Hand AX resolve + CDP click (zero cloud RTT — measures Hand's native reaction floor!)
      const cands = await dev.candidates();
      const t = cands.find((c) => /^Target \d+/.test(c.name));
      if (t) {
        const b = (t as any).box ?? (t as any).bounds ?? t;
        await dev.click({ x: Math.round((b.x ?? 0) + (b.w ?? b.width ?? 0) / 2), y: Math.round((b.y ?? 0) + (b.h ?? b.height ?? 0) / 2) });
      }
    } else {
      // Zero-pipelining LLM-in-the-loop using compact <10-token RIL syntax ("c <x> <y>")!
      const outline = await page.evaluate(() => {
        const el = document.getElementById("target");
        const r = document.getElementById("arena")!.getBoundingClientRect();
        return `${el?.getAttribute("aria-label") || ""} offsetY=${Math.round(r.top)}`;
      });
      const res = await fetch("https://maze.customer0.dev/api/ril-aim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ outline, model: mode === "ril-8b" ? "8b" : "granite" }),
      });
      const d = (await res.json()) as any;
      if (typeof d?.x === "number" && typeof d?.y === "number") {
        await dev.click({ x: d.x, y: d.y + 46 });
      }
    }
    reactions.push(Math.round(performance.now() - t0));
  }

  const hud = await page.evaluate(() => ({
    hits: document.getElementById("hits")?.textContent,
    mean: document.getElementById("mean")?.textContent,
    median: document.getElementById("median")?.textContent,
    misses: document.getElementById("misses")?.textContent,
  }));
  await browser.close();
  const sorted = [...reactions].sort((a, b) => a - b);
  return {
    arm: mode,
    hud,
    clientMeanMs: Math.round(reactions.reduce((a, b) => a + b, 0) / reactions.length),
    clientMedianMs: sorted[Math.floor(sorted.length / 2)],
  };
}

const results = [
  await runArm("hand-ax-local"),
  await runArm("ril-granite"),
];
const sha = createHash("sha256").update(JSON.stringify(results)).digest("hex");
writeFileSync("l24-aim-results.json", JSON.stringify({ generatedAt: new Date().toISOString(), results, receiptSha256: sha }, null, 2));
console.log("L24_RESULTS:", JSON.stringify(results));
console.log("SHA256:", sha);
