import { shuffle, type Rand } from './rng.ts';

export type TourneyFormat = 'single' | 'double' | 'robin';
export interface Entrant { id: string; name: string; members: string[]; teamId?: string }
type Slot = string | null; // entrant id, 'BYE', or null while unknown
export const BYE = 'BYE';

export interface BracketMatch {
  id: string; stage: 'W' | 'L' | 'F' | 'R'; round: number; order: number;
  a: Slot; b: Slot; winner: string | null; score: [number, number] | null; walkover: boolean;
  winTo: { m: string; slot: 'a' | 'b' } | null; loseTo: { m: string; slot: 'a' | 'b' } | null;
}
export interface Bracket { format: TourneyFormat; entrants: string[]; matches: BracketMatch[]; done: boolean; ranking: string[] }

const mk = (id: string, stage: BracketMatch['stage'], round: number, order: number): BracketMatch =>
  ({ id, stage, round, order, a: null, b: null, winner: null, score: null, walkover: false, winTo: null, loseTo: null });

/** Seed order that keeps the strongest entrants apart until the late rounds: 1v8, 4v5, 2v7, 3v6. */
export function seedOrder(size: number): number[] {
  let o = [1];
  while (o.length < size) { const n = o.length * 2 + 1; o = o.flatMap((s) => [s, n - s]); }
  return o;
}

export function createBracket(format: TourneyFormat, entrants: string[], rand?: Rand): Bracket {
  if (entrants.length < 2) throw new Error('A tournament needs at least two entrants');
  const seeds = rand ? shuffle([...entrants], rand) : [...entrants];
  const b: Bracket = { format, entrants: seeds, matches: format === 'robin' ? robin(seeds) : elimination(seeds, format === 'double'), done: false, ranking: [] };
  settle(b);
  return b;
}

function robin(ids: string[]): BracketMatch[] {
  const ring = ids.length % 2 ? [...ids, BYE] : [...ids], n = ring.length, out: BracketMatch[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i]!, b = ring[n - 1 - i]!;
      if (a === BYE || b === BYE) continue;
      out.push({ ...mk(`R${r + 1}-${i + 1}`, 'R', r + 1, i), a: r % 2 && i === 0 ? b : a, b: r % 2 && i === 0 ? a : b });
    }
    ring.splice(1, 0, ring.pop()!);
  }
  return out;
}

function elimination(ids: string[], double: boolean): BracketMatch[] {
  let size = 2; while (size < ids.length) size *= 2;
  const k = Math.log2(size), all: BracketMatch[] = [], W: BracketMatch[][] = [], L: BracketMatch[][] = [];
  for (let r = 1; r <= k; r++) W.push(Array.from({ length: size >> r }, (_, i) => mk(`W${r}-${i + 1}`, 'W', r, i)));
  const order = seedOrder(size);
  W[0]!.forEach((m, i) => { m.a = ids[order[i * 2]! - 1] ?? BYE; m.b = ids[order[i * 2 + 1]! - 1] ?? BYE; });
  for (let r = 0; r < k - 1; r++) W[r]!.forEach((m, i) => { m.winTo = { m: W[r + 1]![i >> 1]!.id, slot: i % 2 ? 'b' : 'a' }; });
  all.push(...W.flat());
  if (!double) return all;
  for (let r = 1; r <= 2 * (k - 1); r++) L.push(Array.from({ length: size >> (Math.ceil(r / 2) + 1) }, (_, i) => mk(`L${r}-${i + 1}`, 'L', r, i)));
  const f1 = mk('F1', 'F', 1, 0), f2 = mk('F2', 'F', 2, 0);
  W[k - 1]![0]!.winTo = { m: 'F1', slot: 'a' };
  if (!L.length) W[0]![0]!.loseTo = { m: 'F1', slot: 'b' };
  else {
    W[0]!.forEach((m, i) => { m.loseTo = { m: L[0]![i >> 1]!.id, slot: i % 2 ? 'b' : 'a' }; });
    // Drop-ins arrive in reverse order in alternate rounds so early opponents do not meet again at once.
    for (let r = 1; r < k; r++) W[r]!.forEach((m, i) => { const list = L[2 * r - 1]!; m.loseTo = { m: list[r % 2 ? list.length - 1 - i : i]!.id, slot: 'b' }; });
    L.forEach((list, r) => list.forEach((m, i) => {
      const next = L[r + 1];
      m.winTo = !next ? { m: 'F1', slot: 'b' } : next.length === list.length ? { m: next[i]!.id, slot: 'a' } : { m: next[i >> 1]!.id, slot: i % 2 ? 'b' : 'a' };
    }));
  }
  return [...all, ...L.flat(), f1, f2];
}

const get = (b: Bracket, id: string) => b.matches.find((m) => m.id === id)!;
function push(b: Bracket, m: BracketMatch, winner: string, loser: string) {
  if (m.winTo) get(b, m.winTo.m)[m.winTo.slot] = winner;
  if (m.loseTo) get(b, m.loseTo.m)[m.loseTo.slot] = loser;
}

/** Resolves byes until nothing changes, then checks whether the tournament is finished. */
function settle(b: Bracket) {
  for (let moved = true; moved;) {
    moved = false;
    for (const m of b.matches) if (m.winner === null && m.a && m.b && (m.a === BYE || m.b === BYE)) {
      m.winner = m.a === BYE ? m.b : m.a; m.walkover = true; moved = true;
      push(b, m, m.winner, BYE);
    }
  }
  if (b.format === 'double') {
    const f1 = get(b, 'F1'), f2 = get(b, 'F2');
    if (f1.winner && f1.winner === f1.b && !f2.a) { f2.a = f1.a; f2.b = f1.b; } // both finalists now have one loss
    b.done = !!f1.winner && (f1.winner === f1.a || !!f2.winner);
  } else b.done = b.matches.every((m) => m.winner !== null);
  if (b.done) b.ranking = table(b).map((r) => r.id);
}

export const isReal = (m: BracketMatch) => m.a !== BYE && m.b !== BYE;

/** Matches that can start now. In a round robin nobody is asked to play two matches at once. */
export function readyMatches(b: Bracket): BracketMatch[] {
  const busy = new Set<string>(), out: BracketMatch[] = [];
  for (const m of b.matches) {
    if (m.winner !== null || !m.a || !m.b || !isReal(m)) continue;
    if (!busy.has(m.a) && !busy.has(m.b)) out.push(m);
    busy.add(m.a); busy.add(m.b);
  }
  return out;
}

export function reportMatch(b: Bracket, matchId: string, winner: string, score: [number, number] | null = null, walkover = false): void {
  const m = b.matches.find((x) => x.id === matchId);
  if (!m) throw new Error('No such match');
  if (m.winner !== null) throw new Error('That match already has a result');
  if (!m.a || !m.b || (winner !== m.a && winner !== m.b)) throw new Error('The winner must be one of the two entrants');
  m.winner = winner; m.score = score; m.walkover = walkover;
  push(b, m, winner, winner === m.a ? m.b : m.a);
  settle(b);
}

export interface TableRow { id: string; played: number; won: number; lost: number; diff: number; points: number }
/** Current standings, best first. */
export function table(b: Bracket): TableRow[] {
  const rows = new Map(b.entrants.map((id) => [id, { id, played: 0, won: 0, lost: 0, diff: 0, points: 0 } as TableRow]));
  const lastLoss = new Map<string, number>();
  b.matches.forEach((m) => {
    if (!m.winner || !m.a || !m.b || !isReal(m)) return;
    const loser = m.winner === m.a ? m.b : m.a, w = rows.get(m.winner)!, l = rows.get(loser)!, d = m.score ? Math.abs(m.score[0] - m.score[1]) : 0;
    w.played++; w.won++; w.points += 3; w.diff += d; l.played++; l.lost++; l.diff -= d;
    lastLoss.set(loser, m.stage === 'F' ? 1000 + m.round : m.stage === 'L' || b.format === 'single' ? m.round : lastLoss.get(loser) ?? 0);
  });
  const h2h = (x: string, y: string) => { const m = b.matches.find((q) => q.winner && ((q.a === x && q.b === y) || (q.a === y && q.b === x))); return m ? (m.winner === x ? -1 : 1) : 0; };
  const seed = (id: string) => b.entrants.indexOf(id);
  const list = [...rows.values()];
  if (b.format === 'robin') return list.sort((x, y) => y.points - x.points || y.diff - x.diff || h2h(x.id, y.id) || seed(x.id) - seed(y.id));
  const maxLoss = b.format === 'double' ? 2 : 1;
  const alive = (r: TableRow) => (r.lost < maxLoss ? 1 : 0);
  const champ = b.done ? (b.format === 'single' ? b.matches[b.matches.length - 1]!.winner : get(b, 'F2').winner ?? get(b, 'F1').winner) : null;
  return list.sort((x, y) => (y.id === champ ? 1 : 0) - (x.id === champ ? 1 : 0) || alive(y) - alive(x)
    || (lastLoss.get(y.id) ?? 0) - (lastLoss.get(x.id) ?? 0) || y.won - x.won || seed(x.id) - seed(y.id));
}
