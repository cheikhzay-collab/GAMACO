// src/utils/generateProfessorDossierPDF.js
// Executive Inspector-Ready Master Pedagogical Dossier PDF Generator for Moroccan Lycée Math Teachers
// Combines in a single unified A4 PDF:
//  1. Ministerial Cover Page + Teacher Identity Card + Auto Table of Contents + Visa Signatures
//  2. Assigned Classes Overview + Official Weekly Timetable (Emploi du Temps)
//  3. Official Moroccan School Holidays Calendar for the Academic Year
//  4. Multi-Level Annual Distributions (S1/S2) & Official Exam/Grading Plans (/20 — Note 142-08)

import { openHtmlPrintWindow } from './levelHelpers.js';
import { getInstitutionProfile } from './generateClassDocumentsPDF.js';
import { MEMO_142_METADATA, formatPointsValue } from './moroccanEvaluationMemo142.js';
import {
  buildAnnualPlan,
  formatWeekRange,
  formatShortDate,
  formatFullDate,
} from './annualPlanningEngine.js';
import { ORDERED_TIME_SLOTS } from './scheduleHelpers.js';

const esc = (s) => {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

function cleanHolidayLabel(holiday, lang = 'fr') {
  const raw = lang === 'ar'
    ? (holiday?.labelAr || holiday?.label || holiday?.labelFr || '')
    : (holiday?.labelFr || holiday?.label || holiday?.labelAr || '');
  const str = String(raw).trim();
  if (!str) return lang === 'ar' ? 'عطلة رسمية' : 'Vacances officielles';

  const hasArabic = /[\u0600-\u06FF]/.test(str);
  const hasLatin = /[A-Za-zÀ-ÿ]/.test(str);
  if (hasArabic && hasLatin) {
    if (lang === 'fr') {
      return str.replace(/[\u0600-\u06FF]+/g, ' ').replace(/^[\s\-–—•|/()]+|[\s\-–—•|/()]+$/g, '').replace(/\s{2,}/g, ' ').trim() || str;
    }
    return str.replace(/[A-Za-zÀ-ÿ']+([A-Za-zÀ-ÿ'\s-]*)/g, ' ').replace(/^[\s\-–—•|/()]+|[\s\-–—•|/()]+$/g, '').replace(/\s{2,}/g, ' ').trim() || str;
  }
  return str;
}

const renderEmblemSvg = (ministryLogo, size = 48) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:${size}px;width:auto;max-width:220px;object-fit:contain;display:block;margin:0 auto 6px;" />`;
  }
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 44 44" fill="none" style="display:block;margin:0 auto 6px;">
      <circle cx="22" cy="22" r="20" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/>
      <circle cx="22" cy="22" r="16" fill="none" stroke="#b8862d" stroke-width="0.9" stroke-dasharray="2 2"/>
      <polygon points="22,7 25.8,17.2 36.5,17.2 27.8,23.6 31.1,34 22,27.6 12.9,34 16.2,23.6 7.5,17.2 18.2,17.2" fill="#b8862d" fill-opacity="0.2" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="22" cy="22" r="2.8" fill="#0f172a"/>
    </svg>
  `;
};

const DAYS_LIST = [
  { key: 'Lundi', fr: 'Lundi', ar: 'الإثنين' },
  { key: 'Mardi', fr: 'Mardi', ar: 'الثلاثاء' },
  { key: 'Mercredi', fr: 'Mercredi', ar: 'الأربعاء' },
  { key: 'Jeudi', fr: 'Jeudi', ar: 'الخميس' },
  { key: 'Vendredi', fr: 'Vendredi', ar: 'الجمعة' },
  { key: 'Samedi', fr: 'Samedi', ar: 'السبت' },
];

const SLOT_HEADERS = {
  '08-09': '08h–09h',
  '09-10': '09h–10h',
  '10-11': '10h–11h',
  '11-12': '11h–12h',
  '14-15': '14h–15h',
  '15-16': '15h–16h',
  '16-17': '16h–17h',
  '17-18': '17h–18h',
};

const CLASS_TAG_COLORS = [
  { bg: '#eef2ff', color: '#3730a3', border: '#c7d2fe' },
  { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
  { bg: '#fffbeb', color: '#92400e', border: '#fde68a' },
  { bg: '#fff1f2', color: '#9f1239', border: '#fecdd3' },
  { bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' },
];

function computeWeeklyHoursFromSchedule(schedule = {}) {
  if (!schedule || typeof schedule !== 'object') return 0;
  return Object.values(schedule).filter((v) => v && v.classId).length;
}

/**
 * Page 1: Executive Ministerial Cover Page + Identity Card + Dynamic Table of Contents + Visas
 */
function renderCoverPage({
  profile,
  academicYear,
  teacherSom,
  teacherGrade,
  classes,
  weeklyScheduleHours,
  plans,
  sectionsIncluded,
  lang,
  dateStr,
}) {
  const isAr = lang === 'ar';
  const totalStudents = (classes || []).reduce((acc, c) => acc + (c?.students?.length || 0), 0);

  const tocEntries = [];
  let secNum = 1;
  if (sectionsIncluded.classesAndSchedule) {
    tocEntries.push({
      num: secNum++,
      title: isAr ? 'بطاقة الأستاذ، الأقسام المسندة وجدول الحصص الأسبوعي' : 'Fiche Administrative, Classes Attribuées & Emploi du Temps',
      meta: `${classes.length} ${isAr ? 'أقسام' : 'classes'} · ${weeklyScheduleHours || '—'} ${isAr ? 'س/أسبوع' : 'h/sem.'}`,
    });
  }
  if (sectionsIncluded.holidays) {
    tocEntries.push({
      num: secNum++,
      title: isAr ? `لائحة العطل المدرسية الرسمية (${academicYear})` : `Calendrier Officiel des Vacances Scolaires (${academicYear})`,
      meta: `${plans[0]?.holidays?.length || 15} ${isAr ? 'عطلة رسمية' : 'périodes'}`,
    });
  }
  plans.forEach((p) => {
    const parts = [];
    if (sectionsIncluded.annual) parts.push(isAr ? 'التوزيع السنوي' : 'Répartition');
    if (sectionsIncluded.exams) parts.push(isAr ? 'مخطط الفروض /20' : 'Plan Devoirs /20');
    tocEntries.push({
      num: secNum++,
      title: `${isAr ? p.track.nameAr : p.track.nameFr} (${p.track.code})`,
      meta: parts.join(' + '),
    });
  });

  return `
    <section class="cover-page">
      <div class="cover-frame">
        <!-- Top Ministerial Identity -->
        <div class="cover-ministry-top">
          <div class="cover-min-col">
            <div class="hdr-kingdom">${isAr ? 'المملكة المغربية' : 'Royaume du Maroc'}</div>
            <div class="hdr-ministry">${isAr ? 'وزارة التربية الوطنية والتعليم الأولي والرياضة' : 'Ministère de l’Éducation Nationale, du Préscolaire et des Sports'}</div>
            <div class="hdr-sub">${esc(profile.academy)}</div>
            <div class="hdr-sub">${esc(profile.direction)}</div>
          </div>
          <div class="cover-emblem-col">
            ${renderEmblemSvg(profile.ministryLogo, 54)}
          </div>
          <div class="cover-min-col cover-min-col--end">
            <div class="hdr-school">${esc(profile.school)}</div>
            <div class="hdr-sub">${isAr ? 'السلك الثانوي التأهيلي' : 'Cycle Secondaire Qualifiant'}</div>
            <div class="hdr-sub">${isAr ? `السنة الدراسية: ${academicYear}` : `Année Scolaire : ${academicYear}`}</div>
            <div class="hdr-sub">${isAr ? `تاريخ الإصدار: ${dateStr}` : `Édité le : ${dateStr}`}</div>
          </div>
        </div>

        <!-- Center Royal Banner -->
        <div class="cover-hero">
          <div class="cover-pill">✦ ${isAr ? `الوثائق التربوية الرسمية · المذكرة الوزارية ${MEMO_142_METADATA.number}` : `DOCUMENTS PÉDAGOGIQUES OFFICIELS · NOTE ${MEMO_142_METADATA.number}`} ✦</div>
          <h1 class="cover-title">${isAr ? 'الملف التربوي الشامل للأستاذ' : 'DOSSIER PÉDAGOGIQUE DU PROFESSEUR'}</h1>
          <div class="cover-divider">✦ ─── ❖ ─── ✦</div>
          <p class="cover-subtitle">
            ${isAr
              ? `مادة الرياضيات — جدول الحصص، التوزيع السنوي، مخطط الفروض (/20) والعطل الرسمية (${academicYear})`
              : `Mathématiques — Emploi du temps, Répartitions annuelles, Plans des Devoirs (/20) & Vacances (${academicYear})`}
          </p>
        </div>

        <!-- Teacher Administrative Card -->
        <div class="id-card">
          <div class="id-card-hdr">${isAr ? 'المعطيات الإدارية والتربوية للأستاذ(ة)' : 'IDENTITÉ ADMINISTRATIVE & CHARGE PÉDAGOGIQUE'}</div>
          <div class="id-grid">
            <div class="id-item">
              <span class="id-k">${isAr ? 'الأستاذ(ة)' : 'Professeur'}</span>
              <span class="id-v">${esc(profile.teacher)}</span>
            </div>
            <div class="id-item">
              <span class="id-k">${isAr ? 'مادة التدريس' : 'Discipline'}</span>
              <span class="id-v">${esc(isAr ? 'الرياضيات' : profile.subject)}</span>
            </div>
            <div class="id-item">
              <span class="id-k">${isAr ? 'المؤسسة' : 'Établissement'}</span>
              <span class="id-v">${esc(profile.school)}</span>
            </div>
            <div class="id-item">
              <span class="id-k">${isAr ? 'السنة الدراسية' : 'Année scolaire'}</span>
              <span class="id-v">${esc(academicYear)}</span>
            </div>
            ${teacherSom ? `
              <div class="id-item">
                <span class="id-k">${isAr ? 'رقم التأجير (PPR/SOM)' : 'PPR / SOM'}</span>
                <span class="id-v">${esc(teacherSom)}</span>
              </div>` : ''}
            ${teacherGrade ? `
              <div class="id-item">
                <span class="id-k">${isAr ? 'الإطار / الدرجة' : 'Cadre / Grade'}</span>
                <span class="id-v">${esc(teacherGrade)}</span>
              </div>` : ''}
            <div class="id-item">
              <span class="id-k">${isAr ? 'المستويات المسندة' : 'Niveaux enseignés'}</span>
              <div class="level-chips">
                ${plans.map((p) => `<span class="level-chip">${esc(p.track.code)}</span>`).join('')}
              </div>
            </div>
            <div class="id-item">
              <span class="id-k">${isAr ? 'الأقسام والغلاف الأسبوعي' : 'Classes & Volume'}</span>
              <span class="id-v">
                ${classes.length > 0 ? `${classes.length} ${isAr ? 'أقسام' : 'classes'} (${totalStudents} ${isAr ? 'تلميذ' : 'élèves'})` : `${plans.length} ${isAr ? 'مسالك' : 'filières'}`}
                ${weeklyScheduleHours > 0 ? ` · ${weeklyScheduleHours}${isAr ? 'س/أسبوع' : 'h/sem.'}` : ''}
              </span>
            </div>
          </div>
        </div>

        <!-- Auto Table of Contents -->
        <div class="toc-box${tocEntries.length > 7 ? ' toc-box--dense' : ''}">
          <div class="toc-hdr">${isAr ? 'فهرس محتويات الملف التربوي' : 'SOMMAIRE DU DOSSIER PÉDAGOGIQUE'}</div>
          <div class="toc-list">
            ${tocEntries.map((item) => `
              <div class="toc-row">
                <span class="toc-num">${String(item.num).padStart(2, '0')}</span>
                <span class="toc-title">${esc(item.title)}</span>
                <span class="toc-dots"></span>
                <span class="toc-meta">${esc(item.meta)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Bottom Anchor: Official Visa Signatures + Ministerial Footnote -->
        <div class="cover-bottom">
          <div class="signatures-block cover-sigs">
            <div class="sig-box">
              <div class="sig-title">${isAr ? 'توقيع الأستاذ(ة)' : 'Signature du Professeur'}</div>
              <div class="sig-space"></div>
            </div>
            <div class="sig-box">
              <div class="sig-title">${isAr ? 'تأشيرة السيد(ة) مدير(ة) المؤسسة' : 'Visa du Directeur'}</div>
              <div class="sig-space"></div>
            </div>
            <div class="sig-box">
              <div class="sig-title">${isAr ? 'تأشيرة السيد(ة) المفتش(ة) التربوي(ة)' : 'Visa de l’Inspecteur Pédagogique'}</div>
              <div class="sig-space"></div>
            </div>
          </div>
          <div class="cover-footer-line">
            <span>${esc(profile.school)} · ${esc(profile.direction)}</span>
            <span>${isAr ? `المرجع الرسمي: المذكرة الوزارية ${MEMO_142_METADATA.number}` : `Référentiel Officiel : Note Ministérielle ${MEMO_142_METADATA.number}`}</span>
            <span>${esc(academicYear)}</span>
          </div>
        </div>
      </div>
    </section>
  `;
}

/**
 * Page 2: Assigned Classes Summary + Official Weekly Timetable (Emploi du Temps)
 */
function renderClassesAndSchedulePage({ classes, schedule, plans, academicYear, lang }) {
  const isAr = lang === 'ar';
  const totalHours = computeWeeklyHoursFromSchedule(schedule);
  const totalStudents = (classes || []).reduce((acc, c) => acc + (c?.students?.length || 0), 0);

  // Build stable color map for classes
  const classColorMap = new Map();
  (classes || []).forEach((c, idx) => {
    const pal = CLASS_TAG_COLORS[idx % CLASS_TAG_COLORS.length];
    classColorMap.set(c.id, pal);
    classColorMap.set(c.name, pal);
  });
  let fallbackIdx = (classes || []).length;
  const getColorForKey = (k) => {
    if (!classColorMap.has(k)) {
      classColorMap.set(k, CLASS_TAG_COLORS[fallbackIdx % CLASS_TAG_COLORS.length]);
      fallbackIdx += 1;
    }
    return classColorMap.get(k);
  };

  const trackById = new Map(plans.map((p) => [p.track.id, p.track]));

  const classesRowsHtml = (classes || []).length > 0
    ? classes.map((c, idx) => {
        const tr = trackById.get(c.level);
        const classSlots = Object.values(schedule || {}).filter(
          (v) => v && (v.classId === c.id || v.classId === c.name)
        ).length;
        return `
          <tr>
            <td class="col-center">${idx + 1}</td>
            <td><strong>${esc(c.name || '—')}</strong></td>
            <td>${esc(tr ? (isAr ? tr.nameAr : tr.nameFr) : (c.level || '—'))}</td>
            <td class="col-center">${c.students?.length || 0}</td>
            <td class="col-center">${classSlots > 0 ? `${classSlots} ${isAr ? 'س' : 'h'}` : (tr ? `${tr.weeklyHours} ${isAr ? 'س' : 'h'}` : '—')}</td>
            <td class="col-center">${tr ? `${tr.examsPerSemester * 2} DS` : '—'}</td>
          </tr>
        `;
      }).join('')
    : `<tr><td colspan="6" class="col-center muted-cell">${isAr ? 'لم يتم تسجيل أقسام بعد في المنصة' : 'Aucune classe enregistrée pour le moment'}</td></tr>`;

  const scheduleRowsHtml = DAYS_LIST.map((day) => {
    const cells = ORDERED_TIME_SLOTS.map((slot) => {
      const cell = schedule?.[`${day.key}-${slot}`];
      if (!cell || !cell.classId) {
        return `<td class="tt-empty">—</td>`;
      }
      const matchedCls = (classes || []).find((c) => c.id === cell.classId || c.name === cell.classId);
      const clsName = matchedCls?.name || cell.classId;
      const pal = getColorForKey(cell.classId);
      return `
        <td class="tt-filled">
          <div class="tt-pill" style="background:${pal.bg};color:${pal.color};border-color:${pal.border};">
            <div class="tt-cls">${esc(clsName)}</div>
            ${cell.room ? `<div class="tt-room">${esc(cell.room)}</div>` : ''}
          </div>
        </td>
      `;
    }).join('');

    return `
      <tr>
        <td class="tt-day">${esc(isAr ? day.ar : day.fr)}</td>
        ${cells}
      </tr>
    `;
  }).join('');

  return `
    <div class="page-break"></div>
    <section class="dossier-section">
      <div class="section-banner">
        <span>${isAr ? 'القسم الأول: جدول الأقسام المسندة وجدول الحصص الأسبوعي' : 'SECTION I : CLASSES ATTRIBUÉES & EMPLOI DU TEMPS HEBDOMADAIRE'}</span>
        <span class="sec-meta">${esc(academicYear)}</span>
      </div>

      <div class="sub-heading">${isAr ? '1. لائحة الأقسام المسندة وعدد التلاميذ' : '1. Récapitulatif des classes attribuées'}</div>
      <table class="official-table" style="margin-bottom:14px;">
        <thead>
          <tr>
            <th style="width:6%;text-align:center;">#</th>
            <th style="width:18%;">${isAr ? 'القسم' : 'Classe'}</th>
            <th style="width:42%;">${isAr ? 'المستوى / المسلك' : 'Niveau / Filière'}</th>
            <th style="width:12%;text-align:center;">${isAr ? 'عدد التلاميذ' : 'Effectif'}</th>
            <th style="width:11%;text-align:center;">${isAr ? 'الحصص/أسبوع' : 'Heures/sem.'}</th>
            <th style="width:11%;text-align:center;">${isAr ? 'الفروض/سنة' : 'Devoirs/an'}</th>
          </tr>
        </thead>
        <tbody>
          ${classesRowsHtml}
          ${(classes || []).length > 0 ? `
            <tr class="total-row">
              <td colspan="3" style="text-align:${isAr ? 'left' : 'right'};"><strong>${isAr ? 'المجموع العام' : 'Total général'}</strong></td>
              <td class="col-center"><strong>${totalStudents}</strong></td>
              <td class="col-center"><strong>${totalHours > 0 ? `${totalHours} ${isAr ? 'س' : 'h'}` : '—'}</strong></td>
              <td class="col-center">—</td>
            </tr>` : ''}
        </tbody>
      </table>

      <div class="sub-heading" style="display:flex;justify-content:space-between;align-items:center;">
        <span>${isAr ? '2. جدول الحصص الأسبوعي (Emploi du Temps)' : '2. Emploi du temps hebdomadaire'}</span>
        <span class="hours-badge">${isAr ? `الغلاف الأسبوعي: ${totalHours} ساعة` : `Charge hebdomadaire : ${totalHours} heures`}</span>
      </div>
      <table class="official-table tt-table">
        <thead>
          <tr>
            <th style="width:12%;">${isAr ? 'اليوم / التوقيت' : 'Jour / Créneau'}</th>
            ${ORDERED_TIME_SLOTS.map((s) => `<th style="text-align:center;width:11%;">${SLOT_HEADERS[s]}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${scheduleRowsHtml}
        </tbody>
      </table>
    </section>
  `;
}

/**
 * Official Holidays Page
 */
function renderHolidaysPage(holidays, academicYear, lang) {
  const isAr = lang === 'ar';
  const catLabels = {
    inter_trimester: isAr ? 'عطلة بينية' : 'Inter-trimestrielle',
    mid_year: isAr ? 'منتصف السنة' : 'Mi-année',
    national: isAr ? 'عيد وطني' : 'Fête nationale',
    religious: isAr ? 'عيد ديني' : 'Fête religieuse',
  };

  let totalDays = 0;
  const rowsHtml = (holidays || []).map((h, i) => {
    const start = new Date(`${h.startDate}T00:00:00Z`);
    const end = new Date(`${h.endDate}T00:00:00Z`);
    const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
    totalDays += days;
    return `
      <tr>
        <td class="col-center">${i + 1}</td>
        <td><strong>${esc(cleanHolidayLabel(h, lang))}</strong></td>
        <td class="col-center"><span class="cat-badge cat-${esc(h.category)}">${esc(catLabels[h.category] || '')}</span></td>
        <td class="col-center">${esc(formatFullDate(h.startDate, lang))}</td>
        <td class="col-center">${esc(formatFullDate(h.endDate, lang))}</td>
        <td class="col-center"><strong>${days} ${isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : (days > 1 ? 'jours' : 'jour')}</strong></td>
      </tr>
    `;
  }).join('');

  return `
    <div class="page-break"></div>
    <section class="dossier-section">
      <div class="section-banner">
        <span>${isAr ? `القسم الثاني: لائحة العطل المدرسية الرسمية (${academicYear})` : `SECTION II : CALENDRIER OFFICIEL DES VACANCES SCOLAIRES (${academicYear})`}</span>
        <span class="sec-meta">${holidays.length} ${isAr ? 'عطلة' : 'périodes'} · ${totalDays} ${isAr ? 'يوماً' : 'jours'}</span>
      </div>
      <table class="official-table">
        <thead>
          <tr>
            <th style="width:6%;text-align:center;">#</th>
            <th style="width:36%;">${isAr ? 'المناسبة / العطلة' : 'Intitulé'}</th>
            <th style="width:16%;text-align:center;">${isAr ? 'النوع' : 'Catégorie'}</th>
            <th style="width:16%;text-align:center;">${isAr ? 'من' : 'Du'}</th>
            <th style="width:16%;text-align:center;">${isAr ? 'إلى' : 'Au'}</th>
            <th style="width:10%;text-align:center;">${isAr ? 'المدة' : 'Durée'}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </section>
  `;
}

/**
 * Per-Track Annual Distribution + Exam Plan (/20) Pages
 */
function renderTrackDossierPages(plan, trackIdx, { includeAnnual, includeExams, lang }) {
  const isAr = lang === 'ar';
  const arrow = isAr ? '←' : '→';
  const trackName = isAr ? plan.track.nameAr : plan.track.nameFr;
  const parts = [];

  if (includeAnnual) {
    [plan.semesters.S1, plan.semesters.S2].forEach((semPlan, sIdx) => {
      const lessonIdxMap = new Map();
      semPlan.lessons.forEach((l, i) => lessonIdxMap.set(l.id, i + 1));
      const seen = new Set();

      const rowsHtml = semPlan.rows.map((row) => {
        const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);
        if (row.type === 'holiday') {
          const holLabels = row.holidays.map((h) => cleanHolidayLabel(h, lang)).join(' · ');
          return `
            <tr class="row-holiday">
              <td class="col-center"><span class="hol-icon">✦</span></td>
              <td class="col-date">${esc(rangeStr)}</td>
              <td colspan="3">
                <span class="hol-tag">${isAr ? 'عطلة مدرسية' : 'Vacances'}</span>
                <strong style="color:#78350f;">${esc(holLabels)}</strong>
              </td>
            </tr>
          `;
        }

        const lessonsHtml = row.lessons.length > 0
          ? row.lessons.map((l) => {
              const isFirst = !seen.has(l.id);
              seen.add(l.id);
              const chNum = lessonIdxMap.get(l.id) || 1;
              const title = isAr ? l.titleAr : l.titleFr;
              if (isFirst) {
                return `<div class="lesson-line"><span class="ch-chip">${isAr ? `د${chNum}` : `Ch.${chNum}`}</span><span class="lesson-name">${esc(title)}</span><span class="lesson-hrs">${l.hours}${isAr ? 'س' : 'h'}</span></div>`;
              }
              return `<div class="lesson-line lesson-line--cont"><span class="cont-arrow">${isAr ? '↵' : '↳'}</span><span class="lesson-name--cont">${esc(title)}</span><span class="cont-tag">${isAr ? 'تتمة' : 'suite'}</span></div>`;
            }).join('')
          : `<span class="muted-cell">${isAr ? 'دعم ومراجعة' : 'Soutien & révision'}</span>`;

        const eventsHtml = row.events.length > 0
          ? row.events.map((ev) => {
              const cls = ev.kind === 'ds_exam' ? 'ev-pill ev-ds' : ev.kind === 'ds_correct' ? 'ev-pill ev-ds-corr' : ev.kind === 'dm_give' ? 'ev-pill ev-dm' : 'ev-pill ev-dm-corr';
              return `<span class="${cls}">${esc(isAr ? ev.labelAr : ev.labelFr)}</span>`;
            }).join(' ')
          : '<span class="muted-cell">—</span>';

        const obsHtml = row.holidays.length > 0
          ? row.holidays.map((h) => `<span class="mini-hol">${esc(cleanHolidayLabel(h, lang))} (${esc(formatShortDate(h.startDate, lang))})</span>`).join(' ')
          : '<span class="muted-cell">—</span>';

        return `
          <tr class="row-teaching">
            <td class="col-center"><span class="week-num">${isAr ? `أ${row.effectiveWeek}` : `S${row.effectiveWeek}`}</span></td>
            <td class="col-date">${esc(rangeStr)}</td>
            <td>${lessonsHtml}</td>
            <td>${eventsHtml}</td>
            <td>${obsHtml}</td>
          </tr>
        `;
      }).join('');

      parts.push(`
        <div class="page-break"></div>
        <section class="dossier-section">
          ${sIdx === 0 ? `
            <div class="section-banner">
              <span>${isAr ? `المسلك ${trackIdx + 1}: ${trackName}` : `FILIÈRE ${trackIdx + 1} : ${trackName}`} (${esc(plan.track.code)})</span>
              <span class="sec-meta">${plan.summary.totalHours}${isAr ? 'س/سنة' : 'h/an'} · ${plan.track.weeklyHours}${isAr ? 'س/أسبوع' : 'h/sem.'} · ${plan.summary.totalExams} DS</span>
            </div>` : ''}
          <div class="sem-bar">
            <div class="sem-bar-title">
              <span class="sem-pill">${semPlan.semester}</span>
              <span>${isAr
                ? `${semPlan.semester === 'S1' ? 'التوزيع السنوي — الأسدوس الأول' : 'التوزيع السنوي — الأسدوس الثاني'} (${plan.track.shortAr})`
                : `Répartition Annuelle — ${semPlan.semester === 'S1' ? 'Semestre 1' : 'Semestre 2'} (${plan.track.shortFr})`}</span>
            </div>
            <div class="sem-bar-meta">
              ${esc(formatFullDate(semPlan.startDate, lang))} ${arrow} ${esc(formatFullDate(semPlan.endDate, lang))} · ${semPlan.effectiveWeeks} ${isAr ? 'أسبوعاً' : 'sem.'} · ${semPlan.totalHours}${isAr ? 'س' : 'h'}
            </div>
          </div>
          <table class="official-table">
            <thead>
              <tr>
                <th style="width:7%;text-align:center;">${isAr ? 'الأسبوع' : 'Sem.'}</th>
                <th style="width:15%;">${isAr ? 'الفترة' : 'Dates'}</th>
                <th style="width:39%;">${isAr ? 'الدروس (الغلاف الساعي)' : 'Chapitres (Heures)'}</th>
                <th style="width:22%;">${isAr ? 'المراقبة المستمرة' : 'Évaluations'}</th>
                <th style="width:17%;">${isAr ? 'عطل / ملاحظات' : 'Fériés / Notes'}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </section>
      `);
    });
  }

  if (includeExams) {
    const semBlocks = [plan.semesters.S1, plan.semesters.S2].map((semPlan) => {
      const rowsHtml = semPlan.exams.map((ex) => {
        const dmGiveText = ex.dmGiveRow ? `${isAr ? `أ${ex.dmGiveWeek}` : `S${ex.dmGiveWeek}`} (${formatWeekRange(ex.dmGiveRow.startDate, ex.dmGiveRow.endDate, lang)})` : `W${ex.dmGiveWeek}`;
        const dmCorrText = ex.dmCorrectRow ? `${isAr ? `أ${ex.dmCorrectWeek}` : `S${ex.dmCorrectWeek}`} (${formatWeekRange(ex.dmCorrectRow.startDate, ex.dmCorrectRow.endDate, lang)})` : `W${ex.dmCorrectWeek}`;
        const dsDateText = ex.dsRow ? `${isAr ? `أ${ex.dsWeek}` : `S${ex.dsWeek}`} (${formatWeekRange(ex.dsRow.startDate, ex.dsRow.endDate, lang)})` : `W${ex.dsWeek}`;
        const dsCorrText = ex.dsCorrectRow ? `${isAr ? `أ${ex.dsCorrectWeek}` : `S${ex.dsCorrectWeek}`} (${formatWeekRange(ex.dsCorrectRow.startDate, ex.dsCorrectRow.endDate, lang)})` : `W${ex.dsCorrectWeek}`;

        const compsHtml = ex.breakdown.items.map((item) => `
          <div class="comp-row">
            <div class="comp-title">${esc(isAr ? item.titleAr : item.titleFr)}</div>
            <div class="comp-bar-wrap"><div class="comp-bar" style="width:${Math.min(100, item.normalizedPercent)}%;"></div></div>
            <div class="comp-pct">${item.normalizedPercent}%</div>
            <div class="comp-pts">${esc(formatPointsValue(item.points, lang))}</div>
          </div>
        `).join('');

        return `
          <tr>
            <td class="col-center" style="background:#f8fafc;">
              <div class="exam-badge">${isAr ? `الفرض ${ex.num}` : `DS n°${ex.num}`}</div>
              <div class="exam-dur">${ex.durationHours} ${isAr ? 'س' : 'h'} · 20/20</div>
            </td>
            <td>
              <div class="date-item"><span class="tag-dm">${isAr ? 'منزلي:' : 'DM :'}</span> ${esc(dmGiveText)} ${arrow} ${esc(dmCorrText)}</div>
              <div class="date-item"><span class="tag-ds">${isAr ? 'محروس:' : 'DS :'}</span> <strong>${esc(dsDateText)}</strong></div>
              <div class="date-item"><span class="tag-ds">${isAr ? 'تصحيح:' : 'Corr. :'}</span> ${esc(dsCorrText)}</div>
            </td>
            <td>${compsHtml}</td>
          </tr>
        `;
      }).join('');

      return `
        <div class="sem-bar" style="margin-top:8px;">
          <div class="sem-bar-title">
            <span class="sem-pill">${semPlan.semester}</span>
            <span>${isAr
              ? `مخطط الفروض وسلم التنقيط (/20) — ${semPlan.semester === 'S1' ? 'الأسدوس 1' : 'الأسدوس 2'}`
              : `Plan des Devoirs & Barème (/20) — ${semPlan.semester === 'S1' ? 'Semestre 1' : 'Semestre 2'}`}</span>
          </div>
          <div class="sem-bar-meta">${semPlan.exams.length} DS · ${plan.track.examDurationHours}${isAr ? 'س' : 'h'}</div>
        </div>
        <table class="official-table">
          <thead>
            <tr>
              <th style="width:15%;text-align:center;">${isAr ? 'الفرض' : 'Devoir'}</th>
              <th style="width:31%;">${isAr ? 'الجدولة الزمنية' : 'Calendrier'}</th>
              <th style="width:54%;">${isAr ? 'الدروس • النسبة (%) • النقط (/20)' : 'Chapitres • Pondération (%) • Barème (/20)'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      `;
    }).join('');

    parts.push(`
      <div class="page-break"></div>
      <section class="dossier-section">
        <div class="section-banner">
          <span>${isAr ? `مخطط المراقبة المستمرة (${MEMO_142_METADATA.number}) — ${trackName}` : `PLAN DU CONTRÔLE CONTINU (${MEMO_142_METADATA.number}) — ${trackName}`}</span>
          <span class="sec-meta">${esc(plan.track.code)}</span>
        </div>
        ${semBlocks}
        <div class="guide-note">
          <strong>${isAr ? 'المستويات المهارية (المذكرة 142-08):' : 'Niveaux de maîtrise (Note 142-08) :'}</strong>
          ${esc(isAr ? plan.skillProfile.ruleAr : plan.skillProfile.ruleFr)}
        </div>
      </section>
    `);
  }

  return parts.join('');
}

export function buildProfessorDossierHTML({
  trackIds = ['2bac_pc_svt'],
  academicYear = '2026/2027',
  holidays = [],
  planningOverrides = {},
  classes = [],
  schedule = {},
  teacherSom = '',
  teacherGrade = '',
  sectionsIncluded = {
    cover: true,
    classesAndSchedule: true,
    holidays: true,
    annual: true,
    exams: true,
  },
  lang = 'fr',
  orientation = 'portrait',
} = {}) {
  const isAr = lang === 'ar';
  const profile = getInstitutionProfile({ academicYear });
  const dateStr = new Date().toLocaleDateString(isAr ? 'ar-MA' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const uniqueTrackIds = [...new Set((trackIds || []).filter(Boolean))];
  const finalTrackIds = uniqueTrackIds.length > 0 ? uniqueTrackIds : ['2bac_pc_svt'];

  const plans = finalTrackIds.map((tId) => {
    const scopeKey = `${academicYear}__${tId}`;
    const overrides = planningOverrides?.tracks?.[scopeKey] || {};
    return buildAnnualPlan({
      trackId: tId,
      academicYear,
      holidays,
      overrides,
    });
  });

  const activeHolidays = plans[0]?.holidays || holidays || [];
  const weeklyScheduleHours = computeWeeklyHoursFromSchedule(schedule);

  const chunks = [];
  if (sectionsIncluded.cover !== false) {
    chunks.push(
      renderCoverPage({
        profile,
        academicYear,
        teacherSom,
        teacherGrade,
        classes,
        weeklyScheduleHours,
        plans,
        sectionsIncluded,
        lang,
        dateStr,
      })
    );
  }
  if (sectionsIncluded.classesAndSchedule !== false) {
    chunks.push(renderClassesAndSchedulePage({ classes, schedule, plans, academicYear, lang }));
  }
  if (sectionsIncluded.holidays !== false) {
    chunks.push(renderHolidaysPage(activeHolidays, academicYear, lang));
  }
  if (sectionsIncluded.annual !== false || sectionsIncluded.exams !== false) {
    plans.forEach((p, idx) => {
      chunks.push(
        renderTrackDossierPages(p, idx, {
          includeAnnual: sectionsIncluded.annual !== false,
          includeExams: sectionsIncluded.exams !== false,
          lang,
        })
      );
    });
  }

  const safeYear = String(academicYear).replace(/[/\s]+/g, '_');
  const safeFileName = isAr
    ? `الملف_التربوي_الشامل_${safeYear}`
    : `Dossier_Pedagogique_Professeur_${safeYear}`;

  const isLand = orientation === 'landscape';

  const toolbarHtml = `
    <div class="print-toolbar no-print" dir="${isAr ? 'rtl' : 'ltr'}">
      <div class="tb-inner">
        <div class="tb-file">
          <span class="tb-dot"></span>
          <span class="tb-filename" title="${esc(safeFileName)}">${esc(safeFileName)}.pdf</span>
          <button type="button" class="tb-btn tb-btn--ghost" id="btn-copy-name">
            <span id="lbl-copy-name">${isAr ? 'نسخ الاسم' : 'Copier nom'}</span>
          </button>
        </div>
        <div class="tb-actions">
          <button type="button" class="tb-btn" id="btn-toggle-orient">
            <span id="lbl-orient">${isLand ? (isAr ? 'A4 أفقي' : 'A4 Paysage') : (isAr ? 'A4 عمودي' : 'A4 Portrait')}</span>
          </button>
          <button type="button" class="tb-btn" id="btn-toggle-eco">
            <span>${isAr ? 'وضع اقتصادي للحبر' : 'Mode Éco-Encre'}</span>
          </button>
          <button type="button" class="tb-btn" id="btn-toggle-compact">
            <span>${isAr ? 'وضع مضغوط' : 'Compact A4'}</span>
          </button>
          <button type="button" class="tb-btn tb-btn--primary" id="btn-do-print">
            <span>${isAr ? 'طباعة الملف التربوي PDF' : 'Imprimer le Dossier PDF'}</span>
          </button>
          <button type="button" class="tb-btn tb-btn--close" id="btn-close-win">✕</button>
        </div>
      </div>
    </div>
  `;

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=Cairo:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Playfair+Display:wght@600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      color: #0f172a;
      font-family: ${isAr ? "'Cairo', 'Segoe UI', sans-serif" : "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif"};
      font-size: 8.6pt;
      line-height: 1.44;
      font-variant-numeric: tabular-nums;
      direction: ${isAr ? 'rtl' : 'ltr'};
      -webkit-font-smoothing: antialiased;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    @media screen {
      body { background: #eef2f6; padding-bottom: 44px; }
      .page-shell {
        width: 100%;
        max-width: ${isLand ? '297mm' : '210mm'};
        margin: 22px auto 0;
        background: #ffffff;
        padding: 13mm 14mm 15mm;
        border-radius: 8px;
        border: 1px solid #dbe2ea;
        box-shadow: 0 12px 34px rgba(15, 23, 42, 0.09);
      }
      body.orient-landscape .page-shell { max-width: 297mm; }
      body.orient-portrait .page-shell { max-width: 210mm; }
    }

    /* ── Sticky Toolbar ── */
    .print-toolbar {
      position: sticky; top: 0; z-index: 9999;
      background: rgba(255,255,255,0.95); backdrop-filter: blur(10px);
      border-bottom: 1px solid #dbe2ea; box-shadow: 0 2px 10px rgba(15,23,42,0.04);
    }
    .tb-inner { max-width: 1180px; margin: 0 auto; padding: 9px 18px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .tb-file { display: flex; align-items: center; gap: 8px; }
    .tb-dot { width: 8px; height: 8px; border-radius: 50%; background: #312e81; }
    .tb-filename { font-size: 12.5px; font-weight: 600; color: #1e293b; }
    .tb-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .tb-btn {
      display: inline-flex; align-items: center; gap: 5px; padding: 6.5px 12px;
      border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #334155;
      font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .tb-btn:hover { border-color: #4f46e5; color: #312e81; }
    .tb-btn.is-active { background: #eef2ff; border-color: #6366f1; color: #3730a3; }
    .tb-btn--ghost { padding: 4.5px 9px; font-size: 11.4px; background: #f8fafc; }
    .tb-btn--primary { background: linear-gradient(135deg, #0f172a 0%, #312e81 100%); border-color: transparent; color: #fff; padding: 7px 15px; }
    .tb-btn--close { padding: 6.5px 9px; color: #64748b; }

    /* ── Cover Page (Full-A4 Proportioned Executive Frame) ── */
    .cover-page {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .cover-frame {
      min-height: 272mm;
      border: 1.5px solid #0f172a;
      border-top: 4.5px solid #1e293b;
      border-bottom: 3px solid #b8862d;
      border-radius: 10px;
      padding: 20px 22px 16px;
      position: relative;
      box-shadow: inset 0 0 0 3px rgba(184, 134, 45, 0.16);
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    body.orient-landscape .cover-frame {
      min-height: 184mm;
      padding: 13px 18px 11px;
      gap: 10px;
    }
    .cover-ministry-top {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 10px;
      padding-bottom: 13px;
      border-bottom: 1px solid #e2e8f0;
    }
    .cover-min-col { font-size: 8.1pt; line-height: 1.46; }
    .cover-min-col--end { text-align: ${isAr ? 'left' : 'right'}; }
    .hdr-kingdom { font-weight: 700; color: #0f172a; font-size: 9pt; }
    .hdr-ministry { font-weight: 600; color: #334155; font-size: 8.1pt; }
    .hdr-school { font-weight: 700; color: #0f172a; font-size: 9pt; }
    .hdr-sub { color: #64748b; font-size: 7.7pt; }

    .cover-hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 52%, #312e81 100%);
      border-top: 1.5px solid rgba(253, 230, 138, 0.35);
      border-bottom: 2.8px solid #b8862d;
      border-radius: 11px;
      padding: 26px 24px;
      text-align: center;
      color: #ffffff;
    }
    body.orient-landscape .cover-hero { padding: 14px 20px; }
    .cover-pill {
      display: inline-block;
      font-size: 7.3pt;
      font-weight: 600;
      letter-spacing: ${isAr ? '0.02em' : '0.09em'};
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(253, 230, 138, 0.42);
      color: #fde68a;
      padding: 3px 13px;
      border-radius: 999px;
      margin-bottom: 10px;
    }
    .cover-title {
      margin: 0;
      font-family: ${isAr ? "'Amiri', 'Cairo', serif" : "'Playfair Display', 'Plus Jakarta Sans', serif"};
      font-size: ${isAr ? '22pt' : '20pt'};
      font-weight: 700;
      letter-spacing: ${isAr ? '0' : '0.015em'};
      color: #fffdf7;
    }
    body.orient-landscape .cover-title { font-size: ${isAr ? '18pt' : '16.5pt'}; }
    .cover-divider { color: #d4af37; font-size: 9.5pt; letter-spacing: 5px; margin: 7px 0; }
    .cover-subtitle { margin: 0; font-size: 8.8pt; color: #cbd5e1; font-weight: 400; }

    .id-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      overflow: hidden;
    }
    .id-card-hdr {
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      padding: 7.5px 13px;
      font-size: 7.8pt;
      font-weight: 700;
      color: #1e293b;
      letter-spacing: 0.03em;
    }
    .id-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 0;
    }
    .id-item {
      padding: 8.5px 13px;
      border-bottom: 1px solid #f1f5f9;
      border-${isAr ? 'left' : 'right'}: 1px solid #f1f5f9;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    body.orient-landscape .id-item { padding: 5.5px 11px; }
    .id-k { font-size: 7.1pt; font-weight: 600; color: #64748b; }
    .id-v { font-size: 8.8pt; font-weight: 600; color: #0f172a; }
    .level-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
    .level-chip {
      display: inline-flex;
      align-items: center;
      padding: 1.5px 7px;
      border-radius: 5px;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      color: #312e81;
      font-size: 7.4pt;
      font-weight: 600;
      white-space: nowrap;
    }

    .toc-box {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      overflow: hidden;
    }
    .toc-hdr {
      background: #1e293b;
      color: #f8fafc;
      padding: 7.5px 13px;
      font-size: 8pt;
      font-weight: 600;
      letter-spacing: 0.03em;
    }
    .toc-list { padding: 11px 13px; display: flex; flex-direction: column; gap: 8.5px; }
    .toc-box--dense .toc-list { padding: 7px 12px; gap: 4.5px; }
    body.orient-landscape .toc-list { padding: 6.5px 12px; gap: 4.5px; }
    .toc-row { display: flex; align-items: center; gap: 8px; font-size: 8.4pt; }
    .toc-box--dense .toc-row { font-size: 7.8pt; }
    .toc-num {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 24px; height: 21px; border-radius: 5px;
      background: #eef2ff; color: #3730a3; font-weight: 700; font-size: 7.5pt;
    }
    .toc-title { font-weight: 600; color: #0f172a; }
    .toc-dots { flex: 1; border-bottom: 1px dotted #cbd5e1; margin: 0 4px; }
    .toc-meta { font-size: 7.6pt; font-weight: 500; color: #475569; white-space: nowrap; }

    .cover-bottom {
      margin-top: auto;
      padding-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 11px;
    }
    .cover-sigs .sig-box { padding: 9px 11px; }
    .cover-sigs .sig-space { height: 64px; }
    body.orient-landscape .cover-sigs .sig-space { height: 38px; }
    .cover-footer-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      font-size: 7.1pt;
      font-weight: 500;
      color: #64748b;
    }

    /* ── Section Banners & Tables ── */
    .section-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      background: linear-gradient(135deg, #0f172a 0%, #312e81 100%);
      border-bottom: 2px solid #b8862d;
      color: #ffffff;
      padding: 7.5px 12px;
      border-radius: 8px;
      font-weight: 600;
      font-size: 9pt;
      margin-bottom: 10px;
    }
    .sec-meta { font-size: 7.5pt; color: #fde68a; font-weight: 600; white-space: nowrap; }
    .sub-heading { font-size: 8.8pt; font-weight: 700; color: #0f172a; margin: 0 0 6px; }
    .hours-badge { font-size: 7.6pt; font-weight: 600; color: #3730a3; background: #eef2ff; border: 1px solid #c7d2fe; padding: 2px 9px; border-radius: 999px; }

    .sem-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      background: #f8fafc; border: 1px solid #dce3ec;
      border-${isAr ? 'right' : 'left'}: 3.5px solid #312e81;
      border-radius: 7px; padding: 5.5px 10px; margin-bottom: 6px;
    }
    .sem-bar-title { display: flex; align-items: center; gap: 7px; font-weight: 600; font-size: 8.8pt; color: #0f172a; }
    .sem-pill { background: #312e81; color: #fff; font-size: 7pt; font-weight: 600; padding: 1.5px 7.5px; border-radius: 999px; }
    .sem-bar-meta { font-size: 7.4pt; font-weight: 500; color: #475569; }

    .official-table { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; font-size: 7.8pt; }
    .official-table thead { display: table-header-group; }
    .official-table tr { break-inside: avoid; page-break-inside: avoid; }
    .official-table th { background: #1e293b; color: #f8fafc; font-weight: 600; padding: 5.5px 6.5px; border: 1px solid #334155; text-align: ${isAr ? 'right' : 'left'}; font-size: 7.4pt; }
    .official-table td { padding: 5px 6.5px; border: 1px solid #e2e8f0; vertical-align: middle; }
    .row-teaching:nth-child(even) { background: #fafbfd; }
    .total-row td { background: #f1f5f9; }
    .col-center { text-align: center !important; }
    .col-date { font-weight: 500; color: #334155; white-space: nowrap; font-size: 7.5pt; }
    .week-num { display: inline-block; min-width: 26px; padding: 1.5px 5px; border-radius: 5px; background: #eef2ff; color: #3730a3; font-weight: 600; font-size: 7.2pt; }

    /* Timetable Grid */
    .tt-day { font-weight: 700; color: #0f172a; background: #f8fafc; }
    .tt-empty { text-align: center; color: #cbd5e1; }
    .tt-filled { padding: 3px !important; text-align: center; }
    .tt-pill { border: 1px solid; border-radius: 5px; padding: 3px 4px; }
    .tt-cls { font-weight: 700; font-size: 7.2pt; line-height: 1.2; }
    .tt-room { font-size: 6.4pt; opacity: 0.8; margin-top: 1px; }

    .row-holiday { background: #fffbeb !important; }
    .row-holiday td { border-color: #fde68a; color: #92400e; }
    .hol-icon { color: #b45309; font-weight: 600; }
    .hol-tag { display: inline-block; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; font-size: 6.7pt; font-weight: 600; padding: 1px 6px; border-radius: 999px; margin-${isAr ? 'left' : 'right'}: 5px; }

    .lesson-line { display: flex; align-items: center; gap: 5px; margin-bottom: 2px; }
    .lesson-line:last-child { margin-bottom: 0; }
    .ch-chip { font-size: 6.6pt; font-weight: 600; color: #3730a3; background: #eef2ff; border: 1px solid #c7d2fe; padding: 0.5px 4.5px; border-radius: 4px; white-space: nowrap; }
    .lesson-name { font-weight: 600; color: #0f172a; flex: 1; }
    .lesson-hrs { font-size: 6.8pt; font-weight: 600; color: #475569; background: #f1f5f9; border: 1px solid #dbe2ea; padding: 0.5px 5px; border-radius: 4px; }
    .lesson-line--cont { opacity: 0.88; }
    .cont-arrow { color: #94a3b8; }
    .lesson-name--cont { font-weight: 400; color: #475569; flex: 1; }
    .cont-tag { font-size: 6.4pt; color: #94a3b8; font-style: italic; }

    .ev-pill { display: inline-block; font-size: 6.8pt; font-weight: 600; padding: 1.5px 5.5px; border-radius: 5px; margin: 1px 0; border: 1px solid transparent; }
    .ev-ds { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
    .ev-ds-corr { background: #f0fdfa; color: #0f766e; border-color: #99f6e4; }
    .ev-dm { background: #eef2ff; color: #3730a3; border-color: #c7d2fe; }
    .ev-dm-corr { background: #f5f3ff; color: #6d28d9; border-color: #ddd6fe; }
    .mini-hol { display: inline-block; font-size: 6.8pt; font-weight: 500; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; padding: 1.5px 5px; border-radius: 4px; }
    .muted-cell { color: #94a3b8; font-size: 7.3pt; }

    .exam-badge { display: inline-block; background: #1e293b; color: #fff; font-weight: 600; font-size: 7.8pt; padding: 2px 8px; border-radius: 6px; margin-bottom: 2px; }
    .exam-dur { font-size: 7.2pt; font-weight: 600; color: #0f766e; }
    .date-item { font-size: 7.3pt; margin-bottom: 2px; color: #334155; }
    .tag-dm { font-weight: 600; color: #4338ca; }
    .tag-ds { font-weight: 600; color: #9f1239; }
    .comp-row { display: grid; grid-template-columns: 1fr 62px 35px 48px; align-items: center; gap: 5px; padding: 3px 0; border-bottom: 1px dashed #e2e8f0; }
    .comp-row:last-of-type { border-bottom: none; }
    .comp-title { font-weight: 500; color: #0f172a; font-size: 7.6pt; }
    .comp-bar-wrap { height: 5px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .comp-bar { height: 100%; background: linear-gradient(90deg, #312e81, #4f46e5); border-radius: 999px; }
    .comp-pct { font-size: 7.2pt; font-weight: 500; color: #475569; text-align: center; }
    .comp-pts { font-size: 7.4pt; font-weight: 600; color: #3730a3; background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 4px; text-align: center; padding: 1px 3px; }
    .guide-note { margin-top: 8px; padding: 7px 10px; border-radius: 7px; background: #f8fafc; border: 1px solid #dce3ec; font-size: 7.4pt; color: #334155; }

    .cat-badge { display: inline-block; font-size: 6.8pt; font-weight: 600; padding: 1.5px 7px; border-radius: 999px; }
    .cat-inter_trimester { background: #fffbeb; color: #92400e; }
    .cat-mid_year { background: #eef2ff; color: #3730a3; }
    .cat-national { background: #f0fdfa; color: #0f766e; }
    .cat-religious { background: #f5f3ff; color: #6d28d9; }

    .signatures-block { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; break-inside: avoid; }
    .sig-box { border: 1px solid #cbd5e1; border-radius: 7px; padding: 7px 9px; text-align: center; background: #fff; }
    .sig-title { font-size: 7.6pt; font-weight: 600; color: #1e293b; border-bottom: 1px dashed #cbd5e1; padding-bottom: 4px; }
    .sig-space { height: 42px; }

    .page-break { page-break-before: always; break-before: page; }

    /* Eco-Ink Mode */
    body.eco-ink .cover-hero,
    body.eco-ink .section-banner,
    body.eco-ink .toc-hdr,
    body.eco-ink .official-table th {
      background: #f8fafc !important;
      color: #0f172a !important;
      border-color: #64748b !important;
    }
    body.eco-ink .cover-title,
    body.eco-ink .cover-subtitle,
    body.eco-ink .sec-meta { color: #0f172a !important; }
    body.eco-ink .cover-pill,
    body.eco-ink .sem-pill,
    body.eco-ink .exam-badge { background: #fff !important; color: #0f172a !important; border: 1px solid #475569; }

    /* Compact Mode */
    body.compact-mode { font-size: 7.8pt; line-height: 1.3; }
    body.compact-mode .official-table th { padding: 4px 5px; }
    body.compact-mode .official-table td { padding: 3px 5px; }

    @media print {
      .no-print { display: none !important; }
      html, body { background: #ffffff !important; padding: 0 !important; }
      .page-shell { max-width: none !important; margin: 0 !important; padding: 0 !important; border: none !important; border-radius: 0 !important; box-shadow: none !important; }
    }
  `;

  const script = `
    <script id="lconq-pdf-helper-script">
      (function () {
        var fileName = ${JSON.stringify(safeFileName)};
        var isAr = ${isAr ? 'true' : 'false'};
        var currentOrient = ${JSON.stringify(isLand ? 'landscape' : 'portrait')};
        var pageStyleEl = document.getElementById('dynamic-page-style');

        function applyOrient(orient) {
          currentOrient = orient;
          document.body.classList.remove('orient-portrait', 'orient-landscape');
          document.body.classList.add('orient-' + orient);
          if (pageStyleEl) pageStyleEl.textContent = '@page { size: A4 ' + orient + '; margin: 9mm 10mm 10mm 10mm; }';
          var el = document.getElementById('lbl-orient');
          if (el) el.textContent = orient === 'landscape' ? (isAr ? 'A4 أفقي' : 'A4 Paysage') : (isAr ? 'A4 عمودي' : 'A4 Portrait');
        }
        applyOrient(currentOrient);

        function copyName(fb) {
          try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(fileName).catch(function () {}); } catch (_) {}
          if (fb) {
            var el = document.getElementById('lbl-copy-name');
            if (el) { var orig = el.textContent; el.textContent = isAr ? 'تم النسخ ✓' : 'Copié ✓'; setTimeout(function () { el.textContent = orig; }, 1500); }
          }
        }
        var bCopy = document.getElementById('btn-copy-name');
        if (bCopy) bCopy.addEventListener('click', function () { copyName(true); });
        var bOrient = document.getElementById('btn-toggle-orient');
        if (bOrient) bOrient.addEventListener('click', function () { applyOrient(currentOrient === 'portrait' ? 'landscape' : 'portrait'); });
        var bEco = document.getElementById('btn-toggle-eco');
        if (bEco) bEco.addEventListener('click', function () { bEco.classList.toggle('is-active', document.body.classList.toggle('eco-ink')); });
        var bComp = document.getElementById('btn-toggle-compact');
        if (bComp) bComp.addEventListener('click', function () { bComp.classList.toggle('is-active', document.body.classList.toggle('compact-mode')); });
        var bPrint = document.getElementById('btn-do-print');
        if (bPrint) bPrint.addEventListener('click', function () { copyName(false); window.print(); });
        var bClose = document.getElementById('btn-close-win');
        if (bClose) bClose.addEventListener('click', function () { window.close(); });
      })();
    </script>
  `;

  const html = `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'fr'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(safeFileName)}</title>
  <style id="dynamic-page-style">@page { size: A4 ${isLand ? 'landscape' : 'portrait'}; margin: 9mm 10mm 10mm 10mm; }</style>
  <style>${css}</style>
</head>
<body class="orient-${isLand ? 'landscape' : 'portrait'}">
  ${toolbarHtml}
  <div class="page-shell">
    ${chunks.join('\n')}
  </div>
  ${script}
</body>
</html>`;

  return { html, fileName: safeFileName };
}

export function openProfessorDossierPrintWindow(params = {}) {
  const { html, fileName } = buildProfessorDossierHTML(params);
  return openHtmlPrintWindow(html, { title: fileName });
}
