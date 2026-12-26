export type Stacking = 'off' | 'same' | 'mixed';

export interface Rules {
  handSize: number;
  /** `same`: +2 on +2 and +4 on +4. `mixed`: any draw card on any draw card. */
  stacking: Stacking;
  /** 7 swaps hands with a chosen player, 0 passes every hand along. */
  sevenZero: boolean;
  /** An identical card may be played out of turn. */
  jumpIn: boolean;
  drawUntilPlayable: boolean;
  /** A playable drawn card may be played immediately. */
  playDrawn: boolean;
  /** A player holding a playable card may not draw or pass. */
  forcePlay: boolean;
  /** Wild Draw Four may be bluffed and challenged. When off, an illegal one cannot be played at all. */
  challengeWild4: boolean;
  /** Cards drawn when caught without calling YEK! 0 switches the rule off. */
  unoPenalty: number;
  /** Seconds per turn, 0 for no limit. */
  turnSeconds: number;
}

export const DEFAULT_RULES: Rules = {
  handSize: 7, stacking: 'off', sevenZero: false, jumpIn: false, drawUntilPlayable: false,
  playDrawn: true, forcePlay: false, challengeWild4: true, unoPenalty: 2, turnSeconds: 30,
};

export const RULE_PRESETS: Record<string, { label: string; blurb: string; rules: Partial<Rules> }> = {
  classic: { label: 'Classic', blurb: 'The standard rules, with Wild Draw Four challenges.', rules: {} },
  house: { label: 'House party', blurb: 'Stacking, Seven-Zero and Jump-In all on.', rules: { stacking: 'mixed', sevenZero: true, jumpIn: true } },
  blitz: { label: 'Blitz', blurb: 'Five cards and ten seconds a turn.', rules: { handSize: 5, turnSeconds: 10 } },
  marathon: { label: 'Marathon', blurb: 'Keep drawing until you can play.', rules: { drawUntilPlayable: true, stacking: 'same', turnSeconds: 45 } },
};

const int = (v: unknown, min: number, max: number, dflt: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt;
const bool = (v: unknown, dflt: boolean) => (typeof v === 'boolean' ? v : dflt);

/** Turns any partial or untrusted input into a complete, in-range rule set. */
export function normalizeRules(input: Partial<Rules> | undefined | null): Rules {
  const r = (input ?? {}) as Record<string, unknown>, d = DEFAULT_RULES;
  const until = bool(r.drawUntilPlayable, d.drawUntilPlayable);
  const turn = int(r.turnSeconds, 0, 120, d.turnSeconds);
  return {
    handSize: int(r.handSize, 3, 10, d.handSize),
    stacking: r.stacking === 'same' || r.stacking === 'mixed' || r.stacking === 'off' ? r.stacking : d.stacking,
    sevenZero: bool(r.sevenZero, d.sevenZero), jumpIn: bool(r.jumpIn, d.jumpIn),
    // Drawing until something is playable only makes sense if it may then be played.
    drawUntilPlayable: until, playDrawn: until || bool(r.playDrawn, d.playDrawn), forcePlay: bool(r.forcePlay, d.forcePlay),
    challengeWild4: bool(r.challengeWild4, d.challengeWild4),
    unoPenalty: int(r.unoPenalty, 0, 4, d.unoPenalty),
    turnSeconds: turn === 0 ? 0 : Math.max(5, turn),
  };
}
