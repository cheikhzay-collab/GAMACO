// src/services/classService.js
// Service for managing school classes and student assignments with SWR caching & fail-safe persistence.
// Supabase -> Local Companion API -> LocalStorage -> Seed Fallback.

import { supabase } from '../lib/supabase';
import { localDb } from '../lib/localDbClient';
import { queryCache } from './queryCache';
import { getClassProgramKey, mergeLegacyProgramLists } from '../utils/programHelpers';
import initialClassesData from '../../data/classes.json';

const STORAGE_KEY = 'lconq_classes_db';
const LEVEL_PROGRAMS_STORAGE_KEY = 'lconq_level_programs_v1';

const getLocalLevelPrograms = () => {
  try {
    const raw = localStorage.getItem(LEVEL_PROGRAMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
};

const saveLocalLevelPrograms = (map) => {
  try {
    const safe = map && typeof map === 'object' && !Array.isArray(map) ? map : {};
    localStorage.setItem(LEVEL_PROGRAMS_STORAGE_KEY, JSON.stringify(safe));
  } catch (e) {
    console.warn('[LocalStorage] Failed to save level programs:', e);
  }
};

/**
 * Fetch all level-scoped Programmes from /config (level_programs), with localStorage fallback.
 */
export const getAllLevelPrograms = async (options = {}) => {
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache('level_programs_all', async () => {
    try {
      const config = await localDb.get('/config', { fresh: forceRefresh });
      const rawMap = config?.level_programs;
      if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
        const cleaned = {};
        for (const [k, v] of Object.entries(rawMap)) {
          if (k && Array.isArray(v)) cleaned[k] = v;
        }
        const mergedLocal = { ...getLocalLevelPrograms(), ...cleaned };
        saveLocalLevelPrograms(mergedLocal);
        return mergedLocal;
      }
    } catch (err) {
      console.warn('[classService] Failed to fetch level_programs from /config:', err?.message || err);
    }
    return getLocalLevelPrograms();
  }, {
    forceRefresh,
    staleTime: 1000 * 60 * 3,
    cacheTime: 1000 * 60 * 30
  });
};

/**
 * Fetch the shared Programme array for a specific level + language.
 */
export const getProgramForLevel = async (level, language = 'fr', options = {}) => {
  const key = getClassProgramKey(level, language);
  if (!key) return [];
  const all = await getAllLevelPrograms(options);
  return Array.isArray(all[key]) ? all[key] : [];
};

/**
 * Persist a level-scoped Programme (shared by all classes of the same level + language)
 * independently of class roster/grades edits.
 */
export const saveLevelProgram = async (level, language = 'fr', programItems = []) => {
  const key = getClassProgramKey(level, language);
  if (!key) {
    throw new Error('Niveau scolaire manquant pour enregistrer le programme.');
  }
  const items = Array.isArray(programItems) ? programItems : [];

  const currentMap = { ...getLocalLevelPrograms(), [key]: items };
  saveLocalLevelPrograms(currentMap);
  queryCache.set('level_programs_all', currentMap);

  try {
    await localDb.post('/config', { level_programs: { [key]: items } });
  } catch (err) {
    console.error(`[classService] saveLevelProgram(${key}) MySQL save failed:`, err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour enregistrer le programme dans la base de données.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible d\'enregistrer le programme du niveau dans la base de données.', { cause: err });
  }

  // Keep cached class list and class details in sync with the new level Programme
  const cachedClasses = getLocalStorageClasses();
  if (Array.isArray(cachedClasses) && cachedClasses.length > 0) {
    const updatedCache = cachedClasses.map((c) =>
      getClassProgramKey(c) === key ? { ...c, program: items, programLevelKey: key } : c
    );
    saveLocalStorageClasses(updatedCache);
  }
  queryCache.invalidate('classes_all');
  queryCache.invalidate('class_detail_');

  return items;
};

/**
 * Save Programme for a class by writing to its Level+Language Programme (Source of Truth).
 * Falls back to per-class storage only if the class has no assigned level.
 */
export const saveClassLevelProgram = async (classObj, programItems = []) => {
  const key = getClassProgramKey(classObj);
  if (!key) {
    if (!classObj?.id) throw new Error('Classe invalide.');
    const updated = await updateClass(classObj.id, { program: programItems });
    return updated?.program || programItems;
  }
  return saveLevelProgram(classObj.level, classObj.language || 'fr', programItems);
};

/**
 * Attach authoritative Level Programmes to a list of classes, automatically migrating any legacy
 * class-level `program` arrays into `level_programs` when a level has not yet been initialized.
 */
const hydrateClassesWithLevelPrograms = async (classesList = [], levelProgramsMap = null) => {
  const list = Array.isArray(classesList) ? classesList : [];
  if (list.length === 0) return list;

  const baseMap = levelProgramsMap && typeof levelProgramsMap === 'object'
    ? { ...levelProgramsMap }
    : { ...(await getAllLevelPrograms()) };

  // Group non-empty legacy programs by canonical level+language key
  const legacyByKey = new Map();
  for (const cls of list) {
    const key = getClassProgramKey(cls);
    if (!key) continue;
    if (Array.isArray(cls.program) && cls.program.length > 0) {
      if (!legacyByKey.has(key)) legacyByKey.set(key, []);
      legacyByKey.get(key).push(cls.program);
    }
  }

  const newlySeeded = {};
  for (const [key, legacyLists] of legacyByKey.entries()) {
    // Seed only if this level+language key has never been initialized in level_programs
    if (baseMap[key] === undefined) {
      const merged = mergeLegacyProgramLists(legacyLists);
      if (merged.length > 0) {
        baseMap[key] = merged;
        newlySeeded[key] = merged;
      }
    }
  }

  if (Object.keys(newlySeeded).length > 0) {
    saveLocalLevelPrograms(baseMap);
    queryCache.set('level_programs_all', baseMap);
    if (hasAdminSession()) {
      localDb.post('/config', { level_programs: newlySeeded }).catch((err) => {
        console.warn('[classService] Auto-migration of legacy class programs failed:', err?.message || err);
      });
    }
  }

  return list.map((cls) => {
    const key = getClassProgramKey(cls);
    if (key && Array.isArray(baseMap[key])) {
      return {
        ...cls,
        program: baseMap[key],
        programLevelKey: key,
      };
    }
    return {
      ...cls,
      program: Array.isArray(cls.program) ? cls.program : [],
      ...(key ? { programLevelKey: key } : {}),
    };
  });
};

const getLocalStorageClasses = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch (e) {
    return null;
  }
};

const saveLocalStorageClasses = (classes) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(classes));
  } catch (e) {
    console.warn('[LocalStorage] Failed to save classes:', e);
  }
};

const hasAdminSession = () => {
  try {
    const token = localStorage.getItem('auth_token') || localStorage.getItem('gamaco_auth_token');
    const rawUser = localStorage.getItem('lconq_current_user');
    if (!token || !rawUser) return false;
    const u = JSON.parse(rawUser);
    return u?.role === 'admin';
  } catch (_) {
    return false;
  }
};

/**
 * Safe one-way rescue: if a class in MySQL has an empty program ([]) while the browser's
 * localStorage already holds a non-empty program array created before the DB fix,
 * preserve it and automatically push it to MySQL so existing work is never wiped.
 */
const rescueLocalProgramsIfNeeded = async (serverClasses) => {
  const localCache = getLocalStorageClasses();
  if (!Array.isArray(localCache) || localCache.length === 0) return serverClasses;

  const localById = new Map(localCache.filter(c => c && c.id).map(c => [c.id, normalizeClass(c)]));
  const canPush = hasAdminSession();
  const rescuedList = [];

  for (const srv of serverClasses) {
    const localCls = localById.get(srv.id);
    if (
      localCls &&
      Array.isArray(localCls.program) && localCls.program.length > 0 &&
      (!Array.isArray(srv.program) || srv.program.length === 0)
    ) {
      const merged = {
        ...srv,
        program: localCls.program,
        updatedAt: new Date().toISOString()
      };
      if (canPush) {
        try {
          await localDb.post(`/classes/${encodeURIComponent(srv.id)}`, merged);
          console.log(`[classService] Rescued local program (${localCls.program.length} items) to MySQL for class ${srv.id}`);
        } catch (err) {
          console.warn(`[classService] Could not push rescued program for ${srv.id}:`, err.message);
        }
      }
      rescuedList.push(merged);
    } else {
      rescuedList.push(srv);
    }
  }

  return rescuedList;
};

const safeParseJSON = (val, fallback) => {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch (e) {
      return fallback;
    }
  }
  return fallback;
};

/**
 * Normalizes a class object from ANY source (Supabase snake_case, LocalDB camelCase, or localStorage).
 */
const normalizeClass = (row) => {
  if (!row) return null;

  const parsedStudents = safeParseJSON(row.students, []);
  const parsedGrades = safeParseJSON(row.grades, {});
  const parsedCompGrades = safeParseJSON(
    row.competitionGrades ?? row.competition_grades,
    {}
  );
  const parsedHomework = safeParseJSON(row.homework, {});
  const parsedControls = safeParseJSON(row.controls, []);
  const parsedCompetitions = safeParseJSON(row.competitions, []);
  const parsedProgram = safeParseJSON(row.program, []);

  const studentsList = Array.isArray(parsedStudents) ? parsedStudents : [];
  const count = row.student_count ?? row.studentCount ?? studentsList.length;

  return {
    id: row.id,
    name: row.name,
    level: row.level,
    students: studentsList,
    studentCount: count,
    competitions: Array.isArray(parsedCompetitions) ? parsedCompetitions : [],
    competitionGrades: parsedCompGrades,
    controls: Array.isArray(parsedControls) ? parsedControls : [],
    grades: parsedGrades,
    homework: typeof parsedHomework === 'object' && parsedHomework !== null ? parsedHomework : {},
    language: row.language || 'fr',
    program: Array.isArray(parsedProgram) ? parsedProgram : [],
    createdAt: row.created_at || row.createdAt,
    updatedAt: row.updated_at || row.updatedAt,
  };
};

// ─── Read ─────────────────────────────────────────────────────────────────────

/**
 * Fetch ALL classes with SWR caching.
 */
export const getAllClasses = async (options = {}) => {
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache('classes_all', async () => {
    // 1. Try Supabase
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('classes')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data) && data.length > 0) {
          const mapped = data.map(normalizeClass);
          saveLocalStorageClasses(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('[Supabase] Failed to fetch classes:', err);
      }
    }

    // 2. Try MySQL / LocalDB companion server
    try {
      const [data, levelPrograms] = await Promise.all([
        localDb.get('/classes', { fresh: forceRefresh }),
        getAllLevelPrograms({ forceRefresh })
      ]);
      if (Array.isArray(data)) {
        const mapped = data.map(normalizeClass);
        const rescued = await rescueLocalProgramsIfNeeded(mapped);
        const hydrated = await hydrateClassesWithLevelPrograms(rescued, levelPrograms);
        saveLocalStorageClasses(hydrated);
        return hydrated;
      }
    } catch (err) {
      console.warn('[classService] Failed to fetch classes from API:', err.message || err);
    }

    // 3. Fallback to localStorage
    const cache = getLocalStorageClasses();
    if (Array.isArray(cache) && cache.length > 0) {
      if (Array.isArray(initialClassesData)) {
        const seedMap = new Map(initialClassesData.map(c => [c.id, c]));
        let needsResave = false;
        const enriched = cache.map(c => {
          const seed = seedMap.get(c.id);
          if (!c.updatedAt && (!c.students || c.students.length === 0) && seed && seed.students && seed.students.length > 0) {
            needsResave = true;
            return {
              ...c,
              students: seed.students,
              studentCount: seed.students.length
            };
          }
          return c;
        });
        if (needsResave) {
          saveLocalStorageClasses(enriched);
          return hydrateClassesWithLevelPrograms(enriched, getLocalLevelPrograms());
        }
      }
      return hydrateClassesWithLevelPrograms(cache, getLocalLevelPrograms());
    }

    // 4. Seed fallback
    if (Array.isArray(initialClassesData) && initialClassesData.length > 0) {
      const mapped = initialClassesData.map(normalizeClass);
      const hydrated = await hydrateClassesWithLevelPrograms(mapped, getLocalLevelPrograms());
      saveLocalStorageClasses(hydrated);
      return hydrated;
    }

    return [];
  }, {
    forceRefresh,
    staleTime: 1000 * 60 * 3,
    cacheTime: 1000 * 60 * 30
  });
};

/**
 * Fetch a single class by ID.
 */
export const getClassById = async (classId, options = {}) => {
  if (!classId) return null;
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache(`class_detail_${classId}`, async () => {
    // 1. Supabase
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('classes')
          .select('*')
          .eq('id', classId)
          .maybeSingle();

        if (!error && data) {
          return normalizeClass(data);
        }
      } catch (err) {
        console.warn(`[Supabase] Failed to fetch class ${classId}:`, err);
      }
    }

    // 2. MySQL / LocalDB
    try {
      const [data, levelPrograms] = await Promise.all([
        localDb.get(`/classes/${encodeURIComponent(classId)}`, { fresh: forceRefresh }),
        getAllLevelPrograms({ forceRefresh })
      ]);
      if (data) {
        const normalized = normalizeClass(data);
        const [reconciled] = await rescueLocalProgramsIfNeeded([normalized]);
        const [hydrated] = await hydrateClassesWithLevelPrograms([reconciled], levelPrograms);
        // Sync updated class into localStorage list
        const cache = getLocalStorageClasses() || [];
        const cIdx = cache.findIndex(c => c.id === classId);
        if (cIdx > -1) {
          cache[cIdx] = hydrated;
          saveLocalStorageClasses(cache);
        }
        return hydrated;
      }
    } catch (err) {
      console.warn(`[classService] Failed to fetch class ${classId} from API:`, err.message || err);
    }

    // 3. Cached list
    const classes = await getAllClasses(options);
    return classes.find(c => c.id === classId) || null;
  }, {
    forceRefresh,
    staleTime: 1000 * 60 * 3,
    cacheTime: 1000 * 60 * 30
  });
};

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Add a new class.
 */
export const addClass = async (classData) => {
  const id = classData.id || `class_${Date.now()}`;
  const now = new Date().toISOString();
  const levelKey = getClassProgramKey(classData.level || '', classData.language || 'fr');
  const levelPrograms = await getAllLevelPrograms().catch(() => getLocalLevelPrograms());
  const inheritedProgram =
    Array.isArray(classData.program) && classData.program.length > 0
      ? classData.program
      : (levelKey && Array.isArray(levelPrograms[levelKey]) ? levelPrograms[levelKey] : []);

  const newClass = {
    id,
    name: classData.name,
    level: classData.level || '',
    students: classData.students || [],
    studentCount: (classData.students || []).length,
    competitions: classData.competitions || [],
    competitionGrades: classData.competitionGrades || {},
    controls: classData.controls || [],
    grades: classData.grades || {},
    homework: classData.homework || {},
    language: classData.language || 'fr',
    program: inheritedProgram,
    ...(levelKey ? { programLevelKey: levelKey } : {}),
    createdAt: now,
    updatedAt: now
  };

  // 1. Invalidate cache
  queryCache.invalidate('classes_all');
  queryCache.set(`class_detail_${id}`, newClass);

  // 2. Save to localStorage
  const current = (getLocalStorageClasses() || []).filter(c => c.id !== id);
  current.unshift(newClass);
  saveLocalStorageClasses(current);

  // 3. MySQL / Companion API (strict persistence)
  try {
    const serverPayload = classData._fromImport ? { ...newClass, _fromImport: true } : newClass;
    await localDb.post('/classes', serverPayload);
  } catch (err) {
    console.error('[classService] addClass MySQL save failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour créer la classe dans la base de données.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible d\'enregistrer la classe dans la base de données.', { cause: err });
  }

  // 4. Supabase
  if (supabase) {
    try {
      await supabase.from('classes').upsert({
        id,
        name: classData.name,
        level: classData.level,
        student_count: newClass.studentCount,
        students: newClass.students,
        competitions: newClass.competitions,
        competition_grades: newClass.competitionGrades,
        controls: newClass.controls,
        grades: newClass.grades,
        homework: newClass.homework,
        language: newClass.language,
        program: newClass.program,
        updated_at: now
      });
    } catch (err) {
      console.warn('[Supabase] Could not sync addClass to Supabase:', err.message);
    }
  }

  return id;
};

/**
 * Update specific fields on a class.
 */
export const updateClass = async (classId, updates) => {
  const now = new Date().toISOString();

  // 1. LocalStorage
  const rawCurrent = getLocalStorageClasses() || [];
  const idx = rawCurrent.findIndex(c => c.id === classId);

  if (idx !== -1) {
    const existing = rawCurrent[idx];
    const updatedStudents = updates.students !== undefined ? updates.students : existing.students;
    const studentCount = updates.studentCount !== undefined
      ? updates.studentCount
      : (Array.isArray(updatedStudents) ? updatedStudents.length : existing.studentCount);

    rawCurrent[idx] = {
      ...existing,
      ...updates,
      students: updatedStudents,
      studentCount,
      updatedAt: now
    };
    saveLocalStorageClasses(rawCurrent);
  }

  queryCache.invalidate('classes_all');
  queryCache.invalidate(`class_detail_${classId}`);

  // 2. Supabase DB Payload
  const dbUpdates = {
    updated_at: now
  };
  if (updates.name !== undefined) dbUpdates.name = updates.name;
  if (updates.level !== undefined) dbUpdates.level = updates.level;
  if (updates.language !== undefined) dbUpdates.language = updates.language;
  if (updates.students !== undefined) {
    dbUpdates.students = updates.students;
    dbUpdates.student_count = updates.studentCount !== undefined ? updates.studentCount : (Array.isArray(updates.students) ? updates.students.length : 0);
  } else if (updates.studentCount !== undefined) {
    dbUpdates.student_count = updates.studentCount;
  }
  if (updates.competitions !== undefined) dbUpdates.competitions = updates.competitions;
  if (updates.competitionGrades !== undefined) dbUpdates.competition_grades = updates.competitionGrades;
  if (updates.controls !== undefined) dbUpdates.controls = updates.controls;
  if (updates.grades !== undefined) dbUpdates.grades = updates.grades;
  if (updates.homework !== undefined) dbUpdates.homework = updates.homework;
  if (updates.program !== undefined) dbUpdates.program = updates.program;

  if (supabase) {
    try {
      await supabase.from('classes').update(dbUpdates).eq('id', classId);
    } catch (err) {
      console.warn('[Supabase] Could not sync updateClass to Supabase:', err.message);
    }
  }

  // 3. MySQL / Companion API (always read fresh server state before merge; never wipe program on partial updates)
  let savedMerged = null;
  try {
    let baseClass = null;
    try {
      baseClass = await localDb.get(`/classes/${encodeURIComponent(classId)}`, { fresh: true });
    } catch (_) {
      // Class may not exist on server yet (e.g. seeded locally); fall back to local record
      baseClass = idx !== -1 ? rawCurrent[idx] : { id: classId };
    }
    const updatedStudents = updates.students !== undefined ? updates.students : baseClass?.students;
    const studentCount = updates.studentCount !== undefined
      ? updates.studentCount
      : (Array.isArray(updatedStudents) ? updatedStudents.length : baseClass?.studentCount || 0);

    const merged = {
      ...(baseClass || {}),
      ...updates,
      id: classId,
      students: updatedStudents || [],
      studentCount,
      updatedAt: now
    };
    // Protect existing server-side program when updates did not intentionally modify `program`
    if (updates.program === undefined && (!Array.isArray(baseClass?.program) || baseClass.program.length === 0)) {
      delete merged.program;
    }

    const res = await localDb.post(`/classes/${encodeURIComponent(classId)}`, merged);
    const normalizedSaved = normalizeClass(res?.class || merged);

    // Keep level_programs synchronized if a caller updated `program` via updateClass
    if (updates.program !== undefined && getClassProgramKey(normalizedSaved)) {
      await saveLevelProgram(normalizedSaved.level, normalizedSaved.language, updates.program);
    }

    const levelPrograms = await getAllLevelPrograms().catch(() => getLocalLevelPrograms());
    const [hydratedSaved] = await hydrateClassesWithLevelPrograms([normalizedSaved], levelPrograms);
    savedMerged = hydratedSaved || normalizedSaved;
  } catch (err) {
    console.error('[classService] updateClass MySQL save failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour enregistrer les modifications de la classe.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible d\'enregistrer les données de la classe dans la base de données.', { cause: err });
  }

  // 4. Update caches cleanly with server-confirmed record
  if (savedMerged) {
    queryCache.set(`class_detail_${classId}`, savedMerged);
    const nextCache = getLocalStorageClasses() || [];
    const nextIdx = nextCache.findIndex(c => c.id === classId);
    if (nextIdx > -1) nextCache[nextIdx] = savedMerged;
    else nextCache.unshift(savedMerged);
    saveLocalStorageClasses(nextCache);
  }
  return savedMerged;
};

/**
 * Force-sync all local class programs to MySQL (for manual sync button).
 */
export const syncLocalClassProgramsToCloud = async () => {
  const [data, levelPrograms] = await Promise.all([
    localDb.get('/classes', { fresh: true }),
    getAllLevelPrograms({ forceRefresh: true })
  ]);
  if (!Array.isArray(data)) return { synced: false, classesCount: 0 };
  const mapped = data.map(normalizeClass);
  const reconciled = await rescueLocalProgramsIfNeeded(mapped);
  const hydrated = await hydrateClassesWithLevelPrograms(reconciled, levelPrograms);
  saveLocalStorageClasses(hydrated);
  queryCache.set('classes_all', hydrated);
  return { synced: true, classesCount: hydrated.length, classes: hydrated };
};

/**
 * Delete a class permanently from MySQL and local cache.
 */
export const deleteClass = async (classId) => {
  if (!classId) throw new Error('Identifiant de classe manquant.');

  try {
    await localDb.delete('/classes', classId);
  } catch (err) {
    console.error('[classService] deleteClass MySQL delete failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour supprimer la classe de la base de données.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible de supprimer la classe de la base de données.', { cause: err });
  }

  queryCache.invalidate('classes_all');
  queryCache.invalidate(`class_detail_${classId}`);

  const rawCurrent = getLocalStorageClasses() || [];
  saveLocalStorageClasses(rawCurrent.filter(c => c.id !== classId));
};

/**
 * Record/assign a student's grade for a specific control/exam in a class.
 */
export const recordStudentExamGrade = async (classId, studentMassar, examName, score, totalQuestions) => {
  if (!classId || !studentMassar) return null;

  const rawCurrent = getLocalStorageClasses() || [];
  const cls = rawCurrent.find(c => c.id === classId);
  if (!cls) return null;

  const competitions = Array.isArray(cls.competitions) ? [...cls.competitions] : [];
  if (!competitions.includes(examName)) {
    competitions.push(examName);
  }

  const controls = Array.isArray(cls.controls) ? [...cls.controls] : [];
  if (!controls.includes(examName)) {
    controls.push(examName);
  }

  const competitionGrades = { ...(cls.competitionGrades || {}) };
  const grades = { ...(cls.grades || {}) };

  const numericScore = parseFloat(score);
  const total = parseFloat(totalQuestions) || 20;
  const score20 = (total > 0 && !isNaN(numericScore)) ? ((numericScore / total) * 20).toFixed(2) : numericScore;

  let displayScore = `${numericScore}/${total}`;
  if (total !== 20 && !isNaN(numericScore)) {
    displayScore = `${numericScore}/${total} (${score20}/20)`;
  }

  const studentKeys = new Set([
    studentMassar,
    studentMassar.toUpperCase(),
    studentMassar.toLowerCase()
  ]);

  if (cls.students && Array.isArray(cls.students)) {
    const st = cls.students.find(s =>
      (s.massarCode && s.massarCode.toUpperCase() === studentMassar.toUpperCase()) ||
      (s.id && s.id.toUpperCase() === studentMassar.toUpperCase())
    );
    if (st) {
      if (st.id) studentKeys.add(st.id);
      if (st.massarCode) studentKeys.add(st.massarCode);
    }
  }

  studentKeys.forEach(key => {
    if (!competitionGrades[key]) competitionGrades[key] = {};
    competitionGrades[key][examName] = displayScore;

    if (!grades[key]) grades[key] = {};
    grades[key][examName] = displayScore;
  });

  await updateClass(classId, { competitions, competitionGrades, controls, grades });
  return { examName, score: numericScore, totalQuestions: total, score20, displayScore };
};

/**
 * Remove a competition from a class.
 */
export const removeCompetitionFromClass = async (classId, competitionName) => {
  if (!classId || !competitionName) return false;

  const rawCurrent = getLocalStorageClasses() || [];
  const cls = rawCurrent.find(c => c.id === classId);
  if (!cls) return false;

  const updatedComps = (cls.competitions || []).filter(c => c !== competitionName);
  const updatedControls = (cls.controls || []).filter(c => c !== competitionName);
  
  const competitionGrades = { ...(cls.competitionGrades || {}) };
  Object.keys(competitionGrades).forEach(studentKey => {
    if (competitionGrades[studentKey] && competitionGrades[studentKey][competitionName] !== undefined) {
      delete competitionGrades[studentKey][competitionName];
    }
  });

  const grades = { ...(cls.grades || {}) };
  Object.keys(grades).forEach(studentKey => {
    if (grades[studentKey] && grades[studentKey][competitionName] !== undefined) {
      delete grades[studentKey][competitionName];
    }
  });

  await updateClass(classId, {
    competitions: updatedComps,
    controls: updatedControls,
    competitionGrades,
    grades
  });

  return true;
};

/**
 * Update/set a manual competition grade for a student in a class.
 */
export const updateCompetitionGrade = async (classId, studentMassar, competitionName, gradeValue) => {
  if (!classId || !studentMassar || !competitionName) return false;

  const rawCurrent = getLocalStorageClasses() || [];
  const cls = rawCurrent.find(c => c.id === classId);
  if (!cls) return false;

  const competitions = Array.isArray(cls.competitions) ? [...cls.competitions] : [];
  if (!competitions.includes(competitionName)) {
    competitions.push(competitionName);
  }

  const competitionGrades = { ...(cls.competitionGrades || {}) };
  const grades = { ...(cls.grades || {}) };

  const studentKeys = new Set([
    studentMassar,
    studentMassar.toUpperCase(),
    studentMassar.toLowerCase()
  ]);

  if (cls.students && Array.isArray(cls.students)) {
    const st = cls.students.find(s =>
      (s.massarCode && s.massarCode.toUpperCase() === studentMassar.toUpperCase()) ||
      (s.id && s.id.toUpperCase() === studentMassar.toUpperCase())
    );
    if (st) {
      if (st.id) studentKeys.add(st.id);
      if (st.massarCode) studentKeys.add(st.massarCode);
    }
  }

  studentKeys.forEach(key => {
    if (!competitionGrades[key]) competitionGrades[key] = {};
    competitionGrades[key][competitionName] = gradeValue;

    if (!grades[key]) grades[key] = {};
    grades[key][competitionName] = gradeValue;
  });

  await updateClass(classId, { competitions, competitionGrades, grades });
  return true;
};

