export const L20_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L20 · BULLET CHECKERS — 15s Clock HAND vs HAND</title>
<style>
  :root { --bg:#050810; --line:#1b2640; --fg:#eaf0ff; --blue:#22d3ee; --red:#f43f5e; --gold:#f59e0b; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 18px; border-bottom:1px solid var(--line); background:#090e1c; }
  .pill { padding:3px 9px; border-radius:6px; font-weight:800; font-size:11px; }
  .clocks { margin-left:auto; display:flex; gap:18px; font-size:15px; font-weight:800; }
  .wrap { display:grid; grid-template-columns:1fr 310px; height:calc(100vh - 48px); }
  .stage { display:flex; align-items:center; justify-content:center; }
  .board { display:grid; grid-template-columns:repeat(8, 72px); grid-template-rows:repeat(8, 72px); border:2px solid var(--line); border-radius:10px; overflow:hidden; box-shadow:0 20px 60px rgba(0,0,0,.6); }
  .sq { width:72px; height:72px; display:flex; align-items:center; justify-content:center; position:relative; }
  .sq.dark { background:#0f172a; }
  .sq.light { background:#1e293b; }
  .piece { width:50px; height:50px; border-radius:50%; cursor:grab; display:flex; align-items:center; justify-content:center; font-weight:900; font-size:15px; transition:transform .1s; user-select:none; }
  .piece.blue { background:radial-gradient(circle at 30% 30%, #67e8f9, #0891b2); color:#042f2e; box-shadow:0 0 18px rgba(34,211,238,.55); border:2px solid #cffafe; }
  .piece.red { background:radial-gradient(circle at 30% 30%, #fda4af, #e11d48); color:#fff; box-shadow:0 0 18px rgba(244,63,94,.55); border:2px solid #ffe4e6; }
  .side { border-left:1px solid var(--line); background:#080c18; padding:14px; display:flex; flex-direction:column; gap:10px; }
  .log { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:5px; font-size:11.5px; }
  .mv { padding:5px 8px; border-radius:5px; background:#0d1424; border-left:3px solid var(--line); }
  .mv.blue { border-left-color:var(--blue); }
  .mv.red { border-left-color:var(--red); }
</style>
</head>
<body>
<div class="top">
  <span class="pill" style="background:#0c2832;color:var(--blue);border:1px solid #164e63">L20 · BULLET CHECKERS (15s CLOCK)</span>
  <span class="pill" style="background:#2a0f19;color:var(--red);border:1px solid #881337">HAND.DRAG() vs HAND.DRAG()</span>
  <div class="clocks">
    <span style="color:var(--blue)">BLUE <b id="cBlue">15.0s</b></span>
    <span style="color:var(--red)">RED <b id="cRed">15.0s</b></span>
    <span style="color:var(--gold)" id="turnTag">TURN: BLUE</span>
  </div>
</div>
<div class="wrap">
  <div class="stage"><div class="board" id="board"></div></div>
  <div class="side">
    <div style="font-size:11px;color:#94a3b8;text-transform:uppercase">Live Drag Moves</div>
    <div id="status" style="font-size:13px;font-weight:800;color:var(--gold)">BLUE TO MOVE</div>
    <div class="log" id="log"></div>
  </div>
</div>
<script>
const boardEl = document.getElementById('board');
let grid = Array.from({ length: 8 }, () => Array(8).fill(null));
for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) grid[r][c] = { team: 'blue', king: false };
for (let r = 5; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) grid[r][c] = { team: 'red', king: false };

let turn = 'blue', tBlue = 15.0, tRed = 15.0, done = false, moves = [];
let dragFrom = null;

function render() {
  boardEl.innerHTML = '';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = document.createElement('div');
      sq.className = 'sq ' + ((r + c) % 2 === 1 ? 'dark' : 'light');
      sq.dataset.r = String(r); sq.dataset.c = String(c);
      const p = grid[r][c];
      if (p) {
        const el = document.createElement('div');
        el.className = 'piece ' + p.team;
        el.textContent = p.king ? 'K' : (p.team === 'blue' ? 'B' : 'R');
        el.onpointerdown = () => { if (!done && p.team === turn) dragFrom = { r, c }; };
        sq.appendChild(el);
      }
      sq.onpointerup = () => {
        if (dragFrom) {
          window.__movePiece(dragFrom.r, dragFrom.c, r, c);
          dragFrom = null;
        }
      };
      boardEl.appendChild(sq);
    }
  }
}

window.__legalMoves = (team) => {
  const dirs = team === 'blue' ? [1] : [-1];
  const jumps = [], steps = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = grid[r][c];
      if (!p || p.team !== team) continue;
      const ds = p.king ? [1, -1] : dirs;
      for (const dr of ds) {
        for (const dc of [-1, 1]) {
          const r1 = r + dr, c1 = c + dc;
          if (r1 >= 0 && r1 < 8 && c1 >= 0 && c1 < 8) {
            if (!grid[r1][c1]) steps.push({ fr: r, fc: c, tr: r1, tc: c1, cap: null });
            else if (grid[r1][c1].team !== team) {
              const r2 = r + dr * 2, c2 = c + dc * 2;
              if (r2 >= 0 && r2 < 8 && c2 >= 0 && c2 < 8 && !grid[r2][c2]) {
                jumps.push({ fr: r, fc: c, tr: r2, tc: c2, cap: { r: r1, c: c1 } });
              }
            }
          }
        }
      }
    }
  }
  return jumps.length ? jumps : steps;
};

window.__movePiece = (fr, fc, tr, tc) => {
  if (done) return false;
  const legal = window.__legalMoves(turn);
  const mv = legal.find((m) => m.fr === fr && m.fc === fc && m.tr === tr && m.tc === tc);
  if (!mv) return false;
  const p = grid[fr][fc];
  grid[fr][fc] = null;
  grid[tr][tc] = p;
  if (mv.cap) grid[mv.cap.r][mv.cap.c] = null;
  if ((p.team === 'blue' && tr === 7) || (p.team === 'red' && tr === 0)) p.king = true;
  moves.unshift('<div class="mv '+turn+'">'+turn.toUpperCase()+': ('+fr+','+fc+') → ('+tr+','+tc+')'+(mv.cap?' [CAPTURE!]':'')+'</div>');
  document.getElementById('log').innerHTML = moves.slice(0, 22).join('');
  turn = turn === 'blue' ? 'red' : 'blue';
  document.getElementById('turnTag').textContent = 'TURN: ' + turn.toUpperCase();
  document.getElementById('status').textContent = turn.toUpperCase() + ' TO MOVE';
  render();
  if (window.__legalMoves(turn).length === 0) {
    done = true;
    const win = turn === 'blue' ? 'RED' : 'BLUE';
    document.getElementById('status').textContent = win + ' HAND WINS BY LOCKOUT!';
  }
  return true;
};

setInterval(() => {
  if (done) return;
  if (turn === 'blue') tBlue = Math.max(0, tBlue - 0.1); else tRed = Math.max(0, tRed - 0.1);
  document.getElementById('cBlue').textContent = tBlue.toFixed(1) + 's';
  document.getElementById('cRed').textContent = tRed.toFixed(1) + 's';
  if (tBlue <= 0 || tRed <= 0) {
    done = true;
    document.getElementById('status').textContent = (tBlue <= 0 ? 'RED' : 'BLUE') + ' HAND WINS ON TIME!';
  }
}, 100);
render();
</script>
</body>
</html>`;
