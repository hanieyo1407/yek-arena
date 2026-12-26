import { Hub, memoryDial, type HubSnapshot } from '@yek/net';
import { load, save } from '../lib/store.ts';
import { profile } from './profile.ts';
import { Session } from './session.ts';

/** Offline play: a complete hub inside the app. No network and no account involved. */
export const local = new Session('local');
let hub: Hub | null = null, saver: ReturnType<typeof setTimeout> | null = null;
const KEEP_MS = 24 * 3600_000;

export async function ensureLocal(): Promise<Session> {
  if (hub && local.client) return local;
  // An interrupted game is picked up again, for example after the phone closed the app.
  const saved = load<{ at: number; snap: HubSnapshot } | null>('local-hub', null);
  hub = new Hub({ mode: 'local', pace: { grace: KEEP_MS, empty: KEEP_MS }, rate: 100, onChange: () => { saver ??= setTimeout(() => { saver = null; if (hub) save('local-hub', { at: Date.now(), snap: hub.snapshot() }); }, 1000); } });
  if (saved && Date.now() - saved.at < KEEP_MS) try { hub.restore(saved.snap); } catch (e) { console.error('saved game dropped', e); save('local-hub', null); }
  await local.connect({ dial: memoryDial(hub), hello: () => { const { pid, secret, name, avatar, frame } = profile.get(); return { pid, secret, name: name || 'Player', avatar, frame }; }, heartbeatMs: 60_000 });
  return local;
}
/** Starts over with the current name and picture. */
export async function reopenLocal() { if (local.store.get().room) return; hub?.stop(); hub = null; local.close(); save('local-hub', null); await ensureLocal(); }
