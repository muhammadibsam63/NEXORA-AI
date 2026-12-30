/**
 * NEXORA AI smoke/integration suite. Runs against a live server.
 * Usage: BASE_URL=http://localhost:3417 npm test
 */
import { detectBlock, searchUrl, normalizeEngine, otherEngine } from "../lib/search-utils.mjs";
import { parseFence, detectLanguage } from "../lib/code-utils.mjs";
import { detectLanguage as detectLang, parseLanguageInstruction, parseLengthInstruction, resolveLanguage } from "../lib/language.mjs";
import { checkEmailShape } from "../lib/email-check.mjs";
import { makeChallenge, checkCode, checkToken, cooldownSeconds } from "../lib/verify-core.mjs";
import { maxTokensFor, temperatureFor, needsFreshInfo, shouldContinue, searchQueryFor, relevantSources, providerPlan } from "../lib/quality.mjs";
import crypto from "node:crypto";
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:3417";
let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail = "") {
  if (ok) { pass++; results.push(`PASS  ${name}`); }
  else { fail++; results.push(`FAIL  ${name} ${detail}`); }
}
let cookie = "";
async function req(path, opts = {}) {
  const res = await fetch(`${BASE}/api/${path}`, {
    method: opts.method || (opts.body || opts.form ? "POST" : "GET"),
    headers: { ...(opts.form ? {} : { "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}) },
    body: opts.form || (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data, text };
}

// unit: round 7 answer quality (params, fresh-info, truncation)
check("coding temperature capped low", temperatureFor("coding", 0.7) === 0.35 && temperatureFor("coding", null) === 0.2);
check("technical/research temperature capped", temperatureFor("technical", 1.4) === 0.5 && temperatureFor("research", 0.7) === 0.45);
check("creative/conversation honor user temperature", temperatureFor("creative", 1.2) === 1.2 && temperatureFor("conversation", 1.4) === 1.4);
check("max tokens generous, no truncation", maxTokensFor("coding", "complex", null) === 12000 && maxTokensFor("technical", "medium", null) === 6000 && maxTokensFor("conversation", "simple", "short") === 600);
check("fresh info: latest version searches", needsFreshInfo("What is the latest version of Next.js?") === true);
check("fresh info: roman urdu price searches", needsFreshInfo("aaj dollar ka rate kya hai") === true);
check("fresh info: coding does not search", needsFreshInfo("ye code fix karo, latest React use karo") === false);
check("fresh info: conversation does not search", needsFreshInfo("tum kya kya kar sakte ho") === false);
check("search query strips filler", searchQueryFor("What is the latest version of Next.js and what are its main new features?") === "latest version Next.js new features");
check("relevant sources drops news homepages", relevantSources([{title:"Breaking News CNN",snippet:"headlines",url:"https://cnn.com"},{title:"Next.js Releases",snippet:"version 16",url:"https://nextjs.org"}], "latest version Next.js").length === 1);
check("gemini preferred when key present", providerPlan({ geminiKey: "k", openRouterKey: "k2", model: "openrouter/free", openRouterChain: ["google/gemma-4-31b-it:free", "openrouter/free"] })[0].provider === "gemini");
check("openrouter fallback after gemini", providerPlan({ geminiKey: "k", openRouterKey: "k2", model: "openrouter/free", openRouterChain: ["openrouter/free"] }).some((p) => p.provider === "openrouter"));
check("no gemini key = openrouter only", providerPlan({ openRouterKey: "k2", model: "openrouter/free", openRouterChain: ["openrouter/free"] }).every((p) => p.provider === "openrouter"));
check("explicit openrouter model honored first", providerPlan({ geminiKey: "k", openRouterKey: "k2", model: "z-ai/glm-5.3:free", openRouterChain: ["z-ai/glm-5.3:free"] })[0].model === "z-ai/glm-5.3:free");
check("vision plan gemini first", providerPlan({ geminiKey: "k", openRouterKey: "k2", model: "google/gemma-4-31b-it:free", visionChain: ["google/gemma-4-31b-it:free"] })[0].provider === "gemini");
check("gemini key rotation env1 then env2 then openrouter", (() => { const p = providerPlan({ geminiKeys: ["env1", "env2"], openRouterKey: "k", model: "openrouter/free", openRouterChain: ["openrouter/free"] }); return p[0].keySlot === "env1" && p.some((x) => x.keySlot === "env2") && p[p.length - 1].provider === "openrouter"; })());
check("truncation auto-continue max 2", shouldContinue("length", 0) && shouldContinue("length", 1) && !shouldContinue("length", 2) && !shouldContinue("stop", 0));

// unit: search URL builder + anti-bot block detection (regression: DDG 418)
check("search URL defaults to Bing", searchUrl(undefined, "Karachi weather") === "https://www.bing.com/search?q=Karachi%20weather");
check("search URL DuckDuckGo selectable", searchUrl("duckduckgo", "Karachi weather") === "https://duckduckgo.com/?q=Karachi%20weather");
check("engine fallback pair", otherEngine("bing") === "duckduckgo" && otherEngine("duckduckgo") === "bing" && normalizeEngine("junk") === "bing");
check("DDG 418 error page detected as blocked", !!detectBlock(
  "https://duckduckgo.com/static-pages/home-error/418.html?bno=84f2&is_tor=0&is_ar=0&is_netp=0",
  "DuckDuckGo - Protection. Privacy. Peace of mind.",
  "SEARCH Homepage Themes Settings DOWNLOADS iOS Browser Android Browser Unexpected error. Please try again. If error persists, please email us."));
check("captcha/unusual-traffic detected", !!detectBlock("https://www.google.com/sorry/index", "Sorry", "Our systems have detected unusual traffic from your computer network."));
check("real Bing results not flagged", detectBlock("https://www.bing.com/search?q=Karachi+weather", "Karachi weather - Search", "Karachi, Sindh weather forecast: 31°C sunny. Humidity 62%.") === null);
check("normal content page not flagged", detectBlock("https://example.com/about", "About us", "We build tools for Karachi students and teachers.") === null);

// unit: code fence language labels + auto-detection (round 2)
for (const [info, code, want] of [
  ["js", "const x = 1;", "JavaScript"], ["ts", "const x: number = 1;", "TypeScript"],
  ["python", "print(1)", "Python"], ["html", "<div>hi</div>", "HTML"],
  ["css", ".a { color: red; }", "CSS"], ["bash", "npm run dev", "Bash"],
  ["json", '{"a":1}', "JSON"],
  ["tsx:components/App.tsx", "export default function App() { return <div className=\"x\" />; }", "components/App.tsx"],
  ["", "def add(a, b):\n    return a + b", "Python"],
  ["", "const add = (a, b) => a + b;", "JavaScript"],
  ["", '{"name":"nexora"}', "JSON"],
  ["", "<html><body>hi</body></html>", "HTML"],
  ["", ".card { display: flex; gap: 8px; }", "CSS"],
  ["", "npm install && npm run build", "Bash"],
  ["", "just some plain words here", "Code"],
]) check(`code label ${info || "(auto)"} -> ${want}`, parseFence(info, code).label === want, JSON.stringify(parseFence(info, code)));
check("detectLanguage tsx", detectLanguage("export const A = () => <div className=\"x\" />;") === "tsx");


// unit: fake/disposable email defence (round 4)
check("disposable email rejected", checkEmailShape("someone@mailinator.com").ok === false);
check("example.com rejected", checkEmailShape("a@example.com").ok === false);
check("gmial typo suggestion", checkEmailShape("user@gmial.com").suggestion === "user@gmail.com", JSON.stringify(checkEmailShape("user@gmial.com")));
check("valid gmail ok", checkEmailShape("user.name@gmail.com").ok === true);
check("valid custom domain ok", checkEmailShape("hello@nexora-ai.dev").ok === true);
check("bad syntax rejected", checkEmailShape("not-an-email").ok === false);

// unit: verification challenge lifecycle (round 4)
{
  const t0 = Date.now();
  const ch = makeChallenge({ id: "v1", userId: "u1", email: "a@gmail.com", code: "482916", token: "tok-abc", nowMs: t0 });
  check("challenge stores hashes only", !JSON.stringify(ch).includes("482916") && !JSON.stringify(ch).includes("tok-abc"));
  check("wrong code rejected with attempts left", (() => { const r = checkCode(ch, "u1", "000000", t0 + 1000); return !r.ok && r.attemptsLeft === 4; })());
  check("correct code verifies", checkCode(ch, "u1", "482916", t0 + 2000).ok === true);
  check("expired code rejected", checkCode(ch, "u1", "482916", t0 + 11 * 60_000).expired === true);
  check("resend cooldown active", cooldownSeconds(ch, t0 + 10_000) === 50);
  check("resend cooldown clears", cooldownSeconds(ch, t0 + 61_000) === 0);
  const ch2 = makeChallenge({ id: "v2", userId: "u1", email: "a@gmail.com", code: "111111", token: "tok-xyz", nowMs: t0 });
  for (let i = 0; i < 5; i++) checkCode(ch2, "u1", "999999", t0 + 1000);
  check("attempt limit locks even correct code", checkCode(ch2, "u1", "111111", t0 + 2000).ok === false);
  check("verify link token ok", checkToken(ch, "tok-abc", t0 + 1000).ok === true);
  check("verify link wrong token rejected", checkToken(ch, "tok-nope", t0 + 1000).ok === false);
  check("verify link expired rejected", checkToken(ch, "tok-abc", t0 + 11 * 60_000).expired === true);
}

// unit: password-reset challenges are purpose-separated (round 5)
{
  const t0 = Date.now();
  const rv = makeChallenge({ id: "r1", userId: "u9", email: "a@gmail.com", code: "654321", token: "tok-r", nowMs: t0, purpose: "password-reset" });
  check("reset challenge carries purpose", rv.purpose === "password-reset");
  check("reset code stored hashed only", !JSON.stringify(rv).includes("654321"));
  check("reset wrong code attempts counted", checkCode(rv, "u9", "000000", t0 + 1000).attemptsLeft === 4);
  check("reset correct code ok", checkCode(rv, "u9", "654321", t0 + 2000).ok === true);
  check("reset expired code rejected", checkCode(rv, "u9", "654321", t0 + 11 * 60_000).expired === true);
  const vv = makeChallenge({ id: "r2", userId: "u9", email: "a@gmail.com", code: "123456", token: "tok-v", nowMs: t0 });
  check("verify challenge defaults purpose verify", vv.purpose === "verify");
}

// unit: language detection + explicit instructions + preference (round 3)
for (const [msg, want] of [
  ["english roman mein bat kro", "roman-urdu"],
  ["abe english roman mein bat kr", "roman-urdu"],
  ["Explain React in English.", "en"],
  ["Explain this in English", "en"],
  ["Ab Urdu script mein jawab do.", "urdu"],
  ["Urdu mein samjhao", "urdu"],
  ["Wapas Roman Urdu mein baat karo.", "roman-urdu"],
  ["Roman Urdu mein samjhao", "roman-urdu"],
]) check(`explicit language "${msg}" -> ${want}`, parseLanguageInstruction(msg) === want, String(parseLanguageInstruction(msg)));
for (const [msg, want] of [
  ["React kya hota hai?", "roman-urdu"],
  ["Tum kya kya kar sakte ho?", "roman-urdu"],
  ["Aur is ke faide kya hain?", "roman-urdu"],
  ["What is React?", "en"],
  ["مجھے React سمجھاؤ", "urdu"],
  ["मुझे React समझाओ", "hindi"],
]) check(`detect language "${msg}" -> ${want}`, detectLang(msg).language === want, JSON.stringify(detectLang(msg)));
check("length instruction short", parseLengthInstruction("Short answer do.") === "short");
check("length instruction detail", parseLengthInstruction("Ab detail mein samjhao.") === "detail");
// preference sequence: Muhammad's 10 scenarios, language resolution layer
{
  const seq = [
    ["english roman mein bat kro", "roman-urdu"], ["abe english roman mein bat kr", "roman-urdu"],
    ["React kya hota hai?", "roman-urdu"], ["Explain React in English.", "en"],
    ["Ab Urdu script mein jawab do.", "urdu"], ["Wapas Roman Urdu mein baat karo.", "roman-urdu"],
    ["Tum kya kya kar sakte ho?", "roman-urdu"], ["Short answer do.", "roman-urdu"],
    ["Ab detail mein samjhao.", "roman-urdu"], ["Aur is ke faide kya hain?", "roman-urdu"],
  ];
  let pref = ""; let ok = true; const trace = [];
  for (const [msg, want] of seq) {
    const r = resolveLanguage({ message: msg, conversationPreference: pref });
    if (r.preference) pref = r.preference;
    trace.push(`${msg}->${r.language}`);
    if (r.language !== want) ok = false;
  }
  check("language preference sequence (10 scenarios)", ok, trace.join(" | "));
  // English technical terms must not flip a Roman Urdu preference
  const r2 = resolveLanguage({ message: "What about React hooks and state management?", conversationPreference: "roman-urdu" });
  check("english tech terms keep roman urdu preference", r2.language === "roman-urdu", JSON.stringify(r2));
}

// routes: workspace-first, real auth pages, no 404s (round 2)
async function page(path) {
  const res = await fetch(`${BASE}${path}`);
  return { status: res.status, text: await res.text() };
}
let pg = await page("/");
check("root route serves workspace shell (200, NEXORA)", pg.status === 200 && /NEXORA/.test(pg.text));
pg = await page("/login");
check("/login premium sign-in route", pg.status === 200 && /Sign In/.test(pg.text));
pg = await page("/signup");
check("/signup create-account route", pg.status === 200 && /Create Account/.test(pg.text));
pg = await page("/forgot-password");
check("/forgot-password reset route", pg.status === 200 && /Reset Password/.test(pg.text));
for (const p of ["/settings", "/projects", "/library", "/browser", "/research", "/coding", "/chat", "/creative", "/documents"]) {
  pg = await page(p);
  check(`route ${p} 200`, pg.status === 200, `status=${pg.status}`);
}

const email = `nexora.test.${Date.now()}@gmail.com`;

// health + auth
let r = await req("health");
check("health endpoint", r.status === 200 && r.data.ok === true);
r = await req("conversations");
check("unauthenticated API blocked (401)", r.status === 401);
r = await req("auth/register", { body: { name: "Test Explorer", email, password: "secret6" } });
check("register creates account + session", r.status === 200 && r.data.user?.email === email, JSON.stringify(r.data));
r = await req("auth/register", { body: { name: "Dup", email, password: "secret6" } });
check("duplicate email rejected", r.status === 400);
r = await req("auth/me");
check("session returns user", r.data.user?.email === email);

// chat basic mode + classification + memory command
async function chat(message, extra = {}) {
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ message, ...extra }),
  });
  const text = await res.text();
  let meta = null, full = "", suggestions = [], sources = [];
  for (const line of text.split("\n\n")) {
    if (!line.startsWith("data:")) continue;
    try { const ev = JSON.parse(line.slice(5)); if (ev.type === "meta") meta = ev; if (ev.type === "chunk") full += ev.text; if (ev.type === "done") { suggestions = ev.suggestions || []; sources = ev.sources || []; } } catch {}
  }
  return { status: res.status, meta, full, suggestions, sources };
}
let c = await chat("calculate 45*12+7");
check("chat streams + classifies + math", c.status === 200 && !!c.meta?.intent && c.full.includes("547"), c.full.slice(0, 120));
c = await chat("remember that I prefer short answers");
check("remember command saves memory", /saved to memory/i.test(c.full), c.full.slice(0, 120));
r = await req("memories");
check("memory persisted", r.data.items?.some((m) => m.text.includes("short answers")));
const memId = r.data.items?.[0]?.id;
r = await req(`memories/${memId}`, { method: "PATCH", body: { text: "I prefer very short answers" } });
check("memory edit", r.status === 200);
r = await req("memories", { body: { text: "my password is hunter2" } });
check("secret memory refused", r.status === 400);
c = await chat("what do you remember?");
check("memory recall in chat", c.full.includes("very short answers"), c.full.slice(0, 160));
c = await chat("mujhe batao tum kya kar sakte ho");
check("roman urdu understood", c.meta?.language === "roman-urdu", JSON.stringify(c.meta));


// language preference persists across turns in one conversation (round 3)
c = await chat("english roman mein bat kro");
const langConv = c.meta?.conversationId;
check("explicit roman urdu instruction honored", c.meta?.language === "roman-urdu", JSON.stringify(c.meta));
c = await chat("What about React hooks?", { conversationId: langConv });
check("follow-up keeps roman urdu preference", c.meta?.language === "roman-urdu", JSON.stringify(c.meta));
c = await chat("Tum kya kya kar sakte ho?", { conversationId: langConv });
check("capabilities answer in roman urdu, real modules", c.meta?.language === "roman-urdu" && /Browser Agent/.test(c.full) && !/jawab dene aur topics clear/.test(c.full), c.full.slice(0, 200));
c = await chat("Explain React in English.", { conversationId: langConv });
check("explicit switch to english", c.meta?.language === "en", JSON.stringify(c.meta));
c = await chat("Ab Urdu script mein jawab do.", { conversationId: langConv });
check("explicit switch to urdu script", c.meta?.language === "urdu" && /[\u0600-\u06FF]/.test(c.full), c.full.slice(0, 160));

// conversations CRUD
r = await req("conversations");
check("conversations listed", Array.isArray(r.data.conversations) && r.data.conversations.length >= 1);
const convId = r.data.conversations[0].id;
r = await req(`conversations/${convId}`);
check("conversation has messages", r.data.conversation?.messages?.length >= 2);
r = await req(`conversations/${convId}`, { method: "PATCH", body: { title: "Renamed chat" } });
check("conversation rename", r.data.conversation?.title === "Renamed chat");

// documents
const form = new FormData();
form.append("file", new Blob(["NEXORA document intelligence test. The quarterly revenue grew by twenty percent. Customers in Karachi reported high satisfaction with the platform."], { type: "text/plain" }), "report.txt");
r = await req("documents", { form });
check("txt document parsed + summarized", r.status === 200 && r.data.document?.summary?.length > 10, JSON.stringify(r.data).slice(0, 200));
const docId = r.data.document?.id;
r = await req(`documents/${docId}/ask`, { body: { question: "How much did revenue grow?" } });
check("document Q&A extractive", /twenty percent/i.test(r.data.answer || ""), r.data.answer);
const csvForm = new FormData();
csvForm.append("file", new Blob(["city,sales\nKarachi,120\nLahore,95\n"], { type: "text/csv" }), "sales.csv");
r = await req("documents", { form: csvForm });
check("csv table parsed", r.data.document?.table?.length === 3);
const badForm = new FormData();
badForm.append("file", new Blob(["MZ"], { type: "application/octet-stream" }), "evil.exe");
r = await req("documents", { form: badForm });
check("unsupported file type rejected", r.status >= 400);

// coding sandbox
r = await req("coding/tree");
check("coding sandbox seeded", r.data.files?.some((f) => f.path === "hello.js"));
r = await req("coding/run", { body: { command: "node hello.js" } });
check("allowlisted command runs", r.data.exitCode === 0 && /Hello/.test(r.data.output), r.data.output);
r = await req("coding/run", { body: { command: "npm test" } });
check("sandbox tests run", /test passed/.test(r.data.output), r.data.output);
r = await req("coding/run", { body: { command: "rm -rf /" } });
check("dangerous command blocked", r.data.exitCode === 126);
r = await req("coding/file?path=" + encodeURIComponent("../../etc/passwd"));
check("path traversal blocked", r.status >= 400);
r = await req("coding/file", { body: { path: "src/new.js", content: "console.log(1);\n" } });
check("create file in sandbox", r.status === 200);
r = await req("coding/diff", { body: { path: "src/new.js", content: "console.log(2);\n" } });
check("diff preview", r.data.diff?.some((d) => d.type === "add"));

// projects / library / settings
r = await req("projects", { body: { name: "Test Project", description: "smoke", status: "Active", color: "#20D6A0" } });
check("project create", r.status === 200 && !!r.data.item?.id);
r = await req("library", { body: { kind: "note", title: "Smoke note", content: "# Hello" } });
check("library create", r.status === 200);
r = await req("settings", { method: "PATCH", body: { density: "compact" } });
check("settings persist", r.data.settings?.density === "compact");
check("default search engine is Bing", r.data.settings?.searchEngine === "bing", JSON.stringify(r.data.settings?.searchEngine));
r = await req("search?q=Test%20Project");
check("global search finds project", r.data.results?.some((x) => x.kind === "project"));
r = await req("integrations");
check("integration checklist", r.data.integrations?.length >= 5 && "aiConfigured" in r.data);

// research (real network; honest failure acceptable but reported)
try {
  r = await req("research", { body: { query: "what is the capital of Pakistan", depth: "quick" } });
  check("research returns real sources", r.status === 200 && r.data.report?.sources?.length > 0 && r.data.report.sources.every((s) => /^https?:\/\//.test(s.url)), JSON.stringify(r.data).slice(0, 200));
} catch (e) { check("research returns real sources", false, e.message); }

// browser agent (real chromium, safe site)
try {
  // External egress from this VM is proxy-restricted for browsers, so the
  // deterministic target is the app itself (a real HTTP navigation).
  // On Windows/Vercel the same code navigates the public web directly.
  r = await req("browser/task", { body: { task: `open ${BASE}/` } });
  check("browser navigates (real Chromium)", r.status === 200 && (r.data.state?.url || "").includes("localhost"), JSON.stringify(r.data.state?.url) + " " + (r.data.state?.error || ""));
  check("browser screenshot captured", typeof r.data.state?.screenshot === "string" && r.data.state.screenshot.startsWith("data:image"));
  check("browser observation extracted", /NEXORA/i.test(r.data.result || ""), (r.data.result || "").slice(0, 160));
  r = await req("browser/action", { body: { action: "extract" } });
  check("browser extract action", /Title:/.test(r.data.result || ""));
  r = await req("browser/action", { body: { action: "stop" } });
  check("browser stop", r.status === 200);
} catch (e) { check("browser agent", false, e.message); }

// creative + tasks + activity
r = await req("creative", { body: { tool: "brainstorm", prompt: "AI study app for Karachi students" } });
check("creative generation saved", r.status === 200 && r.data.result?.length > 50);
r = await req("creative", { body: { tool: "image", prompt: "a cat" } });
check("image generation honest setup state", r.status === 501);
r = await req("tasks");
check("tasks persisted", r.data.tasks?.length >= 2);
r = await req("activity");
check("activity logged", r.data.activity?.length >= 3);

// permission isolation: second user cannot see first user's data
const cookie1 = cookie; cookie = "";
r = await req("auth/guest", { body: {} });
check("guest workspace", r.status === 200 && r.data.user?.guest === true);
r = await req(`conversations/${convId}`);
check("cross-user access blocked (404)", r.status === 404);
r = await req("projects");
check("guest cannot see account projects", Array.isArray(r.data.items) && r.data.items.length === 0);
r = await req("memories");
check("guest cannot see account memory", Array.isArray(r.data.items) && r.data.items.length === 0);
cookie = "";
r = await req("auth/login", { body: { email, password: "wrong-password" } });
check("wrong password rejected", r.status === 400);
r = await req("auth/register", { body: { name: "Bad", email: "not-an-email", password: "secret6" } });
check("invalid email rejected", r.status === 400);
r = await req("auth/register", { body: { name: "Short", email: `nexora.short.${Date.now()}@gmail.com`, password: "123" } });
check("short password rejected", r.status === 400);
// remember-me off → browser-session cookie (no Max-Age); on → 30 days
{
  const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "secret6", remember: false }) });
  const sc = res.headers.get("set-cookie") || "";
  check("remember-me off = session cookie", res.status === 200 && !/Max-Age/i.test(sc), sc.slice(0, 80));
  const res2 = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "secret6", remember: true }) });
  const sc2 = res2.headers.get("set-cookie") || "";
  check("remember-me on = 30-day cookie", res2.status === 200 && /Max-Age=2592000/.test(sc2), sc2.slice(0, 80));
}
cookie = cookie1;
r = await req("auth/logout", { body: {} });
check("logout", r.status === 200);

// email verification + chat history (round 4)
r = await req("health");
check("health reports dbMode + emailConfigured", typeof r.data.dbMode === "string" && "emailConfigured" in r.data, JSON.stringify(r.data));
{
  const savedCookie = cookie; cookie = "";
  const vEmail = `nexora.verify.${Date.now()}@gmail.com`;
  r = await req("auth/register", { body: { name: "Verify Tester", email: vEmail, password: "secret6" } });
  check("signup starts unverified + honest email state", r.status === 200 && r.data.user?.emailVerified === false && "emailConfigured" in (r.data.verification || {}), JSON.stringify(r.data));
  r = await req("auth/verify-status");
  check("verify status endpoint", r.status === 200 && r.data.verified === false && r.data.hasActiveCode === true, JSON.stringify(r.data));
  r = await req("auth/verify-code", { body: { code: "000000" } });
  check("wrong verification code rejected", r.status === 400 && /Incorrect|attempt/i.test(r.data.error || ""), JSON.stringify(r.data));
  r = await req("auth/resend-verification", { body: {} });
  check("resend cooldown enforced (429)", r.status === 429 && r.data.cooldownSeconds > 0, JSON.stringify(r.data));
  r = await req("auth/verify-token", { body: { token: "bogus-token" } });
  check("bogus verify link rejected", r.status === 400);
  // chat history for this account: create, search, rename already covered; search + isolation here
  c = await chat("History search needle xyzzy");
  const histConv = c.meta?.conversationId;
  r = await req("conversations?q=xyzzy");
  check("chat history search finds conversation", r.data.conversations?.some((x) => x.id === histConv), JSON.stringify(r.data).slice(0, 160));
  r = await req("conversations?q=definitely-not-present-qqq");
  check("chat history search empty state", Array.isArray(r.data.conversations) && r.data.conversations.length === 0);
  r = await req("conversations");
  const listed = r.data.conversations?.find((x) => x.id === histConv);
  check("history list has count + preview + time", !!listed && listed.messageCount >= 2 && typeof listed.preview === "string" && !!listed.updatedAt);
  const vCookie = cookie; cookie = "";
  r = await req("auth/guest", { body: {} });
  r = await req(`conversations/${histConv}`);
  check("guest cannot open account chat history", r.status === 404);
  r = await req("conversations");
  check("guest history isolated (empty)", Array.isArray(r.data.conversations) && r.data.conversations.length === 0);
  cookie = vCookie;
  r = await req(`conversations/${histConv}`, { method: "DELETE" });
  check("chat history delete", r.status === 200);
  r = await req(`conversations/${histConv}`);
  check("deleted chat gone", r.status === 404);
  cookie = "";
  r = await req("auth/register", { body: { name: "Fake", email: "x@mailinator.com", password: "secret6" } });
  check("disposable signup rejected via API", r.status === 400 && /Disposable/i.test(r.data.error || ""), JSON.stringify(r.data));
  r = await req("auth/register", { body: { name: "Typo", email: "x@gmial.com", password: "secret6" } });
  check("typo signup rejected with suggestion", r.status === 400 && /gmail\.com/.test(r.data.error || ""), JSON.stringify(r.data));
  cookie = savedCookie;
}


// forgot / reset / change password (round 5)
{
  const savedCookie = cookie; cookie = "";
  const pEmail = `nexora.reset.${Date.now()}@gmail.com`;
  r = await req("auth/register", { body: { name: "Reset Tester", email: pEmail, password: "oldpass6" } });
  check("reset-flow account created", r.status === 200, JSON.stringify(r.data));
  const sessionA = cookie;
  // second session for the same account
  cookie = "";
  r = await req("auth/login", { body: { email: pEmail, password: "oldpass6" } });
  const sessionB = cookie;
  check("second session login", r.status === 200 && !!sessionB && sessionB !== sessionA);
  // enumeration safety: existing vs nonexistent email -> identical response
  cookie = "";
  const f1 = await req("auth/forgot-password", { body: { email: pEmail } });
  const f2 = await req("auth/forgot-password", { body: { email: `nexora.nobody.${Date.now()}@gmail.com` } });
  check("forgot-password enumeration-safe", f1.status === 200 && f2.status === 200 &&
    f1.data.message === f2.data.message && f1.data.sent === f2.data.sent && f1.data.ok === f2.data.ok,
    JSON.stringify([f1.data, f2.data]));
  check("forgot-password honest email state", "emailConfigured" in f1.data);
  // wrong code + short password rejected without consuming correctly
  r = await req("auth/reset-password", { body: { email: pEmail, code: "000000", newPassword: "newpass6" } });
  check("reset wrong code rejected", r.status === 400 && /Incorrect|attempt/i.test(r.data.error || ""), JSON.stringify(r.data));
  r = await req("auth/reset-password", { body: { email: `nexora.nobody.${Date.now()}@gmail.com`, code: "123456", newPassword: "newpass6" } });
  check("reset unknown email same generic error", r.status === 400 && /Incorrect code/.test(r.data.error || ""), JSON.stringify(r.data));
  // recover the real code from the local test store hash (test-only brute force)
  const dbFile = process.env.TEST_DB_FILE || ".data/db.json";
  let realCode = null;
  try {
    const db = JSON.parse(fs.readFileSync(dbFile, "utf8"));
    const user = db.users.find((u) => u.email === pEmail);
    const ch = db.verifications.filter((v) => v.userId === user.id && v.purpose === "password-reset" && !v.consumedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    check("reset challenge persisted hashed, purpose-tagged", !!ch && /^[0-9a-f]{64}$/.test(ch.codeHash));
    check("email logs never contain the reset code field", db.emailLogs.every((l) => !/\b\d{6}\b/.test(l.detail || "")));
    for (let i = 0; i < 1_000_000 && !realCode; i++) {
      const cand = String(i).padStart(6, "0");
      if (crypto.createHash("sha256").update(`${user.id}:${cand}`).digest("hex") === ch.codeHash) realCode = cand;
    }
  } catch (e) { check("reset challenge readable from test store", false, e.message); }
  check("reset code recoverable in test store", !!realCode);
  if (realCode) {
    r = await req("auth/reset-password", { body: { email: pEmail, code: realCode, newPassword: "123" } });
    check("reset short password rejected, code not consumed", r.status === 400);
    r = await req("auth/reset-password", { body: { email: pEmail, code: realCode, newPassword: "newpass6" } });
    check("password reset with correct code", r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
    r = await req("auth/reset-password", { body: { email: pEmail, code: realCode, newPassword: "another6" } });
    check("reset code single-use", r.status === 400);
    cookie = sessionA; r = await req("auth/me");
    check("reset invalidates session A", r.data.user === null);
    cookie = sessionB; r = await req("auth/me");
    check("reset invalidates session B", r.data.user === null);
    cookie = "";
    r = await req("auth/login", { body: { email: pEmail, password: "oldpass6" } });
    check("old password no longer works", r.status === 400);
    r = await req("auth/login", { body: { email: pEmail, password: "newpass6" } });
    check("new password logs in + email now verified", r.status === 200 && r.data.user?.emailVerified === true, JSON.stringify(r.data));
    // change password (settings)
    const sessionC = cookie; cookie = "";
    r = await req("auth/login", { body: { email: pEmail, password: "newpass6" } });
    const sessionD = cookie;
    cookie = sessionC;
    r = await req("auth/change-password", { body: { currentPassword: "wrong-one", newPassword: "finalpass6" } });
    check("change-password wrong current rejected", r.status === 400 && /Current password is incorrect/.test(r.data.error || ""), JSON.stringify(r.data));
    r = await req("auth/change-password", { body: { currentPassword: "newpass6", newPassword: "newpass6" } });
    check("change-password same password rejected", r.status === 400);
    r = await req("auth/change-password", { body: { currentPassword: "newpass6", newPassword: "finalpass6" } });
    check("change-password succeeds", r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
    r = await req("auth/me");
    check("change-password keeps current session", r.data.user?.email === pEmail);
    cookie = sessionD; r = await req("auth/me");
    check("change-password invalidates other sessions", r.data.user === null);
    cookie = "";
    r = await req("auth/login", { body: { email: pEmail, password: "finalpass6" } });
    check("login with changed password", r.status === 200);
    r = await req("auth/change-password", { body: { currentPassword: "finalpass6", newPassword: "x".repeat(7) } });
    check("change-password works for account session", r.status === 200);
  }
  cookie = savedCookie;
}


// ================= Round 6 PRO MAX =================
{
  const dbFile = process.env.TEST_DB_FILE || ".data/db.json";
  const readDb = () => JSON.parse(fs.readFileSync(dbFile, "utf8"));
  const bruteCode = (email, purpose) => {
    const db = readDb();
    const user = db.users.find((u) => u.email === email);
    if (!user) return null;
    const ch = db.verifications.filter((v) => v.userId === user.id && v.purpose === purpose && !v.consumedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!ch) return null;
    for (let i = 0; i < 1_000_000; i++) {
      const cand = String(i).padStart(6, "0");
      if (crypto.createHash("sha256").update(`${user.id}:${cand}`).digest("hex") === ch.codeHash) return cand;
    }
    return null;
  };
  const savedCookie = cookie; cookie = "";
  const r6Email = `nexora.r6.${Date.now()}@gmail.com`;
  r = await req("auth/register", { body: { name: "Round Six", email: r6Email, password: "secret6" } });
  check("r6 account created", r.status === 200, JSON.stringify(r.data));
  const r6Cookie = cookie;

  // --- chat organization: pin/archive/folder/tags/bulk ---
  c = await chat("Organization needle alpha");
  const orgConv = c.meta?.conversationId;
  c = await chat("Organization needle beta");
  const orgConv2 = c.meta?.conversationId;
  r = await req(`conversations/${orgConv}`, { method: "PATCH", body: { pinned: true, folder: "Work", tags: ["alpha", "important"] } });
  check("pin + folder + tags saved", r.data.conversation?.pinned === true && r.data.conversation?.folder === "Work" && r.data.conversation?.tags?.includes("important"), JSON.stringify(r.data.conversation));
  check("share hash never exposed", !JSON.stringify(r.data).includes("shareTokenHash"));
  r = await req("conversations?folder=Work");
  check("folder filter + folders list", r.data.conversations?.some((x) => x.id === orgConv) && r.data.folders?.includes("Work"));
  r = await req("conversations?q=important");
  check("tag search finds chat", r.data.conversations?.some((x) => x.id === orgConv));
  r = await req(`conversations/${orgConv2}`, { method: "PATCH", body: { archived: true } });
  check("archive chat", r.data.conversation?.archived === true);
  r = await req("conversations");
  check("archived hidden from main list", !r.data.conversations?.some((x) => x.id === orgConv2) && r.data.archivedCount >= 1);
  r = await req("conversations?archived=1");
  check("archived list shows archived", r.data.conversations?.some((x) => x.id === orgConv2));
  r = await req("conversations/bulk", { body: { ids: [orgConv2], action: "unarchive" } });
  check("bulk unarchive", r.status === 200 && r.data.affected === 1);
  r = await req("conversations/bulk", { body: { ids: [orgConv, orgConv2], action: "folder", folder: "Bulk" } });
  check("bulk move to folder", r.data.affected === 2);
  r = await req("conversations?folder=Bulk");
  check("bulk folder applied", r.data.conversations?.length >= 2);
  r = await req("conversations/bulk", { body: { ids: ["nonexistent"], action: "delete" } });
  check("bulk ignores foreign/missing ids", r.status === 200 && r.data.affected === 0);

  // --- feedback toggle persisted ---
  r = await req(`conversations/${orgConv}`);
  const asstId = r.data.conversation.messages.find((m) => m.role === "assistant")?.id;
  const userMsgId = r.data.conversation.messages.find((m) => m.role === "user")?.id;
  r = await req(`conversations/${orgConv}/feedback`, { body: { messageId: asstId, value: "up" } });
  check("feedback up saved", r.data.feedback === "up");
  r = await req(`conversations/${orgConv}`);
  check("feedback persisted on message", r.data.conversation.messages.find((m) => m.id === asstId)?.feedback === "up");
  r = await req(`conversations/${orgConv}/feedback`, { body: { messageId: asstId, value: null } });
  check("feedback toggle off", r.data.feedback === null);

  // --- edit & resend truncates; regenerate does not duplicate user ---
  c = await chat("calculate 2+2", { conversationId: orgConv });
  r = await req(`conversations/${orgConv}`);
  const beforeEdit = r.data.conversation.messages.length;
  c = await chat("calculate 3+3", { conversationId: orgConv, editMessageId: userMsgId });
  check("edit & resend answers edited message", c.full.includes("6"), c.full.slice(0, 80));
  r = await req(`conversations/${orgConv}`);
  check("edit truncates everything after edited message", r.data.conversation.messages.length === 2 && r.data.conversation.messages[0].content === "calculate 3+3",
    `before=${beforeEdit} after=${r.data.conversation.messages.length}`);
  c = await chat("calculate 3+3", { conversationId: orgConv, regenerate: true });
  r = await req(`conversations/${orgConv}`);
  check("regenerate replaces reply, no duplicate user", r.data.conversation.messages.length === 2 &&
    r.data.conversation.messages.filter((m) => m.role === "user").length === 1);

  // --- share link public read-only + revoke ---
  r = await req(`conversations/${orgConv}/share`, { body: {} });
  check("share link created with token", r.status === 200 && !!r.data.token && r.data.path.startsWith("/share?token="));
  const shareToken = r.data.token;
  const ownerCookie = cookie; cookie = "";
  r = await req(`share/${shareToken}`);
  check("public share read without auth", r.status === 200 && r.data.conversation?.messages?.length === 2 && !JSON.stringify(r.data).includes(r6Email));
  r = await req(`share/${"x".repeat(32)}`);
  check("bogus share token 404", r.status === 404);
  cookie = ownerCookie;
  r = await req(`conversations/${orgConv}/share`, { method: "DELETE" });
  check("share revoked", r.data.shared === false);
  cookie = "";
  r = await req(`share/${shareToken}`);
  check("revoked share link dead", r.status === 404);
  cookie = ownerCookie;

  // --- temporary chat + history off not persisted ---
  r = await req("conversations");
  const countBefore = r.data.conversations.length;
  c = await chat("calculate 9*9", { temporary: true, history: [] });
  check("temporary chat answers, no conversation id", c.full.includes("81") && c.meta?.temporary === true && !c.meta?.conversationId, JSON.stringify(c.meta));
  r = await req("conversations");
  check("temporary chat not persisted", r.data.conversations.length === countBefore);
  r = await req("settings", { method: "PATCH", body: { historyEnabled: false } });
  check("history toggle saved", r.data.settings?.historyEnabled === false);
  c = await chat("calculate 8*8");
  r = await req("conversations");
  check("history off = not persisted", r.data.conversations.length === countBefore);
  await req("settings", { method: "PATCH", body: { historyEnabled: true } });

  // --- model picker / creativity / length / deep think / vision honest ---
  c = await chat("calculate 5*5", { model: "z-ai/glm-5.3:free", temperature: 1.4, responseLength: "short" });
  check("model picker honored, technical temperature capped (round 7)", c.meta?.model === "z-ai/glm-5.3:free" && c.meta?.temperature === 0.5 && c.meta?.responseLength === "short", JSON.stringify(c.meta));
  c = await chat("calculate 5*5", { model: "fake/model-xyz" });
  check("unknown model falls back to routing", c.meta?.model !== "fake/model-xyz", JSON.stringify(c.meta));
  c = await chat("Explain recursion", { deepThink: true });
  check("deep think uses reasoning model", c.meta?.deepThink === true && c.meta?.model === "z-ai/glm-5.3:free", JSON.stringify(c.meta));
  check("follow-up suggestions returned", Array.isArray(c.suggestions) && c.suggestions.length >= 2, JSON.stringify(c.suggestions));
  const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
  c = await chat("What is in this image?", { images: [{ name: "dot.png", dataUrl: tinyPng }] });
  check("vision routes to vision model, honest without key", c.meta?.vision === true && c.meta?.model === "google/gemma-4-31b-it:free" &&
    (/not pretend|needs a configured|vision/i.test(c.full) || c.meta?.mode === "ai"), c.full.slice(0, 140));
  c = await chat("What is the capital of Pakistan?", { webSearch: true });
  check("web search toggle grounds answer", c.meta?.webSearch === true && (/Sources/.test(c.full) || /no usable results/.test(c.full)), c.full.slice(0, 160));

  // --- mentions ---
  r = await req("projects", { body: { name: "Mention Project", description: "Karachi study app", status: "Active" } });
  const mentionProjectId = r.data.item?.id;
  c = await chat("calculate 1+1", { mentions: { projectIds: [mentionProjectId] } });
  check("@mention project context injected", /Mention Project/.test(c.full) || c.meta?.mode === "ai", c.full.slice(0, 160));

  // --- memory off honored ---
  await req("memories", { body: { text: "r6 preference needle" } });
  await req("settings", { method: "PATCH", body: { memoryEnabled: false } });
  c = await chat("remember that I like mangoes r6");
  check("remember blocked when memory off", /Memory is turned off/.test(c.full), c.full.slice(0, 120));
  c = await chat("what do you remember?");
  check("memory recall empty when off", !c.full.includes("r6 preference needle"), c.full.slice(0, 160));
  await req("settings", { method: "PATCH", body: { memoryEnabled: true } });
  c = await chat("what do you remember?");
  check("memory recall back when on", c.full.includes("r6 preference needle"), c.full.slice(0, 160));

  // --- prompt library / bookmarks / library folders / tasks ---
  r = await req("prompts", { body: { title: "My R6 prompt", prompt: "Explain {topic} simply", category: "Custom" } });
  check("prompt template saved", r.status === 200 && !!r.data.item?.id);
  const promptId = r.data.item?.id;
  r = await req("prompts");
  check("prompt library lists own", r.data.items?.some((x) => x.id === promptId));
  r = await req(`prompts/${promptId}`, { method: "PATCH", body: { title: "My R6 prompt v2" } });
  check("prompt edit", r.data.item?.title === "My R6 prompt v2");
  r = await req("bookmarks", { body: { title: "Example", url: "https://example.com/r6", snippet: "snip" } });
  check("bookmark saved", r.status === 200 && !!r.data.item?.id);
  const bookmarkId = r.data.item?.id;
  r = await req("bookmarks", { body: { title: "Dup", url: "https://example.com/r6" } });
  check("bookmark duplicate detected", r.data.duplicate === true);
  r = await req("bookmarks", { body: { title: "Bad", url: "not-a-url" } });
  check("bookmark invalid URL rejected", r.status === 400);
  r = await req("library", { body: { kind: "note", title: "R6 note", content: "# hi", folder: "Research" } });
  const libId = r.data.item?.id;
  r = await req("library");
  check("library folder listed", r.data.folders?.includes("Research"));
  r = await req(`library/${libId}`, { method: "PATCH", body: { title: "R6 note renamed", folder: "Personal" } });
  check("library rename + move folder", r.data.item?.title === "R6 note renamed" && r.data.item?.folder === "Personal");
  const dueAt = new Date(Date.now() + 3600_000).toISOString();
  r = await req("tasks", { body: { title: "R6 due task", dueAt, priority: "high", reminderAt: dueAt } });
  check("todo task with due date created", r.status === 200 && r.data.task?.dueAt === dueAt && r.data.task?.priority === "high");
  const todoId = r.data.task?.id;
  r = await req(`tasks/${todoId}`, { method: "PATCH", body: { status: "completed" } });
  check("todo complete", r.data.task?.status === "completed");
  r = await req(`tasks/${todoId}`, { method: "DELETE" });
  check("todo delete", r.status === 200);
  r = await req(`bookmarks/${bookmarkId}`, { method: "DELETE" });
  check("bookmark delete", r.status === 200);
  r = await req(`prompts/${promptId}`, { method: "DELETE" });
  check("prompt delete", r.status === 200);

  // --- settings appearance + profile + usage ---
  r = await req("settings", { method: "PATCH", body: { theme: "light", accent: "violet", fontSize: "large" } });
  check("theme/accent/font persist", r.data.settings?.theme === "light" && r.data.settings?.accent === "violet" && r.data.settings?.fontSize === "large");
  r = await req("settings", { method: "PATCH", body: { theme: "neon", accent: "plaid" } });
  check("invalid appearance normalized", r.data.settings?.theme === "dark" && r.data.settings?.accent === "emerald");
  r = await req("account/profile", { method: "PATCH", body: { bio: "Builder from Karachi", avatar: tinyPng } });
  check("bio + avatar saved", r.data.user?.bio === "Builder from Karachi" && r.data.user?.avatar === tinyPng);
  r = await req("account/profile", { method: "PATCH", body: { avatar: "data:image/png;base64," + "A".repeat(300000) } });
  check("oversize avatar rejected", r.status === 400);
  r = await req("account/profile", { method: "PATCH", body: { avatar: "https://evil.example/x.png" } });
  check("non-data avatar rejected", r.status === 400);
  r = await req("account/usage");
  check("usage stats are real counts", r.data.usage?.conversations >= 2 && r.data.usage?.messages >= 4 && "feedbackUp" in r.data.usage, JSON.stringify(r.data.usage));

  // --- user API key encrypted + masked ---
  const fakeKey = "r6-fake-test-key-0123456789";
  r = await req("settings/api-key", { body: { key: fakeKey } });
  check("user api key saved masked", r.status === 200 && r.data.settings?.hasApiKey === true && !JSON.stringify(r.data).includes(fakeKey));
  r = await req("settings");
  check("settings never return key", !JSON.stringify(r.data).includes(fakeKey) && r.data.settings?.apiKeyMasked?.includes("••••"));
  check("key encrypted at rest in store", !fs.readFileSync(dbFile, "utf8").includes(fakeKey));
  r = await req("settings/api-key", { method: "DELETE" });
  check("user api key removed", r.data.settings?.hasApiKey === false);

  // --- creative image prompt enhancer ---
  r = await req("creative", { body: { tool: "image-prompt", prompt: "a futuristic Karachi skyline at dusk" } });
  check("image prompt enhancer works", r.status === 200 && /prompt/i.test(r.data.result) && r.data.result.length > 80, (r.data.result || "").slice(0, 120));

  // --- export / import round-trip ---
  r = await req("account/export");
  check("export contains chats, no secrets", r.data.conversations?.length >= 2 && !JSON.stringify(r.data).includes("passHash") && !JSON.stringify(r.data).includes("shareTokenHash"));
  const exported = r.data;
  cookie = "";
  r = await req("auth/guest", { body: {} });
  r = await req("account/import", { body: exported });
  check("import round-trip into another workspace", r.status === 200 && r.data.imported >= 2 && r.data.messages >= 4, JSON.stringify(r.data));
  r = await req("conversations");
  check("imported chats listed for importer", r.data.conversations?.length >= 2);
  r = await req("account/import", { body: { nope: true } });
  check("import rejects bad format", r.status === 400);
  cookie = r6Cookie;

  // --- sessions list + revoke single + revoke others ---
  cookie = "";
  r = await req("auth/login", { body: { email: r6Email, password: "secret6" } });
  const session2 = cookie;
  cookie = r6Cookie;
  r = await req("sessions");
  check("sessions list with current flag + device label", r.data.sessions?.length >= 2 && r.data.sessions.some((x) => x.current) && r.data.sessions.every((x) => !("tokenHash" in x)), JSON.stringify(r.data.sessions).slice(0, 200));
  const otherSession = r.data.sessions.find((x) => !x.current);
  r = await req(`sessions/${otherSession.id}`, { method: "DELETE" });
  check("revoke single session", r.status === 200 && r.data.wasCurrent === false);
  cookie = session2;
  r = await req("auth/me");
  check("revoked session is dead", r.data.user === null);
  cookie = r6Cookie;
  r = await req("auth/me");
  check("current session survives revoke", r.data.user?.email === r6Email);
  r = await req("account/login-activity");
  check("login activity recorded", r.data.events?.some((e) => e.kind === "success"), JSON.stringify(r.data.events).slice(0, 160));

  // --- email OTP login (enumeration-safe, single-use) ---
  cookie = "";
  const o1 = await req("auth/otp/request", { body: { email: r6Email } });
  const o2 = await req("auth/otp/request", { body: { email: `nexora.nobody.${Date.now()}@gmail.com` } });
  check("otp request enumeration-safe", o1.data.message === o2.data.message && o1.data.sent === o2.data.sent);
  const otpCode = bruteCode(r6Email, "login-otp");
  check("otp challenge stored hashed", !!otpCode);
  r = await req("auth/otp/login", { body: { email: r6Email, code: "000000" === otpCode ? "111111" : "000000" } });
  check("otp wrong code rejected", r.status === 400);
  r = await req("auth/otp/login", { body: { email: r6Email, code: otpCode } });
  check("otp login works", r.status === 200 && r.data.user?.email === r6Email, JSON.stringify(r.data));
  const otpCookie = cookie; cookie = "";
  r = await req("auth/otp/login", { body: { email: r6Email, code: otpCode } });
  check("otp code single-use", r.status === 400);

  // --- magic link (enumeration-safe; token single-use enforced by challenge core) ---
  const m1 = await req("auth/magic/request", { body: { email: r6Email } });
  const m2 = await req("auth/magic/request", { body: { email: `nexora.nobody.${Date.now()}@gmail.com` } });
  check("magic request enumeration-safe", m1.data.message === m2.data.message && m1.data.sent === m2.data.sent);
  r = await req("auth/magic/login", { body: { token: "bogus-magic-token-value" } });
  check("magic bogus token rejected", r.status === 400);
  check("magic challenge purpose-separated in store", readDb().verifications.some((v) => v.purpose === "magic-link" && /^[0-9a-f]{64}$/.test(v.tokenHash)));
  cookie = otpCookie;

  // --- email change with verification ---
  const newEmail = `nexora.r6new.${Date.now()}@gmail.com`;
  r = await req("account/email-change", { body: { newEmail, password: "wrong-password" } });
  check("email change needs password", r.status === 400);
  r = await req("account/email-change", { body: { newEmail, password: "secret6" } });
  check("email change code issued (honest email state)", r.status === 200 && "emailConfigured" in r.data, JSON.stringify(r.data));
  const changeCode = bruteCode(r6Email, "email-change");
  check("email-change challenge hashed", !!changeCode);
  r = await req("account/email-change/verify", { body: { code: changeCode } });
  check("email changed + verified", r.status === 200 && r.data.user?.email === newEmail && r.data.user?.emailVerified === true, JSON.stringify(r.data));
  cookie = "";
  r = await req("auth/login", { body: { email: r6Email, password: "secret6" } });
  check("old email no longer logs in", r.status === 400);
  r = await req("auth/login", { body: { email: newEmail, password: "secret6" } });
  check("new email logs in", r.status === 200);
  cookie = r6Cookie;

  // --- lockout after repeated failures ---
  cookie = "";
  const lockEmail = `nexora.lock.${Date.now()}@gmail.com`;
  r = await req("auth/register", { body: { name: "Lock Tester", email: lockEmail, password: "secret6" } });
  cookie = "";
  let lockStatus = 0; let lockedSeconds = 0;
  for (let i = 0; i < 5; i++) {
    r = await req("auth/login", { body: { email: lockEmail, password: "wrong-password" } });
    lockStatus = r.status; lockedSeconds = r.data.lockedSeconds || 0;
  }
  check("lockout after 5 failed logins (423 + countdown)", lockStatus === 423 && lockedSeconds > 0, `status=${lockStatus} secs=${lockedSeconds}`);
  r = await req("auth/login", { body: { email: lockEmail, password: "secret6" } });
  check("correct password blocked while locked", r.status === 423 && r.data.lockedSeconds > 0);
  r = await req("auth/otp/request", { body: { email: lockEmail } });
  check("otp route still available while locked", r.status === 200);

  // --- account delete wipes data ---
  cookie = "";
  const delEmail = `nexora.del.${Date.now()}@gmail.com`;
  r = await req("auth/register", { body: { name: "Delete Tester", email: delEmail, password: "secret6" } });
  c = await chat("calculate 7*7");
  r = await req("account/delete", { body: { password: "wrong-password" } });
  check("account delete needs password", r.status === 400);
  r = await req("account/delete", { body: { password: "secret6" } });
  check("account deleted", r.status === 200 && r.data.ok === true);
  r = await req("auth/me");
  check("deleted account session dead", r.data.user === null);
  cookie = "";
  r = await req("auth/login", { body: { email: delEmail, password: "secret6" } });
  check("deleted account cannot log in", r.status === 400);
  check("deleted user data wiped from store", !readDb().users.some((u) => u.email === delEmail));

  cookie = savedCookie;
}

console.log(results.join("\n"));
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
