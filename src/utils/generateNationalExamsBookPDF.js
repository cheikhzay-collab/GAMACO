/**
 * generateNationalExamsBookPDF.js — L'CONQ / GAMACO
 * Master Book PDF Generator for Moroccan National Exams (كتاب وموسوعة الامتحانات الوطنية الشاملة)
 * Supports:
 *  - Royal Moroccan Cover Page (غلاف كتاب ملكي رسمي فاخر)
 *  - Table of Contents / Index (الفهرس المبوب الشامل)
 *  - Full compiled exams with or without detailed step-by-step solutions
 *  - Thematic books filtered by Domain (المتتاليات، الأعداد العقدية، التحليل، الاحتمالات...)
 *  - Official Ministry format or Royal DEVOIR PRIME format
 */

import { detectExerciseDomains, isNationalExamMetaSection, NATIONAL_EXAM_DOMAINS, normalizeNationalExam } from './nationalExamHelpers.js';
import { getGlobalPrimeSettings } from './devoirPrimeHelpers.js';
import { buildPdfDocumentTitle, openHtmlPrintWindow } from './levelHelpers.js';
import { buildNationalExamBookEntry, NE_SHARED_BOOK_CSS } from './generateNationalExamPDF.js';
import { buildDevoirPrimeBookEntry, DP_SHARED_BOOK_CSS } from './generateDevoirPrimePDF.js';
import { getCachedQrSettings, resolvePublicQrOrigin, generateStyledQrDataUrl } from './qrEngine.js';

// Helper to escape HTML safely
const esc = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export async function generateNationalExamsBookHTML(rawExams, options = {}) {
  const normalizedExams = (rawExams || []).map(normalizeNationalExam).filter(Boolean);

  const {
    title = 'الموسوعة الشاملة في الرياضيات — الامتحانات الوطنية الموحدة',
    subtitle = 'الدورة العادية والدورة الاستدراكية — خيار فرنسية BIOF',
    branch = '2ème Baccalauréat — Sciences Expérimentales & Mathématiques',
    profName = 'الأستاذ: المشرف التربوي',
    academicYear = '2025 - 2026',
    showSolutions = true,
    domainFilter = 'all', // 'all' or domain id ('suites', 'complexes', etc.)
    includeCover = true,
    includeBackCover = includeCover,
    includeIndex = true,
    includeExamDivider = true,
    layoutMode = 'official', // 'official' or 'devoir_prime'
    ministryLogo: optionMinistryLogo = '',
  } = options;
  const ministryLogo = optionMinistryLogo || getGlobalPrimeSettings().ministryLogo || '';
  const isPrimeLayout = layoutMode === 'devoir_prime';

  // Filter exercises if domainFilter is specific
  const selectedDomainObj = NATIONAL_EXAM_DOMAINS.find(d => d.id === domainFilter) || NATIONAL_EXAM_DOMAINS[0];
  const isThematic = domainFilter !== 'all';

  // Prepare filtered exams / exercises (excluding metadata sections)
  const processedExams = normalizedExams.map(exam => {
    let sections = (exam.sections || []).filter(sec => !isNationalExamMetaSection(sec));
    if (isThematic) {
      sections = sections.filter(sec => detectExerciseDomains(sec, exam).includes(domainFilter));
    }
    return {
      ...exam,
      sections
    };
  }).filter(exam => exam.sections.length > 0);

  // Years Range
  const years = processedExams.map(e => e.year).filter(Boolean);
  const minYear = years.length > 0 ? Math.min(...years) : 2008;
  const maxYear = years.length > 0 ? Math.max(...years) : 2026;
  const yearsRangeStr = minYear === maxYear ? `${minYear}` : `${minYear} – ${maxYear}`;

  // Generate QR Code for digital solutions access via unified QR Studio engine
  let qrCodeDataUrl = '';
  try {
    const qrSettings = getCachedQrSettings();
    if (qrSettings.routingRules?.national !== 'disabled') {
      const origin = resolvePublicQrOrigin(qrSettings);
      qrCodeDataUrl = await generateStyledQrDataUrl(`${origin}/national-exams`, {
        qrSettings,
        width: 130,
        allowFrame: true
      });
    }
  } catch {
    qrCodeDataUrl = '';
  }

  // Count total stats
  let totalExercises = 0;
  const domainCounts = {};
  processedExams.forEach(exam => {
    exam.sections.forEach(sec => {
      totalExercises++;
      detectExerciseDomains(sec, exam).forEach(dom => {
        domainCounts[dom] = (domainCounts[dom] || 0) + 1;
      });
    });
  });

  const bookIsArabic = /[\u0600-\u06FF]/.test(`${title} ${branch}`);
  const bookDocType = bookIsArabic
    ? (showSolutions ? 'كتاب الامتحانات الوطنية (مع التصحيح)' : 'كتاب الامتحانات الوطنية')
    : (showSolutions ? 'Recueil Examens Nationaux (Corrigé)' : 'Recueil Examens Nationaux');
  const bookDocTitle = buildPdfDocumentTitle({
    level: branch,
    docType: bookDocType,
    title: `${title} (${yearsRangeStr})`,
    isArabic: bookIsArabic,
    fallbackTitle: `${title} (${yearsRangeStr})`,
  });

  const coverIsArabic = /[\u0600-\u06FF]/.test(title) && !/[\x41-\x7A]{5,}/.test(title.replace(/BIOF|L'CONQ|GAMACO|Mathématiques/gi, ''));
  const coverDir = coverIsArabic ? 'rtl' : 'ltr';
  const coverDomainBadgesHtml = NATIONAL_EXAM_DOMAINS
    .filter(d => d.id !== 'all' && domainCounts[d.id])
    .map(d => {
      const label = coverIsArabic ? d.labelAr : d.labelFr;
      return `<span class="cover-domain-chip" style="border-color:${d.color}40; color:${d.color}; background:${d.color}12;">
        <span>${d.icon}</span>
        <span>${esc(label)}</span>
        <strong style="margin-inline-start:3px;">(${domainCounts[d.id]})</strong>
      </span>`;
    })
    .join('');

  const pillarWeights = {
    analysis: { ptsFr: '8 à 11 pts', ptsAr: '8 إلى 11 ن', descFr: 'Limites, continuité, dérivabilité, courbe (Cf), ln/exp & intégrales', descAr: 'النهايات، الاتصال، الاشتقاق، المنحنى والتكامل' },
    suites: { ptsFr: '3 à 4 pts', ptsAr: '3 إلى 4 ن', descFr: 'Suites récurrentes, monotonie, convergence & suites liées à f', descAr: 'المتتاليات الترجعية، الرتابة والتقارب' },
    complexes: { ptsFr: '3 à 3,5 pts', ptsAr: '3 إلى 3.5 ن', descFr: 'Formes trigonométrique/exponentielle & transformations géométriques', descAr: 'الشكل المثلثي والأسي والتحويلات الهندسية' },
    geometrie: { ptsFr: '3 pts', ptsAr: '3 ن', descFr: 'Produit scalaire & vectoriel, équations de plans & sphères', descAr: 'الجداء السلمي والمتجهي، المستوى والفلكة' },
    probabilites: { ptsFr: '2,5 à 3 pts', ptsAr: '2.5 إلى 3 ن', descFr: 'Dénombrement, probabilités conditionnelles & loi binomiale', descAr: 'السحب، الاحتمالات الشرطية والمتغير العشوائي' },
    arithmetique: { ptsFr: '3 pts', ptsAr: '3 ن', descFr: 'Divisibilité, congruences, PGCD, Bézout & Gauss (SM)', descAr: 'القابلية للقسمة، الموافقات وبوزو (ع.ر)' },
    structures: { ptsFr: '3,5 pts', ptsAr: '3.5 ن', descFr: 'Lois de composition internes, groupes, anneaux & corps (SM)', descAr: 'قوانين التركيب الداخلية والبنيات الجبرية' },
  };
  const backCoverPillarsHtml = NATIONAL_EXAM_DOMAINS
    .filter(d => d.id !== 'all' && (domainCounts[d.id] || ['analysis', 'suites', 'complexes', 'geometrie', 'probabilites'].includes(d.id)))
    .map(d => {
      const metaP = pillarWeights[d.id] || { ptsFr: '', ptsAr: '', descFr: '', descAr: '' };
      const count = domainCounts[d.id] || 0;
      return `<div class="bc-pillar-card" style="border-top-color:${d.color};">
        <div class="bc-pillar-top">
          <span class="bc-pillar-title" style="color:${d.color};">${d.icon} ${esc(coverIsArabic ? d.labelAr : d.labelFr)}</span>
          <span class="bc-pillar-badge">${esc(coverIsArabic ? metaP.ptsAr : metaP.ptsFr)}${count ? ` • ${count}` : ''}</span>
        </div>
        <div class="bc-pillar-desc">${esc(coverIsArabic ? metaP.descAr : metaP.descFr)}</div>
      </div>`;
    })
    .join('');

  const barcodeCode = `978-9920-${String(minYear).slice(-2)}${String(maxYear).slice(-2)}-${String(totalExercises).padStart(2, '0')}`;
  const barcodeBars = [2, 1, 2, 3, 1, 1, 2, 1, 3, 2, 1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 1, 2, 3, 1, 2, 1, 2, 1, 3, 2, 1, 2];
  let bx = 2;
  const barcodeRects = barcodeBars.map((w, idx) => {
    const rect = idx % 2 === 0 ? `<rect x="${bx}" y="2" width="${w * 1.4}" height="34" fill="#0b2c52"/>` : '';
    bx += w * 1.4 + 1.1;
    return rect;
  }).join('');
  const barcodeSvgHtml = `<svg width="138" height="46" viewBox="0 0 ${Math.ceil(bx + 4)} 46" xmlns="http://www.w3.org/2000/svg" aria-label="Barcode">
    ${barcodeRects}
    <text x="${Math.ceil(bx / 2)}" y="44" text-anchor="middle" font-family="monospace" font-size="7.5" font-weight="700" fill="#334155">${esc(barcodeCode)}</text>
  </svg>`;

  const getExamTotalPoints = (exam) => {
    let sum = 0;
    (exam.sections || []).forEach(sec => {
      const val = parseFloat(sec.points || sec.title?.match(/\((\d+(?:[.,]\d+)?)\s*(?:pt|pts|ن)\)/i)?.[1]?.replace(',', '.') || 0);
      if (!Number.isNaN(val) && val > 0) sum += val;
    });
    const total = sum > 0 ? sum : 20;
    return Number.isInteger(total) ? `${total}` : total.toFixed(1).replace(/\.0$/, '');
  };

  const primeSettings = {
    ...getGlobalPrimeSettings(),
    teacher: profName,
    academicYear,
    ministryLogo,
  };

  // Pre-build each exam's exact layout entry using the authentic Official or DEVOIR PRIME engine
  const examEntries = await Promise.all(
    processedExams.map(async (exam) => {
      const filteredPayload = {
        ...exam,
        title: coverIsArabic ? (exam.title || exam.titleFr) : (exam.titleFr || exam.title),
        sections: exam.sections,
        content: {
          ...(exam.content || {}),
          sections: exam.sections,
          ...(isThematic ? { devoir_prime_exercises: undefined } : {}),
        },
        ...(isThematic ? { devoir_prime_exercises: undefined } : {}),
      };

      if (isPrimeLayout) {
        return buildDevoirPrimeBookEntry(filteredPayload, {
          showSolutions,
          showQR: false,
          settings: primeSettings,
        });
      }
      return buildNationalExamBookEntry(filteredPayload, {
        showSolutions,
        showQR: false,
        isThematic,
        ministryLogo,
      });
    })
  );

  return `<!DOCTYPE html>
<html lang="${coverIsArabic ? 'ar' : 'fr'}" dir="ltr">
<head>
  <meta charset="UTF-8">
  <title>${esc(bookDocTitle)}</title>
  
  <!-- Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Amiri:ital,wght@0,400;0,700;1,400&family=Playfair+Display:wght@700;800;900&family=Tajawal:wght@400;500;700;800;900&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400&family=Kalam:wght@400;700&family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap" rel="stylesheet">
  <link href="https://cdn.jsdelivr.net/gh/dreampulse/computer-modern-web-font@master/fonts.css" rel="stylesheet">
  
  <!-- KaTeX CSS & JS -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script>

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
    html, body {
      margin: 0;
      padding: 0;
    }
    body {
      background: #cbd5e1;
      color: #0f172a;
      font-family: 'Inter', 'Cairo', 'Segoe UI', Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
    }

    /* Print Toolbar (Screen Only) */
    .screen-toolbar {
      position: sticky;
      top: 0;
      left: 0;
      right: 0;
      background: #005086;
      color: #ffffff;
      padding: 0.75rem 1.5rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 4px 20px rgba(0,0,0,0.15);
      z-index: 99999;
      font-family: 'Cairo', sans-serif;
    }
    .screen-toolbar button {
      background: #ffffff;
      color: #005086;
      border: none;
      border-radius: 99px;
      padding: 0.5rem 1.4rem;
      font-size: 0.95rem;
      font-weight: 800;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    }
    .screen-toolbar button:hover {
      background: #f0fdf4;
      color: #059669;
    }

    /* Main Screen Page Stack */
    .book-pages-flow {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
      padding: 18px 0 40px;
    }

    /* Fixed Full A4 Sheet Container (Index + Exam Pages) */
    .book-sheet {
      width: 210mm;
      height: 297mm;
      background: #ffffff;
      padding: 10mm 12mm 11mm 12mm;
      box-shadow: 0 10px 32px rgba(15, 23, 42, 0.16);
      display: flex;
      flex-direction: column;
      position: relative;
      overflow: hidden;
      flex-shrink: 0;
      page-break-after: always;
      break-after: page;
    }
    .book-sheet-official {
      font-family: 'Computer Modern Serif', 'STIX Two Text', 'Times New Roman', Georgia, serif;
      font-size: 10.8pt;
      line-height: 1.56;
    }
    .book-sheet-prime {
      font-family: 'STIX Two Text', 'Times New Roman', 'Tajawal', serif;
      font-size: 13.5px;
      line-height: 1.45;
      color: #000000;
    }
    .book-sheet-body {
      display: block;
      width: 100%;
    }
    .book-sheet .dp-line-controls {
      display: none !important;
    }

    /* Hidden Staging Containers for Exact Pagination */
    .book-exam-staging {
      position: absolute;
      left: -99999px;
      top: 0;
      width: 186mm;
      visibility: hidden;
      pointer-events: none;
    }
    .book-exam-pages-root {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
    }

    /* ═══════════════════════════════════════════════════════════════════
       ROYAL MOROCCAN EDITION COVER, DIVIDER & BACK COVER PAGES (FULL A4)
       ═══════════════════════════════════════════════════════════════════ */
    .book-cover-page,
    .book-back-cover-page,
    .book-exam-divider-page {
      width: 210mm;
      height: 297mm;
      position: relative;
      background: linear-gradient(170deg, #ffffff 0%, #f8fafc 58%, #eef4fb 100%);
      padding: 0;
      display: flex;
      flex-direction: row;
      margin: 0;
      box-sizing: border-box;
      overflow: hidden;
      flex-shrink: 0;
      box-shadow: 0 22px 55px rgba(15, 23, 42, 0.16);
      border: 1px solid #cbd5e1;
      page-break-after: always;
      break-after: page;
    }
    .book-back-cover-page {
      flex-direction: row-reverse;
      background: linear-gradient(170deg, #f8fafc 0%, #ffffff 48%, #edf3fa 100%);
    }
    .book-last-printed-page {
      page-break-after: auto !important;
      break-after: auto !important;
    }

    @media print {
      .screen-toolbar,
      .book-exam-staging {
        display: none !important;
      }
      html, body {
        width: 210mm !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      .book-pages-flow,
      .book-exam-pages-root {
        display: block !important;
        padding: 0 !important;
        gap: 0 !important;
        width: 210mm !important;
      }
      .book-cover-page,
      .book-back-cover-page,
      .book-exam-divider-page,
      .book-sheet {
        width: 210mm !important;
        height: 297mm !important;
        margin: 0 !important;
        box-shadow: none !important;
        border: none !important;
      }
      .book-index-page {
        width: 210mm !important;
        min-height: 297mm !important;
        margin: 0 !important;
        box-shadow: none !important;
        border: none !important;
      }
    }
    .cover-spine-bar {
      width: 9mm;
      flex-shrink: 0;
      background: linear-gradient(180deg, #091d36 0%, #0d3666 50%, #091d36 100%);
      position: relative;
    }
    .cover-spine-gold {
      width: 1.8mm;
      flex-shrink: 0;
      background: linear-gradient(180deg, #b48a28 0%, #eab308 50%, #b48a28 100%);
    }
    .cover-main-canvas {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 11mm 13mm 11mm 12mm;
      position: relative;
      z-index: 2;
      text-align: center;
    }
    .cover-watermark-bg {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      opacity: 0.045;
      background-image:
        radial-gradient(circle at 85% 22%, #005086 0%, transparent 45%),
        radial-gradient(circle at 18% 78%, #b48a28 0%, transparent 42%);
    }
    .cover-math-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 0;
      opacity: 0.25;
      background-image:
        linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px);
      background-size: 10mm 10mm;
    }
    .cover-header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
      border: 1px solid #dbe4f0;
      border-top: 3px solid #0b2c52;
      border-radius: 12px;
      padding: 0.75rem 1.15rem;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
      direction: rtl;
      font-family: 'Amiri', 'Cairo', serif;
    }
    .cover-ministry-block {
      text-align: center;
      flex: 1;
      padding: 0 0.75rem;
    }
    .cover-ministry-title {
      font-size: 1.05rem;
      font-weight: 800;
      color: #0b2c52;
      margin: 0;
      line-height: 1.35;
    }
    .cover-hero-band {
      background: linear-gradient(135deg, #08203e 0%, #0d3b70 55%, #124d8c 100%);
      color: #ffffff;
      border-radius: 16px;
      padding: 2rem 1.75rem 1.85rem;
      position: relative;
      overflow: hidden;
      box-shadow: 0 14px 32px rgba(8, 32, 62, 0.2);
      border-bottom: 4px solid #d4af37;
    }
    .cover-hero-band::after {
      content: '';
      position: absolute;
      top: -45px;
      right: -45px;
      width: 180px;
      height: 180px;
      border-radius: 50%;
      border: 24px solid rgba(255, 255, 255, 0.05);
      pointer-events: none;
    }
    .cover-center-badge {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.35rem 1.2rem;
      background: rgba(212, 175, 55, 0.18);
      border: 1px solid rgba(234, 179, 8, 0.65);
      border-radius: 99px;
      font-size: 0.78rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #fde68a;
      margin: 0 auto;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-main-title {
      font-family: 'Playfair Display', 'Plus Jakarta Sans', 'Cairo', serif;
      font-size: 2.25rem;
      font-weight: 900;
      color: #ffffff;
      line-height: 1.22;
      margin: 1rem auto 0.65rem;
      text-wrap: balance;
      letter-spacing: -0.01em;
    }
    .cover-subtitle {
      font-size: 1.02rem;
      font-weight: 600;
      color: #dbeafe;
      margin: 0 auto;
      max-width: 90%;
      line-height: 1.5;
    }
    .cover-branch-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 1.15rem;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.25);
      color: #ffffff;
      padding: 0.42rem 1.15rem;
      border-radius: 10px;
      font-size: 0.92rem;
      font-weight: 700;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-thematic-pill {
      display: inline-block;
      margin-top: 0.85rem;
      background: linear-gradient(135deg, #d97706, #f59e0b);
      color: #ffffff;
      padding: 0.4rem 1.35rem;
      border-radius: 99px;
      font-size: 0.92rem;
      font-weight: 800;
      box-shadow: 0 4px 12px rgba(217, 119, 6, 0.3);
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-stats-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.85rem;
      margin: 1.15rem 0 0;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-stat-box {
      border: 1px solid #dbe4f0;
      border-top: 3px solid #0b2c52;
      border-radius: 12px;
      padding: 0.9rem 0.75rem;
      background: #ffffff;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
    }
    .cover-stat-number {
      font-size: 1.65rem;
      font-weight: 900;
      color: #0b2c52;
      line-height: 1.1;
    }
    .cover-stat-label {
      font-size: 0.74rem;
      color: #475569;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin-top: 0.35rem;
    }
    .cover-domains-panel {
      background: #ffffff;
      border: 1px solid #dbe4f0;
      border-radius: 12px;
      padding: 0.85rem 1rem;
      margin-top: 0.85rem;
      text-align: center;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.03);
    }
    .cover-domains-heading {
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #64748b;
      margin-bottom: 0.55rem;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-domains-list {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.4rem;
    }
    .cover-domain-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.28rem 0.7rem;
      border-radius: 8px;
      border: 1px solid;
      font-size: 0.76rem;
      font-weight: 700;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .cover-footer-card {
      border: 1px solid #cbd5e1;
      border-left: 4px solid #d4af37;
      border-radius: 14px;
      padding: 0.95rem 1.35rem;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.06);
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }

    /* Back Cover Components */
    .bc-top-banner {
      background: linear-gradient(135deg, #08203e 0%, #0d3b70 65%, #124d8c 100%);
      color: #ffffff;
      border-radius: 14px;
      padding: 1.35rem 1.5rem;
      border-bottom: 3.5px solid #d4af37;
      box-shadow: 0 10px 26px rgba(8, 32, 62, 0.16);
      text-align: start;
    }
    .bc-synopsis-box {
      background: #ffffff;
      border: 1px solid #dbe4f0;
      border-inline-start: 4px solid #0b2c52;
      border-radius: 12px;
      padding: 1rem 1.25rem;
      text-align: start;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
      font-size: 0.88rem;
      line-height: 1.65;
      color: #334155;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .bc-pillars-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.65rem;
      margin-top: 0.75rem;
    }
    .bc-pillar-card {
      background: #ffffff;
      border: 1px solid #dbe4f0;
      border-top: 3px solid #0b2c52;
      border-radius: 10px;
      padding: 0.7rem 0.85rem;
      text-align: start;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .bc-pillar-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      margin-bottom: 0.25rem;
    }
    .bc-pillar-title {
      font-size: 0.82rem;
      font-weight: 800;
    }
    .bc-pillar-badge {
      font-size: 0.68rem;
      font-weight: 800;
      background: #f1f5f9;
      color: #334155;
      padding: 1px 6px;
      border-radius: 99px;
      white-space: nowrap;
    }
    .bc-pillar-desc {
      font-size: 0.73rem;
      color: #64748b;
      line-height: 1.4;
    }
    .bc-strengths-strip {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0.45rem 0.9rem;
      background: rgba(11, 44, 82, 0.04);
      border: 1px solid #dbe4f0;
      border-radius: 12px;
      padding: 0.85rem 1.15rem;
      text-align: start;
      font-size: 0.79rem;
      font-weight: 700;
      color: #0b2c52;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }
    .bc-imprint-bar {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-top: 3px solid #d4af37;
      border-radius: 14px;
      padding: 0.85rem 1.2rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.05);
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
    }

    /* ═══════════════════════════════════════════════════════════════════
       TABLE OF CONTENTS / INDEX PAGE (MATCHING BOOK EDITORIAL SPINE)
       ═══════════════════════════════════════════════════════════════════ */
    .book-index-page {
      width: 210mm;
      min-height: 297mm;
      position: relative;
      background: linear-gradient(170deg, #ffffff 0%, #f8fafc 58%, #eef4fb 100%);
      padding: 0;
      display: flex;
      flex-direction: row;
      box-sizing: border-box;
      font-family: 'Plus Jakarta Sans', 'Cairo', sans-serif;
      box-shadow: 0 22px 55px rgba(15, 23, 42, 0.16);
      border: 1px solid #cbd5e1;
      page-break-after: always;
      break-after: page;
    }
    .index-main-canvas {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 11mm 13mm 10mm 12mm;
      position: relative;
      z-index: 2;
    }
    .index-hero-banner {
      background: linear-gradient(135deg, #08203e 0%, #0d3b70 65%, #124d8c 100%);
      color: #ffffff;
      border-radius: 14px;
      padding: 1.05rem 1.35rem;
      border-bottom: 3.5px solid #d4af37;
      box-shadow: 0 10px 26px rgba(8, 32, 62, 0.16);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      margin-bottom: 0.9rem;
    }
    .index-hero-stats {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      flex-shrink: 0;
    }
    .index-stat-pill {
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.25);
      border-radius: 99px;
      padding: 0.3rem 0.72rem;
      font-size: 0.75rem;
      font-weight: 800;
      color: #ffffff;
      white-space: nowrap;
    }
    .index-domains-bar {
      background: #ffffff;
      border: 1px solid #dbe4f0;
      border-radius: 12px;
      padding: 0.6rem 0.9rem;
      margin-bottom: 0.9rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      box-shadow: 0 3px 10px rgba(15, 23, 42, 0.03);
    }
    .index-cards-list {
      display: flex;
      flex-direction: column;
      gap: 0.62rem;
      margin-bottom: auto;
    }
    .index-entry-card {
      background: rgba(255, 255, 255, 0.96);
      border: 1px solid #dbe4f0;
      border-inline-start: 4.5px solid #0b2c52;
      border-radius: 11px;
      padding: 0.65rem 0.9rem;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.85rem;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.04);
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .index-entry-numbox {
      width: 54px;
      flex-shrink: 0;
      text-align: center;
      background: linear-gradient(160deg, #0b2c52 0%, #005086 100%);
      color: #ffffff;
      border-radius: 9px;
      padding: 0.4rem 0.25rem;
      border-bottom: 2.5px solid #d4af37;
    }
    .index-entry-num {
      font-size: 0.68rem;
      font-weight: 800;
      color: #fde68a;
      letter-spacing: 0.05em;
    }
    .index-entry-year {
      font-size: 1.05rem;
      font-weight: 900;
      line-height: 1.15;
    }
    .index-entry-body {
      flex: 1;
      min-width: 0;
      text-align: start;
    }
    .index-entry-title-row {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      flex-wrap: wrap;
      margin-bottom: 0.2rem;
    }
    .index-entry-title {
      font-size: 0.9rem;
      font-weight: 800;
      color: #0b2c52;
      line-height: 1.28;
    }
    .index-session-badge {
      font-size: 0.68rem;
      font-weight: 800;
      padding: 1px 7px;
      border-radius: 99px;
      white-space: nowrap;
    }
    .index-entry-branch {
      font-size: 0.74rem;
      color: #475569;
      font-weight: 600;
      margin-bottom: 0.32rem;
    }
    .index-entry-domains {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
    }
    .index-domain-tag {
      display: inline-flex;
      align-items: center;
      gap: 0.22rem;
      font-size: 0.69rem;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 99px;
      border: 1px solid;
      white-space: nowrap;
    }
    .index-entry-meta {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.28rem;
      flex-shrink: 0;
      min-width: 88px;
      text-align: end;
    }
    .index-page-pill {
      background: #0b2c52;
      color: #fcd34d;
      font-size: 0.75rem;
      font-weight: 900;
      padding: 2px 9px;
      border-radius: 99px;
      white-space: nowrap;
      letter-spacing: 0.03em;
    }
    .index-footer-bar {
      margin-top: 0.85rem;
      padding-top: 0.65rem;
      border-top: 1.5px solid #dbe4f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.75rem;
      font-weight: 700;
      color: #64748b;
    }

    /* ═══════════════════════════════════════════════════════════════════
       EXAMS & EXERCISES STYLES (AUTHENTIC OFFICIAL + DEVOIR PRIME)
       ═══════════════════════════════════════════════════════════════════ */
    .katex { font-size: 1.02em; }
    .katex-display {
      margin: 0.4em 0 !important;
      max-width: 100%;
      overflow-x: auto;
      overflow-y: hidden;
    }
    ${NE_SHARED_BOOK_CSS}
    ${DP_SHARED_BOOK_CSS}

    /* ═══════════════════════════════════════════════════════════════════
       EXAM SEPARATOR / TITLE DIVIDER COVER PAGE
       ═══════════════════════════════════════════════════════════════════ */
    .divider-canvas {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 13mm 15mm 12mm 14mm;
      position: relative;
      z-index: 2;
    }
    .divider-watermark-num {
      position: absolute;
      top: 50%;
      right: 14mm;
      transform: translateY(-54%);
      font-family: 'Plus Jakarta Sans', 'Amiri', serif;
      font-size: 14.5rem;
      font-weight: 900;
      line-height: 0.85;
      color: #0b2c52;
      opacity: 0.045;
      pointer-events: none;
      user-select: none;
      z-index: 0;
    }
    .divider-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      position: relative;
      z-index: 2;
      padding-bottom: 0.7rem;
      border-bottom: 1.5px solid #dbe4f0;
    }
    .divider-num-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      background: #0b2c52;
      color: #ffffff;
      padding: 0.42rem 1rem;
      border-radius: 99px;
      font-size: 0.85rem;
      font-weight: 800;
      letter-spacing: 0.04em;
      box-shadow: 0 4px 12px rgba(11, 44, 82, 0.18);
    }
    .divider-format-tag {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.35rem 0.85rem;
      border-radius: 99px;
      font-size: 0.78rem;
      font-weight: 800;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0b2c52;
    }
    .divider-hero-card {
      position: relative;
      z-index: 2;
      margin: auto 0;
      background: rgba(255, 255, 255, 0.94);
      border: 1.5px solid #cbd5e1;
      border-top: 5px solid #0b2c52;
      border-radius: 18px;
      padding: 2rem 2rem 1.75rem;
      text-align: center;
      box-shadow: 0 18px 42px rgba(11, 44, 82, 0.08);
    }
    .divider-hero-card::before,
    .divider-hero-card::after {
      content: '';
      position: absolute;
      width: 24px;
      height: 24px;
      border-color: #b48a28;
      border-style: solid;
      pointer-events: none;
    }
    .divider-hero-card::before {
      bottom: 10px;
      left: 10px;
      border-width: 0 0 2.5px 2.5px;
      border-bottom-left-radius: 6px;
    }
    .divider-hero-card::after {
      bottom: 10px;
      right: 10px;
      border-width: 0 2.5px 2.5px 0;
      border-bottom-right-radius: 6px;
    }
    .divider-session-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.55rem;
      flex-wrap: wrap;
      margin-bottom: 1.1rem;
    }
    .divider-session-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.32rem 0.95rem;
      border-radius: 99px;
      font-size: 0.84rem;
      font-weight: 800;
    }
    .divider-year-badge {
      display: inline-flex;
      align-items: center;
      padding: 0.32rem 0.95rem;
      border-radius: 99px;
      background: linear-gradient(135deg, #0b2c52, #005086);
      color: #ffffff;
      font-size: 0.9rem;
      font-weight: 900;
      letter-spacing: 0.05em;
    }
    .divider-exam-title {
      font-family: 'Amiri', 'Plus Jakarta Sans', 'Cairo', serif;
      font-size: 2.35rem;
      font-weight: 900;
      line-height: 1.24;
      color: #0b2c52;
      margin: 0 auto 0.75rem;
      max-width: 96%;
    }
    .divider-exam-subtitle {
      font-size: 1.08rem;
      font-weight: 700;
      color: #005086;
      margin-bottom: 0.85rem;
    }
    .divider-gold-rule {
      width: 78px;
      height: 3.5px;
      margin: 0 auto 0.95rem;
      border-radius: 99px;
      background: linear-gradient(90deg, #b48a28, #eab308, #b48a28);
    }
    .divider-branch-pill {
      display: inline-block;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      color: #334155;
      padding: 0.38rem 1.05rem;
      border-radius: 99px;
      font-size: 0.88rem;
      font-weight: 700;
      margin-bottom: 1.45rem;
    }
    .divider-stats-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.65rem;
      margin-bottom: 1.35rem;
    }
    .divider-stat-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 0.65rem 0.5rem;
    }
    .divider-stat-val {
      font-size: 1.15rem;
      font-weight: 900;
      color: #0b2c52;
      line-height: 1.2;
    }
    .divider-stat-lbl {
      font-size: 0.72rem;
      font-weight: 700;
      color: #64748b;
      margin-top: 2px;
    }
    .divider-toc-card {
      text-align: left;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 0.85rem 1rem;
    }
    .divider-toc-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.45rem 0.75rem;
      margin-top: 0.55rem;
    }
    .divider-toc-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 0.38rem 0.6rem;
      font-size: 0.76rem;
      font-weight: 700;
      color: #1e293b;
    }
    .divider-bottom-strip {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1.5px solid #dbe4f0;
      padding-top: 0.7rem;
      font-size: 0.76rem;
      font-weight: 700;
      color: #64748b;
    }

  </style>
</head>
<body class="${showSolutions ? '' : 'hide-solutions'}">

  <!-- Screen Floating Actions -->
  <div class="screen-toolbar">
    <div style="display:flex; align-items:center; gap:0.75rem;">
      <span style="font-size:1.4rem;">📘</span>
      <div>
        <strong style="font-size:1.1rem; display:block;">${esc(title)}</strong>
        <span style="font-size:0.82rem; opacity:0.85;">المصنف الشامل للامتحانات الوطنية (${yearsRangeStr}) — عدد التمارين: ${totalExercises} • <strong>${isPrimeLayout ? '✨ PRIME' : '🏛️ OFFICIAL'}</strong></span>
      </div>
    </div>
    <div style="display:flex; gap:0.75rem;">
      <button onclick="window.print()">
        <span>🖨️ طباعة وتحميل الكتاب (PDF)</span>
      </button>
      <button onclick="window.close()" style="background:rgba(255,255,255,0.15); color:#fff; border:1px solid rgba(255,255,255,0.4);">
        <span>إغلاق</span>
      </button>
    </div>
  </div>

  <div class="book-pages-flow">

  ${includeCover ? `
  <!-- ═══════════════════════════════════════════════════════════════════
       1. ROYAL MOROCCAN EDITION COVER PAGE
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="book-cover-page">
    <div class="cover-spine-bar"></div>
    <div class="cover-spine-gold"></div>
    <div class="cover-main-canvas">
      <div class="cover-watermark-bg"></div>
      <div class="cover-math-grid"></div>

      <!-- Top Official Ministry Header Card -->
      <div class="cover-header-row" style="position:relative; z-index:2;">
        <div style="width:118px; text-align:right; font-size:0.78rem; font-weight:700; color:#0b2c52; line-height:1.45;">
          المملكة المغربية<br/>
          <span dir="ltr" style="unicode-bidi:isolate; font-family:'Plus Jakarta Sans',sans-serif; font-size:0.72rem; color:#475569;">Royaume du Maroc</span>
        </div>
        <div class="cover-ministry-block">
          ${ministryLogo ? `<img src="${esc(ministryLogo)}" alt="Logo du Ministère" style="max-height:50px;max-width:190px;width:auto;height:auto;object-fit:contain;margin-bottom:3px;" />` : `<svg width="46" height="46" viewBox="0 0 100 100" fill="none" style="margin-bottom:3px;">
            <circle cx="50" cy="50" r="46" stroke="#0b2c52" stroke-width="2.5" fill="none" />
            <path d="M40 22 Q50 14 60 22 L57 26 Q50 19 43 26 Z" fill="#b48a28" />
            <circle cx="50" cy="15" r="3" fill="#b48a28" />
            <path d="M34 30 Q50 32 66 30 Q66 58 50 68 Q34 58 34 30 Z" stroke="#0b2c52" stroke-width="2" fill="#ffffff" />
            <path d="M50 36 L53 44 L61 44 L55 49 L57 57 L50 52 L43 57 L45 49 L39 44 L47 44 Z" stroke="#b48a28" stroke-width="1.5" fill="#b48a28" fill-opacity="0.25" />
            <circle cx="50" cy="30" r="3.5" fill="#0b2c52" />
            <path d="M30 74 Q50 80 70 74 Q60 84 50 82 Q40 84 30 74 Z" stroke="#0b2c52" stroke-width="1.5" fill="#0b2c52" />
          </svg>`}
          <h2 class="cover-ministry-title">وزارة التربية الوطنية والتعليم الأولي والرياضة</h2>
          <span style="font-size:0.75rem; color:#64748b; font-weight:700;">المركز الوطني للتقويم والامتحانات والتوجيه</span>
        </div>
        <div style="width:118px; text-align:left; font-size:0.78rem; font-weight:700; color:#0b2c52; line-height:1.45;">
          مادة الرياضيات<br/>
          <span dir="ltr" style="unicode-bidi:isolate; font-family:'Plus Jakarta Sans',sans-serif; font-size:0.72rem; color:#475569;">Mathématiques</span>
        </div>
      </div>

      <!-- Centerpiece Royal Navy Editorial Hero & Stats -->
      <div style="position:relative; z-index:2; margin:auto 0; padding:0.75rem 0;" dir="${coverDir}">
        <div class="cover-hero-band">
          <div class="cover-center-badge">
            <span>${coverIsArabic ? '★ الطبعة الرسمية المعتمدة للمراجعة والتحضير للبكالوريا ★' : '★ ÉDITION OFFICIELLE • PRÉPARATION AU BACCALAURÉAT ★'}</span>
          </div>

          <h1 class="cover-main-title">${esc(title)}</h1>
          <div class="cover-subtitle">${esc(subtitle)}</div>

          ${isThematic ? `
            <div class="cover-thematic-pill">
              ${coverIsArabic
          ? `🎯 مصنف موضوعاتي : ${esc(selectedDomainObj.labelAr)}`
          : `🎯 Cahier Thématique : ${esc(selectedDomainObj.labelFr)}`}
            </div>
          ` : ''}

          <div>
            <span class="cover-branch-pill">
              ${coverIsArabic ? 'السلك : ' : 'Filière : '}<span dir="auto" style="unicode-bidi:isolate; margin-inline-start:4px;">${esc(branch)}</span>
            </span>
          </div>
        </div>

        <!-- 3 KPI Stats -->
        <div class="cover-stats-grid" dir="${coverDir}">
          <div class="cover-stat-box">
            <div class="cover-stat-number" dir="ltr" style="unicode-bidi:isolate;">${yearsRangeStr}</div>
            <div class="cover-stat-label">${coverIsArabic ? 'السنوات المشمولة' : 'Période couverte'}</div>
          </div>
          <div class="cover-stat-box">
            <div class="cover-stat-number">${processedExams.length}</div>
            <div class="cover-stat-label">${coverIsArabic ? 'امتحان وطني موحد' : (processedExams.length > 1 ? 'Examens nationaux' : 'Examen national')}</div>
          </div>
          <div class="cover-stat-box">
            <div class="cover-stat-number">${totalExercises}</div>
            <div class="cover-stat-label">${coverIsArabic ? 'تمرين ومسألة شاملة' : 'Exercices &amp; Problèmes'}</div>
          </div>
        </div>

        ${coverDomainBadgesHtml ? `
        <div class="cover-domains-panel" dir="${coverDir}">
          <div class="cover-domains-heading">${coverIsArabic ? 'المجالات العلمية المضمنة' : 'Composantes &amp; Domaines inclus'}</div>
          <div class="cover-domains-list">${coverDomainBadgesHtml}</div>
        </div>
        ` : ''}
      </div>

      <!-- Footer Profile & QR Seal Card -->
      <div class="cover-footer-card" dir="${coverDir}" style="position:relative; z-index:2;">
        <div style="display:flex; align-items:center; gap:1rem; text-align:${coverIsArabic ? 'right' : 'left'};">
          ${qrCodeDataUrl ? `
            <div style="padding:4px; background:#fff; border:1px solid #cbd5e1; border-radius:10px; box-shadow:0 2px 8px rgba(0,0,0,0.05); flex-shrink:0;">
              <img src="${qrCodeDataUrl}" alt="QR Code" style="width:68px; height:68px; display:block; border-radius:6px;" />
            </div>` : ''}
          <div>
            <div style="font-size:1.05rem; font-weight:900; color:#0b2c52;">${esc(profName)}</div>
            <div style="font-size:0.82rem; color:#475569; font-weight:700; margin-top:2px;">
              ${coverIsArabic ? 'الموسم الدراسي :' : 'Année scolaire :'} <span dir="ltr" style="unicode-bidi:isolate;">${esc(academicYear)}</span>
            </div>
            <div style="font-size:0.76rem; color:${showSolutions ? '#059669' : '#0369a1'}; font-weight:800; margin-top:4px;">
              ${coverIsArabic
        ? (showSolutions ? '✓ مصحوب بالحلول النموذجية المفصلة وسلم التنقيط' : '• مواضيع الامتحانات الرسمية للتدريب الفعلي')
        : (showSolutions ? '✓ Avec corrigés détaillés &amp; barème officiel' : '• Sujets officiels d\'entraînement')}
            </div>
          </div>
        </div>
        <div style="text-align:${coverIsArabic ? 'left' : 'right'}; font-size:0.75rem; color:#475569; font-weight:700; direction:ltr; line-height:1.45; border-${coverIsArabic ? 'right' : 'left'}:1px solid #e2e8f0; padding-${coverIsArabic ? 'right' : 'left'}:1rem;">
          <div style="color:#0b2c52; font-weight:900; letter-spacing:0.05em;">L&apos;CONQ &bull; GAMACO</div>
          <div>Collection Annales BIOF</div>
          <div style="color:#b48a28; font-weight:800;">Mathématiques 2ème Bac</div>
        </div>
      </div>
    </div>
  </div>
  ` : ''}

  ${includeIndex ? `
  <!-- ═══════════════════════════════════════════════════════════════════
       2. TABLE OF CONTENTS / INDEX PAGE
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="book-index-page">
    <div class="cover-spine-bar"></div>
    <div class="cover-spine-gold"></div>
    <div class="index-main-canvas" dir="${coverDir}">
      <div class="cover-watermark-bg"></div>
      <div class="cover-math-grid"></div>

      <div style="position:relative; z-index:2; flex:1; display:flex; flex-direction:column;">
        <!-- Editorial Top Banner -->
        <div class="index-hero-banner">
          <div style="text-align:start;">
            <div style="font-size:0.7rem; font-weight:800; letter-spacing:0.08em; color:#fde68a; text-transform:uppercase;">
              ${coverIsArabic ? `الفهرس العام • ${yearsRangeStr}` : `SOMMAIRE GÉNÉRAL • ${yearsRangeStr}`}
            </div>
            <h2 style="margin:0.2rem 0 0; font-size:1.38rem; font-weight:900; color:#ffffff; line-height:1.22;">
              ${coverIsArabic ? '📑 فهرس الامتحانات والمواضيع المضمنة' : '📑 Table des Matières & Répertoire des Sujets'}
            </h2>
          </div>
          <div class="index-hero-stats" dir="ltr">
            <span class="index-stat-pill">${processedExams.length} ${coverIsArabic ? 'امتحان' : (processedExams.length > 1 ? 'Examens' : 'Examen')}</span>
            <span class="index-stat-pill">${totalExercises} ${coverIsArabic ? 'تمرين' : 'Exercices'}</span>
            <span class="index-stat-pill" style="background:rgba(212,175,55,0.22); border-color:rgba(253,230,138,0.45); color:#fde68a;">
              ${isPrimeLayout ? '✨ PRIME' : '🏛️ OFFICIAL'}
            </span>
          </div>
        </div>

        <!-- Domain Distribution Chips -->
        <div class="index-domains-bar">
          <span style="font-size:0.72rem; font-weight:800; color:#64748b; text-transform:uppercase; letter-spacing:0.04em; margin-inline-end:0.3rem;">
            ${coverIsArabic ? 'المجالات :' : 'Domaines :'}
          </span>
          ${NATIONAL_EXAM_DOMAINS.filter(d => d.id !== 'all' && domainCounts[d.id]).map(d => `
            <span style="background:${d.color}14; color:${d.color}; border:1px solid ${d.color}35; padding:0.2rem 0.62rem; border-radius:99px; font-size:0.73rem; font-weight:800; white-space:nowrap;">
              ${d.icon} ${esc(coverIsArabic ? d.labelAr : d.labelFr)} <strong>(${domainCounts[d.id]})</strong>
            </span>
          `).join('')}
        </div>

        <!-- Chapter Cards -->
        <div class="index-cards-list">
          ${processedExams.map((exam, idx) => {
          const numStr = String(idx + 1).padStart(2, '0');
          const isRatt = exam.isRattrapage || /rattrapage|استدراك/i.test(`${exam.session} ${exam.title}`);
          const entryTitle = coverIsArabic ? (exam.title || exam.titleFr) : (exam.titleFr || exam.title);
          const entryBranch = coverIsArabic ? (exam.branch || exam.branchFr) : (exam.branchFr || exam.branch);
          const exTotalPts = getExamTotalPoints(exam);
          const doms = exam.domains.map(dId => {
            const dObj = NATIONAL_EXAM_DOMAINS.find(d => d.id === dId);
            return dObj
              ? `<span class="index-domain-tag" style="color:${dObj.color}; border-color:${dObj.color}38; background:${dObj.color}10;">${dObj.icon} ${esc(coverIsArabic ? dObj.labelAr : dObj.labelFr)}</span>`
              : '';
          }).join('');

          return `
              <div class="index-entry-card">
                <div class="index-entry-numbox" dir="ltr">
                  <div class="index-entry-num">N° ${numStr}</div>
                  <div class="index-entry-year">${esc(exam.year)}</div>
                </div>

                <div class="index-entry-body">
                  <div class="index-entry-title-row">
                    <span class="index-entry-title" dir="auto">${esc(entryTitle)}</span>
                    <span class="index-session-badge" style="background:${isRatt ? '#fef3c7' : '#dcfce7'}; color:${isRatt ? '#b45309' : '#047857'}; border:1px solid ${isRatt ? '#fde68a' : '#a7f3d0'};">
                      ${esc(coverIsArabic ? (isRatt ? 'استدراكية' : 'عادية') : (isRatt ? 'Rattrapage' : 'Normale'))}
                    </span>
                    <span class="index-session-badge" style="background:#f1f5f9; color:#334155; border:1px solid #cbd5e1;">
                      ${esc(exam.code || 'NS')}
                    </span>
                  </div>
                  <div class="index-entry-branch" dir="auto">${esc(entryBranch)}</div>
                  <div class="index-entry-domains">${doms || '—'}</div>
                </div>

                <div class="index-entry-meta" dir="ltr">
                  <span class="index-page-pill" data-toc-page-ex="${idx}">—</span>
                  <div style="font-size:0.73rem; font-weight:800; color:#334155; white-space:nowrap;">
                    ${exam.sections.length} ${coverIsArabic ? 'تمارين' : 'ex.'} &bull; ${esc(exTotalPts)} pts
                  </div>
                  <div style="font-size:0.71rem; font-weight:800; color:${exam.hasSolutions && showSolutions ? '#059669' : '#64748b'}; white-space:nowrap;">
                    ${exam.hasSolutions && showSolutions ? (coverIsArabic ? '✓ بالتصحيح' : '✓ Corrigé') : (coverIsArabic ? 'الموضوع فقط' : 'Sujet')}
                  </div>
                </div>
              </div>
            `;
        }).join('')}
        </div>
      </div>

      <!-- Bottom Imprint Strip -->
      <div class="index-footer-bar" style="position:relative; z-index:2;">
        <span>📘 ${esc(title)}</span>
        <span>${esc(profName)} &bull; <span dir="ltr" style="unicode-bidi:isolate;">${esc(academicYear)}</span></span>
      </div>
    </div>
  </div>
  ` : ''}

  <!-- ═══════════════════════════════════════════════════════════════════
       3. EXAMS & EXERCISES BODY
       ═══════════════════════════════════════════════════════════════════ -->
  ${processedExams.map((exam, exIdx) => {
          const exNumStr = String(exIdx + 1).padStart(2, '0');
          const totalExamsStr = String(processedExams.length).padStart(2, '0');
          const examTotalPts = getExamTotalPoints(exam);
          const isRatt = exam.isRattrapage || /rattrapage|استدراك/i.test(`${exam.session} ${exam.title}`);
          const heroTitle = coverIsArabic ? (exam.title || exam.titleFr) : (exam.titleFr || exam.title);
          const heroSub = coverIsArabic ? (exam.titleFr || exam.sessionFr) : (exam.session || exam.sessionFr);
          const heroBranch = coverIsArabic ? (exam.branch || exam.branchFr) : (exam.branchFr || exam.branch);

          const dividerHtml = includeExamDivider ? `
      <div class="book-exam-divider-page" data-divider-exam-idx="${exIdx}" id="divider-${exam.id}">
        <div class="cover-spine-bar"></div>
        <div class="cover-spine-gold"></div>
        <div class="divider-canvas">
          <div class="cover-watermark-bg"></div>
          <div class="cover-math-grid"></div>
          <div class="divider-watermark-num">${exNumStr}</div>

          <!-- Top Navigation & Format Pills -->
          <div class="divider-top-bar">
            <div style="display:flex; align-items:center; gap:0.55rem;">
              <span class="divider-num-pill">
                <span>${coverIsArabic ? 'الامتحان رقم' : 'EXAMEN N°'}</span>
                <span style="color:#fcd34d; font-size:0.95rem;">${exNumStr}</span>
                <span style="opacity:0.65;">/ ${totalExamsStr}</span>
              </span>
              <span class="divider-format-tag">
                ${isPrimeLayout ? '✨ DEVOIR PRIME' : '🏛️ OFFICIAL'}
              </span>
            </div>
            <span class="divider-format-tag" style="background:#f8fafc;">
              Code : <strong>${esc(exam.code || 'NS')}</strong>
            </span>
          </div>

          <!-- Hero Exam Title Card -->
          <div class="divider-hero-card" dir="${coverDir}">
            <div class="divider-session-row">
              <span class="divider-session-pill" style="background:${isRatt ? '#fef3c7' : '#dcfce7'}; color:${isRatt ? '#b45309' : '#047857'}; border:1px solid ${isRatt ? '#fde68a' : '#a7f3d0'};">
                ${isRatt ? '🔄' : '🎓'} ${esc(coverIsArabic ? (isRatt ? 'الدورة الاستدراكية' : 'الدورة العادية') : (isRatt ? 'Session de Rattrapage' : 'Session Normale'))}
              </span>
              <span class="divider-year-badge">${esc(exam.year)}</span>
            </div>

            <h2 class="divider-exam-title" dir="auto">${esc(heroTitle)}</h2>
            ${heroSub && heroSub !== heroTitle ? `<div class="divider-exam-subtitle" dir="auto">${esc(heroSub)}</div>` : ''}
            <div class="divider-gold-rule"></div>
            <div class="divider-branch-pill" dir="auto">🎯 ${esc(heroBranch)}</div>

            <!-- 4-Cell Key Exam Metadata -->
            <div class="divider-stats-grid" dir="ltr">
              <div class="divider-stat-box">
                <div class="divider-stat-val">${exam.sections.length}</div>
                <div class="divider-stat-lbl">${coverIsArabic ? 'عدد التمارين' : 'Exercices'}</div>
              </div>
              <div class="divider-stat-box">
                <div class="divider-stat-val">${esc(exam.durationFr || exam.duration)}</div>
                <div class="divider-stat-lbl">${coverIsArabic ? 'مدة الإنجاز' : 'Durée'}</div>
              </div>
              <div class="divider-stat-box">
                <div class="divider-stat-val">${esc(exam.coefficient)}</div>
                <div class="divider-stat-lbl">${coverIsArabic ? 'المعامل' : 'Coefficient'}</div>
              </div>
              <div class="divider-stat-box">
                <div class="divider-stat-val">${esc(examTotalPts)} pts</div>
                <div class="divider-stat-lbl">${coverIsArabic ? 'سلم التنقيط' : 'Barème Total'}</div>
              </div>
            </div>

            <!-- Exam Exercises Breakdown -->
            <div class="divider-toc-card" dir="${coverDir}">
              <div style="font-size:0.78rem; font-weight:900; color:#0b2c52; text-transform:uppercase; letter-spacing:0.04em;">
                ${coverIsArabic ? '📋 مكونات ومجالات هذا الموضوع :' : '📋 Architecture & Domaines de ce sujet :'}
              </div>
              <div class="divider-toc-grid" dir="ltr">
                ${exam.sections.map((sec, sIdx) => {
            const sTitle = (sec.title || `Exercice ${sIdx + 1}`).replace(/\*\*/g, '').trim();
            const dIds = detectExerciseDomains(sec, exam);
            const dObj = NATIONAL_EXAM_DOMAINS.find(d => d.id === dIds[0]);
            const pts = sec.points || sec.title?.match(/\((\d+(?:[.,]\d+)?)\s*(?:pt|pts|ن)\)/i)?.[1] || '';
            return `<div class="divider-toc-item">
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                      ${dObj ? dObj.icon : '📘'} ${esc(sTitle)}
                    </span>
                    ${pts ? `<span style="background:#eef4fb; color:#005086; padding:1px 6px; border-radius:99px; font-size:0.7rem; flex-shrink:0;">${esc(pts)} pts</span>` : ''}
                  </div>`;
          }).join('')}
              </div>
            </div>
          </div>

          <!-- Bottom Footer Strip -->
          <div class="divider-bottom-strip">
            <span>📘 ${esc(title)}</span>
            <span>${esc(profName)} • <span dir="ltr" style="unicode-bidi:isolate;">${esc(academicYear)}</span></span>
          </div>
        </div>
      </div>
    ` : '';

          return `
      ${dividerHtml}
      <div class="book-exam-pages-root" data-exam-idx="${exIdx}" data-layout="${layoutMode}" id="exam-${exam.id}"></div>
    `;
        }).join('')}

  ${includeBackCover ? `
  <!-- ═══════════════════════════════════════════════════════════════════
       4. ROYAL MOROCCAN BACK COVER PAGE (QUATRIÈME DE COUVERTURE)
       ═══════════════════════════════════════════════════════════════════ -->
  <div class="book-back-cover-page">
    <div class="cover-spine-bar"></div>
    <div class="cover-spine-gold"></div>
    <div class="cover-main-canvas" dir="${coverDir}">
      <div class="cover-watermark-bg"></div>
      <div class="cover-math-grid"></div>

      <!-- Top Editorial Header Banner -->
      <div class="bc-top-banner" style="position:relative; z-index:2;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; flex-wrap:wrap;">
          <div>
            <div style="font-size:0.72rem; font-weight:800; letter-spacing:0.08em; color:#fde68a; text-transform:uppercase;">
              ${coverIsArabic ? 'سلسلة حوليات البكالوريا المغربية • خيار فرنسية BIOF' : 'COLLECTION ANNALES OFFICIELLES • 2ÈME BACCALAURÉAT BIOF'}
            </div>
            <h2 style="margin:0.3rem 0 0; font-size:1.38rem; font-weight:900; color:#ffffff; font-family:'Playfair Display','Plus Jakarta Sans','Cairo',serif; line-height:1.25;">
              ${esc(title)}
            </h2>
          </div>
          <div style="text-align:${coverIsArabic ? 'left' : 'right'}; font-size:0.78rem; color:#dbeafe; font-weight:700; white-space:nowrap;">
            <span dir="ltr" style="unicode-bidi:isolate;">${yearsRangeStr}</span> &bull; ${processedExams.length} ${coverIsArabic ? 'امتحانات' : (processedExams.length > 1 ? 'Examens' : 'Examen')}
          </div>
        </div>
      </div>

      <!-- Center Synopsis, 5 Programme Pillars & Key Strengths -->
      <div style="position:relative; z-index:2; margin:auto 0; display:flex; flex-direction:column; gap:0.85rem;">
        <div class="bc-synopsis-box">
          <div style="font-size:0.82rem; font-weight:900; color:#0b2c52; text-transform:uppercase; letter-spacing:0.04em; margin-bottom:0.35rem;">
            ${coverIsArabic ? '📘 حول هذا المصنف التربوي' : '📘 À propos de cet ouvrage'}
          </div>
          ${coverIsArabic
        ? `يُعدّ هذا المصنف مرجعاً شاملاً وموثوقاً للتحضير الجيد لامتحان البكالوريا في مادة الرياضيات (${esc(branch)}). يضمّ مواضيع رسمية منتقاة (${yearsRangeStr}) مع سلم التنقيط المعتمد وتوزيع منهجي يغطي كافة المكونات الرسمية لتمكين المترشح من ضبط المنهجية واكتساب الدقة والسرعة يوم الامتحان.`
        : `Conçu selon les orientations pédagogiques officielles du Baccalauréat Marocain (<span dir="auto" style="unicode-bidi:isolate; font-weight:700;">${esc(branch)}</span>), ce recueil rassemble les sujets nationaux (<span dir="ltr" style="unicode-bidi:isolate;">${yearsRangeStr}</span>) accompagnés du barème détaillé et d'une classification rigoureuse par composantes officielles afin de maîtriser chaque compétence le jour J.`}
        </div>

        <div>
          <div style="font-size:0.74rem; font-weight:800; color:#475569; text-transform:uppercase; letter-spacing:0.06em; text-align:start; margin-bottom:0.2rem;">
            ${coverIsArabic ? '🎯 المكونات الرسمية للامتحان الوطني المغطاة' : '🎯 Architecture officielle du programme couverte'}
          </div>
          <div class="bc-pillars-grid">
            ${backCoverPillarsHtml}
          </div>
        </div>

        <div class="bc-strengths-strip">
          <div>${coverIsArabic ? '✓ مواضيع رسمية مطابقة للإطار المرجعي' : '✓ Sujets conformes au cadre référentiel'}</div>
          <div>${coverIsArabic ? (showSolutions ? '✓ حلول مفصلة ومنهجية مفتش تربوي' : '✓ مثالي للتدريب والاختبار الذاتي') : (showSolutions ? '✓ Corrigés rigoureux étape par étape' : '✓ Idéal pour l’entraînement intensif')}</div>
          <div>${coverIsArabic ? '✓ تصحيح سلم التنقيط بدقة لكل سؤال' : '✓ Barème détaillé par sous-question'}</div>
          <div>${coverIsArabic ? '✓ ربط رقمي مباشر عبر رمز الاستجابة QR' : '✓ Accès numérique rapide via QR Code'}</div>
        </div>
      </div>

      <!-- Bottom Publishing Imprint, Barcode & QR Seal -->
      <div class="bc-imprint-bar" style="position:relative; z-index:2;">
        <div style="display:flex; align-items:center; gap:0.85rem; text-align:start;">
          ${qrCodeDataUrl ? `
            <div style="padding:3px; background:#fff; border:1px solid #cbd5e1; border-radius:8px; flex-shrink:0;">
              <img src="${qrCodeDataUrl}" alt="QR Code" style="width:58px; height:58px; display:block;" />
            </div>` : ''}
          <div style="font-size:0.74rem; color:#475569; line-height:1.45;">
            <div style="font-size:0.88rem; font-weight:900; color:#0b2c52;">${esc(profName)}</div>
            <div>${coverIsArabic ? 'الموسم الدراسي :' : 'Édition :'} <strong dir="ltr" style="unicode-bidi:isolate;">${esc(academicYear)}</strong></div>
            <div style="font-size:0.7rem; color:#64748b;">&copy; ${new Date().getFullYear()} L&apos;CONQ &bull; GAMACO &mdash; ${coverIsArabic ? 'جميع الحقوق محفوظة' : 'Tous droits réservés'}</div>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; align-items:flex-end; justify-content:center; flex-shrink:0;" dir="ltr">
          ${barcodeSvgHtml}
        </div>
      </div>
    </div>
  </div>
  ` : ''}
  </div>

  <!-- Hidden Staging Containers for Exact Per-Exam A4 DOM Pagination -->
  ${examEntries.map((entry, exIdx) => `
    <div class="book-exam-staging" data-exam-idx="${exIdx}" data-layout="${layoutMode}">
      <template class="tpl-cover-header">${entry.coverHeaderHtml || ''}</template>
      <template class="tpl-running-header">${entry.runningHeaderHtml || ''}</template>
      <div class="staging-flow-items">${entry.flowItemsHtml || ''}</div>
    </div>
  `).join('')}

  <script>
    (function () {
      function renderAllMath() {
        if (typeof window.renderMathInElement === 'function') {
          try {
            window.renderMathInElement(document.body, {
              delimiters: [
                { left: '$$', right: '$$', display: true },
                { left: '$', right: '$', display: false },
                { left: '\\\\(', right: '\\\\)', display: false },
                { left: '\\\\[', right: '\\\\]', display: true }
              ],
              strict: 'ignore',
              throwOnError: false,
              ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code']
            });
          } catch (e) { console.warn('KaTeX render warning:', e); }
        }
      }

      function getFullHeight(el) {
        if (!el) return 0;
        var cs = window.getComputedStyle(el);
        return el.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
      }

      function getActualUsedHeight(sheet, body) {
        var header = sheet.firstElementChild;
        var headerH = (header && header !== body) ? getFullHeight(header) : 0;
        var bodyH = 0;
        Array.from(body.children).forEach(function (ch) {
          bodyH += getFullHeight(ch);
        });
        return headerH + bodyH;
      }

      function paginateExamStaging(staging, maxSheetInnerHeight) {
        var exIdx = staging.getAttribute('data-exam-idx');
        var layout = staging.getAttribute('data-layout') || 'official';
        var isPrime = layout === 'devoir_prime';
        var root = document.querySelector('.book-exam-pages-root[data-exam-idx="' + exIdx + '"]');
        var itemsHolder = staging.querySelector('.staging-flow-items');
        if (!root || !itemsHolder) return;

        var items = Array.from(itemsHolder.querySelectorAll(':scope > .ne-flow-item, :scope > .dp-flow-item'));
        if (items.length === 0) return;

        var coverTpl = staging.querySelector('.tpl-cover-header');
        var runningTpl = staging.querySelector('.tpl-running-header');
        var itemHeights = items.map(function (el) { return getFullHeight(el); });

        function createSheet(pageIndex) {
          var sheet = document.createElement('section');
          sheet.className = 'book-sheet ' + (isPrime ? 'book-sheet-prime' : 'book-sheet-official');
          if (isPrime) {
            if (pageIndex === 1 && coverTpl) {
              sheet.appendChild(coverTpl.content.cloneNode(true));
            } else if (runningTpl) {
              sheet.appendChild(runningTpl.content.cloneNode(true));
            }
          } else {
            if (pageIndex > 1 && runningTpl) {
              sheet.appendChild(runningTpl.content.cloneNode(true));
            }
          }
          var body = document.createElement('div');
          body.className = 'book-sheet-body';
          sheet.appendChild(body);
          root.appendChild(sheet);
          return { sheet: sheet, body: body };
        }

        var pageNum = 1;
        var current = createSheet(pageNum);

        for (var i = 0; i < items.length; i++) {
          var item = items[i];
          var startsExercises = item.getAttribute('data-exercises-start') === 'true';

          if (!isPrime && startsExercises && pageNum === 1 && current.body.children.length > 0) {
            pageNum += 1;
            current = createSheet(pageNum);
          }

          current.body.appendChild(item);

          var usedH = getActualUsedHeight(current.sheet, current.body);
          var overflow = usedH > maxSheetInnerHeight - 2 || current.sheet.scrollHeight > current.sheet.clientHeight + 2;

          var keepWithNext = item.getAttribute('data-keep-with-next') === 'true';
          if (!overflow && keepWithNext && i + 1 < items.length) {
            var lookaheadH = 0;
            var j = i + 1;
            while (j < items.length) {
              lookaheadH += itemHeights[j] || 110;
              if (items[j].getAttribute('data-keep-with-next') !== 'true') break;
              j++;
            }
            if (usedH + lookaheadH > maxSheetInnerHeight - 2) {
              overflow = true;
            }
          }

          if (overflow && current.body.children.length > 1) {
            pageNum += 1;
            current = createSheet(pageNum);
            current.body.appendChild(item);
          }
        }

        // Stamp exact X / N pagination across this exam's sheets
        var sheets = root.querySelectorAll('.book-sheet');
        var total = sheets.length;
        sheets.forEach(function (sh, idx) {
          sh.querySelectorAll('.ne-page-num, .dp-page-num').forEach(function (el) { el.textContent = String(idx + 1); });
          sh.querySelectorAll('.ne-total-pages, .dp-total-pages').forEach(function (el) { el.textContent = String(total); });
        });
      }

      function paginateAllExams() {
        var probe = document.createElement('div');
        probe.style.cssText = 'position:absolute;left:-9999px;height:276mm;width:10px;';
        document.body.appendChild(probe);
        var maxSheetInnerHeight = probe.offsetHeight;
        document.body.removeChild(probe);

        var stagings = Array.from(document.querySelectorAll('.book-exam-staging'));
        stagings.forEach(function (st) {
          paginateExamStaging(st, maxSheetInnerHeight);
        });

        // Mark very last printable page & stamp real TOC page numbers
        var flow = document.querySelector('.book-pages-flow');
        if (flow) {
          var allPages = Array.from(flow.querySelectorAll('.book-cover-page, .book-index-page, .book-exam-divider-page, .book-sheet, .book-back-cover-page'));
          allPages.forEach(function (p) { p.classList.remove('book-last-printed-page'); });
          if (allPages.length > 0) {
            allPages[allPages.length - 1].classList.add('book-last-printed-page');
          }

          var pagePrefix = ${JSON.stringify(coverIsArabic ? 'ص ' : 'p. ')};
          var tocSlots = Array.from(flow.querySelectorAll('[data-toc-page-ex]'));
          tocSlots.forEach(function (slot) {
            var idx = slot.getAttribute('data-toc-page-ex');
            var startEl = flow.querySelector('[data-divider-exam-idx="' + idx + '"]') || flow.querySelector('.book-exam-pages-root[data-exam-idx="' + idx + '"] .book-sheet');
            var pIdx = startEl ? allPages.indexOf(startEl) : -1;
            if (pIdx !== -1) {
              slot.textContent = pagePrefix + String(pIdx + 1).padStart(2, '0');
            }
          });
        }
      }

      window.addEventListener('load', function () {
        renderAllMath();
        var fontReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
        fontReady.then(function () {
          renderAllMath();
          paginateAllExams();
        });
      });
    })();
  </script>

</body>
</html>`;
}

/**
 * Open Print Window for National Exams Book.
 */
export async function openNationalExamsBookPrintWindow(exams, options = {}) {
  const html = await generateNationalExamsBookHTML(exams, options);
  openHtmlPrintWindow(html, {
    fallbackAlert: "Veuillez autoriser les fenêtres pop-up dans votre navigateur pour afficher et imprimer le livre des examens nationaux.",
  });
}
