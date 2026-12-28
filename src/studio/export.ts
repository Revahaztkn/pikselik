import {
  AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
  Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_VERY_HIGH,
} from "mediabunny";
import { GIF_FPS, GIF_SECONDS, GifWriter } from "../gif";
import { LookPainter, PLAIN } from "../looks";
import { FPS, type Media } from "./media";
import { lookAt, type Plan } from "./plan";
import { Session } from "./session";

export class Cancelled extends Error {}

interface RenderOptions {
  plan: Plan;
  media: ReadonlyMap<number, Media>;
  width: number;
  height: number;
  signal: AbortSignal;
  onProgress: (percent: number) => void;
}

/** Çizelgenin her karesini sırayla çizer; kareyi yazmak emit'e kalır. limit, yazılacak kare sayısıdır. */
async function renderFrames(options: RenderOptions, canvas: OffscreenCanvas, limit: number, emit: (frame: number) => Promise<void>) {
  const { plan, media, width, height, signal, onProgress } = options;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const looks = new LookPainter();
  const ready: { step: number; picture: VideoFrame }[] = [];
  let failure: unknown = null;
  const session = new Session(plan, media, (step, picture) => {
    if (plan.steps[step].frames > 0) ready.push({ step, picture });
    else picture.close();
  }, (error) => (failure = error));

  let written = 0;
  let held: VideoFrame | null = null;
  const writeUntil = async (end: number) => {
    for (; written < Math.min(end, limit); written++) {
      if (signal.aborted) throw new Cancelled();
      if (held) looks.draw(ctx, held, width, height, lookAt(plan, written) ?? PLAIN, written);
      await emit(written);
    }
  };
  const drain = async () => {
    while (ready.length) {
      const { step, picture } = ready.shift()!;
      const { firstFrame, frames } = plan.steps[step];
      try {
        // Çözücü bir kareyi atlarsa önceki resim onun yerini tutar.
        await writeUntil(firstFrame);
      } finally {
        held?.close();
        held = picture;
      }
      await writeUntil(firstFrame + frames);
      onProgress(Math.floor((written / limit) * 100));
    }
  };

  try {
    for (let i = 0; i < plan.steps.length && written < limit; i++) {
      if (signal.aborted) throw new Cancelled();
      if (failure) throw failure;
      session.feed(i);
      while (session.queued + ready.length > 6 && !failure) {
        await drain();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    await session.flush();
    if (failure) throw failure;
    await drain();
    await writeUntil(limit);
  } finally {
    ready.forEach(({ picture }) => picture.close());
    (held as VideoFrame | null)?.close();
    session.close();
  }
}

export async function exportVideo(options: RenderOptions & { sound: AudioBuffer | null }): Promise<File> {
  const { plan, width, height, sound, signal } = options;
  const canvas = new OffscreenCanvas(width, height);
  const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9"], { width, height });
  if (!codec) throw new Error("no encoder");

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec, quality: QUALITY_VERY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: FPS });
  const audioCodec = sound && (await getFirstEncodableAudioCodec(["aac", "opus"], {
    numberOfChannels: sound.numberOfChannels, sampleRate: sound.sampleRate,
  }));
  const audio = sound && audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);

  try {
    await output.start();
    if (audio && sound) {
      await audio.add(sound);
      audio.close();
    }
    await renderFrames(options, canvas, plan.frames, (frame) => video.add(frame / FPS, 1 / FPS));
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw signal.aborted ? new Cancelled() : error;
  }
  const stamp = new Date().toLocaleString("sv").replace(" ", "_").replaceAll(":", "-");
  return new File([output.target.buffer!], `pikselik_${stamp}.mp4`, { type: "video/mp4" });
}

export async function exportGif(options: RenderOptions): Promise<File> {
  const canvas = new OffscreenCanvas(options.width, options.height);
  const writer = new GifWriter(options.width, options.height);
  const every = FPS / GIF_FPS;
  await renderFrames(options, canvas, Math.min(options.plan.frames, GIF_SECONDS * FPS), async (frame) => {
    if (frame % every === 0) await writer.add(canvas);
  });
  return writer.finish();
}
