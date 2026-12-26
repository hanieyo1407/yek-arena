import type { BotLevel } from './ai.ts';
import { COLORS } from './cards.ts';
import { normalizeMatchConfig, type MatchConfig, type MatchResult, type PlayerResult } from './match.ts';
import { levelInfo, type Career } from './progression.ts';
import { pick, randInt, seededRand } from './rng.ts';
import type { Rules } from './rules.ts';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

/** Anything a condition can look at, all measured by the host during the match. */
export type Metric = keyof PlayerResult['stats'] | 'won' | 'rounds' | 'roundsWon' | 'seconds' | 'opponents' | 'startCards' | 'bestColor' | 'place';
export interface Condition { metric: Metric; op: '>=' | '<=' | '=='; value: number }

/**
 * match   every condition must hold in a single match; `count` such matches complete it
 * streak  as above, but the matches must be consecutive
 * sum     add one metric up over matches that satisfy the conditions
 */
export type Goal = { kind: 'match'; count: number } | { kind: 'streak'; count: number } | { kind: 'sum'; metric: Metric; count: number };

export interface Challenge {
  id: string; family: string; name: string; text: string; difficulty: Difficulty;
  requires: { level: number };
  setup: { bots: number; botLevel: BotLevel; extraCards: number; config: MatchConfig };
  conditions: Condition[]; goal: Goal; reward: { xp: number }; daily?: string;
}
export interface ChallengeProgress { id: string; progress: number; attempts: number; completedAt: number | null }

interface Tier { v: number; n?: number; bots?: number; bot?: BotLevel; extra?: number }
interface Family {
  id: string; name: string; text: (t: Tier) => string; tiers: [Tier, Tier, Tier, Tier];
  rules?: Partial<Rules>; format?: { rounds: number };
  conditions: (t: Tier) => Condition[]; goal: (t: Tier) => Goal;
}
const won: Condition = { metric: 'won', op: '==', value: 1 };
const plural = (n: number, w: string) => (n === 1 ? `1 ${w}` : `${n} ${w}s`);
const wins = (n = 1): Goal => ({ kind: 'match', count: n });

/** Adding a challenge means adding a row here: nothing else in the project knows them individually. */
const FAMILIES: Family[] = [
  { id: 'quick', name: 'Quick Victory', text: (t) => `Win a match in ${plural(t.v, 'turn')} or fewer of your own.`,
    tiers: [{ v: 16 }, { v: 12, bots: 2 }, { v: 10, bots: 3, bot: 'hard' }, { v: 8, bots: 3, bot: 'expert' }],
    conditions: (t) => [won, { metric: 'turns', op: '<=', value: t.v }], goal: () => wins() },
  { id: 'uno', name: 'YEK! Master', text: (t) => `Call YEK! ${plural(t.v, 'time')}. Counts across matches.`,
    tiers: [{ v: 3 }, { v: 8, bots: 2 }, { v: 15, bots: 3, bot: 'hard' }, { v: 30, bots: 3, bot: 'expert' }],
    conditions: () => [], goal: (t) => ({ kind: 'sum', metric: 'unoCalls', count: t.v }) },
  { id: 'strategist', name: 'Card Strategist', text: (t) => `Win ${plural(t.n!, 'match').replace('matchs', 'matches')} while playing at least ${t.v} action cards in each.`,
    tiers: [{ v: 2, n: 1 }, { v: 3, n: 2, bots: 2 }, { v: 4, n: 2, bots: 3, bot: 'hard' }, { v: 5, n: 3, bots: 3, bot: 'expert' }],
    conditions: (t) => [won, { metric: 'actions', op: '>=', value: t.v }], goal: (t) => wins(t.n) },
  { id: 'comeback', name: 'Comeback', text: (t) => `Win after being dealt ${t.v} more cards than everyone else.`,
    tiers: [{ v: 2, extra: 2 }, { v: 4, extra: 4 }, { v: 5, extra: 5, bots: 2, bot: 'hard' }, { v: 7, extra: 7, bots: 2, bot: 'expert' }],
    conditions: (t) => [won, { metric: 'startCards', op: '>=', value: 7 + t.v }], goal: () => wins() },
  { id: 'streak', name: 'Winning Streak', text: (t) => `Win ${t.v} matches in a row.`,
    tiers: [{ v: 2 }, { v: 3 }, { v: 4, bots: 1, bot: 'hard' }, { v: 5, bots: 1, bot: 'expert' }],
    conditions: () => [won], goal: (t) => ({ kind: 'streak', count: t.v }) },
  { id: 'speed', name: 'Speed Run', text: (t) => `Win a match in under ${t.v} seconds.`,
    tiers: [{ v: 180 }, { v: 120 }, { v: 90, bots: 2, bot: 'hard' }, { v: 60, bots: 2, bot: 'expert' }], rules: { handSize: 5, turnSeconds: 10 },
    conditions: (t) => [won, { metric: 'seconds', op: '<=', value: t.v }], goal: () => wins() },
  { id: 'survivor', name: 'Survivor', text: (t) => `Win against ${t.v} opponents at once.`,
    tiers: [{ v: 3, bots: 3, bot: 'easy' }, { v: 5, bots: 5 }, { v: 7, bots: 7, bot: 'hard' }, { v: 9, bots: 9, bot: 'expert' }],
    conditions: (t) => [won, { metric: 'opponents', op: '>=', value: t.v }], goal: () => wins() },
  { id: 'perfect', name: 'Perfect Round', text: (t) => `Win ${t.v === 1 ? 'a match' : `${t.v} matches`} without taking a single penalty card.`,
    tiers: [{ v: 1 }, { v: 2, bots: 2 }, { v: 2, bots: 3, bot: 'hard' }, { v: 3, bots: 3, bot: 'expert' }],
    conditions: () => [won, { metric: 'penalty', op: '==', value: 0 }], goal: (t) => wins(t.v) },
  { id: 'colour', name: 'Colour Specialist', text: (t) => `Win a match in which you play at least ${t.v} cards of one colour.`,
    tiers: [{ v: 3 }, { v: 4 }, { v: 5, bots: 2, bot: 'hard' }, { v: 6, bots: 2, bot: 'expert' }],
    conditions: (t) => [won, { metric: 'bestColor', op: '>=', value: t.v }], goal: () => wins() },
];
const TIER_BOT: BotLevel[] = ['easy', 'medium', 'hard', 'expert'], TIER_XP = [60, 140, 280, 500], TIER_LEVEL = [1, 2, 5, 8];

export const CHALLENGES: Challenge[] = FAMILIES.flatMap((f) => f.tiers.map((t, i): Challenge => ({
  id: `${f.id}-${DIFFICULTIES[i]}`, family: f.id, name: f.name, text: f.text(t), difficulty: DIFFICULTIES[i]!, requires: { level: TIER_LEVEL[i]! },
  setup: { bots: t.bots ?? 1, botLevel: t.bot ?? TIER_BOT[i]!, extraCards: t.extra ?? 0, config: normalizeMatchConfig({ format: 'classic', rules: f.rules, target: { kind: 'rounds', n: f.format?.rounds ?? 1 } }) },
  conditions: f.conditions(t), goal: f.goal(t), reward: { xp: TIER_XP[i]! },
})));

/** One objective per UTC day, the same for everybody because the date is the seed. */
export function dailyChallenge(day: string): Challenge {
  const r = seededRand(`daily:${day}`), tier = randInt(r, 3), bots = 1 + randInt(r, 3);
  const color = pick(r, COLORS);
  const [text, conditions] = pick(r, [
    [`Win while playing at least ${2 + tier} ${color} cards.`, [won, { metric: color, op: '>=', value: 2 + tier }]],
    [`Win while playing at least ${1 + Math.ceil(tier / 2)} wild card${tier ? 's' : ''}.`, [won, { metric: 'wilds', op: '>=', value: 1 + Math.ceil(tier / 2) }]],
    [`Win while drawing no more than ${8 - tier * 2} cards.`, [won, { metric: 'drawn', op: '<=', value: 8 - tier * 2 }]],
    [`Win and call YEK! yourself.`, [won, { metric: 'unoCalls', op: '>=', value: 1 }]],
    [`Win without taking a penalty card.`, [won, { metric: 'penalty', op: '==', value: 0 }]],
  ] as [string, Condition[]][]);
  const rules = pick(r, [{}, { stacking: 'same' as const }, { sevenZero: true }, { handSize: 5 }, { drawUntilPlayable: true }]);
  return {
    id: `daily-${day}`, family: 'daily', name: 'Daily Challenge', text, difficulty: DIFFICULTIES[tier]!, requires: { level: 1 }, daily: day,
    setup: { bots, botLevel: TIER_BOT[tier]!, extraCards: 0, config: normalizeMatchConfig({ format: 'classic', rules, target: { kind: 'rounds', n: 1 } }) },
    conditions, goal: wins(), reward: { xp: 100 + tier * 50 },
  };
}
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export function findChallenge(id: string, now: number): Challenge | undefined {
  return id.startsWith('daily-') ? (id === `daily-${utcDay(now)}` ? dailyChallenge(utcDay(now)) : undefined) : CHALLENGES.find((c) => c.id === id);
}
export const canEnter = (ch: Challenge, career: Career) => levelInfo(career.xp).level >= ch.requires.level;

export function metricOf(m: Metric, p: PlayerResult, r: MatchResult): number {
  switch (m) {
    case 'won': return p.won ? 1 : 0;
    case 'rounds': return r.rounds;
    case 'seconds': return r.durationMs / 1000;
    case 'bestColor': return Math.max(...COLORS.map((c) => p.stats[c]));
    case 'roundsWon': case 'opponents': case 'startCards': case 'place': return p[m];
    default: return p.stats[m];
  }
}
export const meets = (cond: Condition, p: PlayerResult, r: MatchResult) => {
  const v = metricOf(cond.metric, p, r);
  return cond.op === '>=' ? v >= cond.value : cond.op === '<=' ? v <= cond.value : v === cond.value;
};
export const newProgress = (id: string): ChallengeProgress => ({ id, progress: 0, attempts: 0, completedAt: null });

/** Feeds one finished match into a challenge. Pure: returns the new progress. */
export function advanceChallenge(ch: Challenge, prev: ChallengeProgress, r: MatchResult, pid: string, now: number): { progress: ChallengeProgress; completed: boolean } {
  const p = r.players.find((x) => x.pid === pid);
  if (!p || prev.completedAt) return { progress: prev, completed: false };
  const ok = ch.conditions.every((c) => meets(c, p, r));
  let value = prev.progress;
  if (ch.goal.kind === 'sum') value += ok ? metricOf(ch.goal.metric, p, r) : 0;
  else if (ch.goal.kind === 'streak') value = ok ? value + 1 : 0;
  else value += ok ? 1 : 0;
  const completed = value >= ch.goal.count;
  return { progress: { ...prev, attempts: prev.attempts + 1, progress: Math.min(value, ch.goal.count), completedAt: completed ? now : null }, completed };
}
