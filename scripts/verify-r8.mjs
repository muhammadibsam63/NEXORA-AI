/** Round 8 motion QC: entrance, sidebar, nav transitions, chat, composer,
 *  auth scroll+motion, modules, modals, responsive, reduced motion. */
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
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth <= 1);

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem("nexora-onboarded", "1"));
const page = await ctx.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e)));
await page.goto(BASE + "/", { waitUntil: "networkidle" }).catch(() => {});
await page.waitForTimeout(1600);
check("home loads, hero visible", await page.locator(".hero-title").isVisible().catch(() => false));
check("quick cards visible", (await page.locator(".quick-card").count()) === 6);
check("no custom cursor ring (native only)", (await page.locator(".cursor-ring").count()) === 0);
check("no h-overflow home", await noOverflow(page));
await page.mouse.move(720, 300); await page.waitForTimeout(250);
await page.screenshot({ path: `${OUT}/home-r8-1440.png` });

/* sidebar collapse/expand */
await page.locator('button[aria-label="Collapse sidebar"]').click();
await page.waitForTimeout(550);
const collapsedW = await page.evaluate(() => document.querySelector(".sidebar").getBoundingClientRect().width);
check("sidebar collapses to rail", collapsedW <= 76, `w=${collapsedW}`);
await page.screenshot({ path: `${OUT}/sidebar-collapsed-r8-1440.png` });
await page.locator('button[aria-label="Expand sidebar"]').click();
await page.waitForTimeout(550);
check("sidebar expands", await page.evaluate(() => document.querySelector(".sidebar").getBoundingClientRect().width > 200));

/* navigation transitions across modules */
for (const label of ["Browser Agent", "Deep Research", "Coding Agent", "Creative Studio", "Document Intelligence", "Projects", "Library", "Settings"]) {
  await page.locator(".nav-item", { hasText: label }).first().click();
  await page.waitForTimeout(650);
  check(`nav -> ${label} renders`, await page.locator(".view").isVisible());
  check(`nav -> ${label} no h-overflow`, await noOverflow(page));
}
await page.screenshot({ path: `${OUT}/settings-r8-1440.png` });

/* command palette motion + Escape */
await page.keyboard.press("Control+k");
await page.waitForTimeout(450);
check("palette opens", await page.locator(".palette").isVisible().catch(() => false));
await page.screenshot({ path: `${OUT}/palette-r8-1440.png` });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
check("palette closes on Escape", (await page.locator(".palette").count()) === 0);

/* chat entrance + composer focus + dropdown */
await page.locator(".nav-item", { hasText: "AI Chat" }).first().click();
await page.waitForTimeout(800);
const ta = page.locator(".composer textarea").first();
await ta.click();
await ta.fill("hi jan");
await page.waitForTimeout(350);
check("composer focus glow", await page.evaluate(() => {
  const c = document.querySelector(".composer");
  return c && getComputedStyle(c).boxShadow !== "none";
}));
await page.screenshot({ path: `${OUT}/composer-focus-r8-1440.png` });
await page.locator(".tool-btn", { hasText: "Tools" }).first().click();
await page.waitForTimeout(400);
check("composer dropdown opens", await page.locator(".dropdown").first().isVisible().catch(() => false));
await page.keyboard.press("Escape");
await page.mouse.click(700, 200);

/* send message (basic/AI either mode) — message animates in, reply area appears */
await ta.fill("hi jan");
await page.locator(".send-btn").first().click();
await page.waitForTimeout(2500);
check("user message rendered", (await page.locator(".msg.user").count()) >= 1);
check("no h-overflow chat", await noOverflow(page));
await page.screenshot({ path: `${OUT}/chat-r8-1440.png` });
check("no page errors desktop flow", errs.length === 0, errs.join(";"));
await ctx.close();

/* auth motion + scroll intact */
for (const route of ["/signup", "/login"]) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 600 } });
  const e2 = []; p.on("pageerror", (e) => e2.push(String(e)));
  await p.goto(BASE + route, { waitUntil: "networkidle" }).catch(() => {});
  await p.waitForTimeout(1100);
  const r = await p.evaluate(async () => {
    const form = document.querySelector(".auth-form");
    form.scrollTop = form.scrollHeight;
    await new Promise((res) => setTimeout(res, 200));
    const card = document.querySelector(".auth-card").getBoundingClientRect();
    return { bottom: card.bottom <= innerHeight + 2, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  check(`${route} scroll bottom reachable`, r.bottom, JSON.stringify(r));
  check(`${route} no h-overflow`, r.overflow <= 1);
  check(`${route} no page errors`, e2.length === 0, e2.join(";"));
  if (route === "/login") await p.screenshot({ path: `${OUT}/login-r8-1440.png` });
  await p.close();
}

/* responsive widths */
for (const w of [1366, 1024, 768, 390, 360]) {
  const p = await browser.newPage({ viewport: { width: w, height: 760 } });
  await p.addInitScript(() => localStorage.setItem("nexora-onboarded", "1"));
  const e3 = []; p.on("pageerror", (e) => e3.push(String(e)));
  await p.goto(BASE + "/", { waitUntil: "networkidle" }).catch(() => {});
  await p.waitForTimeout(1300);
  check(`home ${w}px no h-overflow`, await noOverflow(p));
  check(`home ${w}px no page errors`, e3.length === 0, e3.join(";"));
  if (w === 390) await p.screenshot({ path: `${OUT}/home-r8-390.png` });
  await p.close();
}

/* light theme screenshot */
{
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await p.addInitScript(() => localStorage.setItem("nexora-onboarded", "1"));
  await p.goto(BASE + "/", { waitUntil: "networkidle" }).catch(() => {});
  await p.evaluate(() => { document.body.dataset.theme = "light"; });
  await p.waitForTimeout(700);
  check("light theme renders", await p.locator(".hero-title").isVisible().catch(() => false));
  await p.screenshot({ path: `${OUT}/home-light-r8-1440.png` });
  await p.close();
}

/* reduced motion */
{
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const p = await c.newPage();
  await p.addInitScript(() => localStorage.setItem("nexora-onboarded", "1"));
  const e4 = []; p.on("pageerror", (e) => e4.push(String(e)));
  await p.goto(BASE + "/", { waitUntil: "networkidle" }).catch(() => {});
  await p.waitForTimeout(900);
  check("reduced-motion: content visible immediately", await p.locator(".hero-title").isVisible().catch(() => false));
  check("reduced-motion: no cursor ring", await p.evaluate(() => {
    const r = document.querySelector(".cursor-ring");
    return !r || getComputedStyle(r).display === "none";
  }));
  check("reduced-motion: no page errors", e4.length === 0, e4.join(";"));
  await c.close();
}

await browser.close();
console.log(`\n${checks - failures}/${checks} motion checks passed`);
process.exit(failures ? 1 : 0);
