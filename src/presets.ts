import type { Effect } from "./mosher";

export type LiveFx = Effect | "geri" | "renk" | "negatif";
export type PresetName = "ruya" | "cokus" | "klip";

export interface LivePreset {
  strength: number;
  /** Sırayla dönen adımlar. Ters renk göz yormasın diye seyrek ve tek adımdır. */
  steps: { fx: LiveFx[]; ms: number }[];
}

export const LIVE_PRESETS: Record<PresetName, LivePreset> = {
  ruya: {
    strength: 3,
    steps: [
      { fx: ["renk", "uzat"], ms: 1600 },
      { fx: ["renk"], ms: 1200 },
      { fx: ["renk", "akit"], ms: 700 },
      { fx: ["renk"], ms: 1500 },
    ],
  },
  cokus: {
    strength: 9,
    steps: [
      { fx: ["parazit", "renk"], ms: 1300 },
      { fx: ["kopar", "renk"], ms: 350 },
      { fx: ["parazit"], ms: 900 },
      { fx: ["akit", "renk"], ms: 450 },
    ],
  },
  klip: {
    strength: 5,
    steps: [
      { fx: ["uzat"], ms: 250 }, { fx: [], ms: 250 },
      { fx: ["geri"], ms: 500 },
      { fx: ["parazit", "renk"], ms: 250 }, { fx: [], ms: 250 },
      { fx: ["negatif", "uzat"], ms: 500 },
      { fx: [], ms: 500 },
    ],
  },
};
