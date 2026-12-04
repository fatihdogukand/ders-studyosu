/**
 * Automated Self-Verification Suite for Humanize Word & Scientific Equation (OMML) Module
 * Runs identically in Node.js ESM (`node word-export/verify.mjs`) and Browser ESM.
 * Verifies all 8 mandatory test cases with real XML parsing and ZIP reopening.
 */

import { getJSZipConstructor } from './vendor/zip-esm.js';
import { applyProfile, DEFAULT_CONFIG } from './config.js';
import { sanitizeText, htmlToStructuredMarkdown } from './sanitizer.js';
import { extractNumbers, humanizeText } from './humanizer.js';
import { processTextForWord, exportTextToDocx } from './pipeline.js';

/**
 * Strict XML well-formedness validator.
 * Uses native DOMParser('application/xml') in browser environments, and a strict
 * tag-stack + entity-escape parser in Node.js where DOMParser is not built-in.
 */
export function assertWellFormedXml(xmlStr, filename) {
  if (typeof xmlStr !== 'string' || !xmlStr.trim()) {
    throw new Error(`${filename}: Boş XML içeriği`);
  }

  // 1) Native DOMParser check (Chromium / Browser)
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error(`${filename}: DOMParser XML hatası -> ${parseErr.textContent.slice(0, 260)}`);
    }
    return doc;
  }

  // 2) Strict pure-JS XML well-formedness verifier (Node.js fallback)
  let s = xmlStr.trim();
  if (s.startsWith('<?xml')) {
    const endDecl = s.indexOf('?>');
    if (endDecl === -1) throw new Error(`${filename}: Kapanmamış XML bildirimi`);
    s = s.slice(endDecl + 2).trim();
  }

  // Check for unescaped ampersands
  const badAmp = s.match(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/);
  if (badAmp) {
    throw new Error(`${filename}: Kaçışsız "&" karakteri tespit edildi`);
  }

  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z_][\w:.-]*)((?:\s+[a-zA-Z_][\w:.-]*="[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let cursor = 0;
  let m;
  while ((m = tagRe.exec(s)) !== null) {
    if (m.index !== cursor) {
      throw new Error(`${filename}: Geçersiz XML sözdizimi pozisyon ${cursor}: "${s.slice(cursor, cursor + 40)}"`);
    }
    cursor = tagRe.lastIndex;
    if (m[5] !== undefined) {
      if (m[5].includes('>')) {
        throw new Error(`${filename}: Metin düğümünde kaçışsız ">" tespit edildi`);
      }
      continue;
    }
    const [, isClose, tagName, , isSelfClose] = m;
    if (isClose) {
      const top = stack.pop();
      if (top !== tagName) {
        throw new Error(`${filename}: Kapanış etiketi uyuşmazlığı: </${tagName}> (beklenen </${top}>)`);
      }
    } else if (!isSelfClose) {
      stack.push(tagName);
    }
  }
  if (cursor !== s.length) {
    throw new Error(`${filename}: XML sonunda işlenmemiş artık metin: "${s.slice(cursor, cursor + 40)}"`);
  }
  if (stack.length !== 0) {
    throw new Error(`${filename}: Kapanmamış XML etiketleri: ${stack.join(', ')}`);
  }
  return null;
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

/**
 * Extract visible text paragraph-by-paragraph from <w:t> and <m:t> nodes in word/document.xml
 */
function extractDocXmlText(docXml) {
  const decode = (s) => s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

  const paraChunks = docXml.split(/<\/w:p>/);
  const lines = [];
  for (const chunk of paraChunks) {
    const parts = [];
    const re = /<(?:w|m):t(?:\s+[^>]*)?>([\s\S]*?)<\/(?:w|m):t>/g;
    let m;
    while ((m = re.exec(chunk)) !== null) {
      parts.push(decode(m[1]));
    }
    if (parts.length) lines.push(parts.join(''));
  }
  return lines.join('\n');
}

export async function runAllVerifications({ includeUiTest = false } = {}) {
  const results = [];
  let sampleDocxBase64 = '';

  async function runTest(id, name, fn) {
    try {
      const detail = await fn();
      results.push({ id, name, passed: true, detail: detail || 'OK' });
    } catch (err) {
      results.push({ id, name, passed: false, error: err?.message || String(err) });
    }
  }

  // TEST 1 — Birim İndirgeme
  await runTest(1, 'Birim İndirgeme (PLAIN_UNIT)', async () => {
    const input = 'Çekirdek çapı $3.84\\text{ cm}$, sıcaklık $25\\ ^\\circ\\text{C}$, geçirgenlik $24.85\\text{ mD}$, viskozite $0.891\\text{ cP}$ ve verim $100\\%$ ölçüldü.';
    const res = await exportTextToDocx(input, DEFAULT_CONFIG);
    assert(!res.documentXml.includes('<m:oMath'), 'Birim ifadelerinde <m:oMath> oluşmamalı!');
    const extracted = extractDocXmlText(res.documentXml);
    assert(extracted.includes('3.84 cm'), `3.84 cm bulunamadı: ${extracted}`);
    assert(extracted.includes('25 °C'), `25 °C bulunamadı: ${extracted}`);
    assert(extracted.includes('24.85 mD'), `24.85 mD bulunamadı: ${extracted}`);
    assert(extracted.includes('0.891 cP'), `0.891 cP bulunamadı: ${extracted}`);
    assert(extracted.includes('100%'), `100% bulunamadı: ${extracted}`);
    assert(res.stats.unitsFlattened >= 5, `En az 5 birim indirgenmeliydi, bulunan: ${res.stats.unitsFlattened}`);
    return `${res.stats.unitsFlattened} birim düz <w:t> metnine indirildi, 0 <m:oMath>`;
  });

  // TEST 2 — Word Üst Simge
  await runTest(2, 'Word Üst Simge (Bilimsel Gösterim & Katsayı)', async () => {
    const input = 'Eşdeğer katsayı $2.485 \\times 10^{-2}$ ve korelasyon $R^2 = 0.9939$ olarak hesaplandı.';
    const res = await exportTextToDocx(input, DEFAULT_CONFIG);
    assert(!res.documentXml.includes('<m:oMath'), 'Bilimsel üst simge ifadelerinde <m:oMath> oluşmamalı!');
    const supMatches = res.documentXml.match(/<w:vertAlign w:val="superscript"\/>/g) || [];
    assert(supMatches.length >= 2, `En az 2 <w:vertAlign w:val="superscript"/> bekleniyordu, bulunan: ${supMatches.length}`);
    const extracted = extractDocXmlText(res.documentXml);
    assert(extracted.includes('2.485 × 10') && extracted.includes('-2'), `2.485 × 10^-2 metni eksik: ${extracted}`);
    assert(extracted.includes('R') && extracted.includes('0.9939'), `R^2 = 0.9939 metni eksik: ${extracted}`);
    // Symmetric check: when plainSciNotation is OFF (sade_not profile), sci notation becomes INLINE_OMML
    const sadeRes = await exportTextToDocx(input, applyProfile('sade_not', DEFAULT_CONFIG));
    assert(sadeRes.documentXml.includes('<m:oMath>'), 'plainSciNotation=false iken bilimsel gösterim <m:oMath> olmalıydı');
    return `${supMatches.length} adet native Word superscript üretildi, 0 <m:oMath> (+ sade_not ters yön doğrulandı)`;
  });

  // TEST 3 — Satır İçi OMML
  await runTest(3, 'Satır İçi OMML (<m:oMath> & Saf MathML)', async () => {
    const input = 'Akış hızı $Q/A$, basınç gradyanı $\\Delta P / L$ ve mutlak geçirgenlik $k_{abs}$ hesaplandı.';
    const res = await exportTextToDocx(input, DEFAULT_CONFIG);
    const oMathMatches = res.documentXml.match(/<m:oMath>/g) || [];
    assert(oMathMatches.length === 3, `3 adet satır içi <m:oMath> bekleniyordu, bulunan: ${oMathMatches.length}`);
    assert(res.documentXml.includes('<m:sSub>'), '$k_{abs}$ için <m:sSub> düğümü bulunamadı');
    assert(res.documentXml.includes('Δ'), '\\Delta karakteri OMML çıktısında bulunamadı');
    assert(res.clipboardHtml.includes('<math xmlns="http://www.w3.org/1998/Math/MathML"'), 'Panoya kopyalama HTML çıktısında MathML yok');
    assert(!/<annotation\b/i.test(res.clipboardHtml), 'Clipboard MathML içinde yasaklı <annotation> bulundu!');
    return `${oMathMatches.length} adet geçerli satır içi <m:oMath> + saf MathML`;
  });

  // TEST 4 — Blok OMML
  await runTest(4, 'Blok OMML (<m:oMathPara> & <m:f> Kesir)', async () => {
    const input = '$$k = \\frac{Q \\cdot \\mu \\cdot L}{A \\cdot \\Delta P}$$';
    const labCfg = applyProfile('muhendislik_lab', DEFAULT_CONFIG);
    const res = await exportTextToDocx(input, labCfg);
    assert(res.documentXml.includes('<m:oMathPara>'), '<m:oMathPara> düğümü bulunamadı!');
    assert(res.documentXml.includes('<m:f>'), '<m:f> kesir düğümü bulunamadı!');
    assert(res.documentXml.includes('<m:num>') && res.documentXml.includes('<m:den>'), '<m:num>/<m:den> eksik!');
    assert(res.documentXml.includes('(1)'), 'Mühendislik profili denklem numarası (1) bulunamadı!');
    assert(res.documentXml.includes('μ') && res.documentXml.includes('Δ'), 'Yunan harfleri (μ, Δ) eksik!');
    return '<m:oMathPara>, <m:f>, <m:num>/<m:den> ve (1) numarası doğrulandı';
  });

  // TEST 5 — Humanize & Çöp Temizliği (+ Bozuk LaTeX Güvenliği)
  await runTest(5, 'Humanize, Çöp Temizliği & Hata Toleransı', async () => {
    const input = 'Küçük\u200B hatalar — çevresel\u00A0etkiler — nedeniyle gözlemlenmiştir. EXP4 Lab Manual MS.pdf + 4 [1, 2]\n\nDeney 2020–2025 aralığında tamamlanmıştır…\n\nKopuk formül:\nQ\n/\nA\n\nBozuk formül testi: $\\frac{a}{$';
    const res = processTextForWord(input, DEFAULT_CONFIG);
    assert(!res.plainText.includes('—'), `Çıktıda uzun tire (—) kalmış: ${res.plainText}`);
    assert(!res.plainText.includes('EXP4 Lab Manual MS.pdf'), `PDF kaynak rozeti silinmemiş: ${res.plainText}`);
    assert(!res.plainText.includes('+ 4'), `"+ 4" kaynak eki silinmemiş: ${res.plainText}`);
    assert(!res.plainText.includes('[1, 2]'), `"[1, 2]" alıntı etiketi silinmemiş: ${res.plainText}`);
    assert(!res.plainText.includes('\u200B'), 'Görünmez karakter (\\u200B) silinmemiş!');
    assert(res.plainText.includes('2020-2025'), 'Kısa tire aralığı normalize edilmemiş!');
    assert(res.plainText.includes('...'), 'Üç nokta (…) standartlaştırılmamış!');
    assert(res.stats.emDashesCleaned >= 2, `En az 2 uzun tire temizlenmeliydi: ${res.stats.emDashesCleaned}`);
    assert(res.warnings.length >= 1, 'Bozuk LaTeX ($\\frac{a}{$) uyarı listesine eklenmeliydi!');
    // Also verify broken Q\n/\nA was repaired to inline OMML
    assert(res.stats.inlineOmmlCount >= 1, 'Kopuk Q\\n/\\nA formülü satır içi OMML olarak onarılmalıydı!');
    // Symmetric check: stripBasicEnParens & emDash modes & KaTeX HTML extraction
    const enRes = humanizeText('Çap (diameter) ve küçük hatalar (minor errors) — sonuç.', { emDashMode: 'comma', stripBasicEnParens: true });
    assert(!enRes.text.includes('(diameter)') && !enRes.text.includes('(minor errors)') && !enRes.text.includes('—'), `EN parantez/virgül modu hatası: ${enRes.text}`);
    const katexMd = htmlToStructuredMarkdown('<p>Denge sabiti <span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">K_c</annotation></semantics></math></span><span class="katex-html">Kc</span></span> değeridir.</p>');
    assert(katexMd.includes('$K_c$') && !katexMd.includes('Kc'), `KaTeX HTML çıkarımında ikiz metin kaldı: ${katexMd}`);
    // Bare undelimited LaTeX repair check
    const bareRes = await exportTextToDocx('Oran \\frac{Q}{A}, gradyan \\Delta P / L ve katsayı 2.485 \\times 10^{-2}.', DEFAULT_CONFIG);
    assert(bareRes.documentXml.includes('<m:f>') && bareRes.documentXml.includes('<w:vertAlign w:val="superscript"/>'), 'Ayraçsız çıplak LaTeX onarımı başarısız!');

    // Exhaustive AI Dash Stress Test (—, ―, ‒, ⸺, ⸻, spaced –, spaced --, prose −, &mdash;, no-space, triple, EOL, \text{})
    const dashTorture = [
      'İlk cümle — ara açıklama — ve ikinci — üçüncü — devamı.',
      'Horizontal bar ― test ― cümlesi ve figür tire ‒ deneme.',
      'Çift em ⸺ ve üçlü em ⸻ tireleri ile bitişik—tire.',
      'Boşluklu kısa tire – ara söz – devamı ve 2020–2025 aralığı.',
      'Çift kısa tire -- açıklama ve eksi − prose ve &mdash; entity.',
      'Satır sonu —',
      '— Satır başı madde',
      'Kısa Başlık — detay açıklaması ve $x_{\\text{hata — etki}}$'
    ].join('\n');
    const dashDoc = await exportTextToDocx(dashTorture, DEFAULT_CONFIG);
    assert(dashDoc.stats.remainingLongDashes === 0, `Uzun tire sızıntısı! Kalan: ${dashDoc.stats.remainingLongDashes} -> ${dashDoc.plainText}`);
    const dashXmlText = extractDocXmlText(dashDoc.documentXml);
    assert(!/[\u2014\u2015\u2012\u2E3A\u2E3B\uFE58]/.test(dashXmlText), `document.xml içinde uzun tire kaldı: ${dashXmlText}`);
    assert(!/(?<!\d)[ \t]+–[ \t]+(?!\d)/.test(dashXmlText), `document.xml içinde boşluklu en-dash kaldı: ${dashXmlText}`);
    assert(dashXmlText.includes('2020-2025'), 'Sayısal aralık 2020-2025 korunmalıydı');

    return `${res.stats.emDashesCleaned} + ${dashDoc.stats.emDashesCleaned} uzun tire (0 kaldı), tüm AI tire türevleri, bozuk formül & KaTeX doğrulandı`;
  });

  // TEST 6 — Gerçek .docx ve XML Geçerliliği
  await runTest(6, 'Gerçek .docx Üretimi, ZIP Açma & XML Geçerliliği', async () => {
    const richDoc = [
      '# Başlık 1: Geçirgenlik & Akış Analizi',
      '## Alt Başlık 2: Deney Düzeneği (< 30°C & "Standart")',
      '### Detay 3: Formüller',
      '',
      'Normal metin **kalın**, *italik*, `kod_parçası`, 10<sup>-2</sup> ve H<sub>2</sub>O içerir. Oran $Q/A$, $\\Delta P / L$ ve eşitsizlik $a < b \\text{ & } c > d$.',
      '',
      '$$k = \\frac{Q \\cdot \\mu \\cdot L}{A \\cdot \\Delta P}$$',
      '',
      '- **Madde 1:** Birinci gözlem $3.84\\text{ cm}$',
      '- **Madde 2:** İkinci gözlem $25\\ ^\\circ\\text{C}$',
      '',
      '1. İlk adım',
      '2. İkinci adım',
      '',
      '> Darcy yasası laminer akışta geçerlidir.',
      '',
      '```',
      'k = (Q * mu * L) / (A * dP) # & < > testi',
      '```',
      '',
      '| Parametre | Değer | Birim |',
      '| --- | --- | --- |',
      '| Çap | 3.84 | cm |',
      '| Viskozite | 0.891 | cP |'
    ].join('\n');

    const res = await exportTextToDocx(richDoc, applyProfile('akademik_tr', DEFAULT_CONFIG));
    assert(res.uint8 instanceof Uint8Array && res.uint8.length > 500, 'Geçerli .docx byte dizisi üretilemedi');

    // Reopen with JSZip / MiniJSZip
    const ZipCtor = getJSZipConstructor();
    const reopened = await ZipCtor.loadAsync(res.uint8);

    const requiredParts = [
      '[Content_Types].xml',
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/document.xml',
      'word/styles.xml',
      'word/numbering.xml'
    ];

    for (const part of requiredParts) {
      const entry = reopened.file(part);
      assert(entry, `Eksik OOXML parçası: ${part}`);
      const xmlText = await entry.async('string');
      assertWellFormedXml(xmlText, part);
    }

    const docXml = await reopened.file('word/document.xml').async('string');
    assert(
      docXml.includes('xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"'),
      'word/document.xml içinde xmlns:m namespace tanımı eksik!'
    );
    assert(docXml.includes('<w:lang w:val="tr-TR"/>'), 'tr-TR dil etiketi eksik!');
    assert(docXml.includes('w:val="Heading1"') && docXml.includes('w:val="Heading2"') && docXml.includes('w:val="Heading3"'), 'H1-H3 Word stilleri eksik!');
    assert(docXml.includes('<w:tbl>'), '3 çizgili akademik tablo (<w:tbl>) eksik!');
    assert(docXml.includes('<w:numId w:val="1"/>') && docXml.includes('<w:numId w:val="2"/>'), 'Madde/numaralı liste bağları eksik!');

    // Store base64 for external .NET ZipArchive/XmlDocument double-check if desired
    let bin = '';
    for (let i = 0; i < res.uint8.length; i++) bin += String.fromCharCode(res.uint8[i]);
    sampleDocxBase64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(res.uint8).toString('base64');

    return `${res.uint8.length} byte .docx üretildi, ${requiredParts.length}/6 OOXML parçası XML parser ile doğrulandı`;
  });

  // TEST 7 — Sayısal Bütünlük
  await runTest(7, 'Sayısal Bütünlük (14 Deneysel Değer Kilidi)', async () => {
    const expectedNumbers = [
      '3.84', '7.50', '2.88', '3.31', '3.80',
      '7.4', '8.5', '9.6', '25', '0.891',
      '24.85', '0.9939', '24.89', '0.16'
    ];
    const labInput = [
      '# Deneysel Veriler',
      'Çekirdek çapı $3.84\\text{ cm}$ ve uzunluğu $7.50\\text{ cm}$ olarak ölçüldü.',
      'Sıcaklık $25\\ ^\\circ\\text{C}$ ve viskozite $0.891\\text{ cP}$ alındı.',
      '',
      '| Debi (mL/s) | Basınç (atm) |',
      '| --- | --- |',
      '| 2.88 | 7.4 |',
      '| 3.31 | 8.5 |',
      '| 3.80 | 9.6 |',
      '',
      'Sonuçta $R^2 = 0.9939$, deneysel geçirgenlik $24.85\\text{ mD}$, referans değer $24.89\\text{ mD}$ ve bağıl hata $0.16\\%$ bulundu.'
    ].join('\n');

    const res = await exportTextToDocx(labInput, DEFAULT_CONFIG);
    assert(res.numericCheck.ok, `Sayısal doğrulama başarısız! Eksik: ${res.numericCheck.missing.join(', ')}`);

    const docText = extractDocXmlText(res.documentXml);
    const docNums = extractNumbers(docText);
    const plainNums = extractNumbers(res.plainText);

    for (const num of expectedNumbers) {
      assert(plainNums.includes(num), `plainText içinde "${num}" kayboldu!`);
      assert(docNums.includes(num), `word/document.xml içinde "${num}" kayboldu!`);
    }
    return `${expectedNumbers.length}/${expectedNumbers.length} deneysel sayı hem plainText hem document.xml içinde eksiksiz korundu`;
  });

  // TEST 8 — Tarayıcı / UI Kontrolü (runs in real browser DOM when includeUiTest = true)
  if (includeUiTest) {
    await runTest(8, 'Tarayıcı / UI Modal & Konsol Hatası Kontrolü', async () => {
      assert(typeof window !== 'undefined' && typeof document !== 'undefined', 'Tarayıcı ortamı yok');
      assert(typeof window.openWordExportModal === 'function', 'window.openWordExportModal tanımlı değil');

      window.openWordExportModal({ tab: 'paste' });
      const modal = document.getElementById('wordExportModal');
      assert(modal && modal.classList.contains('open'), '#wordExportModal açılmadı!');

      // Load demo text via real button click
      const demoBtn = modal.querySelector('#weLoadDemoBtn');
      assert(demoBtn, '#weLoadDemoBtn bulunamadı');
      demoBtn.click();

      const preview = modal.querySelector('#wePreviewArea');
      const statsBar = modal.querySelector('#weStatsBar');
      assert(preview && preview.innerHTML.includes('<math'), 'Önizleme alanında MathML render edilmedi!');
      assert(!/<annotation\b/i.test(preview.innerHTML), 'Önizleme MathML içinde yasaklı <annotation> var!');
      assert(statsBar && statsBar.textContent.includes('Sayısal doğrulama: Tam'), `Sayısal doğrulama rozeti bekleniyordu: ${statsBar?.textContent}`);

      // Switch back to note tab to verify active note extraction works without error
      modal.querySelector('#weTabNote').click();
      assert(modal.querySelector('#weActiveNoteTitle').textContent.trim().length > 0, 'Aktif not başlığı yüklenmedi');

      // Close modal cleanly
      modal.querySelector('#weCloseBtn').click();
      assert(!modal.classList.contains('open'), '#wordExportModal kapanmadı!');

      return 'Modal açıldı, demo metni işlendi, saf MathML önizleme ve not sekmesi hatasız çalıştı';
    });
  }

  const allPassed = results.every(r => r.passed);
  return { allPassed, results, sampleDocxBase64 };
}

// Auto-run if executed directly under Node.js (`node word-export/verify.mjs`)
const isNodeDirect = typeof process !== 'undefined' && Array.isArray(process.argv) && process.argv[1] && process.argv[1].endsWith('verify.mjs');
if (isNodeDirect) {
  runAllVerifications({ includeUiTest: false }).then(({ allPassed, results }) => {
    for (const r of results) {
      const tag = r.passed ? 'PASS' : 'FAIL';
      console.log(`[${tag}] Test ${r.id} - ${r.name}: ${r.passed ? r.detail : r.error}`);
    }
    if (!allPassed) {
      process.exitCode = 1;
    }
  });
}
