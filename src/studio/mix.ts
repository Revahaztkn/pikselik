import { FPS } from "./encode";
import type { Media } from "./media";
import type { Plan } from "./plan";

const RATE = 48000;
/** Kesim yerlerinde çıtırtı olmasın diye kısacık açılıp kapanma. */
const FADE = 0.005;

/** Kliplerin kendi sesini ve müziği tek parça hâlinde karıştırır. Önizleme ve çıktı aynı sonucu kullanır. */
export async function renderMix(
  plan: Plan, media: ReadonlyMap<number, Media>, music: AudioBuffer | null, musicVolume: number,
): Promise<AudioBuffer | null> {
  const parts = plan.sounds.filter((part) => media.get(part.mediaId)?.audio);
  if (!plan.frames || (!parts.length && (!music || !musicVolume))) return null;
  const context = new OfflineAudioContext(2, Math.ceil((plan.frames / FPS) * RATE), RATE);

  if (music && musicVolume > 0) {
    const gain = new GainNode(context, { gain: musicVolume / 100 });
    const node = new AudioBufferSourceNode(context, { buffer: music });
    node.connect(gain).connect(context.destination);
    node.start(0);
  }
  for (const part of parts) {
    const source = media.get(part.mediaId)!.audio!;
    const from = part.from / FPS;
    // Ses, görüntüden kısa olabilir; kalan süre sessiz geçer.
    if (from >= source.duration && !part.reverse) continue;
    const start = part.at / FPS;
    const length = part.length / FPS;
    const node = new AudioBufferSourceNode(context, {
      buffer: part.reverse ? backwards(source, from, length) : source, playbackRate: part.rate,
    });
    const volume = part.volume / 100;
    const gain = new GainNode(context, { gain: 0 });
    const fade = Math.min(FADE, length / 4);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + fade);
    gain.gain.setValueAtTime(volume, start + length - fade);
    gain.gain.linearRampToValueAtTime(0, start + length);
    node.connect(gain).connect(context.destination);
    node.start(start, part.reverse ? 0 : from);
    node.stop(start + length);
  }
  return tame(await context.startRendering());
}

/** Bölümü sondan başa çevirir; sesin bittiği yerden sonrası sessizdir. */
function backwards(source: AudioBuffer, from: number, seconds: number) {
  const { sampleRate, numberOfChannels } = source;
  const length = Math.max(1, Math.round(seconds * sampleRate));
  const start = Math.round(from * sampleRate);
  const result = new AudioBuffer({ length, numberOfChannels, sampleRate });
  for (let c = 0; c < numberOfChannels; c++) {
    const input = source.getChannelData(c);
    const output = result.getChannelData(c);
    for (let i = 0; i < length; i++) output[i] = input[start + length - 1 - i] ?? 0;
  }
  return result;
}

/** Üst üste binen sesler sınırı aşarsa hepsini birlikte kısar; tek tek kırpmak cızırdatırdı. */
function tame(buffer: AudioBuffer) {
  let peak = 1;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  for (const data of channels) for (const value of data) peak = Math.max(peak, Math.abs(value));
  if (peak > 1) for (const data of channels) for (let i = 0; i < data.length; i++) data[i] /= peak;
  return buffer;
}
