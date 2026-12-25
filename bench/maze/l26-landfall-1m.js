export const L26_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L26 · LANDFALL 1M — Planetary 3D Starport</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #03060f; color: #e2e8f0; font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; height: 100vh; display: flex; flex-direction: column; }
  header { height: 48px; padding: 0 12px; display: flex; align-items: center; gap: 12px; background: #070d1a; border-bottom: 1px solid #1e293b; flex-shrink: 0; flex-wrap: nowrap; }
  .brand { color: #38bdf8; font-weight: 800; letter-spacing: .04em; white-space: nowrap; }
  .hud { white-space: nowrap; font-size: 11px; color: #94a3b8; }
  .hud b { color: #f8fafc; }
  .good b { color: #34d399; }
  .turret b { color: #fbbf24; }
  .bad b { color: #f43f5e; }
  .maps { margin-left: auto; display: flex; gap: 4px; }
  .maps button { padding: 3px 7px; border-radius: 4px; border: 1px solid #334155; background: #0f172a; color: #94a3b8; font: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
  .maps button.active { border-color: #38bdf8; color: #38bdf8; background: #0c2640; }
  .main { display: flex; flex: 1; min-height: 0; }
  #radarWrap { position: relative; flex: 1; min-width: 0; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  #side { width: 276px; background: #070c17; border-left: 1px solid #1e293b; display: flex; flex-direction: column; }
  .sideHead { padding: 7px 9px; border-bottom: 1px solid #1e293b; display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: #94a3b8; font-size: 10px; }
  #turretBox { padding: 7px 9px; border-bottom: 1px solid #1e293b; background: #0b1324; font-size: 10px; display: flex; flex-direction: column; gap: 3px; }
  #strips { flex: 1; overflow-y: auto; padding: 5px; display: flex; flex-direction: column; gap: 4px; }
  .strip { padding: 5px 6px; border-radius: 4px; background: #0f172a; border: 1px solid #1e293b; font-size: 10px; }
  .strip.fl500 { border-left: 3px solid #818cf8; }
  .strip.fl300 { border-left: 3px solid #38bdf8; }
  .strip.fl100 { border-left: 3px solid #fbbf24; }
  .strip.gnd   { border-left: 3px solid #34d399; }
  .strip.adv   { border-color: #f43f5e; background: #210b15; border-left: 3px solid #f43f5e; }
  .sRow { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
  .acts { display: flex; gap: 2px; margin-top: 3px; }
  .acts button { padding: 1px 5px; border-radius: 3px; border: 1px solid #334155; background: #1e293b; color: #e2e8f0; font: inherit; font-size: 10px; font-weight: 700; cursor: pointer; }
  .acts button.fire { border-color: #f43f5e; color: #fda4af; }
  #curveBox { width: 100%; height: 40px; background: #060c1a; border-radius: 3px; }
  #over { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(3,6,15,.9); }
  #over.show { display: flex; }
  #over h1 { color: #f43f5e; font-size: 22px; }
  button.rst { padding: 6px 12px; border-radius: 4px; border: 1px solid #38bdf8; background: #0c4a6e; color: #f8fafc; font: inherit; font-weight: 700; cursor: pointer; }
</style>
</head>
<body>
<header>
  <span class="brand">L26 · LANDFALL 1M</span>
  <span class="hud">LVL <b id="lvl">1</b></span>
  <span class="hud good">LANDED <b id="landed">0</b></span>
  <span class="hud good">CAREER <b id="totalCareer">-</b> / 1,000,000</span>
  <span class="hud">PTS <b id="score">0</b></span>
  <span class="hud">ACTIVE <b id="active">0</b></span>
  <span class="hud turret">TURRET <b id="pdsLvl">-</b></span>
  <span class="hud bad">HOSTILES <b id="advCount">0</b></span>
  <span class="hud bad">SHIELD <b id="lives">8</b></span>
  <div class="maps">
    <button data-map="0" class="active">M1:OUTPOST-2</button>
    <button data-map="1">M2:HUB-4</button>
    <button data-map="2">M3:RING-6</button>
    <button data-map="3">M4:HYPER-8</button>
  </div>
</header>
<div class="main">
  <div id="radarWrap">
    <canvas id="radar"></canvas>
    <div id="over">
      <h1>STARPORT SHIELD BREACHED</h1>
      <div id="overStats"></div>
      <button class="rst" id="restartBtn" type="button">REBOOT STARPORT</button>
    </div>
  </div>
  <aside id="side">
    <div id="turretBox">
      <div class="sRow"><b>TURRET HIT RATE</b><span id="pdsStats"></span></div>
      <svg id="curveBox" viewBox="0 0 300 40" preserveAspectRatio="none" role="img" aria-label="Turret hit rate over time, 0 to 100 percent"><path d="M0 20H300" stroke="#334155" stroke-dasharray="3 4" fill="none"/><polyline id="pdsCurve" fill="none" stroke="#fbbf24" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      <div class="sRow"><b>FIREPOWER</b><span id="power"></span></div>
      <div class="sRow" style="color:#94a3b8"><span id="wxHud">WX: 14KT · 2 STORMS</span><span>5 LANDED = +1 SHIELD</span></div>
      <div class="sRow" style="color:#94a3b8"><span>It remembers between games</span><button class="rst" id="forgetBtn" style="padding:1px 6px;font-size:10px" type="button">FORGET</button></div>
    </div>
    <div class="sideHead">
      <span>DEEP-ORBIT TRAFFIC (FL500 → GND)</span>
      <button class="rst" id="resetSmall" style="padding:1px 6px;font-size:10px" type="button">RST</button>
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

// 4 Escalating High-Volume Airport Maps (positions in normalized orbital plane [-1..1])
const MAPS = [
  { name: 'OUTPOST-2', pads: [
    { id: 'P1', nx: -0.34, ny: 0.0, col: '#38bdf8' },
    { id: 'P2', nx:  0.34, ny: 0.0, col: '#a78bfa' },
  ]},
  { name: 'HUB-4', pads: [
    { id: 'P1', nx: -0.36, ny:  0.0, col: '#38bdf8' },
    { id: 'P2', nx:  0.36, ny:  0.0, col: '#a78bfa' },
    { id: 'P3', nx:  0.0,  ny: -0.34, col: '#34d399' },
    { id: 'P4', nx:  0.0,  ny:  0.34, col: '#fbbf24' },
  ]},
  { name: 'RING-6', pads: Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2;
    return { id: 'R' + (i + 1), nx: Math.cos(a) * 0.36, ny: Math.sin(a) * 0.36, col: ['#38bdf8','#34d399','#a78bfa','#fbbf24','#2dd4bf','#60a5fa'][i] };
  })},
  { name: 'HYPER-8', pads: Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { id: 'H' + (i + 1), nx: Math.cos(a) * 0.38, ny: Math.sin(a) * 0.38, col: ['#38bdf8','#34d399','#a78bfa','#fbbf24','#2dd4bf','#60a5fa','#fb923c','#a3e635'][i] };
  })},
];

// 3D Planetary Projection: maps orbital plane (nx, ny) + altitude (0..3) to tilted 3D screen coords!
// Deep-space vision extends all the way out to radius 1.15 so Hand sees ships WAY further out!
function project3D(nx, ny, alt) {
  const cx = W * 0.5, cy = H * 0.54;
  const rx = Math.min(W, H) * 0.44;
  const tilt = 0.72; // 3D planetary perspective foreshortening
  const zLift = alt * 18; // vertical height above planetary surface!
  return { x: cx + nx * rx, y: cy + ny * rx * tilt - zLift };
}
function unproject2D(sx, sy, alt) {
  const cx = W * 0.5, cy = H * 0.54;
  const rx = Math.min(W, H) * 0.44;
  const tilt = 0.72;
  const zLift = alt * 18;
  return { nx: (sx - cx) / rx, ny: (sy + zLift - cy) / (rx * tilt) };
}

const ALT_NAMES = ['GND', 'FL100', 'FL300', 'FL500'];
const ALT_COLS  = ['#34d399', '#fbbf24', '#38bdf8', '#818cf8'];

// 5 Friendly classes (slower, fairer approach speeds + bigger points for heavy ships!)
const FRIENDLIES = [
  { kind: 'SCT', pts: 25,   speed: 0.085, fuelRate: 0.55, r: 4.5 },
  { kind: 'SHU', pts: 75,   speed: 0.072, fuelRate: 0.50, r: 5.5 },
  { kind: 'MED', pts: 150,  speed: 0.095, fuelRate: 1.05, r: 5.5 },
  { kind: 'ARK', pts: 500,  speed: 0.052, fuelRate: 0.35, r: 7.5 },
  { kind: 'TTN', pts: 1500, speed: 0.042, fuelRate: 0.28, r: 9.5 },
];

let mapIdx = 0, lvl = 1, landed = 0, score = 0, lives = 8, gameOver = false;
// Career total lives on the server. sessionLanded only grows, and is re-sent until the server accepts it.
const session = crypto.randomUUID(), CAREER_URL = '/api/l26/career';
let serverTotal = null, sessionLanded = 0, sentLanded = 0;
async function syncCareer() {
  const n = sessionLanded;
  try {
    const r = await fetch(CAREER_URL, n > sentLanded ? { method: 'POST', body: JSON.stringify({ session, landed: n }) } : {});
    if (r.ok) { serverTotal = (await r.json()).total; sentLanded = Math.max(sentLanded, n); }
  } catch {}
  setTimeout(syncCareer, 3000);
}
syncCareer();
addEventListener('pagehide', () => { if (sessionLanded > sentLanded) navigator.sendBeacon(CAREER_URL, JSON.stringify({ session, landed: sessionLanded })); });
let nextId = 301, tick = 0, spawnTimer = 0;
let windX = 0.008, windY = 0.004, planetRot = 0;
let ships = [], advs = [], beams = [], bursts = [];
let storms = [
  { nx: 0.12, ny: -0.18, vx: 0.014, vy: 0.010, r: 0.13, kind: 'SQUALL' },
  { nx: -0.18, ny: 0.16, vx: -0.011, vy: 0.013, r: 0.11, kind: 'ION' },
];

// Auto-turret. Its aim is learned, not scripted: every weight starts at 0, so at first it shoots at where the target is now.
// Each shell takes time to fly. When it arrives the turret sees where the target really went, and corrects its weights by that error.
// It senses hostile positions only. It is never told a hostile's kind, speed or next move.
const BRAIN_KEY = 'l26-turret-v1', SHELL_SPEED = 1.4, HIT_RADIUS = 0.05, LEARN_RATE = 0.05, WINDOW = 40;
const turret = {
  learn: true, side: [0, 0, 0, 0], out: [0, 0, 0, 0], // weights for sideways and outward movement
  lessons: 0, shots: 0, hits: 0, kills: 0, recent: [], curve: [], cooldown: 0, priorityId: null,
};
try {
  const b = JSON.parse(localStorage.getItem(BRAIN_KEY));
  if (b && [...b.side, ...b.out].length === 8 && [...b.side, ...b.out, b.lessons].every(Number.isFinite)) Object.assign(turret, { side: b.side, out: b.out, lessons: b.lessons, curve: b.curve.filter(Number.isFinite).slice(-60) });
} catch {}
function saveBrain() { try { localStorage.setItem(BRAIN_KEY, JSON.stringify({ side: turret.side, out: turret.out, lessons: turret.lessons, curve: turret.curve })); } catch {} }
function forget() {
  Object.assign(turret, { side: [0, 0, 0, 0], out: [0, 0, 0, 0], lessons: 0, shots: 0, hits: 0, kills: 0, recent: [], curve: [] }); shells = [];
  try { localStorage.removeItem(BRAIN_KEY); } catch {}
}
let shells = [];

const dragsByPtr = new Map();
const handCursors = new Map();

function curMap() { return MAPS[mapIdx]; }

function spawnFriendly() {
  const cap = Math.min(44, 6 + lvl * 3 + mapIdx * 4);
  if (ships.length >= cap) return;
  const r = Math.random();
  const cls = r < 0.08 ? FRIENDLIES[4] : r < 0.24 ? FRIENDLIES[3] : r < 0.42 ? FRIENDLIES[2] : r < 0.72 ? FRIENDLIES[1] : FRIENDLIES[0];
  const pads = curMap().pads;
  const pad = pads[Math.floor(Math.random() * pads.length)].id;
  // Spawn WAY out on the deep-space orbital horizon (radius 1.08) so Hand has huge vision!
  const ang = Math.random() * Math.PI * 2;
  const nx = Math.cos(ang) * 1.08, ny = Math.sin(ang) * 1.08;
  ships.push({
    id: cls.kind + nextId++, kind: cls.kind, pts: cls.pts, speed: cls.speed,
    r: cls.r, fuel: cls.kind === 'MED' ? 58 : 100, fuelRate: cls.fuelRate,
    alt: 3, // Enter at FL500 deep orbit!
    pad, nx, ny,
    vx: -Math.cos(ang) * cls.speed, vy: -Math.sin(ang) * cls.speed,
    path: [], marshal: false, orbitAng: ang,
  });
}

// Hostiles always outgun the turret: they send at least 10% more hull than it could destroy even if every shot hit.
// The barrel gets faster with the game level. That part is a fixed schedule; only the aim is learned.
function fireRate() { return Math.min(3.3, 0.4 + (lvl - 1) * 0.25); }
function hitRate() { return turret.recent.length ? turret.recent.reduce((n, h) => n + h, 0) / turret.recent.length : 0; }
function ourPower() { return fireRate() * hitRate(); }
function theirPower() { return fireRate() * (1.10 + lvl * 0.01); }
let advPool = 0, hullSent = 0;

function spawnAdversaries(dt) {
  advPool += theirPower() * dt;
  const hp = 2 + lvl;
  if (advPool < hp) return;
  advPool -= hp; hullSent += hp;
  const ang = Math.random() * Math.PI * 2;
  const spd = 0.068 + lvl * 0.005;
  // Divers come straight in, curvers circle in, weavers swing side to side. Higher levels swing harder and dodge more often.
  const kind = Math.random(), swing = Math.min(0.34, 0.15 + lvl * 0.004) * (Math.random() < 0.5 ? -1 : 1);
  advs.push({
    drift: kind < 0.2 ? 0 : kind < 0.6 ? swing : 0, weave: kind < 0.6 ? 0 : swing, beat: 1.4 + Math.random() * 0.8, phase: Math.random() * 6.283, jink: nextJink(), track: [],
    id: 'ADV' + nextId++, nx: Math.cos(ang) * 1.12, ny: Math.sin(ang) * 1.12, alt: 1 + (Math.random() < 0.5 ? 1 : 0),
    vx: -Math.cos(ang) * spd, vy: -Math.sin(ang) * spd, speed: spd, hp, maxHp: hp,
  });
}

function nextJink() { return Math.max(1.6, 4 - lvl * 0.02) * (0.5 + Math.random()); }
// Moves a hostile inward at its own speed while it swings sideways, and records the track the turret sees.
function moveHostile(a, dt) {
  const r = Math.hypot(a.nx, a.ny), ux = a.nx / r, uy = a.ny / r;
  a.phase += a.beat * dt;
  if ((a.jink -= dt) <= 0) { a.jink = nextJink(); a.drift *= -1; a.phase += Math.PI; } // sudden dodge: nothing gives it away
  const across = (a.drift + a.weave * Math.sin(a.phase)) * Math.min(1, r / 0.35);
  a.vx = -ux * a.speed - uy * across; a.vy = -uy * a.speed + ux * across;
  a.nx += a.vx * dt; a.ny += a.vy * dt;
  a.track.push([a.nx, a.ny]); if (a.track.length > 25) a.track.shift();
}

// What the turret can see, from positions alone: sideways speed, sideways acceleration and closing speed, scaled by shell flight time.
function sense(a, t) {
  const k = a.track, n = k.length - 1, r = Math.hypot(a.nx, a.ny), ux = a.nx / r, uy = a.ny / r;
  const speed = (i, j) => [(k[i][0] - k[j][0]) / (i - j) * 60, (k[i][1] - k[j][1]) / (i - j) * 60];
  const now = speed(n, n - 6), old = speed(n - 18, n - 24), side = now[1] * ux - now[0] * uy, was = old[1] * ux - old[0] * uy;
  return { ux, uy, f: [side * t, (side - was) / 0.3 * t * t, side * t * t * t, (now[0] * ux + now[1] * uy) * t] };
}
const dot = (w, f) => w.reduce((n, v, i) => n + v * f[i], 0);

function fireTurret(dt) {
  landShells(dt);
  if (turret.cooldown > 0) { turret.cooldown -= dt; return; }
  // Hand-tagged hostile first, otherwise the closest one in range
  const inRange = advs.filter((a) => a.track.length > 24 && Math.hypot(a.nx, a.ny) < 0.92);
  if (!inRange.length) return;
  const tgt = inRange.find((a) => a.id === turret.priorityId) || inRange.reduce((b, a) => Math.hypot(a.nx, a.ny) < Math.hypot(b.nx, b.ny) ? a : b);
  turret.cooldown = 1 / fireRate();
  const t = Math.hypot(tgt.nx, tgt.ny) / SHELL_SPEED, { ux, uy, f } = sense(tgt, t), side = dot(turret.side, f), out = dot(turret.out, f);
  const x = tgt.nx + ux * out - uy * side, y = tgt.ny + uy * out + ux * side;
  shells.push({ id: tgt.id, fromX: tgt.nx, fromY: tgt.ny, ux, uy, f, side, out, x, y, alt: tgt.alt, t: 0, flight: t });
}

function landShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i]; s.t += dt;
    if (s.t < s.flight) continue;
    shells.splice(i, 1);
    const tgt = advs.find((a) => a.id === s.id);
    if (!tgt) continue; // already gone, nothing to learn from
    const hit = Math.hypot(tgt.nx - s.x, tgt.ny - s.y) < HIT_RADIUS;
    const p0 = project3D(0, 0, 0.4), p1 = project3D(s.x, s.y, s.alt);
    beams.push({ x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y, alpha: 1, col: hit ? '#34d399' : '#fbbf24' });
    turret.shots++; turret.recent.push(hit ? 1 : 0); if (turret.recent.length > WINDOW) turret.recent.shift();
    if (turret.learn) {
      const dx = tgt.nx - s.fromX, dy = tgt.ny - s.fromY, size = 0.002 + dot(s.f, s.f);
      const sideMiss = dy * s.ux - dx * s.uy - s.side, outMiss = dx * s.ux + dy * s.uy - s.out;
      s.f.forEach((v, k) => { turret.side[k] += LEARN_RATE * sideMiss * v / size; turret.out[k] += LEARN_RATE * outMiss * v / size; });
      turret.lessons++;
    }
    if (turret.shots % 20 === 0) { turret.curve.push(Math.round(hitRate() * 100)); if (turret.curve.length > 60) turret.curve.shift(); saveBrain(); }
    if (!hit) continue;
    turret.hits++; tgt.hp--;
    if (tgt.hp <= 0) {
      turret.kills++; score += 120;
      const bp = project3D(tgt.nx, tgt.ny, tgt.alt);
      bursts.push({ x: bp.x, y: bp.y, r: 6, alpha: 1, label: 'PDS KILL +120', col: '#fbbf24' });
      advs = advs.filter((a) => a.id !== tgt.id);
      if (turret.priorityId === tgt.id) turret.priorityId = null;
    }
  }
}

function syncHud() {
  document.getElementById('lvl').textContent = String(lvl);
  document.getElementById('landed').textContent = landed.toLocaleString();
  document.getElementById('score').textContent = score.toLocaleString();
  document.getElementById('active').textContent = String(ships.length);
  document.getElementById('advCount').textContent = String(advs.length);
  document.getElementById('lives').textContent = String(lives);
  const acc = turret.recent.length ? Math.round(hitRate() * 100) + '%' : '-';
  document.getElementById('pdsLvl').textContent = acc;
  document.getElementById('pdsStats').textContent = acc + ' · ' + turret.lessons.toLocaleString() + ' lessons';
  const pts = turret.curve.map((v, i) => (turret.curve.length > 1 ? i / (turret.curve.length - 1) * 300 : 0).toFixed(1) + ',' + (39 - v * 0.38).toFixed(1));
  document.getElementById('pdsCurve').setAttribute('points', pts.join(' '));
  const pw = document.getElementById('power');
  pw.textContent = 'US ' + ourPower().toFixed(2) + ' < THEM ' + theirPower().toFixed(2);
  pw.dataset.sent = hullSent; pw.dataset.dealt = turret.hits;
  document.getElementById('wxHud').textContent = 'WX: ' + Math.round(Math.hypot(windX, windY) * 1800) + 'KT · ' + storms.length + ' STORMS';
  document.getElementById('totalCareer').textContent = serverTotal === null ? '-' : (serverTotal + sessionLanded - sentLanded).toLocaleString();
}

function renderStrips() {
  const advHtml = advs.slice(0, 6).map((a) => {
    const p = project3D(a.nx, a.ny, a.alt);
    return \`<div class="strip adv" data-adv="\${a.id}" data-x="\${Math.round(p.x)}" data-y="\${Math.round(p.y)}">
      <div class="sRow"><b>⚠ \${a.id}</b><span>HULL \${a.hp}/\${a.maxHp}</span><button class="fire" data-id="\${a.id}" data-act="tag">TAG PDS</button></div>
    </div>\`;
  }).join('');

  const fHtml = [...ships].sort((a, b) => a.fuel - b.fuel).slice(0, 18).map((s) => {
    const p = project3D(s.nx, s.ny, s.alt);
    const cls = ['gnd','fl100','fl300','fl500'][s.alt];
    const st = s.marshal ? '[MARSHAL]' : s.path.length ? '[VEC]' : '[FREE]';
    return \`<div class="strip \${cls}" data-ship="\${s.id}" data-x="\${Math.round(p.x)}" data-y="\${Math.round(p.y)}" data-alt="\${s.alt}" data-pad="\${s.pad}" data-fuel="\${Math.round(s.fuel)}" data-kind="\${s.kind}" data-state="\${st}">
      <div class="sRow"><b>\${s.id} (+\${s.pts})</b><span style="color:\${ALT_COLS[s.alt]}">\${ALT_NAMES[s.alt]}</span><span>→\${s.pad} \${Math.round(s.fuel)}%</span></div>
      <div class="acts">
        <button data-id="\${s.id}" data-act="up">▲</button>
        <button data-id="\${s.id}" data-act="down">▼</button>
        <button data-id="\${s.id}" data-act="marshal">M</button>
        <button data-id="\${s.id}" data-act="waveoff">W</button>
      </div>
    </div>\`;
  }).join('');
  stripsEl.innerHTML = advHtml + fHtml;
}

stripsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-id]');
  if (!btn || gameOver) return;
  const id = btn.getAttribute('data-id'), act = btn.getAttribute('data-act');
  if (act === 'tag') { turret.priorityId = id; return; }
  const s = ships.find((p) => p.id === id);
  if (!s) return;
  if (act === 'up') s.alt = Math.min(3, s.alt + 1);
  else if (act === 'down') { s.alt = Math.max(0, s.alt - 1); if (s.alt < 2) s.marshal = false; }
  else if (act === 'marshal') { s.alt = 2; s.marshal = true; s.path = []; s.orbitAng = Math.atan2(s.ny, s.nx); }
  else if (act === 'waveoff') { s.alt = 1; s.marshal = false; s.path = [{ nx: s.nx * 1.45, ny: s.ny * 1.45 }]; }
});

document.querySelectorAll('.maps button').forEach((b) => {
  b.onclick = () => {
    mapIdx = Number(b.getAttribute('data-map'));
    document.querySelectorAll('.maps button').forEach((x) => x.classList.toggle('active', x === b));
    resetGame();
  };
});

function resetGame() {
  lvl = 1; landed = 0; score = 0; lives = 8; gameOver = false;
  ships = []; advs = []; beams = []; bursts = []; shells = []; advPool = 0;
  dragsByPtr.clear(); handCursors.clear();
  document.getElementById('over').classList.remove('show');
  for (let i = 0; i < 4; i++) spawnFriendly();
  syncHud(); renderStrips();
}
document.getElementById('restartBtn').onclick = () => document.querySelector('.maps button[data-map="0"]').click();
document.getElementById('resetSmall').onclick = resetGame;
document.getElementById('forgetBtn').onclick = () => { forget(); syncHud(); };

canvas.onpointerdown = (e) => {
  if (gameOver) return;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const pid = e.pointerId || 1;
  handCursors.set(pid, { x: mx, y: my, down: true, ts: performance.now() });
  // Check if clicking a hostile to designate for Auto-Turret!
  const hitAdv = advs.find((a) => { const p = project3D(a.nx, a.ny, a.alt); return Math.hypot(p.x - mx, p.y - my) < 28; });
  if (hitAdv) { turret.priorityId = hitAdv.id; return; }
  const hit = ships.find((s) => { const p = project3D(s.nx, s.ny, s.alt); return Math.hypot(p.x - mx, p.y - my) < 38; }) || null;
  if (hit) {
    dragsByPtr.set(pid, hit);
    hit.marshal = false;
    hit.path = [unproject2D(mx, my, hit.alt)];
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
  const wp = unproject2D(mx, my, active.alt);
  const last = active.path[active.path.length - 1];
  if (!last || Math.hypot(wp.nx - last.nx, wp.ny - last.ny) > 0.04) active.path.push(wp);
};
window.onpointerup = (e) => {
  const pid = (e && e.pointerId) || 1;
  dragsByPtr.delete(pid);
  if (handCursors.has(pid)) handCursors.get(pid).down = false;
};

const ROLE_LABELS = ['CTR-1','CTR-2','TRAC-3','TRAC-4','TRAC-5','TRAC-6','LSO-7','LSO-8','PDS-9','PDS-10'];
const ROLE_COLS   = ['#818cf8','#38bdf8','#fbbf24','#f59e0b','#a78bfa','#c084fc','#34d399','#10b981','#f43f5e','#fb7185'];

function frame() {
  tick++;
  const dt = 1 / 60;
  planetRot += 0.0025;

  if (!gameOver) {
    // Dynamic planetary wind + shifting squalls
    windX = Math.cos(tick * 0.002) * 0.010;
    windY = Math.sin(tick * 0.0017) * 0.007;
    for (const st of storms) {
      st.nx += st.vx * dt; st.ny += st.vy * dt;
      if (Math.hypot(st.nx, st.ny) > 0.58) { st.vx *= -1; st.vy *= -1; }
    }

    spawnTimer += dt;
    if (spawnTimer >= Math.max(0.55, 2.0 - lvl * 0.14)) { spawnTimer = 0; spawnFriendly(); }
    spawnAdversaries(dt);

    fireTurret(dt);

    // Move adversaries toward starport core
    for (let i = advs.length - 1; i >= 0; i--) {
      const a = advs[i];
      moveHostile(a, dt);
      if (Math.hypot(a.nx, a.ny) < 0.09) {
        lives = Math.max(0, lives - 1);
        const bp = project3D(0, 0, 0);
        bursts.push({ x: bp.x, y: bp.y, r: 8, alpha: 1, label: 'CORE HIT!', col: '#f43f5e' });
        advs.splice(i, 1);
        if (lives <= 0) { gameOver = true; document.getElementById('overStats').textContent = 'Lvl ' + lvl + ' · ' + landed + ' Landed · Score ' + score + ' · turret hits ' + Math.round(hitRate() * 100) + '%'; document.getElementById('over').classList.add('show'); }
      }
    }

    // Move friendlies
    const pads = curMap().pads;
    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.fuel -= s.fuelRate * dt;
      if (s.fuel <= 0) {
        lives = Math.max(0, lives - 1);
        const bp = project3D(s.nx, s.ny, s.alt);
        bursts.push({ x: bp.x, y: bp.y, r: 8, alpha: 1, label: 'BINGO FUEL', col: '#f43f5e' });
        ships.splice(i, 1);
        continue;
      }
      if (s.marshal) {
        s.orbitAng += (s.speed / 0.72) * dt;
        const tx = Math.cos(s.orbitAng) * 0.72, ty = Math.sin(s.orbitAng) * 0.72;
        const dx = tx - s.nx, dy = ty - s.ny, d = Math.hypot(dx, dy) || 1;
        s.vx = (dx / d) * s.speed; s.vy = (dy / d) * s.speed;
      } else if (s.path.length) {
        const wp = s.path[0];
        const dx = wp.nx - s.nx, dy = wp.ny - s.ny, d = Math.hypot(dx, dy);
        if (d < 0.04) s.path.shift();
        else { s.vx = (dx / d) * s.speed; s.vy = (dy / d) * s.speed; }
      }
      // Planetary wind gently nudges lower-altitude craft (FL100/GND)
      const wScale = s.alt <= 1 ? 0.5 : 0.1;
      s.nx += (s.vx + windX * wScale) * dt;
      s.ny += (s.vy + windY * wScale) * dt;
      if (Math.hypot(s.nx, s.ny) > 1.2) { s.vx *= -1; s.vy *= -1; }

      // Storm hazard only hits FL100/GND
      if (s.alt <= 1 && storms.some((st) => Math.hypot(s.nx - st.nx, s.ny - st.ny) < st.r)) {
        s.alt = 2; // Auto-climb emergency turbulence push to FL300!
        const bp = project3D(s.nx, s.ny, s.alt);
        bursts.push({ x: bp.x, y: bp.y, r: 6, alpha: 1, label: 'WIND SHEAR ↑', col: '#fbbf24' });
      }

      // Touchdown on assigned pad at GND!
      const pad = pads.find((p) => p.id === s.pad) || pads[0];
      if (s.alt === 0 && Math.hypot(s.nx - pad.nx, s.ny - pad.ny) < 0.075) {
        landed++; sessionLanded++; score += s.pts;
        if (landed % 5 === 0 && lives > 0 && lives < 8) {
          lives++;
          const c = project3D(0, 0, 0);
          bursts.push({ x: c.x, y: c.y, r: 8, alpha: 1, label: 'SHIELD +1', col: '#34d399' });
        }
        lvl = 1 + Math.floor(landed / 8);
        // Auto-upgrade starport map as volume scales!
        const targetMap = Math.min(3, Math.floor((lvl - 1) / 2));
        if (targetMap > mapIdx) {
          mapIdx = targetMap;
          // Ships already in the air keep their pad if it still exists, else get one on the new map
          const next = curMap().pads;
          ships.forEach((o, k) => { if (!next.some((q) => q.id === o.pad)) { o.pad = next[k % next.length].id; o.path = []; } });
          document.querySelectorAll('.maps button').forEach((x, idx) => x.classList.toggle('active', idx === mapIdx));
        }
        const bp = project3D(pad.nx, pad.ny, 0);
        bursts.push({ x: bp.x, y: bp.y, r: 8, alpha: 1, label: '+' + s.pts + ' (' + s.kind + ')', col: '#34d399' });
        ships.splice(i, 1);
      }
    }

    // Same-altitude collision check
    const dead = new Set();
    for (let i = 0; i < ships.length; i++) {
      for (let j = i + 1; j < ships.length; j++) {
        if (ships[i].alt !== ships[j].alt) continue;
        if (Math.hypot(ships[i].nx - ships[j].nx, ships[i].ny - ships[j].ny) < 0.048) {
          dead.add(i); dead.add(j);
          lives = Math.max(0, lives - 1);
          const bp = project3D(ships[i].nx, ships[i].ny, ships[i].alt);
          bursts.push({ x: bp.x, y: bp.y, r: 8, alpha: 1, label: 'MID-AIR', col: '#f43f5e' });
        }
      }
    }
    if (dead.size) ships = ships.filter((_, i) => !dead.has(i));
    if (lives <= 0) { gameOver = true; document.getElementById('overStats').textContent = 'Lvl ' + lvl + ' · ' + landed + ' Landed · Score ' + score; document.getElementById('over').classList.add('show'); }
    if (gameOver || tick % 10 === 0) { syncHud(); renderStrips(); }
  }

  // DRAW 3D PLANETARY STARPORT
  ctx.fillStyle = '#03060f';
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.5, cy = H * 0.54, rx = Math.min(W, H) * 0.44;
  // Planetary globe glow + surface dome
  const pg = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx * 0.92);
  pg.addColorStop(0, 'rgba(14,116,144,0.28)');
  pg.addColorStop(0.65, 'rgba(15,23,42,0.55)');
  pg.addColorStop(1, 'rgba(3,6,15,0)');
  ctx.fillStyle = pg;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx * 0.92, rx * 0.92 * 0.72, 0, 0, Math.PI * 2); ctx.fill();

  // 3D Orbital altitude rings (Deep Horizon FL500, Marshal FL300, Inner Approach)
  for (const [rad, col, lbl] of [[1.05,'rgba(129,140,248,0.22)','DEEP ORBIT HORIZON (FL500)'],[0.72,'rgba(56,189,248,0.28)','MARSHAL RING (FL300)'],[0.38,'rgba(52,211,153,0.22)','STARPORT RING (GND)']]) {
    ctx.strokeStyle = col; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * rad, rx * rad * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = col; ctx.font = 'bold 9px ui-monospace,monospace';
    ctx.fillText(lbl, cx - 72, cy - rx * rad * 0.72 - 4);
  }
  // Rotating planetary meridian lines for 3D depth
  ctx.strokeStyle = 'rgba(56,189,248,0.08)';
  for (let m = 0; m < 6; m++) {
    const a = planetRot + (m / 6) * Math.PI;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.72 * Math.abs(Math.cos(a)), rx * 0.72 * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Storms (3D ellipses on FL100 plane)
  for (const st of storms) {
    const p = project3D(st.nx, st.ny, 1);
    const sr = st.r * rx;
    const sg = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, sr);
    sg.addColorStop(0, st.kind === 'ION' ? 'rgba(167,139,250,0.45)' : 'rgba(244,63,94,0.42)');
    sg.addColorStop(1, 'rgba(244,63,94,0.02)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, sr, sr * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fda4af'; ctx.font = 'bold 9px ui-monospace,monospace';
    ctx.fillText(st.kind, p.x - 16, p.y + 3);
  }

  // Starport Central Auto-Turret Core
  const core = project3D(0, 0, 0.4);
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath(); ctx.arc(core.x, core.y, 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(251,191,36,0.45)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(core.x, core.y, 14, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 9px ui-monospace,monospace';
  ctx.fillText('PDS ' + Math.round(hitRate() * 100) + '%', core.x - 18, core.y + 24);

  // Pads (GND)
  for (const pad of curMap().pads) {
    const p = project3D(pad.nx, pad.ny, 0);
    ctx.strokeStyle = pad.col; ctx.lineWidth = 2.5;
    ctx.strokeRect(p.x - 18, p.y - 8, 36, 16);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 10px ui-monospace,monospace';
    ctx.fillText(pad.id, p.x - 7, p.y + 4);
  }

  // Friendlies + 3D altitude drop-sticks to planetary surface!
  for (const s of ships) {
    const p = project3D(s.nx, s.ny, s.alt);
    const gnd = project3D(s.nx, s.ny, 0);
    const col = ALT_COLS[s.alt];
    // 3D vertical altitude tether
    ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(gnd.x, gnd.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.fillStyle = 'rgba(148,163,184,0.35)';
    ctx.beginPath(); ctx.arc(gnd.x, gnd.y, 2, 0, Math.PI * 2); ctx.fill();

    if (s.path.length) {
      ctx.strokeStyle = col; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      for (const wp of s.path) { const qp = project3D(wp.nx, wp.ny, s.alt); ctx.lineTo(qp.x, qp.y); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = s.fuel < 26 ? '#f43f5e' : col;
    ctx.beginPath(); ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 9px ui-monospace,monospace';
    ctx.fillText(s.id + ' ' + ALT_NAMES[s.alt], p.x + s.r + 4, p.y - 2);
  }

  // Adversaries
  for (const a of advs) {
    const p = project3D(a.nx, a.ny, a.alt);
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x + 7, p.y + 6); ctx.lineTo(p.x - 7, p.y + 6); ctx.closePath(); ctx.fill();
    if (turret.priorityId === a.id) {
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, 13, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#fda4af'; ctx.font = 'bold 9px ui-monospace,monospace';
    ctx.fillText(a.id + ' ' + a.hp + '/' + a.maxHp, p.x + 9, p.y + 3);
  }

  // Shells in flight, and the point each one is aimed at
  for (const s of shells) {
    const k = s.t / s.flight, p = project3D(s.x * k, s.y * k, 0.4 + (s.alt - 0.4) * k), q = project3D(s.x, s.y, s.alt);
    ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(253,230,138,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.x - 5, q.y); ctx.lineTo(q.x + 5, q.y); ctx.moveTo(q.x, q.y - 5); ctx.lineTo(q.x, q.y + 5); ctx.stroke();
  }

  // Turret hit and miss flashes
  for (let i = beams.length - 1; i >= 0; i--) {
    const b = beams[i]; b.alpha -= 0.08;
    if (b.alpha <= 0) { beams.splice(i, 1); continue; }
    ctx.save(); ctx.globalAlpha = b.alpha; ctx.strokeStyle = b.col; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke(); ctx.restore();
  }

  // Bursts
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.r += 1.3; b.alpha -= 0.022;
    if (b.alpha <= 0) { bursts.splice(i, 1); continue; }
    ctx.save(); ctx.globalAlpha = b.alpha; ctx.strokeStyle = b.col; ctx.fillStyle = b.col;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 10px ui-monospace,monospace'; ctx.fillText(b.label, b.x + 8, b.y - 6); ctx.restore();
  }

  // 10-Hand Crew Cursors
  const nowC = performance.now();
  for (const [pid, hc] of handCursors.entries()) {
    if (nowC - hc.ts > 2200) { handCursors.delete(pid); continue; }
    const idx = (pid - 1) % 10;
    ctx.save(); ctx.strokeStyle = ROLE_COLS[idx]; ctx.fillStyle = ROLE_COLS[idx]; ctx.lineWidth = hc.down ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(hc.x, hc.y, hc.down ? 11 : 6, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 9px ui-monospace,monospace'; ctx.fillText(ROLE_LABELS[idx], hc.x + 12, hc.y + 3); ctx.restore();
  }

  requestAnimationFrame(frame);
}

resetGame();
frame();
</script>
</body>
</html>`;
