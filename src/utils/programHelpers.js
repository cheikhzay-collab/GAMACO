// src/utils/programHelpers.js
// Unified helpers for Class Programme level filtering, classification, status tracking, and Logbook integration.

import { normalizeLevel } from './levelHelpers.js';
import { buildAnnualPlan } from './annualPlanningEngine.js';

/**
 * Extracts and normalizes a document's assigned academic level WITHOUT silently defaulting
 * missing/unassigned levels to 'common_core_sci'.
 */
export const getDocumentLevel = (doc) => {
  if (!doc || typeof doc !== 'object') return '';
  const raw =
    doc.level ||
    doc.content?.level ||
    doc.content?.header?.detected_level ||
    doc.content?.header?.level ||
    doc.detected_level ||
    '';
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') return '';
  return normalizeLevel(trimmed);
};

/**
 * Strictly checks whether a lesson/series/exam document belongs to a class's academic level
 * (or was explicitly assigned to that specific class by ID).
 */
export const matchesClassLevel = (doc, classObj) => {
  if (!doc || !classObj) return false;

  // Explicit per-class assignment by class ID or assignedLessons
  if (Array.isArray(classObj.assignedLessons) && classObj.assignedLessons.some(id => String(id) === String(doc.id))) {
    return true;
  }
  if (Array.isArray(doc.classes) && classObj.id && doc.classes.some(cid => String(cid) === String(classObj.id))) {
    return true;
  }

  const rawClassLevel = String(classObj.level || '').trim();
  if (!rawClassLevel) return false;
  const targetLevel = normalizeLevel(rawClassLevel);
  const docLevel = getDocumentLevel(doc);
  if (!docLevel) return false;

  return docLevel === targetLevel;
};

/**
 * Formats a lesson/program title into clean plain text suitable for native HTML <option> elements
 * (converts common LaTeX symbols like $\mathbb{R}$ -> ℝ and strips markdown ** / $ delimiters).
 */
export const formatPlainSelectTitle = (rawTitle = '') => {
  if (!rawTitle) return '';
  return String(rawTitle)
    .replace(/\*\*/g, '')
    .replace(/\\mathbb\{R\}/gi, 'ℝ')
    .replace(/\\mathbb\{N\}/gi, 'ℕ')
    .replace(/\\mathbb\{Z\}/gi, 'ℤ')
    .replace(/\\mathbb\{Q\}/gi, 'ℚ')
    .replace(/\\mathbb\{C\}/gi, 'ℂ')
    .replace(/\\times\b/g, '×')
    .replace(/\\leq?\b/g, '≤')
    .replace(/\\geq?\b/g, '≥')
    .replace(/\\infty\b/g, '∞')
    .replace(/\\to\b|\\rightarrow\b/g, '→')
    .replace(/\$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

/**
 * Classifies a lesson/exam document into a canonical pedagogical kind.
 */
export const classifyDocumentKind = (doc) => {
  if (!doc) return 'course';
  const rawType = String(doc.docType || doc.doc_type || doc.content?.doc_type || doc.content?.header?.doc_type || '').toLowerCase().trim();
  const title = String(doc.title || doc.content?.header?.fiche_title || '');

  const isPrime =
    rawType === 'devoir_prime' ||
    doc.isDevoirPrime ||
    Boolean(doc.content?.devoir_prime_meta) ||
    title.toUpperCase().includes('DEVOIR PRIME');
  if (isPrime) return 'devoir_prime';

  if (rawType === 'ebook') return 'ebook';
  if (rawType === 'summary' || doc.is_summary || doc.content?.is_summary || doc.content?.header?.summary_meta || /r[ée]sum[ée]|ملخص/i.test(title)) {
    return 'summary';
  }
  if (rawType === 'national' || doc.is_national_exam || doc.content?.is_national_exam) return 'national';
  if (rawType === 'concours') return 'concours';

  if (
    rawType === 'exercises' ||
    rawType === 'series' ||
    /s[ée]rie|exercices?|fiches?\s*td|سلسلة|تمارين/i.test(title)
  ) {
    return 'exercises';
  }

  if (
    rawType === 'homework' ||
    rawType === 'exam' ||
    rawType === 'control' ||
    doc.isExam ||
    /devoir|contr[ôo]le|examen|فرض|امتحان|qcm/i.test(title)
  ) {
    return 'homework';
  }

  return 'course';
};

/**
 * Resolves the accurate kind of a class program item (healing legacy items saved as type='course'
 * whose title or linked lesson is actually a Série, Devoir, DEVOIR PRIME, or Résumé).
 */
export const resolveProgramItemKind = (item, linkedLesson = null) => {
  if (!item) return 'course';
  const title = String(item.title || '');
  const rawDocType = String(item.docType || '').toLowerCase().trim();
  const rawType = String(item.type || '').toLowerCase().trim();

  if (
    rawDocType === 'devoir_prime' ||
    rawType === 'devoir_prime' ||
    title.toUpperCase().includes('PRIME')
  ) {
    return 'devoir_prime';
  }

  if (linkedLesson) {
    const lessonKind = classifyDocumentKind(linkedLesson);
    if (lessonKind !== 'course') return lessonKind;
  }

  if (rawType === 'custom' && !item.lessonId) {
    if (/devoir|contr[ôo]le|examen|فرض|امتحان/i.test(title)) return 'homework';
    if (/s[ée]rie|exercices?|سلسلة|تمارين/i.test(title)) return 'exercises';
    return 'custom';
  }

  if (rawDocType === 'exercises' || rawType === 'exercises' || rawType === 'series' || /s[ée]rie|exercices?|fiches?\s*td|سلسلة|تمارين/i.test(title)) {
    return 'exercises';
  }
  if (rawDocType === 'homework' || rawType === 'homework' || rawType === 'exam' || /devoir|contr[ôo]le|examen|فرض|امتحان/i.test(title)) {
    return 'homework';
  }
  if (rawDocType === 'summary' || rawType === 'summary' || /r[ée]sum[ée]|ملخص/i.test(title)) {
    return 'summary';
  }
  if (rawDocType === 'ebook' || rawType === 'ebook') return 'ebook';
  if (rawDocType === 'concours' || rawType === 'concours') return 'concours';
  if (rawDocType === 'national' || rawType === 'national') return 'national';

  return 'course';
};

/**
 * Maps a program item kind to its Logbook pedagogical component ('Cours' | 'Exercices' | 'Contrôle').
 */
export const getProgramItemComponent = (item, linkedLesson = null) => {
  const kind = resolveProgramItemKind(item, linkedLesson);
  if (kind === 'devoir_prime' || kind === 'homework' || kind === 'national' || kind === 'concours') {
    return 'Contrôle';
  }
  if (kind === 'exercises') {
    return 'Exercices';
  }
  return 'Cours';
};

/**
 * Returns badge styling, icon, and localized label for a program item.
 */
export const getProgramItemBadge = (item, linkedLesson = null, isArMode = false) => {
  const kind = resolveProgramItemKind(item, linkedLesson);
  switch (kind) {
    case 'devoir_prime':
      return {
        kind,
        icon: '⭐',
        label: isArMode ? '⭐ فرض PRIME' : '⭐ DEVOIR PRIME',
        color: '#d97706',
        bg: 'rgba(245, 158, 11, 0.14)',
      };
    case 'homework':
      return {
        kind,
        icon: '📑',
        label: isArMode ? 'فرض محروس' : 'DEVOIR',
        color: 'var(--danger)',
        bg: 'rgba(239, 68, 68, 0.08)',
      };
    case 'exercises':
      return {
        kind,
        icon: '📝',
        label: isArMode ? 'سلسلة تمارين' : 'SÉRIE',
        color: '#d97706',
        bg: 'rgba(245, 158, 11, 0.10)',
      };
    case 'summary':
      return {
        kind,
        icon: '📋',
        label: isArMode ? 'ملخص' : 'RÉSUMÉ',
        color: '#0284c7',
        bg: 'rgba(2, 132, 199, 0.12)',
      };
    case 'ebook':
      return {
        kind,
        icon: '📚',
        label: 'E-BOOK',
        color: '#0284c7',
        bg: 'rgba(2, 132, 199, 0.12)',
      };
    case 'national':
    case 'concours':
      return {
        kind,
        icon: '🎓',
        label: kind === 'national' ? (isArMode ? 'وطني' : 'NATIONAL') : (isArMode ? 'مباراة' : 'CONCOURS'),
        color: 'var(--emerald)',
        bg: 'rgba(16, 185, 129, 0.10)',
      };
    case 'custom':
      return {
        kind,
        icon: '📌',
        label: isArMode ? 'نشاط مخصص' : 'PERSO',
        color: 'var(--text-muted)',
        bg: 'rgba(255, 255, 255, 0.05)',
      };
    default:
      return {
        kind: 'course',
        icon: '📖',
        label: isArMode ? 'درس' : 'COURS',
        color: 'var(--violet)',
        bg: 'rgba(99, 102, 241, 0.08)',
      };
  }
};

export const getSectionKey = (sec, idx) => (sec?.id ? String(sec.id) : `sec_idx_${idx}`);

export const getNormalizedLessonSections = (lesson) => {
  if (!lesson) return [];
  if (Array.isArray(lesson.content?.sections) && lesson.content.sections.length > 0) {
    return lesson.content.sections;
  }
  const dpExs = lesson.content?.devoir_prime_exercises || lesson.devoir_prime_exercises || [];
  if (Array.isArray(dpExs) && dpExs.length > 0) {
    return dpExs.map((ex, idx) => ({
      id: ex.id || `dp_ex_${idx}`,
      title: ex.title ? (ex.title.startsWith('**') ? ex.title : `**${ex.title}**`) : `**Exercice ${idx + 1}**`,
      content: ex.preamble || '',
      type: 'exercise',
    }));
  }
  return [];
};

/**
 * Computes section coverage for a specific lesson/program item strictly scoped to that class and lesson,
 * preventing section titles (e.g. "Exercice 1") from bleeding across different lessons or series.
 */
export const computeLessonCoverage = ({
  entries = [],
  classId = null,
  lessonId = null,
  programItemId = null,
  excludeEntryId = null,
} = {}) => {
  const coveredIds = new Set();
  const coveredTitlesLegacy = new Set();
  const coveredHeaders = new Set();

  (entries || []).forEach(e => {
    if (!e || e.isHoliday || e.isAbsence || e.isHolidayEntry || e.isAbsenceEntry) return;
    if (excludeEntryId && String(e.id) === String(excludeEntryId)) return;
    if (classId && e.classId && String(e.classId) !== String(classId)) return;

    const matchesLesson = lessonId && e.lessonId && String(e.lessonId) === String(lessonId);
    const matchesProgItem = programItemId && e.selectedProgramItemId && String(e.selectedProgramItemId) === String(programItemId);
    if (!matchesLesson && !matchesProgItem) return;

    const hasIds = Array.isArray(e.selectedSectionIds) && e.selectedSectionIds.length > 0;
    if (hasIds) {
      e.selectedSectionIds.forEach(id => coveredIds.add(String(id)));
    }
    if (Array.isArray(e.selectedSections)) {
      e.selectedSections.forEach(title => {
        coveredHeaders.add(title);
        if (!hasIds) {
          coveredTitlesLegacy.add(title);
        }
      });
    }
  });

  return {
    coveredIds,
    coveredTitlesLegacy,
    coveredHeaders,
    isSectionCovered: (sec, idx) => {
      const key = getSectionKey(sec, idx);
      if (coveredIds.has(key)) return true;
      if (sec?.title && coveredTitlesLegacy.has(sec.title)) return true;
      return false;
    },
    isHeaderCovered: (headerTitle) => {
      if (!headerTitle) return false;
      return coveredIds.has(`axe::${headerTitle}`) || coveredHeaders.has(headerTitle);
    },
  };
};

/**
 * Computes the unified completion status of a class program item against logbook entries
 * AND optional per-class manual completion overrides (never erases or alters logbook data).
 */
export const computeProgramItemStatus = (
  item,
  { lessons = [], entries = [], classId = null, isArMode = false, completionMap = null } = {}
) => {
  const notStarted = {
    label: isArMode ? 'لم يبدأ' : 'Non commencé',
    color: 'var(--text-muted)',
    bg: 'rgba(100, 116, 139, 0.08)',
    isDone: false,
    isInProgress: false,
    isManualOverride: false,
    manualStatus: null,
    count: 0,
    total: 0,
    pct: 0,
    sessionsCount: 0,
  };
  const done = (total = 1, sessionsCount = 0, isManualOverride = false) => ({
    label: isManualOverride
      ? (isArMode ? 'مكتمل (يدوي)' : 'Terminé')
      : (isArMode ? 'مكتمل' : 'Terminé'),
    color: 'var(--emerald)',
    bg: 'rgba(16, 185, 129, 0.11)',
    isDone: true,
    isInProgress: false,
    isManualOverride,
    manualStatus: isManualOverride ? 'done' : null,
    count: total,
    total,
    pct: 100,
    sessionsCount,
  });

  if (!item) return notStarted;

  const classEntries = (entries || []).filter(e =>
    e && !e.isHoliday && !e.isAbsence && !e.isHolidayEntry && !e.isAbsenceEntry &&
    (!classId || !e.classId || String(e.classId) === String(classId))
  );

  const cleanTitle = formatPlainSelectTitle(item.title || '').toLowerCase();
  const matchedEntries = classEntries.filter(e =>
    (e.selectedProgramItemId && String(e.selectedProgramItemId) === String(item.id)) ||
    (item.lessonId && e.lessonId && String(e.lessonId) === String(item.lessonId)) ||
    (cleanTitle && e.customContent && formatPlainSelectTitle(e.customContent).toLowerCase().includes(cleanTitle))
  );
  const sessionsCount = matchedEntries.length;

  // Compute natural logbook status first
  let autoStatus;

  if (item.type === 'custom' || !item.lessonId) {
    autoStatus = sessionsCount > 0 ? done(1, sessionsCount, false) : { ...notStarted, sessionsCount };
  } else {
    const lesson = (lessons || []).find(l => String(l.id) === String(item.lessonId));
    if (!lesson) {
      autoStatus = sessionsCount > 0 ? done(1, sessionsCount, false) : { ...notStarted, sessionsCount };
    } else {
      const sections = getNormalizedLessonSections(lesson);
      if (sections.length === 0) {
        autoStatus = sessionsCount > 0 ? done(1, sessionsCount, false) : { ...notStarted, sessionsCount };
      } else {
        const coverage = computeLessonCoverage({
          entries: classEntries,
          classId,
          lessonId: item.lessonId,
          programItemId: item.id,
        });
        const completedCount = sections.filter((sec, idx) => coverage.isSectionCovered(sec, idx)).length;
        const pct = Math.round((completedCount / sections.length) * 100);

        if (completedCount === sections.length) {
          autoStatus = done(sections.length, sessionsCount, false);
        } else if (completedCount > 0) {
          autoStatus = {
            label: isArMode ? `قيد الإنجاز (${completedCount}/${sections.length})` : `En cours (${completedCount}/${sections.length})`,
            color: 'var(--violet)',
            bg: 'rgba(99, 102, 241, 0.1)',
            isDone: false,
            isInProgress: true,
            isManualOverride: false,
            manualStatus: null,
            count: completedCount,
            total: sections.length,
            pct,
            sessionsCount,
          };
        } else {
          autoStatus = { ...notStarted, total: sections.length, sessionsCount };
        }
      }
    }
  }

  // Apply per-class manual status override if set (preserves auto logbook count/total metadata)
  const overrideEntry = completionMap && item.id ? completionMap[item.id] : null;
  const overrideStatus = typeof overrideEntry === 'string' ? overrideEntry : overrideEntry?.status;
  if (overrideStatus === 'done') {
    return {
      ...autoStatus,
      label: isArMode ? 'مكتمل ✓' : 'Terminé',
      color: 'var(--emerald)',
      bg: 'rgba(16, 185, 129, 0.12)',
      isDone: true,
      isInProgress: false,
      isManualOverride: true,
      manualStatus: 'done',
      pct: 100,
    };
  }
  if (overrideStatus === 'in_progress') {
    return {
      ...autoStatus,
      label: autoStatus.total > 0
        ? (isArMode ? `قيد الإنجاز (${autoStatus.count}/${autoStatus.total})` : `En cours (${autoStatus.count}/${autoStatus.total})`)
        : (isArMode ? 'قيد الإنجاز' : 'En cours'),
      color: 'var(--violet)',
      bg: 'rgba(99, 102, 241, 0.11)',
      isDone: false,
      isInProgress: true,
      isManualOverride: true,
      manualStatus: 'in_progress',
      pct: autoStatus.pct > 0 ? autoStatus.pct : 50,
    };
  }

  return autoStatus;
};

// ── Text normalization for smart Periodic Distribution <-> Library matching ──
const STOP_WORDS = new Set([
  'chapitre', 'cours', 'lecon', 'lecons', 'serie', 'exercices', 'exercice', 'resume',
  'de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'un', 'une', 'au', 'aux', 'sur', 'dans',
  'درس', 'سلسلة', 'تمارين', 'ملخص', 'في', 'من', 'على', 'و', 'الفرض', 'رقم',
]);

export const tokenizePedagogicalTitle = (raw = '') => {
  const cleaned = formatPlainSelectTitle(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok));
};

export const computeTitleSimilarity = (a, b) => {
  const ta = tokenizePedagogicalTitle(a);
  const tb = tokenizePedagogicalTitle(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const setA = new Set(ta);
  const setB = new Set(tb);
  let overlap = 0;
  setA.forEach((tok) => {
    if (setB.has(tok)) overlap += 1;
  });
  const minLen = Math.min(setA.size, setB.size);
  const unionLen = new Set([...setA, ...setB]).size;
  // Blend containment + Jaccard so "Chapitre 1 : Continuité d'une fonction" matches "Limites et continuité"
  return 0.6 * (overlap / minLen) + 0.4 * (overlap / unionLen);
};

/**
 * Finds the best matching unlinked course/homework document in the library for a given slot title.
 */
export const findBestMatchingDocument = (slotTitle, candidates = [], preferredKind = 'course', usedIds = new Set()) => {
  let best = null;
  let bestScore = 0;
  for (const doc of candidates) {
    if (!doc || !doc.id || usedIds.has(String(doc.id))) continue;
    const docKind = classifyDocumentKind(doc);
    if (preferredKind === 'course' && !['course', 'summary'].includes(docKind)) continue;
    if (preferredKind === 'homework' && !['homework', 'devoir_prime', 'national'].includes(docKind)) continue;
    const score = computeTitleSimilarity(slotTitle, doc.title || '');
    const kindBonus = docKind === preferredKind ? 0.08 : 0;
    const total = score + kindBonus;
    if (score >= 0.42 && total > bestScore) {
      bestScore = total;
      best = doc;
    }
  }
  return best;
};

/**
 * Generates or merges a Class Programme directly from the Moroccan Official Periodic Distribution
 * (Note 142-08: S1 & S2 lessons + DS milestones) while 100% preserving existing item IDs,
 * document associations, and every Logbook entry link!
 */
export const buildProgramFromAnnualDistribution = ({
  classObj,
  existingProgram = [],
  availableLessons = [],
  includeExams = true,
  autoLinkDocs = true,
  mode = 'merge', // 'merge' | 'reorder'
  academicYear = null,
} = {}) => {
  const trackId = normalizeLevel(classObj?.level || '2bac_pc_svt');
  const isAr = String(classObj?.language || 'fr').toLowerCase() === 'ar';
  const nowYear = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const resolvedYear = academicYear || (month >= 9 ? `${nowYear}/${nowYear + 1}` : `${nowYear - 1}/${nowYear}`);

  const plan = buildAnnualPlan({ trackId, academicYear: resolvedYear });
  const levelDocs = (availableLessons || []).filter((l) => matchesClassLevel(l, classObj));

  // Build ordered official slots (interlacing S1/S2 lessons + DS milestones in chronological week order)
  const officialSlots = [];
  ['S1', 'S2'].forEach((semKey) => {
    const sem = plan?.semesters?.[semKey];
    if (!sem) return;
    const semEvents = [];

    (sem.lessons || []).forEach((lesson, idx) => {
      semEvents.push({
        sortWeek: Number(lesson.startWeek || idx + 1),
        sortSub: 0,
        slotId: `${semKey}_${lesson.id || `L${idx + 1}`}`,
        semester: semKey,
        type: 'course',
        docType: 'course',
        title: isAr ? (lesson.titleAr || lesson.titleFr) : (lesson.titleFr || lesson.titleAr),
        altTitle: isAr ? (lesson.titleFr || '') : (lesson.titleAr || ''),
        plannedHours: Number(lesson.hours || 0),
        weekRange: lesson.startWeek === lesson.endWeek
          ? `Sem. ${lesson.startWeek}`
          : `Sem. ${lesson.startWeek}–${lesson.endWeek}`,
      });
    });

    if (includeExams) {
      (sem.exams || []).forEach((ex) => {
        semEvents.push({
          sortWeek: Number(ex.dsWeek || 99),
          sortSub: 1,
          slotId: `${semKey}_DS${ex.num}`,
          semester: semKey,
          type: 'homework',
          docType: 'homework',
          title: isAr
            ? `الفرض المحروس رقم ${ex.num} (${semKey === 'S1' ? 'الدورة الأولى' : 'الدورة الثانية'})`
            : `Devoir Surveillé n°${ex.num} (${semKey})`,
          altTitle: isAr ? `Devoir Surveillé n°${ex.num} (${semKey})` : `الفرض المحروس رقم ${ex.num}`,
          plannedHours: Number(ex.durationHours || 2),
          weekRange: ex.dsWeek ? `Sem. ${ex.dsWeek}` : '',
        });
      });
    }

    semEvents.sort((a, b) => (a.sortWeek - b.sortWeek) || (a.sortSub - b.sortSub));
    officialSlots.push(...semEvents);
  });

  const existingCopy = (existingProgram || []).map((item) => ({ ...item }));
  const usedExistingIndexes = new Set();
  const usedLessonIds = new Set(existingCopy.map((it) => it.lessonId).filter(Boolean).map(String));

  const findExistingMatchIdx = (slot) => {
    // 1. Exact annualSlotId match
    const bySlot = existingCopy.findIndex(
      (it, i) => !usedExistingIndexes.has(i) && it.annualSlotId && it.annualSlotId === slot.slotId
    );
    if (bySlot !== -1) return bySlot;

    // 2. Title similarity match (same kind)
    let bestIdx = -1;
    let bestSim = 0;
    existingCopy.forEach((it, i) => {
      if (usedExistingIndexes.has(i)) return;
      const itKind = resolveProgramItemKind(it);
      const isCompatible = slot.type === 'homework'
        ? ['homework', 'devoir_prime'].includes(itKind)
        : ['course', 'summary'].includes(itKind);
      if (!isCompatible) return;
      const sim = Math.max(
        computeTitleSimilarity(slot.title, it.title || ''),
        slot.altTitle ? computeTitleSimilarity(slot.altTitle, it.title || '') : 0
      );
      if (sim >= 0.48 && sim > bestSim) {
        bestSim = sim;
        bestIdx = i;
      }
    });
    return bestIdx;
  };

  let addedCount = 0;
  let enrichedCount = 0;
  let autoLinkedCount = 0;

  const builtOfficialItems = officialSlots.map((slot, sIdx) => {
    const matchIdx = findExistingMatchIdx(slot);
    if (matchIdx !== -1) {
      usedExistingIndexes.add(matchIdx);
      enrichedCount += 1;
      const existing = existingCopy[matchIdx];
      let nextLessonId = existing.lessonId || null;
      let nextDocType = existing.docType || slot.docType;

      if (!nextLessonId && autoLinkDocs) {
        const matchedDoc = findBestMatchingDocument(slot.title, levelDocs, slot.type, usedLessonIds);
        if (matchedDoc) {
          nextLessonId = matchedDoc.id;
          nextDocType = classifyDocumentKind(matchedDoc);
          usedLessonIds.add(String(matchedDoc.id));
          autoLinkedCount += 1;
        }
      }

      return {
        ...existing,
        // Preserve existing.id & existing.title & existing.lessonId to keep 100% of Logbook links intact!
        lessonId: nextLessonId,
        docType: nextDocType,
        semester: existing.semester || slot.semester,
        plannedHours: existing.plannedHours || slot.plannedHours,
        weekRange: existing.weekRange || slot.weekRange,
        annualSlotId: slot.slotId,
      };
    }

    addedCount += 1;
    let linkedDoc = null;
    if (autoLinkDocs) {
      linkedDoc = findBestMatchingDocument(slot.title, levelDocs, slot.type, usedLessonIds);
      if (linkedDoc) {
        usedLessonIds.add(String(linkedDoc.id));
        autoLinkedCount += 1;
      }
    }

    return {
      id: `prog_ann_${slot.slotId}_${Date.now().toString(36)}_${sIdx}`,
      type: slot.type,
      docType: linkedDoc ? classifyDocumentKind(linkedDoc) : slot.docType,
      title: slot.title,
      lessonId: linkedDoc ? linkedDoc.id : null,
      semester: slot.semester,
      plannedHours: slot.plannedHours,
      weekRange: slot.weekRange,
      annualSlotId: slot.slotId,
      fromDistribution: true,
    };
  });

  // Unmatched existing items (series, résumés, custom sessions...) are ALWAYS preserved!
  const remainingExisting = existingCopy.filter((_, idx) => !usedExistingIndexes.has(idx));

  let nextProgram;
  if (mode === 'reorder') {
    nextProgram = [...builtOfficialItems, ...remainingExisting];
  } else {
    // 'merge': keep existing items in their exact current positions (enriched with S1/S2 metadata),
    // and append only newly imported official slots
    const updatedExistingMap = new Map();
    builtOfficialItems.forEach((it) => {
      if (existingCopy.some((ex) => ex.id === it.id)) {
        updatedExistingMap.set(it.id, it);
      }
    });
    const mergedExisting = existingCopy.map((ex) => updatedExistingMap.get(ex.id) || ex);
    const newlyAdded = builtOfficialItems.filter((it) => !updatedExistingMap.has(it.id));
    nextProgram = [...mergedExisting, ...newlyAdded];
  }

  return {
    nextProgram,
    stats: {
      addedCount,
      enrichedCount,
      autoLinkedCount,
      preservedExtraCount: remainingExisting.length,
      totalCount: nextProgram.length,
    },
  };
};

/**
 * Canonical storage key for a level-scoped Programme (e.g. "2bac_pc_svt__fr" or "2bac_pc_svt__ar").
 * Returns '' if the class/level input has no assigned level.
 */
export const getClassProgramKey = (classOrLevel, languageOverride = null) => {
  const isObj = Boolean(classOrLevel && typeof classOrLevel === 'object');
  const rawLevel = String(isObj ? (classOrLevel.level || '') : (classOrLevel || '')).trim();
  if (!rawLevel) return '';
  const normLevel = normalizeLevel(rawLevel);
  const rawLang = languageOverride ?? (isObj ? classOrLevel.language : 'fr');
  const lang = String(rawLang || 'fr').toLowerCase().trim() === 'ar' ? 'ar' : 'fr';
  return `${normLevel}__${lang}`;
};

/**
 * One-time migration helper: picks the richest legacy class program list and appends any unique
 * items from peer classes of the same level+language without losing any planned activities.
 */
export const mergeLegacyProgramLists = (lists = []) => {
  const validLists = (lists || [])
    .filter((arr) => Array.isArray(arr) && arr.length > 0)
    .sort((a, b) => b.length - a.length);
  if (validLists.length === 0) return [];

  const result = [];
  const seenKeys = new Set();

  for (const list of validLists) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const dedupeKey = item.lessonId
        ? `lesson:${String(item.lessonId)}`
        : `title:${formatPlainSelectTitle(item.title || '').toLowerCase()}`;
      if (!dedupeKey || seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      result.push(item);
    }
  }

  return result;
};
