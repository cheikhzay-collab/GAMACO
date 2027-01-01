// src/utils/generateStudentProgressPDF.js
// Executive A4 printable HTML & PDF generator for Moroccan Student Progress & Diagnostic Reports
// (Bilan Pédagogique Individuel — بطاقة التتبع والتقييم الفردي للتلميذ)

import { normalizeLevel, getLevelDisplayName, buildPdfDocumentTitle, openHtmlPrintWindow } from './levelHelpers.js';
import { getInstitutionProfile, resolveStudentGradeMap, parseValidGrade } from './generateClassDocumentsPDF.js';

const esc = (s) => {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

/**
 * Returns semantic tier styling & appreciation for a grade /20
 */
const getGradeBadge = (note) => {
  const n = parseValidGrade(note);
  if (n === null) return { label: 'Non noté', bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1', bar: '#94a3b8' };
  if (n >= 16) return { label: 'Très Bien', bg: '#dcfce7', color: '#15803d', border: '#86efac', bar: '#16a34a' };
  if (n >= 14) return { label: 'Bien', bg: '#d1fae5', color: '#047857', border: '#6ee7b7', bar: '#10b981' };
  if (n >= 12) return { label: 'Assez Bien', bg: '#e0f2fe', color: '#0369a1', border: '#7dd3fc', bar: '#0284c7' };
  if (n >= 10) return { label: 'Passable', bg: '#fef3c7', color: '#b45309', border: '#fcd34d', bar: '#d97706' };
  if (n >= 8)  return { label: 'Fragile (À soutenir)', bg: '#ffedd5', color: '#c2410c', border: '#fdba74', bar: '#ea580c' };
  return { label: 'Insuffisant (Urgent)', bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5', bar: '#dc2626' };
};

/**
 * Selects level-appropriate mathematical competencies (no raw LaTeX delimiters)
 */
const getCompetenciesForLevel = (rawLevel) => {
  const lvl = normalizeLevel(rawLevel);
  if (lvl === 'common_core_sci') {
    return [
      { name: 'Arithmétique & Ensembles de nombres', desc: 'Divisibilité, nombres premiers, ensembles ℕ, ℤ, ℚ et ℝ' },
      { name: 'Calcul vectoriel & Projection dans le plan', desc: 'Colinéarité, repère, relation de Chasles et barycentre' },
      { name: 'Ordre dans ℝ & Valeur absolue', desc: 'Encadrements, intervalles, inéquations et valeur absolue' },
      { name: 'Polynômes, Équations & Trigonométrie', desc: 'Factorisation, second degré, cercle trigonométrique' },
      { name: 'Rigueur de la rédaction mathématique', desc: 'Enchaînement logique (⇔ et ⇒) et justification claire' },
    ];
  }
  if (lvl.startsWith('1bac') && lvl !== '1bac_arts') {
    return [
      { name: 'Logique mathématique & Raisonnements', desc: 'Quantificateurs, absurde, contraposée et récurrence' },
      { name: 'Généralités sur les fonctions numériques', desc: 'Parité, monotonie, extrema et représentations graphiques' },
      { name: 'Suites numériques & Trigonométrie', desc: 'Suites arithmétiques/géométriques, formules de transformation' },
      { name: 'Limites & Dérivation des fonctions', desc: 'Opérations sur les limites, nombre dérivé et variations' },
      { name: 'Rigueur de la rédaction mathématique', desc: 'Usage précis des symboles (⇔ et ⇒) et justification' },
    ];
  }
  if (lvl.endsWith('arts')) {
    return [
      { name: 'Calcul algébrique & Proportionnalité', desc: 'Équations, inéquations, pourcentages et systèmes' },
      { name: 'Logique & Dénombrement', desc: 'Propositions logiques, cardinal et principes de comptage' },
      { name: 'Suites numériques de base', desc: 'Terme général et somme des termes d’une suite' },
      { name: 'Étude élémentaire des fonctions', desc: 'Dérivée simple, signe et tableau de variations' },
      { name: 'Clarté de présentation & justification', desc: 'Structuration soignée des étapes de résolution' },
    ];
  }
  return [
    { name: 'Limites & Continuité d’une fonction', desc: 'Théorème des valeurs intermédiaires, branches infinies, bijection' },
    { name: 'Dérivation & Étude complète des fonctions', desc: 'Dérivées usuelles/composées, convexité et courbes' },
    { name: 'Suites numériques & Convergence', desc: 'Raisonnement par récurrence, monotonie et limites' },
    { name: 'Primitives, Logarithmes & Intégration', desc: 'Fonctions ln / exp, calcul intégral et équations' },
    { name: 'Rigueur de la rédaction mathématique', desc: 'Usage précis de l’équivalence (⇔) et de l’implication (⇒)' },
  ];
};

const renderEmblemSvg = (ministryLogo) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:34px;width:auto;object-fit:contain;display:block;margin:0 auto 3px;" />`;
  }
  return `
    <svg width="30" height="30" viewBox="0 0 40 40" fill="none" style="display:block;margin:0 auto 2px;">
      <circle cx="20" cy="20" r="18" fill="#f0f9ff" stroke="#004475" stroke-width="1.5"/>
      <polygon points="20,6 23.6,15.4 33.5,15.4 25.5,21.2 28.5,31 20,25.1 11.5,31 14.5,21.2 6.5,15.4 16.4,15.4" fill="#b8862d" fill-opacity="0.18" stroke="#004475" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="20" cy="20" r="3.5" fill="#0284c7"/>
    </svg>
  `;
};

/**
 * Generates the HTML for a single student's progress report
 */
export function generateSingleStudentHTML(student, classObj = {}, options = {}) {
  const profile = getInstitutionProfile(options);
  const levelLabel = getLevelDisplayName(classObj.level || student.level || '2bac_pc_svt', false);
  const className = classObj.name || student.className || 'Classe';
  const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

  const controls = classObj.controls || [];
  const allStudents = classObj.students || [];
  const gradesMap = resolveStudentGradeMap(classObj, student);

  // Per-control class averages
  const controlAverages = {};
  controls.forEach((ctrl) => {
    const validGrades = allStudents
      .map((s) => parseValidGrade(resolveStudentGradeMap(classObj, s)[ctrl]))
      .filter((n) => n !== null);
    if (validGrades.length > 0) {
      const sum = validGrades.reduce((a, b) => a + b, 0);
      controlAverages[ctrl] = {
        avg: sum / validGrades.length,
        max: Math.max(...validGrades),
        min: Math.min(...validGrades),
      };
    } else {
      controlAverages[ctrl] = { avg: null, max: null, min: null };
    }
  });

  // Compute class ranking & student average
  const computeStudentAvg = (st) => {
    const gMap = resolveStudentGradeMap(classObj, st);
    const vals = controls.map((c) => parseValidGrade(gMap[c])).filter((n) => n !== null);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };

  const studentAvgNum = computeStudentAvg(student);
  const studentAvg = studentAvgNum !== null ? studentAvgNum.toFixed(2) : null;
  const badge = getGradeBadge(studentAvgNum);

  let rankText = '—';
  if (studentAvgNum !== null && allStudents.length > 0) {
    const rankedAvgs = allStudents
      .map((s) => computeStudentAvg(s))
      .filter((v) => v !== null)
      .sort((a, b) => b - a);
    const rankIdx = rankedAvgs.findIndex((v) => Math.abs(v - studentAvgNum) < 0.0001);
    if (rankIdx >= 0) {
      rankText = `${rankIdx + 1}${rankIdx === 0 ? 'er' : 'ème'} / ${rankedAvgs.length}`;
    }
  }

  const competencies = getCompetenciesForLevel(classObj.level || student.level);

  const getCompetencyStatus = (idx) => {
    if (studentAvgNum === null) return { icon: '○', label: 'Non évalué', color: '#64748b', bg: '#f1f5f9' };
    if (studentAvgNum >= 14) return { icon: '✓', label: 'Très bien acquis', color: '#15803d', bg: '#dcfce7' };
    if (studentAvgNum >= 11) {
      if (idx === 4) return { icon: '◐', label: 'En cours d’acquisition', color: '#b45309', bg: '#fef3c7' };
      return { icon: '✓', label: 'Acquis', color: '#047857', bg: '#d1fae5' };
    }
    if (studentAvgNum >= 8) {
      if (idx < 2) return { icon: '◐', label: 'En cours d’acquisition', color: '#b45309', bg: '#fef3c7' };
      return { icon: '!', label: 'À renforcer en priorité', color: '#dc2626', bg: '#fee2e2' };
    }
    return { icon: '!', label: 'Soutien indispensable', color: '#b91c1c', bg: '#fee2e2' };
  };

  return `
    <div class="student-page">
      <div>
        <!-- HEADER OFFICIEL -->
        <header class="header-official">
          <div class="header-side left">
            <div class="header-royaume">المملكة المغربية</div>
            <div class="header-min">وزارة التربية الوطنية والتعليم الأولي والرياضة</div>
            <div class="header-acad">${esc(profile.academy)}</div>
            <div class="header-dir">${esc(profile.direction)}</div>
          </div>
          <div class="header-center">
            ${renderEmblemSvg(profile.ministryLogo)}
            <div class="doc-badge">BILAN PÉDAGOGIQUE INDIVIDUEL</div>
            <div class="doc-title-ar">بطاقة التتبع والتقييم الفردي للتلميذ</div>
            <div class="school-year">Année Scolaire : ${esc(profile.academicYear)}</div>
          </div>
          <div class="header-side right">
            <div class="header-lycee">${esc(profile.school)}</div>
            <div>Matière : <strong>${esc(profile.subject)}</strong></div>
            <div>Enseignant : <strong>${esc(profile.teacher)}</strong></div>
            <div>Édité le : <strong>${esc(dateStr)}</strong></div>
          </div>
        </header>

        <!-- CARTE D'IDENTITÉ ET PERFORMANCE -->
        <section class="student-hero">
          <div class="hero-identity">
            <div class="id-grid">
              <div class="id-item span-2">
                <span class="id-label">NOM &amp; PRÉNOM (الاسم والنسب)</span>
                <span class="id-val name">${esc(student.name || 'Élève')}</span>
              </div>
              <div class="id-item">
                <span class="id-label">CODE MASSAR</span>
                <span class="id-val massar">${esc(student.massarCode || student.id || '—')}</span>
              </div>
              <div class="id-item">
                <span class="id-label">CLASSE${student.studentNumber || student.numero ? ' · N°' : ''}</span>
                <span class="id-val">${esc(className)}${student.studentNumber || student.numero ? ` — N° ${esc(student.studentNumber || student.numero)}` : ''}</span>
              </div>
              <div class="id-item span-2">
                <span class="id-label">NIVEAU &amp; FILIÈRE</span>
                <span class="id-val">${esc(levelLabel)}</span>
              </div>
            </div>
          </div>
          <div class="hero-score" style="border-color: ${badge.border}; background: ${badge.bg};">
            <div class="score-cap" style="color: ${badge.color};">MOYENNE GÉNÉRALE</div>
            <div class="score-num" style="color: ${badge.color};">${studentAvg !== null ? `${studentAvg}` : '—'}<span class="score-den"> / 20</span></div>
            <div class="score-meta-row">
              <span class="score-pill" style="background: #ffffff; color: ${badge.color}; border: 1px solid ${badge.border};">${esc(badge.label)}</span>
              <span class="rank-pill">Rang : <strong>${esc(rankText)}</strong></span>
            </div>
          </div>
        </section>

        <!-- 1. CONTRÔLES CONTINUS -->
        <div class="section-title-box">
          <span class="sec-num">1</span>
          <span class="sec-text">Résultats aux Contrôles Continus (عناصر المراقبة المستمرة)</span>
        </div>

        <table class="grades-table">
          <thead>
            <tr>
              <th style="width: 26%;">Évaluation / Devoir</th>
              <th style="width: 22%;" class="text-center">Note Élève / 20</th>
              <th style="width: 15%;" class="text-center">Moy. Classe</th>
              <th style="width: 12%;" class="text-center">Écart</th>
              <th style="width: 11%;" class="text-center">Min / Max</th>
              <th style="width: 14%;" class="text-center">Appréciation</th>
            </tr>
          </thead>
          <tbody>
            ${controls.length === 0 ? `
              <tr>
                <td colspan="6" style="text-align: center; color: #64748b; padding: 12px;">Aucun contrôle n'a encore été saisi pour cette classe.</td>
              </tr>
            ` : controls.map((ctrl) => {
              const n = parseValidGrade(gradesMap[ctrl]);
              const gBadge = getGradeBadge(n);
              const stats = controlAverages[ctrl] || { avg: null, min: null, max: null };
              const pct = n !== null ? Math.max(0, Math.min(100, (n / 20) * 100)) : 0;
              const delta = (n !== null && stats.avg !== null) ? (n - stats.avg) : null;
              const deltaHtml = delta !== null
                ? `<span style="font-weight:700;color:${delta >= 0 ? '#15803d' : '#dc2626'};">${delta >= 0 ? '+' : ''}${delta.toFixed(2)}</span>`
                : '<span style="color:#94a3b8;">—</span>';

              return `
                <tr>
                  <td><strong>${esc(ctrl)}</strong></td>
                  <td class="text-center">
                    ${n !== null ? `
                      <div class="grade-bar-wrap">
                        <span class="note-strong" style="color:${gBadge.color};">${n.toFixed(2)}</span>
                        <div class="mini-track"><div class="mini-fill" style="width:${pct.toFixed(0)}%;background:${gBadge.bar};"></div></div>
                      </div>
                    ` : '<span style="color:#94a3b8;">Non noté</span>'}
                  </td>
                  <td class="text-center" style="color:#475569;">${stats.avg !== null ? `${stats.avg.toFixed(2)}` : '—'}</td>
                  <td class="text-center">${deltaHtml}</td>
                  <td class="text-center" style="font-size:9px;color:#64748b;">
                    ${stats.min !== null ? `${stats.min.toFixed(1)} / ${stats.max.toFixed(1)}` : '—'}
                  </td>
                  <td class="text-center">
                    <span class="status-pill" style="background:${gBadge.bg};color:${gBadge.color};border:1px solid ${gBadge.border};">${esc(gBadge.label)}</span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <!-- 2. COMPÉTENCES -->
        <div class="section-title-box">
          <span class="sec-num">2</span>
          <span class="sec-text">Bilan d'Acquisition des Compétences Pédagogiques (شبكة تقييم الكفايات)</span>
        </div>

        <table class="competency-table">
          <thead>
            <tr>
              <th style="width: 42%;">Compétence &amp; Capacité Attendue</th>
              <th style="width: 36%;">Indicateurs d'évaluation</th>
              <th style="width: 22%;" class="text-center">Degré de Maîtrise</th>
            </tr>
          </thead>
          <tbody>
            ${competencies.map((comp, idx) => {
              const status = getCompetencyStatus(idx);
              return `
                <tr>
                  <td><strong>${esc(comp.name)}</strong></td>
                  <td style="font-size:9.5px;color:#475569;">${esc(comp.desc)}</td>
                  <td class="text-center">
                    <span class="comp-pill" style="color:${status.color};background:${status.bg};">
                      <strong>${status.icon}</strong> ${esc(status.label)}
                    </span>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <!-- 3. REMARQUES -->
        <div class="section-title-box">
          <span class="sec-num">3</span>
          <span class="sec-text">Observations de l'Enseignant &amp; Plan de Progression (توجيهات وملاحظات الأستاذ)</span>
        </div>

        <div class="teacher-remarks-box">
          <div class="remark-content">
            ${(() => {
              const savedRemarks = classObj?.remarks && typeof classObj.remarks === 'object' ? classObj.remarks : {};
              const customRemark = String(
                savedRemarks[student?.id] || savedRemarks[student?.massarCode] || ''
              ).trim();
              if (customRemark) {
                const isArRemark = /[\u0600-\u06FF]/.test(customRemark);
                return `
                  <div dir="${isArRemark ? 'rtl' : 'ltr'}" style="margin-bottom:6px;padding:6px 10px;border-radius:6px;background:#eef2ff;border-inline-start:3px solid #4f46e5;font-weight:800;color:#1e1b4b;font-size:11.5px;">
                    ${isArRemark ? 'ملاحظة الأستاذ (مسار) :' : 'Appréciation Massar :'} ${esc(customRemark)}
                  </div>
                `;
              }
              return '';
            })()}
            ${studentAvgNum !== null && studentAvgNum >= 14 ? `
              <strong>Excellent niveau &amp; régularité :</strong> L'élève fait preuve de solides capacités d'analyse et d'une rigueur appréciable dans la rédaction. Encouragé(e) à approfondir les exercices de synthèse et d'approfondissement pour viser l'excellence.
            ` : studentAvgNum !== null && studentAvgNum >= 10 ? `
              <strong>Travail satisfaisant avec potentiel de progression :</strong> Les notions essentielles sont acquises. Il convient de consolider la rapidité d'exécution, la maîtrise des techniques de calcul et la précision des justifications écrites.
            ` : `
              <strong>Plan de soutien et remédiation recommandé :</strong> Des difficultés persistent sur les bases méthodologiques et le calcul algébrique. Un entraînement régulier sur les exercices types et un suivi attentif des séances de soutien permettront de combler ces lacunes.
            `}
          </div>
        </div>
      </div>

      <!-- VISAS ET SIGNATURES -->
      <footer class="signatures-grid">
        <div class="sig-box">
          <div class="sig-title">Signature de l'Élève &amp; Tuteur</div>
          <div class="sig-space">توقيع ولي الأمر</div>
        </div>
        <div class="sig-box">
          <div class="sig-title">Visa de l'Enseignant (${esc(profile.subject)})</div>
          <div class="sig-prof-name">${esc(profile.teacher)}</div>
        </div>
        <div class="sig-box">
          <div class="sig-title">Cachet de l'Établissement</div>
          <div class="sig-space">خاتم الإدارة التربوية</div>
        </div>
      </footer>
    </div>
  `;
}

/**
 * Builds the complete multi-page or single-page printable HTML document
 */
export function buildStudentProgressDocumentHTML(students = [], classObj = {}, options = {}) {
  const isBulk = students.length > 1;
  const profile = getInstitutionProfile(options);
  const docTitle = buildPdfDocumentTitle({
    level: classObj?.name || classObj?.level || '',
    docType: isBulk ? 'Bilans Individuels' : 'Bilan Élève',
    title: isBulk ? profile.academicYear.replace('/', '-') : (students[0]?.name || 'Élève'),
    fallbackTitle: isBulk ? 'Bilans Individuels' : 'Bilan Élève',
  });

  const pagesHTML = students
    .map((st) => generateSingleStudentHTML(st, classObj, options))
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="utf-8" />
  <title>${esc(docTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@500;600;700;800&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 9mm;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      color: #0f172a;
      background: #e2e8f0;
      font-size: 10.5px;
      line-height: 1.38;
      -webkit-font-smoothing: antialiased;
    }

    #spToolbar {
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
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
    }

    .sp-print-btn {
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

    .student-page {
      width: 210mm;
      min-height: 280mm;
      max-width: calc(100% - 24px);
      margin: 14px auto;
      background: #ffffff;
      padding: 8mm 9mm;
      border-radius: 6px;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
    }

    .student-page:last-child {
      page-break-after: avoid;
    }

    @media print {
      body {
        background: #ffffff !important;
      }
      #spToolbar {
        display: none !important;
      }
      .student-page {
        width: 100% !important;
        min-height: 277mm;
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
    }

    /* HEADER OFFICIEL */
    .header-official {
      border: 1.5px solid #004475;
      border-top: 3.5px solid #004475;
      border-radius: 7px;
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
      padding: 8px 12px;
      display: grid;
      grid-template-columns: 1.15fr 1.35fr 1.1fr;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }

    .header-side {
      font-size: 9px;
      color: #334155;
      line-height: 1.42;
    }

    .header-side.left {
      text-align: right;
      direction: rtl;
      font-family: 'Cairo', sans-serif;
      font-weight: 600;
      border-right: 1px solid #bae6fd;
      padding-right: 10px;
    }

    .header-royaume {
      color: #004475;
      font-weight: 800;
      font-size: 10px;
    }

    .header-min {
      color: #1e293b;
      font-weight: 700;
    }

    .header-side.right {
      text-align: right;
      border-left: 1px solid #bae6fd;
      padding-left: 10px;
    }

    .header-side.right strong {
      color: #004475;
    }

    .header-lycee {
      font-weight: 800;
      color: #004475;
      font-size: 9.5px;
      margin-bottom: 1px;
    }

    .header-center {
      text-align: center;
    }

    .doc-badge {
      display: inline-block;
      background: #004475;
      color: #ffffff;
      font-size: 8.5px;
      font-weight: 800;
      padding: 2.5px 10px;
      border-radius: 999px;
      letter-spacing: 0.06em;
      margin-bottom: 2px;
    }

    .doc-title-ar {
      font-family: 'Cairo', sans-serif;
      font-size: 10.5px;
      font-weight: 800;
      color: #004475;
    }

    .school-year {
      font-size: 8.5px;
      color: #0369a1;
      font-weight: 700;
    }

    /* STUDENT HERO BANNER */
    .student-hero {
      display: grid;
      grid-template-columns: 1.65fr 1fr;
      gap: 10px;
      margin-bottom: 10px;
    }

    .hero-identity {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 3.5px solid #0284c7;
      border-radius: 6px;
      padding: 8px 11px;
    }

    .id-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
    }

    .id-item {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .id-item.span-2 {
      grid-column: span 2;
    }

    .id-label {
      font-size: 7.5px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }

    .id-val {
      font-size: 10.5px;
      font-weight: 600;
      color: #0f172a;
    }

    .id-val.name {
      font-size: 13px;
      font-weight: 800;
      color: #004475;
    }

    .id-val.massar {
      font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
      font-weight: 700;
      color: #0369a1;
    }

    .hero-score {
      border: 1.5px solid;
      border-radius: 6px;
      padding: 8px 12px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
    }

    .score-cap {
      font-size: 7.8px;
      font-weight: 800;
      letter-spacing: 0.08em;
      margin-bottom: 2px;
    }

    .score-num {
      font-size: 21px;
      font-weight: 800;
      line-height: 1.1;
    }

    .score-den {
      font-size: 11px;
      font-weight: 600;
      opacity: 0.75;
    }

    .score-meta-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 5px;
      flex-wrap: wrap;
      justify-content: center;
    }

    .score-pill {
      font-size: 8.5px;
      font-weight: 700;
      padding: 1.5px 8px;
      border-radius: 999px;
    }

    .rank-pill {
      font-size: 8.5px;
      color: #334155;
      background: rgba(255, 255, 255, 0.85);
      border: 1px solid #cbd5e1;
      border-radius: 999px;
      padding: 1.5px 8px;
    }

    /* SECTION TITLES */
    .section-title-box {
      display: flex;
      align-items: center;
      gap: 7px;
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      border-left: 3.5px solid #004475;
      padding: 4.5px 9px;
      border-radius: 4px;
      margin: 8px 0 6px 0;
    }

    .sec-num {
      background: #004475;
      color: #ffffff;
      width: 17px;
      height: 17px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 9px;
      font-weight: 800;
      flex-shrink: 0;
    }

    .sec-text {
      font-size: 10px;
      font-weight: 700;
      color: #004475;
    }

    /* TABLES */
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      border: 1.2px solid #cbd5e1;
    }

    th {
      background: #004475;
      color: #ffffff;
      border: 1px solid #0369a1;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 5px 7px;
      text-align: left;
    }

    td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      font-size: 9.8px;
      color: #0f172a;
      vertical-align: middle;
    }

    tbody tr:nth-child(even) td {
      background: #f8fbff;
    }

    .text-center {
      text-align: center !important;
    }

    .grade-bar-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
    }

    .note-strong {
      font-size: 10.5px;
      font-weight: 800;
      min-width: 34px;
    }

    .mini-track {
      width: 54px;
      height: 5px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }

    .mini-fill {
      height: 100%;
      border-radius: 999px;
    }

    .status-pill, .comp-pill {
      font-size: 8.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      display: inline-block;
      white-space: nowrap;
    }

    /* TEACHER REMARKS */
    .teacher-remarks-box {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-left: 3.5px solid #d97706;
      border-radius: 5px;
      padding: 8px 11px;
      margin-bottom: 10px;
    }

    .remark-content {
      font-size: 9.8px;
      line-height: 1.48;
      color: #1e293b;
    }

    /* SIGNATURES */
    .signatures-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 10px;
      margin-top: 6px;
    }

    .sig-box {
      border: 1px solid #cbd5e1;
      border-top: 2px solid #004475;
      border-radius: 5px;
      padding: 7px 9px;
      height: 62px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
      background: #f8fafc;
    }

    .sig-title {
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #475569;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 2px;
    }

    .sig-prof-name {
      font-size: 10px;
      font-weight: 700;
      color: #004475;
    }

    .sig-space {
      font-family: 'Cairo', sans-serif;
      font-size: 8px;
      color: #94a3b8;
    }
  </style>
</head>
<body>
  <div id="spToolbar">
    <strong style="font-size: 12.5px;">Aperçu des Bilans Individuels — ${esc(classObj?.name || 'Classe')} (${students.length} ${students.length > 1 ? 'élèves' : 'élève'})</strong>
    <button type="button" class="sp-print-btn" onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  </div>

  ${pagesHTML}
</body>
</html>`;
}

/**
 * Triggers the preview & print window for student progress PDF
 */
export function openStudentProgressPrintWindow(students = [], classObj = {}, options = {}) {
  const studentList = Array.isArray(students) ? students : [students];
  if (studentList.length === 0) {
    alert("Aucun élève sélectionné pour l'impression du bilan.");
    return;
  }

  const html = buildStudentProgressDocumentHTML(studentList, classObj, options);
  openHtmlPrintWindow(html, {
    fallbackAlert: "Veuillez autoriser les fenêtres pop-up dans votre navigateur pour imprimer le bilan.",
    autoPrint: false,
  });
}
