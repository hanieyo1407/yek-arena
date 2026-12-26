import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COSMETICS, type CosmeticKind } from '@yek/engine';
import { describe, expect, it } from 'vitest';
import { AVATARS } from '../src/ui/avatars.tsx';

const read = (f: string) => readFileSync(join(import.meta.dirname, '../src', f), 'utf8');
/** The first-level keys of an object of drawings, one to a line in the source. */
const keys = (file: string, name: string) => { const s = read(file), at = s.indexOf(`const ${name}:`); expect(at).toBeGreaterThan(-1); return [...s.slice(at, s.indexOf('\n};', at)).matchAll(/^ {2}(\w+): </gm)].map((m) => m[1]!).sort(); };
const ids = (kind: CosmeticKind, but = '') => COSMETICS.filter((c) => c.kind === kind && c.id !== but).map((c) => c.id).sort();

/** Something a player earns must exist, and nothing drawn may be impossible to earn. */
describe('cosmetics', () => {
  it('have a drawing for every avatar, card back and frame', () => {
    expect([...AVATARS].sort()).toEqual(ids('avatar')); expect(keys('ui/card.tsx', 'BACKS')).toEqual(ids('back')); expect(keys('ui/avatars.tsx', 'FRAME')).toEqual(ids('frame', 'plain'));
  });
  it('have colours for every table', () => { // Arena is the look of the whole app, so it has no rule of its own.
    expect([...read('styles.css').matchAll(/^\[data-table='(\w+)'\]/gm)].map((m) => m[1]!).sort()).toEqual(ids('table', 'arena'));
    const bar = /TABLE_BG[^{]+\{([^}]+)\}/.exec(read('lib/settings.ts'))![1]!; expect([...bar.matchAll(/(\w+):/g)].map((m) => m[1]!).sort()).toEqual(ids('table'));
  });
});
