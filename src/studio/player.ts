import { FPS, type Media } from "./media";
import { isPlain, LookPainter, PLAIN } from "../looks";
import { EMPTY_PLAN, lookAt, type Plan, restartFor, stepAt } from "./plan";
import { Session } from "./session";

/** Zaman çizelgesini önizler. Geriye sarmak, önceki ana kareden yeniden çözmek demektir. */
export class Player {
  frame = 0;
  playing = false;
  onChange: () => void = () => {};
  onError: () => void = () => {};
  private plan = EMPTY_PLAN;
  private media: ReadonlyMap<number, Media> = new Map();
  private session: Session | null = null;
  private run = 0;
  private readonly ctx: CanvasRenderingContext2D;
  /** Renk efekti uygulanmamış son resim ve ait olduğu adım. */
  private readonly raw = new OffscreenCanvas(2, 2);
  private readonly rawCtx = this.raw.getContext("2d", { alpha: false })!;
  private readonly looks = new LookPainter();
  private shown = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  get frames() {
    return this.plan.frames;
  }

  load(plan: Plan, media: ReadonlyMap<number, Media>) {
    this.plan = plan;
    // Dosya silinse ya da yeniden hazırlansa da oynayan plan kendi paketlerini tutar.
    this.media = new Map([...media].map(([id, item]) => [id, { ...item }]));
    void this.seek(Math.min(this.frame, Math.max(0, plan.frames - 1)));
  }

  resize(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.raw.width = width;
    this.raw.height = height;
  }

  private paint() {
    const { firstFrame, frames } = this.plan.steps[this.shown];
    // Renk kayması kareye bağlıdır; donan resimde de oynamaya devam eder.
    const frame = Math.min(firstFrame + frames - 1, Math.max(firstFrame, this.frame));
    this.looks.draw(this.ctx, this.raw, this.canvas.width, this.canvas.height, lookAt(this.plan, frame) ?? PLAIN, frame);
  }

  private open(target: number) {
    this.session?.close();
    const run = ++this.run;
    const session = new Session(
      this.plan, this.media,
      (step, picture) => {
        if (run === this.run && step >= target && this.plan.steps[step].frames > 0) {
          this.rawCtx.drawImage(picture, 0, 0, this.canvas.width, this.canvas.height);
          this.shown = step;
          this.paint();
        }
        picture.close();
      },
      (error) => {
        if (run !== this.run) return;
        console.warn(error);
        this.pause();
        this.onError();
      },
    );
    this.session = session;
    return { run, session };
  }

  private async rollTo(session: Session, run: number, target: number) {
    for (let i = restartFor(this.plan, target); i <= target; i++) {
      session.feed(i);
      while (session.queued > 16 && run === this.run) await new Promise((resolve) => setTimeout(resolve, 2));
      if (run !== this.run) return false;
    }
    return true;
  }

  async seek(frame: number) {
    this.playing = false;
    this.frame = Math.max(0, Math.min(frame, this.plan.frames - 1));
    if (!this.plan.frames) {
      this.run++;
      this.session?.close();
      this.frame = 0;
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      return this.onChange();
    }
    this.onChange();
    const target = stepAt(this.plan, this.frame);
    const { run, session } = this.open(target);
    if (await this.rollTo(session, run, target)) await session.flush().catch(() => {});
  }

  async play() {
    if (!this.plan.frames || this.playing) return;
    if (this.frame >= this.plan.frames - 1) this.frame = 0;
    this.playing = true;
    let step = stepAt(this.plan, this.frame);
    const { run, session } = this.open(step);
    if (!(await this.rollTo(session, run, step))) return;
    this.onChange();
    const base = this.frame;
    let started = performance.now();
    const tick = (now: number) => {
      if (run !== this.run || !this.playing) return;
      // Çözücü yetişemezse saati beklet; kare atlamak erimeyi değiştirirdi.
      if (session.queued > 8) started += 1000 / FPS;
      this.frame = Math.min(this.plan.frames - 1, Math.max(this.frame, base + Math.floor(((now - started) * FPS) / 1000)));
      const target = stepAt(this.plan, this.frame);
      while (step < target) session.feed(++step);
      if (this.shown === step && !isPlain(lookAt(this.plan, this.frame) ?? PLAIN)) this.paint();
      this.onChange();
      if (this.frame >= this.plan.frames - 1) return this.pause();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    // Çözücüde bekleyen son kare de ekrana gelsin.
    void this.session?.flush().catch(() => {});
    this.onChange();
  }
}
