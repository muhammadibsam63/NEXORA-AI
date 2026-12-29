/**
 * Round-4 UI verification + screenshots: email verification modal/banner,
 * grouped chat history sidebar (desktop + mobile), overflow checks.
 * Usage: BASE_URL=http://localhost:3417 node scripts/verify-r4.mjs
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

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : " " + detail}`);
  ok ? pass++ : fail++;
};
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// Sign up a fresh account (unverified), seed a couple of chats via API.
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const email = `nexora.r4.${Date.now()}@gmail.com`;
await page.goto(BASE + "/signup", { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(900);
await page.fill("#auth-name", "Muhammad Ibsam");
await page.fill("#auth-email", email);
await page.fill("#auth-password", "secret6");
await page.fill("#auth-confirm", "secret6");
await page.getByRole("button", { name: /Create account/ }).click();
await page.waitForTimeout(2200);

// Verify modal auto-opens after signup with honest not-configured state.
const modalVisible = await page.locator(".verify-modal").isVisible().catch(() => false);
check("verify modal auto-opens after signup", modalVisible);
const modalText = modalVisible ? await page.locator(".verify-modal").innerText() : "";
check("modal honest about email not configured (local)", /not configured yet/i.test(modalText), modalText.slice(0, 160));
check("6 code boxes present", (await page.locator(".code-box").count()) === 6);
await page.screenshot({ path: `${OUT}/verify-modal-r4-1440.png` });

// Type a wrong code -> shake + error.
for (let i = 0; i < 6; i++) await page.locator(".code-box").nth(i).fill("0");
await page.waitForTimeout(900);
const errText = await page.locator(".verify-modal .field-error").innerText().catch(() => "");
check("wrong code shows error", /Incorrect|attempt/i.test(errText), errText);
await page.locator(".verify-close").click();
await page.waitForTimeout(500);

// Banner persists, workspace usable.
check("verify banner visible", await page.locator(".verify-banner").isVisible().catch(() => false));
check("unverified badge in sidebar", await page.locator(".verified-badge.unverified").first().isVisible().catch(() => false));

// Seed chats through the real chat API in this session.
for (const msg of ["React kya hota hai?", "Mujhe website banani hai, plan batao", "Short answer do: Node.js kya hai?"]) {
  await page.evaluate(async (m) => {
    const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: m }) });
    await res.text();
  }, msg);
}
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1600);
check("chat history grouped (TODAY)", await page.getByText("TODAY", { exact: true }).first().isVisible().catch(() => false));
check("history items with message counts", (await page.locator(".recent-item .meta").count()) >= 3);
await page.screenshot({ path: `${OUT}/history-sidebar-r4-1440.png` });

// History search filters.
await page.fill(".history-search input", "website");
await page.waitForTimeout(800);
const filtered = await page.locator(".recent-item").count();
check("history search filters to matching chat", filtered === 1, `count=${filtered}`);
await page.fill(".history-search input", "");
await page.waitForTimeout(800);

// Open a chat from history.
await page.locator(".recent-item").first().click();
await page.waitForTimeout(1400);
check("history click reopens conversation", (await page.locator(".msg-row, .user-bubble").count()) >= 1);
check("active history item highlighted", (await page.locator(".recent-item.active").count()) === 1);
check("no horizontal overflow @1440", (await overflow(page)) <= 0, `overflow=${await overflow(page)}`);
check("no page errors desktop", errors.length === 0, errors.join(" | ").slice(0, 200));

// Mobile: drawer history + banner + modal fit.
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mpage = await mctx.newPage();
const merrors = [];
mpage.on("pageerror", (e) => merrors.push(String(e)));
await mpage.goto(BASE + "/login", { waitUntil: "networkidle", timeout: 60000 });
await mpage.waitForTimeout(900);
await mpage.fill("#auth-email", email);
await mpage.fill("#auth-password", "secret6");
await mpage.getByRole("button", { name: /Sign in/ }).click();
await mpage.waitForTimeout(2000);
check("mobile verify banner visible", await mpage.locator(".verify-banner").isVisible().catch(() => false));
await mpage.locator(".menu-btn").click();
await mpage.waitForTimeout(700);
check("mobile drawer shows chat history", await mpage.locator(".history-search input").isVisible().catch(() => false));
await mpage.screenshot({ path: `${OUT}/history-drawer-r4-390.png` });
check("no horizontal overflow @390", (await overflow(mpage)) <= 0, `overflow=${await overflow(mpage)}`);
await mpage.evaluate(() => document.querySelector(".scrim")?.click());
await mpage.waitForTimeout(500);
await mpage.getByRole("button", { name: "Verify now" }).click();
await mpage.waitForTimeout(800);
check("mobile verify modal fits", await mpage.locator(".verify-modal").isVisible().catch(() => false));
await mpage.screenshot({ path: `${OUT}/verify-modal-r4-390.png` });
check("no horizontal overflow @390 modal", (await overflow(mpage)) <= 0, `overflow=${await overflow(mpage)}`);
check("no page errors mobile", merrors.length === 0, merrors.join(" | ").slice(0, 200));

await browser.close();
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
