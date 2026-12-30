"use client";
import React, { useEffect, useRef, useState } from "react";
import { Globe, Telescope, ShieldCheck, Zap, Eye, EyeOff, ArrowRight, Sparkles, Check, AlertCircle, User, Mail, Lock, ArrowLeft, KeyRound, RefreshCw, Wand2, Timer, Chrome } from "lucide-react";
import gsap from "gsap";
import { DUR, EASE, STAGGER, reducedMotion } from "@/lib/motion";
import { api, type UserInfo } from "@/lib/client";
import { Emblem, Spinner, useToast } from "./ui";

/* Shared god-tier auth design system: AuthLayout / AuthBrandPanel / AuthCard /
   AuthInput / PasswordInput / AuthButton / AuthDivider / AuthErrorMessage. */

export function AuthBrandPanel({ aiConfigured }: { aiConfigured: boolean }) {
  return (
    <section className="auth-hero">
      <div className="ambient" aria-hidden />
      <div className="auth-orb" aria-hidden />
      <div className="auth-hero-inner">
        <div className="auth-brand-row gs-anim">
          <Emblem size={54} animated />
          <div>
            <div className="brand-name" style={{ fontSize: 19 }}>NEXORA <span>AI</span></div>
            <div className="brand-tag">INTELLIGENCE BEYOND BOUNDARIES</div>
          </div>
        </div>
        <h1 className="auth-headline gs-anim">
          Make your next move<br /><span className="grad">intelligent.</span>
        </h1>
        <p className="auth-sub gs-anim">
          One platform — conversation, autonomous browser automation, deep research,
          coding, documents and creative work. Real task execution, not a demo.
        </p>
        <div className="auth-feats">
          {[
            { icon: Globe, t: "Autonomous Browser Agent", d: "Real Chromium with plans, live screenshots, verification and approval gates." },
            { icon: Telescope, t: "Deep Research", d: "Live web sources, cited findings and honest limitations." },
            { icon: ShieldCheck, t: "Secure by design", d: "Keys stay server-side. Consequential actions always need your approval." },
            { icon: Zap, t: aiConfigured ? "Full AI mode active" : "Works before any API key", d: aiConfigured ? "OpenRouter models power chat and every studio." : "Tools run for real in Basic mode; AI chat unlocks with one key." },
          ].map((f) => (
            <div key={f.t} className="auth-feat gs-anim">
              <span className="ic"><f.icon size={19} /></span>
              <div><b>{f.t}</b><p>{f.d}</p></div>
            </div>
          ))}
        </div>
        <div className="auth-chips gs-anim" aria-hidden>
          <span>AI Chat</span><span>Browser Agent</span><span>Deep Research</span><span>Canvas</span><span>Memory</span>
        </div>
        <p className="auth-foot gs-anim">THINK SMARTER · ACT FASTER · GO BEYOND</p>
      </div>
    </section>
  );
}

export function AuthCard({ children }: { children: React.ReactNode }) {
  return <div className="auth-card gs-anim">{children}</div>;
}

export function AuthDivider({ label = "OR" }: { label?: string }) {
  return (
    <div className="auth-divider" aria-hidden>
      <span /><em>{label}</em><span />
    </div>
  );
}

export function AuthErrorMessage({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="auth-error" role="alert">
      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} /> <span>{text}</span>
    </div>
  );
}

export function AuthInput(props: {
  id: string; label: string; icon: React.ElementType; error?: string;
  inputProps: React.InputHTMLAttributes<HTMLInputElement>;
  right?: React.ReactNode;
}) {
  return (
    <div className="auth-field gs-anim">
      <label className="field" htmlFor={props.id}>{props.label}</label>
      <div className={`auth-input-wrap ${props.error ? "has-error" : ""}`}>
        <props.icon size={17} className="auth-input-icon" aria-hidden />
        <input id={props.id} className="auth-input" aria-invalid={!!props.error}
          aria-describedby={props.error ? `${props.id}-err` : undefined} {...props.inputProps} />
        {props.right}
      </div>
      {props.error && <p className="field-error" id={`${props.id}-err`}>{props.error}</p>}
    </div>
  );
}

export function PasswordInput(props: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  error?: string; autoComplete: string; placeholder?: string; onEnter?: () => void;
}) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  return (
    <>
    <AuthInput
      id={props.id} label={props.label} icon={Lock} error={props.error}
      inputProps={{
        type: show ? "text" : "password", value: props.value, placeholder: props.placeholder || "••••••••",
        autoComplete: props.autoComplete,
        onChange: (e) => props.onChange(e.target.value),
        onKeyDown: (e) => {
          setCaps(e.getModifierState?.("CapsLock") || false);
          if (e.key === "Enter" && props.onEnter) props.onEnter();
        },
        onKeyUp: (e) => setCaps(e.getModifierState?.("CapsLock") || false),
        onBlur: () => setCaps(false),
      }}
      right={
        <button type="button" className="auth-eye" onClick={() => setShow(!show)}
          aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} tabIndex={-1}>
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      }
    />
    {caps && <p className="caps-warning" role="status"><AlertCircle size={13} /> Caps Lock is on</p>}
    </>
  );
}

export function AuthButton({ busy, children, onClick }: { busy: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-primary auth-submit gs-anim" onClick={onClick} disabled={busy}>
      {busy ? <Spinner /> : null} {children} {!busy && <ArrowRight size={16} />}
    </button>
  );
}

function strengthOf(pw: string): { score: number; label: string } {
  let s = 0;
  if (pw.length >= 6) s++;
  if (pw.length >= 10) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return { score: s, label: ["Too weak", "Weak", "Okay", "Good", "Strong", "Excellent"][s] };
}

const emailOk = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.trim());

export function StrengthMeter({ password }: { password: string }) {
  const strength = strengthOf(password);
  if (!password) return null;
  return (
    <div className="strength gs-anim" aria-live="polite">
      <div className="strength-track">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={`strength-seg ${i < strength.score ? `on s${strength.score}` : ""}`} />
        ))}
      </div>
      <span className="strength-label">{strength.label}</span>
      {strength.score >= 3 && <Check size={13} color="var(--emerald)" />}
    </div>
  );
}

/** 6-box one-time-code input: paste support, auto-advance, shake on error. */
export function CodeBoxes({ digits, setDigits, error, shake }: {
  digits: string[]; setDigits: (d: string[]) => void; error?: string; shake?: boolean;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, "");
    const next = [...digits];
    if (!clean) { next[i] = ""; setDigits(next); return; }
    clean.slice(0, 6 - i).split("").forEach((d, k) => { next[i + k] = d; });
    setDigits(next);
    inputs.current[Math.min(5, i + clean.length)]?.focus();
  };
  return (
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
          onKeyDown={(e) => { if (e.key === "Backspace" && !digits[i] && i > 0) inputs.current[i - 1]?.focus(); }} />
      ))}
    </div>
  );
}

export function AuthPage({ mode, aiConfigured, googleConfigured = false, onAuth, goWorkspace, goAuth }: {
  mode: "login" | "signup" | "forgot";
  aiConfigured: boolean;
  googleConfigured?: boolean;
  onAuth: (u: UserInfo) => void;
  goWorkspace: () => void;
  goAuth: (m: "login" | "signup" | "forgot") => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState("");
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [shake, setShake] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState("");
  const [loginMethod, setLoginMethod] = useState<"password" | "otp" | "magic">("password");
  const [otpStep, setOtpStep] = useState<1 | 2>(1);
  const [lockedSeconds, setLockedSeconds] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("email");
    if (q) setEmail(q);
  }, []);
  useEffect(() => {
    if (lockedSeconds <= 0) return;
    const iv = setInterval(() => setLockedSeconds((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(iv);
  }, [lockedSeconds > 0]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const iv = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(iv);
  }, [cooldown > 0]);
  const toast = useToast();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reducedMotion()) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: EASE.out } });
      tl.fromTo(".auth-hero .gs-anim", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.cinematic, stagger: STAGGER.base, clearProps: "transform" })
        .fromTo(".auth-card .gs-anim", { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.reveal, stagger: STAGGER.tight, clearProps: "transform" }, "-=0.6");
      gsap.to(".auth-orb", { y: -26, x: 18, duration: 7, repeat: -1, yoyo: true, ease: EASE.inOut });
      gsap.to(".auth-chips span", { y: -4, duration: 2.4, stagger: 0.3, repeat: -1, yoyo: true, ease: EASE.inOut });
    }, rootRef);
    return () => ctx.revert();
  }, [mode]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (mode === "signup" && name.trim().length < 2) e.name = "Enter your full name.";
    if (!emailOk(email)) e.email = "Enter a valid email address.";
    if (password.length < 6) e.password = "Password must be at least 6 characters.";
    if (mode === "signup" && confirm !== password) e.confirm = "Passwords do not match.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (lockedSeconds > 0) { setFormError(`Account locked. Try again in ${lockedSeconds}s, or use an email code.`); return; }
    setFormError("");
    if (!validate()) return;
    setBusy(mode);
    try {
      const r = mode === "signup"
        ? await api<{ user: UserInfo }>("auth/register", { body: { name, email, password } })
        : await api<{ user: UserInfo }>("auth/login", { body: { email, password, remember } });
      if (mode === "signup") sessionStorage.setItem("nexora-just-signed-up", "1");
      toast(mode === "signup" ? `Welcome to NEXORA, ${r.user.name.split(" ")[0]}` : `Welcome back, ${r.user.name.split(" ")[0]}`);
      onAuth(r.user);
    } catch (err) {
      const e = err as Error & { data?: { lockedSeconds?: number } };
      if (e.data?.lockedSeconds) setLockedSeconds(e.data.lockedSeconds);
      setFormError(e.message);
    }
    setBusy("");
  };

  const sendOtp = async () => {
    setFormError(""); setNotice("");
    if (!emailOk(email)) { setErrors({ email: "Enter a valid email address." }); return; }
    setErrors({}); setBusy("otp");
    try {
      const r = await api<{ message: string; emailConfigured: boolean }>("auth/otp/request", { body: { email } });
      if (!r.emailConfigured) setFormError("Email sending is not configured yet on this deployment, so a sign-in code cannot be sent right now. Use your password instead.");
      else { setNotice(r.message); setOtpStep(2); setCooldown(60); }
    } catch (err) { setFormError((err as Error).message); }
    setBusy("");
  };
  const submitOtp = async () => {
    setFormError("");
    const code = digits.join("");
    if (code.length !== 6) { setErrors({ code: "Enter the 6-digit code from your email." }); return; }
    setErrors({}); setBusy("otp-login");
    try {
      const r = await api<{ user: UserInfo }>("auth/otp/login", { body: { email, code, remember } });
      toast(`Welcome back, ${r.user.name.split(" ")[0]}`);
      onAuth(r.user);
    } catch (err) {
      setFormError((err as Error).message);
      setShake(true); setTimeout(() => setShake(false), 500);
    }
    setBusy("");
  };
  const sendMagic = async () => {
    setFormError(""); setNotice("");
    if (!emailOk(email)) { setErrors({ email: "Enter a valid email address." }); return; }
    setErrors({}); setBusy("magic");
    try {
      const r = await api<{ message: string; emailConfigured: boolean }>("auth/magic/request", { body: { email } });
      if (!r.emailConfigured) setFormError("Email sending is not configured yet on this deployment, so a magic link cannot be sent right now. Use your password instead.");
      else { setNotice(r.message); setCooldown(60); }
    } catch (err) { setFormError((err as Error).message); }
    setBusy("");
  };

  const sendResetCode = async () => {
    setFormError(""); setNotice("");
    if (!emailOk(email)) { setErrors({ email: "Enter a valid email address." }); return; }
    setErrors({});
    setBusy("forgot");
    try {
      const r = await api<{ message: string; emailConfigured: boolean }>("auth/forgot-password", { body: { email } });
      if (!r.emailConfigured) setFormError("Email sending is not configured yet on this deployment, so a reset code cannot be sent right now.");
      else { setNotice(r.message); setResetStep(2); setCooldown(60); }
    } catch (err) { setFormError((err as Error).message); }
    setBusy("");
  };

  const submitReset = async () => {
    setFormError("");
    const code = digits.join("");
    const e: Record<string, string> = {};
    if (code.length !== 6) e.code = "Enter the 6-digit code from your email.";
    if (password.length < 6) e.password = "Password must be at least 6 characters.";
    if (confirm !== password) e.confirm = "Passwords do not match.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy("reset");
    try {
      await api("auth/reset-password", { body: { email, code, newPassword: password } });
      toast("Password updated — sign in with your new password");
      setPassword(""); setConfirm(""); setDigits(Array(6).fill("")); setResetStep(1); setNotice("");
      goAuth("login");
    } catch (err) {
      setFormError((err as Error).message);
      setShake(true); setTimeout(() => setShake(false), 500);
    }
    setBusy("");
  };

  const guest = async () => {
    setBusy("guest"); setFormError("");
    try {
      const r = await api<{ user: UserInfo }>("auth/guest", { body: {} });
      toast("Guest workspace ready");
      onAuth(r.user);
    } catch (err) { setFormError((err as Error).message); }
    setBusy("");
  };

  const strength = strengthOf(password);

  return (
    <div className="auth-wrap" ref={rootRef}>
      <AuthBrandPanel aiConfigured={aiConfigured} />
      <section className="auth-form">
        <div className="ambient auth-form-ambient" aria-hidden />
        <AuthCard>
          <button type="button" className="auth-back" onClick={goWorkspace}>
            <ArrowLeft size={15} /> Back to workspace
          </button>
          <div className="auth-card-brand">
            <Emblem size={46} />
            <div>
              <div className="brand-name">NEXORA <span>AI</span></div>
              <div className="brand-tag">BEYOND BOUNDARIES</div>
            </div>
          </div>
          <h2 className="auth-title">{mode === "signup" ? "Create your account" : mode === "forgot" ? "Reset your password" : "Welcome back"}</h2>
          <p className="auth-subtitle">
            {mode === "signup"
              ? "Your conversations, memory, projects and agent tasks — private to you. We will email a 6-digit code to verify your address."
              : mode === "forgot"
                ? resetStep === 1
                  ? "Enter your account email and we will send a 6-digit reset code. It expires in 10 minutes."
                  : `Enter the code sent to ${email} and choose a new password.`
                : "Sign in to your intelligent workspace."}
          </p>

          {mode === "login" && (
            <div className="auth-methods gs-anim" role="tablist" aria-label="Sign-in method">
              <button type="button" role="tab" aria-selected={loginMethod === "password"} className={loginMethod === "password" ? "on" : ""}
                onClick={() => { setLoginMethod("password"); setFormError(""); setNotice(""); }}><Lock size={14} /> Password</button>
              <button type="button" role="tab" aria-selected={loginMethod === "otp"} className={loginMethod === "otp" ? "on" : ""}
                onClick={() => { setLoginMethod("otp"); setOtpStep(1); setFormError(""); setNotice(""); }}><KeyRound size={14} /> Email code</button>
              <button type="button" role="tab" aria-selected={loginMethod === "magic"} className={loginMethod === "magic" ? "on" : ""}
                onClick={() => { setLoginMethod("magic"); setFormError(""); setNotice(""); }}><Wand2 size={14} /> Magic link</button>
            </div>
          )}
          <form noValidate onSubmit={(e) => { e.preventDefault();
            if (mode === "forgot") { resetStep === 1 ? sendResetCode() : submitReset(); }
            else if (mode === "login" && loginMethod === "otp") { otpStep === 1 ? sendOtp() : submitOtp(); }
            else if (mode === "login" && loginMethod === "magic") { sendMagic(); }
            else submit(); }}>
            <div className="auth-fields">
              {mode === "forgot" && resetStep === 2 && (
                <>
                  {notice && <div className="auth-success" role="status"><Check size={16} style={{ flexShrink: 0, marginTop: 1 }} /><span>{notice}</span></div>}
                  <CodeBoxes digits={digits} setDigits={setDigits} error={errors.code} shake={shake} />
                  {errors.code && <p className="field-error" role="alert" style={{ textAlign: "center", marginTop: -8 }}>{errors.code}</p>}
                  <PasswordInput id="auth-new-password" label="New password" value={password} onChange={setPassword}
                    error={errors.password} autoComplete="new-password" placeholder="Minimum 6 characters" />
                  <StrengthMeter password={password} />
                  <PasswordInput id="auth-confirm" label="Confirm new password" value={confirm} onChange={setConfirm}
                    error={errors.confirm} autoComplete="new-password" placeholder="Repeat your new password" />
                </>
              )}
              {mode === "login" && loginMethod === "otp" && otpStep === 2 && (
                <>
                  {notice && <div className="auth-success" role="status"><Check size={16} style={{ flexShrink: 0, marginTop: 1 }} /><span>{notice}</span></div>}
                  <p style={{ fontSize: 13.5, color: "var(--text-secondary)", textAlign: "center" }}>Enter the code sent to <b>{email}</b></p>
                  <CodeBoxes digits={digits} setDigits={setDigits} error={errors.code} shake={shake} />
                  {errors.code && <p className="field-error" role="alert" style={{ textAlign: "center", marginTop: -8 }}>{errors.code}</p>}
                  <p className="verify-resend" style={{ textAlign: "center", marginTop: 0 }}>
                    Didn&apos;t get it?{" "}
                    <button type="button" disabled={cooldown > 0 || !!busy}
                      onClick={async () => { setCooldown(60); try { await api("auth/otp/request", { body: { email } }); toast("If an account exists, a new code was sent"); } catch (err) { setFormError((err as Error).message); } }}>
                      {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                    </button>
                  </p>
                </>
              )}
              {mode === "login" && loginMethod !== "password" && otpStep === 1 && notice && (
                <div className="auth-success" role="status"><Check size={16} style={{ flexShrink: 0, marginTop: 1 }} /><span>{notice}</span></div>
              )}
              {mode === "signup" && (
                <AuthInput id="auth-name" label="Full name" icon={User} error={errors.name}
                  inputProps={{ value: name, placeholder: "Muhammad Ibsam", autoComplete: "name", autoFocus: true, onChange: (e) => setName(e.target.value) }} />
              )}
              {!(mode === "forgot" && resetStep === 2) && !(mode === "login" && loginMethod === "otp" && otpStep === 2) && (
              <AuthInput id="auth-email" label="Email address" icon={Mail} error={errors.email}
                inputProps={{ type: "email", value: email, placeholder: "you@example.com", autoComplete: "email", autoFocus: mode !== "signup", onChange: (e) => setEmail(e.target.value) }} />
              )}
              {mode !== "forgot" && !(mode === "login" && loginMethod !== "password") && (
              <PasswordInput id="auth-password" label="Password" value={password} onChange={setPassword}
                error={errors.password} autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={mode === "signup" ? "Minimum 6 characters" : "Your password"} />
              )}
              {mode === "signup" && password.length > 0 && (
                <div className="strength gs-anim" aria-live="polite">
                  <div className="strength-track">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} className={`strength-seg ${i < strength.score ? `on s${strength.score}` : ""}`} />
                    ))}
                  </div>
                  <span className="strength-label">{strength.label}</span>
                  {strength.score >= 3 && <Check size={13} color="var(--emerald)" />}
                </div>
              )}
              {mode === "signup" && (
                <PasswordInput id="auth-confirm" label="Confirm password" value={confirm} onChange={setConfirm}
                  error={errors.confirm} autoComplete="new-password" placeholder="Repeat your password" />
              )}
              {mode === "login" && loginMethod === "password" && (
                <div className="auth-row-between gs-anim">
                  <label className="auth-remember">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    <span className="auth-check" aria-hidden>{remember && <Check size={12} />}</span>
                    Remember me for 30 days
                  </label>
                  <button type="button" className="auth-forgot" onClick={() => { setFormError(""); setResetStep(1); goAuth("forgot"); }}>
                    Forgot password?
                  </button>
                </div>
              )}
              {lockedSeconds > 0 && (
                <div className="auth-error lockout" role="alert">
                  <Timer size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>Account locked after repeated failed attempts. Try again in <b>{Math.floor(lockedSeconds / 60)}:{String(lockedSeconds % 60).padStart(2, "0")}</b> — or sign in with an email code instead.</span>
                </div>
              )}
              <AuthErrorMessage text={lockedSeconds > 0 ? "" : formError} />
              {mode === "login" && loginMethod === "otp" ? (
                <AuthButton busy={busy === "otp" || busy === "otp-login"} onClick={otpStep === 1 ? sendOtp : submitOtp}>
                  {otpStep === 1 ? "Send sign-in code" : "Sign in with code"}
                </AuthButton>
              ) : mode === "login" && loginMethod === "magic" ? (
                <AuthButton busy={busy === "magic"} onClick={sendMagic}>
                  Email me a magic link
                </AuthButton>
              ) : mode === "forgot" ? (
                <AuthButton busy={busy === "forgot" || busy === "reset"} onClick={resetStep === 1 ? sendResetCode : submitReset}>
                  {resetStep === 1 ? "Send reset code" : "Set new password"}
                </AuthButton>
              ) : (
                <AuthButton busy={busy === mode} onClick={submit}>
                  {mode === "signup" ? "Create account" : "Sign in"}
                </AuthButton>
              )}
              {mode === "forgot" && resetStep === 2 && (
                <p className="verify-resend" style={{ textAlign: "center" }}>
                  Didn&apos;t get the code?{" "}
                  <button type="button" disabled={cooldown > 0 || !!busy}
                    onClick={async () => { setCooldown(60); try { await api("auth/forgot-password", { body: { email } }); toast("If an account exists, a new code was sent"); } catch (err) { setFormError((err as Error).message); } }}>
                    <RefreshCw size={13} style={{ verticalAlign: -2 }} /> {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                  </button>
                </p>
              )}
            </div>
          </form>

          <AuthDivider />
          <button type="button" className="btn btn-ghost auth-guest gs-anim" disabled={!googleConfigured}
            title={googleConfigured ? "Continue with Google" : "Google sign-in needs GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET in server env"}
            onClick={() => { if (!googleConfigured) toast("Google sign-in is not configured yet — it needs a Google OAuth client in server env (see Integrations)", "error"); }}>
            <Chrome size={16} color="var(--teal)" />
            Continue with Google
            {!googleConfigured && <span className="chip warn" style={{ marginLeft: 6 }}>Setup required</span>}
          </button>
          <button type="button" className="btn btn-ghost auth-guest gs-anim" style={{ marginTop: 10 }} onClick={guest} disabled={!!busy}>
            {busy === "guest" ? <Spinner /> : <Sparkles size={16} color="var(--emerald)" />}
            Continue in Guest Workspace
          </button>
          <p className="auth-switch gs-anim">
            {mode === "forgot" ? (
              <><KeyRound size={14} style={{ verticalAlign: -2 }} /> Remembered it? <button type="button" onClick={() => goAuth("login")}>Back to sign in</button></>
            ) : mode === "signup" ? (
              <>Already have an account? <button type="button" onClick={() => goAuth("login")}>Sign in</button></>
            ) : (
              <>New to NEXORA? <button type="button" onClick={() => goAuth("signup")}>Create account</button></>
            )}
          </p>
          <p className="auth-note gs-anim">
            Passwords are scrypt-hashed and sessions are httpOnly cookies.
            Guest workspaces are isolated — they never see account data.
          </p>
        </AuthCard>
      </section>
    </div>
  );
}
