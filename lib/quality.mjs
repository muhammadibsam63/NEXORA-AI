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
