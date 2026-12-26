import { useEffect, useState, type CSSProperties } from 'react';
import { Avatar } from './avatars.tsx';
import { CardBack, CardFace, card } from './cards.tsx';
import { Icon } from './icons.tsx';

const EMBLEM = '/assets/brand/emblem-96.webp';
const HAND = [card('red', 'num', 7), card('blue', 'skip'), card('green', 'num', 4), card(null, 'wild4'), card('yellow', 'draw2')];
const SAY = [{ who: 'Chikondi', text: 'Chikondi played the yellow 7.' }, { who: 'Grace', text: 'Grace played Draw Two. The next player takes two.' }, { who: 'You', text: 'Your turn. Match the colour, the number or the symbol.' }];

/** A small picture of a table, made of the game's own cards and faces. The hand plays itself until somebody presses pause. */
export function Arena() {
  // The picture starts playing in the HTML and in the browser alike; a browser that asks for less motion stops it as soon as it knows.
  const [at, setAt] = useState(2), [play, setPlay] = useState(true);
  useEffect(() => { try { if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) setPlay(false); } catch { /* not known: keep playing */ } }, []);
  useEffect(() => { if (!play) return; const h = setInterval(() => setAt((n) => (n + 1) % 3), 2600); return () => clearInterval(h); }, [play]);
  const turn = at === 0 ? 'Chikondi' : at === 1 ? 'Grace' : 'You';
  const seat = (name: string, face: string, count: number) => <div className={`seat ${turn === name ? 'turn' : ''}`}><Avatar id={face} size={64} /><span className="name">{name}</span><span className="count" aria-label={`${count} cards`}><Icon name="cards" size={14} />{count}</span></div>;
  return (
    <div>
      <div className="arena" role="img" aria-label="A YEK! Arena table: Chikondi and Grace sit across from you, with a draw pile, the top card and your hand of five cards.">
        {seat('Chikondi', 'fox', 4)}
        <div className="mid"><div className="piles"><CardBack emblem={EMBLEM} /><CardFace card={card('yellow', 'num', 7)} className="top-pile" /></div>
          <div className="hand">{HAND.map((c, i) => <CardFace key={i} card={c} className={at === 2 && (i === 0 || i === 3 || i === 4) ? 'fits' : ''} />)}</div></div>
        {seat('Grace', 'cat', 6)}
      </div>
      <div className="arena-status"><p className="say" aria-live="off">{at === 2 ? <>Your turn. <b>Match the colour, the number or the symbol.</b></> : SAY[at]!.text}</p>
        <button type="button" className="btn btn-quiet btn-small" aria-pressed={!play} onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Play'}</button></div>
    </div>
  );
}
/** A fan of the game's own cards, and the emblem on a back. */
export function Fan() {
  const fan = [[card('red', 'reverse'), '-34%', '6%', '-17deg'], [card('blue', 'draw2'), '-18%', '-3%', '-8deg'], [card('green', 'num', 5), '0', '-6%', '0deg'], [card('yellow', 'skip'), '18%', '-3%', '8deg'], [card(null, 'wild'), '34%', '6%', '17deg']] as const;
  return (
    <div className="fan" role="img" aria-label="Five cards of YEK! Arena: Reverse, Draw Two, five, Skip and Wild.">
      <span className="glowline" aria-hidden="true" />
      {fan.map(([c, x, y, r], i) => <span key={i} className="slot" style={{ '--x': x, '--y': y, '--r': r, zIndex: i } as CSSProperties}><CardFace card={c} /></span>)}
    </div>
  );
}
export const Deck = () => <div className="deck" role="img" aria-label="Four cards of YEK! Arena, one of each colour.">{[card('red', 'num', 3), card('blue', 'num', 9), card('green', 'num', 0), card('yellow', 'num', 6)].map((c, i) => <CardFace key={i} card={c} />)}</div>;
