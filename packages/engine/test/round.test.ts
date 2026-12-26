import { describe, expect, it } from 'vitest';
import { applyMove, buildDeck, canPlay, createRound, decksFor, DEFAULT_RULES, handPoints, normalizeRules, pick, playableCards, randInt, seededRand, shuffle, timeoutMove, type Move, type Round, type Rules } from '../src/index.ts';
import { card, play, rand, setup } from './helpers.ts';

const code = (f: () => unknown) => { try { f(); } catch (e) { return (e as { code: string }).code; } return 'no error'; };
const filler = () => [card('red', 1), card('blue', 2), card('green', 3)];

describe('deck and dealing', () => {
  it('has the standard 108 cards', () => {
    const d = buildDeck();
    expect(d).toHaveLength(108);
    expect(d.filter((c) => c.k === 'num' && c.n === 0)).toHaveLength(4);
    expect(d.filter((c) => c.c === 'red')).toHaveLength(25);
    expect(d.filter((c) => c.k === 'wild4')).toHaveLength(4);
    expect(handPoints(d)).toBe(4 * 90 + 24 * 20 + 8 * 50);
  });
  it('deals the configured hand size and never opens on a Wild Draw Four', () => {
    for (let i = 0; i < 300; i++) {
      const { round } = createRound(Array.from({ length: 10 }, (_, p) => ({ pid: `p${p}`, side: p })), normalizeRules({ handSize: 7, stacking: 'same' }), seededRand(i));
      expect(round.seats.every((s) => s.hand.length === 7)).toBe(true);
      expect(round.discard[0]!.k).not.toBe('wild4');
    }
  });
  it('shuffles without positional bias', () => {
    const r = seededRand('bias'), n = 6, runs = 30000, count = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let i = 0; i < runs; i++) shuffle([0, 1, 2, 3, 4, 5], r).forEach((v, pos) => count[v]![pos]!++);
    const e = runs / n, chi = count.flat().reduce((s, o) => s + (o - e) ** 2 / e, 0);
    expect(chi).toBeLessThan(52.6); // 25 degrees of freedom, p = 0.001
  });
  it('clamps untrusted rules', () => {
    expect(normalizeRules({ handSize: 999, turnSeconds: -4, stacking: 'evil' as never, jumpIn: 'yes' as never })).toEqual({ ...DEFAULT_RULES, handSize: 10, turnSeconds: 0 });
  });
});

describe('playing cards', () => {
  it('matches on colour, number, symbol or wild', () => {
    const r = setup([[card('red', 5), card('blue', 7), card('blue', 5), card(null, 'wild'), card('green', 'skip')], filler()], card('red', 7));
    expect(playableCards(r, 0).map((c) => c.n)).toEqual([5, 7, -1]);
  });
  it('rejects illegal moves and leaves the state untouched', () => {
    const bad = card('blue', 3), r = setup([[bad, card('red', 1), card(null, 'wild')], filler()], card('red', 7)), before = JSON.stringify(r);
    expect(code(() => play(r, 0, bad))).toBe('ILLEGAL_CARD');
    expect(code(() => play(r, 0, r.seats[0]!.hand[2]!))).toBe('NEED_COLOR');
    expect(code(() => play(r, 1, r.seats[1]!.hand[0]!))).toBe('NOT_YOUR_TURN');
    expect(code(() => play(r, 0, card('red', 9)))).toBe('NO_SUCH_CARD');
    expect(code(() => applyMove(r, 'p1', { t: 'draw' }, rand))).toBe('NOT_YOUR_TURN');
    expect(code(() => applyMove(r, 'p0', { t: 'pass' }, rand))).toBe('CANNOT_PASS');
    expect(code(() => applyMove(r, 'nobody', { t: 'draw' }, rand))).toBe('NOT_PLAYING');
    expect(JSON.stringify(r)).toBe(before);
  });
  it('skip, reverse and draw two', () => {
    const s = card('red', 'skip'), rv = card('red', 'reverse'), d = card('red', 'draw2');
    let r = setup([[s, ...filler()], filler(), filler()], card('red', 1)); play(r, 0, s); expect(r.turn).toBe(2);
    r = setup([[rv, ...filler()], filler(), filler()], card('red', 1)); play(r, 0, rv); expect([r.turn, r.dir]).toEqual([2, -1]);
    r = setup([[rv, ...filler()], filler()], card('red', 1)); play(r, 0, rv); expect(r.turn).toBe(0);
    r = setup([[d, ...filler()], filler(), filler()], card('red', 1)); play(r, 0, d);
    expect(r.seats[1]!.hand).toHaveLength(5); expect(r.turn).toBe(2); expect(r.seats[1]!.stats.penalty).toBe(2);
  });
  it('draws one and may play it, or draws until playable', () => {
    let r = setup([[card('blue', 3), card('blue', 4)], filler()], card('red', 7)); r.draw.push(card('red', 2));
    applyMove(r, 'p0', { t: 'draw' }, rand); expect(r.phase).toBe('drawn');
    expect(code(() => applyMove(r, 'p0', { t: 'draw' }, rand))).toBe('ALREADY_DREW');
    expect(canPlay(r, 0, r.seats[0]!.hand[0]!)).toBe(false);
    applyMove(r, 'p0', { t: 'pass' }, rand); expect(r.turn).toBe(1);
    r = setup([[card('blue', 3)], filler()], card('red', 7), { drawUntilPlayable: true }); r.draw.push(card('red', 9), card('green', 1), card('green', 2));
    applyMove(r, 'p0', { t: 'draw' }, rand); expect(r.seats[0]!.hand).toHaveLength(4); expect(r.phase).toBe('drawn');
  });
  it('recycles the discard pile when the draw pile runs out', () => {
    const r = setup([[card('blue', 3), card('blue', 4)], filler()], card('red', 7)); r.draw = []; r.discard = [card('green', 1), card('green', 2), card('red', 7)];
    const ev = applyMove(r, 'p0', { t: 'draw' }, rand);
    expect(ev.some((e) => e.e === 'reshuffle')).toBe(true); expect(r.discard).toHaveLength(1); expect(r.seats[0]!.hand).toHaveLength(3);
  });
  it('ends a blocked round for the lightest hand', () => {
    const r = setup([[card('blue', 3), card('blue', 9)], [card('green', 1), card('green', 2)]], card('red', 7)); r.draw = [];
    applyMove(r, 'p0', { t: 'draw' }, rand); const ev = applyMove(r, 'p1', { t: 'draw' }, rand);
    expect(r.phase).toBe('over'); expect(r.winner).toBe(1); expect(ev.at(-1)).toMatchObject({ e: 'win', blocked: true });
  });
  it('ends a round in which the same two cards go round for ever', () => {
    const held = (c: 'green' | 'blue') => [card(c, 1), card(c, 2), card(c, 3)], [a, b] = [card('red', 'draw2'), card('red', 'draw2')];
    const r = setup([[a, ...held('green')], [...held('blue'), card('blue', 4)], held('green')], b, { jumpIn: true }); r.draw = []; r.discard = [b];
    let n = 0; // Each Draw Two hands the other one to the next player, who jumps in with it.
    while (r.phase !== 'over' && n < 100) { const i = r.seats.findIndex((s) => s.hand.some((c) => c.k === 'draw2')), c = r.seats[i]!.hand.find((x) => x.k === 'draw2')!; applyMove(r, `p${i}`, { t: 'play', card: c.id }, rand); n++; }
    expect(r.phase).toBe('over'); expect(n).toBe(12); expect(r.seats[r.winner!]!.hand.length).toBeGreaterThan(0);
  });
});

describe('the YEK! call', () => {
  const two = () => setup([[card('red', 5), card('blue', 9)], filler(), filler()], card('red', 7));
  it('catches a player who forgot, only until somebody else acts', () => {
    let r = two(); play(r, 0, r.seats[0]!.hand[0]!); expect(r.seats[0]!.vulnerable).toBe(true);
    applyMove(r, 'p2', { t: 'catch', target: 'p0' }, rand); expect(r.seats[0]!.hand).toHaveLength(3);
    expect(code(() => applyMove(r, 'p1', { t: 'catch', target: 'p0' }, rand))).toBe('NO_CATCH');
    r = two(); play(r, 0, r.seats[0]!.hand[0]!); applyMove(r, 'p1', { t: 'draw' }, rand);
    expect(code(() => applyMove(r, 'p2', { t: 'catch', target: 'p0' }, rand))).toBe('NO_CATCH');
  });
  it('can be declared before, with, or just after the play', () => {
    let r = two(); applyMove(r, 'p0', { t: 'uno' }, rand); play(r, 0, r.seats[0]!.hand[0]!); expect(r.seats[0]).toMatchObject({ uno: true, vulnerable: false });
    r = two(); play(r, 0, r.seats[0]!.hand[0]!, { uno: true }); expect(r.seats[0]!.uno).toBe(true);
    r = two(); play(r, 0, r.seats[0]!.hand[0]!); applyMove(r, 'p0', { t: 'uno' }, rand); expect(r.seats[0]!.vulnerable).toBe(false);
    expect(r.seats[0]!.stats.unoCalls).toBe(1);
  });
  it('cannot be declared at random', () => { const r = setup([filler(), filler()], card('red', 7)); expect(code(() => applyMove(r, 'p0', { t: 'uno' }, rand))).toBe('NO_UNO'); });
});

describe('Wild Draw Four', () => {
  const w = () => card(null, 'wild4');
  it('punishes a bluff', () => {
    const c = w(), r = setup([[c, card('red', 1), card('blue', 2)], filler(), filler()], card('red', 7)); play(r, 0, c, { color: 'green' });
    expect(r.phase).toBe('challenge'); applyMove(r, 'p1', { t: 'challenge' }, rand);
    expect(r.seats[0]!.hand).toHaveLength(6); expect(r.turn).toBe(1); expect(r.phase).toBe('turn'); expect(r.seats[1]!.hand).toHaveLength(3);
  });
  it('punishes a wrong challenge with six', () => {
    const c = w(), r = setup([[c, card('green', 1), card('blue', 2)], filler(), filler()], card('red', 7)); play(r, 0, c, { color: 'green' });
    applyMove(r, 'p1', { t: 'challenge' }, rand); expect(r.seats[1]!.hand).toHaveLength(9); expect(r.turn).toBe(2);
  });
  it('can be accepted', () => {
    const c = w(), r = setup([[c, card('red', 1), card('blue', 2)], filler(), filler()], card('red', 7)); play(r, 0, c, { color: 'blue' });
    expect(code(() => play(r, 1, r.seats[1]!.hand[1]!))).toBe('ILLEGAL_CARD');
    applyMove(r, 'p1', { t: 'accept' }, rand); expect(r.seats[1]!.hand).toHaveLength(7); expect(r.turn).toBe(2); expect(r.color).toBe('blue');
  });
  it('is refused outright when challenges are off', () => {
    const c = w(), r = setup([[c, card('red', 1)], filler()], card('red', 7), { challengeWild4: false });
    expect(code(() => play(r, 0, c, { color: 'red' }))).toBe('ILLEGAL_CARD');
  });
});

describe('house rules', () => {
  it('stacks draw cards', () => {
    const a = card('red', 'draw2'), b = card('blue', 'draw2'), w = card(null, 'wild4');
    const r = setup([[a, ...filler()], [b, ...filler()], [w, ...filler()], filler()], card('red', 1), { stacking: 'mixed' });
    play(r, 0, a); expect(r.pending).toBe(2); expect(code(() => play(r, 1, r.seats[1]!.hand[1]!))).toBe('ILLEGAL_CARD');
    play(r, 1, b); play(r, 2, w, { color: 'green' }); expect(r.pending).toBe(8); expect(r.w4!.legal).toBe(true);
    applyMove(r, 'p3', { t: 'draw' }, rand); expect(r.seats[3]!.hand).toHaveLength(11); expect(r.turn).toBe(0);
    const r2 = setup([[a, ...filler()], [w, ...filler()]], card('red', 1), { stacking: 'same' }); play(r2, 0, a); expect(canPlay(r2, 1, w)).toBe(false);
  });
  it('Seven swaps and Zero rotates', () => {
    const s = card('red', 7), z = card('red', 0);
    let r = setup([[s, card('red', 1), card('red', 2)], filler(), [card('blue', 1)]], card('red', 5), { sevenZero: true });
    expect(code(() => play(r, 0, s))).toBe('NEED_TARGET'); play(r, 0, s, { target: 'p2' });
    expect(r.seats.map((x) => x.hand.length)).toEqual([1, 3, 2]); expect(r.seats[0]!.vulnerable).toBe(false);
    r = setup([[z, card('red', 1), card('red', 2)], filler(), [card('blue', 1)]], card('red', 5), { sevenZero: true }); play(r, 0, z);
    expect(r.seats.map((x) => x.hand.length)).toEqual([1, 2, 3]);
  });
  it('Jump-In needs an identical card and moves the turn', () => {
    const j = card('red', 5), near = card('blue', 5), r = setup([filler(), filler(), [j, near, ...filler()], filler()], card('red', 5), { jumpIn: true });
    expect(code(() => play(r, 2, near))).toBe('NOT_YOUR_TURN'); play(r, 2, j); expect(r.turn).toBe(3); expect(r.seats[2]!.stats.jumpIns).toBe(1);
  });
  it('Force play forbids drawing with a playable card', () => {
    const r = setup([[card('red', 1), card('blue', 1)], filler()], card('red', 5), { forcePlay: true }); expect(code(() => applyMove(r, 'p0', { t: 'draw' }, rand))).toBe('MUST_PLAY');
  });
});

describe('going out', () => {
  it('a final Draw Two still hits the next player', () => {
    const d = card('red', 'draw2'), r = setup([[d], filler(), filler()], card('red', 1)); const ev = play(r, 0, d);
    expect(r.phase).toBe('over'); expect(r.winner).toBe(0); expect(r.seats[1]!.hand).toHaveLength(5); expect(ev.at(-1)!.e).toBe('win');
    expect(code(() => applyMove(r, 'p1', { t: 'draw' }, rand))).toBe('ROUND_OVER');
  });
});

/** Any legal move, chosen at random. */
export function randomMove(r: Round, rng: () => number): { pid: string; move: Move } {
  const out = (seat: number, move: Move) => ({ pid: r.seats[seat]!.pid, move });
  for (let i = 0; i < r.seats.length; i++) if (r.seats[i]!.vulnerable && randInt(rng, 3) === 0) return out((i + 1) % r.seats.length, { t: 'catch', target: r.seats[i]!.pid });
  if (r.rules.jumpIn) for (let i = 0; i < r.seats.length; i++) { const p = i !== r.turn && playableCards(r, i)[0]; if (p) return out(i, { t: 'play', card: p.id, target: r.seats[(i + 1) % r.seats.length]!.pid }); }
  if (r.phase === 'challenge' && randInt(rng, 2)) return out(r.turn, { t: randInt(rng, 2) ? 'challenge' : 'accept' });
  const opts = playableCards(r, r.turn);
  if (!opts.length || (randInt(rng, 6) === 0 && !r.rules.forcePlay)) return out(r.turn, r.phase === 'drawn' ? { t: 'pass' } : r.phase === 'challenge' ? { t: 'accept' } : { t: 'draw' });
  return out(r.turn, { t: 'play', card: pick(rng, opts).id, color: pick(rng, ['red', 'blue', 'green', 'yellow'] as const), target: r.seats[(r.turn + 1) % r.seats.length]!.pid, uno: randInt(rng, 2) === 0 });
}

describe('fuzz', () => {
  it('2,000 random games under random rules always finish and never lose or copy a card', () => {
    const rng = seededRand('fuzz'); let moves = 0;
    for (let g = 0; g < 2000; g++) {
      const n = 2 + randInt(rng, 9);
      const rules: Rules = normalizeRules({ handSize: 3 + randInt(rng, 8), stacking: pick(rng, ['off', 'same', 'mixed'] as const), sevenZero: !!randInt(rng, 2), jumpIn: !!randInt(rng, 2), drawUntilPlayable: !!randInt(rng, 2), forcePlay: !!randInt(rng, 2), playDrawn: !!randInt(rng, 2), challengeWild4: !!randInt(rng, 2), unoPenalty: randInt(rng, 3) });
      const { round: r } = createRound(Array.from({ length: n }, (_, i) => ({ pid: `p${i}`, side: i })), rules, rng, g % n);
      const total = 108 * decksFor(n, rules.handSize);
      for (let i = 0; i < 30000 && r.phase !== 'over'; i++) {
        const { pid, move } = randInt(rng, 15) === 0 ? { pid: r.seats[r.turn]!.pid, move: timeoutMove(r) } : randomMove(r, rng), v = r.v;
        applyMove(r, pid, move, rng); moves++;
        expect(r.v).toBe(v + 1);
        const ids = [...r.draw, ...r.discard, ...r.seats.flatMap((s) => s.hand)].map((c) => c.id);
        if (ids.length !== total || new Set(ids).size !== total) throw new Error(`cards lost after ${JSON.stringify(move)}`);
      }
      expect(r.phase).toBe('over');
    }
    expect(moves).toBeGreaterThan(50_000);
  });
});
