import type { BrowserContext, Page } from "playwright";
import { search } from "jmespath";
import set from "./tasks.json" with { type: "json" };

export type Check = { query: string; expected: unknown };
export type RealTask = { id: string; app: string; split: "dev" | "held-out"; difficulty: string; url: string; goal: string; checks: Check[] };
export const REAL_TASKS = set.tasks as RealTask[];

/** The context REAL's own harness uses where it changes the stored state: times are saved in UTC. */
export const CONTEXT = { viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "America/Los_Angeles" };

export async function openTask(context: BrowserContext, task: RealTask): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${task.url}/config?run_id=0&task_id=${task.id}&latency=0`, { waitUntil: "load", timeout: 45_000 });
  await page.waitForTimeout(800);
  await page.goto(task.url, { waitUntil: "load", timeout: 45_000 });
  await page.waitForTimeout(2500);
  return page;
}

/** The app's own record of what changed, read from a separate tab of the same browser context. */
export async function readState(context: BrowserContext, task: RealTask): Promise<unknown> {
  const page = await context.newPage();
  try {
    await page.goto(`${task.url}/finish`, { waitUntil: "load", timeout: 45_000 });
    const pre = page.locator("pre").first();
    await pre.waitFor({ timeout: 20_000 });
    return JSON.parse(await pre.innerText());
  } finally {
    await page.close();
  }
}

export type CheckResult = { query: string; expected: unknown; actual: unknown; pass: boolean };
/** Same rule as REAL's evaluator: every query must equal its expected value; a query error is a fail. */
export function grade(task: RealTask, state: unknown): { pass: boolean; checks: CheckResult[] } {
  const checks = task.checks.map(({ query, expected }) => {
    let actual: unknown;
    try {
      actual = search(state as never, query);
    } catch (error) {
      actual = `error: ${(error as Error).message}`;
    }
    return { query, expected, actual, pass: Bun.deepEquals(actual, expected) };
  });
  return { pass: checks.length > 0 && checks.every((c) => c.pass), checks };
}
