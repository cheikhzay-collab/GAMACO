// src/utils/qcmScoring.js
// Unified QCM Scoring Engine v2 (Global Exam Scoring + Per-Question Overrides + Exact /20 Distribution + Multi-Coche Guard)
// Shared across AdminExams, AdminExamEdit, GenerateQcmModal, OMRScannerPage,
// MockExamMode, ModernExamRunner, generateExamPDF, and generateAnswerSheet.

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const DEFAULT_QCM_SCORING = Object.freeze({
  correct: 1,
  wrong: -0.25,
  empty: 0,
  floorZero: true,
  multipleMarkPolicy: 'wrong', // 'wrong' (apply wrong penalty) | 'zero' (0 pts, no penalty)
  roundingMode: 'exact', // 'exact' (0.01) | 'quarter' (0.25 Massar standard) | 'half' (0.50)
});

export const QCM_SCORING_PRESETS = [
  {
    id: 'concours_std',
    label: 'Concours Maroc',
    desc: '+1 / -0.25 / 0',
    scoring: { correct: 1, wrong: -0.25, empty: 0, floorZero: true, multipleMarkPolicy: 'wrong', roundingMode: 'exact' },
  },
  {
    id: 'no_penalty',
    label: 'Sans pénalité',
    desc: '+1 / 0 / 0',
    scoring: { correct: 1, wrong: 0, empty: 0, floorZero: true, multipleMarkPolicy: 'zero', roundingMode: 'quarter' },
  },
  {
    id: 'strict_half',
    label: 'Strict (-0.5)',
    desc: '+1 / -0.5 / 0',
    scoring: { correct: 1, wrong: -0.5, empty: 0, floorZero: true, multipleMarkPolicy: 'wrong', roundingMode: 'exact' },
  },
  {
    id: 'strict_one',
    label: 'Très strict (-1)',
    desc: '+1 / -1 / 0',
    scoring: { correct: 1, wrong: -1, empty: 0, floorZero: true, multipleMarkPolicy: 'wrong', roundingMode: 'exact' },
  },
];

function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

/**
 * Apply rounding mode to a /20 final grade (exact 0.01, quarter 0.25, or half 0.50).
 */
export function applyGradeRounding(val, roundingMode = 'exact', maxCap = 20) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.max(0, Math.min(maxCap, num));
  if (roundingMode === 'quarter') {
    return Math.min(maxCap, Math.round(clamped * 4) / 4);
  }
  if (roundingMode === 'half') {
    return Math.min(maxCap, Math.round(clamped * 2) / 2);
  }
  return round2(clamped);
}

/**
 * Normalize ANY stored correct_answer format into an array of clean uppercase option letters ['A'..'E'].
 * Handles:
 *  - Numeric indices: 0 -> ['A'], 1 -> ['B'], ..., 4 -> ['E']
 *  - Plain letters: 'b', ' C ' -> ['B'], ['C']
 *  - Prefixed strings: 'B) x = 2', 'Option C', 'Réponse : D' -> ['B'], ['C'], ['D']
 *  - Multiple acceptable answers: 'A, C', 'A+C', ['A', 'C'] -> ['A', 'C']
 */
export function normalizeAnswerLetters(raw) {
  if (raw === null || raw === undefined || raw === '') return [];

  if (Array.isArray(raw)) {
    const out = new Set();
    raw.forEach((item) => normalizeAnswerLetters(item).forEach((l) => out.add(l)));
    return Array.from(out);
  }

  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < LETTERS.length) {
    return [LETTERS[raw]];
  }

  const str = String(raw).trim().toUpperCase();
  if (!str) return [];

  // Single numeric string '0'..'4'
  if (/^[0-4]$/.test(str)) {
    return [LETTERS[Number(str)]];
  }

  // Single clean letter 'A'..'E'
  if (/^[A-E]$/.test(str)) {
    return [str];
  }

  // Multiple letters separated by comma, slash, plus, space, or semicolon: "A, C" / "A+B" / "A / D"
  if (/^[A-E](?:[\s,+/;&|-]+[A-E])+$/.test(str)) {
    return Array.from(new Set(str.match(/[A-E]/g) || []));
  }

  // Prefixed format like "B) ...", "B. ...", "B - ...", "OPTION C", "REPONSE: D"
  const leadMatch = str.match(/^(?:(?:OPTION|R[ÉE]PONSE|ANS(?:WER)?|CHOIX)\s*[:\-]?\s*)?([A-E])(?:\s*[).:\-\]]|\s*$)/i);
  if (leadMatch) {
    return [leadMatch[1].toUpperCase()];
  }

  // Fallback: first standalone letter A-E
  const standalone = str.match(/\b([A-E])\b/);
  return standalone ? [standalone[1].toUpperCase()] : [];
}

/**
 * Normalize a raw scoring object into guaranteed clean numbers & policies.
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
      multipleMarkPolicy: base.multipleMarkPolicy === 'zero' ? 'zero' : 'wrong',
      roundingMode: ['exact', 'quarter', 'half'].includes(base.roundingMode) ? base.roundingMode : 'exact',
    };
  }

  const parsedCorrect = Number(String(raw.correct ?? '').replace(',', '.'));
  const correct = Number.isFinite(parsedCorrect) && parsedCorrect > 0 ? round2(parsedCorrect) : round2(base.correct ?? 1);

  const parsedWrong = Number(String(raw.wrong ?? '').replace(',', '.'));
  const wrong = Number.isFinite(parsedWrong)
    ? round2(parsedWrong > 0 ? -Math.abs(parsedWrong) : parsedWrong)
    : round2(base.wrong ?? -0.25);

  const parsedEmpty = Number(String(raw.empty ?? '').replace(',', '.'));
  const empty = Number.isFinite(parsedEmpty) ? round2(parsedEmpty) : round2(base.empty ?? 0);

  const multipleMarkPolicy = raw.multipleMarkPolicy === 'zero' || raw.multipleMarkPolicy === 'wrong'
    ? raw.multipleMarkPolicy
    : (base.multipleMarkPolicy === 'zero' ? 'zero' : 'wrong');

  const roundingMode = ['exact', 'quarter', 'half'].includes(raw.roundingMode)
    ? raw.roundingMode
    : (['exact', 'quarter', 'half'].includes(base.roundingMode) ? base.roundingMode : 'exact');

  return {
    correct,
    wrong: Object.is(wrong, -0) ? 0 : wrong,
    empty: Object.is(empty, -0) ? 0 : empty,
    floorZero: raw.floorZero !== undefined ? Boolean(raw.floorZero) : (base.floorZero !== false),
    multipleMarkPolicy,
    roundingMode,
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
  if (!question || typeof question !== 'object') {
    return { ...base, hasCustomPoints: false, hasCustomWrong: false };
  }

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
    multipleMarkPolicy: base.multipleMarkPolicy,
    roundingMode: base.roundingMode,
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
 * Compute an auto-balanced global scoring rule targeting `targetTotal` (default 20) for `questionCount` questions.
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
 * Distribute `targetTotal` (default 20.00) EXACTLY across `questionCount` questions using clean
 * quarter-point (0.25) increments so Sum(points) === targetTotal with zero rounding drift!
 * Example: 12 questions -> 8 × 1.75 + 4 × 1.50 = 20.00 exact.
 *          15 questions -> 5 × 1.50 + 10 × 1.25 = 20.00 exact.
 */
export function distributeExactPointsPerQuestion(questionCount, targetTotal = 20, step = 0.25) {
  const count = Math.max(1, Math.round(Number(questionCount) || 1));
  const unitsTotal = Math.round(targetTotal / step);
  const baseUnits = Math.floor(unitsTotal / count);
  const remainderUnits = unitsTotal - baseUnits * count;

  // Give the +step bump cleanly to the last `remainderUnits` questions (typically synthesis/harder Qs)
  const points = new Array(count).fill(round2(baseUnits * step));
  for (let i = 0; i < remainderUnits; i++) {
    points[count - 1 - i] = round2((baseUnits + 1) * step);
  }
  return points;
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
 *  - Array of strings/nulls or OMR scan row objects `{ answer, isMultiple, markedOptions, coords, canonicalCoords }`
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
  let multipleCount = 0;

  const rows = questions.map((q, idx) => {
    const qRules = getQuestionScoring(exam, q, schoolBranding);
    maxScore += qRules.correct;

    let detected = null;
    let isMultiple = false;
    let markedOptions = [];
    let coords;
    let canonicalCoords;

    if (Array.isArray(answerList)) {
      const entry = answerList[idx];
      if (entry && typeof entry === 'object') {
        detected = entry.answer ?? null;
        isMultiple = Boolean(entry.isMultiple || (Array.isArray(entry.markedOptions) && entry.markedOptions.length > 1));
        markedOptions = Array.isArray(entry.markedOptions) ? entry.markedOptions : [];
        coords = entry.coords;
        canonicalCoords = entry.canonicalCoords;
      } else {
        detected = entry ?? null;
      }
    } else if (answerList && typeof answerList === 'object') {
      detected = answerList[q?.id] ?? answerList[idx] ?? null;
    }

    if (detected === '') detected = null;
    const detectedLetters = normalizeAnswerLetters(detected);
    const detectedClean = detectedLetters[0] || null;

    const rawCorrectField = q?.correct_answer ?? q?.answer ?? q?.expected_answer ?? q?.correct ?? '';
    const validCorrectLetters = normalizeAnswerLetters(rawCorrectField);
    const correctDisplay = validCorrectLetters.length > 0 ? validCorrectLetters.join('/') : String(rawCorrectField || '');

    let result;
    let earned;

    if (isMultiple) {
      multipleCount += 1;
      if (qRules.multipleMarkPolicy === 'zero') {
        result = 'empty';
        earned = 0;
      } else {
        result = 'wrong';
        earned = qRules.wrong;
        rawPts += qRules.wrong;
        neg += Math.abs(qRules.wrong);
        wrongCount += 1;
      }
    } else if (detectedClean === null) {
      result = 'empty';
      earned = qRules.empty;
      rawPts += qRules.empty;
      emptyCount += 1;
    } else if (validCorrectLetters.includes(detectedClean)) {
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
      detected: isMultiple && markedOptions.length > 1 ? markedOptions.join('+') : detectedClean,
      correct: correctDisplay,
      result,
      isMultiple,
      markedOptions,
      earned: round2(earned),
      maxPoints: qRules.correct,
      wrongPenalty: qRules.wrong,
      hasCustomPoints: qRules.hasCustomPoints,
      hasCustomWrong: qRules.hasCustomWrong,
      topic: q?.topic || q?.subject || 'Général',
      coords,
      canonicalCoords,
    };
  });

  const finalPts = globalRules.floorZero ? Math.max(0, round2(rawPts)) : round2(rawPts);
  const roundedMax = round2(maxScore);
  const roundedNeg = round2(neg);
  const pct = roundedMax > 0 ? Math.max(0, Math.min(100, Math.round((finalPts / roundedMax) * 100))) : 0;
  const rawNote20 = roundedMax > 0 ? (finalPts / roundedMax) * 20 : 0;
  const note20 = applyGradeRounding(rawNote20, globalRules.roundingMode, 20);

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
    multipleCount,
    hasOverrides: hasPerQuestionScoringOverrides(exam, schoolBranding),
    rules: globalRules,
    rows,
  };
}
