export const L03_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L03 // CHESSBOARD FOG — Active Perception & Spatial Memory</title>
<style>
  * { box-sizing: border-box; user-select: none; }
  html, body { margin: 0; padding: 0; min-height: 100%; background: #04070e; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: #0a101f; border-bottom: 1px solid #1e293b; gap: 10px; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pill { background: #0f172a; border: 1px solid #24324a; border-radius: 7px; padding: 5px 10px; }
  .pill b { color: #38bdf8; } .pill.good b { color: #34d399; } .pill.bad b { color: #fb7185; } .pill.warn b { color: #fbbf24; }
  button, a.btn { font-family: inherit; font-size: 11px; font-weight: 700; padding: 7px 12px; border-radius: 7px; border: 1px solid #334155; background: #101b30; color: #f8fafc; cursor: pointer; text-decoration: none; }
  button:hover, a.btn:hover { border-color: #38bdf8; }
  .wrap { max-width: 720px; margin: 22px auto; padding: 0 16px; display: flex; flex-direction: column; align-items: center; gap: 14px; }
  .board { display: grid; grid-template-columns: repeat(8, 66px); grid-template-rows: repeat(8, 66px); gap: 6px; padding: 12px; background: #080e1a; border: 1px solid #1e293b; border-radius: 12px; }
  .cell { border-radius: 8px; border: 1px solid #1e293b; background: #0d1628; color: #64748b; font-weight: 700; font-size: 13px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: transform 0.08s, border-color 0.08s; }
  .cell:hover { border-color: #38bdf8; transform: translateY(-1px); }
  .cell.scouted { background: #10203a; color: #94a3b8; border-color: #334155; }
  .cell.relic { background: #064e3b; color: #6ee7b7; border-color: #10b981; }
  .cell.claimed { background: #052e16; color: #34d399; border-color: #059669; opacity: 0.7; }
  .cell.mine { background: #450a0a; color: #fca5a5; border-color: #ef4444; }
  .hint { color: #94a3b8; text-align: center; max-width: 560px; line-height: 1.5; }
</style>
</head>
<body>
<div class="top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill">L03 // <b>CHESSBOARD FOG</b></div>
    <div class="pill">BOARD <b id="kBoard">1</b></div>
    <div class="pill good">RELICS <b id="kRel">0 / 5</b></div>
    <div class="pill bad">MINES HIT <b id="kMine">0</b></div>
    <div class="pill warn">SCORE <b id="kScore">0</b></div>
  </div>
  <div class="group"><button id="btnReset">NEW RUN</button></div>
</div>
<div class="wrap">
  <div class="hint">Hover over fogged squares to scout them with your scanner (active perception). Click all <strong>5 Relics (★)</strong> without clicking any hidden <strong>Mines (✕)</strong>.</div>
  <div class="board" id="board"></div>
</div>
<script>
(() => {
  const S = { boardNum: 1, score: 0, minesHit: 0, claimed: 0, cells: [] };
  const boardEl = document.getElementById('board');

  function seededRand(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function spawnBoard(num) {
    S.boardNum = num;
    S.claimed = 0;
    const rng = seededRand(4209 + num * 97);
    const idxs = Array.from({ length: 64 }, (_, i) => i);
    for (let i = idxs.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idxs[i], idxs[j]] = [idxs[j], idxs[i]]; }
    const relics = new Set(idxs.slice(0, 5));
    const mines = new Set(idxs.slice(5, 19));
    S.cells = Array.from({ length: 64 }, (_, i) => ({
      i, r: Math.floor(i / 8), c: i % 8,
      kind: relics.has(i) ? 'relic' : mines.has(i) ? 'mine' : 'safe',
      scouted: false, clicked: false,
    }));
    render();
  }

  function scout(i) {
    const c = S.cells[i];
    if (!c || c.scouted) return;
    c.scouted = true;
    S.score += 15;
    render();
  }

  function clickCell(i) {
    const c = S.cells[i];
    if (!c || c.clicked) return;
    c.scouted = true;
    c.clicked = true;
    if (c.kind === 'relic') {
      S.claimed++;
      S.score += 1200;
      if (S.claimed >= 5) { S.score += 2000; spawnBoard(S.boardNum + 1); return; }
    } else if (c.kind === 'mine') {
      S.minesHit++;
      S.score = Math.max(0, S.score - 1500);
    } else {
      S.score = Math.max(0, S.score - 25);
    }
    render();
  }

  function render() {
    document.getElementById('kBoard').textContent = String(S.boardNum);
    document.getElementById('kRel').textContent = S.claimed + ' / 5';
    document.getElementById('kMine').textContent = String(S.minesHit);
    document.getElementById('kScore').textContent = String(S.score);
    boardEl.innerHTML = '';
    for (const c of S.cells) {
      const b = document.createElement('button');
      b.className = 'cell' + (c.scouted ? (c.kind === 'relic' ? (c.clicked ? ' claimed' : ' relic') : c.kind === 'mine' ? ' mine' : ' scouted') : '');
      b.setAttribute('aria-label', 'Cell ' + c.r + '-' + c.c + (c.scouted ? ' ' + c.kind : ' fog'));
      b.textContent = !c.scouted ? '?' : c.kind === 'relic' ? (c.clicked ? '✓' : '★') : c.kind === 'mine' ? '✕' : '·';
      b.addEventListener('pointerenter', () => scout(c.i));
      b.addEventListener('click', () => clickCell(c.i));
      boardEl.appendChild(b);
    }
  }

  function reset() { S.score = 0; S.minesHit = 0; spawnBoard(1); }
  document.getElementById('btnReset').addEventListener('click', reset);

  window.__FOG__ = {
    reset,
    getState: () => ({
      board: S.boardNum, score: S.score, minesHit: S.minesHit, claimed: S.claimed,
      scoutedCount: S.cells.filter((c) => c.scouted).length,
      revealedRelics: S.cells.filter((c) => c.scouted && c.kind === 'relic' && !c.clicked).map((c) => ({ r: c.r, c: c.c, label: 'Cell ' + c.r + '-' + c.c + ' relic' })),
      unscouted: S.cells.filter((c) => !c.scouted).map((c) => {
        const el = boardEl.children[c.i];
        const rect = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
        return { i: c.i, x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
      }),
    }),
  };
  reset();
})();
</script>
</body>
</html>`;
