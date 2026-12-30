// src/components/QcmScoringModal.jsx
// Quick & Intuitive Modal to configure QCM Scoring (Points per correct answer, Wrong Penalty, Empty, Floor 0 & Auto /20)

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Scale, X, Check, Sparkles, Loader2, AlertCircle } from 'lucide-react';
import {
  QCM_SCORING_PRESETS,
  resolveExamScoring,
  normalizeScoring,
  computeAutoScaleScoring,
  formatScoringRule,
} from '../utils/qcmScoring';

export default function QcmScoringModal({ exam, schoolBranding, onSave, onClose }) {
  const initial = resolveExamScoring(exam, schoolBranding);
  const qCount = Math.max(1, exam?.questionsCount || exam?.questions?.length || 10);

  const [correctStr, setCorrectStr] = useState(String(initial.correct));
  const [wrongStr, setWrongStr] = useState(String(Math.abs(initial.wrong)));
  const [emptyStr, setEmptyStr] = useState(String(initial.empty));
  const [floorZero, setFloorZero] = useState(initial.floorZero !== false);
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const previewScoring = normalizeScoring({
    correct: correctStr,
    wrong: Number(String(wrongStr).replace(',', '.')) > 0 ? -Math.abs(Number(String(wrongStr).replace(',', '.'))) : 0,
    empty: emptyStr,
    floorZero,
  });

  const maxTotal = Math.round(qCount * previewScoring.correct * 100) / 100;

  const applyPreset = (presetScoring) => {
    setCorrectStr(String(presetScoring.correct));
    setWrongStr(String(Math.abs(presetScoring.wrong)));
    setEmptyStr(String(presetScoring.empty));
    setFloorZero(presetScoring.floorZero !== false);
  };

  const applyAuto20 = (withPenalty = false) => {
    const auto = computeAutoScaleScoring(qCount, 20, withPenalty ? 0.25 : null);
    applyPreset(auto);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrMsg('');
    try {
      await onSave(previewScoring);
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
        background: 'rgba(2, 6, 23, 0.68)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 490,
          maxHeight: '92dvh',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 20,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.35)',
          padding: '1.25rem 1.35rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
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
                Barème &amp; Pénalités du QCM
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {exam?.name} · <strong>{qCount} questions</strong>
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
                padding: '0.35rem 0.7rem',
                borderRadius: 99,
                border: '1px solid rgba(16, 185, 129, 0.4)',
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
              <Sparkles size={12} /> Auto sur 20 ({Math.round((20 / qCount) * 100) / 100} / 0)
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

        {/* Inputs Grid */}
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

        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={floorZero}
            onChange={(e) => setFloorZero(e.target.checked)}
            style={{ width: 15, height: 15, accentColor: 'var(--violet)' }}
          />
          <span>Empêcher les notes négatives (plancher minimum à 0)</span>
        </label>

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
              Barème appliqué : <span style={{ color: 'var(--violet)' }}>{formatScoringRule(previewScoring, { includeEmpty: true })}</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
              Appliqué automatiquement au Scanner OMR, Simulateur élève et PDF.
            </div>
          </div>
          <span
            style={{
              padding: '0.28rem 0.7rem',
              borderRadius: 99,
              background: maxTotal === 20 ? 'rgba(16, 185, 129, 0.14)' : 'var(--violet-soft)',
              color: maxTotal === 20 ? '#047857' : 'var(--violet)',
              fontWeight: 900,
              fontSize: '0.78rem',
            }}
          >
            Total max : {maxTotal} pts
          </span>
        </div>

        {errMsg && (
          <div style={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} /> {errMsg}
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', paddingTop: '0.25rem' }}>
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
