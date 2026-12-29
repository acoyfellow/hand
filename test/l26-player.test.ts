import { expect, test } from 'bun:test';

const load = (file: string): Promise<any> => import(new URL(`../bench/maze/l26-player/${file}`, import.meta.url).href);

// Runs the real L26 page script on a virtual clock. The player before this one died after about 96 seconds.
test('L26 player outlasts 3 seeded two-minute games and lands ships', async () => {
  const [{ run }, { create }] = await Promise.all([load('sim.js'), load('plan.js')]);
  for (const seed of [11, 12, 13]) {
    const r = run(create, seed, { maxMs: 120_000, chargeCpu: false });
    expect(r.threw).toBe(0);
    expect(r.ended).toBe(false);
    expect(r.landed).toBeGreaterThan(50);
  }
}, 60_000);

// Same games with learning on and with the aim frozen at its untaught start.
test('L26 turret learns to hit from its own misses, and that keeps the starport alive', async () => {
  const [{ run }, { create }] = await Promise.all([load('sim.js'), load('plan.js')]);
  const rate = (r: any) => r.turretHits / r.shots;
  for (const seed of [21, 22, 23]) {
    const taught = run(create, seed, { maxMs: 180_000, chargeCpu: false });
    const frozen = run(create, seed, { maxMs: 180_000, learn: false, chargeCpu: false });
    expect(frozen.brain.side).toEqual([0, 0, 0, 0]);
    expect(rate(frozen)).toBeLessThan(0.45);
    expect(rate(taught)).toBeGreaterThan(0.7);
    expect(frozen.ended).toBe(true);
    expect(taught.ended).toBe(false);
  }
}, 60_000);
