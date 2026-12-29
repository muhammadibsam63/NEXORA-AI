import crypto from "node:crypto";
import { loadDB, mutate, uid, now, logActivity, type User } from "./store";
import { sendVerificationEmail, emailConfigured } from "./email";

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

export async function issueVerification(user: User, origin: string, opts: { force?: boolean } = {}): Promise<IssueResult> {
  const db = loadDB();
  const existing = db.verifications
    .filter((v) => v.userId === user.id && !v.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (existing && !opts.force) {
    const cd = cooldownSeconds(existing, Date.now());
    if (cd > 0)
      return { sent: false, emailConfigured: emailConfigured(), cooldownSeconds: cd, expiresInSeconds: Math.max(0, Math.floor((new Date(existing.expiresAt).getTime() - Date.now()) / 1000)) };
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const token = crypto.randomBytes(32).toString("base64url");
  await mutate((d) => {
    // Invalidate any previous unconsumed challenge for this user.
    for (const v of d.verifications) if (v.userId === user.id && !v.consumedAt) v.consumedAt = now();
    d.verifications.unshift(makeChallenge({ id: uid(), userId: user.id, email: user.email, code, token, nowMs: Date.now() }));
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
  const db = loadDB();
  const v = db.verifications
    .filter((x) => x.userId === user.id && !x.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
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
  const v = db.verifications.find((x) => x.tokenHash === sha256(token) && !x.consumedAt);
  const r = checkTokenCore(v, token, Date.now());
  if (!r.ok || !v) return { ok: false, error: r.ok ? "Invalid verification link." : r.error };
  const user = db.users.find((u) => u.id === v.userId);
  if (!user) return { ok: false, error: "Account not found." };
  await markVerified(user, v.id);
  return { ok: true, user };
}

export function verificationStatus(user: User) {
  const db = loadDB();
  const v = db.verifications
    .filter((x) => x.userId === user.id && !x.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const cooldown = cooldownSeconds(v, Date.now());
  return {
    verified: !!user.emailVerified,
    emailConfigured: emailConfigured(),
    hasActiveCode: !!v && new Date(v.expiresAt) > new Date(),
    cooldownSeconds: cooldown,
  };
}
