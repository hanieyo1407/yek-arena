import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

pg.types.setTypeParser(20, Number); // bigint columns here are counts and milliseconds
export type Db = pg.Pool;
export type Tx = pg.Pool | pg.PoolClient;

export const openDb = (url: string): Db => new pg.Pool({ connectionString: url, max: 10, statement_timeout: 10_000 });

/** Applies every migration that has not run yet, each in its own transaction. Safe to run from several processes. */
export async function migrate(db: Db, dir = join(dirname(fileURLToPath(import.meta.url)), '../migrations')): Promise<string[]> {
  const c = await db.connect(), ran: string[] = [];
  try {
    await c.query('SELECT pg_advisory_lock(7061)');
    await c.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query<{ name: string }>('SELECT name FROM migrations')).rows.map((r) => r.name));
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try { await c.query(readFileSync(join(dir, f), 'utf8')); await c.query('INSERT INTO migrations (name) VALUES ($1)', [f]); await c.query('COMMIT'); ran.push(f); }
      catch (e) { await c.query('ROLLBACK'); throw e; }
    }
  } finally { await c.query('SELECT pg_advisory_unlock(7061)').catch(() => {}); c.release(); }
  return ran;
}
export async function inTx<T>(db: Db, fn: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try { await c.query('BEGIN'); const out = await fn(c); await c.query('COMMIT'); return out; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
