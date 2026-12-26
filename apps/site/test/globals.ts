// The seven values that `build.ts` writes into the site's code when it is built. The tests give them what a build would,
// before any file of the website is loaded. This file is the first import of every test file in this folder.
import { figures } from '../figures.ts';

const g = globalThis as Record<string, unknown>;
g.__VERSION__ = '1.0.0';
g.__CHANGELOG__ = '## 1.0.0\n\n### Added\n\n- The first release of YEK! Arena.\n';
g.__FIGURES__ = figures();
g.__HOST__ = '';
g.__ORIGIN__ = '';
g.__SERVED__ = true;
g.__BUILT__ = '2026-12-25';
// The website asks the page it is in for its settings when it runs in a browser. Here there is no page.
if (typeof g.document === 'undefined') g.document = { getElementById: () => null, querySelector: () => null, documentElement: { lang: 'en' }, addEventListener: () => {}, title: '' };
if (typeof g.location === 'undefined') g.location = { href: 'http://localhost/', origin: 'http://localhost', host: 'localhost', pathname: '/', hash: '', search: '' };
if (typeof g.matchMedia === 'undefined') g.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
if (typeof g.localStorage === 'undefined') g.localStorage = { length: 0, key: () => null, getItem: () => null, setItem: () => {}, removeItem: () => {} };
if (typeof g.navigator === 'undefined') g.navigator = { language: 'en', userAgent: 'node' };
export {};
