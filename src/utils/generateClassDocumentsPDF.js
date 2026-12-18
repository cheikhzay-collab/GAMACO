// src/utils/generateClassDocumentsPDF.js
// Executive printable HTML & PDF generator for Class Roster (Liste Officielle),
// Continuous Assessment Grades Sheet (Relevé des Notes), and Homework Tracking (Suivi des Devoirs).

import { getLevelDisplayName, buildPdfDocumentTitle, openHtmlPrintWindow } from './levelHelpers.js';

const esc = (s) => {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

export const getInstitutionProfile = (options = {}) => {
  const ls = (key) => {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    return (window.localStorage.getItem(key) || '').trim();
  };
  const nowYear = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const fallbackYear = month >= 9 ? `${nowYear}/${nowYear + 1}` : `${nowYear - 1}/${nowYear}`;

  const lsTeacher = ls('profName');
  const optTeacher = (options.teacher && !/^directeur\s*g[eé]n[eé]ral$/i.test(String(options.teacher).trim()))
    ? String(options.teacher).trim()
    : '';

  return {
    teacher: lsTeacher || optTeacher || 'Professeur',
    school: ls('profSchool') || options.school || 'Établissement Scolaire',
    academy: ls('profAcademy') || options.academy || 'AREF',
    direction: ls('profDirection') || options.direction || 'Direction Provinciale',
    subject: ls('profSubject') || options.subject || 'Mathématiques',
    academicYear: ls('profAcademicYear') || ls('academicYear') || options.academicYear || options.year || fallbackYear,
    ministryLogo: ls('ministryLogo') || options.ministryLogo || '',
  };
};

export const resolveStudentGradeMap = (classObj, student) => {
  if (!classObj?.grades || !student) return {};
  const idUpper = student.id ? String(student.id).toUpperCase() : '';
  const massar = student.massarCode ? String(student.massarCode) : '';
  const massarUpper = massar.toUpperCase();
  const emailPrefix = student.email ? String(student.email).split('@')[0].toUpperCase() : '';
  return (
    classObj.grades[student.id] ||
    classObj.grades[idUpper] ||
    classObj.grades[massar] ||
    classObj.grades[massarUpper] ||
    classObj.grades[emailPrefix] ||
    {}
  );
};

export const parseValidGrade = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(String(raw).replace(',', '.'));
  return Number.isFinite(num) ? num : null;
};

const getGradeStyle = (val) => {
  if (val === null) return { label: '—', color: '#64748b', bg: '#f8fafc', border: '#e2e8f0' };
  if (val >= 16) return { label: 'Très Bien', color: '#15803d', bg: '#dcfce7', border: '#bbf7d0' };
  if (val >= 14) return { label: 'Bien', color: '#047857', bg: '#d1fae5', border: '#a7f3d0' };
  if (val >= 12) return { label: 'Assez Bien', color: '#0369a1', bg: '#e0f2fe', border: '#bae6fd' };
  if (val >= 10) return { label: 'Passable', color: '#b45309', bg: '#fef3c7', border: '#fde68a' };
  return { label: 'À soutenir', color: '#b91c1c', bg: '#fee2e2', border: '#fecaca' };
};

const renderEmblemSvg = (ministryLogo) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:36px;width:auto;object-fit:contain;display:block;margin:0 auto 2px;" />`;
  }
  return `
    <svg width="32" height="32" viewBox="0 0 40 40" fill="none" style="display:block;margin:0 auto 2px;">
      <circle cx="20" cy="20" r="18" fill="#f0f9ff" stroke="#004475" stroke-width="1.5"/>
      <polygon points="20,6 23.6,15.4 33.5,15.4 25.5,21.2 28.5,31 20,25.1 11.5,31 14.5,21.2 6.5,15.4 16.4,15.4" fill="#b8862d" fill-opacity="0.18" stroke="#004475" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="20" cy="20" r="3.5" fill="#0284c7"/>
    </svg>
  `;
};

export function buildClassDocumentHTML(docType, classObj = {}, students = [], options = {}) {
  const profile = getInstitutionProfile(options);
  const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const levelLabel = getLevelDisplayName(classObj?.level || 'common_core_sci', false);
  const className = classObj?.name || 'Classe';
  const controls = classObj?.controls || [];
  const homeworkCols = classObj?.homeworkColumns || ['Devoir 1', 'Devoir 2', 'Devoir 3'];
  const defaultOrientation = (docType === 'grades' && controls.length >= 4) || (docType === 'homework' && homeworkCols.length >= 5)
    ? 'landscape'
    : 'portrait';

  const typeMeta = {
    list: {
      badge: 'DOCUMENT OFFICIEL • EFFECTIF',
      title: 'LISTE OFFICIELLE DES ÉLÈVES',
      subtitle: 'État nominatif de la classe & feuille d’émargement',
      pdfType: 'Liste Officielle',
    },
    grades: {
      badge: 'ÉVALUATION • CONTRÔLE CONTINU',
      title: 'RELEVÉ DES NOTES & SYNTHÈSE DE CLASSE',
      subtitle: `Contrôles continus de ${profile.subject} — Analyse statistique`,
      pdfType: 'Relevé des Notes',
    },
    homework: {
      badge: 'SUIVI PÉDAGOGIQUE • TRAVAUX',
      title: 'FICHE DE SUIVI DES DEVOIRS',
      subtitle: `Assiduité et réalisation des travaux en ${profile.subject}`,
      pdfType: 'Suivi Devoirs',
    },
  }[docType] || {
    badge: 'DOCUMENT OFFICIEL',
    title: 'FICHE DE CLASSE',
    subtitle: 'Suivi pédagogique',
    pdfType: 'Document Classe',
  };

  const pdfTitle = buildPdfDocumentTitle({
    level: className,
    docType: typeMeta.pdfType,
    title: profile.academicYear.replace('/', '-'),
    fallbackTitle: `${typeMeta.pdfType} - ${className}`,
  });

  // Compute grades analytics when needed (sorted cleanly by assigned studentNumber)
  const orderedStudents = [...students].sort((a, b) => {
    const na = Number(a?.studentNumber ?? a?.numero);
    const nb = Number(b?.studentNumber ?? b?.numero);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return 0;
  });

  const studentRows = orderedStudents.map((st, idx) => {
    const gradesMap = resolveStudentGradeMap(classObj, st);
    const parsedGrades = controls.map((c) => parseValidGrade(gradesMap[c]));
    const validNums = parsedGrades.filter((n) => n !== null);
    const avg = validNums.length > 0 ? validNums.reduce((a, b) => a + b, 0) / validNums.length : null;
    const dob = st.birthDate || st.dob || st.crm?.notes?.[0]?.split('Naissance : ')?.[1] || '01/01/2009';
    const rawNum = Number(st.studentNumber ?? st.numero);
    const studentNumber = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : idx + 1;
    return {
      index: studentNumber,
      student: st,
      massar: st.massarCode || st.id || '—',
      name: st.name || 'Élève',
      dob,
      parsedGrades,
      avg,
      gradesMap,
    };
  });

  const validStudentAvgs = studentRows.map((r) => r.avg).filter((v) => v !== null);
  const classGeneralAvg = validStudentAvgs.length > 0
    ? (validStudentAvgs.reduce((a, b) => a + b, 0) / validStudentAvgs.length)
    : null;
  const passCount = validStudentAvgs.filter((v) => v >= 10).length;
  const passRate = validStudentAvgs.length > 0 ? ((passCount / validStudentAvgs.length) * 100).toFixed(1) : null;
  const maxAvg = validStudentAvgs.length > 0 ? Math.max(...validStudentAvgs) : null;
  const minAvg = validStudentAvgs.length > 0 ? Math.min(...validStudentAvgs) : null;

  const perControlStats = controls.map((_, cIdx) => {
    const vals = studentRows.map((r) => r.parsedGrades[cIdx]).filter((v) => v !== null);
    if (vals.length === 0) return { avg: '—', min: '—', max: '—', passRate: '—' };
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const passed = vals.filter((v) => v >= 10).length;
    return {
      avg: mean.toFixed(2),
      min: Math.min(...vals).toFixed(2),
      max: Math.max(...vals).toFixed(2),
      passRate: `${((passed / vals.length) * 100).toFixed(0)}%`,
    };
  });

  let bodySectionHtml = '';

  if (docType === 'list') {
    bodySectionHtml = `
      <div class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">CLASSE / SECTION</span>
          <span class="kpi-value primary">${esc(className)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">NIVEAU & FILIÈRE</span>
          <span class="kpi-value">${esc(levelLabel)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">EFFECTIF OFFICIEL</span>
          <span class="kpi-value">${students.length} Élèves</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">ENSEIGNANT</span>
          <span class="kpi-value primary">${esc(profile.teacher)}</span>
        </div>
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th style="width: 6%;" class="text-center">N°</th>
            <th style="width: 19%;">Code Massar</th>
            <th style="width: 41%;">Nom &amp; Prénom</th>
            <th style="width: 14%;" class="text-center">Né(e) le</th>
            <th style="width: 20%;" class="text-center col-emargement">Émargement / Remarques</th>
          </tr>
        </thead>
        <tbody>
          ${studentRows.length === 0 ? `
            <tr><td colspan="5" class="empty-row">Aucun élève inscrit dans cette classe.</td></tr>
          ` : studentRows.map((r) => `
            <tr>
              <td class="text-center"><span class="num-pill">${String(r.index).padStart(2, '0')}</span></td>
              <td class="mono-code">${esc(r.massar)}</td>
              <td class="student-name">${esc(r.name)}</td>
              <td class="text-center muted-cell">${esc(r.dob)}</td>
              <td class="sig-line-cell col-emargement"></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (docType === 'grades') {
    bodySectionHtml = `
      <div class="kpi-strip kpi-strip-5">
        <div class="kpi-card">
          <span class="kpi-label">CLASSE &amp; NIVEAU</span>
          <span class="kpi-value primary">${esc(className)}</span>
          <span class="kpi-sub">${esc(levelLabel)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">MOYENNE GÉNÉRALE</span>
          <span class="kpi-value">${classGeneralAvg !== null ? `${classGeneralAvg.toFixed(2)} / 20` : '—'}</span>
          <span class="kpi-sub">${validStudentAvgs.length} / ${students.length} évalués</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">TAUX DE RÉUSSITE (≥ 10)</span>
          <span class="kpi-value success">${passRate !== null ? `${passRate}%` : '—'}</span>
          <span class="kpi-sub">${passCount} élèves ≥ 10/20</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">EXTREMUMS (MIN / MAX)</span>
          <span class="kpi-value">${minAvg !== null ? `${minAvg.toFixed(2)} / ${maxAvg.toFixed(2)}` : '—'}</span>
          <span class="kpi-sub">Étendue de classe</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">MATIÈRE &amp; ÉDITION</span>
          <span class="kpi-value">${esc(profile.subject)}</span>
          <span class="kpi-sub">${esc(dateStr)}</span>
        </div>
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th style="width: 5%;" class="text-center">N°</th>
            <th style="width: 14%;">Massar</th>
            <th style="width: 27%;">Nom &amp; Prénom</th>
            ${controls.map((c) => `<th class="text-center">${esc(c)}<div class="th-sub">/ 20</div></th>`).join('')}
            <th class="text-center" style="width: 11%;">Moyenne</th>
            <th class="text-center" style="width: 13%;">Appréciation</th>
          </tr>
        </thead>
        <tbody>
          ${studentRows.length === 0 ? `
            <tr><td colspan="${controls.length + 5}" class="empty-row">Aucun élève inscrit dans cette classe.</td></tr>
          ` : studentRows.map((r) => {
            const stStyle = getGradeStyle(r.avg);
            return `
              <tr>
                <td class="text-center"><span class="num-pill">${String(r.index).padStart(2, '0')}</span></td>
                <td class="mono-code">${esc(r.massar)}</td>
                <td class="student-name">${esc(r.name)}</td>
                ${r.parsedGrades.map((g) => {
                  if (g === null) return '<td class="text-center muted-cell">—</td>';
                  const tone = g < 10 ? 'grade-low' : g >= 14 ? 'grade-high' : 'grade-mid';
                  return `<td class="text-center ${tone}">${g.toFixed(2)}</td>`;
                }).join('')}
                <td class="text-center avg-col">
                  ${r.avg !== null ? `<span class="avg-badge" style="color:${stStyle.color};background:${stStyle.bg};border:1px solid ${stStyle.border};">${r.avg.toFixed(2)}</span>` : '<span class="muted-cell">—</span>'}
                </td>
                <td class="text-center">
                  <span class="appr-pill" style="color:${stStyle.color};background:${stStyle.bg};border:1px solid ${stStyle.border};">${stStyle.label}</span>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
        <tfoot>
          <tr class="summary-row">
            <td colspan="3" class="text-right">Moyenne par Contrôle :</td>
            ${perControlStats.map((st) => `<td class="text-center summary-val">${st.avg}</td>`).join('')}
            <td class="text-center summary-val">${classGeneralAvg !== null ? classGeneralAvg.toFixed(2) : '—'}</td>
            <td class="text-center summary-note">${passRate !== null ? `${passRate}% ≥ 10` : '—'}</td>
          </tr>
          <tr class="summary-subrow">
            <td colspan="3" class="text-right">Min / Max (Taux ≥ 10) :</td>
            ${perControlStats.map((st) => `<td class="text-center">${st.min === '—' ? '—' : `${st.min} / ${st.max} (${st.passRate})`}</td>`).join('')}
            <td class="text-center">${minAvg !== null ? `${minAvg.toFixed(2)} / ${maxAvg.toFixed(2)}` : '—'}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    `;
  } else {
    bodySectionHtml = `
      <div class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">CLASSE / SECTION</span>
          <span class="kpi-value primary">${esc(className)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">NIVEAU</span>
          <span class="kpi-value">${esc(levelLabel)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">MATIÈRE</span>
          <span class="kpi-value">${esc(profile.subject)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">DATE DE SUIVI</span>
          <span class="kpi-value">${esc(dateStr)}</span>
        </div>
      </div>

      <table class="doc-table">
        <thead>
          <tr>
            <th style="width: 6%;" class="text-center">N°</th>
            <th style="width: 32%;">Nom &amp; Prénom</th>
            ${homeworkCols.map((hw) => `<th class="text-center">${esc(hw)}</th>`).join('')}
            <th style="width: 24%;">Observations</th>
          </tr>
        </thead>
        <tbody>
          ${studentRows.map((r) => `
            <tr>
              <td class="text-center"><span class="num-pill">${String(r.index).padStart(2, '0')}</span></td>
              <td class="student-name">${esc(r.name)}</td>
              ${homeworkCols.map((hw) => {
                const isDone = classObj?.homework?.[r.student.id]?.[hw] || false;
                return `<td class="text-center">${isDone ? '<span class="hw-done">✓ Fait</span>' : '<span class="hw-todo">☐</span>'}</td>`;
              }).join('')}
              <td class="sig-line-cell"></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  return `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <title>${esc(pdfTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style id="docDynamicPageStyle">
    @page {
      size: A4 ${defaultOrientation};
      margin: 9mm 10mm 11mm 10mm;
      @bottom-left {
        content: "${esc(profile.school)} • ${esc(className)}";
        font-family: 'Inter', sans-serif;
        font-size: 7.5pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " / " counter(pages);
        font-family: 'Inter', sans-serif;
        font-size: 7.5pt;
        font-weight: 700;
        color: #004475;
      }
    }
  </style>
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: #0f172a;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      font-size: 10.5px;
      line-height: 1.38;
      -webkit-font-smoothing: antialiased;
    }
    #docPreviewToolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #0f172a;
      color: #f8fafc;
      padding: 9px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
    }
    .tb-group {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .tb-pill {
      display: inline-flex;
      background: rgba(255, 255, 255, 0.1);
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 999px;
      padding: 2px;
      gap: 2px;
    }
    .tb-btn {
      background: transparent;
      color: #cbd5e1;
      border: none;
      border-radius: 999px;
      padding: 4px 11px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }
    .tb-btn.active {
      background: #0284c7;
      color: #ffffff;
    }
    .tb-print-btn {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 7px 16px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      font-family: inherit;
      box-shadow: 0 2px 8px rgba(5, 150, 105, 0.35);
    }
    #docSheet {
      width: ${defaultOrientation === 'landscape' ? '297mm' : '210mm'};
      max-width: calc(100% - 24px);
      margin: 14px auto 28px auto;
      background: #ffffff;
      padding: 10mm 11mm;
      border-radius: 6px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
    }
    @media print {
      body { background: #ffffff !important; }
      #docPreviewToolbar { display: none !important; }
      #docSheet {
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
    }

    /* Official Header */
    .inst-header {
      border: 1.5px solid #004475;
      border-top: 3.5px solid #004475;
      border-radius: 7px;
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
      padding: 9px 13px;
      display: grid;
      grid-template-columns: 1.15fr 1.45fr 1.15fr;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }
    .inst-col-left {
      font-size: 9px;
      color: #334155;
      line-height: 1.45;
      border-right: 1px solid #bae6fd;
      padding-right: 10px;
    }
    .inst-col-left strong {
      color: #004475;
      font-weight: 700;
    }
    .inst-col-center {
      text-align: center;
      padding: 0 6px;
    }
    .inst-col-right {
      text-align: right;
      border-left: 1px solid #bae6fd;
      padding-left: 10px;
      font-size: 9px;
      color: #334155;
      line-height: 1.45;
    }
    .inst-ar {
      font-family: 'Cairo', sans-serif;
      font-weight: 700;
      font-size: 9.5px;
      color: #004475;
      direction: rtl;
    }
    .inst-badge {
      display: inline-block;
      font-size: 7.8px;
      font-weight: 800;
      letter-spacing: 0.09em;
      color: #0369a1;
      background: #e0f2fe;
      border: 1px solid #7dd3fc;
      border-radius: 999px;
      padding: 2px 10px;
      margin-bottom: 4px;
    }
    .inst-title {
      margin: 0;
      font-size: 13.5px;
      font-weight: 800;
      color: #004475;
      letter-spacing: 0.02em;
      line-height: 1.2;
    }
    .inst-sub {
      margin-top: 2px;
      font-size: 9px;
      color: #475569;
      font-weight: 500;
    }
    .inst-year-pill {
      display: inline-block;
      margin-top: 4px;
      font-size: 8.5px;
      font-weight: 700;
      color: #004475;
      background: #fef9c3;
      border: 1px solid #fde047;
      border-radius: 4px;
      padding: 1px 7px;
    }

    /* KPI Strip */
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
      margin-bottom: 10px;
    }
    .kpi-strip-5 {
      grid-template-columns: repeat(5, 1fr);
    }
    .kpi-card {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-top: 2.5px solid #0284c7;
      border-radius: 5px;
      padding: 6px 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
    }
    .kpi-label {
      font-size: 7.3px;
      font-weight: 800;
      color: #64748b;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .kpi-value {
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
    }
    .kpi-value.primary { color: #004475; }
    .kpi-value.success { color: #15803d; }
    .kpi-sub {
      font-size: 8px;
      color: #64748b;
      margin-top: 1px;
    }

    /* Document Table */
    .doc-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      border: 1.4px solid #004475;
    }
    .doc-table thead {
      display: table-header-group;
    }
    .doc-table tfoot {
      display: table-row-group;
    }
    .doc-table tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .doc-table th {
      background: #004475;
      color: #ffffff;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 6px 7px;
      border: 1px solid #0369a1;
      text-align: left;
      vertical-align: middle;
    }
    .th-sub {
      font-size: 7.5px;
      font-weight: 500;
      color: #bae6fd;
      margin-top: 1px;
    }
    .doc-table td {
      border: 1px solid #cbd5e1;
      padding: 4.5px 7px;
      vertical-align: middle;
      color: #0f172a;
    }
    .doc-table tbody tr:nth-child(even) td {
      background: #f8fbff;
    }
    .num-pill {
      display: inline-block;
      font-size: 8.5px;
      font-weight: 700;
      color: #475569;
      background: #f1f5f9;
      border-radius: 4px;
      padding: 1px 5px;
    }
    .mono-code {
      font-family: ui-monospace, 'Cascadia Mono', 'Consolas', monospace;
      font-size: 9.5px;
      font-weight: 700;
      color: #004475;
      letter-spacing: 0.03em;
    }
    .student-name {
      font-weight: 600;
      color: #0f172a;
    }
    .muted-cell {
      color: #64748b;
      font-size: 9.5px;
    }
    .grade-high { font-weight: 700; color: #15803d; }
    .grade-mid { font-weight: 600; color: #0f172a; }
    .grade-low { font-weight: 700; color: #dc2626; background: #fef2f2 !important; }
    .avg-badge, .appr-pill {
      display: inline-block;
      border-radius: 999px;
      padding: 1.5px 7px;
      font-size: 9px;
      font-weight: 700;
      white-space: nowrap;
    }
    .hw-done {
      display: inline-block;
      color: #15803d;
      background: #dcfce7;
      border: 1px solid #bbf7d0;
      border-radius: 4px;
      padding: 1px 6px;
      font-size: 8.5px;
      font-weight: 700;
    }
    .hw-todo {
      color: #94a3b8;
      font-size: 11px;
    }
    .summary-row td {
      background: #eff6ff !important;
      font-weight: 700;
      color: #004475;
      border-top: 1.5px solid #004475;
      padding: 5.5px 7px;
    }
    .summary-val {
      font-size: 10px;
      font-weight: 800;
      color: #004475;
    }
    .summary-note {
      font-size: 8.5px;
      color: #15803d;
      font-weight: 700;
    }
    .summary-subrow td {
      background: #f8fafc !important;
      font-size: 8.5px;
      color: #475569;
      font-weight: 600;
    }
    .empty-row {
      text-align: center;
      padding: 18px !important;
      color: #64748b;
      font-style: italic;
    }
    .text-center { text-align: center !important; }
    .text-right { text-align: right !important; }

    /* Footer Visas */
    .doc-footer-visas {
      margin-top: 14px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .visa-card {
      border: 1px solid #cbd5e1;
      border-top: 2px solid #004475;
      border-radius: 5px;
      padding: 8px 12px;
      min-height: 62px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: #f8fafc;
    }
    .visa-title {
      font-size: 8.5px;
      font-weight: 800;
      text-transform: uppercase;
      color: #475569;
      letter-spacing: 0.05em;
    }
    .visa-name {
      font-size: 10.5px;
      font-weight: 700;
      color: #004475;
      text-align: right;
    }
    .hide-emargement .col-emargement {
      display: none !important;
    }
  </style>
</head>
<body>
  <div id="docPreviewToolbar">
    <div class="tb-group">
      <strong style="font-size: 12.5px;">Aperçu PDF — ${esc(className)}</strong>
      <div class="tb-pill">
        <button type="button" class="tb-btn ${defaultOrientation === 'portrait' ? 'active' : ''}" data-orient="portrait" onclick="setDocOrient('portrait')">Portrait</button>
        <button type="button" class="tb-btn ${defaultOrientation === 'landscape' ? 'active' : ''}" data-orient="landscape" onclick="setDocOrient('landscape')">Paysage</button>
      </div>
      ${docType === 'list' ? `
        <button type="button" class="tb-btn active" id="btnToggleEmargement" style="border:1px solid rgba(255,255,255,0.25);" onclick="toggleEmargement()">✓ Colonne Émargement</button>
      ` : ''}
    </div>
    <button type="button" class="tb-print-btn" onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  </div>

  <div id="docSheet">
    <header class="inst-header">
      <div class="inst-col-left">
        <div><strong>Établissement :</strong> ${esc(profile.school)}</div>
        <div><strong>AREF / DP :</strong> ${esc(profile.academy)} · ${esc(profile.direction)}</div>
        <div><strong>Matière :</strong> ${esc(profile.subject)}</div>
        <div><strong>Enseignant :</strong> ${esc(profile.teacher)}</div>
      </div>
      <div class="inst-col-center">
        ${renderEmblemSvg(profile.ministryLogo)}
        <div class="inst-badge">${esc(typeMeta.badge)}</div>
        <h1 class="inst-title">${esc(typeMeta.title)}</h1>
        <div class="inst-sub">${esc(typeMeta.subtitle)}</div>
      </div>
      <div class="inst-col-right">
        <div class="inst-ar">المملكة المغربية</div>
        <div class="inst-ar" style="font-size:8.5px;color:#334155;">وزارة التربية الوطنية والتعليم الأولي والرياضة</div>
        <div class="inst-year-pill">Année Scolaire : ${esc(profile.academicYear)}</div>
        <div style="margin-top:2px;">Édité le : <strong>${esc(dateStr)}</strong></div>
      </div>
    </header>

    ${bodySectionHtml}

    <footer class="doc-footer-visas">
      <div class="visa-card">
        <div class="visa-title">Visa de l'Administration / Direction Pédagogique</div>
        <div class="visa-name" style="color:#94a3b8;font-size:9px;font-weight:500;">Cachet &amp; Signature</div>
      </div>
      <div class="visa-card">
        <div class="visa-title">Signature de l'Enseignant</div>
        <div class="visa-name">${esc(profile.teacher)}</div>
      </div>
    </footer>
  </div>

  <script>
    function setDocOrient(orient) {
      var st = document.getElementById('docDynamicPageStyle');
      if (st) {
        st.textContent = st.textContent.replace(/size:\\s*A4\\s+(?:portrait|landscape)/i, 'size: A4 ' + orient);
      }
      var sheet = document.getElementById('docSheet');
      if (sheet) sheet.style.width = orient === 'landscape' ? '297mm' : '210mm';
      document.querySelectorAll('[data-orient]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-orient') === orient);
      });
    }
    function toggleEmargement() {
      var sheet = document.getElementById('docSheet');
      var btn = document.getElementById('btnToggleEmargement');
      if (!sheet) return;
      var hidden = sheet.classList.toggle('hide-emargement');
      if (btn) {
        btn.classList.toggle('active', !hidden);
        btn.textContent = (hidden ? '✕ ' : '✓ ') + 'Colonne Émargement';
      }
    }
  </script>
</body>
</html>`;
}

export function openClassDocumentPrintWindow(docType, classObj = {}, students = [], options = {}) {
  const html = buildClassDocumentHTML(docType, classObj, students, options);
  return openHtmlPrintWindow(html, {
    fallbackAlert: "Veuillez autoriser les fenêtres pop-up dans votre navigateur pour afficher et imprimer ce document.",
    autoPrint: false,
  });
}
