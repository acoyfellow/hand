import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

interface Bar {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
interface Slice {
  id: string;
  bars: Bar[];
}

async function fetchCoinbase(product: string, granularity = 900): Promise<Bar[]> {
  const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${granularity}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'hand-blind-l16' } });
  if (!res.ok) throw new Error(`Coinbase ${product} HTTP ${res.status}`);
  const rows = (await res.json()) as number[][];
  // Coinbase returns [time, low, high, open, close, volume] newest-first
  return rows.reverse().map((r) => ({ l: r[1], h: r[2], o: r[3], c: r[4], v: r[5] }));
}

async function fetchStooq(symbol: string): Promise<Bar[]> {
  const url = `https://stooq.com/q/d/l/?s=${symbol}&i=d`;
  const res = await fetch(url, { headers: { 'User-Agent': 'hand-blind-l16' } });
  if (!res.ok) throw new Error(`Stooq ${symbol} HTTP ${res.status}`);
  const text = await res.text();
  const lines = text.trim().split('\n').slice(1);
  return lines
    .map((line) => line.split(','))
    .filter((p) => p.length >= 6 && Number.isFinite(Number(p[4])))
    .slice(-300)
    .map((p) => ({ o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5] || 1 }));
}

function blindNormalize(raw: Bar[]): Bar[] {
  const base = raw[0].o || raw[0].c;
  const vBase = raw.reduce((a, b) => a + b.v, 0) / raw.length || 1;
  return raw.map((b) => ({
    o: +((b.o / base) * 100).toFixed(4),
    h: +((b.h / base) * 100).toFixed(4),
    l: +((b.l / base) * 100).toFixed(4),
    c: +((b.c / base) * 100).toFixed(4),
    v: +(b.v / vBase).toFixed(3),
  }));
}

interface StratResult {
  retPct: number;
  maxDdPct: number;
  trades: number;
  sharpe: number;
}

const FEE_BPS = 4; // 4 bps per side friction

function runBacktest(bars: Bar[], decide: (history: Bar[], pos: number, entry: number) => -1 | 0 | 1): StratResult {
  let equity = 100;
  let peak = 100;
  let maxDd = 0;
  let pos = 0; // -1 short, 0 flat, 1 long
  let entry = 0;
  let trades = 0;
  const rets: number[] = [];

  for (let i = 22; i < bars.length - 1; i++) {
    const history = bars.slice(0, i + 1); // STRICT ZERO LOOKAHEAD
    const target = decide(history, pos, entry);
    const px = bars[i].c;
    const nextPx = bars[i + 1].c;

    if (target !== pos) {
      const turnover = Math.abs(target - pos);
      equity *= 1 - (turnover * FEE_BPS) / 10000;
      pos = target;
      entry = px;
      trades++;
    }
    const barRet = pos * ((nextPx - px) / px);
    equity *= 1 + barRet;
    rets.push(barRet);
    if (equity > peak) peak = equity;
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDd) maxDd = dd;
  }
  const mean = rets.reduce((a, b) => a + b, 0) / (rets.length || 1);
  const std = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length || 1)) || 1e-6;
  return {
    retPct: +(equity - 100).toFixed(3),
    maxDdPct: +maxDd.toFixed(3),
    trades,
    sharpe: +((mean / std) * Math.sqrt(rets.length)).toFixed(2),
  };
}

function ema(vals: number[], n: number): number {
  const k = 2 / (n + 1);
  let e = vals[0];
  for (let i = 1; i < vals.length; i++) e = vals[i] * k + e * (1 - k);
  return e;
}

function atr(bars: Bar[], n = 14): number {
  const slice = bars.slice(-n);
  let sum = 0;
  for (let i = 1; i < slice.length; i++) {
    sum += Math.max(slice[i].h - slice[i].l, Math.abs(slice[i].h - slice[i - 1].c), Math.abs(slice[i].l - slice[i - 1].c));
  }
  return sum / Math.max(1, slice.length - 1);
}

// 1. Buy & Hold baseline
const buyAndHold = (): -1 | 0 | 1 => 1;

// 2. Simple EMA(9/21) baseline
const emaCross = (h: Bar[]): -1 | 0 | 1 => {
  const cs = h.map((b) => b.c);
  return ema(cs, 9) > ema(cs, 21) ? 1 : -1;
};

// 3. hand L16 Coach: trend + volatility filter + 2.2x ATR trailing stop + flat in chop
const handL16Coach = (h: Bar[], pos: number, entry: number): -1 | 0 | 1 => {
  const cs = h.map((b) => b.c);
  const fast = ema(cs, 8);
  const slow = ema(cs, 21);
  const vol = atr(h, 14);
  const px = cs[cs.length - 1];
  const spread = (fast - slow) / (vol || 1);
  // Stop-loss guard
  if (pos === 1 && px < entry - 2.2 * vol) return 0;
  if (pos === -1 && px > entry + 2.2 * vol) return 0;
  // Require clear trend impulse (>0.45 ATR separation) so we stay FLAT in chop
  if (spread > 0.45) return 1;
  if (spread < -0.45) return -1;
  return pos === 0 ? 0 : Math.abs(spread) < 0.15 ? 0 : (pos as -1 | 1);
};

// Fetch real datasets (blinded)
const sources: Array<{ tag: string; bars: Bar[] }> = [];
for (const prod of ['BTC-USD', 'ETH-USD', 'SOL-USD']) {
  try {
    sources.push({ tag: `coinbase:${prod}:15m`, bars: await fetchCoinbase(prod, 900) });
  } catch (e) {
    console.error(`skip ${prod}:`, e);
  }
}
for (const sym of ['spy.us', 'qqq.us', 'nvda.us']) {
  try {
    sources.push({ tag: `stooq:${sym}:1d`, bars: await fetchStooq(sym) });
  } catch (e) {
    console.error(`skip ${sym}:`, e);
  }
}

const slices: Slice[] = [];
let idx = 1;
for (const src of sources) {
  // Take 2 non-overlapping 120-bar windows per source
  for (let start = 0; start + 120 <= src.bars.length && slices.length < 12; start += 140) {
    slices.push({
      id: `BLIND-${String(idx++).padStart(2, '0')}`,
      bars: blindNormalize(src.bars.slice(start, start + 120)),
    });
  }
}

const strategies = [
  { name: 'Buy & Hold', fn: buyAndHold },
  { name: 'EMA(9/21) Always-In', fn: emaCross },
  { name: 'hand L16 Coach (ATR + Chop Filter)', fn: handL16Coach },
];

const summary: Record<string, { meanRetPct: number; meanMaxDdPct: number; meanSharpe: number; winSlices: number; totalTrades: number }> = {};

for (const st of strategies) {
  const rs = slices.map((s) => runBacktest(s.bars, st.fn));
  summary[st.name] = {
    meanRetPct: +(rs.reduce((a, r) => a + r.retPct, 0) / rs.length).toFixed(3),
    meanMaxDdPct: +(rs.reduce((a, r) => a + r.maxDdPct, 0) / rs.length).toFixed(3),
    meanSharpe: +(rs.reduce((a, r) => a + r.sharpe, 0) / rs.length).toFixed(2),
    winSlices: rs.filter((r) => r.retPct > 0).length,
    totalTrades: rs.reduce((a, r) => a + r.trades, 0),
  };
}

const report = {
  generatedAt: new Date().toISOString(),
  slicesCount: slices.length,
  barsPerSlice: 120,
  feeBpsPerSide: FEE_BPS,
  sourcesUsed: sources.map((s) => `${s.tag} (${s.bars.length} bars)`),
  normalization: 'bar[0].open = 100.00; tickers/dates stripped; strict bar-by-bar zero-lookahead',
  summary,
};
const sha256 = createHash('sha256').update(JSON.stringify(report)).digest('hex');
const sealed = { ...report, receiptSha256: sha256 };
writeFileSync('blind-l16-results.json', JSON.stringify(sealed, null, 2));
console.log(JSON.stringify(sealed, null, 2));
