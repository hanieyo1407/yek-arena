import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ACHIEVEMENTS, CHALLENGES, COSMETICS, dailyChallenge, FORMATS, RULE_PRESETS, TIERS } from '@yek/engine';
import { QUEUES } from '@yek/net';

const root = resolve(import.meta.dirname, '../../..');
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
const LITERAL = /'((?:[^'\\\n]|\\.)+)'/g, NOT_TEXT = /^(Escape|Enter|Arrow\w*|GET|POST|PUT|PATCH|DELETE|Any|Content-Type|Authorization|AbortError|Archivo|YekLan|M|L|N|W|F|R|F2|A|Player name\b.*XX)$/;
/** Numbers are interchangeable in translations, so they all count as #. */
export const key = (s: string) => s.replace(/\d+(?:,\d{3})*/g, '#');

/** Every text the app can show: words in the client, names from the engine, and refusals sent by the hub and the server. */
export function texts(): string[] {
  const out = new Set<string>(), add = (s: string) => { const v = s.replace(/\\'/g, "'"); if (/[a-zA-Z]{2}/.test(v.replace(/\{\w+\}/g, '')) && !NOT_TEXT.test(v)) out.add(v); };
  for (const f of files('apps/client/src')) {
    if (/dict\.ts$|countries\.ts$|env\.d\.ts$/.test(f)) continue; const s = readFileSync(join(root, f), 'utf8').replace(/^import .*$/gm, '');
    for (const m of s.matchAll(LITERAL)) { const v = m[1]!; if (/^([A-Z][a-z]|\{\w+\} |\+\{|[A-Z] |[0-9]+ [a-z]|I )/.test(v) && !/^[A-Z]\w*[A-Z]\w*$/.test(v)) add(v); }
    for (const m of s.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)+)'/g)) add(m[1]!);
  }
  for (const f of [...files('packages/net/src'), ...files('apps/server/src')]) for (const m of readFileSync(join(root, f), 'utf8').matchAll(/(?:refuse|deny|fail)\((?:\d+, )?'[A-Z_0-9]+', '((?:[^'\\]|\\.)+)'/g)) add(m[1]!);
  const named = (x: { name?: string; label?: string; text?: string; blurb?: string }) => { for (const v of [x.name, x.label, x.text, x.blurb]) if (v) add(v); };
  for (const x of [...CHALLENGES, ...ACHIEVEMENTS, ...COSMETICS, ...TIERS, ...Object.values(FORMATS), ...Object.values(RULE_PRESETS), ...QUEUES]) named(x as never); for (let d = 0; d < 120; d++) named(dailyChallenge(`2026-${String(1 + (d % 12)).padStart(2, '0')}-${String(1 + (d % 28)).padStart(2, '0')}`));
  const seen = new Map<string, string>(); for (const v of out) if (!seen.has(key(v))) seen.set(key(v), v); return [...seen.values()].sort();
}
if (process.argv[1]?.endsWith('texts.ts')) console.log(texts().map(key).join('\n'));
