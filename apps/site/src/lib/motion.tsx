import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** How a movement is played. `fast` is a control reacting (0.14 s); `slow` is something arriving (0.5 s). */
export type Motion = 'fast' | 'slow';

/** Whether the person reading this page has asked their device for less motion. Asked in the browser, after the HTML is there. */
export function useCalm(): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    let alive = true;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { if (alive) setCalm(mq.matches); };
    change();
    mq.addEventListener('change', change);
    return () => { alive = false; mq.removeEventListener('change', change); };
  }, []);
  return calm;
}

/** How long a movement lasts, in milliseconds. Nothing moves when less motion was asked for. */
export const ms = (m: Motion, calm = false) => (calm ? 0 : m === 'fast' ? 140 : 500);

/**
 * Waits, and then stops waiting for good. A timer rather than a CSS delay, and the answer is never taken back:
 * a page that changes while somebody reads it never starts a movement and then loses the end of it.
 */
export function useLater(due: boolean, m: Motion, calm = false): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (on || calm) { if (calm) setOn(true); return; }
    if (!due) return;
    const t = setTimeout(() => setOn(true), ms(m));
    return () => clearTimeout(t);
  }, [due, m, calm, on]);
  return on;
}

/**
 * Whether this element has been seen on the screen, ever. It is asked for once and remembered, so scrolling
 * quickly past something still counts as having seen it, and an element taller than the screen is not missed
 * just because only a small part of it fits at a time.
 */
export function useSeenOnce<T extends Element>(ref: React.RefObject<T | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== 'function') { setSeen(true); return; }
    let io: IntersectionObserver | null = null;
    const reached = () => {
      const box = el.getBoundingClientRect(), height = window.innerHeight || document.documentElement.clientHeight || 0;
      // Already above the screen counts too: a jump to an anchor must not leave everything it passed invisible.
      return box.bottom <= 0 || (box.top < height * 0.92 && box.bottom > 0);
    };
    if (reached()) { setSeen(true); return; }
    io = new IntersectionObserver(([e]) => {
      if ((e?.isIntersecting && e.intersectionRatio >= 0.05) || reached()) { setSeen(true); io?.disconnect(); }
    }, { threshold: [0, 0.05, 0.12, 0.3, 0.6, 1], rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io?.disconnect();
  }, [ref, seen]);
  return seen;
}

/** Kept for callers that only need "has it been seen yet": 1 once it has, 0 before. */
export function useSeen<T extends Element>(ref: React.RefObject<T | null>): number {
  return useSeenOnce(ref) ? 1 : 0;
}

/**
 * One element that comes up the page the first time it is seen. It stays where it is after that.
 * `delay` staggers siblings; it is carried by a CSS variable and spent on the arriving animation only,
 * so controls inside it keep answering at once afterwards.
 */
export function Rise({ children, as: Tag = 'div', className = '', style, delay, ...rest }: { children: ReactNode; as?: 'div' | 'li' | 'section' | 'article' | 'figure'; className?: string; style?: CSSProperties; delay?: number } & Record<string, unknown>) {
  const ref = useRef<HTMLElement | null>(null), calm = useCalm(), on = useSeenOnce(ref) || calm, [settled, setSettled] = useState(false);
  const clean = { ...(style ?? {}) };
  let wait: string | number | undefined = delay != null ? `${delay}ms` : clean.transitionDelay;
  const waitMs = delay ?? (typeof clean.transitionDelay === 'number' ? clean.transitionDelay : typeof clean.transitionDelay === 'string' ? parseFloat(clean.transitionDelay) * (clean.transitionDelay.trim().endsWith('ms') ? 1 : 1000) : 0);
  delete clean.transitionDelay;
  useEffect(() => {
    if (!on || settled) return;
    // Once the arrival is over, its animation is put down: a filled animation would hold the element's
    // transform still and a card could no longer lift under the pointer.
    const t = setTimeout(() => setSettled(true), calm ? 0 : waitMs + 650);
    return () => clearTimeout(t);
  }, [on, calm, settled, waitMs]);
  const merged = { ...clean, ...(wait != null ? { '--rise-delay': `${wait}` } : {}) } as CSSProperties;
  return <Tag ref={(el: HTMLElement | null) => { ref.current = el; }} className={`rise ${on ? 'rise-on' : ''} ${settled ? 'rise-settled' : ''} ${className}`.trim()} style={merged} {...rest}>{children}</Tag>;
}

/** Counts up from nothing to `to`, once, when the number is on the screen. The finished number is what is in the HTML, and what a screen reader is told. */
export function Count({ to, prefix = '', suffix = '', fixed = 0, className = '' }: { to: number; prefix?: string; suffix?: string; fixed?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), calm = useCalm(), seen = useSeenOnce(ref);
  const [shown, setShown] = useState(to);
  const started = useRef(false);
  useEffect(() => {
    if (!seen || calm) { setShown(to); return; }
    if (started.current) return;
    started.current = true;
    let frame = 0;
    const t0 = performance.now(), gone = 900;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / gone));
      setShown(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [seen, calm, to]);
  const format = (v: number) => {
    const lang = typeof document !== 'undefined' ? document.documentElement.lang || 'en' : 'en';
    return (fixed > 0 ? v : Math.round(v)).toLocaleString(lang, { minimumFractionDigits: fixed, maximumFractionDigits: fixed });
  };
  return <span ref={ref} className={`count ${className}`.trim()}>{prefix}<span className="sr-only">{format(to)}</span><span aria-hidden="true" className="count-n">{format(shown)}</span>{suffix}</span>;
}
