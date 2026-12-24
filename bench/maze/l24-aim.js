export const L24_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L24 · Aim Trainer (30 Targets · Reaction ms)</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #070b14; color: #e2e8f0; font: 13px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; height: 100vh; display: flex; flex-direction: column; }
  header { height: 46px; padding: 0 16px; display: flex; align-items: center; gap: 18px; border-bottom: 1px solid #1e293b; background: #0b1220; }
  .tag { color: #38bdf8; font-weight: 700; }
  .stat b { color: #f8fafc; }
  .bench { margin-left: auto; color: #94a3b8; font-size: 11px; }
  #arena { position: relative; flex: 1; background: radial-gradient(circle at 50% 50%, #0f172a 0%, #070b14 75%); cursor: crosshair; }
  #target { position: absolute; width: 46px; height: 46px; border-radius: 50%; border: 3px solid #38bdf8; background: radial-gradient(circle, #f43f5e 0%, #f43f5e 38%, #0f172a 39%, #0f172a 66%, #38bdf8 67%); transform: translate(-50%, -50%); cursor: pointer; box-shadow: 0 0 18px rgba(56,189,248,.55); }
  #done { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; flex-direction: column; gap: 10px; background: rgba(7,11,20,.88); }
  #done.show { display: flex; }
  #done h1 { font-size: 26px; color: #34d399; }
  button.rst { padding: 8px 16px; border-radius: 6px; border: 1px solid #38bdf8; background: #0c4a6e; color: #f8fafc; font: inherit; font-weight: 700; cursor: pointer; }
</style>
</head>
<body>
<header>
  <span class="tag">L24 · AIM TRAINER (30 TARGETS)</span>
  <span class="stat">HITS <b id="hits">0 / 30</b></span>
  <span class="stat">LAST <b id="last">—</b></span>
  <span class="stat">MEAN <b id="mean">—</b></span>
  <span class="stat">MEDIAN <b id="median">—</b></span>
  <span class="stat">MISSES <b id="misses">0</b></span>
  <span class="bench">Refs: FlashCUA Qwen4-35B 219ms · OpenAI Skydive 504ms</span>
</header>
<main id="arena">
  <button id="target" aria-label="Target 1" data-idx="1" data-x="0" data-y="0"></button>
  <div id="done">
    <h1>30 / 30 TARGETS COMPLETE</h1>
    <div id="summary"></div>
    <button class="rst" id="restart" type="button">PLAY AGAIN</button>
  </div>
</main>
<script>
const arena = document.getElementById('arena');
const target = document.getElementById('target');
const doneEl = document.getElementById('done');
const TOTAL = 30;
let hits = 0, misses = 0, spawnedAt = 0, times = [];
// Deterministic PRNG so every model/competitor faces the exact same 30 target sequence!
let seed = 20261224;
function rand() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }

function placeNext() {
  const r = arena.getBoundingClientRect();
  const pad = 70;
  const x = Math.round(pad + rand() * Math.max(100, r.width - pad * 2));
  const y = Math.round(pad + rand() * Math.max(100, r.height - pad * 2));
  target.style.left = x + 'px';
  target.style.top = y + 'px';
  target.setAttribute('aria-label', 'Target ' + (hits + 1) + ' (' + x + ',' + y + ')');
  target.setAttribute('data-idx', String(hits + 1));
  target.setAttribute('data-x', String(x));
  target.setAttribute('data-y', String(y));
  target.style.display = 'block';
  spawnedAt = performance.now();
}

function updateStats() {
  document.getElementById('hits').textContent = hits + ' / ' + TOTAL;
  document.getElementById('misses').textContent = String(misses);
  if (times.length) {
    const last = Math.round(times[times.length - 1]);
    const mean = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    const sorted = [...times].sort((a, b) => a - b);
    const med = Math.round(sorted[Math.floor(sorted.length / 2)]);
    document.getElementById('last').textContent = last + 'ms';
    document.getElementById('mean').textContent = mean + 'ms';
    document.getElementById('median').textContent = med + 'ms';
  }
}

target.addEventListener('click', (e) => {
  e.stopPropagation();
  const dt = performance.now() - spawnedAt;
  times.push(dt);
  hits++;
  updateStats();
  if (hits >= TOTAL) {
    target.style.display = 'none';
    const mean = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    const sorted = [...times].sort((a, b) => a - b);
    const med = Math.round(sorted[Math.floor(sorted.length / 2)]);
    document.getElementById('summary').textContent = 'Mean: ' + mean + 'ms · Median: ' + med + 'ms · Misses: ' + misses;
    doneEl.classList.add('show');
  } else {
    placeNext();
  }
});

arena.addEventListener('click', () => {
  if (hits < TOTAL) { misses++; updateStats(); }
});

document.getElementById('restart').addEventListener('click', () => {
  seed = 20261224; hits = 0; misses = 0; times = [];
  doneEl.classList.remove('show');
  document.getElementById('last').textContent = '—';
  document.getElementById('mean').textContent = '—';
  document.getElementById('median').textContent = '—';
  updateStats();
  placeNext();
});

placeNext();
</script>
</body>
</html>`;
