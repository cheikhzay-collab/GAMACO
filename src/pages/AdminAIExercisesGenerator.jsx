import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Sparkles,
  ArrowLeft,
  BookOpen,
  Layers,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Printer,
  Save,
  Copy,
  FileEdit,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Flame,
  Award,
  Compass,
  RefreshCw,
  Settings,
  Check,
  ChevronDown,
  Info,
  GraduationCap,
  ShieldCheck,
  Image as ImageIcon,
  Upload,
  X,
  ZoomIn,
  Wand2,
  ArrowDownCircle,
  ArrowUpCircle,
  ShieldAlert,
  ClipboardPaste
} from 'lucide-react';
import { getAllLessons, addLesson } from '../services/lessonService';
import { renderWithMath } from '../utils/mathRenderer';
import { openLessonPrintWindow } from '../utils/generateLessonPDF';
import { openExerciceSynthesePrintWindow } from '../utils/generateExerciceSynthesePDF';
import { openOlympiadesPrintWindow } from '../utils/generateOlympiadesPDF';
import { normalizeLevel, getLevelDisplayName } from '../utils/levelHelpers';
import {
  MOROCCAN_CURRICULA,
  DIFFICULTIES as ENGINE_DIFFICULTIES,
  DOC_PRESETS,
  INSPIRATION_MODES,
  prepareReferenceImage,
  generateExerciseSeries,
  transformSingleExercise,
  cleanGeneratedMathText,
  buildSectionItems,
  auditExerciseCompliance
} from '../utils/aiExerciseGeneratorEngine';

const DIFFICULTY_ICONS = {
  facile: Compass,
  moyen: Sliders,
  difficile: Flame,
  olympiades: Award,
  progressif: Layers
};

const QUICK_DIRECTIVES_FR = [
  'TVI avec unicité par stricte monotonie',
  'Raisonnement par récurrence détaillé',
  'Étude complète & branches infinies',
  'Intégration par parties (IPP)',
  'Pas de calculatrice (valeurs exactes)'
];

const QUICK_DIRECTIVES_AR = [
  'مبرهنة القيم الوسيطية ووحدانية الحل',
  'برهان بالترجع مفصل',
  'دراسة دالة والفروع اللانهائية',
  'المكاملة بالأجزاء',
  'بدون حاسبة (قيم مضبوطة)'
];

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 900);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isMobile;
}

export default function AdminAIExercisesGenerator({ onBack }) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputRef = useRef(null);
  const memoPresetAppliedRef = useRef(false);

  // ── Form State ──
  const [selectedLevel, setSelectedLevel] = useState('2bac_pc_svt');
  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [customChapterTitle, setCustomChapterTitle] = useState('');
  const [isCustomChapter, setIsCustomChapter] = useState(false);
  const [difficulty, setDifficulty] = useState('moyen');
  const [docPreset, setDocPreset] = useState('exercises');
  const [count, setCount] = useState(3);
  const [language, setLanguage] = useState('fr');
  const [respectGuidelines, setRespectGuidelines] = useState(true);
  const [autoVerify, setAutoVerify] = useState(true);
  const [customDirectives, setCustomDirectives] = useState('');
  const [includeSolutions, setIncludeSolutions] = useState(true);
  const [includeBareme, setIncludeBareme] = useState(true);
  const [pdfColumns, setPdfColumns] = useState(2);

  // ── Image Inspiration State ──
  const [referenceImages, setReferenceImages] = useState([]);
  const [inspirationMode, setInspirationMode] = useState('variation');
  const [isDragOver, setIsDragOver] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [imageError, setImageError] = useState('');

  // ── Database Lessons ──
  const [existingLessons, setExistingLessons] = useState([]);

  // ── API Key State ──
  const [geminiKey, setGeminiKey] = useState(() => (localStorage.getItem('geminiApiKey') || localStorage.getItem('gemini_api_key') || '').trim());
  const [hasServerAiKey, setHasServerAiKey] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [tempKey, setTempKey] = useState('');

  // ── Generation & Interactive Workspace State ──
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressStep, setProgressStep] = useState('');
  const [generatedSheet, setGeneratedSheet] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [savingStatus, setSavingStatus] = useState(null);
  const [expandedSolutions, setExpandedSolutions] = useState({});
  const [editingIndex, setEditingIndex] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', points: '', content: '', solution: '' });
  const [busyCardMap, setBusyCardMap] = useState({}); // { [idx]: actionName }
  const [isAddingExercise, setIsAddingExercise] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(prev => (prev === msg ? null : prev)), 4000);
  }, []);

  // Sync Gemini key & server status
  useEffect(() => {
    fetch('/api/config')
      .then(r => (r.ok ? r.json() : null))
      .then(cfg => {
        const k = cfg?.ai_settings?.geminiApiKey;
        if (k && typeof k === 'string' && k.trim()) {
          setHasServerAiKey(true);
          if (!geminiKey) {
            setGeminiKey(k.trim());
            localStorage.setItem('geminiApiKey', k.trim());
          }
        }
      })
      .catch(() => {});

    fetch('/api/ai/status')
      .then(r => (r.ok ? r.json() : null))
      .then(st => {
        if (st?.gemini || st?.configured?.gemini) {
          setHasServerAiKey(true);
        }
      })
      .catch(() => {});
  }, [geminiKey]);

  // Load saved lessons for level filtering
  useEffect(() => {
    let mounted = true;
    getAllLessons()
      .then(all => {
        if (mounted && Array.isArray(all)) setExistingLessons(all);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  // Sync default language and chapter when level changes
  useEffect(() => {
    const lvlMeta = MOROCCAN_CURRICULA[selectedLevel];
    if (lvlMeta) {
      if (!memoPresetAppliedRef.current) {
        setLanguage(lvlMeta.defaultLang || 'fr');
      }
      if (lvlMeta.chapters?.length > 0) {
        setSelectedChapterId(lvlMeta.chapters[0].id);
      }
    }
  }, [selectedLevel]);

  // Apply Memo 142-08 Exam Preset when launched from AdminAnnualPlanning
  useEffect(() => {
    const preset = location.state?.memoExamPreset;
    if (!preset || memoPresetAppliedRef.current) return;
    memoPresetAppliedRef.current = true;

    const targetLevel = MOROCCAN_CURRICULA[preset.level] ? preset.level : '2bac_pc_svt';
    setSelectedLevel(targetLevel);
    if (preset.docPreset) setDocPreset(preset.docPreset);
    if (preset.chapterTitle) {
      setIsCustomChapter(true);
      setCustomChapterTitle(preset.chapterTitle);
    }
    if (preset.count) setCount(preset.count);
    if (preset.language) setLanguage(preset.language);
    if (preset.directives) setCustomDirectives(preset.directives);
    setIncludeBareme(true);
    setRespectGuidelines(true);
  }, [location.state]);

  // Keep pdfColumns & count coherent with homework / exercice_synthese / olympiades presets
  useEffect(() => {
    if (docPreset === 'homework') {
      setPdfColumns(1);
    } else if (docPreset === 'exercice_synthese') {
      setPdfColumns(1);
      setCount(1);
    } else if (docPreset === 'olympiades') {
      setPdfColumns(1);
      setDifficulty('olympiades');
    }
  }, [docPreset]);

  const currentLevelMeta = useMemo(() => {
    return MOROCCAN_CURRICULA[selectedLevel] || MOROCCAN_CURRICULA['2bac_pc_svt'];
  }, [selectedLevel]);

  const filteredUserLessons = useMemo(() => {
    return existingLessons.filter(l => normalizeLevel(l.level) === selectedLevel);
  }, [existingLessons, selectedLevel]);

  const resolvedChapterTitle = useMemo(() => {
    if (isCustomChapter && customChapterTitle.trim()) {
      return customChapterTitle.trim();
    }
    const found = currentLevelMeta.chapters.find(c => c.id === selectedChapterId);
    if (found) {
      return language === 'ar' ? found.ar : found.fr;
    }
    const userLesson = filteredUserLessons.find(u => u.id === selectedChapterId);
    if (userLesson) return userLesson.title;
    return language === 'ar' ? 'تمارين في الرياضيات' : 'Exercices de Mathématiques';
  }, [isCustomChapter, customChapterTitle, currentLevelMeta, filteredUserLessons, selectedChapterId, language]);

  const isAr = language === 'ar';

  // ── Handle Adding Reference Images (File Picker / Drop / Ctrl+V Paste) ──
  const handleAddFiles = useCallback(async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setImageError('');
    const files = Array.from(fileList).filter(f => f.type?.startsWith('image/'));
    if (files.length === 0) {
      setImageError(isAr ? 'يرجى اختيار ملف صورة صالح (PNG, JPG, WebP).' : 'Veuillez sélectionner un fichier image valide (PNG, JPG, WebP).');
      return;
    }

    const availableSlots = Math.max(0, 3 - referenceImages.length);
    if (availableSlots === 0) {
      setImageError(isAr ? 'الحد الأقصى هو 3 صور مرجعية.' : 'Maximum 3 images de référence autorisées.');
      return;
    }

    try {
      const prepared = await Promise.all(files.slice(0, availableSlots).map(prepareReferenceImage));
      setReferenceImages(prev => [...prev, ...prepared].slice(0, 3));
    } catch (err) {
      setImageError(err.message || 'Erreur image.');
    }
  }, [referenceImages.length, isAr]);

  // Global Ctrl+V Paste listener for instant screenshot-to-exercise inspiration
  useEffect(() => {
    const onPaste = (e) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        const items = e.clipboardData?.items;
        const hasImg = items && Array.from(items).some(it => it.type?.startsWith('image/'));
        if (!hasImg) return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles = [];
      for (const item of items) {
        if (item.type?.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) imageFiles.push(blob);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        handleAddFiles(imageFiles);
        showToast(isAr ? '📸 تم لصق صورة التمرين بنجاح!' : '📸 Image d\'exercice collée avec succès !');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleAddFiles, isAr, showToast]);

  const removeReferenceImage = (imgId) => {
    setReferenceImages(prev => prev.filter(i => i.id !== imgId));
    setImageError('');
  };

  const handleSaveKey = () => {
    const k = tempKey.trim();
    setGeminiKey(k);
    if (k) {
      localStorage.setItem('geminiApiKey', k);
    } else {
      localStorage.removeItem('geminiApiKey');
    }
    setShowKeyModal(false);
  };

  const toggleSolution = (idx) => {
    setExpandedSolutions(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleAllSolutions = () => {
    if (!generatedSheet?.content?.sections) return;
    const allOpen = Object.values(expandedSolutions).filter(Boolean).length === generatedSheet.content.sections.length;
    const nextState = {};
    if (!allOpen) {
      generatedSheet.content.sections.forEach((_, idx) => { nextState[idx] = true; });
    }
    setExpandedSolutions(nextState);
  };

  // ── Core Generation Pipeline (Multimodal + Two-Pass Math Audit) ──
  const handleGenerate = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedSheet(null);
    setSavingStatus(null);
    setExpandedSolutions({});
    setEditingIndex(null);

    try {
      const sheetDoc = await generateExerciseSeries({
        level: selectedLevel,
        chapterTitle: resolvedChapterTitle,
        difficulty,
        count,
        language,
        docPreset,
        respectGuidelines,
        customDirectives,
        includeSolutions,
        includeBareme,
        autoVerify,
        referenceImages,
        inspirationMode,
        geminiKey,
        onProgress: setProgressStep
      });

      setGeneratedSheet(sheetDoc);
      if (sheetDoc.content?.sections?.length > 0 && sheetDoc.content.sections[0].solution) {
        setExpandedSolutions({ 0: true });
      }
    } catch (err) {
      console.error('[AI Exercise Gen] Error:', err);
      const msg = err?.message || (isAr ? 'حدث خطأ أثناء التوليد.' : 'Une erreur est survenue lors de la génération.');
      setErrorMsg(msg);
      if (/401|api key|clé api/i.test(msg) && !geminiKey) {
        setTempKey('');
        setShowKeyModal(true);
      }
    } finally {
      setIsGenerating(false);
      setProgressStep('');
    }
  };

  // ── Inline Editing Controls ──
  const startEditingCard = (idx, section) => {
    setEditingIndex(idx);
    setEditDraft({
      title: section.title || '',
      points: section.points || '',
      content: section.content || '',
      solution: section.solution || ''
    });
  };

  const saveCardEdits = (idx) => {
    if (!generatedSheet) return;
    const normLevel = normalizeLevel(selectedLevel);
    const cleanedContent = cleanGeneratedMathText(editDraft.content);
    const cleanedSolution = cleanGeneratedMathText(editDraft.solution);

    setGeneratedSheet(prev => {
      const nextSections = [...prev.content.sections];
      const updated = {
        ...nextSections[idx],
        title: editDraft.title.trim() || nextSections[idx].title,
        points: editDraft.points.trim(),
        content: cleanedContent,
        items: buildSectionItems(cleanedContent),
        solution: cleanedSolution,
      };
      updated.audit = auditExerciseCompliance(updated, normLevel, language);
      nextSections[idx] = updated;
      return {
        ...prev,
        content: { ...prev.content, sections: nextSections }
      };
    });
    setEditingIndex(null);
    showToast(isAr ? '✅ تم حفظ تعديلات التمرين وتنسيق الصيغ!' : '✅ Exercice mis à jour et formaté !');
  };

  // ── Per-Exercise AI Copilot Actions ──
  const handleCardAiAction = async (idx, action) => {
    if (!generatedSheet || busyCardMap[idx]) return;
    const targetEx = generatedSheet.content.sections[idx];
    setBusyCardMap(prev => ({ ...prev, [idx]: action }));

    try {
      const updatedEx = await transformSingleExercise({
        exercise: targetEx,
        exerciseIndex: idx,
        action,
        level: selectedLevel,
        chapterTitle: resolvedChapterTitle,
        language,
        docType: generatedSheet.docType || 'exercises',
        includeSolutions,
        includeBareme,
        geminiKey
      });

      setGeneratedSheet(prev => {
        const nextSections = [...prev.content.sections];
        nextSections[idx] = updatedEx;
        return {
          ...prev,
          content: { ...prev.content, sections: nextSections }
        };
      });

      if (updatedEx.solution) {
        setExpandedSolutions(prev => ({ ...prev, [idx]: true }));
      }
      showToast(isAr ? '✨ تم تحديث التمرين بنجاح!' : '✨ Exercice mis à jour par l\'IA !');
    } catch (err) {
      showToast(err.message || (isAr ? 'تعذر تنفيذ العملية.' : 'Impossible de transformer cet exercice.'));
    } finally {
      setBusyCardMap(prev => {
        const copy = { ...prev };
        delete copy[idx];
        return copy;
      });
    }
  };

  const handleAddOneExercise = async () => {
    if (!generatedSheet || isAddingExercise) return;
    setIsAddingExercise(true);
    try {
      const nextIdx = generatedSheet.content.sections.length;
      const newEx = await transformSingleExercise({
        exercise: null,
        exerciseIndex: nextIdx,
        action: 'add_one',
        level: selectedLevel,
        chapterTitle: resolvedChapterTitle,
        language,
        docType: generatedSheet.docType || 'exercises',
        includeSolutions,
        includeBareme,
        geminiKey
      });

      setGeneratedSheet(prev => ({
        ...prev,
        content: {
          ...prev.content,
          sections: [...prev.content.sections, newEx]
        }
      }));
      if (newEx.solution) {
        setExpandedSolutions(prev => ({ ...prev, [nextIdx]: true }));
      }
      showToast(isAr ? '➕ تمت إضافة تمرين جديد بنجاح!' : '➕ Nouvel exercice ajouté à la série !');
    } catch (err) {
      showToast(err.message || 'Erreur');
    } finally {
      setIsAddingExercise(false);
    }
  };

  const handleDeleteExercise = (idx) => {
    if (!generatedSheet || generatedSheet.content.sections.length <= 1) return;
    setGeneratedSheet(prev => {
      const filtered = prev.content.sections
        .filter((_, i) => i !== idx)
        .map((s, newIdx) => ({ ...s, section_number: `${newIdx + 1}` }));
      return {
        ...prev,
        content: { ...prev.content, sections: filtered }
      };
    });
    if (editingIndex === idx) setEditingIndex(null);
  };

  // ── Save to DB ──
  const handleSaveToDb = async () => {
    if (!generatedSheet) return;
    setSavingStatus('saving');
    try {
      const savedId = await addLesson(generatedSheet);
      setSavingStatus('saved');
      showToast(isAr ? '✅ تم حفظ سلسلة التمارين بنجاح في بنك الدروس والتمارين!' : '✅ Série d\'exercices enregistrée avec succès dans la base !');
      setShowSuccessModal(true);
      setTimeout(() => setSavingStatus(null), 5000);
      return savedId;
    } catch (err) {
      console.error('Failed to save exercise sheet:', err);
      alert((isAr ? 'حدث خطأ أثناء الحفظ: ' : 'Erreur lors de la sauvegarde: ') + (err.message || err));
      setSavingStatus(null);
    }
  };

  // ── Print / PDF ──
  const handlePrint = () => {
    if (!generatedSheet) return;
    if (generatedSheet.docType === 'olympiades' || docPreset === 'olympiades') {
      openOlympiadesPrintWindow(generatedSheet, { includeSolutions });
      return;
    }
    if (generatedSheet.docType === 'exercice_synthese' || docPreset === 'exercice_synthese') {
      openExerciceSynthesePrintWindow(generatedSheet, { showSolutions: includeSolutions });
      return;
    }
    openLessonPrintWindow(generatedSheet, {
      layoutMode: 'standard',
      columnsCount: docPreset === 'homework' ? 1 : pdfColumns,
      showSolutions: includeSolutions
    });
  };

  // ── Copy Markdown / LaTeX ──
  const handleCopy = () => {
    if (!generatedSheet?.content?.sections) return;
    let fullText = `# ${generatedSheet.title}\n**Niveau / المستوى:** ${getLevelDisplayName(selectedLevel, isAr)}\n\n`;
    generatedSheet.content.sections.forEach(s => {
      fullText += `## ${s.title} ${s.points ? `(${s.points})` : ''}\n\n`;
      fullText += `${s.content}\n\n`;
      if (s.solution) {
        fullText += `### Corrigé / الحل :\n${s.solution}\n\n`;
      }
      fullText += `---\n\n`;
    });
    navigator.clipboard.writeText(fullText);
    showToast(isAr ? '📋 تم نسخ التمارين بصيغة Markdown / LaTeX!' : '📋 Exercices copiés dans le presse-papiers !');
  };

  // ── Compliance Stats ──
  const complianceStats = useMemo(() => {
    const sections = generatedSheet?.content?.sections || [];
    const compliant = sections.filter(s => s.audit?.isCompliant !== false).length;
    return { total: sections.length, compliant };
  }, [generatedSheet]);

  const appendDirective = (chip) => {
    setCustomDirectives(prev => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.includes(chip)) return prev;
      return `${trimmed} • ${chip}`;
    });
  };

  const quickChips = isAr ? QUICK_DIRECTIVES_AR : QUICK_DIRECTIVES_FR;
  const activeKeyBadge = geminiKey || hasServerAiKey;

  return (
    <div
      className="container animate-fade-in"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{ padding: isMobile ? '1rem 0.75rem' : '2rem 1.5rem', maxWidth: '1340px', margin: '0 auto' }}
    >
      {/* ── Top Bar ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2rem', flexWrap: 'wrap', gap: '1.15rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'wrap' }}>
          <button
            onClick={onBack || (() => navigate('/admin/ai-generator'))}
            type="button"
            className="btn-outline"
            style={{
              borderRadius: '14px',
              padding: '0.62rem 1.1rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.55rem',
              fontWeight: 700,
              fontSize: '0.85rem'
            }}
          >
            <ArrowLeft size={17} style={{ color: 'var(--violet)', transform: isAr ? 'rotate(180deg)' : 'none' }} />
            <span>{isAr ? 'الرجوع للاستوديو' : 'Retour au Studio'}</span>
          </button>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span style={{
                background: 'var(--violet-soft)',
                color: 'var(--violet)',
                fontSize: '0.73rem',
                fontWeight: 800,
                padding: '0.22rem 0.72rem',
                borderRadius: '99px',
                border: '1px solid rgba(124, 58, 237, 0.25)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem'
              }}>
                <Sparkles size={13} />
                {isAr ? 'ذكاء اصطناعي بيداغوجي + رؤية بصرية' : 'IA PÉDAGOGIQUE + VISION'}
              </span>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600 }}>
                • {isAr ? 'التوجيهات الرسمية لوزارة التربية الوطنية' : 'Orientations Officielles Marocaines (MEN)'}
              </span>
            </div>
            <h1 style={{
              fontSize: isMobile ? '1.45rem' : '1.9rem',
              fontWeight: 900,
              margin: '0.35rem 0 0 0',
              letterSpacing: '-0.025em',
              color: 'var(--text-main)'
            }}>
              {isAr ? 'استوديو صناعة واستلهام التمارين بدون أخطاء' : 'Studio Générateur & Extracteur d\'Exercices IA'}
            </h1>
          </div>
        </div>

        {/* Action Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => { setTempKey(geminiKey); setShowKeyModal(true); }}
            type="button"
            style={{
              borderRadius: '13px',
              padding: '0.55rem 0.95rem',
              fontSize: '0.8rem',
              background: activeKeyBadge ? 'var(--emerald-soft)' : 'var(--danger-soft)',
              color: activeKeyBadge ? 'var(--emerald)' : 'var(--danger)',
              border: `1.5px solid ${activeKeyBadge ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <div style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: activeKeyBadge ? 'var(--emerald)' : 'var(--danger)',
              boxShadow: activeKeyBadge ? '0 0 8px var(--emerald)' : 'none'
            }} />
            <Settings size={14} />
            <span>
              {activeKeyBadge
                ? (isAr ? 'محرك Gemini نشط ⚡' : 'Gemini 2.5 Actif')
                : (isAr ? 'ضبط مفتاح API' : 'Configurer Clé API')}
            </span>
          </button>

          {/* Language Switcher */}
          <div style={{
            display: 'flex',
            background: 'var(--surface-2)',
            border: '1px solid var(--border)',
            borderRadius: '13px',
            padding: '3px'
          }}>
            <button
              type="button"
              onClick={() => setLanguage('fr')}
              style={{
                border: 'none',
                background: language === 'fr' ? 'var(--btn-primary-bg)' : 'transparent',
                color: language === 'fr' ? '#fff' : 'var(--text-muted)',
                padding: '0.42rem 0.85rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Français (BIOF)
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ar')}
              style={{
                border: 'none',
                background: language === 'ar' ? 'var(--btn-primary-bg)' : 'transparent',
                color: language === 'ar' ? '#fff' : 'var(--text-muted)',
                padding: '0.42rem 0.85rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              العربية
            </button>
          </div>
        </div>
      </div>

      {/* ── Main Layout ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr' : (generatedSheet ? '410px 1fr' : 'minmax(0, 1.12fr) minmax(0, 0.88fr)'),
        gap: isMobile ? '1.35rem' : '2rem',
        alignItems: 'start'
      }}>
        {/* ── LEFT: Configuration & Image Inspiration Panel ── */}
        <div
          className="glass-panel"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: '22px',
            padding: isMobile ? '1.25rem' : '1.75rem',
            boxShadow: 'var(--shadow-card)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.35rem', paddingBottom: '1rem', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: 40, height: 40, borderRadius: '12px', background: 'var(--btn-primary-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', flexShrink: 0 }}>
              <Sparkles size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.12rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                {isAr ? 'إعدادات السلسلة والاستلهام البصري' : 'Paramètres & Inspiration Visuelle'}
              </h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {isAr ? 'المستوى، الصورة المرجعية، والتدقيق الرياضي' : 'Niveau, image modèle & vérification mathématique'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>

            {/* ── 0. IMAGE INSPIRATION DROPZONE ── */}
            <div style={{
              borderRadius: '16px',
              padding: '0.95rem',
              background: isDragOver ? 'var(--violet-soft)' : 'var(--surface-2)',
              border: `1.5px dashed ${isDragOver || referenceImages.length > 0 ? 'var(--violet)' : 'var(--border)'}`,
              transition: 'all 0.2s ease'
            }}
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                handleAddFiles(e.dataTransfer?.files);
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.55rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  <ImageIcon size={16} style={{ color: 'var(--violet)' }} />
                  <span>{isAr ? 'استلهام أو استخراج من صورة تمرين (اختياري)' : 'S\'inspirer d\'une image d\'exercice (Optionnel)'}</span>
                </div>
                <span style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '0.16rem 0.5rem',
                  borderRadius: '8px',
                  background: 'var(--violet-soft)',
                  color: 'var(--violet)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  <ClipboardPaste size={11} />
                  Ctrl+V
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              {referenceImages.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    width: '100%',
                    padding: '0.85rem 1rem',
                    borderRadius: '12px',
                    border: '1px solid var(--border)',
                    background: 'var(--surface-1)',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.6rem',
                    fontSize: '0.82rem',
                    fontWeight: 600
                  }}
                >
                  <Upload size={16} style={{ color: 'var(--violet)' }} />
                  <span>
                    {isAr
                      ? 'ارفع لقطة شاشة أو صورة تمرين (أو الصق مباشرة بـ Ctrl+V)'
                      : 'Importer / déposer une capture d\'exercice (ou coller Ctrl+V)'}
                  </span>
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {/* Thumbnails */}
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    {referenceImages.map((img, i) => (
                      <div
                        key={img.id}
                        style={{
                          position: 'relative',
                          width: 78,
                          height: 78,
                          borderRadius: '11px',
                          overflow: 'hidden',
                          border: '1.5px solid var(--violet)',
                          background: '#fff'
                        }}
                      >
                        <img
                          src={img.previewUrl}
                          alt={`Reference ${i + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                          onClick={() => setLightboxImage(img.previewUrl)}
                        />
                        <button
                          type="button"
                          onClick={() => setLightboxImage(img.previewUrl)}
                          title={isAr ? 'تكبير الصورة' : 'Agrandir'}
                          style={{
                            position: 'absolute',
                            bottom: 4,
                            left: 4,
                            width: 22,
                            height: 22,
                            borderRadius: '6px',
                            border: 'none',
                            background: 'rgba(15, 23, 42, 0.72)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <ZoomIn size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeReferenceImage(img.id)}
                          title={isAr ? 'حذف الصورة' : 'Retirer'}
                          style={{
                            position: 'absolute',
                            top: 4,
                            right: 4,
                            width: 22,
                            height: 22,
                            borderRadius: '6px',
                            border: 'none',
                            background: 'rgba(220, 38, 38, 0.88)',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}

                    {referenceImages.length < 3 && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                          width: 78,
                          height: 78,
                          borderRadius: '11px',
                          border: '1.5px dashed var(--border)',
                          background: 'var(--surface-1)',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.2rem',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        <Plus size={16} />
                        <span>{isAr ? 'إضافة' : 'Ajouter'}</span>
                      </button>
                    )}
                  </div>

                  {/* Inspiration Mode Pills */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.4rem' }}>
                    {INSPIRATION_MODES.map(m => {
                      const active = inspirationMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setInspirationMode(m.id)}
                          title={isAr ? m.descAr : m.descFr}
                          style={{
                            padding: '0.45rem 0.4rem',
                            borderRadius: '10px',
                            border: `1px solid ${active ? 'var(--violet)' : 'var(--border)'}`,
                            background: active ? 'var(--violet-soft)' : 'var(--surface-1)',
                            color: active ? 'var(--violet)' : 'var(--text-muted)',
                            fontSize: '0.74rem',
                            fontWeight: active ? 800 : 600,
                            cursor: 'pointer',
                            textAlign: 'center'
                          }}
                        >
                          {isAr ? m.labelAr : m.labelFr}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    {(() => {
                      const cur = INSPIRATION_MODES.find(m => m.id === inspirationMode) || INSPIRATION_MODES[0];
                      return isAr ? cur.descAr : cur.descFr;
                    })()}
                  </div>
                </div>
              )}

              {imageError && (
                <div style={{ marginTop: '0.45rem', fontSize: '0.76rem', color: 'var(--danger)', fontWeight: 600 }}>
                  {imageError}
                </div>
              )}
            </div>

            {/* ── 1. Document Type & Level ── */}
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.45rem' }}>
                <span style={{ width: 22, height: 22, borderRadius: '6px', background: 'var(--violet-soft)', color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 900 }}>1</span>
                <span>{isAr ? 'المستوى الدراسي ونوع الوثيقة' : 'Niveau d\'études & Type de document'}</span>
              </label>
              <div style={{ position: 'relative', marginBottom: '0.6rem' }}>
                <select
                  className="input-control"
                  value={selectedLevel}
                  onChange={e => setSelectedLevel(e.target.value)}
                  style={{
                    width: '100%',
                    borderRadius: '13px',
                    padding: isAr ? '0.7rem 2.5rem 0.7rem 2.4rem' : '0.7rem 2.4rem 0.7rem 2.5rem',
                    fontSize: '0.88rem',
                    fontWeight: 650,
                    appearance: 'none',
                    WebkitAppearance: 'none',
                    cursor: 'pointer'
                  }}
                >
                  {Object.entries(MOROCCAN_CURRICULA).map(([lvlKey, lvl]) => (
                    <option key={lvlKey} value={lvlKey}>
                      {isAr ? lvl.labelAr : lvl.labelFr}
                    </option>
                  ))}
                </select>
                <div style={{ position: 'absolute', [isAr ? 'right' : 'left']: '0.85rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--violet)', display: 'flex' }}>
                  <GraduationCap size={17} />
                </div>
                <div style={{ position: 'absolute', [isAr ? 'left' : 'right']: '0.85rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text-muted)', display: 'flex' }}>
                  <ChevronDown size={17} />
                </div>
              </div>

              {/* Document Preset Pills */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
                {DOC_PRESETS.map(p => {
                  const active = docPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDocPreset(p.id)}
                      style={{
                        padding: '0.48rem 0.65rem',
                        borderRadius: '10px',
                        border: `1px solid ${active ? 'var(--violet)' : 'var(--border)'}`,
                        background: active ? 'var(--violet-soft)' : 'var(--surface-2)',
                        color: active ? 'var(--violet)' : 'var(--text-muted)',
                        fontSize: '0.76rem',
                        fontWeight: active ? 800 : 600,
                        cursor: 'pointer'
                      }}
                    >
                      {isAr ? p.labelAr : p.labelFr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── 2. Chapter / Lesson ── */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', gap: '0.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                  <span style={{ width: 22, height: 22, borderRadius: '6px', background: 'rgba(236, 72, 153, 0.12)', color: '#DB2777', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 900 }}>2</span>
                  <span>{isAr ? 'الدرس / المحور المستهدف' : 'Leçon / Chapitre cible'}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setIsCustomChapter(!isCustomChapter)}
                  style={{
                    background: 'var(--violet-soft)',
                    border: '1px solid rgba(124, 58, 237, 0.22)',
                    color: 'var(--violet)',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '8px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem'
                  }}
                >
                  {isCustomChapter ? <BookOpen size={13} /> : <Plus size={13} />}
                  <span>
                    {isCustomChapter
                      ? (isAr ? 'العودة للمنهاج' : 'Choisir du programme')
                      : (isAr ? 'عنوان مخصص' : 'Titre personnalisé')}
                  </span>
                </button>
              </div>

              {isCustomChapter ? (
                <input
                  type="text"
                  className="input-control"
                  placeholder={isAr ? 'مثال: النهايات والدوال العكسية، مبرهنة القيم الوسيطية...' : 'Ex: Continuité, TVI, Fonctions réciproques...'}
                  value={customChapterTitle}
                  onChange={e => setCustomChapterTitle(e.target.value)}
                  style={{ width: '100%', borderRadius: '13px', padding: '0.7rem 1rem', fontSize: '0.88rem' }}
                />
              ) : (
                <div style={{ position: 'relative' }}>
                  <select
                    className="input-control"
                    value={selectedChapterId}
                    onChange={e => setSelectedChapterId(e.target.value)}
                    style={{
                      width: '100%',
                      borderRadius: '13px',
                      padding: isAr ? '0.7rem 2.5rem 0.7rem 2.4rem' : '0.7rem 2.4rem 0.7rem 2.5rem',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      appearance: 'none',
                      WebkitAppearance: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    <optgroup label={isAr ? 'المنهاج المغربي الرسمي' : 'Programme officiel marocain'}>
                      {currentLevelMeta.chapters.map(c => (
                        <option key={c.id} value={c.id}>
                          {isAr ? c.ar : c.fr}
                        </option>
                      ))}
                    </optgroup>
                    {filteredUserLessons.length > 0 && (
                      <optgroup label={isAr ? 'دروسك المحفوظة' : 'Vos fiches de cours'}>
                        {filteredUserLessons.map(ul => (
                          <option key={ul.id} value={ul.id}>{ul.title}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <div style={{ position: 'absolute', [isAr ? 'right' : 'left']: '0.85rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: '#DB2777', display: 'flex' }}>
                    <BookOpen size={17} />
                  </div>
                  <div style={{ position: 'absolute', [isAr ? 'left' : 'right']: '0.85rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text-muted)', display: 'flex' }}>
                    <ChevronDown size={17} />
                  </div>
                </div>
              )}
            </div>

            {/* ── 3. Difficulty ── */}
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
                <span style={{ width: 22, height: 22, borderRadius: '6px', background: 'var(--warning-soft)', color: 'var(--warning)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 900 }}>3</span>
                <span>{isAr ? 'درجة الصعوبة البيداغوجية' : 'Degré de difficulté'}</span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {ENGINE_DIFFICULTIES.map(d => {
                  const Icon = DIFFICULTY_ICONS[d.id] || Sliders;
                  const isSelected = difficulty === d.id;
                  return (
                    <div
                      key={d.id}
                      onClick={() => setDifficulty(d.id)}
                      style={{
                        padding: '0.62rem 0.9rem',
                        borderRadius: '13px',
                        border: `1.5px solid ${isSelected ? d.color : 'var(--border)'}`,
                        background: isSelected ? `${d.color}14` : 'var(--surface-2)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        transition: 'all 0.18s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                        <div style={{
                          width: 30,
                          height: 30,
                          borderRadius: '9px',
                          background: isSelected ? d.color : `${d.color}1A`,
                          color: isSelected ? '#fff' : d.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <Icon size={15} />
                        </div>
                        <span style={{ fontSize: '0.82rem', fontWeight: isSelected ? 800 : 600, color: 'var(--text-main)' }}>
                          {isAr ? d.labelAr : d.labelFr}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          color: d.color,
                          background: `${d.color}18`,
                          border: `1px solid ${d.color}30`,
                          padding: '0.16rem 0.5rem',
                          borderRadius: '7px'
                        }}>
                          {isAr ? d.badgeAr : d.badgeFr}
                        </span>
                        {isSelected && (
                          <div style={{ width: 17, height: 17, borderRadius: '50%', background: d.color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Check size={10} strokeWidth={3} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── 4. Number of Exercises ── */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                  <span style={{ width: 22, height: 22, borderRadius: '6px', background: 'rgba(59, 130, 246, 0.12)', color: '#3B82F6', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 900 }}>4</span>
                  <span>{isAr ? 'عدد التمارين' : 'Nombre d\'exercices'}</span>
                </label>
                <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--violet)', background: 'var(--violet-soft)', padding: '0.15rem 0.55rem', borderRadius: '99px' }}>
                  {count} {isAr ? 'تمارين' : 'exercices'}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.45rem' }}>
                {[1, 2, 3, 4, 5, 6].map(num => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCount(num)}
                    style={{
                      padding: '0.52rem 0',
                      borderRadius: '11px',
                      border: `1.5px solid ${count === num ? 'var(--violet)' : 'var(--border)'}`,
                      background: count === num ? 'var(--btn-primary-bg)' : 'var(--surface-2)',
                      color: count === num ? '#fff' : 'var(--text-main)',
                      fontWeight: 800,
                      fontSize: '0.9rem',
                      cursor: 'pointer'
                    }}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 5. Specific Directives + Quick Chips ── */}
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.45rem' }}>
                <span style={{ width: 22, height: 22, borderRadius: '6px', background: 'var(--emerald-soft)', color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 900 }}>5</span>
                <span>{isAr ? 'توجيهات وملاحظات خاصة (اختياري)' : 'Consignes & Directives spécifiques'}</span>
              </label>
              <textarea
                className="input-control"
                rows={2}
                placeholder={isAr
                  ? 'مثال: التركيز على مبرهنة القيم الوسيطية، برهان بالترجع، تمارين لفرض مدته ساعة...'
                  : 'Ex: Insister sur TVI avec unicité, expressions conjuguées, adapté pour 1h...'}
                value={customDirectives}
                onChange={e => setCustomDirectives(e.target.value)}
                style={{ width: '100%', borderRadius: '13px', padding: '0.65rem 0.9rem', fontSize: '0.83rem', lineHeight: 1.45 }}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.45rem' }}>
                {quickChips.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => appendDirective(chip)}
                    style={{
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                      color: 'var(--text-muted)',
                      fontSize: '0.7rem',
                      fontWeight: 650,
                      padding: '0.2rem 0.52rem',
                      borderRadius: '8px',
                      cursor: 'pointer'
                    }}
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 6. Quality & Pedagogical Guardrails Toggles ── */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
              padding: '0.85rem 0.95rem',
              background: 'var(--surface-2)',
              borderRadius: '15px',
              border: '1px solid var(--border)'
            }}>
              {[
                {
                  val: respectGuidelines,
                  toggle: () => setRespectGuidelines(v => !v),
                  icon: '🇲🇦',
                  title: isAr ? 'التقيد الصارم بالتوجيهات التربوية الرسمية (MEN)' : 'Respect strict des Orientations Pédagogiques MEN',
                  sub: isAr ? 'منع الأساليب خارج المقرر (مثل لوبيتال / رول في PC)' : 'Bloque les théorèmes hors programme par niveau'
                },
                {
                  val: autoVerify,
                  toggle: () => setAutoVerify(v => !v),
                  icon: '🛡️',
                  title: isAr ? 'مراجعة رياضية مزدوجة خالية من الأخطاء (Double Passe)' : 'Audit Mathématique Double-Passe Anti-Erreur',
                  sub: isAr ? 'إعادة حساب النهايات والمشتقات والتحقق من تطابق الحل' : 'Recalcule dérivées, limites et cohérence avant affichage'
                },
                {
                  val: includeSolutions,
                  toggle: () => setIncludeSolutions(v => !v),
                  icon: '📝',
                  title: isAr ? 'توليد الحل النموذجي المفصل خطوة بخطوة' : 'Générer le corrigé modèle pas à pas',
                  sub: isAr ? 'براهين معللة جاهزة للمتعلم والأستاذ' : 'Étapes justifiées selon le barème officiel'
                },
                {
                  val: includeBareme,
                  toggle: () => setIncludeBareme(v => !v),
                  icon: '⚖️',
                  title: isAr ? 'إدراج سلم التنقيط التقديري (Barème)' : 'Inclure le barème de notation',
                  sub: isAr ? 'توزيع متوازن للنقط حسب المهام' : 'Répartition cohérente des points par exercice'
                }
              ].map((item, idx) => (
                <div
                  key={idx}
                  onClick={item.toggle}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                    padding: '0.4rem 0.45rem',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    userSelect: 'none'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                    <span style={{ fontSize: '1.05rem', flexShrink: 0 }}>{item.icon}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)' }}>{item.title}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{item.sub}</div>
                    </div>
                  </div>
                  <div style={{
                    width: 38,
                    height: 21,
                    borderRadius: '99px',
                    background: item.val ? 'var(--violet)' : 'rgba(100, 116, 139, 0.28)',
                    position: 'relative',
                    transition: 'all 0.22s ease',
                    flexShrink: 0
                  }}>
                    <div style={{
                      width: 15,
                      height: 15,
                      borderRadius: '50%',
                      background: '#fff',
                      position: 'absolute',
                      top: 3,
                      left: item.val ? 20 : 3,
                      transition: 'all 0.22s ease',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.28)'
                    }} />
                  </div>
                </div>
              ))}
            </div>

            {/* ── Submit CTA ── */}
            <button
              onClick={handleGenerate}
              disabled={isGenerating}
              type="button"
              className="btn"
              style={{
                width: '100%',
                padding: '0.95rem 1.5rem',
                borderRadius: '15px',
                fontWeight: 800,
                fontSize: '0.96rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.65rem',
                opacity: isGenerating ? 0.78 : 1
              }}
            >
              {isGenerating ? (
                <>
                  <RefreshCw size={19} className="spin" />
                  <span>{isAr ? 'جاري التوليد والتدقيق الرياضي...' : 'Génération & Audit Mathématique...'}</span>
                </>
              ) : (
                <>
                  <Sparkles size={19} />
                  <span>
                    {referenceImages.length > 0
                      ? (isAr ? 'استلهام وتوليد التمارين من الصورة' : 'Générer depuis l\'image de référence')
                      : (isAr ? 'صناعة وتدقيق سلسلة التمارين' : 'Générer & Vérifier la Série')}
                  </span>
                </>
              )}
            </button>

            {isGenerating && progressStep && (
              <div style={{
                textAlign: 'center',
                fontSize: '0.8rem',
                color: 'var(--violet)',
                fontWeight: 700,
                padding: '0.65rem 0.85rem',
                background: 'var(--violet-soft)',
                borderRadius: '12px',
                border: '1px dashed rgba(124, 58, 237, 0.3)'
              }}>
                ⚡ {progressStep}
              </div>
            )}

            {errorMsg && (
              <div style={{
                padding: '0.85rem 1rem',
                borderRadius: '12px',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: '0.83rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                border: '1px solid rgba(239, 68, 68, 0.28)'
              }}>
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT: Studio Showcase OR Interactive Workspace ── */}
        {!generatedSheet ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="glass-panel" style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '22px',
              padding: isMobile ? '1.35rem' : '2rem',
              boxShadow: 'var(--shadow-card)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.4rem' }}>
                <div style={{ width: 40, height: 40, borderRadius: '12px', background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Award size={21} />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                    {isAr ? 'معايير التميز البيداغوجي والتدقيق الرياضي' : 'Studio d\'Excellence Pédagogique & Audit'}
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {isAr ? 'ضمان الجودة العلمية والتقيد التام بالأطر الوطنية' : 'Précision mathématique, Vision IA & conformité MEN'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                {[
                  {
                    icon: ShieldCheck,
                    color: '#10B981',
                    title: isAr ? 'مراجعة ذاتية مزدوجة خالية من الأخطاء' : 'Audit Mathématique Double-Passe Anti-Erreur',
                    desc: isAr
                      ? 'تمر التمارين بمرحلة فحص مستقل تعيد التحقق من النهايات والمشتقات والتكاملات وتمنع الأساليب المحظورة حسب كل مستوى.'
                      : 'Chaque exercice passe un contrôle autonome vérifiant calculs, domaines de définition et interdictions officielles (ex: L\'Hôpital, Rolle en PC).'
                  },
                  {
                    icon: ImageIcon,
                    color: '#8B5CF6',
                    title: isAr ? 'الاستلهام أو الاستخراج من صورة تمرين (Vision)' : 'Inspiration & Extraction depuis une Image',
                    desc: isAr
                      ? 'ارفع صورة تمرين أو الصقها بـ Ctrl+V لاستخراجها بدقة وتصحيحها، أو لتوليد تمارين جديدة موازية لها بنفس البنية والروح.'
                      : 'Importez ou collez (Ctrl+V) une capture d\'exercice pour l\'extraire sans faute ou générer des variations parallèles inédites.'
                  },
                  {
                    icon: FileEdit,
                    color: '#3B82F6',
                    title: isAr ? 'تحرير وتنقيح فوري لكل تمرين على حدة' : 'Atelier Interactif par Exercice',
                    desc: isAr
                      ? 'يمكنك تعديل أي نص أو صيغة LaTeX مباشرة، أو طلب بديل/تبسيط/تعميق لتمرين واحد دون المساس ببقية السلسلة.'
                      : 'Modifiez chaque énoncé en direct ou déclenchez une variante, simplification ou enrichissement ciblé sur un seul exercice.'
                  },
                  {
                    icon: Printer,
                    color: '#EC4899',
                    title: isAr ? 'تنسيق LaTeX احترافي وطباعة PDF فورية' : 'Typographie KaTeX & Export PDF Pro',
                    desc: isAr
                      ? 'ضبط تلقائي لعلامات الرياضيات واتجاه النص العربي RTL/LTR مع تصدير PDF بعمود واحد أو عمودين.'
                      : 'Auto-réparation des délimiteurs LaTeX et mise en page optimisée 1 ou 2 colonnes prête pour vos élèves.'
                  }
                ].map((feat, idx) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '0.95rem 1rem',
                        borderRadius: '15px',
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        gap: '0.85rem',
                        alignItems: 'flex-start'
                      }}
                    >
                      <div style={{
                        width: 34,
                        height: 34,
                        borderRadius: '10px',
                        background: feat.color,
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: '2px'
                      }}>
                        <Icon size={17} />
                      </div>
                      <div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.2rem' }}>{feat.title}</div>
                        <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', lineHeight: 1.48 }}>{feat.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{
                marginTop: '1.25rem',
                padding: '0.8rem 1rem',
                borderRadius: '14px',
                background: 'var(--violet-soft)',
                border: '1px solid rgba(124, 58, 237, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={15} style={{ color: 'var(--violet)' }} />
                  <span style={{ fontSize: '0.8rem', fontWeight: 750, color: 'var(--text-main)' }}>
                    {isAr ? 'محرك ذكاء اصطناعي متعدد النماذج + مدقق رياضي' : 'Pipeline IA Multimodal + Audit MEN'}
                  </span>
                </div>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  color: 'var(--emerald)',
                  background: 'var(--emerald-soft)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                  padding: '0.2rem 0.65rem',
                  borderRadius: '99px'
                }}>
                  ⚡ Gemini 2.5 Flash / Pro Vision
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="glass-panel animate-fade-in" style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: '22px',
            padding: isMobile ? '1.15rem' : '1.75rem',
            boxShadow: 'var(--shadow-card)'
          }}>
            {/* Sheet Header & Toolbar */}
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              borderBottom: '1.5px solid var(--border)',
              paddingBottom: '1.25rem',
              marginBottom: '1.4rem',
              flexWrap: 'wrap',
              gap: '1rem'
            }}>
              <div style={{ flex: '1 1 260px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                  <span style={{
                    background: 'var(--violet-soft)',
                    color: 'var(--violet)',
                    fontWeight: 800,
                    fontSize: '0.74rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '7px'
                  }}>
                    {getLevelDisplayName(selectedLevel, isAr)}
                  </span>
                  <span style={{
                    background: complianceStats.compliant === complianceStats.total ? 'var(--emerald-soft)' : 'var(--warning-soft)',
                    color: complianceStats.compliant === complianceStats.total ? 'var(--emerald)' : 'var(--warning)',
                    fontWeight: 800,
                    fontSize: '0.73rem',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '7px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <ShieldCheck size={13} />
                    {complianceStats.compliant}/{complianceStats.total} {isAr ? 'متطابق مع MEN' : 'Conformes MEN'}
                  </span>
                </div>

                {/* Editable Sheet Title */}
                <textarea
                  rows={Math.max(1, Math.min(3, Math.ceil((generatedSheet.title || '').length / 32)))}
                  value={generatedSheet.title}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\r?\n/g, ' ');
                    setGeneratedSheet(prev => ({
                      ...prev,
                      title: val,
                      content: {
                        ...prev.content,
                        header: { ...prev.content.header, fiche_title: val }
                      }
                    }));
                  }}
                  style={{
                    width: '100%',
                    fontSize: isMobile ? '1.15rem' : '1.38rem',
                    fontWeight: 850,
                    lineHeight: 1.32,
                    color: 'var(--text-main)',
                    background: 'transparent',
                    border: '1px solid transparent',
                    borderRadius: '8px',
                    padding: '0.15rem 0.25rem',
                    outline: 'none',
                    resize: 'none',
                    overflow: 'hidden',
                    fontFamily: 'inherit'
                  }}
                  title={isAr ? 'انقر لتعديل عنوان السلسلة' : 'Cliquez pour modifier le titre'}
                />
              </div>

              {/* Action Toolbar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {docPreset !== 'homework' && docPreset !== 'exercice_synthese' && docPreset !== 'olympiades' && (
                  <div style={{
                    display: 'inline-flex',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '2px'
                  }}>
                    {[1, 2].map(col => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setPdfColumns(col)}
                        style={{
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.38rem 0.65rem',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: pdfColumns === col ? 'var(--violet-soft)' : 'transparent',
                          color: pdfColumns === col ? 'var(--violet)' : 'var(--text-muted)'
                        }}
                      >
                        {col} {isAr ? (col === 1 ? 'عمود' : 'أعمدة') : (col === 1 ? 'col.' : 'cols')}
                      </button>
                    ))}
                  </div>
                )}

                {includeSolutions && (
                  <button
                    onClick={toggleAllSolutions}
                    type="button"
                    className="btn-outline"
                    style={{ borderRadius: '10px', padding: '0.5rem 0.85rem', fontSize: '0.8rem', minHeight: '38px' }}
                  >
                    <Eye size={15} />
                    <span>{isAr ? 'الحلول' : 'Corrigés'}</span>
                  </button>
                )}

                <button
                  onClick={handlePrint}
                  type="button"
                  style={{
                    borderRadius: '10px',
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.8rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontWeight: 750,
                    color: 'var(--emerald)',
                    background: 'var(--emerald-soft)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    cursor: 'pointer'
                  }}
                >
                  <Printer size={15} />
                  <span>{isAr ? 'طباعة PDF' : 'PDF'}</span>
                </button>

                <button
                  onClick={handleCopy}
                  type="button"
                  className="btn-outline"
                  style={{ borderRadius: '10px', padding: '0.5rem 0.85rem', fontSize: '0.8rem', minHeight: '38px' }}
                >
                  <Copy size={15} />
                  <span>{isAr ? 'نسخ' : 'Copier'}</span>
                </button>

                <button
                  onClick={handleSaveToDb}
                  disabled={savingStatus === 'saving'}
                  type="button"
                  className="btn"
                  style={{
                    borderRadius: '10px',
                    padding: '0.52rem 1.05rem',
                    fontSize: '0.82rem',
                    minHeight: '38px',
                    background: savingStatus === 'saved' ? '#10B981' : undefined
                  }}
                >
                  {savingStatus === 'saving' ? (
                    <>
                      <RefreshCw size={15} className="spin" />
                      <span>{isAr ? 'جاري الحفظ...' : 'Sauvegarde...'}</span>
                    </>
                  ) : savingStatus === 'saved' ? (
                    <>
                      <CheckCircle2 size={15} />
                      <span>{isAr ? 'تم الحفظ!' : 'Enregistré !'}</span>
                    </>
                  ) : (
                    <>
                      <Save size={15} />
                      <span>{isAr ? 'حفظ' : 'Enregistrer'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Vision Analysis Summary (when generated from reference image) */}
            {generatedSheet.visionSummary && (
              <div style={{
                marginBottom: '1.25rem',
                padding: '0.85rem 1rem',
                borderRadius: '13px',
                background: 'var(--violet-soft)',
                border: '1px solid rgba(124, 58, 237, 0.22)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.65rem',
                fontSize: '0.82rem',
                color: 'var(--text-main)'
              }}>
                <ImageIcon size={17} style={{ color: 'var(--violet)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong style={{ display: 'block', marginBottom: '0.15rem', color: 'var(--violet)' }}>
                    {isAr ? 'تحليل الصورة المرجعية :' : 'Analyse de l\'image de référence :'}
                  </strong>
                  <span>{generatedSheet.visionSummary}</span>
                </div>
              </div>
            )}

            {/* Exercises List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
              {generatedSheet.content.sections.map((section, idx) => {
                const isSolOpen = !!expandedSolutions[idx];
                const isEditing = editingIndex === idx;
                const busyAction = busyCardMap[idx];
                const audit = section.audit || { isCompliant: true, warnings: [], checksPassed: [] };

                return (
                  <div
                    key={section.id || idx}
                    style={{
                      border: `1.5px solid ${audit.isCompliant ? 'var(--border)' : 'rgba(245, 158, 11, 0.45)'}`,
                      borderRadius: '16px',
                      background: 'var(--surface-1)',
                      overflow: 'hidden',
                      opacity: busyAction ? 0.72 : 1,
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {/* Card Header */}
                    <div style={{
                      padding: '0.8rem 1.1rem',
                      background: 'var(--surface-2)',
                      borderBottom: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.65rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                        <span style={{
                          width: 26,
                          height: 26,
                          borderRadius: '8px',
                          background: 'var(--violet)',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          flexShrink: 0
                        }}>
                          {idx + 1}
                        </span>
                        <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                          {section.title}
                        </h3>
                        {section.bloom_level && (
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '0.15rem 0.5rem',
                            borderRadius: '6px',
                            background: 'var(--violet-soft)',
                            color: 'var(--violet)'
                          }}>
                            {section.bloom_level}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        {section.points && (
                          <span style={{
                            background: 'var(--warning-soft)',
                            color: 'var(--warning)',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            padding: '0.18rem 0.55rem',
                            borderRadius: '6px'
                          }}>
                            {section.points}
                          </span>
                        )}

                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          padding: '0.18rem 0.5rem',
                          borderRadius: '6px',
                          background: audit.isCompliant ? 'var(--emerald-soft)' : 'var(--warning-soft)',
                          color: audit.isCompliant ? 'var(--emerald)' : 'var(--warning)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.28rem'
                        }}>
                          {audit.isCompliant ? <CheckCircle2 size={12} /> : <ShieldAlert size={12} />}
                          <span>
                            {audit.isCompliant
                              ? (isAr ? 'متطابق ✓' : 'Conforme MEN')
                              : audit.warnings[0]}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Per-Card Copilot & Edit Toolbar */}
                    <div style={{
                      padding: '0.45rem 1.1rem',
                      borderBottom: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.4rem',
                      background: 'var(--surface-1)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingIndex(null) : startEditingCard(idx, section))}
                          style={{
                            border: '1px solid var(--border)',
                            background: isEditing ? 'var(--violet-soft)' : 'var(--surface-2)',
                            color: isEditing ? 'var(--violet)' : 'var(--text-main)',
                            borderRadius: '8px',
                            padding: '0.28rem 0.6rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <FileEdit size={13} />
                          <span>{isEditing ? (isAr ? 'إلغاء التعديل' : 'Annuler') : (isAr ? 'تعديل' : 'Modifier')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!!busyAction}
                          onClick={() => handleCardAiAction(idx, 'variant')}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--surface-2)',
                            color: 'var(--text-main)',
                            borderRadius: '8px',
                            padding: '0.28rem 0.6rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: busyAction ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <Wand2 size={13} style={{ color: 'var(--violet)' }} />
                          <span>{busyAction === 'variant' ? '...' : (isAr ? 'توليد بديل' : 'Variante')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!!busyAction}
                          onClick={() => handleCardAiAction(idx, 'simplify')}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--surface-2)',
                            color: 'var(--text-main)',
                            borderRadius: '8px',
                            padding: '0.28rem 0.55rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: busyAction ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem'
                          }}
                        >
                          <ArrowDownCircle size={13} style={{ color: 'var(--emerald)' }} />
                          <span>{busyAction === 'simplify' ? '...' : (isAr ? 'تبسيط' : 'Simplifier')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!!busyAction}
                          onClick={() => handleCardAiAction(idx, 'deepen')}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--surface-2)',
                            color: 'var(--text-main)',
                            borderRadius: '8px',
                            padding: '0.28rem 0.55rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: busyAction ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem'
                          }}
                        >
                          <ArrowUpCircle size={13} style={{ color: 'var(--warning)' }} />
                          <span>{busyAction === 'deepen' ? '...' : (isAr ? 'تعميق' : 'Approfondir')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!!busyAction}
                          onClick={() => handleCardAiAction(idx, 'verify_enrich')}
                          style={{
                            border: '1px solid var(--border)',
                            background: 'var(--surface-2)',
                            color: 'var(--text-main)',
                            borderRadius: '8px',
                            padding: '0.28rem 0.55rem',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: busyAction ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem'
                          }}
                        >
                          <ShieldCheck size={13} style={{ color: 'var(--emerald)' }} />
                          <span>{busyAction === 'verify_enrich' ? '...' : (isAr ? 'تدقيق وحل' : 'Auditer')}</span>
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        {section.solution && !isEditing && (
                          <button
                            type="button"
                            onClick={() => toggleSolution(idx)}
                            style={{
                              border: 'none',
                              background: isSolOpen ? 'var(--emerald-soft)' : 'transparent',
                              color: isSolOpen ? 'var(--emerald)' : 'var(--text-muted)',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              padding: '0.25rem 0.55rem',
                              borderRadius: '7px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}
                          >
                            {isSolOpen ? <EyeOff size={13} /> : <Eye size={13} />}
                            <span>{isAr ? (isSolOpen ? 'إخفاء الحل' : 'عرض الحل') : (isSolOpen ? 'Masquer' : 'Corrigé')}</span>
                          </button>
                        )}
                        {generatedSheet.content.sections.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExercise(idx)}
                            title={isAr ? 'حذف التمرين' : 'Supprimer'}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--danger)',
                              cursor: 'pointer',
                              padding: '0.25rem',
                              display: 'inline-flex',
                              alignItems: 'center'
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Card Body OR Inline Editor */}
                    {isEditing ? (
                      <div style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', direction: isAr ? 'rtl' : 'ltr' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '0.65rem' }}>
                          <input
                            type="text"
                            className="input-control"
                            value={editDraft.title}
                            onChange={e => setEditDraft(d => ({ ...d, title: e.target.value }))}
                            placeholder={isAr ? 'عنوان التمرين' : 'Titre de l\'exercice'}
                            style={{ borderRadius: '10px', padding: '0.5rem 0.75rem', fontSize: '0.86rem', fontWeight: 700 }}
                          />
                          <input
                            type="text"
                            className="input-control"
                            value={editDraft.points}
                            onChange={e => setEditDraft(d => ({ ...d, points: e.target.value }))}
                            placeholder="5 pts"
                            style={{ borderRadius: '10px', padding: '0.5rem 0.75rem', fontSize: '0.84rem' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                            {isAr ? 'نص التمرين (LaTeX)' : 'Énoncé (LaTeX)'}
                          </label>
                          <textarea
                            className="input-control"
                            rows={6}
                            value={editDraft.content}
                            onChange={e => setEditDraft(d => ({ ...d, content: e.target.value }))}
                            style={{ width: '100%', borderRadius: '10px', padding: '0.65rem 0.85rem', fontSize: '0.84rem', fontFamily: 'monospace' }}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
                            {isAr ? 'الحل النموذجي (LaTeX)' : 'Corrigé détaillé (LaTeX)'}
                          </label>
                          <textarea
                            className="input-control"
                            rows={5}
                            value={editDraft.solution}
                            onChange={e => setEditDraft(d => ({ ...d, solution: e.target.value }))}
                            style={{ width: '100%', borderRadius: '10px', padding: '0.65rem 0.85rem', fontSize: '0.84rem', fontFamily: 'monospace' }}
                          />
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                          <button type="button" onClick={() => setEditingIndex(null)} className="btn-outline" style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', minHeight: '36px' }}>
                            {isAr ? 'إلغاء' : 'Annuler'}
                          </button>
                          <button type="button" onClick={() => saveCardEdits(idx)} className="btn" style={{ padding: '0.45rem 1rem', fontSize: '0.8rem', minHeight: '36px' }}>
                            <Check size={14} />
                            <span>{isAr ? 'تطبيق وتنسيق' : 'Appliquer'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ padding: '1.15rem', direction: isAr ? 'rtl' : 'ltr', lineHeight: 1.65 }}>
                        {section.items && section.items.length > 0 ? (
                          section.items.map((it, iIdx) => (
                            <div
                              key={iIdx}
                              style={{
                                marginBottom: '0.55rem',
                                paddingLeft: it.type === 'bullet' && !isAr ? '1rem' : 0,
                                paddingRight: it.type === 'bullet' && isAr ? '1rem' : 0
                              }}
                            >
                              {renderWithMath(it.text || '')}
                            </div>
                          ))
                        ) : (
                          <div>{renderWithMath(section.content || '')}</div>
                        )}

                        {section.verification_note && (
                          <div style={{
                            marginTop: '0.65rem',
                            fontSize: '0.73rem',
                            color: 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.2rem 0.6rem',
                            borderRadius: '8px',
                            background: 'var(--surface-2)'
                          }}>
                            <ShieldCheck size={12} style={{ color: 'var(--emerald)' }} />
                            <span>{section.verification_note}</span>
                          </div>
                        )}

                        {section.solution && isSolOpen && (
                          <div className="animate-fade-in" style={{
                            marginTop: '1rem',
                            padding: '0.95rem 1.15rem',
                            borderRadius: '12px',
                            background: 'var(--emerald-soft)',
                            border: '1px solid rgba(16, 185, 129, 0.28)'
                          }}>
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              color: 'var(--emerald)',
                              fontWeight: 800,
                              fontSize: '0.84rem',
                              marginBottom: '0.55rem'
                            }}>
                              <CheckCircle2 size={15} />
                              <span>{isAr ? 'عناصر الإجابة والحل النموذجي :' : 'Corrigé modèle vérifié :'}</span>
                            </div>
                            <div style={{ fontSize: '0.88rem', color: 'var(--text-main)', whiteSpace: 'pre-line', lineHeight: 1.65 }}>
                              {renderWithMath(section.solution)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add Complementary Exercise Button */}
            <button
              type="button"
              onClick={handleAddOneExercise}
              disabled={isAddingExercise}
              style={{
                width: '100%',
                marginTop: '1.15rem',
                padding: '0.78rem 1rem',
                borderRadius: '13px',
                border: '1.5px dashed var(--violet)',
                background: 'var(--violet-soft)',
                color: 'var(--violet)',
                fontWeight: 800,
                fontSize: '0.85rem',
                cursor: isAddingExercise ? 'wait' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}
            >
              {isAddingExercise ? <RefreshCw size={16} className="spin" /> : <Plus size={16} />}
              <span>
                {isAddingExercise
                  ? (isAr ? 'جاري إضافة تمرين مكمل...' : 'Création d\'un exercice complémentaire...')
                  : (isAr ? 'إضافة تمرين مكمل جديد للسلسلة بالذكاء الاصطناعي' : 'Ajouter un exercice complémentaire avec l\'IA')}
              </span>
            </button>

            {/* Bottom Summary Bar */}
            <div style={{
              marginTop: '1.5rem',
              padding: '1rem 1.15rem',
              background: 'var(--surface-2)',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.85rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flex: '1 1 240px' }}>
                <Info size={17} style={{ color: 'var(--violet)', flexShrink: 0 }} />
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {isAr
                    ? 'تمت مراجعة السلسلة رياضياً ومطابقتها للأطر المرجعية المغربية. جاهزة للحفظ أو الطباعة.'
                    : 'Série auditée et conforme aux orientations marocaines. Prête pour la sauvegarde ou l\'impression PDF.'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  onClick={handlePrint}
                  type="button"
                  style={{
                    borderRadius: '11px',
                    padding: '0.58rem 1.05rem',
                    fontWeight: 750,
                    fontSize: '0.83rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    color: 'var(--emerald)',
                    background: 'var(--emerald-soft)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    cursor: 'pointer'
                  }}
                >
                  <Printer size={15} />
                  <span>{isAr ? 'طباعة PDF' : 'Imprimer PDF'}</span>
                </button>
                <button
                  onClick={handleSaveToDb}
                  disabled={savingStatus === 'saving'}
                  type="button"
                  className="btn"
                  style={{
                    borderRadius: '11px',
                    padding: '0.6rem 1.25rem',
                    fontSize: '0.85rem',
                    background: savingStatus === 'saved' ? '#10B981' : undefined
                  }}
                >
                  <Save size={15} />
                  <span>{isAr ? 'حفظ في بنك التمارين' : 'Sauvegarder dans la banque'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Lightbox Image Preview ── */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.78)',
            backdropFilter: 'blur(5px)',
            zIndex: 10001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem'
          }}
        >
          <div style={{ position: 'relative', maxWidth: '92vw', maxHeight: '88vh' }} onClick={e => e.stopPropagation()}>
            <img
              src={lightboxImage}
              alt="Aperçu de l'exercice"
              style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: '14px', boxShadow: '0 24px 60px rgba(0,0,0,0.5)' }}
            />
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              style={{
                position: 'absolute',
                top: -12,
                right: -12,
                width: 34,
                height: 34,
                borderRadius: '50%',
                border: 'none',
                background: '#fff',
                color: '#0f172a',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ── API Key Modal ── */}
      {showKeyModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div className="glass-panel" style={{
            background: 'var(--surface-1)',
            border: '1px solid var(--border)',
            borderRadius: '20px',
            padding: '1.85rem',
            maxWidth: '470px',
            width: '100%'
          }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.45rem' }}>
              {isAr ? 'مفتاح Google Gemini API' : 'Clé API Google Gemini'}
            </h3>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.45, marginBottom: '1.15rem' }}>
              {isAr
                ? 'أدخل مفتاح Gemini الخاص بك (أو اتركه فارغاً إذا كان مضبوطاً في إعدادات الخادم).'
                : 'Renseignez votre clé API Gemini personnelle (ou laissez vide si configurée côté serveur).'}
            </p>
            <input
              type="password"
              className="input-control"
              placeholder="AIzaSy..."
              value={tempKey}
              onChange={e => setTempKey(e.target.value)}
              style={{ width: '100%', borderRadius: '12px', padding: '0.7rem 1rem', fontSize: '0.9rem', marginBottom: '1.15rem' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button onClick={() => setShowKeyModal(false)} className="btn-outline" style={{ borderRadius: '10px', padding: '0.5rem 1rem' }}>
                {isAr ? 'إلغاء' : 'Annuler'}
              </button>
              <button onClick={handleSaveKey} className="btn" style={{ borderRadius: '10px', padding: '0.5rem 1.15rem' }}>
                {isAr ? 'حفظ المفتاح' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Floating Toast ── */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          top: '22px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 10002,
          background: '#065F46',
          color: '#ffffff',
          padding: '0.8rem 1.45rem',
          borderRadius: '13px',
          boxShadow: '0 12px 32px rgba(0,0,0,0.28)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.65rem',
          fontWeight: 700,
          fontSize: '0.88rem',
          border: '1px solid rgba(52, 211, 153, 0.4)'
        }}>
          <CheckCircle2 size={18} color="#34D399" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ── Success Modal ── */}
      {showSuccessModal && generatedSheet && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '1.25rem'
        }}>
          <div className="glass-panel" style={{
            background: 'var(--surface-1)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            borderRadius: '22px',
            padding: '2rem',
            maxWidth: '510px',
            width: '100%',
            textAlign: 'center'
          }}>
            <div style={{
              width: 60,
              height: 60,
              borderRadius: '50%',
              background: 'var(--emerald-soft)',
              border: '2px solid var(--emerald)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.1rem'
            }}>
              <CheckCircle2 size={32} style={{ color: 'var(--emerald)' }} />
            </div>
            <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
              {generatedSheet.title}
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: '1.5rem' }}>
              {isAr
                ? 'تم حفظ السلسلة بنجاح في بنك الدروس والتمارين. يمكنك عرضها الآن أو طباعتها بصيغة PDF.'
                : 'Série enregistrée avec succès dans votre bibliothèque de cours et exercices.'}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={() => navigate('/admin/lessons')}
                className="btn"
                style={{ width: '100%', borderRadius: '12px', padding: '0.8rem 1.25rem', justifyContent: 'center' }}
              >
                <BookOpen size={17} />
                <span>{isAr ? 'فتح بنك الدروس والتمارين' : 'Consulter dans la bibliothèque'}</span>
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                <button
                  type="button"
                  onClick={handlePrint}
                  style={{
                    borderRadius: '11px',
                    padding: '0.7rem',
                    fontSize: '0.85rem',
                    fontWeight: 750,
                    color: 'var(--emerald)',
                    background: 'var(--emerald-soft)',
                    border: '1px solid rgba(16, 185, 129, 0.3)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <Printer size={15} />
                  <span>{isAr ? 'طباعة PDF' : 'Imprimer PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSuccessModal(false)}
                  className="btn-outline"
                  style={{ borderRadius: '11px', padding: '0.7rem', fontSize: '0.85rem', justifyContent: 'center' }}
                >
                  {isAr ? 'متابعة العمل' : 'Continuer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
