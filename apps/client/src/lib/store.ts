import { useSyncExternalStore } from 'react';

/** A value with subscribers. The whole client uses this one small primitive for shared state. */
export interface Store<T> { get(): T; set(patch: Partial<T> | ((s: T) => Partial<T>)): void; sub(fn: () => void): () => void }
export function createStore<T extends object>(init: T, onChange?: (s: T) => void): Store<T> {
  let state = init; const subs = new Set<() => void>();
  return {
    get: () => state,
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; onChange?.(state); for (const f of [...subs]) f(); },
    sub(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
export const useStore = <T extends object, R = T>(store: Store<T>, pick: (s: T) => R = (s) => s as unknown as R): R => useSyncExternalStore(store.sub, () => pick(store.get()));

/** Everything this device remembers is saved under this prefix. */
const PREFIX = 'yek:';
/** The prefix from before the project became YEK! Arena. */
const OLD = 'uno:';
/** Moves what an older copy saved, once. An entry that already exists under the new prefix wins, and one that cannot be written stays where it was. */
export function adoptOldSaves(from: Storage) {
  for (const old of Array.from({ length: from.length }, (_, i) => from.key(i)!).filter((k) => k.startsWith(OLD))) {
    const key = PREFIX + old.slice(OLD.length); let value = from.getItem(old)!;
    if (from.getItem(key) === null) {
      // White panels and green felt were what everybody started with, not a choice. Leaving them out gives these players the new look; every other choice stays.
      if (key === `${PREFIX}settings`) try { const s = JSON.parse(value) as Record<string, unknown>; if (s.dark === false) delete s.dark; if (s.table === 'felt') delete s.table; value = JSON.stringify(s); } catch { /* unreadable: copied as it is */ }
      from.setItem(key, value);
    }
    from.removeItem(old);
  }
}
try { adoptOldSaves(localStorage); } catch { /* storage full or blocked */ }

export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function save(key: string, value: unknown) { try { if (value === null) localStorage.removeItem(PREFIX + key); else localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage full or blocked: play goes on, only this change is not kept */ } }
