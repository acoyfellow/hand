// Flight planner with weather: predicts every ship's whole route, when storms will lift it to alt 2, and where routes meet.
const P = { SEP: .068, SEP2: .062, SOON: 1.7, RE: 420, REDO: 1400, AIM: .058, MARG: .012, LOOK: 12, wSide: 1.0, upCost: .3 };
const DT = .25, K = 48;
export function create() {
  const SPD = { SCT: .085, SHU: .072, MED: .095, ARK: .052, TTN: .042 }, RX = 331;
  const mem = new Map(); let sig = '', gen = 0, tagged = null, tagAt = -1e9; const stm = [];
  const num = id => +id.replace(/\D/g, '');
  // flight along waypoints from (x,y): fills X,Y at DT steps, then carries straight on
  const fly = (x, y, wps, sp, hx, hy) => {
    const X = new Float64Array(K + 1), Y = new Float64Array(K + 1); let i = 0; X[0] = x; Y[0] = y;
    for (let k = 1; k <= K; k++) { let left = sp * DT; while (i < wps.length) { const dx = wps[i][0] - x, dy = wps[i][1] - y, d = Math.hypot(dx, dy); if (d > 1e-6) { hx = dx / d; hy = dy / d; } if (d <= left) { x = wps[i][0]; y = wps[i][1]; left -= d; i++; } else break; } x += hx * left; y += hy * left; X[k] = x; Y[k] = y; }
    return [X, Y];
  };
  return { decide(v) {
    const now = v.t, s2 = v.ships.map(s => s.id + s.nx.toFixed(3) + s.ny.toFixed(3) + s.alt).join(); if (s2 !== sig) { sig = s2; gen = now; }
    const age = Math.min(.25, (now - gen) / 1000 + .05);
    // storms: smoothed position and drift, then their track
    (v.storms || []).forEach((q, i) => { const m = stm[i]; if (!m) { stm[i] = { x: q.nx, y: q.ny, r: q.r, vx: 0, vy: 0, t: now, h: [[now, q.nx, q.ny]] }; return; } if (m.lx === q.nx && m.ly === q.ny) return; m.lx = q.nx; m.ly = q.ny; m.h.push([now, q.nx, q.ny]); while (m.h.length > 28 || now - m.h[0][0] > 7000) m.h.shift();
      const H = m.h, n = H.length; let st = 0, sx = 0, sy = 0, stt = 0, stx = 0, sty = 0; for (const [t, x, y] of H) { const u = (t - now) / 1000; st += u; sx += x; sy += y; stt += u * u; stx += u * x; sty += u * y; } const D = n * stt - st * st; if (D > 1 && n > 5) { m.vx = (n * stx - st * sx) / D; m.vy = (n * sty - st * sy) / D; m.x = (sx - m.vx * st) / n; m.y = (sy - m.vy * st) / n; if (Math.hypot(m.x - q.nx, m.y - q.ny) > .03) { m.h = [[now, q.nx, q.ny]]; m.x = q.nx; m.y = q.ny; } } else { m.x = q.nx; m.y = q.ny; } m.t = now; });
    const ST = stm.map(m => { const X = [], Y = []; let x = m.x, y = m.y, vx = m.vx, vy = m.vy; for (let k = 0; k <= K; k++) { X.push(x); Y.push(y); x += vx * DT; y += vy * DT; if (Math.hypot(x, y) > .585 && x * vx + y * vy > 0) { vx = -vx; vy = -vy; } } return { X, Y, r: m.r }; });
    const wet = (x, y, k, g) => { for (const q of ST) { const dx = x - q.X[k], dy = y - q.Y[k], r = q.r + g; if (dx * dx + dy * dy < r * r) return q; } return null; };
    const L = [], ids = new Set();
    // where on the pad to touch down when arriving at step k: the side away from a storm
    const aimAt = (pad, k) => { const q = wet(pad[0], pad[1], Math.min(K, k), P.MARG + P.AIM); if (!q) return pad; let dx = pad[0] - q.X[Math.min(K, k)], dy = pad[1] - q.Y[Math.min(K, k)], d = Math.hypot(dx, dy) || 1; return [pad[0] + dx / d * P.AIM, pad[1] + dy / d * P.AIM]; };
    // level over time at altitude a: storms lift low ships to 2, touchdown removes them (9 = gone)
    const levels = (F, a, pad, land) => { const E = new Uint8Array(K + 1); let e = a, done = 0; for (let k = 0; k <= K; k++) { if (!done && e < 2 && wet(F[0][k], F[1][k], k, 0)) e = 2; if (!done && land && e === 0 && Math.hypot(F[0][k] - pad[0], F[1][k] - pad[1]) < .072) done = 1; E[k] = done ? 9 : e; } return E; };
    for (const s of v.ships) {
      const pad = v.pads[s.pad]; if (!pad) continue;
      ids.add(s.id); let m = mem.get(s.id); if (!m) mem.set(s.id, m = { act: -1e9, drag: -1e9, exp: s.alt, px: s.nx, py: s.ny, pt: gen, hx: -s.nx, hy: -s.ny, pad: s.pad, wps: [] });
      if (m.pt !== gen) { const d = Math.hypot(s.nx - m.px, s.ny - m.py); if (d > .004) { m.hx = (s.nx - m.px) / d; m.hy = (s.ny - m.py) / d; m.px = s.nx; m.py = s.ny; } m.pt = gen; }
      if (gen > m.act + 130) m.exp = s.alt;
      if (m.pad !== s.pad) { m.pad = s.pad; m.drag = -1e9; m.wps = []; }
      const sp = SPD[s.kind], hl = Math.hypot(m.hx, m.hy) || 1; let hx = m.hx / hl, hy = m.hy / hl;
      while (m.wps.length > 1 && Math.hypot(m.wps[0][0] - s.nx, m.wps[0][1] - s.ny) < .045) m.wps.shift();
      const fresh = now - m.drag < P.RE; let on = fresh;
      if (!fresh && m.wps.length) { const w = m.wps[0], dx = w[0] - s.nx, dy = w[1] - s.ny, d = Math.hypot(dx, dy), al = (dx * hx + dy * hy) / (d || 1); on = d < .05 ? (m.wps.length > 1 || al > .5 || d < .02) : al > .93; }
      const wps = on ? m.wps : [], q = wps[0]; if (q) { const dx = q[0] - s.nx, dy = q[1] - s.ny, d = Math.hypot(dx, dy); if (d > .01) { hx = dx / d; hy = dy / d; } }
      const x = s.nx + hx * sp * age, y = s.ny + hy * sp * age, F = fly(x, y, wps, sp, hx, hy);
      const p = { id: s.id, n: num(s.id), alt: m.exp, seen: s.alt, x, y, sp, hx, hy, on, pad, m, F, d: Math.hypot(pad[0] - x, pad[1] - y), fuel: s.fuel };
      p.lv = [0, 1, 2, 3].map(a => null); p.E = levels(F, p.alt, pad, on); L.push(p);
    }
    if (now % 5000 < 30) for (const k of [...mem.keys()]) if (!ids.has(k)) mem.delete(k);
    // first time (s) that flight F with levels E meets anyone
    const meet = (p, F, E, sep, T) => { let best = 99; const kk = Math.min(K, Math.ceil(T / DT)), s2 = sep * sep; for (const o of L) { if (o === p) continue; for (let k = 0; k <= kk && k * DT < best; k++) { if (E[k] === 9) break; if (E[k] !== o.E[k]) continue; const dx = F[0][k] - o.F[0][k], dy = F[1][k] - o.F[1][k]; if (dx * dx + dy * dy < s2) { best = k * DT; break; } } } return best; };
    const lev = (p, a) => p.lv[a] || (p.lv[a] = levels(p.F, a, p.pad, p.on));
    const c = [], ready = p => now - p.m.act > 60, press = (p, act) => () => { p.m.act = now; p.m.exp = p.alt + (act === 'up' ? 1 : -1); return { type: 'press', id: p.id, act }; };
    // a point to grab this ship by that will not pick up an older ship or a hostile
    const grab = p => { const sx = (x, y, a) => [x * RX, y * RX * .72 - a * 18], [px, py] = sx(p.x, p.y, p.seen);
      const free = (x, y) => L.every(o => { if (o === p || o.n > p.n) return true; const [a, b] = sx(o.x, o.y, o.seen); return Math.hypot(a - x, b - y) > 41; }) && v.hostiles.every(h => { const [a, b] = sx(h.nx, h.ny, 1.5); return Math.hypot(a - x, b - y) > 38; });
      let f = null; if (free(px, py)) f = [px, py]; else { const th = Math.atan2(p.hy * .72, p.hx); for (const k of [0, .7, -.7, 1.4, -1.4, 2.2, -2.2, 3.1]) { const x = px + Math.cos(th + k) * 27, y = py + Math.sin(th + k) * 27; if (free(x, y)) { f = [x, y]; break; } } } return f && [f[0] / RX, (f[1] + p.seen * 18) / (RX * .72)]; };
    // best route to the pad: direct or around, by arrival time, storm over the pad at arrival, and conflicts
    const route = (p, sides) => { let best = null; const direct = p.d / p.sp, ux = (p.pad[0] - p.x) / (p.d || 1), uy = (p.pad[1] - p.y) / (p.d || 1);
      const low = p.alt > 1 ? 0 : p.alt;
      for (const [al, si] of sides) { const W = si ? [[p.x + ux * p.d * al - uy * si, p.y + uy * p.d * al + ux * si]] : []; if (si && Math.hypot(W[0][0], W[0][1]) > 1.02) continue;
        const len = si ? Math.hypot(W[0][0] - p.x, W[0][1] - p.y) + Math.hypot(p.pad[0] - W[0][0], p.pad[1] - W[0][1]) : p.d, t = len / p.sp, k = Math.round(t / DT), aim = aimAt(p.pad, k), wps = [...W, aim], F = fly(p.x, p.y, wps, p.sp, p.hx, p.hy);
        const blocked = k <= K && wet(aim[0], aim[1], k, .004), E0 = levels(F, low, p.pad, true), m0 = meet(p, F, E0, P.SEP, P.LOOK), mc = low === p.alt ? m0 : meet(p, F, levels(F, p.alt, p.pad, true), P.SEP2, 2.5);
        const cost = t + (blocked ? 9 : 0) + (m0 < 90 ? 7 / (1 + m0 * .35) : 0) + (mc < 90 ? 14 / (1 + mc) : 0) + (si ? .5 : 0); if (!best || cost < best.cost) best = { cost, wps, m0, mc, t, blocked }; }
      return best; };
    const SIDES = [[0, 0], [.5, .12], [.5, -.12], [.5, .25], [.5, -.25], [.4, .42], [.4, -.42], [-.3, .3], [-.3, -.3]];
    const drag = (p, r, f) => () => { p.m.drag = now; p.m.wps = r.wps.map(w => [...w]); return { type: 'drag', id: p.id, path: r.wps, from: f }; };
    // 1. conflicts about to happen
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; let t = -1; for (let k = 0; k * DT <= P.SOON; k++) { if (a.E[k] === 9 || b.E[k] === 9) break; if (a.E[k] === b.E[k] && Math.hypot(a.F[0][k] - b.F[0][k], a.F[1][k] - b.F[1][k]) < P.SEP2) { t = k * DT; break; } }
      if (t < 0) continue; let best = null;
      for (const p of [a, b]) if (ready(p)) for (const act of ['down', 'up']) { const na = p.alt + (act === 'up' ? 1 : -1); if (na < 0 || na > 3) continue; if (na < 2 && wet(p.x, p.y, 0, .01)) continue; const w = Math.min(6, meet(p, p.F, lev(p, na), P.SEP2, 6)) - (na === 3 ? .8 : 0) - (act === 'up' ? P.upCost : 0); if (w > t + .2 && (!best || w > best.w)) best = { w, go: press(p, act) }; }
      if (!best || best.w < t + 1.2) for (const p of [a, b]) if (now - p.m.drag > 300) { const r = route(p, SIDES), f = r && grab(p); if (f && r.mc > t + .4 && (!best || r.mc > best.w + .5)) best = { w: Math.min(6, r.mc), go: drag(p, r, f) }; }
      if (best) c.push([1000 / (t + .2), best.go]);
    }
    // 2. turret
    const reload = Math.max(.28, 1.05 - v.turret * .075), dps = (v.turret >= 5 ? 1 : .45 + v.turret * .11) / reload, hs = .068 + v.lvl * .005;
    const T = v.hostiles.map(h => { const d = Math.hypot(h.nx, h.ny); return { id: h.id, hull: h.hull, d, left: (d - .09) / hs }; }).filter(h => h.d < .95);
    if (T.length) {
      const can = T.filter(h => (h.hull - .3) / dps < h.left).sort((a, b) => a.d - b.d), cur = can.find(h => h.id === tagged), b = cur || can[0] || T.sort((a, b) => b.d - a.d)[0];
      if (b.id !== tagged || now - tagAt > 2500) c.push([b.id !== tagged ? 400 : 20, () => { tagged = b.id; tagAt = now; return { type: 'press', id: b.id, act: 'tag' }; }]);
    }
    for (const p of L) {
      const since = now - p.m.drag;
      // 3. route to the pad, or re-route if a storm will be sitting on it at arrival
      if (!p.on && since > P.RE) { const f = grab(p); if (f) { const r = route(p, SIDES); if (r) c.push([(p.alt === 3 ? 60 : 90) + 60 / (1 + p.d * 3), drag(p, r, f)]); } }
      else if (p.on && since > P.REDO && p.d < .5) { let left = 0, x = p.x, y = p.y; for (const w of p.m.wps) { left += Math.hypot(w[0] - x, w[1] - y); x = w[0]; y = w[1]; } const k = Math.min(K, Math.round(left / p.sp / DT)); if (wet(x, y, k, 0)) { const r = route(p, SIDES), f = r && !r.blocked && grab(p); if (f) c.push([65, drag(p, r, f)]); } }
      // 4. go down as soon as the lower level is clear for the rest of the flight
      if (p.alt > 0 && p.on && ready(p) && (p.alt > 2 || !wet(p.x, p.y, 0, .006))) {
        const na = p.alt - 1, w = meet(p, p.F, lev(p, na), P.SEP, P.LOOK), stay = meet(p, p.F, p.E, P.SEP, P.LOOK);
        if (w > 90 || w > stay + 1 || (na > 0 && w > 1.2 && meet(p, p.F, lev(p, na - 1), P.SEP, P.LOOK) > 90)) c.push([(p.alt === 3 ? 110 : 70) + 90 / (1 + p.d / p.sp), press(p, 'down')]);
      }
    }
    if (!c.length) return null; let b = c[0]; for (const x of c) if (x[0] > b[0]) b = x; return b[1]();
  } };
}
