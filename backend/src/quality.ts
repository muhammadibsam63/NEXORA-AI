// @ts-nocheck — ported 1:1 from lib/*.mjs
/**
 * Round 7 answer-quality helpers (pure, unit-tested).
 * Generation parameters, fresh-info detection and truncation handling.
 */

/** Output budget: generous so answers/code never truncate mid-way. */
export function maxTokensFor(intent, complexity, length) {
  if (length === "short") return 600;
  if (intent === "coding" || intent === "complex") return 12000;
  if (complexity === "complex" || length === "detail") return 9000;
  if (complexity === "medium" || intent === "research" || intent === "creative" || intent === "technical") return 6000;
  return 3000;
}

/**
 * Temperature tuned per task. The composer always sends a value (default
 * 0.7), which previously forced coding answers to run hot and sloppy.
 * User creativity is honored for conversation/creative, but capped for
 * precision work (coding/technical/research) where heat = wrong answers.
 */
export function temperatureFor(intent, requested) {
  const req = typeof requested === "number" && Number.isFinite(requested)
    ? Math.min(2, Math.max(0, requested)) : null;
  switch (intent) {
    case "coding": return req === null ? 0.2 : Math.min(req, 0.35);
    case "technical": return req === null ? 0.35 : Math.min(req, 0.5);
    case "research": return req === null ? 0.3 : Math.min(req, 0.45);
    case "complex": return req === null ? 0.4 : Math.min(req, 0.55);
    case "creative": return req === null ? 0.85 : req;
    case "document": return req === null ? 0.3 : Math.min(req, 0.5);
    default: return req === null ? 0.55 : req;
  }
}

/**
 * Does this question need fresh web grounding? Current events, prices,
 * versions/releases, "latest/today/now" facts — English + Roman Urdu.
 * Simple/conversational/coding questions must NOT trigger search.
 */
export function needsFreshInfo(text) {
  const t = (text || "").toLowerCase();
  if (!t.trim()) return false;
  // Pure coding/debug/conversation never auto-searches.
  if (/(fix (this|the|my) code|ye code|is code|debug|refactor|write (a|the) (function|component|code)|code (likho|do|banao))/.test(t)) return false;
  return /(latest|newest|current(ly)?|today|tonight|this (week|month|year)|recent(ly)?|news|breaking|price of|how much (is|does)|exchange rate|stock|weather|forecast|release date|new version|version of|who is the (current|new)|election|score|match result|abhi|aaj|taaza|taza|naya version|latest version|qeemat|price kya|rate kya|mausam|khabar|news kya)/.test(t);
}

/** Should a truncated (finish_reason=length) stream auto-continue? */
export function shouldContinue(finishReason, continuationsDone) {
  return finishReason === "length" && continuationsDone < 2;
}

export const CONTINUE_INSTRUCTION =
  "Continue your previous answer exactly where it stopped. Do not repeat anything already written, do not restart, do not add a preamble — just continue the text/code seamlessly and finish it completely.";

/** Turn a natural question into a keyword search query (engines choke on filler). */
export function searchQueryFor(text) {
  const stop = new Set(["what","is","the","a","an","of","and","or","are","was","were","how","why","when","where","who","which","do","does","did","can","could","please","tell","me","about","main","its","it","in","on","for","to","kya","hai","hain","ka","ki","ke","mujhe","batao","batain","samjhao"]);
  const words = (text || "").replace(/[?!]+/g, " ").replace(/\.(?=\s|$)/g, " ").split(/\s+/).filter(Boolean)
    .filter((w) => !stop.has(w.toLowerCase()));
  return (words.length ? words.join(" ") : text || "").slice(0, 140);
}

/** Drop search results sharing no meaningful keyword with the query. */
export function relevantSources(sources, query) {
  const keys = (query || "").toLowerCase().split(/[^a-z0-9.+#]+/)
    .filter((w) => w.length > 2 && !["latest","current","today","news","version","price","what","the"].includes(w));
  if (!keys.length) return sources;
  const kept = sources.filter((s) => {
    const hay = `${s.title || ""} ${s.snippet || ""} ${s.url || ""}`.toLowerCase();
    const hits = keys.filter((k) => hay.includes(k));
    return hits.some((k) => /[.+#0-9]/.test(k)) || hits.length >= 2;
  });
  return kept;
}

/** Gemini models (verified Dec 2026: 2.5 series retired; 3.8 Flash is current). */
export const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

/**
 * Provider attempt plan: Gemini first when a key exists (chat/coding/vision),
 * OpenRouter free chain as fallback. Explicit OpenRouter model selection is
 * honored first, with Gemini as its fallback.
 */
export function providerPlan({ geminiKey, geminiKeys, openRouterKey, model, visionChain, openRouterChain }: any) {
  const plan = [];
  const explicitOpenRouter = !visionChain?.length && model && model !== "openrouter/free" && !model.startsWith("gemini-");
  // Key rotation: each Gemini key slot tries the primary model before the
  // next key, so a 429/quota/auth failure on key 1 falls to key 2 fast.
  const slots = geminiKeys?.length ? geminiKeys : geminiKey ? ["primary"] : [];
  const gemini = GEMINI_MODELS.flatMap((m) => slots.map((slot) => ({ provider: "gemini", model: m, keySlot: slot })));
  const orChain = (visionChain?.length ? visionChain : openRouterChain || [model || "openrouter/free"])
    .map((m) => ({ provider: "openrouter", model: m }));
  if (explicitOpenRouter) plan.push(...orChain, ...gemini);
  else plan.push(...gemini, ...(openRouterKey ? orChain : []));
  return plan;
}
