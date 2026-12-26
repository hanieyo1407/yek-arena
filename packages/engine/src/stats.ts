import type { Color } from './cards.ts';

/** Per-player counters. Every field adds up, so rounds merge into matches and matches into careers. */
export interface Stats {
  turns: number; cardsPlayed: number; actions: number; wilds: number;
  drawn: number; penalty: number;
  unoCalls: number; unoCaught: number; catches: number;
  challengesWon: number; challengesLost: number; jumpIns: number;
  red: number; blue: number; green: number; yellow: number;
}
export const emptyStats = (): Stats => ({
  turns: 0, cardsPlayed: 0, actions: 0, wilds: 0, drawn: 0, penalty: 0, unoCalls: 0, unoCaught: 0, catches: 0,
  challengesWon: 0, challengesLost: 0, jumpIns: 0, red: 0, blue: 0, green: 0, yellow: 0,
});
export function addStats(into: Stats, from: Stats): Stats {
  for (const k of Object.keys(into) as (keyof Stats)[]) into[k] += from[k];
  return into;
}
export const colorStat = (c: Color): keyof Stats => c;
