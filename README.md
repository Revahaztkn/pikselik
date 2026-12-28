# Pikselik

**Dene: https://revahaztkn.github.io/pikselik/**

Kamerayı, videoyu, ekranı ve fotoğrafları tarayıcıda canlı eriten uygulama (datamosh).
Görüntü kullanıcının cihazında işlenir; sunucuya hiçbir şey yüklenmez.

Sayfalar: **Ana sayfa** (`index.html`), **Stüdyo** (`studio.html`), **Canlı** (`live.html`). Türkçe, İngilizce, Rusça, Arapça ve Japonca.

## Stüdyo

Video ya da fotoğraf ekle; hazır olunca zaman çizelgesine girer. Klip seçip başlangıç ve bitiş karesini,
efektini ve önceki klibi eritip eritmeyeceğini ayarla. İstersen müzik ekle, sonra MP4 ya da GIF oluştur.

- Efektler: Uzat, Akıt, Ters hareket, Parazit; her klipte ayrıca renk kayması ve ters renk
- Hazır efektler: Rüya, Çöküş, Müzik klibi (klibi yarım saniyelik parçalara böler)
- "Klipleri vuruşa göre kes" seçilen sesin ilk 90 saniyesindeki vuruşları bulup çizelgeyi yeniden kurar
- Proje, dosyalarıyla birlikte tarayıcının IndexedDB deposuna kendiliğinden kaydolur; Ctrl+Z ve Ctrl+Y çalışır
- Ses: klipler kendi sesiyle gelir, her klibin ve müziğin sesi ayrı kısılır. Uzat sesi yavaşlatır, Ters hareket tersten çalar
- Proje aynı anda tek sekmede kaydedilir
- GIF: 10 kare/sn, uzun kenar 480 piksel, en çok 15 saniye, sessiz

## Canlı tuşları

Harfler Türkçe arayüz içindir; diğer dillerde sırasıyla S, F, B, N, W, O, I, C, P, U, M, R olur.

| Tuş | Ne yapar |
|---|---|
| U Uzat | Her hareketi Şiddet kadar tekrarlar |
| A Akıt | Son hareketi sürdürür |
| K Kopar | Resmi dondurur, bırakınca yeni hareket eski resmi sürükler |
| P Parazit | Hareketleri rastgele atar ve karıştırır |
| G Geri sar | Son bir saniyeyi sondan başa oynatır |
| E Renk kayması | Kırmızı ve maviyi Şiddet kadar ayırır |
| S Ters renk | Renkleri tersine çevirir |
| T Temizle | Resmi yeniler, açık efektleri kapatır |
| F Fotoğraf | Seçilen fotoğrafı ekrana basar, hareketle erir |
| Ç Fırça | Yalnızca boyanan yer erir |
| M Ritim | Müziğin vuruşunda efektleri tetikler |
| R Kaydet | Kaydı başlatır ve bitirir |

Basılı tutunca bırakana kadar sürer, kısa dokunuş açık bırakır.

## Geliştirme

    npm install
    npm run dev            # http://localhost:5199
    npm test               # motor testleri
    npm run build          # dist/ klasörünü üretir
    npm run test:tarayici  # derlemeyi gerçek Chrome'da dener

## Yayınlama

`main` dalına her yükleme testleri çalıştırır ve siteyi GitHub Pages'e koyar (`.github/workflows/yayinla.yml`).

## Sunucuya kurma

`npm run build` sonrası `dist/` klasörünün içindekileri sunucuda bir klasöre koy. Arka uç yoktur.
**HTTPS şarttır**, yoksa tarayıcı kamerayı açmaz. Örnek nginx:

    server {
        listen 443 ssl;
        server_name pikselik.ornek.com;
        # ssl_certificate satırlarını certbot ekler
        root /var/www/pikselik;
        location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
        location / { try_files $uri /index.html; add_header Cache-Control "no-cache"; }
    }


## Yapı

- `src/mosher.ts` hangi paketin çözücüye gideceğine karar verir (efektlerin kendisi)
- `src/h264.ts` tekrarlanan ve atılan paketleri yeniden numaralar, çözücü düşmez
- `src/engine.ts` kare al, kodla, boz, çöz, çiz döngüsü
- `src/looks.ts` renk efektleri, `src/brush.ts` fırça maskesi, `src/presets.ts` canlı hazır efektler, `src/gif.ts` GIF
- `src/audio.ts`, `src/beat.ts` ses hattı ve vuruş algılama
- `src/recorder.ts` kayıt; `src/demo.ts` açılış sahneleri; `src/live.ts` canlı arayüz
- `src/studio/plan.ts` zaman çizelgesini çözücü adımlarına çevirir
- `src/studio/media.ts` içe aktarma, `player.ts` önizleme, `export.ts` MP4 ve GIF çıktısı, `main.ts` arayüz
- `src/studio/mix.ts` klip seslerini ve müziği karıştırır, `reverse.ts` ters kopya, `beats.ts` vuruş bulma, `arrange.ts` vuruşa dizme, `history.ts` geri alma, `store.ts` kaydetme
- `src/i18n.ts` Türkçe ve İngilizce metinler, `src/diller/` diğer diller, `src/config.ts` GitHub adresi, `src/shell.ts` ortak menü
- `tools/ornek-uret.mjs` ana sayfadaki örnek videoları uygulamanın kendi motoruyla üretir

Video okuma ve yazma: Mediabunny (MPL-2.0). GIF: gifenc (MIT). Yazı tipleri: Climate Crisis ve Schibsted Grotesk (SIL Open Font License). Lisans metinleri `public/lisanslar.txt` dosyasında.
