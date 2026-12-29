import './globals.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const site = resolve(import.meta.dirname, '..'), root = resolve(site, '../..');
const PAGES: [string, string][] = [['/', 'index.html'], ['/browser/', 'browser/index.html'], ['/features/', 'features/index.html'], ['/downloads/', 'downloads/index.html'], ['/releases/', 'releases/index.html'], ['/about/', 'about/index.html'], ['/privacy/', 'privacy/index.html'], ['/terms/', 'terms/index.html']];
let out = '', said = '';
/** Builds the website into a folder of its own, with the settings a caller gives. */
function build(name: string, env: Record<string, string> = {}) {
  const dir = join(root, '.data', 'site-test', name);
  mkdirSync(dir, { recursive: true });
  said = execFileSync('npx', ['tsx', 'build.ts'], { cwd: site, env: { ...process.env, ...env, SITE_DIST: dir }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return dir;
}
const html = (dir: string, file: string) => readFileSync(join(dir, file), 'utf8');
/** Every address inside this website that a page points at. */
const links = (s: string) => [...s.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
const images = (s: string) => [...s.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]!);
/** The file of the built website an address stands for, or null when it is not one of ours. */
function fileFor(dir: string, href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  const path = href.split('#')[0]!.split('?')[0]!;
  if (path === '/' ) return join(dir, 'index.html');
  if (path.endsWith('/')) return join(dir, path.slice(1), 'index.html');
  return join(dir, path.slice(1));
}

describe('the built website', () => {
  beforeAll(() => { rmSync(join(root, '.data', 'site-test'), { recursive: true, force: true }); out = build('plain'); }, 120_000);

  it('writes every page, the game, and the files a browser asks for on its own', () => {
    for (const [, file] of PAGES) expect(existsSync(join(out, file)), file).toBe(true);
    for (const f of ['play/index.html', 'robots.txt', 'site.webmanifest', 'og.png', 'assets/brand/logo.png', 'assets/icons/icon-192.png']) expect(existsSync(join(out, f)), f).toBe(true);
    expect(/website, version \d+\.\d+\.\d+/.test(said), said).toBe(true);
  });
  it('gives every page one title, one first-level heading and a description of its own', () => {
    const titles = new Set<string>();
    for (const [path, file] of PAGES) {
      const s = html(out, file), title = /<title>([^<]+)<\/title>/.exec(s)?.[1] ?? '';
      expect(title.length, path).toBeGreaterThan(10); expect(titles.has(title), title).toBe(false); titles.add(title);
      expect((s.match(/<h1[\s>]/g) ?? []).length, path).toBe(1);
      const description = /<meta name="description" content="([^"]+)"/.exec(s)?.[1] ?? '';
      expect(description.length, path).toBeGreaterThan(50); expect(description.length, path).toBeLessThan(200);
      expect(s, path).toContain('The Next Move Is Yours.');
      expect(s, path).toContain('<html lang="en"');
    }
  });
  it('points PLAY NOW at the real game, on every page', () => {
    for (const [path, file] of PAGES) { const s = html(out, file); expect(links(s).some((h) => h.startsWith('/play/')), path).toBe(true); expect(/Play now/i.test(s), path).toBe(true); }
    // The big lime button in the header and the one in the hero go to the game itself, not to a picture of it.
    for (const mark of ['play-now', 'hero-play']) expect(html(out, 'index.html'), mark).toMatch(new RegExp(`<a href="/play/[^"]*" class="btn btn-go[^"]*"[^>]*data-testid="${mark}"|<a href="/play/[^"]*" class="btn btn-go[^"]* ${mark}"`));
    // The game itself is the built client of the project, with the address of the online service written into it.
    const game = html(out, 'play/index.html');
    expect(game).toContain('name="yek-server"'); expect(game).toContain('name="yek-online"'); expect(game).toContain('<div id="root">');
  });
  it('has no broken link and no missing picture', () => {
    const missing: string[] = [];
    for (const [, file] of PAGES) {
      const s = html(out, file);
      for (const href of [...links(s), ...images(s)]) {
        const f = fileFor(out, href); if (f === null) continue;
        if (!existsSync(f) && !href.startsWith('/play/')) missing.push(`${file} → ${href}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it('links nowhere that is empty, invented or somewhere else', () => {
    for (const [path, file] of PAGES) {
      const s = html(out, file);
      expect(links(s).filter((h) => h === '#' || h === ''), path).toEqual([]);
      expect(s, path).not.toMatch(/<script[^>]+src="https?:\/\//);
      expect(s, path).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:\/\//);
      // Nothing is loaded from a font service, a CDN or an analytics company. (The word "analytics" is allowed in the text of the privacy page.)
      expect(s, path).not.toMatch(/(src|href)="[^"]*(googleapis|gstatic|googletagmanager|google-analytics|cdn\.|unpkg|jsdelivr|fonts\.)/i);
    }
  });
  it('offers no file that has not been published, and says so', () => {
    for (const [path, file] of PAGES) {
      const s = html(out, file);
      expect(links(s).filter((h) => /\.(exe|msi|dmg|apk|aab|deb|rpm|AppImage)(\?|$)/.test(h)), path).toEqual([]);
    }
    const d = html(out, 'downloads/index.html');
    // With no published release the static page says so and offers no file link. The wording is the
    // repository-configured branch (site.config.json): only a browser ever asks api.github.com for the
    // releases, never this build or test.
    expect(d).toMatch(/No files are published yet/);
    expect(d).toContain('There is no published release yet.');
    expect(d).not.toContain('has not been told which repository that is');
    expect(d).toContain('https://github.com/hanieyo1407/yek-arena/releases');
    expect(d).toContain('https://github.com/hanieyo1407/yek-arena/blob/HEAD/docs/INSTALL.md');
    expect(d).toContain('Not available yet');
    for (const word of ['Windows', 'macOS', 'Linux', 'Android', 'iPhone and iPad', 'App Store']) expect(d).toContain(word);
    // Every platform and processor the release tools are set up for is named.
    for (const word of ['ARM64', 'x86_64', 'Apple silicon', 'AppImage', 'DEB', 'RPM']) expect(d).toContain(word);
    // Every platform icon is rendered as a local inline SVG marked aria-hidden.
    for (const icon of ['windows', 'macos', 'linux', 'android', 'ios', 'browser']) expect(d, icon).toContain(`ic-os-${icon}`);
    expect(d).toContain('aria-hidden="true"');
  });
  it('names the configured repository and the owners', () => {
    for (const file of ['about/index.html', 'privacy/index.html', 'terms/index.html']) {
      const s = html(out, file);
      expect(s, file).toContain('Yohane H. Maluwa'); expect(s, file).toContain('Wendy C. Panchi');
      expect(s, file).toContain('ymaluwa@gmail.com'); expect(s, file).toContain('panchiwendy088@gmail.com');
      expect(s, file).toContain('+265 994 912 406'); expect(s, file).toContain('+265 899 646 817'); expect(s, file).toContain('Malawi');
    }
    expect(html(out, 'about/index.html')).toContain('https://github.com/hanieyo1407/yek-arena');
    expect(html(out, 'terms/index.html')).toContain('https://github.com/hanieyo1407/yek-arena');
    expect(html(out, 'privacy/index.html')).toContain('draft');
    expect(html(out, 'terms/index.html')).toContain('draft');
  });
  it('is built so that a browser can take over the page it was given', () => {
    for (const [path, file] of PAGES) {
      const s = html(out, file);
      expect(s, path).toMatch(/<div id="app">[\s\S]*<h1/);
      expect(s, path).toContain('id="yek-config"');
      expect((s.match(/<script type="module"/g) ?? []).length, path).toBe(1);
    }
    const config = /<script type="application\/json" id="yek-config">([\s\S]*?)<\/script>/.exec(html(out, 'index.html'))![1]!;
    expect(() => JSON.parse(config)).not.toThrow();
    const parsed = JSON.parse(config) as { play: string; repository: string; url: string; server: string };
    expect(parsed.play).toBe('/play/');
    // The plain build carries the configured values themselves, not an override.
    expect(parsed.repository).toBe('hanieyo1407/yek-arena');
    expect(parsed.url).toBe('https://yek-arena.onrender.com');
    expect(parsed.server).toBe('');
  });
  it('keeps search engines out of the game, and tells them where the pages are', () => {
    const robots = readFileSync(join(out, 'robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /play/'); expect(robots).toContain('User-agent: *');
    // The configured public address (site.config.json url) is written into the sitemap pointer and the sitemap itself.
    expect(robots).toContain('Sitemap: https://yek-arena.onrender.com/sitemap.xml');
    expect(existsSync(join(out, 'sitemap.xml'))).toBe(true);
    const map = readFileSync(join(out, 'sitemap.xml'), 'utf8');
    for (const [path] of PAGES) expect(map, path).toContain(`<loc>https://yek-arena.onrender.com${path}</loc>`);
    const manifest = JSON.parse(readFileSync(join(out, 'site.webmanifest'), 'utf8')) as { icons: { src: string }[] };
    for (const i of manifest.icons) expect(existsSync(join(out, i.src.replace(/^\//, ''))), i.src).toBe(true);
  });
});

describe('the same website, told where it will live', () => {
  let dir = '';
  beforeAll(() => { dir = build('named', { SITE_URL: 'https://yekarena.example', SITE_REPOSITORY: 'hanieyo1407/yek-arena', SITE_SERVER: '' }); }, 120_000);
  it('writes its address into every page, and lists the pages for search engines', () => {
    const s = html(dir, 'index.html');
    expect(s).toContain('<link rel="canonical" href="https://yekarena.example/"');
    expect(s).toContain('content="https://yekarena.example/og.png"');
    expect(s).toContain('property="og:title"'); expect(s).toContain('name="twitter:card"');
    const map = readFileSync(join(dir, 'sitemap.xml'), 'utf8');
    for (const [path] of PAGES) expect(map, path).toContain(`<loc>https://yekarena.example${path}</loc>`);
    expect(readFileSync(join(dir, 'robots.txt'), 'utf8')).toContain('Sitemap: https://yekarena.example/sitemap.xml');
  });
  it('points at the repository once it has been given', () => {
    for (const file of ['about/index.html', 'downloads/index.html', 'releases/index.html']) expect(html(dir, file), file).toContain('https://github.com/hanieyo1407/yek-arena');
  });
});

describe('the build', () => {
  it('refuses an address that is not a real one', () => {
    expect(() => build('bad', { SITE_URL: 'yekarena.example' })).toThrow();
  }, 60_000);
  it('uses the configured address, and never the example address of the override build', () => {
    const dir = join(root, '.data', 'site-test', 'plain');
    expect(existsSync(join(dir, 'index.html'))).toBe(true);
    writeFileSync(join(dir, 'keep.txt'), 'x');
    expect(readFileSync(join(dir, 'keep.txt'), 'utf8')).toBe('x');
    expect(html(dir, 'index.html')).toContain('<link rel="canonical" href="https://yek-arena.onrender.com/"');
    expect(html(dir, 'index.html')).not.toMatch(/https:\/\/yekarena\.example/);
  });
});
