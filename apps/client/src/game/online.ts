import type { Career } from '@yek/engine';
import { webSocketDial, type Person } from '@yek/net';
import { go } from '../lib/router.ts';
import { settings } from '../lib/settings.ts';
import { createStore, load, save, useStore } from '../lib/store.ts';
import { toast } from '../lib/toast.ts';
import { t } from '../lib/i18n.ts';
import { notify, platform } from '../platform/bridge.ts';
import { profile } from './profile.ts';
import { Session } from './session.ts';

export interface PublicUser { id: string; name: string; guest: boolean; avatar: string; frame: string; country: string | null; rating: number; peakRating: number; ratedGames: number; tier: string | null; level: number; career: Career; activity: 'offline' | 'online' | 'playing'; since: string }
export interface Social { friends: PublicUser[]; incoming: PublicUser[]; outgoing: PublicUser[]; blocked: PublicUser[] }
export interface Account { status: 'out' | 'connecting' | 'in' | 'unreachable'; token: string; me: PublicUser | null; social: Social; error: string }
const noSocial: Social = { friends: [], incoming: [], outgoing: [], blocked: [] };

export const account = createStore<Account>({ status: 'out', token: load('token', ''), me: null, social: noSocial, error: '' });
export const useAccount = () => useStore(account);
export const online = new Session('online');

/**
 * The website this game belongs to (`<meta name="yek-server">`, written when the game is built into the website), or empty.
 * It may be a plain `/` when the website and the game are served from the same address. It is used for the way back to
 * the website and for the links that invite somebody to a room; it does not say where the online service is.
 */
export const ownServer = () => (document.querySelector('meta[name=yek-server]')?.getAttribute('content') ?? '').trim();
/**
 * The online service this app was told to use (`<meta name="yek-online">`, written when the game is built into the
 * website): an address, or the word `self` for "the server that serves this page". Empty when nothing was said.
 */
export const onlineServer = () => { const v = (document.querySelector('meta[name=yek-online]')?.getAttribute('content') ?? '').trim(); return v === 'self' ? location.origin : /^https?:\/\/[^\s]+$/.test(v) ? v : ''; };
/**
 * The game is shown inside the website: in a frame (`<meta name="yek-embedded">`, or `embedded` in the address of the
 * page, which the website uses for its frame), the game fills the frame it is given instead of the window.
 */
export const embedded = () => !!document.querySelector('meta[name=yek-embedded]') || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('embedded'));
export const serverUrl = () => (settings.get().server || onlineServer() || (import.meta.env.VITE_SERVER_URL as string | undefined) || (platform === 'web' && location.protocol.startsWith('http') && !ownServer() ? location.origin : '')).replace(/\/+$/, '');
export class ApiError extends Error { constructor(public code: string, message: string, public status: number) { super(message); } }

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const base = serverUrl(); if (!base) throw new ApiError('NO_SERVER', 'No online server is set up. Add one in Settings.', 0);
  let r: Response; const token = account.get().token;
  try { r = await fetch(`${base}/api${path}`, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(12_000) }); }
  catch { throw new ApiError('OFFLINE', 'The online server cannot be reached right now', 0); }
  const d = (await r.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!r.ok) { if (r.status === 401 && token && path !== '/auth/login') signedOut(); throw new ApiError(d?.error ?? 'ERROR', d?.message ?? 'Something went wrong', r.status); }
  return d as T;
}
/** Runs a call and shows its error. Null means it failed. */
export const tryApi = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => { try { return await api<T>(method, path, body); } catch (e) { toast((e as Error).message, 'bad'); return null; } };

const keepToken = (token: string) => { save('token', token || null); account.set({ token }); };
function signedOut() { keepToken(''); online.close(); account.set({ status: 'out', me: null, social: noSocial }); }
async function begin(path: string, body: object) { const r = await api<{ token: string; me: PublicUser }>('POST', path, body); keepToken(r.token); account.set({ me: r.me }); await openOnline(); return r.me; }
export const signIn = (username: string, password: string) => begin('/auth/login', { username, password });
export const signUp = (username: string, password: string, country: string) => begin('/auth/register', { username, password, country: country || undefined, avatar: profile.get().avatar });
export const playAsGuest = () => begin('/auth/guest', { name: profile.get().name || undefined, avatar: profile.get().avatar });
export async function signOut() { await api('POST', '/auth/logout', {}).catch(() => {}); signedOut(); }
export async function deleteAccount() { if ((await tryApi('DELETE', '/me')) !== null) { signedOut(); toast('Your account was deleted', 'good'); go('home'); } }

let opening: Promise<void> | null = null;
/** Connects with the stored session. Safe to call again at any time. */
export function openOnline(): Promise<void> {
  return (opening ??= (async () => {
    if (!account.get().token) { account.set({ status: 'out' }); return; }
    account.set({ status: 'connecting', error: '' });
    try {
      const me = await api<PublicUser>('GET', '/me'); account.set({ me });
      await online.connect({ dial: webSocketDial(() => `${serverUrl().replace(/^http/, 'ws')}/ws`), hello: () => ({ token: account.get().token }) });
      account.set({ status: 'in' }); void refreshSocial();
    } catch (e) { if (account.get().token) account.set({ status: 'unreachable', error: (e as Error).message }); else account.set({ status: 'out' }); }
  })().finally(() => { opening = null; }));
}
export const refreshMe = async () => { try { account.set({ me: await api<PublicUser>('GET', '/me') }); } catch { /* shown by the connection badge */ } };
let socialTimer: ReturnType<typeof setTimeout> | null = null;
export async function refreshSocial() { const before = account.get().social; try { const social = await api<Social>('GET', '/friends'); account.set({ social }); const fresh = social.incoming.find((x) => !before.incoming.some((y) => y.id === x.id)); if (fresh && before !== noSocial) toast(t('{name} wants to be friends', { name: fresh.name }), 'info', { label: t('View'), run: () => go('friends') }); } catch { /* retried on the next change */ } }
online.onSocial = () => { socialTimer ??= setTimeout(() => { socialTimer = null; void refreshSocial(); }, 400); };
online.onReward = () => void refreshMe();
online.onInvite = (from: Person, code: string, room: string) => {
  void notify(t('{name} invited you to play', { name: from.name }), room);
  toast(t('{name} invited you to {room}', { name: from.name, room }), 'info', { label: t('Join'), run: () => void joinOnline(code) });
};
export async function joinOnline(code: string) { if (online.store.get().link !== 'online') { go(`auth?next=join/${code}`); return; } const r = await online.act('join', { code }); if (r) go('table'); }
// A socket that gave up for good after a working connection means the session itself ended.
online.store.sub(() => { const s = online.store.get(); if (s.link === 'lost' && account.get().status === 'in') account.set({ status: 'unreachable', error: s.lastError || 'The connection was closed' }); });
addEventListener('online', () => { if (account.get().status === 'unreachable') void openOnline(); else online.client?.kickstart(); });
/** The address that opens a room. When the game is part of the website, it is the play page of the website, never its front page. */
export const inviteLink = (code: string) => {
  const b = serverUrl(), site = ownServer();
  if (!b) return code;
  if (!site) return `${b}/#/join/${code}`;
  try { const base = new URL(site, location.origin).href; return `${base.endsWith('/') ? base : `${base}/`}play/#/join/${code}`; } catch { return `${b}/#/join/${code}`; }
};
