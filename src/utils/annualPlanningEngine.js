// src/utils/annualPlanningEngine.js
// Dynamic Moroccan Academic Calendar & Pedagogical Distribution Engine
// Automatically maps Memo 142-08 effective weeks onto real calendar weeks,
// shifting lessons, homeworks (DM), and supervised exams (DS) around official holidays.

import { getMemoTrackById, computeExamBreakdown, SKILL_PROFILES } from './moroccanEvaluationMemo142.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const AVAILABLE_ACADEMIC_YEARS = [
  '2024/2025',
  '2025/2026',
  '2026/2027',
  '2027/2028',
  '2028/2029',
];

export function getDefaultAcademicYear() {
  try {
    const saved = typeof window !== 'undefined' && window.localStorage
      ? (window.localStorage.getItem('profAcademicYear') || window.localStorage.getItem('academicYear') || '').trim()
      : '';
    if (saved && /^\d{4}[/-]\d{4}$/.test(saved)) {
      return saved.replace('-', '/');
    }
  } catch (_) {}
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return m >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

export function parseIsoDate(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const parts = iso.slice(0, 10).split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

export function toIsoDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysUtc(date, days) {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

/**
 * Snaps a UTC date to the Monday of its week (Moroccan Lycée week: Mon -> Sat).
 * If date is Sunday, advances to the next Monday.
 */
export function snapToMondayUtc(date) {
  const dow = date.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  if (dow === 0) return addDaysUtc(date, 1);
  return addDaysUtc(date, -(dow - 1));
}

const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو',
  'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر',
];

const MONTHS_FR = [
  'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
  'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.',
];

export function formatShortDate(iso, lang = 'ar') {
  const d = parseIsoDate(iso);
  if (!d) return '—';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = (lang === 'ar' ? MONTHS_AR : MONTHS_FR)[d.getUTCMonth()];
  return `${day} ${month}`;
}

export function formatFullDate(iso, lang = 'ar') {
  const d = parseIsoDate(iso);
  if (!d) return '—';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = (lang === 'ar' ? MONTHS_AR : MONTHS_FR)[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function formatWeekRange(startIso, endIso, lang = 'ar') {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e) return '—';
  const sDay = String(s.getUTCDate()).padStart(2, '0');
  const eDay = String(e.getUTCDate()).padStart(2, '0');
  const months = lang === 'ar' ? MONTHS_AR : MONTHS_FR;
  const sM = months[s.getUTCMonth()];
  const eM = months[e.getUTCMonth()];
  if (s.getUTCMonth() === e.getUTCMonth()) {
    return lang === 'ar' ? `${sDay} – ${eDay} ${eM}` : `${sDay} – ${eDay} ${eM}`;
  }
  return `${sDay} ${sM} – ${eDay} ${eM}`;
}

/**
 * Year-aware Islamic holiday approximations for Morocco (Gregorian dates shift ~11 days earlier each year)
 * Teachers can refine exact dates once official lunar sighting / ministerial decree is published.
 */
const ISLAMIC_HOLIDAYS_BY_START_YEAR = {
  2024: {
    mawlid: ['2024-09-16', '2024-09-17'],
    fitr: ['2025-03-30', '2025-04-02'],
    adha: ['2025-06-06', '2025-06-09'],
    moharram: ['2025-06-27', '2025-06-27'],
  },
  2025: {
    mawlid: ['2025-09-05', '2025-09-06'],
    fitr: ['2026-03-20', '2026-03-23'],
    adha: ['2026-05-27', '2026-05-30'],
    moharram: ['2026-06-17', '2026-06-17'],
  },
  2026: {
    mawlid: ['2026-08-26', '2026-08-27'],
    fitr: ['2027-03-10', '2027-03-13'],
    adha: ['2027-05-16', '2027-05-19'],
    moharram: ['2027-06-06', '2027-06-06'],
  },
  2027: {
    mawlid: ['2027-08-15', '2027-08-16'],
    fitr: ['2028-02-27', '2028-03-01'],
    adha: ['2028-05-05', '2028-05-08'],
    moharram: ['2028-05-25', '2028-05-25'],
  },
  2028: {
    mawlid: ['2028-08-04', '2028-08-05'],
    fitr: ['2029-02-15', '2029-02-18'],
    adha: ['2029-04-24', '2029-04-27'],
    moharram: ['2029-05-14', '2029-05-14'],
  },
};

function getMondayOfWeekNear(year, month1Based, day) {
  const base = new Date(Date.UTC(year, month1Based - 1, day));
  return snapToMondayUtc(base);
}

/**
 * Generates official Moroccan ministerial school holidays for any academic year (e.g. '2025/2026').
 * Includes inter-trimester breaks (1..4), mid-year vacation, national holidays, and Islamic holidays.
 */
export function getMoroccanAcademicHolidays(academicYear = '2025/2026') {
  const startYear = parseInt(String(academicYear).split(/[-/]/)[0], 10) || 2025;
  const nextYear = startYear + 1;

  // Compute Monday-to-Sunday 7-day official breaks aligned with Moroccan Ministry decree pattern
  const b1Start = getMondayOfWeekNear(startYear, 10, 20);
  const b2Start = getMondayOfWeekNear(startYear, 12, 8);
  const midStart = getMondayOfWeekNear(nextYear, 1, 26);
  const b3Start = getMondayOfWeekNear(nextYear, 3, 16);
  const b4Start = getMondayOfWeekNear(nextYear, 5, 4);

  const islamic = ISLAMIC_HOLIDAYS_BY_START_YEAR[startYear] || {
    mawlid: [`${startYear}-09-15`, `${startYear}-09-16`],
    fitr: [`${nextYear}-03-20`, `${nextYear}-03-23`],
    adha: [`${nextYear}-05-27`, `${nextYear}-05-30`],
    moharram: [`${nextYear}-06-17`, `${nextYear}-06-17`],
  };

  const list = [
    {
      id: `hol-mowlid-${startYear}`,
      label: 'Aïd Al Mawlid Annabaoui',
      labelAr: 'عيد المولد النبوي الشريف',
      labelFr: 'Aïd Al Mawlid Annabaoui',
      category: 'religious',
      startDate: islamic.mawlid[0],
      endDate: islamic.mawlid[1],
    },
    {
      id: `hol-bainiya-1-${startYear}`,
      label: '1ères vacances inter-trimestrielles',
      labelAr: 'العطلة البينية الأولى',
      labelFr: '1ères vacances inter-trimestrielles',
      category: 'inter_trimester',
      startDate: toIsoDate(b1Start),
      endDate: toIsoDate(addDaysUtc(b1Start, 6)),
    },
    {
      id: `hol-marche-verte-${startYear}`,
      label: 'Anniversaire de la Marche Verte',
      labelAr: 'ذكرى المسيرة الخضراء',
      labelFr: 'Anniversaire de la Marche Verte',
      category: 'national',
      startDate: `${startYear}-11-06`,
      endDate: `${startYear}-11-06`,
    },
    {
      id: `hol-independance-${startYear}`,
      label: 'Fête de l’Indépendance',
      labelAr: 'عيد الاستقلال',
      labelFr: 'Fête de l’Indépendance',
      category: 'national',
      startDate: `${startYear}-11-18`,
      endDate: `${startYear}-11-18`,
    },
    {
      id: `hol-bainiya-2-${startYear}`,
      label: '2èmes vacances inter-trimestrielles',
      labelAr: 'العطلة البينية الثانية',
      labelFr: '2èmes vacances inter-trimestrielles',
      category: 'inter_trimester',
      startDate: toIsoDate(b2Start),
      endDate: toIsoDate(addDaysUtc(b2Start, 6)),
    },
    {
      id: `hol-nouvel-an-${nextYear}`,
      label: 'Jour de l’an',
      labelAr: 'فاتح السنة الميلادية',
      labelFr: 'Nouvel An (1er Janvier)',
      category: 'national',
      startDate: `${nextYear}-01-01`,
      endDate: `${nextYear}-01-01`,
    },
    {
      id: `hol-manifeste-${nextYear}`,
      label: 'Manifeste de l’Indépendance',
      labelAr: 'ذكرى تقديم وثيقة الاستقلال',
      labelFr: 'Manifeste de l’Indépendance',
      category: 'national',
      startDate: `${nextYear}-01-11`,
      endDate: `${nextYear}-01-11`,
    },
    {
      id: `hol-yennayer-${nextYear}`,
      label: 'Nouvel An Amazigh (Yennayer)',
      labelAr: 'رأس السنة الأمازيغية (إيض يناير)',
      labelFr: 'Nouvel An Amazigh (Yennayer)',
      category: 'national',
      startDate: `${nextYear}-01-14`,
      endDate: `${nextYear}-01-14`,
    },
    {
      id: `hol-mi-semestre-${nextYear}`,
      label: 'Vacances de mi-année scolaire',
      labelAr: 'عطلة منتصف السنة الدراسية',
      labelFr: 'Vacances de mi-année scolaire',
      category: 'mid_year',
      startDate: toIsoDate(midStart),
      endDate: toIsoDate(addDaysUtc(midStart, 6)),
    },
    {
      id: `hol-bainiya-3-${nextYear}`,
      label: '3èmes vacances inter-trimestrielles',
      labelAr: 'العطلة البينية الثالثة',
      labelFr: '3èmes vacances inter-trimestrielles',
      category: 'inter_trimester',
      startDate: toIsoDate(b3Start),
      endDate: toIsoDate(addDaysUtc(b3Start, 6)),
    },
    {
      id: `hol-aid-fitr-${nextYear}`,
      label: 'Vacances de l’Aïd Al Fitr',
      labelAr: 'عطلة عيد الفطر المبارك',
      labelFr: 'Vacances de l’Aïd Al Fitr',
      category: 'religious',
      startDate: islamic.fitr[0],
      endDate: islamic.fitr[1],
    },
    {
      id: `hol-travail-${nextYear}`,
      label: 'Fête du Travail',
      labelAr: 'عيد الشغل',
      labelFr: 'Fête du Travail',
      category: 'national',
      startDate: `${nextYear}-05-01`,
      endDate: `${nextYear}-05-01`,
    },
    {
      id: `hol-bainiya-4-${nextYear}`,
      label: '4èmes vacances inter-trimestrielles',
      labelAr: 'العطلة البينية الرابعة',
      labelFr: '4èmes vacances inter-trimestrielles',
      category: 'inter_trimester',
      startDate: toIsoDate(b4Start),
      endDate: toIsoDate(addDaysUtc(b4Start, 6)),
    },
    {
      id: `hol-aid-adha-${nextYear}`,
      label: 'Vacances de l’Aïd Al Adha',
      labelAr: 'عطلة عيد الأضحى المبارك',
      labelFr: 'Vacances de l’Aïd Al Adha',
      category: 'religious',
      startDate: islamic.adha[0],
      endDate: islamic.adha[1],
    },
    {
      id: `hol-1er-moharram-${nextYear}`,
      label: '1er Moharram — Nouvel An Hégirien',
      labelAr: 'فاتح محرم — رأس السنة الهجرية',
      labelFr: '1er Moharram (Nouvel An Hégirien)',
      category: 'religious',
      startDate: islamic.moharram[0],
      endDate: islamic.moharram[1],
    },
  ];

  return list.sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
}

/**
 * Normalizes any holiday list (including those saved in schoolService) so each item has
 * labelAr, labelFr, category, startDate, endDate, and filters to the academic year window.
 */
export function normalizeHolidaysForYear(holidays = [], academicYear = '2025/2026') {
  const startYear = parseInt(String(academicYear).split(/[-/]/)[0], 10) || 2025;
  const nextYear = startYear + 1;
  const windowStart = `${startYear}-08-20`;
  const windowEnd = `${nextYear}-07-15`;

  const guessCategory = (h) => {
    if (h.category) return h.category;
    const lbl = `${h.label || ''} ${h.labelAr || ''} ${h.labelFr || ''}`.toLowerCase();
    if (lbl.includes('mi-année') || lbl.includes('mi-semestre') || lbl.includes('منتصف')) return 'mid_year';
    if (lbl.includes('inter-trimestr') || lbl.includes('بينية') || lbl.includes('bainiya')) return 'inter_trimester';
    if (lbl.includes('aïd') || lbl.includes('aid') || lbl.includes('mawlid') || lbl.includes('moharram') || lbl.includes('عيد') || lbl.includes('محرم')) return 'religious';
    return 'national';
  };

  const guessArLabel = (h) => {
    if (h.labelAr) return h.labelAr;
    const lbl = String(h.label || '').toLowerCase();
    if (lbl.includes('mawlid') || lbl.includes('mowlid')) return 'عيد المولد النبوي الشريف';
    if (lbl.includes('1ère') || lbl.includes('bainiya-1')) return 'العطلة البينية الأولى';
    if (lbl.includes('2ème') || lbl.includes('bainiya-2')) return 'العطلة البينية الثانية';
    if (lbl.includes('3ème') || lbl.includes('bainiya-3')) return 'العطلة البينية الثالثة';
    if (lbl.includes('4ème') || lbl.includes('bainiya-4')) return 'العطلة البينية الرابعة';
    if (lbl.includes('marche verte')) return 'ذكرى المسيرة الخضراء';
    if (lbl.includes('manifeste')) return 'ذكرى تقديم وثيقة الاستقلال';
    if (lbl.includes('indépendance') || lbl.includes('independance')) return 'عيد الاستقلال';
    if (lbl.includes('yennayer') || lbl.includes('amazigh')) return 'رأس السنة الأمازيغية';
    if (lbl.includes('jour de l')) return 'فاتح السنة الميلادية';
    if (lbl.includes('mi-année') || lbl.includes('mi-semestre')) return 'عطلة منتصف السنة الدراسية';
    if (lbl.includes('fitr')) return 'عطلة عيد الفطر المبارك';
    if (lbl.includes('adha')) return 'عطلة عيد الأضحى المبارك';
    if (lbl.includes('travail')) return 'عيد الشغل';
    if (lbl.includes('moharram')) return 'فاتح محرم (رأس السنة الهجرية)';
    return h.label || 'عطلة رسمية';
  };

  const valid = (Array.isArray(holidays) ? holidays : [])
    .filter((h) => h && h.startDate && h.endDate && h.endDate >= windowStart && h.startDate <= windowEnd)
    .map((h, i) => ({
      id: h.id || `hol-custom-${i}`,
      label: h.label || h.labelFr || h.labelAr || 'Vacances',
      labelAr: guessArLabel(h),
      labelFr: h.labelFr || h.label || h.labelAr || 'Vacances',
      category: guessCategory(h),
      startDate: String(h.startDate).slice(0, 10),
      endDate: String(h.endDate).slice(0, 10),
    }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  return valid;
}

export function getDefaultSemesterStartDates(academicYear = '2025/2026', holidays = []) {
  const startYear = parseInt(String(academicYear).split(/[-/]/)[0], 10) || 2025;
  const nextYear = startYear + 1;

  // S1 starts on the first Monday on or after September 7
  const sept7 = new Date(Date.UTC(startYear, 8, 7));
  const dow = sept7.getUTCDay();
  const s1StartDate = dow === 1 ? sept7 : addDaysUtc(sept7, (8 - dow) % 7);

  // S2 starts on the Monday right after Vacances de mi-année scolaire
  const midYearHoliday = holidays.find((h) => h.category === 'mid_year');
  let s2StartDate;
  if (midYearHoliday && parseIsoDate(midYearHoliday.endDate)) {
    const afterMid = addDaysUtc(parseIsoDate(midYearHoliday.endDate), 1);
    s2StartDate = snapToMondayUtc(afterMid);
  } else {
    s2StartDate = getMondayOfWeekNear(nextYear, 2, 2);
  }

  return {
    s1Start: toIsoDate(s1StartDate),
    s2Start: toIsoDate(s2StartDate),
  };
}

/**
 * Checks overlap between a 6-day Moroccan school week (Mon..Sat) and the holiday list.
 */
function analyzeWeekHolidayOverlap(weekMondayUtc, holidays) {
  const schoolDays = [];
  for (let d = 0; d < 6; d += 1) {
    schoolDays.push(toIsoDate(addDaysUtc(weekMondayUtc, d)));
  }

  const matchedHolidays = [];
  const holidayDaySet = new Set();

  for (const h of holidays) {
    let overlapDays = 0;
    for (const dayIso of schoolDays) {
      if (dayIso >= h.startDate && dayIso <= h.endDate) {
        overlapDays += 1;
        holidayDaySet.add(dayIso);
      }
    }
    if (overlapDays > 0) {
      matchedHolidays.push({ ...h, overlapDays });
    }
  }

  const offDays = holidayDaySet.size;
  const isFullHolidayWeek =
    offDays >= 4 ||
    matchedHolidays.some(
      (h) => (h.category === 'inter_trimester' || h.category === 'mid_year') && h.overlapDays >= 3
    );

  return {
    isFullHolidayWeek,
    offDays,
    workingDaysCount: Math.max(0, 6 - offDays),
    matchedHolidays,
  };
}

/**
 * Generates the complete, holiday-shifted Annual Distribution + Exam Plan for a track & year.
 *
 * @param {object} params
 * @param {string} params.trackId - One of the 12 Memo 142-08 track IDs
 * @param {string} params.academicYear - e.g. '2025/2026'
 * @param {Array}  params.holidays - Active holiday array for the year (defaults to official Moroccan holidays)
 * @param {object} params.overrides - Optional teacher overrides: { s1Start, s2Start, lessonHours, examWeights, useNormalized }
 */
export function buildAnnualPlan({
  trackId = '2bac_pc_svt',
  academicYear = '2025/2026',
  holidays = null,
  overrides = {},
} = {}) {
  const track = getMemoTrackById(trackId);
  const officialHolidays = getMoroccanAcademicHolidays(academicYear);
  const normalizedInput = Array.isArray(holidays) && holidays.length > 0
    ? normalizeHolidaysForYear(holidays, academicYear)
    : [];
  const activeHolidays = normalizedInput.length > 0 ? normalizedInput : officialHolidays;

  const defaultStarts = getDefaultSemesterStartDates(academicYear, activeHolidays);
  const s1StartIso = overrides.s1Start || defaultStarts.s1Start;
  const s2StartIso = overrides.s2Start || defaultStarts.s2Start;
  const useNormalized = overrides.useNormalized !== false;

  const buildSemester = (semKey, startIso, maxCalendarWeeks = 26) => {
    const semDef = track.semesters[semKey];
    const startUtc = snapToMondayUtc(parseIsoDate(startIso) || parseIsoDate(defaultStarts.s1Start));

    // Apply any teacher-customized lesson hours
    const lessons = semDef.lessons.map((l) => {
      const customH = overrides.lessonHours?.[l.id];
      return {
        ...l,
        hours: Number.isFinite(Number(customH)) && Number(customH) > 0 ? Number(customH) : l.hours,
      };
    });

    const targetEffectiveWeeks = Math.max(
      semDef.effectiveWeeks || 17,
      ...lessons.map((l) => l.endWeek || 1),
      ...semDef.exams.map((e) => Math.max(e.dsCorrectWeek || 1, e.dsWeek || 1))
    );

    const rows = [];
    const effectiveWeekToRow = new Map();
    let effectiveCount = 0;
    let holidayWeeksCount = 0;
    let cursorMonday = startUtc;

    for (let calIdx = 0; calIdx < maxCalendarWeeks && effectiveCount < targetEffectiveWeeks; calIdx += 1) {
      const weekStartIso = toIsoDate(cursorMonday);
      const weekEndIso = toIsoDate(addDaysUtc(cursorMonday, 5)); // Saturday
      const overlap = analyzeWeekHolidayOverlap(cursorMonday, activeHolidays);

      if (overlap.isFullHolidayWeek) {
        holidayWeeksCount += 1;
        rows.push({
          rowId: `${semKey}-hol-${calIdx}`,
          semester: semKey,
          type: 'holiday',
          calendarIndex: calIdx + 1,
          effectiveWeek: null,
          startDate: weekStartIso,
          endDate: weekEndIso,
          holidays: overlap.matchedHolidays,
          workingDaysCount: overlap.workingDaysCount,
          lessons: [],
          events: [],
        });
      } else {
        effectiveCount += 1;
        const weekLessons = lessons.filter((l) => effectiveCount >= l.startWeek && effectiveCount <= l.endWeek);

        const events = [];
        for (const ex of semDef.exams) {
          if (ex.dmGiveWeek === effectiveCount) {
            events.push({
              kind: 'dm_give',
              examNum: ex.num,
              labelAr: `تسليم الفرض المنزلي ${ex.num}`,
              labelFr: `Remise DM n°${ex.num}`,
            });
          }
          if (ex.dmCorrectWeek === effectiveCount) {
            events.push({
              kind: 'dm_correct',
              examNum: ex.num,
              labelAr: `تصحيح الفرض المنزلي ${ex.num}`,
              labelFr: `Correction DM n°${ex.num}`,
            });
          }
          if (ex.dsWeek === effectiveCount) {
            events.push({
              kind: 'ds_exam',
              examNum: ex.num,
              durationHours: ex.durationHours,
              labelAr: `الفرض المحروس رقم ${ex.num} (${ex.durationHours} س)`,
              labelFr: `Devoir Surveillé n°${ex.num} (${ex.durationHours}h)`,
            });
          }
          if (ex.dsCorrectWeek === effectiveCount) {
            events.push({
              kind: 'ds_correct',
              examNum: ex.num,
              labelAr: `تصحيح الفرض المحروس ${ex.num}`,
              labelFr: `Correction DS n°${ex.num}`,
            });
          }
        }

        const row = {
          rowId: `${semKey}-w-${effectiveCount}`,
          semester: semKey,
          type: 'teaching',
          calendarIndex: calIdx + 1,
          effectiveWeek: effectiveCount,
          startDate: weekStartIso,
          endDate: weekEndIso,
          holidays: overlap.matchedHolidays, // partial 1-3 day national/religious holidays
          workingDaysCount: overlap.workingDaysCount,
          lessons: weekLessons,
          events,
        };
        rows.push(row);
        effectiveWeekToRow.set(effectiveCount, row);
      }

      cursorMonday = addDaysUtc(cursorMonday, 7);
    }

    // Enrich lessons with exact start/end calendar dates
    const scheduledLessons = lessons.map((l) => {
      const startRow = effectiveWeekToRow.get(l.startWeek);
      const endRow = effectiveWeekToRow.get(l.endWeek) || startRow;
      return {
        ...l,
        startDate: startRow?.startDate || startIso,
        endDate: endRow?.endDate || startRow?.endDate || startIso,
      };
    });

    // Enrich exams with exact dates and /20 point breakdowns
    const scheduledExams = semDef.exams.map((ex) => {
      const overrideKey = `${semKey}_DS${ex.num}`;
      const customWeights = overrides.examWeights?.[overrideKey] || null;
      const breakdown = computeExamBreakdown(ex, customWeights, useNormalized);
      const dmGiveRow = effectiveWeekToRow.get(ex.dmGiveWeek);
      const dmCorrectRow = effectiveWeekToRow.get(ex.dmCorrectWeek);
      const dsRow = effectiveWeekToRow.get(ex.dsWeek);
      const dsCorrectRow = effectiveWeekToRow.get(ex.dsCorrectWeek);

      return {
        ...ex,
        semester: semKey,
        overrideKey,
        breakdown,
        isCustomized: Array.isArray(customWeights),
        dmGiveRow: dmGiveRow ? { startDate: dmGiveRow.startDate, endDate: dmGiveRow.endDate, week: ex.dmGiveWeek } : null,
        dmCorrectRow: dmCorrectRow ? { startDate: dmCorrectRow.startDate, endDate: dmCorrectRow.endDate, week: ex.dmCorrectWeek } : null,
        dsRow: dsRow ? { startDate: dsRow.startDate, endDate: dsRow.endDate, week: ex.dsWeek } : null,
        dsCorrectRow: dsCorrectRow ? { startDate: dsCorrectRow.startDate, endDate: dsCorrectRow.endDate, week: ex.dsCorrectWeek } : null,
      };
    });

    const totalHours = scheduledLessons.reduce((acc, l) => acc + (Number(l.hours) || 0), 0);
    const firstRow = rows[0];
    const lastRow = rows[rows.length - 1];

    return {
      semester: semKey,
      startDate: firstRow?.startDate || startIso,
      endDate: lastRow?.endDate || startIso,
      effectiveWeeks: effectiveCount,
      holidayWeeks: holidayWeeksCount,
      totalHours,
      rows,
      lessons: scheduledLessons,
      exams: scheduledExams,
    };
  };

  const s1 = buildSemester('S1', s1StartIso);

  // Ensure S2 starts on or after S1 ends (unless teacher explicitly forced an earlier custom date)
  let effectiveS2Start = s2StartIso;
  if (!overrides.s2Start && s1.endDate && effectiveS2Start <= s1.endDate) {
    const nextMon = snapToMondayUtc(addDaysUtc(parseIsoDate(s1.endDate), 2));
    effectiveS2Start = toIsoDate(nextMon);
  }
  const s2 = buildSemester('S2', effectiveS2Start);

  const skillProfile = SKILL_PROFILES[track.skillProfile] || SKILL_PROFILES.scientific;

  const totalHolidayDays = activeHolidays.reduce((acc, h) => {
    const s = parseIsoDate(h.startDate);
    const e = parseIsoDate(h.endDate);
    if (!s || !e) return acc;
    return acc + Math.max(1, Math.round((e.getTime() - s.getTime()) / MS_PER_DAY) + 1);
  }, 0);

  return {
    track,
    academicYear,
    skillProfile,
    holidays: activeHolidays,
    s1Start: s1.startDate,
    s2Start: s2.startDate,
    semesters: { S1: s1, S2: s2 },
    summary: {
      totalLessons: s1.lessons.length + s2.lessons.length,
      totalHours: s1.totalHours + s2.totalHours,
      totalExams: s1.exams.length + s2.exams.length,
      totalEffectiveWeeks: s1.effectiveWeeks + s2.effectiveWeeks,
      totalHolidayWeeks: s1.holidayWeeks + s2.holidayWeeks,
      totalHolidaysCount: activeHolidays.length,
      totalHolidayDays,
      weeklyHours: track.weeklyHours,
      examDurationHours: track.examDurationHours,
    },
  };
}

/**
 * Computes this week's (and next week's) Memo 142-08 pedagogical milestones
 * across the teacher's active tracks for the compact Admin Dashboard reminder card.
 */
export function getWeeklyPlanningDigest({
  trackIds = ['common_core_sci', '1bac_sci', '2bac_pc_svt'],
  academicYear = null,
  holidays = null,
  planningConfig = {},
  referenceDate = new Date(),
} = {}) {
  const year = academicYear || getDefaultAcademicYear();
  const refUtc = new Date(Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ));
  // If today is Sunday, anchor onto Monday (tomorrow) so the upcoming school week shows
  const anchorUtc = refUtc.getUTCDay() === 0 ? addDaysUtc(refUtc, 1) : refUtc;
  const todayIso = toIsoDate(anchorUtc);

  const yearHolidays = planningConfig?.holidaysByYear?.[year]?.length
    ? normalizeHolidaysForYear(planningConfig.holidaysByYear[year], year)
    : (Array.isArray(holidays) && holidays.length > 0
      ? normalizeHolidaysForYear(holidays, year)
      : getMoroccanAcademicHolidays(year));

  const uniqueTrackIds = [...new Set((trackIds || []).filter(Boolean))];
  const effectiveTrackIds = uniqueTrackIds.length > 0
    ? uniqueTrackIds
    : ['common_core_sci', '1bac_sci', '2bac_pc_svt'];

  const items = effectiveTrackIds.map((tId) => {
    const scopeKey = `${year}__${tId}`;
    const overrides = planningConfig?.tracks?.[scopeKey] || {};
    const plan = buildAnnualPlan({
      trackId: tId,
      academicYear: year,
      holidays: yearHolidays,
      overrides,
    });

    const allRows = [...plan.semesters.S1.rows, ...plan.semesters.S2.rows];
    const currentIdx = allRows.findIndex((r) => todayIso >= r.startDate && todayIso <= r.endDate);
    const currentRow = currentIdx >= 0 ? allRows[currentIdx] : null;

    // Find next teaching row after currentIdx (skipping holiday weeks) for proactive DS/DM alerts
    let nextTeachingRow = null;
    if (currentIdx >= 0) {
      for (let i = currentIdx + 1; i < allRows.length; i += 1) {
        if (allRows[i].type === 'teaching') {
          nextTeachingRow = allRows[i];
          break;
        }
      }
    }

    // Fallback: next upcoming row in the academic year if today is before start or between semesters
    const nextFutureRow = currentRow
      ? null
      : allRows.find((r) => r.startDate >= todayIso) || allRows[0] || null;

    const alerts = [];

    if (currentRow?.type === 'holiday') {
      alerts.push({
        priority: 2,
        tone: 'amber',
        kind: 'holiday',
        textAr: `عطلة مدرسية: ${currentRow.holidays.map((h) => h.labelAr).join(' · ')}`,
        textFr: `Vacances : ${currentRow.holidays.map((h) => h.labelFr).join(' · ')}`,
      });
    } else if (currentRow?.type === 'teaching') {
      // Current week's direct milestones
      for (const ev of currentRow.events) {
        const isDs = ev.kind === 'ds_exam';
        const isDm = ev.kind === 'dm_give';
        alerts.push({
          priority: isDs ? 1 : isDm ? 2 : 3,
          tone: isDs ? 'rose' : isDm ? 'indigo' : 'teal',
          kind: ev.kind,
          textAr: isDs
            ? `موعد ${ev.labelAr} هذا الأسبوع`
            : isDm
            ? `موعد ${ev.labelAr} هذا الأسبوع`
            : `${ev.labelAr} هذا الأسبوع`,
          textFr: isDs
            ? `${ev.labelFr} cette semaine`
            : isDm
            ? `${ev.labelFr} cette semaine`
            : `${ev.labelFr} cette semaine`,
        });
      }

      // Proactive alert for next week's DS or DM
      if (nextTeachingRow) {
        for (const ev of nextTeachingRow.events) {
          if (ev.kind === 'ds_exam') {
            alerts.push({
              priority: 2,
              tone: 'amber',
              kind: 'upcoming_ds',
              textAr: `اقتراب الفرض المحروس رقم ${ev.examNum} (الأسبوع القادم: ${formatWeekRange(nextTeachingRow.startDate, nextTeachingRow.endDate, 'ar')})`,
              textFr: `DS n°${ev.examNum} la semaine prochaine (${formatWeekRange(nextTeachingRow.startDate, nextTeachingRow.endDate, 'fr')})`,
            });
          } else if (ev.kind === 'dm_give' && alerts.length === 0) {
            alerts.push({
              priority: 3,
              tone: 'indigo',
              kind: 'upcoming_dm',
              textAr: `اقتراب تسليم الفرض المنزلي ${ev.examNum} (الأسبوع القادم)`,
              textFr: `Remise DM n°${ev.examNum} la semaine prochaine`,
            });
          }
        }
      }
    } else if (nextFutureRow) {
      const nextDsEvent = allRows
        .filter((r) => r.startDate >= todayIso)
        .flatMap((r) => r.events.map((ev) => ({ ...ev, row: r })))
        .find((e) => e.kind === 'ds_exam' || e.kind === 'dm_give');

      if (nextDsEvent) {
        alerts.push({
          priority: 3,
          tone: nextDsEvent.kind === 'ds_exam' ? 'rose' : 'indigo',
          kind: nextDsEvent.kind,
          textAr: `المحطة القادمة: ${nextDsEvent.labelAr} (${formatWeekRange(nextDsEvent.row.startDate, nextDsEvent.row.endDate, 'ar')})`,
          textFr: `Prochaine échéance : ${nextDsEvent.labelFr} (${formatWeekRange(nextDsEvent.row.startDate, nextDsEvent.row.endDate, 'fr')})`,
        });
      }
    }

    alerts.sort((a, b) => a.priority - b.priority);

    const activeRow = currentRow || nextFutureRow;
    const primaryLesson = activeRow?.lessons?.[0] || null;

    return {
      trackId: plan.track.id,
      code: plan.track.code,
      shortAr: plan.track.shortAr,
      shortFr: plan.track.shortFr,
      semester: activeRow?.semester || 'S1',
      effectiveWeek: activeRow?.effectiveWeek || null,
      weekRangeAr: activeRow ? formatWeekRange(activeRow.startDate, activeRow.endDate, 'ar') : '',
      weekRangeFr: activeRow ? formatWeekRange(activeRow.startDate, activeRow.endDate, 'fr') : '',
      isHolidayWeek: currentRow?.type === 'holiday',
      primaryLessonAr: primaryLesson?.titleAr || '',
      primaryLessonFr: primaryLesson?.titleFr || '',
      primaryAlert: alerts[0] || null,
      alerts: alerts.slice(0, 2),
    };
  });

  // Sort so tracks with urgent DS/DM alerts appear first
  items.sort((a, b) => (a.primaryAlert?.priority ?? 9) - (b.primaryAlert?.priority ?? 9));

  return {
    academicYear: year,
    todayIso,
    items,
    urgentCount: items.filter((it) => it.primaryAlert && it.primaryAlert.priority <= 2).length,
  };
}
