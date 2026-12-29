// Yeni efektler, fırça, hazır efektler, GIF, kaydetme, geri alma ve vuruşa göre kesme.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const OUT = "tests/cikti";
mkdirSync(OUT, { recursive: true });
// Senaryolar ayrı süreçlerde yan yana çalışabilsin.
const PORT = Number(process.env.PORT ?? 5193);
const URL_ = `http://localhost:${PORT}/`;
const server = await preview({ preview: { port: PORT, strictPort: true } });
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "GECTI" : "KALDI"}  ${name}  ${detail}`);
  if (!ok) failures.push(name);
};
async function open(name, path, options = {}) {
  const context = await browser.newContext({ locale: "tr-TR", viewport: { width: 1360, height: 860 }, acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => check(`${name}: sayfa hatasi`, false, e.message));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !m.text().includes("willReadFrequently") && check(`${name}: konsol`, false, m.text().slice(0, 200)));
  await page.goto(URL_ + path);
  return page;
}
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const gifInfo = (page, bytes) => page.evaluate(async (bytes) => {
  const decoder = new ImageDecoder({ data: new Uint8Array(bytes), type: "image/gif" });
  await decoder.completed;
  const { image } = await decoder.decode({ frameIndex: 0 });
  return { frames: decoder.tracks.selectedTrack.frameCount, w: image.displayWidth, h: image.displayHeight, ms: image.duration / 1000 };
}, [...bytes]);
async function saveDownload(page, click, path) {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), click()]);
  await download.saveAs(path);
  const { readFileSync } = await import("node:fs");
  return readFileSync(path);
}
/** Motora denetlenebilir bir sahne verir. */
const paintWith = (page, kind) => page.evaluate((kind) => {
  const e = window.pikselik.engine;
  window.n = 0;
  e.setPainter((g, w, h) => {
    const n = window.n;
    if (!window.dur) window.n++;
    if (kind === "sayac") { g.fillStyle = `rgb(${n % 256} ${n % 256} ${n % 256})`; g.fillRect(0, 0, w, h); }
    if (kind === "yarim") { g.fillStyle = "#101010"; g.fillRect(0, 0, w, h); g.fillStyle = "#f0f0f0"; g.fillRect(w / 2, 0, w / 2, h); }
    if (kind === "doku") for (let y = 0; y < h; y += 48) for (let x = -96; x < w + 96; x += 48) {
      g.fillStyle = `hsl(${(x * 7 + y * 13 + 960) % 360} 60% ${30 + ((x * 3 + y + 960) % 40)}%)`;
      g.fillRect(x + Math.sin(n / 9) * 90, y, 49, 49);
    }
    return true;
  }, false);
}, kind);

async function liveEffects() {
  const page = await open("canli", "live.html");
  await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 20);
  await page.evaluate(() => (document.getElementById("start").hidden = true));

  await paintWith(page, "sayac");
  await page.waitForFunction(() => window.n > 60);
  await page.keyboard.down("g");
  const levels = await page.evaluate(async () => {
    const e = window.pikselik.engine, seen = [];
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 50));
      seen.push(e.inputCtx.getImageData(9, 9, 1, 1).data[0]);
    }
    return seen;
  });
  check("geri sar: kareler sondan basa", levels.every((v, i) => !i || v <= levels[i - 1]) && levels[0] - levels.at(-1) > 6, levels.join());
  await page.keyboard.up("g");

  await paintWith(page, "yarim");
  await settle(page, 700);
  const row = () => page.evaluate(() => {
    const c = window.pikselik.engine.canvas;
    const { data } = c.getContext("2d").getImageData(0, 100, c.width, 1);
    const edge = (channel) => { for (let x = 1; x < c.width; x++) if ((data[x * 4 + channel] > 128) !== (data[(x - 1) * 4 + channel] > 128)) return x; };
    return { left: data[40], right: data[(c.width - 20) * 4], red: edge(0), green: edge(1), blue: edge(2) };
  });
  const plain = await row();
  await page.keyboard.press("s");
  await settle(page, 300);
  const negative = await row();
  check("ters renk", plain.left < 40 && negative.left > 215 && negative.right < 40, JSON.stringify([plain, negative]));
  await page.keyboard.press("s");
  await page.keyboard.press("e");
  await settle(page, 300);
  const shifted = await row();
  check("renk kaymasi: kanallar ayrildi", shifted.blue - shifted.red > 8 && Math.abs(shifted.green - plain.green) < 3, JSON.stringify(shifted));
  await page.keyboard.press("t");

  await paintWith(page, "doku");
  await settle(page, 700);
  // Hareketi dondurup iki yarının kaynaktan farkını ölç.
  const halves = () => page.evaluate(async () => {
    const e = window.pikselik.engine;
    window.dur = true;
    const start = e.stats.encoded;
    while (e.stats.encoded < start + 14) await new Promise((r) => setTimeout(r, 30));
    const read = (image) => { const g = new OffscreenCanvas(160, 90).getContext("2d"); g.drawImage(image, 0, 0, 160, 90); return g.getImageData(0, 0, 160, 90).data; };
    const a = read(e.canvas), b = read(e.input), sum = [0, 0];
    for (let i = 0; i < a.length; i++) sum[(i >> 2) % 160 < 80 ? 0 : 1] += Math.abs(a[i] - b[i]);
    window.dur = false;
    return sum.map((s) => +(s / (a.length / 2)).toFixed(1));
  });
  const calm = await halves();
  await page.keyboard.down("p");
  await settle(page, 1800);
  await page.keyboard.up("p");
  const noisy = await halves();
  check("parazit bozdu", noisy[0] > calm[0] + 5, JSON.stringify([calm, noisy]));
  await page.keyboard.press("t");
  await settle(page, 600);

  await page.click("#brush");
  await page.fill("#brush-size", "16");
  const box = await page.evaluate(() => {
    const c = document.getElementById("mask"), r = c.getBoundingClientRect(), k = Math.min(r.width / c.width, r.height / c.height);
    return { x: r.left + (r.width - c.width * k) / 2, y: r.top + (r.height - c.height * k) / 2, w: c.width * k, h: c.height * k };
  });
  for (let y = 0.3; y < 1; y += 0.15) {
    await page.mouse.move(box.x + box.w * 0.06, box.y + box.h * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.w * 0.34, box.y + box.h * y, { steps: 6 });
    await page.mouse.up();
  }
  await page.keyboard.down("u");
  await settle(page, 1500);
  await page.screenshot({ path: `${OUT}/firca.png` });
  await page.keyboard.up("u");
  const masked = await halves();
  check("firca: yalniz boyali yer erir", masked[0] > 8 && masked[1] < 1, JSON.stringify(masked));
  await page.click("#brush-clear");
  check("firca: tumunu sil", await page.evaluate(() => window.pikselik.engine.mask === null));
  await page.click("#brush");

  for (const name of ["ruya", "cokus", "klip"]) {
    await page.click(`[data-preset="${name}"]`);
    await settle(page, 1400);
    await page.screenshot({ path: `${OUT}/hazir-${name}.png` });
    await settle(page, 1200);
  }
  check("hazir efektler hatasiz", await page.evaluate(() => window.pikselik.engine.stats.errors === 0));
  await page.keyboard.press("t");
  check("temizle hazir efekti kapatti", (await page.locator('[data-preset][aria-pressed="true"]').count()) === 0);

  await page.evaluate(() => (document.getElementById("mic").checked = false));
  await page.keyboard.press("r");
  await settle(page, 2500);
  await page.keyboard.press("r");
  await page.waitForSelector("#result[open]");
  const bytes = await saveDownload(page, () => page.click("#gif"), `${OUT}/canli.gif`);
  const info = await gifInfo(page, bytes);
  check("canli gif", info.frames >= 18 && info.frames <= 32 && Math.max(info.w, info.h) === 480 && info.ms === 100, `${(bytes.length / 1e6).toFixed(1)} MB ${JSON.stringify(info)}`);
  await page.screenshot({ path: `${OUT}/canli-gif.png` });
}

async function phones() {
  for (const [name, viewport] of [["dik", { width: 360, height: 740 }], ["yan", { width: 740, height: 360 }]]) {
    const page = await open(name, "live.html", { viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 5);
    await page.screenshot({ path: `${OUT}/yeni-${name}-acilis.png` });
    check(`telefon ${name}: acilis ust dugmeleri ortmuyor`, await page.evaluate(() => { const r = document.getElementById("start").getBoundingClientRect(); return r.top >= 52 && r.bottom <= innerHeight; }));
    await page.setInputFiles("#video-file", ["public/ornek/yuz.mp4"]);
    await page.waitForSelector(".live");
    await page.tap("#open-tools");
    const hidden = await page.evaluate(() => [...document.querySelectorAll("#tools button")].filter((b) => { const r = b.getBoundingClientRect(); return b.offsetWidth && (r.top < 0 || r.right > innerWidth || b.scrollWidth > b.clientWidth + 1); }).map((b) => b.textContent));
    check(`telefon ${name}: araclar sigiyor`, hidden.length === 0, hidden.join());
    await page.screenshot({ path: `${OUT}/yeni-${name}-araclar.png` });
    await page.tap("#brush");
    await page.tap('[data-effect="uzat"]');
    await page.evaluate(() => (document.getElementById("notice").hidden = true));
    await page.screenshot({ path: `${OUT}/yeni-${name}.png` });
    const bad = await page.evaluate(() => {
      const all = [...document.querySelectorAll("#app button, #app input")].filter((b) => b.offsetWidth && !b.closest("#pads"));
      const box = (e) => e.getBoundingClientRect();
      const out = all.filter((b) => { const r = box(b); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || b.scrollWidth > b.clientWidth + 1; });
      const overlap = Math.max(...[...document.querySelectorAll(".bar .key")].map((e) => box(e).bottom)) > box(document.querySelector(".deck")).top;
      if (box(document.getElementById("pads")).width < innerWidth * 0.4) out.push(document.getElementById("pads"));
      return [...out.map((b) => b.textContent || b.id), ...(overlap ? ["ust uste"] : [])];
    });
    check(`telefon ${name}: tasma yok`, bad.length === 0, bad.join());
  }
}

const drums = () => {
  const rate = 48000, n = rate * 8, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const since = (i % (rate / 2)) / rate;
    b.writeInt16LE((Math.sin(2 * Math.PI * 60 * since) * Math.exp(-since * 14) * 0.8 + Math.sin(i * 0.06) * 0.08) * 32000, 44 + i * 2);
  }
  return { name: "davul.wav", mimeType: "audio/wav", buffer: b };
};
const state = (page) => page.evaluate(() => JSON.stringify(window.studyo.clips()));
const saved = (page) => page.waitForFunction(() => window.studyo.saved());
const ready = (page, clips) => page.waitForFunction((n) => window.studyo.clips().length === n && [...window.studyo.media.values()].every((m) => m.state === "ready" && m.reversing === null) && document.querySelector("#export:enabled"), clips);

async function studioEffects() {
  const page = await open("studyo", "studio.html");
  await page.click('[data-size="854x480"]');
  await page.setInputFiles("#files", ["public/ornek/deniz.mp4"]);
  await ready(page, 1);
  await page.selectOption("#inspector select", "ters");
  await page.waitForFunction(() => [...window.studyo.media.values()][0].reversed);
  await ready(page, 1);
  await settle(page);
  const back = await page.evaluate(async () => {
    const { player, media, plan } = window.studyo;
    const item = [...media.values()][0], n = item.packets.length;
    const read = (image) => { const g = new OffscreenCanvas(80, 45).getContext("2d"); g.drawImage(image, 0, 0, 80, 45); return g.getImageData(0, 0, 80, 45).data; };
    const out = [];
    for (const thumb of [1, 4, 7]) {
      await player.seek(n - 1 - thumb * item.thumbEvery);
      const a = read(document.getElementById("preview"));
      const d = item.thumbs.map((t) => { const b = read(t); let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; });
      out.push([thumb, d.indexOf(Math.min(...d))]);
    }
    return { n, plan: plan().frames, out };
  });
  check("studyo ters hareket", back.n === back.plan && back.out.every(([a, b]) => a === b), JSON.stringify(back));

  await page.selectOption("#inspector select", "parazit");
  await page.locator('#inspector .check input').nth(1).check();
  await page.locator('#inspector label', { hasText: "Renk kayması" }).locator('input[type="range"]').fill("7");
  await settle(page);
  await page.screenshot({ path: `${OUT}/studyo-yeni.png` });
  await page.click("#export");
  await page.waitForSelector("#result[open]");
  const diffs = await page.evaluate(async () => {
    const v = document.getElementById("result-video");
    const { player } = window.studyo, out = [];
    if (v.readyState < 2) await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
    const read = (image) => { const g = new OffscreenCanvas(160, 90).getContext("2d"); g.drawImage(image, 0, 0, 160, 90); return g.getImageData(0, 0, 160, 90).data; };
    for (const f of [12, 50, 85]) {
      v.currentTime = (f + 0.5) / 30;
      await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
      await player.seek(f);
      const a = read(v), b = read(document.getElementById("preview"));
      let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
      out.push(+(s / a.length).toFixed(1));
    }
    return out;
  });
  check("studyo parazit+renk: cikti onizlemeyle ayni", diffs.every((d) => d < 7), diffs.join());
  await page.click("#discard");
  await page.click("#export-gif");
  await page.waitForSelector("#result[open]", { timeout: 60000 });
  const bytes = await saveDownload(page, () => page.click("#download"), `${OUT}/studyo.gif`);
  const info = await gifInfo(page, bytes);
  const frames = await page.evaluate(() => window.studyo.plan().frames);
  check("studyo gif", info.frames === Math.ceil(frames / 3) && info.w === 480 && info.ms === 100, `${(bytes.length / 1e6).toFixed(1)} MB ${JSON.stringify(info)}`);
  await page.screenshot({ path: `${OUT}/studyo-gif.png` });
}

async function studioProject() {
  const page = await open("proje", "studio.html");
  page.on("dialog", (d) => d.accept());
  await page.click('[data-size="854x480"]');
  await page.setInputFiles("#files", ["public/ornek/deniz.mp4", "public/ornek/yuz.mp4"]);
  await ready(page, 2);
  await saved(page);
  const two = await state(page);
  await page.click("#inspector .presets .key >> nth=1");
  await saved(page);
  const collapsed = await state(page);
  check("hazir Cokus uygulandi", collapsed !== two && collapsed.includes('"parazit"'));
  await page.keyboard.press("Control+z");
  check("geri al", (await state(page)) === two);
  await page.keyboard.press("Control+y");
  check("yinele", (await state(page)) === collapsed);
  await page.click("#undo");
  await page.click("#media .x >> nth=0");
  await saved(page);
  check("dosya silindi", (await page.evaluate(() => window.studyo.media.size)) === 1);
  await page.click("#undo");
  await ready(page, 2);
  check("silinen dosya geri geldi", (await state(page)) === two && (await page.evaluate(() => window.studyo.media.size)) === 2);
  await page.click("#inspector .presets .key >> nth=2");
  const total = await page.evaluate(() => window.studyo.clips().slice(1).reduce((s, c) => s + (c.effect === "akit" ? c.amount : c.to - c.from), 0));
  check("hazir Muzik klibi sureyi korudu", total === JSON.parse(two)[1].to, String(total));

  await page.setInputFiles("#sound-file", drums());
  await page.waitForSelector("#cut:visible");
  await page.click("#cut");
  await saved(page);
  const cut = await page.evaluate(() => ({ frames: window.studyo.plan().frames, starts: window.studyo.plan().clipStarts, media: new Set(window.studyo.clips().map((c) => c.mediaId)).size }));
  const off = cut.starts.filter((f) => f && Math.min(f % 15, 15 - (f % 15)) > 1);
  check("vurusa gore kesildi", cut.frames === 240 && cut.starts.length >= 15 && off.length === 0 && cut.media === 2, JSON.stringify(cut));
  await settle(page);
  await page.screenshot({ path: `${OUT}/studyo-vurus.png` });
  await page.selectOption("#inspector select", "ters");
  await ready(page, cut.starts.length);
  await saved(page);

  const before = await state(page);
  await page.reload();
  await ready(page, cut.starts.length);
  await page.waitForFunction(() => [...window.studyo.media.values()].some((m) => m.reversed));
  const after = await page.evaluate(() => ({ sound: document.getElementById("sound-name").textContent, w: document.getElementById("width").value }));
  check("yenileyince proje duruyor", (await state(page)) === before && after.sound === "davul.wav" && after.w === "854", JSON.stringify(after));
  await page.click("#new");
  await saved(page);
  await page.reload();
  await settle(page, 1000);
  check("yeni proje bos", (await page.evaluate(() => window.studyo.media.size)) === 0 && (await page.locator(".clip").count()) === 0);
}

/** İlk yarısı 440, ikinci yarısı 880 Hz çalan üç saniyelik video. */
const toneVideo = (page) => page.evaluate(async () => {
  const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 }), g = c.getContext("2d");
  const audio = new AudioContext(), out = audio.createMediaStreamDestination(), tone = audio.createOscillator();
  const volume = new GainNode(audio, { gain: 0.5 });
  tone.connect(volume).connect(out);
  const stream = c.captureStream(30);
  stream.addTrack(out.stream.getAudioTracks()[0]);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8,opus" }), parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  let n = 0;
  const timer = setInterval(() => { g.fillStyle = `hsl(${n++ * 4} 80% 50%)`; g.fillRect(0, 0, 640, 360); g.fillStyle = "#000"; g.fillRect(n * 5, 100, 80, 80); }, 33);
  tone.start();
  recorder.start();
  tone.frequency.setValueAtTime(880, audio.currentTime + 1.5);
  await new Promise((r) => setTimeout(r, 3000));
  await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
  clearInterval(timer);
  return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
}).then((bytes) => ({ name: "ton.webm", mimeType: "video/webm", buffer: Buffer.from(bytes) }));
/** Videoyu oluşturur; istenen saniyelerdeki [frekans, ses gücü] değerlerini ölçer. */
async function exportedSound(page, times) {
  await page.waitForFunction(() => document.querySelector("#export:enabled"));
  await page.click("#export");
  await page.waitForSelector("#result[open]");
  const result = await page.evaluate(async (times) => {
    const bytes = await (await fetch(document.getElementById("download").href)).arrayBuffer();
    const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes).catch(() => null);
    if (!buffer) return null;
    const data = buffer.getChannelData(0), n = 9600;
    return { seconds: +buffer.duration.toFixed(2), at: times.map((t) => {
      const start = Math.round(t * 48000);
      let crossings = 0, power = 0;
      for (let i = start; i < start + n; i++) { if ((data[i] >= 0) !== (data[i + 1] >= 0)) crossings++; power += data[i] ** 2; }
      return [Math.round((crossings / 2 / n) * 48000), +Math.sqrt(power / n).toFixed(3)];
    }) };
  }, times);
  await page.click("#discard");
  return result;
}
const near = ([hz, power], wanted) => Math.abs(hz - wanted) < wanted * 0.04 && power > 0.1;

async function studioSound() {
  const page = await open("ses", "studio.html");
  page.on("dialog", (d) => d.accept());
  await page.click('[data-size="854x480"]');
  await page.setInputFiles("#files", await toneVideo(page));
  await ready(page, 1);
  await settle(page);
  const n = await page.evaluate(() => window.studyo.plan().frames);
  const end = n / 30;
  const normal = await exportedSound(page, [0.6, end - 0.7]);
  check("ses: klibin sesi ciktida", near(normal.at[0], 440) && near(normal.at[1], 880) && Math.abs(normal.seconds - end) < 0.1, JSON.stringify([end, normal]));

  // Çıkan MP4 (AAC sesli) geri alınabilmeli. Boyutu iki kez değiştirmek fazladan klip eklememeli.
  const mp4 = await page.evaluate(async () => [...new Uint8Array(await (await fetch(document.getElementById("download").href)).arrayBuffer())]);
  await page.setInputFiles("#files", { name: "cikti.mp4", mimeType: "video/mp4", buffer: Buffer.from(mp4) });
  await ready(page, 2);
  await page.click("#inspector .actions:not(.presets) .key >> nth=3");
  await page.click('[data-size="1280x720"]');
  await page.click('[data-size="854x480"]');
  await ready(page, 1);
  await settle(page, 600);
  const again = await page.evaluate(() => ({ clips: window.studyo.clips().length, sound: [...window.studyo.media.values()].map((m) => m.audio?.sampleRate) }));
  check("mp4 sesi okundu, boyut degisince klip eklenmedi", again.clips === 1 && again.sound.every(Boolean), JSON.stringify(again));
  await page.click("#media .x >> nth=1");
  await ready(page, 1);
  await settle(page);

  const range = (index) => page.locator('#inspector input[type="range"]').nth(index);
  await range(3).fill("0");
  await settle(page);
  const mute = await exportedSound(page, [0.6]);
  check("ses: 0 yapinca ses yok", mute === null || mute.at[0][1] < 0.001, JSON.stringify(mute));
  await range(3).fill("40");
  await settle(page);
  const quiet = await exportedSound(page, [0.6]);
  check("ses: yuzde 40", Math.abs(quiet.at[0][1] / normal.at[0][1] - 0.4) < 0.05, JSON.stringify(quiet));
  await range(3).fill("100");

  await page.selectOption("#inspector select", "ters");
  await page.waitForFunction(() => [...window.studyo.media.values()][0].reversed);
  await settle(page);
  const back = await exportedSound(page, [0.6, end - 0.7]);
  check("ses: ters hareket sesi de cevirdi", near(back.at[0], 880) && near(back.at[1], 440), JSON.stringify(back));
  await page.selectOption("#inspector select", "uzat");
  await settle(page);
  const slow = await exportedSound(page, [0.6, 3]);
  check("ses: uzat 4 kat yavaslatti", near(slow.at[0], 110) && near(slow.at[1], 110) && Math.abs(slow.seconds - 4) < 0.1, JSON.stringify(slow));

  // Önizlemede de duyulmalı: çalan düğümün çıkışını dinle.
  await page.evaluate(() => {
    const original = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...rest) {
      if (target instanceof AudioDestinationNode && this.context instanceof AudioContext) original.call(this, (window.ear = this.context.createAnalyser()));
      return original.call(this, target, ...rest);
    };
  });
  // Bilgisayar yoğunken geç kalmasın diye çalma boyunca sayfanın içinde ölçülür.
  await page.evaluate(() => {
    window.studyo.player.seek(0);
    window.heard = { peak: 0, frame: 0 };
    const data = new Float32Array(2048);
    setInterval(() => {
      if (!window.ear || !window.studyo.player.playing) return;
      window.ear.getFloatTimeDomainData(data);
      window.heard = { peak: Math.max(window.heard.peak, ...data.map(Math.abs)), frame: window.studyo.player.frame };
    }, 50);
  });
  await page.click("#play");
  await page.waitForFunction(() => window.heard.peak > 0.1, null, { timeout: 8000 }).catch(() => {});
  const heard = await page.evaluate(() => window.heard);
  await page.evaluate(() => window.studyo.player.pause());
  check("ses: onizlemede duyuluyor", heard.peak > 0.1, JSON.stringify(heard));

  await page.setInputFiles("#sound-file", drums());
  await page.waitForSelector("#music-volume input:visible");
  const lead = await page.evaluate(() => { const b = [...window.studyo.media.values()][0].audio; return +(b.getChannelData(0).findIndex((v) => Math.abs(v) > 0.05) / b.sampleRate).toFixed(3); });
  console.log(`      kaynakta ses ${lead}. saniyede basliyor`);
  await page.screenshot({ path: `${OUT}/studyo-ses.png`, fullPage: true });
  const both = await exportedSound(page, [1.02]);
  await page.locator('#music-volume input[type="range"]').fill("0");
  const only = await exportedSound(page, [1.02]);
  check("ses: muzik kisilabiliyor", near(only.at[0], 110) && Math.abs(both.at[0][1] - only.at[0][1]) > 0.005, JSON.stringify([both, only]));
  await saved(page);

  const second = await page.context().newPage();
  await second.goto(`${URL_}studio.html`);
  await second.waitForSelector("#notice:visible");
  check("iki sekme: ikincisi uyariyor ve kaydetmiyor", (await second.textContent("#notice")).includes("başka bir sekmede") && (await second.evaluate(() => window.studyo.media.size)) === 0);
  await second.close();
  const before = await state(page);
  // Aynı müzik her kayıtta yeniden yazılmamalı.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.puts = [];
    IDBObjectStore.prototype.put = function (value, key) { window.puts.push(key); return put.call(this, value, key); };
  });
  await range(3).fill("80");
  await saved(page);
  await page.click("#undo");
  await saved(page);
  check("kayit: muzik yeniden yazilmadi", !(await page.evaluate(() => window.puts)).includes("ses") && (await state(page)) === before);
  await page.reload();
  await ready(page, 1);
  check("ses ayarlari yenileyince duruyor", (await state(page)) === before && (await page.locator('#music-volume input[type="range"]').inputValue()) === "0");
}

async function liveSources() {
  const page = await open("kaynak", "live.html");
  page.removeAllListeners("console");
  const tone = await toneVideo(page);
  await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 10);
  const size = () => page.evaluate(() => `${window.pikselik.engine.width}x${window.pikselik.engine.height}`);
  await page.evaluate(() => (document.getElementById("mic").checked = false));
  const first = await size();
  await page.keyboard.press("r");
  await settle(page, 600);
  await page.setInputFiles("#video-file", tone);
  await page.waitForFunction(() => document.querySelector('[data-source="video"]').getAttribute("aria-pressed") === "true");
  await settle(page, 800);
  const during = await size();
  await page.keyboard.press("r");
  await page.waitForSelector("#result[open]");
  await settle(page, 600);
  const after = await size();
  check("kayit: surerken boyut degismedi, sonra uydu", first === during && after !== first, [first, during, after].join(" "));
  await page.click("#discard");
  // Sesi, kayda giden hattan dinle.
  await page.evaluate(() => {
    const disconnect = AudioNode.prototype.disconnect;
    window.cuts = 0;
    AudioNode.prototype.disconnect = function (...a) { window.cuts++; return disconnect.apply(this, a); };
  });
  await page.setInputFiles("#video-file", { name: "bozuk.mp4", mimeType: "video/mp4", buffer: Buffer.from("video degil") });
  await page.waitForSelector("#notice:visible");
  await settle(page, 300);
  check("bozuk video: oynayanin sesi kesilmedi", (await page.evaluate(() => window.cuts)) === 0 && (await page.getAttribute('[data-source="video"]', "aria-pressed")) === "true");
}

/** Ad verilirse yalnızca o senaryolar çalışır: node tests/... ad */
const runAll = (all) => Promise.allSettled(Object.entries(all)
  .filter(([name]) => process.argv.length < 3 || process.argv.includes(name)).map(([, run]) => run()));
const results = await runAll({ liveEffects, phones, studioEffects, studioProject, studioSound, liveSources });
results.forEach((r) => r.status === "rejected" && check("senaryo", false, r.reason.message));
await browser.close();
server.httpServer.close();
console.log(failures.length ? `\n${failures.length} sorun` : "\nHepsi gecti");
process.exit(failures.length ? 1 : 0);
