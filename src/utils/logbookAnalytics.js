// src/utils/logbookAnalytics.js
// Pure analytics, filtering, smart counter, homework extraction, and CSV export helpers for AdminLogbook.

import { parseTimeRange } from './scheduleHelpers.js';
import { computeProgramItemStatus } from './programHelpers.js';

/**
 * Returns the next sequential number (zero-padded to 2 digits) for exercises, applications, or activities,
 * scanning both prior class entries for the same lesson/program item and the current draft content.
 */
export const computeNextSmartCounter = ({
  entries = [],
  classId = null,
  lessonId = null,
  selectedProgramItemId = null,
  currentContent = '',
  tagType = 'exercise',
} = {}) => {
  const patternMap = {
    exercise: /(?:Exercice|تمرين)\s*(?:n°|nº|num)?\s*(\d+)/gi,
    application: /(?:Application|تطبيق)\s*(?:n°|nº|num)?\s*(\d+)/gi,
    activity: /(?:Activité|نشاط)\s*(?:n°|nº|num)?\s*(\d+)/gi,
  };
  const regex = patternMap[tagType] || patternMap.exercise;

  let maxNum = 0;
  const hwLineRe = /(?:travail\s+à\s+faire|devoir\s+à\s+faire|à\s+faire\s*:|واجب\s*منزلي|تمارين\s*منزلية|للمنزل)/i;
  const scanText = (txt) => {
    if (!txt || typeof txt !== 'string') return;
    const nonHomeworkText = txt
      .split(/\r?\n/)
      .filter((line) => !hwLineRe.test(line))
      .join('\n');
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(nonHomeworkText)) !== null) {
      const trailingSlice = nonHomeworkText.slice(match.index + match[0].length, match.index + match[0].length + 12);
      if (/^\s*(?:page|p\.|ص)\b/i.test(trailingSlice)) continue;
      const val = parseInt(match[1], 10);
      if (!Number.isNaN(val) && val > maxNum) {
        maxNum = val;
      }
    }
  };

  if (lessonId || selectedProgramItemId) {
    (entries || []).forEach((e) => {
      if (!e || e.isHolidayEntry || e.isAbsenceEntry) return;
      if (classId && e.classId && String(e.classId) !== String(classId)) return;
      const sameLesson = lessonId && e.lessonId && String(e.lessonId) === String(lessonId);
      const sameProg = selectedProgramItemId && e.selectedProgramItemId && String(e.selectedProgramItemId) === String(selectedProgramItemId);
      if (sameLesson || sameProg) {
        scanText(e.customContent || '');
      }
    });
  }

  scanText(currentContent);
  return String(maxNum + 1).padStart(2, '0');
};

/**
 * Extracts homework ("Travail à faire" / "واجب منزلي") lines from the latest previous teaching entry
 * for a given class so the modal can suggest an immediate homework-correction reminder.
 */
export const extractLastSessionHomework = ({ entries = [], classId = null, excludeEntryId = null } = {}) => {
  const realEntries = (entries || [])
    .filter((e) => {
      if (!e || e.isHolidayEntry || e.isAbsenceEntry || !e.date) return false;
      if (excludeEntryId && String(e.id) === String(excludeEntryId)) return false;
      if (classId && e.classId && String(e.classId) !== String(classId)) return false;
      return true;
    })
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

  if (realEntries.length === 0) return null;

  const lastEntry = realEntries[realEntries.length - 1];
  const lines = String(lastEntry.customContent || '').split(/\r?\n/);
  const hwRe = /(?:travail\s+à\s+faire|devoir\s+à\s+faire|à\s+faire\s*:|واجب\s*منزلي|تمارين\s*منزلية|للمنزل)/i;
  const homeworkLines = lines
    .map((l) => l.replace(/^[•▪■\-*\s]+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l && hwRe.test(l));

  if (homeworkLines.length === 0) return null;

  return {
    entryId: lastEntry.id,
    entryDate: lastEntry.date,
    homeworkLines,
    summaryText: homeworkLines.join(' | '),
  };
};

/**
 * Computes duration in hours from a time range string like "08:00 - 10:00".
 */
export const parseEntryDurationHours = (timeStr) => {
  const range = parseTimeRange(timeStr);
  if (!range) return 1;
  const diff = range.end - range.start;
  return diff > 0 && diff <= 8 ? diff : 1;
};

/**
 * Computes summary KPI statistics for a class logbook.
 */
export const computeLogbookStats = ({ entries = [], classObj = null, lessons = [], isArMode = false } = {}) => {
  const actualEntries = (entries || []).filter(
    (e) => e && !e.isHolidayEntry && !e.isAbsenceEntry && !e.isHoliday && !e.isAbsence
  );

  let totalHours = 0;
  let coursHours = 0;
  let exercicesHours = 0;
  let controleHours = 0;
  let examsCount = 0;

  actualEntries.forEach((e) => {
    const hrs = parseEntryDurationHours(e.time);
    totalHours += hrs;
    const comp = String(e.component || '').toLowerCase();
    const hasCours = comp.includes('cours') || comp.includes('درس');
    const hasEx = comp.includes('exercice') || comp.includes('تمارين');
    const hasCtrl = comp.includes('contrôle') || comp.includes('controle') || comp.includes('فرض');

    const matchedParts = [hasCours, hasEx, hasCtrl].filter(Boolean).length || 1;
    const slice = hrs / matchedParts;
    if (hasCours) coursHours += slice;
    if (hasEx) exercicesHours += slice;
    if (hasCtrl) {
      controleHours += slice;
      examsCount += 1;
    }
    if (!hasCours && !hasEx && !hasCtrl) {
      coursHours += hrs;
    }
  });

  const program = Array.isArray(classObj?.program) ? classObj.program : [];
  const doneProgramItems = program.filter((item) =>
    computeProgramItemStatus(item, {
      lessons,
      entries: actualEntries,
      classId: classObj?.id || null,
      isArMode,
    }).isDone
  ).length;
  const programPct = program.length > 0 ? Math.round((doneProgramItems / program.length) * 100) : 0;

  return {
    sessionsCount: actualEntries.length,
    totalHours: Math.round(totalHours * 10) / 10,
    coursHours: Math.round(coursHours * 10) / 10,
    exercicesHours: Math.round(exercicesHours * 10) / 10,
    controleHours: Math.round(controleHours * 10) / 10,
    examsCount,
    programDoneCount: doneProgramItems,
    programTotalCount: program.length,
    programPct,
  };
};

/**
 * Filters and sorts combined logbook entries by search text, period (semester/month), component, and sort order.
 */
export const filterAndSortLogbookEntries = (
  entries = [],
  { searchQuery = '', periodFilter = 'all', componentFilter = 'all', sortOrder = 'asc' } = {}
) => {
  const q = String(searchQuery || '').trim().toLowerCase();
  const compNeedle = String(componentFilter || 'all').toLowerCase();

  const filtered = (entries || []).filter((e) => {
    if (!e) return false;

    if (periodFilter && periodFilter !== 'all' && e.date) {
      const monthNum = parseInt(String(e.date).slice(5, 7), 10);
      if (periodFilter === 'S1') {
        if (!([9, 10, 11, 12, 1].includes(monthNum))) return false;
      } else if (periodFilter === 'S2') {
        if (!([2, 3, 4, 5, 6, 7].includes(monthNum))) return false;
      } else if (!String(e.date).startsWith(periodFilter)) {
        return false;
      }
    }

    if (compNeedle !== 'all') {
      if (e.isHolidayEntry || e.isAbsenceEntry) return false;
      const entryComp = String(e.component || '').toLowerCase();
      if (!entryComp.includes(compNeedle)) return false;
    }

    if (q) {
      const haystack = `${e.date || ''} ${e.time || ''} ${e.component || ''} ${e.customContent || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  if (sortOrder === 'desc') {
    return [...filtered].sort((a, b) => {
      const dComp = (b.date || '').localeCompare(a.date || '');
      if (dComp !== 0) return dComp;
      return (b.time || '').localeCompare(a.time || '');
    });
  }

  return filtered;
};

/**
 * Builds a UTF-8 BOM CSV string for Excel export of class logbook entries.
 */
export const buildLogbookCsvContent = (entries = [], className = '', isArMode = false) => {
  const escCsv = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' | ');
    return `"${str.replace(/"/g, '""')}"`;
  };

  const headers = isArMode
    ? ['القسم', 'التاريخ', 'التوقيت', 'المكون', 'الأنشطة المنجزة']
    : ['Classe', 'Date', 'Horaire', 'Composant', 'Activités réalisées'];

  const rows = (entries || [])
    .filter((e) => e && !e.isHolidayEntry && !e.isAbsenceEntry)
    .map((e) => [
      escCsv(className),
      escCsv(e.date || ''),
      escCsv(e.time || ''),
      escCsv(e.component || ''),
      escCsv((e.customContent || '').replace(/===/g, '').trim()),
    ].join(','));

  return '\uFEFF' + [headers.map(escCsv).join(','), ...rows].join('\r\n');
};
