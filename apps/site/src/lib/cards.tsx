import type { Card, Color, Kind } from '@yek/engine';
import { memo, type ReactNode } from 'react';

/** The four colours of a card. The game holds the same list (`COLORS` in packages/engine/src/cards.ts); a test keeps the two equal. */
export const COLORS = ['red', 'blue', 'green', 'yellow'] as const satisfies readonly Color[];

/** The cards of the game. The same drawings as in the app (`apps/client/src/ui/card.tsx`), without its settings and language. */
export const HEX: Record<Color, string> = { red: '#dc2239', blue: '#1b60e0', green: '#0a7d45', yellow: '#ffc61a' };
const DEEP: Record<Color, string> = { red: '#a81327', blue: '#1146ad', green: '#065c32', yellow: '#e29f00' };
const INK: Record<Color, string> = { red: '#fff', blue: '#fff', green: '#fff', yellow: '#141416' };
export const COLOR_NAME: Record<Color, string> = { red: 'Red', blue: 'Blue', green: 'Green', yellow: 'Yellow' };
const EDGE = 'M7 0H83L100 17V143a7 7 0 0 1-7 7H17L0 133V7a7 7 0 0 1 7-7Z', FIELD = 'M7.5 3H81.8L97 18.2V142.5a4.5 4.5 0 0 1-4.5 4.5H18.2L3 131.8V7.5a4.5 4.5 0 0 1 4.5-4.5Z';
const BLADE: Record<Color, [number, number]> = { red: [-124, 0], blue: [-56, 1], green: [124, 2], yellow: [56, 3] };
const INDEX: Record<Kind, string> = { num: '', skip: '', reverse: '', draw2: '+2', wild: '', wild4: '+4' };
const CENTER = { fontFamily: 'inherit', fontWeight: 900, fontStretch: '100%', textAnchor: 'middle' as const, dominantBaseline: 'central' as const };

export function Pip({ color, x = 0, y = 0, r = 5, fill }: { color: Color; x?: number; y?: number; r?: number; fill?: string }) {
  const f = { fill: fill ?? 'currentColor' };
  if (color === 'red') return <path d={`M${x} ${y - r}L${x + r} ${y + r * 0.8}H${x - r}Z`} {...f} />;
  if (color === 'blue') return <circle cx={x} cy={y} r={r * 0.92} {...f} />;
  if (color === 'green') return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} {...f} />;
  return <path d={`M${x} ${y - r * 1.1}L${x + r * 1.1} ${y}L${x} ${y + r * 1.1}L${x - r * 1.1} ${y}Z`} {...f} />;
}
function Glyph({ k, x, y, s }: { k: Kind; x: number; y: number; s: number }) {
  if (k === 'skip') return <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" stroke="currentColor" strokeWidth="5"><circle r="14" /><path d="M-9.9 9.9 9.9-9.9" /></g>;
  if (k === 'reverse') return <g transform={`translate(${x} ${y}) scale(${s}) rotate(-28)`} fill="currentColor"><path d="M-13-3.5V-10H4v-5l11 8.5L4 2v-5.5z" /><path d="M13 3.5V10H-4v5L-15 6.5-4-2v5.5z" /></g>;
  return null;
}
const LABEL: Record<Kind, string> = { num: '', skip: 'Skip', reverse: 'Reverse', draw2: 'Draw Two', wild: 'Wild', wild4: 'Wild Draw Four' };
export const cardLabel = (c: Card) => (c.c ? `${COLOR_NAME[c.c]} ${c.k === 'num' ? c.n : LABEL[c.k]}` : LABEL[c.k]);

/** An original card face: one flat colour, a darker blade across it, a large centre glyph and corner indices with the colour's shape. */
export const CardFace = memo(function CardFace({ card, className = '' }: { card: Card; className?: string }) {
  const c = card.c, ink = c ? INK[c] : '#fff', idx = card.k === 'num' ? String(card.n) : INDEX[card.k];
  const corner = <g color={ink}>
    {idx ? <text x="17" y="21" fontSize={idx.length > 1 ? 17 : 21} fill="currentColor" style={CENTER}>{idx}</text> : card.k === 'wild' ? <g>{COLORS.map((k, i) => <Pip key={k} color={k} fill={HEX[k]} x={13 + (i % 2) * 9} y={16 + (i >> 1) * 9} r={3.8} />)}</g> : <Glyph k={card.k} x={17} y={21} s={0.55} />}
    {c && <Pip color={c} x={17} y={39} r={5} />}
  </g>;
  return (
    <svg viewBox="0 0 100 150" className={`card ${className}`} role="img" aria-label={cardLabel(card)}>
      <path d={EDGE} fill="#fff" />
      {c ? <><path d={FIELD} fill={HEX[c]} /><path d="M97 36V142.5a4.5 4.5 0 0 1-4.5 4.5H18.2L3 131.8V122L56 88 47 74Z" fill={DEEP[c]} /></>
        : <><path d={FIELD} fill="#141416" /><g transform="translate(50 75)">{COLORS.map((k) => { const a = (BLADE[k][0] * Math.PI) / 180, x = Math.cos(a) * 32, y = Math.sin(a) * 32; return <g key={k}><path d="M6 0 25-15 62-5 60 5 25 15Z" fill={HEX[k]} transform={`rotate(${BLADE[k][0]})`} /><g color={INK[k]}><Pip color={k} x={x} y={y} r={8} /></g></g>; })}</g></>}
      {card.k === 'num' && <text x="50" y="76" fontSize="86" fill={ink} style={CENTER}>{card.n}</text>}
      {card.k === 'draw2' && <text x="49" y="76" fontSize="56" fill={ink} style={CENTER}>+2</text>}
      {(card.k === 'skip' || card.k === 'reverse') && <g color={ink}><Glyph k={card.k} x={50} y={75} s={1.9} /></g>}
      {card.k === 'wild4' && <><path d="M20 55H72L80 63V95H28L20 87Z" fill="#141416" stroke="#fff" strokeWidth="2.5" /><text x="49" y="76" fontSize="34" fill="#fff" style={CENTER}>+4</text></>}
      {corner}<g transform="rotate(180 50 75)">{corner}</g>
    </svg>
  );
});
const four = ['red', 'blue', 'green', 'yellow'] as const;
const BACKS: Record<string, ReactNode> = {
  rays: <g transform="translate(50 75)">{Array.from({ length: 16 }, (_, i) => <path key={i} d="M0 0L-9-90H9Z" fill={i % 2 ? '#141416' : HEX[four[(i >> 1) % 4]!]} transform={`rotate(${i * 22.5})`} />)}<path d="M0-15 13 0 0 15-13 0Z" fill="#fff" /></g>,
  weave: <g>{Array.from({ length: 7 }, (_, i) => <g key={i}><path d={`M${-40 + i * 24} 150L${40 + i * 24} 0`} stroke={HEX[four[i % 4]!]} strokeWidth="7" /><path d={`M${-40 + i * 24} 0L${40 + i * 24} 150`} stroke={HEX[four[(i + 2) % 4]!]} strokeWidth="7" strokeDasharray="13 13" /></g>)}</g>,
  shapes: <g>{Array.from({ length: 24 }, (_, i) => <Pip key={i} color={four[(i + (i >> 2)) % 4]!} fill={HEX[four[(i + (i >> 2)) % 4]!]} x={17 + (i % 4) * 22} y={20 + (i >> 2) * 22} r={7.5} />)}</g>,
  waves: <g fill="none" strokeWidth="7">{Array.from({ length: 10 }, (_, i) => <path key={i} d={`M-4 ${12 + i * 15}q13-15 27 0t27 0t27 0t27 0`} stroke={HEX[four[i % 4]!]} />)}</g>,
};
let backs = 0;
/** A back without the emblem, which is a picture of its own and is placed with an img. `arena` is the back everybody starts with. */
export const CardBack = memo(function CardBack({ back = 'arena', className = '', emblem }: { back?: string; className?: string; emblem?: string }) {
  const id = `bk${back}-${++backs}`;
  return <svg viewBox="0 0 100 150" className={`card ${className}`} aria-hidden="true" focusable="false"><clipPath id={id}><path d={FIELD} /></clipPath><path d={EDGE} fill="#fff" /><g clipPath={`url(#${id})`}><rect width="100" height="150" fill="#141416" />{back === 'arena' ? <><path d="M3 131.8V96L44 147H18.2ZM97 18.2V54L56 3H81.8Z" fill="#c6ff00" />{emblem && <image href={emblem} x="18" y="39" width="64" height="72.2" />}</> : BACKS[back]}</g></svg>;
});
export type Face = { c: Color | null; k: Kind; n?: number; id?: number };
export const card = (c: Color | null, k: Kind, n?: number): Card => ({ id: Math.floor(Math.random() * 1e6), c, k, ...(n === undefined ? {} : { n }) }) as Card;
