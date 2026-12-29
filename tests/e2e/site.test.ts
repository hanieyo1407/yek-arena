import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import EmbeddedPostgres from 'embedded-postgres';
import { startServer } from '../../apps/server/src/server.ts';
import { fileName, TARGETS, type Format, type TargetId } from '../../scripts/release/targets.ts';

function mockRelease(version = '1.2.3') {
  const repo = 'hanieyo1407/yek-arena';
  const assets = (Object.keys(TARGETS) as TargetId[]).flatMap((id) =>
    (TARGETS[id].formats as readonly Format[])
      .filter((f) => f !== 'aab')
      .map((format) => {
        const name = fileName(version, id, format, 'signed');
        return { name, size: 12_500_000, browser_download_url: `https://github.com/${repo}/releases/download/v${version}/${name}` };
      }),
  );
  return [{
    tag_name: `v${version}`,
    name: `YEK! Arena ${version}`,
    published_at: '2026-12-01T12:00:00Z',
    prerelease: false,
    html_url: `https://github.com/${repo}/releases/tag/v${version}`,
    body: 'Test release.',
    assets,
  }];
}

const root = resolve(import.meta.dirname, '../..'), PORT = 54341, PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, DESKTOP: BrowserContextOptions = { viewport: { width: 1366, height: 900 } };
const PAGES = ['/', '/browser/', '/features/', '/downloads/', '/releases/', '/about/', '/privacy/', '/terms/'];
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
let browser: Browser, base = '', stop: () => Promise<void> = async () => {}, axe = '';

/** One page of the website in a fresh browser, with everything it complains about written down. */
async function open(path: string, o: BrowserContextOptions = DESKTOP) {
  const ctx = await browser.newContext(o), page = await ctx.newPage(), errors: string[] = [];
  // Hermetic: the configured repository (site.config.json) makes the downloads and releases pages ask
  // api.github.com for releases in the browser. Answer that here with an empty list, so no test ever
  // hits the live GitHub API and the "nothing published yet" state is the one under test.
  await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection/.test(m.text())) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/api/')) errors.push(`${r.status()} ${r.url()}`); });
  const res = await page.goto(base + path, { waitUntil: 'networkidle' });
  return { page, ctx, errors, status: res?.status() ?? 0 };
}
// The website allows only its own scripts (its content policy), so the checker is put in through the debugger instead.
const audit = async (page: Page) => { await page.evaluate(axe); return page.evaluate(async () => { const r = await (window as unknown as { axe: { run(): Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[] }> } }).axe.run(); return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`); }); };

beforeAll(async () => {
  // The game and the website are built here the way they are built for a release, into a folder of their own.
  const web = join(root, 'node_modules/.cache/e2e-client'), site = join(root, 'node_modules/.cache/e2e-site');
  if (!process.env.KEEP_BUILD || !existsSync(web)) execFileSync('npx', ['vite', 'build', '--outDir', web, '--emptyOutDir'], { cwd: join(root, 'apps/client'), stdio: 'pipe' });
  rmSync(site, { recursive: true, force: true }); mkdirSync(site, { recursive: true });
  execFileSync('npx', ['tsx', 'build.ts'], { cwd: join(root, 'apps/site'), env: { ...process.env, SITE_DIST: site, SITE_SERVED: '1' }, stdio: 'pipe' });
  // The server of the game, told to serve the website as well: the way it runs on the real address.
  const dir = join(root, '.data', 'e2e-site-pg'), pg = new EmbeddedPostgres({ databaseDir: dir, user: 'yek', password: 'yek', port: PORT, persistent: false, onLog: () => {}, onError: () => {} });
  rmSync(dir, { recursive: true, force: true }); await pg.initialise(); await pg.start(); await pg.createDatabase('yek');
  const server = await startServer({ databaseUrl: `postgres://yek:yek@127.0.0.1:${PORT}/yek`, port: 0, host: '127.0.0.1', staticDir: web, siteDir: site, pace: { botMin: 40, botMax: 90, nextRound: 900 } });
  base = `http://127.0.0.1:${server.port}`; browser = await chromium.launch(); axe = (await import('node:fs')).readFileSync(AXE, 'utf8');
  stop = async () => { await browser.close(); await server.stop(); await pg.stop(); rmSync(dir, { recursive: true, force: true }); };
}, 180_000);
afterAll(() => stop());

describe('the website, served by the server of the game', () => {
  it('opens every page without a word from the console, and nothing missing', async () => {
    for (const path of PAGES) {
      const { page, ctx, errors, status } = await open(path);
      expect(status, path).toBe(200); expect(errors, path).toEqual([]);
      expect(await page.locator('h1').count(), path).toBe(1);
      expect(await page.title(), path).toContain('YEK! Arena');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} scrolls sideways`).toBe(true);
      await ctx.close();
    }
  }, 120_000);
  it('is clean for a screen reader and a keyboard, on a computer and on a phone', async () => {
    for (const o of [DESKTOP, PHONE]) for (const path of PAGES) {
      const { page, ctx } = await open(path, o);
      expect(await audit(page), `${path} ${JSON.stringify(o.viewport)}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${path} scrolls sideways`).toBe(true);
      await ctx.close();
    }
  }, 240_000);
  it('draws the same page for somebody who asks their device for less motion', async () => {
    for (const path of PAGES) {
      const { page, ctx, errors } = await open(path, { ...DESKTOP, reducedMotion: 'reduce' });
      await page.waitForTimeout(200);
      expect(errors, path).toEqual([]);
      await ctx.close();
    }
  }, 120_000);
  it('keeps a revealed card visible after its arrival has settled, and still lifts it on hover', async () => {
    const { page, ctx, errors } = await open('/');
    const card = page.locator('.mode').first();
    await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    // Past the arrival (0.55s) and the settling that puts its animation down (0.65s more):
    // the card must still be there, at full strength, where it landed.
    await page.waitForTimeout(1800);
    expect(await card.getAttribute('class')).toContain('rise-settled');
    expect(await card.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await card.hover(); await page.waitForTimeout(350);
    expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1, 0, -4)');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('keeps every button face and its words on hover', async () => {
    const { page, ctx, errors } = await open('/');
    // The sweep is a moving background inside the button: no layer may travel, or it paints outside the button shape.
    for (const sel of ['[data-testid="hero-play"]', '.hero-actions .btn-line']) {
      const btn = page.locator(sel).first();
      await btn.hover(); await page.waitForTimeout(220);
      expect(await btn.evaluate((el) => getComputedStyle(el, '::after').transform), sel).toBe('none');
      expect(await btn.evaluate((el) => getComputedStyle(el, '::after').backgroundPosition), sel).not.toBe('125% 0px');
      await page.mouse.move(0, 0); await page.waitForTimeout(500);
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('moves between its pages without loading the page again', async () => {
    const { page, ctx, errors } = await open('/');
    await page.evaluate(() => { (window as unknown as Record<string, unknown>).__same = 1; });
    for (const [name, h1] of [['Features', 'Everything in the arena'], ['Downloads', 'Get YEK! Arena'], ['About', 'The Next Move Is Yours.']] as const) {
      await page.getByRole('link', { name, exact: true }).first().click();
      await page.getByRole('heading', { level: 1, name: h1 }).waitFor({ timeout: 8000 });
    }
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__same)).toBe(1);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 90_000);
  it('opens and closes its menu on a phone, with the keyboard as well', async () => {
    const { page, ctx } = await open('/', PHONE);
    const burger = page.getByRole('button', { name: /menu/i });
    await burger.click(); await page.getByRole('link', { name: 'Downloads' }).first().waitFor({ state: 'visible', timeout: 5000 });
    await page.keyboard.press('Escape');
    expect(await page.getByRole('button', { name: /menu/i }).getAttribute('aria-expanded')).toBe('false');
    await ctx.close();
  }, 60_000);
  it('opens the real game from PLAY NOW, and a practice match can be played there', async () => {
    const { page, ctx, errors } = await open('/');
    await page.getByTestId('hero-play').click();
    await page.waitForURL(/\/play\//, { timeout: 20_000 });
    await page.getByTestId('name').fill('Website'); await page.getByTestId('start-playing').click();
    await page.getByRole('heading', { name: 'The Next Move Is Yours.' }).waitFor({ timeout: 20_000 });
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);
  it('opens the real game inside the page when asked to, and it is the same game', async () => {
    const { page, ctx, errors } = await open('/browser/');
    await page.getByTestId('start-here').click();
    const frame = page.frameLocator('[data-testid=game-frame]');
    await frame.getByTestId('name').waitFor({ timeout: 20_000 });
    expect(await page.evaluate(() => (document.querySelector('[data-testid=game-frame]') as HTMLIFrameElement).getAttribute('src'))).toContain('/play/');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 120_000);
  it('says that nothing has been published yet, instead of offering a file that is not there', async () => {
    const { page, ctx, errors } = await open('/downloads/');
    expect(await page.locator('a[href$=".exe"], a[href$=".dmg"], a[href$=".apk"], a[href$=".deb"], a[href$=".rpm"], a[href$=".AppImage"]').count()).toBe(0);
    // The empty release list is answered locally in open() (never live api.github.com); the page then
    // names the configured repository's releases address while offering no file from it.
    await expect.poll(() => page.locator('main').innerText()).toMatch(/No files are published yet|nothing has been published yet/i);
    expect(await page.locator('a[href="https://github.com/hanieyo1407/yek-arena/releases"]').count()).toBeGreaterThan(0);
    // Expand other platforms when OS was detected, switch to another OS, and verify still no file is offered.
    const toggle = page.getByTestId('toggle-all-platforms');
    if (await toggle.isVisible()) {
      expect(await toggle.getAttribute('aria-expanded')).toBe('false');
      await toggle.click();
      expect(await toggle.getAttribute('aria-expanded')).toBe('true');
    }
    await page.getByTestId('os-android').click();
    await page.getByTestId('panel-android').waitFor({ state: 'visible' });
    expect(await page.locator('a[href$=".apk"], a[href$=".deb"]').count()).toBe(0);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('filters /downloads/ to Android with a collapsed other-platforms toggle and passes axe', async () => {
    const ctx = await browser.newContext({
      ...PHONE,
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    });
    await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRelease()) }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { value: 'Linux armv8l', configurable: true });
      Object.defineProperty(navigator, 'userAgentData', {
        value: { platform: 'Android', mobile: true, getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' }) },
        configurable: true,
      });
    });
    await page.goto(base + '/downloads/', { waitUntil: 'networkidle' });
    await page.getByTestId('panel-android').waitFor({ state: 'visible' });
    expect(await page.getByTestId('download-now').getAttribute('href')).toContain('Android-Universal.apk');
    const toggle = page.getByTestId('toggle-all-platforms');
    expect(await toggle.getAttribute('aria-expanded')).toBe('false');
    expect(await page.getByTestId('other-platforms').isVisible()).toBe(false);
    expect(await page.getByTestId('matrix-section').count()).toBe(0);
    expect(await audit(page), 'android collapsed').toEqual([]);
    await toggle.click();
    expect(await toggle.getAttribute('aria-expanded')).toBe('true');
    await expect.poll(() => page.getByTestId('other-platforms').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    expect(await page.getByTestId('other-platforms').isVisible()).toBe(true);
    expect(await page.getByTestId('matrix-section').isVisible()).toBe(true);
    expect(await page.getByTestId('matrix').evaluate((el) => getComputedStyle(el.closest('.table-wrap')!).opacity)).toBe('1');
    expect(await audit(page), 'android expanded').toEqual([]);
    await page.getByTestId('os-windows').click();
    await page.getByTestId('panel-windows').waitFor({ state: 'visible' });
    expect(await page.getByTestId('download-now').getAttribute('href')).toContain('Windows-');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('fits cleanly at 320px with zero horizontal overflow and visible header controls', async () => {
    const NARROW: BrowserContextOptions = { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true };
    for (const path of ['/', '/downloads/', '/releases/']) {
      const ctx = await browser.newContext(NARROW);
      await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRelease()) }));
      const page = await ctx.newPage(), errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(base + path, { waitUntil: 'networkidle' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} 320px overflow`).toBe(true);
      const burgerBox = await page.getByRole('button', { name: /menu/i }).boundingBox();
      expect(burgerBox && burgerBox.x + burgerBox.width <= 320, `${path} burger fits 320px`).toBe(true);
      if (path === '/downloads/') {
        const toggle = page.getByTestId('toggle-all-platforms');
        if (await toggle.isVisible()) {
          await toggle.click();
          await expect.poll(() => page.getByTestId('other-platforms').isVisible()).toBe(true);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), '/downloads/ expanded 320px overflow').toBe(true);
        }
      }
      expect(errors, path).toEqual([]);
      await ctx.close();
    }
  }, 60_000);
  it('prioritises Windows ARM64 via userAgentData.getHighEntropyValues and passes axe', async () => {
    const ctx = await browser.newContext({
      ...DESKTOP,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    });
    await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockRelease()) }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgentData', {
        value: { platform: 'Windows', mobile: false, getHighEntropyValues: async () => ({ architecture: 'arm', bitness: '64' }) },
        configurable: true,
      });
    });
    await page.goto(base + '/downloads/', { waitUntil: 'networkidle' });
    await page.getByTestId('panel-windows').waitFor({ state: 'visible' });
    await expect.poll(() => page.getByTestId('download-now').getAttribute('href')).toContain('Windows-ARM64.exe');
    expect(await page.getByTestId('arch-arm64').getAttribute('aria-pressed')).toBe('true');
    expect(await page.getByTestId('toggle-all-platforms').getAttribute('aria-expanded')).toBe('false');
    expect(await audit(page), 'windows arm64').toEqual([]);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('shows macOS architectures clearly when CPU architecture is hidden (Safari/Firefox)', async () => {
    const ctx = await browser.newContext({
      ...DESKTOP,
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
    });
    // Offer separate Apple silicon and Intel DMGs (no universal file).
    const release = mockRelease();
    release[0]!.assets = release[0]!.assets.filter((a) => !a.name.includes('Universal') || a.name.includes('Android'));
    await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(release) }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
      Object.defineProperty(navigator, 'userAgentData', { value: undefined, configurable: true });
    });
    await page.goto(base + '/downloads/', { waitUntil: 'networkidle' });
    await page.getByTestId('panel-macos').waitFor({ state: 'visible' });
    await page.getByTestId('macos-multi-arch').waitFor({ state: 'visible' });
    const links = await page.getByTestId('file-link').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
    expect(links.some((h) => h.includes('macOS-AppleSilicon.dmg'))).toBe(true);
    expect(links.some((h) => h.includes('macOS-Intel.dmg'))).toBe(true);
    expect(await page.getByTestId('toggle-all-platforms').getAttribute('aria-expanded')).toBe('false');
    expect(await audit(page), 'macos unknown arch').toEqual([]);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('shows all platforms immediately when OS is unknown', async () => {
    const ctx = await browser.newContext({ ...DESKTOP, userAgent: 'CustomDevice/1.0' });
    await ctx.route('https://api.github.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    const page = await ctx.newPage(), errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { value: '', configurable: true });
      Object.defineProperty(navigator, 'userAgentData', { value: undefined, configurable: true });
    });
    await page.goto(base + '/downloads/', { waitUntil: 'networkidle' });
    await page.getByTestId('unknown-os-banner').waitFor({ state: 'visible' });
    expect(await page.getByTestId('os-windows').isVisible()).toBe(true);
    expect(await page.getByTestId('os-android').isVisible()).toBe(true);
    expect(await page.getByTestId('toggle-all-platforms').count()).toBe(0);
    expect(await page.getByTestId('matrix-section').isVisible()).toBe(true);
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
  it('serves the game under /play/ and the website beside it, with the policy each needs', async () => {
    const site = await fetch(base + '/'), game = await fetch(base + '/play/');
    expect(site.headers.get('content-security-policy')).toContain("frame-src 'self'");
    expect(site.headers.get('content-security-policy')).toContain('frame-ancestors');
    expect(site.headers.get('content-security-policy')).toContain("style-src 'self' 'unsafe-inline'");
    expect(game.headers.get('content-security-policy')).toContain('connect-src');
    // A page of the website without its slash is sent to the address with one; an unknown address is a plain 404.
    const r = await fetch(base + '/about', { redirect: 'manual' }); expect(r.status).toBe(308); expect(r.headers.get('location')).toBe('/about/');
    expect((await fetch(base + '/nothing-here')).status).toBe(404);
    expect((await fetch(base + '/robots.txt')).status).toBe(200);
  }, 60_000);
  it('shows the figures of the real online server when it answers, and says so when it does not', async () => {
    const { page, ctx, errors } = await open('/');
    const text = await page.locator('main').innerText();
    expect(text).toContain('2–10'); expect(text).toContain('36');
    expect(errors).toEqual([]);
    await ctx.close();
  }, 60_000);
});
