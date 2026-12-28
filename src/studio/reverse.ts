import { encodeFrames } from "./encode";
import type { Media } from "./media";

/** Bir seferde bellekte tutulan çözülmüş kare sayısı. */
const HELD = 15;

/** Klibin sondan başa kodlanmış kopyasını üretir; "ters" efekti bunu oynatır. */
export async function prepareReverse(media: Media, width: number, height: number, onProgress: () => void) {
  const job = media.job;
  const alive = () => job === media.job && media.state === "ready";
  if (media.reversed || !alive()) return;
  media.reversing = 0;
  onProgress();
  try {
    const total = media.packets.length;
    const result = await encodeFrames(backwards(media), width, height, (index) => {
      if (!alive()) return false;
      const percent = Math.floor((index / total) * 100);
      if (percent !== media.reversing) {
        media.reversing = percent;
        onProgress();
      }
      return true;
    });
    if (result && alive()) Object.assign(media, { reversed: result, reverseKeys: result.keys });
  } finally {
    if (job === media.job) {
      media.reversing = null;
      onProgress();
    }
  }
}

async function* backwards(media: Media): AsyncGenerator<VideoFrame> {
  let end = media.packets.length;
  while (end > 0) {
    let key = end - 1;
    while (key > 0 && !media.keys[key]) key--;
    const start = Math.max(key, end - HELD);
    const frames: VideoFrame[] = [];
    let failure: unknown = null;
    const decoder = new VideoDecoder({
      output: (frame) => (frame.timestamp >= start ? frames.push(frame) : frame.close()),
      error: (error) => (failure = error),
    });
    try {
      decoder.configure({ ...media.config!, hardwareAcceleration: "prefer-software" });
      for (let i = key; i < end; i++) {
        decoder.decode(new EncodedVideoChunk({ type: media.keys[i] ? "key" : "delta", timestamp: i, data: media.packets[i] }));
      }
      await decoder.flush();
      if (failure || frames.length !== end - start) throw failure ?? new Error("missing frames");
      frames.sort((a, b) => b.timestamp - a.timestamp);
      for (const frame of frames) yield frame;
    } finally {
      frames.forEach((frame) => frame.close());
      if (decoder.state !== "closed") decoder.close();
    }
    end = start;
  }
}
