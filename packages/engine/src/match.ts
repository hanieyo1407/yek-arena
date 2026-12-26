import { handPoints, type Card } from './cards.ts';
import { randInt, type Rand } from './rng.ts';
import { applyMove, createRound, type GameEvent, type Move, type Round } from './round.ts';
import { normalizeRules, type Rules } from './rules.ts';
import { addStats, emptyStats, type Stats } from './stats.ts';

/**
 * classic       winning side scores the cards left in rival hands, until the target is reached
 * championship  fixed number of games, league points by finishing order
 * survival      each round the heaviest rival side loses a life; last side standing wins
 * relay         one member per side plays each leg and the points add up for the side
 */
export type Format = 'classic' | 'championship' | 'survival' | 'relay';
export const FORMATS: Record<Format, { label: string; blurb: string }> = {
  classic: { label: 'Elimination', blurb: 'The side that goes out scores every card left in rival hands. First to the target wins.' },
  championship: { label: 'Championship', blurb: 'A fixed number of games. Sides earn league points by finishing order in each one.' },
  survival: { label: 'Survival', blurb: 'After each round the rival side holding the most points loses a life. Last side standing wins.' },
  relay: { label: 'Relay', blurb: 'One member per team plays each leg. Points from every leg add up for the team.' },
};

export interface MatchConfig {
  format: Format; rules: Rules;
  /** `rounds`: play this many. `points`: play until a side reaches the score. Used by classic and championship. */
  target: { kind: 'rounds' | 'points'; n: number };
  lives: number;
  /** How many legs each team member plays in a relay. */
  laps: number;
}
export function normalizeMatchConfig(c: { format?: unknown; rules?: Partial<Rules>; target?: { kind?: unknown; n?: unknown }; lives?: unknown; laps?: unknown }): MatchConfig {
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);
  const format: Format = typeof c.format === 'string' && c.format in FORMATS ? (c.format as Format) : 'classic';
  const kind = c.target?.kind === 'points' && format === 'classic' ? 'points' : 'rounds';
  const dflt = format === 'championship' ? 3 : 1;
  return {
    format, rules: normalizeRules(c.rules), lives: num(c.lives, 1, 5, 2), laps: num(c.laps, 1, 3, 1),
    target: { kind, n: kind === 'points' ? num(c.target?.n, 50, 1000, 500) : num(c.target?.n, 1, 15, dflt) },
  };
}

export interface MatchPlayer { pid: string; side: number; stats: Stats; roundsWon: number; extraCards: number }
export interface Side { idx: number; score: number; cardPoints: number; roundsWon: number; lives: number; outAt: number | null }
export interface RoundSummary { no: number; winner: string; side: number; points: number; lost: number[]; /** Nobody went out: the deck was spent and the lightest hand won. */ blocked?: boolean; hands: { pid: string; points: number; cards: number }[] }
export interface Match {
  id: string; cfg: MatchConfig; players: MatchPlayer[]; sides: Side[];
  roundNo: number; dealer: number; round: Round | null;
  status: 'ready' | 'round' | 'between' | 'over';
  winner: number | null; history: RoundSummary[]; startedAt: number; endedAt: number | null;
}

export interface MatchEntrant { pid: string; side: number; extraCards?: number }

export function createMatch(id: string, entrants: MatchEntrant[], cfg: MatchConfig, now: number, rand: Rand): Match {
  const sideIds = [...new Set(entrants.map((e) => e.side))].sort((a, b) => a - b);
  if (entrants.length < 2 || entrants.length > 10 || sideIds.length < 2) throw new Error('A match needs 2 to 10 players on at least two sides');
  const bySide = sideIds.map((s) => entrants.filter((e) => e.side === s));
  if (new Set(bySide.map((l) => l.length)).size !== 1) throw new Error('Every side needs the same number of players');
  // Seat members of different sides alternately so no team ever acts twice in a row.
  const players: MatchPlayer[] = [];
  for (let m = 0; m < bySide[0]!.length; m++) for (const [i, list] of bySide.entries())
    players.push({ pid: list[m]!.pid, side: i, stats: emptyStats(), roundsWon: 0, extraCards: list[m]!.extraCards ?? 0 });
  return {
    id, cfg, players, sides: sideIds.map((_, idx) => ({ idx, score: 0, cardPoints: 0, roundsWon: 0, lives: cfg.lives, outAt: null })),
    roundNo: 0, dealer: randInt(rand, players.length), round: null, status: 'ready', winner: null, history: [], startedAt: now, endedAt: null,
  };
}

/** Who plays the next round: everybody, or one member per side in a relay. Sides without lives sit out. */
export function lineup(m: Match, roundNo = m.roundNo + 1): MatchPlayer[] {
  const alive = m.players.filter((p) => m.sides[p.side]!.outAt === null);
  if (m.cfg.format !== 'relay') return alive;
  return m.sides.map((s) => { const list = alive.filter((p) => p.side === s.idx); return list[(roundNo - 1) % list.length]!; });
}
export const relayLegs = (m: Match) => (m.players.length / m.sides.length) * m.cfg.laps;

export function startRound(m: Match, rand: Rand): GameEvent[] {
  if (m.status !== 'ready' && m.status !== 'between') throw new Error('A round cannot start now');
  const players = lineup(m);
  m.roundNo++;
  const { round, events } = createRound(players, m.cfg.rules, rand, (m.dealer + m.roundNo) % players.length);
  m.round = round; m.status = 'round';
  return events;
}

export function playMove(m: Match, pid: string, move: Move, rand: Rand, now: number): GameEvent[] {
  if (!m.round || m.status !== 'round') throw new Error('No round is in progress');
  const ev = applyMove(m.round, pid, move, rand);
  if (m.round.phase === 'over') settleRound(m, now);
  return ev;
}

function settleRound(m: Match, now: number) {
  const r = m.round!, win = r.seats[r.winner!]!;
  const points = (side: number) => r.seats.filter((s) => s.side === side).reduce((a, s) => a + handPoints(s.hand), 0);
  const playing = [...new Set(r.seats.map((s) => s.side))];
  for (const s of r.seats) addStats(m.players.find((p) => p.pid === s.pid)!.stats, s.stats);
  m.players.find((p) => p.pid === win.pid)!.roundsWon++;
  const ws = m.sides[win.side]!; ws.roundsWon++;
  const gained = playing.filter((s) => s !== win.side).reduce((a, s) => a + points(s), 0);
  ws.cardPoints += gained;
  const lost: number[] = [];
  if (m.cfg.format === 'championship') {
    const order = [win.side, ...playing.filter((s) => s !== win.side).sort((a, b) => points(a) - points(b))];
    order.forEach((s, i) => { m.sides[s]!.score += playing.length - 1 - i + (i === 0 ? 1 : 0); });
  } else if (m.cfg.format === 'survival') {
    const rivals = playing.filter((s) => s !== win.side), max = Math.max(...rivals.map(points));
    for (const s of rivals) if (points(s) === max) {
      const side = m.sides[s]!; side.lives--; lost.push(s);
      if (side.lives <= 0) side.outAt = m.roundNo;
    }
    ws.score += gained;
  } else ws.score += gained;
  m.history.push({
    no: m.roundNo, winner: win.pid, side: win.side, points: gained, lost, blocked: win.hand.length > 0,
    hands: r.seats.map((s) => ({ pid: s.pid, points: handPoints(s.hand), cards: s.hand.length })),
  });
  m.winner = decide(m);
  m.status = m.winner === null ? 'between' : 'over';
  if (m.winner !== null) m.endedAt = now;
}

function decide(m: Match): number | null {
  const { format, target } = m.cfg;
  if (format === 'survival') { const alive = m.sides.filter((s) => s.outAt === null); return alive.length === 1 ? alive[0]!.idx : null; }
  const done = format === 'relay' ? m.roundNo >= relayLegs(m)
    : target.kind === 'points' ? m.sides.some((s) => s.score >= target.n) : m.roundNo >= target.n;
  if (!done) return null;
  const [a, b] = standings(m);
  // A complete tie is settled by another round.
  return cmpSide(a!, b!) === 0 ? null : a!.idx;
}
/** Later elimination first (still in counts as latest), then score, rounds won and card points. */
const LAST = Number.MAX_SAFE_INTEGER;
const cmpSide = (a: Side, b: Side) =>
  (b.outAt ?? LAST) - (a.outAt ?? LAST) || b.score - a.score || b.roundsWon - a.roundsWon || b.cardPoints - a.cardPoints;
export const standings = (m: Match): Side[] => [...m.sides].sort(cmpSide);

/** 1-based finishing position per side; tied sides share a place. */
export function places(m: Match): number[] {
  const order = standings(m), out: number[] = [];
  order.forEach((s, i) => {
    const prev = order[i - 1];
    out[s.idx] = prev && cmpSide(prev, s) === 0 && s.idx !== m.winner && prev.idx !== m.winner ? out[prev.idx]! : i + 1;
  });
  return out;
}

export interface PlayerResult { pid: string; side: number; place: number; won: boolean; roundsWon: number; score: number; stats: Stats; startCards: number; opponents: number }
export interface MatchResult { matchId: string; format: Format; rounds: number; durationMs: number; sides: number; teamSize: number; players: PlayerResult[] }

export function matchResult(m: Match): MatchResult {
  const pl = places(m), teamSize = m.players.length / m.sides.length;
  return {
    matchId: m.id, format: m.cfg.format, rounds: m.roundNo, durationMs: (m.endedAt ?? m.startedAt) - m.startedAt, sides: m.sides.length, teamSize,
    players: m.players.map((p) => ({
      pid: p.pid, side: p.side, place: pl[p.side]!, won: p.side === m.winner, roundsWon: p.roundsWon, score: m.sides[p.side]!.score, stats: p.stats,
      startCards: m.cfg.rules.handSize + p.extraCards, opponents: m.players.length - teamSize,
    })),
  };
}
export type RevealedHands = Record<string, Card[]>;
