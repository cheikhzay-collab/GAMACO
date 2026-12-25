// src/utils/generateDevoirPrimePDF.js
// Generates faithful A4 Print & PDF output for DEVOIR PRIME:
// - Page 1 ONLY: Official Moroccan cover header (with diagonal 1/N page box) + Student identity strip
// - Pages 2..N: Compact 3-part rounded running header with dynamic X / N pagination
// - Question Cards: Left barème cell + Center KaTeX statement + Right QR code cell + Dotted writing box
// - Dual Print Mode:
//   * showSolutions = false -> Clean empty dotted lines ONLY (student exam copy)
//   * showSolutions = true  -> Concise Moroccan teacher-style clean math solution in blue ink + yellow highlighted final result boxes

import { buildPdfDocumentTitle, openHtmlPrintWindow } from './levelHelpers.js';
import { generateStyledQrDataUrl } from './qrEngine.js';
import {
  getDefaultDevoirPrimeMeta,
  normalizeToDevoirPrimeExercises,
  buildQuestionQrPayload,
  ensureMathDelimiters,
  isArabicPrimeDoc,
  isArabicPrimeText,
  formatDisplayPoints,
  sanitizePrimeQuestionNumber,
  MIN_DP_LINES,
  MAX_DP_LINES,
  hasSolutionContent,
  estimateSolutionLineCount,
  parseNumericPoints,
} from './devoirPrimeHelpers.js';
import { getDevoirPrimeSheet } from '../services/solutionService.js';
import {
  buildFigureMapFromList,
  getSectionImageEntries,
  splitTextByFigureTokens,
  resolveFigureItem,
  hasFigureToken,
  getImageItemUrl,
  normalizeFigurePosition,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from './figureShortcodes.js';
import { buildMathGraphSvg } from './mathGraphPlotter.js';

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Formats text for HTML while preserving LaTeX blocks ($...$ and $$...$$) untouched for KaTeX auto-render.
 */
const formatRichMathHtml = (raw) => {
  if (!raw) return '';
  const str = ensureMathDelimiters(String(raw));
  const parts = str.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        // Inside LaTeX math block — escape only HTML angle brackets safely without breaking < or >
        return part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      }
      return escapeHtml(part)
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong style="font-weight:700;font-size:1.12em;">$1</strong>')
        .replace(/\*\*/g, '')
        .replace(/\n/g, '<br/>');
    })
    .join('');
};

const renderPdfFigureHtml = (fig, cls = 'dp-q-img') => {
  const url = getImageItemUrl(fig);
  if (!url) return '';
  const pos = normalizeFigurePosition(fig.position);
  const isSide = pos === 'side_right' || pos === 'side_left';
  const align = fig.align === 'left' || fig.align === 'right' ? fig.align : 'center';
  const widthPct = isSide
    ? resolveSideFigureWidthPct(fig.width_pct)
    : Math.min(100, Math.max(20, Number(fig.width_pct) || 75));
  const marginRule = align === 'center' ? '6px auto' : align === 'right' ? '6px 0 6px auto' : '6px auto 6px 0';
  const rawCap = (fig.caption || fig.alt || '').trim();
  const isRedundant = !rawCap || /^(figure(\s*g[ée]om[ée]trique)?|figure|image|photo|شكل(\s*هندسي)?)$/i.test(rawCap);
  const capHtml = !isRedundant ? `<div style="font-size:11px;color:#475569;font-style:italic;margin-top:2px;">${formatRichMathHtml(rawCap)}</div>` : '';

  if (isSide) {
    const floatCls = pos === 'side_left' ? 'dp-fig-side-left' : 'dp-fig-side-right';
    return `<div class="${cls} ${floatCls}" style="width:${widthPct}%;"><img src="${escapeHtml(url)}" alt="${escapeHtml(rawCap || 'Figure')}" />${capHtml}</div>`;
  }

  return `<div class="${cls}" style="text-align:${align};"><img src="${escapeHtml(url)}" alt="${escapeHtml(rawCap || 'Figure')}" style="width:${widthPct}%;max-width:100%;margin:${marginRule};" />${capHtml}</div>`;
};

const formatRichHtmlWithFigures = (raw, figMap = null, renderedUrlsSet = null, cls = 'dp-q-img') => {
  if (!raw) return '';
  const str = String(raw);
  const hasToken = hasFigureToken(str) || /\[IMAGE:[^\]]+\]/i.test(str);
  if (!hasToken) return formatRichMathHtml(str);

  const normalized = str.replace(/\[IMAGE:([^\]]+)\]/gi, (_, u) => `[[IMGURL:${u.trim()}]]`);
  return normalized
    .split(/(\[\[IMGURL:[^\]]+\]\])/g)
    .map((part) => {
      const legacy = part.match(/^\[\[IMGURL:(.+)\]\]$/);
      if (legacy) {
        const u = legacy[1].trim();
        if (renderedUrlsSet) renderedUrlsSet.add(u);
        return renderPdfFigureHtml({ url: u }, cls);
      }
      if (!part) return '';
      if (!hasFigureToken(part) || !figMap || figMap.size === 0) {
        return formatRichMathHtml(part);
      }
      return splitTextByFigureTokens(part)
        .map((seg) => {
          if (seg.type === 'figure') {
            const resolved = resolveFigureItem(figMap, seg);
            if (!resolved) return '';
            if (renderedUrlsSet && resolved.url) renderedUrlsSet.add(resolved.url);
            return renderPdfFigureHtml(resolved, cls);
          }
          return formatRichMathHtml(seg.value);
        })
        .join('');
    })
    .join('');
};

const MOROCCO_EMBLEM_SVG = `
<svg width="40" height="40" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="50" cy="50" r="46" stroke="#854d0e" stroke-width="2.2" fill="#fffbeb"/>
  <path d="M35 23 Q50 13 65 23 L61 28 Q50 20 39 28 Z" fill="#b45309"/>
  <circle cx="50" cy="14" r="3" fill="#b45309"/>
  <path d="M32 32 Q50 35 68 32 Q68 62 50 74 Q32 62 32 32 Z" stroke="#991b1b" stroke-width="2.2" fill="#fef2f2"/>
  <path d="M50 39 L53.5 48 L63 48 L55.5 53.5 L58.5 63 L50 57 L41.5 63 L44.5 53.5 L37 48 L46.5 48 Z" stroke="#15803d" stroke-width="2.2" fill="none"/>
  <path d="M26 78 Q50 86 74 78" stroke="#854d0e" stroke-width="2" fill="none"/>
</svg>`;

/**
 * Generates the Page 1 Official Cover Header HTML.
 */
function buildPage1CoverHeaderHtml(meta, isArabicDoc = false) {
  return `
  <div class="dp-cover-header">
    <table class="dp-cover-table">
      <tbody>
        <tr>
          <td class="dp-page-diag-cell" rowspan="1">
            <div class="dp-page-diag-top">الصفحة</div>
            <div class="dp-page-diag-box">
              <svg class="dp-diag-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                <line x1="0" y1="0" x2="100" y2="100" stroke="#000" stroke-width="1.3" />
              </svg>
              <span class="dp-diag-num-top">1</span>
              <span class="dp-diag-num-bottom dp-total-pages">1</span>
            </div>
          </td>
          <td class="dp-cover-center-cell">
            <div class="dp-cover-title">${escapeHtml(meta.title)}</div>
            <div class="dp-cover-session">${meta.isNational ? '<span style="font-weight:900;color:#92400e;display:block;margin-bottom:2px;">الامتحان الوطني الموحد لنيل شهادة البكالوريا</span>' : ''}– ${escapeHtml(meta.semester)} ${escapeHtml(meta.academicYear)} –</div>
            ${meta.teacher && !meta.teacher.includes('Professeur') ? `<div class="dp-cover-teacher">${escapeHtml(meta.teacher)}</div>` : (!meta.isNational && meta.teacher ? `<div class="dp-cover-teacher">Réalisé par : ${escapeHtml(meta.teacher)}</div>` : '')}
          </td>
          <td class="dp-cover-ministry-cell">
            <div class="dp-emblem">${meta.ministryLogo ? `<img src="${escapeHtml(meta.ministryLogo)}" alt="Logo du Ministère" style="max-height:46px;max-width:165px;width:auto;height:auto;object-fit:contain;display:block;margin:0 auto;" />` : MOROCCO_EMBLEM_SVG}</div>
            <div class="dp-ministry-text">
              <div class="dp-m-bold">${escapeHtml(meta.ministryLine1)}</div>
              <div>${escapeHtml(meta.ministryLine2)}</div>
              <div class="dp-m-sub">${escapeHtml(meta.ministryLine3)}</div>
            </div>
          </td>
        </tr>
      </tbody>
    </table>

    <table class="dp-meta-table">
      <tbody>
        <tr>
          <td class="dp-meta-left-col dp-meta-handle" colspan="2">${escapeHtml(meta.handle)}</td>
          <td class="dp-meta-center-col dp-meta-subject-header">الموضوع</td>
          <td class="dp-meta-right-col dp-meta-brand">${escapeHtml(meta.brandName)}</td>
        </tr>
        <tr>
          <td class="dp-meta-val-cell">${escapeHtml(meta.duration)}</td>
          <td class="dp-meta-lbl-cell">مدة الإنجاز</td>
          <td class="dp-meta-center-col">${escapeHtml(meta.subject)}</td>
          <td class="dp-meta-right-col dp-meta-ar-bold">المادة</td>
        </tr>
        <tr>
          <td class="dp-meta-val-cell">${escapeHtml(meta.coefficient)}</td>
          <td class="dp-meta-lbl-cell">المعامل</td>
          <td class="dp-meta-center-col dp-meta-branch">${escapeHtml(meta.branch)}</td>
          <td class="dp-meta-right-col dp-meta-ar-bold">الشعبة والمسلك</td>
        </tr>
      </tbody>
    </table>

    ${meta.showStudentStrip ? `
    <table class="dp-student-strip ${isArabicDoc ? 'dp-rtl' : ''}" dir="${isArabicDoc ? 'rtl' : 'ltr'}">
      <tbody>
        <tr>
          <td class="dp-st-lbl" style="width: 118px;">${isArabicDoc ? 'الاسم الكامل' : 'Nom et prénom'}</td>
          <td class="dp-st-dots">................................................................</td>
          <td class="dp-st-lbl" style="width: 62px;">${isArabicDoc ? 'القسم' : 'Classe'}</td>
          <td class="dp-st-dots" style="width: 130px;">.........................</td>
          <td class="dp-st-lbl" style="width: 44px;">${isArabicDoc ? 'الرقم' : 'N°'}</td>
          <td class="dp-st-dots" style="width: 55px;">........</td>
        </tr>
      </tbody>
    </table>` : ''}
  </div>`;
}

/**
 * Generates the Compact 3-Part Running Header HTML template (used on Pages 2..N).
 */
function buildRunningHeaderTemplateHtml(meta) {
  const line1 = meta.isNational
    ? `موضوع الامتحان الوطني الموحد للبكالوريا - ${escapeHtml(meta.semester)} -`
    : `${escapeHtml(meta.semester)} - ${escapeHtml(meta.title)} - ${escapeHtml(meta.academicYear)}`;
  const rightLabel = meta.isNational && meta.code ? meta.code : meta.brandName;
  return `
  <div class="dp-running-header">
    <div class="dp-rh-page-box">
      <div class="dp-rh-page-lbl">الصفحة</div>
      <div class="dp-rh-page-sep"></div>
      <div class="dp-rh-page-val"><span class="dp-page-num">2</span> / <span class="dp-total-pages">1</span></div>
    </div>
    <div class="dp-rh-center-box">
      <div class="dp-rh-line1">${line1}</div>
      <div class="dp-rh-line2">مادة : ${escapeHtml(meta.subject)} - ${escapeHtml(meta.branch)}</div>
    </div>
    <div class="dp-rh-brand-box">${escapeHtml(rightLabel)}</div>
  </div>`;
}

/**
 * Renders the dotted lines backdrop for a given number of lines.
 */
function buildDottedLinesHtml(linesCount) {
  const count = Math.max(MIN_DP_LINES, Math.min(MAX_DP_LINES, Number(linesCount) || 5));
  let html = '<div class="dp-dotted-lines-bg">';
  for (let i = 0; i < count; i++) {
    html += '<div class="dp-dotted-line"></div>';
  }
  html += '</div>';
  return html;
}

/**
 * Renders the concise solution overlay inside a question's answer zone.
 */
function buildSolutionOverlayHtml(q, solutionStyle, figMap = null, isArabicQ = false) {
  const hasSingle = (Array.isArray(q.steps) && q.steps.length > 0) || Boolean(q.finalBox);
  const hasTwoCols = q.layout === 'two_columns' && (
    (Array.isArray(q.leftSteps) && q.leftSteps.length > 0) ||
    (Array.isArray(q.rightSteps) && q.rightSteps.length > 0)
  );
  const graphSvgHtml = q.graph ? buildMathGraphSvg(q.graph, { maxWidth: 500, maxHeight: 300 }) : '';

  if (!hasSingle && !hasTwoCols && !graphSvgHtml) return '';

  const graphBlockHtml = graphSvgHtml
    ? `<div class="dp-sol-graph" style="display:flex;justify-content:center;margin:6px 0;">${graphSvgHtml}</div>`
    : '';

  const styleCls = `${solutionStyle === 'handwritten' ? 'dp-sol-handwritten' : 'dp-sol-clean'}${isArabicQ ? ' dp-rtl' : ''}`;
  const dirAttr = isArabicQ ? 'dir="rtl"' : 'dir="ltr"';

  if (hasTwoCols) {
    const leftLines = (q.leftSteps || []).map(st => `<div class="dp-sol-line">${formatRichHtmlWithFigures(st, figMap)}</div>`).join('');
    const rightLines = (q.rightSteps || []).map(st => `<div class="dp-sol-line">${formatRichHtmlWithFigures(st, figMap)}</div>`).join('');

    return `
    <div class="dp-solution-overlay ${styleCls}" ${dirAttr}>
      <div class="dp-sol-two-cols">
        <div class="dp-sol-col dp-sol-col-left">
          ${q.leftTitle ? `<div class="dp-sol-col-title">${formatRichHtmlWithFigures(q.leftTitle, figMap)}</div>` : ''}
          ${leftLines}
          ${q.leftConclusion ? `<div class="dp-sol-col-conclusion">${formatRichHtmlWithFigures(q.leftConclusion, figMap)}</div>` : ''}
        </div>
        <div class="dp-sol-col dp-sol-col-right">
          ${q.rightTitle ? `<div class="dp-sol-col-title">${formatRichHtmlWithFigures(q.rightTitle, figMap)}</div>` : ''}
          ${rightLines}
          ${q.rightConclusion ? `<div class="dp-sol-col-conclusion">${formatRichHtmlWithFigures(q.rightConclusion, figMap)}</div>` : ''}
        </div>
      </div>
      ${graphBlockHtml}
      ${q.finalBox ? `<div class="dp-final-box-row"><span class="dp-final-box">${formatRichHtmlWithFigures(q.finalBox, figMap)}</span></div>` : ''}
    </div>`;
  }

  const linesHtml = (q.steps || []).map(st => `<div class="dp-sol-line">${formatRichHtmlWithFigures(st, figMap)}</div>`).join('');
  return `
  <div class="dp-solution-overlay ${styleCls}" ${dirAttr}>
    ${linesHtml}
    ${graphBlockHtml}
    ${q.finalBox ? `<div class="dp-final-box-row"><span class="dp-final-box">${formatRichHtmlWithFigures(q.finalBox, figMap)}</span></div>` : ''}
  </div>`;
}

/**
 * Generates the complete standalone printable HTML document for DEVOIR PRIME.
 */
export const DP_SHARED_BOOK_CSS = `
    .dp-rtl, .dp-rtl * {
      font-family: 'UKIJ Merdane', 'UKIJMerdaneRegular', 'Tajawal', 'STIX Two Text', serif;
    }
    .dp-student-strip.dp-rtl, .dp-student-strip.dp-rtl * {
      font-family: 'Tajawal', sans-serif;
    }
    .dp-rtl .katex, .dp-rtl .katex * {
      font-family: KaTeX_Main, KaTeX_Math, 'STIX Two Text', serif !important;
      direction: ltr;
      unicode-bidi: isolate;
    }
    .dp-rtl {
      direction: rtl;
      text-align: right;
    }

    /* ── PAGE 1 COVER HEADER ── */
    .dp-cover-header {
      margin-bottom: 10px;
    }
    .dp-cover-table,
    .dp-meta-table,
    .dp-student-strip {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .dp-cover-table td {
      border: 1.5px solid #000;
      vertical-align: middle;
    }
    .dp-page-diag-cell {
      width: 96px;
      padding: 0;
      text-align: center;
      vertical-align: top !important;
    }
    .dp-page-diag-top {
      font-family: 'Tajawal', sans-serif;
      font-weight: 800;
      font-size: 13px;
      padding: 5px 4px;
      border-bottom: 1.4px solid #000;
      background: #fafafa;
    }
    .dp-page-diag-box {
      position: relative;
      height: 82px;
      width: 100%;
    }
    .dp-diag-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .dp-diag-num-top {
      position: absolute;
      top: 12px;
      right: 16px;
      font-size: 17px;
      font-weight: 700;
    }
    .dp-diag-num-bottom {
      position: absolute;
      bottom: 10px;
      left: 16px;
      font-size: 17px;
      font-weight: 700;
    }
    .dp-cover-center-cell {
      text-align: center;
      padding: 8px 10px;
    }
    .dp-cover-title {
      font-family: 'Tajawal', sans-serif;
      font-size: 22px;
      font-weight: 900;
      color: #000;
      line-height: 1.2;
      margin-bottom: 4px;
    }
    .dp-cover-session {
      font-family: 'Tajawal', sans-serif;
      font-size: 15px;
      font-weight: 800;
      color: #000;
      margin-bottom: 6px;
    }
    .dp-cover-teacher {
      font-family: 'STIX Two Text', Georgia, serif;
      font-size: 15px;
      font-weight: 700;
      color: #1e3a8a;
    }
    .dp-cover-ministry-cell {
      width: 185px;
      text-align: center;
      padding: 5px 6px;
    }
    .dp-emblem {
      display: flex;
      justify-content: center;
      margin-bottom: 2px;
    }
    .dp-ministry-text {
      font-family: 'Tajawal', sans-serif;
      font-size: 9.5px;
      line-height: 1.25;
      color: #000;
    }
    .dp-m-bold { font-weight: 800; font-size: 10.5px; }
    .dp-m-sub { font-weight: 700; font-size: 9px; margin-top: 2px; }

    /* Bottom metadata table attached directly to cover table */
    .dp-meta-table {
      margin-top: -1.5px;
    }
    .dp-meta-table td {
      border: 1.5px solid #000;
      text-align: center;
      padding: 4px 8px;
      font-family: 'Tajawal', sans-serif;
      font-size: 13px;
      vertical-align: middle;
    }
    .dp-meta-val-cell { width: 96px; font-weight: 700; }
    .dp-meta-lbl-cell { width: 92px; font-weight: 800; background: #fafafa; }
    .dp-meta-left-col { width: 188px; }
    .dp-meta-handle {
      font-family: 'STIX Two Text', serif;
      font-weight: 700;
      font-size: 13px;
      direction: ltr;
    }
    .dp-meta-subject-header { font-weight: 900; font-size: 14px; }
    .dp-meta-right-col { width: 185px; }
    .dp-meta-brand {
      font-family: 'STIX Two Text', Georgia, serif;
      font-weight: 800;
      font-size: 14px;
      letter-spacing: 0.5px;
    }
    .dp-meta-ar-bold { font-weight: 800; background: #fafafa; }
    .dp-meta-branch { font-weight: 600; font-size: 12.5px; line-height: 1.3; }

    /* Student Strip */
    .dp-student-strip {
      margin-top: 8px;
    }
    .dp-student-strip td {
      border: 1.4px solid #000;
      padding: 4px 8px;
      font-size: 12.5px;
      vertical-align: middle;
    }
    .dp-st-lbl {
      background: #f3f4f6;
      font-weight: 700;
      text-align: center;
    }
    .dp-st-dots {
      color: #334155;
      letter-spacing: 1px;
      overflow: hidden;
      white-space: nowrap;
    }

    /* ── PAGES 2..N COMPACT RUNNING HEADER ── */
    .dp-running-header {
      display: flex;
      align-items: stretch;
      gap: 6px;
      margin-bottom: 10px;
      height: 54px;
      flex-shrink: 0;
    }
    .dp-rh-page-box {
      width: 96px;
      border: 1.4px solid #000;
      border-radius: 7px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-family: 'Tajawal', sans-serif;
      padding: 2px 4px;
    }
    .dp-rh-page-lbl { font-size: 12px; font-weight: 800; line-height: 1.1; }
    .dp-rh-page-sep { width: 70%; height: 1px; background: #000; margin: 3px 0; }
    .dp-rh-page-val { font-size: 13px; font-weight: 800; line-height: 1.1; direction: ltr; }

    .dp-rh-center-box {
      flex: 1;
      border: 1.4px solid #000;
      border-radius: 7px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-family: 'Tajawal', sans-serif;
      padding: 3px 10px;
    }
    .dp-rh-line1 { font-size: 13px; font-weight: 900; color: #000; line-height: 1.25; }
    .dp-rh-line2 { font-size: 11.5px; font-weight: 600; color: #1e293b; line-height: 1.25; }

    .dp-rh-brand-box {
      width: 96px;
      border: 1.4px solid #000;
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-family: 'STIX Two Text', Georgia, serif;
      font-weight: 800;
      font-size: 13px;
      padding: 4px;
      line-height: 1.15;
    }

    /* ── EXERCISE TITLE & PREAMBLE ── */
    .dp-ex-heading-block {
      margin: 4px 0 8px 0;
    }
    .dp-ex-title {
      font-size: 15px;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 3px;
      color: #000;
      margin-bottom: 4px;
    }
    .dp-ex-preamble {
      font-size: 13px;
      margin-bottom: 4px;
      color: #000;
    }
    .dp-ex-img img, .dp-q-img img {
      max-width: 100%;
      max-height: 290px;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 6px auto;
      border-radius: 3px;
    }
    .dp-preamble-side-row {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 6px;
      width: 100%;
    }
    .dp-preamble-side-text {
      flex: 1;
      min-width: 0;
    }
    .dp-preamble-side-fig {
      flex-shrink: 0;
      max-width: 100%;
      text-align: center;
    }
    .dp-preamble-side-fig img {
      width: 100% !important;
      max-width: 100%;
      max-height: 280px;
      object-fit: contain;
      display: block;
      margin: 0 auto !important;
      border-radius: 3px;
    }
    .dp-fig-side-right {
      float: right;
      max-width: 100%;
      margin: 2px 0 8px 14px;
      text-align: center;
      position: relative;
      z-index: 2;
    }
    .dp-fig-side-left {
      float: left;
      max-width: 100%;
      margin: 2px 14px 8px 0;
      text-align: center;
      position: relative;
      z-index: 2;
    }
    .dp-fig-side-right img, .dp-fig-side-left img {
      width: 100% !important;
      max-width: 100%;
      margin: 0 auto !important;
    }
    .dp-q-statement-side-wrap {
      display: block;
    }
    .dp-side-clearfix {
      clear: both;
    }

    /* ── QUESTION CARD ── */
    .dp-q-card {
      border: 1.4px solid #000;
      margin-bottom: 10px;
      background: #fff;
      display: flow-root;
    }
    .dp-q-header {
      display: flex;
      align-items: stretch;
      border-bottom: 1.4px solid #000;
      min-height: 52px;
    }
    .dp-q-pts {
      width: 68px;
      flex-shrink: 0;
      background: #f1f3f5;
      border-inline-end: 1.3px solid #000;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      font-size: 13.5px;
      text-align: center;
      padding: 4px;
    }
    .dp-q-statement {
      flex: 1;
      padding: 7px 12px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      font-size: 13.5px;
      color: #000;
      overflow-wrap: anywhere;
      min-width: 0;
    }
    .dp-q-num {
      font-weight: 700;
      margin-inline-end: 4px;
    }
    .dp-q-qr {
      width: 68px;
      flex-shrink: 0;
      background: #f1f3f5;
      border-inline-start: 1.3px solid #000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 3px;
    }
    .dp-q-qr img {
      width: 54px;
      height: 54px;
      object-fit: contain;
      display: block;
    }
    .dp-qr-fallback {
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
    }

    /* ── PARENT STEM HEADER (no points, no QR, no dotted box) ── */
    .dp-stem-block {
      margin: 6px 0 6px 0;
      padding: 4px 8px;
      font-size: 14px;
      font-weight: 700;
      color: #000;
      border-inline-start: 3px solid #1e3a8a;
      background: #f8fafc;
      display: flow-root;
    }

    /* ── DOTTED ANSWER ZONE ── */
    .dp-answer-zone {
      position: relative;
      padding: 6px 12px 10px;
      background: #fff;
      overflow: hidden;
    }
    .dp-dotted-lines-bg {
      position: absolute;
      inset: 6px 10px 8px 10px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      pointer-events: none;
      z-index: 1;
    }
    .dp-dotted-line {
      height: 28px;
      border-bottom: 1.4px dotted rgba(51, 65, 85, 0.34);
      width: 100%;
    }
    body.hide-solutions .dp-dotted-line {
      border-bottom: 1.4px dotted #334155;
    }

    /* Solution Overlay (Hidden in Student Mode!) */
    body.hide-solutions .dp-solution-overlay,
    body.hide-solutions .dp-ex-sol-box {
      display: none !important;
    }

    .dp-solution-overlay {
      position: relative;
      z-index: 2;
      color: #1e3a8a;
      padding: 2px 4px;
    }
    .dp-sol-clean {
      font-family: 'STIX Two Text', 'Times New Roman', 'UKIJ Merdane', 'Tajawal', serif;
      font-size: 13.5px;
      line-height: 29px;
      font-weight: 500;
    }
    .dp-sol-clean.dp-rtl {
      font-family: 'UKIJ Merdane', 'UKIJMerdaneRegular', 'Tajawal', 'STIX Two Text', serif;
      font-size: 14.5px;
    }
    .dp-sol-handwritten {
      font-family: 'Kalam', 'UKIJ Merdane', 'Tajawal', cursive;
      font-size: 14px;
      line-height: 29px;
      font-weight: 400;
    }
    .dp-sol-handwritten.dp-rtl {
      font-family: 'UKIJ Merdane', 'UKIJMerdaneRegular', 'Tajawal', serif;
      font-size: 14.5px;
    }
    .dp-sol-line {
      margin: 0;
      padding: 1px 0;
      color: #1e3a8a;
    }
    .dp-sol-line .katex {
      color: #1e3a8a !important;
    }

    /* Exercise-level fallback solution box */
    .dp-ex-sol-box {
      border: 1.4px solid #1d4ed8;
      border-left: 4px solid #1e3a8a;
      background: #f8fbff;
      border-radius: 4px;
      padding: 8px 12px;
      margin: 6px 0 12px;
      color: #1e3a8a;
      font-size: 13px;
      line-height: 1.65;
    }
    .dp-ex-sol-head {
      font-weight: 800;
      border-bottom: 1px dashed rgba(30, 58, 138, 0.3);
      padding-bottom: 4px;
      margin-bottom: 6px;
      color: #0b2c52;
    }

    /* Two-Column Solution Split */
    .dp-sol-two-cols {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0;
      margin-bottom: 6px;
    }
    .dp-sol-col {
      padding: 2px 8px;
    }
    .dp-sol-col-left {
      border-inline-end: 1.4px solid #0f172a;
    }
    .dp-sol-col-title {
      font-weight: 700;
      text-decoration: underline;
      margin-bottom: 2px;
      color: #1e3a8a;
    }
    .dp-sol-col-conclusion {
      margin-top: 4px;
      padding: 3px 6px;
      background: rgba(254, 240, 138, 0.85);
      border-radius: 3px;
      font-weight: 700;
      color: #1e3a8a;
      line-height: 1.35;
    }

    /* Final Highlighted Yellow Result Box */
    .dp-final-box-row {
      display: flex;
      justify-content: center;
      margin-top: 4px;
    }
    .dp-final-box {
      display: inline-block;
      background: #fef08a;
      border: 1.6px solid #1d4ed8;
      border-radius: 3px;
      padding: 2px 12px;
      font-weight: 700;
      color: #1e3a8a;
      line-height: 1.4;
      box-shadow: 0 1px 2px rgba(29, 78, 216, 0.15);
    }
    .dp-final-box .katex {
      color: #1e3a8a !important;
    }
`;

export async function buildDevoirPrimeBookEntry(lesson, options = {}) {
  const meta = {
    ...getDefaultDevoirPrimeMeta(lesson, options.settings),
    ...(options.metaOverride || {}),
  };
  const exercises = options.exercisesOverride || normalizeToDevoirPrimeExercises(lesson);
  const initialShowSolutions = options.showSolutions !== undefined ? Boolean(options.showSolutions) : true;
  const isArabicDoc = isArabicPrimeDoc(meta, exercises);
  const showQR = options.showQR !== undefined ? Boolean(options.showQR) : meta.showQR;

  // Generate real QR codes for every question if enabled
  const qrMap = {};
  if (showQR) {
    for (let eIdx = 0; eIdx < exercises.length; eIdx++) {
      const ex = exercises[eIdx];
      const qs = ex.questions || [];
      for (let qIdx = 0; qIdx < qs.length; qIdx++) {
        const q = qs[qIdx];
        const key = `${eIdx}_${qIdx}`;
        const payload = buildQuestionQrPayload(lesson, meta, eIdx, q, qIdx);
        try {
          qrMap[key] = payload ? await generateStyledQrDataUrl(payload, { compact: true, width: 96, margin: 1 }) : '';
        } catch {
          qrMap[key] = '';
        }
      }
    }
  }

  // Build flow items (exercise headers + question cards) to be auto-paginated across A4 pages
  const flowBlocksHtml = [];
  const rawSections = lesson?.content?.sections || lesson?.sections || [];
  exercises.forEach((ex, eIdx) => {
    const rawSec = Array.isArray(rawSections) ? rawSections[eIdx] : null;
    const secFigs = rawSec ? getSectionImageEntries(rawSec).map(e => ({ ...e.item, figId: e.figId })) : [];
    const figMap = buildFigureMapFromList([...secFigs, ...(ex.figures || [])]);
    const exRenderedUrls = new Set();
    const preamblePart = partitionTextAndFiguresByPosition(
      ex.preamble || '',
      figMap,
      ex.preambleImages,
      ex.preambleImage,
      exRenderedUrls
    );
    const hasPreSideFigs = preamblePart.sideRightFigs.length > 0 || preamblePart.sideLeftFigs.length > 0;
    const topPreambleHtml = preamblePart.topFigs.map(f => renderPdfFigureHtml(f, 'dp-ex-img')).join('');
    const sidePreambleHtml = [...preamblePart.sideRightFigs, ...preamblePart.sideLeftFigs]
      .map(f => renderPdfFigureHtml(f, 'dp-ex-img'))
      .join('');
    const preambleHtml = preamblePart.cleanedText
      ? formatRichHtmlWithFigures(preamblePart.cleanedText, figMap, exRenderedUrls, 'dp-ex-img')
      : '';
    const bottomPreambleHtml = preamblePart.bottomFigs.map(f => renderPdfFigureHtml(f, 'dp-ex-img')).join('');

    const isArabicEx = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicDoc || isArabicPrimeText(`${ex.title || ''} ${ex.preamble || ''}`));
    const ptsLabel = ex.points ? ` (${ex.points} ${isArabicEx ? 'نقط' : 'points'})` : '';

    let hasQuestionSolution = false;
    const renderQuestionItemHtml = (q, qIdx, asFlowItem = true) => {
      const qRenderedUrls = new Set();
      const isArabicQ = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicEx || isArabicPrimeText(`${q.text || ''} ${(q.steps || []).join(' ')}`));
      const qPart = partitionTextAndFiguresByPosition(
        (q.text || '').replace(/^\s+/, ''),
        figMap,
        q.images,
        q.image,
        qRenderedUrls
      );
      const hasQSideFigs = qPart.sideRightFigs.length > 0 || qPart.sideLeftFigs.length > 0;
      const qTopHtml = qPart.topFigs.map(f => renderPdfFigureHtml(f, 'dp-q-img')).join('');
      const qSideHtml = [...qPart.sideRightFigs, ...qPart.sideLeftFigs].map(f => renderPdfFigureHtml(f, 'dp-q-img')).join('');
      const qTextHtml = formatRichHtmlWithFigures(qPart.cleanedText, figMap, qRenderedUrls, 'dp-q-img');
      const qBottomHtml = qPart.bottomFigs.map(f => renderPdfFigureHtml(f, 'dp-q-img')).join('');
      const flowCls = asFlowItem ? 'dp-flow-item ' : '';

      if (q.isStem) {
        const stemNum = sanitizePrimeQuestionNumber(q, qIdx);
        const stemNumHtml = stemNum ? `<span class="dp-q-num">${escapeHtml(stemNum)}</span> ` : '';
        return `
          <div class="${flowCls}dp-stem-block ${isArabicQ ? 'dp-rtl' : ''}" dir="${isArabicQ ? 'rtl' : 'ltr'}" ${asFlowItem ? 'data-keep-with-next="true"' : ''}>
            ${qTopHtml}
            <div class="dp-q-statement-side-wrap">
              ${qSideHtml}
              <div>${stemNumHtml}<span class="dp-q-text">${qTextHtml}</span></div>
              ${hasQSideFigs ? '<div class="dp-side-clearfix"></div>' : ''}
            </div>
            ${qBottomHtml}
          </div>
        `;
      }

      const qrDataUrl = qrMap[`${eIdx}_${qIdx}`] || '';
      const solHtml = buildSolutionOverlayHtml(q, meta.solutionStyle, figMap, isArabicQ);
      if (solHtml) hasQuestionSolution = true;
      const solNeeded = hasSolutionContent(q) ? estimateSolutionLineCount(q) : 0;
      const baseLines = Number(q.linesCount) || 5;
      const initialLines = Math.max(
        MIN_DP_LINES,
        Math.min(MAX_DP_LINES, q._linesManuallySet ? baseLines : Math.max(baseLines, solNeeded))
      );
      const dottedHtml = buildDottedLinesHtml(initialLines);
      const minHeightPx = initialLines * 29 + 14;
      const qNum = sanitizePrimeQuestionNumber(q, qIdx);
      const qNumHtml = qNum ? `<span class="dp-q-num">${escapeHtml(qNum)}</span> ` : '';

      return `
        <div class="${flowCls}dp-q-card ${isArabicQ ? 'dp-rtl' : ''}">
          <div class="dp-q-header" dir="${isArabicQ ? 'rtl' : 'ltr'}">
            <div class="dp-q-pts">${escapeHtml(formatDisplayPoints(q.points || '1 pt', isArabicQ))}</div>
            <div class="dp-q-statement">
              ${qTopHtml}
              <div class="dp-q-statement-side-wrap">
                ${qSideHtml}
                <div class="dp-q-statement-body">${qNumHtml}<span class="dp-q-text">${qTextHtml}</span></div>
                ${hasQSideFigs ? '<div class="dp-side-clearfix"></div>' : ''}
              </div>
              ${qBottomHtml}
            </div>
            ${showQR ? `
              <div class="dp-q-qr">
                ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR" />` : '<span class="dp-qr-fallback">QR</span>'}
              </div>` : ''}
          </div>
          <div class="dp-answer-zone" data-ex-idx="${eIdx}" data-q-idx="${qIdx}" data-q-id="${escapeHtml(q.id || '')}" data-lines="${initialLines}" style="min-height: ${minHeightPx}px;">
            ${dottedHtml}
            ${solHtml}
            <div class="dp-line-controls no-print" title="Modifier le nombre de lignes d'écriture pour cette question (masqué à l'impression)">
              <button type="button" class="dp-lc-btn" onclick="adjustQuestionLines(this, -1)" title="Retirer une ligne">−</button>
              <span class="dp-lc-count"><span class="dp-lc-num">${initialLines}</span> lignes</span>
              <button type="button" class="dp-lc-btn dp-lc-plus" onclick="adjustQuestionLines(this, 1)" title="Ajouter une ligne">+</button>
            </div>
          </div>
        </div>
      `;
    };

    const qs = ex.questions || [];
    if (hasPreSideFigs) {
      const renderFlexSideFig = (f) => {
        const u = getImageItemUrl(f);
        if (!u) return '';
        const w = resolveSideFigureWidthPct(f.width_pct);
        const rawCap = (f.caption || f.alt || '').trim();
        const isRedundant = !rawCap || /^(figure(\s*g[ée]om[ée]trique)?|figure|image|photo|شكل(\s*هندسي)?)$/i.test(rawCap);
        const capHtml = !isRedundant ? `<div style="font-size:11px;color:#475569;font-style:italic;margin-top:2px;">${formatRichMathHtml(rawCap)}</div>` : '';
        return `<div class="dp-ex-img dp-preamble-side-fig ${normalizeFigurePosition(f.position) === 'side_left' ? 'dp-fig-side-left' : 'dp-fig-side-right'}" style="float:none;margin:0;width:${w}%;"><img src="${escapeHtml(u)}" alt="${escapeHtml(rawCap || 'Figure')}" />${capHtml}</div>`;
      };
      const leftSideHtml = preamblePart.sideLeftFigs.map(renderFlexSideFig).join('');
      const rightSideHtml = preamblePart.sideRightFigs.map(renderFlexSideFig).join('');
      flowBlocksHtml.push(`
        <div class="dp-flow-item dp-ex-heading-block dp-ex-side-unit ${isArabicEx ? 'dp-rtl' : ''}" dir="${isArabicEx ? 'rtl' : 'ltr'}" data-keep-with-next="true">
          <div class="dp-ex-title">${escapeHtml(ex.title)}${escapeHtml(ptsLabel)} :</div>
          ${topPreambleHtml}
          <div class="dp-preamble-side-row" dir="ltr">
            ${leftSideHtml}
            <div class="dp-preamble-side-text" dir="${isArabicEx ? 'rtl' : 'ltr'}">
              ${preambleHtml ? `<div class="dp-ex-preamble">${preambleHtml}</div>` : ''}
              ${bottomPreambleHtml}
            </div>
            ${rightSideHtml}
          </div>
        </div>
      `);
    } else {
      flowBlocksHtml.push(`
        <div class="dp-flow-item dp-ex-heading-block ${isArabicEx ? 'dp-rtl' : ''}" dir="${isArabicEx ? 'rtl' : 'ltr'}" data-keep-with-next="true">
          <div class="dp-ex-title">${escapeHtml(ex.title)}${escapeHtml(ptsLabel)} :</div>
          ${topPreambleHtml}
          ${preambleHtml ? `<div class="dp-ex-preamble">${preambleHtml}</div>` : ''}
          ${bottomPreambleHtml}
        </div>
      `);
    }

    for (let qIdx = 0; qIdx < qs.length; qIdx++) {
      flowBlocksHtml.push(renderQuestionItemHtml(qs[qIdx], qIdx, true));
    }

    // If exercise-level solution exists (common on National Exams) and wasn't mapped to per-question steps
    const rawExSol = rawSec?.solution ? String(rawSec.solution).trim() : '';
    if (initialShowSolutions && rawExSol && !hasQuestionSolution) {
      const isArSol = isArabicPrimeText(rawExSol);
      flowBlocksHtml.push(`
        <div class="dp-flow-item dp-ex-sol-box ${isArSol ? 'dp-rtl' : ''}" dir="${isArSol ? 'rtl' : 'ltr'}">
          <div class="dp-ex-sol-head">📖 Corrigé détaillé — ${escapeHtml(ex.title)}</div>
          <div class="dp-sol-overlay-clean">${formatRichHtmlWithFigures(rawExSol, figMap)}</div>
        </div>
      `);
    }
  });

  const coverHeaderHtml = buildPage1CoverHeaderHtml(meta, isArabicDoc);
  const runningHeaderHtml = buildRunningHeaderTemplateHtml(meta);
  const dpBaseType = meta.isNational
    ? (isArabicDoc ? 'امتحان وطني' : 'Examen National')
    : (isArabicDoc ? 'فرض محروس' : 'Devoir Surveillé');
  const dpLevelArg = meta.level || meta.branch || '';
  const dpTitleStudent = buildPdfDocumentTitle({
    level: dpLevelArg,
    docType: `${dpBaseType} (${isArabicDoc ? 'الموضوع' : 'Sujet'})`,
    title: meta.title,
    isArabic: isArabicDoc,
    fallbackTitle: dpBaseType,
  });
  const dpTitleCorrige = buildPdfDocumentTitle({
    level: dpLevelArg,
    docType: `${dpBaseType} (${isArabicDoc ? 'التصحيح' : 'Corrigé'})`,
    title: meta.title,
    isArabic: isArabicDoc,
    fallbackTitle: dpBaseType,
  });

  return {
    meta,
    exercises,
    initialShowSolutions,
    isArabicDoc,
    coverHeaderHtml,
    runningHeaderHtml,
    flowItemsHtml: flowBlocksHtml.join('\n'),
    dpTitleStudent,
    dpTitleCorrige,
  };
}

export async function generateDevoirPrimeHTML(lesson, options = {}) {
  const fontOrigin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const {
    meta,
    exercises,
    initialShowSolutions,
    isArabicDoc,
    coverHeaderHtml,
    runningHeaderHtml,
    flowItemsHtml,
    dpTitleStudent,
    dpTitleCorrige,
  } = await buildDevoirPrimeBookEntry(lesson, options);
  const initialDocTitle = initialShowSolutions ? dpTitleCorrige : dpTitleStudent;
  const persistTotalPoints = (exercises || []).reduce((acc, ex) => {
    const qSum = (ex.questions || []).filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
    return acc + (qSum > 0 ? qSum : parseNumericPoints(ex.points));
  }, 0) || 20;
  const persistPayloadJson = JSON.stringify({
    lessonId: lesson?.id || '',
    apiOrigin: fontOrigin,
    meta,
    exercises,
    totalPoints: Number(persistTotalPoints.toFixed(2)),
  }).replace(/<\/script>/gi, '<\\/script>');

  return `<!DOCTYPE html>
<html lang="${isArabicDoc ? 'ar' : 'fr'}" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(initialDocTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400&family=Kalam:wght@400;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script>
  <style>
    @font-face {
      font-family: 'UKIJ Merdane';
      src: local('UKIJ Merdane'), local('UKIJMerdane'), url('${fontOrigin}/fonts/UKIJMerdaneRegular.ttf') format('truetype');
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }
    @font-face {
      font-family: 'UKIJMerdaneRegular';
      src: local('UKIJ Merdane'), local('UKIJMerdane'), url('${fontOrigin}/fonts/UKIJMerdaneRegular.ttf') format('truetype');
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }
    @page {
      size: A4 portrait;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      font-family: 'STIX Two Text', 'Times New Roman', 'Tajawal', serif;
      color: #000;
      font-size: 13.5px;
      line-height: 1.45;
    }

    /* Floating Print Toolbar (Screen only) */
    .dp-toolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #0f172a;
      color: #f8fafc;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      font-family: 'Tajawal', sans-serif;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
    }
    .dp-toolbar-left {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 800;
      font-size: 15px;
    }
    .dp-badge {
      background: linear-gradient(135deg, #f59e0b, #d97706);
      color: #fff;
      padding: 3px 10px;
      border-radius: 99px;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.4px;
    }
    .dp-toolbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .dp-btn {
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.08);
      color: #fff;
      padding: 7px 14px;
      border-radius: 8px;
      cursor: pointer;
      font-family: 'Tajawal', sans-serif;
      font-weight: 700;
      font-size: 13px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s ease;
    }
    .dp-btn:hover { background: rgba(255, 255, 255, 0.18); }
    .dp-btn-active {
      background: #0284c7;
      border-color: #38bdf8;
    }
    .dp-btn-print {
      background: linear-gradient(135deg, #10b981, #059669);
      border-color: #34d399;
    }

    /* A4 Sheet Container */
    #dp-pages-root {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
      padding: 20px 0 40px;
    }

    .dp-sheet {
      width: 210mm;
      height: 297mm;
      background: #ffffff;
      padding: 10mm 12mm 10mm 12mm;
      box-shadow: 0 6px 28px rgba(15, 23, 42, 0.18);
      display: flex;
      flex-direction: column;
      position: relative;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .dp-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }

    .dp-sheet-body {
      display: block;
      width: 100%;
    }

    ${DP_SHARED_BOOK_CSS}

    /* KaTeX Root & Exponent Fixes */
    .katex { font-size: 1.03em !important; }
    .katex-display { margin: 0.25em 0 !important; }

    /* Staging area (hidden after pagination) */
    #dp-staging {
      position: absolute;
      left: -9999px;
      top: 0;
      width: 186mm; /* 210mm - 24mm horizontal padding */
      visibility: hidden;
    }

    /* Per-question writing lines controls (Screen only, hidden on print) */
    .dp-line-controls {
      position: absolute;
      bottom: 5px;
      right: 8px;
      z-index: 10;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(15, 23, 42, 0.86);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 999px;
      padding: 2px 5px;
      font-family: 'Tajawal', sans-serif;
      font-size: 11px;
      font-weight: 700;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.22);
      opacity: 0.42;
      transition: opacity 0.16s ease, transform 0.16s ease;
      user-select: none;
    }
    .dp-q-card:hover .dp-line-controls,
    .dp-line-controls:hover {
      opacity: 1;
    }
    .dp-lc-btn {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: none;
      background: rgba(255, 255, 255, 0.16);
      color: #fff;
      font-size: 14px;
      font-weight: 900;
      line-height: 1;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: background 0.14s ease;
    }
    .dp-lc-btn:hover { background: rgba(255, 255, 255, 0.32); }
    .dp-lc-plus { background: #0284c7; }
    .dp-lc-plus:hover { background: #0ea5e9; }
    .dp-lc-count {
      padding: 0 4px;
      white-space: nowrap;
    }
    .dp-toolbar-lines-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 8px;
      padding: 3px 8px;
      font-size: 12.5px;
      font-weight: 700;
      color: #e2e8f0;
    }
    .dp-toolbar-lines-btn {
      border: 1px solid rgba(255, 255, 255, 0.25);
      background: rgba(255, 255, 255, 0.12);
      color: #fff;
      border-radius: 6px;
      padding: 3px 8px;
      font-family: 'Tajawal', sans-serif;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      transition: background 0.14s ease;
    }
    .dp-toolbar-lines-btn:hover { background: rgba(56, 189, 248, 0.35); }
    .dp-save-status {
      font-family: 'Tajawal', sans-serif;
      font-size: 11.5px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 99px;
      background: rgba(148, 163, 184, 0.16);
      color: #cbd5e1;
      transition: all 0.2s ease;
    }
    .dp-save-status.saving { background: rgba(245, 158, 11, 0.22); color: #fcd34d; }
    .dp-save-status.saved { background: rgba(16, 185, 129, 0.22); color: #6ee7b7; }
    .dp-save-status.warn { background: rgba(239, 68, 68, 0.22); color: #fca5a5; }

    @media print {
      body { background: #fff !important; }
      .dp-toolbar, .no-print, .dp-line-controls { display: none !important; }
      #dp-pages-root { padding: 0 !important; gap: 0 !important; }
      .dp-sheet {
        box-shadow: none !important;
        margin: 0 !important;
        width: 210mm !important;
        height: 297mm !important;
      }
    }
  </style>
</head>
<body class="${initialShowSolutions ? '' : 'hide-solutions'}">
  <div class="dp-toolbar no-print">
    <div class="dp-toolbar-left">
      <span class="dp-badge">DEVOIR PRIME</span>
      <span>${escapeHtml(meta.title)}</span>
    </div>
    <div class="dp-toolbar-actions">
      <div class="dp-toolbar-lines-group" dir="rtl" title="إضافة أو إنقاص سطر للكتابة في جميع الأسئلة دفعة واحدة">
        <span>📏 الأسطر:</span>
        <button type="button" class="dp-toolbar-lines-btn" onclick="adjustAllLines(1)">+ سطر للكل</button>
        <button type="button" class="dp-toolbar-lines-btn" onclick="adjustAllLines(-1)">− سطر للكل</button>
        <span id="dp-save-status" class="dp-save-status" style="display:none;"></span>
      </div>
      <button type="button" id="btn-mode-student" class="dp-btn ${!initialShowSolutions ? 'dp-btn-active' : ''}" onclick="setSolutionsMode(false)">
        📝 نسخة التلميذ (نقط فقط - بدون حل)
      </button>
      <button type="button" id="btn-mode-corrige" class="dp-btn ${initialShowSolutions ? 'dp-btn-active' : ''}" onclick="setSolutionsMode(true)">
        ✅ نسخة التصحيح (بالحل المختصر)
      </button>
      <button type="button" class="dp-btn dp-btn-print" onclick="window.print()">
        🖨️ طباعة / حفظ PDF
      </button>
    </div>
  </div>

  <!-- Hidden Templates -->
  <template id="tpl-cover-header">${coverHeaderHtml}</template>
  <template id="tpl-running-header">${runningHeaderHtml}</template>

  <!-- Hidden Staging Container for Accurate DOM Height Measurement -->
  <div id="dp-staging">
    ${flowItemsHtml}
  </div>

  <!-- Paginated A4 Sheets Root -->
  <div id="dp-pages-root"></div>

  <script>
    function renderAllMath(container) {
      if (typeof renderMathInElement === 'function') {
        renderMathInElement(container, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\\\(', right: '\\\\)', display: false },
            { left: '\\\\[', right: '\\\\]', display: true }
          ],
          throwOnError: false,
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
        });
      }
    }

    function paginateDocument() {
      var root = document.getElementById('dp-pages-root');
      var staging = document.getElementById('dp-staging');
      var coverTpl = document.getElementById('tpl-cover-header');
      var runningTpl = document.getElementById('tpl-running-header');

      // Move any items currently in pages back to staging to re-measure cleanly
      var existingItems = root.querySelectorAll('.dp-flow-item');
      if (existingItems.length > 0) {
        existingItems.forEach(function(el) { staging.appendChild(el); });
      }
      root.innerHTML = '';

      var items = Array.from(staging.querySelectorAll(':scope > .dp-flow-item'));
      if (items.length === 0) return;

      // Measure A4 inner height in px accurately (297mm - 20mm vertical padding = 277mm)
      var probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;left:-9999px;height:277mm;width:10px;';
      document.body.appendChild(probe);
      var maxSheetInnerHeight = probe.offsetHeight;
      document.body.removeChild(probe);

      function getFullHeight(el) {
        if (!el) return 0;
        var cs = window.getComputedStyle(el);
        return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      }

      function getActualUsedHeight(sheet, body) {
        var header = sheet.firstElementChild;
        var headerH = (header && header !== body) ? getFullHeight(header) : 0;
        var bodyH = 0;
        Array.from(body.children).forEach(function(ch) {
          bodyH += getFullHeight(ch);
        });
        return headerH + bodyH;
      }

      // Pre-measure every flow item's exact height while in staging (same 186mm width as sheet body)
      var itemHeights = items.map(function(el) { return getFullHeight(el); });

      function createSheet(pageIndex) {
        var sheet = document.createElement('section');
        sheet.className = 'dp-sheet';
        if (pageIndex === 1) {
          sheet.appendChild(coverTpl.content.cloneNode(true));
        } else {
          sheet.appendChild(runningTpl.content.cloneNode(true));
        }
        var body = document.createElement('div');
        body.className = 'dp-sheet-body';
        sheet.appendChild(body);
        root.appendChild(sheet);
        return { sheet: sheet, body: body };
      }

      var pageNum = 1;
      var current = createSheet(pageNum);

      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var keepWithNext = item.getAttribute('data-keep-with-next') === 'true';

        // Append and measure true used height (never inflated by flex: 1)
        current.body.appendChild(item);

        var usedH = getActualUsedHeight(current.sheet, current.body);
        var overflow = usedH > maxSheetInnerHeight - 2 || current.sheet.scrollHeight > current.sheet.clientHeight + 2;

        // If this is an exercise heading or stem, verify it fits together with the next question card
        // (and any chained keep-with-next stem directly following an exercise heading)
        if (!overflow && keepWithNext && i + 1 < items.length) {
          var lookaheadH = 0;
          var j = i + 1;
          while (j < items.length) {
            lookaheadH += itemHeights[j] || 120;
            if (items[j].getAttribute('data-keep-with-next') !== 'true') {
              break;
            }
            j++;
          }
          if (usedH + lookaheadH > maxSheetInnerHeight - 2) {
            overflow = true;
          }
        }

        if (overflow && current.body.children.length > 1) {
          // Move item cleanly to a fresh next page
          pageNum += 1;
          current = createSheet(pageNum);
          current.body.appendChild(item);
        }
      }

      // Stamp exact page numbers X / N across all sheets
      var sheets = root.querySelectorAll('.dp-sheet');
      var total = sheets.length;
      sheets.forEach(function(sh, idx) {
        sh.querySelectorAll('.dp-page-num').forEach(function(el) { el.textContent = String(idx + 1); });
        sh.querySelectorAll('.dp-total-pages').forEach(function(el) { el.textContent = String(total); });
      });
    }

    var _dpMinLines = ${MIN_DP_LINES};
    var _dpMaxLines = ${MAX_DP_LINES};
    var _dpCtx = ${persistPayloadJson};
    var _dpPendingUpdates = {};
    var _dpSaveTimer = null;

    function setDpSaveBadge(state, text) {
      var el = document.getElementById('dp-save-status');
      if (!el) return;
      el.style.display = text ? 'inline-block' : 'none';
      el.className = 'dp-save-status' + (state ? ' ' + state : '');
      el.textContent = text || '';
    }

    function updateLocalCacheAndOpener() {
      if (!_dpCtx || !_dpCtx.lessonId) return;
      try {
        var key = 'gamaco_devoir_prime_cache_v1';
        var raw = localStorage.getItem(key);
        var cache = raw ? (JSON.parse(raw) || {}) : {};
        cache[_dpCtx.lessonId] = {
          id: 'dp-' + _dpCtx.lessonId,
          lesson_id: _dpCtx.lessonId,
          title: (_dpCtx.meta && _dpCtx.meta.title) || '',
          level: (_dpCtx.meta && _dpCtx.meta.level) || '',
          meta: _dpCtx.meta || {},
          exercises: _dpCtx.exercises || [],
          total_points: _dpCtx.totalPoints || 20,
          updated_at: new Date().toISOString(),
        };
        localStorage.setItem(key, JSON.stringify(cache));
      } catch (_) {}

      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({
            type: 'DEVOIR_PRIME_SYNC',
            lessonId: _dpCtx.lessonId,
            meta: _dpCtx.meta,
            exercises: _dpCtx.exercises,
            totalPoints: _dpCtx.totalPoints,
          }, _dpCtx.apiOrigin || '*');
        }
      } catch (_) {}
    }

    function flushLinePersistence(useKeepalive) {
      if (_dpSaveTimer) {
        clearTimeout(_dpSaveTimer);
        _dpSaveTimer = null;
      }
      var keys = Object.keys(_dpPendingUpdates);
      if (keys.length === 0 || !_dpCtx || !_dpCtx.lessonId) return Promise.resolve();

      var updates = keys.map(function(k) { return _dpPendingUpdates[k]; });
      _dpPendingUpdates = {};
      updateLocalCacheAndOpener();

      var origin = _dpCtx.apiOrigin || (window.location.origin && window.location.origin.indexOf('http') === 0 ? window.location.origin : '');
      if (!origin) {
        setDpSaveBadge('saved', '💾 محفوظ محلياً');
        return Promise.resolve();
      }

      var token = '';
      try {
        token = localStorage.getItem('auth_token') || localStorage.getItem('gamaco_auth_token') || '';
      } catch (_) {}
      var headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = 'Bearer ' + token;

      var endpoint = origin + '/api/devoir-prime/' + encodeURIComponent(_dpCtx.lessonId);
      setDpSaveBadge('saving', '⏳ جاري الحفظ...');

      return fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: headers,
        keepalive: Boolean(useKeepalive),
        body: JSON.stringify({
          lineUpdates: updates,
          meta: _dpCtx.meta,
          total_points: _dpCtx.totalPoints,
        }),
      }).then(function(res) {
        if (res.status === 404 && !useKeepalive) {
          // Brand-new sheet not yet created in tbl_devoir_prime: initialize full record cleanly
          return fetch(endpoint, {
            method: 'POST',
            credentials: 'include',
            headers: headers,
            body: JSON.stringify({
              id: 'dp-' + _dpCtx.lessonId,
              lesson_id: _dpCtx.lessonId,
              title: (_dpCtx.meta && _dpCtx.meta.title) || '',
              level: (_dpCtx.meta && _dpCtx.meta.level) || '',
              meta: _dpCtx.meta || {},
              exercises: _dpCtx.exercises || [],
              total_points: _dpCtx.totalPoints || 20,
            }),
          });
        }
        return res;
      }).then(function(res) {
        if (res && res.ok) {
          setDpSaveBadge('saved', '✅ تم الحفظ في القاعدة');
        } else if (res && (res.status === 401 || res.status === 403)) {
          setDpSaveBadge('warn', '⚠️ سجل الدخول كأستاذ للحفظ في القاعدة');
        } else {
          setDpSaveBadge('warn', '⚠️ تعذر المزامنة (محفوظ محلياً)');
        }
      }).catch(function() {
        setDpSaveBadge('warn', '⚠️ محفوظ محلياً فقط');
      });
    }

    function scheduleLinePersistence() {
      if (!_dpCtx || !_dpCtx.lessonId) return;
      setDpSaveBadge('saving', '⏳ جاري الحفظ...');
      if (_dpSaveTimer) clearTimeout(_dpSaveTimer);
      _dpSaveTimer = setTimeout(function() {
        flushLinePersistence(false);
      }, 380);
    }

    function applyLinesToZone(zone, nextCount) {
      if (!zone) return;
      var clamped = Math.max(_dpMinLines, Math.min(_dpMaxLines, Number(nextCount) || 5));
      zone.setAttribute('data-lines', String(clamped));
      zone.style.minHeight = (clamped * 29 + 14) + 'px';

      var bg = zone.querySelector('.dp-dotted-lines-bg');
      if (bg) {
        var html = '';
        for (var i = 0; i < clamped; i++) {
          html += '<div class="dp-dotted-line"></div>';
        }
        bg.innerHTML = html;
      }

      var numEl = zone.querySelector('.dp-lc-num');
      if (numEl) numEl.textContent = String(clamped);

      var exIdx = parseInt(zone.getAttribute('data-ex-idx') || '-1', 10);
      var qIdx = parseInt(zone.getAttribute('data-q-idx') || '-1', 10);
      var qId = zone.getAttribute('data-q-id') || '';
      if (!isNaN(exIdx) && exIdx >= 0 && !isNaN(qIdx) && qIdx >= 0 && _dpCtx && Array.isArray(_dpCtx.exercises)) {
        var ex = _dpCtx.exercises[exIdx];
        if (ex && Array.isArray(ex.questions) && ex.questions[qIdx]) {
          ex.questions[qIdx].linesCount = clamped;
          ex.questions[qIdx]._linesManuallySet = true;
        }
        _dpPendingUpdates[exIdx + '_' + qIdx] = { eIdx: exIdx, qIdx: qIdx, qId: qId, linesCount: clamped };
      }
    }

    function adjustQuestionLines(btnEl, delta) {
      var zone = btnEl && btnEl.closest ? btnEl.closest('.dp-answer-zone') : null;
      if (!zone) return;
      var current = parseInt(zone.getAttribute('data-lines') || '5', 10);
      var next = Math.max(_dpMinLines, Math.min(_dpMaxLines, current + delta));
      if (next === current) return;
      var prevScrollY = window.scrollY;
      applyLinesToZone(zone, next);
      paginateDocument();
      window.scrollTo(0, prevScrollY);
      scheduleLinePersistence();
    }

    function adjustAllLines(delta) {
      var prevScrollY = window.scrollY;
      var zones = document.querySelectorAll('.dp-answer-zone');
      var changed = false;
      zones.forEach(function(zone) {
        var current = parseInt(zone.getAttribute('data-lines') || '5', 10);
        var next = Math.max(_dpMinLines, Math.min(_dpMaxLines, current + delta));
        if (next !== current) changed = true;
        applyLinesToZone(zone, next);
      });
      paginateDocument();
      window.scrollTo(0, prevScrollY);
      if (changed) scheduleLinePersistence();
    }

    window.addEventListener('beforeunload', function() {
      if (Object.keys(_dpPendingUpdates).length > 0) {
        flushLinePersistence(true);
      }
    });
    window.addEventListener('beforeprint', function() {
      if (Object.keys(_dpPendingUpdates).length > 0) {
        flushLinePersistence(false);
      }
    });

    var _dpTitleStudent = ${JSON.stringify(dpTitleStudent).replace(/<\/script>/gi, '<\\/script>')};
    var _dpTitleCorrige = ${JSON.stringify(dpTitleCorrige).replace(/<\/script>/gi, '<\\/script>')};
    function setSolutionsMode(show) {
      if (show) {
        document.body.classList.remove('hide-solutions');
      } else {
        document.body.classList.add('hide-solutions');
      }
      document.title = show ? _dpTitleCorrige : _dpTitleStudent;
      var btnS = document.getElementById('btn-mode-student');
      var btnC = document.getElementById('btn-mode-corrige');
      if (btnS) btnS.classList.toggle('dp-btn-active', !show);
      if (btnC) btnC.classList.toggle('dp-btn-active', show);
      setTimeout(paginateDocument, 30);
    }

    window.addEventListener('load', function() {
      var staging = document.getElementById('dp-staging');
      renderAllMath(staging);
      var fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
      fontsReady.then(function() {
        setTimeout(function() {
          paginateDocument();
          ${options.autoPrint ? 'setTimeout(function(){ window.print(); }, 350);' : ''}
        }, 180);
      });
    });
  </script>
</body>
</html>`;
}

/**
 * Opens the DEVOIR PRIME A4 print preview window (student dotted-only copy OR concise solution copy),
 * hydrating the freshest saved sheet (linesCount + solutions) from MySQL when not overridden.
 */
export async function openDevoirPrimePrintWindow(lesson, options = {}) {
  let finalOptions = options;
  if (!options.exercisesOverride && lesson?.id) {
    try {
      const savedSheet = await getDevoirPrimeSheet(lesson.id);
      if (savedSheet && Array.isArray(savedSheet.exercises) && savedSheet.exercises.length > 0) {
        const savedTs = savedSheet.updated_at ? new Date(savedSheet.updated_at).getTime() : 0;
        const lessonTs = new Date(lesson.updatedAt || lesson.updated_at || 0).getTime();
        const hadNoSavedExs = !Array.isArray(lesson?.content?.devoir_prime_exercises) || lesson.content.devoir_prime_exercises.length === 0;
        if (hadNoSavedExs || savedTs >= lessonTs) {
          finalOptions = {
            ...options,
            metaOverride: options.metaOverride || savedSheet.meta || undefined,
            exercisesOverride: savedSheet.exercises,
          };
        }
      }
    } catch (_) {}
  }

  const html = await generateDevoirPrimeHTML(lesson, finalOptions);
  openHtmlPrintWindow(html, {
    features: 'width=1020,height=900',
    fallbackAlert: "Veuillez autoriser les fenêtres pop-up pour afficher l'aperçu d'impression DEVOIR PRIME.",
  });
}
