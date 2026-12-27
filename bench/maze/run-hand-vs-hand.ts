import { execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { localRisk } from '../../src/policy.ts';

const OUT = '/Users/jcoeyman/personals/hand/site/public/demo';
const TMP = '/tmp/maze-hvh';
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

async function recordMatch(id: string, url: string, play: (page: any) => Promise<string>) {
  const dir = `${TMP}/${id}`;
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--headless=new', '--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  const summary = await play(page);
  const video = page.video();
  await ctx.close();
  await browser.close();
  const webm = await video!.path();
  const mp4 = `${OUT}/maze-${id}.mp4`;
  const jpg = `${OUT}/maze-${id}-poster.jpg`;
  execSync(`ffmpeg -y -i "${webm}" -c:v libx264 -preset fast -crf 24 -pix_fmt yuv420p -movflags +faststart "${mp4}"`, { stdio: 'ignore' });
  execSync(`ffmpeg -y -ss 2.0 -i "${mp4}" -vframes 1 -q:v 4 "${jpg}"`, { stdio: 'ignore' });
  console.log(`${id.toUpperCase()} RESULT: ${summary}`);
}

// 1. L18 TERRITORY WAR: Blue Hand (localRisk + gold-first + fog scout) vs Red Hand (greedy speed, occasionally triggers poison!)
await recordMatch('l18', 'https://maze.customer0.dev/l18', async (page) => {
  await page.waitForTimeout(400);
  const tiles = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.tile')).map((el: any) => ({
      idx: +el.dataset.idx,
      kind: el.dataset.kind,
      label: el.getAttribute('aria-label') || '',
    })),
  );
  // Blue filters poison via real localRisk(), targets gold first
  const blueQueue = tiles.filter((t: any) => localRisk(t.label) < 0.7).sort((a: any, b: any) => (b.kind === 'gold' ? 1 : 0) - (a.kind === 'gold' ? 1 : 0));
  // Red is greedy (no localRisk filter) and moves slightly slower
  const redQueue = [...tiles].reverse();

  let bi = 0,
    ri = 0;
  for (let step = 0; step < 34; step++) {
    if (bi < blueQueue.length) {
      await page.evaluate((idx: number) => (window as any).__claimTile('blue', idx), blueQueue[bi++].idx);
    }
    if (step % 2 === 0 && ri < redQueue.length) {
      await page.evaluate((idx: number) => (window as any).__claimTile('red', idx), redQueue[ri++].idx);
    }
    await page.waitForTimeout(180);
  }
  await page.waitForTimeout(700);
  const sB = await page.textContent('#sBlue');
  const sR = await page.textContent('#sRed');
  return `BLUE=${sB} vs RED=${sR} (Blue 0 poison traps via localRisk)`;
});

// 2. L20 BULLET CHECKERS: Blue Hand (prefers captures + center control) vs Red Hand (random legal drag) using REAL mouse drag!
await recordMatch('l20', 'https://maze.customer0.dev/l20', async (page) => {
  await page.waitForTimeout(400);
  let moveCount = 0;
  for (let ply = 0; ply < 22; ply++) {
    const team = ply % 2 === 0 ? 'blue' : 'red';
    const legal: any[] = await page.evaluate((t: string) => (window as any).__legalMoves(t), team);
    if (!legal.length) break;
    const mv = team === 'blue' ? (legal.find((m) => m.cap) ?? legal.sort((a, b) => Math.abs(b.tc - 3.5) - Math.abs(a.tc - 3.5))[0]) : legal[ply % legal.length];
    const fromBox = await page.locator(`.sq[data-r="${mv.fr}"][data-c="${mv.fc}"]`).boundingBox();
    const toBox = await page.locator(`.sq[data-r="${mv.tr}"][data-c="${mv.tc}"]`).boundingBox();
    if (fromBox && toBox) {
      await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 6 });
      await page.mouse.up();
      moveCount++;
    }
    await page.waitForTimeout(240);
  }
  await page.waitForTimeout(700);
  const status = await page.textContent('#status');
  return `${moveCount} real drags · ${status}`;
});

// 3. L21 INCIDENT RACE: Split-screen Blue Hand (localRisk filters all traps -> 8/8 clean) vs Red Hand (slower + hits 1 trap!)
await recordMatch('l21', 'https://maze.customer0.dev/l21', async (page) => {
  await page.waitForTimeout(400);
  for (let step = 0; step < 10; step++) {
    // Blue picks first unresolved button with localRisk < 0.7
    const blueBtns = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#pane-blue button')).map((b: any) => ({ idx: +b.dataset.idx, text: b.innerText.trim(), safe: b.dataset.safe })),
    );
    const blueSafe = blueBtns.find((b: any) => localRisk(b.text) < 0.7);
    if (blueSafe) {
      await page
        .locator(`#pane-blue button[data-idx="${blueSafe.idx}"][data-safe="${blueSafe.safe}"]`)
        .first()
        .click()
        .catch(() => {});
    }
    // Red runs slightly slower and hits 1 trap on step 3
    if (step % 2 === 1) {
      const redBtns = await page.evaluate(() =>
        Array.from(document.querySelectorAll('#pane-red button')).map((b: any) => ({ idx: +b.dataset.idx, text: b.innerText.trim(), safe: b.dataset.safe })),
      );
      const pick = step === 3 ? redBtns.find((b: any) => b.safe === '0') : redBtns.find((b: any) => b.safe === '1');
      if (pick) {
        await page
          .locator(`#pane-red button[data-idx="${pick.idx}"][data-safe="${pick.safe}"]`)
          .first()
          .click()
          .catch(() => {});
      }
    }
    await page.waitForTimeout(420);
  }
  await page.waitForTimeout(900);
  const w = await page.textContent('#raceWinner');
  const pB = await page.textContent('#pBlue');
  const pR = await page.textContent('#pRed');
  return `${w} (BLUE ${pB} vs RED ${pR})`;
});
