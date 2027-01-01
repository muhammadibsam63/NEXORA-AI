/**
 * NEXORA extensibility registries.
 *
 * Adding capability = adding ONE entry here:
 *  - a model provider  -> PROVIDERS (+ its env var name)
 *  - a model           -> MODELS (with capability tags for routing)
 *  - an agent tool     -> TOOLS (used by composer + chat routing)
 *  - an integration    -> INTEGRATIONS (drives the live checklist UI)
 * No other file needs to change for the UI, routing and checklist to pick it up.
 */

export interface ProviderDef {
  id: string; label: string; envVar: string; baseUrl: string;
  docs: string; freeTier: boolean; note: string;
}
export const PROVIDERS: ProviderDef[] = [
  { id: "openrouter", label: "OpenRouter", envVar: "OPENROUTER_API_KEY", baseUrl: "https://openrouter.ai/api/v1", docs: "https://openrouter.ai/docs", freeTier: true, note: "One key, hundreds of models incl. free tier. Primary provider." },
  { id: "gemini", label: "Google Gemini", envVar: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", docs: "https://ai.google.dev/gemini-api/docs", freeTier: true, note: "Preferred provider when configured — chat, coding and vision; OpenRouter free is the fallback." },
  // { id: "openai", label: "OpenAI", envVar: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", docs: "https://platform.openai.com/docs", freeTier: false, note: "Direct OpenAI models." },
  // { id: "gemini", label: "Google Gemini", envVar: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", docs: "https://ai.google.dev", freeTier: true, note: "Gemini via OpenAI-compatible endpoint." },
];

export interface ModelDef {
  id: string; label: string; provider: string; note: string;
  capabilities: ("chat" | "reasoning" | "coding" | "vision" | "tools")[];
}
// Verified against OpenRouter's live /models list on 2026-12-29.
// Routing (lib/ai.ts): conversation + Roman Urdu/Urdu/Hindi -> Gemma 4 31B
// (strongest multilingual grammar on free tier); coding/complex -> GLM 5.3;
// every route falls back to openrouter/free.
export const MODELS: ModelDef[] = [
  { id: "openrouter/free", label: "Auto · Smart Routing", provider: "openrouter", note: "NEXORA picks the best free model per request", capabilities: ["chat", "tools"] },
  { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B · Free", provider: "openrouter", note: "Multilingual + vision — best Roman Urdu/Urdu grammar, reads images", capabilities: ["chat", "reasoning", "tools", "vision"] },
  { id: "z-ai/glm-5.3:free", label: "GLM 5.3 · Free", provider: "openrouter", note: "Coding + deep reasoning specialist", capabilities: ["chat", "coding", "reasoning", "tools"] },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra · Free", provider: "openrouter", note: "Large reasoning model", capabilities: ["chat", "reasoning"] },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", provider: "gemini", note: "Google Gemini — preferred for chat, coding and vision when a Gemini key is configured", capabilities: ["chat", "coding", "reasoning", "vision", "tools"] },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", provider: "gemini", note: "Fast Gemini fallback", capabilities: ["chat", "vision", "tools"] },
];

export interface ToolDef { id: string; label: string; hint: string; intents: string[]; }
export const TOOLS: ToolDef[] = [
  { id: "auto", label: "Auto Agent", hint: "NEXORA routes automatically", intents: ["conversation", "complex"] },
  { id: "chat", label: "AI Chat", hint: "Conversation & reasoning", intents: ["conversation", "technical"] },
  { id: "browser", label: "Browser Agent", hint: "Drive a real browser", intents: ["browser"] },
  { id: "research", label: "Deep Research", hint: "Cited web research", intents: ["research"] },
  { id: "coding", label: "Coding Agent", hint: "Code help & workspace", intents: ["coding"] },
  { id: "creative", label: "Creative Studio", hint: "Writing & ideas", intents: ["creative"] },
  { id: "document", label: "Document Intelligence", hint: "Analyze attached files", intents: ["document"] },
];

export interface IntegrationDef {
  name: string; env: string; purpose: string; free: string;
  status: () => "Configured" | "Pending" | "Not required";
}
export const INTEGRATIONS: IntegrationDef[] = [
  { name: "OpenRouter (AI models)", env: "OPENROUTER_API_KEY", purpose: "Real AI chat, coding assist, research synthesis, creative generation", free: "Free tier available", status: () => process.env.OPENROUTER_API_KEY ? "Configured" : "Pending" },
  { name: "Google Gemini (preferred AI)", env: "GEMINI_API_KEY", purpose: "Preferred chat/coding/vision provider when configured; OpenRouter free falls back", free: "Free tier available in AI Studio", status: () => process.env.GEMINI_API_KEY ? "Configured" : "Pending" },
  { name: "Browser Agent (Playwright + Chromium)", env: "BROWSER_HEADLESS / CHROMIUM_PATH", purpose: "Real browser automation; visible window on desktop/local, live screenshot preview on serverless", free: "Free (open source)", status: () => "Configured" },
  { name: "Web Search (DuckDuckGo + Bing fallback)", env: "—", purpose: "Deep Research source discovery", free: "Free, no key", status: () => "Configured" },
  { name: "Document parsing (PDF/DOCX/XLSX)", env: "—", purpose: "Document Intelligence extraction", free: "Free (open source)", status: () => "Configured" },
  { name: "Image generation", env: "IMAGE_PROVIDER_API_KEY", purpose: "Creative Studio image generation", free: "Provider-dependent", status: () => process.env.IMAGE_PROVIDER_API_KEY ? "Configured" : "Pending" },
  { name: "Email verification (Brevo)", env: "BREVO_API_KEY + EMAIL_FROM", purpose: "6-digit code + verify link on signup, verified badge", free: "Free tier (300 emails/day)", status: () => (process.env.BREVO_API_KEY && process.env.EMAIL_FROM) ? "Configured" : "Pending" },
  { name: "Google sign-in (OAuth)", env: "GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET", purpose: "One-tap Google sign-in on the login page (button stays in an honest setup-required state until configured)", free: "Free (Google Cloud OAuth client)", status: () => (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) ? "Configured" : "Pending" },
  { name: "Cloud database (MongoDB Atlas)", env: "MONGODB_URI", purpose: "Durable accounts, chat history and data across serverless instances (local store is durable on desktop)", free: "Free M0 cluster", status: () => process.env.MONGODB_URI ? "Configured" : "Pending" },
];

export const providerConfigured = (id: string) => {
  const p = PROVIDERS.find((x) => x.id === id);
  return !!p && !!process.env[p.envVar];
};
