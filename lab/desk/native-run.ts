import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { handWith } from './entrants.ts';
import { GRID_MODELS } from './models.ts';
import { DESK_TASKS, defaultVm } from './suite.ts';

// hand photographs the machine it runs on. Send that to the test Mac, never to this one.
const REMOTE_BIN = join(import.meta.dir, 'remote-bin');
process.env.PATH = `${REMOTE_BIN}:${process.env.PATH}`;
if (execFileSync('which', ['screencapture']).toString().trim() !== join(REMOTE_BIN, 'screencapture')) throw new Error('screencapture is not the remote one');

const flag = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
};

const planner = flag('planner') ?? 'deepseek-v4.1-flash';
if (!GRID_MODELS[planner]) throw new Error(`unknown planner ${planner}`);
const phase = flag('phase') ?? 'full';
const wanted = flag('tasks')?.split(',');
const STOP_AT_USD = 10;
const MAX_TURNS = 30;
const DEADLINE_MS = 4 * 60_000;

interface Row {
  readonly planner: string;
  readonly task: string;
  readonly phase: string;
  readonly void: boolean;
  readonly success: boolean;
  readonly usd: number;
}

const dir = join(import.meta.dir, '..', '..', 'bench', 'runs', flag('run') ?? 'desk-5');
mkdirSync(dir, { recursive: true });
const path = join(dir, phase === 'smoke' ? 'smoke.jsonl' : 'native.jsonl');
const read = (file: string): Row[] =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Row)
    : [];
const spent = () => [...read(join(dir, 'native.jsonl')), ...read(join(dir, 'smoke.jsonl'))].reduce((sum, row) => sum + row.usd, 0);
const mine = () => read(path).filter((row) => row.planner === planner && row.phase === phase);

const box = defaultVm();

// While an autocorrect bubble is open in Notes, Notes answers no script question about notes,
// so setup and grading hang. Ask first; only if the app hangs, dismiss the bubble with Escape.
const ASK: Record<string, string> = { Notes: 'get name of every note', Reminders: 'get name of every reminder' };
const unstick = async (app: string): Promise<string[]> => {
  const stuck: string[] = [];
  for (const [name, question] of Object.entries(ASK)) {
    if (!app.includes(name)) continue;
    const ask = `osascript -e 'if application "${name}" is running then' -e 'with timeout of 10 seconds' -e 'tell application "${name}" to ${question}' -e 'end timeout' -e 'end if' >/dev/null 2>&1`;
    if ((await box.status(ask)) === 0) continue;
    stuck.push(name);
    // activate would hang as well, so bring the app forward with open
    await box.status(`open -a '${name}'; sleep 1; osascript -e 'tell application "System Events" to key code 53'; sleep 2`);
    if ((await box.status(ask)) !== 0) throw new Error(`${name} does not answer scripts, even after Escape`);
  }
  return stuck;
};
const hand = handWith(planner);
const install = await hand.install(box);
if (!install.ok) throw new Error(install.reason);

const tasks = DESK_TASKS.filter((task) => task.kind === 'native' && (!wanted || wanted.includes(task.id)));
for (const task of tasks) {
  for (;;) {
    const rows = mine().filter((row) => row.task === task.id);
    if (rows.some((row) => !row.void) || rows.length >= 2) break;
    if (spent() >= STOP_AT_USD) throw new Error(`stopping: spend reached $${STOP_AT_USD}`);
    await unstick(task.app);
    await task.prepare(box);
    const started = Date.now();
    const result = await hand
      .run(box, task.text, { maxTurns: MAX_TURNS, deadline: started + DEADLINE_MS })
      .catch((error: Error) => ({ claimedDone: false, turns: 0, usd: 0, trace: [], error: `harness: ${error.message.slice(0, 300)}` }));
    const seconds = Math.round((Date.now() - started) / 1000);
    let harnessError = result.error?.startsWith('harness:') ? result.error : undefined;
    const unstuck = await unstick(task.app).catch((error: Error) => {
      harnessError ??= `harness: ${error.message.slice(0, 300)}`;
      return [];
    });
    const isVoid = harnessError !== undefined;
    const success = !isVoid && (await task.passed(box).catch(() => false));
    appendFileSync(
      path,
      `${JSON.stringify({
        entrant: 'hand',
        planner,
        phase,
        task: task.id,
        void: isVoid,
        success,
        falseDone: result.claimedDone && !success,
        usd: Number(result.usd.toFixed(5)),
        seconds,
        turns: result.turns,
        error: harnessError ?? result.error,
        ...(unstuck.length ? { unstuck } : {}),
        trace: result.trace,
      })}\n`,
    );
    console.log(`${planner} ${task.id}: ${isVoid ? 'VOID' : success ? 'PASS' : 'fail'} ${seconds}s $${result.usd.toFixed(4)} ${result.error ?? ''}`);
  }
}
const scored = mine().filter((row) => !row.void);
console.log(`${planner} ${phase}: ${scored.filter((row) => row.success).length}/${tasks.length} passed, ${mine().filter((row) => row.void).length} void attempts, $${mine().reduce((sum, row) => sum + row.usd, 0).toFixed(4)}`);
