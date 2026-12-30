"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Search, ExternalLink, Download, Trash2, FileText, Upload, Send, Code2, Play, Save, Plus, Sparkles, PenLine, Lightbulb, Wand2, Clapperboard, ImageIcon, AlertTriangle, CheckCircle2, XCircle, Bookmark, BookmarkCheck, Quote } from "lucide-react";
import { api, download, fmtBytes, fmtDate } from "@/lib/client";
import { PageHead, Markdown, Spinner, Empty, Modal, useToast } from "./ui";

/* ---------------- Research ---------------- */
interface Source { title: string; url: string; snippet: string; accessible: boolean; }
interface Report { id: string; query: string; depth: string; sources: Source[]; findings: string[]; comparison: string; limitations: string; conclusion: string; synthesis: string; createdAt: string; }

export function Research() {
  const [query, setQuery] = useState("");
  const [depth, setDepth] = useState("standard");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [reports, setReports] = useState<Report[]>([]);
  const [active, setActive] = useState<Report | null>(null);
  const [bookmarks, setBookmarks] = useState<{ id: string; title: string; url: string; snippet: string; createdAt: string }[]>([]);
  const toast = useToast();
  const loadBookmarks = useCallback(() => {
    api<{ items: typeof bookmarks }>("bookmarks").then((r) => setBookmarks(r.items)).catch(() => {});
  }, []);
  useEffect(() => { loadBookmarks(); }, [loadBookmarks]);
  const toggleBookmark = async (src: Source) => {
    const existing = bookmarks.find((b) => b.url === src.url);
    try {
      if (existing) {
        await api(`bookmarks/${existing.id}`, { method: "DELETE" });
        toast("Bookmark removed");
      } else {
        await api("bookmarks", { body: { title: src.title, url: src.url, snippet: src.snippet, source: active?.query || "" } });
        toast("Source bookmarked");
      }
      loadBookmarks();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const exportCitations = (format: "md" | "bib") => {
    if (!active) return;
    if (format === "md") {
      download(`nexora-citations-${active.id.slice(0, 8)}.md`,
        `# Citations — ${active.query}\n\n` + active.sources.map((x, i) => `${i + 1}. ${x.title}. ${x.url} (accessed ${new Date().toLocaleDateString()})`).join("\n") + "\n");
    } else {
      download(`nexora-citations-${active.id.slice(0, 8)}.bib`,
        active.sources.map((x, i) => `@misc{nexora${i + 1},\n  title = {${x.title.replace(/[{}]/g, "")}},\n  howpublished = {\\url{${x.url}}},\n  note = {Accessed ${new Date().toISOString().slice(0, 10)} via NEXORA Deep Research}\n}`).join("\n\n") + "\n",
        "text/plain");
    }
    toast(format === "md" ? "Citations exported (Markdown)" : "Citations exported (BibTeX)");
  };
  const load = useCallback(async () => {
    try { const r = await api<{ reports: Report[] }>("research"); setReports(r.reports); if (!active && r.reports[0]) setActive(r.reports[0]); } catch { /* empty */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    if (!query.trim()) return;
    setBusy(true); setStage(1);
    const timers = [setTimeout(() => setStage(2), 2500), setTimeout(() => setStage(3), 6000), setTimeout(() => setStage(4), 10000)];
    try {
      const r = await api<{ report: Report }>("research", { body: { query, depth } });
      setActive(r.report); setReports((x) => [r.report, ...x]);
      toast("Research report ready with real sources");
    } catch (e) { toast((e as Error).message, "error"); }
    timers.forEach(clearTimeout); setBusy(false); setStage(0);
  };
  const exportMd = (r: Report) => download(`nexora-research-${r.id.slice(0, 8)}.md`,
    `# Research: ${r.query}\n\n## Key findings\n${r.findings.map((f) => `- ${f}`).join("\n")}\n\n## Comparison\n${r.comparison}\n\n## Limitations\n${r.limitations}\n\n## Conclusion\n${r.conclusion}\n\n## Sources\n${r.sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})${s.accessible ? "" : " (inaccessible)"}`).join("\n")}\n`);

  return (
    <div className="view-inner">
      <PageHead eyebrow="Intelligence" title="Deep Research"
        sub="Real web search, real source reading, deduplicated findings with numbered citations. Sources that cannot be accessed are marked — never invented." />
      <div className="card" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <input className="input" style={{ flex: "1 1 320px" }} value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Research question — e.g. best budget laptops 2026" aria-label="Research question"
          onKeyDown={(e) => { if (e.key === "Enter") run(); }} />
        <div className="seg" role="tablist" aria-label="Research depth">
          {["quick", "standard", "deep"].map((d) => <button key={d} className={depth === d ? "on" : ""} onClick={() => setDepth(d)}>{d[0].toUpperCase() + d.slice(1)}</button>)}
        </div>
        <button className="btn btn-primary" onClick={run} disabled={busy || !query.trim()}>{busy ? <Spinner /> : <Search size={16} />} Research</button>
      </div>
      {busy && (
        <div className="card" style={{ marginBottom: 18 }}>
          {["Searching the web", "Reading top sources", "Deduplicating and ranking findings", "Building the cited report"].map((s, i) => (
            <div key={s} style={{ display: "flex", gap: 11, alignItems: "center", padding: "7px 0", color: stage > i ? "var(--text-primary)" : "var(--text-muted)", fontSize: 14 }}>
              {stage > i + 1 ? <CheckCircle2 size={17} color="var(--emerald)" /> : stage === i + 1 ? <Spinner size={17} /> : <span style={{ width: 17, textAlign: "center" }}>·</span>} {s}
            </div>
          ))}
          <div className="progress-track" style={{ marginTop: 12 }}><div className="progress-fill" style={{ width: `${stage * 25}%` }} /></div>
        </div>
      )}
      <div className="split">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)" }}>SAVED REPORTS</h3>
          {reports.length === 0 && <Empty icon={<Search size={34} />} title="No research yet" text="Run your first research above. Reports are saved here with their sources." />}
          {bookmarks.length > 0 && (
            <>
              <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)", marginTop: 16 }}>BOOKMARKED SOURCES ({bookmarks.length})</h3>
              {bookmarks.slice(0, 10).map((b) => (
                <div key={b.id} className="file-row">
                  <BookmarkCheck size={16} color="var(--emerald)" style={{ flexShrink: 0 }} />
                  <a href={b.url} target="_blank" rel="noreferrer" style={{ flex: 1, minWidth: 0, color: "var(--text-primary)" }}>
                    <span style={{ display: "block", fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.title}</span>
                    <span style={{ fontSize: 11.5, color: "var(--teal)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>{b.url}</span>
                  </a>
                  <button className="icon-btn" aria-label="Remove bookmark" onClick={async () => {
                    await api(`bookmarks/${b.id}`, { method: "DELETE" }); loadBookmarks(); toast("Bookmark removed");
                  }}><Trash2 size={14} /></button>
                </div>
              ))}
            </>
          )}
          {reports.map((r) => (
            <button key={r.id} className={`file-row ${active?.id === r.id ? "active" : ""}`} onClick={() => setActive(r)}>
              <Search size={17} color="var(--teal)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.query}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.sources.length} sources · {r.depth} · {fmtDate(r.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
        <div>
          {active ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 800 }}>{active.query}</h2>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => exportMd(active)}><Download size={14} /> Export</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => exportCitations("md")}><Quote size={14} /> Citations .md</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => exportCitations("bib")}><Quote size={14} /> BibTeX</button>
                    <button className="btn btn-danger btn-sm" onClick={async () => { await api(`research/${active.id}`, { method: "DELETE" }); setReports((x) => x.filter((r) => r.id !== active.id)); setActive(null); toast("Report deleted"); }}><Trash2 size={14} /></button>
                  </div>
                </div>
                <span className="chip emerald">{active.sources.filter((s) => s.accessible).length}/{active.sources.length} sources read</span>{" "}
                <span className="chip">{active.depth} depth</span>
                <h3 style={{ margin: "20px 0 10px", fontSize: 15 }}>Key findings</h3>
                {active.findings.length
                  ? <ul style={{ marginLeft: 20, lineHeight: 1.7, fontSize: 14.5, color: "var(--text-secondary)" }}>{active.findings.map((f, i) => <li key={i} style={{ margin: "7px 0" }}>{f}</li>)}</ul>
                  : <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>No directly relevant passage was found in the readable sources. The real source cards below can be opened to verify manually.</p>}
                <h3 style={{ margin: "20px 0 8px", fontSize: 15 }}>Synthesis</h3>
                <Markdown text={active.synthesis} />
                <h3 style={{ margin: "20px 0 8px", fontSize: 15 }}>Source comparison</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: 14.5, lineHeight: 1.65 }}>{active.comparison}</p>
                <h3 style={{ margin: "20px 0 8px", fontSize: 15 }}>Limitations</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: 14.5, lineHeight: 1.65 }}>{active.limitations}</p>
                <h3 style={{ margin: "20px 0 8px", fontSize: 15 }}>Conclusion</h3>
                <p style={{ fontSize: 14.5, lineHeight: 1.65 }}>{active.conclusion}</p>
              </div>
              <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)" }}>SOURCES</h3>
              {active.sources.map((s, i) => (
                <div key={i} className="source-card">
                  <span className="source-num">{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <a href={s.url} target="_blank" rel="noreferrer" style={{ fontWeight: 700, fontSize: 14.5, color: "var(--text-primary)" }}>{s.title} <ExternalLink size={13} style={{ verticalAlign: -2 }} /></a>
                    <div style={{ fontSize: 12, color: "var(--teal)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", margin: "3px 0" }}>{s.url}</div>
                    <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>{s.snippet}</p>
                  </div>
                  <span style={{ display: "flex", flexDirection: "column", gap: 7, alignItems: "flex-end" }}>
                    {s.accessible
                      ? <span className="chip emerald"><CheckCircle2 size={12} /> Read</span>
                      : <span className="chip warn"><XCircle size={12} /> Inaccessible</span>}
                    <button className="btn btn-ghost btn-sm" onClick={() => toggleBookmark(s)}
                      aria-label={bookmarks.some((b) => b.url === s.url) ? "Remove bookmark" : "Bookmark source"}>
                      {bookmarks.some((b) => b.url === s.url) ? <BookmarkCheck size={14} color="var(--emerald)" /> : <Bookmark size={14} />}
                      {bookmarks.some((b) => b.url === s.url) ? "Saved" : "Bookmark"}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          ) : !busy && <Empty icon={<Search size={36} />} title="Your report will appear here" text="Findings, comparison, limitations, conclusion and clickable source cards — all grounded in pages NEXORA actually read." />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Documents ---------------- */
interface Doc { id: string; name: string; kind: string; size: number; summary: string; table?: string[][]; meta: Record<string, unknown>; chars: number; preview?: string; createdAt: string; }

export function Documents() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [active, setActive] = useState<Doc | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const load = useCallback(async () => {
    try { const r = await api<{ documents: Doc[] }>("documents"); setDocs(r.documents); } catch { /* empty */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  const upload = async (files: FileList | File[]) => {
    setBusy(true);
    try {
      for (const f of Array.from(files).slice(0, 5)) {
        const form = new FormData(); form.append("file", f);
        const r = await api<{ document: Doc }>("documents", { form });
        setDocs((d) => [r.document, ...d]); setActive(r.document); setAnswer("");
        toast(`Analyzed ${f.name}`);
      }
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  };
  const open = async (d: Doc) => {
    try { const r = await api<{ document: Doc }>(`documents/${d.id}`); setActive(r.document); setAnswer(""); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const ask = async () => {
    if (!active || !question.trim()) return;
    setAsking(true);
    try { const r = await api<{ answer: string; mode: string }>(`documents/${active.id}/ask`, { body: { question } }); setAnswer(r.answer); }
    catch (e) { toast((e as Error).message, "error"); }
    setAsking(false);
  };

  return (
    <div className="view-inner">
      <PageHead eyebrow="Intelligence" title="Document Intelligence"
        sub="Upload PDF, DOCX, TXT, CSV, XLSX, JSON or images. Real text extraction, summaries, table views and grounded Q&A — private to your workspace." />
      <div className={`dropzone ${drag ? "drag" : ""}`} role="button" tabIndex={0} aria-label="Upload documents"
        onClick={() => fileRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter") fileRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
        {busy ? <Spinner size={34} /> : <Upload size={34} color="var(--emerald)" style={{ margin: "0 auto" }} />}
        <h3 style={{ marginTop: 14, fontSize: 16 }}>{busy ? "Extracting and analyzing…" : "Drag & drop documents here"}</h3>
        <p style={{ color: "var(--text-secondary)", fontSize: 13.5, marginTop: 6 }}>or click to browse · PDF · DOCX · CSV · XLSX · TXT · MD · JSON · images · max 10 MB</p>
      </div>
      <input ref={fileRef} type="file" multiple hidden accept=".txt,.md,.csv,.json,.pdf,.docx,.xlsx,.xls,.png,.jpg,.jpeg,.webp,.gif"
        onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ""; }} />
      <div className="split" style={{ marginTop: 20 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)" }}>YOUR DOCUMENTS ({docs.length})</h3>
          {docs.length === 0 && <Empty icon={<FileText size={34} />} title="Nothing uploaded yet" text="Documents you analyze stay private to your account and can be attached to chat." />}
          {docs.map((d) => (
            <div key={d.id} className={`file-row ${active?.id === d.id ? "active" : ""}`} onClick={() => open(d)} role="button" tabIndex={0}>
              <FileText size={18} color="var(--emerald)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{d.kind.toUpperCase()} · {fmtBytes(d.size)} · {fmtDate(d.createdAt)}</span>
              </span>
              <button className="icon-btn" aria-label={`Delete ${d.name}`} onClick={async (e) => { e.stopPropagation(); await api(`documents/${d.id}`, { method: "DELETE" }); setDocs((x) => x.filter((y) => y.id !== d.id)); if (active?.id === d.id) setActive(null); toast("Document deleted"); }}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
        <div>
          {active ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <h2 style={{ fontSize: 18, fontWeight: 800, wordBreak: "break-word" }}>{active.name}</h2>
                  <button className="btn btn-ghost btn-sm" onClick={() => download(`${active.name}.nexora-report.md`, `# ${active.name}\n\n## Summary\n${active.summary}\n\n## Extracted text (preview)\n${active.preview || ""}`)}><Download size={14} /> Export report</button>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "12px 0" }}>
                  <span className="chip emerald">{active.kind.toUpperCase()}</span>
                  <span className="chip">{fmtBytes(active.size)}</span>
                  <span className="chip">{active.chars.toLocaleString()} characters extracted</span>
                  {Object.entries(active.meta || {}).filter(([k]) => ["pages", "rows", "columns", "words", "width", "height"].includes(k)).map(([k, v]) => (
                    <span key={k} className="chip">{k}: {String(v)}</span>
                  ))}
                </div>
                <h3 style={{ fontSize: 14, margin: "14px 0 8px" }}>Summary</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: 14.5, lineHeight: 1.7 }}>{active.summary}</p>
                {active.preview && <>
                  <h3 style={{ fontSize: 14, margin: "18px 0 8px" }}>Extracted text preview</h3>
                  <div className="terminal" style={{ color: "var(--text-secondary)", fontFamily: "inherit", fontSize: 13.5 }}>{active.preview.slice(0, 2400)}</div>
                </>}
              </div>
              {active.table && active.table.length > 0 && (
                <div className="card">
                  <h3 style={{ fontSize: 14, marginBottom: 12 }}>Table view ({active.table.length} rows)</h3>
                  <div className="table-scroll"><table className="data">
                    <thead><tr>{active.table[0].map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                    <tbody>{active.table.slice(1, 51).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
                  </table></div>
                </div>
              )}
              <div className="card">
                <h3 style={{ fontSize: 14, marginBottom: 12 }}>Ask this document</h3>
                <div style={{ display: "flex", gap: 9 }}>
                  <input className="input" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Question grounded in this document…" aria-label="Document question"
                    onKeyDown={(e) => { if (e.key === "Enter") ask(); }} />
                  <button className="btn btn-primary" onClick={ask} disabled={asking || !question.trim()}>{asking ? <Spinner /> : <Send size={15} />} Ask</button>
                </div>
                {answer && <div style={{ marginTop: 16 }}><Markdown text={answer} /></div>}
              </div>
            </div>
          ) : <Empty icon={<FileText size={36} />} title="Select a document" text="Summary, metadata, table view and grounded Q&A appear here. Answers only quote the document itself in Basic mode." />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Coding ---------------- */
export function Coding() {
  const [files, setFiles] = useState<{ path: string; size: number }[]>([]);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activePath, setActivePath] = useState("");
  const [content, setContent] = useState("");
  const [savedContent, setSavedContent] = useState("");
  const [diff, setDiff] = useState<{ type: string; text: string }[] | null>(null);
  const [term, setTerm] = useState("$ NEXORA sandbox terminal — allowlisted commands only.\nTry: node hello.js · npm test · ls · cat README.md");
  const [cmd, setCmd] = useState("");
  const [running, setRunning] = useState(false);
  const [assistQ, setAssistQ] = useState("");
  const [assistA, setAssistA] = useState("");
  const [assisting, setAssisting] = useState(false);
  const [newFile, setNewFile] = useState<string | null>(null);
  const toast = useToast();

  const loadTree = useCallback(async () => {
    try { const r = await api<{ files: { path: string; size: number }[] }>("coding/tree"); setFiles(r.files); } catch (e) { toast((e as Error).message, "error"); }
  }, [toast]);
  useEffect(() => { loadTree(); }, [loadTree]);

  const openFile = async (path: string) => {
    try {
      const r = await api<{ content: string }>(`coding/file?path=${encodeURIComponent(path)}`);
      setActivePath(path); setContent(r.content); setSavedContent(r.content); setDiff(null);
      setOpenTabs((t) => t.includes(path) ? t : [...t, path]);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const reviewDiff = async () => {
    try { const r = await api<{ diff: { type: string; text: string }[] }>("coding/diff", { body: { path: activePath, content } }); setDiff(r.diff); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  const save = async () => {
    try {
      const r = await api<{ files: { path: string; size: number }[] }>("coding/file", { body: { path: activePath, content } });
      setFiles(r.files); setSavedContent(content); setDiff(null); toast(`Saved ${activePath}`);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const run = async (command: string) => {
    if (!command.trim()) return;
    setRunning(true); setTerm((t) => `${t}\n\n$ ${command}`);
    try {
      const r = await api<{ output: string; exitCode: number }>("coding/run", { body: { command } });
      setTerm((t) => `${t}\n${r.output}\n[exit ${r.exitCode}]`);
    } catch (e) { setTerm((t) => `${t}\nError: ${(e as Error).message}`); }
    setRunning(false); setCmd("");
  };
  const assist = async () => {
    if (!assistQ.trim()) return;
    setAssisting(true);
    try { const r = await api<{ answer: string; mode: string }>("coding/assist", { body: { prompt: assistQ, path: activePath } }); setAssistA(r.answer); }
    catch (e) { toast((e as Error).message, "error"); }
    setAssisting(false);
  };
  const dirty = content !== savedContent;

  return (
    <div className="view-inner" style={{ maxWidth: 1440 }}>
      <PageHead eyebrow="Intelligence" title="Coding Agent"
        sub="An isolated sandbox workspace — your files, diff review before applying, and a terminal that only runs allowlisted commands. Path traversal is blocked server-side." />
      <div className="browser-grid" style={{ gridTemplateColumns: "250px 1fr 320px" }}>
        <div className="panel">
          <div className="panel-head"><Code2 size={16} color="var(--emerald)" /> Explorer
            <button className="icon-btn" style={{ marginLeft: "auto", width: 28, height: 28 }} aria-label="New file" onClick={() => setNewFile("")}><Plus size={15} /></button>
          </div>
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 3, padding: 10 }}>
            {files.map((f) => (
              <button key={f.path} className="recent-item" style={{ background: activePath === f.path ? "var(--surface-hover)" : undefined, color: activePath === f.path ? "var(--text-primary)" : undefined }} onClick={() => openFile(f.path)}>
                <FileText size={14} /><span className="t">{f.path}</span><span style={{ fontSize: 11, color: "var(--text-muted)" }}>{fmtBytes(f.size)}</span>
              </button>
            ))}
            {activePath && (
              <button className="btn btn-danger btn-sm" style={{ marginTop: 10 }} onClick={async () => {
                const r = await api<{ files: { path: string; size: number }[] }>("coding/file", { method: "DELETE", body: { path: activePath } });
                setFiles(r.files); setOpenTabs((t) => t.filter((x) => x !== activePath)); setActivePath(""); setContent(""); toast(`Deleted ${activePath}`);
              }}><Trash2 size={13} /> Delete {activePath}</button>
            )}
          </div>
        </div>
        <div>
          <div className="panel" style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
            <div className="tabs-row" style={{ paddingTop: 10 }}>
              {openTabs.length === 0 && <span style={{ fontSize: 13, color: "var(--text-muted)", padding: "4px 6px 10px" }}>Open a file from the explorer</span>}
              {openTabs.map((t) => (
                <button key={t} className={`tab ${t === activePath ? "active" : ""}`} onClick={() => openFile(t)}>
                  <span className="t">{t}{t === activePath && dirty ? " ●" : ""}</span>
                </button>
              ))}
            </div>
          </div>
          <textarea className="editor" value={content} onChange={(e) => setContent(e.target.value)} spellCheck={false}
            placeholder="// Select a file to edit. Changes are reviewed as a diff before applying."
            aria-label="Code editor" disabled={!activePath} />
          <div style={{ display: "flex", gap: 9, marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn btn-ghost btn-sm" onClick={reviewDiff} disabled={!activePath || !dirty}>Review diff</button>
            <button className="btn btn-primary btn-sm" onClick={save} disabled={!activePath || !dirty}><Save size={14} /> Apply & save</button>
            {dirty && <span className="chip warn">Unsaved changes</span>}
          </div>
          {diff && (
            <div className="panel" style={{ marginTop: 14 }}>
              <div className="panel-head">Diff preview — {activePath}</div>
              <div style={{ padding: "10px 0", maxHeight: 320, overflowY: "auto" }}>
                {diff.filter((d) => d.type !== "same" || true).slice(0, 200).map((d, i) => (
                  <div key={i} className={`diff-line ${d.type}`}>{d.type === "add" ? "+ " : d.type === "del" ? "− " : "  "}{d.text}</div>
                ))}
              </div>
            </div>
          )}
          <div className="panel" style={{ marginTop: 16 }}>
            <div className="panel-head"><Play size={15} color="var(--teal)" /> Terminal <span className="chip" style={{ marginLeft: "auto" }}>allowlist enforced</span></div>
            <div className="panel-body">
              <div className="terminal">{term}</div>
              <div style={{ display: "flex", gap: 9, marginTop: 11 }}>
                <input className="input" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="node hello.js · npm test · ls · cat README.md" aria-label="Terminal command"
                  onKeyDown={(e) => { if (e.key === "Enter") run(cmd); }} style={{ fontFamily: "ui-monospace,monospace" }} />
                <button className="btn btn-primary btn-sm" onClick={() => run(cmd)} disabled={running || !cmd.trim()}>{running ? <Spinner /> : <Play size={14} />} Run</button>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {["node hello.js", "npm test", "ls"].map((c) => <button key={c} className="chip" style={{ cursor: "pointer" }} onClick={() => run(c)}>{c}</button>)}
              </div>
            </div>
          </div>
        </div>
        <div className="panel col-right">
          <div className="panel-head"><Sparkles size={16} color="var(--violet)" /> AI coding assistant</div>
          <div className="panel-body">
            <textarea className="input" rows={4} value={assistQ} onChange={(e) => setAssistQ(e.target.value)}
              placeholder={activePath ? `Ask about ${activePath} — explain, fix, refactor…` : "Open a file, then ask for help…"} aria-label="Coding assistant prompt" />
            <button className="btn btn-primary btn-sm" style={{ marginTop: 11 }} onClick={assist} disabled={assisting || !assistQ.trim()}>
              {assisting ? <Spinner /> : <Sparkles size={14} />} Ask assistant
            </button>
            {assistA && <div style={{ marginTop: 16, maxHeight: 520, overflowY: "auto" }}><Markdown text={assistA} /></div>}
          </div>
        </div>
      </div>
      {newFile !== null && (
        <Modal title="Create file in sandbox" onClose={() => setNewFile(null)}>
          <label className="field" htmlFor="nf">File path (relative to sandbox)</label>
          <input id="nf" className="input" value={newFile} onChange={(e) => setNewFile(e.target.value)} placeholder="src/new-file.js" autoFocus />
          <div style={{ display: "flex", gap: 9, marginTop: 18, justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" onClick={() => setNewFile(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={!newFile.trim()} onClick={async () => {
              try {
                const r = await api<{ files: { path: string; size: number }[] }>("coding/file", { body: { path: newFile.trim(), content: "// New file created in NEXORA sandbox\n" } });
                setFiles(r.files); toast(`Created ${newFile}`); const p = newFile.trim(); setNewFile(null); openFile(p);
              } catch (e) { toast((e as Error).message, "error"); }
            }}>Create</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Creative ---------------- */
const TOOLS = [
  { id: "draft", label: "Draft", icon: PenLine, hint: "Turn a brief into a structured draft" },
  { id: "rewrite", label: "Rewrite", icon: Wand2, hint: "Clearer, stronger, same meaning" },
  { id: "brainstorm", label: "Brainstorm", icon: Lightbulb, hint: "Ten distinct directions" },
  { id: "prompt", label: "Prompt Improver", icon: Sparkles, hint: "Sharpen any AI prompt" },
  { id: "script", label: "Video Script", icon: Clapperboard, hint: "Hook, scenes, CTA" },
  { id: "image-prompt", label: "Image Prompt Enhancer", icon: ImageIcon, hint: "Production-ready image prompts" },
  { id: "image", label: "Image Generation", icon: ImageIcon, hint: "Needs an image provider" },
];

export function Creative({ aiConfigured, go }: { aiConfigured: boolean; go: (v: string) => void }) {
  const [tool, setTool] = useState("draft");
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState("");
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ id: string; title: string; kind: string; content: string; createdAt: string }[]>([]);
  const toast = useToast();
  const load = useCallback(async () => {
    try { const r = await api<{ items: { id: string; title: string; kind: string; content: string; createdAt: string }[] }>("library"); setHistory(r.items.filter((i) => i.kind.startsWith("creative:"))); } catch { /* empty */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    if (!prompt.trim()) return;
    setBusy(true); setResult("");
    try {
      const r = await api<{ result: string; mode: string }>("creative", { body: { tool, prompt } });
      setResult(r.result); setMode(r.mode); load(); toast("Saved to Library");
    } catch (e) { toast((e as Error).message, "error"); setResult(`**Setup needed:** ${(e as Error).message}`); }
    setBusy(false);
  };

  return (
    <div className="view-inner">
      <PageHead eyebrow="Intelligence" title="Creative Studio"
        sub={aiConfigured ? "Full AI generation is active. Results are saved to your Library." : "Basic mode uses honest structured templates — clearly labelled. Full AI generation unlocks with the OpenRouter key."} />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", marginBottom: 18 }}>
        {TOOLS.map((t) => (
          <button key={t.id} className="quick-card" style={{ borderColor: tool === t.id ? "rgba(32,214,160,.6)" : undefined }} onClick={() => setTool(t.id)}>
            <div className="ic" style={{ background: "rgba(105,85,232,.13)", color: "#A79BFF", marginTop: 0 }}><t.icon size={20} /></div>
            <h3>{t.label}</h3><p>{t.hint}</p>
          </button>
        ))}
      </div>
      {tool === "image" && (
        <div className="mode-banner" style={{ marginBottom: 16 }}>
          <AlertTriangle size={17} color="var(--warning)" />
          <span><b>Image generation is not configured.</b> It needs an image-provider API key (<code>IMAGE_PROVIDER_API_KEY</code>). NEXORA never shows fake generated images. Meanwhile the <button style={{ color: "var(--emerald)", fontWeight: 700 }} onClick={() => setTool("image-prompt")}>Image Prompt Enhancer</button> crafts production-ready prompts, or see <button style={{ color: "var(--emerald)", fontWeight: 700 }} onClick={() => go("integrations")}>Integrations</button>.</span>
        </div>
      )}
      <div className="split-wide">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card">
            <label className="field" htmlFor="cp">Your brief / text</label>
            <textarea id="cp" className="input" rows={6} value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder={tool === "rewrite" ? "Paste the text to rewrite…" : "Describe what to create…"} />
            <button className="btn btn-primary" style={{ marginTop: 14 }} onClick={generate} disabled={busy || !prompt.trim()}>
              {busy ? <Spinner /> : <Sparkles size={16} />} Generate
            </button>
          </div>
          {result && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <span className={`chip ${mode === "ai" ? "emerald" : "warn"}`}>{mode === "ai" ? "AI generated" : "Basic mode template"}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => download("nexora-creative.md", result)}><Download size={14} /> Export</button>
              </div>
              <Markdown text={result} />
            </div>
          )}
        </div>
        <div>
          <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)", marginBottom: 12 }}>HISTORY (LIBRARY)</h3>
          {history.length === 0
            ? <Empty icon={<PaletteIcon />} title="No creations yet" text="Generated work is saved to your Library automatically." />
            : <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {history.slice(0, 12).map((h) => (
                  <button key={h.id} className="file-row" onClick={() => { setResult(h.content); setMode(""); }}>
                    <Sparkles size={16} color="#A79BFF" style={{ flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 600, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.title}</span>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{h.kind.replace("creative:", "")} · {fmtDate(h.createdAt)}</span>
                    </span>
                  </button>
                ))}
              </div>}
        </div>
      </div>
    </div>
  );
}
function PaletteIcon() { return <Sparkles size={34} />; }
