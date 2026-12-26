import { Bot, createMatch, findChallenge, matchResult, playMove, redact, RuleError, seededRand, startRound, timeoutMove, viewFor, type BotLevel, type GameEvent, type Match, type MatchResult, type Move, type Rand } from '@yek/engine';
import { cleanChat, normalizeRoom, type Emote, type Person, type Push, type RoomConfig, type RoomConfigInput, type RoomKind, type RoomSummary, type RoomView, type SeatView, type TeamRef } from './protocol.ts';

export class HubError extends Error { constructor(public code: string, message: string) { super(message); } }
/** One table failing must never take the others down with it. */
const guard = (what: string, fn: () => void) => { try { fn(); } catch (e) { console.error(`${what} failed:`, e); } };
export const refuse = (code: string, msg: string): never => { throw new HubError(code, msg); };

export interface Clock { now(): number; set(fn: () => void, ms: number): unknown; clear(h: unknown): void }
export const realClock: Clock = { now: () => Date.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as never) };

export interface Pace { botMin: number; botMax: number; nextRound: number; grace: number; empty: number; checkIn: number; autoStart: number; ended: number }
export const PACE: Pace = { botMin: 900, botMax: 1700, nextRound: 7000, grace: 20_000, empty: 60_000, checkIn: 60_000, autoStart: 4000, ended: 180_000 };

interface Seat extends SeatView { left: boolean; lostAt: number | null; idle: number }
/** Everything needed to bring a room back after the host process restarts. */
export interface RoomSnapshot {
  code: string; kind: RoomKind; config: RoomConfig; phase: RoomView['phase']; hostPid: string | null; seats: Seat[]; teams: (TeamRef | null)[]; ranked: boolean;
  tourney: RoomView['tourney']; challenge: string | null; banned: string[]; match: Match | null; result: MatchResult | null;
}
export interface RoomEnv {
  clock: Clock; rand: Rand; pace: Pace;
  push(pid: string, msg: Push): void;
  online(pid: string): boolean;
  changed(room: Room): void;
  finished(room: Room, result: MatchResult): void;
  closed(room: Room, reason: string): void;
  release(pid: string): void;
  /** True when nobody is waiting on a person: computers then play this table quickly. */
  quiet(room: Room): boolean;
}
export interface RoomInit { code: string; kind: RoomKind; config: RoomConfig; hostPid: string | null; ranked?: boolean; tourney?: RoomView['tourney']; challenge?: string | null }

let botNo = 0;
const BOT_NAMES = ['Chikondi', 'Mwayi', 'Tiyamike', 'Yankho', 'Atlas', 'Pixel', 'Juno', 'Rook', 'Sable', 'Vega', 'Kato', 'Nova'];
const BOT_AVATARS = ['robot', 'owl', 'bear', 'frog', 'penguin', 'lion', 'panda', 'rabbit', 'hippo', 'cat', 'fox'];
export const makeBot = (level: BotLevel, taken: string[]): Person & { bot: BotLevel } => {
  const n = botNo++, name = BOT_NAMES.map((b) => b).find((_, i) => !taken.includes(BOT_NAMES[(i + n) % BOT_NAMES.length]!));
  const chosen = name ? BOT_NAMES[(BOT_NAMES.indexOf(name) + n) % BOT_NAMES.length]! : `Bot ${n + 1}`;
  return { pid: `bot-${n}-${Math.floor(Math.random() * 1e9).toString(36)}`, name: chosen, avatar: BOT_AVATARS[n % BOT_AVATARS.length]!, frame: 'plain', bot: level };
};

/** One table: its lobby, its match and everybody at it. The only place game state is changed. */
export class Room {
  code: string; kind: RoomKind; config: RoomConfig; hostPid: string | null; ranked: boolean; tourney: RoomView['tourney']; challenge: string | null;
  phase: RoomView['phase'] = 'lobby'; seats: Seat[] = []; spectators: Person[] = []; teams: (TeamRef | null)[] = []; banned = new Set<string>();
  match: Match | null = null; result: MatchResult | null = null;
  private bots = new Map<string, Bot>(); private timers = new Map<string, unknown>();
  private deadline: number | null = null; private turnKey = ''; private startsAt: number | null = null; private checkInAt: number | null = null; private dead = false;

  constructor(private env: RoomEnv, init: RoomInit) {
    this.code = init.code; this.kind = init.kind; this.config = init.config; this.hostPid = init.hostPid;
    this.ranked = init.ranked ?? false; this.tourney = init.tourney ?? null; this.challenge = init.challenge ?? null;
    this.teams = Array.from({ length: this.sideCount }, () => null);
  }
  static restore(env: RoomEnv, s: RoomSnapshot): Room {
    const r = new Room(env, s), now = env.clock.now();
    Object.assign(r, { phase: s.phase, teams: s.teams, match: s.match, result: s.result, banned: new Set(s.banned) });
    r.seats = s.seats.map((x) => ({ ...x, connected: x.bot !== null, lostAt: x.bot ? null : now }));
    if (r.match) { r.makeBots(); if (r.match.status === 'between') r.scheduleNext(); else r.after([]); }
    for (const x of r.seats) if (!x.bot) r.watchLost(x);
    r.checkEmpty();
    return r;
  }
  snapshot(): RoomSnapshot {
    const { code, kind, config, phase, hostPid, seats, teams, ranked, tourney, challenge, match, result } = this;
    return { code, kind, config, phase, hostPid, seats, teams, ranked, tourney, challenge, match, result, banned: [...this.banned] };
  }

  get sideCount() { return this.config.teams ? this.config.sides : this.config.seats; }
  get perSide() { return this.config.teams ? this.config.teamSize : 1; }
  get humans() { return this.seats.filter((s) => !s.bot); }
  seat(pid: string) { return this.seats.find((s) => s.pid === pid); }
  private get assigned() { return this.kind === 'queue' || this.kind === 'tourney'; }
  /** Only computers play here and nobody looks on. */
  get unwatched() { return !this.spectators.length && this.seats.every((s) => s.bot || s.left); }
  has(pid: string) { return !!this.seat(pid) || this.spectators.some((s) => s.pid === pid); }
  private timer(name: string, ms: number, fn: () => void) { this.stop(name); this.timers.set(name, this.env.clock.set(() => { this.timers.delete(name); if (!this.dead) guard(`room ${this.code} ${name}`, fn); }, ms)); }
  private stop(name: string) { const h = this.timers.get(name); if (h !== undefined) { this.env.clock.clear(h); this.timers.delete(name); } }

  // ---- who is here -------------------------------------------------------

  join(p: Person, spectate = false, rating?: number) {
    if (this.banned.has(p.pid)) refuse('KICKED', 'The host removed you from this room');
    const old = this.seat(p.pid);
    if (old) { Object.assign(old, { name: p.name, avatar: p.avatar, frame: p.frame }); if (old.left) { old.left = false; } this.setOnline(p.pid, true); return; }
    if (this.spectators.some((s) => s.pid === p.pid)) { this.sync(p.pid); return; }
    if (spectate || this.phase !== 'lobby') {
      if (!this.config.spectators) refuse('NO_SPECTATORS', this.phase === 'lobby' ? 'This room does not allow spectators' : 'That game has already started');
      if (this.spectators.length >= 20) refuse('FULL', 'There is no room for more spectators');
      this.spectators.push(p); this.publish(); this.sync(p.pid); return;
    }
    if (this.seats.length >= this.config.seats) refuse('FULL', 'That room is full');
    this.seats.push({ ...p, side: this.freeSide(), bot: null, ready: p.pid === this.hostPid, connected: true, autopilot: false, left: false, lostAt: null, idle: 0, ...(rating === undefined ? {} : { rating }) });
    this.stop('empty'); this.publish();
  }
  /** Puts a chosen group at the table before anybody has connected (matchmaking and tournaments). */
  reserve(p: Person & { bot?: BotLevel | null; rating?: number }, side: number) {
    this.seats.push({ ...p, bot: p.bot ?? null, side, ready: true, connected: !!p.bot || this.env.online(p.pid), autopilot: false, left: false, lostAt: null, idle: 0 });
  }
  private freeSide(): number {
    const count = Array.from({ length: this.sideCount }, (_, i) => this.seats.filter((s) => s.side === i).length);
    return count.indexOf(Math.min(...count));
  }
  addBot(by: string, level: BotLevel, side?: number) {
    this.needHost(by); this.needLobby();
    if (this.seats.length >= this.config.seats) refuse('FULL', 'Every seat is taken');
    if (side !== undefined && (side >= this.sideCount || this.seats.filter((s) => s.side === side).length >= this.perSide)) refuse('FULL', 'That team is full');
    const b = makeBot(level, this.seats.map((s) => s.name));
    this.seats.push({ ...b, side: side ?? this.freeSide(), ready: true, connected: true, autopilot: false, left: false, lostAt: null, idle: 0 });
    this.publish();
  }
  removeBot(by: string, pid: string) { this.needHost(by); this.needLobby(); if (!this.seat(pid)?.bot) refuse('NO_BOT', 'That seat is not a computer player'); this.seats = this.seats.filter((s) => s.pid !== pid); this.publish(); }

  leave(pid: string, reason?: string) {
    const watcher = this.spectators.findIndex((s) => s.pid === pid);
    if (watcher >= 0) { this.spectators.splice(watcher, 1); this.env.release(pid); this.env.push(pid, { t: 'room', room: null, ...(reason ? { reason } : {}) }); this.publish(); return; }
    const s = this.seat(pid); if (!s) return;
    this.env.release(pid); this.env.push(pid, { t: 'room', room: null, ...(reason ? { reason } : {}) });
    if (this.phase === 'match') {
      // The seat has to stay so the others can finish; a computer plays it out and it counts as a loss.
      Object.assign(s, { left: true, connected: false, autopilot: true, lostAt: this.env.clock.now() });
      this.passHost(); this.publish(); this.after([]);
    } else if (this.phase === 'lobby' && this.assigned) {
      // Seats given out by matchmaking or a bracket cannot be refilled. The match starts all the same, and whoever left may come back.
      Object.assign(s, { left: true, connected: false, autopilot: true, lostAt: this.env.clock.now() }); this.publish();
    } else { this.seats = this.seats.filter((x) => x !== s); this.passHost(); this.publish(); }
    this.checkEmpty();
  }
  kick(by: string, pid: string) {
    this.needHost(by);
    if (pid === by || !this.has(pid)) refuse('NO_PLAYER', 'That player is not here');
    if (this.kind !== 'custom') refuse('NOT_ALLOWED', 'Players cannot be removed from this kind of match');
    this.banned.add(pid); this.leave(pid, 'The host removed you from the room');
  }
  private passHost() {
    if (this.kind !== 'custom' || (this.hostPid && this.seat(this.hostPid) && !this.seat(this.hostPid)!.left)) return;
    const next = this.humans.find((s) => !s.left && s.connected) ?? this.humans.find((s) => !s.left);
    this.hostPid = next?.pid ?? null; if (next) next.ready = true;
  }
  setOnline(pid: string, on: boolean) {
    const s = this.seat(pid);
    if (!s) { if (!on) { this.spectators = this.spectators.filter((x) => x.pid !== pid); this.publish(); } return; }
    if (s.left && !on) return;
    s.connected = on; s.lostAt = on ? null : this.env.clock.now(); s.idle = 0;
    if (on) { s.autopilot = false; this.stop(`lost:${pid}`); this.stop('empty'); }
    else { if (this.phase === 'lobby' && pid !== this.hostPid) s.ready = false; this.watchLost(s); }
    this.publish();
    if (on) this.sync(pid);
    if (this.phase === 'match') this.after([]);
    if (this.checkInAt !== null) this.tryCheckIn(false);
    this.checkEmpty();
  }
  private watchLost(s: Seat) {
    this.timer(`lost:${s.pid}`, this.env.pace.grace, () => {
      if (s.connected || !this.seats.includes(s)) return;
      if (this.phase === 'match') { s.autopilot = true; this.publish(); this.after([]); }
      else if (this.checkInAt === null) this.leave(s.pid);
    });
  }
  private checkEmpty() {
    if (this.humans.some((s) => s.connected) || this.checkInAt !== null) return this.stop('empty');
    // A match that is about to start does so, even if everybody has just left.
    if (this.startsAt !== null && this.assigned) return this.stop('empty');
    // A match between computers only (possible in tournaments) is allowed to finish.
    if (this.kind === 'tourney' && this.phase === 'match') return this.stop('empty');
    if (this.phase !== 'match' && !this.humans.length && this.kind !== 'tourney') return this.close('Everybody left');
    this.timer('empty', this.env.pace.empty, () => this.close('Everybody left'));
  }
  /** Stops the clocks without telling anybody, so that a snapshot taken now can be resumed later. */
  freeze() { this.dead = true; for (const h of this.timers.values()) this.env.clock.clear(h); this.timers.clear(); }
  close(reason: string) {
    if (this.dead) return;
    this.dead = true; for (const h of this.timers.values()) this.env.clock.clear(h); this.timers.clear();
    for (const p of [...this.humans.filter((s) => !s.left), ...this.spectators]) { this.env.release(p.pid); this.env.push(p.pid, { t: 'room', room: null, reason }); }
    this.env.closed(this, reason);
  }

  // ---- lobby -------------------------------------------------------------

  private needHost(pid: string) { if (pid !== this.hostPid) refuse('NOT_HOST', 'Only the host can do that'); }
  private needLobby() { if (this.phase !== 'lobby') refuse('IN_MATCH', 'The game has already started'); }
  setReady(pid: string, ready: boolean) { this.needLobby(); const s = this.seat(pid); if (!s) return refuse('NOT_SEATED', 'You are not at this table'); s.ready = ready || pid === this.hostPid; this.publish(); }
  setSide(pid: string, side: number) {
    this.needLobby(); const s = this.seat(pid);
    if (!s || !this.config.teams) return refuse('NOT_ALLOWED', 'This room does not use teams');
    if (side >= this.sideCount) refuse('NO_SIDE', 'No such team');
    if (s.side !== side && this.seats.filter((x) => x.side === side).length >= this.perSide) refuse('FULL', 'That team is full');
    s.side = side; this.publish();
  }
  bindTeam(pid: string, side: number, team: TeamRef | null) {
    this.needLobby(); const s = this.seat(pid);
    if (!this.config.teams || !s || side >= this.sideCount || (s.side !== side && pid !== this.hostPid)) refuse('NOT_ALLOWED', 'Join that side first');
    if (team && this.teams.some((t, i) => t?.id === team.id && i !== side)) refuse('NOT_ALLOWED', 'That team is already playing on another side');
    this.teams[side] = team; this.publish();
  }
  configure(by: string, input: RoomConfigInput) {
    this.needHost(by); this.needLobby();
    if (this.kind !== 'custom') refuse('NOT_ALLOWED', 'These settings are fixed');
    const next = normalizeRoom(input, this.config);
    if (next.seats < this.humans.length) refuse('TOO_SMALL', 'There are more players here than that');
    const reshape = next.teams !== this.config.teams || next.sides !== this.config.sides || next.teamSize !== this.config.teamSize || next.seats !== this.config.seats;
    this.config = next;
    if (reshape) {
      while (this.seats.length > next.seats) this.seats.splice(this.seats.map((s) => !!s.bot).lastIndexOf(true), 1);
      const all = this.seats; this.seats = []; for (const s of all) { s.side = this.freeSide(); this.seats.push(s); }
      this.teams = Array.from({ length: this.sideCount }, () => null);
    }
    // Everybody must agree to the rules that will actually be played.
    for (const s of this.humans) if (s.pid !== this.hostPid) s.ready = false;
    this.publish();
  }
  start(by: string) {
    this.needHost(by); this.needLobby();
    if (this.seats.length < 2) refuse('TOO_FEW', 'You need at least two players');
    if (this.config.teams && Array.from({ length: this.sideCount }, (_, i) => this.seats.filter((s) => s.side === i).length).some((n) => n !== this.perSide)) refuse('UNEVEN', 'Every team needs a full set of players. Add computer players to fill the gaps.');
    if (this.humans.some((s) => !s.ready || !s.connected)) refuse('NOT_READY', 'Wait until everybody is ready');
    this.begin();
  }
  /** Rooms filled by matchmaking or a challenge start by themselves. */
  startSoon(ms = this.env.pace.autoStart) { this.startsAt = this.env.clock.now() + ms; this.timer('start', ms, () => { this.startsAt = null; if (this.phase === 'lobby') this.begin(); }); this.publish(); }
  /** Tournament matches wait for both sides and end in a walkover when one never shows up. */
  openCheckIn() { this.checkInAt = this.env.clock.now() + this.env.pace.checkIn; this.timer('checkin', this.env.pace.checkIn, () => this.tryCheckIn(true)); this.publish(); this.tryCheckIn(false); }
  private tryCheckIn(final: boolean) {
    if (this.phase !== 'lobby' || this.checkInAt === null) return;
    const here = (side: number) => this.seats.some((s) => s.side === side && s.connected);
    if (!final && !this.seats.every((s) => s.connected)) return;
    this.stop('checkin'); this.checkInAt = null;
    if (here(0) && here(1)) { for (const s of this.seats) if (!s.connected) s.autopilot = true; this.startSoon(final ? 1000 : this.env.pace.autoStart); return; }
    this.walkover?.(here(1) ? 1 : 0); this.close('The other side did not turn up in time');
  }
  walkover: ((side: number) => void) | null = null;

  // ---- match -------------------------------------------------------------

  private begin() {
    const extra = this.challenge ? findChallenge(this.challenge, this.env.clock.now())?.setup.extraCards ?? 0 : 0;
    this.stop('start'); this.startsAt = null; this.result = null;
    this.match = createMatch(`${this.code}-${this.env.clock.now().toString(36)}`, this.seats.map((s) => ({ pid: s.pid, side: s.side, extraCards: s.bot ? 0 : extra })), this.config.match, this.env.clock.now(), this.env.rand);
    this.phase = 'match'; this.makeBots(); this.checkEmpty(); this.publish(); this.nextRound();
  }
  /** Every seat gets a computer brain that watches from the start, so it can step in for a lost player. */
  private makeBots() { this.bots = new Map(this.seats.map((s) => [s.pid, new Bot(s.pid, s.bot ?? 'medium', seededRand(this.env.rand()))])); }
  private nextRound() { this.stop('next'); this.after(startRound(this.match!, this.env.rand)); }
  private scheduleNext() { const ms = this.env.pace.nextRound * this.haste; this.deadline = this.env.clock.now() + ms; this.timer('next', ms, () => this.nextRound()); }
  private get haste() { return this.env.quiet(this) ? 0.2 : 1; }

  move(pid: string, v: number, move: Move) {
    if (this.phase !== 'match' || this.match?.status !== 'round') refuse('NO_GAME', 'No round is in progress');
    // Declaring and catching are races by nature; everything else must match what the player was looking at.
    if (v !== this.match!.round!.v && move.t !== 'uno' && move.t !== 'catch') refuse('STALE', 'The table changed before your move arrived');
    const s = this.seat(pid); if (s) { s.idle = 0; s.autopilot = false; }
    this.apply(pid, move);
  }
  private apply(pid: string, move: Move) {
    const ev = (() => { try { return playMove(this.match!, pid, move, this.env.rand, this.env.clock.now()); } catch (e) { if (e instanceof RuleError) return refuse(e.code, e.message); throw e; } })();
    this.after(ev);
  }

  /** Runs after every change: updates clocks, tells everybody, and wakes the computer players. */
  private after(ev: GameEvent[]) {
    const m = this.match; if (!m || this.dead) return;
    for (const [pid, b] of this.bots) b.observe(ev.map((e) => redact(e, pid)));
    const r = m.round;
    if (m.status === 'round' && r) {
      const key = `${m.roundNo}:${r.turn}:${r.phase === 'drawn' ? 'd' : ''}:${r.seats[r.turn]!.stats.turns}`;
      if (key !== this.turnKey) {
        this.turnKey = key; const secs = r.rules.turnSeconds;
        if (secs) { this.deadline = this.env.clock.now() + secs * 1000; this.timer('turn', secs * 1000 + 400, () => this.timeout()); }
        else { this.deadline = null; this.stop('turn'); }
      }
      this.wakeBots();
    } else { this.stop('turn'); this.stop('bot'); this.turnKey = ''; if (m.status === 'between') this.scheduleNext(); else this.deadline = null; }
    this.sendGame(ev);
    if (m.status === 'over') this.finish();
    else this.env.changed(this);
  }
  private timeout() {
    const m = this.match!; if (m.status !== 'round') return;
    const s = this.seat(m.round!.seats[m.round!.turn]!.pid)!;
    // Two missed turns in a row and the computer takes over until the player acts again.
    if (++s.idle >= 2 && !s.autopilot) { s.autopilot = true; this.publish(); }
    this.apply(s.pid, timeoutMove(m.round!));
  }
  private wakeBots() {
    this.stop('bot');
    const m = this.match!, r = m.round!, { botMin, botMax } = this.env.pace, driven = (pid: string) => { const s = this.seat(pid)!; return !!s.bot || s.autopilot; };
    const wait = (botMin + (this.env.rand() % Math.max(1, botMax - botMin))) * this.haste, slip = r.seats.some((s) => s.vulnerable && !driven(s.pid));
    // If a computer player ever picked something illegal, the default move keeps the table going.
    const play = (pid: string, mv: Move) => { try { this.apply(pid, mv); } catch (e) { if (!(e instanceof HubError)) throw e; if (this.match?.round?.seats[this.match.round.turn]?.pid === pid) this.apply(pid, timeoutMove(this.match.round)); else this.wakeBots(); } };
    const act = (pid: string, mv: Move, ms: number) => this.timer('bot', ms, () => play(pid, mv));
    for (const s of r.seats) if (driven(s.pid)) {
      const mv = this.bots.get(s.pid)!.react(viewFor(m, s.pid));
      // A person who forgot to declare always gets a fair moment to notice.
      if (mv) return act(s.pid, mv, slip ? wait + botMin : wait * 0.7);
    }
    const turn = r.seats[r.turn]!.pid;
    if (driven(turn)) this.timer('bot', slip ? wait + botMin * 1.5 : wait, () => play(turn, this.bots.get(turn)!.decide(viewFor(m, turn))));
  }
  private finish() {
    this.result = matchResult(this.match!); this.phase = 'ended';
    for (const s of this.seats) { s.ready = !!s.bot || s.pid === this.hostPid; s.autopilot = false; }
    this.env.finished(this, this.result); this.publish();
    this.timer('ended', this.env.pace.ended, () => { if (this.phase === 'ended') this.close('The room closed after the match'); });
    this.checkEmpty();
  }
  again(pid: string) {
    if (this.phase !== 'ended') refuse('IN_MATCH', 'The match is still going');
    if (this.kind === 'queue' || this.kind === 'tourney') refuse('NOT_ALLOWED', 'This match cannot be replayed');
    if (this.kind === 'custom') this.needHost(pid);
    this.stop('ended'); this.seats = this.seats.filter((s) => !s.left); this.phase = 'lobby'; this.match = null; this.result = null; this.publish();
    if (this.kind === 'challenge') this.startSoon(500);
  }

  // ---- talking to people --------------------------------------------------

  chat(p: Person, text: string, team: boolean) {
    if (!this.config.chat) refuse('CHAT_OFF', 'Chat is switched off in this room');
    const msg = cleanChat(text); if (!msg) return;
    const from = this.seat(p.pid), out: Push = { t: 'chat', pid: p.pid, name: p.name, text: msg, team: team && !!from && this.config.teams, at: this.env.clock.now() };
    // Spectators may not whisper to players during a match.
    if (!from && this.phase === 'match') refuse('NOT_ALLOWED', 'Spectators cannot chat during a match');
    for (const x of this.everybody()) if (!(out as { team: boolean }).team || this.seat(x.pid)?.side === from!.side) this.env.push(x.pid, out);
  }
  emote(pid: string, id: Emote) { if (!this.seat(pid)) refuse('NOT_SEATED', 'Only players can use expressions'); for (const x of this.everybody()) this.env.push(x.pid, { t: 'emote', pid, id }); }
  private everybody(): Person[] { return [...this.humans.filter((s) => !s.left), ...this.spectators]; }

  view(): RoomView {
    return {
      code: this.code, kind: this.kind, config: this.config, phase: this.phase, hostPid: this.hostPid, spectators: this.spectators, teams: this.teams, ranked: this.ranked, tourney: this.tourney, challenge: this.challenge,
      startsAt: this.startsAt, checkIn: this.checkInAt, result: this.result,
      seats: this.seats.map(({ pid, name, avatar, frame, side, bot, ready, connected, autopilot, rating }) => ({ pid, name, avatar, frame, side, bot, ready, connected, autopilot, ...(rating === undefined ? {} : { rating }) })),
    };
  }
  summary(): RoomSummary {
    const { name, teams, sides, teamSize, seats, match, spectators } = this.config;
    return { code: this.code, name, host: this.seat(this.hostPid ?? '')?.name ?? '', players: this.seats.length, seats, phase: this.phase, teams, sides, teamSize, format: match.format, spectators };
  }
  private publish() { if (this.dead) return; const room = this.view(); for (const p of this.everybody()) this.env.push(p.pid, { t: 'room', room }); this.env.changed(this); }
  private gameFor(pid: string, ev: GameEvent[]): Push {
    const seated = this.match!.players.some((p) => p.pid === pid), view = viewFor(this.match!, seated ? pid : null);
    return { t: 'game', view: { ...view, deadline: this.deadline, hostNow: this.env.clock.now() }, ev: ev.map((e) => redact(e, seated ? pid : null)) };
  }
  private sendGame(ev: GameEvent[]) { for (const p of this.everybody()) if (this.env.online(p.pid)) this.env.push(p.pid, this.gameFor(p.pid, ev)); }
  /** Sends one person the whole current picture: used after joining and reconnecting. */
  sync(pid: string) { this.env.push(pid, { t: 'room', room: this.view() }); if (this.match && this.phase !== 'lobby') this.env.push(pid, this.gameFor(pid, [])); }
}
