// @ts-nocheck — ported 1:1 from lib/*.mjs
/**
 * Search-engine + anti-bot block detection helpers (pure, unit-tested).
 * Plain .mjs so tests/smoke.mjs can import the exact production logic.
 */

export const SEARCH_ENGINES = ["bing", "duckduckgo"];

export function normalizeEngine(engine) {
  return engine === "duckduckgo" ? "duckduckgo" : "bing";
}

export function otherEngine(engine) {
  return normalizeEngine(engine) === "bing" ? "duckduckgo" : "bing";
}

export function engineLabel(engine) {
  return normalizeEngine(engine) === "bing" ? "Bing" : "DuckDuckGo";
}

export function searchUrl(engine, query) {
  const q = encodeURIComponent(query);
  return normalizeEngine(engine) === "bing"
    ? `https://www.bing.com/search?q=${q}`
    : `https://duckduckgo.com/?q=${q}`;
}

const URL_BLOCK_PATTERNS = [
  /duckduckgo\.com\/static-pages\/home-error/i,
  /\/418(\.html)?([/?#]|$)/i,
  /(captcha|challenge|blocked|access-denied|bot-check)/i,
];

const TEXT_BLOCK_PATTERNS = [
  /unexpected error\.?\s*please try again/i,
  /unusual traffic/i,
  /are you a robot/i,
  /verify (that )?you are (a )?human/i,
  /complete the captcha/i,
  /access denied/i,
  /\b403 forbidden\b/i,
  /\b418\b.*\b(teapot|error)\b/i,
  /temporarily blocked/i,
  /request (was )?blocked/i,
  /bot detection/i,
  /automated (queries|requests|traffic)/i,
  /our systems have detected/i,
];

/**
 * Returns a human-readable block reason, or null if the page looks like a
 * real result/content page. Checks final URL, title and observed text.
 */
export function detectBlock(url, title, observation) {
  const u = url || "";
  const text = `${title || ""}\n${observation || ""}`;
  for (const p of URL_BLOCK_PATTERNS) {
    if (p.test(u)) return `the site served an anti-bot/error page (${u.split("?")[0]})`;
  }
  for (const p of TEXT_BLOCK_PATTERNS) {
    const m = text.match(p);
    if (m) return `the page shows a block/error message ("${m[0].slice(0, 60)}")`;
  }
  return null;
}
