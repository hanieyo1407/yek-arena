import { buildDeck, handPoints, isAction, isDraw, isWild, sameFace, type Card, type Color } from './cards.ts';
import { shuffle, type Rand } from './rng.ts';
import type { Rules } from './rules.ts';
import { emptyStats, type Stats } from './stats.ts';

export type Phase = 'turn' | 'drawn' | 'challenge' | 'over';

export interface Seat {
  pid: string; side: number; hand: Card[];
  /** The player has called YEK! for the current hand. The field keeps the name it has in saved games and on the wire. */
  uno: boolean;
  /** Holds one card undeclared and can still be caught. */
  vulnerable: boolean;
  stats: Stats;
}

/** The complete state of one round. Contains hidden cards: never send this to a client. */
export interface Round {
  /** Goes up by one with every accepted move. */
  v: number;
  rules: Rules; seats: Seat[]; turn: number; dir: 1 | -1;
  /** Null only while a wild opened the round: the first player may play anything. */
  color: Color | null;
  draw: Card[]; discard: Card[];
  /** Cards the player on turn must take unless they stack or challenge. */
  pending: number;
  phase: Phase; drawnId: number | null;
  w4: { by: number; legal: boolean } | null;
  winner: number | null;
  /** Consecutive turns in which nobody could draw or play. */
  stall: number;
  /** Consecutive moves made while every card but one or two sat in somebody's hand. */
  dry: number;
}

export type Move =
  | { t: 'play'; card: number; color?: Color; target?: string; uno?: boolean }
  | { t: 'draw' } | { t: 'pass' } | { t: 'uno' } | { t: 'catch'; target: string }
  | { t: 'challenge' } | { t: 'accept' };

export type DrawWhy = 'turn' | 'penalty' | 'uno' | 'challenge';
export type GameEvent =
  | { e: 'deal'; top: Card; first: string }
  | { e: 'play'; pid: string; card: Card; color: Color; jump: boolean }
  | { e: 'draw'; pid: string; n: number; why: DrawWhy; cards?: Card[] }
  | { e: 'skip'; pid: string } | { e: 'reverse'; dir: 1 | -1 } | { e: 'pass'; pid: string }
  | { e: 'uno'; pid: string } | { e: 'caught'; pid: string; by: string }
  | { e: 'challenge'; by: string; target: string; guilty: boolean }
  | { e: 'swap'; a: string; b: string } | { e: 'rotate'; dir: 1 | -1 }
  | { e: 'reshuffle' } | { e: 'win'; pid: string; blocked: boolean };

export class RuleError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'RuleError'; }
}
const fail = (code: string, msg: string): never => { throw new RuleError(code, msg); };

export interface SeatInit { pid: string; side: number; extraCards?: number }

/** Two decks once a single one would leave too few cards to draw from. */
export const decksFor = (players: number, handSize: number) => (players * handSize > 72 ? 2 : 1);

export function createRound(players: SeatInit[], rules: Rules, rand: Rand, dealer = 0): { round: Round; events: GameEvent[] } {
  if (players.length < 2 || players.length > 10) fail('PLAYERS', 'A round needs 2 to 10 players');
  if (new Set(players.map((p) => p.pid)).size !== players.length) fail('PLAYERS', 'Player ids must be unique');
  const need = players.reduce((s, p) => s + rules.handSize + (p.extraCards ?? 0), 0);
  const deck = shuffle(buildDeck(need > 72 ? 2 : 1), rand);
  const seats: Seat[] = players.map((p) => ({ pid: p.pid, side: p.side, hand: [], uno: false, vulnerable: false, stats: emptyStats() }));
  const n = seats.length;
  for (let c = 0; c < rules.handSize; c++) for (let i = 0; i < n; i++) seats[(dealer + 1 + i) % n]!.hand.push(deck.pop()!);
  players.forEach((p, i) => { for (let c = 0; c < (p.extraCards ?? 0); c++) seats[i]!.hand.push(deck.pop()!); });
  // A Wild Draw Four may not open a round: bury it and turn the next card.
  let top = deck.pop()!;
  while (top.k === 'wild4') { deck.unshift(top); top = deck.pop()!; }
  const r: Round = {
    v: 1, rules, seats, turn: (dealer + 1) % n, dir: 1, color: top.c, draw: deck, discard: [top],
    pending: 0, phase: 'turn', drawnId: null, w4: null, winner: null, stall: 0, dry: 0,
  };
  const events: GameEvent[] = [];
  const first = seats[r.turn]!;
  events.push({ e: 'deal', top, first: first.pid });
  if (top.k === 'skip') { events.push({ e: 'skip', pid: first.pid }); advance(r, 1); }
  else if (top.k === 'reverse') { r.dir = -1; r.turn = dealer % n; events.push({ e: 'reverse', dir: -1 }); }
  else if (top.k === 'draw2') {
    if (rules.stacking !== 'off') r.pending = 2;
    else { give(r, r.turn, 2, 'penalty', events, rand); events.push({ e: 'skip', pid: first.pid }); advance(r, 1); }
  }
  return { round: r, events };
}

const idx = (r: Round, steps: number, from = r.turn) => { const n = r.seats.length; return (((from + r.dir * steps) % n) + n) % n; };
function advance(r: Round, steps: number) { r.turn = idx(r, steps); r.phase = 'turn'; r.drawnId = null; r.w4 = null; }
export const topCard = (r: Round) => r.discard[r.discard.length - 1]!;

/** Moves up to `count` cards into a hand, recycling the discard pile if needed. */
function give(r: Round, seat: number, count: number, why: DrawWhy, events: GameEvent[], rand: Rand): Card[] {
  const s = r.seats[seat]!, got: Card[] = [];
  for (let i = 0; i < count; i++) {
    if (r.draw.length === 0) {
      if (r.discard.length <= 1) break;
      const top = r.discard.pop()!;
      r.draw = shuffle(r.discard, rand); r.discard = [top];
      events.push({ e: 'reshuffle' });
    }
    got.push(r.draw.pop()!);
  }
  s.hand.push(...got);
  if (got.length) { s.uno = false; s.vulnerable = false; }
  s.stats.drawn += got.length;
  if (why !== 'turn') s.stats.penalty += got.length;
  events.push({ e: 'draw', pid: s.pid, n: got.length, why, cards: got });
  return got;
}

const matches = (r: Round, card: Card) => {
  const top = topCard(r);
  return r.color === null || isWild(card) || card.c === r.color || (card.k === top.k && (card.k !== 'num' || card.n === top.n));
};
const holdsColor = (hand: Card[], color: Color | null) => color !== null && hand.some((c) => c.c === color);

/** Whether `seat` may play `card` right now. The only definition of legality in the project. */
export function canPlay(r: Round, seat: number, card: Card): boolean {
  if (r.phase === 'over') return false;
  if (seat !== r.turn) return r.rules.jumpIn && r.phase === 'turn' && r.pending === 0 && !isWild(card) && sameFace(card, topCard(r));
  if (r.phase === 'drawn') return card.id === r.drawnId && matches(r, card) && wild4Ok(r, seat, card);
  if (r.pending > 0) {
    if (r.rules.stacking === 'off' || !isDraw(card)) return false;
    return r.rules.stacking === 'mixed' || card.k === topCard(r).k;
  }
  return matches(r, card) && wild4Ok(r, seat, card);
}
const wild4Ok = (r: Round, seat: number, card: Card) =>
  card.k !== 'wild4' || r.rules.challengeWild4 || !holdsColor(r.seats[seat]!.hand, r.color);

export const playableCards = (r: Round, seat: number) => r.seats[seat]!.hand.filter((c) => canPlay(r, seat, c));

/** YEK! can be called early with two cards left, or late while still catchable. */
export function canUno(r: Round, seat: number): boolean {
  const s = r.seats[seat]!;
  if (r.phase === 'over' || r.rules.unoPenalty === 0 || s.uno) return false;
  return (s.hand.length === 1 && s.vulnerable) || (s.hand.length === 2 && r.turn === seat && playableCards(r, seat).length > 0);
}

/** Validates, then applies a move in place. Throws RuleError and changes nothing when the move is illegal. */
export function applyMove(r: Round, pid: string, move: Move, rand: Rand): GameEvent[] {
  const seat = r.seats.findIndex((s) => s.pid === pid);
  if (seat < 0) fail('NOT_PLAYING', 'You are not in this round');
  if (r.phase === 'over') fail('ROUND_OVER', 'The round is over');
  const s = r.seats[seat]!, ev: GameEvent[] = [];

  if (move.t === 'uno') {
    if (!canUno(r, seat)) fail('NO_UNO', 'You can only call YEK! when you are down to your last cards');
    s.uno = true; s.vulnerable = false; s.stats.unoCalls++;
    ev.push({ e: 'uno', pid }); r.v++;
    return ev;
  }
  if (move.t === 'catch') {
    const t = r.seats.findIndex((x) => x.pid === move.target);
    if (t < 0 || t === seat || !r.seats[t]!.vulnerable) fail('NO_CATCH', 'That player cannot be caught');
    ev.push({ e: 'caught', pid: move.target, by: pid });
    r.seats[t]!.stats.unoCaught++; s.stats.catches++;
    give(r, t, r.rules.unoPenalty, 'uno', ev, rand); r.v++;
    return ev;
  }
  if (move.t === 'play') { play(r, seat, move, ev, rand); checkDry(r, ev); return ev; }
  if (seat !== r.turn) fail('NOT_YOUR_TURN', 'It is not your turn');

  switch (move.t) {
    case 'draw': {
      if (r.phase === 'drawn') fail('ALREADY_DREW', 'You have already drawn this turn');
      if (r.phase === 'challenge' || r.pending > 0) { takePending(r, ev, rand); break; }
      if (r.rules.forcePlay && playableCards(r, seat).length) fail('MUST_PLAY', 'You hold a playable card and must play it');
      closeWindows(r, seat); s.stats.turns++;
      let got: Card | undefined, n = 0;
      const all: Card[] = [];
      do {
        const tmp: GameEvent[] = [];
        got = give(r, seat, 1, 'turn', tmp, rand)[0];
        for (const x of tmp) if (x.e === 'reshuffle') ev.push(x);
        if (got) { all.push(got); n++; }
      } while (got && r.rules.drawUntilPlayable && !canPlay(r, seat, got) && n < 40);
      ev.push({ e: 'draw', pid, n, why: 'turn', cards: all });
      r.stall = n === 0 ? r.stall + 1 : 0;
      if (got && r.rules.playDrawn && canPlay(r, seat, got)) { r.phase = 'drawn'; r.drawnId = got.id; }
      else if (r.stall >= r.seats.length) endBlocked(r, ev);
      else advance(r, 1);
      break;
    }
    case 'pass':
      if (r.phase !== 'drawn') fail('CANNOT_PASS', 'You can only pass after drawing');
      if (r.rules.forcePlay) fail('MUST_PLAY', 'You must play the card you drew');
      ev.push({ e: 'pass', pid }); advance(r, 1);
      break;
    case 'accept':
      if (r.phase !== 'challenge') fail('NO_CHALLENGE', 'There is nothing to accept');
      takePending(r, ev, rand);
      break;
    case 'challenge': {
      if (r.phase !== 'challenge' || !r.w4) fail('NO_CHALLENGE', 'There is nothing to challenge');
      const { by, legal } = r.w4!, offender = r.seats[by]!, owed = r.pending;
      closeWindows(r, seat); r.pending = 0;
      ev.push({ e: 'challenge', by: pid, target: offender.pid, guilty: !legal });
      if (legal) {
        s.stats.challengesLost++; s.stats.turns++;
        give(r, seat, owed + 2, 'challenge', ev, rand);
        ev.push({ e: 'skip', pid }); advance(r, 1);
      } else {
        s.stats.challengesWon++;
        give(r, by, owed, 'challenge', ev, rand);
        r.phase = 'turn'; r.w4 = null;
      }
      break;
    }
  }
  checkDry(r, ev);
  r.v++;
  return ev;
}

/**
 * With every card in somebody's hand, the same one or two can go round for ever: two equal Draw Twos under Jump-In did
 * so for 300,000 moves. Four laps like that end the round the way a blocked one ends.
 */
function checkDry(r: Round, ev: GameEvent[]) {
  if (r.phase === 'over') return;
  r.dry = r.draw.length + r.discard.length <= 3 ? (r.dry ?? 0) + 1 : 0;
  if (r.dry >= 4 * r.seats.length && r.phase === 'turn' && r.pending === 0) endBlocked(r, ev);
}

/** Once anybody else acts on their turn it is too late to catch the previous player. */
function closeWindows(r: Round, actor: number) { r.seats.forEach((x, i) => { if (i !== actor) x.vulnerable = false; }); }

function takePending(r: Round, ev: GameEvent[], rand: Rand) {
  const seat = r.turn, n = r.pending;
  closeWindows(r, seat); r.pending = 0; r.seats[seat]!.stats.turns++;
  give(r, seat, n, 'penalty', ev, rand);
  ev.push({ e: 'skip', pid: r.seats[seat]!.pid });
  advance(r, 1);
}

function play(r: Round, seat: number, move: Extract<Move, { t: 'play' }>, ev: GameEvent[], rand: Rand): GameEvent[] {
  const s = r.seats[seat]!, at = s.hand.findIndex((c) => c.id === move.card);
  if (at < 0) fail('NO_SUCH_CARD', 'You do not hold that card');
  const card = s.hand[at]!;
  if (!canPlay(r, seat, card)) fail(seat !== r.turn ? 'NOT_YOUR_TURN' : 'ILLEGAL_CARD', seat !== r.turn ? 'It is not your turn' : 'That card cannot be played now');
  const last = s.hand.length === 1;
  if (isWild(card) && !move.color && !last) fail('NEED_COLOR', 'Choose a colour for the wild card');
  const swaps = r.rules.sevenZero && card.k === 'num' && card.n === 7 && !last;
  const targetSeat = swaps ? r.seats.findIndex((x) => x.pid === move.target) : -1;
  if (swaps && (targetSeat < 0 || targetSeat === seat)) fail('NEED_TARGET', 'Choose a player to swap hands with');

  // Everything is validated: from here on the state changes.
  const jump = seat !== r.turn, afterDraw = r.phase === 'drawn';
  const legalW4 = r.pending > 0 || !holdsColor(s.hand, r.color);
  closeWindows(r, seat);
  if (jump) { r.turn = seat; s.stats.jumpIns++; }
  s.hand.splice(at, 1); r.discard.push(card);
  r.color = isWild(card) ? (move.color ?? r.color ?? 'red') : card.c;
  r.phase = 'turn'; r.drawnId = null; r.w4 = null; r.stall = 0; r.v++;
  if (!afterDraw) s.stats.turns++;
  s.stats.cardsPlayed++;
  if (isAction(card)) s.stats.actions++;
  if (isWild(card)) s.stats.wilds++; else s.stats[card.c!]++;
  ev.push({ e: 'play', pid: s.pid, card, color: r.color!, jump });

  if (last) {
    // A final draw card still hits the next player, and those cards count for scoring.
    const owed = r.pending + (card.k === 'draw2' ? 2 : card.k === 'wild4' ? 4 : 0);
    r.pending = 0; s.uno = false; s.vulnerable = false;
    if (owed) give(r, idx(r, 1), owed, 'penalty', ev, rand);
    r.phase = 'over'; r.winner = seat;
    ev.push({ e: 'win', pid: s.pid, blocked: false });
    return ev;
  }
  if (s.hand.length === 1) {
    if (r.rules.unoPenalty === 0 || s.uno) s.uno = true;
    else if (move.uno) { s.uno = true; s.stats.unoCalls++; ev.push({ e: 'uno', pid: s.pid }); }
    else s.vulnerable = true;
  } else s.uno = false;

  const nextPid = () => r.seats[idx(r, 1)]!.pid;
  switch (card.k) {
    case 'skip': ev.push({ e: 'skip', pid: nextPid() }); advance(r, 2); break;
    case 'reverse':
      r.dir = r.dir === 1 ? -1 : 1; ev.push({ e: 'reverse', dir: r.dir });
      if (r.seats.length === 2) { ev.push({ e: 'skip', pid: nextPid() }); advance(r, 2); } else advance(r, 1);
      break;
    case 'draw2':
      if (r.rules.stacking !== 'off') { r.pending += 2; advance(r, 1); }
      else { give(r, idx(r, 1), 2, 'penalty', ev, rand); ev.push({ e: 'skip', pid: nextPid() }); advance(r, 2); }
      break;
    case 'wild4':
      r.pending += 4;
      if (r.rules.challengeWild4) { advance(r, 1); r.phase = 'challenge'; r.w4 = { by: seat, legal: legalW4 }; }
      else if (r.rules.stacking !== 'off') advance(r, 1);
      else {
        const owed = r.pending; r.pending = 0;
        give(r, idx(r, 1), owed, 'penalty', ev, rand); ev.push({ e: 'skip', pid: nextPid() }); advance(r, 2);
      }
      break;
    case 'num':
      if (swaps) {
        const t = r.seats[targetSeat]!;
        [s.hand, t.hand] = [t.hand, s.hand]; settleAfterSwap(r);
        ev.push({ e: 'swap', a: s.pid, b: t.pid });
      } else if (r.rules.sevenZero && card.n === 0) {
        const hands = r.seats.map((x) => x.hand), n = r.seats.length;
        r.seats.forEach((_, i) => { r.seats[(((i + r.dir) % n) + n) % n]!.hand = hands[i]!; });
        settleAfterSwap(r); ev.push({ e: 'rotate', dir: r.dir });
      }
      advance(r, 1); break;
    default: advance(r, 1);
  }
  return ev;
}

/** Nobody is penalised for a one-card hand somebody else handed to them. */
function settleAfterSwap(r: Round) { for (const x of r.seats) { x.vulnerable = false; x.uno = x.hand.length === 1; } }

/** No cards left to draw and nobody can play: the lightest hand wins. */
function endBlocked(r: Round, ev: GameEvent[]) {
  const pts = r.seats.map((x) => handPoints(x.hand));
  r.winner = pts.indexOf(Math.min(...pts)); r.phase = 'over';
  ev.push({ e: 'win', pid: r.seats[r.winner]!.pid, blocked: true });
}

/** What the host plays for somebody whose time ran out. */
export function timeoutMove(r: Round): Move {
  if (r.phase === 'challenge') return { t: 'accept' };
  const hand = r.seats[r.turn]!.hand, others = r.seats.filter((_, i) => i !== r.turn);
  const forced = (card: Card): Move => ({ t: 'play', card: card.id, color: hand.find((c) => c.c)?.c ?? 'red', target: others[0]!.pid });
  if (r.phase === 'drawn') return r.rules.forcePlay ? forced(hand.find((c) => c.id === r.drawnId)!) : { t: 'pass' };
  if (r.rules.forcePlay && r.pending === 0) { const p = playableCards(r, r.turn)[0]; if (p) return forced(p); }
  return { t: 'draw' };
}
