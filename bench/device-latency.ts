import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { browserCandidates, browserDevice, viewportOf } from '../src/devices/browser.ts';
import { cdp } from './browser.ts';
import { close, open, specKey, specs } from './lib.ts';

const REPS = Number(process.env.HAND_LATENCY_REPS ?? 15);
const WARMUP = 2;
const run = process.env.HAND_RUN ?? `latency-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
const screens = specs().slice(0, Number(process.env.HAND_SCREENS ?? 24));

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};
const round = (n: number) => Math.round(n * 100) / 100;

interface Row {
  screen: string;
  candidates: number;
  digest: string;
  outlineMedianMs: number;
  outlineP95Ms: number;
  settleMedianMs: number;
  settleP95Ms: number;
  changedSettleMedianMs: number;
  changedSettleP95Ms: number;
}

const rows: Row[] = [];
const allOutline: number[] = [];
const allSettle: number[] = [];
const allChanged: number[] = [];
const MUTATE = `(() => { const b = document.createElement('button'); b.id = '__hand_latency_probe'; b.textContent = 'latency probe'; b.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:2147483647'; document.body.append(b); })()`;
const UNMUTATE = `document.getElementById('__hand_latency_probe')?.remove()`;
for (const spec of screens) {
  const page = await open(spec);
  const session = await cdp(page);
  const device = await browserDevice(session);
  const outline: number[] = [];
  const settle: number[] = [];
  const changed: number[] = [];
  let digest = '';
  let count = 0;
  for (let i = 0; i < WARMUP + REPS; i++) {
    const t0 = performance.now();
    const cands = await browserCandidates(session, await viewportOf(session));
    const t1 = performance.now();
    await device.candidates();
    const t1b = performance.now();
    await device.settle();
    const t2 = performance.now();
    await session.send('Runtime.evaluate', { expression: MUTATE });
    const t3 = performance.now();
    await device.settle();
    const t4 = performance.now();
    await session.send('Runtime.evaluate', { expression: UNMUTATE });
    await device.candidates();
    const key = createHash('sha256')
      .update(JSON.stringify(cands.map((c) => [c.id, c.role, c.name, Math.round(c.x), Math.round(c.y), Math.round(c.w), Math.round(c.h)])))
      .digest('hex')
      .slice(0, 16);
    if (digest && key !== digest) throw new Error(`${specKey(spec)}: candidate list changed between reps`);
    digest = key;
    count = cands.length;
    if (i < WARMUP) continue;
    outline.push(t1 - t0);
    settle.push(t2 - t1b);
    changed.push(t4 - t3);
  }
  allOutline.push(...outline);
  allSettle.push(...settle);
  allChanged.push(...changed);
  rows.push({
    screen: specKey(spec),
    candidates: count,
    digest,
    outlineMedianMs: round(pct(outline, 0.5)),
    outlineP95Ms: round(pct(outline, 0.95)),
    settleMedianMs: round(pct(settle, 0.5)),
    settleP95Ms: round(pct(settle, 0.95)),
    changedSettleMedianMs: round(pct(changed, 0.5)),
    changedSettleP95Ms: round(pct(changed, 0.95)),
  });
  console.log(
    `${specKey(spec)}: ${count} candidates, outline p50 ${pct(outline, 0.5).toFixed(1)} ms, no-op settle p50 ${pct(settle, 0.5).toFixed(1)} ms, changed settle p50 ${pct(changed, 0.5).toFixed(1)} ms`,
  );
  await page.context().close();
}
await close();

const summary = {
  run,
  reps: REPS,
  screens: rows.length,
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
  outlineMedianMs: round(pct(allOutline, 0.5)),
  outlineP95Ms: round(pct(allOutline, 0.95)),
  settleMedianMs: round(pct(allSettle, 0.5)),
  settleP95Ms: round(pct(allSettle, 0.95)),
  changedSettleMedianMs: round(pct(allChanged, 0.5)),
  changedSettleP95Ms: round(pct(allChanged, 0.95)),
  candidateDigest: createHash('sha256')
    .update(rows.map((r) => `${r.screen}:${r.digest}`).join('\n'))
    .digest('hex'),
  rows,
};
const dir = `bench/runs/${run}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/latency.json`, `${JSON.stringify(summary, null, 2)}\n`);
console.log(
  `\n${rows.length} screens x ${REPS} reps: outline p50 ${summary.outlineMedianMs} ms p95 ${summary.outlineP95Ms} ms; no-op settle p50 ${summary.settleMedianMs} ms p95 ${summary.settleP95Ms} ms; changed settle p50 ${summary.changedSettleMedianMs} ms p95 ${summary.changedSettleP95Ms} ms; digest ${summary.candidateDigest.slice(0, 16)}`,
);
console.log(`wrote ${dir}/latency.json`);
