import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X, Printer, SlidersHorizontal, Check, Copy, RotateCcw, Save,
  Columns2, Rows3, ZoomIn, ZoomOut, Scale, Shuffle, FileSpreadsheet,
  Sparkles, Palette, ShieldCheck, BookOpen, Calculator, Clock, Eye,
  PanelLeft, Loader2, ExternalLink
} from 'lucide-react';
import { generateSubjectHTML, generateCorrectionHTML } from '../utils/generateExamPDF';
import { generateAnswerSheet } from '../utils/generateAnswerSheet';
import { resolveExamScoring, formatScoringRule } from '../utils/qcmScoring';
import { buildPdfDocumentTitle, getLevelDisplayName } from '../utils/levelHelpers';
import QcmScoringModal from './QcmScoringModal';

const QCM_PDF_TEMPLATES = [
  { id: 'concours_compact', label: 'Concours Compact', short: 'Compact 2 Col', badge: 'Recommandé' },
  { id: 'premium_royal', label: 'Royal Institutionnel', short: 'Royal', badge: 'Prestige' },
  { id: 'anisse_classic', label: 'Devoir ANISSE', short: 'ANISSE', badge: 'Classique' },
  { id: 'classic_latex', label: 'Classique LaTeX', short: 'LaTeX', badge: 'Académique' },
  { id: 'modern_minimalist', label: 'Moderne Épuré', short: 'Moderne', badge: 'Épuré' },
  { id: 'compact_eco', label: 'Compact Éco', short: 'Éco 1 Col', badge: 'Éco' },
  { id: 'super_eco', label: 'Super Économique', short: 'Super Éco', badge: 'Max Éco' },
];

const FONT_FAMILIES = [
  { value: 'Computer Modern Serif', label: 'Computer Modern (LaTeX)' },
  { value: 'STIX Two Text', label: 'STIX Two Text (Maths)' },
  { value: 'Cairo', label: 'Cairo (Arabe moderne)' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Inter', label: 'Inter (Sans-serif)' },
  { value: 'Patrick Hand', label: 'Patrick Hand (Manuscrit)' },
  { value: 'Kalam', label: 'Kalam (Manuscrit)' },
  { value: 'Caveat', label: 'Caveat (Manuscrit)' },
];

const FONT_SIZES = ['9pt', '10pt', '10.5pt', '11pt', '11.5pt', '12pt', '13pt'];

const MARGIN_PRESETS = [
  { id: 'compact', label: 'Compactes' },
  { id: 'standard', label: 'Standard' },
  { id: 'wide', label: 'Larges' },
];

const readLocal = (key, fallback) => {
  try {
    const val = localStorage.getItem(key);
    return val !== null && val !== '' ? val : fallback;
  } catch {
    return fallback;
  }
};

const readBoolLocal = (key, fallback) => {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
    return fallback;
  } catch {
    return fallback;
  }
};

/**
 * Deterministic Modèle B generator (shuffles question order cleanly while preserving keys).
 */
function buildVariantBQuestions(questions, seedStr = 'B') {
  if (!Array.isArray(questions) || questions.length <= 1) return questions || [];
  let seed = 0;
  const s = String(seedStr || 'B');
  for (let i = 0; i < s.length; i += 1) {
    seed = ((seed * 31) + s.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const copy = questions.map((q) => ({ ...q }));
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export default function QcmPrintStudioModal({
  exam,
  initialMode = 'sujet',
  schoolsList = [],
  schoolBranding = null,
  onUpdateScoring = null,
  onTemplateSaved = null,
  standalone = false,
  onClose = null,
}) {
  const [scoringOverride, setScoringOverride] = useState(null);
  const localExam = useMemo(() => {
    if (!exam) return null;
    return scoringOverride ? { ...exam, scoring: scoringOverride } : exam;
  }, [exam, scoringOverride]);

  const [docMode, setDocMode] = useState(initialMode === 'corrige' ? 'corrige' : 'sujet');
  const [templateStyle, setTemplateStyle] = useState(() => readLocal('pdf_template_style', 'concours_compact'));
  const [fontFamily, setFontFamily] = useState(() => readLocal('pdf_font_family', 'Computer Modern Serif'));
  const [fontSize, setFontSize] = useState(() => readLocal('pdf_font_size', '11pt'));
  const [pageMargins, setPageMargins] = useState(() => readLocal('pdf_page_margins', 'standard'));
  const [avoidPageBreaks, setAvoidPageBreaks] = useState(() => readBoolLocal('pdf_avoid_page_breaks', true));
  const [forcePrintColors, setForcePrintColors] = useState(() => readBoolLocal('pdf_force_print_colors', true));
  const [showSidebar, setShowSidebar] = useState(() => readBoolLocal('pdf_show_sidebar', false));
  const [layoutColumns, setLayoutColumns] = useState(2);
  const [showCover, setShowCover] = useState(() => {
    const t = readLocal('pdf_template_style', 'concours_compact');
    return !(t === 'concours_compact' || t === 'compact_eco' || t === 'super_eco');
  });
  const [showTricks, setShowTricks] = useState(true);
  const [duration, setDuration] = useState(() => {
    const count = exam?.questions?.length || exam?.questionsCount || 10;
    return `${Math.ceil(count * 1.5)} min`;
  });
  const [calculatorAllowed, setCalculatorAllowed] = useState(null); // null | true | false
  const [modelVariant, setModelVariant] = useState(''); // '' | 'B'

  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showScoringModal, setShowScoringModal] = useState(false);
  const [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 860 ? 0.65 : 0.92));
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < 820 : false));

  const [previewHtml, setPreviewHtml] = useState('');
  const [iframeHeight, setIframeHeight] = useState(1180);
  const [rendering, setRendering] = useState(true);
  const [downloadingOmr, setDownloadingOmr] = useState(false);
  const [toast, setToast] = useState(null);

  const iframeRef = useRef(null);
  const toastTimerRef = useRef(null);

  const flashToast = useCallback((text, tone = 'success') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 820;
      setIsMobile(mobile);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Update cover default intelligently when switching between compact and full templates
  const handleSelectTemplate = (nextId) => {
    setTemplateStyle(nextId);
    const isCompact = nextId === 'concours_compact' || nextId === 'compact_eco' || nextId === 'super_eco';
    setShowCover(!isCompact);
    if (nextId === 'compact_eco' || nextId === 'super_eco') {
      setLayoutColumns(1);
    } else if (nextId === 'concours_compact') {
      setLayoutColumns(2);
    }
  };

  const resolvedLevel = localExam?.level || localExam?.school || '';
  const activeScoring = useMemo(
    () => resolveExamScoring(localExam, schoolBranding),
    [localExam, schoolBranding]
  );
  const scoringRuleText = useMemo(
    () => formatScoringRule(activeScoring, { includeEmpty: true, frenchComma: true }),
    [activeScoring]
  );

  const effectiveQuestions = useMemo(() => {
    const base = Array.isArray(localExam?.questions) ? localExam.questions : [];
    if (modelVariant === 'B') {
      return buildVariantBQuestions(base, `${localExam?.id || 'QCM'}-B`);
    }
    return base;
  }, [localExam, modelVariant]);

  const suggestedFilename = useMemo(() => {
    return buildPdfDocumentTitle({
      level: getLevelDisplayName(resolvedLevel) || resolvedLevel,
      docType: docMode === 'corrige' ? 'Corrigé QCM' : 'Sujet QCM',
      title: `${localExam?.name || 'QCM'}${modelVariant ? ` (Modèle ${modelVariant})` : ''}`,
      fallbackTitle: 'QCM',
    });
  }, [resolvedLevel, docMode, localExam, modelVariant]);

  // Live HTML regeneration (debounced lightly for crisp typing in Duration)
  useEffect(() => {
    if (!localExam) return undefined;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      if (!cancelled) setRendering(true);
      try {
        const settingsPayload = {
          examId: localExam.id,
          schoolsList,
          templateStyle,
          fontFamily,
          fontSize,
          pageMargins,
          avoidPageBreaks,
          forcePrintColors,
          showSidebar,
          layoutColumns,
          showCover,
          showTricks,
          scoringRule: scoringRuleText,
          scoring: activeScoring,
          duration: duration.trim() || `${Math.ceil(effectiveQuestions.length * 1.5)} min`,
          calculatorAllowed,
          modelVariant: modelVariant || '',
          isStudioPreview: true,
        };

        const html = docMode === 'corrige'
          ? generateCorrectionHTML(localExam.name, resolvedLevel, localExam.year, effectiveQuestions, settingsPayload)
          : await generateSubjectHTML(localExam.name, resolvedLevel, localExam.year, effectiveQuestions, settingsPayload);

        if (!cancelled) {
          setPreviewHtml(html);
          setRendering(false);
        }
      } catch (err) {
        console.error('[QcmPrintStudio] HTML generation failed:', err);
        if (!cancelled) {
          setRendering(false);
          flashToast('Erreur lors de la génération de l’aperçu PDF.', 'error');
        }
      }
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    localExam,
    docMode,
    resolvedLevel,
    effectiveQuestions,
    schoolsList,
    templateStyle,
    fontFamily,
    fontSize,
    pageMargins,
    avoidPageBreaks,
    forcePrintColors,
    showSidebar,
    layoutColumns,
    showCover,
    showTricks,
    scoringRuleText,
    activeScoring,
    duration,
    calculatorAllowed,
    modelVariant,
    flashToast,
  ]);

  const handlePrint = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) {
      flashToast('Aperçu en cours de chargement…', 'error');
      return;
    }
    try {
      win.document.title = suggestedFilename;
    } catch {
      // Ignore cross-frame title errors
    }
    win.focus();
    win.print();
  }, [suggestedFilename, flashToast]);

  const handleOpenNewTab = useCallback(() => {
    if (!previewHtml) return;
    const blob = new Blob([previewHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }, [previewHtml]);

  const handleCopyFilename = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(suggestedFilename);
      flashToast('Nom du fichier copié !');
    } catch {
      flashToast('Copie indisponible sur ce navigateur.', 'error');
    }
  }, [suggestedFilename, flashToast]);

  const handleDownloadOMR = useCallback(async () => {
    if (!localExam) return;
    setDownloadingOmr(true);
    try {
      await generateAnswerSheet(
        {
          ...localExam,
          level: resolvedLevel,
          school: resolvedLevel,
          questions: effectiveQuestions,
          scoring: activeScoring,
        },
        null,
        { withAnswers: docMode === 'corrige' }
      );
      flashToast(docMode === 'corrige' ? 'Clé OMR téléchargée !' : 'Feuille OMR téléchargée !');
    } catch (err) {
      console.error('[QcmPrintStudio] OMR export error:', err);
      flashToast('Impossible de générer la feuille OMR.', 'error');
    } finally {
      setDownloadingOmr(false);
    }
  }, [localExam, resolvedLevel, effectiveQuestions, activeScoring, docMode, flashToast]);

  const handleSaveAsDefaults = useCallback(() => {
    try {
      localStorage.setItem('pdf_template_style', templateStyle);
      localStorage.setItem('pdf_font_family', fontFamily);
      localStorage.setItem('pdf_font_size', fontSize);
      localStorage.setItem('pdf_font_size_pt', String(parseFloat(fontSize) || 11));
      localStorage.setItem('pdf_page_margins', pageMargins);
      localStorage.setItem('pdf_avoid_page_breaks', String(avoidPageBreaks));
      localStorage.setItem('pdf_force_print_colors', String(forcePrintColors));
      localStorage.setItem('pdf_show_sidebar', String(showSidebar));
      if (onTemplateSaved) onTemplateSaved(templateStyle);
      flashToast('Paramètres enregistrés par défaut (synchronisés avec Paramètres) ✓');
    } catch {
      flashToast('Impossible de sauvegarder les préférences locales.', 'error');
    }
  }, [
    templateStyle,
    fontFamily,
    fontSize,
    pageMargins,
    avoidPageBreaks,
    forcePrintColors,
    showSidebar,
    onTemplateSaved,
    flashToast,
  ]);

  const handleResetDefaults = useCallback(() => {
    setTemplateStyle('concours_compact');
    setFontFamily('Computer Modern Serif');
    setFontSize('11pt');
    setPageMargins('standard');
    setAvoidPageBreaks(true);
    setForcePrintColors(true);
    setShowSidebar(false);
    setLayoutColumns(2);
    setShowCover(false);
    setShowTricks(true);
    setCalculatorAllowed(null);
    setModelVariant('');
    const count = localExam?.questions?.length || 10;
    setDuration(`${Math.ceil(count * 1.5)} min`);
    flashToast('Réglages réinitialisés.');
  }, [localExam?.questions?.length, flashToast]);

  const stepFontSize = (delta) => {
    const idx = FONT_SIZES.indexOf(fontSize);
    const cur = idx >= 0 ? idx : 3;
    const next = Math.max(0, Math.min(FONT_SIZES.length - 1, cur + delta));
    setFontSize(FONT_SIZES[next]);
  };

  // Keyboard shortcuts (Ctrl+P -> Print iframe, Escape -> close)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      } else if (e.key === 'Escape') {
        if (showScoringModal) return;
        if (showSettingsDrawer) {
          setShowSettingsDrawer(false);
        } else if (!standalone && onClose) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrint, showScoringModal, showSettingsDrawer, standalone, onClose]);

  const handleIframeLoad = useCallback(() => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      const measure = () => {
        const h = Math.max(
          1120,
          doc.documentElement?.scrollHeight || 0,
          doc.body?.scrollHeight || 0
        );
        setIframeHeight(h + 24);
      };
      measure();
      if (doc.fonts?.ready) {
        doc.fonts.ready.then(measure).catch(() => {});
      }
      window.setTimeout(measure, 350);
    } catch {
      // Ignore measurement errors
    }
  }, []);

  if (!localExam) return null;

  const isCompactTemplate = templateStyle === 'concours_compact';
  const a4BaseWidthPx = 820;

  return (
    <div
      role="dialog"
      aria-modal={!standalone}
      aria-label="Studio d'impression QCM"
      style={{
        position: standalone ? 'relative' : 'fixed',
        inset: standalone ? undefined : 0,
        minHeight: standalone ? '100vh' : undefined,
        height: standalone ? '100vh' : undefined,
        zIndex: standalone ? 10 : 1400,
        display: 'flex',
        flexDirection: 'column',
        background: '#0f172a',
        color: '#f8fafc',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
      }}
    >
      {/* ══ TOP GLASS CONTROL RIBBON (Never overlaps A4 paper) ══ */}
      <header
        style={{
          flexShrink: 0,
          background: 'rgba(15, 23, 42, 0.94)',
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
          padding: isMobile ? '0.55rem 0.7rem' : '0.6rem 1.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          zIndex: 30,
        }}
      >
        {/* Row 1: Mode Switcher + Template Switcher + Primary Actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            flexWrap: 'wrap',
          }}
        >
          {/* Left: Close + Mode toggle (Sujet / Corrigé) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
            {!standalone && onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Fermer (Échap)"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  border: '1px solid rgba(148,163,184,0.22)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#e2e8f0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            )}

            {/* Sujet / Corrigé Segmented Pill */}
            <div
              style={{
                display: 'inline-flex',
                padding: 3,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(148,163,184,0.18)',
              }}
            >
              {[
                { id: 'sujet', label: 'Sujet' },
                { id: 'corrige', label: 'Corrigé' },
              ].map((m) => {
                const active = docMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setDocMode(m.id)}
                    style={{
                      padding: '0.32rem 0.75rem',
                      borderRadius: 7,
                      border: 'none',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: active
                        ? m.id === 'corrige'
                          ? 'linear-gradient(135deg, #059669, #047857)'
                          : 'linear-gradient(135deg, #4f46e5, #0f3d6e)'
                        : 'transparent',
                      color: active ? '#fff' : '#cbd5e1',
                      transition: 'all 0.16s ease',
                    }}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {!isMobile && (
              <div style={{ minWidth: 0, maxWidth: 260 }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: '#f1f5f9',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                  title={localExam.name}
                >
                  {localExam.name}
                </div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
                  {effectiveQuestions.length} Q · {getLevelDisplayName(resolvedLevel) || resolvedLevel}
                </div>
              </div>
            )}
          </div>

          {/* Center: Quick Template Selector + Column Toggle + Scoring Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              flexWrap: 'wrap',
            }}
          >
            {/* Template Picker */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.28rem 0.55rem',
                borderRadius: 9,
                background: 'rgba(255,255,255,0.07)',
                border: '1px solid rgba(148,163,184,0.22)',
              }}
            >
              <Sparkles size={13} color="#a5b4fc" />
              <select
                value={templateStyle}
                onChange={(e) => handleSelectTemplate(e.target.value)}
                aria-label="Modèle de mise en page PDF"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#f8fafc',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {QCM_PDF_TEMPLATES.map((tpl) => (
                  <option key={tpl.id} value={tpl.id} style={{ background: '#0f172a', color: '#f8fafc' }}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 1 Col / 2 Col Quick Toggle (for Concours Compact) */}
            {isCompactTemplate && (
              <div
                style={{
                  display: 'inline-flex',
                  padding: 2,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.07)',
                  border: '1px solid rgba(148,163,184,0.2)',
                }}
                title="Nombre de colonnes"
              >
                {[
                  { n: 1, icon: <Rows3 size={13} />, label: '1 Col' },
                  { n: 2, icon: <Columns2 size={13} />, label: '2 Col' },
                ].map((c) => (
                  <button
                    key={c.n}
                    type="button"
                    onClick={() => setLayoutColumns(c.n)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '0.26rem 0.5rem',
                      borderRadius: 6,
                      border: 'none',
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      background: layoutColumns === c.n ? '#3b82f6' : 'transparent',
                      color: layoutColumns === c.n ? '#fff' : '#cbd5e1',
                    }}
                  >
                    {c.icon}
                    {!isMobile && <span>{c.label}</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Eco B&W Toggle */}
            <button
              type="button"
              onClick={() => setForcePrintColors((v) => !v)}
              title="Basculer Couleur / Mode Éco Noir & Blanc (Photocopie)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.32rem 0.62rem',
                borderRadius: 9,
                border: `1px solid ${forcePrintColors ? 'rgba(148,163,184,0.22)' : 'rgba(250,204,21,0.5)'}`,
                background: forcePrintColors ? 'rgba(255,255,255,0.07)' : 'rgba(250,204,21,0.16)',
                color: forcePrintColors ? '#e2e8f0' : '#fde047',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Palette size={13} />
              {!isMobile && <span>{forcePrintColors ? 'Couleur' : 'Éco N&B'}</span>}
            </button>

            {/* Quick Scoring Pill -> Opens QcmScoringModal */}
            <button
              type="button"
              onClick={() => setShowScoringModal(true)}
              title="Modifier le barème (+points / pénalité erreur)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.32rem 0.62rem',
                borderRadius: 9,
                border: '1px solid rgba(129,140,248,0.4)',
                background: 'rgba(99,102,241,0.18)',
                color: '#c7d2fe',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Scale size={13} />
              <span dir="ltr">{scoringRuleText}</span>
            </button>

            {/* Quick Settings Drawer Toggle */}
            <button
              type="button"
              onClick={() => setShowSettingsDrawer((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.34rem 0.72rem',
                borderRadius: 9,
                border: `1px solid ${showSettingsDrawer ? '#60a5fa' : 'rgba(148,163,184,0.25)'}`,
                background: showSettingsDrawer ? 'rgba(59,130,246,0.24)' : 'rgba(255,255,255,0.08)',
                color: showSettingsDrawer ? '#bfdbfe' : '#f1f5f9',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <SlidersHorizontal size={13} />
              <span>Réglages</span>
            </button>
          </div>

          {/* Right: Zoom + Copy Name + OMR + Print CTA */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            {!isMobile && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  padding: '2px 4px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(148,163,184,0.18)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))}
                  title="Zoom arrière"
                  style={{
                    width: 24, height: 24, borderRadius: 6, border: 'none',
                    background: 'transparent', color: '#cbd5e1', cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <ZoomOut size={13} />
                </button>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#e2e8f0', minWidth: 38, textAlign: 'center' }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                  title="Zoom avant"
                  style={{
                    width: 24, height: 24, borderRadius: 6, border: 'none',
                    background: 'transparent', color: '#cbd5e1', cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <ZoomIn size={13} />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadOMR}
              disabled={downloadingOmr}
              title={docMode === 'corrige' ? 'Télécharger la clé OMR' : 'Télécharger la feuille de réponses OMR'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '0.36rem 0.68rem',
                borderRadius: 9,
                border: '1px solid rgba(16,185,129,0.4)',
                background: 'rgba(16,185,129,0.14)',
                color: '#6ee7b7',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: downloadingOmr ? 'wait' : 'pointer',
              }}
            >
              {downloadingOmr ? <Loader2 size={13} className="spin" /> : <FileSpreadsheet size={13} />}
              {!isMobile && <span>OMR</span>}
            </button>

            {!isMobile && (
              <button
                type="button"
                onClick={handleCopyFilename}
                title={`Copier le nom de fichier : ${suggestedFilename}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0.36rem 0.65rem',
                  borderRadius: 9,
                  border: '1px solid rgba(148,163,184,0.22)',
                  background: 'rgba(255,255,255,0.06)',
                  color: '#cbd5e1',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Copy size={13} />
                <span>Nom PDF</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              disabled={rendering || !previewHtml}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: isMobile ? '0.4rem 0.85rem' : '0.42rem 1rem',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
                color: '#ffffff',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: rendering ? 'wait' : 'pointer',
                boxShadow: '0 4px 14px rgba(59, 130, 246, 0.35)',
              }}
            >
              <Printer size={15} />
              <span>Imprimer / PDF</span>
            </button>
          </div>
        </div>

        {/* Row 2 (Expandable Settings Ribbon — Synced with AdminSettings PDF Keys) */}
        {showSettingsDrawer && (
          <div
            style={{
              marginTop: '0.2rem',
              padding: isMobile ? '0.75rem' : '0.85rem 1rem',
              borderRadius: 12,
              background: 'rgba(30, 41, 59, 0.92)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.85rem',
            }}
          >
            {/* Group 1: Typography */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8' }}>
                Typographie & Marges
              </span>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value)}
                style={{
                  padding: '0.4rem 0.6rem',
                  borderRadius: 8,
                  border: '1px solid rgba(148,163,184,0.25)',
                  background: '#0f172a',
                  color: '#f8fafc',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                }}
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => stepFontSize(-1)}
                  style={{
                    padding: '0.3rem 0.55rem', borderRadius: 7,
                    border: '1px solid rgba(148,163,184,0.25)', background: '#0f172a',
                    color: '#e2e8f0', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  A−
                </button>
                <select
                  value={fontSize}
                  onChange={(e) => setFontSize(e.target.value)}
                  style={{
                    flex: 1, padding: '0.32rem 0.5rem', borderRadius: 7,
                    border: '1px solid rgba(148,163,184,0.25)', background: '#0f172a',
                    color: '#f8fafc', fontSize: '0.76rem', fontWeight: 700, textAlign: 'center',
                  }}
                >
                  {FONT_SIZES.map((sz) => (
                    <option key={sz} value={sz}>{sz}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => stepFontSize(1)}
                  style={{
                    padding: '0.3rem 0.55rem', borderRadius: 7,
                    border: '1px solid rgba(148,163,184,0.25)', background: '#0f172a',
                    color: '#e2e8f0', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  A+
                </button>
              </div>

              <div style={{ display: 'flex', gap: 4 }}>
                {MARGIN_PRESETS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPageMargins(m.id)}
                    style={{
                      flex: 1,
                      padding: '0.28rem 0.4rem',
                      borderRadius: 7,
                      border: `1px solid ${pageMargins === m.id ? '#60a5fa' : 'rgba(148,163,184,0.2)'}`,
                      background: pageMargins === m.id ? 'rgba(59,130,246,0.24)' : '#0f172a',
                      color: pageMargins === m.id ? '#bfdbfe' : '#cbd5e1',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Group 2: Layout & Print Options (Matches AdminSettings toggles) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42rem' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8' }}>
                Options d&apos;impression
              </span>
              {[
                {
                  label: 'Éviter coupure des questions',
                  checked: avoidPageBreaks,
                  toggle: () => setAvoidPageBreaks((v) => !v),
                  icon: <ShieldCheck size={13} />,
                },
                {
                  label: 'Page de garde / Couverture',
                  checked: showCover,
                  toggle: () => setShowCover((v) => !v),
                  icon: <BookOpen size={13} />,
                },
                {
                  label: 'Onglet latéral des filières',
                  checked: showSidebar,
                  toggle: () => setShowSidebar((v) => !v),
                  icon: <PanelLeft size={13} />,
                },
                ...(docMode === 'corrige'
                  ? [{
                      label: 'Afficher astuces & méthodes',
                      checked: showTricks,
                      toggle: () => setShowTricks((v) => !v),
                      icon: <Eye size={13} />,
                    }]
                  : []),
              ].map((opt) => (
                <label
                  key={opt.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.32rem 0.55rem',
                    borderRadius: 8,
                    background: 'rgba(15,23,42,0.7)',
                    border: '1px solid rgba(148,163,184,0.14)',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                    color: '#e2e8f0',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {opt.icon}
                    {opt.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={opt.toggle}
                    style={{ accentColor: '#3b82f6', width: 15, height: 15, cursor: 'pointer' }}
                  />
                </label>
              ))}
            </div>

            {/* Group 3: Exam Metadata (Duration, Calculator, Modèle B) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8' }}>
                Épreuve & Anti-Triche
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0.32rem 0.55rem',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#0f172a',
                  }}
                >
                  <Clock size={13} color="#94a3b8" />
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder="Ex: 20 min"
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      color: '#f8fafc',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      outline: 'none',
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setModelVariant((v) => (v === 'B' ? '' : 'B'))}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '0.36rem 0.65rem',
                    borderRadius: 8,
                    border: `1px solid ${modelVariant === 'B' ? '#f59e0b' : 'rgba(148,163,184,0.25)'}`,
                    background: modelVariant === 'B' ? 'rgba(245,158,11,0.22)' : '#0f172a',
                    color: modelVariant === 'B' ? '#fde68a' : '#cbd5e1',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Shuffle size={13} />
                  <span>{modelVariant === 'B' ? 'Modèle B ✓' : 'Modèle B'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Calculator size={13} color="#94a3b8" style={{ flexShrink: 0 }} />
                {[
                  { val: null, label: 'Auto' },
                  { val: true, label: 'Autorisée' },
                  { val: false, label: 'Interdite' },
                ].map((opt) => (
                  <button
                    key={String(opt.val)}
                    type="button"
                    onClick={() => setCalculatorAllowed(opt.val)}
                    style={{
                      flex: 1,
                      padding: '0.28rem 0.35rem',
                      borderRadius: 7,
                      border: `1px solid ${calculatorAllowed === opt.val ? '#60a5fa' : 'rgba(148,163,184,0.2)'}`,
                      background: calculatorAllowed === opt.val ? 'rgba(59,130,246,0.24)' : '#0f172a',
                      color: calculatorAllowed === opt.val ? '#bfdbfe' : '#cbd5e1',
                      fontSize: '0.71rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Save as Default & Reset */}
              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 2 }}>
                <button
                  type="button"
                  onClick={handleSaveAsDefaults}
                  style={{
                    flex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    padding: '0.36rem 0.6rem',
                    borderRadius: 8,
                    border: '1px solid rgba(16,185,129,0.45)',
                    background: 'rgba(16,185,129,0.16)',
                    color: '#6ee7b7',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Save size={13} />
                  <span>Définir par défaut</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  title="Ouvrir dans un nouvel onglet"
                  style={{
                    padding: '0.36rem 0.55rem',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#0f172a',
                    color: '#cbd5e1',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ExternalLink size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  title="Réinitialiser les réglages"
                  style={{
                    padding: '0.36rem 0.55rem',
                    borderRadius: 8,
                    border: '1px solid rgba(148,163,184,0.25)',
                    background: '#0f172a',
                    color: '#cbd5e1',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ══ LIVE TOAST NOTIFICATION ══ */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1500,
            padding: '0.55rem 1.05rem',
            borderRadius: 999,
            background: toast.tone === 'error' ? '#dc2626' : '#059669',
            color: '#fff',
            fontSize: '0.8rem',
            fontWeight: 700,
            boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
          }}
        >
          <Check size={14} />
          <span>{toast.text}</span>
        </div>
      )}

      {/* ══ A4 PAPER PREVIEW STAGE ══ */}
      <div
        style={{
          flex: 1,
          overflow: 'auto',
          background: 'radial-gradient(circle at top, #1e293b 0%, #0f172a 100%)',
          padding: isMobile ? '0.85rem 0.45rem 2.5rem' : '1.4rem 1.5rem 2.5rem',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            width: isMobile ? '100%' : `${Math.round(a4BaseWidthPx * zoom)}px`,
            maxWidth: '100%',
            height: isMobile ? '84vh' : `${Math.round(iframeHeight * zoom)}px`,
            background: '#ffffff',
            borderRadius: isMobile ? 10 : 12,
            boxShadow: '0 22px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255,255,255,0.08)',
            overflow: 'hidden',
            position: 'relative',
            transition: 'width 0.18s ease',
          }}
        >
          {rendering && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 10,
                padding: '0.35rem 0.75rem',
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#f8fafc',
                fontSize: '0.72rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Loader2 size={13} className="spin" />
              <span>Mise à jour…</span>
            </div>
          )}

          <iframe
            ref={iframeRef}
            title={suggestedFilename}
            srcDoc={previewHtml}
            onLoad={handleIframeLoad}
            style={{
              width: isMobile ? '100%' : `${a4BaseWidthPx}px`,
              height: isMobile ? '84vh' : `${iframeHeight}px`,
              border: 'none',
              display: 'block',
              background: '#ffffff',
              transform: isMobile ? 'none' : `scale(${zoom})`,
              transformOrigin: 'top left',
            }}
          />
        </div>
      </div>

      {/* ══ EMBEDDED QCM SCORING MODAL (Live Barème Editor) ══ */}
      {showScoringModal && (
        <QcmScoringModal
          exam={localExam}
          schoolBranding={schoolBranding}
          onClose={() => setShowScoringModal(false)}
          onSave={async (nextScoring) => {
            setScoringOverride(nextScoring);
            if (onUpdateScoring && localExam?.id) {
              try {
                await onUpdateScoring(localExam.id, nextScoring);
              } catch (err) {
                console.warn('[QcmPrintStudio] Could not persist scoring:', err);
              }
            }
            flashToast('Barème mis à jour dans le PDF ✓');
          }}
        />
      )}
    </div>
  );
}
