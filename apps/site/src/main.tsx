import { hydrateRoot } from 'react-dom/client';
import './styles/site.css';
import { loadPage } from './lib/pages.ts';
import { pageOf } from './lib/paths.ts';
import { Site } from './lib/site.tsx';

/**
 * The page was made as plain HTML when the site was built: text, links and pictures are all there before this file runs.
 * Here React takes that HTML over, so that the menu, the live figures, the download picker and the game frame work.
 */
const root = document.getElementById('app'), key = pageOf(location.pathname) ?? 'home';
// Scroll reveals may hide an element until it is seen, but only in a browser that is running this file.
try { document.documentElement.classList.add('motion-ok'); } catch { /* the page simply arrives without them */ }
// The words of this page were already in the HTML; its component is fetched, and then React takes the page over.
void loadPage(key).then(() => { if (root) hydrateRoot(root, <Site />); });
