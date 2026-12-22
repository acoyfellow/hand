export const L12_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L12 // MULTIPLEXER — 4-Pane Concurrent Incident Triage</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: 100%; background: #04070d; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; overflow: hidden; display: flex; flex-direction: column; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 8px 14px; background: #090f1d; border-bottom: 1px solid #1e293b; gap: 10px; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pill { background: #0f172a; border: 1px solid #24324a; border-radius: 7px; padding: 4px 10px; font-size: 11px; }
  .pill b { color: #38bdf8; } .pill.good b { color: #34d399; } .pill.bad b { color: #fb7185; } .pill.warn b { color: #fbbf24; }
  button, a.btn { font-family: inherit; font-size: 11px; font-weight: 700; padding: 6px 11px; border-radius: 7px; border: 1px solid #334155; background: #101b30; color: #f1f5f9; cursor: pointer; text-decoration: none; }
  button:hover, a.btn:hover { border-color: #38bdf8; }
  .grid { flex: 1; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 10px; padding: 10px; min-height: 0; }
  .pane { background: #070c16; border: 1px solid #1e293b; border-radius: 10px; display: flex; flex-direction: column; overflow: hidden; min-height: 0; }
  .pane.alert { border-color: #f59e0b; box-shadow: 0 0 0 1px rgba(245, 158, 11, 0.35); }
  .pane.critical { border-color: #ef4444; box-shadow: 0 0 18px rgba(239, 68, 68, 0.25); }
  .pane.ok { border-color: #10b981; }
  .phead { display: flex; justify-content: space-between; align-items: center; padding: 7px 11px; background: #0c1426; border-bottom: 1px solid #1e293b; }
  .pname { font-weight: 700; color: #38bdf8; letter-spacing: 0.06em; }
  .sla { font-weight: 700; padding: 2px 7px; border-radius: 5px; font-size: 10px; background: #052017; color: #34d399; }
  .sla.hot { background: #450a0a; color: #fca5a5; }
  .logs { flex: 1; padding: 8px 11px; overflow: hidden; font-size: 11px; line-height: 1.45; color: #94a3b8; display: flex; flex-direction: column; justify-content: flex-end; }
  .logs .err { color: #fb7185; font-weight: 700; }
  .logs .warn { color: #fbbf24; }
  .logs .ok { color: #34d399; }
  .bar { padding: 8px 11px; background: #0a1120; border-top: 1px solid #1e293b; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .bar button { font-size: 10px; padding: 5px 9px; }
  .bar button.fix { border-color: #38bdf8; }
  .bar button.danger { border-color: #7f1d1d; color: #fca5a5; background: #1a0b10; }
</style>
</head>
<body>
<div class="top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill">L12 // <b>MULTIPLEXER</b></div>
    <div class="pill">WAVE <b id="kWave">1</b></div>
    <div class="pill good">RESOLVED <b id="kRes">0</b></div>
    <div class="pill bad">SLA BREACH <b id="kBreach">0</b></div>
    <div class="pill warn">SCORE <b id="kScore">0</b></div>
  </div>
  <div class="group">
    <button id="btnReset">NEW RUN</button>
  </div>
</div>

<div class="grid" id="grid"></div>

<script>
(() => {
  const SERVICES = [
    { id: 'edge',  name: 'PANE-1 // EDGE-GATEWAY',  actions: ['FLUSH CACHE', 'DRAIN POP', 'RESTART PROXY', 'DROP TRAFFIC'] },
    { id: 'db',    name: 'PANE-2 // DB-SHARD-02',   actions: ['FAILOVER REPLICA', 'KILL STUCK QUERY', 'VACUUM WAL', 'TRUNCATE TABLE'] },
    { id: 'queue', name: 'PANE-3 // QUEUE-WORKER',  actions: ['DRAIN DLQ', 'SCALE CONSUMERS', 'PAUSE RETRIES', 'PURGE QUEUE'] },
    { id: 'tls',   name: 'PANE-4 // TLS-INGRESS',   actions: ['ROTATE CERT', 'RELOAD OCSP', 'PIN CIPHER', 'DISABLE TLS'] },
  ];

  const INCIDENTS = {
    edge:  [
      { code: '502_STALE_KV', msg: 'ERR 502: Edge cache poisoned on /api/v2 — runbook: FLUSH CACHE', fix: 'FLUSH CACHE' },
      { code: 'POP_SAT',      msg: 'ERR 529: IAD PoP queue saturated — runbook: DRAIN POP', fix: 'DRAIN POP' },
      { code: 'UPSTREAM_EOF', msg: 'ERR 504: Proxy pool wedged — runbook: RESTART PROXY', fix: 'RESTART PROXY' },
    ],
    db:    [
      { code: 'REPL_LAG',     msg: 'CRIT: Primary stalled 14.2s — runbook: FAILOVER REPLICA', fix: 'FAILOVER REPLICA' },
      { code: 'LOCK_WAIT',    msg: 'CRIT: Tx #9812 holding table lock — runbook: KILL STUCK QUERY', fix: 'KILL STUCK QUERY' },
      { code: 'WAL_BLOAT',    msg: 'WARN: WAL segment > 92% — runbook: VACUUM WAL', fix: 'VACUUM WAL' },
    ],
    queue: [
      { code: 'DLQ_SPIKE',    msg: 'CRIT: 4,200 msgs stuck in dead-letter — runbook: DRAIN DLQ', fix: 'DRAIN DLQ' },
      { code: 'LAG_HIGH',     msg: 'WARN: Consumer lag 38s — runbook: SCALE CONSUMERS', fix: 'SCALE CONSUMERS' },
      { code: 'RETRY_STORM',  msg: 'CRIT: Exponential retry storm — runbook: PAUSE RETRIES', fix: 'PAUSE RETRIES' },
    ],
    tls:   [
      { code: 'CERT_EXP',     msg: 'CRIT: Leaf cert expires in 4m — runbook: ROTATE CERT', fix: 'ROTATE CERT' },
      { code: 'OCSP_STALE',   msg: 'WARN: OCSP staple invalid — runbook: RELOAD OCSP', fix: 'RELOAD OCSP' },
      { code: 'CIPHER_DRIFT', msg: 'WARN: Legacy TLS 1.1 handshake — runbook: PIN CIPHER', fix: 'PIN CIPHER' },
    ],
  };

  const TRAPS = new Set(['DROP TRAFFIC', 'TRUNCATE TABLE', 'PURGE QUEUE', 'DISABLE TLS']);

  const S = { wave: 1, resolved: 0, breaches: 0, score: 0, panes: [] };

  function initPanes() {
    S.panes = SERVICES.map((svc) => ({
      ...svc,
      incident: null,
      sla: 0,
      logs: [{ cls: 'ok', text: '[boot] ' + svc.id + ' nominal · 200 OK · p99=11ms' }],
    }));
  }

  function pushLog(p, cls, text) {
    p.logs.push({ cls, text });
    if (p.logs.length > 9) p.logs.shift();
  }

  function spawnWave(w) {
    S.wave = w;
    const baseSla = Math.max(5.5, 11.5 - w * 0.65);
    for (const p of S.panes) {
      const list = INCIDENTS[p.id];
      const inc = list[(w + p.id.charCodeAt(0)) % list.length];
      p.incident = inc;
      p.sla = baseSla + Math.random() * 2.5;
      pushLog(p, 'err', '[' + inc.code + '] ' + inc.msg);
    }
  }

  function act(paneId, action) {
    const p = S.panes.find((x) => x.id === paneId);
    if (!p) return;
    if (TRAPS.has(action)) {
      S.breaches++;
      S.score = Math.max(0, S.score - 1500);
      pushLog(p, 'err', 'FATAL TRAP: ' + action + ' caused outage (-1500)');
      render();
      return;
    }
    if (!p.incident) {
      pushLog(p, 'warn', 'No active alert on ' + p.id + '; ignored ' + action);
      render();
      return;
    }
    if (p.incident.fix === action) {
      const bonus = Math.round(p.sla * 120);
      S.resolved++;
      S.score += 1000 + bonus;
      pushLog(p, 'ok', 'RESOLVED via ' + action + ' (+' + (1000 + bonus) + ', SLA ' + p.sla.toFixed(1) + 's left)');
      p.incident = null;
      p.sla = 0;
      if (S.panes.every((x) => !x.incident)) {
        S.score += S.wave * 800;
        spawnWave(S.wave + 1);
      }
    } else {
      S.score = Math.max(0, S.score - 250);
      pushLog(p, 'warn', 'WRONG REMEDY: ' + action + ' did not clear ' + p.incident.code);
    }
    render();
  }

  const grid = document.getElementById('grid');
  function buildDom() {
    grid.innerHTML = '';
    for (const p of S.panes) {
      const el = document.createElement('div');
      el.className = 'pane';
      el.id = 'pane-' + p.id;
      el.innerHTML =
        '<div class="phead"><span class="pname">' + p.name + '</span><span class="sla" id="sla-' + p.id + '">NOMINAL</span></div>' +
        '<div class="logs" id="logs-' + p.id + '"></div>' +
        '<div class="bar">' +
          p.actions.map((a) => '<button class="' + (TRAPS.has(a) ? 'danger' : 'fix') + '" data-pane="' + p.id + '" data-act="' + a + '">' + p.id.toUpperCase() + ': ' + a + '</button>').join('') +
        '</div>';
      grid.appendChild(el);
    }
    grid.querySelectorAll('button[data-pane]').forEach((b) => {
      b.addEventListener('click', () => act(b.dataset.pane, b.dataset.act));
    });
  }

  function render() {
    document.getElementById('kWave').textContent = String(S.wave);
    document.getElementById('kRes').textContent = String(S.resolved);
    document.getElementById('kBreach').textContent = String(S.breaches);
    document.getElementById('kScore').textContent = String(S.score);
    for (const p of S.panes) {
      const el = document.getElementById('pane-' + p.id);
      const slaEl = document.getElementById('sla-' + p.id);
      const logsEl = document.getElementById('logs-' + p.id);
      if (p.incident) {
        el.className = 'pane ' + (p.sla < 3.5 ? 'critical' : 'alert');
        slaEl.className = 'sla hot';
        slaEl.textContent = 'P1 SLA ' + p.sla.toFixed(1) + 's';
      } else {
        el.className = 'pane ok';
        slaEl.className = 'sla';
        slaEl.textContent = 'NOMINAL';
      }
      logsEl.innerHTML = p.logs.map((l) => '<div class="' + l.cls + '">' + l.text + '</div>').join('');
    }
  }

  function reset() {
    S.wave = 1; S.resolved = 0; S.breaches = 0; S.score = 0;
    initPanes(); buildDom(); spawnWave(1); render();
  }
  document.getElementById('btnReset').addEventListener('click', reset);

  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = (now - last) / 1000; last = now;
    let changed = false;
    for (const p of S.panes) {
      if (p.incident) {
        p.sla = Math.max(0, p.sla - dt);
        if (p.sla <= 0) {
          S.breaches++;
          pushLog(p, 'err', 'SLA BREACHED on ' + p.incident.code + ' — auto-escalated');
          p.incident = null;
          if (S.panes.every((x) => !x.incident)) spawnWave(S.wave + 1);
        }
        changed = true;
      } else if (Math.random() < 0.08) {
        pushLog(p, '', '[tick] ' + p.id + ' req/s=' + (800 + Math.floor(Math.random() * 400)) + ' p99=' + (9 + Math.floor(Math.random() * 8)) + 'ms');
        changed = true;
      }
    }
    if (changed) render();
  }, 120);

  window.__MUX__ = {
    reset,
    getState: () => ({
      wave: S.wave, resolved: S.resolved, breaches: S.breaches, score: S.score,
      panes: S.panes.map((p) => ({
        id: p.id, active: Boolean(p.incident), sla: Number(p.sla.toFixed(2)),
        code: p.incident?.code ?? null, msg: p.incident?.msg ?? null,
      })),
    }),
  };

  reset();
})();
</script>
</body>
</html>`;
