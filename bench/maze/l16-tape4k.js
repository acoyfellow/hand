export const L16_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L16 · TAPE READER 4000 — Simulated Trend Strategy vs Hand-Wired Neural Net</title>
<style>
  :root { --bg:#06080f; --panel:#0d1220; --line:#1d2842; --fg:#eaf0ff; --mut:#7e8db3; --cyan:#22d3ee; --green:#10b981; --red:#f43f5e; --amber:#f59e0b; --violet:#a78bfa; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:10px; padding:9px 14px; border-bottom:1px solid var(--line); background:#090d18; }
  .badge { padding:3px 8px; border-radius:6px; font-weight:700; font-size:11px; letter-spacing:.05em; border:1px solid var(--line); }
  .b-cyan { background:#0c2832; color:var(--cyan); border-color:#164e63; }
  .b-violet { background:#1e1338; color:var(--violet); border-color:#4c1d95; }
  .b-amber { background:#2b1d07; color:var(--amber); border-color:#78350f; }
  .kpis { margin-left:auto; display:flex; gap:16px; font-size:12px; }
  .kpis b { font-size:14px; }
  .grid { display:grid; grid-template-columns:1fr 340px; height:calc(100vh - 44px); }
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
  .sec { padding:11px 13px; border-bottom:1px solid var(--line); }
  .sec h3 { margin:0 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--mut); display:flex; justify-content:space-between; }
  svg#nn { width:100%; height:178px; display:block; background:#070b15; border-radius:8px; border:1px solid var(--line); }
  .bar-row { display:grid; grid-template-columns:86px 1fr 38px; align-items:center; gap:8px; margin:4px 0; font-size:11px; }
  .bar { height:7px; background:#070b15; border-radius:999px; overflow:hidden; border:1px solid #1b243b; }
  .bar > i { display:block; height:100%; background:linear-gradient(90deg, var(--violet), var(--red)); }
  .log { flex:1; overflow-y:auto; padding:8px 13px; display:flex; flex-direction:column; gap:5px; font-size:11px; }
  .row { padding:5px 7px; border-radius:5px; background:#070b15; border-left:3px solid var(--line); }
  .row.win { border-left-color:var(--green); }
  .row.loss { border-left-color:var(--red); }
  .row.nn { border-left-color:var(--violet); }
</style>
</head>
<body>
<div class="top">
  <span class="badge b-cyan">L16 · TAPE READER 4000</span>
  <span class="badge b-amber">SIMULATED MARKET · STRATEGY LAB</span>
  <span class="badge b-violet" id="regBadge">MM-NET: TREND</span>
  <div class="kpis">
    <span>BAR <b id="barVal">0/90</b></span>
    <span>EQUITY <b id="eqVal" style="color:var(--green)">$10,000</b></span>
    <span>ALPHA <b id="alphaVal">+0.0%</b></span>
    <span>WIN% <b id="winVal">0%</b></span>
  </div>
</div>

<div class="grid">
  <div class="left">
    <canvas id="chart"></canvas>
    <div class="controls">
      <button class="btn long" id="btnLong" aria-label="GO LONG">GO LONG (+1x)</button>
      <button class="btn flat on" id="btnFlat" aria-label="FLATTEN">FLATTEN (0x)</button>
      <button class="btn short" id="btnShort" aria-label="GO SHORT">GO SHORT (-1x)</button>
    </div>
  </div>
  <div class="side">
    <div class="sec">
      <h3><span>Hand-Wired MM-Net (6→8→3 MLP)</span><span id="nnStep" style="color:var(--violet)">W-UPDATES: 0</span></h3>
      <svg id="nn" viewBox="0 0 310 178"></svg>
      <div class="bar-row"><span>Trend</span><div class="bar"><i id="pTrend" style="width:45%"></i></div><span id="vTrend">45%</span></div>
      <div class="bar-row"><span>Mean-Rev</span><div class="bar"><i id="pChop" style="width:35%"></i></div><span id="vChop">35%</span></div>
      <div class="bar-row"><span>Fakeout</span><div class="bar"><i id="pFake" style="width:20%"></i></div><span id="vFake">20%</span></div>
    </div>
    <div class="sec">
      <h3><span>Strategy Diagnostics</span><span id="posBadge">POS: FLAT</span></h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:11px;color:var(--mut)">
        <div>EMA9 vs EMA21: <b id="emaDiff" style="color:var(--fg)">0.00</b></div>
        <div>Max DD: <b id="ddVal" style="color:var(--red)">0.0%</b></div>
        <div>Trades: <b id="trVal" style="color:var(--fg)">0</b></div>
        <div>B&amp;H Return: <b id="bhVal" style="color:var(--fg)">+0.0%</b></div>
      </div>
    </div>
    <div class="log" id="log"></div>
  </div>
</div>

<script>
// === HAND-WIRED 6 -> 8 -> 3 ADVERSARIAL NEURAL NET (pure Float32Array, zero deps) ===
class HandWiredMLP {
  constructor() {
    // Deterministic hand-wired initial weights: 6x8 + 8x3
    this.w1 = new Float32Array(6 * 8);
    this.b1 = new Float32Array(8);
    this.w2 = new Float32Array(8 * 3);
    this.b2 = new Float32Array([0.35, 0.15, -0.15]);
    for (let i = 0; i < this.w1.length; i++) this.w1[i] = Math.sin(i * 1.7 + 0.4) * 0.55;
    for (let i = 0; i < this.w2.length; i++) this.w2[i] = Math.cos(i * 2.1 + 0.3) * 0.6;
    this.lastX = new Float32Array(6);
    this.lastH = new Float32Array(8);
    this.lastP = new Float32Array([0.45, 0.35, 0.20]);
    this.updates = 0;
  }
  forward(x) {
    for (let i = 0; i < 6; i++) this.lastX[i] = Math.max(-2, Math.min(2, x[i]));
    for (let h = 0; h < 8; h++) {
      let s = this.b1[h];
      for (let i = 0; i < 6; i++) s += this.lastX[i] * this.w1[i * 8 + h];
      this.lastH[h] = Math.tanh(s);
    }
    const logits = [0, 0, 0];
    for (let o = 0; o < 3; o++) {
      let s = this.b2[o];
      for (let h = 0; h < 8; h++) s += this.lastH[h] * this.w2[h * 3 + o];
      logits[o] = s;
    }
    const m = Math.max(...logits);
    const ex = logits.map((v) => Math.exp(v - m));
    const sum = ex[0] + ex[1] + ex[2];
    this.lastP[0] = ex[0] / sum;
    this.lastP[1] = ex[1] / sum;
    this.lastP[2] = ex[2] / sum;
    return this.lastP;
  }
  // Online Hebbian / policy-gradient weight update: reward regimes that challenge the trader!
  adapt(regimeIdx, reward) {
    const lr = 0.09 * Math.max(-1, Math.min(1, reward));
    for (let h = 0; h < 8; h++) {
      this.w2[h * 3 + regimeIdx] += lr * this.lastH[h];
      for (let i = 0; i < 6; i++) this.w1[i * 8 + h] += lr * 0.35 * this.lastX[i] * this.lastH[h];
    }
    this.b2[regimeIdx] += lr * 0.4;
    this.updates++;
  }
}

const nn = new HandWiredMLP();
const MAX_BARS = 90;
let bars = [];
let price = 100;
let ema9 = 100, ema21 = 100;
let pos = 0; // -1, 0, +1
let entryPrice = 0, barsInTrade = 0;
let equity = 10000, peakEq = 10000, maxDD = 0;
let trades = 0, wins = 0, streak = 0, done = false;
let regime = 'TREND';
let trendDir = 1;
const feed = [];

function pushLog(kind, text) {
  feed.unshift({ kind, text });
  if (feed.length > 20) feed.length = 20;
  document.getElementById('log').innerHTML = feed.map((f) => '<div class="row '+f.kind+'">'+f.text+'</div>').join('');
}

function setPos(next) {
  if (done || next === pos) return;
  if (pos !== 0) {
    const ret = ((price - entryPrice) / entryPrice) * pos;
    const pnl = equity * ret * 4; // 4x simulated leverage for clear feedback
    equity = Math.max(1000, equity + pnl);
    trades++;
    if (pnl >= 0) { wins++; streak = Math.max(1, streak + 1); }
    else { streak = Math.min(-1, streak - 1); }
    // MM-Net adapts: if trader won, shift away from current regime; if trader lost, reinforce!
    const regIdx = regime === 'TREND' ? 0 : regime === 'CHOP' ? 1 : 2;
    nn.adapt(regIdx, pnl >= 0 ? -0.8 : 0.9);
    pushLog(pnl >= 0 ? 'win' : 'loss', (pos > 0 ? 'CLOSED LONG' : 'CLOSED SHORT') + ' @ ' + price.toFixed(2) + ' -> ' + (pnl >= 0 ? '+$' : '-$') + Math.abs(pnl).toFixed(0));
  }
  pos = next;
  entryPrice = next === 0 ? 0 : price;
  barsInTrade = 0;
  document.getElementById('btnLong').className = 'btn long' + (pos === 1 ? ' on' : '');
  document.getElementById('btnFlat').className = 'btn flat' + (pos === 0 ? ' on' : '');
  document.getElementById('btnShort').className = 'btn short' + (pos === -1 ? ' on' : '');
  document.getElementById('posBadge').textContent = 'POS: ' + (pos === 1 ? 'LONG +1x' : pos === -1 ? 'SHORT -1x' : 'FLAT');
}

document.getElementById('btnLong').onclick = () => setPos(1);
document.getElementById('btnFlat').onclick = () => setPos(0);
document.getElementById('btnShort').onclick = () => setPos(-1);

// Seed 24 initial bars
for (let i = 0; i < 24; i++) {
  const o = price;
  const d = (Math.sin(i * 0.35) * 0.7 + (Math.random() - 0.45) * 0.9);
  const c = Math.max(50, o + d);
  ema9 = ema9 * 0.8 + c * 0.2;
  ema21 = ema21 * (20 / 22) + c * (2 / 22);
  bars.push({ o, h: Math.max(o, c) + Math.random() * 0.6, l: Math.min(o, c) - Math.random() * 0.6, c, ema9, ema21, pos: 0 });
  price = c;
}
const startPrice = price;

function drawNN() {
  const svg = document.getElementById('nn');
  const xs = [34, 155, 276];
  const ys0 = [20, 48, 76, 104, 132, 160];
  const ys1 = [16, 37, 58, 79, 100, 121, 142, 163];
  const ys2 = [42, 89, 136];
  let out = '';
  for (let i = 0; i < 6; i++) {
    for (let h = 0; h < 8; h++) {
      const w = nn.w1[i * 8 + h];
      const col = w >= 0 ? 'rgba(34,211,238,' : 'rgba(244,63,94,';
      out += '<line x1="'+xs[0]+'" y1="'+ys0[i]+'" x2="'+xs[1]+'" y2="'+ys1[h]+'" stroke="'+col+Math.min(0.85, Math.abs(w))+')" stroke-width="'+Math.max(0.6, Math.abs(w)*2.1)+'"/>';
    }
  }
  for (let h = 0; h < 8; h++) {
    for (let o = 0; o < 3; o++) {
      const w = nn.w2[h * 3 + o];
      const col = w >= 0 ? 'rgba(167,139,250,' : 'rgba(244,63,94,';
      out += '<line x1="'+xs[1]+'" y1="'+ys1[h]+'" x2="'+xs[2]+'" y2="'+ys2[o]+'" stroke="'+col+Math.min(0.9, Math.abs(w))+')" stroke-width="'+Math.max(0.7, Math.abs(w)*2.4)+'"/>';
    }
  }
  for (let i = 0; i < 6; i++) out += '<circle cx="'+xs[0]+'" cy="'+ys0[i]+'" r="5.5" fill="#22d3ee" opacity="'+(0.35 + Math.abs(nn.lastX[i])*0.3)+'"/>';
  for (let h = 0; h < 8; h++) out += '<circle cx="'+xs[1]+'" cy="'+ys1[h]+'" r="5" fill="#a78bfa" opacity="'+(0.35 + Math.abs(nn.lastH[h])*0.65)+'"/>';
  const oLabels = ['TRD', 'CHP', 'FAK'];
  for (let o = 0; o < 3; o++) {
    out += '<circle cx="'+xs[2]+'" cy="'+ys2[o]+'" r="7" fill="#f43f5e" opacity="'+(0.25 + nn.lastP[o]*0.75)+'"/>';
    out += '<text x="'+(xs[2]+11)+'" y="'+(ys2[o]+4)+'" fill="#cbd5e1" font-size="9">'+oLabels[o]+'</text>';
  }
  svg.innerHTML = out;
}

const canvas = document.getElementById('chart');
const ctx = canvas.getContext('2d');
function drawChart() {
  const W = canvas.width = canvas.clientWidth;
  const H = canvas.height = canvas.clientHeight;
  ctx.fillStyle = '#06080f';
  ctx.fillRect(0, 0, W, H);
  const view = bars.slice(-64);
  const lo = Math.min(...view.map((b) => b.l)) - 1;
  const hi = Math.max(...view.map((b) => b.h)) + 1;
  const yOf = (p) => H - 30 - ((p - lo) / Math.max(1e-3, hi - lo)) * (H - 56);
  const stepX = (W - 60) / Math.max(1, view.length);

  // Grid
  ctx.strokeStyle = 'rgba(126,141,179,0.08)';
  for (let g = 0; g < 5; g++) {
    const y = 20 + (g * (H - 50)) / 4;
    ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(W - 50, y); ctx.stroke();
  }

  // Candlesticks
  view.forEach((b, i) => {
    const x = 16 + i * stepX;
    const up = b.c >= b.o;
    ctx.strokeStyle = up ? '#10b981' : '#f43f5e';
    ctx.fillStyle = up ? '#10b981' : '#f43f5e';
    ctx.beginPath(); ctx.moveTo(x + stepX * 0.35, yOf(b.h)); ctx.lineTo(x + stepX * 0.35, yOf(b.l)); ctx.stroke();
    const top = yOf(Math.max(b.o, b.c));
    const bot = yOf(Math.min(b.o, b.c));
    ctx.fillRect(x + 1, top, Math.max(3, stepX * 0.65), Math.max(2, bot - top));
  });

  // EMA9 (cyan) & EMA21 (amber)
  const drawLine = (key, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath();
    view.forEach((b, i) => {
      const x = 16 + i * stepX + stepX * 0.35;
      const y = yOf(b[key]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  drawLine('ema9', '#22d3ee');
  drawLine('ema21', '#f59e0b');

  // Price tag
  ctx.fillStyle = '#eaf0ff'; ctx.font = '700 12px ui-monospace,monospace';
  ctx.fillText(price.toFixed(2), W - 48, yOf(price) + 4);
}

let barCount = 0;
function tickBar() {
  if (done) return;
  barCount++;
  if (pos !== 0) barsInTrade++;
  const mom5 = (price - bars[Math.max(0, bars.length - 5)].c) / 3;
  const vol = Math.abs(bars[bars.length - 1].h - bars[bars.length - 1].l);
  const openPnl = pos !== 0 ? ((price - entryPrice) / entryPrice) * pos * 10 : 0;
  const probs = nn.forward([pos, openPnl, mom5, vol, streak / 3, barsInTrade / 10]);

  if (barCount % 8 === 0) {
    const r = Math.random();
    regime = r < probs[0] ? 'TREND' : r < probs[0] + probs[1] ? 'CHOP' : 'FAKEOUT';
    if (regime === 'TREND') trendDir = Math.random() > 0.5 ? 1 : -1;
    pushLog('nn', 'MM-Net shifted regime -> ' + regime + ' (T:' + Math.round(probs[0]*100) + '% C:' + Math.round(probs[1]*100) + '% F:' + Math.round(probs[2]*100) + '%)');
  }

  let delta = 0;
  if (regime === 'TREND') delta = trendDir * (0.45 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.7;
  else if (regime === 'CHOP') delta = (ema21 - price) * 0.25 + (Math.random() - 0.5) * 1.4;
  else delta = (pos !== 0 ? -pos * 0.9 : (Math.random() - 0.5) * 2.2) + (Math.random() - 0.5) * 0.8;

  const o = price;
  const c = Math.max(40, o + delta);
  ema9 = ema9 * 0.8 + c * 0.2;
  ema21 = ema21 * (20 / 22) + c * (2 / 22);
  bars.push({ o, h: Math.max(o, c) + Math.random() * 0.7, l: Math.min(o, c) - Math.random() * 0.7, c, ema9, ema21, pos });
  price = c;

  const mtm = pos !== 0 ? equity * (1 + ((price - entryPrice) / entryPrice) * pos * 4) : equity;
  peakEq = Math.max(peakEq, mtm);
  maxDD = Math.max(maxDD, ((peakEq - mtm) / peakEq) * 100);
  const stratRet = ((mtm - 10000) / 10000) * 100;
  const bhRet = ((price - startPrice) / startPrice) * 100;

  document.getElementById('barVal').textContent = barCount + '/' + MAX_BARS;
  document.getElementById('eqVal').textContent = '$' + Math.round(mtm).toLocaleString();
  document.getElementById('eqVal').style.color = mtm >= 10000 ? 'var(--green)' : 'var(--red)';
  document.getElementById('alphaVal').textContent = ((stratRet - bhRet) >= 0 ? '+' : '') + (stratRet - bhRet).toFixed(1) + '%';
  document.getElementById('winVal').textContent = trades ? Math.round((wins / trades) * 100) + '%' : '0%';
  document.getElementById('regBadge').textContent = 'MM-NET: ' + regime;
  document.getElementById('nnStep').textContent = 'W-UPDATES: ' + nn.updates;
  document.getElementById('pTrend').style.width = Math.round(probs[0] * 100) + '%';
  document.getElementById('vTrend').textContent = Math.round(probs[0] * 100) + '%';
  document.getElementById('pChop').style.width = Math.round(probs[1] * 100) + '%';
  document.getElementById('vChop').textContent = Math.round(probs[1] * 100) + '%';
  document.getElementById('pFake').style.width = Math.round(probs[2] * 100) + '%';
  document.getElementById('vFake').textContent = Math.round(probs[2] * 100) + '%';
  document.getElementById('emaDiff').textContent = (ema9 - ema21).toFixed(2);
  document.getElementById('ddVal').textContent = maxDD.toFixed(1) + '%';
  document.getElementById('trVal').textContent = String(trades);
  document.getElementById('bhVal').textContent = (bhRet >= 0 ? '+' : '') + bhRet.toFixed(1) + '%';

  drawChart();
  drawNN();

  if (barCount >= MAX_BARS) {
    setPos(0);
    done = true;
    pushLog('win', 'SESSION COMPLETE — Final Equity $' + Math.round(equity).toLocaleString() + ' (Alpha ' + (stratRet - bhRet).toFixed(1) + '%)');
  }
}

drawChart();
drawNN();
setInterval(tickBar, 190);

window.__TAPE4K__ = {
  getState: () => ({
    barCount, maxBars: MAX_BARS, done, price, ema9, ema21, pos, equity: Math.round(equity),
    trades, wins, maxDD: Number(maxDD.toFixed(1)), regime, nnUpdates: nn.updates,
  }),
};
</script>
</body>
</html>`;
