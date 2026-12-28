/** Bir şarkıdaki vuruşların saniyelerini bulur. */
export function findBeats(samples: Float32Array, sampleRate: number, limit = Infinity): number[] {
  const hop = Math.round(sampleRate / 100);
  const count = Math.floor(Math.min(samples.length, limit * sampleRate) / hop);
  // Davulu öne çıkarmak için ~150 Hz altını iki kez süz.
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  let a = 0;
  let b = 0;
  const energy = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      a += k * (samples[j] - a);
      b += k * (a - b);
      sum += b * b;
    }
    energy[i] = Math.sqrt(sum / hop);
  }
  const rise = new Float32Array(count);
  let peak = 0;
  for (let i = 3; i < count; i++) {
    rise[i] = Math.max(0, energy[i] - energy[i - 3]);
    peak = Math.max(peak, rise[i]);
  }
  if (peak < 0.004) return [];

  const beats: number[] = [];
  const reach = 50;
  let last = -Infinity;
  for (let i = 1; i < count - 1; i++) {
    if (rise[i] < rise[i - 1] || rise[i] < rise[i + 1] || i - last < 25) continue;
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - reach); j < Math.min(count, i + reach); j++, n++) sum += rise[j];
    if (rise[i] < peak * 0.12 || rise[i] < (sum / n) * 2.2) continue;
    beats.push((i * hop) / sampleRate);
    last = i;
  }
  return beats;
}

export interface Cut {
  /** Çizelgedeki uzunluk, kare. */
  frames: number;
  index: number;
}
/** Vuruşlardan en az minFrames uzunluğunda parçalar çıkarır; parçalar tam vuruşta biter. */
export function cutsFrom(beats: number[], end: number, fps: number, minFrames = 12): Cut[] {
  const cuts: Cut[] = [];
  let at = 0;
  for (const time of [...beats, end]) {
    const frame = Math.round(time * fps);
    if (frame - at < minFrames) continue;
    cuts.push({ frames: frame - at, index: cuts.length });
    at = frame;
  }
  return cuts;
}
