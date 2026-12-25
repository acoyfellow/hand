import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserCandidates as after, type Cdp, enableBrowser } from '../src/devices/browser.ts';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the absolute path of the browser.ts to compare against');
const { browserCandidates: before } = (await import(base)) as { browserCandidates: typeof after };
const out = process.env.HAND_OUT ?? 'bench/runs/outline-parity';
const viewport = { width: 1280, height: 720 };

const script = (js: string) => `<script>${js}</script>`;
const fixtures: Record<string, string> = {
  'open shadow root': `<x-a></x-a>${script("document.querySelector('x-a').attachShadow({mode:'open'}).innerHTML='<button>In shadow</button>'")}`,
  'nested open shadow roots': `<x-a></x-a>${script("const s=document.querySelector('x-a').attachShadow({mode:'open'});s.innerHTML='<x-b></x-b>';s.firstChild.attachShadow({mode:'open'}).innerHTML='<a href=#a>Deep link</a>'")}`,
  'closed shadow root on a custom element': `<x-a></x-a>${script("document.querySelector('x-a').attachShadow({mode:'closed'}).innerHTML='<button>Closed</button>'")}`,
  'closed shadow root on a div': `<div id=d></div>${script("d.attachShadow({mode:'closed'}).innerHTML='<button>Closed div</button>'")}`,
  'closed shadow root on a div with slotted text': `<div id=d><p>Slotted text</p></div>${script("d.attachShadow({mode:'closed'}).innerHTML='<slot></slot><button>Beside slot</button>'")}`,
  'closed shadow root on a zero-size custom element': `<x-a style="display:block;height:0"></x-a>${script("document.querySelector('x-a').attachShadow({mode:'closed'}).innerHTML='<button style=position:absolute;top:50px>Overflowing</button>'")}`,
  'closed shadow root on a display:contents custom element': `<x-a style="display:contents"></x-a>${script("document.querySelector('x-a').attachShadow({mode:'closed'}).innerHTML='<button>Contents</button>'")}`,
  'open shadow root in a display:contents host': `<x-a style="display:contents"></x-a>${script("document.querySelector('x-a').attachShadow({mode:'open'}).innerHTML='<button>Contents</button>'")}`,
  'closed shadow root inside an open one': `<x-a></x-a>${script("const s=document.querySelector('x-a').attachShadow({mode:'open'});s.innerHTML='<div><p>Text</p></div>';s.firstChild.attachShadow({mode:'closed'}).innerHTML='<slot></slot><button>Deep closed</button>'")}`,
  'custom element with an internal role': `<x-a>Press</x-a>${script("customElements.define('x-a',class extends HTMLElement{constructor(){super();this.attachInternals().role='button'}})")}`,
  'date input': '<label>Day <input type=date></label>',
  'time input': '<label>Time <input type=time></label>',
  'number input': '<label>Count <input type=number value=2></label>',
  'search input with text': '<input type=search value=abc aria-label=Find>',
  'file input': '<input type=file aria-label=Upload>',
  'color input': '<input type=color aria-label=Tint>',
  'range input': '<input type=range aria-label=Volume>',
  'password input': '<input type=password placeholder=Secret>',
  'input with a datalist': '<input list=l aria-label=Pick><datalist id=l><option>One<option>Two</datalist>',
  'video with controls': '<video controls width=400 height=200></video>',
  'audio with controls': '<audio controls></audio>',
  'image map':
    '<img usemap=#m width=200 height=100 src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><map name=m><area shape=rect coords=0,0,50,50 href=#a alt=Area></map>',
  'details and summary': '<details><summary>More</summary>Text</details>',
  'closed select': '<select aria-label=Size><option>S<option>M</select>',
  'open list select': '<select multiple size=3 aria-label=Sizes><option>S<option>M<option>L</select>',
  'select drawn by the page': '<style>select,::picker(select){appearance:base-select}</style><select aria-label=Size><option>S<option>M</select>',
  contenteditable: '<div contenteditable aria-label=Note>text</div>',
  'contenteditable plaintext': '<div contenteditable=plaintext-only>text</div>',
  'whole page editable': `<p>text</p><a href=#a>Link</a>${script("document.designMode='on'")}`,
  'focusable div': '<div tabindex=0>Focusable</div>',
  'svg link': '<svg width=100 height=40><a href="#a"><text y=20>Svg link</text></a></svg>',
  'link wrapping over lines': `<p style=width:120px>Some text <a href=#a>a long link that wraps over several lines</a> after</p>`,
  'link around a block': '<a href=#a><div style=height:80px>Block</div></a>',
  'button with display:contents': '<button style=display:contents>Contents</button>',
  'disabled, hidden, inert and aria-hidden':
    '<button disabled>Off</button><button hidden>H</button><div inert><button>I</button></div><div aria-hidden=true><button>A</button></div><button style=visibility:hidden>V</button><button style=opacity:0>O</button>',
  'aria roles':
    '<div role=button>B</div><div role="tab">T</div><div role=menuitem>M</div><div role=menuitemcheckbox>C</div><div role=switch aria-checked=true>S</div><div role="none button">N</div>',
  'aria-owns order': '<div role=listbox aria-owns=o2 aria-label=L><div role=option>1</div></div><div id=o2 role=option>2</div>',
  'open dialog': '<button>Behind</button><dialog open><button>Front</button></dialog><div role=dialog><button>Role dialog</button></div>',
  popover: `<button popovertarget=p>Open</button><div id=p popover><button>In popover</button></div>${script('p.showPopover()')}`,
  'top layer modal': `<button>Behind</button><dialog id=m><button>Modal</button></dialog>${script('m.showModal()')}`,
  'same-origin iframe': '<iframe srcdoc="<button>Framed</button>" title=Frame></iframe>',
  'nested same-origin iframes': `<button>Top</button><iframe srcdoc="<button>Framed</button><iframe srcdoc='<b>x</b>'></iframe>"></iframe>`,
  'text with angle brackets': '<button>a &lt; b</button><p>1 &lt; 2</p><!-- c < d --><template><p>t</p></template><script>1<2</script>',
  'css carousel':
    '<style>ul{display:flex;overflow:auto;width:300px;scroll-marker-group:after}li{min-width:300px;height:80px}ul::scroll-button(right){content:">" / "Next"}li::scroll-marker{content:"" / "Go"}</style><ul><li>1<li>2<li>3</ul>',
  'css carousel, left button only':
    '<style>ul{display:flex;overflow:auto;width:300px}li{min-width:300px;height:80px}ul::scroll-button(left){content:"<" / "Back"}</style><ul><li>1<li>2<li>3</ul>',
  'click listeners': `<div id=a>Direct</div><div id=b>Mouse</div><section id=c><button>Inner</button><p>Para</p></section>${script("a.addEventListener('click',()=>{});b.addEventListener('pointerdown',()=>{});c.addEventListener('click',()=>{});document.body.addEventListener('click',()=>{})")}`,
  'click listeners when the page defines getEventListeners': `<div id=a>Direct</div><div id=b>Quiet</div>${script("window.getEventListeners=()=>({});a.addEventListener('click',()=>{})")}`,
  'listener inside an editable area': `<div contenteditable><p id=a>Inside</p></div>${script("a.addEventListener('click',()=>{})")}`,
  'click listener on an svg shape': `<svg width=80 height=80 viewBox="0 0 40 40"><circle id=a cx=20 cy=20 r=10 fill=red stroke=black stroke-width=4 /></svg>${script("a.addEventListener('click',()=>{})")}`,
  'click listener on a thick svg line': `<svg width=80 height=80><line id=a x1=40 y1=5 x2=40 y2=70 stroke=black stroke-width=12 /></svg>${script("a.addEventListener('click',()=>{})")}`,
  'every date and time input':
    '<input type=date value=2026-12-25><input type=time value=10:30:15 step=1><input type=datetime-local><input type=month><input type=week>',
  'disabled and readonly dates': '<input type=date disabled><input type=date readonly value=2026-01-02>',
  'right to left date': '<div dir=rtl lang=ar><input type=date></div>',
  'date input without a picker': '<style>input::-webkit-calendar-picker-indicator{display:none}</style><input type=date>',
  'date input in a shadow root': `<div id=a></div>${script("a.attachShadow({mode:'open'}).innerHTML='<label>In <input type=date></label>'")}`,
  'hidden dates and videos':
    '<input type=date style=visibility:hidden><input type=date style=display:none><video controls style=visibility:hidden></video><input type=date style=opacity:0>',
  'video in a clickable card': '<div style=cursor:pointer><video controls width=300 height=160></video>Watch</div>',
  'video half out of view': '<div style=height:640px></div><video controls width=400 height=300></video>',
  'narrow video': '<video controls width=90 height=60></video><audio controls style=width:120px></audio>',
  'date among many buttons': `${Array.from({ length: 40 }, (_, i) => `<button>B${i}</button>`).join('')}<input type=date><p>after</p><a href=#a>Last</a>`,
  'visible child of a hidden parent': '<div style=visibility:hidden><button>Gone</button><button style=visibility:visible>Here</button></div>',
  'tiny real checkbox': '<label><input type=checkbox style="width:1px;height:1px;opacity:0">Styled</label>',
  'zoomed controls': '<div style=zoom:1.5><button>Zoomed</button><a href=#a>Zoomed link that is long</a></div>',
  'controls in columns':
    '<div style="columns:3;width:400px"><a href=#a>A link long enough to break across two columns of this narrow box, or so</a><p>x<p>y</div>',
  '3d transform': '<div style=perspective:300px><button style="transform:rotateY(50deg);width:200px">Turned</button></div>',
  'listener on a hidden element': `<div id=a style=display:none>Hidden</div><div id=b onclick=1>Shown</div>${script("a.addEventListener('click',()=>{})")}`,
  'transformed controls': '<button style="transform:rotate(30deg) scale(1.5);margin:60px">Turned</button><button style="transform:scale(0)">Gone</button>',
  'scrolled container': '<div style="height:100px;overflow:auto"><div style=height:400px></div><button>Below fold</button></div><button>Out</button>',
  'controls just outside the view': '<button style=position:absolute;top:715px>Edge</button><button style=position:absolute;top:760px>Out</button>',
  'more than one word of hidden text': '<div onclick=1>Menu<span hidden>Secret</span></div>',
};
const sites = (process.env.HAND_SITES ?? '').split(',').filter(Boolean);

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const key = (c: { role: string; name: string; x: number; y: number; w: number; h: number }) =>
  `${c.role} "${c.name}" ${[c.x, c.y, c.w, c.h].map((n) => Math.round(n)).join(',')}`;
const rows: object[] = [];
const counts = { same: 0, different: 0, unstable: 0, failed: 0 };
const compare = async (name: string, open: (page: import('playwright').Page) => Promise<unknown>, scrolls: number[]) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  try {
    await open(page);
    const cdp = (await context.newCDPSession(page)) as unknown as Cdp;
    await enableBrowser(cdp);
    for (const scroll of scrolls) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), scroll);
      await page.waitForTimeout(scrolls.length > 1 ? 700 : 60);
      let wholeTree = false;
      const watched: Cdp = {
        send: (method, params) => {
          wholeTree ||= method === 'Accessibility.getFullAXTree';
          return cdp.send(method, params);
        },
      };
      const one = (await before(cdp, viewport)).map(key);
      const two = (await after(watched, viewport)).map(key);
      const three = (await before(cdp, viewport)).map(key);
      const stable = one.join('\n') === three.join('\n');
      const same = one.join('\n') === two.join('\n');
      const result = same ? 'same' : stable ? 'different' : 'unstable';
      counts[result]++;
      const row = {
        name,
        scroll,
        result,
        controls: one.length,
        wholeTree,
        missing: same ? [] : one.filter((k) => !two.includes(k)),
        added: same ? [] : two.filter((k) => !one.includes(k)),
      };
      rows.push(row);
      if (!same) console.log(JSON.stringify(row).slice(0, 700));
    }
  } catch (error) {
    counts.failed++;
    rows.push({ name, result: 'failed', error: String(error).slice(0, 200) });
    console.log('failed', name, String(error).slice(0, 120));
  }
  await context.close();
};
for (const [name, html] of Object.entries(fixtures)) await compare(name, (page) => page.setContent(`<!doctype html><body>${html}</body>`), [0]);
console.log('fixtures', JSON.stringify(counts));
for (const url of sites)
  await compare(url, (page) => page.goto(url, { waitUntil: 'load', timeout: 20_000 }).then(() => page.waitForTimeout(1500)), [0, 900, 2500]);
await browser.close();
const body = { generatedAt: new Date().toISOString(), fixtures: Object.keys(fixtures).length, sites, counts, rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log(JSON.stringify(counts), 'whole tree used', rows.filter((r) => (r as { wholeTree?: boolean }).wholeTree).length, 'sha256', sha256);
