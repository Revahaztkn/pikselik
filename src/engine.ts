import { H264Renumberer } from "./h264";
import { isPlain, type Look, LookPainter, PLAIN } from "./looks";
import { type Effect, Mosher } from "./mosher";

/** Kaynağın o anki karesini çizer; henüz kare yoksa false döner. */
export type Painter = (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, now: number) => boolean;

interface StoredPacket {
  type: "key" | "delta";
  data: Uint8Array;
}
interface CodecPair {
  encoder: VideoEncoderConfig;
  hardwareAcceleration: HardwareAcceleration;
}

const FPS = 30;
/**
 * Sıra ölçümle belirlendi: yeniden numaralanan H.264 tekrar ve eksik kareye dayanıyor,
 * VP8 eksik karede düşebiliyor (o zaman resim temizlenip sürer), bu yüzden son çare.
 * VP9 denendi ve bırakıldı: ikinci ana kareden sonra yanlış resim veriyordu.
 */
const CODECS = ["avc1.42E028", "avc1.42E01F", "vp8"];
/** Kodlayıcı ana kare isteğini yutarsa kaç kare sonra yeniden istenir. */
const KEY_RETRY_FRAMES = 5;
/** Sahne değişiminde ilk farkı ve hemen ardından gelen düzeltmeleri taşıyan paket sayısı. */
const TRANSITION_PACKETS = 3;
/** Geri sarma için saklanan kare sayısı: bir saniye. */
const HISTORY = 30;

export const isSupported = () =>
  "VideoEncoder" in window && "VideoDecoder" in window && "VideoFrame" in window && "OffscreenCanvas" in window;

export class Engine {
  readonly active = new Set<Effect>();
  strength = 4;
  onError: () => void = () => {};
  /** Verilirse yalnızca boyalı yerler erir, kalanı canlı görüntüdür. */
  mask: CanvasImageSource | null = null;

  private readonly out: CanvasRenderingContext2D;
  private readonly input = new OffscreenCanvas(2, 2);
  private readonly inputCtx = this.input.getContext("2d", { alpha: false })!;
  private readonly moshed = new OffscreenCanvas(2, 2);
  private readonly moshedCtx = this.moshed.getContext("2d", { alpha: false })!;
  private readonly layer = new OffscreenCanvas(2, 2);
  private readonly layerCtx = this.layer.getContext("2d")!;
  private readonly painterOfLooks = new LookPainter();
  private currentLook: Look = PLAIN;
  /** Ekrana çizilmeyi bekleyen yeni resim ya da renk var. */
  private stale = false;
  private history: VideoFrame[] = [];
  private rewinding = false;
  private rewindAt = 0;
  private rewindStep = -1;
  private readonly mosher = new Mosher<StoredPacket>();
  private encoder: VideoEncoder | null = null;
  private decoder: VideoDecoder | null = null;
  private pairs: CodecPair[] = [];
  private generation = 0;
  private painter: Painter | null = null;
  private photo: ImageBitmap | null = null;
  /** Ana karesi henüz gelmemiş fotoğraf; istek yutulursa yeniden basılır. */
  private sentPhoto: ImageBitmap | null = null;
  private wantKey = true;
  private framesSinceKeyRequest = -1;
  private lastFrameAt = 0;
  private lastTimestamp = 0;
  private decodeTimestamp = 0;
  private failures: number[] = [];
  /** Testler ve tanı için. */
  readonly stats = { encoded: 0, decoded: 0, errors: 0, codec: "" };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.out = canvas.getContext("2d", { alpha: false })!;
    requestAnimationFrame(this.tick);
  }

  get width() {
    return this.input.width;
  }
  get height() {
    return this.input.height;
  }

  async resize(width: number, height: number, bitrate: number) {
    const generation = ++this.generation;
    this.closeCodecs();
    this.forgetHistory();
    for (const canvas of [this.input, this.canvas, this.moshed, this.layer]) {
      canvas.width = width;
      canvas.height = height;
    }
    const pairs = await findCodecs(width, height, bitrate);
    if (generation !== this.generation) return;
    if (!pairs.length) throw new Error("no codec");
    this.pairs = pairs;
    this.openCodecs();
  }

  /** melt açıksa eski resim kalır ve yeni kaynağın hareketiyle erir. */
  setPainter(painter: Painter | null, melt: boolean) {
    this.painter = painter;
    if (melt) this.mosher.skipNext(TRANSITION_PACKETS);
    else this.clean();
  }

  /** Fotoğrafı ekrana basar; sonraki hareketler onu sürükler. */
  imprint(photo: ImageBitmap) {
    this.photo?.close();
    this.photo = photo;
  }

  set look(look: Look) {
    this.currentLook = look;
    this.stale = true;
  }

  /** Son bir saniyeyi sondan başa oynatır, başa varınca geri döner. */
  set rewind(on: boolean) {
    if (on === this.rewinding) return;
    this.rewinding = on;
    if (on) {
      this.rewindAt = this.history.length - 1;
      this.rewindStep = -1;
    } else {
      // Şimdiki ana sıçrama sahne değişimi gibidir: eski resim yeni hareketle erir.
      this.forgetHistory();
      this.mosher.skipNext(TRANSITION_PACKETS);
    }
  }
  private forgetHistory() {
    this.history.forEach((frame) => frame.close());
    this.history = [];
  }
  private paintHistory(width: number, height: number) {
    this.inputCtx.drawImage(this.history[this.rewindAt], 0, 0, width, height);
    if (this.rewindAt + this.rewindStep < 0 || this.rewindAt + this.rewindStep >= this.history.length) this.rewindStep *= -1;
    this.rewindAt += this.rewindStep;
  }

  /** Erimiş resmi, renk efektini ve boyayı birleştirip ekrana çizer. */
  private compose() {
    this.stale = false;
    const look = this.currentLook;
    const { width, height } = this.canvas;
    const beat = Math.round(this.lastTimestamp / 33_333);
    if (!this.mask) {
      if (isPlain(look)) this.out.drawImage(this.moshed, 0, 0);
      else this.painterOfLooks.draw(this.out, this.moshed, width, height, look, beat);
      return;
    }
    const layer = this.layerCtx;
    this.painterOfLooks.draw(layer, this.moshed, width, height, look, beat);
    layer.globalCompositeOperation = "destination-in";
    layer.imageSmoothingEnabled = false;
    layer.drawImage(this.mask, 0, 0, width, height);
    layer.globalCompositeOperation = "source-over";
    this.out.drawImage(this.input, 0, 0);
    this.out.drawImage(this.layer, 0, 0);
  }

  private keyArrived() {
    this.framesSinceKeyRequest = -1;
    this.sentPhoto?.close();
    this.sentPhoto = null;
  }

  clean() {
    this.photo?.close();
    this.photo = null;
    this.keyArrived();
    this.mosher.skipNext(0);
    this.wantKey = true;
  }

  private tick = (now: number) => {
    requestAnimationFrame(this.tick);
    if (this.stale) this.compose();
    if (now - this.lastFrameAt < 1000 / FPS - 4) return;
    const encoder = this.encoder;
    if (!encoder || encoder.state !== "configured" || encoder.encodeQueueSize > 2) return;

    const { width, height } = this.input;
    if (this.framesSinceKeyRequest >= 0 && ++this.framesSinceKeyRequest > KEY_RETRY_FRAMES) {
      this.wantKey = true;
      this.photo ??= this.sentPhoto;
      if (this.photo === this.sentPhoto) this.sentPhoto = null;
    }
    const photo = this.photo;
    if (photo) {
      drawCover(this.inputCtx, photo, photo.width, photo.height, width, height);
      this.sentPhoto?.close();
      this.sentPhoto = photo;
      this.photo = null;
      this.wantKey = true;
      this.mosher.skipNext(TRANSITION_PACKETS);
    } else if (this.rewinding && this.history.length > 2) {
      this.paintHistory(width, height);
    } else if (!this.painter?.(this.inputCtx, width, height, now)) {
      return;
    }
    this.lastFrameAt = now;
    this.lastTimestamp = Math.max(this.lastTimestamp + 1, Math.round(now * 1000));
    const frame = new VideoFrame(this.input, { timestamp: this.lastTimestamp, alpha: "discard" });
    const keyFrame = this.wantKey;
    if (keyFrame) {
      this.mosher.expectKey();
      this.framesSinceKeyRequest = 0;
    }
    this.wantKey = false;
    if (!this.rewinding && !photo) {
      this.history.push(frame.clone());
      if (this.history.length > HISTORY) this.history.shift()!.close();
    }
    // Resim donmuşken bile boyasız yerler canlı kalmalı.
    if (this.mask || this.currentLook.shift) this.stale = true;
    try {
      encoder.encode(frame, { keyFrame });
    } catch (error) {
      this.recover(error);
    } finally {
      frame.close();
    }
  };

  private openCodecs() {
    this.closeCodecs();
    const pair = this.pairs[0];
    const generation = this.generation;
    const alive = () => generation === this.generation;
    this.stats.codec = `${pair.encoder.codec} ${pair.hardwareAcceleration}`;
    this.mosher.reset();
    this.wantKey = true;

    let renumberer: H264Renumberer | null = null;
    let config: VideoDecoderConfig | undefined;
    const decoder = new VideoDecoder({
      output: (frame) => {
        if (alive()) {
          this.moshedCtx.drawImage(frame, 0, 0, this.canvas.width, this.canvas.height);
          this.stale = true;
          this.stats.decoded++;
        }
        frame.close();
      },
      error: (error) => alive() && this.recover(error),
    });
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (!alive() || decoder.state === "closed") return;
        this.stats.encoded++;
        if (chunk.type === "key") this.keyArrived();
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        const packet: StoredPacket = { type: chunk.type, data };
        // Bazı kodekler ayarı yalnızca ilk ana karede gönderir.
        config = meta?.decoderConfig ?? config;
        // Çözücü yetişemiyorsa tekrarları azalt, gecikme birikmesin.
        const strength = decoder.decodeQueueSize > 8 ? 1 : this.strength;
        for (const item of this.mosher.next(packet, this.active, strength)) {
          if (item.type === "key" && config) {
            // Bekleyen kareleri at: Temizle yavaş cihazda da anında görünsün.
            if (decoder.state === "configured") decoder.reset();
            decoder.configure({
              ...config,
              hardwareAcceleration: pair.hardwareAcceleration,
              optimizeForLatency: true,
            });
            renumberer = pair.encoder.codec.startsWith("avc") ? H264Renumberer.from(config.description) : null;
          }
          if (decoder.state !== "configured") return;
          this.decodeTimestamp += 1000;
          const data = renumberer ? renumberer.next(item.data) : item.data;
          decoder.decode(new EncodedVideoChunk({ type: item.type, data, timestamp: this.decodeTimestamp }));
        }
      },
      error: (error) => alive() && this.recover(error),
    });
    encoder.configure(pair.encoder);
    this.encoder = encoder;
    this.decoder = decoder;
  }

  private closeCodecs() {
    if (this.encoder && this.encoder.state !== "closed") this.encoder.close();
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    this.encoder = this.decoder = null;
  }

  /** Bozuk akış çözücüyü düşürebilir: yeniden aç, art arda olursa başka kodek dene. */
  private recover(error: unknown) {
    console.warn("Kodek yeniden başlatılıyor", error);
    this.stats.errors++;
    const now = performance.now();
    this.failures = [...this.failures.filter((t) => now - t < 5000), now];
    this.generation++;
    if (this.failures.length > 2 && this.pairs.length > 1) {
      this.failures = [];
      this.pairs.shift();
    } else if (this.failures.length > 10) {
      this.closeCodecs();
      this.onError();
      return;
    }
    this.openCodecs();
  }
}

async function findCodecs(width: number, height: number, bitrate: number): Promise<CodecPair[]> {
  const found: CodecPair[] = [];
  for (const codec of CODECS) {
    for (const hardwareAcceleration of ["prefer-software", "no-preference"] as const) {
      const encoder: VideoEncoderConfig = {
        codec, width, height, bitrate, framerate: FPS, latencyMode: "realtime", hardwareAcceleration,
      };
      try {
        const [enc, dec] = await Promise.all([
          VideoEncoder.isConfigSupported(encoder),
          VideoDecoder.isConfigSupported({ codec, hardwareAcceleration }),
        ]);
        if (enc.supported && dec.supported) found.push({ encoder, hardwareAcceleration });
      } catch {
        // Tanınmayan kodek: sıradakine geç.
      }
    }
  }
  return found;
}

export function drawCover(
  ctx: OffscreenCanvasRenderingContext2D, image: CanvasImageSource,
  iw: number, ih: number, w: number, h: number, mirror = false,
) {
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** Uzun kenarı verilen boya indirir; kodekler 16'nın katlarını sever. */
export function stageSize(ratio: number, longSide: number) {
  const fit = (n: number) => Math.max(16, Math.round(n / 16) * 16);
  return ratio >= 1
    ? { width: fit(longSide), height: fit(longSide / ratio) }
    : { width: fit(longSide * ratio), height: fit(longSide) };
}
