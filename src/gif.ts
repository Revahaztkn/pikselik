import { applyPalette, GIFEncoder, quantize } from "gifenc";

/** GIF çok yer kaplar: 10 kare/sn, uzun kenar 480 piksel, en çok 15 saniye. */
export const GIF_FPS = 10;
export const GIF_SECONDS = 15;
const LONG_SIDE = 480;

export class GifWriter {
  private readonly gif = GIFEncoder();
  private readonly ctx: OffscreenCanvasRenderingContext2D;

  constructor(width: number, height: number) {
    const scale = Math.min(1, LONG_SIDE / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
    this.ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true })!;
  }

  async add(picture: CanvasImageSource) {
    const { width, height } = this.ctx.canvas;
    this.ctx.drawImage(picture, 0, 0, width, height);
    const { data } = this.ctx.getImageData(0, 0, width, height);
    // rgb444 ölçümde rgb565 ile aynı renk hatasını verdi, 20 kat hızlı.
    const palette = quantize(data, 256, { format: "rgb444" });
    this.gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: 1000 / GIF_FPS });
    // Uzun iş arasında düğmeler çalışmaya devam etsin.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  finish() {
    this.gif.finish();
    const stamp = new Date().toLocaleString("sv").replace(" ", "_").replaceAll(":", "-");
    return new File([this.gif.bytes()], `pikselik_${stamp}.gif`, { type: "image/gif" });
  }
}

/** Kaydedilmiş bir videoyu GIF'e çevirir. */
export async function gifFromVideo(file: Blob, onProgress: (percent: number) => void): Promise<{ file: File; cut: boolean }> {
  const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error("no video");
    const first = await track.getFirstTimestamp();
    const seconds = (await track.computeDuration()) - first;
    const total = Math.max(1, Math.floor(Math.min(seconds, GIF_SECONDS) * GIF_FPS));
    const times = Array.from({ length: total }, (_, i) => first + (i + 0.01) / GIF_FPS);
    let writer: GifWriter | null = null;
    let done = 0;
    for await (const item of new CanvasSink(track, { poolSize: 2 }).canvasesAtTimestamps(times)) {
      if (item) {
        writer ??= new GifWriter(item.canvas.width, item.canvas.height);
        await writer.add(item.canvas);
      }
      onProgress(Math.floor((++done / total) * 100));
    }
    if (!writer) throw new Error("empty");
    return { file: writer.finish(), cut: seconds > GIF_SECONDS + 0.2 };
  } finally {
    input.dispose();
  }
}
