// The steps of a release that are more than one command. The workflow and people use the same ones. See docs/RELEASE.md.
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { check, inspect } from './inspect.ts';
import { missing, notes, type Packed } from './notes.ts';
import { fileName, isTrial, offered, target, type Format, type TargetId } from './targets.ts';
import { problems, setVersion } from './version.ts';

const root = join(import.meta.dirname, '../..'), [command, ...args] = process.argv.slice(2), version = () => (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version;
/** Hands a value to the following steps of the workflow. */
const output = (name: string, value: string | boolean) => { console.log(`${name}: ${value}`); if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`); };
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => f.isDirectory() ? (f.name.endsWith('.app') || f.name.endsWith('.AppDir') ? [] : walk(join(dir, f.name))) : [join(dir, f.name)]);
const formatOf = (file: string) => file.slice(file.lastIndexOf('.') + 1) as Format;

const commands: Record<string, () => void> = {
  /** check [tag]: is everything ready for a release of the version in package.json? */
  check() { const bad = problems(root, args[0]); if (bad.length) throw new Error(`Not ready:\n- ${bad.join('\n- ')}`); output('version', version()); output('trial', isTrial(version())); },
  /** version <1.2.3>: writes a new version into every file that names it. */
  version() { setVersion(root, args[0] ?? ''); console.log(`Everything says ${args[0]} now. Next: write "## ${args[0]}" in CHANGELOG.md, then npm run release -- check`); },
  /** pack <target> <folder> [out]: takes the packages that a build left in a folder, checks what they are and gives them their names. */
  pack() {
    const [id, from, out = join(root, 'release')] = args as [TargetId, string, string?], t = target(id), v = version(), found = walk(resolve(from ?? '')), files: Packed[] = []; mkdirSync(out, { recursive: true });
    const formats = process.env.FORMATS ? t.formats.filter((f) => process.env.FORMATS!.split(',').includes(f)) : t.formats;
    for (const format of formats) {
      const mine = found.filter((f) => formatOf(f) === format); if (mine.length !== 1) throw new Error(`Expected one .${format} in ${from}, found ${mine.length}${mine.length ? `: ${mine.map((m) => basename(m)).join(', ')}` : ''}`);
      const facts = check(mine[0]!, format, t, v), file = fileName(v, id, format, facts.signature), path = join(out, file); copyFileSync(mine[0]!, path);
      files.push({ target: id, format, file, size: statSync(path).size, sha256: sha256(path), facts }); console.log(`${file}: ${facts.machines.join(' and ') || (facts.abis?.length ? facts.abis.join(', ') : 'no compiled code, runs on every processor')}, ${facts.signature === 'none' ? 'not signed' : facts.signature}${facts.glibc ? `, glibc ${facts.glibc}` : ''}`);
    }
    writeFileSync(join(out, `${id}.json`), `${JSON.stringify(files, null, 2)}\n`);
  },
  /** inspect <file> …: what is in these packages? */
  inspect() { for (const f of args) console.log(basename(f), JSON.stringify(inspect(f, formatOf(f)))); },
  /** notes <folder>: checks that all packed files arrived unchanged, and writes the release notes and the checksums next to them. */
  notes() {
    const dir = resolve(args[0] ?? join(root, 'release')), files = readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Packed[]);
    for (const f of files) if (sha256(join(dir, f.file)) !== f.sha256) throw new Error(`${f.file} is not the file that was checked`);
    const give = files.filter((f) => offered(f.format, f.facts.signature)), gone = missing(files);
    writeFileSync(join(dir, 'RELEASE_NOTES.md'), notes(version(), files, readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), process.env.GITHUB_REPOSITORY && `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY}`)); writeFileSync(join(dir, 'SHA256SUMS.txt'), give.map((f) => `${f.sha256}  ${f.file}\n`).join('')); writeFileSync(join(dir, 'UPLOAD.txt'), [...give.map((f) => f.file), 'SHA256SUMS.txt'].join('\n') + '\n');
    for (const g of gone) console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Missing: '}${g.target} .${g.format} ${g.why}`); output('files', String(give.length)); output('complete', !gone.length);
  },
};
try { const c = commands[command ?? '']; if (!c) throw new Error(`Usage: npm run release -- ${Object.keys(commands).join(' | ')}`); c(); } catch (e) { console.error((e as Error).message); process.exit(1); }
