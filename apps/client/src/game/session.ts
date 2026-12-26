import type { GameEvent, GameView, Move } from '@yek/engine';
import { GameClient, type ClientOptions, type Emote, type LinkState, type Person, type Push, type Req, type RequestType, type Reward, type RoomSummary, type RoomView, type TourneyView } from '@yek/net';
import { createStore, useStore, type Store } from '../lib/store.ts';
import { toast } from '../lib/toast.ts';
import { profile, recordLocal, recordLocalCup } from './profile.ts';

export type Mode = 'online' | 'lan' | 'local';
export type ResultPush = Extract<Push, { t: 'result' }>;
export type CupSummary = Extract<Push, { t: 'tourneys' }>['list'][number];
export interface ChatLine { id: number; pid: string; name: string; text: string; team: boolean; at: number }
export interface SessionState {
  mode: Mode; link: LinkState; latency: number; me: Person | null; hostName: string; lastError: string;
  room: RoomView | null; game: GameView | null; result: ResultPush | null; chat: ChatLine[]; unread: number; emotes: Record<string, { id: Emote; n: number }>;
  rooms: RoomSummary[]; cups: CupSummary[]; cup: Record<string, TourneyView>; queue: { mode: string; waiting: number; since: number } | null;
}
const blank = (mode: Mode): SessionState => ({ mode, link: 'idle', latency: 0, me: null, hostName: '', lastError: '', room: null, game: null, result: null, chat: [], unread: 0, emotes: {}, rooms: [], cups: [], cup: {}, queue: null });

/**
 * One connection to a hub and everything it has told us. The screens only ever talk to a Session, so
 * they do not know or care whether the hub is on the internet, on the local network or in this app.
 */
export class Session {
  readonly store: Store<SessionState>; client: GameClient | null = null;
  private lines = 0; private seats = new Map<string, Person & { bot: string | null }>();
  private watchers = new Set<(ev: GameEvent[], prev: GameView | null, next: GameView) => void>();
  onSocial: (() => void) | null = null; onInvite: ((from: Person, code: string, room: string) => void) | null = null; onReward: ((r: Reward) => void) | null = null;
  constructor(readonly mode: Mode) { this.store = createStore(blank(mode)); }

  async connect(o: ClientOptions) {
    this.close(); const c = new GameClient(o); this.client = c; this.store.set({ ...blank(this.mode), link: 'connecting' });
    c.onState((link) => { if (this.client === c) this.store.set({ link, latency: c.latency, lastError: c.lastError, ...(link === 'lost' ? { room: null, game: null, queue: null } : {}) }); });
    c.onPush((m) => { if (this.client === c) this.take(m); });
    await c.connect();
  }
  close() { this.client?.close(); this.client = null; this.seats.clear(); this.store.set(blank(this.mode)); }

  /** Called with every batch of game events, for animation and sound. */
  onEvents(fn: (ev: GameEvent[], prev: GameView | null, next: GameView) => void) { this.watchers.add(fn); return () => { this.watchers.delete(fn); }; }

  private take(m: Push) {
    const s = this.store.get(), set = this.store.set;
    switch (m.t) {
      case 'welcome': return set({ me: m.you, hostName: m.hostName });
      case 'room': {
        if (!m.room) { if (m.reason) toast(m.reason); return set({ room: null, game: null, result: s.room ? null : s.result, chat: [], unread: 0, emotes: {} }); }
        for (const p of m.room.seats) this.seats.set(p.pid, { ...p, bot: p.bot });
        const other = s.room?.code !== m.room.code;
        return set({ room: m.room, ...(other ? { chat: [], unread: 0, result: null, game: null } : {}), ...(m.room.phase === 'lobby' ? { game: null, result: null } : {}) });
      }
      case 'game': { const prev = s.game?.matchId === m.view.matchId ? s.game : null; set({ game: m.view }); for (const f of this.watchers) f(m.ev, prev, m.view); return; }
      case 'chat': return set({ chat: [...s.chat, { id: ++this.lines, ...m }].slice(-100), unread: m.pid === s.me?.pid ? s.unread : s.unread + 1 });
      case 'emote': { const n = ++this.lines; set({ emotes: { ...s.emotes, [m.pid]: { id: m.id, n } } }); setTimeout(() => this.store.set((x) => (x.emotes[m.pid]?.n === n ? { emotes: Object.fromEntries(Object.entries(x.emotes).filter(([k]) => k !== m.pid)) } : {})), 2600); return; }
      case 'result': {
        const reward = this.mode === 'online' ? m.reward : recordLocal(m.result, this.seats, { mode: this.mode, kind: m.kind, challenge: m.challenge, humans: m.humans, forfeited: m.forfeited });
        if (reward) this.onReward?.(reward);
        // Computers finish a match somebody walked out of. Its result is recorded, but must not cover the game being played now.
        if (s.game?.matchId === m.result.matchId) set({ result: { ...m, reward } }); return;
      }
      case 'rooms': return set({ rooms: m.rooms });
      case 'tourneys': return set({ cups: m.list });
      case 'tourney': set({ cup: { ...s.cup, [m.tourney.id]: m.tourney } }); if (this.mode !== 'online' && m.tourney.status === 'done') this.keepCup(m.tourney); return;
      case 'queue': return set({ queue: m.mode ? { mode: m.mode, waiting: m.waiting, since: m.since } : null });
      case 'notice': return toast(m.text);
      case 'invite': return this.onInvite?.(m.from, m.code, m.room);
      case 'social': return this.onSocial?.();
      default:
    }
  }
  private keepCup(t: TourneyView) {
    const rank = t.bracket?.ranking ?? [], name = (i: number) => t.entrants.find((e) => e.id === rank[i])?.name ?? null, mine = t.entrants.find((e) => e.members.includes(profile.get().pid));
    recordLocalCup({ id: t.id, name: t.name, at: t.endedAt ?? Date.now(), format: t.format, teamSize: t.teamSize, winner: name(0), runnerUp: name(1), place: mine ? rank.indexOf(mine.id) + 1 || null : null, mode: this.mode as 'lan' | 'local' });
  }

  request<T extends RequestType>(t: T, body: Req<T>): Promise<unknown> { return this.client ? this.client.request(t, body) : Promise.reject(new Error('Not connected')); }
  /** Sends a request and shows the host's reason when it is refused. Resolves to null in that case. */
  async act<T extends RequestType>(t: T, body: Req<T>): Promise<unknown> { try { return (await this.request(t, body)) ?? true; } catch (e) { toast((e as Error).message, 'bad'); return null; } }
  /** A stale move only means the table changed first; the newest state is already on its way. */
  async move(move: Move): Promise<boolean> {
    const g = this.store.get().game; if (!g) return false;
    try { await this.request('move', { v: g.v, move }); return true; } catch (e) { if ((e as { code?: string }).code === 'STALE') void this.request('sync', {}).catch(() => {}); else toast((e as Error).message, 'bad'); return false; }
  }
  read() { if (this.store.get().unread) this.store.set({ unread: 0 }); }
  /** Milliseconds left until a moment on the host's clock. */
  left(deadline: number | null) { return deadline === null ? null : deadline - (Date.now() + (this.client?.clockOffset ?? 0)); }
}
export const useSession = (s: Session) => useStore(s.store);
