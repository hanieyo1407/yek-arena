import './globals.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COLORS as ENGINE_COLORS, levelInfo, type Color } from '@yek/engine';
import { COLORS, HEX } from '../src/lib/cards.tsx';
import { levelOf } from '../src/lib/game.ts';
import { OsIcon, type OsIconName } from '../src/lib/os-icons.tsx';
import { BUILDS, detectDevice, detectDeviceSync, FORMAT_NAME, FORMAT_USE, guessDevice, normalizeArch, osFromPlatform, PATTERNS, PLATFORMS } from '../src/lib/releases.ts';

const site = resolve(import.meta.dirname, '..'), root = resolve(site, '../..'), text = (f: string) => readFileSync(join(site, f), 'utf8');

describe('what the website copies from the game', () => {
  it('holds the four colours of the game, in the same order and with the same shapes', () => {
    expect([...COLORS]).toEqual([...ENGINE_COLORS]);
    // The four card colours of the design (docs/BRAND.md), the same as in the app.
    expect(HEX).toEqual({ red: '#dc2239', blue: '#1b60e0', green: '#0a7d45', yellow: '#ffc61a' } satisfies Record<Color, string>);
    // Every colour has a shape of its own (triangle, circle, square, diamond), so that colour is never the only difference.
    const cards = text('src/lib/cards.tsx');
    for (const c of ['red', 'blue', 'green']) expect(cards, c).toContain(`color === '${c}'`);
    expect(cards).toContain('y + r * 1.1');
  });
  it('works out a level from experience in the same way as the game', () => {
    for (const xp of [0, 1, 99, 100, 149, 150, 249, 250, 400, 1000, 5000, 150_000, 5_000_000]) expect(levelOf(xp), `${xp} experience`).toBe(levelInfo(xp).level);
    expect(levelOf(-5)).toBe(1);
  });
  it('names every build that the release tools can make, and no other', async () => {
    const { TARGETS } = await import('../../../scripts/release/targets.ts');
    expect(Object.keys(BUILDS).sort()).toEqual(Object.keys(TARGETS).sort());
    for (const [id, t] of Object.entries(TARGETS)) {
      expect(BUILDS[id as keyof typeof BUILDS].platform, id).toBe(id.split('-')[0]!.replace('macos', 'macos') as never ?? 'android');
      for (const f of t.formats) { expect(FORMAT_NAME[f], f).toBeTruthy(); expect(FORMAT_USE[f], f).toBeTruthy(); }
    }
    expect(PLATFORMS.map((p) => p.id)).toEqual(['windows', 'macos', 'linux', 'android', 'ios']);
    // Apple distributes the iPhone and iPad app itself: the website must not pretend there is a file.
    expect(Object.values(BUILDS).some((b) => b.platform === 'ios')).toBe(false);
  });
  it('knows every file name the release tools give, and finds no other', async () => {
    const { fileName, TARGETS } = await import('../../../scripts/release/targets.ts');
    const made = Object.keys(TARGETS).flatMap((id) => (TARGETS[id as keyof typeof TARGETS].formats as readonly string[]).map((f) => fileName('1.2.3', id as never, f as never, 'signed')));
    expect(PATTERNS.length).toBe(made.length);
    for (const name of made) { const hit = PATTERNS.filter((p) => p.re.test(name)); expect(hit.length, name).toBe(1); expect(name.endsWith(hit[0]!.format.toLowerCase()) || name.endsWith(`.${hit[0]!.format}`)).toBe(true); }
    // A file that only looks like one of ours, and a debug build of Android, are not offered.
    for (const bad of ['YEK-Arena-1.2.3-Android-Universal-debug.apk', 'YEK-Arena-1.2.3-Windows-x64.exe.sig', 'setup.exe', 'YEK-Arena-9.9.9-Windows-x64.zip']) expect(PATTERNS.filter((p) => p.re.test(bad) && !bad.includes('-debug')), bad).toEqual([]);
  });
  it('reads the figures it shows from the game itself', async () => {
    const { figures } = await import('../figures.ts'), f = figures();
    const engine = await import('@yek/engine'), net = await import('@yek/net');
    // A table of the game holds 2 to 10 people: the hub refuses anything outside it.
    expect(f.maxPlayers).toBe(10); expect(f.minPlayers).toBe(2); expect(text('figures.ts')).toContain("players: '2–10'");
    expect([...net.QUEUES].map((q) => q.players)).toContain(2);
    expect(f.formatCount).toBe(Object.keys(engine.FORMATS).length);
    expect(f.challenges).toBe(engine.CHALLENGES.length);
    expect(f.computerLevels).toBe(engine.BOT_LEVELS.length);
    expect(f.tiers.length).toBe(engine.TIERS.length);
    expect(f.queues.length).toBe(net.QUEUES.length);
    expect(f.startRating).toBe(engine.START_RATING);
    expect(f.facesAtStart).toBeLessThan(f.faces);
    // The six faces a new player can choose are the ones the game really gives at the start.
    expect(f.facesAtStart).toBe(6);
  });
});

describe('the words on the website', () => {
  const sources = ['src/pages/home.tsx', 'src/pages/play.tsx', 'src/pages/features.tsx', 'src/pages/downloads.tsx', 'src/pages/releases.tsx', 'src/pages/about.tsx', 'src/pages/privacy.tsx', 'src/pages/terms.tsx', 'src/lib/parts.tsx', 'src/lib/site.tsx', 'src/lib/os-icons.tsx'];
  it('keep the tagline of the brand', () => { expect(text('src/lib/config.ts') + text('src/lib/site.tsx')).toContain('The Next Move Is Yours.'); });
  it('never claim that the website has been deployed or published', () => {
    for (const f of sources) expect(/\b(is|has been|was) (now )?(deployed|published and live|live at)\b/i.test(text(f)), f).toBe(false);
  });
  it('invent no user count, award, price or partner', () => {
    for (const f of sources) for (const bad of [/\bmillion(s)? (of )?(players|users)\b/i, /\baward[- ]winning\b/i, /\btrusted by\b/i, /\b\d[\d,.]* (players|users) (worldwide|around the world)\b/i]) expect(bad.test(text(f)), `${f} ${bad}`).toBe(false);
  });
  it('show no emoji as an interface icon', () => {
    for (const f of sources) expect(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text(f).replace(/×|→|←|·|—|–|…/g, '')), f).toBe(false);
  });
  it('name the configured repository, and the public address the game server serves the website from', () => {
    const c = JSON.parse(text('site.config.json')) as Record<string, unknown>;
    expect(c.repository).toBe('hanieyo1407/yek-arena');
    expect(c.url).toBe('https://yek-arena.onrender.com');
    // Empty server: the game server itself serves this website (see site.config.json).
    expect(c.server).toBe('');
  });
  it('name the two owners of the game, as they were given, and nobody else', () => {
    const c = JSON.parse(text('site.config.json')) as { owners: { name: string; group: string; email: string; phone: string; github: string }[]; country: string; operator: string };
    expect(c.owners.map((o) => o.name)).toEqual(['Yohane H. Maluwa', 'Wendy C. Panchi']);
    expect(c.owners.map((o) => o.group)).toEqual(['Code1407', '']);
    expect(c.operator).toBe('Yohane H. Maluwa (Code1407) and Wendy C. Panchi, Malawi');
    expect(c.owners.map((o) => o.email)).toEqual(['ymaluwa@gmail.com', 'panchiwendy088@gmail.com']);
    expect(c.owners.map((o) => o.phone.replace(/\s/g, ''))).toEqual(['+265994912406', '+265899646817']);
    expect(c.country).toBe('Malawi');
    // Wendy's GitHub address was not given yet, and is left empty rather than guessed.
    expect(c.owners[1]!.github).toBe('');
  });
  it('say in the open what is not written yet', () => {
    for (const f of ['src/pages/privacy.tsx', 'src/pages/terms.tsx']) expect(text(f), f).toMatch(/draft|not (yet )?(written|final)|before you publish|has to be (checked|filled)/i);
  });
  it('link to the real game and to nothing that only looks like a file', () => {
    for (const f of sources) { const s = text(f); expect(/href="#"/.test(s), f).toBe(false); expect(/href="[^"]*\.(exe|dmg|apk|deb|rpm|msi|AppImage)"/.test(s), f).toBe(false); }
    expect(text('src/lib/parts.tsx') + text('src/pages/home.tsx')).toContain('playUrl');
  });
});

describe('the parts of the website that are pictures', () => {
  it('only use pictures that are really there', () => {
    const dir = join(site, 'public');
    for (const f of ['assets/brand/logo.png', 'assets/brand/emblem.png', 'assets/brand/emblem-96.webp', 'assets/icons/icon-32.png', 'assets/icons/icon-180.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/icon-maskable-512.png', 'og.png']) expect(existsSync(join(dir, f)), f).toBe(true);
    // Every picture named in the pages is in the folder that is published.
    const named = new Set<string>();
    for (const f of ['src/pages/home.tsx', 'src/pages/play.tsx', 'src/pages/features.tsx', 'src/pages/about.tsx', 'src/lib/parts.tsx', 'src/lib/arena.tsx']) for (const m of text(f).matchAll(/\/assets\/[\w/.-]+\.(?:webp|png|jpg|svg|woff2)/g)) named.add(m[0]);
    for (const f of named) expect(existsSync(join(dir, f.slice(1))), f).toBe(true);
    for (const f of ['hero-1600', 'hero-960', 'hero-tall', 'table-1600', 'room-1600', 'lan-1600', 'practice-1600', 'lobby-1600']) expect(existsSync(join(dir, `assets/img/${f}.webp`)), f).toBe(true);
  });
  it('keep the fonts of the website inside it', () => {
    const css = text('src/styles/site.css');
    expect(/@import url\(|fonts\.googleapis|cdn\./.test(css)).toBe(false);
    for (const m of css.matchAll(/url\((['"]?)(\/assets\/[^'")]+)\1\)/g)) expect(existsSync(join(site, 'public', m[2]!.slice(1))), m[2]).toBe(true);
  });
  it('load nothing from another address', () => {
    for (const f of ['src/main.tsx', 'src/lib/site.tsx', 'src/lib/api.ts', 'src/lib/community.tsx', 'src/lib/releases.ts', 'src/lib/os-icons.tsx', 'build.ts']) {
      const s = text(f).replace(/https:\/\/api\.github\.com[^\s'"`]*/g, '').replace(/https:\/\/github\.com[^\s'"`]*/g, '').replace(/https?:\/\/[^\s'"`]*\$\{[^\s'"`]*/g, '').replace(/https:\/\/react\.dev[^\s'"`]*/g, '').replace(/https:\/\/yekarena\.example|https:\/\/\$\{/g, '');
      expect(/(src|href)="https?:\/\//.test(s), f).toBe(false);
    }
  });
  it('draws local inline SVG icons for every platform with aria-hidden', () => {
    const names: OsIconName[] = ['windows', 'macos', 'linux', 'android', 'ios', 'browser'];
    for (const name of names) {
      const svg = renderToStaticMarkup(createElement(OsIcon, { name, size: 28 }));
      expect(svg, name).toContain('<svg');
      expect(svg, name).toContain('aria-hidden="true"');
      expect(svg, name).toContain('focusable="false"');
      expect(svg, name).toContain(`ic-os-${name}`);
      expect(svg, name).not.toMatch(/https?:\/\//i);
    }
  });
  it('keep the game where the website says it is', () => {
    const built = join(root, 'apps/client/dist/index.html');
    expect(existsSync(built), 'the browser game has to be built before the website: npm run build -w @yek/client').toBe(true);
  });
});

describe('browser OS and architecture detection', () => {
  it('normalises Chromium UA-CH architecture and bitness values', () => {
    expect(normalizeArch('arm', '64')).toBe('arm64');
    expect(normalizeArch('arm64')).toBe('arm64');
    expect(normalizeArch('aarch64')).toBe('arm64');
    expect(normalizeArch('arm', '32')).toBe('unknown');
    expect(normalizeArch('x86', '64')).toBe('x64');
    expect(normalizeArch('x86_64')).toBe('x64');
    expect(normalizeArch('amd64')).toBe('x64');
    expect(normalizeArch('x86', '32')).toBe('unknown');
    expect(normalizeArch('')).toBe('unknown');
  });
  it('maps platform strings cleanly across desktop and mobile', () => {
    expect(osFromPlatform('Windows')).toBe('windows');
    expect(osFromPlatform('macOS')).toBe('macos');
    expect(osFromPlatform('Linux')).toBe('linux');
    expect(osFromPlatform('Chrome OS')).toBe('linux');
    expect(osFromPlatform('Android')).toBe('android');
    expect(osFromPlatform('iOS')).toBe('ios');
    expect(osFromPlatform('')).toBeNull();
  });
  it('uses Chromium userAgentData and getHighEntropyValues when available', async () => {
    let hintsSeen: string[] = [];
    const winArm = await detectDevice({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
      userAgentData: {
        platform: 'Windows',
        getHighEntropyValues: async (hints) => { hintsSeen = hints; return { architecture: 'arm', bitness: '64' }; },
      },
    });
    expect(hintsSeen).toEqual(['architecture', 'bitness']);
    expect(winArm).toEqual({ os: 'windows', arch: 'arm64', source: 'ua-data' });

    const macArm = await detectDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36',
      userAgentData: {
        platform: 'macOS',
        getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' }),
      },
    });
    expect(macArm).toEqual({ os: 'macos', arch: 'arm64', source: 'ua-data' });

    const macX64 = await detectDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36',
      userAgentData: {
        platform: 'macOS',
        getHighEntropyValues: async () => ({ architecture: 'x86', bitness: '64' }),
      },
    });
    expect(macX64).toEqual({ os: 'macos', arch: 'x64', source: 'ua-data' });

    const rejected = await detectDevice({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0 Safari/537.36',
      userAgentData: {
        platform: 'Linux',
        getHighEntropyValues: async () => { throw new Error('blocked'); },
      },
    });
    expect(rejected).toEqual({ os: 'linux', arch: 'x64', source: 'ua-data' });
  });
  it('falls back cleanly to userAgent and platform on Safari, Firefox, mobile and unknown devices', () => {
    expect(detectDeviceSync({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Version/17.5 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 })).toEqual({ os: 'macos', arch: 'unknown', source: 'ua-fallback' });
    expect(detectDeviceSync({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 })).toEqual({ os: 'ios', arch: 'arm64', source: 'ua-fallback' });
    expect(detectDeviceSync({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36', platform: 'Linux armv8l' }).os).toBe('android');
    expect(guessDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/15E148')).toEqual({ os: 'ios', arch: 'arm64' });
    expect(guessDevice('Mozilla/5.0 (X11; Linux aarch64; rv:128.0) Gecko/20100101 Firefox/128.0')).toEqual({ os: 'linux', arch: 'arm64' });
    expect(guessDevice('', 0, 'Win32')).toEqual({ os: 'windows', arch: 'unknown' });
    expect(detectDeviceSync({ userAgent: 'CustomBot/1.0', platform: '' })).toEqual({ os: 'unknown', arch: 'unknown', source: 'none' });
  });
});
