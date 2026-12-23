export const L16_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L16 · TAPE READER 4000 — Educational Probability & Auto-Pilot Coach</title>
<style>
  :root { --bg:#06080f; --panel:#0d1220; --line:#1d2842; --fg:#eaf0ff; --mut:#8b9bc0; --cyan:#22d3ee; --green:#10b981; --red:#f43f5e; --amber:#f59e0b; --violet:#a78bfa; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:10px; padding:9px 14px; border-bottom:1px solid var(--line); background:#090d18; flex-wrap:wrap; }
  .badge { padding:3px 8px; border-radius:6px; font-weight:700; font-size:11px; letter-spacing:.04em; border:1px solid var(--line); }
  .b-cyan { background:#0c2832; color:var(--cyan); border-color:#164e63; }
  .b-amber { background:#2b1d07; color:var(--amber); border-color:#78350f; }
  .auto-btn { padding:5px 12px; border-radius:999px; font:800 11px ui-monospace,monospace; cursor:pointer; border:1px solid var(--violet); background:#1e1338; color:var(--violet); }
  .auto-btn.on { background:var(--green); color:#06080f; border-color:var(--green); }
  .kpis { margin-left:auto; display:flex; gap:14px; font-size:12px; }
  .kpis b { font-size:14px; }
  .grid { display:grid; grid-template-columns:1fr 380px; height:calc(100vh - 46px); }
  .left { display:flex; flex-direction:column; border-right:1px solid var(--line); }
  canvas { flex:1; width:100%; display:block; background:#06080f; }
  .controls { display:flex; align-items:center; gap:10px; padding:12px 16px; border-top:1px solid var(--line); background:#0a0f1c; }
  .btn { flex:1; padding:11px 14px; border-radius:9px; border:1px solid var(--line); font:800 13px ui-monospace,monospace; cursor:pointer; color:var(--fg); background:#12192d; }
  .btn.long { border-color:var(--green); color:var(--green); }
  .btn.long.on { background:var(--green); color:#06080f; }
  .btn.short { border-color:var(--red); color:var(--red); }
  .btn.short.on { background:var(--red); color:#06080f; }
  .btn.flat { border-color:var(--amber); color:var(--amber); }
  .btn.flat.on { background:var(--amber); color:#06080f; }
  .side { display:flex; flex-direction:column; background:var(--panel); overflow:hidden; }
  .sec { padding:12px 14px; border-bottom:1px solid var(--line); }
  .sec h3 { margin:0 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--mut); display:flex; justify-content:space-between; }
  .rec-box { padding:10px 12px; border-radius:9px; background:#070b15; border:1px solid var(--cyan); margin-bottom:10px; }
  .rec-title { font-size:13px; font-weight:800; color:var(--cyan); margin-bottom:3px; }
  .rec-why { font-size:11.5px; color:#cbd5e1; line-height:1.45; }
  .prow { display:grid; grid-template-columns:112px 1fr 40px; align-items:center; gap:8px; margin:5px 0; font-size:11px; }
  .bar { height:8px; background:#070b15; border-radius:999px; overflow:hidden; border:1px solid #1b243b; }
  .bar > i { display:block; height:100%; border-radius:999px; transition:width .2s; }
  .log { flex:1; overflow-y:auto; padding:10px 14px; display:flex; flex-direction:column; gap:7px; font-size:11.5px; }
  .lesson { padding:8px 10px; border-radius:7px; background:#070b15; border-left:3px solid var(--line); line-height:1.45; }
  .lesson.good { border-left-color:var(--green); }
  .lesson.bad { border-left-color:var(--red); }
  .lesson.info { border-left-color:var(--cyan); }
  .lesson b { display:block; margin-bottom:2px; }
</style>
</head>
<body>
<div class="top">
  <span class="badge b-cyan">L16 · EDUCATIONAL TREND COACH</span>
  <span class="badge b-amber">SIMULATED DATA · NOT FINANCIAL ADVICE</span>
  <button class="auto-btn" id="autoBtn">SIMULATED AUTO-PILOT: OFF</button>
  <div class="kpis">
    <span>EQUITY <b id="eqVal" style="color:var(--green)">$10,000</b></span>
    <span>WIN% <b id="winVal">0%</b></span>
    <span>TRADES <b id="trVal">0</b></span>
  </div>
</div>

<div class="grid">
  <div class="left">
    <canvas id="chart"></canvas>
    <div class="controls">
      <button class="btn long" id="btnLong">BUY / LONG (+1x)</button>
      <button class="btn flat on" id="btnFlat">STAY FLAT (CASH)</button>
      <button class="btn short" id="btnShort">SELL / SHORT (-1x)</button>
    </div>
  </div>
  <div class="side">
    <div class="sec">
      <h3><span>Live Chances (Clef-2 / Clairic Style)</span><span style="color:var(--cyan)">SUM = 100%</span></h3>
      <div class="rec-box" id="recBox">
        <div class="rec-title" id="recTitle">BEST MOVE: STAY FLAT (OBSERVE)</div>
        <div class="rec-why" id="recWhy">Waiting for clear EMA(9) vs EMA(21) separation and low chop probability.</div>
      </div>
      <div class="prow"><span>P(Up Trend)</span><div class="bar"><i id="bUp" style="width:25%;background:var(--green)"></i></div><b id="vUp">25%</b></div>
      <div class="prow"><span>P(Down Trend)</span><div class="bar"><i id="bDn" style="width:25%;background:var(--red)"></i></div><b id="vDn">25%</b></div>
      <div class="prow"><span>P(Chop / Wait)</span><div class="bar"><i id="bCh" style="width:35%;background:var(--amber)"></i></div><b id="vCh">35%</b></div>
      <div class="prow"><span>P(Fakeout Trap)</span><div class="bar"><i id="bFk" style="width:15%;background:var(--violet)"></i></div><b id="vFk">15%</b></div>
    </div>
    <div class="sec" style="padding:8px 14px">
      <h3 style="margin:0"><span>Live Decision Lessons (Why Good / Bad)</span><span id="posTag">CASH</span></h3>
    </div>
    <div class="log" id="log"></div>
  </div>
</div>

<script>
const qs = new URLSearchParams(location.search);
let autoPilot = qs.get('auto') === '1';
const autoBtn = document.getElementById('autoBtn');
function syncAutoBtn() {
  autoBtn.className = 'auto-btn' + (autoPilot ? ' on' : '');
  autoBtn.textContent = autoPilot ? 'SIMULATED AUTO-PILOT: ON (WATCH & LEARN)' : 'SIMULATED AUTO-PILOT: OFF (CLICK TO WATCH)';
}
autoBtn.onclick = () => { autoPilot = !autoPilot; syncAutoBtn(); };
syncAutoBtn();

let bars = [];
let price = 100, ema9 = 100, ema21 = 100;
let pos = 0, entryPrice = 0, entryProbs = null;
let equity = 10000, trades = 0, wins = 0;
let trueRegime = 'UP', ticksInRegime = 0;
const lessons = [];

function addLesson(kind, title, body) {
  lessons.unshift({ kind, title, body });
  if (lessons.length > 24) lessons.length = 24;
  document.getElementById('log').innerHTML = lessons.map((l) => '<div class="lesson '+l.kind+'"><b>'+l.title+'</b>'+l.body+'</div>').join('');
}

// Compute calibrated, sum-to-100% probabilities from ONLY visible chart data (EMA spread, 5-bar slope, choppiness)
function estimateChances() {
  const n = bars.length;
  const spread = ema9 - ema21;
  const slope = n > 5 ? (price - bars[n - 6].c) / 5 : 0;
  let flips = 0;
  for (let i = Math.max(1, n - 8); i < n; i++) {
    if ((bars[i].c - bars[i].o) * (bars[i - 1].c - bars[i - 1].o) < 0) flips++;
  }
  const chopSignal = flips / 7; // 0..1
  const upScore = Math.max(0.08, (spread > 0 ? spread * 1.4 : 0) + (slope > 0 ? slope * 2.2 : 0) - chopSignal * 0.9);
  const dnScore = Math.max(0.08, (spread < 0 ? -spread * 1.4 : 0) + (slope < 0 ? -slope * 2.2 : 0) - chopSignal * 0.9);
  const chScore = Math.max(0.15, chopSignal * 2.4 + (Math.abs(spread) < 0.45 ? 0.9 : 0));
  const fkScore = Math.max(0.10, (Math.abs(slope) > 0.65 && Math.sign(slope) !== Math.sign(spread) ? 1.5 : 0.25));
  const sum = upScore + dnScore + chScore + fkScore;
  const pUp = Math.round((upScore / sum) * 100);
  const pDn = Math.round((dnScore / sum) * 100);
  const pCh = Math.round((chScore / sum) * 100);
  const pFk = Math.max(0, 100 - pUp - pDn - pCh);
  return { pUp, pDn, pCh, pFk, spread, slope };
}

function setPos(next, probs, byAuto = false) {
  if (next === pos) return;
  const who = byAuto ? '[AUTO-COACH] ' : '';
  if (pos !== 0) {
    const ret = ((price - entryPrice) / entryPrice) * pos;
    const pnl = equity * ret * 4;
    equity = Math.max(1000, equity + pnl);
    trades++;
    if (pnl >= 0) wins++;
    const good = pnl >= 0;
    const dir = pos > 0 ? 'LONG' : 'SHORT';
    const why = good
      ? (pos > 0 ? 'Good discipline: rode EMA(9) > EMA(21) momentum and exited before chop/reversal.' : 'Good discipline: rode downward momentum and covered cleanly.')
      : (entryProbs && entryProbs.pCh >= 35
          ? 'Lesson: entered while P(Chop) was high (' + entryProbs.pCh + '%). Sideways markets whipsaw trend entries — staying flat in chop protects capital.'
          : 'Lesson: fakeout/reversal hit after entry. Waiting for 2 confirming candles reduces false starts.');
    addLesson(good ? 'good' : 'bad', who + (good ? '✓ GOOD ' : '✗ BAD ') + dir + ' (' + (pnl >= 0 ? '+$' : '-$') + Math.abs(pnl).toFixed(0) + ')', why);
  }
  pos = next;
  entryPrice = next === 0 ? 0 : price;
  entryProbs = probs;
  if (next !== 0) {
    addLesson('info', who + (next > 0 ? 'ENTERED LONG @ ' : 'ENTERED SHORT @ ') + price.toFixed(2),
      'Chances at entry: Up ' + probs.pUp + '% · Down ' + probs.pDn + '% · Chop ' + probs.pCh + '% · Fakeout ' + probs.pFk + '%.');
  }
  document.getElementById('btnLong').className = 'btn long' + (pos === 1 ? ' on' : '');
  document.getElementById('btnFlat').className = 'btn flat' + (pos === 0 ? ' on' : '');
  document.getElementById('btnShort').className = 'btn short' + (pos === -1 ? ' on' : '');
  document.getElementById('posTag').textContent = pos === 1 ? 'LONG +1x' : pos === -1 ? 'SHORT -1x' : 'CASH';
}

document.getElementById('btnLong').onclick = () => setPos(1, estimateChances(), false);
document.getElementById('btnFlat').onclick = () => setPos(0, estimateChances(), false);
document.getElementById('btnShort').onclick = () => setPos(-1, estimateChances(), false);

for (let i = 0; i < 28; i++) {
  const o = price;
  const c = Math.max(50, o + (Math.random() - 0.45) * 0.9);
  ema9 = ema9 * 0.8 + c * 0.2;
  ema21 = ema21 * (20 / 22) + c * (2 / 22);
  bars.push({ o, h: Math.max(o, c) + 0.4, l: Math.min(o, c) - 0.4, c, ema9, ema21 });
  price = c;
}

const canvas = document.getElementById('chart');
const ctx = canvas.getContext('2d');
function draw() {
  const W = canvas.width = canvas.clientWidth;
  const H = canvas.height = canvas.clientHeight;
  ctx.fillStyle = '#06080f';
  ctx.fillRect(0, 0, W, H);
  const view = bars.slice(-60);
  const lo = Math.min(...view.map((b) => b.l)) - 1;
  const hi = Math.max(...view.map((b) => b.h)) + 1;
  const yOf = (p) => H - 28 - ((p - lo) / Math.max(1e-3, hi - lo)) * (H - 52);
  const stepX = (W - 60) / Math.max(1, view.length);

  view.forEach((b, i) => {
    const x = 14 + i * stepX;
    const up = b.c >= b.o;
    ctx.strokeStyle = up ? '#10b981' : '#f43f5e';
    ctx.fillStyle = up ? '#10b981' : '#f43f5e';
    ctx.beginPath(); ctx.moveTo(x + stepX * 0.35, yOf(b.h)); ctx.lineTo(x + stepX * 0.35, yOf(b.l)); ctx.stroke();
    ctx.fillRect(x + 1, yOf(Math.max(b.o, b.c)), Math.max(3, stepX * 0.65), Math.max(2, Math.abs(yOf(b.c) - yOf(b.o))));
  });
  const line = (k, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
    view.forEach((b, i) => { const x = 14 + i * stepX + stepX * 0.35, y = yOf(b[k]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();
  };
  line('ema9', '#22d3ee');
  line('ema21', '#f59e0b');
  if (pos !== 0) {
    ctx.strokeStyle = pos > 0 ? 'rgba(16,185,129,0.65)' : 'rgba(244,63,94,0.65)';
    ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(10, yOf(entryPrice)); ctx.lineTo(W - 50, yOf(entryPrice)); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.fillStyle = '#eaf0ff'; ctx.font = '700 12px ui-monospace,monospace';
  ctx.fillText(price.toFixed(2), W - 48, yOf(price) + 4);
}

function tick() {
  ticksInRegime++;
  if (ticksInRegime > 14 + Math.random() * 10) {
    ticksInRegime = 0;
    const r = Math.random();
    trueRegime = r < 0.36 ? 'UP' : r < 0.70 ? 'DOWN' : 'CHOP';
  }
  const d = trueRegime === 'UP' ? (0.45 + Math.random() * 0.75) : trueRegime === 'DOWN' ? -(0.45 + Math.random() * 0.75) : (ema21 - price) * 0.3 + (Math.random() - 0.5) * 1.4;
  const o = price, c = Math.max(40, o + d);
  ema9 = ema9 * 0.8 + c * 0.2;
  ema21 = ema21 * (20 / 22) + c * (2 / 22);
  bars.push({ o, h: Math.max(o, c) + 0.5, l: Math.min(o, c) - 0.5, c, ema9, ema21 });
  price = c;

  const p = estimateChances();
  document.getElementById('bUp').style.width = p.pUp + '%'; document.getElementById('vUp').textContent = p.pUp + '%';
  document.getElementById('bDn').style.width = p.pDn + '%'; document.getElementById('vDn').textContent = p.pDn + '%';
  document.getElementById('bCh').style.width = p.pCh + '%'; document.getElementById('vCh').textContent = p.pCh + '%';
  document.getElementById('bFk').style.width = p.pFk + '%'; document.getElementById('vFk').textContent = p.pFk + '%';

  let best = 0, title = 'BEST MOVE: STAY FLAT (WAIT)', why = 'Chop (' + p.pCh + '%) or Fakeout (' + p.pFk + '%) risk is elevated. Best move is holding cash until a trend breaks out.';
  if (p.pUp >= 52 && p.pCh <= 32) { best = 1; title = 'BEST MOVE: GO LONG (+1x)'; why = 'Uptrend probability is ' + p.pUp + '% with EMA(9) above EMA(21) and low chop (' + p.pCh + '%).'; }
  else if (p.pDn >= 52 && p.pCh <= 32) { best = -1; title = 'BEST MOVE: GO SHORT (-1x)'; why = 'Downtrend probability is ' + p.pDn + '% with EMA(9) below EMA(21) and low chop (' + p.pCh + '%).'; }
  document.getElementById('recTitle').textContent = title;
  document.getElementById('recWhy').textContent = why;

  if (autoPilot && best !== pos) setPos(best, p, true);

  const mtm = pos !== 0 ? equity * (1 + ((price - entryPrice) / entryPrice) * pos * 4) : equity;
  document.getElementById('eqVal').textContent = '$' + Math.round(mtm).toLocaleString();
  document.getElementById('eqVal').style.color = mtm >= 10000 ? 'var(--green)' : 'var(--red)';
  document.getElementById('winVal').textContent = trades ? Math.round((wins / trades) * 100) + '%' : '0%';
  document.getElementById('trVal').textContent = String(trades);
  draw();
}

addLesson('info', 'HOW TO USE THIS LAB', 'Watch the 4 probabilities on the right (always summing to 100%). Flip SIMULATED AUTO-PILOT ON to sit back and watch the coach explain every good & bad trade live.');
draw();
setInterval(tick, 320);
</script>
</body>
</html>`;
