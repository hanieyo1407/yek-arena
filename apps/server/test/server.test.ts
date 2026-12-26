import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { webSocketDial } from '@yek/net';
import { Player, until } from '../../../packages/net/test/util.ts';
import { startServer } from '../src/server.ts';

type Server = Awaited<ReturnType<typeof startServer>>;
const dir = mkdtempSync(join(tmpdir(), 'yek-pg-')), port = 54331, url = `postgres://yek:yek@127.0.0.1:${port}/yek`;
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'yek', password: 'yek', port, persistent: false, onLog: () => {}, onError: () => {} });
const pace = { botMin: 0, botMax: 1, nextRound: 5, grace: 3000, empty: 4000, checkIn: 2500, autoStart: 5, ended: 5000 };
let s: Server;
const boot = (p = 0) => startServer({ databaseUrl: url, port: p, host: '127.0.0.1', pace, rate: 1e6, trustProxy: true });
beforeAll(async () => { await pg.initialise(); await pg.start(); await pg.createDatabase('yek'); s = await boot(); }, 90_000);
afterAll(async () => { await s.stop(); await pg.stop(); rmSync(dir, { recursive: true, force: true }); });

let ip = 1;
const api = async (method: string, path: string, body?: unknown, token = '', from = `10.0.0.${ip}`) => {
  const r = await fetch(`http://127.0.0.1:${s.port}/api${path}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': from, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: r.status, d: (await r.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
interface Acc { id: string; token: string; name: string; p: Player }
const signUp = async (name: string, country = 'MW'): Promise<Acc> => { ip = (ip % 250) + 1; const r = await api('POST', '/auth/register', { username: name, password: 'correct horse', country }); expect(r.status).toBe(200); return { id: r.d.me.id, token: r.d.token, name, p: online(r.d.me.id, r.d.token) }; };
const online = (id: string, token: string) => { const p = new Player(id, webSocketDial(() => `ws://127.0.0.1:${s.port}/ws`, WebSocket as never)); (p.client as unknown as { o: { hello: () => object } }).o.hello = () => ({ token }); p.auto = true; return p; };
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code: string }) => e.code);

describe('accounts', () => {
  it('registers, signs in, refuses bad passwords and keeps no plain secrets', async () => {
    const a = await signUp('Thandi'); expect((await api('POST', '/auth/register', { username: 'thandi', password: 'whatever12' })).d.error).toBe('NAME_TAKEN');
    expect((await api('POST', '/auth/login', { username: 'THANDI', password: 'correct horse' })).status).toBe(200); expect((await api('POST', '/auth/login', { username: 'Thandi', password: 'wrong' })).status).toBe(401); expect((await api('POST', '/auth/login', { username: 'nobody', password: 'wrong' })).d.error).toBe('BAD_LOGIN');
    expect((await api('GET', '/me')).status).toBe(401); expect((await api('GET', '/me', undefined, a.token)).d).toMatchObject({ name: 'Thandi', rating: 1200, guest: false, level: 1 });
    const dump = JSON.stringify((await s.db.query('SELECT * FROM users, sessions')).rows); expect(dump).not.toContain('correct horse'); expect(dump).not.toContain(a.token);
    await api('POST', '/auth/logout', {}, a.token); expect((await api('GET', '/me', undefined, a.token)).status).toBe(401);
  });
  it('a guest keeps their progress when they register', async () => {
    const g = (await api('POST', '/auth/guest', { name: 'Visitor' })).d; await s.db.query(`UPDATE users SET career = jsonb_set(career, '{xp}', '777') WHERE id = $1`, [g.me.id]);
    const r = (await api('POST', '/auth/register', { username: 'Kondwani', password: 'long enough' }, g.token)).d; expect(r.me.id).toBe(g.me.id); expect(r.me.career.xp).toBe(777); expect(r.me.guest).toBe(false);
  });
  it('validates input, locks cosmetics and limits guessing', async () => {
    const a = await signUp('Grace_1'); expect((await api('PATCH', '/me', { avatar: 'dragon' }, a.token)).status).toBe(403); expect((await api('PATCH', '/me', { avatar: 'owl', country: 'ZM' }, a.token)).d).toMatchObject({ avatar: 'owl', country: 'ZM' });
    expect((await api('POST', '/auth/register', { username: "x'; DROP TABLE users;--", password: 'long enough' })).d.error).toBe('BAD_NAME'); expect((await api('GET', "/players?search=%25%27%20OR%201%3D1", undefined, a.token)).d).toEqual([]);
    const tries = []; for (let i = 0; i < 12; i++) tries.push((await api('POST', '/auth/login', { username: 'Grace_1', password: `guess${i}` }, '', `10.9.0.${i}`)).status); expect(tries.filter((x) => x === 429).length).toBeGreaterThan(0);
  });
  it('refuses a socket without a valid session', async () => { const p = online('x', 'not-a-token'); expect(await code(p.connect())).toBe('AUTH'); });
  it('deletes an account and everything attached to it', async () => { const a = await signUp('Leaver'); await a.p.connect(); await api('DELETE', '/me', undefined, a.token); expect((await s.db.query('SELECT 1 FROM users WHERE id = $1', [a.id])).rowCount).toBe(0); await until(() => a.p.client.state === 'lost'); });
});

describe('friends and teams', () => {
  it('request, accept, presence, room invitation, block', async () => {
    const a = await signUp('Amina'), b = await signUp('Bright'), c = await signUp('Chisomo'); await api('POST', '/friends', { player: 'bright' }, a.token); expect((await api('GET', '/friends', undefined, b.token)).d.incoming[0].name).toBe('Amina');
    expect((await api('POST', `/friends/${b.id}/accept`, {}, a.token)).status).toBe(404); await api('POST', `/friends/${a.id}/accept`, {}, b.token); await a.p.connect(); await b.p.connect(); await c.p.connect(); expect((await api('GET', '/friends', undefined, a.token)).d.friends[0]).toMatchObject({ name: 'Bright', activity: 'online' });
    await a.p.req('create', {}); expect(await code(a.p.req('invite', { pid: c.id }))).toBe('NOT_FRIENDS'); await a.p.req('invite', { pid: b.id }); await until(() => b.p.log.some((m) => m.t === 'invite')); await a.p.req('leave', {});
    await api('POST', `/friends/${a.id}/block`, {}, b.token); expect((await api('GET', '/friends', undefined, a.token)).d.friends).toEqual([]); await api('POST', '/friends', { player: 'Bright' }, a.token); expect((await api('GET', '/friends', undefined, b.token)).d.incoming).toEqual([]); for (const x of [a, b, c]) x.p.client.close();
  });
  it('team life cycle, and a rated team match between registered teams', async () => {
    const [a, b, c, d] = await Promise.all(['Team_a', 'Team_b', 'Team_c', 'Team_d'].map((n) => signUp(n))) as [Acc, Acc, Acc, Acc];
    const t1 = (await api('POST', '/teams', { name: 'Lake Stars', tag: 'lak', emblem: 'star-blue' }, a.token)).d, t2 = (await api('POST', '/teams', { name: 'Zomba Peaks', tag: 'ZOM' }, c.token)).d; expect(t1.tag).toBe('LAK'); expect((await api('POST', '/teams', { name: 'lake stars', tag: 'XX' }, b.token)).d.error).toBe('NAME_TAKEN');
    expect((await api('POST', `/teams/${t1.id}/invite`, { player: 'Team_b' }, b.token)).status).toBe(403); await api('POST', `/teams/${t1.id}/invite`, { player: 'Team_b' }, a.token); await api('POST', `/teams/${t1.id}/accept`, {}, b.token); await api('POST', `/teams/${t2.id}/invite`, { player: 'Team_d' }, c.token); await api('POST', `/teams/${t2.id}/accept`, {}, d.token);
    for (const x of [a, b, c, d]) await x.p.connect(); const { code: room } = (await a.p.req('create', { config: { teams: true, sides: 2, teamSize: 2 } })) as { code: string }; for (const x of [b, c, d]) await x.p.req('join', { code: room });
    const side = (x: Acc) => s.hub.rooms.get(room)!.seat(x.id)!.side; if (side(b) !== side(a)) { const other = [c, d].find((x) => side(x) === side(a))!; void other; const r = s.hub.rooms.get(room)!; r.seat(b.id)!.side = 0; r.seat(a.id)!.side = 0; r.seat(c.id)!.side = 1; r.seat(d.id)!.side = 1; }
    expect(await code(a.p.req('bindTeam', { side: side(a), teamId: t2.id }))).toBe('NOT_IN_TEAM'); await a.p.req('bindTeam', { side: side(a), teamId: t1.id }); await c.p.req('bindTeam', { side: side(c), teamId: t2.id }); for (const x of [b, c, d]) await x.p.req('ready', { ready: true });
    await a.p.req('start', {}); await until(() => [a, b, c, d].every((x) => x.p.result())); const v1 = (await api('GET', `/teams/${t1.id}`, undefined, a.token)).d, v2 = (await api('GET', `/teams/${t2.id}`, undefined, a.token)).d; expect(v1.wins + v2.wins).toBe(1); expect(v1.rating + v2.rating).toBe(2400); expect(v1.matches[0].opponent).toBe('Zomba Peaks');
    expect((await api('GET', '/leaderboard?kind=teams', undefined, a.token)).d).toHaveLength(2); expect((await api('DELETE', `/teams/${t1.id}/members/${a.id}`, undefined, a.token)).d.error).toBe('CAPTAIN'); await api('POST', `/teams/${t1.id}/captain`, { player: b.id }, a.token); expect((await api('DELETE', `/teams/${t1.id}/members/${a.id}`, undefined, a.token)).status).toBe(200); for (const x of [a, b, c, d]) x.p.client.close();
  });
});

describe('ranked play', () => {
  it('matchmaking to rating, history and leaderboards; the pair limit stops farming', async () => {
    const a = await signUp('Rank_a'), b = await signUp('Rank_b', 'ZM'); await a.p.connect(); await b.p.connect();
    const duel = async () => { const n = [a, b].map((x) => x.p.log.filter((m) => m.t === 'result').length); await Promise.all([a.p.req('queue', { mode: 'duel' }), b.p.req('queue', { mode: 'duel' })]); await until(() => [a, b].every((x, i) => x.p.log.filter((m) => m.t === 'result').length > n[i]!), 20_000, 'duel'); return a.p.result()!; };
    const first = await duel(); expect(Math.abs(first.reward!.ratingDelta!)).toBe(20); const la = (await api('GET', '/leaderboard', undefined, a.token)).d, ids = la.map((x: { id: string }) => x.id); expect(ids).toEqual(expect.arrayContaining([a.id, b.id])); expect(la[0].value).toBe(1220); expect((await api('GET', '/leaderboard?period=week', undefined, a.token)).d[0].value).toBe(20);
    expect((await api('GET', '/leaderboard?scope=region', undefined, b.token)).d.map((x: { id: string }) => x.id)).toEqual([b.id]); const h = (await api('GET', '/history', undefined, a.token)).d; expect(h[0]).toMatchObject({ kind: 'queue', ranked: true }); expect(h[0].seats).toHaveLength(2);
    for (let i = 0; i < 4; i++) await duel(); const sixth = await duel(); expect(sixth.reward!.ratingDelta).toBeNull(); expect((await api('GET', '/me', undefined, a.token)).d.ratedGames).toBe(5); expect([...a.p.leaks, ...b.p.leaks]).toEqual([]); a.p.client.close(); b.p.client.close();
  }, 90_000);
  it('guests may not play ranked and never appear on a leaderboard', async () => { const g = (await api('POST', '/auth/guest', {})).d, p = online(g.me.id, g.token); await p.connect(); expect(await code(p.req('queue', { mode: 'duel' }))).toBe('GUEST'); expect(await code(p.req('queue', { mode: 'casual' }))).toBe('ok'); p.client.close(); });
  it('a player deleting their account mid-match does not lose the result of the others', async () => {
    const a = await signUp('Del_a'), b = await signUp('Del_b'); a.p.auto = false; await a.p.connect(); await b.p.connect(); await Promise.all([a.p.req('queue', { mode: 'duel' }), b.p.req('queue', { mode: 'duel' })]); await until(() => a.p.view?.hand.length); await api('DELETE', '/me', undefined, a.token);
    await until(() => b.p.result(), 20_000, 'result'); expect((await api('GET', '/history', undefined, b.token)).d).toHaveLength(1); expect((await api('GET', '/me', undefined, b.token)).d.rating).toBe(1200); b.p.client.close();
  });
  it('walking out of a ranked match is a loss', async () => {
    const a = await signUp('Quit_a'), b = await signUp('Quit_b'); a.p.auto = false; await a.p.connect(); await b.p.connect(); await Promise.all([a.p.req('queue', { mode: 'duel' }), b.p.req('queue', { mode: 'duel' })]); await until(() => a.p.view?.hand.length); await a.p.req('leave', {}); await until(() => b.p.result());
    expect((await api('GET', '/me', undefined, a.token)).d.rating).toBeLessThan(1200); expect((await api('GET', '/history', undefined, a.token)).d[0]).toMatchObject({ forfeited: true, won: false }); a.p.client.close(); b.p.client.close();
  });
});

describe('challenges and tournaments', () => {
  it('counts challenge progress on the server and respects level locks', async () => {
    const a = await signUp('Chal_a'); await a.p.connect(); expect(await code(a.p.req('create', { challenge: 'uno-expert' }))).toBe('LOCKED'); let done = false;
    for (let i = 0; i < 25 && !done; i++) { const n = a.p.log.filter((m) => m.t === 'result').length; await a.p.req('create', { challenge: 'perfect-easy' }); await until(() => a.p.log.filter((m) => m.t === 'result').length > n); done = a.p.result()!.reward!.challenge!.completed; await a.p.req('leave', {}); }
    expect(done).toBe(true); const pr = (await api('GET', '/challenges', undefined, a.token)).d[0]; expect(pr).toMatchObject({ id: 'perfect-easy', progress: 1 }); expect(pr.completedAt).toBeTruthy(); expect((await api('GET', '/me', undefined, a.token)).d.career.challenges).toBe(1); a.p.client.close();
  }, 60_000);
  it('runs a public cup, stores it and pays ranking points', async () => {
    const ps = await Promise.all(['Cup_a', 'Cup_b', 'Cup_c', 'Cup_d'].map((n) => signUp(n))), [a] = ps as [Acc]; for (const x of ps) await x.p.connect(); const { id } = (await a.p.req('tCreate', { name: 'Lakeshore Cup', format: 'double', visibility: 'public', teamSize: 1, max: 8 })) as { id: string }; for (const x of ps) await x.p.req('tJoin', { id }); await a.p.req('tStart', { id });
    await until(() => a.p.tourneys.get(id)?.status === 'done', 60_000, 'cup'); await until(async () => true); await new Promise((r) => setTimeout(r, 300)); const list = (await api('GET', '/tournaments', undefined, a.token)).d; expect(list[0]).toMatchObject({ name: 'Lakeshore Cup' }); expect(list[0].winner).toMatch(/^Cup_/); expect(list[0].runnerUp).toMatch(/^Cup_/);
    const board = (await api('GET', '/leaderboard?kind=tournaments', undefined, a.token)).d; expect(board[0].value).toBe(100); expect(board).toHaveLength(4); expect((await api('GET', `/tournaments/${id}`, undefined, a.token)).d.bracket.done).toBe(true); for (const x of ps) x.p.client.close();
  }, 90_000);
});

describe('operations', () => {
  it('a server restart keeps the game going', async () => {
    const a = await signUp('Boot_a'), b = await signUp('Boot_b'); a.p.auto = b.p.auto = false; await a.p.connect(); await b.p.connect(); const { code: room } = (await a.p.req('create', {})) as { code: string }; await b.p.req('join', { code: room }); await b.p.req('ready', { ready: true }); await a.p.req('start', {}); await until(() => a.p.view?.hand.length);
    const hand = structuredClone(a.p.view!.hand), p = s.port; await s.stop(); a.p.view = null; s = await boot(p); await until(() => a.p.client.state === 'online' && b.p.client.state === 'online' && a.p.view, 15_000, 'reconnect'); expect(a.p.view!.hand).toEqual(hand);
    a.p.auto = b.p.auto = true; void a.p.act(); void b.p.act(); await until(() => a.p.result() && b.p.result(), 20_000, 'result'); a.p.client.close(); b.p.client.close();
  }, 60_000);
  it('carries 400 people at 100 tables', async () => {
    const guests = await Promise.all(Array.from({ length: 400 }, async (_, i) => { const g = (await api('POST', '/auth/guest', {}, '', `10.${1 + (i >> 4)}.0.${i % 16}`)).d; return online(g.me.id, g.token); }));
    // One address may hold at most 50 sockets, so the sockets go straight to the hub of this process.
    const { memoryDial } = await import('@yek/net'); for (const g of guests) (g.client as unknown as { o: { dial: unknown } }).o.dial = memoryDial(s.hub); for (const g of guests) await g.connect(); const t0 = Date.now(), lag: number[] = []; let beat = Date.now(); const m = setInterval(() => { lag.push(Date.now() - beat - 20); beat = Date.now(); }, 20);
    await Promise.all(Array.from({ length: 100 }, async (_, i) => { const four = guests.slice(i * 4, i * 4 + 4), { code: room } = (await four[0]!.req('create', {})) as { code: string }; for (const g of four.slice(1)) { await g.req('join', { code: room }); await g.req('ready', { ready: true }); } await four[0]!.req('start', {}); }));
    await until(() => guests.every((g) => g.result()), 90_000, 'all results'); clearInterval(m); const moves = guests.reduce((n, g) => n + (g.result()!.result.players.find((p) => p.pid === g.pid)?.stats.turns ?? 0), 0), secs = (Date.now() - t0) / 1000; lag.sort((x, y) => x - y);
    console.log(`100 tables: ${moves} turns in ${secs.toFixed(1)} s = ${Math.round(moves / secs)} turns/s, event-loop lag p95 ${lag[Math.floor(lag.length * 0.95)]} ms`); expect(guests.flatMap((g) => g.leaks)).toEqual([]); guests.forEach((g) => g.client.close());
  }, 120_000);
});
