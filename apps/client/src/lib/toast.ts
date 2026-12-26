import { createStore } from './store.ts';
import { play } from './sound.ts';

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad'; action?: { label: string; run(): void } }
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let n = 0;
export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) {
  const id = ++n; if (tone === 'bad') play('error');
  toasts.set((s) => ({ list: [...s.list.filter((x) => x.text !== text), { id, text, tone, ...(action ? { action } : {}) }].slice(-3) }));
  setTimeout(() => dismiss(id), action ? 15_000 : 3800);
}
export const dismiss = (id: number) => toasts.set((s) => ({ list: s.list.filter((x) => x.id !== id) }));
