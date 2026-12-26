import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { loadReleases, releases } from '../lib/api.ts';
import { Avatar } from '../lib/avatars.tsx';
import { CONFIG, DOCS, playUrl } from '../lib/config.ts';
import { loadLocalSave, loadOnlineSave, localSave, onlineSave, osName, useDevice, useFit } from '../lib/game.ts';
import { Icon } from '../lib/icons.tsx';
import { A, Facts, Go, Note, PlayGo, SectionHead } from '../lib/parts.tsx';
import { dateText, newest, viewRelease } from '../lib/releases.ts';
import { withFrom } from '../lib/router.ts';
import { useStore } from '../lib/store.ts';
import { Rise } from '../lib/motion.tsx';

/** What this device already has of the game: read from the game's own storage, and from the online server when there is a session. */
export function Profile() {
  const l = useStore(localSave), o = useStore(onlineSave);
  useEffect(() => { loadLocalSave(); void loadOnlineSave(); }, []);
  const resume = l.playing ? 'table' : 'home';
  if (l.known && l.onboarded && l.name) {
    const m = o.state === 'ok' ? o.me : null;
    return <div className="profile-line" data-testid="profile"><Avatar id={m?.avatar ?? 'fox'} size={64} /><div className="who"><span className="tiny sub">{m ? `Signed in online as ${m.name}` : 'Your profile on this device'}</span><b>{m?.name ?? l.name}</b>
      <span className="small sub">Level {m ? m.level : l.level}{m && m.ratedGames > 0 ? ` · Rating ${m.rating}` : ''}{!m && l.games ? ` · ${l.games} ${l.games === 1 ? 'match' : 'matches'}, ${l.wins} won` : ''}{l.playing ? ' · A match is waiting' : ''}</span></div>
      <PlayGo to={resume} tone="go">{l.playing ? 'Return to the match' : 'Continue'}</PlayGo></div>;
  }
  return <div className="profile-line" data-testid="profile-new"><Avatar id="fox" size={64} /><div className="who"><span className="tiny sub">New here?</span><b>Take a seat in ten seconds</b><span className="small sub">Choose a name and a face. No account needed to play against the computer.</span></div><PlayGo to="practice">Start now</PlayGo></div>;
}
const MODES = [
  { icon: 'robot', title: 'Practice against the computer', text: 'A table is dealt at once, with computer opponents at the level you choose. Works without an account and without the online server.', to: 'practice', label: 'Start a practice match', ok: 'Works in this browser' },
  { icon: 'target', title: 'Challenges', text: 'Goals of four difficulties, each checked by the game move by move, and a new one every day.', to: 'challenges', label: 'Open the challenges', ok: 'Works in this browser' },
  { icon: 'globe', title: 'Online rooms and ranked play', text: 'Open a room with a code, join one by code, or enter a queue. Ranked matches, friends, teams and tournaments need the online server.', to: 'online', label: 'Open the online lobby', ok: 'Needs the online server' },
  { icon: 'trophy', title: 'Tournaments', text: 'Single elimination, double elimination or round robin. On your own, fill the seats with computer players; online, let others enter.', to: 'cups', label: 'Open tournaments', ok: 'Offline and online' },
] as const;
/** Says plainly what browser play can and cannot do on this device. Nothing here is hidden when the answer is no. */
export function Fit() {
  const d = useDevice(), fit = useFit(), r = useStore(releases);
  useEffect(() => { void loadReleases(); }, []);
  const latest = r.state === 'ok' ? newest(r.value) : null, v = latest ? viewRelease(latest) : null, app = !!v?.files.some((f) => f.format === 'exe' || f.format === 'dmg' || f.format === 'deb');
  const byAddress = !d || !d.secure || !d.local;
  const lan: [string, string, 'ok' | 'part' | 'no', string] = !d || !d.secure || d.local ? ['Local network, joining by address', 'The game can connect to a host on your network when you enter its address, for example 192.168.1.20:7777. That works from this page.', 'ok', 'Can be tried here'] : ['Local network, joining by address', 'Browsers do not let a secure page open a plain connection to a device on your own network. So a local game cannot be joined by address from this page. The desktop and phone apps do not have this limit.', 'no', 'Not possible from this page'];
  const rows: [string, string, 'ok' | 'part' | 'no', string][] = [
    ['Offline play against the computer', 'The complete game runs inside this page. It keeps your profile, progress and unfinished matches in this browser.', !fit ? 'part' : fit.ok ? 'ok' : 'no', !fit ? 'Checking this browser' : fit.ok ? 'Works in this browser' : 'Not possible in this browser'],
    ['Online play', 'Rooms, queues, friends, teams, rankings and tournaments are played on the online server through an encrypted connection.', (d && (d.sameOrigin || d.local)) || CONFIG.server.startsWith('https://') ? 'ok' : 'part', d?.sameOrigin ? 'Uses the server of this website' : CONFIG.server ? 'Uses the online server set for this website' : 'No online server is set for this copy of the website'],
    ['Hosting a local network game', 'A browser cannot listen for connections and cannot announce itself on a network. Hosting needs the desktop or phone app.', 'no', 'Needs the installed app'],
    ['Finding local games automatically', 'A browser cannot look for hosts on the network. The installed apps do that by themselves.', 'no', 'Needs the installed app'],
    lan,
  ];
  return (
    <section className="section deep" aria-labelledby="fit-title"><div className="wrap">
      <SectionHead eyebrow="What browser play can do" title={<>The truth about playing here.</>} lead="YEK! Arena is the same game in every place. Two things depend on the device, and this page says which." id="fit-title" />
      <Rise className="stack">
        <Facts rows={[['This device says', d ? osName(d.os) : 'Being read from this browser…'], ['Connection', d ? (d.secure ? 'Secure (https)' : 'Not secure (http)') : 'Being read from this browser…'], ['Can run the game', !fit ? 'Being checked…' : fit.ok ? 'Yes' : `No: this browser lacks ${fit.missing.join(', ')}`]]} />
        <div className="table-wrap" tabIndex={0}><table className="data" data-testid="fit"><thead><tr><th scope="col">Way of playing</th><th scope="col">In this browser</th><th scope="col">State</th></tr></thead><tbody>
          {rows.map(([name, text, state, label]) => <tr key={name}><th scope="row">{name}</th><td>{text}</td><td><span className={`tag ${state === 'ok' ? 'lime' : state === 'no' ? 'bad' : 'white'}`}>{label}</span></td></tr>)}
        </tbody></table></div>
        {fit && !fit.ok && <Note tone="bad"><b>This browser cannot run the game.</b> It lacks {fit.missing.join(', ')}. {app ? 'Install the app instead.' : 'Try a current version of Chrome, Edge, Firefox or Safari.'}</Note>}
        {(!fit || fit.ok) && <Note tone="warn" icon="router"><b>{byAddress ? 'On this page, local network games need the installed app.' : 'Local network games can be joined by address here, but not hosted.'}</b> {d?.os === 'ios' ? 'On iPhone and iPad the app is distributed through the App Store.' : 'Install the app on a phone or computer to host, or to find games by themselves.'} <A className="text-link" href="/downloads">See the downloads</A>.</Note>}
        {d?.os && d.os !== 'ios' && d.os !== 'android' && <div className="card-box stack lime-edge"><h3>Playing from the installed app</h3><p>{app && v ? `Version ${v.release.version}${v.release.date ? ` of ${dateText(v.release.date)}` : ''} can be installed on ${osName(d.os)}.` : 'An app can be installed on this computer, which can also host games on your network.'}</p><div className="row"><Go href="/downloads" tone="white" icon="download">Downloads for {osName(d.os)}</Go></div></div>}
        {d?.os === 'ios' && <div className="card-box stack lime-edge"><h3>Playing on iPhone and iPad</h3><p>Safari runs the whole game, including offline play. The iPhone and iPad app adds local network hosting and automatic discovery, and is distributed by Apple.</p><div className="row"><Go href="/downloads#ios" tone="white" icon="ios">About the app for iPhone and iPad</Go></div></div>}
      </Rise>
    </div></section>
  );
}
function Stage() {
  const fit = useFit(), [state, setState] = useState<'idle' | 'open' | 'failed'>('idle'), frame = useRef<HTMLIFrameElement>(null), d = useDevice();
  useEffect(() => { loadLocalSave(); }, []);
  const open = () => { if (fit && !fit.ok) { setState('failed'); return; } setState('open'); requestAnimationFrame(() => frame.current?.focus()); };
  return (
    <div className="stack" style={{ gap: '0.9rem' }} data-testid="stage">
      <div className="play-stage">
      {state !== 'open' && (
        <div className="play-cover play-big" style={{ '--cover': 'url(/assets/img/table-1600.webp)' } as CSSProperties}>
          <div className="in">
            <span className="eyebrow lime">YEK! Arena in your browser</span>
            <h2 className="display">The table is ready.</h2>
            <p className="lead" style={{ maxWidth: '46ch' }}>This button opens the real game inside this page. Nothing is installed, and offline play needs no account.</p>
            <div className="row"><button type="button" className="btn btn-go btn-big" onClick={open} data-testid="start-here"><Icon name="play" size={24} />Play here</button><PlayGo tone="white" size="big">Open full screen</PlayGo></div>
            {fit && !fit.ok && <Note tone="bad">This browser cannot run the game: it lacks {fit.missing.join(', ')}.</Note>}
            <p className="small sub">Local network games can be hosted only from the installed apps.{d ? (d.secure && !d.local ? ' From this secure page they cannot be joined by address either.' : ' Here they can be joined by address.') : ''}</p>
          </div>
        </div>
      )}
      {state === 'open' && <iframe ref={frame} className="play-frame" src={withFrom(playUrl())} title="YEK! Arena, the game" allow="fullscreen; autoplay; clipboard-write; web-share" allowFullScreen data-testid="game-frame" />}
      {state === 'failed' && <div role="alert"><Note tone="bad">The game cannot start in this browser.</Note></div>}
      </div>
      <div className="row"><span className="small sub">{state === 'open' ? 'Playing inside this page. If your browser blocks embedded pages, use the link instead.' : 'Or open the game on its own page, without the website around it.'}</span><PlayGo tone="line" size="small">Open the game on its own page</PlayGo></div>
    </div>
  );
}
export function PlayPage() {
  const fit = useFit(), d = useDevice();
  return (
    <>
      <div className="play-page"><div className="wrap">
        <div className="play-head"><div><span className="eyebrow lime">Play</span><h1 className="display">Play YEK! Arena</h1></div><p>The real game, running in this browser. Offline play needs no account; online play uses {CONFIG.server ? 'the online server of YEK! Arena' : 'the server of this website'}.</p></div>
        <div className="stack" style={{ gap: '0.9rem' }}>
          <Profile />
          <div className="play-bar"><span className="status"><span className={`dot ${fit && !fit.ok ? 'off' : fit ? '' : 'wait'}`} aria-hidden="true" />{!fit ? 'Checking this browser…' : fit.ok ? 'This browser can run the game' : 'This browser cannot run the game'}</span><span className="status sub"><Icon name="lock" size={16} />{!d ? 'Checking the connection…' : d.secure ? 'Secure connection' : 'Not a secure connection'}</span><span className="spacer" />
            <PlayGo tone="go" size="small">Open the game in this tab</PlayGo></div>
          <Stage />
          <p className="small sub">The game above is the same application that the desktop and phone apps contain. Your progress in this browser stays here, and comes back when you return to this address.</p>
        </div>
      </div></div>
      <section className="section tight"><div className="wrap">
        <SectionHead eyebrow="Four ways to start" title={<>Choose your table.</>} />
        <div className="grid g2">{MODES.map((m, i) => <Rise key={m.title} as="article" className="mode" style={{ minHeight: '12rem' }} delay={(i % 2) * 80}><Icon name={m.icon} size={30} /><h3>{m.title}</h3><p>{m.text}</p><div className="row" style={{ justifyContent: 'space-between' }}><a className="go" href={withFrom(playUrl(m.to))}>{m.label}<Icon name="next" size={18} /></a><span className="tag line">{m.ok}</span></div></Rise>)}</div>
      </div></section>
      <Fit />
      <section className="section tight"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <Rise className="card-box stack"><h3>How the game is connected to this website</h3><p>The game is built from the same source code as the apps and is served under this website. It reads and writes its saved progress in the storage of this browser for this address.</p><p>{CONFIG.server ? `Online play in this browser talks to ${CONFIG.server}, the same server the desktop and phone apps use.` : 'Online play in this browser talks to the server of this website, at the same address.'}</p></Rise>
        <Rise className="card-box stack" delay={80}><h3>If the game does not start</h3><ul className="plain-list"><li>Allow JavaScript for this page.</li><li>Some browsers block the storage of saved progress in private windows or when cookies are blocked. The game still runs, but forgets your progress when the window closes.</li><li>If an embedded game is blocked by a browser setting, use <b>Open the game in this tab</b>.</li></ul>{DOCS && <a className="text-link" href={`${DOCS}WEBSITE.md`} rel="noopener noreferrer">Technical notes on the website and the game</a>}</Rise>
      </div></div></section>
    </>
  );
}
export function PlayTeaser() {
  return (
    <section className="section tight"><div className="wrap"><div className="card-box lime-edge stack"><h3>Nothing to install</h3><p>The game runs right in the browser, on a computer, a tablet or a phone. Choose a name, choose a face, and take a seat. Offline play needs no account and no internet.</p><div className="row"><PlayGo size="big">Play now</PlayGo><A className="text-link" href="/browser">How browser play works</A></div></div></div></section>
  );
}
export default PlayPage;
