import crypto from "node:crypto";
import { loadDB, mutate, uid, now, logActivity, type User } from "./store";

export const COOKIE = "nexora_session";
const SESSION_DAYS = 30;

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}
export function verifyPassword(password: string, salt: string, expected: string) {
  const { hash } = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}
const tokenHash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export async function createSession(userId: string, label = "Web session", days = SESSION_DAYS) {
  const token = crypto.randomBytes(32).toString("base64url");
  await mutate((db) => {
    db.sessions = db.sessions.filter((s) => new Date(s.expiresAt) > new Date());
    db.sessions.push({ id: uid(), userId, tokenHash: tokenHash(token), createdAt: now(), expiresAt: new Date(Date.now() + days * 864e5).toISOString(), label });
  });
  return token;
}

export function sessionCookie(token: string, remember = true) {
  const secure = process.env.VERCEL || process.env.NODE_ENV === "production" ? "; Secure" : "";
  // remember=false → browser-session cookie (cleared when the browser closes),
  // backed by a 1-day server session. remember=true → 30 days.
  const maxAge = remember ? `; Max-Age=${SESSION_DAYS * 86400}` : "";
  return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax${maxAge}${secure}`;
}
export const clearCookie = `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;

export function userFromRequest(req: Request): User | null {
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  const db = loadDB();
  const s = db.sessions.find((x) => x.tokenHash === tokenHash(decodeURIComponent(m[1])));
  if (!s || new Date(s.expiresAt) < new Date()) return null;
  return db.users.find((u) => u.id === s.userId) || null;
}

export async function register(name: string, email: string, password: string) {
  email = email.trim().toLowerCase();
  if (!name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid name and email address.");
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");
  const db = loadDB();
  if (db.users.some((u) => u.email === email && !u.guest)) throw new Error("An account with this email already exists. Sign in instead.");
  const { hash, salt } = hashPassword(password);
  const user: User = { id: uid(), name: name.trim(), email, passHash: hash, salt, emailVerified: false, createdAt: now() };
  await mutate((d) => { d.users.push(user); logActivity(user.id, "auth", "Account created"); });
  return user;
}

export async function login(email: string, password: string) {
  const db = loadDB();
  const user = db.users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  if (!user || !verifyPassword(password, user.salt, user.passHash)) throw new Error("Email or password is incorrect.");
  await mutate(() => logActivity(user.id, "auth", "Signed in"));
  return user;
}

export async function guestUser() {
  const user: User = { id: uid(), name: "Guest Explorer", email: `guest-${uid().slice(0, 8)}@nexora.local`, passHash: "", salt: "", guest: true, createdAt: now() };
  await mutate((d) => { d.users.push(user); logActivity(user.id, "auth", "Guest workspace started"); });
  return user;
}

export const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email, guest: !!u.guest, emailVerified: !!u.emailVerified, createdAt: u.createdAt });

// Simple per-IP rate limiter (in-memory; resets per instance — documented).
const buckets = new Map<string, { n: number; reset: number }>();
export function rateLimit(req: Request, key: string, max: number, windowMs = 60000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "local";
  const k = `${key}:${ip}`;
  const b = buckets.get(k);
  if (!b || Date.now() > b.reset) { buckets.set(k, { n: 1, reset: Date.now() + windowMs }); return true; }
  b.n++;
  return b.n <= max;
}
