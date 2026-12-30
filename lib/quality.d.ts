export function maxTokensFor(intent: string, complexity: string, length?: "short" | "detail" | null): number;
export function temperatureFor(intent: string, requested?: number | null): number;
export function needsFreshInfo(text: string): boolean;
export function shouldContinue(finishReason: string | null | undefined, continuationsDone: number): boolean;
export const CONTINUE_INSTRUCTION: string;
export function searchQueryFor(text: string): string;
export function relevantSources<T extends { title?: string; snippet?: string; url?: string }>(sources: T[], query: string): T[];
