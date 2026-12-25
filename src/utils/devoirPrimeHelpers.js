// src/utils/devoirPrimeHelpers.js
// Helpers for DEVOIR PRIME: metadata defaults from settings, exercise-to-question parsing,
// dotted line estimation, and QR payload generation.

import {
  getSectionImageEntries,
  getImageItemUrl,
  FIGURE_TOKEN_GLOBAL_RE,
  normalizeFigurePosition,
} from './figureShortcodes.js';
import { normalizeGraphSpec } from './mathGraphPlotter.js';
import { splitExerciseTextToBlocks } from './nationalExamHelpers.js';
import { resolveDocumentQrPayload } from './qrEngine.js';

const VISUAL_CUE_RE = /(?:graphique\s*(?:ci[- ]dessous|suivant)|courbe[s]?.*(?:ci[- ]dessous|rep[èe]re)|figure\s*(?:ci[- ]dessous|suivante)|sch[ée]ma\s*(?:ci[- ]dessous|suivant)|tableau\s*ci[- ]dessous|repr[ée]sente.*(?:courbe|graphique)|dans\s+un\s+(?:m[êe]me\s+)?rep[èe]re|الشكل\s*(?:جانبه|أسفله)|المبيان)/i;

function collectReferencedFigIdsInStrings(strings = []) {
  const ids = new Set();
  const re = new RegExp(FIGURE_TOKEN_GLOBAL_RE.source, 'gi');
  strings.forEach((s) => {
    if (!s) return;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(String(s))) !== null) {
      ids.add(m[1].trim().toLowerCase());
    }
  });
  return ids;
}

function toFigureObj(it, fallbackId = '') {
  const url = getImageItemUrl(it);
  if (!url) return null;
  const normPos = normalizeFigurePosition(it.position);
  return {
    figId: it.figId !== undefined && it.figId !== null && String(it.figId).trim() !== '' ? String(it.figId).trim() : fallbackId,
    url,
    caption: it.caption || it.alt || '',
    width_pct: Number(it.width_pct) || 75,
    align: it.align || 'center',
    position: normPos || it.position || '',
  };
}

function normalizeImageList(primaryImg, imgList) {
  const seen = new Set();
  const out = [];
  const pushImg = (entry) => {
    if (!entry) return;
    const obj = typeof entry === 'string' ? { url: entry, caption: '', width_pct: 75, align: 'center' } : toFigureObj(entry);
    if (!obj || !obj.url || seen.has(obj.url)) return;
    seen.add(obj.url);
    out.push(obj);
  };
  if (Array.isArray(imgList)) imgList.forEach(pushImg);
  if (primaryImg) pushImg(primaryImg);
  return out;
}

function distributeUnplacedFigures(sectionFigures, preamble, preambleImages, questions) {
  if (!Array.isArray(sectionFigures) || sectionFigures.length === 0) {
    return { preambleImages, questions };
  }

  const allTexts = [
    preamble || '',
    ...(questions || []).flatMap(q => [
      q.text || '',
      ...(q.steps || []),
      ...(q.leftSteps || []),
      ...(q.rightSteps || []),
      q.finalBox || '',
    ]),
  ];
  const refIds = collectReferencedFigIdsInStrings(allTexts);

  const alreadyPlacedUrls = new Set();
  (preambleImages || []).forEach(img => { if (img?.url) alreadyPlacedUrls.add(img.url); });
  (questions || []).forEach(q => {
    if (q?.image) alreadyPlacedUrls.add(q.image);
    (q?.images || []).forEach(img => { if (img?.url) alreadyPlacedUrls.add(img.url); });
  });

  const nextPreambleImgs = [...(preambleImages || [])];
  const nextQuestions = (questions || []).map(q => ({
    ...q,
    images: [...(q.images || [])],
  }));

  sectionFigures.forEach((fig) => {
    if (!fig?.url) return;
    if (fig.figId && refIds.has(String(fig.figId).toLowerCase())) return;
    if (alreadyPlacedUrls.has(fig.url)) return;

    if (fig.position === 'before') {
      nextPreambleImgs.push(fig);
      alreadyPlacedUrls.add(fig.url);
      return;
    }

    // Try matching a question/stem whose wording explicitly refers to a figure/graph below
    const matchIdx = nextQuestions.findIndex(q => VISUAL_CUE_RE.test(q.text || '') && !q.image && (!q.images || q.images.length === 0));
    if (matchIdx !== -1) {
      nextQuestions[matchIdx].image = fig.url;
      nextQuestions[matchIdx].imageCaption = fig.caption || '';
      nextQuestions[matchIdx].images.push(fig);
      alreadyPlacedUrls.add(fig.url);
      return;
    }

    // Secondary fallback: attach to exercise preamble so it is always visible
    nextPreambleImgs.push(fig);
    alreadyPlacedUrls.add(fig.url);
  });

  return { preambleImages: nextPreambleImgs, questions: nextQuestions };
}

const BRANCH_AR_BY_LEVEL = {
  '2bac_pc_svt': 'مسلك علوم الحياة والأرض ومسلك العلوم الفيزيائية (خيار فرنسية)',
  '2bac_sm': 'مسلك العلوم الرياضية (أ) و (ب) (خيار فرنسية)',
  '2bac_arts': 'مسلك الآداب والعلوم الإنسانية',
  '1bac_sci': 'الأولى بكالوريا علوم تجريبية / رياضية (خيار فرنسية)',
  '1bac_arts': 'الأولى بكالوريا آداب وعلوم إنسانية',
  'common_core_sci': 'الجذع المشترك العلمي (خيار فرنسية)',
  'common_core_arts': 'الجذع المشترك للآداب والعلوم الإنسانية',
};

const COEFF_BY_LEVEL = {
  '2bac_pc_svt': '7',
  '2bac_sm': '9',
  '2bac_arts': '1',
  '1bac_sci': '7',
  '1bac_arts': '1',
  'common_core_sci': '4',
  'common_core_arts': '2',
};

/**
 * Reads global teacher/platform settings safely from localStorage.
 */
export function getGlobalPrimeSettings() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      profName: '',
      profPhone: '',
      academicYear: '',
      brandName: 'MATHS XYZ',
      handle: '',
      academy: '',
      school: '',
      ministryLogo: '',
    };
  }

  let profName = localStorage.getItem('profName') || '';
  let profPhone = localStorage.getItem('profPhone') || '';
  let academicYear = localStorage.getItem('profAcademicYear') || localStorage.getItem('academicYear') || '';
  let brandName = localStorage.getItem('devoirPrimeBrand') || '';
  let handle = localStorage.getItem('devoirPrimeHandle') || '';
  let academy = localStorage.getItem('profAcademy') || '';
  let school = localStorage.getItem('profSchool') || '';
  let ministryLogo = localStorage.getItem('ministryLogo') || '';

  try {
    const cached = localStorage.getItem('branding_config') || localStorage.getItem('config_branding');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (!academicYear) academicYear = parsed.profAcademicYear || parsed.academicYear || '';
      if (!profName) profName = parsed.profName || parsed.teacherName || '';
      if (!profPhone) profPhone = parsed.profPhone || parsed.phone || '';
      if (!brandName) brandName = parsed.brandName || parsed.platformName || '';
      if (!academy) academy = parsed.academy || parsed.profAcademy || '';
      if (!school) school = parsed.school || parsed.profSchool || '';
      if (!ministryLogo) ministryLogo = parsed.ministryLogo || '';
    }
  } catch (_) {}

  if (!academicYear) {
    const y = new Date().getFullYear();
    academicYear = `${y} - ${y + 1}`;
  }

  return {
    profName,
    profPhone,
    academicYear,
    brandName: brandName || 'MATHS PRIME',
    handle: handle || profPhone || '@prof_maths',
    academy,
    school,
    ministryLogo,
  };
}

/**
 * Builds normalized metadata for DEVOIR PRIME page 1 cover header & running headers.
 */
export function getDefaultDevoirPrimeMeta(lesson = {}, settings = {}) {
  const content = lesson?.content || {};
  const header = content?.header || lesson?.header || {};
  const savedMeta = content?.devoir_prime_meta || lesson?.devoir_prime_meta || header?.devoir_prime_meta || {};
  const globalCfg = getGlobalPrimeSettings();

  const level = savedMeta.level || lesson?.level || content?.level || header?.level || '2bac_pc_svt';
  const rawTitle = savedMeta.title || lesson?.title || header?.fiche_title || 'فرض محروس رقم 1';

  // Detect whether this document is a Moroccan National Exam (Examen National)
  const isNational = Boolean(
    savedMeta.isNational ||
    lesson?.docType === 'national' ||
    lesson?.type === 'national' ||
    content?.doc_type === 'national' ||
    header?.doc_type === 'national' ||
    header?.is_national_exam ||
    lesson?.is_national_exam ||
    /national|وطني|baccalaur[ée]at|examen\s*national/i.test(rawTitle)
  );

  // Normalize academic year display (e.g. "2025/2026" -> "2025 - 2026")
  const rawYear = settings?.academicYear || savedMeta.academicYear || header?.academic_year || globalCfg.academicYear;
  const academicYear = String(rawYear || '').replace(/\s*\/\s*/g, ' - ').trim();

  const teacherRaw = savedMeta.teacher || header?.teacher || lesson?.teacher || globalCfg.profName || '';
  const teacher = teacherRaw
    ? (/^(pr\.?|prof\.?)/i.test(teacherRaw.trim()) ? teacherRaw.trim() : `Pr. ${teacherRaw.trim()}`)
    : (isNational ? '' : 'Pr. Professeur');

  const brandName = savedMeta.brandName || globalCfg.brandName || 'MATHS PRIME';
  const handle = savedMeta.handle || header?.phone || lesson?.phone || globalCfg.handle || '';
  const neMeta = header?.national_exam_meta || content?.national_exam_meta || lesson?.national_exam_meta || {};
  const titleYearMatch = `${rawTitle} ${savedMeta.semester || ''} ${neMeta.session || ''}`.match(/\b(20[0-2][0-9]|199[0-9])\b/);
  const examYear = neMeta.year || (titleYearMatch ? titleYearMatch[1] : '');
  const code = savedMeta.code || neMeta.code || (isNational ? (level.includes('sm') || /sciences?\s*math|علوم\s*رياضية/i.test(rawTitle) ? 'NS 26F' : 'NS 22F') : '');

  const defaultTitle = isNational
    ? (rawTitle && rawTitle !== 'فرض محروس رقم 1' ? rawTitle : 'الامتحان الوطني الموحد للبكالوريا')
    : rawTitle;

  const baseSemester = isNational
    ? (savedMeta.semester || neMeta.session || (/rattrapage|استدراك/i.test(rawTitle) ? 'الدورة الاستدراكية' : 'الدورة العادية'))
    : (savedMeta.semester || 'الدورة الأولى');
  const defaultSemester = isNational && examYear && !String(baseSemester).includes(examYear)
    ? `${baseSemester} ${examYear}`
    : baseSemester;

  const defaultDuration = isNational
    ? (savedMeta.duration || (level.includes('sm') ? '4 ساعات' : '3 ساعات'))
    : (savedMeta.duration || '2س');

  const defaultCoeff = isNational
    ? (savedMeta.coefficient || (level.includes('sm') ? '9' : '7'))
    : (savedMeta.coefficient || COEFF_BY_LEVEL[level] || '7');

  return {
    title: defaultTitle,
    semester: defaultSemester,
    academicYear,
    teacher,
    brandName,
    code,
    handle,
    subject: savedMeta.subject || 'الرياضيات',
    branch: savedMeta.branch || BRANCH_AR_BY_LEVEL[level] || BRANCH_AR_BY_LEVEL['2bac_pc_svt'],
    duration: defaultDuration,
    coefficient: defaultCoeff,
    ministryLine1: savedMeta.ministryLine1 || 'المملكة المغربية',
    ministryLine2: savedMeta.ministryLine2 || 'وزارة التربية الوطنية والتعليم الأولي والرياضة',
    ministryLine3: savedMeta.ministryLine3 || (isNational ? 'المركز الوطني للامتحانات المدرسية وتقييم التعلمات' : (globalCfg.school || globalCfg.academy || 'المركز الوطني للامتحانات المدرسية وتقييم التعلمات')),
    ministryLogo: globalCfg.ministryLogo || settings?.ministryLogo || savedMeta.ministryLogo || '',
    showQR: savedMeta.showQR !== undefined ? Boolean(savedMeta.showQR) : true,
    showStudentStrip: savedMeta.showStudentStrip !== undefined ? Boolean(savedMeta.showStudentStrip) : true,
    solutionStyle: savedMeta.solutionStyle || 'clean_math', // 'clean_math' | 'handwritten'
    docLang: savedMeta.docLang || 'auto', // 'auto' | 'ar' | 'fr'
    isNational,
    level,
  };
}

/**
 * Checks whether a text string or exercise is predominantly Arabic (RTL).
 */
export function isArabicPrimeText(str = '') {
  if (!str || typeof str !== 'string') return false;
  const hasArabic = /[\u0600-\u06FF]/.test(str);
  if (!hasArabic) return false;
  // Ignore pure French BIOF texts that happen to not contain Arabic prose sentences
  const arCount = (str.match(/[\u0600-\u06FF]/g) || []).length;
  const frMathVerbs = /\b(?:montrer|calculer|d[ée]terminer|r[ée]soudre|[ée]tudier|v[ée]rifier|d[ée]duire|construire|tracer|on\s+consid[èe]re|soit\s+la\s+fonction)\b/i.test(str);
  if (frMathVerbs && arCount < 12) return false;
  return arCount >= 2;
}

/**
 * Determines if the overall DEVOIR PRIME document is in Arabic.
 */
export function isArabicPrimeDoc(meta = {}, exercises = []) {
  if (meta?.docLang === 'ar') return true;
  if (meta?.docLang === 'fr') return false;
  const level = String(meta?.level || '').toLowerCase();
  if (level.includes('arts')) return true;
  const sampleText = (exercises || [])
    .slice(0, 3)
    .map(ex => `${ex.title || ''} ${ex.preamble || ''} ${(ex.questions || []).slice(0, 4).map(q => q.text || '').join(' ')}`)
    .join(' ');
  if (sampleText.trim()) {
    return isArabicPrimeText(sampleText);
  }
  return isArabicPrimeText(`${meta?.title || ''} ${meta?.branch || ''}`);
}

/**
 * Formats question points badge for display according to language (Arabic "ن" vs French "pt").
 */
export function formatDisplayPoints(ptsStr = '1 pt', isAr = false) {
  const raw = String(ptsStr || (isAr ? '1 ن' : '1 pt')).trim();
  if (!isAr) return raw;
  return raw.replace(/\bpts?\b/gi, 'ن').replace(/\bpoints?\b/gi, 'نقط');
}

/**
 * Repairs common JSON/control-character corruptions inside LaTeX strings
 * (e.g. `\n` splitting `\not\subset` into `\n` + `ot\subset`, or `otin` instead of `\notin`),
 * and converts short inline `$$...$$` inside mixed prose lines into single `$...$`.
 */
export function repairCorruptedLatex(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(/\r\n/g, '\n')
    // Repair literal newline or escaped \n that ate the `\n` of `\not` or `\notin`
    .replace(/(\$\$|\$[^$]*?)(?:\n|\\n)\s*otin\b/g, '$1\\notin')
    .replace(/(\$\$|\$[^$]*?)(?:\n|\\n)\s*ot(?=\s*(?:\\(?:subset|subseteq|supset|supseteq|in|ni|equiv|approx|sim|cong|parallel|perp)|[=<>]))/g, '$1\\not')
    .replace(/(?:\n|\\n)\s*ot(?=\\(?:subset|subseteq|supset|supseteq|in|ni|equiv|approx|sim|cong|parallel|perp)\b)/g, ' \\not')
    // Repair bare `ot\subset` or `otin` where backslash+n got stripped before save
    .replace(/(?<![a-zA-Z\\])ot(?=\\(?:subset|subseteq|supset|supseteq|in|ni|equiv|approx|sim|cong|parallel|perp)\b)/g, '\\not')
    .replace(/(?<![a-zA-Z\\])otin(?=[\\\{\sA-Z0-9\(\[]|$)/g, '\\notin ')
    // Repair literal tab/CR/formfeed/backspace that ate \t, \r, \f, \b in \times, \text, \rightarrow, \frac, \begin, \boxed
    .replace(/\t(?=(?:imes|ext|an|heta|au|o|frac)\b)/g, '\\t')
    .replace(/\r(?=(?:ight|ho|angle|ceil|floor))/g, '\\r')
    .replace(/\f(?=(?:rac|orall)\b)/g, '\\f')
    .replace(/\x08(?=(?:egin|ar|ig|oxed|eta)\b)/g, '\\b');

  // If a single line contains prose AND short inline `$$expr$$` (not array/cases/aligned), downgrade `$$` -> `$` so it doesn't break onto a centered block line!
  s = s
    .split('\n')
    .map((line) => {
      if (!line.includes('$$')) return line;
      const stripped = line.replace(/\$\$[\s\S]*?\$\$/g, '').trim();
      if (!stripped) return line; // standalone display equation line
      return line.replace(/\$\$([^$\n]+?)\$\$/g, (full, inner) => {
        if (/\\begin\{(?:array|cases|aligned|matrix|pmatrix|vmatrix|gather|split)\}/.test(inner)) {
          return full;
        }
        return `$${inner.trim()}$`;
      });
    })
    .join('\n');

  return s;
}

/**
 * Cleans LaTeX / markdown text safely without corrupting LaTeX commands.
 */
export function cleanPrimeText(str) {
  if (!str || typeof str !== 'string') return '';
  const repaired = repairCorruptedLatex(str);
  const parts = repaired.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        return part
          .replace(/\\(?!n(?:eq|e|otin|abla|subseteq|supseteq|exists|parallel|atural|earrow|warrow|i|ot|eg|u)\b)n/gi, '\n')
          .replace(/(?<![a-zA-Z\\])otin(?=[\\\{\sA-Z0-9\(\[]|$)/g, '\\notin ')
          .replace(/(?<![a-zA-Z\\])ot(?=\\(?:subset|subseteq|supset|supseteq|in|ni|equiv|approx|sim|cong|parallel|perp)\b)/g, '\\not');
      }
      return part
        .replace(/\\(?!n(?:eq|e|otin|abla|subseteq|supseteq|exists|parallel|atural|earrow|warrow|i|ot|eg|u)\b)n/gi, '\n');
    })
    .join('')
    .replace(/\r\n/g, '\n')
    .trim();
}

export const MIN_DP_LINES = 2;
export const MAX_DP_LINES = 36;

/**
 * Checks whether a question already contains a structured or text solution or graph.
 */
export function hasSolutionContent(q) {
  if (!q || q.isStem) return false;
  return Boolean(
    (Array.isArray(q.steps) && q.steps.some(s => String(s || '').trim())) ||
    (q.finalBox && String(q.finalBox).trim()) ||
    (q.solution && String(q.solution).trim()) ||
    (Array.isArray(q.leftSteps) && q.leftSteps.some(s => String(s || '').trim())) ||
    (Array.isArray(q.rightSteps) && q.rightSteps.some(s => String(s || '').trim())) ||
    (q.leftConclusion && String(q.leftConclusion).trim()) ||
    (q.rightConclusion && String(q.rightConclusion).trim()) ||
    q.graph
  );
}

/**
 * Computes visual dotted lines needed for a single solution line/expression,
 * accounting for text wrapping, newlines, fractions, integrals, limits, and matrices/cases.
 */
function measureSolutionLineCost(line = '', isArabic = false, wrapWidth = null) {
  const raw = String(line || '').trim();
  if (!raw) return 0;

  const subLines = raw.split('\n');
  let total = 0;
  const maxChars = wrapWidth || (isArabic ? 58 : 76);

  for (const sub of subLines) {
    const t = sub.trim();
    if (!t) continue;
    // Strip formatting/math wrappers to estimate real rendered character width
    const visibleText = t
      .replace(/\$\$/g, '')
      .replace(/\$/g, '')
      .replace(/\\(?:frac|dfrac|sqrt|mathbb|mathcal|text|left|right|vec|overrightarrow|overline)\b/g, ' ')
      .replace(/[{}]/g, '')
      .trim();

    let rows = Math.max(1, Math.ceil(visibleText.length / maxChars));

    // Multi-line LaTeX environments (cases, aligned, array, matrix)
    const isMatrixEnv = /\\begin\{(?:cases|aligned|align\*?|array|pmatrix|bmatrix|matrix)\}/i.test(t);
    if (isMatrixEnv) {
      const rowBreaks = (t.match(/\\\\/g) || []).length;
      rows = Math.max(rows, rowBreaks + 2);
    }

    // Tall display formulas / fractions / integrals / limits need vertical breathing room
    const hasDisplay = t.includes('$$');
    const tallOps = (t.match(/\\(?:frac|dfrac|int|sum|prod|lim)\b/g) || []).length;
    if (hasDisplay && !isMatrixEnv) {
      rows = Math.max(rows + 1, tallOps > 0 ? 2 : 1);
    } else if (tallOps > 0 && !isMatrixEnv) {
      rows += Math.min(2, tallOps);
    }

    total += rows;
  }

  return total;
}

/**
 * Accurately estimates the number of 29px dotted lines needed to fit a question's full solution,
 * including wrapped math steps, two-column splits, final boxed conclusion, and embedded SVG graphs.
 */
export function estimateSolutionLineCount(qOrRes = {}) {
  if (!qOrRes || qOrRes.isStem) return 0;
  const textSample = [
    ...(qOrRes.steps || []),
    qOrRes.finalBox || '',
    ...(qOrRes.leftSteps || []),
    ...(qOrRes.rightSteps || []),
  ].join(' ');
  const isArabic = /[\u0600-\u06FF]/.test(textSample);

  let lines = 0;
  const hasTwoCols = qOrRes.layout === 'two_columns' && (
    (Array.isArray(qOrRes.leftSteps) && qOrRes.leftSteps.length > 0) ||
    (Array.isArray(qOrRes.rightSteps) && qOrRes.rightSteps.length > 0)
  );

  if (hasTwoCols) {
    const colWrap = isArabic ? 32 : 40;
    const leftCost = (qOrRes.leftTitle ? 1 : 0)
      + (qOrRes.leftSteps || []).reduce((s, st) => s + measureSolutionLineCost(st, isArabic, colWrap), 0)
      + (qOrRes.leftConclusion ? measureSolutionLineCost(qOrRes.leftConclusion, isArabic, colWrap) + 1 : 0);
    const rightCost = (qOrRes.rightTitle ? 1 : 0)
      + (qOrRes.rightSteps || []).reduce((s, st) => s + measureSolutionLineCost(st, isArabic, colWrap), 0)
      + (qOrRes.rightConclusion ? measureSolutionLineCost(qOrRes.rightConclusion, isArabic, colWrap) + 1 : 0);
    lines = Math.max(leftCost, rightCost);
  } else {
    const stepsArr = Array.isArray(qOrRes.steps) && qOrRes.steps.length > 0
      ? qOrRes.steps
      : (qOrRes.solution ? String(qOrRes.solution).split('\n').filter(Boolean) : []);
    lines += stepsArr.reduce((s, st) => s + measureSolutionLineCost(st, isArabic), 0);
  }

  if (qOrRes.finalBox && String(qOrRes.finalBox).trim()) {
    lines += Math.max(2, measureSolutionLineCost(qOrRes.finalBox, isArabic) + 1);
  }

  if (qOrRes.graph) {
    // SVG graph preview takes ~250-300px height (approx. 9 dotted lines)
    lines += 9;
  }

  if (lines <= 0) return 0;
  // +1 margin line so dotted borders never crowd the final box
  return Math.max(4, Math.min(MAX_DP_LINES, lines + 1));
}

/**
 * Estimates an appropriate number of dotted writing lines for a question based on its points and text.
 */
export function estimateDottedLines(pointsStr = '', text = '') {
  const match = String(pointsStr || '').match(/(\d+(?:[.,]\d+)?)/);
  const pts = match ? parseFloat(match[1].replace(',', '.')) : 1;

  let lines = 5;
  if (pts <= 0.5) lines = 4;
  else if (pts <= 0.75) lines = 5;
  else if (pts <= 1) lines = 5;
  else if (pts <= 1.5) lines = 7;
  else if (pts <= 2) lines = 9;
  else lines = 10;

  if (/tableau de variations|courbe|repr[ée]sentation graphique|tracer|d[ée]rivabilit[ée]/i.test(text)) {
    lines = Math.max(lines, 7);
  }
  return Math.max(3, Math.min(14, lines));
}

/**
 * Extracts a numeric points value from a string like "1.5 pt", "(2 pts)", "0,75 ن".
 */
export function parseNumericPoints(val) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  const m = String(val || '').match(/(\d+(?:[.,]\d+)?)/);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/**
 * Formats points badge cleanly (e.g. "1 pt", "0.5 pt", "1.5 pt", "2 pts").
 */
export function formatPointBadge(val) {
  const n = parseNumericPoints(val);
  if (!n) return '1 pt';
  const formatted = Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
  return n > 1 ? `${formatted} pt` : `${formatted} pt`;
}

/**
 * Splits raw exercise content/items into preamble + individual structured questions.
 */
function parseSectionIntoPrimeExercise(sec, exIdx) {
  const rawTitle = (sec.title || sec.section_header || sec.name || `Exercice ${exIdx + 1}`)
    .replace(/\*\*/g, '')
    .replace(/:\s*$/, '')
    .trim();

  // Extract points from title or sec.points
  let exPointsNum = parseNumericPoints(sec.points);
  let cleanTitle = rawTitle;
  const titlePtsMatch = rawTitle.match(/\(\s*(\d+(?:[.,]\d+)?)\s*(?:pts?|points?|ن|نقطة|نقط)\s*\)/i);
  if (titlePtsMatch) {
    if (!exPointsNum) exPointsNum = parseNumericPoints(titlePtsMatch[1]);
    cleanTitle = rawTitle.replace(titlePtsMatch[0], '').replace(/:\s*$/, '').trim();
  }

  const pointsRegex = /\(\s*(\d+(?:[.,]\d+)?)\s*(?:pts?|points?|ن|نقطة|نقط)\s*\)/i;
  const leadingPtsRegex = /^[\(\[]\s*(\d+(?:[.,]\d+)?)\s*(?:pts?|points?|ن)?\s*[\)\]]\s*/i;
  const qStartRegex = /^(?:\*\*)?(\d+\s*[.)]\s*[a-zأبجدهـوزحط]\s*[.)]|\d+\s*[.)]|[a-zأبجدهـوزحط]\s*[.)]|I+\s*[.)])(?:\*\*)?\s*/i;

  let preambleLines = [];
  let questions = [];

  const rawItems = Array.isArray(sec.items) && sec.items.length > 0
    ? sec.items
    : (Array.isArray(sec.questions) && sec.questions.length > 0 ? sec.questions : []);

  const sectionFigures = getSectionImageEntries(sec)
    .map(e => toFigureObj(e.item, e.figId))
    .filter(Boolean);

  const rawContent = cleanPrimeText(sec.content || sec.description || '');

  // Build candidate lines from either rawItems or rawContent
  let candidateBlocks = [];
  const mapItemToBlock = (it) => {
    const imgUrl = it?.type === 'image' ? getImageItemUrl(it) : '';
    return {
      text: cleanPrimeText(typeof it === 'string' ? it : (it?.text || it?.question || it?.content || '')),
      points: it?.points || it?.pts || '',
      type: it?.type || 'auto',
      solution: it?.solution || it?.answer || '',
      image: imgUrl || null,
      imageObj: imgUrl ? toFigureObj(it) : null,
      caption: it?.caption || it?.alt || '',
    };
  };

  const isNonEmptyTextItem = (it) => {
    if (typeof it === 'string') return Boolean(cleanPrimeText(it).trim());
    if (!it || it.type === 'image' || it.type === 'table' || Array.isArray(it.grid_items)) return false;
    return Boolean(cleanPrimeText(it.text || it.question || it.content || '').trim());
  };
  const textItemsCount = rawItems.filter(isNonEmptyTextItem).length;

  const parseRawContentBlocks = (contentStr) => {
    const blocks = splitExerciseTextToBlocks(contentStr);
    if (blocks.length >= 2) {
      return blocks.map(b => ({
        text: b.kind === 'question' ? `${b.number ? `${b.number} ` : ''}${b.text}`.trim() : b.text,
        points: b.points || '',
        type: b.kind === 'question' ? 'bullet' : 'text',
        solution: b.solution || '',
        image: null,
        imageObj: null,
        caption: '',
      })).filter(b => b.text);
    }
    return contentStr.split('\n').map(l => ({ text: l.trim(), type: 'auto' })).filter(b => b.text);
  };

  if (rawItems.length > 0 && textItemsCount > 0) {
    // Check if rawContent has full multi-line text while rawItems only has 1 summary entry (e.g. + 1 image)
    const firstTextItem = rawItems.find(isNonEmptyTextItem);
    const firstItemText = cleanPrimeText(typeof firstTextItem === 'string' ? firstTextItem : (firstTextItem?.text || ''));
    if (textItemsCount === 1 && rawContent && rawContent.split('\n').length > 2 && (!firstItemText || !rawContent.startsWith(firstItemText.slice(0, 20)))) {
      candidateBlocks = parseRawContentBlocks(rawContent);
    } else {
      const mapped = rawItems.map(mapItemToBlock).filter(b => b.text || b.image);
      // If mapped has only 1 giant concatenated text item, split it cleanly into sub-questions too
      if (textItemsCount === 1 && firstItemText && splitExerciseTextToBlocks(firstItemText).length >= 2) {
        const imgs = mapped.filter(b => b.image);
        candidateBlocks = [...parseRawContentBlocks(firstItemText), ...imgs];
      } else {
        candidateBlocks = mapped;
      }
    }
  } else if (rawContent) {
    candidateBlocks = parseRawContentBlocks(rawContent);
  } else if (rawItems.length > 0) {
    candidateBlocks = rawItems.map(mapItemToBlock).filter(b => b.text || b.image);
  }

  // Group candidate blocks into preamble (before first numbered question) and questions
  let currentQ = null;
  let preambleImages = [];

  for (let i = 0; i < candidateBlocks.length; i++) {
    const blk = candidateBlocks[i];
    if (blk.image) {
      const figObj = blk.imageObj || { url: blk.image, caption: blk.caption || '', width_pct: 75, align: 'center' };
      const hasMoreTextAfter = candidateBlocks.slice(i + 1).some(b => !b.image && b.text);
      const cueTarget = (!hasMoreTextAfter && (!currentQ || !VISUAL_CUE_RE.test(currentQ.text || '')))
        ? questions.find(q => VISUAL_CUE_RE.test(q.text || '') && !q.image)
        : null;
      if (cueTarget) {
        cueTarget.image = blk.image;
        cueTarget.imageCaption = blk.caption || '';
        cueTarget.images.push(figObj);
      } else if (currentQ) {
        if (!currentQ.image) currentQ.image = blk.image;
        if (!currentQ.imageCaption) currentQ.imageCaption = blk.caption || '';
        currentQ.images.push(figObj);
      } else {
        preambleImages.push(figObj);
        preambleLines.push(`[IMAGE:${blk.image}]`);
      }
      continue;
    }

    let text = blk.text.trim();
    if (!text) continue;

    // Extract embedded points
    let pts = blk.points ? formatPointBadge(blk.points) : '';
    const ptMatch = text.match(pointsRegex);
    if (ptMatch) {
      if (!pts) pts = formatPointBadge(ptMatch[1]);
      text = text.replace(ptMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
    } else {
      const leadPt = text.match(leadingPtsRegex);
      if (leadPt) {
        if (!pts) pts = formatPointBadge(leadPt[1]);
        text = text.replace(leadPt[0], '').trim();
      }
    }

    const qMatch = text.match(qStartRegex);
    const isPartHeadingOnly = !qMatch && !pts && isPartHeadingText(text);
    if (isPartHeadingOnly) {
      if (!currentQ && questions.length === 0) {
        preambleLines.push(text);
        continue;
      }
      if (currentQ) {
        questions.push(currentQ);
      }
      currentQ = {
        id: `dp-ex${exIdx + 1}-q${questions.length + 1}`,
        number: '',
        text,
        points: '',
        _hasExplicitPoints: false,
        isStem: true,
        linesCount: 0,
        layout: 'single',
        steps: [],
        finalBox: '',
        leftTitle: '',
        leftSteps: [],
        leftConclusion: '',
        rightTitle: '',
        rightSteps: [],
        rightConclusion: '',
        qrUrl: '',
        image: null,
        images: [],
      };
      continue;
    }
    const isQuestionStart = Boolean(qMatch) || blk.type === 'bullet' || Boolean(pts);

    if (isQuestionStart) {
      if (currentQ) {
        questions.push(currentQ);
      }
      const qNum = qMatch ? qMatch[1].trim() : `${questions.length + 1}.`;
      const bodyWithoutPrefix = qMatch ? text.slice(qMatch[0].length).trim() : text;
      const resolvedPts = pts || '1 pt';

      const qSteps = blk.solution ? blk.solution.split('\n').filter(Boolean) : [];
      const basePtsLines = estimateDottedLines(resolvedPts, bodyWithoutPrefix || text);
      const qSolLines = qSteps.length > 0 ? estimateSolutionLineCount({ steps: qSteps }) : 0;

      currentQ = {
        id: `dp-ex${exIdx + 1}-q${questions.length + 1}`,
        number: qNum,
        text: bodyWithoutPrefix || text,
        points: resolvedPts,
        _hasExplicitPoints: Boolean(pts),
        isStem: false,
        linesCount: Math.max(basePtsLines, qSolLines),
        layout: 'single', // 'single' | 'two_columns'
        steps: qSteps,
        finalBox: '',
        leftTitle: '',
        leftSteps: [],
        leftConclusion: '',
        rightTitle: '',
        rightSteps: [],
        rightConclusion: '',
        qrUrl: '',
        image: null,
        images: [],
      };
    } else if (currentQ) {
      // Continuation line of the current question (e.g. a centered display formula $$...$$ or [[FIG:1]])
      currentQ.text = `${currentQ.text}\n${text}`;
    } else {
      // Text before the first numbered question -> exercise preamble
      preambleLines.push(text);
    }
  }

  if (currentQ) {
    questions.push(currentQ);
  }

  // Smart Parent-Stem Detection:
  // If a numbered question (e.g. "2. Le graphique ci-dessous...") is immediately followed
  // by sub-questions ("a)", "b)", "2.a.", "2.b."), treat it as a parent stem (no fake points, no answer box).
  const isNumberedParent = (num = '') => /^\d+\s*[.)]$/.test(String(num).trim());
  const isSubQuestionAfterParent = (parentNum = '', nextNum = '') => {
    const pDigit = String(parentNum).replace(/[^\d]/g, '');
    const nTrim = String(nextNum).trim();
    if (/^[a-zأبجدهـوزحط]\s*[.)]$/i.test(nTrim)) return true;
    if (pDigit && new RegExp(`^${pDigit}\\s*[.)]\\s*[a-zأبجدهـوزحط]\\s*[.)]?$`, 'i').test(nTrim)) return true;
    return false;
  };
  const looksLikeStemIntro = (txt = '') => {
    const t = String(txt).replace(FIGURE_TOKEN_GLOBAL_RE, '').trim();
    return /[:：]\s*$/.test(t) || /(?:suivantes?|suivants?|cas suivants?|on consid[èe]re|soit\s|soient\s|repr[ée]sente|ci[- ]dessous|في كل حالة|يلي|التالية|الآتية)/i.test(t);
  };

  for (let i = 0; i < questions.length - 1; i++) {
    const q = questions[i];
    const nextQ = questions[i + 1];
    if (
      isNumberedParent(q.number) &&
      isSubQuestionAfterParent(q.number, nextQ.number) &&
      (!q._hasExplicitPoints || looksLikeStemIntro(q.text))
    ) {
      q.isStem = true;
      q.points = '';
      q.linesCount = 0;
    }
  }
  questions.forEach(q => { delete q._hasExplicitPoints; });

  // Fallback: if no numbered questions were found, treat the whole exercise as 1 question
  if (questions.length === 0 && (preambleLines.length > 0 || rawContent)) {
    const fallbackText = preambleLines.filter(l => !l.startsWith('[IMAGE:')).join('\n') || rawContent;
    const pts = exPointsNum ? formatPointBadge(exPointsNum) : '2 pt';
    const secSteps = sec.solution ? cleanPrimeText(sec.solution).split('\n').filter(Boolean) : [];
    const basePtsLines = estimateDottedLines(pts, fallbackText);
    const secSolLines = secSteps.length > 0 ? estimateSolutionLineCount({ steps: secSteps }) : 0;
    questions.push({
      id: `dp-ex${exIdx + 1}-q1`,
      number: '1.',
      text: fallbackText,
      points: pts,
      isStem: false,
      linesCount: Math.max(basePtsLines, secSolLines),
      layout: 'single',
      steps: secSteps,
      finalBox: '',
      leftTitle: '',
      leftSteps: [],
      leftConclusion: '',
      rightTitle: '',
      rightSteps: [],
      rightConclusion: '',
      qrUrl: '',
      image: preambleImages[0]?.url || null,
      images: [...preambleImages],
    });
    preambleImages = [];
    preambleLines = [];
  }

  const preambleText = preambleLines.filter(l => !l.startsWith('[IMAGE:')).join('\n');
  const distributed = distributeUnplacedFigures(sectionFigures, preambleText, preambleImages, questions);
  preambleImages = distributed.preambleImages;
  questions = distributed.questions;

  // Recompute total points for exercise if missing (skip stems)
  const sumQPoints = questions.filter(q => !q.isStem).reduce((acc, q) => acc + parseNumericPoints(q.points), 0);
  const finalExPoints = exPointsNum || sumQPoints || 0;

  return {
    id: sec.id || `dp-ex-${exIdx + 1}`,
    title: cleanTitle || `Exercice ${exIdx + 1}`,
    points: finalExPoints ? (Number.isInteger(finalExPoints) ? String(finalExPoints) : String(Number(finalExPoints.toFixed(2)))) : '',
    preamble: preambleText,
    preambleImage: preambleImages[0]?.url || (preambleLines.find(l => l.startsWith('[IMAGE:')) || '').replace(/^\[IMAGE:|\]$/g, '') || null,
    preambleImages,
    figures: sectionFigures,
    questions,
  };
}

/**
 * Converts ANY lesson/homework object into a normalized DEVOIR PRIME exercises array.
 * If already saved with `devoir_prime_exercises`, returns them intact while hydrating any attached section figures.
 */
function restoreBoldMarkersFromSource(targetText = '', sourceText = '') {
  if (!targetText || !sourceText || !String(sourceText).includes('**')) return targetText;
  let out = String(targetText);
  const boldRe = /\*\*([^*\n]{2,80}?)\*\*/g;
  let m;
  while ((m = boldRe.exec(String(sourceText))) !== null) {
    const phrase = m[1];
    if (!phrase || out.includes(`**${phrase}**`)) continue;
    const idx = out.indexOf(phrase);
    if (idx !== -1) {
      out = `${out.slice(0, idx)}**${phrase}**${out.slice(idx + phrase.length)}`;
    }
  }
  return out;
}

export function normalizeToDevoirPrimeExercises(lesson = {}) {
  const content = lesson?.content || {};
  const rawSections = content?.sections || lesson?.sections || [];
  const saved = content?.devoir_prime_exercises || lesson?.devoir_prime_exercises;
  if (Array.isArray(saved) && saved.length > 0) {
    return saved.map((ex, eIdx) => {
      const matchingSec = Array.isArray(rawSections) ? rawSections[eIdx] : null;
      const secFigures = matchingSec
        ? getSectionImageEntries(matchingSec).map(e => toFigureObj(e.item, e.figId)).filter(Boolean)
        : [];
      const mergedFigures = [...secFigures];
      const figIndexByUrl = new Map(mergedFigures.map((f, idx) => [f.url, idx]));
      if (Array.isArray(ex.figures)) {
        ex.figures.forEach(f => {
          const obj = toFigureObj(f);
          if (!obj) return;
          if (figIndexByUrl.has(obj.url)) {
            const idx = figIndexByUrl.get(obj.url);
            mergedFigures[idx] = { ...mergedFigures[idx], ...obj };
          } else {
            figIndexByUrl.set(obj.url, mergedFigures.length);
            mergedFigures.push(obj);
          }
        });
      }

      const matchingSecSource = matchingSec
        ? `${matchingSec.content || ''} ${(Array.isArray(matchingSec.items) ? matchingSec.items.map(it => (typeof it === 'string' ? it : (it?.text || it?.content || ''))).join('\n') : '')}`
        : '';
      const initPreambleImages = normalizeImageList(ex.preambleImage, ex.preambleImages);
      const initQuestions = Array.isArray(ex.questions)
        ? ex.questions.map((q, qIdx) => {
            const qImgs = normalizeImageList(q.image, q.images);
            const restoredText = restoreBoldMarkersFromSource(repairCorruptedLatex(q.text || ''), matchingSecSource);
            const isStem = Boolean(q.isStem);
            const stepsArr = Array.isArray(q.steps)
              ? q.steps.map(s => repairCorruptedLatex(String(s || '')))
              : (q.solution ? repairCorruptedLatex(String(q.solution)).split('\n').filter(Boolean) : []);
            const finalBoxClean = repairCorruptedLatex(q.finalBox || '');
            const leftStepsArr = Array.isArray(q.leftSteps) ? q.leftSteps.map(s => repairCorruptedLatex(String(s || ''))) : [];
            const rightStepsArr = Array.isArray(q.rightSteps) ? q.rightSteps.map(s => repairCorruptedLatex(String(s || ''))) : [];
            const leftConcClean = repairCorruptedLatex(q.leftConclusion || '');
            const rightConcClean = repairCorruptedLatex(q.rightConclusion || '');
            const normGraph = normalizeGraphSpec(q.graph);
            const solSpec = {
              isStem,
              layout: q.layout === 'two_columns' ? 'two_columns' : 'single',
              steps: stepsArr,
              finalBox: finalBoxClean,
              leftTitle: q.leftTitle || '',
              leftSteps: leftStepsArr,
              leftConclusion: leftConcClean,
              rightTitle: q.rightTitle || '',
              rightSteps: rightStepsArr,
              rightConclusion: rightConcClean,
              graph: normGraph,
            };
            const isManualLines = Boolean(q._linesManuallySet);
            const rawLines = Number(q.linesCount);
            const baseEstimated = (Number.isFinite(rawLines) && rawLines > 0)
              ? rawLines
              : estimateDottedLines(q.points, restoredText);
            const solNeeded = hasSolutionContent(solSpec) ? estimateSolutionLineCount(solSpec) : 0;
            const resolvedLines = isStem
              ? 0
              : Math.max(
                  MIN_DP_LINES,
                  Math.min(MAX_DP_LINES, isManualLines ? baseEstimated : Math.max(baseEstimated, solNeeded))
                );

            return {
              id: q.id || `dp-ex${eIdx + 1}-q${qIdx + 1}`,
              number: sanitizePrimeQuestionNumber({ ...q, isStem, text: restoredText }, qIdx),
              text: restoredText,
              isStem,
              points: isStem ? '' : (q.points || '1 pt'),
              linesCount: resolvedLines,
              _linesManuallySet: isManualLines,
              layout: q.layout === 'two_columns' ? 'two_columns' : 'single',
              steps: stepsArr,
              finalBox: finalBoxClean,
              leftTitle: repairCorruptedLatex(q.leftTitle || ''),
              leftSteps: leftStepsArr,
              leftConclusion: leftConcClean,
              rightTitle: repairCorruptedLatex(q.rightTitle || ''),
              rightSteps: rightStepsArr,
              rightConclusion: rightConcClean,
              graph: normGraph,
              qrUrl: q.qrUrl || '',
              image: qImgs[0]?.url || q.image || null,
              images: qImgs,
            };
          })
        : [];

      const distributed = distributeUnplacedFigures(mergedFigures, ex.preamble || '', initPreambleImages, initQuestions);

      return {
        id: ex.id || `dp-ex-${eIdx + 1}`,
        title: ex.title || `Exercice ${eIdx + 1}`,
        points: ex.points !== undefined && ex.points !== null ? String(ex.points) : '',
        preamble: restoreBoldMarkersFromSource(repairCorruptedLatex(ex.preamble || ''), matchingSecSource),
        preambleImage: distributed.preambleImages[0]?.url || ex.preambleImage || null,
        preambleImages: distributed.preambleImages,
        figures: mergedFigures,
        questions: distributed.questions,
      };
    });
  }

  if (!Array.isArray(rawSections) || rawSections.length === 0) return [];

  return rawSections.map((sec, idx) => parseSectionIntoPrimeExercise(sec, idx));
}

/**
 * Computes the points_table (for tbl_grades) directly from DEVOIR PRIME exercises.
 */
export function buildPointsTableFromPrimeExercises(exercises = []) {
  return (exercises || []).map((ex, idx) => {
    const subpoints = (ex.questions || [])
      .filter(q => !q.isStem)
      .map(q => ({
        question: q.number || '',
        points: parseNumericPoints(q.points),
      }));
    const sumSub = subpoints.reduce((s, sp) => s + (sp.points || 0), 0);
    const exPts = sumSub > 0 ? sumSub : parseNumericPoints(ex.points);
    return {
      exercise: ex.title || `Exercice ${idx + 1}`,
      title: (ex.preamble || '').slice(0, 60),
      points: Number(exPts.toFixed(2)),
      subpoints,
    };
  });
}

/**
 * Builds the QR code payload for a specific question (carries question points & platform link).
 */
export function buildQuestionQrPayload(lesson = {}, meta = {}, exIdx = 0, q = {}, qIdx = 0) {
  if (q?.qrUrl && q.qrUrl.trim()) return q.qrUrl.trim();
  const resolved = resolveDocumentQrPayload({
    docType: 'devoir_prime',
    lesson,
    meta,
    exIdx,
    q,
    qIdx,
    title: meta?.title || lesson?.title || 'DEVOIR PRIME',
    level: meta?.level || lesson?.level || ''
  });
  if (resolved) return resolved;
  const pts = q?.points || '1 pt';
  const num = q?.number || `${qIdx + 1}.`;
  return `${meta?.title || 'DEVOIR PRIME'} | Ex${exIdx + 1} Q${num} | ${pts}`;
}

const BARE_LATEX_CMD_RE = /\\(?:dfrac|tfrac|frac|overrightarrow|overleftarrow|overline|underline|widehat|widetilde|vec|sqrt|parallel|perp|cdot|times|div|pm|mp|lim|mathbb|mathcal|mathrm|text|iff|Longleftrightarrow|Leftrightarrow|Longrightarrow|Rightarrow|implies|to|rightarrow|leftarrow|mapsto|in|notin|neq|ne|leq|geq|leqslant|geqslant|approx|equiv|infty|sum|prod|int|alpha|beta|gamma|delta|Delta|theta|lambda|mu|pi|sigma|omega|subset|subseteq|supset|cup|cap|emptyset|forall|exists|left|right|sin|cos|tan|ln|log|exp)\b/;

/**
 * Tokenizes a non-math text segment and wraps any bare LaTeX expressions
 * (e.g. `\overrightarrow{AE'} = \dfrac{2}{3}\overrightarrow{AC}` or `(EE') \parallel (BC)`)
 * cleanly inside `$ ... $` without touching surrounding French/Arabic prose.
 */
function wrapBareLatexInTextSegment(segment) {
  if (!segment || !BARE_LATEX_CMD_RE.test(segment)) return segment;

  const tokens = [];
  let i = 0;
  const n = segment.length;

  const consumeBalanced = (openCh, closeCh) => {
    let depth = 0;
    let out = '';
    while (i < n) {
      const ch = segment[i];
      out += ch;
      if (ch === openCh) depth++;
      else if (ch === closeCh) {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
      }
      i++;
    }
    return out;
  };

  while (i < n) {
    // 1. Whitespace
    if (/\s/.test(segment[i])) {
      let sp = '';
      while (i < n && /\s/.test(segment[i])) sp += segment[i++];
      tokens.push({ kind: 'space', val: sp });
      continue;
    }

    // 2. LaTeX command + any chained {...} / [...] / ^... / _... arguments
    if (segment[i] === '\\' && i + 1 < n && /[a-zA-Z{}]/.test(segment[i + 1])) {
      let cmd = segment[i++];
      if (/[a-zA-Z]/.test(segment[i])) {
        while (i < n && /[a-zA-Z]/.test(segment[i])) cmd += segment[i++];
      } else {
        cmd += segment[i++];
      }
      // Consume optional whitespace + [...] / {...} / ^ / _ arguments attached to this command
      while (i < n) {
        if (segment[i] === '{') {
          cmd += consumeBalanced('{', '}');
        } else if (segment[i] === '[') {
          cmd += consumeBalanced('[', ']');
        } else if (segment[i] === '^' || segment[i] === '_') {
          cmd += segment[i++];
          if (i < n && segment[i] === '{') cmd += consumeBalanced('{', '}');
          else if (i < n && !/\s/.test(segment[i])) cmd += segment[i++];
        } else {
          break;
        }
      }
      tokens.push({ kind: 'math_cmd', val: cmd });
      continue;
    }

    // 3. Arabic text -> prose
    if (/[\u0600-\u06FF]/.test(segment[i])) {
      let ar = '';
      while (i < n && /[\u0600-\u06FF]/.test(segment[i])) ar += segment[i++];
      tokens.push({ kind: 'prose', val: ar });
      continue;
    }

    // 4. Parenthesized / bracketed geometry or math expressions like (EE'), (BC), [AB], (E)
    if (segment[i] === '(' || segment[i] === '[') {
      const openCh = segment[i];
      const closeCh = openCh === '(' ? ')' : ']';
      const saveIdx = i;
      const chunk = consumeBalanced(openCh, closeCh);
      const inner = chunk.slice(1, -1).trim();
      // If inner has no multi-letter lowercase French words (3+ chars), treat as math atom
      if (inner && !/[a-zàâäéèêëîïôöùûüç]{3,}/.test(inner)) {
        tokens.push({ kind: 'math_atom', val: chunk });
        continue;
      }
      i = saveIdx;
    }

    // 5. Pure math operators & numbers
    if (/[=+\-<>^_0-9|/]/.test(segment[i])) {
      let op = '';
      while (i < n && /[=+\-<>^_0-9|/.,'′]/.test(segment[i])) {
        // Stop before trailing sentence period/comma if followed by space or end
        if ((segment[i] === '.' || segment[i] === ',') && (i + 1 >= n || /\s/.test(segment[i + 1]))) break;
        op += segment[i++];
      }
      if (op) {
        tokens.push({ kind: 'math_atom', val: op });
        continue;
      }
    }

    // 6. Latin word (distinguish French prose words vs short uppercase math identifiers like AB, AE', BC, x)
    if (/[a-zA-ZÀ-ÖØ-öø-ÿ]/.test(segment[i])) {
      let word = '';
      while (i < n && /[a-zA-ZÀ-ÖØ-öø-ÿ'’′0-9]/.test(segment[i])) word += segment[i++];
      // Common French connectors / words -> prose
      const isFrenchProse =
        /[àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ]/.test(word) ||
        /^(?:on|a|et|ou|or|si|car|par|sur|dans|avec|pour|que|qui|est|sont|donc|alors|puisque|comme|aussi|les|des|une|un|la|le|en|de|du|au|aux|soit|soient|d'où|d'apres|d'après|l'on|n'est|pas|en|point|droite|droites|vecteur|vecteurs|triangle|théorème|theoreme|réciproque|reciproque|conclut|colinéaires|colineaires|parallèles|paralleles|continue|dérivable|derivable|strictement|croissante|décroissante|decroissante|fonction|limite|limites|ensemble|solutions|équation|equation|pose|donc)$/i.test(word) ||
        /[a-z]{2,}/.test(word);

      tokens.push({ kind: isFrenchProse ? 'prose' : 'math_atom', val: word });
      continue;
    }

    // 7. Punctuation (:, ;, ,, ., etc.) -> prose boundary
    tokens.push({ kind: 'prose', val: segment[i++] });
  }

  // Merge adjacent math tokens (including single spaces between math tokens) into contiguous spans.
  // Wrap a span in `$...$` ONLY if it contains at least one `math_cmd` token!
  let result = '';
  let idx = 0;
  while (idx < tokens.length) {
    if (tokens[idx].kind === 'math_cmd' || tokens[idx].kind === 'math_atom') {
      let start = idx;
      let end = idx;
      let hasCmd = tokens[idx].kind === 'math_cmd';
      let j = idx + 1;
      while (j < tokens.length) {
        if (tokens[j].kind === 'math_cmd' || tokens[j].kind === 'math_atom') {
          if (tokens[j].kind === 'math_cmd') hasCmd = true;
          end = j;
          j++;
        } else if (tokens[j].kind === 'space' && j + 1 < tokens.length && (tokens[j + 1].kind === 'math_cmd' || tokens[j + 1].kind === 'math_atom')) {
          j++;
        } else {
          break;
        }
      }

      const spanText = tokens.slice(start, end + 1).map(t => t.val).join('');
      if (hasCmd) {
        result += `$${spanText.trim()}$`;
      } else {
        result += spanText;
      }
      idx = end + 1;
    } else {
      result += tokens[idx].val;
      idx++;
    }
  }

  return result;
}

/**
 * Ensures all LaTeX expressions in a DEVOIR PRIME line (or finalBox) are properly wrapped in `$...$`
 * and fixes over-escaped JSON backslashes (`\\dfrac` -> `\dfrac`).
 */
export function ensureMathDelimiters(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = repairCorruptedLatex(raw)
    // Fix over-escaped backslashes like \\dfrac, \\overrightarrow, \\parallel
    .replace(/\\\\([a-zA-Z{}])/g, '\\$1')
    // Normalize \( ... \) and \[ ... \] to $ ... $ and $$ ... $$
    .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$ $1 $$$$')
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$');

  // Split around existing $...$ and $$...$$ blocks and fix bare LaTeX only outside them
  const parts = s.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : wrapBareLatexInTextSegment(part)))
    .join('');
}

/**
 * Updates layout properties (`position`, `align`, `width_pct`, `caption`) for a figure
 * matching `targetFig` across `ex.figures`, `ex.preambleImages`, and `ex.questions[].images`.
 */
export function updateFigureStyleInExercise(ex, targetFig, patch = {}) {
  if (!ex || !targetFig) return ex;
  const targetUrl = getImageItemUrl(targetFig);
  const targetFigId = targetFig.figId ? String(targetFig.figId).trim().toLowerCase() : '';
  const matches = (item) => {
    if (!item || typeof item !== 'object') return false;
    const u = getImageItemUrl(item);
    if (targetUrl && u && u === targetUrl) return true;
    if (targetFigId && item.figId && String(item.figId).trim().toLowerCase() === targetFigId) return true;
    return false;
  };

  let foundInFigures = false;
  const nextFigures = (Array.isArray(ex.figures) ? ex.figures : []).map((f) => {
    if (!matches(f)) return f;
    foundInFigures = true;
    return { ...f, ...patch };
  });
  if (!foundInFigures && targetUrl) {
    nextFigures.push({
      figId: targetFig.figId || '',
      url: targetUrl,
      caption: targetFig.caption || targetFig.alt || '',
      width_pct: targetFig.width_pct || 75,
      align: targetFig.align || 'center',
      position: targetFig.position || '',
      ...patch,
    });
  }

  const nextPreambleImages = (Array.isArray(ex.preambleImages) ? ex.preambleImages : []).map((img) =>
    matches(img) ? { ...img, ...patch } : img
  );

  const nextQuestions = (Array.isArray(ex.questions) ? ex.questions : []).map((q) => {
    const qImgs = Array.isArray(q.images) ? q.images : [];
    const matchedInList = qImgs.some(matches);
    const matchesPrimary = targetUrl && q.image === targetUrl;
    if (!matchedInList && !matchesPrimary) return q;
    let updatedList = qImgs.map((img) => (matches(img) ? { ...img, ...patch } : img));
    if (!matchedInList && matchesPrimary) {
      updatedList = [
        ...updatedList,
        {
          figId: targetFig.figId || '',
          url: targetUrl,
          caption: q.imageCaption || targetFig.caption || '',
          width_pct: targetFig.width_pct || 75,
          align: targetFig.align || 'center',
          position: targetFig.position || '',
          ...patch,
        },
      ];
    }
    return { ...q, images: updatedList };
  });

  return {
    ...ex,
    figures: nextFigures,
    preambleImages: nextPreambleImages,
    questions: nextQuestions,
  };
}

function maskLatexSpans(str = '') {
  // Preserve exact length while blanking out $$...$$ and $...$ so marker searches never split inside math
  return String(str).replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, (m) => ' '.repeat(m.length));
}

function findQuestionSplitIndex(rawText = '') {
  const masked = maskLatexSpans(rawText);

  // 1. Sub-question / numbered marker on a new line (supports **b.** from mergeWithNextQuestion)
  const nlMarkerRe = /\n\s*(?:\*\*)?((?:\d+\s*[.)]\s*)?[a-zA-Zأبجدهـوزحط]\s*[.)]|\d+\s*[.)]|(?:II|III|IV)\s*[.):-])(?:\*\*)?\s+/g;
  const nlMatch = nlMarkerRe.exec(masked);
  if (nlMatch && nlMatch.index > 0) {
    return {
      splitAt: nlMatch.index,
      marker: nlMatch[1].replace(/\s+/g, ' ').trim(),
      consumeLen: nlMatch[0].length,
    };
  }

  // 2. Inline sub-question marker after whitespace or sentence end (e.g. "... f(x). b. Calculer ..." or "**b.**")
  const inlineMarkerRe = /(?:\s{2,}|[.؟!:؛]\s+|\t)\s*(?:\*\*)?((?:\d+\s*[.)]\s*)?[b-zB-Zأبجدهـوزحط]\s*[.)]|\d+\s*[.)])(?:\*\*)?\s+/g;
  let inMatch;
  while ((inMatch = inlineMarkerRe.exec(masked)) !== null) {
    if (inMatch.index > 3) {
      const markerStartOffset = inMatch[0].search(/(?:\*\*)?(?:(?:\d+\s*[.)]\s*)?[b-zB-Zأبجدهـوزحط]\s*[.)]|\d+\s*[.)])/);
      const cutPos = inMatch.index + Math.max(0, markerStartOffset);
      const tokenLen = inMatch[0].length - Math.max(0, markerStartOffset);
      return {
        splitAt: cutPos,
        marker: inMatch[1].replace(/\s+/g, ' ').trim(),
        consumeLen: tokenLen,
      };
    }
  }

  // 2b. Single-space inline sub-question letter immediately followed by an uppercase / Arabic word
  const spaceSubRe = /\s+(?:\*\*)?([b-fB-Fب-ط]\s*[.)])(?:\*\*)?\s+(?=[A-ZÀ-Ü\u0600-\u06FF\\])/g;
  let ssMatch;
  while ((ssMatch = spaceSubRe.exec(masked)) !== null) {
    if (ssMatch.index > 3) {
      const markerStartOffset = ssMatch[0].search(/(?:\*\*)?[b-fB-Fب-ط]/);
      const cutPos = ssMatch.index + Math.max(0, markerStartOffset);
      const tokenLen = ssMatch[0].length - Math.max(0, markerStartOffset);
      return {
        splitAt: cutPos,
        marker: ssMatch[1].replace(/\s+/g, ' ').trim(),
        consumeLen: tokenLen,
      };
    }
  }

  // 3. Double newline / line break near midpoint
  const nlIndices = [];
  for (let i = 1; i < rawText.length - 1; i++) {
    if (rawText[i] === '\n') nlIndices.push(i);
  }
  if (nlIndices.length > 0) {
    const mid = rawText.length / 2;
    nlIndices.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    return { splitAt: nlIndices[0], marker: '', consumeLen: 1 };
  }

  // 4. Sentence boundary outside math
  const sentRe = /[.؟!]\s+(?=[A-ZÀ-Ü\u0600-\u06FF])/g;
  const sentHits = [];
  let sm;
  while ((sm = sentRe.exec(masked)) !== null) {
    if (sm.index > 5 && sm.index < rawText.length - 5) sentHits.push(sm.index + 1);
  }
  if (sentHits.length > 0) {
    const mid = rawText.length / 2;
    sentHits.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    return { splitAt: sentHits[0], marker: '', consumeLen: 0 };
  }

  return null;
}

function inferNextSubNumber(prevNum = '') {
  const s = String(prevNum || '').trim();
  const letterMatch = s.match(/([a-yA-Y])(\s*[.)]?)$/);
  if (letterMatch) {
    return `${String.fromCharCode(letterMatch[1].charCodeAt(0) + 1)}.`;
  }
  const numMatch = s.match(/^(\d+)(\s*[.)]?)$/);
  if (numMatch) {
    return `${Number(numMatch[1]) + 1}${numMatch[2] || '.'}`;
  }
  return '';
}

function splitSolutionStepsForSplit(steps = [], q2Number = '') {
  if (!Array.isArray(steps) || steps.length === 0) {
    return { steps1: [], steps2: [], didSplit: false };
  }
  const cleanNum = String(q2Number || '').replace(/[^\da-zA-Z\u0600-\u06FF]/g, '').toLowerCase();
  // Match leading marker inside step like "b. Pour..." or "2) ..." or "ب. ..."
  const matchStepMarker = (line = '') => {
    const t = String(line).replace(/^[\s*_`]+/, '');
    if (cleanNum) {
      const reExact = new RegExp(`^(?:\\d+\\s*[.)]\\s*)?${cleanNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[.):]`, 'i');
      if (reExact.test(t)) return true;
    }
    return /^(?:\d+\s*[.)]\s*)?[b-zب-ط]\s*[.):]\s+/i.test(t);
  };

  const splitIdx = steps.findIndex((st, idx) => idx > 0 && matchStepMarker(st));
  if (splitIdx > 0) {
    return {
      steps1: steps.slice(0, splitIdx),
      steps2: steps.slice(splitIdx),
      didSplit: true,
    };
  }
  return { steps1: steps, steps2: [], didSplit: false };
}

/**
 * Splits a single question card into two separate question cards [q1, q2].
 * Automatically detects sub-question boundaries (`b.`, `2.`, `\n`, sentence end)
 * unless an explicit `cursorPos` is passed, and proportionally splits points and solution steps.
 */
export function splitQuestionIntoTwoHelper(q, cursorPos = null) {
  if (!q) return [q];
  const rawText = String(q.text || '');
  let part1 = '';
  let part2 = '';
  let nextNumber = '';

  if (typeof cursorPos === 'number' && cursorPos > 0 && cursorPos < rawText.length) {
    part1 = rawText.slice(0, cursorPos).trim();
    const rawRest = rawText.slice(cursorPos).trim();
    const leadMarker = rawRest.match(/^(?:\*\*)?((?:\d+\s*[.)]\s*)?[a-zA-Zأبجدهـوزحط]\s*[.)]|\d+\s*[.)])(?:\*\*)?\s+([\s\S]*)$/);
    if (leadMarker) {
      nextNumber = leadMarker[1].replace(/\s+/g, ' ').trim();
      part2 = (leadMarker[2] || '').trim();
    } else {
      part2 = rawRest;
    }
  } else {
    const match = findQuestionSplitIndex(rawText);
    if (match) {
      part1 = rawText.slice(0, match.splitAt).trim();
      part2 = rawText.slice(match.splitAt + match.consumeLen).trim();
      nextNumber = match.marker || '';
    } else {
      part1 = rawText.trim();
      part2 = '';
    }
  }

  const part1IsPartHeading = Boolean(part1 && part2 && isPartHeadingText(part1));
  const part2IsPartHeading = Boolean(part1 && part2 && !nextNumber && isPartHeadingText(part2));

  if (!nextNumber && !part2IsPartHeading) nextNumber = inferNextSubNumber(q.number);

  const isAr = isArabicPrimeText(`${q.number || ''} ${rawText}`);
  const totalPts = parseNumericPoints(q.points);
  let pts1 = q.points || '0.5 pt';
  let pts2 = '0.5 pt';
  if (part1IsPartHeading) {
    pts1 = '';
    pts2 = q.points || '1 pt';
  } else if (part2IsPartHeading) {
    pts1 = q.points || '1 pt';
    pts2 = '';
  } else if (totalPts >= 0.5) {
    const half1 = Math.max(0.25, Math.round((totalPts / 2) * 4) / 4);
    const half2 = Math.max(0.25, Math.round((totalPts - half1) * 4) / 4);
    pts1 = `${Number.isInteger(half1) ? half1 : half1} pt`;
    pts2 = `${Number.isInteger(half2) ? half2 : half2} pt`;
  } else if (totalPts > 0) {
    pts1 = q.points;
    pts2 = q.points;
  }

  const { steps1, steps2, didSplit } = part1IsPartHeading
    ? { steps1: [], steps2: q.steps || [], didSplit: true }
    : part2IsPartHeading
      ? { steps1: q.steps || [], steps2: [], didSplit: false }
      : splitSolutionStepsForSplit(q.steps || [], nextNumber);
  const origLines = Number(q.linesCount) || 5;
  const lines1 = part1IsPartHeading
    ? 0
    : didSplit
      ? Math.max(3, Math.min(24, steps1.length + 1))
      : Math.max(3, Math.min(24, Math.ceil(origLines / 2)));
  const lines2 = part2IsPartHeading
    ? 0
    : part1IsPartHeading
      ? origLines
      : didSplit
        ? Math.max(3, Math.min(24, steps2.length + (q.finalBox ? 2 : 1)))
        : Math.max(3, Math.min(24, Math.floor(origLines / 2)));

  const q1 = {
    ...q,
    number: part1IsPartHeading ? '' : q.number,
    isStem: part1IsPartHeading ? true : false,
    text: part1 || rawText,
    points: pts1,
    linesCount: lines1,
    steps: steps1,
    finalBox: didSplit ? '' : (q.finalBox || ''),
  };

  const q2 = {
    id: `${q.id || 'dp-q'}-split-${Date.now()}`,
    number: part2IsPartHeading ? '' : (nextNumber || '2.'),
    text: part2 || (isAr ? 'تتمة السؤال...' : 'Suite de la question...'),
    points: pts2,
    isStem: part2IsPartHeading ? true : false,
    linesCount: lines2,
    layout: part1IsPartHeading ? (q.layout || 'single') : 'single',
    steps: steps2,
    finalBox: didSplit ? (q.finalBox || '') : '',
    leftTitle: part1IsPartHeading ? (q.leftTitle || '') : '',
    leftSteps: part1IsPartHeading ? (q.leftSteps || []) : [],
    leftConclusion: part1IsPartHeading ? (q.leftConclusion || '') : '',
    rightTitle: part1IsPartHeading ? (q.rightTitle || '') : '',
    rightSteps: part1IsPartHeading ? (q.rightSteps || []) : [],
    rightConclusion: part1IsPartHeading ? (q.rightConclusion || '') : '',
    graph: part1IsPartHeading ? (q.graph || null) : null,
    qrUrl: '',
    image: null,
    images: [],
  };

  return [q1, q2];
}

/**
 * Detects standalone section/part headings like "Partie I", "**Partie III :** ...", "الجزء الثاني", "Part A".
 */
export function isPartHeadingText(txt = '') {
  const cleaned = String(txt || '')
    .replace(/^\s*(?:[*_#>-]+\s*)*/, '')
    .trim();
  return /^(?:Partie\s+(?:[IVXLCDM]+|\d+|[A-Z])\b|Part\s+(?:[IVXLCDM]+|\d+|[A-Z])\b|الجزء\s+\S+)/i.test(cleaned);
}

/**
 * Preserves intentionally cleared question numbers (`""`) instead of fabricating `${qIdx + 1}.`,
 * and strips bogus auto-generated numeric prefixes (like `16.`) on stem banners that start with `Partie ...` / `الجزء ...`.
 */
export function sanitizePrimeQuestionNumber(q, qIdx = 0) {
  if (!q || typeof q !== 'object') return `${qIdx + 1}.`;
  const isStem = Boolean(q.isStem);
  const hasExplicitField = q.number !== undefined && q.number !== null;
  let num = hasExplicitField ? String(q.number).trim() : (isStem ? '' : `${qIdx + 1}.`);
  if (isStem && isPartHeadingText(q.text) && /^\d+\s*[.)-]?$/.test(num)) {
    num = '';
  }
  return num;
}
