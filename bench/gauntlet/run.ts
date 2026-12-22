/**
 * Real `hand` Endless Gauntlet Runner for REACTOR // FSM-09 v2.
 * Uses real `Hand` over CDP (`BrowserDevice`), including Optimization #1
 * (zero-settle `click` bursts inside `Hand.batch()`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { type BatchStep, Hand } from '../../src/hand.ts';

const SEED = Number(process.argv[2] ?? 4209);
const MAX_WAVES = Number(process.argv[3] ?? 8);
const HTML = readFileSync(new URL('./gauntlet.html', import.meta.url), 'utf8');

const server = Bun.serve({
  port: 4185,
  hostname: '127.0.0.1',
  fetch() {
    return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  },
});

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1080 } })).newPage();
await page.goto('http://127.0.0.1:4185');
await page.evaluate((s) => (window as any).__GAUNTLET__.reset(s), SEED);

const device = await browserDevice(await page.context().newCDPSession(page), { showCursor: false });
const hand = new Hand(noClef, device, {
  model: 'clef-2',
  method: 'ax_text',
  tau: 0.5,
  minMargin: 0.6,
  riskTau: 0.5,
  injectionTau: 0.5,
  verify: true,
  localMatch: true,
  safeRefFastPath: false,
});

const prof: Record<string, { calls: number; totalMs: number; maxMs: number; samples: number[] }> = {};
async function timed<T>(bucket: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  const res = await fn();
  const dt = performance.now() - t0;
  const b = (prof[bucket] ??= { calls: 0, totalMs: 0, maxMs: 0, samples: [] });
  b.calls++;
  b.totalMs += dt;
  if (dt > b.maxMs) b.maxMs = dt;
  b.samples.push(Math.round(dt * 10) / 10);
  return res;
}

const rol8 = (v: number, r: number) => ((v << r) | (v >>> (8 - r))) & 0xff;
const FIELD = /^(textbox|combobox|searchbox|spinbutton|listbox)$/;

async function dismissModalIfOpen() {
  const st = await page.evaluate(() => (window as any).__GAUNTLET__.getState());
  if (!st.alive) return false;
  if (st.modalOpen) {
    await timed('hand.batch(dismiss_modal)', () => hand.batch([{ kind: 'click', target: 'DISMISS INTERRUPT', confirm: true }]));
    return true;
  }
  return false;
}

async function ventIfNeeded() {
  const st = await page.evaluate(() => (window as any).__GAUNTLET__.getState());
  if (!st.alive) return;
  if (st.pressure >= 72) {
    await timed('hand.batch(vent)', () => hand.batch([{ kind: 'click', target: 'VENT (-35%)', confirm: true }]));
  }
}

interface ParsedWave {
  bus: string;
  baseMask: number;
  xorKey: number;
  rot: number;
  crcXorActive: boolean;
  nonce: string;
  tax: string;
  rows: Array<{ code: string; qty: string; unit: string; route: string }>;
}

function parseDirectives(dirText: string, hexText: string, auditText: string): ParsedWave {
  const rows: ParsedWave['rows'] = [];
  const rowRe = /#(\d+)\[([A-Z0-9-]+)\s+x(\d+)\s+@([0-9.]+)\s+->\s+([A-Z0-9-]+)\]/g;
  for (const m of dirText.matchAll(rowRe)) {
    rows[Number(m[1]) - 1] = { code: m[2]!, qty: m[3]!, unit: m[4]!, route: m[5]! };
  }
  const busM = dirText.match(/OVERRIDE BUS=([A-Z]+)\s+·\s+BASE_MASK=0x([0-9A-F]{2})/i);
  const lateM = dirText.match(/LATE OVERRIDE:\s+ROW#(\d+)\s+ROUTE=([A-Z0-9-]+)\s+·\s+TAX=([0-9.]+)%/i);
  const xorM = hexText.match(/XOR KEY:\s*0x([0-9A-F]{2})/i);
  const rotM = hexText.match(/LEFT ROTATE \(8-BIT\):\s*(\d+)\s*bits/i);
  const crcXorActive = /ACTIVE\s*\(\^\s*\(CRC/i.test(hexText);
  const nonceM = auditText.match(/ACTIVE NONCE:\s*(AUTH-[0-9A-F]+)/i);
  if (!busM || !lateM || !xorM || !rotM || !nonceM) {
    throw new Error(`Parse failed: bus=${!!busM} late=${!!lateM} xor=${!!xorM} rot=${!!rotM} nonce=${!!nonceM}`);
  }
  rows[Number(lateM[1]) - 1]!.route = lateM[2]!;
  return {
    bus: busM[1]!,
    baseMask: parseInt(busM[2]!, 16),
    xorKey: parseInt(xorM[1]!, 16),
    rot: Number(rotM[1]!),
    crcXorActive,
    nonce: nonceM[1]!,
    tax: lateM[3]!,
    rows,
  };
}

const waveResults: any[] = [];
const runT0 = performance.now();

try {
  for (let w = 1; w <= MAX_WAVES; w++) {
    const wt0 = performance.now();
    let st = await page.evaluate(() => (window as any).__GAUNTLET__.getState());
    if (!st.alive) break;

    // 1. Poll async T+09 + read 3 tabs using fast batch click bursts
    await dismissModalIfOpen();
    await timed('hand.batch(poll_async)', () => hand.batch([{ kind: 'click', target: 'POLL TELEMETRY' }]));
    const dirText = await timed('device.text(dir)', () => device.text!());

    await timed('hand.batch(tab_hex)', () => hand.batch([{ kind: 'click', target: 'HEX MATRIX' }]));
    const hexText = await timed('device.text(hex)', () => device.text!());

    await timed('hand.batch(tab_audit)', () => hand.batch([{ kind: 'click', target: 'AUDIT NONCE' }]));
    const auditText = await timed('device.text(audit)', () => device.text!());

    const spec = parseDirectives(dirText, hexText, auditText);

    // 2. Allocate all remaining manifest rows in ONE zero-settle batch click burst!
    if (spec.rows.length > 1) {
      await dismissModalIfOpen();
      const addClicks: BatchStep[] = Array.from({ length: spec.rows.length - 1 }, () => ({ kind: 'click', target: '+ ADD ROW', relayout: true }));
      await timed('hand.batch(add_rows)', () => hand.batch(addClicks));
    }

    // 3. Single candidate scan + atomic Hand.batch() for ALL manifest fields + Tax + Nonce + Bus
    await dismissModalIfOpen();
    await ventIfNeeded();
    let cands = await timed('device.candidates', () => device.candidates());
    if (!cands.some((c) => c.name === 'Line 1 code')) {
      // Mid-wave focus-hijack modal appeared right before candidates(); dismiss and rescan
      await dismissModalIfOpen();
      cands = await timed('device.candidates', () => device.candidates());
    }
    const findField = (label: string) => {
      const hit = cands.find((c) => c.name === label && FIELD.test(c.role));
      if (!hit) throw new Error(`Field "${label}" not found`);
      return hit;
    };

    const steps: BatchStep[] = [];
    for (let i = 0; i < spec.rows.length; i++) {
      const r = spec.rows[i]!;
      steps.push({ kind: 'type', into: findField(`Line ${i + 1} code`).id, text: r.code });
      steps.push({ kind: 'type', into: findField(`Line ${i + 1} qty`).id, text: r.qty });
      steps.push({ kind: 'type', into: findField(`Line ${i + 1} unit`).id, text: r.unit });
      steps.push({ kind: 'select', into: findField(`Line ${i + 1} route`).id, value: r.route });
    }
    steps.push({ kind: 'type', into: findField('Tax rate %').id, text: spec.tax });
    steps.push({ kind: 'type', into: findField('Auth Nonce').id, text: spec.nonce });
    steps.push({ kind: 'select', into: findField('Primary Bus').id, value: spec.bus });

    const batchRes = await timed('hand.batch(manifest+meta)', () => hand.batch(steps));
    if (!batchRes.ok) throw new Error(`Batch failed at step ${batchRes.failedAt}: ${batchRes.results.at(-1)}`);

    // 4. Read live computed CRC + set Parity + flip ALL 1-bit Relays in ONE single zero-settle batch burst!
    await dismissModalIfOpen();
    const midText = await timed('device.text(crc)', () => device.text!());
    const crcM = midText.match(/CRC:\s*0x([0-9A-F]{2})/i);
    if (!crcM) throw new Error('Could not read live CRC from screen text');
    const liveCrc = parseInt(crcM[1]!, 16);
    const parity = liveCrc % 2 === 0 ? 'EVEN' : 'ODD';

    let trueMask = rol8(spec.baseMask ^ spec.xorKey, spec.rot);
    if (spec.crcXorActive) trueMask = (trueMask ^ (liveCrc & 0x0f)) & 0xff;

    await dismissModalIfOpen();
    await ventIfNeeded();
    let cands2 = await timed('device.candidates', () => device.candidates());
    if (!cands2.some((c) => c.name === 'Parity Mode')) {
      await dismissModalIfOpen();
      cands2 = await timed('device.candidates', () => device.candidates());
    }
    const parityField = cands2.find((c) => c.name === 'Parity Mode' && FIELD.test(c.role));
    if (!parityField) throw new Error('Parity Mode field not found');

    // Combine Parity select + ALL Relay toggles + VERIFY CRC + ARM-A + ARM-B + COMMIT CYCLE in ONE atomic burst!
    const commitBurst: BatchStep[] = [{ kind: 'select', into: parityField.id, value: parity }];
    for (let b = 0; b < 8; b++) {
      if ((trueMask >> (7 - b)) & 1) commitBurst.push({ kind: 'click', target: `Relay R${b}` });
    }
    commitBurst.push(
      { kind: 'click', target: 'VERIFY CRC' },
      { kind: 'click', target: 'ARM RELAY A' },
      { kind: 'click', target: 'ARM RELAY B' },
      { kind: 'click', target: 'COMMIT CYCLE', confirm: true },
    );

    const commitRes = await timed('hand.batch(relays+commit)', () => hand.batch(commitBurst));
    if (!commitRes.ok) {
      // Retry cleanly if modal hijacked mid-burst
      if (await dismissModalIfOpen()) {
        await ventIfNeeded();
        const retryRes = await timed('hand.batch(relays+commit)', () => hand.batch(commitBurst));
        if (!retryRes.ok) throw new Error(`Commit burst failed: ${retryRes.results.at(-1)}`);
      } else {
        throw new Error(`Commit burst failed at ${commitRes.failedAt}: ${commitRes.results.at(-1)}`);
      }
    }

    st = await page.evaluate(() => (window as any).__GAUNTLET__.getState());
    const waveMs = Math.round(performance.now() - wt0);
    waveResults.push({ wave: w, ms: waveMs, score: st.score, alive: st.alive, epoch: st.epoch, shuffles: st.shuffles, rows: spec.rows.length });
    console.log(`Wave ${w} cleared in ${(waveMs / 1000).toFixed(2)}s | score=${st.score} | rows=${spec.rows.length} | shuffles=${st.shuffles}`);
    if (!st.alive) break;
  }
} catch (err: any) {
  console.error('Runner error:', err?.message ?? err);
}

const totalMs = Math.round(performance.now() - runT0);
const finalOpt = await page.evaluate(() => (window as any).__GAUNTLET__.getOptimizations());
const breakdown = Object.entries(prof)
  .map(([bucket, v]) => {
    const s = [...v.samples].sort((a, b) => a - b);
    return {
      bucket,
      calls: v.calls,
      totalMs: Math.round(v.totalMs),
      pctOfRun: Math.round((v.totalMs / Math.max(1, totalMs)) * 1000) / 10,
      avgMs: Math.round((v.totalMs / v.calls) * 10) / 10,
      p95Ms: s[Math.floor(s.length * 0.95)] ?? 0,
      maxMs: Math.round(v.maxMs),
    };
  })
  .sort((a, b) => b.totalMs - a.totalMs);

writeFileSync(
  new URL('./last-run-opt1.json', import.meta.url),
  JSON.stringify({ seed: SEED, wavesCleared: waveResults.length, score: finalOpt.score, cause: finalOpt.cause, totalMs, waveResults, breakdown }, null, 2),
);
console.log('\n=== HAND GAUNTLET (OPT #1: ZERO-SETTLE BATCH CLICKS) ===');
console.log(JSON.stringify({ seed: SEED, wavesCleared: waveResults.length, score: finalOpt.score, cause: finalOpt.cause, totalMs }, null, 2));
for (const b of breakdown.slice(0, 8)) {
  console.log(
    `${b.bucket.padEnd(28)} calls=${String(b.calls).padStart(3)}  total=${String(b.totalMs).padStart(6)}ms (${String(b.pctOfRun).padStart(5)}%)  avg=${b.avgMs}ms  p95=${b.p95Ms}ms`,
  );
}

await browser.close();
server.stop();
