# Sohbet Okulu — Claude Analiz Neon Edition (`NE 1.1.0`)

`claude-edition/docs/` altındaki mimari analiz (`00_ANALIZ.md`), hedef mimari (`01_MIMARI.md`), "Sakin Kâğıt" tasarım sistemi (`02_TASARIM_SISTEMI.md`) ve 5 fazlı yol haritası (`03_YOL_HARITASI.md`) temel alınarak sıfır-build yerel ES modülleriyle inşa edilmiş **tam özellikli Neon Edition (`NE 1.1.0`)** uygulamasıdır.

> **İzolasyon Garantisi:** Kök dizindeki orijinal uygulama (`v4.9.2`), `eklenti/` ve `claude-edition/` klasörü hiç değiştirilmeden korunur. Tüm Neon Edition dosyaları `claude-analiz-neon-edition/` altında yaşar.

---

## Nasıl Çalıştırılır?

Tarayıcı güvenlik kuralları gereği yerel ES modülleri (`<script type="module">`) `http://` üzerinden yüklenir. Sıfır-bağımlılık PowerShell sunucusunu başlatın:

```powershell
powershell -ExecutionPolicy Bypass -File 'claude-analiz-neon-edition\tools\sunucu.ps1'
```

Ardından tarayıcıda **`http://localhost:5577/`** adresini açın.

Doğrulama ve sürüm araçları:
- Bütünlük denetimi: `powershell -ExecutionPolicy Bypass -File 'claude-analiz-neon-edition\tools\ne_kontrol.ps1'`
- Sürüm eşitleme: `powershell -ExecutionPolicy Bypass -File 'claude-analiz-neon-edition\tools\ne_surum.ps1' -Version 1.0.1`

---

## Faz 1–5 (`NE 1.0.0`) ile Teslim Edilenler

1. **Çekirdek Mimari & Varlık Bazlı IDB (`NE 0.1.0`):**
   - Tek giriş noktası `src/main.js`, tek sürüm kaynağı `src/version.js`, sıfır satır içi `on*=` (`src/core/actions.js` kök delegasyonu).
   - `SohbetOkuluNeonIDB` (`folders`, `notes`, `blocks`, `assets`, `settings`, `outbox`, `meta`), Base-62 kesirli sıralama (`ids.js`), 100 adımlı ters işlemli `op-log` (`commands.js`), birleşik Pointer + `Alt+↑/↓` sürükle-bırak (`drag.js`), tek-kart editör (`session.js`), tembel KaTeX (`katex-lazy.js`) ve salt-okunur legacy göçü (`migrate-legacy.js`).
   - 8 tema + tek aktif Google Font yükleyicisi (`shell.js`) ve `ne-` izole PWA `sw.js`.
2. **Çalışma Araçları & Arama İşçisi (`NE 0.2.0`):**
   - Çoklu pin/vurgu süzgeci, `🚩` çalışma parkuru + `%` ilerleme + odak modu (`study.js`).
   - `TreeWalker` metin seçim çubuğu (`B/I/U`, fosforlu kalem, `fx`, satır içi pin/öncül/görsel), KaTeX-güvenli `✂️` kart bölme, çoklu öncül/yan not dizileri, çoklu kart seçimi + alt toplu işlem çubuğu + pano/not taşıma (`transfer.js`), hızlı not havuzu.
   - `workers/search.worker.js` Türkçe katlamalı ters dizin (`Ctrl+K`) ve geçici vurguyu kaydetmeyen canlı `1/N` not içi arama (`Ctrl+F`).
3. **İçe/Dışa Aktarma, Medya & A4 Baskı (`NE 0.3.0`):**
   - `workers/image.worker.js` beyaz zeminli ~55 KB JPEG sıkıştırma, fotoğraf kırpıcı, lightbox, `tr-TR` canlı dikte / offline ses kaydı.
   - Akıllı `Ctrl+V` yapıştırma ve tembel `.md`, `.jsonl`, `.docx`, `.pdf`, `.pptx`, `.epub`, `.html` (`#sohbetOkuluStandaloneData` dahil), `.csv`/`.tsv`, `.ipynb`, `.json` aktarıcıları.
   - Tek kaynaklı `standalone.js` HTML çıktısı, iç içe klasörlü ZIP/JSON yedekleme, canlı A4 sayfa kılavuzları ve tablo düzenleyici.
4. **Bulut v2 (`NE 0.4.0`):**
   - Aynı kökenli Google Auth paylaşımıyla izole `users/{uid}/ne_*` Firestore alt koleksiyonları (`firebase-client.js`), kalıcı `outbox` kuyruğu, LWW + `deletedAt` mezar taşı uzlaşımı, `isSeed` + `collapsedLocal` koruması, içerik-adresli parçalı `ne_assets`, tarihli `ne_snapshots`, sahip `ne_trash` ve Security Rules tanılama paneli.
5. **Köprü, Mobil Bookmarklet, Canlı Denetim & Geçiş Değerlendirmesi (`NE 1.0.0`):**
   - `src/features/importers/incoming-bridge.js`: Chrome eklentisi ve mobil bookmarklet için `?incoming=1` -> `STUDIO_READY` -> `IMPORT_NOTE` köprüsü.
   - `src/features/importers/bookmarklet-ui.js`: Canlı/yerel URL seçicili mobil bookmarklet üretici ve köprü simülatörü.
   - `src/features/diagnostics/perf-panel.js`: Açılış, FCP, 200 kart, tuş gecikmesi ve ağ izolasyonu tanılama paneli.
   - Ayrıntılı ölçümler ve geçiş stratejisi: [docs/GECIS_DEGERLENDIRMESI.md](./docs/GECIS_DEGERLENDIRMESI.md) · Günlük: [docs/NE_GUNLUK.md](./docs/NE_GUNLUK.md).
