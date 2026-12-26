import { CONFIG, CONTACT, isPhone, mailHref, PUBLISHER, telHref, VERSION } from '../lib/config.ts';
import { A, Go, Note, PageHead, SectionHead } from '../lib/parts.tsx';
import { Rise } from '../lib/motion.tsx';

/** A statement about what is not there. Each one is true of the code of the website, the game and the server. */
const NONE = [
  ['No tracking and no analytics', 'This website and the game contain no analytics, no advertising and no trackers from other companies. Nothing you do here is counted anywhere.'],
  ['No cookies', 'Neither this website nor the game sets cookies.'],
  ['Nothing is sent about you to others', 'The pages, the fonts and the pictures are delivered from the same place as the game. This website asks one outside address for anything: the public list of releases on api.github.com, and only when a source repository has been named for it. Nothing about you is sent with that request beyond what any browser sends, and the files themselves are downloaded from github.com.'],
  ['No e-mail address needed', 'An account in the game is a name and a password. No e-mail address or telephone number is asked for.'],
  ['No sales and no sharing', 'There is no advertising and no selling or passing on of personal information in the software.'],
  ['No location, contacts or device identifiers', 'The game does not ask for the location of the device, its contacts, its photographs or any advertising identifier.'],
] as const;
const LOCAL = [
  ['The website', 'This website stores nothing of its own. When the game has been played in the same browser, the page about browser play reads the name, the level and the number of matches from the game’s own saved progress, and shows them to you. They stay in the browser.'],
  ['The game, in the browser', 'The game keeps your profile, settings, progress and any unfinished match in the storage of the browser. If you sign in online, it also keeps the key of that sign-in there.'],
  ['The installed apps', 'The desktop and phone apps keep the same information on the device, in the storage reserved for the app.'],
] as const;
const ONLINE = [
  ['Your player profile', 'The name you chose, your face and frame, your level and experience, your achievements, your rating and the number of rated matches.'],
  ['Your password, not as text', 'Only a scrambled form of the password is stored, made with scrypt and a random value per player. The password itself is never stored and cannot be read back.'],
  ['Your sign-ins', 'For each device you are signed in on: a scrambled form of the sign-in key, and when it was last used. A sign-in ends after 60 days without use, or when you sign out.'],
  ['Your results', 'Every finished online match: who took part, at which seats, in which team, with which result and rating change. The rankings are calculated from this.'],
  ['Friends, blocks and teams', 'The list of players you have added, accepted or blocked. Teams you belong to or lead, and invitations.'],
  ['Tournaments and challenges', 'Tournaments you entered, your place in them and points, and the challenges you completed.'],
  ['Reports you make', 'If you report a player: whom, the reason and what you wrote, with the time. Whoever runs the server can read them; the software has no screen for reports yet.'],
  ['Technical data, briefly', 'The server counts requests per network address for a short time, to stop abuse. The count is kept in the memory of the server, not in the database, and is discarded shortly after. When the server logs errors, they can include network addresses.'],
  ['What you say at the table', 'Chat messages and quick expressions are passed on to the other players in the room while you are there. They are not written to the database.'],
] as const;
const Link = ({ v }: { v: string }) => <a className="text-link" href={isPhone(v) ? telHref(v) : mailHref(v)}>{v}</a>;
export function Privacy() {
  const reach = CONFIG.privacy.length ? CONFIG.privacy : CONTACT, people = CONFIG.owners;
  return (
    <>
      <PageHead eyebrow="Privacy" title="Privacy in YEK! Arena" lead="This page describes what the software of YEK! Arena does with information, as its code is written today, and who is responsible for it. It is not yet a complete legal statement: the legal basis and the periods for which data is kept still have to be written down by the publisher.">
        <div className="row"><a className="btn btn-go" href="#to-be-added">What still has to be added</a><a className="btn btn-line" href="#in-short">Read the description</a></div></PageHead>
      <section className="section tight" aria-label="Status of this page"><div className="wrap">
        <Note tone="warn" icon="info"><b>This is a draft, written from the code.</b> Everything described below is true of the software and can be checked in its source code. A complete privacy policy also has to name the legal basis for handling data, the periods for which it is kept, and the rights that data protection law gives where you live. Those parts have not been provided yet and are marked at the end of this page.</Note>
        <dl className="facts" style={{ marginTop: '1.5rem' }} data-testid="privacy-status">
          <dt>Version</dt><dd>Draft of {new Date(`${__BUILT__}T12:00:00`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}, written from the code of version {VERSION}</dd>
          <dt>Who publishes the game</dt><dd>{PUBLISHER ? `${PUBLISHER}${CONFIG.country ? `, ${CONFIG.country}` : ''}` : 'Not named yet. To be added by the publisher.'}</dd>
          <dt>Who runs the online service of this website</dt><dd>{CONFIG.operator || 'Not named yet. To be added by the operator of this server.'}</dd>
          <dt>Contact for privacy questions</dt><dd>{reach.length ? reach.map((v, i) => <span key={v}>{i > 0 && ', '}<Link v={v} /></span>) : 'No contact address has been provided yet.'}</dd>
          <dt>Complete legal policy</dt><dd>Not provided yet</dd>
        </dl>
        {people.length > 0 && <Rise className="card-box stack" style={{ marginTop: '1.5rem' }} data-testid="privacy-owners"><h3>The people responsible</h3>
          <p className="sub">YEK! Arena is owned and developed by the people named here. Write to any of them about your data, or to ask for something on this page to be put right.</p>
          <ul className="plain-list">{people.map((o) => <li key={o.name}><b style={{ color: '#fff' }}>{o.name}</b>{o.group ? ` (${o.group})` : ''}{o.role ? `, ${o.role.toLowerCase()}` : ''}{CONFIG.country ? `, ${CONFIG.country}` : ''}. {o.email && <>E-mail: <Link v={o.email} />. </>}{o.phone && <>Telephone: <Link v={o.phone} />.</>}</li>)}</ul></Rise>}
      </div></section>
      <section className="section deep" id="in-short" aria-labelledby="short-title"><div className="wrap">
        <SectionHead eyebrow="In short" title={<>What the software does not do.</>} lead="Each of these statements can be checked in the source code of the website, the game and the server." id="short-title" />
        <div className="grid g3">{NONE.map(([t, x], i) => <Rise key={t} as="article" className="card-box deep-box" delay={(i % 3) * 70}><h3>{t}</h3><p>{x}</p></Rise>)}</div>
      </div></section>
      <section className="section" aria-labelledby="device-title"><div className="wrap">
        <SectionHead eyebrow="On your device" title={<>What stays with you.</>} lead="Practice against the computer and games on a local network need no account. What they produce never leaves the device." id="device-title" />
        <div className="grid g3">{LOCAL.map(([t, x], i) => <Rise key={t} as="article" className="card-box" delay={i * 80}><h3>{t}</h3><p>{x}</p></Rise>)}</div>
        <p className="sub" style={{ marginTop: '1.25rem' }}>You can remove all of it by deleting the site data of this page in your browser, or by removing the app from the device.</p>
      </div></section>
      <section className="section deep" aria-labelledby="online-title"><div className="wrap">
        <SectionHead eyebrow="Online play" title={<>What the online server keeps.</>} lead="Only when you choose to play online and sign in does a server store anything about you. This is what the software of the server stores, and nothing else." id="online-title" />
        <div className="grid g2">{ONLINE.map(([t, x], i) => <Rise key={t} as="article" className="card-box deep-box" delay={(i % 2) * 80}><h3>{t}</h3><p>{x}</p></Rise>)}</div>
      </div></section>
      <section className="section" aria-labelledby="control-title"><div className="wrap">
        <SectionHead eyebrow="In your hands" title={<>What you can do.</>} id="control-title" />
        <div className="grid g2">
          <Rise as="article" className="card-box stack" delay={0}><h3>Correct your profile</h3><p>In the game, under Me, you can change your name, your face and frame and your password.</p></Rise>
          <Rise as="article" className="card-box stack" delay={80}><h3>Leave a team or remove a friend</h3><p>Captains can remove members, members can leave, and a friend can be removed or blocked at any time.</p></Rise>
          <Rise as="article" className="card-box stack" delay={160}><h3>Delete your account</h3><p>Under Me, in the game, <b>Delete account</b> removes the account for good. With it go the sign-ins, the friendships, the results, the progress and the teams you lead. Your name stays in the match records of the people you played with, because those are their history too.</p></Rise>
          <Rise as="article" className="card-box stack" delay={240}><h3>Ask the people who run it</h3><p>Write to the contacts at the top of this page to ask what is stored about you, to have something corrected, or to have an account removed if you cannot sign in any more.</p></Rise>
        </div>
        <p className="sub" style={{ marginTop: '1.25rem' }}><b style={{ color: '#fff' }}>What deleting leaves behind.</b> The software itself has no fixed period after which old data is deleted, and no export of your data. Whether the operator of a server deletes anything, and when, is for the operator to state.</p>
      </div></section>
      <section className="section tight" id="to-be-added" aria-labelledby="added-title"><div className="wrap">
        <SectionHead eyebrow="To be added" title={<>What is missing from this page.</>} lead="These belong to the publisher and the operator. They cannot be written from the code." id="added-title" />
        <ul className="plain-list"><li>The legal basis on which personal data is handled, and how long each kind of data is kept.</li><li>The rights that data protection law gives where you live, and how to exercise them with the people named above.</li><li>How a complaint can be made to a data protection authority.</li><li>The postal address of whoever is responsible, if a postal address is to be given.</li><li>Whether the publisher or operator adds anything to the software, for example server logs that are kept, backups of the database, or a content delivery network in front of this website. The software of the server writes a line for some errors and warns when it saves running games and tournaments, and does not remove such lines by itself.</li></ul>
        <p className="sub" style={{ marginTop: '1.25rem' }}>Until these are added, treat this page as a description of the software and of who is responsible for it, not as a complete legal promise.</p>
      </div></section>
      <section className="section deep" aria-labelledby="next-title"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <div className="stack"><SectionHead eyebrow="Continue" title={<>Questions about the game itself?</>} id="next-title" /></div>
        <Rise className="card-box stack"><p>How browser play connects to the server, and what the website reads on your device, is described on the <A className="text-link" href="/browser">page about browser play</A>. The terms of use are on the <A className="text-link" href="/terms">next page</A>.</p><div className="row"><Go href="/about#contact" tone="line">Contact</Go><Go href="/terms" tone="quiet">Terms of service</Go></div></Rise>
      </div></div></section>
    </>
  );
}
export default Privacy;
