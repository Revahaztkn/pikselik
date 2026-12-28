import type { Painter } from "./engine";

const SCENE_MS = 3800;

/** Kamera açılmadan önce motoru besleyen renkli sahneler. onCut her sahne geçişinde çağrılır. */
export function createDemo(still: boolean, onCut: (index: number) => void, wordY = 0.5): Painter {
  let shown = 0;
  let began = -1;
  return (ctx, w, h, now) => {
    if (began < 0) began = now;
    const elapsed = still ? 900 : now - began;
    const index = Math.floor(elapsed / SCENE_MS);
    if (index !== shown) {
      shown = index;
      onCut(index);
    }
    scenes[index % scenes.length](ctx, w, h, (elapsed % SCENE_MS) / 1000, h > w ? 0.33 : wordY);
    return true;
  };
}

type Scene = (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number, t: number, wordY: number) => void;

const word = (ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, size: number, color: string) => {
  ctx.font = `${size}px "Climate Crisis", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText("PİKSELİK", x, y);
};

const scenes: Scene[] = [
  (ctx, w, h, t, wordY) => {
    ctx.fillStyle = "#ff6fb5";
    ctx.fillRect(0, 0, w, h);
    const r = Math.min(w, h) * 0.42;
    ctx.fillStyle = "#ffe04a";
    ctx.beginPath();
    ctx.arc(w * (0.2 + t * 0.17), h * (0.45 + Math.sin(t * 2) * 0.15), r, 0, Math.PI * 2);
    ctx.fill();
    word(ctx, w / 2 + Math.sin(t * 1.6) * w * 0.05, h * wordY + Math.sin(t * 2.4) * h * 0.08, w * 0.128, "#2417c9");
  },
  (ctx, w, h, t) => {
    ctx.fillStyle = "#3fe0a0";
    ctx.fillRect(0, 0, w, h);
    const step = w / 6;
    for (let i = -2; i < 9; i++) {
      ctx.fillStyle = i % 2 ? "#ff7a1a" : "#2417c9";
      ctx.beginPath();
      ctx.arc(i * step + t * step * 0.9, h * (0.5 + 0.32 * Math.sin(i * 1.3 + t * 2.5)), step * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  (ctx, w, h, t, wordY) => {
    ctx.fillStyle = "#7ccbff";
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(t * 0.7);
    const colors = ["#f0263c", "#ffe04a", "#2417c9", "#ff6fb5"];
    const size = Math.max(w, h);
    colors.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.rotate(Math.PI / 2);
      ctx.fillRect(size * 0.08, -size * 0.06, size * (0.25 + 0.08 * Math.sin(t * 3 + i)), size * 0.17);
    });
    ctx.restore();
    word(ctx, w / 2, h * (wordY - 0.13 + t * 0.07), w * 0.113, "#ffffff");
  },
];
