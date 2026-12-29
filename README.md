# NEXORA AI — Intelligence Beyond Boundaries

Next-generation AI assistant and autonomous agent platform. One platform:
intelligent conversation, a real Browser Agent, Deep Research, a Coding Agent,
Document Intelligence, Creative Studio, user-controlled Memory, Projects and
Library — for **Web (PWA) + Windows Desktop (Electron)**, sharing one core.

**Think smarter. Act faster. Go beyond.**

## Run it

```bash
npm install
npm run build
npm start          # http://localhost:3417
```

Zero manual env steps to explore: open the app and you land directly in the
workspace as a **Guest** (isolated guest data, Guest Mode indicator in the
top bar). Sign in / create an account anytime from the profile menu or the
premium `/login` and `/signup` pages. Real routes: `/` workspace, `/chat`,
`/browser`, `/research`, `/coding`, `/creative`, `/documents`, `/projects`,
`/library`, `/tasks`, `/memory`, `/integrations`, `/activity`, `/settings`.
and every tool works. For full AI chat, set one env var (below).

Desktop (visible Browser Agent window):

```bash
# terminal 1 — server with a visible Chromium for the Browser Agent
BROWSER_HEADLESS=false npm start
# terminal 2 — Electron shell
npm run desktop
```

## The one API key (AI Core phase)

| Field | Value |
|---|---|
| API NAME | OpenRouter API key |
| PROVIDER | OpenRouter — https://openrouter.ai |
| PURPOSE | Real AI chat, coding assist, research synthesis, creative generation |
| WHY | Tools (browser/research/documents/coding/memory) run locally; general AI reasoning needs a hosted model. Without the key, chat honestly runs in labelled **Basic mode** — never fake answers. |
| FEATURES IT ENABLES | Streaming AI chat with capability model routing, AI coding review, AI research synthesis, document Q&A, creative generation |
| FREE OR PAID | **Free tier available** — free models work with a $0 key |
| DOCUMENTATION | https://openrouter.ai/docs |
| ENVIRONMENT VARIABLE | `OPENROUTER_API_KEY` |
| CONFIGURATION LOCATION | Vercel → Project → Settings → Environment Variables, or `.env.local` (see `.env.example`). Never in code/chat. |
| EXACT ACTION REQUIRED | Create a free key at https://openrouter.ai/keys, add it as `OPENROUTER_API_KEY`, redeploy. NEXORA detects it automatically; Integrations flips to **Configured**. |

Verified behaviour: no key → Basic mode; invalid key → honest provider error
(401 surfaced, no fake reply); valid key → full AI mode with fallback chain
`selected model → openrouter/free`.

## Architecture

```
app/            Next.js App Router shell + /api/[...path] (Node runtime)
components/     App shell, Home/Chat, Browser control center, Studios, Workspace
lib/
  registry.ts   ★ Extensibility registries (providers / models / tools / integrations)
  ai.ts         AI Core: classification, capability routing, streaming, Basic mode
  browser-agent.ts  Playwright Chromium agent: plan → act → observe → VERIFY → report
  research.ts   Web search (DuckDuckGo + Bing fallback), source reading, cited reports
  documents.ts  PDF/DOCX/CSV/XLSX/TXT/JSON/image parsing + extractive Q&A
  coding.ts     Sandboxed workspace, diffs, allowlisted terminal, traversal-proof
  store.ts      Persistence (atomic JSON store; see limitations)
  auth.ts       scrypt passwords, httpOnly sessions, rate limiting
  api.ts        Server-side authorized API dispatch (every route checks the user)
desktop/        Electron shell (context isolation, secure IPC) + packaging config
tests/          44-check integration suite against a running server
scripts/        Screenshot evidence generator (1440px + 390px)
```

### Extending NEXORA (scalable by design)

Adding capability is **one registry entry** in `lib/registry.ts`:

- **New AI provider** → add to `PROVIDERS` (id, env var, base URL). OpenAI and
  Gemini slots are already sketched there; both expose OpenAI-compatible APIs,
  so the streaming client in `lib/ai.ts` is reused unchanged.
- **New model** → add to `MODELS` with capability tags (`reasoning`, `coding`,
  `vision`, `tools`); the composer selector and router pick it up automatically.
- **New agent tool** → add to `TOOLS` with its intents; composer + chat routing
  surface it immediately, then implement its executor beside the others.
- **New integration** → add to `INTEGRATIONS`; the live checklist UI renders it.

Desktop and Web share the exact same core (`lib/` + `components/`); Electron is
only a secure window around it, so a feature built once ships on both.

### Browser Agent — real, verified, approval-gated

Pipeline: **instruction → plan → permission → action → observation →
verification → result**. Verification requires live URL + title + screenshot +
observed page text before success is reported; incomplete verification is
flagged, never hidden. Consequential actions (submit/send/purchase/publish/
delete) pause for explicit user approval. Page content is data, never
instructions (prompt-injection defense).

- **Desktop/local:** `BROWSER_HEADLESS=false` opens a **visible Chromium
  window** you can watch and take over.
- **Vercel serverless:** a visible window is impossible; the control center
  shows the **live screenshot preview + activity timeline** of the same real
  actions (via `@sparticuz/chromium`). Nothing is simulated.

### Security

scrypt-hashed passwords, httpOnly session cookies (only token hashes stored),
server-side authorization on every API route, per-user data isolation, input
validation, rate limiting, security headers, file type/size validation, coding
sandbox path-traversal blocking, terminal allowlist, secrets only in server
env vars, memory refuses to store passwords/keys.

## Integration checklist

| Integration | Status | Env |
|---|---|---|
| OpenRouter (AI models) | Pending key | `OPENROUTER_API_KEY` |
| Browser Agent (Playwright) | Configured | `BROWSER_HEADLESS`, `CHROMIUM_PATH` |
| Web Search (DDG + Bing) | Configured | — |
| Document parsing | Configured | — |
| Image generation | Pending provider | `IMAGE_PROVIDER_API_KEY` |
| Cloud database | Pending (serverless durability) | `DATABASE_URL` |
| Email/notifications | Not required | — |

## Testing

```bash
npm start                 # terminal 1
npm test                  # 44 integration checks (auth, chat, memory, documents,
                          # coding sandbox safety, research, real browser, permissions)
npm run screenshots       # 16 screenshots: 8 modules × 1440px/390px
```

## Honest limitations

- **Persistence:** local/desktop uses a durable atomic JSON store in `.data/`.
  On Vercel serverless the store lives in `/tmp` and is **ephemeral per
  instance** — wire `DATABASE_URL` (Postgres/Prisma) for durable multi-instance
  production; `lib/store.ts` is the single swap point.
- **Windows .exe:** Electron shell + NSIS config are complete, but packaging
  was not produced/verified on the Linux build VM. Run `npm run desktop:pack`
  on Windows to build the installer.
- **Browser on Vercel:** serverless Chromium can hit function time/size
  limits; the desktop build is the primary browser-agent runtime. External
  navigation was verified locally against a real HTTP target; the build VM's
  egress proxy blocks browser traffic to the public web.
- **Image generation / vision:** honest setup states until a provider key is
  configured. No fake images, ever.
- **AI answers** require the OpenRouter key; until then Basic mode does real
  local work (classification, memory, math, document/research extraction,
  coding templates) and says so plainly.
