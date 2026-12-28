import { chromium } from 'playwright';
import type { Transport } from '../src/clef.ts';
import { browserDevice } from '../src/devices/browser.ts';
import { Hand } from '../src/hand.ts';
import { DEFAULT_HAND } from '../src/mcp.ts';
import { cdp } from './browser.ts';

/**
 * Asks for a control that is out of view inside a list that scrolls on its own, in a real Chrome. The model check is stubbed.
 * Right means outline names it, its [id] works, and nothing else is clicked. Two cases must not list anything extra.
 */
const LOG = "<script>window.log = []; addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) log.push(b.dataset.n) })</script>";
const times = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
const items = (names: string[], tag: string, style = '') => names.map((n) => `<${tag} data-n="${n}" style="${style}">${n}</${tag.split(' ')[0]}>`).join('');
const block = 'display:block;height:40px';
const cards = Array.from({ length: 20 }, (_, i) => `Card ${i + 1}`);
interface Case {
  readonly name: string;
  readonly html: string;
  readonly target: string;
  /** Not to be listed: the page itself scrolls, or the control is hidden on purpose. */
  readonly unlisted?: boolean;
}
const CASES: Case[] = [
  { name: 'time menu', html: `<div style="height:200px;overflow:auto">${items(times, 'div role=menuitem tabindex=0', block)}</div>`, target: '14:00' },
  { name: 'buttons in a list', html: `<ul style="height:200px;overflow-y:scroll">${items(times, 'button', block)}</ul>`, target: '23:45' },
  {
    name: 'row of cards',
    html: `<div style="width:900px;overflow-x:auto;white-space:nowrap">${items(cards, 'button', 'width:240px;height:120px')}</div>`,
    target: 'Card 15',
  },
  { name: 'custom dropdown', html: `<div role=listbox style="height:160px;overflow:auto">${items(times, 'div role=option', block)}</div>`, target: '18:30' },
  {
    name: 'list inside a list',
    html: `<div style="height:300px;overflow:auto"><div style="height:2000px;padding-top:900px"><div style="width:400px;overflow-x:auto;white-space:nowrap">${items(cards, 'button', 'width:240px')}</div></div></div>`,
    target: 'Card 9',
  },
  { name: 'the page itself scrolls', html: items(times, 'button', block), target: '23:00', unlisted: true },
  { name: 'the app fills the window', html: `<div style="height:96vh;overflow:auto">${items(times, 'button', block)}</div>`, target: '23:00', unlisted: true },
  { name: 'cut off on purpose', html: `<div style="height:80px;overflow:hidden">${items(times, 'button', block)}</div>`, target: '23:00', unlisted: true },
];
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
const browser = await chromium.launch();
let right = 0;
for (const c of CASES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(LOG + c.html);
  const hand = new Hand(noInjection, await browserDevice(await cdp(page)), DEFAULT_HAND);
  const outline = await hand.outline();
  const id = outline.match(new RegExp(`\\[(e\\d+)\\] \\w+ "${c.target}"`))?.[1];
  const reply = id && !c.unlisted ? await hand.act(id) : '';
  const clicked = (await page.evaluate('log')) as string[];
  const ok = c.unlisted ? !id : clicked.join() === c.target;
  if (ok) right++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: ${id ? `listed, clicked ${clicked.join() || 'nothing'} (${reply.slice(0, 70)})` : 'not listed'}`);
  await page.close();
}
console.log(`${right} of ${CASES.length} right, Chrome ${browser.version()}`);
await browser.close();
process.exit(right === CASES.length ? 0 : 1);
