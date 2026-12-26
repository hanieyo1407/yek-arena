// The host without a screen, started the way a person would start it.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { bridgeDial, parseLanTarget } from '@yek/net';
import { Player, until } from '../../../packages/net/test/util.ts';
import { nodeBridge } from '../src/bridge.ts';

const root = join(import.meta.dirname, '../../..'), binary = process.env.LAN_BRIDGE ?? join(process.env.CARGO_TARGET_DIR ?? join(root, 'native/lan-core/target'), 'release/lan-bridge');
it.each([['with plain sockets', ''], ...(existsSync(binary) ? [['with the relay', binary]] : [])])('npm run lan %s: prints a code that works, plays, and stops cleanly on Ctrl+C', async (_, bridge) => {
  const p = spawn('npm', ['run', '--silent', 'lan'], { cwd: root, detached: true, env: { ...process.env, LAN_BRIDGE: bridge, HOST_NAME: 'Kitchen', LAN_PORT: '7788' } }); let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); const ended = new Promise<number | null>((ok) => p.on('exit', ok));
  try {
    await until(() => / {3}code \S+/.exec(out), 20_000, 'the code'); expect(out).toContain('"Kitchen" is hosting on port 7788');
    const at = parseLanTarget(/ {3}code (\S+)/.exec(out)![1]!)!; expect(at.port).toBe(7788);
    const make = (name: string) => { const g = new Player(name, bridgeDial(nodeBridge(), `ws://${at.host}:${at.port}`)); g.auto = false; return g; }, a = make('Ana'), b = make('Ben'); await a.connect(); await b.connect();
    const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => [a, b].every((p) => (p.view?.hand.length ?? 0) >= 7), 10_000, 'the deal'); // 9 cards after a Draw Two on top
    a.client.close(); b.client.close();
  } finally { process.kill(-p.pid!, 'SIGINT'); }
  await ended; expect(out).not.toMatch(/Error|EPIPE/);
});
