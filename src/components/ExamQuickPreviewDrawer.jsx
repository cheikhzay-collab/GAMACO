// src/components/ExamQuickPreviewDrawer.jsx
// Slide-over Quick Preview Drawer (Desktop) / Bottom Sheet (Mobile) for inspecting QCM questions with KaTeX

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Eye,
  EyeOff,
  Search,
  FileText,
  CheckCircle2,
  Edit,
  Camera,
  FileCheck,
  Loader2,
  Lightbulb,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { renderWithMath } from '../utils/mathRenderer';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

function normalizePreviewOptions(options) {
  if (!Array.isArray(options)) return [];
  return options.map((opt, idx) => {
    const letter = LETTERS[idx] || String.fromCharCode(65 + idx);
    if (typeof opt === 'string') {
      const m = opt.match(/^([A-Ea-e])\s*[).\-:]\s*(.*)/s);
      return m ? { id: m[1].toUpperCase(), text: m[2].trim() } : { id: letter, text: opt.trim() };
    }
    if (opt && typeof opt === 'object') {
      return {
        id: String(opt.id || letter).toUpperCase(),
        text: opt.text || opt.value || opt.content || '',
      };
    }
    return { id: letter, text: String(opt || '') };
  });
}

export default function ExamQuickPreviewDrawer({
  exam,
  levelInfo,
  isMobile,
  loadExamQuestions,
  onClose,
  onPrintSubject,
  onPrintCorrection,
  onDownloadOmr,
  onOpenScanner,
  onEdit,
}) {
  const [loadedQuestions, setLoadedQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showAnswers, setShowAnswers] = useState(true);
  const [query, setQuery] = useState('');

  const hasInlineQuestions = Array.isArray(exam?.questions) && exam.questions.length > 0;
  const questions = useMemo(
    () => (hasInlineQuestions ? exam.questions : loadedQuestions),
    [hasInlineQuestions, exam?.questions, loadedQuestions]
  );

  useEffect(() => {
    let active = true;
    if (!exam || hasInlineQuestions || !loadExamQuestions || !exam.id) return undefined;

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return loadExamQuestions(exam.id);
      })
      .then((qs) => {
        if (active) setLoadedQuestions(Array.isArray(qs) ? qs : []);
      })
      .catch(() => {
        if (active) setLoadedQuestions([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [exam, hasInlineQuestions, loadExamQuestions]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const distribution = useMemo(() => {
    const counts = { A: 0, B: 0, C: 0, D: 0, E: 0 };
    questions.forEach((q) => {
      const ans = String(q?.correct_answer || q?.expected_answer || '').trim().toUpperCase();
      if (counts[ans] !== undefined) counts[ans] += 1;
    });
    return Object.entries(counts).filter(([, c]) => c > 0);
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return questions.map((item, idx) => ({ item, idx }));
    return questions
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        const hay = `${item.question || ''} ${item.context || ''} ${item.subject || item.topic || ''} ${item.astuce || ''} ${item.trick || ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [questions, query]);

  if (!exam || typeof document === 'undefined') return null;

  const isPremium = exam.tier === 'premium';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Aperçu : ${exam.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10060,
        background: 'rgba(15, 23, 42, 0.52)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        justifyContent: isMobile ? 'center' : 'flex-end',
        alignItems: isMobile ? 'flex-end' : 'stretch',
      }}
    >
      <div
        className="animate-fade-in"
        style={{
          width: isMobile ? '100%' : 'min(720px, 92vw)',
          height: isMobile ? '91vh' : '100vh',
          background: 'var(--bg-card)',
          borderLeft: isMobile ? 'none' : '1px solid var(--border)',
          borderTop: isMobile ? '1px solid var(--border)' : 'none',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px 0 0 18px',
          boxShadow: '-16px 0 48px rgba(15, 23, 42, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Drawer Header ── */}
        <div
          style={{
            padding: isMobile ? '1rem 1rem 0.85rem' : '1.15rem 1.4rem 0.95rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface, var(--bg-glass))',
            flexShrink: 0,
          }}
        >
          {isMobile && (
            <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto 0.7rem' }} />
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.4rem' }}>
                {levelInfo && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: levelInfo.bg,
                      color: levelInfo.color,
                      border: `1px solid ${levelInfo.border}`,
                      borderRadius: 6,
                      padding: '0.16rem 0.5rem',
                      fontSize: '0.69rem',
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: levelInfo.dot }} />
                    {levelInfo.label}
                  </span>
                )}
                <span
                  style={{
                    fontSize: '0.67rem',
                    padding: '0.15rem 0.48rem',
                    borderRadius: 6,
                    fontWeight: 700,
                    background: isPremium ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.1)',
                    color: isPremium ? '#d97706' : 'var(--emerald)',
                    border: `1px solid ${isPremium ? 'rgba(245, 158, 11, 0.25)' : 'rgba(16, 185, 129, 0.22)'}`,
                  }}
                >
                  {isPremium ? '★ VIP' : 'Gratuit'}
                </span>
                {exam.difficulty && (
                  <span
                    style={{
                      fontSize: '0.67rem',
                      padding: '0.15rem 0.48rem',
                      borderRadius: 6,
                      fontWeight: 700,
                      background: 'rgba(124, 58, 237, 0.1)',
                      color: 'var(--violet)',
                      border: '1px solid rgba(124, 58, 237, 0.22)',
                    }}
                  >
                    {exam.difficulty}
                  </span>
                )}
                {exam.year && (
                  <span
                    style={{
                      fontSize: '0.68rem',
                      padding: '0.15rem 0.48rem',
                      borderRadius: 6,
                      fontWeight: 700,
                      background: 'var(--bg-glass)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {exam.year}
                  </span>
                )}
              </div>

              <h2
                style={{
                  margin: 0,
                  fontSize: isMobile ? '1rem' : '1.12rem',
                  fontWeight: 800,
                  color: 'var(--text-main)',
                  lineHeight: 1.32,
                }}
                dir="auto"
              >
                {exam.name}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l'aperçu"
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={17} />
            </button>
          </div>

          {/* ── Sub-toolbar: Search + Show/Hide answers + Distribution ── */}
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              alignItems: 'center',
              flexWrap: 'wrap',
              marginTop: '0.8rem',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 200px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-subtle)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrer dans les questions..."
                style={{
                  width: '100%',
                  height: 35,
                  paddingLeft: 30,
                  paddingRight: query ? 26 : 10,
                  borderRadius: 9,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.8rem',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  style={{
                    position: 'absolute',
                    right: 7,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-subtle)',
                    cursor: 'pointer',
                    padding: 2,
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAnswers((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 35,
                padding: '0 0.72rem',
                borderRadius: 9,
                border: `1px solid ${showAnswers ? 'rgba(16, 185, 129, 0.32)' : 'var(--border)'}`,
                background: showAnswers ? 'rgba(16, 185, 129, 0.1)' : 'var(--bg-card)',
                color: showAnswers ? '#059669' : 'var(--text-muted)',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {showAnswers ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{showAnswers ? 'Corrigés visibles' : 'Mode élève'}</span>
            </button>
          </div>

          {distribution.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.6rem', fontSize: '0.71rem' }}>
              <span style={{ color: 'var(--text-subtle)', fontWeight: 700 }}>
                {questions.length} Q · Clé :
              </span>
              {distribution.map(([letter, count]) => (
                <span
                  key={letter}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    padding: '0.1rem 0.45rem',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {letter}:{count}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* ── Questions Scroll Body ── */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: isMobile ? '0.9rem' : '1.1rem 1.4rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
          }}
        >
          {loading ? (
            <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={28} className="spin" style={{ color: 'var(--violet)', marginBottom: '0.65rem' }} />
              <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Chargement des questions...</div>
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <BookOpen size={30} style={{ opacity: 0.45, marginBottom: '0.6rem' }} />
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {questions.length === 0 ? 'Aucune question dans ce QCM' : 'Aucune question ne correspond à la recherche'}
              </div>
            </div>
          ) : (
            filteredQuestions.map(({ item: q, idx }) => {
              const opts = normalizePreviewOptions(q.options);
              const correctLetter = String(q.correct_answer || q.expected_answer || '').trim().toUpperCase();
              const topic = q.subject || q.topic || '';

              return (
                <div
                  key={q.id || idx}
                  style={{
                    background: 'var(--bg-surface, var(--bg-glass))',
                    border: '1px solid var(--border)',
                    borderRadius: 13,
                    padding: '0.9rem 1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.45rem' }}>
                    <span
                      style={{
                        background: 'var(--violet)',
                        color: '#fff',
                        fontSize: '0.69rem',
                        fontWeight: 800,
                        padding: '0.14rem 0.48rem',
                        borderRadius: 6,
                      }}
                    >
                      Q{idx + 1}
                    </span>
                    {topic && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border)',
                          borderRadius: 6,
                          padding: '0.12rem 0.5rem',
                        }}
                      >
                        {topic}
                      </span>
                    )}
                    {showAnswers && correctLetter && (
                      <span
                        style={{
                          marginLeft: 'auto',
                          fontSize: '0.69rem',
                          fontWeight: 800,
                          color: '#059669',
                          background: 'rgba(16, 185, 129, 0.12)',
                          border: '1px solid rgba(16, 185, 129, 0.28)',
                          borderRadius: 6,
                          padding: '0.12rem 0.48rem',
                        }}
                      >
                        Réponse : {correctLetter}
                      </span>
                    )}
                  </div>

                  {q.context && (
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                        marginBottom: '0.4rem',
                        padding: '0.45rem 0.65rem',
                        borderRadius: 8,
                        background: 'var(--bg-card)',
                        borderLeft: '2.5px solid var(--violet)',
                        lineHeight: 1.5,
                      }}
                      dir="auto"
                    >
                      {renderWithMath(q.context)}
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      lineHeight: 1.55,
                      marginBottom: '0.6rem',
                    }}
                    dir="auto"
                  >
                    {renderWithMath(q.question || '')}
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                      gap: '0.4rem',
                    }}
                  >
                    {opts.map((opt) => {
                      const isCorrect = showAnswers && opt.id === correctLetter;
                      return (
                        <div
                          key={opt.id}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.45rem',
                            padding: '0.45rem 0.6rem',
                            borderRadius: 9,
                            border: `1px solid ${isCorrect ? 'rgba(16, 185, 129, 0.48)' : 'var(--border)'}`,
                            background: isCorrect ? 'rgba(16, 185, 129, 0.1)' : 'var(--bg-card)',
                            fontSize: '0.8rem',
                            lineHeight: 1.45,
                            color: 'var(--text-main)',
                          }}
                          dir="auto"
                        >
                          <span
                            style={{
                              width: 21,
                              height: 21,
                              borderRadius: 6,
                              flexShrink: 0,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              background: isCorrect ? '#059669' : 'var(--bg-glass)',
                              color: isCorrect ? '#fff' : 'var(--text-muted)',
                            }}
                          >
                            {opt.id}
                          </span>
                          <span style={{ flex: 1, minWidth: 0 }}>{renderWithMath(opt.text)}</span>
                        </div>
                      );
                    })}
                  </div>

                  {showAnswers && (q.astuce || q.trick) && (
                    <div
                      style={{
                        marginTop: '0.6rem',
                        padding: '0.55rem 0.72rem',
                        borderRadius: 9,
                        background: 'rgba(245, 158, 11, 0.08)',
                        border: '1px solid rgba(245, 158, 11, 0.24)',
                        fontSize: '0.76rem',
                        lineHeight: 1.5,
                        color: 'var(--text-main)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.3rem',
                      }}
                      dir="auto"
                    >
                      {q.astuce && (
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'flex-start' }}>
                          <Sparkles size={13} style={{ color: '#d97706', flexShrink: 0, marginTop: 3 }} />
                          <span>{renderWithMath(q.astuce)}</span>
                        </div>
                      )}
                      {q.trick && (
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'flex-start', color: 'var(--text-muted)' }}>
                          <Lightbulb size={13} style={{ color: '#b45309', flexShrink: 0, marginTop: 3 }} />
                          <span>{renderWithMath(q.trick)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ── Sticky Action Footer ── */}
        <div
          style={{
            padding: isMobile
              ? '0.75rem 0.9rem calc(0.9rem + env(safe-area-inset-bottom, 0px))'
              : '0.85rem 1.4rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-surface, var(--bg-glass))',
            display: 'flex',
            gap: '0.45rem',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', flex: 1 }}>
            <button
              type="button"
              onClick={() => onPrintSubject?.(exam)}
              className="btn-action-pill btn-action-sujet"
              style={{ height: 34 }}
            >
              <FileText size={13} /> Sujet PDF
            </button>
            <button
              type="button"
              onClick={() => onPrintCorrection?.(exam)}
              className="btn-action-pill btn-action-corrige"
              style={{ height: 34 }}
            >
              <CheckCircle2 size={13} /> Corrigé
            </button>
            <button
              type="button"
              onClick={() => onDownloadOmr?.(exam, false)}
              className="btn-action-pill btn-action-omr"
              style={{ height: 34 }}
            >
              <FileCheck size={13} /> OMR
            </button>
            <button
              type="button"
              onClick={() => {
                onClose?.();
                onOpenScanner?.(exam);
              }}
              className="btn-action-pill"
              style={{
                height: 34,
                background: 'rgba(14, 165, 233, 0.1)',
                borderColor: 'rgba(14, 165, 233, 0.28)',
                color: '#0284c7',
              }}
            >
              <Camera size={13} /> Scanner
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose?.();
              onEdit?.(exam);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              height: 36,
              padding: '0 0.95rem',
              borderRadius: 9,
              border: 'none',
              background: 'var(--btn-primary-bg)',
              color: '#fff',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: 'var(--btn-primary-shadow)',
            }}
          >
            <Edit size={13} /> Éditer
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
