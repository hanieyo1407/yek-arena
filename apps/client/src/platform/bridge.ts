import { registerPlugin, Capacitor } from '@capacitor/core';
import type { HostInfo, LanBridge, LanEvent } from '@yek/net';

type Invoke = <T>(cmd: string, args?: object) => Promise<T>;
interface TauriInternals { invoke: Invoke; transformCallback(fn: (v: unknown) => void): number }
const tauri = (globalThis as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
export const platform: 'desktop' | 'android' | 'ios' | 'web' = tauri ? 'desktop' : Capacitor.isNativePlatform() ? (Capacitor.getPlatform() as 'android' | 'ios') : 'web';

function tauriBridge(t: TauriInternals): LanBridge {
  const subs = new Set<(ev: LanEvent) => void>();
  // Commands run on several threads. Sending one frame at a time keeps them in order.
  let last: Promise<unknown> = Promise.resolve();
  void t.invoke('plugin:event|listen', { event: 'lan', target: { kind: 'Any' }, handler: t.transformCallback((e) => { for (const f of [...subs]) f((e as { payload: LanEvent }).payload); }) });
  return {
    kind: 'desktop', startHost: (options) => t.invoke<HostInfo>('lan_start_host', { options }), advertise: (o) => t.invoke('lan_advertise', o), stopHost: () => t.invoke('lan_stop_host'),
    connect: (url) => t.invoke<number>('lan_connect', { url }), send: (conn, text) => (last = last.then(() => t.invoke('lan_send', { conn, text })).catch(() => {})), close: (conn) => (last = last.then(() => t.invoke('lan_close', { conn })).catch(() => {})) as Promise<void>,
    startBrowse: () => t.invoke('lan_start_browse'), stopBrowse: () => t.invoke('lan_stop_browse'), addresses: () => t.invoke<string[]>('lan_addresses'), on: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

interface LanPlugin {
  startHost(o: object): Promise<HostInfo>; advertise(o: object): Promise<void>; stopHost(): Promise<void>; connect(o: { url: string }): Promise<{ conn: number }>;
  send(o: { conn: number; text: string }): Promise<void>; close(o: { conn: number }): Promise<void>; startBrowse(): Promise<void>; stopBrowse(): Promise<void>; addresses(): Promise<{ list: string[] }>;
  notify(o: { title: string; body: string }): Promise<void>; share(o: { text: string }): Promise<void>; launchUrl(): Promise<{ url: string | null }>; askNotify(): Promise<void>; minimize(): Promise<void>;
  addListener(name: 'lan' | 'url' | 'back', fn: (ev: never) => void): Promise<{ remove(): void }>;
}
const plugin = platform === 'android' || platform === 'ios' ? registerPlugin<LanPlugin>('YekLan') : null;
function mobileBridge(p: LanPlugin): LanBridge {
  const subs = new Set<(ev: LanEvent) => void>(); void p.addListener('lan', (ev: LanEvent) => { for (const f of [...subs]) f(ev); });
  return {
    kind: platform as 'android' | 'ios', startHost: (o) => p.startHost(o), advertise: (o) => p.advertise(o), stopHost: () => p.stopHost(), connect: async (url) => (await p.connect({ url })).conn,
    send: (conn, text) => p.send({ conn, text }), close: (conn) => p.close({ conn }), startBrowse: () => p.startBrowse(), stopBrowse: () => p.stopBrowse(), addresses: async () => (await p.addresses()).list, on: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

/** Only in test builds: drives the real Rust relay through a small local process, so browsers can test LAN play. */
function testBridge(url: string): LanBridge {
  const subs = new Set<(ev: LanEvent) => void>(), waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>(); let id = 0;
  const ws = new WebSocket(url), ready = new Promise<void>((ok) => { ws.onopen = () => ok(); });
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)) as { id: number; ok?: unknown; err?: string; ev?: string }; if (m.ev) { for (const f of [...subs]) f(m as unknown as LanEvent); return; } const w = waiting.get(m.id); waiting.delete(m.id); if (m.err !== undefined) w?.no(new Error(m.err)); else w?.ok(m.ok); };
  const call = <T>(cmd: string, args: object = {}) => ready.then(() => new Promise<T>((ok, no) => { waiting.set(++id, { ok: ok as (v: unknown) => void, no }); ws.send(JSON.stringify({ id, cmd, ...args })); }));
  return {
    kind: 'desktop', startHost: (o) => call('startHost', o), advertise: (o) => call('advertise', o), stopHost: () => call('stopHost'), connect: (u) => call('connect', { url: u }), send: async (conn, text) => { await ready; ws.send(JSON.stringify({ cmd: 'send', conn, text })); },
    close: (conn) => call('close', { conn }), startBrowse: () => call('startBrowse'), stopBrowse: () => call('stopBrowse'), addresses: () => call('addresses'), on: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
const testUrl = import.meta.env.VITE_TEST_BRIDGE ? new URLSearchParams(location.search).get('bridge') : null;

/** Null in a plain browser, which can neither host nor discover games on a network. */
export const lanBridge: LanBridge | null = tauri ? tauriBridge(tauri) : plugin ? mobileBridge(plugin) : testUrl ? testBridge(testUrl) : null;

export async function notify(title: string, body: string) {
  if (document.visibilityState === 'visible') return;
  if (tauri) await tauri.invoke('notify', { title, body }).catch(() => {}); else if (plugin) await plugin.notify({ title, body }).catch(() => {});
  else if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body });
}
export const askNotify = () => { if (plugin) void plugin.askNotify().catch(() => {}); else if (platform === 'web' && 'Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); };
/** Opens the system share sheet where there is one and copies the text otherwise. */
export async function share(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try { if (plugin) { await plugin.share({ text }); return 'shared'; } if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return 'shared'; } } catch (e) { if ((e as Error).name === 'AbortError') return 'shared'; }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { /* no clipboard permission */ }
  const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok ? 'copied' : 'failed';
}
/** Calls back with links the app was opened with, such as yekarena://join/ABCDE. */
export function onOpenUrl(fn: (url: string) => void) { if (!plugin) return; void plugin.launchUrl().then(({ url }) => { if (url) fn(url); }).catch(() => {}); void plugin.addListener('url', ({ url }: { url: string }) => fn(url)); }
/** The Android back button and gesture. The app decides what "back" means; `leave()` puts the app in the background. */
export function onBack(fn: (leave: () => void) => void) {
  if (plugin && platform === 'android') void plugin.addListener('back', () => fn(() => { void plugin.minimize(); }));
  // Test builds press the button by sending an event to the page.
  else if (import.meta.env.VITE_TEST_BRIDGE) addEventListener('test-back', () => fn(() => { document.documentElement.dataset.left = '1'; }));
}
