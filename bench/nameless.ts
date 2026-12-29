import { chromium } from 'playwright';
import { browserCandidates, type Cdp, enableBrowser } from '../src/devices/browser.ts';

/**
 * What hand calls a control the page gives no name: an icon with no label, or a check box whose text is not tied to it. Real Chrome, no model.
 * We wrote these pages. `not` cases have no honest hint, so the name must stay empty: a wrong name is worse than none.
 */
interface Case {
  readonly name: string;
  readonly html: string;
  readonly role: string;
  /** The whole name, or '' when hand must not guess. One per control of that role, in page order. */
  readonly wanted: readonly string[];
}
const svg = (inner = '<path d="M1 1h9v9z"/>', attrs = '') => `<svg width=16 height=16 aria-hidden=true ${attrs}>${inner}</svg>`;
const CASES: Case[] = [
  { name: 'Font Awesome', html: '<button><i class="fa-solid fa-trash"></i></button>', role: 'button', wanted: ['no label (trash)'] },
  {
    name: 'Font Awesome with size and spin',
    html: '<button><i class="fas fa-lg fa-fw fa-shopping-cart"></i></button>',
    role: 'button',
    wanted: ['no label (shopping cart)'],
  },
  { name: 'Bootstrap icon', html: '<a href="/x"><i class="bi bi-gear-fill"></i></a>', role: 'link', wanted: ['no label (gear fill)'] },
  { name: 'Lucide svg', html: `<button>${svg(undefined, 'class="lucide lucide-trash-2 h-4 w-4"')}</button>`, role: 'button', wanted: ['no label (trash 2)'] },
  { name: 'svg sprite', html: `<button>${svg('<use href="#icon-download"></use>')}</button>`, role: 'button', wanted: ['no label (download)'] },
  { name: 'svg sprite in a file', html: `<button>${svg('<use href="/sprite.svg#archive"></use>')}</button>`, role: 'button', wanted: ['no label (archive)'] },
  { name: 'data-icon', html: `<button>${svg(undefined, 'data-icon="pen"')}</button>`, role: 'button', wanted: ['no label (pen)'] },
  {
    name: 'MUI icon',
    html: `<button class="MuiButtonBase-root css-1yxmbwk">${svg(undefined, 'data-testid="DeleteIcon" class="MuiSvgIcon-root css-vubbuv"')}</button>`,
    role: 'button',
    wanted: ['no label (delete)'],
  },
  { name: 'image file', html: '<button><img src="/img/close.png" width=16 height=16></button>', role: 'button', wanted: ['no label (close)'] },
  {
    name: 'test id on the button',
    html: `<button data-testid="main-menu-trigger" id="radix-:r4:">${svg()}</button>`,
    role: 'button',
    wanted: ['no label (main menu trigger)'],
  },
  { name: 'own id', html: `<button id="saveDraft">${svg()}</button>`, role: 'button', wanted: ['no label (save draft)'] },
  { name: 'glyph from the private range', html: '<button id="refresh">\uE001</button>', role: 'button', wanted: ['no label (refresh)'] },
  { name: 'check box, text beside it', html: '<div><input type=checkbox><span>Remember me</span></div>', role: 'checkbox', wanted: ['Remember me'] },
  {
    name: 'check boxes, one text each',
    html: '<div><input type=checkbox><span>Red</span></div><div><input type=checkbox><span>Blue</span></div>',
    role: 'checkbox',
    wanted: ['Red', 'Blue'],
  },
  {
    name: 'drawn switch, text before it',
    html: '<div><span>Dark mode</span><div role=switch aria-checked=false tabindex=0 style="width:40px;height:20px;background:#ccc"></div></div>',
    role: 'switch',
    wanted: ['Dark mode'],
  },
  { name: 'check box in a table row', html: '<table><tr><td><input type=checkbox><td>Invoice 7<td>$40</table>', role: 'checkbox', wanted: ['Invoice 7 $40'] },
  { name: 'NOT: nothing to go on', html: `<button>${svg()}</button>`, role: 'button', wanted: [''] },
  {
    name: 'NOT: ids made by a library',
    html: `<button id="radix-:r4:">${svg()}</button><button id="headlessui-menu-button-12">${svg()}</button><button id="a8f3e91c">${svg()}</button><button id=":r1:">${svg()}</button><button id="ember1423">${svg()}</button>`,
    role: 'button',
    wanted: ['', '', '', '', ''],
  },
  {
    name: 'NOT: layout and size classes',
    html: `<button class="btn btn-sm"><i class="icon icon-lg"></i></button><button>${svg(undefined, 'class="h-4 w-4 icon-sm"')}</button>`,
    role: 'button',
    wanted: ['', ''],
  },
  {
    name: 'NOT: image with a hash for a name',
    html: '<button><img src="/img/9f86d081884c7d65.png" width=16 height=16></button><button><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width=16 height=16></button>',
    role: 'button',
    wanted: ['', ''],
  },
  {
    name: 'NOT: text shared by two check boxes',
    html: '<div><input type=checkbox><input type=checkbox><span>Red or blue</span></div>',
    role: 'checkbox',
    wanted: ['', ''],
  },
  {
    name: 'NOT: a page of text around one check box',
    html: `<div><input type=checkbox><p>${'Long terms and conditions. '.repeat(20)}</p></div>`,
    role: 'checkbox',
    wanted: [''],
  },
  {
    name: 'NOT: a name the page gives',
    html: `<button aria-label="Bin it"><i class="fa fa-trash"></i></button><button id=zap title="Zap it">${svg()}</button><button id=other>Send</button>`,
    role: 'button',
    wanted: ['Bin it', 'Zap it', 'Send'],
  },
];
const browser = await chromium.launch({ headless: true, args: (process.env.LAB_CHROMIUM_ARGS ?? '').split(' ').filter(Boolean) });
let passed = 0;
for (const c of CASES) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await page.setContent(`<style>button,a{display:inline-block;min-width:24px;min-height:24px}</style>${c.html}`);
  const cdp = (await page.context().newCDPSession(page)) as unknown as Cdp;
  await enableBrowser(cdp);
  const got = (await browserCandidates(cdp, { width: 1000, height: 700 })).filter((x) => x.role === c.role).map((x) => x.name);
  const ok = JSON.stringify(got) === JSON.stringify(c.wanted);
  passed += Number(ok);
  console.log(ok ? 'ok  ' : 'FAIL', c.name, ok ? '' : JSON.stringify(got));
  await page.close();
}
await browser.close();
console.log(`${passed} of ${CASES.length}, Chrome ${browser.version()}`);
process.exit(passed === CASES.length ? 0 : 1);
