import { NOTES, REPO, SERVER } from './config.ts';
import { fromNotes, readRelease, type Release } from './releases.ts';
import { createStore, type Store } from './store.ts';

/** An answer that is not there: `none` is "nothing is set up to answer", `failed` is "it could not be reached". */
export type State<T> = { state: 'off' } | { state: 'loading' } | { state: 'ok'; value: T; at: number } | { state: 'none' } | { state: 'failed'; why: string };
export interface Status { online: number; rooms: number; playing: number; live: number; matches: number; players: number }
export type BoardKind = 'players' | 'teams' | 'tournaments';
export interface Row { id: string; name?: string; tag?: string; emblem?: string; avatar?: string; frame?: string; country?: string | null; rating: number; value: number; played: number; wins: number }

const LANG_KEY = 'yek-site:public';
/** Answers of the online server, kept for a quarter of an hour so a second page does not ask again. */
function kept<T>(key: string, fresh: number): { get(): { value: T; at: number } | null; put(value: T): void } {
  const full = `${LANG_KEY}:${key}`;
  return {
    get() { try { const v = JSON.parse(sessionStorage.getItem(full) ?? 'null') as { value: T; at: number } | null; return v && Date.now() - v.at < fresh ? v : null; } catch { return null; } },
    put(value) { try { sessionStorage.setItem(full, JSON.stringify({ value, at: Date.now() })); } catch { /* not kept */ } },
  };
}
async function json(url: string, ms = 7000): Promise<{ ok: true; data: unknown } | { ok: false; why: string; status: number }> {
  try { const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) return { ok: false, why: r.status === 404 ? 'Not found' : r.status === 403 || r.status === 429 ? 'The service is limiting requests' : `The service answered ${r.status}`, status: r.status }; return { ok: true, data: await r.json() }; }
  catch { return { ok: false, why: 'It could not be reached', status: 0 }; }
}
const whole = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null);
/** Only these seven numbers, and only if they are numbers. */
export const readStatus = (v: unknown): Status | null => { const o = v as Record<string, unknown> | null; if (!o || typeof o !== 'object') return null; const n = (k: keyof Status) => whole(o[k]), s = { online: n('online'), rooms: n('rooms'), playing: n('playing'), live: n('live'), matches: n('matches'), players: n('players') }; return s.online === null || s.matches === null ? null : s as Status; };
/** A row of a ranking: only what is shown, with text cut short. */
export function readBoard(v: unknown): Row[] | null {
  if (!Array.isArray(v)) return null;
  const text = (x: unknown, n: number) => (typeof x === 'string' && x ? x.slice(0, n) : undefined), num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : 0);
  return v.slice(0, 10).map((r: Record<string, unknown>) => ({ id: text(r?.id, 64) ?? '', name: text(r?.name, 24), tag: text(r?.tag, 4), emblem: text(r?.emblem, 20), avatar: text(r?.avatar, 16), frame: text(r?.frame, 16), country: text(r?.country, 2) ?? null, rating: num(r?.rating), value: num(r?.value), played: num(r?.played), wins: num(r?.wins) })).filter((r) => r.id);
}
export const readReleases = (v: unknown, repo: string): Release[] | null => (Array.isArray(v) ? v.map((x) => readRelease(x, repo)).filter((x): x is Release => !!x) : null);

// ---- the online server ------------------------------------------------------------------------
/** Without an online server there is nothing to ask, and nothing is shown as if there were. */
const NO_SERVER = { state: 'none' } as const;
export const status: Store<State<Status>> = createStore<State<Status>>(SERVER ? { state: 'off' } : NO_SERVER);
export const boards: Store<Record<BoardKind, State<Row[]>>> = createStore<Record<BoardKind, State<Row[]>>>({ players: SERVER ? { state: 'off' } : NO_SERVER, teams: SERVER ? { state: 'off' } : NO_SERVER, tournaments: SERVER ? { state: 'off' } : NO_SERVER });
export async function loadStatus() {
  const s = status.get(); if (!SERVER || s.state === 'loading') return;
  const have = kept<Status>('status', 15_000).get(); if (have) return status.set({ state: 'ok', ...have });
  status.set({ state: 'loading' });
  const r = await json(`${SERVER}/api/status`), v = r.ok ? readStatus(r.data) : null;
  if (!v) return status.set({ state: 'failed', why: r.ok ? 'The answer was not understood' : r.why });
  kept<Status>('status', 15_000).put(v); status.set({ state: 'ok', value: v, at: Date.now() });
}
export async function loadBoard(kind: BoardKind) {
  if (!SERVER || boards.get()[kind].state === 'loading') return;
  const have = kept<Row[]>(`board:${kind}`, 15 * 60_000).get(); if (have) return boards.set((s) => ({ [kind]: { state: 'ok', ...have } }) as Partial<typeof s>);
  boards.set((s) => ({ [kind]: { state: 'loading' } }) as Partial<typeof s>);
  const r = await json(`${SERVER}/api/leaderboard/top?kind=${kind}`), v = r.ok ? readBoard(r.data) : null;
  if (!v) return boards.set((s) => ({ [kind]: { state: 'failed', why: r.ok ? 'The answer was not understood' : r.why } }) as Partial<typeof s>);
  kept<Row[]>(`board:${kind}`, 15 * 60_000).put(v); boards.set((s) => ({ [kind]: { state: 'ok', value: v, at: Date.now() } }) as Partial<typeof s>);
}

// ---- the published releases --------------------------------------------------------------------
export const releases: Store<State<Release[]>> = createStore<State<Release[]>>(REPO ? { state: 'off' } : NOTES.length ? { state: 'ok', value: fromNotes(NOTES), at: 0 } : { state: 'none' });
export async function loadReleases() {
  const s = releases.get(); if (!REPO || s.state === 'loading' || s.state === 'ok') return;
  const have = kept<Release[]>('releases', 10 * 60_000).get(); if (have) return releases.set({ state: 'ok', ...have });
  releases.set({ state: 'loading' });
  const r = await json(`https://api.github.com/repos/${REPO}/releases?per_page=30`, 9000);
  if (!r.ok) return releases.set(r.status === 404 ? { state: 'none' } : { state: 'failed', why: r.why });
  const list = readReleases(r.data, REPO); if (!list) return releases.set({ state: 'failed', why: 'The answer was not understood' });
  const value = list.filter((x) => x.assets.length || x.body);
  // GitHub was asked and has nothing to show: what the publisher's notes list, if they list anything.
  if (!value.length) return releases.set(NOTES.length ? { state: 'ok', value: fromNotes(NOTES), at: 0 } : { state: 'none' });
  kept<Release[]>('releases', 10 * 60_000).put(value); releases.set({ state: 'ok', value, at: Date.now() });
}
