// src/utils/academicSeason.js
// Unified Academic Season (Année Scolaire) & Semester (S1 / S2) Operating Engine
// Bridges Moroccan Ministerial Calendar (Note 142-08) across Classes, Grades,
// Logbook, Annual Planning, Overview, and PDF Generators with 100% legacy safety.

import {
  AVAILABLE_ACADEMIC_YEARS,
  getMoroccanAcademicHolidays,
  getDefaultSemesterStartDates,
  parseIsoDate,
  toIsoDate,
  addDaysUtc,
} from './annualPlanningEngine.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Normalize an academic year string into canonical 'YYYY/YYYY+1' format.
 */
export function normalizeAcademicYear(raw, fallback = '') {
  if (!raw || typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[\s\-–—/]+/g, '/');
  const m = cleaned.match(/^(\d{4})\/(\d{4})$/);
  if (!m) return fallback;
  const y1 = parseInt(m[1], 10);
  const y2 = parseInt(m[2], 10);
  if (Number.isNaN(y1) || Number.isNaN(y2) || y2 !== y1 + 1) return fallback;
  return `${y1}/${y2}`;
}

/**
 * Return the natural Moroccan academic year for a given calendar date.
 * Academic year rolls over on August 1st (Aug..Dec -> Y/Y+1, Jan..Jul -> Y-1/Y).
 */
export function getCalendarAcademicYear(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  return m >= 8 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

/**
 * Compute next academic year ID (e.g. '2026/2027' -> '2027/2028').
 */
export function getNextAcademicYear(yearId) {
  const norm = normalizeAcademicYear(yearId) || getCalendarAcademicYear();
  const y1 = parseInt(norm.split('/')[0], 10);
  return `${y1 + 1}/${y1 + 2}`;
}

/**
 * Compute default season bounds (S1 start/end, S2 start/end) from Moroccan Note 142-08 calendar.
 */
export function buildDefaultSeasonRecord(yearId, overrides = {}) {
  const id = normalizeAcademicYear(yearId) || getCalendarAcademicYear();
  const [y1Str, y2Str] = id.split('/');
  const y1 = parseInt(y1Str, 10);
  const y2 = parseInt(y2Str, 10);

  const holidays = getMoroccanAcademicHolidays(id);
  const defaults = getDefaultSemesterStartDates(id, holidays);

  const s1Start = overrides.s1Start || defaults.s1Start || `${y1}-09-07`;
  const s2Start = overrides.s2Start || defaults.s2Start || `${y2}-02-02`;

  // S1 ends just before the mid-year break (or 8 days before S2 starts)
  const midBreak = holidays.find((h) => h.id === 'mid_year_break');
  let defaultS1End = `${y2}-01-24`;
  if (midBreak?.start) {
    const midStartUtc = parseIsoDate(midBreak.start);
    if (midStartUtc) {
      defaultS1End = toIsoDate(addDaysUtc(midStartUtc, -1));
    }
  } else {
    const s2Utc = parseIsoDate(s2Start);
    if (s2Utc) defaultS1End = toIsoDate(addDaysUtc(s2Utc, -8));
  }

  const s1End = overrides.s1End || defaultS1End;
  const s2End = overrides.s2End || `${y2}-06-30`;

  return {
    id,
    label: id,
    status: overrides.status || 'active', // 'active' | 'archived' | 'upcoming'
    s1Start,
    s1End,
    s2Start,
    s2End,
    createdAt: overrides.createdAt || null,
    archivedAt: overrides.archivedAt || null,
  };
}

/**
 * Build a complete normalized registry from stored config (`academic_seasons` + `annual_planning`).
 */
export function normalizeSeasonsRegistry(rawRegistry = null, fallbackActiveYear = '', annualPlanningConfig = null) {
  const calendarNowYear = getCalendarAcademicYear();
  const activeFromRaw = normalizeAcademicYear(rawRegistry?.activeSeasonId);
  const activeFromFallback = normalizeAcademicYear(fallbackActiveYear);
  const activeSeasonId = activeFromRaw || activeFromFallback || calendarNowYear;

  const yearSet = new Set([...AVAILABLE_ACADEMIC_YEARS, activeSeasonId, calendarNowYear]);
  if (rawRegistry?.seasons && typeof rawRegistry.seasons === 'object') {
    Object.keys(rawRegistry.seasons).forEach((k) => {
      const norm = normalizeAcademicYear(k);
      if (norm) yearSet.add(norm);
    });
  }

  const sortedYears = Array.from(yearSet).sort();
  const seasons = {};

  for (const yr of sortedYears) {
    const saved = rawRegistry?.seasons?.[yr] || {};
    // Also honor any global s1Start/s2Start saved in annualPlanningConfig if present
    let planS1Start = '';
    let planS2Start = '';
    if (annualPlanningConfig?.overrides && typeof annualPlanningConfig.overrides === 'object') {
      const prefix = `${yr}__`;
      for (const [k, ov] of Object.entries(annualPlanningConfig.overrides)) {
        if (k.startsWith(prefix) && ov) {
          if (!planS1Start && ov.s1Start) planS1Start = ov.s1Start;
          if (!planS2Start && ov.s2Start) planS2Start = ov.s2Start;
        }
      }
    }

    const defaultStatus =
      yr === activeSeasonId
        ? 'active'
        : yr < activeSeasonId
          ? 'archived'
          : 'upcoming';

    seasons[yr] = buildDefaultSeasonRecord(yr, {
      ...saved,
      s1Start: saved.s1Start || planS1Start || undefined,
      s2Start: saved.s2Start || planS2Start || undefined,
      status: saved.status || defaultStatus,
    });
  }

  // Ensure activeSeasonId always carries status 'active'
  if (seasons[activeSeasonId]) {
    seasons[activeSeasonId].status = 'active';
  }

  return {
    activeSeasonId,
    seasons,
    yearIds: sortedYears,
  };
}

/**
 * Automatically detect the current academic semester (S1 / S2), phase, pedagogical week,
 * and progress percentage for a given season and date.
 */
export function detectCurrentAcademicPeriod(seasonRecord, nowDate = new Date()) {
  const season = seasonRecord?.s1Start
    ? seasonRecord
    : buildDefaultSeasonRecord(seasonRecord?.id || getCalendarAcademicYear());

  const d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  const todayUtc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const todayIso = toIsoDate(todayUtc);

  const s1StartUtc = parseIsoDate(season.s1Start);
  const s1EndUtc = parseIsoDate(season.s1End);
  const s2StartUtc = parseIsoDate(season.s2Start);
  const s2EndUtc = parseIsoDate(season.s2End);

  const computeProgress = (startUtc, endUtc) => {
    if (!startUtc || !endUtc || endUtc <= startUtc) {
      return { week: 1, totalWeeks: 17, pct: 0, daysLeft: 0 };
    }
    const totalDays = Math.max(1, Math.round((endUtc - startUtc) / MS_PER_DAY));
    const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((todayUtc - startUtc) / MS_PER_DAY)));
    const totalWeeks = Math.max(1, Math.ceil(totalDays / 7));
    const week = Math.max(1, Math.min(totalWeeks, Math.floor(elapsedDays / 7) + 1));
    const pct = Math.max(0, Math.min(100, Math.round((elapsedDays / totalDays) * 100)));
    const daysLeft = Math.max(0, Math.round((endUtc - todayUtc) / MS_PER_DAY));
    return { week, totalWeeks, pct, daysLeft };
  };

  // Case 1: Before S1 start
  if (s1StartUtc && todayUtc < s1StartUtc) {
    const daysUntilStart = Math.max(0, Math.round((s1StartUtc - todayUtc) / MS_PER_DAY));
    return {
      seasonId: season.id,
      todayIso,
      detectedSemester: 'S1',
      phase: 'pre_season',
      phaseLabelFr: 'Rentrée scolaire (S1 imminent)',
      phaseLabelAr: 'الاستعداد للدخول المدرسي (الأسدوس 1)',
      weekInSemester: 1,
      totalWeeksInSemester: 17,
      progressPct: 0,
      daysRemainingInSemester: daysUntilStart,
      isWithinSeason: false,
    };
  }

  // Case 2: Inside S1
  if (s1StartUtc && s1EndUtc && todayUtc >= s1StartUtc && todayUtc <= s1EndUtc) {
    const p = computeProgress(s1StartUtc, s1EndUtc);
    return {
      seasonId: season.id,
      todayIso,
      detectedSemester: 'S1',
      phase: 'S1',
      phaseLabelFr: '1er Semestre (S1)',
      phaseLabelAr: 'الأسدوس الأول (S1)',
      weekInSemester: p.week,
      totalWeeksInSemester: p.totalWeeks,
      progressPct: p.pct,
      daysRemainingInSemester: p.daysLeft,
      isWithinSeason: true,
    };
  }

  // Case 3: Mid-year break between S1 end and S2 start
  if (s1EndUtc && s2StartUtc && todayUtc > s1EndUtc && todayUtc < s2StartUtc) {
    const daysUntilS2 = Math.max(0, Math.round((s2StartUtc - todayUtc) / MS_PER_DAY));
    return {
      seasonId: season.id,
      todayIso,
      detectedSemester: 'S2',
      phase: 'mid_year_break',
      phaseLabelFr: 'Vacances de mi-année (Transition S2)',
      phaseLabelAr: 'عطلة منتصف السنة الدراسية (الانتقال للأسدوس 2)',
      weekInSemester: 1,
      totalWeeksInSemester: 17,
      progressPct: 0,
      daysRemainingInSemester: daysUntilS2,
      isWithinSeason: true,
    };
  }

  // Case 4: Inside S2
  if (s2StartUtc && s2EndUtc && todayUtc >= s2StartUtc && todayUtc <= s2EndUtc) {
    const p = computeProgress(s2StartUtc, s2EndUtc);
    return {
      seasonId: season.id,
      todayIso,
      detectedSemester: 'S2',
      phase: 'S2',
      phaseLabelFr: '2ème Semestre (S2)',
      phaseLabelAr: 'الأسدوس الثاني (S2)',
      weekInSemester: p.week,
      totalWeeksInSemester: p.totalWeeks,
      progressPct: p.pct,
      daysRemainingInSemester: p.daysLeft,
      isWithinSeason: true,
    };
  }

  // Case 5: Post-season (summer / archived past season)
  return {
    seasonId: season.id,
    todayIso,
    detectedSemester: 'S2',
    phase: 'post_season',
    phaseLabelFr: 'Fin de saison scolaire',
    phaseLabelAr: 'نهاية الموسم الدراسي',
    weekInSemester: 17,
    totalWeeksInSemester: 17,
    progressPct: 100,
    daysRemainingInSemester: 0,
    isWithinSeason: false,
  };
}

/**
 * Resolve effective semester from user preference ('auto' | 'S1' | 'S2' | 'all').
 */
export function resolveEffectiveSemester(semesterMode, seasonRecord, nowDate = new Date()) {
  if (semesterMode === 'S1' || semesterMode === 'S2' || semesterMode === 'all') {
    return semesterMode;
  }
  return detectCurrentAcademicPeriod(seasonRecord, nowDate).detectedSemester;
}

/**
 * Classify any ISO date string (YYYY-MM-DD) into 'S1' or 'S2' for a season.
 */
export function detectSemesterForDate(isoDate, seasonRecord = null) {
  if (!isoDate || typeof isoDate !== 'string') return 'S1';
  const clean = isoDate.slice(0, 10);
  if (seasonRecord?.s2Start) {
    return clean >= seasonRecord.s2Start ? 'S2' : 'S1';
  }
  const month = parseInt(clean.slice(5, 7), 10);
  if (Number.isNaN(month)) return 'S1';
  return month >= 2 && month <= 7 ? 'S2' : 'S1';
}

/**
 * Zero-Data-Loss Season Matcher:
 * Legacy records without `academicYear` automatically belong to `primaryActiveSeasonId`.
 */
export function matchesAcademicSeason(recordYear, selectedSeasonId, primaryActiveSeasonId) {
  const target = normalizeAcademicYear(selectedSeasonId);
  if (!target) return true;
  const rec = normalizeAcademicYear(recordYear);
  if (!rec) {
    const primary = normalizeAcademicYear(primaryActiveSeasonId) || target;
    return target === primary;
  }
  return rec === target;
}

/**
 * Calendar bounds for a season (used by Logbook, Filters, PDFs).
 */
export function getAcademicYearBounds(yearId, seasonRecord = null) {
  const season = seasonRecord?.id === yearId
    ? seasonRecord
    : buildDefaultSeasonRecord(yearId || getCalendarAcademicYear());
  const [y1Str, y2Str] = season.id.split('/');
  const y1 = parseInt(y1Str, 10);
  const y2 = parseInt(y2Str, 10);
  return {
    id: season.id,
    label: season.id,
    startYear: y1,
    endYear: y2,
    startDate: new Date(y1, 8, 1), // Sept 1
    endDate: new Date(y2, 6, 31),  // July 31
    s1Start: season.s1Start,
    s1End: season.s1End,
    s2Start: season.s2Start,
    s2End: season.s2End,
  };
}

/**
 * Human-readable semester label in French or Arabic.
 */
export function formatSemesterLabel(semester, lang = 'fr') {
  if (semester === 'S1') {
    return lang === 'ar' ? 'الأسدوس الأول (S1)' : '1er Semestre (S1)';
  }
  if (semester === 'S2') {
    return lang === 'ar' ? 'الأسدوس الثاني (S2)' : '2ème Semestre (S2)';
  }
  if (semester === 'all') {
    return lang === 'ar' ? 'السنة كاملة (S1 + S2)' : 'Année complète (S1 + S2)';
  }
  return lang === 'ar' ? 'تلقائي' : 'Automatique';
}
