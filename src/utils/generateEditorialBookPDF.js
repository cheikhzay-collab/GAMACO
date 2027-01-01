// src/utils/generateEditorialBookPDF.js
// Générateur PDF de qualité maison d'édition pour :
//  1) Un article éditorial individuel (avec métadonnées, citations vérifiées et bibliographie)
//  2) Un Livre complet assemblé par Parties/Abwab & Chapitres, Couverture 5 thèmes (avant + dos),
//     Dédicace, Préface, Sommaire complet, Intercalaires d'Abwab, Bibliographie consolidée & Biographie.

import katex from 'katex';
import { openHtmlPrintWindow, buildPdfDocumentTitle } from './levelHelpers.js';
import { getCoverTheme, getRegisterMeta, formatReferenceCitation, countArticleWords } from '../services/editorialStudioService.js';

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
 * 1) Génère le HTML imprimable + Studio d'impression interactif d'un article éditorial individuel :
 *    - 4 gabarits presse/revue (Majalla / Journal 2 cols / Académique / Classique ivoire)
 *    - Édition en direct sur la feuille : Titre, Auteur, Qualité/Bio, Date de publication, Revue/Rubrique, Pied de page
 *    - Colonnes (1/2), Police (Amiri / Cairo / Noto Naskh), Taille (A-/A+), Couleur d'accent, Options d'affichage
 *    - Mémorisation des préférences auteur dans localStorage + synchronisation en direct avec le Studio via postMessage.
 */
export function generateSingleArticlePDFHtml(article, options = {}) {
  const lang = article?.language || 'ar';
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const reg = getRegisterMeta(article?.register || 'eloquent');
  const defaultAuthor = (article?.author || options.profName || (isAr ? 'الكاتب' : 'Auteur')).trim();
  const defaultRole = (article?.authorRole || '').trim();
  const defaultPubLabel = (article?.publicationLabel || (isAr ? reg.labelAr : reg.labelFr)).trim();
  const defaultDate = (article?.publishedDate || '').trim() || new Date(article?.updatedAt || Date.now()).toLocaleDateString(
    isAr ? 'ar-MA' : 'fr-FR',
    { year: 'numeric', month: 'long', day: 'numeric' }
  );
  const defaultFooter = (article?.footerNote || (isAr ? 'دار التأليف والمقالات · نسخة للطباعة والنشر' : 'Atelier Éditorial · Édition imprimable')).trim();
  const refs = Array.isArray(article?.references) ? article.references : [];
  const wordCount = countArticleWords(article?.content || '');
  const readMinutes = Math.max(1, Math.round(wordCount / 190));

  const docTitle = buildPdfDocumentTitle({
    level: isAr ? 'مقال' : 'Article',
    docType: defaultPubLabel,
    title: article?.title || 'Article',
    isArabic: isAr,
  });

  const refsHtml = refs.length > 0
    ? `<section class="ed-biblio" id="edBiblioSection">
        <h3>${isAr ? 'المراجع والمصادر المعتمدة' : 'Références & Sources'}</h3>
        <ol>${refs.map((r) => `<li>${esc(formatReferenceCitation(r))}</li>`).join('')}</ol>
      </section>`
    : '';

  const initialState = {
    articleId: article?.id || '',
    lang,
    isAr,
    title: article?.title || (isAr ? 'مقال بدون عنوان' : 'Sans titre'),
    thesis: article?.thesis || '',
    author: defaultAuthor,
    authorRole: defaultRole,
    publishedDate: defaultDate,
    publicationLabel: defaultPubLabel,
    footerNote: defaultFooter,
    template: article?.register === 'journalistic' ? 'newspaper' : article?.register === 'academic' ? 'academic' : 'magazine',
    columns: article?.register === 'journalistic' ? 2 : 1,
    fontFamily: isAr ? 'amiri' : 'crimson',
    fontSizePt: isAr ? 12 : 11.4,
    accent: reg.color || '#1e3a8a',
    showThesis: Boolean(article?.thesis),
    showPubLabel: true,
    showDate: true,
    showReadTime: true,
    showAuthorCard: true,
    ivoryPaper: false,
    marginPreset: 'normal',
    wordCount,
    readMinutes,
  };

  const safeJsonState = JSON.stringify(initialState).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>${esc(docTitle)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=Cairo:wght@500;600;700;800;900&family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400&family=Noto+Naskh+Arabic:wght@400;600;700&family=Plus+Jakarta+Sans:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>
    ${SHARED_EDITORIAL_CSS}
    :root {
      --ed-accent: ${reg.color || '#1e3a8a'};
      --ed-paper-bg: #ffffff;
      --ed-font-size: ${isAr ? '12pt' : '11.4pt'};
      --ed-line-height: ${isAr ? '1.92' : '1.72'};
      --ed-body-font: ${isAr ? "'Amiri', 'Cairo', Georgia, serif" : "'Crimson Pro', 'Plus Jakarta Sans', Georgia, serif"};
    }
    @page {
      size: A4;
      margin: 16mm 16mm 18mm 16mm;
    }
    @page :first {
      margin: 15mm 16mm 18mm 16mm;
    }

    /* ── Screen Preview Studio Desk ── */
    @media screen {
      body {
        background: #e5e7eb;
        padding-bottom: 56px;
      }
      .print-sheet {
        width: 210mm;
        max-width: calc(100vw - 24px);
        min-height: 297mm;
        margin: 22px auto 0;
        padding: 18mm 18mm 20mm;
        background: var(--ed-paper-bg);
        box-shadow: 0 22px 60px -15px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(15, 23, 42, 0.06);
        border-radius: 6px;
        transition: background 0.2s ease;
      }
    }
    @media print {
      .studio-toolbar, .studio-meta-drawer, .studio-toast { display: none !important; }
      body { background: var(--ed-paper-bg) !important; margin: 0 !important; padding: 0 !important; }
      .print-sheet {
        width: 100% !important;
        max-width: none !important;
        min-height: auto !important;
        margin: 0 !important;
        padding: 0 !important;
        box-shadow: none !important;
        border-radius: 0 !important;
        background: var(--ed-paper-bg) !important;
      }
    }

    /* ── Sticky Studio Control Bar (Screen only) ── */
    .studio-toolbar {
      position: sticky;
      top: 0;
      z-index: 900;
      background: rgba(15, 23, 42, 0.96);
      backdrop-filter: blur(10px);
      color: #f8fafc;
      border-bottom: 1px solid rgba(148, 163, 184, 0.24);
      font-family: 'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif;
      box-shadow: 0 8px 28px -8px rgba(15, 23, 42, 0.45);
    }
    .studio-bar-row {
      max-width: 1240px;
      margin: 0 auto;
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .studio-group {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .studio-pill-group {
      display: inline-flex;
      background: rgba(255, 255, 255, 0.08);
      padding: 3px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      gap: 2px;
    }
    .st-btn {
      border: 1px solid transparent;
      background: transparent;
      color: #cbd5e1;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      padding: 5px 10px;
      border-radius: 7px;
      cursor: pointer;
      transition: all 0.14s ease;
      white-space: nowrap;
    }
    .st-btn:hover { background: rgba(255, 255, 255, 0.12); color: #ffffff; }
    .st-btn.active { background: #4f46e5; color: #ffffff; border-color: rgba(165, 180, 252, 0.5); }
    .st-outline {
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.07);
      color: #f1f5f9;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      padding: 6px 11px;
      border-radius: 9px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .st-outline:hover { background: rgba(255, 255, 255, 0.15); }
    .st-outline.active { background: rgba(99, 102, 241, 0.28); border-color: #818cf8; color: #fff; }
    .st-print-cta {
      border: none;
      background: linear-gradient(135deg, #10b981, #059669);
      color: #ffffff;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 800;
      padding: 7px 16px;
      border-radius: 10px;
      cursor: pointer;
      box-shadow: 0 6px 18px -6px rgba(16, 185, 129, 0.65);
    }
    .st-print-cta:hover { filter: brightness(1.06); }
    .st-select {
      background: rgba(255, 255, 255, 0.09);
      color: #f8fafc;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 8px;
      padding: 5px 8px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .st-select option { color: #0f172a; background: #ffffff; }
    .color-dot {
      width: 20px;
      height: 20px;
      border-radius: 99px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      cursor: pointer;
      padding: 0;
    }
    .color-dot.active { border-color: #ffffff; transform: scale(1.18); box-shadow: 0 0 0 2px #4f46e5; }

    /* ── Editable Publishing Metadata Drawer ── */
    .studio-meta-drawer {
      background: #1e293b;
      border-top: 1px solid rgba(148, 163, 184, 0.22);
      padding: 12px 16px 14px;
    }
    .studio-meta-drawer.collapsed { display: none; }
    .meta-grid {
      max-width: 1240px;
      margin: 0 auto;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
      gap: 10px;
    }
    .meta-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .meta-field label {
      font-size: 11px;
      font-weight: 700;
      color: #94a3b8;
    }
    .meta-input {
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.3);
      border-radius: 8px;
      padding: 6px 10px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 12.5px;
      font-weight: 600;
      width: 100%;
    }
    .meta-input:focus { outline: none; border-color: #818cf8; }
    .meta-date-row {
      display: flex;
      gap: 5px;
      align-items: center;
    }
    .meta-date-picker {
      width: 34px;
      min-width: 34px;
      padding: 5px 4px;
      cursor: pointer;
      color-scheme: dark;
    }
    .meta-toggles-row {
      max-width: 1240px;
      margin: 10px auto 0;
      padding-top: 10px;
      border-top: 1px dashed rgba(148, 163, 184, 0.22);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .meta-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 700;
      color: #e2e8f0;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.16);
      padding: 4px 10px;
      border-radius: 99px;
      cursor: pointer;
      user-select: none;
    }
    .meta-chip input { accent-color: #10b981; cursor: pointer; }
    .studio-toast {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 999;
      background: #065f46;
      color: #ecfdf5;
      border: 1px solid #34d399;
      padding: 8px 16px;
      border-radius: 99px;
      font-family: 'Cairo', sans-serif;
      font-size: 12.5px;
      font-weight: 800;
      box-shadow: 0 12px 30px -6px rgba(0, 0, 0, 0.4);
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.22s ease;
    }
    .studio-toast.show { opacity: 1; }

    /* ── Paper Typography & Template Variants ── */
    .print-sheet {
      font-family: var(--ed-body-font);
      font-size: var(--ed-font-size);
      line-height: var(--ed-line-height);
      color: #1e293b;
    }
    .print-sheet .ed-h2,
    .print-sheet .ed-h3 { color: var(--ed-accent); }
    .print-sheet .ed-quote {
      border-inline-start-color: var(--ed-accent);
      background: rgba(15, 23, 42, 0.03);
    }
    .print-sheet .ed-cite { color: var(--ed-accent); }

    .art-masthead {
      padding-bottom: 14px;
      margin-bottom: 18px;
      border-bottom: 2px solid #0f172a;
      position: relative;
    }
    .art-kicker-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 8px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
    }
    .art-kicker {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 8.6pt;
      font-weight: 800;
      color: var(--ed-accent);
      letter-spacing: 0.03em;
      padding: 2px 10px;
      border-radius: 99px;
      background: color-mix(in srgb, var(--ed-accent) 10%, transparent);
      border: 1px solid color-mix(in srgb, var(--ed-accent) 28%, transparent);
    }
    .art-read-pill {
      font-size: 8.2pt;
      color: #64748b;
      font-weight: 700;
    }
    .art-title {
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 21pt;
      font-weight: 900;
      line-height: 1.32;
      margin: 0 0 10px;
      color: #0f172a;
    }
    .art-thesis {
      font-size: 10.8pt;
      line-height: 1.7;
      color: #475569;
      margin: 0 0 12px;
      padding: 8px 12px;
      border-inline-start: 3px solid var(--ed-accent);
      background: color-mix(in srgb, var(--ed-accent) 5%, transparent);
      border-radius: 4px;
    }
    .art-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px 16px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 8.8pt;
      color: #475569;
      font-weight: 700;
      padding-top: 6px;
    }
    .art-author-wrap {
      display: inline-flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 6px;
    }
    .art-author-name { color: #0f172a; font-weight: 800; }
    .art-author-role { color: #64748b; font-weight: 600; font-size: 8.2pt; }
    .art-date { color: #64748b; font-weight: 700; }

    /* Columns Mode */
    .art-body.cols-2 {
      column-count: 2;
      column-gap: 24px;
      column-rule: 1px solid #e2e8f0;
    }
    .art-body.cols-2 .ed-h2,
    .art-body.cols-2 .ed-h3 {
      column-span: none;
    }
    .art-body.cols-2 .ed-quote {
      break-inside: avoid;
      margin: 0.7em 0;
      padding: 0.55em 0.85em;
    }

    /* Template 1: Magazine (default refined) */
    .print-sheet.tpl-magazine .art-masthead {
      border-bottom: 3px double var(--ed-accent);
    }

    /* Template 2: Newspaper / Broadsheet */
    .print-sheet.tpl-newspaper .art-masthead {
      text-align: center;
      border-top: 3px solid #0f172a;
      border-bottom: 2px solid #0f172a;
      padding: 12px 0 12px;
    }
    .print-sheet.tpl-newspaper .art-kicker-row { justify-content: center; }
    .print-sheet.tpl-newspaper .art-kicker {
      background: transparent;
      border: none;
      text-transform: uppercase;
      font-size: 9pt;
    }
    .print-sheet.tpl-newspaper .art-title { font-size: 23pt; }
    .print-sheet.tpl-newspaper .art-thesis {
      border-inline-start: none;
      background: transparent;
      max-width: 90%;
      margin: 0 auto 10px;
      text-align: center;
    }
    .print-sheet.tpl-newspaper .art-meta {
      justify-content: center;
      border-top: 1px solid #cbd5e1;
      padding-top: 7px;
    }

    /* Template 3: Academic Peer-Reviewed Paper */
    .print-sheet.tpl-academic .art-masthead {
      border-bottom: 1.5px solid #cbd5e1;
    }
    .print-sheet.tpl-academic .art-title {
      font-size: 18.5pt;
      text-align: center;
    }
    .print-sheet.tpl-academic .art-meta {
      justify-content: center;
    }
    .print-sheet.tpl-academic .art-thesis {
      border: 1px solid #cbd5e1;
      border-inline-start: 4px solid var(--ed-accent);
      background: #f8fafc;
      font-size: 9.8pt;
    }
    .print-sheet.tpl-academic .art-thesis::before {
      content: "${isAr ? 'ملخص المقال: ' : 'Résumé : '}";
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-weight: 800;
      color: var(--ed-accent);
    }

    /* Template 4: Classic Literary */
    .print-sheet.tpl-literary .art-masthead {
      text-align: center;
      border-bottom: none;
      padding-bottom: 10px;
    }
    .print-sheet.tpl-literary .art-masthead::after {
      content: '✦   ✦   ✦';
      display: block;
      margin-top: 12px;
      color: var(--ed-accent);
      font-size: 10pt;
      letter-spacing: 0.25em;
    }
    .print-sheet.tpl-literary .art-kicker-row { justify-content: center; }
    .print-sheet.tpl-literary .art-meta { justify-content: center; }
    .print-sheet.tpl-literary .art-thesis {
      border-inline-start: none;
      background: transparent;
      text-align: center;
      font-style: italic;
    }

    /* Author Signature Card at Bottom */
    .art-author-card {
      margin-top: 22px;
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      border-inline-start: 4px solid var(--ed-accent);
      background: color-mix(in srgb, var(--ed-accent) 4%, #ffffff);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      break-inside: avoid;
    }
    .art-author-card-name { font-size: 10.5pt; font-weight: 800; color: #0f172a; }
    .art-author-card-role { font-size: 8.6pt; color: #475569; margin-top: 2px; }
    .art-author-card-date { font-size: 8.2pt; color: #64748b; font-weight: 700; }

    /* Running Print Footer Note */
    .art-sheet-footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: 'Cairo', 'Plus Jakarta Sans', sans-serif;
      font-size: 8pt;
      color: #64748b;
    }
    .hidden { display: none !important; }
  </style>
  <style id="dynamicPageBgStyle"></style>
</head>
<body dir="${dir}">
  <!-- ══════════ INTERACTIVE EDITORIAL PRINT STUDIO TOOLBAR ══════════ -->
  <div class="studio-toolbar" dir="${dir}">
    <div class="studio-bar-row">
      <div class="studio-group">
        <div class="studio-pill-group" role="group" aria-label="Templates">
          <button type="button" class="st-btn" data-tpl="magazine">${isAr ? 'مجلة فكرية' : 'Revue'}</button>
          <button type="button" class="st-btn" data-tpl="newspaper">${isAr ? 'صحيفة رأي' : 'Journal'}</button>
          <button type="button" class="st-btn" data-tpl="academic">${isAr ? 'ورقة أكاديمية' : 'Académique'}</button>
          <button type="button" class="st-btn" data-tpl="literary">${isAr ? 'كلاسيك أدبي' : 'Littéraire'}</button>
        </div>

        <div class="studio-pill-group" role="group" aria-label="Columns">
          <button type="button" class="st-btn" data-cols="1">${isAr ? 'عمود واحد' : '1 Col'}</button>
          <button type="button" class="st-btn" data-cols="2">${isAr ? 'عمودان' : '2 Cols'}</button>
        </div>

        <select id="stFontSelect" class="st-select" title="${isAr ? 'نوع الخط' : 'Police'}">
          <option value="amiri">${isAr ? 'خط أميري (أدبي فاخر)' : 'Amiri (Classique)'}</option>
          <option value="cairo">${isAr ? 'خط كايرو (عصري رصين)' : 'Cairo (Moderne)'}</option>
          <option value="naskh">${isAr ? 'خط نسخ (صحفي واضح)' : 'Noto Naskh'}</option>
          <option value="crimson">Crimson Pro (Serif FR/EN)</option>
        </select>

        <select id="stMarginSelect" class="st-select" title="${isAr ? 'هوامش الصفحة' : 'Marges'}">
          <option value="tight">${isAr ? 'هوامش ضيّقة (9mm)' : 'Marges fines (9mm)'}</option>
          <option value="normal">${isAr ? 'هوامش متوازنة (13mm)' : 'Marges équilibrées (13mm)'}</option>
          <option value="wide">${isAr ? 'هوامش واسعة (18mm)' : 'Marges larges (18mm)'}</option>
        </select>

        <div class="studio-pill-group">
          <button type="button" id="stFontDown" class="st-btn">A-</button>
          <span id="stFontSizeLabel" style="font-size:11px;font-weight:800;color:#e2e8f0;padding:4px 6px;">12pt</span>
          <button type="button" id="stFontUp" class="st-btn">A+</button>
        </div>

        <div class="studio-group" style="padding:0 4px;">
          <button type="button" class="color-dot" data-color="#1e3a8a" style="background:#1e3a8a" title="أزرق ملكي"></button>
          <button type="button" class="color-dot" data-color="#881337" style="background:#881337" title="عنابي أدبي"></button>
          <button type="button" class="color-dot" data-color="#065f46" style="background:#065f46" title="زمردي"></button>
          <button type="button" class="color-dot" data-color="#92400e" style="background:#92400e" title="ذهبي دافئ"></button>
          <button type="button" class="color-dot" data-color="#0f172a" style="background:#0f172a" title="أسود صحفي"></button>
        </div>
      </div>

      <div class="studio-group">
        <button type="button" id="stToggleMetaBtn" class="st-outline active">
          ${isAr ? 'بيانات الكاتب والنشر ▴' : 'Auteur & Publication ▴'}
        </button>
        <button type="button" id="stSavePrefsBtn" class="st-outline">
          ${isAr ? 'حفظ البيانات' : 'Mémoriser'}
        </button>
        <button type="button" id="stPrintBtn" class="st-print-cta">
          ${isAr ? 'طباعة / حفظ PDF' : 'Imprimer / PDF'}
        </button>
      </div>
    </div>

    <!-- Editable Metadata Panel -->
    <div id="stMetaDrawer" class="studio-meta-drawer">
      <div class="meta-grid">
        <div class="meta-field">
          <label for="inpAuthor">${isAr ? 'اسم الكاتب (بقلم)' : 'Nom de l’auteur'}</label>
          <input id="inpAuthor" type="text" class="meta-input" value="${esc(defaultAuthor)}" placeholder="${isAr ? 'مثلاً: الأستاذ محمد الزياني' : 'Ex: Prof. Mohamed...'}" />
        </div>
        <div class="meta-field">
          <label for="inpAuthorRole">${isAr ? 'صفة الكاتب / النبذة (اختياري)' : 'Qualité / Bio courte'}</label>
          <input id="inpAuthorRole" type="text" class="meta-input" value="${esc(defaultRole)}" placeholder="${isAr ? 'مثلاً: أستاذ باحث في التربية والرياضيات' : 'Ex: Professeur & Chercheur'}" />
        </div>
        <div class="meta-field">
          <label for="inpDate">${isAr ? 'تاريخ النشر (حر أو من التقويم)' : 'Date de publication'}</label>
          <div class="meta-date-row">
            <input id="inpDate" type="text" class="meta-input" value="${esc(defaultDate)}" placeholder="${isAr ? 'مثلاً: 1 يناير 2027' : '1 janvier 2027'}" />
            <input id="inpDatePicker" type="date" class="meta-input meta-date-picker" title="${isAr ? 'اختيار من التقويم' : 'Choisir une date'}" />
          </div>
        </div>
        <div class="meta-field">
          <label for="inpPubLabel">${isAr ? 'اسم المجلة / السلسلة / التصنيف' : 'Revue / Rubrique'}</label>
          <input id="inpPubLabel" type="text" class="meta-input" value="${esc(defaultPubLabel)}" placeholder="${isAr ? 'مثلاً: مجلة الفكر التربوي — العدد 1' : 'Ex: Revue Pédagogique'}" />
        </div>
        <div class="meta-field">
          <label for="inpTitle">${isAr ? 'عنوان المقال في المطبوع' : 'Titre de l’article'}</label>
          <input id="inpTitle" type="text" class="meta-input" value="${esc(article?.title || '')}" />
        </div>
        <div class="meta-field">
          <label for="inpFooter">${isAr ? 'تذييل الصفحة' : 'Pied de page'}</label>
          <input id="inpFooter" type="text" class="meta-input" value="${esc(defaultFooter)}" />
        </div>
      </div>

      <div class="meta-toggles-row">
        <div class="studio-group">
          <label class="meta-chip"><input id="chkShowPubLabel" type="checkbox" checked /> ${isAr ? 'إظهار التصنيف / المجلة' : 'Afficher la rubrique'}</label>
          <label class="meta-chip"><input id="chkShowThesis" type="checkbox" ${article?.thesis ? 'checked' : ''} /> ${isAr ? 'إظهار الملخص/الأطروحة' : 'Résumé / Thèse'}</label>
          <label class="meta-chip"><input id="chkShowDate" type="checkbox" checked /> ${isAr ? 'إظهار تاريخ النشر' : 'Afficher la date'}</label>
          <label class="meta-chip"><input id="chkShowReadTime" type="checkbox" checked /> ${isAr ? 'مدة القراءة والكلمات' : 'Temps de lecture'}</label>
          <label class="meta-chip"><input id="chkShowAuthorCard" type="checkbox" checked /> ${isAr ? 'بطاقة الكاتب أسفل المقال' : 'Carte auteur en bas'}</label>
          <label class="meta-chip"><input id="chkIvoryPaper" type="checkbox" /> ${isAr ? 'ورق عاجي دافئ' : 'Papier ivoire'}</label>
        </div>
        <span style="font-size:11px;color:#94a3b8;">
          ${isAr ? 'كل تعديل يظهر فوراً على الورقة ويُحفظ تلقائياً عند الضغط على «حفظ البيانات»' : 'Chaque modification s’affiche en direct sur la feuille A4'}
        </span>
      </div>
    </div>
  </div>

  <div id="studioToast" class="studio-toast"></div>

  <!-- ══════════ A4 PRINTABLE EDITORIAL SHEET ══════════ -->
  <article id="printSheet" class="print-sheet tpl-magazine">
    <header class="art-masthead">
      <div id="outKickerRow" class="art-kicker-row">
        <span id="outPubLabel" class="art-kicker">${esc(defaultPubLabel)}</span>
        <span id="outReadTime" class="art-read-pill">${isAr ? `${wordCount} كلمة · قراءة في ${readMinutes} د` : `${wordCount} mots · ${readMinutes} min`}</span>
      </div>
      <h1 id="outTitle" class="art-title">${esc(article?.title || (isAr ? 'مقال بدون عنوان' : 'Sans titre'))}</h1>
      <p id="outThesis" class="art-thesis ${article?.thesis ? '' : 'hidden'}">${esc(article?.thesis || '')}</p>
      <div class="art-meta">
        <div class="art-author-wrap">
          <span>${isAr ? 'بقلم:' : 'Par :'}</span>
          <span id="outAuthor" class="art-author-name">${esc(defaultAuthor)}</span>
          <span id="outAuthorRole" class="art-author-role ${defaultRole ? '' : 'hidden'}">${defaultRole ? `— ${esc(defaultRole)}` : ''}</span>
        </div>
        <span id="outDate" class="art-date">${esc(defaultDate)}</span>
      </div>
    </header>

    <main id="artBody" class="art-body">
      ${renderEditorialBodyHtml(article?.content || '')}
    </main>

    ${refsHtml}

    <section id="outAuthorCard" class="art-author-card">
      <div>
        <div id="outCardAuthor" class="art-author-card-name">${esc(defaultAuthor)}</div>
        <div id="outCardRole" class="art-author-card-role ${defaultRole ? '' : 'hidden'}">${esc(defaultRole)}</div>
      </div>
      <div id="outCardDate" class="art-author-card-date">${esc(defaultDate)}</div>
    </section>

    <footer id="outFooter" class="art-sheet-footer">
      <span id="outFooterText">${esc(defaultFooter)}</span>
      <span id="outFooterPub">${esc(defaultPubLabel)}</span>
    </footer>
  </article>

  <script>
    (function () {
      const PREFS_KEY = 'lconq_editorial_print_prefs_v1';
      const state = ${safeJsonState};

      // Hydrate saved user print preferences (author display name, bio, style) when article doesn't override them
      try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
        if (saved && typeof saved === 'object') {
          if (saved.author && (!state.author || /^[A-Z\\s]+$/.test(state.author))) state.author = saved.author;
          if (saved.authorRole && !state.authorRole) state.authorRole = saved.authorRole;
          if (saved.footerNote && state.footerNote.indexOf('نسخة للطباعة') !== -1) state.footerNote = saved.footerNote;
          if (saved.template) state.template = saved.template;
          if (saved.columns) state.columns = saved.columns;
          if (saved.fontFamily) state.fontFamily = saved.fontFamily;
          if (saved.fontSizePt) state.fontSizePt = saved.fontSizePt;
          if (saved.accent) state.accent = saved.accent;
          if (typeof saved.ivoryPaper === 'boolean') state.ivoryPaper = saved.ivoryPaper;
          if (saved.marginPreset) state.marginPreset = saved.marginPreset;
          if (typeof saved.showPubLabel === 'boolean') state.showPubLabel = saved.showPubLabel;
          if (typeof saved.showAuthorCard === 'boolean') state.showAuthorCard = saved.showAuthorCard;
          if (typeof saved.showReadTime === 'boolean') state.showReadTime = saved.showReadTime;
        }
      } catch (_) {}

      const sheet = document.getElementById('printSheet');
      const artBody = document.getElementById('artBody');
      const root = document.documentElement;

      const inpAuthor = document.getElementById('inpAuthor');
      const inpAuthorRole = document.getElementById('inpAuthorRole');
      const inpDate = document.getElementById('inpDate');
      const inpDatePicker = document.getElementById('inpDatePicker');
      const inpPubLabel = document.getElementById('inpPubLabel');
      const inpTitle = document.getElementById('inpTitle');
      const inpFooter = document.getElementById('inpFooter');

      const chkShowPubLabel = document.getElementById('chkShowPubLabel');
      const chkShowThesis = document.getElementById('chkShowThesis');
      const chkShowDate = document.getElementById('chkShowDate');
      const chkShowReadTime = document.getElementById('chkShowReadTime');
      const chkShowAuthorCard = document.getElementById('chkShowAuthorCard');
      const chkIvoryPaper = document.getElementById('chkIvoryPaper');
      const fontSelect = document.getElementById('stFontSelect');
      const marginSelect = document.getElementById('stMarginSelect');
      const fontSizeLabel = document.getElementById('stFontSizeLabel');
      const dynamicPageBgStyle = document.getElementById('dynamicPageBgStyle');
      const toastEl = document.getElementById('studioToast');

      const MARGIN_MAP = {
        tight: { top: '9mm', side: '9mm', bottom: '12mm', screenPad: '10mm 10mm 13mm' },
        normal: { top: '13mm', side: '13mm', bottom: '15mm', screenPad: '15mm 15mm 17mm' },
        wide: { top: '18mm', side: '18mm', bottom: '20mm', screenPad: '20mm 20mm 22mm' },
      };

      const FONT_MAP = {
        amiri: "'Amiri', 'Cairo', Georgia, serif",
        cairo: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
        naskh: "'Noto Naskh Arabic', 'Amiri', serif",
        crimson: "'Crimson Pro', 'Plus Jakarta Sans', Georgia, serif",
      };

      function showToast(msg) {
        if (!toastEl) return;
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
      }

      function applyAll() {
        // Inputs sync
        if (inpAuthor.value !== state.author) inpAuthor.value = state.author;
        if (inpAuthorRole.value !== state.authorRole) inpAuthorRole.value = state.authorRole;
        if (inpDate.value !== state.publishedDate) inpDate.value = state.publishedDate;
        if (inpPubLabel.value !== state.publicationLabel) inpPubLabel.value = state.publicationLabel;
        if (inpTitle.value !== state.title) inpTitle.value = state.title;
        if (inpFooter.value !== state.footerNote) inpFooter.value = state.footerNote;

        chkShowPubLabel.checked = Boolean(state.showPubLabel);
        chkShowThesis.checked = Boolean(state.showThesis);
        chkShowDate.checked = Boolean(state.showDate);
        chkShowReadTime.checked = Boolean(state.showReadTime);
        chkShowAuthorCard.checked = Boolean(state.showAuthorCard);
        chkIvoryPaper.checked = Boolean(state.ivoryPaper);
        fontSelect.value = state.fontFamily;
        marginSelect.value = state.marginPreset || 'normal';
        fontSizeLabel.textContent = state.fontSizePt + 'pt';

        // CSS variables + Full-bleed @page background & margins (eliminates white outer border on ivory print!)
        const paperHex = state.ivoryPaper ? '#fdfbf4' : '#ffffff';
        const m = MARGIN_MAP[state.marginPreset] || MARGIN_MAP.normal;
        root.style.setProperty('--ed-accent', state.accent);
        root.style.setProperty('--ed-font-size', state.fontSizePt + 'pt');
        root.style.setProperty('--ed-body-font', FONT_MAP[state.fontFamily] || FONT_MAP.amiri);
        root.style.setProperty('--ed-paper-bg', paperHex);

        if (dynamicPageBgStyle) {
          dynamicPageBgStyle.textContent =
            '@media screen { .print-sheet { padding: ' + m.screenPad + '; } }\\n' +
            '@page {\\n' +
            '  size: A4;\\n' +
            '  margin: ' + m.top + ' ' + m.side + ' ' + m.bottom + ' ' + m.side + ';\\n' +
            '  background-color: ' + paperHex + ';\\n' +
            '  @top-left-corner { content: ""; background: ' + paperHex + '; }\\n' +
            '  @top-left { content: ""; background: ' + paperHex + '; }\\n' +
            '  @top-center { content: ""; background: ' + paperHex + '; }\\n' +
            '  @top-right { content: ""; background: ' + paperHex + '; }\\n' +
            '  @top-right-corner { content: ""; background: ' + paperHex + '; }\\n' +
            '  @right-top { content: ""; background: ' + paperHex + '; }\\n' +
            '  @right-middle { content: ""; background: ' + paperHex + '; }\\n' +
            '  @right-bottom { content: ""; background: ' + paperHex + '; }\\n' +
            '  @bottom-right-corner { content: ""; background: ' + paperHex + '; }\\n' +
            '  @bottom-right { content: ""; background: ' + paperHex + '; }\\n' +
            '  @bottom-center { content: counter(page); background: ' + paperHex + '; font-family: "Plus Jakarta Sans", "Cairo", sans-serif; font-size: 8.5pt; color: #64748b; }\\n' +
            '  @bottom-left { content: ""; background: ' + paperHex + '; }\\n' +
            '  @bottom-left-corner { content: ""; background: ' + paperHex + '; }\\n' +
            '  @left-bottom { content: ""; background: ' + paperHex + '; }\\n' +
            '  @left-middle { content: ""; background: ' + paperHex + '; }\\n' +
            '  @left-top { content: ""; background: ' + paperHex + '; }\\n' +
            '}\\n' +
            '@page :first {\\n' +
            '  margin: ' + m.top + ' ' + m.side + ' ' + m.bottom + ' ' + m.side + ';\\n' +
            '  background-color: ' + paperHex + ';\\n' +
            '}\\n' +
            '@media print {\\n' +
            '  html, body, .print-sheet { background-color: ' + paperHex + ' !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }\\n' +
            '}';
        }

        // Template class
        sheet.className = 'print-sheet tpl-' + state.template;
        artBody.className = state.columns === 2 ? 'art-body cols-2' : 'art-body';

        // Live text outputs (XSS-safe textContent)
        document.getElementById('outTitle').textContent = state.title || '';
        document.getElementById('outAuthor').textContent = state.author || '';
        document.getElementById('outCardAuthor').textContent = state.author || '';
        const roleEl = document.getElementById('outAuthorRole');
        const cardRoleEl = document.getElementById('outCardRole');
        if (state.authorRole) {
          roleEl.textContent = '— ' + state.authorRole;
          roleEl.classList.remove('hidden');
          cardRoleEl.textContent = state.authorRole;
          cardRoleEl.classList.remove('hidden');
        } else {
          roleEl.classList.add('hidden');
          cardRoleEl.classList.add('hidden');
        }

        const dateEl = document.getElementById('outDate');
        const cardDateEl = document.getElementById('outCardDate');
        dateEl.textContent = state.publishedDate || '';
        cardDateEl.textContent = state.publishedDate || '';
        dateEl.classList.toggle('hidden', !state.showDate || !state.publishedDate);
        cardDateEl.classList.toggle('hidden', !state.showDate || !state.publishedDate);

        const pubEl = document.getElementById('outPubLabel');
        const showPub = Boolean(state.showPubLabel && state.publicationLabel);
        pubEl.textContent = state.publicationLabel || '';
        pubEl.classList.toggle('hidden', !showPub);
        const footerPubEl = document.getElementById('outFooterPub');
        footerPubEl.textContent = showPub ? (state.publicationLabel || '') : '';
        footerPubEl.classList.toggle('hidden', !showPub);

        const thesisEl = document.getElementById('outThesis');
        thesisEl.classList.toggle('hidden', !state.showThesis || !state.thesis);

        document.getElementById('outReadTime').classList.toggle('hidden', !state.showReadTime);
        document.getElementById('outKickerRow').classList.toggle('hidden', !showPub && !state.showReadTime);
        document.getElementById('outAuthorCard').classList.toggle('hidden', !state.showAuthorCard);

        const footerTextEl = document.getElementById('outFooterText');
        footerTextEl.textContent = state.footerNote || '';
        document.getElementById('outFooter').classList.toggle('hidden', !state.footerNote && !showPub);

        // Toolbar active highlights
        document.querySelectorAll('[data-tpl]').forEach((b) => b.classList.toggle('active', b.dataset.tpl === state.template));
        document.querySelectorAll('[data-cols]').forEach((b) => b.classList.toggle('active', Number(b.dataset.cols) === state.columns));
        document.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('active', b.dataset.color === state.accent));

        // Update PDF filename title dynamically
        if (state.title) {
          document.title = (showPub && state.publicationLabel ? state.publicationLabel + ' - ' : '') + state.title;
        }
      }

      function persistAndSync() {
        try {
          localStorage.setItem(PREFS_KEY, JSON.stringify({
            author: state.author,
            authorRole: state.authorRole,
            footerNote: state.footerNote,
            template: state.template,
            columns: state.columns,
            fontFamily: state.fontFamily,
            fontSizePt: state.fontSizePt,
            accent: state.accent,
            ivoryPaper: state.ivoryPaper,
            marginPreset: state.marginPreset,
            showPubLabel: state.showPubLabel,
            showAuthorCard: state.showAuthorCard,
            showReadTime: state.showReadTime,
          }));
        } catch (_) {}
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage({
              type: 'EDITORIAL_PRINT_META_SYNC',
              articleId: state.articleId,
              payload: {
                title: state.title,
                author: state.author,
                authorRole: state.authorRole,
                publishedDate: state.publishedDate,
                publicationLabel: state.publicationLabel,
                footerNote: state.footerNote,
              },
            }, '*');
          }
        } catch (_) {}
      }

      // Bind templates & layout controls
      document.querySelectorAll('[data-tpl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.template = btn.dataset.tpl;
          if (state.template === 'newspaper') state.columns = 2;
          else if (state.template === 'academic' || state.template === 'literary') state.columns = 1;
          if (state.template === 'literary') state.ivoryPaper = true;
          applyAll();
        });
      });
      document.querySelectorAll('[data-cols]').forEach((btn) => {
        btn.addEventListener('click', () => { state.columns = Number(btn.dataset.cols); applyAll(); });
      });
      document.querySelectorAll('[data-color]').forEach((btn) => {
        btn.addEventListener('click', () => { state.accent = btn.dataset.color; applyAll(); });
      });
      fontSelect.addEventListener('change', () => { state.fontFamily = fontSelect.value; applyAll(); });
      marginSelect.addEventListener('change', () => { state.marginPreset = marginSelect.value; applyAll(); });
      document.getElementById('stFontDown').addEventListener('click', () => {
        state.fontSizePt = Math.max(9.5, Number((state.fontSizePt - 0.5).toFixed(1)));
        applyAll();
      });
      document.getElementById('stFontUp').addEventListener('click', () => {
        state.fontSizePt = Math.min(16, Number((state.fontSizePt + 0.5).toFixed(1)));
        applyAll();
      });

      // Live metadata inputs
      inpAuthor.addEventListener('input', () => { state.author = inpAuthor.value; applyAll(); });
      inpAuthorRole.addEventListener('input', () => { state.authorRole = inpAuthorRole.value; applyAll(); });
      inpDate.addEventListener('input', () => { state.publishedDate = inpDate.value; applyAll(); });
      inpDatePicker.addEventListener('change', () => {
        if (!inpDatePicker.value) return;
        const dt = new Date(inpDatePicker.value + 'T12:00:00');
        if (!Number.isNaN(dt.getTime())) {
          state.publishedDate = dt.toLocaleDateString(state.isAr ? 'ar-MA' : 'fr-FR', { year: 'numeric', month: 'long', day: 'numeric' });
          applyAll();
        }
      });
      inpPubLabel.addEventListener('input', () => { state.publicationLabel = inpPubLabel.value; applyAll(); });
      inpTitle.addEventListener('input', () => { state.title = inpTitle.value; applyAll(); });
      inpFooter.addEventListener('input', () => { state.footerNote = inpFooter.value; applyAll(); });

      // Toggles
      chkShowPubLabel.addEventListener('change', () => { state.showPubLabel = chkShowPubLabel.checked; applyAll(); });
      chkShowThesis.addEventListener('change', () => { state.showThesis = chkShowThesis.checked; applyAll(); });
      chkShowDate.addEventListener('change', () => { state.showDate = chkShowDate.checked; applyAll(); });
      chkShowReadTime.addEventListener('change', () => { state.showReadTime = chkShowReadTime.checked; applyAll(); });
      chkShowAuthorCard.addEventListener('change', () => { state.showAuthorCard = chkShowAuthorCard.checked; applyAll(); });
      chkIvoryPaper.addEventListener('change', () => { state.ivoryPaper = chkIvoryPaper.checked; applyAll(); });

      // Drawer toggle
      const drawer = document.getElementById('stMetaDrawer');
      const toggleBtn = document.getElementById('stToggleMetaBtn');
      toggleBtn.addEventListener('click', () => {
        const collapsed = drawer.classList.toggle('collapsed');
        toggleBtn.classList.toggle('active', !collapsed);
        toggleBtn.textContent = state.isAr
          ? (collapsed ? 'بيانات الكاتب والنشر ▾' : 'بيانات الكاتب والنشر ▴')
          : (collapsed ? 'Auteur & Publication ▾' : 'Auteur & Publication ▴');
      });

      document.getElementById('stSavePrefsBtn').addEventListener('click', () => {
        persistAndSync();
        showToast(state.isAr ? '✓ تم حفظ بيانات الكاتب والتنسيق ومزامنتها مع المقال!' : '✓ Préférences enregistrées et synchronisées !');
      });

      document.getElementById('stPrintBtn').addEventListener('click', () => {
        persistAndSync();
        window.print();
      });

      applyAll();
    })();
  </script>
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
  openHtmlPrintWindow(generateSingleArticlePDFHtml(article, options), { autoPrint: false });
}

export function openEditorialBookPrintWindow(book, articlesMap, options = {}) {
  openHtmlPrintWindow(generateEditorialBookPDFHtml(book, articlesMap, options), { autoPrint: true });
}
