import { Redis } from 'ioredis';
import type { HubSnapshot } from '@yek/net';
import type { Db } from './db.ts';

/** Shared short-lived state. Redis when configured, otherwise this process and PostgreSQL. */
export interface Store {
  /** Counts a hit and says whether it is still within `max` per `seconds`. */
  allow(key: string, max: number, seconds: number): Promise<boolean>;
  saveHub(s: HubSnapshot): Promise<void>;
  loadHub(maxAgeMs: number): Promise<HubSnapshot | null>;
  ready(): Promise<boolean>;
  close(): Promise<void>;
}
export function localStore(db: Db): Store {
  const hits = new Map<string, { n: number; until: number }>();
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.until < now) hits.delete(k); }, 30_000); sweep.unref();
  return {
    async allow(key, max, seconds) { const now = Date.now(); let h = hits.get(key); if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + seconds * 1000 })); return ++h.n <= max; },
    async saveHub(s) { await db.query('INSERT INTO hub_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = $1, saved_at = now()', [JSON.stringify(s)]); },
    async loadHub(ms) { return (await db.query<{ data: HubSnapshot }>(`SELECT data FROM hub_state WHERE id = 1 AND saved_at > now() - $1 * interval '1 millisecond'`, [ms])).rows[0]?.data ?? null; },
    async ready() { return true; }, async close() { clearInterval(sweep); },
  };
}
export function redisStore(url: string): Store {
  const r = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: false }); r.on('error', (e) => console.error('redis:', e.message));
  return {
    async allow(key, max, seconds) {
      try { const [[, n]] = (await r.multi().incr(`rl:${key}`).expire(`rl:${key}`, seconds, 'NX').exec()) as [[null, number]]; return n <= max; }
      catch { return true; } // a Redis outage must not lock everybody out
    },
    async saveHub(s) { await r.set('hub', JSON.stringify({ at: Date.now(), s }), 'EX', 3600); },
    async loadHub(ms) { const t = JSON.parse((await r.get('hub')) ?? 'null') as { at: number; s: HubSnapshot } | null; return t && Date.now() - t.at < ms ? t.s : null; },
    async ready() { try { return (await r.ping()) === 'PONG'; } catch { return false; } }, async close() { r.disconnect(); },
  };
}
