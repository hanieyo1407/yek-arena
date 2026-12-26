// Drives the packaged desktop app itself: two copies find each other over the local network and play.
// Needs WEBDRIVER, the command that starts WebKitWebDriver (or tauri-driver), and DESKTOP_APP, the built app. Skipped otherwise.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { step } from './world.ts';

const driver = process.env.WEBDRIVER, app = process.env.DESKTOP_APP, shots = process.env.SHOTS;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const running: ChildProcess[] = [];
afterAll(() => { for (const p of running) try { process.kill(-p.pid!); } catch { /* gone already */ } });

async function launch(name: string, port: number, home = mkdtempSync(join(tmpdir(), 'yek-desk-'))) {
  const p = spawn(driver!, [`--port=${port}`], { env: { ...process.env, TAURI_AUTOMATION: 'true', TAURI_WEBVIEW_AUTOMATION: 'true', HOME: home, XDG_DATA_HOME: home }, stdio: 'ignore', detached: true }); running.push(p);
  const call = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }), { value } = (await r.json()) as { value: T & { error?: string; message?: string } };
    if (!r.ok) throw new Error(`${path}: ${value.message ?? value.error}`); return value;
  };
  for (let i = 0; ; i++) try { await call('GET', '/status'); break; } catch (e) { if (i > 60) throw e; await wait(250); }
  const { sessionId } = await call<{ sessionId: string }>('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: app, args: [] } } } });
  const run = <A extends unknown[], R>(fn: (...a: A) => R, ...args: A) => call<Awaited<R>>('POST', `/session/${sessionId}/execute/sync`, { script: `return (${fn.toString()})(...arguments)`, args });
  const until = async <A extends unknown[]>(what: string, fn: (...a: A) => unknown, ...args: A) => { for (let i = 0; i < 160; i++) { if (await run(fn, ...args)) return; await wait(150); } throw new Error(`${name}: waited in vain for ${what}. The screen says: ${await run(() => document.body.innerText.slice(0, 300))}`); };
  const id = (t: string) => `[data-testid="${t}"]`;
  const seen = (t: string) => until(t, (q) => !!document.querySelector(q), id(t));
  const tap = async (t: string) => { await until(t, (q) => { const e = document.querySelector<HTMLButtonElement>(q); return !!e && !e.disabled; }, id(t)); await run((q) => document.querySelector<HTMLElement>(q)!.click(), id(t)); };
  const shot = async (s: string) => { if (!shots) return; mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `desktop-${name}-${s}.png`), Buffer.from(await call<string>('GET', `/session/${sessionId}/screenshot`), 'base64')); };
  await until('the app', () => !!document.querySelector('#root')?.childElementCount);
  await run(() => { const w = window as unknown as { errs: string[] }; w.errs = []; addEventListener('error', (e) => w.errs.push(e.message)); addEventListener('unhandledrejection', (e) => w.errs.push(String(e.reason))); });
  return {
    name, home, run, until, seen, tap, shot, go: (h: string) => run((x) => { location.hash = `#/${x}`; }, h), text: (t: string) => run((q) => document.querySelector(q)?.textContent ?? '', id(t)),
    errors: () => run(() => (window as unknown as { errs: string[] }).errs), quit: async () => { await call('DELETE', `/session/${sessionId}`); try { process.kill(-p.pid!); } catch { /* gone */ } },
  };
}
type App = Awaited<ReturnType<typeof launch>>;
async function start(a: App) {
  await a.until('the first screen', () => !!document.querySelector('input'));
  await a.run((n) => { const i = document.querySelector('input')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, n); i.dispatchEvent(new Event('input', { bubbles: true })); }, a.name);
  await a.run(() => { [...document.querySelectorAll('button')].find((b) => b.textContent!.includes('Start playing'))!.click(); }); await a.until('the home screen', () => !!document.querySelector('nav'));
}
/** Plays to the end. A long game is fine; a game in which nothing changes for half a minute is not. */
async function play(apps: App[]) {
  let was = '', since = Date.now();
  for (;;) {
    let over = 0, now = ''; for (const a of apps) { if ((await a.run(step, '[data-testid=match-over]')) === 'over') over++; now += await a.run(() => `${document.body.innerText} ${[...document.querySelectorAll('[data-card]')].map((e) => e.getAttribute('data-card')).join()}\n`); }
    if (over === apps.length) return; if (now !== was) { was = now; since = Date.now(); }
    if (Date.now() - since > 30_000) { for (const a of apps) await a.shot('standstill'); throw new Error(`The game stands still: ${now}`); } await wait(90);
  }
}

describe.skipIf(!driver || !app)('the desktop app', { timeout: 420_000 }, () => {
  it('two copies find each other on the network and play a match without any server', async () => {
    const host = await launch('Tiyamike', 4461), guest = await launch('Yankho', 4462); await start(host); await start(guest); await host.shot('home');
    await guest.go('lan'); await host.go('lan'); await host.tap('host'); await host.seen('waiting'); await host.shot('hosting'); expect(await host.text('code')).toMatch(/^[0-9A-Z-]{6,9}$/);
    await guest.until('the game', () => document.body.innerText.includes('Game of Tiyamike')); await guest.shot('found'); await guest.tap('found-join'); await guest.seen('waiting');
    await host.tap('fill'); await guest.tap('ready'); await host.tap('start'); await guest.seen('hand'); await guest.shot('table'); await play([host, guest]); await guest.shot('over');
    expect([...(await host.errors()), ...(await guest.errors())]).toEqual([]);
    await host.quit(); await guest.until('the notice', () => /lost|gone|stopped/i.test(document.body.innerText)); await guest.shot('host-closed'); await guest.quit();
  });
  it('remembers the player and the history after the app is closed', async () => {
    const a = await launch('Limbani', 4463); await start(a); await a.go('practice'); await a.tap('practice-start'); await a.seen('hand'); await play([a]); await a.tap('leave-result'); await wait(800); await a.quit(); await wait(1500);
    const b = await launch('Limbani', 4464, a.home); await b.until('the name', () => document.body.innerText.includes('Limbani')); await b.go('history'); await b.seen('history-row'); await b.shot('history'); expect(await b.errors()).toEqual([]); await b.quit();
  });
  it('takes over the saves of a copy from before the name YEK! Arena', async () => {
    const a = await launch('Chisomo', 4465); await start(a); await a.go('practice'); await a.tap('practice-start'); await a.seen('hand'); await play([a]); await a.tap('leave-result'); await wait(800);
    // Turns what was saved into what the older app left behind: its names of the entries, and its folder.
    await a.run(() => { for (const k of Object.keys(localStorage).filter((x) => x.startsWith('yek:'))) { localStorage.setItem(k.replace('yek:', 'uno:'), localStorage.getItem(k)!); localStorage.removeItem(k); } localStorage.setItem('uno:settings', JSON.stringify({ dark: false, table: 'slate', onboarded: true })); Storage.prototype.setItem = () => {}; });
    await wait(800); await a.quit(); await wait(1500); const old = join(a.home, 'com.unoarena.desktop'), now = join(a.home, 'com.yekarena.desktop'); renameSync(now, old);
    const b = await launch('Chisomo', 4466, a.home); await b.until('the name', () => document.body.innerText.includes('Chisomo')); await b.go('history'); await b.seen('history-row'); await b.shot('adopted');
    expect(existsSync(old) && existsSync(now)).toBe(true); expect(await b.run(() => Object.keys(localStorage).filter((k) => k.startsWith('uno:')))).toEqual([]); expect(await b.run(() => { const s = JSON.parse(localStorage.getItem('yek:settings')!) as { dark?: boolean; table?: string }; return [s.dark ?? 'new', s.table]; })).toEqual(['new', 'slate']); expect(await b.errors()).toEqual([]); await b.quit();
  });
});
