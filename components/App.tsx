"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Home as HomeIcon, Plus, Search, MessageSquare, Globe, Telescope, Code2, Palette as PaletteIcon, FileSearch,
  FolderKanban, Library as LibraryIcon, ListTodo, Plug, Activity as ActivityIcon, Settings as SettingsIcon,
  PanelLeft, Bell, ChevronDown, LogOut, Brain, Trash2, X, LogIn, UserPlus, Pencil, Check,
  Pin, Archive, ArchiveRestore, MoreHorizontal, Folder, Tag, Download, Upload, Keyboard, Ghost,
  Sun, Moon, Sparkles, CheckSquare, Square, Rocket,
} from "lucide-react";
import { api, download, fmtDate, type UserInfo, type View } from "@/lib/client";
import { Emblem, ToastProvider, useToast, Spinner } from "./ui";
import { Home, Chat } from "./chat";
import { BrowserAgent } from "./browser";
import { Research, Documents, Coding, Creative } from "./studios";
import { Projects, Library, Tasks, Activity, MemoryView, Integrations, Settings } from "./workspace";
import type { Attachment, ComposerOpts } from "./composer";
import { AuthPage } from "./auth";
import { MotionRoot, pageEnter } from "@/lib/motion";
import { VerifyBanner, VerifyModal, VerifiedBadge } from "./verify";

const NAV: { group: string; items: { view: View; label: string; icon: React.ElementType; kbd?: string }[] }[] = [
  { group: "HOME", items: [
    { view: "home", label: "Home", icon: HomeIcon },
    { view: "chat", label: "New Chat", icon: Plus },
    { view: "home", label: "Search", icon: Search, kbd: "Ctrl K" },
  ]},
  { group: "INTELLIGENCE", items: [
    { view: "chat", label: "AI Chat", icon: MessageSquare },
    { view: "browser", label: "Browser Agent", icon: Globe },
    { view: "research", label: "Deep Research", icon: Telescope },
    { view: "coding", label: "Coding Agent", icon: Code2 },
    { view: "creative", label: "Creative Studio", icon: PaletteIcon },
    { view: "documents", label: "Document Intelligence", icon: FileSearch },
  ]},
  { group: "WORKSPACE", items: [
    { view: "projects", label: "Projects", icon: FolderKanban },
    { view: "library", label: "Library", icon: LibraryIcon },
    { view: "tasks", label: "Recent Tasks", icon: ListTodo },
    { view: "memory", label: "Memory", icon: Brain },
  ]},
  { group: "SYSTEM", items: [
    { view: "integrations", label: "Integrations", icon: Plug },
    { view: "activity", label: "Activity", icon: ActivityIcon },
    { view: "settings", label: "Settings", icon: SettingsIcon },
  ]},
];
const VIEW_LABEL: Record<View, string> = {
  home: "Home", chat: "AI Chat", browser: "Browser Agent", research: "Deep Research", coding: "Coding Agent",
  creative: "Creative Studio", documents: "Document Intelligence", projects: "Projects", library: "Library",
  tasks: "Recent Tasks", integrations: "Integrations", activity: "Activity", settings: "Settings", memory: "Memory",
};

export const VIEW_ROUTES: Record<View, string> = {
  home: "/", chat: "/chat", browser: "/browser", research: "/research", coding: "/coding",
  creative: "/creative", documents: "/documents", projects: "/projects", library: "/library",
  tasks: "/tasks", integrations: "/integrations", activity: "/activity", settings: "/settings", memory: "/memory",
};
export type Route = View | "login" | "signup" | "forgot";
export function routeFromPath(path: string): Route {
  if (path === "/login") return "login";
  if (path === "/signup") return "signup";
  if (path === "/forgot-password") return "forgot";
  const found = (Object.entries(VIEW_ROUTES) as [View, string][]).find(([, p]) => p === path);
  return found ? found[0] : "home";
}
const pathFor = (r: Route) => (r === "login" ? "/login" : r === "signup" ? "/signup" : r === "forgot" ? "/forgot-password" : VIEW_ROUTES[r]);

function Palette({ close, go, openConv, actions }: { close: () => void; go: (v: View) => void; openConv: (id: string) => void; actions: { id: string; title: string; hint: string; icon: React.ElementType; run: () => void }[] }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ kind: string; id: string; title: string; hint: string }[]>([]);
  const [sel, setSel] = useState(0);
  const navItems = NAV.flatMap((g) => g.items).filter((v, i, a) => a.findIndex((x) => x.label === v.label) === i);
  useEffect(() => {
    if (!q.trim()) { setResults([]); return; }
    const t = setTimeout(() => {
      api<{ results: typeof results }>(`search?q=${encodeURIComponent(q)}`).then((r) => setResults(r.results)).catch(() => setResults([]));
    }, 220);
    return () => clearTimeout(t);
  }, [q]);
  const filteredNav = navItems.filter((n) => n.label.toLowerCase().includes(q.toLowerCase()));
  const filteredActions = actions.filter((a) => a.title.toLowerCase().includes(q.toLowerCase()));
  const all = [
    ...filteredActions.map((a) => ({ kind: "action", id: a.id, title: a.title, hint: a.hint, icon: a.icon, view: "home" as View, run: a.run })),
    ...filteredNav.map((n) => ({ kind: "nav", id: n.label, title: n.label, hint: "Go to", icon: n.icon, view: n.view, run: undefined as (() => void) | undefined })),
    ...results.map((r) => ({ ...r, icon: MessageSquare, view: (r.kind === "conversation" ? "chat" : r.kind === "project" ? "projects" : r.kind === "document" ? "documents" : r.kind === "task" ? "tasks" : "library") as View, run: undefined as (() => void) | undefined })),
  ];
  const pick = (item: (typeof all)[number]) => {
    close();
    if (item.run) item.run();
    else if (item.kind === "conversation") openConv(item.id);
    else go(item.view);
  };
  return (
    <div className="palette-scrim" onClick={close} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }}
          placeholder="Search conversations, projects, files, tasks — or jump anywhere…"
          aria-label="Global search"
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(all.length - 1, s + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === "Enter" && all[sel]) pick(all[sel]);
          }} />
        <div className="palette-list">
          {all.length === 0 && <p style={{ padding: 16, color: "var(--text-muted)", fontSize: 13.5 }}>No matches. Try another search.</p>}
          {all.map((item, i) => (
            <button key={`${item.kind}-${item.id}-${i}`} className={`palette-item ${i === sel ? "sel" : ""}`}
              onMouseEnter={() => setSel(i)} onClick={() => pick(item)}>
              <item.icon size={16} color="var(--emerald)" />
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.title}</span>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{item.kind} · {item.hint}</span>
            </button>
          ))}
        </div>
        <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)", fontSize: 11.5, color: "var(--text-muted)", display: "flex", gap: 14 }}>
          <span><span className="kbd">↑↓</span> navigate</span><span><span className="kbd">Enter</span> open</span><span><span className="kbd">Esc</span> close</span>
        </div>
      </div>
    </div>
  );
}

/** Group chat history: Today / Yesterday / Previous 7 days / Older. */
function groupHistory<T extends { updatedAt: string }>(items: T[]): [string, T[]][] {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(new Date());
  const groups: [string, T[]][] = [["TODAY", []], ["YESTERDAY", []], ["PREVIOUS 7 DAYS", []], ["OLDER", []]];
  for (const item of items) {
    const t = startOfDay(new Date(item.updatedAt));
    if (t >= today) groups[0][1].push(item);
    else if (t >= today - 86400_000) groups[1][1].push(item);
    else if (t >= today - 7 * 86400_000) groups[2][1].push(item);
    else groups[3][1].push(item);
  }
  return groups.filter(([, list]) => list.length > 0);
}

function Shell({ initialRoute = "home" }: { initialRoute?: Route }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [route, setRoute] = useState<Route>(initialRoute);
  const view: View = route === "login" || route === "signup" || route === "forgot" ? "home" : route;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [model, setModel] = useState("openrouter/free");
  const [agent, setAgent] = useState("auto");
  const [convId, setConvId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);
  const [seed, setSeed] = useState<{ text: string; attachments: Attachment[]; opts?: ComposerOpts } | null>(null);
  const [tempStart, setTempStart] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [recent, setRecent] = useState<{ id: string; title: string; updatedAt: string; messageCount?: number; preview?: string; pinned?: boolean; archived?: boolean; folder?: string; tags?: string[]; shared?: boolean }[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [folderFilter, setFolderFilter] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [itemMenu, setItemMenu] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [installEvt, setInstallEvt] = useState<Event | null>(null);
  const [dueCount, setDueCount] = useState(0);
  const [historyQuery, setHistoryQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; title: string } | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [notif, setNotif] = useState<{ id: string; text: string; at: string }[] | null>(null);
  const [userMenu, setUserMenu] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);
  const booted = useRef(false);
  const [browserStatus, setBrowserStatus] = useState("idle");
  const viewRef = useRef<HTMLElement>(null);
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) { firstView.current = false; return; }
    pageEnter(viewRef.current);
  }, [view]);
  const toast = useToast();

  const filterRef = useRef({ q: "", archived: false, folder: "" });
  const refreshRecent = useCallback(async (q?: string) => {
    if (q !== undefined) filterRef.current.q = q;
    const f = filterRef.current;
    const params = new URLSearchParams();
    if (f.q) params.set("q", f.q);
    if (f.archived) params.set("archived", "1");
    if (f.folder) params.set("folder", f.folder);
    try {
      const r = await api<{ conversations: typeof recent; folders: string[]; archivedCount: number }>(`conversations?${params}`);
      setRecent(r.conversations.slice(0, 80));
      setFolders(r.folders || []);
      setArchivedCount(r.archivedCount || 0);
    } catch { /* guest fresh */ }
  }, []);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      try {
        const r = await api<{ user: UserInfo | null; aiConfigured: boolean; emailConfigured?: boolean; googleConfigured?: boolean }>("auth/me");
        setAiConfigured(r.aiConfigured);
        setEmailConfigured(!!r.emailConfigured);
        setGoogleConfigured(!!r.googleConfigured);
        if (r.user) { setUser(r.user); refreshRecent(); }
        else if (initialRoute !== "login" && initialRoute !== "signup" && initialRoute !== "forgot") {
          // Guest-first: workspace opens immediately, no auth wall.
          const g = await api<{ user: UserInfo }>("auth/guest", { body: {} });
          setUser(g.user); refreshRecent();
        }
      } catch { /* health/auth unreachable — loading screen clears below */ }
      setLoading(false);
    })();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const saved = localStorage.getItem("nexora-sidebar");
    if (saved === "collapsed") setCollapsed(true);
    const theme = localStorage.getItem("nexora-theme");
    if (theme) document.body.dataset.theme = theme;
    const accent = localStorage.getItem("nexora-accent");
    if (accent) document.body.dataset.accent = accent;
    const font = localStorage.getItem("nexora-font");
    if (font) document.body.dataset.font = font;
    if (!localStorage.getItem("nexora-onboarded")) setTimeout(() => setOnboarding(true), 900);
    const onInstall = (e: Event) => {
      e.preventDefault();
      if (!localStorage.getItem("nexora-install-dismissed")) setInstallEvt(e);
    };
    window.addEventListener("beforeinstallprompt", onInstall);
  }, [refreshRecent]);

  useEffect(() => {
    const onPop = () => setRoute(routeFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChatRef.current(); }
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      if (e.key === "?" && !typing) { e.preventDefault(); setShortcutsOpen(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (!user) return;
    api<{ state: { status: string } }>("browser/state").then((r) => setBrowserStatus(r.state.status)).catch(() => {});
    api<{ settings: { density: string; motion: string; defaultModel: string; theme: string; accent: string; fontSize: string; notifyTaskReminders: boolean } }>("settings")
      .then((r) => {
        document.body.dataset.density = r.settings.density;
        document.body.dataset.motion = r.settings.motion;
        document.body.dataset.theme = r.settings.theme === "system"
          ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
          : r.settings.theme || "dark";
        document.body.dataset.accent = r.settings.accent || "emerald";
        document.body.dataset.font = r.settings.fontSize || "medium";
        localStorage.setItem("nexora-theme", document.body.dataset.theme);
        localStorage.setItem("nexora-accent", document.body.dataset.accent);
        localStorage.setItem("nexora-font", document.body.dataset.font);
        if (r.settings.defaultModel) setModel(r.settings.defaultModel);
      })
      .catch(() => {});
    api<{ tasks: { dueAt?: string; status: string; title: string; reminderAt?: string }[] }>("tasks")
      .then((r) => {
        const nowMs = Date.now();
        const due = r.tasks.filter((t) => t.dueAt && t.status !== "completed" && new Date(t.dueAt).getTime() < nowMs + 86400_000);
        setDueCount(due.length);
        if ("Notification" in window && Notification.permission === "granted") {
          for (const t of r.tasks) {
            if (t.reminderAt && t.status !== "completed" && Math.abs(new Date(t.reminderAt).getTime() - nowMs) < 120_000) {
              new Notification("NEXORA task reminder", { body: t.title });
            }
          }
        }
      })
      .catch(() => {});
  }, [user, view]);

  const navigate = (r: Route) => {
    setRoute(r); setMobileOpen(false); setUserMenu(false); setProfileMenu(false);
    const p = pathFor(r);
    if (window.location.pathname !== p) window.history.pushState(null, "", p);
  };
  const go = (v: View) => navigate(v);
  const goAuth = (m: "login" | "signup" | "forgot") => navigate(m);
  const newChat = () => { setTempStart(false); setConvId(null); setSeed(null); setChatKey((k) => k + 1); go("chat"); };
  const newTempChat = () => { setTempStart(true); setConvId(null); setSeed(null); setChatKey((k) => k + 1); go("chat"); toast("Temporary chat — nothing will be saved"); };
  const newChatRef = useRef(newChat);
  newChatRef.current = newChat;
  const toggleTheme = async () => {
    const next = document.body.dataset.theme === "light" ? "dark" : "light";
    document.body.dataset.theme = next;
    localStorage.setItem("nexora-theme", next);
    api("settings", { method: "PATCH", body: { theme: next } }).catch(() => {});
    toast(next === "light" ? "Light theme on" : "Midnight theme on");
  };
  const exportAll = async () => {
    try {
      const data = await api<Record<string, unknown>>("account/export");
      download(`nexora-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
      toast("Your NEXORA data was exported as JSON");
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const importChats = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".json,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const r = await api<{ imported: number }>("account/import", { body: parsed });
        toast(`Imported ${r.imported} conversation(s)`);
        refreshRecent();
      } catch (e) { toast(`Import failed: ${(e as Error).message}`, "error"); }
    };
    input.click();
  };
  const openConv = (id: string) => { setConvId(id); setSeed(null); setChatKey((k) => k + 1); go("chat"); };
  const askFromHome = (text: string, attachments: Attachment[], opts?: ComposerOpts) => {
    setTempStart(!!opts?.temporary);
    setConvId(null); setSeed({ text, attachments, opts }); setChatKey((k) => k + 1); go("chat");
  };
  const logout = async () => {
    await api("auth/logout", { body: {} }).catch(() => {});
    setUser(null); setRecent([]); setConvId(null);
    toast(user?.guest ? "Guest session ended" : "Signed out");
    navigate("login");
  };
  const onAuth = (u: UserInfo) => {
    setUser(u); setConvId(null); setChatKey((k) => k + 1); refreshRecent(); navigate("home");
    if (!u.guest && !u.emailVerified && sessionStorage.getItem("nexora-just-signed-up")) {
      sessionStorage.removeItem("nexora-just-signed-up");
      setVerifyOpen(true);
    }
  };

  if (loading) return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18 }}>
      <Emblem size={72} animated /><Spinner size={22} />
      <p style={{ color: "var(--text-muted)", fontSize: 13, letterSpacing: ".14em" }}>NEXORA AI</p>
    </div>
  );
  if (route === "login" || route === "signup" || route === "forgot" || !user) {
    return <AuthPage mode={route === "signup" ? "signup" : route === "forgot" ? "forgot" : "login"} aiConfigured={aiConfigured} googleConfigured={googleConfigured}
      onAuth={onAuth} goAuth={goAuth}
      goWorkspace={async () => {
        if (user) { navigate("home"); return; }
        try { const g = await api<{ user: UserInfo }>("auth/guest", { body: {} }); onAuth(g.user); }
        catch (e) { toast((e as Error).message, "error"); }
      }} />;
  }

  const convAction = async (id: string, patch: Record<string, unknown>, label: string) => {
    try {
      await api(`conversations/${id}`, { method: "PATCH", body: patch });
      toast(label);
      refreshRecent();
    } catch (e) { toast((e as Error).message, "error"); }
  };
  const bulkAction = async (action: string) => {
    if (!selected.length) return;
    let folder: string | undefined;
    if (action === "folder") {
      folder = window.prompt("Folder name for selected chats (empty = remove from folder):", "") ?? undefined;
      if (folder === undefined) return;
    }
    try {
      const r = await api<{ affected: number }>("conversations/bulk", { body: { ids: selected, action, folder } });
      toast(`${r.affected} chat(s) ${action === "delete" ? "deleted" : action + "d"}`);
      setSelected([]); setSelectMode(false);
      refreshRecent();
    } catch (e) { toast((e as Error).message, "error"); }
  };

  const historyBlock = (
      <div className="recent-list">
        <div className="nav-group-title" style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ flex: 1 }}>{showArchived ? "ARCHIVED CHATS" : "CHAT HISTORY"}</span>
          <button className="icon-btn" style={{ width: 22, height: 22 }} title={selectMode ? "Exit select mode" : "Select multiple chats"}
            aria-label="Select multiple chats" onClick={() => { setSelectMode(!selectMode); setSelected([]); }}>
            <CheckSquare size={13} />
          </button>
          <button className="icon-btn" style={{ width: 22, height: 22 }} title={showArchived ? "Back to chat history" : `Archived chats (${archivedCount})`}
            aria-label="Toggle archived chats"
            onClick={() => {
              const next = !showArchived;
              setShowArchived(next);
              filterRef.current.archived = next;
              refreshRecent();
            }}>
            <Archive size={13} />
          </button>
        </div>
        <div className="history-search">
          <Search size={14} />
          <input value={historyQuery} placeholder="Search chats…"
            aria-label="Search chat history"
            onChange={(e) => { setHistoryQuery(e.target.value); refreshRecent(e.target.value.trim()); }} />
          {historyQuery && <button className="icon-btn" style={{ width: 20, height: 20 }} aria-label="Clear search"
            onClick={() => { setHistoryQuery(""); refreshRecent(""); }}><X size={12} /></button>}
        </div>
        {folders.length > 0 && (
          <div className="folder-chips">
            <button className={`chip ${!folderFilter ? "emerald" : ""}`} onClick={() => { setFolderFilter(""); filterRef.current.folder = ""; refreshRecent(); }}>All</button>
            {folders.map((f) => (
              <button key={f} className={`chip ${folderFilter === f ? "emerald" : ""}`}
                onClick={() => { setFolderFilter(f); filterRef.current.folder = f; refreshRecent(); }}>
                <Folder size={11} /> {f}
              </button>
            ))}
          </div>
        )}
        {selectMode && (
          <div className="bulk-bar" role="toolbar" aria-label="Bulk chat actions">
            <span style={{ fontSize: 12, fontWeight: 700 }}>{selected.length} selected</span>
            <button onClick={() => bulkAction("archive")} disabled={!selected.length}><Archive size={13} /> Archive</button>
            <button onClick={() => bulkAction("pin")} disabled={!selected.length}><Pin size={13} /> Pin</button>
            <button onClick={() => bulkAction("folder")} disabled={!selected.length}><Folder size={13} /> Folder</button>
            <button className="danger" onClick={() => bulkAction("delete")} disabled={!selected.length}><Trash2 size={13} /> Delete</button>
          </div>
        )}
        {recent.length === 0 && (
          <p className="history-empty">{historyQuery ? "No chats match your search." : showArchived ? "No archived chats. Archive a chat from its menu and it will live here." : "No chats yet. Start a conversation and it will appear here."}</p>
        )}
        {groupHistory(recent).map(([label, items]) => (
          <div key={label}>
            <div className="nav-group-title" style={{ paddingTop: 10 }}>{label}</div>
            {items.map((c) => (
              <div key={c.id} className={`recent-item ${convId === c.id && view === "chat" ? "active" : ""}`}
                role="button" tabIndex={0} title={c.preview || c.title}
                onClick={() => {
                  if (selectMode) { setSelected(selected.includes(c.id) ? selected.filter((x) => x !== c.id) : [...selected, c.id]); return; }
                  if (renaming !== c.id) openConv(c.id);
                }}
                onKeyDown={(e) => { if (e.key === "Enter" && renaming !== c.id && !selectMode) openConv(c.id); }}>
                {selectMode
                  ? (selected.includes(c.id) ? <CheckSquare size={15} color="var(--emerald)" /> : <Square size={15} />)
                  : c.pinned ? <Pin size={13} color="var(--emerald)" style={{ flexShrink: 0 }} /> : <MessageSquare size={14} style={{ flexShrink: 0 }} />}
                {renaming === c.id ? (
                  <input className="rename-input" value={renameText} autoFocus aria-label="Rename chat"
                    onChange={(e) => setRenameText(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter") {
                        const title = renameText.trim();
                        if (title) { await api(`conversations/${c.id}`, { method: "PATCH", body: { title } }); toast("Chat renamed"); }
                        setRenaming(null); refreshRecent();
                      }
                      if (e.key === "Escape") setRenaming(null);
                    }} />
                ) : (
                  <span className="t">{c.title}
                    <span className="meta">{c.messageCount ?? 0} messages · {fmtDate(c.updatedAt)}{c.folder ? ` · ${c.folder}` : ""}{(c.tags || []).length ? ` · ${(c.tags || []).map((t) => `#${t}`).join(" ")}` : ""}{c.shared ? " · shared" : ""}</span>
                  </span>
                )}
                {!selectMode && (
                  <span className="acts" style={{ position: "relative" }}>
                    <button className="icon-btn" aria-label={`Chat actions for ${c.title}`} aria-haspopup="menu"
                      onClick={(e) => { e.stopPropagation(); setItemMenu(itemMenu === c.id ? null : c.id); }}>
                      <MoreHorizontal size={14} />
                    </button>
                    {itemMenu === c.id && (
                      <span className="dropdown history-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                        <button onClick={() => { setItemMenu(null); setRenaming(c.id); setRenameText(c.title); }}><Pencil size={14} /> Rename</button>
                        <button onClick={() => { setItemMenu(null); convAction(c.id, { pinned: !c.pinned }, c.pinned ? "Chat unpinned" : "Chat pinned"); }}>
                          <Pin size={14} /> {c.pinned ? "Unpin" : "Pin to top"}
                        </button>
                        <button onClick={() => { setItemMenu(null); convAction(c.id, { archived: !c.archived }, c.archived ? "Chat restored from archive" : "Chat archived"); }}>
                          {c.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />} {c.archived ? "Unarchive" : "Archive"}
                        </button>
                        <button onClick={() => {
                          setItemMenu(null);
                          const folder = window.prompt("Folder name (empty = no folder):", c.folder || "");
                          if (folder !== null) convAction(c.id, { folder }, folder ? `Moved to folder "${folder}"` : "Removed from folder");
                        }}><Folder size={14} /> Move to folder…</button>
                        <button onClick={() => {
                          setItemMenu(null);
                          const tags = window.prompt("Tags, comma-separated:", (c.tags || []).join(", "));
                          if (tags !== null) convAction(c.id, { tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }, "Tags saved");
                        }}><Tag size={14} /> Edit tags…</button>
                        <button onClick={() => { setItemMenu(null); setConfirmDelete({ id: c.id, title: c.title }); }}>
                          <Trash2 size={14} /> Delete
                        </button>
                      </span>
                    )}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
  );

  return (
    <div className="shell">
      <MotionRoot />
      {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "open" : ""}`} aria-label="Main navigation">
        <div className="brand">
          <Emblem size={38} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="brand-name">NEXORA <span>AI</span></div>
            <div className="brand-tag">BEYOND BOUNDARIES</div>
          </div>
          <button className="icon-btn hide-m" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => { const v = !collapsed; setCollapsed(v); localStorage.setItem("nexora-sidebar", v ? "collapsed" : "open"); }}>
            <PanelLeft size={17} />
          </button>
          <button className="icon-btn" style={{ display: "none" }} aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={17} /></button>
        </div>
        <nav className="nav-scroll">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="nav-group-title">{g.group}</div>
              {g.items.map((item) => (
                <button key={item.label} className={`nav-item ${view === item.view && item.label !== "New Chat" && item.label !== "Search" ? "active" : ""}`}
                  title={item.label}
                  onClick={() => item.label === "New Chat" ? newChat() : item.label === "Search" ? setPalette(true) : go(item.view)}>
                  <item.icon size={18} /><span className="nav-label">{item.label}</span>
                  {item.kbd && <span className="kbd">{item.kbd}</span>}
                  {item.view === "tasks" && dueCount > 0 && <span className="due-badge" title={`${dueCount} task(s) due soon`}>{dueCount}</span>}
                </button>
              ))}
              {g.group === "INTELLIGENCE" && historyBlock}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot" style={{ position: "relative" }}>
          <button className="user-chip" onClick={() => setUserMenu(!userMenu)} aria-haspopup="menu" aria-expanded={userMenu}>
            {user.avatar
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={user.avatar} alt="" className="avatar avatar-img" />
              : <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>}
            <span className="user-meta"><span className="n"><span className="t-name">{user.name}</span> <VerifiedBadge verified={user.emailVerified} guest={user.guest} /></span><span className="e" style={{ display: "block" }}>{user.guest ? "Guest workspace" : user.email}</span></span>
            <ChevronDown size={15} color="var(--text-muted)" />
          </button>
          {userMenu && (
            <div className="dropdown" style={{ bottom: "calc(100% + 4px)", left: 12, right: 12 }} role="menu">
              <button onClick={() => { setUserMenu(false); go("settings"); }}><SettingsIcon size={15} /> Settings</button>
              <button onClick={() => { setUserMenu(false); go("memory"); }}><Brain size={15} /> Memory</button>
              <button onClick={() => { setUserMenu(false); go("integrations"); }}><Plug size={15} /> Integrations</button>
              <button onClick={() => { setUserMenu(false); toggleTheme(); }}><Sun size={15} /> Toggle light / midnight theme</button>
              <button onClick={() => { setUserMenu(false); exportAll(); }}><Download size={15} /> Export all data (JSON)</button>
              <button onClick={() => { setUserMenu(false); importChats(); }}><Upload size={15} /> Import chats (JSON)</button>
              <button onClick={() => { setUserMenu(false); setShortcutsOpen(true); }}><Keyboard size={15} /> Keyboard shortcuts</button>
              {user.guest && <>
                <button onClick={() => goAuth("login")}><LogIn size={15} /> Sign in</button>
                <button onClick={() => goAuth("signup")}><UserPlus size={15} /> Create account</button>
              </>}
              <button onClick={logout}><LogOut size={15} /> {user.guest ? "End guest session" : "Sign out"}</button>
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Menu" onClick={() => setMobileOpen(true)}><PanelLeft size={18} /></button>
          <span className="crumb">Workspace / <b>{VIEW_LABEL[view]}</b></span>
          <div className="topbar-right">
            {user.guest && <span className="status-pill guest-pill" title="You are exploring in an isolated guest workspace"><span className="dot warn" /> Guest Mode</span>}
            <span className="status-pill hide-m" title="AI provider status">
              <span className={`dot ${aiConfigured ? "on" : "warn"}`} /> {aiConfigured ? "AI connected" : "Basic mode"}
            </span>
            <button className="status-pill hide-m" onClick={() => go("browser")} title="Browser agent status">
              <Globe size={13} /> Browser: {browserStatus}
            </button>
            <button className="btn btn-ghost btn-sm hide-m" data-magnetic="0.18" onClick={newChat}><Plus size={14} /> New Chat</button>
            <div style={{ position: "relative" }}>
              <button className="icon-btn" aria-label="Notifications" onClick={async () => {
                if (notif) { setNotif(null); return; }
                const r = await api<{ activity: typeof notif }>("activity").catch(() => ({ activity: [] }));
                setNotif((r.activity || []).slice(0, 8));
              }}><Bell size={17} /></button>
              {notif && (
                <div className="dropdown" style={{ top: "calc(100% + 8px)", right: 0, width: 320 }} role="menu">
                  <div className="dd-head">RECENT ACTIVITY</div>
                  {notif.length === 0 && <p style={{ padding: "8px 11px", fontSize: 13, color: "var(--text-muted)" }}>Nothing yet.</p>}
                  {notif.map((n) => (
                    <div key={n.id} style={{ padding: "8px 11px", fontSize: 13, color: "var(--text-secondary)" }}>
                      {n.text}<span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>{fmtDate(n.at)}</span>
                    </div>
                  ))}
                  <button onClick={() => { setNotif(null); go("activity"); }}><ActivityIcon size={14} /> View all activity</button>
                </div>
              )}
            </div>
            <div style={{ position: "relative" }}>
              <button className="avatar" style={{ width: 34, height: 34, cursor: "pointer", overflow: "hidden", padding: 0 }} title={user.name}
                aria-haspopup="menu" aria-expanded={profileMenu} aria-label="Profile menu"
                onClick={() => setProfileMenu(!profileMenu)}>
                {user.avatar
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={user.avatar} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  : user.name.slice(0, 1).toUpperCase()}
              </button>
              {profileMenu && (
                <div className="dropdown" style={{ top: "calc(100% + 8px)", right: 0, width: 240 }} role="menu">
                  <div className="dd-head">{user.guest ? "GUEST WORKSPACE" : user.email.toUpperCase()}</div>
                  {user.guest && <>
                    <button onClick={() => goAuth("login")}><LogIn size={15} /> Sign in</button>
                    <button onClick={() => goAuth("signup")}><UserPlus size={15} /> Create account</button>
                  </>}
                  <button onClick={() => go("settings")}><SettingsIcon size={15} /> Settings</button>
                  <button onClick={() => go("memory")}><Brain size={15} /> Memory</button>
                  <button onClick={logout}><LogOut size={15} /> {user.guest ? "End guest session" : "Sign out"}</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <VerifyBanner user={user} emailConfigured={emailConfigured} onVerify={() => setVerifyOpen(true)} />
        <main className="view" key={view} ref={viewRef}>
          {view === "home" && <div className="view-inner" style={{ maxWidth: 1180, paddingTop: 8 }}>
            <Home userName={user.name} aiConfigured={aiConfigured} go={go} model={model} setModel={setModel} agent={agent} setAgent={setAgent} onAsk={askFromHome} />
          </div>}
          {view === "chat" && <Chat key={chatKey} convId={convId} seed={seed} clearSeed={() => setSeed(null)}
            model={model} setModel={setModel} agent={agent} setAgent={setAgent}
            aiConfigured={aiConfigured} userName={user.name} go={go}
            onConversation={(id) => setConvId(id)} refreshRecent={refreshRecent} startTemporary={tempStart} />}
          {view === "browser" && <BrowserAgent />}
          {view === "research" && <Research />}
          {view === "coding" && <Coding />}
          {view === "creative" && <Creative aiConfigured={aiConfigured} go={(v) => go(v as View)} />}
          {view === "documents" && <Documents />}
          {view === "projects" && <Projects />}
          {view === "library" && <Library />}
          {view === "tasks" && <Tasks />}
          {view === "memory" && <MemoryView />}
          {view === "integrations" && <Integrations aiConfigured={aiConfigured} />}
          {view === "activity" && <Activity />}
          {view === "settings" && <Settings user={user} aiConfigured={aiConfigured} go={(v) => go(v as View)} onUser={setUser} />}
        </main>

        <nav className="mobile-nav" aria-label="Mobile navigation">
          {[
            { v: "home" as View, label: "Home", icon: HomeIcon },
            { v: "chat" as View, label: "Chat", icon: MessageSquare },
            { v: "browser" as View, label: "Browser", icon: Globe },
            { v: "research" as View, label: "Research", icon: Telescope },
            { v: "settings" as View, label: "Settings", icon: SettingsIcon },
          ].map((n) => (
            <button key={n.v} className={view === n.v ? "active" : ""} onClick={() => n.v === "chat" ? newChat() : go(n.v)}>
              <n.icon size={20} />{n.label}
            </button>
          ))}
        </nav>
      </div>
      {verifyOpen && !user.guest && !user.emailVerified && (
        <VerifyModal user={user} onClose={() => setVerifyOpen(false)} onVerified={(u) => setUser(u)} />
      )}
      {confirmDelete && (
        <div className="modal-scrim" onClick={() => setConfirmDelete(null)} role="dialog" aria-modal="true" aria-label="Delete chat">
          <div className="modal" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>Delete this chat?</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: 14, lineHeight: 1.6, margin: "10px 0 20px" }}>
              “{confirmDelete.title}” and all its messages will be permanently deleted.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={async () => {
                const id = confirmDelete.id;
                setConfirmDelete(null);
                await api(`conversations/${id}`, { method: "DELETE" });
                if (convId === id) { setConvId(null); setChatKey((k) => k + 1); }
                refreshRecent(historyQuery.trim());
                toast("Chat deleted");
              }}>Delete chat</button>
            </div>
          </div>
        </div>
      )}
      {palette && <Palette close={() => setPalette(false)} go={go} openConv={openConv} actions={[
        { id: "new-chat", title: "New chat", hint: "Ctrl+Shift+O", icon: Plus, run: newChat },
        { id: "temp-chat", title: "Temporary chat (incognito)", hint: "Not saved", icon: Ghost, run: newTempChat },
        { id: "theme", title: "Toggle light / midnight theme", hint: "Appearance", icon: Moon, run: toggleTheme },
        { id: "settings", title: "Open Settings", hint: "Profile, models, data", icon: SettingsIcon, run: () => go("settings") },
        { id: "export", title: "Export all data (JSON)", hint: "Download", icon: Download, run: exportAll },
        { id: "import", title: "Import chats (JSON)", hint: "Upload", icon: Upload, run: importChats },
        { id: "shortcuts", title: "Keyboard shortcuts", hint: "?", icon: Keyboard, run: () => setShortcutsOpen(true) },
        { id: "tour", title: "Replay onboarding tour", hint: "Guide", icon: Rocket, run: () => setOnboarding(true) },
      ]} />}
      {shortcutsOpen && (
        <div className="modal-scrim" onClick={() => setShortcutsOpen(false)} role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
          <div className="modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 16 }}>Keyboard shortcuts</h2>
            {[
              ["Ctrl / Cmd + K", "Command palette & search"],
              ["Ctrl / Cmd + Shift + O", "New chat"],
              ["?", "This shortcuts dialog"],
              ["Enter", "Send message"],
              ["Shift + Enter", "New line in composer"],
              ["/", "Slash commands in composer"],
              ["@", "Mention a project or memory"],
              ["Esc", "Close dialog / menu"],
            ].map(([k, d]) => (
              <div key={k} className="shortcut-row"><span className="kbd">{k}</span><span>{d}</span></div>
            ))}
            <button className="btn btn-primary" style={{ marginTop: 18, width: "100%", justifyContent: "center" }} onClick={() => setShortcutsOpen(false)}>Done</button>
          </div>
        </div>
      )}
      {onboarding && !verifyOpen && (
        <Onboarding close={() => { setOnboarding(false); localStorage.setItem("nexora-onboarded", "1"); api("settings", { method: "PATCH", body: { onboardingDone: true } }).catch(() => {}); }}
          go={(v) => { setOnboarding(false); localStorage.setItem("nexora-onboarded", "1"); go(v); }} />
      )}
      {installEvt && (
        <div className="install-banner" role="status">
          <Sparkles size={17} color="var(--emerald)" />
          <span style={{ flex: 1 }}><b>Install NEXORA AI</b> — add it to your home screen for a full-screen app experience.</span>
          <button className="btn btn-primary btn-sm" onClick={async () => {
            const evt = installEvt as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
            await evt.prompt();
            const choice = await evt.userChoice.catch(() => ({ outcome: "dismissed" }));
            if (choice.outcome === "accepted") toast("NEXORA AI installed");
            setInstallEvt(null);
            localStorage.setItem("nexora-install-dismissed", "1");
          }}>Install</button>
          <button className="icon-btn" aria-label="Dismiss install prompt" onClick={() => { setInstallEvt(null); localStorage.setItem("nexora-install-dismissed", "1"); }}><X size={15} /></button>
        </div>
      )}
    </div>
  );
}

function Onboarding({ close, go }: { close: () => void; go: (v: View) => void }) {
  const [step, setStep] = useState(0);
  const steps = [
    { icon: Sparkles, title: "Welcome to NEXORA AI", text: "One workspace for AI chat, a real Browser Agent, Deep Research with citations, coding, documents and creative work. Guest mode works instantly — create an account to keep everything across devices." },
    { icon: MessageSquare, title: "Chat like a pro", text: "Type / for commands, @ to mention projects and memories. Toggle Web for cited live answers, Deep Think for stronger reasoning, and Temp for incognito chats that are never saved." },
    { icon: Globe, title: "Agents do real work", text: "Browser Agent drives real Chromium with approval gates. Deep Research reads real sources. Coding Agent edits sandbox files with diff review. Nothing is faked — honest states everywhere." },
    { icon: Brain, title: "You control memory & data", text: "Say \u201cremember that\u2026\u201d and review it in Memory. Export all your data as JSON anytime, pin/archive/folder your chats, and share read-only links you can revoke." },
  ];
  const cur = steps[step];
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Welcome tour">
      <div className="modal onboarding" onClick={(e) => e.stopPropagation()}>
        <div className="onboarding-emblem"><Emblem size={54} animated /></div>
        <div className="eyebrow" style={{ textAlign: "center" }}>Step {step + 1} of {steps.length}</div>
        <h2 style={{ fontSize: 22, fontWeight: 850, textAlign: "center" }}>{cur.title}</h2>
        <p style={{ color: "var(--text-secondary)", lineHeight: 1.7, fontSize: 14.5, textAlign: "center", margin: "12px 0 20px" }}>{cur.text}</p>
        <div className="onboarding-dots">{steps.map((_, i) => <span key={i} className={i === step ? "on" : ""} />)}</div>
        <div style={{ display: "flex", gap: 9, marginTop: 20 }}>
          <button className="btn btn-ghost" onClick={close}>Skip tour</button>
          <span style={{ flex: 1 }} />
          {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
          {step < steps.length - 1
            ? <button className="btn btn-primary" onClick={() => setStep(step + 1)}>Next</button>
            : <button className="btn btn-primary" onClick={() => go("chat")}>Start chatting</button>}
        </div>
      </div>
    </div>
  );
}

export default function App({ initialRoute = "home" }: { initialRoute?: Route }) {
  return <ToastProvider><Shell initialRoute={initialRoute} /></ToastProvider>;
}
