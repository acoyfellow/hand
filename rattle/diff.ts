// Differential oracle: proved Rattle ELF vs real hand TargetLinkGuard / KillSwitch / InputArbiter.
import { createHash } from 'node:crypto';
import { InputArbiter, KillSwitch } from '../src/safety.ts';
import { TargetLinkGuard } from '../src/security.ts';

const BIN = process.argv[2];
if (!BIN) {
  console.error('usage: bun rattle/diff.ts <path-to-hand_guard-bin>');
  process.exit(2);
}

let s = 0x1234567 >>> 0;
const rnd = () => ((s ^= s << 13), (s ^= s >>> 17), (s ^= s << 5), s >>> 0);
type Rec = [number, number, number, number];

function corpus(): Rec[] {
  const recs: Rec[] = [];
  for (let t = 0; t < 4000; t++) {
    recs.push([0, 0, 0, 0]);
    const c = 1 + (rnd() % 40);
    recs.push([5, 0, 0, c]);
    let clock = rnd() % 200;
    const len = 5 + (rnd() % 60);
    for (let k = 0; k < len; k++) {
      const op = [1, 1, 1, 2, 3, 3, 4][rnd() % 7]!;
      if (op === 4) {
        clock += rnd() % 3 === 0 ? 0 : rnd() % 600;
        if (rnd() % 9 === 0) clock = Math.max(0, clock - 400);
        clock = Math.min(clock, 65535);
        recs.push([4, clock >> 8, clock & 255, c]);
      } else {
        recs.push([op, rnd() % 5, rnd() % 5, 0]);
      }
    }
  }
  return recs;
}

const sid = (i: number, empty: boolean) => (empty && i === 0 ? '' : `s${i}`);
const tid = (i: number, empty: boolean) => (empty && i === 0 ? '' : `t${i}`);

function tsRun(recs: Rec[], empty: boolean) {
  let g = new TargetLinkGuard();
  let ks = new KillSwitch(8);
  let out = '';
  let exclusivityViolations = 0;
  for (const [op, a, b, c] of recs) {
    if (op === 0) {
      g = new TargetLinkGuard();
      out += '0';
    } else if (op === 1) {
      out += g.link(sid(a & 7, empty), tid(b & 7, empty)).ok ? '1' : '0';
    } else if (op === 2) {
      g.unlink(sid(a & 7, empty));
      out += '-';
    } else if (op === 3) {
      out += g.authorize(sid(a & 7, empty), tid(b & 7, empty)).allowed ? '1' : '0';
    } else if (op === 4) {
      const fired = ks.onEscape(a * 256 + b);
      out += fired ? 'K' : ks.stopped ? 's' : '.';
    } else if (op === 5) {
      ks = new KillSwitch(c * 8);
      out += '_';
    }
    if (op === 1 || op === 2) {
      for (let t = 0; t < 5; t++) {
        let holders = 0;
        for (let x = 0; x < 5; x++) {
          if (g.authorize(sid(x, empty), tid(t, empty)).allowed) holders++;
        }
        if (holders > 1) exclusivityViolations++;
      }
    }
  }
  return { out, exclusivityViolations };
}

function wire(recs: Rec[]) {
  const n = Math.ceil(recs.length / 1024) * 1024;
  const buf = Buffer.alloc(n * 4, 255);
  recs.forEach((r, i) => buf.set(r, i * 4));
  return buf;
}

function cmp(name: string, ts: string, rt: string) {
  let mismatches = 0;
  let firstMismatch = -1;
  for (let i = 0; i < Math.max(ts.length, rt.length); i++) {
    if (ts[i] !== rt[i]) {
      mismatches++;
      if (firstMismatch < 0) firstMismatch = i;
    }
  }
  return { name, outputs: rt.length, mismatches, firstMismatch };
}

let failed = false;
const results: unknown[] = [];

for (const empty of [false, true]) {
  const recs = corpus();
  const t0 = performance.now();
  const rt = Bun.spawnSync([BIN], { stdin: wire(recs) }).stdout.toString();
  const tRt = performance.now() - t0;
  const ts = tsRun(recs, empty);
  const r = cmp(empty ? 'B: ids include "" (empty string)' : 'A: non-empty ids', ts.out, rt);
  if (r.mismatches > 0 || ts.exclusivityViolations > 0) failed = true;
  results.push({
    ...r,
    tsExclusivityViolations: ts.exclusivityViolations,
    rattleMs: +tRt.toFixed(1),
    sha256: createHash('sha256').update(rt).digest('hex'),
  });
}

const KINDS = ['keyDown', 'keyUp', 'flagsChanged', 'mouseDown', 'mouseUp', 'mouseMove', 'mouseDrag', 'scroll'] as const;
const arecs: Rec[] = [];
const tsA: string[] = [];
for (let k = 0; k < 8; k++) {
  for (let f = 0; f < 32; f++) {
    const esc = !!(f & 1);
    const tagged = !!(f & 2);
    const busy = !!(f & 4);
    const fired = !!(f & 8);
    const moves = !!(f & 16);
    const isEscDown = k === 0 && esc;
    if (fired && !isEscDown) continue;
    const arb = new InputArbiter({ moveThreshold: moves ? 1 : 1000 });
    if (fired) arb.observe({ kind: 'keyDown', key: 'Escape', timeMs: 0 }, false);
    const d = arb.observe({ kind: KINDS[k], key: esc ? 'Escape' : 'a', timeMs: 1, userData: tagged ? 0x48414e4441580001n : undefined }, busy);
    tsA.push(d === 'ignore' ? '0' : d === 'interrupt' ? '1' : '2');
    arecs.push([6, k, f, 0]);
  }
}
const rtA = Bun.spawnSync([BIN], { stdin: wire(arecs) }).stdout.toString();
const rA = cmp('InputArbiter decision table', tsA.join(''), rtA);
if (rA.mismatches > 0) failed = true;
results.push(rA);

console.log(JSON.stringify(results, null, 2));
if (failed) process.exit(1);
