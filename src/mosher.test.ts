import { describe, expect, it } from "vitest";
import { type Effect, Mosher, type Packet } from "./mosher";

type P = Packet & { id: number };
const key = (id: number): P => ({ type: "key", id });
const delta = (id: number): P => ({ type: "delta", id });
const fx = (...names: Effect[]) => new Set<Effect>(names);
const ids = (packets: P[]) => packets.map((p) => p.id);

const started = () => {
  const m = new Mosher<P>();
  m.next(key(0), fx(), 4);
  return m;
};

describe("Mosher", () => {
  it("ana kare gelmeden değişim paketi geçirmez", () => {
    const m = new Mosher<P>();
    expect(ids(m.next(delta(1), fx(), 4))).toEqual([]);
    expect(ids(m.next(key(2), fx(), 4))).toEqual([2]);
    expect(ids(m.next(delta(3), fx(), 4))).toEqual([3]);
  });

  it("uzat paketi şiddet kadar tekrarlar", () => {
    expect(ids(started().next(delta(1), fx("uzat"), 5))).toEqual([1, 1, 1, 1, 1]);
  });

  it("akıt yeni paketi değil, son hareketi oynatır", () => {
    const m = started();
    m.next(delta(1), fx(), 3);
    expect(ids(m.next(delta(2), fx("akit"), 3))).toEqual([1]);
    expect(ids(m.next(delta(3), fx("akit"), 6))).toEqual([1, 1]);
  });

  it("kopar paketleri atar, bırakınca akış sürer", () => {
    const m = started();
    expect(ids(m.next(delta(1), fx("kopar"), 4))).toEqual([]);
    expect(ids(m.next(delta(2), fx(), 4))).toEqual([2]);
  });

  it("bozulmuş resmi istenmeyen ana kare silmez, istenen temizler", () => {
    const m = started();
    m.next(delta(1), fx("kopar"), 4);
    expect(ids(m.next(key(2), fx(), 4))).toEqual([]);
    m.expectKey();
    expect(ids(m.next(key(3), fx(), 4))).toEqual([3]);
  });

  it("resim temizken kendiliğinden gelen ana kareyi geçirir", () => {
    expect(ids(started().next(key(1), fx(), 4))).toEqual([1]);
  });

  it("parazit kimi paketi atar, kimini eskisiyle değiştirir, kimine dokunmaz", () => {
    const rolls = [0.05, 0.4, 0, 0.5, 0.99];
    const m = new Mosher<P>(() => rolls.shift()!);
    m.next(key(0), fx(), 4);
    m.next(delta(1), fx(), 6);
    expect(ids(m.next(delta(2), fx("parazit"), 6))).toEqual([]);
    expect(ids(m.next(delta(3), fx("parazit"), 6))).toEqual([1, 1]);
    expect(ids(m.next(delta(4), fx("parazit"), 6))).toEqual([4]);
  });

  it("fotoğraf ana karesinden sonra kamera paketlerini atlar", () => {
    const m = started();
    m.expectKey();
    m.skipNext(2);
    expect(ids(m.next(delta(1), fx(), 4))).toEqual([1]); // fotoğraftan önce sıradaydı
    expect(ids(m.next(key(2), fx(), 4))).toEqual([2]);
    expect(ids(m.next(key(3), fx(), 4))).toEqual([]);
    expect(ids(m.next(delta(4), fx(), 4))).toEqual([]);
    expect(ids(m.next(delta(5), fx(), 4))).toEqual([5]);
  });
});
