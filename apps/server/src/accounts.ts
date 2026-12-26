import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { canUse, emptyCareer, levelInfo, tierOf, type Career } from '@yek/engine';
import { clean } from '@yek/net';
import type { Db, Tx } from './db.ts';

export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export const deny = (status: number, code: string, msg: string): never => { throw new ApiError(status, code, msg); };
export interface UserRow { id: string; username: string; password_hash: string | null; avatar: string; frame: string; country: string | null; rating: number; peak_rating: number; rated_games: number; career: Career; created_at: Date; last_seen: Date }

const SESSION_DAYS = 60;
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;
const hashToken = (t: string) => createHash('sha256').update(t).digest();
const kdf = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) { const salt = randomBytes(16); return `s1.${salt.toString('base64')}.${(await kdf(pw, salt)).toString('base64')}`; }
export async function checkPassword(pw: string, stored: string) {
  const [, salt, key] = stored.split('.'); const want = Buffer.from(key ?? '', 'base64'), got = await kdf(pw, Buffer.from(salt ?? '', 'base64'));
  return want.length === got.length && timingSafeEqual(want, got);
}
/** Compared against when an account does not exist, so that answer takes just as long. */
const decoy = hashPassword(randomBytes(12).toString('hex'));

const checkName = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_]{3,16}$/.test(v) ? v : deny(400, 'BAD_NAME', 'Usernames are 3 to 16 letters, digits or underscores'));
const checkPass = (v: unknown) => (typeof v === 'string' && v.length >= 8 && v.length <= 128 ? v : deny(400, 'BAD_PASSWORD', 'Passwords need at least 8 characters'));
const checkCountry = (v: unknown) => (v === null || v === undefined || v === '' ? null : typeof v === 'string' && /^[A-Z]{2}$/.test(v) ? v : deny(400, 'BAD_COUNTRY', 'Choose a country from the list'));

export async function openSession(db: Tx, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`, [hashToken(token), userId]);
  return token;
}
export async function userByToken(db: Db, token: string): Promise<UserRow | null> {
  if (!token || token.length > 100) return null;
  const { rows } = await db.query<UserRow & { stale: boolean }>(
    `SELECT u.*, s.expires_at < now() + interval '${SESSION_DAYS - 1} days' AS stale FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > now()`, [hashToken(token)]);
  const u = rows[0]; if (!u) return null;
  if (u.stale) await db.query(`UPDATE sessions SET expires_at = now() + interval '${SESSION_DAYS} days' WHERE token_hash = $1`, [hashToken(token)]);
  return u;
}
export const endSession = (db: Db, token: string) => db.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);

export async function createGuest(db: Db, name: unknown, avatar: unknown) {
  const id = newId('u'), shown = clean(typeof name === 'string' ? name : '', 16) || `Guest${1000 + (randomBytes(2).readUInt16BE() % 9000)}`;
  const face = typeof avatar === 'string' && canUse('avatar', avatar, emptyCareer()) ? avatar : 'fox';
  await db.query('INSERT INTO users (id, username, avatar, career) VALUES ($1, $2, $3, $4)', [id, shown, face, emptyCareer()]);
  return { id, token: await openSession(db, id) };
}
/** Creates an account, or turns the signed-in guest into one so their progress is kept. */
export async function register(db: Db, guest: UserRow | null, b: { username?: unknown; password?: unknown; country?: unknown; avatar?: unknown }) {
  const name = checkName(b.username), pass = checkPass(b.password), country = checkCountry(b.country);
  if (guest?.password_hash) deny(400, 'SIGNED_IN', 'You already have an account');
  const hash = await hashPassword(pass);
  try {
    if (guest) { await db.query('UPDATE users SET username = $2, password_hash = $3, country = COALESCE($4, country) WHERE id = $1', [guest.id, name, hash, country]); return { id: guest.id, token: await openSession(db, guest.id) }; }
    const id = newId('u'), face = typeof b.avatar === 'string' && canUse('avatar', b.avatar, emptyCareer()) ? b.avatar : 'fox';
    await db.query('INSERT INTO users (id, username, password_hash, country, avatar, career) VALUES ($1, $2, $3, $4, $5, $6)', [id, name, hash, country, face, emptyCareer()]);
    return { id, token: await openSession(db, id) };
  } catch (e) { if ((e as { code?: string }).code === '23505') deny(409, 'NAME_TAKEN', 'That username is taken'); throw e; }
}
export async function login(db: Db, b: { username?: unknown; password?: unknown }) {
  const name = typeof b.username === 'string' ? b.username.slice(0, 40) : '', pass = typeof b.password === 'string' ? b.password.slice(0, 128) : '';
  const u = (await db.query<UserRow>('SELECT * FROM users WHERE lower(username) = lower($1) AND password_hash IS NOT NULL', [name])).rows[0];
  const ok = await checkPassword(pass, u?.password_hash ?? (await decoy));
  if (!u || !ok) return deny(401, 'BAD_LOGIN', 'That username and password do not match');
  return { id: u.id, token: await openSession(db, u.id) };
}
export async function updateMe(db: Db, u: UserRow, b: Record<string, unknown>) {
  const avatar = b.avatar === undefined ? u.avatar : canUse('avatar', String(b.avatar), u.career) ? String(b.avatar) : deny(403, 'LOCKED', 'You have not unlocked that avatar');
  const frame = b.frame === undefined ? u.frame : canUse('frame', String(b.frame), u.career) ? String(b.frame) : deny(403, 'LOCKED', 'You have not unlocked that decoration');
  const country = b.country === undefined ? u.country : checkCountry(b.country);
  await db.query('UPDATE users SET avatar = $2, frame = $3, country = $4 WHERE id = $1', [u.id, avatar, frame, country]);
}
export const publicUser = (u: UserRow, online = 'offline') => ({
  id: u.id, name: u.username, guest: !u.password_hash, avatar: u.avatar, frame: u.frame, country: u.country, rating: u.rating, peakRating: u.peak_rating, ratedGames: u.rated_games, tier: u.rated_games ? tierOf(u.rating) : null,
  level: levelInfo(u.career.xp).level, career: u.career, activity: online, since: u.created_at,
});
