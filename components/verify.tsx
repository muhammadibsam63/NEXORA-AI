"use client";
import React, { useEffect, useRef, useState } from "react";
import { BadgeCheck, MailWarning, X, RefreshCw, ShieldCheck } from "lucide-react";
import { api, type UserInfo } from "@/lib/client";
import { Spinner, useToast } from "./ui";

/** Verified badge shown next to account identity (sidebar, profile, settings). */
export function VerifiedBadge({ verified, guest }: { verified?: boolean; guest?: boolean }) {
  if (guest) return null;
  return verified
    ? <span className="verified-badge" title="Email verified"><BadgeCheck size={13} /> Verified</span>
    : <span className="verified-badge unverified" title="Email not verified yet"><MailWarning size={13} /> Unverified</span>;
}

/** Persistent banner for unverified accounts. Workspace stays fully usable. */
export function VerifyBanner({ user, emailConfigured, onVerify }: {
  user: UserInfo; emailConfigured: boolean; onVerify: () => void;
}) {
  if (user.guest || user.emailVerified) return null;
  return (
    <div className="verify-banner" role="status">
      <MailWarning size={17} color="var(--warning)" style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>Verify your email</b> — {user.email} is not verified yet.
        {emailConfigured
          ? " Enter the 6-digit code we sent you to secure your account and chat history."
          : " Email sending is not configured yet on this deployment, so no code can be sent right now. Your workspace and chat history keep working."}
      </span>
      <button className="btn btn-primary btn-sm" onClick={onVerify}>Verify now</button>
    </div>
  );
}

interface Status { verified: boolean; emailConfigured: boolean; hasActiveCode: boolean; cooldownSeconds: number; }

/** Premium 6-box verification modal: paste support, shake on wrong code,
 *  expiry countdown, resend with cooldown, honest not-configured state. */
export function VerifyModal({ user, onClose, onVerified }: {
  user: UserInfo; onClose: () => void; onVerified: (u: UserInfo) => void;
}) {
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState("");
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [expiresIn, setExpiresIn] = useState(600);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const toast = useToast();

  useEffect(() => {
    api<Status>("auth/verify-status").then((s) => { setStatus(s); setCooldown(s.cooldownSeconds); }).catch(() => {});
    const t = setTimeout(() => inputs.current[0]?.focus(), 60);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (cooldown <= 0 && expiresIn <= 0) return;
    const iv = setInterval(() => {
      setCooldown((c) => Math.max(0, c - 1));
      setExpiresIn((e) => Math.max(0, e - 1));
    }, 1000);
    return () => clearInterval(iv);
  }, [cooldown > 0, expiresIn > 0]);

  const submit = async (code: string) => {
    if (code.length !== 6 || busy) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ user: UserInfo }>("auth/verify-code", { body: { code } });
      toast("Email verified — welcome to NEXORA");
      onVerified(r.user);
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setShake(true);
      setTimeout(() => setShake(false), 500);
      setDigits(Array(6).fill(""));
      inputs.current[0]?.focus();
    }
    setBusy(false);
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    if (!clean) { const next = [...digits]; next[i] = ""; setDigits(next); return; }
    const next = [...digits];
    clean.slice(0, 6 - i).split("").forEach((d, k) => { next[i + k] = d; });
    setDigits(next);
    const joined = next.join("");
    if (joined.length === 6) submit(joined);
    else inputs.current[Math.min(5, i + clean.length)]?.focus();
  };

  const resend = async () => {
    if (cooldown > 0 || busy) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ sent: boolean; emailConfigured: boolean; expiresInSeconds: number }>(
        "auth/resend-verification", { body: {} });
      setExpiresIn(r.expiresInSeconds || 600);
      setCooldown(60);
      toast(r.sent ? "New code sent to your email" : "Email sending is not configured yet", r.sent ? undefined : "error");
    } catch (e) {
      const m = (e as Error).message.match(/wait (\d+)s/);
      if (m) setCooldown(Number(m[1]));
      setError((e as Error).message);
    }
    setBusy(false);
  };

  const mm = String(Math.floor(expiresIn / 60)).padStart(2, "0");
  const ss = String(expiresIn % 60).padStart(2, "0");

  return (
    <div className="modal-scrim" onClick={onClose} role="dialog" aria-modal="true" aria-label="Verify your email">
      <div className="modal verify-modal" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn verify-close" aria-label="Close" onClick={onClose}><X size={17} /></button>
        <span className="verify-emblem"><ShieldCheck size={26} /></span>
        <h2>Verify your email</h2>
        <p className="verify-sub">
          {status && !status.emailConfigured
            ? <>Email sending is <b>not configured yet</b> on this deployment, so a code cannot be sent to <b>{user.email}</b> right now. Your account stays unverified until email is connected — everything else keeps working.</>
            : <>We sent a 6-digit code to <b>{user.email}</b>. Enter it below — it expires in <b>{mm}:{ss}</b>.</>}
        </p>
        <div className={`code-boxes ${shake ? "shake" : ""}`} onPaste={(e) => {
          const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
          if (text) { e.preventDefault(); setDigit(0, text); }
        }}>
          {digits.map((d, i) => (
            <input key={i} ref={(el) => { inputs.current[i] = el; }}
              className={`code-box ${d ? "filled" : ""} ${error ? "has-error" : ""}`}
              value={d} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
              aria-label={`Digit ${i + 1} of 6`}
              onChange={(e) => setDigit(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digits[i] && i > 0) inputs.current[i - 1]?.focus();
                if (e.key === "Enter") submit(digits.join(""));
              }} />
          ))}
        </div>
        {error && <p className="field-error" role="alert" style={{ textAlign: "center" }}>{error}</p>}
        <button className="btn btn-primary auth-submit" disabled={busy || digits.join("").length !== 6}
          onClick={() => submit(digits.join(""))}>
          {busy ? <Spinner /> : null} Verify email
        </button>
        <p className="verify-resend">
          Didn&apos;t get the code?{" "}
          <button type="button" onClick={resend} disabled={cooldown > 0 || busy}>
            <RefreshCw size={13} style={{ verticalAlign: -2 }} /> {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </p>
        <p className="auth-note">Codes are stored hashed, expire in 10 minutes, and allow 5 attempts. Never share your code.</p>
      </div>
    </div>
  );
}
