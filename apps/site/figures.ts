/**
 * The figures of the game, read from its own code. Used when the website is built (`build.ts`) and by the tests, so that
 * every number on the website is a number the game really has. Nothing in this file is typed in by hand except the two
 * lists of names that exist in the game but are not counted anywhere (languages and platforms).
 */
import { ACHIEVEMENTS, BOT_LEVELS, CHALLENGES, COSMETICS, DIFFICULTIES, FORMATS, RULE_PRESETS, TIERS, START_RATING } from '@yek/engine';
import { QUEUES } from '@yek/net';
import type { Figures } from './src/lib/figures.ts';

/** The languages the game is written in (`apps/client/src/lib/i18n.ts`). */
export const LANGUAGES = ['English', 'Français', 'Português'];
/** The places the game runs in (`docs/PLATFORMS.md`). */
export const PLATFORMS = ['Windows', 'macOS', 'Linux', 'Android', 'iPhone and iPad', 'Browser'];

export function figures(): Figures {
  const count = (kind: string) => COSMETICS.filter((c) => c.kind === kind).length;
  return {
    players: '2–10', minPlayers: 2, maxPlayers: 10,
    formats: Object.values(FORMATS).map((f) => ({ label: f.label, blurb: f.blurb })),
    formatCount: Object.keys(FORMATS).length,
    botLevels: [...BOT_LEVELS], computerLevels: BOT_LEVELS.length,
    challenges: CHALLENGES.length, challengeDifficulties: DIFFICULTIES.length, dailyChallenge: true,
    achievements: ACHIEVEMENTS.length, cosmetics: COSMETICS.length,
    faces: count('avatar'), facesAtStart: COSMETICS.filter((c) => c.kind === 'avatar' && !c.achievement && c.level <= 1).length,
    backs: count('back'), tables: count('table'), frames: count('frame'),
    tiers: TIERS.map((t) => ({ name: t.name, min: t.min })),
    rulePresets: Object.values(RULE_PRESETS).map((r) => ({ label: r.label, blurb: r.blurb })),
    queues: QUEUES.map((q) => ({ id: q.id, label: q.label, players: q.players, teamSize: q.teamSize, ranked: q.ranked })),
    teamSizes: QUEUES.filter((q) => q.teamSize > 1).map((q) => q.teamSize),
    languages: [...LANGUAGES], platforms: [...PLATFORMS], startRating: START_RATING,
  };
}
