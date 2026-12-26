// Builds the website into apps/site/dist: one plain HTML file per page, the script and the style, the pictures, and the game.
//
//   npm run build:site                 what is written where
//   npm run dev:site                   builds, then builds again on every change and serves it (see preview.ts)
//
// Everything the website says about itself comes from site.config.json, from CHANGELOG.md and from the code of the game:
// nothing is typed into a page by hand. See docs/WEBSITE.md.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { figures } from './figures.ts';

const here = import.meta.dirname, root = resolve(here, '../..'), out = resolve(here, process.env.SITE_DIST ?? 'dist'), pub = join(here, 'public');
const watch = process.argv.includes('--watch');
const DEBUG = watch || !!process.env.SITE_DEBUG;

// ---- 1. what the website is told ---------------------------------------------------------------------------------
interface Owner { name: string; role: string; group: string; email: string; phone: string; github: string }
interface Config { repository: string; server: string; url: string; play: string; stores: { googlePlay: string; appStore: string }; owners: Owner[]; country: string; publisher: string; contact: string[]; security: string[]; privacy: string[]; operator: string; networkContact: string[]; notes: string[] }
const file = JSON.parse(readFileSync(join(here, 'site.config.json'), 'utf8')) as Partial<Config>;
const env = process.env, text = (v: unknown) => (typeof v === 'string' ? v.trim() : ''), list = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : text(v).split(/[\s,]+/).filter(Boolean));
const address = (v: unknown) => (/^https:\/\/[^\s]+$/.test(text(v)) ? text(v).replace(/\/+$/, '') : '');
/** A setting from the environment wins over the same setting in site.config.json, so one build can be made for several places. */
const pick = (key: keyof Config, fallback: unknown) => (env[`SITE_${key.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`] ?? fallback);
const config: Config = {
  repository: text(pick('repository', file.repository)), server: address(pick('server', file.server)), url: address(pick('url', file.url)),
  play: (() => { const p = text(pick('play', file.play)) || '/play/'; return p.endsWith('/') ? p : `${p}/`; })(),
  stores: { googlePlay: address(env.SITE_GOOGLE_PLAY ?? file.stores?.googlePlay), appStore: address(env.SITE_APP_STORE ?? file.stores?.appStore) },
  owners: (Array.isArray(file.owners) ? file.owners : []).map((o) => ({ name: text(o?.name), role: text(o?.role), group: text(o?.group), email: text(o?.email), phone: text(o?.phone), github: text(o?.github) })).filter((o) => o.name),
  country: text(pick('country', file.country)), publisher: text(pick('publisher', file.publisher)),
  contact: list(pick('contact', file.contact)), security: list(pick('security', file.security)), privacy: list(pick('privacy', file.privacy)),
  operator: text(pick('operator', file.operator)), networkContact: list(pick('networkContact', file.networkContact)), notes: list(pick('notes', file.notes)).map((x) => x.toLowerCase()),
};
const gameServer = address(env.SITE_GAME_SERVER);
// An address that has been given but is not a real one stops the build, instead of being quietly left out.
for (const [name, given, good] of [['SITE_URL', text(pick('url', file.url)), config.url], ['SITE_SERVER', text(pick('server', file.server)), config.server], ['SITE_GAME_SERVER', text(env.SITE_GAME_SERVER), gameServer]] as const) {
  if (given && !good) { console.error(`${name} is "${given}", which is not an address. Write it in full, for example https://example.com, or leave it empty.`); process.exit(1); }
}
if (config.repository && !/^[\w.-]+\/[\w.-]+$/.test(config.repository)) { console.error(`The repository is "${config.repository}". Write it as owner/name, for example hanieyo1407/yek-arena, or leave it empty.`); process.exit(1); }
const version = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;
const changelog = existsSync(join(root, 'CHANGELOG.md')) ? readFileSync(join(root, 'CHANGELOG.md'), 'utf8') : '';
const FIGURES = figures();
/** True when the server of YEK! Arena serves this website together with the game and the online service, which is the usual case. */
const served = env.SITE_SERVED ? env.SITE_SERVED !== '0' : !config.server && !gameServer;
const origin = config.url, host = origin ? new URL(origin).host : '';

// ---- 2. the same settings, for the pages that are made here and for the pages in the browser -------------------------
const settings = JSON.stringify(config);
const metas: Record<string, string> = gameServer ? { 'yek-game-server': gameServer } : {};
const globals: Record<string, string> = {
  __VERSION__: JSON.stringify(version), __CHANGELOG__: JSON.stringify(changelog), __FIGURES__: JSON.stringify(FIGURES),
  __HOST__: JSON.stringify(host), __ORIGIN__: JSON.stringify(origin), __SERVED__: JSON.stringify(served), __BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
};
const g = globalThis as unknown as Record<string, unknown>;
for (const [k, v] of Object.entries(globals)) g[k] = JSON.parse(v);
g.document = {
  documentElement: { lang: 'en' },
  getElementById: (id: string) => (id === 'yek-config' ? { textContent: settings } : null),
  querySelector: (sel: string) => { const m = /^meta\[name="(.+)"\]$/.exec(sel); return m && metas[m[1]!] !== undefined ? { getAttribute: () => metas[m[1]!] } : null; },
};

// ---- 3. the script and the style ----------------------------------------------------------------------------------
const client = join(root, 'apps/client/dist');
if (!existsSync(join(client, 'index.html'))) { console.error('The game has not been built yet. Run:  npm run build -w @yek/client'); process.exit(1); }
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, 'assets'), { recursive: true });
const js = await build({
  entryPoints: { site: join(here, 'src/main.tsx') }, bundle: true, minify: !DEBUG, format: 'esm', target: ['es2020', 'chrome100', 'safari15.4', 'firefox100'],
  splitting: true, jsx: 'automatic', chunkNames: DEBUG ? '[name]' : 'shared-[hash]', define: { ...globals, 'process.env.NODE_ENV': process.env.SITE_DEV ? '"development"' : '"production"' }, outdir: join(out, 'assets'), entryNames: DEBUG ? '[name]' : '[name]-[hash]', assetNames: '[name]-[hash]',
  loader: { '.woff2': 'file', '.png': 'file', '.webp': 'file' }, external: ['/assets/*'], metafile: true, logLevel: 'warning', legalComments: 'none',
});
const outputs = Object.entries(js.metafile.outputs).map(([f, o]) => ({ file: relative(out, resolve(f)).replace(/\\/g, '/'), entry: (o as { entryPoint?: string }).entryPoint ?? '' }));
// The one script every page loads is the entry, not one of the page files that are fetched when they are needed.
const script = `/${outputs.find((o) => o.entry.endsWith('main.tsx') && o.file.endsWith('.js'))!.file}`, style = `/${outputs.find((o) => o.file.endsWith('.css'))!.file}`;
const weight = (f: string) => statSync(join(out, f.replace(/^\//, ''))).size;

// ---- 4. the pages, as plain HTML ------------------------------------------------------------------------------------
const { Site, here: at } = await import('./src/lib/site.tsx');
const { PAGES, metaFor } = await import('./src/lib/paths.ts');
const { CONFIG, PUBLISHER } = await import('./src/lib/config.ts');
const { PAGE_VIEW } = await import('./src/lib/registry.ts');
const { providePage } = await import('./src/lib/pages.ts');
type Key = (typeof PAGES)[number]['key'];
// Every page is put in place here, because the HTML of each of them is written below.
for (const p of PAGES) providePage(p.key, PAGE_VIEW[p.key]);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ld = (key: Key, title: string, description: string) => {
  if (key !== 'home' && key !== 'about') return '';
  const owners = config.owners.map((o) => ({ '@type': 'Person', name: o.name, ...(o.group ? { affiliation: { '@type': 'Organization', name: o.group } } : {}), ...(o.github ? { sameAs: [`https://github.com/${o.github}`] } : {}) }));
  return JSON.stringify({
    '@context': 'https://schema.org', '@type': 'VideoGame', name: 'YEK! Arena', description: metaFor('home', PUBLISHER).description,
    genre: 'Card game', applicationCategory: 'GameApplication', gamePlatform: FIGURES.platforms, operatingSystem: FIGURES.platforms.join(', '),
    inLanguage: ['en', 'fr', 'pt'], isAccessibleForFree: true, playMode: ['SinglePlayer', 'MultiPlayer'],
    ...(owners.length ? { author: owners, creator: owners } : {}), ...(origin ? { url: `${origin}/` } : {}), ...(origin ? { image: `${origin}/og.png` } : {}),
    softwareVersion: version,
  }).replace(/</g, '\\u003c');
};
function shell(key: Key, body: string, path: string) {
  const { title, description } = metaFor(key, PUBLISHER), canonical = origin ? `${origin}${path === '/' ? '/' : `${path}/`}` : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#141416">
<meta name="color-scheme" content="dark">
<meta name="referrer" content="strict-origin-when-cross-origin">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:site_name" content="YEK! Arena">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:locale" content="en">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">\n<meta property="og:image" content="${esc(`${origin}/og.png`)}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="YEK! Arena. The Next Move Is Yours.">\n` : ''}<meta name="twitter:card" content="${canonical ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
${canonical ? `<meta name="twitter:image" content="${esc(`${origin}/og.png`)}">\n` : ''}<link rel="icon" href="/assets/icons/icon-32.png" sizes="32x32" type="image/png">
<link rel="icon" href="/assets/icons/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/assets/icons/icon-180.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/assets/font/archivo-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${style}">
<script type="application/json" id="yek-config">${settings.replace(/</g, '\\u003c')}</script>
${Object.entries(metas).map(([k, v]) => `<meta name="${esc(k)}" content="${esc(v)}">`).join('\n')}
${ld(key, title, description) ? `<script type="application/ld+json">${ld(key, title, description)}</script>\n` : ''}</head>
<body>
<div id="app">${body}</div>
<noscript><p style="margin:0;padding:1rem 1.25rem;background:#c6ff00;color:#141416;font-family:system-ui,sans-serif;font-weight:700">JavaScript is switched off in this browser. The pages can be read, but the game of YEK! Arena needs JavaScript to run. Switch it on to play.</p></noscript>
<script type="module" src="${script}"></script>
</body>
</html>
`;
}
const written: string[] = [];
for (const page of PAGES) {
  at.set({ page: page.key });
  const body = renderToString(createElement(Site));
  const to = join(out, page.file); mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, shell(page.key, body, page.path)); written.push(`${page.path === '/' ? '/' : `${page.path}/`} → ${page.file} (${Math.round(body.length / 1024)} kB of HTML)`);
}

// ---- 5. what else a website needs -------------------------------------------------------------------------------------
cpSync(pub, out, { recursive: true });
// The game, as it was built, under /play/. Two lines are added to its page so that it knows it is part of this website.
mkdirSync(join(out, 'play'), { recursive: true });
cpSync(client, join(out, 'play'), { recursive: true });
const gamePage = join(out, 'play/index.html');
if (existsSync(gamePage)) {
  let html = readFileSync(gamePage, 'utf8');
  const add = [`<meta name="yek-server" content="${esc(origin || '/')}">`, `<meta name="yek-online" content="${esc(served ? 'self' : config.server || gameServer)}">`, '<meta name="yek-embedded" content="0">'];
  // The game fills the frame it is in when it is asked to; the website asks for that in the address of its frame.
  html = html.replace('</head>', `${add.join('\n')}\n</head>`);
  writeFileSync(gamePage, html);
}
// A manifest for the website itself, so that it can be added to a home screen with the right name and icon.
writeFileSync(join(out, 'site.webmanifest'), `${JSON.stringify({
  name: 'YEK! Arena', short_name: 'YEK! Arena', description: metaFor('home', PUBLISHER).description, start_url: '/', scope: '/', display: 'standalone',
  background_color: '#141416', theme_color: '#141416', lang: 'en',
  icons: [{ src: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/assets/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
}, null, 2)}\n`);
// What a search engine may read. The game itself is a program, not a page to be found by its words.
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /play/\n${origin ? `\nSitemap: ${origin}/sitemap.xml` : ''}\n`);
if (origin) {
  const day = new Date().toISOString().slice(0, 10);
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${origin}${p.path === '/' ? '/' : `${p.path}/`}</loc><lastmod>${day}</lastmod><changefreq>weekly</changefreq><priority>${p.key === 'home' ? '1.0' : '0.7'}</priority></url>`).join('\n')}\n</urlset>\n`);
}
// The same rules for the usual static hosts. The server of YEK! Arena sets these headers itself (see apps/server/src/server.ts).
const connect = ["'self'", 'https://api.github.com', ...(config.server ? [config.server] : []), ...(gameServer ? [gameServer] : []), ...(config.url && !served ? [] : [])].join(' ');
const policy = `default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src ${connect}; object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'self'; frame-ancestors 'self'`;
const headers = `/*
  Content-Security-Policy: ${policy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=(), interest-cohort=()
  X-Frame-Options: SAMEORIGIN
/assets/*
  Cache-Control: public, max-age=86400
/assets/font/*
  Cache-Control: public, max-age=31536000, immutable
`;
writeFileSync(join(out, '_headers'), headers);
// The pages are written with a closing slash, so the address without one is sent to it.
writeFileSync(join(out, '_redirects'), `${PAGES.filter((p) => p.path !== '/').map((p) => `${p.path} ${p.path}/ 301`).join('\n')}\n/play /play/ 301\n`);
writeFileSync(join(out, '.nojekyll'), '');

// ---- 6. what was built -------------------------------------------------------------------------------------------------
const size = (dir: string): number => { let n = 0; for (const f of ['index.html']) if (existsSync(join(dir, f))) n += statSync(join(dir, f)).size; return n; };
console.log(`YEK! Arena website, version ${version}${origin ? `, for ${origin}` : ''}`);
for (const w of written) console.log('  ', w);
console.log(`   script ${script} ${Math.round(weight(script) / 1024)} kB, style ${style} ${Math.round(weight(style) / 1024)} kB`);
console.log(`   game copied to /play/ (${Math.round(size(join(out, 'play')) / 1024)} kB page)`);
console.log(`   online service: ${served ? 'this website is served by the game server' : config.server || gameServer ? config.server || gameServer : 'none set: the website says so'}`);
console.log(`   repository: ${CONFIG.repository || 'not set: no release is asked for, and no file is linked'}`);
if (!origin) console.log('   SITE_URL is not set: no sitemap, no canonical link and no share picture address');
if (watch) console.log('   (built for looking at: the script is not minified)');
