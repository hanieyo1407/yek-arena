import { COLORS, isWild, sortHand, type Card, type Color, type GameEvent, type GameView } from '@yek/engine';
import { EMOTES, type SeatView } from '@yek/net';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '../game/session.ts';
import { useSession } from '../game/session.ts';
import { t } from '../lib/i18n.ts';
import { barColor, ms, settings, TABLE_BG, useSettings } from '../lib/settings.ts';
import { buzz, play } from '../lib/sound.ts';
import { notify } from '../platform/bridge.ts';
import { Avatar, EmoteFace, EMOTE_LABEL, TILE } from '../ui/avatars.tsx';
import { CardBack, CardFace, cardLabel, COLOR_NAME, HEX, Pip, PipIcon } from '../ui/card.tsx';
import { useSize, useWakeLock } from '../ui/hooks.ts';
import { Icon } from '../ui/icons.tsx';
import { Btn, confirm, IconBtn, Sheet, useTick } from '../ui/kit.tsx';
import { ChatSheet, ModeTag } from './parts.tsx';
import { MatchOver, RoundOver } from './Results.tsx';

const rectOf = (at: string) => document.querySelector(`[data-at="${CSS.escape(at)}"]`)?.getBoundingClientRect() ?? null;
interface Flight { id: number; from: DOMRect; to: DOMRect; delay: number }
interface Banner { id: number; text: string; bg: string }
export const SIDE_TONE = ['#dc2239', '#1b60e0', '#0a7d45', '#ffc61a', '#7a3fb0'];
/** The tone of an announcement: the call itself, news, and something gone wrong. */
const CALL = '#c6ff00', NEWS = '#fff', BAD = '#d81f3a';
const ease = 'cubic-bezier(.2,.75,.3,1)';

/** Moves an element that is already in its final place in from somewhere else on screen. */
function flyIn(el: Element | null, from: DOMRect | null | undefined, delay = 0, len = 340) {
  const dur = ms(len); if (!el || !from || !dur) return;
  const to = el.getBoundingClientRect(), dx = from.x + from.width / 2 - (to.x + to.width / 2), dy = from.y + from.height / 2 - (to.y + to.height / 2), k = Math.max(0.3, Math.min(1.2, from.width / Math.max(1, to.width)));
  el.animate([{ translate: `${dx}px ${dy}px`, scale: String(k), opacity: 0.6 }, { translate: '0 0', scale: '1', opacity: 1 }], { duration: dur, delay: ms(delay), easing: ease, fill: 'backwards' });
}

export function Game({ s }: { s: Session }) {
  const st = useSession(s), room = st.room!, g = st.game!, cfg = useSettings(), me = g.you && g.players.some((p) => p.pid === g.you) ? g.you : null;
  const [ref, { w, h }] = useSize<HTMLDivElement>(), [mainRef, area] = useSize<HTMLElement>(), [flights, setFlights] = useState<Flight[]>([]), [banner, setBanner] = useState<Banner | null>(null), [line, setLine] = useState(''), [fx, setFx] = useState<Record<string, { n: number; text: string }>>({});
  const [wild, setWild] = useState<Card | null>(null), [seven, setSeven] = useState<Card | null>(null), [lifted, setLifted] = useState<number | null>(null), [chat, setChat] = useState(false), [showRound, setShowRound] = useState(false);
  const pending = st.pendingMove, busy = !!pending || st.link !== 'online';
  const origins = useRef(new Map<number, DOMRect>()), arrivals = useRef(new Map<number, { from: DOMRect | null; delay: number }>()), seq = useRef(0);
  const seats = useMemo(() => new Map(room.seats.map((x) => [x.pid, x])), [room.seats]), name = (pid: string | null) => (pid === me ? t('You') : (seats.get(pid ?? '')?.name ?? '?'));
  const nameRef = useRef(name); nameRef.current = name;
  const myTurn = !!me && g.turn === me, teams = room.config.teams; useWakeLock(true); useEffect(() => { barColor(TABLE_BG[cfg.table]); return () => barColor(); }, [cfg.table]);

  useEffect(() => s.onEvents((ev, prev, next) => {
    const say: string[] = [], n = nameRef.current, fly: Flight[] = [], marks: Record<string, { n: number; text: string }> = {}; let show: [string, string] | null = null;
    const mine = next.you, pile = rectOf('pile'), mark = (pid: string, text: string) => { marks[pid] = { n: ++seq.current, text }; };
    const deal = ev.some((e) => e.e === 'deal');
    for (const e of ev) one(e);
    function one(e: GameEvent) {
      switch (e.e) {
        case 'deal': play('deal'); next.hand.forEach((c, i) => arrivals.current.set(c.id, { from: pile, delay: i * 55 })); next.players.filter((p) => p.pid !== mine && p.inRound).forEach((p, i) => { const to = rectOf(p.pid); if (pile && to) for (let k = 0; k < 3; k++) fly.push({ id: ++seq.current, from: pile, to, delay: k * 120 + i * 40 }); }); say.push(t('Round {n} begins', { n: next.roundNo })); break;
        case 'play': {
          if (!origins.current.has(e.card.id)) { const r = rectOf(e.pid); if (r) origins.current.set(e.card.id, r); }
          play(e.card.k === 'draw2' || e.card.k === 'wild4' ? 'hit' : 'play'); if (e.jump) mark(e.pid, t('Jump in'));
          say.push(isWild(e.card) ? t('{name}: {card}, now {color}', { name: n(e.pid), card: cardLabel(e.card), color: t(COLOR_NAME[e.color]).toLowerCase() }) : t('{name}: {card}', { name: n(e.pid), card: cardLabel(e.card) })); break;
        }
        case 'draw':
          if (e.pid === mine) { (e.cards ?? []).forEach((c, i) => arrivals.current.set(c.id, { from: pile, delay: i * 90 })); if (e.why !== 'turn') buzz([30, 40, 30]); }
          else { const to = rectOf(e.pid); if (pile && to) for (let k = 0; k < Math.min(e.n, 6); k++) fly.push({ id: ++seq.current, from: pile, to, delay: k * 90 }); }
          if (!deal) play('draw'); if (e.why !== 'turn') mark(e.pid, `+${e.n}`); say.push(t('{name}: draws {n}', { name: n(e.pid), n: e.n })); break;
        case 'skip': play('skip'); mark(e.pid, t('Skipped')); break;
        case 'reverse': play('reverse'); show = [t('Reverse'), NEWS]; break;
        case 'uno': play('uno'); mark(e.pid, 'YEK!'); show = [`${n(e.pid)}: YEK!`, CALL]; break;
        case 'caught': play('caught'); show = [t('{name} forgot to call YEK!', { name: n(e.pid) }), BAD]; break;
        case 'challenge': play(e.guilty ? 'uno' : 'caught'); show = [e.guilty ? t('Bluff! {name} pays for it', { name: n(e.target) }) : t('It was fair. The challenge fails'), e.guilty ? CALL : BAD]; break;
        case 'swap': case 'rotate': { show = [e.e === 'swap' ? t('{a} swaps hands with {b}', { a: n(e.a), b: n(e.b) }) : t('All hands move along'), NEWS]; const from = e.e === 'swap' ? (mine === e.a ? rectOf(e.b) : mine === e.b ? rectOf(e.a) : null) : null; if (e.e === 'rotate' || from) next.hand.forEach((c, i) => arrivals.current.set(c.id, { from: from ?? rectOf('pile'), delay: i * 40 })); break; }
        case 'reshuffle': play('deal'); say.push(t('The discard pile is shuffled back in')); break;
        case 'win': show = null; break;
        default:
      }
    }
    if (say.length) setLine(say.slice(-2).join(' · ')); if (show) setBanner({ id: ++seq.current, text: show[0], bg: show[1] });
    if (fly.length && ms(300)) setFlights((x) => [...x.slice(-30), ...fly]); if (Object.keys(marks).length) setFx((x) => ({ ...x, ...marks }));
    if (next.turn === mine && mine && (prev?.turn !== mine || deal)) { play('turn'); buzz(25); if (settings.get().notify) void notify(t('Your turn'), 'YEK! Arena'); }
  }), [s]);
  useEffect(() => { if (!banner) return; const h = setTimeout(() => setBanner(null), 1300); return () => clearTimeout(h); }, [banner]);
  useEffect(() => { setWild(null); setSeven(null); }, [g.v, g.roundNo]);
  // Let the last card land before the summary covers the table.
  const ended = !!g.reveal; useEffect(() => { if (!ended) { setShowRound(false); return; } const h = setTimeout(() => setShowRound(true), Math.max(500, ms(1300))); return () => clearTimeout(h); }, [ended, g.roundNo]);

  const send = (m: Parameters<Session['move']>[0]) => s.move(m, g);
  const go = (c: Card, extra: { color?: Color; target?: string } = {}) => {
    if (busy) return;
    const r = document.querySelector(`[data-card="${c.id}"]`)?.getBoundingClientRect();
    if (r) origins.current.set(c.id, r);
    setWild(null); setSeven(null); setLifted(null);
    void send({ t: 'play', card: c.id, ...extra }).then((ok) => {
      if (!ok && origins.current.get(c.id) === r) origins.current.delete(c.id);
    });
  };
  const choose = (c: Card) => {
    if (busy) return;
    if (!g.playable.includes(c.id)) { setLifted(lifted === c.id ? null : c.id); if (myTurn) { buzz([15, 30, 15]); setLine(t('{card} does not fit here', { card: cardLabel(c) })); } return; }
    if (isWild(c) && g.hand.length > 1) return setWild(c); if (isWild(c)) return go(c, { color: 'red' });
    if (c.k === 'num' && c.n === 7 && g.rules.sevenZero && g.hand.length > 1) { const others = g.players.filter((p) => p.inRound && p.pid !== me); return others.length === 1 ? go(c, { target: others[0]!.pid }) : setSeven(c); }
    go(c);
  };
  const canDraw = myTurn && g.phase === 'turn' && !(g.rules.forcePlay && g.playable.length > 0 && !g.pending), canPass = myTurn && g.phase === 'drawn' && !g.rules.forcePlay;
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select')) return; const k = e.key.toLowerCase();
    if (wild) { const i = '1234'.indexOf(k); if (i >= 0) go(wild, { color: COLORS[i]! }); else if (k === 'escape') setWild(null); return; }
    if (document.querySelector('dialog[open]')) return;
    if (k === 'arrowleft' || k === 'arrowright') { const b = [...document.querySelectorAll<HTMLElement>('[data-card]')]; if (!b.length) return; const i = b.indexOf(document.activeElement as HTMLElement); b[(i < 0 ? 0 : i + (k === 'arrowright' ? 1 : -1) + b.length) % b.length]!.focus(); e.preventDefault(); }
    else if (k === 'd') { if (g.phase === 'challenge' && myTurn) void send({ t: 'accept' }); else if (canDraw) void send({ t: 'draw' }); } else if (k === 'p' && canPass) void send({ t: 'pass' }); else if (k === 'u' && g.canUno) void send({ t: 'uno' });
    else if (k === 'c') { const v = g.players.find((p) => p.vulnerable && p.pid !== me); if (myTurn && g.phase === 'challenge') void send({ t: 'challenge' }); else if (v && me) void send({ t: 'catch', target: v.pid }); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  const mineAt = g.players.findIndex((p) => p.pid === me), order = mineAt < 0 ? g.players : [...g.players.slice(mineAt + 1), ...g.players.slice(0, mineAt)];
  const short = h > 0 && h < 480, strip = w < 640 || short, cw = short ? 62 : w < 640 ? Math.min(88, w * 0.205) : Math.min(108, h * 0.135), n = order.length;
  // Phones show the others in rows above the piles, and the piles take whatever height is left.
  const cols = w >= 640 || n <= 4 ? n : Math.ceil(n / 2), rows = Math.ceil(n / Math.max(1, cols)), slot = Math.min(104, (w - 12) / Math.max(1, cols)), face = !strip ? 58 : slot < 72 || (short && n > 5) || area.h < 260 ? 36 : rows > 1 || slot < 90 || short ? 42 : 56;
  const pw = strip ? Math.max(38, Math.min(short ? 60 : cw * 1.06, (area.h - rows * (face + 28) - (short ? 58 : 84)) / 1.5)) : cw * 1.06, gapH = short || pw < 60 ? 24 : 46;
  const self = g.players.find((p) => p.pid === me), hand = cfg.sortHand ? sortHand(g.hand) : g.hand, seat = (p: GameView['players'][number]) => <Seat key={p.pid} p={p} seat={seats.get(p.pid)} g={g} s={s} teams={teams} size={face} width={strip ? slot : n > 7 ? 78 : 96} fx={fx[p.pid]} emote={st.emotes[p.pid]?.id} canCatch={!!me && p.vulnerable && (!teams || p.side !== self?.side)} onCatch={() => void send({ t: 'catch', target: p.pid })} />;
  const leave = async () => { const live = room.phase === 'match' && !!me; if (live && !(await confirm(t('Leave this match?'), t('Leave'), room.ranked ? t('Leaving a ranked match counts as a loss.') : t('A computer takes your seat and the match counts as lost.')))) return; await s.act('leave', {}); };
  const status = !me ? t('You are watching') : self && !self.inRound ? t('You sit this one out') : !myTurn ? (g.playable.length ? t('You can jump in') : g.turn ? t('{name} to play', { name: name(g.turn) }) : '') : g.phase === 'challenge' ? t('{name} played Wild Draw Four', { name: name(g.w4By) }) : g.pending ? (g.playable.length ? t('Stack a card or take {n}', { n: g.pending }) : t('You must take {n}', { n: g.pending })) : g.phase === 'drawn' ? t('Play the card you drew?') : g.playable.length ? t('Your turn') : t('No card fits. Draw one');
  const lag = st.link !== 'online';

  return <div ref={ref} className="fixed inset-0 flex select-none flex-col overflow-hidden bg-stage" data-table={cfg.table} data-testid="table">
    <div className="table-mark" />
    <header className="safe-x relative z-10 flex items-center gap-2 pb-1 pt-[max(.5rem,env(safe-area-inset-top))]">
      <IconBtn icon="exit" data-back label={t('Leave')} onClick={() => void leave()} /><ModeTag mode={s.mode} />
      <div className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight"><b>{g.legs ? t('Leg {n} of {m}', { n: g.roundNo, m: g.legs }) : g.target.kind === 'rounds' && g.format !== 'survival' ? t('Round {n} of {m}', { n: g.roundNo, m: g.target.n }) : t('Round {n}', { n: g.roundNo })}</b>{room.spectators.length > 0 && <span className="ml-2 inline-flex items-center gap-1 align-bottom text-white/85"><Icon name="eye" size={16} />{room.spectators.length}</span>}</div>
      {!me && <span className="hidden text-sm font-bold sm:inline">{room.config.name}</span>}
      <IconBtn icon={cfg.sound ? 'sound' : 'mute'} label={cfg.sound ? t('Mute') : t('Sound on')} onClick={() => settings.set({ sound: !cfg.sound })} />
      {s.mode !== 'local' && <IconBtn icon="chat" label={t('Chat')} badge={st.unread} onClick={() => setChat(true)} />}
    </header>
    {teams && <TeamScores g={g} room={room} />}
    <main ref={mainRef} className="relative flex min-h-0 flex-1 flex-col">
      {strip ? <div className="relative z-10 mx-auto flex max-w-full flex-wrap items-start justify-center gap-y-1 pt-1" style={{ width: cols * slot + 1 }}>{order.map(seat)}</div>
        : order.map((p, i) => { const n = order.length, spread = n === 1 ? 0 : Math.min(76, 30 + n * 8), a = ((-90 + (n === 1 ? 0 : -spread + (2 * spread * i) / (n - 1))) * Math.PI) / 180; return <div key={p.pid} className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${50 + 42 * Math.cos(a)}%`, top: `${62 + 48 * Math.sin(a)}%` }}>{seat(p)}</div>; })}
      <div className={strip ? 'relative m-auto flex items-center gap-5 pb-1' : 'absolute left-1/2 top-[58%] flex -translate-x-1/2 -translate-y-1/2 items-center gap-5'} data-testid="piles">
        <Ring color={g.color} dir={g.dir} w={pw * 2.75 + 20} h={pw * 1.5 + gapH} />
        <button type="button" data-at="pile" data-testid="pile" aria-busy={pending?.t === 'draw'} disabled={!canDraw || busy} aria-label={g.pending ? t('Take {n}', { n: g.pending }) : t('Draw a card')} onClick={() => void send({ t: 'draw' })} className={`relative rounded-lg ${canDraw && !g.playable.length ? 'pulse' : ''}`} style={{ width: pw }}><CardBack className="absolute -left-1 -top-1" /><CardBack className="relative" /><span className="wide absolute -left-2 -top-2.5 rounded-[3px] bg-white px-1.5 text-sm leading-5 text-coal">{g.drawCount}</span></button>
        <div data-at="discard" className="relative" style={{ width: pw, height: pw * 1.5 }}>
          {g.recent.map((c, i) => <Discarded key={`${g.roundNo}-${c.id}`} card={c} color={i === g.recent.length - 1 ? g.color : null} from={() => { const r = origins.current.get(c.id); origins.current.delete(c.id); return r; }} />)}
        </div>
        {g.color && <div className={`absolute left-1/2 top-full z-[5] flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-coal px-2.5 py-0.5 text-sm font-bold ${gapH < 46 ? 'mt-0' : 'mt-2.5'}`} data-testid="color"><PipIcon color={g.color} />{t(COLOR_NAME[g.color])}</div>}
        {g.pending > 0 && <span className="wide absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 shadow-lg rounded-md bg-alert px-2.5 py-1 text-2xl text-white" aria-label={t('{n} cards are due', { n: g.pending })}>+{g.pending}</span>}
      </div>
      {banner && <div key={banner.id} className="pointer-events-none absolute inset-0 z-20 grid place-items-center"><div className="pop wide max-w-[90%] rounded-lg px-5 py-2.5 text-center text-xl shadow-xl sm:text-3xl" style={{ background: banner.bg, color: banner.bg === BAD ? '#fff' : '#141416' }}>{banner.text}</div></div>}
      {lag && <div className="absolute inset-x-0 bottom-2 z-30 mx-auto flex w-fit items-center gap-2 rounded-lg bg-white px-4 py-2 font-bold text-coal" role="status"><Icon name="refresh" className="animate-spin" size={18} />{t('Connection lost. Reconnecting…')}</div>}
    </main>
    {me ? <footer className={`relative z-10 ${short ? 'flex items-end gap-2 safe-x' : ''} pb-[env(safe-area-inset-bottom)]`}>
      <div className={short ? 'mb-2 w-24 shrink-0' : 'safe-x flex items-center gap-3 pb-1'}>
        <Me p={self!} seat={seats.get(me)} g={g} s={s} fx={fx[me]} emote={st.emotes[me]?.id} short={short} />
        {!short && <><p className="min-w-0 flex-1 text-[.95rem] font-bold leading-tight" aria-live="polite" data-testid="status">{status}<span className="block truncate text-sm font-normal text-white/80">{line}</span></p><Actions /></>}
      </div>
      <Hand busy={busy} pendingCard={pending?.t === 'play' ? pending.card : null} cards={hand} playable={g.playable} live={myTurn || g.playable.length > 0} w={cw} lifted={lifted} onLift={setLifted} onPick={choose} arrivals={arrivals.current} onFlick={(c) => { if (g.playable.includes(c.id)) choose(c); }} />
      {short && <div className="mb-2 w-32 shrink-0"><p className="mb-1 text-sm font-bold leading-tight" aria-live="polite">{status}</p><Actions /></div>}
    </footer> : <footer className="safe-x relative z-10 pb-[max(.75rem,env(safe-area-inset-bottom))] text-center"><p className="font-bold" aria-live="polite">{status}</p><p className="text-sm text-white/85">{line}</p></footer>}

    {flights.map((f) => <FlyingBack key={f.id} f={f} done={() => setFlights((x) => x.filter((y) => y.id !== f.id))} />)}
    {wild && <ColorPicker hand={g.hand.filter((c) => c.id !== wild.id)} pick={(c) => go(wild, { color: c })} cancel={() => setWild(null)} />}
    {seven && <Sheet title={t('Swap hands with')} onClose={() => setSeven(null)}><div className="grid gap-2">{g.players.filter((p) => p.inRound && p.pid !== me).map((p) => <button key={p.pid} type="button" className="btn btn-line justify-start" onClick={() => go(seven, { target: p.pid })}><Avatar id={seats.get(p.pid)?.avatar ?? 'fox'} size={34} /><span className="flex-1 text-left">{name(p.pid)}</span><span className="wide">{p.count}</span></button>)}</div></Sheet>}
    {chat && <ChatSheet s={s} onClose={() => setChat(false)} />}
    {showRound && g.reveal && !st.result && g.status !== 'over' && <RoundOver g={g} seats={seats} teams={room} s={s} />}
    {st.result && (showRound || !g.reveal) && <MatchOver s={s} />}
  </div>;

  function Actions() {
    const b = short ? 'min-h-10 px-2 text-sm' : '';
    return <div className={`flex ${short ? 'flex-col gap-1.5' : 'items-center gap-2'}`}>
      {g.canUno && <button type="button" data-testid="uno" onClick={() => void send({ t: 'uno' })} className={`btn btn-go wide pulse ${b} ${short ? '' : 'min-h-14 text-lg'}`}>YEK!</button>}
      {myTurn && g.phase === 'challenge' && <><Btn tone="go" className={b} data-testid="challenge" busy={pending?.t === 'challenge'} disabled={busy} onClick={() => void send({ t: 'challenge' })}>{t('Challenge')}</Btn><Btn tone="alt" className={b} data-testid="accept" busy={pending?.t === 'accept'} disabled={busy} onClick={() => void send({ t: 'accept' })}>{t('Take {n}', { n: g.pending })}</Btn></>}
      {canDraw && <Btn tone="alt" className={b} data-testid="draw" busy={pending?.t === 'draw'} disabled={busy} onClick={() => void send({ t: 'draw' })}>{g.pending ? t('Take {n}', { n: g.pending }) : t('Draw')}</Btn>}
      {canPass && <Btn tone="alt" className={b} data-testid="pass" busy={pending?.t === 'pass'} disabled={busy} onClick={() => void send({ t: 'pass' })}>{t('Pass')}</Btn>}
    </div>;
  }
}

/** The direction of play, as a track around both piles. The dashes run the way the turn does, and so do the arrowheads. */
function Ring({ color, dir, w, h }: { color: Color | null; dir: 1 | -1; w: number; h: number }) {
  const x = w / 2, y = h / 2, r = h * 0.2, track = `M${r - x} ${-y}H${x - r}L${x} ${r - y}V${y - r}L${x - r} ${y}H${r - x}L${-x} ${y - r}V${r - y}Z`, a = Math.max(5, h * 0.055), stroke = color ? HEX[color] : '#fff', head = (cx: number, cy: number, d: number) => <path d={`M${cx - d * a} ${cy - a * 1.3}L${cx + d * a} ${cy}L${cx - d * a} ${cy + a * 1.3}`} />;
  return <svg viewBox={`${-x - 8} ${-y - 14} ${w + 16} ${h + 28}`} width={w + 16} height={h + 28} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2" aria-label={dir === 1 ? t('Play runs clockwise') : t('Play runs anticlockwise')} role="img"><g fill="none" stroke="#fff" strokeLinejoin="miter"><path d={track} strokeWidth="12" stroke="#0b0b0d" opacity=".55" /><path d={track} strokeWidth="7" stroke={stroke} /><path d={track} strokeWidth="2.5" strokeDasharray="2 14" className={dir === 1 ? 'flow-cw' : 'flow-ccw'} /><g strokeWidth="4.5">{[-1, 1].map((k) => <g key={k}>{head((k * w) / 5, -y, dir)}{head(k * Math.max(w / 5, Math.min(x - r - 6, 48)), y, -dir)}</g>)}</g></g></svg>;
}
function Discarded({ card, color, from }: { card: Card; color: Color | null; from: () => DOMRect | undefined }) {
  const ref = useRef<HTMLDivElement>(null); useLayoutEffect(() => flyIn(ref.current, from()), []);
  return <div ref={ref} className="absolute inset-0" style={{ transform: `rotate(${((card.id * 47) % 25) - 12}deg)` }}><CardFace card={card} picked={isWild(card) ? color : null} /></div>;
}
function FlyingBack({ f, done }: { f: Flight; done: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const at = (r: DOMRect) => `translate(${r.x + r.width / 2 - 20}px, ${r.y + r.height / 2 - 30}px)`, a = ref.current!.animate([{ transform: `${at(f.from)} rotate(0)`, opacity: 1 }, { transform: `${at(f.to)} rotate(200deg) scale(.7)`, opacity: 0.7 }], { duration: ms(330), delay: ms(f.delay), easing: ease, fill: 'both' }); a.onfinish = done; return () => { a.onfinish = null; a.cancel(); }; }, []);
  return <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-30 w-10"><CardBack /></div>;
}

function Hand({ busy, pendingCard, cards, playable, live, w, lifted, onLift, onPick, onFlick, arrivals }: { busy: boolean; pendingCard: number | null; cards: Card[]; playable: number[]; live: boolean; w: number; lifted: number | null; onLift: (id: number) => void; onPick: (c: Card) => void; onFlick: (c: Card) => void; arrivals: Map<number, { from: DOMRect | null; delay: number }> }) {
  const [ref, { w: room }] = useSize<HTMLDivElement>(), box = useRef<HTMLDivElement>(null), n = cards.length, least = room < 640 || matchMedia('(pointer: coarse)').matches ? 44 : 27, fit = (edge: number) => (n > 1 ? (room - 2 * edge - w) / (n - 1) : 0);
  // The outer cards of a fan lean outwards, so it needs more room at the sides. A hand too big for that lies straight and scrolls.
  // Overlapping cards are tappable only on the strip the next card leaves uncovered, so on small screens and touch screens that strip is never narrower than 44px: a bigger hand scrolls instead.
  const lean = Math.min(2.2, 26 / n), wide = Math.max(14, w * 1.5 * Math.sin((lean * (n - 1) * Math.PI) / 360) + 2), fan = n <= 16 && (n < 2 || fit(wide) >= least), pad = fan ? wide : 14;
  const step = Math.max(Math.min(w * 0.84, fit(pad)), least), total = w + step * Math.max(0, n - 1), start = Math.max(pad, (room - total) / 2);
  // When every card that fits is out of sight, bring the first one into view.
  const fits = live ? playable.join() : ''; useEffect(() => {
    const el = box.current?.parentElement, at = cards.flatMap((c, i) => (playable.includes(c.id) ? [start + i * step] : [])); if (!fits || !el || !at.length || at.some((x) => x >= el.scrollLeft && x + least <= el.scrollLeft + room)) return;
    el.scrollTo({ left: at[0]! - room / 2, behavior: settings.get().motion === 'full' ? 'smooth' : 'auto' });
  }, [fits, room]);
  // A hand that fits does not pan sideways at all, so a slightly diagonal tap (or a flick up) is never taken away as a scroll.
  return <div ref={ref} className="no-bar relative min-w-0 flex-1 touch-pan-x overflow-x-auto overflow-y-hidden" style={{ height: w * 1.5 + 40, touchAction: room > 0 && total + 2 * pad <= room ? 'none' : undefined }} data-testid="hand" role="group" aria-label={t('Your hand')}>
    <div ref={box} className="relative h-full" style={{ width: Math.max(total + 2 * pad, 1) }}>{room > 0 && cards.map((c, i) => <HandCard key={c.id} busy={busy} pending={pendingCard === c.id} card={c} w={w} x={start + i * step} tilt={fan ? (i - (n - 1) / 2) * lean : 0} ok={playable.includes(c.id)} live={live} up={lifted === c.id} lift={onLift} pick={onPick} flick={onFlick} arrive={arrivals} />)}</div></div>;
}
function HandCard({ busy, pending, card, w, x, tilt, ok, live, up, lift, pick, flick, arrive }: { busy: boolean; pending: boolean; card: Card; w: number; x: number; tilt: number; ok: boolean; live: boolean; up: boolean; lift: (id: number) => void; pick: (c: Card) => void; flick: (c: Card) => void; arrive: Map<number, { from: DOMRect | null; delay: number }> }) {
  const ref = useRef<HTMLButtonElement>(null), start = useRef<[number, number] | null>(null), flicked = useRef(false), base = (ok && live ? 12 : 0) + (up ? 14 : 0) - Math.abs(tilt) * 0.6;
  useLayoutEffect(() => { const a = arrive.get(card.id); if (a) { arrive.delete(card.id); flyIn(ref.current, a.from, a.delay); } }, [card.id]);
  // Without the one-tap setting the first touch lifts a card and the second one plays it. Keyboards always play directly.
  const click = (e: React.MouseEvent) => { if (flicked.current) { flicked.current = false; return; } if (!settings.get().oneTap && e.detail > 0 && ok && !up) { play('tap'); lift(card.id); } else pick(card); };
  return <button ref={ref} type="button" disabled={busy} aria-busy={pending} data-card={card.id} data-playable={ok || undefined} data-lifted={up || undefined} aria-label={ok ? t('{card}, can be played', { card: cardLabel(card) }) : cardLabel(card)} onClick={click} className={`hand-card ${live && !ok ? 'brightness-[.72]' : ''}`} style={{ width: w, transform: `translate(${x}px, calc(${-base}px - var(--lift, 0px))) rotate(${tilt}deg)` }}
    onPointerDown={(e) => { start.current = [e.clientX, e.clientY]; flicked.current = false; }} onPointerUp={(e) => { const p = start.current; start.current = null; if (p && p[1] - e.clientY > 45 && Math.abs(p[0] - e.clientX) < 60) { flicked.current = true; flick(card); setTimeout(() => { flicked.current = false; }, 60); } }}><CardFace card={card} /></button>;
}

type P = GameView['players'][number];
function TimerRing({ g, s, size, pid }: { g: GameView; s: Session; size: number; pid: string }) {
  const on = g.turn === pid && g.deadline !== null && g.rules.turnSeconds > 0; useTick(250, on); if (g.turn !== pid) return null;
  const left = on ? Math.max(0, s.left(g.deadline) ?? 0) : 1, all = on ? g.rules.turnSeconds * 1000 : 1, k = Math.min(1, left / all), hot = on && left < 6000;
  return <svg viewBox="-6 -6 76 76" width={size + 12} height={size + 12} className="absolute -left-1.5 -top-1.5" role="img" aria-label={on ? t('{n} seconds left', { n: Math.ceil(left / 1000) }) : t('On turn')}><g transform="translate(-3 -3) scale(1.094)" fill="none"><path d={TILE} stroke="#141416" strokeWidth="7" /><path d={TILE} stroke={hot ? '#ff5468' : '#c6ff00'} strokeWidth="4.5" pathLength="1" strokeDasharray={`${k} 1`} style={{ transition: 'stroke-dasharray .25s linear' }} /></g></svg>;
}
function Marks({ p, fx, emote }: { p: P; fx?: { n: number; text: string } | undefined; emote?: string | undefined }) {
  return <>{fx && <span key={fx.n} className="pop wide pointer-events-none absolute -top-1 left-1/2 z-20 -ml-10 w-20 rounded bg-lime py-0.5 text-center text-sm text-coal">{fx.text}</span>}{emote && <span className="rise pointer-events-none absolute -right-5 -top-5 z-20" role="img" aria-label={t(EMOTE_LABEL(emote))}><EmoteFace id={emote} /></span>}{p.uno && <span className="wide absolute -bottom-1.5 left-1/2 z-10 -translate-x-1/2 rounded-[3px] bg-lime px-1.5 text-[.7rem] leading-4 text-coal">YEK!</span>}</>;
}
function Seat({ p, seat, g, s, teams, size, width, fx, emote, canCatch, onCatch }: { p: P; seat: SeatView | undefined; g: GameView; s: Session; teams: boolean; size: number; width: number; fx?: { n: number; text: string } | undefined; emote?: string | undefined; canCatch: boolean; onCatch: () => void }) {
  const small = size < 50, robot = !!(seat?.bot || seat?.autopilot), turn = g.turn === p.pid, away = seat && !seat.connected && !seat.bot, info = `${seat?.name ?? '?'}: ${t('{n} cards', { n: p.count })}${turn ? `, ${t('On turn')}` : ''}${away ? `, ${t('Connection lost')}` : ''}`;
  return <div data-at={p.pid} data-testid="seat" className={`flex shrink-0 flex-col items-center px-0.5 ${p.inRound ? '' : 'opacity-50'}`} style={{ width }} aria-label={info} role="group">
    <div className="relative" style={{ width: size, height: size }}><Avatar id={seat?.avatar ?? 'robot'} frame={seat?.frame} size={size} dim={!!away} /><TimerRing g={g} s={s} size={size} pid={p.pid} /><Marks p={p} fx={fx} emote={emote} />
      <span className={`wide absolute -right-3 top-1/2 grid -translate-y-1/2 place-items-center rounded-[3px] ${small ? 'h-7 w-5 text-sm' : 'h-9 w-6 text-base'} ${p.count === 1 ? 'bg-lime text-coal' : 'bg-white text-coal'}`} aria-hidden="true">{p.count}</span>{robot && width < 84 && <span className="absolute -bottom-1 -left-1.5 rounded bg-coal p-px"><Icon name="robot" size={13} /></span>}</div>
    <div className={`mt-1 flex max-w-full items-center gap-1 rounded px-1 text-xs font-bold leading-5 ${turn ? 'bg-lime text-coal' : 'bg-raise'}`}>{teams && <span className="grid size-3.5 shrink-0 place-items-center rounded-[3px] text-[.6rem] leading-none text-white" style={{ background: SIDE_TONE[p.side] }}>{p.side + 1}</span>}{robot && width >= 84 && <Icon name="robot" size={13} />}{away && <Icon name="signal" size={13} />}<span className="truncate">{seat?.name}</span></div>
    {canCatch && <button type="button" data-testid="catch" onClick={onCatch} className="btn btn-go pulse mt-1 min-h-9 px-3 py-1 text-sm">{t('Catch!')}</button>}
  </div>;
}
function Me({ p, seat, g, s, fx, emote, short }: { p: P; seat: SeatView | undefined; g: GameView; s: Session; fx?: { n: number; text: string } | undefined; emote?: string | undefined; short: boolean }) {
  const [open, set] = useState(false), size = short ? 46 : 52;
  return <div className={`relative shrink-0 ${short ? 'mx-auto w-fit' : ''}`} data-at={p.pid}><button type="button" className="relative block" style={{ width: size, height: size }} aria-label={t('Send an expression')} aria-expanded={open} onClick={() => set(!open)}><Avatar id={seat?.avatar ?? 'fox'} frame={seat?.frame} size={size} /></button><TimerRing g={g} s={s} size={size} pid={p.pid} /><Marks p={p} fx={fx} emote={emote} />
    {open && <div className="paper rise absolute bottom-full left-0 z-40 mb-3 grid w-56 grid-cols-4 gap-1 p-2">{EMOTES.map((e) => <button key={e} type="button" aria-label={t(EMOTE_LABEL(e))} title={t(EMOTE_LABEL(e))} className="grid size-12 place-items-center rounded-md hover:bg-dent" onClick={() => { set(false); void s.act('emote', { id: e }); }}><EmoteFace id={e} size={38} /></button>)}</div>}</div>;
}
function TeamScores({ g, room }: { g: GameView; room: { teams: ({ tag: string; name: string } | null)[] } }) {
  return <div className="safe-x relative z-10 flex flex-wrap justify-center gap-1.5 pb-1" aria-label={t('Team scores')}>{g.sides.map((x) => <span key={x.idx} className={`flex items-center gap-1.5 rounded px-2 py-0.5 text-sm font-bold ${x.outAt !== null ? 'opacity-50 line-through' : ''}`} style={{ background: SIDE_TONE[x.idx], color: x.idx === 3 ? '#141416' : '#fff' }}>{room.teams[x.idx]?.tag ?? t('Team {n}', { n: x.idx + 1 })}<span className="wide">{g.format === 'survival' ? t('{n} lives', { n: x.lives }) : x.score}</span></span>)}</div>;
}
function ColorPicker({ hand, pick, cancel }: { hand: Card[]; pick: (c: Color) => void; cancel: () => void }) {
  const first = useRef<HTMLButtonElement>(null), count = (c: Color) => hand.filter((x) => x.c === c).length, best = [...COLORS].sort((a, b) => count(b) - count(a))[0]!; useEffect(() => first.current?.focus(), []);
  return <div className="absolute inset-0 z-40 grid place-items-center bg-black/55" role="dialog" aria-modal="true" aria-label={t('Choose a colour')} onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}><div className="rise text-center"><p className="wide mb-3 text-xl">{t('Choose a colour')}</p>
    <div className="grid grid-cols-2 gap-2">{COLORS.map((c, i) => <button key={c} ref={c === best ? first : undefined} type="button" data-testid={`pick-${c}`} onClick={() => pick(c)} className={`flex size-32 flex-col items-center justify-center gap-1 text-lg font-bold short:size-24 -outline-offset-8! outline-white! sm:size-40 ${['', '[clip-path:polygon(0_0,calc(100%-22px)_0,100%_22px,100%_100%,0_100%)]', '[clip-path:polygon(0_0,100%_0,100%_100%,22px_100%,0_calc(100%-22px))]', ''][i]}`} style={{ background: HEX[c], color: c === 'yellow' ? '#141416' : '#fff' }}><svg viewBox="-6 -6 12 12" width="34" height="34" aria-hidden="true"><Pip color={c} r={5} /></svg>{t(COLOR_NAME[c])}<span className="text-sm font-normal">{t('{n} in hand', { n: count(c) })}</span></button>)}</div>
    <button type="button" className="btn btn-quiet mt-4" onClick={cancel}>{t('Cancel')}</button></div></div>;
}
