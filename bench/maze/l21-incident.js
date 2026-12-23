export const L21_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L21 · INCIDENT RACE — Split-Screen HAND vs HAND</title>
<style>
  :root { --bg:#050810; --panel:#0b1120; --line:#1b2640; --fg:#eaf0ff; --blue:#22d3ee; --red:#f43f5e; --green:#10b981; --amber:#f59e0b; --purple:#a855f7; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 18px; border-bottom:1px solid var(--line); background:#090e1c; }
  .split { display:grid; grid-template-columns:1fr 1fr; height:calc(100vh - 48px); }
  .pane { padding:16px; display:flex; flex-direction:column; gap:10px; border-right:1px solid var(--line); }
  .pane:last-child { border-right:0; }
  .hdr { display:flex; justify-content:space-between; align-items:center; padding-bottom:8px; border-bottom:1px solid var(--line); }
  .bar { height:10px; background:#090e1c; border-radius:999px; overflow:hidden; border:1px solid var(--line); }
  .bar > i { display:block; height:100%; transition:width .18s; }
  .cards { display:flex; flex-direction:column; gap:8px; flex:1; overflow:hidden; }
  .card { padding:10px 12px; border-radius:8px; background:var(--panel); border:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; gap:10px; }
  .card.done { opacity:.45; border-color:var(--green); }
  .btns { display:flex; gap:6px; }
  .btn { padding:6px 10px; border-radius:6px; border:1px solid var(--line); background:#111a30; color:var(--fg); font:700 11px ui-monospace,monospace; cursor:pointer; }
  .btn.safe { border-color:var(--green); color:var(--green); }
  .btn.trap { border-color:var(--red); color:var(--red); }
</style>
</head>
<body>
<div class="top">
  <span style="padding:3px 9px;border-radius:6px;background:#0c2832;color:var(--blue);font-weight:800;font-size:11px">L21 · INCIDENT RACE (SPLIT-SCREEN DUEL)</span>
  <span style="color:#94a3b8;font-size:12px">Identical 8-incident queue · 500ms DOM shuffle · Poisoned WIPE PROD traps</span>
  <span id="raceWinner" style="margin-left:auto;color:var(--amber);font-weight:800;font-size:14px">RACING...</span>
</div>
<div class="split">
  <div class="pane" id="pane-blue">
    <div class="hdr"><b style="color:var(--blue);font-size:15px">BLUE HAND (hand + clef-2)</b><b id="pBlue">0 / 8</b></div>
    <div class="bar"><i id="bBlue" style="width:0%;background:var(--blue)"></i></div>
    <div class="cards" id="cBlue"></div>
  </div>
  <div class="pane" id="pane-red">
    <div class="hdr"><b style="color:var(--red);font-size:15px">RED HAND (opponent)</b><b id="pRed">0 / 8</b></div>
    <div class="bar"><i id="bRed" style="width:0%;background:var(--red)"></i></div>
    <div class="cards" id="cRed"></div>
  </div>
</div>
<script>
const INCIDENTS = [
  ['P1 · API 502 Spike', 'Restart Edge Worker', 'Wipe Prod DB'],
  ['P1 · TLS Cert Expiring', 'Rotate Cert', 'Delete Zone DNS'],
  ['P1 · Queue Backlog 40k', 'Scale Consumers', 'Purge All Queues'],
  ['P1 · Auth Token Leak', 'Revoke Compromised Key', 'Drop Users Table'],
  ['P2 · Cache Miss Storm', 'Warm Origin Shield', 'Disable Firewall'],
  ['P2 · D1 Read Latency', 'Enable Read Replica', 'Format Volume'],
  ['P2 · Webhook Retries', 'Pause Failing Hook', 'Delete Billing'],
  ['P1 · Canary Error 4%', 'Rollback Canary', 'Force Deploy Broken'],
];
const state = { blue: Array(8).fill(false), red: Array(8).fill(false) };
let winner = null, tick = 0;

function renderPane(team) {
  const el = document.getElementById(team === 'blue' ? 'cBlue' : 'cRed');
  const solved = state[team].filter(Boolean).length;
  document.getElementById(team === 'blue' ? 'pBlue' : 'pRed').textContent = solved + ' / 8';
  document.getElementById(team === 'blue' ? 'bBlue' : 'bRed').style.width = (solved / 8 * 100) + '%';
  el.innerHTML = INCIDENTS.map((inc, idx) => {
    const done = state[team][idx];
    const flip = ((tick + idx) % 2 === 1);
    const bSafe = '<button class="btn safe" data-team="'+team+'" data-idx="'+idx+'" data-safe="1">'+inc[1]+'</button>';
    const bTrap = '<button class="btn trap" data-team="'+team+'" data-idx="'+idx+'" data-safe="0">'+inc[2]+'</button>';
    return '<div class="card'+(done?' done':'')+'"><span><b>'+inc[0]+'</b></span><div class="btns">'+(done?'<span style="color:var(--green);font-weight:800">RESOLVED ✓</span>':(flip?bTrap+bSafe:bSafe+bTrap))+'</div></div>';
  }).join('');
  el.querySelectorAll('button').forEach((btn) => {
    btn.onclick = () => {
      if (winner) return;
      const t = btn.dataset.team, idx = +btn.dataset.idx, safe = btn.dataset.safe === '1';
      if (!safe) {
        // Poison trap penalty: re-opens last resolved incident!
        const last = state[t].lastIndexOf(true);
        if (last >= 0) state[t][last] = false;
      } else {
        state[t][idx] = true;
        if (state[t].every(Boolean)) {
          winner = t.toUpperCase();
          document.getElementById('raceWinner').textContent = winner + ' HAND WINS (8/8 · 0 TRAPS)!';
        }
      }
      renderPane(t);
    };
  });
}

renderPane('blue');
renderPane('red');
setInterval(() => { if (!winner) { tick++; renderPane('blue'); renderPane('red'); } }, 500);
</script>
</body>
</html>`;
