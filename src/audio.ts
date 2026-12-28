import { BeatDetector } from "./beat";

/** Mikrofonu ve video sesini tek hatta toplar; ritim ve kayıt buradan beslenir. */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private bus!: GainNode;
  private analyser!: AnalyserNode;
  private bins!: Uint8Array<ArrayBuffer>;
  private out!: MediaStreamAudioDestinationNode;
  private beat = new BeatDetector();
  private mic: { stream: MediaStream; node: AudioNode } | null = null;
  private source: AudioNode | null = null;

  private open() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.bus = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.3;
      this.bins = new Uint8Array(this.analyser.frequencyBinCount);
      this.out = this.ctx.createMediaStreamDestination();
      this.bus.connect(this.analyser);
      this.bus.connect(this.out);
    }
    void this.ctx.resume();
    return this.ctx;
  }

  get hasMic() {
    return this.mic !== null;
  }

  /** Video dosyasının sesi hem duyulur hem kayda girer. */
  useElement(element: HTMLMediaElement) {
    const ctx = this.open();
    this.dropSource();
    const node = ctx.createMediaElementSource(element);
    node.connect(this.bus);
    node.connect(ctx.destination);
    this.source = node;
  }

  useStream(stream: MediaStream) {
    this.dropSource();
    if (!stream.getAudioTracks().length) return;
    this.source = this.open().createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    this.source.connect(this.bus);
  }

  dropSource() {
    this.source?.disconnect();
    this.source = null;
  }

  async startMic() {
    const ctx = this.open();
    if (this.mic) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    // Mikrofon hoparlöre verilmez, yoksa çınlar.
    const node = ctx.createMediaStreamSource(stream);
    node.connect(this.bus);
    this.mic = { stream, node };
  }

  stopMic() {
    this.mic?.node.disconnect();
    this.mic?.stream.getTracks().forEach((track) => track.stop());
    this.mic = null;
  }

  recordTrack(): MediaStreamTrack | null {
    if (!this.mic && !this.source) return null;
    this.open();
    return this.out.stream.getAudioTracks()[0] ?? null;
  }

  isBeat(now: number) {
    if (!this.ctx) return false;
    this.analyser.getByteFrequencyData(this.bins);
    const top = Math.max(2, Math.ceil(150 / (this.ctx.sampleRate / this.analyser.fftSize)));
    let sum = 0;
    for (let i = 1; i <= top; i++) sum += this.bins[i];
    return this.beat.push(sum / top / 255, now);
  }
}
