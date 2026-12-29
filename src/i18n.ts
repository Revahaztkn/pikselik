import { ar } from "./diller/ar";
import { ja } from "./diller/ja";
import { ru } from "./diller/ru";

export type Lang = "tr" | "en" | "ru" | "ar" | "ja";
/** Her dil menüde kendi adıyla görünür. */
export const LANGUAGES: [Lang, string][] = [
  ["tr", "Türkçe"], ["en", "English"], ["ru", "Русский"], ["ar", "العربية"], ["ja", "日本語"],
];

/** Her satır: [Türkçe, İngilizce]. {0} yerine değer gelir. Diğer diller src/diller içindedir. */
const TEXT = {
  "nav.home": ["Ana sayfa", "Home"],
  "nav.studio": ["Stüdyo", "Studio"],
  "nav.live": ["Canlı", "Live"],
  "nav.bug": ["Hata bildir", "Report a bug"],
  "nav.menu": ["Menü", "Menu"],
  "nav.lang": ["Dil", "Language"],

  "title.home": ["Pikselik: videonu tarayıcıda erit", "Pikselik: melt your video in the browser"],
  "title.live": ["Pikselik Canlı", "Pikselik Live"],
  "title.studio": ["Pikselik Stüdyo", "Pikselik Studio"],

  "home.head": ["Videonu erit, kareler birbirine karışsın", "Melt your video until the frames run together"],
  "home.lead": [
    "Pikselik bir datamosh aracı. Kameranı canlı bozabilir ya da kliplerini stüdyoda kare kare eritebilirsin.",
    "Pikselik is a datamosh tool. Glitch your camera live, or melt your clips frame by frame in the studio."],
  "home.openStudio": ["Stüdyoyu aç", "Open the studio"],
  "home.openLive": ["Kamerayla dene", "Try it with your camera"],
  "home.what": ["Datamosh nedir?", "What is datamoshing?"],
  "home.what1": [
    "Video dosyaları her kareyi baştan saklamaz. Arada bir tam resim yazar, sonrasında yalnızca neyin nereye kaydığını not eder.",
    "Video files don't store every frame in full. They save a whole picture now and then, and in between only note what moved where."],
  "home.what2": [
    "Tam resmi atıp hareketi bırakırsan yeni sahne eskisinin renkleriyle boyanır. Erime buradan gelir.",
    "Throw away the whole picture but keep the movement, and the new scene gets painted with the colours of the old one. That is the melt."],
  "home.where": ["Videolarım nereye gidiyor?", "Where do my videos go?"],
  "home.where1": [
    "Hiçbir yere. Bütün işlem tarayıcında, kendi cihazında yapılır. Görüntün sunucuya yüklenmez.",
    "Nowhere. All the work happens in your browser, on your own device. Your footage is never uploaded."],
  "home.which": ["Canlı mı, Stüdyo mu?", "Live or Studio?"],
  "home.which1": [
    "Canlı bir enstrüman gibidir: tuşa bastığın an kameran, videon ya da ekranın erir, sen de kaydedersin.",
    "Live works like an instrument: press a key and your camera, video or screen melts while you record."],
  "home.which2": [
    "Stüdyo kurgu içindir: klipleri sıraya dizer, nerede eriyeceğini kare kare seçer, MP4 olarak alırsın.",
    "Studio is for editing: line up clips, choose exactly where they melt, and export an MP4."],
  "home.need": ["Ne gerekiyor?", "What do I need?"],
  "home.need1": [
    "Güncel Chrome, Edge, Brave ya da Safari yeter. Kurulum ve hesap yok, videoya filigran eklenmez.",
    "An up-to-date Chrome, Edge, Brave or Safari. Nothing to install, no account, no watermark on your video."],
  "home.bug": ["Bir şey bozuk mu?", "Something broken?"],
  "home.bug1": [
    "Efektler zaten bozmak için var. Uygulamanın kendisi bozulduysa GitHub'dan yaz, ne yaparken olduğunu anlat.",
    "The effects are meant to break things. If the app itself breaks, tell us on GitHub what you were doing."],

  "src.label": ["Görüntü kaynağı", "Picture source"],
  "src.camera": ["Kamera", "Camera"],
  "src.video": ["Video", "Video"],
  "src.screen": ["Ekran", "Screen"],
  "live.flip": ["Kamerayı çevir", "Flip camera"],
  "live.full": ["Tam ekran", "Full screen"],
  "live.tools": ["Araçlar", "Tools"],
  "live.settings": ["Ayarlar", "Settings"],
  "live.fx": ["Efektler", "Effects"],
  "fx.uzat": ["Uzat", "Stretch"],
  "fx.akit": ["Akıt", "Flow"],
  "fx.kopar": ["Kopar", "Break"],
  "fx.parazit": ["Parazit", "Noise"],
  "fx.geri": ["Geri sar", "Rewind"],
  "fx.renk": ["Renk kayması", "Colour shift"],
  "fx.negatif": ["Ters renk", "Invert"],
  "fx.brush": ["Fırça", "Brush"],
  "fx.clean": ["Temizle", "Clean"],
  "fx.photo": ["Fotoğraf", "Photo"],
  "fx.rhythm": ["Ritim", "Rhythm"],
  "fx.record": ["Kaydet", "Record"],
  "fx.stop": ["Bitir {0}", "Stop {0}"],
  "fx.strength": ["Şiddet", "Strength"],
  "tip.uzat": ["Hareketi uzatır", "Stretches the movement"],
  "tip.akit": ["Son hareketi sürdürür", "Keeps the last movement going"],
  "tip.kopar": ["Resmi dondurur; bırakınca yeni hareket eski resmi sürükler", "Freezes the picture; on release, new movement drags the old picture along"],
  "tip.parazit": ["Hareketleri rastgele karıştırır", "Shuffles the movement at random"],
  "tip.geri": ["Son bir saniyeyi sondan başa oynatır", "Plays the last second backwards"],
  "tip.renk": ["Kırmızı ve maviyi yana kaydırır", "Slides red and blue apart"],
  "tip.negatif": ["Renkleri tersine çevirir", "Turns the colours inside out"],
  "tip.brush": ["Yalnızca boyadığın yer erir, kalanı canlı görüntü olur", "Only the part you paint melts, the rest stays live"],
  "pre.title": ["Hazır efekt", "Presets"],
  "pre.ruya": ["Rüya", "Dream"],
  "pre.cokus": ["Çöküş", "Collapse"],
  "pre.klip": ["Müzik klibi", "Music video"],
  "tip.ruya": ["Yavaş, yumuşak bir erime", "A slow, soft melt"],
  "tip.cokus": ["Parazitli, sert bir bozulma", "Hard, noisy breakage"],
  "tip.klip": ["Kısa vuruşlar; Ritim açıksa müziği izler", "Short hits; follows the music when Rhythm is on"],
  "brush.paint": ["Boya", "Paint"],
  "brush.erase": ["Sil", "Erase"],
  "brush.clear": ["Tümünü sil", "Clear all"],
  "brush.size": ["Fırça boyu", "Brush size"],
  "tip.clean": ["Resmi temizler, açık efektleri kapatır", "Cleans the picture and turns effects off"],
  "tip.photo": ["Bir fotoğraf seç, hareketinle erisin", "Pick a photo and melt it with your movement"],
  "tip.rhythm": ["Müziğin vuruşunda efektleri tetikler", "Triggers effects on the beat of the music"],
  "live.start": ["Kameranı aç", "Open your camera"],
  "live.pick": ["Video seç", "Choose a video"],
  "live.hint": [
    "Tuşu basılı tut, görüntü erisin. Kısa dokunursan açık kalır. Görüntün cihazından çıkmaz.",
    "Hold a button to melt the picture. A short tap keeps it on. Your footage stays on your device."],
  "set.format": ["Kare biçimi", "Frame shape"],
  "set.auto": ["Kaynağa göre", "Match the source"],
  "set.tall": ["Dikey 9:16 (Reels, TikTok)", "Vertical 9:16 (Reels, TikTok)"],
  "set.square": ["Kare 1:1", "Square 1:1"],
  "set.wide": ["Yatay 16:9", "Wide 16:9"],
  "set.blocks": ["Blok boyu", "Block size"],
  "set.fine": ["İnce", "Fine"],
  "set.medium": ["Orta", "Medium"],
  "set.coarse": ["İri", "Coarse"],
  "set.melt": ["Kaynak değişince eski görüntü erisin", "Melt the old picture when the source changes"],
  "set.mic": ["Kayda mikrofon sesini ekle", "Record microphone sound"],
  "set.mirror": ["Ön kamerayı aynala", "Mirror the front camera"],
  "ok": ["Tamam", "Done"],
  "result.title": ["Kaydın hazır", "Your recording is ready"],
  "result.download": ["İndir", "Download"],
  "result.gif": ["GIF olarak indir", "Download as GIF"],
  "result.gifBusy": ["GIF yapılıyor %{0}", "Making GIF {0}%"],
  "result.share": ["Paylaş", "Share"],
  "result.close": ["Kapat", "Close"],

  "dev.camera": ["Kamera", "Camera"],
  "dev.mic": ["Mikrofon", "Microphone"],
  "dev.screen": ["Ekran", "Screen"],
  "err.https": ["Kamera ve mikrofon yalnızca https:// adreslerinde açılır.", "Camera and microphone only work on https:// addresses."],
  "err.denied": ["{0} izni verilmedi. Adres çubuğundaki simgeden izin verip yeniden dene.", "{0} access was blocked. Allow it from the icon in the address bar and try again."],
  "err.missing": ["{0} bulunamadı. Bağlı olduğundan emin ol.", "{0} not found. Check that it is connected."],
  "err.busy": ["{0} başka bir uygulamada açık. Onu kapatıp yeniden dene.", "{0} is in use by another app. Close it and try again."],
  "err.open": ["{0} açılamadı. Sayfayı yenileyip yeniden dene.", "{0} could not be opened. Reload the page and try again."],
  "err.codec": ["Bu tarayıcı canlı video kodlamayı desteklemiyor. Güncel Chrome, Edge, Brave ya da Safari ile dene.", "This browser can't encode video. Try an up-to-date Chrome, Edge, Brave or Safari."],
  "err.engine": ["Video kodlayıcı durdu. Sayfayı yenile ya da ayarlardan daha iri blok seç.", "The video encoder stopped. Reload the page or choose a coarser block size in settings."],
  "err.secure": ["Uygulama yalnızca https:// adresinde çalışır.", "The app only works on an https:// address."],
  "err.video": ["Bu video açılamadı. MP4 (H.264) ya da WebM dosyası dene.", "This video could not be opened. Try an MP4 (H.264) or WebM file."],
  "err.photo": ["Bu fotoğraf açılamadı. JPG, PNG ya da WebP dene.", "This photo could not be opened. Try JPG, PNG or WebP."],
  "err.drop": ["Yalnızca video ve fotoğraf bırakabilirsin.", "You can only drop videos and photos."],
  "err.emptyRec": ["Kayıt boş çıktı. Yeniden dene.", "The recording came out empty. Try again."],
  "err.gif": ["GIF yapılamadı. Daha kısa bir kayıtla yeniden dene.", "The GIF could not be made. Try again with a shorter recording."],
  "msg.gifCut": ["GIF ilk 15 saniyeyi içerir; daha uzunu çok büyük olurdu.", "The GIF holds the first 15 seconds; a longer one would be too large."],
  "msg.brush": ["Erimesini istediğin yeri boya, sonra bir efekte bas.", "Paint the part you want to melt, then press an effect."],
  "err.recorder": ["Bu tarayıcı kayıt yapamıyor. Güncel Chrome, Edge, Brave ya da Safari ile dene.", "This browser can't record. Try an up-to-date Chrome, Edge, Brave or Safari."],
  "msg.screenEnded": ["Ekran paylaşımı bitti. Yeni bir kaynak seç.", "Screen sharing ended. Choose a new source."],
  "msg.photo": ["Fotoğraf ekranda. Hareket et, erisin.", "The photo is on screen. Move to melt it."],
  "msg.rhythmVideo": ["Efektler videonun ritmini izliyor.", "Effects are following the beat of the video."],
  "msg.rhythmMic": ["Efektler mikrofondan gelen müziği izliyor.", "Effects are following music from the microphone."],
  "msg.noMic": ["Mikrofon açılamadı, kayıt mikrofonsuz sürüyor.", "The microphone could not be opened, recording without it."],

  "st.files": ["Dosyalar", "Files"],
  "st.add": ["Video ya da fotoğraf ekle", "Add videos or photos"],
  "st.size": ["Boyut", "Size"],
  "st.width": ["Genişlik", "Width"],
  "st.height": ["Yükseklik", "Height"],
  "st.flip": ["Yan çevir", "Rotate"],
  "st.apply": ["Boyutu uygula", "Apply size"],
  "st.noFiles": ["Bir dosya ekle. Hazır olunca zaman çizelgesine kendiliğinden girer.", "Add a file. It goes on the timeline as soon as it is ready."],
  "st.preparing": ["Hazırlanıyor %{0}", "Preparing {0}%"],
  "st.failed": ["Açılamadı. MP4, MOV, WebM ya da fotoğraf dene.", "Could not be opened. Try MP4, MOV, WebM or a photo."],
  "st.seconds": ["{0} sn", "{0} s"],
  "st.place": ["Çizelgeye ekle", "Add to timeline"],
  "st.remove": ["Sil", "Delete"],
  "st.preview": ["Önizleme", "Preview"],
  "st.play": ["Oynat", "Play"],
  "st.pause": ["Duraklat", "Pause"],
  "st.position": ["Konum", "Position"],
  "st.export": ["Videoyu oluştur", "Export video"],
  "st.exporting": ["Oluşturuluyor %{0}", "Exporting {0}%"],
  "st.cancel": ["Vazgeç", "Cancel"],
  "st.done": ["Videon hazır", "Your video is ready"],
  "st.sound": ["Müzik", "Music"],
  "st.soundAdd": ["Müzik seç", "Choose music"],
  "st.soundNone": ["Müzik yok. Kliplerin kendi sesi çalar; istersen üstüne müzik ekle.", "No music. The clips play their own sound; add music on top if you like."],
  "st.soundRemove": ["Müziği kaldır", "Remove music"],
  "st.soundBad": ["Bu dosyada okunabilen ses yok.", "This file has no readable sound."],
  "st.timeline": ["Zaman çizelgesi", "Timeline"],
  "st.empty": ["Klipler burada sıralanır. İkinci klip, birincinin görüntüsünü eriterek başlar.", "Clips line up here. The second clip starts by melting the first one's picture."],
  "st.effect": ["Efekt", "Effect"],
  "st.fxNormal": ["Olduğu gibi", "As it is"],
  "st.fxUzat": ["Uzat", "Stretch"],
  "st.fxAkit": ["Akıt", "Flow"],
  "st.fxTers": ["Ters hareket", "Reverse"],
  "st.fxParazit": ["Parazit", "Noise"],
  "st.density": ["Parazit yoğunluğu", "Amount of noise"],
  "st.reversing": ["Ters çevriliyor %{0}", "Reversing {0}%"],
  "st.reverseFailed": ["Ters hareket hazırlanamadı. Daha küçük bir boyutla dene.", "The reverse could not be prepared. Try a smaller size."],
  "st.gif": ["GIF oluştur", "Export GIF"],
  "st.gifDone": ["GIF'in hazır", "Your GIF is ready"],
  "st.cut": ["Klipleri vuruşa göre kes", "Cut clips to the beat"],
  "st.cutDone": ["{0} vuruş bulundu, klipler onlara göre kesildi. Geri al ile eski haline dönebilirsin. Kliplerin kendi sesi kapatıldı.", "Found {0} beats and cut the clips to them. Undo brings the old timeline back. The clips' own sound is off."],
  "st.cutLong": ["Şarkının ilk 90 saniyesinde {0} vuruş bulundu, klipler onlara göre kesildi. Geri al ile eski haline dönebilirsin. Kliplerin kendi sesi kapatıldı.", "Found {0} beats in the first 90 seconds and cut the clips to them. Undo brings the old timeline back. The clips' own sound is off."],
  "st.noBeats": ["Bu seste belirgin bir vuruş bulunamadı. Davulu ya da bası net bir şarkı dene.", "No clear beat found in this sound. Try a song with clear drums or bass."],
  "st.volume": ["Klibin kendi sesi (%)", "Clip's own sound (%)"],
  "st.musicVolume": ["Müziğin sesi (%)", "Music volume (%)"],
  "st.otherTab": ["Stüdyo başka bir sekmede açık. Bu sekmede yaptıkların kaydedilmez.", "Studio is open in another tab. Work in this tab will not be saved."],
  "st.undo": ["Geri al", "Undo"],
  "st.redo": ["Yinele", "Redo"],
  "st.new": ["Yeni proje", "New project"],
  "st.newAsk": ["Bu projedeki dosyalar ve klipler silinecek. Bu geri alınamaz. Yeni projeye başlansın mı?", "The files and clips in this project will be removed. This can't be undone. Start a new project?"],
  "st.saved": ["Bu tarayıcıya kaydedildi", "Saved in this browser"],
  "st.saving": ["Kaydediliyor", "Saving"],
  "st.unsaved": ["Kaydedilemedi", "Not saved"],
  "st.saveFailed": ["Proje kaydedilemedi, tarayıcıda yer kalmamış olabilir. Sayfayı kapatmadan videonu oluştur.", "The project could not be saved; the browser may be out of space. Export your video before closing the page."],
  "st.from": ["Başlangıç karesi", "First frame"],
  "st.to": ["Bitiş karesi", "Last frame"],
  "st.motion": ["Hareketin alındığı kare", "Frame to take the movement from"],
  "st.repeat": ["Her hareketin tekrarı", "Repeats of each movement"],
  "st.flowLength": ["Akışın süresi (kare)", "Length of the flow (frames)"],
  "st.melt": ["Önceki klibin görüntüsünü erit", "Melt the previous clip's picture"],
  "st.meltFirst": ["İlk klip temiz başlar; eritecek bir görüntü yok.", "The first clip starts clean; there is nothing to melt yet."],
  "st.left": ["Sola al", "Move left"],
  "st.right": ["Sağa al", "Move right"],
  "st.copy": ["Çoğalt", "Duplicate"],
  "st.noCodec": ["Bu boyut bu cihazda işlenemiyor. Daha küçük bir boyut seç.", "This device can't handle that size. Choose a smaller one."],
  "st.badDecode": ["Önizleme durdu. Klip ayarını değiştirip yeniden dene.", "The preview stopped. Change a clip setting and try again."],
  "st.exportFailed": ["Video oluşturulamadı. Daha küçük bir boyutla yeniden dene.", "The video could not be exported. Try again with a smaller size."],
} as const satisfies Record<string, readonly [string, string]>;

export type Key = keyof typeof TEXT;
/** Bir dilin bütün metinleri; eksik satır derlemede hata verir. */
export type Texts = Record<Key, string>;
const OTHERS: Partial<Record<Lang, Texts>> = { ru, ar, ja };

const stored = () => {
  try {
    return localStorage.getItem("eriyik-dil");
  } catch {
    return null;
  }
};
const known = (code: string) => LANGUAGES.find(([name]) => name === code.toLowerCase().split("-")[0])?.[0];
export let lang: Lang = known(stored() ?? navigator.language) ?? "en";
export const isRtl = () => lang === "ar";

export function t(key: Key, ...values: (string | number)[]): string {
  const text = OTHERS[lang]?.[key] ?? TEXT[key][lang === "tr" ? 0 : 1];
  return text.replace(/\{(\d)\}/g, (_, i) => String(values[Number(i)] ?? ""));
}

const ATTRIBUTES = [["i18n", null], ["i18nTitle", "title"], ["i18nLabel", "aria-label"]] as const;

/** data-i18n* taşıyan her öğeyi seçili dile çevirir. */
export function translate(root: ParentNode = document) {
  for (const [data, attribute] of ATTRIBUTES) {
    const selector = `[data-${data.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`;
    root.querySelectorAll<HTMLElement>(selector).forEach((element) => {
      const text = t(element.dataset[data] as Key);
      if (attribute) element.setAttribute(attribute, text);
      else element.textContent = text;
    });
  }
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl() ? "rtl" : "ltr";
  const title = document.body.dataset.title as Key | undefined;
  if (title) document.title = t(title);
}

const listeners: (() => void)[] = [];
/** Metni kodla üretilen parçalar dil değişince buradan yenilenir. */
export const onLang = (listener: () => void) => void listeners.push(listener);

export function setLang(next: Lang) {
  lang = next;
  try {
    localStorage.setItem("eriyik-dil", next);
  } catch {
    // Gizli pencerede saklanamayabilir; bu oturumda yine çalışır.
  }
  translate();
  listeners.forEach((listener) => listener());
}
