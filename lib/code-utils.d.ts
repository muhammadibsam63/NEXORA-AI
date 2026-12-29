export const LANG_LABEL: Record<string, string>;
export function detectLanguage(code: string): string;
export function parseFence(info: string, code: string): { lang: string; filename: string; label: string };
