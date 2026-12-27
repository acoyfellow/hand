import { chromium } from 'playwright';
import { browserCandidates, browserType } from '../src/devices/browser.ts';
import { cdp } from './browser.ts';

/**
 * Types into each part of Chrome's own date and time fields, in a real Chrome. No model is called.
 * Until 2026-12-27 aiming at one of these parts crashed the tab. Found by bench/runs/real-full-1.
 */
interface Case {
  readonly type: string;
  readonly start: string;
  readonly steps: readonly (readonly [part: string, text: string])[];
  readonly end: string;
  /** Typing must fail and say so. */
  readonly refused?: boolean;
}
const CASES: Case[] = [
  {
    type: 'date',
    start: '2024-07-18',
    steps: [
      ['Month', '08'],
      ['Day', '5'],
      ['Year', '2025'],
    ],
    end: '2025-08-05',
  },
  {
    type: 'date',
    start: '',
    steps: [
      ['Month', '7'],
      ['Day', '19'],
      ['Year', '2025'],
    ],
    end: '2025-07-19',
  },
  { type: 'date', start: '2024-07-18', steps: [['Month', '2025-07-19']], end: '2024-07-18', refused: true },
  { type: 'date', start: '2024-07-18', steps: [['Month', '0719']], end: '2024-07-18', refused: true },
  { type: 'date', start: '2024-07-18', steps: [['Day', '']], end: '2024-07-18', refused: true },
  { type: 'date readonly', start: '2024-07-18', steps: [['Month', '08']], end: '2024-07-18', refused: true },
  {
    type: 'date',
    start: '2024-07-18',
    steps: [
      ['Month', '10'],
      ['Month', '3'],
      ['Month', '12'],
    ],
    end: '2024-12-18',
  },
  {
    type: 'time',
    start: '',
    steps: [
      ['Hours', '02'],
      ['Minutes', '30'],
      ['AM/PM', 'PM'],
    ],
    end: '14:30',
  },
  { type: 'time', start: '', steps: [['Hours', '14']], end: '', refused: true },
  {
    type: 'datetime-local',
    start: '',
    steps: [
      ['Month', '12'],
      ['Day', '28'],
      ['Year', '2026'],
      ['Hours', '9'],
      ['Minutes', '00'],
      ['AM/PM', 'AM'],
    ],
    end: '2026-12-28T09:00',
  },
  {
    type: 'month',
    start: '',
    steps: [
      ['Month', 'July'],
      ['Year', '2025'],
    ],
    end: '2025-07',
  },
  {
    type: 'week',
    start: '',
    steps: [
      ['Week', '30'],
      ['Year', '2025'],
    ],
    end: '2025-W30',
  },
];
const VIEW = { width: 1280, height: 800 };
const limit = <A>(work: Promise<A>) => Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('no answer in 5 s')), 5000))]);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
let right = 0;
for (const { type, start, steps, end, refused = false } of CASES) {
  const context = await browser.newContext({ locale: 'en-US', viewport: VIEW });
  const page = await context.newPage();
  await page.setContent(`<label>When <input id=d type=${type} value="${start}"></label>`);
  const session = await cdp(page);
  let error = '';
  let value = 'page gone';
  try {
    for (const [part, text] of steps) {
      const field = (await browserCandidates(session, VIEW)).find((c) => c.role === 'spinbutton' && c.name.startsWith(part));
      if (!field) throw new Error(`${part} is not listed`);
      await limit(browserType(session, field, text));
    }
  } catch (e) {
    error = (e as Error).message;
  }
  try {
    value = await limit(page.locator('#d').inputValue());
  } catch {}
  const ok = value === end && Boolean(error) === refused;
  if (ok) right++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${type} "${start}" ${steps.map(([part, text]) => `${part}=${text}`).join(' ')} -> "${value}"${error ? ` (${error})` : ''}`,
  );
  await Promise.race([context.close(), new Promise((done) => setTimeout(done, 1000))]);
}
console.log(`${right} of ${CASES.length} date and time cases right, Chrome ${browser.version()}`);
process.exit(right === CASES.length ? 0 : 1);
