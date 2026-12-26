import type { MatchResult, PlayerResult } from './match.ts';
import { addStats, emptyStats, type Stats } from './stats.ts';

/** Career totals. Kept identically by the online server and by the offline profile on the device. */
export interface Career {
  xp: number; games: number; wins: number; losses: number; streak: number; bestStreak: number;
  teamGames: number; teamWins: number; tournaments: number; tournamentWins: number; challenges: number;
  perfectWins: number; fastestWinMs: number | null; totals: Stats; achievements: string[];
}
export const emptyCareer = (): Career => ({
  xp: 0, games: 0, wins: 0, losses: 0, streak: 0, bestStreak: 0, teamGames: 0, teamWins: 0, tournaments: 0, tournamentWins: 0,
  challenges: 0, perfectWins: 0, fastestWinMs: null, totals: emptyStats(), achievements: [],
});

/** XP needed to go from `level` to the next one. */
export const xpToNext = (level: number) => 100 + (level - 1) * 50;
export function levelInfo(xp: number): { level: number; into: number; need: number } {
  let level = 1, left = xp;
  while (left >= xpToNext(level) && level < 200) { left -= xpToNext(level); level++; }
  return { level, into: left, need: xpToNext(level) };
}

/** Matches against computer players pay less, so real opponents are always the better choice. */
export function xpForResult(p: PlayerResult, humans: number, forfeited = false): number {
  if (forfeited) return 0;
  const base = 20 + p.roundsWon * 10 + (p.won ? 40 + p.opponents * 5 : 0) + Math.min(20, p.stats.catches * 5 + p.stats.challengesWon * 5);
  return Math.round(base * (humans > 1 ? 1 : 0.5));
}

export interface Achievement { id: string; name: string; text: string; stat: string; goal: number }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-win', name: 'First blood', text: 'Win your first match', stat: 'wins', goal: 1 },
  { id: 'ten-wins', name: 'Regular', text: 'Win 10 matches', stat: 'wins', goal: 10 },
  { id: 'fifty-wins', name: 'Card shark', text: 'Win 50 matches', stat: 'wins', goal: 50 },
  { id: 'streak-3', name: 'On a roll', text: 'Win 3 matches in a row', stat: 'bestStreak', goal: 3 },
  { id: 'streak-7', name: 'Untouchable', text: 'Win 7 matches in a row', stat: 'bestStreak', goal: 7 },
  { id: 'uno-25', name: 'Loud and clear', text: 'Call YEK! 25 times', stat: 'totals.unoCalls', goal: 25 },
  { id: 'catch-10', name: 'Eagle eye', text: 'Catch 10 players who forgot to declare', stat: 'totals.catches', goal: 10 },
  { id: 'bluff-5', name: 'Lie detector', text: 'Win 5 Wild Draw Four challenges', stat: 'totals.challengesWon', goal: 5 },
  { id: 'jump-10', name: 'Quick hands', text: 'Jump in 10 times', stat: 'totals.jumpIns', goal: 10 },
  { id: 'perfect-3', name: 'Clean sheet', text: 'Win 3 matches without a penalty card', stat: 'perfectWins', goal: 3 },
  { id: 'team-10', name: 'Better together', text: 'Win 10 team matches', stat: 'teamWins', goal: 10 },
  { id: 'cup-1', name: 'Silverware', text: 'Win a tournament', stat: 'tournamentWins', goal: 1 },
  { id: 'challenge-10', name: 'Challenger', text: 'Complete 10 challenges', stat: 'challenges', goal: 10 },
  { id: 'cards-1000', name: 'Paper cuts', text: 'Play 1,000 cards', stat: 'totals.cardsPlayed', goal: 1000 },
];
export function careerStat(c: Career, path: string): number {
  const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], c);
  return typeof v === 'number' ? v : 0;
}
/** Adds any newly reached achievements and returns them. Each pays 50 XP. */
export function grantAchievements(c: Career): Achievement[] {
  const fresh = ACHIEVEMENTS.filter((a) => !c.achievements.includes(a.id) && careerStat(c, a.stat) >= a.goal);
  for (const a of fresh) { c.achievements.push(a.id); c.xp += 50; }
  return fresh;
}

export function applyResult(c: Career, result: MatchResult, pid: string, humans: number, forfeited = false): { xp: number; achievements: Achievement[] } {
  const p = result.players.find((x) => x.pid === pid);
  if (!p) return { xp: 0, achievements: [] };
  const won = p.won && !forfeited, xp = xpForResult(p, humans, forfeited);
  c.xp += xp; c.games++;
  if (won) {
    c.wins++; c.streak++; c.bestStreak = Math.max(c.bestStreak, c.streak);
    if (p.stats.penalty === 0) c.perfectWins++;
    c.fastestWinMs = c.fastestWinMs === null ? result.durationMs : Math.min(c.fastestWinMs, result.durationMs);
  } else { c.losses++; c.streak = 0; }
  if (result.teamSize > 1) { c.teamGames++; if (won) c.teamWins++; }
  addStats(c.totals, p.stats);
  return { xp, achievements: grantAchievements(c) };
}

/** Cosmetics only: nothing here touches gameplay. */
export type CosmeticKind = 'avatar' | 'back' | 'table' | 'frame';
export interface Cosmetic { kind: CosmeticKind; id: string; name: string; level: number; achievement?: string }
const c = (kind: CosmeticKind, id: string, name: string, level: number, achievement?: string): Cosmetic => ({ kind, id, name, level, ...(achievement ? { achievement } : {}) });
export const COSMETICS: Cosmetic[] = [
  c('avatar', 'fox', 'Fox', 1), c('avatar', 'owl', 'Owl', 1), c('avatar', 'cat', 'Cat', 1), c('avatar', 'bear', 'Bear', 1), c('avatar', 'frog', 'Frog', 1), c('avatar', 'rabbit', 'Rabbit', 1),
  c('avatar', 'panda', 'Panda', 2), c('avatar', 'lion', 'Lion', 4), c('avatar', 'penguin', 'Penguin', 6), c('avatar', 'robot', 'Robot', 8), c('avatar', 'hippo', 'Hippo', 10), c('avatar', 'dragon', 'Dragon', 1, 'cup-1'),
  c('back', 'arena', 'Arena', 1), c('back', 'rays', 'Rays', 2), c('back', 'weave', 'Weave', 3), c('back', 'shapes', 'Four suits', 5), c('back', 'waves', 'Lake', 7), c('back', 'crown', 'Crown', 1, 'streak-7'),
  c('table', 'arena', 'Arena', 1), c('table', 'felt', 'Felt', 1), c('table', 'slate', 'Slate', 1), c('table', 'claret', 'Claret', 3), c('table', 'walnut', 'Walnut', 5), c('table', 'midnight', 'Midnight', 7), c('table', 'sand', 'Lakeshore', 9),
  c('frame', 'plain', 'Plain', 1), c('frame', 'quad', 'Four colours', 3), c('frame', 'notch', 'Notched', 6), c('frame', 'laurel', 'Laurel', 1, 'ten-wins'), c('frame', 'star', 'Star', 1, 'fifty-wins'),
];
export const isUnlocked = (item: Cosmetic, career: Career) => (item.achievement ? career.achievements.includes(item.achievement) : levelInfo(career.xp).level >= item.level);
export const canUse = (kind: CosmeticKind, id: string, career: Career) => { const it = COSMETICS.find((x) => x.kind === kind && x.id === id); return !!it && isUnlocked(it, career); };
