export const L15_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L15 · CHRONO-PONG 4000 — Year 4000 Robot Pong</title>
<style>
  :root { --bg:#05070e; --line:#1b2540; --fg:#e8f0ff; --mut:#7e8db3; --cyan:#22d3ee; --red:#f43f5e; --violet:#a78bfa; --amber:#f59e0b; --green:#10b981; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid var(--line); background:#080c17; }
  .badge { padding:3px 8px; border-radius:6px; font-weight:700; font-size:11px; letter-spacing:.06em; border:1px solid var(--line); }
  .b-cyan { background:#0c2832; color:var(--cyan); border-color:#164e63; }
  .b-violet { background:#1e1338; color:var(--violet); border-color:#4c1d95; }
  .b-red { background:#2a0f19; color:var(--red); border-color:#591c2f; }
  .scores { margin-left:auto; display:flex; gap:18px; align-items:center; font-size:13px; }
  .scores b { font-size:18px; }
  canvas { display:block; width:100vw; height:calc(100vh - 46px); cursor:crosshair; }
  .overlay { position:fixed; left:50%; bottom:16px; transform:translateX(-50%); background:rgba(8,12,23,.88); border:1px solid var(--line); border-radius:999px; padding:6px 16px; font-size:11px; color:var(--mut); pointer-events:none; }
</style>
</head>
<body>
<div class="top">
  <span class="badge b-cyan">L15 · CHRONO-PONG 4000</span>
  <span class="badge b-violet" id="mutBadge">3 BALLS · GRAVITY WELL · TIME DILATION 0.6× / 1.9×</span>
  <span class="badge b-red" id="aiBadge">RED AI: GEN 1</span>
  <div class="scores">
    <span>BLUE (hand) <b id="sBlue" style="color:var(--cyan)">0</b></span>
    <span>:</span>
    <span><b id="sRed" style="color:var(--red)">0</b> RED AI 4K</span>
    <span style="color:var(--mut)">RALLY <b id="rallyVal" style="color:var(--amber)">0</b></span>
  </div>
</div>
<canvas id="c"></canvas>
<div class="overlay" id="hud">Move/drag left side to control BLUE PADDLE · Drag center purple singularity to bend gravity · First to 7 wins</div>

<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let W = 1280, H = 754;
function resize() {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight - 46;
}
resize();
window.addEventListener('resize', resize);

const WIN_SCORE = 5;
let blueScore = 0, redScore = 0, rally = 0, maxRally = 0, done = false, winner = null;
let aiGen = 1;
const startedAt = performance.now();

const paddleH = 82, paddleW = 14;
const blue = { x: 42, y: H / 2 - paddleH / 2, vy: 0 };
const red = { x: W - 42 - paddleW, y: H / 2 - paddleH / 2, speed: 4.8 };
const well = { x: W * 0.5, y: H * 0.5, r: 28, strength: 360, dragging: false };

function makeBall(idx) {
  const dir = idx % 2 === 0 ? 1 : -1;
  const ang = (idx - 1) * 0.34 + (Math.random() - 0.5) * 0.25;
  const spd = 8.4 + idx * 0.6;
  return {
    x: W * 0.5 + (idx - 1) * 26,
    y: H * 0.5 + (idx - 1) * 44,
    vx: Math.cos(ang) * spd * dir,
    vy: Math.sin(ang) * spd,
    r: 8,
    color: idx === 0 ? '#22d3ee' : idx === 1 ? '#f59e0b' : '#a78bfa',
    trail: [],
  };
}
let balls = [makeBall(0), makeBall(1), makeBall(2)];
let sparks = [];

function spawnSparks(x, y, color, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 1.5 + Math.random() * 5;
    sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
  }
}

let pointerY = H / 2;
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  if (Math.hypot(x - well.x, y - well.y) < 58) well.dragging = true;
  else pointerY = y;
});
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  if (well.dragging) {
    well.x = Math.max(W * 0.28, Math.min(W * 0.72, x));
    well.y = Math.max(70, Math.min(H - 70, y));
  } else {
    pointerY = y;
  }
});
window.addEventListener('pointerup', () => { well.dragging = false; });

function step() {
  red.x = W - 42 - paddleW;
  if (!done) {
    // Blue paddle tracks pointer smoothly
    const targetY = Math.max(8, Math.min(H - paddleH - 8, pointerY - paddleH / 2));
    blue.y += (targetY - blue.y) * 0.42;

    // Red AI 4000 tracks the most threatening incoming ball & evolves speed per point
    const incoming = balls.filter((b) => b.vx > 0).sort((a, b) => (W - a.x) / a.vx - (W - b.x) / b.vx);
    const threat = incoming[0] || balls[0];
    const redTarget = Math.max(8, Math.min(H - paddleH - 8, threat.y - paddleH / 2));
    const dy = redTarget - red.y;
    const maxStep = red.speed + (aiGen - 1) * 0.55;
    red.y += Math.max(-maxStep, Math.min(maxStep, dy));

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      // Time-dilation zones! Left = 0.65x slow-mo, Right = 1.65x overdrive!
      const dt = b.x < W * 0.35 ? 0.68 : b.x > W * 0.65 ? 1.52 : 1.0;

      // Gravity well curvature!
      const gx = well.x - b.x, gy = well.y - b.y;
      const dist2 = Math.max(1800, gx * gx + gy * gy);
      const dist = Math.sqrt(dist2);
      const pull = (well.strength / dist2) * dt;
      b.vx += (gx / dist) * pull;
      b.vy += (gy / dist) * pull;

      // Clamp speed
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 16.5) { b.vx = (b.vx / sp) * 16.5; b.vy = (b.vy / sp) * 16.5; }
      if (sp < 4.5) { b.vx = (b.vx / sp) * 4.5; b.vy = (b.vy / sp) * 4.5; }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 16) b.trail.shift();

      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
      if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }

      // Blue paddle hit
      if (b.vx < 0 && b.x - b.r <= blue.x + paddleW && b.x + b.r >= blue.x && b.y >= blue.y - 6 && b.y <= blue.y + paddleH + 6) {
        const rel = (b.y - (blue.y + paddleH / 2)) / (paddleH / 2);
        b.vx = Math.abs(b.vx) * 1.05;
        b.vy += rel * 3.8;
        b.x = blue.x + paddleW + b.r + 1;
        rally++;
        maxRally = Math.max(maxRally, rally);
        spawnSparks(b.x, b.y, '#22d3ee', 12);
      }

      // Red paddle hit
      if (b.vx > 0 && b.x + b.r >= red.x && b.x - b.r <= red.x + paddleW && b.y >= red.y - 6 && b.y <= red.y + paddleH + 6) {
        const rel = (b.y - (red.y + paddleH / 2)) / (paddleH / 2);
        b.vx = -Math.abs(b.vx) * 1.04;
        b.vy += rel * 3.4;
        b.x = red.x - b.r - 1;
        rally++;
        maxRally = Math.max(maxRally, rally);
        spawnSparks(b.x, b.y, '#f43f5e', 12);
      }

      // Scoring
      if (b.x > W + 16) {
        blueScore++;
        aiGen = Math.min(8, aiGen + 1);
        rally = 0;
        spawnSparks(W - 10, b.y, '#10b981', 24);
        balls[i] = makeBall(i);
      } else if (b.x < -16) {
        redScore++;
        rally = 0;
        spawnSparks(10, b.y, '#f43f5e', 24);
        balls[i] = makeBall(i);
      }
    }

    if (blueScore >= WIN_SCORE || redScore >= WIN_SCORE) {
      done = true;
      winner = blueScore >= WIN_SCORE ? 'BLUE (hand)' : 'RED AI 4K';
      document.getElementById('hud').textContent = 'MATCH COMPLETE — ' + winner + ' WINS ' + blueScore + ':' + redScore + ' (max rally ' + maxRally + ')';
    }
  }

  document.getElementById('sBlue').textContent = String(blueScore);
  document.getElementById('sRed').textContent = String(redScore);
  document.getElementById('rallyVal').textContent = String(rally);
  document.getElementById('aiBadge').textContent = 'RED AI: GEN ' + aiGen;

  // Draw Year 4000 oscilloscope arena
  ctx.fillStyle = '#05070e';
  ctx.fillRect(0, 0, W, H);

  // Time-dilation zones
  ctx.fillStyle = 'rgba(34,211,238,0.045)';
  ctx.fillRect(0, 0, W * 0.35, H);
  ctx.fillStyle = 'rgba(244,63,94,0.05)';
  ctx.fillRect(W * 0.65, 0, W * 0.35, H);
  ctx.font = '700 11px ui-monospace,monospace';
  ctx.fillStyle = 'rgba(34,211,238,0.45)';
  ctx.fillText('0.68× TIME DILATION', 18, 24);
  ctx.fillStyle = 'rgba(244,63,94,0.45)';
  ctx.fillText('1.52× OVERDRIVE ZONE', W * 0.65 + 16, 24);

  // Gravity Well singularity
  const grad = ctx.createRadialGradient(well.x, well.y, 4, well.x, well.y, 130);
  grad.addColorStop(0, 'rgba(167,139,250,0.65)');
  grad.addColorStop(0.4, 'rgba(167,139,250,0.14)');
  grad.addColorStop(1, 'rgba(167,139,250,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(well.x, well.y, 130, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(well.x, well.y, well.r, 0, Math.PI * 2); ctx.stroke();

  // Paddles
  ctx.fillStyle = '#22d3ee'; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 16;
  ctx.fillRect(blue.x, blue.y, paddleW, paddleH);
  ctx.fillStyle = '#f43f5e'; ctx.shadowColor = '#f43f5e'; ctx.shadowBlur = 16;
  ctx.fillRect(red.x, red.y, paddleW, paddleH);
  ctx.shadowBlur = 0;

  // Balls & trails
  for (const b of balls) {
    for (let t = 0; t < b.trail.length; t++) {
      const pt = b.trail[t];
      ctx.globalAlpha = (t / b.trail.length) * 0.45;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, b.r * (0.4 + 0.6 * t / b.trail.length), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = b.color; ctx.shadowColor = b.color; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Sparks
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.x += p.vx; p.y += p.vy; p.life -= 0.04;
    if (p.life <= 0) { sparks.splice(i, 1); continue; }
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 3, 3);
  }
  ctx.globalAlpha = 1;

  if (done) {
    ctx.fillStyle = 'rgba(5,7,14,0.72)';
    ctx.fillRect(W / 2 - 220, H / 2 - 58, 440, 116);
    ctx.strokeStyle = blueScore >= WIN_SCORE ? '#10b981' : '#f43f5e';
    ctx.lineWidth = 2;
    ctx.strokeRect(W / 2 - 220, H / 2 - 58, 440, 116);
    ctx.fillStyle = blueScore >= WIN_SCORE ? '#10b981' : '#f43f5e';
    ctx.font = '800 24px ui-monospace,monospace';
    ctx.textAlign = 'center';
    ctx.fillText(winner + ' WINS!', W / 2, H / 2 - 8);
    ctx.fillStyle = '#eaf0ff';
    ctx.font = '600 14px ui-monospace,monospace';
    ctx.fillText('SCORE ' + blueScore + ' : ' + redScore + '  ·  MAX RALLY ' + maxRally + '  ·  RED AI GEN ' + aiGen, W / 2, H / 2 + 24);
    ctx.textAlign = 'left';
  }
  requestAnimationFrame(step);
}
requestAnimationFrame(step);

window.__PONG4K__ = {
  getState: () => ({
    W, H, blueScore, redScore, rally, maxRally, aiGen, done, winner,
    wallMs: Math.round(performance.now() - startedAt),
    blue, well,
    balls: balls.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy })),
  }),
};
</script>
</body>
</html>`;
