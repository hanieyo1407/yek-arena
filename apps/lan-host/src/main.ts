// A LAN host without a screen, for a laptop or a small board that stays on while phones come and go.
// HOST_NAME, LAN_PORT and LAN_BRIDGE (path of the relay program, empty for none) change the defaults.
import { existsSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Hub, lanCode, LanHost } from '@yek/net';
import { nodeBridge, rustBridge } from './bridge.ts';

const name = process.env.HOST_NAME ?? hostname(), port = Number(process.env.LAN_PORT ?? 7777), root = process.env.CARGO_TARGET_DIR ?? join(import.meta.dirname, '../../../native/lan-core/target');
const binary = process.env.LAN_BRIDGE ?? ['release', 'debug'].map((d) => join(root, d, process.platform === 'win32' ? 'lan-bridge.exe' : 'lan-bridge')).find(existsSync);
const hub: Hub = new Hub({ mode: 'lan', hostName: name, onChange: () => void host.refresh() }), host: LanHost = new LanHost(hub, binary ? rustBridge(binary) : nodeBridge(), randomBytes(6).toString('hex'), name);
const info = await host.start(port).catch((e: Error) => { console.error(e.message); process.exit(1); });
console.log(`"${name}" is hosting on port ${info.port}. ${info.advertised ? 'Nearby devices find it by themselves.' : 'Automatic discovery is not available here: join with a code or address.'}`);
for (const a of info.addresses) console.log(`  ${a}:${info.port}   code ${lanCode(a, info.port) ?? 'none for this address'}`);
let ending = false;
const stop = () => { if (ending) return; ending = true; hub.stop(); void host.stop().catch(() => {}).then(() => process.exit(0)); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
