"use client";
import React, { useCallback, useEffect, useState } from "react";
import { FolderKanban, Library as LibraryIcon, ListTodo, Activity as ActivityIcon, Brain, Plug, Settings as SettingsIcon, Plus, Trash2, Pencil, Download, Search, CheckCircle2, XCircle, Clock, AlertTriangle, ShieldCheck, User, Palette, Bot, Globe, KeyRound, Database, Bell, BarChart3, Upload, Folder, FileText, ImageIcon, CalendarClock, Flag } from "lucide-react";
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

/* ---------------- Library (file manager) ---------------- */
interface LibItem { id: string; kind: string; title: string; content: string; createdAt: string; folder?: string; updatedAt?: string; mime?: string; }
export function Library() {
  const [items, setItems] = useState<LibItem[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("");
  const [q, setQ] = useState("");
  const [active, setActive] = useState<LibItem | null>(null);
  const [edit, setEdit] = useState<Partial<LibItem> | null>(null);
  const toast = useToast();
  const load = useCallback(async () => {
    const r = await api<{ items: LibItem[]; folders: string[] }>("library");
    setItems(r.items); setFolders(r.folders || []);
  }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  const shown = items
    .filter((i) => !folder || (i.folder || "") === folder)
    .filter((i) => (i.title + i.content + i.kind).toLowerCase().includes(q.toLowerCase()));
  const isImage = (i: LibItem) => i.kind === "image" || i.content.startsWith("data:image/");
  const isCode = (i: LibItem) => i.kind === "code" || /\.(js|ts|tsx|jsx|py|css|html|json|java|c|cpp|go|rs)$/i.test(i.title);
  const uploadFile = async (f: File) => {
    if (f.size > 400_000) { toast("Library files are limited to about 400 KB — use Documents for larger files", "error"); return; }
    try {
      let content: string; let kind = "file";
      if (f.type.startsWith("image/")) {
        content = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
        kind = "image";
      } else {
        content = await f.text();
        kind = /\.(js|ts|tsx|jsx|py|css|html|json)$/i.test(f.name) ? "code" : "note";
      }
      const r = await api<{ item: LibItem }>("library", { body: { kind, title: f.name, content: content.slice(0, 60000), folder: folder || undefined, mime: f.type } });
      toast(`Added ${f.name} to Library`);
      await load();
      setActive(r.item);
    } catch (e) { toast((e as Error).message, "error"); }
  };
  return (
    <div className="view-inner">
      <PageHead eyebrow="Workspace" title="Library" sub="Your file manager — notes, saved answers, code and images in folders. Search, preview, rename, download."
        right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <label className="btn btn-ghost" style={{ cursor: "pointer" }}>
            <Upload size={15} /> Upload file
            <input type="file" hidden accept=".txt,.md,.json,.js,.ts,.tsx,.jsx,.py,.css,.html,.csv,image/*"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFile(f); e.target.value = ""; }} />
          </label>
          <button className="btn btn-primary" onClick={() => setEdit({ title: "", content: "", kind: "note", folder: folder || "" })}><Plus size={16} /> New note</button>
        </div>} />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16, alignItems: "center" }}>
        <input className="input" style={{ maxWidth: 340, flex: "1 1 240px" }} placeholder="Search library…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search library" />
        <button className={`chip ${!folder ? "emerald" : ""}`} style={{ cursor: "pointer", padding: "7px 13px" }} onClick={() => setFolder("")}>All files</button>
        {folders.map((f) => (
          <button key={f} className={`chip ${folder === f ? "emerald" : ""}`} style={{ cursor: "pointer", padding: "7px 13px" }} onClick={() => setFolder(f)}>
            <Folder size={12} /> {f}
          </button>
        ))}
        <button className="chip" style={{ cursor: "pointer", padding: "7px 13px" }} onClick={() => {
          const name = window.prompt("New folder name:");
          if (name?.trim()) { setFolder(name.trim()); toast(`Folder "${name.trim()}" — new notes/uploads will go here`); }
        }}><Plus size={12} /> Folder</button>
      </div>
      <div className="split">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.length === 0 && <Empty icon={<LibraryIcon size={34} />} title={folder ? `Folder "${folder}" is empty` : "Library is empty"} text="Save chat answers, upload a file, generate creative work, or add a note — it all lands here." />}
          {shown.map((i) => (
            <button key={i.id} className={`file-row ${active?.id === i.id ? "active" : ""}`} onClick={() => setActive(i)}>
              {isImage(i)
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={i.content} alt="" className="lib-thumb" />
                : isCode(i) ? <FileText size={16} color="var(--violet)" style={{ flexShrink: 0 }} />
                : <LibraryIcon size={16} color="var(--teal)" style={{ flexShrink: 0 }} />}
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.title}</span>
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{i.kind}{i.folder ? ` · ${i.folder}` : ""} · {fmtDate(i.updatedAt || i.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
        <div>
          {active ? (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, wordBreak: "break-word" }}>{active.title}</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => {
                    if (isImage(active)) {
                      const a = document.createElement("a"); a.href = active.content; a.download = active.title; a.click();
                    } else download(active.title.includes(".") ? active.title : `${active.title.slice(0, 40)}.md`, active.content);
                    toast("Downloaded");
                  }}><Download size={13} /> Download</button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit(active)}><Pencil size={13} /> Rename / edit</button>
                  <button className="btn btn-danger btn-sm" onClick={async () => { await api(`library/${active.id}`, { method: "DELETE" }); setActive(null); load(); toast("Deleted from Library"); }}><Trash2 size={13} /></button>
                </div>
              </div>
              {isImage(active)
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={active.content} alt={active.title} style={{ maxWidth: "100%", borderRadius: 14, border: "1px solid var(--border)" }} />
                : isCode(active)
                  ? <Markdown text={"```" + (active.title.split(".").pop() || "") + "\n" + active.content + "\n```"} />
                  : <Markdown text={active.content} />}
            </div>
          ) : <Empty icon={<LibraryIcon size={36} />} title="Select a file" text="Preview text, code and images here. Rename, move between folders, download or delete." />}
        </div>
      </div>
      {edit && (
        <Modal title={edit.id ? "Rename / edit item" : "New note"} onClose={() => setEdit(null)}>
          <label className="field" htmlFor="lt">Title</label>
          <input id="lt" className="input" value={edit.title || ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} autoFocus />
          <label className="field" htmlFor="lf" style={{ marginTop: 14 }}>Folder</label>
          <input id="lf" className="input" value={edit.folder || ""} onChange={(e) => setEdit({ ...edit, folder: e.target.value })}
            placeholder="e.g. Research, Code, Personal" list="lib-folders" />
          <datalist id="lib-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
          {!(edit.kind === "image") && <>
            <label className="field" htmlFor="lc" style={{ marginTop: 14 }}>Content (markdown)</label>
            <textarea id="lc" className="input" rows={8} value={edit.content || ""} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />
          </>}
          <div style={{ display: "flex", gap: 9, marginTop: 18, justifyContent: "flex-end" }}>
            <button className="btn btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
            <button className="btn btn-primary" disabled={!edit.title?.trim()} onClick={async () => {
              try {
                if (edit.id) {
                  const r = await api<{ item: LibItem }>(`library/${edit.id}`, { method: "PATCH", body: edit });
                  setActive(r.item);
                } else await api("library", { body: edit });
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
interface Task { id: string; kind: string; title: string; status: string; result?: string; steps: { id: string; title: string; status: string }[]; createdAt: string; dueAt?: string; reminderAt?: string; priority?: string; notes?: string; }
function dueBadge(t: Task): { label: string; cls: string } | null {
  if (!t.dueAt || t.status === "completed") return null;
  const ms = new Date(t.dueAt).getTime() - Date.now();
  if (ms < 0) return { label: "Overdue", cls: "warn" };
  if (ms < 86400_000) return { label: "Due today", cls: "warn" };
  if (ms < 3 * 86400_000) return { label: `Due ${new Date(t.dueAt).toLocaleDateString(undefined, { weekday: "short" })}`, cls: "" };
  return { label: `Due ${new Date(t.dueAt).toLocaleDateString()}`, cls: "" };
}
export function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState("normal");
  const [remind, setRemind] = useState(false);
  const toast = useToast();
  const load = useCallback(() => { api<{ tasks: Task[] }>("tasks").then((r) => setTasks(r.tasks)).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);
  // In-app reminder check while the page is open (Notification API where permitted).
  useEffect(() => {
    const iv = setInterval(() => {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      for (const t of tasks) {
        if (t.reminderAt && t.status !== "completed" && Math.abs(new Date(t.reminderAt).getTime() - Date.now()) < 35_000)
          new Notification("NEXORA task reminder", { body: t.title });
      }
    }, 30_000);
    return () => clearInterval(iv);
  }, [tasks]);
  const add = async () => {
    if (!title.trim()) return;
    try {
      const dueAt = due ? new Date(due).toISOString() : undefined;
      await api("tasks", { body: { title, dueAt, priority, reminderAt: remind && dueAt ? dueAt : undefined } });
      setTitle(""); setDue(""); setRemind(false);
      load(); toast("Task added");
      if (remind && "Notification" in window && Notification.permission === "default") {
        const p = await Notification.requestPermission();
        toast(p === "granted" ? "Reminders will notify you in this browser" : "Reminder saved — enable notifications in Settings for alerts", p === "granted" ? "success" : "error");
      }
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const todos = tasks.filter((t) => t.kind === "todo");
  const agentTasks = tasks.filter((t) => t.kind !== "todo");
  const dueSoon = todos.filter((t) => dueBadge(t)?.label === "Overdue" || dueBadge(t)?.label === "Due today").length;
  const TaskRow = (t: Task) => {
    const badge = dueBadge(t);
    return (
      <div key={t.id} className="card" style={{ padding: 17 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {t.kind === "todo" ? (
            <button className="icon-btn" aria-label={t.status === "completed" ? "Reopen task" : "Complete task"}
              onClick={async () => {
                await api(`tasks/${t.id}`, { method: "PATCH", body: { status: t.status === "completed" ? "pending" : "completed" } });
                load(); toast(t.status === "completed" ? "Task reopened" : "Task completed");
              }}>
              {t.status === "completed" ? <CheckCircle2 size={20} color="var(--emerald)" /> : <Clock size={19} color="var(--warning)" />}
            </button>
          ) : t.status === "completed" ? <CheckCircle2 size={19} color="var(--emerald)" /> : t.status === "failed" ? <XCircle size={19} color="var(--danger)" /> : <Clock size={19} color="var(--warning)" />}
          <button style={{ flex: 1, minWidth: 0, textAlign: "left" }} onClick={() => setOpen(open === t.id ? null : t.id)}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: t.status === "completed" && t.kind === "todo" ? "line-through" : "none" }}>{t.title}</span>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.kind} · {t.status} · {fmtDate(t.createdAt)}{t.priority && t.priority !== "normal" ? ` · ${t.priority} priority` : ""}</span>
          </button>
          {badge && <span className={`chip ${badge.cls}`}><CalendarClock size={12} /> {badge.label}</span>}
          <span className={`chip ${t.status === "completed" ? "emerald" : t.status === "failed" ? "warn" : ""}`}>{t.status}</span>
          {t.kind === "todo" && (
            <button className="icon-btn" aria-label={`Delete task ${t.title}`} onClick={async () => {
              await api(`tasks/${t.id}`, { method: "DELETE" }); load(); toast("Task deleted");
            }}><Trash2 size={15} /></button>
          )}
        </div>
        {open === t.id && (
          <div style={{ marginTop: 16 }}>
            {t.dueAt && <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 10 }}><CalendarClock size={14} style={{ verticalAlign: -2 }} /> Due {new Date(t.dueAt).toLocaleString()}{t.reminderAt ? ` · reminder ${new Date(t.reminderAt).toLocaleString()}` : ""}</p>}
            {t.notes && <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginBottom: 10 }}>{t.notes}</p>}
            {t.steps.length > 0 && (
              <div className="timeline">{t.steps.map((s) => (
                <div key={s.id} className={`step ${s.status}`}><span className="ball">{s.status === "done" ? <CheckCircle2 size={13} /> : <Clock size={12} />}</span>
                <div><div className="st">{s.title}</div><div className="sd">{s.status}</div></div></div>
              ))}</div>
            )}
            {t.result && <><h4 style={{ margin: "8px 0" }}>Result</h4><Markdown text={t.result} /></>}
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="view-inner">
      <PageHead eyebrow="Workspace" title="Tasks" sub="Your to-dos with due dates and reminders, plus every agent execution — browser and research — with plan, steps and verified result."
        right={dueSoon > 0 ? <span className="chip warn"><CalendarClock size={13} /> {dueSoon} due soon</span> : undefined} />
      <div className="card" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20, alignItems: "center" }}>
        <input className="input" style={{ flex: "1 1 260px" }} value={title} onChange={(e) => setTitle(e.target.value)}
          placeholder="New task — e.g. Submit assignment" aria-label="New task title"
          onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <input className="input" style={{ width: 210 }} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date and time" />
        <select className="input" style={{ width: 130 }} value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priority">
          <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
        </select>
        <label style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 13, color: "var(--text-secondary)", cursor: "pointer" }}>
          <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} /> Remind me
        </label>
        <button className="btn btn-primary" onClick={add} disabled={!title.trim()}><Plus size={16} /> Add task</button>
      </div>
      <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)", marginBottom: 12 }}>YOUR TASKS ({todos.length})</h3>
      {todos.length === 0
        ? <Empty icon={<ListTodo size={36} />} title="No to-dos yet" text="Add a task above with a due date — NEXORA badges what's due and can notify you in this browser." />
        : <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 26 }}>{todos.map(TaskRow)}</div>}
      <h3 style={{ fontSize: 13, letterSpacing: ".12em", color: "var(--text-muted)", marginBottom: 12 }}>AGENT EXECUTIONS ({agentTasks.length})</h3>
      {agentTasks.length === 0
        ? <Empty icon={<Flag size={34} />} title="No agent tasks yet" text="Run a Browser Agent task or a Deep Research query and it will be tracked here." />
        : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{agentTasks.map(TaskRow)}</div>}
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
export function MemoryView({ embedded = false }: { embedded?: boolean }) {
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
  const inner = (<>
      {!embedded && <PageHead eyebrow="Personalization" title="Memory" sub="User-controlled memory. NEXORA only uses what you approve here, and never stores passwords or secrets." />}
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
    </>
  );
  return embedded ? inner : <div className="view-inner">{inner}</div>;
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
interface SettingsData {
  density: string; motion: string; accent: string; defaultModel: string; customModel: string;
  temperature: number; searchEngine: string; browserHeadless: boolean; memoryEnabled: boolean;
  displayName: string; language: string; theme: string; fontSize: string; responseLength: string;
  historyEnabled: boolean; notifyTaskReminders: boolean; notifyProduct: boolean; onboardingDone: boolean;
  hasApiKey?: boolean; apiKeyMasked?: string; hasGeminiKey?: boolean; geminiKeyMasked?: string;
}
const SECTIONS = [
  { id: "profile", label: "Profile", icon: User },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "language", label: "Language", icon: Globe },
  { id: "ai", label: "AI & Models", icon: Bot },
  { id: "memory", label: "Memory", icon: Brain },
  { id: "data", label: "Data Controls", icon: Database },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "apikeys", label: "API Keys", icon: KeyRound },
  { id: "usage", label: "Usage", icon: BarChart3 },
  { id: "security", label: "Security", icon: ShieldCheck },
];

export function Settings({ user, aiConfigured, go, onUser }: { user: UserInfo; aiConfigured: boolean; go: (v: string) => void; onUser: (u: UserInfo) => void }) {
  const [section, setSection] = useState("profile");
  const [s, setS] = useState<SettingsData | null>(null);
  const [sessions, setSessions] = useState<{ id: string; label: string; createdAt: string; expiresAt: string; current?: boolean; ip?: string; lastSeenAt?: string }[]>([]);
  const [loginEvents, setLoginEvents] = useState<{ id: string; kind: string; detail: string; at: string; ip?: string }[]>([]);
  const [usage, setUsage] = useState<Record<string, number | string | null> | null>(null);
  const [integrations, setIntegrations] = useState<{ name: string; status: string; env: string; purpose: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [bio, setBio] = useState(user.bio || "");
  const [newEmail, setNewEmail] = useState("");
  const [emailPw, setEmailPw] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailStep, setEmailStep] = useState(0);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [deletePw, setDeletePw] = useState("");
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const toast = useToast();

  const loadSessions = useCallback(() => {
    api<{ sessions: typeof sessions }>("sessions").then((r) => setSessions(r.sessions)).catch(() => {});
    api<{ events: typeof loginEvents }>("account/login-activity").then((r) => setLoginEvents(r.events)).catch(() => {});
  }, []);
  useEffect(() => {
    api<{ settings: SettingsData }>("settings").then((r) => setS(r.settings)).catch(() => {});
    loadSessions();
    api<{ usage: Record<string, number | string | null> }>("account/usage").then((r) => setUsage(r.usage)).catch(() => {});
    api<{ integrations: typeof integrations }>("integrations").then((r) => setIntegrations(r.integrations)).catch(() => {});
  }, [loadSessions]);

  const applyAppearance = (st: SettingsData) => {
    document.body.dataset.density = st.density;
    document.body.dataset.motion = st.motion;
    document.body.dataset.theme = st.theme === "system"
      ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
      : st.theme || "dark";
    document.body.dataset.accent = st.accent || "emerald";
    document.body.dataset.font = st.fontSize || "medium";
    localStorage.setItem("nexora-theme", document.body.dataset.theme);
    localStorage.setItem("nexora-accent", document.body.dataset.accent);
    localStorage.setItem("nexora-font", document.body.dataset.font);
  };
  const save = async (patch: Partial<SettingsData>, label = "Settings saved") => {
    if (!s) return;
    setS({ ...s, ...patch }); setSaving(true);
    try {
      const r = await api<{ settings: SettingsData; user: UserInfo }>("settings", { method: "PATCH", body: patch });
      setS(r.settings); onUser(r.user);
      applyAppearance(r.settings);
      toast(label);
    } catch (e) { toast((e as Error).message, "error"); }
    setSaving(false);
  };
  const changePw = async () => {
    setPwError("");
    if (pwNew.length < 6) { setPwError("New password must be at least 6 characters."); return; }
    if (pwConfirm !== pwNew) { setPwError("New passwords do not match."); return; }
    setPwBusy(true);
    try {
      await api("auth/change-password", { body: { currentPassword: pwCurrent, newPassword: pwNew } });
      setPwCurrent(""); setPwNew(""); setPwConfirm("");
      toast("Password changed — other sessions signed out");
      loadSessions();
    } catch (e) { setPwError((e as Error).message); toast((e as Error).message, "error"); }
    setPwBusy(false);
  };
  if (!s) return (
    <div className="view-inner" aria-label="Loading settings">
      <div className="skeleton" style={{ height: 44, marginBottom: 16 }} />
      <div className="skeleton" style={{ height: 320 }} />
    </div>
  );
  const Seg = ({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) => (
    <div className="seg">{options.map(([v, label]) => <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)}>{label}</button>)}</div>
  );
  const Switch = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button className={`switch ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
  );
  const Row = ({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) => (
    <div className="row-between"><div style={{ maxWidth: 460 }}><b style={{ fontSize: 14.5 }}>{title}</b><p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 3, lineHeight: 1.55 }}>{desc}</p></div>{children}</div>
  );
  const H = ({ children }: { children: React.ReactNode }) => <h2 style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>{children}</h2>;

  return (
    <div className="view-inner">
      <PageHead eyebrow="System" title="Settings" sub="Every setting persists server-side in your workspace and applies immediately."
        right={saving ? <span className="chip"><Spinner size={13} /> Saving…</span> : <span className="chip emerald"><CheckCircle2 size={13} /> All changes saved</span>} />
      <div className="settings-grid">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map((x) => (
            <button key={x.id} className={`nav-item ${section === x.id ? "active" : ""}`} onClick={() => setSection(x.id)}>
              <x.icon size={17} /><span className="nav-label">{x.label}</span>
            </button>
          ))}
        </nav>
        <div className="card">
          {section === "profile" && <>
            <H>Profile</H>
            <div style={{ display: "flex", gap: 15, alignItems: "center", margin: "14px 0 20px", flexWrap: "wrap" }}>
              {user.avatar
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={user.avatar} alt="Your avatar" className="avatar avatar-img" style={{ width: 58, height: 58, borderRadius: 18 }} />
                : <span className="avatar" style={{ width: 58, height: 58, fontSize: 21, borderRadius: 18 }}>{user.name.slice(0, 1).toUpperCase()}</span>}
              <div style={{ flex: 1, minWidth: 180 }}>
                <b style={{ fontSize: 16 }}>{user.name}</b> <VerifiedBadge verified={user.emailVerified} guest={user.guest} />
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>{user.email}{user.guest ? " · Guest workspace" : user.emailVerified ? " · Email verified" : " · Email not verified"}</p>
                {user.bio && <p style={{ color: "var(--text-secondary)", fontSize: 13, marginTop: 4 }}>{user.bio}</p>}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <label className="btn btn-ghost btn-sm" style={{ cursor: "pointer" }}>
                  <Upload size={14} /> Avatar
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 200_000) { toast("Avatar must be about 200 KB or smaller", "error"); return; }
                    const dataUrl = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
                    try {
                      const r = await api<{ user: UserInfo }>("account/profile", { method: "PATCH", body: { avatar: dataUrl } });
                      onUser(r.user); toast("Avatar updated");
                    } catch (err) { toast((err as Error).message, "error"); }
                    e.target.value = "";
                  }} />
                </label>
                {user.avatar && (
                  <button className="btn btn-danger btn-sm" onClick={async () => {
                    const r = await api<{ user: UserInfo }>("account/profile", { method: "PATCH", body: { avatar: "" } });
                    onUser(r.user); toast("Avatar removed — initials shown");
                  }}>Remove</button>
                )}
              </div>
            </div>
            <label className="field" htmlFor="dn">Display name</label>
            <div style={{ display: "flex", gap: 9, maxWidth: 440, flexWrap: "wrap" }}>
              <input id="dn" className="input" style={{ flex: "1 1 220px" }} defaultValue={s.displayName || user.name} key={user.name} />
              <button className="btn btn-primary" onClick={() => save({ displayName: (document.getElementById("dn") as HTMLInputElement).value }, "Profile saved")}>Save</button>
            </div>
            <label className="field" htmlFor="bio" style={{ marginTop: 16 }}>Bio</label>
            <div style={{ display: "flex", gap: 9, maxWidth: 560, flexWrap: "wrap" }}>
              <input id="bio" className="input" style={{ flex: "1 1 280px" }} value={bio} maxLength={300}
                onChange={(e) => setBio(e.target.value)} placeholder="A short line about you (shown on your profile)" />
              <button className="btn btn-primary" onClick={async () => {
                try {
                  const r = await api<{ user: UserInfo }>("account/profile", { method: "PATCH", body: { bio } });
                  onUser(r.user); toast("Bio saved");
                } catch (e) { toast((e as Error).message, "error"); }
              }}>Save bio</button>
            </div>
            {user.guest
              ? <div className="mode-banner" style={{ marginTop: 18 }}><AlertTriangle size={16} color="var(--warning)" /><span>You&apos;re in a <b>guest workspace</b>. Register an account from the sign-in screen to keep your data across devices and sessions.</span></div>
              : <>
                <h3 style={{ fontSize: 14, margin: "24px 0 10px" }}>Change email</h3>
                <p style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.6, marginBottom: 12 }}>
                  We send a 6-digit confirmation code to the new address. Your email only changes after you enter it.
                </p>
                {emailStep === 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 440 }}>
                    <input className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="New email address" aria-label="New email address" />
                    <PasswordInput id="email-change-pw" label="Current password" value={emailPw} onChange={setEmailPw}
                      autoComplete="current-password" placeholder="Confirm with your password" />
                    <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={!newEmail || !emailPw}
                      onClick={async () => {
                        try {
                          const r = await api<{ message: string; sent: boolean }>("account/email-change", { body: { newEmail, password: emailPw } });
                          toast(r.message, r.sent ? "success" : "error");
                          if (r.sent) setEmailStep(1);
                        } catch (e) { toast((e as Error).message, "error"); }
                      }}>Send confirmation code</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 9, maxWidth: 440, flexWrap: "wrap" }}>
                    <input className="input" style={{ flex: "1 1 180px" }} value={emailCode} inputMode="numeric" maxLength={6}
                      onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" aria-label="Email change code" />
                    <button className="btn btn-primary" disabled={emailCode.length !== 6} onClick={async () => {
                      try {
                        const r = await api<{ user: UserInfo }>("account/email-change/verify", { body: { code: emailCode } });
                        onUser(r.user); setEmailStep(0); setNewEmail(""); setEmailPw(""); setEmailCode("");
                        toast("Email changed and verified");
                      } catch (e) { toast((e as Error).message, "error"); }
                    }}>Confirm new email</button>
                    <button className="btn btn-ghost" onClick={() => setEmailStep(0)}>Cancel</button>
                  </div>
                )}
              </>}
          </>}
          {section === "appearance" && <>
            <H>Appearance</H>
            <Row title="Theme" desc="Midnight is the signature NEXORA look. Light is a full ivory theme. System follows your device.">
              <Seg value={s.theme} options={[["dark", "Midnight"], ["light", "Light"], ["system", "System"]]} onChange={(v) => save({ theme: v }, "Theme updated")} /></Row>
            <Row title="Accent" desc="Recolors highlights, buttons and the brand gradient across the app.">
              <div style={{ display: "flex", gap: 8 }}>
                {[["emerald", "#20D6A0"], ["teal", "#31AFC0"], ["violet", "#6955E8"], ["amber", "#FFB84D"], ["rose", "#FF8FB2"]].map(([v, c]) => (
                  <button key={v} className={`accent-dot ${s.accent === v ? "on" : ""}`} style={{ background: c }}
                    aria-label={`${v} accent`} aria-pressed={s.accent === v}
                    onClick={() => save({ accent: v }, `${v[0].toUpperCase() + v.slice(1)} accent on`)} />
                ))}
              </div></Row>
            <Row title="Interface density" desc="Comfortable spacing or a compact pro layout.">
              <Seg value={s.density} options={[["comfortable", "Comfortable"], ["compact", "Compact"]]} onChange={(v) => save({ density: v }, "Density updated")} /></Row>
            <Row title="Font size" desc="Scales interface and message text.">
              <Seg value={s.fontSize} options={[["small", "Small"], ["medium", "Medium"], ["large", "Large"]]} onChange={(v) => save({ fontSize: v }, "Font size updated")} /></Row>
            <Row title="Motion" desc="GSAP entrance and micro-interactions. Reduced respects accessibility preferences.">
              <Seg value={s.motion} options={[["full", "Full"], ["reduced", "Reduced"]]} onChange={(v) => save({ motion: v }, "Motion preference saved")} /></Row>
            <Row title="Cursor ring" desc="Subtle emerald ring that follows your pointer on desktop (native cursor stays). Applies after reload.">
              <Seg value={typeof window !== "undefined" && localStorage.getItem("nexora-cursor") === "off" ? "off" : "on"}
                options={[["on", "On"], ["off", "Off"]]}
                onChange={(v) => { localStorage.setItem("nexora-cursor", v); toast(v === "on" ? "Cursor ring on — reload to apply" : "Cursor ring off — reload to apply"); }} /></Row>
            <Row title="Onboarding tour" desc="Replay the welcome tour anytime from the command palette (Ctrl+K → tour).">
              <span className="chip">{s.onboardingDone ? "Completed" : "Not completed"}</span></Row>
          </>}
          {section === "language" && <>
            <H>Language</H>
            <Row title="Reply language" desc="NEXORA remembers your language per conversation. Saying 'Roman Urdu mein baat karo' or 'Explain in English' in chat updates this automatically. Interface labels stay in English.">
              <select className="input" style={{ width: 240 }} value={s.language || ""} onChange={(e) => save({ language: e.target.value }, "Language preference saved")} aria-label="Reply language">
                <option value="">Auto-detect</option>
                <option value="roman-urdu">Roman Urdu</option>
                <option value="en">English</option>
                <option value="urdu">Urdu (script)</option>
                <option value="hindi">Hindi</option>
                <option value="hinglish">Hinglish</option>
              </select></Row>
          </>}
          {section === "ai" && <>
            <H>AI & Models</H>
            <Row title="Provider" desc={aiConfigured || s.hasApiKey ? "OpenRouter is available for your chats." : "OpenRouter key not configured — Basic mode active. Add your own key in API Keys, or see Integrations."}>
              <span className={`chip ${aiConfigured || s.hasApiKey ? "emerald" : "warn"}`}>{s.hasApiKey ? "Your key" : aiConfigured ? "Configured" : "Pending"}</span></Row>
            <Row title="Default model" desc="Capability routing may pick a specialist model per request; your explicit composer choice always wins.">
              <select className="input" style={{ width: 260 }} value={s.defaultModel} onChange={(e) => save({ defaultModel: e.target.value }, "Default model saved")} aria-label="Default model">
                <option value="openrouter/free">Auto · Smart Routing (recommended)</option>
                <option value="google/gemma-4-31b-it:free">Gemma 4 31B · Free — chat, vision, Roman Urdu</option>
                <option value="z-ai/glm-5.3:free">GLM 5.3 · Free — coding + reasoning</option>
                <option value="nvidia/nemotron-3-ultra-550b-a55b:free">Nemotron 3 Ultra · Free — reasoning</option>
              </select></Row>
            <Row title="Custom model ID" desc="Any OpenRouter model ID. Overrides the default when set.">
              <div style={{ display: "flex", gap: 8 }}>
                <input className="input" style={{ width: 220 }} defaultValue={s.customModel} placeholder="provider/model" id="cm" aria-label="Custom model ID" />
                <button className="btn btn-ghost btn-sm" onClick={() => save({ customModel: (document.getElementById("cm") as HTMLInputElement).value }, "Custom model saved")}>Save</button>
              </div></Row>
            <Row title={`Creativity (temperature) · ${s.temperature.toFixed(1)}`} desc="Lower is precise, higher is creative. Also adjustable in the composer Tune menu.">
              <input type="range" min={0} max={2} step={0.1} value={s.temperature} aria-label="Temperature"
                onChange={(e) => setS({ ...s, temperature: Number(e.target.value) })}
                onMouseUp={() => save({ temperature: s.temperature }, "Creativity saved")} onTouchEnd={() => save({ temperature: s.temperature }, "Creativity saved")} />
            </Row>
            <Row title="Default response length" desc="Short, balanced or detailed replies. Length instructions in chat still override.">
              <Seg value={s.responseLength} options={[["short", "Short"], ["balanced", "Balanced"], ["detail", "Detailed"]]}
                onChange={(v) => save({ responseLength: v }, "Response length saved")} /></Row>
            <Row title="Headless browser" desc="Off = visible Chromium window on desktop/local. Serverless always runs headless.">
              <Switch on={s.browserHeadless} label="Headless browser" onChange={(v) => save({ browserHeadless: v }, v ? "Headless mode on" : "Visible browser preferred")} /></Row>
            <Row title="Default search engine" desc="Used by browser search tasks, with automatic fallback to the other engine.">
              <Seg value={s.searchEngine} options={[["bing", "Bing"], ["duckduckgo", "DuckDuckGo"]]} onChange={(v) => save({ searchEngine: v })} /></Row>
          </>}
          {section === "memory" && <>
            <H>Memory</H>
            <Row title="Memory in chat" desc="When on, approved memories personalize answers. Turn off and NEXORA chats without any memory context — and 'remember that…' will not save.">
              <Switch on={s.memoryEnabled} label="Memory in chat" onChange={(v) => save({ memoryEnabled: v }, v ? "Memory enabled" : "Memory disabled — chat will not use or save memories")} /></Row>
            <div style={{ marginTop: 18 }}><MemoryView embedded /></div>
          </>}
          {section === "data" && <>
            <H>Data Controls</H>
            <Row title="Chat history" desc="When off, new chats behave like temporary chats and are not saved to history.">
              <Switch on={s.historyEnabled} label="Save chat history" onChange={(v) => save({ historyEnabled: v }, v ? "History saving on" : "History saving off — new chats will not be saved")} /></Row>
            <Row title="Export all data" desc="Download everything in your workspace as JSON: chats, projects, library, memories, tasks, research, prompts, bookmarks and settings (never passwords or keys).">
              <button className="btn btn-ghost btn-sm" onClick={async () => {
                try {
                  const data = await api<Record<string, unknown>>("account/export");
                  download(`nexora-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
                  toast("Data exported");
                } catch (e) { toast((e as Error).message, "error"); }
              }}><Download size={14} /> Export JSON</button></Row>
            <Row title="Import chats" desc="Import conversations from a NEXORA export JSON. Imported chats get fresh IDs and never overwrite existing ones.">
              <label className="btn btn-ghost btn-sm" style={{ cursor: "pointer" }}>
                <Upload size={14} /> Import JSON
                <input type="file" accept=".json,application/json" hidden onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const parsed = JSON.parse(await f.text());
                    const r = await api<{ imported: number; messages: number }>("account/import", { body: parsed });
                    toast(`Imported ${r.imported} conversation(s), ${r.messages} messages`);
                  } catch (err) { toast(`Import failed: ${(err as Error).message}`, "error"); }
                  e.target.value = "";
                }} />
              </label></Row>
            <Row title="Delete all chat history" desc="Permanently deletes every conversation. Projects, library and memories stay.">
              <button className="btn btn-danger btn-sm" onClick={async () => {
                if (!window.confirm("Delete ALL chat history permanently?")) return;
                try {
                  const r = await api<{ deleted: number }>("account/delete-history", { body: {} });
                  toast(`Deleted ${r.deleted} conversation(s)`);
                } catch (e) { toast((e as Error).message, "error"); }
              }}><Trash2 size={14} /> Delete history</button></Row>
            <div className="danger-zone">
              <h3 style={{ fontSize: 14.5, color: "var(--danger)" }}>Delete account</h3>
              <p style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.6, margin: "8px 0 14px" }}>
                Permanently deletes your account and all workspace data — chats, projects, library, memories,
                tasks, research, documents, prompts, bookmarks, sessions and your coding sandbox. This cannot be undone.
                Export your data first if you want a copy.
              </p>
              {!confirmDeleteAccount
                ? <button className="btn btn-danger btn-sm" onClick={() => setConfirmDeleteAccount(true)}>Delete my account…</button>
                : <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 420 }}>
                    {!user.guest && <PasswordInput id="delete-pw" label="Confirm with your password" value={deletePw} onChange={setDeletePw}
                      autoComplete="current-password" placeholder="Your password" />}
                    <div style={{ display: "flex", gap: 8 }}>
                      <button className="btn btn-danger" disabled={!user.guest && !deletePw} onClick={async () => {
                        try {
                          await api("account/delete", { body: { password: deletePw } });
                          toast("Account deleted");
                          window.location.href = "/login";
                        } catch (e) { toast((e as Error).message, "error"); }
                      }}>Permanently delete everything</button>
                      <button className="btn btn-ghost" onClick={() => setConfirmDeleteAccount(false)}>Cancel</button>
                    </div>
                  </div>}
            </div>
          </>}
          {section === "notifications" && <>
            <H>Notifications</H>
            <Row title="Task reminders" desc="In-app due badges always show. Browser notifications fire for due reminders while NEXORA is open, where you have granted permission.">
              <Switch on={s.notifyTaskReminders} label="Task reminders" onChange={(v) => save({ notifyTaskReminders: v }, v ? "Task reminders on" : "Task reminders off")} /></Row>
            <Row title="Browser notification permission" desc={"Notification" in window ? `Current permission: ${Notification.permission}.` : "This browser does not support the Notification API."}>
              <button className="btn btn-ghost btn-sm" disabled={!("Notification" in window) || Notification.permission === "granted"}
                onClick={async () => {
                  const p = await Notification.requestPermission();
                  toast(p === "granted" ? "Notifications allowed" : `Notification permission: ${p}`, p === "granted" ? "success" : "error");
                }}>
                {"Notification" in window && Notification.permission === "granted" ? "Allowed" : "Allow notifications"}
              </button></Row>
            <Row title="Product updates" desc="Occasional news about new NEXORA features. No marketing spam, ever.">
              <Switch on={s.notifyProduct} label="Product updates" onChange={(v) => save({ notifyProduct: v }, v ? "Product updates on" : "Product updates off")} /></Row>
          </>}
          {section === "integrations" && <>
            <H>Integrations</H>
            <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.6, marginBottom: 14 }}>
              Live status from the server. Keys live only in server environment variables — never in the browser.
            </p>
            {integrations.map((i) => (
              <div key={i.name} className="row-between">
                <div style={{ maxWidth: 460 }}>
                  <b style={{ fontSize: 14 }}>{i.name}</b>
                  <p style={{ color: "var(--text-secondary)", fontSize: 12.5, marginTop: 3, lineHeight: 1.55 }}>{i.purpose}</p>
                  <p style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>Env: <code>{i.env}</code></p>
                </div>
                <span className={`chip ${i.status === "Configured" ? "emerald" : "warn"}`}>{i.status}</span>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" style={{ marginTop: 14 }} onClick={() => go("integrations")}>Open full Integrations page</button>
          </>}
          {section === "apikeys" && <>
            <H>API Keys</H>
            <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.65, marginBottom: 16 }}>
              Add your own OpenRouter key and your chats use it (your quota, your models).
              It is stored <b>AES-256-GCM encrypted</b> on the server, shown only masked, and never returned by the API.
            </p>
            <Row title="Your OpenRouter key" desc={s.hasApiKey ? "A personal key is saved and active for your chats." : "No personal key saved. Chats use the deployment key if configured, otherwise Basic mode."}>
              <span className={`chip ${s.hasApiKey ? "emerald" : "warn"}`}>{s.hasApiKey ? s.apiKeyMasked : "Not set"}</span></Row>
            <div style={{ display: "flex", gap: 9, marginTop: 16, flexWrap: "wrap" }}>
              <input className="input" style={{ flex: "1 1 280px" }} type="password" value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)} placeholder="sk-or-v1-…" aria-label="Your OpenRouter API key" autoComplete="off" />
              <button className="btn btn-primary" disabled={apiKeyInput.trim().length < 20} onClick={async () => {
                try {
                  const r = await api<{ settings: SettingsData }>("settings/api-key", { body: { key: apiKeyInput.trim() } });
                  setS(r.settings); setApiKeyInput("");
                  toast("Personal key saved (encrypted) — your chats now use it");
                } catch (e) { toast((e as Error).message, "error"); }
              }}>Save key</button>
              {s.hasApiKey && (
                <button className="btn btn-danger" onClick={async () => {
                  const r = await api<{ settings: SettingsData }>("settings/api-key", { method: "DELETE" });
                  setS(r.settings); toast("Personal key removed");
                }}>Remove key</button>
              )}
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.6 }}>
              Get a free key at openrouter.ai/keys. Never paste keys into chat — this field sends it straight to encrypted server storage.
            </p>
            <div style={{ marginTop: 28 }}>
              <Row title="Your Google Gemini key" desc={s.hasGeminiKey ? "Gemini is active and preferred for your chat, coding and image analysis." : "No Gemini key saved. Add one and Gemini becomes your preferred provider, with OpenRouter as fallback."}>
                <span className={`chip ${s.hasGeminiKey ? "emerald" : "warn"}`}>{s.hasGeminiKey ? s.geminiKeyMasked : "Not set"}</span></Row>
              <div style={{ display: "flex", gap: 9, marginTop: 16, flexWrap: "wrap" }}>
                <input className="input" style={{ flex: "1 1 280px" }} type="password" value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)} placeholder="AIza…" aria-label="Your Google Gemini API key" autoComplete="off" />
                <button className="btn btn-primary" disabled={geminiKeyInput.trim().length < 20} onClick={async () => {
                  try {
                    const r = await api<{ settings: SettingsData }>("settings/gemini-key", { body: { key: geminiKeyInput.trim() } });
                    setS(r.settings); setGeminiKeyInput("");
                    toast("Gemini key saved (encrypted) — Gemini is now your preferred provider");
                  } catch (e) { toast((e as Error).message, "error"); }
                }}>Save Gemini key</button>
                {s.hasGeminiKey && (
                  <button className="btn btn-danger" onClick={async () => {
                    const r = await api<{ settings: SettingsData }>("settings/gemini-key", { method: "DELETE" });
                    setS(r.settings); toast("Gemini key removed");
                  }}>Remove key</button>
                )}
              </div>
              <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12, lineHeight: 1.6 }}>
                Create a free key in Google AI Studio (aistudio.google.com/apikey). Stored AES-256-GCM encrypted, shown only masked, never returned by the API.
              </p>
            </div>
          </>}
          {section === "usage" && <>
            <H>Usage</H>
            <p style={{ color: "var(--text-secondary)", fontSize: 13.5, lineHeight: 1.6, marginBottom: 16 }}>
              Real counts from your workspace activity — nothing invented.
            </p>
            {usage ? (
              <div className="usage-grid">
                {([
                  ["Conversations", usage.conversations], ["Messages", usage.messages],
                  ["Your messages", usage.userMessages], ["AI replies", usage.assistantMessages],
                  ["Thumbs up", usage.feedbackUp], ["Thumbs down", usage.feedbackDown],
                  ["Tasks", usage.tasks], ["Research reports", usage.researchReports],
                  ["Documents", usage.documents], ["Library items", usage.libraryItems],
                  ["Memories", usage.memories], ["Projects", usage.projects],
                  ["Bookmarks", usage.bookmarks], ["Activity events", usage.activityEvents],
                ] as [string, number | string | null][]).map(([label, v]) => (
                  <div key={label} className="usage-card"><b>{String(v ?? 0)}</b><span>{label}</span></div>
                ))}
              </div>
            ) : <Spinner size={22} />}
            {usage && (
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 16 }}>
                Account created {usage.accountCreatedAt ? new Date(String(usage.accountCreatedAt)).toLocaleDateString() : "—"}
                {usage.lastLoginAt ? ` · Last sign-in ${new Date(String(usage.lastLoginAt)).toLocaleString()}` : ""}
              </p>
            )}
          </>}
          {section === "security" && <>
            <H>Security</H>
            <Row title="Password storage" desc="scrypt-hashed with per-user salt. Sessions are httpOnly cookies; only token hashes are stored. Repeated failed sign-ins lock the account for 15 minutes."><span className="chip emerald">Protected</span></Row>
            <Row title="API keys" desc="Provider keys exist only in server environment variables or your encrypted personal key — never in the browser."><span className="chip emerald">Server-only</span></Row>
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
            <h3 style={{ fontSize: 14, margin: "22px 0 10px" }}>Sessions & devices ({sessions.length})</h3>
            {sessions.map((x) => (
              <div key={x.id} className="row-between">
                <div>
                  <b style={{ fontSize: 13.5 }}>{x.label}</b>
                  {x.current && <span className="chip emerald" style={{ marginLeft: 8 }}>This device</span>}
                  <p style={{ color: "var(--text-muted)", fontSize: 12 }}>
                    Started {fmtDate(x.createdAt)} · expires {new Date(x.expiresAt).toLocaleDateString()}
                    {x.ip ? ` · IP ${x.ip}` : ""}
                  </p>
                </div>
                <button className="btn btn-danger btn-sm" onClick={async () => {
                  try {
                    const r = await api<{ wasCurrent: boolean }>(`sessions/${x.id}`, { method: "DELETE" });
                    toast(r.wasCurrent ? "This session was revoked — signing out" : "Session revoked");
                    if (r.wasCurrent) window.location.href = "/login";
                    else loadSessions();
                  } catch (e) { toast((e as Error).message, "error"); }
                }}>Revoke</button>
              </div>
            ))}
            {sessions.length > 1 && (
              <button className="btn btn-danger btn-sm" style={{ marginTop: 14 }} onClick={async () => {
                const r = await api<{ revoked: number }>("sessions/revoke-others", { body: {} });
                toast(`Revoked ${r.revoked} other session(s)`);
                loadSessions();
              }}>Revoke all other sessions</button>
            )}
            <h3 style={{ fontSize: 14, margin: "22px 0 10px" }}>Login activity</h3>
            {loginEvents.length === 0
              ? <p style={{ color: "var(--text-muted)", fontSize: 13 }}>No login events recorded yet. Sign-ins, failed attempts and lockouts will appear here.</p>
              : loginEvents.slice(0, 15).map((e) => (
                <div key={e.id} className="row-between">
                  <div>
                    <b style={{ fontSize: 13 }}>{e.detail}</b>
                    <p style={{ color: "var(--text-muted)", fontSize: 12 }}>{new Date(e.at).toLocaleString()}{e.ip ? ` · IP ${e.ip}` : ""}</p>
                  </div>
                  <span className={`chip ${e.kind === "success" ? "emerald" : "warn"}`}>{e.kind}</span>
                </div>
              ))}
          </>}
        </div>
      </div>
    </div>
  );
}

export { Search };
