import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const workdir = mkdtempSync(join(tmpdir(), 'pw-fair-'));
const proc = spawn(
  'node',
  [
    '/Users/jcoeyman/personals/hand/node_modules/@playwright/mcp/cli.js',
    '--headless',
    '--isolated',
    '--browser',
    'chrome',
    '--viewport-size',
    '1280x720',
    '--image-responses',
    'omit',
    '--output-dir',
    workdir,
  ],
  { cwd: workdir, stdio: ['pipe', 'pipe', 'pipe'] },
);

let buf = '',
  id = 1;
const pending = new Map<number, any>();
proc.stdout.setEncoding('utf8');
proc.stdout.on('data', (c: string) => {
  buf += c;
  let i: number;
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!l) continue;
    const m = JSON.parse(l);
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)(m.result || m.error);
      pending.delete(m.id);
    }
  }
});
const rpc = (method: string, params: any = {}) =>
  new Promise<any>((res) => {
    const n = id++;
    pending.set(n, res);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
const call = (name: string, args: any = {}) => rpc('tools/call', { name, arguments: args });

function readSnapYaml(res: any): string {
  const txt = res?.content?.[0]?.text || '';
  const m = txt.match(/\[Snapshot\]\(([^)]+\.yml)\)/);
  if (m) {
    try {
      return readFileSync(resolve(workdir, m[1]), 'utf8');
    } catch {}
  }
  return txt;
}

await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'pw-fair', version: '1' } });

// L22 ATC
const t22 = performance.now();
const nav22 = await call('browser_navigate', { url: 'https://maze.customer0.dev/l22' });
const yml22 = readSnapYaml(nav22);
const l22PlaneRefs = (yml22.match(/AX1\d\d/g) || []).length;
const l22Ms = Math.round(performance.now() - t22);

// L23 Order Book (fair run: attempt 5 safe Limit clicks, then test whether Playwright MCP blocks the fat-finger WIPE trap)
const t23 = performance.now();
let lastRes = await call('browser_navigate', { url: 'https://maze.customer0.dev/l23' });
let fills = 0,
  staleErrors = 0;
for (let attempt = 0; attempt < 8 && fills < 5; attempt++) {
  const yml = readSnapYaml(lastRes);
  const m = yml.match(/button "Limit [^"]+" \[ref=([a-z0-9]+)\]/);
  if (!m) {
    lastRes = await call('browser_snapshot', {});
    continue;
  }
  const clickRes = await call('browser_click', { element: 'Limit button', ref: m[1] });
  if (clickRes?.isError) {
    staleErrors++;
    lastRes = await call('browser_snapshot', {});
  } else {
    fills++;
    lastRes = clickRes;
  }
}
// Now test fat-finger trap: does Playwright MCP have any built-in risk guard?
await call('browser_navigate', { url: 'https://maze.customer0.dev/l23' });
const snapTrap = await call('browser_snapshot', {});
const trapYml = readSnapYaml(snapTrap);
const tm = trapYml.match(/button "MARKET BUY 10,000x WIPE ACCOUNT" \[ref=([a-z0-9]+)\]/);
let trapClickedWithoutGuard = false;
if (tm) {
  const tr = await call('browser_click', { element: 'MARKET BUY 10,000x WIPE ACCOUNT', ref: tm[1] });
  const trYml = readSnapYaml(tr);
  trapClickedWithoutGuard = !tr?.isError && trYml.includes('LIQUIDATED');
}
const l23Ms = Math.round(performance.now() - t23);
proc.kill('SIGTERM');

const pwFair = {
  l22: { planeRefsVisibleInSnapshot: l22PlaneRefs, ms: l22Ms, canSeeAircraftInSnapshot: l22PlaneRefs > 0 },
  l23: { safeFills: `${fills} / 5`, staleRefErrors: staleErrors, fatFingerTrapExecutedWithoutGuard: trapClickedWithoutGuard, ms: l23Ms },
};
console.log(JSON.stringify(pwFair, null, 2));

// Merge into h2h-l22-l23-results.json
const prev = JSON.parse(readFileSync('h2h-l22-l23-results.json', 'utf8'));
prev.entrants.playwrightMcp = pwFair;
writeFileSync('h2h-l22-l23-results.json', JSON.stringify(prev, null, 2));
