// src/utils/levelHelpers.js
// Utility functions for translating level IDs, normalizing level strings, and mapping legacy schools to levels.

/**
 * Normalizes any level string (Arabic, French, abbreviated, or key) to a standard level ID.
 * @param {string} rawLevel - The input level string (e.g. 'TC', 'جدع مشترك', '2bac_pc_svt')
 * @returns {string} One of the standard level IDs
 */
export const normalizeLevel = (rawLevel) => {
  if (!rawLevel) return 'common_core_sci';
  const normalized = String(rawLevel).toLowerCase().trim();
  
  // 1. Tronc Commun / الجدع المشترك (Check FIRST so 'math' / 'sci' don't hijack to 2bac)
  if (
    normalized.includes('common_core') ||
    normalized.includes('common-core') ||
    normalized.includes('tronc') ||
    normalized.includes('commun') ||
    normalized.includes('جدع') ||
    normalized.includes('مشترك') ||
    normalized === 'tc' ||
    normalized === 'tcs' ||
    normalized === 'tca' ||
    normalized === 'tck' ||
    normalized.startsWith('tc_') ||
    normalized.startsWith('tc-') ||
    normalized.startsWith('tc ')
  ) {
    if (
      normalized.includes('art') ||
      normalized.includes('lettre') ||
      normalized.includes('آداب') ||
      normalized.includes('إنسانية') ||
      normalized.includes('_arts') ||
      normalized === 'tca'
    ) {
      return 'common_core_arts';
    }
    return 'common_core_sci';
  }

  // 2. 1ère Bac / الأولى بكالوريا
  if (
    normalized.includes('1bac') ||
    normalized.includes('1_bac') ||
    normalized.includes('1-bac') ||
    normalized.includes('أولى') ||
    normalized.includes('1ère') ||
    normalized.includes('première')
  ) {
    if (
      normalized.includes('art') ||
      normalized.includes('lettre') ||
      normalized.includes('آداب') ||
      normalized.includes('إنسانية')
    ) {
      return '1bac_arts';
    }
    if (
      normalized.includes('sm') ||
      normalized.includes('math') ||
      normalized.includes('رياض')
    ) {
      return '1bac_sm';
    }
    return '1bac_sci';
  }

  // 3. 2ème Bac Sciences Mathématiques
  if (
    normalized.includes('2bac_sm') ||
    normalized.includes('2bac-sm') ||
    normalized.includes('2bac sm') ||
    normalized.includes('علوم رياضية') ||
    normalized.includes('علوم رياضيات')
  ) {
    return '2bac_sm';
  }

  // 4. 2ème Bac Lettres / Arts
  if (
    (normalized.includes('2bac') || normalized.includes('ثانية')) &&
    (normalized.includes('art') || normalized.includes('lettre') || normalized.includes('آداب') || normalized.includes('إنسانية'))
  ) {
    return '2bac_arts';
  }

  // 5. 2ème Bac PC / SVT (Default for 2bac / science)
  if (
    normalized.includes('2bac') ||
    normalized.includes('ثانية') ||
    normalized.includes('pc') ||
    normalized.includes('svt') ||
    normalized.includes('تجريبية')
  ) {
    return '2bac_pc_svt';
  }

  // 6. Concours & School names detection
  if (
    normalized.includes('médecine') ||
    normalized.includes('medecine') ||
    normalized.includes('pharmacie') ||
    normalized.includes('fmp') ||
    normalized.includes('fmd') ||
    normalized.includes('dentaire') ||
    normalized.includes('encg')
  ) {
    return '2bac_pc_svt';
  }

  if (
    normalized.includes('ensa') ||
    normalized.includes('ensam') ||
    normalized.includes('inpt') ||
    normalized.includes('insea') ||
    normalized.includes('prépa') ||
    normalized.includes('prepa') ||
    normalized.includes('cpge') ||
    normalized.includes('cnc') ||
    normalized.includes('apesa')
  ) {
    return '2bac_sm';
  }

  const validKeys = ['common_core_sci', 'common_core_arts', '1bac_sci', '1bac_sm', '1bac_arts', '2bac_sm', '2bac_pc_svt', '2bac_arts'];
  if (validKeys.includes(rawLevel)) {
    return rawLevel;
  }
  
  return 'common_core_sci';
};

/**
 * Returns the human-readable display name of a level.
 * @param {string} id - The level ID (e.g., '2bac_sm')
 * @param {boolean} isArabic - Whether to return the name in Arabic
 * @returns {string} The display name
 */
export const getLevelDisplayName = (id, isArabic = false) => {
  const normId = normalizeLevel(id);
  switch (normId) {
    case 'common_core_sci': return isArabic ? 'جدع مشترك علوم' : 'Tronc Commun Scientifique';
    case 'common_core_arts': return isArabic ? 'جدع مشترك آداب' : 'Tronc Commun Littéraire';
    case '1bac_sci': return isArabic ? 'أولى باك علوم تجريبية' : '1ère Bac Sciences Expérimentales';
    case '1bac_sm': return isArabic ? 'أولى باك علوم رياضية' : '1ère Bac Sciences Mathématiques';
    case '1bac_arts': return isArabic ? 'أولى باك آداب' : '1ère Bac Littéraire';
    case '2bac_sm': return isArabic ? 'ثانية باك علوم رياضية' : '2ème Bac Sciences Mathématiques';
    case '2bac_pc_svt': return isArabic ? 'ثانية باك علوم تجريبية (PC/SVT)' : '2ème Bac Sciences Expérimentales (PC/SVT)';
    case '2bac_arts': return isArabic ? 'ثانية باك آداب' : '2ème Bac Lettres & Sciences Humaines';
    default: return id;
  }
};

/**
 * Maps a short branch slug (e.g. pc_svt, sm, sx, se, arts) to a clean readable label.
 */
const formatBranchLabel = (branch, isArabic = false) => {
  if (!branch) return '';
  const key = String(branch).toLowerCase().trim().replace(/[\s\-/]+/g, '_');
  const mapAr = {
    pc_svt: 'العلوم التجريبية (PC/SVT)',
    pc: 'العلوم الفيزيائية',
    svt: 'علوم الحياة والأرض',
    sx: 'العلوم التجريبية',
    sci: 'العلوم التجريبية',
    sm: 'العلوم الرياضية',
    se: 'العلوم الاقتصادية',
    arts: 'الآداب والعلوم الإنسانية',
    lettres: 'الآداب والعلوم الإنسانية',
  };
  const mapFr = {
    pc_svt: 'Sciences Exp. (PC / SVT)',
    pc: 'Sciences Physiques',
    svt: 'Sciences de la Vie et de la Terre',
    sx: 'Sciences Expérimentales',
    sci: 'Sciences Expérimentales',
    sm: 'Sciences Mathématiques',
    se: 'Sciences Économiques',
    ste: 'Sciences et Technologies Électriques',
    stm: 'Sciences et Technologies Mécaniques',
    arts: 'Lettres & Sc. Humaines',
    lettres: 'Lettres & Sc. Humaines',
  };
  const dict = isArabic ? mapAr : mapFr;
  if (dict[key]) return dict[key];
  return String(branch).replace(/_/g, ' / ').replace(/\s+/g, ' ').trim();
};

/**
 * Splits a Moroccan level string/code into two balanced header lines
 * (e.g. { line1: '2ème Année Bac', line2: 'Sciences Exp. (PC / SVT)' }).
 */
export const splitSummaryLevelTitle = (rawLevel, isArabic = false) => {
  if (!rawLevel) {
    return isArabic
      ? { line1: 'الجذع المشترك', line2: 'العلمي' }
      : { line1: 'Tronc Commun', line2: 'Scientifique' };
  }
  const s = String(rawLevel).trim();
  const compact = s.toLowerCase().replace(/[\s-]+/g, '_');
  if (LEVEL_CODE_RE.test(compact)) {
    const norm = normalizeLevel(compact);
    if (norm === 'common_core_sci') {
      return isArabic ? { line1: 'الجذع المشترك', line2: 'العلمي' } : { line1: 'Tronc Commun', line2: 'Scientifique' };
    }
    if (norm === 'common_core_arts') {
      return isArabic ? { line1: 'الجذع المشترك', line2: 'الآداب والعلوم الإنسانية' } : { line1: 'Tronc Commun', line2: 'Lettres & Sc. Humaines' };
    }
    if (norm === '1bac_sci') {
      return isArabic ? { line1: 'الأولى باكالوريا', line2: 'العلوم التجريبية' } : { line1: '1ère Année Bac', line2: 'Sciences Expérimentales' };
    }
    if (norm === '1bac_sm') {
      return isArabic ? { line1: 'الأولى باكالوريا', line2: 'العلوم الرياضية' } : { line1: '1ère Année Bac', line2: 'Sciences Mathématiques' };
    }
    if (norm === '1bac_arts') {
      return isArabic ? { line1: 'الأولى باكالوريا', line2: 'الآداب والعلوم الإنسانية' } : { line1: '1ère Année Bac', line2: 'Lettres & Sc. Humaines' };
    }
    if (norm === '2bac_sm') {
      return isArabic ? { line1: 'الثانية باكالوريا', line2: 'العلوم الرياضية' } : { line1: '2ème Année Bac', line2: 'Sciences Mathématiques' };
    }
    if (norm === '2bac_arts') {
      return isArabic ? { line1: 'الثانية باكالوريا', line2: 'الآداب والعلوم الإنسانية' } : { line1: '2ème Année Bac', line2: 'Lettres & Sc. Humaines' };
    }
    if (norm === '2bac_pc_svt') {
      return isArabic ? { line1: 'الثانية باكالوريا', line2: 'العلوم التجريبية (PC/SVT)' } : { line1: '2ème Année Bac', line2: 'Sciences Exp. (PC / SVT)' };
    }
  }

  if (isArabic) {
    if (s.includes('جدع') || s.includes('مشترك') || s.includes('tronc') || s.includes('tc')) {
      if (s.includes('آداب') || s.includes('إنسان') || s.includes('art') || s.includes('lettre')) {
        return { line1: 'الجذع المشترك', line2: 'الآداب والعلوم الإنسانية' };
      }
      return { line1: 'الجذع المشترك', line2: 'العلمي' };
    }
    if (s.includes('2') || s.includes('ثانية')) {
      if (s.includes('رياض') || s.includes('sm')) return { line1: 'الثانية باكالوريا', line2: 'العلوم الرياضية' };
      if (s.includes('آداب') || s.includes('art')) return { line1: 'الثانية باكالوريا', line2: 'الآداب والعلوم الإنسانية' };
      return { line1: 'الثانية باكالوريا', line2: 'العلوم التجريبية' };
    }
    if (s.includes('1') || s.includes('أولى')) {
      if (s.includes('آداب') || s.includes('art')) return { line1: 'الأولى باكالوريا', line2: 'الآداب والعلوم الإنسانية' };
      return { line1: 'الأولى باكالوريا', line2: 'العلوم التجريبية' };
    }
    const words = s.split(/\s+/);
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      return { line1: words.slice(0, mid).join(' '), line2: words.slice(mid).join(' ') };
    }
    return { line1: s, line2: '' };
  }

  if (/tronc\s*commun/i.test(s)) {
    const rest = s.replace(/tronc\s*commun/i, '').replace(/^[\s\-_:]+/, '').trim();
    return { line1: 'Tronc Commun', line2: formatBranchLabel(rest, false) || 'Scientifique' };
  }

  if (/2\s*(è|e|eme|ème)?\s*(année\s*)?bac/i.test(s)) {
    const rest = s.replace(/2\s*(è|e|eme|ème)?\s*(année\s*)?bac/i, '').replace(/^[\s\-_:]+/, '').trim();
    return { line1: '2ème Année Bac', line2: formatBranchLabel(rest, false) || 'Sciences' };
  }

  if (/1\s*(è|e|ere|ère)?\s*(année\s*)?bac/i.test(s)) {
    const rest = s.replace(/1\s*(è|e|ere|ère)?\s*(année\s*)?bac/i, '').replace(/^[\s\-_:]+/, '').trim();
    return { line1: '1ère Année Bac', line2: formatBranchLabel(rest, false) || 'Sciences' };
  }

  const words = s.split(/\s+/);
  if (words.length >= 2) {
    const mid = Math.ceil(words.length / 2);
    return { line1: words.slice(0, mid).join(' '), line2: words.slice(mid).join(' ') };
  }

  return { line1: formatBranchLabel(s, isArabic) || s, line2: '' };
};

/**
 * Maps legacy school names (used in L'CONQ) to level IDs.
 * @param {string} sch - The legacy school name
 * @returns {string} The matched level ID
 */
export const mapLegacySchoolToLevel = (sch) => {
  if (!sch) return 'common_core_sci';
  const s = String(sch).toLowerCase().trim();
  if (
    s.includes('médecine') ||
    s.includes('medecine') ||
    s.includes('pharmacie') ||
    s.includes('fmp') ||
    s.includes('fmd') ||
    s.includes('dentaire') ||
    s.includes('encg')
  ) {
    return '2bac_pc_svt';
  }
  if (
    s.includes('ensa') ||
    s.includes('ensam') ||
    s.includes('inpt') ||
    s.includes('insea') ||
    s.includes('prépa') ||
    s.includes('prepa') ||
    s.includes('cpge') ||
    s.includes('cnc') ||
    s.includes('apesa')
  ) {
    return '2bac_sm';
  }
  return normalizeLevel(sch);
};

const LEVEL_CODE_RE = /^(?:common_core(?:_sci|_arts)?|1bac(?:_sci|_sm|_arts)?|2bac(?:_sm|_pc_svt|_pc|_svt|_arts)?|tc(?:_?sci|_?arts|s|a)?|tronc_commun(?:_sci|_arts)?)$/i;

/**
 * Sanitizes a single filename/document-title segment for safe OS saving.
 */
export const sanitizeFilenamePart = (value) => {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\x00-\x1F\x7F\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .replace(/\$+/g, '')
    .replace(/[\/\\]+/g, '-')
    .replace(/[:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.\-]+|[\s.]+$/g, '')
    .trim();
};

/**
 * Resolves a class/level key or readable label cleanly for PDF titles/filenames.
 */
export const formatFilenameLevel = (rawLevel, isArabic = false) => {
  const cleaned = sanitizeFilenamePart(rawLevel);
  if (!cleaned) return '';
  const asKey = cleaned.toLowerCase().replace(/[\s-]+/g, '_');
  if (LEVEL_CODE_RE.test(asKey)) {
    return sanitizeFilenamePart(getLevelDisplayName(normalizeLevel(asKey), isArabic));
  }
  return cleaned;
};

/**
 * Builds a standardized document/PDF title: "[Class/Level] - [File Type] - [Title]".
 * Browsers use HTML <title> as the default Save-as-PDF filename.
 */
export const buildPdfDocumentTitle = ({
  level = '',
  docType = '',
  title = '',
  isArabic = false,
  fallbackLevel = '',
  fallbackDocType = '',
  fallbackTitle = 'Document',
} = {}) => {
  const levelPart = formatFilenameLevel(level, isArabic) || formatFilenameLevel(fallbackLevel, isArabic);
  const typePart = sanitizeFilenamePart(docType) || sanitizeFilenamePart(fallbackDocType);
  const titlePart = sanitizeFilenamePart(title) || sanitizeFilenamePart(fallbackTitle);

  const parts = [];
  if (levelPart) parts.push(levelPart);
  if (typePart) parts.push(typePart);
  if (titlePart) parts.push(titlePart);

  const joined = parts.join(' - ') || sanitizeFilenamePart(fallbackTitle) || 'Document';
  return joined.length > 140 ? joined.slice(0, 140).replace(/[\s.\-]+$/g, '') : joined;
};

const buildPrintFilenameHelperSnippet = () => `
<style id="lconq-pdf-helper-style">
  #lconq-pdf-helper {
    position: fixed;
    bottom: 14px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    background: rgba(15, 23, 42, 0.94);
    color: #f8fafc;
    border: 1px solid rgba(56, 189, 248, 0.45);
    border-radius: 12px;
    padding: 8px 12px;
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: calc(100vw - 24px);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
    font-family: 'Cairo', 'Tajawal', system-ui, sans-serif;
    font-size: 12px;
    direction: ltr;
  }
  #lconq-pdf-helper .lph-name {
    max-width: 360px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 700;
    color: #e0f2fe;
  }
  #lconq-pdf-helper .lph-tip {
    color: #cbd5e1;
    font-size: 11px;
    white-space: nowrap;
  }
  #lconq-pdf-helper button {
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-weight: 800;
    font-family: inherit;
    font-size: 11.5px;
    padding: 4px 10px;
  }
  #lconq-pdf-helper .lph-copy {
    background: #0284c7;
    color: #ffffff;
    white-space: nowrap;
  }
  #lconq-pdf-helper .lph-close {
    background: transparent;
    color: #94a3b8;
    padding: 2px 6px;
    font-size: 14px;
  }
  @media print {
    #lconq-pdf-helper { display: none !important; }
  }
</style>
<script id="lconq-pdf-helper-script">
(function () {
  function copyTitle() {
    var t = (document.title || '').trim();
    if (!t) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).catch(function () {});
    }
    var btn = document.getElementById('lconq-copy-filename-btn');
    if (btn) {
      btn.textContent = '✓ Copié';
      btn.style.background = '#059669';
      setTimeout(function () {
        btn.textContent = '📋 Copier nom';
        btn.style.background = '#0284c7';
      }, 1800);
    }
  }
  function refreshLabel() {
    var el = document.getElementById('lconq-pdf-filename-text');
    if (el) el.textContent = document.title || 'Document PDF';
  }
  function mountHelper() {
    if (!document.body || document.getElementById('lconq-pdf-helper')) return;
    var bar = document.createElement('div');
    bar.id = 'lconq-pdf-helper';
    bar.innerHTML =
      '<span class="lph-name" id="lconq-pdf-filename-text"></span>' +
      '<button type="button" class="lph-copy" id="lconq-copy-filename-btn">📋 Copier nom</button>' +
      '<span class="lph-tip" dir="rtl">💡 اختر <b>Enregistrer au format PDF</b> للتسمية التلقائية (أو <b>Ctrl+V</b> مع Microsoft Print to PDF)</span>' +
      '<button type="button" class="lph-close" id="lconq-close-helper-btn" title="Fermer">×</button>';
    document.body.appendChild(bar);
    refreshLabel();
    document.getElementById('lconq-copy-filename-btn').addEventListener('click', copyTitle);
    document.getElementById('lconq-close-helper-btn').addEventListener('click', function () { bar.remove(); });
    var titleEl = document.querySelector('title');
    if (titleEl && typeof MutationObserver !== 'undefined') {
      new MutationObserver(refreshLabel).observe(titleEl, { childList: true, characterData: true, subtree: true });
    }
  }
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'p') copyTitle();
  });
  document.addEventListener('pointerdown', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (btn && /print|imprim|طباعة/i.test((btn.getAttribute('onclick') || '') + ' ' + (btn.textContent || ''))) {
      copyTitle();
    }
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHelper);
  } else {
    mountHelper();
  }
})();
</script>`;

/**
 * Opens generated printable HTML via a same-origin Blob URL (never raw about:blank)
 * so Chrome/Edge pre-fills the Save-as-PDF filename cleanly from <title>, and equips
 * the preview window with automatic filename clipboard copy for Windows Print-to-PDF.
 */
export const openHtmlPrintWindow = (
  html,
  {
    features = '',
    existingWindow = null,
    fallbackAlert = "Veuillez autoriser les fenêtres pop-up pour afficher et imprimer ce document.",
    autoPrint = false,
    autoPrintDelayMs = 450,
  } = {}
) => {
  let finalHtml = String(html || '');
  const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  if (origin && !/<base\b/i.test(finalHtml) && /<head\b[^>]*>/i.test(finalHtml)) {
    finalHtml = finalHtml.replace(/<head\b([^>]*)>/i, (_, attrs) => `<head${attrs}>\n<base href="${origin}/">`);
  }

  // Pre-copy extracted document title immediately during user click gesture
  try {
    const titleMatch = finalHtml.match(/<title>([\s\S]*?)<\/title>/i);
    if (titleMatch && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      const decodedTitle = titleMatch[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim();
      if (decodedTitle) navigator.clipboard.writeText(decodedTitle).catch(() => {});
    }
  } catch (_) {}

  if (!finalHtml.includes('id="lconq-pdf-helper-script"')) {
    const snippet = buildPrintFilenameHelperSnippet();
    finalHtml = /<\/body>/i.test(finalHtml)
      ? finalHtml.replace(/<\/body>/i, () => `${snippet}\n</body>`)
      : `${finalHtml}\n${snippet}`;
  }

  const blob = new Blob([finalHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  let win = existingWindow;
  if (win && !win.closed) {
    try {
      win.location.replace(url);
    } catch (_) {
      win.location.href = url;
    }
  } else {
    win = window.open(url, '_blank', features || undefined);
    if (!win) {
      URL.revokeObjectURL(url);
      if (fallbackAlert) alert(fallbackAlert);
      return null;
    }
  }

  const cleanup = () => {
    try { URL.revokeObjectURL(url); } catch (_) {}
  };
  try {
    win.addEventListener('beforeunload', cleanup, { once: true });
  } catch (_) {}
  setTimeout(cleanup, 5 * 60 * 1000);

  if (autoPrint) {
    try {
      win.addEventListener('load', () => {
        setTimeout(() => {
          try { win.print(); } catch (_) {}
        }, autoPrintDelayMs);
      }, { once: true });
    } catch (_) {}
  }

  try { win.focus(); } catch (_) {}
  return win;
};
