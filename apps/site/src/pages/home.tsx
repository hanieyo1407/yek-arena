import { useEffect } from 'react';
import { loadReleases, loadStatus, releases, status } from '../lib/api.ts';
import { Fan } from '../lib/arena.tsx';
import { plain, readChangelog } from '../lib/changelog.ts';
import { CHANGELOG, CONFIG, GAME_SERVER, playUrl, RELEASES_URL, VERSION } from '../lib/config.ts';
import { Boards, Live } from '../lib/community.tsx';
import { FIGURES } from '../lib/figures.ts';
import { Icon } from '../lib/icons.tsx';
import { A, Cta, Figure, Go, Note, PlayGo, SectionHead } from '../lib/parts.tsx';
import { newest, noted, viewRelease } from '../lib/releases.ts';
import { withFrom } from '../lib/router.ts';
import { useParallax } from '../lib/parallax.tsx';
import { Count, Rise } from '../lib/motion.tsx';
import { useStore } from '../lib/store.ts';

/** The five things in the strip under the hero. Every one of them is in the game today. */
const STRIP = [
  ['people', '2–10 players', 'Alone or in teams'],
  ['globe', 'Online multiplayer', 'Rooms, queues, friends'],
  ['router', 'LAN rooms', 'Same Wi-Fi, no internet'],
  ['robot', 'Offline AI', 'Four levels of computer'],
  ['monitor', 'Cross-platform', 'Computer, phone and browser'],
] as const;
/** The six things the arena is made of, and where each one can be tried. */
const ARENA = [
  { icon: 'people', title: 'Multiplayer arena', text: 'Two to ten players at one table. Play for yourself or in teams of two, three or four, and choose how the match is won.', to: 'practice', label: 'Take a seat' },
  { icon: 'globe', title: 'Online rooms', text: 'Open a room and send its code, join a listed room, or find an opponent in a queue. Chat, emotes and spectator seats are part of it.', to: 'online', label: 'Play online' },
  { icon: 'router', title: 'Local network play', text: 'Devices on the same Wi-Fi or a phone hotspot find each other and play. No internet, no account, no server.', to: 'lan', label: 'How local play works', page: '/features' },
  { icon: 'robot', title: 'Offline AI', text: 'A complete table of computer opponents at four levels, with challenges and tournaments. Everything works with the network off.', to: 'practice', label: 'Play against the computer' },
  { icon: 'monitor', title: 'Cross-platform gaming', text: 'The browser, Windows, macOS, Linux, Android, iPhone and iPad hold the same game. Any mix of them can sit at one table.', to: '', label: 'See the downloads', page: '/downloads' },
  { icon: 'crown', title: 'Competitive gameplay', text: 'A rating that only changes against people, six tiers, team rankings and tournaments with a bracket for up to 32 entrants.', to: 'ranks', label: 'See the rankings' },
] as const;

function Version() {
  const r = useStore(releases), s = useStore(status);
  useEffect(() => { void loadReleases(); void loadStatus(); }, []);
  const latest = r.state === 'ok' ? newest(r.value) : null, v = latest ? viewRelease(latest) : null, quiet = !CONFIG.server && !GAME_SERVER && !__SERVED__, live = s.state === 'ok' && !quiet;
  return <p className="hero-version">
    {v ? <><span className="tag lime">Version {v.release.version}</span>{v.release.date ? <span>Released {new Date(v.release.date).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}</span> : <span>Listed by the publisher</span>}{v.files.length > 0 && <A href="/downloads">Downloads</A>}</>
      : <><span className="tag white">Browser edition {VERSION}</span><A href="/downloads">See what is available for your device</A></>}
    {live && <span className="livestat"><span className="dot" aria-hidden="true" />Online server reachable</span>}
    {quiet && <span className="livestat"><span className="dot off" aria-hidden="true" />No online server is connected to this copy of the website. Offline play works.</span>}
  </p>;
}
export function Hero() {
  const { ref, par, calm } = useParallax<HTMLDivElement>();
  return (
    <section className="hero" aria-labelledby="hero-title" ref={ref}>
      <picture className="hero-bg" style={{ transform: calm ? 'none' : `translate3d(0, ${par * -42}px, 0)` }}>
        <source media="(max-width: 760px)" srcSet="/assets/img/hero-tall.webp" width="900" height="1200" />
        <img src="/assets/img/hero-1600.webp" srcSet="/assets/img/hero-960.webp 960w, /assets/img/hero-1600.webp 1600w" sizes="100vw" width="1600" height="900" alt="" fetchPriority="high" decoding="async" />
      </picture>
      <div className="hero-in">
        <div className="hero-main">
          <p className="tagline">The Next Move Is Yours.</p>
          <h1 id="hero-title" className="display">YEK<span className="excl">!</span> Arena</h1>
          <p className="hero-copy">Every card is a move. Every move changes the game. Challenge friends, compete online, and take your place in the arena.</p>
          <div className="hero-actions">
            <a href={withFrom(playUrl())} className="btn btn-go" data-testid="hero-play"><Icon name="play" size={24} />Play now</a>
            <a href="#arena" className="btn btn-line">Explore the arena</a>
            <A href="/downloads" className="btn btn-quiet"><Icon name="download" size={22} />Download</A>
          </div>
          <Version />
        </div>
        <ul className="strip" aria-label="What YEK! Arena offers">{STRIP.map(([icon, title, text]) => <li key={title}><Icon name={icon} size={26} /><div><b>{title}</b><span>{text}</span></div></li>)}</ul>
      </div>
    </section>
  );
}
export function Figures() {
  const s = useStore(status), v = s.state === 'ok' ? s.value : null;
  return (
    <section className="band" aria-label="The arena in numbers">
      <div className="figures">
        <Figure n={FIGURES.players} k="Players at one table" note="Alone, in teams of up to four, or everybody against everybody" lime />
        <Figure n={<Count to={FIGURES.formatCount} />} k="Match formats" note={FIGURES.formats.map((f) => f.label).join(', ')} />
        <Figure n={<Count to={FIGURES.challenges} />} k="Challenges" note={`${FIGURES.challengeDifficulties} difficulties, and a new challenge every day`} />
        {v ? <Figure n={<Count to={v.matches} />} k="Matches played online" note="Counted by the online server" lime /> : <Figure n={<Count to={FIGURES.computerLevels} />} k="Levels of computer opponent" note={FIGURES.botLevels.map((b) => b[0]!.toUpperCase() + b.slice(1)).join(', ')} />}
      </div>
    </section>
  );
}
export function Arena() {
  return (
    <section className="section" id="arena" aria-labelledby="arena-title">
      <div className="wrap">
        <SectionHead eyebrow="Explore the arena" title={<>Six things the arena is made of.</>} lead="The rules are the same everywhere. What changes is who sits at the table, and what is at stake." id="arena-title" />
        <div className="modes">
          {ARENA.map((m, i) => <Rise key={m.title} as="article" className={`mode ${i === 0 ? 'lead' : ''}`} delay={(i % 3) * 70}><Icon name={m.icon} size={30} /><h3>{m.title}</h3><p>{m.text}</p>
            {'page' in m && m.page ? <A className="go" href={m.page}>{m.label}<Icon name="next" size={18} /></A> : <a className="go" href={withFrom(playUrl(m.to))}>{m.label}<Icon name="next" size={18} /></a>}</Rise>)}
        </div>
      </div>
    </section>
  );
}
const CAPTION: Record<string, string> = { table: 'A practice match against three computer players, on a computer', room: 'An online room with four players, before the first card', lan: 'Local network play in a browser: join a game by its code or address', practice: 'Setting up a practice table', lobby: 'The online lobby: the ranked queues and the rooms that are open' };
const SHOWS = [
  { id: 's-table', icon: 'cards', title: 'The table', text: 'Four colours, four shapes, one decision after another. The table shows whose turn it is, what colour is in play, and which of your cards fit. Every colour also has a shape of its own, so the game never depends on telling colours apart.', points: ['108 cards, 7 in each hand', 'Skip, Reverse, Draw Two, Wild and Wild Draw Four', 'Call YEK! with one card left, or be caught'], to: 'practice', label: 'Sit down at a table', shot: 'table' },
  { id: 's-room', icon: 'globe', title: 'Online rooms', text: 'Open a room, share its code, and friends are at your table in seconds. Leave it open to the lobby, or keep it private. Chat, send a quick expression, or hand the seat to a computer when somebody has to leave.', points: ['Private and listed rooms, with a code to join', 'Spectators, chat and team chat', 'Your seat is kept if the connection drops'], to: 'online', label: 'Open the online lobby', shot: 'room' },
  { id: 's-lan', icon: 'router', title: 'Local network play', text: 'One device hosts, the others join. Games on the same Wi-Fi or a phone hotspot appear by themselves; there is also a short LAN code and a plain address. No internet, no account, no server.', points: ['Automatic discovery on the network', 'A LAN code of six to nine characters', 'An interrupted game can be resumed'], to: 'lan', label: 'Open local network play', shot: 'lan' },
  { id: 's-ai', icon: 'robot', title: 'Offline against AI', text: 'Four levels of computer opponent that see exactly what a person in that seat would see. Play a full match, take on a challenge, or run a tournament on your own. Progress is kept on the device.', points: ['Easy, Medium, Hard and Expert', 'Practice tables of 2 to 10 players', 'Works with the network off'], to: 'practice', label: 'Play a practice match', shot: 'practice' },
  { id: 's-compete', icon: 'crown', title: 'Competitive play', text: 'Rated duels and ranked tables, teams with their own rating, and tournaments with a bracket. Levels, achievements and faces to unlock never change how the cards fall.', points: [`Elo rating from ${FIGURES.startRating}, ${FIGURES.tiers.length} tiers`, 'Team ranking for 2v2, 3v3 and 4v4', 'Rankings by week, month, region and friends'], to: 'ranks', label: 'See the rankings', shot: 'lobby' },
] as const;
function Shot({ name, caption, portrait }: { name: string; caption: string; portrait?: boolean }) {
  return <figure className={`shot ${portrait ? 'portrait' : ''}`}><img src={`/assets/img/${name}-960.webp`} srcSet={`/assets/img/${name}-960.webp 960w, /assets/img/${name}-1600.webp 1600w`} sizes="(max-width: 900px) 100vw, 58vw" width="1600" height="1000" loading="lazy" decoding="async" alt={caption} /><figcaption>From the game</figcaption></figure>;
}
export function Shows() {
  return (
    <section className="section deep" aria-labelledby="shows-title">
      <div className="wrap">
        <SectionHead eyebrow="Inside the game" title={<>This is what you play.</>} lead="Every picture on this page is a screenshot of the game itself, taken while it was running. Nothing here is a drawing of something that does not exist." id="shows-title" />
        <div className="shows">
          {SHOWS.map((s, i) => <Rise key={s.id} as="article" className={`show ${i % 2 ? 'flip' : ''}`} aria-labelledby={s.id}>
            <div className="show-text"><Icon name={s.icon} size={34} /><h3 id={s.id}>{s.title}</h3><p>{s.text}</p><ul className="plain-list">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
              <div className="row"><PlayGo to={s.to} tone={i === 0 ? 'go' : 'white'}>{s.label}</PlayGo><Go href="/features" tone="line">All features</Go></div></div>
            <div className="devices">{i === 0 ? <><Shot name="table" caption={CAPTION.table!} /><figure className="shot portrait"><img src="/assets/img/table-phone-780.webp" width="780" height="1688" loading="lazy" decoding="async" alt="The same game on a phone" /><figcaption>On a phone</figcaption></figure></> : <Shot name={s.shot} caption={CAPTION[s.shot] ?? 'A screen of the game'} />}</div>
          </Rise>)}
        </div>
      </div>
    </section>
  );
}
export function HowItWorks() {
  return (
    <section className="section" aria-labelledby="how-title">
      <div className="wrap">
        <SectionHead eyebrow="Three steps" title={<>From this page to your first move.</>} id="how-title" />
        <ol className="numbered">
          <Rise as="li"><h3>Play in the browser</h3><p>Press Play Now, choose a name and a face, and a practice table is dealt straight away. No account and no installation.</p></Rise>
          <Rise as="li" delay={80}><h3>Bring people in</h3><p>Open an online room and send its code, or install the app on every device on your Wi-Fi and they will find each other.</p></Rise>
          <Rise as="li" delay={160}><h3>Make it yours</h3><p>Add an account for ranked play, friends, teams and the ranking, and take your progress with you to the desktop and phone apps.</p></Rise>
        </ol>
      </div>
    </section>
  );
}
export function CommunityTeaser() {
  return (
    <section className="section tight" aria-labelledby="community-title">
      <div className="wrap">
        <SectionHead eyebrow="Community" title={<>Who is on top right now.</>} lead={<><Live /> The rankings below are read from the online server when you open this page.</>} id="community-title" />
        <div className="split" style={{ alignItems: 'start', marginBottom: '1.75rem' }}><Rise className="stack"><h3>Every result is recorded by the game</h3><p className="sub">Only online matches in which every seat is a person change a rating. Games against the computer and on a local network are for progress and practice, and never count towards the online ranking.</p><div className="row"><PlayGo to="ranks" tone="white">Open the rankings in the game</PlayGo><Go href="/about" tone="line">About YEK! Arena</Go></div></Rise>
          <Rise delay={80}><Boards /></Rise>
          <Rise className="card-box lime-edge stack" delay={160}><h3>Share the arena</h3><p className="sub">A room has a code of six characters. Send it to a friend and they enter it under Play online, Join by code. The same code works in the browser and in every app.</p><div className="row"><PlayGo to="online" tone="line">Join or open a room</PlayGo></div></Rise></div>
      </div>
    </section>
  );
}
function Latest() {
  const r = useStore(releases);
  useEffect(() => { void loadReleases(); }, []);
  const latest = r.state === 'ok' ? newest(r.value) : null, v = latest ? viewRelease(latest) : null, log = readChangelog(CHANGELOG)[0];
  return (
    <div className="card-box stack lime-edge">
      <span className="eyebrow">Latest version</span>
      {v ? <><p className="wide" style={{ fontSize: '2.2rem', lineHeight: 1 }}>{v.release.version}</p><p className="sub">{v.release.date ? `Published ${new Date(v.release.date).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}.` : noted(v.release) ? 'Listed in the notes of the publisher, without a date.' : 'Published.'} {v.files.length ? `${v.files.length} ${v.files.length === 1 ? 'file' : 'files'} to download.` : 'No files to download yet.'}</p><div className="row"><Go href="/releases" tone="white" icon="file">Release notes</Go>{RELEASES_URL && <a className="text-link" href={RELEASES_URL} rel="noopener noreferrer">All releases</a>}</div></>
        : log ? <><p className="wide" style={{ fontSize: '2.2rem', lineHeight: 1 }}>{log.version}</p><p className="sub">{log.date ? `${new Date(log.date + 'T12:00:00').toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}, ` : ''}as written in the changelog of the source code. No app has been published yet.</p>{log.groups[0] && <ul className="plain-list">{log.groups[0].items.slice(0, 3).map((x) => <li key={x}>{plain(x)}</li>)}</ul>}<div className="row"><Go href="/releases" tone="white" icon="file">Read the changelog</Go></div></> : <p className="sub">There is no release yet.</p>}
    </div>
  );
}
export function DownloadsTeaser() {
  return (
    <section className="section deep" aria-labelledby="get-title">
      <div className="wrap">
        <SectionHead eyebrow="Downloads" title={<>One game, on every screen you own.</>} lead="The desktop and phone apps hold the same game as the browser. Any mix of them can sit at one table." id="get-title" />
        <div className="split" style={{ alignItems: 'stretch' }}>
          <Rise className="grid g2">
            {[['windows', 'Windows', '10 and 11, x64 and ARM64'], ['macos', 'macOS', 'Apple silicon and Intel'], ['linux', 'Linux', 'DEB, RPM and AppImage'], ['android', 'Android', 'One APK for every processor'], ['ios', 'iPhone and iPad', 'Through the App Store or TestFlight'], ['browser', 'Browser', 'This page. Nothing to install.']].map(([id, name, text]) => <A key={id} href={`/downloads#${id}`} className="os-card"><Icon name={id!} size={30} /><b>{name}</b><span>{text}</span></A>)}
          </Rise>
          <Rise className="stack" delay={120}><Latest /><Note><b>No file is offered that does not exist.</b> The downloads page shows only the builds that have been published, and says plainly when one is missing or still to come.</Note></Rise>
        </div>
      </div>
    </section>
  );
}
export function BrowserNote() {
  return (
    <section className="section tight"><div className="wrap"><div className="split" style={{ alignItems: 'center' }}>
      <Rise className="stack"><span className="eyebrow lime">Play in the browser</span><h2 style={{ fontSize: 'clamp(1.7rem, 3.4vw, 2.6rem)' }}>The real game, not a picture of it.</h2><p className="lead">Play Now opens the same application that runs in the desktop and phone apps. Practice and challenges work offline; online rooms, ranked play and tournaments use the online server.</p><div className="row"><PlayGo size="big">Play now</PlayGo><Go href="/browser" tone="line">How browser play works</Go></div></Rise>
      <Rise className="stack" delay={90}><div className="card-box stack"><h3>Good to know in a browser</h3><ul className="plain-list"><li><b>Offline play</b> works. The whole game runs inside this page.</li><li><b>Online play</b> needs the online server to be reachable.</li><li><b>Local network games</b> can be joined by address, but a browser cannot host one or find one by itself. The desktop and phone apps can.</li></ul><Note tone="warn" icon="router">To host a game on your own Wi-Fi, install the app. <A className="text-link" href="/downloads">See the downloads</A>.</Note></div><Fan /></Rise>
    </div></div></section>
  );
}
export function Home() {
  return (
    <>
      <Hero />
      <Figures />
      <Arena />
      <Shows />
      <HowItWorks />
      <CommunityTeaser />
      <DownloadsTeaser />
      <BrowserNote />
      <Cta title="Take your place in the arena." text="A table is dealt in seconds. Bring a friend, take on the computer, or enter the ranking." />
    </>
  );
}
export default Home;
