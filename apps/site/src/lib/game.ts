import { useEffect, useState } from 'react';
import { CONFIG, GAME_SERVER, SERVER } from './config.ts';
import { guessDevice, type OS } from './releases.ts';
import { createStore, type Store } from './store.ts';

/** What this device already has of the game, if the game was played at this address: then the website can look. */
const shared = () => { try { return new URL(CONFIG.play, location.href).origin === location.origin; } catch { return false; } };
/**
 * The level that goes with an amount of experience. The game works it out in the same way (`levelInfo` in
 * packages/engine/src/progression.ts): 100 experience for the first step, 50 more for each one after it, up to 200.
 * A test keeps the two equal, so this copy cannot drift away from the game.
 */
export function levelOf(xp: number): number { let level = 1, left = Math.max(0, Math.floor(xp)); while (left >= 100 + (level - 1) * 50 && level < 200) { left -= 100 + (level - 1) * 50; level++; } return level; }

export interface LocalSave { known: boolean; onboarded: boolean; name: string; xp: number; level: number; games: number; wins: number; playing: boolean; online: boolean }
export const localSave: Store<LocalSave> = createStore<LocalSave>({ known: false, onboarded: false, name: '', xp: 0, level: 0, games: 0, wins: 0, playing: false, online: false });
/** Reads the game's own saved state. If the game lives on another address nothing can be read, and the website says nothing about it. */
export function readLocalSave(storage: Pick<Storage, 'getItem'> | null): LocalSave {
  const blank = { known: false, onboarded: false, name: '', xp: 0, level: 0, games: 0, wins: 0, playing: false, online: false };
  if (!storage || !shared()) return blank;
  const get = <T>(key: string): T | null => { try { return JSON.parse(storage.getItem(`yek:${key}`) ?? 'null') as T | null; } catch { return null; } };
  const p = get<{ name?: unknown; career?: { xp?: unknown; games?: unknown; wins?: unknown } }>('profile'), s = get<{ onboarded?: unknown }>('settings'), h = get<{ at?: unknown; snap?: { rooms?: { phase?: unknown }[] } }>('local-hub');
  if (!p && !s) return blank;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return { known: true, onboarded: s?.onboarded === true, name: typeof p?.name === 'string' ? p.name.slice(0, 24) : '', xp: num(p?.career?.xp), level: 0, games: num(p?.career?.games), wins: num(p?.career?.wins), playing: typeof h?.at === 'number' && Date.now() - h.at < 86_400_000 && !!h.snap?.rooms?.some((r) => r.phase === 'match'), online: !!get<string>('token') };
}
export function loadLocalSave() { let s: Storage | null = null; try { s = localStorage; } catch { /* blocked */ } const v = readLocalSave(s); localSave.set({ ...v, level: v.known ? levelOf(v.xp) : 0 }); }

export interface OnlineSave { name: string; rating: number; ratedGames: number; level: number; avatar: string; guest: boolean; activity: string }
export type OnlineState = { state: 'off' } | { state: 'none' } | { state: 'loading' } | { state: 'ok'; me: OnlineSave } | { state: 'failed' };
export const onlineSave: Store<OnlineState> = createStore<OnlineState>({ state: 'off' });
let tried = false;
/** Asks the online server who the stored session belongs to. The token never leaves the header of this one request. */
export async function loadOnlineSave() {
  if (tried) return; tried = true;
  let token = ''; try { token = (JSON.parse(localStorage.getItem('yek:token') ?? 'null') as string | null) ?? ''; } catch { /* nothing stored */ }
  if (!shared() || typeof token !== 'string' || !/^[\w-]{20,100}$/.test(token)) return onlineSave.set({ state: 'none' });
  onlineSave.set({ state: 'loading' });
  try {
    const r = await fetch(`${SERVER}/api/me`, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error();
    const m = (await r.json()) as Record<string, unknown>; if (typeof m?.name !== 'string') throw new Error();
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0);
    onlineSave.set({ state: 'ok', me: { name: m.name.slice(0, 24), rating: num(m.rating), ratedGames: num(m.ratedGames), level: num(m.level), avatar: typeof m.avatar === 'string' ? m.avatar.slice(0, 16) : 'fox', guest: m.guest === true, activity: typeof m.activity === 'string' ? m.activity : 'offline' } });
  } catch { onlineSave.set({ state: 'failed' }); }
}

/** Can this browser run the game? The game itself checks nothing more than this. */
export interface BrowserFit { ok: boolean; missing: string[] }
export function browserFit(w: Window & typeof globalThis = window): BrowserFit {
  const missing: string[] = [];
  if (!('WebSocket' in w)) missing.push('WebSocket');
  try { const k = 'yek-site:test'; w.localStorage.setItem(k, '1'); w.localStorage.removeItem(k); } catch { /* storage blocked: the game still runs, and the play page says that progress will not be kept */ }
  if (!('structuredClone' in w)) missing.push('structuredClone');
  if (!('Promise' in w) || !('fetch' in w) || !('Map' in w) || !('Set' in w)) missing.push('ECMAScript 2022');
  return { ok: !missing.length, missing };
}
/** What this browser is, asked after the page is in a browser. While the page is being built nothing is known, and nothing is claimed. */
export function useDevice() {
  const [d, setD] = useState<Device | null>(null);
  useEffect(() => { setD({ ...device(), os: device().os ?? systemOf(navigator.userAgent) }); }, []);
  return d;
}
/** Can this browser run the game? Also asked after the page is in a browser. */
export function useFit() {
  const [f, setF] = useState<BrowserFit | null>(null);
  useEffect(() => { setF(browserFit()); }, []);
  return f;
}
/** What kind of device this is, for telling the truth about local network games in a browser. */
export const device = () => ({ ...guessDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0), secure: location.protocol === 'https:', local: /^(localhost|127\.0\.1|\[::1\])$|\.localhost$/.test(location.hostname), sameOrigin: !GAME_SERVER && !CONFIG.server });
/** What a browser does and does not allow a page to do on the local network. */
export const lanJoinFromPage = (d: { secure: boolean; local: boolean }) => !d.secure || d.local;
export type Device = ReturnType<typeof device>;
/** The name of the system in a user agent string, for when the string itself tells more than any other hint. */
export function systemOf(ua: string): OS | null { return /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh|Mac OS X/.test(ua) ? 'macos' : /Linux|X11|CrOS/.test(ua) ? 'linux' : null; }
export const osName = (os: OS | null) => (os ? { windows: 'Windows', macos: 'macOS', linux: 'Linux', android: 'Android', ios: 'iPhone and iPad' }[os] : 'your device');
