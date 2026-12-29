import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { useT } from '../lib/i18n.ts';
import { back } from '../lib/router.ts';
import { play } from '../lib/sound.ts';
import { createStore, useStore } from '../lib/store.ts';
import { dismiss, toasts } from '../lib/toast.ts';
import { Icon } from './icons.tsx';

/** go: the main step. alt: another good choice. line: a lesser one. quiet: on the charcoal around the panels. danger: something is lost. */
export type Tone = 'go' | 'alt' | 'line' | 'quiet' | 'danger';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { tone?: Tone; icon?: string; busy?: boolean; wide?: boolean }
export function Btn({ tone = 'go', icon, busy, wide, className = '', children, onClick, disabled, ...p }: BtnProps) {
  return <button type="button" {...p} disabled={disabled || busy} aria-busy={busy || undefined} onClick={(e) => { play('tap'); onClick?.(e); }} className={`btn btn-${tone} ${wide ? 'w-full' : ''} ${className}`}>{icon && <Icon name={busy ? 'refresh' : icon} size={20} className={busy ? 'animate-spin' : ''} />}{children}</button>;
}
export function IconBtn({ icon, label, badge, className = '', size = 22, ...p }: { icon: string; label: string; badge?: number; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} {...p} className={`relative grid size-11 place-items-center rounded-md ${className || 'bg-raise hover:bg-raise-hi'}`}><Icon name={icon} size={size} />{!!badge && <span className="absolute -right-1 -top-1 min-w-5 rounded-[3px] bg-lime px-1 text-center text-xs font-bold leading-5 text-coal">{badge > 9 ? '9+' : badge}</span>}</button>;
}

export function Page({ title, sub, actions, backTo, children, narrow }: { title: string; sub?: string; actions?: ReactNode; backTo?: string; children: ReactNode; narrow?: boolean }) {
  const t = useT();
  useEffect(() => { document.title = `${title} · YEK! Arena`; scrollTo(0, 0); }, [title]);
  return <div className={`mx-auto w-full ${narrow ? 'max-w-2xl' : 'max-w-6xl'} safe-x pb-10`}>
    <header className={`flex min-h-[4.5rem] flex-wrap gap-3 ${sub ? 'items-start' : 'items-center'} pb-4 pt-[max(1rem,env(safe-area-inset-top))]`}>
      {backTo !== undefined && <IconBtn icon="back" label={t('Back')} onClick={() => back(backTo)} />}
      <div className={`min-w-min flex-1 ${sub && backTo !== undefined ? 'pt-2' : ''}`}><h1 className={`${actions ? 'text-[clamp(1.05rem,4.7vw,1.45rem)]' : 'text-[clamp(1.1rem,6vw,1.45rem)]'} leading-none sm:text-3xl`}>{title}</h1>{sub && <p className="mt-1.5 max-w-prose text-sub">{sub}</p>}</div>{actions}
    </header>{children}</div>;
}
export const Panel = ({ title, aside, children, className = '', flush }: { title?: string; aside?: ReactNode; children?: ReactNode; className?: string; flush?: boolean }) => (
  <section className={`paper ${className}`}>{title && <div className="flex min-h-12 items-center justify-between gap-3 px-4 pt-3"><h2 className="text-lg leading-tight">{title}</h2>{aside}</div>}<div className={flush ? '' : 'p-4'}>{children}</div></section>
);
export const Empty = ({ icon, title, children, action }: { icon: string; title: string; children?: ReactNode; action?: ReactNode }) => <div className="flex flex-col items-center gap-2 px-4 py-8 text-center"><Icon name={icon} size={36} className="opacity-60" /><p className="font-bold">{title}</p>{children && <p className="max-w-sm text-sub">{children}</p>}{action && <div className="mt-2">{action}</div>}</div>;
export type TagTone = 'plain' | 'lime' | 'ink' | 'bad';
export const Tag = ({ children, tone = 'plain' }: { children: ReactNode; tone?: TagTone }) => <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold ${{ plain: 'bg-dent text-sub', lime: 'bg-lime text-coal', ink: 'bg-ink text-paper', bad: 'bg-alert text-white' }[tone]}`}>{children}</span>;
export const Bar = ({ value, max, tone = 'bg-hot', track = 'bg-dent', label }: { value: number; max: number; tone?: string; track?: string; label: string }) => <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className={`h-2 overflow-hidden ${track}`}><div className={`h-full ${tone} transition-[width] duration-500`} style={{ width: `${Math.min(100, (100 * value) / Math.max(1, max))}%` }} /></div>;
export const Stat = ({ label, value }: { label: string; value: ReactNode }) => <div><dt className="text-sm text-sub">{label}</dt><dd className="wide text-xl">{value}</dd></div>;

export function Field({ label, hint, error, ...p }: { label: string; hint?: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1 block font-bold">{label}</label><input id={id} className="field" aria-describedby={hint || error ? `${id}h` : undefined} aria-invalid={!!error || undefined} {...p} />{(error || hint) && <p id={`${id}h`} className={`mt-1 text-sm ${error ? 'font-bold text-alarm' : 'text-sub'}`}>{error || hint}</p>}</div>;
}
export function Toggle({ label, hint, on, set, disabled }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void; disabled?: boolean }) {
  return <label className={`relative flex min-h-12 items-center justify-between gap-4 py-1.5 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}><span><span className="block font-bold leading-snug">{label}</span>{hint && <span className="block text-sm text-sub">{hint}</span>}</span>
    <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={disabled} onChange={(e) => { play('tap'); set(e.target.checked); }} />
    <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-[3px] transition-colors peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-hot ${on ? 'bg-hot' : 'bg-sub/50'}`}><span className={`absolute left-1 top-1 size-5 rounded-[2px] transition-transform ${on ? 'translate-x-5 bg-paper' : 'bg-ink'}`} /></span></label>;
}
export function Seg<T extends string | number>({ label, value, options, set, disabled, hideLabel }: { label: string; value: T; options: readonly (readonly [T, string])[]; set: (v: T) => void; disabled?: boolean; hideLabel?: boolean }) {
  const name = useId();
  return <fieldset disabled={disabled} className={disabled ? 'opacity-60' : ''}><legend className={hideLabel ? 'sr-only' : 'mb-1 font-bold'}>{label}</legend><div className="flex flex-wrap gap-1 rounded-md bg-dent p-1">{options.map(([v, text]) => <label key={v} className={`relative flex min-h-10 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-md px-3 text-center font-bold has-focus-visible:outline-3 has-focus-visible:outline-hot ${v === value ? 'bg-ink text-paper' : 'text-ink hover:bg-line'}`}><input type="radio" name={name} className="sr-only" checked={v === value} onChange={() => { play('tap'); set(v); }} />{text}</label>)}</div></fieldset>;
}
export function Stepper({ label, value, min, max, step = 1, set, disabled, show }: { label: string; value: number; min: number; max: number; step?: number; set: (v: number) => void; disabled?: boolean; show?: (v: number) => string }) {
  const t = useT(), b = 'grid size-11 place-items-center rounded-md bg-dent hover:bg-line disabled:opacity-40';
  return <div className={`flex min-h-12 items-center justify-between gap-3 py-1 ${disabled ? 'opacity-60' : ''}`}><span className="font-bold">{label}</span><div className="flex items-center gap-1" role="group" aria-label={label}><button type="button" className={b} disabled={disabled || value <= min} aria-label={t('Less')} onClick={() => set(Math.max(min, value - step))}><Icon name="minus" size={18} /></button><output className="wide min-w-14 text-center">{show ? show(value) : value}</output><button type="button" className={b} disabled={disabled || value >= max} aria-label={t('More')} onClick={() => set(Math.min(max, value + step))}><Icon name="plus" size={18} /></button></div></div>;
}
export function Select<T extends string>({ label, value, options, set, disabled }: { label: string; value: T; options: readonly (readonly [T, string])[]; set: (v: T) => void; disabled?: boolean }) {
  const id = useId(); return <div><label htmlFor={id} className="mb-1 block font-bold">{label}</label><select id={id} className="field" value={value} disabled={disabled} onChange={(e) => set(e.target.value as T)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></div>;
}

/** A modal built on the native dialog element, which brings focus trapping and Escape with it. */
export function Sheet({ title, onClose, children, wide, foot }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), t = useT();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  // Focus may scroll an overflow-hidden dialog. Keep scrolling and positioned inputs inside the body.
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }} className={`paper rise fixed inset-x-0 bottom-0 top-auto w-full overflow-clip rounded-b-none sm:inset-0 sm:rounded-b-md ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'} sm:m-auto sm:h-fit`}>
    <div className="flex max-h-[88dvh] flex-col"><div className="flex items-center justify-between gap-3 border-b border-line py-2 pl-4 pr-2"><h2 className="text-lg">{title}</h2><IconBtn icon="close" label={t('Close')} className="hover:bg-dent" onClick={onClose} /></div>
      <div className="relative overflow-y-auto overscroll-contain p-4">{children}</div>{foot && <div className="flex gap-2 border-t border-line p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">{foot}</div>}</div></dialog>;
}
interface Ask { text: string; detail?: string; yes: string; tone?: Tone; done: (ok: boolean) => void }
const asks = createStore<{ q: Ask | null }>({ q: null });
export const confirm = (text: string, yes: string, detail?: string, tone: Tone = 'danger') => new Promise<boolean>((done) => asks.set({ q: { text, yes, tone, done, ...(detail ? { detail } : {}) } }));
export function Overlays() {
  const { q } = useStore(asks), { list } = useStore(toasts), t = useT(), end = (ok: boolean) => { q?.done(ok); asks.set({ q: null }); };
  return <>{q && <Sheet title={q.text} onClose={() => end(false)} foot={<><Btn tone="line" className="flex-1" onClick={() => end(false)}>{t('Cancel')}</Btn><Btn tone={q.tone ?? 'danger'} className="flex-1" onClick={() => end(true)}>{q.yes}</Btn></>}><p>{q.detail ?? t('This cannot be undone.')}</p></Sheet>}
    {/* A plain fixed live region, always mounted so screen readers announce toasts added to it. No popover API: older Android WebViews throw on the popover-open pseudo-class in matches(). */}
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-auto top-[max(.75rem,env(safe-area-inset-top))] z-50 m-0 mx-auto flex w-full max-w-md flex-col gap-2 overflow-visible bg-transparent px-4 text-white">
      {list.map((x) => <div key={x.id} className={`rise pointer-events-auto flex items-center gap-3 rounded-md px-3 py-2.5 font-bold shadow-lg ${x.tone === 'bad' ? 'bg-alert text-white' : x.tone === 'good' ? 'bg-lime text-coal' : 'bg-white text-coal'}`}><span className="flex-1">{t(x.text)}</span>{x.action && <button type="button" className="min-h-9 rounded-md bg-coal px-3 text-white" onClick={() => { x.action!.run(); dismiss(x.id); }}>{x.action.label}</button>}<button type="button" aria-label={t('Dismiss')} className="grid size-8 place-items-center" onClick={() => dismiss(x.id)}><Icon name="close" size={16} /></button></div>)}
    </div></>;
}
/** Re-renders a few times a second while something counts down. */
export function useTick(everyMs: number, on = true) { const [, set] = useState(0); useEffect(() => { if (!on) return; const h = setInterval(() => set((n) => n + 1), everyMs); return () => clearInterval(h); }, [everyMs, on]); }
export const Count = ({ children, on }: { children: () => ReactNode; on?: boolean }) => { useTick(250, on ?? true); return <>{children()}</>; };
