import raw from './translations.txt?raw';

/** One line per text: English | French | Portuguese. A # stands for any number. */
export const parseTranslations = (text: string) => { const fr: Record<string, string> = {}, pt: Record<string, string> = {}; for (const line of text.split('\n')) { const [en, f, p] = line.split(' | '); if (en && f && p) { fr[en] = f; pt[en] = p; } } return { fr, pt }; };
export const DICT: Record<string, Record<string, string>> = parseTranslations(raw);
