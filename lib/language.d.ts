export type LanguageId = "en" | "roman-urdu" | "urdu" | "hindi" | "hinglish" | "other";
export const LANGUAGES: LanguageId[];
export const LANGUAGE_LABELS: Record<LanguageId, string>;
export function detectLanguage(text: string): { language: LanguageId; confidence: number };
export function parseLanguageInstruction(text: string): LanguageId | null;
export function parseLengthInstruction(text: string): "short" | "detail" | null;
export function resolveLanguage(opts: {
  message: string;
  conversationPreference?: string;
  userPreference?: string;
}): { language: LanguageId; preference: LanguageId | null; source: "explicit" | "conversation" | "user-default" | "detected" };
