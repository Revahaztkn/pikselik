/** Bir fırça karesi, kodeğin 16 piksellik bloğuna denk gelir. */
const BLOCK = 16;

/** Erimenin görüneceği yeri tutan boya. Tuvalin kendisi maske olarak kullanılır. */
export class Brush {
  size = 5;
  erasing = false;
  private readonly ctx: CanvasRenderingContext2D;
  private last: { x: number; y: number } | null = null;

  constructor(readonly canvas: HTMLCanvasElement, private readonly onChange: (mask: HTMLCanvasElement | null) => void) {
    this.ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      this.last = null;
      this.stroke(event);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!canvas.hasPointerCapture(event.pointerId)) return;
      const moves = event.getCoalescedEvents?.() ?? [];
      (moves.length ? moves : [event]).forEach((move) => this.stroke(move));
    });
    for (const name of ["pointerup", "pointercancel"]) canvas.addEventListener(name, () => {
      this.last = null;
      this.report();
    });
  }

  /** Sahne boyu değişince boya oranını koruyarak taşınır. */
  fit(width: number, height: number) {
    const cols = Math.round(width / BLOCK);
    const rows = Math.round(height / BLOCK);
    if (cols === this.canvas.width && rows === this.canvas.height) return;
    const old = new OffscreenCanvas(this.canvas.width, this.canvas.height);
    old.getContext("2d")!.drawImage(this.canvas, 0, 0);
    this.canvas.width = cols;
    this.canvas.height = rows;
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(old, 0, 0, cols, rows);
    this.report();
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.report();
  }

  private report() {
    const { data } = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    let painted = false;
    for (let i = 3; i < data.length && !painted; i += 4) painted = data[i] > 0;
    this.onChange(painted ? this.canvas : null);
  }

  private stroke(event: PointerEvent) {
    // Tuval ekrana sığdırılırken kenarlarda boşluk kalabilir.
    const box = this.canvas.getBoundingClientRect();
    const scale = Math.min(box.width / this.canvas.width, box.height / this.canvas.height);
    const x = (event.clientX - box.left - (box.width - this.canvas.width * scale) / 2) / scale;
    const y = (event.clientY - box.top - (box.height - this.canvas.height * scale) / 2) / scale;
    const from = this.last ?? { x, y };
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y)));
    for (let i = 1; i <= steps; i++) this.dab(from.x + ((x - from.x) * i) / steps, from.y + ((y - from.y) * i) / steps);
    this.last = { x, y };
    if (!this.erasing) this.onChange(this.canvas);
  }

  private dab(x: number, y: number) {
    const r = this.size / 2;
    this.ctx.fillStyle = "#ff6fb5";
    for (let row = Math.floor(y - r); row <= y + r; row++) {
      for (let col = Math.floor(x - r); col <= x + r; col++) {
        if (Math.hypot(col + 0.5 - x, row + 0.5 - y) > Math.max(r, 0.75)) continue;
        if (this.erasing) this.ctx.clearRect(col, row, 1, 1);
        else this.ctx.fillRect(col, row, 1, 1);
      }
    }
  }
}
