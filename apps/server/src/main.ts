import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const env = process.env, here = dirname(fileURLToPath(import.meta.url));
// A .env in the folder the server is started from or in the project folder. Real environment variables win.
for (const f of ['.env', join(here, '../../../.env')]) if (existsSync(f)) { process.loadEnvFile(f); break; }
if (!env.DATABASE_URL) { console.error('DATABASE_URL is not set. See .env.example.'); process.exit(1); }
const web = env.STATIC_DIR ?? join(here, '../../client/dist'), site = env.SITE_DIR === '' ? '' : env.SITE_DIR ?? join(here, '../../site/dist');
// The website needs the game below it. Without a game folder there is no website either, only the API.
const s = await startServer({ databaseUrl: env.DATABASE_URL, ...(env.REDIS_URL ? { redisUrl: env.REDIS_URL } : {}), port: Number(env.PORT ?? 8080), trustProxy: env.TRUST_PROXY === '1', ...(existsSync(web) ? { staticDir: web, ...(site && existsSync(join(site, 'index.html')) ? { siteDir: site } : {}) } : {}), ...(env.PUBLIC_URL ? { publicUrl: env.PUBLIC_URL } : {}) });
console.log(`YEK! Arena server on port ${s.port}`);
let ending = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { if (ending) return; ending = true; void s.stop().then(() => process.exit(0)); });
