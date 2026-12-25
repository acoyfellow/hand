import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const binaries = (process.env.HAND_CUA_BINS ?? '').split(',').filter(Boolean);
if (!binaries.length) throw new Error('set HAND_CUA_BINS to comma-separated cua-driver binary paths');
const out = process.env.HAND_OUT ?? 'bench/runs/cua-startup';
const N = Number(process.env.HAND_REPEATS ?? 60);
const commands = [['--version'], ['list-tools']];
const at = (v: number[], q: number) => Number(([...v].sort((a, b) => a - b)[Math.floor(v.length * q)] as number).toFixed(1));

const arms = binaries.flatMap((binary) => commands.map((args) => ({ binary, args, ms: [] as number[], version: '' })));
for (let i = 0; i <= N; i++)
  for (const arm of i % 2 ? [...arms].reverse() : arms) {
    const start = performance.now();
    const run = Bun.spawnSync([arm.binary, ...arm.args], { stdout: 'pipe', stderr: 'ignore' });
    const ms = performance.now() - start;
    if (run.exitCode !== 0) throw new Error(`${arm.binary} ${arm.args.join(' ')} exited ${run.exitCode}`);
    if (arm.args[0] === '--version') arm.version = run.stdout.toString().trim();
    if (i > 0) arm.ms.push(ms);
  }
const rows = arms.map((arm) => ({
  version: arm.version || arms.find((other) => other.binary === arm.binary && other.version)?.version,
  command: arm.args.join(' '),
  medianMs: at(arm.ms, 0.5),
  p95Ms: at(arm.ms, 0.95),
}));
for (const row of rows) console.log(JSON.stringify(row));
const body = { generatedAt: new Date().toISOString(), repeats: N, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
