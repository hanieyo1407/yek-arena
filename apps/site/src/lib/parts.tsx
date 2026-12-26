import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { CONFIG, playUrl, TAGLINE } from './config.ts';
import { Icon } from './icons.tsx';
import { go, withFrom } from './router.ts';

/** A link. Addresses inside the site are followed without loading the page again; everything else is a plain link. */
export function A({ href, children, className, ...rest }: { href: string; children: ReactNode; className?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>) {
  const inside = href.startsWith('/') && !href.startsWith('/play');
  return <a href={href} className={className} {...rest} onClick={inside ? (e) => { if (e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !rest.target) { e.preventDefault(); go(href); } } : undefined}>{children}</a>;
}
/** A button that leads somewhere: a link that looks like one. */
export const Go = ({ href, tone = 'go', size, icon, after, children, className = '', ...rest }: { href: string; tone?: 'go' | 'white' | 'line' | 'quiet'; size?: 'big' | 'small'; icon?: string; after?: string; children: ReactNode; className?: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>) => (
  <A href={href} className={`btn btn-${tone} ${size ? `btn-${size}` : ''} ${className}`} {...rest}>{icon && <Icon name={icon} size={size === 'small' ? 18 : 22} />}{children}{after && <Icon name={after} size={size === 'small' ? 18 : 22} />}</A>
);
/** Goes into the game. `to` is a place in it: `practice`, `online`, `lan`, `join/ABCDE`. The game is a page of its own, so this is a plain link. */
export const PlayGo = ({ to = '', tone = 'go', size, children, ...rest }: { to?: string; tone?: 'go' | 'white' | 'line' | 'quiet'; size?: 'big' | 'small'; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>) => (
  <a href={withFrom(playUrl(to))} className={`btn btn-${tone} ${size ? `btn-${size}` : ''}`} {...rest}><Icon name="play" size={size === 'small' ? 18 : 22} />{children}</a>
);
/** The same, as a link inside a sentence or a table. */
export const PlayLink = ({ to = '', children, ...rest }: { to?: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>) => <a className="text-link" href={withFrom(playUrl(to))} {...rest}>{children}</a>;
export const SectionHead = ({ eyebrow, title, lead, lime, wide, id }: { eyebrow: string; title: ReactNode; lead?: ReactNode; lime?: boolean; wide?: boolean; id?: string }) => (
  <div className={`section-head ${wide ? 'wide-head' : ''}`}><span className={`eyebrow ${lime ? 'lime' : ''}`}>{eyebrow}</span><h2 id={id}>{title}</h2>{lead && <p className="lead">{lead}</p>}</div>
);
export const PageHead = ({ eyebrow, title, lead, children }: { eyebrow: string; title: ReactNode; lead?: ReactNode; children?: ReactNode }) => (
  <header className="page-head"><div className="wrap"><div className="in"><span className="eyebrow lime">{eyebrow}</span><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}{children}</div></div></header>
);
export const Note = ({ tone = '', icon, children }: { tone?: '' | 'warn' | 'bad'; icon?: string; children: ReactNode }) => <div className={`note ${tone}`} role={tone === 'bad' ? 'alert' : undefined}><Icon name={icon ?? (tone === 'bad' ? 'alert' : tone === 'warn' ? 'info' : 'info')} size={22} /><div>{children}</div></div>;
export const Loading = ({ children }: { children: ReactNode }) => <p className="loading-line" role="status">{children}</p>;
/** A figure with its name under it. */
export const Figure = ({ n, k, note, lime }: { n: ReactNode; k: ReactNode; note?: ReactNode; lime?: boolean }) => <div className="figure"><span className={`n ${lime ? 'lime-n' : ''}`}>{n}</span><span className="k">{k}</span>{note && <small>{note}</small>}</div>;
export const Facts = ({ rows }: { rows: [ReactNode, ReactNode][] }) => <dl className="facts">{rows.map(([k, v], i) => <div key={i} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
/** The closing invitation of every page. */
export const Cta = ({ title, text }: { title: string; text: string }) => (
  <section className="section tight"><div className="wrap"><div className="cta"><div><h2>{title}</h2><p style={{ marginTop: '0.6rem' }}>{text}</p></div>
    <div className="row"><PlayGo tone="white" size="big">Play now</PlayGo><Go href="/downloads" tone="line" size="big" icon="download">Get the app</Go></div></div></div></section>
);
export const Brand = ({ compact }: { compact?: boolean }) => (
  <A href="/" className="brand"><img src="/assets/brand/emblem-96.webp" width="85" height="96" alt="" decoding="async" /><span className="name"><b>YEK! Arena</b>{!compact && <span>{TAGLINE}</span>}</span><span className="sr-only">, home</span></A>
);
/** The name this website is served under, as far as the build knows it. Empty when the address was not set. */
export const HOST = CONFIG.url ? new URL(CONFIG.url).host : __ORIGIN__ ? new URL(__ORIGIN__).host : __HOST__;
/**
 * The name this website is served under. When the address was not set at build time it is read from the browser
 * after the page is open, so that the built page and the live page never disagree.
 */
export function Host() {
  const [h, setH] = useState('');
  useEffect(() => { setH(HOST || (typeof location === 'undefined' ? '' : location.host)); }, []);
  return <>{h}</>;
}
