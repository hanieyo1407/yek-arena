import { createBracket, normalizeMatchConfig, readyMatches, reportMatch, type BotLevel, type BracketMatch, type MatchResult, type Rand } from '@yek/engine';
import { clean, normalizeRoom, type Person, type TourneyView } from './protocol.ts';
import { makeBot, refuse, type Clock, type Room } from './room.ts';

export interface TourneyEnv {
  clock: Clock; rand: Rand; code(): string;
  /** Creates the table for one match and seats both sides. */
  table(t: TourneyView, m: BracketMatch): Room;
  tell(pids: string[], text: string): void;
  changed(t: TourneyView): void;
  ended(t: TourneyView): void;
  /** Resolves a registered team, checking that this player belongs to it. Null when there is no such team. */
  team(pid: string, teamId: string): Promise<{ name: string } | null>;
}

/** Runs tournaments of every kind. The same code serves the online server and a LAN host. */
export class Tourneys {
  readonly all = new Map<string, TourneyView>();
  private timers = new Map<string, unknown>();
  constructor(private env: TourneyEnv) {}

  get(id: string): TourneyView {
    return this.all.get(id) ?? [...this.all.values()].find((t) => t.code === id.toUpperCase()) ?? refuse('NO_TOURNAMENT', 'That tournament does not exist');
  }
  list(pid: string) {
    return [...this.all.values()].filter((t) => t.visibility === 'public' || t.hostPid === pid || pid in t.people)
      .map(({ people: _p, bracket: _b, live: _l, ...rest }) => rest).sort((a, b) => b.createdAt - a.createdAt).slice(0, 60);
  }

  create(by: Person, r: { name: string; format: TourneyView['format']; visibility: 'public' | 'private'; teamSize: number; max: number; match?: object; startsAt?: number }): TourneyView {
    const now = this.env.clock.now();
    if ([...this.all.values()].filter((t) => t.hostPid === by.pid && (t.status === 'open' || t.status === 'running')).length >= 3) refuse('TOO_MANY', 'You already run three tournaments');
    if (r.startsAt && (r.startsAt < now - 60_000 || r.startsAt > now + 60 * 86_400_000)) refuse('BAD_TIME', 'Choose a start time within the next 60 days');
    const t: TourneyView = {
      id: `t-${now.toString(36)}-${this.env.rand().toString(36)}`, code: this.env.code(), name: clean(r.name, 40) || 'Tournament', format: r.format, visibility: r.visibility,
      hostPid: by.pid, hostName: by.name, teamSize: r.teamSize, max: r.max, config: normalizeMatchConfig(r.match ?? {}), startsAt: r.startsAt ?? null, status: 'open',
      entrants: [], people: {}, bracket: null, live: {}, createdAt: now, endedAt: null,
    };
    if (t.teamSize === 1 && t.config.format === 'relay') t.config.format = 'classic';
    this.all.set(t.id, t); this.schedule(t); this.env.changed(t);
    return t;
  }
  restore(t: TourneyView) { this.all.set(t.id, t); t.live = {}; this.schedule(t); if (t.status === 'running') this.spawn(t); }

  private schedule(t: TourneyView) {
    if (t.status !== 'open' || !t.startsAt) return;
    // Timers overflow after about 24 days, so long waits are taken in steps.
    const wait = Math.min(86_400_000, Math.max(0, t.startsAt - this.env.clock.now()));
    this.timers.set(t.id, this.env.clock.set(() => {
      if (t.startsAt! > this.env.clock.now()) return this.schedule(t);
      if (this.complete(t).length >= 2) this.begin(t); else this.cancel(t, 'Not enough entrants had signed up');
    }, wait));
  }
  private complete(t: TourneyView) { return t.entrants.filter((e) => e.members.length === t.teamSize); }
  private open(t: TourneyView) { if (t.status !== 'open') refuse('CLOSED', 'Registration has closed'); }
  private admin(pid: string, t: TourneyView) { if (t.hostPid !== pid) refuse('NOT_HOST', 'Only the organiser can do that'); }

  async join(p: Person, id: string, teamName?: string, teamId?: string) {
    const t = this.get(id); this.open(t);
    const team = teamId && t.teamSize > 1 ? await this.env.team(p.pid, teamId) : null;
    this.open(t); // the lookup may have taken a moment
    if (p.pid in t.people) refuse('ALREADY_IN', 'You are already registered');
    const full = () => { if (t.entrants.length >= t.max) refuse('FULL', 'The tournament is full'); };
    if (t.teamSize === 1) { full(); t.entrants.push({ id: p.pid, name: p.name, members: [p.pid], bot: null }); }
    else {
      if (teamId && !team) refuse('NOT_IN_TEAM', 'You are not a member of that team');
      const name = team?.name ?? clean(teamName ?? '', 24);
      if (!name) refuse('NEED_TEAM', 'Choose a team name to join or create');
      const found = t.entrants.find((e) => (teamId ? e.teamId === teamId : !e.teamId && e.name.toLowerCase() === name.toLowerCase()));
      if (found) {
        if (found.members.length >= t.teamSize) refuse('FULL', 'That team is complete');
        found.members.push(p.pid);
      } else {
        full();
        t.entrants.push({ id: teamId ?? `team-${this.env.rand().toString(36)}`, name, members: [p.pid], bot: null, ...(teamId ? { teamId } : {}) });
      }
    }
    t.people[p.pid] = p; this.env.changed(t);
  }
  leave(pid: string, id: string) {
    const t = this.get(id); this.open(t);
    const e = t.entrants.find((x) => x.members.includes(pid)) ?? refuse('NOT_IN', 'You are not registered');
    e.members = e.members.filter((x) => x !== pid);
    if (!e.members.length) t.entrants = t.entrants.filter((x) => x !== e);
    delete t.people[pid]; this.env.changed(t);
  }
  addBot(by: string, id: string, level: BotLevel) {
    const t = this.get(id); this.admin(by, t); this.open(t);
    if (t.entrants.length >= t.max) refuse('FULL', 'The tournament is full');
    const taken = Object.values(t.people).map((p) => p.name);
    const team = Array.from({ length: t.teamSize }, () => { const b = makeBot(level, taken); taken.push(b.name); return b; });
    for (const b of team) t.people[b.pid] = b;
    t.entrants.push({ id: team[0]!.pid, name: t.teamSize === 1 ? team[0]!.name : `Team ${team[0]!.name}`, members: team.map((b) => b.pid), bot: level });
    this.env.changed(t);
  }
  remove(by: string, id: string, entrant: string) {
    const t = this.get(id); this.admin(by, t); this.open(t);
    const e = t.entrants.find((x) => x.id === entrant); if (!e) return;
    for (const m of e.members) delete t.people[m];
    t.entrants = t.entrants.filter((x) => x !== e); this.env.changed(t);
  }
  start(by: string, id: string) {
    const t = this.get(id); this.admin(by, t); this.open(t);
    if (this.complete(t).length < 2) refuse('TOO_FEW', 'You need at least two complete entrants');
    this.begin(t);
  }
  cancelBy(by: string, id: string) {
    const t = this.get(id); this.admin(by, t);
    if (t.status !== 'open' && t.status !== 'running') refuse('CLOSED', 'It has already finished');
    this.cancel(t, 'The organiser cancelled it');
  }
  private cancel(t: TourneyView, why: string) {
    t.status = 'cancelled'; t.endedAt = this.env.clock.now(); t.live = {}; this.stopTimer(t);
    this.env.tell(Object.keys(t.people), `${t.name} was cancelled. ${why}.`); this.env.changed(t);
  }
  private stopTimer(t: TourneyView) { this.env.clock.clear(this.timers.get(t.id)); this.timers.delete(t.id); }

  private begin(t: TourneyView) {
    this.stopTimer(t); t.entrants = this.complete(t); t.status = 'running'; t.startsAt ??= this.env.clock.now();
    t.bracket = createBracket(t.format, t.entrants.map((e) => e.id), this.env.rand);
    this.env.tell(Object.keys(t.people), `${t.name} has started`);
    this.spawn(t); this.env.changed(t);
  }
  /** Opens a table for every match whose two entrants are known. */
  private spawn(t: TourneyView) {
    if (!t.bracket || t.status !== 'running') return;
    for (const m of readyMatches(t.bracket)) {
      if (t.live[m.id]) continue;
      const room = this.env.table(t, m); t.live[m.id] = room.code;
      room.walkover = (side) => this.report(t, m.id, side, null, true);
      room.openCheckIn();
    }
  }
  static roomConfig(t: TourneyView, title: string) {
    return normalizeRoom({ name: title, visibility: 'private', teams: t.teamSize > 1, sides: 2, teamSize: t.teamSize, seats: 2 * t.teamSize, spectators: true, match: t.config });
  }

  finished(room: Room, result: MatchResult) {
    const ref = room.tourney, t = ref && this.all.get(ref.id);
    if (!t || t.status !== 'running') return;
    const side = result.players.find((p) => p.won)!.side;
    this.report(t, ref.match, side, [0, 1].map((s) => result.players.find((p) => p.side === s)!.score) as [number, number], false);
  }
  private report(t: TourneyView, matchId: string, side: number, score: [number, number] | null, walkover: boolean) {
    const m = t.bracket!.matches.find((x) => x.id === matchId)!;
    if (m.winner || t.status !== 'running') return;
    delete t.live[matchId]; reportMatch(t.bracket!, matchId, (side === 0 ? m.a : m.b)!, score, walkover);
    if (t.bracket!.done) {
      t.status = 'done'; t.endedAt = this.env.clock.now();
      this.env.tell(Object.keys(t.people), `${t.entrants.find((e) => e.id === t.bracket!.ranking[0])?.name} won ${t.name}`); this.env.ended(t);
    } else this.spawn(t);
    this.env.changed(t);
  }
  /** A table vanished without a result, for example because everybody at it lost connection. */
  tableClosed(room: Room) {
    const ref = room.tourney, t = ref && this.all.get(ref.id);
    if (t && t.status === 'running' && t.live[ref.match] === room.code) this.report(t, ref.match, room.seats.some((s) => s.side === 0 && s.connected) || !room.seats.some((s) => s.side === 1 && s.connected) ? 0 : 1, null, true);
  }
}
