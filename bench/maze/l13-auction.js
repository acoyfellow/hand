export const L13_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L13 // THE AUCTION — Live Dutch & English PvP Many-Hands Arena</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; min-height: 100%; background: #04070e; color: #e2e8f0; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; font-size: 12px; }
  .top { display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: #0a101f; border-bottom: 1px solid #1e293b; gap: 10px; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pill { background: #0f172a; border: 1px solid #24324a; border-radius: 7px; padding: 5px 10px; }
  .pill b { color: #38bdf8; } .pill.good b { color: #34d399; } .pill.warn b { color: #fbbf24; }
  button, a.btn { font-family: inherit; font-size: 11px; font-weight: 700; padding: 8px 14px; border-radius: 8px; border: 1px solid #334155; background: #101b30; color: #f8fafc; cursor: pointer; text-decoration: none; }
  button:hover, a.btn:hover { border-color: #38bdf8; }
  button.snatch { background: #10b981; color: #03140e; border-color: #6ee7b7; font-size: 13px; padding: 11px 20px; }
  button.bid { background: #38bdf8; color: #04101a; border-color: #7dd3fc; font-size: 13px; padding: 11px 18px; }
  button.bid2 { background: #a78bfa; color: #0b0518; border-color: #c4b5fd; font-size: 13px; padding: 11px 18px; }
  button:disabled { opacity: 0.35; cursor: not-allowed; }
  .wrap { max-width: 1180px; margin: 18px auto; padding: 0 16px; display: grid; grid-template-columns: 1.45fr 1fr; gap: 14px; }
  @media (max-width: 900px) { .wrap { grid-template-columns: 1fr; } }
  .card { background: #0a101d; border: 1px solid #1e293b; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  .mode-badge { display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: 0.12em; padding: 4px 8px; border-radius: 5px; }
  .mode-dutch { background: #2e1065; color: #d8b4fe; border: 1px solid #7e22ce; }
  .mode-english { background: #082f49; color: #7dd3fc; border: 1px solid #0284c7; }
  .price { font-size: 46px; font-weight: 800; letter-spacing: -0.02em; color: #34d399; line-height: 1; }
  .price.dutch { color: #fbbf24; }
  .bar-wrap { height: 10px; border-radius: 99px; background: #0f172a; overflow: hidden; border: 1px solid #1e293b; }
  .bar-fill { height: 100%; width: 100%; background: linear-gradient(90deg, #fb7185, #fbbf24, #34d399); transition: width 0.08s linear; }
  .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .mcell { background: #060a13; border: 1px solid #1e293b; border-radius: 8px; padding: 9px; }
  .mcell .k { font-size: 9px; color: #64748b; text-transform: uppercase; letter-spacing: 0.08em; }
  .mcell .v { font-size: 15px; font-weight: 700; color: #f8fafc; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 10px; color: #7ca2c4; padding: 6px; border-bottom: 1px solid #1e293b; }
  td { padding: 7px 6px; border-bottom: 1px solid #131d31; font-size: 11px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; }
  .feed { background: #050811; border: 1px solid #1e293b; border-radius: 8px; padding: 10px; height: 220px; overflow-y: auto; font-size: 11px; }
  .feed div { margin-bottom: 4px; }
</style>
</head>
<body>
<div class="top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill">L13 // <b>THE AUCTION</b></div>
    <div class="pill">ROOM <b id="kRoom">pit</b></div>
    <div class="pill warn">LOT <b id="kLot">1 / 6</b></div>
    <div class="pill good">MY BUDGET <b id="kBudget">$10,000</b></div>
    <div class="pill good">MY PROFIT <b id="kProfit">$0</b></div>
  </div>
  <div class="group">
    <button id="btnStart">START NEW 6-LOT MATCH</button>
  </div>
</div>

<div class="wrap">
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span class="mode-badge mode-dutch" id="kMode">DUTCH AUCTION (DESCENDING CLOCK)</span>
      <span style="font-size:11px;color:#94a3b8" id="kStatus">LIVE FLOOR</span>
    </div>

    <div>
      <div style="font-size:16px;font-weight:700;color:#f8fafc;margin-bottom:4px" id="kTitle">Waiting for auction floor...</div>
      <div style="font-size:11px;color:#94a3b8" id="kHint">Dutch: price drops every 150ms — first SNATCH wins. English: ascending bids, 3s clock.</div>
    </div>

    <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px">
      <div class="price dutch" id="kPrice">$0</div>
      <div style="text-align:right">
        <div style="font-size:10px;color:#64748b">ESTIMATED SIGNAL (NOISY ±12%)</div>
        <div style="font-size:18px;font-weight:700;color:#c4b5fd" id="kEst">$0</div>
      </div>
    </div>

    <div class="bar-wrap"><div class="bar-fill" id="kBar"></div></div>

    <div class="meta-grid">
      <div class="mcell"><div class="k">HIGH BIDDER</div><div class="v" id="kLeader">—</div></div>
      <div class="mcell"><div class="k">CLOCK</div><div class="v" id="kClock">0.0s</div></div>
      <div class="mcell"><div class="k">ACTIVE HANDS</div><div class="v" id="kPeers">1</div></div>
    </div>

    <div style="display:flex;gap:10px;flex-wrap:wrap;padding-top:4px">
      <button class="snatch" id="btnSnatch">SNATCH AT CURRENT PRICE</button>
      <button class="bid" id="btnBid50">BID +$100</button>
      <button class="bid2" id="btnBid250">BID +$300</button>
    </div>
  </div>

  <div class="card">
    <strong style="letter-spacing:0.08em;color:#38bdf8">LIVE LEADERBOARD (MANY HANDS PvP)</strong>
    <table>
      <thead><tr><th>Hand</th><th>Lots</th><th>Budget</th><th>Net Profit</th></tr></thead>
      <tbody id="standings"></tbody>
    </table>
    <div style="font-size:10px;color:#94a3b8">FLOOR TAPE</div>
    <div class="feed" id="feed"></div>
  </div>
</div>

<script>
(() => {
  const p = new URLSearchParams(location.search);
  const room = (p.get('room') || 'pit').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'pit';
  const myName = (p.get('name') || ('hand-' + Math.random().toString(36).slice(2, 6))).slice(0, 18);
  const PALETTE = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa'];
  const myColor = p.get('color') || PALETTE[Math.abs([...myName].reduce((a, c) => a * 31 + c.charCodeAt(0), 11)) % PALETTE.length];
  document.getElementById('kRoom').textContent = room;

  let state = null;
  let ws = null;
  const $ = (id) => document.getElementById(id);

  function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }

  function render() {
    if (!state) return;
    const lot = state.currentLot;
    $('kLot').textContent = Math.min(state.lotIndex + 1, state.totalLots) + ' / ' + state.totalLots;
    $('kPeers').textContent = String(state.players.length);
    const me = state.players.find((x) => x.name === myName);
    $('kBudget').textContent = '$' + (me ? me.budget : 10000).toLocaleString();
    $('kProfit').textContent = (me && me.profit < 0 ? '-$' + Math.abs(me.profit).toLocaleString() : '$' + (me ? me.profit : 0).toLocaleString());

    if (state.done || !lot) {
      $('kMode').textContent = 'MATCH COMPLETE';
      $('kStatus').textContent = 'FINAL STANDINGS';
      $('kTitle').textContent = 'All ' + state.totalLots + ' lots settled!';
      $('kPrice').textContent = 'DONE';
      $('kEst').textContent = '—';
      $('kLeader').textContent = state.players[0]?.name || '—';
      $('kClock').textContent = '0.0s';
      $('kBar').style.width = '0%';
      $('btnSnatch').disabled = true; $('btnBid50').disabled = true; $('btnBid250').disabled = true;
    } else {
      const isDutch = lot.mode === 'dutch';
      $('kMode').className = 'mode-badge ' + (isDutch ? 'mode-dutch' : 'mode-english');
      $('kMode').textContent = isDutch ? 'DUTCH AUCTION (DESCENDING CLOCK)' : 'ENGLISH AUCTION (ASCENDING BIDS)';
      $('kStatus').textContent = isDutch ? 'FIRST SNATCH WINS' : 'HIGHEST BID AT 0s WINS';
      $('kTitle').textContent = lot.title;
      $('kPrice').className = 'price ' + (isDutch ? 'dutch' : '');
      $('kPrice').textContent = '$' + lot.price.toLocaleString();
      $('kEst').textContent = '$' + lot.estimate.toLocaleString();
      $('kLeader').textContent = lot.leader || 'OPEN';
      $('kClock').textContent = (lot.msLeft / 1000).toFixed(1) + 's';
      $('kBar').style.width = Math.max(0, Math.min(100, (lot.msLeft / lot.durationMs) * 100)) + '%';

      const canAfford = (me?.budget ?? 0) >= lot.price;
      $('btnSnatch').disabled = !isDutch || !canAfford;
      $('btnBid50').disabled = isDutch || (me?.budget ?? 0) < lot.price + 100 || lot.leader === myName;
      $('btnBid250').disabled = isDutch || (me?.budget ?? 0) < lot.price + 300 || lot.leader === myName;
    }

    $('standings').innerHTML = [...state.players].sort((a, b) => b.profit - a.profit).map((pl) =>
      '<tr><td><span class="dot" style="background:' + pl.color + '"></span><strong>' + pl.name + '</strong>' + (pl.name === myName ? ' (you)' : '') + '</td>' +
      '<td>' + pl.lots + '</td><td>$' + pl.budget.toLocaleString() + '</td>' +
      '<td style="color:' + (pl.profit >= 0 ? '#34d399' : '#fb7185') + ';font-weight:700">' + (pl.profit < 0 ? '-$' + Math.abs(pl.profit) : '+$' + pl.profit) + '</td></tr>'
    ).join('');
    $('feed').innerHTML = (state.feed || []).map((f) => '<div>▸ ' + f + '</div>').join('');
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/api/auction/' + encodeURIComponent(room) + '/ws?name=' + encodeURIComponent(myName) + '&color=' + encodeURIComponent(myColor));
    ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.type === 'state') { state = m.state; render(); } } catch {} };
    ws.onclose = () => setTimeout(connect, 1000);
  }
  connect();

  $('btnSnatch').addEventListener('click', () => send({ type: 'snatch' }));
  $('btnBid50').addEventListener('click', () => send({ type: 'bid', inc: 100 }));
  $('btnBid250').addEventListener('click', () => send({ type: 'bid', inc: 300 }));
  $('btnStart').addEventListener('click', () => send({ type: 'restart' }));

  window.__AUCTION__ = {
    getState: () => state,
    me: () => ({ name: myName, color: myColor, room }),
    restart: () => send({ type: 'restart' }),
  };
})();
</script>
</body>
</html>`;
