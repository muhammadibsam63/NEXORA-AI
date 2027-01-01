import crypto from "node:crypto";

/**
 * User-supplied API keys (Round 6). AES-256-GCM encrypted at rest with a
 * server secret derived from SESSION_SECRET (fallback: a local dev secret —
 * production deployments should set SESSION_SECRET; see .env.example).
 * Plaintext is only ever decrypted server-side to call the provider and is
 * never returned by any API route.
 */
function serverKey(): Buffer {
  const secret = process.env.SESSION_SECRET || process.env.NEXORA_SECRET || "nexora-local-dev-secret-change-me";
  return crypto.createHash("sha256").update(`nexora-user-key:${secret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", serverKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map((b) => b.toString("base64url")).join(".");
}

export function decryptSecret(stored: string): string | null {
  try {
    const [iv, tag, enc] = stored.split(".").map((x) => Buffer.from(x, "base64url"));
    if (!iv || !tag || !enc) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", serverKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Masked display form — reveals nothing usable. */
export const maskSecret = (stored?: string) => (stored ? "sk-or-••••••••••••" : "");
