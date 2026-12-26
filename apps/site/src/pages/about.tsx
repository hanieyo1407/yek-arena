import { Arena } from '../lib/arena.tsx';
import { Avatar, FACES } from '../lib/avatars.tsx';
import { CONFIG, CONTACT, DOCS, isPhone, mailHref, PUBLISHER, REPO_URL, SECURITY, TAGLINE, telHref } from '../lib/config.ts';
import { Boards, Live } from '../lib/community.tsx';
import { FIGURES } from '../lib/figures.ts';
import { Icon } from '../lib/icons.tsx';
import { Go, Host, PageHead, PlayGo, SectionHead } from '../lib/parts.tsx';
import { Rise } from '../lib/motion.tsx';

/** An address written as a link: a telephone number or an e-mail address. */
export const Reach = ({ v }: { v: string }) => <a className="text-link" href={isPhone(v) ? telHref(v) : mailHref(v)}>{v}</a>;
const List = ({ list }: { list: string[] }) => <>{list.map((v, i) => <span key={v}>{i > 0 && ', '}<Reach v={v} /></span>)}</>;

function Owners() {
  if (!CONFIG.owners.length) return null;
  return (
    <section className="section deep" id="owners" aria-labelledby="owners-title"><div className="wrap">
      <SectionHead eyebrow="Who is behind it" title={<>The people who own YEK! Arena.</>} lead="The game, this website and the online service are owned and developed by the people named here." id="owners-title" />
      <div className="grid g2">
        {CONFIG.owners.map((o, i) => <Rise key={o.name} as="section" className="card-box deep-box stack" data-testid="owner" delay={i * 90}>
          <h3>{o.name}</h3>
          <p className="sub">{[o.role, o.group, CONFIG.country].filter(Boolean).join(' · ')}</p>
          <ul className="plain-list no-dot">
            {o.email && <li>E-mail: <Reach v={o.email} /></li>}
            {o.phone && <li>Telephone: <Reach v={o.phone} /></li>}
            {o.github && <li>GitHub: <a className="text-link" href={`https://github.com/${o.github}`} rel="noopener noreferrer">@{o.github}</a></li>}
          </ul>
        </Rise>)}
      </div>
      <p className="sub" style={{ marginTop: '1.25rem' }}>This page names the owners because they asked to be named. Nothing else about the history of the game is written here: there is no story to tell yet beyond the game itself.</p>
    </div></section>
  );
}
function Contact() {
  return (
    <section className="section deep" id="contact" aria-labelledby="contact-title"><div className="wrap">
      <SectionHead eyebrow="Contact" title={<>How to reach the arena.</>} id="contact-title" />
      <div className="grid g2">
        <Rise as="section" className="card-box stack" data-testid="contact-publisher"><h3>Contact</h3>
          {CONTACT.length ? <><p>Write to <List list={CONTACT} />{CONFIG.owners.length === 2 ? ' — either of the two owners' : ''}.</p>{CONFIG.owners.some((o) => o.phone) && <p className="sub">By telephone: <List list={CONFIG.owners.map((o) => o.phone).filter(Boolean)} />.</p>}</> : <><p>A contact address for YEK! Arena has not been provided yet. Until it is set, this section stays empty rather than showing an address that does not exist.</p><span className="tag white">To be added by the publisher</span></>}
          {PUBLISHER ? <p className="sub">YEK! Arena is owned and published by {PUBLISHER}{CONFIG.country ? `, ${CONFIG.country}` : ''}.</p> : <p className="sub">The name of the publisher has not been provided yet.</p>}</Rise>
        <Rise as="section" className="card-box stack" data-testid="contact-security" delay={80}><h3>Security reports</h3>
          {SECURITY.length ? <p>Found a weakness in the game, in this website or in the server? Write to <List list={SECURITY} /> and describe how to repeat it. Please give the details time to be put right before they are published.</p> : <p>A contact for security reports has not been provided yet.</p>}
          {REPO_URL ? <p className="sub">The code is public. A report can also be made as a private security advisory on GitHub, in the <a className="text-link" href={`${REPO_URL}/security`} rel="noopener noreferrer">Security</a> tab of the repository.</p> : <p className="sub">The address of the source code has not been set for this copy of the website.</p>}</Rise>
        <Rise as="section" className="card-box stack" delay={160}><h3>Trouble at a table</h3><p>Every room has a host. The host can switch chat off, remove a player and close the room. A player can be reported from the game, and the report is stored for whoever runs the server; the software has no screen for reading reports yet. To reach a person about something that happened at a table, write to the addresses above.</p></Rise>
        <Rise as="section" className="card-box stack" delay={240}><h3>Running a copy of your own</h3><p>The game, the server and this website can all be run by anybody. {DOCS ? <>The <a className="text-link" href={`${DOCS}DEPLOY.md`} rel="noopener noreferrer">deployment documentation</a> of the source code explains how.</> : 'The source code comes with instructions for doing so.'}</p>{REPO_URL ? <div className="row"><a className="btn btn-line btn-small" href={REPO_URL} rel="noopener noreferrer">Open the repository</a></div> : <p className="sub">The address of the source code has not been provided yet.</p>}</Rise>
      </div>
    </div></section>
  );
}
export function About() {
  return (
    <>
      <PageHead eyebrow="About" title={TAGLINE} lead="YEK! Arena is a competitive card game for two to ten players: online, on your own network, and against the computer. The name is the call you make when one card is left.">
        <div className="row"><PlayGo size="big">Play now</PlayGo><Go href="/features" tone="line" size="big">See the features</Go></div>
      </PageHead>
      <section className="section" aria-labelledby="story-title"><div className="wrap"><div className="split">
        <Rise className="stack prose"><SectionHead eyebrow="The story" title={<>Every move matters.</>} id="story-title" />
          <p>The arena is built around one idea: that a card game is decided move by move. There is no luck to buy and no advantage to own. What you hold, what you play and when you call it: that is the whole game.</p>
          <p>The table is fast enough for a phone on a bus and deep enough for a long evening with friends. It can be played with strangers across the world, with the people on your own Wi-Fi when the internet is down, or alone against computer players that are given no help. The same game, the same rules and the same cards in every one of those places.</p>
          <p>YEK! Arena began as one small program for a single table. Today the same program runs in the browser, on Windows, macOS, Linux, Android and iPhone and iPad, and one authoritative game keeps the rules everywhere.</p></Rise>
        <Rise><Arena /></Rise>
      </div></div></section>
      <section className="section deep" aria-labelledby="identity-title"><div className="wrap">
        <SectionHead eyebrow="Competitive by design" title={<>The arena is yours to command.</>} lead="Competition in YEK! Arena comes from what happens at the table, and from nowhere else." id="identity-title" />
        <div className="grid g3">
          <Rise as="article" className="card-box deep-box"><span style={{ color: 'var(--lime)' }}><Icon name="crown" size={30} /></span><h3>Results are earned</h3><p>A rating changes only after online matches in which every seat was a person. Games against the computer and on a local network never count towards the online ranking.</p></Rise>
          <Rise as="article" className="card-box deep-box" delay={80}><span style={{ color: 'var(--lime)' }}><Icon name="shield" size={30} /></span><h3>The game keeps the record</h3><p>One authoritative game deals the cards, checks every move and records the result. Other players’ cards never leave the machine that holds the table.</p></Rise>
          <Rise as="article" className="card-box deep-box" delay={160}><span style={{ color: 'var(--lime)' }}><Icon name="star" size={30} /></span><h3>Nothing is for sale</h3><p>There are no purchases and no advertisements. Faces, frames, card backs and tables are unlocked by playing, and none of them changes how the cards fall.</p></Rise>
        </div>
        <p className="tagline say">{TAGLINE}</p>
      </div></section>
      <section className="section" aria-labelledby="access-title"><div className="wrap"><div className="split">
        <Rise className="stack prose"><SectionHead eyebrow="Open to everybody" title={<>A seat for everyone.</>} id="access-title" />
          <p><b>Accessible.</b> The game is written in English, French and Portuguese. Every colour of card also has a shape, and pattern fills with colour letters can be added, so nobody has to rely on telling colours apart. Text can be made larger, and motion reduced or switched off. Every screen has been checked against the WCAG 2.1 AA rules.</p>
          <p><b>Playable anywhere.</b> By touch, with a mouse or with the keyboard. A computer, a tablet or a phone is enough, and the browser needs nothing installed.</p>
          <p><b>Fair to new players.</b> A first match needs no account and no sign-up. Computer opponents play for the weakest seat until a person takes it, so a table is never empty for long.</p>
          <div className="row"><PlayGo to="practice">Take a seat</PlayGo></div></Rise>
        <Rise className="stack" delay={90}><h3 className="wide">Faces drawn for the arena</h3><ul className="faces" aria-label="Ten of the faces drawn for the game">{FACES.map((f) => <li key={f}><Avatar id={f} size={54} /></li>)}</ul>
          <p className="sub">The game holds {FIGURES.faces} faces, {FIGURES.backs} card backs, {FIGURES.tables} table surfaces and {FIGURES.frames} frames. {FIGURES.facesAtStart} of the faces are there from the first minute; the rest are unlocked by playing. The logo, the cards, the faces and everything else on this website were drawn for YEK! Arena.</p></Rise>
      </div></div></section>
      <section className="section tight" aria-labelledby="community-title"><div className="wrap">
        <SectionHead eyebrow="Community" title={<>The people in the arena.</>} lead="Every online result becomes a place in a ranking, a point for a team, or a step in a tournament. The rankings below are read from the online server as this page opens." id="community-title" /><Live /><Boards /></div></section>
      <section className="section tight deep" aria-labelledby="facts-title"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <div className="stack"><SectionHead eyebrow="In short" title={<>What YEK! Arena is.</>} id="facts-title" /></div>
        <Rise><dl className="facts">
          <dt>Name</dt><dd>YEK! Arena</dd>
          <dt>Tagline</dt><dd>{TAGLINE}</dd>
          <dt>Kind of game</dt><dd>A card game of matching and taking, for {FIGURES.players} players, alone or in teams</dd>
          <dt>Ways to play</dt><dd>Online, on a local network without internet, and offline against the computer</dd>
          <dt>Platforms</dt><dd>{FIGURES.platforms.join(', ')}</dd>
          <dt>Languages</dt><dd>{FIGURES.languages.join(', ')}</dd>
          <dt>Owners and developers</dt><dd>{PUBLISHER ? `${PUBLISHER}${CONFIG.country ? `, ${CONFIG.country}` : ''}` : 'Not named yet'}</dd>
          <dt>Contact</dt><dd>{CONTACT.length ? <List list={CONTACT} /> : 'Not provided yet'}</dd>
          <dt>Source code</dt><dd>{REPO_URL ? <a className="text-link" href={REPO_URL} rel="noopener noreferrer">{REPO_URL.replace('https://', '')}</a> : 'The address has not been provided yet'}</dd>
          <dt>This website</dt><dd><Host /></dd>
        </dl></Rise></div></div></section>
      <Owners />
      <Contact />
    </>
  );
}
export default About;
