import { PUBLISHER } from './config.ts';
import { loadPage } from './pages.ts';
import { metaFor, pageOf, PAGES, type PageKey } from './paths.ts';
import { createStore, useStore } from './store.ts';

/**
 * The site is several plain pages. Each one exists as its own HTML file, and each one is made from the same components.
 * Moving between them in the browser only swaps the body, so the header and its play button stay where they are.
 */
export interface At { page: PageKey }
export const here = createStore<At>({ page: pageOf(typeof location === 'undefined' ? '/' : location.pathname) ?? 'home' });
export const usePage = () => useStore(here);
/** Adds `?from=site` to a link into the game, so the game knows it was opened from here. */
export const withFrom = (href: string) => (href.includes('#') ? href : `${href}${href.includes('?') ? '&' : '?'}from=site`);
/** The address of a page of the site, with its closing slash: the place where its HTML file is. */
export const pathOf = (key: PageKey) => (key === 'home' ? '/' : `/${PAGES.find((x) => x.key === key)?.path.replace(/^\//, '') ?? key}/`);

/** What the tab and the search engines are told about the page that is now open. */
function retitle(key: PageKey) {
  const m = metaFor(key, PUBLISHER);
  document.title = m.title;
  const set = (sel: string, value: string) => { const el = document.querySelector(sel); if (el) el.setAttribute('content', value); };
  set('meta[name="description"]', m.description); set('meta[property="og:title"]', m.title); set('meta[property="og:description"]', m.description); set('meta[name="twitter:title"]', m.title); set('meta[name="twitter:description"]', m.description);
}
const jump = (hash: string) => { const id = decodeURIComponent(hash.replace(/^#/, '')); if (!id) return; const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'start' }); };
/** The element of a page that is leaving it, if there is one. */
export function oldScene(): HTMLElement | null {
  const el = document.querySelector('[data-scene]');
  return el instanceof HTMLElement ? el : null;
}
/**
 * Moves to another page of the site. The page that is open slides away while the next one rises into its place,
 * and the tab and the search engines are told about the page that is now open.
 */
export async function visit(key: PageKey, path: string, hash = '', push = true) {
  const was = here.get().page, at = path === '/' || path.endsWith('/') ? path : `${path}/`;
  if (push && (location.pathname !== at || location.hash !== hash)) history.pushState({ page: key }, '', `${at}${hash}`);
  // The words of a page travel in a file of their own: it is fetched first, and the page that is open stays until it is there.
  await loadPage(key);
  if (was !== key) {
    retitle(key);
    const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
    const leave = oldScene(), wait = calm() ? 0 : 200;
    // Land after the new page is in the document, so focus and any anchor jump find the page that arrived.
    const land = () => requestAnimationFrame(() => {
      window.scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true });
      if (hash) jump(hash);
    });
    if (leave) {
      // The page that is leaving fades a step up while the next one rises into its place.
      leave.classList.add('scene-out');
      window.setTimeout(() => { here.set({ page: key }); land(); }, wait);
      return;
    }
    here.set({ page: key }); land();
    return;
  }
  if (hash) requestAnimationFrame(() => jump(hash));
}
export const go = (href: string) => {
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) { location.href = href; return; }
  const key = pageOf(url.pathname);
  if (!key) { location.href = href; return; }
  visit(key, url.pathname.replace(/\/+$/, '') || '/', url.hash);
};
if (typeof addEventListener === 'function') addEventListener('popstate', () => { const key = pageOf(location.pathname); if (key) void visit(key, location.pathname.replace(/\/+$/, '') || '/', location.hash, false); });
