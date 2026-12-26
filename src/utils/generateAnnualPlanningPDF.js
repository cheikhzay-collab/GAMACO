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

const renderEmblemSvg = (ministryLogo) => {
  if (ministryLogo) {
    return `<img src="${esc(ministryLogo)}" alt="Logo" style="height:40px;width:auto;object-fit:contain;display:block;margin:0 auto 4px;" />`;
  }
  return `
    <svg width="36" height="36" viewBox="0 0 44 44" fill="none" style="display:block;margin:0 auto 4px;">
      <circle cx="22" cy="22" r="20" fill="#f8fafc" stroke="#0f2d52" stroke-width="1.6"/>
      <circle cx="22" cy="22" r="16" fill="none" stroke="#b8862d" stroke-width="0.9" stroke-dasharray="2 2"/>
      <polygon points="22,7 25.8,17.2 36.5,17.2 27.8,23.6 31.1,34 22,27.6 12.9,34 16.2,23.6 7.5,17.2 18.2,17.2" fill="#b8862d" fill-opacity="0.2" stroke="#0f2d52" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="22" cy="22" r="3" fill="#0f2d52"/>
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
        : `Calendrier des DM/DS, coefficients d’importance et répartition sur 20 — ${trackName}`,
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

  const rightBlock = isAr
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

  const leftBlock = isAr
    ? `
      <div class="hdr-col hdr-col--end">
        <div class="hdr-school">${esc(profile.school)}</div>
        <div class="hdr-meta-line"><strong>الأستاذ(ة):</strong> ${esc(profile.teacher)}</div>
        <div class="hdr-meta-line"><strong>المادة:</strong> الرياضيات (${plan.track.weeklyHours} س/أسبوع)</div>
        <div class="hdr-meta-line"><strong>السنة الدراسية:</strong> ${esc(plan.academicYear)}</div>
      </div>`
    : `
      <div class="hdr-col hdr-col--end">
        <div class="hdr-school">${esc(profile.school)}</div>
        <div class="hdr-meta-line"><strong>Professeur :</strong> ${esc(profile.teacher)}</div>
        <div class="hdr-meta-line"><strong>Matière :</strong> ${esc(profile.subject)} (${plan.track.weeklyHours}h/sem.)</div>
        <div class="hdr-meta-line"><strong>Année scolaire :</strong> ${esc(plan.academicYear)}</div>
      </div>`;

  return `
    <header class="official-header">
      <div class="hdr-top">
        ${rightBlock}
        <div class="hdr-emblem">
          ${renderEmblemSvg(profile.ministryLogo)}
          <span class="hdr-code">${esc(plan.track.code)}</span>
        </div>
        ${leftBlock}
      </div>

      <div class="hdr-banner">
        <div class="hdr-badge">${esc(meta.badge)}</div>
        <h1 class="hdr-title">${esc(meta.title)}</h1>
        <div class="hdr-subtitle">${esc(meta.subtitle)}</div>
      </div>

      <div class="kpi-strip">
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'المستوى / المسلك' : 'Niveau / Filière'}</span>
          <strong class="kpi-val">${esc(isAr ? plan.track.shortAr : plan.track.shortFr)}</strong>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الغلاف السنوي' : 'Enveloppe annuelle'}</span>
          <strong class="kpi-val">${plan.summary.totalHours} ${isAr ? 'ساعة' : 'h'} (${plan.track.weeklyHours}${isAr ? 'س/أسبوع' : 'h/sem'})</strong>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الأسابيع الفعلية' : 'Semaines effectives'}</span>
          <strong class="kpi-val">${plan.summary.totalEffectiveWeeks} ${isAr ? 'أسبوعاً' : 'semaines'}</strong>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'الفروض المحروسة' : 'Devoirs Surveillés'}</span>
          <strong class="kpi-val">${plan.summary.totalExams} ${isAr ? `فروض (${plan.track.examDurationHours} س)` : `DS (${plan.track.examDurationHours}h)`}</strong>
        </div>
        <div class="kpi-box">
          <span class="kpi-label">${isAr ? 'تاريخ الإصدار' : 'Édité le'}</span>
          <strong class="kpi-val">${esc(dateStr)}</strong>
        </div>
      </div>
    </header>
  `;
}

function renderSemesterAnnualTable(semPlan, lang) {
  const isAr = lang === 'ar';
  const semTitle = semPlan.semester === 'S1'
    ? (isAr ? 'الأسدوس الأول (الدورة الأولى)' : 'Semestre 1 (S1)')
    : (isAr ? 'الأسدوس الثاني (الدورة الثانية)' : 'Semestre 2 (S2)');

  const rowsHtml = semPlan.rows.map((row) => {
    const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);

    if (row.type === 'holiday') {
      const holLabels = row.holidays.map((h) => (isAr ? h.labelAr : h.labelFr)).join(' • ');
      return `
        <tr class="row-holiday">
          <td class="col-week col-center"><span class="hol-icon">✦</span></td>
          <td class="col-date">${esc(rangeStr)}</td>
          <td colspan="3" class="col-hol-banner">
            <span class="hol-tag">${isAr ? 'عطلة مدرسية رسمية' : 'VACANCES SCOLAIRES'}</span>
            <strong>${esc(holLabels)}</strong>
          </td>
        </tr>
      `;
    }

    const lessonsHtml = row.lessons.length > 0
      ? row.lessons.map((l) => `
          <div class="lesson-line">
            <span class="lesson-dot"></span>
            <span class="lesson-name">${esc(isAr ? l.titleAr : l.titleFr)}</span>
            <span class="lesson-hrs">${l.hours}${isAr ? 'س' : 'h'}</span>
          </div>
        `).join('')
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
        obsParts.push(`<span class="mini-hol">${esc(isAr ? h.labelAr : h.labelFr)} (${esc(formatShortDate(h.startDate, lang))})</span>`);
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
          ${esc(formatFullDate(semPlan.startDate, lang))} ← ${esc(formatFullDate(semPlan.endDate, lang))}
          &nbsp;|&nbsp; ${semPlan.effectiveWeeks} ${isAr ? 'أسبوعاً فعلياً' : 'sem. effectives'}
          &nbsp;|&nbsp; ${semPlan.totalHours} ${isAr ? 'ساعة' : 'h'}
          &nbsp;|&nbsp; ${semPlan.exams.length} ${isAr ? 'فروض' : 'DS'}
        </div>
      </div>

      <table class="official-table">
        <thead>
          <tr>
            <th style="width:7%;">${isAr ? 'الأسبوع' : 'Sem.'}</th>
            <th style="width:16%;">${isAr ? 'الفترة الزمنية' : 'Dates'}</th>
            <th style="width:37%;">${isAr ? 'الدروس والفقرات المقررة (الغلاف الساعي)' : 'Chapitres / Leçons (Volume horaire)'}</th>
            <th style="width:24%;">${isAr ? 'محطات المراقبة المستمرة (DM / DS)' : 'Évaluations (DM / DS)'}</th>
            <th style="width:16%;">${isAr ? 'ملاحظات / عطل جزئية' : 'Observations / Jours fériés'}</th>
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
            <div class="date-item"><span class="date-tag tag-ds">${isAr ? 'محروس (إنجاز):' : 'DS passé :'}</span> <strong>${esc(dsDateText)}</strong></div>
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
            &nbsp;|&nbsp; ${isAr ? 'المدة:' : 'Durée :'} ${plan.track.examDurationHours} ${isAr ? 'س' : 'h'}
          </div>
        </div>
        <table class="official-table exam-table">
          <thead>
            <tr>
              <th style="width:14%;">${isAr ? 'الفرض والمدة' : 'Devoir & Durée'}</th>
              <th style="width:30%;">${isAr ? 'الجدولة الزمنية (تسليم / إنجاز / تصحيح)' : 'Calendrier (Remise / Passation / Correction)'}</th>
              <th style="width:56%;">${isAr ? 'مكونات الفرض • نسبة الأهمية (%) • عدد النقط (/20)' : 'Composantes • Pondération (%) • Barème (/20)'}</th>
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
          <strong>${isAr ? 'توزيع المستويات المهارية للفرض المحروس:' : 'Répartition par niveaux de maîtrise (DS) :'}</strong>
          <p>${esc(isAr ? sp.ruleAr : sp.ruleFr)}</p>
          <div class="skill-chips">
            <span class="skill-chip s1">${isAr ? `المستوى 1 (تطبيق مباشر): ~${sp.n1}%` : `Niveau 1 (Application directe) : ~${sp.n1}%`}</span>
            <span class="skill-chip s2">${isAr ? `المستوى 2 (تطبيق مركب): ~${sp.n2}%` : `Niveau 2 (Application complexe) : ~${sp.n2}%`}</span>
            ${sp.n3 > 0 ? `<span class="skill-chip s3">${isAr ? `المستوى 3 (حل المسائل): ~${sp.n3}%` : `Niveau 3 (Résolution de problèmes) : ~${sp.n3}%`}</span>` : ''}
          </div>
        </div>
        <div class="guide-card">
          <strong>${isAr ? 'ضوابط الفروض المنزلية وتغطية المقرر:' : 'Règles des DM & couverture du programme :'}</strong>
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
        <td><strong>${esc(isAr ? h.labelAr : h.labelFr)}</strong></td>
        <td class="col-center"><span class="cat-badge cat-${esc(h.category)}">${esc(catLabels[h.category] || '')}</span></td>
        <td class="col-center">${esc(formatFullDate(h.startDate, lang))}</td>
        <td class="col-center">${esc(formatFullDate(h.endDate, lang))}</td>
        <td class="col-center"><strong>${days} ${isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : (days > 1 ? 'jours' : 'jour')}</strong></td>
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
          ${plan.holidays.length} ${isAr ? 'عطلة' : 'périodes'} &nbsp;|&nbsp; ${plan.summary.totalHolidayDays} ${isAr ? 'يوماً' : 'jours'}
        </div>
      </div>
      <table class="official-table">
        <thead>
          <tr>
            <th style="width:6%;">#</th>
            <th style="width:36%;">${isAr ? 'المناسبة / العطلة' : 'Intitulé de la vacance / fête'}</th>
            <th style="width:16%;">${isAr ? 'النوع' : 'Catégorie'}</th>
            <th style="width:16%;">${isAr ? 'من' : 'Du'}</th>
            <th style="width:16%;">${isAr ? 'إلى' : 'Au'}</th>
            <th style="width:10%;">${isAr ? 'المدة' : 'Durée'}</th>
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
    bodyContent = semestersToRender.map((s) => renderSemesterAnnualTable(s, lang)).join('');
  } else if (docType === 'exams') {
    bodyContent = renderExamsPlanSection(plan, { lang, semesterFilter });
  } else {
    // 'full' dossier: Annual Distribution -> Page Break -> Exams Plan -> Page Break -> Holidays Calendar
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
  const safeFileName = (docTitleMap[docType] || docTitleMap.full).replace(/[\s/]+/g, '_');

  const css = `
    @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');

    @page {
      size: A4 ${orientation === 'landscape' ? 'landscape' : 'portrait'};
      margin: 10mm 11mm 11mm 11mm;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: ${isAr ? "'Cairo', 'Segoe UI', Tahoma, sans-serif" : "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif"};
      font-size: ${orientation === 'landscape' ? '9.3pt' : '8.8pt'};
      line-height: 1.45;
      font-variant-numeric: tabular-nums;
      direction: ${isAr ? 'rtl' : 'ltr'};
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .page-shell {
      width: 100%;
      max-width: ${orientation === 'landscape' ? '275mm' : '190mm'};
      margin: 0 auto;
    }

    /* ── Ministerial Header ── */
    .official-header {
      margin-bottom: 12px;
      border: 1px solid #cbd5e1;
      border-top: 3px solid #1e293b;
      border-radius: 10px;
      overflow: hidden;
      background: #ffffff;
    }
    .hdr-top {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 10px;
      padding: 10px 14px 9px;
      background: #ffffff;
      border-bottom: 1px solid #e2e8f0;
    }
    .hdr-col { font-size: 8pt; line-height: 1.42; }
    .hdr-col--end { text-align: ${isAr ? 'left' : 'right'}; }
    .hdr-kingdom { font-weight: 700; color: #0f172a; font-size: 8.8pt; }
    .hdr-ministry { font-weight: 600; color: #334155; font-size: 8pt; }
    .hdr-sub { color: #64748b; font-size: 7.6pt; }
    .hdr-school { font-weight: 700; color: #0f172a; font-size: 8.6pt; margin-bottom: 2px; }
    .hdr-meta-line { color: #475569; font-size: 7.7pt; }
    .hdr-emblem { text-align: center; padding: 0 6px; }
    .hdr-code {
      display: inline-block;
      font-size: 7.2pt;
      font-weight: 600;
      color: #312e81;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      padding: 1px 8px;
      border-radius: 999px;
      letter-spacing: 0.03em;
    }

    .hdr-banner {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #312e81 100%);
      color: #ffffff;
      text-align: center;
      padding: 10px 14px;
    }
    .hdr-badge {
      display: inline-block;
      font-size: 7.1pt;
      font-weight: 600;
      letter-spacing: 0.05em;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.22);
      color: #e2e8f0;
      padding: 2px 10px;
      border-radius: 999px;
      margin-bottom: 4px;
    }
    .hdr-title {
      margin: 0;
      font-family: ${isAr ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', sans-serif"};
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: ${isAr ? '0' : '-0.02em'};
    }
    .hdr-subtitle {
      font-size: 8.2pt;
      color: #cbd5e1;
      margin-top: 2px;
      font-weight: 400;
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .kpi-box {
      padding: 6px 8px;
      text-align: center;
      border-${isAr ? 'left' : 'right'}: 1px solid #e2e8f0;
    }
    .kpi-box:last-child { border-${isAr ? 'left' : 'right'}: none; }
    .kpi-label { display: block; font-size: 7pt; color: #64748b; font-weight: 500; }
    .kpi-val { display: block; font-size: 8.3pt; color: #0f172a; font-weight: 700; margin-top: 1px; }

    /* ── Semester Section & Table ── */
    .sem-section { margin-bottom: 14px; }
    .sem-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-${isAr ? 'right' : 'left'}: 3.5px solid #312e81;
      border-radius: 7px;
      padding: 6px 10px;
      margin-bottom: 6px;
    }
    .sem-bar-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 9.4pt;
      color: #0f172a;
    }
    .sem-pill {
      display: inline-block;
      background: #312e81;
      color: #ffffff;
      font-size: 7.3pt;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
    }
    .sem-bar-meta {
      font-size: 7.6pt;
      font-weight: 500;
      color: #475569;
    }

    .subpage-title {
      background: #1e293b;
      color: #ffffff;
      font-weight: 700;
      font-size: 9.8pt;
      padding: 7px 12px;
      border-radius: 7px;
      margin-bottom: 10px;
      text-align: center;
    }

    .official-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      font-size: 8pt;
    }
    .official-table thead { display: table-header-group; }
    .official-table tr { break-inside: avoid; page-break-inside: avoid; }
    .official-table th {
      background: #1e293b;
      color: #f8fafc;
      font-weight: 600;
      padding: 6px 7px;
      border: 1px solid #334155;
      text-align: ${isAr ? 'right' : 'left'};
      font-size: 7.7pt;
    }
    .official-table td {
      padding: 5.5px 7px;
      border: 1px solid #e2e8f0;
      vertical-align: middle;
    }
    .row-teaching:nth-child(even) { background: #f8fafc; }
    .col-center { text-align: center !important; }
    .col-date { font-weight: 500; color: #334155; white-space: nowrap; font-size: 7.8pt; }
    .week-num {
      display: inline-block;
      min-width: 28px;
      padding: 2px 6px;
      border-radius: 5px;
      background: #eef2ff;
      color: #3730a3;
      font-weight: 600;
      font-size: 7.6pt;
    }

    .row-holiday {
      background: #fffbeb !important;
    }
    .row-holiday td {
      border-color: #fde68a;
      color: #92400e;
      padding: 5px 8px;
    }
    .hol-icon { color: #b45309; font-weight: 700; font-size: 9.5pt; }
    .col-hol-banner { font-size: 8pt; }
    .hol-tag {
      display: inline-block;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      font-size: 6.9pt;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 999px;
      margin-${isAr ? 'left' : 'right'}: 6px;
    }

    .lesson-line {
      display: flex;
      align-items: center;
      gap: 5px;
      margin-bottom: 2px;
    }
    .lesson-line:last-child { margin-bottom: 0; }
    .lesson-dot {
      width: 4.5px;
      height: 4.5px;
      border-radius: 50%;
      background: #4338ca;
      flex-shrink: 0;
    }
    .lesson-name { font-weight: 500; color: #0f172a; flex: 1; }
    .lesson-hrs {
      font-size: 7pt;
      font-weight: 600;
      color: #475569;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      padding: 0px 5px;
      border-radius: 4px;
      white-space: nowrap;
    }

    .ev-pill {
      display: inline-block;
      font-size: 7.1pt;
      font-weight: 600;
      padding: 2px 6px;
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
      padding: 1px 5px;
      border-radius: 4px;
      margin: 1px 0;
    }
    .muted-cell { color: #94a3b8; font-size: 7.5pt; }

    /* ── Exam Plan Table ── */
    .exam-id-cell { background: #f8fafc; }
    .exam-badge {
      display: inline-block;
      background: #1e293b;
      color: #ffffff;
      font-weight: 600;
      font-size: 8.2pt;
      padding: 3px 9px;
      border-radius: 6px;
      margin-bottom: 3px;
    }
    .exam-dur { font-size: 7.6pt; font-weight: 500; color: #475569; }
    .exam-total {
      margin-top: 3px;
      font-size: 7.4pt;
      font-weight: 600;
      color: #0f766e;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      border-radius: 999px;
      display: inline-block;
      padding: 1px 7px;
    }
    .date-item { font-size: 7.6pt; margin-bottom: 3px; color: #334155; }
    .date-item:last-child { margin-bottom: 0; }
    .date-tag { font-weight: 600; }
    .tag-dm { color: #4338ca; }
    .tag-ds { color: #9f1239; }

    .comp-row {
      display: grid;
      grid-template-columns: 1fr 70px 38px 52px;
      align-items: center;
      gap: 6px;
      padding: 4px 0;
      border-bottom: 1px dashed #e2e8f0;
    }
    .comp-row:last-of-type { border-bottom: none; }
    .comp-title { font-weight: 500; color: #0f172a; font-size: 7.9pt; }
    .comp-bar-wrap {
      height: 6px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }
    .comp-bar {
      height: 100%;
      background: linear-gradient(90deg, #312e81, #4f46e5);
      border-radius: 999px;
    }
    .comp-pct { font-size: 7.6pt; font-weight: 600; color: #475569; text-align: center; }
    .comp-pts {
      font-size: 7.8pt;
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
      font-size: 7.1pt;
      color: #92400e;
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 5px;
      padding: 3px 6px;
    }

    /* ── Guidelines Box ── */
    .guidelines-box {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      padding: 9px 11px;
      margin-top: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .guidelines-title {
      font-weight: 700;
      font-size: 8.5pt;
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
      font-size: 7.6pt;
    }
    .guide-card p { margin: 3px 0 0; color: #475569; }
    .skill-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
    .skill-chip {
      font-size: 7pt;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 4px;
    }
    .skill-chip.s1 { background: #f0fdfa; color: #0f766e; }
    .skill-chip.s2 { background: #eef2ff; color: #3730a3; }
    .skill-chip.s3 { background: #fff1f2; color: #9f1239; }

    /* ── Category Badges for Holidays ── */
    .cat-badge {
      display: inline-block;
      font-size: 7pt;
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
      border: 1px solid #94a3b8;
      border-radius: 7px;
      padding: 7px 10px;
      text-align: center;
      background: #ffffff;
    }
    .sig-title {
      font-size: 8.1pt;
      font-weight: 800;
      color: #0f2d52;
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 4px;
    }
    .sig-space { height: 42px; }

    .page-break { page-break-before: always; break-before: page; }

    @media print {
      body { background: #ffffff; }
      .page-shell { max-width: none; }
    }
  `;

  const html = `<!DOCTYPE html>
<html lang="${isAr ? 'ar' : 'fr'}" dir="${isAr ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${esc(safeFileName)}</title>
  <style>${css}</style>
</head>
<body>
  <div class="page-shell">
    ${renderOfficialHeader(plan, profile, { lang, docType, dateStr })}
    ${bodyContent}
    ${renderSignaturesFooter(lang)}
  </div>
</body>
</html>`;

  return { html, fileName: safeFileName };
}

export function openAnnualPlanningPrintWindow(plan, options = {}) {
  const { html, fileName } = buildAnnualPlanningHTML(plan, options);
  return openHtmlPrintWindow(html, { title: fileName });
}
