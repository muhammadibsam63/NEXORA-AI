"use client";
import React, { useRef, useState } from "react";
import { ArrowUp, Square, Paperclip, Wrench, ChevronDown, X, FileText, Globe, Search, Code2, Palette, MessageSquare, Sparkles, Check } from "lucide-react";
import { api } from "@/lib/client";
import { useToast, useClickOutside } from "./ui";

export const MODEL_OPTIONS = [
  { id: "openrouter/free", label: "Auto · Free Router" },
  { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B" },
  { id: "google/gemini-2.0-flash-exp:free", label: "Gemini 2.0 Flash" },
  { id: "deepseek/deepseek-r1:free", label: "DeepSeek R1" },
  { id: "qwen/qwen-2.5-coder-32b-instruct:free", label: "Qwen Coder 32B" },
];
export const AGENTS = [
  { id: "auto", label: "Auto Agent", icon: Sparkles, hint: "NEXORA routes automatically" },
  { id: "chat", label: "AI Chat", icon: MessageSquare, hint: "Conversation & reasoning" },
  { id: "browser", label: "Browser Agent", icon: Globe, hint: "Drive a real browser" },
  { id: "research", label: "Deep Research", icon: Search, hint: "Cited web research" },
  { id: "coding", label: "Coding Agent", icon: Code2, hint: "Code help & workspace" },
  { id: "creative", label: "Creative Studio", icon: Palette, hint: "Writing & ideas" },
];

export interface Attachment { id: string; name: string; }

export function Composer(props: {
  placeholder?: string; autoFocus?: boolean; busy?: boolean;
  model: string; setModel: (m: string) => void;
  agent: string; setAgent: (a: string) => void;
  attachments: Attachment[]; setAttachments: (a: Attachment[]) => void;
  onSend: (text: string) => void; onStop?: () => void; initialText?: string;
}) {
  const [text, setText] = useState(props.initialText || "");
  const [menu, setMenu] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  useClickOutside(wrapRef, () => setMenu(null));

  const grow = () => {
    const ta = taRef.current;
    if (ta) { ta.style.height = "auto"; ta.style.height = Math.min(200, ta.scrollHeight) + "px"; }
  };
  const send = () => {
    const t = text.trim();
    if (!t || props.busy) return;
    setText(""); requestAnimationFrame(grow);
    props.onSend(t);
  };
  const upload = async (files: FileList | File[]) => {
    setUploading(true);
    try {
      const added: Attachment[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        const form = new FormData(); form.append("file", f);
        const r = await api<{ document: { id: string; name: string } }>("documents", { form });
        added.push({ id: r.document.id, name: r.document.name });
      }
      props.setAttachments([...props.attachments, ...added]);
      toast(`${added.length} file(s) attached and analyzed`);
    } catch (e) { toast((e as Error).message, "error"); }
    setUploading(false);
  };

  const agentLabel = AGENTS.find((a) => a.id === props.agent)?.label || "Auto Agent";
  const modelLabel = MODEL_OPTIONS.find((m) => m.id === props.model)?.label || props.model;

  return (
    <div ref={wrapRef} className={`composer ${drag ? "drag" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}>
      {props.attachments.length > 0 && (
        <div className="attach-row">
          {props.attachments.map((a) => (
            <span key={a.id} className="attach-chip"><FileText size={13} />{a.name}
              <button aria-label={`Remove ${a.name}`} onClick={() => props.setAttachments(props.attachments.filter((x) => x.id !== a.id))}><X size={13} /></button>
            </span>
          ))}
        </div>
      )}
      <textarea ref={taRef} value={text} autoFocus={props.autoFocus} rows={2}
        placeholder={props.placeholder || "Ask NEXORA anything — or give it a task to execute…"}
        aria-label="Message NEXORA AI"
        onChange={(e) => { setText(e.target.value); grow(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
          if (e.key === "Escape") { setMenu(null); (e.target as HTMLTextAreaElement).blur(); }
        }} />
      <div className="composer-bar">
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "attach" ? null : "attach")} aria-haspopup="menu" aria-expanded={menu === "attach"}>
            <Paperclip size={15} /><span className="t">{uploading ? "Analyzing…" : "Attach"}</span>
          </button>
          {menu === "attach" && (
            <div className="dropdown" style={{ bottom: "calc(100% + 8px)", left: 0 }} role="menu">
              <div className="dd-head">ATTACH & ANALYZE</div>
              <button onClick={() => { setMenu(null); fileRef.current?.click(); }}><FileText size={15} /> Document (PDF, DOCX, CSV, XLSX, TXT)</button>
              <button onClick={() => { setMenu(null); fileRef.current?.click(); }}><Paperclip size={15} /> Image (metadata + vision when configured)</button>
            </div>
          )}
        </div>
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "tools" ? null : "tools")} aria-haspopup="menu" aria-expanded={menu === "tools"}>
            <Wrench size={15} /><span className="t">Tools</span><ChevronDown size={13} />
          </button>
          {menu === "tools" && (
            <div className="dropdown" style={{ bottom: "calc(100% + 8px)", left: 0 }} role="menu">
              <div className="dd-head">AGENT / TOOL</div>
              {AGENTS.map((a) => (
                <button key={a.id} onClick={() => { props.setAgent(a.id); setMenu(null); }}>
                  <a.icon size={15} /><span style={{ flex: 1 }}>{a.label}<span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>{a.hint}</span></span>
                  {props.agent === a.id && <Check size={15} color="var(--emerald)" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "agent" ? null : "agent")} aria-haspopup="menu">
            <Sparkles size={15} /><span className="t">{agentLabel}</span><ChevronDown size={13} />
          </button>
          {menu === "agent" && (
            <div className="dropdown" style={{ bottom: "calc(100% + 8px)", left: 0 }} role="menu">
              <div className="dd-head">SELECT AGENT</div>
              {AGENTS.map((a) => (
                <button key={a.id} onClick={() => { props.setAgent(a.id); setMenu(null); }}>
                  <a.icon size={15} />{a.label}{props.agent === a.id && <Check size={15} color="var(--emerald)" style={{ marginLeft: "auto" }} />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="spacer" />
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "model" ? null : "model")} aria-haspopup="menu" title="Model selector">
            <span className="t">{modelLabel}</span><ChevronDown size={13} />
          </button>
          {menu === "model" && (
            <div className="dropdown" style={{ bottom: "calc(100% + 8px)", right: 0 }} role="menu">
              <div className="dd-head">MODEL (OPENROUTER)</div>
              {MODEL_OPTIONS.map((m) => (
                <button key={m.id} onClick={() => { props.setModel(m.id); setMenu(null); }}>
                  <span style={{ flex: 1 }}>{m.label}<span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>{m.id}</span></span>
                  {props.model === m.id && <Check size={15} color="var(--emerald)" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {props.busy ? (
          <button className="send-btn stop" onClick={props.onStop} aria-label="Stop generation"><Square size={16} /></button>
        ) : (
          <button className="send-btn" onClick={send} disabled={!text.trim()} aria-label="Send message"><ArrowUp size={18} /></button>
        )}
      </div>
      <input ref={fileRef} type="file" multiple hidden
        accept=".txt,.md,.csv,.json,.pdf,.docx,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.gif"
        onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ""; }} />
    </div>
  );
}
