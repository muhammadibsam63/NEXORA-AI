"use client";
import React, { useEffect, useRef, useState } from "react";
import { Globe, Telescope, ShieldCheck, Zap, Eye, EyeOff, ArrowRight, Sparkles, Check, AlertCircle, User, Mail, Lock, ArrowLeft } from "lucide-react";
import gsap from "gsap";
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
  return (
    <AuthInput
      id={props.id} label={props.label} icon={Lock} error={props.error}
      inputProps={{
        type: show ? "text" : "password", value: props.value, placeholder: props.placeholder || "••••••••",
        autoComplete: props.autoComplete,
        onChange: (e) => props.onChange(e.target.value),
        onKeyDown: (e) => { if (e.key === "Enter" && props.onEnter) props.onEnter(); },
      }}
      right={
        <button type="button" className="auth-eye" onClick={() => setShow(!show)}
          aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} tabIndex={-1}>
          {show ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      }
    />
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

export function AuthPage({ mode, aiConfigured, onAuth, goWorkspace, goAuth }: {
  mode: "login" | "signup";
  aiConfigured: boolean;
  onAuth: (u: UserInfo) => void;
  goWorkspace: () => void;
  goAuth: (m: "login" | "signup") => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState("");
  const toast = useToast();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(".gs-anim", { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 0.75, stagger: 0.07, ease: "power3.out" });
      gsap.to(".auth-orb", { y: -26, x: 18, duration: 6, repeat: -1, yoyo: true, ease: "sine.inOut" });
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
      setFormError((err as Error).message);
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
          <h2 className="auth-title">{mode === "signup" ? "Create your account" : "Welcome back"}</h2>
          <p className="auth-subtitle">
            {mode === "signup"
              ? "Your conversations, memory, projects and agent tasks — private to you. We will email a 6-digit code to verify your address."
              : "Sign in to your intelligent workspace."}
          </p>

          <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="auth-fields">
              {mode === "signup" && (
                <AuthInput id="auth-name" label="Full name" icon={User} error={errors.name}
                  inputProps={{ value: name, placeholder: "Muhammad Ibsam", autoComplete: "name", autoFocus: true, onChange: (e) => setName(e.target.value) }} />
              )}
              <AuthInput id="auth-email" label="Email address" icon={Mail} error={errors.email}
                inputProps={{ type: "email", value: email, placeholder: "you@example.com", autoComplete: "email", autoFocus: mode === "login", onChange: (e) => setEmail(e.target.value) }} />
              <PasswordInput id="auth-password" label="Password" value={password} onChange={setPassword}
                error={errors.password} autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={mode === "signup" ? "Minimum 6 characters" : "Your password"} />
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
              {mode === "login" && (
                <label className="auth-remember gs-anim">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  <span className="auth-check" aria-hidden>{remember && <Check size={12} />}</span>
                  Remember me for 30 days
                </label>
              )}
              <AuthErrorMessage text={formError} />
              <AuthButton busy={busy === mode} onClick={submit}>
                {mode === "signup" ? "Create account" : "Sign in"}
              </AuthButton>
            </div>
          </form>

          <AuthDivider />
          <button type="button" className="btn btn-ghost auth-guest gs-anim" onClick={guest} disabled={!!busy}>
            {busy === "guest" ? <Spinner /> : <Sparkles size={16} color="var(--emerald)" />}
            Continue in Guest Workspace
          </button>
          <p className="auth-switch gs-anim">
            {mode === "signup" ? (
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
