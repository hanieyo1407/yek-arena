import { type Card, type Color } from './cards.ts';
import { type Format, type Match, type RevealedHands, type RoundSummary, type Side } from './match.ts';
import { canUno, playableCards, topCard, type GameEvent, type Phase } from './round.ts';
import type { Rules } from './rules.ts';

export interface PlayerPublic { pid: string; side: number; count: number; uno: boolean; vulnerable: boolean; inRound: boolean; roundsWon: number }

/** Everything one participant is allowed to know. `you` is null for spectators. */
export interface GameView {
  matchId: string; v: number; you: string | null;
  format: Format; target: Match['cfg']['target']; roundNo: number; legs: number | null; status: Match['status'];
  players: PlayerPublic[]; sides: Side[]; rules: Rules;
  hand: Card[]; playable: number[]; canUno: boolean;
  top: Card | null; recent: Card[]; color: Color | null; turn: string | null; dir: 1 | -1; phase: Phase;
  pending: number; drawnId: number | null; w4By: string | null; drawCount: number;
  winner: number | null; roundWinner: string | null; history: RoundSummary[];
  /** Hands are only revealed once the round is over. */
  reveal: RevealedHands | null;
  /** Epoch ms on the host clock, filled in by the host. */
  deadline: number | null; hostNow: number;
}

export function viewFor(m: Match, pid: string | null): GameView {
  const r = m.round, seat = r && pid ? r.seats.findIndex((s) => s.pid === pid) : -1, mine = seat >= 0 ? r!.seats[seat]! : null;
  const over = r?.phase === 'over', live = !!r && !over;
  return {
    matchId: m.id, v: r?.v ?? 0, you: pid, format: m.cfg.format, target: m.cfg.target, roundNo: m.roundNo,
    legs: m.cfg.format === 'relay' ? (m.players.length / m.sides.length) * m.cfg.laps : null, status: m.status,
    players: m.players.map((p) => {
      const s = r?.seats.find((x) => x.pid === p.pid);
      return { pid: p.pid, side: p.side, count: s?.hand.length ?? 0, uno: s?.uno ?? false, vulnerable: s?.vulnerable ?? false, inRound: !!s, roundsWon: p.roundsWon };
    }),
    sides: m.sides, rules: m.cfg.rules,
    hand: mine ? mine.hand : [], playable: mine && live ? playableCards(r!, seat).map((c) => c.id) : [], canUno: mine ? canUno(r!, seat) : false,
    top: r ? topCard(r) : null, recent: r ? r.discard.slice(-5) : [], color: r?.color ?? null, turn: live ? r!.seats[r!.turn]!.pid : null,
    dir: r?.dir ?? 1, phase: r?.phase ?? 'turn', pending: r?.pending ?? 0,
    drawnId: r && seat === r.turn ? r.drawnId : null, w4By: r?.w4 ? r.seats[r.w4.by]!.pid : null, drawCount: r?.draw.length ?? 0,
    winner: m.winner, roundWinner: over ? r!.seats[r!.winner!]!.pid : null, history: m.history,
    reveal: over ? Object.fromEntries(r!.seats.map((s) => [s.pid, s.hand])) : null, deadline: null, hostNow: 0,
  };
}

/** Removes card faces that `pid` did not see. */
export const redact = (ev: GameEvent, pid: string | null): GameEvent => {
  if (ev.e !== 'draw' || ev.pid === pid) return ev;
  const { cards: _hidden, ...rest } = ev;
  return rest;
};
