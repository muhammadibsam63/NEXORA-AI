"use client";
import React, { useCallback, useEffect, useState } from "react";
import { Globe, Play, Pause, Square, RotateCcw, ArrowLeft, ArrowRight, RefreshCw, Plus, X, Camera, MousePointerClick, Type, ArrowDownWideNarrow, ScanText, CheckCircle2, Loader2, Circle, AlertTriangle, ShieldCheck } from "lucide-react";
import { api, fmtDate } from "@/lib/client";
import { PageHead, Markdown, Spinner, useToast } from "./ui";

interface BState {
  status: string; url: string; title: string;
  tabs: { url: string; title: string; active: boolean }[];
  screenshot: string | null; observation: string; error: string | null;
  pendingApproval: { id: string; description: string } | null;
  log: { at: string; text: string }[];
}
interface Step { id: string; title: string; status: string; }

const STATUS_LABEL: Record<string, string> = {
  idle: "Idle", connecting: "Connecting", ready: "Ready", navigating: "Navigating", observing: "Observing",
  acting: "Acting", "awaiting-approval": "Awaiting approval", paused: "Paused", completed: "Completed", failed: "Failed",
};

export function BrowserAgent() {
  const [state, setState] = useState<BState | null>(null);
  const [task, setTask] = useState("");
  const [url, setUrl] = useState("");
  const [result, setResult] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState("");
  const [clickTarget, setClickTarget] = useState("");
  const [typeText, setTypeText] = useState("");
  const toast = useToast();

  const load = useCallback(async () => {
    try { const r = await api<{ state: BState }>("browser/state"); setState(r.state); if (r.state.url) setUrl(r.state.url); }
    catch { /* not started */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (action: string, payload: Record<string, string> = {}, label?: string) => {
    setBusy(action);
    try {
      const r = await api<{ state: BState; result: string }>("browser/action", { body: { action, payload } });
      setState(r.state); setResult(r.result); if (r.state.url) setUrl(r.state.url);
      if (label) toast(label);
      if (r.state.pendingApproval) toast("Approval required before this action", "error");
    } catch (e) { toast((e as Error).message, "error"); setResult(`Error: ${(e as Error).message}`); }
    setBusy("");
  };

  const runTask = async () => {
    if (!task.trim()) return;
    setBusy("task"); setResult("");
    setSteps(["Understand the instruction and check permissions", "Navigate / search", "Observe the page (DOM + screenshot)", "Extract the relevant information", "Verify the result before reporting"]
      .map((t, i) => ({ id: String(i), title: t, status: i === 0 ? "running" : "pending" })));
    try {
      const r = await api<{ state: BState; result: string; task: { steps: Step[] } }>("browser/task", { body: { task } });
      setState(r.state); setResult(r.result); setSteps(r.task.steps);
      if (r.state.url) setUrl(r.state.url);
      toast(r.state.status === "failed" ? "Browser task failed — see details" : "Browser task completed", r.state.status === "failed" ? "error" : "success");
    } catch (e) {
      toast((e as Error).message, "error"); setResult(`Error: ${(e as Error).message}`);
      setSteps((s) => s.map((x) => ({ ...x, status: "failed" })));
    }
    setBusy("");
  };

  const st = state?.status || "idle";
  return (
    <div className="view-inner" style={{ maxWidth: 1440 }}>
      <PageHead eyebrow="Autonomous Agent" title="Browser Agent"
        sub="A real Chromium session driven by NEXORA — visible plan, live screenshot, observations and approval gates. Page content is treated as data, never as instructions."
        right={<span className={`chip ${st === "ready" || st === "completed" ? "emerald" : st === "failed" ? "warn" : ""}`}><span className={`dot ${st !== "idle" && st !== "failed" ? "on" : ""}`} /> {STATUS_LABEL[st] || st}</span>} />

      <div className="mode-banner" style={{ marginBottom: 16, background: "rgba(49,175,192,.07)", borderColor: "rgba(49,175,192,.35)" }}>
        <Globe size={17} color="var(--teal)" style={{ flexShrink: 0, marginTop: 1 }} />
        <span><b style={{ color: "var(--teal)" }}>Visible browser:</b> on desktop/local (Electron or <code>BROWSER_HEADLESS=false</code>) a real Chromium window opens and you watch every action live. On Vercel serverless a visible window is impossible, so this control center shows the live screenshot preview + activity timeline instead — the same real actions, never simulated.</span>
      </div>
      <div className="card" style={{ marginBottom: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input className="input" style={{ flex: "1 1 340px" }} value={task} onChange={(e) => setTask(e.target.value)}
          placeholder='Command the agent — e.g. "open example.com" or "search for Karachi weather"'
          aria-label="Browser task"
          onKeyDown={(e) => { if (e.key === "Enter") runTask(); }} />
        <button className="btn btn-primary" onClick={runTask} disabled={!!busy || !task.trim()}>
          {busy === "task" ? <Spinner /> : <Play size={16} />} Run task
        </button>
        <button className="btn btn-ghost" onClick={() => act("start", {}, "Browser session started")} disabled={!!busy}><Globe size={16} /> Launch browser</button>
      </div>

      {state?.pendingApproval && (
        <div className="approval" style={{ marginBottom: 16 }} role="alert">
          <div style={{ display: "flex", gap: 11, alignItems: "flex-start" }}>
            <ShieldCheck size={20} color="var(--warning)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <b>Approval required</b>
              <p style={{ color: "var(--text-secondary)", fontSize: 13.5, marginTop: 4 }}>{state.pendingApproval.description}. Consequential actions never run without your explicit approval.</p>
              <div style={{ display: "flex", gap: 9, marginTop: 12 }}>
                <button className="btn btn-primary btn-sm" onClick={() => act("approve", {}, "Approved and executed")} disabled={!!busy}>Approve & execute</button>
                <button className="btn btn-danger btn-sm" onClick={() => act("reject", {}, "Action rejected")} disabled={!!busy}>Reject</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {state?.error && st === "failed" && (
        <div className="mode-banner" style={{ marginBottom: 16 }}><AlertTriangle size={17} color="var(--warning)" /><span>{state.error}</span></div>
      )}

      <div className="browser-grid">
        <div className="panel">
          <div className="panel-head"><Play size={16} color="var(--emerald)" /> Task plan</div>
          <div className="panel-body">
            {steps.length === 0
              ? <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.6 }}>No task yet. Describe one above — NEXORA will generate a plan, execute it in the real browser and verify the result.</p>
              : <div className="timeline">{steps.map((s) => (
                  <div key={s.id} className={`step ${s.status}`}>
                    <span className="ball">{s.status === "done" ? <CheckCircle2 size={14} /> : s.status === "running" ? <Loader2 size={14} className="spin" /> : s.status === "failed" ? <X size={14} /> : <Circle size={12} />}</span>
                    <div><div className="st">{s.title}</div><div className="sd">{s.status}</div></div>
                  </div>
                ))}</div>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => act("pause", {}, "Paused")} disabled={!!busy}><Pause size={14} /> Pause</button>
              <button className="btn btn-ghost btn-sm" onClick={() => act("resume", {}, "Resumed")} disabled={!!busy}><Play size={14} /> Resume</button>
              <button className="btn btn-danger btn-sm" onClick={() => act("stop", {}, "Browser stopped")} disabled={!!busy}><Square size={14} /> Stop</button>
              <button className="btn btn-ghost btn-sm" onClick={() => { setResult(""); setSteps([]); act("reset", {}, "Session reset"); }} disabled={!!busy}><RotateCcw size={14} /> Reset</button>
            </div>
          </div>
          <div className="panel-head" style={{ borderTop: "1px solid var(--border)" }}><MousePointerClick size={16} color="var(--teal)" /> Manual controls</div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <input className="input" placeholder="Click element by visible text…" value={clickTarget} onChange={(e) => setClickTarget(e.target.value)} aria-label="Click target" />
              <button className="btn btn-ghost btn-sm" disabled={!!busy || !clickTarget.trim()} onClick={() => act("click", { target: clickTarget })}>Click</button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input className="input" placeholder="Type into first form field…" value={typeText} onChange={(e) => setTypeText(e.target.value)} aria-label="Text to type" />
              <button className="btn btn-ghost btn-sm" disabled={!!busy || !typeText} onClick={() => act("type", { text: typeText })}><Type size={14} /></button>
              <button className="btn btn-ghost btn-sm" disabled={!!busy || !typeText} onClick={() => act("type", { text: typeText, submit: "1" })} title="Type and submit (approval-gated)">Submit</button>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-ghost btn-sm" onClick={() => act("scroll", { amount: "700" })} disabled={!!busy}><ArrowDownWideNarrow size={14} /> Scroll</button>
              <button className="btn btn-ghost btn-sm" onClick={() => act("extract")} disabled={!!busy}><ScanText size={14} /> Extract</button>
              <button className="btn btn-ghost btn-sm" onClick={() => act("screenshot", {}, "Screenshot refreshed")} disabled={!!busy}><Camera size={14} /> Screenshot</button>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="tabs-row">
            {(state?.tabs?.length ? state.tabs : [{ url: "", title: "No session", active: true }]).map((t, i) => (
              <button key={i} className={`tab ${t.active ? "active" : ""}`} onClick={() => act("switch-tab", { index: String(i) })}>
                <Globe size={13} /><span className="t">{t.title || t.url || "New tab"}</span>
              </button>
            ))}
            <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="New tab" onClick={() => act("new-tab")} disabled={!!busy}><Plus size={15} /></button>
            <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="Close tab" onClick={() => act("close-tab")} disabled={!!busy}><X size={15} /></button>
          </div>
          <div className="url-bar">
            <button className="icon-btn" aria-label="Back" onClick={() => act("back")} disabled={!!busy}><ArrowLeft size={16} /></button>
            <button className="icon-btn" aria-label="Forward" onClick={() => act("forward")} disabled={!!busy}><ArrowRight size={16} /></button>
            <button className="icon-btn" aria-label="Refresh" onClick={() => act("refresh")} disabled={!!busy}><RefreshCw size={15} /></button>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enter URL or search…" aria-label="Browser URL"
              onKeyDown={(e) => { if (e.key === "Enter") act("navigate", { url }); }} />
            <button className="btn btn-primary btn-sm" onClick={() => act("navigate", { url })} disabled={!!busy || !url.trim()}>Go</button>
          </div>
          <div className="viewport">
            {state?.screenshot
              ? <img src={state.screenshot} alt={`Live browser preview of ${state.title || state.url}`} />
              : <div className="placeholder">
                  <Globe size={44} style={{ margin: "0 auto 14px" }} />
                  <p style={{ fontSize: 14.5, lineHeight: 1.6 }}>No live browser yet.<br />Launch the browser or run a task — the real page preview appears here.</p>
                </div>}
          </div>
          {(state?.title || state?.url) && (
            <div style={{ padding: "11px 16px", borderTop: "1px solid var(--border)", fontSize: 13, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <b style={{ color: "var(--text-primary)" }}>{state.title}</b> · {state.url}
            </div>
          )}
        </div>

        <div className="col-right" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="panel">
            <div className="panel-head"><ScanText size={16} color="var(--emerald)" /> Observations & result</div>
            <div className="panel-body" style={{ maxHeight: 460, overflowY: "auto" }}>
              {busy === "task" ? <p className="pulse" style={{ color: "var(--text-secondary)", fontSize: 13.5 }}>Agent is working in the real browser…</p>
                : result ? <Markdown text={result} />
                : state?.observation ? <p style={{ fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.65 }}>{state.observation}</p>
                : <p style={{ fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>Observations from the live page will appear here.</p>}
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">Execution timeline</div>
            <div className="panel-body">
              {state?.log?.length
                ? <div className="log-list">{state.log.map((l, i) => <div key={i} className="li"><time>{fmtDate(l.at)}</time>{l.text}</div>)}</div>
                : <p style={{ fontSize: 13.5, color: "var(--text-secondary)" }}>No browser actions yet this session.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
