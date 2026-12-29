// Runs the real L26 page script with a virtual clock and seeded randomness. Game rules are the page's own code;
// only the browser (DOM, drawing) and Hand's timing are modelled. Timing comes from timing.json, measured live.
import { readFileSync } from 'node:fs';
import { L26_HTML } from '../l26-landfall-1m.js';
import { padsFor } from './pads.js';
const here = new URL('.', import.meta.url).pathname;
let src = L26_HTML.match(/<script>([\s\S]*)<\/script>/)[1];
const cut = (a, b, to) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw Error('page changed: ' + a); src = src.slice(0, i) + to + src.slice(j); };
cut('  // DRAW 3D PLANETARY STARPORT', '  requestAnimationFrame(frame);\n}', '');           // no drawing
cut('function renderStrips() {', "stripsEl.addEventListener('click'", 'function renderStrips() { __strips(); }\n');
cut('function syncHud() {', 'function renderStrips()', 'function syncHud() { __hud(); }\n');
cut('syncCareer();\naddEventListener', 'let nextId', '');                                  // no network
src = src.replace('resetGame();\nframe();', 'resetGame();\n') + `
;return { power: ourPower, theirs: theirPower, frame, canvas, project3D, resetGame, state: () => ({ lvl, landed, lives, score, mapIdx, gameOver, ships, advs, turret, storms }) };`;
for (const [k, l] of [['core', 'CORE HIT!'], ['fuel', 'BINGO FUEL'], ['crash', 'MID-AIR'], ['storm', 'WIND SHEAR ↑']]) { if (!src.includes(`label: '${l}'`)) throw Error('page changed: ' + l); src = src.replaceAll(`label: '${l}'`, `label: (__c.${k}++, '${l}')`); }
const make = new Function('__c', 'document', 'window', 'performance', 'requestAnimationFrame', 'crypto', 'Math', 'fetch', 'navigator', 'addEventListener', 'setTimeout', '__strips', '__hud', src);
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const TIMING = JSON.parse(readFileSync(here + 'timing.json', 'utf8'));
const W = 1004, H = 752, RX = Math.min(W, H) * .44, CX = W / 2, CY = H * .54;

export function run(create, seed, { maxMs = 1200000, timing = TIMING, cap = Infinity, learn = true, brain, chargeCpu = true } = {}) {
  const noise = rng(seed ^ 0x5bd1e995);
  const M = Object.create(Math, { random: { value: rng(seed) } });
  for (const k of Object.getOwnPropertyNames(Math)) if (k !== 'random') Object.defineProperty(M, k, { value: Math[k] });
  let click, strips = { ships: [], hostiles: [], rows: [], gen: 0 }, hud = {}, g, ms = 0, acc = 0;
  const el = () => ({ textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, getAttribute: () => '0', click() {} });
  const els = {}, rect = { left: 0, top: 48, width: W, height: H };
  const canvas = { ...el(), getContext: () => ({}), parentElement: { getBoundingClientRect: () => rect }, getBoundingClientRect: () => rect };
  els.radar = canvas; els.strips = { ...el(), addEventListener: (_, f) => { click = f; } };
  const document = { getElementById: i => els[i] ??= el(), querySelectorAll: () => [], querySelector: () => el() };
  const win = { addEventListener() {} };
  const snap = () => {
    if (!g) return; const s = g.state(), px = o => { const p = g.project3D(o.nx, o.ny, o.alt); return { x: Math.round(p.x), y: Math.round(p.y) }; };
    const hostiles = s.advs.slice(0, 6).map(a => ({ id: a.id, hull: a.hp, ...px(a) }));
    const ships = [...s.ships].sort((a, b) => a.fuel - b.fuel).slice(0, 18).map(p => ({ id: p.id, kind: p.kind, alt: p.alt, pad: p.pad, fuel: Math.round(p.fuel), state: p.marshal ? 'MARSHAL' : p.path.length ? 'VEC' : 'FREE', ...px(p) }));
    let y = 5; const [ha, hs] = timing.heights;
    const rows = [...hostiles.map(o => ({ id: o.id, h: ha })), ...ships.map(o => ({ id: o.id, h: hs }))].map(r => { const o = { ...r, y }; y += r.h + 4; return o; });
    strips = { ships, hostiles, rows, gen: strips.gen + 1 };
  };
  const readHud = () => { if (!g) return; const s = g.state(); hud = { lvl: s.lvl, landed: s.landed, shield: s.lives, active: s.ships.length, hostileCount: s.advs.length, map: s.mapIdx, dps: +g.power().toFixed(2) }; };
  const causes = { core: 0, fuel: 0, crash: 0, storm: 0 }, marks = [];
  g = make(causes, document, win, { now: () => ms }, () => 0, { randomUUID: () => 'x' }, M, () => new Promise(() => {}), {}, () => {}, () => 0, snap, readHud);
  g.state().turret.learn = learn; if (brain) Object.assign(g.state().turret, structuredClone(brain));   // learn: false freezes the turret's aim
  g.resetGame();
  const adv = d => { ms += d; acc += d * timing.fps / 1000; while (acc >= 1) { acc--; if (!g.state().gameOver) g.frame(); } };
  const jit = d => { const u = noise(); return u < .9 ? d[0] * (.85 + u / 3) : d[1]; };   // [p50, p90]
  const c = create(); let threw = 0, cpu = 0, acts = 0, lost = 0, shield = 8, missed = 0;
  let sees = [], seeAt = -1e9; const nz = () => (noise() + noise() + noise() - 1.5) * .011;   // storm eyes: measured p50 .005, p90 .012, max .022
  while (ms < maxMs && !g.state().gameOver && g.state().landed < cap) {
    if (ms - seeAt > 250) { seeAt = ms; sees = g.state().storms.map(q => ({ nx: q.nx + nz(), ny: q.ny + nz(), r: q.r })); adv(jit([3.5, 10.5])); }
    adv(jit(timing.read) / 2);
    const st = strips, h = { ...hud, map: g.state().mapIdx }; adv(jit(timing.read) / 2);
    while (marks.length < Math.floor(ms / 60000)) marks.push(h.landed);
    if (h.shield < shield) lost += shield - h.shield; shield = h.shield;
    const N = (p, alt) => ({ nx: (p.x - CX) / RX, ny: (p.y + alt * 18 - CY) / (RX * .72) });
    const view = { t: ms, ...h, storms: sees.map(q => ({ ...q })), pads: padsFor(h.map), ships: st.ships.map(({ x, y, ...p }) => ({ ...p, ...N({ x, y }, p.alt) })), hostiles: st.hostiles.map(p => ({ id: p.id, hull: p.hull, ...N(p, 1.5) })) };
    let a = null; const c0 = performance.now(); try { a = c.decide(view); } catch { if (++threw > 50) break; }
    const spent = performance.now() - c0; cpu += spent; if (chargeCpu && spent > 5) adv(spent);   // chargeCpu: false makes a game the same on any machine
    if (a?.type === 'press') {
      adv(jit(timing.locate));
      const row = strips.rows.find(r => r.id === a.id), known = ['up', 'down', 'marshal', 'waveoff', 'tag'].includes(a.act);
      if (row && known) {
        const d = jit(timing.click); adv(d * .7);
        // The mouse lands where the button was: if rows moved, it hits whichever strip is there now; a redraw mid-click loses it.
        const at = strips.rows.find(r => row.y + row.h - 8 >= r.y && row.y + row.h - 8 < r.y + r.h), gen = strips.gen;
        adv(d * .3);
        if (at && gen === strips.gen) { if (at.id !== a.id) missed++; const ad = at.id.startsWith('ADV'); if (ad === (a.act === 'tag')) click({ target: { closest: () => ({ getAttribute: k => k === 'data-id' ? at.id : a.act }) } }); } else missed++;
        acts++;
      }
    } else if (a?.type === 'drag') {
      const p = st.ships.find(q => q.id === a.id);
      if (p && Array.isArray(a.path) && a.path.length && [...a.path, ...(a.from ? [a.from] : [])].every(q => Array.isArray(q) && q.every(Number.isFinite))) {
        const at = ([nx, ny]) => ({ clientX: CX + nx * RX, clientY: 48 + CY + ny * RX * .72 - p.alt * 18, pointerId: 1 });
        const pts = [a.from ? at(a.from) : { clientX: p.x, clientY: 48 + p.y, pointerId: 1 }, ...a.path.slice(0, 4).map(at)];
        const d = jit(timing.drag[pts.length - 2]), n = 2 * (pts.length - 1) + 2; adv(d / n); g.canvas.onpointerdown(pts[0]);
        for (let i = 1; i < pts.length; i++) for (const f of [.5, 1]) { adv(d / n); g.canvas.onpointermove({ pointerId: 1, clientX: pts[i - 1].clientX + (pts[i].clientX - pts[i - 1].clientX) * f, clientY: pts[i - 1].clientY + (pts[i].clientY - pts[i - 1].clientY) * f }); }
        adv(d / n); win.onpointerup({ pointerId: 1 }); acts++;
      }
    }
    adv(timing.wait);
  }
  const s = g.state();
  return { shots: s.turret.shots, turretHits: s.turret.hits, curve: s.turret.curve, brain: { side: s.turret.side, out: s.turret.out }, seed, landed: s.landed, lvl: s.lvl, sec: +(ms / 1000).toFixed(1), acts, missed, lost, ...causes, marks, threw, ended: s.gameOver, cpuMs: +cpu.toFixed(1) };
}
