# NEXORA AI — Express Backend

All NEXORA server logic lives in this `backend/` folder (Node.js + Express +
TypeScript), per Muhammad's architecture order. The Next.js app is the
frontend; this service is the backend.

## Run locally
```bash
cd backend
npm install
cp .env.example .env   # fill values; without MONGODB_URI it uses a local JSON store
npm run dev            # http://localhost:4000/api/health
npm test               # smoke tests (ephemeral DB, no secrets needed)
```

## Endpoints (base `/api`, same shapes as before)
- `GET /health`, `GET /integrations`, `GET /share/:token`
- Auth: `POST /auth/register|login|guest|logout`, `GET /auth/me`,
  email verification `POST /auth/verify-code|verify-token|resend-verification`,
  `GET /auth/verify-status`, forgot/reset/change password,
  OTP `POST /auth/otp/request|otp/login`, magic link
  `POST /auth/magic/request|magic/login`
- Chat: `POST /chat` (SSE stream; Gemini first-class + OpenRouter fallback,
  keys server-side env only), conversations CRUD + bulk + folders + share,
  message feedback, `GET /search`
- Browser Agent: `GET /browser/state`, `POST /browser/task|browser/action`
- Research, Coding (`/coding/*`), Documents/attachments (`/documents`),
  Creative (`/creative`), Projects, Library, Memories, Prompts, Bookmarks,
  Tasks, Activity
- Settings (incl. voice/theme/language config, per-user API/Gemini keys
  encrypted at rest), Account profile/email-change/usage/login-activity/
  export/import/delete, Sessions list/revoke

## Notes
- Same Atlas database/collections and same `nexora_session` cookie as the
  previous Next.js API, so existing accounts/history carry over.
- CORS is restricted to the frontend origin (`CORS_ORIGINS`) with
  credentials; cross-site mutations from other origins are rejected.
- Set `CROSS_SITE_COOKIES=1` when the API is on a different domain than the
  frontend (SameSite=None; Secure session cookie).
- Secrets live only in environment variables — never in git or chat.
