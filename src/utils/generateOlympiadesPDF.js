// src/utils/generateOlympiadesPDF.js
// Prestige Golden Excellence HTML & PDF Print Generator for "OLYMPIADES DE MATHÉMATIQUES"
// Designed exclusively for high-achieving students (Les Excellents) with:
// - Crowned Golden Laurel Medal Emblem & Obsidian-Gold Double-Framed Header
// - Full KaTeX Math Typesetting, Inline [[FIG:N]] Figures, Markdown Tables, Smart QR Code
// - Dedicated Golden Corrigé & Resolution Strategies Sheet (Page 2+)
// - Executive Sticky Print Toolbar (Show/Hide Corrigé, Eco-Ink, Compact A4, Copy Name, Print)

import katex from 'katex';
import katexCss from './katexInlineCss.js';
import { resolveDocumentQrPayload, generateStyledQrDataUrl } from './qrEngine.js';
import {
  buildPdfDocumentTitle,
  getLevelDisplayName,
  normalizeLevel,
  openHtmlPrintWindow,
} from './levelHelpers.js';
import {
  buildUnifiedSectionText,
  normalizeMathEnvironments,
} from './mathEnvHelper.js';
import {
  autoWrapLatex,
  cleanControlChars,
  repairMathExpression,
  tokenizeMath,
} from './mathRenderer.jsx';
import {
  buildSyntheseFigureMap,
  fixStrayNumberedBold,
  collectSectionAllImages,
  resolveSyntheseFicheBadge,
} from './syntheseMathTheme.js';
import {
  hasFigureToken,
  isStandaloneFigureLine,
  splitTextByFigureTokens,
  resolveFigureItem,
  getImageItemUrl,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from './figureShortcodes.js';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

/**
 * Strips generic exercise-sheet prefixes so the Olympiad title reads cleanly and aristocratically.
 */
export function cleanOlympiadDisplayTitle(rawTitle = '') {
  const s = String(rawTitle || '').trim();
  if (!s) return 'Olympiades de Mathématiques';
  const cleaned = s
    .replace(/^(?:s[ée]rie\s+d['’]exercices|fiche\s+d['’]exercices|exercices?|devoir\s+surveill[ée]|سلسلة\s+تمارين|تمارين)\s*[:\-–—]\s*/i, '')
    .trim();
  return cleaned || s;
}

/**
 * Resolves a clean 2-digit Olympiad number (e.g. '01', '04') safely from lesson/override.
 */
export function resolveOlympiadNumber(lesson, override = null) {
  const header = lesson?.content?.header || {};
  const rawBase =
    override ??
    header.fiche_number ??
    lesson?.chapterNumber ??
    lesson?.chapter_number ??
    header.chapter_number ??
    '01';
  const res = resolveSyntheseFicheBadge(rawBase, 0);
  return String(res || '01').trim() || '01';
}

/**
 * 4 Engraved Golden Filigree Corner Ornaments (SVG)
 */
function buildFiligreeCornersHtml() {
  const cornerSvg = (cls) => `
    <svg class="oly-corner ${cls}" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2 22 V4 C2 2.9 2.9 2 4 2 H22" stroke="#D4AF37" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M6 17 V7.5 C6 6.7 6.7 6 7.5 6 H17" stroke="#E5C66B" stroke-width="0.85" stroke-linecap="round" opacity="0.75"/>
      <polygon points="4.8,4.8 6.4,6.4 4.8,8 3.2,6.4" fill="#F5D061"/>
    </svg>`;
  return `${cornerSvg('oly-corner--tl')}${cornerSvg('oly-corner--tr')}${cornerSvg('oly-corner--bl')}${cornerSvg('oly-corner--br')}`;
}

const KATEX_OPTIONS = {
  strict: 'ignore',
  throwOnError: false,
  trust: false,
};

/**
 * Bespoke Vector SVG: Crowned Golden Laurel Wreath & 8-Point Excellence Medal Crest
 */
export function buildGoldenOlympiadCrestSvg(size = 54) {
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="olyGoldMain" x1="10" y1="8" x2="70" y2="72" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FDE68A"/>
          <stop offset="35%" stop-color="#D4AF37"/>
          <stop offset="70%" stop-color="#B8860B"/>
          <stop offset="100%" stop-color="#F5D061"/>
        </linearGradient>
        <linearGradient id="olyGoldDeep" x1="20" y1="12" x2="60" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFF2B2"/>
          <stop offset="50%" stop-color="#C9A227"/>
          <stop offset="100%" stop-color="#8B6508"/>
        </linearGradient>
      </defs>
      <!-- Outer laurel wreath left & right -->
      <path d="M22 62 C11 52 10 34 19 20" stroke="url(#olyGoldMain)" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <path d="M58 62 C69 52 70 34 61 20" stroke="url(#olyGoldMain)" stroke-width="2.2" stroke-linecap="round" fill="none"/>
      <!-- Left laurel leaves -->
      <ellipse cx="14.5" cy="48" rx="4.2" ry="2" transform="rotate(-35 14.5 48)" fill="url(#olyGoldMain)"/>
      <ellipse cx="12.5" cy="39" rx="4.2" ry="2" transform="rotate(-18 12.5 39)" fill="url(#olyGoldMain)"/>
      <ellipse cx="14" cy="30" rx="4.2" ry="2" transform="rotate(8 14 30)" fill="url(#olyGoldMain)"/>
      <ellipse cx="18.5" cy="22" rx="3.8" ry="1.8" transform="rotate(32 18.5 22)" fill="url(#olyGoldMain)"/>
      <ellipse cx="19" cy="56" rx="4" ry="1.9" transform="rotate(-55 19 56)" fill="url(#olyGoldMain)"/>
      <!-- Right laurel leaves -->
      <ellipse cx="65.5" cy="48" rx="4.2" ry="2" transform="rotate(35 65.5 48)" fill="url(#olyGoldMain)"/>
      <ellipse cx="67.5" cy="39" rx="4.2" ry="2" transform="rotate(18 67.5 39)" fill="url(#olyGoldMain)"/>
      <ellipse cx="66" cy="30" rx="4.2" ry="2" transform="rotate(-8 66 30)" fill="url(#olyGoldMain)"/>
      <ellipse cx="61.5" cy="22" rx="3.8" ry="1.8" transform="rotate(-32 61.5 22)" fill="url(#olyGoldMain)"/>
      <ellipse cx="61" cy="56" rx="4" ry="1.9" transform="rotate(55 61 56)" fill="url(#olyGoldMain)"/>
      <!-- Bottom ribbon tie -->
      <path d="M29 66 L40 61 L51 66 L47 71 L40 67.5 L33 71 Z" fill="url(#olyGoldDeep)"/>
      <!-- Top Royal Crown -->
      <path d="M30 17 L33 9 L37.5 14 L40 7.5 L42.5 14 L47 9 L50 17 Z" fill="url(#olyGoldMain)" stroke="#785206" stroke-width="0.7" stroke-linejoin="round"/>
      <!-- Center Golden Seal -->
      <circle cx="40" cy="40" r="19" fill="#0F172A" stroke="url(#olyGoldMain)" stroke-width="2.2"/>
      <circle cx="40" cy="40" r="15.5" fill="none" stroke="url(#olyGoldDeep)" stroke-width="0.9" stroke-dasharray="2 2"/>
      <!-- Center Prestige Star -->
      <polygon points="40,26 43.2,35.2 52.8,35.2 45.1,40.8 48,50 40,44.4 32,50 34.9,40.8 27.2,35.2 36.8,35.2" fill="url(#olyGoldMain)" stroke="#8B6508" stroke-width="0.6" stroke-linejoin="round"/>
    </svg>
  `;
}

function renderInlineKatex(latex) {
  try {
    const repaired = repairMathExpression(latex);
    return `<span class="oly-math-inline">${katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: false })}</span>`;
  } catch {
    return `<span style="font-style:italic;opacity:0.75">${esc(latex)}</span>`;
  }
}

function renderBlockKatex(latex) {
  try {
    const repaired = repairMathExpression(latex);
    return `<div class="oly-math-block">${katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: true })}</div>`;
  } catch {
    return `<div style="font-style:italic;opacity:0.75;text-align:center;margin:0.4rem 0">${esc(latex)}</div>`;
  }
}

function renderTextWithBold(text) {
  if (!text) return '';
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts
    .map((p) => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return `<strong>${esc(p.slice(2, -2))}</strong>`;
      }
      return esc(p);
    })
    .join('');
}

function renderFigureHTML(fig) {
  const src = getImageItemUrl(fig);
  if (!src) return '';
  const align = fig.align || 'center';
  const widthPct = Math.min(100, Math.max(25, Number(fig.width_pct) || 74));
  const cap = fig.caption || fig.alt || '';
  const showCap = cap && !/^(figure(\s*g[ée]om[ée]trique)?|illustration|image|photo|شكل(\s*هندسي)?)$/i.test(cap.trim());
  return `<div class="oly-fig-box" style="text-align:${esc(align)};"><div style="display:inline-block;max-width:${widthPct}%;"><img src="${esc(src)}" alt="${esc(cap || 'Figure')}" />${showCap ? `<div class="oly-fig-cap">${esc(cap)}</div>` : ''}</div></div>`;
}

function renderInlineContent(line, figMap = null, renderedUrls = null) {
  if (figMap && figMap.size > 0 && hasFigureToken(line)) {
    return splitTextByFigureTokens(line)
      .map((seg) => {
        if (seg.type !== 'figure') {
          return seg.value ? renderInlineContent(seg.value, null, null) : '';
        }
        const fig = resolveFigureItem(figMap, seg);
        if (!fig) return esc(seg.rawToken);
        const url = getImageItemUrl(fig);
        if (url && renderedUrls) renderedUrls.add(url);
        return renderFigureHTML(fig);
      })
      .join('');
  }
  const prepared = autoWrapLatex(cleanControlChars(line));
  const tokens = tokenizeMath(prepared);
  return tokens
    .map((tok) => {
      if (tok.type === 'block') return renderBlockKatex(tok.content);
      if (tok.type === 'inline') return renderInlineKatex(tok.content);
      return renderTextWithBold(tok.content);
    })
    .join('');
}

function renderOlympiadBodyHTML(rawText, { isArabic = false, isCorrection = false, figMap = null, renderedUrls = null } = {}) {
  if (!rawText) return '';
  const normalized = normalizeMathEnvironments(
    String(rawText).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  );

  const safeNormalized = normalized
    .split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g)
    .map((part, idx) =>
      idx % 2 === 1
        ? part
        : part.replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi, '\n')
    )
    .join('');

  const lines = safeNormalized.split('\n');
  const htmlOut = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      htmlOut.push('<div class="oly-spacer"></div>');
      i++;
      continue;
    }

    // Standalone [[FIG:N]] token line
    const figTok = isStandaloneFigureLine(trimmed);
    if (figTok && figMap) {
      const fig = resolveFigureItem(figMap, figTok);
      if (fig) {
        const url = getImageItemUrl(fig);
        if (url && renderedUrls) renderedUrls.add(url);
        htmlOut.push(renderFigureHTML(fig));
        i++;
        continue;
      }
    }

    // Multi-line block $$...$$
    if (trimmed.startsWith('$$') && (!trimmed.endsWith('$$') || trimmed.length <= 4)) {
      const buf = [trimmed.slice(2)];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        buf.push(lines[i].trim().slice(0, -2));
        i++;
      }
      htmlOut.push(renderBlockKatex(buf.join('\n')));
      continue;
    }

    // Markdown table
    if (
      trimmed.startsWith('|') &&
      trimmed.endsWith('|') &&
      i + 1 < lines.length &&
      /^[|\-:\s]+$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (r) => {
        const c = r.split('|').map((x) => x.trim());
        if (c[0] === '') c.shift();
        if (c[c.length - 1] === '') c.pop();
        return c;
      };
      const headers = parseRow(trimmed);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        bodyRows.push(parseRow(lines[i].trim()));
        i++;
      }
      htmlOut.push(`
        <div class="oly-table-wrap">
          <table class="oly-table">
            <thead><tr>${headers.map((h) => `<th>${renderInlineContent(h)}</th>`).join('')}</tr></thead>
            <tbody>${bodyRows.map((row) => `<tr>${row.map((cell) => `<td>${renderInlineContent(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
      `);
      continue;
    }

    if (trimmed.startsWith('img:')) {
      const url = trimmed.slice(4).trim();
      htmlOut.push(`<div class="oly-fig-box"><img src="${esc(url)}" alt="Illustration" /></div>`);
      i++;
      continue;
    }

    // Partie I / II / Part heading
    const partieMatch = trimmed.match(/^(?:\*\*)?\s*(Partie\s+[IVX0-9]+|الجزء\s+[\u0600-\u06FF0-9]+)\s*(?:[:\-–—]\s*(.*))?(?:\*\*)?$/i);
    if (partieMatch) {
      const pLabel = partieMatch[1].replace(/\*\*/g, '').trim();
      const pSub = (partieMatch[2] || '').replace(/\*\*/g, '').trim();
      htmlOut.push(
        `<div class="oly-partie-hdr ${isCorrection ? 'oly-partie-corr' : ''}"><span>${esc(pLabel)}</span>${pSub ? ` — ${renderInlineContent(pSub)}` : ''}</div>`
      );
      i++;
      continue;
    }

    // Olympiad Hint / Indication / Astuce callout
    const hintMatch = trimmed.match(/^(?:\*\*)?(Indication|Astuce|Id[ée]e\s*cl[ée]|Piste|تلميح|إشارة|فكرة\s*مفتاحية|مفتاح\s*الحل)\s*:?\s*(?:\*\*)?(.*)$/i);
    if (hintMatch) {
      const lbl = hintMatch[1];
      const rest = hintMatch[2].replace(/^\*\*/, '').trim();
      htmlOut.push(
        `<div class="oly-hint-box"><span class="oly-hint-lbl">✦ ${esc(lbl)} :</span> ${renderInlineContent(rest, figMap, renderedUrls)}</div>`
      );
      i++;
      continue;
    }

    // Theorem / Lemma / Strategy callout
    const lemmaMatch = trimmed.match(/^(?:\*\*)?(Th[ée]or[èe]me|Lemme|Propri[ée]t[ée]|Strat[ée]gie|M[ée]thode|R[ée]ponse|Conclusion|مبرهنة|لمة|النتيجة|الجواب|الخلاصة)\s*:?\s*(?:\*\*)?(.*)$/i);
    if (lemmaMatch) {
      const lbl = lemmaMatch[1];
      const rest = lemmaMatch[2].replace(/^\*\*/, '').trim();
      htmlOut.push(
        `<div class="${isCorrection ? 'oly-corr-callout' : 'oly-lemma-box'}"><strong>${esc(lbl)} :</strong> ${renderInlineContent(rest, figMap, renderedUrls)}</div>`
      );
      i++;
      continue;
    }

    // Headings # .. ####
    if (/^#{1,4}\s+/.test(trimmed)) {
      const hText = trimmed.replace(/^#{1,4}\s+/, '');
      htmlOut.push(`<div class="oly-sub-hdr">${renderInlineContent(hText, figMap, renderedUrls)}</div>`);
      i++;
      continue;
    }

    // Numbered question: 1) or 1.
    const numMatch = trimmed.match(/^(?:\*\*)?(\d+)\s*[.)]\s*(?:\*\*)?(.*)$/);
    if (numMatch) {
      const num = numMatch[1];
      const rest = fixStrayNumberedBold(trimmed, numMatch[2]);
      htmlOut.push(`
        <div class="oly-q-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="oly-q-num ${isCorrection ? 'oly-q-num--corr' : ''}">${esc(num)}</span>
          <div class="oly-q-body">${renderInlineContent(rest, figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    // Sub-question a) / b)
    const subMatch = trimmed.match(/^(?:\*\*)?([a-z]|أ|ب|ج|د|هـ)\s*[.)]\s*(?:\*\*)?(.*)$/i);
    if (subMatch) {
      const subLbl = subMatch[1];
      const rest = fixStrayNumberedBold(trimmed, subMatch[2]);
      htmlOut.push(`
        <div class="oly-sq-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="oly-sq-lbl ${isCorrection ? 'oly-sq-lbl--corr' : ''}">${esc(subLbl)})</span>
          <div class="oly-sq-body">${renderInlineContent(rest, figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    // Bullet
    if (/^[-•*]\s+/.test(trimmed) && !trimmed.startsWith('**')) {
      htmlOut.push(`
        <div class="oly-bullet-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="oly-bullet-dot">◆</span>
          <div class="oly-q-body">${renderInlineContent(trimmed.replace(/^[-•*]\s+/, ''), figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    htmlOut.push(`<div class="oly-p">${renderInlineContent(trimmed, figMap, renderedUrls)}</div>`);
    i++;
  }

  return htmlOut.join('');
}

function renderSectionBlock(sec, idx, { isArabic, isCorrection = false }) {
  const allImgs = collectSectionAllImages(sec);
  const figMap = buildSyntheseFigureMap(sec);
  const renderedUrls = new Set();

  const rawText = isCorrection
    ? (sec.solution || sec.corrige || '')
    : buildUnifiedSectionText(sec);

  if (!rawText && allImgs.length === 0) return '';

  const sideFigs = [];
  const topFigs = [];
  const bottomFigs = [];
  const hasAnyInlineToken = hasFigureToken(rawText);

  if (!isCorrection && allImgs.length > 0) {
    if (hasAnyInlineToken) {
      // Inline tokens will be placed inside body; remaining unreferenced go to bottom
    } else {
      const { beforeImgs, sideImgs, afterImgs } = partitionTextAndFiguresByPosition(allImgs);
      topFigs.push(...beforeImgs);
      sideFigs.push(...sideImgs);
      bottomFigs.push(...afterImgs);
    }
  }

  const bodyHtml = renderOlympiadBodyHTML(rawText, {
    isArabic,
    isCorrection,
    figMap: !isCorrection ? figMap : null,
    renderedUrls,
  });

  // Add any unreferenced images when inline tokens were used
  if (!isCorrection && hasAnyInlineToken && allImgs.length > 0) {
    allImgs.forEach((img) => {
      const u = getImageItemUrl(img);
      if (u && !renderedUrls.has(u)) bottomFigs.push(img);
    });
  }

  const topHtml = topFigs.map(renderFigureHTML).join('');
  const bottomHtml = bottomFigs.map(renderFigureHTML).join('');

  let innerContent = `${topHtml}${bodyHtml}${bottomHtml}`;
  if (sideFigs.length > 0) {
    const sidePos = sideFigs[0]?.position === 'left' ? 'left' : 'right';
    const sideWidth = resolveSideFigureWidthPct(sideFigs[0]);
    const sideHtml = `<div class="oly-side-col" style="width:${sideWidth}%;">${sideFigs.map(renderFigureHTML).join('')}</div>`;
    const textCol = `<div class="oly-text-col">${topHtml}${bodyHtml}</div>`;
    innerContent = `<div class="oly-side-layout">${sidePos === 'left' ? `${sideHtml}${textCol}` : `${textCol}${sideHtml}`}</div>${bottomHtml}`;
  }

  const rawTitle = sec.title || (isArabic ? `المسألة ${idx + 1}` : `Problème ${idx + 1}`);
  const pts = sec.points ? String(sec.points).trim() : '';
  const problemCode = isArabic ? `م${idx + 1}` : `P${idx + 1}`;

  return `
    <article class="oly-problem-card ${isCorrection ? 'oly-problem-card--corr' : ''}">
      <div class="oly-problem-hdr ${isCorrection ? 'oly-problem-hdr--corr' : ''}">
        <div class="oly-problem-hdr-start">
          <span class="oly-medal-pill ${isCorrection ? 'oly-medal-pill--corr' : ''}">${esc(problemCode)}</span>
          <h2 class="oly-problem-title">${renderInlineContent(rawTitle)}</h2>
        </div>
        <div class="oly-problem-hdr-end">
          ${pts ? `<span class="oly-pts-chip">${esc(pts)} ${isArabic ? 'ن' : 'pts'}</span>` : ''}
          <span class="oly-stars" title="Niveau Olympiades">★★★</span>
        </div>
      </div>
      <div class="oly-problem-body">
        ${innerContent}
      </div>
    </article>
  `;
}

export async function generateOlympiadesHTML(lesson, options = {}) {
  const {
    includeSolutions = true,
    ficheNumberOverride = null,
    headerTheme = 'obsidian', // 'obsidian' | 'ivory'
    academicYear = '',
    teacherName = '',
    schoolName = '',
  } = options;

  const header = lesson?.content?.header || {};
  const sections = lesson?.content?.sections || lesson?.sections || [];
  const rawTitle = lesson?.title || header.title || 'Olympiades de Mathématiques';
  const displayTitle = cleanOlympiadDisplayTitle(rawTitle);
  const isArabic =
    lesson?.language === 'ar' ||
    header.language === 'ar' ||
    HAS_ARABIC_RE.test(rawTitle);

  const normLevel = normalizeLevel(lesson?.level || header.level || '2bac_sm');
  const levelLabel = getLevelDisplayName(normLevel, isArabic);

  const ls = (key) => {
    try {
      return typeof window !== 'undefined' && window.localStorage ? (window.localStorage.getItem(key) || '').trim() : '';
    } catch {
      return '';
    }
  };

  const nowYear = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const defaultYear = month >= 9 ? `${nowYear}/${nowYear + 1}` : `${nowYear - 1}/${nowYear}`;

  const teacher = teacherName || ls('profName') || header.teacher || 'Professeur';
  const school = schoolName || ls('profSchool') || header.school || "L'CONQ · Excellence";
  const year = academicYear || ls('profAcademicYear') || ls('academicYear') || header.year || defaultYear;

  const olympiadNum = resolveOlympiadNumber(lesson, ficheNumberOverride);

  // Smart QR Code (gilded obsidian styling with safe fallback URL so QR is always crisp)
  let qrDataUrl = '';
  try {
    const qrPayload = await resolveDocumentQrPayload(lesson, { docType: 'olympiades' });
    const targetUrl = qrPayload?.url || (lesson?.id ? `https://lconq.com/vitrine/lesson/${encodeURIComponent(lesson.id)}` : 'https://lconq.com');
    qrDataUrl = await generateStyledQrDataUrl(targetUrl, {
      darkColor: '#0f172a',
      lightColor: '#fffdf7',
      sizePdf: 140,
    });
  } catch {
    qrDataUrl = '';
  }

  const problemSections = sections.filter((s) => buildUnifiedSectionText(s) || collectSectionAllImages(s).length > 0);
  const solutionSections = sections.filter((s) => (s.solution || s.corrige || '').trim().length > 0);
  const hasSolutions = solutionSections.length > 0;

  const problemsHtml = problemSections
    .map((sec, idx) => renderSectionBlock(sec, idx, { isArabic, isCorrection: false }))
    .join('');

  const solutionsHtml = hasSolutions
    ? sections
        .map((sec, idx) => ((sec.solution || sec.corrige || '').trim() ? renderSectionBlock(sec, idx, { isArabic, isCorrection: true }) : ''))
        .join('')
    : '';

  const pdfTitle = buildPdfDocumentTitle({
    level: normLevel,
    docType: isArabic ? `أولمبياد_${olympiadNum}` : `Olympiades_${olympiadNum}`,
    title: rawTitle,
    isArabic,
  });

  const crestSvg = buildGoldenOlympiadCrestSvg(48);
  const smallCrestSvg = buildGoldenOlympiadCrestSvg(34);
  const isIvoryInitial = headerTheme === 'ivory';

  const toolbarHtml = `
    <div class="oly-toolbar no-print" dir="${isArabic ? 'rtl' : 'ltr'}">
      <div class="tb-inner">
        <div class="tb-file">
          <span class="tb-gold-dot">★</span>
          <span class="tb-filename" title="${esc(pdfTitle)}">${esc(pdfTitle)}.pdf</span>
          <button type="button" class="tb-btn tb-btn--ghost" id="btn-copy-name">
            <span id="lbl-copy-name">${isArabic ? 'نسخ الاسم' : 'Copier nom'}</span>
          </button>
        </div>
        <div class="tb-actions">
          <button type="button" class="tb-btn ${isIvoryInitial ? 'is-active' : ''}" id="btn-toggle-ivory">
            <span id="lbl-ivory">${isIvoryInitial ? (isArabic ? 'النمط: عاجي ذهبي' : 'Thème : Ivoire & Or') : (isArabic ? 'النمط: ليلي ذهبي' : 'Thème : Obsidian Or')}</span>
          </button>
          ${hasSolutions ? `
            <button type="button" class="tb-btn ${includeSolutions ? 'is-active' : ''}" id="btn-toggle-corrige">
              <span id="lbl-corrige">${includeSolutions ? (isArabic ? 'التصحيح: ظاهر' : 'Corrigé : Inclus') : (isArabic ? 'التصحيح: مخفي' : 'Sujet seul')}</span>
            </button>` : ''}
          <button type="button" class="tb-btn" id="btn-toggle-eco">
            <span>${isArabic ? 'وضع اقتصادي للحبر' : 'Mode Éco-Encre'}</span>
          </button>
          <button type="button" class="tb-btn" id="btn-toggle-compact">
            <span>${isArabic ? 'وضع مضغوط' : 'Compact A4'}</span>
          </button>
          <button type="button" class="tb-btn tb-btn--gold" id="btn-do-print">
            <span>${isArabic ? 'طباعة / حفظ PDF' : 'Imprimer / PDF'}</span>
          </button>
          <button type="button" class="tb-btn tb-btn--close" id="btn-close-win" title="${isArabic ? 'إغلاق' : 'Fermer'}">✕</button>
        </div>
      </div>
    </div>
  `;

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@400;500;600;700&family=Cinzel:wght@600;700&family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600&display=swap');
    ${katexCss}

    @page {
      size: A4 portrait;
      margin: 9mm 10mm 10mm 10mm;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      color: #0f172a;
      font-family: ${isArabic ? "'Cairo', 'Amiri', serif" : "'Inter', system-ui, sans-serif"};
      font-size: 9.6pt;
      line-height: 1.56;
      direction: ${isArabic ? 'rtl' : 'ltr'};
      -webkit-font-smoothing: antialiased;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ── Studio Preview Desk ── */
    @media screen {
      body {
        background: #ebeef3;
        padding-bottom: 44px;
      }
      .oly-sheet {
        width: 100%;
        max-width: 210mm;
        margin: 22px auto 0;
        background: #fffefb;
        padding: 12mm 13mm 14mm;
        border-radius: 8px;
        border: 1px solid #dfd3b8;
        box-shadow: 0 14px 38px rgba(15, 23, 42, 0.11);
      }
    }

    /* ── Sticky Top Print Toolbar ── */
    .oly-toolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: rgba(15, 23, 42, 0.96);
      backdrop-filter: blur(10px);
      border-bottom: 2px solid #c9a227;
      color: #f8fafc;
      font-family: ${isArabic ? "'Cairo', sans-serif" : "'Inter', sans-serif"};
    }
    .tb-inner {
      max-width: 1120px;
      margin: 0 auto;
      padding: 9px 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .tb-file { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .tb-gold-dot { color: #f5d061; font-size: 14px; }
    .tb-filename {
      font-size: 12.5px;
      font-weight: 600;
      color: #fef3c7;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tb-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .tb-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid rgba(255,255,255,0.18);
      background: rgba(255,255,255,0.08);
      color: #e2e8f0;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .tb-btn:hover { background: rgba(255,255,255,0.15); border-color: #d4af37; color: #fff; }
    .tb-btn.is-active { background: rgba(212, 175, 55, 0.22); border-color: #e5b84b; color: #fde68a; }
    .tb-btn--ghost { padding: 4px 9px; font-size: 11.2px; }
    .tb-btn--gold {
      background: linear-gradient(135deg, #b8860b 0%, #d4af37 50%, #e5b84b 100%);
      border-color: #fde68a;
      color: #0f172a;
      padding: 6.5px 15px;
      font-weight: 700;
      box-shadow: 0 3px 12px rgba(212, 175, 55, 0.35);
    }
    .tb-btn--gold:hover { filter: brightness(1.06); color: #0f172a; }
    .tb-btn--close { padding: 6px 9px; }

    /* ── Prestige Golden Header ── */
    .oly-header {
      position: relative;
      border: 1.8px solid #c9a227;
      border-radius: 12px;
      overflow: hidden;
      background:
        radial-gradient(circle at 50% 24%, rgba(212, 175, 55, 0.22) 0%, rgba(212, 175, 55, 0) 56%),
        linear-gradient(145deg, #0b132b 0%, #15213c 55%, #0e172a 100%);
      color: #ffffff;
      margin-bottom: 11px;
      box-shadow: inset 0 0 0 3px rgba(201, 162, 39, 0.18);
    }
    .oly-header::before {
      content: '';
      position: absolute;
      inset: 5px;
      border: 1px solid rgba(245, 208, 97, 0.28);
      border-radius: 8px;
      pointer-events: none;
    }
    .oly-corner {
      position: absolute;
      z-index: 2;
      pointer-events: none;
    }
    .oly-corner--tl { top: 8px; left: 8px; }
    .oly-corner--tr { top: 8px; right: 8px; transform: scaleX(-1); }
    .oly-corner--bl { bottom: 8px; left: 8px; transform: scaleY(-1); }
    .oly-corner--br { bottom: 8px; right: 8px; transform: scale(-1); }

    .oly-hdr-grid {
      position: relative;
      z-index: 1;
      display: grid;
      grid-template-columns: 158px 1fr 158px;
      align-items: center;
      gap: 10px;
      padding: 11px 18px 10px;
    }
    .oly-hdr-side {
      font-size: 7.6pt;
      line-height: 1.48;
      color: #cbd5e1;
      padding-${isArabic ? 'left' : 'right'}: 8px;
      border-${isArabic ? 'left' : 'right'}: 1px solid rgba(212, 175, 55, 0.24);
    }
    .oly-hdr-brand {
      display: inline-block;
      font-size: 6.8pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #fde68a;
      border: 1px solid rgba(245, 208, 97, 0.42);
      background: rgba(212, 175, 55, 0.13);
      padding: 1.5px 8px;
      border-radius: 999px;
      margin-bottom: 4px;
    }
    .oly-hdr-meta strong { color: #f8fafc; font-weight: 600; }

    .oly-hdr-center {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2.5px;
    }
    .oly-prestige-ribbon {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 6.7pt;
      font-weight: 700;
      letter-spacing: ${isArabic ? '0.02em' : '0.13em'};
      text-transform: uppercase;
      color: #0f172a;
      background: linear-gradient(90deg, #d4af37 0%, #fef08a 50%, #d4af37 100%);
      padding: 2px 13px;
      border-radius: 999px;
      box-shadow: 0 2px 8px rgba(212, 175, 55, 0.32);
    }
    .oly-title {
      margin: 3px 0 0;
      font-family: ${isArabic ? "'Amiri', 'Cairo', serif" : "'Playfair Display', 'Cinzel', Georgia, serif"};
      font-size: ${isArabic ? '15.2pt' : '14.2pt'};
      font-weight: 700;
      color: #fffdf5;
      line-height: 1.24;
      letter-spacing: ${isArabic ? '0' : '0.01em'};
    }
    .oly-gold-divider {
      color: #d4af37;
      font-size: 8pt;
      letter-spacing: 3.5px;
      opacity: 0.85;
    }
    .oly-level-pill {
      display: inline-block;
      font-size: 7.4pt;
      font-weight: 600;
      color: #fef3c7;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(245, 208, 97, 0.34);
      padding: 1.5px 11px;
      border-radius: 999px;
      margin-top: 1px;
    }

    .oly-hdr-end {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      padding-${isArabic ? 'right' : 'left'}: 8px;
      border-${isArabic ? 'right' : 'left'}: 1px solid rgba(212, 175, 55, 0.24);
    }
    .oly-num-medallion {
      text-align: center;
      padding: 5px 9px 4px;
      border-radius: 10px;
      background: linear-gradient(155deg, #f5d061 0%, #d4af37 48%, #a67c00 100%);
      border: 1.5px solid #fef3c7;
      box-shadow: inset 0 0 0 1.5px rgba(15, 23, 42, 0.25), 0 3px 10px rgba(0, 0, 0, 0.28);
      color: #0f172a;
      min-width: 64px;
    }
    .oly-num-lbl {
      display: block;
      font-size: 5.9pt;
      font-weight: 700;
      letter-spacing: 0.07em;
      text-transform: uppercase;
      opacity: 0.9;
    }
    .oly-num-val {
      display: block;
      font-family: 'Cinzel', 'Cairo', serif;
      font-size: 13.5pt;
      font-weight: 700;
      line-height: 1.1;
      margin: 1px 0;
    }
    .oly-num-stars {
      display: block;
      font-size: 5.8pt;
      letter-spacing: 1.5px;
      color: #451a03;
      opacity: 0.8;
    }
    .oly-qr-box {
      background: #fffdf7;
      border: 1.5px solid #d4af37;
      border-radius: 8px;
      padding: 3px;
      text-align: center;
    }
    .oly-qr-box img { width: 46px; height: 46px; display: block; }
    .oly-qr-cap {
      font-size: 5.8pt;
      font-weight: 700;
      color: #8b6508;
      letter-spacing: 0.05em;
      margin-top: 1px;
    }

    /* ── Excellence Metadata Strip ── */
    .oly-meta-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border: 1px solid #dfd3b8;
      border-radius: 8px;
      background: linear-gradient(90deg, #fdfaf0 0%, #fffdf7 50%, #fdfaf0 100%);
      margin-bottom: 13px;
      overflow: hidden;
    }
    .oly-meta-cell {
      padding: 5.5px 8px;
      text-align: center;
      border-${isArabic ? 'left' : 'right'}: 1px solid #e7dcc4;
    }
    .oly-meta-cell:last-child { border-${isArabic ? 'left' : 'right'}: none; }
    .oly-meta-k { display: block; font-size: 6.8pt; font-weight: 600; color: #8b6508; text-transform: uppercase; letter-spacing: 0.04em; }
    .oly-meta-v { display: block; font-size: 8.2pt; font-weight: 600; color: #0f172a; margin-top: 1px; }

    /* ── Problem Cards ── */
    .oly-problem-card {
      border: 1px solid #dfd3b8;
      border-radius: 10px;
      background: #ffffff;
      margin-bottom: 12px;
      overflow: hidden;
      break-inside: avoid-page;
    }
    .oly-problem-card--corr {
      border-color: #cbd5e1;
    }
    .oly-problem-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 12px;
      background: linear-gradient(90deg, #fcf6e4 0%, #fffdf8 100%);
      border-bottom: 1px solid #e7dcc4;
      border-${isArabic ? 'right' : 'left'}: 4px solid #c9a227;
    }
    .oly-problem-hdr--corr {
      background: linear-gradient(90deg, #f0fdfa 0%, #ffffff 100%);
      border-bottom-color: #ccfbf1;
      border-${isArabic ? 'right' : 'left'}: 4px solid #0f766e;
    }
    .oly-problem-hdr-start { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .oly-medal-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      height: 24px;
      padding: 0 7px;
      border-radius: 6px;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      border: 1px solid #d4af37;
      color: #fde68a;
      font-size: 7.8pt;
      font-weight: 700;
      flex-shrink: 0;
    }
    .oly-medal-pill--corr {
      background: #0f766e;
      border-color: #5eead4;
      color: #ffffff;
    }
    .oly-problem-title {
      margin: 0;
      font-family: ${isArabic ? "'Cairo', sans-serif" : "'Playfair Display', 'Inter', serif"};
      font-size: 10.4pt;
      font-weight: 700;
      color: #0f172a;
    }
    .oly-problem-hdr-end { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .oly-pts-chip {
      font-size: 7.4pt;
      font-weight: 700;
      color: #8b6508;
      background: #fef3c7;
      border: 1px solid #e5b84b;
      padding: 1.5px 7px;
      border-radius: 999px;
    }
    .oly-stars { color: #d4af37; font-size: 8.5pt; letter-spacing: 1.5px; }

    .oly-problem-body {
      padding: 10px 14px 12px;
    }

    /* ── Math & Body Elements ── */
    .oly-spacer { height: 6px; }
    .oly-p { margin-bottom: 5px; }
    .oly-math-block { margin: 7px 0; text-align: center; overflow-x: auto; }
    .oly-partie-hdr {
      display: inline-block;
      margin: 8px 0 5px;
      padding: 3px 11px;
      border-radius: 6px;
      background: #fef9e7;
      border: 1px solid #e5c66b;
      color: #785206;
      font-weight: 700;
      font-size: 8.8pt;
    }
    .oly-partie-corr {
      background: #f0fdfa;
      border-color: #99f6e4;
      color: #0f766e;
    }
    .oly-sub-hdr {
      font-weight: 700;
      font-size: 9.6pt;
      color: #1e293b;
      margin: 8px 0 4px;
      border-bottom: 1px dashed #e2e8f0;
      padding-bottom: 2px;
    }
    .oly-hint-box {
      margin: 7px 0;
      padding: 6.5px 10px;
      border-radius: 7px;
      background: #fffbeb;
      border: 1px solid #fcd34d;
      border-${isArabic ? 'right' : 'left'}: 3.5px solid #d4af37;
      font-size: 8.8pt;
      color: #78350f;
    }
    .oly-hint-lbl { font-weight: 700; color: #92400e; }
    .oly-lemma-box {
      margin: 7px 0;
      padding: 6.5px 10px;
      border-radius: 7px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-${isArabic ? 'right' : 'left'}: 3.5px solid #1e293b;
      font-size: 8.9pt;
    }
    .oly-corr-callout {
      margin: 7px 0;
      padding: 6.5px 10px;
      border-radius: 7px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      border-${isArabic ? 'right' : 'left'}: 3.5px solid #0f766e;
      font-size: 8.9pt;
      color: #134e4a;
    }

    .oly-q-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin: 5px 0;
    }
    .oly-q-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 21px;
      height: 21px;
      border-radius: 6px;
      background: #fef9e7;
      border: 1.2px solid #c9a227;
      color: #785206;
      font-weight: 700;
      font-size: 8.2pt;
      margin-top: 2px;
      flex-shrink: 0;
    }
    .oly-q-num--corr {
      background: #f0fdfa;
      border-color: #0f766e;
      color: #0f766e;
    }
    .oly-q-body { flex: 1; min-width: 0; }

    .oly-sq-row {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      margin: 3.5px 0;
      padding-${isArabic ? 'right' : 'left'}: 24px;
    }
    .oly-sq-lbl {
      font-weight: 700;
      color: #92660a;
      min-width: 20px;
      flex-shrink: 0;
    }
    .oly-sq-lbl--corr { color: #0f766e; }
    .oly-sq-body { flex: 1; min-width: 0; }

    .oly-bullet-row {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      margin: 3.5px 0;
      padding-${isArabic ? 'right' : 'left'}: 12px;
    }
    .oly-bullet-dot { color: #c9a227; font-size: 7.5pt; margin-top: 3px; flex-shrink: 0; }

    /* ── Figures & Tables ── */
    .oly-fig-box { margin: 8px 0; }
    .oly-fig-box img {
      max-width: 100%;
      max-height: 240px;
      border: 1px solid #dfd3b8;
      border-radius: 7px;
      padding: 4px;
      background: #ffffff;
    }
    .oly-fig-cap { font-size: 7.8pt; color: #64748b; margin-top: 3px; text-align: center; font-style: italic; }
    .oly-side-layout { display: flex; align-items: flex-start; gap: 12px; }
    .oly-text-col { flex: 1; min-width: 0; }
    .oly-side-col { flex-shrink: 0; }

    .oly-table-wrap { margin: 8px 0; overflow-x: auto; }
    .oly-table { width: 100%; border-collapse: collapse; font-size: 8.6pt; border: 1px solid #cbd5e1; }
    .oly-table th { background: #1e293b; color: #fef3c7; padding: 5px 8px; border: 1px solid #334155; font-weight: 600; }
    .oly-table td { padding: 5px 8px; border: 1px solid #e2e8f0; text-align: center; }

    /* ── Dedicated Golden Corrigé Section Banner ── */
    .oly-corr-section { page-break-before: always; break-before: page; }
    body.hide-corrige .oly-corr-section { display: none !important; }
    .oly-corr-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 15px;
      border-radius: 10px;
      background: linear-gradient(135deg, #0f172a 0%, #134e4a 100%);
      border: 1.5px solid #c9a227;
      color: #ffffff;
      margin-bottom: 12px;
    }
    .oly-corr-banner-title {
      font-family: ${isArabic ? "'Amiri', 'Cairo', serif" : "'Playfair Display', Georgia, serif"};
      font-size: 13pt;
      font-weight: 700;
      color: #fef3c7;
      margin: 0;
    }
    .oly-corr-banner-sub {
      font-size: 7.8pt;
      color: #cbd5e1;
      margin-top: 2px;
    }

    /* ── Footer Motto ── */
    .oly-footer {
      margin-top: 14px;
      padding-top: 7px;
      border-top: 1px solid #dfd3b8;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 7.5pt;
      color: #64748b;
    }
    .oly-motto { color: #8b6508; font-weight: 600; font-style: italic; }

    /* ── Royal Ivory & Gold Header Theme ── */
    body.ivory-gold .oly-header {
      background:
        radial-gradient(circle at 50% 24%, rgba(212, 175, 55, 0.14) 0%, rgba(212, 175, 55, 0) 58%),
        linear-gradient(145deg, #fffdf6 0%, #faf3e0 55%, #fffef9 100%) !important;
      color: #0f172a !important;
      border-color: #c9a227 !important;
      box-shadow: inset 0 0 0 3px rgba(201, 162, 39, 0.2) !important;
    }
    body.ivory-gold .oly-header::before { border-color: rgba(184, 134, 11, 0.35); }
    body.ivory-gold .oly-hdr-side { color: #475569; border-color: rgba(184, 134, 11, 0.28); }
    body.ivory-gold .oly-hdr-end { border-color: rgba(184, 134, 11, 0.28); }
    body.ivory-gold .oly-hdr-brand {
      background: #0f172a;
      color: #fde68a;
      border-color: #c9a227;
    }
    body.ivory-gold .oly-hdr-meta strong { color: #0f172a; }
    body.ivory-gold .oly-title { color: #0f172a !important; }
    body.ivory-gold .oly-level-pill {
      background: #ffffff;
      color: #785206;
      border-color: #d4af37;
    }
    body.ivory-gold .oly-prestige-ribbon {
      background: linear-gradient(90deg, #0f172a 0%, #1e293b 50%, #0f172a 100%);
      color: #fde68a;
      border: 1px solid #d4af37;
    }

    /* ── Eco-Ink Mode ── */
    body.eco-ink .oly-header,
    body.eco-ink .oly-corr-banner {
      background: #ffffff !important;
      color: #0f172a !important;
      border: 2px solid #0f172a !important;
      box-shadow: none !important;
    }
    body.eco-ink .oly-title,
    body.eco-ink .oly-corr-banner-title,
    body.eco-ink .oly-hdr-side,
    body.eco-ink .oly-hdr-meta strong,
    body.eco-ink .oly-level-pill {
      color: #0f172a !important;
    }
    body.eco-ink .oly-prestige-ribbon,
    body.eco-ink .oly-num-medallion {
      background: #f8fafc !important;
      border-color: #0f172a !important;
      color: #0f172a !important;
    }
    body.eco-ink .oly-problem-hdr {
      background: #f8fafc !important;
      border-color: #94a3b8 !important;
    }
    body.eco-ink .oly-medal-pill {
      background: #ffffff !important;
      color: #0f172a !important;
      border-color: #0f172a !important;
    }

    /* ── Compact A4 Mode ── */
    body.compact-mode { font-size: 8.7pt; line-height: 1.42; }
    body.compact-mode .oly-hdr-grid { padding: 8px 12px; }
    body.compact-mode .oly-title { font-size: 13pt; }
    body.compact-mode .oly-problem-card { margin-bottom: 8px; }
    body.compact-mode .oly-problem-body { padding: 7px 11px 9px; }

    @media print {
      .no-print { display: none !important; }
      html, body { background: #ffffff !important; padding: 0 !important; }
      .oly-sheet {
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
    }
  `;

  const script = `
    <script id="lconq-pdf-helper-script">
      (function () {
        var fileName = ${JSON.stringify(pdfTitle)};
        var isAr = ${isArabic ? 'true' : 'false'};
        function copyName(feedback) {
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(fileName).catch(function () {});
            }
          } catch (_) {}
          if (feedback) {
            var el = document.getElementById('lbl-copy-name');
            if (el) {
              var orig = el.textContent;
              el.textContent = isAr ? 'تم النسخ ✓' : 'Copié ✓';
              setTimeout(function () { el.textContent = orig; }, 1500);
            }
          }
        }
        var bCopy = document.getElementById('btn-copy-name');
        if (bCopy) bCopy.addEventListener('click', function () { copyName(true); });

        var bCorr = document.getElementById('btn-toggle-corrige');
        if (bCorr) {
          bCorr.addEventListener('click', function () {
            var hidden = document.body.classList.toggle('hide-corrige');
            bCorr.classList.toggle('is-active', !hidden);
            var lbl = document.getElementById('lbl-corrige');
            if (lbl) {
              lbl.textContent = hidden
                ? (isAr ? 'التصحيح: مخفي' : 'Sujet seul')
                : (isAr ? 'التصحيح: ظاهر' : 'Corrigé : Inclus');
            }
          });
        }

        var bIvory = document.getElementById('btn-toggle-ivory');
        if (bIvory) {
          bIvory.addEventListener('click', function () {
            var isIvory = document.body.classList.toggle('ivory-gold');
            bIvory.classList.toggle('is-active', isIvory);
            var lbl = document.getElementById('lbl-ivory');
            if (lbl) {
              lbl.textContent = isIvory
                ? (isAr ? 'النمط: عاجي ذهبي' : 'Thème : Ivoire & Or')
                : (isAr ? 'النمط: ليلي ذهبي' : 'Thème : Obsidian Or');
            }
          });
        }

        var bEco = document.getElementById('btn-toggle-eco');
        if (bEco) {
          bEco.addEventListener('click', function () {
            bEco.classList.toggle('is-active', document.body.classList.toggle('eco-ink'));
          });
        }

        var bComp = document.getElementById('btn-toggle-compact');
        if (bComp) {
          bComp.addEventListener('click', function () {
            bComp.classList.toggle('is-active', document.body.classList.toggle('compact-mode'));
          });
        }

        var bPrint = document.getElementById('btn-do-print');
        if (bPrint) {
          bPrint.addEventListener('click', function () {
            copyName(false);
            window.print();
          });
        }

        var bClose = document.getElementById('btn-close-win');
        if (bClose) bClose.addEventListener('click', function () { window.close(); });
      })();
    </script>
  `;

  const html = `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'fr'}" dir="${isArabic ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(pdfTitle)}</title>
  <style>${css}</style>
</head>
<body class="${includeSolutions ? '' : 'hide-corrige'} ${isIvoryInitial ? 'ivory-gold' : ''}">
  ${toolbarHtml}
  <div class="oly-sheet">
    <!-- ═══ GOLDEN PRESTIGE HEADER ═══ -->
    <header class="oly-header">
      ${buildFiligreeCornersHtml()}
      <div class="oly-hdr-grid">
        <div class="oly-hdr-side">
          <div class="oly-hdr-brand">${esc(school)}</div>
          <div class="oly-hdr-meta"><strong>${isArabic ? 'الأستاذ:' : 'Pr.'}</strong> ${esc(teacher)}</div>
          <div class="oly-hdr-meta"><strong>${isArabic ? 'السنة:' : 'A.S.'}</strong> ${esc(year)}</div>
        </div>

        <div class="oly-hdr-center">
          ${crestSvg}
          <div class="oly-prestige-ribbon">
            <span>✦</span>
            <span>${isArabic ? 'إصدار التميّز والتفوّق · أولمبياد الرياضيات' : 'ÉDITION PRESTIGE · OLYMPIADES'}</span>
            <span>✦</span>
          </div>
          <h1 class="oly-title">${esc(displayTitle)}</h1>
          <div class="oly-gold-divider">✦ ─── ❖ ─── ✦</div>
          <div class="oly-level-pill">${esc(levelLabel)}</div>
        </div>

        <div class="oly-hdr-end">
          <div class="oly-num-medallion">
            <span class="oly-num-lbl">${isArabic ? 'أولمبياد' : 'OLYMPIADE'}</span>
            <span class="oly-num-val">${esc(olympiadNum)}</span>
            <span class="oly-num-stars">★ ★ ★</span>
          </div>
          ${qrDataUrl ? `
            <div class="oly-qr-box">
              <img src="${esc(qrDataUrl)}" alt="QR" />
              <div class="oly-qr-cap">${isArabic ? 'الحل' : 'CORRIGÉ'}</div>
            </div>` : ''}
        </div>
      </div>
    </header>

    <!-- ═══ EXCELLENCE METADATA STRIP ═══ -->
    <div class="oly-meta-strip">
      <div class="oly-meta-cell">
        <span class="oly-meta-k">${isArabic ? 'الفئة المستهدفة' : 'Mention'}</span>
        <span class="oly-meta-v">${isArabic ? 'نخبة المتميزين والمتفوقين' : 'Excellence & Haut Niveau'}</span>
      </div>
      <div class="oly-meta-cell">
        <span class="oly-meta-k">${isArabic ? 'عدد المسائل' : 'Problèmes'}</span>
        <span class="oly-meta-v">${problemSections.length} ${isArabic ? (problemSections.length > 2 ? 'مسائل' : 'مسألة') : (problemSections.length > 1 ? 'Problèmes' : 'Problème')}</span>
      </div>
      <div class="oly-meta-cell">
        <span class="oly-meta-k">${isArabic ? 'درجة التحدي' : 'Niveau de défi'}</span>
        <span class="oly-meta-v" style="color:#b8860b;">★★★★★</span>
      </div>
      <div class="oly-meta-cell">
        <span class="oly-meta-k">${isArabic ? 'المدة المقترحة' : 'Durée conseillée'}</span>
        <span class="oly-meta-v">${isArabic ? '2 س – 3 ساعات' : '2h – 3h'}</span>
      </div>
    </div>

    <!-- ═══ PROBLEMS BODY ═══ -->
    <main>
      ${problemsHtml}
    </main>

    <footer class="oly-footer">
      <span class="oly-motto">${isArabic ? '«الرياضيات ملكة العلوم — نحو التميز الأولمبي»' : '« L’excellence n’est pas un acte, mais une habitude » — Club Olympiades'}</span>
      <span>L'CONQ · ${esc(year)}</span>
    </footer>

    <!-- ═══ DEDICATED GOLDEN CORRIGÉ SECTION ═══ -->
    ${hasSolutions ? `
      <section class="oly-corr-section">
        <div class="oly-corr-banner">
          <div>
            <h2 class="oly-corr-banner-title">${isArabic ? 'التصحيح النموذجي واستراتيجيات الحل الأولمبي' : 'CORRIGÉ OFFICIEL & STRATÉGIES DE RÉSOLUTION'}</h2>
            <div class="oly-corr-banner-sub">${esc(rawTitle)} — ${esc(levelLabel)} (${isArabic ? `أولمبياد ${olympiadNum}` : `Olympiade N° ${olympiadNum}`})</div>
          </div>
          ${smallCrestSvg}
        </div>
        ${solutionsHtml}
        <footer class="oly-footer">
          <span class="oly-motto">${isArabic ? 'الحل المفصل • إصدار التميز والتفوق الذهبي' : 'Corrigé détaillé · Édition Prestige Olympiades'}</span>
          <span>L'CONQ · ${esc(year)}</span>
        </footer>
      </section>` : ''}
  </div>
  ${script}
</body>
</html>`;

  return { html, title: pdfTitle };
}

export async function openOlympiadesPrintWindow(lesson, options = {}) {
  const { html, title } = await generateOlympiadesHTML(lesson, options);
  return openHtmlPrintWindow(html, { title });
}
