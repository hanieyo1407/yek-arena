/** Elo generalised to any number of sides: each side is scored against every other side. */
export const START_RATING = 1200;
export interface Rated { id: string; rating: number; games: number; place: number }

export const expected = (a: number, b: number) => 1 / (1 + Math.pow(10, (b - a) / 400));
/** Newcomers move faster so they reach their level quickly. */
const kFactor = (games: number) => (games < 20 ? 40 : games < 100 ? 28 : 20);

export function rateMatch(list: Rated[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const me of list) {
    let sum = 0;
    for (const o of list) if (o !== me) sum += (me.place < o.place ? 1 : me.place > o.place ? 0 : 0.5) - expected(me.rating, o.rating);
    // Ratings never fall below 100.
    out[me.id] = Math.max(100 - me.rating, Math.round((kFactor(me.games) * sum) / Math.max(1, list.length - 1)));
  }
  return out;
}

export const TIERS = [
  { name: 'Bronze', min: 0 }, { name: 'Silver', min: 1100 }, { name: 'Gold', min: 1300 },
  { name: 'Platinum', min: 1500 }, { name: 'Diamond', min: 1700 }, { name: 'Champion', min: 1900 },
] as const;
export const tierOf = (rating: number) => [...TIERS].reverse().find((t) => rating >= t.min)!.name;
