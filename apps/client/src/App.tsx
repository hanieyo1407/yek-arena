import { useEffect, useState } from 'react';
import { useCurrent } from './game/current.ts';
import { ensureLocal } from './game/local.ts';
import { embedded, joinOnline, online, openOnline, ownServer, useAccount } from './game/online.ts';
import { useProfile } from './game/profile.ts';
import { useSession } from './game/session.ts';
import { useT } from './lib/i18n.ts';
import { back, go, useRoute } from './lib/router.ts';
import { useSettings } from './lib/settings.ts';
import { onBack, onOpenUrl } from './platform/bridge.ts';
import { Challenges, Compete, Cup, Cups } from './screens/Compete.tsx';
import { Help } from './screens/Help.tsx';
import { Home, Onboarding } from './screens/Home.tsx';
import { Friends, History, Profile, Ranks, Settings } from './screens/Me.tsx';
import { Auth, LanLobby, Modes, OnlineLobby, Practice } from './screens/Play.tsx';
import { Table } from './screens/Table.tsx';
import { Teams } from './screens/Teams.tsx';
import { Icon } from './ui/icons.tsx';
import { Overlays } from './ui/kit.tsx';
import { Logo } from './ui/logo.tsx';

const RAIL = [['home', 'home', 'Home'], ['play', 'play', 'Play'], ['challenges', 'target', 'Challenges'], ['teams', 'shield', 'Teams'], ['cups', 'trophy', 'Tournaments'], ['ranks', 'chart', 'Rankings'], ['friends', 'people', 'Friends'], ['profile', 'person', 'Profile'], ['history', 'clock', 'History'], ['settings', 'gear', 'Settings'], ['help', 'help', 'Help']] as const;
const TABS = [['home', 'home', 'Home'], ['play', 'play', 'Play'], ['compete', 'trophy', 'Compete'], ['friends', 'people', 'Friends'], ['profile', 'person', 'Profile']] as const;
const PARENT: Record<string, string> = { online: 'play', lan: 'play', practice: 'play', cup: 'cups', auth: 'profile' }, TAB_OF: Record<string, string> = { challenges: 'compete', teams: 'compete', cups: 'compete', cup: 'compete', ranks: 'compete', history: 'profile', settings: 'profile', help: 'profile', online: 'play', lan: 'play', practice: 'play', auth: 'profile' };

function Nav({ at }: { at: string }) {
  const t = useT(), { social } = useAccount(), badge = (k: string) => (k === 'friends' && social.incoming.length ? <span className="absolute right-1 top-0.5 size-2.5 rounded-[2px] bg-lime ring-2 ring-stage" /> : null);
  return <><nav aria-label={t('Main menu')} className="no-bar fixed inset-y-0 left-0 z-20 hidden w-[13.5rem] flex-col overflow-y-auto border-r border-line bg-stage pb-3 pl-[env(safe-area-inset-left)] lg:flex"><a href="#/home" className="mx-auto mb-3 mt-5 block"><Logo width={136} /></a>{ownServer() && <a href={ownServer()} className="-mt-1 mb-2 flex min-h-9 items-center gap-2 px-4 text-sm font-bold text-sub hover:text-lime"><Icon name="back" size={16} />{t('YEK! Arena website')}</a>}{RAIL.map(([k, icon, label]) => { const on = at === k || PARENT[at] === k; return <a key={k} href={`#/${k}`} aria-current={on ? 'page' : undefined} className={`relative flex min-h-11 items-center gap-3 border-l-4 px-4 font-bold -outline-offset-4! ${on ? 'border-lime bg-raise text-white' : 'border-transparent text-sub hover:bg-raise hover:text-white'}`}><Icon name={icon} size={20} className={on ? 'text-lime' : ''} />{t(label)}{badge(k)}</a>; })}</nav>
    <nav aria-label={t('Main menu')} className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-stage px-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] lg:hidden">{TABS.map(([k, icon, label]) => { const on = at === k || TAB_OF[at] === k; return <a key={k} href={`#/${k}`} aria-current={on ? 'page' : undefined} className={`relative flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 border-t-2 text-xs font-bold -outline-offset-4! short:min-h-12 ${on ? 'border-lime text-white' : 'border-transparent text-sub'}`}><span className={`relative grid h-7 w-14 place-items-center ${on ? 'text-lime' : ''}`}><Icon name={icon} size={21} />{badge(k)}</span><span className="short:sr-only">{t(label)}</span></a>; })}</nav></>;
}
/** Shown while the saved profile, a running local game and the online session are looked up. */
const Splash = () => { const t = useT(); return <div className="grid min-h-dvh place-items-center p-6" role="status" aria-label="YEK! Arena"><div className="grid justify-items-center"><Logo width={264} className="rise" /><p className="rise mt-6 text-center text-lg font-bold text-sub">{t('The Next Move Is Yours.')}</p><div className="mt-6 h-1 w-40 bg-raise-hi" aria-hidden="true"><div className="load h-full bg-lime" /></div></div></div>; };

function Screen({ path }: { path: string }) {
  const [a = '', b = '', c = ''] = path.split('/');
  switch (a) {
    case 'home': return <Home />; case 'play': return <Modes />; case 'practice': return <Practice />; case 'online': return <OnlineLobby />; case 'lan': return <LanLobby />; case 'auth': return <Auth />; case 'compete': return <Compete />; case 'challenges': return <Challenges />; case 'teams': return <Teams />;
    case 'cups': return <Cups />; case 'cup': return <Cup mode={b} id={c} />; case 'ranks': return <Ranks />; case 'friends': return <Friends />; case 'profile': return <Profile />; case 'history': return <History />; case 'settings': return <Settings />; case 'help': return <Help />; case 'join': return <JoinLink code={b} />; default: return <Gone />;
  }
}
const Gone = () => { useEffect(() => go('home', true), []); return null; };
function JoinLink({ code }: { code: string }) { const a = useAccount(), on = useSession(online).link === 'online'; useEffect(() => { if (on) void joinOnline(code); else if (a.status === 'out') go(`auth?next=join/${code}`, true); }, [on, a.status, code]); return <Splash />; }

export function App() {
  const t = useT(), { path } = useRoute(), s = useSettings(), p = useProfile(), cur = useCurrent(), [ready, setReady] = useState(false), at = path.split('/')[0]!;
  useEffect(() => {
    // Neither step may hold the start back: a slow server must not delay an offline game.
    const began = Date.now(); void openOnline(); ensureLocal().catch((e) => console.error(e)).finally(() => setTimeout(() => setReady(true), Math.max(0, 650 - (Date.now() - began))));
    onOpenUrl((url) => { const m = /join\/([A-Za-z0-9]{4,8})/.exec(url); if (m) go(`join/${m[1]}`); });
    onBack((leaveApp) => {
      const sheet = [...document.querySelectorAll('dialog[open]')].pop(), exit = [...document.querySelectorAll<HTMLElement>('[data-back]')].pop();
      if (sheet) sheet.dispatchEvent(new Event('cancel', { cancelable: true })); else if (exit) exit.click(); else if (location.hash === '' || location.hash === '#/home') leaveApp(); else back();
    });
  }, []);
  // Matchmaking, tournaments and invitations can seat a player while another screen is open.
  const seat = cur ? `${cur.mode}:${cur.store.get().room?.code}` : ''; useEffect(() => { const kind = cur?.store.get().room?.kind; if (ready && seat && (kind === 'queue' || kind === 'tourney') && at !== 'table') go('table'); }, [seat, ready]);
  // When the website shows the game in a frame, the frame takes the focus once the game can be used, so keys reach it without a click.
  const greeted = ready && s.onboarded && !!p.name; useEffect(() => { if (greeted && embedded() && window.top !== window.self) window.focus(); }, [greeted]);
  if (!ready) return <Splash />; if (!s.onboarded || !p.name) return <><Onboarding /><Overlays /></>;
  if (at === 'table') return <><main><Table /></main><Overlays /></>;
  return <><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-lime focus:px-3 focus:py-2 focus:text-coal" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('Skip to the content')}</a><Nav at={at} /><main id="main" tabIndex={-1} className="min-h-dvh pb-24 outline-none lg:pb-4 lg:pl-[13.5rem]"><Screen path={path} /></main><Overlays /></>;
}
