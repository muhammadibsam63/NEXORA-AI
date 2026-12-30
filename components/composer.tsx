"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp, Square, Paperclip, Wrench, ChevronDown, X, FileText, Globe, Search, Code2, Palette,
  MessageSquare, Sparkles, Check, Mic, MicOff, BookOpen, Brain, ImageIcon, Eraser, Ghost,
  FolderKanban, SlidersHorizontal, Plus, Trash2, Download,
} from "lucide-react";
import { api, download } from "@/lib/client";
import { useToast, useClickOutside, Modal, Spinner } from "./ui";

export const MODEL_OPTIONS = [
  { id: "openrouter/free", label: "Auto · Smart Routing", caps: "Chat · Tools", note: "NEXORA picks the best free model per request" },
  { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B · Free", caps: "Chat · Reasoning · Vision", note: "Multilingual — best Roman Urdu/Urdu, reads images" },
  { id: "z-ai/glm-5.3:free", label: "GLM 5.3 · Free", caps: "Coding · Reasoning · Tools", note: "Coding + deep reasoning specialist" },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra · Free", caps: "Chat · Reasoning", note: "Large reasoning model" },
];
export const AGENTS = [
  { id: "auto", label: "Auto Agent", icon: Sparkles, hint: "NEXORA routes automatically" },
  { id: "chat", label: "AI Chat", icon: MessageSquare, hint: "Conversation & reasoning" },
  { id: "browser", label: "Browser Agent", icon: Globe, hint: "Drive a real browser" },
  { id: "research", label: "Deep Research", icon: Search, hint: "Cited web research" },
  { id: "coding", label: "Coding Agent", icon: Code2, hint: "Code help & workspace" },
  { id: "creative", label: "Creative Studio", icon: Palette, hint: "Writing & ideas" },
];

export interface Attachment { id: string; name: string; kind?: "document" | "image"; dataUrl?: string; }
export interface ComposerOpts {
  webSearch: boolean; deepThink: boolean; temporary: boolean;
  temperature: number; responseLength: string;
  mentions: { projectIds: string[]; memoryIds: string[] };
  attachments: Attachment[];
}

const BUILTIN_PROMPTS = [
  { title: "Explain like I'm smart but new", category: "Learn", prompt: "Explain this topic clearly for a smart beginner: core idea first, one real example, common mistakes, then a 3-line summary. Topic: " },
  { title: "Senior code review", category: "Coding", prompt: "Review this code like a senior engineer: bugs first, then performance, security, readability. Give the corrected full code. Code:\n" },
  { title: "Build a full feature", category: "Coding", prompt: "Build this feature completely — production-ready code, file by file, with error/loading/empty states and run commands. Feature: " },
  { title: "Research brief", category: "Research", prompt: "Research this and give: key findings with sources, comparison, limitations, and a clear recommendation. Question: " },
  { title: "Business idea validator", category: "Business", prompt: "Validate this business idea: target customer, problem strength, competitors, monetization, risks, and the cheapest test to run this week. Idea: " },
  { title: "Study plan maker", category: "Learn", prompt: "Make a practical day-by-day study plan with resources and checkpoints. Subject and deadline: " },
  { title: "Professional email", category: "Writing", prompt: "Write a polite, professional email. Context and goal: " },
  { title: "Roman Urdu summary", category: "Writing", prompt: "Is text ka khulasa Roman Urdu mein do, asaan alfaaz mein, bullet points ke saath:\n" },
];

const SLASH = [
  { cmd: "/research", icon: Search, label: "Deep Research", hint: "Cited web research agent" },
  { cmd: "/code", icon: Code2, label: "Coding Agent", hint: "Code help & workspace" },
  { cmd: "/browser", icon: Globe, label: "Browser Agent", hint: "Drive a real browser" },
  { cmd: "/doc", icon: FileText, label: "Document Intelligence", hint: "Analyze attached files" },
  { cmd: "/image", icon: ImageIcon, label: "Image prompt enhancer", hint: "Craft a production image prompt" },
  { cmd: "/temp", icon: Ghost, label: "Temporary chat", hint: "Toggle incognito — nothing saved" },
  { cmd: "/clear", icon: Eraser, label: "Clear / new chat", hint: "Start fresh" },
];

interface MentionChip { kind: "project" | "memory"; id: string; label: string; }

export function Composer(props: {
  placeholder?: string; autoFocus?: boolean; busy?: boolean;
  model: string; setModel: (m: string) => void;
  agent: string; setAgent: (a: string) => void;
  attachments: Attachment[]; setAttachments: (a: Attachment[]) => void;
  onSend: (text: string, opts?: ComposerOpts) => void; onStop?: () => void; initialText?: string;
  temporary?: boolean; setTemporary?: (v: boolean) => void;
  onCommand?: (cmd: string) => void;
}) {
  const [text, setText] = useState(props.initialText || "");
  const [menu, setMenu] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [deepThink, setDeepThink] = useState(false);
  const [tempInner, setTempInner] = useState(false);
  const temporary = props.temporary ?? tempInner;
  const setTemporary = props.setTemporary ?? setTempInner;
  const [temperature, setTemperature] = useState(0.7);
  const [responseLength, setResponseLength] = useState("balanced");
  const [mentions, setMentions] = useState<MentionChip[]>([]);
  const [mentionItems, setMentionItems] = useState<MentionChip[]>([]);
  const [listening, setListening] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recogRef = useRef<any>(null);
  const toast = useToast();
  useClickOutside(wrapRef, () => setMenu(null));

  useEffect(() => {
    api<{ settings: { temperature: number; responseLength: string } }>("settings")
      .then((r) => { setTemperature(r.settings.temperature ?? 0.7); setResponseLength(r.settings.responseLength || "balanced"); })
      .catch(() => {});
  }, []);
  const persistTune = (patch: Record<string, unknown>) => {
    api("settings", { method: "PATCH", body: patch }).catch(() => {});
  };

  const grow = () => {
    const ta = taRef.current;
    if (ta) { ta.style.height = "auto"; ta.style.height = Math.min(200, ta.scrollHeight) + "px"; }
  };
  const opts = (): ComposerOpts => ({
    webSearch, deepThink, temporary, temperature, responseLength,
    mentions: {
      projectIds: mentions.filter((m) => m.kind === "project").map((m) => m.id),
      memoryIds: mentions.filter((m) => m.kind === "memory").map((m) => m.id),
    },
    attachments: props.attachments,
  });
  const send = () => {
    const t = text.trim();
    if (!t || props.busy) return;
    setText(""); setMenu(null); requestAnimationFrame(grow);
    props.onSend(t, opts());
    setMentions([]);
  };
  const upload = async (files: FileList | File[]) => {
    setUploading(true);
    try {
      const added: Attachment[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        if (f.type.startsWith("image/")) {
          if (f.size > 2_500_000) { toast(`${f.name} is over 2.5 MB — image skipped`, "error"); continue; }
          const dataUrl = await new Promise<string>((res, rej) => {
            const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f);
          });
          added.push({ id: `img-${Date.now()}-${added.length}`, name: f.name, kind: "image", dataUrl });
        } else {
          const form = new FormData(); form.append("file", f);
          const r = await api<{ document: { id: string; name: string } }>("documents", { form });
          added.push({ id: r.document.id, name: r.document.name, kind: "document" });
        }
      }
      if (added.length) {
        props.setAttachments([...props.attachments, ...added]);
        toast(`${added.length} file(s) attached`);
      }
    } catch (e) { toast((e as Error).message, "error"); }
    setUploading(false);
  };

  const slashQuery = text.startsWith("/") && !text.includes(" ") ? text.toLowerCase() : null;
  const slashItems = slashQuery !== null ? SLASH.filter((s) => s.cmd.startsWith(slashQuery)) : [];
  const mentionQuery = (() => {
    const m = text.match(/(?:^|\s)@([\w-]*)$/);
    return m ? m[1].toLowerCase() : null;
  })();
  useEffect(() => {
    if (mentionQuery === null) return;
    let live = true;
    Promise.all([
      api<{ items: { id: string; name: string }[] }>("projects").catch(() => ({ items: [] })),
      api<{ items: { id: string; text: string }[] }>("memories").catch(() => ({ items: [] })),
    ]).then(([p, m]) => {
      if (!live) return;
      setMentionItems([
        ...p.items.map((x) => ({ kind: "project" as const, id: x.id, label: x.name })),
        ...m.items.map((x) => ({ kind: "memory" as const, id: x.id, label: x.text.slice(0, 60) })),
      ]);
    });
    return () => { live = false; };
  }, [mentionQuery !== null]);

  const runSlash = (cmd: string) => {
    setMenu(null);
    if (cmd === "/research") { props.setAgent("research"); setText(""); toast("Deep Research agent selected"); }
    else if (cmd === "/code") { props.setAgent("coding"); setText(""); toast("Coding Agent selected"); }
    else if (cmd === "/browser") { props.setAgent("browser"); setText(""); toast("Browser Agent selected"); }
    else if (cmd === "/doc") { props.setAgent("document"); setText(""); toast("Document Intelligence — attach a file, then ask"); }
    else if (cmd === "/temp") { setTemporary(!temporary); setText(""); toast(temporary ? "Temporary chat off — chats will be saved" : "Temporary chat on — nothing will be saved"); }
    else if (cmd === "/clear") { setText(""); props.onCommand?.("clear"); }
    else if (cmd === "/image") { setText(""); props.onCommand?.("image"); }
    taRef.current?.focus();
  };

  const voiceSupported = typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const toggleVoice = () => {
    if (!voiceSupported) { toast("Voice input is not supported in this browser. Try Chrome or Edge.", "error"); return; }
    if (listening) { recogRef.current?.stop(); setListening(false); return; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      let transcript = "";
      for (const r of e.results) transcript += r[0].transcript;
      setText((t) => (t ? `${t.replace(/\s*\[listening…\]$/, "")} ${transcript}` : transcript));
      grow();
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => { setListening(false); toast("Voice input stopped — check microphone permission", "error"); };
    recogRef.current = rec;
    rec.start();
    setListening(true);
    toast("Listening… speak now");
  };

  const agentLabel = AGENTS.find((a) => a.id === props.agent)?.label || "Auto Agent";
  const modelLabel = MODEL_OPTIONS.find((m) => m.id === props.model)?.label || props.model;

  return (
    <div ref={wrapRef} className={`composer ${drag ? "drag" : ""} ${temporary ? "temp" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}>
      {temporary && <div className="temp-banner"><Ghost size={14} /> Temporary chat — this conversation will not be saved to history or memory.</div>}
      {(props.attachments.length > 0 || mentions.length > 0) && (
        <div className="attach-row">
          {props.attachments.map((a) => (
            <span key={a.id} className="attach-chip">
              {a.kind === "image" && a.dataUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={a.dataUrl} alt="" className="attach-thumb" />
                : <FileText size={13} />}
              {a.name}
              <button aria-label={`Remove ${a.name}`} onClick={() => props.setAttachments(props.attachments.filter((x) => x.id !== a.id))}><X size={13} /></button>
            </span>
          ))}
          {mentions.map((m) => (
            <span key={`${m.kind}-${m.id}`} className="attach-chip mention">
              {m.kind === "project" ? <FolderKanban size={13} /> : <Brain size={13} />} @{m.label}
              <button aria-label={`Remove mention ${m.label}`} onClick={() => setMentions(mentions.filter((x) => x.id !== m.id))}><X size={13} /></button>
            </span>
          ))}
        </div>
      )}
      <div style={{ position: "relative" }}>
        {slashItems.length > 0 && (
          <div className="dropdown composer-menu" role="menu" aria-label="Slash commands">
            <div className="dd-head">COMMANDS</div>
            {slashItems.map((s) => (
              <button key={s.cmd} onClick={() => runSlash(s.cmd)}>
                <s.icon size={15} />
                <span style={{ flex: 1 }}><b>{s.cmd}</b> · {s.label}
                  <span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>{s.hint}</span></span>
              </button>
            ))}
          </div>
        )}
        {mentionQuery !== null && slashItems.length === 0 && (
          <div className="dropdown composer-menu" role="menu" aria-label="Mention a project or memory">
            <div className="dd-head">MENTION PROJECT / MEMORY</div>
            {mentionItems.filter((m) => m.label.toLowerCase().includes(mentionQuery)).slice(0, 8).map((m) => (
              <button key={`${m.kind}-${m.id}`} onClick={() => {
                setMentions([...mentions.filter((x) => x.id !== m.id), m]);
                setText(text.replace(/@([\w-]*)$/, ""));
                taRef.current?.focus();
              }}>
                {m.kind === "project" ? <FolderKanban size={15} /> : <Brain size={15} />}
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.label}</span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{m.kind}</span>
              </button>
            ))}
            {mentionItems.length === 0 && <p style={{ padding: "8px 11px", fontSize: 12.5, color: "var(--text-muted)" }}>No projects or memories yet — create them in Projects / Memory, then @mention them here.</p>}
          </div>
        )}
        <textarea ref={taRef} value={text} autoFocus={props.autoFocus} rows={2}
          placeholder={props.placeholder || "Ask NEXORA anything — / for commands, @ for projects & memory…"}
          aria-label="Message NEXORA AI"
          onChange={(e) => { setText(e.target.value); grow(); }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files || []);
            if (files.length) { e.preventDefault(); upload(files); }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              if (slashItems.length === 1 && text.trim() === slashItems[0].cmd) { e.preventDefault(); runSlash(slashItems[0].cmd); return; }
              e.preventDefault(); send();
            }
            if (e.key === "Escape") { setMenu(null); (e.target as HTMLTextAreaElement).blur(); }
          }} />
      </div>
      <div className="composer-bar">
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "attach" ? null : "attach")} aria-haspopup="menu" aria-expanded={menu === "attach"}>
            <Paperclip size={15} /><span className="t">{uploading ? "Analyzing…" : "Attach"}</span>
          </button>
          {menu === "attach" && (
            <div className="dropdown" style={{ bottom: "calc(100% + 8px)", left: 0 }} role="menu">
              <div className="dd-head">ATTACH & ANALYZE</div>
              <button onClick={() => { setMenu(null); fileRef.current?.click(); }}><FileText size={15} /> Document (PDF, DOCX, CSV, XLSX, TXT)</button>
              <button onClick={() => { setMenu(null); fileRef.current?.click(); }}><ImageIcon size={15} /> Image (vision model reads it)</button>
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
        <button className={`tool-btn toggle ${webSearch ? "on" : ""}`} aria-pressed={webSearch}
          title="Ground the answer in live web search with citations"
          onClick={() => { setWebSearch(!webSearch); toast(webSearch ? "Web search off" : "Web search on — answers will cite live sources"); }}>
          <Globe size={15} /><span className="t">Web</span>
        </button>
        <button className={`tool-btn toggle ${deepThink ? "on" : ""}`} aria-pressed={deepThink}
          title="Stronger reasoning model with a larger thinking budget"
          onClick={() => { setDeepThink(!deepThink); toast(deepThink ? "Deep Think off" : "Deep Think on — stronger reasoning model"); }}>
          <Brain size={15} /><span className="t">Deep Think</span>
        </button>
        <button className={`tool-btn toggle ${temporary ? "on" : ""}`} aria-pressed={temporary}
          title="Temporary chat — not saved to history"
          onClick={() => { setTemporary(!temporary); toast(temporary ? "Temporary chat off" : "Temporary chat on — nothing will be saved"); }}>
          <Ghost size={15} /><span className="t">Temp</span>
        </button>
        <button className="tool-btn" onClick={() => setPromptsOpen(true)} title="Prompt library">
          <BookOpen size={15} /><span className="t">Prompts</span>
        </button>
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "tune" ? null : "tune")} aria-haspopup="menu" title="Creativity & length">
            <SlidersHorizontal size={15} /><span className="t">Tune</span>
          </button>
          {menu === "tune" && (
            <div className="dropdown tune-menu" style={{ bottom: "calc(100% + 8px)", left: 0 }} role="menu">
              <div className="dd-head">CREATIVITY · {temperature.toFixed(1)}</div>
              <div style={{ padding: "4px 11px 8px" }}>
                <input type="range" min={0} max={2} step={0.1} value={temperature} aria-label="Creativity (temperature)" style={{ width: "100%" }}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  onMouseUp={() => { persistTune({ temperature }); toast("Creativity saved"); }}
                  onTouchEnd={() => persistTune({ temperature })} />
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}><span>Precise</span><span>Creative</span></div>
              </div>
              <div className="dd-head">RESPONSE LENGTH</div>
              {[["short", "Short"], ["balanced", "Balanced"], ["detail", "Detailed"]].map(([v, label]) => (
                <button key={v} onClick={() => { setResponseLength(v); persistTune({ responseLength: v }); toast(`Response length: ${label}`); }}>
                  <span style={{ flex: 1 }}>{label}</span>
                  {responseLength === v && <Check size={15} color="var(--emerald)" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="spacer" />
        <button className={`tool-btn ${listening ? "toggle on" : ""}`} onClick={toggleVoice}
          aria-label={listening ? "Stop voice input" : "Voice input"}
          title={voiceSupported ? "Voice input (Web Speech API)" : "Voice input is not supported in this browser"}>
          {voiceSupported ? <Mic size={15} /> : <MicOff size={15} />}
          <span className="t">{listening ? "Listening…" : "Voice"}</span>
        </button>
        <div style={{ position: "relative" }}>
          <button className="tool-btn" onClick={() => setMenu(menu === "model" ? null : "model")} aria-haspopup="menu" title="Model selector">
            <Sparkles size={14} /><span className="t">{modelLabel}</span><ChevronDown size={13} />
          </button>
          {menu === "model" && (
            <div className="dropdown model-menu" style={{ bottom: "calc(100% + 8px)", right: 0 }} role="menu">
              <div className="dd-head">MODEL (OPENROUTER FREE)</div>
              {MODEL_OPTIONS.map((m) => (
                <button key={m.id} onClick={() => { props.setModel(m.id); setMenu(null); toast(`Model: ${m.label}`); }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{m.label}
                    <span style={{ display: "block", fontSize: 11, color: "var(--emerald)" }}>{m.caps}</span>
                    <span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>{m.note}</span></span>
                  {props.model === m.id && <Check size={15} color="var(--emerald)" />}
                </button>
              ))}
            </div>
          )}
        </div>
        {props.busy ? (
          <button className="send-btn stop" onClick={props.onStop} aria-label="Stop generation"><Square size={16} /></button>
        ) : (
          <button className="send-btn" data-magnetic="0.3" onClick={send} disabled={!text.trim()} aria-label="Send message"><ArrowUp size={18} /></button>
        )}
      </div>
      <input ref={fileRef} type="file" multiple hidden
        accept=".txt,.md,.csv,.json,.pdf,.docx,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.gif"
        onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ""; }} />
      {promptsOpen && (
        <PromptLibrary currentText={text} onClose={() => setPromptsOpen(false)}
          onUse={(p) => { setText(p); setPromptsOpen(false); taRef.current?.focus(); grow(); }} />
      )}
      <span style={{ display: "none" }}>{agentLabel}</span>
    </div>
  );
}

function PromptLibrary({ currentText, onClose, onUse }: { currentText: string; onClose: () => void; onUse: (p: string) => void }) {
  const [own, setOwn] = useState<{ id: string; title: string; prompt: string; category: string }[]>([]);
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = () => api<{ items: typeof own }>("prompts").then((r) => setOwn(r.items)).catch(() => {});
  useEffect(() => { load(); }, []);
  const all = [
    ...own.map((p) => ({ ...p, own: true })),
    ...BUILTIN_PROMPTS.map((p, i) => ({ id: `builtin-${i}`, ...p, own: false })),
  ].filter((p) => (p.title + p.prompt + p.category).toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Prompt Library" onClose={onClose}>
      <input className="input" placeholder="Search prompts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search prompts" autoFocus />
      <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: 14, maxHeight: "46dvh", overflowY: "auto" }}>
        {all.map((p) => (
          <div key={p.id} className="prompt-row">
            <button style={{ flex: 1, minWidth: 0, textAlign: "left" }} onClick={() => onUse(p.prompt)}>
              <b style={{ fontSize: 13.5 }}>{p.title}</b>
              <span className="chip" style={{ marginLeft: 8, fontSize: 10.5 }}>{p.category}{p.own ? " · yours" : ""}</span>
              <span style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.prompt}</span>
            </button>
            {p.own && (
              <button className="icon-btn" aria-label={`Delete prompt ${p.title}`} onClick={async () => {
                await api(`prompts/${p.id}`, { method: "DELETE" }); load(); toast("Prompt deleted");
              }}><Trash2 size={14} /></button>
            )}
          </div>
        ))}
        {all.length === 0 && <p style={{ color: "var(--text-muted)", fontSize: 13 }}>No prompts match. Save your current composer text below.</p>}
      </div>
      <div style={{ borderTop: "1px solid var(--border)", marginTop: 16, paddingTop: 14 }}>
        <label className="field" htmlFor="prompt-title">Save current composer text as a prompt</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input id="prompt-title" className="input" style={{ flex: "1 1 200px" }} value={title}
            onChange={(e) => setTitle(e.target.value)} placeholder="Prompt title" />
          <button className="btn btn-primary btn-sm" disabled={busy || !title.trim() || !currentText.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await api("prompts", { body: { title, prompt: currentText, category: "Custom" } });
                setTitle(""); load(); toast("Prompt saved to your library");
              } catch (e) { toast((e as Error).message, "error"); }
              setBusy(false);
            }}>
            {busy ? <Spinner size={14} /> : <Plus size={14} />} Save prompt
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => download("nexora-prompts.json", JSON.stringify(all, null, 2), "application/json")}>
            <Download size={14} /> Export
          </button>
        </div>
        {!currentText.trim() && <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>Type a prompt in the composer first, then save it here.</p>}
      </div>
    </Modal>
  );
}
