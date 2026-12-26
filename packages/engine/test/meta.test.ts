import { describe, expect, it } from 'vitest';
import {
  advanceChallenge, applyResult, Bot, CHALLENGES, createBracket, createMatch, dailyChallenge, emptyCareer, expected, isReal, levelInfo, lineup, matchResult, newProgress, normalizeMatchConfig, places,
  playMove, rateMatch, readyMatches, redact, reportMatch, seededRand, startRound, table, viewFor, type BotLevel, type GameEvent, type Match, type MatchConfig, type MatchResult, type PlayerResult, emptyStats,
} from '../src/index.ts';

/** Plays a whole match with bots that only ever see views and redacted events. */
export function botMatch(levels: BotLevel[], cfg: Partial<MatchConfig>, seed: string, sides?: number[], extra?: number[]): Match {
  const rand = seededRand(seed), pids = levels.map((_, i) => `b${i}`);
  const m = createMatch('m', pids.map((pid, i) => ({ pid, side: sides?.[i] ?? i, extraCards: extra?.[i] ?? 0 })), normalizeMatchConfig(cfg), 0, rand);
  const bots = new Map(pids.map((p, i) => [p, new Bot(p, levels[i]!, seededRand(seed + p))]));
  const tell = (ev: GameEvent[]) => bots.forEach((b, p) => b.observe(ev.map((e) => redact(e, p))));
  for (let g = 0; m.status !== 'over' && g < 60; g++) {
    tell(startRound(m, rand));
    for (let i = 0; m.status === 'round' && i < 3000; i++) {
      let acted = false;
      for (const [p, b] of bots) { const v = viewFor(m, p), mv = b.react(v); if (mv) { tell(playMove(m, p, mv, rand, i * 1000)); acted = true; break; } }
      if (acted) continue;
      const turn = m.round!.seats[m.round!.turn]!.pid;
      tell(playMove(m, turn, bots.get(turn)!.decide(viewFor(m, turn)), rand, i * 1000));
    }
  }
  expect(m.status).toBe('over');
  return m;
}

describe('match formats', () => {
  it('classic to 200 points', () => { const m = botMatch(['medium', 'medium', 'medium'], { target: { kind: 'points', n: 200 } }, 'a'); expect(m.sides[m.winner!]!.score).toBeGreaterThanOrEqual(200); expect(places(m)[m.winner!]).toBe(1); });
  it('teams alternate seats and share the win', () => {
    const m = botMatch(['medium', 'medium', 'medium', 'medium', 'medium', 'medium'], {}, 't', [0, 0, 0, 1, 1, 1]);
    expect(m.players.map((p) => p.side)).toEqual([0, 1, 0, 1, 0, 1]);
    const r = matchResult(m); expect(r.players.filter((p) => p.won)).toHaveLength(3); expect(r.teamSize).toBe(3);
  });
  it('championship plays every game and pays league points', () => { const m = botMatch(['medium', 'medium', 'medium'], { format: 'championship', target: { kind: 'rounds', n: 4 } }, 'c'); expect(m.roundNo).toBeGreaterThanOrEqual(4); expect(m.sides.reduce((s, x) => s + x.score, 0)).toBe(m.roundNo * 4); });
  it('survival removes sides until one is left', () => { const m = botMatch(['medium', 'medium', 'medium', 'medium'], { format: 'survival', lives: 2 }, 's'); expect(m.sides.filter((s) => s.outAt === null)).toHaveLength(1); expect([...places(m)].sort()).toContain(1); });
  it('relay sends one member per team each leg', () => {
    const m = botMatch(['medium', 'medium', 'medium', 'medium'], { format: 'relay', laps: 2 }, 'r', [0, 0, 1, 1]);
    expect(m.roundNo).toBeGreaterThanOrEqual(4); expect(m.history.every((h) => h.hands.length === 2)).toBe(true); expect(lineup(m, 1).map((p) => p.pid)).toEqual(['b0', 'b2']); expect(lineup(m, 2).map((p) => p.pid)).toEqual(['b1', 'b3']);
  });
  it('refuses uneven teams', () => expect(() => createMatch('x', [{ pid: 'a', side: 0 }, { pid: 'b', side: 0 }, { pid: 'c', side: 1 }], normalizeMatchConfig({}), 0, seededRand(1))).toThrow());
});

describe('AI', () => {
  it('never receives a hidden card', () => {
    const rand = seededRand('leak'), m = createMatch('m', ['a', 'b', 'c'].map((pid, side) => ({ pid, side })), normalizeMatchConfig({}), 0, rand);
    const deal = startRound(m, rand), json = JSON.stringify(viewFor(m, 'a'));
    for (const s of m.round!.seats.filter((x) => x.pid !== 'a')) for (const c of s.hand) expect(json).not.toContain(`"id":${c.id},`);
    expect(JSON.stringify(viewFor(m, null).hand)).toBe('[]'); expect(deal.length).toBeGreaterThan(0);
    expect(redact({ e: 'draw', pid: 'b', n: 1, why: 'turn', cards: [{ id: 1, c: 'red', k: 'num', n: 1 }] }, 'a')).toEqual({ e: 'draw', pid: 'b', n: 1, why: 'turn' });
  });
  const rate = (a: BotLevel, b: BotLevel, n: number) => { let w = 0; for (let i = 0; i < n; i++) { const m = botMatch(i % 2 ? [a, b] : [b, a], {}, `${a}${b}${i}`); if (m.winner === (i % 2 ? 0 : 1)) w++; } return w / n; };
  it('each level is stronger than Easy, and Expert beats Medium', () => {
    const med = rate('medium', 'easy', 600), hard = rate('hard', 'easy', 600), exp = rate('expert', 'easy', 80), em = rate('expert', 'medium', 150);
    console.log({ mediumVsEasy: med, hardVsEasy: hard, expertVsEasy: exp, expertVsMedium: em });
    expect(med).toBeGreaterThan(0.53); expect(hard).toBeGreaterThan(0.54); expect(exp).toBeGreaterThan(0.56); expect(em).toBeGreaterThan(0.5);
  }, 180_000);
  it('Expert decides fast enough for a phone', () => {
    const t = performance.now(); let n = 0; for (let i = 0; i < 5; i++) { const m = botMatch(['expert', 'expert', 'expert', 'expert'], {}, `p${i}`); n += m.players.reduce((s, p) => s + p.stats.turns, 0); }
    const ms = (performance.now() - t) / n; console.log(`expert: ${ms.toFixed(1)} ms per decision`); expect(ms).toBeLessThan(60);
  });
});

describe('tournaments', () => {
  const run = (format: 'single' | 'double' | 'robin', n: number, seed: string) => {
    const r = seededRand(seed), b = createBracket(format, Array.from({ length: n }, (_, i) => `e${i}`)); let played = 0;
    while (!b.done) { const m = readyMatches(b)[0]; if (!m) throw new Error(`${format} ${n} is stuck`); reportMatch(b, m.id, r() % 2 ? m.a! : m.b!, [r() % 200, r() % 200]); played++; }
    return { b, played };
  };
  it('single elimination plays n-1 matches for every size', () => { for (let n = 2; n <= 33; n++) { const { b, played } = run('single', n, `s${n}`); expect(played).toBe(n - 1); expect(new Set(b.ranking).size).toBe(n); expect(table(b)[0]!.lost).toBe(0); } });
  it('double elimination: everybody but the champion loses twice', () => {
    for (let n = 2; n <= 33; n++) { const { b, played } = run('double', n, `d${n}`); expect([2 * n - 2, 2 * n - 1]).toContain(played);
      const rows = table(b); expect(rows[0]!.lost).toBeLessThanOrEqual(1); expect(rows.slice(1).every((x) => x.lost === 2)).toBe(true); expect(b.ranking[0]).toBe(rows[0]!.id); }
  });
  it('round robin: everybody meets once', () => { for (let n = 2; n <= 12; n++) { const { b, played } = run('robin', n, `r${n}`); expect(played).toBe((n * (n - 1)) / 2); expect(b.matches.every(isReal)).toBe(true); } });
  it('keeps top seeds apart and rejects bad reports', () => {
    const b = createBracket('single', ['1', '2', '3', '4']); expect(b.matches.slice(0, 2).map((m) => [m.a, m.b])).toEqual([['1', '4'], ['2', '3']]);
    expect(() => reportMatch(b, 'W1-1', '2')).toThrow(); reportMatch(b, 'W1-1', '1'); expect(() => reportMatch(b, 'W1-1', '4')).toThrow();
  });
});

describe('rating and progression', () => {
  it('Elo is zero-sum between equals and rewards upsets', () => {
    expect(expected(1200, 1200)).toBe(0.5);
    const even = rateMatch([{ id: 'a', rating: 1200, games: 50, place: 1 }, { id: 'b', rating: 1200, games: 50, place: 2 }]); expect(even.a! + even.b!).toBe(0); expect(even.a).toBe(14);
    const upset = rateMatch([{ id: 'a', rating: 1000, games: 50, place: 1 }, { id: 'b', rating: 1600, games: 50, place: 2 }]); expect(upset.a).toBeGreaterThan(25);
  });
  it('converges to the true order of strength', () => {
    const r = seededRand('elo'), skill = [1000, 1200, 1400, 1600], rt = skill.map((_, i) => ({ id: String(i), rating: 1200, games: 0 }));
    for (let g = 0; g < 1500; g++) { const perf = skill.map((s, i) => ({ i, p: s + ((r() % 1000) - 500) })).sort((a, b) => b.p - a.p); const d = rateMatch(rt.map((x, i) => ({ ...x, place: perf.findIndex((q) => q.i === i) + 1 }))); rt.forEach((x) => { x.rating += d[x.id]!; x.games++; }); }
    expect([...rt].sort((a, b) => a.rating - b.rating).map((x) => x.id)).toEqual(['0', '1', '2', '3']);
  });
  it('levels and career totals', () => {
    expect(levelInfo(0)).toEqual({ level: 1, into: 0, need: 100 }); expect(levelInfo(250)).toEqual({ level: 3, into: 0, need: 200 });
    const m = botMatch(['medium', 'medium'], {}, 'car'), c = emptyCareer(), res = matchResult(m); applyResult(c, res, res.players.find((p) => p.won)!.pid, 1);
    expect(c).toMatchObject({ games: 1, wins: 1, streak: 1 }); expect(c.achievements).toContain('first-win');
  });
});

describe('challenges', () => {
  const res = (over: Partial<PlayerResult>, dur = 60_000): MatchResult => ({ matchId: 'm', format: 'classic', rounds: 1, durationMs: dur, sides: 2, teamSize: 1, players: [{ pid: 'me', side: 0, place: 1, won: true, roundsWon: 1, score: 0, stats: { ...emptyStats(), turns: 5 }, startCards: 7, opponents: 1, ...over }] });
  it('covers every family at every difficulty, configured rather than coded', () => { expect(CHALLENGES).toHaveLength(36); expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(36); expect(JSON.parse(JSON.stringify(CHALLENGES))).toEqual(CHALLENGES); });
  it('a streak resets on a loss, a sum accumulates', () => {
    const s = CHALLENGES.find((c) => c.id === 'streak-easy')!; let p = newProgress(s.id); const go = (won: boolean) => { const x = advanceChallenge(s, p, res({ won }), 'me', 1); p = x.progress; return x.completed; };
    expect([go(true), go(false), go(true), go(true)]).toEqual([false, false, false, true]); expect(p.attempts).toBe(4);
    const u = CHALLENGES.find((c) => c.id === 'uno-easy')!; let q = newProgress(u.id); for (let i = 0; i < 3; i++) q = advanceChallenge(u, q, res({ won: false, stats: { ...emptyStats(), unoCalls: 1 } }), 'me', 9).progress; expect(q.completedAt).toBe(9);
  });
  it('every challenge can really be completed by playing', () => {
    const missing: string[] = [];
    const days = Array.from({ length: 40 }, (_, i) => dailyChallenge(`2026-01-${String(i + 1).padStart(2, '0')}`));
    for (const ch of [...CHALLENGES, ...days]) {
      let done = false;
      for (let i = 0; i < 400 && !done; i++) {
        const m = botMatch(['hard', ...Array<BotLevel>(ch.setup.bots).fill('medium')], ch.setup.config, `${ch.id}${i}`, undefined, [ch.setup.extraCards]);
        m.endedAt = m.players[0]!.stats.turns * ch.setup.bots * 1500; // paced like a real table
        const one = { ...ch, goal: ch.goal.kind === 'sum' ? { ...ch.goal, count: 1 } : { ...ch.goal, count: 1 } };
        done = advanceChallenge(one, newProgress(ch.id), matchResult(m), 'b0', 1).completed;
      }
      if (!done) missing.push(ch.id);
    }
    expect(missing).toEqual([]);
  });
});
