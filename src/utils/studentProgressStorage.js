// src/utils/studentProgressStorage.js
// Per-user local storage helpers for student activity, streaks, completed lessons, and national exams.

const EVENT_NAME = 'student-progress-updated';

const resolveUserScope = (userOrId) => {
  if (!userOrId) return 'guest';
  if (typeof userOrId === 'string') return userOrId.trim() || 'guest';
  return String(userOrId.uid || userOrId.id || userOrId.email || 'guest').trim() || 'guest';
};

const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors cleanly
  }
};

const notifyProgressUpdated = () => {
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // Ignore in non-browser environments
  }
};

export const STUDENT_PROGRESS_EVENT = EVENT_NAME;

export const getUserDailyActivity = (userOrId) => {
  const scope = resolveUserScope(userOrId);
  const scoped = readJson(`dailyActivity_${scope}`, null);
  if (scoped && typeof scoped === 'object') return scoped;
  return readJson('dailyActivity', {});
};

export const setUserDailyActivity = (userOrId, activityObj) => {
  const scope = resolveUserScope(userOrId);
  writeJson(`dailyActivity_${scope}`, activityObj || {});
  writeJson('dailyActivity', activityObj || {});
};

export const getUserReviewDates = (userOrId) => {
  const scope = resolveUserScope(userOrId);
  const scoped = readJson(`reviewDates_${scope}`, null);
  if (Array.isArray(scoped)) return scoped;
  const legacy = readJson('reviewDates', []);
  return Array.isArray(legacy) ? legacy : [];
};

export const setUserReviewDates = (userOrId, datesArr) => {
  const scope = resolveUserScope(userOrId);
  const clean = Array.isArray(datesArr) ? datesArr : [];
  writeJson(`reviewDates_${scope}`, clean);
  writeJson('reviewDates', clean);
};

export const getCompletedLessons = (userOrId) => {
  const scope = resolveUserScope(userOrId);
  const list = readJson(`completedLessons_${scope}`, []);
  return Array.isArray(list) ? list : [];
};

export const isLessonCompleted = (userOrId, lessonId) => {
  if (!lessonId) return false;
  return getCompletedLessons(userOrId).includes(String(lessonId));
};

export const toggleCompletedLesson = (userOrId, lessonId) => {
  if (!lessonId) return [];
  const scope = resolveUserScope(userOrId);
  const idStr = String(lessonId);
  const current = getCompletedLessons(scope);
  const next = current.includes(idStr)
    ? current.filter((x) => x !== idStr)
    : [...current, idStr];
  writeJson(`completedLessons_${scope}`, next);
  notifyProgressUpdated();
  return next;
};

export const getCompletedNationalExams = (userOrId) => {
  const scope = resolveUserScope(userOrId);
  const list = readJson(`completedNationalExams_${scope}`, []);
  return Array.isArray(list) ? list : [];
};

export const isNationalExamCompleted = (userOrId, examId) => {
  if (!examId) return false;
  return getCompletedNationalExams(userOrId).includes(String(examId));
};

export const toggleCompletedNationalExam = (userOrId, examId) => {
  if (!examId) return [];
  const scope = resolveUserScope(userOrId);
  const idStr = String(examId);
  const current = getCompletedNationalExams(scope);
  const next = current.includes(idStr)
    ? current.filter((x) => x !== idStr)
    : [...current, idStr];
  writeJson(`completedNationalExams_${scope}`, next);
  notifyProgressUpdated();
  return next;
};
