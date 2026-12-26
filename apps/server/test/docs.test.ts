// The references in docs/ must name everything that exists.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REQUESTS } from '@yek/net';
import { routeList } from '../src/api.ts';

const root = join(import.meta.dirname, '../../..'), doc = (f: string) => readFileSync(join(root, 'docs', f), 'utf8');
const sources = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(join(root, dir, f), 'utf8')).join('\n');

describe('the documentation is complete', () => {
  it('names every REST call', () => {
    const known = [...doc('API.md').matchAll(/`(GET|POST|PATCH|DELETE) (\/api[^`?]*)/g)].map((m) => `${m[1]} ${m[2]!.replace(/:\w+/g, ':id')}`);
    expect(new Set(known)).toEqual(new Set([...routeList(), 'GET /api/health']));
  });
  it('names every request and every refusal of the game protocol', () => {
    const text = doc('PROTOCOL.md'), codes = [...(sources('packages/net/src') + sources('packages/engine/src') + readFileSync(join(root, 'apps/server/src/server.ts'), 'utf8')).matchAll(/(?:refuse|fail|HubError)\('([A-Z_0-9]+)'/g)].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(50);
    expect([...Object.keys(REQUESTS), ...new Set(codes)].filter((x) => x !== 'PLAYERS' && !text.includes(`\`${x}\``))).toEqual([]); // PLAYERS cannot reach a client: rooms are checked first.
  });
  it('names every table', () => {
    const tables = [...readFileSync(join(root, 'apps/server/migrations/001_init.sql'), 'utf8').matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]!), text = doc('DATABASE.md');
    expect(tables.filter((t) => !text.includes(`\`${t}\``))).toEqual([]);
  });
});
