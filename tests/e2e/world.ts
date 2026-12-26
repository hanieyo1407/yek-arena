import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { WebSocketServer } from 'ws';
import type { LanBridge } from '@yek/net';
import { nodeBridge, rustBridge } from '../../apps/lan-host/src/bridge.ts';
import { startServer } from '../../apps/server/src/server.ts';

const root = resolve(import.meta.dirname, '../..'), PORT = 54337;
/** Set SHOTS to a folder to keep a picture of every step. */
const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true });
export const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, LANDSCAPE: BrowserContextOptions = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, DESKTOP: BrowserContextOptions = { viewport: { width: 1366, height: 768 } };
const target = process.env.CARGO_TARGET_DIR ?? join(root, 'native/lan-core/target');
export const relay = [join(target, 'release/lan-bridge'), join(target, 'debug/lan-bridge')].find(existsSync) ?? null;

/** Lets one page use a real relay process, the way the desktop app uses the same Rust code in its own process. */
async function serveBridge() {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' }); await new Promise((r) => wss.once('listening', r));
  const kills = new Set<() => void>();
  wss.on('connection', (ws) => {
    const b: LanBridge & { kill?(): void } = relay ? rustBridge(relay) : nodeBridge(), stop = () => { b.kill?.(); if (!b.kill) void b.stopHost(); kills.delete(stop); }; kills.add(stop);
    b.on((ev) => ws.send(JSON.stringify(ev))); ws.on('close', stop);
    ws.on('message', (raw) => { const m = JSON.parse(String(raw)) as { id?: number; cmd: keyof LanBridge; conn: number; url: string; text: string }; const { id, cmd, ...args } = m;
      const run = async (): Promise<unknown> => { switch (cmd) { case 'send': return b.send(m.conn, m.text); case 'close': return b.close(m.conn); case 'connect': return b.connect(m.url); case 'startHost': case 'advertise': return b[cmd](args as never); case 'stopHost': case 'startBrowse': case 'stopBrowse': case 'addresses': return b[cmd](); default: throw new Error(`unknown ${cmd}`); } };
      run().then((ok) => { if (id) ws.send(JSON.stringify({ id, ok: ok ?? null })); }, (e: Error) => { if (id) ws.send(JSON.stringify({ id, err: e.message })); }); });
  });
  return { url: `ws://127.0.0.1:${(wss.address() as { port: number }).port}`, kill: () => { for (const k of [...kills]) k(); for (const c of wss.clients) c.terminate(); }, stop: () => { for (const k of [...kills]) k(); wss.close(); } };
}

export interface Seat { page: Page; name: string; errors: string[]; shot(n: string): Promise<void>; go(path: string): Promise<void>; relayDies(): void; close(): Promise<void> }
export async function world() {
  const web = join(root, 'node_modules/.cache/e2e-client');
  if (!process.env.KEEP_BUILD || !existsSync(web)) execFileSync('npx', ['vite', 'build', '--outDir', web, '--emptyOutDir'], { cwd: join(root, 'apps/client'), env: { ...process.env, VITE_TEST_BRIDGE: '1' }, stdio: 'pipe' });
  const dir = mkdtempSync(join(tmpdir(), 'yek-e2e-')), pg = new EmbeddedPostgres({ databaseDir: dir, user: 'yek', password: 'yek', port: PORT, persistent: false, onLog: () => {}, onError: () => {} });
  await pg.initialise(); await pg.start(); await pg.createDatabase('yek');
  const boot = (port = 0) => startServer({ databaseUrl: `postgres://yek:yek@127.0.0.1:${PORT}/yek`, port, host: '127.0.0.1', staticDir: web, pace: { botMin: 40, botMax: 90, nextRound: 900 } });
  let server = await boot(); const port = server.port, browser: Browser = await chromium.launch(), bridges: { stop(): void }[] = [], seats: Seat[] = [];
  const base = `http://127.0.0.1:${port}/`;
  /** A fresh device: its own storage, its own relay, its own window size. */
  const device = async (name: string, o: BrowserContextOptions = DESKTOP, app = false): Promise<Seat> => {
    const ctx = await browser.newContext(o), page = await ctx.newPage(), errors: string[] = [], bridge = app ? await serveBridge() : null; if (bridge) bridges.push(bridge);
    page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection/.test(m.text())) errors.push(m.text()); });
    const url = base + (bridge ? `?bridge=${encodeURIComponent(bridge.url)}` : ''); let n = 0;
    const seat: Seat = { page, name, errors, shot: async (s) => { if (shots) await page.screenshot({ path: join(shots, `${name}-${String(++n).padStart(2, '0')}-${s}.png`) }); }, go: async (p) => { await page.evaluate((h) => { location.hash = h; }, `#/${p}`); await page.waitForTimeout(150); }, relayDies: () => bridge?.kill(), close: async () => { bridge?.stop(); await ctx.close(); } };
    await page.goto(url); await page.getByTestId('name').fill(name); await page.getByTestId('start-playing').click(); await page.getByRole('heading', { name: 'The Next Move Is Yours.' }).waitFor(); seats.push(seat); return seat;
  };
  return { base, device, seats, db: () => server.db, restart: async () => { await server.stop(); await new Promise((r) => setTimeout(r, 1500)); server = await boot(port); },
    stop: async () => { await browser.close(); for (const b of bridges) b.stop(); await server.stop(); await pg.stop(); rmSync(dir, { recursive: true, force: true }); } };
}
export type World = Awaited<ReturnType<typeof world>>;

export async function register(s: Seat, name: string) {
  await s.go('auth?new=1&next=online'); await s.page.getByTestId('username').fill(name); await s.page.getByTestId('password').fill('correct horse battery'); await s.page.getByTestId('submit').click(); await s.page.getByTestId('open-room').waitFor();
}
/** Plays every seat at once through what is on screen: the same buttons and cards a person would use. */
/** One move by whoever sits at this device: what a hurried person would tap next. Runs inside the page. */
export const step = (u: string) => {
  if (document.querySelector(u)) return 'over'; if (document.querySelector('dialog[open]')) { const d = document.querySelector<HTMLElement>('dialog[open] [data-testid^=pick-]'); d?.click(); return d ? 'x' : ''; }
  const q = (sel: string) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((e) => !e.disabled && e.offsetParent !== null), c = q('[data-testid^=pick-]') ?? q('[data-testid=uno]') ?? q('[data-testid=accept]') ?? q('[data-playable=true]') ?? q('[data-testid=pass]') ?? q('[data-testid=draw]');
  c?.click(); return c ? 'x' : '';
};

export async function play(seats: Seat[], opts: { ms?: number; until?: string; stop?: (n: number) => boolean | Promise<boolean> } = {}) {
  const until = opts.until ?? '[data-testid=match-over]', end = Date.now() + (opts.ms ?? 150_000); let moves = 0;
  while (Date.now() < end) {
    let over = 0;
    for (const { page } of seats) {
      const did = await page.evaluate(step, until).catch(() => '');
      if (did === 'over') over++; else if (did) moves++;
    }
    if (over === seats.length) return moves; if (opts.stop && (await opts.stop(moves))) return moves; await new Promise((r) => setTimeout(r, 110));
  }
  throw new Error(`The match did not finish in time (${moves} moves, status "${await seats[0]!.page.getByTestId('status').textContent({ timeout: 500 }).catch(() => '')}")`);
}
