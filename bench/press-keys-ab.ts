// Presses each key in Chrome with the old code, the new code and Playwright's own keyboard, and compares what the page saw and did.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/devices/browser.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/press-keys-ab';
const arms = { before: await import(base), after: await import('../src/devices/browser.ts') };

const SHIFTED: Record<string, string> = Object.fromEntries([...'~!@#$%^&*()_+{}|:"<>?'].map((c, i) => [c, "`1234567890-=[]\\;',./"[i] as string]));
const playwrightName = (c: string) => (SHIFTED[c] ? `Shift+${CODES[SHIFTED[c] as string] ?? `Digit${SHIFTED[c]}`}` : /[A-Z]/.test(c) ? `Shift+${c}` : c);
const CODES: Record<string, string> = {
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
};
const characters = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).map((c) => ({
  group: 'characters',
  key: c,
  reference: playwrightName(c),
  focus: 'area',
}));
const named = (group: string, focus: string, keys: [string, string][]) => keys.map(([key, reference]) => ({ group, key, reference, focus }));
const cases = [
  ...characters,
  ...named('editing keys', 'area', [
    ['Backspace', 'Backspace'],
    ['Delete', 'Delete'],
    ['Left', 'ArrowLeft'],
    ['Right', 'ArrowRight'],
    ['Up', 'ArrowUp'],
    ['Down', 'ArrowDown'],
    ['Enter', 'Enter'],
    ['Space', 'Space'],
    ['Tab', 'Tab'],
    ['shift+tab', 'Shift+Tab'],
    ['Escape', 'Escape'],
  ]),
  ...named('paging keys', 'page', [
    ['PageDown', 'PageDown'],
    ['PageUp', 'PageUp'],
    ['End', 'End'],
    ['Home', 'Home'],
    ['F2', 'F2'],
  ]),
  ...named('shortcuts', 'area', [
    ['cmd+a', 'Meta+a'],
    ['cmd+z', 'Meta+z'],
    ['ctrl+k', 'Control+k'],
    ['cmd+k', 'Meta+k'],
    ['cmd+enter', 'Meta+Enter'],
    ['ctrl+enter', 'Control+Enter'],
    ['shift+enter', 'Shift+Enter'],
    ['shift+left', 'Shift+ArrowLeft'],
    ['alt+left', 'Alt+ArrowLeft'],
    ['shift+up', 'Shift+ArrowUp'],
    ['cmd+shift+p', 'Meta+Shift+p'],
  ]),
];
const html = `<style>body{height:6000px}</style><input id=first><textarea id=area rows=4></textarea><input id=last><script>
let seen=[];for (const type of ['keydown','keypress','keyup']) addEventListener(type,(e)=>{ if (!['Shift','Control','Alt','Meta'].includes(e.key)) seen.push([type,e.key,e.code,e.keyCode,e.shiftKey,e.ctrlKey,e.altKey,e.metaKey].join(' ')) });
</script>`;
const STATE = `(() => { const a = document.getElementById('area'); return { did: [a.value, a.selectionStart, a.selectionEnd, document.activeElement.id, Math.round(scrollY)], seen }; })()`;
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

async function run(which: 'before' | 'after' | 'reference', test: (typeof cases)[number]) {
  const page = await context.newPage();
  await page.setContent(html);
  if (test.focus === 'page') await page.evaluate('scrollTo(0, 2000)');
  else {
    await page.focus('#area');
    await page.keyboard.insertText('one two\nthree four');
    await page.evaluate('area.setSelectionRange(11, 11)');
  }
  let error: string | undefined;
  try {
    if (which === 'reference') await page.keyboard.press(test.reference);
    else await arms[which].browserPressKey(await context.newCDPSession(page), test.key);
  } catch (thrown) {
    error = String(thrown).slice(0, 120);
  }
  await page.waitForTimeout(test.focus === 'page' ? 700 : 60);
  const state = (await page.evaluate(STATE)) as { did: unknown[]; seen: string[] };
  await page.close();
  return { ...state, error };
}

const rows = [];
for (const test of cases) {
  const [reference, before, after] = [await run('reference', test), await run('before', test), await run('after', test)];
  const same = (r: typeof before) => ({
    did: JSON.stringify(r.did) === JSON.stringify(reference.did),
    seen: JSON.stringify(r.seen) === JSON.stringify(reference.seen),
  });
  rows.push({ ...test, reference, playwright: test.reference, before: { ...before, same: same(before) }, after: { ...after, same: same(after) } });
}
await browser.close();
for (const group of new Set(cases.map((c) => c.group))) {
  const of = rows.filter((r) => r.group === group);
  const count = (which: 'before' | 'after', what: 'did' | 'seen') => of.filter((r) => r[which].same[what]).length;
  console.log(
    `${group}: same effect ${count('before', 'did')} -> ${count('after', 'did')} of ${of.length}; same events ${count('before', 'seen')} -> ${count('after', 'seen')} of ${of.length}`,
  );
}
for (const r of rows)
  if (!r.after.same.did || !r.after.same.seen)
    console.log('  differs:', r.key, JSON.stringify({ want: [r.reference.did, r.reference.seen], got: [r.after.did, r.after.seen] }).slice(0, 420));
const body = { generatedAt: new Date().toISOString(), chrome: browser.version(), rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 1)}\n`);
console.log('sha256', sha256);
process.exit(0);
