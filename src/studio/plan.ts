import type { Look } from "../looks";

/**
 * Zaman çizelgesini çözücü adımlarına çevirir. Tarayıcıya bağlı değildir.
 *
 * Her medya paketlere ayrılmıştır: "key" tam resim, "delta" değişim. Klip temiz
 * başlarsa önce en yakın ana kareden görünmez bir hazırlık yapılır. Eriyerek
 * başlarsa hazırlık yapılmaz; klibin hareketi önceki klibin resmini sürükler.
 */
export type ClipEffect = "normal" | "uzat" | "akit" | "ters" | "parazit";

export interface Clip extends Look {
  id: number;
  mediaId: number;
  effect: ClipEffect;
  /** Kaynaktaki ilk kare ve son kareden bir sonrası. */
  from: number;
  to: number;
  /** uzat: her hareketin tekrarı. akit: tek hareketin kaç kare süreceği. parazit: yoğunluk, 1-10. */
  amount: number;
  melt: boolean;
  /** Klibin kendi sesi, yüzde. */
  volume: number;
}

export interface MediaPackets {
  id: number;
  /** Paket sırasına göre: ana kare mi? */
  keys: boolean[];
  /** Sondan başa kodlanmış kopyanın ana kareleri; ters hareket bunu oynatır. */
  reverseKeys?: boolean[];
}

export interface Step {
  mediaId: number;
  packet: number;
  key: boolean;
  reverse: boolean;
  /** Bu adımdan sonra ekranda görülecek kare aralığı; hazırlık adımında boştur. */
  firstFrame: number;
  frames: number;
}

/** Bir klibin çalacak ses parçası; bütün değerler kare cinsindendir. */
export interface SoundPart {
  mediaId: number;
  /** Çizelgedeki yeri ve süresi. */
  at: number;
  length: number;
  /** Kaynakta başladığı yer. */
  from: number;
  /** 1'den küçükse yavaş ve pes çalar. */
  rate: number;
  reverse: boolean;
  volume: number;
}

export interface Plan {
  steps: Step[];
  frames: number;
  /** Her klibin başladığı kare; clips ile aynı sırada. */
  clipStarts: number[];
  /** Klip başına renk efekti. */
  looks: Look[];
  sounds: SoundPart[];
}

export const EMPTY_PLAN: Plan = { steps: [], frames: 0, clipStarts: [], looks: [], sounds: [] };

export function clipLength(clip: Clip) {
  const span = Math.max(0, clip.to - clip.from);
  if (clip.effect === "uzat") return span * clip.amount;
  if (clip.effect === "akit") return clip.amount;
  return span;
}

export function buildPlan(clips: Clip[], media: ReadonlyMap<number, MediaPackets>): Plan {
  const steps: Step[] = [];
  const clipStarts: number[] = [];
  let frame = 0;
  let clean = false;

  let reverse = false;

  const push = (mediaId: number, packet: number, key: boolean, visible: boolean) => {
    steps.push({ mediaId, packet, key, reverse, firstFrame: frame, frames: visible ? 1 : 0 });
    if (visible) frame++;
  };
  /** Bozuk resmi silecek ana kareyi oynatmak yerine eldeki resmi bir kare daha tut. */
  const hold = () => {
    let last = steps.length - 1;
    while (last >= 0 && steps[last].frames === 0) last--;
    if (last < 0) return;
    steps[last].frames++;
    frame++;
  };

  for (const clip of clips) {
    clipStarts.push(frame);
    reverse = clip.effect === "ters";
    const source = media.get(clip.mediaId);
    const keys = reverse ? source?.reverseKeys : source?.keys;
    if (!keys || clipLength(clip) === 0) continue;
    let from = Math.min(Math.max(0, clip.from), keys.length - 1);
    let to = Math.min(clip.to, keys.length);
    if (reverse) [from, to] = [keys.length - to, keys.length - from];

    if (!clip.melt || steps.length === 0) {
      let key = from;
      while (key > 0 && !keys[key]) key--;
      // Akıt, seçilen karenin hareketini oynatır; öncesindeki resim hazır olmalı.
      for (let i = key; i < from; i++) push(clip.mediaId, i, keys[i], false);
      clean = true;
    } else {
      clean = false;
    }

    if (clip.effect === "akit") {
      // Ana karede hareket yoktur; ondan sonraki ilk değişim kullanılır.
      let motion = from;
      if (keys[from]) {
        if (clean) push(clip.mediaId, from, true, false);
        motion = keys.indexOf(false, from);
      }
      for (let i = 0; i < clip.amount; i++) {
        if (motion < 0) {
          if (i === 0 && clean) push(clip.mediaId, from, true, true);
          else hold();
        } else push(clip.mediaId, motion, false, true);
      }
      clean = false;
      continue;
    }

    const repeat = clip.effect === "uzat" ? clip.amount : 1;
    for (let i = from; i < to; i++) {
      if (keys[i]) {
        if (clean) push(clip.mediaId, i, true, true);
        else hold();
        for (let r = 1; r < repeat; r++) hold();
      } else if (clip.effect === "parazit" && noise(i, 1) < clip.amount * 0.08) {
        // Süre bozulmasın diye her kaynak karesi yine tek kare verir.
        const old = i - 1 - Math.floor(noise(i, 2) * 12);
        if (noise(i, 3) < 0.35 || old < 0 || keys[old]) hold();
        else push(clip.mediaId, old, false, true);
        clean = false;
      } else {
        for (let r = 0; r < repeat; r++) push(clip.mediaId, i, false, true);
      }
      if (repeat > 1 && !keys[i]) clean = false;
    }
  }
  return {
    steps, frames: frame, clipStarts,
    looks: clips.map(({ shift, negative }) => ({ shift, negative })),
    sounds: soundParts(clips, clipStarts, frame),
  };
}

/** Uzat sesi yavaşlatır, ters sondan başa çalar; akıt ve parazitte ses olağan akar. */
function soundParts(clips: Clip[], starts: number[], frames: number) {
  const parts: SoundPart[] = [];
  clips.forEach((clip, i) => {
    const at = starts[i];
    const length = (starts[i + 1] ?? frames) - at;
    if (length <= 0 || clip.volume <= 0) return;
    const rate = clip.effect === "uzat" ? 1 / clip.amount : 1;
    const part = { mediaId: clip.mediaId, at, length, from: clip.from, rate, reverse: clip.effect === "ters", volume: clip.volume };
    const last = parts.at(-1);
    // Aynı videonun kesintisiz süren parçaları tek ses olur; kesim yeri duyulmaz.
    const joined = last && !last.reverse && !part.reverse && last.rate === 1 && rate === 1
      && last.mediaId === part.mediaId && last.volume === part.volume
      && last.at + last.length === at && last.from + last.length === part.from;
    if (joined) last.length += length;
    else parts.push(part);
  });
  return parts;
}

/** Hep aynı sonucu veren rastgelelik: önizleme ile çıktı aynı paraziti görür. */
function noise(frame: number, salt: number) {
  const x = Math.sin(frame * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Verilen karedeki klibin renk efekti. */
export function lookAt(plan: Plan, frame: number): Look | undefined {
  let clip = plan.clipStarts.length - 1;
  while (clip > 0 && plan.clipStarts[clip] > frame) clip--;
  return plan.looks[clip];
}

/** Verilen kareyi gösteren adım. */
export function stepAt(plan: Plan, frame: number) {
  let low = 0;
  let high = plan.steps.length - 1;
  let found = 0;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const step = plan.steps[middle];
    if (step.firstFrame <= frame) {
      if (step.frames > 0) found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  // İkili arama hazırlık adımına denk gelmişse görünen adıma ilerle.
  while (found < plan.steps.length - 1 && plan.steps[found].firstFrame + plan.steps[found].frames <= frame) found++;
  return found;
}

/** Çözmeye başlanabilecek, adımdan önceki en yakın ana kare. */
export function restartFor(plan: Plan, step: number) {
  while (step > 0 && !plan.steps[step].key) step--;
  return step;
}
