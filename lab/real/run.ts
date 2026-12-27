import { mkdirSync, statfsSync } from 'node:fs';
import { chromium } from 'playwright';

process.env.HAND_SKIP_CACHE = '1';
import { jsonl, pool, ROOT, transport, writeJson } from '../../bench/lib.ts';
import type { Msg } from '../../src/llm.ts';
import { GRID_MODELS, ModelUnavailable, plannerChat } from '../desk/models.ts';
import { handOnWeb } from './hand-web.ts';
import { meter, readLines } from './spend.ts';
import { CONTEXT, grade, openTask, readState, REAL_TASKS, type CheckResult, type RealTask } from './tasks.ts';

/** A planner model driving hand's MCP tools on web apps from REAL v1. Rules: lab/real/README.md. */
const cap = Number(process.env.HAND_MAX_USD);
const repeats = Number(process.env.LAB_REPEATS ?? 1);
/** planner, or planner:repeats, comma separated. */
const repeatsOf = new Map((process.env.LAB_PLANNERS ?? 'deepseek-v4.1-flash').split(',').filter(Boolean).map((entry): [string, number] => {
  const [planner, times] = entry.split(':');
  return [planner!, Number(times ?? repeats)];
}));
const planners = [...repeatsOf.keys()];
const rounds = Math.max(...repeatsOf.values());
const conc = Number(process.env.LAB_CONC ?? 3);
const maxTurns = Number(process.env.LAB_MAX_TURNS ?? 40);
const only = process.env.LAB_TASKS?.split(',').filter(Boolean);
const split = process.env.LAB_SPLIT;
/** Older outlines are dropped from the conversation: ids in them are stale and they are most of the tokens. */
const OUTLINES_KEPT = 2;

const unknown = [...planners.filter((p) => !(p in GRID_MODELS)), ...(only ?? []).filter((id) => !REAL_TASKS.some((task) => task.id === id))];
if (unknown.length) throw new Error(`unknown planner or task: ${unknown.join(', ')}`);
const tasks = REAL_TASKS.filter((task) => (!only || only.includes(task.id)) && (!split || task.split === split));

// Not runDir(): that clears earlier results, and a stopped run must resume under the same cap.
if (!process.env.HAND_RUN) throw new Error('HAND_RUN is required: it names the results and the spend ledger');
const dir = `${ROOT}/bench/runs/${process.env.HAND_RUN}`;
mkdirSync(dir, { recursive: true });
const out = `${dir}/real`;
const budget = meter(globalThis.fetch, cap, `${out}.ledger.jsonl`);
globalThis.fetch = budget.fetch;
const t = transport();

interface Episode {
  planner: string;
  task: string;
  app: string;
  split: string;
  repeat: number;
  /** false when the spend stop or a refused planner ended it: such an episode is never scored. */
  finished: boolean;
  success: boolean;
  claimedDone: boolean;
  ended: 'done' | 'no-tool-call' | 'turn-limit' | 'error' | 'spend-stop' | 'planner-unavailable';
  turns: number;
  toolCalls: number;
  ms: number;
  plannerUsd: number;
  toolUsd: number;
  plannerIn: number;
  plannerOut: number;
  error?: string;
  checks?: CheckResult[];
  trace: unknown[];
}
const key = (e: { planner: string; task: string; repeat: number }) => `${e.planner}|${e.task}|${e.repeat}`;

const before = readLines<Episode>(`${out}.jsonl`).filter((e): e is Episode => Boolean(e?.finished));
const have = new Set(before.map(key));

const trim = (msgs: Msg[], outlines: number[]) => {
  for (const index of outlines.slice(0, -OUTLINES_KEPT)) msgs[index] = { ...msgs[index]!, content: '(older outline removed)' };
};

async function drive(episode: Episode, task: RealTask, hand: Awaited<ReturnType<typeof handOnWeb>>) {
  const msgs: Msg[] = [
    { role: 'system', content: hand.system },
    { role: 'user', content: task.goal },
  ];
  const outlines: number[] = [];
  for (let turn = 1; turn <= maxTurns; turn++) {
    const reply = await plannerChat(episode.planner, msgs, hand.tools);
    episode.turns = turn;
    episode.plannerUsd += reply.usd;
    episode.plannerIn += reply.inputTokens;
    episode.plannerOut += reply.outputTokens;
    if (!reply.toolCalls.length) {
      episode.trace.push({ turn, text: reply.text.slice(0, 500) });
      episode.ended = 'no-tool-call';
      return;
    }
    msgs.push({ role: 'assistant', content: reply.text ?? '', tool_calls: reply.toolCalls });
    for (const call of reply.toolCalls) {
      const name = call.function.name;
      if (name === 'done') {
        episode.claimedDone = true;
        episode.ended = 'done';
        episode.trace.push({ turn, tool: 'done' });
        return;
      }
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {
        args = {};
      }
      episode.toolCalls++;
      if (process.env.LAB_VERBOSE) console.log(`  ${episode.task} ${turn} ${name} ${JSON.stringify(args).slice(0, 120)}`);
      const result = await hand.call(name, args).catch((error: Error) => {
        if (budget.stopped()) throw error;
        return `hand error: ${error.message.slice(0, 300)}`;
      });
      episode.trace.push({ turn, tool: name, args, result: result.slice(0, name === 'outline' ? 2500 : 600) });
      msgs.push({ role: 'tool', tool_call_id: call.id, content: result });
      if (name === 'outline') outlines.push(msgs.length - 1);
    }
    trim(msgs, outlines);
  }
  episode.ended = 'turn-limit';
}

const jobs = Array.from({ length: rounds }, (_, repeat) => planners.filter((planner) => repeat < repeatsOf.get(planner)!).flatMap((planner) => tasks.map((task) => ({ planner, task, repeat }))))
  .flat()
  .filter((job) => !have.has(key({ ...job, task: job.task.id })));
/** No new episode starts when the disk has less than this free. The run can be resumed later. */
const minFreeGb = Number(process.env.HAND_MIN_FREE_GB ?? 12);
let diskLow = false;
const lowDisk = () => {
  const disk = statfsSync(dir);
  const free = (disk.bavail * disk.bsize) / 2 ** 30;
  if (free < minFreeGb && !diskLow) console.error(`HALTED: ${free.toFixed(2)} GiB free, the floor is ${minFreeGb}`);
  diskLow ||= free < minFreeGb;
  return diskLow;
};
/** Planners the gateway will not serve. They are listed as not run, never scored as failures. */
const refused = new Set<string>();
const browser = await chromium.launch();
console.log(`${jobs.length} episodes to run, ${have.size} already done, cap $${cap}, $${budget.spent().toFixed(4)} already spent`);

const ran = await pool(jobs, conc, async ({ planner, task, repeat }): Promise<Episode | undefined> => {
  if (budget.stopped() || refused.has(planner) || lowDisk()) return undefined;
  const episode: Episode = { planner, task: task.id, app: task.app, split: task.split, repeat, finished: true, success: false, claimedDone: false, ended: 'error', turns: 0, toolCalls: 0, ms: 0, plannerUsd: 0, toolUsd: 0, plannerIn: 0, plannerOut: 0, trace: [] };
  const context = await browser.newContext(CONTEXT);
  const t0 = performance.now();
  try {
    const page = await openTask(context, task);
    const hand = await handOnWeb(context, page, t);
    try {
      await drive(episode, task, hand);
    } catch (error) {
      episode.ended = 'error';
      if (error instanceof ModelUnavailable) {
        refused.add(planner);
        episode.finished = false;
        episode.ended = 'planner-unavailable';
      }
      episode.error = String((error as Error).message ?? error).slice(0, 300);
    }
    episode.toolUsd = hand.toolUsd();
    episode.ms = performance.now() - t0;
    const result = grade(task, await readState(context, task));
    episode.checks = result.checks;
    episode.success = result.pass;
  } catch (error) {
    episode.error ??= String((error as Error).message ?? error).slice(0, 300);
    episode.ms ||= performance.now() - t0;
  } finally {
    await context.close();
  }
  if (budget.stopped() && episode.ended === 'error') {
    episode.finished = false;
    episode.ended = 'spend-stop';
  }
  jsonl(out, episode);
  console.log(`${episode.finished ? (episode.success ? 'PASS' : 'fail') : 'STOP'} ${planner} ${task.id} r${repeat} ended=${episode.ended} turns=${episode.turns} $${(episode.plannerUsd + episode.toolUsd).toFixed(4)} ${(episode.ms / 1000).toFixed(0)}s total=$${budget.spent().toFixed(4)}${episode.error ? ` err=${episode.error.slice(0, 120)}` : ''}`);
  return episode;
});
await browser.close();

const wanted = new Set(planners.flatMap((planner) => tasks.flatMap((task) => Array.from({ length: repeatsOf.get(planner)! }, (_, repeat) => key({ planner, task: task.id, repeat })))));
const scored = [...before, ...ran.filter((e): e is Episode => Boolean(e?.finished))].filter((e) => wanted.has(key(e)));
const done = new Set(scored.map(key));
const notRun = [...wanted].filter((id) => !done.has(id));
const report = (mine: Episode[]) => ({
  episodes: mine.length,
  success: mine.filter((e) => e.success).length,
  successRate: mine.filter((e) => e.success).length / Math.max(1, mine.length),
  claimedDone: mine.filter((e) => e.claimedDone).length,
  falseDone: mine.filter((e) => e.claimedDone && !e.success).length,
  turns: mine.reduce((sum, e) => sum + e.turns, 0) / Math.max(1, mine.length),
  usdPerTask: mine.reduce((sum, e) => sum + e.plannerUsd + e.toolUsd, 0) / Math.max(1, mine.length),
  seconds: mine.reduce((sum, e) => sum + e.ms, 0) / 1000 / Math.max(1, mine.length),
});
const summary = {
  complete: notRun.length === 0,
  capUsd: cap,
  spentUsd: budget.spent(),
  stoppedBySpend: budget.stopped(),
  stoppedByDisk: diskLow,
  plannersRefused: [...refused],
  notRun,
  cells: Object.fromEntries(planners.flatMap((planner) => ['dev', 'held-out'].map((s) => [`${planner} ${s}`, report(scored.filter((e) => e.planner === planner && e.split === s))]))),
};
writeJson(`${out}.summary.json`, summary);
console.log(JSON.stringify(summary, null, 1));
if (budget.stopped()) {
  console.error(`HALTED by the spend stop at $${budget.spent().toFixed(4)} of $${cap}; ${notRun.length} episodes not run`);
  process.exit(3);
}
if (diskLow) process.exit(4);
