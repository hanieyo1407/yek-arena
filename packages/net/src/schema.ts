/** A small validator: every byte that arrives from another device goes through one of these. */
export type Check<T> = (v: unknown, path: string) => T;
export class BadInput extends Error { code = 'BAD_INPUT'; }
const bad = (path: string, want: string): never => { throw new BadInput(`${path || 'message'}: expected ${want}`); };

export const str = (max: number, min = 0): Check<string> => (v, p) => (typeof v === 'string' && v.length <= max && v.length >= min ? v : bad(p, `text of ${min}-${max} characters`));
export const int = (min: number, max: number): Check<number> => (v, p) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : bad(p, `a whole number ${min}-${max}`));
export const bool: Check<boolean> = (v, p) => (typeof v === 'boolean' ? v : bad(p, 'true or false'));
export const oneOf = <const T extends readonly string[]>(...list: T): Check<T[number]> => (v, p) => (list.includes(v as string) ? (v as T[number]) : bad(p, list.join(', ')));
export const opt = <T>(c: Check<T>): Check<T | undefined> => (v, p) => (v === undefined || v === null ? undefined : c(v, p));
export const arr = <T>(c: Check<T>, max: number): Check<T[]> => (v, p) => (Array.isArray(v) && v.length <= max ? v.map((x, i) => c(x, `${p}[${i}]`)) : bad(p, `a list of at most ${max}`));
export const nullable = <T>(c: Check<T>): Check<T | null> => (v, p) => (v === null ? null : c(v, p));

type Shape = Record<string, Check<unknown>>;
export type Infer<S extends Shape> = { [K in keyof S as undefined extends ReturnType<S[K]> ? never : K]: ReturnType<S[K]> } & { [K in keyof S as undefined extends ReturnType<S[K]> ? K : never]?: Exclude<ReturnType<S[K]>, undefined> };
/** Unknown keys are dropped, so nothing unexpected travels further. */
export const obj = <S extends Shape>(shape: S): Check<Infer<S>> => (v, p) => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return bad(p, 'an object');
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(shape)) { const x = shape[k]!((v as Record<string, unknown>)[k], p ? `${p}.${k}` : k); if (x !== undefined) out[k] = x; }
  return out as Infer<S>;
};
