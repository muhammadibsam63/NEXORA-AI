/** Auth scroll fix verification: every control reachable at short heights. */
import { chromium } from "playwright-core";
import fs from "node:fs";
const BASE = process.env.BASE_URL || "http://localhost:3417";
const OUT = `${process.env.HOME}/workspace/nexora-ai-screenshots`;
fs.mkdirSync(OUT, { recursive: true });
const pwCache = [];
try { for (const d of fs.readdirSync(`${process.env.HOME}/.cache/ms-playwright`)) pwCache.push(`${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`); } catch {}
const exe = [process.env.CHROMIUM_PATH, ...pwCache, "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
let checks = 0, failures = 0;
const check = (n, ok, d = "") => { checks++; console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : " " + d}`); if (!ok) failures++; };

const sizes = [
  { w: 1440, h: 600 }, { w: 1440, h: 700 }, { w: 1366, h: 768 }, { w: 1440, h: 900 },
  { w: 1024, h: 700 }, { w: 768, h: 700 }, { w: 390, h: 700 }, { w: 360, h: 600 },
];
for (const route of ["/signup", "/login", "/forgot-password"]) {
  for (const { w, h } of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto(BASE + route, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(600);
    const r = await page.evaluate(async () => {
      const form = document.querySelector(".auth-form");
      const card = document.querySelector(".auth-card");
      if (!form || !card) return { missing: true };
      const scrollable = form.scrollHeight > form.clientHeight + 1;
      form.scrollTop = form.scrollHeight;
      await new Promise((res) => setTimeout(res, 150));
      const cardRect = card.getBoundingClientRect();
      const last = card.querySelector(".auth-switch, .auth-note") || card.lastElementChild;
      const lastRect = last.getBoundingClientRect();
      const bottomVisible = lastRect.bottom <= window.innerHeight + 2 && lastRect.top >= -2;
      // scroll back to top: card top reachable
      form.scrollTop = 0;
      await new Promise((res) => setTimeout(res, 150));
      const topRect = card.getBoundingClientRect();
      const topVisible = topRect.top >= -2;
      const hOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      return { scrollable, bottomVisible, topVisible, hOverflow, scrollH: form.scrollHeight, clientH: form.clientHeight };
    });
    check(`${route} ${w}x${h}: bottom reachable`, !r.missing && r.bottomVisible, JSON.stringify(r));
    check(`${route} ${w}x${h}: top reachable`, !r.missing && r.topVisible, JSON.stringify(r));
    check(`${route} ${w}x${h}: no h-overflow`, !r.missing && r.hOverflow <= 1, JSON.stringify(r));
    check(`${route} ${w}x${h}: no page errors`, errs.length === 0, errs.join(";"));
    if (route === "/signup" && w === 1440 && h === 600) {
      await page.evaluate(() => { const f = document.querySelector(".auth-form"); f.scrollTop = f.scrollHeight; });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/signup-scroll-bottom-1440x600.png` });
      await page.evaluate(() => { document.querySelector(".auth-form").scrollTop = 0; });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/signup-scroll-top-1440x600.png` });
    }
    if (route === "/signup" && w === 390) {
      await page.evaluate(() => { const f = document.querySelector(".auth-form"); f.scrollTop = f.scrollHeight; });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/signup-scroll-bottom-390.png` });
    }
    await page.close();
  }
}
// workspace shell still works: chat internal scroll present
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 700 } });
  await page.goto(BASE + "/", { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(800);
  const skip = page.getByRole("button", { name: "Skip tour" });
  if (await skip.isVisible().catch(() => false)) await skip.click();
  const ok = await page.evaluate(() => !!document.querySelector(".sidebar") && document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);
  check("workspace shell renders, no h-overflow", ok);
  await page.close();
}
await browser.close();
console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
