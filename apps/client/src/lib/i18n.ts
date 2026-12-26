import { DICT } from './dict.ts';
import { settings, useSettings } from './settings.ts';

export const LANGUAGES = [['en', 'English'], ['fr', 'Français'], ['pt', 'Português']] as const;
type Vars = Record<string, string | number>;

/**
 * English text is the key. Numbers inside a text are lifted out before the lookup, so one entry covers
 * "Win 2 matches in a row." and "Win 5 matches in a row.".
 */
/** Singular forms, used when {n} is 1. */
const ONE: Record<string, string> = {
  '{n} rounds in {time}': '{n} round in {time}', '{n} computer opponents, {level}': '{n} computer opponent, {level}', '{n} members': '{n} member', '{n} seats open': '{n} seat open',
  '{n} tournaments': '{n} tournament', '{n} lives': '{n} life', '{n} legs each': '{n} leg each', '{n} cards are due': '{n} card is due', '{n} points from the cards left in hand': '{n} point from the cards left in hand', '{n} daily challenges done': '{n} daily challenge done',
};
export function t(text: string, vars?: Vars): string {
  const lang = settings.get().language;
  if (vars?.n === 1 && ONE[text]) text = ONE[text]!;
  let out = text;
  if (lang !== 'en') {
    const d = DICT[lang] ?? {};
    if (d[text] !== undefined) out = d[text];
    else { const nums: string[] = [], key = text.replace(/\d+(?:,\d{3})*/g, (n) => { nums.push(n); return '#'; }); if (nums.length && d[key] !== undefined) out = d[key].replace(/#/g, () => nums.shift() ?? ''); }
  }
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : out;
}
/** Re-renders the caller when the language changes. */
export const useT = () => { useSettings(); return t; };
export const fmtDate = (v: string | number, time = false) => new Date(v).toLocaleString(settings.get().language, time ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
export const fmtTime = (msec: number) => { const s = Math.max(0, Math.round(msec / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
