import { expect, it } from "vitest";
import { History } from "./history";

const state = (...media: number[]) => ({ clips: [], media });

it("geri alır, yineler ve yeni değişiklikte ileriyi unutur", () => {
  const h = new History();
  h.commit(state(1));
  expect(h.commit(state(1))).toBe(false);
  h.commit(state(1, 2));
  expect(h.undo()!.now).toEqual(state(1));
  expect(h.redo()!.now).toEqual(state(1, 2));
  h.undo();
  h.undo();
  expect([h.canUndo, h.undo()]).toEqual([false, null]);
  h.commit(state(9));
  expect(h.canRedo).toBe(false);
});
it("uzun çalışmada son 99 adımı tutar", () => {
  const h = new History();
  for (let i = 0; i < 300; i++) h.commit(state(i));
  let steps = 0;
  while (h.undo()) steps++;
  expect(steps).toBe(99);
});
