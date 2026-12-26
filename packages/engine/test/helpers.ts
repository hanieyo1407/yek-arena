import { applyMove, buildDeck, createRound, normalizeRules, seededRand, type Card, type Color, type Kind, type Round, type Rules } from '../src/index.ts';
let next = 5000;
export const card = (c: Color | null, k: Kind | number): Card => typeof k === 'number' ? { id: next++, c, k: 'num', n: k } : { id: next++, c, k, n: -1 };
/** A round with exactly the hands given; seat 0 is on turn. */
export function setup(hands: Card[][], top: Card, rules: Partial<Rules> = {}, sides?: number[]): Round {
  const { round } = createRound(hands.map((_, i) => ({ pid: `p${i}`, side: sides?.[i] ?? i })), normalizeRules(rules), seededRand(1));
  round.seats.forEach((s, i) => { s.hand = hands[i]!; });
  Object.assign(round, { turn: 0, dir: 1, color: top.c, discard: [top], draw: buildDeck().map((c) => ({ ...c, id: c.id + 20000 })), pending: 0, phase: 'turn', drawnId: null });
  return round;
}
export const rand = seededRand('test');
export const play = (r: Round, seat: number, c: Card, extra: object = {}) => applyMove(r, `p${seat}`, { t: 'play', card: c.id, ...extra }, rand);
