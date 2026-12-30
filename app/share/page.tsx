"use client";
import React, { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Emblem, Markdown, Spinner } from "@/components/ui";
import { Link2Off, Printer, Download } from "lucide-react";
import { download } from "@/lib/client";

/** Public read-only shared conversation: /share?token=… (revocable by owner) */
export default function SharePage() {
  const [state, setState] = useState<"working" | "ok" | "fail">("working");
  const [message, setMessage] = useState("");
  const [conv, setConv] = useState<{ title: string; messages: { id: string; role: string; content: string; createdAt: string }[] } | null>(null);
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    if (!token) { setState("fail"); setMessage("This share link is missing its token."); return; }
    api<{ conversation: typeof conv }>(`share/${encodeURIComponent(token)}`)
      .then((r) => { setConv(r.conversation); setState("ok"); })
      .catch((e) => { setState("fail"); setMessage((e as Error).message); });
  }, []);
  if (state !== "ok" || !conv) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <div className="card" style={{ maxWidth: 440, width: "100%", textAlign: "center", padding: 36 }}>
          <Emblem size={56} animated />
          <h1 style={{ fontSize: 22, fontWeight: 850, margin: "18px 0 8px" }}>
            {state === "working" ? "Opening shared chat…" : "Link unavailable"}
          </h1>
          {state === "working" ? <Spinner size={22} /> : <Link2Off size={30} color="var(--danger)" style={{ margin: "6px auto" }} />}
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.65, fontSize: 14.5 }}>{message}</p>
          <a href="/" className="btn btn-primary" style={{ marginTop: 20, justifyContent: "center", width: "100%", padding: 13 }}>Open NEXORA AI</a>
        </div>
      </div>
    );
  }
  return (
    <div className="share-page">
      <header className="share-head">
        <Emblem size={40} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="brand-name">NEXORA <span>AI</span></div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Shared conversation · read-only</div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => download("nexora-shared-chat.md",
          `# ${conv.title}\n\n` + conv.messages.map((m) => `## ${m.role === "user" ? "You" : "NEXORA AI"}\n\n${m.content}`).join("\n\n---\n\n"))}>
          <Download size={14} /> Export
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => window.print()}><Printer size={14} /> Print PDF</button>
        <a href="/" className="btn btn-primary btn-sm">Try NEXORA</a>
      </header>
      <main className="chat-inner print-area" style={{ maxWidth: 820 }}>
        <h1 style={{ fontSize: 26, fontWeight: 850, letterSpacing: "-.02em" }}>{conv.title}</h1>
        {conv.messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {m.role === "assistant" && <div className="who" aria-hidden><Emblem size={32} /></div>}
            <div className="msg-body">
              <div className="msg-name">{m.role === "user" ? "YOU" : "NEXORA AI"}</div>
              {m.role === "user"
                ? <div className="msg-content user-bubble"><Markdown text={m.content} /></div>
                : <div className="msg-content ai-body"><Markdown text={m.content} /></div>}
            </div>
          </div>
        ))}
        <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 12.5, padding: "18px 0" }}>
          Shared from NEXORA AI — Intelligence Beyond Boundaries. The owner can revoke this link at any time.
        </p>
      </main>
    </div>
  );
}
