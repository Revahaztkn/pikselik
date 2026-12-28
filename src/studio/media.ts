import { ALL_FORMATS, AudioBufferSink, BlobSource, CanvasSink, Input } from "mediabunny";
import { type Encoded, encodeFrames, FPS, UnsupportedSize } from "./encode";
import type { MediaPackets } from "./plan";

export { FPS, UnsupportedSize };
const PHOTO_FRAMES = 90;
const MAX_THUMBS = 60;

export interface Media extends MediaPackets {
  name: string;
  file: File;
  state: "preparing" | "ready" | "failed";
  progress: number;
  packets: Uint8Array[];
  config: VideoDecoderConfig | null;
  /** Dosyanın kendi sesi, ilk görüntü karesinden başlar. Okunmadıysa undefined, ses yoksa null. */
  audio: AudioBuffer | null | undefined;
  thumbs: HTMLCanvasElement[];
  thumbEvery: number;
  /** Hazırlandığı boyut; silinip geri alınan dosya eskimiş olabilir. */
  size: string;
  reversed: Encoded | null;
  /** Ters kopya hazırlanıyorsa yüzdesi. */
  reversing: number | null;
  /** Yeniden hazırlama ya da silme eski işi durdurur. */
  job: number;
}

// Kayıtlı projedeki dosyalarla çakışmasın diye saatten başlar.
let nextId = Date.now();
export const createMedia = (file: File, id = nextId++): Media => ({
  id, name: file.name, file, state: "preparing", progress: 0,
  packets: [], keys: [], config: null, audio: undefined, thumbs: [], thumbEvery: 1, job: 0,
  size: "", reversed: null, reversing: null,
});

/** Dosyayı 30 kare/sn, tek boyutta ve yalnızca geriye bakan H.264 paketlerine çevirir. */
export async function prepare(media: Media, width: number, height: number, onProgress: () => void) {
  const job = ++media.job;
  const alive = () => job === media.job;
  Object.assign(media, { state: "preparing", progress: 0, reversed: null, reverseKeys: undefined, reversing: null });
  onProgress();
  const thumbs: HTMLCanvasElement[] = [];
  let input: Input | null = null;
  let first = 0;
  try {
    let total: number;
    let frames: AsyncIterable<CanvasImageSource | null>;
    if (media.file.type.startsWith("image/")) {
      total = PHOTO_FRAMES;
      frames = photoFrames(media.file, width, height, total);
    } else {
      input = new Input({ source: new BlobSource(media.file), formats: ALL_FORMATS });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) throw new Error("no video");
      first = await track.getFirstTimestamp();
      total = Math.max(1, Math.round(((await track.computeDuration()) - first) * FPS));
      frames = videoFrames(new CanvasSink(track, { width, height, fit: "cover", poolSize: 3 }), first, total);
    }

    const thumbEvery = Math.max(15, Math.ceil(total / MAX_THUMBS));
    const result = await encodeFrames(frames, width, height, (index, picture) => {
      if (!alive()) return false;
      if (index % thumbEvery === 0) thumbs.push(thumbnail(picture, width, height));
      const progress = Math.floor((index / total) * 100);
      if (progress !== media.progress) {
        media.progress = progress;
        onProgress();
      }
      return true;
    });
    if (!result || !alive()) return;
    // Boyut değişince ses değişmez, yeniden okunmaz. Okunamayan ses görüntüyü engellemez.
    if (media.audio === undefined) {
      const audio = input ? await readAudio(input, first, result.packets.length / FPS).catch(() => null) : null;
      if (!alive()) return;
      media.audio = audio;
    }
    Object.assign(media, { ...result, thumbs, thumbEvery, size: `${width}x${height}`, state: "ready" });
  } catch (error) {
    if (!alive()) return;
    console.warn(error);
    media.state = "failed";
    if (error instanceof UnsupportedSize) throw error;
  } finally {
    input?.dispose();
    if (alive()) onProgress();
  }
}

async function readAudio(input: Input, first: number, seconds: number) {
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return null;
  let result: AudioBuffer | null = null;
  let end = 0;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(first, first + seconds)) {
    const { sampleRate, numberOfChannels } = buffer;
    result ??= new AudioBuffer({
      length: Math.ceil(seconds * sampleRate), sampleRate, numberOfChannels: Math.min(2, numberOfChannels),
    });
    let at = Math.round((timestamp - first) * sampleRate);
    // Zaman damgası yuvarlaması tek örneklik boşluk bırakıp çıtırdatmasın.
    if (Math.abs(at - end) < sampleRate * 0.01) at = end;
    for (let c = 0; c < result.numberOfChannels; c++) {
      const output = result.getChannelData(c);
      const input = buffer.getChannelData(Math.min(c, numberOfChannels - 1));
      // Çok kanallı filmde konuşma orta kanaldadır.
      const center = numberOfChannels > 2 ? buffer.getChannelData(2) : null;
      for (let i = Math.max(0, -at); i < input.length && at + i < output.length; i++) {
        output[at + i] = center ? (input[i] + center[i] * 0.7) / 1.7 : input[i];
      }
    }
    end = at + buffer.length;
  }
  return result;
}

async function* videoFrames(sink: CanvasSink, first: number, total: number) {
  const times = function* () {
    for (let i = 0; i < total; i++) yield first + (i + 0.01) / FPS;
  };
  let last: CanvasImageSource | null = null;
  for await (const item of sink.canvasesAtTimestamps(times())) {
    if (item) last = item.canvas;
    yield last;
  }
}

async function* photoFrames(file: File, width: number, height: number, total: number) {
  const photo = await createImageBitmap(file);
  const canvas = new OffscreenCanvas(width, height);
  const scale = Math.max(width / photo.width, height / photo.height);
  const w = photo.width * scale;
  const h = photo.height * scale;
  canvas.getContext("2d")!.drawImage(photo, (width - w) / 2, (height - h) / 2, w, h);
  photo.close();
  for (let i = 0; i < total; i++) yield canvas;
}

function thumbnail(picture: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.height = 72;
  canvas.width = Math.round((72 * width) / height);
  canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}
