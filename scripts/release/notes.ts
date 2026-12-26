import { type Facts } from './inspect.ts';
import { offered, target, TARGETS, type Format, type TargetId } from './targets.ts';

/** One packed file, as written down by `pack` on the machine that made it. */
export interface Packed { target: TargetId; format: Format; file: string; size: number; sha256: string; facts: Facts }
/** Everything that belongs to a version and is not there, with the reason as far as it is known. */
export function missing(files: Packed[]) {
  const out: { target: TargetId; format: Format; why: string }[] = [];
  for (const id of Object.keys(TARGETS) as TargetId[]) for (const format of target(id).formats) {
    const f = files.find((x) => x.target === id && x.format === format);
    if (!f) out.push({ target: id, format, why: 'was not built, or failed its checks' }); else if (!offered(format, f.facts.signature)) out.push({ target: id, format, why: 'was built and checked, but there is no signing key for Android in this repository, and without one it could never be updated' });
  }
  return out;
}
/** The part of CHANGELOG.md about one version, without its heading. */
export function changes(changelog: string, version: string) {
  const parts = changelog.split(/^## /m).slice(1), mine = parts.find((p) => p.startsWith(`${version} `) || p.startsWith(`${version}\n`)); if (!mine) throw new Error(`CHANGELOG.md has no section "## ${version}"`);
  const text = mine.slice(mine.indexOf('\n') + 1).trim(); if (!text) throw new Error(`The section of ${version} in CHANGELOG.md is empty`); return text;
}

const USE: Record<Format, string> = { exe: 'Installer', msi: 'Installer for administrators', AppImage: 'Runs without installing', deb: 'Debian, Ubuntu, Mint', rpm: 'Fedora, openSUSE', dmg: 'Disk image', apk: 'Direct installation', aab: 'For Google Play only' };
const SEAL = { none: 'Not signed', adhoc: 'Not signed by a known developer', debug: 'Test key', signed: 'Signed', notarized: 'Signed and notarised by Apple' };
/** The text of a release on GitHub. It only says what the checks have found. A release page has no folder, so links into the project need its address there (`site`). */
export function notes(version: string, files: Packed[], changelog: string, site = '') {
  const give = files.filter((f) => offered(f.format, f.facts.signature)), gone = missing(files), order = Object.keys(TARGETS), mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
  const rows = [...give].sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target) || target(a.target).formats.indexOf(a.format) - target(b.target).formats.indexOf(b.format)).map((f) => `| ${target(f.target).label} | \`${f.file}\` | ${USE[f.format]} | ${mb(f.size)} | ${f.format === 'deb' || f.format === 'rpm' || f.format === 'AppImage' ? `glibc ${f.facts.glibc ?? '?'} or newer` : SEAL[f.facts.signature]} |`);
  const some = (os: string, s: string) => give.some((f) => f.target.startsWith(os) && f.facts.signature === s), hints = [
    some('windows', 'none') && '**Windows** shows a warning on the first start, because these installers are not signed. Choose *More info*, then *Run anyway*, if you trust this page.',
    some('macos', 'adhoc') && '**macOS** blocks the first start, because the app is not signed by a known developer. Try to open it once, then choose *Open Anyway* in System Settings, Privacy & Security.',
    '**iPhone and iPad:** Apple does not allow downloads from here. The app has to come from the App Store or TestFlight.',
  ].filter(Boolean);
  return [`**The Next Move Is Yours.**`, changes(changelog, version).replace(/\]\((?![a-z]+:|#)([^)]+)\)/g, site ? `](${site}/blob/v${version}/$1)` : ']($1)'), '## Downloads', rows.length ? ['| For | File | Kind | Size | |', '|---|---|---|---|---|', ...rows].join('\n') : 'None.', hints.join('\n\n'), 'Compare a download with `SHA256SUMS.txt` to be sure that it arrived whole: `sha256sum --check --ignore-missing SHA256SUMS.txt`.',
    ...(gone.length ? ['## Not in this release', gone.map((g) => `- ${target(g.target).label}, \`.${g.format}\`: ${g.why}.`).join('\n')] : [])].join('\n\n') + '\n';
}
