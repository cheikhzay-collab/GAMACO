// src/utils/qcmScoring.js
// Unified QCM Scoring Engine (Global Exam Scoring + Per-Question Overrides)
// Shared across AdminExams, AdminExamEdit, GenerateQcmModal, OMRScannerPage,
// MockExamMode, ModernExamRunner, generateExamPDF, and generateAnswerSheet.

export const DEFAULT_QCM_SCORING = Object.freeze({
  correct: 1,
  wrong: -0.25,
  empty: 0,
  floorZero: true,
});

export const QCM_SCORING_PRESETS = [
  {
    id: 'concours_std',
    label: 'Concours Maroc',
    desc: '+1 / -0.25 / 0',
    scoring: { correct: 1, wrong: -0.25, empty: 0, floorZero: true },
  },
  {
    id: 'no_penalty',
    label: 'Sans pénalité',
    desc: '+1 / 0 / 0',
    scoring: { correct: 1, wrong: 0, empty: 0, floorZero: true },
  },
  {
    id: 'strict_half',
    label: 'Strict (-0.5)',
    desc: '+1 / -0.5 / 0',
    scoring: { correct: 1, wrong: -0.5, empty: 0, floorZero: true },
  },
  {
    id: 'strict_one',
    label: 'Très strict (-1)',
    desc: '+1 / -1 / 0',
    scoring: { correct: 1, wrong: -1, empty: 0, floorZero: true },
  },
];

function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Normalize a raw scoring object into guaranteed clean numbers.
 * Accepts positive or negative `wrong` input (always stored as <= 0 penalty).
 */
export function normalizeScoring(raw, fallback = DEFAULT_QCM_SCORING) {
  const base = fallback || DEFAULT_QCM_SCORING;
  if (!raw || typeof raw !== 'object') {
    return {
      correct: round2(base.correct ?? 1),
      wrong: round2(base.wrong ?? -0.25),
      empty: round2(base.empty ?? 0),
      floorZero: base.floorZero !== false,
    };
  }

  const parsedCorrect = Number(String(raw.correct ?? '').replace(',', '.'));
  const correct = Number.isFinite(parsedCorrect) && parsedCorrect > 0 ? round2(parsedCorrect) : round2(base.correct ?? 1);

  const parsedWrong = Number(String(raw.wrong ?? '').replace(',', '.'));
  // Ensure wrong penalty is <= 0 (if someone enters 0.25 or -0.25, store -0.25; 0 stays 0)
  const wrong = Number.isFinite(parsedWrong)
    ? round2(parsedWrong > 0 ? -Math.abs(parsedWrong) : parsedWrong)
    : round2(base.wrong ?? -0.25);

  const parsedEmpty = Number(String(raw.empty ?? '').replace(',', '.'));
  const empty = Number.isFinite(parsedEmpty) ? round2(parsedEmpty) : round2(base.empty ?? 0);

  return {
    correct,
    wrong: Object.is(wrong, -0) ? 0 : wrong,
    empty: Object.is(empty, -0) ? 0 : empty,
    floorZero: raw.floorZero !== undefined ? Boolean(raw.floorZero) : (base.floorZero !== false),
  };
}

/**
 * Resolve the effective global scoring for an exam.
 * Priority: exam.scoring -> schoolBranding[exam.school/level].scoring -> DEFAULT_QCM_SCORING
 */
export function resolveExamScoring(exam, schoolBranding = null) {
  if (exam?.scoring && typeof exam.scoring === 'object') {
    return normalizeScoring(exam.scoring);
  }
  if (schoolBranding && exam) {
    const brand = schoolBranding[exam.school] || schoolBranding[exam.level] || null;
    if (brand?.scoring) {
      return normalizeScoring(brand.scoring);
    }
  }
  return { ...DEFAULT_QCM_SCORING };
}

/**
 * Resolve scoring for a specific question (supports optional per-question `points` & `wrongPenalty` overrides).
 */
export function getQuestionScoring(exam, question, schoolBranding = null) {
  const base = resolveExamScoring(exam, schoolBranding);
  if (!question || typeof question !== 'object') return base;

  const qPtsRaw = question.points ?? question.correctPoints;
  const parsedPts = qPtsRaw !== undefined && qPtsRaw !== null && String(qPtsRaw).trim() !== ''
    ? Number(String(qPtsRaw).replace(',', '.'))
    : NaN;
  const correct = Number.isFinite(parsedPts) && parsedPts > 0 ? round2(parsedPts) : base.correct;

  const qWrongRaw = question.wrongPenalty ?? question.wrongPoints;
  const parsedWrong = qWrongRaw !== undefined && qWrongRaw !== null && String(qWrongRaw).trim() !== ''
    ? Number(String(qWrongRaw).replace(',', '.'))
    : NaN;
  const wrongVal = Number.isFinite(parsedWrong)
    ? round2(parsedWrong > 0 ? -Math.abs(parsedWrong) : parsedWrong)
    : base.wrong;

  return {
    correct,
    wrong: Object.is(wrongVal, -0) ? 0 : wrongVal,
    empty: base.empty,
    floorZero: base.floorZero,
    hasCustomPoints: Number.isFinite(parsedPts) && parsedPts > 0 && round2(parsedPts) !== base.correct,
    hasCustomWrong: Number.isFinite(parsedWrong) && (Object.is(wrongVal, -0) ? 0 : wrongVal) !== base.wrong,
  };
}

/**
 * Compute maximum possible score of an exam taking into account per-question overrides.
 */
export function computeExamMaxScore(exam, schoolBranding = null) {
  const base = resolveExamScoring(exam, schoolBranding);
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  if (questions.length > 0) {
    const sum = questions.reduce((acc, q) => acc + getQuestionScoring(exam, q, schoolBranding).correct, 0);
    return round2(sum);
  }
  const qCount = Number(exam?.questionsCount || 0);
  return qCount > 0 ? round2(qCount * base.correct) : 0;
}

/**
 * Check if any question in the exam has custom per-question scoring overrides.
 */
export function hasPerQuestionScoringOverrides(exam, schoolBranding = null) {
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  return questions.some((q) => {
    const qs = getQuestionScoring(exam, q, schoolBranding);
    return qs.hasCustomPoints || qs.hasCustomWrong;
  });
}

/**
 * Compute an auto-balanced scoring rule targeting `targetTotal` (default 20) for `questionCount` questions.
 */
export function computeAutoScaleScoring(questionCount, targetTotal = 20, keepWrongRatio = null) {
  const count = Math.max(1, Number(questionCount) || 20);
  const perQ = round2(targetTotal / count);
  const wrong =
    keepWrongRatio === null
      ? 0
      : round2(-Math.abs(perQ * keepWrongRatio));
  return normalizeScoring({
    correct: perQ,
    wrong,
    empty: 0,
    floorZero: true,
  });
}

/**
 * Format scoring concisely for badges, PDF headers, and tooltips.
 */
export function formatScoringRule(scoring, { includeEmpty = false, frenchComma = false } = {}) {
  const s = normalizeScoring(scoring);
  const fmt = (n) => {
    const str = String(round2(n));
    return frenchComma ? str.replace('.', ',') : str;
  };
  const wrongPart = s.wrong === 0 ? '0' : fmt(s.wrong);
  if (includeEmpty) {
    return `+${fmt(s.correct)} / ${wrongPart} / ${fmt(s.empty)}`;
  }
  return `+${fmt(s.correct)} / ${wrongPart}`;
}

/**
 * Score an exam's answers cleanly using both global scoring and per-question overrides.
 * `answerList` can be:
 *  - Array of strings/nulls indexed by question index (e.g. `['A', null, 'C']`)
 *  - Or Map/Object keyed by question id or index (e.g. `{ [q.id]: 'A' }`)
 */
export function scoreQcmAnswers(exam, answerList, schoolBranding = null) {
  const questions = Array.isArray(exam?.questions) ? exam.questions : [];
  const globalRules = resolveExamScoring(exam, schoolBranding);

  let rawPts = 0;
  let neg = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let emptyCount = 0;

  const rows = questions.map((q, idx) => {
    const qRules = getQuestionScoring(exam, q, schoolBranding);
    maxScore += qRules.correct;

    let detected = null;
    if (Array.isArray(answerList)) {
      const entry = answerList[idx];
      detected = entry && typeof entry === 'object' ? (entry.answer ?? null) : (entry ?? null);
    } else if (answerList && typeof answerList === 'object') {
      detected = answerList[q?.id] ?? answerList[idx] ?? null;
    }
    if (detected === '') detected = null;

    const correct = q?.correct_answer || q?.answer || '';
    let result;
    let earned;

    if (detected === null || detected === undefined) {
      result = 'empty';
      earned = qRules.empty;
      rawPts += qRules.empty;
      emptyCount += 1;
    } else if (String(detected).toUpperCase() === String(correct).toUpperCase()) {
      result = 'correct';
      earned = qRules.correct;
      rawPts += qRules.correct;
      correctCount += 1;
    } else {
      result = 'wrong';
      earned = qRules.wrong;
      rawPts += qRules.wrong;
      neg += Math.abs(qRules.wrong);
      wrongCount += 1;
    }

    return {
      q: idx + 1,
      id: q?.id ?? idx,
      question: q?.question || '',
      detected,
      correct,
      result,
      earned: round2(earned),
      maxPoints: qRules.correct,
      wrongPenalty: qRules.wrong,
      topic: q?.topic || q?.subject || 'Général',
      coords: Array.isArray(answerList) && answerList[idx] && typeof answerList[idx] === 'object' ? answerList[idx].coords : undefined,
    };
  });

  const finalPts = globalRules.floorZero ? Math.max(0, round2(rawPts)) : round2(rawPts);
  const roundedMax = round2(maxScore);
  const roundedNeg = round2(neg);
  const pct = roundedMax > 0 ? Math.max(0, Math.min(100, Math.round((finalPts / roundedMax) * 100))) : 0;
  const note20 = roundedMax > 0 ? Math.max(0, round2((finalPts / roundedMax) * 20)) : 0;

  return {
    pts: finalPts,
    rawPts: round2(rawPts),
    neg: roundedNeg,
    max: roundedMax,
    pct,
    note20,
    correctCount,
    wrongCount,
    emptyCount,
    hasOverrides: hasPerQuestionScoringOverrides(exam, schoolBranding),
    rules: globalRules,
    rows,
  };
}
