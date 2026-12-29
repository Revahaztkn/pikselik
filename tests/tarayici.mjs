// Derlenmiş uygulamayı gerçek Chrome'da, sahte kamera ve mikrofonla dener.
// Kullanım: npm run build && npm run test:tarayici
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const OUT = "tests/cikti";
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 5197);
const server = await preview({ preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "GECTI" : "KALDI"}  ${name}  ${detail}`);
  if (!ok) failures.push(name);
};

async function open(name, options = {}, init) {
  const context = await browser.newContext({ locale: "tr-TR", viewport: { width: 1280, height: 760 }, acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => check(`${name}: sayfa hatasi`, false, e.message));
  page.on("console", (m) => (m.type() === "error" || (name !== "vp8" && m.text().startsWith("Kodek"))) && check(`${name}: konsol hatasi`, false, m.text()));
  await page.addInitScript(movingCamera);
  if (init) await page.addInitScript(init);
  await page.goto(`http://localhost:${PORT}/live.html`);
  await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 20);
  return page;
}
/** Chrome'un sahte kamerası siyah kalabiliyor; onun yerine hareketli, desenli bir kare akışı verilir. */
const movingCamera = () => {
  const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    if (!constraints.video) return original(constraints);
    const c = document.createElement("canvas");
    c.width = 1280; c.height = 720;
    const g = c.getContext("2d");
    const tile = document.createElement("canvas");
    tile.width = tile.height = 720;
    const t = tile.getContext("2d");
    for (let y = 0; y < 18; y++) for (let x = 0; x < 18; x++) {
      t.fillStyle = `hsl(${(x * 67 + y * 131) % 360} 55% ${25 + ((x * 31 + y * 17) % 50)}%)`;
      t.fillRect(x * 40, y * 40, 40, 40);
    }
    let s = 0;
    const draw = () => {
      if (!window.__dur) s += 0.033;
      window.__yer = [Math.round(280 + Math.sin(s * 1.7) * 260), Math.round(Math.cos(s * 1.3) * 120)];
      g.fillStyle = "#567"; g.fillRect(0, 0, 1280, 720);
      g.drawImage(tile, 280 + Math.sin(s * 1.7) * 260, Math.cos(s * 1.3) * 120);
    };
    setInterval(draw, 33); draw();
    return c.captureStream(30);
  };
};
const stats = (page) => page.evaluate(() => ({ ...window.pikselik.engine.stats }));
/** Ekrandaki resim ile motora giren temiz kare arasındaki ortalama fark (0-255). */
const distance = (page) => page.evaluate(async () => {
  const engine = window.pikselik.engine;
  const read = (image) => {
    const g = new OffscreenCanvas(160, 90).getContext("2d");
    g.drawImage(image, 0, 0, 160, 90);
    return g.getImageData(0, 0, 160, 90).data;
  };
  // Görüntüyü durdur; girdi 12 kodlanmış kare boyunca aynı kalınca ölç.
  // Sabit süre beklemek, yük altında hareket gecikmesini fark sanıyordu.
  const videos = [...document.querySelectorAll("body > video")].filter((v) => v.src);
  window.__dur = true;
  videos.forEach((v) => v.pause());
  const deadline = performance.now() + 4000;
  let previous = "";
  let since = engine.stats.encoded;
  while (performance.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
    const now = read(engine.input).join();
    if (now !== previous) since = engine.stats.encoded;
    else if (engine.stats.encoded - since >= 12) break;
    previous = now;
  }
  const a = read(engine.canvas), b = read(engine.input);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  window.__dur = false;
  videos.forEach((v) => v.play());
  return sum / a.length;
});
const photo = (page) => page.evaluate(async () => {
  const c = new OffscreenCanvas(640, 480);
  const g = c.getContext("2d");
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#ff6fb5" : "#2417c9"; g.fillRect(i * 80, 0, 80, 480); }
  return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())];
}).then((bytes) => ({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(bytes) }));

async function effects(name, init) {
  const page = await open(name, {}, init);
  await page.screenshot({ path: `${OUT}/${name}-acilis.png` });
  await page.click("#start-camera");
  await page.waitForFunction(() => document.querySelector('[data-source="camera"]').getAttribute("aria-pressed") === "true");
  await page.waitForTimeout(1500);
  const base = await distance(page);
  check(`${name}: kamera temiz`, base < 6, `fark ${base.toFixed(1)} ${JSON.stringify(await stats(page))}`);

  const a = await stats(page);
  await page.keyboard.down("u");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${name}-uzat.png` });
  await page.keyboard.up("u");
  const b = await stats(page);
  const ratio = (b.decoded - a.decoded) / (b.encoded - a.encoded);
  check(`${name}: uzat tekrarliyor`, ratio > 2.5, `oran ${ratio.toFixed(1)}, fark ${(await distance(page)).toFixed(1)}`);
  check(`${name}: basili tus birakinca kapandi`, (await page.getAttribute('[data-effect="uzat"]', "aria-pressed")) === "false");

  const smeared = await distance(page);
  check(`${name}: uzat resmi bozdu`, smeared > base + 8, `fark ${smeared.toFixed(1)}`);
  await page.keyboard.press("t");
  await page.waitForTimeout(700);
  const cleaned = await distance(page);
  const inner = await page.evaluate(() => {
    const e = window.pikselik.engine;
    return { acik: [...e.active], bozuk: e.mosher.dirty, bekleyen: e.mosher.keyWanted, kuyruk: e.decoder.decodeQueueSize };
  });
  check(`${name}: temizle`, cleaned < 6, `fark ${cleaned.toFixed(1)}, simdi ${(await distance(page)).toFixed(1)} ${JSON.stringify(inner)}`);

  const place = () => page.evaluate(() => window.__yer);
  const from = await place();
  await page.click('[data-effect="kopar"]');
  check(`${name}: kisa dokunus acik birakti`, (await page.getAttribute('[data-effect="kopar"]', "aria-pressed")) === "true");
  await page.waitForTimeout(300);
  const c = await stats(page);
  await page.waitForTimeout(700);
  check(`${name}: kopar donduruyor`, (await stats(page)).decoded === c.decoded);
  // Kamera başladığı yere dönmüşse sürüklenecek fark kalmaz; yeterince kaymasını bekle.
  await page.waitForFunction(([x, y]) => Math.hypot(window.__yer[0] - x, window.__yer[1] - y) > 80, from);
  const to = await place();
  await page.click('[data-effect="kopar"]');
  await page.waitForTimeout(900);
  const broken = await distance(page);
  check(`${name}: kopar sonrasi eski resim suruklendi`, broken > base + 8, `fark ${broken.toFixed(1)}, kamera ${from} -> ${to}`);
  await page.screenshot({ path: `${OUT}/${name}-kopar.png` });
  await page.keyboard.press("t");
  await page.waitForTimeout(500);
  await page.keyboard.down("a");
  await page.waitForTimeout(1200);
  const glide = await distance(page);
  check(`${name}: akit resmi bozdu`, glide > base + 8, `fark ${glide.toFixed(1)}`);
  await page.keyboard.up("a");

  await page.setInputFiles("#photo-file", await photo(page));
  await page.waitForTimeout(1500);
  const printed = await distance(page);
  check(`${name}: fotograf kameranin yerinde`, printed > 25, `fark ${printed.toFixed(1)}`);
  await page.screenshot({ path: `${OUT}/${name}-fotograf.png` });
  const end = await stats(page);
  check(`${name}: kodek hatasiz`, end.errors === 0, JSON.stringify(end));
}

/** Son çare VP8: kopar çözücüyü düşürse de uygulama kendini toparlamalı. */
async function fallback() {
  const page = await open("vp8", {}, noH264);
  await page.click("#start-camera");
  await page.waitForTimeout(1500);
  const base = await distance(page);
  check("vp8: kamera temiz", base < 6, `fark ${base.toFixed(1)}`);
  for (const key of ["u", "k", "a"]) {
    await page.keyboard.down(key);
    await page.waitForTimeout(700);
    await page.keyboard.up(key);
    await page.waitForTimeout(300);
  }
  await page.keyboard.press("t");
  await page.waitForTimeout(700);
  const after = await distance(page);
  check("vp8: efektlerden sonra calismaya devam", after < 6, `fark ${after.toFixed(1)} ${JSON.stringify(await stats(page))}`);
}

async function recording() {
  const page = await open("kayit");
  await page.click("#start-camera");
  await page.waitForTimeout(1000);
  await page.keyboard.press("r");
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/kayit-suruyor.png` });
  await page.keyboard.press("r");
  await page.waitForSelector("#result[open]");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  const path = `${OUT}/${download.suggestedFilename()}`;
  await download.saveAs(path);
  const info = await page.evaluate(async () => {
    const v = document.querySelector("#result-video");
    v.muted = true;
    await v.play();
    await new Promise((r) => setTimeout(r, 800));
    return { w: v.videoWidth, h: v.videoHeight, t: v.currentTime, audio: v.webkitAudioDecodedByteCount, e: v.error?.message };
  });
  check("kayit: oynuyor ve sesli", info.w > 0 && info.t > 0.3 && info.audio > 0, `${download.suggestedFilename()} ${JSON.stringify(info)}`);
  await page.screenshot({ path: `${OUT}/kayit-sonuc.png` });
  await page.click("#discard");

  await page.setInputFiles("#video-file", path);
  await page.waitForFunction(() => document.querySelector('[data-source="video"]').getAttribute("aria-pressed") === "true");
  await page.waitForTimeout(800);
  check("video: erimeli gecis hatasiz", (await stats(page)).errors === 0, `fark ${(await distance(page)).toFixed(1)}`);

  await page.click("#open-settings");
  await page.selectOption("#format", "0.5625");
  await page.selectOption("#blocks", "480");
  await page.screenshot({ path: `${OUT}/ayarlar.png` });
  await page.click("#settings .big");
  await page.waitForTimeout(1200);
  const size = await page.evaluate(() => [window.pikselik.engine.width, window.pikselik.engine.height]);
  const diff = await distance(page);
  check("ayar: dikey ve iri", size[0] < size[1] && size[1] === 480 && diff < 6, `${size} fark ${diff.toFixed(1)}`);
}

async function mobile() {
  const page = await open("mobil", { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await page.screenshot({ path: `${OUT}/mobil-acilis.png` });
  await page.tap("#start-camera");
  await page.waitForTimeout(1200);
  await page.tap('[data-effect="uzat"]');
  await page.waitForTimeout(600);
  check("mobil: dokunus calisti", (await page.getAttribute('[data-effect="uzat"]', "aria-pressed")) === "true");
  const overflow = await page.evaluate(() => [...document.querySelectorAll("#app button")].filter((b) => {
    if (b.closest("#pads")) return false; // yana kayan sıra
    const r = b.getBoundingClientRect();
    return r.width && (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight);
  }).map((b) => b.textContent));
  const rows = await page.evaluate(() => new Set([...document.querySelectorAll(".bar button")].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect().top)).size);
  const fill = await page.evaluate(() => { const c = document.getElementById("stage"); return (c.width / c.height) / (c.clientWidth / c.clientHeight); });
  check("mobil: kamera ekrani dolduruyor", Math.abs(fill - 1) < 0.05, fill.toFixed(3));
  const covered = await page.evaluate(() => { const r = document.querySelector(".deck").getBoundingClientRect(); return r.height / innerHeight; });
  check("mobil: tuslar ekranin dortte birinden az", covered < 0.25, covered.toFixed(2));
  check("mobil: ust cubuk tek satir", rows === 1);
  check("mobil: tasma yok", overflow.length === 0, overflow.join());
  await page.screenshot({ path: `${OUT}/mobil-kamera.png` });
  await page.tap("#clean");
  check("mobil: siddet efekt kapaninca gizli", !(await page.isVisible("#strength")));
  // Efekt sırasını kaydırmak efekt açmamalı.
  const box = await page.locator('[data-effect="kopar"]').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const y = box.y + 20, x = box.x + 40;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - i * 14, y }] }); await page.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
  const swipe = await page.evaluate(() => ({ kaydi: document.getElementById("pads").scrollLeft, acik: [...window.pikselik.engine.active] }));
  check("mobil: kaydirmak efekt acmiyor", swipe.kaydi > 50 && swipe.acik.length === 0, JSON.stringify(swipe));
  await page.screenshot({ path: `${OUT}/mobil-sade.png` });
  await page.tap("#open-tools");
  await page.screenshot({ path: `${OUT}/mobil-araclar.png` });
  await page.tap("#rhythm");
  check("mobil: arac secince panel kapandi", !(await page.isVisible("#tools")));
  await page.tap("#record");
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${OUT}/mobil-kayit.png` });
  await page.tap("#record");
  await page.waitForSelector("#result[open]");
  check("mobil: kayit alindi", true);
}

const noH264 = () => {
  const original = VideoEncoder.isConfigSupported.bind(VideoEncoder);
  VideoEncoder.isConfigSupported = (c) => (c.codec.startsWith("avc") ? Promise.resolve({ supported: false }) : original(c));
};
/** Ad verilirse yalnızca o senaryolar çalışır: node tests/... ad */
const runAll = (all) => Promise.allSettled(Object.entries(all)
  .filter(([name]) => process.argv.length < 3 || process.argv.includes(name)).map(([, run]) => run()));
const results = await runAll({ effects: () => effects("h264"), fallback, recording, mobile });
results.forEach((r) => r.status === "rejected" && check("senaryo", false, r.reason.message));
await browser.close();
server.httpServer.close();
console.log(failures.length ? `\n${failures.length} sorun` : "\nHepsi gecti");
process.exit(failures.length ? 1 : 0);
