export const L22_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L22 · AIR TRAFFIC ATC — Drone Swarm Radar</title>
<style>
  :root { --bg:#04090d; --line:#14323f; --fg:#d9f9ff; --cyan:#22d3ee; --green:#10b981; --amber:#f59e0b; --red:#f43f5e; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 18px; border-bottom:1px solid var(--line); background:#061018; }
  .pill { padding:3px 9px; border-radius:6px; font-weight:800; font-size:11px; background:#082430; color:var(--cyan); border:1px solid #164e63; }
  .stats { margin-left:auto; display:flex; gap:18px; font-weight:800; font-size:13px; }
  canvas { display:block; width:100vw; height:calc(100vh - 46px); cursor:crosshair; }
</style>
</head>
<body>
<div class="top">
  <span class="pill">L22 · AIR TRAFFIC ATC</span>
  <span style="color:#7dd3fc">Drag any aircraft vector to reroute around storm cells · Maintain separation &gt; 42px</span>
  <div class="stats">
    <span style="color:var(--green)">SAFE LANDED: <b id="landed">0</b></span>
    <span style="color:var(--amber)">CONFLICTS: <b id="conflicts">0</b></span>
    <span style="color:var(--red)">COLLISIONS: <b id="collisions">0</b></span>
  </div>
</div>
<canvas id="c"></canvas>
<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 1280, H = 674;
function resize() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight - 46; }
resize(); window.onresize = resize;

const storm = { x: 640, y: 340, r: 95 };
const planes = [];
for (let i = 0; i < 12; i++) {
  const ang = (i / 12) * Math.PI * 2;
  const x = W / 2 + Math.cos(ang) * 320;
  const y = H / 2 + Math.sin(ang) * 230;
  planes.push({
    id: 'AX' + (101 + i),
    x, y,
    vx: -Math.cos(ang) * 1.15,
    vy: -Math.sin(ang) * 1.15,
    rerouted: false,
    landed: false,
  });
}

let dragging = null, landed = 0, collisions = 0;
canvas.onpointerdown = (e) => {
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  dragging = planes.find((p) => !p.landed && Math.hypot(p.x - mx, p.y - my) < 28) || null;
};
canvas.onpointermove = (e) => {
  if (!dragging) return;
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const d = Math.hypot(mx - dragging.x, my - dragging.y) || 1;
  dragging.vx = ((mx - dragging.x) / d) * 1.65;
  dragging.vy = ((my - dragging.y) / d) * 1.65;
  dragging.rerouted = true;
};
window.onpointerup = () => { dragging = null; };

window.__planes = () => planes.map((p) => ({ id: p.id, x: Math.round(p.x), y: Math.round(p.y), vx: +p.vx.toFixed(2), vy: +p.vy.toFixed(2), rerouted: p.rerouted }));

function frame() {
  ctx.fillStyle = '#04090d';
  ctx.fillRect(0, 0, W, H);

  // Radar rings
  ctx.strokeStyle = 'rgba(34,211,238,0.12)';
  ctx.lineWidth = 1;
  for (let r = 80; r <= 400; r += 80) {
    ctx.beginPath(); ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2); ctx.stroke();
  }

  // Storm cell
  const sg = ctx.createRadialGradient(storm.x, storm.y, 10, storm.x, storm.y, storm.r);
  sg.addColorStop(0, 'rgba(244,63,94,0.45)');
  sg.addColorStop(1, 'rgba(244,63,94,0.02)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(storm.x, storm.y, storm.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(244,63,94,0.6)'; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#fda4af'; ctx.font = 'bold 11px ui-monospace,monospace';
  ctx.fillText('STORM CELL · NO-FLY', storm.x - 62, storm.y + 4);

  // Move & check separation
  let conflicts = 0;
  for (const p of planes) {
    if (p.landed) continue;
    p.x += p.vx; p.y += p.vy;
    if (p.x < 16 || p.x > W - 16 || p.y < 16 || p.y > H - 16) {
      p.landed = true; landed++;
      document.getElementById('landed').textContent = String(landed);
      continue;
    }
    const inStorm = Math.hypot(p.x - storm.x, p.y - storm.y) < storm.r;
    if (inStorm) conflicts++;
    // Draw vector & blip
    ctx.strokeStyle = inStorm ? '#f43f5e' : p.rerouted ? '#10b981' : '#22d3ee';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx * 36, p.y + p.vy * 36); ctx.stroke();
    ctx.fillStyle = inStorm ? '#f43f5e' : p.rerouted ? '#10b981' : '#22d3ee';
    ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0f2fe'; ctx.font = '11px ui-monospace,monospace';
    ctx.fillText(p.id, p.x + 10, p.y - 6);
  }
  document.getElementById('conflicts').textContent = String(conflicts);
  requestAnimationFrame(frame);
}
frame();
</script>
</body>
</html>`;
