/**
 * The figures the website shows about the game. They are read from the code of the game itself when the website is built
 * (see `apps/site/figures.ts`), never typed in here, so the website cannot claim a number the game does not have.
 */
export interface Figures {
  players: string; minPlayers: number; maxPlayers: number;
  formats: { label: string; blurb: string }[]; formatCount: number;
  botLevels: string[]; computerLevels: number;
  challenges: number; challengeDifficulties: number; dailyChallenge: boolean;
  achievements: number; cosmetics: number;
  faces: number; facesAtStart: number; backs: number; tables: number; frames: number;
  tiers: { name: string; min: number }[]; rulePresets: { label: string; blurb: string }[];
  queues: { id: string; label: string; players: number; teamSize: number; ranked: boolean }[]; teamSizes: number[];
  languages: string[]; platforms: string[]; startRating: number;
}
export const FIGURES: Figures = __FIGURES__;
