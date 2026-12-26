/** Returns a uniformly distributed unsigned 32-bit integer. */
export type Rand = () => number;

/** CSPRNG-backed source: used by every real game. */
export function cryptoRand(): Rand {
  const buf = new Uint32Array(64);
  let i = buf.length;
  return () => {
    if (i >= buf.length) { globalThis.crypto.getRandomValues(buf); i = 0; }
    return buf[i++]!;
  };
}

/** Deterministic source (sfc32) for tests, AI simulations and the daily challenge. */
export function seededRand(seed: string | number): Rand {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0, b = 0x9e3779b9, c = 0x243f6a88, d = 1;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11); c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 16; i++) next();
  return next;
}

/** Unbiased integer in [0, n): rejection sampling, so no modulo bias. */
export function randInt(rand: Rand, n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  let x = rand();
  while (x >= limit) x = rand();
  return x % n;
}
export const randFloat = (rand: Rand) => rand() / 0x100000000;
export const pick = <T>(rand: Rand, items: readonly T[]): T => items[randInt(rand, items.length)]!;

/** In-place Fisher-Yates. */
export function shuffle<T>(items: T[], rand: Rand): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randInt(rand, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}
