import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null), [size, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => { const e = ref.current; if (!e) return; const read = () => set((s) => (s.w === e.clientWidth && s.h === e.clientHeight ? s : { w: e.clientWidth, h: e.clientHeight })); read(); const o = new ResizeObserver(read); o.observe(e); return () => o.disconnect(); }, []);
  return [ref, size] as const;
}
/** Keeps the screen on during a match, where the system allows it. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return; let lock: WakeLockSentinel | null = null, gone = false;
    const take = () => { if (document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    take(); document.addEventListener('visibilitychange', take); return () => { gone = true; document.removeEventListener('visibilitychange', take); void lock?.release(); };
  }, [on]);
}
