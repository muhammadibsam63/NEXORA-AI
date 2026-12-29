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
  // Future providers slot in here, e.g.:
  // { id: "openai", label: "OpenAI", envVar: "OPENAI_API_KEY", baseUrl: "https://api.openai.com/v1", docs: "https://platform.openai.com/docs", freeTier: false, note: "Direct OpenAI models." },
  // { id: "gemini", label: "Google Gemini", envVar: "GEMINI_API_KEY", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", docs: "https://ai.google.dev", freeTier: true, note: "Gemini via OpenAI-compatible endpoint." },
];

export interface ModelDef {
  id: string; label: string; provider: string; note: string;
  capabilities: ("chat" | "reasoning" | "coding" | "vision" | "tools")[];
}
export const MODELS: ModelDef[] = [
  { id: "openrouter/free", label: "Auto · Free Router", provider: "openrouter", note: "Routes to an available free model", capabilities: ["chat", "tools"] },
  { id: "meta-llama/llama-3.3-70b-instruct:free", label: "Llama 3.3 70B · Free", provider: "openrouter", note: "Strong general reasoning", capabilities: ["chat", "reasoning", "tools"] },
  { id: "google/gemini-2.0-flash-exp:free", label: "Gemini 2.0 Flash · Free", provider: "openrouter", note: "Fast, vision-capable", capabilities: ["chat", "vision", "tools"] },
  { id: "deepseek/deepseek-r1:free", label: "DeepSeek R1 · Free", provider: "openrouter", note: "Deep reasoning", capabilities: ["chat", "reasoning"] },
  { id: "qwen/qwen-2.5-coder-32b-instruct:free", label: "Qwen Coder 32B · Free", provider: "openrouter", note: "Coding specialist", capabilities: ["chat", "coding"] },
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
  { name: "Browser Agent (Playwright + Chromium)", env: "BROWSER_HEADLESS / CHROMIUM_PATH", purpose: "Real browser automation; visible window on desktop/local, live screenshot preview on serverless", free: "Free (open source)", status: () => "Configured" },
  { name: "Web Search (DuckDuckGo + Bing fallback)", env: "—", purpose: "Deep Research source discovery", free: "Free, no key", status: () => "Configured" },
  { name: "Document parsing (PDF/DOCX/XLSX)", env: "—", purpose: "Document Intelligence extraction", free: "Free (open source)", status: () => "Configured" },
  { name: "Image generation", env: "IMAGE_PROVIDER_API_KEY", purpose: "Creative Studio image generation", free: "Provider-dependent", status: () => process.env.IMAGE_PROVIDER_API_KEY ? "Configured" : "Pending" },
  { name: "Email / notifications", env: "—", purpose: "Not needed for the current phase", free: "—", status: () => "Not required" },
  { name: "Cloud database (multi-instance)", env: "DATABASE_URL", purpose: "Durable shared persistence on serverless (local store is durable on desktop)", free: "Free tiers available", status: () => process.env.DATABASE_URL ? "Configured" : "Pending" },
];

export const providerConfigured = (id: string) => {
  const p = PROVIDERS.find((x) => x.id === id);
  return !!p && !!process.env[p.envVar];
};
