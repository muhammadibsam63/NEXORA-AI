import express from "express";
import { handleApi } from "./api";

/**
 * NEXORA AI — Express backend.
 * Every endpoint the Next.js catch-all served now lives here, in backend/:
 * auth (email verify / OTP / magic link / forgot-reset), chat (Gemini +
 * OpenRouter proxy, keys server-side env only, SSE streaming), conversations
 * + folders + share/export, memories, browser agent, research, coding,
 * documents/attachments, creative, projects/library/prompts/bookmarks/tasks,
 * settings + per-user API keys, sessions, account controls, health.
 * The handler logic is the same code the storefront used, ported 1:1, so
 * response shapes, cookies and Atlas collections are identical.
 */
const app = express();
app.disable("x-powered-by");

const ALLOWED = (process.env.CORS_ORIGINS ||
  "https://nexora-ai-md.vercel.app,http://localhost:3417,http://127.0.0.1:3417")
  .split(",").map((s) => s.trim()).filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  // CSRF guard: cross-site mutations only from the real frontend origin.
  if (origin && !ALLOWED.includes(origin) && req.method !== "GET") {
    return res.status(403).json({ error: "Origin not allowed." });
  }
  next();
});

app.get("/", (_req, res) => res.json({ ok: true, brand: "NEXORA AI", service: "nexora-express-api", health: "/api/health" }));

// Raw body so JSON, multipart attachments and SSE all pass through untouched.
app.use(express.raw({ type: "*/*", limit: "25mb" }));

app.all("/api/*", async (req, res) => {
  try {
    const proto = (req.headers["x-forwarded-proto"] as string) || req.protocol || "http";
    const url = `${proto}://${req.headers.host}${req.originalUrl}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    }
    const body = ["GET", "HEAD"].includes(req.method) ? undefined
      : (Buffer.isBuffer(req.body) && req.body.length ? req.body : undefined);
    const request = new Request(url, { method: req.method, headers, body: body as BodyInit | undefined });
    const parts = req.path.replace(/^\/api\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const response = await handleApi(request, parts);
    res.status(response.status);
    response.headers.forEach((v, k) => { if (k.toLowerCase() !== "content-length") res.setHeader(k, v); });
    const setCookie = (response.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.();
    if (setCookie?.length) res.setHeader("Set-Cookie", setCookie);
    if (!response.body) return res.end();
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (e) {
    console.error("nexora-api error", e instanceof Error ? e.message : e);
    if (!res.headersSent) res.status(500).json({ error: "Something went wrong. Please try again." });
    else res.end();
  }
});

export default app;
