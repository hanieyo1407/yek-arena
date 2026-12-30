import { PROTOCOL, type Push, type Req, type RequestType } from './protocol.ts';

/** The smallest thing a network has to provide. */
export interface Socket { send(text: string): void; close(): void; onmessage: ((text: string) => void) | null; onclose: (() => void) | null }
export type Dial = () => Promise<Socket>;
export type LinkState = 'idle' | 'connecting' | 'online' | 'reconnecting' | 'lost';
export class RequestError extends Error { constructor(public code: string, message: string) { super(message); } }

interface Waiting { retry: boolean; text: string; ok(d: unknown): void; no(e: Error): void }
export interface ClientOptions {
  dial: Dial; hello: () => Omit<Req<'hello'>, 'proto'>;
  /** Stop trying after this long without a connection. */
  giveUpMs?: number; heartbeatMs?: number;
}
/** Refusals that trying again cannot fix. */
const FATAL = new Set(['VERSION', 'ID_TAKEN', 'AUTH', 'NO_ID', 'BUSY']);

/** A connection to a hub that repairs itself: it redials, says hello again and repeats unanswered requests. */
export class GameClient {
  state: LinkState = 'idle'; latency = 0; lastError = '';
  /** Add to the local clock to get the host's clock. */
  clockOffset = 0;
  private socket: Socket | null = null;
  private waiting = new Map<string, Waiting>();
  private epoch = Math.random().toString(36).slice(2, 9);
  private seq = 0; private heard = 0; private attempt = 0; private downSince = 0; private closed = false;
  private beat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private pushes = new Set<(m: Push) => void>();
  private states = new Set<(s: LinkState) => void>();
  constructor(private o: ClientOptions) {}

  onPush(fn: (m: Push) => void) { this.pushes.add(fn); return () => { this.pushes.delete(fn); }; }
  onState(fn: (s: LinkState) => void) { this.states.add(fn); return () => { this.states.delete(fn); }; }
  private set(s: LinkState) { if (s !== this.state) { this.state = s; for (const f of this.states) f(s); } }

  /** Resolves once the hub has accepted us and rejects if the first attempt fails. */
  async connect(): Promise<void> {
    this.closed = false; this.set('connecting');
    try { await this.open(); } catch (e) { this.set('lost'); throw e; }
  }

  private async open() {
    const s = await this.o.dial();
    if (this.closed) { s.close(); throw new RequestError('CLOSED', 'Closed'); }
    this.socket = s; this.heard = Date.now();
    const i = this.id();
    await new Promise<void>((ok, no) => {
      const limit = setTimeout(() => { s.close(); no(new RequestError('TIMEOUT', 'The host did not answer')); }, 8000);
      s.onclose = () => { clearTimeout(limit); no(new RequestError('CLOSED', 'The connection was closed')); this.down(s); };
      s.onmessage = (text) => {
        this.heard = Date.now();
        let m: Push; try { m = JSON.parse(text) as Push; } catch { return; }
        if (m.t === 'ok' && m.i === i) { clearTimeout(limit); ok(); }
        else if (m.t === 'err' && m.i === i) {
          clearTimeout(limit); no(new RequestError(m.code, m.msg));
          if (FATAL.has(m.code)) this.fail(m.msg);
        } else this.take(m);
      };
      s.send(JSON.stringify({ i, t: 'hello', proto: PROTOCOL, ...this.o.hello() }));
    });
    this.attempt = 0; this.lastError = ''; this.set('online');
    // Same ids as before: the hub repeats its answer instead of acting twice.
    for (const w of this.waiting.values()) s.send(w.text);
    this.startHeartbeat(s);
  }
  private startHeartbeat(s: Socket) {
    if (this.beat) clearInterval(this.beat);
    const every = this.o.heartbeatMs ?? 4000;
    this.beat = setInterval(() => {
      if (Date.now() - this.heard > every * 2.5) { s.onclose = null; s.close(); this.down(s); return; }
      const t0 = Date.now();
      this.request('ping', {}).then((d) => { this.latency = Date.now() - t0; if (typeof d === 'number') this.clockOffset = d - Date.now() + this.latency / 2; }, () => {});
    }, every);
  }
  private take(m: Push) {
    if (m.t === 'ok') { const w = this.waiting.get(m.i); this.waiting.delete(m.i); w?.ok(m.d); return; }
    if (m.t === 'err') { const w = m.i ? this.waiting.get(m.i) : undefined; if (m.i) this.waiting.delete(m.i); w?.no(new RequestError(m.code, m.msg)); return; }
    if (m.t === 'welcome') this.clockOffset = m.now - Date.now();
    for (const f of this.pushes) f(m);
    if (m.t === 'bye') this.fail(m.reason);
  }
  private fail(why: string) { this.lastError = why; this.closed = true; this.teardown(); this.set('lost'); }
  private teardown() {
    if (this.beat) clearInterval(this.beat); if (this.retry) clearTimeout(this.retry); this.beat = this.retry = null;
    const s = this.socket; this.socket = null;
    if (s) { s.onclose = null; s.onmessage = null; s.close(); }
    const left = [...this.waiting.values()]; this.waiting.clear();
    for (const w of left) w.no(new RequestError('CLOSED', 'The connection was closed'));
  }
  private down(s: Socket) {
    if (this.socket !== s || this.closed) return;
    this.socket = null; if (this.beat) clearInterval(this.beat); this.beat = null;
    if (this.state !== 'online') return; // open() is still running and reports the failure itself
    // A caller that rolls back on disconnect must not have its request replayed later.
    for (const [id, w] of this.waiting) {
      if (w.retry) continue;
      this.waiting.delete(id);
      w.no(new RequestError('CLOSED', 'The connection was closed'));
    }
    this.downSince = Date.now(); this.set('reconnecting'); this.again();
  }
  private again() {
    if (Date.now() - this.downSince > (this.o.giveUpMs ?? Infinity)) return this.fail('The host stopped responding');
    const wait = Math.min(5000, 400 * 2 ** this.attempt++) * (0.7 + Math.random() * 0.6);
    this.retry = setTimeout(() => { this.retry = null; this.open().catch(() => { if (!this.closed) { this.socket = null; this.again(); } }); }, wait);
  }
  /** Tries again right now, for example after the device changed networks or woke up. */
  kickstart() {
    const s = this.socket;
    if (s && this.state === 'online') { s.onclose = null; s.close(); this.down(s); }
    else if (this.retry) { clearTimeout(this.retry); this.attempt = 0; this.again(); }
  }

  private id() { return `${this.epoch}:${++this.seq}`; }
  request<T extends RequestType>(t: T, body: Req<T>, { retry = true } = {}): Promise<unknown> {
    if ((!retry && this.state !== 'online') || this.closed || this.state === 'idle' || this.state === 'lost') return Promise.reject(new RequestError('CLOSED', 'Not connected'));
    const i = this.id(), text = JSON.stringify({ ...body, i, t });
    return new Promise((ok, no) => {
      const limit = setTimeout(() => { this.waiting.delete(i); no(new RequestError('TIMEOUT', 'The host did not answer in time')); }, 15_000);
      this.waiting.set(i, { retry, text, ok: (d) => { clearTimeout(limit); ok(d); }, no: (e) => { clearTimeout(limit); no(e); } });
      if (this.state === 'online') this.socket?.send(text);
    });
  }
  close() { this.closed = true; this.teardown(); this.set('idle'); }
}
