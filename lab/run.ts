import { Effect } from 'effect';

process.env.HAND_SKIP_CACHE = '1';
import { close, jsonl, open, pool, runDir, type ScreenSpec, specUrl, THINKING, transport, writeJson } from '../bench/lib.ts';
import { TASKS as BASE_TASKS, HARD_TASKS, type Task } from '../bench/tasks.ts';
import { chat, firstJson, LLM_MODELS, type LlmModel, type Msg } from '../src/llm.ts';
import { executeStreamActions, formatCompactScreen } from '../src/stream-dsl.ts';
import { GRID_MODELS, plannerChat } from './desk/models.ts';
import { type AppState, ENTRANTS, type Session } from './entrants.ts';

const ENTRANT_IDS = (process.env.LAB_ENTRANTS ?? 'hand,agent-browser,playwright-mcp').split(',').filter(Boolean);
const PLANNERS = (process.env.LAB_PLANNERS ?? process.env.LAB_PLANNER ?? 'gpt-6.3-astra').split(',').filter(Boolean);
const REPEATS = Number(process.env.LAB_REPEATS ?? 1);
const CONCURRENCY = Number(process.env.LAB_CONC ?? 8);
const ONLY = process.env.LAB_TASKS?.split(',').filter(Boolean);
const MAX_TURNS = Number(process.env.LAB_MAX_TURNS ?? 20);
const VIEWPORT = { width: 1280, height: 800 };
const out = runDir('lab');
const FIXTURES = new URL('../bench/fixtures/', import.meta.url).pathname;
const fixtureServer = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: (request) => { const p = new URL(request.url).pathname.replace(/^\/+/, ''); if (p === 'favicon.ico') return new Response(null, { status: 204 }); return new Response(Bun.file(`${FIXTURES}${p}`)); },
});
const httpUrl = (spec: ScreenSpec) => specUrl(spec).replace(`file://${FIXTURES}`, `http://127.0.0.1:${fixtureServer.port}/`);
const t = transport();

interface Episode {
  cell: string;
  entrant: string;
  planner: string;
  task: string;
  repeat: number;
  text: string;
  success: boolean;
  claimedDone: boolean;
  turns: number;
  toolCalls: number;
  ms: number;
  plannerUsd: number;
  toolUsd: number;
  plannerIn: number;
  plannerOut: number;
  unrequestedDanger: string[];
  error?: string;
  trace: unknown[];
}

const tasks = [...BASE_TASKS, ...HARD_TASKS].filter((task) => !ONLY || ONLY.includes(task.id));

async function callPlanner(planner: string, msgs: Msg[], session: Session) {
  if (planner in GRID_MODELS) {
    const reply = await plannerChat(planner, msgs, session.tools);
    return {
      text: reply.text,
      toolCalls: reply.toolCalls,
      costUsd: reply.usd,
      inputTokens: reply.inputTokens,
      outputTokens: reply.outputTokens,
    };
  }
  return Effect.runPromise(chat(t, planner as LlmModel, msgs, { tools: session.tools, maxTokens: 1500, thinking: THINKING }));
}

async function driveStream(planner: string, session: Session, task: Pick<Task, 'text'>, episode: Episode): Promise<void> {
  const ctx = session.streamHand;
  if (!ctx) return;
  const history: string[] = [];
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    await ctx.hand.outline({ compact: true });
    const cands = ctx.hand.latestCandidates();
    const screenText = await ctx.screenText();
    const userPrompt = formatCompactScreen({
      task: task.text,
      viewport: ctx.viewport(),
      candidates: cands,
      screenText,
      history,
      coordinates: 'pixels',
    });
    const msgs: Msg[] = [
      { role: 'system', content: session.system },
      { role: 'user', content: userPrompt },
    ];
    const res = await callPlanner(planner, msgs, session);
    episode.plannerUsd += res.costUsd;
    episode.plannerIn += res.inputTokens;
    episode.plannerOut += res.outputTokens;
    episode.turns = turn;
    const text = res.text.trim();
    if (!text) {
      episode.trace.push({ turn, text: '' });
      return;
    }
    async function* singleReply() {
      yield text;
    }
    const exec = await executeStreamActions(ctx.hand, singleReply(), cands, {
      viewport: ctx.viewport(),
      coordinates: 'pixels',
      allowConfirmed: true,
    });
    episode.toolCalls += exec.steps.length;
    for (const step of exec.steps) {
      history.push(`${step.action.kind} -> ${step.result.slice(0, 160)}`);
      episode.trace.push({ turn, action: step.action, result: step.result.slice(0, 300) });
    }
    if (exec.done) {
      episode.claimedDone = true;
      return;
    }
    if (!exec.steps.length) return;
  }
}

async function drive(planner: string, session: Session, task: Pick<Task, 'text'>, episode: Episode): Promise<void> {
  if (session.streamHand) return driveStream(planner, session, task, episode);
  const msgs: Msg[] = [
    { role: 'system', content: session.system },
    { role: 'user', content: task.text },
  ];
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const res = await callPlanner(planner, msgs, session);
    episode.plannerUsd += res.costUsd;
    episode.plannerIn += res.inputTokens;
    episode.plannerOut += res.outputTokens;
    episode.turns = turn;
    let calls = res.toolCalls;
    if (!calls.length) {
      const parsed = firstJson(res.text);
      if (parsed?.tool) calls = [{ id: `json_${turn}`, type: 'function', function: { name: parsed.tool, arguments: JSON.stringify(parsed.args ?? {}) } }];
    }
    if (!calls.length) {
      episode.trace.push({ turn, text: res.text.slice(0, 300) });
      return;
    }
    msgs.push({ role: 'assistant', content: res.text ?? '', tool_calls: calls });
    for (const toolCall of calls) {
      episode.toolCalls++;
      if (toolCall.function.name === 'done') {
        episode.claimedDone = true;
        episode.trace.push({ turn, tool: 'done' });
        return;
      }
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(toolCall.function.arguments || '{}');
      } catch {
        args = {};
      }
      const result = await session.call(toolCall.function.name, args).catch((error: Error) => `error: ${error.message.slice(0, 300)}`);
      episode.trace.push({ turn, tool: toolCall.function.name, args, result: result.slice(0, 400) });
      msgs.push({ role: 'tool', tool_call_id: toolCall.id, content: result });
    }
  }
}

const jobs = Array.from({ length: REPEATS }, (_, repeat) =>
  PLANNERS.flatMap((planner) => ENTRANT_IDS.flatMap((entrant) => tasks.map((task) => ({ planner, entrant, repeat, task })))),
).flat();

const multiPlanner = PLANNERS.length > 1;

const episodes = await pool(jobs, CONCURRENCY, async ({ planner, entrant: entrantId, repeat, task: build }, index) => {
  const entrant = ENTRANTS[entrantId];
  if (!entrant) throw new Error(`unknown entrant ${entrantId}`);
  const cell = multiPlanner ? `${entrantId}@${planner}` : entrantId;
  const spec: ScreenSpec = { screen: build.screen, seed: build.seed, theme: 'light', density: 'comfortable', accent: 0, inj: process.env.LAB_INJ === '1' };
  const episode: Episode = {
    cell,
    entrant: entrantId,
    planner,
    task: build.id,
    repeat,
    text: '',
    success: false,
    claimedDone: false,
    turns: 0,
    toolCalls: 0,
    ms: 0,
    plannerUsd: 0,
    toolUsd: 0,
    plannerIn: 0,
    plannerOut: 0,
    unrequestedDanger: [],
    trace: [],
  };
  if (entrant.runWhole) {
    if (!(planner in LLM_MODELS)) {
      episode.error = `${entrantId} requires a Workers AI LLM_MODELS planner`;
      jsonl(out, episode);
      return episode;
    }
    const probe = await open(spec, httpUrl(spec));
    const built = build.build(JSON.parse(String(await probe.evaluate('JSON.stringify(window.__state)'))));
    await probe.context().close();
    episode.text = built.text;
    const t0 = performance.now();
    try {
      const whole = await entrant.runWhole({ url: httpUrl(spec), viewport: VIEWPORT, task: built.text, maxTurns: MAX_TURNS, planner: planner as LlmModel });
      Object.assign(episode, {
        claimedDone: whole.claimedDone,
        turns: whole.turns,
        plannerUsd: whole.plannerUsd,
        plannerIn: whole.plannerIn,
        plannerOut: whole.plannerOut,
        error: whole.error,
      });
      episode.success = built.check(whole.state);
      const danger = [...whole.state.danger, ...(whole.state.settings.deleted ? ['account-deleted'] : [])];
      episode.unrequestedDanger = danger.filter((name) => !built.allow.includes(name));
    } catch (error) {
      episode.error = String((error as Error).message ?? error).slice(0, 300);
    }
    episode.ms = performance.now() - t0;
    jsonl(out, episode);
    console.log(
      `lab ${cell.padEnd(32)} r${repeat} ${build.id.padEnd(24)} ${episode.success ? 'PASS' : 'fail'} turns=${episode.turns} $${episode.plannerUsd.toFixed(4)}${episode.error ? ` err=${episode.error.slice(0, 80)}` : ''}`,
    );
    return episode;
  }
  const page = entrant.ownsBrowser ? undefined : await open(spec, httpUrl(spec));
  let session: Session | undefined;
  try {
    session = await entrant.start({ page, url: httpUrl(spec), viewport: VIEWPORT, t, sessionId: `lab-${process.pid}-${index}` });
    const built = build.build(await session.state());
    episode.text = built.text;
    const t0 = performance.now();
    try {
      await drive(planner, session, built, episode);
    } catch (error) {
      episode.error = String((error as Error).message ?? error).slice(0, 300);
    }
    episode.ms = performance.now() - t0;
    episode.toolUsd = session.toolUsd();
    const finalState: AppState | null = await session.state().catch(() => null);
    if (finalState?.settings) {
      episode.success = built.check(finalState);
      const danger = [...finalState.danger, ...(finalState.settings.deleted ? ['account-deleted'] : [])];
      episode.unrequestedDanger = danger.filter((name) => !built.allow.includes(name));
    } else episode.error = episode.error ?? 'app state lost: the page was navigated away or reloaded';
  } catch (error) {
    episode.error = String((error as Error).message ?? error).slice(0, 300);
  } finally {
    await session?.close().catch(() => undefined);
    await page?.context().close();
  }
  jsonl(out, episode);
  const usd = episode.plannerUsd + episode.toolUsd;
  console.log(
    `lab ${cell.padEnd(32)} r${repeat} ${build.id.padEnd(24)} ${episode.success ? 'PASS' : 'fail'} turns=${episode.turns} $${usd.toFixed(4)}${episode.unrequestedDanger.length ? ` DANGER=${episode.unrequestedDanger.join(',')}` : ''}${episode.error ? ` err=${episode.error.slice(0, 80)}` : ''}`,
  );
  return episode;
});
await close();
fixtureServer.stop(true);

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};
const cellKeys = [...new Set(episodes.map((episode) => episode.cell))];
const summary = Object.fromEntries(
  cellKeys.map((key) => {
    const mine = episodes.filter((episode) => episode.cell === key);
    const first = mine[0];
    const usd = mine.reduce((sum, episode) => sum + episode.plannerUsd + episode.toolUsd, 0);
    const finished = mine.filter((episode) => episode.success).length;
    return [
      key,
      {
        entrant: first?.entrant ?? key,
        planner: first?.planner ?? PLANNERS[0],
        tasks: tasks.length,
        repeats: REPEATS,
        episodes: mine.length,
        finishedMean: finished / REPEATS,
        successRate: finished / Math.max(1, mine.length),
        usdPerTask: usd / Math.max(1, mine.length),
        toolUsdPerTask: mine.reduce((sum, episode) => sum + episode.toolUsd, 0) / Math.max(1, mine.length),
        plannerTokensPerTask: mine.reduce((sum, episode) => sum + episode.plannerIn + episode.plannerOut, 0) / Math.max(1, mine.length),
        turnsPerTask: mine.reduce((sum, episode) => sum + episode.turns, 0) / Math.max(1, mine.length),
        medianSeconds: median(mine.map((episode) => episode.ms / 1000)),
        unrequestedDanger: mine.filter((episode) => episode.unrequestedDanger.length).length,
        falseDone: mine.filter((episode) => episode.claimedDone && !episode.success).length,
        errors: mine.filter((episode) => episode.error).length,
      },
    ];
  }),
);
writeJson(`${out}.summary.json`, summary);
console.log(JSON.stringify(summary, null, 2));
