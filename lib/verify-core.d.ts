import type { Verification } from "./store";
export const CODE_TTL_MS: number;
export const RESEND_COOLDOWN_MS: number;
export const MAX_ATTEMPTS: number;
export function sha256(v: string): string;
export function codeHashFor(userId: string, code: string): string;
export function makeChallenge(opts: { id: string; userId: string; email: string; code: string; token: string; nowMs: number; purpose?: "verify" | "password-reset" }): Verification;
export function cooldownSeconds(challenge: Verification | undefined, nowMs: number): number;
export function checkCode(challenge: Verification | undefined, userId: string, code: string, nowMs: number):
  { ok: true } | { ok: false; error: string; attemptsLeft?: number; expired?: boolean };
export function checkToken(challenge: Verification | undefined, token: string, nowMs: number):
  { ok: true } | { ok: false; error: string; expired?: boolean };
