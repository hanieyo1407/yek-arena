/// <reference types="vite/client" />
type Figures = import('./lib/figures.ts').Figures;
/** The version in package.json, written in by build.ts. */
declare const __VERSION__: string;
/** The text of CHANGELOG.md, written in by build.ts. */
declare const __CHANGELOG__: string;
/** The figures of the game, read from its code when the site is built (see apps/site/figures.ts). */
declare const __FIGURES__: Figures;
/** The name of the web host the game is served from, written in by build.ts (localhost while the site runs on its own). */
declare const __HOST__: string;
/** True when the server of YEK! Arena serves this website together with the game and the online service. Written in by build.ts. */
declare const __SERVED__: boolean;
/** The address this website is served under, written in by build.ts. Empty when it is not known. */
declare const __ORIGIN__: string;
/** The day this website was built, as 2026-12-25, written in by build.ts. Used where a page says how old it is. */
declare const __BUILT__: string;
declare module '*.webp' { const src: string; export default src; }
declare module '*.png' { const src: string; export default src; }
declare module '*.css' { const css: string; export default css; }
