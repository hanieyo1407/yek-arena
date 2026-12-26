import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DICT } from '../src/lib/dict.ts';
import { texts } from './texts.ts';

const root = join(import.meta.dirname, '../../..'), at = (...p: string[]) => join(root, ...p), read = (...p: string[]) => readFileSync(at(...p), 'utf8');
/** Every file under a folder that players or their systems can read a text from. */
const files = (dir: string): string[] => readdirSync(at(dir), { withFileTypes: true }).flatMap((f) => f.isDirectory() ? files(join(dir, f.name)) : /\.(tsx?|html|css|txt|json|webmanifest|xml|plist|swift|java|rs|toml|gradle|yml)$/.test(f.name) ? [join(dir, f.name)] : []);
/** Width and height of a PNG file. */
const png = (path: string) => { const b = readFileSync(path); expect(b.subarray(1, 4).toString()).toBe('PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

const NAME = 'YEK! Arena', TAGLINE = 'The Next Move Is Yours.';
describe('the brand', () => {
  it('never shows the old name', () => {
    const shown = [...texts(), ...Object.values(DICT).flatMap((d) => Object.values(d))]; expect(shown.length).toBeGreaterThan(1500);
    expect(shown.filter((x) => /\buno\b/i.test(x))).toEqual([]);
    // Names that systems show or address: titles, ids, link schemes, installers, notifications.
    const old = /UNO ?ARENA|unoarena|uno-arena|UnoLan|@uno\//i, where = ['apps/client/src', 'apps/client/public', 'apps/desktop/src-tauri/src', 'apps/mobile/android/app/src/main/java', 'apps/mobile/android/app/src/main/res', 'packages', 'native/lan-core/src', '.github'].flatMap((d) => files(d)).filter((f) => !f.includes('node_modules'));
    // The desktop app names the old data folder once, to take over what it holds.
    expect(where.filter((f) => old.test(read(f)) && !f.endsWith('src-tauri/src/adopt.rs'))).toEqual([]);
    for (const f of ['apps/client/index.html', 'apps/mobile/capacitor.config.json', 'apps/desktop/src-tauri/tauri.conf.json', 'apps/mobile/ios/App/App/Info.plist', 'apps/mobile/android/app/src/main/AndroidManifest.xml', 'package.json', 'Dockerfile', 'docker-compose.yml']) expect(read(f), f).not.toMatch(old);
  });
  it('names the app the same everywhere', () => {
    const manifest = JSON.parse(read('apps/client/public/manifest.webmanifest')), tauri = JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json')), cap = JSON.parse(read('apps/mobile/capacitor.config.json'));
    expect([manifest.name, manifest.short_name, tauri.productName, tauri.app.windows[0].title, cap.appName]).toEqual(Array(5).fill(NAME));
    expect(read('apps/client/index.html')).toContain(`<title>${NAME}</title>`); expect(read('apps/mobile/ios/App/App/Info.plist')).toMatch(/CFBundleDisplayName<\/key>\s*<string>YEK! Arena</); expect(read('apps/mobile/android/app/src/main/res/values/strings.xml')).toContain(`name="app_name" translatable="false">${NAME}<`);
    for (const x of [manifest.description, read('apps/client/index.html'), tauri.bundle.longDescription, read('README.md')]) expect(x).toContain(TAGLINE);
    expect(texts()).toContain(TAGLINE);
  });
  it('uses the charcoal of the logo behind every start', () => {
    const manifest = JSON.parse(read('apps/client/public/manifest.webmanifest')), cap = JSON.parse(read('apps/mobile/capacitor.config.json'));
    expect([manifest.background_color, manifest.theme_color, cap.backgroundColor]).toEqual(Array(3).fill('#141416')); expect(read('apps/client/index.html')).toContain('name="theme-color" content="#141416"'); expect(read('apps/mobile/android/app/src/main/res/values/ic_launcher_background.xml')).toContain('"colorPrimary">#141416<'); expect(read('apps/client/src/styles.css')).toContain('--stage: #141416');
  });
  it('has every picture that the app, the page and the packages refer to, in its stated size', () => {
    const pub = 'apps/client/public', manifest = JSON.parse(read(pub, 'manifest.webmanifest')) as { icons: { src: string; sizes: string }[] };
    for (const i of manifest.icons) expect(png(at(pub, i.src)).join('x'), i.src).toBe(i.sizes);
    for (const [, src] of read('apps/client/index.html').matchAll(/(?:href|content)="\.\/([\w-]+\.png)"/g)) expect(statSync(at(pub, src!)).size).toBeGreaterThan(300);
    const tauri = JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json')), b = tauri.bundle, dir = 'apps/desktop/src-tauri';
    for (const f of [...b.icon, b.windows.nsis.headerImage, b.windows.nsis.sidebarImage, b.windows.nsis.installerIcon, b.windows.wix.bannerPath, b.windows.wix.dialogImagePath, b.macOS.dmg.background]) expect(statSync(at(dir, f)).size, f).toBeGreaterThan(300);
    for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) for (const f of [`mipmap-${d}/ic_launcher.png`, `mipmap-${d}/ic_launcher_foreground.png`, `drawable-${d}/ic_stat_yek.png`]) png(at('apps/mobile/android/app/src/main/res', f));
    expect(png(at('apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'))).toEqual([1024, 1024]);
  });
  it('keeps the proportions of the supplied logo', () => {
    const art = 'apps/client/src/assets'; expect(png(at(art, 'emblem.png'))).toEqual([498, 562]); expect(png(at(art, 'logo.png'))).toEqual([977, 776]);
    const src = read('apps/client/src/ui/logo.tsx'); expect(src).toContain('(width * 776) / 977'); expect(src).toContain('(size * 498) / 562');
  });
});

/** Enough of the browser's storage for a player who comes from the older copy. */
class Box { m = new Map<string, string>(); get length() { return this.m.size; } key(i: number) { return [...this.m.keys()][i] ?? null; } getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } clear() { this.m.clear(); } }
describe('saves from before the new name', () => {
  beforeEach(() => vi.resetModules());
  const start = async (saved: Record<string, unknown>) => { const box = new Box(); for (const [k, v] of Object.entries(saved)) box.setItem(k, JSON.stringify(v)); vi.stubGlobal('localStorage', box); const store = await import('../src/lib/store.ts'); return { box, load: store.load, adopt: () => store.adoptOldSaves(box as unknown as Storage) }; };
  it('move over completely and only once', async () => {
    const profile = { name: 'Mara', career: { xp: 4200 } }, { box, load, adopt } = await start({ 'uno:profile': profile, 'uno:session': { token: 'abc' }, other: 1 });
    expect(load('profile', null)).toEqual(profile); expect(load('session', null)).toEqual({ token: 'abc' }); expect([...box.m.keys()].sort()).toEqual(['other', 'yek:profile', 'yek:session']);
    box.setItem('yek:profile', '{"name":"New"}'); box.setItem('uno:profile', '{"name":"Old"}'); adopt(); expect(load('profile', null)).toEqual({ name: 'New' });
  });
  it('get the new look unless the player had chosen another one', async () => {
    expect((await start({ 'uno:settings': { dark: false, table: 'felt', music: true, largeText: true } })).load('settings', {})).toEqual({ music: true, largeText: true }); vi.resetModules();
    expect((await start({ 'uno:settings': { dark: true, table: 'claret' } })).load('settings', {})).toEqual({ dark: true, table: 'claret' });
  });
  it('survive a full storage', async () => {
    const { box, adopt } = await start({}); box.setItem('uno:profile', '{"name":"Mara"}'); const set = box.setItem; box.setItem = () => { throw new Error('full'); }; expect(adopt).toThrow('full'); expect(box.getItem('uno:profile')).toBe('{"name":"Mara"}'); box.setItem = set; adopt(); expect(box.getItem('yek:profile')).toBe('{"name":"Mara"}');
  });
});
