import type { Person } from './protocol.ts';

export interface QueueMode { id: string; label: string; players: number; teamSize: number; ranked: boolean }
export const QUEUES: QueueMode[] = [
  { id: 'duel', label: 'Ranked duel', players: 2, teamSize: 1, ranked: true },
  { id: 'table', label: 'Ranked table of four', players: 4, teamSize: 1, ranked: true },
  { id: 'casual', label: 'Casual table of four', players: 4, teamSize: 1, ranked: false },
  { id: 'team2', label: 'Ranked 2v2', players: 4, teamSize: 2, ranked: true },
  { id: 'team3', label: 'Ranked 3v3', players: 6, teamSize: 3, ranked: true },
  { id: 'team4', label: 'Ranked 4v4', players: 8, teamSize: 4, ranked: true },
];
export interface Ticket { person: Person; rating: number; since: number }

/** Groups waiting players of similar rating. The accepted gap widens the longer somebody waits. */
export class Matchmaker {
  private lines = new Map<string, Ticket[]>(QUEUES.map((q) => [q.id, []]));
  constructor(private now: () => number, private onMatch: (mode: QueueMode, group: { ticket: Ticket; side: number }[]) => void) {}

  add(mode: string, t: Ticket) { this.remove(t.person.pid); this.lines.get(mode)!.push(t); }
  remove(pid: string) { for (const [k, l] of this.lines) this.lines.set(k, l.filter((t) => t.person.pid !== pid)); }
  waiting(mode: string) { return this.lines.get(mode)?.length ?? 0; }
  tickets() { return [...this.lines].flatMap(([mode, l]) => l.map((t) => ({ mode, ...t }))); }
  static gap(waitedMs: number) { return waitedMs > 45_000 ? Infinity : 120 + (waitedMs / 1000) * 20; }

  tick() { for (const q of QUEUES) while (this.matchOne(q)); }
  private matchOne(q: QueueMode): boolean {
    const line = [...this.lines.get(q.id)!].sort((a, b) => a.since - b.since);
    for (const first of line) {
      const reach = Matchmaker.gap(this.now() - first.since), apart = (t: Ticket) => Math.abs(t.rating - first.rating);
      const near = line.filter((t) => t !== first && apart(t) <= reach).sort((a, b) => apart(a) - apart(b)).slice(0, q.players - 1);
      if (near.length < q.players - 1) continue;
      const group = [first, ...near];
      for (const t of group) this.remove(t.person.pid);
      this.onMatch(q, Matchmaker.sides(group, q));
      return true;
    }
    return false;
  }
  /** Snake order (1, 2, 2, 1, 1, 2 ...) evens out team strength. */
  static sides(group: Ticket[], q: QueueMode) {
    return [...group].sort((a, b) => b.rating - a.rating).map((ticket, i) => ({ ticket, side: q.teamSize === 1 ? i : [0, 1, 1, 0][i % 4]! }));
  }
}
