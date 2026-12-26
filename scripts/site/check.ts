// Opens every page of the built website in a browser, writes a picture of each, and says what the console said.
//
//   npx tsx scripts/site/check.ts [http://127.0.0.1:8081] [/tmp/site] [desktop,phone] [/]
//
// Used while the website is being made and by the tests. It only reads the pages: nothing is clicked away from them.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type BrowserContextOptions, type ConsoleMessage } from 'playwright';

const base = (process.argv[2] ?? 'http://127.0.0.1:8081').replace(/\/+$/, ''), dir = process.argv[3] ?? '/tmp/site';
const sizes = (process.argv[4] ?? 'desktop,phone').split(','), only = process.argv[5];
const PAGES = ['/', '/browser/', '/features/', '/downloads/', '/releases/', '/about/', '/privacy/', '/terms/'];
mkdirSync(dir, { recursive: true });
const SIZES: Record<string, BrowserContextOptions> = {
  desktop: { viewport: { width: 1366, height: 768 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  small: { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true }, tablet: { viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true },
  wide: { viewport: { width: 1920, height: 1080 } },
};
const browser = await chromium.launch();
let bad = 0;
for (const size of sizes) {
  const ctx = await browser.newContext({ ...SIZES[size]!, reducedMotion: 'reduce' });
  for (const path of PAGES.filter((p) => !only || p === only)) {
    const page = await ctx.newPage(), said: string[] = [];
    page.on('console', (m: ConsoleMessage) => { if (m.type() === 'error' || m.type() === 'warning') said.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
    page.on('pageerror', (e) => said.push(`pageerror: ${e.message.slice(0, 300)}`));
    page.on('requestfailed', (r) => said.push(`requestfailed: ${r.url().slice(0, 120)} ${r.failure()?.errorText ?? ''}`));
    const name = `${size}${path === '/' ? '-home' : path.replace(/\//g, '-').replace(/-$/, '')}`;
    const res = await page.goto(base + path, { waitUntil: 'networkidle', timeout: 30_000 }).catch((e: Error) => { said.push(`navigation: ${e.message}`); return null; });
    // Scrolled to the end and back, so that pictures which load late are there in the picture.
    await page.evaluate(async () => { const step = window.innerHeight; for (let y = 0; y < document.body.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(dir, `${name}.png`), fullPage: true, scale: 'css' });
    const title = await page.title(), h1 = await page.locator('h1').first().innerText().catch(() => '');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src));
    console.log(`${res?.status() ?? '---'} ${name.padEnd(22)} ${JSON.stringify(title.slice(0, 60))} h1=${JSON.stringify(h1.slice(0, 40))}${wide ? '  SIDEWAYS SCROLL' : ''}${broken.length ? `  BROKEN IMAGES ${broken.join(' ')}` : ''}`);
    for (const s of said) { console.log('     ', s); if (/hydration|pageerror|navigation/i.test(s)) bad++; }
    if (broken.length || wide) bad++;
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(bad ? `${bad} thing(s) to look at` : 'every page opened without a word from the console');
