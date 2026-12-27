import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserDevice } from '../../src/devices/browser.ts';

interface PlaneObs {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rwy: string;
  warn: boolean;
  free: boolean;
}

function cubicBezier(p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }, n = 8) {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    pts.push({
      x: Math.round(u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x),
      y: Math.round(u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y),
    });
  }
  return pts;
}

// Local <1ms micro-classifier (replaces 250ms cloud RTT!)
function localClassify(p: PlaneObs, threat: PlaneObs | null, cw: number, ch: number): string {
  const isLeft = p.rwy === '09L';
  const rx = cw * (isLeft ? 0.24 : 0.76);
  const ry = ch * 0.5;
  const distRwy = Math.hypot(p.x - rx, p.y - ry);
  if (threat) {
    const d = Math.hypot(p.x - threat.x, p.y - threat.y);
    if (d < 44) return 'X'; // Emergency divert
    return p.y <= threat.y ? 'N' : 'S';
  }
  const stormD = Math.hypot((p.x + rx) / 2 - cw * 0.5, (p.y + ry) / 2 - ry);
  if (stormD >= 145 && distRwy < 340) return 'D';
  return p.y < ry ? 'N' : 'S';
}

function buildBezierArc(p: PlaneObs, cls: string, slot: number, threat: PlaneObs | null, cw: number, ch: number, top: number) {
  const p0 = { x: p.x, y: p.y + top };
  const isLeft = p.rwy === '09L';
  const rwy = { x: Math.round(cw * (isLeft ? 0.24 : 0.76)), y: Math.round(top + ch * 0.5) };
  const storm = { x: Math.round(cw * 0.5), y: rwy.y };
  const ring = slot % 10;
  let useNorth = cls === 'N' ? true : cls === 'S' ? false : slot % 2 === 0;
  if (threat) useNorth = p.y <= threat.y;
  if (ring === 0 && cls === 'D' && !threat) {
    const midX = (p0.x + rwy.x) / 2,
      midY = (p0.y + rwy.y) / 2;
    if (Math.hypot(midX - storm.x, midY - storm.y) >= 140) {
      return cubicBezier(
        p0,
        { x: Math.round(p0.x + (rwy.x - p0.x) * 0.35), y: Math.round(p0.y + (rwy.y - p0.y) * 0.25) },
        { x: Math.round(p0.x + (rwy.x - p0.x) * 0.7), y: Math.round(rwy.y + (useNorth ? -26 : 26)) },
        rwy,
        7,
      );
    }
  }
  const arcY = useNorth ? Math.round(top + ch * (0.05 + ring * 0.036)) : Math.round(top + ch * (0.95 - ring * 0.036));
  const ctrl1X = Math.round(p0.x + (rwy.x - p0.x) * 0.35 + (isLeft ? -55 : 55) * (threat ? 1.25 : 1));
  const ctrl2X = isLeft ? Math.round(cw * (0.04 + ring * 0.02)) : Math.round(cw * (0.96 - ring * 0.02));
  return cubicBezier(
    p0,
    { x: Math.max(20, Math.min(cw - 20, ctrl1X)), y: arcY },
    { x: Math.max(20, Math.min(cw - 20, ctrl2X)), y: Math.round((arcY + rwy.y) / 2) },
    rwy,
    8,
  );
}

function tcpaMinDist(a: PlaneObs, b: PlaneObs) {
  let minDist = Math.hypot(a.x - b.x, a.y - b.y),
    bestT = 0;
  for (let t = 0.2; t <= 2.2; t += 0.2) {
    const d = Math.hypot(a.x + a.vx * t - (b.x + b.vx * t), a.y + a.vy * t - (b.y + b.vy * t));
    if (d < minDist) {
      minDist = d;
      bestT = t;
    }
  }
  return { minDist, tcpa: bestT };
}

async function runArm(arm: '1-hand-local' | '10-hand-swarm', durationMs = 22000) {
  const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--headless=new'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('https://maze.customer0.dev/l22?mode=swarm', { waitUntil: 'domcontentloaded', timeout: 20000 });
  const cdp = await page.context().newCDPSession(page);
  const dev = await browserDevice(cdp as any);

  const prevPos = new Map<string, { x: number; y: number; t: number }>();
  const recentActed = new Map<string, number>();
  const recentMetered = new Map<string, number>();
  const rwySlot = { '09L': 0, '27R': 0 };

  let maxWave = 1,
    maxActive = 0,
    maxLanded = 0,
    maxScore = 0,
    totalDrags = 0,
    totalDiverts = 0,
    totalMeters = 0,
    rounds = 1;
  const tStart = performance.now();

  while (performance.now() - tStart < durationMs) {
    const now = performance.now();
    const st = await page.evaluate(() => {
      const r = document.querySelector('canvas')!.getBoundingClientRect();
      const strips = Array.from(document.querySelectorAll('#strips .strip')) as any[];
      return {
        rect: { w: r.width, h: r.height, top: r.top },
        wave: Number(document.getElementById('wave')?.textContent || 1),
        active: Number(document.getElementById('active')?.textContent || strips.length),
        landed: Number(document.getElementById('landed')?.textContent || 0),
        score: Number(document.getElementById('score')?.textContent || 0),
        lives: Number(document.getElementById('lives')?.textContent || 3),
        planes: strips.map((el) => ({
          id: el.getAttribute('data-plane') || '',
          x: Number(el.getAttribute('data-x') || 0),
          y: Number(el.getAttribute('data-y') || 0),
          rwy: el.getAttribute('data-rwy') || '09L',
          warn: (el.innerText || '').includes('[WARN]'),
          free: (el.innerText || '').includes('[FREE]'),
        })),
      };
    });

    if (st.wave > maxWave) maxWave = st.wave;
    if (st.active > maxActive) maxActive = st.active;
    if (st.landed > maxLanded) maxLanded = st.landed;
    if (st.score > maxScore) maxScore = st.score;

    if (st.lives <= 0) {
      await page.click('#over button, #restartBtn').catch(() => {});
      prevPos.clear();
      recentActed.clear();
      recentMetered.clear();
      rwySlot['09L'] = 0;
      rwySlot['27R'] = 0;
      rounds++;
      await page.waitForTimeout(120);
      continue;
    }

    const planes: PlaneObs[] = st.planes.map((p) => {
      const prev = prevPos.get(p.id);
      let vx = 0,
        vy = 0;
      if (prev && now - prev.t > 15) {
        const dt = (now - prev.t) / 1000;
        vx = (p.x - prev.x) / dt;
        vy = (p.y - prev.y) / dt;
      }
      prevPos.set(p.id, { x: p.x, y: p.y, t: now });
      return { ...p, vx, vy };
    });
    const pMap = new Map(planes.map((p) => [p.id, p]));

    const threats = new Map<string, { threatId: string; minDist: number; nowDist: number }>();
    for (let i = 0; i < planes.length; i++) {
      for (let j = i + 1; j < planes.length; j++) {
        const a = planes[i],
          b = planes[j];
        const nowDist = Math.hypot(a.x - b.x, a.y - b.y);
        const { minDist, tcpa } = tcpaMinDist(a, b);
        if ((minDist < 82 && tcpa > 0) || nowDist < 48) {
          const distA = Math.hypot(a.x - st.rect.w * (a.rwy === '09L' ? 0.24 : 0.76), a.y - st.rect.h * 0.5);
          const distB = Math.hypot(b.x - st.rect.w * (b.rwy === '09L' ? 0.24 : 0.76), b.y - st.rect.h * 0.5);
          const yielder = distA >= distB ? a : b;
          const leader = yielder === a ? b : a;
          const cur = threats.get(yielder.id);
          if (!cur || minDist < cur.minDist) threats.set(yielder.id, { threatId: leader.id, minDist: Math.round(minDist), nowDist: Math.round(nowDist) });
        }
      }
    }

    // Runway time-slotting (shared across all 10 hands!)
    const stripClicks: Array<{ id: string; act: 'hold' | 'slow' | 'divert' }> = [];
    for (const rwyId of ['09L', '27R'] as const) {
      const rx = st.rect.w * (rwyId === '09L' ? 0.24 : 0.76),
        ry = st.rect.h * 0.5;
      const bound = planes
        .filter((p) => p.rwy === rwyId)
        .map((p) => ({ p, dist: Math.hypot(p.x - rx, p.y - ry) }))
        .sort((a, b) => a.dist - b.dist);
      for (let i = 1; i < bound.length; i++) {
        if (bound[i].dist - bound[i - 1].dist < 72 && bound[i].dist < 360 && now - (recentMetered.get(bound[i].p.id) || 0) > 1600) {
          stripClicks.push({ id: bound[i].p.id, act: bound[i].dist > 220 ? 'hold' : 'slow' });
          recentMetered.set(bound[i].p.id, now);
          totalMeters++;
        }
      }
    }

    // Decide actions locally (<1ms!) for all urgent planes
    const dragBatch: Array<{ pid: number; pts: Array<{ x: number; y: number }> }> = [];
    for (const p of planes) {
      const th = threats.get(p.id);
      const cd = th ? 320 : 650;
      if (!(p.free || p.warn || th) || now - (recentActed.get(p.id) || 0) < cd) continue;
      const threat = th ? (pMap.get(th.threatId) ?? null) : null;
      const cls = localClassify(p, threat, st.rect.w, st.rect.h);
      if (cls === 'X') {
        stripClicks.push({ id: p.id, act: 'divert' });
        totalDiverts++;
      } else {
        const key = p.rwy === '27R' ? '27R' : '09L';
        const slot = rwySlot[key]++;
        const pts = buildBezierArc(p, cls, slot, threat, st.rect.w, st.rect.h, st.rect.top);
        // 4-sector partition + 10 independent Hands (pointerId 1..10)
        const sector = (p.x >= st.rect.w / 2 ? 1 : 0) + (p.y >= st.rect.h / 2 ? 2 : 0);
        const pid = 1 + ((sector * 2 + (slot % 3)) % 10);
        dragBatch.push({ pid, pts });
      }
      recentActed.set(p.id, now);
      if (arm === '1-hand-local' && dragBatch.length >= 3) break;
      if (arm === '10-hand-swarm' && dragBatch.length >= 10) break;
    }

    // Execute strip clicks
    for (const sc of stripClicks.slice(0, arm === '10-hand-swarm' ? 6 : 2)) {
      const pt = await page.evaluate(
        ({ id, a }) => {
          const btn = document.querySelector(`button[data-id="${id}"][data-act="${a}"]`) as HTMLElement | null;
          if (!btn) return null;
          const r = btn.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        },
        { id: sc.id, a: sc.act },
      );
      if (pt) await dev.click(pt);
    }

    // Execute drags: 1-hand serial CDP vs 10-hand simultaneous multi-pointer swarm!
    if (arm === '1-hand-local') {
      for (const d of dragBatch) {
        await dev.holdDrag!(d.pts, { steps: 1, durationMs: 8 });
        totalDrags++;
      }
    } else if (dragBatch.length > 0) {
      // All up to 10 Hands draw their Bezier flight paths simultaneously via independent pointerIds!
      await page.evaluate((batch) => {
        const canvas = document.querySelector('canvas')!;
        const maxSteps = Math.max(...batch.map((b) => b.pts.length));
        for (const b of batch) {
          const p0 = b.pts[0];
          canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: b.pid, clientX: p0.x, clientY: p0.y, buttons: 1, bubbles: true }));
        }
        for (let s = 1; s < maxSteps; s++) {
          for (const b of batch) {
            const pt = b.pts[Math.min(s, b.pts.length - 1)];
            canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: b.pid, clientX: pt.x, clientY: pt.y, buttons: 1, bubbles: true }));
          }
        }
        for (const b of batch) {
          const pe = b.pts[b.pts.length - 1];
          window.dispatchEvent(new PointerEvent('pointerup', { pointerId: b.pid, clientX: pe.x, clientY: pe.y, buttons: 0, bubbles: true }));
        }
      }, dragBatch);
      totalDrags += dragBatch.length;
    }

    await page.waitForTimeout(25);
  }

  await browser.close();
  return { arm, rounds, maxWave, maxActive, maxLanded, maxScore, totalDrags, totalMeters, totalDiverts };
}

const r1 = await runArm('1-hand-local', 22000);
const r2 = await runArm('10-hand-swarm', 22000);
const out = { generatedAt: new Date().toISOString(), mode: 'swarm (64-plane cap)', results: [r1, r2] };
const sha = createHash('sha256').update(JSON.stringify(out)).digest('hex');
writeFileSync('l22-swarm10-results.json', JSON.stringify({ ...out, receiptSha256: sha }, null, 2));
console.log('SWARM10_RESULTS:', JSON.stringify([r1, r2]));
console.log('SHA256:', sha);
