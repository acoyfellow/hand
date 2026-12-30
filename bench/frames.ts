import { chromium } from 'playwright';
import type { Transport } from '../src/clef.ts';
import { cdp } from './browser.ts';

/**
 * Controls and words inside frames (iframes), as in embedded editors, forms and booking boxes, in a real Chrome on pages we wrote.
 * The model check is stubbed, so this shows what hand can see and reach, not what a model does with it.
 * HAND_ROOT=<checkout> runs the same cases on another version.
 */
const ROOT = process.env.HAND_ROOT ?? `${import.meta.dir}/..`;
const { browserDevice } = await import(`${ROOT}/src/devices/browser.ts`);
const { Hand } = await import(`${ROOT}/src/hand.ts`);
const { DEFAULT_HAND } = await import(`${ROOT}/src/mcp.ts`);

const FORM = `<body style="margin:0"><p>Card details</p><button data-n="Next">Next step</button> <input aria-label="Card number"> <label><input type=checkbox data-n="tick">Save card</label>
  <select aria-label="Country"><option>France<option>Peru</select>`;
const LOG = `<!doctype html><script>const root = (w) => { try { return w.parent !== w && w.parent.document ? root(w.parent) : w } catch { return w } };
  root(window).log ??= []; addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) root(window).log.push(b.dataset.n) }, true)</script>`;
const PAGES: Record<string, string> = {
  '/form': FORM,
  '/nest': `<button data-n="Middle">Middle</button><iframe src="/form" style="width:420px;height:160px"></iframe>`,
  '/long': `<body style="margin:0"><button data-n="First">First</button><div style="height:900px"></div><button data-n="Last">Last</button>`,
};
type Do = 'press' | 'type' | 'tick' | 'choose' | 'unlisted' | 'covered' | 'read' | 'told';
interface Case {
  readonly name: string;
  readonly html: (port: number) => string;
  readonly do: Do;
  readonly target?: string;
  readonly before?: string;
}
const frame = (src: string, style = '') => `<iframe src="${src}" style="width:460px;height:200px;${style}"></iframe>`;
const CASES: Case[] = [
  { name: 'button', html: () => frame('/form'), do: 'press' },
  { name: 'field', html: () => frame('/form'), do: 'type' },
  { name: 'check box', html: () => frame('/form'), do: 'tick' },
  { name: 'dropdown', html: () => frame('/form'), do: 'choose' },
  { name: 'words', html: () => frame('/form'), do: 'read' },
  {
    name: 'written into the page (srcdoc)',
    html: () =>
      `<iframe srcdoc='${LOG}${FORM}'></iframe>`
        .replace('<iframe', '<iframe style="width:460px;height:200px"')
        .replaceAll("('click'", '(&#39;click&#39;')
        .replaceAll("('[data-n]')", '(&#39;[data-n]&#39;)'),
    do: 'press',
  },
  { name: 'frame in a frame', html: () => frame('/nest', 'height:260px'), do: 'press' },
  { name: 'words, frame in a frame', html: () => frame('/nest', 'height:260px'), do: 'read' },
  { name: 'border and padding', html: () => frame('/form', 'border:12px solid;padding:30px'), do: 'press' },
  { name: 'shrunk frame', html: () => frame('/form', 'transform:scale(.6);transform-origin:0 0'), do: 'press' },
  {
    name: 'page scrolled down',
    html: () => `<div style="height:1500px"></div>${frame('/form')}<div style="height:900px"></div>`,
    do: 'press',
    before: 'scrollTo(0, 1400)',
  },
  {
    name: 'frame scrolled down',
    html: () => frame('/long'),
    do: 'press',
    target: 'Last',
    before: 'document.querySelector("iframe").contentWindow.scrollTo(0, 9999)',
  },
  { name: 'another host of the same site', html: (port) => frame(`http://forms.shop.test:${port}/form`), do: 'press' },
  { name: 'scrolled away inside the frame', html: () => frame('/long'), do: 'unlisted', target: 'Last' },
  { name: 'hidden frame', html: () => frame('/form', 'visibility:hidden'), do: 'unlisted' },
  { name: 'frame below the window', html: () => `<div style="height:2000px"></div>${frame('/form')}`, do: 'unlisted' },
  {
    name: 'frame behind a dialog',
    html: () => `${frame('/form')}<div role=dialog style="position:fixed;inset:0;background:#fff">Are you sure?</div>`,
    do: 'unlisted',
  },
  {
    name: 'frame behind a cover',
    html: () => `${frame('/form')}<div data-n="cover" style="position:fixed;inset:0;background:#fffc">Please wait</div>`,
    do: 'covered',
  },
  { name: 'another site: says it cannot be read', html: (port) => frame(`http://127.0.0.1:${port}/form`), do: 'told' },
];
const server: Bun.Server<undefined> = Bun.serve({
  port: 0,
  fetch: (request): Response => {
    const { pathname } = new URL(request.url);
    const at = /^\/case\/(\d+)$/.exec(pathname)?.[1];
    const html = at ? `<button data-n="Outer">Outer</button><br>${CASES[Number(at)]?.html(server.port as number)}` : PAGES[pathname];
    return html ? new Response(LOG + html, { headers: { 'content-type': 'text/html' } }) : new Response('', { status: 404 });
  },
});
const noInjection: Transport = async () => {
  const json = { result: { answers: { injection: { type: 'noul', noul: 0 } }, usage: { input_tokens: 1 } } };
  return { status: 200, json, text: JSON.stringify(json) };
};
const args = (process.env.LAB_CHROMIUM_ARGS ?? '').split(' ').filter(Boolean);
const browser = await chromium.launch({
  args: [...args, '--site-per-process', '--host-resolver-rules=MAP *.shop.test 127.0.0.1', '--proxy-bypass-list=*.shop.test;127.0.0.1'],
});
let right = 0;
for (const [i, c] of CASES.entries()) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  await page.goto(`http://www.shop.test:${server.port}/case/${i}`);
  if (c.before) await page.evaluate(c.before);
  await page.waitForTimeout(100);
  const device = await browserDevice(await cdp(page));
  const hand = new Hand(noInjection, device, DEFAULT_HAND);
  const wanted = c.target ?? { type: 'Card number', tick: 'Save card', choose: 'Country' }[c.do as string] ?? 'Next step';
  const id = (await hand.outline()).match(new RegExp(`\\[(e\\d+)\\] \\w+ "${wanted}"`))?.[1];
  const clicked = async () => (await Promise.all(page.frames().map((f) => f.evaluate<string[]>('window.log ?? []').catch(() => [])))).flat().join();
  const inFrames = async (read: string) =>
    (await Promise.all(page.frames().map((f) => f.evaluate<unknown>(read).catch(() => undefined)))).find((v) => v !== undefined && v !== null);
  let ok = false;
  let note = id ? 'listed' : 'not listed';
  try {
    if (c.do === 'unlisted') ok = !id;
    else if (c.do === 'read' || c.do === 'told') {
      const text: string = await device.text();
      ok = text.includes(c.do === 'read' ? 'Card details' : 'comes from 127.0.0.1 and cannot be read');
      note = JSON.stringify(text.slice(0, 120));
    } else if (id) {
      const target = (await device.candidates()).find((x: { id: string }) => x.id === id);
      if (c.do === 'type') {
        await device.typeInto(target, '4242');
        ok = (await inFrames(`document.querySelector('input[aria-label]')?.value`)) === '4242';
      } else if (c.do === 'choose') {
        await device.setValue(target, 'Peru');
        ok = (await inFrames(`document.querySelector('select')?.value`)) === 'Peru';
      } else if (c.do === 'tick') ok = (await device.setChecked(target, true)).ok;
      else {
        note = (await hand.act(id)).slice(0, 90);
        ok = (await clicked()) === (c.do === 'covered' ? '' : (c.target ?? 'Next'));
        note += ` | clicked ${(await clicked()) || 'nothing'}`;
      }
    }
  } catch (error) {
    note = `ERROR ${String(error).slice(0, 120)}`;
  }
  if (ok) right++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${c.name}: ${note}`);
  await page.close();
}
console.log(`${right} of ${CASES.length} right, Chrome ${browser.version()}`);
process.exit(right === CASES.length ? 0 : 1);
