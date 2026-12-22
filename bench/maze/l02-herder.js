export const L02_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>L02 // GRAVITY HERDER — 25,000-Particle 3D Sand Sculpting</title>
<style>
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #03050b; color: #e2f1ff; font-family: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, monospace; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; cursor: crosshair; }
  .hud-top { position: fixed; top: 12px; left: 12px; right: 12px; z-index: 10; display: flex; align-items: flex-start; justify-content: space-between; pointer-events: none; gap: 10px; }
  .group { display: flex; gap: 8px; flex-wrap: wrap; pointer-events: auto; align-items: center; }
  .pill { background: rgba(6, 11, 22, 0.78); backdrop-filter: blur(10px); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 8px; padding: 6px 11px; display: flex; flex-direction: column; gap: 1px; }
  .pill .k { font-size: 9px; letter-spacing: 0.12em; color: #7ca2c4; text-transform: uppercase; }
  .pill .v { font-size: 14px; font-weight: 700; color: #38bdf8; }
  .pill.good .v { color: #34d399; }
  .pill.warn .v { color: #fbbf24; }
  .btn, a.btn { pointer-events: auto; cursor: pointer; text-decoration: none; background: rgba(8, 15, 28, 0.85); border: 1px solid rgba(56, 189, 248, 0.38); border-radius: 8px; color: #e2f1ff; font-family: inherit; font-size: 11px; font-weight: 700; letter-spacing: 0.06em; padding: 8px 12px; }
  .btn:hover { border-color: #38bdf8; background: rgba(14, 34, 58, 0.95); }
  .btn.active { background: #34d399; color: #03140e; border-color: #6ee7b7; }
  .hud-bot { position: fixed; bottom: 14px; left: 14px; right: 14px; z-index: 10; display: flex; align-items: flex-end; justify-content: space-between; pointer-events: none; gap: 12px; }
  .card { background: rgba(6, 11, 22, 0.78); backdrop-filter: blur(10px); border: 1px solid rgba(167, 139, 250, 0.35); border-radius: 10px; padding: 9px 14px; max-width: 460px; pointer-events: auto; }
  .card .t { font-size: 10px; letter-spacing: 0.12em; color: #c4b5fd; text-transform: uppercase; margin-bottom: 3px; }
  .card .d { font-size: 12px; color: #f0f9ff; line-height: 1.4; }
  .bars { width: 250px; background: rgba(6, 11, 22, 0.78); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 10px; padding: 9px 12px; }
  .bl { display: flex; justify-content: space-between; font-size: 10px; color: #94b8d8; margin-bottom: 4px; }
  .bt { height: 7px; border-radius: 99px; background: rgba(15, 23, 42, 0.95); overflow: hidden; margin-bottom: 6px; }
  .bf { height: 100%; width: 100%; border-radius: 99px; background: linear-gradient(90deg, #f59e0b, #38bdf8, #34d399); }
</style>
</head>
<body>
<canvas id="gl"></canvas>
<canvas id="ov" style="pointer-events:none"></canvas>

<div class="hud-top">
  <div class="group">
    <a class="btn" href="/">← MAZE HUB</a>
    <div class="pill"><span class="k">L02 // GRAVITY HERDER</span><span class="v" id="kWave">WAVE 1</span></div>
    <div class="pill good"><span class="k">SCORE</span><span class="v" id="kScore">0</span></div>
    <div class="pill warn"><span class="k">FUNNELS</span><span class="v" id="kFun">0 / 3</span></div>
    <div class="pill"><span class="k">3D SAND</span><span class="v">25,000</span></div>
    <div class="pill"><span class="k">FPS</span><span class="v" id="kFps">60</span></div>
  </div>
  <div class="group">
    <button class="btn" id="btnHand">HAND: READY (H)</button>
    <button class="btn" id="btnAuto">AUTO-HERDER: OFF</button>
    <button class="btn" id="btnReset">NEW RUN</button>
  </div>
</div>

<div class="hud-bot">
  <div class="card">
    <div class="t">NO CLICKABLE TARGETS // CONTINUOUS 3D GRAVITY WELL</div>
    <div class="d">Click-and-hold anywhere and drag smoothly to bend the 25,000-grain 3D quantum sand stream into all 3 moving containment funnels (F1–F3). Designed for <code>hand.holdDrag()</code>.</div>
  </div>
  <div class="bars">
    <div class="bl"><span>FUNNEL 1</span><span id="f0">0%</span></div><div class="bt"><div class="bf" id="b0" style="width:0%"></div></div>
    <div class="bl"><span>FUNNEL 2</span><span id="f1">0%</span></div><div class="bt"><div class="bf" id="b1" style="width:0%"></div></div>
    <div class="bl"><span>FUNNEL 3</span><span id="f2">0%</span></div><div class="bt"><div class="bf" id="b2" style="width:0%"></div></div>
    <div class="bl"><span>WAVE TIMER</span><span id="kTime">28.0s</span></div>
  </div>
</div>

<script>
(() => {
  const glC = document.getElementById('gl');
  const ovC = document.getElementById('ov');
  const ctx = ovC.getContext('2d');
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

  const N = 25000;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const siz = new Float32Array(N);

  function respawn(i, randY = false) {
    const i3 = i * 3;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 0.42;
    pos[i3] = Math.cos(a) * r;
    pos[i3 + 1] = randY ? (Math.random() * 4.4 - 2.2) : (2.15 + Math.random() * 0.35);
    pos[i3 + 2] = Math.sin(a) * r;
    vel[i3] = (Math.random() - 0.5) * 0.25;
    vel[i3 + 1] = -0.7 - Math.random() * 0.55;
    vel[i3 + 2] = (Math.random() - 0.5) * 0.25;
    siz[i] = 1.5 + Math.random() * 2.2;
  }
  for (let i = 0; i < N; i++) respawn(i, true);

  let prog = null, bPos = null, bCol = null, bSiz = null, uMvp = null, uDpr = null;
  if (gl) {
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, \`
      attribute vec3 aPos; attribute vec3 aCol; attribute float aSiz;
      uniform mat4 uMvp; uniform float uDpr; varying vec3 vCol;
      void main() {
        vec4 p = uMvp * vec4(aPos, 1.0);
        gl_Position = p;
        gl_PointSize = clamp((aSiz * 6.5 * uDpr) / max(1.2, p.w), 1.2, 20.0);
        vCol = aCol;
      }\`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, \`
      precision mediump float; varying vec3 vCol;
      void main() {
        vec2 c = gl_PointCoord - 0.5; float d = dot(c, c);
        if (d > 0.25) discard;
        float g = exp(-d * 13.5);
        gl_FragColor = vec4(vCol * (0.7 + g * 0.8), g * 0.9);
      }\`));
    gl.linkProgram(prog);
    bPos = gl.createBuffer(); bCol = gl.createBuffer(); bSiz = gl.createBuffer();
    uMvp = gl.getUniformLocation(prog, 'uMvp'); uDpr = gl.getUniformLocation(prog, 'uDpr');
  }

  function perspective(fovy, asp, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f/asp,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
  }
  function lookAt(e, c, u) {
    let zx=e[0]-c[0], zy=e[1]-c[1], zz=e[2]-c[2], zl=Math.hypot(zx,zy,zz)||1; zx/=zl; zy/=zl; zz/=zl;
    let xx=u[1]*zz-u[2]*zy, xy=u[2]*zx-u[0]*zz, xz=u[0]*zy-u[1]*zx, xl=Math.hypot(xx,xy,xz)||1; xx/=xl; xy/=xl; xz/=xl;
    const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
    return new Float32Array([xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0, -(xx*e[0]+xy*e[1]+xz*e[2]), -(yx*e[0]+yy*e[1]+yz*e[2]), -(zx*e[0]+zy*e[1]+zz*e[2]), 1]);
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let i=0;i<4;i++) for (let j=0;j<4;j++) o[j*4+i]=a[i]*b[j*4]+a[4+i]*b[j*4+1]+a[8+i]*b[j*4+2]+a[12+i]*b[j*4+3];
    return o;
  }
  function proj(p, m) {
    const cx=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], cy=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], cw=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];
    return { x: ((cx/cw)*0.5+0.5)*W, y: (0.5-(cy/cw)*0.5)*H };
  }
  function unproj(sx, sy) {
    const nx = (sx / W) * 2 - 1, ny = 1 - (sy / H) * 2;
    return [nx * 3.1 * (W / Math.max(1, H)) * 0.62, ny * 2.35, 0];
  }

  const G = {
    wave: 1, score: 0, alive: true, timeLeft: 28,
    auto: false, handEnabled: true, handAttached: false,
    wellActive: false, well: [0, 0, 0], wellScreen: { x: 0, y: 0 },
    funnels: [], repulsor: [0, -0.2, 0],
    fps: 60, fc: 0, lastFps: performance.now(), capturedTotal: 0,
  };

  function spawnWave(w) {
    G.wave = w;
    G.timeLeft = Math.max(14, 30 - w * 1.4);
    const goal = 520 + w * 110;
    G.funnels = [
      { id: 1, baseX: -2.0, baseY: -1.45, amp: 0.45, spd: 0.55 + w * 0.08, ph: 0.2, pos: [-2, -1.45, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
      { id: 2, baseX:  0.0, baseY: -1.60, amp: 0.50, spd: -0.62 - w * 0.08, ph: 2.1, pos: [0, -1.6, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
      { id: 3, baseX:  2.0, baseY: -1.45, amp: 0.45, spd: 0.58 + w * 0.08, ph: 4.0, pos: [2, -1.45, 0], screen: { x: 0, y: 0 }, count: 0, goal, done: false },
    ];
  }
  function reset() { G.score = 0; G.alive = true; G.capturedTotal = 0; spawnWave(1); }

  function syncHand() {
    const b = document.getElementById('btnHand');
    if (!G.handAttached) { b.textContent = 'HAND: READY (H)'; b.classList.remove('active'); }
    else { b.textContent = G.handEnabled ? 'HAND: LIVE (H)' : 'HAND: PAUSED (H)'; b.classList.toggle('active', G.handEnabled); }
  }
  document.getElementById('btnHand').addEventListener('click', () => { G.handEnabled = !G.handEnabled; syncHand(); });
  window.addEventListener('keydown', (e) => { if (e.key === 'h' || e.key === 'H') { G.handEnabled = !G.handEnabled; syncHand(); } });
  document.getElementById('btnAuto').addEventListener('click', (e) => { G.auto = !G.auto; e.target.textContent = 'AUTO-HERDER: ' + (G.auto ? 'ON' : 'OFF'); e.target.classList.toggle('active', G.auto); });
  document.getElementById('btnReset').addEventListener('click', reset);

  glC.addEventListener('pointerdown', (e) => { G.wellActive = true; G.well = unproj(e.clientX, e.clientY); G.wellScreen = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('pointermove', (e) => { if (G.wellActive) { G.well = unproj(e.clientX, e.clientY); G.wellScreen = { x: e.clientX, y: e.clientY }; } });
  window.addEventListener('pointerup', () => { G.wellActive = false; });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = now * 0.001;
    G.fc++; if (now - G.lastFps > 500) { G.fps = Math.round((G.fc * 1000) / (now - G.lastFps)); G.fc = 0; G.lastFps = now; document.getElementById('kFps').textContent = String(G.fps); }

    const eye = [Math.sin(t * 0.14) * 0.45, 0.25, 6.2];
    const mvp = mul(perspective(Math.PI / 3.1, W / Math.max(1, H), 0.1, 40), lookAt(eye, [0, -0.15, 0], [0, 1, 0]));

    for (const f of G.funnels) {
      f.pos = [f.baseX + Math.sin(t * f.spd + f.ph) * f.amp, f.baseY + Math.cos(t * 0.9 + f.ph) * 0.14, 0];
      f.screen = proj(f.pos, mvp);
    }
    G.repulsor = [Math.sin(t * (0.9 + G.wave * 0.12)) * 1.4, -0.25 + Math.cos(t * 1.3) * 0.45, 0];

    if (G.alive) {
      G.timeLeft = Math.max(0, G.timeLeft - dt);
      if (G.timeLeft <= 0) G.alive = false;
      if (G.auto) {
        const tgt = G.funnels.find((f) => !f.done);
        if (tgt) {
          G.wellActive = true;
          G.well = [tgt.pos[0] * 0.72, tgt.pos[1] + 0.85, 0];
          G.wellScreen = proj(G.well, mvp);
        }
      }
    }

    const wx = G.well[0], wy = G.well[1], wz = G.well[2];
    const rx = G.repulsor[0], ry = G.repulsor[1];
    const grav = 1.65 + G.wave * 0.14;

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
      vy -= grav * dt;

      if (G.wellActive) {
        const dx = wx - x, dy = wy - y, dz = wz - z;
        const d2 = dx * dx + dy * dy + dz * dz + 0.16;
        if (d2 < 8.5) {
          const pull = (8.8 / d2) * dt;
          vx += dx * pull; vy += dy * pull; vz += dz * pull;
        }
      }
      // Red antimatter repulsor scatters unherded grains
      const rdx = x - rx, rdy = y - ry;
      const rd2 = rdx * rdx + rdy * rdy + 0.08;
      if (rd2 < 0.75) { const push = (1.6 / rd2) * dt; vx += rdx * push; vy += rdy * push; }

      vx *= 0.975; vy *= 0.985; vz *= 0.96;
      x += vx * dt; y += vy * dt; z += vz * dt;

      // Funnel capture check
      let captured = false;
      for (const f of G.funnels) {
        if (f.done) continue;
        const fx = x - f.pos[0], fy = y - f.pos[1];
        if (fx * fx + fy * fy < 0.24) {
          f.count++;
          G.capturedTotal++;
          G.score += 3;
          if (f.count >= f.goal) { f.done = true; G.score += 750; }
          respawn(i, false);
          captured = true;
          break;
        }
      }
      if (captured) continue;
      if (y < -2.45 || Math.abs(x) > 4.6) { respawn(i, false); continue; }

      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;

      const spd = Math.min(1, Math.hypot(vx, vy) * 0.26);
      const nearWell = G.wellActive && ((wx - x) ** 2 + (wy - y) ** 2 < 1.2);
      col[i3]     = nearWell ? 0.25 : (0.95 - spd * 0.35);
      col[i3 + 1] = nearWell ? 0.95 : (0.58 + spd * 0.32);
      col[i3 + 2] = nearWell ? 0.85 : (0.18 + spd * 0.75);
    }

    if (G.alive && G.funnels.every((f) => f.done)) {
      G.score += Math.round(G.timeLeft * 60) + G.wave * 1000;
      spawnWave(G.wave + 1);
    }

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
    // Emitter glow
    const em = proj([0, 2.2, 0], mvp);
    ctx.strokeStyle = 'rgba(251,191,36,0.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(em.x, em.y, 26, 0, Math.PI * 2); ctx.stroke();

    // Repulsor hazard
    const repS = proj(G.repulsor, mvp);
    ctx.strokeStyle = '#fb7185'; ctx.fillStyle = 'rgba(251,113,133,0.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(repS.x, repS.y, 18 + Math.sin(t * 8) * 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fda4af'; ctx.font = '700 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('REPULSOR', repS.x, repS.y - 24);

    // Gravity well tractor ring
    if (G.wellActive) {
      const ws = proj(G.well, mvp);
      ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(ws.x, ws.y, 34 + Math.sin(t * 14) * 5, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(56,189,248,0.45)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(ws.x, ws.y, 58, 0, Math.PI * 2); ctx.stroke();
    }

    // 3 containment funnels
    G.funnels.forEach((f, idx) => {
      const pct = Math.min(100, Math.round((f.count / f.goal) * 100));
      document.getElementById('f' + idx).textContent = pct + '%';
      document.getElementById('b' + idx).style.width = pct + '%';
      ctx.save(); ctx.translate(f.screen.x, f.screen.y);
      ctx.strokeStyle = f.done ? '#34d399' : '#38bdf8';
      ctx.fillStyle = f.done ? 'rgba(52,211,153,0.18)' : 'rgba(56,189,248,0.14)';
      ctx.lineWidth = f.done ? 2.5 : 2;
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3.5;
      ctx.arc(0, 0, 42, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * pct) / 100); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(f.done ? 'LOCKED' : 'F' + f.id + ' ' + pct + '%', 0, 0);
      ctx.restore();
    });

    document.getElementById('kWave').textContent = 'WAVE ' + G.wave;
    document.getElementById('kScore').textContent = String(G.score);
    document.getElementById('kFun').textContent = G.funnels.filter((f) => f.done).length + ' / 3';
    document.getElementById('kTime').textContent = G.timeLeft.toFixed(1) + 's';
    requestAnimationFrame(frame);
  }

  window.__HERDER__ = {
    reset,
    setHandAttached: (v = true) => { G.handAttached = !!v; syncHand(); },
    getState: () => ({
      wave: G.wave, score: G.score, alive: G.alive, handEnabled: G.handEnabled,
      timeLeft: Number(G.timeLeft.toFixed(2)), fps: G.fps, particles: N, capturedTotal: G.capturedTotal,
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
