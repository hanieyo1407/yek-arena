import { advanceChallenge, applyResult, canUse, emptyCareer, findChallenge, grantAchievements, levelInfo, newProgress, type Career, type ChallengeProgress, type CosmeticKind, type MatchResult } from '@yek/engine';
import type { Person, Reward, RoomKind } from '@yek/net';
import { createStore, load, save, useStore } from '../lib/store.ts';

/** One finished match as kept on this device. */
export interface LocalMatch { id: string; at: number; mode: 'local' | 'lan'; kind: RoomKind; format: string; teamSize: number; rounds: number; durationMs: number; place: number; won: boolean; forfeited: boolean; xp: number; score: number; stats: MatchResult['players'][number]['stats']; seats: { name: string; avatar: string; bot: string | null; side: number; place: number; won: boolean; pid: string | null }[] }
export interface LocalCup { id: string; name: string; at: number; format: string; teamSize: number; winner: string | null; runnerUp: string | null; place: number | null; mode: 'local' | 'lan' }
export interface Profile { pid: string; secret: string; name: string; avatar: string; frame: string; career: Career; challenges: Record<string, ChallengeProgress>; history: LocalMatch[]; cups: LocalCup[] }

const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const fresh = (): Profile => ({ pid: `d-${hex(8)}`, secret: hex(16), name: '', avatar: 'fox', frame: 'plain', career: emptyCareer(), challenges: {}, history: [], cups: [] });
/** The profile on this device. It works without any account and is separate from the online one. */
export const profile = createStore<Profile>({ ...fresh(), ...load<Partial<Profile>>('profile', {}) }, (p) => save('profile', p));
save('profile', profile.get());
export const useProfile = () => useStore(profile);
export const resetProfile = () => { const { pid, secret, name, avatar } = profile.get(); profile.set({ ...fresh(), pid, secret, name, avatar }); };
export const levelOf = (c: Career) => levelInfo(c.xp).level;
export const localCanUse = (kind: CosmeticKind, id: string) => canUse(kind, id, profile.get().career);

/** Offline and LAN matches count here, on the device, and never towards online rankings. */
export function recordLocal(r: MatchResult, seats: Map<string, Person & { bot: string | null }>, info: { mode: 'local' | 'lan'; kind: RoomKind; challenge: string | null; humans: number; forfeited: boolean }): Reward | null {
  const p = profile.get(), mine = r.players.find((x) => x.pid === p.pid); if (!mine || p.history.some((h) => h.id === r.matchId)) return null;
  const career = structuredClone(p.career), { xp, achievements } = applyResult(career, r, p.pid, info.humans, info.forfeited), now = Date.now(), got = achievements.map((a) => a.id);
  let challenge: Reward['challenge'] = null, extra = 0; const challenges = { ...p.challenges }, ch = info.challenge ? findChallenge(info.challenge, now) : undefined;
  if (ch && !info.forfeited) {
    const { progress, completed } = advanceChallenge(ch, challenges[ch.id] ?? newProgress(ch.id), r, p.pid, now); challenges[ch.id] = progress;
    if (completed) { extra = ch.reward.xp; career.xp += extra; career.challenges++; got.push(...grantAchievements(career).map((a) => a.id)); }
    challenge = { id: ch.id, progress: progress.progress, goal: ch.goal.count, completed };
  }
  const entry: LocalMatch = { id: r.matchId, at: now, mode: info.mode, kind: info.kind, format: r.format, teamSize: r.teamSize, rounds: r.rounds, durationMs: r.durationMs, place: info.forfeited ? r.sides : mine.place, won: mine.won && !info.forfeited, forfeited: info.forfeited, xp: xp + extra, score: mine.score, stats: mine.stats,
    seats: r.players.map((x) => { const s = seats.get(x.pid); return { pid: s?.bot ? null : x.pid, name: s?.name ?? '?', avatar: s?.avatar ?? 'robot', bot: s?.bot ?? null, side: x.side, place: x.place, won: x.won }; }) };
  profile.set({ career, challenges, history: [entry, ...p.history].slice(0, 100) });
  return { xp: xp + extra, ratingDelta: null, rating: null, achievements: got, challenge, career };
}
/** A cup counts once, however often its final state is delivered. */
export function recordLocalCup(c: LocalCup) {
  const p = profile.get(); if (p.cups.some((x) => x.id === c.id)) return;
  const career = structuredClone(p.career); if (c.place) { career.tournaments++; if (c.place === 1) career.tournamentWins++; grantAchievements(career); }
  profile.set({ cups: [c, ...p.cups].slice(0, 50), career });
}
