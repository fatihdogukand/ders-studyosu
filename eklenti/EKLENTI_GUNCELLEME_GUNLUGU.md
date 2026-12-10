# Sohbet Okulu — Chrome Eklentisi Geliştirme ve Güncelleme Günlüğü

## Eklenti Kapsamı ve Bağlantı Kuralları
* **Hedef Platformlar:** Gemini (`gemini.google.com`), NotebookLM (`notebook.google.com` / `notebooklm.google.com`) (ek olarak ChatGPT ve Claude sohbet sayfaları)
* **Ana Uygulama Köprüsü:** Sohbet Okulu (`https://fatihdogukand.github.io/ders-studyosu/?incoming=1&tid=...`) ile `STUDIO_READY` ve `IMPORT_NOTE` mesajlaşması; yerel veri ve bulut senkronizasyonuyla uyumlu çıktı üretimi
* **İçerik ve Boyut Kuralları:** KaTeX formülleri (`+ mhchem`), tablolar, listeler ve `A–E` şıkları bozulmamalı; dev Base64 gömme yapılmamalı; sohbet başlığı ve tarihle (`Konu_Basligi_YYYY-AA-GG.html`) dosya adı üretilmeli

---

## Güncelleme Kayıtları

### [Kayıt 7 — Ayrı Soru/Cevap Kartı Ayrıştırması (`v4.9.4`)] — 2026-12-10
* **Tarih / Sürüm:** 2026-12-10 · Eklenti `v4.9.4`
* **Bileşik Kapsayıcı Ayrıştırma (`eklenti/export.js`, `eklenti/manifest.json`):** Gemini ve diğer AI sohbetlerinde `.conversation-container` vb. üst kapsayıcıların tüm mesajları tek dev kartta birleştirmesini önlemek için `expandCompositeTurns()` ve `[data-test-id="user-query"|"model-response"]` seçicileri eklendi; `IMPORT_NOTE` yüküne bireysel `cards` dizisi eklenerek her kullanıcı sorusu ve AI cevabının ayrı çalışma kartı olarak aktarılması sağlandı.

### [Kayıt 6 — Tek Ana Hedef URL Sabitlemesi (`v4.9.3`)] — 2026-12-10
* **Tarih / Sürüm:** 2026-12-10 · Eklenti `v4.9.3`
* **Tek Hedef Sadeleştirme (`eklenti/export.js`, `eklenti/manifest.json`):** Üst çubuktaki **⚡ Neon / 📘 Klasik** çift hedef seçicisi ve `localStorage` hedef anahtarı kaldırıldı; tüm aktarımlar doğrudan ana Sohbet Okulu adresine (`https://fatihdogukand.github.io/ders-studyosu/`) sabitlendi.

### [Kayıt 5 — Akıllı Görsel Yakalama, CORS Köprüsü ve Sıkıştırılmış JPEG Data URL Aktarımı (`v4.9.2`)] — 2026-12-10
* **Tarih / Sürüm:** 2026-12-10 · Eklenti `v4.9.2`
* **Akıllı Görsel Tespiti & Shadow DOM (`eklenti/export.js`):** Avatar, profil fotoğrafı, buton ikonu ve `48x48 px`'ten küçük UI görselleri elendi; mesaj içindeki `img[src]`, `googleusercontent.com`, `blob:`, `data:image` ve açık `shadowRoot` içi gerçek içerik görselleri (tıklanabilir buton içine sarılı Gemini görselleri dahil) kurtarılarak yakalandı.
* **İndirme ve Hafif JPEG Sıkıştırma (`eklenti/export.js`, `eklenti/background.js`, `eklenti/manifest.json`):** `blob:` ve aynı kökenli görseller sayfa içi `canvas` ile beyaz zeminli, en fazla `1400px` genişlikli JPEG (`quality ~0.78`, hedef `~80–120 KB`) Data URL'e dönüştürüldü; CORS nedeniyle canvas'ı kirleten (`tainted`) `googleusercontent.com` görselleri `chrome.runtime.sendMessage` -> `background.js` (`fetch(url, { credentials: 'include' })`) köprüsüyle çekilip aynı sıkıştırmadan geçirildi. `manifest.json` içine `https://*.googleusercontent.com/*` ve `https://lh3.googleusercontent.com/*` `host_permissions` eklendi.
* **Hata Toleransı & Durum Geri Bildirimi:** Tekil görsel indirilemezse aktarım kesilmeden yalnız o görsel atlanıp uyarı loglanır; işlem sırasında eklenti çubuğunda `Görseller işleniyor X/Y...` ilerlemesi gösterilir ve açılır pencere engelleyicisine takılmadan `STUDIO_READY` el sıkışması korunur.

### [Kayıt 4 — ChatGPT Paylaşılan/Yeni DOM (`/s/t_...`, `.markdown`/`.prose`, `main` fallback) Desteği (`v4.9.1`)] — 2026-12-05
* **Tarih / Sürüm:** 2026-12-05 · Eklenti `v4.9.1`
* **Seçici Genişletmesi (`eklenti/export.js`):** `chatgpt.com/s/t_...` paylaşılan sohbet/rapor sayfaları ve `data-message-author-role` / `article` içermeyen yeni ChatGPT görünümleri için `[data-turn]`, `[data-message-id]`, `.user-message-bubble-color / .markdown / .prose`, `main section` ve `main` güvenli fallback zinciri eklendi; `nav/header/footer/aside/form/[contenteditable]` alanları temizlendi.

### [Kayıt 3 — Güçlendirilmiş ChatGPT Sohbet Yakalama & Temizliği (`v4.9.0`)] — 2026-12-05
* **Tarih / Sürüm:** 2026-12-05 · Eklenti `v4.9.0`
* **ChatGPT DOM & Temizlik (`eklenti/export.js`, `eklenti/background.js`, `eklenti/manifest.json`):**
  * `www.chatgpt.com` alan adı izinli listeye eklendi; `[data-message-author-role="user|assistant"]` ve `article[data-testid^="conversation-turn-"]` seçicileriyle `tool`/`system` gürültüsü dışlandı.
  * ChatGPT ekran okuyucu başlıkları (`.sr-only` — "You said:" / "ChatGPT said:"), web arama atıf hapları (`webpage-citation-pill`, PUA `\uE200..\uE201`), `<pre>` dil başlık çubukları ve avatar ikonları temizlendi.
  * `findScrollContainer` önce gerçek iç scroll kapsayıcısını bulacak şekilde iyileştirildi; `ChatGPT - ...` ve `... | ChatGPT` başlık kalıpları ile `article` fallback'inde kullanıcı/asistan rol tespiti düzeltildi.

### [Kayıt 2 — Neon Edition Hedef Desteği (`⚡ Neon` / `📘 Klasik`) & Claude Seçici Güncellemesi] — 2026-12-04
* **Tarih / Sürüm:** 2026-12-04 · Eklenti `v4.7.0`
* **Neon Edition Uyumluluğu (`eklenti/export.js`, `eklenti/manifest.json`):**
  * Sabit `STUDIO_URL` yerine çift hedefli `STUDIO_TARGETS` eklendi: **⚡ Neon** (`https://fatihdogukand.github.io/ders-studyosu/claude-analiz-neon-edition/`, varsayılan) ve **📘 Klasik** (`https://fatihdogukand.github.io/ders-studyosu/`).
  * Yüzen eklenti çubuğunun üst kısmına `⚡ Neon` / `📘 Klasik` hedef anahtarı eklendi; tercih `localStorage` (`sohbet_okulu_ext_target`) içinde saklanır ve gönderme butonu etiketi seçili hedefe göre güncellenir.
  * `claude.ai` için güncel `[data-testid="user-message"]` ve `.font-claude-response` yedek seçicileri eklendi.

### [Kayıt 0 — İlk Eklenti Logu Oluşturuldu] — 2026-11-25
* **Durum:** Eklenti dosyaları proje içindeki `eklenti/` klasörüne alındı ve yeni `index.html` sürümüyle uyumlu hale getirme süreci başlatıldı.
* **Çözülecek Öncelikli Sorunlar:**
  * Uzun sohbetlerde yalnızca son ~10 mesajın çekilmesi
  * "Stüdyoya Gönder" / aktarım butonunun alakasız sohbet göndermesi
  * Seçili/istenen mesajların şablonu bozmadan nota aktarılması veya indirilmesi
  * Eklenti arayüzünün ve işlevselliğinin Sohbet Okulu tasarımı ve altyapısıyla eşitlenmesi

### [Kayıt 1 — Sohbet Okulu v4.6.0 Tam Uyumluluk, Uzun Sohbet Yakalama & Seçili Mesaj Aktarımı] — 2026-11-25
* **Tarih / Sürüm:** 2026-11-25 · Eklenti `v4.6.0`
* **manifest.json / background.js Değişiklikleri:**
  * `eklenti/manifest.json`: Eklenti adı `"Sohbet Okulu — Sohbet Yakalayıcı"`, sürüm `"4.6.0"` olarak güncellendi; `eklenti/icons/` altına hafif PNG ikonlar (`icon16.png`, `icon48.png`, `icon128.png` — toplam ~3.2 KB, dev Base64 yok) eklendi.
  * `eklenti/background.js`: Eksik olan `notebooklm.google.com` alanı (ve ek olarak `chatgpt.com`, `chat.openai.com`, `claude.ai`) izin listesine eklendi; desteklenmeyen sayfalarda sessiz kalmak yerine kısa süreli `!` rozet uyarısı eklendi.
* **Mesaj Yakalama, Seçim ve Aktarım Düzeltmeleri (`eklenti/export.js`):**
  * **10 Mesaj Sınırı Çözümü:** Sayfayı yalnızca enjeksiyon anında statik okumak yerine canlı `getTurnElements()` + `findScrollContainer()` tabanlı `📜 Tümünü Yükle` motoru kuruldu. Önce yukarı kaydırılarak lazy-loaded eski mesajlar yüklenir, ardından yukarıdan aşağıya taranıp `cachedCards` / `cachedKeySet` içinde sırayla biriktirilerek DOM sanallaştırması olan uzun sohbetlerde dahi mesaj kaybı önlenir (ve kullanıcının önceki kaydırma konumu geri yüklenir).
  * **Alakasız Sohbet Gönderme Sorununun Çözümü:** Tek sayfa uygulama (SPA) geçişlerinde eski çubuğun önceki sohbeti tutmasını önlemek için `boundUrl` takibi (`ensureFreshRoute()`) eklendi; URL değiştiğinde eski önbellek/seçimler sıfırlanıp güncel sohbet yeniden taranır. `postMessage` aktarımında her tıklamaya özel `tid` (`?incoming=1&tid=...`), `e.source === studioWin` ve `e.origin === 'https://fatihdogukand.github.io'` doğrulaması ile tek kullanımlık dinleyici temizliği uygulandı. `studioHtml` artık `<div class="card user|ai"><div class="content">...</div></div>` yapısında gönderildiği için `index.html` tüm soru-cevap turlarını tek karta ezmeden ayrı ders kartlarına böler.
  * **Seçili Mesaj Aktarımı ve İndirme:** Yüzen panele `☑️ Mesaj Seç` modu ve `🎯 Son Mesaj` kısayolu eklendi. Sayfa DOM'unun içine ekstra buton enjekte etmeden (yalnızca dış çerçeve `outline` vurgusuyla) seçilen mesajlar `📩 Nota Ekle (K)` (`target: 'active'`) ile doğrudan aktif nota eklenebilir veya `📥 Seçileni İndir (K)` (`_Secili.html`) olarak indirilebilir.
* **Arayüz, Logo ve Bağımsız `.html` Uyumluluğu:**
  * Yüzen panel Sohbet Okulu Orman Stüdyo (`#143528` / `#1e563f` / `#d9e89c`) renklerine, hafif satır içi SVG defter logosuna ve küçültülebilir (`▾`/`▴`) cam efektli tasarıma geçirildi.
  * Bağımsız indirilen `Konu_Basligi_YYYY-AA-GG.html` dosyalarına `mhchem.min.js`, `\(...\)` / `\[...\]` KaTeX sınırları, `Orman Stüdyo` varsayılan teması ve masaüstü `width`/stil taşmalarını engelleyen özellik temizliği eklendi; `.card` / `.content` ayrımı sayesinde indirilen dosya `index.html` içine tekrar aktarıldığında araç çubuğu ve kart üstü butonları not gövdesine sızmaz.
* **Kalan Notlar ve Doğrulama:**
  * Statik sözdizimi/JSON doğrulamaları yapıldı; canlı tarayıcı testi için `chrome://extensions` üzerinden eklenti yenilenip Gemini ve NotebookLM sekmelerinde uçtan uca test edilmelidir.
