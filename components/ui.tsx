"use client";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { X, Loader2 } from "lucide-react";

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
      const buf: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++;
      const code = buf.join("\n");
      blocks.push(
        <pre key={k++}><button className="icon-btn" aria-label="Copy code" style={{ position: "absolute", top: 8, right: 8, width: 30, height: 30 }}
          onClick={() => navigator.clipboard?.writeText(code)}>⧉</button><code>{code}</code></pre>
      );
      continue;
    }
    if (/^\|.*\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const head = line.split("|").slice(1, -1).map((c) => c.trim());
      const rows: string[][] = []; i += 2;
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) { rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim())); i++; }
      blocks.push(
        <table key={k++}><thead><tr>{head.map((h, j) => <th key={j}>{inline(h, `th${k}-${j}`)}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j}>{inline(c, `td${k}-${ri}-${j}`)}</td>)}</tr>)}</tbody></table>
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
