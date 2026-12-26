// Presses keys real sites document, old code against new, and records what the page did. Nothing is submitted.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/devices/browser.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/keys-sites';
const N = Number(process.env.HAND_REPEATS ?? 5);
const arms = { before: await import(base), after: await import('../src/devices/browser.ts') };
const FOCUSED = `(() => { const e = document.activeElement; return !!e && (e.matches('input,textarea') || e.isContentEditable); })()`;
const cases = [
  { url: 'https://github.com/oven-sh/bun', key: '/', what: 'opens search', check: FOCUSED },
  { url: 'https://crates.io/', key: 's', what: 'focuses search', check: FOCUSED, blur: true },
  {
    url: 'https://docs.rs/serde/latest/serde/',
    key: '?',
    what: 'opens keyboard help',
    check: `!!document.querySelector('#help, .popover #help, #help-button[open]') && document.body.innerText.includes('Keyboard Shortcuts')`,
  },
  { url: 'https://en.wikipedia.org/wiki/Alan_Turing', key: 'PageDown', what: 'scrolls down', check: 'scrollY > 300' },
  { url: 'https://en.wikipedia.org/wiki/Alan_Turing', key: 'End', what: 'scrolls to the end', check: 'scrollY > 5000' },
];
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const rows = [];
for (const { url, key, what, check, blur } of cases) {
  const right: Record<'before' | 'after' | 'playwright', boolean[]> = { before: [], after: [], playwright: [] };
  for (let i = 0; i < N; i++)
    for (const which of ['before', 'after', 'playwright'] as const) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(2000);
      if (blur) await page.evaluate('document.activeElement?.blur()');
      const started = await page.evaluate(check);
      if (started) throw new Error(`${url}: the check passes before the key is pressed`);
      if (which === 'playwright') await page.keyboard.press(key);
      else await arms[which].browserPressKey(await context.newCDPSession(page), key);
      await page.waitForTimeout(1200);
      right[which].push((await page.evaluate(check)) === true);
      await context.close();
    }
  const count = (v: boolean[]) => v.filter(Boolean).length;
  console.log(`${url} ${key} ${what}: before ${count(right.before)}, after ${count(right.after)}, playwright ${count(right.playwright)} of ${N}`);
  rows.push({ url, key, what, check, runs: N, ...right });
}
await browser.close();
const body = { generatedAt: new Date().toISOString(), rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 1)}\n`);
console.log('sha256', sha256);
process.exit(0);
