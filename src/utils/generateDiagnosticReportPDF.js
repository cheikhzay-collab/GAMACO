// src/utils/generateDiagnosticReportPDF.js
// High-Fidelity Printable PDF Generator for Moroccan Official Diagnostic & Remediation Reports
// (Rapport d'Analyse Diagnostique & Plan de Soutien Pédagogique Officiel — KaTeX + A4 Pro 2026)

import katex from 'katex';
import katexCss from './katexInlineCss.js';
import { getLevelDisplayName, buildPdfDocumentTitle, openHtmlPrintWindow } from './levelHelpers.js';
import {
  autoWrapLatex,
  cleanControlChars,
  repairMathExpression,
  tokenizeMath,
} from './mathRenderer.jsx';

const esc = (s) => {
  if (typeof s !== 'string') return String(s ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const ls = (k) => {
  try {
    return (typeof window !== 'undefined' && window.localStorage?.getItem(k)) || '';
  } catch {
    return '';
  }
};

const KATEX_OPTS = {
  strict: 'ignore',
  throwOnError: false,
  trust: false,
};

/**
 * Renders inline text containing **bold** markers and $...$ / $$...$$ KaTeX formulas.
 */
function renderRichMathText(raw) {
  if (raw === null || raw === undefined) return '';
  const prepared = autoWrapLatex(cleanControlChars(String(raw)));
  const tokens = tokenizeMath(prepared);
  return tokens
    .map((tok) => {
      if (tok.type === 'block' || tok.type === 'inline') {
        try {
          const repaired = repairMathExpression(tok.content);
          return `<span class="diag-math">${katex.renderToString(repaired, { ...KATEX_OPTS, displayMode: false })}</span>`;
        } catch {
          return `<span>${esc(tok.content)}</span>`;
        }
      }
      const boldParts = String(tok.content).split(/(\*\*[^*]+\*\*)/g);
      return boldParts
        .map((p) =>
          p.startsWith('**') && p.endsWith('**') && p.length > 4
            ? `<strong>${esc(p.slice(2, -2))}</strong>`
            : esc(p)
        )
        .join('')
        .replace(/\n/g, '<br/>');
    })
    .join('');
}

function getMasteryTone(rateNum) {
  if (rateNum >= 60) return { color: '#15803d', bg: '#dcfce7', bar: '#16a34a' };
  if (rateNum >= 45) return { color: '#b45309', bg: '#fef3c7', bar: '#f59e0b' };
  return { color: '#dc2626', bg: '#fee2e2', bar: '#ef4444' };
}

/**
 * Builds the official Moroccan inspection diagnostic and remediation report
 */
export function buildDiagnosticReportHTML(diagnosticData = {}) {
  const storedTeacher = ls('profName');
  const rawTeacher = diagnosticData.teacherName;
  const resolvedTeacher =
    rawTeacher && !/^directeur g[ée]n[ée]ral$/i.test(rawTeacher.trim())
      ? rawTeacher
      : storedTeacher || rawTeacher || 'Professeur de Mathématiques';

  const {
    schoolName = ls('profSchool') || 'Établissement Scolaire',
    direction = ls('profDirection') || 'Direction Provinciale',
    academie = ls('profAcademy') || "Académie Régionale de l'Éducation et de la Formation",
    className = 'Classe',
    level = '2bac_pc_svt',
    controlName = 'Devoir Surveillé N°1',
    subject = ls('profSubject') || 'Mathématiques',
    schoolYear = ls('profAcademicYear') || ls('academicYear') || '2026/2027',
    date = new Date().toLocaleDateString('fr-FR'),
    ministryLogo = ls('ministryLogo') || '',
    stats = {},
    competencies = [],
    remediationGroup = [],
    excellenceGroup = [],
    remediationPlan = '',
  } = diagnosticData;

  const teacherName = resolvedTeacher;
  const levelLabel = getLevelDisplayName(level);
  const totalStudents = (stats.total || (remediationGroup.length + excellenceGroup.length)) || 0;
  const presents = stats.presents ?? totalStudents;
  const absents = stats.absents ?? Math.max(0, totalStudents - presents);
  const avg = stats.avg || '0.00';
  const min = stats.min || '0.00';
  const max = stats.max || '0.00';
  const successRate =
    stats.successRate ||
    (presents > 0 ? ((excellenceGroup.length / presents) * 100).toFixed(1) : '0.0');

  // Score distribution counts
  const dist = stats.distribution || {
    tier1: remediationGroup.filter((s) => parseFloat(s.grade) < 5).length,
    tier2: remediationGroup.filter((s) => parseFloat(s.grade) >= 5 && parseFloat(s.grade) < 10).length,
    tier3: excellenceGroup.filter((s) => parseFloat(s.grade) >= 10 && parseFloat(s.grade) < 14).length,
    tier4: excellenceGroup.filter((s) => parseFloat(s.grade) >= 14).length,
  };

  const denom = Math.max(1, presents);
  const pct1 = (dist.tier1 / denom) * 100;
  const pct2 = (dist.tier2 / denom) * 100;
  const pct3 = (dist.tier3 / denom) * 100;
  const pct4 = (dist.tier4 / denom) * 100;

  const sortedRem = [...remediationGroup].sort((a, b) => (parseFloat(a.grade) || 0) - (parseFloat(b.grade) || 0));
  const sortedExc = [...excellenceGroup].sort((a, b) => (parseFloat(b.grade) || 0) - (parseFloat(a.grade) || 0));

  const renderStudentChip = (s, idx, type) => {
    const score = s.grade !== undefined && s.grade !== null && s.grade !== '' ? parseFloat(s.grade) : null;
    const scoreStr = score !== null && !Number.isNaN(score) ? score.toFixed(2) : '-';
    const badgeClass = type === 'rem'
      ? (score !== null && score < 5 ? 'chip-crit' : 'chip-warn')
      : (score !== null && score >= 14 ? 'chip-top' : 'chip-good');
    return `<span class="diag-chip ${badgeClass}"><span class="chip-name" data-anon-label="Élève ${idx + 1}">${esc(s.name)}</span><span class="chip-score">${scoreStr}</span></span>`;
  };

  const effectiveCompetencies =
    competencies.length > 0
      ? competencies
      : [
          {
            domain: 'Exercice 1 : Calcul & Limites',
            capacity: 'Lever les indéterminations par factorisation et expression conjuguée',
            rate: 72,
            diagnostic: "Bonne maîtrise globale, quelques erreurs de signe à l'infini.",
          },
          {
            domain: 'Exercice 2 : Dérivation & Variations',
            capacity: "Étude de la dérivabilité, calcul de $f'(x)$ et signe sur $\\mathcal{D}_f$",
            rate: 44,
            diagnostic: 'Difficulté récurrente sur la dérivée de $\\ln(u(x))$ et le tableau de signes.',
          },
          {
            domain: 'Exercice 3 : Suites Numériques',
            capacity: 'Raisonnement par récurrence et monotonie ($u_{n+1} - u_n$)',
            rate: 58,
            diagnostic: "Initialisation bien faite ; manque de rigueur dans l'étape d'hérédité.",
          },
        ];

  const avgNum = parseFloat(avg) || 0;
  const avgColor = avgNum >= 12 ? '#15803d' : avgNum >= 10 ? '#4338ca' : '#d97706';

  return `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${esc(buildPdfDocumentTitle({ level: `${className} (${levelLabel})`, docType: 'Rapport Diagnostique', title: controlName, fallbackTitle: 'Rapport Diagnostique' }))}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
  <style>${katexCss}</style>
  <style>
    @page {
      size: A4 portrait;
      margin: 7mm 8mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', 'Cairo', -apple-system, BlinkMacSystemFont, sans-serif;
      color: #0f172a;
      background: #e2e8f0;
      font-size: 9.6px;
      line-height: 1.38;
    }

    @media screen {
      body {
        padding: 58px 16px 32px;
      }
    }

    /* ── Print Toolbar ── */
    .diag-toolbar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 9999;
      background: linear-gradient(135deg, #0f172a, #1e1b4b);
      color: #fff;
      padding: 8px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 11px;
      box-shadow: 0 4px 20px rgba(15, 23, 42, 0.25);
    }
    .diag-tb-left { display: flex; align-items: center; gap: 10px; }
    .diag-tb-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .diag-btn-tog {
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #e2e8f0;
      border-radius: 99px;
      padding: 4px 11px;
      font-size: 10.5px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }
    .diag-btn-tog.active {
      background: #4f46e5;
      border-color: #818cf8;
      color: #fff;
    }
    .diag-btn-print {
      background: linear-gradient(135deg, #4338ca, #2563eb);
      color: #fff;
      border: none;
      border-radius: 99px;
      padding: 6px 16px;
      font-size: 11px;
      font-weight: 800;
      cursor: pointer;
      font-family: inherit;
      box-shadow: 0 2px 10px rgba(67, 56, 202, 0.4);
    }

    /* ── True A4 Container ── */
    .report-page {
      width: 194mm;
      max-width: 100%;
      min-height: 281mm;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 10px;
      padding: 7mm 8mm;
      display: flex;
      flex-direction: column;
      gap: 7px;
      box-shadow: 0 12px 35px rgba(15, 23, 42, 0.12);
    }

    /* ── Official Moroccan Header Masthead ── */
    .header-official {
      display: grid;
      grid-template-columns: 1fr 1.35fr 1fr;
      align-items: center;
      gap: 10px;
      background: linear-gradient(135deg, #f8fafc 0%, #eef2ff 52%, #f8fafc 100%);
      border: 1.5px solid #c7d2fe;
      border-top: 3.5px solid #4338ca;
      border-radius: 9px;
      padding: 8px 12px;
    }

    .header-side.left {
      direction: rtl;
      text-align: right;
      font-family: 'Cairo', sans-serif;
      font-size: 8.5px;
      line-height: 1.42;
      color: #1e293b;
      font-weight: 700;
    }
    .header-side.left .h-sub {
      font-weight: 600;
      color: #475569;
      font-size: 8px;
    }

    .header-center {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }
    .ministry-logo-img {
      max-height: 28px;
      max-width: 110px;
      object-fit: contain;
      margin-bottom: 1px;
    }
    .brand-title {
      font-size: 13px;
      font-weight: 900;
      color: #3730a3;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .doc-badge {
      display: inline-block;
      background: linear-gradient(135deg, #4338ca, #2563eb);
      color: #ffffff;
      font-size: 8.2px;
      font-weight: 800;
      padding: 2.5px 10px;
      border-radius: 99px;
      letter-spacing: 0.05em;
    }
    .doc-title-ar {
      font-family: 'Cairo', sans-serif;
      font-size: 10px;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.25;
    }
    .school-yr-pill {
      font-size: 7.8px;
      font-weight: 700;
      color: #4338ca;
      background: #ffffff;
      border: 1px solid #c7d2fe;
      padding: 1px 8px;
      border-radius: 99px;
    }

    .header-side.right {
      text-align: left;
      font-size: 8.4px;
      line-height: 1.45;
      color: #334155;
      background: rgba(255, 255, 255, 0.72);
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 5px 8px;
    }
    .header-side.right .r-school {
      font-weight: 800;
      color: #0f172a;
      font-size: 8.8px;
      margin-bottom: 1px;
    }

    /* ── Metadata Strip ── */
    .meta-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr 1fr 1fr;
      gap: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 7px 10px;
    }
    .meta-col {
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      padding-left: 7px;
      border-left: 2.5px solid #c7d2fe;
    }
    .meta-col:first-child {
      border-left: none;
      padding-left: 0;
    }
    .meta-label {
      font-size: 7.3px;
      font-weight: 800;
      color: #64748b;
      letter-spacing: 0.04em;
    }
    .meta-val {
      font-size: 9.5px;
      font-weight: 800;
      color: #0f172a;
    }

    /* ── Section Banner ── */
    .section-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: linear-gradient(90deg, #eef2ff 0%, #f8fafc 100%);
      border-left: 3.5px solid #4338ca;
      padding: 4px 10px;
      border-radius: 0 6px 6px 0;
      margin-top: 2px;
    }
    .sec-left { display: flex; align-items: center; gap: 6px; }
    .sec-badge {
      background: #4338ca;
      color: #fff;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 8.2px;
      font-weight: 900;
      flex-shrink: 0;
    }
    .sec-title-text {
      font-size: 9.4px;
      font-weight: 800;
      color: #1e1b4b;
    }
    .sec-ar {
      font-family: 'Cairo', sans-serif;
      font-size: 8.6px;
      font-weight: 700;
      color: #4338ca;
    }

    /* ── KPI Row ── */
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 6px;
    }
    .kpi-card {
      border: 1px solid #e2e8f0;
      border-top: 2.5px solid #94a3b8;
      background: #ffffff;
      border-radius: 7px;
      padding: 5px 6px;
      text-align: center;
    }
    .kpi-card.kpi-blue { border-top-color: #2563eb; }
    .kpi-card.kpi-indigo { border-top-color: #4338ca; background: #fafbff; }
    .kpi-card.kpi-red { border-top-color: #dc2626; }
    .kpi-card.kpi-green { border-top-color: #16a34a; }
    .kpi-card.highlight {
      border-color: #86efac;
      border-top: 2.5px solid #059669;
      background: #f0fdf4;
    }
    .kpi-title {
      font-size: 7.2px;
      font-weight: 800;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .kpi-num {
      font-size: 12.5px;
      font-weight: 900;
      color: #0f172a;
      margin-top: 1px;
    }
    .kpi-sub {
      font-size: 7px;
      color: #64748b;
      font-weight: 600;
    }

    /* ── Distribution Bar ── */
    .dist-container {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 6px 9px;
    }
    .dist-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.6px;
      font-weight: 800;
      color: #475569;
      margin-bottom: 4px;
    }
    .dist-bar-flex {
      display: flex;
      height: 15px;
      border-radius: 5px;
      overflow: hidden;
      margin-bottom: 5px;
      background: #e2e8f0;
    }
    .dist-seg {
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 7.3px;
      font-weight: 800;
      overflow: hidden;
      white-space: nowrap;
    }
    .dist-legend {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      font-size: 7.8px;
      font-weight: 700;
    }
    .dist-leg-item {
      display: flex;
      align-items: center;
      gap: 4px;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 2.5px 6px;
    }
    .dist-dot {
      width: 7px;
      height: 7px;
      border-radius: 2px;
      flex-shrink: 0;
    }

    /* ── Competency Table ── */
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      color: #1e293b;
      font-size: 8.4px;
      font-weight: 800;
      padding: 5px 7px;
      text-align: left;
    }
    td {
      border: 1px solid #e2e8f0;
      padding: 5px 7px;
      font-size: 8.8px;
      color: #1e293b;
      vertical-align: middle;
    }
    tbody tr:nth-child(even) {
      background: #fafcff;
    }
    .text-center { text-align: center !important; }
    .rate-pill {
      display: inline-block;
      padding: 1.5px 7px;
      border-radius: 99px;
      font-size: 8.4px;
      font-weight: 800;
      margin-bottom: 3px;
    }
    .rate-track {
      width: 100%;
      height: 4px;
      border-radius: 99px;
      background: #e2e8f0;
      overflow: hidden;
    }
    .rate-fill { height: 100%; border-radius: 99px; }

    /* KaTeX inside diagnostic report */
    .diag-math .katex {
      font-size: 0.96em !important;
      font-weight: normal !important;
    }
    .katex, .katex * { box-sizing: content-box !important; }

    /* ── Pedagocial Groups Split (Zero Clipping) ── */
    .groups-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .group-card {
      border: 1.2px solid #cbd5e1;
      border-radius: 8px;
      padding: 6px 8px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .group-card.rem {
      border-color: #fca5a5;
      background: #fffafa;
    }
    .group-card.exc {
      border-color: #86efac;
      background: #f7fef9;
    }
    .group-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.6px;
      font-weight: 800;
      padding-bottom: 4px;
      border-bottom: 1px solid rgba(15, 23, 42, 0.08);
    }
    .group-count-badge {
      padding: 1px 7px;
      border-radius: 99px;
      font-size: 7.8px;
      font-weight: 800;
    }
    .group-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 3.5px;
      align-content: flex-start;
    }
    .diag-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 1.5px 5.5px;
      border-radius: 5px;
      font-size: 7.9px;
      font-weight: 700;
      border: 1px solid transparent;
      line-height: 1.3;
    }
    .chip-crit { background: #fee2e2; border-color: #fca5a5; color: #7f1d1d; }
    .chip-warn { background: #ffedd5; border-color: #fdba74; color: #7c2d12; }
    .chip-good { background: #e0f2fe; border-color: #7dd3fc; color: #0c4a6e; }
    .chip-top  { background: #dcfce7; border-color: #86efac; color: #14532d; }
    .chip-score {
      font-weight: 900;
      font-size: 7.5px;
      opacity: 0.92;
      padding-left: 3px;
      border-left: 1px solid rgba(0, 0, 0, 0.14);
    }

    /* ── Plan d'Action ── */
    .action-box {
      background: #fafbff;
      border: 1px solid #c7d2fe;
      border-left: 3.5px solid #4338ca;
      border-radius: 6px;
      padding: 7px 10px;
      font-size: 8.6px;
      line-height: 1.48;
      color: #1e293b;
    }

    /* ── Signatures ── */
    .signatures-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 9px;
      margin-top: auto;
      padding-top: 2px;
      break-inside: avoid;
    }
    .sig-cell {
      border: 1px dashed #cbd5e1;
      border-radius: 7px;
      padding: 5px 8px;
      text-align: center;
      height: 54px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #fcfdff;
    }
    .sig-title {
      font-size: 7.8px;
      font-weight: 800;
      color: #475569;
    }
    .sig-name {
      font-size: 8.6px;
      font-weight: 800;
      color: #0f172a;
    }
    .sig-hint {
      font-family: 'Cairo', sans-serif;
      font-size: 7.5px;
      color: #64748b;
    }

    /* Compact mode */
    body.diag-compact .report-page { gap: 5px; font-size: 9px; }
    body.diag-compact td, body.diag-compact th { padding: 3.5px 6px; font-size: 8.2px; }
    body.diag-compact .diag-chip { font-size: 7.3px; padding: 1px 4.5px; }
    body.diag-compact .sig-cell { height: 46px; }

    /* Anonymised mode */
    body.diag-anon .chip-name { font-style: italic; }

    @media print {
      body {
        background: #ffffff !important;
        padding: 0 !important;
        margin: 0 !important;
      }
      .diag-toolbar { display: none !important; }
      .report-page {
        width: 100% !important;
        max-width: none !important;
        min-height: 280mm !important;
        margin: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
    }
  </style>
</head>
<body>
  <!-- Toolbar -->
  <div class="diag-toolbar">
    <div class="diag-tb-left">
      <strong>📊 RAPPORT DIAGNOSTIQUE &amp; REMÉDIATION</strong>
      <span style="opacity:0.75;">${esc(className)} · ${esc(controlName)}</span>
    </div>
    <div class="diag-tb-right">
      <button id="btnDiagCompact" class="diag-btn-tog" onclick="toggleDiagCompact()">📐 Mode Compact</button>
      <button id="btnDiagAnon" class="diag-btn-tog" onclick="toggleDiagAnon()">🙈 Anonymiser noms</button>
      <button class="diag-btn-print" onclick="window.print()">⚡ Imprimer PDF</button>
    </div>
  </div>

  <div class="report-page">
    <!-- 1. HEADER OFFICIEL -->
    <div class="header-official">
      <div class="header-side left">
        <div>المملكة المغربية</div>
        <div>وزارة التربية الوطنية والتعليم الأولي والرياضة</div>
        <div class="h-sub">${esc(academie)}</div>
        <div class="h-sub">${esc(direction)}</div>
      </div>

      <div class="header-center">
        ${ministryLogo ? `<img class="ministry-logo-img" src="${esc(ministryLogo)}" alt="Emblème" />` : `<div class="brand-title">L'CONQ</div>`}
        <div class="doc-badge">RAPPORT D&apos;ANALYSE DIAGNOSTIQUE &amp; SOUTIEN</div>
        <div class="doc-title-ar">تقرير التحليل التشخيصي وخطة الدعم والمعالجة البيداغوجية</div>
        <span class="school-yr-pill">Année Scolaire : ${esc(schoolYear)}</span>
      </div>

      <div class="header-side right">
        <div class="r-school">${esc(schoolName)}</div>
        <div>Matière : <strong>${esc(subject)}</strong></div>
        <div>Enseignant : <strong>${esc(teacherName)}</strong></div>
        <div>Date d&apos;édition : <strong>${esc(date)}</strong></div>
      </div>
    </div>

    <!-- 2. MÉTADONNÉES DE L'ÉVALUATION -->
    <div class="meta-grid">
      <div class="meta-col">
        <span class="meta-label">CLASSE &amp; NIVEAU :</span>
        <span class="meta-val">${esc(className)} · ${esc(levelLabel)}</span>
      </div>
      <div class="meta-col">
        <span class="meta-label">ÉVALUATION ANALYSÉE :</span>
        <span class="meta-val">${esc(controlName)}</span>
      </div>
      <div class="meta-col">
        <span class="meta-label">TYPE DU DOCUMENT :</span>
        <span class="meta-val">Devoir Surveillé (Contrôle Continu)</span>
      </div>
      <div class="meta-col">
        <span class="meta-label">SEUIL DE MAÎTRISE :</span>
        <span class="meta-val" style="color: #4338ca;">10,00 / 20 (Validation)</span>
      </div>
    </div>

    <!-- 3. INDICATEURS STATISTIQUES GLOBAUX -->
    <div class="section-title">
      <span class="sec-left">
        <span class="sec-badge">1</span>
        <span class="sec-title-text">Indicateurs Chiffrés Globaux de l&apos;Évaluation</span>
      </span>
      <span class="sec-ar">المؤشرات الإحصائية العامة</span>
    </div>

    <div class="kpi-row">
      <div class="kpi-card">
        <div class="kpi-title">Effectif Total</div>
        <div class="kpi-num">${totalStudents}</div>
        <div class="kpi-sub">${absents > 0 ? `${absents} absent(s)` : 'Inscrits'}</div>
      </div>
      <div class="kpi-card kpi-blue">
        <div class="kpi-title">Présents</div>
        <div class="kpi-num" style="color:#0369a1;">${presents}</div>
        <div class="kpi-sub">${totalStudents > 0 ? `${Math.round((presents / totalStudents) * 100)}%` : '100%'}</div>
      </div>
      <div class="kpi-card kpi-indigo">
        <div class="kpi-title">Moyenne Classe</div>
        <div class="kpi-num" style="color: ${avgColor};">${esc(avg)} / 20</div>
        <div class="kpi-sub">Seuil 10,00</div>
      </div>
      <div class="kpi-card kpi-red">
        <div class="kpi-title">Note Minimale</div>
        <div class="kpi-num" style="color: #dc2626;">${esc(min)}</div>
        <div class="kpi-sub">/ 20</div>
      </div>
      <div class="kpi-card kpi-green">
        <div class="kpi-title">Note Maximale</div>
        <div class="kpi-num" style="color: #15803d;">${esc(max)}</div>
        <div class="kpi-sub">/ 20</div>
      </div>
      <div class="kpi-card highlight">
        <div class="kpi-title">Taux de Réussite</div>
        <div class="kpi-num" style="color: #15803d;">${esc(successRate)}%</div>
        <div class="kpi-sub">${excellenceGroup.length}/${presents} élèves</div>
      </div>
    </div>

    <!-- 4. DISTRIBUTION DES RÉSULTATS -->
    <div class="dist-container">
      <div class="dist-hdr">
        <span>RÉPARTITION DES NOTES PAR TRANCHES</span>
        <span>Total analysé : ${presents} copie(s)</span>
      </div>
      <div class="dist-bar-flex">
        <div class="dist-seg" style="width: ${pct1}%; background: #ef4444;" title="< 5/20 : ${dist.tier1}">${pct1 >= 9 ? `${Math.round(pct1)}%` : ''}</div>
        <div class="dist-seg" style="width: ${pct2}%; background: #f97316;" title="5 - 9.75 : ${dist.tier2}">${pct2 >= 9 ? `${Math.round(pct2)}%` : ''}</div>
        <div class="dist-seg" style="width: ${pct3}%; background: #0ea5e9;" title="10 - 13.75 : ${dist.tier3}">${pct3 >= 9 ? `${Math.round(pct3)}%` : ''}</div>
        <div class="dist-seg" style="width: ${pct4}%; background: #16a34a;" title=">= 14 : ${dist.tier4}">${pct4 >= 9 ? `${Math.round(pct4)}%` : ''}</div>
      </div>
      <div class="dist-legend">
        <div class="dist-leg-item" style="color:#b91c1c;"><span class="dist-dot" style="background:#ef4444;"></span>[0 - 5[ : ${dist.tier1} él. (${Math.round(pct1)}%)</div>
        <div class="dist-leg-item" style="color:#c2410c;"><span class="dist-dot" style="background:#f97316;"></span>[5 - 10[ : ${dist.tier2} él. (${Math.round(pct2)}%)</div>
        <div class="dist-leg-item" style="color:#0369a1;"><span class="dist-dot" style="background:#0ea5e9;"></span>[10 - 14[ : ${dist.tier3} él. (${Math.round(pct3)}%)</div>
        <div class="dist-leg-item" style="color:#15803d;"><span class="dist-dot" style="background:#16a34a;"></span>[14 - 20] : ${dist.tier4} él. (${Math.round(pct4)}%)</div>
      </div>
    </div>

    <!-- 5. GRILLE DE MAÎTRISE DES COMPÉTENCES -->
    <div class="section-title">
      <span class="sec-left">
        <span class="sec-badge">2</span>
        <span class="sec-title-text">Grille Diagnostique par Compétence &amp; Capacité Évaluée</span>
      </span>
      <span class="sec-ar">تفريغ الكفايات والقدرات</span>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 24%;">Domaine / Exercice</th>
          <th style="width: 34%;">Capacité Mathématique Testée</th>
          <th style="width: 14%;" class="text-center">Taux de Maîtrise</th>
          <th style="width: 28%;">Diagnostic &amp; Erreurs Types Constatées</th>
        </tr>
      </thead>
      <tbody>
        ${effectiveCompetencies
          .map((c) => {
            const rateNum = Math.min(100, Math.max(0, parseFloat(c.rate) || 0));
            const tone = getMasteryTone(rateNum);
            return `
          <tr>
            <td><strong>${renderRichMathText(c.domain || c.name || 'Exercice')}</strong></td>
            <td>${renderRichMathText(c.capacity || c.desc || '-')}</td>
            <td class="text-center">
              <span class="rate-pill" style="color:${tone.color};background:${tone.bg};">${rateNum}%</span>
              <div class="rate-track"><div class="rate-fill" style="width:${rateNum}%;background:${tone.bar};"></div></div>
            </td>
            <td style="font-size: 8.3px; color: #475569;">${renderRichMathText(c.diagnostic || '-')}</td>
          </tr>`;
          })
          .join('')}
      </tbody>
    </table>

    <!-- 6. GROUPES PÉDAGOGIQUES DIFFÉRENCIÉS -->
    <div class="section-title">
      <span class="sec-left">
        <span class="sec-badge">3</span>
        <span class="sec-title-text">Constitution des Groupes de Besoin &amp; Différenciation</span>
      </span>
      <span class="sec-ar">المجموعات البيداغوجية</span>
    </div>

    <div class="groups-grid">
      <div class="group-card rem">
        <div class="group-header" style="color: #b91c1c;">
          <span>🔴 REMÉDIATION &amp; SOUTIEN (&lt; 10/20)</span>
          <span class="group-count-badge" style="background:#fee2e2;color:#991b1b;">${sortedRem.length} élève(s)</span>
        </div>
        <div class="group-chips">
          ${sortedRem.length === 0
            ? '<em>Aucun élève en situation de difficulté critique.</em>'
            : sortedRem.map((s, idx) => renderStudentChip(s, idx, 'rem')).join('')}
        </div>
      </div>

      <div class="group-card exc">
        <div class="group-header" style="color: #15803d;">
          <span>🟢 APPROFONDISSEMENT &amp; EXCELLENCE (≥ 10/20)</span>
          <span class="group-count-badge" style="background:#dcfce7;color:#166534;">${sortedExc.length} élève(s)</span>
        </div>
        <div class="group-chips">
          ${sortedExc.length === 0
            ? '<em>Aucun élève au-dessus de la moyenne.</em>'
            : sortedExc.map((s, idx) => renderStudentChip(s, idx, 'exc')).join('')}
        </div>
      </div>
    </div>

    <!-- 7. PLAN D'ACTION DE SOUTIEN ET REMÉDIATION -->
    <div class="section-title">
      <span class="sec-left">
        <span class="sec-badge">4</span>
        <span class="sec-title-text">Plan d&apos;Action Pédagogique Retenu</span>
      </span>
      <span class="sec-ar">خطة الدعم والمعالجة المعتمدة</span>
    </div>

    <div class="action-box">
      ${remediationPlan
        ? renderRichMathText(remediationPlan)
        : `
          <div><strong>1. Séances de Remédiation Ciblée (Groupe 1) :</strong> Distribution d'une <em>Fiche de Remédiation</em> comportant des rappels de cours synthétiques et des exercices guidés ciblant les erreurs types relevées.</div>
          <div style="margin-top:3px;"><strong>2. Activités d'Approfondissement (Groupe 2) :</strong> Résolution autonome de problèmes de synthèse et questions préparatoires aux examens et concours (ENSA / ENSAM / Médecine).</div>
          <div style="margin-top:3px;"><strong>3. Réévaluation Formative :</strong> Mini-test de validation des acquis programmé dans un délai de 10 jours.</div>
        `}
    </div>

    <!-- 8. SIGNATURES ET VISAS -->
    <div class="signatures-row">
      <div class="sig-cell">
        <span class="sig-title">Signature de l&apos;Enseignant</span>
        <span class="sig-name">${esc(teacherName)}</span>
      </div>
      <div class="sig-cell">
        <span class="sig-title">Visa de l&apos;Administration Pédagogique</span>
        <span class="sig-hint">تأشيرة الحراسة العامة / الإدارة</span>
      </div>
      <div class="sig-cell">
        <span class="sig-title">Visa de l&apos;Inspection Pédagogique</span>
        <span class="sig-hint">تأشيرة مفتش مادة الرياضيات</span>
      </div>
    </div>
  </div>

  <script>
    function toggleDiagCompact() {
      var on = document.body.classList.toggle('diag-compact');
      var btn = document.getElementById('btnDiagCompact');
      if (btn) btn.classList.toggle('active', on);
    }
    var _origNames = [];
    function toggleDiagAnon() {
      var on = document.body.classList.toggle('diag-anon');
      var btn = document.getElementById('btnDiagAnon');
      if (btn) btn.classList.toggle('active', on);
      var els = document.querySelectorAll('.chip-name');
      els.forEach(function(el, i) {
        if (on) {
          if (_origNames[i] === undefined) _origNames[i] = el.textContent;
          el.textContent = el.getAttribute('data-anon-label') || ('Élève ' + (i + 1));
        } else if (_origNames[i] !== undefined) {
          el.textContent = _origNames[i];
        }
      });
    }
  </script>
</body>
</html>`;
}

/**
 * Triggers the browser print preview window for the diagnostic report
 */
export function openDiagnosticReportPrintWindow(diagnosticData = {}) {
  const html = buildDiagnosticReportHTML(diagnosticData);
  openHtmlPrintWindow(html, {
    fallbackAlert: 'Veuillez autoriser les fenêtres pop-up pour imprimer le rapport diagnostique.',
    autoPrint: false,
  });
}
