import { createStore, load, save, useStore } from './store.ts';

export interface Settings {
  sound: boolean; music: boolean; volume: number; haptics: boolean;
  motion: 'full' | 'less' | 'off'; language: string; back: string; table: string; dark: boolean;
  /** Adds pattern fills and colour letters to the shapes that every card already carries. */
  assist: boolean; largeText: boolean; oneTap: boolean; sortHand: boolean; notify: boolean; server: string; onboarded: boolean;
}
const guess = () => { const l = navigator.language.slice(0, 2); return ['fr', 'pt'].includes(l) ? l : 'en'; };
const defaults: Settings = {
  sound: true, music: false, volume: 0.7, haptics: true, motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'less' : 'full', language: guess(),
  back: 'arena', table: 'arena', dark: true, assist: false, largeText: false, oneTap: !matchMedia('(pointer: coarse)').matches, sortHand: true, notify: true, server: '', onboarded: false,
};
export const settings = createStore<Settings>({ ...defaults, ...load<Partial<Settings>>('settings', {}) }, (s) => { save('settings', s); applySettings(s); });
export const useSettings = () => useStore(settings);

/** The surface of each table, as in styles.css. */
export const TABLE_BG: Record<string, string> = { arena: '#141416', felt: '#0c4a35', slate: '#2b3440', claret: '#5c1220', walnut: '#432b1d', midnight: '#161b45', sand: '#12566d' };
/** Colours the system bars around the app like the screen that is open. */
export const barColor = (hex = TABLE_BG.arena!) => document.querySelector('meta[name=theme-color]')?.setAttribute('content', hex);
export function applySettings(s = settings.get()) {
  const d = document.documentElement;
  d.dataset.panels = s.dark ? 'dark' : 'light'; d.dataset.motion = s.motion; d.dataset.text = s.largeText ? 'large' : 'normal'; d.lang = s.language;
}
/** How long an animation should take under the current setting. */
export const ms = (full: number) => (settings.get().motion === 'full' ? full : settings.get().motion === 'less' ? Math.min(120, full * 0.4) : 0);
