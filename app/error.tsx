"use client";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>NEXORA hit an unexpected error</h1>
      <p style={{ color: "#A0A5AA", maxWidth: 440, lineHeight: 1.6 }}>Your workspace data is safe. Reload the interface to continue.</p>
      <button onClick={reset} style={{ background: "linear-gradient(125deg,#20D6A0,#31AFC0,#6955E8)", color: "#04231B", fontWeight: 700, padding: "12px 22px", borderRadius: 12, border: "none", cursor: "pointer" }}>Reload NEXORA</button>
    </div>
  );
}
