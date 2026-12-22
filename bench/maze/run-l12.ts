// Real `hand` playing L12 // MULTIPLEXER (4-pane concurrent P1 SLA triage via zero-settle Hand.batch())
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const url = process.argv[2] ?? 'https://maze.customer0.dev/l12';
const targetWaves = Number(process.env.WAVES ?? '5');

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean((window as unknown as { __MUX__?: unknown }).__MUX__));

const cdp = await context.newCDPSession(page);
const device = await browserDevice(cdp, { showCursor: false });
const hand = new Hand(noClef, device, {
  model: 'clef-2',
  method: 'ax_text',
  tau: 0.5,
  minMargin: 0.6,
  riskTau: 0.5,
  injectionTau: 0.5,
  verify: false,
  localMatch: true,
});

type PaneState = { id: string; active: boolean; sla: number; code: string | null; msg: string | null };
type MuxState = { wave: number; resolved: number; breaches: number; score: number; panes: PaneState[] };

const t0 = performance.now();
while (true) {
  const st: MuxState = await page.evaluate(() => (window as unknown as { __MUX__: { getState(): MuxState } }).__MUX__.getState());
  if (st.wave > targetWaves) break;
  // Sort active P1 panes by tightest SLA first and fire one zero-settle Hand.batch() burst across all 4 panes!
  const urgent = st.panes.filter((p) => p.active && p.msg).sort((a, b) => a.sla - b.sla);
  const steps = urgent
    .map((p) => {
      const m = p.msg?.match(/runbook:\s*([A-Z ]+)$/);
      return m ? { kind: 'click' as const, target: `${p.id.toUpperCase()}: ${m[1].trim()}`, confirm: true } : null;
    })
    .filter((x): x is { kind: 'click'; target: string; confirm: true } => Boolean(x));
  if (steps.length) await hand.batch(steps);
  else await new Promise((r) => setTimeout(r, 40));
}

const finalSt: MuxState = await page.evaluate(() => (window as unknown as { __MUX__: { getState(): MuxState } }).__MUX__.getState());
const wallMs = Math.round(performance.now() - t0);
console.log('L12_RESULT:', JSON.stringify({ ...finalSt, wallMs }));

await context.close();
await browser.close();
