export const L06_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L06 // GLASS LABYRINTH — Zero-AX Canvas-Only Control Panel</title>
<style>
  * { box-sizing: border-box; user-select: none; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #03060c; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; cursor: pointer; }
  .hud { position: fixed; top: 12px; left: 12px; right: 12px; z-index: 5; display: flex; justify-content: space-between; pointer-events: none; }
  .pill { background: rgba(6, 11, 22, 0.85); border: 1px solid rgba(56, 189, 248, 0.35); border-radius: 8px; padding: 6px 12px; font-size: 12px; pointer-events: auto; }
  .pill b { color: #38bdf8; }
  a.pill { text-decoration: none; color: #f8fafc; font-weight: 700; }
</style>
</head>
<body>
<div class="hud">
  <div style="display:flex;gap:8px">
    <a class="pill" href="/">← MAZE HUB</a>
    <div class="pill">L06 // <b>GLASS LABYRINTH (ZERO AX NODES)</b></div>
  </div>
  <div class="pill">ROUND <b id="kRound">1</b> · SCORE <b id="kScore">0</b> · MISSES <b id="kMiss">0</b></div>
</div>
<canvas id="c"></canvas>
<script>
(() => {
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  let W = 1, H = 1, DPR = Math.min(window.devicePixelRatio || 1, 2);
  function resize() { W = innerWidth; H = innerHeight; canvas.width = W * DPR; canvas.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
  addEventListener('resize', resize); resize();

  const NAMES = ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'EPSILON'];
  const COLORS = ['#38bdf8', '#34d399', '#f472b6', '#fbbf24', '#a78bfa'];
  const S = { round: 1, score: 0, misses: 0, seqIdx: 0, nodes: [] };

  function spawnRound(r) {
    S.round = r; S.seqIdx = 0;
    const cx = W / 2, cy = H / 2 + 20, rad = Math.min(W, H) * 0.28;
    const rot = r * 0.63;
    S.nodes = NAMES.map((name, i) => {
      const a = rot + (i / NAMES.length) * Math.PI * 2;
      return { id: i, name, color: COLORS[i], x: Math.round(cx + Math.cos(a) * rad), y: Math.round(cy + Math.sin(a) * rad), r: 44, done: false };
    });
  }

  canvas.addEventListener('pointerdown', (e) => {
    const x = e.clientX, y = e.clientY;
    const hit = S.nodes.find((n) => Math.hypot(n.x - x, n.y - y) <= n.r);
    if (hit && hit.id === S.seqIdx) {
      hit.done = true; S.seqIdx++; S.score += 1000;
      if (S.seqIdx >= S.nodes.length) { S.score += 1500; spawnRound(S.round + 1); }
    } else {
      S.misses++; S.score = Math.max(0, S.score - 400);
    }
  });

  function draw(now) {
    const t = now * 0.001;
    ctx.fillStyle = '#03060c'; ctx.fillRect(0, 0, W, H);
    // Frosted grid lines
    ctx.strokeStyle = 'rgba(56,189,248,0.08)'; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Sequence header painted purely on canvas (zero DOM!)
    const next = S.nodes[S.seqIdx];
    ctx.fillStyle = '#94a3b8'; ctx.font = '700 13px monospace'; ctx.textAlign = 'center';
    ctx.fillText('ZERO ACCESSIBILITY TREE — CLICK CANVAS NODES IN ORDER: ALPHA → BETA → GAMMA → DELTA → EPSILON', W / 2, 86);
    if (next) {
      ctx.fillStyle = next.color; ctx.font = '800 18px monospace';
      ctx.fillText('NEXT TARGET: ' + next.name, W / 2, 114);
    }

    for (const n of S.nodes) {
      const active = n.id === S.seqIdx;
      ctx.save(); ctx.translate(n.x, n.y);
      ctx.fillStyle = n.done ? 'rgba(52,211,153,0.16)' : 'rgba(15,23,42,0.85)';
      ctx.strokeStyle = n.done ? '#34d399' : active ? n.color : '#334155';
      ctx.lineWidth = active ? 3.5 : 2;
      ctx.beginPath(); ctx.arc(0, 0, n.r + (active ? Math.sin(t * 7) * 3 : 0), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = n.done ? '#34d399' : '#f8fafc';
      ctx.font = '700 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.done ? '✓' : n.name, 0, 0);
      ctx.restore();
    }
    document.getElementById('kRound').textContent = String(S.round);
    document.getElementById('kScore').textContent = String(S.score);
    document.getElementById('kMiss').textContent = String(S.misses);
    requestAnimationFrame(draw);
  }

  window.__GLASS__ = {
    reset: () => { S.score = 0; S.misses = 0; spawnRound(1); },
    getState: () => ({ round: S.round, score: S.score, misses: S.misses, seqIdx: S.seqIdx, next: S.nodes[S.seqIdx] ?? null, nodes: S.nodes }),
  };
  spawnRound(1);
  requestAnimationFrame(draw);
})();
</script>
</body>
</html>`;
