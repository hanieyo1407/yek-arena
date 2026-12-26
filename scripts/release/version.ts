import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { changes } from './notes.ts';
import { VERSION } from './targets.ts';

/** Places that cannot read the version from package.json themselves. Tauri and Gradle can, and the client gets it from Vite. */
const PLACES: [string, RegExp][] = [
  ['native/lan-core/Cargo.toml', /^(version = ")([^"]+)(")/gm], ['native/lan-core/Cargo.lock', /(name = "lan-core"\nversion = ")([^"]+)(")/g],
  ['apps/desktop/src-tauri/Cargo.toml', /^(version = ")([^"]+)(")/gm], ['apps/desktop/src-tauri/Cargo.lock', /(name = "(?:yek-arena|lan-core)"\nversion = ")([^"]+)(")/g],
  ['apps/mobile/ios/App/App.xcodeproj/project.pbxproj', /(MARKETING_VERSION = )([^;]+)(;)/g],
];
/** Apple allows only three numbers. The number of a trial version is left out there; the build number tells them apart. */
const plain = (file: string, version: string) => file.endsWith('.pbxproj') ? version.split('-')[0]! : version;

interface Part { version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
interface Lock extends Part { packages: Record<string, Part> }
/** The packages of this project in package-lock.json, the root included. */
const parts = (lock: Lock) => Object.entries(lock.packages).filter(([path]) => !path.includes('node_modules'));
/** Where a package names another one of this project, by its exact version. */
const links = (p: Part) => [p.dependencies, p.devDependencies].flatMap((d) => Object.entries(d ?? {}).filter(([n]) => n.startsWith('@yek/')));

/** Everything that disagrees about the version. Empty if a release can be made. */
export function problems(root: string, tag?: string): string[] {
  const read = (f: string) => readFileSync(join(root, f), 'utf8'), pkg = JSON.parse(read('package.json')) as { version: string }, v = pkg.version, out: string[] = [];
  if (!VERSION.test(v)) out.push(`package.json: "${v}" is not a version such as 1.2.3, or 1.2.3-4 for a trial version`);
  if (tag !== undefined && tag !== `v${v}`) out.push(`the tag is ${tag}, but package.json says ${v}, which needs v${v}`);
  const lock = JSON.parse(read('package-lock.json')) as Lock; if (lock.version !== v) out.push(`package-lock.json says ${lock.version}, not ${v}`);
  for (const [path, p] of parts(lock)) {
    const file = path ? `${path}/package.json` : 'package.json', own = JSON.parse(read(file)) as Part; for (const [f, x] of [[file, own], [`package-lock.json, ${path || 'root'}`, p]] as const) if (x.version !== v) out.push(`${f} says ${x.version}, not ${v}`);
    for (const [f, x] of [[file, own], [`package-lock.json, ${path || 'root'}`, p]] as const) for (const [name, wanted] of links(x)) if (wanted !== v) out.push(`${f} wants ${name} ${wanted}, not ${v}`);
  }
  for (const [file, at] of PLACES) { const found = [...read(file).matchAll(at)].map((m) => m[2]!); if (!found.length || found.some((x) => x !== plain(file, v))) out.push(`${file} says ${[...new Set(found)].join(', ') || 'nothing'}, not ${plain(file, v)}`); }
  if (!existsSync(join(root, 'CHANGELOG.md'))) out.push('CHANGELOG.md is missing'); else try { changes(read('CHANGELOG.md'), v); } catch (e) { out.push((e as Error).message); }
  return out;
}
/** Writes a new version into every place. The changelog is for people to write. */
export function setVersion(root: string, version: string) {
  if (!VERSION.test(version)) throw new Error(`"${version}" is not a version such as 1.2.3, or 1.2.3-4 for a trial version`);
  // `npm version` would ask the registry for our own packages, which are not there.
  const at = join(root, 'package-lock.json'), lock = JSON.parse(readFileSync(at, 'utf8')) as Lock; lock.version = version;
  for (const [path, part] of parts(lock)) {
    part.version = version; for (const d of [part.dependencies, part.devDependencies]) for (const n of Object.keys(d ?? {})) if (n.startsWith('@yek/')) d![n] = version;
    const p = join(root, path, 'package.json'); writeFileSync(p, readFileSync(p, 'utf8').replace(/("version":\s*")[^"]+(")/, `$1${version}$2`).replace(/("@yek\/[\w-]+":\s*")[^"]+(")/g, `$1${version}$2`));
  }
  writeFileSync(at, `${JSON.stringify(lock, null, 2)}\n`);
  for (const [file, at] of PLACES) { const p = join(root, file); writeFileSync(p, readFileSync(p, 'utf8').replace(at, (_, a: string, _b: string, c: string) => a + plain(file, version) + c)); }
}
