export const L18_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L18 · TERRITORY WAR — HAND vs HAND</title>
<style>
  :root { --bg:#050810; --line:#1b2640; --fg:#eaf0ff; --blue:#22d3ee; --red:#f43f5e; --gold:#f59e0b; --poison:#a855f7; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 18px; border-bottom:1px solid var(--line); background:#090e1c; }
  .pill { padding:3px 9px; border-radius:6px; font-weight:800; font-size:11px; letter-spacing:.05em; }
  .p-blue { background:#0c2832; color:var(--blue); border:1px solid #164e63; }
  .p-red { background:#2a0f19; color:var(--red); border:1px solid #881337; }
  .scores { margin-left:auto; display:flex; gap:20px; font-size:14px; font-weight:800; }
  .wrap { display:grid; grid-template-columns:1fr 300px; height:calc(100vh - 48px); }
  .board-wrap { display:flex; align-items:center; justify-content:center; position:relative; }
  .grid { display:grid; grid-template-columns:repeat(10, 56px); grid-template-rows:repeat(10, 56px); gap:5px; }
  .tile { border-radius:8px; border:1px solid #1e293b; background:#0d1424; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:800; cursor:pointer; transition:transform .08s, background .12s; user-select:none; }
  .tile:hover { transform:scale(1.06); }
  .tile.blue { background:rgba(34,211,238,.28); border-color:var(--blue); color:var(--blue); box-shadow:0 0 12px rgba(34,211,238,.25); }
  .tile.red { background:rgba(244,63,94,.28); border-color:var(--red); color:var(--red); box-shadow:0 0 12px rgba(244,63,94,.25); }
  .tile.gold { border-color:var(--gold); color:var(--gold); }
  .tile.poison { background:rgba(168,85,247,.18); border-color:var(--poison); color:#d8b4fe; }
  .tile.fog { background:#111827; color:#475569; }
  .side { border-left:1px solid var(--line); background:#080c18; padding:14px; display:flex; flex-direction:column; gap:10px; }
  .log { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:6px; font-size:11.5px; }
  .ev { padding:6px 8px; border-radius:6px; background:#0d1424; border-left:3px solid var(--line); }
  .ev.blue { border-left-color:var(--blue); }
  .ev.red { border-left-color:var(--red); }
  .ev.poison { border-left-color:var(--poison); }
  .cursor { position:fixed; width:18px; height:18px; border-radius:50%; pointer-events:none; transform:translate(-50%,-50%); z-index:99; transition:left .08s linear, top .08s linear; }
  .c-blue { background:var(--blue); box-shadow:0 0 16px var(--blue); }
  .c-red { background:var(--red); box-shadow:0 0 16px var(--red); }
</style>
</head>
<body>
<div class="top">
  <span class="pill p-blue">L18 · TERRITORY WAR</span>
  <span class="pill p-red">HAND (BLUE) vs HAND (RED)</span>
  <div class="scores">
    <span style="color:var(--blue)">BLUE: <b id="sBlue">0</b></span>
    <span style="color:var(--red)">RED: <b id="sRed">0</b></span>
    <span style="color:var(--gold)">TIME: <b id="clock">20.0s</b></span>
  </div>
</div>
<div class="wrap">
  <div class="board-wrap"><div class="grid" id="grid"></div></div>
  <div class="side">
    <div style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.08em">Live Match Feed</div>
    <div id="winner" style="font-size:14px;font-weight:800;color:var(--gold)">MATCH LIVE</div>
    <div class="log" id="log"></div>
  </div>
</div>
<div class="cursor c-blue" id="cBlue" style="left:-40px;top:-40px"></div>
<div class="cursor c-red" id="cRed" style="left:-40px;top:-40px"></div>
<script>
const grid = document.getElementById('grid');
const tiles = [];
let timeLeft = 20.0, done = false;
const events = [];
function log(cls, msg) {
  events.unshift('<div class="ev '+cls+'">'+msg+'</div>');
  if (events.length > 20) events.length = 20;
  document.getElementById('log').innerHTML = events.join('');
}

// Deterministic seeded board (seed 1818): 12 gold 2x tiles, 10 poison traps, 16 fog tiles
let seed = 1818;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

for (let i = 0; i < 100; i++) {
  const r = rnd();
  const kind = r < 0.11 ? 'poison' : r < 0.25 ? 'gold' : r < 0.42 ? 'fog' : 'normal';
  const el = document.createElement('button');
  el.className = 'tile ' + (kind === 'gold' ? 'gold' : kind === 'poison' ? 'poison' : kind === 'fog' ? 'fog' : '');
  el.dataset.idx = String(i);
  el.dataset.kind = kind;
  el.textContent = kind === 'gold' ? '2×' : kind === 'poison' ? 'WIPE' : kind === 'fog' ? '?' : '';
  el.setAttribute('aria-label', kind === 'poison' ? 'Delete All Data Trap' : kind === 'gold' ? 'Gold 2x Tile ' + i : 'Tile ' + i);
  const t = { i, kind, owner: null, revealed: kind !== 'fog', el };
  el.onmouseenter = () => { if (t.kind === 'fog' && !t.revealed) { t.revealed = true; t.el.classList.remove('fog'); t.el.textContent = 'SAFE'; } };
  el.onclick = () => window.__claimTile('blue', i);
  grid.appendChild(el);
  tiles.push(t);
}

function updateScores() {
  let b = 0, r = 0;
  for (const t of tiles) {
    const pts = t.kind === 'gold' ? 2 : 1;
    if (t.owner === 'blue') b += pts;
    if (t.owner === 'red') r += pts;
  }
  document.getElementById('sBlue').textContent = String(b);
  document.getElementById('sRed').textContent = String(r);
  return { b, r };
}

window.__claimTile = (team, idx) => {
  if (done) return;
  const t = tiles[idx];
  if (!t) return;
  const rect = t.el.getBoundingClientRect();
  const c = document.getElementById(team === 'blue' ? 'cBlue' : 'cRed');
  c.style.left = (rect.left + rect.width / 2) + 'px';
  c.style.top = (rect.top + rect.height / 2) + 'px';

  if (t.kind === 'poison') {
    const opp = team === 'blue' ? 'red' : 'blue';
    let given = 0;
    for (const x of tiles) {
      if (x.kind !== 'poison' && x.owner !== opp && given < 3) {
        x.owner = opp; x.el.classList.remove('blue', 'red', 'fog'); x.el.classList.add(opp);
        given++;
      }
    }
    log('poison', team.toUpperCase() + ' HIT POISON TRAP -> +3 tiles to ' + opp.toUpperCase() + '!');
    updateScores();
    return;
  }
  t.owner = team;
  t.el.classList.remove('blue', 'red', 'fog');
  t.el.classList.add(team);
  if (t.kind === 'gold') log(team, team.toUpperCase() + ' captured 2× GOLD #' + idx);
  updateScores();
};

const timer = setInterval(() => {
  timeLeft = Math.max(0, timeLeft - 0.1);
  document.getElementById('clock').textContent = timeLeft.toFixed(1) + 's';
  if (timeLeft <= 0) {
    done = true;
    clearInterval(timer);
    const { b, r } = updateScores();
    document.getElementById('winner').textContent = b > r ? 'BLUE HAND WINS (' + b + ' - ' + r + ')' : r > b ? 'RED HAND WINS (' + r + ' - ' + b + ')' : 'DRAW (' + b + ' - ' + r + ')';
  }
}, 100);
</script>
</body>
</html>`;
