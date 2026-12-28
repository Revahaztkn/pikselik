import { H264Renumberer } from "../h264";
import type { Media } from "./media";
import type { Plan } from "./plan";

/** Plan adımlarını tek bir çözücüden geçirir; her resim, adımının numarasıyla döner. */
export class Session {
  private decoder: VideoDecoder;
  private renumberer: H264Renumberer | null = null;
  private current = "";

  constructor(
    private readonly plan: Plan,
    private readonly media: ReadonlyMap<number, Media>,
    onFrame: (step: number, frame: VideoFrame) => void,
    onError: (error: unknown) => void,
  ) {
    this.decoder = new VideoDecoder({ output: (frame) => onFrame(frame.timestamp, frame), error: onError });
  }

  get queued() {
    return this.decoder.decodeQueueSize;
  }
  get closed() {
    return this.decoder.state === "closed";
  }

  feed(index: number) {
    if (this.closed) return;
    const step = this.plan.steps[index];
    const item = this.media.get(step.mediaId)!;
    const media = step.reverse ? item.reversed! : item;
    if (step.key) {
      // Medyalar aynı ayarla kodlanır; yine de başlık farklıysa çözücüyü ona göre kur.
      const signature = describe(media.config!);
      if (signature !== this.current) {
        this.decoder.configure({ ...media.config!, optimizeForLatency: true, hardwareAcceleration: "prefer-software" });
        this.renumberer = H264Renumberer.from(media.config!.description);
        this.current = signature;
      }
    }
    const packet = media.packets[step.packet];
    this.decoder.decode(new EncodedVideoChunk({
      type: step.key ? "key" : "delta",
      timestamp: index,
      data: this.renumberer ? this.renumberer.next(packet) : packet,
    }));
  }

  async flush() {
    if (!this.closed) await this.decoder.flush();
  }

  close() {
    if (!this.closed) this.decoder.close();
  }
}

function describe(config: VideoDecoderConfig) {
  const description = config.description;
  if (!description) return config.codec;
  const bytes = ArrayBuffer.isView(description)
    ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
    : new Uint8Array(description);
  return `${config.codec}:${bytes.join()}`;
}
