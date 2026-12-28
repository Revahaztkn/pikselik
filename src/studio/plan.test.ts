import { describe, expect, it } from "vitest";
import { buildPlan, type Clip, clipLength, lookAt, restartFor, stepAt } from "./plan";

const keysAt = (length: number, ...at: number[]) => Array.from({ length }, (_, i) => at.includes(i));
const media = new Map([
  [1, { id: 1, keys: keysAt(20, 0, 10), reverseKeys: keysAt(20, 0, 10) }],
  [2, { id: 2, keys: keysAt(20, 0, 10), reverseKeys: keysAt(20, 0, 10) }],
  [3, { id: 3, keys: [true] }],
]);
const clip = (over: Partial<Clip>): Clip => ({ id: 1, mediaId: 1, effect: "normal", from: 0, to: 4, amount: 4, melt: false, shift: 0, negative: false, volume: 100, ...over });
const show = (clips: Clip[]) => buildPlan(clips, media).steps.map((s) => `${s.mediaId}.${s.packet}x${s.frames}`).join(" ");

describe("buildPlan", () => {
  it("ortadan başlayan temiz klip ana kareden hazırlanır", () => {
    expect(show([clip({ from: 12, to: 14 })])).toBe("1.10x0 1.11x0 1.12x1 1.13x1");
  });
  it("eriyen klip hazırlıksız başlar ve ana kareyi atlayıp resmi tutar", () => {
    expect(show([clip({ to: 2 }), clip({ mediaId: 2, from: 9, to: 12, melt: true })])).toBe("1.0x1 1.1x1 2.9x2 2.11x1");
  });
  it("ilk klip eriyemez, temiz başlar", () => {
    expect(show([clip({ to: 2, melt: true })])).toBe("1.0x1 1.1x1");
  });
  it("uzat hareketi tekrarlar, sonraki ana kareyi oynatmaz", () => {
    expect(show([clip({ from: 9, to: 11, effect: "uzat", amount: 2 })]))
      .toBe("1.0x0 1.1x0 1.2x0 1.3x0 1.4x0 1.5x0 1.6x0 1.7x0 1.8x0 1.9x1 1.9x3");
  });
  it("akıt tek hareketi sürdürür", () => {
    expect(show([clip({ from: 0, to: 1, effect: "akit", amount: 3 })])).toBe("1.0x0 1.1x1 1.1x1 1.1x1");
  });
  it("tek kareli medyada akıt resmi tutar", () => {
    expect(show([clip({ mediaId: 3, from: 0, to: 1, effect: "akit", amount: 3 })])).toBe("3.0x0 3.0x3");
  });
  it("ters, aynı aralığı ters kopyadan sondan başa oynatır", () => {
    const plan = buildPlan([clip({ from: 15, to: 18, effect: "ters" })], media);
    expect(plan.steps.every((s) => s.reverse)).toBe(true);
    // Kaynağın 17, 16, 15. kareleri, ters kopyanın 2, 3, 4. kareleridir.
    expect(plan.steps.filter((s) => s.frames).map((s) => 19 - s.packet)).toEqual([17, 16, 15]);
  });
  it("ters kopyası hazır olmayan klip atlanır", () => {
    expect(buildPlan([clip({ mediaId: 3, to: 1, effect: "ters" })], media).frames).toBe(0);
  });
  it("parazit her seferinde aynı bozulmayı verir", () => {
    const clips = [clip({ to: 10, effect: "parazit", amount: 8 })];
    expect(show(clips)).toBe(show(clips));
    expect(show(clips)).not.toBe(show([clip({ to: 10 })]));
  });
  it("renk efekti klibinin karelerinde geçerlidir", () => {
    const plan = buildPlan([clip({ to: 4 }), clip({ to: 4, melt: true, negative: true, shift: 3 })], media);
    expect([0, 3, 4, 7].map((f) => lookAt(plan, f)!.negative)).toEqual([false, false, true, true]);
  });
  it("ses, efektin süresini ve yönünü izler", () => {
    const { sounds } = buildPlan([
      clip({ from: 2, to: 7 }), clip({ from: 7, to: 10 }),
      clip({ from: 0, to: 4, effect: "uzat", amount: 3, melt: true }),
      clip({ from: 5, to: 9, effect: "ters", volume: 40 }), clip({ to: 6, volume: 0 }),
      clip({ from: 3, effect: "akit", amount: 8, melt: true }),
    ], media);
    expect(sounds.map((s) => [s.at, s.length, s.from, +s.rate.toFixed(2), s.reverse, s.volume])).toEqual([
      [0, 8, 2, 1, false, 100], [8, 12, 0, 0.33, false, 100], [20, 4, 5, 1, true, 40], [30, 8, 3, 1, false, 100],
    ]);
  });
  it("süre her birleşimde klip uzunluklarının toplamıdır", () => {
    const effects = ["normal", "uzat", "akit", "ters", "parazit"] as const;
    for (const effect of effects) for (const from of [0, 5, 9, 10, 15]) for (const melt of [true, false]) {
      const clips = [clip({ to: 7 }), clip({ mediaId: 2, effect, from, to: from + 4, melt, amount: 3 })];
      const plan = buildPlan(clips, media);
      expect(plan.frames).toBe(clips.reduce((n, c) => n + clipLength(c), 0));
      expect(plan.steps.reduce((n, s) => n + s.frames, 0)).toBe(plan.frames);
      expect(plan.clipStarts).toEqual([0, 7]);
      for (let f = 0; f < plan.frames; f++) {
        const s = plan.steps[stepAt(plan, f)];
        expect(s.firstFrame <= f && f < s.firstFrame + s.frames).toBe(true);
        expect(plan.steps[restartFor(plan, stepAt(plan, f))].key).toBe(true);
      }
    }
  });
});
