// L13 // THE AUCTION: 3 live `hand` agents competing PvP in Dutch + English auctions over MazeDO WebSockets!
import { readdirSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Transport } from '../../src/clef.ts';
import { browserDevice } from '../../src/devices/browser.ts';
import { Hand } from '../../src/hand.ts';

const room = process.argv[2] ?? `pit-${Math.random().toString(36).slice(2, 6)}`;
const baseUrl = process.env.MAZE_URL ?? 'https://maze.customer0.dev';
const recordDir = process.env.RECORD_DIR ?? '';

const noClef: Transport = async () => ({ status: 401, json: null, text: 'offline' });
const launchOpts = {
  headless: true,
  args: ['--headless=new', ...(process.env.HOST_RESOLVER_RULES ? [`--host-resolver-rules=${process.env.HOST_RESOLVER_RULES}`] : [])],
  ignoreDefaultArgs: ['--enable-automation'],
};
const browser = await chromium.launch({ ...launchOpts, channel: 'chrome' }).catch(() => chromium.launch(launchOpts));

// 3 distinct bounded-latency bidding strategies
const AGENTS = [
  { name: 'hand-shark', color: '#38bdf8', dutchRatio: 0.96, englishCap: 1.02, preferBig: true },
  { name: 'hand-value', color: '#34d399', dutchRatio: 0.86, englishCap: 0.92, preferBig: false },
  { name: 'hand-sniper', color: '#f472b6', dutchRatio: 0.8, englishCap: 0.96, preferBig: false },
];

type AuctionState = {
  lotIndex: number;
  totalLots: number;
  done: boolean;
  currentLot: null | { mode: 'dutch' | 'english'; title: string; price: number; estimate: number; leader: string | null; msLeft: number };
  players: { name: string; color: string; budget: number; profit: number; lots: number }[];
};

const contexts = await Promise.all(
  AGENTS.map((_a, idx) =>
    browser.newContext({
      viewport: { width: 1600, height: 960 },
      ...(idx === 0 && recordDir ? { recordVideo: { dir: recordDir, size: { width: 1600, height: 960 } } } : {}),
    }),
  ),
);

const sessions = await Promise.all(
  AGENTS.map(async (a, idx) => {
    const page = await contexts[idx].newPage();
    const u = `${baseUrl}/l13?room=${encodeURIComponent(room)}&name=${encodeURIComponent(a.name)}&color=${encodeURIComponent(a.color)}`;
    await page.goto(u, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __AUCTION__?: { getState(): unknown } }).__AUCTION__?.getState()));
    const cdp = await contexts[idx].newCDPSession(page);
    const device = await browserDevice(cdp, { showCursor: false });
    const hand = new Hand(noClef, device, {
      model: 'clef-2',
      method: 'ax_text',
      tau: 0.5,
      minMargin: 0.6,
      riskTau: 0.5,
      injectionTau: 0.5,
      verify: false,
      localMatch: true,
    });
    return { ...a, page, hand };
  }),
);

// Start a fresh 6-lot match once all 3 hands are seated in MazeDO
await sessions[0].hand.batch([{ kind: 'click', target: 'START NEW 6-LOT MATCH', confirm: true }]);
await new Promise((r) => setTimeout(r, 250));

const t0 = performance.now();
await Promise.all(
  sessions.map(async (s) => {
    let lastActedLot = -1;
    let lastBidPrice = 0;
    while (performance.now() - t0 < 35000) {
      const st: AuctionState | null = await s.page.evaluate(() =>
        (window as unknown as { __AUCTION__: { getState(): AuctionState | null } }).__AUCTION__.getState(),
      );
      if (!st) {
        await new Promise((r) => setTimeout(r, 80));
        continue;
      }
      if (st.done) break;
      const lot = st.currentLot;
      if (!lot) {
        await new Promise((r) => setTimeout(r, 80));
        continue;
      }
      const me = st.players.find((p) => p.name === s.name);
      const budget = me?.budget ?? 0;

      if (lot.mode === 'dutch') {
        const trigger = lot.estimate * s.dutchRatio;
        if (lot.price <= trigger && budget >= lot.price && lastActedLot !== st.lotIndex) {
          lastActedLot = st.lotIndex;
          await s.hand.batch([{ kind: 'click', target: 'SNATCH AT CURRENT PRICE', confirm: true }]);
        }
      } else {
        const cap = lot.estimate * s.englishCap;
        const inc = s.preferBig && lot.price + 300 <= cap ? 300 : 100;
        if (lot.leader !== s.name && lot.price + inc <= cap && budget >= lot.price + inc && lot.price !== lastBidPrice) {
          lastBidPrice = lot.price;
          await s.hand.batch([{ kind: 'click', target: inc === 300 ? 'BID +$300' : 'BID +$100', confirm: true }]);
        }
      }
      await new Promise((r) => setTimeout(r, 110));
    }
  }),
);

// Hold 1s on final standings for the video
await new Promise((r) => setTimeout(r, 1000));
const finalSt: AuctionState | null = await sessions[0].page.evaluate(() =>
  (window as unknown as { __AUCTION__: { getState(): AuctionState | null } }).__AUCTION__.getState(),
);
const wallMs = Math.round(performance.now() - t0);
const sorted = [...(finalSt?.players ?? [])].sort((a, b) => b.profit - a.profit);
console.log('L13_RESULT:', JSON.stringify({ room, wallMs, done: finalSt?.done, winner: sorted[0], standings: sorted }));

for (const c of contexts) await c.close();
await browser.close();
if (recordDir) {
  const webm = readdirSync(recordDir).find((f) => f.endsWith('.webm'));
  if (webm) console.log('WEBM:', `${recordDir}/${webm}`);
}
