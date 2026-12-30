import { validateExercisePoints, extractPointsFromText } from '../utils/scoreBalancingValidator.js';
import { buildUnifiedSectionText, HOMEWORK_POINTS_REGEX } from '../utils/mathEnvHelper.js';

const API_BASE = '/api';

/**
 * Retrieve all grades or filter by lesson_id / class_id
 */
export async function getGrades(params = {}) {
  try {
    const query = new URLSearchParams(params).toString();
    const res = await fetch(`${API_BASE}/grades${query ? '?' + query : ''}`);
    if (res.ok) {
      const data = await res.json();
      try {
        localStorage.setItem('grades_cache', JSON.stringify(data));
      } catch (_) {}
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.warn('[gradeService] getGrades fetch failed, using cache:', err.message);
  }

  // Fallback to cache
  try {
    const cached = localStorage.getItem('grades_cache');
    if (cached) {
      const list = JSON.parse(cached);
      if (params.lesson_id || params.lessonId) {
        const lid = params.lesson_id || params.lessonId;
        return list.filter(g => g.lesson_id === lid || g.lessonId === lid);
      }
      return Array.isArray(list) ? list : [];
    }
  } catch (_) {}

  return [];
}

/**
 * Retrieve a grade sheet by lesson ID
 */
export async function getGradeByLessonId(lessonId) {
  if (!lessonId) return null;
  const list = await getGrades({ lesson_id: lessonId });
  return list.find(g => g.lesson_id === lessonId || g.lessonId === lessonId) || null;
}

/**
 * Save or update a points table / grade record in database
 */
export async function saveGrade(gradeData) {
  if (!gradeData) throw new Error('Missing grade data');
  const payload = {
    ...gradeData,
    id: gradeData.id || (gradeData.lesson_id ? `GRADE-L-${gradeData.lesson_id}` : `GRADE-${Math.random().toString(36).substring(2, 10).toUpperCase()}`),
    updatedAt: new Date().toISOString()
  };

  try {
    const res = await fetch(`${API_BASE}/grades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const data = await res.json();
      const saved = data.grade || payload;
      // Update cache
      updateLocalCache(saved);
      return saved;
    }
  } catch (err) {
    console.warn('[gradeService] saveGrade fetch failed, saving to cache:', err.message);
  }

  updateLocalCache(payload);
  return payload;
}

/**
 * Delete a grade record by ID or lessonId
 */
export async function deleteGrade(id) {
  if (!id) return false;
  try {
    await fetch(`${API_BASE}/grades?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch (_) {}

  try {
    const cached = localStorage.getItem('grades_cache');
    if (cached) {
      const list = JSON.parse(cached).filter(g => g.id !== id && g.lesson_id !== id && g.lessonId !== id);
      localStorage.setItem('grades_cache', JSON.stringify(list));
    }
  } catch (_) {}
  return true;
}

/**
 * Helper: updates local cache of grades
 */
function updateLocalCache(item) {
  try {
    const raw = localStorage.getItem('grades_cache');
    const list = raw ? JSON.parse(raw) : [];
    const idx = list.findIndex(g => g.id === item.id || (item.lesson_id && (g.lesson_id === item.lesson_id || g.lessonId === item.lesson_id)));
    if (idx > -1) list[idx] = { ...list[idx], ...item };
    else list.unshift(item);
    localStorage.setItem('grades_cache', JSON.stringify(list));
  } catch (_) {}
}

/**
 * Parse inline question points from a section's unified text using the exact same rules
 * as Homework rendering (`(0.75 pt)`, `(1.5 pts)`, `(1 ن)`, `1) (0.5)`).
 */
export function parseLiveQuestionPointsFromSection(sec) {
  const rawBase = buildUnifiedSectionText(sec) || '';
  const parts = String(rawBase).split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
  const rawText = parts
    .map((part, idx) =>
      idx % 2 === 1
        ? part.replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi, '\n')
        : part.replace(/\\n/g, '\n')
    )
    .join('')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = rawText.split('\n');
  const parenthesizedNumRegex = /^(\s*(?:\*\*)?(?:\d+|[a-zA-Z\u0623-\u064A])[.)]\s*(?:\*\*)?)\(([\d.,]+)\)/;
  const questionPrefixRegex = /^\s*(?:\*\*)?(\d+\s*[.)]\s*[a-zA-Z\u0623-\u064A][.)]?|\d+[.)]|[a-zA-Z\u0623-\u064A][.)-])/;

  const questions = [];
  let sum = 0;

  lines.forEach((rawLine) => {
    const cleanLine = rawLine.trim();
    if (!cleanLine) return;

    let val = null;
    const m = cleanLine.match(HOMEWORK_POINTS_REGEX);
    if (m) {
      val = parseFloat(m[1].replace(',', '.'));
    } else {
      const pm = cleanLine.match(parenthesizedNumRegex);
      if (pm) {
        val = parseFloat(pm[2].replace(',', '.'));
      }
    }

    if (val !== null && !Number.isNaN(val) && val >= 0) {
      sum += val;
      const qMatch = cleanLine.match(questionPrefixRegex);
      const qLabel = qMatch
        ? qMatch[1].replace(/\*\*/g, '').replace(/[.)-]+$/, '').trim()
        : `Q${questions.length + 1}`;
      questions.push({
        num: qLabel,
        points: Math.round(val * 100) / 100,
        desc: cleanLine.replace(HOMEWORK_POINTS_REGEX, '').replace(/\*\*/g, '').trim().slice(0, 120),
      });
    }
  });

  return {
    sum: Math.round(sum * 100) / 100,
    questions,
  };
}

/**
 * Automatically extracts the full points table (جدول النقط وسلم التنقيط) from homework sections.
 * Prioritizes LIVE sum of inline question points so any edit recalculates immediately.
 */
export function extractPointsTableFromSections(sections) {
  if (!Array.isArray(sections) || sections.length === 0) return [];

  const table = [];
  sections.forEach((sec, idx) => {
    if (!sec) return;
    const rawTitle = sec.title || `Exercice ${idx + 1}`;
    const cleanTitle = rawTitle.replace(/\*\*/g, '').trim();
    const liveParsed = parseLiveQuestionPointsFromSection(sec);
    const scoreBalance = validateExercisePoints(sec);

    // 1. Live sum of inline question points takes top priority (single source of truth!)
    let secPoints = liveParsed.questions.length > 0 ? liveParsed.sum : 0;

    // 2. Fallback to declared section points or title points ONLY when no inline question points exist
    if (secPoints <= 0) {
      const declared = parseFloat(String(sec.points ?? '').replace(',', '.'));
      if (!Number.isNaN(declared) && declared > 0) {
        secPoints = Math.round(declared * 100) / 100;
      } else {
        secPoints = scoreBalance.calculatedSum || scoreBalance.declaredPoints || 0;
      }
    }
    if (secPoints <= 0) {
      const titlePts = extractPointsFromText(rawTitle);
      if (titlePts !== null) secPoints = Math.round(titlePts * 100) / 100;
    }

    const questions = liveParsed.questions.length > 0
      ? liveParsed.questions
      : (scoreBalance.subQuestions || []).map((sq, qIdx) => ({
          num: sq.number || `${qIdx + 1}`,
          points: sq.points || 0,
          desc: sq.text ? sq.text.slice(0, 120).replace(/\*\*/g, '').trim() : '',
        }));

    const subpoints = questions.map((q) => ({
      question: q.num,
      points: q.points,
    }));

    // Extract exercise display label
    let exerciseLabel = `Exercice ${idx + 1}`;
    const exMatch = cleanTitle.match(/^(?:Exercice|تمرين)\s*([IVXLCDM]+|\d+|[a-zA-Z]+)?/i);
    if (exMatch && exMatch[1]) {
      exerciseLabel = `Exercice ${exMatch[1]}`;
    }

    table.push({
      sectionId: sec.id || `sec-${idx}`,
      exercise: exerciseLabel,
      title: cleanTitle,
      points: Math.round(secPoints * 100) / 100,
      questions,
      subpoints,
    });
  });

  return table;
}

/**
 * Calculate total points from points table
 */
export function calculateTotalPointsFromTable(pointsTable) {
  if (!Array.isArray(pointsTable) || pointsTable.length === 0) return 0;
  const sum = pointsTable.reduce((total, row) => total + (parseFloat(row.points) || 0), 0);
  return Math.round(sum * 100) / 100;
}
