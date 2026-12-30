import crypto from "node:crypto";
import fs from "node:fs";
import { loadDB, mutate, uid, now, logActivity, getSettings, ensureHydrated, dbMode, mongoConfigured, type User, type Conversation } from "./store";
import { encryptSecret, decryptSecret, maskSecret } from "./secrets";
import { sandboxRoot } from "./coding";
import { validateSignupEmail, emailConfigured } from "./email";
import { issueVerification, verifyCode, verifyToken, verificationStatus, requestPasswordReset, resetPasswordWithCode, requestLoginOtp, loginWithOtp, requestMagicLink, loginWithMagicToken, requestEmailChange, confirmEmailChange } from "./verify";
import { register, login, guestUser, createSession, sessionCookie, clearCookie, userFromRequest, publicUser, rateLimit, rateLimitKey, changePassword, currentSessionTokenHash, sessionMetaFromRequest, recordLoginEvent, LockoutError, verifyPassword } from "./auth";
import { classify, routeModel, hasAIKey, streamOpenRouter, basicAnswer, languageAck, maxTokensFor, temperatureFor, needsFreshInfo, VISION_MODEL, VISION_CHAIN, DEEP_THINK_MODEL, hasGeminiKey, geminiKeyCount, GEMINI_MODEL } from "./ai";
import { buildChatSystemPrompt, buildCodingAssistPrompt, buildResearchSynthesisPrompt, buildDocumentQaPrompt, buildCreativePrompt } from "./prompts";
import { resolveLanguage, parseLengthInstruction, type LanguageId } from "./language";
import { MODELS, INTEGRATIONS, PROVIDERS, TOOLS } from "./registry";
import { runResearch, webSearch } from "./research";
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
const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
/** Strip server-only fields before a conversation leaves the API. */
function publicConv(c: Conversation) {
  const { shareTokenHash, ...rest } = c;
  return { ...rest, shared: !!shareTokenHash };
}
/** Settings as the client may see them — the encrypted user key never leaves. */
function publicSettings(userId: string) {
  const s = getSettings(userId);
  const { apiKeyEnc, geminiKeyEnc, ...rest } = s;
  return { ...rest, hasApiKey: !!apiKeyEnc, apiKeyMasked: maskSecret(apiKeyEnc), hasGeminiKey: !!geminiKeyEnc, geminiKeyMasked: geminiKeyEnc ? "AIza••••••••••••" : "" };
}
function userApiKey(userId: string): string | undefined {
  const enc = getSettings(userId).apiKeyEnc;
  return enc ? decryptSecret(enc) || undefined : undefined;
}
function userGeminiKey(userId: string): string | undefined {
  const enc = getSettings(userId).geminiKeyEnc;
  return enc ? decryptSecret(enc) || undefined : undefined;
}
const aiAvailable = (userId: string) => hasAIKey() || hasGeminiKey() || !!userApiKey(userId) || !!userGeminiKey(userId);

export async function handleApi(req: Request, parts: string[]): Promise<Response> {
  const method = req.method;
  const route = parts.join("/");
  const url = new URL(req.url);
  try {
    await ensureHydrated();
    // ---------- public ----------
    if (route === "health") return json({ ok: true, app: "NEXORA AI", aiConfigured: hasAIKey() || hasGeminiKey(), geminiConfigured: hasGeminiKey(), geminiKeys: geminiKeyCount(), dbMode: dbMode(), emailConfigured: emailConfigured(), googleConfigured: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), imageConfigured: !!process.env.IMAGE_PROVIDER_API_KEY, time: now() });
    // Public read-only shared conversation (token only; revocable by owner).
    const shareMatch = route.match(/^share\/([A-Za-z0-9_-]{20,})$/);
    if (shareMatch && method === "GET") {
      if (!rateLimit(req, "share", 60)) return err("Rate limit reached.", 429);
      const conv = loadDB().conversations.find((c) => c.shareTokenHash && c.shareTokenHash === sha256(shareMatch[1]));
      if (!conv) return err("This shared link is invalid or was revoked.", 404);
      return json({ conversation: { title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt, messages: conv.messages.map((m) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt })) } });
    }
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
      const archived = url.searchParams.get("archived") === "1";
      const folder = url.searchParams.get("folder") || "";
      const mine = db.conversations.filter((c) => c.userId === user.id && !!c.archived === archived)
        .filter((c) => !folder || (c.folder || "") === folder)
        .filter((c) => !q || c.title.toLowerCase().includes(q) || (c.tags || []).some((t) => t.toLowerCase().includes(q)) || c.messages.some((m) => m.content.toLowerCase().includes(q)));
      const sorted = mine.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
      return json({ conversations: sorted.map(({ messages, shareTokenHash, ...c }) => ({ ...c, shared: !!shareTokenHash, messageCount: messages.length, preview: messages[messages.length - 1]?.content.slice(0, 90) || "" })),
        folders: [...new Set(db.conversations.filter((c) => c.userId === user.id && c.folder).map((c) => c.folder as string))].sort(),
        archivedCount: db.conversations.filter((c) => c.userId === user.id && c.archived).length });
    }
    if (route === "conversations" && method === "POST") {
      const conv = { id: uid(), userId: user.id, title: str(body.title, 120) || "New conversation", messages: [], model: str(body.model, 120) || "openrouter/free", agent: str(body.agent, 40) || "auto", folder: str(body.folder, 60) || undefined, tags: Array.isArray(body.tags) ? body.tags.slice(0, 8).map((t: unknown) => str(t, 30)).filter(Boolean) : [], createdAt: now(), updatedAt: now() };
      await mutate((d) => { d.conversations.push(conv); logActivity(user.id, "chat", "Conversation created"); });
      return json({ conversation: publicConv(conv as Conversation) });
    }
    if (route === "conversations/bulk" && method === "POST") {
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 200).map((x: unknown) => str(x, 80)) : [];
      const action = str(body.action, 20);
      if (!ids.length || !["delete", "archive", "unarchive", "pin", "unpin", "folder"].includes(action)) return err("Select chats and a valid bulk action.");
      let affected = 0;
      await mutate((d) => {
        for (const c of d.conversations) {
          if (c.userId !== user.id || !ids.includes(c.id)) continue;
          affected++;
          if (action === "archive") c.archived = true;
          if (action === "unarchive") c.archived = false;
          if (action === "pin") c.pinned = true;
          if (action === "unpin") c.pinned = false;
          if (action === "folder") c.folder = str(body.folder, 60) || undefined;
          c.updatedAt = now();
        }
        if (action === "delete") d.conversations = d.conversations.filter((c) => !(c.userId === user.id && ids.includes(c.id)));
        logActivity(user.id, "chat", `Bulk ${action} on ${affected} chat(s)`);
      });
      return json({ ok: true, affected });
    }
    const shareConvMatch = route.match(/^conversations\/([\w-]+)\/share$/);
    if (shareConvMatch) {
      const conv = db.conversations.find((c) => c.id === shareConvMatch[1] && c.userId === user.id);
      if (!conv) return err("Conversation not found.", 404);
      if (method === "POST") {
        const token = crypto.randomBytes(24).toString("base64url");
        await mutate(() => { conv.shareTokenHash = sha256(token); conv.shareCreatedAt = now(); logActivity(user.id, "chat", `Shared conversation "${conv.title}"`); });
        return json({ ok: true, token, path: `/share?token=${token}`, shared: true });
      }
      if (method === "DELETE") {
        await mutate(() => { conv.shareTokenHash = undefined; conv.shareCreatedAt = undefined; logActivity(user.id, "chat", `Revoked share link for "${conv.title}"`); });
        return json({ ok: true, shared: false });
      }
      if (method === "GET") return json({ shared: !!conv.shareTokenHash, shareCreatedAt: conv.shareCreatedAt || null });
    }
    const convMatch = route.match(/^conversations\/([\w-]+)$/);
    if (convMatch) {
      const conv = db.conversations.find((c) => c.id === convMatch[1] && c.userId === user.id);
      if (!conv) return err("Conversation not found.", 404);
      if (method === "GET") return json({ conversation: publicConv(conv) });
      if (method === "PATCH") {
        await mutate(() => {
          if (body.title) conv.title = str(body.title, 120);
          if (body.pinned !== undefined) conv.pinned = !!body.pinned;
          if (body.archived !== undefined) conv.archived = !!body.archived;
          if (body.folder !== undefined) conv.folder = str(body.folder, 60) || undefined;
          if (Array.isArray(body.tags)) conv.tags = body.tags.slice(0, 8).map((t: unknown) => str(t, 30)).filter(Boolean);
          conv.updatedAt = now();
        });
        return json({ conversation: publicConv(conv) });
      }
      if (method === "DELETE") { await mutate((d) => { d.conversations = d.conversations.filter((c) => c.id !== conv.id); logActivity(user.id, "chat", `Deleted conversation "${conv.title}"`); }); return json({ ok: true }); }
    }
    const fbMatch = route.match(/^conversations\/([\w-]+)\/feedback$/);
    if (fbMatch && method === "POST") {
      const conv = db.conversations.find((c) => c.id === fbMatch[1] && c.userId === user.id);
      const msg = conv?.messages.find((m) => m.id === body.messageId);
      if (!msg) return err("Message not found.", 404);
      await mutate(() => { msg.feedback = body.value === "down" ? "down" : body.value === "up" ? "up" : undefined; });
      return json({ ok: true, feedback: msg.feedback || null });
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
        if (aiAvailable(user.id) && r.findings.length) {
          try {
            let out = "";
            for await (const chunk of streamOpenRouter({ model: "openrouter/free", apiKey: userApiKey(user.id), geminiKey: userGeminiKey(user.id), temperature: 0.4, maxTokens: 2500, messages: [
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
      if (aiAvailable(user.id)) {
        let out = "";
        const assistLang = resolveLanguage({ message: prompt, userPreference: getSettings(user.id).language }).language;
        for await (const c of streamOpenRouter({ model: routeModel("coding", "medium", getSettings(user.id).defaultModel, assistLang), apiKey: userApiKey(user.id), geminiKey: userGeminiKey(user.id), temperature: 0.4, maxTokens: 8000, messages: [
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
        if (aiAvailable(user.id) && doc.text) {
          let out = "";
          for await (const c of streamOpenRouter({ model: "openrouter/free", apiKey: userApiKey(user.id), geminiKey: userGeminiKey(user.id), temperature: 0.3, maxTokens: 2500, messages: [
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
      if (tool === "image") return json({ error: "Image generation is not configured. It needs an image provider API (IMAGE_PROVIDER_API_KEY — see Integrations). No fake images are shown. Try the Image Prompt Enhancer to craft a production-ready prompt meanwhile.", setup: true }, 501);
      let content = ""; let mode = "basic";
      if (aiAvailable(user.id)) {
        mode = "ai";
        const creativeLang = resolveLanguage({ message: prompt, userPreference: getSettings(user.id).language }).language;
        const system = tool === "image-prompt"
          ? "You are NEXORA's image prompt engineer. Turn the user's idea into ONE production-ready image generation prompt: subject, composition, lighting, lens/camera, style, color palette, mood, detail level, and a short negative prompt. Output the prompt in a code block, then 3 bullet notes on choices. Be specific, never generic."
          : buildCreativePrompt(tool, creativeLang);
        for await (const c of streamOpenRouter({ model: routeModel("creative", "medium", getSettings(user.id).defaultModel, creativeLang), apiKey: userApiKey(user.id), geminiKey: userGeminiKey(user.id), temperature: 0.8, maxTokens: 4000, messages: [
          { role: "system", content: system }, { role: "user", content: prompt },
        ] })) content += c;
        if (!content.trim()) { content = basicCreative(tool, prompt); mode = "basic"; }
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
    if (route === "library") {
      if (method === "GET") return json({ items: db.library.filter((x) => x.userId === user.id),
        folders: [...new Set(db.library.filter((x) => x.userId === user.id && x.folder).map((x) => x.folder as string))].sort() });
      return crud("library", () => ({ kind: str(body.kind, 40) || "note", title: str(body.title, 160) || "Untitled", content: str(body.content, 60000), folder: str(body.folder, 60) || undefined, mime: str(body.mime, 80) || undefined, updatedAt: now() }));
    }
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
      if (method === "PATCH") { await mutate(() => { for (const k of ["name", "description", "status", "color", "title", "content", "text", "kind", "folder"]) if (body[k] !== undefined) item[k] = str(body[k], 60000); item.updatedAt = now(); }); return json({ item }); }
      if (method === "DELETE") { await mutate((d) => { (d[coll] as { id: string }[]) = (d[coll] as { id: string }[]).filter((x) => x.id !== itemMatch[2]); logActivity(user.id, coll, `Deleted ${coll.slice(0, -1)}`); }); return json({ ok: true }); }
    }
    // ---------- prompt library (user templates) ----------
    if (route === "prompts") {
      if (method === "GET") return json({ items: db.prompts.filter((x) => x.userId === user.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
      if (method === "POST") {
        const title = str(body.title, 120).trim(); const prompt = str(body.prompt, 6000).trim();
        if (!title || !prompt) return err("Give the prompt a title and text.");
        const item = { id: uid(), userId: user.id, title, prompt, category: str(body.category, 40) || "Custom", createdAt: now(), updatedAt: now() };
        await mutate((d) => { d.prompts.unshift(item); logActivity(user.id, "library", `Saved prompt "${title}"`); });
        return json({ item });
      }
    }
    const promptMatch = route.match(/^prompts\/([\w-]+)$/);
    if (promptMatch) {
      const item = db.prompts.find((x) => x.id === promptMatch[1] && x.userId === user.id);
      if (!item) return err("Prompt not found.", 404);
      if (method === "PATCH") { await mutate(() => { if (body.title) item.title = str(body.title, 120); if (body.prompt) item.prompt = str(body.prompt, 6000); if (body.category) item.category = str(body.category, 40); item.updatedAt = now(); }); return json({ item }); }
      if (method === "DELETE") { await mutate((d) => { d.prompts = d.prompts.filter((x) => x.id !== item.id); }); return json({ ok: true }); }
    }
    // ---------- research bookmarks ----------
    if (route === "bookmarks") {
      if (method === "GET") return json({ items: db.bookmarks.filter((x) => x.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
      if (method === "POST") {
        const urlB = str(body.url, 1000).trim();
        if (!/^https?:\/\//.test(urlB)) return err("Bookmark needs a valid http(s) URL.");
        const existing = db.bookmarks.find((x) => x.userId === user.id && x.url === urlB);
        if (existing) return json({ item: existing, duplicate: true });
        const item = { id: uid(), userId: user.id, title: str(body.title, 240) || urlB, url: urlB, snippet: str(body.snippet, 800), source: str(body.source, 240), createdAt: now() };
        await mutate((d) => { d.bookmarks.unshift(item); logActivity(user.id, "research", `Bookmarked source: ${item.title.slice(0, 60)}`); });
        return json({ item });
      }
    }
    const bookmarkMatch = route.match(/^bookmarks\/([\w-]+)$/);
    if (bookmarkMatch && method === "DELETE") {
      const before = db.bookmarks.length;
      await mutate((d) => { d.bookmarks = d.bookmarks.filter((x) => !(x.id === bookmarkMatch[1] && x.userId === user.id)); });
      if (loadDB().bookmarks.length === before) return err("Bookmark not found.", 404);
      return json({ ok: true });
    }
    if (route === "tasks" && method === "POST") {
      const title = str(body.title, 200).trim();
      if (!title) return err("Give the task a title.");
      const task = { id: uid(), userId: user.id, kind: "todo", title, status: "pending", result: "", steps: [], notes: str(body.notes, 2000),
        dueAt: str(body.dueAt, 40) || undefined, reminderAt: str(body.reminderAt, 40) || undefined,
        priority: ["low", "normal", "high"].includes(body.priority) ? body.priority : "normal", createdAt: now(), updatedAt: now() };
      await mutate((d) => { d.tasks.unshift(task); logActivity(user.id, "tasks", `Task created: ${title.slice(0, 60)}`); });
      return json({ task });
    }
    const taskMatch = route.match(/^tasks\/([\w-]+)$/);
    if (taskMatch) {
      const task = db.tasks.find((t) => t.id === taskMatch[1] && t.userId === user.id);
      if (!task) return err("Task not found.", 404);
      if (method === "PATCH") {
        await mutate(() => {
          if (body.title) task.title = str(body.title, 200);
          if (body.status && ["pending", "running", "completed", "failed"].includes(body.status)) task.status = body.status;
          if (body.dueAt !== undefined) task.dueAt = str(body.dueAt, 40) || undefined;
          if (body.reminderAt !== undefined) task.reminderAt = str(body.reminderAt, 40) || undefined;
          if (body.priority && ["low", "normal", "high"].includes(body.priority)) task.priority = body.priority;
          if (body.notes !== undefined) task.notes = str(body.notes, 2000);
          task.updatedAt = now();
        });
        return json({ task });
      }
      if (method === "DELETE") { await mutate((d) => { d.tasks = d.tasks.filter((t) => t.id !== task.id); }); return json({ ok: true }); }
    }
    if (route === "tasks" && method === "GET")
      return json({ tasks: db.tasks.filter((t) => t.userId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60) });
    if (route === "activity" && method === "GET")
      return json({ activity: db.activity.filter((a) => a.userId === user.id).slice(0, 80) });

    // ---------- settings / account ----------
    if (route === "settings" && method === "GET") return json({ settings: publicSettings(user.id), user: publicUser(user) });
    if (route === "settings" && method === "PATCH") {
      const s = getSettings(user.id);
      await mutate(() => {
        for (const k of ["density", "motion", "accent", "defaultModel", "customModel", "searchEngine", "displayName", "language", "theme", "fontSize", "responseLength"] as const)
          if (body[k] !== undefined) s[k] = str(body[k], 160);
        if (!["dark", "light", "system"].includes(s.theme)) s.theme = "dark";
        if (!["small", "medium", "large"].includes(s.fontSize)) s.fontSize = "medium";
        if (!["short", "balanced", "detail"].includes(s.responseLength)) s.responseLength = "balanced";
        if (!["emerald", "teal", "violet", "amber", "rose"].includes(s.accent)) s.accent = "emerald";
        if (body.temperature !== undefined) s.temperature = Math.min(2, Math.max(0, Number(body.temperature) || 0.7));
        if (body.browserHeadless !== undefined) s.browserHeadless = !!body.browserHeadless;
        if (body.memoryEnabled !== undefined) s.memoryEnabled = !!body.memoryEnabled;
        if (body.historyEnabled !== undefined) s.historyEnabled = !!body.historyEnabled;
        if (body.notifyTaskReminders !== undefined) s.notifyTaskReminders = !!body.notifyTaskReminders;
        if (body.notifyProduct !== undefined) s.notifyProduct = !!body.notifyProduct;
        if (body.onboardingDone !== undefined) s.onboardingDone = !!body.onboardingDone;
        if (body.displayName) user.name = str(body.displayName, 80);
        logActivity(user.id, "settings", "Settings saved");
      });
      return json({ settings: publicSettings(user.id), user: publicUser(user) });
    }
    // user-supplied OpenRouter key: encrypted at rest, masked, never returned
    if (route === "settings/api-key") {
      if (method === "POST") {
        const key = str(body.key, 300).trim();
        if (key.length < 20 || /\s/.test(key)) return err("That does not look like an API key. Paste the full OpenRouter key.");
        await mutate(() => { getSettings(user.id).apiKeyEnc = encryptSecret(key); logActivity(user.id, "settings", "Personal OpenRouter key saved (encrypted)"); });
        return json({ ok: true, settings: publicSettings(user.id) });
      }
      if (method === "DELETE") {
        await mutate(() => { getSettings(user.id).apiKeyEnc = undefined; logActivity(user.id, "settings", "Personal OpenRouter key removed"); });
        return json({ ok: true, settings: publicSettings(user.id) });
      }
      if (method === "GET") { const ps = publicSettings(user.id); return json({ hasApiKey: ps.hasApiKey, apiKeyMasked: ps.apiKeyMasked }); }
    }
    // user-supplied Gemini key: encrypted at rest, masked, never returned
    if (route === "settings/gemini-key") {
      if (method === "POST") {
        const key = str(body.key, 300).trim();
        if (key.length < 20 || /\s/.test(key)) return err("That does not look like an API key. Paste the full Gemini key.");
        await mutate(() => { getSettings(user.id).geminiKeyEnc = encryptSecret(key); logActivity(user.id, "settings", "Personal Gemini key saved (encrypted)"); });
        return json({ ok: true, settings: publicSettings(user.id) });
      }
      if (method === "DELETE") {
        await mutate(() => { getSettings(user.id).geminiKeyEnc = undefined; logActivity(user.id, "settings", "Personal Gemini key removed"); });
        return json({ ok: true, settings: publicSettings(user.id) });
      }
      if (method === "GET") { const ps = publicSettings(user.id); return json({ hasGeminiKey: ps.hasGeminiKey, geminiKeyMasked: ps.geminiKeyMasked }); }
    }
    if (route === "account/profile" && method === "PATCH") {
      const avatar = body.avatar !== undefined ? str(body.avatar, 400000) : undefined;
      if (avatar && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar)) return err("Avatar must be a PNG, JPEG or WebP image.");
      if (avatar && avatar.length > 280000) return err("Avatar image is too large (about 200 KB max). Choose a smaller image.");
      await mutate(() => {
        if (body.name) user.name = str(body.name, 80);
        if (body.bio !== undefined) user.bio = str(body.bio, 300);
        if (avatar !== undefined) user.avatar = avatar || undefined;
        if (body.name) getSettings(user.id).displayName = user.name;
        logActivity(user.id, "settings", "Profile updated");
      });
      return json({ user: publicUser(user) });
    }
    if (route === "account/email-change" && method === "POST") {
      if (user.guest) return err("Guest workspaces have no account email. Create an account first.");
      const newEmail = str(body.newEmail, 160).trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) return err("Enter a valid new email address.");
      if (newEmail === user.email) return err("That is already your account email.");
      if (!verifyPassword(str(body.password, 200), user.salt, user.passHash)) return err("Password is incorrect.");
      if (db.users.some((u) => u.id !== user.id && !u.guest && u.email === newEmail)) return err("An account with this email already exists.");
      const check = await validateSignupEmail(newEmail);
      if (!check.ok) return err(check.error || "Enter a valid email address.");
      const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
      const r = await requestEmailChange(user, newEmail, origin);
      if (r.cooldownSeconds) return json({ error: `Please wait ${r.cooldownSeconds}s before requesting another code.`, cooldownSeconds: r.cooldownSeconds }, 429);
      return json({ ok: true, sent: r.sent, emailConfigured: r.emailConfigured, message: r.sent ? `Confirmation code sent to ${newEmail}.` : "Email sending is not configured yet, so the code cannot be delivered right now." });
    }
    if (route === "account/email-change/verify" && method === "POST") {
      const r = await confirmEmailChange(user, str(body.code, 12));
      if (!r.ok) return json({ error: r.error, attemptsLeft: r.attemptsLeft, expired: !!r.expired }, 400);
      return json({ ok: true, user: publicUser(loadDB().users.find((u) => u.id === user.id) || user) });
    }
    if (route === "account/usage" && method === "GET") {
      const convs = db.conversations.filter((c) => c.userId === user.id);
      const msgs = convs.flatMap((c) => c.messages);
      return json({ usage: {
        conversations: convs.length,
        messages: msgs.length,
        userMessages: msgs.filter((m) => m.role === "user").length,
        assistantMessages: msgs.filter((m) => m.role === "assistant").length,
        feedbackUp: msgs.filter((m) => m.feedback === "up").length,
        feedbackDown: msgs.filter((m) => m.feedback === "down").length,
        tasks: db.tasks.filter((t) => t.userId === user.id).length,
        researchReports: db.research.filter((r) => r.userId === user.id).length,
        documents: db.documents.filter((d) => d.userId === user.id).length,
        libraryItems: db.library.filter((l) => l.userId === user.id).length,
        memories: db.memories.filter((m) => m.userId === user.id).length,
        projects: db.projects.filter((p) => p.userId === user.id).length,
        bookmarks: db.bookmarks.filter((b) => b.userId === user.id).length,
        activityEvents: db.activity.filter((a) => a.userId === user.id).length,
        accountCreatedAt: user.createdAt,
        lastLoginAt: user.lastLoginAt || null,
      } });
    }
    if (route === "account/login-activity" && method === "GET")
      return json({ events: db.loginEvents.filter((e) => e.userId === user.id).slice(0, 60) });
    if (route === "account/export" && method === "GET") {
      const mine = <T extends { userId: string }>(arr: T[]) => arr.filter((x) => x.userId === user.id);
      return json({
        app: "NEXORA AI", exportedAt: now(), version: 2,
        user: publicUser(user),
        settings: publicSettings(user.id),
        conversations: mine(db.conversations).map((c) => publicConv(c)),
        projects: mine(db.projects), library: mine(db.library), memories: mine(db.memories),
        tasks: mine(db.tasks), research: mine(db.research),
        documents: mine(db.documents).map(({ text, ...d }) => ({ ...d, textPreview: text.slice(0, 2000) })),
        prompts: mine(db.prompts), bookmarks: mine(db.bookmarks),
        activity: mine(db.activity).slice(0, 200),
      });
    }
    if (route === "account/import" && method === "POST") {
      const incoming = Array.isArray(body.conversations) ? body.conversations.slice(0, 200) : null;
      if (!incoming) return err("Import file must contain a conversations array (NEXORA export format).");
      let imported = 0; let messages = 0;
      await mutate((d) => {
        for (const raw of incoming) {
          const c = raw as Record<string, unknown>;
          const msgs = Array.isArray(c.messages) ? c.messages.slice(0, 500) : [];
          const clean = msgs.map((m) => {
            const mm = m as Record<string, unknown>;
            return { id: uid(), role: (mm.role === "assistant" ? "assistant" : "user") as "user" | "assistant",
              content: str(mm.content, 60000), createdAt: str(mm.createdAt, 40) || now(),
              feedback: mm.feedback === "up" || mm.feedback === "down" ? mm.feedback as "up" | "down" : undefined };
          }).filter((m) => m.content);
          if (!clean.length) continue;
          d.conversations.unshift({ id: uid(), userId: user.id, title: str(c.title, 120) || "Imported conversation",
            messages: clean, model: str(c.model, 120) || "openrouter/free", agent: str(c.agent, 40) || "auto",
            folder: str(c.folder, 60) || undefined, tags: Array.isArray(c.tags) ? c.tags.slice(0, 8).map((t: unknown) => str(t, 30)).filter(Boolean) : [],
            pinned: !!c.pinned, archived: !!c.archived,
            createdAt: str(c.createdAt, 40) || now(), updatedAt: str(c.updatedAt, 40) || now() });
          imported++; messages += clean.length;
        }
        logActivity(user.id, "data", `Imported ${imported} conversation(s)`);
      });
      if (!imported) return err("No importable conversations found in that file.");
      return json({ ok: true, imported, messages });
    }
    if (route === "account/delete-history" && method === "POST") {
      let deleted = 0;
      await mutate((d) => {
        deleted = d.conversations.filter((c) => c.userId === user.id).length;
        d.conversations = d.conversations.filter((c) => c.userId !== user.id);
        logActivity(user.id, "data", `Deleted all chat history (${deleted})`);
      });
      return json({ ok: true, deleted });
    }
    if (route === "account/delete" && method === "POST") {
      if (!user.guest && !verifyPassword(str(body.password, 200), user.salt, user.passHash))
        return err("Password is incorrect. Account was not deleted.");
      const uidDel = user.id;
      await mutate((d) => {
        d.users = d.users.filter((u) => u.id !== uidDel);
        d.sessions = d.sessions.filter((x) => x.userId !== uidDel);
        d.conversations = d.conversations.filter((x) => x.userId !== uidDel);
        d.tasks = d.tasks.filter((x) => x.userId !== uidDel);
        d.projects = d.projects.filter((x) => x.userId !== uidDel);
        d.library = d.library.filter((x) => x.userId !== uidDel);
        d.memories = d.memories.filter((x) => x.userId !== uidDel);
        d.research = d.research.filter((x) => x.userId !== uidDel);
        d.documents = d.documents.filter((x) => x.userId !== uidDel);
        d.activity = d.activity.filter((x) => x.userId !== uidDel);
        d.settings = d.settings.filter((x) => x.userId !== uidDel);
        d.verifications = d.verifications.filter((x) => x.userId !== uidDel);
        d.emailLogs = d.emailLogs.filter((x) => x.userId !== uidDel);
        d.prompts = d.prompts.filter((x) => x.userId !== uidDel);
        d.bookmarks = d.bookmarks.filter((x) => x.userId !== uidDel);
        d.loginEvents = d.loginEvents.filter((x) => x.userId !== uidDel);
      });
      try { fs.rmSync(sandboxRoot(uidDel), { recursive: true, force: true }); } catch { /* sandbox may not exist */ }
      return json({ ok: true, message: "Account and all workspace data deleted." }, 200, { "Set-Cookie": clearCookie });
    }
    if (route === "sessions" && method === "GET") {
      const current = currentSessionTokenHash(req);
      return json({ sessions: db.sessions.filter((x) => x.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ tokenHash, ...x }) => ({ ...x, current: tokenHash === current })) });
    }
    const sessionMatch = route.match(/^sessions\/([\w-]+)$/);
    if (sessionMatch && method === "DELETE") {
      const target = db.sessions.find((x) => x.id === sessionMatch[1] && x.userId === user.id);
      if (!target) return err("Session not found.", 404);
      const wasCurrent = target.tokenHash === currentSessionTokenHash(req);
      await mutate((d) => { d.sessions = d.sessions.filter((x) => x.id !== target.id); logActivity(user.id, "auth", "Session revoked"); });
      return json({ ok: true, wasCurrent }, 200, wasCurrent ? { "Set-Cookie": clearCookie } : {});
    }
    if (route === "sessions/revoke-others" && method === "POST") {
      const current = currentSessionTokenHash(req);
      let revoked = 0;
      await mutate((d) => {
        const before = d.sessions.length;
        d.sessions = d.sessions.filter((x) => x.userId !== user.id || x.tokenHash === current);
        revoked = before - d.sessions.length;
        logActivity(user.id, "auth", `Revoked ${revoked} other session(s)`);
      });
      return json({ ok: true, revoked, note: "Other sessions revoked (current session kept)." });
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
      googleConfigured: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      verification: u && !u.guest ? verificationStatus(u) : null });
  }
  if (route === "auth/verify-status" && method === "GET") {
    const u = userFromRequest(req);
    if (!u || u.guest) return err("Sign in required.", 401);
    return json(verificationStatus(u));
  }
  if (method !== "POST") return err("Method not allowed", 405);
  const authBucket: [string, number] =
    route === "auth/login" ? ["auth-login", 30]
    : route === "auth/register" ? ["auth-register", 20]
    : route === "auth/forgot-password" ? ["auth-forgot", 10]
    : route === "auth/reset-password" ? ["auth-reset", 10]
    : route === "auth/change-password" ? ["auth-change", 10]
    : route === "auth/verify-code" ? ["auth-verify", 10]
    : route.startsWith("auth/otp") || route.startsWith("auth/magic") ? ["auth-otp", 20]
    : ["auth", 30];
  if (!rateLimit(req, authBucket[0], authBucket[1])) return err("Too many attempts. Wait a minute.", 429);
  const body = await req.json().catch(() => ({}));
  try {
    if (route === "auth/register") {
      const email = str(body.email, 160).trim().toLowerCase();
      const check = await validateSignupEmail(email);
      if (!check.ok) return err(check.error || "Enter a valid email address.");
      const user = await register(str(body.name, 80), email, str(body.password, 200));
      const token = await createSession(user.id, "Web session", 30, sessionMetaFromRequest(req));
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
      const user = await login(str(body.email, 160), str(body.password, 200), sessionMetaFromRequest(req));
      const remember = body.remember !== false;
      const token = await createSession(user.id, "Web session", remember ? 30 : 1, sessionMetaFromRequest(req));
      return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(token, remember) });
    }
    if (route === "auth/guest") {
      const user = await guestUser();
      const token = await createSession(user.id, "Guest session", 30, sessionMetaFromRequest(req));
      return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(token) });
    }
    if (route === "auth/otp/request") {
      const email = str(body.email, 160).trim().toLowerCase();
      const withinCap = rateLimitKey(`otp:${email}`, 5, 3600_000);
      let sent = false;
      if (withinCap && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
        const r = await requestLoginOtp(email, origin);
        sent = r.sent || !r.issued;
        if (!r.emailConfigured) sent = false;
      }
      return json({ ok: true, sent, emailConfigured: emailConfigured(),
        message: "If an account exists for this email, a 6-digit sign-in code has been sent. It expires in 10 minutes." });
    }
    if (route === "auth/otp/login") {
      const r = await loginWithOtp(str(body.email, 160), str(body.code, 12));
      if (!r.ok || !r.user) return json({ error: r.error, attemptsLeft: r.attemptsLeft, expired: !!r.expired }, 400);
      await recordLoginEvent(r.user.id, r.user.email, "success", "Signed in with email code", sessionMetaFromRequest(req));
      const remember = body.remember !== false;
      const token = await createSession(r.user.id, "Web session", remember ? 30 : 1, sessionMetaFromRequest(req));
      return json({ user: publicUser(r.user) }, 200, { "Set-Cookie": sessionCookie(token, remember) });
    }
    if (route === "auth/magic/request") {
      const email = str(body.email, 160).trim().toLowerCase();
      const withinCap = rateLimitKey(`magic:${email}`, 5, 3600_000);
      let sent = false;
      if (withinCap && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
        const r = await requestMagicLink(email, origin);
        sent = r.sent || !r.issued;
        if (!r.emailConfigured) sent = false;
      }
      return json({ ok: true, sent, emailConfigured: emailConfigured(),
        message: "If an account exists for this email, a single-use sign-in link has been sent. It expires in 10 minutes." });
    }
    if (route === "auth/magic/login") {
      const r = await loginWithMagicToken(str(body.token, 300));
      if (!r.ok || !r.user) return err(r.error || "This sign-in link is invalid or already used.");
      await recordLoginEvent(r.user.id, r.user.email, "success", "Signed in with magic link", sessionMetaFromRequest(req));
      const token = await createSession(r.user.id, "Web session", 30, sessionMetaFromRequest(req));
      return json({ user: publicUser(r.user) }, 200, { "Set-Cookie": sessionCookie(token) });
    }
    if (route === "auth/logout") {
      const u = userFromRequest(req);
      const current = currentSessionTokenHash(req);
      if (u && current) await mutate((d) => { d.sessions = d.sessions.filter((x) => x.tokenHash !== current); });
      return json({ ok: true }, 200, { "Set-Cookie": clearCookie });
    }
  } catch (e) {
    if (e instanceof LockoutError) return json({ error: e.message, lockedSeconds: e.lockedSeconds }, 423);
    return err((e as Error).message, 400);
  }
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
    case "image-prompt":
      return `## Enhanced image prompt (Basic mode template)\n\n\`\`\`\n${topic}, cinematic composition, rule-of-thirds framing, soft directional key light with gentle rim light, 85mm lens look, shallow depth of field, emerald and teal accent palette on deep midnight tones, ultra-detailed textures, photorealistic, 8k\n\`\`\`\n\n**Negative prompt:** blurry, low-res, deformed hands, watermark, text artifacts, oversaturated.\n\n> Structured local template — with an AI model configured (or your own OpenRouter key in Settings) the enhancer writes a fully bespoke prompt. Image generation itself still needs an image provider.`;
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

/** Contextual follow-up chips (deterministic, intent-aware — never fake). */
function followUps(intent: string, message: string): string[] {
  const topic = message.replace(/\s+/g, " ").slice(0, 60);
  switch (intent) {
    case "coding": return ["Explain this code step by step", "Add error handling and tests", "Show a simpler version"];
    case "research": return ["Summarize the key findings", "Compare the top options", "What are the limitations?"];
    case "creative": return ["Make it shorter and punchier", "Give me 3 alternative versions", "Change the tone to friendly"];
    case "technical": return ["Explain with a real-world example", "Go deeper on the details", "Summarize in short"];
    case "browser": return ["Open the first result", "Extract the main details", "Take a screenshot"];
    case "document": return ["Summarize the document", "List the key numbers", "What are the action items?"];
    default: return [`Tell me more about: ${topic}`, "Give me an example", "Summarize in short"];
  }
}

async function chatStream(req: Request, user: User, body: Record<string, unknown>): Promise<Response> {
  const message = str(body.message, 20000).trim();
  if (!message) return err("Message is empty.");
  const db = loadDB();
  const settings = getSettings(user.id);
  const temporary = body.temporary === true || settings.historyEnabled === false;
  const regenerate = body.regenerate === true;
  const editMessageId = str(body.editMessageId, 80);
  let conv = !temporary && body.conversationId
    ? db.conversations.find((c) => c.id === body.conversationId && c.userId === user.id)
    : undefined;
  if (body.conversationId && !temporary && !conv) return err("Conversation not found.", 404);
  if (!conv && !temporary) {
    conv = { id: uid(), userId: user.id, title: message.slice(0, 60), messages: [], model: str(body.model, 120) || settings.defaultModel, agent: str(body.agent, 40) || "auto", createdAt: now(), updatedAt: now() };
    await mutate((d) => d.conversations.unshift(conv!));
  }
  // Edit & resend / regenerate: truncate server-side so history stays truthful.
  let appendUser = true;
  if (conv && editMessageId) {
    const at = conv.messages.findIndex((m) => m.id === editMessageId && m.role === "user");
    if (at < 0) return err("Message to edit was not found.", 404);
    await mutate(() => { conv!.messages = conv!.messages.slice(0, at); conv!.updatedAt = now(); });
  } else if (conv && regenerate) {
    const lastAssistant = [...conv.messages].reverse().findIndex((m) => m.role === "assistant");
    if (lastAssistant < 0) return err("Nothing to regenerate yet.", 400);
    const cut = conv.messages.length - 1 - lastAssistant;
    await mutate(() => { conv!.messages = conv!.messages.slice(0, cut); conv!.updatedAt = now(); });
    appendUser = false;
  }
  const agent = str(body.agent, 40) || conv?.agent || "auto";
  const cls = classify(message);
  const cookieLang = (req.headers.get("cookie") || "").match(/(?:^|;\s*)nexora_lang=([a-z-]+)/)?.[1] || "";
  const lang = resolveLanguage({ message, conversationPreference: conv?.language || cookieLang, userPreference: settings.language || "" });
  const lengthPref = ["short", "balanced", "detail"].includes(str(body.responseLength, 20)) ? str(body.responseLength, 20) : settings.responseLength;
  const length = parseLengthInstruction(message) || (lengthPref === "short" ? "short" : lengthPref === "detail" ? "detail" : null);
  if (lang.preference && conv) {
    const pref = lang.preference;
    await mutate(() => {
      conv!.language = pref;
      if (lang.source === "explicit") settings.language = pref;
    });
  } else if (lang.preference && lang.source === "explicit" && !temporary) {
    await mutate(() => { settings.language = lang.preference!; });
  }
  // Model picker: only real registry models (or the user's custom ID) are honored.
  const requestedModel = str(body.model, 160);
  const validModel = MODELS.some((m) => m.id === requestedModel) || (settings.customModel && requestedModel === settings.customModel)
    ? requestedModel : "";
  const deepThink = body.deepThink === true;
  // Auto web grounding: current/factual questions search even without the
  // toggle (ChatGPT-style); coding/conversational never auto-searches.
  const autoSearch = body.webSearch !== true && needsFreshInfo(message);
  const webSearchOn = body.webSearch === true || autoSearch;
  const images = Array.isArray(body.images)
    ? (body.images as Record<string, unknown>[]).slice(0, 4)
        .map((i) => ({ name: str(i.name, 160) || "image", dataUrl: str(i.dataUrl, 3_000_000) }))
        .filter((i) => /^data:image\/(png|jpeg|webp|gif);base64,/.test(i.dataUrl))
    : [];
  let model = routeModel(cls.intent, deepThink ? "complex" : cls.complexity, validModel || settings.customModel || settings.defaultModel, lang.language);
  if (deepThink && (!validModel || validModel === "openrouter/free")) model = DEEP_THINK_MODEL;
  if (images.length) model = VISION_MODEL;
  // Intent-tuned temperature: composer default (0.7) must not make coding hot.
  const temperature = temperatureFor(cls.intent,
    body.temperature !== undefined ? Number(body.temperature) : settings.temperature);
  const memories = settings.memoryEnabled ? db.memories.filter((m) => m.userId === user.id).slice(0, 12).map((m) => m.text) : [];
  const apiKey = userApiKey(user.id);
  const geminiKey = userGeminiKey(user.id);
  const aiOn = hasAIKey() || hasGeminiKey() || !!apiKey || !!geminiKey;
  // Gemini preferred when configured (unless user picked an OpenRouter model).
  if ((hasGeminiKey() || geminiKey) && (!validModel || validModel === "openrouter/free" || validModel.startsWith("gemini-"))) model = GEMINI_MODEL;

  // @mention context: only the user's own projects/memories, resolved server-side.
  const mentions = (body.mentions || {}) as Record<string, unknown>;
  const mentionContext: string[] = [];
  if (Array.isArray(mentions.projectIds))
    for (const p of db.projects.filter((x) => x.userId === user.id && (mentions.projectIds as string[]).includes(x.id)).slice(0, 4))
      mentionContext.push(`Project "${p.name}" (${p.status}): ${p.description || "no description"}`);
  if (Array.isArray(mentions.memoryIds) && settings.memoryEnabled)
    for (const m of db.memories.filter((x) => x.userId === user.id && (mentions.memoryIds as string[]).includes(x.id)).slice(0, 6))
      mentionContext.push(`Saved memory: ${m.text}`);

  const rememberMatch = message.match(/^(?:please\s+)?remember(?:\s+that)?\s+(.+)/i) || message.match(/^yaad rakho(?:\s+ke)?\s+(.+)/i);

  const userMsg = { id: uid(), role: "user" as const, content: message, createdAt: now() };
  const assistantMsg = { id: uid(), role: "assistant" as const, content: "", createdAt: now(), meta: {} as Record<string, unknown> };
  const clientHistory = temporary && Array.isArray(body.history)
    ? (body.history as Record<string, unknown>[]).slice(-20)
        .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: str(m.content, 8000) }))
        .filter((m) => m.content)
    : null;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => { try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); } catch { /* client gone */ } };
      const meta = { intent: cls.intent, complexity: cls.complexity, language: lang.language, languageSource: lang.source, model, selectedModel: validModel || "openrouter/free", agent, mode: aiOn ? "ai" : "basic", conversationId: conv?.id || null, temporary, deepThink, webSearch: webSearchOn, autoSearch, vision: images.length > 0, temperature, responseLength: lengthPref };
      send({ type: "meta", ...meta });
      let full = "";
      let sources: { title: string; url: string; snippet: string }[] = [];
      try {
        if (webSearchOn) {
          send({ type: "status", text: "Searching the web for fresh sources…" });
          try { sources = (await webSearch(message, 5)).map((s) => ({ title: s.title, url: s.url, snippet: s.snippet })); }
          catch { sources = []; }
        }
        if (rememberMatch) {
          const text = rememberMatch[1].trim().replace(/\.$/, "");
          if (temporary) full = "This is a temporary chat, so I did not save that to memory. Turn off Temporary chat and ask again to save it.";
          else if (!settings.memoryEnabled) full = "Memory is turned off in Settings, so I did not save that. Enable Settings → Memory to let me remember things.";
          else if (/(password|api[_-]?key|secret|token)/i.test(text)) full = "I never store passwords, keys or secrets in memory — that was not saved.";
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
          if (!temporary) {
            const report = { id: uid(), userId: user.id, query: message, depth: "standard", ...r, synthesis: "Extractive synthesis (Basic mode).", createdAt: now() };
            await mutate((d) => { d.research.unshift(report); logActivity(user.id, "research", `Chat research: ${message.slice(0, 70)}`); });
          }
          sources = r.sources.map((s) => ({ title: s.title, url: s.url, snippet: s.snippet }));
          full = `## Research findings\n\n${r.findings.length ? r.findings.map((f) => `- ${f}`).join("\n") : "No directly relevant passage found in readable sources."}\n\n**Limitations:** ${r.limitations}${temporary ? "" : "\n\nFull report saved in **Deep Research**."}`;
          send({ type: "chunk", text: full });
        } else if (agent === "browser" || (agent === "auto" && cls.intent === "browser" && /^(open|browse|go to|visit)/i.test(message))) {
          send({ type: "status", text: "Driving the browser agent…" });
          const headless = process.env.BROWSER_HEADLESS ? process.env.BROWSER_HEADLESS !== "false" : settings.browserHeadless;
          const { result } = await runTask(user.id, message, headless, settings.searchEngine);
          full = `## Browser Agent result\n\n${result}\n\nOpen **Browser Agent** to see the live screenshot, timeline and controls.`;
          send({ type: "chunk", text: full });
        } else if (images.length && !aiOn) {
          full = `I received your image${images.length > 1 ? "s" : ""} (${images.map((i) => i.name).join(", ")}), but visual analysis needs a configured AI model — no OpenRouter key is set on this deployment and you have not added your own key in Settings → API Keys. I will not pretend to see the image. Add a key and ask again, and I will analyze it with the vision model.`;
          send({ type: "chunk", text: full });
        } else if (aiOn) {
          const history = clientHistory || conv!.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
          const docCtx = Array.isArray(body.documentIds) && body.documentIds.length
            ? db.documents.filter((d) => d.userId === user.id && (body.documentIds as string[]).includes(d.id)).map((d) => `Document "${d.name}":\n${d.text.slice(0, 12000)}`).join("\n\n")
            : "";
          const webCtx = sources.length
            ? `Fresh web search results (cite them as [1], [2]… and only claim what they support):\n${sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.snippet}`).join("\n\n")}`
            : webSearchOn ? "Web search was requested but returned no usable results right now — say so honestly if the question needs fresh data." : "";
          const contextBlocks = [docCtx, mentionContext.length ? `User-mentioned context:\n${mentionContext.join("\n")}` : "", webCtx].filter(Boolean).join("\n\n---\n");
          const userContent = images.length
            ? [{ type: "text", text: contextBlocks ? `${contextBlocks}\n\n---\n${message}` : message },
               ...images.map((i) => ({ type: "image_url", image_url: { url: i.dataUrl } }))]
            : contextBlocks ? `${contextBlocks}\n\n---\n${message}` : message;
          const imageEditAsk = images.length > 0 && /(edit|pose|background change|change (the )?(pose|background|clothes|dress)|retouch|pic (edit|change)|tasveer (badlo|change)|photo edit)/i.test(message);
          const systemExtra = (imageEditAsk
            ? "\n\nIMAGE EDIT REQUEST: image editing/generation is NOT configured on this platform — you cannot change the pose/background or edit the attached image, and Creative Studio has no image editing tools. Say this honestly and warmly in the user's language, analyze/describe the image if useful, and offer a detailed edit prompt they can use in an image tool. Never claim the edit was done."
            : images.length ? "\n\nThe user attached an image. Analyze it genuinely: describe what you see and answer their question about it." : "") + (deepThink
            ? "\n\nDEEP THINK MODE: reason carefully and thoroughly before answering. Consider alternatives, edge cases and verification steps. Present a clear structured answer with your reasoning summarized — do not rush to a shallow answer."
            : "");
          for await (const chunk of streamOpenRouter({
            model, apiKey, geminiKey, signal: req.signal, chain: images.length ? VISION_CHAIN : undefined,
            temperature: deepThink ? Math.min(temperature, 0.5) : temperature,
            maxTokens: Math.min(16000, maxTokensFor(cls.intent, cls.complexity, length) + (deepThink ? 4000 : 0)),
            messages: [
              { role: "system", content: buildChatSystemPrompt({ name: user.name, memories, intent: cls.intent, language: lang.language, length, aiConfigured: true }) + systemExtra },
              ...history,
              { role: "user", content: userContent },
            ],
          })) { full += chunk; send({ type: "chunk", text: chunk }); }
          if (!full.trim()) {
            full = lang.source === "explicit" && message.length < 80
              ? languageAck(lang.language)
              : basicAnswer(message, { name: user.name, memories, language: lang.language, providerFailed: true, length });
            send({ type: "chunk", text: full });
          }
        } else {
          const doc = Array.isArray(body.documentIds) && body.documentIds.length
            ? db.documents.find((d) => d.userId === user.id && (body.documentIds as string[]).includes(d.id))
            : undefined;
          if (webSearchOn && sources.length) {
            full = `## Web results for your question\n\n${sources.map((s, i) => `**[${i + 1}] ${s.title}**\n${s.snippet || "No snippet available."}`).join("\n\n")}\n\n> Basic mode: these are real search results with citations below. With an AI model configured I would synthesize a full answer from them.`;
          } else {
            full = basicAnswer(message, { name: user.name, memories, docText: doc?.text, docName: doc?.name, language: lang.language });
            if (mentionContext.length) full += `\n\n> Context you mentioned:\n${mentionContext.map((c) => `> - ${c}`).join("\n")}`;
            if (webSearchOn && !sources.length) full += lang.language === "roman-urdu" ? "\n\n> Note: is waqt web search se koi kaam ka result nahi mila, thodi der baad phir try karo jan." : "\n\n> Note: web search returned no usable results right now.";
          }
          const parts = full.split(/(?<=\s)/);
          for (let i = 0; i < parts.length; i += 6) {
            if (req.signal.aborted) break;
            send({ type: "chunk", text: parts.slice(i, i + 6).join("") });
            await new Promise((r) => setTimeout(r, 12));
          }
        }
        if (sources.length && !full.includes("**Sources**")) {
          const cite = `\n\n**Sources**\n${sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})`).join("\n")}`;
          full += cite;
          send({ type: "chunk", text: cite });
        }
      } catch (e) {
        if ((e as Error).name === "AbortError" || req.signal.aborted) {
          const stopped = lang.language === "roman-urdu" || lang.language === "hinglish" ? "*Jawab rok diya gaya.*" : "*Generation stopped.*";
          full = full.trim() ? `${full}\n\n${stopped}` : stopped;
        } else {
          console.error("[nexora chat]", (e as Error).message);
          if (!full.trim()) {
            full = images.length
              ? (lang.language === "roman-urdu" || lang.language === "hinglish"
                  ? "Jan, is waqt image analyze nahi ho saki — vision model provider ki taraf se masla aya hai. Tumhari image mil gayi thi lekin store nahi hui. Ek dafa phir bhej do, ya chhoti image try karo; main foran dekh kar bata dunga. Aur haan, image edit/pose change abhi is platform par available nahi hai — lekin main image dekh kar tafseel bata sakta hoon aur edit ke liye perfect prompt bana sakta hoon."
                  : lang.language === "urdu"
                    ? "اس وقت تصویر کا تجزیہ نہیں ہو سکا — provider کی طرف سے مسئلہ آیا ہے۔ تصویر مل گئی تھی لیکن محفوظ نہیں ہوئی۔ دوبارہ بھیجیں یا چھوٹی تصویر آزمائیں۔ تصویر میں تبدیلی (pose/background) ابھی اس پلیٹ فارم پر دستیاب نہیں، البتہ میں تصویر دیکھ کر تفصیل اور edit prompt بنا سکتا ہوں۔"
                    : "I couldn't analyze that image right now — the vision provider returned an error. Your image was received but not stored. Please send it again, or try a smaller image. Note: image editing/pose change isn't available on this platform yet, but I can describe the image and write a detailed edit prompt for you.")
              : lang.source === "explicit" && message.length < 80
                ? languageAck(lang.language)
                : basicAnswer(message, { name: user.name, memories, language: lang.language, providerFailed: true, length });
            send({ type: "chunk", text: full });
          } else {
            const note = lang.language === "roman-urdu"
              ? "\n\n> Note: jawab yahin ruk gaya kyunki AI provider ne connection band kar diya. Dobara pooch lein, main wahi se aage barhunga."
              : "\n\n> Note: the reply stopped here because the AI provider dropped the connection. Ask again and I will continue.";
            full += note;
            send({ type: "chunk", text: note });
          }
        }
      }
      const suggestions = followUps(cls.intent, message);
      assistantMsg.content = full;
      assistantMsg.meta = { ...meta, sources, suggestions };
      if (conv && !temporary) {
        await mutate(() => {
          if (appendUser) conv!.messages.push(userMsg);
          conv!.messages.push(assistantMsg);
          conv!.updatedAt = now();
          conv!.model = model;
          if (conv!.messages.length <= 2) conv!.title = message.slice(0, 60);
          logActivity(user.id, "chat", `Chat (${cls.intent})`);
        });
      }
      send({ type: "done", conversationId: conv?.id || null, messageId: assistantMsg.id, userMessageId: appendUser ? userMsg.id : undefined, title: conv?.title, temporary, suggestions, sources });
      try { controller.close(); } catch { /* already closed */ }
    },
  });
  const headers: Record<string, string> = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" };
  if (lang.preference) headers["Set-Cookie"] = `nexora_lang=${lang.preference}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  return new Response(stream, { headers });
}
