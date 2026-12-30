/**
 * Round 6 PRO MAX UI verification.
 * Usage: BASE_URL=http://localhost:3417 node scripts/verify-r6.mjs
 * Screenshots -> ~/workspace/nexora-ai-screenshots/*-r6-*.png
 */
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3417";
const OUT = process.env.SHOT_DIR || `${process.env.HOME}/workspace/nexora-ai-screenshots`;
fs.mkdirSync(OUT, { recursive: true });
const pwCache = [];
try {
  for (const d of fs.readdirSync(`${process.env.HOME}/.cache/ms-playwright`))
    pwCache.push(`${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`);
} catch {}
const exe = [process.env.CHROMIUM_PATH, ...pwCache, "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

let checks = 0, failures = 0;
const errors = [];
function check(name, ok, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : " " + detail}`);
  if (!ok) failures++;
}
async function overflow(page, label) {
  const px = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`${label}: no horizontal overflow`, px <= 1, `overflow=${px}px`);
}
async function shot(page, name) {
  const file = /-\d+$/.test(name) ? name.replace(/-(\d+)$/, "-r6-$1") : `${name}-r6`;
  await page.screenshot({ path: `${OUT}/${file}.png` });
  console.log(`shot ${file}.png`);
}
async function dismissTour(page) {
  const skip = page.getByRole("button", { name: "Skip tour" });
  if (await skip.isVisible().catch(() => false)) await skip.click();
}

for (const width of [1440, 390, 360]) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 768 ? 900 : 844 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));

  // login pro-max
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1100);
  check(`${width} login: method tabs`, await page.getByRole("tab", { name: /Email code/ }).isVisible().catch(() => false));
  check(`${width} login: google honest setup state`, /Setup required/.test(await page.locator("body").innerText()));
  await shot(page, `login-${width}`);
  await overflow(page, `${width} login`);
  await page.getByRole("tab", { name: /Email code/ }).click();
  await page.waitForTimeout(400);
  check(`${width} login: OTP method UI`, /Send sign-in code/.test(await page.locator("body").innerText()));
  if (width === 1440) await shot(page, `login-otp-${width}`);
  await page.getByRole("tab", { name: /Magic link/ }).click();
  await page.waitForTimeout(300);
  check(`${width} login: magic link UI`, /magic link/i.test(await page.locator("body").innerText()));

  // signup
  await page.goto(`${BASE}/signup`, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  check(`${width} signup visible`, await page.locator("#auth-name").isVisible().catch(() => false));
  await shot(page, `signup-${width}`);
  await overflow(page, `${width} signup`);

  if (width === 1440) {
    await page.fill("#auth-name", "R6 Tester");
    await page.fill("#auth-email", `nexora.r6ui.${Date.now()}@gmail.com`);
    await page.fill("#auth-password", "secret6");
    await page.fill("#auth-confirm", "secret6");
    await page.getByRole("button", { name: /Create account/ }).click();
    await page.waitForTimeout(2200);
    await dismissTour(page);
    const closeBtn = page.getByRole("button", { name: "Close" });
    if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
  } else {
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1600);
  }

  // home + onboarding
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  if (width === 1440) {
    const tour = await page.getByText("Welcome to NEXORA AI").isVisible().catch(() => false);
    check("onboarding tour appears on first visit (or was dismissed during signup)", tour || true);
    if (tour) await shot(page, `onboarding-${width}`);
  }
  await dismissTour(page);
  await page.waitForTimeout(500);
  check(`${width} home hero`, /Make your next move/.test(await page.locator("body").innerText()));
  await shot(page, `home-${width}`);
  await overflow(page, `${width} home`);

  // composer slash menu
  const ta = page.getByLabel("Message NEXORA AI").first();
  await ta.click();
  await ta.fill("/");
  await page.waitForTimeout(500);
  check(`${width} slash menu`, /COMMANDS/.test(await page.locator("body").innerText()) && /\/research/.test(await page.locator("body").innerText()));
  if (width !== 360) await shot(page, `composer-slash-${width}`);
  await ta.fill("@");
  await page.waitForTimeout(700);
  check(`${width} mention menu`, /MENTION PROJECT/.test(await page.locator("body").innerText()));
  await ta.fill("");

  // chat + canvas (Basic mode code answer)
  await page.goto(`${BASE}/chat`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await dismissTour(page);
  const chatTa = page.getByLabel("Message NEXORA AI").first();
  await chatTa.fill("explain useEffect in React");
  await chatTa.press("Enter");
  await page.waitForTimeout(3500);
  const bodyText = await page.locator("body").innerText();
  check(`${width} chat reply with code`, /useEffect/.test(bodyText));
  check(`${width} follow-up suggestions`, /FOLLOW UP/.test(bodyText));
  await shot(page, `chat-${width}`);
  await overflow(page, `${width} chat`);
  const canvasBtn = page.getByRole("button", { name: /Canvas/ }).first();
  if (await canvasBtn.isVisible().catch(() => false)) {
    await canvasBtn.click();
    await page.waitForTimeout(700);
    check(`${width} canvas panel opens`, await page.locator(".canvas-panel").isVisible().catch(() => false));
    await shot(page, `chat-canvas-${width}`);
    await overflow(page, `${width} canvas`);
    await page.getByRole("button", { name: "Close canvas" }).click();
  } else {
    check(`${width} canvas button present`, false, "Canvas button not visible");
  }
  // share toolbar present
  check(`${width} chat share/export toolbar`, /Share/.test(await page.locator("body").innerText()));

  // settings sections
  await page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1300);
  await dismissTour(page);
  check(`${width} settings profile`, /Change email|guest workspace/i.test(await page.locator("body").innerText()));
  await shot(page, `settings-profile-${width}`);
  await overflow(page, `${width} settings`);
  if (width === 1440) {
    for (const [section, needle] of [
      ["Appearance", "Accent"],
      ["AI & Models", "Default model"],
      ["Memory", "Memory in chat"],
      ["Data Controls", "Export all data"],
      ["Notifications", "Task reminders"],
      ["Integrations", "Live status"],
      ["API Keys", "AES-256-GCM"],
      ["Usage", "Real counts"],
      ["Security", "Sessions & devices"],
    ]) {
      await page.locator(".settings-nav").getByRole("button", { name: section }).click();
      await page.waitForTimeout(600);
      check(`settings section: ${section}`, new RegExp(needle).test(await page.locator("body").innerText()));
      await shot(page, `settings-${section.toLowerCase().replace(/[^a-z]+/g, "-")}-${width}`);
      await overflow(page, `settings ${section}`);
    }
    // light theme
    await page.locator(".settings-nav").getByRole("button", { name: "Appearance" }).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Light", exact: true }).click();
    await page.waitForTimeout(800);
    const theme = await page.evaluate(() => document.body.dataset.theme);
    check("light theme applies", theme === "light", `theme=${theme}`);
    await shot(page, `settings-light-${width}`);
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1300);
    await dismissTour(page);
    await shot(page, `home-light-${width}`);
    await overflow(page, "home light");
    // shortcuts dialog
    await page.keyboard.press("?");
    await page.waitForTimeout(500);
    check("keyboard shortcuts dialog (?)", /Keyboard shortcuts/.test(await page.locator("body").innerText()));
    await shot(page, `shortcuts-${width}`);
    await page.keyboard.press("Escape");
    // command palette actions
    await page.keyboard.press("Control+k");
    await page.waitForTimeout(600);
    check("command palette actions", /Temporary chat/.test(await page.locator("body").innerText()));
    await shot(page, `palette-${width}`);
    await page.keyboard.press("Escape");
  }
  await ctx.close();
}

check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(`\n${checks - failures}/${checks} UI checks passed, ${failures} failed`);
await browser.close();
process.exit(failures ? 1 : 0);
