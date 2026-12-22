export const L04_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L04 // SWITCHBOARD — Modular Patchbay Cables & Rotary Dials</title>
<style>
  * { box-sizing: border-box; user-select: none; }
  html, body { margin: 0; padding: 0; min-height: 100%; background: #05070e; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: #0a101f; border-bottom: 1px solid #1e293b; gap: 10px; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pill { background: #0f172a; border: 1px solid #24324a; border-radius: 7px; padding: 5px 10px; }
  .pill b { color: #38bdf8; } .pill.good b { color: #34d399; } .pill.warn b { color: #fbbf24; }
  button, a.btn { font-family: inherit; font-size: 11px; font-weight: 700; padding: 8px 14px; border-radius: 7px; border: 1px solid #334155; background: #101b30; color: #f8fafc; cursor: pointer; text-decoration: none; }
  button.pri { background: #10b981; color: #03140e; border-color: #6ee7b7; }
  .rack { max-width: 960px; margin: 22px auto; padding: 18px; background: #090f1c; border: 1px solid #1e293b; border-radius: 14px; position: relative; }
  svg.cables { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 20px; margin: 18px 0; position: relative; z-index: 2; }
  .col { display: flex; flex-direction: column; gap: 16px; width: 220px; }
  .jack { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-radius: 10px; background: #0d1628; border: 1px solid #24324a; cursor: grab; }
  .jack.connected { border-color: #34d399; background: #06281e; }
  .socket { width: 22px; height: 22px; border-radius: 50%; border: 3px solid #38bdf8; background: #030712; }
  .dials { display: flex; gap: 26px; justify-content: center; flex: 1; }
  .dial-box { display: flex; flex-direction: column; align-items: center; gap: 8px; background: #060b14; border: 1px solid #1e293b; border-radius: 10px; padding: 14px 16px; width: 140px; }
  .dial { width: 76px; height: 76px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #1e293b, #090f1d); border: 2px solid #38bdf8; position: relative; cursor: ns-resize; }
  .dial.locked { border-color: #34d399; box-shadow: 0 0 14px rgba(52,211,153,0.35); }
  .needle { position: absolute; left: 50%; top: 8px; width: 3px; height: 26px; background: #fbbf24; border-radius: 2px; transform-origin: 50% 30px; }
</style>
</head>
<body>
<div class="top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill">L04 // <b>SWITCHBOARD</b></div>
    <div class="pill">PATCH <b id="kWave">1</b></div>
    <div class="pill good">LOCKED <b id="kDone">0 / 6</b></div>
    <div class="pill warn">SCORE <b id="kScore">0</b></div>
  </div>
  <div class="group">
    <button class="pri" id="btnLock">LOCK PATCH</button>
    <button id="btnReset">NEW RUN</button>
  </div>
</div>

<div class="rack" id="rack">
  <svg class="cables" id="svg"></svg>
  <div style="color:#94a3b8;margin-bottom:8px">Drag patch cables from each <strong>OUTPUT</strong> jack to its matching <strong>INPUT</strong> jack, drag the 3 rotary dials vertically to their target values (±6%), then click <strong>LOCK PATCH</strong>.</div>
  <div class="row">
    <div class="col" id="outs"></div>
    <div class="dials" id="dials"></div>
    <div class="col" id="ins"></div>
  </div>
</div>

<script>
(() => {
  const OUTS = ['OSC-A', 'LFO-1', 'ENV-1'];
  const INS  = ['FILTER', 'RESO', 'AMP'];
  const S = { wave: 1, score: 0, routes: {}, cables: {}, dials: [], dragFrom: null, dragPos: null };
  const rack = document.getElementById('rack');
  const svg = document.getElementById('svg');

  function spawnWave(w) {
    S.wave = w;
    S.cables = {};
    const perm = w % 2 === 1 ? [0, 1, 2] : [2, 0, 1];
    S.routes = { 'OSC-A': INS[perm[0]], 'LFO-1': INS[perm[1]], 'ENV-1': INS[perm[2]] };
    S.dials = [
      { id: 'FREQ',  val: 20, target: 40 + ((w * 19) % 45) },
      { id: 'RESO',  val: 80, target: 25 + ((w * 29) % 55) },
      { id: 'DRIVE', val: 15, target: 50 + ((w * 17) % 40) },
    ];
    build();
    render();
  }

  function build() {
    const outs = document.getElementById('outs');
    const ins = document.getElementById('ins');
    const dials = document.getElementById('dials');
    outs.innerHTML = OUTS.map((o) => '<div class="jack" data-out="' + o + '"><span>' + o + ' → <strong style="color:#fbbf24">' + S.routes[o] + '</strong></span><span class="socket"></span></div>').join('');
    ins.innerHTML = INS.map((i) => '<div class="jack" data-in="' + i + '"><span class="socket"></span><span>' + i + '</span></div>').join('');
    dials.innerHTML = S.dials.map((d, idx) =>
      '<div class="dial-box"><div style="font-weight:700;color:#38bdf8">' + d.id + '</div>' +
      '<div class="dial" data-dial="' + idx + '"><div class="needle" id="ndl-' + idx + '"></div></div>' +
      '<div id="dv-' + idx + '">0% / ' + d.target + '%</div></div>'
    ).join('');

    outs.querySelectorAll('[data-out]').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        S.dragFrom = el.dataset.out;
        S.dragPos = { x: e.clientX, y: e.clientY };
        render();
      });
    });

    dials.querySelectorAll('[data-dial]').forEach((el) => {
      const idx = Number(el.dataset.dial);
      let dragging = false, startY = 0, startVal = 0;
      el.addEventListener('pointerdown', (e) => { dragging = true; startY = e.clientY; startVal = S.dials[idx].val; e.preventDefault(); });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dy = startY - e.clientY;
        S.dials[idx].val = Math.max(0, Math.min(100, Math.round(startVal + dy * 0.65)));
        render();
      });
      window.addEventListener('pointerup', () => { dragging = false; });
    });
  }

  window.addEventListener('pointermove', (e) => { if (S.dragFrom) { S.dragPos = { x: e.clientX, y: e.clientY }; drawCables(); } });
  window.addEventListener('pointerup', (e) => {
    if (!S.dragFrom) return;
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.dataset && el.dataset.in);
    if (hit) S.cables[S.dragFrom] = hit.dataset.in;
    S.dragFrom = null; S.dragPos = null;
    render();
  });

  function centerOf(sel) {
    const el = rack.querySelector(sel);
    if (!el) return { x: 0, y: 0, vx: 0, vy: 0 };
    const r = el.getBoundingClientRect(), rr = rack.getBoundingClientRect();
    return { x: r.left - rr.left + r.width / 2, y: r.top - rr.top + r.height / 2, vx: Math.round(r.left + r.width / 2), vy: Math.round(r.top + r.height / 2) };
  }

  function drawCables() {
    const rr = rack.getBoundingClientRect();
    let paths = '';
    for (const [out, inp] of Object.entries(S.cables)) {
      const a = centerOf('[data-out="' + out + '"] .socket');
      const b = centerOf('[data-in="' + inp + '"] .socket');
      const ok = S.routes[out] === inp;
      const mx = (a.x + b.x) / 2, my = Math.max(a.y, b.y) + 46;
      paths += '<path d="M' + a.x + ',' + a.y + ' Q' + mx + ',' + my + ' ' + b.x + ',' + b.y + '" fill="none" stroke="' + (ok ? '#34d399' : '#fb7185') + '" stroke-width="4" stroke-linecap="round"/>';
    }
    if (S.dragFrom && S.dragPos) {
      const a = centerOf('[data-out="' + S.dragFrom + '"] .socket');
      const bx = S.dragPos.x - rr.left, by = S.dragPos.y - rr.top;
      paths += '<path d="M' + a.x + ',' + a.y + ' Q' + ((a.x + bx) / 2) + ',' + (Math.max(a.y, by) + 40) + ' ' + bx + ',' + by + '" fill="none" stroke="#fbbf24" stroke-width="3" stroke-dasharray="6 4"/>';
    }
    svg.innerHTML = paths;
  }

  function render() {
    let locked = 0;
    OUTS.forEach((o) => {
      const ok = S.cables[o] === S.routes[o];
      if (ok) locked++;
      rack.querySelector('[data-out="' + o + '"]')?.classList.toggle('connected', ok);
    });
    S.dials.forEach((d, idx) => {
      const ok = Math.abs(d.val - d.target) <= 6;
      if (ok) locked++;
      const deg = -135 + (d.val / 100) * 270;
      const ndl = document.getElementById('ndl-' + idx);
      if (ndl) ndl.style.transform = 'translateX(-50%) rotate(' + deg + 'deg)';
      const dv = document.getElementById('dv-' + idx);
      if (dv) dv.textContent = d.val + '% / ' + d.target + '%';
      rack.querySelector('[data-dial="' + idx + '"]')?.classList.toggle('locked', ok);
    });
    document.getElementById('kWave').textContent = String(S.wave);
    document.getElementById('kDone').textContent = locked + ' / 6';
    document.getElementById('kScore').textContent = String(S.score);
    drawCables();
  }

  document.getElementById('btnLock').addEventListener('click', () => {
    const cablesOk = OUTS.every((o) => S.cables[o] === S.routes[o]);
    const dialsOk = S.dials.every((d) => Math.abs(d.val - d.target) <= 6);
    if (cablesOk && dialsOk) { S.score += 2500 + S.wave * 500; spawnWave(S.wave + 1); }
    else { S.score = Math.max(0, S.score - 200); render(); }
  });
  function reset() { S.score = 0; spawnWave(1); }
  document.getElementById('btnReset').addEventListener('click', reset);

  window.__SWITCH__ = {
    reset,
    getState: () => ({
      wave: S.wave, score: S.score, routes: S.routes, cables: S.cables,
      outs: Object.fromEntries(OUTS.map((o) => [o, centerOf('[data-out="' + o + '"] .socket')])),
      ins:  Object.fromEntries(INS.map((i) => [i, centerOf('[data-in="' + i + '"] .socket')])),
      dials: S.dials.map((d, idx) => ({ ...d, ...centerOf('[data-dial="' + idx + '"]') })),
    }),
  };
  reset();
})();
</script>
</body>
</html>`;
