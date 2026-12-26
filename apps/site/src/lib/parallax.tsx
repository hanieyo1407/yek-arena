import { useEffect, useRef, useState } from 'react';
import { useCalm } from './motion.tsx';

/**
 * How far an element has been scrolled past, as a number between 0 and 1, so the caller can drift a picture
 * a little against the page. A page that asks for less motion never moves at all.
 */
export function useParallax<T extends HTMLElement>() {
  const ref = useRef<T>(null), calm = useCalm(), [par, setPar] = useState(0);
  useEffect(() => {
    if (calm) { setPar(0); return; }
    let frame = 0;
    const read = () => {
      frame = 0;
      const el = ref.current?.closest('.hero') ?? ref.current?.parentElement;
      const box = el?.getBoundingClientRect();
      if (!box) return;
      // 0 while the element is wholly on the screen, 1 when it has gone past the top of it.
      const gone = Math.max(0, Math.min(1, -box.top / Math.max(1, box.height)));
      setPar(Math.round(gone * 100) / 100);
    };
    const on = () => { if (!frame) frame = requestAnimationFrame(read); };
    read();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); if (frame) cancelAnimationFrame(frame); };
  }, [calm, ref]);
  return { ref, par, calm };
}
