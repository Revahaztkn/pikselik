/** Çözülmüş resmin üstüne uygulanan renk efektleri. Erimenin kendisini değiştirmez. */
export interface Look {
  /** Renk kayması, 0-10. */
  shift: number;
  negative: boolean;
}
export const PLAIN: Look = { shift: 0, negative: false };
export const isPlain = (look: Look) => look.shift === 0 && !look.negative;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class LookPainter {
  private readonly scratch = new OffscreenCanvas(2, 2);
  private readonly ctx = this.scratch.getContext("2d")!;

  /** Kare numarası aynıysa sonuç da aynıdır; önizleme ve çıktı böyle eşleşir. */
  draw(target: Ctx, picture: CanvasImageSource, w: number, h: number, look: Look, frame: number) {
    target.globalCompositeOperation = "source-over";
    if (look.shift > 0) this.split(target, picture, w, h, look.shift, frame);
    else target.drawImage(picture, 0, 0, w, h);
    if (look.negative) {
      target.globalCompositeOperation = "difference";
      target.fillStyle = "#fff";
      target.fillRect(0, 0, w, h);
    }
    target.globalCompositeOperation = "source-over";
  }

  private split(target: Ctx, picture: CanvasImageSource, w: number, h: number, amount: number, frame: number) {
    if (this.scratch.width !== w || this.scratch.height !== h) {
      this.scratch.width = w;
      this.scratch.height = h;
    }
    const reach = w * 0.0035 * amount * (0.75 + 0.25 * Math.sin(frame * 0.35));
    const dy = h * 0.001 * amount * Math.cos(frame * 0.23);
    target.fillStyle = "#000";
    target.fillRect(0, 0, w, h);
    for (const [color, dx, y] of [["#f00", -reach, dy], ["#0f0", 0, 0], ["#00f", reach, -dy]] as const) {
      this.ctx.globalCompositeOperation = "source-over";
      // Kaymanın açtığı kenar boş kalmasın diye altta yerinde duran resim var.
      this.ctx.drawImage(picture, 0, 0, w, h);
      if (dx || y) this.ctx.drawImage(picture, dx, y, w, h);
      this.ctx.globalCompositeOperation = "multiply";
      this.ctx.fillStyle = color;
      this.ctx.fillRect(0, 0, w, h);
      target.globalCompositeOperation = "lighter";
      target.drawImage(this.scratch, 0, 0);
    }
    target.globalCompositeOperation = "source-over";
  }
}
