import "./studio.css";
import { isRtl, type Key, onLang, t } from "../i18n";
import { isSupported } from "../engine";
import { $, notify } from "../shell";
import { GIF_SECONDS } from "../gif";
import { arrange, type Source } from "./arrange";
import { cutsFrom, findBeats } from "./beats";
import { Cancelled, exportGif, exportVideo } from "./export";
import { History, type Snapshot } from "./history";
import { createMedia, FPS, type Media, prepare, UnsupportedSize } from "./media";
import { renderMix } from "./mix";
import { buildPlan, type Clip, type ClipEffect, clipLength, EMPTY_PLAN, type Plan } from "./plan";
import { Player } from "./player";
import { prepareReverse } from "./reverse";
import { claimProject, loadProject, saveProject } from "./store";

let width = 1280;
let height = 720;
let clips: Clip[] = [];
let selected = 0;
let nextClip = 1;
let plan: Plan = EMPTY_PLAN;
let sound: { file: File; buffer: AudioBuffer } | null = null;
let soundVolume = 100;
let exporting: AbortController | null = null;
const media = new Map<number, Media>();
/** Silinen dosyalar; geri al onları buradan getirir. */
const removed = new Map<number, Media>();
const history = new History();
const player = new Player($<HTMLCanvasElement>("preview"));

const seconds = (frames: number) => (frames / FPS).toFixed(1);
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};
const action = (key: Key, run: () => void, disabled = false) => {
  const button = element("button", "key", t(key));
  button.type = "button";
  button.disabled = disabled;
  button.addEventListener("click", run);
  return button;
};

// ---------- Proje ----------
/** Yalnızca hazır medyası olan klipler oynatılır. */
const playable = () => clips.filter((clip) => {
  const item = media.get(clip.mediaId);
  return item?.state === "ready" && (clip.effect !== "ters" || item.reversed);
});

let rebuildTimer = 0;
function rebuild(goTo?: number) {
  clearTimeout(rebuildTimer);
  plan = buildPlan(playable(), media);
  renderStrip();
  renderTransport();
  // Kaydırıcı sürüklenirken her ara değeri çözmeye çalışma.
  rebuildTimer = window.setTimeout(() => {
    if (goTo !== undefined) player.frame = goTo;
    player.load(plan, media);
  }, 60);
  scheduleSave();
}

// ---------- Kaydetme ve geri alma ----------
let saveTimer = 0;
let restoring = true;
let saveState: "saved" | "saving" | "failed" = "saved";
let saving: Promise<void> = Promise.resolve();
/** Her değişiklikte artar; eski bir kayıt bitince yeni değişiklik "kaydedildi" görünmesin. */
let changes = 0;
let saveWarned = false;
/** Proje başka sekmede açıksa bu sekme kaydetmez, yoksa ikisi birbirinin dosyasını siler. */
let mayStore = false;
const snapshot = (): Snapshot => ({ clips, media: [...media.keys()] });

function scheduleSave() {
  if (restoring) return;
  changes++;
  if (mayStore) saveState = "saving";
  paintHistory();
  clearTimeout(saveTimer);
  // Kaydırıcıyı sürüklemek tek bir geri alma adımı olsun.
  saveTimer = window.setTimeout(save, 400);
}
function save() {
  clearTimeout(saveTimer);
  history.commit(snapshot());
  paintHistory();
  if (!mayStore) return;
  const change = changes;
  // Kayıtlar sırayla yazılır; sonraki, öncekinin dosya listesine güvenir.
  saving = saving.then(async () => {
    try {
      const files = new Map([...media].map(([id, item]) => [id, item.file]));
      await saveProject({ width, height, clips, media: [...files.keys()], sound: sound !== null, soundVolume }, files, sound?.file ?? null);
      saveWarned = false;
      if (change === changes) saveState = "saved";
    } catch (error) {
      console.warn(error);
      if (!saveWarned) notify(t("st.saveFailed"));
      saveWarned = true;
      saveState = "failed";
    }
    paintHistory();
  });
}
function paintHistory() {
  $<HTMLButtonElement>("undo").disabled = !history.canUndo && !history.differs(snapshot());
  $<HTMLButtonElement>("redo").disabled = !history.canRedo;
  $<HTMLButtonElement>("new").disabled = media.size === 0 && !sound;
  $("saved").textContent = media.size === 0 ? "" : t(saveState === "failed" ? "st.unsaved" : `st.${saveState}`);
}
function travel(direction: "undo" | "redo") {
  // Bekleyen değişiklik önce adım olarak yazılsın.
  history.commit(snapshot());
  const step = history[direction]();
  if (!step) return;
  for (const id of step.now.media) {
    const item = removed.get(id);
    if (!item) continue;
    removed.delete(id);
    media.set(id, item);
    if (item.state !== "ready" || item.size !== `${width}x${height}`) enqueue(item);
  }
  // Yinelenen bir silme dosyayı da yeniden siler.
  if (direction === "redo") for (const id of step.before.media) if (!step.now.media.includes(id)) discard(id);
  clips = step.now.clips.filter((clip) => media.has(clip.mediaId));
  if (!clips.some((clip) => clip.id === selected)) selected = clips.at(-1)?.id ?? 0;
  ensureReverse();
  renderMedia();
  rebuild();
  renderInspector();
}
function discard(id: number) {
  const item = media.get(id);
  if (!item) return;
  item.job++;
  item.reversing = null;
  if (item.state === "preparing") item.state = "failed";
  media.delete(id);
  removed.set(id, item);
}
$("undo").addEventListener("click", () => travel("undo"));
$("redo").addEventListener("click", () => travel("redo"));
$("new").addEventListener("click", () => {
  if (!confirm(t("st.newAsk"))) return;
  player.pause();
  [...media.keys()].forEach(discard);
  removed.clear();
  waiting.clear();
  clips = [];
  selected = 0;
  sound = null;
  soundVolume = 100;
  history.reset(snapshot());
  renderAll();
  rebuild();
});
addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || document.querySelector("dialog[open]")) return;
  // Sayı kutusunda tarayıcının kendi geri alması çalışsın.
  if ((event.target as HTMLElement).matches('input[type="number"]')) return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  travel(key === "y" || event.shiftKey ? "redo" : "undo");
});

/** Ters efekt kullanan kliplerin ters kopyasını hazırlar. */
function ensureReverse() {
  for (const id of new Set(clips.filter((clip) => clip.effect === "ters").map((clip) => clip.mediaId))) {
    const item = media.get(id);
    if (!item || item.reversed || item.reversing !== null || item.state !== "ready") continue;
    item.reversing = 0;
    const ticket = item.job;
    queue = queue.then(async () => {
      if (item.job !== ticket) return;
      try {
        await prepareReverse(item, width, height, () => renderMedia());
      } catch (error) {
        console.warn(error);
        notify(t("st.reverseFailed"));
      }
      rebuild(current()?.mediaId === item.id ? startOf(current()!) : undefined);
    });
  }
  renderMedia();
}

const startOf = (clip: Clip) => plan.clipStarts[playable().indexOf(clip)] ?? 0;
const current = () => clips.find((clip) => clip.id === selected);

const isStill = (item: Media) => item.file.type.startsWith("image/");

function placeClip(item: Media) {
  const clip: Clip = {
    id: nextClip++, mediaId: item.id, effect: "normal", from: 0, to: item.packets.length,
    amount: 4, melt: clips.length > 0 && !isStill(item), shift: 0, negative: false,
    volume: 100,
  };
  clips.push(clip);
  selected = clip.id;
  plan = buildPlan(playable(), media);
  rebuild(startOf(clip));
  renderInspector();
}

// ---------- Dosyalar ----------
/** Kodlayıcıyı yormamak için dosyalar sırayla hazırlanır. */
let queue: Promise<void> = Promise.resolve();
/** Hazır olunca çizelgeye ilk kez girecek dosyalar. */
const waiting = new Set<number>();
function enqueue(item: Media) {
  item.state = "preparing";
  item.progress = 0;
  item.job++;
  const ticket = item.job;
  queue = queue.then(async () => {
    if (item.job !== ticket || !media.has(item.id)) return;
    try {
      await prepare(item, width, height, () => renderMedia());
    } catch (error) {
      if (error instanceof UnsupportedSize) notify(t("st.noCodec"));
    }
    if (item.state !== "ready" || !media.has(item.id)) return;
    if (waiting.delete(item.id)) return placeClip(item);
    for (const clip of clips) {
      if (clip.mediaId !== item.id) continue;
      clip.to = Math.min(clip.to, item.packets.length);
      clip.from = Math.min(clip.from, clip.to - 1);
    }
    ensureReverse();
    rebuild();
    renderInspector();
  });
}

async function addFiles(files: File[]) {
  // Kayıtlı proje yüklenmeden eklenen dosya onun üstüne yazmasın.
  await restored;
  for (const file of files) {
    if (!/^(video|image)\//.test(file.type)) {
      notify(t("err.drop"));
      continue;
    }
    const item = createMedia(file);
    media.set(item.id, item);
    waiting.add(item.id);
    enqueue(item);
  }
  renderMedia();
  scheduleSave();
}

function removeMedia(item: Media) {
  discard(item.id);
  clips = clips.filter((clip) => clip.mediaId !== item.id);
  renderMedia();
  rebuild();
  renderInspector();
}

function renderMedia() {
  $("no-files").hidden = media.size > 0;
  $("media").replaceChildren(...[...media.values()].map((item) => {
    const row = element("li");
    const remove = element("button", "x", "×");
    remove.setAttribute("aria-label", `${t("st.remove")}: ${item.name}`);
    remove.addEventListener("click", () => removeMedia(item));
    row.append(copyOf(item.thumbs[0]) ?? element("div", "blank"), element("b", "", item.name), remove);
    row.title = item.name;
    if (item.state === "ready") {
      const place = action("st.place", () => placeClip(item));
      place.textContent += ` (${t("st.seconds", seconds(item.packets.length))})`;
      row.append(place);
      if (item.reversing !== null) {
        place.disabled = true;
        place.textContent = t("st.reversing", item.reversing);
      }
    } else row.append(element("span", "", item.state === "failed" ? t("st.failed") : t("st.preparing", item.progress)));
    return row;
  }));
  renderTransport();
}

function copyOf(source: HTMLCanvasElement | undefined) {
  if (!source) return null;
  const copy = document.createElement("canvas");
  copy.width = source.width;
  copy.height = source.height;
  copy.getContext("2d")!.drawImage(source, 0, 0);
  return copy;
}

// ---------- Boyut ----------
function paintSize() {
  $<HTMLInputElement>("width").value = String(width);
  $<HTMLInputElement>("height").value = String(height);
  document.querySelectorAll<HTMLElement>("[data-size]").forEach((button) => {
    const [w, h] = button.dataset.size!.split("x").map(Number);
    button.setAttribute("aria-pressed", String((w === width && h === height) || (w === height && h === width)));
  });
}
function setSize(w: number, h: number) {
  const even = (n: number) => Math.max(64, Math.min(3840, Math.round(n / 2) * 2));
  w = even(w);
  h = even(h);
  if (w === width && h === height) return paintSize();
  width = w;
  height = h;
  paintSize();
  player.resize(width, height);
  media.forEach((item) => enqueue(item));
  renderMedia();
  rebuild();
}
document.querySelectorAll<HTMLElement>("[data-size]").forEach((button) => button.addEventListener("click", () => {
  const [w, h] = button.dataset.size!.split("x").map(Number);
  // Dikey çalışılıyorsa hazır boyutlar da dikey gelsin.
  if (height > width) setSize(h, w);
  else setSize(w, h);
}));
$("rotate").addEventListener("click", () => setSize(height, width));
$("size").addEventListener("submit", (event) => {
  event.preventDefault();
  setSize(Number($<HTMLInputElement>("width").value), Number($<HTMLInputElement>("height").value));
});

// ---------- Zaman çizelgesi ----------
const PIXELS_PER_FRAME = 2.4;
const CLASS: Record<ClipEffect, Key> = {
  normal: "st.fxNormal", uzat: "st.fxUzat", akit: "st.fxAkit", ters: "st.fxTers", parazit: "st.fxParazit",
};
let dragged = 0;

function renderStrip() {
  $("empty").hidden = clips.length > 0;
  // Şerit yeniden kurulunca klavyeyle gezen kullanıcı yerini kaybetmesin.
  const focused = $("strip").contains(document.activeElement);
  $("strip").replaceChildren(...clips.map((clip, index) => {
    const item = media.get(clip.mediaId)!;
    const block = element("button", `clip ${clip.effect}`);
    const size = Math.max(56, Math.min(900, clipLength(clip) * PIXELS_PER_FRAME));
    block.style.width = `${size}px`;
    block.classList.toggle("melt", clip.melt && index > 0);
    block.setAttribute("aria-pressed", String(clip.id === selected));
    block.title = item.name;
    const film = element("div", "film");
    if (item.thumbs.length) {
      const wide = (item.thumbs[0].width / item.thumbs[0].height) * 64;
      const count = Math.ceil(size / wide);
      const span = clip.effect === "akit" ? 1 : clip.to - clip.from;
      for (let i = 0; i < count; i++) film.append(copyOf(thumbAt(item, clip.from + ((clip.effect === "ters" ? count - 1 - i : i) / count) * span))!);
    }
    const label = clip.effect === "normal" ? item.name : `${t(CLASS[clip.effect])}: ${item.name}`;
    block.append(film, element("span", "", label));
    block.addEventListener("click", () => {
      selected = clip.id;
      renderStrip();
      renderInspector();
      if (!player.playing) void player.seek(startOf(clip));
    });
    block.draggable = true;
    block.addEventListener("dragstart", (event) => {
      dragged = clip.id;
      event.dataTransfer!.effectAllowed = "move";
    });
    block.addEventListener("dragover", (event) => {
      if (!dragged) return;
      event.preventDefault();
      block.classList.add("over");
    });
    block.addEventListener("dragleave", () => block.classList.remove("over"));
    block.addEventListener("dragend", () => (dragged = 0));
    block.addEventListener("drop", (event) => {
      if (!dragged) return;
      event.preventDefault();
      event.stopPropagation();
      const from = clips.findIndex((other) => other.id === dragged);
      dragged = 0;
      move(from, index);
    });
    const slot = element("li");
    slot.append(block);
    return slot;
  }));
  if (focused) $("strip").querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
}
const thumbAt = (item: Media, frame: number) =>
  item.thumbs[Math.min(item.thumbs.length - 1, Math.max(0, Math.floor(frame / item.thumbEvery)))];

function move(from: number, to: number) {
  if (from < 0 || to < 0 || to >= clips.length || from === to) return;
  const [clip] = clips.splice(from, 1);
  clips.splice(to, 0, clip);
  selected = clip.id;
  plan = buildPlan(playable(), media);
  rebuild(startOf(clip));
  renderInspector();
}

/** Hazır efektler klibin ayarlarını doldurur; sonra elle değiştirilebilir. */
function applyPreset(clip: Clip, name: "ruya" | "cokus" | "klip") {
  const item = media.get(clip.mediaId)!;
  if (name === "klip") {
    // Sese bakmadan yarım saniyelik (120 BPM) parçalar.
    const frames = clip.to - clip.from;
    const times = Array.from({ length: Math.floor((frames - 1) / 15) }, (_, i) => ((i + 1) * 15) / FPS);
    const parts = arrange([sourceOf(item, clip.from, clip.to)], cutsFrom(times, frames / FPS, FPS, 1), () => nextClip++, clip.volume);
    parts[0].melt = clip.melt;
    clips.splice(clips.indexOf(clip), 1, ...parts);
    selected = parts[0].id;
  } else if (name === "ruya") {
    Object.assign(clip, { effect: "uzat", amount: 3, to: Math.min(clip.to, clip.from + 40), shift: 2, negative: false });
  } else {
    Object.assign(clip, { effect: "parazit", amount: 9, shift: 6, negative: false });
  }
  if (name !== "klip" && !isStill(item)) clip.melt = true;
  plan = buildPlan(playable(), media);
  rebuild(startOf(current()!));
  renderInspector();
}
const sourceOf = (item: Media, from = 0, to = item.packets.length): Source =>
  ({ mediaId: item.id, from, to, still: isStill(item) });

/** Kaydırıcı ve sayı kutusu birlikte çalışır; sürüklerken panel yeniden kurulmaz. */
function slider(key: Key, min: number, max: number, value: number, change: (value: number) => void) {
  const label = element("label");
  const head = element("span", "value");
  const number = document.createElement("input");
  const range = document.createElement("input");
  number.type = "number";
  range.type = "range";
  for (const input of [number, range]) {
    Object.assign(input, { min: String(min), max: String(max), step: "1", value: String(value) });
    input.addEventListener("input", () => {
      if (input.value === "") return;
      const next = Math.max(min, Math.min(max, Math.round(Number(input.value))));
      if (input === range) number.value = String(next);
      else range.value = String(next);
      change(next);
    });
  }
  number.addEventListener("change", () => (number.value = range.value));
  number.setAttribute("aria-label", t(key));
  head.append(element("span", "", t(key)), number);
  label.append(head, range);
  return label;
}

function renderInspector() {
  const panel = $("inspector");
  const clip = current();
  const item = clip && media.get(clip.mediaId);
  panel.hidden = !clip || !item?.packets.length;
  if (!clip || !item?.packets.length) return;
  const index = clips.indexOf(clip);
  const last = item.packets.length;

  const effect = element("label", "", t("st.effect"));
  const select = document.createElement("select");
  for (const name of ["normal", "uzat", "akit", "ters", "parazit"] as const) select.add(new Option(t(CLASS[name]), name, false, clip.effect === name));
  select.addEventListener("change", () => {
    clip.effect = select.value as ClipEffect;
    clip.amount = clip.effect === "akit" ? 45 : clip.effect === "parazit" ? 5 : 4;
    // Uzatma süreyi katlar; bütün klip yerine kısa bir parçayla başla.
    if (clip.effect === "uzat") clip.to = Math.min(clip.to, clip.from + 30);
    ensureReverse();
    rebuild(startOf(clip));
    renderInspector();
  });
  effect.append(select);

  const melt = element("label", "check");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = clip.melt && index > 0;
  box.disabled = index === 0;
  box.addEventListener("change", () => {
    clip.melt = box.checked;
    rebuild(startOf(clip));
  });
  melt.append(box, element("span", "", t(index === 0 ? "st.meltFirst" : "st.melt")));

  const first = document.createElement("canvas");
  const final = document.createElement("canvas");
  const show = (canvas: HTMLCanvasElement, frame: number) => {
    const thumb = thumbAt(item, frame);
    canvas.width = thumb.width;
    canvas.height = thumb.height;
    canvas.getContext("2d")!.drawImage(thumb, 0, 0);
  };
  show(first, clip.from);
  show(final, clip.to - 1);

  const parts: HTMLElement[] = [effect, melt];
  if (clip.effect === "akit") {
    const from = slider("st.motion", 1, last, clip.from + 1, (value) => {
      clip.from = value - 1;
      clip.to = Math.max(clip.to, value);
      show(first, clip.from);
      rebuild(startOf(clip));
    });
    from.append(first);
    parts.push(from, slider("st.flowLength", 2, 300, clip.amount, (value) => {
      clip.amount = value;
      rebuild(startOf(clip));
    }));
  } else {
    // Kareler ekranda 1'den başlar; bitiş karesi klibe dahildir.
    const from = slider("st.from", 1, last, clip.from + 1, (value) => {
      // Bitişi geçince klip kısalmaz, seçili aralık birlikte kayar.
      const length = clip.to - clip.from;
      clip.from = value - 1;
      if (clip.from >= clip.to) clip.to = Math.min(last, clip.from + length);
      show(final, clip.to - 1);
      show(first, clip.from);
      rebuild(startOf(clip));
    });
    const to = slider("st.to", 1, last, clip.to, (value) => {
      const length = clip.to - clip.from;
      clip.to = value;
      if (clip.to <= clip.from) clip.from = Math.max(0, clip.to - length);
      show(first, clip.from);
      show(final, clip.to - 1);
      rebuild(startOf(clip));
    });
    // Biri diğerini kaydırmış olabilir; ikisinin de sayısını eşitle.
    const sync = () => {
      from.querySelectorAll("input").forEach((input) => (input.value = String(clip.from + 1)));
      to.querySelectorAll("input").forEach((input) => (input.value = String(clip.to)));
    };
    from.addEventListener("change", sync);
    to.addEventListener("change", sync);
    from.append(first);
    to.append(final);
    parts.push(from, to);
    if (clip.effect === "uzat") parts.push(slider("st.repeat", 2, 20, clip.amount, (value) => {
      clip.amount = value;
      rebuild(startOf(clip));
    }));
    if (clip.effect === "parazit") parts.push(slider("st.density", 1, 10, clip.amount, (value) => {
      clip.amount = value;
      rebuild(startOf(clip));
    }));
  }

  const negative = element("label", "check");
  const invert = document.createElement("input");
  invert.type = "checkbox";
  invert.checked = clip.negative;
  invert.addEventListener("change", () => {
    clip.negative = invert.checked;
    rebuild(startOf(clip));
  });
  negative.append(invert, element("span", "", t("fx.negatif")));
  parts.push(slider("fx.renk", 0, 10, clip.shift, (value) => {
    clip.shift = value;
    rebuild(startOf(clip));
  }), negative);
  if (item.audio) parts.push(slider("st.volume", 0, 100, clip.volume, (value) => {
    clip.volume = value;
    rebuild(startOf(clip));
  }));

  const presets = element("div", "actions presets");
  presets.setAttribute("role", "group");
  presets.append(element("b", "", t("pre.title")), ...(["ruya", "cokus", "klip"] as const).map((name) =>
    action(`pre.${name}`, () => applyPreset(clip, name), item.state !== "ready")));
  parts.unshift(presets);

  const actions = element("div", "actions");
  const sides = [
    action("st.left", () => move(index, index - 1), index === 0),
    action("st.right", () => move(index, index + 1), index === clips.length - 1),
  ];
  // Çizelge hep soldan sağa akar; "sola" düğmesi de solda dursun.
  if (isRtl()) sides.reverse();
  actions.append(
    ...sides,
    action("st.copy", () => {
      // Fotoğrafta hareket yoktur; eriyerek başlarsa hiç görünmez.
      const copy = { ...clip, id: nextClip++, melt: !isStill(item) };
      clips.splice(index + 1, 0, copy);
      selected = copy.id;
      plan = buildPlan(playable(), media);
      rebuild(startOf(copy));
      renderInspector();
    }),
    action("st.remove", () => {
      clips.splice(index, 1);
      selected = clips[Math.min(index, clips.length - 1)]?.id ?? 0;
      rebuild();
      renderInspector();
    }),
  );
  panel.replaceChildren(...parts, actions);
}

// ---------- Önizleme ----------
let soundContext: AudioContext | null = null;
let soundNode: AudioBufferSourceNode | null = null;
/** Çalan sesin başladığı an ve o andaki konumu. */
let soundFrom = { clock: 0, position: 0 };
let mixed: { plan: Plan; music: AudioBuffer | null; volume: number; buffer: AudioBuffer | null } | null = null;

/** Kliplerin ve müziğin karışımı; bir şey değişmediyse yeniden hesaplanmaz. */
async function currentMix() {
  const wanted = { plan, music: sound?.buffer ?? null, volume: soundVolume };
  if (mixed?.plan === wanted.plan && mixed.music === wanted.music && mixed.volume === wanted.volume) return mixed.buffer;
  const buffer = await renderMix(wanted.plan, new Map(media), wanted.music, wanted.volume);
  mixed = { ...wanted, buffer };
  return buffer;
}
function syncSound() {
  const buffer = mixed?.plan === plan ? mixed.buffer : null;
  if (!player.playing || !buffer || !soundContext) {
    soundNode?.stop();
    soundNode = null;
    return;
  }
  const position = player.frame / FPS;
  if (soundNode) {
    // Görüntü yetişemeyip beklerse ses öne geçer; yeniden hizala.
    const heard = soundFrom.position + soundContext.currentTime - soundFrom.clock;
    if (soundContext.state !== "running" || Math.abs(heard - position) < 0.15) return;
    soundNode.stop();
  }
  soundFrom = { clock: soundContext.currentTime, position };
  soundNode = new AudioBufferSourceNode(soundContext, { buffer });
  soundNode.connect(soundContext.destination);
  soundNode.start(0, position);
}

let shownPlaying: boolean | null = null;
function renderTransport() {
  const empty = plan.frames === 0;
  const position = $<HTMLInputElement>("position");
  position.max = String(Math.max(0, plan.frames - 1));
  position.value = String(player.frame);
  position.disabled = empty;
  const play = $<HTMLButtonElement>("play");
  play.disabled = empty;
  if (shownPlaying !== player.playing) {
    shownPlaying = player.playing;
    play.textContent = t(player.playing ? "st.pause" : "st.play");
  }
  $("clock").textContent = t("st.seconds", `${seconds(player.frame)} / ${seconds(plan.frames)}`);
  const button = $<HTMLButtonElement>("export");
  const busy = [...media.values()].some((item) => item.state === "preparing" || item.reversing !== null);
  button.disabled = $<HTMLButtonElement>("export-gif").disabled = empty || busy || exporting !== null;
  if (!exporting) {
    button.textContent = t("st.export");
    $("export-gif").textContent = t("st.gif");
  }
  $<HTMLButtonElement>("cut").disabled = clips.length === 0 || busy;
  $("cancel").hidden = !exporting;
}
player.onChange = () => {
  syncSound();
  renderTransport();
};
player.onError = () => notify(t("st.badDecode"));
let starting = false;
async function togglePlay() {
  if (player.playing || starting) {
    starting = false;
    return player.pause();
  }
  starting = true;
  // Tarayıcı sesi ancak tıklama sırasında açtırır.
  soundContext ??= new AudioContext({ sampleRate: 48000 });
  void soundContext.resume();
  await currentMix().catch((error) => console.warn(error));
  if (!starting) return;
  starting = false;
  void player.play();
}
$("play").addEventListener("click", togglePlay);
$("position").addEventListener("input", (event) => void player.seek(Number((event.target as HTMLInputElement).value)));
addEventListener("keydown", (event) => {
  if (event.key !== " " || (event.target as HTMLElement).closest("button, input, select, a, dialog")) return;
  event.preventDefault();
  if (plan.frames) void togglePlay();
});

// ---------- Ses ----------
function paintSound() {
  $("sound-name").textContent = sound?.file.name ?? t("st.soundNone");
  $("sound-remove").hidden = $("cut").hidden = $("music-volume").hidden = !sound;
}
$("sound-add").addEventListener("click", () => $("sound-file").click());
$("sound-remove").addEventListener("click", () => {
  player.pause();
  sound = null;
  paintSound();
  scheduleSave();
});
$("sound-file").addEventListener("change", async () => {
  const input = $<HTMLInputElement>("sound-file");
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  player.pause();
  await openSound(file);
  scheduleSave();
});
async function openSound(file: File) {
  try {
    sound = { file, buffer: await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer()) };
  } catch {
    notify(t("st.soundBad"));
  }
  paintSound();
}

/** Uzun şarkıda yüzlerce klip çıkmasın. */
const MAX_CUT_SECONDS = 90;
$("cut").addEventListener("click", () => {
  if (!sound) return;
  const { buffer } = sound;
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / buffer.numberOfChannels;
  }
  const beats = findBeats(mono, buffer.sampleRate, MAX_CUT_SECONDS);
  if (beats.length < 2) return notify(t("st.noBeats"));
  const used = [...new Set(clips.map((clip) => clip.mediaId))].map((id) => media.get(id)!).filter((item) => item.state === "ready");
  if (!used.length) return;
  player.pause();
  const end = Math.min(buffer.duration, MAX_CUT_SECONDS);
  // Müzik öne çıksın diye kesilen kliplerin kendi sesi kapalı başlar.
  clips = arrange(used.map((item) => sourceOf(item)), cutsFrom(beats, end, FPS), () => nextClip++, 0);
  selected = clips[0].id;
  rebuild(0);
  renderInspector();
  notify(t(buffer.duration > MAX_CUT_SECONDS ? "st.cutLong" : "st.cutDone", beats.length));
});

// ---------- Video oluşturma ----------
let resultUrl = "";
$("export").addEventListener("click", () => produce("export"));
$("export-gif").addEventListener("click", () => produce("export-gif"));
async function produce(kind: "export" | "export-gif") {
  if (exporting) return;
  player.pause();
  const controller = new AbortController();
  exporting = controller;
  const button = $<HTMLButtonElement>(kind);
  button.textContent = t("st.exporting", 0);
  renderTransport();
  // Oluşturma sırasında yapılan değişiklikler bu videoya karışmasın.
  const frozen = new Map([...media].map(([id, item]) => [id, { ...item }]));
  const frozenPlan = plan;
  try {
    const common = {
      plan: frozenPlan, media: frozen, width, height, signal: controller.signal,
      onProgress: (percent: number) => (button.textContent = t("st.exporting", percent)),
    };
    const isGif = kind === "export-gif";
    const long = frozenPlan.frames > GIF_SECONDS * FPS;
    const file = await (isGif ? exportGif(common) : exportVideo({ ...common, sound: await currentMix() }));
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(file);
    const link = $<HTMLAnchorElement>("download");
    link.href = resultUrl;
    link.download = file.name;
    const video = $<HTMLVideoElement>("result-video");
    const image = $<HTMLImageElement>("result-gif");
    video.hidden = isGif;
    image.hidden = !isGif;
    if (isGif) {
      video.removeAttribute("src");
      image.src = resultUrl;
    } else video.src = resultUrl;
    $("result-title").textContent = t(isGif ? "st.gifDone" : "st.done");
    $("result-note").textContent = isGif && long ? t("msg.gifCut") : "";
    $<HTMLDialogElement>("result").showModal();
  } catch (error) {
    if (!(error instanceof Cancelled)) {
      console.warn(error);
      notify(t("st.exportFailed"));
    }
  } finally {
    exporting = null;
    renderTransport();
  }
}
$("cancel").addEventListener("click", () => exporting?.abort());
$("discard").addEventListener("click", () => $<HTMLDialogElement>("result").close());
$("result").addEventListener("close", () => $<HTMLVideoElement>("result-video").pause());

// ---------- Başlangıç ----------
$("add").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", () => {
  const input = $<HTMLInputElement>("files");
  void addFiles([...(input.files ?? [])]);
  input.value = "";
});
addEventListener("dragover", (event) => event.dataTransfer?.types.includes("Files") && event.preventDefault());
addEventListener("drop", (event) => {
  if (!event.dataTransfer?.files.length) return;
  event.preventDefault();
  void addFiles([...event.dataTransfer.files]);
});
addEventListener("beforeunload", (event) => {
  if (exporting || (media.size > 0 && saveState !== "saved")) event.preventDefault();
});

function renderAll() {
  shownPlaying = null;
  $("music-volume").replaceChildren(slider("st.musicVolume", 0, 100, soundVolume, (value) => {
    soundVolume = value;
    player.pause();
    scheduleSave();
  }));
  paintSound();
  renderMedia();
  renderStrip();
  renderInspector();
  renderTransport();
  paintHistory();
}
onLang(renderAll);

/** Son proje kaldığı yerden açılır. */
async function restore() {
  try {
    mayStore = await claimProject();
    const saved = mayStore ? await loadProject() : null;
    if (!mayStore) {
      saveState = "failed";
      notify(t("st.otherTab"));
    }
    if (saved && saved.project.media.length + (saved.sound ? 1 : 0) > 0) {
      ({ width, height, clips, soundVolume } = saved.project);
      nextClip = Math.max(0, ...clips.map((clip) => clip.id)) + 1;
      selected = clips.at(-1)?.id ?? 0;
      for (const id of saved.project.media) {
        const file = saved.files.get(id);
        if (!file) continue;
        const item = createMedia(file, id);
        media.set(id, item);
        enqueue(item);
      }
      clips = clips.filter((clip) => media.has(clip.mediaId));
      paintSize();
      player.resize(width, height);
      if (saved.sound) await openSound(saved.sound);
    }
  } catch (error) {
    console.warn(error);
  }
  history.reset(snapshot());
  restoring = false;
  renderAll();
}
const restored = restore();
paintSize();
player.resize(width, height);
renderAll();
if (!isSupported()) notify(t(window.isSecureContext ? "err.codec" : "err.secure"));

declare global {
  interface Window { studyo: { player: Player; media: typeof media; plan: () => Plan; clips: () => Clip[]; saved: () => boolean } }
}
window.studyo = { player, media, plan: () => plan, clips: () => clips, saved: () => saveState === "saved" };
