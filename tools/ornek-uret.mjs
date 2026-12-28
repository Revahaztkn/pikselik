// Ana sayfadaki örnek videoları Pikselik'in kendi motoruyla üretir.
// Kullanım: npm run build && node tools/ornek-uret.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 5196, strictPort: true } });
const browser = await chromium.launch({ channel: "chrome" });

const make = async (name, first, second) => {
  const page = await browser.newPage();
  await page.goto("http://localhost:5196/live.html");
  await page.waitForFunction(() => window.pikselik.engine.stats.decoded > 5);
  const bytes = await page.evaluate(async ([first, second]) => {
    const engine = window.pikselik.engine;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const rand = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
    const grain = (g, w, h, t, a) => { for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${a * rand(i + t)})`; g.fillRect(rand(i * 3) * w, rand(i * 7) * h, 2, 2); } };
    const scenes = {
      deniz(g, w, h, t) {
        const sky = g.createLinearGradient(0, 0, 0, h * 0.55);
        sky.addColorStop(0, "#3a1a78"); sky.addColorStop(0.5, "#e0487a"); sky.addColorStop(1, "#ffb14a");
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const sx = w * (0.3 + t * 0.07);
        g.fillStyle = "#fff0b8"; g.beginPath(); g.arc(sx, h * 0.45, h * 0.13, 0, 7); g.fill();
        for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(255,214,190,.5)`; g.beginPath(); g.ellipse(((rand(i) * w * 1.4 + t * 60) % (w * 1.4)) - w * 0.2, h * (0.1 + rand(i + 9) * 0.25), w * 0.14, h * 0.025, 0, 0, 7); g.fill(); }
        for (let r = 0; r < 26; r++) {
          const y = h * (0.55 + (r / 26) ** 1.5 * 0.45);
          g.fillStyle = `hsl(${235 - r * 1.6} 62% ${20 + r * 0.9}%)`; g.fillRect(0, y, w, h);
          for (let k = 0; k < 26; k++) {
            const x = ((rand(r * 31 + k) * w + Math.sin(t * 1.6 + r) * 26 + t * r * 5) % w);
            const near = Math.max(0, 1 - Math.abs(x - sx) / (w * 0.16));
            g.fillStyle = near > 0.2 ? `rgba(255,190,110,${near})` : "rgba(150,170,255,.35)";
            g.fillRect(x, y + 2, 14 + r * 2.4, 1.5 + r * 0.2);
          }
        }
      },
      sehir(g, w, h, t) {
        g.fillStyle = "#0c0a26"; g.fillRect(0, 0, w, h);
        for (let layer = 0; layer < 3; layer++) for (let i = -1; i < 14; i++) {
          const bw = w * (0.07 + layer * 0.025), x = i * bw * 1.12 - ((t * (18 + layer * 45)) % (bw * 1.12));
          const id = i + Math.floor((t * (18 + layer * 45)) / (bw * 1.12)) + layer * 100;
          const bh = h * (0.3 + rand(id) * 0.42 - layer * 0.08);
          g.fillStyle = ["#1d1a4d", "#2b1f5e", "#140f33"][layer]; g.fillRect(x, h * 0.86 - bh, bw, bh);
          for (let a = 0; a < 4; a++) for (let b = 0; b < 14; b++) if (rand(id * 17 + a * 5 + b) > 0.45) {
            const wy = h * 0.86 - bh + 8 + b * 15; if (wy > h * 0.84) continue;
            g.fillStyle = rand(id + a + b * 3) > 0.3 ? "#ffc65c" : "#6fd3ff"; g.fillRect(x + 6 + (a * bw) / 4.6, wy, bw / 8, 7);
          }
        }
        g.fillStyle = "#1a1530"; g.fillRect(0, h * 0.86, w, h);
        for (let i = 0; i < 16; i++) { const d = i % 2; const x = (rand(i) * w + t * (d ? 330 : -260) + w * 20) % w; g.fillStyle = d ? "#ff4b3a" : "#fff2c4"; g.fillRect(x, h * (d ? 0.9 : 0.955), 46, 6); }
      },
      yuz(g, w, h, t) {
        g.fillStyle = "#1f8a86"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#29a59a" : "#187570"; g.fillRect(i * w / 9 + Math.sin(t + i) * 14, 0, w / 9, h); }
        const turn = Math.sin(t * 1.5), cx = w * (0.5 + turn * 0.09), cy = h * 0.52, r = h * 0.34;
        g.fillStyle = "#3b1530"; g.beginPath(); g.ellipse(cx - turn * 14, cy - r * 0.2, r * 1.12, r * 1.22, 0, 0, 7); g.fill();
        g.fillStyle = "#b5593c"; g.fillRect(cx - r * 0.3, cy + r * 0.7, r * 0.6, h);
        g.fillStyle = "#e0405e"; g.beginPath(); g.ellipse(cx, h * 1.06, r * 1.5, r * 0.55, 0, 0, 7); g.fill();
        const skin = g.createLinearGradient(cx - r, 0, cx + r, 0); skin.addColorStop(0, "#f2a878"); skin.addColorStop(1, "#c4623f");
        g.fillStyle = skin; g.beginPath(); g.ellipse(cx, cy, r * 0.82, r * 1.04, 0, 0, 7); g.fill();
        g.fillStyle = "#3b1530"; g.beginPath(); g.ellipse(cx, cy - r * 0.86, r * 0.86, r * 0.36, turn * 0.1, 0, 7); g.fill();
        for (const s of [-1, 1]) {
          const ex = cx + s * r * 0.33 + turn * r * 0.2, ey = cy - r * 0.1, blink = Math.abs(Math.sin(t * 1.9)) < 0.1 ? 0.1 : 1;
          g.fillStyle = "#fff"; g.beginPath(); g.ellipse(ex, ey, r * 0.18, r * 0.11 * blink, 0, 0, 7); g.fill();
          g.fillStyle = "#14304a"; g.beginPath(); g.arc(ex + turn * r * 0.07, ey, r * 0.09 * blink, 0, 7); g.fill();
          g.fillStyle = "#3b1530"; g.fillRect(ex - r * 0.2, ey - r * 0.27 - Math.sin(t * 2) * 5, r * 0.4, r * 0.06);
        }
        g.strokeStyle = "#8c3a2c"; g.lineWidth = 5; g.beginPath(); g.moveTo(cx + turn * r * 0.25, cy - r * 0.05); g.lineTo(cx + turn * r * 0.38 + 8, cy + r * 0.24); g.lineTo(cx + turn * r * 0.25, cy + r * 0.27); g.stroke();
        g.fillStyle = "#8f1230"; g.beginPath(); g.ellipse(cx + turn * r * 0.2, cy + r * 0.56, r * 0.27, r * (0.09 + 0.14 * Math.abs(Math.sin(t * 2.6))), 0, 0, 7); g.fill();
        g.fillStyle = "#fff"; g.fillRect(cx + turn * r * 0.2 - r * 0.16, cy + r * 0.47, r * 0.32, r * 0.06);
      },
      cicek(g, w, h, t) {
        g.fillStyle = "#14532f"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) { g.strokeStyle = `hsl(${105 + rand(i) * 45} 55% ${18 + rand(i + 5) * 26}%)`; g.lineWidth = 7; const x = rand(i * 3) * w; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x, h * 0.6, x + Math.sin(t * 1.4 + i) * 46, h * rand(i * 11) * 0.8); g.stroke(); }
        for (let i = 0; i < 9; i++) {
          const x = w * (0.08 + rand(i * 5) * 0.86) + Math.sin(t * 1.4 + i) * 34, y = h * (0.16 + rand(i * 9 + 2) * 0.68), r = h * (0.1 + rand(i) * 0.1);
          for (let p = 0; p < 8; p++) { g.save(); g.translate(x, y); g.rotate(p * Math.PI / 4 + t * 0.6 * (i % 2 ? 1 : -1)); g.fillStyle = ["#ff5f8f", "#ffd23f", "#f4f0ff", "#ff7a2e"][i % 4]; g.globalAlpha = p % 2 ? 1 : 0.86; g.beginPath(); g.ellipse(r * 0.66, 0, r * 0.55, r * 0.27, 0, 0, 7); g.fill(); g.restore(); }
          g.fillStyle = "#6b2a12"; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill();
        }
      },
    };
    const painter = (name) => { let t = 0; return (g, w, h) => { t += 1 / 30; g.save(); scenes[name](g, w, h, t); grain(g, w, h, t, 0.25); g.restore(); return true; }; };
    document.getElementById("start").remove();
    engine.setPainter(painter(first), false);
    await engine.resize(640, 368, 1_600_000);
    await wait(500);
    const recorder = new MediaRecorder(engine.canvas.captureStream(30), { mimeType: "video/mp4;codecs=avc1.42E01F", videoBitsPerSecond: 1_100_000 });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.start();
    await wait(500);
    engine.strength = 3;
    engine.active.add("uzat"); await wait(700); engine.active.clear();
    await wait(300);
    engine.setPainter(painter(second), true);
    await wait(1700);
    engine.active.add("akit"); await wait(500); engine.active.clear();
    await wait(1000);
    engine.setPainter(painter(first), true);
    await wait(1100);
    await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
  }, [first, second]);
  writeFileSync(`public/ornek/${name}.mp4`, Buffer.from(bytes));
  await page.screenshot({ path: `tests/cikti/ornek-${name}.png` });
  console.log(name, Math.round(bytes.length / 1024), "KB");
  await page.close();
};
// İkişer ikişer: aynı anda dört kodlayıcı kare hızını düşürüyor.
await Promise.all([make("deniz", "deniz", "cicek"), make("sehir", "sehir", "deniz")]);
await Promise.all([make("yuz", "yuz", "sehir"), make("cicek", "cicek", "yuz")]);
await browser.close();
server.httpServer.close();
process.exit(0);
