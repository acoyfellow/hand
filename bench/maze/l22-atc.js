export const L22_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L22 · AIR TRAFFIC ATC — Endless Radar Control</title>
<style>
  :root { --bg:#04090d; --panel:#071118; --line:#14323f; --fg:#d9f9ff; --cyan:#22d3ee; --green:#10b981; --amber:#f59e0b; --red:#f43f5e; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 16px; border-bottom:1px solid var(--line); background:#061018; }
  .pill { padding:3px 9px; border-radius:6px; font-weight:800; font-size:11px; background:#082430; color:var(--cyan); border:1px solid #164e63; }
  .stats { margin-left:auto; display:flex; gap:16px; font-weight:800; font-size:12.5px; }
  .wrap { display:grid; grid-template-columns:1fr 270px; height:calc(100vh - 46px); }
  .radar-box { position:relative; overflow:hidden; }
  canvas { display:block; width:100%; height:100%; cursor:crosshair; }
  .side { border-left:1px solid var(--line); background:var(--panel); padding:12px; display:flex; flex-direction:column; gap:8px; overflow:hidden; }
  .strips { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:6px; }
  .strip { padding:7px 9px; border-radius:6px; background:#0a1822; border:1px solid var(--line); display:flex; justify-content:space-between; align-items:center; font-size:11px; }
  .strip.warn { border-color:var(--amber); }
  .strip.storm { border-color:var(--red); }
  .overlay { position:absolute; inset:0; background:rgba(4,9,13,.84); display:none; flex-direction:column; align-items:center; justify-content:center; gap:12px; z-index:20; }
  .overlay.show { display:flex; }
  .btn { padding:8px 16px; border-radius:8px; border:1px solid var(--cyan); background:#082430; color:var(--cyan); font:800 12px ui-monospace,monospace; cursor:pointer; }
  .btn:hover { background:#0e3a4d; }
</style>
</head>
<body>
<div class="top">
  <span class="pill">L22 · AIR TRAFFIC ATC</span>
  <span style="color:#7dd3fc">Drag aircraft to draw flight paths to matching runways · Dodge storm &amp; keep &gt;28px separation</span>
  <div class="stats">
    <span style="color:var(--cyan)">WAVE <b id="wave">1</b></span>
    <span style="color:var(--green)">LANDED <b id="landed">0</b></span>
    <span style="color:var(--amber)">SCORE <b id="score">0</b></span>
    <span style="color:var(--red)">LIVES <b id="lives">3</b> · COLLISIONS <b id="collisions">0</b></span>
  </div>
</div>
<div class="wrap">
  <div class="radar-box">
    <canvas id="c"></canvas>
    <div class="overlay" id="over">
      <div style="font-size:26px;font-weight:900;color:var(--red)">AIRSPACE CLOSED · GAME OVER</div>
      <div id="overStats" style="font-size:14px;color:#cbd5e1"></div>
      <button class="btn" id="restartBtn">PLAY AGAIN</button>
    </div>
  </div>
  <div class="side">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.08em">Active Flight Strips</span>
      <button class="btn" id="resetSmall" style="padding:3px 8px;font-size:10px">RESTART</button>
    </div>
    <div class="strips" id="strips"></div>
  </div>
</div>
<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 1010, H = 674;
function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  W = canvas.width = Math.max(400, Math.round(r.width));
  H = canvas.height = Math.max(300, Math.round(r.height));
}
resize(); window.onresize = resize;

const runways = () => [
  { id: '09L', x: W * 0.24, y: H * 0.50, color: '#22d3ee', r: 30 },
  { id: '27R', x: W * 0.76, y: H * 0.50, color: '#10b981', r: 30 },
];

const _mode = new URLSearchParams(location.search).get('mode');
const UPPER_BOUND = _mode === 'upperbound';
const SWARM_MODE = _mode === 'swarm';
const EXP_MODE = _mode === 'exponential' || SWARM_MODE;
let wave = 1, landed = 0, score = 0, lives = 3, collisions = 0, diverted = 0, peak = 0, gameOver = false;
let nextId = 101, tick = 0, dragging = null, dragCursor = null;
const dragsByPtr = new Map();
const handCursors = new Map();
let planes = [];
let bursts = [];
const storm = { x: 505, y: 337, r: 74, ang: 0 };

function spawnOne(i) {
  const rws = runways();
  const spd = 1.15 + Math.min(wave * 0.16, 1.1);
  const edge = i % 4;
  let x = 30, y = 30;
  if (edge === 0) { x = 40 + ((i * 173) % (W - 80)); y = 26; }
  else if (edge === 1) { x = W - 26; y = 40 + ((i * 137) % (H - 80)); }
  else if (edge === 2) { x = 40 + ((i * 197) % (W - 80)); y = H - 26; }
  else { x = 26; y = 40 + ((i * 151) % (H - 80)); }
  const rw = rws[i % 2];
  const aimX = W * (i % 2 === 0 ? 0.36 : 0.64), aimY = H * (i % 3 === 0 ? 0.25 : 0.75);
  const dx = aimX - x, dy = aimY - y, d = Math.hypot(dx, dy) || 1;
  planes.push({
    id: 'AX' + (nextId++), x, y,
    vx: (dx / d) * spd, vy: (dy / d) * spd, spd,
    rwy: rw.id, color: rw.color, path: [], warn: false, inStorm: false,
  });
}

function spawnWave(w) {
  const count = Math.min(10, 3 + w);
  const spd = 0.55 + Math.min(0.65, (w - 1) * 0.12);
  const rws = runways();
  for (let i = 0; i < count; i++) {
    const edge = i % 4;
    let x = 30, y = 30;
    if (edge === 0) { x = 40 + ((i * 173) % (W - 80)); y = 26; }
    else if (edge === 1) { x = W - 26; y = 40 + ((i * 137) % (H - 80)); }
    else if (edge === 2) { x = 40 + ((i * 197) % (W - 80)); y = H - 26; }
    else { x = 26; y = 40 + ((i * 151) % (H - 80)); }
    const rw = rws[i % 2];
    // Aim slightly off-center toward storm so player MUST actively steer
    const aimX = W * (i % 2 === 0 ? 0.36 : 0.64), aimY = H * (i % 3 === 0 ? 0.25 : 0.75);
    const dx = (aimX - x), dy = (aimY - y);
    const d = Math.hypot(dx, dy) || 1;
    planes.push({
      id: 'AX' + (nextId++),
      x, y,
      vx: (dx / d) * spd,
      vy: (dy / d) * spd,
      spd,
      rwy: rw.id,
      color: rw.color,
      path: [],
      warn: false,
      inStorm: false,
    });
  }
  syncHud();
}

function syncHud() {
  document.getElementById('wave').textContent = String(wave);
  document.getElementById('landed').textContent = String(landed);
  if (planes.length > peak) peak = planes.length;
  const _a = document.getElementById('active'); if (_a) _a.textContent = String(planes.length);
  const _p = document.getElementById('peak'); if (_p) _p.textContent = String(peak);
  document.getElementById('score').textContent = String(score);
  document.getElementById('lives').textContent = String(lives);
  document.getElementById('collisions').textContent = String(collisions);
  const _dv = document.getElementById('diverted'); if (_dv) _dv.textContent = String(diverted);
}


function divertPlane(id) {
  const idx = planes.findIndex((p) => p.id === id);
  if (idx === -1 || gameOver) return;
  const p = planes[idx];
  planes.splice(idx, 1);
  diverted++;
  score = Math.max(0, score - 25);
  bursts.push({ x: p.x, y: p.y, r: 8, alpha: 1, color: '#a855f7', label: 'DIVERT -25' });
  syncHud();
  renderStrips();
}
function toggleSlow(id) {
  const p = planes.find((x) => x.id === id);
  if (!p || gameOver) return;
  p.slow = !p.slow;
  renderStrips();
}
function holdOrbit(id) {
  const p = planes.find((x) => x.id === id);
  if (!p || gameOver) return;
  p.holding = true;
  const r = 46;
  const cx = Math.max(r + 20, Math.min(W - r - 20, p.x));
  const cy = Math.max(r + 20, Math.min(H - r - 20, p.y));
  const pts = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  p.path = pts;
  renderStrips();
}
document.getElementById('strips').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.getAttribute('data-id');
  const act = btn.getAttribute('data-act');
  if (act === 'divert') divertPlane(id);
  else if (act === 'slow') toggleSlow(id);
  else if (act === 'hold') holdOrbit(id);
});

function renderStrips() {
  const el = document.getElementById('strips');
  el.innerHTML = planes.map((p) => {
    const cls = p.inStorm ? 'strip storm' : p.warn ? 'strip warn' : 'strip';
    return '<div class="'+cls+'" data-plane="'+p.id+'" data-x="'+Math.round(p.x)+'" data-y="'+Math.round(p.y)+'" data-rwy="'+p.rwy+'">' +
      '<b style="color:'+p.color+'">'+p.id+'</b>' +
      '<span>('+Math.round(p.x)+','+Math.round(p.y)+') '+(p.warn?'[WARN]':p.path.length?'[ROUTED]':'[FREE]')+'</span>' +
      '<span style="color:'+p.color+'">→ '+p.rwy+'</span>' +
      '<span class="strip-btns">' +
        '<button class="sbtn'+(p.holding?' hold-on':'')+'" data-act="hold" data-id="'+p.id+'" aria-label="Hold '+p.id+'">H</button>' +
        '<button class="sbtn'+(p.slow?' slow-on':'')+'" data-act="slow" data-id="'+p.id+'" aria-label="Slow '+p.id+'">S</button>' +
        '<button class="sbtn divert" data-act="divert" data-id="'+p.id+'" aria-label="Divert '+p.id+'">X</button>' +
      '</span>' +
    '</div>';
  }).join('');
}

function resetGame() {
  wave = 1; landed = 0; score = 0; lives = 3; collisions = 0; diverted = 0; peak = 0; gameOver = false;
  planes = []; bursts = []; dragging = null;
  document.getElementById('over').classList.remove('show');
  spawnWave(1);
  renderStrips();
}

document.getElementById('restartBtn').onclick = resetGame;
document.getElementById('resetSmall').onclick = resetGame;

canvas.onpointerdown = (e) => {
  if (gameOver) return;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const pid = e.pointerId || 1;
  handCursors.set(pid, { x: mx, y: my, down: true, ts: performance.now() });
  const hit = planes.find((p) => Math.hypot(p.x - mx, p.y - my) < 44) || null;
  if (hit) {
    dragging = hit;
    dragsByPtr.set(pid, hit);
    hit.holding = false;
    hit.path = [{ x: mx, y: my }];
  }
  dragCursor = { x: mx, y: my };
};
canvas.onpointermove = (e) => {
  if (gameOver) return;
  const pid = e.pointerId || 1;
  const active = dragsByPtr.get(pid) || dragging;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  if (handCursors.has(pid) || active) handCursors.set(pid, { x: mx, y: my, down: Boolean(active), ts: performance.now() });
  if (!active) return;
  const last = active.path[active.path.length - 1];
  if (!last || Math.hypot(mx - last.x, my - last.y) > 14) {
    active.path.push({ x: mx, y: my }); dragCursor = { x: mx, y: my };
  }
};
window.onpointerup = (e) => {
  const pid = (e && e.pointerId) || 1;
  dragsByPtr.delete(pid);
  if (handCursors.has(pid)) handCursors.get(pid).down = false;
  if (dragsByPtr.size === 0) { dragging = null; dragCursor = null; }
};

function triggerHit(x, y, label) {
  collisions++;
  lives = Math.max(0, lives - 1);
  bursts.push({ x, y, r: 8, alpha: 1, label });
  syncHud();
  if (lives <= 0) {
    gameOver = true;
    document.getElementById('overStats').textContent = 'Wave ' + wave + ' · Landed ' + landed + ' · Score ' + score;
    document.getElementById('over').classList.add('show');
  }
}

function frame() {
  tick++;
  ctx.fillStyle = '#04090d';
  ctx.fillRect(0, 0, W, H);

  // Subtle radar rings
  ctx.strokeStyle = 'rgba(34,211,238,0.10)';
  ctx.lineWidth = 1;
  for (let r = 80; r <= 440; r += 90) {
    ctx.beginPath(); ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2); ctx.stroke();
  }

  // Orbiting storm cell
  if (!gameOver) {
    storm.ang += 0.008;
    storm.x = W * 0.5 + Math.cos(storm.ang) * 48;
    storm.y = H * 0.5 + Math.sin(storm.ang * 1.3) * 38;
  }
  const sg = ctx.createRadialGradient(storm.x, storm.y, 8, storm.x, storm.y, storm.r);
  sg.addColorStop(0, 'rgba(244,63,94,0.48)');
  sg.addColorStop(1, 'rgba(244,63,94,0.03)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(storm.x, storm.y, storm.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(244,63,94,0.7)'; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fda4af'; ctx.font = 'bold 10.5px ui-monospace,monospace';
  ctx.fillText('STORM · NO-FLY', storm.x - 46, storm.y + 4);

  // Draw runways
  const rws = runways();
  for (const rw of rws) {
    ctx.strokeStyle = rw.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(rw.x, rw.y, rw.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = rw.color; ctx.font = 'bold 11px ui-monospace,monospace';
    ctx.fillText('RWY ' + rw.id, rw.x - 24, rw.y + 4);
  }

  if (!gameOver) {
    // Move aircraft along drawn paths or heading
    const toRemove = new Set();
    if (dragCursor) { ctx.beginPath(); ctx.arc(dragCursor.x, dragCursor.y, 14, 0, Math.PI * 2); ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5; ctx.stroke(); }
    for (const p of planes) {
      if (p.path.length > 0) {
        const wp = p.path[0];
        const dx = wp.x - p.x, dy = wp.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 10) p.path.shift();
        else { p.vx = (dx / d) * p.spd * 2.1; p.vy = (dy / d) * p.spd * 2.1; }
      }
      const mult = p.slow ? 0.5 : 1.0;
      p.x += p.vx * mult; p.y += p.vy * mult;
      // Soft bounce off radar edges so planes stay in airspace
      if (p.x < 14 || p.x > W - 14) p.vx *= -1;
      if (p.y < 14 || p.y > H - 14) p.vy *= -1;

      // Check landing on matching runway
      const rw = rws.find((r) => r.id === p.rwy);
      if (rw && Math.hypot(p.x - rw.x, p.y - rw.y) < rw.r) {
        toRemove.add(p.id);
        landed++;
        score += EXP_MODE ? 100 * Math.pow(2, wave - 1) : 100 * wave;
        bursts.push({ x: rw.x, y: rw.y, r: 12, alpha: 0.9, label: '+100' });
        syncHud();
        continue;
      }

      // Check storm hit (real collision!)
      p.inStorm = Math.hypot(p.x - storm.x, p.y - storm.y) < storm.r - 6;
      if (p.inStorm) {
        toRemove.add(p.id);
        triggerHit(p.x, p.y, 'STORM HIT');
        continue;
      }
      p.warn = false;
    }

    // Real plane-to-plane separation & collision detection!
    for (let i = 0; i < planes.length; i++) {
      for (let j = i + 1; j < planes.length; j++) {
        const a = planes[i], b = planes[j];
        if (toRemove.has(a.id) || toRemove.has(b.id)) continue;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 26) {
          toRemove.add(a.id); toRemove.add(b.id);
          triggerHit((a.x + b.x) / 2, (a.y + b.y) / 2, 'MID-AIR');
        } else if (dist < 56) {
          a.warn = true; b.warn = true;
        }
      }
    }

    if (toRemove.size > 0) planes = planes.filter((p) => !toRemove.has(p.id));
    if (EXP_MODE && !gameOver) {
      const targetWave = 1 + Math.floor(landed / 5);
      if (targetWave > wave) wave = targetWave;
      const cap = Math.min(Math.round(4 * Math.pow(1.6, wave - 1)), 32);
      const every = Math.max(16, Math.round(54 / Math.pow(1.3, wave - 1)));
      if (tick % every === 0 && planes.length < cap) {
        spawnOne(nextId);
        syncHud();
      }
    } else if (planes.length === 0 && !gameOver) {
      wave++;
      spawnWave(wave);
    }
  }

  // Draw paths + aircraft
  for (const p of planes) {
    if (p.path.length > 0) {
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      for (const wp of p.path) ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (p.warn) {
      ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, 26, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0f2fe'; ctx.font = 'bold 10.5px ui-monospace,monospace';
    ctx.fillText(p.id + '→' + p.rwy, p.x + 9, p.y - 5);
  }

  // Draw bursts
  for (const b of bursts) {
    b.r += 1.6; b.alpha -= 0.03;
    ctx.strokeStyle = b.label.startsWith('+') ? 'rgba(16,185,129,'+b.alpha+')' : 'rgba(244,63,94,'+b.alpha+')';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = b.label.startsWith('+') ? '#34d399' : '#fda4af';
    ctx.fillText(b.label, b.x - 18, b.y - b.r - 4);
  }
  bursts = bursts.filter((b) => b.alpha > 0.05);

  if (tick % 4 === 0) { renderStrips(); syncHud(); }
  
  const nowC = performance.now();
  const hCols = ['#38bdf8','#f43f5e','#34d399','#fbbf24','#a78bfa','#fb923c','#2dd4bf','#f472b6','#60a5fa','#a3e635'];
  for (const [pid, hc] of handCursors.entries()) {
    if (nowC - hc.ts > 2000) { handCursors.delete(pid); continue; }
    const col = hCols[(pid - 1) % hCols.length];
    ctx.save();
    ctx.strokeStyle = col; ctx.fillStyle = col;
    ctx.lineWidth = hc.down ? 2.5 : 1.5;
    ctx.beginPath(); ctx.arc(hc.x, hc.y, hc.down ? 12 : 7, 0, Math.PI * 2); ctx.stroke();
    ctx.font = 'bold 11px ui-monospace,monospace';
    ctx.fillText('H' + pid, hc.x + 14, hc.y + 4);
    ctx.restore();
  }

  requestAnimationFrame(frame);
}

resetGame();
frame();
</script>
</body>
</html>`;
