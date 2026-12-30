"use client";
import React, { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Emblem, Spinner } from "@/components/ui";
import { BadgeCheck, AlertCircle } from "lucide-react";

/** Magic sign-in link target: /magic?token=… (single-use, hashed server-side) */
export default function MagicPage() {
  const [state, setState] = useState<"working" | "ok" | "fail">("working");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token") || "";
    if (!token) { setState("fail"); setMessage("This sign-in link is missing its token."); return; }
    api<{ user: { name: string } }>("auth/magic/login", { body: { token } })
      .then((r) => {
        setState("ok");
        setMessage(`Welcome back, ${r.user.name.split(" ")[0]}. Opening your workspace…`);
        setTimeout(() => { window.location.href = "/"; }, 900);
      })
      .catch((e) => { setState("fail"); setMessage((e as Error).message); });
  }, []);
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div className="card" style={{ maxWidth: 440, width: "100%", textAlign: "center", padding: 36 }}>
        <Emblem size={56} animated />
        <h1 style={{ fontSize: 22, fontWeight: 850, margin: "18px 0 8px" }}>
          {state === "working" ? "Signing you in…" : state === "ok" ? "Signed in" : "Link unavailable"}
        </h1>
        {state === "working" ? <Spinner size={22} /> : state === "ok"
          ? <BadgeCheck size={34} color="var(--emerald)" style={{ margin: "6px auto" }} />
          : <AlertCircle size={34} color="var(--danger)" style={{ margin: "6px auto" }} />}
        <p style={{ color: "var(--text-secondary)", lineHeight: 1.65, fontSize: 14.5 }}>{message}</p>
        {state === "fail" && (
          <a href="/login" className="btn btn-primary" style={{ marginTop: 20, justifyContent: "center", width: "100%", padding: 13 }}>
            Go to sign in
          </a>
        )}
      </div>
    </div>
  );
}
