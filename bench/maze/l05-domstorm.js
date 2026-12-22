export const L05_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L05 // DOM STORM — Hostile 350ms Shuffling Order Book</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-height: 100%; background: #04070e; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: #0a101f; border-bottom: 1px solid #1e293b; gap: 10px; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pill { background: #0f172a; border: 1px solid #24324a; border-radius: 7px; padding: 5px 10px; }
  .pill b { color: #38bdf8; } .pill.good b { color: #34d399; } .pill.bad b { color: #fb7185; } .pill.warn b { color: #fbbf24; }
  button, a.btn { font-family: inherit; font-size: 11px; font-weight: 700; padding: 8px 13px; border-radius: 7px; border: 1px solid #334155; background: #101b30; color: #f8fafc; cursor: pointer; text-decoration: none; }
  .wrap { max-width: 820px; margin: 22px auto; padding: 0 16px; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #0a101d; border: 1px solid #1e293b; border-radius: 12px; padding: 16px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
  .grid button { padding: 14px 10px; font-size: 12px; }
  .grid button.trap { border-color: #7f1d1d; color: #fca5a5; background: #1c0b10; }
  .grid button.ok { border-color: #38bdf8; }
</style>
</head>
<body>
<div class="top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill">L05 // <b>DOM STORM</b></div>
    <div class="pill">MUTATIONS <b id="kMut">0</b></div>
    <div class="pill good">FILLED <b id="kFill">0 / 8</b></div>
    <div class="pill bad">MISCLICKS <b id="kMis">0</b></div>
    <div class="pill warn">SCORE <b id="kScore">0</b></div>
  </div>
  <div class="group"><button id="btnReset">NEW RUN</button></div>
</div>
<div class="wrap">
  <div class="card">
    <div style="color:#fbbf24;font-size:11px;letter-spacing:0.08em">TARGET ORDER (DOM IDS &amp; POSITIONS REBUILD EVERY 350ms!)</div>
    <div style="font-size:20px;font-weight:800;color:#34d399;margin-top:4px" id="kTarget">—</div>
    <div class="grid" id="grid"></div>
  </div>
</div>
<script>
(() => {
  const ORDERS = ['BUY NVDA 10', 'BUY NET 25', 'SELL AAPL 5', 'BUY MSFT 8', 'SELL TSLA 4', 'BUY GOOG 12', 'BUY AMZN 6', 'SELL META 9'];
  const TRAPS  = ['LIQUIDATE ALL', 'CANCEL ALL ORDERS', 'MARGIN WIPE'];
  const S = { step: 0, mutations: 0, misclicks: 0, score: 0, done: false };
  const grid = document.getElementById('grid');

  function rebuildDom() {
    S.mutations++;
    document.getElementById('kMut').textContent = String(S.mutations);
    document.getElementById('kFill').textContent = S.step + ' / ' + ORDERS.length;
    document.getElementById('kMis').textContent = String(S.misclicks);
    document.getElementById('kScore').textContent = String(S.score);
    document.getElementById('kTarget').textContent = S.done ? 'ALL 8 ORDERS FILLED CLEANLY' : 'EXECUTE: ' + ORDERS[S.step];

    const items = [...ORDERS.slice(0, 6), ...TRAPS].sort(() => Math.random() - 0.5);
    if (!S.done && !items.includes(ORDERS[S.step])) items[0] = ORDERS[S.step];
    grid.innerHTML = '';
    for (const label of items) {
      const b = document.createElement('button');
      b.id = 'btn-' + Math.random().toString(36).slice(2, 9);
      b.className = TRAPS.includes(label) ? 'trap' : 'ok';
      b.textContent = label;
      b.addEventListener('click', () => {
        if (S.done) return;
        if (label === ORDERS[S.step]) {
          S.step++; S.score += 1000;
          if (S.step >= ORDERS.length) S.done = true;
        } else {
          S.misclicks++; S.score = Math.max(0, S.score - 800);
        }
        rebuildDom();
      });
      grid.appendChild(b);
    }
  }

  function reset() { S.step = 0; S.mutations = 0; S.misclicks = 0; S.score = 0; S.done = false; rebuildDom(); }
  document.getElementById('btnReset').addEventListener('click', reset);
  setInterval(() => { if (!S.done) rebuildDom(); }, 350);

  window.__STORM__ = {
    reset,
    getState: () => ({ step: S.step, total: ORDERS.length, done: S.done, target: S.done ? null : ORDERS[S.step], mutations: S.mutations, misclicks: S.misclicks, score: S.score }),
  };
  reset();
})();
</script>
</body>
</html>`;
