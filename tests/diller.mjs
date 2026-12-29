// Beş dilde bütün sayfalar: taşan yazı, yön, kısayollar. Ekran görüntüleri tests/cikti/dil-*.png
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const OUT = "tests/cikti";
mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 5187, strictPort: true } });
const browser = await chromium.launch({ channel: "chrome" });
const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok || detail) console.log(`${ok ? "GECTI" : "KALDI"}  ${name}  ${detail}`);
  if (!ok) failures.push(name);
};
const LOCALES = { tr: "tr-TR", en: "en-GB", ru: "ru-RU", ar: "ar-EG", ja: "ja-JP" };
const SIZES = { genis: { width: 1360, height: 860 }, dar: { width: 820, height: 1100 }, telefon: { width: 360, height: 740 } };
const overflow = () => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push("sayfa");
  for (const e of document.querySelectorAll("button, select, a, h1, h2, label, .tray span")) {
    if (!e.offsetWidth || e.closest("#strip") || (innerWidth < 761 && e.closest("#pads"))) continue;
    const r = e.getBoundingClientRect();
    if (r.left < -1 || r.right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 || (e.tagName === "BUTTON" && e.scrollHeight > e.clientHeight + 2)) && getComputedStyle(e).display !== "inline") out.push(e.textContent.trim().slice(0, 24) || e.id);
  }
  const notice = document.getElementById("notice"), deck = document.querySelector(".deck");
  if (innerWidth < 761 && deck && notice?.offsetWidth && notice.getBoundingClientRect().bottom > deck.getBoundingClientRect().top) out.push("bildirim tuslari ortuyor");
  const start = document.getElementById("start");
  if (innerWidth < 761 && deck && start?.offsetWidth && start.getBoundingClientRect().bottom > deck.getBoundingClientRect().top) out.push("acilis tuslari ortuyor");
  return out;
};
async function language(lang) {
  for (const [size, viewport] of Object.entries(SIZES)) {
    const phone = size === "telefon";
    const context = await browser.newContext({ locale: LOCALES[lang], viewport, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => check(`${lang} ${size}: sayfa hatasi`, false, e.message));
    for (const path of ["", "live.html", "studio.html"]) {
      const name = `${lang}-${size}-${path.replace(".html", "") || "ana"}`;
      await page.goto(`http://localhost:5187/${path}`);
      const html = await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir, document.querySelector(".languages").value]);
      check(`${name}: dil ve yon`, html.join() === [lang, lang === "ar" ? "rtl" : "ltr", lang].join(), html.join());
      if (path === "studio.html") {
        await page.setInputFiles("#files", ["public/ornek/deniz.mp4", "public/ornek/yuz.mp4"]);
        await page.waitForFunction(() => window.studyo.clips().length === 2 && document.querySelector("#export:enabled"));
      }
      if (path === "live.html") {
        await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 3);
        if (phone) {
          await page.setInputFiles("#video-file", ["public/ornek/yuz.mp4"]);
          await page.waitForSelector(".live");
          await page.tap("#open-tools");
          const wide = await page.evaluate(overflow);
          check(`${name}: araclar`, wide.length === 0, wide.join(" | "));
          await page.screenshot({ path: `${OUT}/dil-${name}-araclar.png` });
          await page.tap("#brush");
        }
        if (size === "genis") {
          // Kiril/Arap/kana düzeninde de aynı tuş çalışmalı.
          const [key, code, effect] = { tr: ["u", "KeyU", "uzat"], en: ["s", "KeyS", "uzat"], ru: ["ы", "KeyS", "uzat"], ar: ["س", "KeyS", "uzat"], ja: ["Process", "KeyS", "uzat"] }[lang];
          const on = await page.evaluate(([key, code, effect]) => {
            dispatchEvent(new KeyboardEvent("keydown", { key, code }));
            const was = window.pikselik.engine.active.has(effect);
            dispatchEvent(new KeyboardEvent("keyup", { key, code }));
            return was;
          }, [key, code, effect]);
          check(`${name}: kisayol`, on);
        }
      }
      await page.waitForTimeout(250);
      const bad = await page.evaluate(overflow);
      check(`${name}: tasma`, bad.length === 0, bad.join(" | "));
      await page.screenshot({ path: `${OUT}/dil-${name}.png`, fullPage: path === "studio.html" });
    }
    await context.close();
  }
}
const langs = Object.keys(LOCALES);
// İkişer ikişer: hepsi birden bilgisayarı yorup sonucu bozuyor.
const run = async () => { while (langs.length) { const l = langs.shift(); await language(l).catch((e) => check(`${l}: senaryo`, false, e.message.slice(0, 200))); } };
await Promise.all([run(), run()]);
await browser.close();
server.httpServer.close();
console.log(failures.length ? `\n${failures.length} sorun` : "\nHepsi gecti");
process.exit(failures.length ? 1 : 0);
