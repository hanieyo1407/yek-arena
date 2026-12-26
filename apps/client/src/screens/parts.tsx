import { BOT_LEVELS, FORMATS, normalizeMatchConfig, normalizeRules, RULE_PRESETS, type BotLevel, type Format, type MatchConfig, type Rules } from '@yek/engine';
import { EMOTES, type RoomConfig } from '@yek/net';
import { useEffect, useRef, useState } from 'react';
import { useSession, type Mode, type Session } from '../game/session.ts';
import { t } from '../lib/i18n.ts';
import { Avatar, EmoteFace, EMOTE_LABEL } from '../ui/avatars.tsx';
import { Icon } from '../ui/icons.tsx';
import { IconBtn, Seg, Sheet, Stepper, Tag, Toggle } from '../ui/kit.tsx';

export const LEVEL_NAME: Record<BotLevel, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
export const MODE: Record<Mode, { name: string; icon: string; bg: string }> = { online: { name: 'Online', icon: 'globe', bg: 'bg-lime text-coal' }, lan: { name: 'Local network', icon: 'router', bg: 'bg-white text-coal' }, local: { name: 'Offline', icon: 'robot', bg: 'bg-raise-hi text-white' } };
/** Shown wherever a room is, so nobody mistakes a local game for an online one. */
export const ModeTag = ({ mode }: { mode: Mode }) => <span className={`inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded px-2 text-sm font-bold ${MODE[mode].bg}`} data-testid="mode"><Icon name={MODE[mode].icon} size={16} />{t(MODE[mode].name)}</span>;

export function ChatBox({ s, className = '' }: { s: Session; className?: string }) {
  const st = useSession(s), [text, set] = useState(''), [team, setTeam] = useState(false), end = useRef<HTMLDivElement>(null), room = st.room, seated = room?.seats.some((x) => x.pid === st.me?.pid), canTeam = !!room?.config.teams && seated;
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); s.read(); }, [st.chat.length, s]);
  const send = async () => { const v = text.trim(); if (!v) return; if (await s.act('chat', { text: v, ...(team && canTeam ? { team: true } : {}) })) set(''); };
  return <div className={`flex min-h-0 flex-col ${className}`}>
    <div className="min-h-32 flex-1 space-y-2 overflow-y-auto overscroll-contain py-1" role="log" aria-label={t('Chat')}>{!st.chat.length && <p className="text-sub">{t('No messages yet. Say hello.')}</p>}{st.chat.map((m) => <p key={m.id} className="leading-snug [overflow-wrap:anywhere]"><b className={m.pid === st.me?.pid ? 'text-hot' : ''}>{m.name}</b>{m.team && <span className="ml-1.5"><Tag tone="lime">{t('Team')}</Tag></span>} {m.text}</p>)}<div ref={end} /></div>
    {room?.config.chat === false ? <p className="text-sub">{t('The host switched chat off.')}</p> : <><div className="mt-2 flex justify-between gap-0.5">{EMOTES.map((e) => <button key={e} type="button" aria-label={t(EMOTE_LABEL(e))} title={t(EMOTE_LABEL(e))} className="grid h-11 flex-1 place-items-center rounded-md hover:bg-dent" onClick={() => void s.act('emote', { id: e })}><EmoteFace id={e} size={30} /></button>)}</div>
      {canTeam && <Seg hideLabel label={t('Who can read this')} value={team ? 'team' : 'all'} options={[['all', t('Everyone')], ['team', t('My team')]]} set={(v) => setTeam(v === 'team')} />}
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}><input className="field" aria-label={t('Message')} placeholder={t('Message')} maxLength={200} value={text} onChange={(e) => set(e.target.value)} /><IconBtn icon="send" label={t('Send')} type="submit" className="shrink-0 bg-ink text-paper" /></form></>}
  </div>;
}
export const ChatSheet = ({ s, onClose }: { s: Session; onClose: () => void }) => <Sheet title={t('Chat')} onClose={onClose}><ChatBox s={s} className="h-[55dvh]" /></Sheet>;

export const rulesText = (r: Rules) => [t('{n} cards', { n: r.handSize }), r.stacking !== 'off' && t(r.stacking === 'mixed' ? 'Stack any draw card' : 'Stack matching draw cards'), r.sevenZero && t('Seven-Zero'), r.jumpIn && t('Jump-In'), r.drawUntilPlayable && t('Draw until playable'), !r.playDrawn && t('Drawn cards wait a turn'), r.forcePlay && t('Must play if able'), !r.challengeWild4 && t('No bluffing with Wild Draw Four'), r.unoPenalty ? t('Forgot YEK!: +{n}', { n: r.unoPenalty }) : t('No YEK! penalty'), r.turnSeconds ? t('{n} s per turn', { n: r.turnSeconds }) : t('No turn limit')].filter((x): x is string => !!x);
export const formatText = (c: MatchConfig, teams: boolean) => `${t(FORMATS[c.format].label)} · ${c.format === 'survival' ? t('{n} lives', { n: c.lives }) : c.format === 'relay' ? t('{n} legs each', { n: c.laps }) : c.target.kind === 'points' ? t('First to {n} points', { n: c.target.n }) : t(c.target.n === 1 ? 'One round' : '{n} rounds', { n: c.target.n })}${teams ? ` · ${t('Teams')}` : ''}`;

/** The rules of a match. The same editor serves practice, rooms and tournaments. */
export function MatchEditor({ value, set, teams, disabled }: { value: MatchConfig; set: (c: MatchConfig) => void; teams: boolean; disabled?: boolean }) {
  const r = value.rules, up = (p: Partial<MatchConfig>) => set(normalizeMatchConfig({ ...value, ...p })), rule = (p: Partial<Rules>) => up({ rules: { ...r, ...p } }), d = disabled ?? false;
  const preset = Object.entries(RULE_PRESETS).find(([, p]) => JSON.stringify(normalizeRules(p.rules)) === JSON.stringify(r))?.[0] ?? 'custom';
  const formats = (Object.keys(FORMATS) as Format[]).filter((f) => f !== 'relay' || teams);
  return <div className="grid gap-4">
    <Seg label={t('Format')} disabled={d} value={value.format} options={formats.map((f) => [f, t(FORMATS[f].label)] as const)} set={(format) => up({ format, target: { kind: 'rounds', n: format === 'championship' ? 3 : 1 } })} /><p className="-mt-2 text-sm text-sub">{t(FORMATS[value.format].blurb)}</p>
    {value.format === 'classic' && <Seg label={t('Play until')} disabled={d} value={value.target.kind} options={[['rounds', t('A number of rounds')], ['points', t('A score')]]} set={(kind) => up({ target: { kind, n: kind === 'points' ? 500 : 1 } })} />}
    {(value.format === 'classic' || value.format === 'championship') && (value.target.kind === 'points' ? <Stepper label={t('Target score')} disabled={d} value={value.target.n} min={50} max={1000} step={50} set={(n) => up({ target: { kind: 'points', n } })} /> : <Stepper label={t('Rounds')} disabled={d} value={value.target.n} min={1} max={15} set={(n) => up({ target: { kind: 'rounds', n } })} />)}
    {value.format === 'survival' && <Stepper label={t('Lives')} disabled={d} value={value.lives} min={1} max={5} set={(lives) => up({ lives })} />}{value.format === 'relay' && <Stepper label={t('Legs per member')} disabled={d} value={value.laps} min={1} max={3} set={(laps) => up({ laps })} />}
    <Seg label={t('Rules')} disabled={d} value={preset} options={[...Object.entries(RULE_PRESETS).map(([k, p]) => [k, t(p.label)] as const), ['custom', t('Custom')] as const]} set={(k) => { if (k !== 'custom') up({ rules: normalizeRules(RULE_PRESETS[k]!.rules) }); }} />{preset !== 'custom' && <p className="-mt-2 text-sm text-sub">{t(RULE_PRESETS[preset]!.blurb)}</p>}
    <details className="rounded-md border-2 border-line px-3"><summary className="flex min-h-12 cursor-pointer items-center font-bold">{t('Every rule')}</summary><div className="grid gap-1 pb-3">
      <Stepper label={t('Starting cards')} disabled={d} value={r.handSize} min={3} max={10} set={(handSize) => rule({ handSize })} />
      <Seg label={t('Stacking draw cards')} disabled={d} value={r.stacking} options={[['off', t('Off')], ['same', t('Same kind')], ['mixed', t('Any')]]} set={(stacking) => rule({ stacking })} />
      <Toggle label={t('Seven-Zero')} hint={t('A 7 swaps hands with a player you choose, a 0 passes every hand along.')} disabled={d} on={r.sevenZero} set={(sevenZero) => rule({ sevenZero })} /><Toggle label={t('Jump-In')} hint={t('Play an identical card at any moment, even out of turn.')} disabled={d} on={r.jumpIn} set={(jumpIn) => rule({ jumpIn })} />
      <Toggle label={t('Draw until playable')} hint={t('Keep drawing until a card fits.')} disabled={d} on={r.drawUntilPlayable} set={(drawUntilPlayable) => rule({ drawUntilPlayable })} /><Toggle label={t('Play the card you draw')} hint={t('If it fits, it may be played at once.')} disabled={d || r.drawUntilPlayable} on={r.playDrawn} set={(playDrawn) => rule({ playDrawn })} />
      <Toggle label={t('Must play if able')} disabled={d} on={r.forcePlay} set={(forcePlay) => rule({ forcePlay })} /><Toggle label={t('Wild Draw Four can be a bluff')} hint={t('It may be played at any time, but the next player can challenge it.')} disabled={d} on={r.challengeWild4} set={(challengeWild4) => rule({ challengeWild4 })} />
      <Stepper label={t('Cards for forgetting YEK!')} disabled={d} value={r.unoPenalty} min={0} max={4} set={(unoPenalty) => rule({ unoPenalty })} /><Stepper label={t('Seconds per turn')} disabled={d} value={r.turnSeconds} min={0} max={120} step={5} show={(v) => (v ? String(v) : t('No limit'))} set={(turnSeconds) => rule({ turnSeconds })} />
    </div></details></div>;
}
export type TableShape = Pick<RoomConfig, 'teams' | 'sides' | 'teamSize' | 'seats' | 'match'>;
export function ShapeEditor({ value, set, disabled, minSeats = 2 }: { value: TableShape; set: (v: TableShape) => void; disabled?: boolean; minSeats?: number }) {
  const d = disabled ?? false, size = `${value.sides}x${value.teamSize}`, common = ['2x2', '2x3', '2x4'], fix = (v: TableShape): TableShape => { const teams = v.teams; let teamSize = v.teamSize; while (teams && v.sides * teamSize > 10) teamSize--; return { ...v, teamSize, seats: teams ? v.sides * teamSize : v.seats, match: !teams && v.match.format === 'relay' ? { ...v.match, format: 'classic' } : v.match }; };
  return <div className="grid gap-3"><Seg label={t('Players')} disabled={d} value={value.teams ? 'teams' : 'solo'} options={[['solo', t('Everyone for themselves')], ['teams', t('Teams')]]} set={(k) => set(fix({ ...value, teams: k === 'teams' }))} />
    {value.teams ? <><Seg label={t('Team size')} disabled={d} value={common.includes(size) ? size : 'custom'} options={[['2x2', '2v2'], ['2x3', '3v3'], ['2x4', '4v4'], ['custom', t('Custom')]]} set={(k) => { const [sides, teamSize] = k === 'custom' ? [3, 2] : k.split('x').map(Number); set(fix({ ...value, sides: sides!, teamSize: teamSize! })); }} />{!common.includes(size) && <><Stepper label={t('Teams')} disabled={d} value={value.sides} min={2} max={5} set={(sides) => set(fix({ ...value, sides }))} /><Stepper label={t('Players per team')} disabled={d} value={value.teamSize} min={1} max={Math.floor(10 / value.sides)} set={(teamSize) => set(fix({ ...value, teamSize }))} /></>}</>
      : <Stepper label={t('Seats')} disabled={d} value={value.seats} min={Math.max(2, minSeats)} max={10} set={(seats) => set({ ...value, seats })} />}</div>;
}
export const LevelSeg = ({ value, set, label }: { value: BotLevel; set: (v: BotLevel) => void; label?: string }) => <Seg label={label ?? t('Computer level')} value={value} options={BOT_LEVELS.map((l) => [l, t(LEVEL_NAME[l])] as const)} set={set} />;
export const PersonRow = ({ avatar, frame, name, sub, children }: { avatar: string; frame?: string; name: string; sub?: React.ReactNode; children?: React.ReactNode }) => <div className="flex min-h-14 items-center gap-3 py-1.5"><Avatar id={avatar} {...(frame ? { frame } : {})} size={42} /><div className="min-w-0 flex-1"><p className="truncate font-bold leading-tight">{name}</p>{sub && <div className="truncate text-sm text-sub">{sub}</div>}</div>{children}</div>;
