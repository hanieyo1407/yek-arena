import { ACHIEVEMENTS, findChallenge, levelInfo, type GameView } from '@yek/engine';
import type { RoomView, SeatView } from '@yek/net';
import { useEffect, useRef } from 'react';
import { useProfile } from '../game/profile.ts';
import { useAccount } from '../game/online.ts';
import { useSession, type Session } from '../game/session.ts';
import { fmtTime, signed, t } from '../lib/i18n.ts';
import { goFrom } from '../lib/router.ts';
import { play } from '../lib/sound.ts';
import { Avatar } from '../ui/avatars.tsx';
import { CardFace } from '../ui/card.tsx';
import { Icon } from '../ui/icons.tsx';
import { Bar, Btn, Count, Stat, Tag } from '../ui/kit.tsx';
import { SIDE_TONE } from './Game.tsx';

const Side = ({ n }: { n: number }) => <span className="grid size-5 place-items-center rounded text-xs font-bold text-white" style={{ background: SIDE_TONE[n], ...(n === 3 ? { color: '#141416' } : {}) }}>{n + 1}</span>;
/** Falling blades like those of the emblem, for a win. Drawn once, moved by CSS only. */
function Shards() { const r = useRef(Array.from({ length: 40 }, (_, i) => ({ c: i % 3 ? '#c6ff00' : '#fff', x: Math.random() * 100, s: 12 + Math.random() * 16, d: 2.2 + Math.random() * 1.8, w: Math.random() * 1.1, dx: Math.random() * 120 - 60, r: Math.random() * 540 - 270 }))).current; return <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden="true">{r.map((p, i) => <svg key={i} viewBox="0 0 10 30" className="shard" width={p.s * 0.6} height={p.s * 1.8} style={{ left: `${p.x}%`, '--d': `${p.d}s`, '--w': `${p.w}s`, '--dx': `${p.dx}px`, '--r': `${p.r}deg` } as React.CSSProperties}><path d="M0 0 8 9 10 18 7 30 3 17Z" fill={p.c} /></svg>)}</div>; }

const BLOCKED = 'The deck ran out, so the lightest hand wins the round.';
export function RoundOver({ g, seats, teams, s }: { g: GameView; seats: Map<string, SeatView>; teams: RoomView; s: Session }) {
  const last = g.history[g.history.length - 1]; if (!last) return null; const isTeam = teams.config.teams, mine = last.winner === g.you, name = (pid: string) => (pid === g.you ? t('You') : seats.get(pid)?.name ?? '?');
  return <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto bg-black/55 p-3"><section className="paper rise w-full max-w-lg p-4" aria-label={t('Round over')} data-testid="round-over">
    <h2 className="text-xl">{mine ? t('You win the round') : t('{name} wins the round', { name: name(last.winner) })}</h2><p className="text-sub">{g.format === 'survival' ? (last.lost.length ? t('{name} loses a life', { name: last.lost.map((x) => (isTeam ? t('Team {n}', { n: x + 1 }) : name(g.players.find((p) => p.side === x)!.pid))).join(', ') }) : '') : t('{n} points from the cards left in hand', { n: last.points })}</p>{last.blocked && <p className="mt-1 font-bold" data-testid="blocked">{t(BLOCKED)}</p>}
    <ul className="my-3 divide-y divide-line">{[...last.hands].sort((a, b) => a.points - b.points).map((h) => <li key={h.pid} className="flex items-center gap-2.5 py-1.5"><Avatar id={seats.get(h.pid)?.avatar ?? 'fox'} size={32} /><span className="w-24 truncate font-bold">{name(h.pid)}</span><span className="flex min-w-0 flex-1 overflow-hidden pl-2">{(g.reveal?.[h.pid] ?? []).slice(0, 14).map((c) => <span key={c.id} className="-ml-2 w-6 shrink-0"><CardFace card={c} /></span>)}</span><span className="wide">{h.points}</span></li>)}</ul>
    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3"><span className="font-bold">{t('Standings')}</span>{[...g.sides].sort((a, b) => (g.format === 'survival' ? b.lives - a.lives : b.score - a.score)).map((x) => <span key={x.idx} className="flex items-center gap-1.5 rounded bg-dent px-2 py-1 text-sm">{isTeam ? <><Side n={x.idx} />{teams.teams[x.idx]?.name ?? t('Team {n}', { n: x.idx + 1 })}</> : name(g.players.find((p) => p.side === x.idx)!.pid)}<b>{g.format === 'survival' ? t('{n} lives', { n: x.lives }) : x.score}</b></span>)}</div>
    <p className="mt-3 text-center font-bold" role="status"><Count>{() => t('Next round in {n}', { n: Math.max(0, Math.ceil((s.left(g.deadline) ?? 0) / 1000)) })}</Count></p></section></div>;
}

export function MatchOver({ s }: { s: Session }) {
  const st = useSession(s), room = st.room!, { result: r, reward, kind, forfeited, challenge } = st.result!, me = st.me?.pid, mine = r.players.find((p) => p.pid === me), won = !!mine?.won && !forfeited, local = useProfile(), acc = useAccount();
  useEffect(() => { play(won ? 'win' : 'lose'); }, [won]);
  const seat = (pid: string) => room.seats.find((x) => x.pid === pid), career = reward?.career ?? (s.mode === 'online' ? acc.me?.career : local.career), lv = career && levelInfo(career.xp), ch = challenge ? findChallenge(challenge, Date.now()) : undefined, host = room.hostPid === me, isTeam = r.teamSize > 1;
  const sides = [...new Set(r.players.map((p) => p.side))].map((side) => ({ side, list: r.players.filter((p) => p.side === side) })).sort((a, b) => a.list[0]!.place - b.list[0]!.place);
  const title = !mine ? t('Match over') : won ? (isTeam ? t('Your team wins') : t('You win')) : forfeited ? t('Match forfeited') : t('You finished in place {n}', { n: mine.place });
  const leave = async (to: string) => { await s.act('leave', {}); goFrom('table', to); };
  return <div className="absolute inset-0 z-40 overflow-y-auto bg-black/60 p-3">{won && <Shards />}<div className="grid min-h-full place-items-center"><section className="paper rise w-full max-w-lg overflow-hidden" data-testid="match-over" aria-label={t('Match over')}>
    <div className={`flex items-center gap-3 px-4 py-4 ${won ? 'bg-lime text-coal' : 'bg-raise-hi text-white'}`}><Icon name={won ? 'crown' : 'flag'} size={34} className={won || !mine ? '' : 'sink'} /><div><h2 className="text-2xl" data-testid="outcome">{title}</h2><p className="text-sm opacity-85">{t('{n} rounds in {time}', { n: r.rounds, time: fmtTime(r.durationMs) })}</p>{st.game?.history.at(-1)?.blocked && <p className="text-sm font-bold">{t(BLOCKED)}</p>}</div></div>
    <div className="grid gap-4 p-4">
      <ol className="grid gap-1.5">{sides.map(({ side, list }) => <li key={side} className={`flex items-center gap-3 rounded-lg px-2 py-1 ${list.some((p) => p.pid === me) ? 'bg-dent' : ''}`}><span className="wide w-6 text-center text-lg">{list[0]!.place}</span>{isTeam && <Side n={side} />}<div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">{list.map((p) => <span key={p.pid} className="flex min-w-0 items-center gap-1.5"><Avatar id={seat(p.pid)?.avatar ?? 'fox'} size={30} /><span className="truncate font-bold">{p.pid === me ? t('You') : seat(p.pid)?.name ?? '?'}</span></span>)}</div><span className="wide">{r.format === 'survival' ? '' : list[0]!.score}</span></li>)}</ol>
      {mine && reward && lv && <div className="grid gap-2 border-t border-line pt-3"><div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-bold">{t('Level {n}', { n: lv.level })}</span><span className="flex gap-2">{reward.ratingDelta !== null && <Tag tone={reward.ratingDelta >= 0 ? 'lime' : 'bad'}>{t('Rating {n}', { n: signed(reward.ratingDelta) })}</Tag>}<Tag tone="ink">+{reward.xp} XP</Tag></span></div><Bar label={t('Progress to the next level')} value={lv.into} max={lv.need} tone="bg-hot" />
        {ch && reward.challenge && <p className={`flex items-center gap-2 rounded-lg px-3 py-2 font-bold ${reward.challenge.completed ? 'bg-lime text-coal' : 'bg-dent'}`}><Icon name={reward.challenge.completed ? 'check' : 'target'} size={20} />{reward.challenge.completed ? t('Challenge complete') : t('{name}: {n} of {m}', { name: t(ch.name), n: reward.challenge.progress, m: reward.challenge.goal })}</p>}
        {reward.achievements.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id); return a && <p key={id} className="flex items-center gap-2 rounded-lg bg-lime px-3 py-2 font-bold text-coal"><Icon name="trophy" size={20} />{t(a.name)}<span className="font-normal">{t(a.text)}</span></p>; })}</div>}
      {mine && room.ranked && s.mode === 'online' && reward?.ratingDelta === null && <p className="text-sm text-sub">{t('No rating change: a match counts only between people, and at most five times a day against the same opponents.')}</p>}
      {mine && <dl className="grid grid-cols-4 gap-2 border-t border-line pt-3"><Stat label={t('Played')} value={mine.stats.cardsPlayed} /><Stat label={t('Drawn')} value={mine.stats.drawn} /><Stat label="YEK!" value={mine.stats.unoCalls} /><Stat label={t('Catches')} value={mine.stats.catches} /></dl>}
      <div className="flex flex-wrap gap-2">{(kind === 'challenge' || (kind === 'custom' && host)) && <Btn className="flex-1" tone="go" icon="refresh" data-testid="again" onClick={() => void s.act('again', {})}>{kind === 'challenge' && !reward?.challenge?.completed ? t('Try again') : t('Play again')}</Btn>}
        {kind === 'queue' && <Btn className="flex-1" icon="search" onClick={() => void leave('online')}>{t('Find another match')}</Btn>}{kind === 'tourney' && room.tourney && <Btn className="flex-1" tone="alt" icon="tree" onClick={() => void leave(`cup/${s.mode}/${room.tourney!.id}`)}>{t('Back to the bracket')}</Btn>}
        <Btn className="flex-1" tone="line" icon="exit" data-testid="leave-result" data-back onClick={() => void leave(kind === 'challenge' ? 'challenges' : s.mode === 'local' ? 'home' : s.mode)}>{t('Leave')}</Btn></div>
      {st.link !== 'online' ? <p className="flex items-center justify-center gap-2 rounded-lg bg-ink px-3 py-2 font-bold text-paper" role="status" data-testid="cut-off">{st.link === 'reconnecting' && <Icon name="refresh" className="animate-spin" size={18} />}{st.link === 'reconnecting' ? t('Connection lost. Reconnecting…') : t(st.lastError || 'The host stopped responding')}</p> : kind === 'custom' && !host && mine && <p className="text-center text-sub">{t('Stay here if you want another match. The host starts it.')}</p>}
    </div></section></div></div>;
}
