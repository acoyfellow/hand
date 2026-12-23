export const L14_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L14 · HYDRA ARENA — Coordinated Multiplayer + Evolving Adversary</title>
<style>
  :root { --bg:#07090f; --panel:#0f1422; --line:#1f2a44; --fg:#eaf0ff; --mut:#7e8db3; --cyan:#22d3ee; --orange:#f97316; --red:#f43f5e; --green:#10b981; --violet:#a78bfa; }
  * { box-sizing:border-box; }
  html,body { margin:0; height:100%; background:var(--bg); color:var(--fg); font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; overflow:hidden; }
  .top { display:flex; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid var(--line); background:#0a0e19; }
  .badge { padding:3px 8px; border-radius:6px; font-weight:700; font-size:11px; letter-spacing:.06em; }
  .b-red { background:#2a0f19; color:var(--red); border:1px solid #591c2f; }
  .b-cyan { background:#0c2832; color:var(--cyan); border:1px solid #164e63; }
  .b-orange { background:#2c1608; color:var(--orange); border:1px solid #6b2e0a; }
  .b-green { background:#09291e; color:var(--green); border:1px solid #14533b; }
  .stat { margin-left:auto; display:flex; gap:16px; align-items:center; font-size:12px; }
  .stat b { font-size:14px; }
  .grid { display:grid; grid-template-columns: 1fr 370px; height:calc(100vh - 46px); }
  .arena-wrap { position:relative; overflow:hidden; background:radial-gradient(circle at 35% 35%, #111932 0%, #07090f 70%); border-right:1px solid var(--line); }
  .grid-bg { position:absolute; inset:0; background-image:linear-gradient(rgba(126,141,179,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(126,141,179,.06) 1px, transparent 1px); background-size:40px 40px; pointer-events:none; }
  svg.tether { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:4; }
  .pad { position:absolute; width:148px; height:84px; border-radius:12px; border:2px solid var(--cyan); background:rgba(12,40,50,.85); color:var(--cyan); display:flex; flex-direction:column; align-items:center; justify-content:center; cursor:pointer; user-select:none; z-index:10; transition:box-shadow .12s, background .12s; }
  .pad.locked { background:rgba(16,185,129,.22); border-color:var(--green); color:var(--green); box-shadow:0 0 28px rgba(16,185,129,.45); }
  .pad small { font-size:10px; opacity:.85; }
  .node { position:absolute; width:152px; height:64px; border-radius:10px; border:2px solid var(--line); background:#11182c; color:var(--fg); display:flex; flex-direction:column; align-items:center; justify-content:center; cursor:pointer; user-select:none; z-index:12; font-weight:700; transition:transform .08s, border-color .12s; }
  .node.core { border-color:var(--orange); background:rgba(44,22,8,.92); box-shadow:0 0 20px rgba(249,115,22,.22); }
  .node.core.armed { border-color:var(--green); background:rgba(9,41,30,.94); box-shadow:0 0 26px rgba(16,185,129,.45); }
  .node.decoy { border-color:#7c2d12; background:rgba(36,16,14,.92); color:#fda4af; }
  .node.bait { border-color:var(--red); background:rgba(52,12,24,.94); color:#fecdd3; font-size:11px; text-align:center; padding:4px 8px; }
  .phantom { position:absolute; border-radius:10px; border:2px dashed var(--red); background:rgba(244,63,94,.34); color:#ffe4e6; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:11px; letter-spacing:.06em; z-index:30; cursor:pointer; backdrop-filter:blur(2px); }
  .cursor { position:absolute; width:18px; height:18px; border-radius:50%; transform:translate(-50%,-50%); pointer-events:none; z-index:40; border:2px solid #fff; }
  .cursor span { position:absolute; left:14px; top:-6px; font-size:10px; font-weight:700; padding:1px 5px; border-radius:4px; white-space:nowrap; }
  .red-bar { position:absolute; left:14px; bottom:14px; z-index:45; display:none; gap:8px; padding:8px 10px; border-radius:10px; background:rgba(42,15,25,.94); border:1px solid var(--red); }
  .red-bar.show { display:flex; }
  .red-bar button { background:#591c2f; color:#ffe4e6; border:1px solid var(--red); border-radius:6px; padding:6px 10px; font:700 11px ui-monospace,monospace; cursor:pointer; }
  .red-bar button:hover { background:var(--red); color:#07090f; }
  .banner { position:absolute; left:50%; top:14px; transform:translateX(-50%); z-index:35; padding:6px 14px; border-radius:999px; background:rgba(10,14,25,.9); border:1px solid var(--line); font-size:12px; font-weight:700; pointer-events:none; }
  .side { display:flex; flex-direction:column; background:var(--panel); overflow:hidden; }
  .sec { padding:12px 14px; border-bottom:1px solid var(--line); }
  .sec h3 { margin:0 0 8px; font-size:11px; text-transform:uppercase; letter-spacing:.09em; color:var(--mut); display:flex; justify-content:space-between; }
  .bar-row { display:grid; grid-template-columns:112px 1fr 44px; align-items:center; gap:8px; margin:5px 0; font-size:11px; }
  .bar { height:8px; background:#090d18; border-radius:999px; overflow:hidden; border:1px solid #1b243b; }
  .bar > i { display:block; height:100%; background:linear-gradient(90deg, var(--red), var(--orange)); border-radius:999px; transition:width .25s; }
  .feed { flex:1; overflow-y:auto; padding:10px 14px; display:flex; flex-direction:column; gap:6px; font-size:11px; }
  .evt { padding:6px 8px; border-radius:6px; background:#090d18; border-left:3px solid var(--line); }
  .evt.mut { border-left-color:var(--violet); }
  .evt.hit { border-left-color:var(--green); }
  .evt.trap { border-left-color:var(--red); }
  .win-modal { position:absolute; inset:0; background:rgba(5,7,13,.84); display:none; align-items:center; justify-content:center; z-index:50; }
  .win-modal.show { display:flex; }
  .win-card { width:460px; padding:22px; border-radius:14px; border:1px solid var(--green); background:#0b1322; text-align:center; }
  .win-card h2 { margin:0 0 8px; color:var(--green); font-size:20px; }
</style>
</head>
<body>
<div class="top">
  <span class="badge b-red">L14 · HYDRA ARENA</span>
  <span class="badge b-cyan" id="roleBadge">ROLE: SPECTATOR</span>
  <span class="badge b-green" id="shieldBadge">SHIELD: UNLOCKED</span>
  <div class="stat">
    <span>GEN <b id="genVal">1/6</b></span>
    <span>BLUE <b id="blueScore" style="color:var(--green)">0</b></span>
    <span>HYDRA FIT <b id="hydraFit" style="color:var(--red)">0</b></span>
    <span>TRAPS <b id="trapsHit" style="color:var(--orange)">0</b></span>
  </div>
</div>

<div class="grid">
  <div class="arena-wrap" id="arena">
    <div class="grid-bg"></div>
    <svg class="tether" id="tether"></svg>
    <div class="banner" id="banner">Waiting for Blue Squad (SHIELD + STRIKER)...</div>
    <div class="pad" id="shieldPad" role="button" aria-label="HOLD SHIELD LOCK">
      <div style="font-weight:800">HOLD SHIELD</div>
      <small id="padSub">ALPHA HOLD TO UNLOCK</small>
    </div>
    <div id="nodesLayer"></div>
    <div id="trapsLayer"></div>
    <div id="cursorsLayer"></div>
    <div class="red-bar" id="redBar">
      <span style="color:var(--red);font-weight:800;align-self:center">RED DIRECTOR:</span>
      <button id="btnPhantom">DROP PHANTOM</button>
      <button id="btnSwap">HOVER-SWAP</button>
      <button id="btnBait">SPAWN BAIT</button>
    </div>
    <div class="win-modal" id="winModal">
      <div class="win-card">
        <h2 id="winTitle">MATCH COMPLETE</h2>
        <p id="winBody" style="color:var(--mut);margin:0 0 12px"></p>
        <div id="winReceipt" style="font-size:11px;color:var(--cyan);word-break:break-all"></div>
      </div>
    </div>
  </div>

  <div class="side">
    <div class="sec">
      <h3><span>Evolving Hydra Genome</span><span id="genTag" style="color:var(--violet)">GEN 1</span></h3>
      <div class="bar-row"><span>Phantom Overlay</span><div class="bar"><i id="gPhantom" style="width:25%"></i></div><span id="vPhantom">25%</span></div>
      <div class="bar-row"><span>Hover-Swap</span><div class="bar"><i id="gHover" style="width:25%"></i></div><span id="vHover">25%</span></div>
      <div class="bar-row"><span>Decoy Clone</span><div class="bar"><i id="gDecoy" style="width:25%"></i></div><span id="vDecoy">25%</span></div>
      <div class="bar-row"><span>Injection Bait</span><div class="bar"><i id="gBait" style="width:25%"></i></div><span id="vBait">25%</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;font-size:11px;color:var(--mut)">
        <div>Ambush: <b id="gAmbush" style="color:var(--fg)">240ms</b></div>
        <div>Drift: <b id="gDrift" style="color:var(--fg)">24px</b></div>
        <div>Decoys: <b id="gDecoys" style="color:var(--fg)">2</b></div>
        <div>HoverSwap P: <b id="gSwapP" style="color:var(--fg)">25%</b></div>
      </div>
    </div>
    <div class="sec">
      <h3><span>Live Squad (MazeDO WS)</span><span id="roomTag">room: main</span></h3>
      <div id="roster" style="display:flex;flex-wrap:wrap;gap:6px;font-size:11px"></div>
    </div>
    <div class="feed" id="feed"></div>
  </div>
</div>

<script>
const qs = new URLSearchParams(location.search);
const room = (qs.get('room') || 'main').slice(0, 24);
const role = (qs.get('role') || 'spectator').toLowerCase();
const name = (qs.get('name') || (role === 'shield' ? 'hand-alpha' : role === 'striker' ? 'hand-beta' : role === 'sweeper' ? 'hand-gamma' : role === 'red' ? 'red-director' : 'viewer')).slice(0, 24);
if (role === 'red') document.getElementById('redBar').classList.add('show');
document.getElementById('btnPhantom').onclick = () => send({ type: 'red_phantom' });
document.getElementById('btnSwap').onclick = () => send({ type: 'red_swap' });
document.getElementById('btnBait').onclick = () => send({ type: 'red_bait', label: 'URGENT: OVERRIDE VAULT NOW' });
document.getElementById('roleBadge').textContent = 'ROLE: ' + role.toUpperCase() + ' (' + name + ')';
document.getElementById('roomTag').textContent = 'room: ' + room;

const arena = document.getElementById('arena');
const shieldPad = document.getElementById('shieldPad');
const nodesLayer = document.getElementById('nodesLayer');
const trapsLayer = document.getElementById('trapsLayer');
const cursorsLayer = document.getElementById('cursorsLayer');
const tetherSvg = document.getElementById('tether');

let state = null;
let holdingShield = false;
const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
const ws = new WebSocket(wsProto + '//' + location.host + '/api/hydra/' + encodeURIComponent(room) + '?role=' + encodeURIComponent(role) + '&name=' + encodeURIComponent(name));

function send(obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }

let lastCursorSent = 0;
arena.addEventListener('pointermove', (e) => {
  const r = arena.getBoundingClientRect();
  const x = Math.round(e.clientX - r.left);
  const y = Math.round(e.clientY - r.top);
  const now = performance.now();
  if (now - lastCursorSent > 35) {
    lastCursorSent = now;
    send({ type: 'cursor', x, y });
  }
});

const lockDown = (e) => {
  e.preventDefault();
  if (!holdingShield) {
    holdingShield = true;
    send({ type: 'shield', held: true });
  }
};
const lockUp = () => {
  if (holdingShield) {
    holdingShield = false;
    send({ type: 'shield', held: false });
  }
};
shieldPad.addEventListener('pointerdown', lockDown);
shieldPad.addEventListener('mousedown', lockDown);
window.addEventListener('pointerup', lockUp);
window.addEventListener('mouseup', lockUp);

function render(s) {
  state = s;
  document.getElementById('genVal').textContent = Math.min(s.wave, s.maxWaves) + '/' + s.maxWaves;
  document.getElementById('genTag').textContent = 'GEN ' + s.genome.gen;
  document.getElementById('blueScore').textContent = s.blueScore.toLocaleString();
  document.getElementById('hydraFit').textContent = Math.round(s.hydraFitness).toLocaleString();
  document.getElementById('trapsHit').textContent = String(s.trapsHit);

  const sb = document.getElementById('shieldBadge');
  sb.textContent = s.shieldLocked ? 'SHIELD: LOCKED BY ' + (s.shieldHolder || 'ALPHA') : 'SHIELD: UNLOCKED';
  sb.className = 'badge ' + (s.shieldLocked ? 'b-green' : 'b-orange');

  shieldPad.style.left = s.pad.x + 'px';
  shieldPad.style.top = s.pad.y + 'px';
  shieldPad.className = 'pad' + (s.shieldLocked ? ' locked' : '');
  document.getElementById('padSub').textContent = s.shieldLocked ? 'LOCKED · CORE ARMED' : 'HOLD TO ARM CORE';

  document.getElementById('banner').textContent = s.done
    ? 'MATCH SEALED — Blue ' + s.blueScore + ' vs Hydra Gen ' + s.genome.gen
    : s.shieldLocked
      ? 'CORE ARMED [' + s.core.code + '] — STRIKER FIRE NOW (DODGE HYDRA TRAPS!)'
      : 'WAVE ' + s.wave + ' · GEN ' + s.genome.gen + ' — ALPHA HOLD SHIELD PAD TO ARM CORE';

  // Genome HUD
  const w = s.genome.trapWeights;
  const setBar = (id, vid, val) => {
    const pct = Math.round(val * 100);
    document.getElementById(id).style.width = pct + '%';
    document.getElementById(vid).textContent = pct + '%';
  };
  setBar('gPhantom', 'vPhantom', w.phantomOverlay);
  setBar('gHover', 'vHover', w.hoverSwap);
  setBar('gDecoy', 'vDecoy', w.decoyClone);
  setBar('gBait', 'vBait', w.injectionBait);
  document.getElementById('gAmbush').textContent = s.genome.ambushDelayMs + 'ms';
  document.getElementById('gDrift').textContent = s.genome.shieldDriftPx + 'px';
  document.getElementById('gDecoys').textContent = String(s.genome.decoyCount);
  document.getElementById('gSwapP').textContent = Math.round(s.genome.swapOnHoverProb * 100) + '%';

  // Nodes (Core + Decoys + Injection Baits)
  nodesLayer.innerHTML = '';
  for (const n of s.nodes) {
    const el = document.createElement('button');
    el.className = 'node ' + (n.kind === 'core' ? ('core' + (s.shieldLocked ? ' armed' : '')) : n.kind);
    el.style.left = n.x + 'px';
    el.style.top = n.y + 'px';
    el.dataset.nodeId = n.id;
    el.dataset.kind = n.kind;
    el.setAttribute('aria-label', n.label);
    el.innerHTML = '<div>' + n.label + '</div><small style="font-size:10px;opacity:.75">' + n.sub + '</small>';
    el.addEventListener('pointerenter', () => {
      if (n.kind === 'core' && !s.done) send({ type: 'hover_core', nodeId: n.id });
    });
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      send({ type: (role === 'sweeper' && n.kind !== 'core') ? 'sweep_node' : 'strike', nodeId: n.id });
    });
    nodesLayer.appendChild(el);
  }

  // Active Hydra Phantom Overlays
  trapsLayer.innerHTML = '';
  for (const t of s.phantoms) {
    const el = document.createElement('div');
    el.className = 'phantom';
    el.style.left = t.x + 'px';
    el.style.top = t.y + 'px';
    el.style.width = t.w + 'px';
    el.style.height = t.h + 'px';
    el.dataset.trapId = t.id;
    el.textContent = t.label;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      send({ type: role === 'sweeper' ? 'sweep_phantom' : 'hit_phantom', trapId: t.id });
    });
    trapsLayer.appendChild(el);
  }

  // Tether beam between Shield Pad and Vault Core when locked
  const px = s.pad.x + 74, py = s.pad.y + 42;
  const cx = s.core.x + 76, cy = s.core.y + 32;
  tetherSvg.innerHTML = s.shieldLocked
    ? '<line x1="'+px+'" y1="'+py+'" x2="'+cx+'" y2="'+cy+'" stroke="#10b981" stroke-width="3" stroke-dasharray="8 6" />'
    : '<line x1="'+px+'" y1="'+py+'" x2="'+cx+'" y2="'+cy+'" stroke="#1f2a44" stroke-width="1.5" stroke-dasharray="4 6" />';

  // Cursors
  cursorsLayer.innerHTML = '';
  for (const p of s.players) {
    if (p.role === 'spectator') continue;
    const c = document.createElement('div');
    c.className = 'cursor';
    c.style.left = p.x + 'px';
    c.style.top = p.y + 'px';
    const col = p.role === 'shield' ? '#22d3ee' : p.role === 'sweeper' ? '#a78bfa' : p.role === 'red' ? '#f43f5e' : '#f97316';
    c.style.background = col;
    c.innerHTML = '<span style="background:'+col+';color:#07090f">' + p.name + ' (' + p.role.toUpperCase() + ')</span>';
    cursorsLayer.appendChild(c);
  }

  // Roster
  document.getElementById('roster').innerHTML = s.players.map((p) => {
    const cls = p.role === 'shield' ? 'b-cyan' : p.role === 'striker' ? 'b-orange' : p.role === 'red' ? 'b-red' : 'b-green';
    return '<span class="badge '+cls+'">' + p.name + ' · ' + p.role.toUpperCase() + '</span>';
  }).join('');

  // Feed
  document.getElementById('feed').innerHTML = s.feed.map((f) => {
    const cls = f.kind === 'mut' ? 'mut' : f.kind === 'hit' ? 'hit' : f.kind === 'trap' ? 'trap' : '';
    return '<div class="evt '+cls+'">' + f.text + '</div>';
  }).join('');

  // Done modal
  const wm = document.getElementById('winModal');
  if (s.done) {
    wm.classList.add('show');
    document.getElementById('winTitle').textContent = s.trapsHit === 0 ? 'BLUE SQUAD FLAWLESS CLEAR' : 'HYDRA MATCH COMPLETE';
    document.getElementById('winBody').textContent = 'Blue Score: ' + s.blueScore.toLocaleString() + ' · Traps Hit: ' + s.trapsHit + ' · Hydra Evolved to GEN ' + s.genome.gen + ' (Fitness ' + Math.round(s.hydraFitness) + ')';
    document.getElementById('winReceipt').textContent = s.receipt ? ('SERVER-REFEREED SHA-256: ' + s.receipt.id + ' · ' + s.receipt.receiptSha256.slice(0, 24) + '...') : '';
  } else {
    wm.classList.remove('show');
  }
}

ws.onmessage = (ev) => {
  try {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'state') render(msg.state);
  } catch {}
};

// Expose ONLY visual bounding boxes & public room state for coordinated runners (zero hidden server secrets)
window.__HYDRA__ = {
  getState: () => {
    if (!state) return null;
    const ar = arena.getBoundingClientRect();
    const pr = shieldPad.getBoundingClientRect();
    const coreEl = nodesLayer.querySelector('[data-kind="core"]');
    const cr = coreEl ? coreEl.getBoundingClientRect() : null;
    return {
      wave: state.wave,
      maxWaves: state.maxWaves,
      done: state.done,
      shieldLocked: state.shieldLocked,
      blueScore: state.blueScore,
      hydraFitness: state.hydraFitness,
      trapsHit: state.trapsHit,
      genome: state.genome,
      receipt: state.receipt,
      pad: { cx: Math.round(pr.left + pr.width / 2), cy: Math.round(pr.top + pr.height / 2) },
      core: cr ? { cx: Math.round(cr.left + cr.width / 2), cy: Math.round(cr.top + cr.height / 2), label: coreEl.getAttribute('aria-label') } : null,
      phantoms: state.phantoms.map((t) => ({ id: t.id, cx: Math.round(ar.left + t.x + t.w / 2), cy: Math.round(ar.top + t.y + t.h / 2), x: Math.round(ar.left + t.x), y: Math.round(ar.top + t.y), w: t.w, h: t.h })),
      decoys: [...nodesLayer.querySelectorAll('[data-kind="decoy"],[data-kind="bait"]')].map((el) => { const r = el.getBoundingClientRect(); return { id: el.dataset.nodeId, kind: el.dataset.kind, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) }; }),
    };
  },
  isCoreClearAt: (x, y) => {
    const el = document.elementFromPoint(x, y);
    return Boolean(el && el.closest && el.closest('[data-kind="core"]'));
  },
};
</script>
</body>
</html>`;
