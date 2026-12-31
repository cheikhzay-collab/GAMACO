// src/utils/generateBrainBookPDF.js
// Générateur PDF de prestige pour imprimer un Livret / Carnet Personnel du Professeur
// à partir des cartes du Second Cerveau (Astuces, Erreurs d'élèves, Idées, Lectures, Graines d'exercices).

import katex from 'katex';
import { openHtmlPrintWindow, buildPdfDocumentTitle } from './levelHelpers.js';
import { BRAIN_CARD_KINDS } from '../services/teacherBrainService.js';

const esc = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function renderTextWithKatex(rawText) {
  if (!rawText) return '';
  let html = esc(rawText);

  // Display math $$...$$
  html = html.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    try {
      const clean = math.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return `<div class="kb-math-block">${katex.renderToString(clean.trim(), { displayMode: true, throwOnError: false, strict: 'ignore' })}</div>`;
    } catch {
      return `<code>${math}</code>`;
    }
  });

  // Inline math $...$
  html = html.replace(/\$([^$\n]+?)\$/g, (_, math) => {
    try {
      const clean = math.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return katex.renderToString(clean.trim(), { displayMode: false, throwOnError: false, strict: 'ignore' });
    } catch {
      return `<code>${math}</code>`;
    }
  });

  // Bold **...**, wikilinks [[...]], and #tags
  html = html
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[\[([^\[\]]+)\]\]/g, '<span class="kb-wikilink">$1</span>')
    .replace(/#([A-Za-zÀ-ÿ0-9_\-\u0600-\u06FF]{2,32})/g, '<span class="kb-tag">#$1</span>')
    .replace(/\n/g, '<br/>');

  return html;
}

export function generateBrainBookHTML(cards = [], options = {}) {
  const {
    bookTitle = "Carnet d'Idées, Astuces & Didactique",
    subtitle = 'Second Cerveau & Atelier de Formation Continue',
    profName = 'Professeur de Mathématiques',
    academicYear = '2026 / 2027',
    includeAiInsights = true,
  } = options;

  const list = (cards || []).filter((c) => c && c.kind !== 'goal');
  const hasAr = list.some((c) => /[\u0600-\u06FF]/.test(`${c.title || ''} ${c.content || ''}`));
  const dir = hasAr && /[\u0600-\u06FF]/.test(bookTitle) ? 'rtl' : 'ltr';

  // Group cards by kind in curated order
  const groups = BRAIN_CARD_KINDS.map((meta) => ({
    meta,
    items: list.filter((c) => (c.kind || 'idea') === meta.id),
  })).filter((g) => g.items.length > 0);

  const tocHtml = groups
    .map(
      (g, gi) => `
      <div class="toc-group">
        <div class="toc-group-title" style="border-left-color:${g.meta.color};">
          <span>${g.meta.icon} ${gi + 1}. ${esc(g.meta.label)}</span>
          <span class="toc-count">${g.items.length} fiche${g.items.length > 1 ? 's' : ''}</span>
        </div>
        <ul>
          ${g.items.map((c) => `<li>${esc(c.title || 'Note sans titre')}${c.level ? ` <span class="toc-lvl">(${esc(c.level)})</span>` : ''}</li>`).join('')}
        </ul>
      </div>`
    )
    .join('');

  const bodyHtml = groups
    .map(
      (g, gi) => `
      <section class="chapter-section">
        <div class="chapter-banner" style="border-left-color:${g.meta.color}; background:${g.meta.bg};">
          <span class="chapter-num" style="background:${g.meta.color};">${gi + 1}</span>
          <div>
            <h2>${g.meta.icon} ${esc(g.meta.label)}</h2>
            <p>${g.items.length} carte${g.items.length > 1 ? 's' : ''} sélectionnée${g.items.length > 1 ? 's' : ''}</p>
          </div>
        </div>
        <div class="cards-stack">
          ${g.items
            .map((card) => {
              const cardAr = /[\u0600-\u06FF]/.test(`${card.title || ''} ${card.content || ''}`);
              const insightsHtml =
                includeAiInsights && Array.isArray(card.aiInsights) && card.aiInsights.length > 0
                  ? card.aiInsights
                      .map(
                        (ins) => `
                        <div class="ai-box" dir="${/[\u0600-\u06FF]/.test(ins.content || '') ? 'rtl' : 'ltr'}">
                          <div class="ai-box-title">✨ ${esc(ins.label || 'Analyse IA')}</div>
                          <div class="ai-box-body">${renderTextWithKatex(ins.content || '')}</div>
                        </div>`
                      )
                      .join('')
                  : '';
              const tagsHtml = (card.tags || [])
                .map((t) => `<span class="meta-tag">#${esc(t)}</span>`)
                .join('');
              return `
                <article class="brain-card" dir="${cardAr ? 'rtl' : 'ltr'}" style="border-top-color:${g.meta.color};">
                  <div class="card-head">
                    <h3>${esc(card.title || 'Note sans titre')}</h3>
                    <div class="card-meta">
                      ${card.level ? `<span class="meta-pill">${esc(card.level)}</span>` : ''}
                      ${card.sourceRef ? `<span class="meta-source">Ref : ${esc(card.sourceRef)}</span>` : ''}
                    </div>
                  </div>
                  <div class="card-body">${renderTextWithKatex(card.content || '')}</div>
                  ${insightsHtml}
                  ${tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : ''}
                </article>`;
            })
            .join('')}
        </div>
      </section>`
    )
    .join('');

  const docTitle = buildPdfDocumentTitle({
    level: 'Atelier Professeur',
    docType: 'Carnet',
    title: bookTitle,
    isArabic: dir === 'rtl',
    fallbackTitle: 'Carnet_Professeur',
  });

  return `<!DOCTYPE html>
<html lang="${dir === 'rtl' ? 'ar' : 'fr'}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>${esc(docTitle)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 14mm 13mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Plus Jakarta Sans', 'Cairo', system-ui, sans-serif;
      color: #0f172a;
      background: #ffffff;
      line-height: 1.6;
      font-size: 10pt;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cover {
      border: 1.5px solid #cbd5e1;
      border-radius: 16px;
      padding: 26mm 18mm;
      background: linear-gradient(145deg, #f8fafc 0%, #eef2ff 52%, #ecfeff 100%);
      text-align: center;
      page-break-after: always;
    }
    .cover-kicker {
      display: inline-block;
      padding: 5px 14px;
      border-radius: 99px;
      background: #1e1b4b;
      color: #e0e7ff;
      font-size: 8.5pt;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-bottom: 14px;
    }
    .cover h1 {
      margin: 0 0 10px;
      font-size: 24pt;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.25;
    }
    .cover-sub {
      font-size: 11.5pt;
      color: #475569;
      margin: 0 0 22px;
    }
    .cover-stats {
      display: inline-flex;
      gap: 14px;
      padding: 10px 18px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      font-size: 9.5pt;
      font-weight: 700;
      color: #1e293b;
      margin-bottom: 24px;
    }
    .cover-footer {
      border-top: 1px solid #cbd5e1;
      padding-top: 14px;
      font-size: 10pt;
      color: #334155;
      font-weight: 700;
    }
    .toc {
      margin-bottom: 16px;
      padding: 14px 16px;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      background: #f8fafc;
      page-break-after: always;
    }
    .toc h2 { margin: 0 0 12px; font-size: 13pt; color: #1e1b4b; }
    .toc-group { margin-bottom: 10px; }
    .toc-group-title {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-left: 4px solid #6366f1;
      padding: 4px 10px;
      font-weight: 800;
      font-size: 10pt;
      background: #ffffff;
      border-radius: 6px;
    }
    .toc-count { font-size: 8.5pt; color: #64748b; }
    .toc ul { margin: 6px 0 0; padding-inline-start: 22px; font-size: 9.2pt; color: #334155; }
    .toc-lvl { color: #64748b; font-size: 8.3pt; }
    .chapter-section { margin-bottom: 18px; }
    .chapter-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      border-left: 5px solid #6366f1;
      margin-bottom: 10px;
      break-after: avoid;
    }
    .chapter-num {
      width: 26px;
      height: 26px;
      border-radius: 8px;
      color: #fff;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10pt;
    }
    .chapter-banner h2 { margin: 0; font-size: 12pt; }
    .chapter-banner p { margin: 0; font-size: 8.5pt; color: #475569; }
    .brain-card {
      border: 1px solid #e2e8f0;
      border-top: 3px solid #6366f1;
      border-radius: 10px;
      padding: 11px 13px;
      margin-bottom: 10px;
      background: #ffffff;
      break-inside: avoid;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 6px;
      border-bottom: 1px dashed #e2e8f0;
      padding-bottom: 5px;
    }
    .card-head h3 { margin: 0; font-size: 10.8pt; color: #0f172a; }
    .card-meta { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .meta-pill {
      padding: 2px 7px;
      border-radius: 99px;
      background: #eef2ff;
      color: #4338ca;
      font-size: 7.8pt;
      font-weight: 700;
    }
    .meta-source { font-size: 7.8pt; color: #64748b; }
    .card-body { font-size: 9.6pt; color: #1e293b; }
    .kb-math-block { margin: 6px 0; text-align: center; }
    .kb-wikilink { color: #4f46e5; font-weight: 700; text-decoration: underline; }
    .kb-tag { color: #0284c7; font-weight: 700; }
    .ai-box {
      margin-top: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px solid #dbeafe;
      font-size: 9pt;
    }
    .ai-box-title { font-weight: 800; color: #1d4ed8; margin-bottom: 4px; font-size: 8.6pt; }
    .card-tags { margin-top: 7px; display: flex; gap: 5px; flex-wrap: wrap; }
    .meta-tag {
      font-size: 7.6pt;
      padding: 1px 6px;
      border-radius: 6px;
      background: #f1f5f9;
      color: #475569;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <div class="cover">
    <div class="cover-kicker">L'CONQ · SECOND CERVEAU DU PROFESSEUR</div>
    <h1>${esc(bookTitle)}</h1>
    <p class="cover-sub">${esc(subtitle)}</p>
    <div class="cover-stats">
      <span>${list.length} fiches sélectionnées</span>
      <span>•</span>
      <span>${groups.length} catégories</span>
      <span>•</span>
      <span>${esc(academicYear)}</span>
    </div>
    <div class="cover-footer">${esc(profName)}</div>
  </div>

  <div class="toc">
    <h2>Sommaire du Carnet</h2>
    ${tocHtml}
  </div>

  ${bodyHtml}
</body>
</html>`;
}

export function openBrainBookPrintWindow(cards, options = {}) {
  const html = generateBrainBookHTML(cards, options);
  openHtmlPrintWindow(html, { autoPrint: true });
}
