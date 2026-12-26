import type { RoomConfig, RoomView, SeatView } from '@yek/net';
import type { BotLevel } from '@yek/engine';
import { useEffect, useState } from 'react';
import { useCurrent } from '../game/current.ts';
import { useLan } from '../game/lan.ts';
import { inviteLink, tryApi, useAccount } from '../game/online.ts';
import { useSession, type Session } from '../game/session.ts';
import { t } from '../lib/i18n.ts';
import { go, goFrom } from '../lib/router.ts';
import { toast } from '../lib/toast.ts';
import { share } from '../platform/bridge.ts';
import { Emblem } from '../ui/avatars.tsx';
import { Icon } from '../ui/icons.tsx';
import { Btn, confirm, Count, IconBtn, Panel, Seg, Sheet, Tag, Toggle } from '../ui/kit.tsx';
import { Game, SIDE_TONE } from './Game.tsx';
import { ChatBox, ChatSheet, formatText, LEVEL_NAME, LevelSeg, MatchEditor, ModeTag, PersonRow, rulesText, ShapeEditor } from './parts.tsx';
import { MatchOver } from './Results.tsx';
import type { TeamView } from './Teams.tsx';

/** Whatever room the player is in, on any network: the waiting room first, then the table itself. */
export function Table() {
  const s = useCurrent(); useEffect(() => { if (!s) { const h = setTimeout(() => go('home', true), 60); return () => clearTimeout(h); } }, [s]);
  return s ? <Seated s={s} /> : null;
}
function Seated({ s }: { s: Session }) {
  const st = useSession(s); if (!st.room) return null;
  if (st.room.phase === 'lobby') return <Waiting s={s} room={st.room} />;
  if (st.game) return <Game s={s} />;
  return st.result ? <div className="fixed inset-0 bg-stage"><MatchOver s={s} /></div> : <div className="grid min-h-dvh place-items-center" role="status"><Icon name="refresh" size={32} className="animate-spin" /></div>;
}

function Waiting({ s, room }: { s: Session; room: RoomView }) {
  const st = useSession(s), me = st.me?.pid ?? '', mine = room.seats.find((x) => x.pid === me), host = room.hostPid === me, c = room.config, [edit, setEdit] = useState(false), [bot, setBot] = useState<{ side?: number } | null>(null), [invite, setInvite] = useState(false), [bind, setBind] = useState<number | null>(null), [chat, setChat] = useState(false), lan = useLan();
  const open = c.seats - room.seats.length, unready = room.seats.filter((x) => !x.ready && x.pid !== room.hostPid), auto = room.kind !== 'custom', can = host && !open && !unready.length;
  const leave = async () => { if (['queue', 'tourney'].includes(room.kind) && !(await confirm(t('Leave this match?'), t('Leave'), room.ranked ? t('Leaving a ranked match counts as a loss.') : t('A computer takes your seat and the match counts as lost.')))) return; await s.act('leave', {}); goFrom('table', room.kind === 'challenge' ? 'challenges' : s.mode === 'local' ? 'home' : s.mode); };
  const code = s.mode === 'lan' && lan.hosting ? lan.hosting.codes[0] : s.mode === 'online' ? room.code : null;
  const shareIt = async () => { const text = s.mode === 'online' ? t('Join my YEK! Arena room {code}: {link}', { code: room.code, link: inviteLink(room.code) }) : t('Join my YEK! Arena game on this network. Code {code}, address {address}', { code: code ?? '', address: `${lan.hosting?.addresses[0]}:${lan.hosting?.port}` }); const r = await share(text); if (r === 'copied') toast('Copied', 'good'); else if (r === 'failed') toast('Copying is not allowed here', 'bad'); };
  const row = (x: SeatView) => <PersonRow key={x.pid} avatar={x.avatar} frame={x.frame} name={x.name} sub={x.bot ? t('Computer, {level}', { level: t(LEVEL_NAME[x.bot]).toLowerCase() }) : !x.connected ? t('Connection lost') : x.pid === room.hostPid ? t('Host') : x.rating ? t('Rating {n}', { n: x.rating }) : t('Player')}>
    {x.pid === room.hostPid ? <Icon name="crown" size={20} /> : x.ready ? <Tag tone="lime"><Icon name="check" size={13} />{t('Ready')}</Tag> : <Tag>{t('Not ready')}</Tag>}{host && x.pid !== me && room.kind === 'custom' && <IconBtn icon="close" size={18} label={t('Remove {name}', { name: x.name })} className="hover:bg-dent" onClick={() => void s.act(x.bot ? 'removeBot' : 'kick', { pid: x.pid })} />}</PersonRow>;
  const free = (key: string, side?: number) => <div key={key} className="flex min-h-14 items-center gap-3 border-t border-dashed border-line py-1.5 first:border-0"><span className="grid size-[42px] place-items-center rounded-full border-2 border-dashed border-line text-sub"><Icon name="person" size={20} /></span><span className="flex-1 text-sub">{t('Open seat')}</span>{host && !auto && <Btn tone="line" icon="robot" className="min-h-10 px-3" data-testid="add-bot" onClick={() => setBot(side === undefined ? {} : { side })}>{t('Add computer')}</Btn>}</div>;
  return <div className="mx-auto w-full max-w-5xl safe-x pb-28" data-testid="waiting">
    <header className="flex flex-wrap items-center gap-3 pb-4 pt-[max(1rem,env(safe-area-inset-top))]"><IconBtn icon="exit" data-back label={t('Leave')} onClick={() => void leave()} /><div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3"><h1 className="w-full truncate text-xl leading-tight sm:w-auto sm:flex-1 sm:text-2xl">{room.tourney ? room.tourney.name : t(c.name)}</h1><ModeTag mode={s.mode} /></div>{s.mode !== 'local' && <IconBtn icon="chat" label={t('Chat')} badge={st.unread} className="bg-raise hover:bg-raise-hi lg:hidden" onClick={() => setChat(true)} />}</header>
    {st.link !== 'online' && <p className="mb-3 rounded-lg bg-white px-4 py-2 font-bold text-coal" role="status">{t('Connection lost. Reconnecting…')}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]"><div className="grid gap-4">
      {(code || lan.hosting) && s.mode !== 'local' && <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card bg-raise p-4">{code && <div><p className="text-sm text-white/85">{s.mode === 'lan' ? t('LAN code') : t('Room code')}</p><p className={`wide select-text tracking-widest ${code.length > 7 ? 'text-3xl' : 'text-4xl'}`} data-testid="code">{code}</p></div>}{s.mode === 'lan' && lan.hosting && <div><p className="text-sm text-white/85">{t('Address')}</p>{lan.hosting.addresses.map((a) => <p key={a} className="select-text font-bold">{a}:{lan.hosting!.port}</p>)}</div>}<div className="ml-auto flex gap-2">{s.mode === 'online' && <Btn tone="quiet" icon="people" onClick={() => setInvite(true)}>{t('Friends')}</Btn>}<Btn tone="go" icon="share" onClick={() => void shareIt()}>{t('Share')}</Btn></div>
        {s.mode === 'lan' && lan.hosting && !lan.hosting.advertised && <p className="w-full text-sm">{t('This network does not allow automatic discovery. Others can still join with the code or the address.')}</p>}</div>}
      {s.mode === 'lan' && lan.hosting && <p className="-mt-1 text-sm text-white/85">{t('You are the host. Keep the app open: the game pauses if it closes.')}</p>}
      {c.teams ? <div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: c.sides }, (_, side) => { const list = room.seats.filter((x) => x.side === side), team = room.teams[side], full = list.length >= c.teamSize; return <section key={side} className="paper overflow-hidden"><div className="flex min-h-14 items-center gap-2.5 px-4 text-white" style={{ background: SIDE_TONE[side], ...(side === 3 ? { color: '#141416' } : {}) }}>{team && <Emblem id={team.emblem} size={34} />}<h2 className="flex-1 truncate text-lg">{team?.name ?? t('Team {n}', { n: side + 1 })}</h2>{mine && mine.side !== side && !full && !auto && <button type="button" className="min-h-10 rounded-md bg-black/25 px-3 font-bold" onClick={() => void s.act('seat', { side })}>{t('Join')}</button>}{mine?.side === side && s.mode === 'online' && !auto && <button type="button" className="min-h-10 rounded-md bg-black/25 px-3 font-bold" onClick={() => setBind(side)}>{team ? t('Change') : t('Play as my team')}</button>}</div><div className="px-4 py-2">{list.map(row)}{Array.from({ length: c.teamSize - list.length }, (_, i) => free(`f${i}`, side))}</div></section>; })}</div>
        : <Panel title={t('Players')} aside={<span className="text-sub">{room.seats.length} / {c.seats}</span>}>{room.seats.map(row)}{Array.from({ length: open }, (_, i) => free(`f${i}`))}</Panel>}
      {room.spectators.length > 0 && <p className="text-white/85"><Icon name="eye" size={18} className="mr-1.5 inline" />{room.spectators.map((x) => x.name).join(', ')}</p>}
    </div><div className="grid gap-4">
      <Panel title={t('Match')} aside={host && !auto && <Btn tone="line" icon="edit" className="min-h-10 px-3" data-testid="edit" onClick={() => setEdit(true)}>{t('Change')}</Btn>}><p className="font-bold">{formatText(c.match, c.teams)}</p><ul className="mt-2 flex flex-wrap gap-1.5">{rulesText(c.match.rules).map((x) => <li key={x}><Tag>{x}</Tag></li>)}</ul></Panel>
      {s.mode !== 'local' && <Panel title={t('Chat')} className="hidden lg:block"><ChatBox s={s} className="h-64" /></Panel>}</div></div>
    <div className="fixed inset-x-0 bottom-0 z-20 bg-raise safe-x pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3"><div className="mx-auto flex max-w-5xl items-center gap-3">
      <p className="min-w-0 flex-1 font-bold leading-tight" role="status">{room.startsAt ? <Count>{() => t('Starting in {n}', { n: Math.max(0, Math.ceil((s.left(room.startsAt) ?? 0) / 1000)) })}</Count> : room.checkIn ? <Count>{() => t('Waiting for players, {n} s left', { n: Math.max(0, Math.ceil((s.left(room.checkIn) ?? 0) / 1000)) })}</Count> : open ? t('{n} seats open', { n: open }) : unready.length ? t('Waiting for {name}', { name: unready.map((x) => x.name).join(', ') }) : host ? t('Everybody is ready') : t('Waiting for the host')}</p>
      {!mine && <Tag tone="ink">{t('You are watching')}</Tag>}{mine && !host && !auto && <Btn tone={mine.ready ? 'quiet' : 'go'} icon={mine.ready ? 'close' : 'check'} data-testid="ready" onClick={() => void s.act('ready', { ready: !mine.ready })}>{mine.ready ? t('Not ready') : t('Ready')}</Btn>}
      {host && !auto && open > 0 && <Btn tone="quiet" icon="robot" data-testid="fill" onClick={async () => { for (let i = 0; i < open; i++) if (!(await s.act('addBot', { level: 'medium' }))) break; }}>{t('Fill')}</Btn>}{host && !auto && <Btn tone="go" icon="play" data-testid="start" disabled={!can} onClick={() => void s.act('start', {})}>{t('Start')}</Btn>}</div></div>
    {edit && <EditRoom s={s} room={room} onClose={() => setEdit(false)} />}{chat && <ChatSheet s={s} onClose={() => setChat(false)} />}
    {bot && <AddBot add={(level) => { setBot(null); void s.act('addBot', { level, ...(bot.side === undefined ? {} : { side: bot.side }) }); }} onClose={() => setBot(null)} />}{invite && <InviteFriends s={s} onClose={() => setInvite(false)} />}{bind !== null && <BindTeam s={s} side={bind} current={room.teams[bind]?.id ?? null} onClose={() => setBind(null)} />}
  </div>;
}
function AddBot({ add, onClose }: { add: (l: BotLevel) => void; onClose: () => void }) { const [l, set] = useState<BotLevel>('medium'); return <Sheet title={t('Add computer')} onClose={onClose} foot={<Btn wide tone="alt" data-testid="add-bot-ok" onClick={() => add(l)}>{t('Add')}</Btn>}><LevelSeg value={l} set={set} /><p className="mt-3 text-sub">{t('Computer players see only what a person in their seat would see.')}</p></Sheet>; }
function EditRoom({ s, room, onClose }: { s: Session; room: RoomView; onClose: () => void }) {
  const [c, set] = useState<RoomConfig>(room.config), [name, setName] = useState(room.config.name), save = async () => { if (await s.act('config', { config: { ...c, name } as never })) onClose(); };
  return <Sheet wide title={t('Room settings')} onClose={onClose} foot={<Btn wide tone="go" icon="check" data-testid="save-room" onClick={() => void save()}>{t('Save')}</Btn>}><div className="grid gap-5">
    <div><label className="mb-1 block font-bold" htmlFor="room-name">{t('Room name')}</label><input id="room-name" className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></div>
    {s.mode === 'online' && <Seg label={t('Who can find it')} value={c.visibility} options={[['public', t('Listed in the lobby')], ['private', t('Code or invitation only')]]} set={(visibility) => set({ ...c, visibility })} />}
    <ShapeEditor value={c} minSeats={room.seats.length} set={(v) => set({ ...c, ...v })} /><MatchEditor value={c.match} teams={c.teams} set={(match) => set({ ...c, match })} />
    {s.mode !== 'local' && <div><Toggle label={t('Allow spectators')} on={c.spectators} set={(spectators) => set({ ...c, spectators })} /><Toggle label={t('Allow chat')} on={c.chat} set={(chat) => set({ ...c, chat })} /></div>}</div></Sheet>;
}
function InviteFriends({ s, onClose }: { s: Session; onClose: () => void }) {
  const { social } = useAccount(), [sent, set] = useState<string[]>([]), list = [...social.friends].sort((a, b) => Number(b.activity !== 'offline') - Number(a.activity !== 'offline'));
  return <Sheet title={t('Invite friends')} onClose={onClose}>{list.length ? list.map((f) => <PersonRow key={f.id} avatar={f.avatar} frame={f.frame} name={f.name} sub={t(f.activity === 'offline' ? 'Offline' : f.activity === 'playing' ? 'In a game' : 'Online now')}><Btn tone="alt" className="min-h-10" disabled={f.activity === 'offline' || sent.includes(f.id)} onClick={async () => { if (await s.act('invite', { pid: f.id })) set([...sent, f.id]); }}>{sent.includes(f.id) ? t('Sent') : t('Invite')}</Btn></PersonRow>) : <p className="text-sub">{t('No friends yet. Add them under Friends, or share the room code.')}</p>}</Sheet>;
}
function BindTeam({ s, side, current, onClose }: { s: Session; side: number; current: string | null; onClose: () => void }) {
  const [list, set] = useState<TeamView[] | null>(null); useEffect(() => { void tryApi<{ teams: TeamView[] }>('GET', '/teams').then((r) => set(r?.teams ?? [])); }, []);
  const pick = async (teamId: string | null) => { if (await s.act('bindTeam', { side, teamId })) onClose(); };
  return <Sheet title={t('Play as my team')} onClose={onClose}><p className="mb-3 text-sub">{t('A match counts for the team ranking when both sides are registered teams that field only their own members.')}</p>{!list ? <Icon name="refresh" className="animate-spin" /> : <div className="grid gap-2">{list.map((x) => <button key={x.id} type="button" className={`btn btn-line justify-start ${x.id === current ? 'bg-dent' : ''}`} onClick={() => void pick(x.id)}><Emblem id={x.emblem} size={32} />{x.name}<Tag>{x.tag}</Tag></button>)}{!list.length && <p>{t('You are not in a team yet.')}</p>}{current && <Btn tone="line" onClick={() => void pick(null)}>{t('Play without a team name')}</Btn>}</div>}</Sheet>;
}
