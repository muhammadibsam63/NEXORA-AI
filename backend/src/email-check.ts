// @ts-nocheck — ported 1:1 from lib/*.mjs
/**
 * Pure fake/disposable email checks (unit-testable): syntax, disposable
 * domain blocklist, and typo suggestion for popular providers.
 * The MX lookup lives in lib/email.ts (server-only).
 */
export const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "10minutemail.com", "10minutemail.net",
  "tempmail.com", "temp-mail.org", "throwawaymail.com", "yopmail.com", "getnada.com", "nada.email",
  "sharklasers.com", "grr.la", "maildrop.cc", "dispostable.com", "fakeinbox.com", "trashmail.com",
  "trashmail.net", "mytemp.email", "tempr.email", "discard.email", "mailnesia.com", "mintemail.com",
  "mohmal.com", "emailondeck.com", "burnermail.io", "inboxkitten.com", "tempinbox.com", "spamgourmet.com",
  "mailcatch.com", "anonbox.net", "deadaddress.com", "example.com", "example.org", "example.net", "test.com",
]);

export const POPULAR = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "proton.me", "protonmail.com", "live.com", "msn.com", "aol.com"];

function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function checkEmailShape(email) {
  const e = String(email).trim().toLowerCase();
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e))
    return { ok: false, error: "Enter a valid email address." };
  const domain = e.split("@")[1];
  if (DISPOSABLE.has(domain))
    return { ok: false, error: "Disposable email addresses are not allowed. Use a permanent email address." };
  if (!POPULAR.includes(domain)) {
    for (const p of POPULAR) {
      if (editDistance(domain, p) <= 2) {
        const suggestion = `${e.split("@")[0]}@${p}`;
        return { ok: false, error: `Did you mean ${suggestion}? Check the spelling and try again.`, suggestion };
      }
    }
  }
  return { ok: true };
}
