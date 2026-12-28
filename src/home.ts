import "./home.css";
import { REPO } from "./config";
import { createDemo } from "./demo";
import { Engine, isSupported, type Painter, stageSize } from "./engine";
import { $ } from "./shell";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
($("bug-link") as HTMLAnchorElement).href = `${REPO}/issues`;

/** Açılıştaki görüntü hazır video değil: uygulamanın motoru çalışıyor. */
async function hero() {
  if (!isSupported()) return;
  const canvas = $<HTMLCanvasElement>("hero");
  await document.fonts.load('40px "Climate Crisis"', "PİKSELİK").catch(() => {});
  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(canvas);
  const engine = new Engine(canvas);
  const scene = createDemo(still, (index) => engine.setPainter(paint, index % 3 !== 0), 0.27);
  const paint: Painter = (ctx, w, h, now) => visible && scene(ctx, w, h, now);
  engine.setPainter(paint, false);
  const { width, height } = stageSize(Math.max(0.8, canvas.clientWidth / canvas.clientHeight), 960);
  await engine.resize(width, height, 3_000_000).catch(() => {});
}
void hero();

// Videolar yalnızca ekrandayken oynar.
const tiles = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
  const video = target as HTMLVideoElement;
  if (isIntersecting && !still) void video.play().catch(() => {});
  else video.pause();
}));
document.querySelectorAll("video.tile").forEach((video) => tiles.observe(video));
