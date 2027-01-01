// @ts-nocheck — ported 1:1 from lib/*.mjs
import crypto from "node:crypto";

/**
 * Pure email-verification challenge logic (unit-testable, no store access).
 * Only SHA-256 hashes of the code/token are ever persisted.
 */
export const CODE_TTL_MS = 10 * 60_000;
export const RESEND_COOLDOWN_MS = 60_000;
export const MAX_ATTEMPTS = 5;

export const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");
export const codeHashFor = (userId, code) => sha256(`${userId}:${code}`);

export function makeChallenge({ id, userId, email, code, token, nowMs, purpose = "verify" }: any): any {
  return {
    id, userId, email, purpose,
    codeHash: codeHashFor(userId, code),
    tokenHash: sha256(token),
    expiresAt: new Date(nowMs + CODE_TTL_MS).toISOString(),
    attempts: 0,
    lastSentAt: new Date(nowMs).toISOString(),
    createdAt: new Date(nowMs).toISOString(),
  };
}

/** Seconds of resend cooldown remaining for a challenge (0 = can resend). */
export function cooldownSeconds(challenge, nowMs) {
  if (!challenge) return 0;
  return Math.max(0, Math.ceil((RESEND_COOLDOWN_MS - (nowMs - new Date(challenge.lastSentAt).getTime())) / 1000));
}

/**
 * Check a submitted code against a challenge. Mutates challenge.attempts on
 * a wrong code (caller persists). Returns { ok } or { ok:false, error, ... }.
 */
export function checkCode(challenge, userId, code, nowMs): any {
  if (!challenge || challenge.consumedAt)
    return { ok: false, error: "No active verification code. Request a new code." };
  if (new Date(challenge.expiresAt).getTime() < nowMs)
    return { ok: false, error: "This code has expired. Request a new code.", expired: true };
  if (challenge.attempts >= MAX_ATTEMPTS)
    return { ok: false, error: "Too many wrong attempts. Request a new code.", attemptsLeft: 0 };
  const clean = String(code).replace(/\D/g, "");
  const match = clean.length === 6 &&
    crypto.timingSafeEqual(Buffer.from(codeHashFor(userId, clean)), Buffer.from(challenge.codeHash));
  if (!match) {
    challenge.attempts += 1;
    const left = MAX_ATTEMPTS - challenge.attempts;
    return {
      ok: false, attemptsLeft: left,
      error: left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many wrong attempts. Request a new code.",
    };
  }
  return { ok: true };
}

export function checkToken(challenge, token, nowMs): any {
  if (!challenge || challenge.consumedAt || challenge.tokenHash !== sha256(token))
    return { ok: false, error: "This verification link is invalid or already used." };
  if (new Date(challenge.expiresAt).getTime() < nowMs)
    return { ok: false, error: "This verification link has expired. Sign in and request a new code.", expired: true };
  return { ok: true };
}
