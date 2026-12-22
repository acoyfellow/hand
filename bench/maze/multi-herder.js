export const MULTI_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>MANY HANDS // Multiplayer 3D Gravity Herder — Durable Object WebSockets</title>
<style>
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #03050b; color: #e2f1ff; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; cursor: crosshair; }
  .hud-top { position: fixed; top: 12px; left: 12px; right: 12px; z-index: 10; display: flex; align-items: flex-start; justify-content: space-between; pointer-events: none; gap: 10px; }
  .group { display: flex; gap: 8px; flex-wrap: wrap; pointer-events: auto; align-items: center; }
  .pill { background: rgba(6, 11, 22, 0.8); backdrop-filter: blur(10px); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 8px; padding: 6px 11px; display: flex; flex-direction: column; gap: 1px; }
  .pill .k { font-size: 9px; letter-spacing: 0.12em; color: #7ca2c4; text-transform: uppercase; }
  .pill .v { font-size: 14px; font-weight: 700; color: #38bdf8; }
  .pill.good .v { color: #34d399; }
  .pill.warn .v { color: #fbbf24; }
  .btn, a.btn { pointer-events: auto; cursor: pointer; text-decoration: none; background: rgba(8, 15, 28, 0.88); border: 1px solid rgba(56, 189, 248, 0.38); border-radius: 8px; color: #e2f1ff; font-family: inherit; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; padding: 8px 12px; }
  .btn:hover { border-color: #38bdf8; background: rgba(14, 34, 58, 0.95); }
  .roster { position: fixed; top: 72px; right: 12px; z-index: 10; width: 230px; background: rgba(6, 11, 22, 0.82); backdrop-filter: blur(10px); border: 1px solid rgba(167, 139, 250, 0.35); border-radius: 10px; padding: 10px 12px; }
  .roster .t { font-size: 9px; letter-spacing: 0.12em; color: #c4b5fd; text-transform: uppercase; margin-bottom: 6px; }
  .peer { display: flex; align-items: center; justify-content: space-between; font-size: 11px; padding: 4px 0; border-bottom: 1px solid rgba(30, 41, 59, 0.6); }
  .peer:last-child { border-bottom: 0; }
  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; margin-right: 6px; }
  .hud-bot { position: fixed; bottom: 14px; left: 14px; right: 14px; z-index: 10; display: flex; align-items: flex-end; justify-content: space-between; pointer-events: none; gap: 12px; }
  .card { background: rgba(6, 11, 22, 0.8); border: 1px solid rgba(56, 189, 248, 0.32); border-radius: 10px; padding: 9px 14px; max-width: 470px; pointer-events: auto; }
  .card .t { font-size: 10px; letter-spacing: 0.12em; color: #38bdf8; text-transform: uppercase; margin-bottom: 3px; }
  .card .d { font-size: 12px; color: #f0f9ff; line-height: 1.4; }
  .bars { width: 250px; background: rgba(6, 11, 22, 0.8); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 10px; padding: 9px 12px; }
  .bl { display: flex; justify-content: space-between; font-size: 10px; color: #94b8d8; margin-bottom: 4px; }
  .bt { height: 7px; border-radius: 99px; background: rgba(15, 23, 42, 0.95); overflow: hidden; margin-bottom: 6px; }
  .bf { height: 100%; width: 0%; border-radius: 99px; background: linear-gradient(90deg, #f472b6, #38bdf8, #34d399); }
</style>
</head>
<body>
<canvas id="gl"></canvas>
<canvas id="ov" style="pointer-events:none"></canvas>

<div class="hud-top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill"><span class="k">MANY HANDS // CO-OP</span><span class="v" id="kRoom">ROOM: main</span></div>
    <div class="pill good"><span class="k">WAVE</span><span class="v" id="kWave">WAVE 1</span></div>
    <div class="pill good"><span class="k">TEAM SCORE</span><span class="v" id="kScore">0</span></div>
    <div class="pill warn"><span class="k">LIVE HANDS</span><span class="v" id="kPeers">1</span></div>
    <div class="pill"><span class="k">FPS</span><span class="v" id="kFps">60</span></div>
  </div>
  <div class="group">
    <button class="btn" id="btnCopy">COPY ROOM LINK</button>
    <button class="btn" id="btnReset">RESET WAVE</button>
  </div>
</div>

<div class="roster">
  <div class="t">CONNECTED HANDS (WS LIVE)</div>
  <div id="peerList"></div>
</div>

<div class="hud-bot">
  <div class="card">
    <div class="t">MULTIPLAYER 3D GRAVITY WELLS // DURABLE OBJECT WEBSOCKETS</div>
    <div class="d">Open this room in multiple tabs or launch <code>bun bench/maze/run-multi.ts</code> — every connected human or <code>hand</code> spawns its own colored 3D gravity well simultaneously!</div>
  </div>
  <div class="bars">
    <div class="bl"><span>FUNNEL 1</span><span id="f0">0%</span></div><div class="bt"><div class="bf" id="b0"></div></div>
    <div class="bl"><span>FUNNEL 2</span><span id="f1">0%</span></div><div class="bt"><div class="bf" id="b1"></div></div>
    <div class="bl"><span>FUNNEL 3</span><span id="f2">0%</span></div><div class="bt"><div class="bf" id="b2"></div></div>
  </div>
</div>

<script>
(() => {
  const params = new URLSearchParams(location.search);
  const room = (params.get('room') || 'main').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'main';
  const myName = (params.get('name') || ('hand-' + Math.random().toString(36).slice(2, 6))).slice(0, 18);
  const PALETTE = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'];
  const myColor = params.get('color') || PALETTE[Math.abs([...myName].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % PALETTE.length];
  const myId = myName + '-' + Math.random().toString(36).slice(2, 6);
  document.getElementById('kRoom').textContent = 'ROOM: ' + room;

  document.getElementById('btnCopy').addEventListener('click', () => {
    navigator.clipboard?.writeText(location.origin + '/multi?room=' + encodeURIComponent(room));
    document.getElementById('btnCopy').textContent = 'COPIED!';
    setTimeout(() => (document.getElementById('btnCopy').textContent = 'COPY ROOM LINK'), 1200);
  });

  const glC = document.getElementById('gl'), ovC = document.getElementById('ov'), ctx = ovC.getContext('2d');
  const gl = glC.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
          || glC.getContext('webgl', { antialias: true, alpha: false });
  let W = 1, H = 1, DPR = Math.min(window.devicePixelRatio || 1, 2);
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    glC.width = Math.floor(W * DPR); glC.height = Math.floor(H * DPR);
    ovC.width = Math.floor(W * DPR); ovC.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (gl) gl.viewport(0, 0, glC.width, glC.height);
  }
  window.addEventListener('resize', resize); resize();

  // Live peers map: id -> { id, name, color, active, nx, ny, world:[x,y,0], lastSeen }
  const peers = new Map();
  peers.set(myId, { id: myId, name: myName, color: myColor, active: false, nx: 0.5, ny: 0.5, world: [0, 0, 0], lastSeen: Date.now() });

  function hexToRgb01(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  let ws = null;
  let lastSend = 0;
  function connectWs() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/api/room/' + encodeURIComponent(room) + '/ws?id=' + encodeURIComponent(myId) + '&name=' + encodeURIComponent(myName) + '&color=' + encodeURIComponent(myColor));
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'peer') {
          peers.set(msg.id, {
            id: msg.id, name: msg.name, color: msg.color, active: !!msg.active,
            nx: msg.nx, ny: msg.ny, world: unproj(msg.nx * W, msg.ny * H), lastSeen: Date.now(),
          });
        } else if (msg.type === 'leave') {
          peers.delete(msg.id);
        } else if (msg.type === 'roster' && Array.isArray(msg.peers)) {
          for (const p of msg.peers) {
            if (p.id === myId) continue;
            peers.set(p.id, { ...p, world: unproj((p.nx ?? 0.5) * W, (p.ny ?? 0.5) * H), lastSeen: Date.now() });
          }
        }
      } catch {}
    };
    ws.onclose = () => setTimeout(connectWs, 1200);
  }
  connectWs();

  function broadcastSelf(force = false) {
    const now = performance.now();
    if (!force && now - lastSend < 28) return;
    lastSend = now;
    const me = peers.get(myId);
    if (ws && ws.readyState === 1 && me) {
      ws.send(JSON.stringify({ type: 'peer', id: myId, name: myName, color: myColor, active: me.active, nx: me.nx, ny: me.ny }));
    }
  }

  const N = 22000;
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), col = new Float32Array(N * 3), siz = new Float32Array(N);
  function respawn(i, randY = false) {
    const i3 = i * 3, a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.45;
    pos[i3] = Math.cos(a) * r; pos[i3 + 1] = randY ? (Math.random() * 4.4 - 2.2) : (2.15 + Math.random() * 0.35); pos[i3 + 2] = Math.sin(a) * r;
    vel[i3] = (Math.random() - 0.5) * 0.25; vel[i3 + 1] = -0.7 - Math.random() * 0.55; vel[i3 + 2] = (Math.random() - 0.5) * 0.25;
    siz[i] = 1.5 + Math.random() * 2.1;
  }
  for (let i = 0; i < N; i++) respawn(i, true);

  let prog = null, bPos = null, bCol = null, bSiz = null, uMvp = null, uDpr = null;
  if (gl) {
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, \`attribute vec3 aPos; attribute vec3 aCol; attribute float aSiz; uniform mat4 uMvp; uniform float uDpr; varying vec3 vCol; void main(){ vec4 p=uMvp*vec4(aPos,1.0); gl_Position=p; gl_PointSize=clamp((aSiz*6.5*uDpr)/max(1.2,p.w),1.2,20.0); vCol=aCol; }\`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, \`precision mediump float; varying vec3 vCol; void main(){ vec2 c=gl_PointCoord-0.5; float d=dot(c,c); if(d>0.25)discard; float g=exp(-d*13.5); gl_FragColor=vec4(vCol*(0.7+g*0.8),g*0.9); }\`));
    gl.linkProgram(prog);
    bPos = gl.createBuffer(); bCol = gl.createBuffer(); bSiz = gl.createBuffer();
    uMvp = gl.getUniformLocation(prog, 'uMvp'); uDpr = gl.getUniformLocation(prog, 'uDpr');
  }

  function perspective(fovy, asp, near, far) { const f=1/Math.tan(fovy/2), nf=1/(near-far); return new Float32Array([f/asp,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]); }
  function lookAt(e, c, u) {
    let zx=e[0]-c[0], zy=e[1]-c[1], zz=e[2]-c[2], zl=Math.hypot(zx,zy,zz)||1; zx/=zl; zy/=zl; zz/=zl;
    let xx=u[1]*zz-u[2]*zy, xy=u[2]*zx-u[0]*zz, xz=u[0]*zy-u[1]*zx, xl=Math.hypot(xx,xy,xz)||1; xx/=xl; xy/=xl; xz/=xl;
    const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
    return new Float32Array([xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0, -(xx*e[0]+xy*e[1]+xz*e[2]), -(yx*e[0]+yy*e[1]+yz*e[2]), -(zx*e[0]+zy*e[1]+zz*e[2]), 1]);
  }
  function mul(a, b) { const o=new Float32Array(16); for(let i=0;i<4;i++) for(let j=0;j<4;j++) o[j*4+i]=a[i]*b[j*4]+a[4+i]*b[j*4+1]+a[8+i]*b[j*4+2]+a[12+i]*b[j*4+3]; return o; }
  function proj(p, m) { const cx=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], cy=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], cw=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15]; return { x: ((cx/cw)*0.5+0.5)*W, y: (0.5-(cy/cw)*0.5)*H }; }
  function unproj(sx, sy) { const nx=(sx/W)*2-1, ny=1-(sy/H)*2; return [nx*3.1*(W/Math.max(1,H))*0.62, ny*2.35, 0]; }

  const G = { wave: 1, score: 0, funnels: [], fps: 60, fc: 0, lastFps: performance.now(), capturedTotal: 0 };
  function spawnWave(w) {
    G.wave = w;
    const goal = 650 + w * 140;
    G.funnels = [
      { id: 1, baseX: -2.05, baseY: -1.45, amp: 0.4, spd: 0.55 + w * 0.06, ph: 0.2, pos: [-2.05, -1.45, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
      { id: 2, baseX:  0.00, baseY: -1.60, amp: 0.45, spd: -0.62 - w * 0.06, ph: 2.1, pos: [0, -1.6, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
      { id: 3, baseX:  2.05, baseY: -1.45, amp: 0.4, spd: 0.58 + w * 0.06, ph: 4.0, pos: [2.05, -1.45, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
    ];
  }
  function reset() { G.score = 0; G.capturedTotal = 0; spawnWave(1); }
  document.getElementById('btnReset').addEventListener('click', reset);

  glC.addEventListener('pointerdown', (e) => {
    const me = peers.get(myId);
    me.active = true; me.nx = e.clientX / W; me.ny = e.clientY / H; me.world = unproj(e.clientX, e.clientY);
    broadcastSelf(true);
  });
  window.addEventListener('pointermove', (e) => {
    const me = peers.get(myId);
    me.nx = e.clientX / W; me.ny = e.clientY / H;
    if (me.active) me.world = unproj(e.clientX, e.clientY);
    broadcastSelf(false);
  });
  window.addEventListener('pointerup', () => {
    const me = peers.get(myId);
    me.active = false;
    broadcastSelf(true);
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now * 0.001;
    G.fc++; if (now - G.lastFps > 500) { G.fps = Math.round((G.fc * 1000) / (now - G.lastFps)); G.fc = 0; G.lastFps = now; document.getElementById('kFps').textContent = String(G.fps); }

    const eye = [Math.sin(t * 0.12) * 0.35, 0.25, 6.2];
    const mvp = mul(perspective(Math.PI / 3.1, W / Math.max(1, H), 0.1, 40), lookAt(eye, [0, -0.15, 0], [0, 1, 0]));
    for (const f of G.funnels) { f.pos = [f.baseX + Math.sin(t * f.spd + f.ph) * f.amp, f.baseY + Math.cos(t * 0.9 + f.ph) * 0.14, 0]; f.screen = proj(f.pos, mvp); }

    // Collect all active gravity wells from all connected peers!
    const activeWells = [];
    for (const p of peers.values()) {
      if (p.id !== myId) p.world = unproj(p.nx * W, p.ny * H);
      if (p.active) activeWells.push({ wx: p.world[0], wy: p.world[1], wz: 0, rgb: hexToRgb01(p.color) });
    }

    const grav = 1.65 + G.wave * 0.12;
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
      vy -= grav * dt;

      let bestRgb = null;
      for (let w = 0; w < activeWells.length; w++) {
        const wl = activeWells[w];
        const dx = wl.wx - x, dy = wl.wy - y, dz = wl.wz - z;
        const d2 = dx * dx + dy * dy + dz * dz + 0.16;
        if (d2 < 8.5) {
          const pull = (8.8 / d2) * dt;
          vx += dx * pull; vy += dy * pull; vz += dz * pull;
          if (d2 < 1.35) bestRgb = wl.rgb;
        }
      }
      vx *= 0.975; vy *= 0.985; vz *= 0.96;
      x += vx * dt; y += vy * dt; z += vz * dt;

      let cap = false;
      for (const f of G.funnels) {
        if (f.done) continue;
        const fx = x - f.pos[0], fy = y - f.pos[1];
        if (fx * fx + fy * fy < 0.25) {
          f.count++; G.capturedTotal++; G.score += 3;
          if (f.count >= f.goal) { f.done = true; G.score += 1000; }
          respawn(i, false); cap = true; break;
        }
      }
      if (cap) continue;
      if (y < -2.45 || Math.abs(x) > 4.6) { respawn(i, false); continue; }
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z; vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      if (bestRgb) { col[i3] = bestRgb[0]; col[i3 + 1] = bestRgb[1]; col[i3 + 2] = bestRgb[2]; }
      else { const s = Math.min(1, Math.hypot(vx, vy) * 0.25); col[i3] = 0.92 - s * 0.35; col[i3 + 1] = 0.55 + s * 0.3; col[i3 + 2] = 0.2 + s * 0.7; }
    }
    if (G.funnels.every((f) => f.done)) { G.score += G.wave * 1500; spawnWave(G.wave + 1); }

    if (gl) {
      gl.clearColor(0.012, 0.02, 0.045, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(prog); gl.uniformMatrix4fv(uMvp, false, mvp); gl.uniform1f(uDpr, DPR);
      const aP = gl.getAttribLocation(prog, 'aPos'); gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
      const aC = gl.getAttribLocation(prog, 'aCol'); gl.bindBuffer(gl.ARRAY_BUFFER, bCol); gl.bufferData(gl.ARRAY_BUFFER, col, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 3, gl.FLOAT, false, 0, 0);
      const aS = gl.getAttribLocation(prog, 'aSiz'); gl.bindBuffer(gl.ARRAY_BUFFER, bSiz); gl.bufferData(gl.ARRAY_BUFFER, siz, gl.STATIC_DRAW); gl.enableVertexAttribArray(aS); gl.vertexAttribPointer(aS, 1, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, N);
    }

    ctx.clearRect(0, 0, W, H);
    // Draw funnels
    G.funnels.forEach((f, idx) => {
      const pct = Math.min(100, Math.round((f.count / f.goal) * 100));
      document.getElementById('f' + idx).textContent = pct + '%';
      document.getElementById('b' + idx).style.width = pct + '%';
      ctx.save(); ctx.translate(f.screen.x, f.screen.y);
      ctx.strokeStyle = f.done ? '#34d399' : '#38bdf8'; ctx.fillStyle = f.done ? 'rgba(52,211,153,0.18)' : 'rgba(56,189,248,0.14)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.5; ctx.arc(0, 0, 42, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * pct) / 100); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.done ? 'LOCKED' : 'F' + f.id + ' ' + pct + '%', 0, 0);
      ctx.restore();
    });

    // Draw every connected hand cursor & live tractor ring!
    for (const p of peers.values()) {
      const sx = p.nx * W, sy = p.ny * H;
      ctx.save(); ctx.translate(sx, sy);
      if (p.active) {
        ctx.strokeStyle = p.color; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(0, 0, 32 + Math.sin(t * 14) * 5, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = p.color + '66'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
      ctx.font = '700 10px monospace'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.fillText(p.name, 0, -14);
      ctx.restore();
    }

    document.getElementById('kWave').textContent = 'WAVE ' + G.wave;
    document.getElementById('kScore').textContent = String(G.score);
    document.getElementById('kPeers').textContent = String(peers.size);
    document.getElementById('peerList').innerHTML = [...peers.values()].map((p) =>
      '<div class="peer"><span><span class="dot" style="background:' + p.color + '"></span>' + p.name + (p.id === myId ? ' (you)' : '') + '</span><span style="color:' + (p.active ? '#34d399' : '#64748b') + '">' + (p.active ? 'WELL ON' : 'IDLE') + '</span></div>'
    ).join('');
    requestAnimationFrame(frame);
  }

  window.__MULTI__ = {
    reset,
    getState: () => ({
      room, myName, myColor, peers: peers.size, wave: G.wave, score: G.score, capturedTotal: G.capturedTotal, fps: G.fps,
      emitter: { x: Math.round(W / 2), y: Math.round(H * 0.14) },
      funnels: G.funnels.map((f) => ({ id: f.id, done: f.done, pct: Math.min(100, Math.round((f.count / f.goal) * 100)), x: Math.round(f.screen.x), y: Math.round(f.screen.y) })),
    }),
  };
  reset();
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>`;
