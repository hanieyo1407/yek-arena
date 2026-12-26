import { createStore, useStore } from './store.ts';

/** Hash routes work the same on a web server, inside an app bundle and from a file. */
const read = () => { const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?'); return { path: path || 'home', query: new URLSearchParams(query) }; };
export const route = createStore(read());
addEventListener('hashchange', () => route.set(read()));
export const go = (path: string, replace = false) => { const h = `#/${path}`; if (location.hash === h) return; if (replace) { history.replaceState(null, '', h); route.set(read()); } else location.hash = h; };
/** For moves that waited on an answer: if the person has gone elsewhere meanwhile, leave them there. Asks the address itself, because `route` follows it a moment later. */
export const goFrom = (from: string, path: string) => { if (read().path === from) go(path); };
export const back = (fallback = 'home') => { if (history.length > 1) history.back(); else go(fallback, true); };
export const useRoute = () => useStore(route);
