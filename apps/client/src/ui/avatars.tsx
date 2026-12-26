import type { ReactNode } from 'react';

/** Red, blue, green and yellow, as on the cards. */
const HUE = ['#dc2239', '#1b60e0', '#0a7d45', '#ffc61a'];
const eyes = (x = 9, y = 30, r = 3) => <g fill="#141416"><circle cx={32 - x} cy={y} r={r} /><circle cx={32 + x} cy={y} r={r} /></g>;
const nose = (y = 38, c = '#141416') => <path d={`M28 ${y}h8l-4 5z`} fill={c} />;
const smile = <path d="M26 46q6 5 12 0" fill="none" stroke="#141416" strokeWidth="2.5" strokeLinecap="round" />;
const A: Record<string, [string, ReactNode]> = {
  fox: ['#ffc61a', <><path d="M10 10l14 12h16l14-12v24L32 56 10 34z" fill="#e2571a" /><path d="M10 34l12-2 10 14 10-14 12 2-22 22z" fill="#fff" />{eyes(10, 31)}{nose(44)}</>],
  owl: ['#1b60e0', <><path d="M12 12l10 6h20l10-6v26q0 18-20 18T12 38z" fill="#8a5a34" /><circle cx="23" cy="30" r="9" fill="#fff" /><circle cx="41" cy="30" r="9" fill="#fff" />{eyes(9, 30, 4.5)}<path d="M28 36h8l-4 8z" fill="#f6c200" /></>],
  cat: ['#0a7d45', <><path d="M12 10l12 10h16l12-10v26q0 18-20 18T12 36z" fill="#3b3f4a" /><g fill="#f6c200"><ellipse cx="23" cy="32" rx="5" ry="4" /><ellipse cx="41" cy="32" rx="5" ry="4" /></g><path d="M23 28v8M41 28v8" stroke="#141416" strokeWidth="2.5" />{nose(39, '#f08a9b')}<path d="M8 40l12 1M8 46l12-2M56 40l-12 1M56 46l-12-2" stroke="#fff" strokeWidth="1.5" /></>],
  bear: ['#dc2239', <><circle cx="16" cy="18" r="8" fill="#6d4526" /><circle cx="48" cy="18" r="8" fill="#6d4526" /><circle cx="32" cy="34" r="21" fill="#8a5a34" /><ellipse cx="32" cy="42" rx="10" ry="8" fill="#e3c9a4" />{eyes(9, 29)}{nose(37)}</>],
  frog: ['#ffc61a', <><circle cx="19" cy="20" r="9" fill="#2fa354" /><circle cx="45" cy="20" r="9" fill="#2fa354" /><ellipse cx="32" cy="37" rx="22" ry="17" fill="#2fa354" /><circle cx="19" cy="20" r="5.5" fill="#fff" /><circle cx="45" cy="20" r="5.5" fill="#fff" />{eyes(13, 20)}<path d="M17 38q15 12 30 0" fill="none" stroke="#0b4a20" strokeWidth="3" strokeLinecap="round" /></>],
  rabbit: ['#1b60e0', <><path d="M20 28Q13 4 22 4t7 22zM44 28Q51 4 42 4t-7 22z" fill="#f2efe9" /><circle cx="32" cy="39" r="18" fill="#f2efe9" />{eyes(8, 36)}{nose(42, '#f08a9b')}<path d="M29 49h6v6h-6z" fill="#fff" stroke="#141416" strokeWidth="1.5" /></>],
  panda: ['#0a7d45', <><circle cx="15" cy="18" r="8" fill="#141416" /><circle cx="49" cy="18" r="8" fill="#141416" /><circle cx="32" cy="35" r="21" fill="#fff" /><ellipse cx="23" cy="32" rx="6.5" ry="8" fill="#141416" transform="rotate(20 23 32)" /><ellipse cx="41" cy="32" rx="6.5" ry="8" fill="#141416" transform="rotate(-20 41 32)" /><circle cx="24" cy="32" r="2.5" fill="#fff" /><circle cx="40" cy="32" r="2.5" fill="#fff" />{nose(41)}</>],
  lion: ['#dc2239', <><path d="M32 6l8 5 9 0 3 9 6 7-3 9 0 9-9 4-6 7-8-3-8 3-6-7-9-4 0-9-3-9 6-7 3-9 9 0z" fill="#c2701c" /><circle cx="32" cy="33" r="16" fill="#f3bd4e" />{eyes(7, 30)}{nose(36)}{smile}</>],
  penguin: ['#ffc61a', <><path d="M12 34q0-26 20-26t20 26v24H12z" fill="#22262f" /><path d="M19 38q0-15 13-9 13-6 13 9v20H19z" fill="#fff" />{eyes(7, 34)}<path d="M26 39h12l-6 7z" fill="#e2831a" /></>],
  robot: ['#1b60e0', <><path d="M30 4h4v9h-4z" fill="#dfe3ea" /><circle cx="32" cy="6" r="4" fill="#d9221b" /><rect x="11" y="13" width="42" height="38" rx="6" fill="#dfe3ea" /><rect x="17" y="21" width="30" height="13" rx="3" fill="#141416" /><g fill="#54e08a"><rect x="22" y="25" width="6" height="5" /><rect x="36" y="25" width="6" height="5" /></g><path d="M21 42h22" stroke="#141416" strokeWidth="4" strokeDasharray="4 2" /></>],
  hippo: ['#0a7d45', <><circle cx="18" cy="16" r="6" fill="#7c7fa8" /><circle cx="46" cy="16" r="6" fill="#7c7fa8" /><path d="M16 16h32v18H16z" fill="#8e91bb" /><rect x="10" y="30" width="44" height="26" rx="12" fill="#8e91bb" />{eyes(9, 24)}<circle cx="23" cy="38" r="2.5" fill="#4a4d75" /><circle cx="41" cy="38" r="2.5" fill="#4a4d75" /><path d="M24 46v5h5v-5M35 46v5h5v-5" fill="#fff" /></>],
  dragon: ['#141416', <><path d="M14 6l8 14M50 6l-8 14" stroke="#f6c200" strokeWidth="6" /><path d="M14 20h36l4 16-10 6-4 16H24l-4-16-10-6z" fill="#d9221b" /><path d="M32 8l5 12H27z" fill="#b3130d" /><g fill="#f6c200"><path d="M17 27l12 4-8 4zM47 27l-12 4 8 4z" /></g><path d="M27 48h.1M37 48h.1" stroke="#141416" strokeWidth="4" strokeLinecap="round" /></>],
};
export const AVATARS = Object.keys(A);
/** The tile every face sits in, with the same cut corners as the cards. The ring of the turn timer follows it. */
export const TILE = 'M6 2H49L62 15V58a4 4 0 0 1-4 4H15L2 49V6a4 4 0 0 1 4-4Z';
const LEAF = 'M0 0Q5-6 11-3 7 4 0 0Z';
const FRAME: Record<string, ReactNode> = {
  quad: <g fill="none" strokeWidth="5" strokeLinejoin="round">{([['M32 2H49L62 15V32', 0], ['M62 32V58a4 4 0 0 1-4 4H32', 3], ['M32 62H15L2 49V32', 2], ['M2 32V6a4 4 0 0 1 4-4H32', 1]] as const).map(([d, i]) => <path key={i} d={d} stroke={HUE[i]} />)}</g>,
  notch: <path d={TILE} fill="none" stroke="#c6ff00" strokeWidth="5" pathLength="96" strokeDasharray="6 2" />,
  laurel: <><path d={TILE} fill="none" stroke="#fff" strokeWidth="2.5" /><g fill="#ffc61a" stroke="#141416" strokeWidth=".8">{[0, 1, 2, 3].map((i) => <g key={i}><path d={LEAF} transform={`translate(1 ${50 - i * 11}) rotate(-58)`} /><path d={LEAF} transform={`translate(63 ${56 - i * 11}) scale(-1 1) rotate(-58)`} /></g>)}</g></>,
  star: <><path d={TILE} fill="none" stroke="#fff" strokeWidth="4" />{([[8, 8], [56, 56]] as const).map(([x, y]) => <path key={x} d="M0-9l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L0 3.4-5.3 6.2l1.1-5.9-4.3-4.1 5.9-.8z" fill="#c6ff00" stroke="#141416" strokeWidth="1.2" transform={`translate(${x} ${y})`} />)}</>,
};
export function Avatar({ id, frame = 'plain', size = 44, label = '', dim }: { id: string; frame?: string; size?: number; label?: string; dim?: boolean }) {
  const [bg, art] = A[id] ?? A.fox!;
  return <svg viewBox="-2 -2 68 68" width={size} height={size} className={`shrink-0 ${dim ? 'opacity-50 grayscale' : ''}`} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true}><path d={TILE} fill={bg} /><path d="M62 20V58a4 4 0 0 1-4 4H15L6 53Z" fill="#141416" opacity=".28" /><g transform="translate(8 8) scale(.75)">{art}</g>{FRAME[frame] ?? <path d={TILE} fill="none" stroke="#fff" strokeWidth="2.5" />}</svg>;
}

// ---- team emblems --------------------------------------------------------------------
const E: Record<string, ReactNode> = {
  shield: <path d="M32 6 10 14v17c0 14 9 22 22 27 13-5 22-13 22-27V14z" />, star: <path d="m32 5 8 17 19 2-14 13 4 19-17-9-17 9 4-19L5 24l19-2z" />, bolt: <path d="M36 4 12 36h16l-4 24 28-34H34z" />, crown: <path d="M9 52 5 18l14 10L32 8l13 20 14-10-4 34z" />,
  flame: <path d="M34 4c4 12 18 18 18 34a20 20 0 0 1-40 2c0-9 6-13 8-21 6 3 7 7 7 11 5-6 8-14 7-26z" />, wave: <path d="M4 26q9-12 18 0t18 0 18 0v10q-9 12-18 0t-18 0-18 0zM4 46q9-12 18 0t18 0 18 0v10H4z" />, peak: <path d="M4 54 24 14l10 18 6-10 20 32z" />, leaf: <path d="M10 54C6 24 26 8 56 8c0 30-16 48-40 42l14-20-20 24z" />,
};
export const EMBLEMS = Object.keys(E);
const EC: Record<string, [string, string]> = { red: [HUE[0]!, '#fff'], blue: [HUE[1]!, '#fff'], green: [HUE[2]!, '#fff'], yellow: [HUE[3]!, '#141416'] };
export function Emblem({ id, size = 44 }: { id: string; size?: number }) { const [shape = 'shield', color = 'red'] = id.split('-'), [bg, fg] = EC[color] ?? EC.red!; return <svg viewBox="0 0 64 64" width={size} height={size} className="shrink-0" aria-hidden="true"><path d="M4 0H50L64 14V60a4 4 0 0 1-4 4H14L0 50V4a4 4 0 0 1 4-4Z" fill={bg} /><g transform="translate(11 11) scale(.66)" fill={fg}>{E[shape] ?? E.shield}</g></svg>; }

// ---- expressions -----------------------------------------------------------------------
const F: Record<string, [string, ReactNode]> = {
  wave: ['Hello', <><path d="M20 28v2M44 28v2" /><path d="M20 42q12 9 24 0" /><path d="M52 8l6 8M46 6l3 6" /></>], nice: ['Nice one', <><path d="M16 30l6-5 6 5M36 30l6-5 6 5" /><path d="M20 40q12 12 24 0z" fill="#141416" /></>], oops: ['Oops', <><path d="M21 28v2M43 28v2" /><circle cx="32" cy="44" r="5" fill="#141416" /></>], laugh: ['Ha ha', <><path d="M16 24l8 5-8 4M48 24l-8 5 8 4" /><path d="M18 39h28q-3 14-14 14T18 39z" fill="#141416" /></>],
  think: ['Hmm', <><path d="M16 22l10 2M44 29v2M22 30v2" /><path d="M26 45l14-3" /></>], hurry: ['Your move', <><circle cx="32" cy="34" r="15" /><path d="M32 25v9l6 4M27 12h10" /></>], angry: ['Grr', <><path d="M16 23l11 6M48 23l-11 6" /><path d="M22 47q10-9 20 0" /></>], gg: ['Good game', <><path d="M20 29v2M44 29v2" /><path d="M21 41q11 8 22 0" /><path d="M10 14l6 6M54 14l-6 6M32 6v7" /></>],
};
export const EMOTE_LABEL = (id: string) => F[id]?.[0] ?? id;
export const EmoteFace = ({ id, size = 40 }: { id: string; size?: number }) => <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true"><path d="M9 7H45L59 21V57a4 4 0 0 1-4 4H19L5 47V11a4 4 0 0 1 4-4Z" fill={id === 'angry' ? '#ff6b57' : '#c6ff00'} /><g fill="none" stroke="#141416" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">{F[id]?.[1]}</g></svg>;
