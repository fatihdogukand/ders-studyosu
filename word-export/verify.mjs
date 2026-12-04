/**
 * Automated Self-Verification Suite for Word Stüdyosu (Zero-Trace OMML)
 * Runs identically in Browser ESM (Chromium/Edge headless) and Node.js ESM.
 * Verifies all 12 mandatory test cases (8 baseline + 4 Word Studio / Audit / DEFLATE .docx / Dual-Edition UI).
 */

import { getJSZipConstructor, MiniJSZip } from './vendor/zip-esm.js';
import { applyProfile, DEFAULT_CONFIG } from './config.js';
import { sanitizeText, htmlToStructuredMarkdown, scanRawTextArtifacts } from './sanitizer.js';
import { extractNumbers, humanizeText } from './humanizer.js';
import { processTextForWord, exportTextToDocx } from './pipeline.js';
import { runPreFlightAudit } from './audit-gate.js';
import { auditDocxBuffer, fixDocxBuffer } from './docx-auditor.js';

/**
 * Strict XML well-formedness validator.
 */
export function assertWellFormedXml(xmlStr, filename) {
  if (typeof xmlStr !== 'string' || !xmlStr.trim()) {
    throw new Error(`${filename}: Boş XML içeriği`);
  }

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error(`${filename}: DOMParser XML hatası -> ${parseErr.textContent.slice(0, 260)}`);
    }
    return doc;
  }

  let s = xmlStr.trim();
  if (s.startsWith('<?xml')) {
    const endDecl = s.indexOf('?>');
    if (endDecl === -1) throw new Error(`${filename}: Kapanmamış XML bildirimi`);
    s = s.slice(endDecl + 2).trim();
  }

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

function uint8ToBase64(uint8) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(uint8).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < uint8.length; i++) bin += String.fromCharCode(uint8[i]);
  return btoa(bin);
}

function base64ToUint8(b64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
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

/**
 * Build a synthetic realistic DEFLATE-compressed .docx if none supplied externally.
 */
async function buildSyntheticDeflateDocx() {
  const zip = new MiniJSZip();
  zip.file('[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
    '</Types>'
  );
  zip.file('_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>'
  );
  zip.file('word/_rels/document.xml.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '</Relationships>'
  );
  zip.file('word/header1.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Lab Raporu — Üstbilgi\u00A02026</w:t></w:r></w:p>' +
    '</w:hdr>'
  );
  zip.file('word/media/pixel.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]));
  zip.file('word/document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' +
    '<w:body>' +
    '<w:p><w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:i/><w:color w:val="1E40AF"/></w:rPr><w:t>These values\u200B\u200Bare 8.5\u00A0mL and 2.485 × 10⁻² Darcy (R² = 0.9939) in H₂O at 25 °C — “alıntı” — 10^-2.</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Tablo\u00A0değeri: cm³ ve “test”</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:p><m:oMath><m:r><m:t>a × b − c</m:t></m:r></m:oMath></w:p>' +
    '<w:sectPr/>' +
    '</w:body></w:document>'
  );
  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function runAllVerifications({
  includeUiTest = false,
  expectedEdition = null,
  deflateDocxBase64 = null
} = {}) {
  const results = [];
  let sampleDocxBase64 = '';
  let fixedDocxBase64 = '';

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
    assert(res.stats.inlineOmmlCount >= 1, 'Kopuk Q\\n/\\nA formülü satır içi OMML olarak onarılmalıydı!');
    const enRes = humanizeText('Çap (diameter) ve küçük hatalar (minor errors) — sonuç.', { emDashMode: 'comma', stripBasicEnParens: true });
    assert(!enRes.text.includes('(diameter)') && !enRes.text.includes('(minor errors)') && !enRes.text.includes('—'), `EN parantez/virgül modu hatası: ${enRes.text}`);
    const katexMd = htmlToStructuredMarkdown('<p>Denge sabiti <span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">K_c</annotation></semantics></math></span><span class="katex-html">Kc</span></span> değeridir.</p>');
    assert(katexMd.includes('$K_c$') && !katexMd.includes('Kc'), `KaTeX HTML çıkarımında ikiz metin kaldı: ${katexMd}`);
    const bareRes = await exportTextToDocx('Oran \\frac{Q}{A}, gradyan \\Delta P / L ve katsayı 2.485 \\times 10^{-2}.', DEFAULT_CONFIG);
    assert(bareRes.documentXml.includes('<m:f>') && bareRes.documentXml.includes('<w:vertAlign w:val="superscript"/>'), 'Ayraçsız çıplak LaTeX onarımı başarısız!');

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

    sampleDocxBase64 = uint8ToBase64(res.uint8);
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

  // TEST 9 — Paste & Convert + Deep Sanitizer
  await runTest(9, 'Paste & Convert + Deep Sanitizer (Zero-Trace EN)', async () => {
    const rawPaste = 'These values\u200B\u200Bare 7.4, 8.5\u00A0and 9.6 mL. 24.85 mD (2.485 × 10⁻² Darcy, R² = 0.9939). H₂O at 25 °C — measured — 10^-2.';
    const scan = scanRawTextArtifacts(rawPaste);
    assert(scan.invisibleCount === 2, `2 gizli U+200B bekleniyordu, bulunan: ${scan.invisibleCount}`);
    assert(scan.specialSpaces === 1, `1 özel boşluk bekleniyordu, bulunan: ${scan.specialSpaces}`);
    assert(scan.unicodeSups >= 3 && scan.unicodeSubs >= 1, `Unicode üs/alt yakalanmadı`);
    assert(scan.longDashes === 2, `2 uzun tire bekleniyordu, bulunan: ${scan.longDashes}`);

    const cfg = applyProfile('zero_trace_en', DEFAULT_CONFIG);
    const res = await exportTextToDocx(rawPaste, cfg);
    assert(res.audit.passed, `Pre-Flight Audit geçmeliydi! Bulgular: ${JSON.stringify(res.audit.findings)}`);

    const xmlText = extractDocXmlText(res.documentXml);
    assert(!/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/.test(xmlText), 'XML içinde görünmez karakter kaldı!');
    assert(!/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/.test(xmlText), 'XML içinde özel boşluk kaldı!');
    assert(!/[\u00B2\u00B3\u00B9\u2070-\u209F]/.test(xmlText), 'XML içinde ham Unicode üs/alt kaldı!');
    assert(!/[\u2014\u2013\u2012\u2015\u2212]/.test(xmlText), 'XML içinde uzun tire/eksi kaldı!');
    assert(!xmlText.includes('×'), 'plain_x modunda XML içinde × kalmamalı!');
    assert(xmlText.includes('25 °C'), `Derece işareti (° U+00B0) korunmalıydı: ${xmlText}`);
    assert(xmlText.includes('2.485 x 10'), `plain_x çarpı dönüşümü eksik: ${xmlText}`);

    // Verify native Word superscripts (10⁻², R², 10^-2) and subscript (H₂O)
    const sups = res.documentXml.match(/<w:vertAlign w:val="superscript"\/>/g) || [];
    const subs = res.documentXml.match(/<w:vertAlign w:val="subscript"\/>/g) || [];
    assert(sups.length >= 3, `En az 3 Word superscript (10^-2, R^2, 10^-2) bekleniyordu, bulunan: ${sups.length}`);
    assert(subs.length >= 1, `En az 1 Word subscript (H2O) bekleniyordu, bulunan: ${subs.length}`);

    // Verify clipboard HTML output too
    const htmlAudit = runPreFlightAudit({ html: res.clipboardHtml, config: cfg });
    assert(htmlAudit.passed, `Pano HTML denetimi başarısız: ${JSON.stringify(htmlAudit.findings)}`);
    assert(res.clipboardHtml.includes('<sup>-2</sup>') && res.clipboardHtml.includes('<sup>2</sup>'), 'HTML <sup> eksik!');
    assert(res.clipboardHtml.includes('<sub>2</sub>'), 'HTML <sub> eksik!');
    assert(res.clipboardHtml.includes('25 °C'), 'HTML içinde ° korunmadı!');
    assert(!res.clipboardHtml.includes('×'), 'plain_x modunda HTML içinde × kalmamalı!');

    return `0 gizli/boşluk/Unicode üs/tire/×, ° korundu, ${sups.length} Word sup + ${subs.length} sub + temiz pano HTML doğrulandı`;
  });

  // TEST 10 — Pre-Flight Audit Gate
  await runTest(10, 'Pre-Flight Audit Gate (Kirli + Temiz XML/HTML)', async () => {
    const pollutedXml =
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>' +
      '<w:p><w:r><w:t>Test\u200Bword\u00A0here 10⁻² H₂O — “quote”… 2 × 3 − 1 at 25 °C</w:t></w:r></w:p>' +
      '<w:p><m:oMath><m:r><m:t>x × y − z</m:t></m:r></m:oMath></w:p>' +
      '</w:body></w:document>';

    const dirtyAudit = runPreFlightAudit({
      documentXml: pollutedXml,
      config: { timesMode: 'plain_x', emDashMode: 'smart', normalizePunctuation: true }
    });
    assert(!dirtyAudit.passed, 'Kirli XML passed=false dönmeliydi!');
    assert(dirtyAudit.counts.invisible === 1, `invisible=1 bekleniyordu: ${dirtyAudit.counts.invisible}`);
    assert(dirtyAudit.counts.specialSpace === 1, `specialSpace=1 bekleniyordu: ${dirtyAudit.counts.specialSpace}`);
    assert(dirtyAudit.counts.unicodeScript === 3, `unicodeScript=3 (⁻, ², ₂) bekleniyordu, ° sayılmamalı: ${dirtyAudit.counts.unicodeScript}`);
    assert(dirtyAudit.counts.longDash === 1, `longDash=1 bekleniyordu: ${dirtyAudit.counts.longDash}`);
    assert(dirtyAudit.counts.unicodeMinus === 1, `unicodeMinus=1 (<m:oMath> dışı) bekleniyordu: ${dirtyAudit.counts.unicodeMinus}`);
    assert(dirtyAudit.counts.smartPunct === 3, `smartPunct=3 (“,”,…) bekleniyordu: ${dirtyAudit.counts.smartPunct}`);
    assert(dirtyAudit.counts.timesSign === 1, `timesSign=1 (<m:oMath> dışı) bekleniyordu: ${dirtyAudit.counts.timesSign}`);

    const codes = new Set(dirtyAudit.findings.map(f => f.codePoint));
    for (const expectedCode of ['U+200B', 'U+00A0', 'U+207B', 'U+00B2', 'U+2082', 'U+2014', 'U+201C', 'U+2026', 'U+00D7', 'U+2212']) {
      assert(codes.has(expectedCode), `Audit bulgularında ${expectedCode} kodu eksik!`);
    }
    assert(!codes.has('U+00B0'), 'Derece işareti U+00B0 yanlışlıkla ihlal sayıldı!');

    // Polluted HTML with <annotation> leak
    const leakHtmlAudit = runPreFlightAudit({
      html: '<p>Temiz</p><math><semantics><mi>x</mi><annotation>x</annotation></semantics></math>',
      config: { timesMode: 'plain_x' }
    });
    assert(!leakHtmlAudit.passed && leakHtmlAudit.counts.annotationLeak === 1, '<annotation> sızıntısı yakalanmadı!');

    // Clean output
    const cleanXml =
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>' +
      '<w:p><w:r><w:t>Clean text at 25 °C with 2 x 3 - 1.</w:t></w:r></w:p>' +
      '<w:p><m:oMath><m:r><m:t>x × y − z</m:t></m:r></m:oMath></w:p>' +
      '</w:body></w:document>';
    const cleanAudit = runPreFlightAudit({
      documentXml: cleanXml,
      config: { timesMode: 'plain_x', emDashMode: 'smart', normalizePunctuation: true }
    });
    assert(cleanAudit.passed && cleanAudit.totalIssues === 0, `Temiz XML passed=true dönmeliydi: ${JSON.stringify(cleanAudit.findings)}`);

    return `Kirli XML (${dirtyAudit.totalIssues} bulgu, tüm U+XXXX kodları, <m:oMath> hariç), <annotation> sızıntısı ve temiz çıktı (0 bulgu) doğrulandı`;
  });

  // TEST 11 — Gerçek DEFLATE .docx Audit & Auto-Fix (Stil + Denklem Koruma)
  await runTest(11, 'Gerçek DEFLATE .docx Audit & Cerrahi Auto-Fix', async () => {
    const inputBytes = deflateDocxBase64
      ? base64ToUint8(deflateDocxBase64)
      : await buildSyntheticDeflateDocx();

    const auditOpts = {
      fileName: 'sentetik-deflate.docx',
      emDashMode: 'smart',
      timesMode: 'plain_x',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true
    };

    const before = await auditDocxBuffer(inputBytes, auditOpts);
    assert(!before.passed && before.totalIssues >= 10, `Sentetik kirli .docx tüm sorunları raporlamalıydı, bulunan: ${before.totalIssues}`);
    assert(before.counts.invisible >= 2, `Gizli karakter sayısı yetersiz: ${before.counts.invisible}`);
    assert(before.counts.specialSpace >= 2, `Özel boşluk sayısı yetersiz: ${before.counts.specialSpace}`);
    assert(before.counts.unicodeScript >= 4, `Unicode üs/alt sayısı yetersiz: ${before.counts.unicodeScript}`);
    assert(before.counts.longDash >= 2, `Uzun tire sayısı yetersiz: ${before.counts.longDash}`);
    assert(before.counts.smartPunct >= 2, `Akıllı tırnak sayısı yetersiz: ${before.counts.smartPunct}`);
    assert(before.counts.timesSign >= 1, `× çarpı sayısı yetersiz: ${before.counts.timesSign}`);
    assert(before.mathCount >= 1, `Mevcut <m:oMath> sayılmadı!`);
    assert(before.findings.some(f => /Üstbilgi/i.test(f.location)), 'word/header1.xml bulgusu konumda raporlanmadı!');
    assert(before.findings.some(f => /Tablo/i.test(f.location)), 'Tablo bulgusu konumda raporlanmadı!');

    const fixed = await fixDocxBuffer(inputBytes, auditOpts);
    assert(fixed.afterAudit.passed && fixed.afterAudit.totalIssues === 0,
      `Onarım sonrası 0 ihlal bekleniyordu, kalan: ${fixed.afterAudit.totalIssues} -> ${JSON.stringify(fixed.afterAudit.findings)}`
    );

    // Reopen repaired .docx and check XML well-formedness, styles, table, header, <m:oMath>, xml:space="preserve", and untouched media
    const reopened = await MiniJSZip.loadAsync(fixed.uint8);
    const fixedDocXml = await reopened.file('word/document.xml').async('string');
    const fixedHdrXml = await reopened.file('word/header1.xml').async('string');
    assertWellFormedXml(fixedDocXml, 'fixed word/document.xml');
    assertWellFormedXml(fixedHdrXml, 'fixed word/header1.xml');

    assert(fixedDocXml.includes('<w:tbl>'), 'Tablo (<w:tbl>) korunmadı!');
    assert(fixedDocXml.includes('<m:oMath><m:r><m:t>a × b − c</m:t></m:r></m:oMath>'), 'Mevcut <m:oMath> denklemi bozuldu!');
    assert(fixedDocXml.includes('25 °C'), 'Derece (°) işareti bozuldu!');
    assert(fixedDocXml.includes('xml:space="preserve"'), 'Boşluklu <w:t> düğümlerinde xml:space="preserve" eksik!');
    // Cloned <w:rPr> check: Georgia + bold + italic + color 1E40AF + vertAlign superscript/subscript
    assert(
      /<w:rPr><w:rFonts w:ascii="Georgia"[^>]*\/><w:b\/><w:i\/><w:color w:val="1E40AF"\/><w:vertAlign w:val="superscript"\/><\/w:rPr><w:t[^>]*>-2<\/w:t>/.test(fixedDocXml),
      'Bölünen üs simge run\'ında orijinal <w:rPr> (Georgia/b/i/color) klonlanmadı!'
    );
    assert(
      /<w:rPr><w:rFonts w:ascii="Georgia"[^>]*\/><w:b\/><w:i\/><w:color w:val="1E40AF"\/><w:vertAlign w:val="subscript"\/><\/w:rPr><w:t[^>]*>2<\/w:t>/.test(fixedDocXml),
      'Bölünen alt simge run\'ında orijinal <w:rPr> (Georgia/b/i/color) klonlanmadı!'
    );
    assert(!fixedHdrXml.includes('—') && !fixedHdrXml.includes('\u00A0'), 'word/header1.xml temizlenmedi!');

    // Verify untouched binary media preserved byte-for-byte
    const origZip = await MiniJSZip.loadAsync(inputBytes);
    const origMedia = await origZip.file('word/media/pixel.png').async('uint8array');
    const fixedMedia = await reopened.file('word/media/pixel.png').async('uint8array');
    assert(origMedia.length === fixedMedia.length && origMedia.every((b, idx) => b === fixedMedia[idx]), 'word/media/pixel.png bayt bazında korunmadı!');

    fixedDocxBase64 = uint8ToBase64(fixed.uint8);
    return `DEFLATE .docx denetlendi (${before.totalIssues} bulgu -> 0 kaldı), stil/tablo/üstbilgi/<m:oMath>/medya eksiksiz korundu`;
  });

  // TEST 8 & TEST 12 — Tarayıcı / Çift Sürüm 3 Sekmeli UI Kontrolü
  if (includeUiTest) {
    await runTest(8, 'Tarayıcı / UI Modal & Saf MathML Önizleme Kontrolü', async () => {
      assert(typeof window !== 'undefined' && typeof document !== 'undefined', 'Tarayıcı ortamı yok');
      const openFn = typeof window.__wordExportOpen === 'function' ? window.__wordExportOpen : window.openWordExportModal;
      assert(typeof openFn === 'function', 'openWordExportModal tanımlı değil');

      openFn({ tab: 'paste', edition: expectedEdition || undefined });
      const modal = document.getElementById('wordExportModal');
      assert(modal && modal.classList.contains('open'), '#wordExportModal açılmadı!');

      const demoBtn = modal.querySelector('#weLoadDemoBtn');
      assert(demoBtn, '#weLoadDemoBtn bulunamadı');
      demoBtn.click();

      const preview = modal.querySelector('#wePreviewArea');
      const statsBar = modal.querySelector('#weStatsBar');
      const gateBanner = modal.querySelector('#wsAuditGateBanner');
      assert(preview && preview.innerHTML.includes('<math'), 'Önizleme alanında MathML render edilmedi!');
      assert(!/<annotation\b/i.test(preview.innerHTML), 'Önizleme MathML içinde yasaklı <annotation> var!');
      assert(statsBar && statsBar.textContent.includes('Sayısal doğrulama: Tam'), `Sayısal doğrulama rozeti bekleniyordu: ${statsBar?.textContent}`);
      assert(gateBanner && gateBanner.classList.contains('pass'), `Pre-Flight Audit geçer rozeti bekleniyordu: ${gateBanner?.textContent}`);

      modal.querySelector('#weTabNote').click();
      assert(modal.querySelector('#weActiveNoteTitle').textContent.trim().length > 0, 'Aktif not başlığı yüklenmedi');

      modal.querySelector('#weCloseBtn').click();
      assert(!modal.classList.contains('open'), '#wordExportModal kapanmadı!');
      return 'Modal açıldı, demo metni + Pre-Flight Audit + saf MathML önizleme hatasız çalıştı';
    });

    await runTest(12, 'Çift Sürüm 3 Sekmeli Word Stüdyosu UI Bütünlüğü', async () => {
      const openFn = typeof window.__wordExportOpen === 'function' ? window.__wordExportOpen : window.openWordExportModal;
      assert(typeof openFn === 'function', 'openWordExportModal tanımlı değil');

      openFn({ tab: 'note', edition: expectedEdition || undefined });
      const modal = document.getElementById('wordExportModal');
      assert(modal && modal.classList.contains('open'), 'Modal açılmadı');

      const detectedEd = modal.getAttribute('data-ws-edition');
      if (expectedEdition) {
        assert(detectedEd === expectedEdition, `Beklenen sürüm '${expectedEdition}', algılanan '${detectedEd}'`);
      }

      // Check all 3 tabs exist and switch cleanly
      const tabNote = modal.querySelector('#weTabNote');
      const tabPaste = modal.querySelector('#weTabPaste');
      const tabAudit = modal.querySelector('#weTabAudit');
      assert(tabNote && tabPaste && tabAudit, '3 sekmeden biri eksik!');

      // Tab 2: Paste & Convert + instant paste detection banner
      tabPaste.click();
      assert(modal.querySelector('#weSourcePasteBox').style.display !== 'none', 'Sekme 2 görünür olmadı');
      const pasteInput = modal.querySelector('#wePasteInput');
      pasteInput.value = 'Values\u200B\u200Bare 2.485 × 10⁻² — R² = 0.9939.';
      pasteInput.dispatchEvent(new Event('input', { bubbles: true }));

      // Quick lang toggle EN / TR
      modal.querySelector('#wsLangEn').click();
      assert(modal.querySelector('#wsLangEn').classList.contains('active'), 'EN dil geçişi aktif olmadı');
      modal.querySelector('#wsLangTr').click();
      assert(modal.querySelector('#wsLangTr').classList.contains('active'), 'TR dil geçişi aktif olmadı');

      // Tab 3: Word Denetle (.docx)
      tabAudit.click();
      assert(modal.querySelector('#wsAuditWorkspace').style.display !== 'none', 'Sekme 3 (.docx Denetle) görünür olmadı');
      assert(modal.querySelector('#wsDocxDropzone') && modal.querySelector('#wsFixAndDownloadBtn'), 'Sekme 3 bileşenleri eksik');

      // Close cleanly
      modal.querySelector('#weCloseBtn').click();
      assert(!modal.classList.contains('open'), 'Modal kapanmadı');

      return `Sürüm '${detectedEd}' içinde 3 sekme (Not Aktar, Paste & Convert, Word Denetle) 0 hata ile doğrulandı`;
    });
  }

  const allPassed = results.every(r => r.passed);
  return { allPassed, results, sampleDocxBase64, fixedDocxBase64 };
}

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
