import { useSyncExternalStore } from 'react';
import { lan } from './lan.ts';
import { local } from './local.ts';
import { online } from './online.ts';
import type { Session } from './session.ts';

const all = [lan, online, local];
/** The session whose room is on screen. A person sits at one table at a time. */
export const current = (): Session | null => all.find((s) => s.store.get().room) ?? null;
const sub = (fn: () => void) => { const off = all.map((s) => s.store.sub(fn)); return () => off.forEach((f) => f()); };
export const useCurrent = () => useSyncExternalStore(sub, current);
export const byMode = (m: string | null) => all.find((s) => s.mode === m) ?? null;
