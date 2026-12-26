// What Enter and Space really do in Chrome, old code against new, on a form, a text area, a button and a check box.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.HAND_BASE_MODULE;
if (!base) throw new Error('set HAND_BASE_MODULE to the old src/devices/browser.ts');
const out = process.env.HAND_OUT ?? 'bench/runs/keys-ab';
const arms = { before: await import(base), after: await import('../src/devices/browser.ts') };
const html = `<form onsubmit="event.preventDefault();done('submitted')"><input id=field></form><textarea id=area oninput="done('typed '+JSON.stringify(this.value))"></textarea>
<button id=button onclick="done('pressed')">Go</button><input type=checkbox id=check onchange="done('ticked')"><script>var did='nothing';function done(x){did=x}</script>`;
const cases = [
  ['field', 'enter', 'submitted'],
  ['area', 'enter', 'typed "\\n"'],
  ['button', 'enter', 'pressed'],
  ['button', 'space', 'pressed'],
  ['check', 'space', 'ticked'],
] as const;
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const rows = [];
for (const [id, key, want] of cases) {
  const row: Record<string, string> = { id, key, want };
  for (const which of ['before', 'after'] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.setContent(html);
    const device = await arms[which].browserDevice(await context.newCDPSession(page));
    await page.focus(`#${id}`);
    await device.pressKey(key);
    await page.waitForTimeout(100);
    row[which] = String(await page.evaluate('did'));
    await context.close();
  }
  rows.push(row);
  console.log(JSON.stringify(row));
}
await browser.close();
const body = { generatedAt: new Date().toISOString(), rows };
const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/results.json`, `${JSON.stringify({ ...body, sha256 }, null, 2)}\n`);
console.log('sha256', sha256);
process.exit(0);
