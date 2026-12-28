import { expect, it } from "vitest";
import { BeatDetector } from "./beat";

const count = (energyAt: (frame: number) => number) => {
  const detector = new BeatDetector();
  let beats = 0;
  for (let i = 0; i < 300; i++) if (detector.push(energyAt(i), i * 33.3)) beats++;
  return beats;
};

it("120 BPM davulu yakalar", () => {
  const beats = count((i) => (i % 15 < 2 ? 0.9 : 0.2));
  expect(beats).toBeGreaterThanOrEqual(17);
  expect(beats).toBeLessThanOrEqual(20);
});
it("sessizlikte ve sabit seste tetiklenmez", () => {
  expect(count(() => 0)).toBe(0);
  expect(count(() => 0.5)).toBe(0);
  expect(count((i) => (i % 15 < 2 ? 0.05 : 0.01))).toBe(0);
});
