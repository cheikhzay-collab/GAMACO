// src/components/GenerateQcmModal.jsx
// Studio Moderne de Génération QCM par IA (Analyse multi-formats, KaTeX live, édition & sauvegarde MySQL)

import { useState, useEffect, useMemo } from 'react';
import {
  X,
  HelpCircle,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Edit3,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ExternalLink,
  BookOpen,
  Lightbulb,
} from 'lucide-react';
import { getLessonById } from '../services/lessonService';
import { TRANSLATION_PROVIDERS } from '../services/translationService';
import {
  analyzeLessonForQcm,
  generateQcmFromLessonAI,
  computeQcmStats,
} from '../services/qcmGeneratorService';
import { normalizeLevel } from '../utils/levelHelpers';
import { renderWithMath } from '../utils/mathRenderer';
import { normalizeScoring, computeAutoScaleScoring } from '../utils/qcmScoring';
import useIsMobile from '../hooks/useIsMobile';

const LEVEL_LABELS = {
  common_core_sci: 'Tronc Commun Scientifique',
  common_core_arts: 'Tronc Commun Lettres',
  '1bac_sci': '1ère Bac Sciences Expérimentales',
  '1bac_sm': '1ère Bac Sciences Mathématiques',
  '1bac_arts': '1ère Bac Lettres',
  '2bac_sm': '2ème Bac Sciences Mathématiques',
  '2bac_pc_svt': '2ème Bac Sciences Expérimentales (PC/SVT)',
  '2bac_arts': '2ème Bac Lettres',
};

const SCOPE_OPTIONS = [
  {
    id: 'mixed',
    label: 'Complet (Cours + Exos)',
    desc: 'Équilibre 50% notions + 50% applications',
  },
  {
    id: 'theory',
    label: 'Théorie uniquement',
    desc: 'Définitions, théorèmes, propriétés & formules',
  },
  {
    id: 'exercises',
    label: 'Exercices & Méthodes',
    desc: 'Calculs rapides, astuces et pièges de devoirs',
  },
];

const QUESTION_COUNTS = [10, 15, 20, 30];
const DIFFICULTIES = ['Facile', 'Moyen', 'Difficile'];
const LETTERS = ['A', 'B', 'C', 'D'];

export default function GenerateQcmModal({
  lesson,
  classes = [],
  onClose,
  onSaveExam,
  onOpenExamsPage,
}) {
  const isMobile = useIsMobile(740);

  const [step, setStep] = useState('config'); // 'config' | 'generating' | 'review' | 'done' | 'error'
  const [hydratedLesson, setHydratedLesson] = useState(lesson);
  const [loadingLesson, setLoadingLesson] = useState(false);

  const analysis = useMemo(() => analyzeLessonForQcm(hydratedLesson), [hydratedLesson]);

  const [scopeOverride, setScopeOverride] = useState(null);
  const [langOverride, setLangOverride] = useState(null);
  const scope = scopeOverride || analysis.recommendedScope;
  const lang = langOverride || analysis.detectedLang;

  const [count, setCount] = useState(15);
  const [difficulty, setDifficulty] = useState('Moyen');
  const [provider, setProvider] = useState('auto');
  const [customFocus, setCustomFocus] = useState('');
  const [scoringCorrect, setScoringCorrect] = useState('1');
  const [scoringWrong, setScoringWrong] = useState('0.25');

  const matchingClasses = useMemo(() => {
    const targetLvl = normalizeLevel(lesson?.level);
    return (classes || []).filter((c) => normalizeLevel(c?.level) === targetLvl);
  }, [classes, lesson?.level]);

  const defaultSchool = useMemo(() => {
    if (matchingClasses.length > 0) return matchingClasses[0].name;
    const nl = normalizeLevel(lesson?.level);
    return LEVEL_LABELS[nl] || lesson?.level || 'Lycée';
  }, [matchingClasses, lesson?.level]);

  const [targetSchool, setTargetSchool] = useState(defaultSchool);
  const [examTitle, setExamTitle] = useState(() => `QCM : ${lesson?.title || 'Révision'} (15 Questions)`);
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);

  // Generation & Review State
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [questions, setQuestions] = useState([]);
  const [usedProvider, setUsedProvider] = useState('gemini');
  const [expandedIdx, setExpandedIdx] = useState({});
  const [editingIdx, setEditingIdx] = useState(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorPhase, setErrorPhase] = useState('generate'); // 'generate' | 'save'

  // Load full lesson sections/exercises on mount so analysis is 100% accurate
  useEffect(() => {
    let active = true;
    const hasBody =
      (Array.isArray(lesson?.content?.sections) && lesson.content.sections.length > 0) ||
      (Array.isArray(lesson?.content?.devoir_prime_exercises) && lesson.content.devoir_prime_exercises.length > 0);
    if (hasBody || !lesson?.id) return undefined;

    Promise.resolve()
      .then(() => {
        if (active) setLoadingLesson(true);
        return getLessonById(lesson.id);
      })
      .then((loaded) => {
        if (active && loaded) setHydratedLesson(loaded);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLesson(false);
      });

    return () => {
      active = false;
    };
  }, [lesson]);

  // Escape key to close
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && step !== 'generating' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step, saving]);

  const providerAvailability = useMemo(() => {
    const readKey = (k) => {
      try {
        return Boolean(localStorage.getItem(k));
      } catch {
        return false;
      }
    };
    return {
      auto: true,
      gemini: true,
      deepseek: readKey('deepseekApiKey'),
      groq: readKey('groqApiKey'),
      openai: readKey('openaiApiKey'),
    };
  }, []);

  const stats = useMemo(() => computeQcmStats(questions), [questions]);
  const isAr = lang === 'ar';

  const handleSelectCount = (nextCount) => {
    setCount(nextCount);
    if (!titleManuallyEdited) {
      setExamTitle(`QCM : ${lesson?.title || 'Révision'} (${nextCount} Questions)`);
    }
  };

  const handleGenerate = async () => {
    setStep('generating');
    setErrorMsg('');
    setErrorPhase('generate');
    setProgress(8);
    setStatusLabel('Préparation du contenu pédagogique...');

    try {
      let sourceLesson = hydratedLesson;
      const hasBody =
        (Array.isArray(sourceLesson?.content?.sections) && sourceLesson.content.sections.length > 0) ||
        (Array.isArray(sourceLesson?.content?.devoir_prime_exercises) && sourceLesson.content.devoir_prime_exercises.length > 0);
      if (!hasBody && lesson?.id) {
        const loaded = await getLessonById(lesson.id);
        if (loaded) {
          sourceLesson = loaded;
          setHydratedLesson(loaded);
        }
      }

      const nl = normalizeLevel(sourceLesson?.level);
      const res = await generateQcmFromLessonAI(sourceLesson, {
        levelLabel: LEVEL_LABELS[nl] || sourceLesson?.level || '',
        scope,
        count,
        difficulty,
        lang,
        provider,
        customFocus,
        onProgress: (pct, lbl) => {
          setProgress(pct);
          if (lbl) setStatusLabel(lbl);
        },
      });

      setQuestions(res.questions);
      setUsedProvider(res.provider);
      setEditingIdx(null);
      setExpandedIdx({ 0: true });
      if (!titleManuallyEdited) {
        setExamTitle(`QCM : ${lesson?.title || 'Révision'} (${res.questions.length} Questions)`);
      }
      setStep('review');
    } catch (err) {
      console.error('[GenerateQcmModal]', err);
      setErrorMsg(err?.message || 'Erreur lors de la génération du QCM.');
      setStep('error');
    }
  };

  const handleUpdateQuestion = (idx, patch) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleUpdateOption = (qIdx, optIdx, newVal) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = [...(q.options || [])];
        nextOpts[optIdx] = newVal;
        return { ...q, options: nextOpts };
      })
    );
  };

  const handleDeleteQuestion = (idx) => {
    setQuestions((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((q, newIdx) => ({ ...q, question_number: newIdx + 1 }))
    );
    if (editingIdx === idx) setEditingIdx(null);
  };

  const handleSave = async () => {
    if (questions.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    setErrorPhase('save');
    try {
      const year = String(new Date().getFullYear());
      const finalName = examTitle.trim() || `QCM : ${lesson?.title || 'Révision'} (${questions.length} Questions)`;
      const parsedWrongNum = Number(String(scoringWrong).replace(',', '.'));
      const examScoring = normalizeScoring({
        correct: scoringCorrect,
        wrong: Number.isFinite(parsedWrongNum) && parsedWrongNum > 0 ? -Math.abs(parsedWrongNum) : 0,
        empty: 0,
        floorZero: true,
      });
      await onSaveExam({
        name: finalName,
        school: targetSchool || defaultSchool,
        year,
        tier: 'freemium',
        difficulty,
        scoring: examScoring,
        questions,
        level: lesson?.level,
      });
      setStep('done');
    } catch (err) {
      setErrorMsg(err?.message || 'Échec de l’enregistrement du QCM.');
      setStep('error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Générateur de QCM par IA"
      onClick={(e) => {
        if (e.target === e.currentTarget && step !== 'generating' && !saving) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10080,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: step === 'review' ? '860px' : '700px',
          maxHeight: isMobile ? '93vh' : '91vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          transition: 'max-width 0.2s ease',
        }}
      >
        {/* ── Header ── */}
        <div
          style={{
            padding: isMobile ? '0.95rem 1rem' : '1.08rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            background: 'linear-gradient(135deg, rgba(180, 83, 9, 0.06) 0%, rgba(79, 70, 229, 0.06) 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.72rem', minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '11px',
                background: 'linear-gradient(135deg, #d97706 0%, #4f46e5 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                flexShrink: 0,
                boxShadow: '0 6px 16px rgba(217, 119, 6, 0.22)',
              }}
            >
              <HelpCircle size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: isMobile ? '1rem' : '1.08rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Studio Générateur QCM (IA)
                </h2>
                {loadingLesson ? (
                  <Loader2 size={13} className="spin" style={{ color: 'var(--text-muted)' }} />
                ) : (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      padding: '1px 7px',
                      borderRadius: '999px',
                      background: 'rgba(79, 70, 229, 0.1)',
                      color: '#4338ca',
                      border: '1px solid rgba(79, 70, 229, 0.22)',
                    }}
                  >
                    {analysis.theoryCount} cours · {analysis.exerciseCount} exo{analysis.exerciseCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <p
                style={{
                  margin: '0.16rem 0 0',
                  fontSize: '0.76rem',
                  color: 'var(--text-muted)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {lesson?.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={step === 'generating' || saving}
            aria-label="Fermer"
            style={{
              width: 34,
              height: 34,
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--bg-surface, var(--bg-glass))',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: step === 'generating' ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* ── Body ── */}
        <div
          style={{
            padding: isMobile ? '0.95rem 1rem' : '1.2rem 1.35rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            flex: 1,
          }}
        >
          {step === 'config' && (
            <>
              {/* Row 1: Scope Selector */}
              <div>
                <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.5rem' }}>
                  Périmètre pédagogique
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {SCOPE_OPTIONS.map((opt) => {
                    const active = scope === opt.id;
                    const isRecommended = analysis.recommendedScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScopeOverride(opt.id)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.2rem',
                          padding: '0.68rem 0.78rem',
                          borderRadius: '11px',
                          border: active ? '1.5px solid #4f46e5' : '1px solid var(--border)',
                          background: active ? 'rgba(79, 70, 229, 0.08)' : 'var(--bg-glass)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '0.35rem' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: active ? '#4338ca' : 'var(--text-main)' }}>
                            {opt.label}
                          </span>
                          {isRecommended && (
                            <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '1px 5px', borderRadius: '999px', background: 'rgba(15, 118, 110, 0.12)', color: '#0f766e' }}>
                              Auto
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 2: Count, Difficulty & Language */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                  gap: '0.75rem',
                  padding: '0.85rem 0.95rem',
                  borderRadius: '12px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border)',
                }}
              >
                {/* Question Count */}
                <div>
                  <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.45rem' }}>
                    Nombre de questions
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.32rem' }}>
                    {QUESTION_COUNTS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleSelectCount(n)}
                        style={{
                          padding: '0.38rem 0',
                          borderRadius: '8px',
                          border: count === n ? '1.5px solid #4f46e5' : '1px solid var(--border)',
                          background: count === n ? '#4f46e5' : 'var(--bg-card)',
                          color: count === n ? '#fff' : 'var(--text-main)',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                          cursor: 'pointer',
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Difficulty */}
                <div>
                  <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.45rem' }}>
                    Difficulté
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.32rem' }}>
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDifficulty(d)}
                        style={{
                          padding: '0.38rem 0.2rem',
                          borderRadius: '8px',
                          border: difficulty === d ? '1.5px solid #d97706' : '1px solid var(--border)',
                          background: difficulty === d ? 'rgba(217, 119, 6, 0.14)' : 'var(--bg-card)',
                          color: difficulty === d ? '#b45309' : 'var(--text-main)',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Language */}
                <div>
                  <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.45rem' }}>
                    Langue du QCM
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.32rem' }}>
                    {[
                      { id: 'fr', label: 'Français' },
                      { id: 'ar', label: 'العربية' },
                    ].map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setLangOverride(l.id)}
                        style={{
                          padding: '0.38rem 0.3rem',
                          borderRadius: '8px',
                          border: lang === l.id ? '1.5px solid #0f766e' : '1px solid var(--border)',
                          background: lang === l.id ? 'rgba(15, 118, 110, 0.12)' : 'var(--bg-card)',
                          color: lang === l.id ? '#0f766e' : 'var(--text-main)',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Row 3: Exam Name + Target Class + AI Provider */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: '0.65rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  <label style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    Titre du QCM
                  </label>
                  <input
                    type="text"
                    value={examTitle}
                    onChange={(e) => {
                      setExamTitle(e.target.value);
                      setTitleManuallyEdited(true);
                    }}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-glass)',
                      color: 'var(--text-main)',
                      fontSize: isMobile ? '16px' : '0.82rem',
                      fontWeight: 600,
                    }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  <label style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    Classe / Groupe cible
                  </label>
                  {matchingClasses.length > 0 ? (
                    <select
                      value={targetSchool}
                      onChange={(e) => setTargetSchool(e.target.value)}
                      className="input-control"
                      style={{ padding: '0.52rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem', fontWeight: 600 }}
                    >
                      {matchingClasses.map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                      <option value={LEVEL_LABELS[normalizeLevel(lesson?.level)] || lesson?.level || 'Lycée'}>
                        Tous ({LEVEL_LABELS[normalizeLevel(lesson?.level)] || lesson?.level || 'Niveau'})
                      </option>
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={targetSchool}
                      onChange={(e) => setTargetSchool(e.target.value)}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '0.52rem 0.75rem',
                        borderRadius: '9px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-glass)',
                        color: 'var(--text-main)',
                        fontSize: isMobile ? '16px' : '0.82rem',
                        fontWeight: 600,
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Row 4: AI Provider + Custom Focus */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1.5fr', gap: '0.65rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  <label style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    Moteur IA
                  </label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="input-control"
                    style={{ padding: '0.52rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    {TRANSLATION_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id} disabled={!providerAvailability[p.id]}>
                        {p.label}{!providerAvailability[p.id] ? ' (clé requise)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                  <label style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                    Consigne optionnelle (axes prioritaires)
                  </label>
                  <input
                    type="text"
                    value={customFocus}
                    onChange={(e) => setCustomFocus(e.target.value)}
                    placeholder="Ex : Insister sur les limites, le TVI et les pièges de signe..."
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-glass)',
                      color: 'var(--text-main)',
                      fontSize: isMobile ? '16px' : '0.81rem',
                    }}
                  />
                </div>
              </div>
            </>
          )}

          {step === 'generating' && (
            <div style={{ textAlign: 'center', padding: '1.8rem 0.6rem' }}>
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: '50%',
                  background: 'rgba(79, 70, 229, 0.1)',
                  border: '1px solid rgba(79, 70, 229, 0.24)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.1rem',
                }}
              >
                <Sparkles size={28} style={{ color: '#4f46e5' }} className="spin" />
              </div>
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Création de votre QCM ({count} questions)...
              </h3>
              <p style={{ margin: '0 0 1.15rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {statusLabel || 'Formulation des questions, distracteurs réalistes et corrigés LaTeX.'}
              </p>
              <div
                style={{
                  height: '8px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border)',
                  borderRadius: '999px',
                  overflow: 'hidden',
                  maxWidth: '380px',
                  margin: '0 auto',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.max(8, progress)}%`,
                    background: 'linear-gradient(90deg, #d97706 0%, #4f46e5 100%)',
                    transition: 'width 0.35s ease',
                  }}
                />
              </div>
              <div style={{ marginTop: '0.45rem', fontSize: '0.74rem', fontWeight: 700, color: '#4f46e5', fontVariantNumeric: 'tabular-nums' }}>
                {progress}%
              </div>
            </div>
          )}

          {step === 'review' && (
            <>
              {/* Quality Stats & Balance Strip */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.55rem',
                  padding: '0.7rem 0.9rem',
                  borderRadius: '11px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#059669', background: 'rgba(16,185,129,0.1)', padding: '2px 8px', borderRadius: '999px' }}>
                    {stats.total} questions · {usedProvider}
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.72rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    <span>Répartition :</span>
                    {LETTERS.map((L) => (
                      <span
                        key={L}
                        style={{
                          padding: '1px 6px',
                          borderRadius: '5px',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                        }}
                      >
                        {L}:{stats.distribution[L]}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Inline Barème Selector right in Review Step */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.72rem', fontWeight: 750 }}>
                  <span style={{ color: '#047857' }}>+pts:</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={scoringCorrect}
                    onChange={(e) => setScoringCorrect(e.target.value)}
                    style={{ width: 54, padding: '2px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontWeight: 800, textAlign: 'center', fontSize: '0.74rem' }}
                  />
                  <span style={{ color: '#dc2626' }}>−err:</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={scoringWrong}
                    onChange={(e) => setScoringWrong(e.target.value)}
                    style={{ width: 54, padding: '2px 6px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontWeight: 800, textAlign: 'center', fontSize: '0.74rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const auto = computeAutoScaleScoring(questions.length || 10, 20, null);
                      setScoringCorrect(String(auto.correct));
                      setScoringWrong('0');
                    }}
                    style={{ padding: '2px 8px', borderRadius: 99, border: '1px solid rgba(16,185,129,0.35)', background: 'rgba(16,185,129,0.1)', color: '#047857', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                  >
                    Auto /20
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleGenerate}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.32rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>Régénérer</span>
                </button>
              </div>

              {/* Scrollable Interactive Questions Review List */}
              <div dir={isAr ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: '0.68rem' }}>
                {questions.map((q, idx) => {
                  const isEditing = editingIdx === idx;
                  const isExpanded = Boolean(expandedIdx[idx]);
                  return (
                    <div
                      key={`${q.question_number}-${idx}`}
                      style={{
                        border: isEditing ? '1.5px solid #4f46e5' : '1px solid var(--border)',
                        borderRadius: '12px',
                        background: 'var(--bg-surface, var(--bg-card))',
                        padding: '0.82rem 0.92rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      {/* Question Header */}
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              minWidth: 24,
                              height: 22,
                              padding: '0 6px',
                              borderRadius: '6px',
                              background: '#312e81',
                              color: '#fff',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            Q{idx + 1}
                          </span>
                          {q.context && (
                            <span style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', background: 'var(--bg-glass)', border: '1px solid var(--border)', padding: '1px 7px', borderRadius: '999px' }}>
                              {q.context}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={() => setEditingIdx(isEditing ? null : idx)}
                            title={isEditing ? 'Terminer édition' : 'Éditer cette question'}
                            style={{
                              padding: '0.28rem 0.48rem',
                              borderRadius: '7px',
                              border: '1px solid var(--border)',
                              background: isEditing ? 'rgba(79, 70, 229, 0.12)' : 'var(--bg-card)',
                              color: isEditing ? '#4338ca' : 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.22rem',
                              fontSize: '0.71rem',
                              fontWeight: 600,
                            }}
                          >
                            {isEditing ? <Check size={12} /> : <Edit3 size={12} />}
                            {!isMobile && <span>{isEditing ? 'OK' : 'Éditer'}</span>}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(idx)}
                            title="Retirer cette question"
                            style={{
                              padding: '0.28rem 0.42rem',
                              borderRadius: '7px',
                              border: '1px solid rgba(239, 68, 68, 0.25)',
                              background: 'rgba(239, 68, 68, 0.06)',
                              color: 'var(--danger)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Question Text */}
                      {isEditing ? (
                        <textarea
                          rows={2}
                          value={q.question}
                          onChange={(e) => handleUpdateQuestion(idx, { question: e.target.value })}
                          style={{
                            width: '100%',
                            boxSizing: 'border-box',
                            padding: '0.5rem 0.65rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontSize: '0.82rem',
                            fontFamily: 'inherit',
                          }}
                        />
                      ) : (
                        <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-main)', lineHeight: 1.5 }}>
                          {renderWithMath(q.question)}
                        </div>
                      )}

                      {/* 4 Options Grid (Click letter to change correct answer!) */}
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.4rem' }}>
                        {(q.options || []).map((opt, optIdx) => {
                          const letter = LETTERS[optIdx];
                          const isCorrect = q.correct_answer === letter;
                          return (
                            <div
                              key={optIdx}
                              onClick={() => !isEditing && handleUpdateQuestion(idx, { correct_answer: letter })}
                              title={!isEditing ? 'Cliquer pour définir comme bonne réponse' : undefined}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                padding: '0.45rem 0.62rem',
                                borderRadius: '8px',
                                border: isCorrect ? '1.5px solid #059669' : '1px solid var(--border)',
                                background: isCorrect ? 'rgba(16, 185, 129, 0.09)' : 'var(--bg-card)',
                                cursor: isEditing ? 'default' : 'pointer',
                                fontSize: '0.8rem',
                              }}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUpdateQuestion(idx, { correct_answer: letter });
                                }}
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: '6px',
                                  border: 'none',
                                  background: isCorrect ? '#059669' : 'var(--bg-glass)',
                                  color: isCorrect ? '#fff' : 'var(--text-muted)',
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  flexShrink: 0,
                                  cursor: 'pointer',
                                }}
                              >
                                {letter}
                              </button>
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => handleUpdateOption(idx, optIdx, e.target.value)}
                                  style={{
                                    flex: 1,
                                    padding: '0.26rem 0.45rem',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border)',
                                    background: 'var(--bg-glass)',
                                    color: 'var(--text-main)',
                                    fontSize: '0.78rem',
                                  }}
                                />
                              ) : (
                                <span style={{ color: 'var(--text-main)', lineHeight: 1.4 }}>
                                  {renderWithMath(opt.replace(/^(?:[A-D]|[أبجد])\s*[).:\-–]\s*/i, ''))}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Expandable Correction / Astuce */}
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.32rem',
                            border: 'none',
                            background: 'transparent',
                            color: '#0f766e',
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: '0.15rem 0',
                          }}
                        >
                          <BookOpen size={12} />
                          <span>{isExpanded ? 'Masquer le corrigé' : 'Voir le corrigé & réflexe'}</span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>

                        {isExpanded && (
                          <div
                            style={{
                              marginTop: '0.4rem',
                              padding: '0.6rem 0.72rem',
                              borderRadius: '8px',
                              background: 'var(--bg-glass)',
                              border: '1px solid var(--border)',
                              fontSize: '0.78rem',
                              color: 'var(--text-main)',
                              lineHeight: 1.55,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.4rem',
                            }}
                          >
                            {isEditing ? (
                              <textarea
                                rows={2}
                                value={q.astuce}
                                onChange={(e) => handleUpdateQuestion(idx, { astuce: e.target.value })}
                                style={{
                                  width: '100%',
                                  boxSizing: 'border-box',
                                  padding: '0.42rem 0.55rem',
                                  borderRadius: '7px',
                                  border: '1px solid var(--border)',
                                  background: 'var(--bg-card)',
                                  color: 'var(--text-main)',
                                  fontSize: '0.78rem',
                                  fontFamily: 'inherit',
                                }}
                              />
                            ) : (
                              <div>{renderWithMath(q.astuce)}</div>
                            )}
                            {q.trick && !isEditing && (
                              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.35rem', color: '#b45309', fontSize: '0.75rem', fontWeight: 500 }}>
                                <Lightbulb size={13} style={{ flexShrink: 0, marginTop: '2px' }} />
                                <span>{renderWithMath(q.trick)}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {step === 'done' && (
            <div style={{ textAlign: 'center', padding: '1.6rem 0.5rem' }}>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: '50%',
                  background: 'rgba(16, 185, 129, 0.12)',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 0.9rem',
                }}
              >
                <CheckCircle2 size={30} />
              </div>
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-main)' }}>
                QCM enregistré avec succès !
              </h3>
              <p style={{ margin: '0 0 1.25rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                « {examTitle} » ({questions.length} questions · {difficulty}) est prêt dans l&apos;espace QCM & Concours.
              </p>
              <div style={{ display: 'flex', gap: '0.55rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    onOpenExamsPage?.();
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.6rem 1.05rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                    color: '#fff',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <ExternalLink size={14} />
                  <span>Ouvrir QCM & Concours</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '0.6rem 1.05rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-glass)',
                    color: 'var(--text-main)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Rester dans la bibliothèque
                </button>
              </div>
            </div>
          )}

          {step === 'error' && (
            <div style={{ textAlign: 'center', padding: '1.2rem 0.5rem' }}>
              <AlertCircle size={36} style={{ color: 'var(--danger)', margin: '0 auto 0.75rem', display: 'block' }} />
              <h3 style={{ margin: '0 0 0.4rem', fontSize: '1rem', fontWeight: 700, color: 'var(--danger)' }}>
                {errorPhase === 'save' ? "Échec de l'enregistrement du QCM" : 'Échec de la génération du QCM'}
              </h3>
              <p style={{ margin: '0 0 1.2rem', fontSize: '0.81rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {errorMsg}
              </p>
              <div style={{ display: 'flex', gap: '0.55rem', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '0.56rem 1rem',
                    borderRadius: '9px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-glass)',
                    color: 'var(--text-main)',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => setStep(errorPhase === 'save' && questions.length > 0 ? 'review' : 'config')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.56rem 1.05rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #d97706 0%, #4f46e5 100%)',
                    color: '#fff',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={14} />
                  <span>{errorPhase === 'save' && questions.length > 0 ? 'Retour aux questions' : 'Réessayer'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Sticky Footer (config & review steps) ── */}
        {(step === 'config' || step === 'review') && (
          <div
            style={{
              padding: isMobile
                ? '0.8rem 1rem calc(0.95rem + env(safe-area-inset-bottom, 0px))'
                : '0.9rem 1.35rem',
              borderTop: '1px solid var(--border)',
              background: 'var(--bg-surface, var(--bg-glass))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              flexShrink: 0,
            }}
          >
            {step === 'config' ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    padding: '0.58rem 0.95rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    padding: '0.62rem 1.25rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #d97706 0%, #4f46e5 100%)',
                    color: '#fff',
                    fontSize: '0.83rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(79, 70, 229, 0.22)',
                  }}
                >
                  <Sparkles size={15} />
                  <span>Générer {count} questions QCM</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStep('config')}
                  disabled={saving}
                  style={{
                    padding: '0.58rem 0.95rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  ← Paramètres
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || questions.length === 0}
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    padding: '0.62rem 1.25rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #059669 0%, #0f766e 100%)',
                    color: '#fff',
                    fontSize: '0.83rem',
                    fontWeight: 600,
                    cursor: saving || questions.length === 0 ? 'not-allowed' : 'pointer',
                    opacity: questions.length === 0 ? 0.5 : 1,
                    boxShadow: '0 4px 14px rgba(15, 118, 110, 0.24)',
                  }}
                >
                  {saving ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
                  <span>
                    {saving ? 'Enregistrement...' : `Enregistrer ce QCM (${questions.length} Q)`}
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
