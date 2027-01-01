/**
 * NEXORA AI Core — classification, capability routing, provider manager,
 * honest Basic mode. Provider keys live only in server env vars.
 */

import { detectLanguage, type LanguageId } from "./language";
import { maxTokensFor as qualityMaxTokens, shouldContinue, CONTINUE_INSTRUCTION, providerPlan, GEMINI_MODELS, GEMINI_BASE_URL } from "./quality";
export { temperatureFor, needsFreshInfo } from "./quality";

export type Intent = "conversation" | "technical" | "coding" | "research" | "browser" | "document" | "creative" | "complex";
export type { LanguageId };

export { MODELS } from "./registry";

export function classify(text: string): { intent: Intent; complexity: "simple" | "medium" | "complex"; language: LanguageId } {
  const t = text.toLowerCase();
  let intent: Intent = "conversation";
  if (/(https?:\/\/|open (the )?(website|site|page|browser)|browse|go to|visit|click|search (on|in) (google|youtube|the web))/.test(t)) intent = "browser";
  else if (/(research|investigate|compare|sources|latest|news|market|report on|deep dive|find information)/.test(t)) intent = "research";
  else if (/(code|function|bug|debug|error|typescript|javascript|python|react|next\.?js|api|database|sql|algorithm|compile|refactor|program|app banao|website banao|code (likho|do|banao)|ye code)/.test(t)) intent = "coding";
  else if (/(document|pdf|file|csv|spreadsheet|docx|summarize (this|the)|attached)/.test(t)) intent = "document";
  else if (/(write|story|poem|essay|draft|brainstorm|idea|content|blog|script|caption|rewrite|kahani|mazmoon)/.test(t)) intent = "creative";
  else if (/(explain|how does|why does|what is|difference between|architecture|system design|physics|math|calculate|samjhao|samjha do|kya hota hai|kaise kaam|farq|muqabla|compare)/.test(t)) intent = "technical";
  const words = text.split(/\s+/).length;
  const complexity = words > 90 || /(step by step|complete|full|entire|multi|plan|strategy|build|banao|detail|tafseel|all information|sari information|compare|difference)/.test(t)
    ? "complex"
    : words > 25 || intent === "technical" || intent === "coding" ? "medium" : "simple";
  if (complexity === "complex" && intent === "conversation") intent = "complex";
  return { intent, complexity, language: detectLanguage(text).language };
}

/**
 * Capability-aware routing over CURRENT OpenRouter free models
 * (verified against the live /models list 2026-12-29 — the old
 * llama/gemini/qwen/deepseek free IDs no longer exist).
 * - Conversational + Roman Urdu/Urdu/Hindi turns: Gemma 4 31B (Google's
 *   multilingual model — strongest Urdu/Roman Urdu grammar on the free tier).
 * - Coding / complex reasoning: GLM 5.3 (strong coding + reasoning).
 * Every route falls back through FALLBACK_CHAIN ending in openrouter/free,
 * so a stale/rate-limited model can never down the feature.
 */
export const FALLBACK_CHAIN = ["z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "openrouter/free"];

/** Ordered model chain for a primary route: alternate strong free model, then router. */
export function modelChain(primary: string): string[] {
  const alternate = primary === "z-ai/glm-5.3:free" ? "google/gemma-4-31b-it:free" : "z-ai/glm-5.3:free";
  return [...new Set([primary, alternate, "nvidia/nemotron-3-ultra-550b-a55b:free", "openrouter/free"])];
}

export function routeModel(intent: Intent, complexity: string, preferred: string, language: LanguageId = "en"): string {
  if (preferred && preferred !== "openrouter/free") return preferred;
  // Language quality wins over coding specialization except for complex
  // builds: GLM mixes Urdu script into Roman Urdu replies (live-verified),
  // Gemma keeps clean Roman Urdu. Complex coding still goes to GLM.
  if (language === "roman-urdu" || language === "urdu" || language === "hindi" || language === "hinglish") {
    if (intent === "coding" && complexity === "complex") return "z-ai/glm-5.3:free";
    return "google/gemma-4-31b-it:free";
  }
  if (intent === "coding" || complexity === "complex") return "z-ai/glm-5.3:free";
  if (intent === "conversation" || intent === "technical") return "google/gemma-4-31b-it:free";
  return "openrouter/free";
}

export const hasAIKey = () => !!process.env.OPENROUTER_API_KEY;
export const hasGeminiKey = () => !!(process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_2);
export const geminiKeyCount = () => [process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEY_2].filter(Boolean).length;
export const GEMINI_MODEL = GEMINI_MODELS[0];
/** Vision-capable free model (Gemma 4 is multimodal) for image attachments. */
export const VISION_MODEL = "google/gemma-4-31b-it:free";
/** Vision-only fallback chain — never send images to text-only models. */
export const VISION_CHAIN = ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3.5-super-vl:free"];
/** Stronger reasoning route used by the Deep Think toggle. */
export const DEEP_THINK_MODEL = "z-ai/glm-5.3:free";

// System instructions live in lib/prompts.ts (central architecture).

/** Output budget by intent/complexity/length (lib/quality.mjs, unit-tested). */
export function maxTokensFor(intent: Intent, complexity: string, length?: "short" | "detail" | null): number {
  return qualityMaxTokens(intent, complexity, length);
}

/**
 * Stream from OpenRouter with model fallback chain + truncation auto-continue.
 * - Free models are slow: 100s per-attempt timeout (was 45s, which aborted
 *   mid-answer and produced empty replies); a timeout falls through to the
 *   next model instead of killing the reply. Only a user abort propagates.
 * - If the provider stops with finish_reason="length", the answer is
 *   continued seamlessly (max 2 continuations) so code/explanations never
 *   end mid-sentence.
 */
export type ChatMessageInput = { role: string; content: string | { type: string; text?: string; image_url?: { url: string } }[] };
export async function* streamOpenRouter(opts: {
  model: string; messages: ChatMessageInput[]; temperature: number; signal?: AbortSignal; maxTokens?: number; apiKey?: string; geminiKey?: string; chain?: string[];
}): AsyncGenerator<string> {
  const openRouterKey = opts.apiKey || process.env.OPENROUTER_API_KEY;
  const geminiKeyBySlot: Record<string, string | undefined> = {
    user: opts.geminiKey,
    env1: process.env.GEMINI_API_KEY,
    env2: process.env.GEMINI_API_KEY_2,
  };
  const geminiSlots = ["user", "env1", "env2"].filter((s) => geminiKeyBySlot[s]);
  if (!openRouterKey && !geminiSlots.length) throw new Error("No AI provider key is configured");
  const plan = providerPlan({
    geminiKeys: geminiSlots, openRouterKey, model: opts.model,
    visionChain: opts.chain, openRouterChain: modelChain(opts.model),
  });
  let lastErr = "";
  let messages = opts.messages;
  let produced = "";
  for (let continuation = 0; ; continuation++) {
    let finishReason: string | null = null;
    let gotThisRound = false;
    for (const attempt of plan) {
      const model = attempt.model;
      const firstToken = new AbortController();
      const firstTokenTimer = setTimeout(() => { if (!gotThisRound) firstToken.abort(); }, 25000);
      try {
        const timeout = AbortSignal.timeout(100000);
        const isGemini = attempt.provider === "gemini";
        const res = await fetch(isGemini ? GEMINI_BASE_URL : "https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${isGemini ? geminiKeyBySlot[attempt.keySlot || "env1"] : openRouterKey}`,
            // New-format Google keys (AQ. prefix) authenticate via x-goog-api-key.
            ...(isGemini ? { "x-goog-api-key": geminiKeyBySlot[attempt.keySlot || "env1"] as string } : {
              "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://nexora-ai.vercel.app",
              "X-Title": "NEXORA AI",
            }),
          },
          body: JSON.stringify({ model, messages, temperature: opts.temperature, stream: true, max_tokens: opts.maxTokens ?? 6000 }),
          signal: AbortSignal.any([timeout, firstToken.signal, ...(opts.signal ? [opts.signal] : [])]),
        });
        if (!res.ok || !res.body) { clearTimeout(firstTokenTimer); lastErr = `Provider returned ${res.status}`; continue; }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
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
              const choice = j.choices?.[0];
              if (choice?.finish_reason) finishReason = choice.finish_reason;
              const raw = choice?.delta?.content;
              const delta = typeof raw === "string" ? raw
                : Array.isArray(raw) ? raw.map((part: { text?: string }) => part?.text || "").join("") : "";
              if (delta) { gotThisRound = true; produced += delta; yield delta; }
            } catch { /* partial frame */ }
          }
        }
        clearTimeout(firstTokenTimer);
        if (gotThisRound) break;
        lastErr = "Provider returned an empty response";
      } catch (e) {
        clearTimeout(firstTokenTimer);
        if (opts.signal?.aborted) throw e; // user pressed Stop
        lastErr = (e as Error).name === "TimeoutError" || (e as Error).name === "AbortError"
          ? "Provider timed out" : (e as Error).message;
        if (gotThisRound) break; // partial answer already streamed; keep it
      }
    }
    if (!gotThisRound) {
      if (produced) return; // keep partial rather than erroring over it
      throw new Error(`AI provider unavailable (${lastErr}). Check the OpenRouter key and model in Integrations.`);
    }
    if (!shouldContinue(finishReason, continuation)) return;
    messages = [...opts.messages, { role: "assistant", content: produced }, { role: "user", content: CONTINUE_INSTRUCTION }];
  }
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

/** Natural acknowledgement when the user sets/changes reply language. */
export function languageAck(language: LanguageId): string {
  switch (language) {
    case "roman-urdu":
    case "hinglish":
      return "Ji bilkul, ab main aap se Roman Urdu mein baat karunga. Aap mujh se kuch bhi pooch sakte hain — coding, research, ya koi aam sawal. Bataiye, kya madad chahiye?";
    case "urdu":
      return "جی بالکل، اب میں آپ سے اردو میں بات کروں گا۔ آپ مجھ سے کچھ بھی پوچھ سکتے ہیں — کوڈنگ، تحقیق، یا کوئی عام سوال۔ بتائیے، کیا مدد چاہیے؟";
    case "hindi":
      return "जी बिल्कुल, अब मैं आपसे हिंदी में बात करूँगा। आप मुझसे कुछ भी पूछ सकते हैं — कोडिंग, रिसर्च, या कोई सामान्य सवाल। बताइए, क्या मदद चाहिए?";
    default:
      return "Of course, I'll reply in English from now on. Ask me anything — coding, research, or a general question. How can I help?";
  }
}

export interface BasicContext { name: string; memories: string[]; docText?: string; docName?: string; language?: LanguageId; providerFailed?: boolean; length?: "short" | "detail" | null; }

/** Natural capability summary per language — real modules only, correct grammar. */
export function capabilitiesText(language: LanguageId, name = ""): string {
  switch (language) {
    case "roman-urdu":
    case "hinglish":
      return `Main **NEXORA AI** hoon aur main sirf chat nahi karta, asal kaam bhi kar sakta hoon:\n\n- **AI Chat** — main aap ke sawalon ke jawab de sakta hoon, mushkil topics ko asaan alfaaz mein samjha sakta hoon aur code bhi likh sakta hoon.\n- **Browser Agent** — main asal browser chala kar websites khol sakta hoon, search kar sakta hoon, click kar sakta hoon aur screenshot le sakta hoon.\n- **Deep Research** — main web par search karke asal sources parh sakta hoon aur citations ke saath report bana sakta hoon.\n- **Coding Agent** — main files edit kar sakta hoon, bugs fix karne mein madad kar sakta hoon aur tests chala sakta hoon.\n- **Document Intelligence** — main PDF, DOCX aur CSV files ko parh kar un ka khulasa aur sawalon ke jawab de sakta hoon.\n- **Creative Studio** — main draft likh sakta hoon, text behtar bana sakta hoon aur naye ideas de sakta hoon.\n- **Projects, Library aur Memory** — main aap ke projects, files aur pasandeeda settings yaad rakh sakta hoon.\n\nEk sach ye bhi hai ke image generation abhi configured nahi hai, is liye main tasveer banane ka dawa nahi karunga. Batain, pehle kya karna hai?`;
    case "urdu":
      return `میں **NEXORA AI** ہوں اور میں صرف بات چیت نہیں کرتا، اصل کام بھی کر سکتا ہوں:\n\n- **AI Chat** — میں آپ کے سوالات کے جواب دے سکتا ہوں، مشکل موضوعات آسان الفاظ میں سمجھا سکتا ہوں اور کوڈ بھی لکھ سکتا ہوں۔\n- **Browser Agent** — میں اصل براؤزر چلا کر ویب سائٹس کھول سکتا ہوں، تلاش کر سکتا ہوں اور اسکرین شاٹ لے سکتا ہوں۔\n- **Deep Research** — میں ویب پر تلاش کر کے اصل ذرائع پڑھ سکتا ہوں اور حوالوں کے ساتھ رپورٹ بنا سکتا ہوں۔\n- **Coding Agent** — میں فائلیں تبدیل کر سکتا ہوں، خرابیاں دور کرنے میں مدد کر سکتا ہوں اور ٹیسٹ چلا سکتا ہوں۔\n- **Document Intelligence** — میں PDF، DOCX اور CSV فائلیں پڑھ کر ان کا خلاصہ اور سوالات کے جواب دے سکتا ہوں۔\n- **Creative Studio** — میں مسودہ لکھ سکتا ہوں، متن بہتر بنا سکتا ہوں اور نئے خیالات دے سکتا ہوں۔\n- **Projects، Library اور Memory** — میں آپ کے منصوبے، فائلیں اور پسند یاد رکھ سکتا ہوں۔\n\nایک سچ یہ بھی ہے کہ تصویر بنانے کی سہولت ابھی منسلک نہیں ہے، اس لیے میں اس کا دعویٰ نہیں کروں گا۔ بتائیں، پہلے کیا کرنا ہے؟`;
    case "hindi":
      return `मैं **NEXORA AI** हूँ और मैं सिर्फ़ बातचीत नहीं करता, असली काम भी कर सकता हूँ:\n\n- **AI Chat** — मैं आपके सवालों के जवाब दे सकता हूँ, कठिन विषय आसान शब्दों में समझा सकता हूँ और कोड भी लिख सकता हूँ।\n- **Browser Agent** — मैं असली ब्राउज़र चलाकर वेबसाइट खोल सकता हूँ, खोज सकता हूँ और स्क्रीनशॉट ले सकता हूँ।\n- **Deep Research** — मैं वेब पर खोजकर असली स्रोत पढ़ सकता हूँ और संदर्भों के साथ रिपोर्ट बना सकता हूँ।\n- **Coding Agent** — मैं फ़ाइलें बदल सकता हूँ, ग़लतियाँ ठीक करने में मदद कर सकता हूँ और टेस्ट चला सकता हूँ।\n- **Document Intelligence** — मैं PDF, DOCX और CSV फ़ाइलें पढ़कर उनका सारांश और सवालों के जवाब दे सकता हूँ।\n- **Creative Studio** — मैं ड्राफ़्ट लिख सकता हूँ, टेक्स्ट बेहतर बना सकता हूँ और नए विचार दे सकता हूँ।\n- **Projects, Library और Memory** — मैं आपके प्रोजेक्ट, फ़ाइलें और पसंद याद रख सकता हूँ।\n\nएक सच यह भी है कि इमेज जनरेशन अभी जुड़ा नहीं है, इसलिए मैं उसका दावा नहीं करूँगा। बताइए, पहले क्या करना है?`;
    default:
      return `I'm **NEXORA AI**, and I don't just chat — I can do real work:\n\n- **AI Chat** — I can answer questions, explain hard topics clearly and write complete code.\n- **Browser Agent** — I can drive a real browser: open sites, search, click and capture screenshots.\n- **Deep Research** — I can search the web, read real sources and build cited reports.\n- **Coding Agent** — I can edit files, help fix bugs and run tests in a sandbox.\n- **Document Intelligence** — I can read PDF, DOCX and CSV files, summarize them and answer questions.\n- **Creative Studio** — I can draft, rewrite and brainstorm content.\n- **Projects, Library and Memory** — I can keep your projects, files and preferences saved.\n\nOne honest limit: image generation isn't configured yet, so I won't claim to create images. What would you like to do first?`;
  }
}

/** Honest local intelligence. Never pretends to be a hosted model. */
export function basicAnswer(text: string, ctx: BasicContext): string {
  const t = text.trim();
  const low = t.toLowerCase();
  const cls = classify(t);
  const language: LanguageId = ctx.language || cls.language;
  const urdu = language === "roman-urdu" || language === "hinglish";
  const basicNote = ctx.providerFailed
    ? (urdu
        ? "\n\n> Note: AI provider is waqt masroof hai, is liye ye jawab local core se diya hai. Thodi der baad dobara pooch lein to poora AI jawab mil jayega."
        : language === "urdu"
          ? "\n\n> نوٹ: AI provider اس وقت مصروف ہے، اس لیے یہ جواب مقامی نظام سے دیا ہے۔ تھوڑی دیر بعد دوبارہ پوچھیں تو مکمل AI جواب مل جائے گا۔"
          : "\n\n> Note: the AI provider is busy right now, so this answer came from the local core. Ask again in a moment for the full AI reply.")
    : urdu
      ? "\n\n> **Basic mode:** aam AI chat ke liye OpenRouter API key chahiye (Integrations mein setup guide mojood hai). Browser Agent, Research, Documents, Coding workspace aur Memory abhi bhi asal mein kaam karte hain."
      : language === "urdu"
        ? "\n\n> **Basic mode:** عام AI گفتگو کے لیے OpenRouter API key درکار ہے۔ Browser Agent، Research، Documents، Coding workspace اور Memory اب بھی اصل میں کام کرتے ہیں۔"
        : "\n\n> **Basic mode:** general AI chat needs the OpenRouter API key (setup guide in Integrations). Browser Agent, Research, Documents, the Coding workspace and Memory already work for real.";

  const math = tryMath(t);
  if (math !== null) return `**${math}**`;

  if (/(what can you do|your features|capabilities|kya kar sakte|kya kya kar|tum kya|aap kya|کیا کر سکتے|क्या कर सकते)/.test(low))
    return capabilitiesText(language, ctx.name) + basicNote;

  if (/^(hi|hello|hey|salam|assalam|aoa)\b/.test(low) || /^(السلام|नमस्ते)/.test(t))
    return urdu || /salam|assalam/.test(low)
      ? `${/\bjan\b|\bjanu\b/.test(low) ? "Hi jan" : /salam|assalam/.test(low) ? "Wa alaikum assalam" : "Hi"}, kaise ho? Main **NEXORA AI** hoon.\n\nSawal poochna ho, code likhwana ho, Browser Agent se website khulwani ho ya document ka khulasa chahiye ho — bas bol do, main kar deta hoon. Kya karna hai jan?${basicNote}`
      : language === "urdu"
        ? `وعلیکم السلام، ${ctx.name}۔ میں **NEXORA AI** ہوں۔ آپ مجھ سے سوال پوچھ سکتے ہیں، کوڈ لکھوا سکتے ہیں، Browser Agent سے ویب سائٹ کھلوا سکتے ہیں یا دستاویز کا خلاصہ لے سکتے ہیں۔ بتائیں، کیا کرنا ہے؟${basicNote}`
        : `Hello ${ctx.name}, I'm **NEXORA AI** — Intelligence Beyond Boundaries.\n\nYou can ask me questions, get complete code written, drive the Browser Agent, run Deep Research with real sources, or attach a document for analysis. What would you like to do?${basicNote}`;

  if (/(what do you remember|my memory|meri memory|kya yaad)/.test(low))
    return ctx.memories.length
      ? (urdu
          ? `## Mujhe aap ke baare mein ye yaad hai\n\n${ctx.memories.map((m) => `- ${m}`).join("\n")}\n\nAap ye sab **Settings → Memory** mein kabhi bhi dekh, badal ya delete kar sakte hain.`
          : `## What I remember about you\n\n${ctx.memories.map((m) => `- ${m}`).join("\n")}\n\nYou can review, edit or delete these anytime in **Settings → Memory**.`)
      : (urdu
          ? `Abhi tak maine aap ki koi baat yaad nahi rakhi. Aap "remember that ..." likhein to main wo baat mehfooz kar lunga, aur us par poora control aap ke paas rahega.`
          : `I don't have any saved memories for you yet. Say **"remember that ..."** and I'll store it — you control it fully in Settings → Memory.`);

  if (/(what time|current time|date today|aaj ki date|kitne baje)/.test(low)) {
    const d = new Date();
    return urdu
      ? `Server ka waqt is waqt **${d.toUTCString()}** hai. Aap ke device ka local waqt oopar wali bar mein nazar aa raha hai.`
      : `Server time: **${d.toUTCString()}**\n\nYour device clock in the top bar shows your local time.`;
  }

  if (ctx.docText) {
    const sentences = ctx.docText.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).filter((s) => s.length > 30);
    const words = low.split(/\W+/).filter((w) => w.length > 3);
    const scored = sentences.map((s) => ({ s, score: words.filter((w) => s.toLowerCase().includes(w)).length })).sort((a, b) => b.score - a.score);
    const top = scored.filter((x) => x.score > 0).slice(0, 4);
    if (top.length) return urdu
      ? `**${ctx.docName || "aap ki document"}** mein se mutaliqa hissa ye hai:\n\n${top.map((x) => `> ${x.s.trim()}`).join("\n\n")}${basicNote}`
      : `From **${ctx.docName || "your document"}** (extractive answer, Basic mode):\n\n${top.map((x) => `> ${x.s.trim()}`).join("\n\n")}${basicNote}`;
    return urdu
      ? `Maine **${ctx.docName || "aap ki document"}** parh li hai, lekin is sawal se mutaliqa koi hissa nahi mila. Doosray alfaaz se pooch kar dekhein, ya Document Intelligence mein poora khulasa dekh lein.${basicNote}`
      : `I searched **${ctx.docName || "your document"}** but found no passage matching that question. Try different keywords, or open Document Intelligence for the full summary.${basicNote}`;
  }

  for (const [k, v] of Object.entries(CODING_NOTES)) if (low.includes(k)) return v + basicNote;

  if (cls.intent === "research")
    return urdu
      ? `Ye research wala kaam hai. **Deep Research** kholein, main live web par search karke asal sources parhunga aur citations ke saath report bana dunga. Ye Basic mode mein bhi poori tarah kaam karta hai.${basicNote}`
      : `That's a research task. Open **Deep Research** and I'll search the live web, read real sources and build a cited report — that works fully in Basic mode.${basicNote}`;
  if (cls.intent === "browser")
    return urdu
      ? `Ye browser wala kaam hai. **Browser Agent** kholein, main asal Chromium session chala kar plan, screenshots aur approval gates ke saath ye kaam kar dunga.${basicNote}`
      : `That's a browser task. Open **Browser Agent** and I'll drive a real Chromium session with a visible plan, screenshots and approval gates.${basicNote}`;
  if (cls.intent === "coding")
    return urdu
      ? `Main is par **Coding Agent** workspace mein kaam kar sakta hoon — asal files, apply karne se pehle diff preview, aur tests ke liye mehfooz terminal. Free-form code likhne aur samjhane ke liye OpenRouter key se poora model khul jata hai.${basicNote}`
      : `I can work on that in the **Coding Agent** workspace — real files, diff preview before applying, and an allowlisted terminal for tests. For free-form code generation, the OpenRouter key unlocks the full model.${basicNote}`;
  if (cls.intent === "creative")
    return urdu
      ? `**Creative Studio** kholein, wahan draft, rewrite aur brainstorm ke tools mojood hain. Basic mode mein ye structured local templates use karte hain; OpenRouter key ke saath ye poori AI generation ban jati hai.${basicNote}`
      : `Open **Creative Studio** for drafting, rewriting and brainstorming tools. In Basic mode those use structured local templates; with the OpenRouter key they become full AI generation.${basicNote}`;

  if (ctx.length === "short")
    return urdu
      ? `Main AI chat, coding, Browser Agent, Deep Research, document analysis aur creative kaam kar sakta hoon. Image generation abhi available nahi hai.${ctx.providerFailed ? " (AI provider is waqt masroof hai, ye mukhtasar jawab local core se hai.)" : ""}`
      : language === "urdu"
        ? `میں AI chat، coding، Browser Agent، Deep Research، دستاویز کا تجزیہ اور تخلیقی کام کر سکتا ہوں۔ تصویر بنانے کی سہولت ابھی دستیاب نہیں ہے۔`
        : `I can handle AI chat, coding, the Browser Agent, Deep Research, document analysis and creative work. Image generation isn't available yet.${ctx.providerFailed ? " (The AI provider is busy; this short answer came from the local core.)" : ""}`;

  return urdu
    ? `Samajh gaya. Is sawal ka mukammal AI jawab dene ke liye mujhe OpenRouter model chahiye, jo abhi configured nahi hai, aur main jhoota jawab nahi dunga.\n\nTab tak main ye asal kaam kar sakta hoon: Browser Agent chala sakta hoon, Deep Research se asal sources ke saath report bana sakta hoon, document parh kar khulasa de sakta hoon, Coding workspace mein files par kaam kar sakta hoon, hisaab kar sakta hoon (maslan "calculate 45*12+7") aur aap ki baatein yaad rakh sakta hoon.${basicNote}`
    : language === "urdu"
      ? `سمجھ گیا۔ اس سوال کا مکمل AI جواب دینے کے لیے مجھے OpenRouter model درکار ہے جو ابھی منسلک نہیں ہے، اور میں جھوٹا جواب نہیں دوں گا۔ تب تک میں Browser Agent، Deep Research، دستاویز کا تجزیہ، Coding workspace، حساب کتاب اور Memory کا اصل کام کر سکتا ہوں۔${basicNote}`
      : `Understood. A full AI answer needs the OpenRouter model, which isn't configured yet, and I won't fake one.\n\nMeanwhile I can do real work right now: drive the Browser Agent, run Deep Research with real sources, analyze documents, work in the coding workspace, calculate (try "calculate 45*12+7"), and remember things for you.${basicNote}`;
}
