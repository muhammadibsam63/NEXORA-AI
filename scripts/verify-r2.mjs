/**
 * Round-2 UI verification + screenshots.
 * Usage: BASE_URL=http://localhost:3427 node scripts/verify-r2.mjs
 * Checks guest-first workspace, login/signup flows, chat alignment,
 * code-block copy (exact clipboard text), projects/library/browser UI,
 * responsive overflow at 1920/1440/1024/768/390/360.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3427";
const OUT = process.env.OUT_DIR || new URL("../../nexora-ai-screenshots", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });

const pwCache = [];
try { for (const d of fs.readdirSync(process.env.HOME + "/.cache/ms-playwright")) pwCache.push(`${process.env.HOME}/.cache/ms-playwright/${d}/chrome-headless-shell-linux64/chrome-headless-shell`); } catch {}
const exe = [process.env.CHROMIUM_PATH, ...pwCache, "/usr/bin/chromium"].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : " " + detail}`);
  ok ? pass++ : fail++;
};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ---------- responsive guest workspace ----------
for (const width of [1920, 1440, 1024, 768, 390, 360]) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 768 ? 900 : 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(1400);
  const hero = await page.locator(".hero-title").isVisible().catch(() => false);
  const guest = await page.getByText("Guest Mode").first().isVisible().catch(() => false);
  const authWall = await page.locator(".auth-card").isVisible().catch(() => false);
  check(`guest workspace @${width} (hero+guest, no auth wall)`, hero && guest && !authWall, `hero=${hero} guest=${guest} authWall=${authWall}`);
  check(`no horizontal overflow @${width}`, (await overflow(page)) <= 0, `overflow=${await overflow(page)}`);
  check(`no page errors @${width}`, errors.length === 0, errors.join(" | ").slice(0, 200));
  if (width === 1440 || width === 390) await page.screenshot({ path: `${OUT}/workspace-guest-r2-${width}.png` });
  await ctx.close();
}

// ---------- auth pages + flows ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  check("login two-panel + card", await page.locator(".auth-hero").isVisible() && await page.locator(".auth-card").isVisible());
  await page.screenshot({ path: `${OUT}/login-r2-1440.png` });
  // validation: empty submit shows inline errors, stays on /login
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await page.waitForTimeout(400);
  check("login validation errors", await page.locator(".field-error").first().isVisible() && page.url().endsWith("/login"));
  // password visibility toggle
  await page.fill("#auth-password", "secret6");
  await page.getByRole("button", { name: "Show password" }).click();
  check("password visibility toggle", (await page.getAttribute("#auth-password", "type")) === "text");

  await page.goto(BASE + "/signup", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/signup-r2-1440.png` });
  const email = `r2-${Date.now()}@nexora.local`;
  await page.fill("#auth-name", "Round Two");
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", "secret6");
  await page.fill("#auth-confirm", "different6");
  check("password strength meter", await page.locator(".strength").isVisible());
  await page.getByRole("button", { name: /Create account/ }).click();
  await page.waitForTimeout(400);
  check("signup confirm mismatch blocked", await page.getByText("Passwords do not match.").isVisible());
  await page.fill("#auth-confirm", "secret6");
  await page.getByRole("button", { name: /Create account/ }).click();
  await page.waitForTimeout(1800);
  check("signup -> workspace", page.url() === BASE + "/" && await page.locator(".hero-title").isVisible(), page.url());
  check("account not guest", !(await page.getByText("Guest Mode").first().isVisible().catch(() => false)));

  // refresh keeps workspace + session
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  check("refresh keeps authenticated workspace", await page.locator(".hero-title").isVisible());

  // projects + library via UI routes (create through API with same session)
  await page.evaluate(async () => {
    await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "R2 Verify Project", description: "ui check", status: "Active" }) });
    await fetch("/api/library", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "note", title: "R2 Verify Note", content: "# hello" }) });
  });
  await page.goto(BASE + "/projects", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  check("projects route shows project", await page.getByText("R2 Verify Project").first().isVisible());
  await page.goto(BASE + "/library", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  check("library route shows item", await page.getByText("R2 Verify Note").first().isVisible());

  // chat: right-aligned user bubble + premium code block + exact copy
  await page.goto(BASE + "/chat", { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const composer = page.locator(".composer textarea").first();
  await composer.fill("explain useEffect with code");
  await composer.press("Enter");
  await page.waitForSelector(".codeblock", { timeout: 30000 });
  await page.waitForTimeout(1200);
  const bubble = await page.locator(".msg.user .user-bubble").first().boundingBox();
  const chatBox = await page.locator(".chat-inner").boundingBox();
  check("user bubble right-aligned", !!bubble && !!chatBox && bubble.x + bubble.width > chatBox.x + chatBox.width * 0.72,
    JSON.stringify({ bubble, chatBox }));
  const langLabel = await page.locator(".code-lang").first().textContent();
  check("code language label (TSX)", /TSX/.test(langLabel || ""), langLabel || "");
  check("code line numbers", await page.locator(".code-ln").first().isVisible());
  check("syntax highlighting tokens", (await page.locator(".code-src .tok-kw, .code-src .tok-fn, .code-src .tok-str").count()) > 0);
  await page.locator(".code-btn.copy").first().click();
  await page.waitForTimeout(500);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check("copy button copies exact code", clip.includes("useEffect(() => {") && clip.includes("clearInterval"), clip.slice(0, 120));
  check("copied feedback", /Copied/.test(await page.locator(".code-btn.copy").first().textContent() || ""));
  await page.screenshot({ path: `${OUT}/chat-code-r2-1440.png` });

  // browser agent UI
  await page.goto(BASE + "/browser", { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  await page.getByLabel("Browser task").fill(`open ${BASE}/`);
  await page.getByRole("button", { name: /Run task/ }).click();
  await page.waitForTimeout(9000);
  const shot = await page.locator(".viewport img").first().isVisible().catch(() => false);
  check("browser agent live screenshot in UI", shot);
  await page.screenshot({ path: `${OUT}/browser-r2-1440.png` });

  // logout -> /login, wrong password, correct login
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Sign out/ }).last().click();
  await page.waitForTimeout(1200);
  check("logout -> /login", page.url().endsWith("/login") && await page.locator(".auth-card").isVisible(), page.url());
  await page.fill("#auth-email", email);
  await page.fill("#auth-password", "wrong-password");
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await page.waitForTimeout(900);
  check("wrong password error shown", await page.locator(".auth-error").isVisible());
  await page.fill("#auth-password", "secret6");
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await page.waitForTimeout(1800);
  check("login -> workspace", page.url() === BASE + "/" && await page.locator(".hero-title").isVisible(), page.url());
  check("no page errors during auth/chat/browser flows", errors.length === 0, errors.join(" | ").slice(0, 300));
  await ctx.close();
}

// ---------- mobile auth + chat ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  await page.waitForTimeout(1100);
  check("mobile login single column", await page.locator(".auth-card").isVisible() && !(await page.locator(".auth-hero").isVisible().catch(() => false)));
  check("mobile login no overflow", (await overflow(page)) <= 0);
  await page.screenshot({ path: `${OUT}/login-r2-390.png` });
  await page.goto(BASE + "/signup", { waitUntil: "networkidle" });
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${OUT}/signup-r2-390.png` });
  await page.goto(BASE + "/chat", { waitUntil: "networkidle" });
  await page.waitForTimeout(1400);
  const composer = page.locator(".composer textarea").first();
  await composer.fill("explain useEffect with code");
  await composer.press("Enter");
  await page.waitForSelector(".codeblock", { timeout: 30000 });
  await page.waitForTimeout(1000);
  check("mobile chat no overflow", (await overflow(page)) <= 0, `overflow=${await overflow(page)}`);
  await page.screenshot({ path: `${OUT}/chat-code-r2-390.png` });
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
