import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { bridgeDial, Hub, lanCode, LanHost, parseLanCode, type LanBridge, type LanEvent } from '@yek/net';
import { join, Player, until } from '../../../packages/net/test/util.ts';
import { nodeBridge, rustBridge } from '../src/bridge.ts';

const root = process.env.CARGO_TARGET_DIR ?? 'native/lan-core/target', bin = process.env.LAN_BRIDGE ?? `${root}/release/lan-bridge`, haveRust = existsSync(bin);
// The Android relay, compiled by apps/mobile/relay-java/build.sh.
const java = process.env.JAVA_RELAY ?? '', haveJava = existsSync(`${java}/classes`); type Kind = 'rust' | 'node' | 'java';
const pace = { botMin: 0, botMax: 1, nextRound: 5, grace: 1500, empty: 5000, checkIn: 3000, autoStart: 5, ended: 5000 };
const bridges: (LanBridge & { kill?(): void })[] = []; const kill = async () => { for (const b of bridges.splice(0)) { await b.stopHost().catch(() => {}); b.kill?.(); } }; afterEach(kill);
const make = (kind: Kind) => { const b = kind === 'rust' ? rustBridge(bin) : kind === 'java' ? rustBridge('java', ['-Xmx96m', '-cp', `${java}/classes:${java}/jars/*`, 'com.yekarena.app.RelayMain']) : nodeBridge(); bridges.push(b); return b; };
const open = async (b: LanBridge, port = 7777) => { const hub = new Hub({ mode: 'lan', hostName: 'Test host', pace, rate: 1e6 }), host = new LanHost(hub, b, 'abc123', 'Test host'); const info = await host.start(port); return { hub, host, info }; };
const guest = (name: string, b: LanBridge, addr: string) => { const p = new Player(name, bridgeDial(b, `ws://${addr}`)); p.auto = true; return p; };

describe.each([['node', 'node'], ...(haveRust ? [['rust', 'rust'], ['rust', 'node'], ['node', 'rust']] : []), ...(haveJava ? [['java', 'java'], ['java', 'node'], ['node', 'java']] : []), ...(haveRust && haveJava ? [['java', 'rust'], ['rust', 'java']] : [])] as [Kind, Kind][])('host %s, guest %s', (h, g) => {
  it('plays a match over real sockets', async () => {
    const { hub, info } = await open(make(h)), addr = `127.0.0.1:${info.port}`, a = await guest('Ana', make(g), addr), b = guest('Ben', make(g), addr); await a.connect(); await b.connect();
    const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.result() && b.result(), 20_000, 'result');
    expect([...a.leaks, ...b.leaks]).toEqual([]); expect(a.result()!.reward).toBeNull(); a.client.close(); b.client.close(); hub.stop();
  });
  it('survives a dropped connection, and a restarted relay on the same port', async () => {
    const hostBridge = make(h), { hub, host, info } = await open(hostBridge, 7785), addr = `127.0.0.1:${info.port}`, gb = make(g), a = guest('Ana', gb, addr), b = guest('Ben', make(g), addr); a.auto = b.auto = false; await a.connect(); await b.connect();
    const { code } = (await a.req('create', {})) as { code: string }; await b.req('join', { code }); await b.req('ready', { ready: true }); await a.req('start', {}); await until(() => a.view?.hand.length); const hand = a.view!.hand.map((c) => c.id);
    await gb.close(1); await until(() => a.client.state === 'reconnecting'); await until(() => a.client.state === 'online', 8000, 'redial'); expect(a.view!.hand.map((c) => c.id)).toEqual(hand);
    await host.stop(); await until(() => a.client.state === 'reconnecting' && b.client.state === 'reconnecting', 5000, 'both lost'); const again = new LanHost(hub, hostBridge, 'abc123', 'Test host'); expect((await again.start(info.port)).port).toBe(info.port);
    await until(() => a.client.state === 'online' && b.client.state === 'online', 12_000, 'both back'); a.auto = b.auto = true; void a.act(); void b.act(); await until(() => a.result() && b.result(), 20_000, 'result'); a.client.close(); b.client.close(); hub.stop();
  });
});

const finders = [...(haveRust ? [['rust', 'rust']] : []), ...(haveJava ? [['java', 'java']] : []), ...(haveRust && haveJava ? [['java', 'rust'], ['rust', 'java']] : [])] as [Kind, Kind][];
describe.skipIf(!finders.length)('discovery', () => {
  it.each(finders)('a %s host announces a game to a %s guest, updates it and withdraws it', async (hk, gk) => {
    const seen = new Map<string, LanEvent & { ev: 'found' }>(), gone = new Set<string>(), g = make(gk); g.on((e) => { if (e.ev === 'found') { seen.set(e.id, e); gone.delete(e.id); } else if (e.ev === 'lost') gone.add(e.id); }); await g.startBrowse();
    const hb = make(hk), { hub, host, info } = await open(hb); expect(info.advertised).toBe(true);
    const mine = () => [...seen.values()].find((s) => s.meta.id === 'abc123'); await until(() => mine(), 25_000, 'found'); const f = mine()!; expect(f.name).toBe('Test host'); expect(f.port).toBe(info.port); expect(info.addresses).toContain(f.host);
    const p = guest('Ana', g, `${f.host}:${f.port}`); await p.connect(); await p.req('create', { config: { seats: 5 } }); await host.refresh(); await until(() => mine()?.meta.seats === '5' && mine()?.meta.players === '1', 10_000, 'update'); p.client.close(); hub.stop(); await host.stop(); await until(() => gone.has(f.id), 25_000, 'withdrawn'); // The Android library clears withdrawn games every ten seconds.
  });
  it.each(finders)('a second host on the same machine takes the next port (%s, %s)', async (a, b) => { const x = await open(make(a)), y = await open(make(b)); expect(y.info.port).toBe(x.info.port + 1); });
});

it('refuses an unreachable address quickly', async () => { const p = guest('Ana', make(haveRust ? 'rust' : 'node'), '127.0.0.1:7799'), t = Date.now(); await expect(p.connect()).rejects.toThrow(); expect(Date.now() - t).toBeLessThan(8000); });
it('every code decodes to the address it was made from', () => { for (const ip of ['192.168.0.1', '192.168.43.200', '10.4.200.9', '172.20.10.2']) expect(parseLanCode(lanCode(ip, 7779)!)).toEqual({ host: ip, port: 7779 }); });
void join;
