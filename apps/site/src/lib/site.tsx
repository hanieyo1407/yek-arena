import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CONTACT, mailHref, playUrl, PUBLISHER, RELEASES_URL, REPO_URL, TAGLINE } from './config.ts';
import { Icon } from './icons.tsx';
import { A, Brand, Go, Host } from './parts.tsx';
import { usePageView } from './pages.ts';
import { useCalm } from './motion.tsx';
import { here, usePage, withFrom } from './router.ts';

/** The way into the game. It is a real address: pressing it loads the game itself, not a picture of it. */
export const PLAY_HREF = withFrom(playUrl());
/** The main navigation. `Play` goes straight into the game, like the play button; `key` is the page it belongs to. */
export const NAV = [['/', 'Home', 'home'], [PLAY_HREF, 'Play', 'play'], ['/features', 'Features', 'features'], ['/downloads', 'Downloads', 'downloads'], ['/releases', 'Releases', 'releases'], ['/about', 'About', 'about']] as const;
const STUCK = 180;

function Header() {
  const { page } = usePage(), [open, setOpen] = useState(false), [stuck, setStuck] = useState(false), burger = useRef<HTMLButtonElement>(null);
  useEffect(() => { const f = () => setStuck(scrollY > STUCK); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  useEffect(() => { setOpen(false); }, [page]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); burger.current?.focus(); } };
    const wide = matchMedia('(min-width: 861px)'), size = () => { if (wide.matches) setOpen(false); };
    addEventListener('keydown', key); wide.addEventListener('change', size);
    return () => { removeEventListener('keydown', key); wide.removeEventListener('change', size); };
  }, [open]);
  const current = (key: string) => (key === page ? 'page' : undefined);
  return (
    <>
      <header className={`header ${page === 'home' ? 'static' : ''} ${stuck && page === 'home' ? 'is-stuck' : ''}`}>
        <div className="header-in">
          <Brand />
          <nav className="nav" aria-label="Main">{NAV.map(([href, name, key]) => <A key={name} href={href} aria-current={current(key)}>{name}</A>)}</nav>
          <a href={PLAY_HREF} className="btn btn-go play-now"><Icon name="play" size={18} />Play now</a>
          <button ref={burger} type="button" className="icon-btn burger" aria-expanded={open} aria-controls="menu" aria-label={open ? 'Close the menu' : 'Open the menu'} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} size={24} /></button>
        </div>
      </header>
      <nav id="menu" className="drawer" aria-label="Main" hidden={!open}><ul>{NAV.map(([href, name, key]) => <li key={name}><A href={href} aria-current={current(key)}>{name}</A></li>)}</ul><Go href="/downloads" tone="line" icon="download">Downloads for every system</Go><Go href="/browser" tone="line" icon="play">About playing in the browser</Go></nav>
    </>
  );
}
function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div className="footer-brand">
            <Brand />
            <p className="tagline">{TAGLINE}</p>
            <p className="blurb">Card battles for two to ten players. Online, on your own network, and offline against the computer.</p>
          </div>
          <nav aria-label="The website"><h2>Arena</h2><ul>{NAV.map(([href, name]) => <li key={name}><A href={href}>{name}</A></li>)}<li><A href="/browser">Playing in the browser</A></li></ul></nav>
          <nav aria-label="Downloads"><h2>Downloads</h2><ul><li><A href="/downloads">Windows</A></li><li><A href="/downloads#macos">macOS</A></li><li><A href="/downloads#linux">Linux</A></li><li><A href="/downloads#android">Android</A></li><li><A href="/downloads#ios">iPhone and iPad</A></li><li><A href="/releases">Release notes</A></li></ul></nav>
          <nav aria-label="Information"><h2>Information</h2><ul>
            {REPO_URL && <li><a href={REPO_URL} rel="noopener noreferrer">Source code</a></li>}
            {RELEASES_URL && <li><a href={RELEASES_URL} rel="noopener noreferrer">All releases on GitHub</a></li>}
            <li><A href="/privacy">Privacy</A></li><li><A href="/terms">Terms of service</A></li><li><A href="/about#contact">Contact</A></li>
            {CONTACT.map((c) => <li key={c}><a href={mailHref(c)}>{c}</a></li>)}</ul></nav>
        </div>
        <div className="footer-base"><p>YEK! Arena{PUBLISHER ? ` is published by ${PUBLISHER}` : ''}. © {new Date().getFullYear()} {PUBLISHER || 'YEK! Arena'}. An independent card game with its own artwork; it is not affiliated with the maker of any other card game.</p><p><Host /></p></div>
      </div>
    </footer>
  );
}
/** The part of a page that changes. The same component made the HTML file of that page when the site was built. */
function Body() {
  const at = usePage(), View = usePageView(at.page), calm = useCalm();
  return <div key={at.page} id="main" tabIndex={-1} data-scene data-calm={calm || undefined}>{View ? <View /> : null}</div>;
}
export function Site({ children }: { children?: ReactNode }) {
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to the content</a>
      <Header />
      <main>{children ?? <Body />}</main>
      <Footer />
    </>
  );
}
export { here };
