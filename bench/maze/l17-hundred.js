export const L17_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L17 · HUNDRED HANDS — Holding Water (Impossible for Human Hands)</title>
<style>
  :root { --bg:#04070e; --line:#1b2640; --fg:#eaf0ff; --mut:#7e8db3; --cyan:#22d3ee; --green:#10b981; --amber:#f59e0b; --violet:#a78bfa; --red:#f43f5e; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:10px; padding:9px 14px; border-bottom:1px solid var(--line); background:#080c17; }
  .badge { padding:3px 8px; border-radius:6px; font-weight:700; font-size:11px; letter-spacing:.05em; border:1px solid var(--line); }
  .b-cyan { background:#0c2832; color:var(--cyan); border-color:#164e63; }
  .b-violet { background:#1e1338; color:var(--violet); border-color:#4c1d95; }
  .mode-btn { padding:5px 12px; border-radius:999px; font:800 11px ui-monospace,monospace; cursor:pointer; border:1px solid var(--cyan); background:#0c2832; color:var(--cyan); }
  .mode-btn.human { border-color:var(--red); background:#2a0f19; color:var(--red); }
  .stats { margin-left:auto; display:flex; gap:16px; font-size:12px; }
  .stats b { font-size:15px; }
  canvas { display:block; width:100vw; height:calc(100vh - 46px); }
</style>
</head>
<body>
<div class="top">
  <span class="badge b-cyan">L17 · HUNDRED HANDS</span>
  <span class="badge b-violet">HOLDING WATER IN MID-AIR · 100 PALMS vs 2 HUMAN HANDS</span>
  <button class="mode-btn" id="modeBtn">MODE: 100 ROBOT HANDS (SWARM)</button>
  <div class="stats">
    <span>HELD <b id="heldVal" style="color:var(--cyan)">0%</b></span>
    <span>SPILLED <b id="spillVal" style="color:var(--red)">0</b></span>
    <span>BASINS <b id="basinVal" style="color:var(--green)">5/5</b></span>
  </div>
</div>
<canvas id="c"></canvas>

<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 1280, H = 754;
function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight - 46; }
resize();
window.addEventListener('resize', resize);

let swarmMode = true;
const modeBtn = document.getElementById('modeBtn');
modeBtn.onclick = () => {
  swarmMode = !swarmMode;
  modeBtn.className = 'mode-btn' + (swarmMode ? '' : ' human');
  modeBtn.textContent = swarmMode ? 'MODE: 100 ROBOT HANDS (SWARM)' : 'MODE: 2 HUMAN HANDS (TRY NOT TO SPILL!)';
};

let mouseX = W / 2, mouseY = H / 2;
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouseX = e.clientX - r.left;
  mouseY = e.clientY - r.top;
});

// 5 floating hydro-basins that the 100 hands must keep suspended in mid-air!
const BASINS = 5;
const N = 4200; // luminous water/sand droplets
const px = new Float32Array(N), py = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N);
const pBasin = new Uint8Array(N);

function resetDrop(i) {
  const b = i % BASINS;
  pBasin[i] = b;
  const bx = (W / (BASINS + 1)) * (b + 1);
  px[i] = bx + (Math.random() - 0.5) * 90;
  py[i] = 40 + Math.random() * 120;
  vx[i] = (Math.random() - 0.5) * 1.4;
  vy[i] = Math.random() * 1.5;
}
for (let i = 0; i < N; i++) resetDrop(i);

let t = 0, spilled = 0, heldCount = 0;
const handsX = new Float32Array(100);
const handsY = new Float32Array(100);

function frame() {
  t += 0.025;
  ctx.fillStyle = 'rgba(4, 7, 14, 0.28)';
  ctx.fillRect(0, 0, W, H);

  // Compute 5 moving mid-air target basins
  const bx = [], by = [];
  for (let b = 0; b < BASINS; b++) {
    bx[b] = (W / (BASINS + 1)) * (b + 1) + Math.sin(t * 0.9 + b * 1.3) * 34;
    by[b] = H * 0.48 + Math.cos(t * 1.1 + b * 1.1) * 68;
  }

  // Position 100 coordinated hands (20 hands cupping & juggling each floating water sphere!) OR 2 human hands
  const activeHands = swarmMode ? 100 : 2;
  if (swarmMode) {
    for (let h = 0; h < 100; h++) {
      const b = h % BASINS;
      const idx = Math.floor(h / BASINS);
      const ang = (idx / 20) * Math.PI * 2 + t * (b % 2 === 0 ? 1.4 : -1.4);
      const rad = 52 + Math.sin(t * 2 + idx) * 14;
      handsX[h] = bx[b] + Math.cos(ang) * rad;
      handsY[h] = by[b] + Math.sin(ang) * rad + 18;
    }
  } else {
    handsX[0] = mouseX - 42; handsY[0] = mouseY;
    handsX[1] = mouseX + 42; handsY[1] = mouseY;
  }

  // Physics: gravity pulls water down; nearby hands cup & lift droplets in mid-air!
  heldCount = 0;
  for (let i = 0; i < N; i++) {
    vy[i] += 0.22; // gravity
    let x = px[i], y = py[i];

    if (swarmMode) {
      // Fast basin-local hand cupping (20 palms per basin)
      const b = pBasin[i];
      const dx = bx[b] - x, dy = by[b] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 14000) {
        const d = Math.sqrt(d2) + 1;
        vx[i] += (dx / d) * 0.48 - dy * 0.0022;
        vy[i] += (dy / d) * 0.56 - 0.21;
        heldCount++;
      }
    } else {
      for (let h = 0; h < 2; h++) {
        const dx = handsX[h] - x, dy = handsY[h] - y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 6500) {
          const d = Math.sqrt(d2) + 1;
          vx[i] += (dx / d) * 0.55;
          vy[i] += (dy / d) * 0.55 - 0.35;
          heldCount++;
        }
      }
    }

    vx[i] *= 0.96; vy[i] *= 0.96;
    x += vx[i]; y += vy[i];
    if (y > H - 4) { spilled++; resetDrop(i); continue; }
    if (x < 4) { x = 4; vx[i] = Math.abs(vx[i]); }
    if (x > W - 4) { x = W - 4; vx[i] = -Math.abs(vx[i]); }
    px[i] = x; py[i] = y;
  }

  // Draw droplets
  const colors = ['#22d3ee', '#38bdf8', '#818cf8', '#34d399', '#a78bfa'];
  for (let i = 0; i < N; i++) {
    ctx.fillStyle = colors[pBasin[i]];
    ctx.fillRect(px[i], py[i], 2.2, 2.2);
  }

  // Draw the 100 robotic palms (or 2 human hands)
  for (let h = 0; h < activeHands; h++) {
    ctx.strokeStyle = swarmMode ? 'rgba(34,211,238,0.75)' : '#f43f5e';
    ctx.lineWidth = swarmMode ? 1.5 : 3;
    ctx.beginPath();
    ctx.arc(handsX[h], handsY[h], swarmMode ? 7 : 22, 0, Math.PI * 2);
    ctx.stroke();
  }

  const pct = Math.min(100, Math.round((heldCount / N) * 100));
  document.getElementById('heldVal').textContent = pct + '%';
  document.getElementById('spillVal').textContent = spilled.toLocaleString();
  document.getElementById('basinVal').textContent = swarmMode ? '5/5 SUSPENDED' : 'SPILLING!';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
</script>
</body>
</html>`;
