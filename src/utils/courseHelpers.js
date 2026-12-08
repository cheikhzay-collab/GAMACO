// src/utils/courseHelpers.js
// Unified data normalization, language detection, metadata resolution,
// automatic Plan du Cours (TOC), and pedagogical classification for `course` documents.

import { autoRepairMathText } from './mathRenderer';
import { ensureMathDelimiters } from './devoirPrimeHelpers';
import { getLevelDisplayName } from './levelHelpers';
import {
  buildFigureMapFromList,
  normalizeFigurePosition,
  isSideFigurePosition,
  splitTextByFigureTokens,
  resolveFigureItem,
  hasFigureToken,
} from './figureShortcodes';

/**
 * Pure-JS Markdown table parser for course narrative content & PDF export.
 */
export function parseCourseMarkdownTable(text) {
  if (!text || typeof text !== 'string') return null;
  const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  if (!lines.every(l => l.startsWith('|') && l.endsWith('|'))) return null;

  const splitRow = (rowStr) =>
    rowStr.slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim());

  const headers = splitRow(lines[0]);
  if (headers.length === 0) return null;

  let startIndex = 1;
  let alignment = headers.map(() => 'center');
  if (/^\|(?:\s*:?-+:?\s*\|)+$/.test(lines[1])) {
    alignment = splitRow(lines[1]).map(part => {
      const left = part.startsWith(':');
      const right = part.endsWith(':');
      if (left && right) return 'center';
      if (right) return 'right';
      return 'left';
    });
    startIndex = 2;
  }

  const rows = [];
  for (let i = startIndex; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    if (cells.length > 0) {
      while (cells.length < headers.length) cells.push('');
      rows.push(cells.slice(0, headers.length));
    }
  }
  if (rows.length === 0 && startIndex === 1) return null;

  const isVariationTable =
    headers.some(h => /\bf['"]?\s*\(x\)|\bsigne\b|\bvariation|جدول|إشارة|تغيرات/i.test(h)) ||
    rows.some(r => r.some(c => /\\nearrow|\\searrow|↗|↘|\|\|/.test(c)));

  return { headers, alignment, rows, isVariationTable };
}

export const COURSE_BLOCK_META = {
  definition: {
    id: 'definition',
    labelFr: 'Définition',
    labelAr: 'تعريف',
    accent: '#4338ca',
    bgLight: '#f6f8ff',
    borderLight: '#c7d2fe',
    badgeBg: '#e0e7ff',
    badgeColor: '#312e81',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  theorem: {
    id: 'theorem',
    labelFr: 'Théorème',
    labelAr: 'مبرهنة',
    accent: '#b91c1c',
    bgLight: '#fff7f7',
    borderLight: '#fecaca',
    badgeBg: '#fee2e2',
    badgeColor: '#991b1b',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  property: {
    id: 'property',
    labelFr: 'Propriété',
    labelAr: 'خاصية',
    accent: '#0369a1',
    bgLight: '#f2f9ff',
    borderLight: '#bae6fd',
    badgeBg: '#e0f2fe',
    badgeColor: '#075985',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  corollary: {
    id: 'corollary',
    labelFr: 'Corollaire',
    labelAr: 'نتيجة',
    accent: '#0f766e',
    bgLight: '#f0fdfa',
    borderLight: '#99f6e4',
    badgeBg: '#ccfbf1',
    badgeColor: '#115e59',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  methode: {
    id: 'methode',
    labelFr: 'Méthode & Savoir-Faire',
    labelAr: 'منهجية وطريقة الحل',
    accent: '#b45309',
    bgLight: '#fffbeb',
    borderLight: '#fde68a',
    badgeBg: '#fef3c7',
    badgeColor: '#92400e',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  retenir: {
    id: 'retenir',
    labelFr: 'À retenir',
    labelAr: 'خلاصة للحفظ',
    accent: '#6d28d9',
    bgLight: '#f6f3ff',
    borderLight: '#ddd6fe',
    badgeBg: '#ede9fe',
    badgeColor: '#5b21b6',
    isKeyBox: true,
    styleVariant: 'tcolorbox',
  },
  demonstration: {
    id: 'demonstration',
    labelFr: 'Démonstration',
    labelAr: 'برهان',
    accent: '#475569',
    bgLight: 'transparent',
    borderLight: '#cbd5e1',
    badgeBg: '#f1f5f9',
    badgeColor: '#334155',
    isKeyBox: false,
    styleVariant: 'proof',
  },
  example: {
    id: 'example',
    labelFr: 'Exemple',
    labelAr: 'مثال تطبيقي',
    accent: '#047857',
    bgLight: 'transparent',
    borderLight: '#a7f3d0',
    badgeBg: '#d1fae5',
    badgeColor: '#065f46',
    isKeyBox: false,
    styleVariant: 'open',
  },
  remark: {
    id: 'remark',
    labelFr: 'Remarque',
    labelAr: 'ملاحظة هامة',
    accent: '#d97706',
    bgLight: 'rgba(255, 251, 235, 0.55)',
    borderLight: '#fde68a',
    badgeBg: '#fef3c7',
    badgeColor: '#92400e',
    isKeyBox: false,
    styleVariant: 'open',
  },
  activity: {
    id: 'activity',
    labelFr: 'Activité',
    labelAr: 'نشاط تمهيدي',
    accent: '#0d9488',
    bgLight: '#ffffff',
    borderLight: '#99f6e4',
    badgeBg: '#ccfbf1',
    badgeColor: '#115e59',
    isKeyBox: false,
    styleVariant: 'card',
  },
  application: {
    id: 'application',
    labelFr: 'Application',
    labelAr: 'تطبيق مباشر',
    accent: '#0284c7',
    bgLight: '#ffffff',
    borderLight: '#bae6fd',
    badgeBg: '#e0f2fe',
    badgeColor: '#0369a1',
    isKeyBox: false,
    styleVariant: 'card',
  },
  exercise: {
    id: 'exercise',
    labelFr: "Exercice d'application",
    labelAr: 'تمرين تطبيقي',
    accent: '#1d4ed8',
    bgLight: '#ffffff',
    borderLight: '#bfdbfe',
    badgeBg: '#dbeafe',
    badgeColor: '#1e40af',
    isKeyBox: false,
    styleVariant: 'card',
  },
  content: {
    id: 'content',
    labelFr: 'Cours',
    labelAr: 'فقرة درس',
    accent: '#1e3a8a',
    bgLight: 'transparent',
    borderLight: '#e2e8f0',
    badgeBg: '#eff6ff',
    badgeColor: '#1e40af',
    isKeyBox: false,
    styleVariant: 'prose',
  },
};

/**
 * Cleanly detects whether a lesson document is a theoretical course (`course`).
 */
export function isCourseDocument(lesson) {
  if (!lesson) return false;
  const dt = String(lesson.docType || lesson.content?.doc_type || lesson.type || '').toLowerCase().trim();
  if (dt === 'course') return true;
  if (['exercises', 'homework', 'devoir_prime', 'national', 'summary', 'ebook', 'concours'].includes(dt)) {
    return false;
  }
  // Fallback heuristic: if no docType set and contains theory blocks
  const secs = lesson.content?.sections || lesson.sections || [];
  if (Array.isArray(secs) && secs.length > 0) {
    const theoryCount = secs.filter(s => ['definition', 'theorem', 'property', 'corollary', 'methode', 'demonstration'].includes(s?.type)).length;
    return theoryCount >= 2;
  }
  return false;
}

/**
 * Detects whether the course is in Arabic (RTL) or French (LTR).
 */
export function detectCourseLanguage(lesson, settings = {}) {
  const content = lesson?.content || {};
  const header = content?.header || lesson?.header || {};
  const lang = String(
    settings?.language ||
    content?.metadata?.language ||
    lesson?.language ||
    content?.language ||
    header?.language ||
    ''
  ).toLowerCase().trim();

  if (lang === 'ar' || lang.startsWith('ar-')) return true;
  if (lang === 'fr' || lang.startsWith('fr-') || lang === 'en') return false;

  const titleAll = `${lesson?.title || ''} ${header?.fiche_title || ''}`;
  if (/\(نسخة عربية\)/i.test(titleAll)) return true;
  if (/\(version fran[çc]aise\)/i.test(titleAll)) return false;

  const secs = content?.sections || lesson?.sections || [];
  const sample = secs
    .slice(0, 12)
    .map(s => `${s?.title || ''} ${s?.content || ''} ${(s?.items || []).map(i => i?.text || '').join(' ')}`)
    .join(' ');
  const arChars = (sample.match(/[\u0600-\u06FF]/g) || []).length;
  const latChars = (sample.match(/[a-zA-Z]/g) || []).length;
  if (arChars > 0 || latChars > 0) return arChars > latChars;

  const titleAr = (titleAll.match(/[\u0600-\u06FF]/g) || []).length;
  const titleLat = (titleAll.match(/[a-zA-Z]/g) || []).length;
  return titleAr > titleLat;
}

/**
 * Resolves real teacher, institution, academic year, and pedagogical metadata
 * without ever injecting fake hardcoded placeholders (like FES-MEKNES / 18 NOVEMBRE / Pr. LATRACH).
 */
export function getCourseMeta(lesson = {}, settings = {}) {
  const content = lesson?.content || {};
  const header = content?.header || lesson?.header || {};
  const isArabic = detectCourseLanguage(lesson, settings);

  let lsProf = '';
  let lsPhone = '';
  let lsYear = '';
  let lsAcademy = '';
  let lsDirection = '';
  let lsSchool = '';
  let lsBrand = '';

  if (typeof window !== 'undefined' && window.localStorage) {
    lsProf = localStorage.getItem('profName') || '';
    lsPhone = localStorage.getItem('profPhone') || '';
    lsYear = localStorage.getItem('profAcademicYear') || localStorage.getItem('academicYear') || '';
    lsAcademy = localStorage.getItem('profAcademy') || '';
    lsDirection = localStorage.getItem('profDirection') || '';
    lsSchool = localStorage.getItem('profSchool') || '';
    try {
      const cached = localStorage.getItem('branding_config') || localStorage.getItem('config_branding');
      if (cached) {
        const p = JSON.parse(cached);
        if (!lsProf) lsProf = p.profName || p.teacherName || '';
        if (!lsPhone) lsPhone = p.profPhone || p.phone || '';
        if (!lsYear) lsYear = p.profAcademicYear || p.academicYear || '';
        if (!lsAcademy) lsAcademy = p.academy || p.profAcademy || '';
        if (!lsDirection) lsDirection = p.direction || p.profDirection || '';
        if (!lsSchool) lsSchool = p.school || p.profSchool || '';
        if (!lsBrand) lsBrand = p.platformName || p.brandName || '';
      }
    } catch {}
  }

  const nowYear = new Date().getFullYear();
  const defaultYear = new Date().getMonth() >= 8 ? `${nowYear} / ${nowYear + 1}` : `${nowYear - 1} / ${nowYear}`;

  const rawTeacher = settings.teacher || lsProf || header.teacher || lesson.teacher || '';
  const cleanTeacher = rawTeacher
    .replace(/^(?:prof\.?|pr\.?|pro\.?|أستاذ|الأستاذ)\s*[:.]?\s*/i, '')
    .trim();

  const schools = Array.isArray(header.schools) && header.schools.length
    ? header.schools
    : (Array.isArray(lesson.schools) ? lesson.schools : []);

  const levelCode = lesson.level || content.level || header.level || '';
  const levelLabel = levelCode ? getLevelDisplayName(levelCode, isArabic) : '';

  const capacites = (header.capacites_attendues || lesson.header?.capacites_attendues || content.capacites_attendues || '').trim();
  const contenus = (header.contenus || lesson.header?.contenus || content.contenus || '').trim();
  const leContenu = (header.le_contenu || header.leContenu || lesson.header?.le_contenu || content.le_contenu || '').trim();
  const prerequisites = (header.prerequisites || header.prerequis || content.prerequisites || '').trim();
  const remarques = (header.remarques || lesson.header?.remarques || '').trim();

  return {
    isArabic,
    dir: isArabic ? 'rtl' : 'ltr',
    title: cleanMarkdownStars(header.fiche_title || lesson.title || (isArabic ? 'درس في الرياضيات' : 'Cours de Mathématiques')),
    subject: header.subject || lesson.subject || (isArabic ? 'الرياضيات' : 'Mathématiques'),
    chapterNumber: String(header.chapter_number || lesson.chapterNumber || '').trim(),
    levelCode,
    levelLabel,
    teacher: cleanTeacher,
    phone: header.phone || lesson.phone || lsPhone || '',
    academicYear: settings.academicYear || header.academic_year || header.academicYear || lsYear || defaultYear,
    academy: (header.academie || lesson.header?.academie || lsAcademy || '').trim(),
    direction: (header.direction || lesson.header?.direction || lsDirection || '').trim(),
    school: (header.etablissement || schools[0] || lesson.header?.etablissement || lsSchool || '').trim(),
    schools,
    importance: (header.degre_importance || lesson.header?.degre_importance || '').trim(),
    brandName: lsBrand || 'GAMACO',
    capacites,
    contenus,
    leContenu,
    prerequisites,
    remarques,
    hasPedagogicalBox: Boolean(capacites || contenus || leContenu || prerequisites),
  };
}

/**
 * Strips raw markdown bold/heading markers like **Définition :** or ### Title.
 */
export function cleanMarkdownStars(str) {
  if (!str) return '';
  return String(str)
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/g, '')
    .trim();
}

/**
 * Detects canonical pedagogical block kind from sec.type and sec.title.
 */
export function classifyCourseSection(sec) {
  const rawType = String(sec?.type || '').toLowerCase().trim();
  const titleClean = cleanMarkdownStars(sec?.title || '')
    .replace(/^[\s📌🔍💡✨⚖️🎯🚀🛠️📖•\-\d.)①-⑩]+/gu, '')
    .trim()
    .toLowerCase();

  if (rawType === 'application' || ((rawType === 'exercise' || rawType === 'activity' || !rawType) && /^(?:application|تطبيق\s*مباشر|تطبيق)\b/i.test(titleClean))) {
    return 'application';
  }
  if (rawType === 'retenir' || rawType === 'summary_box' || /^(?:à\s*retenir|l['’]essentiel|synth[èe]se|خلاصة|للحفظ|تذكر)\b/i.test(titleClean)) {
    return 'retenir';
  }
  if (rawType === 'exercise') return 'exercise';
  if (rawType === 'demonstration' || rawType === 'proof' || /^(d[ée]monstration|preuve|برهان)\b/i.test(titleClean)) return 'demonstration';
  if (rawType === 'methode' || rawType === 'technique' || /^(m[ée]thode|savoir[\s-]faire|technique|منهجية|طريقة)\b/i.test(titleClean)) return 'methode';
  if (rawType === 'corollary' || /^(corollaire|cons[ée]quence|نتيجة)\b/i.test(titleClean)) return 'corollary';
  if (rawType === 'theorem' || /^(th[ée]or[èe]me|مبرهنة)\b/i.test(titleClean)) return 'theorem';
  if (rawType === 'definition' || /^(d[ée]finition|تعريف)\b/i.test(titleClean)) return 'definition';
  if (rawType === 'property' || /^(propri[ée]t[ée]|خاصية|خصائص)\b/i.test(titleClean)) return 'property';
  if (rawType === 'example' || /^(exemple|مثال|أمثلة)\b/i.test(titleClean)) return 'example';
  if (rawType === 'remark' || /^(remarque|attention|pi[èe]ge|ملاحظة|انتبه)\b/i.test(titleClean)) return 'remark';
  if (rawType === 'activity' || /^(activit[ée]|نشاط)\b/i.test(titleClean)) return 'activity';

  return 'content';
}

/**
 * Removes redundant keyword prefix & orphan numbering from section titles
 * so we never display "Définition 1 — Définition :" or "Exercice d'application 1 — تمرين 1".
 */
export function stripKeywordFromTitle(rawTitle, kind) {
  let clean = cleanMarkdownStars(rawTitle);
  // Strip leading emoji or decorative bullets
  clean = clean.replace(/^[\s📌🔍💡✨⚖️🎯🚀🛠️📖•\-]+/gu, '').trim();
  // Strip leading numeric list prefix like "1. تعريف :" or "2) "
  clean = clean.replace(/^\d+\s*[.)]\s*/, '').trim();

  const regexMap = {
    definition: /^(?:d[ée]finitions?|تعريف)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    theorem: /^(?:th[ée]or[èe]mes?|مبرهنة)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    property: /^(?:propri[ée]t[ée]s?|خاصية|خصائص)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    corollary: /^(?:corollaires?|cons[ée]quences?|نتيجة)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    methode: /^(?:m[ée]thodes?|savoir[\s-]faire|techniques?|منهجية|طريقة)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    retenir: /^(?:à\s*retenir|l['’]essentiel|synth[èe]se|خلاصة(?:\s*للحفظ)?|تذكر)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    demonstration: /^(?:d[ée]monstrations?|preuves?|برهان)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    example: /^(?:exemples?|مثال(?:\s*تطبيقي)?|أمثلة)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    remark: /^(?:remarques?|attention|pi[èe]ge|ملاحظة(?:\s*هامة)?|ملاحظات|انتبه)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    activity: /^(?:activit[ée]s?|نشاط(?:\s*تمهيدي)?)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    application: /^(?:applications?|تطبيق(?:\s*مباشر)?)\s*(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
    exercise: /^(?:exercices?(?:\s+d['’]application)?|applications?|تمارين|تمرين(?:\s*تطبيقي)?|تطبيق(?:\s*مباشر)?)\s*(?:n°\s*)?(?:\d+|[①-⑩])?\s*[:\-—]*\s*/i,
  };

  if (regexMap[kind]) {
    clean = clean.replace(regexMap[kind], '').trim();
  }
  clean = clean.replace(/^[:\-—\s]+|[:\-—\s]+$/g, '').trim();
  // Strip leftover standalone circled digits or bare index numbers (e.g. "①", "1", "2.")
  if (/^(?:\d+\.?|[①-⑩]|[IVX]+\.?)$/.test(clean)) {
    return '';
  }
  return clean;
}

/**
 * Normalizes math text cleanly for both Web (KaTeX React) and Print (KaTeX HTML).
 */
export function sanitizeCourseMath(text) {
  if (!text) return '';
  // Never corrupt LaTeX commands like \nearrow, \nwarrow, \neq, \notin, \not, \nabla, \nu, \neg!
  let s = String(text).replace(
    /\\n(?!(?:eq|e|ot(?:in|eq|subseteq|supseteq|parallel|ni)?|abla|u|atural|eg|i|parallel|subseteq|supseteq|earrow|warrow|ewline|oindent|ormalsize)\b)/g,
    '\n'
  );
  s = autoRepairMathText(s);
  s = ensureMathDelimiters(s);
  return s.trim();
}

/**
 * Normalizes a course's sections array:
 * - Unifies `sec.content` AND `sec.items` (fixing Bug #1 where edits disappeared)
 * - Eliminates double-boxing of `highlight_box` inside already-boxed definitions/properties/theorems
 * - Extracts `table_data` / `table` / `image` / `notation_grid` / `grid_items` cleanly
 * - Preserves `solution` across ALL section types (not just exercises!)
 * - Drops empty orphan sections that have neither text, images, tables, nor solutions
 */
export function normalizeCourseSections(rawSections = [], isArabic = false) {
  if (!Array.isArray(rawSections)) return [];
  const normalized = [];

  rawSections.forEach((sec, idx) => {
    if (!sec) return;
    const kind = classifyCourseSection(sec);
    const meta = COURSE_BLOCK_META[kind] || COURSE_BLOCK_META.content;
    const subtitle = stripKeywordFromTitle(sec.title || '', kind);
    const sectionHeader = cleanMarkdownStars(sec.section_header || '');

    const rawItems = Array.isArray(sec.items) ? sec.items : [];
    const imageItems = [];
    const richItems = []; // images, tables, notation_grid, grid_items
    const legacyTextBlocks = [];
    let imgCounter = 0;

    rawItems.forEach((it) => {
      if (!it) return;
      if (it.type === 'image') {
        const url = String(it.url || it.src || '').trim();
        const alt = String(it.alt || it.description || '').trim();
        const isInvalid = !url || url.length < 5 || /placeholder|example\.com/i.test(url) || ['none', 'url', 'image'].includes(url.toLowerCase());
        if (!isInvalid || /tableau de signe|sign_table/i.test(alt + url)) {
          imgCounter++;
          const figId = it.figId !== undefined && it.figId !== null && String(it.figId).trim() !== ''
            ? String(it.figId).trim()
            : String(imgCounter);
          const normPos = normalizeFigurePosition(it.position);
          const imgObj = {
            type: 'image',
            figId,
            url,
            alt,
            width_pct: Number(it.width_pct) || (isSideFigurePosition(normPos) ? 42 : 75),
            align: it.align || 'center',
            position: normPos,
          };
          imageItems.push(imgObj);
          richItems.push(imgObj);
        }
      } else if (it.type === 'table') {
        const tbl = it.table_data || it.table || it.data || (Array.isArray(it.headers) ? it : null);
        if (tbl) {
          richItems.push({ type: 'table', table: tbl, title: it.title || '', position: it.position || 'after' });
        }
      } else if (it.type === 'notation_grid' && Array.isArray(it.notation_columns)) {
        richItems.push({ type: 'notation_grid', notation_columns: it.notation_columns, position: it.position || 'after' });
      } else if (it.type === 'grid_items' || Array.isArray(it.grid_items)) {
        const gList = it.grid_items || it.items || [];
        if (gList.length > 0) {
          richItems.push({ type: 'grid_items', items: gList, position: it.position || 'after' });
        }
      } else {
        const txt = String(it.text || it.content || '').trim();
        if (txt) {
          legacyTextBlocks.push({
            type: it.type || 'text',
            text: sanitizeCourseMath(txt),
          });
        }
      }
    });

    const figureMap = buildFigureMapFromList(imageItems);

    // Helper: split text into paragraphs, bullets, and inline Markdown tables
    const appendFormattedLines = (rawStr, outArr, defaultBlockType = 'text') => {
      const lines = String(rawStr || '').split(/\n/);
      let i = 0;
      while (i < lines.length) {
        const t = lines[i].trim();
        if (!t) { i++; continue; }

        // Detect contiguous Markdown table block (| col1 | col2 |)
        if (t.startsWith('|') && t.endsWith('|')) {
          const tblLines = [t];
          let j = i + 1;
          while (j < lines.length && lines[j].trim().startsWith('|') && lines[j].trim().endsWith('|')) {
            tblLines.push(lines[j].trim());
            j++;
          }
          const parsedTbl = parseCourseMarkdownTable(tblLines.join('\n'));
          if (parsedTbl) {
            outArr.push({ type: 'table', table: parsedTbl, title: '' });
            i = j;
            continue;
          }
        }

        const isBullet = defaultBlockType === 'bullet' || /^(?:[-•▪▸]|\$\\bullet\$|\*)\s+/.test(t);
        const stripped = t.replace(/^(?:[-•▪▸]|\$\\bullet\$|\*)\s+/, '').trim();
        const effectiveType = defaultBlockType === 'highlight_box' ? 'highlight_box' : (isBullet ? 'bullet' : 'text');
        outArr.push({ type: effectiveType, text: stripped });
        i++;
      }
    };

    // UNIFIED CONTENT RESOLUTION:
    // Priority: `sec.content` (if non-empty, reflects latest edits in AdminLessonEdit)
    // Fallback: `legacyTextBlocks` from `sec.items` (for legacy extracted courses)
    const cleanContent = sanitizeCourseMath(sec.content || '');
    const bodyBlocks = [];

    if (cleanContent) {
      appendFormattedLines(cleanContent, bodyBlocks, 'text');
    } else if (legacyTextBlocks.length > 0) {
      legacyTextBlocks.forEach((blk) => {
        const effectiveBlockType =
          blk.type === 'highlight_box' && !meta.isKeyBox
            ? 'highlight_box'
            : (blk.type === 'bullet' ? 'bullet' : 'text');
        appendFormattedLines(blk.text, bodyBlocks, effectiveBlockType);
      });
    }

    // Partition figures into top / side_right / side_left / inline-bottom / unplaced-bottom
    const topImages = [];
    const sideRightImages = [];
    const sideLeftImages = [];
    const inlinePlacedUrls = new Set();
    const liftedUrls = new Set();

    bodyBlocks.forEach((blk) => {
      if (blk.type === 'table' || !blk.text || !hasFigureToken(blk.text) || figureMap.size === 0) return;
      const segs = splitTextByFigureTokens(blk.text);
      const rebuilt = [];
      for (const seg of segs) {
        if (seg.type !== 'figure') {
          rebuilt.push(seg.value);
          continue;
        }
        const resolved = resolveFigureItem(figureMap, seg);
        if (!resolved || !resolved.url) {
          rebuilt.push(seg.rawToken);
          continue;
        }
        const pos = normalizeFigurePosition(resolved.position);
        if (pos === 'side_right') {
          if (!liftedUrls.has(resolved.url)) {
            liftedUrls.add(resolved.url);
            sideRightImages.push(resolved);
          }
        } else if (pos === 'side_left') {
          if (!liftedUrls.has(resolved.url)) {
            liftedUrls.add(resolved.url);
            sideLeftImages.push(resolved);
          }
        } else if (pos === 'top') {
          if (!liftedUrls.has(resolved.url)) {
            liftedUrls.add(resolved.url);
            topImages.push(resolved);
          }
        } else {
          inlinePlacedUrls.add(resolved.url);
          rebuilt.push(seg.rawToken);
        }
      }
      blk.text = rebuilt.join('').replace(/ {2,}/g, ' ').trim();
    });

    // Clean empty text blocks left after lifting standalone [[FIG:N]] tokens
    const filteredBodyBlocks = bodyBlocks.filter(blk => blk.type === 'table' || Boolean(blk.text));

    // Also inspect unreferenced images in richItems for top / side_right / side_left / before / bottom
    const beforeItems = [];
    const afterItems = [];
    richItems.forEach((it) => {
      if (it.type !== 'image') {
        if (it.position === 'before') beforeItems.push(it);
        else afterItems.push(it);
        return;
      }
      if (liftedUrls.has(it.url) || inlinePlacedUrls.has(it.url)) return;
      const pos = normalizeFigurePosition(it.position);
      if (pos === 'side_right') {
        liftedUrls.add(it.url);
        sideRightImages.push(it);
      } else if (pos === 'side_left') {
        liftedUrls.add(it.url);
        sideLeftImages.push(it);
      } else if (pos === 'top') {
        liftedUrls.add(it.url);
        topImages.push(it);
      } else {
        afterItems.push(it);
      }
    });

    const cleanSolution = sanitizeCourseMath(sec.solution || '');
    const cleanAccent = sanitizeCourseMath(sec.accent_text || '');

    // Skip completely empty orphan sections
    const hasAnyContent =
      filteredBodyBlocks.length > 0 ||
      topImages.length > 0 ||
      sideRightImages.length > 0 ||
      sideLeftImages.length > 0 ||
      beforeItems.length > 0 ||
      afterItems.length > 0 ||
      Boolean(cleanSolution) ||
      Boolean(cleanAccent);
    if (!hasAnyContent) return;

    normalized.push({
      id: sec.id || `course-sec-${idx + 1}`,
      originalIndex: idx,
      kind,
      meta,
      title: subtitle,
      rawTitle: cleanMarkdownStars(sec.title || ''),
      sectionHeader,
      sectionNumber: String(sec.section_number || '').trim(),
      points: sec.points ? String(sec.points).trim() : '',
      accentText: cleanAccent,
      bodyBlocks: filteredBodyBlocks,
      figureMap,
      topImages,
      sideRightImages,
      sideLeftImages,
      beforeItems,
      afterItems,
      solution: cleanSolution,
      bgColor: sec.bgColor || sec.bg_color || '',
      fontSize: sec.fontSize || sec.font_size || '',
      lineHeight: sec.lineHeight || sec.line_height || '',
      isArabic: sec.language === 'ar' || isArabic,
    });
  });

  return normalized;
}

/**
 * Extracts automatic Course Outline (Plan du cours) and pedagogical stats.
 */
export function buildCourseOutline(normalizedSections = []) {
  const chapters = [];
  const seen = new Set();

  normalizedSections.forEach((sec, idx) => {
    if (sec.sectionHeader && !seen.has(sec.sectionHeader)) {
      seen.add(sec.sectionHeader);
      chapters.push({
        id: `chapter-${chapters.length + 1}`,
        anchorId: sec.id,
        index: chapters.length + 1,
        sectionIndex: idx,
        title: sec.sectionHeader,
      });
    }
  });

  const stats = {
    total: normalizedSections.length,
    chapters: chapters.length,
    definitions: normalizedSections.filter(s => s.kind === 'definition').length,
    theoremsAndProps: normalizedSections.filter(s => ['theorem', 'property', 'corollary', 'retenir'].includes(s.kind)).length,
    methods: normalizedSections.filter(s => s.kind === 'methode').length,
    examples: normalizedSections.filter(s => s.kind === 'example').length,
    activitiesAndExercises: normalizedSections.filter(s => ['activity', 'application', 'exercise'].includes(s.kind)).length,
    solvedCount: normalizedSections.filter(s => Boolean(s.solution)).length,
  };

  return { chapters, stats };
}
