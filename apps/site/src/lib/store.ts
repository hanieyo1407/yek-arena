import { useSyncExternalStore } from 'react';

/** A value with subscribers, as in the game client. */
export interface Store<T> { get(): T; set(patch: Partial<T> | ((s: T) => Partial<T>)): void; sub(fn: () => void): () => void }
export function createStore<T extends object>(init: T): Store<T> {
  let state = init; const subs = new Set<() => void>();
  return {
    get: () => state,
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; for (const f of [...subs]) f(); },
    sub(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
/** The same value is returned when the page is built as in the browser, so the built HTML and the live page agree. */
export const useStore = <T extends object, R = T>(store: Store<T>, pick: (s: T) => R = (s) => s as unknown as R): R => useSyncExternalStore(store.sub, () => pick(store.get()), () => pick(store.get()));
