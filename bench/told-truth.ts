import { chromium } from 'playwright';
import type { Transport } from '../src/clef.ts';
import { browserDevice } from '../src/devices/browser.ts';
import { Hand } from '../src/hand.ts';
import { DEFAULT_HAND } from '../src/mcp.ts';
import { cdp } from './browser.ts';

/**
 * Does hand's reply match what the page did? Real Chrome, no model: the model check is stubbed and every control is used by its [id].
 * Right means the page ended up as expected and the reply says so. Some cases must fail, and then the reply has to admit it.
 */
interface Case {
  readonly name: string;
  readonly html: string;
  /** Finds the control in outline. */
  readonly on: string;
  readonly nth?: number;
  readonly run: (hand: Hand, id: string) => Promise<string>;
  /** Read from the page afterwards. */
  readonly page: string;
  readonly wanted: unknown;
  readonly reply: RegExp;
  readonly notReply?: RegExp;
}
const click = (hand: Hand, id: string) => hand.act(id);
const set = (value: string) => (hand: Hand, id: string) => hand.select(value, id);
const counter = `<p>Adults</p><p>2</p><button>Add adult</button><p>Children</p><p id=n>1</p><button onclick="n.textContent=+n.textContent+1">Add child</button>`;
const toggle = (attr: string, role = '') =>
  `<button ${role} ${attr}=false onclick="this.setAttribute('${attr}', this.getAttribute('${attr}') !== 'true')">Tuesday 14</button>`;
const isOn = (attr: string) => `document.querySelector('[${attr}]').getAttribute('${attr}')`;
// A dropdown the page draws itself, whose menu slides in and scrolls.
const drawn = `<div role=combobox tabindex=0 aria-label=Time aria-haspopup=listbox id=c onmousedown="if (window.menu) return; menu = document.createElement('ul'); menu.role = 'listbox'; menu.style = 'height:120px;overflow:auto;transition:transform .2s;transform:translateY(40px)'; menu.innerHTML = times.map((t) => '<li role=option style=height:40px>' + t + '</li>').join(''); menu.onclick = (e) => { c.textContent = e.target.textContent; menu.remove(); menu = null; }; document.body.append(menu); requestAnimationFrame(() => (menu.style.transform = ''))">9:00 AM</div><script>var menu = null, times = ['9:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '1:00 PM', '2:00 PM']; addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { menu.remove(); menu = null; } })</script>`;
const boxHtml = (more = '') => `<label><input type=checkbox id=c ${more}> Condos</label>`;
const CASES: Case[] = [
  {
    name: 'counter reaches a number already on screen',
    html: counter,
    on: 'button "Add child"',
    run: click,
    page: 'n.textContent',
    wanted: '2',
    reply: /Changed:.*"2"/,
  },
  { name: 'click a check box', html: boxHtml(), on: 'checkbox "Condos"', run: click, page: 'c.checked', wanted: true, reply: /Changed:.*\bchecked/ },
  {
    name: 'click a ticked check box',
    html: boxHtml('checked'),
    on: 'checkbox "Condos"',
    run: click,
    page: 'c.checked',
    wanted: false,
    reply: /Changed:.*not checked/,
  },
  {
    name: 'click a radio button',
    html: '<label><input type=radio id=c name=r> 0-3 months</label>',
    on: 'radio "0-3 months"',
    run: click,
    page: 'c.checked',
    wanted: true,
    reply: /Changed:.*\bchecked/,
  },
  {
    name: 'pick a day marked with aria-selected',
    html: `<div role=listbox>${toggle('aria-selected', 'role=option')}</div>`,
    on: 'option "Tuesday 14"',
    run: click,
    page: isOn('aria-selected'),
    wanted: 'true',
    reply: /Changed:.*selected/,
  },
  {
    name: 'press a button marked with aria-pressed',
    html: toggle('aria-pressed'),
    on: 'button "Tuesday 14"',
    run: click,
    page: isOn('aria-pressed'),
    wanted: 'true',
    reply: /Changed:.*pressed/,
  },
  {
    name: 'click a message away',
    html: '<p id=m>Saved to drafts</p><button onclick="m.remove()">OK</button>',
    on: 'button "OK"',
    run: click,
    page: 'document.body.innerText.trim()',
    wanted: 'OK',
    reply: /Changed:.*Saved to drafts/,
  },
  {
    name: 'click a button that does nothing',
    html: '<button>Dead</button>',
    on: 'button "Dead"',
    run: click,
    page: 'document.body.innerText.trim()',
    wanted: 'Dead',
    reply: /No change/,
    notReply: /Changed/,
  },
  {
    name: 'check a box',
    html: boxHtml(),
    on: 'checkbox "Condos"',
    run: (h, id) => h.setChecked(id, true),
    page: 'c.checked',
    wanted: true,
    reply: /checked/,
    notReply: /cannot|FAILED/,
  },
  {
    name: 'check a box that is already ticked',
    html: boxHtml('checked'),
    on: 'checkbox "Condos"',
    run: (h, id) => h.setChecked(id, true),
    page: 'c.checked',
    wanted: true,
    reply: /already checked/,
  },
  {
    name: 'uncheck a switch',
    html: `<button role=switch aria-checked=true onclick="this.setAttribute('aria-checked', 'false')">Alerts</button>`,
    on: 'switch "Alerts"',
    run: (h, id) => h.setChecked(id, false),
    page: isOn('aria-checked'),
    wanted: 'false',
    reply: /unchecked/,
    notReply: /cannot|FAILED/,
  },
  {
    name: 'check a box the page keeps off',
    html: boxHtml('onclick="return false"'),
    on: 'checkbox "Condos"',
    run: (h, id) => h.setChecked(id, true),
    page: 'c.checked',
    wanted: false,
    reply: /FAILED/,
  },
  {
    name: 'expect a ticked box',
    html: boxHtml('checked'),
    on: 'checkbox "Condos"',
    run: (h, id) => h.expect(id, { checked: true }),
    page: 'c.checked',
    wanted: true,
    reply: /^satisfied/,
  },
  {
    name: 'expect the wrong value',
    html: '<input id=c aria-label=City value=Austin>',
    on: 'textbox "City"',
    run: (h, id) => h.expect(id, { value: 'Boston' }),
    page: 'c.value',
    wanted: 'Austin',
    reply: /^unsatisfied/,
  },
  {
    name: 'set the day in a date field',
    html: '<input id=c type=date aria-label=Start value=2025-07-18>',
    on: 'spinbutton "Day',
    run: set('08'),
    page: 'c.value',
    wanted: '2025-07-08',
    reply: /^Set /,
  },
  {
    name: 'set a text field',
    html: '<input id=c aria-label=City oninput="o.textContent=this.value"><p id=o></p>',
    on: 'textbox "City"',
    run: set('Austin'),
    page: 'o.textContent',
    wanted: 'Austin',
    reply: /^Set /,
  },
  {
    name: 'set a slider',
    html: '<input id=c type=range min=0 max=100 value=10 aria-label=Volume>',
    on: 'slider "Volume"',
    run: set('40'),
    page: 'c.value',
    wanted: '40',
    reply: /^Set /,
  },
  {
    name: 'set a real dropdown',
    html: '<select id=c aria-label=Size><option>Small<option>Large</select>',
    on: 'combobox "Size"',
    run: set('Large'),
    page: 'c.value',
    wanted: 'Large',
    reply: /^Set /,
  },
  {
    name: 'set a dropdown to an option it lacks',
    html: '<select id=c aria-label=Size><option>Small<option>Large</select>',
    on: 'combobox "Size"',
    run: set('Huge'),
    page: 'c.value',
    wanted: 'Small',
    reply: /^Could not/,
  },
  {
    name: 'set a dropdown made of plain boxes',
    html: '<div role=combobox tabindex=0 aria-label=Time id=c>12:00 AM</div>',
    on: 'combobox "Time"',
    run: set('2:00 PM'),
    page: 'c.innerText',
    wanted: '12:00 AM',
    reply: /^Could not/,
  },
  {
    name: 'pick from a dropdown the page draws',
    html: drawn,
    on: 'combobox "Time"',
    run: set('2:00 PM'),
    page: 'c.innerText + !!menu',
    wanted: '2:00 PMfalse',
    reply: /^Set /,
  },
  {
    name: 'pick an option such a dropdown lacks',
    html: drawn,
    on: 'combobox "Time"',
    run: set('3:00 PM'),
    page: 'c.innerText + !!menu',
    wanted: '9:00 AMfalse',
    reply: /^Could not.*"2:00 PM"/,
  },
];
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
const browser = await chromium.launch();
let right = 0;
for (const c of CASES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(c.html);
  const hand = new Hand(noInjection, await browserDevice(await cdp(page)), DEFAULT_HAND);
  const line = (await hand.outline()).split('\n').find((l) => l.includes(c.on));
  const id = line?.match(/\[(e\d+)\]/)?.[1];
  const reply = id ? await c.run(hand, id).catch((error) => `threw: ${String(error)}`) : 'not listed';
  const after = await page.evaluate(c.page);
  const ok = after === c.wanted && c.reply.test(reply) && !c.notReply?.test(reply);
  if (ok) right++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: page ${JSON.stringify(after)}, reply ${JSON.stringify(reply.slice(0, 150))}`);
  await page.close();
}
console.log(`${right} of ${CASES.length} right, Chrome ${browser.version()}`);
await browser.close();
process.exit(right === CASES.length ? 0 : 1);
