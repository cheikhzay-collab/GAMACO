// src/components/TranslateModal.jsx
// Studio Moderne de Traduction IA (Arabe MEN RTL <-> Français BIOF LTR / English)
// Préservation des figures/images, découpage intelligent en lots, aperçu KaTeX & responsive mobile.

import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Globe,
  CheckCircle2,
  AlertCircle,
  Languages,
  Sparkles,
  Image as ImageIcon,
  ExternalLink,
  Loader2,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import {
  translateLesson,
  detectLessonLanguage,
  SUPPORTED_LANGUAGES,
  TRANSLATION_PROVIDERS,
} from '../services/translationService';
import { getLessonById, addLesson } from '../services/lessonService';
import { renderWithMath } from '../utils/mathRenderer';
import useIsMobile from '../hooks/useIsMobile';

export default function TranslateModal({ lesson, onClose, onSuccess }) {
  const isMobile = useIsMobile(720);

  const detectedSourceLang = useMemo(() => detectLessonLanguage(lesson), [lesson]);
  const [selectedLang, setSelectedLang] = useState(() => (detectedSourceLang === 'ar' ? 'fr' : 'ar'));
  const [selectedProvider, setSelectedProvider] = useState('auto');
  const [publishActive, setPublishActive] = useState(true);

  const [step, setStep] = useState('select'); // 'select' | 'translating' | 'preview' | 'done' | 'error'
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [translatedLesson, setTranslatedLesson] = useState(null);
  const [editableTitle, setEditableTitle] = useState('');
  const [savedLessonId, setSavedLessonId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Close on Escape
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && step !== 'translating' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step, saving]);

  const selectedLangInfo = SUPPORTED_LANGUAGES.find((l) => l.code === selectedLang) || SUPPORTED_LANGUAGES[0];
  const isRTL = selectedLangInfo.dir === 'rtl';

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
      gemini: true, // Always selectable thanks to server proxy fallback
      deepseek: readKey('deepseekApiKey'),
      groq: readKey('groqApiKey'),
      openai: readKey('openaiApiKey'),
    };
  }, []);

  const handleTranslate = async () => {
    setStep('translating');
    setErrorMsg('');
    setProgress(4);
    setStatusLabel('Chargement complet de la fiche depuis la base...');

    try {
      let fullLesson = lesson;
      const hasBody =
        (Array.isArray(fullLesson?.content?.sections) && fullLesson.content.sections.length > 0) ||
        (Array.isArray(fullLesson?.content?.devoir_prime_exercises) && fullLesson.content.devoir_prime_exercises.length > 0);
      if (!hasBody) {
        const loaded = await getLessonById(lesson.id);
        if (loaded) fullLesson = loaded;
      }
      if (!fullLesson) throw new Error('Fiche de cours introuvable.');

      const result = await translateLesson(fullLesson, selectedLang, {
        provider: selectedProvider,
        publishActive,
        onProgress: (pct, label) => {
          setProgress(pct);
          if (label) setStatusLabel(label);
        },
      });

      setTranslatedLesson(result);
      setEditableTitle(result.title || '');
      setStep('preview');
    } catch (err) {
      console.error('[TranslateModal]', err);
      setErrorMsg(err?.message || 'Une erreur est survenue lors de la traduction.');
      setStep('error');
    }
  };

  const handleSave = async () => {
    if (!translatedLesson) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const finalTitle = editableTitle.trim() || translatedLesson.title;
      const payloadToSave = {
        ...translatedLesson,
        title: finalTitle,
        isActive: publishActive,
        content: {
          ...(translatedLesson.content || {}),
          header: {
            ...(translatedLesson.content?.header || {}),
            fiche_title: finalTitle.replace(/\s*\((?:نسخة عربية|Version FR|English)\)/gi, '').trim(),
          },
        },
      };
      delete payloadToSave._metaStats;

      const newId = await addLesson(payloadToSave);
      setSavedLessonId(newId);
      setStep('done');
      onSuccess?.({ newId, language: selectedLang, title: finalTitle });
    } catch (err) {
      setErrorMsg(`Échec de l'enregistrement : ${err?.message || 'Erreur inconnue'}`);
      setStep('error');
    } finally {
      setSaving(false);
    }
  };

  const previewItems = useMemo(() => {
    if (!translatedLesson?.content) return [];
    const secs = Array.isArray(translatedLesson.content.sections) ? translatedLesson.content.sections : [];
    if (secs.length > 0) {
      return secs.slice(0, 4).map((s, i) => ({
        key: s.id || i,
        title: s.title || s.section_header || `Section ${i + 1}`,
        body:
          s.content ||
          (Array.isArray(s.items) ? s.items.map((it) => it?.text || '').filter(Boolean).slice(0, 2).join('\n') : '') ||
          '',
      }));
    }
    const dp = Array.isArray(translatedLesson.content.devoir_prime_exercises)
      ? translatedLesson.content.devoir_prime_exercises
      : [];
    return dp.slice(0, 3).map((ex, i) => ({
      key: ex.id || i,
      title: ex.title || `Exercice ${i + 1}`,
      body: ex.intro || ex.questions?.[0]?.statement || '',
    }));
  }, [translatedLesson]);

  const preservedAssets = translatedLesson?._metaStats?.preservedAssetsCount || 0;
  const usedProvider = translatedLesson?._metaStats?.provider || selectedProvider;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Traduction par IA"
      onClick={(e) => {
        if (e.target === e.currentTarget && step !== 'translating' && !saving) onClose?.();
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
        padding: isMobile ? 0 : '1.1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '660px',
          maxHeight: isMobile ? '92vh' : '90vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Header ── */}
        <div
          style={{
            padding: isMobile ? '0.95rem 1rem' : '1.1rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.06) 0%, rgba(15, 118, 110, 0.05) 100%)',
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
                background: 'linear-gradient(135deg, #2563eb 0%, #0f766e 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                flexShrink: 0,
                boxShadow: '0 6px 16px rgba(37, 99, 235, 0.24)',
              }}
            >
              <Languages size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: isMobile ? '1rem' : '1.08rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  Studio de Traduction IA
                </h2>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    padding: '1px 7px',
                    borderRadius: '999px',
                    background: 'rgba(37, 99, 235, 0.1)',
                    color: '#2563eb',
                    border: '1px solid rgba(37, 99, 235, 0.22)',
                  }}
                >
                  Source : {detectedSourceLang === 'ar' ? 'Arabe' : 'Français'}
                </span>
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
                {lesson.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={step === 'translating' || saving}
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
              cursor: step === 'translating' ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* ── Body ── */}
        <div
          style={{
            padding: isMobile ? '1rem' : '1.25rem 1.35rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.1rem',
            flex: 1,
          }}
        >
          {step === 'select' && (
            <>
              {/* Target Language Selector */}
              <div>
                <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.55rem' }}>
                  Langue cible
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const active = selectedLang === lang.code;
                    const isSameAsSource = lang.code === detectedSourceLang;
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => setSelectedLang(lang.code)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.28rem',
                          padding: '0.72rem 0.82rem',
                          borderRadius: '11px',
                          border: active ? '1.5px solid #2563eb' : '1px solid var(--border)',
                          background: active ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-glass)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '5px',
                              background: active ? '#2563eb' : 'var(--bg-card)',
                              color: active ? '#fff' : 'var(--text-muted)',
                              border: active ? 'none' : '1px solid var(--border)',
                            }}
                          >
                            {lang.badge}
                          </span>
                          {isSameAsSource && (
                            <span style={{ fontSize: '0.64rem', color: 'var(--text-subtle)' }}>Langue source</span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: active ? '#2563eb' : 'var(--text-main)' }}>
                          {lang.shortLabel}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {lang.code === 'ar'
                            ? 'Terminologie MEN Maroc + RTL'
                            : lang.code === 'fr'
                              ? 'Terminologie officielle BIOF'
                              : 'Academic Math LTR'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* AI Provider Selector */}
              <div>
                <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.55rem' }}>
                  Moteur d&apos;Intelligence Artificielle
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(3, 1fr)', gap: '0.48rem' }}>
                  {TRANSLATION_PROVIDERS.map((prov) => {
                    const available = providerAvailability[prov.id];
                    const active = selectedProvider === prov.id;
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        disabled={!available}
                        onClick={() => available && setSelectedProvider(prov.id)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: '0.18rem',
                          padding: '0.62rem 0.72rem',
                          borderRadius: '10px',
                          border: active ? `1.5px solid ${prov.color}` : '1px solid var(--border)',
                          background: active ? `${prov.color}12` : 'var(--bg-glass)',
                          opacity: available ? 1 : 0.45,
                          cursor: available ? 'pointer' : 'not-allowed',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: active ? prov.color : 'var(--text-main)' }}>
                            {prov.name}
                          </span>
                          <span style={{ fontSize: '0.64rem', fontWeight: 600, color: active ? prov.color : 'var(--text-muted)' }}>
                            {available ? prov.badge : 'Non configuré'}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{prov.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Guarantees Info Box */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.65rem',
                  padding: '0.78rem 0.9rem',
                  borderRadius: '11px',
                  background: 'rgba(15, 118, 110, 0.07)',
                  border: '1px solid rgba(15, 118, 110, 0.2)',
                  fontSize: '0.77rem',
                  color: 'var(--text-main)',
                  lineHeight: 1.48,
                }}
              >
                <ShieldCheck size={17} style={{ color: '#0f766e', flexShrink: 0, marginTop: '1px' }} />
                <div>
                  <strong>Protection intelligente intégrée :</strong> Les équations LaTeX, courbes, schémas SVG et images sont isolés puis réinjectés à l&apos;identique. Les longs documents sont traduits par lots successifs sans jamais être tronqués.
                </div>
              </div>
            </>
          )}

          {step === 'translating' && (
            <div style={{ textAlign: 'center', padding: '1.6rem 0.5rem' }}>
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: '50%',
                  background: 'rgba(37, 99, 235, 0.1)',
                  border: '1px solid rgba(37, 99, 235, 0.22)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.1rem',
                }}
              >
                <Globe size={30} style={{ color: '#2563eb' }} className="spin" />
              </div>
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Traduction en cours vers {selectedLangInfo.shortLabel}...
              </h3>
              <p style={{ margin: '0 0 1.15rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {statusLabel || 'Préservation du LaTeX et terminologie officielle du MEN.'}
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
                    width: `${Math.max(6, progress)}%`,
                    background: 'linear-gradient(90deg, #2563eb 0%, #0f766e 100%)',
                    transition: 'width 0.35s ease',
                  }}
                />
              </div>
              <div style={{ marginTop: '0.45rem', fontSize: '0.74rem', fontWeight: 700, color: '#2563eb', fontVariantNumeric: 'tabular-nums' }}>
                {progress}%
              </div>
            </div>
          )}

          {step === 'preview' && translatedLesson && (
            <>
              {/* Success Summary Badges */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.26rem 0.65rem',
                    borderRadius: '999px',
                    background: 'rgba(16, 185, 129, 0.1)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    color: '#059669',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                  }}
                >
                  <CheckCircle2 size={13} />
                  Traduit via {usedProvider}
                </span>
                {preservedAssets > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      padding: '0.26rem 0.65rem',
                      borderRadius: '999px',
                      background: 'rgba(37, 99, 235, 0.1)',
                      border: '1px solid rgba(37, 99, 235, 0.22)',
                      color: '#2563eb',
                      fontSize: '0.73rem',
                      fontWeight: 600,
                    }}
                  >
                    <ImageIcon size={12} />
                    {preservedAssets} figure{preservedAssets > 1 ? 's' : ''} préservée{preservedAssets > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              {/* Editable Title + Publish Toggle */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Titre de la nouvelle fiche traduite
                </label>
                <input
                  type="text"
                  dir={isRTL ? 'rtl' : 'ltr'}
                  value={editableTitle}
                  onChange={(e) => setEditableTitle(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '0.58rem 0.8rem',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-glass)',
                    color: 'var(--text-main)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                  }}
                />
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.48rem',
                    fontSize: '0.79rem',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={publishActive}
                    onChange={(e) => setPublishActive(e.target.checked)}
                    style={{ width: 15, height: 15, accentColor: '#0f766e' }}
                  />
                  <span>Activer immédiatement la fiche dans la bibliothèque (visible aux élèves)</span>
                </label>
              </div>

              {/* Live KaTeX Preview */}
              <div
                dir={isRTL ? 'rtl' : 'ltr'}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  background: 'var(--bg-glass)',
                  padding: '0.9rem 1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  maxHeight: '260px',
                  overflowY: 'auto',
                }}
              >
                <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Aperçu rendu KaTeX ({previewItems.length} premiers blocs)
                </div>
                {previewItems.map((it) => (
                  <div
                    key={it.key}
                    style={{
                      padding: '0.68rem 0.78rem',
                      borderRadius: '9px',
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '0.3rem' }}>
                      {renderWithMath(it.title)}
                    </div>
                    {it.body && (
                      <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                        {renderWithMath(it.body.length > 260 ? `${it.body.slice(0, 260)}…` : it.body)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 'done' && (
            <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem' }}>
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
                Fiche traduite enregistrée !
              </h3>
              <p style={{ margin: '0 0 1.25rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                « {editableTitle} » a été ajoutée à votre bibliothèque.
              </p>
              <div style={{ display: 'flex', gap: '0.55rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                {savedLessonId && (
                  <Link
                    to={`/admin/lessons/${savedLessonId}/edit`}
                    onClick={onClose}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.6rem 1.05rem',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                      color: '#fff',
                      textDecoration: 'none',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>Ouvrir dans l&apos;éditeur</span>
                  </Link>
                )}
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
                  Retour à la bibliothèque
                </button>
              </div>
            </div>
          )}

          {step === 'error' && (
            <div style={{ textAlign: 'center', padding: '1rem 0.4rem' }}>
              <AlertCircle size={36} style={{ color: 'var(--danger)', margin: '0 auto 0.75rem', display: 'block' }} />
              <h3 style={{ margin: '0 0 0.4rem', fontSize: '1rem', fontWeight: 700, color: 'var(--danger)' }}>
                Échec de la traduction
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
                  onClick={() => setStep('select')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.56rem 1.05rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #2563eb 0%, #0f766e 100%)',
                    color: '#fff',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={14} />
                  <span>Réessayer</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── Sticky Footer (select & preview steps) ── */}
        {(step === 'select' || step === 'preview') && (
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
            {step === 'select' ? (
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
                  onClick={handleTranslate}
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    padding: '0.62rem 1.25rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #2563eb 0%, #0f766e 100%)',
                    color: '#fff',
                    fontSize: '0.83rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.22)',
                  }}
                >
                  <Sparkles size={15} />
                  <span>Traduire en {selectedLangInfo.shortLabel}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStep('select')}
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
                  ← Retour
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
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
                    cursor: saving ? 'wait' : 'pointer',
                    boxShadow: '0 4px 14px rgba(15, 118, 110, 0.24)',
                  }}
                >
                  {saving ? <Loader2 size={15} className="spin" /> : <CheckCircle2 size={15} />}
                  <span>{saving ? 'Enregistrement...' : 'Enregistrer la fiche traduite'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
