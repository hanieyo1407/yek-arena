import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { createInterface } from 'node:readline';
import type { HostInfo, LanBridge, LanEvent } from '@yek/net';
import { WebSocket, WebSocketServer } from 'ws';

const PORTS = 16;
export const localAddresses = () => Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a!.address);

/** A native relay driven over stdin and stdout: the desktop app's (Rust) or, in tests, the Android app's (Java). Includes automatic discovery. */
export function rustBridge(binary: string, args: string[] = []): LanBridge & { kill(): void } {
  const p = spawn(binary, args, { stdio: ['pipe', 'pipe', 'inherit'] }), subs = new Set<(ev: LanEvent) => void>(), waiting = new Map<number, { ok(v: never): void; no(e: Error): void }>(); let id = 0;
  createInterface({ input: p.stdout }).on('line', (line) => {
    const m = JSON.parse(line) as { id?: number; ok?: unknown; err?: string; ev?: string };
    if (m.ev) { for (const f of [...subs]) f(m as unknown as LanEvent); return; }
    const w = waiting.get(m.id!); waiting.delete(m.id!); if (m.err !== undefined) w?.no(new Error(m.err)); else w?.ok(m.ok as never);
  });
  // Ctrl+C reaches the relay as well, so it may already be gone when it is told to stop.
  let gone = ''; const lost = (why: string) => { gone ||= why; for (const w of waiting.values()) w.no(new Error(gone)); waiting.clear(); };
  p.on('exit', () => lost('The relay stopped')); p.on('error', (e) => lost(`The relay could not be started: ${e.message}`)); p.stdin.on('error', () => lost('The relay stopped'));
  const call = <T>(cmd: string, args: object = {}) => new Promise<T>((ok, no) => { if (gone) return no(new Error(gone)); waiting.set(++id, { ok, no }); p.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n'); });
  return {
    kind: 'node', startHost: (o) => call('startHost', o), advertise: (o) => call('advertise', o), stopHost: () => call('stopHost'), connect: (url) => call('connect', { url }),
    send: async (conn, text) => { p.stdin.write(JSON.stringify({ cmd: 'send', conn, text }) + '\n'); }, close: (conn) => call('close', { conn }), startBrowse: () => call('startBrowse'), stopBrowse: () => call('stopBrowse'),
    addresses: () => call('addresses'), on: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; }, kill: () => { p.kill('SIGKILL'); },
  };
}

/** Plain Node sockets for machines without the Rust relay. Cannot announce itself, so people join by code or address. */
export function nodeBridge(): LanBridge {
  const subs = new Set<(ev: LanEvent) => void>(), conns = new Map<number, WebSocket>(); let server: WebSocketServer | null = null, next = 1;
  const emit = (ev: LanEvent) => { for (const f of [...subs]) f(ev); };
  const adopt = (ws: WebSocket, addr: string, inbound: boolean) => { const conn = next++; conns.set(conn, ws); ws.on('message', (d) => emit({ ev: 'message', conn, text: d.toString() })); ws.on('close', () => { conns.delete(conn); emit({ ev: 'close', conn }); }); ws.on('error', () => ws.terminate()); emit({ ev: 'open', conn, addr, inbound }); return conn; };
  const none = async () => { throw new Error('Discovery is not available here'); };
  return {
    kind: 'node',
    async startHost(o): Promise<HostInfo> {
      for (let port = o.port; port < o.port + PORTS; port++) {
        const s = await new Promise<WebSocketServer | null>((ok) => { const w: WebSocketServer = new WebSocketServer({ port, host: '0.0.0.0', maxPayload: 65_536 }, () => ok(w)); w.on('error', () => ok(null)); }); if (!s) continue;
        server = s; s.on('connection', (ws, req) => { if (conns.size >= 40) ws.close(); else adopt(ws, req.socket.remoteAddress ?? '', true); }); return { port, addresses: localAddresses(), advertised: false };
      }
      throw new Error('No free port between 7777 and 7792');
    },
    advertise: async () => {}, stopHost: async () => { for (const c of conns.values()) c.close(); server?.close(); server = null; },
    connect: (url) => new Promise((ok, no) => { const ws = new WebSocket(url, { handshakeTimeout: 6000 }); ws.once('open', () => ok(adopt(ws, url, false))); ws.once('error', () => no(new Error('Could not reach the host'))); }),
    send: async (conn, text) => { conns.get(conn)?.send(text); }, close: async (conn) => { conns.get(conn)?.close(); }, startBrowse: none, stopBrowse: async () => {}, addresses: async () => localAddresses(),
    on: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
