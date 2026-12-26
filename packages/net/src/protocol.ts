import { BOT_LEVELS, COLORS, normalizeMatchConfig, type BotLevel, type Bracket, type Career, type Challenge, type Entrant, type GameEvent, type GameView, type MatchConfig, type MatchResult, type Move, type TourneyFormat } from '@yek/engine';
import { BadInput, bool, int, nullable, obj, oneOf, opt, str, type Check, type Infer } from './schema.ts';

/** Raised whenever a message changes shape. Host and client must agree. */
export const PROTOCOL = 1;
export const EMOTES = ['wave', 'nice', 'oops', 'laugh', 'think', 'hurry', 'angry', 'gg'] as const;
export type Emote = (typeof EMOTES)[number];

const pid = str(64, 1), level = oneOf(...BOT_LEVELS);
const move: Check<Move> = (v, p) => {
  const t = oneOf('play', 'draw', 'pass', 'uno', 'catch', 'challenge', 'accept')((v as { t?: unknown } | null)?.t, `${p}.t`);
  if (t === 'play') return { t, ...obj({ card: int(1, 1e6), color: opt(oneOf(...COLORS)), target: opt(pid), uno: opt(bool) })(v, p) };
  if (t === 'catch') return { t, ...obj({ target: pid })(v, p) };
  return { t };
};
const rules = obj({
  handSize: opt(int(3, 10)), stacking: opt(oneOf('off', 'same', 'mixed')), sevenZero: opt(bool), jumpIn: opt(bool), drawUntilPlayable: opt(bool), playDrawn: opt(bool),
  forcePlay: opt(bool), challengeWild4: opt(bool), unoPenalty: opt(int(0, 4)), turnSeconds: opt(int(0, 120)),
});
const matchCfg = obj({ format: opt(oneOf('classic', 'championship', 'survival', 'relay')), rules: opt(rules), target: opt(obj({ kind: oneOf('rounds', 'points'), n: int(1, 1000) })), lives: opt(int(1, 5)), laps: opt(int(1, 3)) });
const roomCfg = obj({
  name: opt(str(40)), visibility: opt(oneOf('public', 'private')), teams: opt(bool), sides: opt(int(2, 5)), teamSize: opt(int(1, 5)), seats: opt(int(2, 10)),
  spectators: opt(bool), chat: opt(bool), match: opt(matchCfg),
});

/** Every request a client may send. Anything not listed here is refused. */
export const REQUESTS = {
  hello: obj({ proto: int(0, 9999), token: opt(str(200)), pid: opt(pid), secret: opt(str(100)), name: opt(str(24)), avatar: opt(str(24)), frame: opt(str(24)) }),
  ping: obj({}),
  lobby: obj({ on: bool }),
  create: obj({ config: opt(roomCfg), challenge: opt(str(40)), bots: opt(int(0, 9)), botLevel: opt(level) }),
  join: obj({ code: str(12, 1), spectate: opt(bool) }),
  leave: obj({}), sync: obj({}),
  ready: obj({ ready: bool }),
  config: obj({ config: roomCfg }),
  seat: obj({ side: int(0, 4) }),
  bindTeam: obj({ side: int(0, 4), teamId: nullable(str(64)) }),
  kick: obj({ pid }),
  addBot: obj({ level, side: opt(int(0, 4)) }),
  removeBot: obj({ pid }),
  start: obj({}), again: obj({}),
  move: obj({ v: int(0, 1e9), move }),
  chat: obj({ text: str(300, 1), team: opt(bool) }),
  emote: obj({ id: oneOf(...EMOTES) }),
  invite: obj({ pid }),
  queue: obj({ mode: str(20, 1) }), unqueue: obj({}),
  tCreate: obj({ name: str(40, 1), format: oneOf('single', 'double', 'robin'), visibility: oneOf('public', 'private'), teamSize: int(1, 5), max: int(2, 32), match: opt(matchCfg), startsAt: opt(int(0, 1e14)) }),
  tJoin: obj({ id: str(40, 1), team: opt(str(24)), teamId: opt(str(64)) }),
  tLeave: obj({ id: str(40, 1) }), tStart: obj({ id: str(40, 1) }), tCancel: obj({ id: str(40, 1) }),
  tBot: obj({ id: str(40, 1), level }), tRemove: obj({ id: str(40, 1), entrant: str(64, 1) }),
  tWatch: obj({ id: str(40, 1), on: bool }), tEnter: obj({ id: str(40, 1) }),
};
export type RequestType = keyof typeof REQUESTS;
export type Req<T extends RequestType> = ReturnType<(typeof REQUESTS)[T]>;
export type AnyRequest = { [T in RequestType]: { i: string; t: T } & Req<T> }[RequestType];

export function parseRequest(text: string): AnyRequest {
  if (text.length > 16_384) throw new BadInput('Message is too large');
  let v: unknown; try { v = JSON.parse(text); } catch { throw new BadInput('Not valid JSON'); }
  const head = obj({ i: str(40, 1), t: str(20, 1) })(v, '');
  if (!Object.hasOwn(REQUESTS, head.t)) throw new BadInput(`Unknown request ${head.t}`);
  return { ...head, ...REQUESTS[head.t as RequestType](v, '') } as AnyRequest;
}

export interface RoomConfig {
  name: string; visibility: 'public' | 'private';
  /** Team play with `sides` teams of `teamSize`; otherwise `seats` individual players. */
  teams: boolean; sides: number; teamSize: number; seats: number;
  spectators: boolean; chat: boolean; match: MatchConfig;
}
export type RoomConfigInput = Infer<{ [K in keyof RoomConfig]: Check<RoomConfig[K] | undefined> }> | (Omit<Partial<RoomConfig>, 'match'> & { match?: Parameters<typeof normalizeMatchConfig>[0] });
export function normalizeRoom(input: RoomConfigInput | undefined, base?: RoomConfig): RoomConfig {
  const i = (input ?? {}) as Omit<Partial<RoomConfig>, 'match'> & { match?: Partial<MatchConfig> }, b = base;
  const c: RoomConfig = {
    name: clean(i.name ?? b?.name ?? '', 40) || 'Game room', visibility: i.visibility ?? b?.visibility ?? 'public', teams: i.teams ?? b?.teams ?? false,
    sides: i.sides ?? b?.sides ?? 2, teamSize: i.teamSize ?? b?.teamSize ?? 2, seats: i.seats ?? b?.seats ?? 4, spectators: i.spectators ?? b?.spectators ?? true, chat: i.chat ?? b?.chat ?? true,
    match: normalizeMatchConfig({ ...b?.match, ...i.match, rules: { ...b?.match.rules, ...i.match?.rules } }),
  };
  if (c.teams) {
    while (c.sides * c.teamSize > 10) c.teamSize--;
    c.seats = c.sides * c.teamSize;
  } else if (c.match.format === 'relay') c.match.format = 'classic';
  return c;
}

export type RoomKind = 'custom' | 'queue' | 'tourney' | 'challenge';
export interface Person { pid: string; name: string; avatar: string; frame: string }
export interface SeatView extends Person { side: number; bot: BotLevel | null; ready: boolean; connected: boolean; autopilot: boolean; rating?: number }
export interface TeamRef { id: string; name: string; tag: string; emblem: string }
export interface RoomView {
  code: string; kind: RoomKind; config: RoomConfig; phase: 'lobby' | 'match' | 'ended'; hostPid: string | null; seats: SeatView[]; spectators: Person[];
  teams: (TeamRef | null)[]; ranked: boolean; tourney: { id: string; match: string; name: string } | null; challenge: string | null; startsAt: number | null; checkIn: number | null;
  result: MatchResult | null;
}
export interface RoomSummary { code: string; name: string; host: string; players: number; seats: number; phase: RoomView['phase']; teams: boolean; sides: number; teamSize: number; format: MatchConfig['format']; spectators: boolean }
export interface TourneyEntrant extends Entrant { bot: BotLevel | null }
export interface TourneyView {
  id: string; code: string; name: string; format: TourneyFormat; visibility: 'public' | 'private'; hostPid: string; hostName: string; teamSize: number; max: number; config: MatchConfig;
  startsAt: number | null; status: 'open' | 'running' | 'done' | 'cancelled'; entrants: TourneyEntrant[]; people: Record<string, Person>; bracket: Bracket | null; live: Record<string, string>; createdAt: number; endedAt: number | null;
}
export type HubMode = 'online' | 'lan' | 'local';
export interface Reward { xp: number; ratingDelta: number | null; rating: number | null; achievements: string[]; challenge: { id: string; progress: number; goal: number; completed: boolean } | null; career?: Career }

/** Everything a host may send. */
export type Push =
  | { t: 'ok'; i: string; d?: unknown } | { t: 'err'; i: string | null; code: string; msg: string }
  | { t: 'welcome'; you: Person; mode: HubMode; hostName: string; now: number }
  | { t: 'rooms'; rooms: RoomSummary[] } | { t: 'room'; room: RoomView | null; reason?: string }
  | { t: 'game'; view: GameView; ev: GameEvent[] }
  | { t: 'chat'; pid: string; name: string; text: string; team: boolean; at: number } | { t: 'emote'; pid: string; id: Emote }
  | { t: 'result'; result: MatchResult; reward: Reward | null; kind: RoomKind; challenge: string | null; humans: number; forfeited: boolean }
  | { t: 'queue'; mode: string | null; waiting: number; since: number }
  | { t: 'invite'; from: Person; code: string; room: string }
  | { t: 'tourneys'; list: Omit<TourneyView, 'people' | 'bracket' | 'live'>[] } | { t: 'tourney'; tourney: TourneyView }
  | { t: 'social' } | { t: 'notice'; text: string } | { t: 'bye'; reason: string };
export type { Challenge };

const BLOCKED = /\b(fuck\w*|shit\w*|cunt\w*|bitch\w*|nigg\w*|fagg?\w*|whore\w*|rape\w*)\b/gi;
/** Removes control and direction-override characters and trims. */
export const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const cleanChat = (s: string) => clean(s, 200).replace(BLOCKED, (w) => '*'.repeat(w.length));
