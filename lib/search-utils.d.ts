export const SEARCH_ENGINES: string[];
export function normalizeEngine(engine?: string | null): "bing" | "duckduckgo";
export function otherEngine(engine?: string | null): "bing" | "duckduckgo";
export function engineLabel(engine?: string | null): string;
export function searchUrl(engine: string | null | undefined, query: string): string;
export function detectBlock(url?: string | null, title?: string | null, observation?: string | null): string | null;
