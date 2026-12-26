// src/utils/generateAnnualPlanningPDF.js
// Executive Ministerial Printable HTML & PDF Generator for:
// 1. Annual Pedagogical Distribution (التوزيع السنوي المفصل / Répartition Annuelle)
// 2. Continuous Assessment & Exam Grading Plan (مخطط الفروض وسلم التنقيط — المذكرة 142-08)
// 3. Complete Pedagogical Dossier (Annual Distribution + Exam Plan + Official Holiday Calendar)

import { openHtmlPrintWindow } from './levelHelpers.js';
import { getInstitutionProfile } from './generateClassDocumentsPDF.js';
import { MEMO_142_METADATA, formatPointsValue } from './moroccanEvaluationMemo142.js';
import { formatWeekRange, formatShortDate, formatFullDate } from './annualPlanningEngine.js';

const esc = (s) => {
  if (s === null || s === undefined) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

/**
 * Extracts a clean monolingual holiday label so Arabic/French mixed strings
 * stored in school_holidays never bleed into the opposite language printout.
 */
function cleanHolidayLabel(holiday, lang = 'ar') {
  const raw = lang === 'ar'
    ? (holiday?.labelAr || holiday?.label || holiday?.labelFr || '')
    : (holiday?.labelFr || holiday?.label || holiday?.labelAr || '');
  const str = String(raw).trim();
  if (!str) return lang === 'ar' ? 'عطلة رسمية' : 'Vacances officielles';

  const hasArabic = /[\u0600-\u06FF]/.test(str);
  const hasLatin = /[A-Za-zÀ-ÿ]/.test(str);

  if (hasArabic && hasLatin) {
    if (lang === 'fr') {
      const cleaned = str
        .replace(/[\u0600-\u06FF]+/g, ' ')
        .replace(/^[\s\-–—•|/()]+|[\s\-–—•|/()]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return cleaned || str;
    }
    const cleaned = str
      .replace(/[A-Za-zÀ-ÿ']+([A-Za-zÀ-ÿ'\s-]*)/g, ' ')
      .replace(/^[\s\-–—•|/()]+|[\s\-–—•|/()]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned || str;
  }

  return str;
}

const renderEmblemSvg = (ministryLogo) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:40px;width:auto;max-width:190px;object-fit:contain;display:block;margin:0 auto 5px;" />`;
  }
  return `
    <svg width="36" height="36" viewBox="0 0 44 44" fill="none" style="display:block;margin:0 auto 5px;">
      <circle cx="22" cy="22" r="20" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>
      <circle cx="22" cy="22" r="16" fill="none" stroke="#b8862d" stroke-width="0.9" stroke-dasharray="2 2"/>
      <polygon points="22,7 25.8,17.2 36.5,17.2 27.8,23.6 31.1,34 22,27.6 12.9,34 16.2,23.6 7.5,17.2 18.2,17.2" fill="#b8862d" fill-opacity="0.18" stroke="#1e293b" stroke-width="1.3" stroke-linejoin="round"/>
      <circle cx="22" cy="22" r="2.8" fill="#1e293b"/>
    </svg>
  `;
};

function renderOfficialHeader(plan, profile, { lang, docType, dateStr }) {
  const isAr = lang === 'ar';
  const trackName = isAr ? plan.track.nameAr : plan.track.nameFr;

  const docTitles = {
    annual: {
      badge: isAr ? 'وثيقة تربوية رسمية • المذكرة 142-08' : 'DOCUMENT PÉDAGOGIQUE OFFICIEL • NOTE 142-08',
      title: isAr ? 'التوزيع السنوي لبرنامج مادة الرياضيات' : 'RÉPARTITION ANNUELLE DU PROGRAMME DE MATHÉMATIQUES',
      subtitle: isAr
        ? `مخطط الأسابيع الدراسية الفعلية والعطل الرسمية ومحطات التقويم — ${trackName}`
        : `Progression hebdomadaire, vacances officielles et échéances d’évaluation — ${trackName}`,
    },
    exams: {
      badge: isAr ? 'المراقبة المستمرة • المذكرة الوزارية 142-08' : 'CONTRÔLE CONTINU • NOTE MINISTÉRIELLE 142-08',
      title: isAr ? 'مخطط الفروض وسلم التنقيط لكل درس (/20)' : 'PLAN DES DEVOIRS & BARÈME OFFICIEL PAR LEÇON (/20)',
      subtitle: isAr
        ? `توزيع الفروض المنزلية والمحروسة ونسب الأهمية والنقط — ${trackName}`
        : `Calendrier des DM/DS, pondérations officielles et répartition sur 20 — ${trackName}`,
    },
    full: {
      badge: isAr ? 'الملف التربوي الشامل • المذكرة 142-08' : 'DOSSIER PÉDAGOGIQUE COMPLET • NOTE 142-08',
      title: isAr ? 'التوزيع السنوي ومخطط فروض المراقبة المستمرة' : 'RÉPARTITION ANNUELLE & PLAN DES DEVOIRS',
      subtitle: isAr
        ? `${trackName} — السنة الدراسية ${plan.academicYear}`
        : `${trackName} — Année Scolaire ${plan.academicYear}`,
    },
  };

  const meta = docTitles[docType] || docTitles.full;

  const startBlock = isAr
    ? `
      <div class="hdr-col">
        <div class="hdr-kingdom">المملكة المغربية</div>
        <div class="hdr-ministry">وزارة التربية الوطنية والتعليم الأولي والرياضة</div>
        <div class="hdr-sub">${esc(profile.academy)}</div>
        <div class="hdr-sub">${esc(profile.direction)}</div>
      </div>`
    : `
      <div class="hdr-col">
        <div class="hdr-kingdom">Royaume du Maroc</div>
        <div class="hdr-ministry">Ministère de l’Éducation Nationale, du Préscolaire et des Sports</div>
        <div class="hdr-sub">${esc(profile.academy)}</div>
        <div class="hdr-sub">${esc(profile.direction)}</div>
      </div>`;

  const endBlock = isAr
    ? `
      <div class="hdr-col hdr-col--end">
        <div class="hdr-school">${esc(profile.school)}</div>
        <div class="hdr-meta-line"><span class="meta-k">الأستاذ(ة):</span> ${esc(profile.teacher)}</div>
        <div class="hdr-meta-line"><span class="meta-k">المادة:</span> الرياضيات (${plan.track.weeklyHours} س/أسبوع)</div>
        <div class="hdr-meta-line"><span class="meta-k">السنة الدراسية:</span> ${esc(plan.academicYear)}</div>
      </div>`
    : `
      <div class="hdr-col hdr-col--end">
        <div class="hdr-school">${esc(profile.school)}</div>
        <div class="hdr-meta-line"><span class="meta-k">Professeur :</span> ${esc(profile.teacher)}</div>
        <div class="hdr-meta-line"><span class="meta-k">Matière :</span> ${esc(profile.subject)} (${plan.track.weeklyHours}h/sem.)</div>
        <div class="hdr-meta-line"><span class="meta-k">Année scolaire :</span> ${esc(plan.academicYear)}</div>
      </div>`;

  return `
    <header class="official-header">
      <div class="hdr-top">
        ${startBlock}
        <div class="hdr-emblem">
          ${renderEmblemSvg(profile.ministryLogo)}
          <span class="hdr-code">${esc(plan.track.code)}</span>
        </div>
        ${endBlock}
      </div>

      <div class="hdr-banner">
        <div class="hdr-badge">${esc(meta.badge)}</div>
        <h1 class="hdr-title">${esc(meta.title)}</h1>
        <div class="hdr-subtitle">${esc(meta.subtitle)}</div>
      </div>

      <div class="kpi-strip">
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'المستوى / المسلك' : 'Niveau / Filière'}</span>
          <span class="kpi-val">${esc(isAr ? plan.track.shortAr : plan.track.shortFr)}</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الغلاف السنوي' : 'Enveloppe annuelle'}</span>
          <span class="kpi-val">${plan.summary.totalHours} ${isAr ? 'ساعة' : 'h'} (${plan.track.weeklyHours}${isAr ? 'س/أسبوع' : 'h/sem'})</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الأسابيع الفعلية' : 'Semaines effectives'}</span>
          <span class="kpi-val">${plan.summary.totalEffectiveWeeks} ${isAr ? 'أسبوعاً' : 'semaines'}</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الفروض المحروسة' : 'Devoirs Surveillés'}</span>
          <span class="kpi-val">${plan.summary.totalExams} ${isAr ? `فروض (${plan.track.examDurationHours} س)` : `DS (${plan.track.examDurationHours}h)`}</span>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'تاريخ الإصدار' : 'Édité le'}</span>
          <span class="kpi-val">${esc(dateStr)}</span>
        </div>
      </div>
    </header>
  `;
}

function renderSemesterAnnualTable(semPlan, lang) {
  const isAr = lang === 'ar';
  const arrow = isAr ? '←' : '→';
  const semTitle = semPlan.semester === 'S1'
    ? (isAr ? 'الأسدوس الأول (الدورة الأولى)' : 'Semestre 1 (S1)')
    : (isAr ? 'الأسدوس الثاني (الدورة الثانية)' : 'Semestre 2 (S2)');

  // Build lesson index map (1..N) and track first appearance to avoid visually noisy repeats
  const lessonIndexMap = new Map();
  semPlan.lessons.forEach((l, i) => lessonIndexMap.set(l.id, i + 1));
  const seenLessons = new Set();

  const rowsHtml = semPlan.rows.map((row) => {
    const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);

    if (row.type === 'holiday') {
      const holLabels = row.holidays.map((h) => cleanHolidayLabel(h, lang)).join(' · ');
      return `
        <tr class="row-holiday">
          <td class="col-week col-center"><span class="hol-icon">✦</span></td>
          <td class="col-date">${esc(rangeStr)}</td>
          <td colspan="3" class="col-hol-banner">
            <span class="hol-tag">${isAr ? 'عطلة مدرسية رسمية' : 'Vacances scolaires'}</span>
            <span class="hol-name">${esc(holLabels)}</span>
          </td>
        </tr>
      `;
    }

    const lessonsHtml = row.lessons.length > 0
      ? row.lessons.map((l) => {
          const isFirst = !seenLessons.has(l.id);
          seenLessons.add(l.id);
          const chNum = lessonIndexMap.get(l.id) || 1;
          const title = isAr ? l.titleAr : l.titleFr;

          if (isFirst) {
            return `
              <div class="lesson-line lesson-line--start">
                <span class="ch-chip">${isAr ? `د${chNum}` : `Ch.${chNum}`}</span>
                <span class="lesson-name">${esc(title)}</span>
                <span class="lesson-hrs">${l.hours}${isAr ? 'س' : 'h'}</span>
              </div>
            `;
          }
          return `
            <div class="lesson-line lesson-line--cont">
              <span class="cont-arrow">${isAr ? '↵' : '↳'}</span>
              <span class="lesson-name lesson-name--cont">${esc(title)}</span>
              <span class="cont-tag">${isAr ? 'تتمة' : 'suite'}</span>
            </div>
          `;
        }).join('')
      : `<span class="muted-cell">${isAr ? 'دعم وتقويم تشخيصي / مراجعة' : 'Soutien, remédiation & révision'}</span>`;

    const eventsHtml = row.events.length > 0
      ? row.events.map((ev) => {
          const cls = ev.kind === 'ds_exam'
            ? 'ev-pill ev-ds'
            : ev.kind === 'ds_correct'
            ? 'ev-pill ev-ds-corr'
            : ev.kind === 'dm_give'
            ? 'ev-pill ev-dm'
            : 'ev-pill ev-dm-corr';
          return `<span class="${cls}">${esc(isAr ? ev.labelAr : ev.labelFr)}</span>`;
        }).join(' ')
      : '<span class="muted-cell">—</span>';

    const obsParts = [];
    if (row.holidays && row.holidays.length > 0) {
      row.holidays.forEach((h) => {
        const cleanLbl = cleanHolidayLabel(h, lang);
        obsParts.push(`<span class="mini-hol">${esc(cleanLbl)} <span class="mini-hol-date">(${esc(formatShortDate(h.startDate, lang))})</span></span>`);
      });
    }
    const obsHtml = obsParts.length > 0 ? obsParts.join(' ') : '<span class="muted-cell">—</span>';

    return `
      <tr class="row-teaching">
        <td class="col-week col-center"><span class="week-num">${isAr ? `أ ${row.effectiveWeek}` : `S${row.effectiveWeek}`}</span></td>
        <td class="col-date">${esc(rangeStr)}</td>
        <td class="col-lessons">${lessonsHtml}</td>
        <td class="col-events">${eventsHtml}</td>
        <td class="col-obs">${obsHtml}</td>
      </tr>
    `;
  }).join('');

  return `
    <section class="sem-section">
      <div class="sem-bar">
        <div class="sem-bar-title">
          <span class="sem-pill">${semPlan.semester}</span>
          <span>${esc(semTitle)}</span>
        </div>
        <div class="sem-bar-meta">
          ${esc(formatFullDate(semPlan.startDate, lang))} ${arrow} ${esc(formatFullDate(semPlan.endDate, lang))}
          &nbsp;·&nbsp; ${semPlan.effectiveWeeks} ${isAr ? 'أسبوعاً فعلياً' : 'sem. effectives'}
          &nbsp;·&nbsp; ${semPlan.totalHours} ${isAr ? 'ساعة' : 'h'}
          &nbsp;·&nbsp; ${semPlan.exams.length} ${isAr ? 'فروض' : 'DS'}
        </div>
      </div>

      <table class="official-table">
        <thead>
          <tr>
            <th style="width:7%;text-align:center;">${isAr ? 'الأسبوع' : 'Sem.'}</th>
            <th style="width:15%;">${isAr ? 'الفترة الزمنية' : 'Dates'}</th>
            <th style="width:39%;">${isAr ? 'الدروس والفقرات المقررة (الغلاف الساعي)' : 'Chapitres / Leçons (Volume horaire)'}</th>
            <th style="width:22%;">${isAr ? 'محطات المراقبة المستمرة' : 'Évaluations (DM / DS)'}</th>
            <th style="width:17%;">${isAr ? 'ملاحظات / عطل جزئية' : 'Observations / Fériés'}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </section>
  `;
}

function renderExamsPlanSection(plan, { lang, semesterFilter }) {
  const isAr = lang === 'ar';
  const semesters = semesterFilter === 'S1'
    ? [plan.semesters.S1]
    : semesterFilter === 'S2'
    ? [plan.semesters.S2]
    : [plan.semesters.S1, plan.semesters.S2];

  const blocksHtml = semesters.map((semPlan) => {
    const semTitle = semPlan.semester === 'S1'
      ? (isAr ? 'مخطط فروض الأسدوس الأول (S1)' : 'Plan des Devoirs — Semestre 1 (S1)')
      : (isAr ? 'مخطط فروض الأسدوس الثاني (S2)' : 'Plan des Devoirs — Semestre 2 (S2)');

    const rowsHtml = semPlan.exams.map((ex) => {
      const dmGiveText = ex.dmGiveRow
        ? `${isAr ? `أ${ex.dmGiveWeek}` : `S${ex.dmGiveWeek}`} (${formatWeekRange(ex.dmGiveRow.startDate, ex.dmGiveRow.endDate, lang)})`
        : `${isAr ? `الأسبوع ${ex.dmGiveWeek}` : `Sem. ${ex.dmGiveWeek}`}`;
      const dmCorrText = ex.dmCorrectRow
        ? `${isAr ? `أ${ex.dmCorrectWeek}` : `S${ex.dmCorrectWeek}`} (${formatWeekRange(ex.dmCorrectRow.startDate, ex.dmCorrectRow.endDate, lang)})`
        : `${isAr ? `الأسبوع ${ex.dmCorrectWeek}` : `Sem. ${ex.dmCorrectWeek}`}`;
      const dsDateText = ex.dsRow
        ? `${isAr ? `أ${ex.dsWeek}` : `S${ex.dsWeek}`} (${formatWeekRange(ex.dsRow.startDate, ex.dsRow.endDate, lang)})`
        : `${isAr ? `الأسبوع ${ex.dsWeek}` : `Sem. ${ex.dsWeek}`}`;
      const dsCorrText = ex.dsCorrectRow
        ? `${isAr ? `أ${ex.dsCorrectWeek}` : `S${ex.dsCorrectWeek}`} (${formatWeekRange(ex.dsCorrectRow.startDate, ex.dsCorrectRow.endDate, lang)})`
        : `${isAr ? `الأسبوع ${ex.dsCorrectWeek}` : `Sem. ${ex.dsCorrectWeek}`}`;

      const compsHtml = ex.breakdown.items.map((item) => `
        <div class="comp-row">
          <div class="comp-title">${esc(isAr ? item.titleAr : item.titleFr)}</div>
          <div class="comp-bar-wrap">
            <div class="comp-bar" style="width:${Math.min(100, item.normalizedPercent)}%;"></div>
          </div>
          <div class="comp-pct">${item.normalizedPercent}%</div>
          <div class="comp-pts">${esc(formatPointsValue(item.points, lang))}</div>
        </div>
      `).join('');

      const noteHtml = ex.breakdown.hasMemoTypo && (ex.memoTypoNoteAr || ex.memoTypoNoteFr)
        ? `<div class="memo-note">ⓘ ${esc(isAr ? ex.memoTypoNoteAr : ex.memoTypoNoteFr)}</div>`
        : '';

      return `
        <tr>
          <td class="col-center exam-id-cell">
            <div class="exam-badge">${isAr ? `الفرض ${ex.num}` : `DS n°${ex.num}`}</div>
            <div class="exam-dur">${ex.durationHours} ${isAr ? 'ساعات' : 'h'}</div>
            <div class="exam-total">20 / 20</div>
          </td>
          <td class="exam-dates-cell">
            <div class="date-item"><span class="date-tag tag-dm">${isAr ? 'منزلي (تسليم):' : 'DM remis :'}</span> ${esc(dmGiveText)}</div>
            <div class="date-item"><span class="date-tag tag-dm">${isAr ? 'منزلي (تصحيح):' : 'DM corrigé :'}</span> ${esc(dmCorrText)}</div>
            <div class="date-item"><span class="date-tag tag-ds">${isAr ? 'محروس (إنجاز):' : 'DS passé :'}</span> <span class="ds-date-strong">${esc(dsDateText)}</span></div>
            <div class="date-item"><span class="date-tag tag-ds">${isAr ? 'محروس (تصحيح):' : 'DS corrigé :'}</span> ${esc(dsCorrText)}</div>
          </td>
          <td class="exam-comp-cell">
            ${compsHtml}
            ${noteHtml}
          </td>
        </tr>
      `;
    }).join('');

    return `
      <section class="sem-section">
        <div class="sem-bar">
          <div class="sem-bar-title">
            <span class="sem-pill">${semPlan.semester}</span>
            <span>${esc(semTitle)}</span>
          </div>
          <div class="sem-bar-meta">
            ${semPlan.exams.length} ${isAr ? 'فروض محروسة + فروض منزلية' : 'DS + DM'}
            &nbsp;·&nbsp; ${isAr ? 'المدة:' : 'Durée :'} ${plan.track.examDurationHours} ${isAr ? 'س' : 'h'}
          </div>
        </div>
        <table class="official-table exam-table">
          <thead>
            <tr>
              <th style="width:14%;text-align:center;">${isAr ? 'الفرض والمدة' : 'Devoir & Durée'}</th>
              <th style="width:31%;">${isAr ? 'الجدولة الزمنية (تسليم / إنجاز / تصحيح)' : 'Calendrier (Remise / Passation / Correction)'}</th>
              <th style="width:55%;">${isAr ? 'مكونات الفرض • نسبة الأهمية (%) • عدد النقط (/20)' : 'Composantes • Pondération (%) • Barème (/20)'}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </section>
    `;
  }).join('');

  const sp = plan.skillProfile;
  const guidelinesHtml = `
    <div class="guidelines-box">
      <div class="guidelines-title">
        ${isAr
          ? `التوجيهات البيداغوجية والمستويات المهارية — المذكرة الوزارية رقم ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateAr})`
          : `Orientations Pédagogiques & Niveaux de Maîtrise — Note Ministérielle N° ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateFr})`}
      </div>
      <div class="guidelines-grid">
        <div class="guide-card">
          <div class="guide-head">${isAr ? 'توزيع المستويات المهارية للفرض المحروس:' : 'Répartition par niveaux de maîtrise (DS) :'}</div>
          <p>${esc(isAr ? sp.ruleAr : sp.ruleFr)}</p>
          <div class="skill-chips">
            <span class="skill-chip s1">${isAr ? `المستوى 1 (تطبيق مباشر): ~${sp.n1}%` : `Niveau 1 : ~${sp.n1}%`}</span>
            <span class="skill-chip s2">${isAr ? `المستوى 2 (تطبيق مركب): ~${sp.n2}%` : `Niveau 2 : ~${sp.n2}%`}</span>
            ${sp.n3 > 0 ? `<span class="skill-chip s3">${isAr ? `المستوى 3 (حل المسائل): ~${sp.n3}%` : `Niveau 3 : ~${sp.n3}%`}</span>` : ''}
          </div>
        </div>
        <div class="guide-card">
          <div class="guide-head">${isAr ? 'ضوابط الفروض المنزلية وتغطية المقرر:' : 'Règles des DM & couverture du programme :'}</div>
          <p>• ${esc(isAr ? MEMO_142_METADATA.homeworkRules.ar : MEMO_142_METADATA.homeworkRules.fr)}</p>
          <p>• ${esc(isAr ? MEMO_142_METADATA.coverageRule.ar : MEMO_142_METADATA.coverageRule.fr)}</p>
        </div>
      </div>
    </div>
  `;

  return `${blocksHtml}${guidelinesHtml}`;
}

function renderHolidaysCalendarSection(plan, lang) {
  const isAr = lang === 'ar';
  const catLabels = {
    inter_trimester: isAr ? 'عطلة بينية' : 'Inter-trimestrielle',
    mid_year: isAr ? 'منتصف السنة' : 'Mi-année',
    national: isAr ? 'عيد وطني' : 'Fête nationale',
    religious: isAr ? 'عيد ديني' : 'Fête religieuse',
  };

  const rowsHtml = plan.holidays.map((h, i) => {
    const start = new Date(`${h.startDate}T00:00:00Z`);
    const end = new Date(`${h.endDate}T00:00:00Z`);
    const days = Math.max(1, Math.round((end - start) / 86400000) + 1);
    return `
      <tr>
        <td class="col-center">${i + 1}</td>
        <td><span class="hol-table-name">${esc(cleanHolidayLabel(h, lang))}</span></td>
        <td class="col-center"><span class="cat-badge cat-${esc(h.category)}">${esc(catLabels[h.category] || '')}</span></td>
        <td class="col-center">${esc(formatFullDate(h.startDate, lang))}</td>
        <td class="col-center">${esc(formatFullDate(h.endDate, lang))}</td>
        <td class="col-center"><span class="hol-days">${days} ${isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : (days > 1 ? 'jours' : 'jour')}</span></td>
      </tr>
    `;
  }).join('');

  return `
    <section class="sem-section">
      <div class="sem-bar">
        <div class="sem-bar-title">
          <span class="sem-pill">${esc(plan.academicYear)}</span>
          <span>${isAr ? 'لائحة العطل المدرسية الرسمية المعتمدة في التوزيع السنوي' : 'Calendrier des Vacances Scolaires Officielles'}</span>
        </div>
        <div class="sem-bar-meta">
          ${plan.holidays.length} ${isAr ? 'عطلة' : 'périodes'} &nbsp;·&nbsp; ${plan.summary.totalHolidayDays} ${isAr ? 'يوماً' : 'jours'}
        </div>
      </div>
      <table class="official-table">
        <thead>
          <tr>
            <th style="width:6%;text-align:center;">#</th>
            <th style="width:36%;">${isAr ? 'المناسبة / العطلة' : 'Intitulé de la vacance / fête'}</th>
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

function renderSignaturesFooter(lang) {
  const isAr = lang === 'ar';
  return `
    <footer class="signatures-block">
      <div class="sig-box">
        <div class="sig-title">${isAr ? 'توقيع الأستاذ(ة)' : 'Signature du Professeur'}</div>
        <div class="sig-space"></div>
      </div>
      <div class="sig-box">
        <div class="sig-title">${isAr ? 'تأشيرة السيد(ة) مدير(ة) المؤسسة' : 'Visa du Directeur de l’Établissement'}</div>
        <div class="sig-space"></div>
      </div>
      <div class="sig-box">
        <div class="sig-title">${isAr ? 'تأشيرة السيد(ة) المفتش(ة) التربوي(ة)' : 'Visa de l’Inspecteur Pédagogique'}</div>
        <div class="sig-space"></div>
      </div>
    </footer>
  `;
}

/**
 * Executive Sticky Top Print Toolbar (shown on screen only, hidden cleanly when printing)
 */
function renderPrintToolbar(safeFileName, { lang, orientation }) {
  const isAr = lang === 'ar';
  const isLand = orientation === 'landscape';

  return `
    <div class="print-toolbar no-print" dir="${isAr ? 'rtl' : 'ltr'}">
      <div class="tb-inner">
        <div class="tb-file">
          <span class="tb-dot"></span>
          <span class="tb-filename" title="${esc(safeFileName)}">${esc(safeFileName)}.pdf</span>
          <button type="button" class="tb-btn tb-btn--ghost" id="btn-copy-name">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            <span id="lbl-copy-name">${isAr ? 'نسخ الاسم' : 'Copier nom'}</span>
          </button>
        </div>

        <div class="tb-actions">
          <button type="button" class="tb-btn" id="btn-toggle-orient">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/></svg>
            <span id="lbl-orient">${isLand ? (isAr ? 'A4 أفقي' : 'A4 Paysage') : (isAr ? 'A4 عمودي' : 'A4 Portrait')}</span>
          </button>

          <button type="button" class="tb-btn" id="btn-toggle-eco">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>
            <span id="lbl-eco">${isAr ? 'اقتصادي للحبر' : 'Mode Éco-Encre'}</span>
          </button>

          <button type="button" class="tb-btn" id="btn-toggle-compact">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            <span id="lbl-compact">${isAr ? 'وضع مضغوط' : 'Compact A4'}</span>
          </button>

          <button type="button" class="tb-btn tb-btn--primary" id="btn-do-print">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
            <span>${isAr ? 'طباعة / حفظ PDF' : 'Imprimer / PDF'}</span>
          </button>

          <button type="button" class="tb-btn tb-btn--close" id="btn-close-win" title="${isAr ? 'إغلاق' : 'Fermer'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;
}

export function buildAnnualPlanningHTML(plan, options = {}) {
  const {
    docType = 'full', // 'annual' | 'exams' | 'full'
    lang = 'ar',      // 'ar' | 'fr'
    orientation = 'portrait', // 'portrait' | 'landscape'
    semesterFilter = 'all',   // 'all' | 'S1' | 'S2'
  } = options;

  const isAr = lang === 'ar';
  const profile = getInstitutionProfile({ academicYear: plan.academicYear });
  const dateStr = new Date().toLocaleDateString(isAr ? 'ar-MA' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const semestersToRender = semesterFilter === 'S1'
    ? [plan.semesters.S1]
    : semesterFilter === 'S2'
    ? [plan.semesters.S2]
    : [plan.semesters.S1, plan.semesters.S2];

  let bodyContent;

  if (docType === 'annual') {
    bodyContent = semestersToRender.map((s, idx) =>
      `${idx > 0 ? '<div class="page-break"></div>' : ''}${renderSemesterAnnualTable(s, lang)}`
    ).join('');
  } else if (docType === 'exams') {
    bodyContent = renderExamsPlanSection(plan, { lang, semesterFilter });
  } else {
    const annualPart = semestersToRender.map((s, idx) =>
      `${idx > 0 ? '<div class="page-break"></div>' : ''}${renderSemesterAnnualTable(s, lang)}`
    ).join('');
    const examsPart = `
      <div class="page-break"></div>
      <div class="subpage-title">
        <span>${isAr ? 'القسم الثاني: مخطط الفروض وسلم التنقيط لكل درس (/20) — المذكرة 142-08' : 'PARTIE II : PLAN DES DEVOIRS & BARÈME OFFICIEL (/20) — NOTE 142-08'}</span>
      </div>
      ${renderExamsPlanSection(plan, { lang, semesterFilter })}
    `;
    const holidaysPart = `
      <div class="page-break"></div>
      <div class="subpage-title">
        <span>${isAr ? 'القسم الثالث: لائحة العطل المدرسية الرسمية للسنة الدراسية ' + plan.academicYear : 'PARTIE III : CALENDRIER DES VACANCES SCOLAIRES ' + plan.academicYear}</span>
      </div>
      ${renderHolidaysCalendarSection(plan, lang)}
    `;
    bodyContent = `${annualPart}${examsPart}${holidaysPart}`;
  }

  const docTitleMap = {
    annual: isAr ? `التوزيع_السنوي_${plan.track.code}_${plan.academicYear}` : `Repartition_Annuelle_${plan.track.code}_${plan.academicYear}`,
    exams: isAr ? `مخطط_الفروض_${plan.track.code}_${plan.academicYear}` : `Plan_Devoirs_${plan.track.code}_${plan.academicYear}`,
    full: isAr ? `ملف_التخطيط_السنوي_${plan.track.code}_${plan.academicYear}` : `Dossier_Planification_${plan.track.code}_${plan.academicYear}`,
  };
  const safeFileName = (docTitleMap[docType] || docTitleMap.full).replace(/[\s/·]+/g, '_');

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      color: #0f172a;
      font-family: ${isAr ? "'Cairo', 'Segoe UI', Tahoma, sans-serif" : "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif"};
      font-size: ${orientation === 'landscape' ? '9.1pt' : '8.7pt'};
      line-height: 1.44;
      font-variant-numeric: tabular-nums;
      -webkit-font-smoothing: antialiased;
      direction: ${isAr ? 'rtl' : 'ltr'};
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    /* ── Studio Screen Preview Desk ── */
    @media screen {
      body {
        background: #eef2f6;
        padding-bottom: 42px;
      }
      .page-shell {
        width: 100%;
        max-width: ${orientation === 'landscape' ? '297mm' : '210mm'};
        margin: 22px auto 0;
        background: #ffffff;
        padding: 13mm 14mm 15mm;
        border-radius: 8px;
        border: 1px solid #dbe2ea;
        box-shadow: 0 12px 34px rgba(15, 23, 42, 0.08), 0 2px 6px rgba(15, 23, 42, 0.04);
        transition: max-width 0.2s ease;
      }
      body.orient-landscape .page-shell { max-width: 297mm; }
      body.orient-portrait .page-shell { max-width: 210mm; }
    }

    /* ── Executive Sticky Print Toolbar ── */
    .print-toolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid #dbe2ea;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
      font-family: ${isAr ? "'Cairo', sans-serif" : "'Inter', sans-serif"};
    }
    .tb-inner {
      max-width: 1180px;
      margin: 0 auto;
      padding: 9px 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .tb-file {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .tb-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #4f46e5;
      flex-shrink: 0;
    }
    .tb-filename {
      font-size: 12.5px;
      font-weight: 600;
      color: #1e293b;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tb-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 7px;
    }
    .tb-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6.5px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-family: inherit;
      font-size: 12.2px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .tb-btn:hover {
      border-color: #6366f1;
      color: #312e81;
      background: #f8fafc;
    }
    .tb-btn.is-active {
      background: #eef2ff;
      border-color: #6366f1;
      color: #3730a3;
    }
    .tb-btn--ghost {
      padding: 4.5px 9px;
      font-size: 11.5px;
      color: #475569;
      background: #f8fafc;
    }
    .tb-btn--primary {
      background: linear-gradient(135deg, #0f172a 0%, #312e81 100%);
      border-color: transparent;
      color: #ffffff;
      padding: 7px 15px;
      box-shadow: 0 3px 10px rgba(30, 41, 59, 0.22);
    }
    .tb-btn--primary:hover {
      background: linear-gradient(135deg, #1e293b 0%, #3730a3 100%);
      color: #ffffff;
      transform: translateY(-1px);
    }
    .tb-btn--close {
      padding: 6.5px 8px;
      color: #64748b;
    }
    .tb-btn--close:hover {
      border-color: #fda4af;
      color: #be123c;
      background: #fff1f2;
    }

    /* ── Ministerial Header ── */
    .official-header {
      margin-bottom: 13px;
      border: 1px solid #cbd5e1;
      border-top: 3px solid #1e293b;
      border-radius: 9px;
      overflow: hidden;
      background: #ffffff;
    }
    .hdr-top {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 12px;
      padding: 10px 15px 9px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
    }
    .hdr-col { font-size: 7.9pt; line-height: 1.44; }
    .hdr-col--end { text-align: ${isAr ? 'left' : 'right'}; }
    .hdr-kingdom { font-weight: 600; color: #0f172a; font-size: 8.6pt; }
    .hdr-ministry { font-weight: 500; color: #334155; font-size: 7.9pt; }
    .hdr-sub { color: #64748b; font-size: 7.5pt; font-weight: 400; }
    .hdr-school { font-weight: 600; color: #0f172a; font-size: 8.5pt; margin-bottom: 2px; }
    .hdr-meta-line { color: #334155; font-size: 7.6pt; font-weight: 400; }
    .meta-k { font-weight: 600; color: #1e293b; }
    .hdr-emblem { text-align: center; padding: 0 8px; }
    .hdr-code {
      display: inline-block;
      font-size: 7.1pt;
      font-weight: 600;
      color: #312e81;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      padding: 1.5px 9px;
      border-radius: 999px;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }

    .hdr-banner {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 58%, #312e81 100%);
      color: #ffffff;
      text-align: center;
      padding: 10px 16px 11px;
      border-bottom: 2px solid #b8862d;
    }
    .hdr-badge {
      display: inline-block;
      font-size: 6.9pt;
      font-weight: 600;
      letter-spacing: 0.06em;
      background: rgba(255, 255, 255, 0.11);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #fde68a;
      padding: 1.5px 10px;
      border-radius: 999px;
      margin-bottom: 4px;
    }
    .hdr-title {
      margin: 0;
      font-family: ${isAr ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', sans-serif"};
      font-size: 12.6pt;
      font-weight: 700;
      letter-spacing: ${isAr ? '0' : '-0.015em'};
      line-height: 1.3;
    }
    .hdr-subtitle {
      font-size: 8pt;
      color: #cbd5e1;
      margin-top: 3px;
      font-weight: 400;
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      background: #f8fafc;
    }
    .kpi-box {
      padding: 6.5px 8px;
      text-align: center;
      border-${isAr ? 'left' : 'right'}: 1px solid #e2e8f0;
    }
    .kpi-box:last-child { border-${isAr ? 'left' : 'right'}: none; }
    .kpi-label { display: block; font-size: 6.9pt; color: #64748b; font-weight: 500; }
    .kpi-val { display: block; font-size: 8.2pt; color: #0f172a; font-weight: 600; margin-top: 1px; }

    /* ── Semester Section & Table ── */
    .sem-section { margin-bottom: 14px; }
    .sem-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: #f8fafc;
      border: 1px solid #dce3ec;
      border-${isAr ? 'right' : 'left'}: 3.5px solid #312e81;
      border-radius: 7px;
      padding: 6px 11px;
      margin-bottom: 7px;
    }
    .sem-bar-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: ${isAr ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', sans-serif"};
      font-weight: 600;
      font-size: 9.3pt;
      color: #0f172a;
    }
    .sem-pill {
      display: inline-block;
      background: #312e81;
      color: #ffffff;
      font-size: 7.1pt;
      font-weight: 600;
      padding: 1.5px 8px;
      border-radius: 999px;
      letter-spacing: 0.03em;
    }
    .sem-bar-meta {
      font-size: 7.5pt;
      font-weight: 500;
      color: #475569;
    }

    .subpage-title {
      background: #1e293b;
      color: #ffffff;
      font-family: ${isAr ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', sans-serif"};
      font-weight: 600;
      font-size: 9.4pt;
      padding: 7px 12px;
      border-radius: 7px;
      border-bottom: 2px solid #b8862d;
      margin-bottom: 10px;
      text-align: center;
    }

    .official-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      font-size: 7.9pt;
    }
    .official-table thead { display: table-header-group; }
    .official-table tr { break-inside: avoid; page-break-inside: avoid; }
    .official-table th {
      background: #1e293b;
      color: #f8fafc;
      font-weight: 600;
      padding: 6.5px 7.5px;
      border: 1px solid #334155;
      text-align: ${isAr ? 'right' : 'left'};
      font-size: 7.5pt;
      letter-spacing: 0.01em;
    }
    .official-table td {
      padding: 5.5px 7.5px;
      border: 1px solid #e2e8f0;
      vertical-align: middle;
    }
    .row-teaching:nth-child(even) { background: #fafbfd; }
    .col-center { text-align: center !important; }
    .col-date { font-weight: 500; color: #334155; white-space: nowrap; font-size: 7.7pt; }
    .week-num {
      display: inline-block;
      min-width: 28px;
      padding: 2px 6px;
      border-radius: 5px;
      background: #eef2ff;
      color: #3730a3;
      font-weight: 600;
      font-size: 7.4pt;
    }

    .row-holiday {
      background: #fffbeb !important;
    }
    .row-holiday td {
      border-color: #fde68a;
      color: #92400e;
      padding: 5.5px 8px;
    }
    .hol-icon { color: #b45309; font-weight: 600; font-size: 9pt; }
    .col-hol-banner { font-size: 7.9pt; }
    .hol-tag {
      display: inline-block;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      font-size: 6.8pt;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 999px;
      margin-${isAr ? 'left' : 'right'}: 6px;
    }
    .hol-name { font-weight: 600; color: #78350f; }

    /* ── Chapter Start vs Continuation Styling ── */
    .lesson-line {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 2.5px;
    }
    .lesson-line:last-child { margin-bottom: 0; }
    .ch-chip {
      font-size: 6.7pt;
      font-weight: 600;
      color: #3730a3;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      padding: 0.5px 5px;
      border-radius: 4px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .lesson-name { font-weight: 600; color: #0f172a; flex: 1; }
    .lesson-hrs {
      font-size: 6.9pt;
      font-weight: 600;
      color: #475569;
      background: #f1f5f9;
      border: 1px solid #dbe2ea;
      padding: 0.5px 5.5px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .lesson-line--cont { opacity: 0.88; }
    .cont-arrow { color: #94a3b8; font-size: 8.5pt; flex-shrink: 0; }
    .lesson-name--cont { font-weight: 400; color: #475569; }
    .cont-tag {
      font-size: 6.6pt;
      font-weight: 500;
      color: #94a3b8;
      font-style: italic;
      white-space: nowrap;
    }

    .ev-pill {
      display: inline-block;
      font-size: 7pt;
      font-weight: 600;
      padding: 2px 6.5px;
      border-radius: 5px;
      margin: 1px 0;
      border: 1px solid transparent;
    }
    .ev-ds { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
    .ev-ds-corr { background: #f0fdfa; color: #0f766e; border-color: #99f6e4; }
    .ev-dm { background: #eef2ff; color: #3730a3; border-color: #c7d2fe; }
    .ev-dm-corr { background: #f5f3ff; color: #6d28d9; border-color: #ddd6fe; }

    .mini-hol {
      display: inline-block;
      font-size: 7pt;
      font-weight: 500;
      color: #92400e;
      background: #fffbeb;
      border: 1px solid #fde68a;
      padding: 2px 6px;
      border-radius: 5px;
      margin: 1px 0;
      line-height: 1.35;
    }
    .mini-hol-date { font-weight: 600; color: #b45309; }
    .muted-cell { color: #94a3b8; font-size: 7.4pt; }

    /* ── Exam Plan Table ── */
    .exam-id-cell { background: #f8fafc; }
    .exam-badge {
      display: inline-block;
      background: #1e293b;
      color: #ffffff;
      font-weight: 600;
      font-size: 8pt;
      padding: 2.5px 9px;
      border-radius: 6px;
      margin-bottom: 3px;
    }
    .exam-dur { font-size: 7.5pt; font-weight: 500; color: #475569; }
    .exam-total {
      margin-top: 3px;
      font-size: 7.2pt;
      font-weight: 600;
      color: #0f766e;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      border-radius: 999px;
      display: inline-block;
      padding: 1px 7px;
    }
    .date-item { font-size: 7.5pt; margin-bottom: 3px; color: #334155; }
    .date-item:last-child { margin-bottom: 0; }
    .date-tag { font-weight: 600; }
    .ds-date-strong { font-weight: 600; color: #0f172a; }
    .tag-dm { color: #4338ca; }
    .tag-ds { color: #9f1239; }

    .comp-row {
      display: grid;
      grid-template-columns: 1fr 68px 38px 52px;
      align-items: center;
      gap: 6px;
      padding: 4px 0;
      border-bottom: 1px dashed #e2e8f0;
    }
    .comp-row:last-of-type { border-bottom: none; }
    .comp-title { font-weight: 500; color: #0f172a; font-size: 7.8pt; }
    .comp-bar-wrap {
      height: 5.5px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }
    .comp-bar {
      height: 100%;
      background: linear-gradient(90deg, #312e81, #4f46e5);
      border-radius: 999px;
    }
    .comp-pct { font-size: 7.5pt; font-weight: 500; color: #475569; text-align: center; }
    .comp-pts {
      font-size: 7.7pt;
      font-weight: 600;
      color: #3730a3;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-radius: 5px;
      text-align: center;
      padding: 1px 4px;
    }
    .memo-note {
      margin-top: 5px;
      font-size: 7pt;
      color: #92400e;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 5px;
      padding: 3px 6px;
    }

    /* ── Guidelines Box ── */
    .guidelines-box {
      border: 1px solid #dce3ec;
      border-radius: 8px;
      background: #f8fafc;
      padding: 9px 11px;
      margin-top: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .guidelines-title {
      font-weight: 600;
      font-size: 8.3pt;
      color: #0f172a;
      margin-bottom: 6px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
    }
    .guidelines-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .guide-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 7px 9px;
      font-size: 7.5pt;
    }
    .guide-head { font-weight: 600; color: #0f172a; }
    .guide-card p { margin: 3px 0 0; color: #475569; }
    .skill-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
    .skill-chip {
      font-size: 6.9pt;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 4px;
    }
    .skill-chip.s1 { background: #f0fdfa; color: #0f766e; }
    .skill-chip.s2 { background: #eef2ff; color: #3730a3; }
    .skill-chip.s3 { background: #fff1f2; color: #9f1239; }

    /* ── Category Badges for Holidays ── */
    .hol-table-name { font-weight: 600; color: #0f172a; }
    .hol-days { font-weight: 600; color: #334155; }
    .cat-badge {
      display: inline-block;
      font-size: 6.9pt;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
    }
    .cat-inter_trimester { background: #fffbeb; color: #92400e; }
    .cat-mid_year { background: #eef2ff; color: #3730a3; }
    .cat-national { background: #f0fdfa; color: #0f766e; }
    .cat-religious { background: #f5f3ff; color: #6d28d9; }

    /* ── Signatures ── */
    .signatures-block {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sig-box {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 7px 10px;
      text-align: center;
      background: #ffffff;
    }
    .sig-title {
      font-size: 7.8pt;
      font-weight: 600;
      color: #1e293b;
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 4px;
    }
    .sig-space { height: 40px; }

    .page-break { page-break-before: always; break-before: page; }

    /* ── Live Eco-Ink Mode (Ink-Saver Executive B&W / Minimalist Style) ── */
    body.eco-ink .official-header { border-color: #94a3b8; border-top-color: #0f172a; }
    body.eco-ink .hdr-banner {
      background: #f8fafc !important;
      color: #0f172a !important;
      border-top: 1px solid #cbd5e1;
      border-bottom: 1.5px solid #0f172a;
    }
    body.eco-ink .hdr-badge {
      background: #ffffff;
      border-color: #94a3b8;
      color: #334155;
    }
    body.eco-ink .hdr-subtitle { color: #475569; }
    body.eco-ink .official-table th {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border-color: #94a3b8 !important;
    }
    body.eco-ink .subpage-title {
      background: #f1f5f9 !important;
      color: #0f172a !important;
      border: 1px solid #94a3b8;
    }
    body.eco-ink .sem-pill,
    body.eco-ink .exam-badge {
      background: #ffffff !important;
      color: #0f172a !important;
      border: 1px solid #475569;
    }

    /* ── Live Compact A4 Mode (Fits more rows per page) ── */
    body.compact-mode { font-size: 8pt; line-height: 1.32; }
    body.compact-mode .official-header { margin-bottom: 8px; }
    body.compact-mode .hdr-top { padding: 6px 12px; }
    body.compact-mode .hdr-banner { padding: 7px 12px; }
    body.compact-mode .hdr-title { font-size: 11.4pt; }
    body.compact-mode .kpi-box { padding: 4px 6px; }
    body.compact-mode .sem-bar { padding: 4.5px 9px; margin-bottom: 5px; }
    body.compact-mode .official-table th { padding: 4.5px 6px; }
    body.compact-mode .official-table td { padding: 3.4px 6px; }
    body.compact-mode .sig-space { height: 28px; }

    @media print {
      .no-print { display: none !important; }
      html, body { background: #ffffff !important; padding: 0 !important; }
      .page-shell {
        max-width: none !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
    }
  `;

  const interactiveScript = `
    <script id="lconq-pdf-helper-script">
      (function () {
        var fileName = ${JSON.stringify(safeFileName)};
        var isAr = ${isAr ? 'true' : 'false'};
        var currentOrient = ${JSON.stringify(orientation === 'landscape' ? 'landscape' : 'portrait')};
        var pageStyleEl = document.getElementById('dynamic-page-style');

        function applyPageRule(orient) {
          currentOrient = orient;
          document.body.classList.remove('orient-portrait', 'orient-landscape');
          document.body.classList.add('orient-' + orient);
          if (pageStyleEl) {
            pageStyleEl.textContent = '@page { size: A4 ' + orient + '; margin: 9mm 10mm 10mm 10mm; }';
          }
          var lbl = document.getElementById('lbl-orient');
          if (lbl) {
            lbl.textContent = orient === 'landscape'
              ? (isAr ? 'A4 أفقي' : 'A4 Paysage')
              : (isAr ? 'A4 عمودي' : 'A4 Portrait');
          }
        }

        function copyName(showFeedback) {
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(fileName).catch(function () {});
            }
          } catch (_) {}
          if (showFeedback) {
            var lbl = document.getElementById('lbl-copy-name');
            if (lbl) {
              var orig = lbl.textContent;
              lbl.textContent = isAr ? 'تم النسخ ✓' : 'Copié ✓';
              setTimeout(function () { lbl.textContent = orig; }, 1600);
            }
          }
        }

        applyPageRule(currentOrient);

        var btnCopy = document.getElementById('btn-copy-name');
        if (btnCopy) btnCopy.addEventListener('click', function () { copyName(true); });

        var btnOrient = document.getElementById('btn-toggle-orient');
        if (btnOrient) {
          btnOrient.addEventListener('click', function () {
            applyPageRule(currentOrient === 'portrait' ? 'landscape' : 'portrait');
          });
        }

        var btnEco = document.getElementById('btn-toggle-eco');
        if (btnEco) {
          btnEco.addEventListener('click', function () {
            var active = document.body.classList.toggle('eco-ink');
            btnEco.classList.toggle('is-active', active);
          });
        }

        var btnCompact = document.getElementById('btn-toggle-compact');
        if (btnCompact) {
          btnCompact.addEventListener('click', function () {
            var active = document.body.classList.toggle('compact-mode');
            btnCompact.classList.toggle('is-active', active);
          });
        }

        var btnPrint = document.getElementById('btn-do-print');
        if (btnPrint) {
          btnPrint.addEventListener('click', function () {
            copyName(false);
            window.print();
          });
        }

        var btnClose = document.getElementById('btn-close-win');
        if (btnClose) {
          btnClose.addEventListener('click', function () { window.close(); });
        }

        document.addEventListener('keydown', function (e) {
          if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'p') {
            copyName(false);
          }
        });
      })();
    </script>
  `;

  const html = `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'fr'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(safeFileName)}</title>
  <style id="dynamic-page-style">@page { size: A4 ${orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 9mm 10mm 10mm 10mm; }</style>
  <style>${css}</style>
</head>
<body class="orient-${orientation === 'landscape' ? 'landscape' : 'portrait'}">
  ${renderPrintToolbar(safeFileName, { lang, orientation })}
  <div class="page-shell">
    ${renderOfficialHeader(plan, profile, { lang, docType, dateStr })}
    ${bodyContent}
    ${renderSignaturesFooter(lang)}
  </div>
  ${interactiveScript}
</body>
</html>`;

  return { html, fileName: safeFileName };
}

export function openAnnualPlanningPrintWindow(plan, options = {}) {
  const { html, fileName } = buildAnnualPlanningHTML(plan, options);
  return openHtmlPrintWindow(html, { title: fileName });
}
