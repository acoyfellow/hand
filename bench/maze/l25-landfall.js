export const L25_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L25 · LANDFALL — Colony Airspace Ops</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #050912; color: #e2e8f0; font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; height: 100vh; display: flex; flex-direction: column; }
  header { height: 46px; padding: 0 14px; display: flex; align-items: center; gap: 14px; background: #0a101d; border-bottom: 1px solid #1e293b; flex-shrink: 0; }
  .brand { color: #38bdf8; font-weight: 800; letter-spacing: .04em; }
  .hud b { color: #f8fafc; }
  .souls b { color: #34d399; }
  .warn b { color: #fbbf24; }
  .bad b { color: #f43f5e; }
  .wind { margin-left: auto; color: #94a3b8; font-size: 11px; }
  .main { display: flex; flex: 1; min-height: 0; }
  #radarWrap { position: relative; flex: 1; min-width: 0; background: #050912; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  #side { width: 280px; background: #090f1b; border-left: 1px solid #1e293b; display: flex; flex-direction: column; }
  .sideHead { padding: 8px 10px; border-bottom: 1px solid #1e293b; display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: #94a3b8; font-size: 11px; }
  #strips { flex: 1; overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 5px; }
  .strip { padding: 6px 7px; border-radius: 5px; background: #0f172a; border: 1px solid #1e293b; font-size: 11px; }
  .strip.fl300 { border-left: 3px solid #38bdf8; }
  .strip.fl100 { border-left: 3px solid #fbbf24; }
  .strip.gnd { border-left: 3px solid #34d399; }
  .strip.mayday { border-color: #f43f5e; background: #1e0b14; }
  .sTop { display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-bottom: 4px; }
  .sBot { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
  .acts { display: flex; gap: 3px; }
  .acts button { padding: 2px 5px; border-radius: 3px; border: 1px solid #334155; background: #1e293b; color: #e2e8f0; font: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
  .acts button:hover { border-color: #38bdf8; color: #38bdf8; }
  .acts button.wo { border-color: #f43f5e; color: #fda4af; }
  .fuelBar { width: 52px; height: 6px; background: #1e293b; border-radius: 3px; overflow: hidden; display: inline-block; vertical-align: middle; }
  .fuelFill { height: 100%; background: #34d399; }
  .fuelFill.low { background: #f43f5e; }
  #over { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(5,9,18,.88); }
  #over.show { display: flex; }
  #over h1 { color: #f43f5e; font-size: 24px; }
  button.rst { padding: 7px 14px; border-radius: 5px; border: 1px solid #38bdf8; background: #0c4a6e; color: #f8fafc; font: inherit; font-weight: 700; cursor: pointer; }
</style>
</head>
<body>
<header>
  <span class="brand">L25 · LANDFALL // COLONY AIRSPACE OPS</span>
  <span class="hud">WAVE <b id="wave">1</b></span>
  <span class="hud">ACTIVE <b id="active">0</b></span>
  <span class="hud">PEAK <b id="peak">0</b></span>
  <span class="hud souls">SOULS SAVED <b id="souls">0</b></span>
  <span class="hud">LANDED <b id="landed">0</b></span>
  <span class="hud warn">WAVE-OFFS <b id="waveoffs">0</b></span>
  <span class="hud bad">HULLS <b id="lives">5</b></span>
  <span class="wind" id="wind">WIND 270° 14KT · 3 ALT BANDS (FL300/FL100/GND)</span>
</header>
<div class="main">
  <div id="radarWrap">
    <canvas id="radar"></canvas>
    <div id="over">
      <h1>COLONY AIRSPACE CLOSED</h1>
      <div id="overStats"></div>
      <button class="rst" id="restartBtn" type="button">NEW LANDFALL WAVE</button>
    </div>
  </div>
  <aside id="side">
    <div class="sideHead">
      <span>FLIGHT STRIPS (ALT / MARSHAL / WAVE-OFF)</span>
      <button class="rst" id="resetSmall" style="padding:2px 7px;font-size:10px" type="button">RESET</button>
    </div>
    <div id="strips"></div>
  </aside>
</div>
<script>
const canvas = document.getElementById('radar');
const ctx = canvas.getContext('2d');
const stripsEl = document.getElementById('strips');
let W = 980, H = 740;
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  W = Math.max(640, Math.floor(r.width));
  H = Math.max(480, Math.floor(r.height));
  canvas.width = W; canvas.height = H;
}
resize();
window.addEventListener('resize', resize);

// Altitude levels: 2 = FL300 (Orbit/Marshal), 1 = FL100 (Approach/TRACON), 0 = GND (Final/ILS)
const ALT_NAMES = ['GND', 'FL100', 'FL300'];
const ALT_COLS = ['#34d399', '#fbbf24', '#38bdf8'];
const CLASSES = [
  { kind: 'ARK', souls: 120, speed: 34, fuelRate: 0.7, wake: 68 },
  { kind: 'SHU', souls: 35,  speed: 48, fuelRate: 1.1, wake: 28 },
  { kind: 'MED', souls: 15,  speed: 60, fuelRate: 2.3, wake: 22 },
];

let wave = 1, landed = 0, soulsSaved = 0, lives = 5, waveoffs = 0, peak = 0, gameOver = false;
let nextId = 201, tick = 0, spawnTimer = 0;
let windAngle = Math.PI; // blowing from West -> East
let storm = { x: 0.5, y: 0.5, vx: 0.012, vy: 0.008, r: 62 };
let ships = [], bursts = [];
const dragsByPtr = new Map();
const handCursors = new Map();

function pads() {
  return [
    { id: '09L', x: W * 0.25, y: H * 0.50, approachFrom: -1, col: '#38bdf8' }, // approach from West
    { id: '27R', x: W * 0.75, y: H * 0.50, approachFrom:  1, col: '#a78bfa' }, // approach from East
  ];
}
function marshals() {
  return [
    { id: 'M-NORTH', x: W * 0.50, y: H * 0.16, r: 58 },
    { id: 'M-SOUTH', x: W * 0.50, y: H * 0.84, r: 58 },
  ];
}

function spawnShip() {
  const cap = Math.min(48, 5 + wave * 3);
  if (ships.length >= cap) return;
  const r = Math.random();
  const cls = r < 0.22 ? CLASSES[2] : r < 0.55 ? CLASSES[0] : CLASSES[1];
  const pad = Math.random() < 0.5 ? '09L' : '27R';
  const edge = Math.floor(Math.random() * 4);
  let x = 24, y = 24;
  if (edge === 0) { x = 40 + Math.random() * (W - 80); y = 22; }
  else if (edge === 1) { x = 40 + Math.random() * (W - 80); y = H - 22; }
  else if (edge === 2) { x = 22; y = 40 + Math.random() * (H - 80); }
  else { x = W - 22; y = 40 + Math.random() * (H - 80); }
  const angle = Math.atan2(H * 0.5 - y, W * 0.5 - x);
  ships.push({
    id: cls.kind + nextId++,
    kind: cls.kind,
    souls: cls.souls,
    speed: cls.speed * (1 + (wave - 1) * 0.05),
    fuel: cls.kind === 'MED' ? 42 : 100,
    fuelRate: cls.fuelRate,
    wake: cls.wake,
    alt: 2, // Enter at FL300 (safe high orbit!)
    pad,
    x, y,
    vx: Math.cos(angle) * cls.speed,
    vy: Math.sin(angle) * cls.speed,
    path: [],
    marshal: null,
    orbitAngle: 0,
    trail: [],
    warn: false,
  });
  if (ships.length > peak) peak = ships.length;
}

function syncHud() {
  document.getElementById('wave').textContent = String(wave);
  document.getElementById('active').textContent = String(ships.length);
  document.getElementById('peak').textContent = String(peak);
  document.getElementById('souls').textContent = String(soulsSaved);
  document.getElementById('landed').textContent = String(landed);
  document.getElementById('waveoffs').textContent = String(waveoffs);
  document.getElementById('lives').textContent = String(lives);
}

function triggerFail(x, y, label) {
  lives = Math.max(0, lives - 1);
  bursts.push({ x, y, r: 8, alpha: 1, label, col: '#f43f5e' });
  syncHud();
  if (lives <= 0) {
    gameOver = true;
    document.getElementById('overStats').textContent = 'Wave ' + wave + ' · ' + soulsSaved + ' Colonists Landed (' + landed + ' ships) · Peak ' + peak;
    document.getElementById('over').classList.add('show');
  }
}

function applyCommand(id, act) {
  const s = ships.find((p) => p.id === id);
  if (!s || gameOver) return;
  if (act === 'up') { s.alt = Math.min(2, s.alt + 1); }
  else if (act === 'down') { s.alt = Math.max(0, s.alt - 1); if (s.alt < 2) s.marshal = null; }
  else if (act === 'marshal') {
    s.alt = 2; // climb to safe FL300 Marshal Stack!
    s.path = [];
    const ms = marshals();
    s.marshal = Math.hypot(s.x - ms[0].x, s.y - ms[0].y) < Math.hypot(s.x - ms[1].x, s.y - ms[1].y) ? 0 : 1;
    s.orbitAngle = Math.atan2(s.y - ms[s.marshal].y, s.x - ms[s.marshal].x);
  } else if (act === 'waveoff') {
    // LSO Wave-Off! Climb to FL100 and peel away from pad onto missed-approach corridor
    s.alt = 1;
    s.marshal = null;
    const awayY = s.y < H * 0.5 ? H * 0.22 : H * 0.78;
    s.path = [{ x: s.pad === '09L' ? W * 0.12 : W * 0.88, y: awayY }];
    waveoffs++;
    bursts.push({ x: s.x, y: s.y, r: 6, alpha: 1, label: 'WAVE-OFF', col: '#fbbf24' });
  }
  syncHud();
}

function renderStrips() {
  const sorted = [...ships].sort((a, b) => a.fuel - b.fuel);
  stripsEl.innerHTML = sorted.map((s) => {
    const aCls = s.alt === 2 ? 'fl300' : s.alt === 1 ? 'fl100' : 'gnd';
    const mayday = s.fuel < 26 ? ' mayday' : '';
    const state = s.marshal !== null ? '[MARSHAL]' : s.path.length ? '[VEC]' : '[FREE]';
    const fLow = s.fuel < 28 ? ' low' : '';
    return \`<div class="strip \${aCls}\${mayday}" data-ship="\${s.id}" data-x="\${Math.round(s.x)}" data-y="\${Math.round(s.y)}" data-alt="\${s.alt}" data-pad="\${s.pad}" data-fuel="\${Math.round(s.fuel)}" data-kind="\${s.kind}" data-state="\${state}">
      <div class="sTop">
        <b>\${s.id}</b>
        <span style="color:\${ALT_COLS[s.alt]}">\${ALT_NAMES[s.alt]}</span>
        <span>→\${s.pad}</span>
        <span>\${state}</span>
      </div>
      <div class="sBot">
        <span><span class="fuelBar"><span class="fuelFill\${fLow}" style="width:\${Math.max(0,Math.round(s.fuel))}%"></span></span> \${Math.round(s.fuel)}%</span>
        <span class="acts">
          <button data-id="\${s.id}" data-act="up" title="Climb">▲</button>
          <button data-id="\${s.id}" data-act="down" title="Descend">▼</button>
          <button data-id="\${s.id}" data-act="marshal" title="Marshal Stack">M</button>
          <button class="wo" data-id="\${s.id}" data-act="waveoff" title="LSO Wave-Off">W</button>
        </span>
      </div>
    </div>\`;
  }).join('');
}

stripsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn) return;
  applyCommand(btn.getAttribute('data-id'), btn.getAttribute('data-act'));
});

function resetGame() {
  wave = 1; landed = 0; soulsSaved = 0; lives = 5; waveoffs = 0; peak = 0; gameOver = false;
  ships = []; bursts = []; dragsByPtr.clear(); handCursors.clear();
  document.getElementById('over').classList.remove('show');
  for (let i = 0; i < 4; i++) spawnShip();
  syncHud(); renderStrips();
}
document.getElementById('restartBtn').onclick = resetGame;
document.getElementById('resetSmall').onclick = resetGame;

canvas.onpointerdown = (e) => {
  if (gameOver) return;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const pid = e.pointerId || 1;
  handCursors.set(pid, { x: mx, y: my, down: true, ts: performance.now() });
  const hit = ships.find((p) => Math.hypot(p.x - mx, p.y - my) < 42) || null;
  if (hit) {
    dragsByPtr.set(pid, hit);
    hit.marshal = null;
    hit.path = [{ x: mx, y: my }];
  }
};
canvas.onpointermove = (e) => {
  if (gameOver) return;
  const pid = e.pointerId || 1;
  const active = dragsByPtr.get(pid);
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  if (handCursors.has(pid) || active) handCursors.set(pid, { x: mx, y: my, down: Boolean(active), ts: performance.now() });
  if (!active) return;
  const last = active.path[active.path.length - 1];
  if (!last || Math.hypot(mx - last.x, my - last.y) > 14) active.path.push({ x: mx, y: my });
};
window.onpointerup = (e) => {
  const pid = (e && e.pointerId) || 1;
  dragsByPtr.delete(pid);
  if (handCursors.has(pid)) handCursors.get(pid).down = false;
};

const ROLE_LABELS = ['CTR-1','CTR-2','TRAC-3','TRAC-4','TRAC-5','TRAC-6','LSO-7','LSO-8','LSO-9','LSO-10'];
const ROLE_COLS   = ['#38bdf8','#0ea5e9','#fbbf24','#f59e0b','#a78bfa','#c084fc','#34d399','#10b981','#f43f5e','#fb7185'];

function frame() {
  tick++;
  const dt = 1 / 60;
  const pds = pads();
  const mrs = marshals();

  if (!gameOver) {
    // Drift planetary storm gently around center corridor
    storm.x += storm.vx * dt;
    storm.y += storm.vy * dt;
    if (storm.x < 0.42 || storm.x > 0.58) storm.vx *= -1;
    if (storm.y < 0.36 || storm.y > 0.64) storm.vy *= -1;
    const sx = storm.x * W, sy = storm.y * H;

    spawnTimer += dt;
    const gap = Math.max(0.55, 2.2 - wave * 0.16);
    if (spawnTimer >= gap) { spawnTimer = 0; spawnShip(); }

    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.fuel -= s.fuelRate * dt;
      if (s.fuel <= 0) {
        triggerFail(s.x, s.y, s.id + ' BINGO FUEL');
        ships.splice(i, 1);
        continue;
      }

      if (s.marshal !== null) {
        const m = mrs[s.marshal];
        s.orbitAngle += (s.speed / m.r) * dt;
        const tx = m.x + Math.cos(s.orbitAngle) * m.r;
        const ty = m.y + Math.sin(s.orbitAngle) * m.r;
        const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy) || 1;
        s.vx = (dx / d) * s.speed; s.vy = (dy / d) * s.speed;
      } else if (s.path.length > 0) {
        const wp = s.path[0];
        const dx = wp.x - s.x, dy = wp.y - s.y, d = Math.hypot(dx, dy);
        if (d < 14) s.path.shift();
        else { s.vx = (dx / d) * s.speed; s.vy = (dy / d) * s.speed; }
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // Soft bounce inside planetary airspace
      if (s.x < 16 || s.x > W - 16) { s.vx *= -1; s.x = Math.max(16, Math.min(W - 16, s.x)); }
      if (s.y < 16 || s.y > H - 16) { s.vy *= -1; s.y = Math.max(16, Math.min(H - 16, s.y)); }

      if (tick % 6 === 0) {
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 10) s.trail.shift();
      }

      // Storm hazard only affects FL100 & GND (FL300 flies safely above the dust storm!)
      if (s.alt < 2 && Math.hypot(s.x - sx, s.y - sy) < storm.r) {
        triggerFail(s.x, s.y, 'STORM SHEAR');
        ships.splice(i, 1);
        continue;
      }

      // Check landing on assigned pad (must be at GND alt=0!)
      const pad = pds.find((p) => p.id === s.pad);
      if (pad && s.alt === 0 && Math.hypot(s.x - pad.x, s.y - pad.y) < 26) {
        landed++;
        soulsSaved += s.souls;
        wave = 1 + Math.floor(landed / 6);
        bursts.push({ x: pad.x, y: pad.y, r: 8, alpha: 1, label: '+' + s.souls + ' SOULS', col: '#34d399' });
        ships.splice(i, 1);
        syncHud();
        continue;
      }
    }

    // 3D Same-Altitude Collision + Wake Turbulence Check!
    for (const s of ships) s.warn = false;
    const dead = new Set();
    for (let i = 0; i < ships.length; i++) {
      for (let j = i + 1; j < ships.length; j++) {
        const a = ships[i], b = ships[j];
        if (a.alt !== b.alt) continue; // 1,000ft vertical separation keeps them safe!
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 56) { a.warn = true; b.warn = true; }
        if (d < 24) {
          dead.add(i); dead.add(j);
          triggerFail((a.x + b.x) / 2, (a.y + b.y) / 2, 'MID-AIR ' + ALT_NAMES[a.alt]);
        }
      }
    }
    if (dead.size) ships = ships.filter((_, idx) => !dead.has(idx));
    if (tick % 8 === 0) { syncHud(); renderStrips(); }
  }

  // DRAW RADAR
  ctx.fillStyle = '#050912';
  ctx.fillRect(0, 0, W, H);

  // Subtle radar rings
  ctx.strokeStyle = 'rgba(56,189,248,0.08)';
  ctx.lineWidth = 1;
  for (let r = 100; r <= 420; r += 100) {
    ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, r, 0, Math.PI * 2); ctx.stroke();
  }

  // Carrier Marshal Stacks (FL300)
  for (const m of mrs) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(56,189,248,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(56,189,248,0.55)';
    ctx.font = 'bold 10px ui-monospace,monospace';
    ctx.fillText(m.id + ' · FL300', m.x - 42, m.y - m.r - 6);
    ctx.restore();
  }

  // Dust storm cell (FL100/GND hazard)
  const sx = storm.x * W, sy = storm.y * H;
  const g = ctx.createRadialGradient(sx, sy, 8, sx, sy, storm.r);
  g.addColorStop(0, 'rgba(244,63,94,0.45)');
  g.addColorStop(1, 'rgba(244,63,94,0.04)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(sx, sy, storm.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(244,63,94,0.5)';
  ctx.stroke();
  ctx.fillStyle = '#fda4af';
  ctx.font = 'bold 10px ui-monospace,monospace';
  ctx.fillText('STORM (≤FL100)', sx - 44, sy + 4);

  // Landing Pads + ILS Glideslope Cones
  for (const p of pds) {
    ctx.save();
    ctx.fillStyle = 'rgba(52,211,153,0.07)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.approachFrom * 140, p.y - 34);
    ctx.lineTo(p.x + p.approachFrom * 140, p.y + 34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = p.col;
    ctx.lineWidth = 3;
    ctx.strokeRect(p.x - 24, p.y - 10, 48, 20);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px ui-monospace,monospace';
    ctx.fillText('PAD ' + p.id + ' (GND)', p.x - 38, p.y + 26);
    ctx.restore();
  }

  // Ships, planned paths, wake trails, & altitude tags
  for (const s of ships) {
    const col = ALT_COLS[s.alt];
    if (s.path.length) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(s.x, s.y);
      for (const wp of s.path) ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (s.kind === 'ARK' && s.trail.length > 1) {
      ctx.strokeStyle = 'rgba(148,163,184,0.35)';
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(s.trail[0].x, s.trail[0].y);
      for (const pt of s.trail) ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
    ctx.fillStyle = s.fuel < 26 ? '#f43f5e' : col;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.kind === 'ARK' ? 8 : 5.5, 0, Math.PI * 2); ctx.fill();
    if (s.warn) {
      ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px ui-monospace,monospace';
    ctx.fillText(s.id + ' ' + ALT_NAMES[s.alt] + ' ' + Math.round(s.fuel) + '%', s.x + 10, s.y - 4);
  }

  // Bursts
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.r += 1.4; b.alpha -= 0.02;
    if (b.alpha <= 0) { bursts.splice(i, 1); continue; }
    ctx.save();
    ctx.globalAlpha = b.alpha;
    ctx.strokeStyle = b.col; ctx.fillStyle = b.col;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 11px ui-monospace,monospace';
    ctx.fillText(b.label, b.x + 10, b.y - 8);
    ctx.restore();
  }

  // Hierarchical 10-Hand Crew Cursors (CTR-1..2, TRAC-3..6, LSO-7..10)
  const nowC = performance.now();
  for (const [pid, hc] of handCursors.entries()) {
    if (nowC - hc.ts > 2200) { handCursors.delete(pid); continue; }
    const idx = (pid - 1) % 10;
    const col = ROLE_COLS[idx];
    ctx.save();
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = hc.down ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(hc.x, hc.y, hc.down ? 12 : 7, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 10px ui-monospace,monospace';
    ctx.fillText(ROLE_LABELS[idx], hc.x + 14, hc.y + 4);
    ctx.restore();
  }

  requestAnimationFrame(frame);
}

resetGame();
frame();
</script>
</body>
</html>`;
