import type { Cut } from "./beats";
import type { Clip } from "./plan";

export interface Source {
  mediaId: number;
  from: number;
  to: number;
  /** Fotoğrafta hareket yoktur; eritilirse hiç görünmez. */
  still: boolean;
}

/** Kaynakları sırayla kesimlere dağıtır. Toplam uzunluk kesimlerinkiyle birebir aynıdır. */
export function arrange(sources: Source[], cuts: Cut[], nextId: () => number, volume: number): Clip[] {
  const clips: Clip[] = [];
  const position = new Map(sources.map((source) => [source, source.from]));
  for (const cut of cuts) {
    const source = sources[cut.index % sources.length];
    // Dört vuruşta bir temiz resim gelir, yoksa her şey birbirine karışır.
    const beat = cut.index % 4;
    let left = cut.frames;
    let start = true;
    while (left > 0) {
      let from = position.get(source)!;
      if (from >= source.to) from = source.from;
      const frames = Math.min(left, source.to - from);
      const clean = source.still || (start && beat === 0);
      const flow = beat === 2 && start && !source.still;
      const noisy = beat === 3 && !source.still;
      clips.push({
        id: nextId(), mediaId: source.mediaId, from, to: from + frames,
        effect: flow ? "akit" : noisy ? "parazit" : "normal",
        amount: flow ? frames : 6,
        melt: !clean, shift: noisy ? 4 : 0, negative: false, volume,
      });
      position.set(source, from + frames);
      left -= frames;
      start = false;
    }
  }
  return clips;
}
