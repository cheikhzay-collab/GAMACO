// src/utils/generateAnswerSheet.js
// OMR Answer Sheet PDF Generator v3.0 — Scantron / ZipGrade Precision Standard
// Features:
//  - 4mm Guaranteed Pure-White Quiet-Zone around all 4 Corner Fiducial Anchors
//  - Eco-Ink Executive Header (saves ~75% toner in B&W classroom photocopying & boosts anchor contrast)
//  - Wide Anti-Overlap Bubble Spacing (14mm for 5 options / 16mm for 4 options) with 3.1mm circles
//  - True Center/Middle Geometric Alignment for column headers and bubble letters
//  - Automatic 4-Option (A-D) vs 5-Option (A-E) adaptation based on exam questions
//  - Larger 2.5x2.5mm Timing Tracks for fold-proof 2D row alignment
//  - Compact LCQ3 QR Payload (Version 2 QR, instant capture even on low-end cameras)

import QRCode from 'qrcode';
import { getLevelDisplayName } from './levelHelpers';
import { decodeHtmlEntities } from './security';
import { resolveExamScoring, formatScoringRule } from './qcmScoring';

/**
 * Sanitizes strings for safe PDF filenames across OS and browsers.
 */
const sanitizeFilename = (str) => {
  if (!str) return 'file';
  return String(str)
    .replace(/[/\\?%*:|"<>[\]]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/--+/g, '-')
    .trim();
};

/**
 * Transliterates Arabic characters to Latin phonetic equivalents for Moroccan names.
 */
const transliterateArabic = (str) => {
  if (!str) return '';
  const map = {
    'أ': 'A', 'إ': 'I', 'آ': 'A', 'ا': 'A', 'ب': 'B', 'ت': 'T', 'ث': 'Th',
    'ج': 'J', 'ح': 'H', 'خ': 'Kh', 'د': 'D', 'ذ': 'Dh', 'ر': 'R', 'ز': 'Z',
    'س': 'S', 'ش': 'Ch', 'ص': 'S', 'ض': 'D', 'ط': 'T', 'ظ': 'Z', 'ع': 'A',
    'غ': 'Gh', 'ف': 'F', 'ق': 'K', 'ك': 'K', 'ل': 'L', 'م': 'M', 'ن': 'N',
    'ه': 'H', 'و': 'Ou', 'ي': 'Y', 'ى': 'A', 'ئ': 'E', 'ء': 'A', 'ؤ': 'Ou',
    'ة': 'e', 'گ': 'G', 'پ': 'P', 'ڤ': 'V',
  };
  return String(str)
    .split('')
    .map((ch) => map[ch] || ch)
    .join('');
};

/**
 * Removes non-Latin-1 characters and transliterates Arabic Unicode characters
 * to prevent jsPDF font encoding corruption (Mojibake).
 */
const toLatinOnly = (str, fallback = '') => {
  if (!str) return fallback;
  const decoded = decodeHtmlEntities(str);
  const clean = transliterateArabic(decoded)
    .replace(/[^\x20-\u00FF]/g, '')
    .replace(/\(\s*[-—]?\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean || fallback;
};

/**
 * Auto-detect whether an exam uses 4 options (A-D) or 5 options (A-E).
 */
export function detectExamOptionCount(exam, explicitCount = null) {
  if (explicitCount === 4 || explicitCount === 5) return explicitCount;
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  if (questions.length === 0) return 4;

  let hasFive = false;
  for (const q of questions) {
    if (Array.isArray(q?.options) && q.options.length >= 5) {
      hasFive = true;
      break;
    }
    const ans = String(q?.correct_answer || q?.answer || q?.correct || '').toUpperCase();
    if (ans.includes('E') || q?.correct_answer === 4) {
      hasFive = true;
      break;
    }
  }
  return hasFive ? 5 : 4;
}

/**
 * Renders a single page of an OMR v3 answer sheet onto a jsPDF document.
 */
export async function renderAnswerSheetPage(doc, exam, student = null, classObj = null, options = {}) {
  const W = 210;
  const H = 297;
  const margin = 14;

  // ── Executive Eco-Ink Palette (High contrast in Color & B&W Photocopy) ──
  const navy = [22, 31, 56];         // #161f38
  const indigo = [49, 46, 129];      // #312e81
  const indigoSoft = [238, 242, 255];// #eef2ff
  const emerald = [15, 118, 110];    // #0f766e
  const softRow = [248, 250, 252];   // #f8fafc
  const borderCol = [203, 213, 225]; // #cbd5e1
  const charcoal = [15, 23, 42];     // #0f172a
  const mid = [100, 116, 139];       // #64748b
  const bubbleStroke = [148, 163, 184]; // Light slate for maximum pen contrast
  const bubbleLetter = [168, 178, 194]; // Soft neutral letter inside empty circle

  // ── 4 Solid Corner Anchor Squares (7x7mm at 8..15 & 195..202) with 4mm White Quiet-Zone ──
  const drawSolidAnchorSquare = (x, y) => {
    doc.setFillColor(255, 255, 255);
    doc.rect(x - 3, y - 3, 13, 13, 'F');
    doc.setFillColor(0, 0, 0);
    doc.rect(x, y, 7, 7, 'F');
  };

  drawSolidAnchorSquare(8, 8);               // Top-Left (center 11.5, 11.5)
  drawSolidAnchorSquare(W - 8 - 7, 8);       // Top-Right (center 198.5, 11.5)
  drawSolidAnchorSquare(8, H - 8 - 7);       // Bottom-Left (center 11.5, 285.5)
  drawSolidAnchorSquare(W - 8 - 7, H - 8 - 7); // Bottom-Right (center 198.5, 285.5)

  // Determine questions & option count (4 = A..D, 5 = A..E)
  let questions = exam?.questions || [];
  if ((!questions || questions.length === 0) && (exam?.questionsCount || exam?.questions_count)) {
    const qCount = exam.questionsCount || exam.questions_count || 20;
    questions = Array.from({ length: qCount }, (_, i) => ({ question: `Q${i + 1}` }));
  }
  if (!questions || questions.length === 0) {
    questions = Array.from({ length: 20 }, (_, i) => ({ question: `Q${i + 1}` }));
  }

  const optionCount = detectExamOptionCount(exam, options?.optionCount);
  const opts = optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

  // ── Compact LCQ3 QR Payload (Version 2 QR, includes layout v3 + optionCount) ──
  const examPrefix = exam?.id ? String(exam.id).slice(0, 8) : 'EXAM';
  const massar = student?.massarCode || student?.id || student?.cne || '';
  const payload = `LCQ3:${examPrefix}:${optionCount}:${massar}`;

  const qrDataUrl = await QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    width: 260,
    margin: 1,
    color: { dark: '#000000', light: '#FFFFFF' },
  });

  // ── Prestige Eco-Ink Executive Header (x=19..191 -> 4mm Pure White Quiet-Zone!) ──
  const headerX = 19;
  const headerY = 12.5;
  const headerW = W - headerX * 2; // 172 mm
  const headerH = 33.5;
  const gold = [184, 134, 45];     // #b8862d Prestige Gold accent
  const qrDockX = headerX + headerW - 31.5; // 159.5 mm (31.5mm dedicated QR dock)

  // Outer card (white fill + crisp navy border)
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...navy);
  doc.setLineWidth(0.5);
  doc.roundedRect(headerX, headerY, headerW, headerH, 2.8, 2.8, 'FD');

  // Subtle top institutional ribbon inset cleanly inside top border (no corner poke-out!)
  doc.setFillColor(...indigoSoft);
  doc.roundedRect(headerX + 0.4, headerY + 0.4, headerW - 0.8, 6.2, 2.4, 2.4, 'F');
  doc.rect(headerX + 0.4, headerY + 4.2, headerW - 0.8, 2.4, 'F'); // square bottom edge of top ribbon

  // Gold hairline accent under top institutional ribbon
  doc.setDrawColor(...gold);
  doc.setLineWidth(0.45);
  doc.line(headerX + 0.4, headerY + 6.6, headerX + headerW - 0.4, headerY + 6.6);

  // Top ribbon text (left: Ministerial identity | right: Official OMR badge)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(...navy);
  doc.text('ROYAUME DU MAROC  ·  MINISTÈRE DE L’ÉDUCATION NATIONALE', headerX + 4.5, headerY + 3.7, { baseline: 'middle' });

  doc.setFontSize(6.1);
  doc.setTextColor(...indigo);
  doc.text(
    options?.withAnswers ? 'CLÉ OFFICIELLE DE CORRECTION · OMR v3' : 'FEUILLE DE RÉPONSES OFFICIELLE · OMR v3',
    headerX + headerW - 4.5,
    headerY + 3.7,
    { align: 'right', baseline: 'middle' }
  );

  // Subtle vertical divider separating Main Info Zone from Right QR Dock
  doc.setDrawColor(...borderCol);
  doc.setLineWidth(0.3);
  doc.line(qrDockX, headerY + 8.2, qrDockX, headerY + headerH - 2.2);

  // Vector Academic Crest Medallion on left (crisp at infinite DPI, eco-ink!)
  const crestCx = headerX + 9.2;
  const crestCy = headerY + 14.8;
  doc.setFillColor(...indigoSoft);
  doc.setDrawColor(...indigo);
  doc.setLineWidth(0.45);
  doc.circle(crestCx, crestCy, 4.9, 'FD');
  doc.setDrawColor(...gold);
  doc.setLineWidth(0.28);
  doc.circle(crestCx, crestCy, 3.8, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...navy);
  doc.text('QCM', crestCx, crestCy + 0.25, { align: 'center', baseline: 'middle' });

  // Establishment Name + Professor / Subject Metadata
  const profSchool =
    (typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('profSchool') : '') ||
    exam?.profSchool ||
    'ÉTABLISSEMENT SCOLAIRE';
  const profNameRaw =
    (typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('profName') : '') || '';
  const profSubjRaw =
    (typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('profSubject') : '') ||
    'Mathématiques';

  const cleanSchoolTitle = toLatinOnly(profSchool, 'ÉTABLISSEMENT SCOLAIRE').toUpperCase();
  const cleanProfName = toLatinOnly(profNameRaw, '');
  const cleanSubject = toLatinOnly(profSubjRaw, 'Mathématiques');

  const infoX = headerX + 16.5;
  const infoMaxW = qrDockX - infoX - 3.5;

  doc.setTextColor(...navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(cleanSchoolTitle.length > 26 ? 11.2 : cleanSchoolTitle.length > 18 ? 12.6 : 13.8);
  doc.text(cleanSchoolTitle, infoX, headerY + 13.4, { maxWidth: infoMaxW });

  const resolvedRules = resolveExamScoring(exam);
  const scoringShort = toLatinOnly(
    formatScoringRule(resolvedRules, { compact: true }).replace(/−/g, '-'),
    '+1 / -0,25'
  );
  const metaLine = [
    cleanProfName ? `Prof. ${cleanProfName}` : null,
    cleanSubject,
    `Barème : ${questions.length} Q (${scoringShort})`,
  ]
    .filter(Boolean)
    .join('   ·   ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(...mid);
  doc.text(metaLine, infoX, headerY + 18.2, { maxWidth: infoMaxW });

  // Exam Title Highlight Pill at bottom of Main Info Zone
  const rawSchool = exam?.school || 'Lycée';
  const rawName = exam?.name || 'Examen QCM';
  const rawYear = exam?.year || '';

  const cleanLevel = toLatinOnly(getLevelDisplayName(rawSchool) || rawSchool);
  let cleanName = toLatinOnly(rawName);
  cleanName = cleanName.replace(/\bDE(MATH[ÉE]MATIQUES|PHYSIQUE|CHIMIE|SVT|FRAN[ÇC]AIS|PHILOSOPHIE|SCIENCES)\b/gi, 'DE $1');
  cleanName = cleanName.replace(/[\s—–\-_:]+$/g, '').trim();
  const cleanYear = toLatinOnly(rawYear) || '';

  const examLabel = `${cleanLevel} — ${cleanName}${cleanYear ? ` (${cleanYear})` : ''}`
    .replace(/\s+—\s+$/, '')
    .trim();

  const pillX = headerX + 4.2;
  const pillY = headerY + 21.8;
  const pillW = qrDockX - pillX - 3.2;
  const pillH = 9.2;

  doc.setFillColor(...softRow);
  doc.setDrawColor(...borderCol);
  doc.setLineWidth(0.28);
  doc.roundedRect(pillX, pillY, pillW, pillH, 1.8, 1.8, 'FD');

  // Small pill badge on left of exam bar
  const tagW = options?.withAnswers ? 12 : 12.5;
  doc.setFillColor(...(options?.withAnswers ? emerald : indigo));
  doc.roundedRect(pillX + 1.6, pillY + 1.8, tagW, pillH - 3.6, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(255, 255, 255);
  doc.text(options?.withAnswers ? 'CLÉ' : 'SUJET', pillX + 1.6 + tagW / 2, pillY + pillH / 2 + 0.15, {
    align: 'center',
    baseline: 'middle',
  });

  // Exam title inside pill (auto-sized 1 or 2 crisp lines, zero overlap!)
  const examTextX = pillX + 3.6 + tagW;
  const examTextMaxW = pillW - tagW - 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...charcoal);
  doc.setFontSize(examLabel.length > 62 ? 7.4 : 8.2);
  const titleLines = doc.splitTextToSize(examLabel, examTextMaxW).slice(0, 2);
  if (titleLines.length === 1) {
    doc.text(titleLines[0], examTextX, pillY + pillH / 2 + 0.2, { baseline: 'middle' });
  } else {
    doc.setFontSize(7.3);
    doc.text(titleLines[0], examTextX, pillY + 3.2, { baseline: 'middle' });
    doc.text(titleLines[1], examTextX, pillY + 6.4, { baseline: 'middle' });
  }

  // Dedicated Right QR Dock with Architectural Corner Viewfinder Ticks
  const qrSize = 21.2;
  const qrX = qrDockX + (31.5 - qrSize) / 2;
  const qrY = headerY + 8.0;

  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

  // Subtle corner viewfinder brackets around QR
  const tk = 2.4;
  const pad = 0.7;
  doc.setDrawColor(...indigo);
  doc.setLineWidth(0.38);
  // TL
  doc.line(qrX - pad, qrY - pad + tk, qrX - pad, qrY - pad);
  doc.line(qrX - pad, qrY - pad, qrX - pad + tk, qrY - pad);
  // TR
  doc.line(qrX + qrSize + pad - tk, qrY - pad, qrX + qrSize + pad, qrY - pad);
  doc.line(qrX + qrSize + pad, qrY - pad, qrX + qrSize + pad, qrY - pad + tk);
  // BL
  doc.line(qrX - pad, qrY + qrSize + pad - tk, qrX - pad, qrY + qrSize + pad);
  doc.line(qrX - pad, qrY + qrSize + pad, qrX - pad + tk, qrY + qrSize + pad);
  // BR
  doc.line(qrX + qrSize + pad - tk, qrY + qrSize + pad, qrX + qrSize + pad, qrY + qrSize + pad);
  doc.line(qrX + qrSize + pad, qrY + qrSize + pad - tk, qrX + qrSize + pad, qrY + qrSize + pad);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.7);
  doc.setTextColor(...mid);
  doc.text(`SCAN OMR · ${examPrefix.toUpperCase()}`, qrDockX + 31.5 / 2, headerY + headerH - 1.9, {
    align: 'center',
    baseline: 'middle',
  });

  // ── Student Info Cards (y = 49, h = 14) ──────────────────────────
  const drawCard = (x, y, w, h, title, val, fallbackLine = '______________________') => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, w, h, 2, 2, 'FD');

    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...mid);
    doc.text(title, x + 3, y + 4.8);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...charcoal);
    const latinVal = toLatinOnly(val, fallbackLine);
    doc.text(latinVal.slice(0, 26), x + 3, y + 10.6);
  };

  const cardY = 49;
  const cardH = 14;
  const rawClassName = classObj?.name || student?.className || '';
  const studentName = student?.name || '';

  if (options?.withAnswers && !student) {
    drawCard(margin, cardY, 58, cardH, 'MODÈLE DE FEUILLE', 'CORRIGÉ OFFICIEL / ENSEIGNANT');
    drawCard(margin + 60, cardY, 32, cardH, 'STATUT', 'CLÉ OFFICIELLE');
  } else {
    drawCard(margin, cardY, 58, cardH, 'NOM & PRÉNOM DU CANDIDAT', studentName, '___________________________');
    drawCard(margin + 60, cardY, 32, cardH, 'CODE MASSAR', massar, '___________');
  }
  drawCard(margin + 94, cardY, 30, cardH, 'CLASSE', rawClassName, '__________');
  drawCard(margin + 126, cardY, 26, cardH, 'DATE', new Date().toLocaleDateString('fr-MA'));

  // Score Card
  const scoreCardX = margin + 154;
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(...emerald);
  doc.setLineWidth(0.45);
  doc.roundedRect(scoreCardX, cardY, 28, cardH, 2, 2, 'FD');

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...emerald);
  doc.text(options?.withAnswers ? 'CLÉ VALIDÉE' : 'NOTE / 20', scoreCardX + 14, cardY + 4.8, { align: 'center' });

  doc.setFontSize(9.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...emerald);
  doc.text(options?.withAnswers ? `${questions.length} / ${questions.length}` : '____ / 20', scoreCardX + 14, cardY + 10.8, { align: 'center' });

  // ── Instructions & Filling Legend (y = 66..91) ───────────────────
  const instY = 66.5;
  const instH = 10.5;
  doc.setFillColor(...indigoSoft);
  doc.setDrawColor(199, 210, 254);
  doc.setLineWidth(0.25);
  doc.roundedRect(margin, instY, W - margin * 2, instH, 1.8, 1.8, 'FD');

  doc.setFillColor(...indigo);
  doc.rect(margin, instY, 2.5, instH, 'F');

  doc.setFontSize(7.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...indigo);
  doc.text(
    options?.withAnswers
      ? 'CLÉ DE RÉPONSE OFFICIELLE (CORRIGÉ ENSEIGNANT) :'
      : 'CONSIGNES DE REMPLISSAGE :',
    margin + 5,
    instY + 4.1
  );

  doc.setFontSize(6.9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...charcoal);
  doc.text(
    options?.withAnswers
      ? '· Les cercles noircis indiquent la clé officielle validée de ce QCM.'
      : '· Noircissez complètement le cercle choisi (stylo noir ou bleu foncé).  · Ne cochez qu’une seule réponse par ligne.',
    margin + 5,
    instY + 8.1
  );

  // Legend Row (True centered letters!)
  const legendY = 84.5;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...mid);
  doc.text('EXEMPLES :', margin, legendY, { baseline: 'middle' });

  // Example 1: Filled (Correct)
  const cxOk = margin + 27;
  doc.setFillColor(...navy);
  doc.circle(cxOk, legendY, 3.0, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(6.2);
  doc.setFont('helvetica', 'bold');
  doc.text('A', cxOk, legendY + 0.25, { align: 'center', baseline: 'middle' });

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...emerald);
  doc.text('Correct (rempli)', cxOk + 4.5, legendY, { baseline: 'middle' });

  // Example 2: Empty
  const cxEmpty = margin + 67;
  doc.setDrawColor(...bubbleStroke);
  doc.setLineWidth(0.32);
  doc.circle(cxEmpty, legendY, 3.0, 'S');
  doc.setTextColor(...bubbleLetter);
  doc.setFontSize(6.2);
  doc.setFont('helvetica', 'normal');
  doc.text('B', cxEmpty, legendY + 0.25, { align: 'center', baseline: 'middle' });

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...mid);
  doc.text('Vide', cxEmpty + 4.5, legendY, { baseline: 'middle' });

  // Options count pill on right of legend
  doc.setFontSize(6.9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...indigo);
  doc.text(`Format : ${optionCount} choix (${opts[0]}–${opts[opts.length - 1]}) · ${questions.length} questions`, W - margin, legendY, { align: 'right', baseline: 'middle' });

  // ── OMR Answer Grid Section v3 (Wide Anti-Overlap Spacing + Exact Center Alignment) ──
  const Q = questions.length;
  const cols = 2;
  const rowH = 8.5;
  const colW = (W - margin * 2) / cols; // 91 mm
  const gridTop = 96;

  // Wide spacing geometry (synchronized identically in OMRScanner.js!)
  const startOffset = optionCount === 5 ? 22 : 24;
  const stepX = optionCount === 5 ? 14 : 16;

  for (let col = 0; col < cols; col++) {
    const xBase = margin + col * colW;

    // Clean Eco-Ink Column Header Bar (Indigo tint + navy border)
    doc.setFillColor(...indigoSoft);
    doc.setDrawColor(...indigo);
    doc.setLineWidth(0.4);
    doc.roundedRect(xBase, gridTop, colW - 2.5, 7, 1.5, 1.5, 'FD');

    doc.setTextColor(...navy);
    doc.setFontSize(7.8);
    doc.setFont('helvetica', 'bold');
    doc.text('N°', xBase + 7, gridTop + 3.6, { align: 'center', baseline: 'middle' });

    opts.forEach((o, i) => {
      const cx = xBase + startOffset + i * stepX;
      doc.text(o, cx, gridTop + 3.6, { align: 'center', baseline: 'middle' });
    });
  }

  const half = Math.ceil(Q / cols);
  const totalGridH = 7 + half * rowH;

  // Subtle vertical divider between left and right column
  doc.setDrawColor(...borderCol);
  doc.setLineWidth(0.3);
  doc.line(W / 2 - 0.5, gridTop, W / 2 - 0.5, gridTop + totalGridH);

  for (let q = 0; q < Q; q++) {
    const col = q < half ? 0 : 1;
    const rowIdx = col === 0 ? q : q - half;
    const xBase = margin + col * colW;
    const y = gridTop + 7 + rowIdx * rowH;
    const cy = y + rowH / 2;

    // Upgraded 2.5x2.5mm Timing Track centered at x=9 (left) & x=201 (right)
    doc.setFillColor(0, 0, 0);
    doc.rect(col === 0 ? 7.75 : 199.75, cy - 1.25, 2.5, 2.5, 'F');

    // Alternating ultra-light zebra row tint
    if (rowIdx % 2 === 0) {
      doc.setFillColor(...softRow);
      doc.rect(xBase, y, colW - 2.5, rowH, 'F');
    }

    // Fine row separator
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.18);
    doc.line(xBase, y + rowH, xBase + colW - 2.5, y + rowH);

    // Question number centered
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...navy);
    doc.text(String(q + 1).padStart(2, '0'), xBase + 7, cy + 0.2, { align: 'center', baseline: 'middle' });

    // Answer bubbles (3.1mm radius, wide spacing, exact center/middle text!)
    opts.forEach((o, i) => {
      const cx = xBase + startOffset + i * stepX;
      const qObj = questions[q];
      const rawAns = String(qObj?.correct_answer || qObj?.answer || qObj?.correct || '').toUpperCase().trim();
      const isCorrect = Boolean(
        options?.withAnswers &&
          (rawAns === o ||
            rawAns.split(/[\s,+/]+/).includes(o) ||
            (typeof qObj?.correct_answer === 'number' && opts[qObj.correct_answer] === o))
      );

      if (isCorrect) {
        doc.setFillColor(...navy);
        doc.circle(cx, cy, 3.1, 'F');
        doc.setFontSize(6.4);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(255, 255, 255);
        doc.text(o, cx, cy + 0.25, { align: 'center', baseline: 'middle' });
      } else {
        doc.setDrawColor(...bubbleStroke);
        doc.setLineWidth(0.32);
        doc.circle(cx, cy, 3.1, 'S');
        doc.setFontSize(6.2);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...bubbleLetter);
        doc.text(o, cx, cy + 0.25, { align: 'center', baseline: 'middle' });
      }
    });
  }

  // ── Footer ───────────────────────────────────────────────────────
  const usedRows = Math.ceil(Q / 2);
  const footerY = Math.max(gridTop + 7 + usedRows * rowH + 10, 260);

  doc.setDrawColor(...borderCol);
  doc.setLineWidth(0.4);
  doc.line(margin, footerY, W - margin, footerY);

  doc.setFontSize(7.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...mid);
  doc.text(
    options?.withAnswers
      ? 'Grille de correction officielle · Compatible OMR Studio Engine v3.0.'
      : 'Scannez cette feuille via L’CONQ OMR Studio pour une correction instantanée et un bilan détaillé.',
    margin,
    footerY + 5,
    { maxWidth: W - margin * 2 - 36 }
  );

  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...navy);
  doc.text(`EXAM : ${examPrefix.toUpperCase()}`, W - margin, footerY + 5, { align: 'right' });

  doc.setFontSize(6.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...mid);
  doc.text('lconq.com · OMR Studio Engine v3.0', W - margin, footerY + 8.5, { align: 'right' });
}

/**
 * Generates a printable answer sheet PDF for an individual exam/user.
 */
export async function generateAnswerSheet(exam, user = null, options = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  await renderAnswerSheetPage(doc, exam, user, null, options);
  const schoolName = sanitizeFilename(exam?.school || 'LCONQ');
  const examIdPart = sanitizeFilename(String(exam?.id || 'EXAM').slice(0, 6));
  const typeTag = options?.withAnswers ? 'corrige-cle' : 'vierge';
  const yearPart = exam?.year ? `-${exam.year}` : '';
  const filename = `feuille-reponses-${typeTag}-${schoolName}${yearPart}-${examIdPart}.pdf`;
  doc.save(filename);
}

/**
 * Generates a multi-page PDF containing a personalized answer sheet for every student in a class.
 */
export async function generateBatchAnswerSheets(exam, classObj, studentsList = [], options = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const list = studentsList.length > 0 ? studentsList : [{ name: '', massarCode: '' }];

  for (let i = 0; i < list.length; i++) {
    if (i > 0) doc.addPage();
    await renderAnswerSheetPage(doc, exam, list[i], classObj, options);
  }

  const className = sanitizeFilename(classObj?.name || 'Classe');
  const examName = sanitizeFilename(exam?.name || 'Examen');
  const typeTag = options?.withAnswers ? 'Corriges-Cles' : 'Grilles';
  const filename = `${typeTag}-OMR-${className}-${examName}.pdf`;
  doc.save(filename);
}
