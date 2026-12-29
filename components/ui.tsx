"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { X, Loader2, Copy, Check, WrapText, Download } from "lucide-react";
import { parseFence, LANG_LABEL } from "@/lib/code-utils";

/* Toasts */
const ToastCtx = createContext<(msg: string, kind?: "success" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const push = useCallback((msg: string, kind: "success" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`}>{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/* Original NEXORA emblem — animated gradient N with orbit node */
export function Emblem({ size = 40, animated = false }: { size?: number; animated?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="NEXORA AI emblem" className={animated ? "emblem-anim" : ""}>
      <defs>
        <linearGradient id={`nxg-${size}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#20D6A0" /><stop offset=".55" stopColor="#31AFC0" /><stop offset="1" stopColor="#6955E8" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="26" fill="#141619" stroke="rgba(255,255,255,.1)" />
      <path d="M28 74V26l44 48V26" fill="none" stroke={`url(#nxg-${size})`} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="72" cy="26" r="5.5" fill="#20D6A0">
        {animated && <animate attributeName="r" values="5.5;7.5;5.5" dur="2.4s" repeatCount="indefinite" />}
      </circle>
    </svg>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="spin" aria-label="Loading" />;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="modal-scrim" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <h2 style={{ fontSize: 19, fontWeight: 800 }}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      <p>{text}</p>
      {action && <div style={{ marginTop: 18 }}>{action}</div>}
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, right }: { eyebrow: string; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="page-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/* ---------- premium code block: header, copy, line numbers, highlighting ---------- */
const KEYWORDS = new Set(("const let var function return if else for while do switch case break continue new class extends super this import from export default async await try catch finally throw typeof instanceof in of void delete yield static get set interface type enum implements public private protected readonly abstract namespace declare keyof infer is as satisfies " +
  "def print lambda pass with as import from class return if elif else for while try except finally raise yield global nonlocal assert del in is not and or None True False self " +
  "public private protected static final void int long double float boolean char byte short new return if else for while switch case break continue class interface extends implements enum package " +
  "fn mut impl struct trait pub use mod match loop move ref where async await " +
  "func var const type struct interface map chan go defer select switch case default return if else for range package import " +
  "SELECT FROM WHERE INSERT INTO UPDATE DELETE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER LIMIT OFFSET CREATE TABLE VALUES SET AND OR NOT NULL PRIMARY KEY").split(/\s+/));

/** Lightweight safe tokenizer → React nodes (no raw HTML, no heavy deps). */
function highlightLine(line: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\/\/.*$|#.*$|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|(<\/?[A-Za-z][\w.]*|\/>|>)|([A-Za-z_$][\w$]*)(?=\s*\()|\b([A-Z][A-Za-z0-9_$]*)\b|([A-Za-z_$][\w$-]*)(?==)|\b([A-Za-z_$][\w$]*)\b/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const [tok, comment, str, num, tag, fn, type, attr, word] = m;
    let cls = "";
    if (comment) cls = "tok-com";
    else if (str) cls = "tok-str";
    else if (num) cls = "tok-num";
    else if (tag) cls = "tok-tag";
    else if (fn) cls = KEYWORDS.has(fn) ? "tok-kw" : "tok-fn";
    else if (type) cls = "tok-type";
    else if (attr) cls = "tok-attr";
    else if (word) cls = KEYWORDS.has(word) ? "tok-kw" : "";
    out.push(cls ? <span key={`${keyBase}-${i++}`} className={cls}>{tok}</span> : tok);
    last = m.index + tok.length;
    if (comment) break;
  }
  if (last < line.length) out.push(line.slice(last));
  return out.length ? out : [" "];
}

export function CodeBlock({ code, info }: { code: string; info: string }) {
  const [copied, setCopied] = useState(false);
  const [wrap, setWrap] = useState(false);
  const { lang, filename, label } = parseFence(info, code);
  const lines = code.replace(/\n$/, "").split("\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); } catch { /* clipboard unavailable */ }
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };
  const downloadCode = () => {
    const name = filename.split("/").pop() || `nexora-code.${lang || "txt"}`;
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <figure className="codeblock">
      <figcaption className="codeblock-head">
        <span className="code-dots" aria-hidden><i /><i /><i /></span>
        <span className="code-lang">{label}</span>
        {filename && LANG_LABEL[lang] && <span className="code-lang-sub">{LANG_LABEL[lang]}</span>}
        <span className="code-lines">{lines.length} lines</span>
        <span style={{ flex: 1 }} />
        <button className={`code-btn ${wrap ? "on" : ""}`} onClick={() => setWrap(!wrap)} aria-label="Toggle line wrap" title="Toggle wrap"><WrapText size={13} /></button>
        <button className="code-btn" onClick={downloadCode} aria-label="Download code" title="Download"><Download size={13} /></button>
        <button className="code-btn copy" onClick={copy} aria-label="Copy code">
          {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
        </button>
      </figcaption>
      <div className={`code-scroll ${wrap ? "wrap" : ""}`}>
        <table className="code-table"><tbody>
          {lines.map((ln, idx) => (
            <tr key={idx}>
              <td className="code-ln" aria-hidden>{idx + 1}</td>
              <td className="code-src">{highlightLine(ln, `l${idx}`)}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </figure>
  );
}

/* Safe markdown renderer (no raw HTML injection) */
function inline(text: string, keyBase: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) parts.push(<strong key={`${keyBase}-${i++}`}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) parts.push(<code key={`${keyBase}-${i++}`}>{tok.slice(1, -1)}</code>);
    else if (tok.startsWith("[")) {
      const lm = tok.match(/\[([^\]]+)\]\(([^)]+)\)/)!;
      const href = /^https?:\/\//.test(lm[2]) ? lm[2] : "#";
      parts.push(<a key={`${keyBase}-${i++}`} href={href} target="_blank" rel="noreferrer">{lm[1]}</a>);
    } else parts.push(<em key={`${keyBase}-${i++}`}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function Markdown({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0; let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const info = line.slice(3).trim();
      const buf: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++; // closing fence (or EOF while streaming)
      blocks.push(<CodeBlock key={k++} code={buf.join("\n")} info={info} />);
      continue;
    }
    if (/^\|.*\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const head = line.split("|").slice(1, -1).map((c) => c.trim());
      const rows: string[][] = []; i += 2;
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim())); i++; }
      blocks.push(
        <div key={k++} className="md-table-wrap"><table><thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `th${k}-${j}`)}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `td${k}-${ri}-${j}`)}</td>)}</tr>)}</tbody></table></div>
      );
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) { const Tag = `h${h[1].length}` as "h1"; blocks.push(<Tag key={k++}>{inline(h[2], `h${k}`)}</Tag>); i++; continue; }
    if (/^---+$/.test(line.trim())) { blocks.push(<hr key={k++} />); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      blocks.push(<blockquote key={k++}>{buf.map((b, j) => <p key={j}>{inline(b, `bq${k}-${j}`)}</p>)}</blockquote>);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      blocks.push(<ul key={k++}>{items.map((it, j) => <li key={j}>{inline(it, `li${k}-${j}`)}</li>)}</ul>);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+\.\s+/, ""));
      blocks.push(<ol key={k++}>{items.map((it, j) => <li key={j}>{inline(it, `ol${k}-${j}`)}</li>)}</ol>);
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const buf = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|>\s?|\s*[-*]\s|\s*\d+\.\s|\|)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={k++}>{inline(buf.join(" "), `p${k}`)}</p>);
  }
  return <div className="md">{blocks}</div>;
}

export function useClickOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, fn]);
}
export { useRef };
