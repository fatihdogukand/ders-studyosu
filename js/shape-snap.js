/* ==========================================================================
   SOHBET OKULU — FAZ 2B: SAF GEOMETRİ HOLD-TO-SNAP & PARAMETRİK ∑ YAPI MOTORU
   Harici kütüphanesiz, normal el yazısına dokunmayan ~400ms bekletme tanıyıcı
   ========================================================================== */
(function () {
  'use strict';

  const DEFAULT_SNAP_CATEGORIES = {
    line: true,
    arrow: true,
    rect: true,
    triangle: true,
    ellipse: true,
    axes: true,
    mathExperimental: false
  };

  const MATH_STAMP_LIST = [
    { sym: 'matrix_bracket', label: '[ ] Matris', short: '[ ]', w: 190, h: 136 },
    { sym: 'curly_brace', label: '{ } Süslü', short: '{ }', w: 190, h: 136 },
    { sym: 'paren_pair', label: '( ) Parantez', short: '( )', w: 180, h: 136 },
    { sym: 'sqrt', label: '√ Karekök', short: '√', w: 190, h: 78 },
    { sym: 'fraction', label: '── Kesir', short: 'a/b', w: 190, h: 24 },
    { sym: 'coord_axes', label: '┼ X-Y Ekseni', short: '┼', w: 230, h: 185 }
  ];

  const SOLID3D_STYLES = [
    { id: 'dashed', label: 'Kesikli İskelet', short: 'Kesikli' },
    { id: 'wire', label: 'Tam İskelet', short: 'Tam' },
    { id: 'shaded', label: 'Taralı 3B', short: 'Taralı' }
  ];

  const SOLID3D_LIST = [
    { sh: 'cube', label: 'Küp', w: 156, h: 156 },
    { sh: 'prism', label: 'Dikdörtgen Prizma', w: 214, h: 144 },
    { sh: 'cylinder', label: 'Silindir', w: 142, h: 188 },
    { sh: 'cone', label: 'Koni', w: 152, h: 188 },
    { sh: 'sphere', label: 'Küre', w: 164, h: 164 },
    { sh: 'sq_pyramid', label: 'Kare Piramit', w: 176, h: 180 },
    { sh: 'tri_pyramid', label: 'Üçgen Piramit', w: 170, h: 176 }
  ];

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function dist(a, b) {
    return Math.hypot((b.x - a.x), (b.y - a.y));
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function pathLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += dist(points[i - 1], points[i]);
    }
    return total;
  }

  function getBounds(points) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }

  function rdpSimplify(points, epsilon) {
    if (!Array.isArray(points) || points.length <= 2) return points ? points.slice() : [];
    const first = points[0];
    const last = points[points.length - 1];
    let maxDist = -1;
    let maxIdx = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const d = pointToSegmentDist(points[i].x, points[i].y, first.x, first.y, last.x, last.y);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > epsilon) {
      const left = rdpSimplify(points.slice(0, maxIdx + 1), epsilon);
      const right = rdpSimplify(points.slice(maxIdx), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  function snapAxisAngle(x1, y1, x2, y2, degThreshold = 6.5) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const rad = (degThreshold * Math.PI) / 180;
    const tanT = Math.tan(rad);
    if (Math.abs(dx) > 10 && Math.abs(dy) <= Math.abs(dx) * tanT) {
      const my = (y1 + y2) / 2;
      return [round1(x1), round1(my), round1(x2), round1(my)];
    }
    if (Math.abs(dy) > 10 && Math.abs(dx) <= Math.abs(dy) * tanT) {
      const mx = (x1 + x2) / 2;
      return [round1(mx), round1(y1), round1(mx), round1(y2)];
    }
    return [round1(x1), round1(y1), round1(x2), round1(y2)];
  }

  function tryRecognizeAxes(points, totalLen, bounds) {
    if (bounds.w < 38 || bounds.h < 38) return null;
    // En belirgin kırılma köşesini bul (başlangıç-bitiş doğrusundan en uzak nokta)
    const p0 = points[0];
    const pN = points[points.length - 1];
    let bestIdx = -1;
    let bestDist = 0;
    for (let i = 2; i < points.length - 2; i++) {
      const d = pointToSegmentDist(points[i].x, points[i].y, p0.x, p0.y, pN.x, pN.y);
      if (d > bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 2 || bestDist < 22) return null;

    const corner = points[bestIdx];
    const leg1Len = dist(p0, corner);
    const leg2Len = dist(corner, pN);
    if (leg1Len < 36 || leg2Len < 36) return null;
    if (totalLen / (leg1Len + leg2Len) > 1.22) return null;

    // İki kol neredeyse dik olmalı (72° - 108°) ve biri dikey diğeri yatay olmalı
    const v1x = p0.x - corner.x, v1y = p0.y - corner.y;
    const v2x = pN.x - corner.x, v2y = pN.y - corner.y;
    const cosA = (v1x * v2x + v1y * v2y) / (leg1Len * leg2Len);
    if (Math.abs(cosA) > 0.31) return null; // ~72°..108°

    const leg1Vert = Math.abs(v1y) > Math.abs(v1x) * 2.2;
    const leg1Horz = Math.abs(v1x) > Math.abs(v1y) * 2.2;
    const leg2Vert = Math.abs(v2y) > Math.abs(v2x) * 2.2;
    const leg2Horz = Math.abs(v2x) > Math.abs(v2y) * 2.2;
    if (!((leg1Vert && leg2Horz) || (leg1Horz && leg2Vert))) return null;

    // Tüm noktaların iki kola maksimum sapması küçük olmalı
    const maxErr = Math.max(11, totalLen * 0.06);
    for (let i = 0; i <= bestIdx; i++) {
      if (pointToSegmentDist(points[i].x, points[i].y, p0.x, p0.y, corner.x, corner.y) > maxErr) return null;
    }
    for (let i = bestIdx; i < points.length; i++) {
      if (pointToSegmentDist(points[i].x, points[i].y, corner.x, corner.y, pN.x, pN.y) > maxErr) return null;
    }

    const ox = round1(corner.x);
    const oy = round1(corner.y);
    const vEndY = round1(leg1Vert ? p0.y : pN.y);
    const hEndX = round1(leg1Horz ? p0.x : pN.x);
    return {
      k: 'shape',
      sh: 'axes',
      pts: [ox, vEndY, ox, oy, hEndX, oy]
    };
  }

  function tryRecognizeArrow(points, totalLen) {
    if (points.length < 8 || totalLen < 45) return null;
    const start = points[0];
    // Ok ucu: başlangıçtan en uzak nokta genelde şaftın ucudur (son %10..42 içinde)
    let tipIdx = -1;
    let maxDistFromStart = 0;
    for (let i = Math.floor(points.length * 0.45); i < points.length - 1; i++) {
      const d = dist(start, points[i]);
      if (d > maxDistFromStart) {
        maxDistFromStart = d;
        tipIdx = i;
      }
    }
    if (tipIdx < 3 || tipIdx >= points.length - 2 || maxDistFromStart < 34) return null;

    const tip = points[tipIdx];
    const tailLen = pathLength(points.slice(tipIdx));
    const shaftPathLen = pathLength(points.slice(0, tipIdx + 1));
    if (tailLen < 12 || tailLen > maxDistFromStart * 0.9) return null;
    if (shaftPathLen / maxDistFromStart > 1.15) return null;

    // Şaft doğrusal olmalı
    const maxShaftErr = Math.max(8, maxDistFromStart * 0.065);
    for (let i = 1; i < tipIdx; i++) {
      if (pointToSegmentDist(points[i].x, points[i].y, start.x, start.y, tip.x, tip.y) > maxShaftErr) {
        return null;
      }
    }

    // Kuyruk (ok başı) geriye doğru kırılmalı
    const end = points[points.length - 1];
    const shaftDx = tip.x - start.x;
    const shaftDy = tip.y - start.y;
    const headDx = end.x - tip.x;
    const headDy = end.y - tip.y;
    const headChord = Math.hypot(headDx, headDy);
    if (headChord < 8 || headChord > maxDistFromStart * 0.52) return null;

    const dot = (shaftDx * headDx + shaftDy * headDy) / (maxDistFromStart * headChord);
    if (dot > -0.25) return null; // Geriye dönük olmalı (> ~104°)

    return {
      k: 'shape',
      sh: 'arrow',
      pts: snapAxisAngle(start.x, start.y, tip.x, tip.y, 6)
    };
  }

  function tryRecognizeLine(points, totalLen) {
    const start = points[0];
    const end = points[points.length - 1];
    const chord = dist(start, end);
    if (chord < 24) return null;
    if (totalLen / chord > 1.14) return null;
    const maxErr = Math.max(8, chord * 0.055);
    for (let i = 1; i < points.length - 1; i++) {
      if (pointToSegmentDist(points[i].x, points[i].y, start.x, start.y, end.x, end.y) > maxErr) {
        return null;
      }
    }
    return {
      k: 'shape',
      sh: 'line',
      pts: snapAxisAngle(start.x, start.y, end.x, end.y, 6.5)
    };
  }

  function evaluateClosedShapes(points, bounds, cats) {
    const { minX, maxX, minY, maxY, w, h } = bounds;
    const diag = Math.hypot(w, h);
    if (w < 18 || h < 18 || diag < 28) return null;

    // 1. Elips / Daire uygunluk hatası
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(1, w / 2);
    const ry = Math.max(1, h / 2);
    let radErrSum = 0;
    const quadSeen = [false, false, false, false];
    for (let i = 0; i < points.length; i++) {
      const nx = (points[i].x - cx) / rx;
      const ny = (points[i].y - cy) / ry;
      radErrSum += Math.abs(Math.hypot(nx, ny) - 1);
      const q = (nx >= 0 ? 0 : 1) + (ny >= 0 ? 0 : 2);
      quadSeen[q] = true;
    }
    const ellipseErr = radErrSum / points.length;
    const allQuads = quadSeen[0] && quadSeen[1] && quadSeen[2] && quadSeen[3];

    // 2. Dikdörtgen (axis-aligned bbox) uygunluk hatası
    let rectDistSum = 0;
    const sideHits = [0, 0, 0, 0];
    const sideTol = Math.max(12, diag * 0.11);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const dTop = Math.abs(p.y - minY);
      const dBot = Math.abs(p.y - maxY);
      const dLeft = Math.abs(p.x - minX);
      const dRight = Math.abs(p.x - maxX);
      const m = Math.min(dTop, dBot, dLeft, dRight);
      rectDistSum += m;
      if (dTop <= sideTol) sideHits[0]++;
      if (dBot <= sideTol) sideHits[1]++;
      if (dLeft <= sideTol) sideHits[2]++;
      if (dRight <= sideTol) sideHits[3]++;
    }
    const rectNormErr = (rectDistSum / points.length) / Math.max(1, diag * 0.25);
    const all4Sides = sideHits.every(c => c >= 2);

    // 3. Üçgen uygunluk hatası (en uzak 3 köşe seçimi)
    let aIdx = 0, bIdx = 0, maxAB = -1;
    // Örnekleme ile hızlı en uzak çift
    const step = Math.max(1, Math.floor(points.length / 48));
    for (let i = 0; i < points.length; i += step) {
      for (let j = i + step; j < points.length; j += step) {
        const d = dist(points[i], points[j]);
        if (d > maxAB) {
          maxAB = d;
          aIdx = i;
          bIdx = j;
        }
      }
    }
    const vA = points[aIdx];
    const vB = points[bIdx];
    let cIdx = 0, maxC = -1;
    for (let i = 0; i < points.length; i++) {
      const d = pointToSegmentDist(points[i].x, points[i].y, vA.x, vA.y, vB.x, vB.y);
      if (d > maxC) {
        maxC = d;
        cIdx = i;
      }
    }
    const vC = points[cIdx];
    const triArea = Math.abs((vB.x - vA.x) * (vC.y - vA.y) - (vC.x - vA.x) * (vB.y - vA.y)) / 2;
    let triDistSum = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const d1 = pointToSegmentDist(p.x, p.y, vA.x, vA.y, vB.x, vB.y);
      const d2 = pointToSegmentDist(p.x, p.y, vB.x, vB.y, vC.x, vC.y);
      const d3 = pointToSegmentDist(p.x, p.y, vC.x, vC.y, vA.x, vA.y);
      triDistSum += Math.min(d1, d2, d3);
    }
    const triAvgDist = triDistSum / points.length;
    const triNormErr = triAvgDist / Math.max(1, diag * 0.25);

    const ab = dist(vA, vB), bc = dist(vB, vC), ca = dist(vC, vA);
    const triValid = triArea > Math.max(160, w * h * 0.28) && ab > 20 && bc > 20 && ca > 20;

    // Adayları hata skoruna göre yarıştır
    const candidates = [];
    if (cats.ellipse && allQuads && ellipseErr < 0.165) {
      let fx = rx, fy = ry;
      if (Math.abs(rx - ry) / Math.max(rx, ry) < 0.16) {
        const r = (rx + ry) / 2;
        fx = r; fy = r;
      }
      candidates.push({
        err: ellipseErr,
        shape: { k: 'shape', sh: 'ellipse', pts: [round1(cx), round1(cy), round1(fx), round1(fy)] }
      });
    }
    if (cats.rect && all4Sides && rectNormErr < 0.21) {
      let rw = w, rh = h, rx0 = minX, ry0 = minY;
      if (Math.abs(w - h) / Math.max(w, h) < 0.13) {
        const s = (w + h) / 2;
        rx0 = cx - s / 2;
        ry0 = cy - s / 2;
        rw = s; rh = s;
      }
      candidates.push({
        err: rectNormErr * 0.94,
        shape: { k: 'shape', sh: 'rect', pts: [round1(rx0), round1(ry0), round1(rw), round1(rh)] }
      });
    }
    if (cats.triangle && triValid && triNormErr < 0.20) {
      candidates.push({
        err: triNormErr * 0.96,
        shape: {
          k: 'shape',
          sh: 'triangle',
          pts: [round1(vA.x), round1(vA.y), round1(vB.x), round1(vB.y), round1(vC.x), round1(vC.y)]
        }
      });
    }

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.err - b.err);
    return candidates[0].shape;
  }

  function tryRecognizeExperimentalMath(points, bounds) {
    // Yalnızca kullanıcı ayardan açıkça açtıysa çalışır: basit karekök (√)
    if (bounds.w < 44 || bounds.h < 28) return null;
    const simp = rdpSimplify(points, Math.max(8, Math.hypot(bounds.w, bounds.h) * 0.08));
    if (simp.length === 4 || simp.length === 5) {
      const pEnd = simp[simp.length - 1];
      const pPrev = simp[simp.length - 2];
      // Son kol sağa doğru yatay üst çizgi ise (vinculum)
      if ((pEnd.x - pPrev.x) > bounds.w * 0.45 && Math.abs(pEnd.y - pPrev.y) < bounds.h * 0.22 && pPrev.y <= bounds.minY + bounds.h * 0.35) {
        return {
          k: 'math',
          sym: 'sqrt',
          box: [round1(bounds.minX), round1(bounds.minY), round1(bounds.w), round1(bounds.h)]
        };
      }
    }
    return null;
  }

  function recognizeShape(points, enabledCategories) {
    if (!Array.isArray(points) || points.length < 5) return null;
    const cats = { ...DEFAULT_SNAP_CATEGORIES, ...(enabledCategories || {}) };
    const totalLen = pathLength(points);
    if (totalLen < 26) return null;

    const bounds = getBounds(points);
    const maxDim = Math.max(bounds.w, bounds.h);
    const chord = dist(points[0], points[points.length - 1]);
    const isClosed = chord <= Math.max(30, maxDim * 0.36) && bounds.w >= 18 && bounds.h >= 18 && totalLen >= 56;

    if (isClosed) {
      const closed = evaluateClosedShapes(points, bounds, cats);
      if (closed) return closed;
    }

    if (cats.line) {
      const ln = tryRecognizeLine(points, totalLen);
      if (ln) return ln;
    }
    if (cats.arrow) {
      const arr = tryRecognizeArrow(points, totalLen);
      if (arr) return arr;
    }
    if (cats.axes) {
      const ax = tryRecognizeAxes(points, totalLen, bounds);
      if (ax) return ax;
    }
    if (cats.mathExperimental) {
      const ms = tryRecognizeExperimentalMath(points, bounds);
      if (ms) return ms;
    }
    return null;
  }

  function createMathStamp(sym, cx, cy, color = '#1e293b', sw = 2.4, customBox = null) {
    const def = MATH_STAMP_LIST.find(m => m.sym === sym) || MATH_STAMP_LIST[0];
    let box;
    if (Array.isArray(customBox) && customBox.length >= 4) {
      box = [
        round1(Math.max(4, customBox[0])),
        round1(Math.max(4, customBox[1])),
        round1(Math.max(32, customBox[2])),
        round1(Math.max(20, customBox[3]))
      ];
    } else {
      const x = round1(Math.max(16, cx - def.w / 2));
      const y = round1(Math.max(16, cy - def.h / 2));
      box = [x, y, def.w, def.h];
    }
    return {
      id: 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      k: 'math',
      sym: def.sym,
      r: 's',
      c: color,
      sw: round1(Math.max(1.8, sw)),
      op: 1,
      box
    };
  }

  function arrowHeadPath(x1, y1, x2, y2, headLen) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const a1 = angle - Math.PI / 6.5;
    const a2 = angle + Math.PI / 6.5;
    const hx1 = round1(x2 - headLen * Math.cos(a1));
    const hy1 = round1(y2 - headLen * Math.sin(a1));
    const hx2 = round1(x2 - headLen * Math.cos(a2));
    const hy2 = round1(y2 - headLen * Math.sin(a2));
    return `M${hx1} ${hy1} L${round1(x2)} ${round1(y2)} L${hx2} ${hy2}`;
  }

  function buildMathStampPaths(item) {
    const [x, y, w, h] = item.box || [40, 40, 180, 120];
    const r = x + w;
    const b = y + h;
    const cy = y + h / 2;
    const paths = [];
    if (item.sym === 'matrix_bracket') {
      const arm = Math.min(20, Math.max(10, w * 0.11));
      paths.push(`M${round1(x + arm)} ${y} L${x} ${y} L${x} ${b} L${round1(x + arm)} ${b}`);
      paths.push(`M${round1(r - arm)} ${y} L${r} ${y} L${r} ${b} L${round1(r - arm)} ${b}`);
    } else if (item.sym === 'curly_brace') {
      const arm = Math.min(20, Math.max(12, w * 0.11));
      const lx = x + arm;
      const rx = r - arm;
      const q = h * 0.18;
      // Sol süslü parantez
      paths.push(
        `M${round1(lx)} ${y} C${round1(x + arm * 0.25)} ${y} ${round1(x + arm * 0.35)} ${round1(y + q)} ${round1(x + arm * 0.35)} ${round1(cy - q * 0.8)} ` +
        `C${round1(x + arm * 0.35)} ${round1(cy - 4)} ${x} ${round1(cy)} ${x} ${round1(cy)} ` +
        `C${x} ${round1(cy)} ${round1(x + arm * 0.35)} ${round1(cy + 4)} ${round1(x + arm * 0.35)} ${round1(cy + q * 0.8)} ` +
        `C${round1(x + arm * 0.35)} ${round1(b - q)} ${round1(x + arm * 0.25)} ${b} ${round1(lx)} ${b}`
      );
      // Sağ süslü parantez
      paths.push(
        `M${round1(rx)} ${y} C${round1(r - arm * 0.25)} ${y} ${round1(r - arm * 0.35)} ${round1(y + q)} ${round1(r - arm * 0.35)} ${round1(cy - q * 0.8)} ` +
        `C${round1(r - arm * 0.35)} ${round1(cy - 4)} ${r} ${round1(cy)} ${r} ${round1(cy)} ` +
        `C${r} ${round1(cy)} ${round1(r - arm * 0.35)} ${round1(cy + 4)} ${round1(r - arm * 0.35)} ${round1(cy + q * 0.8)} ` +
        `C${round1(r - arm * 0.35)} ${round1(b - q)} ${round1(r - arm * 0.25)} ${b} ${round1(rx)} ${b}`
      );
    } else if (item.sym === 'paren_pair') {
      const arm = Math.min(22, Math.max(12, w * 0.12));
      paths.push(`M${round1(x + arm)} ${y} Q${round1(x - arm * 0.35)} ${round1(cy)} ${round1(x + arm)} ${b}`);
      paths.push(`M${round1(r - arm)} ${y} Q${round1(r + arm * 0.35)} ${round1(cy)} ${round1(r - arm)} ${b}`);
    } else if (item.sym === 'sqrt') {
      const hookX = x + Math.min(24, w * 0.14);
      const dipX = x + Math.min(44, w * 0.24);
      const riseX = x + Math.min(62, w * 0.33);
      paths.push(`M${x} ${round1(y + h * 0.56)} L${round1(hookX)} ${round1(y + h * 0.46)} L${round1(dipX)} ${b} L${round1(riseX)} ${y} L${r} ${y}`);
    } else if (item.sym === 'fraction') {
      paths.push(`M${x} ${round1(cy)} L${r} ${round1(cy)}`);
    } else if (item.sym === 'coord_axes') {
      const ox = round1(x + w * 0.5);
      const oy = round1(y + h * 0.5);
      paths.push(`M${x} ${oy} L${r} ${oy}`);
      paths.push(`M${ox} ${b} L${ox} ${y}`);
      paths.push(arrowHeadPath(x, oy, r, oy, 10));
      paths.push(arrowHeadPath(ox, b, ox, y, 10));
    }
    return paths;
  }

  function escAttr(v) {
    return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function getDashAttr(item, sw) {
    if (!item || !item.dash) return '';
    const d1 = round1(Math.max(5.5, sw * 2.5));
    const d2 = round1(Math.max(4.5, sw * 1.9));
    return ` stroke-dasharray="${d1} ${d2}"`;
  }

  function hasLocalTransform(item) {
    if (!item) return false;
    return Boolean((item.rot && Math.abs(Number(item.rot)) > 0.01) || item.fx || item.fy);
  }

  function getItemRawCenter(item) {
    if (!item) return { x: 0, y: 0 };
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box) && item.box.length >= 4) {
      return { x: item.box[0] + item.box[2] / 2, y: item.box[1] + item.box[3] / 2 };
    }
    if (item.k === 'shape' && Array.isArray(item.pts)) {
      const p = item.pts;
      if (item.sh === 'rect' && p.length >= 4) {
        return { x: p[0] + p[2] / 2, y: p[1] + p[3] / 2 };
      }
      if (item.sh === 'ellipse' && p.length >= 4) {
        return { x: p[0], y: p[1] };
      }
    }
    return { x: 0, y: 0 };
  }

  function getSvgTransformAttr(item) {
    if (!hasLocalTransform(item)) return '';
    const c = getItemRawCenter(item);
    const rot = round1(Number(item.rot || 0));
    const sx = item.fx ? -1 : 1;
    const sy = item.fy ? -1 : 1;
    const parts = [`translate(${round1(c.x)} ${round1(c.y)})`];
    if (rot) parts.push(`rotate(${rot})`);
    if (sx !== 1 || sy !== 1) parts.push(`scale(${sx} ${sy})`);
    parts.push(`translate(${round1(-c.x)} ${round1(-c.y)})`);
    return ` transform="${parts.join(' ')}"`;
  }

  function transformPtByItem(pt, item) {
    if (!hasLocalTransform(item)) return pt;
    const c = getItemRawCenter(item);
    const sx = item.fx ? -1 : 1;
    const sy = item.fy ? -1 : 1;
    let dx = (pt.x - c.x) * sx;
    let dy = (pt.y - c.y) * sy;
    const rad = (Number(item.rot || 0) * Math.PI) / 180;
    if (rad) {
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    return { x: round1(c.x + dx), y: round1(c.y + dy) };
  }

  function inverseTransformPtByItem(x, y, item) {
    if (!hasLocalTransform(item)) return { x, y };
    const c = getItemRawCenter(item);
    let dx = x - c.x;
    let dy = y - c.y;
    const rad = (-Number(item.rot || 0) * Math.PI) / 180;
    if (rad) {
      const cos = Math.cos(rad), sin = Math.sin(rad);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    const sx = item.fx ? -1 : 1;
    const sy = item.fy ? -1 : 1;
    return { x: c.x + dx * sx, y: c.y + dy * sy };
  }

  function renderShapeSvg(item, colorOverride = null) {
    const c = escAttr(colorOverride || item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const dashAttr = getDashAttr(item, sw);
    const tfAttr = (item.sh === 'rect' || item.sh === 'ellipse') ? getSvgTransformAttr(item) : '';
    const common = `fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${dashAttr}${tfAttr}`;
    const p = item.pts || [];

    if (item.sh === 'line' && p.length >= 4) {
      return `<line${idAttr} x1="${p[0]}" y1="${p[1]}" x2="${p[2]}" y2="${p[3]}" ${common}/>`;
    }
    if (item.sh === 'arrow' && p.length >= 4) {
      const headLen = Math.min(20, Math.max(10, sw * 4.2));
      const d = `M${p[0]} ${p[1]} L${p[2]} ${p[3]} ${arrowHeadPath(p[0], p[1], p[2], p[3], headLen)}`;
      return `<path${idAttr} d="${d}" ${common}/>`;
    }
    if (item.sh === 'rect' && p.length >= 4) {
      return `<rect${idAttr} x="${p[0]}" y="${p[1]}" width="${p[2]}" height="${p[3]}" rx="2" ${common}/>`;
    }
    if (item.sh === 'triangle' && p.length >= 6) {
      return `<polygon${idAttr} points="${p[0]},${p[1]} ${p[2]},${p[3]} ${p[4]},${p[5]}" ${common}/>`;
    }
    if (item.sh === 'ellipse' && p.length >= 4) {
      return `<ellipse${idAttr} cx="${p[0]}" cy="${p[1]}" rx="${p[2]}" ry="${p[3]}" ${common}/>`;
    }
    if (item.sh === 'axes' && p.length >= 6) {
      const [vx, vy, ox, oy, hx, hy] = p;
      const headLen = Math.min(18, Math.max(9, sw * 3.8));
      const d = `M${vx} ${vy} L${ox} ${oy} L${hx} ${hy} ${arrowHeadPath(ox, oy, vx, vy, headLen)} ${arrowHeadPath(ox, oy, hx, hy, headLen)}`;
      return `<path${idAttr} d="${d}" ${common}/>`;
    }
    return '';
  }

  function createSolid3d(sh, cx, cy, color = '#1e293b', sw = 2.4, customBox = null, style = 'dashed') {
    const def = SOLID3D_LIST.find(s => s.sh === sh) || SOLID3D_LIST[0];
    const st = SOLID3D_STYLES.some(s => s.id === style) ? style : 'dashed';
    let box;
    if (Array.isArray(customBox) && customBox.length >= 4) {
      box = [
        round1(Math.max(4, customBox[0])),
        round1(Math.max(4, customBox[1])),
        round1(Math.max(36, customBox[2])),
        round1(Math.max(36, customBox[3]))
      ];
    } else {
      const x = round1(Math.max(16, cx - def.w / 2));
      const y = round1(Math.max(16, cy - def.h / 2));
      box = [x, y, def.w, def.h];
    }
    return {
      id: 's3_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      k: 'solid3d',
      sh: def.sh,
      st,
      r: 's',
      c: color,
      sw: round1(Math.max(1.8, sw)),
      op: 1,
      box
    };
  }

  function polyToPathD(pts, closed = false) {
    if (!pts || pts.length < 2) return '';
    let d = `M${round1(pts[0].x)} ${round1(pts[0].y)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L${round1(pts[i].x)} ${round1(pts[i].y)}`;
    }
    if (closed) d += ' Z';
    return d;
  }

  function sampleEllipseArc(cx, cy, rx, ry, aStart, aEnd, steps = 24) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const ang = aStart + ((aEnd - aStart) * i) / steps;
      pts.push({
        x: round1(cx + rx * Math.cos(ang)),
        y: round1(cy + ry * Math.sin(ang))
      });
    }
    return pts;
  }

  function buildConvexPolyHatchPaths(poly, spacing = 10, angleRad = Math.PI / 4) {
    if (!poly || poly.length < 3) return [];
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const nx = -sinA;
    const ny = cosA;
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const proj = poly[i].x * nx + poly[i].y * ny;
      if (proj < minP) minP = proj;
      if (proj > maxP) maxP = proj;
    }
    const step = Math.max(6, spacing);
    const paths = [];
    for (let d = minP + step * 0.7; d < maxP - step * 0.35; d += step) {
      const hits = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const pa = a.x * nx + a.y * ny - d;
        const pb = b.x * nx + b.y * ny - d;
        if ((pa <= 0 && pb >= 0) || (pa >= 0 && pb <= 0)) {
          const denom = pb - pa;
          if (Math.abs(denom) < 1e-6) continue;
          const t = -pa / denom;
          if (t >= -1e-4 && t <= 1 + 1e-4) {
            const x = a.x + (b.x - a.x) * t;
            const y = a.y + (b.y - a.y) * t;
            const along = x * cosA + y * sinA;
            hits.push({ x, y, along });
          }
        }
      }
      if (hits.length >= 2) {
        hits.sort((u, v) => u.along - v.along);
        const p1 = hits[0];
        const p2 = hits[hits.length - 1];
        if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 3) {
          paths.push(`M${round1(p1.x)} ${round1(p1.y)} L${round1(p2.x)} ${round1(p2.y)}`);
        }
      }
    }
    return paths;
  }

  function buildSolid3dGeometry(item) {
    const [x, y, w, h] = item.box || [40, 40, 156, 156];
    const frontPaths = [];
    const backPaths = [];
    const frontPolys = [];
    const backPolys = [];
    const shadeFills = [];
    const hatchPaths = [];

    const addSeg = (a, b, isBack = false) => {
      const poly = [{ x: round1(a.x), y: round1(a.y) }, { x: round1(b.x), y: round1(b.y) }];
      const d = `M${poly[0].x} ${poly[0].y} L${poly[1].x} ${poly[1].y}`;
      if (isBack) {
        backPaths.push(d);
        backPolys.push(poly);
      } else {
        frontPaths.push(d);
        frontPolys.push(poly);
      }
    };

    const addPoly = (pts, isBack = false, closed = false) => {
      const clean = pts.map(p => ({ x: round1(p.x), y: round1(p.y) }));
      const poly = closed ? clean.concat([clean[0]]) : clean;
      const d = polyToPathD(clean, closed);
      if (isBack) {
        backPaths.push(d);
        backPolys.push(poly);
      } else {
        frontPaths.push(d);
        frontPolys.push(poly);
      }
    };

    const hatchSpacing = Math.max(7, Math.min(14, Math.min(w, h) * 0.085));

    if (item.sh === 'cube' || item.sh === 'prism') {
      const dx = item.sh === 'cube' ? w * 0.27 : w * 0.23;
      const dy = item.sh === 'cube' ? h * 0.24 : h * 0.22;
      const f0 = { x, y: y + dy };
      const f1 = { x: x + w - dx, y: y + dy };
      const f2 = { x: x + w - dx, y: y + h };
      const f3 = { x, y: y + h };
      const b0 = { x: x + dx, y };
      const b1 = { x: x + w, y };
      const b2 = { x: x + w, y: y + h - dy };
      const b3 = { x: x + dx, y: y + h - dy };

      addPoly([f0, f1, f2, f3], false, true);
      addPoly([f0, b0, b1, f1], false, false);
      addPoly([b1, b2, f2], false, false);

      addSeg(b0, b3, true);
      addSeg(b3, b2, true);
      addSeg(f3, b3, true);

      const rightFace = [f1, b1, b2, f2];
      const topFace = [f0, b0, b1, f1];
      shadeFills.push({ d: polyToPathD(rightFace, true), opacity: 0.11 });
      shadeFills.push({ d: polyToPathD(topFace, true), opacity: 0.05 });
      hatchPaths.push(...buildConvexPolyHatchPaths(rightFace, hatchSpacing, -Math.PI / 4));
    } else if (item.sh === 'cylinder') {
      const cx = x + w / 2;
      const rx = w / 2;
      const ry = Math.max(6, Math.min(h * 0.17, rx * 0.44));
      const topY = y + ry;
      const botY = y + h - ry;

      const topEll = sampleEllipseArc(cx, topY, rx, ry, 0, Math.PI * 2, 32);
      const botFront = sampleEllipseArc(cx, botY, rx, ry, 0, Math.PI, 20);
      const botBack = sampleEllipseArc(cx, botY, rx, ry, Math.PI, Math.PI * 2, 20);

      addPoly(topEll, false, false);
      addSeg({ x, y: topY }, { x, y: botY }, false);
      addSeg({ x: x + w, y: topY }, { x: x + w, y: botY }, false);
      addPoly(botFront, false, false);
      addPoly(botBack, true, false);

      shadeFills.push({ d: polyToPathD(topEll, true), opacity: 0.06 });
      const shadeArcTop = sampleEllipseArc(cx, topY, rx, ry, 0, Math.PI * 0.36, 10);
      const shadeArcBot = sampleEllipseArc(cx, botY, rx, ry, Math.PI * 0.36, 0, 10);
      shadeFills.push({ d: polyToPathD(shadeArcTop.concat(shadeArcBot), true), opacity: 0.10 });
      const cols = [0.22, 0.38, 0.54, 0.70, 0.85];
      cols.forEach(frac => {
        const ang = Math.acos(frac);
        const hx = cx + rx * Math.cos(ang);
        const yOff = ry * Math.sin(ang);
        hatchPaths.push(`M${round1(hx)} ${round1(topY + yOff + 2)} L${round1(hx)} ${round1(botY + yOff - 2)}`);
      });
    } else if (item.sh === 'cone') {
      const cx = x + w / 2;
      const rx = w / 2;
      const ry = Math.max(6, Math.min(h * 0.17, rx * 0.44));
      const botY = y + h - ry;
      const apex = { x: cx, y };

      const botFront = sampleEllipseArc(cx, botY, rx, ry, 0, Math.PI, 20);
      const botBack = sampleEllipseArc(cx, botY, rx, ry, Math.PI, Math.PI * 2, 20);

      addSeg(apex, { x, y: botY }, false);
      addSeg(apex, { x: x + w, y: botY }, false);
      addPoly(botFront, false, false);
      addPoly(botBack, true, false);

      const shadeArc = sampleEllipseArc(cx, botY, rx, ry, 0, Math.PI * 0.38, 12);
      shadeFills.push({ d: polyToPathD([apex, ...shadeArc], true), opacity: 0.10 });
      [0.08, 0.17, 0.26, 0.34].forEach(frac => {
        const ang = Math.PI * frac;
        const bx = cx + rx * Math.cos(ang);
        const by = botY + ry * Math.sin(ang);
        const sx = apex.x + (bx - apex.x) * 0.22;
        const sy = apex.y + (by - apex.y) * 0.22;
        hatchPaths.push(`M${round1(sx)} ${round1(sy)} L${round1(bx)} ${round1(by)}`);
      });
    } else if (item.sh === 'sphere') {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rx = w / 2;
      const ry = h / 2;
      const eqRy = Math.max(5, ry * 0.30);

      const outer = sampleEllipseArc(cx, cy, rx, ry, 0, Math.PI * 2, 36);
      const eqFront = sampleEllipseArc(cx, cy, rx, eqRy, 0, Math.PI, 20);
      const eqBack = sampleEllipseArc(cx, cy, rx, eqRy, Math.PI, Math.PI * 2, 20);

      addPoly(outer, false, false);
      addPoly(eqFront, false, false);
      addPoly(eqBack, true, false);

      const outerCres = sampleEllipseArc(cx, cy, rx, ry, -Math.PI * 0.15, Math.PI * 0.65, 16);
      const innerCres = sampleEllipseArc(cx - rx * 0.18, cy - ry * 0.14, rx * 0.86, ry * 0.86, Math.PI * 0.56, -Math.PI * 0.08, 14);
      const clippedInner = innerCres.filter(p => ((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 <= 1.02);
      if (clippedInner.length >= 3) {
        shadeFills.push({ d: polyToPathD(outerCres.concat(clippedInner), true), opacity: 0.10 });
      }
      [0.35, 0.55, 0.72, 0.86].forEach(lat => {
        const arc = sampleEllipseArc(cx, cy, rx * lat, ry * 0.96, -Math.PI * 0.12, Math.PI * 0.45, 12);
        const d = polyToPathD(arc, false);
        if (d) hatchPaths.push(d);
      });
    } else if (item.sh === 'sq_pyramid') {
      const apex = { x: x + w * 0.50, y };
      const p0 = { x, y: y + h };
      const p1 = { x: x + w * 0.72, y: y + h };
      const p2 = { x: x + w, y: y + h * 0.73 };
      const p3 = { x: x + w * 0.28, y: y + h * 0.73 };

      addPoly([p0, p1, p2], false, false);
      addSeg(apex, p0, false);
      addSeg(apex, p1, false);
      addSeg(apex, p2, false);

      addPoly([p0, p3, p2], true, false);
      addSeg(apex, p3, true);

      const rightFace = [apex, p1, p2];
      shadeFills.push({ d: polyToPathD(rightFace, true), opacity: 0.12 });
      hatchPaths.push(...buildConvexPolyHatchPaths(rightFace, hatchSpacing, -Math.PI / 5));
    } else if (item.sh === 'tri_pyramid') {
      const apex = { x: x + w * 0.50, y };
      const p0 = { x, y: y + h * 0.85 };
      const p1 = { x: x + w * 0.62, y: y + h };
      const p2 = { x: x + w, y: y + h * 0.78 };

      addPoly([p0, p1, p2], false, false);
      addSeg(apex, p0, false);
      addSeg(apex, p1, false);
      addSeg(apex, p2, false);

      addSeg(p0, p2, true);

      const rightFace = [apex, p1, p2];
      shadeFills.push({ d: polyToPathD(rightFace, true), opacity: 0.12 });
      hatchPaths.push(...buildConvexPolyHatchPaths(rightFace, hatchSpacing, -Math.PI / 5));
    }

    return { frontPaths, backPaths, frontPolys, backPolys, shadeFills, hatchPaths };
  }

  function renderSolid3dSvg(item, colorOverride = null) {
    const c = escAttr(colorOverride || item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const style = item.st || 'dashed';
    const geo = buildSolid3dGeometry(item);
    const d1 = round1(Math.max(5, sw * 2.3));
    const d2 = round1(Math.max(4, sw * 1.8));
    const dashStr = `${d1} ${d2}`;
    const frontDash = item.dash ? ` stroke-dasharray="${dashStr}"` : '';

    const parts = [];
    if (style === 'shaded') {
      geo.shadeFills.forEach(sf => {
        parts.push(`<path d="${sf.d}" fill="${c}" fill-opacity="${sf.opacity}" stroke="none"/>`);
      });
      if (geo.hatchPaths.length) {
        parts.push(`<path d="${geo.hatchPaths.join(' ')}" fill="none" stroke="${c}" stroke-width="${round1(Math.max(0.8, sw * 0.52))}" stroke-linecap="round" opacity="${round1(op * 0.30)}"/>`);
      }
    }
    if (geo.backPaths.length) {
      const backDash = (style === 'wire' && !item.dash) ? '' : ` stroke-dasharray="${dashStr}"`;
      const backOp = style === 'wire' ? op : round1(op * 0.72);
      parts.push(`<path d="${geo.backPaths.join(' ')}" fill="none" stroke="${c}" stroke-width="${round1(style === 'wire' ? sw : Math.max(1.3, sw * 0.88))}" stroke-linecap="round" stroke-linejoin="round" opacity="${backOp}"${backDash}/>`);
    }
    if (geo.frontPaths.length) {
      parts.push(`<path d="${geo.frontPaths.join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${frontDash}/>`);
    }
    const tfAttr = getSvgTransformAttr(item);
    return `<g${idAttr} class="so-solid3d"${tfAttr}>${parts.join('')}</g>`;
  }

  function renderMathStampSvg(item, colorOverride = null) {
    const c = escAttr(colorOverride || item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const dashAttr = getDashAttr(item, sw);
    const tfAttr = getSvgTransformAttr(item);
    const paths = buildMathStampPaths(item);
    if (!paths.length) return '';
    return `<path${idAttr} d="${paths.join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${dashAttr}${tfAttr}/>`;
  }

  function drawShapePreviewOnCanvas(ctx, item, scaleX, scaleY, colorOverride = null) {
    if (!ctx || !item) return;
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.strokeStyle = colorOverride || item.c || '#1e293b';
    const sw = Number(item.sw || 2.4);
    ctx.lineWidth = sw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = item.op != null ? Number(item.op) : 1;
    if (item.dash && typeof ctx.setLineDash === 'function') {
      ctx.setLineDash([Math.max(5.5, sw * 2.5), Math.max(4.5, sw * 1.9)]);
    }

    const p = item.pts || [];
    ctx.beginPath();
    if (item.k === 'shape') {
      if (item.sh === 'line' && p.length >= 4) {
        ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]);
      } else if (item.sh === 'arrow' && p.length >= 4) {
        ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]);
        const hl = Math.min(20, Math.max(10, ctx.lineWidth * 4.2));
        const ang = Math.atan2(p[3] - p[1], p[2] - p[0]);
        ctx.moveTo(p[2] - hl * Math.cos(ang - Math.PI / 6.5), p[3] - hl * Math.sin(ang - Math.PI / 6.5));
        ctx.lineTo(p[2], p[3]);
        ctx.lineTo(p[2] - hl * Math.cos(ang + Math.PI / 6.5), p[3] - hl * Math.sin(ang + Math.PI / 6.5));
      } else if (item.sh === 'rect' && p.length >= 4) {
        ctx.rect(p[0], p[1], p[2], p[3]);
      } else if (item.sh === 'triangle' && p.length >= 6) {
        ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.closePath();
      } else if (item.sh === 'ellipse' && p.length >= 4) {
        ctx.ellipse(p[0], p[1], p[2], p[3], 0, 0, Math.PI * 2);
      } else if (item.sh === 'axes' && p.length >= 6) {
        const [vx, vy, ox, oy, hx, hy] = p;
        ctx.moveTo(vx, vy); ctx.lineTo(ox, oy); ctx.lineTo(hx, hy);
        const hl = Math.min(18, Math.max(9, ctx.lineWidth * 3.8));
        const drawHead = (ax, ay, bx, by) => {
          const ang = Math.atan2(by - ay, bx - ax);
          ctx.moveTo(bx - hl * Math.cos(ang - Math.PI / 6.5), by - hl * Math.sin(ang - Math.PI / 6.5));
          ctx.lineTo(bx, by);
          ctx.lineTo(bx - hl * Math.cos(ang + Math.PI / 6.5), by - hl * Math.sin(ang + Math.PI / 6.5));
        };
        drawHead(ox, oy, vx, vy);
        drawHead(ox, oy, hx, hy);
      }
      ctx.stroke();
    } else if (item.k === 'math' && typeof Path2D !== 'undefined') {
      const paths = buildMathStampPaths(item);
      for (const d of paths) {
        ctx.stroke(new Path2D(d));
      }
    } else if (item.k === 'solid3d' && typeof Path2D !== 'undefined') {
      const style = item.st || 'dashed';
      const geo = buildSolid3dGeometry(item);
      const col = colorOverride || item.c || '#1e293b';
      const baseOp = item.op != null ? Number(item.op) : 1;
      if (style === 'shaded') {
        ctx.fillStyle = col;
        for (const sf of geo.shadeFills) {
          ctx.globalAlpha = sf.opacity * baseOp;
          ctx.fill(new Path2D(sf.d));
        }
        if (geo.hatchPaths.length) {
          ctx.save();
          ctx.setLineDash([]);
          ctx.lineWidth = Math.max(0.8, sw * 0.52);
          ctx.globalAlpha = baseOp * 0.30;
          for (const hp of geo.hatchPaths) ctx.stroke(new Path2D(hp));
          ctx.restore();
        }
      }
      if (geo.backPaths.length) {
        ctx.save();
        ctx.globalAlpha = style === 'wire' ? baseOp : baseOp * 0.72;
        ctx.lineWidth = style === 'wire' ? sw : Math.max(1.3, sw * 0.88);
        if (style !== 'wire' || item.dash) {
          ctx.setLineDash([Math.max(5, sw * 2.3), Math.max(4, sw * 1.8)]);
        } else {
          ctx.setLineDash([]);
        }
        for (const bp of geo.backPaths) ctx.stroke(new Path2D(bp));
        ctx.restore();
      }
      if (geo.frontPaths.length) {
        ctx.save();
        ctx.globalAlpha = baseOp;
        ctx.lineWidth = sw;
        if (!item.dash) ctx.setLineDash([]);
        for (const fp of geo.frontPaths) ctx.stroke(new Path2D(fp));
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function hitTestShapeOrStamp(item, x, y, radius = 14) {
    if (!item) return false;
    const tol = radius + Number(item.sw || 2.4) * 0.5;
    const inv = hasLocalTransform(item) ? inverseTransformPtByItem(x, y, item) : { x, y };
    const lx = inv.x;
    const ly = inv.y;
    if (item.k === 'shape') {
      const p = item.pts || [];
      if ((item.sh === 'line' || item.sh === 'arrow') && p.length >= 4) {
        return pointToSegmentDist(x, y, p[0], p[1], p[2], p[3]) <= tol;
      }
      if (item.sh === 'rect' && p.length >= 4) {
        const [rx, ry, rw, rh] = p;
        return (
          pointToSegmentDist(lx, ly, rx, ry, rx + rw, ry) <= tol ||
          pointToSegmentDist(lx, ly, rx + rw, ry, rx + rw, ry + rh) <= tol ||
          pointToSegmentDist(lx, ly, rx + rw, ry + rh, rx, ry + rh) <= tol ||
          pointToSegmentDist(lx, ly, rx, ry + rh, rx, ry) <= tol
        );
      }
      if (item.sh === 'triangle' && p.length >= 6) {
        return (
          pointToSegmentDist(x, y, p[0], p[1], p[2], p[3]) <= tol ||
          pointToSegmentDist(x, y, p[2], p[3], p[4], p[5]) <= tol ||
          pointToSegmentDist(x, y, p[4], p[5], p[0], p[1]) <= tol
        );
      }
      if (item.sh === 'ellipse' && p.length >= 4) {
        const [cx, cy, rx, ry] = p;
        const rAvg = Math.max(1, (rx + ry) / 2);
        const norm = Math.hypot((lx - cx) / Math.max(1, rx), (ly - cy) / Math.max(1, ry));
        return Math.abs(norm - 1) * rAvg <= tol;
      }
      if (item.sh === 'axes' && p.length >= 6) {
        return (
          pointToSegmentDist(x, y, p[0], p[1], p[2], p[3]) <= tol ||
          pointToSegmentDist(x, y, p[2], p[3], p[4], p[5]) <= tol
        );
      }
    } else if (item.k === 'math' && Array.isArray(item.box)) {
      const [bx, by, bw, bh] = item.box;
      return lx >= bx - tol && lx <= bx + bw + tol && ly >= by - tol && ly <= by + bh + tol;
    } else if (item.k === 'solid3d' && Array.isArray(item.box)) {
      const [bx, by, bw, bh] = item.box;
      if (lx < bx - tol || lx > bx + bw + tol || ly < by - tol || ly > by + bh + tol) return false;
      const geo = buildSolid3dGeometry(item);
      const allPolys = geo.frontPolys.concat(geo.backPolys);
      for (let i = 0; i < allPolys.length; i++) {
        const poly = allPolys[i];
        for (let j = 0; j < poly.length - 1; j++) {
          if (pointToSegmentDist(lx, ly, poly[j].x, poly[j].y, poly[j + 1].x, poly[j + 1].y) <= tol) {
            return true;
          }
        }
      }
      return false;
    }
    return false;
  }

  function getShapeLabel(item) {
    if (!item) return 'Şekil';
    if (item.k === 'math') {
      const f = MATH_STAMP_LIST.find(m => m.sym === item.sym);
      return f ? f.label : 'Yapı';
    }
    if (item.k === 'solid3d') {
      const f = SOLID3D_LIST.find(s => s.sh === item.sh);
      return f ? f.label : '3B Cisim';
    }
    const map = {
      line: 'Düz Çizgi',
      arrow: 'Ok',
      rect: 'Dikdörtgen',
      triangle: 'Üçgen',
      ellipse: 'Daire / Elips',
      axes: 'X–Y Ekseni'
    };
    return map[item.sh] || 'Şekil';
  }

  function sampleCubic(p0, p1, p2, p3, steps = 10) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const x = mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x;
      const y = mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y;
      out.push({ x: round1(x), y: round1(y) });
    }
    return out;
  }

  function sampleQuad(p0, p1, p2, steps = 14) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      out.push({
        x: round1(mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x),
        y: round1(mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y)
      });
    }
    return out;
  }

  function arrowHeadSegments(x1, y1, x2, y2, headLen) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const a1 = angle - Math.PI / 6.5;
    const a2 = angle + Math.PI / 6.5;
    return [
      { x: round1(x2 - headLen * Math.cos(a1)), y: round1(y2 - headLen * Math.sin(a1)) },
      { x: round1(x2), y: round1(y2) },
      { x: round1(x2 - headLen * Math.cos(a2)), y: round1(y2 - headLen * Math.sin(a2)) }
    ];
  }

  function shapeOrStampToPolylines(item) {
    if (!item) return [];
    const sw = Number(item.sw || 2.4);
    if (item.k === 'shape') {
      const p = item.pts || [];
      if (item.sh === 'line' && p.length >= 4) {
        return [[{ x: p[0], y: p[1] }, { x: p[2], y: p[3] }]];
      }
      if (item.sh === 'arrow' && p.length >= 4) {
        const hl = Math.min(20, Math.max(10, sw * 4.2));
        return [
          [{ x: p[0], y: p[1] }, { x: p[2], y: p[3] }],
          arrowHeadSegments(p[0], p[1], p[2], p[3], hl)
        ];
      }
      if (item.sh === 'rect' && p.length >= 4) {
        const [rx, ry, rw, rh] = p;
        return [[
          { x: rx, y: ry },
          { x: rx + rw, y: ry },
          { x: rx + rw, y: ry + rh },
          { x: rx, y: ry + rh },
          { x: rx, y: ry }
        ]];
      }
      if (item.sh === 'triangle' && p.length >= 6) {
        return [[
          { x: p[0], y: p[1] },
          { x: p[2], y: p[3] },
          { x: p[4], y: p[5] },
          { x: p[0], y: p[1] }
        ]];
      }
      if (item.sh === 'ellipse' && p.length >= 4) {
        const [cx, cy, rx, ry] = p;
        const n = 48;
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const ang = (i / n) * Math.PI * 2;
          pts.push({ x: round1(cx + rx * Math.cos(ang)), y: round1(cy + ry * Math.sin(ang)) });
        }
        return [pts];
      }
      if (item.sh === 'axes' && p.length >= 6) {
        const [vx, vy, ox, oy, hx, hy] = p;
        const hl = Math.min(18, Math.max(9, sw * 3.8));
        return [
          [{ x: vx, y: vy }, { x: ox, y: oy }, { x: hx, y: hy }],
          arrowHeadSegments(ox, oy, vx, vy, hl),
          arrowHeadSegments(ox, oy, hx, hy, hl)
        ];
      }
    } else if (item.k === 'math' && Array.isArray(item.box)) {
      const [x, y, w, h] = item.box;
      const r = x + w, b = y + h, cy = y + h / 2;
      if (item.sym === 'matrix_bracket') {
        const arm = Math.min(20, Math.max(10, w * 0.11));
        return [
          [{ x: round1(x + arm), y }, { x, y }, { x, y: b }, { x: round1(x + arm), y: b }],
          [{ x: round1(r - arm), y }, { x: r, y }, { x: r, y: b }, { x: round1(r - arm), y: b }]
        ];
      }
      if (item.sym === 'curly_brace') {
        const arm = Math.min(20, Math.max(12, w * 0.11));
        const lx = x + arm, rx = r - arm, q = h * 0.18;
        const leftPts = [
          ...sampleCubic({ x: lx, y }, { x: x + arm * 0.25, y }, { x: x + arm * 0.35, y: y + q }, { x: x + arm * 0.35, y: cy - q * 0.8 }, 8),
          ...sampleCubic({ x: x + arm * 0.35, y: cy - q * 0.8 }, { x: x + arm * 0.35, y: cy - 4 }, { x, y: cy }, { x, y: cy }, 6).slice(1),
          ...sampleCubic({ x, y: cy }, { x, y: cy }, { x: x + arm * 0.35, y: cy + 4 }, { x: x + arm * 0.35, y: cy + q * 0.8 }, 6).slice(1),
          ...sampleCubic({ x: x + arm * 0.35, y: cy + q * 0.8 }, { x: x + arm * 0.35, y: b - q }, { x: x + arm * 0.25, y: b }, { x: lx, y: b }, 8).slice(1)
        ];
        const rightPts = [
          ...sampleCubic({ x: rx, y }, { x: r - arm * 0.25, y }, { x: r - arm * 0.35, y: y + q }, { x: r - arm * 0.35, y: cy - q * 0.8 }, 8),
          ...sampleCubic({ x: r - arm * 0.35, y: cy - q * 0.8 }, { x: r - arm * 0.35, y: cy - 4 }, { x: r, y: cy }, { x: r, y: cy }, 6).slice(1),
          ...sampleCubic({ x: r, y: cy }, { x: r, y: cy }, { x: r - arm * 0.35, y: cy + 4 }, { x: r - arm * 0.35, y: cy + q * 0.8 }, 6).slice(1),
          ...sampleCubic({ x: r - arm * 0.35, y: cy + q * 0.8 }, { x: r - arm * 0.35, y: b - q }, { x: r - arm * 0.25, y: b }, { x: rx, y: b }, 8).slice(1)
        ];
        return [leftPts, rightPts];
      }
      if (item.sym === 'paren_pair') {
        const arm = Math.min(22, Math.max(12, w * 0.12));
        return [
          sampleQuad({ x: x + arm, y }, { x: x - arm * 0.35, y: cy }, { x: x + arm, y: b }, 16),
          sampleQuad({ x: r - arm, y }, { x: r + arm * 0.35, y: cy }, { x: r - arm, y: b }, 16)
        ];
      }
      if (item.sym === 'sqrt') {
        const hookX = x + Math.min(24, w * 0.14);
        const dipX = x + Math.min(44, w * 0.24);
        const riseX = x + Math.min(62, w * 0.33);
        return [[
          { x, y: round1(y + h * 0.56) },
          { x: round1(hookX), y: round1(y + h * 0.46) },
          { x: round1(dipX), y: b },
          { x: round1(riseX), y },
          { x: r, y }
        ]];
      }
      if (item.sym === 'fraction') {
        return [[{ x, y: round1(cy) }, { x: r, y: round1(cy) }]];
      }
      if (item.sym === 'coord_axes') {
        const ox = round1(x + w * 0.5), oy = round1(y + h * 0.5);
        return [
          [{ x, y: oy }, { x: r, y: oy }],
          [{ x: ox, y: b }, { x: ox, y }],
          arrowHeadSegments(x, oy, r, oy, 10),
          arrowHeadSegments(ox, b, ox, y, 10)
        ];
      }
    } else if (item.k === 'solid3d' && Array.isArray(item.box)) {
      const geo = buildSolid3dGeometry(item);
      return geo.frontPolys.concat(geo.backPolys);
    }
    return [];
  }

  function applyTransformToPolys(polys, item) {
    if (!hasLocalTransform(item)) return polys;
    return polys.map(poly => poly.map(pt => transformPtByItem(pt, item)));
  }

  function shapeOrStampToStyledPolylines(item) {
    if (!item) return [];
    if (item.k === 'solid3d' && Array.isArray(item.box)) {
      const geo = buildSolid3dGeometry(item);
      const isWire = item.st === 'wire';
      const out = [];
      applyTransformToPolys(geo.frontPolys, item).forEach(pts => out.push({ pts, dash: Boolean(item.dash) }));
      applyTransformToPolys(geo.backPolys, item).forEach(pts => out.push({ pts, dash: !isWire || Boolean(item.dash) }));
      return out;
    }
    return applyTransformToPolys(shapeOrStampToPolylines(item), item).map(pts => ({ pts, dash: Boolean(item.dash) }));
  }

  function splitPolylineByCircle(pts, cx, cy, r) {
    if (!Array.isArray(pts) || pts.length < 2) return [];
    const rSq = r * r;
    const isClosed = pts.length >= 4 && dist(pts[0], pts[pts.length - 1]) < 0.8;
    const pieces = [];
    let current = [];

    const pushCurrent = () => {
      if (current.length >= 2 && pathLength(current) >= 1.5) {
        pieces.push(current);
      }
      current = [];
    };

    const appendPt = (pt) => {
      if (!current.length) {
        current.push({ x: round1(pt.x), y: round1(pt.y) });
      } else {
        const last = current[current.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) > 0.25) {
          current.push({ x: round1(pt.x), y: round1(pt.y) });
        }
      }
    };

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const fx = a.x - cx;
      const fy = a.y - cy;
      const aIn = (fx * fx + fy * fy) <= rSq;
      const bx = b.x - cx;
      const by = b.y - cy;
      const bIn = (bx * bx + by * by) <= rSq;
      const segLenSq = dx * dx + dy * dy;

      if (aIn && bIn) {
        pushCurrent();
        continue;
      }
      if (segLenSq < 1e-6) {
        if (!aIn) appendPt(a);
        continue;
      }

      const qa = segLenSq;
      const qb = 2 * (fx * dx + fy * dy);
      const qc = fx * fx + fy * fy - rSq;
      const disc = qb * qb - 4 * qa * qc;

      if (disc <= 0) {
        appendPt(a);
        appendPt(b);
        continue;
      }

      const sqrtD = Math.sqrt(disc);
      const t1 = (-qb - sqrtD) / (2 * qa);
      const t2 = (-qb + sqrtD) / (2 * qa);

      if (t2 <= 0 || t1 >= 1) {
        appendPt(a);
        appendPt(b);
      } else if (t1 <= 0 && t2 >= 1) {
        pushCurrent();
      } else if (t1 > 0 && t1 < 1 && t2 >= 1) {
        // A outside, B inside
        appendPt(a);
        appendPt({ x: a.x + t1 * dx, y: a.y + t1 * dy });
        pushCurrent();
      } else if (t1 <= 0 && t2 > 0 && t2 < 1) {
        // A inside, B outside
        pushCurrent();
        appendPt({ x: a.x + t2 * dx, y: a.y + t2 * dy });
        appendPt(b);
      } else if (t1 > 0 && t2 < 1) {
        // Both outside, circle cuts through middle
        appendPt(a);
        appendPt({ x: a.x + t1 * dx, y: a.y + t1 * dy });
        pushCurrent();
        appendPt({ x: a.x + t2 * dx, y: a.y + t2 * dy });
        appendPt(b);
      }
    }
    pushCurrent();

    // Kapalı şekil başlangıç noktasından kesilmediyse son ve ilk parçayı tek akıcı zincirde birleştir
    if (isClosed && pieces.length >= 2) {
      const first = pieces[0];
      const last = pieces[pieces.length - 1];
      if (dist(last[last.length - 1], first[0]) < 1.2) {
        pieces[0] = last.concat(first.slice(1));
        pieces.pop();
      }
    }
    return pieces;
  }

  function computeTransformedBoxBounds(x, y, w, h, item) {
    if (!hasLocalTransform(item)) {
      return { minX: x, minY: y, maxX: x + w, maxY: y + h, w, h };
    }
    const corners = [
      transformPtByItem({ x, y }, item),
      transformPtByItem({ x: x + w, y }, item),
      transformPtByItem({ x: x + w, y: y + h }, item),
      transformPtByItem({ x, y: y + h }, item)
    ];
    const xs = corners.map(c => c.x);
    const ys = corners.map(c => c.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function getShapeOrStampBounds(item) {
    if (!item) return null;
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box) && item.box.length >= 4) {
      const [x, y, w, h] = item.box;
      return computeTransformedBoxBounds(x, y, w, h, item);
    }
    if (item.k === 'shape') {
      const p = item.pts || [];
      if ((item.sh === 'line' || item.sh === 'arrow') && p.length >= 4) {
        const minX = Math.min(p[0], p[2]), maxX = Math.max(p[0], p[2]);
        const minY = Math.min(p[1], p[3]), maxY = Math.max(p[1], p[3]);
        return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
      }
      if (item.sh === 'rect' && p.length >= 4) {
        return computeTransformedBoxBounds(p[0], p[1], p[2], p[3], item);
      }
      if ((item.sh === 'triangle' || item.sh === 'axes') && p.length >= 6) {
        const xs = [p[0], p[2], p[4]], ys = [p[1], p[3], p[5]];
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
      }
      if (item.sh === 'ellipse' && p.length >= 4) {
        const [cx, cy, rx, ry] = p;
        return computeTransformedBoxBounds(cx - rx, cy - ry, rx * 2, ry * 2, item);
      }
    }
    return null;
  }

  function translateShapeOrStamp(item, dx, dy) {
    if (!item) return;
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box)) {
      item.box[0] = round1(item.box[0] + dx);
      item.box[1] = round1(item.box[1] + dy);
    } else if (item.k === 'shape' && Array.isArray(item.pts)) {
      const p = item.pts;
      if (item.sh === 'rect' || item.sh === 'ellipse') {
        p[0] = round1(p[0] + dx);
        p[1] = round1(p[1] + dy);
      } else {
        for (let i = 0; i + 1 < p.length; i += 2) {
          p[i] = round1(p[i] + dx);
          p[i + 1] = round1(p[i + 1] + dy);
        }
      }
    }
  }

  function scaleShapeOrStamp(item, ox, oy, sx, sy) {
    if (!item) return;
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box)) {
      const [x, y, w, h] = item.box;
      const nx1 = ox + (x - ox) * sx;
      const ny1 = oy + (y - oy) * sy;
      const nx2 = ox + (x + w - ox) * sx;
      const ny2 = oy + (y + h - oy) * sy;
      const minSize = item.k === 'solid3d' ? 24 : 16;
      item.box = [
        round1(Math.min(nx1, nx2)),
        round1(Math.min(ny1, ny2)),
        round1(Math.max(minSize, Math.abs(nx2 - nx1))),
        round1(Math.max(item.k === 'solid3d' ? 24 : 12, Math.abs(ny2 - ny1)))
      ];
    } else if (item.k === 'shape' && Array.isArray(item.pts)) {
      const p = item.pts;
      if (item.sh === 'rect' && p.length >= 4) {
        const nx1 = ox + (p[0] - ox) * sx;
        const ny1 = oy + (p[1] - oy) * sy;
        const nx2 = ox + (p[0] + p[2] - ox) * sx;
        const ny2 = oy + (p[1] + p[3] - oy) * sy;
        item.pts = [
          round1(Math.min(nx1, nx2)),
          round1(Math.min(ny1, ny2)),
          round1(Math.max(8, Math.abs(nx2 - nx1))),
          round1(Math.max(8, Math.abs(ny2 - ny1)))
        ];
      } else if (item.sh === 'ellipse' && p.length >= 4) {
        item.pts = [
          round1(ox + (p[0] - ox) * sx),
          round1(oy + (p[1] - oy) * sy),
          round1(Math.max(6, Math.abs(p[2] * sx))),
          round1(Math.max(6, Math.abs(p[3] * sy)))
        ];
      } else {
        for (let i = 0; i + 1 < p.length; i += 2) {
          p[i] = round1(ox + (p[i] - ox) * sx);
          p[i + 1] = round1(oy + (p[i + 1] - oy) * sy);
        }
      }
    }
  }

  /* ========================================================================
     ✨ ŞEKLİ TAMAMLA (BOŞLUK & KÖŞE KAPATICI)
     ======================================================================== */
  function outwardTangent(pts, isStart) {
    if (!pts || pts.length < 2) return { x: 1, y: 0 };
    const endPt = isStart ? pts[0] : pts[pts.length - 1];
    let refPt = isStart ? pts[1] : pts[pts.length - 2];
    if (pts.length > 2) {
      let acc = 0;
      if (isStart) {
        for (let i = 1; i < pts.length; i++) {
          acc += dist(pts[i - 1], pts[i]);
          refPt = pts[i];
          if (acc >= 14) break;
        }
      } else {
        for (let i = pts.length - 2; i >= 0; i--) {
          acc += dist(pts[i + 1], pts[i]);
          refPt = pts[i];
          if (acc >= 14) break;
        }
      }
    }
    const dx = endPt.x - refPt.x;
    const dy = endPt.y - refPt.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return { x: 1, y: 0 };
    return { x: dx / len, y: dy / len };
  }

  function intersectLines(p1, d1, p2, d2) {
    const cross = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(cross) < 0.18) return null;
    const rx = p2.x - p1.x;
    const ry = p2.y - p1.y;
    const t = (rx * d2.y - ry * d2.x) / cross;
    const u = (rx * d1.y - ry * d1.x) / cross;
    return {
      x: p1.x + d1.x * t,
      y: p1.y + d1.y * t,
      t,
      u
    };
  }

  function closestPointOnSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return { x: ax, y: ay, t: 0, dist: Math.hypot(px - ax, py - ay) };
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx;
    const qy = ay + t * dy;
    return { x: qx, y: qy, t, dist: Math.hypot(px - qx, py - qy) };
  }

  function moveOrExtendEndpoint(obj, which, targetPt) {
    const tPt = { x: round1(targetPt.x), y: round1(targetPt.y) };
    if (obj.kind === 'line') {
      if (which === 'start') obj.pts[0] = tPt;
      else obj.pts[obj.pts.length - 1] = tPt;
      obj.dirty = true;
      return;
    }
    const cur = which === 'start' ? obj.pts[0] : obj.pts[obj.pts.length - 1];
    const d = dist(cur, tPt);
    if (d < 0.4) return;
    if (obj.pts.length === 2 || d <= 6) {
      if (which === 'start') obj.pts[0] = tPt;
      else obj.pts[obj.pts.length - 1] = tPt;
    } else {
      if (which === 'start') obj.pts.unshift(tPt);
      else obj.pts.push(tPt);
    }
    obj.dirty = true;
  }

  function completeSelectedShapes(docItems, selectedIds, selectionBounds, decodeStrokePts, encodeStrokePts) {
    if (!Array.isArray(docItems) || !selectedIds || !selectedIds.size || !selectionBounds) {
      return { changes: 0, items: docItems };
    }
    const diag = Math.hypot(selectionBounds.w || 0, selectionBounds.h || 0);
    const tol = Math.min(32, Math.max(10, diag * 0.12));

    const working = [];
    const staticSegs = [];

    for (let idx = 0; idx < docItems.length; idx++) {
      const it = docItems[idx];
      if (!selectedIds.has(it.id)) continue;

      if (it.k === 'shape' && it.sh === 'line' && Array.isArray(it.pts) && it.pts.length >= 4) {
        working.push({
          docIdx: idx,
          item: it,
          kind: 'line',
          pts: [{ x: it.pts[0], y: it.pts[1] }, { x: it.pts[2], y: it.pts[3] }],
          closed: false,
          dirty: false
        });
      } else if (it.k === 'stroke' && it.t !== 'highlighter' && typeof decodeStrokePts === 'function') {
        const raw = decodeStrokePts(it);
        if (raw.length >= 2) {
          const isClosed = raw.length >= 4 && dist(raw[0], raw[raw.length - 1]) <= 2.5;
          working.push({
            docIdx: idx,
            item: it,
            kind: 'stroke',
            pts: raw.map(p => ({ x: p.x, y: p.y })),
            closed: isClosed,
            dirty: false
          });
        }
      } else {
        const polys = shapeOrStampToPolylines(it);
        for (const poly of polys) {
          for (let j = 0; j < poly.length - 1; j++) {
            staticSegs.push({ a: poly[j], b: poly[j + 1], docIdx: idx });
          }
        }
      }
    }

    let changes = 0;

    // 3) Başlangıcı ve bitişi yakın tek çizgiyi kapalı çokgene çevir
    for (let i = 0; i < working.length; i++) {
      const obj = working[i];
      if (obj.closed || obj.kind !== 'stroke' || obj.pts.length < 3) continue;
      const totalLen = pathLength(obj.pts);
      const gap = dist(obj.pts[0], obj.pts[obj.pts.length - 1]);
      if (totalLen > tol * 2.1 && gap <= tol && gap > 0.8) {
        const dStart = outwardTangent(obj.pts, true);
        const dEnd = outwardTangent(obj.pts, false);
        const hit = intersectLines(obj.pts[0], dStart, obj.pts[obj.pts.length - 1], dEnd);
        let corner;
        if (hit && hit.t >= -4 && hit.u >= -4 && dist(obj.pts[0], hit) <= tol * 1.15 && dist(obj.pts[obj.pts.length - 1], hit) <= tol * 1.15) {
          corner = { x: round1(hit.x), y: round1(hit.y) };
        } else {
          corner = {
            x: round1((obj.pts[0].x + obj.pts[obj.pts.length - 1].x) / 2),
            y: round1((obj.pts[0].y + obj.pts[obj.pts.length - 1].y) / 2)
          };
        }
        moveOrExtendEndpoint(obj, 'start', corner);
        moveOrExtendEndpoint(obj, 'end', corner);
        obj.closed = true;
        changes++;
      }
    }

    // Açık uç noktaları topla
    const endpoints = [];
    for (let i = 0; i < working.length; i++) {
      const obj = working[i];
      if (obj.closed) continue;
      endpoints.push({
        wIdx: i,
        which: 'start',
        pt: obj.pts[0],
        dir: outwardTangent(obj.pts, true),
        snapped: false
      });
      endpoints.push({
        wIdx: i,
        which: 'end',
        pt: obj.pts[obj.pts.length - 1],
        dir: outwardTangent(obj.pts, false),
        snapped: false
      });
    }

    // 1) Birbirine yakın açık uç noktaları (2'li veya 3'lü küp köşesi dahil) ortak köşede birleştir
    const visited = new Array(endpoints.length).fill(false);
    for (let i = 0; i < endpoints.length; i++) {
      if (visited[i]) continue;
      const cluster = [i];
      visited[i] = true;
      for (let q = 0; q < cluster.length; q++) {
        const cur = endpoints[cluster[q]];
        for (let j = 0; j < endpoints.length; j++) {
          if (visited[j]) continue;
          const cand = endpoints[j];
          if (cand.wIdx === cur.wIdx) continue;
          if (dist(cur.pt, cand.pt) <= tol) {
            // Kümenin aşırı büyümesini engelle
            const withinAll = cluster.every(ci => dist(endpoints[ci].pt, cand.pt) <= tol * 1.45);
            if (withinAll) {
              visited[j] = true;
              cluster.push(j);
            }
          }
        }
      }
      if (cluster.length < 2) continue;

      let joinPt = null;
      if (cluster.length === 2) {
        const eA = endpoints[cluster[0]];
        const eB = endpoints[cluster[1]];
        const hit = intersectLines(eA.pt, eA.dir, eB.pt, eB.dir);
        if (hit && hit.t >= -6 && hit.u >= -6 && dist(eA.pt, hit) <= tol * 1.2 && dist(eB.pt, hit) <= tol * 1.2) {
          joinPt = { x: round1(hit.x), y: round1(hit.y) };
        }
      }
      if (!joinPt) {
        let sx = 0, sy = 0;
        for (const ci of cluster) {
          sx += endpoints[ci].pt.x;
          sy += endpoints[ci].pt.y;
        }
        joinPt = { x: round1(sx / cluster.length), y: round1(sy / cluster.length) };
      }

      for (const ci of cluster) {
        const ep = endpoints[ci];
        moveOrExtendEndpoint(working[ep.wIdx], ep.which, joinPt);
        ep.pt = joinPt;
        ep.snapped = true;
      }
      changes++;
    }

    // 2) Kalan açık uç noktaları başka kenar doğrusuna veya uzantısına uzatıp kapat
    const getAllTargetSegments = (excludeDocIdx) => {
      const segs = [];
      for (const s of staticSegs) {
        if (s.docIdx !== excludeDocIdx) segs.push(s);
      }
      for (let i = 0; i < working.length; i++) {
        const obj = working[i];
        if (obj.docIdx === excludeDocIdx) continue;
        const pts = obj.pts;
        for (let j = 0; j < pts.length - 1; j++) {
          segs.push({ a: pts[j], b: pts[j + 1], docIdx: obj.docIdx });
        }
      }
      return segs;
    };

    for (let i = 0; i < endpoints.length; i++) {
      const ep = endpoints[i];
      if (ep.snapped) continue;
      const owner = working[ep.wIdx];
      const segs = getAllTargetSegments(owner.docIdx);
      if (!segs.length) continue;

      let bestPt = null;
      let bestScore = Infinity;

      for (let s = 0; s < segs.length; s++) {
        const { a, b } = segs[s];
        const segLen = dist(a, b);
        if (segLen < 2) continue;

        // 2a: Doğrudan kenara en yakın nokta
        const proj = closestPointOnSegment(ep.pt.x, ep.pt.y, a.x, a.y, b.x, b.y);
        if (proj.dist <= tol && proj.dist > 0.8 && proj.dist < bestScore) {
          bestScore = proj.dist;
          bestPt = { x: proj.x, y: proj.y };
        }

        // 2b: Uç doğrultusunun kenar doğrusuna (veya küçük uzantısına) ileri kesişimi
        const segDir = { x: (b.x - a.x) / segLen, y: (b.y - a.y) / segLen };
        const hit = intersectLines(ep.pt, ep.dir, a, segDir);
        if (hit && hit.t >= -4 && hit.t <= tol * 1.35) {
          const marginU = Math.min(tol * 0.45, segLen * 0.2);
          if (hit.u >= -marginU && hit.u <= segLen + marginU) {
            const dHit = dist(ep.pt, hit);
            // İleri uzantı düzlüğü koruduğu için hafif öncelikli
            const score = dHit * 0.82;
            if (dHit <= tol * 1.25 && dHit > 0.8 && score < bestScore) {
              bestScore = score;
              bestPt = { x: hit.x, y: hit.y };
            }
          }
        }
      }

      if (bestPt) {
        moveOrExtendEndpoint(owner, ep.which, bestPt);
        ep.snapped = true;
        changes++;
      }
    }

    if (!changes) return { changes: 0, items: docItems };

    const nextItems = docItems.slice();
    for (let i = 0; i < working.length; i++) {
      const obj = working[i];
      if (!obj.dirty) continue;
      if (obj.kind === 'line') {
        const copy = JSON.parse(JSON.stringify(obj.item));
        copy.pts = [
          round1(obj.pts[0].x),
          round1(obj.pts[0].y),
          round1(obj.pts[obj.pts.length - 1].x),
          round1(obj.pts[obj.pts.length - 1].y)
        ];
        nextItems[obj.docIdx] = copy;
      } else if (obj.kind === 'stroke' && typeof encodeStrokePts === 'function') {
        nextItems[obj.docIdx] = encodeStrokePts(obj.item, obj.pts);
      }
    }
    return { changes, items: nextItems };
  }

  function rotatePointAround(px, py, cx, cy, rad) {
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const dx = px - cx, dy = py - cy;
    return { x: round1(cx + dx * cos - dy * sin), y: round1(cy + dx * sin + dy * cos) };
  }

  function rotateShapeOrStamp(item, cx, cy, deg) {
    if (!item || !deg) return;
    const rad = (deg * Math.PI) / 180;
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box) && item.box.length >= 4) {
      const icx = item.box[0] + item.box[2] / 2;
      const icy = item.box[1] + item.box[3] / 2;
      const nr = rotatePointAround(icx, icy, cx, cy, rad);
      item.box[0] = round1(item.box[0] + (nr.x - icx));
      item.box[1] = round1(item.box[1] + (nr.y - icy));
      const nextRot = ((Number(item.rot || 0) + deg) % 360 + 360) % 360;
      if (Math.abs(nextRot) < 0.05 || Math.abs(nextRot - 360) < 0.05) delete item.rot;
      else item.rot = round1(nextRot);
      return;
    }
    if (item.k === 'shape' && Array.isArray(item.pts)) {
      const p = item.pts;
      if (item.sh === 'rect' && p.length >= 4) {
        const icx = p[0] + p[2] / 2;
        const icy = p[1] + p[3] / 2;
        const nr = rotatePointAround(icx, icy, cx, cy, rad);
        p[0] = round1(p[0] + (nr.x - icx));
        p[1] = round1(p[1] + (nr.y - icy));
        const nextRot = ((Number(item.rot || 0) + deg) % 360 + 360) % 360;
        if (Math.abs(nextRot) < 0.05 || Math.abs(nextRot - 360) < 0.05) delete item.rot;
        else item.rot = round1(nextRot);
      } else if (item.sh === 'ellipse' && p.length >= 4) {
        const nr = rotatePointAround(p[0], p[1], cx, cy, rad);
        p[0] = nr.x;
        p[1] = nr.y;
        const nextRot = ((Number(item.rot || 0) + deg) % 360 + 360) % 360;
        if (Math.abs(nextRot) < 0.05 || Math.abs(nextRot - 360) < 0.05) delete item.rot;
        else item.rot = round1(nextRot);
      } else {
        for (let i = 0; i + 1 < p.length; i += 2) {
          const nr = rotatePointAround(p[i], p[i + 1], cx, cy, rad);
          p[i] = nr.x;
          p[i + 1] = nr.y;
        }
      }
    }
  }

  function flipShapeOrStamp(item, cx, cy, axis) {
    if (!item) return;
    const isH = axis === 'x';
    if ((item.k === 'math' || item.k === 'solid3d') && Array.isArray(item.box) && item.box.length >= 4) {
      const icx = item.box[0] + item.box[2] / 2;
      const icy = item.box[1] + item.box[3] / 2;
      if (isH) {
        const ncx = 2 * cx - icx;
        item.box[0] = round1(ncx - item.box[2] / 2);
        if (item.fx) delete item.fx; else item.fx = 1;
      } else {
        const ncy = 2 * cy - icy;
        item.box[1] = round1(ncy - item.box[3] / 2);
        if (item.fy) delete item.fy; else item.fy = 1;
      }
      if (item.rot) {
        const nr = ((-Number(item.rot)) % 360 + 360) % 360;
        if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete item.rot;
        else item.rot = round1(nr);
      }
      return;
    }
    if (item.k === 'shape' && Array.isArray(item.pts)) {
      const p = item.pts;
      if (item.sh === 'rect' && p.length >= 4) {
        const icx = p[0] + p[2] / 2;
        const icy = p[1] + p[3] / 2;
        if (isH) {
          p[0] = round1((2 * cx - icx) - p[2] / 2);
          if (item.fx) delete item.fx; else item.fx = 1;
        } else {
          p[1] = round1((2 * cy - icy) - p[3] / 2);
          if (item.fy) delete item.fy; else item.fy = 1;
        }
        if (item.rot) {
          const nr = ((-Number(item.rot)) % 360 + 360) % 360;
          if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete item.rot;
          else item.rot = round1(nr);
        }
      } else if (item.sh === 'ellipse' && p.length >= 4) {
        if (isH) p[0] = round1(2 * cx - p[0]);
        else p[1] = round1(2 * cy - p[1]);
        if (item.rot) {
          const nr = ((-Number(item.rot)) % 360 + 360) % 360;
          if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete item.rot;
          else item.rot = round1(nr);
        }
      } else {
        for (let i = 0; i + 1 < p.length; i += 2) {
          if (isH) p[i] = round1(2 * cx - p[i]);
          else p[i + 1] = round1(2 * cy - p[i + 1]);
        }
      }
    }
  }

  window.soShapeSnap = {
    DEFAULT_SNAP_CATEGORIES,
    MATH_STAMP_LIST,
    SOLID3D_LIST,
    SOLID3D_STYLES,
    rdpSimplify,
    recognizeShape,
    createMathStamp,
    createSolid3d,
    renderShapeSvg,
    renderMathStampSvg,
    renderSolid3dSvg,
    drawShapePreviewOnCanvas,
    hitTestShapeOrStamp,
    shapeOrStampToPolylines,
    shapeOrStampToStyledPolylines,
    splitPolylineByCircle,
    getShapeOrStampBounds,
    translateShapeOrStamp,
    scaleShapeOrStamp,
    rotateShapeOrStamp,
    flipShapeOrStamp,
    completeSelectedShapes,
    getShapeLabel
  };
})();
