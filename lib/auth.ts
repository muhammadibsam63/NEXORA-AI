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

/** Token hash of the session presented by this request (null if none). */
export function currentSessionTokenHash(req: Request): string | null {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`${COOKIE}=([^;]+)`));
  return m ? tokenHash(decodeURIComponent(m[1])) : null;
}

/**
 * Set a new password (scrypt, fresh salt) and invalidate sessions.
 * keepTokenHash: session to preserve (change-password keeps the current
 * device signed in); omit to invalidate every session (password reset).
 */
export async function setPassword(userId: string, newPassword: string, keepTokenHash?: string | null) {
  if (newPassword.length < 6) throw new Error("Password must be at least 6 characters.");
  const { hash, salt } = hashPassword(newPassword);
  await mutate((d) => {
    const u = d.users.find((x) => x.id === userId);
    if (!u) throw new Error("Account not found.");
    u.passHash = hash; u.salt = salt;
    d.sessions = d.sessions.filter((s) => s.userId !== userId || (keepTokenHash != null && s.tokenHash === keepTokenHash));
    logActivity(userId, "auth", keepTokenHash ? "Password changed" : "Password reset");
  });
}

export async function changePassword(user: User, currentPassword: string, newPassword: string, keepTokenHash: string | null) {
  if (user.guest) throw new Error("Guest workspaces have no password. Create an account first.");
  if (!verifyPassword(currentPassword, user.salt, user.passHash)) throw new Error("Current password is incorrect.");
  if (newPassword === currentPassword) throw new Error("New password must be different from the current password.");
  await setPassword(user.id, newPassword, keepTokenHash);
}

// Simple per-IP rate limiter (in-memory; resets per instance — documented).
const buckets = new Map<string, { n: number; reset: number }>();
/** Generic bucket limiter (per-email password-reset caps, etc.). */
export function rateLimitKey(k: string, max: number, windowMs = 60000) {
  const b = buckets.get(k);
  if (!b || Date.now() > b.reset) { buckets.set(k, { n: 1, reset: Date.now() + windowMs }); return true; }
  b.n++;
  return b.n <= max;
}
export function rateLimit(req: Request, key: string, max: number, windowMs = 60000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "local";
  return rateLimitKey(`${key}:${ip}`, max, windowMs);
}
