"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Globe, Search, Code2, FileSearch, Palette, Lightbulb, Copy, RefreshCw, Pencil, ThumbsUp, ThumbsDown, Share2, Check, AlertTriangle, ArrowRight } from "lucide-react";
import gsap from "gsap";
import { api, type View } from "@/lib/client";
import { Emblem, Markdown, useToast } from "./ui";
import { Composer, type Attachment } from "./composer";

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
  onAsk: (text: string, attachments: Attachment[]) => void;
}) {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(".hero-anim", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, stagger: 0.1, ease: "power3.out" });
      gsap.fromTo(".quick-card", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, stagger: 0.07, delay: 0.35, ease: "power3.out" });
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
            onSend={(t) => props.onAsk(t, attachments)} placeholder="Ask anything, or command an agent — “research…”, “open example.com”, “remember that…”" />
          <div className="chat-hint">Enter to send · Shift+Enter for a new line · Drag & drop documents to analyze</div>
        </div>
        {!props.aiConfigured && (
          <div className="composer-zone" style={{ marginTop: 18, textAlign: "left" }}>
            <div className="mode-banner">
              <AlertTriangle size={18} color="var(--warning)" style={{ flexShrink: 0, marginTop: 1 }} />
              <span><b>Basic mode is active.</b> Browser Agent, Deep Research, Documents, Coding and Memory work for real right now. General AI chat unlocks when the OpenRouter key is configured — see <button style={{ color: "var(--emerald)", fontWeight: 700 }} onClick={() => props.go("integrations")}>Integrations</button> for the exact setup.</span>
            </div>
          </div>
        )}
      </section>
      <section className="quick-grid" aria-label="Quick actions">
        {QUICK.map((q) => (
          <button key={q.n} className="quick-card" style={{ ["--glow" as string]: q.glow }} onClick={() => props.go(q.view)}>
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
        <span className="chip">Approval-gated actions</span>
        <span className="chip">User-controlled memory</span>
      </div>
    </div>
  );
}

export function Chat(props: {
  convId: string | null; seed: { text: string; attachments: Attachment[] } | null; clearSeed: () => void;
  model: string; setModel: (m: string) => void; agent: string; setAgent: (a: string) => void;
  aiConfigured: boolean; userName: string; go: (v: View) => void;
  onConversation: (id: string) => void; refreshRecent: () => void;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [convId, setConvId] = useState<string | null>(props.convId);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [editText, setEditText] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const seedSent = useRef(false);

  const internalConvRef = useRef<string | null>(null);
  useEffect(() => {
    // Ignore the convId echo of a conversation this chat just created —
    // reloading it mid-stream would wipe the streaming messages.
    if (props.convId && props.convId === internalConvRef.current) return;
    internalConvRef.current = props.convId;
    setConvId(props.convId);
    if (props.convId) {
      api<{ conversation: { messages: ChatMsg[] } }>(`conversations/${props.convId}`)
        .then((r) => setMessages(r.conversation.messages))
        .catch(() => setMessages([]));
    } else setMessages([]);
  }, [props.convId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  const send = useCallback(async (text: string, atts: Attachment[] = attachments) => {
    if (busy) return;
    setBusy(true); setStatus("Classifying request…"); setMeta(null);
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: "user", content: text, createdAt: new Date().toISOString() };
    const asstMsg: ChatMsg = { id: `a-${Date.now()}`, role: "assistant", content: "", createdAt: new Date().toISOString() };
    setMessages((m) => [...m, userMsg, asstMsg]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ message: text, conversationId: convId, model: props.model, agent: props.agent, documentIds: atts.map((a) => a.id) }),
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
            if (ev.type === "meta") { setMeta(ev); setStatus(""); if (ev.conversationId) { internalConvRef.current = ev.conversationId; setConvId(ev.conversationId); props.onConversation(ev.conversationId); } }
            if (ev.type === "status") setStatus(ev.text);
            if (ev.type === "chunk") {
              full += ev.text; setStatus("");
              setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, content: full } : x));
            }
            if (ev.type === "done") { setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, id: ev.messageId } : x)); props.refreshRecent(); }
            if (ev.type === "error") toast(ev.text, "error");
          } catch { /* partial */ }
        }
      }
      setAttachments([]);
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, content: x.content + "\n\n*Generation stopped.*" } : x));
        toast("Generation stopped");
      } else {
        setMessages((m) => m.map((x) => x.id === asstMsg.id ? { ...x, content: `**Error:** ${(e as Error).message}` } : x));
        toast((e as Error).message, "error");
      }
    }
    setBusy(false); setStatus("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, convId, props.model, props.agent, attachments]);

  useEffect(() => {
    if (props.seed && !seedSent.current) {
      seedSent.current = true;
      const s = props.seed;
      props.clearSeed();
      setAttachments(s.attachments);
      void send(s.text, s.attachments);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.seed]);

  const feedback = async (msg: ChatMsg, value: string) => {
    setMessages((m) => m.map((x) => x.id === msg.id ? { ...x, feedback: value } : x));
    if (convId && !msg.id.startsWith("a-")) {
      try { await api(`conversations/${convId}/feedback`, { body: { messageId: msg.id, value } }); toast("Feedback saved"); }
      catch (e) { toast((e as Error).message, "error"); }
    }
  };
  const share = async (msg: ChatMsg) => {
    try {
      await api("library", { body: { kind: "shared-answer", title: msg.content.slice(0, 70), content: msg.content } });
      toast("Saved to Library — share it from there");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const lastUser = [...messages].reverse().find((m) => m.role === "user");

  return (
    <div className="chat-wrap">
      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-inner">
          {messages.length === 0 && (
            <div style={{ textAlign: "center", paddingTop: 40 }}>
              <div className="emblem-wrap"><Emblem size={64} animated /></div>
              <h2 style={{ fontSize: 24, fontWeight: 800 }}>How can NEXORA help, {props.userName.split(" ")[0]}?</h2>
              <p style={{ color: "var(--text-secondary)", marginTop: 10, fontSize: 14.5 }}>
                {props.aiConfigured ? "Full AI mode is active. Ask anything, or command an agent." : "Basic mode: real tools work now; general AI chat needs the OpenRouter key (Integrations)."}
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center", marginTop: 22 }}>
                {["What can you do?", "Research the best budget laptops", "Open example.com", "Calculate 45*12+7", "Remember that I prefer short answers"].map((s) => (
                  <button key={s} className="chip" style={{ padding: "8px 14px", cursor: "pointer" }} onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            </div>
          )}
          {meta && busy && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span className="chip emerald">Intent: {String(meta.intent)}</span>
              <span className="chip">Complexity: {String(meta.complexity)}</span>
              <span className="chip violet">Model: {String(meta.model)}</span>
              <span className={`chip ${meta.mode === "basic" ? "warn" : "emerald"}`}>{meta.mode === "basic" ? "Basic mode" : "AI mode"}</span>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`msg ${m.role}`}>
              {m.role === "assistant" && <div className="who" aria-hidden><Emblem size={32} /></div>}
              <div className="msg-body">
                <div className="msg-name">
                  {m.role === "user" ? "YOU" : "NEXORA AI"}
                  {m.createdAt && <time className="msg-time">{fmtTime(m.createdAt)}</time>}
                  {m.role === "assistant" && m.meta?.intent ? <span className="chip" style={{ fontSize: 10.5, padding: "2px 8px" }}>{String(m.meta.intent)} · {String(m.meta.mode || "")}</span> : null}
                </div>
                {m.role === "user"
                  ? <div className="msg-content user-bubble"><Markdown text={m.content} /></div>
                  : m.content ? <div className="msg-content ai-body"><Markdown text={m.content} /></div> : <span className="typing" aria-label="NEXORA is thinking"><span /><span /><span /></span>}
                {m.content && (
                  <div className="msg-actions">
                    <button onClick={() => { navigator.clipboard?.writeText(m.content); setCopied(m.id); setTimeout(() => setCopied(""), 1500); }}>
                      {copied === m.id ? <Check size={13} /> : <Copy size={13} />} Copy
                    </button>
                    {m.role === "assistant" && lastUser && (
                      <button onClick={() => send(lastUser.content)} disabled={busy}><RefreshCw size={13} /> Regenerate</button>
                    )}
                    {m.role === "user" && (
                      <button onClick={() => setEditText(m.content)}><Pencil size={13} /> Edit & resend</button>
                    )}
                    {m.role === "assistant" && (
                      <>
                        <button className={m.feedback === "up" ? "on" : ""} onClick={() => feedback(m, "up")} aria-label="Good response"><ThumbsUp size={13} /></button>
                        <button className={m.feedback === "down" ? "on" : ""} onClick={() => feedback(m, "down")} aria-label="Poor response"><ThumbsDown size={13} /></button>
                        <button onClick={() => share(m)}><Share2 size={13} /> Save to Library</button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
          {status && <div style={{ color: "var(--text-secondary)", fontSize: 13.5 }} className="pulse">{status}</div>}
        </div>
      </div>
      <div className="chat-foot">
        <div className="composer-zone">
          <Composer key={editText || "main"} initialText={editText || ""} autoFocus
            model={props.model} setModel={props.setModel} agent={props.agent} setAgent={props.setAgent}
            attachments={attachments} setAttachments={setAttachments} busy={busy}
            onSend={(t) => { setEditText(null); send(t); }}
            onStop={() => abortRef.current?.abort()} />
          <div className="chat-hint">NEXORA can make mistakes — verify important results. Consequential actions always need your approval.</div>
        </div>
      </div>
    </div>
  );
}
