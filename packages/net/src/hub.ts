import { cryptoRand, findChallenge, normalizeMatchConfig, randInt, type MatchResult, type Rand } from '@yek/engine';
import { Matchmaker, QUEUES, type QueueMode } from './matchmaking.ts';
import { clean, normalizeRoom, parseRequest, PROTOCOL, type AnyRequest, type HubMode, type Person, type Push, type Req, type Reward, type RoomConfigInput, type TeamRef, type TourneyView } from './protocol.ts';
import { HubError, PACE, realClock, refuse, Room, type Clock, type Pace, type RoomEnv, type RoomSnapshot } from './room.ts';
import { Tourneys } from './tourneys.ts';

export interface Identity extends Person { rating?: number }
/** Where the online server plugs in accounts and storage. A LAN or offline hub uses none of these. */
export interface HubHooks {
  authenticate?(hello: Req<'hello'>): Promise<Identity>;
  /** Records a finished match and returns what each account earned. */
  result?(room: Room, result: MatchResult, forfeits: Set<string>): Promise<Record<string, Reward>>;
  tourneyChanged?(t: TourneyView): void;
  tourneyEnded?(t: TourneyView): Promise<void>;
  presence?(pid: string, activity: 'offline' | 'online' | 'playing'): void;
  canInvite?(from: string, to: string): Promise<boolean>;
  team?(pid: string, teamId: string): Promise<TeamRef | null>;
  /** Throws HubError when this player may not use a queue. */
  mayQueue?(pid: string, mode: QueueMode): Promise<void>;
  mayEnterChallenge?(pid: string, challenge: string): Promise<boolean>;
}
export interface HubOptions { mode: HubMode; hostName?: string; hooks?: HubHooks; clock?: Clock; rand?: Rand; pace?: Partial<Pace>; onChange?: () => void; maxSessions?: number; /** Requests a second allowed per person, after a burst of thirty. */ rate?: number }

/** One network connection as the hub sees it. */
export interface Wire { send(text: string): void; close(): void }
interface Session {
  who: Identity; secret: string | null; wire: Wire | null; seen: number; room: string | null; lobby: boolean; watching: string | null;
  /** Recent answers by request id, so a repeated request is answered again and not carried out again. */
  answers: Map<string, Push>;
  tokens: number; refill: number; talk: number[];
}
export interface HubSnapshot { v: 1; rooms: RoomSnapshot[]; tourneys: TourneyView[]; people: { who: Identity; secret: string | null; room: string | null }[] }

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** A connection that has said nothing for this long is treated as gone. Clients ping every four seconds. */
export const SILENCE_MS = 15_000;
const BURST = 30, RATE = 10;

/** The authority for a set of rooms. Runs unchanged in the app, on a LAN host and on the server. */
export class Hub {
  readonly rooms = new Map<string, Room>(); readonly sessions = new Map<string, Session>();
  readonly tourneys: Tourneys; readonly queue: Matchmaker; readonly mode: HubMode; readonly clock: Clock; readonly rand: Rand;
  private pace: Pace; private hooks: HubHooks; private env: RoomEnv; private sweep: unknown; private lobbyTimer: unknown = null; private stopped = false; private recording = new Set<Promise<void>>();

  constructor(private o: HubOptions) {
    this.mode = o.mode; this.clock = o.clock ?? realClock; this.rand = o.rand ?? cryptoRand(); this.pace = { ...PACE, ...o.pace }; this.hooks = o.hooks ?? {};
    this.env = {
      clock: this.clock, rand: this.rand, pace: this.pace,
      push: (pid, m) => this.push(pid, m), online: (pid) => this.isOnline(pid),
      changed: () => { this.lobbyChanged(); this.o.onChange?.(); },
      finished: (room, result) => { const p: Promise<void> = this.finished(room, result).finally(() => this.recording.delete(p)); this.recording.add(p); },
      closed: (room) => { this.rooms.delete(room.code); this.tourneys.tableClosed(room); this.lobbyChanged(); this.o.onChange?.(); },
      release: (pid) => { const s = this.sessions.get(pid); if (s) { s.room = null; this.presence(s); } },
      quiet: (room) => { const t = room.tourney && this.tourneys.all.get(room.tourney.id); return t ? Object.values(t.live).every((c) => this.rooms.get(c)?.unwatched ?? true) : room.unwatched; },
    };
    this.tourneys = new Tourneys({
      clock: this.clock, rand: this.rand, code: () => this.code(), team: async (pid, id) => (await this.hooks.team?.(pid, id)) ?? null,
      table: (t, m) => this.tourneyTable(t, m.id, [m.a!, m.b!]),
      tell: (pids, text) => { for (const p of pids) this.push(p, { t: 'notice', text }); },
      changed: (t) => this.tourneyChanged(t),
      ended: (t) => { void this.hooks.tourneyEnded?.(t); },
    });
    this.queue = new Matchmaker(() => this.clock.now(), (q, group) => {
      const room = this.addRoom(new Room(this.env, {
        code: this.code(), kind: 'queue', hostPid: null, ranked: q.ranked,
        config: normalizeRoom({ name: q.label, visibility: 'private', teams: q.teamSize > 1, sides: 2, teamSize: q.teamSize, seats: q.players, spectators: false, match: normalizeMatchConfig({ rules: { turnSeconds: 20 } }) }),
      }));
      for (const { ticket: { person, rating }, side } of group) {
        room.reserve({ ...person, rating }, side); this.seatAt(person.pid, room);
        this.push(person.pid, { t: 'queue', mode: null, waiting: 0, since: 0 });
      }
      room.startSoon();
    });
    this.tick();
  }

  // ---- connections -----------------------------------------------------------

  /** Registers a connection. Feed every frame to `receive`, and call `closed` once it is gone. */
  attach(wire: Wire) {
    let s: Session | null = null, greeting = false, dead = false;
    const early = this.clock.set(() => { if (!s) wire.close(); }, 10_000);
    const reply = (m: Push) => { try { wire.send(JSON.stringify(m)); } catch { /* the close event follows */ } };
    const hello = async (r: AnyRequest) => {
      if (r.t !== 'hello' || greeting) return reply({ t: 'err', i: r.i, code: 'HELLO_FIRST', msg: 'Say hello first' });
      greeting = true;
      try {
        const found = await this.identify(r, wire);
        if (dead) { if (found.wire === wire) this.drop(found); return; }
        s = found; this.clock.clear(early); this.greet(s, r.i);
      } catch (e) {
        if (!(e instanceof HubError)) console.error('sign-in failed', e);
        reply({ t: 'err', i: r.i, code: e instanceof HubError ? e.code : 'ERROR', msg: e instanceof HubError ? e.message : 'Could not sign in' }); wire.close();
      }
    };
    const receive = async (text: string) => {
      if (dead || this.stopped) return;
      let r: AnyRequest;
      try { r = parseRequest(text); } catch (e) { return reply({ t: 'err', i: null, code: 'BAD_INPUT', msg: (e as Error).message }); }
      if (!s) return hello(r);
      if (s.wire !== wire) return; // replaced by a newer connection
      s.seen = this.clock.now();
      if (r.t === 'ping') return reply({ t: 'ok', i: r.i, d: this.clock.now() });
      const said = s.answers.get(r.i); if (said) return reply(said);
      const out = await this.run(s, r);
      s.answers.set(r.i, out); if (s.answers.size > 64) s.answers.delete(s.answers.keys().next().value!);
      reply(out);
    };
    return { receive, closed: () => { dead = true; this.clock.clear(early); if (s?.wire === wire) this.drop(s); } };
  }

  private async identify(r: Req<'hello'>, wire: Wire): Promise<Session> {
    if (this.stopped) refuse('BUSY', 'The host has closed');
    if (r.proto !== PROTOCOL) refuse('VERSION', 'This game was made with a different version of the app. Update both devices.');
    let who: Identity;
    if (this.hooks.authenticate) who = await this.hooks.authenticate(r);
    else {
      if (!r.pid || !r.secret || r.secret.length < 16 || r.pid.startsWith('bot-')) return refuse('NO_ID', 'This device did not identify itself');
      const known = this.sessions.get(r.pid);
      if (known && known.secret !== r.secret) refuse('ID_TAKEN', 'Another device is already using that identity');
      who = { pid: r.pid, name: clean(r.name ?? '', 20) || 'Player', avatar: r.avatar ?? 'fox', frame: r.frame ?? 'plain' };
    }
    const now = this.clock.now(), old = this.sessions.get(who.pid);
    if (old) {
      const prev = old.wire; Object.assign(old, { who, wire, seen: now, lobby: false, watching: null });
      if (prev && prev !== wire) { try { prev.send(JSON.stringify({ t: 'bye', reason: 'You connected from somewhere else' } satisfies Push)); } catch { /* already gone */ } prev.close(); }
      return old;
    }
    if (this.sessions.size >= (this.o.maxSessions ?? 5000)) refuse('BUSY', 'This host is full');
    const s = this.session(who, r.secret ?? null, null); s.wire = wire; return s;
  }
  private session(who: Identity, secret: string | null, room: string | null): Session {
    const now = this.clock.now(), s: Session = { who, secret, wire: null, seen: now, room, lobby: false, watching: null, answers: new Map(), tokens: BURST, refill: now, talk: [] };
    this.sessions.set(who.pid, s); return s;
  }
  private greet(s: Session, i: string) {
    const pid = s.who.pid, room = s.room ? this.rooms.get(s.room) : undefined;
    this.push(pid, { t: 'welcome', you: this.person(s), mode: this.mode, hostName: this.o.hostName ?? '', now: this.clock.now() });
    this.push(pid, { t: 'ok', i });
    if (room?.has(pid)) room.setOnline(pid, true); else { s.room = null; this.push(pid, { t: 'room', room: null }); }
    for (const t of this.tourneys.all.values()) if (pid in t.people && (t.status === 'running' || t.status === 'open')) this.push(pid, { t: 'tourney', tourney: t });
    this.presence(s);
  }
  private drop(s: Session) { s.wire = null; this.queue.remove(s.who.pid); if (s.room) this.rooms.get(s.room)?.setOnline(s.who.pid, false); this.presence(s); }
  private presence(s: Session) { this.hooks.presence?.(s.who.pid, this.activity(s.who.pid)); }
  push(pid: string, m: Push) { const s = this.sessions.get(pid); if (s?.wire) try { s.wire.send(JSON.stringify(m)); } catch { /* the close event follows */ } }
  isOnline(pid: string) { return !!this.sessions.get(pid)?.wire; }
  activity(pid: string) { const s = this.sessions.get(pid); return !s?.wire ? 'offline' as const : s.room ? 'playing' as const : 'online' as const; }
  /** Signs an account out of the hub, for example after its session was revoked. */
  disconnect(pid: string, reason: string) { const s = this.sessions.get(pid); if (s?.wire) { this.push(pid, { t: 'bye', reason }); const w = s.wire; this.drop(s); w.close(); } }

  private tick() {
    if (this.stopped) return;
    const now = this.clock.now();
    for (const [pid, s] of this.sessions) {
      if (s.wire && now - s.seen > SILENCE_MS) { const w = s.wire; this.drop(s); w.close(); }
      // Without accounts the stored secret is what protects a seat, so it is kept until the hub closes.
      if (!s.wire && !s.room && this.hooks.authenticate && now - s.seen > 600_000) this.sessions.delete(pid);
    }
    this.queue.tick();
    for (const t of this.queue.tickets()) this.push(t.person.pid, { t: 'queue', mode: t.mode, waiting: this.queue.waiting(t.mode), since: t.since });
    this.sweep = this.clock.set(() => this.tick(), 1000);
  }
  /** Stops every clock silently and waits for results still being recorded. Take the snapshot afterwards. */
  async freeze() { this.stopped = true; this.clock.clear(this.sweep); for (const r of this.rooms.values()) r.freeze(); await Promise.allSettled([...this.recording]); }
  stop() {
    this.stopped = true; this.clock.clear(this.sweep);
    for (const r of [...this.rooms.values()]) r.close('The host ended the game');
    for (const s of this.sessions.values()) { this.push(s.who.pid, { t: 'bye', reason: 'The host ended the game' }); s.wire?.close(); s.wire = null; }
  }

  // ---- rooms and tournaments ----------------------------------------------------

  private lobbyChanged() {
    if (this.lobbyTimer !== null || this.stopped) return;
    this.lobbyTimer = this.clock.set(() => { this.lobbyTimer = null; const rooms = this.publicRooms(); for (const s of this.sessions.values()) if (s.lobby) this.push(s.who.pid, { t: 'rooms', rooms }); }, 250);
  }
  publicRooms() { return [...this.rooms.values()].filter((r) => r.kind === 'custom' && r.config.visibility === 'public').map((r) => r.summary()).slice(0, 100); }
  private code(): string {
    for (;;) {
      const c = Array.from({ length: 5 }, () => ALPHABET[randInt(this.rand, ALPHABET.length)]).join('');
      if (!this.rooms.has(c) && ![...this.tourneys.all.values()].some((t) => t.code === c)) return c;
    }
  }
  private addRoom(r: Room) { this.rooms.set(r.code, r); return r; }
  private seatAt(pid: string, room: Room) { const s = this.sessions.get(pid); if (s) { s.room = room.code; this.presence(s); } }

  private tourneyTable(t: TourneyView, match: string, ids: string[]): Room {
    const sides = ids.map((id) => t.entrants.find((e) => e.id === id)!);
    const room = this.addRoom(new Room(this.env, { code: this.code(), kind: 'tourney', hostPid: null, config: Tourneys.roomConfig(t, `${sides[0]!.name} v ${sides[1]!.name}`), tourney: { id: t.id, match, name: t.name } }));
    room.teams = sides.map((e) => (t.teamSize > 1 ? { id: e.teamId ?? '', name: e.name, tag: '', emblem: '' } : null));
    sides.forEach((e, side) => {
      for (const pid of e.members) {
        const s = this.sessions.get(pid), at = s?.room ? this.rooms.get(s.room) : undefined;
        // Somebody still sitting at a finished table is moved; anybody mid-game is called over instead.
        if (at && at.phase === 'ended') { at.leave(pid); }
        room.reserve({ ...t.people[pid]!, bot: e.bot }, side);
        if (s && !s.room) this.seatAt(pid, room);
        else if (s) { room.seat(pid)!.connected = false; this.push(pid, { t: 'notice', text: `Your match in ${t.name} is ready` }); }
      }
    });
    return room;
  }
  private tourneyChanged(t: TourneyView) {
    for (const s of this.sessions.values()) if (s.wire) {
      const pid = s.who.pid, involved = s.watching === t.id || pid in t.people;
      if (involved) this.push(pid, { t: 'tourney', tourney: t });
      if (involved || s.lobby) this.push(pid, { t: 'tourneys', list: this.tourneys.list(pid) });
    }
    this.hooks.tourneyChanged?.(t); this.o.onChange?.();
  }
  private async finished(room: Room, result: MatchResult) {
    const seats = room.snapshot().seats, humans = seats.filter((x) => !x.bot), forfeits = new Set(humans.filter((x) => x.left).map((x) => x.pid));
    let rewards: Record<string, Reward> = {};
    try { rewards = (await this.hooks.result?.(room, result, forfeits)) ?? {}; } catch (e) { console.error('could not record the match', e); }
    for (const h of humans) {
      const s = this.sessions.get(h.pid), reward = rewards[h.pid] ?? null;
      if (s && reward?.rating != null) s.who.rating = reward.rating;
      this.push(h.pid, { t: 'result', result, reward, kind: room.kind, challenge: room.challenge, humans: humans.length, forfeited: forfeits.has(h.pid) });
    }
    this.tourneys.finished(room, result);
  }

  // ---- requests -------------------------------------------------------------------

  private async run(s: Session, r: AnyRequest): Promise<Push> {
    const now = this.clock.now();
    s.tokens = Math.min(BURST, s.tokens + ((now - s.refill) / 1000) * (this.o.rate ?? RATE)); s.refill = now;
    if (s.tokens < 1) return { t: 'err', i: r.i, code: 'SLOW_DOWN', msg: 'Too many actions at once' };
    s.tokens--;
    try { const d = await this.handle(s, r); return { t: 'ok', i: r.i, ...(d === undefined ? {} : { d }) }; }
    catch (e) {
      if (e instanceof HubError) return { t: 'err', i: r.i, code: e.code, msg: e.message };
      console.error('request failed:', r.t, e); return { t: 'err', i: r.i, code: 'ERROR', msg: 'Something went wrong' };
    }
  }
  private person(s: Session): Person { const { pid, name, avatar, frame } = s.who; return { pid, name, avatar, frame }; }
  private table(s: Session): Room { return (s.room ? this.rooms.get(s.room) : undefined) ?? refuse('NO_ROOM', 'You are not in a room'); }
  /** Checks that somebody may sit down elsewhere; a finished table is left automatically. */
  private free(s: Session) {
    const at = s.room ? this.rooms.get(s.room) : undefined;
    if (at?.has(s.who.pid)) { if (at.phase === 'ended' || at.spectators.some((x) => x.pid === s.who.pid)) at.leave(s.who.pid); else refuse('IN_ROOM', 'Leave your current room first'); }
    this.queue.remove(s.who.pid);
  }
  private enter(s: Session, room: Room, spectate = false) { room.join(this.person(s), spectate, s.who.rating); s.room = room.code; this.presence(s); }
  /** Chat and expressions share one allowance. */
  private mayTalk(s: Session) { const now = this.clock.now(); s.talk = s.talk.filter((t) => now - t < 10_000); if (s.talk.length >= 6) refuse('SLOW_DOWN', 'You are sending messages too quickly'); s.talk.push(now); }

  private async handle(s: Session, r: AnyRequest): Promise<unknown> {
    const me = s.who.pid;
    switch (r.t) {
      case 'hello': case 'ping': return;
      case 'lobby':
        s.lobby = r.on;
        if (r.on) { this.push(me, { t: 'rooms', rooms: this.publicRooms() }); this.push(me, { t: 'tourneys', list: this.tourneys.list(me) }); }
        return;
      case 'create': return this.create(s, r);
      case 'join': {
        const room = this.rooms.get(r.code.trim().toUpperCase()) ?? refuse('NO_ROOM', 'No room with that code');
        if (s.room === room.code && room.has(me)) { room.sync(me); return { code: room.code }; }
        if ((room.kind === 'queue' || room.kind === 'challenge') && !room.has(me)) refuse('PRIVATE', 'That match is private');
        this.free(s); this.enter(s, room, r.spectate || (room.kind === 'tourney' && !room.seat(me))); return { code: room.code };
      }
      case 'leave': this.queue.remove(me); this.table(s).leave(me); s.room = null; return;
      case 'sync': if (s.room) this.rooms.get(s.room)?.sync(me); return;
      case 'ready': return this.table(s).setReady(me, r.ready);
      case 'config': return this.table(s).configure(me, r.config as RoomConfigInput);
      case 'seat': return this.table(s).setSide(me, r.side);
      case 'bindTeam': {
        const team = r.teamId ? (await this.hooks.team?.(me, r.teamId)) ?? refuse('NOT_IN_TEAM', 'You are not a member of that team') : null;
        return this.table(s).bindTeam(me, r.side, team);
      }
      case 'kick': return this.table(s).kick(me, r.pid);
      case 'addBot': return this.table(s).addBot(me, r.level, r.side);
      case 'removeBot': return this.table(s).removeBot(me, r.pid);
      case 'start': return this.table(s).start(me);
      case 'again': return this.table(s).again(me);
      case 'move': return this.table(s).move(me, r.v, r.move);
      case 'chat': this.mayTalk(s); return this.table(s).chat(this.person(s), r.text, r.team ?? false);
      case 'emote': this.mayTalk(s); return this.table(s).emote(me, r.id);
      case 'invite': {
        const room = this.table(s); if (!this.isOnline(r.pid)) refuse('OFFLINE', 'That player is offline');
        if (this.hooks.canInvite && !(await this.hooks.canInvite(me, r.pid))) refuse('NOT_FRIENDS', 'You can only invite friends');
        this.push(r.pid, { t: 'invite', from: this.person(s), code: room.code, room: room.config.name }); return;
      }
      case 'queue': {
        if (this.mode !== 'online') refuse('NOT_ONLINE', 'Matchmaking needs the online server');
        const mode = QUEUES.find((q) => q.id === r.mode) ?? refuse('NO_QUEUE', 'No such queue');
        await this.hooks.mayQueue?.(me, mode); if (!s.wire) return;
        this.free(s); const since = this.clock.now();
        this.queue.add(r.mode, { person: this.person(s), rating: s.who.rating ?? 1200, since });
        this.push(me, { t: 'queue', mode: r.mode, waiting: this.queue.waiting(r.mode), since }); return;
      }
      case 'unqueue': this.queue.remove(me); this.push(me, { t: 'queue', mode: null, waiting: 0, since: 0 }); return;
      case 'tCreate': { const t = this.tourneys.create(this.person(s), r); s.watching = t.id; this.push(me, { t: 'tourney', tourney: t }); return { id: t.id }; }
      case 'tJoin': return this.tourneys.join(this.person(s), r.id, r.team, r.teamId);
      case 'tLeave': return this.tourneys.leave(me, r.id);
      case 'tStart': return this.tourneys.start(me, r.id);
      case 'tCancel': return this.tourneys.cancelBy(me, r.id);
      case 'tBot': return this.tourneys.addBot(me, r.id, r.level);
      case 'tRemove': return this.tourneys.remove(me, r.id, r.entrant);
      case 'tWatch': {
        if (!r.on) { s.watching = null; return; }
        const t = this.tourneys.get(r.id); s.watching = t.id; this.push(me, { t: 'tourney', tourney: t }); return { id: t.id };
      }
      case 'tEnter': {
        const t = this.tourneys.get(r.id), room = Object.values(t.live).map((c) => this.rooms.get(c)).find((x) => x?.seat(me)) ?? refuse('NO_MATCH', 'You have no match waiting');
        if (s.room !== room.code) { this.free(s); this.enter(s, room); } else room.sync(me);
        return { code: room.code };
      }
    }
  }
  private async create(s: Session, r: Req<'create'>) {
    const me = s.who.pid;
    if (r.challenge) {
      const ch = findChallenge(r.challenge, this.clock.now()) ?? refuse('NO_CHALLENGE', 'That challenge is no longer available');
      if (this.hooks.mayEnterChallenge && !(await this.hooks.mayEnterChallenge(me, ch.id))) refuse('LOCKED', `Reach level ${ch.requires.level} first`);
      this.free(s);
      const room = this.addRoom(new Room(this.env, { code: this.code(), kind: 'challenge', hostPid: me, challenge: ch.id, config: normalizeRoom({ name: ch.name, visibility: 'private', teams: false, seats: ch.setup.bots + 1, spectators: false, match: ch.setup.config }) }));
      this.enter(s, room); for (let i = 0; i < ch.setup.bots; i++) room.addBot(me, ch.setup.botLevel);
      room.startSoon(300); return { code: room.code };
    }
    this.free(s);
    if (this.mode === 'online' && [...this.rooms.values()].filter((x) => x.hostPid === me).length >= 3) refuse('TOO_MANY', 'You already host several rooms');
    const config = normalizeRoom(r.config as RoomConfigInput | undefined); if (!r.config?.name) config.name = `${s.who.name}'s room`;
    const room = this.addRoom(new Room(this.env, { code: this.code(), kind: 'custom', hostPid: me, config }));
    this.enter(s, room); for (let i = 0; i < Math.min(r.bots ?? 0, config.seats - 1); i++) room.addBot(me, r.botLevel ?? 'medium');
    return { code: room.code };
  }

  // ---- surviving a restart -----------------------------------------------------------

  snapshot(): HubSnapshot {
    return {
      v: 1, rooms: [...this.rooms.values()].map((r) => r.snapshot()), tourneys: [...this.tourneys.all.values()].filter((t) => t.status === 'open' || t.status === 'running'),
      people: [...this.sessions.values()].filter((s) => s.room || !this.hooks.authenticate).map(({ who, secret, room }) => ({ who, secret, room })),
    };
  }
  restore(snap: HubSnapshot) {
    for (const p of snap.people) this.session(p.who, p.secret, p.room);
    // Unfinished tournament matches are not resumed: their tables are opened afresh.
    for (const r of snap.rooms) if (r.kind !== 'tourney') this.addRoom(Room.restore(this.env, r));
    for (const s of this.sessions.values()) if (s.room && !this.rooms.has(s.room)) s.room = null;
    for (const t of snap.tourneys) this.tourneys.restore(t);
  }
}
