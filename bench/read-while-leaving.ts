import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright';
import { browserDevice } from '../src/devices/browser.ts';
import { cdp } from './browser.ts';

/**
 * Reads a page that goes to another one halfway through the read, in a real Chrome. The page leaves after the read's 1st, 2nd, 3rd... message.
 * The read has to be done again on the new page, not fail, and must not mix the two. Leaving once everything is read gives the old page's list, which was true then.
 */
const server = createServer((req, res) => {
  const rows = Array.from({ length: 8 }, (_, i) => `<li><button>Open ${req.url} ${i}</button> <span onclick="1">More ${req.url} ${i}</span></li>`).join('');
  res.setHeader('content-type', 'text/html');
  res.end(`<title>${req.url}</title><ul>${rows}</ul>`);
}).listen(0, '127.0.0.1');
const { port } = server.address() as AddressInfo;
const browser = await chromium.launch();
let failed = 0;
let reads = 0;
for (let step = 1; ; step++) {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/old`);
  const session = await cdp(page);
  let sent = Number.NEGATIVE_INFINITY;
  const device = await browserDevice({
    ...session,
    on: session.on.bind(session),
    send: async (method: string, params?: object) => {
      const answer = await session.send(method as never, params as never);
      if (++sent === step) await page.goto(`http://localhost:${port}/new`);
      return answer;
    },
  } as never);
  sent = 0;
  try {
    const names = (await device.candidates()).map((c) => c.name);
    if (sent < step) break;
    reads++;
    if (names.length !== 16 || new Set(names.map((name) => name.split(' ')[1])).size !== 1) {
      failed++;
      console.log(`step ${step}: wrong controls: ${names.length}, ${names.slice(0, 3).join(', ')}`);
    }
  } catch (error) {
    reads++;
    failed++;
    console.log(`step ${step}: ${(error as Error).message.split('\n')[0]}`);
  }
  await page.close();
}
console.log(`${reads - failed} of ${reads} reads right, Chrome ${browser.version()}`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
