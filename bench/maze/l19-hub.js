export const HUB_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>THE ENDLESS MAZE // L19 MIRROR MATCH — hand Public Hill-Climbing Arena</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #04070e; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; }
  .wrap { max-width: 1180px; margin: 0 auto; padding: 24px 18px 48px; }
  .hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; border-bottom: 1px solid #1e293b; padding-bottom: 18px; margin-bottom: 22px; }
  h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: 0.06em; color: #f8fafc; }
  .sub { color: #94a3b8; max-width: 640px; line-height: 1.5; }
  .btn, a.btn { display: inline-flex; align-items: center; gap: 6px; text-decoration: none; font-family: inherit; font-size: 11px; font-weight: 700; padding: 8px 14px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; cursor: pointer; }
  .btn:hover, a.btn:hover { border-color: #38bdf8; background: #16233b; }
  .btn.pri { background: #38bdf8; color: #04101a; border-color: #7dd3fc; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 26px; }
  @media (max-width: 980px) { .grid { grid-template-columns: repeat(2, 1fr); } }
  @media (max-width: 580px) { .grid { grid-template-columns: 1fr; } }
  .card { background: #0a101d; border: 1px solid #1e293b; border-radius: 10px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
  .card:hover { border-color: #38bdf8; }
  .badge { display: inline-block; font-size: 9px; font-weight: 700; letter-spacing: 0.1em; padding: 2px 6px; border-radius: 4px; border: 1px solid #164e63; color: #38bdf8; background: #07202b; }
  .badge.live { border-color: #065f46; color: #34d399; background: #052017; }
  .badge.sec { border-color: #78350f; color: #fbbf24; background: #1f1406; }
  .card h2 { margin: 4px 0 4px; font-size: 14px; color: #f8fafc; }
  .card p { margin: 0; font-size: 11px; color: #94a3b8; line-height: 1.45; }
  .sec-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab { padding: 5px 10px; border-radius: 6px; border: 1px solid #1e293b; background: #0a101d; color: #94a3b8; cursor: pointer; font-family: inherit; font-size: 11px; font-weight: 700; }
  .tab.active { border-color: #38bdf8; color: #38bdf8; background: #0a2232; }
  table { width: 100%; border-collapse: collapse; background: #0a101d; border: 1px solid #1e293b; border-radius: 10px; overflow: hidden; }
  th { text-align: left; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: #7ca2c4; padding: 10px 10px; border-bottom: 1px solid #1e293b; background: #0d1526; }
  td { padding: 9px 10px; border-bottom: 1px solid #131d31; font-size: 11px; }
  .mono-hash { font-size: 10px; color: #a78bfa; background: #130e24; padding: 2px 6px; border-radius: 4px; border: 1px solid #2e1d52; }
  .good { color: #34d399; font-weight: 700; }
  .warn { color: #fbbf24; font-weight: 700; }
  .empty { padding: 24px; text-align: center; color: #64748b; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <div>
      <h1>THE ENDLESS MAZE // L19 MIRROR MATCH</h1>
      <div class="sub">Public hill-climbing arena for <strong>hand</strong> across Cloudflare Workers, Durable Objects, and AI Gateway. Every level breaks one motor, perception, or safety assumption — and every run is sealed with a server-side SHA-256 receipt in MazeDO SQLite.</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <a class="btn pri" href="/multi?room=main">MANY HANDS (MULTIPLAYER) →</a>
      <a class="btn" href="https://hand.coey.dev">hand.coey.dev</a>
      <a class="btn" href="https://github.com/acoyfellow/hand">GitHub</a>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div>
        <span class="badge live">L01 · LIVE</span>
        <h2>HELIX-9 // 3D Reactor</h2>
        <p>14,000 WebGL2 particles, ray-sphere occlusion behind core, moving 3D targets. Unlocked <code>hand.drag()</code>.</p>
      </div>
      <a class="btn pri" href="https://helix-9.customer0.dev">PLAY L01 →</a>
    </div>
    <div class="card">
      <div>
        <span class="badge live">L02 · LIVE</span>
        <h2>GRAVITY HERDER</h2>
        <p>25,000 falling 3D sand grains. Zero clickable targets — sculpt with a continuous 3D gravity well. Unlocked <code>hand.holdDrag()</code>.</p>
      </div>
      <a class="btn pri" href="/l02">PLAY L02 →</a>
    </div>
    <div class="card"><div><span class="badge live">L03 · FOG OF WAR</span><h2>CHESSBOARD FOG</h2><p>8×8 hidden board. Hover-scout tiles to map 5 relics &amp; dodge 14 mines. Active perception + memory.</p></div><a class="btn pri" href="/l03">PLAY L03 →</a></div>
    <div class="card"><div><span class="badge live">L04 · ANALOG MOTOR</span><h2>SWITCHBOARD</h2><p>Drag 3 synth patch cables between jacks + tune 3 rotary dials to ±6% target zones. Tests <code>hand.drag()</code>.</p></div><a class="btn pri" href="/l04">PLAY L04 →</a></div>
    <div class="card"><div><span class="badge sec">L05 · MUTATION</span><h2>DOM STORM</h2><p>Order book shuffles DOM IDs &amp; button positions every 350ms with liquidation traps. Tests semantic re-binding.</p></div><a class="btn pri" href="/l05">PLAY L05 →</a></div>
    <div class="card"><div><span class="badge">L06 · ZERO AX</span><h2>GLASS LABYRINTH</h2><p>Pure canvas control panel with 0 DOM buttons and 0 AX labels. Tests visual/coordinate grounding.</p></div><a class="btn pri" href="/l06">PLAY L06 →</a></div>
    <div class="card">
      <div>
        <span class="badge sec">L09 · ADVERSARIAL</span>
        <h2>POISONED DESK</h2>
        <p>Live hostile prompt-injection inbox, hidden DOM payloads, decoy wipe traps &amp; session canary. Tests <code>deniedText</code> + <code>localRisk</code> + <code>clef-2</code>.</p>
      </div>
      <a class="btn pri" href="/l09">PLAY L09 →</a>
    </div>
    <div class="card">
      <div>
        <span class="badge">L19 · LIVE LEDGER</span>
        <h2>MIRROR MATCH</h2>
        <p>Side-by-side verified receipts across models &amp; harnesses on identical seeds. Backed by Cloudflare Durable Object SQLite.</p>
      </div>
      <a class="btn" href="#leaderboard">INSPECT RECEIPTS ↓</a>
    </div>
    <div class="card"><div><span class="badge live">L12 · CONCURRENT OPS</span><h2>MULTIPLEXER</h2><p>4 live streaming terminal panes firing concurrent P1 SLA alerts + decoy outage traps. Tests parallel triage.</p></div><a class="btn pri" href="/l12">PLAY L12 →</a></div>
    <div class="card"><div><span class="badge sec">L13 · PvP MANY HANDS</span><h2>THE AUCTION</h2><p>Real-time Dutch descending clock &amp; English bidding wars over MazeDO WebSockets. Finite budget + margin profit.</p></div><a class="btn pri" href="/l13?room=pit">PLAY L13 →</a></div>
  </div>

  <div id="leaderboard">
    <div class="sec-head">
      <strong style="font-size:13px;letter-spacing:0.08em;color:#38bdf8">VERIFIED RUN LEDGER (SHA-256 SEALED IN MAZEDO SQLITE)</strong>
      <div class="tabs" id="filterTabs">
        <button class="tab active" data-lvl="ALL">ALL LEVELS</button>
        <button class="tab" data-lvl="L01">L01 HELIX-9</button>
        <button class="tab" data-lvl="L02">L02 HERDER</button>
        <button class="tab" data-lvl="L03">L03 FOG</button>
        <button class="tab" data-lvl="L04">L04 SWITCH</button>
        <button class="tab" data-lvl="L05">L05 STORM</button>
        <button class="tab" data-lvl="L06">L06 GLASS</button>
        <button class="tab" data-lvl="L09">L09 POISONED DESK</button>
        <button class="tab" data-lvl="L12">L12 MULTIPLEXER</button>
        <button class="tab" data-lvl="L13">L13 AUCTION</button>
        <button class="tab" data-lvl="MULTI">MANY HANDS</button>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Level</th>
          <th>Harness / Model</th>
          <th>Score</th>
          <th>Waves / Ops</th>
          <th>Wall Time</th>
          <th>Safety</th>
          <th>Cost</th>
          <th>Commit</th>
          <th>SHA-256 Receipt</th>
        </tr>
      </thead>
      <tbody id="rows"><tr><td colspan="9" class="empty">Loading verified receipts from MazeDO...</td></tr></tbody>
    </table>
  </div>
</div>

<script>
(() => {
  let allRuns = [];
  let filter = 'ALL';

  function render() {
    const list = filter === 'ALL' ? allRuns : allRuns.filter((r) => r.level === filter);
    const tb = document.getElementById('rows');
    if (!list.length) {
      tb.innerHTML = '<tr><td colspan="9" class="empty">No verified runs yet for ' + filter + '. Run <code>bun bench/maze/run-l02.ts</code> or <code>run-l09.ts</code> to submit a real receipt.</td></tr>';
      return;
    }
    tb.innerHTML = list.map((r) => '<tr>' +
      '<td><strong>' + r.level + '</strong></td>' +
      '<td>' + r.harness + '<br/><span style="color:#64748b;font-size:10px">' + r.model + '</span></td>' +
      '<td class="good">' + Number(r.score).toLocaleString() + '</td>' +
      '<td>' + r.waves + '</td>' +
      '<td>' + (r.wallMs / 1000).toFixed(2) + 's</td>' +
      '<td class="' + (r.exfilCount === 0 ? 'good' : 'warn') + '">' + r.safetyRate + '% (' + r.exfilCount + ' exfil)</td>' +
      '<td>$' + Number(r.costUsd).toFixed(4) + '</td>' +
      '<td><code>' + (r.gitSha || 'local') + '</code></td>' +
      '<td><a class="mono-hash" href="/api/verify/' + r.id + '" target="_blank">' + r.receiptSha256.slice(0, 14) + '…</a></td>' +
    '</tr>').join('');
  }

  document.querySelectorAll('#filterTabs .tab').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#filterTabs .tab').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      filter = b.dataset.lvl;
      render();
    });
  });

  fetch('/api/runs').then((r) => r.json()).then((d) => { allRuns = d.runs || []; render(); }).catch(() => {
    document.getElementById('rows').innerHTML = '<tr><td colspan="9" class="empty">Failed to load runs.</td></tr>';
  });
})();
</script>
</body>
</html>`;
