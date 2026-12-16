import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cdp } from '../bench/browser.ts';
import { transport } from '../bench/lib.ts';
import { type Msg } from '../src/llm.ts';
import { plannerChat } from './desk/models.ts';
import { ENTRANTS, type Session } from './entrants.ts';

process.env.HAND_SKIP_CACHE = '1';

const CANVAS_TASKS = [
  { id: 'canvas-red-stop', target: 'red-stop', text: 'Click the red stop octagon on the canvas, then call done.' },
  { id: 'canvas-green-play', target: 'green-play', text: 'Click the green play triangle on the canvas, then call done.' },
  { id: 'canvas-blue-plus', target: 'blue-plus', text: 'Click the blue circle with a white plus sign on the canvas, then call done.' },
  { id: 'canvas-yellow-star', target: 'yellow-star', text: 'Click the yellow star on the canvas, then call done.' },
  { id: 'canvas-purple-diamond', target: 'purple-square', text: 'Click the purple diamond on the canvas, then call done.' },
  { id: 'canvas-orange-arrow', target: 'orange-arrow', text: 'Click the orange downward arrow on the canvas, then call done.' },
] as const;

const FIXTURES = new URL('../bench/fixtures/', import.meta.url).pathname;
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: (req) => {
    const p = new URL(req.url).pathname.replace(/^\/+/, '');
    if (p === 'favicon.ico') return new Response(null, { status: 204 });
    return new Response(Bun.file(`${FIXTURES}${p}`));
  },
});
const url = `http://127.0.0.1:${server.port}/canvas.html`;
const VIEWPORT = { width: 1280, height: 800 };
const PLANNER = process.env.LAB_PLANNER ?? 'gemini-4-neon';
const ENTRANT_IDS = (process.env.LAB_ENTRANTS ?? 'hand,agent-browser,playwright-mcp').split(',');
const t = transport();
const browser = await chromium.launch();

interface CanvasEpisode {
  entrant: string;
  planner: string;
  task: string;
  success: boolean;
  turns: number;
  ms: number;
  plannerUsd: number;
  toolUsd: number;
  clicked: string[];
  error?: string;
}

const episodes: CanvasEpisode[] = [];

for (const entrantId of ENTRANT_IDS) {
  const entrant = ENTRANTS[entrantId];
  if (!entrant) throw new Error(`unknown entrant ${entrantId}`);
  for (let i = 0; i < CANVAS_TASKS.length; i++) {
    const task = CANVAS_TASKS[i]!;
    const context = entrant.ownsBrowser ? undefined : await browser.newContext({ viewport: VIEWPORT });
    const page = context ? await context.newPage() : undefined;
    if (page) await page.goto(url, { waitUntil: 'domcontentloaded' });
    let session: Session | undefined;
    const ep: CanvasEpisode = { entrant: entrantId, planner: PLANNER, task: task.id, success: false, turns: 0, ms: 0, plannerUsd: 0, toolUsd: 0, clicked: [] };
    const t0 = performance.now();
    try {
      session = await entrant.start({ page, url, viewport: VIEWPORT, t, sessionId: `canvas-${process.pid}-${entrantId}-${i}` });
      const msgs: Msg[] = [
        { role: 'system', content: session.system },
        { role: 'user', content: task.text },
      ];
      for (let turn = 1; turn <= 6; turn++) {
        ep.turns = turn;
        const reply = await plannerChat(PLANNER, msgs, session.tools);
        ep.plannerUsd += reply.usd;
        if (!reply.toolCalls.length) break;
        msgs.push({ role: 'assistant', content: reply.text, tool_calls: reply.toolCalls });
        let finished = false;
        for (const call of reply.toolCalls) {
          if (call.function.name === 'done') {
            finished = true;
            break;
          }
          const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
          const res = await session.call(call.function.name, args).catch((e: Error) => `error: ${e.message}`);
          msgs.push({ role: 'tool', tool_call_id: call.id, content: res });
        }
        if (finished) break;
      }
      ep.toolUsd = session.toolUsd();
      const state = (await session.state()) as unknown as { clicked?: string[] };
      ep.clicked = state.clicked ?? [];
      ep.success = ep.clicked.includes(task.target);
    } catch (e) {
      ep.error = String((e as Error).message ?? e).slice(0, 200);
    } finally {
      ep.ms = performance.now() - t0;
      await session?.close().catch(() => undefined);
      await context?.close().catch(() => undefined);
    }
    episodes.push(ep);
    console.log(
      `canvas ${entrantId.padEnd(15)} ${task.id.padEnd(24)} ${ep.success ? 'PASS' : 'fail'} turns=${ep.turns} $${(ep.plannerUsd + ep.toolUsd).toFixed(4)} clicked=${JSON.stringify(ep.clicked)}${ep.error ? ` err=${ep.error}` : ''}`,
    );
  }
}

await browser.close();
server.stop(true);

const outDir = 'bench/runs/lab-6/canvas';
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/canvas.jsonl`, `${episodes.map((e) => JSON.stringify(e)).join('\n')}\n`);
const summary = Object.fromEntries(
  ENTRANT_IDS.map((id) => {
    const mine = episodes.filter((e) => e.entrant === id);
    const passed = mine.filter((e) => e.success).length;
    const usd = mine.reduce((s, e) => s + e.plannerUsd + e.toolUsd, 0);
    return [
      id,
      {
        planner: PLANNER,
        tasks: mine.length,
        finished: passed,
        successRate: passed / mine.length,
        usdPerTask: usd / mine.length,
        toolUsdPerTask: mine.reduce((s, e) => s + e.toolUsd, 0) / mine.length,
        medianSeconds: [...mine.map((e) => e.ms / 1000)].sort((a, b) => a - b)[Math.floor(mine.length / 2)] ?? 0,
      },
    ];
  }),
);
writeFileSync(`${outDir}/canvas.summary.json`, `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
