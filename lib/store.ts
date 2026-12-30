import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * NEXORA persistence layer (Round 4).
 *
 * One interface, two backends:
 *  - MongoDB Atlas when MONGODB_URI is set: durable, shared across serverless
 *    instances. Collections: users, sessions, conversations (messages embedded
 *    per conversation, as before), tasks, projects, library, memories,
 *    research, documents, activity, settings, verifications, emailLogs.
 *  - Atomic JSON file otherwise: durable on local/desktop (.data/), ephemeral
 *    per-instance on Vercel (/tmp) — reported honestly via dbMode()/health.
 *
 * The in-memory DB is the working set; every mutate() writes through to the
 * active backend. On Atlas, writes are per-collection upserts + deletes of
 * removed ids (last-writer-wins per collection snapshot — right-sized for
 * this app's scale; a per-document repository can replace this module later
 * without touching callers).
 */

export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

export interface User { id: string; name: string; email: string; passHash: string; salt: string; guest?: boolean; emailVerified?: boolean; emailVerifiedAt?: string; createdAt: string; bio?: string; avatar?: string; failedLogins?: number; lockedUntil?: string; lastLoginAt?: string; }
export interface Session { id: string; userId: string; tokenHash: string; createdAt: string; expiresAt: string; label: string; userAgent?: string; ip?: string; lastSeenAt?: string; }
export interface Message { id: string; role: "user" | "assistant" | "system"; content: string; createdAt: string; meta?: Record<string, unknown>; feedback?: "up" | "down"; }
export interface Conversation { id: string; userId: string; title: string; messages: Message[]; model: string; agent: string; language?: string; createdAt: string; updatedAt: string; pinned?: boolean; archived?: boolean; folder?: string; tags?: string[]; shareTokenHash?: string; shareCreatedAt?: string; }
export interface TaskStep { id: string; title: string; status: "pending" | "running" | "done" | "failed" | "awaiting-approval"; detail?: string; at: string; }
export interface AgentTask { id: string; userId: string; kind: string; title: string; status: string; steps: TaskStep[]; result?: string; createdAt: string; updatedAt: string; dueAt?: string; reminderAt?: string; priority?: string; notes?: string; }
export interface Project { id: string; userId: string; name: string; description: string; status: string; color: string; createdAt: string; updatedAt: string; }
export interface LibraryItem { id: string; userId: string; kind: string; title: string; content: string; createdAt: string; folder?: string; updatedAt?: string; mime?: string; }
export interface Memory { id: string; userId: string; text: string; kind: string; createdAt: string; updatedAt: string; }
export interface ResearchReport { id: string; userId: string; query: string; depth: string; sources: { title: string; url: string; snippet: string; accessible: boolean; excerpt?: string }[]; findings: string[]; comparison: string; limitations: string; conclusion: string; synthesis: string; createdAt: string; }
export interface DocRecord { id: string; userId: string; name: string; mime: string; size: number; kind: string; text: string; summary: string; table?: string[][]; meta: Record<string, unknown>; createdAt: string; }
export interface Activity { id: string; userId: string; text: string; kind: string; at: string; }
export interface Settings { userId: string; density: string; motion: string; accent: string; defaultModel: string; customModel: string; temperature: number; searchEngine: string; browserHeadless: boolean; memoryEnabled: boolean; displayName: string; language: string; theme: string; fontSize: string; responseLength: string; historyEnabled: boolean; notifyTaskReminders: boolean; notifyProduct: boolean; onboardingDone: boolean; apiKeyEnc?: string; geminiKeyEnc?: string; }
export interface PromptTemplate { id: string; userId: string; title: string; prompt: string; category: string; createdAt: string; updatedAt: string; }
export interface Bookmark { id: string; userId: string; title: string; url: string; snippet: string; source: string; createdAt: string; }
export interface LoginEvent { id: string; userId: string; email: string; kind: string; detail: string; ip?: string; userAgent?: string; at: string; }
/** Email verification challenge. Only hashes are stored — never the code. */
export interface Verification { id: string; userId: string; email: string; purpose?: "verify" | "password-reset" | "login-otp" | "magic-link" | "email-change"; codeHash: string; tokenHash: string; expiresAt: string; attempts: number; lastSentAt: string; createdAt: string; consumedAt?: string; }
/** Email send log. NEVER contains the verification code or link token. */
export interface EmailLog { id: string; userId: string; to: string; kind: string; status: "sent" | "not-configured" | "failed"; detail: string; at: string; }

export interface DB {
  users: User[]; sessions: Session[]; conversations: Conversation[]; tasks: AgentTask[];
  projects: Project[]; library: LibraryItem[]; memories: Memory[]; research: ResearchReport[];
  documents: DocRecord[]; activity: Activity[]; settings: Settings[];
  verifications: Verification[]; emailLogs: EmailLog[];
  prompts: PromptTemplate[]; bookmarks: Bookmark[]; loginEvents: LoginEvent[];
}

const COLLECTIONS = ["users", "sessions", "conversations", "tasks", "projects", "library", "memories", "research", "documents", "activity", "settings", "verifications", "emailLogs", "prompts", "bookmarks", "loginEvents"] as const;
type CollectionName = (typeof COLLECTIONS)[number];
const keyOf = (name: CollectionName, doc: Record<string, unknown>) => String(name === "settings" ? doc.userId : doc.id);

const empty = (): DB => ({ users: [], sessions: [], conversations: [], tasks: [], projects: [], library: [], memories: [], research: [], documents: [], activity: [], settings: [], verifications: [], emailLogs: [], prompts: [], bookmarks: [], loginEvents: [] });

export function dataDir(): string {
  if (process.env.NEXORA_DATA_DIR) return process.env.NEXORA_DATA_DIR;
  if (process.env.VERCEL) return "/tmp/nexora-data";
  return path.join(process.cwd(), ".data");
}

export type DbMode = "atlas" | "local" | "local-ephemeral";
let mongoState: "off" | "connecting" | "ready" | "failed" = process.env.MONGODB_URI ? "connecting" : "off";
let mongoRetryAt = 0;

export function dbMode(): DbMode {
  if (mongoState === "ready") return "atlas";
  return process.env.VERCEL ? "local-ephemeral" : "local";
}
/** True when MONGODB_URI is present (even if a connect attempt failed). */
export const mongoConfigured = () => !!process.env.MONGODB_URI;

let cache: DB | null = null;
let writeChain: Promise<void> = Promise.resolve();
let hydratePromise: Promise<void> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let mongoDb: any = null;

function dbFile() { return path.join(dataDir(), "db.json"); }

export function loadDB(): DB {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(dbFile(), "utf8");
    cache = { ...empty(), ...JSON.parse(raw) };
    for (const k of COLLECTIONS) if (!Array.isArray((cache as any)[k])) (cache as any)[k] = [];
  } catch { cache = empty(); }
  return cache!;
}

/**
 * Load the working set from Atlas on first use. Awaited at the top of every
 * API request; a no-op once hydrated (or when no MONGODB_URI is configured).
 * If Atlas is unreachable we keep serving from the local store and health
 * reports the honest local mode — never a fake "atlas".
 */
export function ensureHydrated(): Promise<void> {
  if (!process.env.MONGODB_URI || mongoState === "ready") return Promise.resolve();
  if (mongoState === "failed" && Date.now() < mongoRetryAt) return Promise.resolve();
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const { MongoClient } = await import("mongodb");
      const client = new MongoClient(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
      await client.connect();
      mongoDb = client.db(process.env.MONGODB_DB || "nexora");
      const fresh = empty();
      for (const name of COLLECTIONS) {
        const docs = await mongoDb.collection(name).find({}).toArray();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (fresh as any)[name] = docs.map(({ _id, ...rest }: any) => rest);
      }
      // Merge: anything created locally before hydration finished (rare race
      // on a cold instance) is kept if Atlas does not have it yet.
      const local = loadDB();
      for (const name of COLLECTIONS) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const remote = (fresh as any)[name] as Record<string, unknown>[];
        const remoteKeys = new Set(remote.map((d) => keyOf(name, d)));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for (const doc of (local as any)[name] as Record<string, unknown>[])
          if (!remoteKeys.has(keyOf(name, doc))) remote.push(doc);
      }
      cache = fresh;
      mongoState = "ready";
      await persistMongo();
    } catch (e) {
      mongoState = "failed";
      mongoRetryAt = Date.now() + 60_000;
      console.error("[nexora] Atlas connect failed, using local store:", (e as Error).message);
    } finally {
      hydratePromise = null;
    }
  })();
  return hydratePromise;
}

async function persistMongo(): Promise<void> {
  if (!mongoDb || mongoState !== "ready") return;
  const db = loadDB();
  for (const name of COLLECTIONS) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const docs = (db as any)[name] as Record<string, unknown>[];
    const col = mongoDb.collection(name);
    const keyField = name === "settings" ? "userId" : "id";
    if (docs.length) {
      await col.bulkWrite(
        docs.map((d) => ({
          replaceOne: { filter: { [keyField]: d[keyField] }, replacement: JSON.parse(JSON.stringify(d)), upsert: true },
        })),
        { ordered: false },
      );
    }
    await col.deleteMany({ [keyField]: { $nin: docs.map((d) => d[keyField]) } });
  }
}

export function saveDB(): Promise<void> {
  const snapshot = JSON.stringify(loadDB());
  writeChain = writeChain.then(async () => {
    if (mongoState === "ready") { await persistMongo(); return; }
    const dir = dataDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `db.${process.pid}.tmp`);
    await fs.promises.writeFile(tmp, snapshot, "utf8");
    await fs.promises.rename(tmp, dbFile());
  }).catch((e) => { console.error("[nexora] persist failed:", (e as Error).message); });
  return writeChain;
}

export async function mutate<T>(fn: (db: DB) => T): Promise<T> {
  const db = loadDB();
  const out = fn(db);
  await saveDB();
  return out;
}

export function logActivity(userId: string, kind: string, text: string) {
  const db = loadDB();
  db.activity.unshift({ id: uid(), userId, kind, text, at: now() });
  db.activity = db.activity.slice(0, 400);
}

export function defaultSettings(userId: string, displayName = ""): Settings {
  return { userId, density: "comfortable", motion: "full", accent: "emerald", defaultModel: "openrouter/free", customModel: "", temperature: 0.7, searchEngine: "bing", browserHeadless: true, memoryEnabled: true, displayName, language: "", theme: "dark", fontSize: "medium", responseLength: "balanced", historyEnabled: true, notifyTaskReminders: true, notifyProduct: false, onboardingDone: false };
}

export function getSettings(userId: string): Settings {
  const db = loadDB();
  let s = db.settings.find((x) => x.userId === userId);
  if (!s) { s = defaultSettings(userId); db.settings.push(s); void saveDB(); }
  else { const merged = { ...defaultSettings(userId), ...s }; Object.assign(s, merged); }
  return s;
}
