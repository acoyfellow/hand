import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { SOLUTIONS } from "./solutions.ts";
import { CONTEXT, grade, openTask, readState, REAL_TASKS } from "./tasks.ts";

/** Runs every check twice, before the task and after a scripted solution. No model is called. */
const only = process.env.HAND_TASKS?.split(",");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const rows: unknown[] = [];
let bad = 0;
const todo = REAL_TASKS.filter((t) => !only || only.includes(t.id));
const worker = async () => {
  for (let task = todo.shift(); task; task = todo.shift()) {
    const context = await browser.newContext(CONTEXT);
    context.setDefaultTimeout(12_000);
    let error: string | undefined;
    let before = true;
    let after = false;
    let checks: unknown;
    let page;
    try {
      page = await openTask(context, task);
      before = grade(task, await readState(context, task)).pass;
      await SOLUTIONS[task.id]!(page);
    } catch (e) {
      error = (e as Error).message.split("\n").slice(0, 3).join(" | ");
    }
    try {
      const result = grade(task, await readState(context, task));
      after = result.pass;
      checks = result.checks;
    } catch (e) {
      error ??= (e as Error).message.split("\n")[0];
    }
    const ok = !before && after && !error;
    if (!ok) {
      bad++;
      await page?.screenshot({ path: `/tmp/real-${task.id}.png` }).catch(() => undefined);
    }
    rows.push({ task: task.id, split: task.split, before, after, error, checks });
    console.log(`${ok ? "ok  " : "FAIL"} ${task.id} before=${before} after=${after} ${error ?? ""} ${ok ? "" : JSON.stringify(checks)?.slice(0, 700)}`);
    await context.close();
  }
};
await Promise.all(Array.from({ length: Number(process.env.HAND_CONC ?? 3) }, worker));
await browser.close();
if (!only) {
  mkdirSync("lab/real", { recursive: true });
  writeFileSync("lab/real/proof.json", `${JSON.stringify({ at: new Date().toISOString(), rows: rows.sort((a: any, b: any) => a.task.localeCompare(b.task)) }, null, 1)}\n`);
}
console.log(`${rows.length - bad} of ${rows.length} fail before and pass after`);
process.exit(bad ? 1 : 0);
