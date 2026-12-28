// The one list of builds, file names and versions. The release tools, the workflow and this page all follow it.
import { ABIS, fileName, isTrial, TARGETS, VERSION, type Format, type Signature, type TargetId } from '@yek/release-targets';
/** True when a file name is one the release tools give for that version, build and format. */
export const isReleaseFile = (name: string, version: string, id: TargetId, format: Format) => name === fileName(version, id, format, 'signed');
export type { TargetId, Format };

/** The same calculation works in the browser, when the site is built and in the tests: node:test cannot load .ts files below node 22.18. */
/** The published files and how they become a page about them. Reads only what GitHub's API answers, and believes nothing else. */
export interface Asset { name: string; size: number; url: string }
export interface Release { tag: string; version: string; name: string; date: string | null; prerelease: boolean; url: string; body: string; assets: Asset[] }
export type Platform = 'windows' | 'macos' | 'linux' | 'android' | 'ios';
export const PLATFORMS: { id: Platform; name: string; lead: string }[] = [
  { id: 'windows', name: 'Windows', lead: 'Windows 10 and 11. 64-bit, on Intel and AMD processors and on ARM.' },
  { id: 'macos', name: 'macOS', lead: 'macOS 11 or newer, on a Mac with Apple silicon or with an Intel processor.' },
  { id: 'linux', name: 'Linux', lead: '64-bit Linux with glibc 2.35 or newer.' },
  { id: 'android', name: 'Android', lead: 'Android 7 or newer. One file for every processor, because the app holds no compiled code of its own.' },
  { id: 'ios', name: 'iPhone and iPad', lead: 'Apple only allows its App Store and TestFlight, so there is no file to download here.' },
];
/** Which system and processor each build is for, in the words people use for them. `also` names the same processor in other words. */
export const BUILDS: Record<TargetId, { platform: Platform; arch: string; also: string[] }> = {
  'windows-x64': { platform: 'windows', arch: 'x64 (Intel, AMD)', also: ['AMD64', 'x86_64'] },
  'windows-arm64': { platform: 'windows', arch: 'ARM64', also: ['AArch64'] },
  'linux-x64': { platform: 'linux', arch: 'x86_64 (Intel, AMD)', also: ['AMD64'] },
  'linux-arm64': { platform: 'linux', arch: 'ARM64 (aarch64)', also: ['AArch64'] },
  'macos-arm64': { platform: 'macos', arch: 'Apple silicon (arm64)', also: ['M1 and newer'] },
  'macos-x64': { platform: 'macos', arch: 'Intel (x86_64)', also: ['AMD64'] },
  'macos-universal': { platform: 'macos', arch: 'Universal (Apple silicon and Intel)', also: [] },
  android: { platform: 'android', arch: 'arm64-v8a, armeabi-v7a and x86_64 in one file', also: ABIS },
};
export const FORMAT_NAME: Record<Format, string> = { exe: 'Installer (.exe)', msi: 'Installer for administrators (.msi)', AppImage: 'AppImage', deb: 'DEB (Debian, Ubuntu, Mint)', rpm: 'RPM (Fedora, openSUSE)', dmg: 'Disk image (.dmg)', apk: 'APK', aab: 'App Bundle (.aab)' };
export const FORMAT_USE: Record<Format, string> = {
  exe: 'Run it and follow the steps.', msi: 'The same installation for administrators, who deploy software with Group Policy or a script.',
  AppImage: 'One file. Make it runnable and start it; nothing is installed.', deb: 'For Debian, Ubuntu and Linux Mint: open it, or run sudo apt install ./FILE.', rpm: 'For Fedora and openSUSE: open it, or run sudo dnf install ./FILE.',
  dmg: 'Open it and drag YEK! Arena into Applications.', apk: 'Open it on the phone and allow installation from the browser when asked.', aab: 'The file for Google Play. Phones cannot install it directly.',
};
export interface File { target: TargetId; format: Format; file: string; size: number; url: string; arch: string; signature: Signature; glibc: string | null }
export interface ReleaseView { release: Release; files: File[]; sums: Asset | null; complete: boolean }

/** Every file name the release tools can give, with the build and format it stands for. */
export const PATTERNS: { target: TargetId; format: Format; re: RegExp }[] = (Object.keys(TARGETS) as TargetId[]).flatMap((id) => TARGETS[id].formats.map((format) => ({ target: id, format, re: new RegExp(`^YEK-Arena-(\\d+\\.\\d{1,2}\\.\\d{1,2}(?:-[1-9]\\d?)?)-${TARGETS[id].name.replace(/[.+]/g, '\\$&')}(-debug|-unsigned)?\\.${format.replace(/[.+]/g, '\\$&')}$`) })));
/** The name of a file as `scripts/release/targets.ts` gives it, which tells the system, the processor and the format. */
/** Files that are built but not offered to players: see `offered` in targets.ts. */
export const withheld = (name: string) => /YEK-Arena-[\w.]+-Android-Universal-(debug|unsigned)\.(apk|aab)$/.test(name);
/** What the release notes say about each file, as written by `npm run release -- notes`. */
export function factsFromNotes(body: string): Map<string, { signature: Signature; glibc: string | null }> {
  const out = new Map<string, { signature: Signature; glibc: string | null }>();
  for (const row of body.split('\n')) {
    const m = /^\|([^|]+)\|\s*`([^`]+)`\s*\|([^|]+)\|([^|]+)\|\s*([^|]+)\|\s*$/.exec(row); if (!m) continue;
    const seal = m[5]!.trim().toLowerCase(), glibc = /glibc (\d+\.\d+)/.exec(seal)?.[1] ?? null;
    out.set(m[2]!, { signature: /not signed by a known/.test(seal) ? 'adhoc' : /signed and notarised/.test(seal) ? 'notarized' : /not signed/.test(seal) ? 'none' : /signed/.test(seal) ? 'signed' : 'none', glibc });
  }
  return out;
}
/** A release of the project as this page uses it. Null when it is not one. */
export function readRelease(v: unknown, repo: string): Release | null {
  const r = v as { tag_name?: unknown; name?: unknown; published_at?: unknown; created_at?: unknown; draft?: unknown; prerelease?: unknown; html_url?: unknown; body?: unknown; assets?: unknown };
  if (!r || typeof r.tag_name !== 'string' || r.draft === true) return null;
  const assets = (Array.isArray(r.assets) ? r.assets : []).map((a: { name?: unknown; size?: unknown; browser_download_url?: unknown }) => ({ name: String(a.name ?? ''), size: Number(a.size) || 0, url: String(a.browser_download_url ?? '') }))
    // Only files that GitHub itself hands out for this repository. Anything else in the answer is dropped.
    .filter((a) => a.name && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/[^/]+\/[^/]+$/.test(a.url) && a.url.startsWith(`https://github.com/${repo}/releases/download/`));
  const date = [r.published_at, r.created_at].find((d) => typeof d === 'string' && !Number.isNaN(Date.parse(d))) as string | undefined;
  return { tag: r.tag_name, version: r.tag_name.replace(/^v/, ''), name: typeof r.name === 'string' && r.name ? r.name : r.tag_name, date: date ?? null, prerelease: r.prerelease === true, url: typeof r.html_url === 'string' && r.html_url.startsWith(`https://github.com/${repo}/`) ? r.html_url : `https://github.com/${repo}/releases`, body: typeof r.body === 'string' ? r.body : '', assets };
}
/** Splits the files of a release into the ones people can download. A file counts only if its name is one the release tools give, and its address is GitHub's. */
export function viewRelease(release: Release): ReleaseView {
  const facts = factsFromNotes(release.body), files: File[] = [];
  for (const a of release.assets) {
    const p = PATTERNS.map((x) => ({ x, m: x.re.exec(a.name) })).find((y) => y.m); if (!p || p.m![1] !== release.version || p.m![2]) continue;
    const f = facts.get(a.name);
    files.push({ target: p.x.target, format: p.x.format, file: a.name, size: a.size, url: a.url, arch: BUILDS[p.x.target].arch, signature: release.url ? (p.m![2] === '-debug' ? 'debug' : p.m![2] === '-unsigned' ? 'none' : f?.signature ?? 'none') : 'none', glibc: f?.glibc ?? null });
  }
  const order = Object.keys(TARGETS);
  files.sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target) || (TARGETS[a.target].formats as readonly Format[]).indexOf(a.format) - (TARGETS[b.target].formats as readonly Format[]).indexOf(b.format));
  return { release, files, sums: release.assets.find((a) => a.name === 'SHA256SUMS.txt') ?? null, complete: (Object.keys(TARGETS) as TargetId[]).every((id) => TARGETS[id].formats.every((f) => files.some((x) => x.target === id && x.format === f))) };
}
export const numbers = (v: string) => { const m = VERSION.exec(v); return m ? [+m[1]!, +m[2]!, +m[3]!, m[4] ? +m[4] : Infinity] : null; };
/** Newer first. A trial version (1.2.3-4) is older than the finished version it leads to (1.2.3), and newer than the version before it. */
export function compareVersions(a: string, b: string) {
  const x = numbers(a), y = numbers(b); if (!x || !y) return a.localeCompare(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i]! - x[i]!;
  if (x[3] === y[3]) return 0;
  return x[3] === Infinity ? -1 : y[3] === Infinity ? 1 : y[3]! - x[3]!;
}
/** The newest finished version; a trial version only when there is no finished one. */
/** The systems that have files in a release, each once. */
export const platformsIn = (files: File[]) => PLATFORMS.filter((p) => files.some((f) => BUILDS[f.target].platform === p.id)).map((p) => p.name);
export const newest = (list: Release[]) => { const all = list.filter((r) => numbers(r.version)); return [...all.filter((r) => !isTrial(r.version)), ...all.filter((r) => isTrial(r.version))].sort((a, b) => Number(isTrial(a.version)) - Number(isTrial(b.version)) || compareVersions(a.version, b.version))[0] ?? null; };
/** The newest trial version, when it is newer than the newest finished one. */
export const newerTrial = (list: Release[]) => { const t = newest(list.filter((r) => isTrial(r.version))), f = newest(list.filter((r) => !isTrial(r.version))); return t && (!f || compareVersions(t.version, f.version) < 0) ? t : null; };
export type OS = 'windows' | 'macos' | 'linux' | 'android' | 'ios';
export type Arch = 'arm64' | 'x64' | 'unknown';
export interface UADataHint {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?(hints: string[]): Promise<{ architecture?: string; bitness?: string; platform?: string }>;
}
export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  userAgentData?: UADataHint;
}
export interface DetectedDevice {
  os: OS | 'unknown';
  arch: Arch;
  source: 'ua-data' | 'ua-fallback' | 'none';
}
/** Maps a UA-CH `architecture` + `bitness` pair to the release target architectures we build. */
export function normalizeArch(raw?: string | null, bitness?: string | null): Arch {
  const v = (raw ?? '').trim().toLowerCase(), b = (bitness ?? '').trim();
  if (!v) return 'unknown';
  if (v === 'arm64' || v === 'aarch64') return 'arm64';
  if (v === 'arm') return b === '64' ? 'arm64' : 'unknown';
  if (v === 'x86_64' || v === 'amd64' || v === 'x64' || v === 'ia32e') return 'x64';
  if (v === 'x86') return b === '64' ? 'x64' : 'unknown';
  return 'unknown';
}
/** Maps a `navigator.userAgentData.platform` (or `navigator.platform`) string to our OS union. */
export function osFromPlatform(platform?: string | null): OS | null {
  const p = (platform ?? '').trim().toLowerCase();
  if (!p) return null;
  if (/android/.test(p)) return 'android';
  if (/iphone|ipad|ipod|\bios\b/.test(p)) return 'ios';
  if (/win/.test(p)) return 'windows';
  if (/mac/.test(p)) return 'macos';
  if (/linux|cros|chrome os|x11/.test(p)) return 'linux';
  return null;
}
/** What the visitor's device says about itself. Only a hint: every other choice stays one tap away. */
export function guessDevice(ua: string, touch = 0, platform = ''): { os: OS | null; arch: Arch } {
  const combined = `${ua} ${platform}`;
  if (/iPhone|iPad|iPod/i.test(combined) || ((/Macintosh/i.test(ua) || /^Mac/i.test(platform)) && touch > 1)) return { os: 'ios', arch: 'arm64' };
  if (/Android/i.test(combined)) return { os: 'android', arch: /;\s*(arm64|aarch64)\b|\b(arm64-v8a|aarch64)\b/i.test(combined) ? 'arm64' : /;\s*(armv7l|arm)\b/i.test(combined) ? 'unknown' : /;\s*(x86_64|x64)\b|\bx86_64\b/i.test(combined) ? 'x64' : 'unknown' };
  if (/Windows/i.test(ua) || /^Win/i.test(platform)) return { os: 'windows', arch: /Windows.*(ARM|ARM64)|\b(ARM64|AArch64)\b/i.test(combined) ? 'arm64' : /WOW64|Win64|\b(x64|amd64|x86_64)\b/i.test(combined) ? 'x64' : 'unknown' };
  if (/Macintosh|Mac OS X/i.test(ua) || /^Mac/i.test(platform)) return { os: 'macos', arch: /\b(arm64|aarch64)\b/i.test(combined) ? 'arm64' : 'unknown' };
  if (/Linux|X11|CrOS/i.test(ua) || /Linux|CrOS|X11/i.test(platform)) return { os: 'linux', arch: /\b(aarch64|arm64)\b/i.test(combined) ? 'arm64' : /\b(x86_64|amd64|x64)\b/i.test(combined) ? 'x64' : 'unknown' };
  return { os: null, arch: 'unknown' };
}
/** Synchronous first pass using `navigator.userAgentData.platform` (when present) with UA/platform fallback. */
export function detectDeviceSync(nav?: NavigatorLike | null): DetectedDevice {
  if (!nav) return { os: 'unknown', arch: 'unknown', source: 'none' };
  const ua = nav.userAgent ?? '', platform = nav.platform ?? '', touch = nav.maxTouchPoints ?? 0;
  const fallback = guessDevice(ua, touch, platform);
  const fromHint = osFromPlatform(nav.userAgentData?.platform);
  if (fromHint) {
    // Handle iPadOS or mobile hint edge cases while keeping Android/iOS accurate.
    const os = fromHint === 'macos' && touch > 1 ? 'ios' : fromHint;
    const arch: Arch = os === 'ios' ? 'arm64' : fallback.os === os ? fallback.arch : 'unknown';
    return { os, arch, source: 'ua-data' };
  }
  if (fallback.os) return { os: fallback.os, arch: fallback.arch, source: 'ua-fallback' };
  return { os: 'unknown', arch: 'unknown', source: 'none' };
}
/** Full browser detection using Chromium's `userAgentData.getHighEntropyValues(['architecture', 'bitness'])` when available. */
export async function detectDevice(nav?: NavigatorLike | null): Promise<DetectedDevice> {
  const base = detectDeviceSync(nav);
  const uaData = nav?.userAgentData;
  if (!uaData?.getHighEntropyValues) return base;
  try {
    const entropy = await uaData.getHighEntropyValues(['architecture', 'bitness']);
    const os = base.os !== 'unknown' ? base.os : (osFromPlatform(entropy?.platform) ?? 'unknown');
    const archFromEntropy = normalizeArch(entropy?.architecture, entropy?.bitness);
    const arch: Arch = os === 'ios' ? 'arm64' : archFromEntropy !== 'unknown' ? archFromEntropy : base.arch;
    return { os, arch, source: os !== 'unknown' ? 'ua-data' : base.source };
  } catch {
    return base;
  }
}
/** The build that fits a system and processor best, among those that exist. Null when there is none. */
export function recommend(files: File[], os: OS | null, arch: Arch): TargetId | null {
  if (!os) return null;
  const has = (id: TargetId) => files.some((f) => f.target === id), pick = (...ids: TargetId[]) => ids.find(has) ?? null;
  if (os === 'windows') return arch === 'arm64' ? pick('windows-arm64', 'windows-x64') : arch === 'x64' ? pick('windows-x64') : pick('windows-x64', 'windows-arm64');
  if (os === 'linux') return arch === 'arm64' ? pick('linux-arm64', 'linux-x64') : arch === 'x64' ? pick('linux-x64') : pick('linux-x64', 'linux-arm64');
  if (os === 'macos') return pick(...(arch === 'arm64' ? ['macos-arm64', 'macos-universal'] as const : arch === 'x64' ? ['macos-x64', 'macos-universal'] as const : ['macos-universal', 'macos-arm64', 'macos-x64'] as const));
  return os === 'android' && has('android') ? 'android' : null;
}
/** The file to offer first for a build: the one most people can simply run. */
export const mainFile = (files: File[], id: TargetId): File | null => { const have = files.filter((x) => x.target === id); return TARGETS[id].formats.map((f) => have.find((x) => x.format === f && f !== 'msi' && f !== 'aab')).find(Boolean) ?? have[0] ?? null; };
export const sizeText = (n: number) => (!Number.isFinite(n) || n <= 0 ? 'Size not given' : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} B`);
/** The same, for a table cell: a dash when there is no size. */
export const sizeCell = (n: number) => (Number.isFinite(n) && n > 0 ? sizeText(n) : '–');
export const dateText = (d: string | null, lang = document.documentElement.lang || 'en') => (d ? new Date(d).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
export const currentVersion = () => VERSION;
export { isTrial };
/**
 * A release that nobody has published, described by the list in the notes of the site (`releases` in site.config.json):
 * one build per line, `version:target:format`. Only the builds named there are shown, without a size or a date, because
 * nobody has given one. This is how the downloads of a server that hands out its own files (the `downloads` folder)
 * are listed. The addresses are the site's own, never another place.
 */
export function fromNotes(lines: string[]): Release[] {
  const by = new Map<string, Asset[]>();
  for (const line of lines) {
    const m = /^(\d+\.\d{1,2}\.\d{1,2}(?:-[1-9]\d?)?):([a-z0-9-]+):([A-Za-z]+)$/.exec(line.trim()); if (!m) continue;
    const version = m[1]!, id = m[2]! as TargetId, format = m[3]! as Format;
    if (!(id in TARGETS) || !(TARGETS[id].formats as readonly string[]).includes(format)) continue;
    const name = fileName(version, id, format, 'signed'); by.set(version, [...(by.get(version) ?? []), { name, size: 0, url: `/downloads/${name}` }]);
  }
  return [...by].map(([version, assets]) => ({ tag: `v${version}`, version, name: `YEK! Arena ${version}`, date: null, prerelease: isTrial(version), url: '', body: '', assets }));
}
/** A release that is described by notes of the publisher and not by a published release: no date, no release page. */
export const noted = (r: Release) => !r.url;
