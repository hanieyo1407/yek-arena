import type { Dial, Socket } from './client.ts';
import type { Hub } from './hub.ts';
import type { LanBridge, LanEvent } from './lan.ts';

/** Any standard WebSocket: browsers, WebViews, and Node when given an implementation. */
export const webSocketDial = (url: string | (() => string), WS: typeof WebSocket = globalThis.WebSocket): Dial => () => new Promise((ok, no) => {
  let ws: WebSocket; try { ws = new WS(typeof url === 'string' ? url : url()); } catch (e) { return no(e as Error); }
  const s: Socket = { send: (t) => { if (ws.readyState === 1) ws.send(t); }, close: () => ws.close(), onmessage: null, onclose: null };
  const failed = () => { clearTimeout(limit); no(new Error('Could not reach the host')); };
  const limit = setTimeout(() => { ws.close(); no(new Error('The host did not answer')); }, 8000);
  ws.onopen = () => { clearTimeout(limit); ok(s); };
  ws.onmessage = (e) => s.onmessage?.(String(e.data));
  ws.onerror = failed;
  ws.onclose = () => { failed(); s.onclose?.(); };
});

/** Straight function calls into a hub in the same process: offline play, and a LAN host's own seat. */
export const memoryDial = (hub: Hub): Dial => async () => {
  let open = true;
  const end = () => { if (!open) return; open = false; side.closed(); queueMicrotask(() => s.onclose?.()); };
  const s: Socket = { send: (t) => queueMicrotask(() => { if (open) void side.receive(t); }), close: end, onmessage: null, onclose: null };
  const side = hub.attach({ send: (t) => queueMicrotask(() => { if (open) s.onmessage?.(t); }), close: () => setTimeout(end, 0) });
  return s;
};

/** Uses the native WebSocket client, which is not subject to the WebView's mixed-content rules. */
export const bridgeDial = (bridge: LanBridge, url: string): Dial => async () => {
  const s: Socket = { send: (t) => { bridge.send(conn, t).catch(() => {}); }, close: () => { off(); bridge.close(conn).catch(() => {}); }, onmessage: null, onclose: null };
  // Everything the relay reports before the dial returns, or before anybody listens, is kept and handed over in order.
  let conn = -1, live = false; const early: LanEvent[] = [];
  const pass = (ev: LanEvent) => { if (ev.ev === 'message' && ev.conn === conn) s.onmessage?.(ev.text); else if (ev.ev === 'close' && ev.conn === conn) { off(); s.onclose?.(); } };
  const off = bridge.on((ev) => { if (live) pass(ev); else if (ev.ev === 'message' || ev.ev === 'close') early.push(ev); });
  try { conn = await bridge.connect(url); } catch (e) { off(); throw new Error(typeof e === 'string' ? e : (e as Error).message || 'Could not reach the host'); }
  setTimeout(() => { live = true; for (const ev of early.splice(0)) pass(ev); }, 0);
  return s;
};
