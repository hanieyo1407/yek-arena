import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { key, texts } from './texts.ts';

const lines = readFileSync(join(import.meta.dirname, '../src/lib/translations.txt'), 'utf8').trim().split('\n').map((l) => l.split(' | ')), known = new Set(lines.map((l) => l[0]));
/** Names that stay the same everywhere, and words the app never shows. */
const SAME = new Set(['English', 'Français', 'Português', 'Notification']);
describe('translations', () => {
  it('cover every text the app can show', () => { expect(texts().filter((s) => !known.has(key(s)) && !SAME.has(s))).toEqual([]); });
  it('keep the comma after a number once', async () => {
    Object.assign(globalThis, { localStorage: { length: 0, key: () => null, getItem: () => null, setItem() {}, removeItem() {} }, matchMedia: () => ({ matches: false }), document: { documentElement: { dataset: {} } } });
    // Node >= 21 exposes navigator as a configurable getter-only global, so assignment throws; define it instead.
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en' }, configurable: true, writable: true });
    const { t } = await import('../src/lib/i18n.ts'), { settings } = await import('../src/lib/settings.ts'); settings.set({ language: 'fr' }); expect(t('2v2, 3v3, 4v4 or your own line-up.')).toBe('2c2, 3c3, 4c4 ou ta propre formule.');
  });
  it('are complete, unique and keep their placeholders', () => {
    expect(lines.filter((l) => l.length !== 3 || l.some((x) => !x.trim())).map((l) => l[0])).toEqual([]); expect(lines.length).toBe(known.size);
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(), nums = (s: string) => (s.match(/#/g) ?? []).length; expect(lines.filter(([en, fr, pt]) => holes(en!) !== holes(fr!) || holes(en!) !== holes(pt!) || (nums(en!) > 0 && (nums(en!) !== nums(fr!) || nums(en!) !== nums(pt!)))).map((l) => l[0])).toEqual([]);
  });
});
