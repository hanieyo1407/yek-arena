import { Bot, redact, seededRand, type Card, type GameView } from '@yek/engine';
import { GameClient, Hub, memoryDial, type Dial, type HubOptions, type Pace, type Push, type RoomView, type TourneyView } from '../src/index.ts';

export const FAST: Partial<Pace> = { botMin: 0, botMax: 1, nextRound: 2, grace: 40, empty: 80, checkIn: 60, autoStart: 2, ended: 400 };
export const hub = (o: Partial<HubOptions> = {}) => new Hub({ mode: 'lan', rate: 1e7, ...o, pace: { ...FAST, ...o.pace } });
export const until = async (f: () => unknown, ms = 15_000, what = 'condition') => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 2)); } };

/** A person at a device: a real GameClient plus a brain that plays through the public protocol only. */
export class Player {
  client: GameClient; room: RoomView | null = null; view: GameView | null = null; log: Push[] = []; tourneys = new Map<string, TourneyView>(); errors: string[] = [];
  known = new Set<number>(); leaks: string[] = []; auto = false; private brain: Bot;
  constructor(public pid: string, dial: Dial, o: { giveUpMs?: number; heartbeatMs?: number; secret?: string } = {}) {
    this.brain = new Bot(pid, 'medium', seededRand(pid));
    this.client = new GameClient({ dial, hello: () => ({ pid, secret: o.secret ?? `secret-of-${pid}-0123456789`, name: pid, avatar: 'fox', frame: 'plain' }), ...o });
    this.client.onPush((m) => {
      this.log.push(m); if (this.log.length > 3000) this.log.splice(0, 1000);
      if (m.t === 'room') this.room = m.room; if (m.t === 'tourney') this.tourneys.set(m.tourney.id, m.tourney);
      if (m.t === 'game') { this.audit(m); this.view = m.view; this.brain.observe(m.ev.map((e) => redact(e, pid))); if (this.auto) void this.act(); }
    });
  }
  /** Fails on any card face this player has no right to see. */
  private audit(m: Extract<Push, { t: 'game' }>) {
    const v = m.view, ok = new Set<number>([...v.hand, ...v.recent, ...(v.top ? [v.top] : [])].map((c) => c.id));
    if (v.you !== null && v.you !== this.pid) this.leaks.push(`view for ${v.you}`);
    if (v.you === null && v.hand.length) this.leaks.push('spectator got a hand');
    if (v.reveal && v.phase !== 'over') this.leaks.push('hands revealed early');
    if (v.reveal) for (const h of Object.values(v.reveal)) for (const c of h) ok.add(c.id);
    for (const e of m.ev) { if (e.e === 'play') ok.add(e.card.id); if (e.e === 'deal') ok.add(e.top.id); if (e.e === 'draw' && e.cards && e.pid !== this.pid) this.leaks.push(`saw ${e.pid} draw`); if (e.e === 'draw' && e.pid === this.pid) e.cards?.forEach((c) => ok.add(c.id)); }
    const walk = (x: unknown): void => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { const c = x as Card; if (typeof c.id === 'number' && 'k' in c && !ok.has(c.id)) this.leaks.push(`card ${c.id}`); Object.values(x).forEach(walk); } };
    walk(m);
    // The number of facts about others is fixed: no field beyond the public ones.
    for (const p of v.players) if (Object.keys(p).sort().join() !== 'count,inRound,pid,roundsWon,side,uno,vulnerable') this.leaks.push('extra player fields');
  }
  async act() {
    const v = this.view!; if (v.status !== 'round' || this.client.state !== 'online') return;
    const mv = this.brain.react(v) ?? (v.turn === this.pid ? this.brain.decide(v) : null); if (!mv) return;
    await this.req('move', { v: v.v, move: mv }).catch((e: { code: string }) => { this.errors.push(e.code); if (e.code === 'STALE' && this.view === v) void this.req('sync', {}); });
  }
  req: GameClient['request'] = (t, b) => this.client.request(t, b);
  connect() { return this.client.connect(); }
  result() { return this.log.findLast((m) => m.t === 'result') as Extract<Push, { t: 'result' }> | undefined; }
}
export const join = async (h: Hub, ...names: string[]) => { const list = names.map((n) => new Player(n, memoryDial(h))); for (const p of list) await p.connect(); return list; };
