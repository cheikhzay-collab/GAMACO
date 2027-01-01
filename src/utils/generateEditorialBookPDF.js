// src/utils/generateEditorialBookPDF.js
// Générateur PDF de qualité maison d'édition pour :
//  1) Un article éditorial individuel (avec métadonnées, citations vérifiées et bibliographie)
//  2) Un Livre complet assemblé par Parties/Abwab & Chapitres, Couverture 5 thèmes (avant + dos),
//     Dédicace, Préface, Sommaire complet, Intercalaires d'Abwab, Bibliographie consolidée & Biographie.

import katex from 'katex';
import { openHtmlPrintWindow, buildPdfDocumentTitle } from './levelHelpers.js';
import { getCoverTheme, getRegisterMeta, formatReferenceCitation } from '../services/editorialStudioService.js';

const esc = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function renderInlineFormatting(raw) {
  let s = esc(raw);
  // Display math $$...$$
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    try {
      const clean = math.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return `<div class="ed-math-block">${katex.renderToString(clean.trim(), { displayMode: true, throwOnError: false, strict: 'ignore' })}</div>`;
    } catch {
      return `<code>${math}</code>`;
    }
  });
  // Inline math $...$
  s = s.replace(/\$([^$\n]+?)\$/g, (_, math) => {
    try {
      const clean = math.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return katex.renderToString(clean.trim(), { displayMode: false, throwOnError: false, strict: 'ignore' });
    } catch {
      return `<code>${math}</code>`;
    }
  });
  // Citations [1], [2] styled as crisp superscript badges
  s = s.replace(/\[(\d{1,2})\]/g, '<sup class="ed-cite">[$1]</sup>');
  // Bold & italic
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  return s;
}

/**
 * Convertit un corps d'article Markdown/LaTeX en HTML éditorial de livre/revue.
 */
export function renderEditorialBodyHtml(rawContent = '') {
  const lines = String(rawContent || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let paraBuf = [];
  let listBuf = [];
  let quoteBuf = [];

  const flushPara = () => {
    if (paraBuf.length === 0) return;
    out.push(`<p class="ed-para">${renderInlineFormatting(paraBuf.join(' '))}</p>`);
    paraBuf = [];
  };
  const flushList = () => {
    if (listBuf.length === 0) return;
    out.push(`<ul class="ed-list">${listBuf.map((li) => `<li>${renderInlineFormatting(li)}</li>`).join('')}</ul>`);
    listBuf = [];
  };
  const flushQuote = () => {
    if (quoteBuf.length === 0) return;
    out.push(`<blockquote class="ed-quote">${renderInlineFormatting(quoteBuf.join('<br/>'))}</blockquote>`);
    quoteBuf = [];
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      flushPara();
      flushList();
      flushQuote();
      continue;
    }
    if (/^###\s+/.test(t)) {
      flushPara(); flushList(); flushQuote();
      out.push(`<h4 class="ed-h4">${renderInlineFormatting(t.replace(/^###\s+/, ''))}</h4>`);
      continue;
    }
    if (/^##\s+/.test(t)) {
      flushPara(); flushList(); flushQuote();
      out.push(`<h3 class="ed-h3">${renderInlineFormatting(t.replace(/^##\s+/, ''))}</h3>`);
      continue;
    }
    if (/^#\s+/.test(t)) {
      flushPara(); flushList(); flushQuote();
      out.push(`<h2 class="ed-h2">${renderInlineFormatting(t.replace(/^#\s+/, ''))}</h2>`);
      continue;
    }
    if (/^>\s?/.test(t)) {
      flushPara(); flushList();
      quoteBuf.push(t.replace(/^>\s?/, ''));
      continue;
    }
    if (/^[-•*]\s+/.test(t)) {
      flushPara(); flushQuote();
      listBuf.push(t.replace(/^[-•*]\s+/, ''));
      continue;
    }
    flushList();
    flushQuote();
    paraBuf.push(t);
  }
  flushPara();
  flushList();
  flushQuote();
  return out.join('\n');
}

const SHARED_EDITORIAL_CSS = `
  @page {
    size: A4;
    margin: 18mm 17mm 19mm 17mm;
    @bottom-center {
      content: counter(page);
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
      font-size: 8.5pt;
      color: #64748b;
    }
  }
  @page :first {
    margin: 0;
    @bottom-center { content: none; }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    color: #1e293b;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body[dir="rtl"] {
    font-family: 'Amiri', 'Cairo', Georgia, serif;
    font-size: 12pt;
    line-height: 1.92;
  }
  body[dir="ltr"] {
    font-family: 'Crimson Pro', 'Plus Jakarta Sans', Georgia, serif;
    font-size: 11.4pt;
    line-height: 1.72;
  }
  .ed-para {
    margin: 0 0 0.78em;
    text-align: justify;
    text-justify: inter-word;
  }
  .ed-h2, .ed-h3, .ed-h4 {
    font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
    color: #0f172a;
    break-after: avoid;
    page-break-after: avoid;
  }
  .ed-h2 { font-size: 14.5pt; margin: 1.2em 0 0.45em; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 4px; }
  .ed-h3 { font-size: 12.6pt; margin: 1.15em 0 0.4em; color: #1e3a8a; }
  .ed-h4 { font-size: 11pt; margin: 0.9em 0 0.3em; color: #334155; }
  .ed-list { margin: 0.3em 0 0.85em; padding-inline-start: 1.5em; }
  .ed-list li { margin-bottom: 0.32em; }
  .ed-quote {
    margin: 1em 0;
    padding: 0.75em 1.15em;
    border-inline-start: 4px solid #6366f1;
    background: #f8fafc;
    border-radius: 6px;
    font-style: italic;
    color: #334155;
    break-inside: avoid;
  }
  .ed-cite {
    color: #4f46e5;
    font-family: 'Plus Jakarta Sans', sans-serif;
    font-weight: 800;
    font-size: 0.72em;
    padding: 0 1px;
  }
  .ed-math-block { margin: 0.7em 0; text-align: center; }
  .ed-biblio {
    margin-top: 1.6em;
    padding-top: 0.9em;
    border-top: 1.5px solid #cbd5e1;
    break-inside: avoid;
  }
  .ed-biblio h3 {
    font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
    font-size: 11.5pt;
    margin: 0 0 0.55em;
    color: #0f172a;
  }
  .ed-biblio ol {
    margin: 0;
    padding-inline-start: 1.35em;
    font-size: 9.2pt;
    line-height: 1.6;
    color: #334155;
  }
  .ed-biblio li { margin-bottom: 0.35em; word-break: break-word; }
`;

/**
 * 1) Génère le HTML imprimable d'un article éditorial individuel.
 */
export function generateSingleArticlePDFHtml(article, options = {}) {
  const lang = article?.language || 'ar';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const reg = getRegisterMeta(article?.register || 'eloquent');
  const author = article?.author || options.profName || (lang === 'ar' ? 'الكاتب' : 'Auteur');
  const refs = Array.isArray(article?.references) ? article.references : [];
  const docTitle = buildPdfDocumentTitle({
    level: lang === 'ar' ? 'مقال' : 'Article',
    docType: lang === 'ar' ? reg.labelAr : reg.labelFr,
    title: article?.title || 'Article',
    isArabic: lang === 'ar',
  });

  const refsHtml = refs.length > 0
    ? `<section class="ed-biblio">
        <h3>${lang === 'ar' ? 'المراجع والمصادر المعتمدة' : 'Références & Sources'}</h3>
        <ol>${refs.map((r) => `<li>${esc(formatReferenceCitation(r))}</li>`).join('')}</ol>
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>${esc(docTitle)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=Cairo:wght@600;700;800;900&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>
    ${SHARED_EDITORIAL_CSS}
    @page :first { margin: 18mm 17mm 19mm 17mm; }
    .art-masthead {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .art-kicker {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 8.8pt;
      font-weight: 800;
      color: ${reg.color};
      letter-spacing: 0.04em;
      margin-bottom: 6px;
    }
    .art-title {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 21pt;
      font-weight: 900;
      line-height: 1.3;
      margin: 0 0 8px;
      color: #0f172a;
    }
    .art-thesis {
      font-size: 11pt;
      color: #475569;
      margin: 0 0 10px;
      font-style: italic;
    }
    .art-meta {
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 8.8pt;
      color: #64748b;
      font-weight: 700;
    }
  </style>
</head>
<body dir="${dir}">
  <header class="art-masthead">
    <div class="art-kicker">${reg.icon} ${esc(lang === 'ar' ? reg.labelAr : reg.labelFr)}</div>
    <h1 class="art-title">${esc(article?.title || 'Sans titre')}</h1>
    ${article?.thesis ? `<p class="art-thesis">${esc(article.thesis)}</p>` : ''}
    <div class="art-meta">
      <span>${lang === 'ar' ? 'بقلم' : 'Par'} : ${esc(author)}</span>
      <span>${new Date(article?.updatedAt || Date.now()).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
    </div>
  </header>
  <main>
    ${renderEditorialBodyHtml(article?.content || '')}
    ${refsHtml}
  </main>
</body>
</html>`;
}

/**
 * 2) Génère le HTML imprimable d'un LIVRE COMPLET (Couverture + Dédicace + Préface + Sommaire + Abwab/Chapitres + Bibliographie + 4ème de couverture).
 */
export function generateEditorialBookPDFHtml(book, articlesMap = {}, options = {}) {
  const lang = book?.language || 'ar';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const isAr = lang === 'ar';
  const theme = getCoverTheme(book?.coverTheme || 'royal_classic');
  const title = book?.title || (isAr ? 'كتاب مقالات مختارة' : 'Recueil d’Essais');
  const subtitle = book?.subtitle || '';
  const author = book?.author || options.profName || (isAr ? 'المؤلف' : 'Auteur');
  const publisher = book?.publisher || "Éditions L'CONQ";
  const year = book?.year || String(new Date().getFullYear());
  const dedication = (book?.dedication || '').trim();
  const preface = (book?.preface || '').trim();
  const conclusion = (book?.conclusion || '').trim();
  const backBlurb = (book?.backBlurb || '').trim();
  const coverImage = (book?.coverImage || '').trim();

  const parts = Array.isArray(book?.parts) ? book.parts : [];
  const allRefs = [];
  const seenRefKeys = new Set();
  const collectRef = (r) => {
    const key = String(r?.doi || r?.url || r?.title || '').toLowerCase().trim();
    if (!key || seenRefKeys.has(key)) return;
    seenRefKeys.add(key);
    allRefs.push(r);
  };

  let chapterCounter = 0;
  const resolvedParts = parts.map((part, pIdx) => {
    const chapters = (part.articleIds || [])
      .map((aid) => articlesMap[aid])
      .filter(Boolean)
      .map((art) => {
        chapterCounter += 1;
        (art.references || []).forEach(collectRef);
        return { ...art, chapterNumber: chapterCounter };
      });
    return { ...part, partNumber: pIdx + 1, chapters };
  }).filter((p) => p.chapters.length > 0 || (p.title || '').trim());

  const tocHtml = resolvedParts
    .map(
      (part) => `
      <div class="toc-part">
        <div class="toc-part-head">
          <span class="toc-part-num">${isAr ? `الباب ${part.partNumber}` : `Partie ${part.partNumber}`}</span>
          <span class="toc-part-title">${esc(part.title || (isAr ? `الباب ${part.partNumber}` : `Partie ${part.partNumber}`))}</span>
        </div>
        <ol class="toc-chapters">
          ${part.chapters
            .map(
              (ch) => `
            <li>
              <span class="toc-ch-num">${isAr ? `الفصل ${ch.chapterNumber} :` : `Chapitre ${ch.chapterNumber} —`}</span>
              <span class="toc-ch-title">${esc(ch.title || 'Sans titre')}</span>
            </li>`
            )
            .join('')}
        </ol>
      </div>`
    )
    .join('');

  const partsAndChaptersHtml = resolvedParts
    .map(
      (part) => `
      <section class="part-divider">
        <div class="part-divider-box">
          <div class="part-kicker">${isAr ? `الباب ${part.partNumber}` : `PARTIE ${part.partNumber}`}</div>
          <h2 class="part-title">${esc(part.title || '')}</h2>
          ${part.intro ? `<p class="part-intro">${esc(part.intro)}</p>` : ''}
        </div>
      </section>
      ${part.chapters
        .map((ch) => {
          const chRefs = Array.isArray(ch.references) ? ch.references : [];
          return `
            <article class="book-chapter">
              <header class="chapter-header">
                <div class="chapter-kicker">${isAr ? `الفصل ${ch.chapterNumber}` : `CHAPITRE ${ch.chapterNumber}`} · ${esc(part.title || '')}</div>
                <h1 class="chapter-title">${esc(ch.title || '')}</h1>
                ${ch.thesis ? `<p class="chapter-lead">${esc(ch.thesis)}</p>` : ''}
              </header>
              <div class="chapter-body">
                ${renderEditorialBodyHtml(ch.content || '')}
              </div>
              ${
                chRefs.length > 0
                  ? `<footer class="ed-biblio">
                      <h3>${isAr ? 'مراجع هذا الفصل' : 'Références du chapitre'}</h3>
                      <ol>${chRefs.map((r) => `<li>${esc(formatReferenceCitation(r))}</li>`).join('')}</ol>
                    </footer>`
                  : ''
              }
            </article>`;
        })
        .join('')}`
    )
    .join('');

  const docTitle = buildPdfDocumentTitle({
    level: isAr ? 'كتاب' : 'Livre',
    docType: author,
    title,
    isArabic: isAr,
    fallbackTitle: 'Livre',
  });

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>${esc(docTitle)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=Cairo:wght@600;700;800;900&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>
    ${SHARED_EDITORIAL_CSS}
    .book-cover {
      width: 210mm;
      min-height: 296mm;
      background: ${theme.bg};
      color: ${theme.text};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 20mm 18mm;
      position: relative;
      page-break-after: always;
      overflow: hidden;
    }
    .cover-frame {
      border: 1.5px solid ${theme.frame};
      border-radius: 14px;
      padding: 22mm 16mm;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
      position: relative;
      z-index: 2;
    }
    .cover-author-top {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 13pt;
      font-weight: 800;
      color: ${theme.accent};
      letter-spacing: 0.06em;
    }
    .cover-center {
      margin: auto 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .cover-ornament {
      width: 64px;
      height: 3px;
      background: ${theme.accent};
      border-radius: 99px;
    }
    .cover-title {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 30pt;
      font-weight: 900;
      line-height: 1.28;
      margin: 0;
      color: ${theme.text};
    }
    .cover-subtitle {
      font-size: 13.5pt;
      color: ${theme.sub};
      margin: 0;
      max-width: 145mm;
    }
    .cover-art-img {
      max-width: 105mm;
      max-height: 75mm;
      object-fit: cover;
      border-radius: 10px;
      border: 2px solid ${theme.frame};
      margin-top: 8px;
    }
    .cover-bottom {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 10pt;
      color: ${theme.sub};
      font-weight: 700;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .front-page {
      page-break-after: always;
      min-height: 235mm;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    .dedication-box {
      max-width: 130mm;
      margin: auto;
      text-align: center;
      font-style: italic;
      font-size: 13pt;
      color: #334155;
      padding: 16mm 10mm;
      border-top: 1px solid #cbd5e1;
      border-bottom: 1px solid #cbd5e1;
    }
    .front-heading {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 18pt;
      font-weight: 900;
      color: #0f172a;
      border-bottom: 2px solid ${theme.accent};
      padding-bottom: 8px;
      margin: 0 0 16px;
    }
    .toc-page { page-break-after: always; }
    .toc-part { margin-bottom: 14px; break-inside: avoid; }
    .toc-part-head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      padding: 6px 10px;
      background: #f8fafc;
      border-inline-start: 4px solid ${theme.accent};
      border-radius: 6px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-weight: 800;
      color: #0f172a;
    }
    .toc-part-num { font-size: 9pt; color: ${theme.accent}; text-transform: uppercase; }
    .toc-part-title { font-size: 11.5pt; }
    .toc-chapters {
      list-style: none;
      margin: 6px 0 0;
      padding-inline-start: 18px;
    }
    .toc-chapters li {
      padding: 4px 0;
      border-bottom: 1px dotted #e2e8f0;
      font-size: 10.5pt;
    }
    .toc-ch-num { font-weight: 700; color: #475569; margin-inline-end: 6px; }
    .part-divider {
      page-break-before: always;
      page-break-after: always;
      min-height: 235mm;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .part-divider-box {
      padding: 18mm 14mm;
      border-top: 2px solid ${theme.accent};
      border-bottom: 2px solid ${theme.accent};
      max-width: 145mm;
    }
    .part-kicker {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 10.5pt;
      font-weight: 800;
      color: ${theme.accent};
      letter-spacing: 0.1em;
      margin-bottom: 10px;
    }
    .part-title {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 24pt;
      font-weight: 900;
      margin: 0 0 10px;
      color: #0f172a;
    }
    .part-intro { font-size: 11.5pt; color: #475569; margin: 0; font-style: italic; }
    .book-chapter { page-break-before: always; }
    .chapter-header {
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1.5px solid #e2e8f0;
    }
    .chapter-kicker {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 8.8pt;
      font-weight: 800;
      color: #6366f1;
      margin-bottom: 4px;
    }
    .chapter-title {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 19pt;
      font-weight: 900;
      line-height: 1.3;
      margin: 0 0 6px;
      color: #0f172a;
    }
    .chapter-lead { font-size: 10.8pt; color: #475569; font-style: italic; margin: 0; }
    .back-cover {
      page-break-before: always;
      min-height: 235mm;
      background: ${theme.bg};
      color: ${theme.text};
      border-radius: 14px;
      padding: 24mm 18mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .back-blurb {
      max-width: 140mm;
      margin: auto;
      font-size: 12pt;
      line-height: 1.85;
      color: ${theme.text};
    }
  </style>
</head>
<body dir="${dir}">
  <!-- 1. Front Cover -->
  <section class="book-cover">
    <div class="cover-frame">
      <div class="cover-author-top">${esc(author)}</div>
      <div class="cover-center">
        <div class="cover-ornament"></div>
        <h1 class="cover-title">${esc(title)}</h1>
        ${subtitle ? `<p class="cover-subtitle">${esc(subtitle)}</p>` : ''}
        ${coverImage ? `<img src="${esc(coverImage)}" alt="Couverture" class="cover-art-img" />` : ''}
        <div class="cover-ornament"></div>
      </div>
      <div class="cover-bottom">
        <div>${esc(publisher)}</div>
        <div>${esc(year)}</div>
      </div>
    </div>
  </section>

  <!-- 2. Dedication (optional) -->
  ${
    dedication
      ? `<section class="front-page">
          <div class="dedication-box">
            <div style="font-weight:800;margin-bottom:8px;font-style:normal;color:#0f172a;">${isAr ? 'إهداء' : 'Dédicace'}</div>
            <div>${renderInlineFormatting(dedication).replace(/\n/g, '<br/>')}</div>
          </div>
        </section>`
      : ''
  }

  <!-- 3. Table of Contents -->
  <section class="toc-page">
    <h2 class="front-heading">${isAr ? 'فهرس الكتاب' : 'Table des matières'}</h2>
    ${tocHtml}
  </section>

  <!-- 4. Preface (optional) -->
  ${
    preface
      ? `<section class="front-page" style="justify-content:flex-start;">
          <h2 class="front-heading">${isAr ? 'تصدير ومقدمة' : 'Préface'}</h2>
          <div>${renderEditorialBodyHtml(preface)}</div>
        </section>`
      : ''
  }

  <!-- 5. Parts & Chapters -->
  ${partsAndChaptersHtml}

  <!-- 6. Conclusion (optional) -->
  ${
    conclusion
      ? `<section class="book-chapter">
          <h2 class="front-heading">${isAr ? 'خاتمة الكتاب' : 'Conclusion'}</h2>
          <div>${renderEditorialBodyHtml(conclusion)}</div>
        </section>`
      : ''
  }

  <!-- 7. Consolidated Bibliography (all verified real references across chapters) -->
  ${
    allRefs.length > 0
      ? `<section class="book-chapter">
          <h2 class="front-heading">${isAr ? 'ثبت المصادر والمراجع' : 'Bibliographie générale'}</h2>
          <div class="ed-biblio" style="margin-top:0;border-top:none;padding-top:0;">
            <ol>${allRefs.map((r) => `<li>${esc(formatReferenceCitation(r))}</li>`).join('')}</ol>
          </div>
        </section>`
      : ''
  }

  <!-- 8. Back Cover -->
  ${
    backBlurb
      ? `<section class="back-cover">
          <div style="font-family:'Cairo','Plus Jakarta Sans',sans-serif;font-weight:800;color:${theme.accent};font-size:11pt;">
            ${esc(title)}
          </div>
          <div class="back-blurb">${renderEditorialBodyHtml(backBlurb)}</div>
          <div style="font-family:'Cairo','Plus Jakarta Sans',sans-serif;font-size:9.5pt;color:${theme.sub};">
            ${esc(author)} · ${esc(publisher)} · ${esc(year)}
          </div>
        </section>`
      : ''
  }
</body>
</html>`;
}

export function openSingleArticlePrintWindow(article, options = {}) {
  openHtmlPrintWindow(generateSingleArticlePDFHtml(article, options), { autoPrint: true });
}

export function openEditorialBookPrintWindow(book, articlesMap, options = {}) {
  openHtmlPrintWindow(generateEditorialBookPDFHtml(book, articlesMap, options), { autoPrint: true });
}
