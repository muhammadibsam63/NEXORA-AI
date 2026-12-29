"use client";
import React, { useEffect, useState } from "react";
import { BadgeCheck, AlertCircle } from "lucide-react";
import { api } from "@/lib/client";
import { Emblem, Spinner } from "@/components/ui";

/** One-click email verification link target: /verify?token=… */
export default function VerifyPage() {
  const [state, setState] = useState<"working" | "ok" | "fail">("working");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    if (!token) { setState("fail"); setMessage("This verification link is missing its token."); return; }
    api<{ email?: string }>("auth/verify-token", { body: { token } })
      .then((r) => { setState("ok"); setMessage(r.email ? `${r.email} is now verified.` : "Your email is now verified."); })
      .catch((e) => { setState("fail"); setMessage((e as Error).message); });
  }, []);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="card" style={{ maxWidth: 440, width: "100%", textAlign: "center", padding: 36 }}>
        <Emblem size={56} animated />
        <h1 style={{ fontSize: 22, fontWeight: 850, margin: "18px 0 8px" }}>
          {state === "working" ? "Verifying your email…" : state === "ok" ? "Email verified" : "Verification failed"}
        </h1>
        {state === "working" ? <Spinner size={22} /> : state === "ok"
          ? <BadgeCheck size={34} color="var(--emerald)" style={{ margin: "6px auto" }} />
          : <AlertCircle size={34} color="var(--danger)" style={{ margin: "6px auto" }} />}
        <p style={{ color: "var(--text-secondary)", lineHeight: 1.65, fontSize: 14.5 }}>{message}</p>
        <a href="/" className="btn btn-primary" style={{ marginTop: 20, justifyContent: "center", width: "100%", padding: 13 }}>
          Open NEXORA AI
        </a>
      </div>
    </div>
  );
}
