import { expect, it } from "vitest";
import { arrange, type Source } from "./arrange";
import { buildPlan } from "./plan";

const keys = (length: number) => Array.from({ length }, (_, i) => i % 60 === 0);
const media = new Map([[1, { id: 1, keys: keys(200) }], [2, { id: 2, keys: keys(40) }], [3, { id: 3, keys: keys(90) }]]);
const source = (mediaId: number, to: number, still = false): Source => ({ mediaId, from: 0, to, still });

it("kesimler kaynak kısa kalsa da tam vuruşta biter", () => {
  let id = 0;
  const cuts = [15, 70, 33, 15, 120, 20, 100, 9].map((frames, index) => ({ frames, index }));
  const clips = arrange([source(1, 200), source(2, 40), source(3, 90, true)], cuts, () => ++id, 100);
  const total = cuts.reduce((sum, cut) => sum + cut.frames, 0);
  expect(buildPlan(clips, media).frames).toBe(total);
  expect(new Set(clips.map((clip) => clip.id)).size).toBe(clips.length);
  expect(clips.filter((clip) => clip.mediaId === 3).every((clip) => !clip.melt && clip.effect === "normal")).toBe(true);
});
it("ilk kesim temiz başlar, sonrakiler erir", () => {
  const clips = arrange([source(1, 200)], [0, 1, 2, 3].map((index) => ({ frames: 15, index })), () => 1, 100);
  expect(clips.map((clip) => clip.melt)).toEqual([false, true, true, true]);
  expect(clips.map((clip) => clip.from)).toEqual([0, 15, 30, 45]);
});
