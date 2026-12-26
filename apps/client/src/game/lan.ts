import { bridgeDial, Hub, lanCode, LanHost, LAN_PORT, memoryDial, parseLanTarget, PROTOCOL, webSocketDial, type HostInfo, type HubSnapshot, type LanEvent } from '@yek/net';
import { createStore, load, save, useStore } from '../lib/store.ts';
import { lanBridge } from '../platform/bridge.ts';
import { profile } from './profile.ts';
import { Session } from './session.ts';

export interface Found { id: string; name: string; host: string; port: number; players: number; seats: number; state: string; cups: number; compatible: boolean }
export interface LanState { found: Found[]; browsing: 'off' | 'on' | 'failed'; browseError: string; hosting: (HostInfo & { name: string; codes: string[] }) | null; address: string; busy: boolean }
export const lanState = createStore<LanState>({ found: [], browsing: 'off', browseError: '', hosting: null, address: '', busy: false });
export const useLan = () => useStore(lanState);
export const lan = new Session('lan');
/** Whether this build can host and discover games. A plain browser can only join by address. */
export const canHost = !!lanBridge;

let hub: Hub | null = null, host: LanHost | null = null, saver: ReturnType<typeof setTimeout> | null = null;
const hello = () => { const { pid, secret, name, avatar, frame } = profile.get(); return { pid, secret, name: name || 'Player', avatar, frame }; };
const hostKey = profile.get().pid.slice(2, 14);

lanBridge?.on((ev: LanEvent) => {
  if (ev.ev === 'found' && ev.meta.id !== hostKey) {
    const f: Found = { id: ev.id, name: ev.name, host: ev.host, port: ev.port, players: Number(ev.meta.players) || 0, seats: Number(ev.meta.seats) || 0, state: ev.meta.state ?? 'lobby', cups: Number(ev.meta.cups) || 0, compatible: Number(ev.meta.proto) === PROTOCOL };
    lanState.set((s) => ({ found: [...s.found.filter((x) => x.id !== f.id), f].sort((a, b) => a.name.localeCompare(b.name)) }));
  } else if (ev.ev === 'lost') lanState.set((s) => ({ found: s.found.filter((x) => x.id !== ev.id) }));
});
export async function browse(on: boolean) {
  if (!lanBridge) return;
  if (!on) { if (lanState.get().browsing === 'on') { lanState.set({ browsing: 'off' }); await lanBridge.stopBrowse().catch(() => {}); } return; }
  lanState.set({ found: [], browsing: 'on', browseError: '' });
  try { await lanBridge.startBrowse(); } catch (e) { lanState.set({ browsing: 'failed', browseError: String((e as Error).message ?? e) }); }
}

const describe = (info: HostInfo, name: string) => ({ ...info, name, codes: info.addresses.map((a) => lanCode(a, info.port)).filter((c): c is string => !!c) });
/** An unfinished game this device was hosting when the app closed, if there is one. */
export const savedHost = () => { const s = load<{ at: number; port: number; snap: HubSnapshot } | null>('lan-hub', null); return s && Date.now() - s.at < 30 * 60_000 && s.snap.rooms.some((r) => r.kind !== 'tourney' && r.phase === 'match') ? s : null; };

/**
 * Opens a hub in this app and lets the network reach it. Fails, with the system's reason, when the
 * device has no usable network: a game is never shown as hosted unless others can really connect.
 */
export async function hostLan(resume = false): Promise<void> {
  if (!lanBridge) throw new Error('This device cannot host. Install the app to host a game.');
  await leaveLan(!resume); lanState.set({ busy: true });
  try {
    const saved = resume ? savedHost() : null, name = `${profile.get().name || 'Player'}`;
    const h = (hub = new Hub({ mode: 'lan', hostName: name, onChange: () => { void host?.refresh(); saver ??= setTimeout(() => { saver = null; if (hub && host?.info) save('lan-hub', { at: Date.now(), port: host.info.port, snap: hub.snapshot() }); }, 1500); } }));
    if (saved) h.restore(saved.snap);
    host = new LanHost(h, lanBridge, hostKey, name); const info = await host.start(saved?.port ?? LAN_PORT);
    if (!info.addresses.length) throw new Error('This device is not connected to a network. Join a Wi-Fi network or turn on a hotspot, then try again.');
    await lan.connect({ dial: memoryDial(h), hello, heartbeatMs: 60_000 }); lanState.set({ hosting: describe(info, name), address: '' });
  } catch (e) { await leaveLan(); throw e instanceof Error ? e : new Error(String(e)); } finally { lanState.set({ busy: false }); }
}
export async function joinLan(target: string): Promise<void> {
  const a = parseLanTarget(target); if (!a) throw new Error('That is not a LAN code or an address like 192.168.1.20:7777');
  await leaveLan(); lanState.set({ busy: true, address: `${a.host}:${a.port}` }); const url = `ws://${a.host}:${a.port}`;
  try {
    // A page served over https may not open plain sockets, and local hosts have no certificate.
    if (!lanBridge && location.protocol === 'https:') throw new Error('Browsers block local connections from secure pages. Use the installed app to join.');
    await lan.connect({ dial: lanBridge ? bridgeDial(lanBridge, url) : webSocketDial(url), hello, giveUpMs: 120_000 });
  } catch (e) { lan.close(); lanState.set({ address: '' }); throw new Error((e as { code?: string }).code ? (e as Error).message : `Could not reach ${a.host}:${a.port}. Check that both devices are on the same network and that no firewall blocks the host.`); }
  finally { lanState.set({ busy: false }); }
}
export async function leaveLan(forget = true) {
  if (forget) save('lan-hub', null); if (saver) clearTimeout(saver); saver = null;
  if (hub) { hub.stop(); hub = null; } if (host) { const h = host; host = null; await new Promise((r) => setTimeout(r, 150)); await h.stop().catch(() => {}); }
  lan.close(); lanState.set({ hosting: null, address: '' });
}
/** The device changed networks or woke up: refresh the address shown to others, or dial again. */
export async function networkChanged() {
  if (host) { const info = await host.readdress().catch(() => null); if (info && lanState.get().hosting) lanState.set({ hosting: describe(info, lanState.get().hosting!.name) }); } else lan.client?.kickstart();
}
addEventListener('online', () => void networkChanged());
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else if (Date.now() - hiddenAt > 8000) { void networkChanged(); } });
setInterval(() => { if (host) void networkChanged(); }, 15_000);
