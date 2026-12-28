import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { check, glibcOf, machinesOf, peSigned } from '../release/inspect.ts';
import { changes, missing, notes, type Packed } from '../release/notes.ts';
import { fileName, ofFormat, TARGETS, type Format, type TargetId } from '../release/targets.ts';
import { problems, setVersion } from '../release/version.ts';

const root = join(import.meta.dirname, '../..'), read = (f: string) => readFileSync(join(root, f), 'utf8'), tmp = mkdtempSync(join(tmpdir(), 'yek-release-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const all = (Object.keys(TARGETS) as TargetId[]).flatMap((id) => TARGETS[id].formats.map((format) => [id, format] as [TargetId, Format]));

// Headers of programs as the systems define them, with nothing behind them but zeros.
const elf = (machine: number, size = 128) => { const b = Buffer.alloc(size); b.writeUInt32BE(0x7f454c46, 0); b[4] = 2; b[5] = 1; b.writeUInt16LE(machine, 18); return b; };
const pe = (machine: number, signature = 0) => { const b = Buffer.alloc(512); b.write('MZ', 0); b.writeUInt32LE(128, 60); b.write('PE\0\0', 128); b.writeUInt16LE(machine, 132); b.writeUInt16LE(0x20b, 152); b.writeUInt32LE(signature, 152 + 112 + 36); return b; };
const mach = (cpu: number) => { const b = Buffer.alloc(128); b.writeUInt32LE(0xfeedfacf, 0); b.writeUInt32LE(cpu, 4); return b; };
const fat = (...cpus: number[]) => { const b = Buffer.alloc(256); b.writeUInt32BE(0xcafebabe, 0); b.writeUInt32BE(cpus.length, 4); cpus.forEach((c, i) => b.writeUInt32BE(c, 8 + i * 20)); return b; };

describe('the names of the files', () => {
  it('say version, system and architecture', () => {
    expect(all.map(([id, f]) => fileName('1.0.0', id, f))).toEqual(['YEK-Arena-1.0.0-Windows-x64.exe', 'YEK-Arena-1.0.0-Windows-x64.msi', 'YEK-Arena-1.0.0-Windows-ARM64.exe', 'YEK-Arena-1.0.0-Windows-ARM64.msi', 'YEK-Arena-1.0.0-Linux-x86_64.AppImage', 'YEK-Arena-1.0.0-Linux-x86_64.deb', 'YEK-Arena-1.0.0-Linux-x86_64.rpm', 'YEK-Arena-1.0.0-Linux-aarch64.AppImage', 'YEK-Arena-1.0.0-Linux-aarch64.deb', 'YEK-Arena-1.0.0-Linux-aarch64.rpm', 'YEK-Arena-1.0.0-macOS-AppleSilicon.dmg', 'YEK-Arena-1.0.0-macOS-Intel.dmg', 'YEK-Arena-1.0.0-macOS-Universal.dmg', 'YEK-Arena-1.0.0-Android-Universal.apk', 'YEK-Arena-1.0.0-Android-Universal.aab']);
    expect(all.map(([id, f]) => fileName('1.0.0', id, f)).join()).not.toMatch(/amd/i);
  });
  it('show when an Android package cannot be given to players', () => { expect(fileName('1.0.0', 'android', 'apk', 'debug')).toBe('YEK-Arena-1.0.0-Android-Universal-debug.apk'); expect(fileName('1.0.0', 'android', 'aab', 'none')).toBe('YEK-Arena-1.0.0-Android-Universal-unsigned.aab'); });
  it('refuse other versions and formats', () => { for (const v of ['1.0', 'v1.0.0', '1.0.0-beta', '1.0.0-99', '1.100.0']) expect(() => fileName(v, 'windows-x64', 'exe'), v).toThrow('not a version'); expect(() => fileName('1.0.0', 'windows-x64', 'dmg')).toThrow('has no .dmg'); });
  it('ignore the linuxdeploy tools when finding the app image', () => {
    const bundle = ['bundle/appimage/YEK! Arena_1.0.0_amd64.AppImage', 'bundle/appimage/linuxdeploy-x86_64.AppImage', 'bundle/appimage/linuxdeploy-plugin-appimage-x86_64.AppImage', 'bundle/deb/yek-arena_1.0.0_amd64.deb', 'linuxdeploy-x86_64.AppImage'];
    expect(ofFormat(bundle, 'AppImage')).toEqual(['bundle/appimage/YEK! Arena_1.0.0_amd64.AppImage']);
    expect(ofFormat(bundle, 'deb')).toEqual(['bundle/deb/yek-arena_1.0.0_amd64.deb']);
  });
});

describe('the architecture of a program', () => {
  it('is read from its header on every system', () => {
    expect([elf(0x3e), elf(0xb7), pe(0x8664), pe(0xaa64), pe(0x14c), mach(0x01000007), mach(0x0100000c)].map(machinesOf)).toEqual([['x64'], ['arm64'], ['x64'], ['arm64'], ['x86'], ['x64'], ['arm64']]); expect(machinesOf(fat(0x01000007, 0x0100000c))).toEqual(['arm64', 'x64']);
    expect([elf(0xf3), Buffer.from('#!/bin/sh\n'.padEnd(80)), Buffer.alloc(4)].map(machinesOf)).toEqual([null, null, null]); const java = Buffer.alloc(128); java.writeUInt32BE(0xcafebabe, 0); java.writeUInt32BE(65, 4); expect(machinesOf(java)).toBeNull();
    const own = { x64: 'x64', arm64: 'arm64' }[process.arch as string]; if (own) expect(machinesOf(readFileSync(process.execPath))).toEqual([own]);
  });
  it('comes with signature and glibc', () => { expect([peSigned(pe(0x8664)), peSigned(pe(0x8664, 9000))]).toEqual([false, true]); expect(glibcOf(Buffer.from('..GLIBC_2.4..GLIBC_2.35\0GLIBC_2.17'))).toBe('2.35'); expect(glibcOf(Buffer.from('none'))).toBeUndefined(); });
  it('must agree with what a package says', () => {
    let tool = true; try { execFileSync('dpkg-deb', ['--version'], { stdio: 'ignore' }); } catch { tool = false; } if (!tool) return;
    const deb = (arch: string, machine: number, version = '1.0.0') => { const d = join(tmp, `${arch}-${machine}-${version}`); mkdirSync(join(d, 'DEBIAN'), { recursive: true }); mkdirSync(join(d, 'usr/bin'), { recursive: true }); writeFileSync(join(d, 'DEBIAN/control'), `Package: yek-arena\nVersion: ${version}\nArchitecture: ${arch}\nMaintainer: test\nDescription: test\n`); writeFileSync(join(d, 'usr/bin/yek-arena'), elf(machine, 1 << 21)); execFileSync('dpkg-deb', ['--root-owner-group', '-b', d, `${d}.deb`], { stdio: 'ignore' }); return `${d}.deb`; };
    expect(check(deb('amd64', 0x3e), 'deb', TARGETS['linux-x64'], '1.0.0').machines).toEqual(['x64']); expect(check(deb('arm64', 0xb7), 'deb', TARGETS['linux-arm64'], '1.0.0').machines).toEqual(['arm64']);
    expect(() => check(deb('arm64', 0x3e), 'deb', TARGETS['linux-arm64'], '1.0.0')).toThrow('the package says arm64, but the program in it is x64'); expect(() => check(deb('amd64', 0x3e), 'deb', TARGETS['linux-arm64'], '1.0.0')).toThrow('is for x64, not for arm64'); expect(() => check(deb('amd64', 0x3e, '0.9.0'), 'deb', TARGETS['linux-x64'], '1.0.0')).toThrow('is version 0.9.0, not 1.0.0');
    const junk = join(tmp, 'junk.rpm'); writeFileSync(junk, Buffer.alloc(500)); expect(() => check(junk, 'rpm', TARGETS['linux-x64'], '1.0.0')).toThrow('not an .rpm file');
  });
});

const log = '# Changelog\n\n## 1.1.0\n\n- Second\n\n## 1.0.0\n\n- First\n', pack = (target: TargetId, format: Format, signature: Packed['facts']['signature'] = 'none'): Packed => ({ target, format, file: fileName('1.0.0', target, format, signature), size: 5e6, sha256: 'a'.repeat(64), facts: { machines: [...TARGETS[target].machines], signature, glibc: '2.35' } });
describe('the release notes', () => {
  it('take the section of the version', () => { expect(changes(log, '1.0.0')).toBe('- First'); expect(changes(log, '1.1.0')).toBe('- Second'); expect(() => changes(log, '1.2.0')).toThrow('no section'); expect(() => changes('## 1.0.0\n\n## 0.9.0\n\n- x', '1.0.0')).toThrow('empty'); });
  it('list every file and leave nothing out silently', () => {
    const full = all.map(([id, f]) => pack(id, f, id === 'android' ? 'signed' : id.startsWith('mac') ? 'adhoc' : 'none')), text = notes('1.0.0', full, log); expect(missing(full)).toEqual([]); for (const f of full) expect(text).toContain(`\`${f.file}\``); expect(text).toContain('- First'); expect(text).toContain('not signed'); expect(text).not.toContain('Not in this release');
    const part = full.filter((f) => f.target !== 'windows-arm64').map((f) => f.target === 'android' ? pack('android', f.format, 'debug') : f), less = notes('1.0.0', part, log); expect(missing(part).map((m) => `${m.target} ${m.format}`)).toEqual(['windows-arm64 exe', 'windows-arm64 msi', 'android apk', 'android aab']);
    expect(less).toContain('## Not in this release'); expect(less).toContain('Windows 11 on ARM, `.exe`: was not built'); expect(less).toContain('no signing key for Android'); expect(less).not.toContain('-debug.apk');
  });
  it('link into the project from the release page', () => { const real = read('CHANGELOG.md'); expect(notes('1.0.0', [], real, 'https://github.com/a/b')).toContain('](https://github.com/a/b/blob/v1.0.0/docs/DEPLOY.md)'); expect(notes('1.0.0', [], real)).toContain('](docs/DEPLOY.md)'); });
  it('claim a signature only where one was found', () => { const text = notes('1.0.0', [pack('windows-x64', 'exe', 'signed'), pack('macos-arm64', 'dmg', 'notarized')], log); expect(text).toContain('Signed and notarised by Apple'); expect(text).not.toContain('Run anyway'); expect(text).not.toContain('Open Anyway'); });
});

describe('the version', () => {
  it('is the same everywhere, and has an entry in the changelog', () => expect(problems(root)).toEqual([]));
  it('is refused when tag or files disagree', () => { const v = (JSON.parse(read('package.json')) as { version: string }).version; expect(problems(root, `v${v}`)).toEqual([]); expect(problems(root, 'v9.9.9')).toEqual([`the tag is v9.9.9, but package.json says ${v}, which needs v${v}`]); });
  it('changes in every place at once', () => {
    const copy = join(tmp, 'project'), parts = ['packages/engine', 'packages/net', 'apps/client', 'apps/server', 'apps/lan-host', 'apps/mobile', 'apps/desktop', 'apps/site'];
    for (const f of ['package.json', 'package-lock.json', 'CHANGELOG.md', 'native/lan-core/Cargo.toml', 'native/lan-core/Cargo.lock', 'apps/desktop/src-tauri/Cargo.toml', 'apps/desktop/src-tauri/Cargo.lock', 'apps/mobile/ios/App/App.xcodeproj/project.pbxproj', ...parts.map((p) => `${p}/package.json`)]) cpSync(join(root, f), join(copy, f));
    setVersion(copy, '2.3.4-5'); expect(readFileSync(join(copy, 'apps/server/package.json'), 'utf8')).toContain('"@yek/engine": "2.3.4-5"'); expect(problems(copy)).toEqual(['CHANGELOG.md has no section "## 2.3.4-5"']); expect(readFileSync(join(copy, 'apps/mobile/ios/App/App.xcodeproj/project.pbxproj'), 'utf8')).toContain('MARKETING_VERSION = 2.3.4;'); expect(() => setVersion(copy, '2.3')).toThrow('not a version');
  });
});

describe('the workflow', () => {
  const flow = read('.github/workflows/release.yml');
  it('builds every target of the list, and only those', () => { const built = [...flow.matchAll(/{ target: ([a-z0-9-]+)/g)].map((m) => m[1]!); expect([...new Set([...built, ...(flow.includes('pack android ') ? ['android'] : [])])].sort()).toEqual(Object.keys(TARGETS).sort()); });
  it('starts for version tags and holds no secret itself', () => { expect(flow).toMatch(/tags: \[["']v\*["']\]/); expect(flow).not.toMatch(/(password|token|key)\s*[:=]\s*["']?[A-Za-z0-9+/]{16,}/i); for (const m of flow.matchAll(/secrets\.(\w+)/g)) if (m[1] !== 'GITHUB_TOKEN') expect(read('docs/RELEASE.md'), m[1]).toContain(`\`${m[1]}\``); });
  it('installs the .msi per-machine into Program Files, waits for the installer and logs it', () => { expect(flow).toContain('ALLUSERS=1'); expect(flow).toContain('INSTALLDIR='); expect(flow).toContain('/l*v'); expect(flow).toContain('msi.log'); expect(flow).toContain('$env:LOCALAPPDATA'); expect(flow).toMatch(/Get-Process msiexec/); expect(flow).toContain('/DELETEAPPDATA'); expect(flow).toContain('_?='); expect(flow).toContain('value 3'); });
  it('turns off Spotlight and retries the macOS DMG build on Resource busy', () => { expect(flow).toContain('mdutil -i off'); expect(flow).toContain('Resource busy'); expect(flow).toMatch(/for attempt in 1 2 3/); });
  it('frees disk space and uses a small emulator disk in android-start', () => { expect(flow).toContain('disk-size: 2048M'); expect(flow).toContain('/usr/share/dotnet'); expect(flow).toContain('/opt/hostedtoolcache/CodeQL'); expect(flow).toMatch(/df -h \//); });
  it('names files in the documents that this list knows', () => { const known = new Set(all.map(([id, f]) => fileName('1.0.0', id, f))); for (const d of ['README.md', 'docs/INSTALL.md', 'docs/PLATFORMS.md', 'docs/RELEASE.md']) { expect(existsSync(join(root, d)), d).toBe(true); for (const [f] of read(d).matchAll(/YEK-Arena-1\.0\.0-[\w-]+\.(?:exe|msi|AppImage|deb|rpm|dmg|apk|aab)/g)) expect([...known, 'YEK-Arena-1.0.0-Android-Universal-debug.apk'], `${d}: ${f}`).toContain(f); } });
});
