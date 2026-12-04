/**
 * Word Studio Configuration Schema, localStorage Persistence & Ready Profiles
 */

export const STORAGE_KEY = 'sohbet_okulu_word_export_cfg_v1';

export const DEFAULT_CONFIG = {
  profile: 'zero_trace_tr',
  fontFamily: 'Times New Roman',
  fontSizePt: 12,
  lineSpacing: 1.15,
  alignment: 'both', // 'both' (justify) | 'left'
  lang: 'tr-TR',
  emDashMode: 'smart', // 'smart' | 'comma' | 'colon' | 'hyphen' | 'off'
  timesMode: 'symbol', // 'plain_x' | 'omml' | 'symbol' (DEFAULT_CONFIG keeps 'symbol' for backwards compat; zero_trace profiles use 'plain_x')
  normalizePunctuation: true,
  convertUnicodeScripts: true,
  convertPlainCarets: true,
  plainUnits: true,
  plainSciNotation: true,
  equationNumbers: false,
  simplifyListBold: true,
  stripBasicEnParens: false,
  cleanSources: true,
  includePremises: true,
  includeSideNotes: true
};

export const PROFILES = {
  zero_trace_en: {
    id: 'zero_trace_en',
    label: 'Sıfır İz Akademik (EN)',
    quickBar: true,
    description: 'Times New Roman 12pt, en-US, sıfır görünmez karakter, düz x çarpı, yerel Word üs/alt simge ve OMML.',
    settings: {
      profile: 'zero_trace_en',
      fontFamily: 'Times New Roman',
      fontSizePt: 12,
      lineSpacing: 1.15,
      alignment: 'both',
      lang: 'en-US',
      emDashMode: 'smart',
      timesMode: 'plain_x',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: true,
      equationNumbers: false,
      simplifyListBold: true,
      stripBasicEnParens: false,
      cleanSources: true
    }
  },
  zero_trace_tr: {
    id: 'zero_trace_tr',
    label: 'Sıfır İz Akademik (TR)',
    quickBar: true,
    description: 'Times New Roman 12pt, tr-TR, iki yana yaslı, düz x çarpı, akıllı tire ve sıfır AI izi.',
    settings: {
      profile: 'zero_trace_tr',
      fontFamily: 'Times New Roman',
      fontSizePt: 12,
      lineSpacing: 1.15,
      alignment: 'both',
      lang: 'tr-TR',
      emDashMode: 'smart',
      timesMode: 'plain_x',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: true,
      equationNumbers: false,
      simplifyListBold: true,
      stripBasicEnParens: false,
      cleanSources: true
    }
  },
  muhendislik_lab: {
    id: 'muhendislik_lab',
    label: 'Mühendislik Lab Raporu',
    quickBar: true,
    description: 'Denklem numaralandırma (1), (2), birim + bilimsel üst simge indirgeme ve kaynak temizliği.',
    settings: {
      profile: 'muhendislik_lab',
      fontFamily: 'Times New Roman',
      fontSizePt: 12,
      lineSpacing: 1.15,
      alignment: 'both',
      lang: 'tr-TR',
      emDashMode: 'smart',
      timesMode: 'plain_x',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: true,
      equationNumbers: true,
      simplifyListBold: false,
      stripBasicEnParens: true,
      cleanSources: true
    }
  },
  sade_not: {
    id: 'sade_not',
    label: 'Sade Not',
    quickBar: true,
    description: 'Calibri 11pt, sola hizalı, hızlı okunabilir ders notu düzeni.',
    settings: {
      profile: 'sade_not',
      fontFamily: 'Calibri',
      fontSizePt: 11,
      lineSpacing: 1.15,
      alignment: 'left',
      lang: 'tr-TR',
      emDashMode: 'hyphen',
      timesMode: 'symbol',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: false,
      equationNumbers: false,
      simplifyListBold: false,
      stripBasicEnParens: false,
      cleanSources: true
    }
  },
  // Legacy alias kept for full backwards compatibility
  akademik_tr: {
    id: 'akademik_tr',
    label: 'Akademik Rapor TR',
    quickBar: false,
    description: 'Times New Roman 12pt, 1.15 satır aralığı, iki yana yaslı, akıllı uzun tire ve birim temizliği.',
    settings: {
      profile: 'akademik_tr',
      fontFamily: 'Times New Roman',
      fontSizePt: 12,
      lineSpacing: 1.15,
      alignment: 'both',
      lang: 'tr-TR',
      emDashMode: 'smart',
      timesMode: 'symbol',
      normalizePunctuation: true,
      convertUnicodeScripts: true,
      convertPlainCarets: true,
      plainUnits: true,
      plainSciNotation: true,
      equationNumbers: false,
      simplifyListBold: true,
      stripBasicEnParens: false,
      cleanSources: true
    }
  }
};

export function normalizeConfig(partial = {}) {
  const merged = { ...DEFAULT_CONFIG, ...(partial || {}) };
  if (!['Times New Roman', 'Calibri', 'Arial', 'Cambria'].includes(merged.fontFamily)) {
    merged.fontFamily = 'Times New Roman';
  }
  const sz = Number(merged.fontSizePt);
  merged.fontSizePt = Number.isFinite(sz) ? Math.min(18, Math.max(9, sz)) : 12;
  const ls = Number(merged.lineSpacing);
  merged.lineSpacing = Number.isFinite(ls) ? Math.min(2.5, Math.max(1.0, ls)) : 1.15;
  if (!['both', 'left'].includes(merged.alignment)) {
    merged.alignment = 'both';
  }
  if (!['smart', 'comma', 'colon', 'hyphen', 'off'].includes(merged.emDashMode)) {
    merged.emDashMode = 'smart';
  }
  if (!['plain_x', 'omml', 'symbol'].includes(merged.timesMode)) {
    merged.timesMode = 'plain_x';
  }
  merged.lang = typeof merged.lang === 'string' && merged.lang.trim() ? merged.lang.trim() : 'tr-TR';
  merged.convertUnicodeScripts = merged.convertUnicodeScripts !== false;
  merged.convertPlainCarets = merged.convertPlainCarets !== false;
  return merged;
}

export function applyProfile(profileId, currentConfig = DEFAULT_CONFIG) {
  const prof = PROFILES[profileId];
  if (!prof) return normalizeConfig(currentConfig);
  return normalizeConfig({
    ...currentConfig,
    ...prof.settings,
    profile: prof.id
  });
}

export function loadConfig() {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return normalizeConfig(JSON.parse(raw));
      }
    }
  } catch (_) {
    // Ignore storage read errors in restricted environments
  }
  return applyProfile('zero_trace_tr', DEFAULT_CONFIG);
}

export function saveConfig(cfg) {
  const normalized = normalizeConfig(cfg);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch (_) {
    // Ignore storage write errors
  }
  return normalized;
}
