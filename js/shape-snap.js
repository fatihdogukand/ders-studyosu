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

  function renderShapeSvg(item, colorOverride = null) {
    const c = escAttr(colorOverride || item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const dashAttr = getDashAttr(item, sw);
    const common = `fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${dashAttr}`;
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

  function renderMathStampSvg(item, colorOverride = null) {
    const c = escAttr(colorOverride || item.c || '#1e293b');
    const sw = Number(item.sw || 2.4);
    const op = item.op != null ? Number(item.op) : 1;
    const idAttr = item.id ? ` data-item-id="${escAttr(item.id)}"` : '';
    const dashAttr = getDashAttr(item, sw);
    const paths = buildMathStampPaths(item);
    if (!paths.length) return '';
    return `<path${idAttr} d="${paths.join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"${dashAttr}/>`;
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
    }
    ctx.restore();
  }

  function hitTestShapeOrStamp(item, x, y, radius = 14) {
    if (!item) return false;
    const tol = radius + Number(item.sw || 2.4) * 0.5;
    if (item.k === 'shape') {
      const p = item.pts || [];
      if ((item.sh === 'line' || item.sh === 'arrow') && p.length >= 4) {
        return pointToSegmentDist(x, y, p[0], p[1], p[2], p[3]) <= tol;
      }
      if (item.sh === 'rect' && p.length >= 4) {
        const [rx, ry, rw, rh] = p;
        return (
          pointToSegmentDist(x, y, rx, ry, rx + rw, ry) <= tol ||
          pointToSegmentDist(x, y, rx + rw, ry, rx + rw, ry + rh) <= tol ||
          pointToSegmentDist(x, y, rx + rw, ry + rh, rx, ry + rh) <= tol ||
          pointToSegmentDist(x, y, rx, ry + rh, rx, ry) <= tol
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
        const norm = Math.hypot((x - cx) / Math.max(1, rx), (y - cy) / Math.max(1, ry));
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
      return x >= bx - tol && x <= bx + bw + tol && y >= by - tol && y <= by + bh + tol;
    }
    return false;
  }

  function getShapeLabel(item) {
    if (!item) return 'Şekil';
    if (item.k === 'math') {
      const f = MATH_STAMP_LIST.find(m => m.sym === item.sym);
      return f ? f.label : 'Yapı';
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
    }
    return [];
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

  function getShapeOrStampBounds(item) {
    if (!item) return null;
    if (item.k === 'math' && Array.isArray(item.box) && item.box.length >= 4) {
      const [x, y, w, h] = item.box;
      return { minX: x, minY: y, maxX: x + w, maxY: y + h, w, h };
    }
    if (item.k === 'shape') {
      const p = item.pts || [];
      if ((item.sh === 'line' || item.sh === 'arrow') && p.length >= 4) {
        const minX = Math.min(p[0], p[2]), maxX = Math.max(p[0], p[2]);
        const minY = Math.min(p[1], p[3]), maxY = Math.max(p[1], p[3]);
        return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
      }
      if (item.sh === 'rect' && p.length >= 4) {
        return { minX: p[0], minY: p[1], maxX: p[0] + p[2], maxY: p[1] + p[3], w: p[2], h: p[3] };
      }
      if ((item.sh === 'triangle' || item.sh === 'axes') && p.length >= 6) {
        const xs = [p[0], p[2], p[4]], ys = [p[1], p[3], p[5]];
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
      }
      if (item.sh === 'ellipse' && p.length >= 4) {
        const [cx, cy, rx, ry] = p;
        return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry, w: rx * 2, h: ry * 2 };
      }
    }
    return null;
  }

  function translateShapeOrStamp(item, dx, dy) {
    if (!item) return;
    if (item.k === 'math' && Array.isArray(item.box)) {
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
    if (item.k === 'math' && Array.isArray(item.box)) {
      const [x, y, w, h] = item.box;
      const nx1 = ox + (x - ox) * sx;
      const ny1 = oy + (y - oy) * sy;
      const nx2 = ox + (x + w - ox) * sx;
      const ny2 = oy + (y + h - oy) * sy;
      item.box = [
        round1(Math.min(nx1, nx2)),
        round1(Math.min(ny1, ny2)),
        round1(Math.max(16, Math.abs(nx2 - nx1))),
        round1(Math.max(12, Math.abs(ny2 - ny1)))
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

  window.soShapeSnap = {
    DEFAULT_SNAP_CATEGORIES,
    MATH_STAMP_LIST,
    rdpSimplify,
    recognizeShape,
    createMathStamp,
    renderShapeSvg,
    renderMathStampSvg,
    drawShapePreviewOnCanvas,
    hitTestShapeOrStamp,
    shapeOrStampToPolylines,
    splitPolylineByCircle,
    getShapeOrStampBounds,
    translateShapeOrStamp,
    scaleShapeOrStamp,
    getShapeLabel
  };
})();
