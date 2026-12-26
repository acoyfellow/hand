// Does a click on a control reach that control? Old code (middle of the box) against new code, on test pages through hand.act and on real sites.
// On real sites every mouse event is caught before the page sees it, so nothing is opened or sent. No model is called.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { type CDPSession, chromium, type Page } from 'playwright';
import { type Candidate, center } from '../src/perceive.ts';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/hand.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/aim-ab';
const N = Number(process.env.HAND_REPEATS ?? 5);
const arm = async (hand: string) => ({ ...(await import(hand)), ...(await import(`${dirname(hand)}/devices/browser.ts`)) });
const arms = { before: await arm(base), after: await arm(`${import.meta.dir}/../src/hand.ts`) };
type Arm = keyof typeof arms;
const noModel = () => {
  throw new Error('this benchmark must not call a model');
};

const done = `onclick="event.preventDefault();got('target')"`;
const bar = (style: string, text = 'We use cookies') =>
  `<div id=bar onclick="got('cover')" style="position:fixed;left:0;right:0;background:#ccc;z-index:9;${style}">${text}</div>`;
// want: what the page should record. 'nothing' means hand must not click and must say why.
const pages: Record<string, { html: string; want: 'target' | 'nothing' }> = {
  'plain button': { want: 'target', html: `<button ${done}>Go</button>` },
  'link over two lines': {
    want: 'target',
    html: `<p style="width:300px;font-size:20px">Some words before the start of <a href="#x" aria-label=Go ${done}>go now</a> and after</p>`.replace(
      'go now',
      'the link that wraps',
    ),
  },
  'long link over two lines': {
    want: 'target',
    html: `<p style="width:400px;font-size:20px">These are the words in front <a href="#x" aria-label=Go ${done}>one two three</a> after</p>`,
  },
  'button under a cookie bar': {
    want: 'nothing',
    html: `<button ${done} style="position:fixed;bottom:20px;left:20px">Go</button>${bar('bottom:0;height:120px')}`,
  },
  'button half under a cookie bar': {
    want: 'target',
    html: `<button ${done} style="position:fixed;bottom:90px;left:20px;height:60px;width:200px">Go</button>${bar('bottom:0;height:125px')}`,
  },
  'button under a fixed header, page can scroll': {
    want: 'target',
    html: `<div style="height:300px"></div><button ${done}>Go</button><div style="height:3000px"></div>${bar('top:0;height:80px')}<script>scrollTo(0,290)</script>`,
  },
  'button in a web component, page can scroll': {
    want: 'target',
    html: `<div style="height:300px"></div><div id=host></div><div style="height:3000px"></div>${bar('top:0;height:80px')}<script>host.attachShadow({mode:'open'}).innerHTML='<button>Go</button>';host.shadowRoot.firstChild.onclick=()=>got('target');scrollTo(0,290)</script>`,
  },
  'button half below the fold': {
    want: 'target',
    html: `<div style="height:700px"></div><button ${done} style="height:80px">Go</button><div style="height:900px"></div>`,
  },
  'cover that goes away after 300 ms': {
    want: 'target',
    html: `<button ${done}>Go</button>${bar('top:0;height:200px')}<script>addEventListener('message',()=>setTimeout(()=>bar.remove(),300))</script>`,
  },
  'check box drawn by its label': {
    want: 'target',
    html: `<label style="position:relative;display:block;width:20px;height:20px"><input type=checkbox aria-label=Go onchange="got('target')" style="opacity:0;width:20px;height:20px;margin:0"><span style="position:absolute;inset:0;background:#08f"></span></label>`,
  },
  'field with a drawn placeholder': {
    want: 'target',
    html: `<div onclick="got('target')" style="position:relative;width:200px;height:30px"><input aria-label=Go style="width:200px;height:30px;box-sizing:border-box"><span style="position:absolute;inset:0;background:#eee">Name</span></div>`,
  },
  'card with a button in the middle': {
    want: 'target',
    html: `<div aria-label=Go role=button tabindex=0 onclick="got('target')" style="width:300px;height:200px;display:grid;place-items:center;background:#eee"><button onclick="event.stopPropagation();got('inner button')">Buy</button></div>`,
  },
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const open = async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  return { context, page };
};

async function onTestPage(which: Arm, name: string) {
  const { context, page } = await open();
  await page.setContent(`<!doctype html><style>body{margin:8px}</style><script>const log=[];function got(x){log.push(x)}</script>${pages[name]?.html}`);
  await page.waitForTimeout(100);
  const { Hand, browserDevice } = arms[which];
  const hand = new Hand(noModel, await browserDevice(await context.newCDPSession(page)), { verify: true });
  const outline: string = await hand.outline();
  const ref = /\[?(e\d+)\]? \w+ "Go"/.exec(outline)?.[1];
  if (!ref) throw new Error(`${name}: Go is not listed\n${outline}`);
  if (name.startsWith('cover that goes')) await page.evaluate(`postMessage('fade')`);
  const start = performance.now();
  const reply: string = await hand.act(ref);
  const ms = performance.now() - start;
  const got = ((await page.evaluate('log')) as string[]).join(', ') || 'nothing';
  await context.close();
  return { got, ms, reply };
}

const CATCH = `(() => {
  for (const type of ['pointerdown','mousedown','pointerup','mouseup','click','auxclick']) addEventListener(type, (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (type === 'pointerdown') globalThis.landedOn = e.composedPath(); }, true);
})()`;
const LANDED = `function(){
  const path = globalThis.landedOn; globalThis.landedOn = undefined;
  if (!path) return 'nowhere';
  const control = 'a[href],button,input,select,textarea,summary,[role=button],[role=link]';
  const nearest = path.find((n) => n.matches && (n === this || n.matches(control)));
  if (nearest === this || (this.labels && [...this.labels].some((l) => path.includes(l)))) return 'the control';
  if (path.includes(this)) return 'a control inside it';
  return nearest ? 'another control' : 'nothing clickable';
}`;
const landed = async (cdp: CDPSession, c: Candidate) => {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: c.backendNodeId });
  const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId as string, functionDeclaration: LANDED, returnByValue: true });
  return String(result.value);
};

/** Both versions click every control of one list on one loaded page. The page goes back to its scroll position after each click. */
async function onSite(page: Page, cdp: CDPSession) {
  const devices = { before: await arms.before.browserDevice(cdp), after: await arms.after.browserDevice(cdp) };
  const listed: Candidate[] = await devices.after.candidates();
  const top = (await page.evaluate('scrollY')) as number;
  const times: number[] = [];
  const rows = [];
  for (const c of listed) {
    const got: Record<Arm, string> = { before: '', after: '' };
    for (const which of rows.length % 2 ? (['after', 'before'] as const) : (['before', 'after'] as const)) {
      const from = performance.now();
      const aim = await devices[which].aim?.(c);
      if (which === 'after') times.push(performance.now() - from);
      if (aim && 'coveredBy' in aim) got[which] = `refused: ${aim.coveredBy}`;
      else {
        await devices[which].click(aim?.point ?? center(c));
        got[which] = await landed(cdp, c);
      }
      await page.evaluate(`scrollY === ${top} || scrollTo({ top: ${top}, behavior: 'instant' })`);
    }
    rows.push({ control: `${c.role} "${c.name.slice(0, 40)}"`, ...got });
  }
  return { listed: listed.length, rows, aimMs: times.sort((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0 };
}

const median = (v: number[]) => Math.round([...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] as number);
const tests = [];
for (const name of Object.keys(pages)) {
  const runs: Record<Arm, Awaited<ReturnType<typeof onTestPage>>[]> = { before: [], after: [] };
  for (let i = 0; i < N; i++) for (const which of (i % 2 ? ['after', 'before'] : ['before', 'after']) as Arm[]) runs[which].push(await onTestPage(which, name));
  const score = (r: typeof runs.before) => ({
    right: r.filter((x) => x.got === pages[name]?.want).length,
    medianMs: median(r.map((x) => x.ms)),
    got: r[0]?.got,
    reply: r[0]?.reply.slice(0, 200),
  });
  const row = { page: name, want: pages[name]?.want, runs: N, before: score(runs.before), after: score(runs.after) };
  tests.push(row);
  console.log(
    `${name}: right ${row.before.right} -> ${row.after.right} of ${N}, ${row.before.medianMs} -> ${row.after.medianMs} ms | before got ${row.before.got} | after ${row.after.got}: ${row.after.reply}`,
  );
}

const SITES = (
  process.env.HAND_SITES ??
  'https://en.wikipedia.org/wiki/Alan_Turing,https://github.com/oven-sh/bun,https://developer.mozilla.org/en-US/docs/Web/CSS,https://openlibrary.org/,https://www.w3schools.com/html/,https://web.dev/articles'
).split(',');
const sites = [];
for (const url of SITES)
  for (const scroll of [0, 900]) {
    const { context, page } = await open();
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.evaluate(`scrollTo({ top: ${scroll}, behavior: 'instant' })`);
    await page.waitForTimeout(500);
    await page.evaluate(CATCH);
    const site = await onSite(page, await context.newCDPSession(page));
    await context.close();
    const count = (which: Arm) => {
      const tally: Record<string, number> = {};
      for (const row of site.rows) {
        const key = row[which].replace(/:.*/s, '');
        tally[key] = (tally[key] ?? 0) + 1;
      }
      return tally;
    };
    sites.push({ url, scroll, before: count('before'), after: count('after'), ...site });
    console.log(
      `${url} ${scroll} | ${site.listed} listed | before ${JSON.stringify(count('before'))} | after ${JSON.stringify(count('after'))} | aim ${site.aimMs.toFixed(1)} ms`,
    );
    for (const row of site.rows.filter((r) => r.after !== 'the control').slice(0, 8)) console.log('    ', row.control, '|', row.before, '->', row.after);
  }
await browser.close();
const body = { generatedAt: new Date().toISOString(), tests, sites };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 1)}\n`);
console.log('sha256', sha256);
process.exit(0);
