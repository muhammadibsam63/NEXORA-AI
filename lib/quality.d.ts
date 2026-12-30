export function maxTokensFor(intent: string, complexity: string, length?: "short" | "detail" | null): number;
export function temperatureFor(intent: string, requested?: number | null): number;
export function needsFreshInfo(text: string): boolean;
export function shouldContinue(finishReason: string | null | undefined, continuationsDone: number): boolean;
export const CONTINUE_INSTRUCTION: string;
