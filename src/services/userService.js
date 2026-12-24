// src/services/userService.js
// CRUD for user profiles, progress, mock exam history, and activity.
// Native MySQL / Local API backend with queryCache & LocalStorage fallback.

import { localDb } from '../lib/localDbClient';
import { queryCache } from './queryCache';

const STORAGE_KEY = 'lconq_users_db';

const getLocalStorageUsers = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch (e) {
    return null;
  }
};

const saveLocalStorageUsers = (users) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(users));
  } catch (e) {
    console.warn('[LocalStorage] Failed to save users:', e);
  }
};

// Helper to map snake_case DB columns to camelCase fields
const mapDBToProfile = (row) => {
  if (!row) return null;
  const classId = row.class_id || row.classId || null;
  return {
    id: row.id,
    uid: row.id || row.uid,
    name: row.name,
    email: row.email,
    role: row.role || 'student',
    tier: row.tier || 'freemium',
    xp: row.xp || 0,
    streak: row.streak || 0,
    rank: row.rank || 0,
    totalStudents: row.total_students || row.totalStudents,
    joined: row.joined || row.created_at,
    subscription: row.subscription,
    createdAt: row.created_at || row.joined,
    updatedAt: row.updated_at,
    phone: row.phone,
    city: row.city,
    school: row.school,
    downloads: row.downloads,
    crm: row.crm || { stage: 'Lead', notes: [], reminders: [], interactions: [] },
    classId: classId,
    class_id: classId,
    className: row.class_name || row.className || classId,
    massarCode: row.massarCode || row.id
  };
};

// ─── User Profile ─────────────────────────────────────────────────────────────

/**
 * Fetch a single user profile by UID.
 */
export const getUserDoc = async (uid) => {
  if (!uid) return null;

  // 1. Try Local Companion
  try {
    const companionUser = await localDb.get(`/users/${uid}`);
    if (companionUser && (companionUser.id || companionUser.uid)) {
      return mapDBToProfile(companionUser);
    }
  } catch (_) { }

  // 2. Fallback to LocalStorage
  const localList = getLocalStorageUsers();
  if (localList) {
    const found = localList.find(u => u.id === uid || u.uid === uid);
    if (found) return found;
  }

  return null;
};

/**
 * Create a new user profile.
 */
export const createUserDoc = async (uid, data) => {
  const profile = {
    id: uid,
    ...data,
    joined: data.joined || new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // 1. Local Companion
  try {
    await localDb.post('/users', profile);
  } catch (err) {
    if (err?.status === 401 || err?.status === 403 || err?.status >= 500) {
      throw err;
    }
  }

  // 2. LocalStorage
  const currentUsers = getLocalStorageUsers() || [];
  const updatedUsers = [...currentUsers.filter(u => u.id !== uid && u.uid !== uid), profile];
  saveLocalStorageUsers(updatedUsers);
  queryCache.invalidate('all_users_list');

  return profile;
};

/**
 * Update an existing user profile (partial update).
 */
export const updateUserDoc = async (uid, data) => {
  if (!uid) return null;

  // 1. Local Companion
  let updatedFromServer = null;
  try {
    const res = await localDb.put(`/users/${encodeURIComponent(uid)}`, data);
    if (res?.user) updatedFromServer = mapDBToProfile(res.user);
  } catch (err) {
    console.warn('[userService] updateUserDoc backend update failed:', err?.message || err);
  }

  // 3. LocalStorage + Cache invalidation
  queryCache.invalidate('all_users_list');
  const currentUsers = getLocalStorageUsers() || [];
  const targetUpper = String(uid).toUpperCase();
  const idx = currentUsers.findIndex(
    u => u.id === uid || u.uid === uid || (u.massarCode && String(u.massarCode).toUpperCase() === targetUpper)
  );
  if (idx !== -1) {
    currentUsers[idx] = {
      ...currentUsers[idx],
      ...(updatedFromServer || data),
      updatedAt: new Date().toISOString()
    };
    saveLocalStorageUsers(currentUsers);
    return currentUsers[idx];
  }

  return updatedFromServer;
};

/**
 * Update subscription for a user.
 */
export const setUserSubscription = async (uid, subscription) => {
  return updateUserDoc(uid, {
    tier: subscription?.status === 'active' ? 'premium' : 'freemium',
    subscription
  });
};

// ─── Question Progress (SRS) ──────────────────────────────────────────────────

/**
 * Save / upsert SRS progress for a specific question.
 */
export const saveQuestionProgress = async (uid, questionId, cardData) => {
  if (!uid || !questionId) return;

  try {
    await localDb.post('/progress', {
      user_id: uid,
      question_id: questionId,
      ...cardData
    });
  } catch (_) { }
};

/**
 * Fetch all SRS progress cards for a user.
 */
export const getUserProgress = async (uid) => {
  if (!uid) return {};

  const mapRow = (r) => ({
    difficulty: r.difficulty,
    stability: r.stability,
    repetitions: r.repetitions,
    easeFactor: r.ease_factor,
    lastReviewDate: r.last_review_date,
    nextReviewDate: r.next_review_date,
    updatedAt: r.updated_at
  });

  try {
    const list = await localDb.get(`/progress?user_id=${uid}`);
    if (Array.isArray(list)) {
      const result = {};
      list.forEach(r => { result[r.question_id] = mapRow(r); });
      return result;
    }
  } catch (_) { }

  return {};
};

export const getAllProgress = getUserProgress;

// ─── Mock Exam Results ────────────────────────────────────────────────────────

/**
 * Save the result of a completed mock exam.
 */
export const saveMockResult = async (uid, resultData) => {
  if (!uid) return;

  const row = {
    user_id: uid,
    exam_id: resultData.examId,
    exam_name: resultData.examName || null,
    school: resultData.school || null,
    score: resultData.score,
    max_score: resultData.maxScore,
    pct: resultData.pct,
    correct_count: resultData.correctCount,
    wrong_count: resultData.wrongCount,
    empty_count: resultData.emptyCount,
    mode: resultData.mode || 'exam',
    date: resultData.date ? new Date(resultData.date).toISOString() : new Date().toISOString()
  };

  try {
    await localDb.post('/mock_history', row);
  } catch (_) { }
};

/**
 * Fetch mock exam history for a user.
 */
export const getMockHistory = async (uid) => {
  if (!uid) return [];

  const mapRow = (r) => ({
    id: r.id,
    examId: r.exam_id,
    examName: r.exam_name,
    school: r.school,
    score: r.score,
    maxScore: r.max_score,
    pct: r.pct,
    correctCount: r.correct_count,
    wrongCount: r.wrong_count,
    emptyCount: r.empty_count,
    mode: r.mode,
    date: r.date
  });

  try {
    const list = await localDb.get(`/mock_history?user_id=${uid}`);
    if (Array.isArray(list)) return list.map(mapRow);
  } catch (_) { }

  return [];
};

// ─── Daily Activity ───────────────────────────────────────────────────────────

/**
 * Increment today's activity counter for a user.
 */
export const incrementDailyActivity = async (uid) => {
  if (!uid) return;
  const today = new Date().toISOString().split('T')[0];

  try {
    await localDb.post('/activity/increment', { user_id: uid, date: today });
  } catch (_) { }
};

/**
 * Fetch daily activity counts for the last N days.
 */
export const getRecentActivity = async (uid, days = 90) => {
  if (!uid) return {};

  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);
  const cutoffStr = cutoffDate.toISOString().split('T')[0];

  try {
    const list = await localDb.get(`/activity?user_id=${uid}&since=${cutoffStr}`);
    if (Array.isArray(list)) {
      const result = {};
      list.forEach(row => { result[row.date] = row.count || 0; });
      return result;
    }
  } catch (_) { }

  return {};
};

/**
 * Delete a user profile and associated data.
 */
export const deleteUser = async (uid) => {
  if (!uid) return false;

  // 1. Delete from MySQL backend FIRST
  try {
    await localDb.delete('/users', uid);
  } catch (err) {
    console.error('[userService] deleteUser MySQL delete failed:', err);
    if (err?.status === 401 || err?.status === 403) {
      throw new Error('Session expirée — veuillez vous reconnecter pour supprimer le compte.', { cause: err });
    }
    throw new Error(err?.message || 'Impossible de supprimer le compte de la base de données.', { cause: err });
  }

  // 2. Clean up LocalStorage & caches
  const currentUsers = getLocalStorageUsers() || [];
  const filtered = currentUsers.filter(u => u.id !== uid && u.uid !== uid);
  saveLocalStorageUsers(filtered);
  queryCache.invalidate('all_users_list');

  return true;
};

/**
 * Fetch all registered users for the Admin Dashboard.
 */
export const getAllUsers = async (options = {}) => {
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache('all_users_list', async () => {
    // 1. Local Companion
    try {
      const list = await localDb.get('/users');
      if (Array.isArray(list) && list.length > 0) {
        const mapped = list.map(mapDBToProfile);
        saveLocalStorageUsers(mapped);
        return mapped;
      }
    } catch (_) { }

    // 2. LocalStorage cache
    const cache = getLocalStorageUsers();
    if (Array.isArray(cache) && cache.length > 0) {
      return cache;
    }

    return [];
  }, { forceRefresh });
};

/**
 * Fetch the public leaderboard of top 100 students with SWR caching.
 */
export const getLeaderboard = async (options = {}) => {
  const { forceRefresh = false } = options;

  return queryCache.fetchWithCache('leaderboard_all', async () => {
    try {
      const list = await localDb.get('/users');
      if (Array.isArray(list) && list.length > 0) {
        return list
          .filter(u => u.role !== 'admin' && !u.name?.toLowerCase().includes('directeur'))
          .sort((a, b) => (b.xp || 0) - (a.xp || 0))
          .slice(0, 100)
          .map(u => ({ name: u.name, xp: u.xp || 0, streak: u.streak || 0, tier: u.tier || 'freemium' }));
      }
    } catch (_) { }

    return [];
  }, { forceRefresh });
};

/**
 * Fetch login logs for a user (stub for standalone MySQL mode).
 */
export const getLoginLogs = async () => [];


