import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * NEXORA persistence layer.
 * Local / desktop: durable atomic JSON store in .data/ (gitignored).
 * Vercel serverless: /tmp store — ephemeral per instance, documented honestly
 * in the UI and README. Swap this module for Postgres/Prisma in production
 * multi-instance deployments; every other module talks to this interface only.
 */

export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

export interface User { id: string; name: string; email: string; passHash: string; salt: string; guest?: boolean; createdAt: string; }
export interface Session { id: string; userId: string; tokenHash: string; createdAt: string; expiresAt: string; label: string; }
export interface Message { id: string; role: "user" | "assistant" | "system"; content: string; createdAt: string; meta?: Record<string, unknown>; feedback?: "up" | "down"; }
export interface Conversation { id: string; userId: string; title: string; messages: Message[]; model: string; agent: string; language?: string; createdAt: string; updatedAt: string; }
export interface TaskStep { id: string; title: string; status: "pending" | "running" | "done" | "failed" | "awaiting-approval"; detail?: string; at: string; }
export interface AgentTask { id: string; userId: string; kind: string; title: string; status: string; steps: TaskStep[]; result?: string; createdAt: string; updatedAt: string; }
export interface Project { id: string; userId: string; name: string; description: string; status: string; color: string; createdAt: string; updatedAt: string; }
export interface LibraryItem { id: string; userId: string; kind: string; title: string; content: string; createdAt: string; }
export interface Memory { id: string; userId: string; text: string; kind: string; createdAt: string; updatedAt: string; }
export interface ResearchReport { id: string; userId: string; query: string; depth: string; sources: { title: string; url: string; snippet: string; accessible: boolean; excerpt?: string }[]; findings: string[]; comparison: string; limitations: string; conclusion: string; synthesis: string; createdAt: string; }
export interface DocRecord { id: string; userId: string; name: string; mime: string; size: number; kind: string; text: string; summary: string; table?: string[][]; meta: Record<string, unknown>; createdAt: string; }
export interface Activity { id: string; userId: string; text: string; kind: string; at: string; }
export interface Settings { userId: string; density: string; motion: string; accent: string; defaultModel: string; customModel: string; temperature: number; searchEngine: string; browserHeadless: boolean; memoryEnabled: boolean; displayName: string; language: string; }

export interface DB {
  users: User[]; sessions: Session[]; conversations: Conversation[]; tasks: AgentTask[];
  projects: Project[]; library: LibraryItem[]; memories: Memory[]; research: ResearchReport[];
  documents: DocRecord[]; activity: Activity[]; settings: Settings[];
}

const empty = (): DB => ({ users: [], sessions: [], conversations: [], tasks: [], projects: [], library: [], memories: [], research: [], documents: [], activity: [], settings: [] });

export function dataDir(): string {
  if (process.env.NEXORA_DATA_DIR) return process.env.NEXORA_DATA_DIR;
  if (process.env.VERCEL) return "/tmp/nexora-data";
  return path.join(process.cwd(), ".data");
}

let cache: DB | null = null;
let writeChain: Promise<void> = Promise.resolve();

function dbFile() { return path.join(dataDir(), "db.json"); }

export function loadDB(): DB {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(dbFile(), "utf8");
    cache = { ...empty(), ...JSON.parse(raw) };
  } catch { cache = empty(); }
  return cache!;
}

export function saveDB(): Promise<void> {
  const snapshot = JSON.stringify(loadDB());
  writeChain = writeChain.then(async () => {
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
  return { userId, density: "comfortable", motion: "full", accent: "emerald", defaultModel: "openrouter/free", customModel: "", temperature: 0.7, searchEngine: "bing", browserHeadless: true, memoryEnabled: true, displayName, language: "" };
}

export function getSettings(userId: string): Settings {
  const db = loadDB();
  let s = db.settings.find((x) => x.userId === userId);
  if (!s) { s = defaultSettings(userId); db.settings.push(s); void saveDB(); }
  return s;
}
