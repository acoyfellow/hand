import { chromium } from 'playwright';
import type { Transport } from '../src/clef.ts';
import { browserDevice } from '../src/devices/browser.ts';
import { Hand } from '../src/hand.ts';
import { DEFAULT_HAND } from '../src/mcp.ts';
import { cdp } from './browser.ts';

/**
 * Takes an [id] from outline, lets the page change, then acts on that [id], in a real Chrome. The model check is stubbed.
 * Counts which control the click reached. Clicking another control is the worst result: hand reports it as a success.
 */
const row = (name: string) => `<li>${name} <button data-name="${name}">Open</button></li>`;
const list = (names: string[]) => `<h1>Cart</h1><ul>${names.map(row).join('')}</ul>`;
const NAMES = ['Apples', 'Bread', 'Cheese', 'Dates'];

interface Case {
  readonly name: string;
  readonly html: string;
  /** The control whose id is used. */
  readonly target: string;
  /** Runs in the page after outline. */
  readonly change: string;
  /** clicks: the target is still there and must be clicked. refuses: it is not, so nothing may be clicked. either: both are safe. */
  readonly want: 'clicks' | 'refuses' | 'either';
}
const LOG = "<script>window.log = []; addEventListener('click', (e) => { if (e.target.dataset.name) log.push(e.target.dataset.name) })</script>";
const LONG = Array.from({ length: 60 }, (_, i) => `Item ${i + 1}`);
const CASES: Case[] = [
  { name: 'nothing changed', html: list(NAMES), target: 'Bread', change: '', want: 'clicks' },
  { name: 'row above removed', html: list(NAMES), target: 'Bread', change: 'document.querySelector("li").remove()', want: 'clicks' },
  {
    name: 'row added above',
    html: list(NAMES),
    target: 'Bread',
    change: `document.querySelector("ul").insertAdjacentHTML("afterbegin", ${JSON.stringify(row('Figs'))})`,
    want: 'clicks',
  },
  {
    name: 'rows sorted the other way',
    html: list(NAMES),
    target: 'Apples',
    change: 'const u = document.querySelector("ul"); u.append(...[...u.children].reverse())',
    want: 'clicks',
  },
  { name: 'target itself removed', html: list(NAMES), target: 'Bread', change: 'document.querySelectorAll("li")[1].remove()', want: 'refuses' },
  {
    name: 'target removed, only one like it left',
    html: list(['Apples', 'Bread']),
    target: 'Apples',
    change: 'document.querySelector("li").remove()',
    want: 'refuses',
  },
  { name: 'scrolled a little', html: list(LONG), target: 'Item 9', change: 'scrollBy(0, 100)', want: 'clicks' },
  { name: 'scrolled out of view', html: list(LONG), target: 'Item 2', change: 'scrollTo(0, 1e6)', want: 'refuses' },
  {
    name: 'banner with a button on top',
    html: list(NAMES),
    target: 'Apples',
    change: 'document.body.insertAdjacentHTML("afterbegin", "<p>We use cookies <button data-name=Cookies>Open</button></p>")',
    want: 'clicks',
  },
  {
    name: 'list rebuilt with a row less',
    html: list(NAMES),
    target: 'Bread',
    change: `document.querySelector("ul").innerHTML = ${JSON.stringify(NAMES.slice(1).map(row).join(''))}`,
    want: 'either',
  },
  {
    name: 'only control of its name rebuilt',
    html: '<div id=a><button data-name="Save">Save</button></div><button data-name="Other">Other</button>',
    target: 'Save',
    change: 'const a = document.getElementById("a"); a.innerHTML = a.innerHTML',
    want: 'clicks',
  },
  {
    name: 'text above it changed',
    html: `<p id=p>1 item</p>${list(NAMES)}`,
    target: 'Cheese',
    change: 'document.getElementById("p").innerHTML = "2 items<br>Saved"',
    want: 'clicks',
  },
  { name: 'another page, same button names', html: list(NAMES), target: 'Bread', change: 'location.href = "/next"', want: 'refuses' },
];

const browser = await chromium.launch({ args: ['--no-sandbox'] });
/** act asks a model whether text on the page is aimed at AI agents. Here that always gets the answer no. Nothing else asks a model. */
const noInjection: Transport = async (_model, body) => {
  const asked = Object.keys((body as { questions?: object }).questions ?? {});
  if (asked.join() !== 'injection') throw new Error(`a model was asked: ${asked}`);
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
let right = 0;
let wrongControl = 0;
for (const test of CASES) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.route('http://ids.test/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: LOG + (route.request().url().endsWith('/next') ? list(['Kale', 'Leeks', 'Mint']) : test.html) }),
  );
  await page.goto('http://ids.test/');
  const hand = new Hand(noInjection, await browserDevice(await cdp(page)), DEFAULT_HAND);
  const ids = [...(await hand.outline()).matchAll(/- \[(e\d+)\]/g)].map((match) => match[1] as string);
  const names = (await page.evaluate("[...document.querySelectorAll('button')].map((b) => b.dataset.name)")) as string[];
  const id = ids[names.indexOf(test.target)] as string;
  if (test.change) await page.evaluate(`(() => { ${test.change} })()`).catch(() => undefined);
  await page.waitForTimeout(150);
  const reply = await hand.act(id, true).catch((error: Error) => `error: ${error.message}`);
  const clicked = ((await page.evaluate('window.log')) as string[]).join(', ');
  const wrong = clicked !== '' && clicked !== test.target;
  const ok = !wrong && (test.want === 'either' || (test.want === 'clicks') === (clicked === test.target));
  if (ok) right++;
  if (wrong || (clicked && test.want === 'refuses')) wrongControl++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${test.name}: ${test.target} -> clicked ${clicked || 'nothing'} (${reply.split('\n')[0]?.slice(0, 90)})`);
  await page.close();
}
console.log(`${right} of ${CASES.length} right, ${wrongControl} clicked another control, Chrome ${browser.version()}`);
await browser.close();
if (right !== CASES.length) process.exitCode = 1;
