import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Cdp } from '../../src/devices/browser.ts';

const { browserDevice } = (await import(process.env.HAND_DEVICE_MODULE ?? '../../src/devices/browser.ts')) as typeof import('../../src/devices/browser.ts');

const ORIGIN = process.env.HAND_MAZE_ORIGIN ?? 'https://maze.customer0.dev';
const OUT = process.env.HAND_OUT ?? new URL('./l24-aim-results.json', import.meta.url).pathname;
const TARGETS = 30;
const ROUNDS = Number(process.env.HAND_REPEATS ?? 3);
type Arm = { id: string; model?: 'granite' | '8b'; format?: 'ril' | 'json' };
const only = process.env.HAND_ARMS?.split(',');
const ALL_ARMS: Arm[] = [
  { id: 'code-only' },
  { id: 'granite-ril', model: 'granite', format: 'ril' },
  { id: 'granite-json', model: 'granite', format: 'json' },
  { id: 'llama8b-ril', model: '8b', format: 'ril' },
  { id: 'llama8b-json', model: '8b', format: 'json' },
];
const ARMS = ALL_ARMS.filter((arm) => !only || only.includes(arm.id));
const round = (n: number) => Number(n.toFixed(1));
const mean = (v: number[]) => (v.length ? round(v.reduce((a, b) => a + b, 0) / v.length) : null);
const median = (v: number[]) => (v.length ? round([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number) : null);

async function run(arm: Arm) {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.goto(`${ORIGIN}/l24`, { waitUntil: 'domcontentloaded' });
    const device = await browserDevice((await page.context().newCDPSession(page)) as unknown as Cdp);
    const turnMs: number[] = [];
    const tokens: number[] = [];
    const edgeMs: number[] = [];
    const errors: string[] = [];
    let firstOutline = '';
    for (let i = 0; i < TARGETS; i++) {
      const start = performance.now();
      const controls = await device.candidates();
      firstOutline ||= controls.map((c) => `${c.id} ${c.role} "${c.name}"`).join('\n');
      let pick = controls.find((c) => /^Target \d+$/.test(c.name));
      if (arm.model) {
        const outline = controls.map((c) => `${c.id} ${c.role} "${c.name}"`).join('\n');
        const response = await fetch(`${ORIGIN}/api/ril-aim`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ outline, model: arm.model, format: arm.format }),
        });
        const reply = (await response.json()) as { raw?: string; ref?: string | null; completionTokens?: number | null; edgeMs?: number; error?: string };
        pick = controls.find((c) => c.id === reply.ref);
        if (!pick) errors.push(String(reply.error ?? reply.raw).slice(0, 120));
        if (typeof reply.completionTokens === 'number') tokens.push(reply.completionTokens);
        if (typeof reply.edgeMs === 'number') edgeMs.push(reply.edgeMs);
      }
      if (pick) await device.click({ x: Math.round(pick.x + pick.w / 2), y: Math.round(pick.y + pick.h / 2) });
      turnMs.push(performance.now() - start);
    }
    const hud = await page.evaluate(() => Object.fromEntries(['hits', 'mean', 'median', 'misses'].map((id) => [id, document.getElementById(id)?.textContent])));
    return { hud, turnMs, tokens, edgeMs, errors, firstOutline };
  } finally {
    await browser.close();
  }
}

const collected = ARMS.map((arm) => ({ arm, runs: [] as Awaited<ReturnType<typeof run>>[] }));
for (let i = 0; i < ROUNDS; i++) for (const entry of i % 2 ? [...collected].reverse() : collected) entry.runs.push(await run(entry.arm));
const results = collected.map(({ arm, runs }) => ({
  arm: arm.id,
  hits: `${runs.reduce((sum, r) => sum + Number.parseInt(r.hud.hits ?? '0', 10), 0)} / ${TARGETS * ROUNDS}`,
  turnMeanMs: mean(runs.flatMap((r) => r.turnMs)),
  turnMedianMs: median(runs.flatMap((r) => r.turnMs)),
  edgeMedianMs: median(runs.flatMap((r) => r.edgeMs)),
  completionTokensMean: mean(runs.flatMap((r) => r.tokens)),
  hud: runs.map((r) => r.hud),
  firstOutline: runs[0]?.firstOutline,
  errors: runs.flatMap((r) => r.errors).slice(0, 5),
}));
const body = {
  generatedAt: new Date().toISOString(),
  origin: ORIGIN,
  targets: TARGETS,
  rounds: ROUNDS,
  perception: 'accessibility tree, not screenshots; not comparable to FlashCUA or Skydive Aim Trainer times',
  results,
};
const receiptSha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
writeFileSync(OUT, `${JSON.stringify({ ...body, receiptSha256 }, null, 2)}\n`);
for (const { hud, ...row } of results) console.log(JSON.stringify(row));
console.log('sha256', receiptSha256);
