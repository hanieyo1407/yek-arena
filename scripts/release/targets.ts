/** Everything a release consists of. The workflow, the names of the files, the checks and the release notes all follow this list. */
export type Machine = 'x64' | 'arm64' | 'x86' | 'arm';
export type Format = 'exe' | 'msi' | 'AppImage' | 'deb' | 'rpm' | 'dmg' | 'apk' | 'aab';
export interface Target {
  /** The part of the file name after the version. */
  name: string;
  /** For people choosing a download. x64 is one architecture made by both Intel and AMD, and is never called after only one of them. */
  label: string;
  formats: Format[];
  /** What the program inside must be compiled for: exactly these, no more and no less. Android packages list the kinds of phone instead, see `ABIS`. */
  machines: Machine[];
}
export const TARGETS = {
  'windows-x64': { name: 'Windows-x64', label: 'Windows 10 and 11, Intel or AMD', formats: ['exe', 'msi'], machines: ['x64'] },
  'windows-arm64': { name: 'Windows-ARM64', label: 'Windows 11 on ARM', formats: ['exe', 'msi'], machines: ['arm64'] },
  'linux-x64': { name: 'Linux-x86_64', label: 'Linux, Intel or AMD', formats: ['AppImage', 'deb', 'rpm'], machines: ['x64'] },
  'linux-arm64': { name: 'Linux-aarch64', label: 'Linux on 64-bit ARM', formats: ['AppImage', 'deb', 'rpm'], machines: ['arm64'] },
  'macos-arm64': { name: 'macOS-AppleSilicon', label: 'Mac with Apple silicon', formats: ['dmg'], machines: ['arm64'] },
  'macos-x64': { name: 'macOS-Intel', label: 'Mac with an Intel processor', formats: ['dmg'], machines: ['x64'] },
  'macos-universal': { name: 'macOS-Universal', label: 'Any Mac', formats: ['dmg'], machines: ['arm64', 'x64'] },
  android: { name: 'Android-Universal', label: 'Android 7 or newer, every processor', formats: ['apk', 'aab'], machines: [] },
} as const satisfies Record<string, Target>;
export type TargetId = keyof typeof TARGETS;
export const target = (id: string): Target => { const t = (TARGETS as Record<string, Target>)[id]; if (!t) throw new Error(`Unknown target ${id}. Known: ${Object.keys(TARGETS).join(', ')}`); return t; };

/** The kinds of phone that an Android package has to serve. It holds no compiled code of its own today, which serves them all. If a library ever adds some, it has to be there for each of these. */
export const ABIS = ['arm64-v8a', 'armeabi-v7a', 'x86_64'];

/** How far the maker of a file is known: `adhoc` is a seal without a name (macOS), `debug` the throw-away key of the Android tools. */
export type Signature = 'none' | 'adhoc' | 'debug' | 'signed' | 'notarized';
/** An Android package that carries no lasting key cannot be installed or could never be updated, so it is not offered. */
export const offered = (format: Format, signature: Signature) => !(format === 'apk' || format === 'aab') || signature === 'signed';

/** The files of one format among what a build left in its folder. Tauri's linuxdeploy tools also leave their own .AppImage files in the bundle folder; they are never the app's image. */
export const ofFormat = (files: string[], format: Format) => files.filter((f) => f.slice(f.lastIndexOf('.') + 1) === format && !(format === 'AppImage' && f.split(/[\\/]/).pop()!.startsWith('linuxdeploy')));

/** 1.2.3, or 1.2.3-4 for a trial version. The .msi format takes nothing but numbers, so names such as "beta" are not possible. */
export const VERSION = /^(\d+)\.(\d{1,2})\.(\d{1,2})(?:-([1-9]\d?))?$/;
export const isTrial = (version: string) => version.includes('-');
export function fileName(version: string, id: TargetId, format: Format, signature: Signature = 'signed') {
  if (!VERSION.test(version) || VERSION.exec(version)![4] === '99') throw new Error(`"${version}" is not a version such as 1.2.3, or 1.2.3-4 for a trial version`);
  if (!target(id).formats.includes(format)) throw new Error(`${id} has no .${format}`);
  return `YEK-Arena-${version}-${target(id).name}${offered(format, signature) ? '' : signature === 'debug' ? '-debug' : '-unsigned'}.${format}`;
}
