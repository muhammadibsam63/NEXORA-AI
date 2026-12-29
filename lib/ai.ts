/**
 * NEXORA AI Core — classification, capability routing, provider manager,
 * honest Basic mode. Provider keys live only in server env vars.
 */

export type Intent = "conversation" | "technical" | "coding" | "research" | "browser" | "document" | "creative" | "complex";

export { MODELS } from "./registry";

export function classify(text: string): { intent: Intent; complexity: "simple" | "medium" | "complex"; language: "en" | "roman-urdu" } {
  const t = text.toLowerCase();
  const romanUrdu = /\b(kya|hai|hain|mujhe|mera|meri|karo|krdo|batao|chahiye|kaise|kyun|nahi|acha|theek|jan|bro|yr|karna|likho|banao|samjhao)\b/.test(t);
  let intent: Intent = "conversation";
  if (/(https?:\/\/|open (the )?(website|site|page|browser)|browse|go to|visit|click|search (on|in) (google|youtube|the web))/.test(t)) intent = "browser";
  else if (/(research|investigate|compare|sources|latest|news|market|report on|deep dive|find information)/.test(t)) intent = "research";
  else if (/(code|function|bug|debug|error|typescript|javascript|python|react|next\.?js|api|database|sql|algorithm|compile|refactor|program)/.test(t)) intent = "coding";
  else if (/(document|pdf|file|csv|spreadsheet|docx|summarize (this|the)|attached)/.test(t)) intent = "document";
  else if (/(write|story|poem|essay|draft|brainstorm|idea|content|blog|script|caption|rewrite)/.test(t)) intent = "creative";
  else if (/(explain|how does|why does|what is|difference between|architecture|system design|physics|math|calculate)/.test(t)) intent = "technical";
  const words = text.split(/\s+/).length;
  const complexity = words > 90 || /(step by step|complete|full|entire|multi|plan|strategy|build)/.test(t) ? "complex" : words > 30 ? "medium" : "simple";
  if (complexity === "complex" && intent === "conversation") intent = "complex";
  return { intent, complexity, language: romanUrdu ? "roman-urdu" : "en" };
}

export function routeModel(intent: Intent, complexity: string, preferred: string): string {
  if (preferred && preferred !== "openrouter/free") return preferred;
  if (intent === "coding") return "qwen/qwen-2.5-coder-32b-instruct:free";
  if (complexity === "complex") return "deepseek/deepseek-r1:free";
  return "openrouter/free";
}

export const hasAIKey = () => !!process.env.OPENROUTER_API_KEY;

export function systemPrompt(opts: { name: string; memories: string[]; intent: Intent; language: string }) {
  return [
    "You are NEXORA AI — Intelligence Beyond Boundaries. A premium, precise AI assistant and autonomous agent, working at the standard of a senior/staff engineer and expert generalist.",
    "CORE STANDARD: correctness, relevance, clarity and completeness. Never invent facts, sources, APIs, or completed actions. State uncertainty and limits honestly. No filler, no generic padding, no repeating the question back.",
    "DEPTH MATCHING: simple questions get short, direct answers. Complex, coding, build or 'complete/full/god-level' requests get the complete solution — never a fragment, stub, or 'rest is similar' when full work was asked for.",
    "CODING STANDARD: when code is requested, deliver complete, runnable code. For multi-file work go file by file, each file in its own fenced code block labelled with its path (```tsx:components/Example.tsx). Include imports, types, error/loading/empty states, and the exact run/install commands. Explain key decisions briefly after the code, note edge cases and how to verify/test. Never use placeholder comments like '// your code here' in place of requested logic. If a requirement is ambiguous, make the sensible professional choice, state it in one line, and keep building.",
    "STRUCTURE: use markdown headings, lists and tables for complex answers. Lead with the result or direct answer, then detail. End build answers with a short 'How to run / verify' and honest 'Limits / next steps' when relevant.",
    "RESEARCH HONESTY: distinguish verified facts from uncertain information; never fabricate citations or links.",
    opts.language === "roman-urdu"
      ? "The user is writing in Roman Urdu. Reply naturally in Roman Urdu (code, commands and technical terms stay in English). Match their energy: complete, god-level delivery, explained simply."
      : "Reply in clear English unless the user writes another language; then match their language.",
    `User name: ${opts.name}. Request type: ${opts.intent}.`,
    opts.memories.length ? `Relevant saved memory (user-approved):\n${opts.memories.map((m) => `- ${m}`).join("\n")}` : "",
  ].filter(Boolean).join("\n");
}

/** Output budget by intent/complexity so long code is never truncated early. */
export function maxTokensFor(intent: Intent, complexity: string): number {
  if (intent === "coding" || intent === "complex") return 8000;
  if (complexity === "complex") return 6000;
  if (complexity === "medium" || intent === "research" || intent === "creative" || intent === "technical") return 3500;
  return 1500;
}

/** Stream from OpenRouter with fallback chain. Yields text chunks. */
export async function* streamOpenRouter(opts: {
  model: string; messages: { role: string; content: string }[]; temperature: number; signal?: AbortSignal; maxTokens?: number;
}): AsyncGenerator<string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not configured");
  const chain = [...new Set([opts.model, "openrouter/free"])];
  let lastErr = "";
  for (const model of chain) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://nexora-ai.vercel.app",
          "X-Title": "NEXORA AI",
        },
        body: JSON.stringify({ model, messages: opts.messages, temperature: opts.temperature, stream: true, max_tokens: opts.maxTokens ?? 3500 }),
        signal: opts.signal,
      });
      if (!res.ok || !res.body) { lastErr = `Provider returned ${res.status}`; continue; }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = ""; let got = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const line of lines) {
          const s = line.trim();
          if (!s.startsWith("data:")) continue;
          const data = s.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const j = JSON.parse(data);
            const delta = j.choices?.[0]?.delta?.content;
            if (delta) { got = true; yield delta; }
          } catch { /* partial frame */ }
        }
      }
      if (got) return;
      lastErr = "Provider returned an empty response";
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      lastErr = (e as Error).message;
    }
  }
  throw new Error(`AI provider unavailable (${lastErr}). Check the OpenRouter key and model in Integrations.`);
}

/** Safe arithmetic evaluator for Basic mode (no eval). */
export function tryMath(text: string): number | null {
  const expr = text.replace(/^(calculate|compute|what is|solve|hisab karo|kitna hota hai)\s*/i, "").replace(/[?=]/g, "").trim();
  if (!/^[\d\s+\-*/().%]+$/.test(expr) || !/\d/.test(expr) || !/[+\-*/%]/.test(expr)) return null;
  const tokens: string[] = expr.match(/\d+(?:\.\d+)?|[+\-*/()%]/g) || [];
  if (!tokens.length) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  function parseExpr(): number { let v = parseTerm(); while (peek() === "+" || peek() === "-") { const op = tokens[pos++]; const r = parseTerm(); v = op === "+" ? v + r : v - r; } return v; }
  function parseTerm(): number { let v = parseFactor(); while (peek() === "*" || peek() === "/" || peek() === "%") { const op = tokens[pos++]; const r = parseFactor(); v = op === "*" ? v * r : op === "/" ? v / r : v % r; } return v; }
  function parseFactor(): number {
    const t = tokens[pos++];
    if (t === "(") { const v = parseExpr(); pos++; return v; }
    if (t === "-") return -parseFactor();
    const n = parseFloat(t);
    if (Number.isNaN(n)) throw new Error("bad");
    return n;
  }
  try { const v = parseExpr(); return pos === tokens.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

const CODING_NOTES: Record<string, string> = {
  "useeffect": "**useEffect** runs side effects after render in React.\n\n```tsx\nuseEffect(() => {\n  const id = setInterval(tick, 1000);\n  return () => clearInterval(id); // cleanup\n}, [dependency]);\n```\n\n- Empty deps `[]` → run once on mount.\n- Always return cleanup for timers, listeners and subscriptions.\n- Fetching: guard with an `AbortController` to avoid setting state after unmount.",
  "async": "**async/await** is syntax over Promises.\n\n```js\nasync function load() {\n  try {\n    const res = await fetch('/api/data');\n    if (!res.ok) throw new Error(res.status);\n    return await res.json();\n  } catch (e) { console.error(e); }\n}\n```\n\nRun independent calls in parallel with `Promise.all`.",
  "closure": "A **closure** is a function that remembers variables from its outer scope.\n\n```js\nfunction counter() {\n  let n = 0;\n  return () => ++n;\n}\nconst inc = counter();\ninc(); // 1\ninc(); // 2\n```",
  "flexbox": "**Flexbox** lays items along one axis.\n\n```css\n.row { display:flex; gap:16px; align-items:center; justify-content:space-between; }\n```\n\nUse Grid for two-dimensional layouts, Flexbox for one-dimensional rows/columns.",
};

export interface BasicContext { name: string; memories: string[]; docText?: string; docName?: string; }

/** Honest local intelligence. Never pretends to be a hosted model. */
export function basicAnswer(text: string, ctx: BasicContext): string {
  const t = text.trim();
  const low = t.toLowerCase();
  const cls = classify(t);
  const urdu = cls.language === "roman-urdu";
  const basicNote = urdu
    ? "\n\n> **Basic mode:** general AI chat ke liye OpenRouter API key chahiye (Integrations mein setup guide hai). Browser Agent, Research, Documents, Coding workspace aur Memory abhi bhi real kaam karte hain."
    : "\n\n> **Basic mode:** general AI chat needs the OpenRouter API key (setup guide in Integrations). Browser Agent, Research, Documents, the Coding workspace and Memory already work for real.";

  const math = tryMath(t);
  if (math !== null) return `**${math}**\n\nCalculated locally by the NEXORA core.${urdu ? "" : ""}`;

  if (/^(hi|hello|hey|salam|assalam|aoa)\b/.test(low))
    return urdu || /salam|assalam/.test(low)
      ? `Wa alaikum assalam, ${ctx.name}. Main **NEXORA AI** hoon — Intelligence Beyond Boundaries.\n\nMain abhi ye real kaam kar sakta hoon:\n- **Browser Agent** — website kholna, search, click, screenshot\n- **Deep Research** — real sources ke saath report\n- **Document Intelligence** — PDF/DOCX/CSV analyze karna\n- **Coding Agent** — files edit + tests run karna\n- **Memory** — "remember that ..." likho, main yaad rakhunga${basicNote}`
      : `Hello ${ctx.name}, I'm **NEXORA AI** — Intelligence Beyond Boundaries.\n\nRight now I can do real work in:\n- **Browser Agent** — open sites, search, click, screenshot\n- **Deep Research** — grounded reports with real sources\n- **Document Intelligence** — analyze PDF/DOCX/CSV/XLSX\n- **Coding Agent** — edit files and run tests in a sandbox\n- **Memory** — say "remember that ..." and I'll keep it${basicNote}`;

  if (/(what can you do|your features|capabilities|help me|kya kar sakte)/.test(low))
    return `## NEXORA capabilities\n\n| Module | What it does |\n|---|---|\n| AI Chat | Conversation with classification + model routing |\n| Browser Agent | Real Chromium automation with approvals |\n| Deep Research | Web search, source reading, cited reports |\n| Coding Agent | Sandboxed editor, diffs, allowlisted terminal |\n| Document Intelligence | PDF/DOCX/CSV/XLSX/TXT analysis + Q&A |\n| Creative Studio | Drafting, rewriting, brainstorming |\n| Memory | User-controlled saved preferences |\n\nTry: *"research the best laptops under $800"*, *"open example.com"*, or attach a document.${basicNote}`;

  if (/(what do you remember|my memory|meri memory|kya yaad)/.test(low))
    return ctx.memories.length
      ? `## What I remember about you\n\n${ctx.memories.map((m) => `- ${m}`).join("\n")}\n\nYou can review, edit or delete these anytime in **Settings → Memory** or the Memory panel.`
      : `I don't have any saved memories for you yet. Say **"remember that ..."** and I'll store it — you control it fully in Settings → Memory.`;

  if (/(what time|current time|date today|aaj ki date|kitne baje)/.test(low)) {
    const d = new Date();
    return `Server time: **${d.toUTCString()}**\n\nYour device clock in the top bar shows your local time.`;
  }

  if (ctx.docText) {
    const sentences = ctx.docText.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter((s) => s.length > 30);
    const words = low.split(/\W+/).filter((w) => w.length > 3);
    const scored = sentences.map((s) => ({ s, score: words.filter((w) => s.toLowerCase().includes(w)).length })).sort((a, b) => b.score - a.score);
    const top = scored.filter((x) => x.score > 0).slice(0, 4);
    if (top.length) return `From **${ctx.docName || "your document"}** (extractive answer, Basic mode):\n\n${top.map((x) => `> ${x.s.trim()}`).join("\n\n")}${basicNote}`;
    return `I searched **${ctx.docName || "your document"}** but found no passage matching that question. Try different keywords, or open Document Intelligence for the full summary.${basicNote}`;
  }

  for (const [k, v] of Object.entries(CODING_NOTES)) if (low.includes(k)) return v + basicNote;

  if (cls.intent === "research")
    return `That's a research task. Open **Deep Research** (or set the agent selector to Research) and I'll search the live web, read real sources and build a cited report — that works fully in Basic mode.${basicNote}`;
  if (cls.intent === "browser")
    return `That's a browser task. Open **Browser Agent** (or set the agent selector to Browser) and I'll drive a real Chromium session with a visible plan, screenshots and approval gates.${basicNote}`;
  if (cls.intent === "coding")
    return `I can work on that in the **Coding Agent** workspace — real files, diff preview before applying, and an allowlisted terminal for tests. For free-form code generation and explanation, the OpenRouter key unlocks the full model.${basicNote}`;
  if (cls.intent === "creative")
    return `Open **Creative Studio** for drafting, rewriting and brainstorming tools. In Basic mode those use structured local templates; with the OpenRouter key they become full AI generation.${basicNote}`;

  return urdu
    ? `Samajh gaya — ye **${cls.intent}** type ki request hai (${cls.complexity} complexity). Is sawal ka full AI jawab dene ke liye mujhe OpenRouter model chahiye, jo abhi configured nahi hai. Main fake jawab nahi dunga.\n\nTab tak main ye real kaam kar sakta hoon: Browser Agent, Deep Research (real sources), Document analysis, Coding workspace, calculations (maslan "calculate 45*12+7"), aur Memory.${basicNote}`
    : `Understood — classified as a **${cls.intent}** request (${cls.complexity} complexity). A full AI answer needs the OpenRouter model, which isn't configured yet, and I won't fake one.\n\nMeanwhile I can do real work right now: Browser Agent, Deep Research with real sources, document analysis, the coding workspace, calculations (try "calculate 45*12+7"), and memory.${basicNote}`;
}
