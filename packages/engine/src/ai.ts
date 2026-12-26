import { buildDeck, COLORS, faceKey, handPoints, isDraw, isWild, type Card, type Color } from './cards.ts';
import { pick, randFloat, randInt, seededRand, shuffle, type Rand } from './rng.ts';
import { applyMove, decksFor, playableCards, type GameEvent, type Move, type Round, type Seat } from './round.ts';
import { emptyStats } from './stats.ts';
import type { GameView } from './view.ts';

export type BotLevel = 'easy' | 'medium' | 'hard' | 'expert';
export const BOT_LEVELS: BotLevel[] = ['easy', 'medium', 'hard', 'expert'];

/**
 * A computer player. It is only ever given a GameView and redacted events, the same data a human
 * client receives, so it has no way to look at hidden cards.
 */
export class Bot {
  /** Public discards since the last reshuffle. */
  private seen = new Map<string, number>();
  /** Colours a rival could not play when they last drew. */
  private voids = new Map<string, Set<Color>>();
  private color: Color | null = null;
  constructor(public pid: string, public level: BotLevel, private rand: Rand) {}

  observe(events: GameEvent[]) {
    for (const ev of events) {
      if (ev.e === 'deal') { this.seen.clear(); this.voids.clear(); this.note(ev.top); this.color = ev.top.c; }
      else if (ev.e === 'play') { this.note(ev.card); this.color = ev.color; if (ev.card.c) this.voids.get(ev.pid)?.delete(ev.card.c); }
      else if (ev.e === 'reshuffle') this.seen.clear();
      else if (ev.e === 'draw' && ev.pid !== this.pid) this.voids.set(ev.pid, new Set(ev.why === 'turn' && this.color ? [this.color] : []));
      else if (ev.e === 'swap' || ev.e === 'rotate') this.voids.clear();
    }
  }
  private note(card: Card) { const k = faceKey(card); this.seen.set(k, (this.seen.get(k) ?? 0) + 1); }

  /** Called when it is this bot's turn. */
  decide(view: GameView): Move {
    const options = view.hand.filter((c) => view.playable.includes(c.id));
    if (view.phase === 'challenge') {
      const stack = options.find((c) => isDraw(c));
      if (stack && this.level !== 'easy') return this.toPlay(view, stack);
      return this.shouldChallenge(view) ? { t: 'challenge' } : { t: 'accept' };
    }
    if (!options.length) return view.phase === 'drawn' ? { t: 'pass' } : { t: 'draw' };
    if (this.level === 'easy') return this.toPlay(view, pick(this.rand, options));
    if (this.level === 'expert' && options.length > 1 && view.phase === 'turn' && view.pending === 0) return this.search(view, options);
    let best = options[0]!, top = -Infinity;
    for (const c of options) { const s = this.score(view, c) + randFloat(this.rand) * 0.5; if (s > top) { top = s; best = c; } }
    return this.toPlay(view, best);
  }

  /** Out-of-turn reactions: make a forgotten YEK! call, catch somebody, or jump in. Returns null to stay quiet. */
  react(view: GameView): Move | null {
    const alert = { easy: 0.25, medium: 0.55, hard: 0.85, expert: 0.95 }[this.level];
    const me = view.players.find((p) => p.pid === this.pid);
    if (me?.vulnerable) return { t: 'uno' };
    const target = view.players.find((p) => p.vulnerable && p.side !== me?.side);
    if (target && randFloat(this.rand) < alert) return { t: 'catch', target: target.pid };
    if (view.turn !== this.pid && view.playable.length && randFloat(this.rand) < alert) {
      return this.toPlay(view, view.hand.find((c) => c.id === view.playable[0])!);
    }
    return null;
  }

  private toPlay(view: GameView, card: Card, color?: Color): Move {
    const remembers = { easy: 0.6, medium: 0.88, hard: 0.98, expert: 1 }[this.level];
    const move: Move = { t: 'play', card: card.id };
    if (isWild(card)) move.color = color ?? this.bestColor(view, card);
    if (view.hand.length === 2) move.uno = randFloat(this.rand) < remembers;
    if (view.rules.sevenZero && card.k === 'num' && card.n === 7) move.target = this.swapTarget(view);
    return move;
  }

  private bestColor(view: GameView, played: Card): Color {
    if (this.level === 'easy') return pick(this.rand, COLORS);
    const next = this.next(view);
    const score = (c: Color) => view.hand.reduce((s, h) => s + (h.id !== played.id && h.c === c ? 1 + (h.k === 'num' ? 0 : 0.3) : 0), 0)
      + (this.level !== 'medium' && next && this.voids.get(next.pid)?.has(c) ? 0.8 : 0);
    return [...COLORS].sort((a, b) => score(b) - score(a))[0]!;
  }
  private rivals(view: GameView) { const me = view.players.find((p) => p.pid === this.pid)!; return view.players.filter((p) => p.inRound && p.side !== me.side); }
  private next(view: GameView) {
    const ring = view.players.filter((p) => p.inRound), i = ring.findIndex((p) => p.pid === this.pid), n = ring.length;
    return ring[(((i + view.dir) % n) + n) % n];
  }
  private swapTarget(view: GameView): string {
    const list = [...this.rivals(view)].sort((a, b) => a.count - b.count);
    return (this.level === 'easy' ? pick(this.rand, list) : list[0]!).pid;
  }

  private score(view: GameView, card: Card): number {
    const next = this.next(view), me = view.players.find((p) => p.pid === this.pid)!;
    const nextIsRival = next?.side !== me.side, danger = nextIsRival && next ? Math.max(0, 4 - next.count) : 0;
    const lowest = Math.min(...this.rivals(view).map((p) => p.count));
    const keep = view.hand.filter((c) => c.id !== card.id), color = card.c;
    let s = color ? keep.filter((c) => c.c === color).length * 0.8 : 0;
    if (card.k === 'num') s += 2 + card.n * (lowest <= 3 ? 0.35 : 0.12);
    if (card.k === 'skip' || card.k === 'reverse') s += nextIsRival ? 1.5 + danger * 1.6 : -2;
    if (card.k === 'draw2') s += nextIsRival ? 1.8 + danger * 2.2 : -5;
    if (card.k === 'wild') s += -3 + (lowest <= 2 ? 3 : 0) + (keep.length <= 2 ? 1 : 0);
    if (card.k === 'wild4') s += -4 + danger * 3 + (lowest <= 2 ? 2 : 0) - (view.hand.some((c) => c.c && c.c === view.color) && view.rules.challengeWild4 ? 4 : 0);
    if (view.rules.sevenZero && card.k === 'num' && card.n === 7) s += (view.hand.length - 1 - lowest) * 1.5;
    if (this.level !== 'medium') {
      // Colour control: prefer colours the next rival has shown they lack.
      if (color && next && nextIsRival && this.voids.get(next.pid)?.has(color)) s += 1.5;
      // Shed heavy cards once somebody is close to going out.
      if (lowest <= 3) s += handPoints([card]) * 0.04;
    }
    return s;
  }

  private shouldChallenge(view: GameView): boolean {
    if (this.level === 'easy') return randFloat(this.rand) < 0.15;
    const by = view.players.find((p) => p.pid === view.w4By);
    if (!by) return false;
    // The colour in force before the wild is the one on the card beneath it.
    const before = view.recent[view.recent.length - 2]?.c ?? null;
    if (before && this.voids.get(by.pid)?.has(before)) return false;
    // Chance that a hand of this size (plus the wild itself) held at least one card of that colour.
    const pBluff = 1 - Math.pow(0.77, by.count);
    const prior = this.level === 'medium' ? 0.35 : 0.5;
    // Lose 6 cards when wrong instead of 4; win a free turn and 4 cards on them when right.
    return randFloat(this.rand) < Math.max(0, pBluff * prior * 1.6 - 0.35);
  }

  /** Expert: deal the unseen cards at random many times over and play each option out. */
  private search(view: GameView, options: Card[]): Move {
    const faces = new Map<string, Card>();
    for (const c of options) faces.set(faceKey(c), c);
    const candidates: Move[] = [];
    for (const c of faces.values()) {
      if (isWild(c)) for (const col of COLORS) { if (view.hand.some((h) => h.c === col)) candidates.push(this.toPlay(view, c, col)); }
      else candidates.push(this.toPlay(view, c));
    }
    if (!candidates.length) return this.toPlay(view, options[0]!);
    if (candidates.length === 1) return candidates[0]!;
    const budget = Math.min(320, candidates.length * 48), sim = seededRand(this.rand());
    const total = candidates.map(() => 0), me = view.players.find((p) => p.pid === this.pid)!.side;
    const prior = candidates.map((m) => this.score(view, view.hand.find((c) => c.id === (m as { card: number }).card)!));
    let runs = 0;
    while (runs * candidates.length < budget) {
      const world = this.sample(view, sim);
      candidates.forEach((m, i) => { total[i]! += rollout(structuredClone(world), this.pid, me, { ...m, uno: true } as Move, sim); });
      runs++;
    }
    let best = 0, top = -Infinity;
    candidates.forEach((_, i) => { const v = total[i]! / runs + prior[i]! * 0.012; if (v > top) { top = v; best = i; } });
    return candidates[best]!;
  }

  /** Builds one possible full game state consistent with everything this bot has seen. */
  private sample(view: GameView, rand: Rand): Round {
    const ring = view.players.filter((p) => p.inRound), left = new Map(this.seen);
    for (const c of view.hand) left.set(faceKey(c), (left.get(faceKey(c)) ?? 0) + 1);
    const total = ring.reduce((s, p) => s + p.count, 0) + view.drawCount;
    const deck = buildDeck(total > 108 ? 2 : decksFor(ring.length, view.rules.handSize));
    const pool: Card[] = [];
    for (const c of deck) { const k = faceKey(c), n = left.get(k) ?? 0; if (n > 0) left.set(k, n - 1); else pool.push({ ...c, id: 1000 + c.id }); }
    shuffle(pool, rand);
    const seats: Seat[] = ring.map((p) => {
      if (p.pid === this.pid) return { pid: p.pid, side: p.side, hand: [...view.hand], uno: true, vulnerable: false, stats: emptyStats() };
      const hand: Card[] = [], bad = this.voids.get(p.pid);
      for (let i = 0; i < p.count; i++) {
        let c = pool.pop(); if (!c) break;
        if (bad && c.c && bad.has(c.c) && pool.length && randInt(rand, 5) > 0) { const j = randInt(rand, pool.length); const alt = pool[j]!; pool[j] = c; c = alt; }
        hand.push(c);
      }
      return { pid: p.pid, side: p.side, hand, uno: true, vulnerable: false, stats: emptyStats() };
    });
    return {
      v: 1, rules: { ...view.rules, challengeWild4: false, unoPenalty: 0 }, seats, turn: seats.findIndex((s) => s.pid === this.pid), dir: view.dir, color: view.color,
      draw: pool, discard: [view.top!], pending: view.pending, phase: 'turn', drawnId: null, w4: null, winner: null, stall: 0, dry: 0,
    };
  }
}

function rollout(r: Round, pid: string, side: number, first: Move, rand: Rand): number {
  // The sample ignores wild-four legality, so an option may be refused there: treat it as neutral.
  try { applyMove(r, pid, first, rand); } catch { return 0; }
  for (let i = 0; i < 70 && r.phase !== 'over'; i++) {
    const seat = r.turn, s = r.seats[seat]!, opts = playableCards(r, seat);
    if (!opts.length) { applyMove(r, s.pid, r.phase === 'drawn' ? { t: 'pass' } : { t: 'draw' }, rand); continue; }
    const colored = opts.filter((c) => !isWild(c)), card = pick(rand, colored.length ? colored : opts);
    const counts = COLORS.map((c) => s.hand.filter((h) => h.c === c).length);
    applyMove(r, s.pid, { t: 'play', card: card.id, color: COLORS[counts.indexOf(Math.max(...counts))]!, target: r.seats[(seat + 1) % r.seats.length]!.pid }, rand);
  }
  if (r.phase === 'over') return r.seats[r.winner!]!.side === side ? 1 : -0.4 - Math.min(0.6, handPoints(r.seats.find((s) => s.pid === pid)!.hand) / 250);
  const mine = Math.min(...r.seats.filter((s) => s.side === side).map((s) => s.hand.length)), theirs = Math.min(...r.seats.filter((s) => s.side !== side).map((s) => s.hand.length));
  return Math.max(-0.5, Math.min(0.5, (theirs - mine) * 0.1));
}
