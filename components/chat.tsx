"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Globe, Search, Code2, FileSearch, Palette, Lightbulb, Copy, RefreshCw, Pencil, ThumbsUp, ThumbsDown,
  Share2, Check, AlertTriangle, ArrowRight, Volume2, VolumeX, Download, Printer, X, PanelRight,
  Link2, Link2Off, Ghost, Eye, FileCode2,
} from "lucide-react";
import gsap from "gsap";
import { DUR, EASE, STAGGER, reducedMotion } from "@/lib/motion";
import { api, download, type View } from "@/lib/client";
import { Emblem, Markdown, Modal, Spinner, useToast } from "./ui";
import { Composer, type Attachment, type ComposerOpts } from "./composer";

export interface ChatMsg { id: string; role: string; content: string; meta?: Record<string, unknown>; feedback?: string; createdAt?: string; }

const fmtTime = (iso?: string) => iso
  ? new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  : "";

const QUICK = [
  { n: "01", view: "browser" as View, icon: Globe, color: "#20D6A0", bg: "rgba(32,214,160,.12)", glow: "rgba(32,214,160,.25)", title: "Browser Agent", desc: "Drive a real Chromium — navigate, click, extract, screenshot." },
  { n: "02", view: "research" as View, icon: Search, color: "#31AFC0", bg: "rgba(49,175,192,.12)", glow: "rgba(49,175,192,.25)", title: "Deep Research", desc: "Live web search, source reading and cited reports." },
  { n: "03", view: "coding" as View, icon: Code2, color: "#A79BFF", bg: "rgba(105,85,232,.14)", glow: "rgba(105,85,232,.28)", title: "Coding Agent", desc: "Sandboxed editor, diff review and a safe terminal." },
  { n: "04", view: "documents" as View, icon: FileSearch, color: "#FFB84D", bg: "rgba(255,184,77,.12)", glow: "rgba(255,184,77,.22)", title: "Document Analysis", desc: "PDF, DOCX, CSV and XLSX intelligence with Q&A." },
  { n: "05", view: "creative" as View, icon: Palette, color: "#FF8FB2", bg: "rgba(255,143,178,.12)", glow: "rgba(255,143,178,.22)", title: "Creative Studio", desc: "Draft, rewrite, brainstorm and sharpen prompts." },
  { n: "06", view: "chat" as View, icon: Lightbulb, color: "#20D6A0", bg: "rgba(32,214,160,.12)", glow: "rgba(32,214,160,.25)", title: "Problem Solver", desc: "Step-by-step reasoning for hard questions." },
];

export function Home(props: {
  userName: string; aiConfigured: boolean; go: (v: View) => void;
  model: string; setModel: (m: string) => void; agent: string; setAgent: (a: string) => void;
  onAsk: (text: string, attachments: Attachment[], opts?: ComposerOpts) => void;
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [temporary, setTemporary] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: EASE.out } });
      tl.fromTo(".hero-anim", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.cinematic, stagger: STAGGER.loose, clearProps: "transform" })
        .fromTo(".quick-card", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.reveal + 0.1, stagger: STAGGER.base, clearProps: "transform" }, "-=0.55")
        .fromTo(".home-strip .chip", { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.component, stagger: STAGGER.tight, clearProps: "transform" }, "-=0.4");
    }, rootRef);
    return () => ctx.revert();
  }, []);
  return (
    <div ref={rootRef}>
      <section className="home-hero">
        <div className="ambient" aria-hidden />
        <div className="emblem-wrap hero-anim"><Emblem size={84} animated /></div>
        <div className="eyebrow hero-anim">Your Intelligent Workspace</div>
        <h1 className="hero-title hero-anim">Make your next move<br /><span className="grad">intelligent.</span></h1>
        <p className="hero-sub hero-anim">Think, explore, build and get real work done with NEXORA AI — {props.userName.split(" ")[0]}.</p>
        <div className="composer-zone hero-anim" style={{ textAlign: "left" }}>
          <Composer model={props.model} setModel={props.setModel} agent={props.agent} setAgent={props.setAgent}
            attachments={attachments} setAttachments={setAttachments}
            temporary={temporary} setTemporary={setTemporary}
            onCommand={(cmd) => { if (cmd === "image") props.go("creative"); if (cmd === "clear") setAttachments([]); }}
            onSend={(t, opts) => props.onAsk(t, attachments, opts)}
            placeholder="Ask anything, or command an agent — /research, /code, @project…" />
          <div className="chat-hint">Enter to send · Shift+Enter for a new line · / commands · @ mention · Drag & drop files or images</div>
        </div>
        {!props.aiConfigured && (
          <div className="composer-zone" style={{ marginTop: 18, textAlign: "left" }}>
            <div className="mode-banner">
              <AlertTriangle size={18} color="var(--warning)" style={{ flexShrink: 0, marginTop: 1 }} />
              <span><b>Basic mode is active.</b> Browser Agent, Deep Research, Documents, Coding and Memory work for real right now. General AI chat unlocks when the OpenRouter key is configured — or add your own key in Settings → API Keys. See <button style={{ color: "var(--emerald)", fontWeight: 700 }} onClick={() => props.go("integrations")}>Integrations</button>.</span>
            </div>
          </div>
        )}
      </section>
      <section className="quick-grid" aria-label="Quick actions">
        {QUICK.map((q) => (
          <button key={q.n} className="quick-card" data-spotlight data-magnetic="0.06" style={{ ["--glow" as string]: q.glow }} onClick={() => props.go(q.view)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="num">{q.n}</span><ArrowRight size={15} color="var(--text-muted)" />
            </div>
            <div className="ic" style={{ background: q.bg, color: q.color }}><q.icon size={21} /></div>
            <h3>{q.title}</h3><p>{q.desc}</p>
          </button>
        ))}
      </section>
      <div className="home-strip">
        <span className="chip emerald">Real browser automation</span>
        <span className="chip">Cited research</span>
        <span className="chip violet">Capability-aware model routing</span>
        <span className="chip">Canvas artifacts</span>
        <span className="chip">User-controlled memory</span>
      </div>
    </div>
  );
}

/* ---------------- Canvas / artifacts panel ---------------- */
interface CanvasState { title: string; content: string; kind: "code" | "doc"; }
function extractCanvas(msg: ChatMsg): CanvasState | null {
  const fences = [...msg.content.matchAll(/```([\w:./-]*)\n([\s\S]*?)```/g)];
  if (fences.length) {
    const biggest = fences.sort((a, b) => b[2].length - a[2].length)[0];
    return { title: biggest[1] || "Code artifact", content: biggest[2].replace(/\n$/, ""), kind: "code" };
  }
  if (msg.content.length > 700) return { title: "Document artifact", content: msg.content, kind: "doc" };
  return null;
}

function CanvasPanel({ canvas, setCanvas, close }: { canvas: CanvasState; setCanvas: (c: CanvasState) => void; close: () => void }) {
  const [preview, setPreview] = useState(canvas.kind === "doc");
  const [width, setWidth] = useState(480);
  const toast = useToast();
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const ext = canvas.kind === "code"
    ? (canvas.title.includes(".") ? canvas.title.split(".").pop() : "txt")
    : "md";
  return (
    <aside className="canvas-panel" style={{ width }} aria-label="Canvas artifact panel">
      <div className="canvas-resize" role="separator" aria-label="Resize canvas"
        onPointerDown={(e) => {
          dragRef.current = { startX: e.clientX, startW: width };
          const move = (ev: PointerEvent) => {
            if (!dragRef.current) return;
            setWidth(Math.min(760, Math.max(320, dragRef.current.startW - (ev.clientX - dragRef.current.startX))));
          };
          const up = () => { dragRef.current = null; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }} />
      <div className="canvas-head">
        <FileCode2 size={16} color="var(--emerald)" />
        <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 13.5 }}>{canvas.title}</b>
        <span className="chip">{canvas.kind === "code" ? "Code" : "Document"}</span>
        <button className="icon-btn" aria-label={preview ? "Edit artifact" : "Preview artifact"} title={preview ? "Edit" : "Preview"}
          onClick={() => setPreview(!preview)}>{preview ? <Pencil size={15} /> : <Eye size={15} />}</button>
        <button className="icon-btn" aria-label="Copy artifact" title="Copy"
          onClick={() => { navigator.clipboard?.writeText(canvas.content); toast("Artifact copied"); }}><Copy size={15} /></button>
        <button className="icon-btn" aria-label="Download artifact" title="Download"
          onClick={() => { download(`nexora-artifact.${ext}`, canvas.content, "text/plain"); toast("Artifact downloaded"); }}><Download size={15} /></button>
        <button className="icon-btn" aria-label="Close canvas" onClick={close}><X size={16} /></button>
      </div>
      {preview
        ? <div className="canvas-body"><Markdown text={canvas.kind === "code" ? "```" + canvas.title + "\n" + canvas.content + "\n```" : canvas.content} /></div>
        : <textarea className="canvas-editor" value={canvas.content} aria-label="Edit artifact"
            onChange={(e) => setCanvas({ ...canvas, content: e.target.value })} spellCheck={false} />}
      <div className="canvas-foot">{canvas.content.split("\n").length} lines · {canvas.content.length.toLocaleString()} chars · edits stay in this panel until you copy/download</div>
    </aside>
  );
}

export function Chat(props: {
  convId: string | null; seed: { text: string; attachments: Attachment[]; opts?: ComposerOpts } | null; clearSeed: () => void;
  model: string; setModel: (m: string) => void; agent: string; setAgent: (a: string) => void;
  aiConfigured: boolean; userName: string; go: (v: View) => void;
  onConversation: (id: string) => void; refreshRecent: () => void;
  startTemporary?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [convId, setConvId] = useState<string | null>(props.convId);
  const [title, setTitle] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [status, setStatus] = useState("");
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [temporary, setTemporary] = useState(!!props.startTemporary);
  const [copied, setCopied] = useState("");
  const [speaking, setSpeaking] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [canvas, setCanvas] = useState<CanvasState | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const seedSent = useRef(false);
  const messagesRef = useRef<ChatMsg[]>([]);
  messagesRef.current = messages;

  const internalConvRef = useRef<string | null>(null);
  useEffect(() => {
    if (props.convId && props.convId === internalConvRef.current) return;
    internalConvRef.current = props.convId;
    setConvId(props.convId);
    setSuggestions([]);
    if (props.convId) {
      setLoadingConv(true);
      api<{ conversation: { messages: ChatMsg[]; title: string; shared: boolean } }>(`conversations/${props.convId}`)
        .then((r) => { setMessages(r.conversation.messages); setTitle(r.conversation.title); setShared(!!r.conversation.shared); })
        .catch(() => setMessages([]))
        .finally(() => setLoadingConv(false));
    } else { setMessages([]); setTitle(""); setShared(false); }
  }, [props.convId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const send = useCallback(async (
    text: string,
    opts?: ComposerOpts,
    extra?: { editMessageId?: string; regenerate?: boolean; atts?: Attachment[] },
  ) => {
    if (busy) return;
    const atts = extra?.atts ?? opts?.attachments ?? attachments;
    const isTemp = opts?.temporary ?? temporary;
    setBusy(true); setStatus("Classifying request…"); setMeta(null); setSuggestions([]);
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: "user", content: text, createdAt: new Date().toISOString() };
    const asstMsg: ChatMsg = { id: `a-${Date.now()}`, role: "assistant", content: "", createdAt: new Date().toISOString() };
    setMessages((m) => {
      let base = m;
      if (extra?.editMessageId) {
        const at = base.findIndex((x) => x.id === extra.editMessageId);
        if (at >= 0) base = base.slice(0, at);
      }
      if (extra?.regenerate) {
        const lastA = [...base].reverse().findIndex((x) => x.role === "assistant");
        if (lastA >= 0) base = base.slice(0, base.length - 1 - lastA);
        return [...base, asstMsg];
      }
      return [...base, userMsg, asstMsg];
    });
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const history = isTemp
        ? messagesRef.current.filter((m) => !m.id.startsWith("a-") || m.content).map((m) => ({ role: m.role, content: m.content }))
        : undefined;
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({
          message: text,
          conversationId: isTemp ? null : convId,
          model: props.model, agent: props.agent,
          documentIds: atts.filter((a) => a.kind !== "image").map((a) => a.id),
          images: atts.filter((a) => a.kind === "image" && a.dataUrl).map((a) => ({ name: a.name, dataUrl: a.dataUrl })),
          temporary: isTemp, history,
          webSearch: opts?.webSearch, deepThink: opts?.deepThink,
          temperature: opts?.temperature, responseLength: opts?.responseLength,
          mentions: opts?.mentions,
          editMessageId: extra?.editMessageId, regenerate: extra?.regenerate,
        }),
      });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        throw new Error((d as { error?: string }).error || `Chat failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = ""; let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n\n"); buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5));
            if (ev.type === "meta") {
              setMeta(ev); setStatus("");
              if (ev.conversationId) { internalConvRef.current = ev.conversationId; setConvId(ev.conversationId); props.onConversation(ev.conversationId); }
            }
            if (ev.type === "status") setStatus(ev.text);
            if (ev.type === "chunk") {
              full += ev.text; setStatus("");
              setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, content: full } : x));
            }
            if (ev.type === "done") {
              setMessages((m) => m.map((x) => {
                if (x.id === asstMsg.id) return { ...x, id: ev.messageId, meta: { ...(x.meta || {}), sources: ev.sources } };
                if (x.id === userMsg.id && ev.userMessageId) return { ...x, id: ev.userMessageId };
                return x;
              }));
              if (ev.title) setTitle(ev.title);
              if (Array.isArray(ev.suggestions)) setSuggestions(ev.suggestions);
              if (!ev.temporary) props.refreshRecent();
            }
            if (ev.type === "error") toast(ev.text, "error");
          } catch { /* partial */ }
        }
      }
      setAttachments([]);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setMessages((m) => m.map((x) => x.id === asstMsg.id
          ? { ...x, content: x.content ? `${x.content}\n\n*Generation stopped.*` : "*Generation stopped.*" } : x));
        toast("Generation stopped");
        props.refreshRecent();
      } else {
        setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, content: `**Error:** ${(e as Error).message}` } : x));
        toast((e as Error).message, "error");
      }
    }
    setBusy(false); setStatus("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, convId, props.model, props.agent, attachments, temporary]);

  useEffect(() => {
    if (props.seed && !seedSent.current) {
      seedSent.current = true;
      const s = props.seed;
      props.clearSeed();
      setAttachments(s.attachments);
      if (s.opts?.temporary) setTemporary(true);
      void send(s.text, s.opts, { atts: s.attachments });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.seed]);

  const feedback = async (msg: ChatMsg, value: string) => {
    const next = msg.feedback === value ? "" : value;
    setMessages((m) => m.map((x) => x.id === msg.id ? { ...x, feedback: next || undefined } : x));
    if (convId && !temporary && !msg.id.startsWith("a-")) {
      try {
        await api(`conversations/${convId}/feedback`, { body: { messageId: msg.id, value: next || null } });
        toast(next ? "Feedback saved" : "Feedback removed");
      } catch (e) { toast((e as Error).message, "error"); }
    } else toast("Feedback noted for this temporary chat");
  };
  const speak = (msg: ChatMsg) => {
    if (!("speechSynthesis" in window)) { toast("Read-aloud is not supported in this browser", "error"); return; }
    if (speaking === msg.id) { window.speechSynthesis.cancel(); setSpeaking(""); return; }
    window.speechSynthesis.cancel();
    const clean = msg.content.replace(/```[\s\S]*?```/g, " code block omitted. ").replace(/[#>*_`|]/g, "").slice(0, 4000);
    const u = new SpeechSynthesisUtterance(clean);
    u.onend = () => setSpeaking("");
    u.onerror = () => setSpeaking("");
    setSpeaking(msg.id);
    window.speechSynthesis.speak(u);
  };
  const exportMd = () => {
    const md = `# ${title || "NEXORA conversation"}\n\nExported from NEXORA AI · ${new Date().toLocaleString()}\n\n` +
      messages.map((m) => `## ${m.role === "user" ? "You" : "NEXORA AI"}${m.createdAt ? ` · ${new Date(m.createdAt).toLocaleString()}` : ""}\n\n${m.content}`).join("\n\n---\n\n") + "\n";
    download(`nexora-chat-${(title || "conversation").slice(0, 40).replace(/[^\w-]+/g, "-")}.md`, md);
    toast("Conversation exported as Markdown");
  };
  const createShare = async () => {
    if (!convId) { toast("Send a message first — then you can share this chat", "error"); return; }
    try {
      const r = await api<{ path: string }>(`conversations/${convId}/share`, { body: {} });
      const url = `${window.location.origin}${r.path}`;
      setShareUrl(url); setShared(true);
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast("Share link created and copied — anyone with it can read this chat");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const revokeShare = async () => {
    if (!convId) return;
    try {
      await api(`conversations/${convId}/share`, { method: "DELETE" });
      setShared(false); setShareUrl("");
      toast("Share link revoked — it no longer opens");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div className={`chat-layout ${canvas ? "with-canvas" : ""}`}>
      <div className="chat-wrap">
        {(convId || messages.length > 0) && (
          <div className="chat-toolbar">
            <span className="chat-toolbar-title">
              {temporary ? <><Ghost size={14} /> Temporary chat</> : title || "Conversation"}
              {shared && <span className="chip emerald" style={{ marginLeft: 8 }}><Link2 size={11} /> Shared</span>}
            </span>
            <span style={{ flex: 1 }} />
            <button className="tool-btn" onClick={() => setShareOpen(true)} disabled={!convId || temporary}
              title={temporary ? "Temporary chats cannot be shared" : "Share a public read-only link"}>
              <Share2 size={14} /><span className="t">Share</span>
            </button>
            <button className="tool-btn" onClick={exportMd} disabled={!messages.length} title="Export as Markdown">
              <Download size={14} /><span className="t">Export</span>
            </button>
            <button className="tool-btn" onClick={() => window.print()} disabled={!messages.length} title="Print / save as PDF">
              <Printer size={14} /><span className="t">Print PDF</span>
            </button>
          </div>
        )}
        <div className="chat-scroll" ref={scrollRef}>
          <div className="chat-inner print-area">
            {loadingConv && (
              <div aria-label="Loading conversation">
                {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: i === 1 ? 90 : 54, marginBottom: 18 }} />)}
              </div>
            )}
            {!loadingConv && messages.length === 0 && (
              <div style={{ textAlign: "center", paddingTop: 40 }}>
                <div className="emblem-wrap"><Emblem size={64} animated /></div>
                <h2 style={{ fontSize: 24, fontWeight: 800 }}>How can NEXORA help, {props.userName.split(" ")[0]}?</h2>
                <p style={{ color: "var(--text-secondary)", marginTop: 10, fontSize: 14.5 }}>
                  {temporary
                    ? "Temporary chat is on — nothing here will be saved."
                    : props.aiConfigured ? "Full AI mode is active. Ask anything, or command an agent." : "Basic mode: real tools work now; general AI chat needs the OpenRouter key (Integrations)."}
                </p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 22 }}>
                  {["What can you do?", "Research the best budget laptops", "Open example.com", "Calculate 45*12+7", "Remember that I prefer short answers"].map((s) => (
                    <button key={s} className="chip suggestion-chip" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            {meta && busy && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className="chip emerald">Intent: {String(meta.intent)}</span>
                <span className="chip">Complexity: {String(meta.complexity)}</span>
                <span className="chip violet">Model: {String(meta.model)}</span>
                {meta.deepThink ? <span className="chip violet">Deep Think</span> : null}
                {meta.webSearch ? <span className="chip emerald">Web grounded</span> : null}
                <span className={`chip ${meta.mode === "basic" ? "warn" : "emerald"}`}>{meta.mode === "basic" ? "Basic mode" : "AI mode"}</span>
              </div>
            )}
            {messages.map((m) => {
              const artifact = m.role === "assistant" && m.content ? extractCanvas(m) : null;
              return (
                <div key={m.id} className={`msg ${m.role}`}>
                  {m.role === "assistant" && <div className="who" aria-hidden><Emblem size={32} /></div>}
                  <div className="msg-body">
                    <div className="msg-name">
                      {m.role === "user" ? "YOU" : "NEXORA AI"}
                      {m.createdAt && <time className="msg-time">{fmtTime(m.createdAt)}</time>}
                      {m.role === "assistant" && m.meta?.intent ? <span className="chip" style={{ fontSize: 10.5, padding: "2px 8px" }}>{String(m.meta.intent)} · {String(m.meta.mode || "")}</span> : null}
                    </div>
                    {editing?.id === m.id ? (
                      <div className="edit-box">
                        <textarea className="input" rows={3} value={editing.text} autoFocus aria-label="Edit message"
                          onChange={(e) => setEditing({ id: m.id, text: e.target.value })} />
                        <div style={{ display: "flex", gap: 8, marginTop: 9, justifyContent: "flex-end" }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                          <button className="btn btn-primary btn-sm" disabled={!editing.text.trim() || busy}
                            onClick={() => { const t = editing.text.trim(); setEditing(null); void send(t, undefined, { editMessageId: m.id.startsWith("u-") ? undefined : m.id }); }}>
                            Save & resend
                          </button>
                        </div>
                        <p style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 7 }}>Messages after this one will be replaced.</p>
                      </div>
                    ) : m.role === "user"
                      ? <div className="msg-content user-bubble"><Markdown text={m.content} /></div>
                      : m.content ? <div className="msg-content ai-body"><Markdown text={m.content} /></div>
                        : <span className="typing" aria-label="NEXORA is thinking"><span /><span /><span /></span>}
                    {m.content && editing?.id !== m.id && (
                      <div className="msg-actions">
                        <button onClick={() => { navigator.clipboard?.writeText(m.content); setCopied(m.id); setTimeout(() => setCopied(""), 1500); toast("Copied"); }}>
                          {copied === m.id ? <Check size={13} /> : <Copy size={13} />} Copy
                        </button>
                        {m.role === "assistant" && m.id === lastAssistantId && lastUser && (
                          <button onClick={() => send(lastUser.content, undefined, { regenerate: true })} disabled={busy}>
                            <RefreshCw size={13} /> Regenerate
                          </button>
                        )}
                        {m.role === "user" && (
                          <button onClick={() => setEditing({ id: m.id, text: m.content })} disabled={busy}>
                            <Pencil size={13} /> Edit & resend
                          </button>
                        )}
                        {m.role === "assistant" && (
                          <>
                            <button className={m.feedback === "up" ? "on" : ""} onClick={() => feedback(m, "up")} aria-label="Good response" aria-pressed={m.feedback === "up"}><ThumbsUp size={13} /></button>
                            <button className={m.feedback === "down" ? "on" : ""} onClick={() => feedback(m, "down")} aria-label="Poor response" aria-pressed={m.feedback === "down"}><ThumbsDown size={13} /></button>
                            <button onClick={() => speak(m)} aria-label={speaking === m.id ? "Stop reading" : "Read aloud"}>
                              {speaking === m.id ? <VolumeX size={13} /> : <Volume2 size={13} />} {speaking === m.id ? "Stop" : "Listen"}
                            </button>
                            {artifact && (
                              <button onClick={() => { setCanvas(artifact); toast("Opened in Canvas"); }}>
                                <PanelRight size={13} /> Canvas
                              </button>
                            )}
                            <button onClick={async () => {
                              try {
                                await api("library", { body: { kind: "shared-answer", title: m.content.slice(0, 70), content: m.content } });
                                toast("Saved to Library");
                              } catch (e) { toast((e as Error).message, "error"); }
                            }}><Share2 size={13} /> Save</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {status && <div style={{ color: "var(--text-secondary)", fontSize: 13.5 }} className="pulse">{status}</div>}
            {!busy && suggestions.length > 0 && messages.length > 0 && (
              <div className="suggestions" aria-label="Follow-up suggestions">
                <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700, letterSpacing: ".1em" }}>FOLLOW UP</span>
                {suggestions.map((s) => (
                  <button key={s} className="chip suggestion-chip" onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="chat-foot">
          <div className="composer-zone">
            <Composer autoFocus
              model={props.model} setModel={props.setModel} agent={props.agent} setAgent={props.setAgent}
              attachments={attachments} setAttachments={setAttachments} busy={busy}
              temporary={temporary} setTemporary={setTemporary}
              onCommand={(cmd) => {
                if (cmd === "image") props.go("creative");
                if (cmd === "clear") { setMessages([]); setConvId(null); internalConvRef.current = null; setTitle(""); setSuggestions([]); toast("New chat started"); }
              }}
              onSend={(t, opts) => send(t, opts)}
              onStop={() => abortRef.current?.abort()} />
            <div className="chat-hint">NEXORA can make mistakes — verify important results. Consequential actions always need your approval.</div>
          </div>
        </div>
      </div>
      {canvas && <CanvasPanel canvas={canvas} setCanvas={setCanvas} close={() => setCanvas(null)} />}
      {shareOpen && (
        <Modal title="Share this conversation" onClose={() => setShareOpen(false)}>
          <p style={{ color: "var(--text-secondary)", fontSize: 14, lineHeight: 1.65 }}>
            Anyone with the link can read this conversation (read-only, no account needed).
            The link keeps working until you revoke it. Creating a new link replaces the old one.
          </p>
          {shareUrl && (
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <input className="input" readOnly value={shareUrl} aria-label="Share link" onFocus={(e) => e.target.select()} />
              <button className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(shareUrl); toast("Share link copied"); }}>
                <Copy size={15} /> Copy
              </button>
            </div>
          )}
          <div style={{ display: "flex", gap: 9, marginTop: 20, justifyContent: "flex-end", flexWrap: "wrap" }}>
            {shared && (
              <button className="btn btn-danger" onClick={revokeShare}><Link2Off size={15} /> Revoke link</button>
            )}
            <button className="btn btn-primary" onClick={createShare}>
              <Link2 size={15} /> {shared ? "Create new link" : "Create share link"}
            </button>
          </div>
          {busy && <Spinner />}
        </Modal>
      )}
    </div>
  );
}
