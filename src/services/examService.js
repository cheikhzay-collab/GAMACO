// src/services/examService.js
// High-performance multi-tiered CRUD for exams with SWR caching and projection optimization.
// Native MySQL / LocalDb API -> LocalStorage -> Seed Fallback.

import { localDb } from '../lib/localDbClient';
import { queryCache } from './queryCache';
import { mapLegacySchoolToLevel } from '../utils/levelHelpers';
import { normalizeScoring } from '../utils/qcmScoring';

const STORAGE_KEY = 'lconq_exams_db';

const INITIAL_SEED_EXAMS = [
  {
    id: "QVVOBFE7",
    name: "Concours Médecine / Pharmacie 2024",
    school: "Médecine / Pharmacie",
    level: "2bac_pc_svt",
    year: "2024",
    tier: "freemium",
    isActive: true,
    isArchived: false,
    dateAdded: "2026-07-01T00:00:00.000Z",
    questions: Array.from({ length: 20 }, (_, i) => {
      const answers = ["C", "A", "B", "D", "C", "A", "E", "B", "C", "D", "B", "B", "A", "C", "D", "E", "B", "A", "D", "C"];
      const topics = ["Analyse", "Géométrie", "Algèbre", "Physique", "Chimie"];
      const optTexts = ["Option A", "Option B", "Option C", "Option D", "Option E"];
      return {
        id: `qvvobfe7-q-${i + 1}`,
        question: `Question ${i + 1} de concours Médecine/Pharmacie`,
        topic: topics[i % topics.length],
        correct_answer: answers[i],
        options: optTexts.map((txt, oIdx) => ({
          id: ["A", "B", "C", "D", "E"][oIdx],
          text: txt
        }))
      };
    })
  }
];

const getLocalStorageExams = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch (e) {
    return null;
  }
};

const saveLocalStorageExams = (exams) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(exams));
  } catch (e) {
    console.warn('[LocalStorage] Failed to save exams:', e);
  }
};

// Helper to map DB columns to exam fields
const mapDBToExam = (row) => {
  if (!row) return null;
  const determinedLevel = row.level || mapLegacySchoolToLevel(row.school) || null;
  return {
    id: row.id,
    name: row.name,
    school: row.school,
    level: determinedLevel,
    year: row.year,
    tier: row.tier || 'freemium',
    ...(row.difficulty ? { difficulty: row.difficulty } : {}),
    ...(row.scoring && typeof row.scoring === 'object' ? { scoring: normalizeScoring(row.scoring) } : {}),
    questions: Array.isArray(row.questions) ? row.questions : [],
    questionsCount: row.questions_count !== undefined 
      ? row.questions_count 
      : (Array.isArray(row.questions) ? row.questions.length : 0),
    pdfUrl: row.pdf_url || row.pdfUrl || null,
    isActive: row.is_active !== undefined ? row.is_active : (row.isActive !== undefined ? row.isActive : true),
    isArchived: row.is_archived !== undefined ? row.is_archived : (row.isArchived !== undefined ? row.isArchived : false),
    dateAdded: row.date_added || row.dateAdded || row.created_at,
    updatedAt: row.updated_at || row.updatedAt,
  };
};

// ─── Read ─────────────────────────────────────────────────────────────────────

/**
 * Fetch ALL exams (metadata-only for ultra-fast list & overview rendering)
 */
export const getAllExams = async (options = {}) => {
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache('exams_all', async () => {
    // 1. Local Companion DB API
    try {
      const data = await localDb.get('/exams', { fresh: forceRefresh });
      if (Array.isArray(data) && data.length > 0) {
        const mapped = data.map(mapDBToExam);
        saveLocalStorageExams(mapped);
        return mapped;
      }
    } catch (_) {}

    // 2. LocalStorage fallback
    const cache = getLocalStorageExams();
    if (cache && cache.length > 0) {
      return cache.map(mapDBToExam);
    }

    // 4. Initial seed fallback
    saveLocalStorageExams(INITIAL_SEED_EXAMS);
    return INITIAL_SEED_EXAMS.map(mapDBToExam);
  }, {
    forceRefresh,
    staleTime: 1000 * 60 * 3,
    cacheTime: 1000 * 60 * 30
  });
};

/**
 * Fetch only active, non-archived exams (student view).
 */
export const getActiveExams = async (options = {}) => {
  const exams = await getAllExams(options);
  return exams.filter(e => e.isActive && !e.isArchived);
};

/**
 * Fetch a single exam by ID (Loads full details + questions).
 */
export const getExamById = async (examId, options = {}) => {
  if (!examId) return null;
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache(`exam_detail_${examId}`, async () => {
    // 1. Try Local Companion API
    try {
      const data = await localDb.get(`/exams/${encodeURIComponent(examId)}`, { fresh: forceRefresh });
      if (data) return mapDBToExam(data);
    } catch {}

    // 3. Try LocalStorage cached list
    const cachedList = getLocalStorageExams() || [];
    const found = cachedList.find(e => e.id === examId);
    if (found && found.questions && found.questions.length > 0) {
      return mapDBToExam(found);
    }

    // 4. Fallback to initial seed
    const seed = INITIAL_SEED_EXAMS.find(e => e.id === examId);
    return seed ? mapDBToExam(seed) : (found ? mapDBToExam(found) : null);
  }, {
    forceRefresh,
    staleTime: 1000 * 60 * 5,
    cacheTime: 1000 * 60 * 60
  });
};

/**
 * Fetch only the questions array of a single exam.
 */
export const getExamQuestionsOnly = async (examId) => {
  const exam = await getExamById(examId);
  return exam ? (exam.questions || []) : [];
};

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Add a new exam.
 */
export const addExam = async (examData) => {
  const id = examData.id || Math.random().toString(36).substring(2, 11).toUpperCase();
  const now = new Date().toISOString();
  const determinedLevel = examData.level || mapLegacySchoolToLevel(examData.school) || null;
  const questionsList = Array.isArray(examData.questions) ? examData.questions : [];

  const newExam = {
    id,
    name: examData.name,
    school: examData.school,
    level: determinedLevel,
    year: examData.year,
    tier: examData.tier || 'freemium',
    ...(examData.difficulty ? { difficulty: examData.difficulty } : {}),
    ...(examData.scoring && typeof examData.scoring === 'object' ? { scoring: normalizeScoring(examData.scoring) } : {}),
    questions: questionsList,
    questionsCount: questionsList.length,
    pdfUrl: examData.pdfUrl || null,
    isActive: examData.isActive !== undefined ? examData.isActive : true,
    isArchived: examData.isArchived !== undefined ? examData.isArchived : false,
    dateAdded: examData.dateAdded || now,
    updatedAt: now
  };

  // 1. Persist to server database FIRST — never silently swallow persistence failures
  let savedExam = newExam;
  try {
    const res = await localDb.post('/exams', newExam);
    if (res?.exam && typeof res.exam === 'object') {
      savedExam = mapDBToExam({ ...newExam, ...res.exam });
    }
  } catch (err) {
    console.error('[examService] addExam server save failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour enregistrer ce QCM dans la base de données.', { cause: err });
    }
    throw new Error(err?.message || "Impossible d'enregistrer le QCM dans la base de données.", { cause: err });
  }

  const savedId = savedExam.id || id;

  // 2. Invalidate list cache AFTER server write succeeds (never re-fetch stale data beforehand)
  queryCache.invalidate('exams_all');
  queryCache.set(`exam_detail_${savedId}`, savedExam);

  // 3. Update LocalStorage cache directly from existing local copy
  const existingLocal = (getLocalStorageExams() || []).filter(e => e && e.id !== savedId);
  existingLocal.unshift(savedExam);
  saveLocalStorageExams(existingLocal);

  return savedId;
};

/**
 * Update specific fields of an exam.
 */
export const updateExam = async (examId, updates) => {
  const now = new Date().toISOString();

  // 1. Load the latest exam record (server first, fallback to local cache)
  let baseExam = null;
  try {
    baseExam = await localDb.get(`/exams/${encodeURIComponent(examId)}`, { fresh: true });
  } catch (_) {}

  const localList = getLocalStorageExams() || [];
  const localIdx = localList.findIndex(e => e && e.id === examId);
  if (!baseExam && localIdx !== -1) {
    baseExam = localList[localIdx];
  }

  const determinedLevel = updates.level !== undefined
    ? updates.level
    : (updates.school ? mapLegacySchoolToLevel(updates.school) : baseExam?.level);

  const merged = {
    ...(baseExam || { id: examId }),
    ...updates,
    id: examId,
    ...(updates.scoring && typeof updates.scoring === 'object' ? { scoring: normalizeScoring(updates.scoring) } : {}),
    ...(determinedLevel !== undefined ? { level: determinedLevel } : {}),
    ...(Array.isArray(updates.questions) ? { questionsCount: updates.questions.length } : {}),
    updatedAt: now
  };

  // 2. Persist to server database FIRST
  try {
    await localDb.post('/exams', merged);
  } catch (err) {
    console.error('[examService] updateExam server save failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour modifier ce QCM.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible de mettre à jour le QCM dans la base de données.', { cause: err });
  }

  // 3. Invalidate caches AFTER server write succeeds
  queryCache.invalidate('exams_all');
  queryCache.set(`exam_detail_${examId}`, mapDBToExam(merged));

  if (localIdx !== -1) {
    localList[localIdx] = mapDBToExam(merged);
  } else {
    localList.unshift(mapDBToExam(merged));
  }
  saveLocalStorageExams(localList);
};

/**
 * Toggle active status of an exam.
 */
export const toggleExamStatus = async (examId, currentStatus) => {
  return updateExam(examId, { isActive: !currentStatus });
};

/**
 * Toggle archive status of an exam.
 */
export const toggleArchiveExam = async (examId, currentArchived) => {
  return updateExam(examId, { isArchived: !currentArchived });
};

/**
 * Permanently delete an exam from MySQL and local cache.
 */
export const deleteExam = async (examId) => {
  if (!examId) throw new Error('Identifiant de QCM manquant.');

  try {
    await localDb.delete('/exams', examId);
  } catch (err) {
    console.error('[examService] deleteExam MySQL delete failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour supprimer l\'examen de la base de données.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible de supprimer l\'examen de la base de données.', { cause: err });
  }

  queryCache.invalidate('exams_all');
  queryCache.invalidate(`exam_detail_${examId}`);

  const localExams = getLocalStorageExams() || [];
  const filtered = localExams.filter(e => e && e.id !== examId);
  saveLocalStorageExams(filtered);
};
