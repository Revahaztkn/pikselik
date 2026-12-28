import { expect, it } from "vitest";
import { escapeNal, H264Renumberer, unescapeNal } from "./h264";

const bytes = (bits: string) => Uint8Array.from(bits.padEnd(Math.ceil(bits.length / 8) * 8, "0").match(/.{8}/g)!, (b) => parseInt(b, 2));
// sps_id=0, log2_max_frame_num=4, poc_type=0, log2_max_poc_lsb=4
const sps = Uint8Array.from([0x67, 66, 0xe0, 31, ...bytes("1111" + "1010")]);
const avcC = Uint8Array.from([1, 66, 0xe0, 31, 0xff, 0xe1, 0, sps.length, ...sps]);
// first_mb=0, slice_type=5, pps=0, frame_num=7, poc_lsb=14, sonrası görüntü verisi
const delta = Uint8Array.from([0x41, ...bytes("1" + "00110" + "1" + "0111" + "1110" + "1"), 0xaa, 0xbb]);
const packet = Uint8Array.from([0, 0, 0, delta.length, ...delta]);
const fields = (p: Uint8Array) => {
  const s = [...unescapeNal(p.subarray(5))].map((b) => b.toString(2).padStart(8, "0")).join("");
  return [parseInt(s.slice(7, 11), 2), parseInt(s.slice(11, 15), 2)];
};

it("tekrarlanan paketi sırayla numaralar, veriyi korur", () => {
  const r = H264Renumberer.from(avcC)!;
  const a = r.next(packet);
  const b = r.next(packet);
  expect(fields(a)).toEqual([0, 0]);
  expect(fields(b)).toEqual([1, 2]);
  expect([...b.slice(-2)]).toEqual([0xaa, 0xbb]);
  expect(fields(packet)).toEqual([7, 14]); // özgün paket değişmez
});
it("koruma baytları gidiş dönüşte aynı kalır", () => {
  const raw = Uint8Array.from([1, 0, 0, 0, 0, 1, 0, 0, 3, 9, 0, 0, 2]);
  expect([...unescapeNal(escapeNal(raw))]).toEqual([...raw]);
});
it("tanımadığı profile dokunmaz", () => {
  expect(H264Renumberer.from(Uint8Array.from([1, 100, 0, 31, 0xff, 0xe1, 0, 0]))).toBeNull();
  expect(H264Renumberer.from(undefined)).toBeNull();
});
