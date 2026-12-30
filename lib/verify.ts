import crypto from "node:crypto";
import { loadDB, mutate, uid, now, logActivity, type User } from "./store";
import { sendVerificationEmail, sendPasswordResetEmail, sendLoginOtpEmail, sendMagicLinkEmail, sendEmailChangeEmail, emailConfigured } from "./email";
import { setPassword } from "./auth";

/**
 * Email verification challenges (Round 4).
 * 6-digit code + one-click link token; only SHA-256 hashes are stored.
 * 10-minute expiry, 5 attempts max, 60-second resend cooldown.
 * Codes are never logged, never returned by the API, never in email subjects.
 */

export { CODE_TTL_MS, RESEND_COOLDOWN_MS, MAX_ATTEMPTS } from "./verify-core";
import { CODE_TTL_MS, makeChallenge, cooldownSeconds, checkCode as checkCodeCore, checkToken as checkTokenCore, sha256 } from "./verify-core";

export interface IssueResult {
  sent: boolean;
  emailConfigured: boolean;
  cooldownSeconds?: number;
  expiresInSeconds: number;
}

export type Purpose = "verify" | "password-reset" | "login-otp" | "magic-link" | "email-change";
const PURPOSES: Purpose[] = ["verify", "password-reset", "login-otp", "magic-link", "email-change"];
const purposeOf = (v: { purpose?: string }): Purpose => (PURPOSES.includes(v.purpose as Purpose) ? (v.purpose as Purpose) : "verify");
function latestChallenge(userId: string, purpose: Purpose) {
  return loadDB().verifications
    .filter((v) => v.userId === userId && !v.consumedAt && purposeOf(v) === purpose)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

export async function issueVerification(user: User, origin: string, opts: { force?: boolean } = {}): Promise<IssueResult> {
  const existing = latestChallenge(user.id, "verify");
  if (existing && !opts.force) {
    const cd = cooldownSeconds(existing, Date.now());
    if (cd > 0)
      return { sent: false, emailConfigured: emailConfigured(), cooldownSeconds: cd, expiresInSeconds: Math.max(0, Math.floor((new Date(existing.expiresAt).getTime() - Date.now()) / 1000)) };
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const token = crypto.randomBytes(32).toString("base64url");
  await mutate((d) => {
    // Invalidate any previous unconsumed challenge of the same purpose.
    for (const v of d.verifications) if (v.userId === user.id && !v.consumedAt && purposeOf(v) === "verify") v.consumedAt = now();
    d.verifications.unshift(makeChallenge({ id: uid(), userId: user.id, email: user.email, code, token, nowMs: Date.now(), purpose: "verify" }));
    d.verifications = d.verifications.slice(0, 500);
  });
  const link = `${origin}/verify?token=${token}`;
  const r = await sendVerificationEmail({ userId: user.id, to: user.email, name: user.name, code, link });
  await mutate(() => logActivity(user.id, "auth", r.sent ? "Verification email sent" : "Verification email pending (email sending not configured)"));
  return { sent: r.sent, emailConfigured: emailConfigured(), expiresInSeconds: CODE_TTL_MS / 1000 };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; error: string; attemptsLeft?: number; expired?: boolean };

async function markVerified(user: User, challengeId: string): Promise<void> {
  await mutate((d) => {
    const u = d.users.find((x) => x.id === user.id);
    if (u) { u.emailVerified = true; u.emailVerifiedAt = now(); }
    const v = d.verifications.find((x) => x.id === challengeId);
    if (v) v.consumedAt = now();
    logActivity(user.id, "auth", "Email verified");
  });
}

export async function verifyCode(user: User, code: string): Promise<VerifyResult> {
  if (user.emailVerified) return { ok: true };
  const v = latestChallenge(user.id, "verify");
  const before = v?.attempts ?? 0;
  const r = checkCodeCore(v, user.id, code, Date.now());
  if (!r.ok) {
    if (v && v.attempts !== before) await mutate(() => {}); // persist attempt count
    return r;
  }
  await markVerified(user, v.id);
  return { ok: true };
}

/** One-click link: token identifies the challenge (and its user). */
export async function verifyToken(token: string): Promise<{ ok: boolean; error?: string; user?: User }> {
  const db = loadDB();
  const v = db.verifications.find((x) => x.tokenHash === sha256(token) && !x.consumedAt && purposeOf(x) === "verify");
  const r = checkTokenCore(v, token, Date.now());
  if (!r.ok || !v) return { ok: false, error: r.ok ? "Invalid verification link." : r.error };
  const user = db.users.find((u) => u.id === v.userId);
  if (!user) return { ok: false, error: "Account not found." };
  await markVerified(user, v.id);
  return { ok: true, user };
}

export function verificationStatus(user: User) {
  const v = latestChallenge(user.id, "verify");
  const cooldown = cooldownSeconds(v, Date.now());
  return {
    verified: !!user.emailVerified,
    emailConfigured: emailConfigured(),
    hasActiveCode: !!v && new Date(v.expiresAt) > new Date(),
    cooldownSeconds: cooldown,
  };
}

/* ---------------- password reset (Round 5) ----------------
 * Same challenge system, purpose="password-reset". The request endpoint is
 * enumeration-safe: the API response is identical whether or not the email
 * has an account; a code is only actually issued/emailed for real accounts.
 * Resetting proves inbox ownership, so the account is marked email-verified
 * and every existing session is invalidated.
 */

export async function requestPasswordReset(email: string, origin: string): Promise<{ issued: boolean; sent: boolean; emailConfigured: boolean }> {
  const db = loadDB();
  const user = db.users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  if (!user) return { issued: false, sent: false, emailConfigured: emailConfigured() };
  const existing = latestChallenge(user.id, "password-reset");
  if (existing && cooldownSeconds(existing, Date.now()) > 0)
    return { issued: false, sent: false, emailConfigured: emailConfigured() }; // previous code still valid
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const token = crypto.randomBytes(32).toString("base64url");
  await mutate((d) => {
    for (const v of d.verifications) if (v.userId === user.id && !v.consumedAt && purposeOf(v) === "password-reset") v.consumedAt = now();
    d.verifications.unshift(makeChallenge({ id: uid(), userId: user.id, email: user.email, code, token, nowMs: Date.now(), purpose: "password-reset" }));
    d.verifications = d.verifications.slice(0, 500);
  });
  const link = `${origin}/forgot-password?email=${encodeURIComponent(user.email)}`;
  const r = await sendPasswordResetEmail({ userId: user.id, to: user.email, name: user.name, code, link });
  await mutate(() => logActivity(user.id, "auth", r.sent ? "Password reset email sent" : "Password reset requested (email not sent)"));
  return { issued: true, sent: r.sent, emailConfigured: emailConfigured() };
}

export async function resetPasswordWithCode(email: string, code: string, newPassword: string): Promise<VerifyResult> {
  if (newPassword.length < 6) return { ok: false, error: "Password must be at least 6 characters." };
  const db = loadDB();
  const user = db.users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  // Same error as a wrong code — never reveal whether the account exists.
  if (!user) return { ok: false, error: "Incorrect code. Request a new code and try again." };
  const v = latestChallenge(user.id, "password-reset");
  const before = v?.attempts ?? 0;
  const r = checkCodeCore(v, user.id, code, Date.now());
  if (!r.ok) {
    if (v && v.attempts !== before) await mutate(() => {}); // persist attempt count
    return r;
  }
  await mutate((d) => {
    const ch = d.verifications.find((x) => x.id === v.id);
    if (ch) ch.consumedAt = now();
    const u = d.users.find((x) => x.id === user.id);
    if (u && !u.emailVerified) { u.emailVerified = true; u.emailVerifiedAt = now(); }
  });
  await setPassword(user.id, newPassword); // invalidates ALL sessions
  return { ok: true };
}

/* ---------------- Round 6: login OTP / magic link / email change ----------------
 * Same hashed-challenge system, purpose-separated. Request endpoints are
 * enumeration-safe at the API layer; codes/tokens are never returned/logged. */

async function issueChallenge(user: User, purpose: Purpose, email: string): Promise<{ code: string; token: string; cooldown: number }> {
  const existing = latestChallenge(user.id, purpose);
  if (existing && cooldownSeconds(existing, Date.now()) > 0)
    return { code: "", token: "", cooldown: cooldownSeconds(existing, Date.now()) };
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const token = crypto.randomBytes(32).toString("base64url");
  await mutate((d) => {
    for (const v of d.verifications) if (v.userId === user.id && !v.consumedAt && purposeOf(v) === purpose) v.consumedAt = now();
    d.verifications.unshift(makeChallenge({ id: uid(), userId: user.id, email, code, token, nowMs: Date.now(), purpose }));
    d.verifications = d.verifications.slice(0, 500);
  });
  return { code, token, cooldown: 0 };
}

export async function requestLoginOtp(email: string, origin: string) {
  const user = loadDB().users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  if (!user) return { issued: false, sent: false, emailConfigured: emailConfigured() };
  const { code, cooldown } = await issueChallenge(user, "login-otp", user.email);
  if (cooldown) return { issued: false, sent: false, emailConfigured: emailConfigured() };
  const r = await sendLoginOtpEmail({ userId: user.id, to: user.email, name: user.name, code, link: `${origin}/login` });
  await mutate(() => logActivity(user.id, "auth", r.sent ? "Sign-in code email sent" : "Sign-in code requested (email not sent)"));
  return { issued: true, sent: r.sent, emailConfigured: emailConfigured() };
}

export async function loginWithOtp(email: string, code: string): Promise<{ ok: boolean; error?: string; attemptsLeft?: number; expired?: boolean; user?: User }> {
  const user = loadDB().users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  if (!user) return { ok: false, error: "Incorrect code. Request a new code and try again." };
  const v = latestChallenge(user.id, "login-otp");
  const before = v?.attempts ?? 0;
  const r = checkCodeCore(v, user.id, code, Date.now());
  if (!r.ok) { if (v && v.attempts !== before) await mutate(() => {}); return r; }
  await mutate((d) => {
    const ch = d.verifications.find((x) => x.id === v.id);
    if (ch) ch.consumedAt = now();
    const u = d.users.find((x) => x.id === user.id);
    if (u) { u.failedLogins = 0; u.lockedUntil = undefined; u.lastLoginAt = now(); if (!u.emailVerified) { u.emailVerified = true; u.emailVerifiedAt = now(); } }
    logActivity(user.id, "auth", "Signed in with email code");
  });
  return { ok: true, user: loadDB().users.find((u) => u.id === user.id) };
}

export async function requestMagicLink(email: string, origin: string) {
  const user = loadDB().users.find((u) => u.email === email.trim().toLowerCase() && !u.guest);
  if (!user) return { issued: false, sent: false, emailConfigured: emailConfigured() };
  const { token, cooldown } = await issueChallenge(user, "magic-link", user.email);
  if (cooldown) return { issued: false, sent: false, emailConfigured: emailConfigured() };
  const link = `${origin}/magic?token=${token}`;
  const r = await sendMagicLinkEmail({ userId: user.id, to: user.email, name: user.name, link });
  await mutate(() => logActivity(user.id, "auth", r.sent ? "Magic sign-in link sent" : "Magic link requested (email not sent)"));
  return { issued: true, sent: r.sent, emailConfigured: emailConfigured() };
}

/** Magic link: hashed token, single-use (consumed on success), 10-min expiry. */
export async function loginWithMagicToken(token: string): Promise<{ ok: boolean; error?: string; user?: User }> {
  const db = loadDB();
  const v = db.verifications.find((x) => x.tokenHash === sha256(token) && !x.consumedAt && purposeOf(x) === "magic-link");
  const r = checkTokenCore(v, token, Date.now());
  if (!r.ok || !v) return { ok: false, error: r.ok ? "This sign-in link is invalid or already used." : r.error };
  const user = db.users.find((u) => u.id === v.userId && !u.guest);
  if (!user) return { ok: false, error: "Account not found." };
  await mutate((d) => {
    const ch = d.verifications.find((x) => x.id === v.id);
    if (ch) ch.consumedAt = now();
    const u = d.users.find((x) => x.id === user.id);
    if (u) { u.failedLogins = 0; u.lockedUntil = undefined; u.lastLoginAt = now(); if (!u.emailVerified) { u.emailVerified = true; u.emailVerifiedAt = now(); } }
    logActivity(user.id, "auth", "Signed in with magic link");
  });
  return { ok: true, user: loadDB().users.find((u) => u.id === user.id) };
}

export async function requestEmailChange(user: User, newEmail: string, origin: string) {
  const { code, cooldown } = await issueChallenge(user, "email-change", newEmail);
  if (cooldown) return { issued: false, sent: false, cooldownSeconds: cooldown, emailConfigured: emailConfigured() };
  const r = await sendEmailChangeEmail({ userId: user.id, to: newEmail, name: user.name, code, link: `${origin}/settings` });
  await mutate(() => logActivity(user.id, "auth", r.sent ? "Email-change code sent to new address" : "Email change requested (email not sent)"));
  return { issued: true, sent: r.sent, cooldownSeconds: 0, emailConfigured: emailConfigured() };
}

export async function confirmEmailChange(user: User, code: string): Promise<VerifyResult & { email?: string }> {
  const v = latestChallenge(user.id, "email-change");
  const before = v?.attempts ?? 0;
  const r = checkCodeCore(v, user.id, code, Date.now());
  if (!r.ok) { if (v && v.attempts !== before) await mutate(() => {}); return r; }
  const newEmail = v.email;
  const clash = loadDB().users.some((u) => u.id !== user.id && !u.guest && u.email === newEmail);
  if (clash) return { ok: false, error: "An account with this email already exists." };
  await mutate((d) => {
    const ch = d.verifications.find((x) => x.id === v.id);
    if (ch) ch.consumedAt = now();
    const u = d.users.find((x) => x.id === user.id);
    if (u) { u.email = newEmail; u.emailVerified = true; u.emailVerifiedAt = now(); }
    logActivity(user.id, "auth", "Account email changed");
  });
  return { ok: true, email: newEmail };
}
