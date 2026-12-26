export const COLORS = ['red', 'blue', 'green', 'yellow'] as const;
export type Color = (typeof COLORS)[number];
export type Kind = 'num' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

/** `c` is null for wild cards; `n` is the digit for number cards and -1 otherwise. */
export interface Card { id: number; c: Color | null; k: Kind; n: number }

const COLORED_ACTIONS: Kind[] = ['skip', 'reverse', 'draw2'];

/** Standard 108-card deck (one 0 and two of each other face per colour, four of each wild). */
export function buildDeck(decks = 1): Card[] {
  const cards: Card[] = [];
  const add = (c: Color | null, k: Kind, n = -1) => cards.push({ id: cards.length + 1, c, k, n });
  for (let d = 0; d < decks; d++) {
    for (const c of COLORS) {
      add(c, 'num', 0);
      for (let n = 1; n <= 9; n++) { add(c, 'num', n); add(c, 'num', n); }
      for (const k of COLORED_ACTIONS) { add(c, k); add(c, k); }
    }
    for (let i = 0; i < 4; i++) { add(null, 'wild'); add(null, 'wild4'); }
  }
  return cards;
}

export const isWild = (card: Card) => card.k === 'wild' || card.k === 'wild4';
export const isAction = (card: Card) => card.k !== 'num';
export const isDraw = (card: Card) => card.k === 'draw2' || card.k === 'wild4';
export const faceKey = (card: Card) => `${card.c ?? 'w'}:${card.k}:${card.n}`;
export const sameFace = (a: Card, b: Card) => a.c === b.c && a.k === b.k && a.n === b.n;

export function cardPoints(card: Card): number {
  if (card.k === 'num') return card.n;
  return isWild(card) ? 50 : 20;
}
export const handPoints = (hand: Card[]) => hand.reduce((s, c) => s + cardPoints(c), 0);

const KIND_ORDER: Record<Kind, number> = { num: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };
export function sortHand(hand: Card[]): Card[] {
  const col = (c: Card) => (c.c === null ? 9 : COLORS.indexOf(c.c));
  return [...hand].sort((a, b) => col(a) - col(b) || KIND_ORDER[a.k] - KIND_ORDER[b.k] || a.n - b.n || a.id - b.id);
}
