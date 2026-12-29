/**
 * Screenshot evidence: Home, Chat, Browser, Research, Coding, Documents,
 * Creative, Settings at 1440px and 390px. Also generates PWA PNG icons.
 * Usage: BASE_URL=http://localhost:3417 node scripts/screenshots.mjs
 */
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3417";
const OUT = process.env.OUT_DIR || new URL("../../nexora-ai-screenshots", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const pwCache = [];
try { for (const d of fs.readdirSync(process.env.HOME + "/.cache/ms-playwright")) pwCache.push(`${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`); } catch {}
const exe = [process.env.CHROMIUM_PATH, ...pwCache, "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

// PWA icons from the original emblem
for (const size of [192, 512]) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  const svg = fs.readFileSync(new URL("../public/icons/emblem.svg", import.meta.url), "utf8");
  await p.setContent(`<body style="margin:0">${svg.replace('viewBox="0 0 100 100"', `viewBox="0 0 100 100" width="${size}" height="${size}"`)}</body>`);
  await p.screenshot({ path: new URL(`../public/icons/icon-${size}.png`, import.meta.url).pathname });
  await p.close();
}
console.log("icons generated");

const VIEWS = [
  ["home", "Home"], ["chat", "AI Chat"], ["browser", "Browser Agent"], ["research", "Deep Research"],
  ["coding", "Coding Agent"], ["documents", "Document Intelligence"], ["creative", "Creative Studio"], ["settings", "Settings"],
];

for (const width of [1440, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 768 ? 900 : 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 60000 });
  await page.getByRole("button", { name: /Explore as guest/ }).click();
  await page.waitForTimeout(1600);
  for (const [slug, label] of VIEWS) {
    if (slug !== "home") {
      if (width <= 768) {
        // open drawer then tap nav item
        await page.getByRole("button", { name: "Menu", exact: true }).click().catch(() => {});
        await page.waitForTimeout(450);
      }
      await page.locator(".sidebar .nav-item", { hasText: label }).first().click().catch(async () => {
        await page.getByRole("button", { name: label }).first().click();
      });
      await page.waitForTimeout(1100);
    }
    if (slug === "chat") {
      await page.getByRole("button", { name: "What can you do?" }).click();
      await page.waitForTimeout(3200);
    }
    if (slug === "browser") {
      await page.getByLabel("Browser task").fill(`open ${BASE}/`);
      await page.getByRole("button", { name: /Run task/ }).click();
      await page.waitForTimeout(7000);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: `${OUT}/${slug}-${width}.png` });
    console.log(`${slug}-${width}.png  horizontal-overflow=${overflow}px`);
  }
  console.log(`console errors @${width}:`, errors.length ? errors.slice(0, 6) : "none");
  await ctx.close();
}
await browser.close();
console.log("done ->", OUT);
