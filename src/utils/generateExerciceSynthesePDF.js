// src/utils/generateExerciceSynthesePDF.js
// Dedicated Luxury 1-Exercise-Per-Sheet Handwritten-Style HTML & PDF Print Generator
// for "EXERCICE DE SYNTHÈSE" (Page 1: Énoncé manuscrit grand format + Page 2: Corrigé détaillé séparé).

import katex from 'katex';
import katexCss from './katexInlineCss.js';
import QRCode from 'qrcode';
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
  SYNTHESE_HANDWRITING_FONTS,
  SYNTHESE_HANDWRITTEN_MATH_CSS,
  getSyntheseHwFontStack,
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

const KATEX_OPTIONS = {
  strict: 'ignore',
  throwOnError: false,
  trust: false,
};

function renderInlineKatex(latex) {
  try {
    const repaired = repairMathExpression(latex);
    return `<span class="es-math-inline">${katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: false })}</span>`;
  } catch {
    return `<span style="font-style:italic;opacity:0.75">${esc(latex)}</span>`;
  }
}

function renderBlockKatex(latex) {
  try {
    const repaired = repairMathExpression(latex);
    return `<div class="es-math-block">${katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: true })}</div>`;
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
  const widthPct = Math.min(100, Math.max(25, Number(fig.width_pct) || 75));
  const cap = fig.caption || fig.alt || '';
  const showCap = cap && !/^(figure(\s*g[ée]om[ée]trique)?|illustration|image|photo|شكل(\s*هندسي)?)$/i.test(cap.trim());
  return `<div class="es-fig-box" style="text-align:${esc(align)};"><div style="display:inline-block;max-width:${widthPct}%;"><img src="${esc(src)}" alt="${esc(cap || 'Figure')}" />${showCap ? `<div class="es-fig-cap">${esc(cap)}</div>` : ''}</div></div>`;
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

function renderSyntheseBodyHTML(rawText, { isArabic = false, isCorrection = false, figMap = null, renderedUrls = null } = {}) {
  if (!rawText) return '';
  const normalized = normalizeMathEnvironments(
    String(rawText).replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  );

  // Clean literal \n outside math blocks safely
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
      htmlOut.push('<div class="es-spacer"></div>');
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
        <div class="es-table-wrap">
          <table class="es-table">
            <thead><tr>${headers.map((h) => `<th>${renderInlineContent(h)}</th>`).join('')}</tr></thead>
            <tbody>${bodyRows.map((row) => `<tr>${row.map((cell) => `<td>${renderInlineContent(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
      `);
      continue;
    }

    // Image shorthand
    if (trimmed.startsWith('img:')) {
      const url = trimmed.slice(4).trim();
      htmlOut.push(`<div class="es-fig-box"><img src="${esc(url)}" alt="Illustration" /></div>`);
      i++;
      continue;
    }

    // Partie I / Partie II / Part heading
    const partieMatch = trimmed.match(/^(?:\*\*)?\s*(Partie\s+[IVX0-9]+|الجزء\s+[\u0600-\u06FF0-9]+)\s*(?:[:\-–—]\s*(.*))?(?:\*\*)?$/i);
    if (partieMatch) {
      const pLabel = partieMatch[1].replace(/\*\*/g, '').trim();
      const pSub = (partieMatch[2] || '').replace(/\*\*/g, '').trim();
      htmlOut.push(
        `<div class="es-partie-hdr ${isCorrection ? 'es-partie-corr' : ''}"><span>${esc(pLabel)}</span>${pSub ? ` — ${renderInlineContent(pSub)}` : ''}</div>`
      );
      i++;
      continue;
    }

    // Headings # .. ###
    if (/^#{1,4}\s+/.test(trimmed)) {
      const hText = trimmed.replace(/^#{1,4}\s+/, '');
      htmlOut.push(`<div class="es-sub-hdr">${renderInlineContent(hText)}</div>`);
      i++;
      continue;
    }

    // Callout lines (Réponse / Astuce / Méthode / Conclusion)
    const calloutMatch = trimmed.match(/^(?:\*\*)?(R[ée]ponse|Conclusion|Astuce|Remarque|M[ée]thode|الجواب|النتيجة|ملاحظة)\s*:?\s*(?:\*\*)?(.*)$/i);
    if (calloutMatch && isCorrection) {
      const lbl = calloutMatch[1];
      const rest = calloutMatch[2].replace(/^\*\*/, '').trim();
      htmlOut.push(
        `<div class="es-callout-corr"><strong>${esc(lbl)} :</strong> ${renderInlineContent(rest)}</div>`
      );
      i++;
      continue;
    }

    // Top-level numbered question: 1) or 1.
    const numMatch = trimmed.match(/^(?:\*\*)?(\d+)\s*[.)]\s*(?:\*\*)?(.*)$/);
    if (numMatch) {
      const num = numMatch[1];
      const rest = fixStrayNumberedBold(trimmed, numMatch[2]);
      htmlOut.push(`
        <div class="es-q-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="es-q-num ${isCorrection ? 'es-q-num-corr' : ''}">${esc(num)}</span>
          <div class="es-q-body">${renderInlineContent(rest, figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    // Sub-question a) b) c) or i) ii)
    const subMatch = trimmed.match(/^(?:\*\*)?([a-e]|i{1,3}|iv)\s*[.)]\s*(?:\*\*)?(.*)$/i);
    if (subMatch && trimmed.length < 400) {
      const letter = subMatch[1];
      const rest = fixStrayNumberedBold(trimmed, subMatch[2]);
      htmlOut.push(`
        <div class="es-subq-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="es-subq-letter ${isCorrection ? 'es-subq-letter-corr' : ''}">${esc(letter)})</span>
          <div class="es-subq-body">${renderInlineContent(rest, figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    // Bullet - or •
    if (/^[-•*]\s+/.test(trimmed) && !trimmed.startsWith('**')) {
      const rest = trimmed.replace(/^[-•*]\s+/, '');
      htmlOut.push(`
        <div class="es-bullet-row" ${isArabic ? 'dir="rtl"' : ''}>
          <span class="es-bullet-dot ${isCorrection ? 'es-bullet-dot-corr' : ''}">•</span>
          <div class="es-bullet-body">${renderInlineContent(rest, figMap, renderedUrls)}</div>
        </div>
      `);
      i++;
      continue;
    }

    // Bare single-line LaTeX
    if (trimmed.startsWith('\\') && !trimmed.includes('$')) {
      htmlOut.push(renderBlockKatex(trimmed));
      i++;
      continue;
    }

    // Regular paragraph line
    htmlOut.push(`<div class="es-para-line">${renderInlineContent(trimmed, figMap, renderedUrls)}</div>`);
    i++;
  }

  return htmlOut.join('');
}

/**
 * Builds the full printable HTML document for an EXERCICE DE SYNTHÈSE.
 * Page 1 (per exercise): Dedicated 1-exercise handwritten Énoncé sheet with signature masthead.
 * Page 2 (per exercise, when solutions enabled): Dedicated Emerald/Teal Corrigé sheet.
 */
export async function generateExerciceSyntheseHTML(lesson, options = {}) {
  const header = lesson?.content?.header || {};
  const sections = lesson?.content?.sections || lesson?.sections || [];

  const title = header.fiche_title || lesson?.title || 'Exercice de Synthèse';
  const rawLevel = lesson?.level || header.level || '';
  const normLevel = normalizeLevel(rawLevel);
  const teacher =
    options.teacher ||
    lesson?.teacher ||
    header.teacher ||
    (typeof window !== 'undefined' && window.localStorage?.getItem('profName')) ||
    '';
  const phone =
    options.phone ||
    lesson?.phone ||
    header.phone ||
    (typeof window !== 'undefined' && window.localStorage?.getItem('profPhone')) ||
    '';
  const academicYear =
    options.academicYear ||
    header.academic_year ||
    (typeof window !== 'undefined' &&
      (window.localStorage?.getItem('profAcademicYear') ||
        window.localStorage?.getItem('academicYear'))) ||
    '2026/2027';

  const isArabic =
    lesson?.content?.metadata?.language === 'ar' ||
    HAS_ARABIC_RE.test(title) ||
    sections.some((s) => HAS_ARABIC_RE.test(`${s?.title || ''} ${s?.content || ''}`));

  const levelLabel = getLevelDisplayName(normLevel, isArabic) || rawLevel || (isArabic ? 'ثانوي تأهيلي' : 'Lycée Qualifiant');

  const exerciseSections = sections.filter((s) => s && (s.type === 'exercise' || buildUnifiedSectionText(s).trim() !== ''));
  const targetSections = exerciseSections.length > 0 ? exerciseSections : sections.slice(0, 1);

  const hasAnySolution = targetSections.some((s) => s?.solution && String(s.solution).trim().length > 0);
  const showSolutions = options.showSolutions !== undefined ? Boolean(options.showSolutions) : hasAnySolution;
  const handwrittenMath = options.handwrittenMath !== undefined ? Boolean(options.handwrittenMath) : true;
  const defaultFontName = options.handwritingFont && SYNTHESE_HANDWRITING_FONTS[options.handwritingFont]
    ? options.handwritingFont
    : 'Patrick Hand';
  const defaultFontPt = Number(options.fontSizePt) || 14;
  const baseFicheRaw = String(
    options.ficheNumber ??
      header.fiche_number ??
      lesson?.chapterNumber ??
      lesson?.chapter_number ??
      header.chapter_number ??
      '01'
  ).trim() || '01';
  const baseFicheDisplay = /^\d+$/.test(baseFicheRaw) ? baseFicheRaw.padStart(2, '0') : baseFicheRaw;
  const mathFontStack = getSyntheseHwFontStack(defaultFontName, isArabic);
  const mathScale = defaultFontName === 'Caveat' && !isArabic ? '1.14em' : '1.04em';

  const cleanPhone = String(phone || '').replace(/[^\d]/g, '');
  const qrUrlTarget = cleanPhone
    ? `https://wa.me/${cleanPhone.startsWith('0') ? `212${cleanPhone.slice(1)}` : cleanPhone}?text=${encodeURIComponent(isArabic ? `السلام عليكم أستاذ، أريد تصحيح التمرين التوليفي: ${title}` : `Bonjour Professeur, je souhaite consulter le corrigé de l'Exercice de Synthèse : ${title}`)}`
    : `https://lconq.ma`;

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(qrUrlTarget, {
      width: 140,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  } catch {
    qrDataUrl = '';
  }

  const docTitle = buildPdfDocumentTitle({
    level: normLevel,
    title,
    docType: isArabic ? 'تمرين توليفي' : 'Exercice de Synthèse',
    isArabic,
    fallbackLevel: isArabic ? 'ثانوي' : 'Lycée',
  });

  const sheetsHtml = targetSections
    .map((sec, idx) => {
      const statementText = buildUnifiedSectionText(sec) || sec?.content || '';
      const secTitle = sec?.title && sec.title !== title ? sec.title : '';
      const points = sec?.points || '';
      const numBadge = resolveSyntheseFicheBadge(
        baseFicheRaw,
        idx,
        sec?.fiche_number || sec?.exercise_number
      );
      const figMap = buildSyntheseFigureMap(sec, sections, lesson);
      const renderedUrls = new Set();
      const allFigs = collectSectionAllImages(sec);
      const {
        cleanedText,
        topFigs,
        sideRightFigs,
        sideLeftFigs,
        bottomFigs,
      } = partitionTextAndFiguresByPosition(statementText, figMap, allFigs, sec?.image || '', renderedUrls);

      const statementBodyHtml = renderSyntheseBodyHTML(cleanedText, {
        isArabic,
        isCorrection: false,
        figMap,
        renderedUrls,
      });

      const topFigsHtml = (topFigs || []).map((f) => renderFigureHTML(f)).join('');
      const sideFigs = [...(sideRightFigs || []), ...(sideLeftFigs || [])];
      const sideFigsHtml = sideFigs.map((f) => renderFigureHTML(f)).join('');
      const extraBottomFigs = (bottomFigs || []).filter((f) => {
        const u = getImageItemUrl(f);
        if (!u || renderedUrls.has(u)) return false;
        renderedUrls.add(u);
        return true;
      });
      const imagesHtml = extraBottomFigs.map((f) => renderFigureHTML(f)).join('');

      let mainCanvasHtml = `${topFigsHtml}${statementBodyHtml}${imagesHtml}`;
      if (sideFigs.length > 0) {
        const sidePct = resolveSideFigureWidthPct(sideFigs[0]?.width_pct);
        const sideLeft = sideLeftFigs.length > 0;
        mainCanvasHtml = `${topFigsHtml}<div style="display:flex;flex-direction:${sideLeft ? 'row-reverse' : 'row'};gap:12px;align-items:flex-start;"><div style="flex:1;min-width:0;">${statementBodyHtml}</div><div style="width:${sidePct}%;flex-shrink:0;">${sideFigsHtml}</div></div>${imagesHtml}`;
      }

      const enoncePage = `
      <section class="es-sheet es-sheet-enonce ${idx > 0 ? 'es-page-break' : ''}">
        <div class="es-margin-rule" aria-hidden="true"></div>
        <header class="es-masthead">
          <div class="es-mast-left">
            <div class="es-brand-chip">L'CONQ <span>·</span> ${isArabic ? 'الرياضيات' : 'MATHÉMATIQUES'}</div>
            ${teacher ? `<div class="es-meta-line"><b>${isArabic ? 'الأستاذ' : 'Pr.'}</b> ${esc(teacher)}</div>` : ''}
            <div class="es-meta-line"><b>${isArabic ? 'السنة' : 'A.S.'}</b> ${esc(academicYear)}</div>
          </div>

          <div class="es-mast-center">
            <div class="es-kicker-pill">✍️ ${isArabic ? 'تمرين توليفي شامل' : 'EXERCICE DE SYNTHÈSE'}</div>
            <h1 class="es-doc-title">${esc(title)}</h1>
            <div class="es-sub-pills">
              <span class="es-level-pill">${esc(levelLabel)}</span>
              ${points ? `<span class="es-pts-pill">⚖️ ${esc(points)}</span>` : ''}
              ${sec?.bloom_level ? `<span class="es-bloom-pill">🎯 ${esc(sec.bloom_level)}</span>` : ''}
            </div>
          </div>

          <div class="es-mast-right">
            <div class="es-num-stamp">
              <span class="es-stamp-top">${isArabic ? 'ورقة' : 'FICHE'}</span>
              <span class="es-stamp-num" data-fiche-idx="${idx}">${esc(numBadge)}</span>
            </div>
            ${qrDataUrl ? `<div class="es-qr-card"><img src="${qrDataUrl}" alt="QR Corrigé" /><span>${isArabic ? 'الحل' : 'CORRIGÉ'}</span></div>` : ''}
          </div>
        </header>

        ${secTitle ? `<div class="es-sec-ribbon"><span>${esc(secTitle)}</span></div>` : ''}

        <div class="es-canvas es-handwriting-body">
          ${mainCanvasHtml}
        </div>

        <footer class="es-sheet-footer">
          <span>${isArabic ? 'تمنياتي لكم بالتوفيق والتميز ✍️' : 'Prenez le temps de bien rédiger chaque étape ✍️'}</span>
          <span>L'CONQ Edition · ${esc(levelLabel)}</span>
        </footer>
      </section>`;

      const solText = String(sec?.solution || '').trim();
      const corrigePage = solText
        ? `
      <section class="es-sheet es-sheet-corrige es-page-break">
        <div class="es-margin-rule es-margin-rule-corr" aria-hidden="true"></div>
        <header class="es-masthead es-masthead-corr">
          <div class="es-mast-left">
            <div class="es-brand-chip es-brand-chip-corr">✓ ${isArabic ? 'ورقة التصحيح' : 'CORRIGÉ OFFICIEL'}</div>
            ${teacher ? `<div class="es-meta-line"><b>${isArabic ? 'الأستاذ' : 'Pr.'}</b> ${esc(teacher)}</div>` : ''}
            <div class="es-meta-line"><b>${isArabic ? 'السنة' : 'A.S.'}</b> ${esc(academicYear)}</div>
          </div>

          <div class="es-mast-center">
            <div class="es-kicker-pill es-kicker-corr">✓ ${isArabic ? 'الحل المفصل — التمرين التوليفي' : 'CORRIGÉ DÉTAILLÉ — SYNTHÈSE'}</div>
            <h2 class="es-doc-title es-doc-title-corr">${esc(title)}</h2>
            <div class="es-sub-pills">
              <span class="es-level-pill es-level-pill-corr">${esc(levelLabel)}</span>
              ${points ? `<span class="es-pts-pill">${esc(points)}</span>` : ''}
            </div>
          </div>

          <div class="es-mast-right">
            <div class="es-num-stamp es-num-stamp-corr">
              <span class="es-stamp-top">${isArabic ? 'تصحيح' : 'SOL.'}</span>
              <span class="es-stamp-num" data-fiche-idx="${idx}">${esc(numBadge)}</span>
            </div>
          </div>
        </header>

        ${secTitle ? `<div class="es-sec-ribbon es-sec-ribbon-corr"><span>${isArabic ? 'حل :' : 'Solution :'} ${esc(secTitle)}</span></div>` : ''}

        <div class="es-canvas es-handwriting-body es-canvas-corr">
          ${renderSyntheseBodyHTML(solText, { isArabic, isCorrection: true, figMap, renderedUrls: new Set() })}
        </div>

        <footer class="es-sheet-footer es-footer-corr">
          <span>${isArabic ? 'منهجية مصححة وفق التوجيهات الرسمية' : 'Rédaction rigoureuse conforme au Programme Marocain'}</span>
          <span class="es-corr-footer-num" data-fiche-idx="${idx}">L'CONQ Edition · Corrigé ${esc(numBadge)}</span>
        </footer>
      </section>`
        : '';

      return enoncePage + corrigePage;
    })
    .join('\n');

  const bodyFont = isArabic
    ? "'Aref Ruqaa', 'Cairo', serif"
    : SYNTHESE_HANDWRITING_FONTS[defaultFontName];

  return `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'fr'}" dir="${isArabic ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8">
<title>${esc(docTitle)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Aref+Ruqaa:wght@400;700&family=Cairo:wght@500;700;800&family=Caveat:wght@500;700&family=Inter:wght@500;600;700;800;900&family=Kalam:wght@400;700&family=Patrick+Hand&display=swap" rel="stylesheet">
<style>${katexCss}</style>
<style>
  @page {
    size: A4 portrait;
    margin: 0;
  }

  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  :root {
    --es-hw-font: ${mathFontStack};
    --es-hw-math-scale: ${mathScale};
  }

  body {
    margin: 0;
    padding: 0;
    background: #e2e8f0;
    color: #1e293b;
    font-family: ${bodyFont};
  }

  @media screen {
    body {
      padding: 62px 16px 36px;
    }
  }

  /* ── Toolbar ── */
  .es-print-bar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 9999;
    background: linear-gradient(135deg, #0f172a, #1e293b);
    color: #fff;
    padding: 8px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    font-family: 'Inter', sans-serif;
    font-size: 9pt;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.2);
  }
  .es-bar-left { display: flex; align-items: center; gap: 10px; }
  .es-bar-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .es-ctrl-group {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
    padding: 2px 5px;
    border-radius: 99px;
  }
  .es-btn-sm {
    background: transparent;
    border: none;
    color: rgba(255, 255, 255, 0.8);
    font-size: 7.8pt;
    font-weight: 700;
    padding: 4px 9px;
    border-radius: 99px;
    cursor: pointer;
    font-family: inherit;
  }
  .es-btn-sm.active {
    background: #0284c7;
    color: #fff;
  }
  .es-select {
    background: #0f172a;
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 99px;
    padding: 4px 10px;
    font-size: 7.8pt;
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
  }
  .es-print-btn {
    background: linear-gradient(135deg, #0284c7, #2563eb);
    color: #fff;
    border: none;
    border-radius: 99px;
    padding: 6px 16px;
    font-weight: 800;
    font-size: 8.5pt;
    cursor: pointer;
    font-family: inherit;
  }

  /* ── Sheet Container (True A4 210x297 proportions, zero outer border gap on print) ── */
  .es-sheet {
    position: relative;
    width: 210mm;
    max-width: 100%;
    min-height: 297mm;
    margin: 0 auto 18px;
    background-color: #fffefb;
    background-image: linear-gradient(to bottom, transparent 26px, rgba(148, 163, 184, 0.12) 27px);
    background-size: 100% 27px;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 9mm 11mm 9mm 17mm;
    display: flex;
    flex-direction: column;
    box-shadow: 0 10px 35px rgba(15, 23, 42, 0.1);
    overflow: hidden;
  }
  html[dir="rtl"] .es-sheet {
    padding: 9mm 17mm 9mm 11mm;
  }

  /* Notebook double margin vertical rule */
  .es-margin-rule {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 11.5mm;
    width: 3px;
    border-left: 1px solid rgba(225, 29, 72, 0.25);
    border-right: 1px solid rgba(225, 29, 72, 0.15);
    pointer-events: none;
  }
  .es-margin-rule-corr {
    border-left-color: rgba(5, 150, 105, 0.3);
    border-right-color: rgba(5, 150, 105, 0.18);
  }
  html[dir="rtl"] .es-margin-rule {
    left: auto;
    right: 11.5mm;
  }

  /* ── Signature Masthead Header ── */
  .es-masthead {
    display: grid;
    grid-template-columns: 1.05fr 1.85fr auto;
    align-items: center;
    gap: 10px;
    background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 55%, #eef2ff 100%);
    border: 1.5px solid #1e3a8a;
    border-top: 4px solid #1d4ed8;
    border-radius: 10px;
    padding: 9px 12px;
    margin-bottom: 12px;
    box-shadow: 0 3px 10px rgba(30, 58, 138, 0.08);
  }
  .es-masthead-corr {
    background: linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 60%, #e6fffa 100%);
    border-color: #047857;
    border-top-color: #059669;
    box-shadow: 0 3px 10px rgba(4, 120, 87, 0.08);
  }

  .es-mast-left {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-family: 'Inter', sans-serif;
  }
  .es-brand-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: fit-content;
    background: #1e3a8a;
    color: #fff;
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 7pt;
    font-weight: 900;
    letter-spacing: 0.08em;
  }
  .es-brand-chip-corr {
    background: #047857;
  }
  .es-meta-line {
    font-size: 7.8pt;
    color: #334155;
    font-weight: 600;
  }
  .es-meta-line b {
    color: #0f172a;
  }

  .es-mast-center {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  .es-kicker-pill {
    font-family: 'Inter', sans-serif;
    font-size: 7.2pt;
    font-weight: 900;
    letter-spacing: 0.11em;
    color: #1d4ed8;
    background: #ffffff;
    border: 1px solid #93c5fd;
    padding: 2px 11px;
    border-radius: 99px;
  }
  .es-kicker-corr {
    color: #047857;
    border-color: #6ee7b7;
  }
  .es-doc-title {
    margin: 0;
    font-size: 16pt;
    font-weight: 700;
    color: #0f172a;
    line-height: 1.15;
  }
  .es-doc-title-corr {
    font-size: 14.5pt;
    color: #064e3b;
  }
  .es-sub-pills {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 5px;
    font-family: 'Inter', sans-serif;
  }
  .es-level-pill {
    font-size: 7.2pt;
    font-weight: 800;
    color: #1e3a8a;
    background: rgba(30, 58, 138, 0.08);
    padding: 2px 8px;
    border-radius: 99px;
  }
  .es-level-pill-corr {
    color: #065f46;
    background: rgba(5, 150, 105, 0.12);
  }
  .es-pts-pill {
    font-size: 7.2pt;
    font-weight: 800;
    color: #9a3412;
    background: #ffedd5;
    border: 1px solid #fdba74;
    padding: 2px 8px;
    border-radius: 99px;
  }
  .es-bloom-pill {
    font-size: 7pt;
    font-weight: 800;
    color: #6b21a8;
    background: #f3e8ff;
    padding: 2px 8px;
    border-radius: 99px;
  }

  .es-mast-right {
    display: flex;
    align-items: center;
    gap: 7px;
    font-family: 'Inter', sans-serif;
  }
  .es-num-stamp {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 48px;
    border-radius: 9px;
    background: linear-gradient(155deg, #1e3a8a, #2563eb);
    color: #fff;
    box-shadow: 0 3px 8px rgba(37, 99, 235, 0.25);
  }
  .es-num-stamp-corr {
    background: linear-gradient(155deg, #065f46, #059669);
    box-shadow: 0 3px 8px rgba(5, 150, 105, 0.25);
  }
  .es-stamp-top { font-size: 5.5pt; font-weight: 800; letter-spacing: 0.08em; opacity: 0.85; }
  .es-stamp-num { font-size: 13pt; font-weight: 900; line-height: 1; }

  .es-qr-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    border-radius: 7px;
    padding: 3px;
  }
  .es-qr-card img { width: 38px; height: 38px; display: block; }
  .es-qr-card span { font-size: 5.2pt; font-weight: 900; color: #1e3a8a; letter-spacing: 0.06em; margin-top: 1px; }

  .es-sec-ribbon {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 2px 0 10px;
    padding: 4px 12px;
    border-radius: 8px;
    background: rgba(37, 99, 235, 0.06);
    border-left: 3.5px solid #1d4ed8;
    font-size: 12pt;
    font-weight: 700;
    color: #1e3a8a;
  }
  .es-sec-ribbon-corr {
    background: rgba(5, 150, 105, 0.07);
    border-left-color: #059669;
    color: #065f46;
  }
  html[dir="rtl"] .es-sec-ribbon {
    border-left: none;
    border-right: 3.5px solid #1d4ed8;
  }
  html[dir="rtl"] .es-sec-ribbon-corr {
    border-right-color: #059669;
  }

  /* ── Handwritten Exercise Body Canvas ── */
  .es-canvas {
    flex: 1;
    font-size: ${defaultFontPt}pt;
    line-height: 1.68;
    color: #1e293b;
  }

  .es-spacer { height: 5px; }
  .es-para-line { margin-bottom: 4px; }

  .es-partie-hdr {
    display: inline-block;
    margin: 8px 0 5px;
    padding: 2px 12px;
    border-radius: 7px;
    background: rgba(30, 58, 138, 0.08);
    border-bottom: 2px solid #1d4ed8;
    color: #1e3a8a;
    font-weight: 700;
    font-size: 1.05em;
    break-after: avoid;
  }
  .es-partie-corr {
    background: rgba(5, 150, 105, 0.09);
    border-bottom-color: #059669;
    color: #065f46;
  }
  .es-sub-hdr {
    font-weight: 700;
    font-size: 1.08em;
    color: #005086;
    margin: 8px 0 4px;
    border-bottom: 1px dashed rgba(0, 80, 134, 0.28);
    padding-bottom: 2px;
  }

  .es-q-row {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    margin: 5px 0;
    break-inside: avoid;
  }
  .es-q-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    padding: 0 6px;
    border-radius: 7px;
    background: #eff6ff;
    border: 1.5px solid #2563eb;
    color: #1d4ed8;
    font-family: 'Inter', sans-serif;
    font-weight: 900;
    font-size: 0.76em;
    margin-top: 3px;
    flex-shrink: 0;
  }
  .es-q-num-corr {
    background: #ecfdf5;
    border-color: #059669;
    color: #047857;
  }
  .es-q-body, .es-subq-body, .es-bullet-body { flex: 1; min-width: 0; }

  .es-subq-row {
    display: flex;
    align-items: flex-start;
    gap: 7px;
    margin: 4px 0 4px 18px;
  }
  html[dir="rtl"] .es-subq-row {
    margin: 4px 18px 4px 0;
  }
  .es-subq-letter {
    font-family: 'Inter', sans-serif;
    font-weight: 800;
    font-size: 0.84em;
    color: #1d4ed8;
    min-width: 22px;
    margin-top: 2px;
    flex-shrink: 0;
  }
  .es-subq-letter-corr { color: #047857; }

  .es-bullet-row {
    display: flex;
    align-items: flex-start;
    gap: 7px;
    margin: 4px 0 4px 10px;
  }
  .es-bullet-dot {
    color: #1d4ed8;
    font-weight: 900;
    flex-shrink: 0;
  }
  .es-bullet-dot-corr { color: #059669; }

  .es-callout-corr {
    margin: 7px 0;
    padding: 6px 12px;
    border-radius: 8px;
    background: rgba(16, 185, 129, 0.08);
    border-left: 3.5px solid #059669;
    color: #064e3b;
  }
  html[dir="rtl"] .es-callout-corr {
    border-left: none;
    border-right: 3.5px solid #059669;
  }

  .es-table-wrap { margin: 8px 0; overflow-x: auto; }
  .es-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9em;
    background: #fff;
  }
  .es-table th, .es-table td {
    border: 1px solid #cbd5e1;
    padding: 5px 8px;
    text-align: center;
  }
  .es-table th {
    background: #f1f5f9;
    color: #1e3a8a;
    font-weight: 700;
  }

  .es-fig-box {
    text-align: center;
    margin: 10px 0;
  }
  .es-fig-box img {
    max-width: 100%;
    max-height: 220px;
    border-radius: 8px;
    border: 1px solid #cbd5e1;
    background: #fff;
    padding: 4px;
  }
  .es-fig-cap {
    font-size: 0.78em;
    color: #64748b;
    margin-top: 3px;
  }

  /* ── KaTeX Integration inside Handwriting Sheet ── */
  .es-math-inline .katex {
    font-size: 0.96em !important;
    color: #0f172a;
    font-weight: normal !important;
  }
  .es-math-block {
    margin: 6px 0;
    text-align: center;
  }
  .es-math-block .katex-display {
    margin: 4px 0 !important;
  }
  .katex, .katex * { box-sizing: content-box !important; }
  .katex .mathbf, .katex .mathbf * { font-weight: bold !important; }

  ${SYNTHESE_HANDWRITTEN_MATH_CSS}

  /* ── Footer ── */
  .es-sheet-footer {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px dashed rgba(30, 58, 138, 0.25);
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: 'Inter', sans-serif;
    font-size: 7.4pt;
    font-weight: 700;
    color: #64748b;
  }
  .es-footer-corr {
    border-top-color: rgba(5, 150, 105, 0.3);
    color: #047857;
  }

  body.es-hide-solutions .es-sheet-corrige {
    display: none !important;
  }

  @media print {
    html, body {
      width: 100% !important;
      background: #fffefb !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    .es-print-bar { display: none !important; }
    .es-sheet {
      width: 100% !important;
      max-width: none !important;
      min-height: 297mm !important;
      margin: 0 !important;
      padding: 9mm 11mm 8mm 17mm !important;
      border: none !important;
      border-radius: 0 !important;
      box-shadow: none !important;
    }
    html[dir="rtl"] .es-sheet {
      padding: 9mm 17mm 8mm 11mm !important;
    }
    .es-page-break {
      page-break-before: always !important;
      break-before: page !important;
    }
  }
</style>
</head>
<body class="${[
  showSolutions ? '' : 'es-hide-solutions',
  handwrittenMath ? 'es-handwriting-math' : '',
].filter(Boolean).join(' ')}">
  <div class="es-print-bar">
    <div class="es-bar-left">
      <strong>✍️ EXERCICE DE SYNTHÈSE</strong>
      <span style="opacity:0.75;font-size:8pt;">${esc(title)}</span>
    </div>
    <div class="es-bar-right">
      ${!isArabic ? `
      <select id="esFontSel" class="es-select" onchange="setEsFont(this.value)" title="Style d'écriture manuscrite">
        <option value="Patrick Hand" ${defaultFontName === 'Patrick Hand' ? 'selected' : ''}>✍️ Patrick Hand</option>
        <option value="Kalam" ${defaultFontName === 'Kalam' ? 'selected' : ''}>🖊️ Kalam</option>
        <option value="Caveat" ${defaultFontName === 'Caveat' ? 'selected' : ''}>🖋️ Caveat</option>
        <option value="Architects Daughter" ${defaultFontName === 'Architects Daughter' ? 'selected' : ''}>📐 Architects Daughter</option>
      </select>` : ''}
      <button id="esBtnHwMath" class="es-btn-sm ${handwrittenMath ? 'active' : ''}" onclick="toggleEsHwMath()" style="border:1px solid rgba(255,255,255,0.22);">∑ ${isArabic ? 'رموز يدوية' : 'Maths manuscrites'}</button>
      ${hasAnySolution ? `
      <div class="es-ctrl-group">
        <button id="esBtnWithSol" class="es-btn-sm ${showSolutions ? 'active' : ''}" onclick="setEsSol(true)">✓ Avec Corrigé</button>
        <button id="esBtnNoSol" class="es-btn-sm ${!showSolutions ? 'active' : ''}" onclick="setEsSol(false)">📄 Énoncé seul</button>
      </div>` : ''}
      <div class="es-ctrl-group">
        <span style="font-size:7.2pt;font-weight:800;opacity:0.8;padding:0 4px;">${isArabic ? 'ورقة N°' : 'FICHE N°'}</span>
        <button class="es-btn-sm" onclick="stepEsFiche(-1)">−</button>
        <input id="esFicheInp" type="text" value="${esc(baseFicheDisplay)}" maxlength="6" oninput="applyEsFicheNum(this.value)" style="width:36px;text-align:center;background:transparent;border:none;color:#38bdf8;font-weight:900;font-size:8pt;outline:none;font-family:inherit;" />
        <button class="es-btn-sm" onclick="stepEsFiche(1)">+</button>
      </div>
      <div class="es-ctrl-group">
        <button class="es-btn-sm" onclick="adjEsSize(-0.5)">A−</button>
        <span id="esSizeLbl" style="font-size:7.6pt;font-weight:800;padding:0 5px;">${defaultFontPt}pt</span>
        <button class="es-btn-sm" onclick="adjEsSize(0.5)">A+</button>
      </div>
      <button class="es-print-btn" onclick="window.print()">⚡ Imprimer PDF</button>
    </div>
  </div>

  ${sheetsHtml}

  <script>
    var _esSize = ${defaultFontPt};
    var _fonts = ${JSON.stringify(SYNTHESE_HANDWRITING_FONTS)};
    var _isArabic = ${isArabic ? 'true' : 'false'};
    function setEsFont(name) {
      if (_fonts[name]) {
        document.body.style.fontFamily = _fonts[name];
        if (!_isArabic) {
          document.documentElement.style.setProperty('--es-hw-font', _fonts[name]);
          document.documentElement.style.setProperty('--es-hw-math-scale', name === 'Caveat' ? '1.14em' : '1.04em');
        }
      }
    }
    function toggleEsHwMath() {
      var on = document.body.classList.toggle('es-handwriting-math');
      var btn = document.getElementById('esBtnHwMath');
      if (btn) btn.classList.toggle('active', on);
    }
    function setEsSol(show) {
      document.body.classList.toggle('es-hide-solutions', !show);
      var b1 = document.getElementById('esBtnWithSol');
      var b2 = document.getElementById('esBtnNoSol');
      if (b1) b1.classList.toggle('active', show);
      if (b2) b2.classList.toggle('active', !show);
    }
    function adjEsSize(delta) {
      _esSize = Math.min(18, Math.max(11, _esSize + delta));
      var lbl = document.getElementById('esSizeLbl');
      if (lbl) lbl.textContent = _esSize + 'pt';
      document.querySelectorAll('.es-canvas').forEach(function(el) {
        el.style.fontSize = _esSize + 'pt';
      });
    }
    function applyEsFicheNum(val) {
      var clean = String(val || '').trim();
      var isNum = /^\\d+$/.test(clean);
      document.querySelectorAll('.es-stamp-num[data-fiche-idx]').forEach(function(el) {
        var idx = parseInt(el.getAttribute('data-fiche-idx') || '0', 10) || 0;
        var badge = !clean
          ? String(idx + 1).padStart(2, '0')
          : isNum
            ? String(Math.max(1, parseInt(clean, 10) + idx)).padStart(2, '0')
            : (idx === 0 ? clean : clean + '-' + (idx + 1));
        el.textContent = badge;
      });
      document.querySelectorAll('.es-corr-footer-num[data-fiche-idx]').forEach(function(el) {
        var idx = parseInt(el.getAttribute('data-fiche-idx') || '0', 10) || 0;
        var badge = !clean
          ? String(idx + 1).padStart(2, '0')
          : isNum
            ? String(Math.max(1, parseInt(clean, 10) + idx)).padStart(2, '0')
            : (idx === 0 ? clean : clean + '-' + (idx + 1));
        el.textContent = "L'CONQ Edition · Corrigé " + badge;
      });
    }
    function stepEsFiche(delta) {
      var inp = document.getElementById('esFicheInp');
      if (!inp) return;
      var parsed = parseInt(String(inp.value || '1').replace(/[^\\d]/g, ''), 10);
      var next = Math.max(1, Math.min(999, (isNaN(parsed) ? 1 : parsed) + delta));
      var formatted = String(next).padStart(2, '0');
      inp.value = formatted;
      applyEsFicheNum(formatted);
    }
  </script>
</body>
</html>`;
}

export async function openExerciceSynthesePrintWindow(lesson, options = {}) {
  const html = await generateExerciceSyntheseHTML(lesson, options);
  return openHtmlPrintWindow(html, { documentTitle: lesson?.title || 'Exercice de Synthèse' });
}
