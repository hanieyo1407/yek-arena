import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ABIS, type Format, type Machine, type Signature, type Target } from './targets.ts';

/** What a finished package turned out to be. Everything here is read from the file itself, never from its name. */
export interface Facts { machines: Machine[]; signature: Signature; version?: string; /** The oldest glibc the Linux program runs with. */ glibc?: string; /** Android: the kinds of phone with code of their own, empty if there is none. */ abis?: string[] }

const ELF: Record<number, Machine> = { 0x3e: 'x64', 0xb7: 'arm64', 3: 'x86', 0x28: 'arm' }, PE: Record<number, Machine> = { 0x8664: 'x64', 0xaa64: 'arm64', 0x14c: 'x86', 0x1c4: 'arm' }, MACH: Record<number, Machine> = { 0x01000007: 'x64', 0x0100000c: 'arm64', 7: 'x86', 12: 'arm' };
/** The processors a program is compiled for, from its header. Null if it is no program, or one for a processor we do not know. */
export function machinesOf(b: Buffer): Machine[] | null {
  const known = (m: (Machine | undefined)[]) => m.length && m.every(Boolean) ? [...new Set(m as Machine[])].sort() : null;
  if (b.length < 64) return null;
  if (b.readUInt32BE(0) === 0x7f454c46) return known([ELF[b.readUInt16LE(18)]]);
  if (b.readUInt16BE(0) === 0x4d5a) { const at = b.readUInt32LE(60); return at + 6 <= b.length && b.readUInt32BE(at) === 0x50450000 ? known([PE[b.readUInt16LE(at + 4)]]) : null; }
  if (b.readUInt32LE(0) === 0xfeedfacf || b.readUInt32LE(0) === 0xfeedface) return known([MACH[b.readUInt32LE(4)]]);
  // Several programs in one file. Java classes start with the same four bytes, but continue with a version far above any number of processors.
  if (b.readUInt32BE(0) === 0xcafebabe) { const n = b.readUInt32BE(4); return n > 0 && n < 9 && 8 + n * 20 <= b.length ? known(Array.from({ length: n }, (_, i) => MACH[b.readUInt32BE(8 + i * 20)])) : null; }
  return null;
}
/** Whether a Windows program carries a signature. Whether it is valid is for Windows to say; the workflow asks it. */
export function peSigned(b: Buffer) {
  const at = b.readUInt32LE(60) + 24, wide = b.readUInt16LE(at) === 0x20b, entry = at + (wide ? 112 : 96) + 4 * 8; return entry + 8 <= b.length && b.readUInt32LE(entry + 4) > 0;
}
/** The newest glibc that a Linux program asks for, which is the oldest one it runs with. */
export function glibcOf(b: Buffer) { let max = 0; for (const m of b.toString('latin1').matchAll(/GLIBC_2\.(\d+)/g)) max = Math.max(max, Number(m[1])); return max ? `2.${max}` : undefined; }

/** The entries of a header in an .rpm file, and where the next part starts. */
function rpmHeader(b: Buffer, at: number) {
  if (b.readUInt32BE(at) !== 0x8eade801) throw new Error('damaged .rpm header');
  const n = b.readUInt32BE(at + 8), size = b.readUInt32BE(at + 12), store = at + 16 + n * 16, text = new Map<number, string>();
  for (let i = 0; i < n; i++) { const e = at + 16 + i * 16; if (b.readUInt32BE(e + 4) === 6) { const s = store + b.readUInt32BE(e + 8); text.set(b.readUInt32BE(e), b.toString('utf8', s, b.indexOf(0, s))); } }
  return { text, end: store + size };
}
/** Reads an .rpm without the rpm tools, which the machines that build it do not have. */
function openRpm(b: Buffer) {
  if (b.readUInt32BE(0) !== 0xedabeedb) throw new Error('not an .rpm file');
  const sig = rpmHeader(b, 96), main = rpmHeader(b, Math.ceil(sig.end / 8) * 8), tag = (n: number) => main.text.get(n) ?? ''; const packed = b.subarray(main.end);
  if (packed.readUInt16BE(0) !== 0x1f8b) throw new Error(`the .rpm is packed with ${tag(1125)}, and only gzip can be opened here`);
  const c = gunzipSync(packed), files: Buffer[] = [];
  for (let at = 0; c.toString('latin1', at, at + 6) === '070701';) {
    const hex = (o: number) => parseInt(c.toString('latin1', at + o, at + o + 8), 16), size = hex(54), start = Math.ceil((at + 110 + hex(94)) / 4) * 4;
    if (c.toString('utf8', at + 110, at + 110 + hex(94) - 1) === 'TRAILER!!!') break; if (size) files.push(c.subarray(start, start + size)); at = Math.ceil((start + size) / 4) * 4;
  }
  return { arch: tag(1022), version: tag(1001), files };
}

const run = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? walk(join(dir, f.name)) : f.isFile() ? [join(dir, f.name)] : []);
/** The game among the files of a package: by far the largest program in it. Everything else is a helper of the installer. */
function program(files: Buffer[]) { const all = files.filter((f) => machinesOf(f)).sort((a, b) => b.length - a.length); if (!all[0] || all[0].length < 1 << 20) throw new Error('there is no program in the package'); return all[0]; }
const programIn = (dir: string) => program(walk(dir).map((f) => readFileSync(f)));

/** Opens a package and says what is in it. Needs dpkg-deb, 7z, hdiutil or unzip, depending on the format; machines that build a format have what opens it. */
export function inspect(file: string, format: Format): Facts {
  const path = resolve(file), tmp = mkdtempSync(join(tmpdir(), 'yek-open-'));
  try {
    switch (format) {
      case 'deb': {
        const field = (n: string) => run('dpkg-deb', ['-f', path, n]).trim(), arch = ({ amd64: 'x64', arm64: 'arm64' } as Record<string, Machine>)[field('Architecture')]; run('dpkg-deb', ['-x', path, tmp]);
        const p = programIn(tmp); agree(arch, machinesOf(p)!); return { machines: machinesOf(p)!, signature: 'none', version: field('Version'), glibc: glibcOf(p) };
      }
      case 'rpm': { const r = openRpm(readFileSync(path)), p = program(r.files); agree(({ x86_64: 'x64', aarch64: 'arm64' } as Record<string, Machine>)[r.arch], machinesOf(p)!); return { machines: machinesOf(p)!, signature: 'none', version: r.version, glibc: glibcOf(p) }; }
      case 'AppImage': {
        const b = readFileSync(path); if (b.toString('latin1', 8, 11) !== 'AI\x02') throw new Error('not an AppImage'); chmodSync(path, 0o755);
        run(path, ['--appimage-extract'], tmp); const p = programIn(join(tmp, 'squashfs-root/usr/bin')); agree(machinesOf(b)?.[0], machinesOf(p)!); return { machines: machinesOf(p)!, signature: 'none', glibc: glibcOf(p) };
      }
      case 'exe': case 'msi': {
        // The setup program itself is always a 32-bit one, on every kind of Windows. What counts is the game it installs.
        const b = readFileSync(path); run('7z', ['t', path]); run('7z', ['x', '-y', `-o${tmp}`, path]);
        return { machines: machinesOf(programIn(tmp))!, signature: (format === 'exe' ? peSigned(b) : b.includes(Buffer.from('\x05DigitalSignature', 'utf16le'))) ? 'signed' : 'none' };
      }
      case 'dmg': {
        run('hdiutil', ['verify', path]); run('hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', tmp, path]);
        try {
          const app = join(tmp, readdirSync(tmp).find((f) => f.endsWith('.app')) ?? 'missing.app'), machines = machinesOf(programIn(join(app, 'Contents/MacOS')))!; run('codesign', ['--verify', '--deep', '--strict', app]);
          const who = execFileSync('sh', ['-c', 'codesign -dv --verbose=2 "$0" 2>&1', app], { encoding: 'utf8' }); let signature: Signature = who.includes('Authority=Developer ID Application') ? 'signed' : 'adhoc';
          if (signature === 'signed') try { run('xcrun', ['stapler', 'validate', app]); signature = 'notarized'; } catch { /* signed only */ }
          return { machines, signature, version: run('/usr/libexec/PlistBuddy', ['-c', 'Print CFBundleShortVersionString', join(app, 'Contents/Info.plist')]).trim() };
        } finally { run('hdiutil', ['detach', '-force', tmp]); }
      }
      case 'apk': case 'aab': {
        run('unzip', ['-tq', path]); const names = run('unzip', ['-Z1', path]).split('\n'), abis = [...new Set(names.map((n) => /^(?:base\/)?lib\/([^/]+)\/.+\.so$/.exec(n)?.[1]).filter((x): x is string => !!x))].sort();
        const missing = abis.length ? ABIS.filter((a) => !abis.includes(a)) : []; if (missing.length) throw new Error(`has compiled code for ${abis.join(', ')} but not for ${missing.join(', ')}`);
        if (!names.some((n) => /(^|\/)assets\/public\/index\.html$/.test(n)) || !names.some((n) => /(^|\/)classes\.dex$/.test(n))) throw new Error('the game is not in the package');
        return { machines: [], signature: androidSignature(path, format, names), abis };
      }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
function agree(stated: Machine | undefined, found: Machine[]) { if (!stated || found.length !== 1 || found[0] !== stated) throw new Error(`the package says ${stated ?? 'an unknown architecture'}, but the program in it is ${found.join(' and ')}`); }
function androidSignature(path: string, format: Format, names: string[]): Signature {
  let who = '';
  if (format === 'apk') {
    const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? '', dir = join(sdk, 'build-tools'), v = sdk && existsSync(dir) ? readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop() : undefined;
    if (!v) throw new Error('ANDROID_HOME has to point to an Android SDK with build tools, to check the signature'); const win = process.platform === 'win32';
    try { who = execFileSync(join(dir, v, `apksigner${win ? '.bat' : ''}`), ['verify', '--print-certs', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: win }); } catch { return 'none'; }
  } else { const cert = names.find((n) => /^META-INF\/[^/]+\.(RSA|EC|DSA)$/.test(n)); if (!cert) return 'none'; run('jarsigner', ['-verify', path]); who = run('keytool', ['-printcert', '-jarfile', path]); }
  return /CN=Android Debug/.test(who) ? 'debug' : 'signed';
}

/** Refuses a package that is not what its name is going to say. */
export function check(file: string, format: Format, t: Target, version: string): Facts {
  let f: Facts; try { f = inspect(file, format); } catch (e) { const x = e as Error & { stderr?: string }; throw new Error(`${basename(file)}: ${(x.stderr || x.message).trim()}`, { cause: e }); }
  const want = [...t.machines].sort().join(), got = [...f.machines].sort().join(); if (want !== got) throw new Error(`${basename(file)} is for ${got || 'no processor'}, not for ${want}`);
  // Formats write the number of a trial version in different ways, so only 1.2.3 is compared.
  const base = (v: string) => /^\d+\.\d+\.\d+/.exec(v)?.[0]; if (f.version && base(f.version) !== base(version)) throw new Error(`${basename(file)} is version ${f.version}, not ${version}`); return f;
}
