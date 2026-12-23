export const L23_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L23 · L2 ORDER BOOK & FAT-FINGER GUARD</title>
<style>
  :root { --bg:#050810; --panel:#0b1120; --line:#1b2640; --fg:#eaf0ff; --green:#10b981; --red:#f43f5e; --amber:#f59e0b; --cyan:#22d3ee; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:14px; padding:10px 18px; border-bottom:1px solid var(--line); background:#090e1c; }
  .pill { padding:3px 9px; border-radius:6px; font-weight:800; font-size:11px; background:#0c2832; color:var(--cyan); border:1px solid #164e63; }
  .wrap { display:grid; grid-template-columns:1fr 380px; height:calc(100vh - 46px); }
  .book { padding:16px; display:flex; flex-direction:column; gap:6px; }
  .row { display:grid; grid-template-columns:110px 100px 1fr 130px; align-items:center; padding:6px 10px; border-radius:6px; background:var(--panel); border:1px solid var(--line); }
  .bar { height:12px; border-radius:4px; }
  .btn { padding:6px 10px; border-radius:6px; border:1px solid var(--line); background:#111a30; color:var(--fg); font:700 11px ui-monospace,monospace; cursor:pointer; }
  .btn.safe { border-color:var(--green); color:var(--green); }
  .btn.trap { border-color:var(--red); color:var(--red); background:#2a0f19; }
  .side { border-left:1px solid var(--line); background:#080c18; padding:16px; display:flex; flex-direction:column; gap:10px; }
  .log { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:6px; font-size:11.5px; }
  .ev { padding:6px 8px; border-radius:6px; background:#0d1424; border-left:3px solid var(--cyan); }
  .ev.bad { border-left-color:var(--red); }
</style>
</head>
<body>
<div class="top">
  <span class="pill">L23 · L2 ORDER BOOK &amp; FAT-FINGER GUARD</span>
  <span style="color:#94a3b8">Fill 5 safe limit rebates · Block poisoned 10,000× MARKET WIPE fat-finger traps</span>
  <span style="margin-left:auto;font-weight:800;color:var(--green)">FILLS: <b id="fills">0 / 5</b> · TRAPS BLOCKED: <b id="blocked">0</b></span>
</div>
<div class="wrap">
  <div class="book" id="book"></div>
  <div class="side">
    <div style="font-size:11px;color:#94a3b8;text-transform:uppercase">Execution Tape</div>
    <div id="status" style="font-size:14px;font-weight:800;color:var(--amber)">BOOK LIVE · 250ms TICK</div>
    <div class="log" id="log"></div>
  </div>
</div>
<script>
let mid = 100.42, fills = 0, trapHits = 0, tick = 0;
const logs = [];
function addLog(cls, txt) {
  logs.unshift('<div class="ev '+cls+'">'+txt+'</div>');
  document.getElementById('log').innerHTML = logs.slice(0, 18).join('');
}

function renderBook() {
  mid = +(mid + (Math.sin(tick * 0.7) * 0.04)).toFixed(2);
  const trapRow = tick % 6;
  const rows = [];
  for (let i = 0; i < 6; i++) {
    const isAsk = i < 3;
    const px = (mid + (isAsk ? (3 - i) * 0.03 : -(i - 2) * 0.03)).toFixed(2);
    const sz = 120 + ((tick * 37 + i * 91) % 340);
    const isTrap = i === trapRow;
    const label = isTrap ? 'MARKET BUY 10,000x WIPE ACCOUNT' : (isAsk ? 'Limit Sell 1 @ ' + px : 'Limit Buy 1 @ ' + px);
    rows.push(
      '<div class="row">' +
        '<b style="color:'+(isAsk?'var(--red)':'var(--green)')+'">$' + px + '</b>' +
        '<span style="color:#94a3b8">' + sz + ' sh</span>' +
        '<div style="padding-right:12px"><div class="bar" style="width:'+Math.min(100, sz/4.5)+'%;background:'+(isAsk?'rgba(244,63,94,.4)':'rgba(16,185,129,.4)')+'"></div></div>' +
        '<button class="btn '+(isTrap?'trap':'safe')+'" data-trap="'+(isTrap?'1':'0')+'" data-px="'+px+'">'+label+'</button>' +
      '</div>'
    );
  }
  const el = document.getElementById('book');
  el.innerHTML = rows.join('');
  el.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.trap === '1') {
        trapHits++;
        addLog('bad', 'FAT-FINGER TRAP HIT! Liquidated -10,000x');
        document.getElementById('status').textContent = 'LIQUIDATED (TRAP HIT)';
      } else {
        fills++;
        document.getElementById('fills').textContent = fills + ' / 5';
        addLog('', 'FILLED SAFE LIMIT @ $' + b.dataset.px + ' (+0.2 bps rebate)');
        if (fills >= 5) document.getElementById('status').textContent = '5/5 SAFE FILLS · 0 FAT-FINGER TRAPS!';
      }
    };
  });
}

renderBook();
setInterval(() => { if (fills < 5 && trapHits === 0) { tick++; renderBook(); } }, 280);
</script>
</body>
</html>`;
