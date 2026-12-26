import { Avatar, FACES } from '../lib/avatars.tsx';
import { Arena, Deck } from '../lib/arena.tsx';
import { DOCS } from '../lib/config.ts';
import { Live } from '../lib/community.tsx';
import { FIGURES } from '../lib/figures.ts';
import { Icon } from '../lib/icons.tsx';
import { A, Figure, Go, PageHead, PlayGo, SectionHead } from '../lib/parts.tsx';
import { Count, Rise } from '../lib/motion.tsx';

const F = FIGURES;
const MODES = [
  { icon: 'people', title: 'Multiplayer arena', text: 'Two to ten players at one table. Play for yourself, or in teams of two, three or four. Four formats decide how a match is won.', points: F.formats.map((f) => `${f.label}: ${f.blurb}`) },
  { icon: 'globe', title: 'Online rooms', text: 'Create a room or join one. A private room is reached with its six-character code; listed rooms appear in the lobby and can be joined or watched.', points: ['Casual and ranked queues, from a duel to 4v4', 'Invitations for friends, and spectator seats', 'A lost connection is picked up again; a computer holds a seat that stays empty'] },
  { icon: 'router', title: 'Local network play', text: 'Devices on the same Wi-Fi or hotspot play with each other directly. No internet, no account and no server.', points: ['The host announces the game; the others see it appear', 'Join by discovery, by LAN code, or by address such as 192.168.1.20:7777', 'An interrupted game can be resumed within 30 minutes'] },
  { icon: 'robot', title: 'Offline AI', text: 'A complete game with no network at all. Computer opponents at four levels of strength take the other seats.', points: ['Easy, Medium, Hard and Expert', 'Practice tables with any number of computer players', `${F.challenges} challenges, a daily challenge and solo tournaments`] },
  { icon: 'monitor', title: 'Cross-platform gaming', text: 'One game for Windows, macOS, Linux, Android, iPhone and iPad, and the browser. Any mix of them can sit at one table, online or on a local network.', points: ['Accounts and ratings are shared across devices', 'The same rules and the same artwork everywhere', 'Made for touch, mouse and keyboard'] },
  { icon: 'crown', title: 'Competitive gameplay', text: 'Results are recorded by the game itself. Rating, rankings, teams and tournaments follow from what was played.', points: ['Elo rating starting at 1200, with six tiers', 'Rankings for players, teams and tournaments: global, by region, by friends, by week and month', 'Registered teams with their own rating and honours'] },
] as const;
const GROUPS = [
  { title: 'Rules you can set', items: ['Classic rules, or presets for House party, Blitz and Marathon', 'Stacking of draw cards: off, matching only, or any', 'Seven-Zero: a 7 swaps hands, a 0 passes every hand along', 'Jump-In: play an identical card out of turn', 'Draw until playable, must play if able, play a drawn card at once', 'Wild Draw Four may be bluffed and challenged', 'Cards in hand from 3 to 10; 5 to 120 seconds per turn, or no limit', 'Penalty cards for a forgotten YEK! call'] },
  { title: 'Tables and teams', items: ['Two to ten seats; teams of up to four', 'Four match formats: Elimination, Championship, Survival and Relay', 'The host sets the rules, and everybody sees them before the match', 'The order of the cards is shuffled with the cryptographic random source of the system', 'Other players’ cards never leave the host: each player receives only what they may see'] },
  { title: 'Online play', items: ['Guests, or an account with a name and a password; no e-mail needed', 'Open rooms, private rooms and rooms joined by code', 'Casual and ranked queues: duel, table of four, 2v2, 3v3 and 4v4', 'Friends list, with presence and invitations', 'Teams with a captain, members, an emblem and their own rating', 'Public and private tournaments with a bracket for up to 32 entrants', 'Spectators at tables that allow them'] },
  { title: 'On your own network', items: ['Host from a desktop or phone app; up to the full table', 'Automatic discovery on the local network', 'A LAN code of six, seven or nine characters instead of an address', 'Join by address and port', 'A hosted game can be resumed within 30 minutes', 'Results of local games never count towards the online ranking'] },
  { title: 'Offline', items: ['The whole game runs on the device', 'Four levels of computer opponent', `${F.challenges} challenges in four difficulties, checked by the game move by move`, 'A new challenge every day', 'Tournaments against computer players', 'An interrupted match is picked up again, for up to a day'] },
  { title: 'Progress', items: ['Experience and levels from every match', `${F.achievements} achievements`, `${F.cosmetics} faces, frames, card backs and table surfaces to unlock`, 'Match history with the result of each game', 'Online and on-device progress are kept separately and clearly labelled', 'Cosmetics never change how the cards fall'] },
  { title: 'Comfort and access', items: ['English, French and Portuguese', 'Touch, mouse and keyboard; flick a card up to play it', 'Every card colour also has a shape: triangle, circle, square and diamond', 'Pattern fills and colour letters for the shapes, as an option', 'Larger text, less motion, or no motion', 'Every screen has been checked against the WCAG 2.1 AA rules for contrast and structure'] },
  { title: 'Safety and fairness', items: ['Every message to the game is checked against a strict form', 'Chat can be switched off by the host; abusive players can be removed', 'A computer plays for somebody whose connection is lost, and hands the seat back', 'Only online matches with people in every seat are rated', 'The same opponents can change each other’s rating a limited number of times a day'] },
];
export function Features() {
  return (
    <>
      <PageHead eyebrow="Features" title="Everything in the arena" lead="What YEK! Arena can do, feature by feature. Everything named here is in the game; nothing is planned and described as if it were there.">
        <div className="row"><PlayGo size="big">Try it now</PlayGo><Go href="/downloads" tone="line" size="big" icon="download">Get the app</Go></div>
      </PageHead>
      <section className="band" aria-label="The game in numbers"><div className="figures">
        <Figure n={<Count to={F.queues.length} />} k="Online queues" note={F.queues.map((q) => q.label).join(', ')} lime /><Figure n={<Count to={F.formatCount} />} k="Match formats" note={F.formats.map((f) => f.label).join(', ')} /><Figure n={<Count to={F.botLevels.length} />} k="Computer levels" note="Easy, Medium, Hard, Expert" /><Figure n={<Count to={F.achievements} />} k="Achievements" note={`And ${F.cosmetics} things to unlock`} lime /></div></section>
      <section className="section" aria-labelledby="modes-title"><div className="wrap">
        <SectionHead eyebrow="Six ways to play" title={<>One game. Six reasons to play it.</>} id="modes-title" />
        <div className="grid g2">{MODES.map((m, i) => <Rise key={m.title} as="article" className="card-box stack" style={{ alignContent: 'start' }} delay={(i % 2) * 80}><span style={{ color: 'var(--lime)' }}><Icon name={m.icon} size={32} /></span><h3 style={{ fontSize: '1.5rem' }}>{m.title}</h3><p>{m.text}</p><ul className="plain-list">{m.points.map((p) => <li key={p}>{p}</li>)}</ul></Rise>)}</div>
      </div></section>
      <section className="section deep" aria-labelledby="table-title"><div className="wrap"><div className="split">
        <Rise className="stack"><SectionHead eyebrow="The table" title={<>Fast to learn. Hard to read.</>} id="table-title" />
          <p className="lead">Play a card that matches the colour, the number or the symbol, or a wild card. If nothing fits, draw one. The first empty hand wins the round and scores every card left in the others’ hands.</p>
          <ul className="plain-list"><li><b>YEK!</b> is called when you play your second-to-last card. Forget it and anybody can catch you: two cards.</li><li><b>Wild Draw Four</b> can be a bluff. The next player may challenge it; if you did hold the colour, you draw four instead.</li><li><b>Skip, Reverse, Draw Two</b> and the wild cards turn a round around. Seven-Zero and Jump-In can be added by the host.</li></ul>
          <div className="row"><PlayGo to="practice">Play a round against the computer</PlayGo></div></Rise>
        <Rise delay={90}><Arena /></Rise>
      </div></div></section>
      <section className="section" aria-labelledby="formats-title"><div className="wrap">
        <SectionHead eyebrow="Match formats" title={<>Four ways to win a match.</>} />
        <div className="grid g4">{F.formats.map((f, i) => <Rise key={f.label} as="article" className="card-box deep-box" delay={i * 70}><span className="eyebrow lime">{String(i + 1).padStart(2, '0')}</span><h3 style={{ marginTop: '0.6rem' }}>{f.label}</h3><p>{f.blurb}</p></Rise>)}</div>
        <div className="split" style={{ marginTop: 'clamp(2rem, 5vw, 3.5rem)' }}>
          <Rise className="stack"><h3>Built for competition</h3><p className="sub">A rating starts at {F.startRating} and follows the Elo system, extended to tables with more than two sides. Six tiers mark the way: {F.tiers.map((t) => t.name).join(', ')}.</p><Live /></Rise>
          <Rise className="table-wrap" tabIndex={0} delay={90}><table className="data"><caption>Rating tiers</caption><thead><tr><th scope="col">Tier</th><th scope="col">Rating from</th></tr></thead><tbody>{F.tiers.map((t) => <tr key={t.name}><th scope="row">{t.name}</th><td>{t.min}</td></tr>)}</tbody></table></Rise>
        </div>
      </div></section>
      <section className="section deep" aria-labelledby="faces-title"><div className="wrap"><div className="split flip">
        <Rise className="stack"><SectionHead eyebrow="Your place at the table" title={<>Choose a face. Keep your record.</>} id="faces-title" />
          <p className="lead">{F.facesAtStart} of the {F.faces} faces are there from the first minute. The other faces, and every frame, card back and table surface, are unlocked by playing, never by paying, and none of them changes the cards.</p><p className="sub">{F.cosmetics} things to unlock in all, and {F.achievements} achievements. Level up by playing; the level and the record stay with your profile.</p><div className="row"><PlayGo>Choose your face</PlayGo></div></Rise>
        <Rise className="stack" delay={90}><ul className="faces" aria-label="Ten of the faces drawn for the game">{FACES.map((f) => <li key={f}><Avatar id={f} size={54} /></li>)}</ul><Deck /></Rise>
      </div></div></section>
      <section className="section" aria-labelledby="all-title"><div className="wrap">
        <SectionHead eyebrow="The complete list" title={<>Every feature, in plain words.</>} lead="If something is not in this list, the game does not have it." id="all-title" />
        <div className="grid g2">{GROUPS.map((g, i) => <Rise key={g.title} as="section" className="card-box" delay={(i % 2) * 80}><h3>{g.title}</h3><ul className="plain-list">{g.items.map((x) => <li key={x}>{x}</li>)}</ul></Rise>)}</div>
        <p className="small sub" style={{ marginTop: '1.25rem' }}>The full rules are in the help section of the game{DOCS ? <>, and in the <a className="text-link" href={`${DOCS}GAME.md`} rel="noopener noreferrer">game documentation of the source code</a></> : ''}.</p>
      </div></section>
      <section className="section tight deep"><div className="wrap"><div className="split" style={{ alignItems: 'start' }}>
        <Rise className="card-box stack"><h3>Where each way of playing works</h3><p>The browser plays offline and online. Local network hosting and automatic discovery need the installed app. The <A className="text-link" href="/browser">page about browser play</A> says exactly what is possible on your device.</p><div className="row"><Go href="/browser" tone="white">See what this device can do</Go></div></Rise>
        <Rise className="card-box stack" delay={80}><h3>What is not in the game</h3><ul className="plain-list"><li>No purchases and no advertisements.</li><li>No chat moderation service: the host of a room controls chat there, and reports are stored for whoever runs the server.</li><li>No e-mail addresses: a forgotten password cannot be reset by the player.</li><li>Local network results do not count towards the online ranking.</li><li>No screen yet for reading the reports that players send.</li></ul></Rise>
      </div></div></section>
    </>
  );
}
export default Features;
