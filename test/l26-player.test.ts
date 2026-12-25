import { expect, test } from 'bun:test';

const load = (file: string): Promise<any> => import(new URL(`../bench/maze/l26-player/${file}`, import.meta.url).href);

// Runs the real L26 page script on a virtual clock. The player before this one died after about 96 seconds.
test('L26 player outlasts 3 seeded two-minute games and lands ships', async () => {
  const [{ run }, { create }] = await Promise.all([load('sim.js'), load('plan.js')]);
  for (const seed of [11, 12, 13]) {
    const r = run(create, seed, { maxMs: 120_000 });
    expect(r.threw).toBe(0);
    expect(r.ended).toBe(false);
    expect(r.landed).toBeGreaterThan(50);
  }
}, 60_000);
