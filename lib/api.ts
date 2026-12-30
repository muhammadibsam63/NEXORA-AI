import { loadDB, mutate, uid, now, logActivity, getSettings, ensureHydrated, dbMode, mongoConfigured, type User } from "./store";
import { validateSignupEmail, emailConfigured } from "./email";
import { issueVerification, verifyCode, verifyToken, verificationStatus, requestPasswordReset, resetPasswordWithCode } from "./verify";
import { register, login, guestUser, createSession, sessionCookie, clearCookie, userFromRequest, publicUser, rateLimit, rateLimitKey, changePassword, currentSessionTokenHash } from "./auth";
import { classify, routeModel, hasAIKey, streamOpenRouter, basicAnswer, languageAck, maxTokensFor } from "./ai";
import { buildChatSystemPrompt, buildCodingAssistPrompt, buildResearchSynthesisPrompt, buildDocumentQaPrompt, buildCreativePrompt } from "./prompts";
import { resolveLanguage, parseLengthInstruction, type LanguageId } from "./language";
import { MODELS, INTEGRATIONS, PROVIDERS, TOOLS } from "./registry";
import { runResearch } from "./research";
import { parseDocument, summarize, answerFromDoc, MAX_FILE } from "./documents";
import { listTree, readFile, writeFile, deleteFile, runCommand, diffLines } from "./coding";
import { getState, runTask, browserAction, planForTask } from "./browser-agent";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });
const err = (message: string, status = 400) => json({ error: message }, status);

function requireUser(req: Request): User | Response {
  const u = userFromRequest(req);
  return u || err("Sign in required.", 401);
}
const isRes = (x: unknown): x is Response => x instanceof Response;
const str = (v: unknown, max = 20000) => (typeof v === "string" ? v.slice(0, max) : "");

export async function handleApi(req: Request, parts: string[]): Promise<Response> {
  const method = req.method;
  const route = parts.join("/");
  const url = new URL(req.url);
  try {
    await ensureHydrated();
    // ---------- public ----------
    if (route === "health") return json({ ok: true, app: "NEXORA AI", aiConfigured: hasAIKey(), dbMode: dbMode(), emailConfigured: emailConfigured(), time: now() });
    if (route === "integrations" && method === "GET") {
      const u = userFromRequest(req);
      return json({ integrations: integrationList(), aiConfigured: hasAIKey(), models: MODELS, providers: PROVIDERS, tools: TOOLS, signedIn: !!u });
    }
    if (route.startsWith("auth/")) return authRoutes(req, route);

    const user = requireUser(req);
    if (isRes(user)) return user;
    const db = loadDB();
    const body = method === "GET" || route === "documents" && method === "POST" ? {} : await req.json().catch(() => ({}));

    // ---------- chat ----------
    if (route === "chat" && method === "POST") {
      if (!rateLimit(req, "chat", 40)) return err("Rate limit reached. Wait a minute.", 429);
      return chatStream(req, user, body);
    }
    if (route === "conversations" && method === "GET") {
      const q = (url.searchParams.get("q") || "").trim().toLowerCase();
      const mine = db.conversations.filter((c) => c.userId === user.id)
        .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
      return json({ conversations: mine.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(({ messages, ...c }) => ({ ...c, messageCount: messages.length, preview: messages[messages.length - 1]?.content.slice(0, 90) || "" })) });
    }
    if (route === "conversations" && method === "POST") {
      const conv = { id: uid(), userId: user.id, title: str(body.title, 120) || "New conversation", messages: [], model: str(body.model, 120) || "openrouter/free", agent: str(body.agent, 40) || "auto", createdAt: now(), updatedAt: now() };
      await mutate((d) => { d.conversations.push(conv); logActivity(user.id, "chat", "Conversation created"); });
      return json({ conversation: conv });
    }
    const convMatch = route.match(/^conversations\/([\w-]+)$/);
    if (convMatch) {
      const conv = db.conversations.find((c) => c.id === convMatch[1] && c.userId === user.id);
      if (!conv) return err("Conversation not found.", 404);
      if (method === "GET") return json({ conversation: conv });
      if (method === "PATCH") { await mutate(() => { if (body.title) conv.title = str(body.title, 120); conv.updatedAt = now(); }); return json({ conversation: conv }); }
      if (method === "DELETE") { await mutate((d) => { d.conversations = d.conversations.filter((c) => c.id !== conv.id); logActivity(user.id, "chat", `Deleted conversation "${conv.title}"`); }); return json({ ok: true }); }
    }
    const fbMatch = route.match(/^conversations\/([\w-]+)\/feedback$/);
    if (fbMatch && method === "POST") {
      const conv = db.conversations.find((c) => c.id === fbMatch[1] && c.userId === user.id);
      const msg = conv?.messages.find((m) => m.id === body.messageId);
      if (!msg) return err("Message not found.", 404);
      await mutate(() => { msg.feedback = body.value === "down" ? "down" : "up"; });
      return json({ ok: true });
    }

    // ---------- search ----------
    if (route === "search" && method === "GET") {
      const q = (url.searchParams.get("q") || "").toLowerCase();
      if (!q) return json({ results: [] });
      const results: { kind: string; id: string; title: string; hint: string }[] = [];
      for (const c of db.conversations.filter((c) => c.userId === user.id))
        if (c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)))
          results.push({ kind: "conversation", id: c.id, title: c.title, hint: `${c.messages.length} messages` });
      for (const p of db.projects.filter((p) => p.userId === user.id && (p.name + p.description).toLowerCase().includes(q)))
        results.push({ kind: "project", id: p.id, title: p.name, hint: p.status });
      for (const d of db.documents.filter((d) => d.userId === user.id && (d.name + d.text.slice(0, 500)).toLowerCase().includes(q)))
        results.push({ kind: "document", id: d.id, title: d.name, hint: d.kind.toUpperCase() });
      for (const t of db.tasks.filter((t) => t.userId === user.id && t.title.toLowerCase().includes(q)))
        results.push({ kind: "task", id: t.id, title: t.title, hint: t.status });
      for (const l of db.library.filter((l) => l.userId === user.id && (l.title + l.content.slice(0, 300)).toLowerCase().includes(q)))
        results.push({ kind: "library", id: l.id, title: l.title, hint: l.kind });
      return json({ results: results.slice(0, 30) });
    }

    // ---------- browser agent ----------
    if (route === "browser/state" && method === "GET") return json({ state: getState(user.id) });
    if (route === "browser/task" && method === "POST") {
      if (!rateLimit(req, "browser", 20)) return err("Rate limit reached.", 429);
      const taskText = str(body.task, 2000).trim();
      if (!taskText) return err("Describe the browser task first.");
      const settings = getSettings(user.id);
      const headless = process.env.BROWSER_HEADLESS ? process.env.BROWSER_HEADLESS !== "false" : settings.browserHeadless;
      const plan = planForTask(taskText);
      const task = { id: uid(), userId: user.id, kind: "browser", title: taskText.slice(0, 120), status: "running", result: "", steps: plan.map((t) => ({ id: uid(), title: t, status: "pending" as "pending"|"running"|"done"|"failed"|"awaiting-approval", at: now() })), createdAt: now(), updatedAt: now() };
      await mutate((d) => { d.tasks.unshift(task); logActivity(user.id, "browser", `Browser task: ${task.title}`); });
      const { state, result } = await runTask(user.id, taskText, headless, settings.searchEngine);
      await mutate(() => {
        task.status = state.status === "failed" ? "failed" : "completed";
        task.result = result.slice(0, 4000);
        task.steps.forEach((s) => { s.status = task.status === "failed" ? "failed" : "done"; s.at = now(); });
        task.updatedAt = now();
      });
      return json({ state, result, task });
    }
    if (route === "browser/action" && method === "POST") {
      const settings = getSettings(user.id);
      const headless = process.env.BROWSER_HEADLESS ? process.env.BROWSER_HEADLESS !== "false" : settings.browserHeadless;
      const { state, result } = await browserAction(user.id, str(body.action, 40), (body.payload || {}) as Record<string, string>, headless, settings.searchEngine);
      await mutate(() => logActivity(user.id, "browser", `Browser ${str(body.action, 40)}: ${result.split("\n")[0].slice(0, 100)}`));
      return json({ state, result });
    }

    // ---------- research ----------
    if (route === "research" && method === "GET")
      return json({ reports: db.research.filter((r) => r.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
    if (route === "research" && method === "POST") {
      if (!rateLimit(req, "research", 15)) return err("Rate limit reached.", 429);
      const query = str(body.query, 500).trim();
      if (!query) return err("Enter a research question.");
      const depth = ["quick", "standard", "deep"].includes(body.depth) ? body.depth : "standard";
      const task = { id: uid(), userId: user.id, kind: "research", title: query.slice(0, 120), status: "running", result: "", steps: ["Search the web", "Read top sources", "Deduplicate and rank findings", "Build cited report"].map((t) => ({ id: uid(), title: t, status: "pending" as "pending"|"running"|"done"|"failed"|"awaiting-approval", at: now() })), createdAt: now(), updatedAt: now() };
      await mutate((d) => { d.tasks.unshift(task); });
      try {
        const r = await runResearch(query, depth);
        let synthesis = "";
        if (hasAIKey() && r.findings.length) {
          try {
            let out = "";
            for await (const chunk of streamOpenRouter({ model: "openrouter/free", temperature: 0.4, maxTokens: 2500, messages: [
              { role: "system", content: buildResearchSynthesisPrompt(resolveLanguage({ message: query, userPreference: getSettings(user.id).language }).language) },
              { role: "user", content: `Question: ${query}\n\nFindings:\n${r.findings.join("\n")}` },
            ] })) out += chunk;
            synthesis = out;
          } catch { synthesis = ""; }
        }
        const report = { id: uid(), userId: user.id, query, depth, ...r, synthesis: synthesis || "Extractive synthesis (Basic mode) — findings are quoted from the sources above.", createdAt: now() };
        await mutate((d) => { d.research.unshift(report); task.status = "completed"; task.steps.forEach((s) => (s.status = "done")); task.updatedAt = now(); logActivity(user.id, "research", `Research: ${query.slice(0, 80)}`); });
        return json({ report });
      } catch (e) {
        await mutate(() => { task.status = "failed"; task.result = (e as Error).message; task.updatedAt = now(); });
        return err(`Research failed: ${(e as Error).message}`, 502);
      }
    }
    const researchDel = route.match(/^research\/([\w-]+)$/);
    if (researchDel && method === "DELETE") { await mutate((d) => { d.research = d.research.filter((r) => !(r.id === researchDel[1] && r.userId === user.id)); }); return json({ ok: true }); }

    // ---------- coding ----------
    if (route === "coding/tree" && method === "GET") return json({ files: listTree(user.id) });
    if (route === "coding/file" && method === "GET") return json({ path: url.searchParams.get("path"), content: readFile(user.id, url.searchParams.get("path") || "") });
    if (route === "coding/diff" && method === "POST") {
      let before = "";
      try { before = readFile(user.id, str(body.path, 300)); } catch { before = ""; }
      return json({ diff: diffLines(before, str(body.content, 512000)) });
    }
    if (route === "coding/file" && method === "POST") {
      const saved = writeFile(user.id, str(body.path, 300), str(body.content, 512000));
      await mutate(() => logActivity(user.id, "coding", `Saved ${saved.path}`));
      return json({ ok: true, ...saved, files: listTree(user.id) });
    }
    if (route === "coding/file" && method === "DELETE") {
      const r = deleteFile(user.id, str(body.path, 300));
      return json({ ok: true, ...r, files: listTree(user.id) });
    }
    if (route === "coding/run" && method === "POST") {
      if (!rateLimit(req, "coding", 30)) return err("Rate limit reached.", 429);
      const r = await runCommand(user.id, str(body.command, 300));
      await mutate(() => logActivity(user.id, "coding", `Ran: ${str(body.command, 80)} (exit ${r.exitCode})`));
      return json(r);
    }
    if (route === "coding/assist" && method === "POST") {
      const prompt = str(body.prompt, 4000);
      const code = body.path ? (() => { try { return readFile(user.id, str(body.path, 300)); } catch { return ""; } })() : str(body.code, 20000);
      if (hasAIKey()) {
        let out = "";
        const assistLang = resolveLanguage({ message: prompt, userPreference: getSettings(user.id).language }).language;
        for await (const c of streamOpenRouter({ model: routeModel("coding", "medium", getSettings(user.id).defaultModel, assistLang), temperature: 0.4, maxTokens: 8000, messages: [
          { role: "system", content: buildCodingAssistPrompt(assistLang) },
          { role: "user", content: `${prompt}\n\nFile: ${body.path || "(none)"}\n\`\`\`\n${code.slice(0, 12000)}\n\`\`\`` },
        ] })) out += c;
        return json({ answer: out, mode: "ai" });
      }
      const lines = code.split("\n").length;
      return json({ mode: "basic", answer: `**Basic mode coding assist** (OpenRouter key unlocks full AI review).\n\nFile \`${body.path || "—"}\`: ${lines} lines, ${code.length} bytes.\n\nLocal checks I can run for real:\n- \`node ${body.path || "hello.js"}\` in the terminal\n- \`npm test\` for the sandbox test suite\n\nYour request: "${prompt}" — with a configured model I would generate the exact patch here for diff review before applying.` });
    }

    // ---------- documents ----------
    if (route === "documents" && method === "GET")
      return json({ documents: db.documents.filter((d) => d.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ text, ...d }) => ({ ...d, chars: text.length })) });
    if (route === "documents" && method === "POST") {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return err("No file uploaded.");
      if (file.size > MAX_FILE) return err("File is larger than 10 MB.");
      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = await parseDocument(file.name, buf);
      const doc = { id: uid(), userId: user.id, name: file.name, mime: file.type || "application/octet-stream", size: file.size, kind: parsed.kind, text: parsed.text.slice(0, 400000), summary: parsed.text ? summarize(parsed.text) : String(parsed.meta.note || ""), table: parsed.table, meta: parsed.meta, createdAt: now() };
      await mutate((d) => { d.documents.unshift(doc); logActivity(user.id, "document", `Analyzed ${file.name}`); });
      const { text, ...rest } = doc;
      return json({ document: { ...rest, chars: text.length, preview: text.slice(0, 3000) } });
    }
    const docMatch = route.match(/^documents\/([\w-]+)(\/ask)?$/);
    if (docMatch) {
      const doc = db.documents.find((d) => d.id === docMatch[1] && d.userId === user.id);
      if (!doc) return err("Document not found.", 404);
      if (method === "GET") return json({ document: { ...doc, preview: doc.text.slice(0, 6000) } });
      if (method === "DELETE") { await mutate((d) => { d.documents = d.documents.filter((x) => x.id !== doc.id); }); return json({ ok: true }); }
      if (method === "POST" && docMatch[2]) {
        const q = str(body.question, 1000);
        if (hasAIKey() && doc.text) {
          let out = "";
          for await (const c of streamOpenRouter({ model: "openrouter/free", temperature: 0.3, maxTokens: 2500, messages: [
            { role: "system", content: buildDocumentQaPrompt(resolveLanguage({ message: q, userPreference: getSettings(user.id).language }).language) },
            { role: "user", content: `Document "${doc.name}":\n${doc.text.slice(0, 24000)}\n\nQuestion: ${q}` },
          ] })) out += c;
          return json({ answer: out, mode: "ai" });
        }
        return json({ answer: answerFromDoc(doc.text, q), mode: "basic" });
      }
    }

    // ---------- creative ----------
    if (route === "creative" && method === "POST") {
      const tool = str(body.tool, 40) || "draft";
      const prompt = str(body.prompt, 6000).trim();
      if (!prompt) return err("Enter a creative prompt first.");
      if (tool === "image") return json({ error: "Image generation is not configured. It needs an image provider API (see Integrations). No fake images are shown.", setup: true }, 501);
      let content = ""; let mode = "basic";
      if (hasAIKey()) {
        mode = "ai";
        const creativeLang = resolveLanguage({ message: prompt, userPreference: getSettings(user.id).language }).language;
        for await (const c of streamOpenRouter({ model: routeModel("creative", "medium", getSettings(user.id).defaultModel, creativeLang), temperature: 0.8, maxTokens: 4000, messages: [
          { role: "system", content: buildCreativePrompt(tool, creativeLang) }, { role: "user", content: prompt },
        ] })) content += c;
      } else {
        content = basicCreative(tool, prompt);
      }
      const item = { id: uid(), userId: user.id, kind: `creative:${tool}`, title: prompt.slice(0, 80), content, createdAt: now() };
      await mutate((d) => { d.library.unshift(item); logActivity(user.id, "creative", `Creative ${tool}: ${item.title.slice(0, 60)}`); });
      return json({ result: content, mode, item });
    }

    // ---------- generic CRUD: projects / library / memories / tasks ----------
    const crud = async (collection: "projects" | "library" | "memories", make: () => Record<string, unknown>) => {
      if (method === "GET") return json({ items: (db[collection] as { userId: string }[]).filter((x) => x.userId === user.id) });
      if (method === "POST") {
        const item = { id: uid(), userId: user.id, createdAt: now(), ...make() };
        await mutate((d) => { (d[collection] as unknown[]).unshift(item); logActivity(user.id, collection, `Created ${collection.slice(0, -1)}`); });
        return json({ item });
      }
      return err("Method not allowed", 405);
    };
    if (route === "projects") return crud("projects", () => ({ name: str(body.name, 120) || "Untitled project", description: str(body.description, 1000), status: str(body.status, 40) || "Active", color: str(body.color, 20) || "#20D6A0", updatedAt: now() }));
    if (route === "library") return crud("library", () => ({ kind: str(body.kind, 40) || "note", title: str(body.title, 160) || "Untitled", content: str(body.content, 60000) }));
    if (route === "memories") {
      if (method === "POST" && /(password|api[_-]?key|secret|token)/i.test(str(body.text, 1000)))
        return err("Memories never store passwords, keys or secrets. That was not saved.");
      return crud("memories", () => ({ text: str(body.text, 1000), kind: str(body.kind, 40) || "preference", updatedAt: now() }));
    }
    const itemMatch = route.match(/^(projects|library|memories)\/([\w-]+)$/);
    if (itemMatch) {
      const coll = itemMatch[1] as "projects" | "library" | "memories";
      const item = (db[coll] as { id: string; userId: string }[]).find((x) => x.id === itemMatch[2] && x.userId === user.id) as Record<string, unknown> | undefined;
      if (!item) return err("Item not found.", 404);
      if (method === "PATCH") { await mutate(() => { for (const k of ["name", "description", "status", "color", "title", "content", "text", "kind"]) if (body[k] !== undefined) item[k] = str(body[k], 60000); item.updatedAt = now(); }); return json({ item }); }
      if (method === "DELETE") { await mutate((d) => { (d[coll] as { id: string }[]) = (d[coll] as { id: string }[]).filter((x) => x.id !== itemMatch[2]); logActivity(user.id, coll, `Deleted ${coll.slice(0, -1)}`); }); return json({ ok: true }); }
    }
    if (route === "tasks" && method === "GET")
      return json({ tasks: db.tasks.filter((t) => t.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60) });
    if (route === "activity" && method === "GET")
      return json({ activity: db.activity.filter((a) => a.userId === user.id).slice(0, 80) });

    // ---------- settings / account ----------
    if (route === "settings" && method === "GET") return json({ settings: getSettings(user.id), user: publicUser(user) });
    if (route === "settings" && method === "PATCH") {
      const s = getSettings(user.id);
      await mutate(() => {
        for (const k of ["density", "motion", "accent", "defaultModel", "customModel", "searchEngine", "displayName", "language"] as const)
          if (body[k] !== undefined) s[k] = str(body[k], 160);
        if (body.temperature !== undefined) s.temperature = Math.min(2, Math.max(0, Number(body.temperature) || 0.7));
        if (body.browserHeadless !== undefined) s.browserHeadless = !!body.browserHeadless;
        if (body.memoryEnabled !== undefined) s.memoryEnabled = !!body.memoryEnabled;
        if (body.displayName) user.name = str(body.displayName, 80);
        logActivity(user.id, "settings", "Settings saved");
      });
      return json({ settings: s, user: publicUser(user) });
    }
    if (route === "sessions" && method === "GET")
      return json({ sessions: db.sessions.filter((s) => s.userId === user.id).map(({ tokenHash, ...s }) => s) });
    if (route === "sessions/revoke-others" && method === "POST") {
      const cookie = req.headers.get("cookie") || "";
      await mutate((d) => { d.sessions = d.sessions.filter((s) => s.userId !== user.id || cookie.includes("nexora_session")); });
      return json({ ok: true, note: "Other sessions revoked (current session kept)." });
    }

    return err(`Unknown API route: ${route}`, 404);
  } catch (e) {
    console.error("[nexora api]", route, (e as Error).message);
    return err((e as Error).message || "Server error", 500);
  }
}

async function authRoutes(req: Request, route: string): Promise<Response> {
  const method = req.method;
  if (route === "auth/me" && method === "GET") {
    const u = userFromRequest(req);
    return json({ user: u ? publicUser(u) : null, aiConfigured: hasAIKey(), emailConfigured: emailConfigured(), dbMode: dbMode(),
      verification: u && !u.guest ? verificationStatus(u) : null });
  }
  if (route === "auth/verify-status" && method === "GET") {
    const u = userFromRequest(req);
    if (!u || u.guest) return err("Sign in required.", 401);
    return json(verificationStatus(u));
  }
  if (method !== "POST") return err("Method not allowed", 405);
  const authBucket: [string, number] =
    route === "auth/login" ? ["auth-login", 10]
    : route === "auth/register" ? ["auth-register", 10]
    : route === "auth/forgot-password" ? ["auth-forgot", 10]
    : route === "auth/reset-password" ? ["auth-reset", 10]
    : route === "auth/change-password" ? ["auth-change", 10]
    : route === "auth/verify-code" ? ["auth-verify", 10]
    : ["auth", 30];
  if (!rateLimit(req, authBucket[0], authBucket[1])) return err("Too many attempts. Wait a minute.", 429);
  const body = await req.json().catch(() => ({}));
  try {
    if (route === "auth/register") {
      const email = str(body.email, 160).trim().toLowerCase();
      const check = await validateSignupEmail(email);
      if (!check.ok) return err(check.error || "Enter a valid email address.");
      const user = await register(str(body.name, 80), email, str(body.password, 200));
      const token = await createSession(user.id);
      const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
      const v = await issueVerification(user, origin, { force: true });
      return json({ user: publicUser(user), verification: { sent: v.sent, emailConfigured: v.emailConfigured, expiresInSeconds: v.expiresInSeconds } },
        200, { "Set-Cookie": sessionCookie(token) });
    }
    if (route === "auth/verify-code") {
      const u = userFromRequest(req);
      if (!u || u.guest) return err("Sign in required.", 401);
      const r = await verifyCode(u, str(body.code, 12));
      if (!r.ok) return json({ error: r.error, attemptsLeft: r.attemptsLeft, expired: !!r.expired }, 400);
      return json({ ok: true, user: publicUser(loadDB().users.find((x) => x.id === u.id) || u) });
    }
    if (route === "auth/verify-token") {
      const r = await verifyToken(str(body.token, 200));
      if (!r.ok) return err(r.error || "Invalid verification link.");
      return json({ ok: true, email: r.user?.email });
    }
    if (route === "auth/resend-verification") {
      const u = userFromRequest(req);
      if (!u || u.guest) return err("Sign in required.", 401);
      if (u.emailVerified) return json({ ok: true, alreadyVerified: true });
      const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
      const v = await issueVerification(u, origin);
      if (v.cooldownSeconds) return json({ error: `Please wait ${v.cooldownSeconds}s before requesting another code.`, cooldownSeconds: v.cooldownSeconds }, 429);
      return json({ ok: true, sent: v.sent, emailConfigured: v.emailConfigured, expiresInSeconds: v.expiresInSeconds });
    }
    if (route === "auth/forgot-password") {
      const email = str(body.email, 160).trim().toLowerCase();
      // Enumeration-safe: identical response whether or not the account
      // exists. Per-email cap silently stops abuse; IP cap above returns 429.
      const withinCap = rateLimitKey(`forgot:${email}`, 5, 3600_000);
      let sent = false;
      if (withinCap && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
        const r = await requestPasswordReset(email, origin);
        sent = r.sent || !r.issued; // cooldown/nonexistent indistinguishable
        if (!r.emailConfigured) sent = false;
      }
      return json({ ok: true, sent, emailConfigured: emailConfigured(),
        message: "If an account exists for this email, a 6-digit reset code has been sent. It expires in 10 minutes." });
    }
    if (route === "auth/reset-password") {
      const r = await resetPasswordWithCode(str(body.email, 160), str(body.code, 12), str(body.newPassword, 200));
      if (!r.ok) return json({ error: r.error, attemptsLeft: r.attemptsLeft, expired: !!r.expired }, 400);
      return json({ ok: true, message: "Password updated. Sign in with your new password." },
        200, { "Set-Cookie": clearCookie });
    }
    if (route === "auth/change-password") {
      const u = userFromRequest(req);
      if (!u) return err("Sign in required.", 401);
      await changePassword(u, str(body.currentPassword, 200), str(body.newPassword, 200), currentSessionTokenHash(req));
      return json({ ok: true, message: "Password changed. Other sessions were signed out." });
    }
    if (route === "auth/login") {
      const user = await login(str(body.email, 160), str(body.password, 200));
      const remember = body.remember !== false;
      const token = await createSession(user.id, "Web session", remember ? 30 : 1);
      return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(token, remember) });
    }
    if (route === "auth/guest") {
      const user = await guestUser();
      const token = await createSession(user.id, "Guest session");
      return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(token) });
    }
    if (route === "auth/logout") return json({ ok: true }, 200, { "Set-Cookie": clearCookie });
  } catch (e) { return err((e as Error).message, 400); }
  return err("Unknown auth route", 404);
}

export function integrationList() {
  return INTEGRATIONS.map(({ status, ...rest }) => ({ ...rest, status: status() }));
}

function basicCreative(tool: string, prompt: string): string {
  const topic = prompt.slice(0, 120);
  switch (tool) {
    case "brainstorm":
      return `## Brainstorm — ${topic}\n\n_Structured local template (Basic mode). Add the OpenRouter key for full AI ideation._\n\n1. **Core angle** — the single strongest version of this idea, stated in one sentence.\n2. **Audience twist** — how it changes for beginners vs experts.\n3. **Constraint flip** — what happens with 10× less budget/time.\n4. **Format shift** — turn it into a video, tool, checklist or story.\n5. **Proof** — a demo, number or before/after that makes it believable.\n6. **Series** — part 1, 2, 3 so it compounds instead of ending.\n7. **Collaboration** — who could co-create or amplify it.\n8. **Automation** — which repetitive part a tool/agent can own.\n9. **Risk** — the most likely failure and the cheap test for it.\n10. **Next step** — the smallest action you can finish today.`;
    case "prompt":
      return `## Improved prompt\n\n> You are an expert. Task: ${topic}. Context: [add background]. Constraints: [length, tone, format]. Output: structured markdown with headings. Quality bar: specific, no filler, flag uncertainty.\n\n**What changed:** added a role, explicit output format, constraints, and a quality bar — the four highest-leverage prompt upgrades. (Basic mode template; AI rewriting unlocks with OpenRouter.)`;
    case "rewrite":
      return `## Rewrite (Basic mode)\n\n${prompt.replace(/\s+/g, " ").trim()}\n\n> Local cleanup only — grammar-level rewriting needs the OpenRouter model. Structure tip: lead with the outcome, one idea per sentence, cut filler words.`;
    case "script":
      return `## Short-form script — ${topic}\n\n**Hook (0–3s):** "Stop scrolling — here's what nobody tells you about ${topic}."\n\n**Scene 1:** Show the problem visually.\n**Scene 2:** The surprising insight, one sentence.\n**Scene 3:** Proof — demo or number on screen.\n**CTA:** "Follow for part 2 — and save this."\n\n_Basic mode structure template._`;
    default:
      return `## Draft — ${topic}\n\n_Structured outline (Basic mode). Full AI drafting unlocks with the OpenRouter key._\n\n### Opening\nState the outcome first: what the reader gets and why it matters now.\n\n### Main points\n1. The core idea, with one concrete example.\n2. The evidence or reasoning behind it.\n3. The practical steps to apply it.\n\n### Closing\nOne clear call to action.\n\n**Your brief:** ${prompt}`;
  }
}

async function chatStream(req: Request, user: User, body: Record<string, unknown>): Promise<Response> {
  const message = str(body.message, 20000).trim();
  if (!message) return err("Message is empty.");
  const db = loadDB();
  const settings = getSettings(user.id);
  let conv = body.conversationId ? db.conversations.find((c) => c.id === body.conversationId && c.userId === user.id) : undefined;
  if (!conv) {
    conv = { id: uid(), userId: user.id, title: message.slice(0, 60), messages: [], model: str(body.model, 120) || settings.defaultModel, agent: str(body.agent, 40) || "auto", createdAt: now(), updatedAt: now() };
    await mutate((d) => d.conversations.unshift(conv!));
  }
  const agent = str(body.agent, 40) || conv.agent || "auto";
  const cls = classify(message);
  // Persistent language preference: explicit instruction > conversation >
  // language cookie (survives serverless instance rotation) > user default > detected.
  const cookieLang = (req.headers.get("cookie") || "").match(/(?:^|;\s*)nexora_lang=([a-z-]+)/)?.[1] || "";
  const lang = resolveLanguage({ message, conversationPreference: conv.language || cookieLang, userPreference: settings.language || "" });
  const length = parseLengthInstruction(message);
  if (lang.preference) {
    const pref = lang.preference;
    await mutate(() => {
      conv!.language = pref;
      if (lang.source === "explicit") settings.language = pref; // user-level default follows explicit choice
    });
  }
  const model = routeModel(cls.intent, cls.complexity, str(body.model, 120) || settings.customModel || settings.defaultModel, lang.language);
  const memories = settings.memoryEnabled ? db.memories.filter((m) => m.userId === user.id).slice(0, 12).map((m) => m.text) : [];

  // remember-command is real local work in every mode
  const rememberMatch = message.match(/^(?:please\s+)?remember(?:\s+that)?\s+(.+)/i) || message.match(/^yaad rakho(?:\s+ke)?\s+(.+)/i);

  const userMsg = { id: uid(), role: "user" as const, content: message, createdAt: now() };
  const assistantMsg = { id: uid(), role: "assistant" as const, content: "", createdAt: now(), meta: {} as Record<string, unknown> };

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      const meta = { intent: cls.intent, complexity: cls.complexity, language: lang.language, languageSource: lang.source, model, agent, mode: hasAIKey() ? "ai" : "basic", conversationId: conv!.id };
      send({ type: "meta", ...meta });
      let full = "";
      try {
        if (rememberMatch) {
          const text = rememberMatch[1].trim().replace(/\.$/, "");
          if (/(password|api[_-]?key|secret|token)/i.test(text)) full = "I never store passwords, keys or secrets in memory — that was not saved.";
          else {
            await mutate((d) => { d.memories.unshift({ id: uid(), userId: user.id, text, kind: "instruction", createdAt: now(), updatedAt: now() }); logActivity(user.id, "memory", "Memory saved from chat"); });
            full = lang.language === "roman-urdu" || lang.language === "hinglish"
              ? `Yaad kar liya: **${text}**\n\nAap isay Settings → Memory mein kabhi bhi dekh, badal ya delete kar sakte hain.`
              : lang.language === "urdu"
                ? `یاد کر لیا: **${text}**\n\nآپ اسے Settings → Memory میں کبھی بھی دیکھ، بدل یا حذف کر سکتے ہیں۔`
                : `Saved to memory: **${text}**\n\nYou can review, edit or delete it anytime in Settings → Memory.`;
          }
          send({ type: "chunk", text: full });
        } else if (agent === "research" || (agent === "auto" && cls.intent === "research" && /^(research|investigate|deep research)/i.test(message))) {
          send({ type: "status", text: "Searching the web and reading sources…" });
          const r = await runResearch(message.replace(/^(deep\s+)?research\s*(on|about)?\s*/i, ""), "standard");
          const report = { id: uid(), userId: user.id, query: message, depth: "standard", ...r, synthesis: "Extractive synthesis (Basic mode).", createdAt: now() };
          await mutate((d) => { d.research.unshift(report); logActivity(user.id, "research", `Chat research: ${message.slice(0, 70)}`); });
          full = `## Research findings\n\n${r.findings.length ? r.findings.map((f) => `- ${f}`).join("\n") : "No directly relevant passage found in readable sources."}\n\n**Sources**\n${r.sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})${s.accessible ? "" : " *(could not be accessed)*"}`).join("\n")}\n\n**Limitations:** ${r.limitations}\n\nFull report saved in **Deep Research**.`;
          send({ type: "chunk", text: full });
        } else if (agent === "browser" || (agent === "auto" && cls.intent === "browser" && /^(open|browse|go to|visit)/i.test(message))) {
          send({ type: "status", text: "Driving the browser agent…" });
          const headless = process.env.BROWSER_HEADLESS ? process.env.BROWSER_HEADLESS !== "false" : settings.browserHeadless;
          const { result } = await runTask(user.id, message, headless, settings.searchEngine);
          full = `## Browser Agent result\n\n${result}\n\nOpen **Browser Agent** to see the live screenshot, timeline and controls.`;
          send({ type: "chunk", text: full });
        } else if (hasAIKey()) {
          const history = conv!.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
          const docCtx = Array.isArray(body.documentIds) && body.documentIds.length
            ? db.documents.filter((d) => d.userId === user.id && (body.documentIds as string[]).includes(d.id)).map((d) => `Document "${d.name}":\n${d.text.slice(0, 12000)}`).join("\n\n")
            : "";
          for await (const chunk of streamOpenRouter({
            model, temperature: (cls.intent === "conversation" || cls.intent === "technical") ? Math.min(settings.temperature, 0.45) : settings.temperature, maxTokens: maxTokensFor(cls.intent, cls.complexity, length),
            messages: [
              { role: "system", content: buildChatSystemPrompt({ name: user.name, memories, intent: cls.intent, language: lang.language, length, aiConfigured: true }) },
              ...history,
              { role: "user", content: docCtx ? `${docCtx}\n\n---\n${message}` : message },
            ],
          })) { full += chunk; send({ type: "chunk", text: chunk }); }
          if (!full.trim()) {
            // Provider returned nothing usable — never leave a blank reply.
            full = lang.source === "explicit" && message.length < 80
              ? languageAck(lang.language)
              : basicAnswer(message, { name: user.name, memories, language: lang.language, providerFailed: true, length });
            send({ type: "chunk", text: full });
          }
        } else {
          const doc = Array.isArray(body.documentIds) && body.documentIds.length
            ? db.documents.find((d) => d.userId === user.id && (body.documentIds as string[]).includes(d.id))
            : undefined;
          full = basicAnswer(message, { name: user.name, memories, docText: doc?.text, docName: doc?.name, language: lang.language });
          // stream in word groups for a real streaming feel
          const parts = full.split(/(?<=\s)/);
          for (let i = 0; i < parts.length; i += 6) { send({ type: "chunk", text: parts.slice(i, i + 6).join("") }); await new Promise((r) => setTimeout(r, 12)); }
        }
      } catch (e) {
        console.error("[nexora chat]", (e as Error).message);
        if (!full.trim()) {
          // Provider failed after retries: honest local fallback in the
          // user's language instead of a raw error dump or blank reply.
          full = lang.source === "explicit" && message.length < 80
            ? languageAck(lang.language)
            : basicAnswer(message, { name: user.name, memories, language: lang.language, providerFailed: true, length });
          send({ type: "chunk", text: full });
        } else {
          send({ type: "chunk", text: lang.language === "roman-urdu"
            ? "\n\n> Note: jawab yahin ruk gaya kyunki AI provider ne connection band kar diya. Dobara pooch lein, main wahi se aage barhunga."
            : "\n\n> Note: the reply stopped here because the AI provider dropped the connection. Ask again and I will continue." });
        }
      }
      assistantMsg.content = full;
      assistantMsg.meta = meta;
      await mutate(() => {
        conv!.messages.push(userMsg, assistantMsg);
        conv!.updatedAt = now();
        if (conv!.messages.length <= 2) conv!.title = message.slice(0, 60);
        logActivity(user.id, "chat", `Chat (${cls.intent})`);
      });
      send({ type: "done", conversationId: conv!.id, messageId: assistantMsg.id, title: conv!.title });
      controller.close();
    },
  });
  const headers: Record<string, string> = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" };
  if (lang.preference) headers["Set-Cookie"] = `nexora_lang=${lang.preference}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  return new Response(stream, { headers });
}
