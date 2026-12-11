/* ==========================================================================
   SOHBET OKULU — FAZ 2C (v4.15.4): PARAMETRİK 2D X-Y, 3D X-Y-Z GRAFİK &
   DÜZENLENEBİLİR VEKTÖR TABLO STÜDYOSU (js/math-widgets.js)
   Hafif parametrik JSON (~0.5 KB) -> Temiz Inline SVG (Gece Modu, A4, HTML)
   ========================================================================== */
(function () {
  'use strict';

  const WIDGET_LIST = [
    {
      id: 'graph2d_raw',
      widget: 'graph2d',
      rawMode: true,
      icon: '📈',
      label: '2D Eksen (Ham)',
      desc: 'Temiz X–Y ekseni + ızgara, kalemle doldur',
      w: 320,
      h: 240
    },
    {
      id: 'graph2d_param',
      widget: 'graph2d',
      rawMode: false,
      icon: '📊',
      label: '2D Grafik (Parametrik)',
      desc: 'Aralık, nokta, kesikli iz düşüm ve eğri',
      w: 360,
      h: 260
    },
    {
      id: 'graph3d_raw',
      widget: 'graph3d',
      rawMode: true,
      icon: '🧭',
      label: '3D X–Y–Z (Ham)',
      desc: 'Temiz 3B eksen takımı, serbest çizim için',
      w: 320,
      h: 260
    },
    {
      id: 'graph3d_param',
      widget: 'graph3d',
      rawMode: false,
      icon: '🧊',
      label: '3D Grafik (İz Düşümlü)',
      desc: '(x,y,z) noktaları ve 3B kesikli iz düşüm kutusu',
      w: 360,
      h: 280
    },
    {
      id: 'table_raw',
      widget: 'table',
      rawMode: true,
      icon: '▦',
      label: 'Tablo (Ham Çizgi)',
      desc: 'Boş vektör hücreler, kalemle yazmak için',
      w: 340,
      h: 190
    },
    {
      id: 'table_hybrid',
      widget: 'table',
      rawMode: false,
      icon: '📋',
      label: 'Tablo (Hibrit Klavye+Kalem)',
      desc: 'Başlık/hücre yaz, boş kalanları kalemle doldur',
      w: 380,
      h: 210
    }
  ];

  const GRAPH3D_PRESETS = [
    { id: 'iso', label: 'İzometrik' },
    { id: 'eng', label: 'Standart Mühendislik' },
    { id: 'flat', label: 'Yatay Bakış' }
  ];

  function round1(n) {
    return Math.round(Number(n || 0) * 10) / 10;
  }

  function round2(n) {
    return Math.round(Number(n || 0) * 100) / 100;
  }

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0';
    if (Math.abs(n) < 1e-6) return '0';
    return Number.isInteger(n) ? String(n) : String(round2(n));
  }

  function defaultConfig(widget, rawMode = false) {
    if (widget === 'graph2d') {
      return {
        rawMode: Boolean(rawMode),
        quadrants: 4,
        xLabel: 'x',
        yLabel: 'y',
        xMin: -5,
        xMax: 5,
        xSteps: 5,
        yMin: -5,
        yMax: 5,
        ySteps: 5,
        showGrid: true,
        showTicks: !rawMode,
        showProjections: true,
        connect: 'line',
        points: rawMode ? [] : [{ x: 2, y: 3, lbl: 'A' }, { x: 4, y: 1, lbl: 'B' }]
      };
    }
    if (widget === 'graph3d') {
      return {
        rawMode: Boolean(rawMode),
        preset: 'iso',
        showNeg: true,
        xLabel: 'x',
        yLabel: 'y',
        zLabel: 'z',
        xMax: 5,
        yMax: 5,
        zMax: 5,
        showGrid: true,
        showProjBox: true,
        connect: 'none',
        points: rawMode ? [] : [{ x: 3, y: 2, z: 4, lbl: 'P' }]
      };
    }
    const rows = 4;
    const cols = 3;
    const cells = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        row.push(!rawMode && r === 0 ? `Sütun ${c + 1}` : '');
      }
      cells.push(row);
    }
    return {
      rawMode: Boolean(rawMode),
      rows,
      cols,
      headerRow: true,
      headerCol: false,
      cells
    };
  }

  function createWidget(widgetType, cx, cy, color = '#0284c7', sw = 2, customBox = null, opts = {}) {
    const rawMode = Boolean(opts.rawMode);
    const presetEntry = WIDGET_LIST.find(w => w.widget === widgetType && w.rawMode === rawMode)
      || WIDGET_LIST.find(w => w.widget === widgetType)
      || WIDGET_LIST[0];
    let box;
    if (Array.isArray(customBox) && customBox.length >= 4) {
      box = [
        round1(Math.max(4, customBox[0])),
        round1(Math.max(4, customBox[1])),
        round1(Math.max(120, customBox[2])),
        round1(Math.max(80, customBox[3]))
      ];
    } else {
      const w = presetEntry.w;
      const h = presetEntry.h;
      box = [round1(Math.max(4, cx - w / 2)), round1(Math.max(4, cy - h / 2)), w, h];
    }
    return {
      id: 'w_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      k: 'widget',
      widget: presetEntry.widget,
      r: 'g',
      c: color || '#0284c7',
      sw: Math.max(1.4, Math.min(3.5, Number(sw) || 2)),
      op: 1,
      box,
      cfg: defaultConfig(presetEntry.widget, rawMode)
    };
  }

  function getWidgetLabel(item) {
    if (!item) return 'Grafik';
    if (item.widget === 'graph2d') return item.cfg?.rawMode ? '2D Eksen (Ham)' : '2D X–Y Grafik';
    if (item.widget === 'graph3d') return item.cfg?.rawMode ? '3D Eksen (Ham)' : '3D X–Y–Z Grafik';
    if (item.widget === 'table') return item.cfg?.rawMode ? 'Vektör Tablo (Ham)' : 'Vektör Tablo';
    return 'Grafik / Tablo';
  }

  /* ---- Dönüşüm (Döndürme / Aynalama) Yardımcıları ---- */
  function hasTransform(item) {
    return Boolean(item && ((item.rot && Math.abs(Number(item.rot)) > 0.01) || item.fx || item.fy));
  }

  function getRawCenter(item) {
    const b = item?.box || [0, 0, 200, 140];
    return { x: b[0] + b[2] / 2, y: b[1] + b[3] / 2 };
  }

  function getTransformAttr(item) {
    if (!hasTransform(item)) return '';
    const c = getRawCenter(item);
    const rot = round1(Number(item.rot || 0));
    const sx = item.fx ? -1 : 1;
    const sy = item.fy ? -1 : 1;
    const parts = [`translate(${round1(c.x)} ${round1(c.y)})`];
    if (rot) parts.push(`rotate(${rot})`);
    if (sx !== 1 || sy !== 1) parts.push(`scale(${sx} ${sy})`);
    parts.push(`translate(${round1(-c.x)} ${round1(-c.y)})`);
    return ` transform="${parts.join(' ')}"`;
  }

  function transformPt(pt, item) {
    if (!hasTransform(item)) return pt;
    const c = getRawCenter(item);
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

  function inverseTransformPt(x, y, item) {
    if (!hasTransform(item)) return { x, y };
    const c = getRawCenter(item);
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
    return { x: c.x + dx * (item.fx ? -1 : 1), y: c.y + dy * (item.fy ? -1 : 1) };
  }

  function getWidgetBounds(item) {
    if (!item || !Array.isArray(item.box) || item.box.length < 4) return null;
    const [x, y, w, h] = item.box;
    if (!hasTransform(item)) {
      return { minX: x, minY: y, maxX: x + w, maxY: y + h, w, h };
    }
    const cs = [
      transformPt({ x, y }, item),
      transformPt({ x: x + w, y }, item),
      transformPt({ x: x + w, y: y + h }, item),
      transformPt({ x, y: y + h }, item)
    ];
    const xs = cs.map(p => p.x), ys = cs.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function hitTestWidget(item, x, y, radius = 8) {
    if (!item || !Array.isArray(item.box) || item.box.length < 4) return false;
    const inv = inverseTransformPt(x, y, item);
    const [bx, by, bw, bh] = item.box;
    return inv.x >= bx - radius && inv.x <= bx + bw + radius && inv.y >= by - radius && inv.y <= by + bh + radius;
  }

  function translateWidget(item, dx, dy) {
    if (!item || !Array.isArray(item.box)) return;
    item.box[0] = round1(item.box[0] + dx);
    item.box[1] = round1(item.box[1] + dy);
  }

  function scaleWidget(item, ox, oy, sx, sy) {
    if (!item || !Array.isArray(item.box)) return;
    const [x, y, w, h] = item.box;
    const nx1 = ox + (x - ox) * sx;
    const ny1 = oy + (y - oy) * sy;
    const nx2 = ox + (x + w - ox) * sx;
    const ny2 = oy + (y + h - oy) * sy;
    item.box = [
      round1(Math.min(nx1, nx2)),
      round1(Math.min(ny1, ny2)),
      round1(Math.max(110, Math.abs(nx2 - nx1))),
      round1(Math.max(76, Math.abs(ny2 - ny1)))
    ];
  }

  function rotateWidget(item, cx, cy, deg) {
    if (!item || !Array.isArray(item.box) || !deg) return;
    const rad = (deg * Math.PI) / 180;
    const icx = item.box[0] + item.box[2] / 2;
    const icy = item.box[1] + item.box[3] / 2;
    const dx = icx - cx, dy = icy - cy;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const ncx = cx + dx * cos - dy * sin;
    const ncy = cy + dx * sin + dy * cos;
    item.box[0] = round1(item.box[0] + (ncx - icx));
    item.box[1] = round1(item.box[1] + (ncy - icy));
    const nextRot = ((Number(item.rot || 0) + deg) % 360 + 360) % 360;
    if (Math.abs(nextRot) < 0.05 || Math.abs(nextRot - 360) < 0.05) delete item.rot;
    else item.rot = round1(nextRot);
  }

  function flipWidget(item, cx, cy, axis) {
    if (!item || !Array.isArray(item.box)) return;
    const icx = item.box[0] + item.box[2] / 2;
    const icy = item.box[1] + item.box[3] / 2;
    if (axis === 'x') {
      item.box[0] = round1((2 * cx - icx) - item.box[2] / 2);
      if (item.fx) delete item.fx; else item.fx = 1;
    } else {
      item.box[1] = round1((2 * cy - icy) - item.box[3] / 2);
      if (item.fy) delete item.fy; else item.fy = 1;
    }
    if (item.rot) {
      const nr = ((-Number(item.rot)) % 360 + 360) % 360;
      if (Math.abs(nr) < 0.05 || Math.abs(nr - 360) < 0.05) delete item.rot;
      else item.rot = round1(nr);
    }
  }

  function arrowHeadSvg(x1, y1, x2, y2, len = 8) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const a1 = ang - Math.PI * 0.82;
    const a2 = ang + Math.PI * 0.82;
    return `M${round1(x2 + Math.cos(a1) * len)} ${round1(y2 + Math.sin(a1) * len)} L${round1(x2)} ${round1(y2)} L${round1(x2 + Math.cos(a2) * len)} ${round1(y2 + Math.sin(a2) * len)}`;
  }

  /* ========================================================================
     1. 2D X–Y KOORDİNAT GRAFİĞİ SVG MOTORU & KOORDİNAT EŞLEME
     ======================================================================== */
  function getGraph2dMetrics(box, cfg) {
    const [bx, by, bw, bh] = box;
    const padL = cfg.quadrants === 1 ? 38 : 26;
    const padR = 26;
    const padT = 24;
    const padB = cfg.quadrants === 1 ? 34 : 24;
    const plotX = bx + padL;
    const plotY = by + padT;
    const plotW = Math.max(40, bw - padL - padR);
    const plotH = Math.max(40, bh - padT - padB);

    let xMin = Number(cfg.xMin);
    let xMax = Number(cfg.xMax);
    let yMin = Number(cfg.yMin);
    let yMax = Number(cfg.yMax);
    if (!Number.isFinite(xMin)) xMin = cfg.quadrants === 1 ? 0 : -5;
    if (!Number.isFinite(xMax) || xMax <= xMin) xMax = xMin + 10;
    if (!Number.isFinite(yMin)) yMin = cfg.quadrants === 1 ? 0 : -5;
    if (!Number.isFinite(yMax) || yMax <= yMin) yMax = yMin + 10;
    if (cfg.quadrants === 1) {
      if (xMin < 0) xMin = 0;
      if (yMin < 0) yMin = 0;
      if (xMax <= xMin) xMax = xMin + 5;
      if (yMax <= yMin) yMax = yMin + 5;
    }

    const toSvgX = (vx) => plotX + ((vx - xMin) / (xMax - xMin)) * plotW;
    const toSvgY = (vy) => plotY + plotH - ((vy - yMin) / (yMax - yMin)) * plotH;
    const fromSvgX = (sx) => xMin + ((sx - plotX) / plotW) * (xMax - xMin);
    const fromSvgY = (sy) => yMin + ((plotY + plotH - sy) / plotH) * (yMax - yMin);

    const axisX = (0 >= xMin && 0 <= xMax) ? toSvgX(0) : plotX;
    const axisY = (0 >= yMin && 0 <= yMax) ? toSvgY(0) : (plotY + plotH);

    return { plotX, plotY, plotW, plotH, xMin, xMax, yMin, yMax, toSvgX, toSvgY, fromSvgX, fromSvgY, axisX, axisY };
  }

  function buildSmoothCurvePath(svgPts) {
    if (svgPts.length < 2) return '';
    if (svgPts.length === 2) {
      return `M${round1(svgPts[0].x)} ${round1(svgPts[0].y)} L${round1(svgPts[1].x)} ${round1(svgPts[1].y)}`;
    }
    let d = `M${round1(svgPts[0].x)} ${round1(svgPts[0].y)}`;
    for (let i = 0; i < svgPts.length - 1; i++) {
      const p0 = svgPts[Math.max(0, i - 1)];
      const p1 = svgPts[i];
      const p2 = svgPts[i + 1];
      const p3 = svgPts[Math.min(svgPts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C${round1(cp1x)} ${round1(cp1y)} ${round1(cp2x)} ${round1(cp2y)} ${round1(p2.x)} ${round1(p2.y)}`;
    }
    return d;
  }

  function renderGraph2dSvg(item, displayColor) {
    const c = esc(displayColor || item.c || '#0284c7');
    const sw = Number(item.sw || 1.9);
    const [bx, by, bw, bh] = item.box;
    const cfg = { ...defaultConfig('graph2d', false), ...(item.cfg || {}) };
    const m = getGraph2dMetrics(item.box, cfg);
    const xSteps = Math.max(2, Math.min(20, Math.round(Number(cfg.xSteps) || 5)));
    const ySteps = Math.max(2, Math.min(20, Math.round(Number(cfg.ySteps) || 5)));
    const fontSize = Math.max(9, Math.min(11.5, Math.round(Math.min(bw, bh) * 0.044)));
    const parts = [];

    // İnce dış kart çerçevesi
    parts.push(`<rect x="${round1(bx)}" y="${round1(by)}" width="${round1(bw)}" height="${round1(bh)}" rx="8" fill="${c}" fill-opacity="0.025" stroke="${c}" stroke-opacity="0.24" stroke-width="1"/>`);

    // Izgara çizgileri
    if (cfg.showGrid) {
      const gLines = [];
      for (let i = 0; i <= xSteps; i++) {
        const vx = m.xMin + ((m.xMax - m.xMin) * i) / xSteps;
        const sx = round1(m.toSvgX(vx));
        gLines.push(`M${sx} ${round1(m.plotY)} L${sx} ${round1(m.plotY + m.plotH)}`);
      }
      for (let j = 0; j <= ySteps; j++) {
        const vy = m.yMin + ((m.yMax - m.yMin) * j) / ySteps;
        const sy = round1(m.toSvgY(vy));
        gLines.push(`M${round1(m.plotX)} ${sy} L${round1(m.plotX + m.plotW)} ${sy}`);
      }
      parts.push(`<path d="${gLines.join(' ')}" fill="none" stroke="${c}" stroke-opacity="0.16" stroke-width="0.9"/>`);
    }

    // X ve Y Ana Eksenler + Ok Uçları
    const xStart = round1(m.plotX - (cfg.quadrants === 1 ? 6 : 8));
    const xEnd = round1(m.plotX + m.plotW + 12);
    const yTop = round1(m.plotY - 12);
    const yBot = round1(m.plotY + m.plotH + (cfg.quadrants === 1 ? 6 : 8));
    const axX = round1(m.axisX);
    const axY = round1(m.axisY);
    const axisPath = `M${xStart} ${axY} L${xEnd} ${axY} ${arrowHeadSvg(xStart, axY, xEnd, axY, 7.5)} M${axX} ${yBot} L${axX} ${yTop} ${arrowHeadSvg(axX, yBot, axX, yTop, 7.5)}`;
    parts.push(`<path d="${axisPath}" fill="none" stroke="${c}" stroke-width="${round1(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`);

    // Eksen isimleri
    const xLbl = esc(cfg.xLabel || 'x');
    const yLbl = esc(cfg.yLabel || 'y');
    parts.push(`<text x="${round1(xEnd - 2)}" y="${round1(axY + (axY + 15 > by + bh ? -7 : 14))}" fill="${c}" font-size="${round1(fontSize + 1)}" font-weight="700" font-style="italic" text-anchor="end">${xLbl}</text>`);
    parts.push(`<text x="${round1(axX + 8)}" y="${round1(yTop + 8)}" fill="${c}" font-size="${round1(fontSize + 1)}" font-weight="700" font-style="italic" text-anchor="start">${yLbl}</text>`);

    // Adım çizgileri ve sayısal değerler (Parametrik modda)
    if (!cfg.rawMode && cfg.showTicks !== false) {
      const tickLines = [];
      const tickLabels = [];
      for (let i = 0; i <= xSteps; i++) {
        const vx = m.xMin + ((m.xMax - m.xMin) * i) / xSteps;
        if (cfg.quadrants === 4 && Math.abs(vx) < 1e-6) continue;
        const sx = round1(m.toSvgX(vx));
        tickLines.push(`M${sx} ${round1(axY - 3)} L${sx} ${round1(axY + 3)}`);
        tickLabels.push(`<text x="${sx}" y="${round1(axY + fontSize + 4)}" fill="${c}" fill-opacity="0.82" font-size="${round1(fontSize - 1)}" text-anchor="middle">${esc(fmtNum(vx))}</text>`);
      }
      for (let j = 0; j <= ySteps; j++) {
        const vy = m.yMin + ((m.yMax - m.yMin) * j) / ySteps;
        if (cfg.quadrants === 4 && Math.abs(vy) < 1e-6) continue;
        const sy = round1(m.toSvgY(vy));
        tickLines.push(`M${round1(axX - 3)} ${sy} L${round1(axX + 3)} ${sy}`);
        tickLabels.push(`<text x="${round1(axX - 6)}" y="${round1(sy + fontSize * 0.32)}" fill="${c}" fill-opacity="0.82" font-size="${round1(fontSize - 1)}" text-anchor="end">${esc(fmtNum(vy))}</text>`);
      }
      if (tickLines.length) {
        parts.push(`<path d="${tickLines.join(' ')}" fill="none" stroke="${c}" stroke-width="1.2" stroke-opacity="0.72"/>`);
      }
      parts.push(tickLabels.join(''));
      if (cfg.quadrants === 4 && 0 >= m.xMin && 0 <= m.xMax && 0 >= m.yMin && 0 <= m.yMax) {
        parts.push(`<text x="${round1(axX - 5)}" y="${round1(axY + fontSize + 2)}" fill="${c}" fill-opacity="0.72" font-size="${round1(fontSize - 1)}" text-anchor="end">0</text>`);
      }
    }

    // Noktalar, bağlantı doğru/eğrisi ve kesikli eksen iz düşümleri
    const pts = (!cfg.rawMode && Array.isArray(cfg.points)) ? cfg.points : [];
    const mapped = pts
      .filter(p => Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
      .map(p => ({
        vx: Number(p.x),
        vy: Number(p.y),
        lbl: String(p.lbl || '').trim(),
        x: m.toSvgX(Number(p.x)),
        y: m.toSvgY(Number(p.y))
      }));

    if (mapped.length >= 2 && cfg.connect && cfg.connect !== 'none') {
      const d = cfg.connect === 'curve'
        ? buildSmoothCurvePath(mapped)
        : mapped.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${round1(p.x)} ${round1(p.y)}`).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${round1(Math.max(1.8, sw * 1.05))}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }

    mapped.forEach(p => {
      const px = round1(p.x), py = round1(p.y);
      if (cfg.showProjections) {
        parts.push(`<path d="M${px} ${py} L${px} ${axY} M${px} ${py} L${axX} ${py}" fill="none" stroke="${c}" stroke-opacity="0.62" stroke-width="1.25" stroke-dasharray="4 3"/>`);
        // Eksen değer vurgusu (küçük nokta + değer etiketi)
        parts.push(`<circle cx="${px}" cy="${axY}" r="2.1" fill="${c}" fill-opacity="0.72"/>`);
        parts.push(`<circle cx="${axX}" cy="${py}" r="2.1" fill="${c}" fill-opacity="0.72"/>`);
        const xValY = py < axY ? round1(axY + fontSize + 3) : round1(axY - 5);
        const yValX = px >= axX ? round1(axX - 6) : round1(axX + 6);
        const yAnchor = px >= axX ? 'end' : 'start';
        if (cfg.showTicks === false) {
          parts.push(`<text x="${px}" y="${xValY}" fill="${c}" font-size="${round1(fontSize - 1)}" font-weight="600" text-anchor="middle">${esc(fmtNum(p.vx))}</text>`);
          parts.push(`<text x="${yValX}" y="${round1(py + 3)}" fill="${c}" font-size="${round1(fontSize - 1)}" font-weight="600" text-anchor="${yAnchor}">${esc(fmtNum(p.vy))}</text>`);
        }
      }
      parts.push(`<circle cx="${px}" cy="${py}" r="4.2" fill="${c}" stroke="var(--bg-paper, #fff)" stroke-width="1.6"/>`);
      const textLbl = p.lbl ? `${p.lbl}(${fmtNum(p.vx)},${fmtNum(p.vy)})` : `(${fmtNum(p.vx)},${fmtNum(p.vy)})`;
      const tx = px + 6;
      const ty = py - 6;
      parts.push(`<text x="${round1(tx)}" y="${round1(ty)}" fill="${c}" font-size="${round1(fontSize)}" font-weight="700" text-anchor="start">${esc(textLbl)}</text>`);
    });

    const idAttr = item.id ? ` data-item-id="${esc(item.id)}"` : '';
    return `<g${idAttr} class="so-math-widget so-widget-graph2d" data-widget="graph2d"${getTransformAttr(item)}>${parts.join('')}</g>`;
  }

  function addPoint2dAtCanvasCoord(item, docX, docY) {
    if (!item || item.widget !== 'graph2d' || !Array.isArray(item.box)) return null;
    const inv = inverseTransformPt(docX, docY, item);
    const cfg = item.cfg || (item.cfg = defaultConfig('graph2d', false));
    cfg.rawMode = false;
    const m = getGraph2dMetrics(item.box, cfg);
    const rawX = m.fromSvgX(inv.x);
    const rawY = m.fromSvgY(inv.y);
    const stepX = (m.xMax - m.xMin) / Math.max(2, Number(cfg.xSteps) || 5) / 2;
    const stepY = (m.yMax - m.yMin) / Math.max(2, Number(cfg.ySteps) || 5) / 2;
    const sx = round2(Math.max(m.xMin, Math.min(m.xMax, Math.round(rawX / stepX) * stepX)));
    const sy = round2(Math.max(m.yMin, Math.min(m.yMax, Math.round(rawY / stepY) * stepY)));
    if (!Array.isArray(cfg.points)) cfg.points = [];
    const nextChar = String.fromCharCode(65 + (cfg.points.length % 26));
    const pt = { x: sx, y: sy, lbl: nextChar };
    cfg.points.push(pt);
    return pt;
  }

  /* ========================================================================
     2. 3D X–Y–Z KOORDİNAT GRAFİĞİ SVG MOTORU (İZOMETRİK / MÜHENDİSLİK / YATAY)
     ======================================================================== */
  function get3dBasis(preset) {
    if (preset === 'eng') {
      // Standart Mühendislik: +X öne-sola, +Y sağa yatay, +Z yukarı
      return {
        ux: { x: -0.62, y: 0.56 },
        uy: { x: 0.96, y: 0.0 },
        uz: { x: 0.0, y: -0.96 }
      };
    }
    if (preset === 'flat') {
      // Yatay Bakış: +X sağa hafif eğimli, +Y derinlik geriye, +Z yukarı
      return {
        ux: { x: 0.94, y: 0.16 },
        uy: { x: 0.56, y: -0.44 },
        uz: { x: 0.0, y: -0.94 }
      };
    }
    // İzometrik (varsayılan): +X sol-aşağı, +Y sağ-aşağı, +Z yukarı
    return {
      ux: { x: -0.866, y: 0.5 },
      uy: { x: 0.866, y: 0.5 },
      uz: { x: 0.0, y: -1.0 }
    };
  }

  function renderGraph3dSvg(item, displayColor) {
    const c = esc(displayColor || item.c || '#0284c7');
    const sw = Number(item.sw || 1.9);
    const [bx, by, bw, bh] = item.box;
    const cfg = { ...defaultConfig('graph3d', false), ...(item.cfg || {}) };
    const basis = get3dBasis(cfg.preset || 'iso');

    const ox = bx + bw * (cfg.preset === 'flat' ? 0.36 : 0.48);
    const oy = by + bh * (cfg.showNeg ? 0.54 : 0.64);
    const axisLen = Math.min(bw, bh) * (cfg.showNeg ? 0.35 : 0.41);
    const xMax = Math.max(1, Number(cfg.xMax) || 5);
    const yMax = Math.max(1, Number(cfg.yMax) || 5);
    const zMax = Math.max(1, Number(cfg.zMax) || 5);
    const fontSize = Math.max(9.5, Math.min(12, Math.round(Math.min(bw, bh) * 0.044)));

    const proj = (x, y, z) => {
      const nx = x / xMax;
      const ny = y / yMax;
      const nz = z / zMax;
      return {
        x: ox + (nx * basis.ux.x + ny * basis.uy.x + nz * basis.uz.x) * axisLen,
        y: oy + (nx * basis.ux.y + ny * basis.uy.y + nz * basis.uz.y) * axisLen
      };
    };

    const parts = [];
    parts.push(`<rect x="${round1(bx)}" y="${round1(by)}" width="${round1(bw)}" height="${round1(bh)}" rx="8" fill="${c}" fill-opacity="0.025" stroke="${c}" stroke-opacity="0.24" stroke-width="1"/>`);

    // XY Düzlemi yardımcı ızgara
    if (cfg.showGrid) {
      const gridD = [];
      const steps = 4;
      for (let i = 1; i <= steps; i++) {
        const vx = (xMax * i) / steps;
        const a = proj(vx, 0, 0), b = proj(vx, yMax, 0);
        gridD.push(`M${round1(a.x)} ${round1(a.y)} L${round1(b.x)} ${round1(b.y)}`);
        const vy = (yMax * i) / steps;
        const p1 = proj(0, vy, 0), p2 = proj(xMax, vy, 0);
        gridD.push(`M${round1(p1.x)} ${round1(p1.y)} L${round1(p2.x)} ${round1(p2.y)}`);
      }
      parts.push(`<path d="${gridD.join(' ')}" fill="none" stroke="${c}" stroke-opacity="0.16" stroke-width="0.9"/>`);
    }

    // Negatif eksen uzantıları (kesikli)
    if (cfg.showNeg) {
      const nxEnd = proj(-xMax * 0.55, 0, 0);
      const nyEnd = proj(0, -yMax * 0.55, 0);
      const nzEnd = proj(0, 0, -zMax * 0.5);
      const negD = `M${round1(ox)} ${round1(oy)} L${round1(nxEnd.x)} ${round1(nxEnd.y)} ` +
        `M${round1(ox)} ${round1(oy)} L${round1(nyEnd.x)} ${round1(nyEnd.y)} ` +
        `M${round1(ox)} ${round1(oy)} L${round1(nzEnd.x)} ${round1(nzEnd.y)}`;
      parts.push(`<path d="${negD}" fill="none" stroke="${c}" stroke-opacity="0.45" stroke-width="${round1(sw * 0.85)}" stroke-dasharray="4 3.5"/>`);
    }

    // Pozitif X, Y, Z Eksenleri + Oklar
    const pxEnd = proj(xMax * 1.12, 0, 0);
    const pyEnd = proj(0, yMax * 1.12, 0);
    const pzEnd = proj(0, 0, zMax * 1.12);
    const axD = `M${round1(ox)} ${round1(oy)} L${round1(pxEnd.x)} ${round1(pxEnd.y)} ${arrowHeadSvg(ox, oy, pxEnd.x, pxEnd.y, 7.5)} ` +
      `M${round1(ox)} ${round1(oy)} L${round1(pyEnd.x)} ${round1(pyEnd.y)} ${arrowHeadSvg(ox, oy, pyEnd.x, pyEnd.y, 7.5)} ` +
      `M${round1(ox)} ${round1(oy)} L${round1(pzEnd.x)} ${round1(pzEnd.y)} ${arrowHeadSvg(ox, oy, pzEnd.x, pzEnd.y, 7.5)}`;
    parts.push(`<path d="${axD}" fill="none" stroke="${c}" stroke-width="${round1(sw)}" stroke-linecap="round" stroke-linejoin="round"/>`);

    // Eksen isimleri
    parts.push(`<text x="${round1(pxEnd.x + (basis.ux.x < 0 ? -10 : 8))}" y="${round1(pxEnd.y + 5)}" fill="${c}" font-size="${round1(fontSize + 1)}" font-weight="700" font-style="italic" text-anchor="middle">${esc(cfg.xLabel || 'x')}</text>`);
    parts.push(`<text x="${round1(pyEnd.x + 10)}" y="${round1(pyEnd.y + 4)}" fill="${c}" font-size="${round1(fontSize + 1)}" font-weight="700" font-style="italic" text-anchor="middle">${esc(cfg.yLabel || 'y')}</text>`);
    parts.push(`<text x="${round1(pzEnd.x + 10)}" y="${round1(pzEnd.y + 4)}" fill="${c}" font-size="${round1(fontSize + 1)}" font-weight="700" font-style="italic" text-anchor="start">${esc(cfg.zLabel || 'z')}</text>`);
    parts.push(`<circle cx="${round1(ox)}" cy="${round1(oy)}" r="2.2" fill="${c}" fill-opacity="0.65"/>`);

    // Noktalar ve 3B Kesikli İz Düşüm Kutusu
    const pts = (!cfg.rawMode && Array.isArray(cfg.points)) ? cfg.points : [];
    const mapped = pts
      .filter(p => Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) && Number.isFinite(Number(p.z)))
      .map(p => ({
        vx: Number(p.x),
        vy: Number(p.y),
        vz: Number(p.z),
        lbl: String(p.lbl || '').trim(),
        pt: proj(Number(p.x), Number(p.y), Number(p.z)),
        pxy: proj(Number(p.x), Number(p.y), 0),
        px: proj(Number(p.x), 0, 0),
        py: proj(0, Number(p.y), 0),
        pz: proj(0, 0, Number(p.z))
      }));

    if (mapped.length >= 2 && cfg.connect === 'line') {
      const d = mapped.map((m, i) => `${i === 0 ? 'M' : 'L'}${round1(m.pt.x)} ${round1(m.pt.y)}`).join(' ');
      parts.push(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${round1(Math.max(1.8, sw))}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }

    mapped.forEach(m => {
      if (cfg.showProjBox) {
        const boxD = `M${round1(m.px.x)} ${round1(m.px.y)} L${round1(m.pxy.x)} ${round1(m.pxy.y)} ` +
          `M${round1(m.py.x)} ${round1(m.py.y)} L${round1(m.pxy.x)} ${round1(m.pxy.y)} ` +
          `M${round1(m.pxy.x)} ${round1(m.pxy.y)} L${round1(m.pt.x)} ${round1(m.pt.y)} ` +
          `M${round1(m.pz.x)} ${round1(m.pz.y)} L${round1(m.pt.x)} ${round1(m.pt.y)}`;
        parts.push(`<path d="${boxD}" fill="none" stroke="${c}" stroke-opacity="0.64" stroke-width="1.25" stroke-dasharray="4 3"/>`);
        parts.push(`<circle cx="${round1(m.pxy.x)}" cy="${round1(m.pxy.y)}" r="2.2" fill="${c}" fill-opacity="0.55"/>`);
        parts.push(`<circle cx="${round1(m.px.x)}" cy="${round1(m.px.y)}" r="2" fill="${c}" fill-opacity="0.72"/>`);
        parts.push(`<circle cx="${round1(m.py.x)}" cy="${round1(m.py.y)}" r="2" fill="${c}" fill-opacity="0.72"/>`);
        parts.push(`<circle cx="${round1(m.pz.x)}" cy="${round1(m.pz.y)}" r="2" fill="${c}" fill-opacity="0.72"/>`);
        parts.push(`<text x="${round1(m.px.x - 4)}" y="${round1(m.px.y + 11)}" fill="${c}" fill-opacity="0.82" font-size="${round1(fontSize - 1.5)}" text-anchor="middle">${esc(fmtNum(m.vx))}</text>`);
        parts.push(`<text x="${round1(m.py.x + 5)}" y="${round1(m.py.y + 11)}" fill="${c}" fill-opacity="0.82" font-size="${round1(fontSize - 1.5)}" text-anchor="middle">${esc(fmtNum(m.vy))}</text>`);
        parts.push(`<text x="${round1(m.pz.x - 7)}" y="${round1(m.pz.y + 3)}" fill="${c}" fill-opacity="0.82" font-size="${round1(fontSize - 1.5)}" text-anchor="end">${esc(fmtNum(m.vz))}</text>`);
      }
      parts.push(`<circle cx="${round1(m.pt.x)}" cy="${round1(m.pt.y)}" r="4.3" fill="${c}" stroke="var(--bg-paper, #fff)" stroke-width="1.6"/>`);
      const lbl = m.lbl ? `${m.lbl}(${fmtNum(m.vx)},${fmtNum(m.vy)},${fmtNum(m.vz)})` : `(${fmtNum(m.vx)},${fmtNum(m.vy)},${fmtNum(m.vz)})`;
      parts.push(`<text x="${round1(m.pt.x + 7)}" y="${round1(m.pt.y - 6)}" fill="${c}" font-size="${round1(fontSize)}" font-weight="700" text-anchor="start">${esc(lbl)}</text>`);
    });

    const idAttr = item.id ? ` data-item-id="${esc(item.id)}"` : '';
    return `<g${idAttr} class="so-math-widget so-widget-graph3d" data-widget="graph3d"${getTransformAttr(item)}>${parts.join('')}</g>`;
  }

  /* ========================================================================
     3. DÜZENLENEBİLİR VEKTÖR TABLO SVG MOTORU (HAM ÇİZGİ / HİBRİT)
     ======================================================================== */
  function normalizeTableCells(cfg) {
    const rows = Math.max(1, Math.min(20, Math.round(Number(cfg.rows) || 4)));
    const cols = Math.max(1, Math.min(12, Math.round(Number(cfg.cols) || 3)));
    const old = Array.isArray(cfg.cells) ? cfg.cells : [];
    const cells = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        row.push(typeof old[r]?.[c] === 'string' ? old[r][c] : '');
      }
      cells.push(row);
    }
    return { rows, cols, cells };
  }

  function renderTableSvg(item, displayColor) {
    const c = esc(displayColor || item.c || '#0284c7');
    const sw = Number(item.sw || 1.8);
    const [bx, by, bw, bh] = item.box;
    const cfg = { ...defaultConfig('table', false), ...(item.cfg || {}) };
    const { rows, cols, cells } = normalizeTableCells(cfg);
    const cellW = bw / cols;
    const cellH = bh / rows;
    const fontSize = Math.max(10, Math.min(14, Math.round(Math.min(cellH * 0.42, cellW * 0.16, 13.5))));
    const parts = [];

    // Başlık satırı / sütunu vurgusu
    if (cfg.headerRow) {
      parts.push(`<rect x="${round1(bx)}" y="${round1(by)}" width="${round1(bw)}" height="${round1(cellH)}" fill="${c}" fill-opacity="0.11"/>`);
    }
    if (cfg.headerCol) {
      parts.push(`<rect x="${round1(bx)}" y="${round1(by)}" width="${round1(cellW)}" height="${round1(bh)}" fill="${c}" fill-opacity="0.09"/>`);
    }

    // Dış çerçeve
    parts.push(`<rect x="${round1(bx)}" y="${round1(by)}" width="${round1(bw)}" height="${round1(bh)}" rx="4" fill="none" stroke="${c}" stroke-width="${round1(sw)}"/>`);

    // İç ızgara çizgileri
    const gridD = [];
    for (let r = 1; r < rows; r++) {
      const y = round1(by + r * cellH);
      gridD.push(`M${round1(bx)} ${y} L${round1(bx + bw)} ${y}`);
    }
    for (let k = 1; k < cols; k++) {
      const x = round1(bx + k * cellW);
      gridD.push(`M${x} ${round1(by)} L${x} ${round1(by + bh)}`);
    }
    if (gridD.length) {
      parts.push(`<path d="${gridD.join(' ')}" fill="none" stroke="${c}" stroke-width="${round1(Math.max(1, sw * 0.72))}" stroke-opacity="0.72"/>`);
    }

    // Başlık satırı kalın ayırıcı
    if (cfg.headerRow && rows > 1) {
      const hy = round1(by + cellH);
      parts.push(`<line x1="${round1(bx)}" y1="${hy}" x2="${round1(bx + bw)}" y2="${hy}" stroke="${c}" stroke-width="${round1(sw)}"/>`);
    }

    // Hibrit modda hücre metinleri (boş hücreler kalem için temiz kalır)
    if (!cfg.rawMode) {
      const maxChars = Math.max(4, Math.floor((cellW - 10) / (fontSize * 0.56)));
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const val = (cells[r][k] || '').trim();
          if (!val) continue;
          const isHead = (cfg.headerRow && r === 0) || (cfg.headerCol && k === 0);
          const clipped = val.length > maxChars ? val.slice(0, maxChars - 1) + '…' : val;
          const tx = round1(bx + k * cellW + cellW / 2);
          const ty = round1(by + r * cellH + cellH / 2 + fontSize * 0.34);
          parts.push(`<text x="${tx}" y="${ty}" fill="${c}" font-size="${fontSize}" font-weight="${isHead ? '700' : '500'}" text-anchor="middle">${esc(clipped)}</text>`);
        }
      }
    }

    const idAttr = item.id ? ` data-item-id="${esc(item.id)}"` : '';
    return `<g${idAttr} class="so-math-widget so-widget-table" data-widget="table"${getTransformAttr(item)}>${parts.join('')}</g>`;
  }

  function renderWidgetSvg(item, displayColor) {
    if (!item || item.k !== 'widget') return '';
    if (item.widget === 'graph2d') return renderGraph2dSvg(item, displayColor);
    if (item.widget === 'graph3d') return renderGraph3dSvg(item, displayColor);
    if (item.widget === 'table') return renderTableSvg(item, displayColor);
    return '';
  }

  function drawWidgetPreviewOnCanvas(ctx, item, scaleX, scaleY, displayColor) {
    if (!ctx || !item || !Array.isArray(item.box)) return;
    const [bx, by, bw, bh] = item.box;
    const col = displayColor || item.c || '#0284c7';
    ctx.save();
    ctx.scale(scaleX, scaleY);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([]);

    if (item.widget === 'table') {
      const rows = item.cfg?.rows || 4;
      const cols = item.cfg?.cols || 3;
      ctx.strokeRect(bx, by, bw, bh);
      for (let r = 1; r < rows; r++) {
        ctx.beginPath();
        ctx.moveTo(bx, by + (bh * r) / rows);
        ctx.lineTo(bx + bw, by + (bh * r) / rows);
        ctx.stroke();
      }
      for (let k = 1; k < cols; k++) {
        ctx.beginPath();
        ctx.moveTo(bx + (bw * k) / cols, by);
        ctx.lineTo(bx + (bw * k) / cols, by + bh);
        ctx.stroke();
      }
    } else if (item.widget === 'graph3d') {
      const ox = bx + bw * 0.48, oy = by + bh * 0.56;
      const L = Math.min(bw, bh) * 0.36;
      ctx.beginPath();
      ctx.moveTo(ox, oy); ctx.lineTo(ox, oy - L);
      ctx.moveTo(ox, oy); ctx.lineTo(ox - L * 0.86, oy + L * 0.5);
      ctx.moveTo(ox, oy); ctx.lineTo(ox + L * 0.86, oy + L * 0.5);
      ctx.stroke();
    } else {
      const cx = bx + bw * 0.5, cy = by + bh * 0.5;
      ctx.beginPath();
      ctx.moveTo(bx + 18, cy); ctx.lineTo(bx + bw - 14, cy);
      ctx.moveTo(cx, by + bh - 14); ctx.lineTo(cx, by + 14);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ========================================================================
     4. PARAMETRİK DÜZENLEME MODALI (ÇİFT DOKUN VEYA ⚙️ DÜZENLE)
     ======================================================================== */
  let modalEl = null;
  let activeEditState = null;

  function ensureModal() {
    if (modalEl && modalEl.isConnected) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'soMathWidgetModal';
    modalEl.className = 'modal-backdrop so-mw-modal-backdrop';
    modalEl.setAttribute('contenteditable', 'false');
    modalEl.innerHTML = `<div class="modal-box so-mw-modal-box" id="soMathWidgetBox"></div>`;
    modalEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === modalEl) closeEditor();
    });
    modalEl.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(modalEl);
    return modalEl;
  }

  function closeEditor() {
    if (modalEl) modalEl.classList.remove('open');
    activeEditState = null;
  }

  function renderPreviewSvgHtml(draftItem) {
    const previewItem = {
      ...draftItem,
      box: [8, 8, 344, draftItem.widget === 'table' ? 176 : 210],
      rot: 0,
      fx: 0,
      fy: 0
    };
    const h = previewItem.box[3] + 16;
    return `<svg class="so-mw-preview-svg" viewBox="0 0 360 ${h}" xmlns="http://www.w3.org/2000/svg">${renderWidgetSvg(previewItem, draftItem.c || '#0284c7')}</svg>`;
  }

  function renderEditorModalBody() {
    if (!activeEditState || !modalEl) return;
    const box = modalEl.querySelector('#soMathWidgetBox');
    if (!box) return;
    const { draft } = activeEditState;
    const cfg = draft.cfg;
    const titleMap = {
      graph2d: '📈 2D X–Y Koordinat Grafiği Düzenleyici',
      graph3d: '🧊 3D X–Y–Z Koordinat Grafiği Düzenleyici',
      table: '📋 Vektör Tablo Düzenleyici'
    };

    let formHtml = '';
    if (draft.widget === 'graph2d') {
      const pts = Array.isArray(cfg.points) ? cfg.points : [];
      formHtml = `
        <div class="so-mw-mode-row">
          <button type="button" class="so-ink-mode-opt ${cfg.rawMode ? 'active' : ''}" data-mw-raw="1">✏️ Ham Mod (Kalemle Doldur)</button>
          <button type="button" class="so-ink-mode-opt ${!cfg.rawMode ? 'active' : ''}" data-mw-raw="0">📐 Parametrik Mod (Nokta &amp; Değer)</button>
        </div>
        <div class="so-mw-grid-2">
          <label>X Eksen Adı <input type="text" data-mw-field="xLabel" value="${esc(cfg.xLabel)}" placeholder="örn. t (s)"/></label>
          <label>Y Eksen Adı <input type="text" data-mw-field="yLabel" value="${esc(cfg.yLabel)}" placeholder="örn. P (psi)"/></label>
        </div>
        <div class="so-mw-grid-4">
          <label>X Min <input type="number" step="any" data-mw-num="xMin" value="${cfg.xMin}"/></label>
          <label>X Max <input type="number" step="any" data-mw-num="xMax" value="${cfg.xMax}"/></label>
          <label>Y Min <input type="number" step="any" data-mw-num="yMin" value="${cfg.yMin}"/></label>
          <label>Y Max <input type="number" step="any" data-mw-num="yMax" value="${cfg.yMax}"/></label>
        </div>
        <div class="so-mw-grid-3">
          <label>X Adım <input type="number" min="2" max="20" data-mw-num="xSteps" value="${cfg.xSteps}"/></label>
          <label>Y Adım <input type="number" min="2" max="20" data-mw-num="ySteps" value="${cfg.ySteps}"/></label>
          <label>Bölge
            <select data-mw-num="quadrants">
              <option value="4" ${Number(cfg.quadrants) !== 1 ? 'selected' : ''}>4 Bölge (±X, ±Y)</option>
              <option value="1" ${Number(cfg.quadrants) === 1 ? 'selected' : ''}>1. Bölge (+X, +Y)</option>
            </select>
          </label>
        </div>
        <div class="so-mw-checks">
          <label><input type="checkbox" data-mw-chk="showGrid" ${cfg.showGrid ? 'checked' : ''}/> Izgara</label>
          <label><input type="checkbox" data-mw-chk="showTicks" ${cfg.showTicks !== false ? 'checked' : ''}/> Eksen Sayıları</label>
          <label><input type="checkbox" data-mw-chk="showProjections" ${cfg.showProjections ? 'checked' : ''}/> Kesikli İz Düşümler</label>
          <label>Birleştir:
            <select data-mw-field="connect">
              <option value="none" ${cfg.connect === 'none' ? 'selected' : ''}>Yok</option>
              <option value="line" ${cfg.connect === 'line' ? 'selected' : ''}>Doğru</option>
              <option value="curve" ${cfg.connect === 'curve' ? 'selected' : ''}>Yumuşak Eğri</option>
            </select>
          </label>
        </div>
        <div class="so-mw-pts-box">
          <div class="so-mw-pts-head">
            <strong>Noktalar (x, y, etiket) — Yukarıdaki önizlemeye dokunarak da nokta ekleyebilirsiniz</strong>
            <button type="button" class="so-ink-mini-btn" id="soMwAddPt2d">+ Nokta Ekle</button>
          </div>
          <div class="so-mw-pts-list">
            ${pts.length ? pts.map((p, idx) => `
              <div class="so-mw-pt-row">
                <input type="text" class="so-mw-pt-lbl" data-pt-idx="${idx}" data-pt-k="lbl" value="${esc(p.lbl || '')}" placeholder="A"/>
                <input type="number" step="any" data-pt-idx="${idx}" data-pt-k="x" value="${p.x}" placeholder="x"/>
                <input type="number" step="any" data-pt-idx="${idx}" data-pt-k="y" value="${p.y}" placeholder="y"/>
                <button type="button" class="so-ink-mini-btn is-danger" data-pt-del="${idx}" title="Noktayı Sil">✕</button>
              </div>
            `).join('') : '<div class="so-mw-empty-hint">Henüz nokta yok. Önizleme grafiğine dokunun veya "+ Nokta Ekle" kullanın.</div>'}
          </div>
        </div>
      `;
    } else if (draft.widget === 'graph3d') {
      const pts = Array.isArray(cfg.points) ? cfg.points : [];
      formHtml = `
        <div class="so-mw-mode-row">
          <button type="button" class="so-ink-mode-opt ${cfg.rawMode ? 'active' : ''}" data-mw-raw="1">✏️ Ham 3B Eksenler</button>
          <button type="button" class="so-ink-mode-opt ${!cfg.rawMode ? 'active' : ''}" data-mw-raw="0">🧊 Parametrik &amp; İz Düşüm</button>
        </div>
        <div class="so-mw-grid-3">
          <label>Bakış Açısı
            <select data-mw-field="preset">
              ${GRAPH3D_PRESETS.map(pr => `<option value="${pr.id}" ${cfg.preset === pr.id ? 'selected' : ''}>${pr.label}</option>`).join('')}
            </select>
          </label>
          <label>Bağlantı
            <select data-mw-field="connect">
              <option value="none" ${cfg.connect !== 'line' ? 'selected' : ''}>Yok</option>
              <option value="line" ${cfg.connect === 'line' ? 'selected' : ''}>Doğru ile Birleştir</option>
            </select>
          </label>
          <div style="display:flex;align-items:flex-end;gap:8px;padding-bottom:4px;">
            <label style="flex-direction:row;align-items:center;gap:4px;"><input type="checkbox" data-mw-chk="showNeg" ${cfg.showNeg ? 'checked' : ''}/> Negatif Uzantı</label>
          </div>
        </div>
        <div class="so-mw-grid-3">
          <label>X Adı <input type="text" data-mw-field="xLabel" value="${esc(cfg.xLabel)}"/></label>
          <label>Y Adı <input type="text" data-mw-field="yLabel" value="${esc(cfg.yLabel)}"/></label>
          <label>Z Adı <input type="text" data-mw-field="zLabel" value="${esc(cfg.zLabel)}"/></label>
        </div>
        <div class="so-mw-grid-3">
          <label>X Aralık (0..max) <input type="number" min="1" step="any" data-mw-num="xMax" value="${cfg.xMax}"/></label>
          <label>Y Aralık (0..max) <input type="number" min="1" step="any" data-mw-num="yMax" value="${cfg.yMax}"/></label>
          <label>Z Aralık (0..max) <input type="number" min="1" step="any" data-mw-num="zMax" value="${cfg.zMax}"/></label>
        </div>
        <div class="so-mw-checks">
          <label><input type="checkbox" data-mw-chk="showGrid" ${cfg.showGrid ? 'checked' : ''}/> XY Düzlemi Izgarası</label>
          <label><input type="checkbox" data-mw-chk="showProjBox" ${cfg.showProjBox ? 'checked' : ''}/> 3B Kesikli İz Düşüm Kutusu</label>
        </div>
        <div class="so-mw-pts-box">
          <div class="so-mw-pts-head">
            <strong>3B Noktalar (etiket, x, y, z)</strong>
            <button type="button" class="so-ink-mini-btn" id="soMwAddPt3d">+ 3B Nokta Ekle</button>
          </div>
          <div class="so-mw-pts-list">
            ${pts.length ? pts.map((p, idx) => `
              <div class="so-mw-pt-row so-mw-pt-row-3d">
                <input type="text" class="so-mw-pt-lbl" data-pt-idx="${idx}" data-pt-k="lbl" value="${esc(p.lbl || '')}" placeholder="P"/>
                <input type="number" step="any" data-pt-idx="${idx}" data-pt-k="x" value="${p.x}" placeholder="x"/>
                <input type="number" step="any" data-pt-idx="${idx}" data-pt-k="y" value="${p.y}" placeholder="y"/>
                <input type="number" step="any" data-pt-idx="${idx}" data-pt-k="z" value="${p.z}" placeholder="z"/>
                <button type="button" class="so-ink-mini-btn is-danger" data-pt-del="${idx}" title="Sil">✕</button>
              </div>
            `).join('') : '<div class="so-mw-empty-hint">Henüz 3B nokta yok. "+ 3B Nokta Ekle" ile (x,y,z) ekleyin.</div>'}
          </div>
        </div>
      `;
    } else if (draft.widget === 'table') {
      const norm = normalizeTableCells(cfg);
      cfg.rows = norm.rows;
      cfg.cols = norm.cols;
      cfg.cells = norm.cells;
      formHtml = `
        <div class="so-mw-mode-row">
          <button type="button" class="so-ink-mode-opt ${cfg.rawMode ? 'active' : ''}" data-mw-raw="1">✏️ Ham Çizgi Modu (Boş)</button>
          <button type="button" class="so-ink-mode-opt ${!cfg.rawMode ? 'active' : ''}" data-mw-raw="0">⌨️+🖊️ Hibrit Mod (Klavye + Kalem)</button>
        </div>
        <div class="so-mw-tbl-bar">
          <div class="so-mw-tbl-dims">
            <span>Satır: <strong>${cfg.rows}</strong></span>
            <button type="button" class="so-ink-mini-btn" id="soMwRowMinus">−</button>
            <button type="button" class="so-ink-mini-btn" id="soMwRowPlus">+</button>
            <span style="margin-left:8px;">Sütun: <strong>${cfg.cols}</strong></span>
            <button type="button" class="so-ink-mini-btn" id="soMwColMinus">−</button>
            <button type="button" class="so-ink-mini-btn" id="soMwColPlus">+</button>
          </div>
          <div class="so-mw-checks" style="margin:0;">
            <label><input type="checkbox" data-mw-chk="headerRow" ${cfg.headerRow ? 'checked' : ''}/> Başlık Satırı</label>
            <label><input type="checkbox" data-mw-chk="headerCol" ${cfg.headerCol ? 'checked' : ''}/> Başlık Sütunu</label>
          </div>
        </div>
        ${!cfg.rawMode ? `
          <div class="so-mw-tbl-editor-wrap">
            <table class="so-mw-tbl-editor">
              <tbody>
                ${cfg.cells.map((row, ri) => `
                  <tr>
                    ${row.map((val, ci) => `
                      <td class="${(cfg.headerRow && ri === 0) || (cfg.headerCol && ci === 0) ? 'is-head' : ''}">
                        <input type="text" data-cell-r="${ri}" data-cell-c="${ci}" value="${esc(val)}" placeholder="${ri === 0 && cfg.headerRow ? 'Başlık' : 'Boş (kalem)'}"/>
                      </td>
                    `).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<div class="so-mw-empty-hint">Ham Çizgi Modu: Tüm hücreler boş çizilir; üzerine doğrudan Apple Pencil / kalemle yazabilirsiniz.</div>'}
      `;
    }

    box.innerHTML = `
      <div class="modal-head">
        <strong>${titleMap[draft.widget] || 'Grafik Düzenleyici'}</strong>
        <button type="button" class="card-mini-btn" id="soMwCloseBtn">✕ Kapat</button>
      </div>
      <div class="so-mw-preview-wrap" id="soMwPreviewWrap" title="${draft.widget === 'graph2d' ? 'Grafik üstüne dokunarak doğrudan nokta ekleyebilirsiniz' : 'Canlı Önizleme'}">
        ${renderPreviewSvgHtml(draft)}
      </div>
      <div class="so-mw-form">${formHtml}</div>
      <div class="so-mw-foot">
        <button type="button" class="tool-btn" id="soMwCancelBtn">İptal</button>
        <button type="button" class="tool-btn active" id="soMwApplyBtn">✓ Tuvale Uygula</button>
      </div>
    `;

    const refreshPreviewOnly = () => {
      const wrap = box.querySelector('#soMwPreviewWrap');
      if (wrap) wrap.innerHTML = renderPreviewSvgHtml(draft);
    };

    box.querySelector('#soMwCloseBtn')?.addEventListener('click', closeEditor);
    box.querySelector('#soMwCancelBtn')?.addEventListener('click', closeEditor);
    box.querySelector('#soMwApplyBtn')?.addEventListener('click', () => {
      if (typeof activeEditState?.onApply === 'function') {
        activeEditState.onApply(JSON.parse(JSON.stringify(draft.cfg)));
      }
      closeEditor();
    });

    // 2D grafik canlı önizlemesine dokunarak doğrudan nokta ekleme
    if (draft.widget === 'graph2d') {
      const pw = box.querySelector('#soMwPreviewWrap');
      pw?.addEventListener('click', (e) => {
        const svg = pw.querySelector('svg');
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const svgX = ((e.clientX - rect.left) / rect.width) * 360;
        const svgY = ((e.clientY - rect.top) / rect.height) * 226;
        const tempItem = { widget: 'graph2d', box: [8, 8, 344, 210], cfg: draft.cfg };
        addPoint2dAtCanvasCoord(tempItem, svgX, svgY);
        renderEditorModalBody();
      });
    }

    box.querySelectorAll('[data-mw-raw]').forEach(btn => {
      btn.addEventListener('click', () => {
        cfg.rawMode = btn.dataset.mwRaw === '1';
        renderEditorModalBody();
      });
    });

    box.querySelectorAll('[data-mw-field]').forEach(el => {
      const evName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        cfg[el.dataset.mwField] = el.value;
        refreshPreviewOnly();
      });
    });

    box.querySelectorAll('[data-mw-num]').forEach(el => {
      const evName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        const v = Number(el.value);
        if (Number.isFinite(v)) {
          cfg[el.dataset.mwNum] = v;
          if (el.dataset.mwNum === 'quadrants' && v === 1) {
            if (cfg.xMin < 0) cfg.xMin = 0;
            if (cfg.yMin < 0) cfg.yMin = 0;
            renderEditorModalBody();
            return;
          }
          refreshPreviewOnly();
        }
      });
    });

    box.querySelectorAll('[data-mw-chk]').forEach(el => {
      el.addEventListener('change', () => {
        cfg[el.dataset.mwChk] = Boolean(el.checked);
        refreshPreviewOnly();
      });
    });

    box.querySelector('#soMwAddPt2d')?.addEventListener('click', () => {
      cfg.rawMode = false;
      if (!Array.isArray(cfg.points)) cfg.points = [];
      const ch = String.fromCharCode(65 + (cfg.points.length % 26));
      cfg.points.push({ x: 1, y: 1, lbl: ch });
      renderEditorModalBody();
    });

    box.querySelector('#soMwAddPt3d')?.addEventListener('click', () => {
      cfg.rawMode = false;
      if (!Array.isArray(cfg.points)) cfg.points = [];
      const ch = String.fromCharCode(80 + (cfg.points.length % 10));
      cfg.points.push({ x: 2, y: 3, z: 2, lbl: ch });
      renderEditorModalBody();
    });

    box.querySelectorAll('[data-pt-idx]').forEach(inp => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.dataset.ptIdx);
        const k = inp.dataset.ptK;
        if (!cfg.points?.[idx]) return;
        if (k === 'lbl') cfg.points[idx].lbl = inp.value;
        else {
          const n = Number(inp.value);
          if (Number.isFinite(n)) cfg.points[idx][k] = n;
        }
        refreshPreviewOnly();
      });
    });

    box.querySelectorAll('[data-pt-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.ptDel);
        if (Array.isArray(cfg.points) && idx >= 0) {
          cfg.points.splice(idx, 1);
          renderEditorModalBody();
        }
      });
    });

    box.querySelector('#soMwRowPlus')?.addEventListener('click', () => {
      if (cfg.rows < 20) {
        cfg.rows++;
        cfg.cells = normalizeTableCells(cfg).cells;
        renderEditorModalBody();
      }
    });
    box.querySelector('#soMwRowMinus')?.addEventListener('click', () => {
      if (cfg.rows > 1) {
        cfg.rows--;
        cfg.cells = normalizeTableCells(cfg).cells;
        renderEditorModalBody();
      }
    });
    box.querySelector('#soMwColPlus')?.addEventListener('click', () => {
      if (cfg.cols < 12) {
        cfg.cols++;
        cfg.cells = normalizeTableCells(cfg).cells;
        renderEditorModalBody();
      }
    });
    box.querySelector('#soMwColMinus')?.addEventListener('click', () => {
      if (cfg.cols > 1) {
        cfg.cols--;
        cfg.cells = normalizeTableCells(cfg).cells;
        renderEditorModalBody();
      }
    });

    box.querySelectorAll('[data-cell-r]').forEach(inp => {
      inp.addEventListener('input', () => {
        const r = Number(inp.dataset.cellR);
        const c = Number(inp.dataset.cellC);
        if (cfg.cells?.[r]) {
          cfg.cells[r][c] = inp.value;
          refreshPreviewOnly();
        }
      });
    });
  }

  function openEditor(item, onApply) {
    if (!item || item.k !== 'widget') return;
    const modal = ensureModal();
    const draft = JSON.parse(JSON.stringify(item));
    draft.cfg = { ...defaultConfig(draft.widget, false), ...(draft.cfg || {}) };
    activeEditState = { draft, onApply };
    renderEditorModalBody();
    modal.classList.add('open');
  }

  window.soMathWidgets = {
    WIDGET_LIST,
    GRAPH3D_PRESETS,
    createWidget,
    getWidgetLabel,
    renderWidgetSvg,
    drawWidgetPreviewOnCanvas,
    getWidgetBounds,
    hitTestWidget,
    translateWidget,
    scaleWidget,
    rotateWidget,
    flipWidget,
    addPoint2dAtCanvasCoord,
    openEditor,
    closeEditor
  };
})();
