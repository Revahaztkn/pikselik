export const FPS = 30;
/** Klibin ortasından temiz başlayabilmek için iki saniyede bir tam resim. */
const KEY_EVERY = 60;

export class UnsupportedSize extends Error {}

export interface Encoded {
  packets: Uint8Array[];
  keys: boolean[];
  config: VideoDecoderConfig;
}

/** Boyuta yeten en düşük Baseline seviyesi. */
export function avcCodec(width: number, height: number) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return blocks <= 8192 ? "avc1.42E028" : "avc1.42E033";
}

async function encoderConfig(width: number, height: number): Promise<VideoEncoderConfig> {
  for (const hardwareAcceleration of ["prefer-software", "no-preference"] as const) {
    const config: VideoEncoderConfig = {
      codec: avcCodec(width, height), width, height, framerate: FPS, hardwareAcceleration,
      bitrate: Math.max(3_000_000, Math.round(width * height * FPS * 0.15)),
      latencyMode: "realtime",
    };
    const result = await VideoEncoder.isConfigSupported(config).catch(() => null);
    if (result?.supported) return config;
  }
  throw new UnsupportedSize();
}

/** Kareleri yalnızca geriye bakan H.264 paketlerine çevirir. onFrame false dönerse iş bırakılır. */
export async function encodeFrames(
  frames: AsyncIterable<CanvasImageSource | null>, width: number, height: number,
  onFrame: (index: number, picture: CanvasImageSource) => boolean,
): Promise<Encoded | null> {
  const packets: Uint8Array[] = [];
  const keys: boolean[] = [];
  let decoderConfig: VideoDecoderConfig | null = null;
  let failure: unknown = null;
  const config = await encoderConfig(width, height);
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push(data);
      keys.push(chunk.type === "key");
      decoderConfig ??= meta?.decoderConfig ?? null;
    },
    error: (error) => (failure = error),
  });
  try {
    encoder.configure(config);
    let index = 0;
    for await (const picture of frames) {
      if (failure) throw failure;
      if (!picture) continue;
      if (!onFrame(index, picture)) return null;
      const frame = new VideoFrame(picture, { timestamp: Math.round((index * 1e6) / FPS), alpha: "discard" });
      encoder.encode(frame, { keyFrame: index % KEY_EVERY === 0 });
      frame.close();
      index++;
      while (encoder.encodeQueueSize > 6) await new Promise((resolve) => setTimeout(resolve, 4));
    }
    await encoder.flush();
    if (failure || !decoderConfig || !packets.length) throw failure ?? new Error("empty");
    return { packets, keys, config: decoderConfig };
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
