import dns from "node:dns/promises";
import { loadDB, uid, now } from "./store";
import { checkEmailShape, POPULAR } from "./email-check";

/**
 * Transactional email via Brevo (Round 4).
 * Configured only when BREVO_API_KEY + EMAIL_FROM exist in server env.
 * Without them every send returns an honest "not-configured" result —
 * the UI says so plainly and no fake "email sent" is ever shown.
 * Send logs NEVER contain the verification code or link token.
 */

export const emailConfigured = () => !!(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);

function sender(): { name: string; email: string } {
  const raw = (process.env.EMAIL_FROM || "").trim();
  const m = raw.match(/^(.*?)\s*<([^>]+)>$/);
  if (m) return { name: m[1].replace(/^"|"$/g, "") || "NEXORA AI", email: m[2].trim() };
  return { name: "NEXORA AI", email: raw };
}

export function logEmail(userId: string, to: string, kind: string, status: "sent" | "not-configured" | "failed", detail: string) {
  const db = loadDB();
  // Redaction guard: strip anything that looks like a 6-digit code or token.
  const safe = detail.replace(/\b\d{6}\b/g, "[redacted]").slice(0, 200);
  db.emailLogs.unshift({ id: uid(), userId, to, kind, status, detail: safe, at: now() });
  db.emailLogs = db.emailLogs.slice(0, 200);
}

async function sendBrevo(opts: {
  userId: string; to: string; name: string; kind: string;
  subject: string; heading: string; intro: string; code: string;
  link: string; linkLabel: string; footer: string; text: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!emailConfigured()) {
    logEmail(opts.userId, opts.to, opts.kind, "not-configured", "Brevo not configured (BREVO_API_KEY/EMAIL_FROM missing)");
    return { sent: false, reason: "not-configured" };
  }
  const safeName = opts.name.replace(/[<>&]/g, "");
  const html = `<!doctype html><html><body style="margin:0;background:#101113;font-family:Inter,Arial,sans-serif;color:#F5F7F6">
  <div style="max-width:520px;margin:0 auto;padding:36px 24px">
    <div style="font-size:20px;font-weight:800;letter-spacing:.04em">NEXORA <span style="color:#20D6A0">AI</span></div>
    <p style="color:#A0A5AA;font-size:12px;letter-spacing:.18em;margin:4px 0 28px">INTELLIGENCE BEYOND BOUNDARIES</p>
    <h1 style="font-size:24px;margin:0 0 12px">${opts.heading}</h1>
    <p style="color:#C9CDD2;line-height:1.65;font-size:15px">Hi ${safeName}, ${opts.intro}</p>
    ${opts.code ? `<div style="background:#191C20;border:1px solid rgba(255,255,255,.09);border-radius:16px;padding:22px;text-align:center;margin:24px 0">
      <span style="font-size:34px;font-weight:800;letter-spacing:.35em;color:#20D6A0">${opts.code}</span>
    </div>` : ""}
    <p><a href="${opts.link}" style="display:inline-block;background:linear-gradient(125deg,#20D6A0,#31AFC0,#6955E8);color:#08110d;font-weight:700;text-decoration:none;padding:13px 26px;border-radius:12px">${opts.linkLabel}</a></p>
    <p style="color:#92949C;font-size:13px;line-height:1.6;margin-top:28px">${opts.footer}</p>
  </div></body></html>`;
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: sender(),
        to: [{ email: opts.to, name: opts.name }],
        subject: opts.subject,
        htmlContent: html,
        textContent: opts.text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      logEmail(opts.userId, opts.to, opts.kind, "failed", `Brevo responded ${res.status}`);
      return { sent: false, reason: `provider-${res.status}` };
    }
    logEmail(opts.userId, opts.to, opts.kind, "sent", `${opts.kind} email accepted by Brevo`);
    return { sent: true };
  } catch (e) {
    logEmail(opts.userId, opts.to, opts.kind, "failed", `Send error: ${(e as Error).message}`);
    return { sent: false, reason: "send-error" };
  }
}

export async function sendVerificationEmail(opts: {
  userId: string; to: string; name: string; code: string; link: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return sendBrevo({
    ...opts, kind: "verification",
    subject: "Verify your NEXORA AI email",
    heading: "Verify your email",
    intro: "use this code to verify your NEXORA AI account. It expires in 10 minutes.",
    linkLabel: "Verify my email",
    footer: "If you did not create a NEXORA AI account, ignore this email. Never share this code with anyone.",
    text: `Hi ${opts.name}, your NEXORA AI verification code is ${opts.code}. It expires in 10 minutes. Or verify here: ${opts.link}`,
  });
}

export async function sendPasswordResetEmail(opts: {
  userId: string; to: string; name: string; code: string; link: string;
}): Promise<{ sent: boolean; reason?: string }> {
  return sendBrevo({
    ...opts, kind: "password-reset",
    subject: "Reset your NEXORA AI password",
    heading: "Reset your password",
    intro: "use this code to set a new password for your NEXORA AI account. It expires in 10 minutes.",
    linkLabel: "Reset my password",
    footer: "If you did not request a password reset, ignore this email — your password stays unchanged. Never share this code with anyone.",
    text: `Hi ${opts.name}, your NEXORA AI password reset code is ${opts.code}. It expires in 10 minutes. Reset here: ${opts.link}`,
  });
}

/* ---------------- fake / disposable email defence ---------------- */
export { checkEmailShape };

/**
 * Full signup check: shape + MX lookup. A domain with no mail servers is
 * rejected; a DNS timeout never blocks a legitimate signup.
 */
export async function validateSignupEmail(email: string): Promise<{ ok: boolean; error?: string; suggestion?: string }> {
  const shape = checkEmailShape(email);
  if (!shape.ok) return shape;
  const domain = email.trim().toLowerCase().split("@")[1];
  if (POPULAR.includes(domain)) return { ok: true };
  try {
    const mx = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("dns-timeout")), 3500)),
    ]);
    if (!mx.length) return { ok: false, error: "This email domain cannot receive email. Check the address and try again." };
    return { ok: true };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND" || code === "ENODATA")
      return { ok: false, error: "This email domain cannot receive email. Check the address and try again." };
    return { ok: true }; // timeout / resolver hiccup — do not block real users
  }
}

export async function sendLoginOtpEmail(opts: { userId: string; to: string; name: string; code: string; link: string }) {
  return sendBrevo({ ...opts, kind: "login-otp",
    subject: "Your NEXORA AI sign-in code",
    heading: "Sign in to NEXORA AI",
    intro: "use this one-time code to sign in. It expires in 10 minutes.",
    linkLabel: "Open NEXORA AI sign-in",
    footer: "If you did not request this code, ignore this email and consider changing your password. Never share this code.",
    text: `Hi ${opts.name}, your NEXORA AI sign-in code is ${opts.code}. It expires in 10 minutes.` });
}

export async function sendMagicLinkEmail(opts: { userId: string; to: string; name: string; link: string }) {
  return sendBrevo({ ...opts, code: "", kind: "magic-link",
    subject: "Your NEXORA AI magic sign-in link",
    heading: "Sign in with one click",
    intro: "tap the button below to sign in to NEXORA AI. The link works once and expires in 10 minutes.",
    linkLabel: "Sign in to NEXORA AI",
    footer: "If you did not request this link, ignore this email — nobody can sign in without it. Never forward it.",
    text: `Hi ${opts.name}, sign in to NEXORA AI with this single-use link (expires in 10 minutes): ${opts.link}` });
}

export async function sendEmailChangeEmail(opts: { userId: string; to: string; name: string; code: string; link: string }) {
  return sendBrevo({ ...opts, kind: "email-change",
    subject: "Confirm your new NEXORA AI email",
    heading: "Confirm your new email",
    intro: "use this code to confirm this address as your new NEXORA AI account email. It expires in 10 minutes.",
    linkLabel: "Open NEXORA AI settings",
    footer: "If you did not request an email change, ignore this message — your account email stays unchanged.",
    text: `Hi ${opts.name}, your NEXORA AI email-change confirmation code is ${opts.code}. It expires in 10 minutes.` });
}
