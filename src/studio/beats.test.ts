import { expect, it } from "vitest";
import { cutsFrom, findBeats } from "./beats";

const RATE = 44100;
const song = (bpm: number, seconds: number, kick = 0.8) => {
  const out = new Float32Array(RATE * seconds);
  const gap = (60 / bpm) * RATE;
  for (let i = 0; i < out.length; i++) {
    const since = (i % gap) / RATE;
    out[i] = kick * Math.sin(2 * Math.PI * 60 * since) * Math.exp(-since * 14)
      + 0.12 * Math.sin(2 * Math.PI * 440 * (i / RATE)) + 0.05 * Math.sin(i * 12.9898);
  }
  return out;
};

it("farklı hızlarda vuruşları yerinde bulur", () => {
  for (const bpm of [80, 120, 150]) {
    const beats = findBeats(song(bpm, 10), RATE);
    const expected = Math.floor((10 * bpm) / 60);
    expect(Math.abs(beats.length - expected), `${bpm}`).toBeLessThanOrEqual(1);
    const gap = 60 / bpm;
    for (const beat of beats) expect(Math.abs(beat / gap - Math.round(beat / gap)) * gap).toBeLessThan(0.06);
  }
});
it("davulsuz ve sessiz kayıtta vuruş uydurmaz", () => {
  expect(findBeats(song(120, 5, 0), RATE)).toEqual([]);
  expect(findBeats(new Float32Array(RATE * 3), RATE)).toEqual([]);
});
it("parçalar kısa aralıkları birleştirir ve toplamı korur", () => {
  const cuts = cutsFrom([0.1, 0.5, 0.6, 1, 2], 3, 30);
  expect(cuts.map((c) => c.frames)).toEqual([15, 15, 30, 30]);
});
