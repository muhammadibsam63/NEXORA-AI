"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Home as HomeIcon, Plus, Search, MessageSquare, Globe, Telescope, Code2, Palette as PaletteIcon, FileSearch,
  FolderKanban, Library as LibraryIcon, ListTodo, Plug, Activity as ActivityIcon, Settings as SettingsIcon,
  PanelLeft, Bell, ChevronDown, LogOut, Brain, Trash2, Sparkles, ShieldCheck, Zap, X,
} from "lucide-react";
import { api, fmtDate, type UserInfo, type View } from "@/lib/client";
import { Emblem, ToastProvider, useToast, Spinner } from "./ui";
import { Home, Chat } from "./chat";
import { BrowserAgent } from "./browser";
import { Research, Documents, Coding, Creative } from "./studios";
import { Projects, Library, Tasks, Activity, MemoryView, Integrations, Settings } from "./workspace";
import type { Attachment } from "./composer";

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

function AuthScreen({ onAuth, aiConfigured }: { onAuth: (u: UserInfo) => void; aiConfigured: boolean }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");
  const toast = useToast();
  const submit = async () => {
    setBusy(mode);
    try {
      const r = await api<{ user: UserInfo }>(`auth/${mode}`, { body: { name, email, password } });
      toast(mode === "register" ? `Welcome to NEXORA, ${r.user.name.split(" ")[0]}` : `Welcome back, ${r.user.name.split(" ")[0]}`);
      onAuth(r.user);
    } catch (e) { toast((e as Error).message, "error"); }
    setBusy("");
  };
  const guest = async () => {
    setBusy("guest");
    try { const r = await api<{ user: UserInfo }>("auth/guest", { body: {} }); toast("Guest workspace ready"); onAuth(r.user); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy("");
  };
  return (
    <div className="auth-wrap">
      <section className="auth-hero">
        <div className="ambient" aria-hidden />
        <div style={{ position: "relative" }}>
          <Emblem size={76} animated />
          <h1 style={{ fontSize: 44, fontWeight: 850, letterSpacing: "-.02em", marginTop: 26, lineHeight: 1.1 }}>
            NEXORA <span style={{ background: "var(--gradient)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>AI</span>
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: 17, marginTop: 12, lineHeight: 1.6, maxWidth: 480 }}>
            Intelligence Beyond Boundaries. One platform — conversation, browser automation, research, coding, documents and creative work. Real task execution.
          </p>
          {[
            { icon: Globe, t: "Autonomous Browser Agent", d: "Real Chromium with plans, screenshots and approval gates." },
            { icon: Telescope, t: "Deep Research", d: "Live sources, cited findings, honest limitations." },
            { icon: ShieldCheck, t: "Secure by design", d: "Keys stay server-side. Consequential actions need your approval." },
            { icon: Zap, t: aiConfigured ? "Full AI mode active" : "Works before any API key", d: aiConfigured ? "OpenRouter models power chat and studios." : "Tools run for real in Basic mode; AI chat unlocks with one key." },
          ].map((f) => (
            <div key={f.t} className="auth-feat">
              <span className="ic"><f.icon size={19} /></span>
              <div><b style={{ fontSize: 15 }}>{f.t}</b><p style={{ color: "var(--text-secondary)", fontSize: 13.5, marginTop: 3, lineHeight: 1.55 }}>{f.d}</p></div>
            </div>
          ))}
        </div>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 26 }}>
            <Emblem size={42} />
            <div><div className="brand-name">NEXORA <span>AI</span></div><div className="brand-tag">BEYOND BOUNDARIES</div></div>
          </div>
          <h2 style={{ fontSize: 25, fontWeight: 800 }}>{mode === "register" ? "Create your workspace" : "Welcome back"}</h2>
          <p style={{ color: "var(--text-secondary)", fontSize: 14, margin: "8px 0 24px" }}>
            {mode === "register" ? "Your conversations, memory, projects and agent tasks — private to you." : "Sign in to your intelligent workspace."}
          </p>
          <div className="seg" style={{ marginBottom: 20, width: "100%" }} role="tablist" aria-label="Auth mode">
            <button className={mode === "register" ? "on" : ""} style={{ flex: 1 }} onClick={() => setMode("register")}>Create account</button>
            <button className={mode === "login" ? "on" : ""} style={{ flex: 1 }} onClick={() => setMode("login")}>Sign in</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {mode === "register" && (
              <div><label className="field" htmlFor="an">Your name</label>
              <input id="an" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Muhammad" autoComplete="name" /></div>
            )}
            <div><label className="field" htmlFor="ae">Email</label>
            <input id="ae" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div>
            <div><label className="field" htmlFor="ap">Password</label>
            <input id="ap" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 6 characters" autoComplete={mode === "register" ? "new-password" : "current-password"}
              onKeyDown={(e) => { if (e.key === "Enter") submit(); }} /></div>
            <button className="btn btn-primary" style={{ justifyContent: "center", padding: 13 }} onClick={submit} disabled={!!busy}>
              {busy === mode ? <Spinner /> : null} {mode === "register" ? "Create workspace" : "Sign in"}
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 12, color: "var(--text-muted)", fontSize: 12 }}>
              <span style={{ flex: 1, borderTop: "1px solid var(--border)" }} />OR<span style={{ flex: 1, borderTop: "1px solid var(--border)" }} />
            </div>
            <button className="btn btn-ghost" style={{ justifyContent: "center", padding: 13 }} onClick={guest} disabled={!!busy}>
              {busy === "guest" ? <Spinner /> : <Sparkles size={16} color="var(--emerald)" />} Explore as guest — instant workspace
            </button>
            <p style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", lineHeight: 1.6 }}>
              Passwords are scrypt-hashed. Guest workspaces are private to this browser session.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function Palette({ close, go, openConv }: { close: () => void; go: (v: View) => void; openConv: (id: string) => void }) {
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
  const all = [
    ...filteredNav.map((n) => ({ kind: "nav", id: n.label, title: n.label, hint: "Go to", icon: n.icon, view: n.view })),
    ...results.map((r) => ({ ...r, icon: MessageSquare, view: (r.kind === "conversation" ? "chat" : r.kind === "project" ? "projects" : r.kind === "document" ? "documents" : r.kind === "task" ? "tasks" : "library") as View })),
  ];
  const pick = (item: (typeof all)[number]) => {
    close();
    if (item.kind === "conversation") openConv(item.id);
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

function Shell() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [view, setView] = useState<View>("home");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [model, setModel] = useState("openrouter/free");
  const [agent, setAgent] = useState("auto");
  const [convId, setConvId] = useState<string | null>(null);
  const [chatKey, setChatKey] = useState(0);
  const [seed, setSeed] = useState<{ text: string; attachments: Attachment[] } | null>(null);
  const [recent, setRecent] = useState<{ id: string; title: string; updatedAt: string }[]>([]);
  const [notif, setNotif] = useState<{ id: string; text: string; at: string }[] | null>(null);
  const [userMenu, setUserMenu] = useState(false);
  const [browserStatus, setBrowserStatus] = useState("idle");
  const toast = useToast();

  const refreshRecent = useCallback(async () => {
    try { const r = await api<{ conversations: typeof recent }>("conversations"); setRecent(r.conversations.slice(0, 8)); } catch { /* guest fresh */ }
  }, []);

  useEffect(() => {
    api<{ user: UserInfo | null; aiConfigured: boolean }>("auth/me")
      .then((r) => { setUser(r.user); setAiConfigured(r.aiConfigured); if (r.user) refreshRecent(); })
      .catch(() => {})
      .finally(() => setLoading(false));
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const saved = localStorage.getItem("nexora-sidebar");
    if (saved === "collapsed") setCollapsed(true);
  }, [refreshRecent]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (!user) return;
    api<{ state: { status: string } }>("browser/state").then((r) => setBrowserStatus(r.state.status)).catch(() => {});
    api<{ settings: { density: string; motion: string; defaultModel: string } }>("settings")
      .then((r) => { document.body.dataset.density = r.settings.density; document.body.dataset.motion = r.settings.motion; if (r.settings.defaultModel) setModel(r.settings.defaultModel); })
      .catch(() => {});
  }, [user, view]);

  const go = (v: View) => { setView(v); setMobileOpen(false); };
  const newChat = () => { setConvId(null); setSeed(null); setChatKey((k) => k + 1); go("chat"); };
  const openConv = (id: string) => { setConvId(id); setSeed(null); setChatKey((k) => k + 1); go("chat"); };
  const askFromHome = (text: string, attachments: Attachment[]) => {
    setConvId(null); setSeed({ text, attachments }); setChatKey((k) => k + 1); go("chat");
  };
  const logout = async () => {
    await api("auth/logout", { body: {} }).catch(() => {});
    setUser(null); setRecent([]); setView("home"); toast("Signed out");
  };

  if (loading) return (
    <div style={{ height: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 18 }}>
      <Emblem size={72} animated /><Spinner size={22} />
      <p style={{ color: "var(--text-muted)", fontSize: 13, letterSpacing: ".14em" }}>NEXORA AI</p>
    </div>
  );
  if (!user) return <AuthScreen aiConfigured={aiConfigured} onAuth={(u) => { setUser(u); refreshRecent(); }} />;

  return (
    <div className="shell">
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
                </button>
              ))}
            </div>
          ))}
          {recent.length > 0 && (
            <div className="recent-list">
              <div className="nav-group-title">RECENT CHATS</div>
              {recent.map((c) => (
                <div key={c.id} className="recent-item" role="button" tabIndex={0} onClick={() => openConv(c.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") openConv(c.id); }}>
                  <MessageSquare size={14} style={{ flexShrink: 0 }} />
                  <span className="t">{c.title}</span>
                  <button className="del icon-btn" style={{ width: 24, height: 24 }} aria-label={`Delete chat ${c.title}`}
                    onClick={async (e) => { e.stopPropagation(); await api(`conversations/${c.id}`, { method: "DELETE" }); refreshRecent(); toast("Chat deleted"); }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </nav>
        <div className="sidebar-foot" style={{ position: "relative" }}>
          <button className="user-chip" onClick={() => setUserMenu(!userMenu)} aria-haspopup="menu" aria-expanded={userMenu}>
            <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
            <span className="user-meta"><span className="n">{user.name}</span><span className="e" style={{ display: "block" }}>{user.guest ? "Guest workspace" : user.email}</span></span>
            <ChevronDown size={15} color="var(--text-muted)" />
          </button>
          {userMenu && (
            <div className="dropdown" style={{ bottom: "calc(100% + 4px)", left: 12, right: 12 }} role="menu">
              <button onClick={() => { setUserMenu(false); go("settings"); }}><SettingsIcon size={15} /> Settings</button>
              <button onClick={() => { setUserMenu(false); go("memory"); }}><Brain size={15} /> Memory</button>
              <button onClick={() => { setUserMenu(false); go("integrations"); }}><Plug size={15} /> Integrations</button>
              <button onClick={logout}><LogOut size={15} /> Sign out</button>
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Menu" onClick={() => setMobileOpen(true)}><PanelLeft size={18} /></button>
          <span className="crumb">Workspace / <b>{VIEW_LABEL[view]}</b></span>
          <div className="topbar-right">
            <span className="status-pill hide-m" title="AI provider status">
              <span className={`dot ${aiConfigured ? "on" : "warn"}`} /> {aiConfigured ? "AI connected" : "Basic mode"}
            </span>
            <button className="status-pill hide-m" onClick={() => go("browser")} title="Browser agent status">
              <Globe size={13} /> Browser: {browserStatus}
            </button>
            <button className="btn btn-ghost btn-sm hide-m" onClick={newChat}><Plus size={14} /> New Chat</button>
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
            <span className="avatar" style={{ width: 32, height: 32 }} title={user.name}>{user.name.slice(0, 1).toUpperCase()}</span>
          </div>
        </header>

        <main className="view" key={view}>
          {view === "home" && <div className="view-inner" style={{ maxWidth: 1180, paddingTop: 8 }}>
            <Home userName={user.name} aiConfigured={aiConfigured} go={go} model={model} setModel={setModel} agent={agent} setAgent={setAgent} onAsk={askFromHome} />
          </div>}
          {view === "chat" && <Chat key={chatKey} convId={convId} seed={seed} clearSeed={() => setSeed(null)}
            model={model} setModel={setModel} agent={agent} setAgent={setAgent}
            aiConfigured={aiConfigured} userName={user.name} go={go}
            onConversation={(id) => setConvId(id)} refreshRecent={refreshRecent} />}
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
      {palette && <Palette close={() => setPalette(false)} go={go} openConv={openConv} />}
    </div>
  );
}

export default function App() {
  return <ToastProvider><Shell /></ToastProvider>;
}
