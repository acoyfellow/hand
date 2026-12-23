import { chromium } from "playwright";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";

const OUT = "/Users/jcoeyman/personals/hand/site/public/demo";
const TMP = "/tmp/maze-rec-new";
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

async function recordOne(id: string, url: string, act: (page: any) => Promise<void>) {
  const dir = `${TMP}/${id}`;
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--headless=new", "--use-gl=angle", "--use-angle=metal", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir, size: { width: 1280, height: 720 } },
  });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
  await act(page);
  const video = page.video();
  await ctx.close();
  await browser.close();
  const webm = await video!.path();
  const mp4 = `${OUT}/maze-${id}.mp4`;
  const jpg = `${OUT}/maze-${id}-poster.jpg`;
  execSync(`ffmpeg -y -i "${webm}" -c:v libx264 -preset fast -crf 24 -pix_fmt yuv420p -movflags +faststart "${mp4}"`, { stdio: "ignore" });
  execSync(`ffmpeg -y -ss 2.0 -i "${mp4}" -vframes 1 -q:v 4 "${jpg}"`, { stdio: "ignore" });
  console.log(`RECORDED ${id}: ${mp4} (${existsSync(mp4)})`);
}

// L15: Chrono-Pong 4000 (drag gravity well + move paddle smoothly for 6s)
await recordOne("l15", "https://maze.customer0.dev/l15", async (page) => {
  await page.waitForTimeout(800);
  for (let i = 0; i < 18; i++) {
    await page.mouse.move(140, 180 + Math.sin(i * 0.5) * 180);
    await page.waitForTimeout(250);
  }
});

// L16: Educational Trend Coach (Auto-Pilot ON — watch 7s of live probabilities & trade lessons)
await recordOne("l16", "https://maze.customer0.dev/l16?auto=1", async (page) => {
  await page.waitForTimeout(7000);
});

// L17: Hundred Hands (3s of 100 robot hands holding water -> toggle 2 human hands -> spill! -> back to 100 hands!)
await recordOne("l17", "https://maze.customer0.dev/l17", async (page) => {
  await page.waitForTimeout(3000);
  await page.click("#modeBtn");
  await page.mouse.move(640, 380);
  await page.waitForTimeout(2600);
  await page.click("#modeBtn");
  await page.waitForTimeout(2200);
});

// L19: Level 19 live capture
await recordOne("l19", "https://maze.customer0.dev/l19", async (page) => {
  await page.waitForTimeout(5500);
});
