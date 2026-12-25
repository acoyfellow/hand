// How long each tool takes to read an open page into text for a model. No model is called.
// HAND_STAGEHAND: @browserbasehq/stagehand package directory. HAND_BU_PYTHON: a Python with browser-use installed.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates, type Cdp, enableBrowser } from '../src/devices/browser.ts';

const { HAND_STAGEHAND: stagehandDir, HAND_BU_PYTHON: python } = process.env;
if (!stagehandDir || !python) throw new Error('set HAND_STAGEHAND and HAND_BU_PYTHON');
const out = process.env.HAND_OUT ?? 'bench/runs/page-read-ab';
const N = Number(process.env.HAND_REPEATS ?? 30);
const ROUNDS = Number(process.env.HAND_ROUNDS ?? 3);
const viewport = { width: 1280, height: 720 };
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const urls = ['https://maze.customer0.dev/l21', 'https://hand.coey.dev/lab/', 'https://github.com/microsoft/playwright-mcp'];
const median = (v: number[]) => Number(([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number).toFixed(1));
interface Row {
  tool: string;
  url: string;
  medianMs: number;
  withoutWaitMs?: number;
  chars: number;
  refs: number;
  sample: string;
}

async function hand(): Promise<Row[]> {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const rows: Row[] = [];
  for (const url of urls) {
    const page = await (await browser.newContext({ viewport })).newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
    await enableBrowser(cdp);
    const times: number[] = [];
    let text = '';
    let refs = 0;
    for (let i = 0; i < N; i++) {
      const start = performance.now();
      const found = await browserCandidates(cdp, viewport);
      text = found.map((c) => `${c.id} ${c.role} "${c.name}"`).join('\n');
      times.push(performance.now() - start);
      refs = found.length;
    }
    rows.push({ tool: 'hand outline', url, medianMs: median(times), chars: text.length, refs, sample: text.slice(0, 600) });
    await page.close();
  }
  await browser.close();
  return rows;
}

async function stagehand(): Promise<Row[]> {
  const { version } = await Bun.file(`${stagehandDir}/package.json`).json();
  const { localBrowser, Stagehand } = await import(`${stagehandDir}/dist/index.mjs`);
  const browser = await localBrowser.launch({ headless: true, executablePath: CHROME, viewport });
  const generate = () => {
    throw new Error('a page read must not call a model');
  };
  const worker = await Stagehand.create({ browser, model: { generate }, logging: { level: 'off', format: 'json' } });
  const rows: Row[] = [];
  try {
    const [page] = await browser.context.pages();
    for (const url of urls) {
      await page.goto(url);
      await Bun.sleep(1500);
      const times: number[] = [];
      let text = '';
      for (let i = 0; i < N; i++) {
        const start = performance.now();
        text = (await page.snapshot()).formattedTree;
        times.push(performance.now() - start);
      }
      const refs = text.split('\n').filter((line) => /^\s*\[[^\]]+\]/.test(line)).length;
      rows.push({ tool: `Stagehand ${version} page.snapshot()`, url, medianMs: median(times), chars: text.length, refs, sample: text.slice(0, 600) });
    }
  } finally {
    await worker.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }
  return rows;
}

async function browserUse(): Promise<Row[]> {
  const dir = mkdtempSync('/tmp/hbu-');
  const chrome = Bun.spawn(
    [CHROME, '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}/profile`, '--no-first-run', '--window-size=1280,720', 'about:blank'],
    {
      stdout: 'ignore',
      stderr: 'ignore',
    },
  );
  try {
    const portFile = Bun.file(`${dir}/profile/DevToolsActivePort`);
    for (let i = 0; i < 100 && !(await portFile.exists()); i++) await Bun.sleep(100);
    const port = (await portFile.text()).split('\n')[0];
    // Without BU_CDP_URL browser-harness looks for the user's own Chrome.
    const env = {
      PATH: process.env.PATH ?? '',
      HOME: dir,
      BU_CDP_URL: `http://127.0.0.1:${port}`,
      BU_NAME: `handbench${process.pid}`,
      BH_HOME: `${dir}/bh`,
      BH_RUNTIME_DIR: `${dir}/run`,
      BH_IDLE_EXIT: '20',
      BH_TELEMETRY: '0',
      ANONYMIZED_TELEMETRY: 'false',
      BH_UPDATE_CHECK: '0',
      BROWSER_USE_NO_UPDATE_CHECK: '1',
    };
    const child = Bun.spawn([python as string, `${import.meta.dir}/page-read-browser-use.py`, JSON.stringify({ urls, repeats: N })], {
      env,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [text, errors] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    if ((await child.exited) !== 0) throw new Error(errors.slice(-1500));
    return text
      .trim()
      .split('\n')
      .filter((line) => line.startsWith('{')) // browser-harness prints notes of its own
      .map((line) => JSON.parse(line))
      .map((r) => {
        if (r.width !== viewport.width) throw new Error(`browser-use page is ${r.width} px wide`);
        return {
          tool: `browser-use ${r.version} bu.state()`,
          url: r.url,
          medianMs: median(r.wholeMs),
          withoutWaitMs: median(r.readMs),
          chars: r.chars,
          refs: r.refs,
          sample: r.sample,
        };
      });
  } finally {
    chrome.kill();
    await chrome.exited;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const arms = [hand, stagehand, browserUse];
const rows: (Row & { round: number })[] = [];
for (let round = 0; round < ROUNDS; round++)
  for (let i = 0; i < arms.length; i++)
    for (const row of await (arms[(i + round) % arms.length] as () => Promise<Row[]>)()) {
      rows.push({ round, ...row });
      console.log(JSON.stringify({ round, ...row, sample: undefined }));
    }
const body = { generatedAt: new Date().toISOString(), repeats: N, rounds: ROUNDS, viewport, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
process.exit(0);
