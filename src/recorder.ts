const TYPES = [
  "video/mp4;codecs=avc1.42E028,mp4a.40.2",
  "video/mp4;codecs=avc1.42E028,opus",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm",
];

export interface Recording {
  file: File;
  url: string;
}

export class Recorder {
  private recorder: MediaRecorder | null = null;
  private startedAt = 0;

  get isRecording() {
    return this.recorder !== null;
  }
  get seconds() {
    return this.recorder ? Math.floor((performance.now() - this.startedAt) / 1000) : 0;
  }

  start(canvas: HTMLCanvasElement, audio: MediaStreamTrack | null, onDone: (recording: Recording | null) => void) {
    const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const stream = canvas.captureStream(30);
    // Kopyası kullanılır; kayıt bitince ses hattının kendisi kapanmasın.
    if (audio) stream.addTrack(audio.clone());
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
    const parts: Blob[] = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      this.recorder = null;
      stream.getTracks().forEach((track) => track.stop());
      const type = (recorder.mimeType || mimeType || "video/webm").split(";")[0];
      const blob = new Blob(parts, { type });
      if (!blob.size) return onDone(null);
      const stamp = new Date().toLocaleString("sv").replace(" ", "_").replaceAll(":", "-");
      const file = new File([blob], `pikselik_${stamp}.${type === "video/mp4" ? "mp4" : "webm"}`, { type });
      onDone({ file, url: URL.createObjectURL(file) });
    };
    recorder.ondataavailable = (event) => event.data.size && parts.push(event.data);
    recorder.onstop = finish;
    recorder.start(1000);
    this.recorder = recorder;
    this.startedAt = performance.now();
  }

  stop() {
    if (this.recorder?.state !== "inactive") this.recorder?.stop();
  }
}
