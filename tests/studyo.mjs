// Ana sayfa, dil ve Stüdyo'yu gerçek Chrome'da dener.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const OUT = "tests/cikti";
mkdirSync(OUT, { recursive: true });
const URL_ = "http://localhost:5195/";
const server = await preview({ preview: { port: 5195, strictPort: true } });
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const failures = [];
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "GECTI" : "KALDI"}  ${name}  ${detail}`);
  if (!ok) failures.push(name);
};
async function open(name, path, options = {}) {
  const context = await browser.newContext({ locale: "tr-TR", viewport: { width: 1360, height: 860 }, acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.on("pageerror", (e) => check(`${name}: sayfa hatasi`, false, e.message));
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && check(`${name}: konsol`, false, m.text().slice(0, 200)));
  await page.goto(URL_ + path);
  return page;
}
const wav = () => {
  const rate = 48000, n = rate * 3, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i * 0.05) * 9000, 44 + i * 2);
  return { name: "ses.wav", mimeType: "audio/wav", buffer: b };
};
/** Kareye git; önizleme, kaynağın küçük resimleri içinde en çok beklenene mi benziyor? */
const compare = (page, frame, name, sourceFrame) => page.evaluate(async ([frame, name, sourceFrame]) => {
  const { player, media } = window.studyo;
  await player.seek(frame);
  const item = [...media.values()].find((m) => m.name === name);
  const read = (image) => { const g = new OffscreenCanvas(80, 45).getContext("2d"); g.drawImage(image, 0, 0, 80, 45); return g.getImageData(0, 0, 80, 45).data; };
  const a = read(document.getElementById("preview"));
  const diffs = item.thumbs.map((thumb) => { const b = read(thumb); let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; });
  const wanted = Math.round(sourceFrame / item.thumbEvery);
  return { diff: diffs[wanted], best: diffs.indexOf(Math.min(...diffs)) === wanted };
}, [frame, name, sourceFrame]);
/** Küçük resimler kaba küçültüldüğü için doğru karede de birkaç puan fark olur. */
const same = (r) => r.best && r.diff < 13;
const settle = (page) => page.waitForTimeout(400);

async function studio() {
  const page = await open("studyo", "studio.html");
  await page.screenshot({ path: `${OUT}/studyo-bos.png` });
  await page.click('[data-size="854x480"]');
  await page.setInputFiles("#files", ["public/ornek/deniz.mp4", "public/ornek/yuz.mp4"]);
  await page.waitForFunction(() => document.querySelectorAll(".clip").length === 2);
  await settle(page);
  const info = await page.evaluate(() => [...window.studyo.media.values()].map((m) => ({ n: m.packets.length, keys: m.keys.filter(Boolean).length, every: m.thumbEvery })));
  check("studyo: kareler eksiksiz", info.every((m) => m.n > 140 && m.n < 200 && m.keys >= Math.floor(m.n / 60)), JSON.stringify(info));
  const n = info[0].n;
  for (const f of [0, 45, 90]) {
    const d = await compare(page, f, "deniz.mp4", f);
    check(`studyo: temiz kare ${f}`, same(d), JSON.stringify(d));
  }
  // Örnek yuz.mp4 baştan 30. karede de yüz gösterir; eriyen klipte deniz karışmalı.
  const melted = await compare(page, n + 30, "yuz.mp4", 30);
  await page.screenshot({ path: `${OUT}/studyo-erime.png` });
  await page.uncheck('#inspector input[type="checkbox"]');
  await settle(page);
  const clean = await compare(page, n + 30, "yuz.mp4", 30);
  check("studyo: erit ayari", same(clean) && melted.diff > clean.diff + 8, JSON.stringify([melted, clean]));
  await page.check('#inspector input[type="checkbox"]');

  const before = await page.evaluate(() => window.studyo.plan().frames);
  await page.selectOption("#inspector select", "uzat");
  await settle(page);
  const stretched = await page.evaluate(() => window.studyo.plan().frames);
  check("studyo: uzat 30 kareyi 4 katina cikardi", stretched === n + 120, `${before} -> ${stretched}`);
  await page.selectOption("#inspector select", "akit");
  await settle(page);
  check("studyo: akit 45 kare", (await page.evaluate(() => window.studyo.plan().frames)) === n + 45);
  await page.selectOption("#inspector select", "uzat");
  await settle(page);
  await page.locator('#inspector input[type="range"]').first().fill("60");
  await settle(page);
  await page.screenshot({ path: `${OUT}/studyo-dolu.png` });
  const range = await page.$$eval('#inspector input[type="number"]', (all) => all.slice(0, 2).map((x) => +x.value));
  check("studyo: baslangic bitisi gecince aralik kayiyor", range[0] === 60 && range[1] === 89, range.join("-"));
  await page.locator(".actions:not(.presets) .key").first().click();
  check("studyo: sira degisti", (await page.locator(".clip").first().getAttribute("class")).includes("uzat"));
  await page.locator(".actions:not(.presets) .key").nth(1).click();
  await settle(page);

  await page.setInputFiles("#sound-file", wav());
  await page.waitForFunction(() => document.getElementById("sound-name").textContent === "ses.wav");
  await page.evaluate(() => window.studyo.player.seek(0));
  await page.click("#play");
  await page.waitForTimeout(1500);
  const at = await page.evaluate(() => window.studyo.player.frame);
  await page.click("#play");
  check("studyo: oynatma gercek hizda", at > 30 && at < 55, `1.5 sn icinde ${at} kare`);

  const frames = await page.evaluate(() => window.studyo.plan().frames);
  const began = Date.now();
  await page.click("#export");
  await page.waitForSelector("#result[open]");
  const took = ((Date.now() - began) / 1000).toFixed(1);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
  await download.saveAs(`${OUT}/studyo-cikti.mp4`);
  const result = await page.evaluate(async () => {
    const v = document.getElementById("result-video");
    const { player, plan } = window.studyo;
    v.muted = true;
    if (v.readyState < 2) await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
    const read = (image) => { const g = new OffscreenCanvas(80, 45).getContext("2d"); g.drawImage(image, 0, 0, 80, 45); return g.getImageData(0, 0, 80, 45).data; };
    const total = plan().frames, diffs = [];
    for (const f of [10, Math.floor(total * 0.5), total - 60, total - 5]) {
      v.currentTime = (f + 0.5) / 30;
      await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
      await player.seek(f);
      const a = read(v), b = read(document.getElementById("preview"));
      let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
      diffs.push(+(s / a.length).toFixed(1));
    }
    await v.play(); await new Promise((r) => setTimeout(r, 500));
    return { w: v.videoWidth, h: v.videoHeight, d: v.duration, audio: v.webkitAudioDecodedByteCount, diffs };
  });
  check("studyo: cikti suresi, boyutu, sesi", Math.abs(result.d - frames / 30) < 0.12 && result.w === 854 && result.h === 480 && result.audio > 0, `${took} sn'de ${JSON.stringify(result)}`);
  check("studyo: cikti onizlemeyle ayni", result.diffs.every((d) => d < 6), result.diffs.join());
  await page.click("#discard");

  await page.click("#rotate");
  await page.waitForFunction(() => [...window.studyo.media.values()].every((m) => m.state === "ready" && m.config.codedHeight >= 854));
  await settle(page);
  const tall = await compare(page, 45, "deniz.mp4", 45);
  check("studyo: dikeye cevirince calisiyor", same(tall), JSON.stringify(tall));
  check("studyo: bozuk dosya", await (async () => {
    await page.setInputFiles("#files", { name: "bozuk.mp4", mimeType: "video/mp4", buffer: Buffer.from("video degil") });
    page.removeAllListeners("console");
    await page.waitForFunction(() => [...window.studyo.media.values()].some((m) => m.state === "failed"));
    return page.locator("#export").isEnabled();
  })());
}

async function big() {
  const page = await open("1080p", "studio.html");
  await page.click('[data-size="1920x1080"]');
  const began = Date.now();
  await page.setInputFiles("#files", ["public/ornek/sehir.mp4"]);
  await page.waitForFunction(() => document.querySelectorAll(".clip").length === 1);
  const took = ((Date.now() - began) / 1000).toFixed(1);
  await settle(page);
  const d = await compare(page, 45, "sehir.mp4", 45);
  check("1080p: hazirlandi", same(d), `${took} sn ${JSON.stringify(d)}`);
}

async function homeAndLanguage() {
  const page = await open("ana", "");
  await page.waitForTimeout(2500);
  check("ana: Turkce", (await page.textContent("h1")).startsWith("Videonu erit"));
  await page.screenshot({ path: `${OUT}/ana-1.png` });
  await page.evaluate(() => document.querySelector(".mosaic").scrollIntoView());
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${OUT}/ana-2.png`, fullPage: true });
  check("ana: ornekler oynuyor", await page.evaluate(() => [...document.querySelectorAll(".tile")].some((v) => v.currentTime > 0.5)));
  const links = await page.$$eval("#site nav a", (a) => a.map((x) => x.href));
  check("menu: baglantilar", links.length === 5 && links[3].endsWith("/pikselik") && links[4].endsWith("/pikselik/issues"), links.join(" "));
  await page.selectOption(".languages", "en");
  check("dil: Ingilizce", (await page.textContent("h1")).startsWith("Melt your video") && (await page.getAttribute("html", "lang")) === "en" && (await page.title()).includes("melt"));
  await page.click('#site nav a[href="./live.html"]');
  await page.waitForFunction(() => window.pikselik?.engine.stats.decoded > 5);
  check("dil: sayfalar arasi kaldi", (await page.textContent('[data-effect="uzat"]')).replace(/\s+/g, " ").trim() === "Stretch S");
  await page.keyboard.down("s");
  check("dil: Ingilizce kisayol", (await page.getAttribute('[data-effect="uzat"]', "aria-pressed")) === "true");
  await page.keyboard.up("s");
  const empty = await page.$$eval("[data-i18n]", (all) => all.filter((e) => !e.textContent.trim()).length);
  check("dil: bos metin yok", empty === 0);
  await page.screenshot({ path: `${OUT}/canli-en.png` });

  const phone = await open("telefon", "", { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.waitForTimeout(1200);
  await phone.screenshot({ path: `${OUT}/telefon-ana.png` });
  await phone.tap(".menu-toggle");
  await phone.screenshot({ path: `${OUT}/telefon-menu.png` });
  await phone.tap('#site nav a[href="./studio.html"]');
  await phone.waitForSelector("#add");
  await phone.setInputFiles("#files", ["public/ornek/deniz.mp4"]);
  await phone.waitForFunction(() => document.querySelectorAll(".clip").length === 1);
  await phone.waitForTimeout(400);
  await phone.screenshot({ path: `${OUT}/telefon-studyo.png`, fullPage: true });
  check("telefon: yatay tasma yok", await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}

const results = await Promise.allSettled([studio(), homeAndLanguage().then(big)]);
results.forEach((r) => r.status === "rejected" && check("senaryo", false, r.reason.message));
await browser.close();
server.httpServer.close();
console.log(failures.length ? `\n${failures.length} sorun` : "\nHepsi gecti");
process.exit(failures.length ? 1 : 0);
