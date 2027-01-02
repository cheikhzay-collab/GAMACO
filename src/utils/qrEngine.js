// src/utils/qrEngine.js
// Moteur unifié de génération, routage et stylisation des QR Codes L'CONQ (https://lconq.com)
// Note : Les codes d'identification OMR (`LCQ:<examId>`) restent strictement isolés dans generateExamPDF / generateAnswerSheet.

import QRCode from 'qrcode';

const QR_SETTINGS_LS_KEY = 'lconq_qr_settings_v1';

export const QR_COLOR_PRESETS = [
  { id: 'men_cobalt', label: 'Bleu Officiel MEN', dark: '#005086', light: '#ffffff' },
  { id: 'classic_ink', label: 'Encre Noire (Impression Max)', dark: '#0f172a', light: '#ffffff' },
  { id: 'lconq_violet', label: "Violet Signature L'CONQ", dark: '#5b21b6', light: '#ffffff' },
  { id: 'emerald_pro', label: 'Vert Émeraude', dark: '#047857', light: '#ffffff' }
];

export const QR_FRAME_PRESETS = [
  { id: 'none', label: 'Sans cadre (Compact)', showFrame: false, frameText: '' },
  { id: 'corrige', label: 'Cadre CORRIGÉ', showFrame: true, frameText: 'CORRIGÉ' },
  { id: 'solutions', label: 'Cadre SOLUTIONS', showFrame: true, frameText: 'SOLUTIONS' },
  { id: 'video', label: 'Cadre VIDÉO', showFrame: true, frameText: 'VIDÉO' },
  { id: 'scan_ar', label: 'امسح للحل', showFrame: true, frameText: 'امسح للحل' }
];

export const QR_DOC_TYPE_META = [
  { id: 'course', label: 'Résumé de Cours', desc: 'Fiches de cours et résumés PDF' },
  { id: 'exercises', label: 'Série d’Exercices', desc: 'Séries générées ou importées' },
  { id: 'exercice_synthese', label: 'Exercice de Synthèse', desc: 'Fiches manuscrites Fiche XX' },
  { id: 'olympiades', label: 'Olympiades (Excellence)', desc: 'Sujets Prestige Or pour les élèves brillants' },
  { id: 'devoir_prime', label: 'Devoir Surveillé / Prime', desc: 'Devoirs et questions notées' },
  { id: 'national', label: 'Examen National & Recueils', desc: 'Sujets du Bac & recueils thématiques' },
  { id: 'ebook', label: 'E-Book Pédagogique', desc: 'Livrets et fascicules multi-pages' }
];

export const getDefaultQrSettings = () => ({
  baseDomain: 'https://lconq.com',
  useSmartLinks: true,
  progressiveReveal: true,
  lockDevoirPrimeByDefault: true,
  style: {
    preset: 'men_cobalt',
    darkColor: '#005086',
    lightColor: '#ffffff',
    ecc: 'M',
    sizePdf: 140,
    sizeQuestion: 96,
    margin: 1,
    showFrame: false,
    frameText: 'CORRIGÉ',
    badgeText: "L'CONQ"
  },
  routingRules: {
    course: 'solution',
    exercises: 'solution',
    exercice_synthese: 'solution',
    olympiades: 'solution',
    devoir_prime: 'solution',
    national: 'solution',
    ebook: 'whatsapp'
  },
  waMessageTemplate: 'Bonjour Professeur, je souhaite avoir de l’aide sur "{title}" ({level}).'
});

export function mergeQrSettings(raw) {
  const defaults = getDefaultQrSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    ...defaults,
    ...raw,
    style: { ...defaults.style, ...(raw.style || {}) },
    routingRules: { ...defaults.routingRules, ...(raw.routingRules || {}) }
  };
}

export function getCachedQrSettings() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem(QR_SETTINGS_LS_KEY);
      if (saved) return mergeQrSettings(JSON.parse(saved));
    } catch { /* ignore */ }
  }
  return getDefaultQrSettings();
}

export function saveQrSettingsCache(settings) {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(QR_SETTINGS_LS_KEY, JSON.stringify(mergeQrSettings(settings)));
    } catch { /* ignore */ }
  }
}

export function resolvePublicQrOrigin(qrSettings) {
  const s = qrSettings || getCachedQrSettings();
  const configured = String(s?.baseDomain || '').trim().replace(/\/+$/, '');
  if (configured && !/lconq\.ma|elboutkhili\.jimdofree\.com/i.test(configured)) {
    return /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const locOrigin = window.location.origin;
    if (!/localhost|127\.0\.0\.1/i.test(locOrigin)) return locOrigin;
  }
  return 'https://lconq.com';
}

function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function relLuminance({ r, g, b }) {
  const toLin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

/**
 * Calcule le ratio de contraste WCAG entre la couleur sombre et la couleur claire du QR.
 */
export function getQrContrastRatio(darkHex, lightHex) {
  const l1 = relLuminance(hexToRgb(darkHex));
  const l2 = relLuminance(hexToRgb(lightHex));
  const brighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((brighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function cleanWhatsAppDigits(rawPhone = '') {
  let clean = String(rawPhone || '').replace(/[^\d+]/g, '');
  if (!clean) return '';
  if (clean.startsWith('0') && clean.length === 10) clean = `212${clean.slice(1)}`;
  else if (!clean.startsWith('+') && !clean.startsWith('212') && clean.length === 9) clean = `212${clean}`;
  return clean.replace(/^\+/, '');
}

export function buildWhatsAppQrUrl({ phone = '', message = '', title = '', level = '', template = '' } = {}) {
  let rawPhone = phone;
  let customMsg = '';
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const waRaw = window.localStorage.getItem('whatsappSettings');
      if (waRaw) {
        const waParsed = JSON.parse(waRaw);
        if (!rawPhone) rawPhone = waParsed.phoneNumber || '';
        customMsg = waParsed.message || '';
      }
    } catch { /* ignore */ }
    if (!rawPhone) rawPhone = window.localStorage.getItem('profPhone') || '';
  }

  const digits = cleanWhatsAppDigits(rawPhone);
  if (!digits) return '';

  const textTemplate = message || customMsg || template || 'Bonjour Professeur, je souhaite avoir les solutions de "{title}".';
  const rendered = textTemplate
    .replace(/\{title\}/gi, title || 'ce document')
    .replace(/\{level\}/gi, level || '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(rendered)}`;
}

/**
 * Normalise un type de document vers sa clé canonique dans les règles de routage QR Studio.
 */
export function normalizeQrDocType(docType = 'course') {
  const dt = String(docType || '').toLowerCase().trim();
  if (dt === 'homework' || dt === 'devoir' || dt === 'devoir_surveille' || dt === 'ds') return 'devoir_prime';
  if (dt === 'summary' || dt === 'cours' || dt === 'resume') return 'course';
  if (dt === 'concours' || dt === 'bac' || dt === 'exam_national') return 'national';
  if (dt === 'serie' || dt === 'exercices') return 'exercises';
  return dt || 'course';
}

/**
 * Construit un slug court déterministe et lisible pour un document ou une question.
 */
export function buildShortQrCode({ docType = 'doc', lessonId = '', code = '', exIdx = null, qIdx = null } = {}) {
  const canonicalType = normalizeQrDocType(docType);
  const prefixMap = {
    course: 'cr',
    exercises: 'ex',
    exercice_synthese: 'syn',
    olympiades: 'oly',
    devoir_prime: 'dp',
    national: 'nat',
    ebook: 'eb',
    custom: 'q'
  };
  const prefix = prefixMap[canonicalType] || prefixMap[docType] || 'qr';
  const rawSeed = String(lessonId || code || 'item')
    .toLowerCase()
    .replace(/^mock-l-/, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8) || 'doc';
  const suffix = (exIdx !== null && exIdx !== undefined)
    ? `-e${Number(exIdx) + 1}${qIdx !== null && qIdx !== undefined ? `q${Number(qIdx) + 1}` : ''}`
    : '';
  return `${prefix}-${rawSeed}${suffix}`.slice(0, 48);
}

/**
 * Détermine dynamiquement la destination URL d'un QR selon les règles de QR Studio,
 * les surcharges manuelles du document et le domaine actif (https://lconq.com).
 */
export function resolveDocumentQrPayload({
  docType = 'course',
  lesson = null,
  meta = {},
  header = {},
  exIdx = null,
  q = null,
  qIdx = null,
  code = '',
  title = '',
  level = '',
  phone = '',
  website = '',
  customMessage = '',
  qrSettings = null
} = {}) {
  const settings = qrSettings ? mergeQrSettings(qrSettings) : getCachedQrSettings();
  const origin = resolvePublicQrOrigin(settings);
  const canonicalDocType = normalizeQrDocType(docType);
  const rule = settings.routingRules?.[canonicalDocType] || settings.routingRules?.[docType] || 'solution';

  if (rule === 'disabled') return '';

  // 1. Surcharges manuelles explicites (toujours prioritaires)
  if (q?.qrUrl && String(q.qrUrl).trim()) return String(q.qrUrl).trim();
  const explicitDocUrl = meta?.solution_url || header?.solution_url || '';
  if (explicitDocUrl && String(explicitDocUrl).trim()) {
    return String(explicitDocUrl).trim()
      .replace(/https?:\/\/(?:www\.)?lconq\.ma/gi, origin)
      .replace(/https?:\/\/(?:www\.)?elboutkhili\.jimdofree\.com/gi, origin);
  }

  const lessonId = lesson?.id || meta?.lessonId || '';
  const shortCode = buildShortQrCode({ docType, lessonId, code, exIdx, qIdx });

  // 2. Lien court intelligent https://lconq.com/q/<code>
  if (settings.useSmartLinks && (lessonId || code) && (rule === 'solution' || rule === 'lesson')) {
    const qs = new URLSearchParams();
    if (lessonId) qs.set('l', String(lessonId));
    if (exIdx !== null && exIdx !== undefined) qs.set('e', String(Number(exIdx) + 1));
    if (qIdx !== null && qIdx !== undefined) qs.set('q', String(Number(qIdx) + 1));
    const queryStr = qs.toString();
    return `${origin}/q/${shortCode}${queryStr ? `?${queryStr}` : ''}`;
  }

  // 3. Mode WhatsApp
  if (rule === 'whatsapp') {
    const wa = buildWhatsAppQrUrl({
      phone: phone || header?.phone || '',
      message: customMessage,
      title: title || lesson?.title || meta?.title || '',
      level: level || lesson?.level || meta?.level || '',
      template: settings.waMessageTemplate
    });
    if (wa) return wa;
  }

  // 4. Mode URL / Leçon publique directe
  if (rule === 'lesson' && lessonId) {
    return `${origin}/lessons/${encodeURIComponent(lessonId)}`;
  }
  if (rule === 'url') {
    const site = website || meta?.website || origin;
    if (site && !/lconq\.ma|elboutkhili\.jimdofree\.com/i.test(site)) {
      return /^https?:\/\//i.test(site) ? site : `https://${site}`;
    }
  }

  // 5. Fallback ultime vers WhatsApp configuré ou domaine principal https://lconq.com
  const waFallback = buildWhatsAppQrUrl({
    phone: phone || header?.phone || '',
    message: customMessage,
    title: title || lesson?.title || '',
    level: level || lesson?.level || '',
    template: settings.waMessageTemplate
  });
  return waFallback || origin;
}

/**
 * Génère un QR code PNG DataURL stylisé selon la configuration visuelle de QR Studio.
 */
export async function generateStyledQrDataUrl(payload, options = {}) {
  if (!payload || !String(payload).trim()) return '';
  const settings = options.qrSettings ? mergeQrSettings(options.qrSettings) : getCachedQrSettings();
  const st = settings.style || {};

  const width = Number(options.width) || (options.compact ? Number(st.sizeQuestion || 96) : Number(st.sizePdf || 140));
  const margin = options.margin !== undefined ? Number(options.margin) : Number(st.margin ?? 1);
  const dark = options.darkColor || st.darkColor || '#0f172a';
  const light = options.lightColor || st.lightColor || '#ffffff';
  const showFrame = options.allowFrame !== false && Boolean(options.showFrame ?? st.showFrame);
  const frameText = String(options.frameText ?? st.frameText ?? '').trim();
  const ecc = options.errorCorrectionLevel || (showFrame ? 'H' : (st.ecc || 'M'));

  const baseDataUrl = await QRCode.toDataURL(String(payload), {
    width,
    margin,
    errorCorrectionLevel: ecc,
    color: { dark, light }
  });

  if (!showFrame || !frameText || typeof document === 'undefined' || options.compact) {
    return baseDataUrl;
  }

  // Ajouter un bandeau CTA discret sous le QR (ex: "CORRIGÉ") pour inciter les élèves à scanner
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const pad = Math.max(4, Math.round(width * 0.04));
        const bannerH = Math.max(20, Math.round(width * 0.2));
        const totalW = img.width + pad * 2;
        const totalH = img.height + pad * 2 + bannerH;
        const canvas = document.createElement('canvas');
        canvas.width = totalW;
        canvas.height = totalH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(baseDataUrl);

        ctx.fillStyle = light;
        ctx.fillRect(0, 0, totalW, totalH);
        ctx.drawImage(img, pad, pad);

        ctx.fillStyle = dark;
        const barY = img.height + pad + 2;
        ctx.fillRect(pad, barY, img.width, bannerH - 4);

        ctx.fillStyle = light;
        const fontSize = Math.max(10, Math.round(bannerH * 0.56));
        ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(frameText.slice(0, 14), totalW / 2, barY + (bannerH - 4) / 2);

        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(baseDataUrl);
      }
    };
    img.onerror = () => resolve(baseDataUrl);
    img.src = baseDataUrl;
  });
}

/**
 * Génère un fichier SVG vectoriel haute netteté pour téléchargement/impression depuis QR Studio.
 */
export async function generateStyledQrSvg(payload, options = {}) {
  if (!payload || !String(payload).trim()) return '';
  const settings = options.qrSettings ? mergeQrSettings(options.qrSettings) : getCachedQrSettings();
  const st = settings.style || {};
  return QRCode.toString(String(payload), {
    type: 'svg',
    width: Number(options.width) || 320,
    margin: Number(st.margin ?? 1),
    errorCorrectionLevel: options.errorCorrectionLevel || st.ecc || 'M',
    color: {
      dark: options.darkColor || st.darkColor || '#0f172a',
      light: options.lightColor || st.lightColor || '#ffffff'
    }
  });
}

/**
 * Génère de façon SYNCHRONE un QR Code vectoriel SVG (data:image/svg+xml) stylisé
 * selon les réglages QR Studio (couleurs, marge, correction d'erreur et cadre CTA optionnel).
 * Idéal pour les générateurs PDF synchrones (generateLessonHTML, generateCorrectionHTML) sans appel réseau externe.
 */
export function generateStyledQrSvgDataUrl(payload, options = {}) {
  if (!payload || !String(payload).trim()) return '';
  try {
    const settings = options.qrSettings ? mergeQrSettings(options.qrSettings) : getCachedQrSettings();
    const st = settings.style || {};
    const margin = options.margin !== undefined ? Math.max(0, Number(options.margin)) : Math.max(0, Number(st.margin ?? 1));
    const dark = options.darkColor || st.darkColor || '#005086';
    const light = options.lightColor || st.lightColor || '#ffffff';
    const showFrame = options.allowFrame !== false && Boolean(options.showFrame ?? st.showFrame);
    const frameText = String(options.frameText ?? st.frameText ?? '').trim().slice(0, 14);
    const ecc = options.errorCorrectionLevel || (showFrame ? 'H' : (st.ecc || 'M'));

    const qr = QRCode.create(String(payload), { errorCorrectionLevel: ecc });
    const size = qr.modules.size;
    const total = size + margin * 2;
    const bannerModules = (showFrame && frameText && !options.compact) ? Math.max(5, Math.round(size * 0.22)) : 0;
    const totalH = total + bannerModules;

    let pathD = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (qr.modules.get(r, c)) {
          pathD += `M${c + margin},${r + margin}h1v1h-1z`;
        }
      }
    }

    const escXml = (v) => String(v || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const bannerSvg = bannerModules > 0
      ? `<rect x="${margin}" y="${total - 0.3}" width="${size}" height="${bannerModules - 0.6}" rx="1.2" fill="${escXml(dark)}"/>` +
        `<text x="${total / 2}" y="${total - 0.3 + (bannerModules - 0.6) / 2}" fill="${escXml(light)}" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="${(bannerModules * 0.56).toFixed(2)}" text-anchor="middle" dominant-baseline="central">${escXml(frameText)}</text>`
      : '';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${totalH}" shape-rendering="crispEdges"><rect width="${total}" height="${totalH}" fill="${escXml(light)}"/><path d="${pathD}" fill="${escXml(dark)}"/>${bannerSvg}</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return '';
  }
}
