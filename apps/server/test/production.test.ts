// Runs the server the way it is deployed: the bundled file as its own process, settings from a .env file, and Redis when
// a redis-server is found (REDIS_SERVER, or on the PATH).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { webSocketDial } from '@yek/net';
import { Player, until } from '../../../packages/net/test/util.ts';

const root = join(import.meta.dirname, '../../..'), dir = mkdtempSync(join(tmpdir(), 'yek-prod-')), dbPort = 54335, redisPort = 54336, base = 'http://127.0.0.1:54334';
const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), user: 'yek', password: 'yek', port: dbPort, persistent: false, onLog: () => {}, onError: () => {} });
const redisBin = process.env.REDIS_SERVER ?? 'redis-server', hasRedis = spawnSync(redisBin, ['--version']).status === 0;
let redis: ChildProcess | null = null, server: ChildProcess, log = '';

const start = async () => {
  server = spawn(process.execPath, [join(root, 'apps/server/dist/server.js')], { cwd: dir, env: { PATH: process.env.PATH! }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout!.on('data', (d) => { log += d; }); server.stderr!.on('data', (d) => { log += d; });
  for (let i = 0; i < 100; i++) { const r = await fetch(`${base}/api/health`).catch(() => null); if (r?.ok) return (await r.json()) as { store: boolean; rooms: number }; await new Promise((k) => setTimeout(k, 100)); }
  throw new Error(`the server did not start:\n${log}`);
};
const stop = (signal: NodeJS.Signals) => new Promise<number | null>((ok) => { server.once('exit', ok); server.kill(signal); });
const post = async (path: string, body: object, forwarded: string) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': forwarded }, body: JSON.stringify(body) }); return { status: r.status, d: (await r.json()) as { token: string; me: { id: string } } }; };

beforeAll(async () => {
  const built = spawnSync('npm', ['run', 'build', '-w', '@yek/server'], { cwd: root, encoding: 'utf8' }); if (built.status) throw new Error(built.stderr);
  await pg.initialise(); await pg.start(); await pg.createDatabase('yek');
  if (hasRedis) redis = spawn(redisBin, ['--port', String(redisPort), '--save', '', '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
  writeFileSync(join(dir, '.env'), `DATABASE_URL=postgres://yek:yek@127.0.0.1:${dbPort}/yek\nPORT=54334\nTRUST_PROXY=1\nSTATIC_DIR=\n${hasRedis ? `REDIS_URL=redis://127.0.0.1:${redisPort}\n` : ''}`);
}, 90_000);
afterAll(async () => { server?.kill('SIGKILL'); redis?.kill(); await pg.stop(); rmSync(dir, { recursive: true, force: true }); });

describe(`the deployed server, ${hasRedis ? 'with' : 'without'} Redis`, () => {
  it('applies the migrations, and reports its health', async () => {
    expect(await start()).toMatchObject({ store: true, rooms: 0 }); expect(log).toContain('migrations applied: 001_init.sql');
  });
  it('counts attempts by the address the proxy saw, whatever the client claims', async () => {
    const tries: number[] = []; for (let i = 0; i < 22; i++) tries.push((await post('/api/auth/login', { username: `nobody${i}`, password: 'wrong password' }, `1.2.3.${i}, 9.9.9.9`)).status);
    expect(tries.slice(0, 20)).toEqual(Array(20).fill(401)); expect(tries.slice(20)).toEqual([429, 429]);
    expect((await post('/api/auth/login', { username: 'nobody', password: 'wrong password' }, '9.9.9.8')).status).toBe(401);
  });
  it('keeps a running match through a planned restart and through a crash', async () => {
    const people = await Promise.all(['5.5.5.1', '5.5.5.2'].map(async (ip) => {
      const g = (await post('/api/auth/guest', {}, ip)).d, p = new Player(g.me.id, webSocketDial(() => `${base.replace('http', 'ws')}/ws`, WebSocket as never));
      (p.client as unknown as { o: { hello: () => object } }).o.hello = () => ({ token: g.token }); p.auto = false; await p.connect(); return p;
    })), [a, b] = people as [Player, Player];
    const { code } = (await a.req('create', { config: { match: { rules: { turnSeconds: 0 } } } })) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view?.hand.length);
    const hand = structuredClone(a.view!.hand), back = async () => { a.view = null; await start(); await until(() => a.client.state === 'online' && b.client.state === 'online' && a.view, 20_000, 'reconnect'); expect(a.view!.hand).toEqual(hand); };
    expect(await stop('SIGTERM')).toBe(0); await back();
    await new Promise((k) => setTimeout(k, 2500)); await stop('SIGKILL'); await back();
    expect(log.match(/resumed 1 rooms/g)).toHaveLength(2); expect([...a.leaks, ...b.leaks]).toEqual([]);
    a.client.close(); b.client.close(); expect(await stop('SIGTERM')).toBe(0);
  }, 60_000);
});
