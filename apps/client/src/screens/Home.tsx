import { dailyChallenge, levelInfo, utcDay } from '@yek/engine';
import { useEffect, useState } from 'react';
import { useCurrent } from '../game/current.ts';
import { hostLan, savedHost } from '../game/lan.ts';
import { reopenLocal } from '../game/local.ts';
import { account, useAccount } from '../game/online.ts';
import { profile, useProfile } from '../game/profile.ts';
import { useT } from '../lib/i18n.ts';
import { go } from '../lib/router.ts';
import { settings } from '../lib/settings.ts';
import { toast } from '../lib/toast.ts';
import { Avatar, AVATARS } from '../ui/avatars.tsx';
import { Icon } from '../ui/icons.tsx';
import { Bar, Btn, Field, Tag } from '../ui/kit.tsx';
import { Emblem, Logo } from '../ui/logo.tsx';
import { COSMETICS } from '@yek/engine';

/** One way to play. `lead` marks the main one on a screen. */
export function ModeCard({ icon, title, text, to, lead, note }: { icon: string; title: string; text: string; to: string; lead?: boolean; note?: string | undefined }) {
  return <a href={`#/${to}`} className={`cut group flex min-h-40 flex-col p-4 max-[359px]:px-3 transition-transform hover:-translate-y-1 active:translate-y-0 short:min-h-28 ${lead ? 'text-coal' : ''}`} style={{ '--cut': '20px', '--fill': lead ? 'var(--color-lime)' : 'var(--raise)' } as React.CSSProperties}>
    <span className="flex items-start gap-2"><Icon name={icon} size={30} className={lead ? '' : 'text-lime'} />{note && <span className="ml-auto mr-3"><Tag tone={lead ? 'ink' : 'lime'}>{note}</Tag></span>}</span>
    <span className="mt-5 flex flex-1 items-end gap-2 short:mt-3"><span className="min-w-0 flex-1 self-start"><span className="wide block text-[clamp(.86rem,4.1vw,1.06rem)] leading-tight sm:text-xl">{title}</span><span className={`mt-1 block text-[.92rem] leading-snug ${lead ? '' : 'text-sub'}`}>{text}</span></span><Icon name="next" size={20} className={`mb-0.5 hidden shrink-0 transition-transform group-hover:translate-x-1 sm:block ${lead ? '' : 'text-sub group-hover:text-lime'}`} /></span></a>;
}
/** Where online play stands right now. */
function Status() {
  const t = useT(), a = useAccount(), on = a.status === 'in', text = on ? t('Online') : a.status === 'connecting' ? t('Connecting…') : a.status === 'unreachable' ? t('Server unreachable') : t('Offline');
  return <span className="inline-flex items-center gap-1.5 text-sm text-sub" role="status"><span className={`size-2.5 shrink-0 ${on ? 'bg-lime' : a.status === 'connecting' ? 'animate-pulse bg-white' : 'border-2 border-sub'}`} aria-hidden="true" />{text}</span>;
}
export function Identity() {
  const t = useT(), p = useProfile(), a = useAccount(), me = a.me, career = me?.career ?? p.career, lv = levelInfo(career.xp);
  return <div className="flex min-w-0 items-center gap-3.5"><a href="#/profile" className="shrink-0" aria-label={t('Profile')}><Avatar id={me?.avatar ?? p.avatar} frame={me?.frame ?? p.frame} size={60} /></a><div className="min-w-0"><p className="wide truncate text-lg leading-tight">{me?.name ?? (p.name || t('Player'))}</p><p className="flex flex-wrap items-center gap-x-3"><Status />{me && me.ratedGames > 0 && <span className="text-sm font-bold">{t('Rating {n}', { n: me.rating })}</span>}</p><div className="mt-1.5 flex items-center gap-2 text-sm font-bold"><span className="whitespace-nowrap">{t('Level {n}', { n: lv.level })}</span><span className="block w-28 sm:w-40"><Bar label={t('Progress to the next level')} value={lv.into} max={lv.need} tone="bg-lime" track="bg-raise-hi" /></span></div></div></div>;
}
export function Home() {
  const t = useT(), cur = useCurrent(), p = useProfile(), [saved, setSaved] = useState(savedHost), daily = dailyChallenge(utcDay(Date.now())), dailyDone = !!p.challenges[daily.id]?.completedAt;
  useEffect(() => { document.title = `YEK! Arena · ${t('The Next Move Is Yours.')}`; }, [t]);
  return <div className="safe-x mx-auto w-full max-w-6xl pb-10"><header className="flex items-center gap-3 pb-5 pt-[max(1rem,env(safe-area-inset-top))]"><Identity /><span className="flex-1" /><a href="#/settings" aria-label={t('Settings')} className="grid size-11 shrink-0 place-items-center rounded-md bg-raise hover:bg-raise-hi lg:hidden"><Icon name="gear" /></a></header>
    {cur && <button type="button" className="mb-4 flex w-full items-center gap-3 rounded-card bg-white px-4 py-3.5 text-left font-bold text-coal" onClick={() => go('table')}><Icon name="play" /><span className="flex-1">{t('You have a game waiting')}</span>{t('Return')}<Icon name="next" /></button>}
    {!cur && saved && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card border-l-4 border-lime bg-raise px-4 py-3"><span className="flex-1 font-bold">{t('A game you were hosting was interrupted.')}</span><Btn tone="alt" onClick={() => void hostLan(true).then(() => go('table'), (e: Error) => { toast(e.message, 'bad'); setSaved(null); })}>{t('Resume hosting')}</Btn></div>}
    <section className="cut flex items-center gap-4 px-5 py-6 sm:px-8 sm:py-9 short:py-5!" style={{ '--cut': '34px' } as React.CSSProperties}><div className="min-w-0 flex-1"><h1 className="max-w-[13ch] text-[clamp(1.9rem,8.4vw,4rem)] leading-[.95] short:text-4xl!">{t('The Next Move Is Yours.')}</h1><div className="mt-3 flex items-center gap-4"><p className="max-w-md flex-1 text-sub sm:text-lg">{t('Fast card battles for two to ten players.')}</p><Emblem size={92} className="h-[5.75rem] w-auto shrink-0 sm:hidden" /></div>
      <div className="mt-6 hidden flex-wrap gap-3 sm:flex short:mt-4"><Plays /></div></div><Emblem size={248} className="mr-4 hidden h-[15.5rem] w-auto shrink-0 sm:block short:h-36!" /></section>
    <div className="mt-3 grid grid-cols-2 gap-3 max-[359px]:[&_svg]:hidden sm:hidden"><Plays /></div>
    <nav aria-label={t('Game modes')} className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"><ModeCard icon="router" title={t('Local network')} text={t('Same Wi-Fi or hotspot. No internet needed.')} to="lan" /><ModeCard icon="target" title={t('Challenges')} text={dailyDone ? t('Today’s challenge is done.') : t(daily.text)} to="challenges" note={dailyDone ? undefined : t('Today')} /><ModeCard icon="trophy" title={t('Tournaments')} text={t('Brackets online, on your network or alone.')} to="cups" /><ModeCard icon="shield" title={t('Team battles')} text={t('2v2, 3v3, 4v4 or your own line-up.')} to="teams" /></nav></div>;
}
/** The two quickest ways to a table. */
function Plays() { const t = useT(); return <><a href="#/online" className="btn btn-go min-h-14 px-2.5! text-lg sm:px-5!"><Icon name="globe" size={22} />{t('Play online')}</a><a href="#/practice" className="btn btn-alt min-h-14 px-2.5! text-lg sm:px-5!"><Icon name="robot" size={22} />{t('Practice')}</a></>; }

/** First start: a name, a face, and nothing else. */
export function Onboarding() {
  const t = useT(), p = useProfile(), [name, setName] = useState(p.name), [avatar, setAvatar] = useState(p.avatar), free = AVATARS.filter((a) => COSMETICS.some((c) => c.kind === 'avatar' && c.id === a && c.level === 1 && !c.achievement));
  const done = async (to: string) => { profile.set({ name: name.trim().slice(0, 20) || t('Player'), avatar }); settings.set({ onboarded: true }); await reopenLocal(); const q = account.get().token; go(q ? 'home' : to, true); };
  return <div className="grid min-h-dvh place-items-center p-4"><div className="w-full max-w-lg"><div className="mb-6 grid justify-items-center gap-4 text-center"><Logo width={190} className="short:w-28" /><div><h1 className="text-3xl">{t('Take a seat')}</h1><p className="mt-2 text-sub">{t('Choose a name and a face. You can play straight away, without an account.')}</p></div></div>
    <form className="paper grid gap-5 p-4" onSubmit={(e) => { e.preventDefault(); void done('home'); }}><Field label={t('Your name')} maxLength={20} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Player')} data-testid="name" />
      <fieldset><legend className="mb-2 font-bold">{t('Your face')}</legend><div className="grid grid-cols-6 gap-1">{free.map((a) => <label key={a} className={`grid cursor-pointer place-items-center rounded-lg py-2 has-focus-visible:outline-3 has-focus-visible:outline-hot ${avatar === a ? 'bg-ink' : 'hover:bg-dent'}`}><input type="radio" name="avatar" className="sr-only" checked={avatar === a} onChange={() => setAvatar(a)} /><Avatar id={a} size={40} label={t(COSMETICS.find((c) => c.id === a)!.name)} /></label>)}</div></fieldset>
      <div className="grid gap-2 sm:grid-cols-2"><Btn type="submit" icon="play" data-testid="start-playing">{t('Start playing')}</Btn><Btn tone="line" icon="help" onClick={() => void done('help')}>{t('I am new to this game')}</Btn></div></form></div></div>;
}
