// src/components/QcmScoringModal.jsx
// Upgraded QCM Barème Studio:
//  - Global Scoring (+correct, -wrong, empty, floorZero, Multi-Coche policy, Massar 0.25 rounding)
//  - Per-Question Points & Wrong-Penalty Grid (Q1..Qn) with Exact 20/20 Quarter-Point Distributor
//  - Live Real Total computed from Sum(per-question points)

import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Scale, X, Check, Sparkles, Loader2, AlertCircle, RotateCcw, ListChecks, Sliders } from 'lucide-react';
import {
  QCM_SCORING_PRESETS,
  resolveExamScoring,
  normalizeScoring,
  computeAutoScaleScoring,
  computeExamMaxScore,
  distributeExactPointsPerQuestion,
  formatScoringRule,
} from '../utils/qcmScoring';

export default function QcmScoringModal({ exam, schoolBranding, onSave, onClose }) {
  const initial = resolveExamScoring(exam, schoolBranding);
  const initialQuestions = Array.isArray(exam?.questions) ? exam.questions : [];
  const qCount = Math.max(1, initialQuestions.length || exam?.questionsCount || 10);
  const hasQuestionList = initialQuestions.length > 0;

  const [tab, setTab] = useState('global'); // 'global' | 'per_question'
  const [correctStr, setCorrectStr] = useState(String(initial.correct));
  const [wrongStr, setWrongStr] = useState(String(Math.abs(initial.wrong)));
  const [emptyStr, setEmptyStr] = useState(String(initial.empty));
  const [floorZero, setFloorZero] = useState(initial.floorZero !== false);
  const [multipleMarkPolicy, setMultipleMarkPolicy] = useState(initial.multipleMarkPolicy || 'wrong');
  const [roundingMode, setRoundingMode] = useState(initial.roundingMode || 'exact');

  // Per-question draft overrides: array matching initialQuestions
  const [draftQuestions, setDraftQuestions] = useState(() =>
    initialQuestions.map((q) => ({ ...q }))
  );
  const [questionsDirty, setQuestionsDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const previewScoring = useMemo(
    () =>
      normalizeScoring({
        correct: correctStr,
        wrong: Number(String(wrongStr).replace(',', '.')) > 0 ? -Math.abs(Number(String(wrongStr).replace(',', '.'))) : 0,
        empty: emptyStr,
        floorZero,
        multipleMarkPolicy,
        roundingMode,
      }),
    [correctStr, wrongStr, emptyStr, floorZero, multipleMarkPolicy, roundingMode]
  );

  const previewExam = useMemo(
    () => ({
      ...exam,
      scoring: previewScoring,
      questions: hasQuestionList ? draftQuestions : exam?.questions,
      questionsCount: qCount,
    }),
    [exam, previewScoring, hasQuestionList, draftQuestions, qCount]
  );

  const maxTotal = useMemo(() => computeExamMaxScore(previewExam, schoolBranding), [previewExam, schoolBranding]);

  const customOverrideCount = useMemo(() => {
    if (!hasQuestionList) return 0;
    return draftQuestions.filter(
      (q) =>
        (q.points !== undefined && q.points !== null && String(q.points).trim() !== '') ||
        (q.wrongPenalty !== undefined && q.wrongPenalty !== null && String(q.wrongPenalty).trim() !== '')
    ).length;
  }, [draftQuestions, hasQuestionList]);

  const applyPreset = (presetScoring) => {
    setCorrectStr(String(presetScoring.correct));
    setWrongStr(String(Math.abs(presetScoring.wrong)));
    setEmptyStr(String(presetScoring.empty));
    setFloorZero(presetScoring.floorZero !== false);
    if (presetScoring.multipleMarkPolicy) setMultipleMarkPolicy(presetScoring.multipleMarkPolicy);
    if (presetScoring.roundingMode) setRoundingMode(presetScoring.roundingMode);
  };

  const applyAuto20 = (withPenalty = false) => {
    const auto = computeAutoScaleScoring(qCount, 20, withPenalty ? 0.25 : null);
    applyPreset(auto);
    if (hasQuestionList) {
      // Clear per-question overrides when applying uniform auto scale
      const isExactDivisor = Math.abs(Math.round(qCount * auto.correct * 100) / 100 - 20) < 0.001;
      if (isExactDivisor) {
        setDraftQuestions((prev) => prev.map((q) => ({ ...q, points: undefined, wrongPenalty: undefined })));
        setQuestionsDirty(true);
      } else {
        // Non-divisible count (e.g. 12, 15, 7 Qs): distribute exact clean 0.25 weights summing to 20.00!
        const exactPts = distributeExactPointsPerQuestion(qCount, 20, 0.25);
        setDraftQuestions((prev) =>
          prev.map((q, idx) => ({
            ...q,
            points: exactPts[idx],
            wrongPenalty: withPenalty ? Math.round(-exactPts[idx] * 0.25 * 100) / 100 : undefined,
          }))
        );
        setQuestionsDirty(true);
        setTab('per_question');
      }
    }
  };

  const handleExactDistribute20 = () => {
    if (!hasQuestionList) return;
    const exactPts = distributeExactPointsPerQuestion(draftQuestions.length, 20, 0.25);
    setDraftQuestions((prev) =>
      prev.map((q, idx) => ({
        ...q,
        points: exactPts[idx],
      }))
    );
    setQuestionsDirty(true);
  };

  const handleResetPerQuestion = () => {
    setDraftQuestions((prev) =>
      prev.map((q) => {
        const copy = { ...q };
        delete copy.points;
        delete copy.wrongPenalty;
        return copy;
      })
    );
    setQuestionsDirty(true);
  };

  const updateQuestionPoint = (idx, field, rawVal) => {
    setQuestionsDirty(true);
    setDraftQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        if (rawVal === '' || rawVal === null) {
          const copy = { ...q };
          delete copy[field];
          return copy;
        }
        const parsed = Number(String(rawVal).replace(',', '.'));
        if (!Number.isFinite(parsed)) return q;
        if (field === 'points') {
          return { ...q, points: Math.max(0.25, Math.round(parsed * 100) / 100) };
        }
        return { ...q, wrongPenalty: parsed > 0 ? -Math.abs(Math.round(parsed * 100) / 100) : Math.round(parsed * 100) / 100 };
      })
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg('');
    try {
      await onSave(previewScoring, questionsDirty && hasQuestionList ? draftQuestions : null);
      onClose();
    } catch (err) {
      setErrMsg(err?.message || 'Erreur lors de la sauvegarde du barème.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.7)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.85rem',
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: hasQuestionList ? 600 : 500,
          maxHeight: '92dvh',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 20,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.38)',
          padding: '1.2rem 1.3rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.95rem',
          color: 'var(--text-main)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Scale size={19} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 850, color: 'var(--text-main)' }}>
                Barème &amp; Points par Question
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {exam?.name} · <strong>{qCount} questions</strong>
                {customOverrideCount > 0 && ` · ${customOverrideCount} personnalisée(s)`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs (Global vs Per-Question) */}
        {hasQuestionList && (
          <div style={{ display: 'flex', gap: '0.35rem', padding: '4px', borderRadius: 12, background: 'var(--surface-2, var(--bg-glass))', border: '1px solid var(--border)' }}>
            {[
              { id: 'global', label: 'Barème global & Règles', icon: Sliders },
              { id: 'per_question', label: `Par question (${draftQuestions.length} Q)`, icon: ListChecks },
            ].map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  style={{
                    flex: 1,
                    padding: '0.45rem 0.7rem',
                    borderRadius: 9,
                    border: 'none',
                    background: active ? 'var(--violet)' : 'transparent',
                    color: active ? '#fff' : 'var(--text-muted)',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <Icon size={14} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* ══════════ TAB 1: GLOBAL RULES ══════════ */}
        {tab === 'global' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {/* Presets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Modèles rapides
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => applyAuto20(false)}
                  style={{
                    padding: '0.35rem 0.72rem',
                    borderRadius: 99,
                    border: '1px solid rgba(16, 185, 129, 0.42)',
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#047857',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sparkles size={12} /> Auto exact sur 20 ({qCount} Q)
                </button>
                <button
                  type="button"
                  onClick={() => applyAuto20(true)}
                  style={{
                    padding: '0.35rem 0.7rem',
                    borderRadius: 99,
                    border: '1px solid rgba(99, 102, 241, 0.35)',
                    background: 'var(--violet-soft)',
                    color: 'var(--violet)',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Auto sur 20 (−25%)
                </button>
                {QCM_SCORING_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.scoring)}
                    style={{
                      padding: '0.35rem 0.68rem',
                      borderRadius: 99,
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2, var(--bg-glass))',
                      color: 'var(--text-main)',
                      fontSize: '0.73rem',
                      fontWeight: 750,
                      cursor: 'pointer',
                    }}
                  >
                    {p.label} ({p.desc})
                  </button>
                ))}
              </div>
            </div>

            {/* Core Inputs Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.65rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#047857' }}>Bonne réponse (+)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  className="input-control"
                  value={correctStr}
                  onChange={(e) => setCorrectStr(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: 10, fontWeight: 800, fontSize: '0.9rem', textAlign: 'center' }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#dc2626' }}>Pénalité erreur (−)</span>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  className="input-control"
                  value={wrongStr}
                  onChange={(e) => setWrongStr(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: 10, fontWeight: 800, fontSize: '0.9rem', textAlign: 'center' }}
                />
                <span style={{ fontSize: '0.65rem', color: 'var(--text-subtle)', textAlign: 'center' }}>0 = aucun retrait</span>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-muted)' }}>Sans réponse</span>
                <input
                  type="number"
                  step="0.25"
                  className="input-control"
                  value={emptyStr}
                  onChange={(e) => setEmptyStr(e.target.value)}
                  style={{ width: '100%', padding: '0.52rem 0.65rem', borderRadius: 10, fontWeight: 800, fontSize: '0.9rem', textAlign: 'center' }}
                />
              </label>
            </div>

            {/* Double-Mark Policy + Massar Rounding */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.65rem' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-muted)' }}>Règle Double-Coche (2 cases)</span>
                <select
                  className="input-control"
                  value={multipleMarkPolicy}
                  onChange={(e) => setMultipleMarkPolicy(e.target.value)}
                  style={{ padding: '0.46rem 0.65rem', borderRadius: 10, fontSize: '0.78rem', fontWeight: 700 }}
                >
                  <option value="wrong">Comptée fausse (pénalité appliquée)</option>
                  <option value="zero">Annulée à 0 pt (sans pénalité)</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-muted)' }}>Arrondi de la note / 20</span>
                <select
                  className="input-control"
                  value={roundingMode}
                  onChange={(e) => setRoundingMode(e.target.value)}
                  style={{ padding: '0.46rem 0.65rem', borderRadius: 10, fontSize: '0.78rem', fontWeight: 700 }}
                >
                  <option value="exact">Exact au centième (0,01)</option>
                  <option value="quarter">Au quart de point (0,25 — Massar)</option>
                  <option value="half">Au demi-point (0,50)</option>
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={floorZero}
                onChange={(e) => setFloorZero(e.target.checked)}
                style={{ width: 15, height: 15, accentColor: 'var(--violet)' }}
              />
              <span>Empêcher les notes négatives (plancher minimum à 0)</span>
            </label>
          </div>
        )}

        {/* ══════════ TAB 2: PER-QUESTION BARÈME GRID ══════════ */}
        {tab === 'per_question' && hasQuestionList && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                Laissez vide pour hériter du barème global ({formatScoringRule(previewScoring)}).
              </span>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleExactDistribute20}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: 8,
                    border: '1px solid rgba(16,185,129,0.42)',
                    background: 'rgba(16,185,129,0.12)',
                    color: '#047857',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sparkles size={12} /> Répartir exact 20/20
                </button>
                <button
                  type="button"
                  onClick={handleResetPerQuestion}
                  className="btn-outline"
                  style={{
                    padding: '0.3rem 0.6rem',
                    borderRadius: 8,
                    fontSize: '0.72rem',
                    fontWeight: 750,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <RotateCcw size={12} /> Uniformiser
                </button>
              </div>
            </div>

            <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.38rem', paddingRight: 2 }}>
              {draftQuestions.map((q, idx) => {
                const hasPts = q.points !== undefined && q.points !== null && String(q.points) !== '';
                const hasWrg = q.wrongPenalty !== undefined && q.wrongPenalty !== null && String(q.wrongPenalty) !== '';
                return (
                  <div
                    key={q.id || idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '42px minmax(0, 1fr) 86px 86px',
                      gap: '0.45rem',
                      alignItems: 'center',
                      padding: '0.4rem 0.55rem',
                      borderRadius: 10,
                      background: hasPts || hasWrg ? 'rgba(99,102,241,0.07)' : 'var(--bg-glass)',
                      border: `1px solid ${hasPts || hasWrg ? 'rgba(99,102,241,0.32)' : 'var(--border)'}`,
                    }}
                  >
                    <span style={{ fontWeight: 900, fontSize: '0.78rem', color: 'var(--violet)' }}>Q{idx + 1}</span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {String(q.question || q.topic || `Question ${idx + 1}`).replace(/\$+/g, '').slice(0, 48)}
                    </span>
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      className="input-control"
                      value={hasPts ? q.points : ''}
                      placeholder={`+${previewScoring.correct}`}
                      onChange={(e) => updateQuestionPoint(idx, 'points', e.target.value)}
                      title={`Points attribués à Q${idx + 1}`}
                      style={{ padding: '0.32rem 0.4rem', borderRadius: 8, fontSize: '0.78rem', fontWeight: 800, textAlign: 'center', color: '#047857' }}
                    />
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      className="input-control"
                      value={hasWrg ? Math.abs(Number(q.wrongPenalty)) : ''}
                      placeholder={`-${Math.abs(previewScoring.wrong)}`}
                      onChange={(e) => updateQuestionPoint(idx, 'wrongPenalty', e.target.value)}
                      title={`Pénalité d'erreur pour Q${idx + 1}`}
                      style={{ padding: '0.32rem 0.4rem', borderRadius: 8, fontSize: '0.78rem', fontWeight: 800, textAlign: 'center', color: '#dc2626' }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Summary Preview */}
        <div
          style={{
            padding: '0.75rem 0.9rem',
            borderRadius: 12,
            background: 'var(--surface-2, var(--bg-glass))',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontSize: '0.8rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>
              Barème : <span style={{ color: 'var(--violet)' }}>{formatScoringRule(previewScoring, { includeEmpty: true })}</span>
              {customOverrideCount > 0 && (
                <span style={{ marginLeft: 6, fontSize: '0.7rem', padding: '1px 6px', borderRadius: 99, background: 'var(--violet-soft)', color: 'var(--violet)' }}>
                  +{customOverrideCount} Q personnalisées
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
              Note finale convertie automatiquement sur 20 ({roundingMode === 'quarter' ? 'arrondi 0,25' : roundingMode === 'half' ? 'arrondi 0,5' : 'précis 0,01'}).
            </div>
          </div>
          <span
            style={{
              padding: '0.3rem 0.75rem',
              borderRadius: 99,
              background: maxTotal === 20 ? 'rgba(16, 185, 129, 0.14)' : 'var(--violet-soft)',
              color: maxTotal === 20 ? '#047857' : 'var(--violet)',
              fontWeight: 900,
              fontSize: '0.8rem',
            }}
          >
            Total réel : {maxTotal} pts
          </span>
        </div>

        {errMsg && (
          <div style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} /> {errMsg}
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', paddingTop: '0.2rem' }}>
          <button type="button" onClick={onClose} className="btn-outline" style={{ padding: '0.52rem 1rem', borderRadius: 10, fontSize: '0.8rem', fontWeight: 750 }}>
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn"
            style={{
              padding: '0.52rem 1.15rem',
              borderRadius: 10,
              fontSize: '0.8rem',
              fontWeight: 850,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {saving ? <Loader2 size={14} className="spin" /> : <Check size={14} strokeWidth={3} />}
            <span>{saving ? 'Enregistrement...' : 'Appliquer le barème'}</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
