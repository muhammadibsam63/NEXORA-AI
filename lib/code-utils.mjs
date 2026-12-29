/**
 * Code fence parsing + language detection for NEXORA code blocks.
 * Pure functions — unit-tested in tests/smoke.mjs.
 */

export const LANG_LABEL = {
  ts: "TypeScript", tsx: "TSX", js: "JavaScript", jsx: "JSX", mjs: "JavaScript", cjs: "JavaScript",
  py: "Python", css: "CSS", html: "HTML", json: "JSON", bash: "Bash", sh: "Shell", zsh: "Shell",
  sql: "SQL", md: "Markdown", java: "Java", c: "C", cpp: "C++", cs: "C#", go: "Go", rs: "Rust",
  php: "PHP", rb: "Ruby", yml: "YAML", yaml: "YAML", env: "Env", text: "Text", "": "Code",
  python: "Python", javascript: "JavaScript", typescript: "TypeScript", shell: "Shell", plaintext: "Text",
};

const EXT_LANG = {
  ts: "ts", tsx: "tsx", js: "js", jsx: "jsx", mjs: "js", cjs: "js", py: "py", css: "css",
  html: "html", htm: "html", json: "json", sh: "bash", bash: "bash", sql: "sql", md: "md",
  java: "java", c: "c", cpp: "cpp", cs: "cs", go: "go", rs: "rs", php: "php", rb: "rb",
  yml: "yaml", yaml: "yaml",
};

/** Heuristic language detection for unlabeled fences. Returns a lang key or "". */
export function detectLanguage(code) {
  const s = String(code || "").trim();
  if (!s) return "";
  if (/^[{[]/.test(s)) {
    try { JSON.parse(s); return "json"; } catch { /* not json */ }
  }
  if (/^<!doctype html|^<html[\s>]|^<div[\s>]|^<section[\s>]|^<body[\s>]/i.test(s)) return "html";
  if (/^#!\/.*\b(bash|sh|zsh)\b/.test(s) || /^\$\s+\w+/m.test(s) ||
      /^(npm|npx|yarn|pnpm|cd|mkdir|git|docker|pip|python3?|node|curl|wget|sudo|apt|brew)\s/m.test(s) ||
      /^export\s+[A-Z_][A-Z0-9_]*=/m.test(s)) return "bash";
  if (/\b(SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE TABLE)\b/i.test(s) && /\b(FROM|WHERE|VALUES|SET)\b/i.test(s)) return "sql";
  if (/^\s*(def|class|import|from|print|if __name__)\b/m.test(s) && /:\s*$/m.test(s) &&
      !/\b(const|let|function)\b/.test(s)) return "py";
  if (/\b(def|elif|lambda|self\.)\b/.test(s)) return "py";
  if (/^[.#]?[\w-]+\s*\{[^}]*:[^}]*\}/m.test(s) && !/\b(function|const|return)\b/.test(s)) return "css";
  if (/\b(interface|type\s+\w+\s*=|:\s*(string|number|boolean|React\.|Promise<)|as const|enum\s+\w+)/.test(s)) {
    return /<[A-Z][\w.]*[\s/>]|className=/.test(s) ? "tsx" : "ts";
  }
  if (/className=|useState|useEffect|=>\s*\(?\s*</.test(s)) return "tsx";
  if (/\b(const|let|var|function|=>|console\.log|require\(|module\.exports)\b/.test(s)) return "js";
  if (/^#{1,3}\s+\w/m.test(s) && /\n[-*]\s/.test(s)) return "md";
  return "";
}

/**
 * Parse a fence info string: ```tsx, ```tsx:components/App.tsx,
 * ```tsx title="App.tsx", ```components/App.tsx, or unlabeled.
 * Returns { lang, filename, label }.
 */
export function parseFence(info, code) {
  const raw = String(info || "").trim();
  let lang = "";
  let filename = "";
  const colon = raw.match(/^([a-z0-9+#-]+):(\S+)$/i);
  const titleM = raw.match(/^([a-z0-9+#-]*)\s+title="?([^"\s]+)"?/i);
  if (colon) {
    lang = colon[1].toLowerCase();
    filename = colon[2];
  } else if (titleM && titleM[2]) {
    lang = (titleM[1] || "").toLowerCase();
    filename = titleM[2];
  } else if (raw.includes("/") || /\.[a-z]{1,5}$/i.test(raw)) {
    filename = raw;
    lang = EXT_LANG[raw.split(".").pop().toLowerCase()] || "";
  } else if (raw) {
    lang = raw.split(/\s+/)[0].toLowerCase();
  }
  if (!lang) lang = detectLanguage(code);
  if (!filename && lang && EXT_LANG[lang] === undefined && LANG_LABEL[lang] === undefined) {
    // unknown fence word — treat as plain code, keep the word as label source
    return { lang: "", filename: "", label: raw };
  }
  const label = filename || LANG_LABEL[lang] || "Code";
  return { lang, filename, label };
}
