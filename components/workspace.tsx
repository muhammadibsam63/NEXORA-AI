"use client";
import React, { useCallback, useEffect, useState } from "react";
import { FolderKanban, Library as LibraryIcon, ListTodo, Activity as ActivityIcon, Brain, Plug, Settings as SettingsIcon, Plus, Trash2, Pencil, Download, Search, CheckCircle2, XCircle, Clock, AlertTriangle, ShieldCheck, User, Palette, Bot, Globe, KeyRound } from "lucide-react";
import { api, download, fmtDate, type UserInfo } from "@/lib/client";
import { VerifiedBadge } from "./verify";
import { PasswordInput, StrengthMeter, AuthErrorMessage } from "./auth";
import { PageHead, Markdown, Spinner, Empty, Modal, useToast } from "./ui";

/* ---------------- Projects ---------------- */
interface Project { id: string; name: string; description: string; status: string; color: string; createdAt: string; }
export function Projects() {
  const [items, setItems] = useState<Project[]>([]);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<Project> | null>(null);
  const toast = useToast();
  const load = useCallback(async () => { const r = await api<{ items: Project[] }>("projects"); setItems(r.items); }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const save = async () => {
    if (!edit?.name?.trim()) return;
    try {
      if (edit.id) { await api(`projects/${edit.id}`, { method: "PATCH", body: edit }); toast("Project updated"); }
      else { await api("projects", { body: edit }); toast("Project created"); }
      setEdit(null); load();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const shown = items.filter((p) => (p.name + p.description).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="view-inner">
      <PageHead eyebrow="Workspace" title="Projects" sub="Organize your intelligent work. Projects persist in your workspace."
        right={<button className="btn btn-primary" onClick={() => setEdit({ name: "", description: "", status: "Active", color: "#20D6A0" })}><Plus size={16} /> New project</button>} />
      <input className="input" style={{ maxWidth: 380, marginBottom: 18 }} placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
      {shown.length === 0
        ? <Empty icon={<FolderKanban size={36} />} title={items.length ? "No matching projects" : "No projects yet"} text="Create your first project to organize chats, research and agent tasks around a goal." />
        : <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(290px,1fr))" }}>
            {shown.map((p) => (
              <div key={p.id} className="card">
                <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 10 }}>
                  <span style={{ width: 38, height: 38, borderRadius: 12, background: `${p.color}22`, color: p.color, display: "flex", alignItems: "center", justifyContent: "center" }}><FolderKanban size={19} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}><h3 style={{ fontSize: 15.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</h3>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{fmtDate(p.createdAt)}</span></div>
                  <span className="chip emerald">{p.status}</span>
                </div>
                <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.6, minHeight: 42 }}>{p.description || "No description."}</p>
                <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit(p)}><Pencil size={13} /> Edit</button>
                  <button className="btn btn-danger btn-sm" onClick={async () => { await api(`projects/${p.id}`, { method: "DELETE" }); load(); toast("Project deleted"); }}><Trash2 size={13} /> Delete</button>
                </div>
              </div>
            ))}
          </div>}
      {edit && (
        <Modal title={edit.id ? "Edit project" : "New project"} onClose={() => setEdit(null)}>
          <label className="field" htmlFor="pn">Name</label>
          <input id="pn" className="input" value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />
          <label className="field" htmlFor="pd" style={{ marginTop: 14 }}>Description</label>
          <textarea id="pd" className="input" rows={3} value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginTop: 14 }}>
            <div><label className="field" htmlFor="ps">Status</label>
              <select id="ps" className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                {["Active", "Planning", "Paused", "Completed"].map((s) => <option key={s}>{s}</option>)}
              </select></div>
            <div><label className="field" htmlFor="pc">Accent</label>
              <select id="pc" className="input" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })}>
                <option value="#20D6A0">Emerald</option><option value="#31AFC0">Teal</option><option value="#6955E8">Violet</option><option value="#FFB84D">Amber</option><option value="#FF8FB2">Rose</option>
              </select></div>
          </div>
          <div style={{ display: "flex", gap: 9, marginTop: 20, justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={!edit.name?.trim()}>{edit.id ? "Save changes" : "Create project"}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Library ---------------- */
interface LibItem { id: string; kind: string; title: string; content: string; createdAt: string; }
export function Library() {
  const [items, setItems] = useState<LibItem[]>([]);
  const [q, setQ] = useState("");
  const [active, setActive] = useState<LibItem | null>(null);
  const [edit, setEdit] = useState<Partial<LibItem> | null>(null);
  const toast = useToast();
  const load = useCallback(async () => { const r = await api<{ items: LibItem[] }>("library"); setItems(r.items); }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const shown = items.filter((i) => (i.title + i.content).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="view-inner">
      <PageHead eyebrow="Workspace" title="Library" sub="Saved answers, creative work and notes — searchable and exportable."
        right={<button className="btn btn-primary" onClick={() => setEdit({ title: "", content: "", kind: "note" })}><Plus size={16} /> New note</button>} />
      <input className="input" style={{ maxWidth: 380, marginBottom: 18 }} placeholder="Search library…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search library" />
      <div className="split">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.length === 0 && <Empty icon={<LibraryIcon size={34} />} title="Library is empty" text="Save chat answers, generate creative work, or add a note — it all lands here." />}
          {shown.map((i) => (
            <button key={i.id} className={`file-row ${active?.id === i.id ? "active" : ""}`} onClick={() => setActive(i)}>
              <LibraryIcon size={16} color="var(--teal)" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{i.kind} · {fmtDate(i.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
        <div>
          {active ? (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800 }}>{active.title}</h2>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => download(`${active.title.slice(0, 40)}.md`, active.content)}><Download size={13} /> Export</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit(active)}><Pencil size={13} /> Edit</button>
                  <button className="btn btn-danger btn-sm" onClick={async () => { await api(`library/${active.id}`, { method: "DELETE" }); setActive(null); load(); toast("Deleted from Library"); }}><Trash2 size={13} /></button>
                </div>
              </div>
              <Markdown text={active.content} />
            </div>
          ) : <Empty icon={<LibraryIcon size={36} />} title="Select an item" text="Preview, edit and export saved work here." />}
        </div>
      </div>
      {edit && (
        <Modal title={edit.id ? "Edit item" : "New note"} onClose={() => setEdit(null)}>
          <label className="field" htmlFor="lt">Title</label>
          <input id="lt" className="input" value={edit.title || ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} autoFocus />
          <label className="field" htmlFor="lc" style={{ marginTop: 14 }}>Content (markdown)</label>
          <textarea id="lc" className="input" rows={8} value={edit.content || ""} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
          <div style={{ display: "flex", gap: 9, marginTop: 18, justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={!edit.title?.trim()} onClick={async () => {
              try {
                if (edit.id) await api(`library/${edit.id}`, { method: "PATCH", body: edit });
                else await api("library", { body: edit });
                toast("Saved to Library"); setEdit(null); load();
              } catch (e) { toast((e as Error).message, "error"); }
            }}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Tasks & Activity ---------------- */
interface Task { id: string; kind: string; title: string; status: string; result?: string; steps: { id: string; title: string; status: string }[]; createdAt: string; }
export function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { api<{ tasks: Task[] }>("tasks").then((r) => setTasks(r.tasks)).catch(() => {}); }, []);
  return (
    <div className="view-inner">
      <PageHead eyebrow="Workspace" title="Recent Tasks" sub="Every agent execution — browser, research — with its plan, steps and verified result." />
      {tasks.length === 0
        ? <Empty icon={<ListTodo size={36} />} title="No tasks yet" text="Run a Browser Agent task or a Deep Research query and it will be tracked here." />
        : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {tasks.map((t) => (
              <div key={t.id} className="card" style={{ padding: 17 }}>
                <button style={{ display: "flex", gap: 12, alignItems: "center", width: "100%", textAlign: "left" }} onClick={() => setOpen(open === t.id ? null : t.id)}>
                  {t.status === "completed" ? <CheckCircle2 size={19} color="var(--emerald)" /> : t.status === "failed" ? <XCircle size={19} color="var(--danger)" /> : <Clock size={19} color="var(--warning)" />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontWeight: 700, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</span>
                    <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.kind} · {t.status} · {fmtDate(t.createdAt)}</span>
                  </span>
                  <span className={`chip ${t.status === "completed" ? "emerald" : t.status === "failed" ? "warn" : ""}`}>{t.status}</span>
                </button>
                {open === t.id && (
                  <div style={{ marginTop: 16 }}>
                    <div className="timeline">{t.steps.map((s) => (
                      <div key={s.id} className={`step ${s.status}`}><span className="ball">{s.status === "done" ? <CheckCircle2 size={13} /> : <Clock size={12} />}</span>
                      <div><div className="st">{s.title}</div><div className="sd">{s.status}</div></div></div>
                    ))}</div>
                    {t.result && <><h4 style={{ margin: "8px 0" }}>Result</h4><Markdown text={t.result} /></>}
                  </div>
                )}
              </div>
            ))}
          </div>}
    </div>
  );
}

export function Activity() {
  const [items, setItems] = useState<{ id: string; kind: string; text: string; at: string }[]>([]);
  useEffect(() => { api<{ activity: typeof items }>("activity").then((r) => setItems(r.activity)).catch(() => {}); }, []);
  return (
    <div className="view-inner">
      <PageHead eyebrow="System" title="Activity" sub="A transparent log of what NEXORA did in your workspace." />
      {items.length === 0
        ? <Empty icon={<ActivityIcon size={36} />} title="No activity yet" text="Chats, agent tasks, uploads and settings changes will be logged here." />
        : <div className="card"><div className="log-list" style={{ maxHeight: "none" }}>
            {items.map((a) => <div key={a.id} className="li" style={{ fontSize: 13.5 }}><time>{new Date(a.at).toLocaleString()} · {a.kind}</time>{a.text}</div>)}
          </div></div>}
    </div>
  );
}

/* ---------------- Memory ---------------- */
interface Memory { id: string; text: string; kind: string; createdAt: string; }
export function MemoryView() {
  const [items, setItems] = useState<Memory[]>([]);
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<Memory | null>(null);
  const toast = useToast();
  const load = useCallback(async () => { const r = await api<{ items: Memory[] }>("memories"); setItems(r.items); }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const add = async () => {
    if (!text.trim()) return;
    try { await api("memories", { body: { text, kind: "preference" } }); setText(""); load(); toast("Memory saved — NEXORA will use it in chat"); }
    catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="view-inner">
      <PageHead eyebrow="Personalization" title="Memory" sub="User-controlled memory. NEXORA only uses what you approve here, and never stores passwords or secrets." />
      <div className="card" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
        <input className="input" style={{ flex: "1 1 320px" }} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="e.g. I prefer short answers with bullet points" aria-label="New memory"
          onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <button className="btn btn-primary" onClick={add} disabled={!text.trim()}><Plus size={16} /> Remember this</button>
      </div>
      {items.length === 0
        ? <Empty icon={<Brain size={36} />} title="No memories yet" text='Add one above, or say "remember that…" in chat. You can edit or delete memories anytime.' />
        : <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            {items.map((m) => (
              <div key={m.id} className="card" style={{ display: "flex", gap: 13, alignItems: "center", padding: 16 }}>
                <Brain size={18} color="var(--emerald)" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 14.5 }}>{m.text}</p>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{m.kind} · {fmtDate(m.createdAt)}</span>
                </div>
                <button className="icon-btn" aria-label="Edit memory" onClick={() => setEdit(m)}><Pencil size={15} /></button>
                <button className="icon-btn" aria-label="Delete memory" onClick={async () => { await api(`memories/${m.id}`, { method: "DELETE" }); load(); toast("Memory deleted"); }}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>}
      {edit && (
        <Modal title="Edit memory" onClose={() => setEdit(null)}>
          <textarea className="input" rows={3} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} autoFocus aria-label="Memory text" />
          <div style={{ display: "flex", gap: 9, marginTop: 18, justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={async () => { await api(`memories/${edit.id}`, { method: "PATCH", body: { text: edit.text } }); setEdit(null); load(); toast("Memory updated"); }}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Integrations ---------------- */
export function Integrations({ aiConfigured }: { aiConfigured: boolean }) {
  const [list, setList] = useState<{ name: string; status: string; env: string; purpose: string; free: string }[]>([]);
  useEffect(() => { api<{ integrations: typeof list }>("integrations").then((r) => setList(r.integrations)).catch(() => {}); }, []);
  const chip = (s: string) => s === "Configured" ? "emerald" : s === "Pending" ? "warn" : "";
  return (
    <div className="view-inner">
      <PageHead eyebrow="System" title="Integrations" sub="Live integration checklist. Keys live only in server environment variables — never in the browser, code or chat." />
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 22 }}>
        {list.map((i) => (
          <div key={i.name} className="card" style={{ display: "flex", gap: 14, alignItems: "flex-start", padding: 17, flexWrap: "wrap" }}>
            <Plug size={19} color="var(--teal)" style={{ marginTop: 2 }} />
            <div style={{ flex: "1 1 280px" }}>
              <b style={{ fontSize: 15 }}>{i.name}</b>
              <p style={{ color: "var(--text-secondary)", fontSize: 13.5, marginTop: 4, lineHeight: 1.55 }}>{i.purpose}</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 5 }}>Env: <code>{i.env}</code> · {i.free}</p>
            </div>
            <span className={`chip ${chip(i.status)}`}>{i.status}</span>
          </div>
        ))}
      </div>
      {!aiConfigured && (
        <div className="card" style={{ borderColor: "rgba(255,184,77,.45)" }}>
          <div style={{ display: "flex", gap: 12 }}>
            <KeyRound size={22} color="var(--warning)" style={{ flexShrink: 0 }} />
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 800 }}>Next API needed: OpenRouter</h2>
              <div style={{ fontSize: 14, lineHeight: 1.75, color: "var(--text-secondary)", marginTop: 12 }}>
                <p><b style={{ color: "var(--text-primary)" }}>API NAME:</b> OpenRouter API key</p>
                <p><b style={{ color: "var(--text-primary)" }}>PROVIDER:</b> OpenRouter (openrouter.ai)</p>
                <p><b style={{ color: "var(--text-primary)" }}>PURPOSE:</b> Power real AI chat, coding assistance, research synthesis and creative generation.</p>
                <p><b style={{ color: "var(--text-primary)" }}>WHY IT IS REQUIRED:</b> NEXORA's tools (browser, research, documents, coding sandbox, memory) already work locally, but general AI reasoning needs a hosted model. Without it, chat honestly runs in Basic mode.</p>
                <p><b style={{ color: "var(--text-primary)" }}>FEATURES IT ENABLES:</b> Full streaming AI chat with model routing, AI coding review, AI research synthesis, document Q&A and creative generation.</p>
                <p><b style={{ color: "var(--text-primary)" }}>FREE OR PAID:</b> Free tier available — free models work with a $0 key.</p>
                <p><b style={{ color: "var(--text-primary)" }}>DOCUMENTATION:</b> <a href="https://openrouter.ai/docs" target="_blank" rel="noreferrer">openrouter.ai/docs</a></p>
                <p><b style={{ color: "var(--text-primary)" }}>ENVIRONMENT VARIABLE:</b> <code>OPENROUTER_API_KEY</code></p>
                <p><b style={{ color: "var(--text-primary)" }}>CONFIGURATION LOCATION:</b> Vercel → Project → Settings → Environment Variables (or <code>.env.local</code> for desktop/local). Never paste the key into chat or code.</p>
                <p><b style={{ color: "var(--text-primary)" }}>EXACT ACTION REQUIRED FROM YOU:</b> Create a free key at openrouter.ai/keys, add it as <code>OPENROUTER_API_KEY</code> in Vercel env settings, then redeploy. NEXORA detects it automatically — this checklist flips to Configured.</p>
              </div>
            </div>
          </div>
        </div>
      )}
      {aiConfigured && (
        <div className="mode-banner" style={{ background: "rgba(32,214,160,.07)", borderColor: "rgba(32,214,160,.35)" }}>
          <CheckCircle2 size={18} color="var(--emerald)" /><span><b style={{ color: "var(--emerald)" }}>OpenRouter is configured.</b> Full AI mode is active across chat, coding, research synthesis and creative tools.</span>
        </div>
      )}
    </div>
  );
}

/* ---------------- Settings ---------------- */
interface SettingsData { density: string; motion: string; accent: string; defaultModel: string; customModel: string; temperature: number; searchEngine: string; browserHeadless: boolean; memoryEnabled: boolean; displayName: string; language: string; }
const SECTIONS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "ai", label: "AI & Models", icon: Bot },
  { id: "browser", label: "Browser", icon: Globe },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "integrations", label: "Integrations", icon: Plug },
];

export function Settings({ user, aiConfigured, go, onUser }: { user: UserInfo; aiConfigured: boolean; go: (v: string) => void; onUser: (u: UserInfo) => void }) {
  const [section, setSection] = useState("profile");
  const [s, setS] = useState<SettingsData | null>(null);
  const [sessions, setSessions] = useState<{ id: string; label: string; createdAt: string; expiresAt: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const changePw = async () => {
    setPwError("");
    if (pwNew.length < 6) { setPwError("New password must be at least 6 characters."); return; }
    if (pwConfirm !== pwNew) { setPwError("New passwords do not match."); return; }
    setPwBusy(true);
    try {
      await api("auth/change-password", { body: { currentPassword: pwCurrent, newPassword: pwNew } });
      setPwCurrent(""); setPwNew(""); setPwConfirm("");
      toast("Password changed — other sessions signed out");
      api<{ sessions: typeof sessions }>("sessions").then((r) => setSessions(r.sessions)).catch(() => {});
    } catch (e) { setPwError((e as Error).message); toast((e as Error).message, "error"); }
    setPwBusy(false);
  };
  const toast = useToast();
  useEffect(() => {
    api<{ settings: SettingsData }>("settings").then((r) => setS(r.settings)).catch(() => {});
    api<{ sessions: typeof sessions }>("sessions").then((r) => setSessions(r.sessions)).catch(() => {});
  }, []);
  const save = async (patch: Partial<SettingsData>, label = "Settings saved") => {
    if (!s) return;
    const next = { ...s, ...patch };
    setS(next); setSaving(true);
    try {
      const r = await api<{ settings: SettingsData; user: UserInfo }>("settings", { method: "PATCH", body: patch });
      setS(r.settings); onUser(r.user);
      document.body.dataset.density = r.settings.density;
      document.body.dataset.motion = r.settings.motion;
      toast(label);
    } catch (e) { toast((e as Error).message, "error"); }
    setSaving(false);
  };
  if (!s) return <div className="view-inner"><Spinner size={26} /></div>;
  const Seg = ({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) => (
    <div className="seg">{options.map((o) => <button key={o} className={value === o ? "on" : ""} onClick={() => onChange(o)}>{o[0].toUpperCase() + o.slice(1)}</button>)}</div>
  );
  const Switch = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button className={`switch ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
  );
  const Row = ({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) => (
    <div className="row-between"><div style={{ maxWidth: 460 }}><b style={{ fontSize: 14.5 }}>{title}</b><p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 3, lineHeight: 1.55 }}>{desc}</p></div>{children}</div>
  );
  return (
    <div className="view-inner">
      <PageHead eyebrow="System" title="Settings" sub="Every setting persists server-side in your workspace and applies immediately."
        right={saving ? <span className="chip"><Spinner size={13} /> Saving…</span> : <span className="chip emerald"><CheckCircle2 size={13} /> All changes saved</span>} />
      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((x) => (
            <button key={x.id} className={`nav-item ${section === x.id ? "active" : ""}`} onClick={() => x.id === "integrations" ? go("integrations") : x.id === "memory" ? go("memory") : setSection(x.id)}>
              <x.icon size={17} /><span className="nav-label">{x.label}</span>
            </button>
          ))}
        </nav>
        <div className="card">
          {section === "profile" && <>
            <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 16 }}>Profile</h2>
            <div style={{ display: "flex", gap: 15, alignItems: "center", marginBottom: 20 }}>
              <span className="avatar" style={{ width: 54, height: 54, fontSize: 20, borderRadius: 16 }}>{user.name.slice(0, 1).toUpperCase()}</span>
              <div><b style={{ fontSize: 16 }}>{user.name}</b> <VerifiedBadge verified={user.emailVerified} guest={user.guest} /><p style={{ color: "var(--text-muted)", fontSize: 13 }}>{user.email}{user.guest ? " · Guest workspace" : user.emailVerified ? " · Email verified" : " · Email not verified — use the banner above to verify"}</p></div>
            </div>
            <label className="field" htmlFor="dn">Display name</label>
            <div style={{ display: "flex", gap: 9, maxWidth: 440 }}>
              <input id="dn" className="input" defaultValue={s.displayName || user.name} key={user.name} />
              <button className="btn btn-primary" onClick={() => save({ displayName: (document.getElementById("dn") as HTMLInputElement).value }, "Profile saved")}>Save</button>
            </div>
            {user.guest && <div className="mode-banner" style={{ marginTop: 18 }}><AlertTriangle size={16} color="var(--warning)" /><span>You're in a <b>guest workspace</b>. Register an account from the sign-in screen to keep your data across devices and sessions.</span></div>}
          </>}
          {section === "appearance" && <>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Appearance</h2>
            <Row title="Interface density" desc="Comfortable spacing or a compact pro layout."><Seg value={s.density} options={["comfortable", "compact"]} onChange={(v) => save({ density: v }, "Density updated")} /></Row>
            <Row title="Motion" desc="GSAP entrance and micro-interactions. Reduced respects accessibility preferences."><Seg value={s.motion} options={["full", "reduced"]} onChange={(v) => save({ motion: v }, "Motion preference saved")} /></Row>
            <Row title="Accent" desc="The Emerald × Teal × Violet identity is the NEXORA signature."><Seg value={s.accent} options={["emerald", "teal", "violet"]} onChange={(v) => save({ accent: v }, "Accent saved")} /></Row>
            <Row title="Theme" desc="Midnight Obsidian is the designed NEXORA theme for this release."><span className="chip emerald">Midnight</span></Row>
          </>}
          {section === "ai" && <>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>AI & Models</h2>
            <Row title="Provider" desc={aiConfigured ? "OpenRouter is configured server-side." : "OpenRouter key not configured — Basic mode active. See Integrations."}>
              <span className={`chip ${aiConfigured ? "emerald" : "warn"}`}>{aiConfigured ? "Configured" : "Pending"}</span></Row>
            <Row title="Default model" desc="Capability routing may pick a specialist model per request; your explicit composer choice always wins.">
              <select className="input" style={{ width: 240 }} value={s.defaultModel} onChange={(e) => save({ defaultModel: e.target.value }, "Default model saved")} aria-label="Default model">
                <option value="openrouter/free">Auto · Smart Routing (recommended)</option>
                <option value="google/gemma-4-31b-it:free">Gemma 4 31B · Free — best Roman Urdu</option>
                <option value="z-ai/glm-5.3:free">GLM 5.3 · Free — coding + reasoning</option>
                <option value="nvidia/nemotron-3-ultra-550b-a55b:free">Nemotron 3 Ultra · Free</option>
              </select></Row>
            <Row title="Custom model ID" desc="Any OpenRouter model ID. Overrides the default when set.">
              <div style={{ display: "flex", gap: 8 }}>
                <input className="input" style={{ width: 220 }} defaultValue={s.customModel} placeholder="provider/model" id="cm" aria-label="Custom model ID" />
                <button className="btn btn-ghost btn-sm" onClick={() => save({ customModel: (document.getElementById("cm") as HTMLInputElement).value }, "Custom model saved")}>Save</button>
              </div></Row>
            <Row title={`Temperature · ${s.temperature.toFixed(1)}`} desc="Lower is precise, higher is creative.">
              <input type="range" min={0} max={2} step={0.1} value={s.temperature} aria-label="Temperature"
                onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })}
                onMouseUp={() => save({ temperature: s.temperature }, "Temperature saved")} onTouchEnd={() => save({ temperature: s.temperature }, "Temperature saved")} />
            </Row>
            <Row title="Reply language" desc="NEXORA remembers your language per conversation. Saying 'Roman Urdu mein baat karo' or 'Explain in English' in chat updates this automatically.">
              <select className="input" style={{ width: 240 }} value={s.language || ""} onChange={(e) => save({ language: e.target.value }, "Language preference saved")} aria-label="Reply language">
                <option value="">Auto-detect</option>
                <option value="roman-urdu">Roman Urdu</option>
                <option value="en">English</option>
                <option value="urdu">Urdu (script)</option>
                <option value="hindi">Hindi</option>
                <option value="hinglish">Hinglish</option>
              </select></Row>
          </>}
          {section === "browser" && <>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Browser Agent</h2>
            <Row title="Headless browser" desc="Off = visible Chromium window on desktop/local (BROWSER_HEADLESS=false). Serverless always runs headless.">
              <Switch on={s.browserHeadless} label="Headless browser" onChange={(v) => save({ browserHeadless: v }, v ? "Headless mode on" : "Visible browser preferred")} /></Row>
            <Row title="Default search engine" desc="Used by browser search tasks. If the chosen engine blocks the request, NEXORA automatically retries once on the other engine.">
              <Seg value={s.searchEngine} options={["bing", "duckduckgo"]} onChange={(v) => save({ searchEngine: v })} /></Row>
            <Row title="Approval gates" desc="Submit, send, purchase, publish and delete actions always require your approval. This cannot be disabled.">
              <span className="chip emerald"><ShieldCheck size={13} /> Always on</span></Row>
          </>}
          {section === "security" && <>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Security</h2>
            <Row title="Password storage" desc="scrypt-hashed with per-user salt. Sessions are httpOnly cookies; only token hashes are stored."><span className="chip emerald">Protected</span></Row>
            <Row title="API keys" desc="Provider keys exist only in server environment variables — never in the browser or database."><span className="chip emerald">Server-only</span></Row>
            <h3 style={{ fontSize: 14, margin: "18px 0 10px" }}>Change password</h3>
            {user.guest ? (
              <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.6 }}>Guest workspaces have no password. Create an account from the sign-in screen to secure your workspace.</p>
            ) : (
              <div style={{ maxWidth: 440, display: "flex", flexDirection: "column", gap: 14 }}>
                <PasswordInput id="pw-current" label="Current password" value={pwCurrent} onChange={setPwCurrent} autoComplete="current-password" placeholder="Your current password" />
                <PasswordInput id="pw-new" label="New password" value={pwNew} onChange={setPwNew} autoComplete="new-password" placeholder="Minimum 6 characters" />
                <StrengthMeter password={pwNew} />
                <PasswordInput id="pw-confirm" label="Confirm new password" value={pwConfirm} onChange={setPwConfirm} autoComplete="new-password" placeholder="Repeat your new password" />
                <AuthErrorMessage text={pwError} />
                <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={pwBusy || !pwCurrent || !pwNew} onClick={changePw}>
                  {pwBusy ? <Spinner size={15} /> : null} Change password
                </button>
                <p style={{ color: "var(--text-muted)", fontSize: 12.5, lineHeight: 1.6 }}>Changing your password signs out every other session. This device stays signed in.</p>
              </div>
            )}
            <h3 style={{ fontSize: 14, margin: "18px 0 10px" }}>Active sessions ({sessions.length})</h3>
            {sessions.map((x) => (
              <div key={x.id} className="row-between"><div><b style={{ fontSize: 13.5 }}>{x.label}</b><p style={{ color: "var(--text-muted)", fontSize: 12 }}>Started {fmtDate(x.createdAt)} · expires {new Date(x.expiresAt).toLocaleDateString()}</p></div></div>
            ))}
            <button className="btn btn-danger btn-sm" style={{ marginTop: 14 }} onClick={async () => { await api("sessions/revoke-others", { body: {} }); toast("Other sessions revoked"); }}>
              Revoke other sessions
            </button>
            <Row title="Memory in chat" desc="When on, approved memories personalize answers. Turn off to chat without memory context.">
              <Switch on={s.memoryEnabled} label="Memory in chat" onChange={(v) => save({ memoryEnabled: v }, v ? "Memory enabled" : "Memory disabled")} /></Row>
          </>}
        </div>
      </div>
    </div>
  );
}
export { Search };
