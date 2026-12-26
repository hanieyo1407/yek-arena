import type { Hub, Wire } from './hub.ts';
import { PROTOCOL } from './protocol.ts';

export const LAN_PORT = 7777;
export type LanEvent =
  | { ev: 'open'; conn: number; addr: string; inbound: boolean } | { ev: 'message'; conn: number; text: string } | { ev: 'close'; conn: number }
  | { ev: 'found'; id: string; name: string; host: string; port: number; meta: Record<string, string> } | { ev: 'lost'; id: string };
export interface HostInfo {
  port: number; addresses: string[];
  /** False when the system refused multicast. Joining by address or code still works then. */
  advertised: boolean;
}

/** What each platform's native layer provides. Implemented in Rust, Java, Swift and Node. */
export interface LanBridge {
  kind: 'desktop' | 'android' | 'ios' | 'node';
  startHost(o: { port: number; name: string; meta: Record<string, string> }): Promise<HostInfo>;
  advertise(o: { name: string; meta: Record<string, string> }): Promise<void>;
  stopHost(): Promise<void>;
  connect(url: string): Promise<number>;
  send(conn: number, text: string): Promise<unknown>;
  close(conn: number): Promise<void>;
  startBrowse(): Promise<void>;
  stopBrowse(): Promise<void>;
  addresses(): Promise<string[]>;
  on(fn: (ev: LanEvent) => void): () => void;
}

/** Connects a hub to a native relay so that other devices can join it. */
export class LanHost {
  info: HostInfo | null = null;
  private peers = new Map<number, ReturnType<Hub['attach']>>();
  private off: (() => void) | null = null; private last = '';
  constructor(private hub: Hub, private bridge: LanBridge, private id: string, private name: string) {}

  async start(port = LAN_PORT): Promise<HostInfo> {
    this.off = this.bridge.on((ev) => {
      if (ev.ev === 'open' && ev.inbound) {
        // If the relay is gone these fail, and the players learn it from their own connection.
        const wire: Wire = { send: (t) => { this.bridge.send(ev.conn, t).catch(() => {}); }, close: () => { this.bridge.close(ev.conn).catch(() => {}); } };
        this.peers.set(ev.conn, this.hub.attach(wire));
      } else if (ev.ev === 'message') void this.peers.get(ev.conn)?.receive(ev.text);
      else if (ev.ev === 'close') { this.peers.get(ev.conn)?.closed(); this.peers.delete(ev.conn); }
    });
    try { this.info = await this.bridge.startHost({ port, name: this.name, meta: this.meta() }); } catch (e) { this.off(); throw e; }
    return this.info;
  }
  private meta(): Record<string, string> {
    const r = [...this.hub.rooms.values()].find((x) => x.kind === 'custom');
    const cups = [...this.hub.tourneys.all.values()].filter((t) => t.status === 'open').length;
    return { id: this.id, proto: String(PROTOCOL), players: String(r?.seats.length ?? 0), seats: String(r?.config.seats ?? 0), state: r?.phase ?? 'lobby', cups: String(cups) };
  }
  /** Keeps the advertisement in step with the room. Call it whenever the hub changes. */
  async refresh() {
    const meta = this.meta(), key = JSON.stringify(meta);
    if (!this.info || key === this.last) return;
    this.last = key; await this.bridge.advertise({ name: this.name, meta }).catch(() => {});
  }
  /** Re-reads this device's addresses, which change when it moves to another network. */
  async readdress() { if (this.info) this.info = { ...this.info, addresses: await this.bridge.addresses() }; return this.info; }
  async stop() { this.off?.(); for (const p of this.peers.values()) p.closed(); this.peers.clear(); this.info = null; await this.bridge.stopHost(); }
}

// ---- LAN codes ---------------------------------------------------------------------
// A code is the host's private address itself, so typing one needs no discovery and no lookup service.

const SYMBOLS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** The last symbol checks the rest, so that a typing mistake is noticed. */
function symbols(value: bigint, length: number) { let n = value * 32n + (value % 29n), s = ''; for (let i = 0; i < length; i++) { s = SYMBOLS[Number(n % 32n)] + s; n /= 32n; } return s; }

/** Six or seven characters for the usual private IPv4 addresses, nine for any other, with a port from 7777 to 7792. Null for other ports. */
export function lanCode(ip: string, port: number): string | null {
  const o = ip.split('.').map(Number), slot = port - LAN_PORT;
  if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255) || slot < 0 || slot > 15) return null;
  const [a, b, c, d] = o as [number, number, number, number];
  const kind = a === 192 && b === 168 ? 0 : a === 172 && b >= 16 && b < 32 ? 1 : a === 10 ? 2 : -1;
  if (kind < 0) return symbols(BigInt(((a * 256 + b) * 256 + c) * 256 + d) * 16n + BigInt(slot), 9);
  const host = (kind === 0 ? 0 : kind === 1 ? b - 16 : b) * 65536 + c * 256 + d, bits = kind === 0 ? 16 : 24;
  return symbols((BigInt(kind) << BigInt(bits + 4)) + BigInt(host) * 16n + BigInt(slot), kind === 0 ? 6 : 7);
}
export function parseLanCode(code: string): { host: string; port: number } | null {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (![6, 7, 9].includes(c.length)) return null;
  let n = 0n;
  for (const ch of c) { const v = SYMBOLS.indexOf(ch); if (v < 0) return null; n = n * 32n + BigInt(v); }
  const check = n % 32n; n /= 32n; if (n % 29n !== check) return null;
  if (c.length === 9) { const ip = n / 16n; return ip < 1n << 32n ? { host: [24n, 16n, 8n, 0n].map((k) => (ip >> k) & 255n).join('.'), port: LAN_PORT + Number(n % 16n) } : null; }
  const bits = BigInt(c.length === 6 ? 16 : 24), port = LAN_PORT + Number(n % 16n), host = Number((n / 16n) % (1n << bits)), kind = Number(n / 16n >> bits);
  const x = host >> 16, tail = `${(host >> 8) & 255}.${host & 255}`;
  if (c.length === 6) return kind === 0 ? { host: `192.168.${tail}`, port } : null;
  return kind === 1 && x < 16 ? { host: `172.${16 + x}.${tail}`, port } : kind === 2 ? { host: `10.${x}.${tail}`, port } : null;
}
/** Accepts a LAN code, `address`, `address:port` or a full `ws://` URL. */
export function parseLanTarget(text: string): { host: string; port: number } | null {
  const t = text.trim().replace(/^(ws|http):\/\//i, '').replace(/\/.*$/, ''), m = /^([a-z0-9-]+(?:\.[a-z0-9-]+)+|localhost)(?::(\d{1,5}))?$/i.exec(t);
  if (!m) return parseLanCode(t);
  const port = m[2] ? Number(m[2]) : LAN_PORT, parts = m[1]!.split('.');
  if (port < 1 || port > 65535 || (/^[\d.]+$/.test(m[1]!) && (parts.length !== 4 || parts.some((p) => Number(p) > 255)))) return null;
  return { host: m[1]!, port };
}
