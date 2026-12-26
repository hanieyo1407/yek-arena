// Makes the screenshots of the game that the website shows. Run against a running build: npx tsx scripts/site/screenshots.ts <base> <out>
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { chromium, type Page } from 'playwright';
import { WebSocket } from 'ws';
import { webSocketDial } from '@yek/net';
import { startServer } from '../../apps/server/src/server.ts';
import { Player, until } from '../../packages/net/test/util.ts';

const out = process.argv[2] ?? 'apps/site/public/assets/shots', built = process.argv[3] ?? 'apps/client/dist', only = process.argv[4] ?? '';
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'yek-shots-')), port = 54339;
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'yek', password: 'yek', port, persistent: false, onLog: () => {}, onError: () => {} });
await pg.initialise(); await pg.start(); await pg.createDatabase('yek');
const server = await startServer({ databaseUrl: `postgres://yek:yek@127.0.0.1:${port}/yek`, port: 0, host: '127.0.0.1', staticDir: built, pace: { botMin: 900, botMax: 1500, nextRound: 5000 } });
const base = `http://127.0.0.1:${server.port}/`, browser = await chromium.launch();
const DESK = { viewport: { width: 1280, height: 800 } }, PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const shot = (p: Page, name: string) => p.screenshot({ path: join(out, `${name}.png`) });
const want = (n: string) => !only || only.split(',').includes(n);
// Whatever happens, the database and the browser are closed again.
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { void (async () => { await browser.close().catch(() => {}); await server.stop().catch(() => {}); await pg.stop().catch(() => {}); rmSync(dir, { recursive: true, force: true }); process.exit(0); })(); });
/** A device that has chosen a name and a face, as after the first start. */
async function device(name: string, o: object, lang = 'en') {
  const ctx = await browser.newContext({ ...o, locale: lang, deviceScaleFactor: 2 }), page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.goto(base); await page.evaluate(() => { localStorage.setItem('yek:settings', JSON.stringify({ onboarded: true, language: 'en', motion: 'less' })); });
  return { ctx, page };
}
const go = async (p: Page, h: string) => { await p.evaluate((h) => { location.hash = h; }, `#/${h}`); await p.waitForTimeout(450); };
async function onboard(p: Page, name: string, lang = 'en') { await p.goto(`${base}?l=${lang}`); await p.getByTestId('name').fill(name); await p.getByTestId('start-playing').click(); await p.waitForTimeout(400); }

async function firstStart() {
  const ctx = await browser.newContext({ ...DESK, deviceScaleFactor: 2 }), page = await ctx.newPage(); page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.goto(base); await page.getByTestId('name').waitFor(); await page.getByTestId('name').fill('Thandiwe'); await page.waitForTimeout(300);
  await shot(page, 'first-start');
  await ctx.close();
}
async function screens() {
  const { ctx, page } = await device('Thandiwe', DESK); await onboard(page, 'Thandiwe');
  for (const [h, n] of [['home', 'home'], ['play', 'modes'], ['practice', 'practice'], ['lan', 'lan'], ['ranks', 'ranks'], ['challenges', 'challenges'], ['cups', 'tournaments'], ['teams', 'teams'], ['profile', 'profile'], ['settings', 'settings']] as const) { await go(page, h); await page.waitForTimeout(250); await shot(page, n); }
  await ctx.close();
}
/** A practice table with four computers, played until it is the person's turn with a hand that can be seen. */
async function table(name: string, o: object, seats: number, minCards = 4) {
  const { ctx, page } = await device('Chikondi', o); await onboard(page, 'Chikondi');
  await go(page, 'practice');
  const more = page.getByRole('group', { name: 'Seats' }).getByRole('button', { name: 'More' }); while ((await page.getByRole('group', { name: 'Seats' }).locator('output').textContent()) !== String(seats)) await more.click();
  await page.getByTestId('practice-start').click(); await page.getByTestId('hand').waitFor();
  const hand = page.locator('[data-testid=hand] [data-card]'), mine = page.locator('[data-testid=status] >> text=/Your turn|No card fits|Play the card you drew|Stack a card/').first();
  const start = Date.now();
  while (Date.now() - start < 30_000) {
    await page.waitForTimeout(150);
    if (await page.locator('dialog[open]').count()) { const c = page.locator('dialog[open] [data-testid^=pick-]').first(); if (await c.count()) { await c.click(); await page.waitForTimeout(150); } continue; }
    if (!(await mine.count())) continue;
    // A small hand: draw once, or play one card, to get a fuller picture.
    if ((await hand.count()) < minCards) { const d = page.locator('[data-testid=draw]'); if (await d.isVisible().catch(() => false)) await d.click({ timeout: 500 }).catch(() => {}); else { const c = page.locator('[data-playable=true]').first(); if (await c.count()) await c.click({ timeout: 500 }).catch(() => {}); } await page.waitForTimeout(400); continue; }
    break;
  }
  await page.waitForTimeout(500); await shot(page, name); console.log(name, 'cards in hand', await hand.count(), '|', await page.getByTestId('status').first().innerText().catch(() => ''));
  return { ctx, page };
}
async function practiceTable() {
  const t = await table('table', DESK, 4); await t.ctx.close();
  const m = await table('table-phone', PHONE, 4); await m.ctx.close();
  const big = await table('table-eight', DESK, 8, 5); await big.ctx.close();
}
/** A real room on the online server: one person in the browser, two more over the socket, then the table. */
async function onlineRoom() {
  const a = await device('Thandiwe', DESK); await onboard(a.page, 'Thandiwe');
  const api = async (path: string, body: object) => (await (await fetch(`${base}api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()) as { token: string; me: { id: string; name: string } };
  const token = await a.page.evaluate(async () => { const r = await fetch('api/auth/guest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Thandiwe', avatar: 'fox' }) }); const d = await r.json() as { token: string }; localStorage.setItem('yek:token', JSON.stringify(d.token)); return d.token; });
  await a.page.reload(); await a.page.getByRole('heading', { name: 'The Next Move Is Yours.' }).waitFor().catch(() => {}); await a.page.waitForTimeout(900);
  await go(a.page, 'auth?next=online'); await a.page.waitForTimeout(1200); await shot(a.page, 'sign-in');
  await go(a.page, 'online'); await a.page.waitForTimeout(600);
  const open = a.page.getByTestId('open-room');
  await open.waitFor({ timeout: 5000 });
  // A second room in the list, made by somebody else, so the lobby is not empty.
  const guest = await api('/auth/guest', { name: 'Kondwani', avatar: 'owl' });
  const kp = new Player(guest.me.id, webSocketDial(() => `ws://127.0.0.1:${server.port}/ws`, WebSocket as never)); (kp.client as unknown as { o: { hello: () => object } }).o.hello = () => ({ token: guest.token }); kp.auto = false; await kp.connect();
  await kp.req('create', { config: { name: 'Blitz table', visibility: 'public', seats: 6 } });
  await go(a.page, 'online'); await a.page.waitForTimeout(900); await shot(a.page, 'online-lobby');
  await open.click(); await a.page.getByTestId('create-ok').click(); await a.page.getByTestId('waiting').waitFor();
  const code = (await a.page.getByTestId('code').textContent())!.trim();
  const names: [string, string][] = [['Kondwani', 'owl'], ['Grace', 'cat'], ['Mphatso', 'frog']];
  for (const [name, avatar] of names) { const g = await api('/auth/guest', { name, avatar }); const p = new Player(g.me.id, webSocketDial(() => `ws://127.0.0.1:${server.port}/ws`, WebSocket as never)); (p.client as unknown as { o: { hello: () => object } }).o.hello = () => ({ token: g.token }); p.auto = false; await p.connect(); await p.req('join', { code }); if (name !== 'Grace') await p.req('ready', { ready: true }); await p.req('chat', { text: name === 'Kondwani' ? 'Good evening. One quick round?' : name === 'Grace' ? 'Deal me in, I am ready.' : 'Hello from Lilongwe' }); await new Promise((r) => setTimeout(r, 150)); }
  await a.page.waitForTimeout(700); await shot(a.page, 'room');
  void token; void until;
  await kp.client.close(); await a.ctx.close();
}
/** The welcome and first screens on a phone. */
async function phones() {
  const { ctx, page } = await device('Chikondi', PHONE);
  await page.goto(base); await page.getByTestId('name').waitFor(); await page.getByTestId('name').fill('Chikondi'); await shot(page, 'first-start-phone');
  await page.getByTestId('start-playing').click(); await page.waitForTimeout(500); await shot(page, 'home-phone');
  await go(page, 'play'); await shot(page, 'modes-phone'); await go(page, 'practice'); await shot(page, 'practice-phone');
  await ctx.close();
}
try {
  if (want('first-start')) await firstStart();
  if (want('screens')) await screens();
  if (want('phones')) await phones();
  if (want('table')) await practiceTable();
  if (want('online')) await onlineRoom();
} finally { await browser.close(); await server.stop(); await pg.stop(); rmSync(dir, { recursive: true, force: true }); }
console.log('done');
