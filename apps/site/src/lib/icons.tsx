import type { ReactNode } from 'react';

/** The same line icons as in the game, drawn on a 24-unit grid with square-ended strokes. */
const P: Record<string, ReactNode> = {
  home: <path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" />, cards: <><path d="m3.5 8 7-2.6 4.4 12-7 2.6z" /><path d="M13 5h7.5v12.5H17" /></>, play: <path d="M7 4.5v15L19.5 12z" />,
  trophy: <><path d="M7 4h10v6a5 5 0 0 1-10 0zM12 15v3M8 20.5h8" /><path d="M7 6H3.5v1.5A3.5 3.5 0 0 0 7 11M17 6h3.5v1.5A3.5 3.5 0 0 1 17 11" /></>,
  people: <><circle cx="8.5" cy="8" r="3.5" /><path d="M2.5 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.3 3.3 0 0 1 0 6.4M17.5 14.4c2.6.6 4 2.6 4 5.6\" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12 20.5 3.5M17 3.5h3.5V7" /></>, chart: <path d="M4 20.5V13h4v7.5M10 20.5V4h4v16.5M16 20.5V9h4v11.5M2.5 20.5h19" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5.3l3.5 2\" /></>, gear: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1\" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.3 9.5a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.2.9-1.2 1.9\" /><path d="M12 16.4v.6\" /></>, wifi: <><path d="M2.5 9.5a14 14 0 0 1 19 0M5.7 13a9.3 9.3 0 0 1 12.6 0M8.9 16.4a4.6 4.6 0 0 1 6.2 0\" /><path d="M12 19.5v.5\" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17\" /></>, robot: <><path d="M5 8.5h14v10.5H5zM12 8.5V5M9.5 5h5M2.5 12v4M21.5 12v4\" /><path d="M9 12.5v1.5M15 12.5v1.5M9.5 16.5h5\" /></>,
  plus: <path d="M12 4.5v15M4.5 12h15" />, minus: <path d="M4.5 12h15" />, close: <path d="m5.5 5.5 13 13M18.5 5.5l-13 13" />, check: <path d="m4 12.5 5.5 5.5L20 6.5" />, back: <path d="M20 12H5M11 5.5 4.5 12l6.5 6.5" />, next: <path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" />, down: <path d="m5.5 9 6.5 6.5L18.5 9" />,
  download: <><path d="M12 3.5v11M7 10l5 5 5-5" /><path d="M4 16.5v4h16v-4" /></>, crown: <path d="M4 18.5 2.8 7.5l5 3.7L12 4.8l4.2 6.4 5-3.7L20 18.5z" />, eye: <><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  shield: <path d="M12 3 4 6v6c0 4.8 3.2 7.6 8 9 4.8-1.4 8-4.2 8-9V6z" />, bolt: <path d="M13 2.8 4.5 13.5H11l-1 7.7L19.5 10H13z" />, lock: <><path d="M5 10.5h14v10H5z" /><path d="M8 10.5V7.3a4 4 0 0 1 8 0v3.2" /></>,
  router: <><path d="M3.5 13.5h17v6.5h-17zM7 16.8h.01M10.5 16.8h.01" /><path d="M12 13.5V9M8.5 7a5 5 0 0 1 7 0M6 4.3a8.5 8.5 0 0 1 12 0" /></>, signal: <path d="M4 20v-4M9 20v-8M14 20V8M19 20V4" />, star: <path d="m12 3 2.7 5.8 6.3.8-4.7 4.3 1.2 6.3L12 17l-5.5 3.2 1.2-6.3L3 9.6l6.3-.8z" />,
  monitor: <><path d="M3 4.5h18v12H3zM8 20h8M12 16.5V20" /></>, phone: <><rect x="6.5" y="2.5" width="11" height="19" /><path d="M10 18.5h4" /></>, apple: <><path d="M12 6.5c1.2-2 3-3 5-3 0 2.3-1.4 4-3.5 4.5M16.5 12.5c0-2 1.2-3.2 2.5-3.8-1-1.6-2.6-2-4-2-1.3 0-2.2.6-3 .6s-1.7-.6-3-.6c-2.5 0-5 2-5 5.5 0 3.2 2.2 8.3 4.6 8.3 1 0 1.8-.7 3.4-.7s2.4.7 3.4.7c1.8 0 3.4-3 4.1-5-1.8-.8-3-2.3-3-4z" /></>,
  terminal: <><path d="M3 5h18v14H3z" /><path d="m7 9.5 3 2.5-3 2.5M12.5 15H17" /></>, menu: <path d="M4 7h16M4 12h16M4 17h16" />, file: <><path d="M6 2.5h8l4 4v15H6zM14 2.5v4h4" /></>, info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.4v.4" /></>,
  alert: <><path d="M12 3 2.5 20h19z" /><path d="M12 9.5v5M12 17.2v.3" /></>, external: <><path d="M13.5 4.5h6v6M19.5 4.5 11 13" /><path d="M17 13.5v6H4.5V7h6" /></>, people2: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 2.8-6.5 6.5-6.5s6.5 2.5 6.5 6.5" /></>,
  ban: <><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></>, refresh: <path d="M19.5 8.5A8.5 8.5 0 1 0 20.5 13M20.5 3.5v5h-5" />, link: <><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" /></>, download2: <><path d="M4 4.5h16v12H4z" /><path d="M8 20h8M12 16.5V20M12 7v6M9 10.5l3 3 3-3" /></>,
};
/** A system as a sign, in the same line style. */
const SYSTEM: Record<string, ReactNode> = {
  windows: <path d="M3.5 6.5 10.5 5.5V11H3.5zM12 5.3 20.5 4v7H12zM3.5 12.5H10.5V18L3.5 17zM12 12.5H20.5V20L12 18.7z" />,
  linux: <><path d="M12 2.8c2.6 0 3.8 2.4 3.8 5.2 0 1.8.9 3 1.9 4.6 1.2 2 1.8 4.2.3 5.5-1 .9-3.3 1-4.4 1.9h-3.2c-1.1-.9-3.4-1-4.4-1.9-1.5-1.3-.9-3.5.3-5.5 1-1.6 1.9-2.8 1.9-4.6 0-2.8 1.2-5.2 3.8-5.2z" /><path d="M10.4 8.2v.4M13.6 8.2v.4M10.3 11.3 12 12.4l1.7-1.1" /></>,
  macos: <><path d="M16.5 12.5c0-2 1.2-3.2 2.5-3.8-1-1.6-2.6-2-4-2-1.3 0-2.2.6-3 .6s-1.7-.6-3-.6c-2.5 0-5 2-5 5.5 0 3.2 2.2 8.3 4.6 8.3 1 0 1.8-.7 3.4-.7s2.4.7 3.4.7c1.8 0 3.4-3 4.1-5-1.8-.8-3-2.3-3-4z" /><path d="M12 6.5c1.2-2 3-3 5-3 0 2.3-1.4 4-3.5 4.5" /></>,
  android: <><path d="M3.5 16.5a8.5 8.5 0 0 1 17 0zM7 7.5 5.5 5M17 7.5 18.5 5" /><path d="M8.5 12.5h.01M15.5 12.5h.01" /></>,
  ios: <><rect x="6.5" y="2.5" width="11" height="19" /><path d="M10 18.5h4" /></>, browser: <><path d="M3 4.5h18v15H3zM3 8.5h18M6 6.5h.01M8.5 6.5h.01" /></>,
};
export const Icon = ({ name, size = 22, className = '' }: { name: string; size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className={`ic ${className}`} fill={name === 'play' || name === 'windows' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="square" aria-hidden="true" focusable="false">{P[name] ?? SYSTEM[name] ?? null}</svg>
);
