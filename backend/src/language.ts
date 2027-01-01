// @ts-nocheck — ported 1:1 from lib/*.mjs
/**
 * NEXORA language engine — pure, unit-testable.
 * Detects English / Roman Urdu / Urdu script / Hindi / Hinglish / other,
 * parses EXPLICIT language instructions (which always win over detection),
 * and resolves the persistent per-conversation language preference.
 *
 * Muhammad's usage note: "english roman mein bat kro" means Roman-script
 * Urdu (Roman Urdu) — never English, never Urdu script.
 */

export const LANGUAGES = ["en", "roman-urdu", "urdu", "hindi", "hinglish", "other"];

const URDU_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
const DEVANAGARI = /[\u0900-\u097F]/g;

// Roman Urdu markers (Urdu grammar words written in Latin script).
const ROMAN_URDU = [
  "kya", "hai", "hain", "mujhe", "mera", "meri", "mere", "karo", "krdo", "kar do",
  "batao", "btao", "chahiye", "kaise", "kyun", "kyu", "nahi", "nhi", "acha", "theek",
  "jan", "yr", "yaar", "karna", "likho", "banao", "samjhao", "samjha", "bata", "batain",
  "aap", "tum", "yeh", "ye", "woh", "wo", "aur", "lekin", "magar", "phir", "abhi",
  "kab", "kahan", "kitna", "kitni", "ho gaya", "ho gya", "kar raha", "kr raha",
  "sakte", "sakta", "sakti", "hoga", "hogi", "wala", "wali", "mein", "main hoon",
  "faide", "nuksan", "masla", "kaam", "baat", "bat", "kro", "kr", "do na", "please bata",
];
// Roman Hindi / Hinglish markers (distinct from Urdu where possible).
const HINGLISH = [
  "kripya", "dhanyavaad", "dhanyawad", "shukriya nahi", "kaise ho", "kya haal",
  "matlab", "samajh gaya", "samajh gya", "bhai", "arre", "accha", "theek hai na",
  "karna hai", "chahiye tha", "bol", "sun", "dekh", "chal", "ruk", "jaldi",
];

function countHits(text, markers) {
  let hits = 0;
  for (const m of markers) {
    const re = new RegExp(`(^|[^a-z])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`, "i");
    if (re.test(text)) hits++;
  }
  return hits;
}

/** Detect the language a message is written in. Returns {language, confidence}. */
export function detectLanguage(text) {
  const t = ` ${String(text || "").toLowerCase()} `;
  const letters = (t.match(/[a-z\u0600-\u06FF\u0900-\u097F]/gi) || []).length || 1;
  const urduScript = (t.match(URDU_SCRIPT) || []).length;
  const devanagari = (t.match(DEVANAGARI) || []).length;
  if (urduScript / letters > 0.25) return { language: "urdu", confidence: 0.98 };
  if (devanagari / letters > 0.25) return { language: "hindi", confidence: 0.98 };

  const urduHits = countHits(t, ROMAN_URDU);
  const hindiHits = countHits(t, HINGLISH);
  const words = t.trim().split(/\s+/).filter(Boolean).length || 1;
  // Roman Urdu naturally contains English technical terms — density, not purity.
  if (urduHits >= 2 || (urduHits >= 1 && words <= 6)) {
    if (hindiHits > urduHits + 1) return { language: "hinglish", confidence: 0.7 };
    return { language: "roman-urdu", confidence: Math.min(0.95, 0.55 + urduHits * 0.12) };
  }
  if (hindiHits >= 2) return { language: "hinglish", confidence: 0.65 };
  // Other Latin-script languages: common function words that are not English.
  if (/\b(bonjour|merci|gracias|hola|danke|ciao|obrigado|selam|merhaba)\b/.test(t))
    return { language: "other", confidence: 0.6 };
  return { language: "en", confidence: urduHits === 0 ? 0.9 : 0.55 };
}

/**
 * Parse an explicit language instruction. Returns a language id or null.
 * Explicit instructions ALWAYS win over detection and stored preference.
 */
export function parseLanguageInstruction(text) {
  const t = String(text || "").toLowerCase();
  // Roman Urdu first — "english roman" is Roman Urdu in Muhammad's usage.
  if (/\broman\s*(urdu|english)?\b/.test(t) && /(roman|urdu)/.test(t) &&
      /(roman\s*urdu|english\s*roman|roman\s*english|roman\s*(mein|me|main)\b|roman\s*(mein|me)\s*(bat|baat|jawab|samjhao|likho))/.test(t))
    return "roman-urdu";
  if (/\broman urdu\b/.test(t)) return "roman-urdu";
  // Urdu script (explicit script request, or "urdu mein ..." without "roman").
  if (/urdu\s*script|script\s*mein|اردو/.test(t)) return "urdu";
  if (/\burdu\s+(mein|me|main)\b/.test(t) && !/roman/.test(t)) return "urdu";
  if (/\b(in|mein|me)\s+urdu\b/.test(t) && !/roman/.test(t)) return "urdu";
  // Hindi / Hinglish.
  if (/\bhinglish\b/.test(t)) return "hinglish";
  if (/\bhindi\s+(mein|me|main)\b|\bin hindi\b/.test(t)) return "hindi";
  // English (only when roman/urdu not involved).
  if (/\bin english\b|\benglish\s+(mein|me|main|please)\b|explain.*\benglish\b|speak english|talk in english/.test(t) && !/roman/.test(t))
    return "en";
  return null;
}

/** Length instruction: "short" | "detail" | null. */
export function parseLengthInstruction(text) {
  const t = String(text || "").toLowerCase();
  if (/\b(short|brief|concise|mukhtasar|chhota|chota)\b.*\b(answer|jawab|batao|mein|me|do|please)?\b/.test(t) &&
      /(short|brief|concise|mukhtasar)/.test(t)) return "short";
  if (/(detail|detailed|tafseel|vistar|gehrai)/.test(t) && /(detail|tafseel|samjhao|batao|explain|mein|me)/.test(t)) return "detail";
  return null;
}

/**
 * Resolve the effective reply language for this turn.
 * Priority: explicit instruction > stored conversation preference >
 * user default setting > detected language.
 * Returns { language, preference, source } where `preference` is the value
 * to persist on the conversation (null = leave unchanged).
 */
export function resolveLanguage({ message, conversationPreference = "", userPreference = "" }) {
  const explicit = parseLanguageInstruction(message);
  if (explicit) return { language: explicit, preference: explicit, source: "explicit" };
  if (conversationPreference && LANGUAGES.includes(conversationPreference))
    return { language: conversationPreference, preference: null, source: "conversation" };
  if (userPreference && LANGUAGES.includes(userPreference))
    return { language: userPreference, preference: null, source: "user-default" };
  const detected = detectLanguage(message);
  // A confidently detected non-English language becomes the conversation
  // preference so follow-ups stay consistent without re-asking.
  const preference = detected.language !== "en" && detected.confidence >= 0.7 ? detected.language : null;
  return { language: detected.language, preference, source: "detected" };
}

export const LANGUAGE_LABELS = {
  en: "English",
  "roman-urdu": "Roman Urdu",
  urdu: "Urdu (script)",
  hindi: "Hindi",
  hinglish: "Hinglish",
  other: "the user's language",
};

export type LanguageId = string;
