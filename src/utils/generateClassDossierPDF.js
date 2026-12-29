// src/utils/generateClassDossierPDF.js
// Unified Executive A4 PDF Generator for « Dossier Pédagogique de la Classe »
// Allows selecting any combination of class documents and prints them in one cohesive,
// page-numbered, inspector-ready Moroccan ministerial binder.

import { getLevelDisplayName, normalizeLevel, openHtmlPrintWindow, buildPdfDocumentTitle } from './levelHelpers.js';
import {
  getInstitutionProfile,
  resolveStudentGradeMap,
  parseValidGrade,
} from './generateClassDocumentsPDF.js';
import { MEMO_142_METADATA, formatPointsValue } from './moroccanEvaluationMemo142.js';
import { buildAnnualPlan } from './annualPlanningEngine.js';

const esc = (s) => {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export const getDefaultStudentPassword = (st) => {
  const rawDob = st?.dob || st?.birthDate || st?.crm?.notes?.[0]?.split('Naissance : ')[1] || '01/01/2009';
  return String(rawDob).replace(/[^0-9]/g, '') || '01012009';
};

const renderEmblemSvg = (ministryLogo, size = 40) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:${size}px;width:auto;max-width:190px;object-fit:contain;display:block;margin:0 auto 4px;" />`;
  }
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 44 44" fill="none" style="display:block;margin:0 auto 4px;">
      <circle cx="22" cy="22" r="20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.5"/>
      <circle cx="22" cy="22" r="16" fill="none" stroke="#b8862d" stroke-width="0.9" stroke-dasharray="2 2"/>
      <polygon points="22,7 25.8,17.2 36.5,17.2 27.8,23.6 31.1,34 22,27.6 12.9,34 16.2,23.6 7.5,17.2 18.2,17.2" fill="#b8862d" fill-opacity="0.2" stroke="#1e293b" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="22" cy="22" r="2.8" fill="#1e293b"/>
    </svg>
  `;
};

const getMentionMeta = (val) => {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return { label: '—', short: '—', color: '#64748b', bg: '#f8fafc', border: '#e2e8f0' };
  }
  if (val >= 16) return { label: 'Très Bien', short: 'TB', color: '#15803d', bg: '#dcfce7', border: '#bbf7d0' };
  if (val >= 14) return { label: 'Bien', short: 'B', color: '#047857', bg: '#d1fae5', border: '#a7f3d0' };
  if (val >= 12) return { label: 'Assez Bien', short: 'AB', color: '#0369a1', bg: '#e0f2fe', border: '#bae6fd' };
  if (val >= 10) return { label: 'Passable', short: 'P', color: '#b45309', bg: '#fef3c7', border: '#fde68a' };
  return { label: 'À soutenir', short: 'Soutien', color: '#b91c1c', bg: '#fee2e2', border: '#fecaca' };
};

function sortStudentsByNumber(students = []) {
  return [...students].sort((a, b) => {
    const na = Number(a?.studentNumber ?? a?.numero);
    const nb = Number(b?.studentNumber ?? b?.numero);
    const validA = Number.isFinite(na) && na > 0;
    const validB = Number.isFinite(nb) && nb > 0;
    if (validA && validB && na !== nb) return na - nb;
    if (validA && !validB) return -1;
    if (!validA && validB) return 1;
    return String(a?.name || '').localeCompare(String(b?.name || ''), 'fr');
  });
}

function computeClassAnalytics(classObj, orderedStudents, homeworkCols) {
  const controls = Array.isArray(classObj?.controls) ? classObj.controls : [];
  const homeworkData = classObj?.homework || {};

  const rows = orderedStudents.map((st, idx) => {
    const rawNum = Number(st?.studentNumber ?? st?.numero);
    const num = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : idx + 1;
    const massar = st?.massarCode || st?.cne || st?.id || '—';
    const dob = st?.birthDate || st?.dob || st?.crm?.notes?.[0]?.split('Naissance : ')?.[1] || '01/01/2009';

    const gradesMap = resolveStudentGradeMap(classObj, st);
    const parsedGrades = controls.map((c) => parseValidGrade(gradesMap[c]));
    const validGrades = parsedGrades.filter((n) => n !== null);
    const avg = validGrades.length > 0 ? validGrades.reduce((a, b) => a + b, 0) / validGrades.length : null;

    const hwMap = homeworkData[st.id] || homeworkData[st.massarCode] || {};
    const hwDoneCount = homeworkCols.filter((col) => Boolean(hwMap[col])).length;
    const hwRate = homeworkCols.length > 0 ? Math.round((hwDoneCount / homeworkCols.length) * 100) : null;

    return {
      num,
      student: st,
      massar,
      name: st?.name || st?.fullName || 'Élève',
      dob,
      email: st?.email || `${String(massar).toLowerCase()}@lconq.ma`,
      password: getDefaultStudentPassword(st),
      parsedGrades,
      avg,
      hwMap,
      hwDoneCount,
      hwRate,
    };
  });

  const validAvgs = rows.map((r) => r.avg).filter((v) => v !== null);
  const classAvg = validAvgs.length > 0 ? validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length : null;
  const maxAvg = validAvgs.length > 0 ? Math.max(...validAvgs) : null;
  const minAvg = validAvgs.length > 0 ? Math.min(...validAvgs) : null;
  const passCount = validAvgs.filter((v) => v >= 10).length;
  const passRate = validAvgs.length > 0 ? Math.round((passCount / validAvgs.length) * 100) : null;

  const mentions = { tb: 0, b: 0, ab: 0, p: 0, low: 0 };
  validAvgs.forEach((v) => {
    if (v >= 16) mentions.tb += 1;
    else if (v >= 14) mentions.b += 1;
    else if (v >= 12) mentions.ab += 1;
    else if (v >= 10) mentions.p += 1;
    else mentions.low += 1;
  });

  return { rows, controls, classAvg, maxAvg, minAvg, passCount, passRate, validAvgCount: validAvgs.length, mentions };
}

function renderSectionHeader({ profile, className, levelLabel, secNum, badge, title, subtitle, dateStr, ecoInk }) {
  return `
    <div class="sec-head ${ecoInk ? 'eco' : ''}">
      <div class="sec-head-top">
        <div class="sec-head-left">
          <div class="sec-ministry">Royaume du Maroc · Ministère de l’Éducation Nationale</div>
          <div class="sec-meta-sm">${esc(profile.academy)} · ${esc(profile.direction)} · <strong>${esc(profile.school)}</strong></div>
        </div>
        <div class="sec-head-right">
          <div class="sec-class-pill">${esc(className)}</div>
          <div class="sec-meta-sm">${esc(profile.subject)} · ${esc(profile.academicYear)} · ${esc(dateStr)}</div>
        </div>
      </div>
      <div class="sec-title-bar">
        <div class="sec-num-badge">${String(secNum).padStart(2, '0')}</div>
        <div style="flex:1;min-width:0;">
          <div class="sec-kicker">${esc(badge)} · ${esc(levelLabel)}</div>
          <div class="sec-title">${esc(title)}</div>
          ${subtitle ? `<div class="sec-sub">${esc(subtitle)}</div>` : ''}
        </div>
        <div class="sec-prof">Prof. ${esc(profile.teacher)}</div>
      </div>
    </div>
  `;
}

function renderSignatureRow() {
  return `
    <div class="sig-row">
      <div class="sig-box"><div class="sig-label">Signature du Professeur</div><div class="sig-line"></div></div>
      <div class="sig-box"><div class="sig-label">Visa du Directeur</div><div class="sig-line"></div></div>
      <div class="sig-box"><div class="sig-label">Visa de l’Inspecteur Pédagogique</div><div class="sig-line"></div></div>
    </div>
  `;
}

function renderCoverPage({
  profile,
  classObj,
  levelLabel,
  analytics,
  tocEntries,
  dateStr,
  ecoInk,
  showSignatures,
}) {
  const langLabel = classObj?.language === 'ar' ? 'Option Arabe' : 'Option Français (BIOF)';
  return `
    <section class="page cover-page">
      <div class="cover-frame ${ecoInk ? 'eco' : ''}">
        <div class="cover-ministry-row">
          <div class="cm-left">
            <div class="cm-country">Royaume du Maroc</div>
            <div class="cm-min">Ministère de l’Éducation Nationale, du Préscolaire et des Sports</div>
            <div class="cm-sub">${esc(profile.academy)} — ${esc(profile.direction)}</div>
          </div>
          <div class="cm-center">${renderEmblemSvg(profile.ministryLogo, 44)}</div>
          <div class="cm-right">
            <div class="cm-school">${esc(profile.school)}</div>
            <div class="cm-sub">Cycle Secondaire Qualifiant</div>
            <div class="cm-sub">Année scolaire : <strong>${esc(profile.academicYear)}</strong></div>
            <div class="cm-sub">Édité le : ${esc(dateStr)}</div>
          </div>
        </div>

        <div class="cover-hero ${ecoInk ? 'eco' : ''}">
          <div class="cover-badge">✦ DOSSIER PÉDAGOGIQUE OFFICIEL DE LA CLASSE ✦</div>
          <div class="cover-class-name">${esc(classObj?.name || 'Classe')}</div>
          <div class="cover-level">${esc(levelLabel)} · ${esc(langLabel)}</div>
          <div class="cover-sub">${esc(profile.subject)} — Registre complet de suivi, évaluations, programme & cahier de textes</div>
        </div>

        <div class="cover-id-card">
          <div class="cover-card-head">IDENTITÉ ADMINISTRATIVE & INDICATEURS DE LA SECTION</div>
          <div class="cover-id-grid">
            <div class="id-cell"><span>Classe / Section</span><strong>${esc(classObj?.name || '—')}</strong></div>
            <div class="id-cell"><span>Professeur</span><strong>${esc(profile.teacher)}</strong></div>
            <div class="id-cell"><span>Niveau & Option</span><strong>${esc(levelLabel)} (${esc(langLabel)})</strong></div>
            <div class="id-cell"><span>Discipline</span><strong>${esc(profile.subject)}</strong></div>
            <div class="id-cell"><span>Effectif</span><strong>${analytics.rows.length} élèves inscrits</strong></div>
            <div class="id-cell"><span>Contrôle Continu</span><strong>${analytics.classAvg !== null ? `Moy. ${analytics.classAvg.toFixed(2)}/20 · Réussite ${analytics.passRate}%` : `${analytics.controls.length} contrôle(s)`}</strong></div>
          </div>
        </div>

        <div class="cover-toc-card">
          <div class="cover-card-head dark">SOMMAIRE DU DOSSIER DE LA CLASSE (${tocEntries.length} DOCUMENT${tocEntries.length > 1 ? 'S' : ''})</div>
          <div class="toc-list">
            ${tocEntries.map((entry) => `
              <div class="toc-row">
                <span class="toc-num">${String(entry.num).padStart(2, '0')}</span>
                <span class="toc-title">${esc(entry.title)}</span>
                <span class="toc-dots"></span>
                <span class="toc-meta">${esc(entry.meta)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="margin-top:auto;">
          ${showSignatures ? renderSignatureRow() : ''}
        </div>
      </div>
    </section>
  `;
}

function renderRosterSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, showSignatures }) {
  const trs = analytics.rows.map((r) => `
    <tr>
      <td class="tc mono bold">${String(r.num).padStart(2, '0')}</td>
      <td class="mono">${esc(r.massar)}</td>
      <td class="bold">${esc(r.name)}</td>
      <td class="tc">${esc(r.dob)}</td>
      <td class="tc"></td>
      <td class="tc"></td>
      <td class="tc"></td>
      <td class="tc"></td>
      <td></td>
    </tr>
  `).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'EFFECTIF OFFICIEL',
        title: 'Liste Officielle des Élèves & Feuille d’Émargement',
        subtitle: `${analytics.rows.length} élèves classés par numéro d'ordre — Suivi des présences et observations`,
        dateStr,
        ecoInk,
      })}
      <table class="data-tbl">
        <thead>
          <tr>
            <th style="width:34px;" class="tc">N°</th>
            <th style="width:96px;">Code Massar</th>
            <th>Nom & Prénom</th>
            <th style="width:74px;" class="tc">Date Naiss.</th>
            <th style="width:34px;" class="tc">S1</th>
            <th style="width:34px;" class="tc">S2</th>
            <th style="width:34px;" class="tc">S3</th>
            <th style="width:34px;" class="tc">S4</th>
            <th style="width:110px;">Observations</th>
          </tr>
        </thead>
        <tbody>
          ${trs || '<tr><td colspan="9" class="tc muted">Aucun élève inscrit dans cette classe.</td></tr>'}
        </tbody>
      </table>
      ${showSignatures ? renderSignatureRow() : ''}
    </section>
  `;
}

function renderGradesSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, showSignatures }) {
  const { controls, rows, classAvg, maxAvg, minAvg, passRate, mentions } = analytics;
  const ctrlHeaders = controls.map((c) => `<th class="tc" style="min-width:52px;">${esc(c)}</th>`).join('');

  const trs = rows.map((r) => {
    const cells = r.parsedGrades.map((g) => {
      if (g === null) return '<td class="tc muted">—</td>';
      const color = g >= 10 ? '#0f172a' : '#b91c1c';
      return `<td class="tc mono bold" style="color:${color};">${g.toFixed(2)}</td>`;
    }).join('');
    const m = getMentionMeta(r.avg);
    return `
      <tr>
        <td class="tc mono bold">${String(r.num).padStart(2, '0')}</td>
        <td class="mono">${esc(r.massar)}</td>
        <td class="bold">${esc(r.name)}</td>
        ${cells || '<td class="tc muted">—</td>'}
        <td class="tc mono bold" style="color:${m.color};">${r.avg !== null ? r.avg.toFixed(2) : '—'}</td>
        <td class="tc"><span class="pill" style="background:${m.bg};color:${m.color};border-color:${m.border};">${esc(m.label)}</span></td>
      </tr>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'CONTRÔLE CONTINU',
        title: 'Relevé des Notes & Synthèse Statistique',
        subtitle: `${controls.length} contrôle(s) enregistré(s) — Analyse des moyennes et mentions`,
        dateStr,
        ecoInk,
      })}

      <div class="kpi-row">
        <div class="kpi-box"><span>Moyenne Classe</span><strong>${classAvg !== null ? `${classAvg.toFixed(2)} / 20` : '—'}</strong></div>
        <div class="kpi-box"><span>Taux de Réussite (≥10)</span><strong style="color:#047857;">${passRate !== null ? `${passRate}%` : '—'}</strong></div>
        <div class="kpi-box"><span>Note Max / Min</span><strong>${maxAvg !== null ? `${maxAvg.toFixed(2)} / ${minAvg.toFixed(2)}` : '—'}</strong></div>
        <div class="kpi-box"><span>Mentions</span><strong>TB:${mentions.tb} · B:${mentions.b} · AB:${mentions.ab} · P:${mentions.p} · <span style="color:#b91c1c;">&lt;10:${mentions.low}</span></strong></div>
      </div>

      <table class="data-tbl">
        <thead>
          <tr>
            <th style="width:32px;" class="tc">N°</th>
            <th style="width:92px;">Massar</th>
            <th>Nom & Prénom</th>
            ${ctrlHeaders || '<th class="tc">Notes</th>'}
            <th style="width:62px;" class="tc">Moy /20</th>
            <th style="width:76px;" class="tc">Mention</th>
          </tr>
        </thead>
        <tbody>
          ${trs || '<tr><td colspan="6" class="tc muted">Aucune donnée de notes.</td></tr>'}
        </tbody>
      </table>
      ${showSignatures ? renderSignatureRow() : ''}
    </section>
  `;
}

function renderHomeworkSection({ profile, className, levelLabel, analytics, homeworkCols, secNum, dateStr, ecoInk, showSignatures }) {
  const effectiveCols = homeworkCols.length > 0 ? homeworkCols : ['Devoir 1', 'Devoir 2', 'Devoir 3'];
  const colHeaders = effectiveCols.map((c) => `<th class="tc" style="min-width:52px;">${esc(c)}</th>`).join('');

  const trs = analytics.rows.map((r) => {
    const cells = effectiveCols.map((col) => {
      const done = Boolean(r.hwMap[col]);
      return homeworkCols.length > 0
        ? `<td class="tc bold" style="color:${done ? '#047857' : '#dc2626'};">${done ? '✓' : '✗'}</td>`
        : '<td class="tc"></td>';
    }).join('');
    const rateTxt = r.hwRate !== null ? `${r.hwRate}%` : '—';
    const rateColor = r.hwRate === null ? '#64748b' : r.hwRate >= 75 ? '#047857' : r.hwRate >= 50 ? '#b45309' : '#b91c1c';
    return `
      <tr>
        <td class="tc mono bold">${String(r.num).padStart(2, '0')}</td>
        <td class="mono">${esc(r.massar)}</td>
        <td class="bold">${esc(r.name)}</td>
        ${cells}
        <td class="tc mono bold" style="color:${rateColor};">${rateTxt}</td>
      </tr>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'ASSIDUITÉ & TRAVAUX',
        title: 'Fiche de Suivi des Devoirs à la Maison',
        subtitle: `${homeworkCols.length > 0 ? `${homeworkCols.length} devoir(s) suivi(s)` : 'Grille vierge prête au pointage'} — Assiduité de la section`,
        dateStr,
        ecoInk,
      })}
      <table class="data-tbl">
        <thead>
          <tr>
            <th style="width:34px;" class="tc">N°</th>
            <th style="width:94px;">Massar</th>
            <th>Nom & Prénom</th>
            ${colHeaders}
            <th style="width:62px;" class="tc">Taux</th>
          </tr>
        </thead>
        <tbody>
          ${trs || '<tr><td colspan="5" class="tc muted">Aucun élève inscrit.</td></tr>'}
        </tbody>
      </table>
      ${showSignatures ? renderSignatureRow() : ''}
    </section>
  `;
}

function renderProgramAndNote142Section({ profile, classObj, className, levelLabel, programItems, secNum, dateStr, ecoInk }) {
  const totalItems = programItems.length;
  const doneItems = programItems.filter((it) => it.statusKey === 'completed' || it.statusKey === 'done').length;
  const pct = totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0;

  let note142Html = '';
  try {
    const trackId = normalizeLevel(classObj?.level || '2bac_pc_svt');
    const plan = buildAnnualPlan({ trackId, academicYear: profile.academicYear });
    const semesters = plan?.semesters || [];
    if (semesters.length > 0) {
      const semBlocks = semesters.map((sem) => {
        const examsList = Array.isArray(sem.exams) ? sem.exams : [];
        const rowsHtml = examsList.map((ex) => {
          const comps = (ex.components || [])
            .map((c) => `${esc(c.titleFr || c.titleAr || '')} (<strong>${formatPointsValue(c.points)} pts</strong>)`)
            .join(' · ');
          return `
            <tr>
              <td class="bold" style="width:90px;">${esc(ex.code || ex.titleFr || 'DS')}</td>
              <td class="tc" style="width:64px;">${esc(ex.duration || '2h')}</td>
              <td>${comps || '—'}</td>
            </tr>
          `;
        }).join('');
        return `
          <div style="margin-top:8px;">
            <div class="sub-banner">${esc(sem.labelFr || sem.id)} — Plan des Devoirs Surveillés (Note ${MEMO_142_METADATA.number})</div>
            <table class="data-tbl">
              <thead>
                <tr><th>Épreuve</th><th class="tc">Durée</th><th>Chapitres couverts & barème indicatif (/20)</th></tr>
              </thead>
              <tbody>${rowsHtml || '<tr><td colspan="3" class="tc muted">Aucun devoir planifié.</td></tr>'}</tbody>
            </table>
          </div>
        `;
      }).join('');
      note142Html = semBlocks;
    }
  } catch (_) {}

  const progRows = programItems.map((it, idx) => {
    const stColor = it.statusKey === 'completed' || it.statusKey === 'done'
      ? { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0', label: 'Terminé' }
      : it.statusKey === 'in_progress'
        ? { bg: '#fef3c7', color: '#b45309', border: '#fde68a', label: 'En cours' }
        : { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1', label: 'Prévu' };
    return `
      <tr>
        <td class="tc mono bold">${String(idx + 1).padStart(2, '0')}</td>
        <td class="bold">${esc(it.title || 'Chapitre')}</td>
        <td class="tc">${esc(it.kindLabel || 'Cours')}</td>
        <td class="tc"><span class="pill" style="background:${stColor.bg};color:${stColor.color};border-color:${stColor.border};">${stColor.label}</span></td>
        <td class="tc mono">${it.sessionsCount ? `${it.sessionsCount} séance(s)` : '—'}</td>
      </tr>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: `PROGRAMME & NOTE ${MEMO_142_METADATA.number}`,
        title: 'Avancement du Programme & Plan des Devoirs (/20)',
        subtitle: `${totalItems > 0 ? `${doneItems}/${totalItems} éléments achevés (${pct}%)` : 'Référentiel officiel Note 142-08'}`,
        dateStr,
        ecoInk,
      })}

      ${totalItems > 0 ? `
        <div class="sub-banner">État d’avancement du programme assigné à ${esc(className)} — ${pct}% réalisé</div>
        <table class="data-tbl">
          <thead>
            <tr>
              <th style="width:36px;" class="tc">N°</th>
              <th>Chapitre / Ressource</th>
              <th style="width:92px;" class="tc">Type</th>
              <th style="width:86px;" class="tc">Statut</th>
              <th style="width:84px;" class="tc">Cahier</th>
            </tr>
          </thead>
          <tbody>${progRows}</tbody>
        </table>
      ` : ''}

      ${note142Html}
    </section>
  `;
}

function renderLogbookSection({ profile, className, levelLabel, logbookEntries, secNum, dateStr, ecoInk, showSignatures }) {
  const sorted = [...(logbookEntries || [])].sort((a, b) => {
    const da = new Date(a.date || a.entry_date || a.createdAt || 0).getTime();
    const db = new Date(b.date || b.entry_date || b.createdAt || 0).getTime();
    return da - db;
  });

  const rowsHtml = sorted.map((entry, idx) => {
    const dRaw = entry.date || entry.entry_date || entry.createdAt;
    const dFmt = dRaw ? new Date(dRaw).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
    const chapter = entry.chapter || entry.lessonTitle || entry.title || 'Séance de cours';
    const content = entry.content || entry.summary || entry.activities || entry.notes || '';
    const slot = entry.timeSlot || entry.slot || (entry.duration ? `${entry.duration}h` : '—');
    return `
      <tr>
        <td class="tc mono bold">${String(idx + 1).padStart(2, '0')}</td>
        <td class="tc mono">${esc(dFmt)}</td>
        <td class="tc">${esc(slot)}</td>
        <td>
          <div class="bold">${esc(chapter)}</div>
          ${content ? `<div style="font-size:9px;color:#475569;margin-top:2px;">${esc(String(content).slice(0, 260))}</div>` : ''}
        </td>
        <td style="font-size:9px;color:#475569;">${esc(entry.homework || entry.observations || '—')}</td>
      </tr>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'CAHIER DE TEXTES',
        title: 'Extrait du Cahier de Textes de la Section',
        subtitle: `${sorted.length} séance(s) consignée(s) chronologiquement`,
        dateStr,
        ecoInk,
      })}
      <table class="data-tbl">
        <thead>
          <tr>
            <th style="width:32px;" class="tc">N°</th>
            <th style="width:74px;" class="tc">Date</th>
            <th style="width:66px;" class="tc">Horaire</th>
            <th>Chapitre & Activités réalisées</th>
            <th style="width:125px;">Devoirs / Remarques</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="5" class="tc muted">Aucune séance enregistrée dans le cahier de textes pour cette classe.</td></tr>'}
        </tbody>
      </table>
      ${showSignatures ? renderSignatureRow() : ''}
    </section>
  `;
}

function renderCompetitionsSection({ profile, classObj, className, levelLabel, analytics, secNum, dateStr, ecoInk }) {
  const comps = Array.isArray(classObj?.competitions) ? classObj.competitions : [];
  const compGrades = classObj?.competitionGrades || {};
  const headers = comps.map((c) => `<th class="tc">${esc(c)}</th>`).join('');

  const rowsHtml = analytics.rows.map((r) => {
    const map = compGrades[r.massar] || compGrades[String(r.massar).toUpperCase()] || compGrades[r.student.id] || {};
    const cells = comps.map((c) => {
      const val = parseValidGrade(map[c]);
      if (val === null) return '<td class="tc muted">—</td>';
      return `<td class="tc mono bold" style="color:${val >= 10 ? '#047857' : '#b91c1c'};">${val.toFixed(2)}</td>`;
    }).join('');
    return `
      <tr>
        <td class="tc mono bold">${String(r.num).padStart(2, '0')}</td>
        <td class="mono">${esc(r.massar)}</td>
        <td class="bold">${esc(r.name)}</td>
        ${cells || '<td class="tc muted">—</td>'}
      </tr>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'ÉVALUATIONS QCM & OMR',
        title: 'Carnet des Concours & Tests QCM (OMR)',
        subtitle: `${comps.length} épreuve(s) OMR / QCM assignée(s) à ${className}`,
        dateStr,
        ecoInk,
      })}
      <table class="data-tbl">
        <thead>
          <tr>
            <th style="width:34px;" class="tc">N°</th>
            <th style="width:96px;">Massar</th>
            <th>Nom & Prénom</th>
            ${headers || '<th class="tc">Résultats QCM</th>'}
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="4" class="tc muted">Aucun concours OMR enregistré.</td></tr>'}
        </tbody>
      </table>
    </section>
  `;
}

function renderAccessCardsSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, siteOrigin }) {
  const origin = siteOrigin || (typeof window !== 'undefined' ? window.location.origin : 'https://lconq.com');
  const cardsHtml = analytics.rows.map((r) => `
    <div class="acc-card">
      <div class="acc-top">
        <span>${esc(className)} · ${esc(profile.school)}</span>
        <span class="acc-num">N° ${String(r.num).padStart(2, '0')}</span>
      </div>
      <div class="acc-name">${esc(r.name)}</div>
      <div class="acc-row"><span>Code Massar :</span><strong>${esc(r.massar)}</strong></div>
      <div class="acc-row"><span>Identifiant :</span><code>${esc(r.email)}</code></div>
      <div class="acc-row"><span>Mot de passe initial :</span><code>${esc(r.password)}</code></div>
      <div class="acc-url">Portail élève : ${esc(origin)}/login</div>
    </div>
  `).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'ACCÈS NUMÉRIQUE',
        title: 'Cartes d’Accès Individuelles des Élèves',
        subtitle: `${analytics.rows.length} cartes prêtes à découper — Portail L’CONQ`,
        dateStr,
        ecoInk,
      })}
      <div class="acc-grid">${cardsHtml}</div>
    </section>
  `;
}

function renderProgressReportsSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk }) {
  const { controls, rows, classAvg } = analytics;
  const cardsHtml = rows.map((r) => {
    const m = getMentionMeta(r.avg);
    const gradesSummary = controls.length > 0
      ? controls.map((c, idx) => {
          const val = r.parsedGrades[idx];
          return `<span class="bp-grade">${esc(c)} : <strong>${val !== null ? `${val.toFixed(2)}` : '—'}</strong></span>`;
        }).join('')
      : '<span class="muted">Aucun contrôle saisi</span>';

    return `
      <div class="bp-card">
        <div class="bp-head">
          <div>
            <div class="bp-kicker">${esc(profile.school)} · ${esc(className)} · ${esc(profile.academicYear)}</div>
            <div class="bp-name">N° ${String(r.num).padStart(2, '0')} — ${esc(r.name)}</div>
            <div class="bp-sub">Massar : ${esc(r.massar)} · Matière : ${esc(profile.subject)}</div>
          </div>
          <div class="bp-score" style="background:${m.bg};color:${m.color};border-color:${m.border};">
            <div style="font-size:15px;font-weight:900;">${r.avg !== null ? `${r.avg.toFixed(2)}/20` : '—'}</div>
            <div style="font-size:8.5px;font-weight:800;">${esc(m.label)}</div>
          </div>
        </div>
        <div class="bp-grades-row">${gradesSummary}</div>
        <div class="bp-foot">
          <span>Moy. classe : <strong>${classAvg !== null ? `${classAvg.toFixed(2)}/20` : '—'}</strong></span>
          <span>Devoirs : <strong>${r.hwRate !== null ? `${r.hwRate}%` : '—'}</strong></span>
          <span>Appréciation : _______________________</span>
        </div>
      </div>
    `;
  }).join('');

  return `
    <section class="page">
      ${renderSectionHeader({
        profile,
        className,
        levelLabel,
        secNum,
        badge: 'SUIVI INDIVIDUEL',
        title: 'Bilans Individuels de Progression des Élèves',
        subtitle: `Fiches individuelles synthétiques prêtes à remettre aux élèves / parents (${rows.length} fiches)`,
        dateStr,
        ecoInk,
      })}
      <div class="bp-grid">${cardsHtml}</div>
    </section>
  `;
}

/**
 * Build unified HTML string for the selected Class Pedagogical Dossier documents.
 */
export function buildClassDossierHTML({
  classObj = {},
  students = [],
  homeworkCols = [],
  programItems = [],
  logbookEntries = [],
  sections = {},
  ecoInk = false,
  showSignatures = true,
  teacherName = '',
  siteOrigin = '',
}) {
  const profile = getInstitutionProfile({ teacher: teacherName || undefined });
  const className = classObj?.name || 'Classe';
  const levelLabel = getLevelDisplayName(classObj?.level || 'common_core_sci', false);
  const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const orderedStudents = sortStudentsByNumber(students);
  const analytics = computeClassAnalytics(classObj, orderedStudents, homeworkCols);

  const selected = {
    cover: sections.cover !== false,
    roster: Boolean(sections.roster),
    grades: Boolean(sections.grades),
    homework: Boolean(sections.homework),
    program: Boolean(sections.program),
    logbook: Boolean(sections.logbook),
    competitions: Boolean(sections.competitions),
    accessCards: Boolean(sections.accessCards),
    progressReports: Boolean(sections.progressReports),
  };

  // Build ordered Table of Contents + Sections list
  const tocEntries = [];
  const bodySections = [];
  let secNum = 1;

  if (selected.roster) {
    tocEntries.push({ num: secNum, title: 'Liste Officielle des Élèves & Feuille d’Émargement', meta: `${analytics.rows.length} élèves` });
    bodySections.push(renderRosterSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, showSignatures }));
    secNum += 1;
  }
  if (selected.grades) {
    tocEntries.push({
      num: secNum,
      title: 'Relevé des Notes & Synthèse Statistique',
      meta: `${analytics.controls.length} contrôle(s)${analytics.classAvg !== null ? ` · Moy. ${analytics.classAvg.toFixed(2)}` : ''}`,
    });
    bodySections.push(renderGradesSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, showSignatures }));
    secNum += 1;
  }
  if (selected.homework) {
    tocEntries.push({ num: secNum, title: 'Fiche de Suivi des Devoirs à la Maison', meta: `${homeworkCols.length} devoir(s)` });
    bodySections.push(renderHomeworkSection({ profile, className, levelLabel, analytics, homeworkCols, secNum, dateStr, ecoInk, showSignatures }));
    secNum += 1;
  }
  if (selected.program) {
    tocEntries.push({ num: secNum, title: `Avancement du Programme & Plan des Devoirs (Note ${MEMO_142_METADATA.number})`, meta: `${programItems.length} chapitre(s)` });
    bodySections.push(renderProgramAndNote142Section({ profile, classObj, className, levelLabel, programItems, secNum, dateStr, ecoInk }));
    secNum += 1;
  }
  if (selected.logbook) {
    tocEntries.push({ num: secNum, title: 'Extrait du Cahier de Textes de la Section', meta: `${logbookEntries.length} séance(s)` });
    bodySections.push(renderLogbookSection({ profile, className, levelLabel, logbookEntries, secNum, dateStr, ecoInk, showSignatures }));
    secNum += 1;
  }
  if (selected.competitions) {
    const compsCount = Array.isArray(classObj?.competitions) ? classObj.competitions.length : 0;
    tocEntries.push({ num: secNum, title: 'Carnet des Concours & Tests QCM (OMR)', meta: `${compsCount} épreuve(s)` });
    bodySections.push(renderCompetitionsSection({ profile, classObj, className, levelLabel, analytics, secNum, dateStr, ecoInk }));
    secNum += 1;
  }
  if (selected.accessCards) {
    tocEntries.push({ num: secNum, title: 'Cartes d’Accès Individuelles des Élèves', meta: `${analytics.rows.length} cartes` });
    bodySections.push(renderAccessCardsSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk, siteOrigin }));
    secNum += 1;
  }
  if (selected.progressReports) {
    tocEntries.push({ num: secNum, title: 'Bilans Individuels de Progression', meta: `${analytics.rows.length} fiches` });
    bodySections.push(renderProgressReportsSection({ profile, className, levelLabel, analytics, secNum, dateStr, ecoInk }));
  }

  const coverHtml = selected.cover
    ? renderCoverPage({ profile, classObj, levelLabel, analytics, tocEntries, dateStr, ecoInk, showSignatures })
    : '';

  const pdfTitle = buildPdfDocumentTitle({
    level: className,
    docType: 'Dossier Pédagogique Classe',
    title: profile.academicYear.replace('/', '-'),
    fallbackTitle: `Dossier Pédagogique — ${className}`,
  });

  const totalDocs = (selected.cover ? 1 : 0) + bodySections.length;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>${esc(pdfTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm 11mm 12mm 11mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #e2e8f0;
      font-size: 10.5px;
      line-height: 1.4;
    }
    .print-toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      background: #0f172a;
      color: #fff;
      padding: 10px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      box-shadow: 0 4px 16px rgba(15,23,42,0.28);
    }
    .print-toolbar button {
      background: linear-gradient(135deg, #4f46e5, #059669);
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-weight: 700;
      font-size: 12.5px;
      cursor: pointer;
    }
    .doc-shell {
      max-width: 210mm;
      margin: 14px auto 28px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .page {
      background: #fff;
      padding: 12mm 12mm 12mm 12mm;
      border-radius: 6px;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.12);
      page-break-after: always;
      break-after: page;
    }
    .page:last-child { page-break-after: auto; break-after: auto; }
    .cover-page { min-height: 272mm; display: flex; flex-direction: column; }
    .cover-frame {
      flex: 1;
      border: 1.6px solid #1e293b;
      border-radius: 10px;
      padding: 10mm 9mm 9mm;
      display: flex;
      flex-direction: column;
      gap: 14px;
      background: #fff;
    }
    .cover-ministry-row {
      display: grid;
      grid-template-columns: 1.35fr 0.7fr 1.15fr;
      align-items: center;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid #cbd5e1;
    }
    .cm-country { font-size: 10.5px; font-weight: 800; color: #0f172a; }
    .cm-min { font-size: 9.5px; font-weight: 700; color: #334155; }
    .cm-school { font-size: 11px; font-weight: 900; color: #0f172a; text-align: right; }
    .cm-sub { font-size: 8.8px; color: #475569; }
    .cm-right { text-align: right; }
    .cover-hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 58%, #312e81 100%);
      color: #fff;
      border-radius: 10px;
      padding: 20px 18px;
      text-align: center;
      border-bottom: 3px solid #d4af37;
    }
    .cover-hero.eco {
      background: #f8fafc;
      color: #0f172a;
      border: 1.8px solid #1e293b;
      border-bottom: 3.5px solid #b8862d;
    }
    .cover-badge {
      display: inline-block;
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
      padding: 3px 12px;
      border-radius: 99px;
      border: 1px solid rgba(212,175,55,0.65);
      color: #fde68a;
      margin-bottom: 8px;
    }
    .cover-hero.eco .cover-badge { color: #92400e; background: #fef3c7; border-color: #d97706; }
    .cover-class-name { font-size: 27px; font-weight: 900; letter-spacing: 0.03em; margin: 2px 0; }
    .cover-level { font-size: 12.5px; font-weight: 700; opacity: 0.92; margin-top: 2px; }
    .cover-sub { font-size: 9.8px; opacity: 0.78; margin-top: 6px; }
    .cover-id-card, .cover-toc-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      overflow: hidden;
    }
    .cover-card-head {
      background: #f1f5f9;
      color: #1e293b;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 6px 11px;
      border-bottom: 1px solid #cbd5e1;
    }
    .cover-card-head.dark { background: #0f172a; color: #fff; }
    .cover-id-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
    .id-cell {
      padding: 7px 11px;
      border-bottom: 1px solid #e2e8f0;
      border-right: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .id-cell:nth-child(2n) { border-right: none; }
    .id-cell:nth-last-child(-n+2) { border-bottom: none; }
    .id-cell span { font-size: 8.2px; color: #64748b; font-weight: 600; }
    .id-cell strong { font-size: 10.5px; color: #0f172a; }
    .toc-list { padding: 7px 11px; display: flex; flex-direction: column; gap: 6px; }
    .toc-row { display: flex; align-items: baseline; gap: 8px; font-size: 10px; }
    .toc-num {
      background: #eef2ff;
      color: #3730a3;
      font-weight: 800;
      font-size: 9px;
      padding: 1px 6px;
      border-radius: 4px;
      flex-shrink: 0;
    }
    .toc-title { font-weight: 700; color: #0f172a; }
    .toc-dots { flex: 1; border-bottom: 1px dotted #cbd5e1; }
    .toc-meta { font-size: 9px; color: #475569; font-weight: 600; flex-shrink: 0; }

    .sec-head { margin-bottom: 10px; }
    .sec-head-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 5px;
      border-bottom: 1px solid #e2e8f0;
      margin-bottom: 7px;
      gap: 8px;
    }
    .sec-ministry { font-size: 8.8px; font-weight: 800; color: #1e293b; }
    .sec-meta-sm { font-size: 8.2px; color: #64748b; }
    .sec-head-right { text-align: right; }
    .sec-class-pill {
      display: inline-block;
      background: #eef2ff;
      color: #3730a3;
      border: 1px solid #c7d2fe;
      font-size: 9px;
      font-weight: 800;
      padding: 1px 7px;
      border-radius: 5px;
      margin-bottom: 2px;
    }
    .sec-title-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 11px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #312e81;
    }
    .sec-num-badge {
      width: 26px;
      height: 26px;
      border-radius: 6px;
      background: #312e81;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 11px;
      flex-shrink: 0;
    }
    .sec-head.eco .sec-num-badge { background: #fff; color: #1e293b; border: 1.5px solid #1e293b; }
    .sec-kicker { font-size: 7.8px; font-weight: 800; color: #4f46e5; letter-spacing: 0.06em; text-transform: uppercase; }
    .sec-title { font-size: 13px; font-weight: 900; color: #0f172a; line-height: 1.25; }
    .sec-sub { font-size: 8.8px; color: #475569; margin-top: 1px; }
    .sec-prof { font-size: 9px; font-weight: 700; color: #334155; text-align: right; flex-shrink: 0; }

    .kpi-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
      margin-bottom: 9px;
    }
    .kpi-box {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 6px 8px;
      background: #f8fafc;
    }
    .kpi-box span { display: block; font-size: 7.8px; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .kpi-box strong { display: block; font-size: 10.5px; color: #0f172a; margin-top: 2px; }

    .sub-banner {
      background: #eef2ff;
      color: #1e1b4b;
      border: 1px solid #c7d2fe;
      border-radius: 6px;
      padding: 5px 9px;
      font-size: 9.5px;
      font-weight: 800;
      margin-bottom: 6px;
    }
    .data-tbl { width: 100%; border-collapse: collapse; font-size: 9.4px; }
    .data-tbl th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 800;
      padding: 5px 6px;
      border: 1px solid #cbd5e1;
      text-align: left;
      font-size: 8.6px;
    }
    .data-tbl td {
      padding: 4.5px 6px;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
    }
    .data-tbl tbody tr:nth-child(even) { background: #f8fafc; }
    .tc { text-align: center !important; }
    .bold { font-weight: 700; }
    .mono { font-variant-numeric: tabular-nums; font-family: 'Consolas', 'Courier New', monospace; font-size: 9px; }
    .muted { color: #94a3b8; }
    .pill {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 99px;
      border: 1px solid transparent;
      font-size: 8.2px;
      font-weight: 800;
      white-space: nowrap;
    }

    .sig-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 14px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-box {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 7px 9px;
      min-height: 54px;
      text-align: center;
    }
    .sig-label { font-size: 8.5px; font-weight: 800; color: #334155; }
    .sig-line { border-bottom: 1px dashed #cbd5e1; margin-top: 26px; }

    .acc-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .acc-card {
      border: 1.3px dashed #475569;
      border-radius: 8px;
      padding: 8px 10px;
      background: #fff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .acc-top { display: flex; justify-content: space-between; font-size: 8.5px; font-weight: 800; color: #312e81; margin-bottom: 3px; }
    .acc-num { background: #eef2ff; padding: 1px 5px; border-radius: 4px; }
    .acc-name { font-size: 11.5px; font-weight: 900; margin-bottom: 4px; }
    .acc-row { display: flex; justify-content: space-between; font-size: 9.2px; margin: 2px 0; gap: 6px; }
    .acc-row code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-weight: 700; }
    .acc-url { margin-top: 5px; padding-top: 4px; border-top: 1px solid #e2e8f0; font-size: 8px; color: #64748b; }

    .bp-grid { display: flex; flex-direction: column; gap: 8px; }
    .bp-card {
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 8px 10px;
      background: #fff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .bp-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-bottom: 5px; border-bottom: 1px solid #e2e8f0; }
    .bp-kicker { font-size: 7.8px; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .bp-name { font-size: 11.5px; font-weight: 900; color: #0f172a; }
    .bp-sub { font-size: 8.5px; color: #475569; }
    .bp-score { border: 1px solid; border-radius: 7px; padding: 4px 10px; text-align: center; min-width: 78px; }
    .bp-grades-row { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 0; font-size: 9px; }
    .bp-grade { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; padding: 2px 6px; }
    .bp-foot { display: flex; justify-content: space-between; gap: 8px; padding-top: 5px; border-top: 1px dashed #cbd5e1; font-size: 8.8px; color: #334155; }

    @media print {
      body { background: #fff; }
      .print-toolbar { display: none !important; }
      .doc-shell { max-width: none; margin: 0; gap: 0; }
      .page { padding: 0; border-radius: 0; box-shadow: none; }
      .cover-page { min-height: 270mm; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <div>
      <strong>Dossier Pédagogique — ${esc(className)}</strong>
      <span style="opacity:0.75;font-size:11.5px;margin-left:10px;">${totalDocs} document${totalDocs > 1 ? 's' : ''} sélectionné${totalDocs > 1 ? 's' : ''} · ${esc(profile.academicYear)}</span>
    </div>
    <button onclick="window.print()">Imprimer / Enregistrer en PDF</button>
  </div>
  <div class="doc-shell">
    ${coverHtml}
    ${bodySections.join('\n')}
  </div>
</body>
</html>`;
}

export function openClassDossierPrintWindow(params) {
  const html = buildClassDossierHTML(params);
  return openHtmlPrintWindow(html, {
    title: `Dossier Pédagogique — ${params?.classObj?.name || 'Classe'}`,
  });
}

export function openClassAccessCardsPrintWindow({ classObj, students, teacherName }) {
  return openClassDossierPrintWindow({
    classObj,
    students,
    sections: { cover: false, accessCards: true },
    ecoInk: true,
    showSignatures: false,
    teacherName,
  });
}
