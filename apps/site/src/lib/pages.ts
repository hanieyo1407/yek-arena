import type { ComponentType } from 'react';
import type { PageKey } from './paths.ts';
import { createStore, useStore } from './store.ts';

/**
 * The component of every page, fetched when it is needed. The home page does not carry the words of the privacy page:
 * each page of the website is a small file of its own, and only the page being read is downloaded.
 */
const LOAD: Record<PageKey, () => Promise<{ default: ComponentType }>> = {
  home: () => import('../pages/home.tsx'), play: () => import('../pages/play.tsx'), features: () => import('../pages/features.tsx'),
  downloads: () => import('../pages/downloads.tsx'), releases: () => import('../pages/releases.tsx'), about: () => import('../pages/about.tsx'),
  privacy: () => import('../pages/privacy.tsx'), terms: () => import('../pages/terms.tsx'),
};
const loaded = createStore<{ map: Partial<Record<PageKey, ComponentType>> }>({ map: {} });
/** Fetches the component of a page, once. */
export async function loadPage(key: PageKey) {
  if (loaded.get().map[key]) return;
  const m = await LOAD[key]();
  loaded.set((s) => ({ map: { ...s.map, [key]: m.default } }));
}
/** Puts the component of a page in place at once. The build does this for every page, because it writes the HTML of each. */
export const providePage = (key: PageKey, view: ComponentType) => loaded.set((s) => ({ map: { ...s.map, [key]: view } }));
export const usePageView = (key: PageKey) => useStore(loaded, (s) => s.map[key] ?? null);
