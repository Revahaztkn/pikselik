import "./live.css";
import { AudioBus } from "./audio";
import { Brush } from "./brush";
import { createDemo } from "./demo";
import { drawCover, Engine, isSupported, type Painter, stageSize } from "./engine";
import type { Effect } from "./mosher";
import { LIVE_PRESETS, type LiveFx, type PresetName } from "./presets";
import { lang, onLang, t } from "./i18n";
import { Recorder, type Recording } from "./recorder";
import { $, notify } from "./shell";

type Source = "demo" | "camera" | "video" | "screen";

const canvas = $<HTMLCanvasElement>("stage");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const engine = new Engine(canvas);
const audio = new AudioBus();
const recorder = new Recorder();
const brush = new Brush($<HTMLCanvasElement>("mask"), (mask) => (engine.mask = mask));

let source: Source = "demo";
let sourceRatio = canvas.clientWidth / canvas.clientHeight;
let releaseSource = () => {};
let opening = 0;
let facing: "user" | "environment" = "user";
let rhythm = false;
let demoPlaysAlone = true;

// ---------- Telefon düzeni ----------
/** live.css'teki telefon kuralıyla aynı olmalı. */
const phone = matchMedia("(max-width: 760px), (pointer: coarse)");
/** Telefonda kamera, kenarda boşluk kalmasın diye ekranın oranını alır. */
const screenRatio = () => canvas.clientWidth / canvas.clientHeight;
/** Telefonda altta yalnızca efektler ve kayıt durur; gerisi Araçlar'a girer. */
function arrangeControls() {
  const small = phone.matches;
  $("shutter").hidden = !small;
  if (small) {
    $("extras").append($("photo"), $("brush"), $("rhythm"));
    $("tools").append($("sources"), $("presets"));
    $("shutter").append($("record"), $("clean"));
  } else {
    showTools(false);
    $("pads").append($("clean"), $("photo"), $("brush"), $("rhythm"), $("record"));
    $("pads").after($("presets"));
    document.querySelector(".bar")!.prepend($("sources"));
  }
}
function showTools(open: boolean) {
  $("tools").hidden = !open;
  $("open-tools").setAttribute("aria-expanded", String(open));
}
phone.addEventListener("change", arrangeControls);
arrangeControls();
$("open-tools").addEventListener("click", () => showTools($("tools").hidden === true));
// Seçim yapılınca ya da görüntüye dokununca kapanır.
$("tools").addEventListener("click", (event) => {
  if ((event.target as HTMLElement).closest("button")) showTools(false);
});
canvas.addEventListener("pointerdown", () => showTools(false));

// ---------- Bildirim ----------
engine.onError = () => notify(t("err.engine"));

function explain(error: unknown, kind: "camera" | "mic" | "screen") {
  if (!window.isSecureContext) return t("err.https");
  const device = t(`dev.${kind}`);
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return t("err.denied", device);
  if (name === "NotFoundError") return t("err.missing", device);
  if (name === "NotReadableError") return t("err.busy", device);
  return t("err.open", device);
}

// ---------- Sahne ----------
/** Kayıt sürerken boyut değişirse dosya bozulur; uydurma kaydın sonuna kalır. */
let fitLater = false;
async function fitStage() {
  if (recorder.isRecording) {
    fitLater = true;
    return;
  }
  fitLater = false;
  const format = $<HTMLSelectElement>("format").value;
  const ratio = format === "auto" ? Math.min(2.2, Math.max(0.45, sourceRatio)) : Number(format);
  const longSide = Number($<HTMLSelectElement>("blocks").value);
  const { width, height } = stageSize(ratio, longSide);
  brush.fit(width, height);
  try {
    // Veri cihazdan çıkmadığı için bol tutulur; dar bütçede sahne değişimi geç toparlanıyor.
    await engine.resize(width, height, Math.max(2_500_000, Math.round(width * height * 30 * 0.2)));
  } catch {
    notify(t("err.codec"));
  }
}

// ---------- Kaynaklar ----------
function videoElement() {
  const video = document.createElement("video");
  video.playsInline = true;
  // Safari, sayfada olmayan videonun karelerini durdurabiliyor.
  video.style.cssText = "position:fixed;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.append(video);
  return video;
}

const videoPainter = (video: HTMLVideoElement, mirrored: () => boolean): Painter => (ctx, w, h) => {
  if (video.readyState < 2 || !video.videoWidth) return false;
  drawCover(ctx, video, video.videoWidth, video.videoHeight, w, h, mirrored());
  return true;
};

async function activate(next: Source, video: HTMLVideoElement, mirrored: () => boolean, release: () => void) {
  const previousRelease = releaseSource;
  const fromDemo = source === "demo";
  releaseSource = release;
  source = next;
  demoPlaysAlone = false;
  $("start").hidden = true;
  $("app").classList.add("live");
  $("flip").hidden = true;
  document.querySelectorAll<HTMLElement>("[data-source]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.source === next)));

  showTools(false);
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = "#0b0638";

  const ratio = video.videoWidth / video.videoHeight;
  if (fromDemo) sourceRatio = next === "camera" && phone.matches ? screenRatio() : ratio;
  engine.setPainter(videoPainter(video, mirrored), !fromDemo && $<HTMLInputElement>("melt").checked);
  previousRelease();
  if (fromDemo) await fitStage();
  // Telefon yan çevrilince kamera karesi de döner.
  video.addEventListener("resize", async () => {
    const turned = video.videoWidth / video.videoHeight;
    if (source !== next || !turned || turned > 1 === sourceRatio > 1) return;
    sourceRatio = turned;
    if (next === "camera" && phone.matches) {
      // Ekranın dönmesi kameradan sonra bitebilir.
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (source !== next) return;
      sourceRatio = screenRatio();
    }
    if ($<HTMLSelectElement>("format").value === "auto") void fitStage();
  });
}

async function playStream(stream: MediaStream) {
  const video = videoElement();
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  return video;
}

const stopStream = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

async function openCamera() {
  const ticket = ++opening;
  let stream: MediaStream | null = null;
  try {
    if (!navigator.mediaDevices) throw new Error("no media devices");
    // Bazı telefonlar iki kamerayı aynı anda açamaz.
    if (source === "camera") releaseSource();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    if (ticket !== opening) return stopStream(stream);
    const live = stream;
    const video = await playStream(live);
    const back = live.getVideoTracks()[0].getSettings().facingMode === "environment";
    audio.dropSource();
    await activate("camera", video, () => !back && $<HTMLInputElement>("mirror").checked, () => {
      stopStream(live);
      video.remove();
    });
    const devices = await navigator.mediaDevices.enumerateDevices();
    $("flip").hidden = devices.filter((d) => d.kind === "videoinput").length < 2 || !matchMedia("(pointer: coarse)").matches;
  } catch (error) {
    if (stream) stopStream(stream);
    notify(explain(error, "camera"));
  }
}

async function openScreen() {
  const ticket = ++opening;
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    if (ticket !== opening) return stopStream(stream);
    const video = await playStream(stream);
    audio.useStream(stream);
    await activate("screen", video, () => false, () => {
      stopStream(stream);
      video.remove();
    });
    stream.getVideoTracks()[0].addEventListener("ended", () => source === "screen" && notify(t("msg.screenEnded")));
  } catch (error) {
    // Pencere seçmekten vazgeçmek hata değildir.
    if (!(error instanceof DOMException && error.name === "NotAllowedError")) notify(explain(error, "screen"));
  }
}

async function openVideo(file: File) {
  const ticket = ++opening;
  const url = URL.createObjectURL(file);
  const video = videoElement();
  const release = () => {
    video.pause();
    video.remove();
    URL.revokeObjectURL(url);
  };
  let heard = false;
  try {
    video.loop = true;
    // Önce dosyanın açıldığından emin ol; bozuksa oynayan kaynağın sesi kesilmesin.
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = reject;
      video.src = url;
    });
    if (!video.videoWidth) throw new Error("no picture");
    if (ticket !== opening) return release();
    audio.useElement(video);
    heard = true;
    await video.play();
    if (ticket !== opening) return release();
    if (!rhythm && !recorder.isRecording) audio.stopMic();
    await activate("video", video, () => false, release);
  } catch {
    release();
    if (heard) audio.dropSource();
    notify(t("err.video"));
  }
}

async function imprintPhoto(file: File) {
  try {
    engine.imprint(await createImageBitmap(file));
    demoPlaysAlone = false;
    notify(t("msg.photo"));
  } catch {
    notify(t("err.photo"));
  }
}

function pick(id: "video-file" | "photo-file") {
  $<HTMLInputElement>(id).click();
}
function onPicked(id: "video-file" | "photo-file", use: (file: File) => void) {
  const input = $<HTMLInputElement>(id);
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) use(file);
    input.value = "";
  });
}
onPicked("video-file", openVideo);
onPicked("photo-file", imprintPhoto);
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event) => {
  event.preventDefault();
  const file = event.dataTransfer?.files[0];
  if (file?.type.startsWith("video/")) void openVideo(file);
  else if (file?.type.startsWith("image/")) void imprintPhoto(file);
  else if (file) notify(t("err.drop"));
});

// ---------- Efektler ----------
const held = new Set<LiveFx>();
const presses = new Map<LiveFx, { at: number; wasOn: boolean }>();
let pulse: LiveFx | null = null;
let pulseEnds = 0;
let preset: PresetName | null = null;
let presetStep = 0;
let presetEnds = 0;

const isMosh = (fx: LiveFx): fx is Effect => fx !== "geri" && fx !== "renk" && fx !== "negatif";

function syncEffects() {
  const on = new Set<LiveFx>(held);
  if (pulse) on.add(pulse);
  if (preset) LIVE_PRESETS[preset].steps[presetStep].fx.forEach((fx) => on.add(fx));
  engine.active.clear();
  for (const fx of on) if (isMosh(fx)) engine.active.add(fx);
  engine.rewind = on.has("geri");
  engine.look = { shift: on.has("renk") ? engine.strength * 0.75 : 0, negative: on.has("negatif") };
  document.querySelectorAll<HTMLElement>("[data-effect]").forEach((pad) => {
    const effect = pad.dataset.effect as LiveFx;
    pad.classList.toggle("on", on.has(effect));
    pad.setAttribute("aria-pressed", String(held.has(effect)));
  });
  // Telefonda Şiddet yalnızca işe yararken görünür; kısa basışta yanıp sönmesin.
  if (!presses.size) $("app").classList.toggle("fx-on", held.size > 0 || preset !== null || rhythm);
}

function setStrength(value: number) {
  engine.strength = value;
  $<HTMLInputElement>("strength").value = String(value);
  syncEffects();
}

function choosePreset(name: PresetName | null) {
  preset = name;
  presetStep = 0;
  document.querySelectorAll<HTMLElement>("[data-preset]").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.preset === name)));
  if (!name) return syncEffects();
  demoPlaysAlone = false;
  presetEnds = performance.now() + LIVE_PRESETS[name].steps[0].ms;
  setStrength(LIVE_PRESETS[name].strength);
}
function nextPresetStep(now: number) {
  const { steps } = LIVE_PRESETS[preset!];
  presetStep = (presetStep + 1) % steps.length;
  presetEnds = now + steps[presetStep].ms;
  syncEffects();
}
document.querySelectorAll<HTMLElement>("[data-preset]").forEach((button) => button.addEventListener("click", () => {
  const name = button.dataset.preset as PresetName;
  choosePreset(preset === name ? null : name);
}));

const TAP_MS = 250;
function press(effect: LiveFx) {
  if (presses.has(effect)) return;
  presses.set(effect, { at: performance.now(), wasOn: held.has(effect) });
  demoPlaysAlone = false;
  held.add(effect);
  syncEffects();
}
/** Kısa dokunuş açık bırakır ya da kapatır; basılı tutmak bırakınca biter. */
function release(effect: LiveFx) {
  const start = presses.get(effect);
  if (!start) return;
  presses.delete(effect);
  if (start.wasOn || performance.now() - start.at > TAP_MS) held.delete(effect);
  syncEffects();
}
/** Parmak efekt sırasını kaydırmaya başladıysa dokunuş sayılmaz. */
function cancel(effect: LiveFx) {
  const start = presses.get(effect);
  if (!start) return;
  presses.delete(effect);
  if (!start.wasOn) held.delete(effect);
  syncEffects();
}
function clean() {
  presses.clear();
  held.clear();
  choosePreset(null);
  engine.clean();
}

document.querySelectorAll<HTMLElement>("[data-effect]").forEach((pad) => {
  const effect = pad.dataset.effect as LiveFx;
  pad.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pad.setPointerCapture(event.pointerId);
    press(effect);
  });
  pad.addEventListener("pointerup", () => release(effect));
  pad.addEventListener("pointercancel", () => cancel(effect));
  pad.addEventListener("contextmenu", (event) => event.preventDefault());
  // Ekran okuyucu ve Enter/boşluk ile kullanım.
  pad.addEventListener("click", (event) => {
    if (event.detail !== 0) return;
    demoPlaysAlone = false;
    if (!held.delete(effect)) held.add(effect);
    syncEffects();
  });
});
$("clean").addEventListener("click", clean);
$<HTMLInputElement>("strength").addEventListener("input", (event) => {
  setStrength(Number((event.target as HTMLInputElement).value));
});

// ---------- Fırça ----------
let brushOn = false;
function toggleBrush() {
  brushOn = !brushOn;
  brush.canvas.classList.toggle("on", brushOn);
  $("brush").classList.toggle("on", brushOn);
  $("brush").setAttribute("aria-pressed", String(brushOn));
  $("brush-tools").hidden = !brushOn;
  if (brushOn && !engine.mask) notify(t("msg.brush"));
}
function setErasing(on: boolean) {
  brush.erasing = on;
  $("brush-paint").setAttribute("aria-pressed", String(!on));
  $("brush-erase").setAttribute("aria-pressed", String(on));
}
$("brush").addEventListener("click", toggleBrush);
$("brush-paint").addEventListener("click", () => setErasing(false));
$("brush-erase").addEventListener("click", () => setErasing(true));
$("brush-clear").addEventListener("click", () => {
  brush.clear();
  setErasing(false);
});
$<HTMLInputElement>("brush-size").addEventListener("input", (event) => {
  brush.size = Number((event.target as HTMLInputElement).value);
});

// ---------- Ritim ----------
async function toggleRhythm() {
  if (rhythm) {
    rhythm = false;
    if (!recorder.isRecording) audio.stopMic();
  } else {
    try {
      if (source !== "video") await audio.startMic();
      rhythm = true;
      demoPlaysAlone = false;
      notify(t(source === "video" ? "msg.rhythmVideo" : "msg.rhythmMic"));
    } catch (error) {
      notify(explain(error, "mic"));
    }
  }
  $("rhythm").classList.toggle("on", rhythm);
  $("rhythm").setAttribute("aria-pressed", String(rhythm));
  syncEffects();
}
$("rhythm").addEventListener("click", toggleRhythm);

const BEAT_EFFECTS: [Effect, number][] = [["uzat", 170], ["akit", 260], ["uzat", 170], ["kopar", 220]];
let beatIndex = 0;
setInterval(() => {
  const now = performance.now();
  if (pulse && now > pulseEnds) {
    pulse = null;
    syncEffects();
  }
  const beat = rhythm && audio.isBeat(now);
  // Hazır efekt açıkken Ritim, adımları süre yerine vuruşla ilerletir.
  if (preset) {
    if (rhythm ? beat : now > presetEnds) nextPresetStep(now);
  } else if (beat) {
    const [effect, duration] = BEAT_EFFECTS[beatIndex++ % BEAT_EFFECTS.length];
    pulse = effect;
    pulseEnds = now + duration;
    syncEffects();
  }
}, 33);

// ---------- Kayıt ----------
let recording: Recording | null = null;
let recordStarting = false;
async function toggleRecord() {
  if (recorder.isRecording) return recorder.stop();
  if (recordStarting) return;
  recordStarting = true;
  try {
    if (source !== "video" && $<HTMLInputElement>("mic").checked && !audio.hasMic) {
      await audio.startMic().catch(() => notify(t("msg.noMic")));
    }
    recorder.start(canvas, audio.recordTrack(), (result) => {
      if (!rhythm) audio.stopMic();
      paintRecord();
      if (fitLater) void fitStage();
      if (result) showResult(result);
      else notify(t("err.emptyRec"));
    });
  } catch {
    if (!rhythm) audio.stopMic();
    notify(t("err.recorder"));
  } finally {
    recordStarting = false;
    paintRecord();
  }
}
function paintRecord() {
  const on = recorder.isRecording;
  const time = `${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, "0")}`;
  $("record").querySelector("span")!.textContent = on ? t("fx.stop", time) : t("fx.record");
  $("record").classList.toggle("on", on);
  $("record").setAttribute("aria-pressed", String(on));
  // Boyut değişirse kayıt bozulur.
  $<HTMLSelectElement>("format").disabled = $<HTMLSelectElement>("blocks").disabled = on;
}
setInterval(() => recorder.isRecording && paintRecord(), 500);
$("record").addEventListener("click", toggleRecord);

function showResult(result: Recording) {
  if (recording) URL.revokeObjectURL(recording.url);
  recording = result;
  $("result-note").textContent = "";
  const link = $<HTMLAnchorElement>("download");
  link.href = result.url;
  link.download = result.file.name;
  $<HTMLVideoElement>("result-video").src = result.url;
  $("share").hidden = !navigator.canShare?.({ files: [result.file] });
  paintGif("result.gif");
  $<HTMLDialogElement>("result").showModal();
}

// ---------- GIF ----------
let gifUrl = "";
function paintGif(key: "result.gif" | "result.gifBusy", percent = 0) {
  const button = $<HTMLButtonElement>("gif");
  button.disabled = key === "result.gifBusy";
  button.textContent = t(key, percent);
}
$("gif").addEventListener("click", async () => {
  if (!recording) return;
  const source = recording;
  paintGif("result.gifBusy");
  try {
    const { gifFromVideo } = await import("./gif");
    const { file, cut } = await gifFromVideo(source.file, (percent) => paintGif("result.gifBusy", percent));
    // Beklerken yeni kayıt yapıldıysa eskisinin GIF'i inmesin.
    if (recording !== source) return;
    if (gifUrl) URL.revokeObjectURL(gifUrl);
    gifUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = gifUrl;
    link.download = file.name;
    link.click();
    if (cut) $("result-note").textContent = t("msg.gifCut");
  } catch (error) {
    console.warn(error);
    $("result-note").textContent = t("err.gif");
  } finally {
    paintGif("result.gif");
  }
});
$("share").addEventListener("click", () => {
  if (recording) navigator.share({ files: [recording.file] }).catch(() => {});
});
$("discard").addEventListener("click", () => $<HTMLDialogElement>("result").close());
$("result").addEventListener("close", () => $<HTMLVideoElement>("result-video").pause());

// ---------- Düğmeler ve kısayollar ----------
$("start-camera").addEventListener("click", openCamera);
$("start-video").addEventListener("click", () => pick("video-file"));
$("photo").addEventListener("click", () => pick("photo-file"));
$("flip").addEventListener("click", () => {
  facing = facing === "user" ? "environment" : "user";
  void openCamera();
});
document.querySelectorAll<HTMLElement>("[data-source]").forEach((button) =>
  button.addEventListener("click", () => {
    if (button.dataset.source === "camera") void openCamera();
    else if (button.dataset.source === "screen") void openScreen();
    else pick("video-file");
  }));
if (!navigator.mediaDevices?.getDisplayMedia) document.querySelector<HTMLElement>('[data-source="screen"]')!.hidden = true;
if (!document.fullscreenEnabled) $("full").hidden = true;
$("full").addEventListener("click", () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void $("app").requestFullscreen();
});
$("open-settings").addEventListener("click", () => $<HTMLDialogElement>("settings").showModal());
$("format").addEventListener("change", fitStage);
$("blocks").addEventListener("change", fitStage);

/** Harfler tuş adlarından gelir, bu yüzden dile göre değişir. */
const LETTERS = {
  tr: {
    uzat: "u", akit: "a", kopar: "k", parazit: "p", geri: "g", renk: "e", negatif: "s",
    clean: "t", photo: "f", brush: "ç", rhythm: "m", record: "r",
  },
  en: {
    uzat: "s", akit: "f", kopar: "b", parazit: "n", geri: "w", renk: "o", negatif: "i",
    clean: "c", photo: "p", brush: "u", rhythm: "m", record: "r",
  },
};
/** Rusça, Arapça ve Japonca klavyede tuşların üstünde Latin harfi de yazar; İngilizce harfler kullanılır. */
const letters = () => (lang === "tr" ? LETTERS.tr : LETTERS.en);
type Action = keyof (typeof LETTERS)["tr"];
const actionFor = ({ key, code }: KeyboardEvent) => {
  // Latin dışı düzende key "ы" ya da "Process" gelir; o zaman tuşun yerine bakılır.
  const latin = key.length === 1 && /\p{Script=Latin}/u.test(key);
  const letter = latin ? key.toLowerCase() : (/^Key([A-Z])$/.exec(code)?.[1].toLowerCase() ?? "");
  return (Object.entries(letters()) as [Action, string][]).find(([, value]) => value === letter)?.[0];
};
const isEffect = (action: Action): action is LiveFx => !(action in RUN);
const RUN: Record<Exclude<Action, LiveFx>, () => void> = {
  clean, brush: toggleBrush, photo: () => pick("photo-file"), rhythm: toggleRhythm, record: toggleRecord,
};
function paintLanguage() {
  document.querySelectorAll<HTMLElement>("[data-key]").forEach((key) =>
    (key.textContent = letters()[key.dataset.key as Action].toLocaleUpperCase(lang)));
  paintRecord();
  paintGif("result.gif");
}
onLang(paintLanguage);
paintLanguage();

addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) return;
  const action = actionFor(event);
  if (!action) return;
  if (isEffect(action)) press(action);
  else RUN[action]();
});
addEventListener("keyup", (event) => {
  const action = actionFor(event);
  if (action && isEffect(action)) release(action);
});
// Pencereden çıkılırsa keyup gelmez; basılı tuş takılı kalmasın.
addEventListener("blur", () => [...presses.keys()].forEach((effect) => {
  presses.delete(effect);
  held.delete(effect);
  syncEffects();
}));

// ---------- Başlangıç ----------
async function start() {
  if (!isSupported()) {
    notify(t(window.isSecureContext ? "err.codec" : "err.secure"));
    return;
  }
  await document.fonts.load('40px "Climate Crisis"', "PİKSELİK").catch(() => {});
  const demo: Painter = createDemo(reducedMotion, (index) => {
    if (source !== "demo") return;
    // Kendi başına oynarken arada bir temizlenir, yoksa her şey çamura döner.
    engine.setPainter(demo, !demoPlaysAlone || index % 3 !== 0);
  });
  engine.setPainter(demo, false);
  if (source === "demo") await fitStage();
}
void start();

declare global {
  interface Window { pikselik: { engine: Engine } }
}
window.pikselik = { engine };
