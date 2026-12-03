# Sohbet Okulu — Neon Edition (`NE 1.1.0`) Geçiş Değerlendirmesi

Bu belge, `claude-edition/docs/` altındaki mimari tasarım, 5 fazlı yol haritası ve **`NE 1.1.0` tam özellik denkliği güncellemesi** sonrasında **Neon Edition (`NE 1.1.0`)** ile orijinal **`v4.9.2`** sürümünün canlı tarayıcı ölçümlerini, özellik karşılaştırmasını, GitHub Pages alt yol dağıtım kontrol listesini ve aşamalı geçiş seçeneklerini özetler.

---

## 1. Canlı Tarayıcı Denetimi & Performans Ölçümleri

Test ortamı: `http://localhost:5577/` (`tools/sunucu.ps1`, Chromium canlı tarayıcı oturumu, 47 HTTP 200 ağ isteği).

| Ölçüt | Hedef Bütçe | Ölçülen Değer (`NE 1.0.0`) | Durum |
| --- | --- | --- | --- |
| **Açılış (Boot `boot()`)** | `< 500 ms` | **39.5 ms** | ✅ Geçti |
| **DOMContentLoaded** | `< 1000 ms` | **282.6 ms** | ✅ Geçti |
| **First Contentful Paint (FCP)** | `< 1000 ms` | **172 ms** | ✅ Geçti |
| **200 Kart Açılışı (Senkron DOM + İlk Kare)** | `< 150 ms` | **6–8 ms** çizim · **71.7–77.6 ms** ilk kare boyama · **26.7 ms** IDB | ✅ Geçti |
| **Tek-Kart Düzenleme Tuş Gecikmesi (10 kare)** | `< 16 ms` | Ortanca **6.9 ms** · En yüksek **8.4 ms** | ✅ Geçti |
| **JS Bellek Kullanımı (Heap)** | Makul aralık | **13.3 MB** açılış · **18.3 MB** 200 kart + test sonrası | ✅ Geçti |
| **Web Worker Arama (`search.worker.js`)** | `< 50 ms` | `gauss` sorgusu için **12** kart eşleşmesi **0.4 ms** | ✅ Geçti |
| **Açılış Ağ İzolasyonu** | 0 ağır CDN SDK | `0` harici SDK (`gstatic`, `JSZip`, `pdf.js`, `mammoth` açılışta yüklenmedi) | ✅ Geçti |
| **Mobil Düzen (`390×844`, `midnight`)** | Yatay taşma yok | İçerik genişliği **390 px**, alt `.mobile-nav` görünür (`390×58`) | ✅ Geçti |
| **Köprü & Bookmarklet Simülasyonu** | Çalışan aktarım | `Termodinamik 1. Yasa` — 2 kart, **3** KaTeX formülü + `Undo` doğrulandı | ✅ Geçti |
| **Konsol / Ağ Hataları** | `0` hata | **0** konsol hatası, **0** başarısız istek | ✅ Geçti |

> **Not:** İlk açılış denetiminde `perf-panel.js` içindeki ağ tarama düzenli ifadesi yerel 3 KB `src/data/sync/firebase-client.js` sarmalayıcısını `/firebase/` sözcüğüyle eşleştirmiş (`0` harici `gstatic.com/firebasejs` isteği olmasına rağmen); düzenli ifade harici SDK desenlerini hedefleyecek şekilde düzeltilmiştir.

---

## 2. Özellik Denkliği Karşılaştırması (`v4.9.2` vs `NE 1.1.0`)

| Alan | Orijinal (`v4.9.2`) | Neon Edition (`NE 1.1.0`) | Not |
| --- | --- | --- | --- |
| **Modül & Build** | Klasik `<script defer>` kümesi | Yerel ES Modülleri (`63` JS, `5` CSS, build'siz) | Sıfır ek araç |
| **Yerel Depolama** | `localStorage` + tam JSON IDB (`SohbetOkuluMasterIDB`) | Varlık bazlı IDB (`SohbetOkuluNeonIDB`, 7 store) + kesirli sıra | Ana iş parçacığında tam `JSON.stringify` yok |
| **Geri Al / İleri Al** | Tam DB anlık kopyalı `pushUndo` | Ters işlemli (`op-log`) 100 adımlı `Undo/Redo` | Tek-kart / toplu işlem atomik |
| **Editör & KaTeX** | Toplu render | Tek-kart `editSession` + `IntersectionObserver` tembel KaTeX + aşamalı çizim | 200 kart `<80 ms` |
| **Çalışma Araçları** | Çoklu pin, vurgu süzgeci, `🚩` parkur, odak, `Ctrl+F`, `Ctrl+K`, özet, sayaç, saatlik tema | Tamamlandı + `workers/search.worker.js` + `Aa` görünüm + Spotlight + `⏱/🍅` sayaç + Vurgu Özeti | `mark.hl-*` ve `.ne-hl` tam uyumlu |
| **Seçim, Bölme & Yan Notlar** | Seçim çubuğu, `✂️`, çoklu öncül/yan not, toplu seçim, hızlı havuz | Tamamlandı + `Ctrl+Shift+Enter` anlık bölme + ⚡ Seri Makas Modu + zengin görselli/dikte öncül-yan not + sağ kenar rail | Tümü `op-log` ile geri alınabilir |
| **İçe / Dışa Aktarma & Medya** | Akıllı `Ctrl+V`, `.md/.jsonl/.docx/.pdf/.pptx/.epub/.html/.csv/.ipynb`, `~55 KB` JPEG, kırpma, dikte/ses, slayt, A4, tablo, bağımsız HTML, ZIP | Tamamlandı + WakeLock/hedefli dikte + IDB çevrimdışı ses kurtarma + Slayt Okuyucu (`📽`) + tek klasör ZIP + `standalone.js` | `JSZip`/`pdf.js`/`mammoth` açılışta yüklenmez |
| **Bulut Eşitleme** | `users/{uid}/data` tekil/not belgeleri | İzole `users/{uid}/ne_*` alt koleksiyonları + kalıcı `outbox` + LWW/mezar + içerik-adresli `ne_assets` + `ne_snapshots` + sahip `ne_trash` | Orijinal `v4.9.2` bulut verisine dokunmaz |
| **Eklenti & Bookmarklet Köprüsü** | `?incoming=1` -> `STUDIO_READY` -> `IMPORT_NOTE` | Tam protokol uyumlu `incoming-bridge.js` + `bookmarklet-ui.js` | `eklenti/export.js` değişikliği olmadan hazır |

---

## 3. GitHub Pages Alt Yol Dağıtım Kontrol Listesi (`/ders-studyosu/claude-analiz-neon-edition/`)

1. **Göreli Yollar:** `index.html`, `manifest.webmanifest` (`start_url: "./"`, `scope: "./"`), `sw.js` (`CORE_ASSETS` `./` önekli) ve `src/` içe aktarmalarının tamamı görelidir. `image-compress.js` ve `search-engine.js` içindeki Web Worker yolları `new URL('../../../workers/...', import.meta.url)` ile alt yol uyumlu hale getirilmiştir.
2. **Service Worker İzolasyonu:** `sw.js` yalnızca `ne-v1.1.0` önbellek adını kullanır ve `url.href.startsWith(self.registration.scope)` kontrolüyle kök `v4.9.2` Service Worker önbelleğine müdahale etmez.
3. **Aynı Kökenli Google Auth:** `https://fatihdogukand.github.io` altında `v4.9.2` ile aynı Firebase yapılandırması ve varsayılan uygulama örneği kullanıldığı için mevcut Google oturumu paylaşılır; veriler ayrı `users/{uid}/ne_*` koleksiyonlarında tutulur.
4. **Firestore Kuralları Doğrulaması:** Gerçek cihazda Bulut v2 açıldığında `permission-denied` görülürse, Firebase Console → Firestore Rules içinde `users/{uid}/{document=**}` veya `ne_*` alt koleksiyonlarının izinli olduğundan emin olun (Cloud v2 modalı kopyalanabilir kural şablonunu sunar).

---

## 4. Aşamalı Geçiş Önerisi (3 Seçenek)

1. **Aşama A — Paralel Önizleme (Önerilen İlk Adım):** Mevcut kök `v4.9.2` yayını aynen kalır. `claude-analiz-neon-edition/` GitHub Pages üzerinde `/ders-studyosu/claude-analiz-neon-edition/` adresinden açılır; "Eski Veriyi İçe Aktar (Salt-okunur)" ve Bulut v2 gerçek PC/iPad/telefon üzerinde yan yana denenir.
2. **Aşama B — Eklenti & Bookmarklet Yönlendirmesi:** Neon Edition içinde üretilen mobil bookmarklet kullanılır; istenirse `eklenti/export.js` içindeki `STUDIO_URL` kullanıcı onayıyla Neon Edition alt yoluna geçirilebilir.
3. **Aşama C — Tam Ana Sürüm Geçişi:** Gerçek cihazlarda (Safari iOS/iPadOS dikte, A4 baskı ve canlı Bulut v2 eşitleme dahil) tam doğrulama onaylandıktan sonra ayrı bir geçiş planıyla kök dizin devri kararlaştırılır.
