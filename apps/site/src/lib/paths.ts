/**
 * The pages of the website. Every page is a plain HTML file, made when the site is built; the same pages are used in the browser.
 * The game itself is NOT one of them: it is copied to /play/ as it is built, so that PLAY NOW opens the real game.
 * The page about playing in the browser therefore lives under /browser/.
 */
export const PAGES = [
  { path: '/', file: 'index.html', key: 'home' },
  { path: '/browser', file: 'browser/index.html', key: 'play' },
  { path: '/features', file: 'features/index.html', key: 'features' },
  { path: '/downloads', file: 'downloads/index.html', key: 'downloads' },
  { path: '/releases', file: 'releases/index.html', key: 'releases' },
  { path: '/about', file: 'about/index.html', key: 'about' },
  { path: '/privacy', file: 'privacy/index.html', key: 'privacy' },
  { path: '/terms', file: 'terms/index.html', key: 'terms' },
] as const;
export type PageKey = (typeof PAGES)[number]['key'];
/** The address of the game inside the project: the built client is copied there. */
export const PLAY_DIR = 'play';
export const pageOf = (pathname: string): PageKey | null => { const p = pathname.replace(/\/+$/, '') || '/'; return (PAGES.find((x) => x.path === p)?.key ?? null); };

/** The title and the description of each page, for the tab, for search engines and for share previews. */
export function metaFor(key: PageKey, publisher: string): { title: string; description: string } {
  const who = publisher ? `, published by ${publisher}` : '';
  const m: Record<PageKey, { title: string; description: string }> = {
    home: {
      title: 'YEK! Arena — competitive card battles for 2 to 10 players',
      description: 'Play YEK! Arena in your browser: competitive card battles for 2 to 10 players. Online rooms, local network play and offline computer opponents.',
    },
    play: {
      title: 'Play YEK! Arena in your browser',
      description: 'The real YEK! Arena game, running in this browser. Practice against the computer without an account; rooms, ranked play and tournaments use the online server.',
    },
    features: {
      title: 'Features of YEK! Arena',
      description: 'Every feature of YEK! Arena, in plain words: tables of 2 to 10 players, online rooms, local network play, computer opponents, teams, tournaments and challenges.',
    },
    downloads: {
      title: 'Downloads — YEK! Arena for Windows, macOS, Linux and Android',
      description: 'YEK! Arena for Windows, macOS, Linux and Android. Only files that have really been published are offered, with their version, size and installation steps.',
    },
    releases: {
      title: 'Releases and changelog — YEK! Arena',
      description: 'The latest version of YEK! Arena, when it came out, what changed in it and which systems it is for, read from the published releases and the changelog.',
    },
    about: {
      title: 'About YEK! Arena — The Next Move Is Yours.',
      description: `YEK! Arena is a competitive card game for 2 to 10 players: online, on your own network and against the computer${who}. The Next Move Is Yours.`,
    },
    privacy: {
      title: 'Privacy — YEK! Arena',
      description: 'What this website and the game YEK! Arena store, what they do not store, who runs the online service, and how to reach the people behind it.',
    },
    terms: {
      title: 'Terms of service — YEK! Arena',
      description: 'The terms under which YEK! Arena is offered, what is promised and what is not, and the rules of conduct at an online table.',
    },
  };
  return m[key];
}
