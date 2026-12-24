import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  Sparkles,
  Loader2,
  CheckCircle2,
  Trash2,
  Plus,
  Send,
  AlertCircle,
  FileText,
  StopCircle,
  ArrowLeft,
  Wand2,
  TrendingUp,
  TrendingDown,
  Key,
  Eye,
  Edit3,
  LayoutGrid,
  List,
  ShieldCheck,
  BookOpen,
  Columns,
  Image as ImageIcon,
  Printer,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { getLevelDisplayName, mapLegacySchoolToLevel } from '../utils/levelHelpers';
import { OFFICIAL_MOROCCAN_SYLLABUS } from '../utils/moroccanSyllabus';
import { generateSubjectHTML, generateCorrectionHTML, openPrintWindow } from '../utils/generateExamPDF';
import { renderWithMath } from '../utils/mathRenderer';
import {
  CONCOURS_PRESETS,
  normalizeGeminiConcoursModel,
  runConcoursExtractionPipeline,
  evaluateConcoursQuality,
  repairConcoursQuestionsLocally,
  runConcoursCopilotAction,
} from '../utils/concoursExtractorEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isMobile;
}

const hasAr = (s) => /[\u0600-\u06FF]/.test(String(s || ''));

export default function AdminAIImport({ onBack }) {
  const isMobile = useIsMobile();
  const { addExam, schools } = useAuth();
  const navigate = useNavigate();

  const DRAFT_KEY = 'aiImportDraft';

  const loadDraft = () => {
    try {
      return JSON.parse(localStorage.getItem(DRAFT_KEY)) || null;
    } catch {
      return null;
    }
  };
  const draft = loadDraft();

  // Phase: 1 (Setup & Extraction) | 2 (Review, Copilot & Compact Preview) | 3 (Published)
  const [phase, setPhase] = useState(draft?.phase || 1);

  // AI Provider & Keys
  const [provider, setProvider] = useState(() => draft?.provider || localStorage.getItem('aiImportProvider') || 'gemini');
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('geminiApiKey') || '');
  const [geminiModel, setGeminiModel] = useState(() => {
    const m = normalizeGeminiConcoursModel(draft?.geminiModel || localStorage.getItem('geminiModel'));
    localStorage.setItem('geminiModel', m);
    return m;
  });
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('claudeApiKey') || '');
  const [proxyUrl, setProxyUrl] = useState(() => localStorage.getItem('claudeProxyUrl') || '');
  const [claudeModel, setClaudeModel] = useState(() => {
    const m = draft?.claudeModel || localStorage.getItem('claudeModel');
    if (!m || m.includes('4-5') || m === 'claude-3-haiku-20240307') return 'claude-3-5-sonnet-20241022';
    return m;
  });
  const [deepseekKey, setDeepseekKey] = useState(() => localStorage.getItem('deepseekApiKey') || '');
  const [deepseekUrl, setDeepseekUrl] = useState(() => localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com');
  const [deepseekModel, setDeepseekModel] = useState(() => {
    const m = draft?.deepseekModel || localStorage.getItem('deepseekModel') || 'deepseek-reasoner';
    if (m === 'deepseek-v4-pro' || m === 'deepseek-r1') return 'deepseek-reasoner';
    if (m === 'deepseek-v4-flash' || m === 'deepseek-v3') return 'deepseek-chat';
    return m;
  });
  const [openaiKey, setOpenaiKey] = useState(() => localStorage.getItem('openaiApiKey') || '');
  const [openaiModel, setOpenaiModel] = useState(() => draft?.openaiModel || localStorage.getItem('openaiModel') || 'gpt-4o');

  // PDF & Page Setup
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfName, setPdfName] = useState('');
  const [totalPages, setTotalPages] = useState(null);
  const [pageFrom, setPageFrom] = useState(1);
  const [pageTo, setPageTo] = useState(10);
  const [mode, setMode] = useState(draft?.mode || 'simple');
  const [correctionPageFrom, setCorrectionPageFrom] = useState(draft?.correctionPageFrom || 1);
  const [correctionPageTo, setCorrectionPageTo] = useState(draft?.correctionPageTo || 1);

  // Concours Metadata
  const [activePresetId, setActivePresetId] = useState(draft?.activePresetId || 'medecine');
  const [school, setSchool] = useState(draft?.school || schools[0] || 'Médecine / Pharmacie');
  const [targetLevel, setTargetLevel] = useState(draft?.targetLevel || '2bac_pc_svt');
  const [year, setYear] = useState(draft?.year || '');
  const [tier, setTier] = useState(draft?.tier || 'freemium');
  const [examName, setExamName] = useState(draft?.examName || '');
  const [scoringRule, setScoringRule] = useState(draft?.scoringRule || '+1 / -0,25 / 0');
  const [duration, setDuration] = useState(draft?.duration || '1h30');
  const [calculatorAllowed, setCalculatorAllowed] = useState(
    draft?.calculatorAllowed !== undefined ? draft.calculatorAllowed : false
  );

  // Extraction Status
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [detectedModels, setDetectedModels] = useState([]);

  // Review & Preview State
  const [questions, setQuestions] = useState(draft?.questions || []);
  const [reviewTab, setReviewTab] = useState('cards'); // 'cards' | 'preview' | 'table'
  const [editingCardId, setEditingCardId] = useState(null);
  const [copilotLoadingId, setCopilotLoadingId] = useState(null);
  const [batchSolving, setBatchSolving] = useState(false);
  const [copilotSuccessMsg, setCopilotSuccessMsg] = useState('');

  // Compact Document Export Options
  const [pdfTemplateStyle, setPdfTemplateStyle] = useState(
    () => draft?.pdfTemplateStyle || 'concours_compact'
  );
  const [compactColumns, setCompactColumns] = useState(() => draft?.compactColumns || 2);
  const [previewDocKind, setPreviewDocKind] = useState('subject'); // 'subject' | 'correction'
  const [previewHtml, setPreviewHtml] = useState('');

  const fileRef = useRef();
  const timerRef = useRef(null);
  const abortRef = useRef(null);
  const batchAbortRef = useRef(false);

  // Warn if navigating away during extraction
  useEffect(() => {
    const handler = (e) => {
      if (!loading && !batchSolving) return;
      e.preventDefault();
      e.returnValue = "Traitement en cours ! Quitter interrompra l'analyse.";
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [loading, batchSolving]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      clearInterval(timerRef.current);
    };
  }, []);

  // Sync API credentials across tabs
  useEffect(() => {
    const sync = () => {
      setApiKey(localStorage.getItem('claudeApiKey') || '');
      setProxyUrl(localStorage.getItem('claudeProxyUrl') || '');
      setGeminiKey(localStorage.getItem('geminiApiKey') || '');
      setDeepseekKey(localStorage.getItem('deepseekApiKey') || '');
      setDeepseekUrl(localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com');
      setOpenaiKey(localStorage.getItem('openaiApiKey') || '');
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  // Auto-save draft safely (omit oversized base64 images from localStorage if quota exceeded)
  useEffect(() => {
    if (phase === 3) {
      localStorage.removeItem(DRAFT_KEY);
      return;
    }
    if (phase === 1 && questions.length === 0) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          phase,
          questions,
          examName,
          school,
          targetLevel,
          year,
          tier,
          mode,
          correctionPageFrom,
          correctionPageTo,
          provider,
          geminiModel,
          deepseekModel,
          activePresetId,
          scoringRule,
          duration,
          calculatorAllowed,
          pdfTemplateStyle,
          compactColumns,
        })
      );
    } catch {
      try {
        const slimQs = questions.map((q) => ({ ...q, image: '' }));
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            phase,
            questions: slimQs,
            examName,
            school,
            targetLevel,
            year,
            tier,
            mode,
            provider,
            pdfTemplateStyle,
            compactColumns,
          })
        );
      } catch {}
    }
  }, [
    phase,
    questions,
    examName,
    school,
    targetLevel,
    year,
    tier,
    mode,
    correctionPageFrom,
    correctionPageTo,
    provider,
    geminiModel,
    deepseekModel,
    activePresetId,
    scoringRule,
    duration,
    calculatorAllowed,
    pdfTemplateStyle,
    compactColumns,
  ]);

  const applyConcoursPreset = (preset) => {
    setActivePresetId(preset.id);
    setSchool(preset.school);
    setTargetLevel(preset.level);
    setScoringRule(preset.scoringRule);
    setDuration(preset.duration);
    setCalculatorAllowed(preset.calculatorAllowed);
  };

  const clearDraft = () => {
    localStorage.removeItem(DRAFT_KEY);
    setPhase(1);
    setQuestions([]);
    setExamName('');
    setMode('simple');
    setCorrectionPageFrom(1);
    setCorrectionPageTo(1);
    setError('');
    setProgress('');
  };

  const handlePdfSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file || file.type !== 'application/pdf') return;
    setPdfFile(file);
    setPdfName(file.name);
    if (!examName.trim()) {
      const cleanName = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      setExamName(cleanName);
    }
    try {
      const buf = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: buf }).promise;
      setTotalPages(doc.numPages);
      setPageFrom(1);
      setPageTo(doc.numPages);
      setCorrectionPageFrom(doc.numPages);
      setCorrectionPageTo(doc.numPages);
    } catch (err) {
      setError(`Impossible de lire le PDF : ${err.message}`);
    }
  };

  const handleAnalyze = async () => {
    setDetectedModels([]);
    if (provider === 'claude' && !proxyUrl && !apiKey) {
      setError('Clé API Claude manquante. Configurez-la dans Paramètres.');
      return;
    }
    if (!pdfFile) {
      setError('Veuillez sélectionner un fichier PDF de concours.');
      return;
    }

    setError('');
    setLoading(true);
    abortRef.current = new AbortController();

    let elapsed = 0;
    timerRef.current = setInterval(() => {
      elapsed++;
      setProgress((prev) => {
        const cleanBase = prev.replace(/\s*\(\d+s\)$/, '');
        return `${cleanBase || 'Analyse en cours...'} (${elapsed}s)`;
      });
    }, 1000);

    try {
      const resolvedLevel = targetLevel || mapLegacySchoolToLevel(school) || '2bac_pc_svt';
      const extracted = await runConcoursExtractionPipeline({
        pdfFile,
        provider,
        mode,
        pageFrom,
        pageTo,
        correctionPageFrom,
        correctionPageTo,
        school,
        level: resolvedLevel,
        scoringRule,
        credentials: {
          geminiKey,
          geminiModel,
          apiKey,
          proxyUrl,
          claudeModel,
          deepseekKey,
          deepseekUrl,
          deepseekModel,
          openaiKey,
          openaiModel,
        },
        signal: abortRef.current.signal,
        onProgress: (msg) => setProgress(msg),
      });

      clearInterval(timerRef.current);
      setProgress(`✓ Extraction réussie — ${extracted.length} questions extraites et alignées sur le Programme Marocain`);
      setQuestions(extracted);
      setPhase(2);
      setReviewTab('cards');
    } catch (e) {
      clearInterval(timerRef.current);
      let diagMsg = e.message || "Erreur lors de l'analyse.";
      let modelsList = [];
      if (provider === 'gemini' && geminiKey) {
        try {
          const diagRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`);
          if (diagRes.ok) {
            const diagData = await diagRes.json();
            modelsList = (diagData.models || [])
              .map((m) => m.name.replace('models/', ''))
              .filter((n) => n.includes('gemini'));
          }
        } catch {}
      }
      setDetectedModels(modelsList);
      setError(diagMsg);
    } finally {
      setLoading(false);
    }
  };

  // Audit & Moroccan syllabus chapter options
  const auditReport = useMemo(() => evaluateConcoursQuality(questions), [questions]);
  const syllabusChaptersForLevel = useMemo(() => {
    const lvl = targetLevel || mapLegacySchoolToLevel(school) || '2bac_pc_svt';
    return OFFICIAL_MOROCCAN_SYLLABUS[lvl] || OFFICIAL_MOROCCAN_SYLLABUS['2bac_pc_svt'] || [];
  }, [targetLevel, school]);

  // Live Preview HTML builder when viewing the COMPACT A4 tab
  useEffect(() => {
    if (phase !== 2 || reviewTab !== 'preview' || questions.length === 0) return;
    let cancelled = false;
    const settings = {
      examId: 'PREVIEW',
      schoolsList: schools,
      templateStyle: pdfTemplateStyle,
      layoutColumns: compactColumns,
      scoringRule,
      duration,
      calculatorAllowed,
      isPreview: true,
    };
    const build = async () => {
      if (previewDocKind === 'correction') {
        const html = generateCorrectionHTML(examName || 'Épreuve de Concours', school, year, questions, settings);
        if (!cancelled) setPreviewHtml(html);
      } else {
        const html = await generateSubjectHTML(examName || 'Épreuve de Concours', school, year, questions, settings);
        if (!cancelled) setPreviewHtml(html);
      }
    };
    build();
    return () => {
      cancelled = true;
    };
  }, [
    phase,
    reviewTab,
    previewDocKind,
    questions,
    examName,
    school,
    year,
    schools,
    pdfTemplateStyle,
    compactColumns,
    scoringRule,
    duration,
    calculatorAllowed,
  ]);

  const updateQuestion = (idx, field, value) => {
    setQuestions((qs) => qs.map((q, i) => (i === idx ? { ...q, [field]: value } : q)));
  };

  const deleteQuestion = (idx) => {
    setQuestions((qs) => qs.filter((_, i) => i !== idx));
  };

  const addEmptyQuestion = () => {
    const nextNum = questions.length > 0 ? Math.max(...questions.map((q) => q.question_number || 0)) + 1 : 1;
    const newId = crypto.randomUUID();
    setQuestions((qs) => [
      ...qs,
      {
        id: newId,
        question_number: nextNum,
        context: '',
        subject: 'Analyse',
        chapter_label: syllabusChaptersForLevel[0]?.titleFr?.replace(/\$\\mathbb\{([A-Z])\}\$/g, '$1') || 'Général',
        difficulty: 'Concours',
        question: '',
        options: ['A) ', 'B) ', 'C) ', 'D) '],
        correct_answer: 'A',
        astuce: '',
        trick: '',
      },
    ]);
    setEditingCardId(newId);
  };

  const handleLocalRepair = () => {
    const lvl = targetLevel || mapLegacySchoolToLevel(school) || '2bac_pc_svt';
    setQuestions((qs) => repairConcoursQuestionsLocally(qs, lvl));
    setCopilotSuccessMsg('✓ Formules LaTeX, options et numérotation réparées localement !');
    setTimeout(() => setCopilotSuccessMsg(''), 3500);
  };

  const handleCopilot = async (idx, action) => {
    const q = questions[idx];
    if (!q) return;
    setCopilotLoadingId(q.id);
    setError('');
    try {
      const updated = await runConcoursCopilotAction({
        action,
        question: q,
        level: targetLevel || mapLegacySchoolToLevel(school) || '2bac_pc_svt',
        geminiKey,
        geminiModel,
      });
      setQuestions((qs) => qs.map((item, i) => (i === idx ? updated : item)));
      const label =
        action === 'variant'
          ? 'Variante générée'
          : action === 'harder'
          ? 'Question approfondie'
          : action === 'easier'
          ? 'Question simplifiée'
          : 'Solution Programme Marocain générée';
      setCopilotSuccessMsg(`✓ Q${q.question_number} : ${label} !`);
      setTimeout(() => setCopilotSuccessMsg(''), 3500);
    } catch (err) {
      setError(`Copilot Q${q.question_number} : ${err.message}`);
    } finally {
      setCopilotLoadingId(null);
    }
  };

  const handleBatchMoroccanSolve = async () => {
    if (questions.length === 0) return;
    setBatchSolving(true);
    batchAbortRef.current = false;
    setError('');
    const lvl = targetLevel || mapLegacySchoolToLevel(school) || '2bac_pc_svt';

    try {
      for (let i = 0; i < questions.length; i++) {
        if (batchAbortRef.current) break;
        const q = questions[i];
        setCopilotLoadingId(q.id);
        setCopilotSuccessMsg(`🇲🇦 Optimisation Programme Marocain : Q${i + 1}/${questions.length}...`);
        try {
          const updated = await runConcoursCopilotAction({
            action: 'moroccan_solve',
            question: q,
            level: lvl,
            geminiKey,
            geminiModel,
          });
          setQuestions((prev) => prev.map((item, idx) => (idx === i ? updated : item)));
        } catch (err) {
          console.warn(`Batch solve skipped Q${i + 1}:`, err.message);
        }
      }
      setCopilotSuccessMsg('✓ Toutes les solutions ont été harmonisées selon le Programme Marocain !');
      setTimeout(() => setCopilotSuccessMsg(''), 4000);
    } finally {
      setCopilotLoadingId(null);
      setBatchSolving(false);
    }
  };

  const handleSubjectPDF = useCallback(async () => {
    const html = await generateSubjectHTML(examName || 'Épreuve de Concours', school, year, questions, {
      examId: 'PREVIEW',
      schoolsList: schools,
      templateStyle: pdfTemplateStyle,
      layoutColumns: compactColumns,
      scoringRule,
      duration,
      calculatorAllowed,
    });
    openPrintWindow(html, 'sujet');
  }, [examName, school, year, questions, schools, pdfTemplateStyle, compactColumns, scoringRule, duration, calculatorAllowed]);

  const handleCorrectionPDF = useCallback(() => {
    const html = generateCorrectionHTML(examName || 'Épreuve de Concours', school, year, questions, {
      schoolsList: schools,
      templateStyle: pdfTemplateStyle,
      layoutColumns: compactColumns,
      scoringRule,
      duration,
      calculatorAllowed,
    });
    openPrintWindow(html, 'corrigé');
  }, [examName, school, year, questions, schools, pdfTemplateStyle, compactColumns, scoringRule, duration, calculatorAllowed]);

  const handlePublish = () => {
    if (!examName.trim()) {
      setError('Veuillez saisir un titre pour ce concours avant de publier.');
      return;
    }
    const formatted = questions.map((q) => ({
      id: q.id,
      question_number: q.question_number,
      topic: q.subject || 'Général',
      chapter_key: q.chapter_key || null,
      chapter_label: q.chapter_label || q.subject || 'Général',
      difficulty: q.difficulty || 'Concours',
      context: q.context || null,
      question: q.question,
      options: (q.options || []).map((opt, i) => {
        const letter = ['A', 'B', 'C', 'D', 'E'][i] || String.fromCharCode(65 + i);
        const text = String(opt || '').replace(/^[A-E][).]\s*/i, '');
        return { id: letter, text };
      }),
      correct_answer: q.correct_answer || 'A',
      astuce: q.astuce || '',
      trick: q.trick || null,
      image: q.image || null,
      imagePosition: q.imagePosition || 'below_statement',
      imageSize: q.imageSize || 'medium',
    }));
    addExam(examName.trim(), school, year, tier, formatted, null, targetLevel || mapLegacySchoolToLevel(school) || school);
    setPhase(3);
  };

  if (phase === 3) {
    return (
      <div className="animate-fade-in" style={{ maxWidth: 620, margin: '4rem auto', textAlign: 'center' }}>
        <div
          style={{
            width: 82,
            height: 82,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, var(--emerald), #34d399)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.5rem',
            boxShadow: '0 0 40px rgba(16,185,129,0.4)',
          }}
        >
          <CheckCircle2 size={42} color="#fff" />
        </div>
        <h1 style={{ marginBottom: '0.5rem', fontWeight: 800 }}>Concours Publié avec Succès ! 🚀</h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.75rem' }}>
          {questions.length} QCM alignés sur le Programme Marocain ont été enregistrés dans la bibliothèque.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn"
            onClick={handleSubjectPDF}
            style={{ background: 'rgba(30,86,219,0.12)', color: '#1d4ed8', border: '1px solid rgba(30,86,219,0.3)' }}
          >
            <Printer size={16} /> Sujet COMPACT
          </button>
          <button
            className="btn"
            onClick={handleCorrectionPDF}
            style={{ background: 'rgba(124,58,237,0.12)', color: 'var(--violet)', border: '1px solid rgba(124,58,237,0.3)' }}
          >
            <Printer size={16} /> Corrigé COMPACT
          </button>
          <button
            className="btn"
            onClick={() => {
              setPhase(1);
              setPdfFile(null);
              setPdfName('');
              setQuestions([]);
              setExamName('');
            }}
          >
            <Plus size={18} /> Nouvel Import
          </button>
          <button
            className="btn"
            style={{ background: 'var(--bg-glass)', color: 'var(--text-main)' }}
            onClick={() => navigate('/admin/exams')}
          >
            Voir la bibliothèque
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in" style={{ maxWidth: 1120, margin: '0 auto', paddingBottom: '3rem' }}>
      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .concours-rtl-text {
          font-family: 'UKIJ Merdane', 'UKIJMerdane', 'Cairo', 'Amiri', Arial, sans-serif !important;
          direction: rtl !important;
          text-align: right !important;
        }
        .concours-chip-btn {
          padding: 0.42rem 0.78rem;
          border-radius: 10px;
          border: 1px solid var(--border);
          background: var(--bg-glass);
          color: var(--text-muted);
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s ease;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          font-family: inherit;
        }
        .concours-chip-btn:hover {
          border-color: var(--violet);
          color: var(--text-main);
        }
        .concours-chip-btn.active {
          background: rgba(124, 58, 237, 0.14);
          border-color: var(--violet);
          color: var(--violet);
        }
      `}</style>

      {/* Back Button */}
      {onBack && (
        <button
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            background: 'var(--bg-glass)',
            border: '1px solid var(--border)',
            borderRadius: '10px',
            color: 'var(--text-main)',
            padding: '0.5rem 1rem',
            cursor: 'pointer',
            marginBottom: '1.25rem',
            fontSize: '0.84rem',
            fontWeight: 600,
            fontFamily: 'inherit',
          }}
        >
          <ArrowLeft size={16} /> Retour au choix du générateur
        </button>
      )}

      {/* Header */}
      <header style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '13px',
                background: 'linear-gradient(135deg, #005086, var(--violet))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 6px 18px rgba(0, 80, 134, 0.25)',
              }}
            >
              <Sparkles size={22} color="#fff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '1.55rem', fontWeight: 800, letterSpacing: '-0.02em', margin: 0 }}>
                  Extracteur Concours IA Pro
                </h1>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    padding: '0.2rem 0.6rem',
                    borderRadius: 99,
                    background: 'rgba(16,185,129,0.14)',
                    color: 'var(--emerald)',
                    border: '1px solid rgba(16,185,129,0.3)',
                  }}
                >
                  Vision HD · Programme Marocain · Export Compact
                </span>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', margin: '0.2rem 0 0' }}>
                Extraction Multi-Pages Haute Fidélité → Corrigé Programme Bac Marocain → Mise en page COMPACT
              </p>
            </div>
          </div>
        </div>

        {/* Phase Indicator */}
        <div style={{ display: 'flex', marginTop: '1.25rem' }}>
          {[
            ['1', 'Analyse & Extraction HD'],
            ['2', 'Révision, Copilot & Aperçu Compact'],
            ['3', 'Publication'],
          ].map(([n, label], i) => (
            <div key={n} style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  padding: '0.55rem 0.9rem',
                  borderRadius: i === 0 ? '10px 0 0 10px' : i === 2 ? '0 10px 10px 0' : 0,
                  background:
                    phase === i + 1
                      ? 'linear-gradient(135deg, #005086, var(--violet))'
                      : phase > i + 1
                      ? 'rgba(16,185,129,0.18)'
                      : 'var(--bg-glass)',
                  border: '1px solid',
                  borderColor: phase === i + 1 ? 'var(--violet)' : phase > i + 1 ? 'var(--emerald)' : 'var(--border)',
                }}
              >
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: '0.82rem',
                    color: phase === i + 1 ? '#fff' : phase > i + 1 ? 'var(--emerald)' : 'var(--text-muted)',
                  }}
                >
                  {phase > i + 1 ? '✓' : n}
                </span>
                <span
                  style={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: phase === i + 1 ? '#fff' : 'var(--text-muted)',
                    display: isMobile ? 'none' : 'inline',
                  }}
                >
                  {label}
                </span>
              </div>
            </div>
          ))}
        </div>
      </header>

      {/* ═════════ PHASE 1: SETUP & EXTRACTION ═════════ */}
      {phase === 1 && (
        <div className="glass-panel animate-fade-in" style={{ padding: isMobile ? '1.2rem' : '1.75rem', borderRadius: 20 }}>
          {/* Draft Recovery */}
          {questions.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                padding: '0.9rem 1.15rem',
                borderRadius: 12,
                background: 'rgba(124,58,237,0.08)',
                border: '1px solid rgba(124,58,237,0.25)',
                marginBottom: '1.35rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span style={{ fontSize: '1.2rem' }}>💾</span>
                <div>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', color: 'var(--violet)' }}>
                    Brouillon de concours sauvegardé
                  </p>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {questions.length} QCM prêts pour révision{examName ? ` — "${examName}"` : ''}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setPhase(2)}
                  style={{
                    padding: '0.45rem 0.95rem',
                    borderRadius: 8,
                    background: 'linear-gradient(135deg,#7c3aed,#6366f1)',
                    border: 'none',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Reprendre →
                </button>
                <button
                  type="button"
                  onClick={clearDraft}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: 8,
                    background: 'rgba(239,68,68,0.1)',
                    border: '1px solid rgba(239,68,68,0.25)',
                    color: 'var(--danger)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Effacer
                </button>
              </div>
            </div>
          )}

          {/* Concours Target Presets */}
          <div style={{ marginBottom: '1.35rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              Préréglage rapide Concours Marocain (optionnel)
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {CONCOURS_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyConcoursPreset(preset)}
                  className={`concours-chip-btn ${activePresetId === preset.id ? 'active' : ''}`}
                >
                  <span>🎯</span>
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* AI Provider Toggle */}
          <div className="input-group" style={{ marginBottom: '1.25rem' }}>
            <label>Moteur d&apos;intelligence artificielle (Vision HD &amp; Raisonnement)</label>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)', gap: '0.6rem', marginTop: '0.25rem' }}>
              {[
                { id: 'gemini', icon: '✨', title: 'Google Gemini', sub: 'Vision PDF HD (Recommandé)', color: '#4285F4', bg: 'rgba(66,133,244,0.12)' },
                { id: 'openai', icon: '🟢', title: 'OpenAI Vision', sub: 'GPT-4o / o3-mini', color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
                { id: 'claude', icon: '🧠', title: 'Anthropic Claude', sub: 'Sonnet 3.5 / 3.7', color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
                { id: 'deepseek', icon: '🚀', title: 'DeepSeek R1/V3', sub: 'Raisonnement Économique', color: '#00BA7C', bg: 'rgba(0,186,124,0.12)' },
              ].map((p) => {
                const isSel = provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setProvider(p.id);
                      localStorage.setItem('aiImportProvider', p.id);
                    }}
                    style={{
                      padding: '0.65rem 0.8rem',
                      borderRadius: 11,
                      border: '1.5px solid',
                      borderColor: isSel ? p.color : 'var(--border)',
                      background: isSel ? p.bg : 'var(--bg-glass)',
                      color: isSel ? p.color : 'var(--text-main)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      transition: 'all 0.2s',
                    }}
                  >
                    <span style={{ fontSize: '1.15rem' }}>{p.icon}</span>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: 800 }}>{p.title}</div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{p.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Selector + API Key Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : '1.15fr 1fr',
              gap: '1rem',
              marginBottom: '1.25rem',
              padding: '0.95rem 1.1rem',
              borderRadius: 14,
              background: 'var(--bg-glass)',
              border: '1px solid var(--border)',
            }}
          >
            {provider === 'gemini' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Modèle Gemini (Actif &amp; Validé)
                  </label>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                    {[
                      { id: 'gemini-2.5-flash', label: '⚡ 2.5 Flash (Recommandé)' },
                      { id: 'gemini-2.5-pro', label: '🧠 2.5 Pro' },
                      { id: 'gemini-3-flash-preview', label: '✨ 3 Flash Preview' },
                      { id: 'gemini-2.5-flash-lite', label: '🚀 2.5 Flash-Lite' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setGeminiModel(m.id);
                          localStorage.setItem('geminiModel', m.id);
                        }}
                        className={`concours-chip-btn ${geminiModel === m.id ? 'active' : ''}`}
                        style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="input-control"
                    value={geminiModel}
                    onChange={(e) => {
                      setGeminiModel(e.target.value);
                      localStorage.setItem('geminiModel', e.target.value);
                    }}
                    style={{ fontFamily: 'monospace', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Key size={13} /> Clé API Gemini {geminiKey ? '(Client)' : '(Serveur Proxy si configuré)'}
                    </span>
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#4285F4', fontSize: '0.72rem', fontWeight: 700, textDecoration: 'none' }}
                    >
                      Créer clé ↗
                    </a>
                  </div>
                  <input
                    type="password"
                    placeholder="AIzaSy... (ou laisser vide si clé serveur active)"
                    className="input-control"
                    value={geminiKey}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setGeminiKey(val);
                      localStorage.setItem('geminiApiKey', val);
                      fetch('/api/config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ai_settings: { geminiApiKey: val } }),
                      }).catch(() => {});
                    }}
                    style={{ padding: '0.45rem 0.7rem', fontSize: '0.82rem' }}
                  />
                </div>
              </>
            )}

            {provider === 'openai' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>Modèle OpenAI</label>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                    {[
                      { id: 'gpt-4o', label: '🌟 GPT-4o Vision' },
                      { id: 'gpt-4o-mini', label: '⚡ GPT-4o mini' },
                      { id: 'o3-mini', label: '🧠 o3-mini' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setOpenaiModel(m.id);
                          localStorage.setItem('openaiModel', m.id);
                        }}
                        className={`concours-chip-btn ${openaiModel === m.id ? 'active' : ''}`}
                        style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="input-control"
                    value={openaiModel}
                    onChange={(e) => {
                      setOpenaiModel(e.target.value);
                      localStorage.setItem('openaiModel', e.target.value);
                    }}
                    style={{ fontFamily: 'monospace', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Clé API OpenAI
                  </label>
                  <input
                    type="password"
                    placeholder="sk-... (ou passerelle serveur)"
                    className="input-control"
                    value={openaiKey}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setOpenaiKey(val);
                      localStorage.setItem('openaiApiKey', val);
                    }}
                    style={{ padding: '0.45rem 0.7rem', fontSize: '0.82rem' }}
                  />
                </div>
              </>
            )}

            {provider === 'deepseek' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>Modèle DeepSeek</label>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                    {[
                      { id: 'deepseek-reasoner', label: '🧠 DeepSeek-R1' },
                      { id: 'deepseek-chat', label: '⚡ DeepSeek-V3' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setDeepseekModel(m.id);
                          localStorage.setItem('deepseekModel', m.id);
                        }}
                        className={`concours-chip-btn ${deepseekModel === m.id ? 'active' : ''}`}
                        style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="input-control"
                    value={deepseekModel}
                    onChange={(e) => {
                      setDeepseekModel(e.target.value);
                      localStorage.setItem('deepseekModel', e.target.value);
                    }}
                    style={{ fontFamily: 'monospace', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Clé API DeepSeek
                  </label>
                  <input
                    type="password"
                    placeholder="sk-... (ou passerelle serveur)"
                    className="input-control"
                    value={deepseekKey}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setDeepseekKey(val);
                      localStorage.setItem('deepseekApiKey', val);
                    }}
                    style={{ padding: '0.45rem 0.7rem', fontSize: '0.82rem' }}
                  />
                </div>
              </>
            )}

            {provider === 'claude' && (
              <>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>Modèle Claude</label>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                    {[
                      { id: 'claude-3-5-sonnet-20241022', label: 'Sonnet 3.5' },
                      { id: 'claude-3-7-sonnet-20250219', label: 'Sonnet 3.7' },
                      { id: 'claude-3-5-haiku-20241022', label: 'Haiku 3.5' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setClaudeModel(m.id);
                          localStorage.setItem('claudeModel', m.id);
                        }}
                        className={`concours-chip-btn ${claudeModel === m.id ? 'active' : ''}`}
                        style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="input-control"
                    value={claudeModel}
                    onChange={(e) => {
                      setClaudeModel(e.target.value);
                      localStorage.setItem('claudeModel', e.target.value);
                    }}
                    style={{ fontFamily: 'monospace', fontSize: '0.8rem', padding: '0.4rem 0.65rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, display: 'block', marginBottom: '0.35rem' }}>
                    Clé API Anthropic
                  </label>
                  <input
                    type="password"
                    placeholder="sk-ant-... (configuré dans Paramètres)"
                    className="input-control"
                    value={apiKey}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setApiKey(val);
                      localStorage.setItem('claudeApiKey', val);
                    }}
                    style={{ padding: '0.45rem 0.7rem', fontSize: '0.82rem' }}
                  />
                </div>
              </>
            )}
          </div>

          {/* PDF Upload */}
          <div className="input-group" style={{ marginBottom: '1.25rem' }}>
            <label>Fichier PDF (Sujet de concours / QCM avec ou sans corrigé)</label>
            <label className="upload-zone" style={{ cursor: 'pointer', minHeight: 135 }} onClick={() => fileRef.current?.click()}>
              <input ref={fileRef} type="file" accept=".pdf" onChange={handlePdfSelect} style={{ display: 'none' }} />
              {!pdfFile ? (
                <>
                  <UploadCloud size={34} style={{ marginBottom: '0.6rem', color: 'var(--violet)' }} />
                  <p style={{ fontWeight: 700, margin: 0 }}>Cliquez pour choisir un PDF de concours</p>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    Extraction par lots de pages · Lecture Vision HD des racines, fractions &amp; figures géométriques
                  </p>
                </>
              ) : (
                <div style={{ color: 'var(--emerald)' }}>
                  <CheckCircle2 size={32} style={{ margin: '0 auto 0.4rem' }} />
                  <p style={{ fontWeight: 800, margin: 0 }}>{pdfName}</p>
                  {totalPages && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      {totalPages} page(s) détectée(s) — Découpage intelligent automatique prêt
                    </p>
                  )}
                </div>
              )}
            </label>
          </div>

          {/* Mode + Page Range */}
          {totalPages && (
            <div style={{ marginBottom: '1.25rem', padding: '1rem', borderRadius: 14, background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', gap: '0.65rem', marginBottom: '0.9rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setMode('simple')}
                  className={`concours-chip-btn ${mode === 'simple' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center', padding: '0.6rem 0.9rem' }}
                >
                  <span>🧠</span> Mode Simple (L&apos;IA résout selon le Programme Marocain)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('with_correction')}
                  className={`concours-chip-btn ${mode === 'with_correction' ? 'active' : ''}`}
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    padding: '0.6rem 0.9rem',
                    borderColor: mode === 'with_correction' ? 'var(--emerald)' : undefined,
                    color: mode === 'with_correction' ? 'var(--emerald)' : undefined,
                    background: mode === 'with_correction' ? 'rgba(16,185,129,0.12)' : undefined,
                  }}
                >
                  <span>🎯</span> Grille / Corrigé Inclus (Dans le même PDF)
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : mode === 'with_correction' ? 'repeat(4, 1fr)' : 'repeat(2, 1fr)', gap: '0.75rem' }}>
                <div className="input-group" style={{ margin: 0 }}>
                  <label>Pages questions (Début)</label>
                  <input type="number" className="input-control" min={1} max={totalPages} value={pageFrom} onChange={(e) => setPageFrom(+e.target.value)} />
                </div>
                <div className="input-group" style={{ margin: 0 }}>
                  <label>Pages questions (Fin)</label>
                  <input type="number" className="input-control" min={1} max={totalPages} value={pageTo} onChange={(e) => setPageTo(+e.target.value)} />
                </div>
                {mode === 'with_correction' && (
                  <>
                    <div className="input-group" style={{ margin: 0 }}>
                      <label style={{ color: 'var(--emerald)', fontWeight: 700 }}>Pages corrigé (Début)</label>
                      <input type="number" className="input-control" min={1} max={totalPages} value={correctionPageFrom} onChange={(e) => setCorrectionPageFrom(+e.target.value)} />
                    </div>
                    <div className="input-group" style={{ margin: 0 }}>
                      <label style={{ color: 'var(--emerald)', fontWeight: 700 }}>Pages corrigé (Fin)</label>
                      <input type="number" className="input-control" min={1} max={totalPages} value={correctionPageTo} onChange={(e) => setCorrectionPageTo(+e.target.value)} />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Concours Metadata Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '0.85rem', marginBottom: '1rem' }}>
            <div className="input-group" style={{ margin: 0 }}>
              <label>École / Catégorie</label>
              <select className="input-control" value={school} onChange={(e) => setSchool(e.target.value)}>
                {Array.from(new Set([...schools, ...CONCOURS_PRESETS.map((p) => p.school)])).map((s) => (
                  <option key={s} value={s}>
                    {getLevelDisplayName(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Programme Marocain (Filière cible)</label>
              <select className="input-control" value={targetLevel} onChange={(e) => setTargetLevel(e.target.value)}>
                <option value="2bac_pc_svt">2ème Bac Sciences Expérimentales (PC/SVT)</option>
                <option value="2bac_sm">2ème Bac Sciences Mathématiques (A/B)</option>
                <option value="1bac_sm">1ère Bac Sciences Mathématiques</option>
                <option value="1bac_sci">1ère Bac Sciences Expérimentales</option>
                <option value="common_core_sci">Tronc Commun Scientifique</option>
              </select>
            </div>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Année</label>
              <input type="text" className="input-control" placeholder="Ex: 2025" value={year} onChange={(e) => setYear(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr 0.8fr 0.9fr', gap: '0.85rem', marginBottom: '1.25rem' }}>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Titre du concours (affiché aux candidats)</label>
              <input
                type="text"
                className="input-control"
                placeholder="Ex: Concours Médecine & Pharmacie 2025 — Maths"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
              />
            </div>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Barème</label>
              <select className="input-control" value={scoringRule} onChange={(e) => setScoringRule(e.target.value)}>
                <option value="+1 / -0,25 / 0">+1 / -0,25 / 0 (Standard)</option>
                <option value="+1 / 0 (Sans pénalité)">+1 / 0 (Sans pénalité)</option>
                <option value="+3 / -1 / 0">+3 / -1 / 0 (TAFEM / ENCG)</option>
                <option value="Barème concours">Barème concours</option>
              </select>
            </div>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Durée</label>
              <input type="text" className="input-control" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="1h30" />
            </div>
            <div className="input-group" style={{ margin: 0 }}>
              <label>Calculatrice &amp; Accès</label>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setCalculatorAllowed((v) => !v)}
                  className="input-control"
                  style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.76rem', textAlign: 'center', padding: '0.45rem 0.5rem' }}
                  title="Basculer calculatrice autorisée / interdite"
                >
                  {calculatorAllowed ? '🖩 Autorisée' : '🚫 Sans calc.'}
                </button>
                <select className="input-control" value={tier} onChange={(e) => setTier(e.target.value)} style={{ padding: '0.45rem 0.4rem', fontSize: '0.78rem' }}>
                  <option value="freemium">Gratuit</option>
                  <option value="premium">Premium</option>
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
                padding: '1rem 1.25rem',
                borderRadius: 12,
                background: 'rgba(239,68,68,0.08)',
                border: '1px solid rgba(239,68,68,0.25)',
                marginBottom: '1.25rem',
                color: 'var(--danger)',
                fontSize: '0.84rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
              {detectedModels.length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {detectedModels.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setGeminiModel(m);
                        localStorage.setItem('geminiModel', m);
                      }}
                      className={`concours-chip-btn ${geminiModel === m ? 'active' : ''}`}
                      style={{ padding: '0.22rem 0.55rem', fontSize: '0.72rem' }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'stretch' }}>
              <button
                className="btn"
                disabled
                style={{
                  flex: 1,
                  padding: '1rem',
                  fontSize: '0.95rem',
                  justifyContent: 'center',
                  background: 'linear-gradient(135deg, #005086, var(--violet))',
                  opacity: 0.9,
                }}
              >
                <Loader2 size={19} style={{ animation: 'spin 1s linear infinite' }} /> {progress || 'Extraction en cours...'}
              </button>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  clearInterval(timerRef.current);
                  setLoading(false);
                  setProgress('');
                  setError('Analyse annulée.');
                }}
                style={{
                  padding: '0 1rem',
                  borderRadius: 12,
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: 'var(--danger)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                }}
              >
                <StopCircle size={18} /> Arrêter
              </button>
            </div>
          ) : (
            <button
              className="btn"
              onClick={handleAnalyze}
              disabled={!pdfFile}
              style={{
                width: '100%',
                padding: '1rem',
                fontSize: '0.98rem',
                fontWeight: 800,
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #005086, var(--violet))',
                boxShadow: '0 8px 24px rgba(124,58,237,0.3)',
              }}
            >
              <Sparkles size={19} /> Lancer l&apos;Extraction Concours HD ✨
            </button>
          )}
        </div>
      )}

      {/* ═════════ PHASE 2: INTERACTIVE REVIEW, MOROCCAN AUDIT & COMPACT PREVIEW ═════════ */}
      {phase === 2 && (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Audit & Moroccan Curriculum Summary Panel */}
          <div
            className="glass-panel"
            style={{
              padding: '1rem 1.25rem',
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.35rem 0.75rem',
                    borderRadius: 99,
                    background: auditReport.score >= 85 ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
                    color: auditReport.score >= 85 ? 'var(--emerald)' : '#d97706',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                  }}
                >
                  <ShieldCheck size={15} /> Conformité Maroc : {auditReport.score}%
                </span>
                <span style={{ fontWeight: 800, fontSize: '1.05rem' }}>{questions.length} QCM extraits</span>
                {auditReport.issues.length > 0 && (
                  <span style={{ fontSize: '0.76rem', color: '#d97706', fontWeight: 700 }}>
                    ⚠️ {auditReport.issues.length} point(s) à vérifier
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" onClick={handleLocalRepair} className="concours-chip-btn">
                  <Wand2 size={14} /> Réparer LaTeX &amp; Options
                </button>
                {batchSolving ? (
                  <button
                    type="button"
                    onClick={() => {
                      batchAbortRef.current = true;
                    }}
                    className="concours-chip-btn"
                    style={{ color: 'var(--danger)', borderColor: 'rgba(239,68,68,0.3)' }}
                  >
                    <StopCircle size={14} /> Stopper l&apos;optimisation
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleBatchMoroccanSolve}
                    className="concours-chip-btn active"
                  >
                    <BookOpen size={14} /> Optimiser Solutions (Programme Marocain)
                  </button>
                )}
                <button type="button" onClick={addEmptyQuestion} className="concours-chip-btn">
                  <Plus size={14} /> Ajouter QCM
                </button>
                <button type="button" onClick={() => setPhase(1)} className="concours-chip-btn">
                  ← Étape 1
                </button>
              </div>
            </div>

            {/* Chapter Distribution Pills */}
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Chapitres détectés :</span>
              {Object.entries(auditReport.chaptersCount).map(([chap, count]) => (
                <span
                  key={chap}
                  style={{
                    fontSize: '0.71rem',
                    fontWeight: 700,
                    padding: '0.18rem 0.55rem',
                    borderRadius: 6,
                    background: 'var(--bg-glass)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-main)',
                  }}
                >
                  {chap} ({count})
                </span>
              ))}
            </div>

            {copilotSuccessMsg && (
              <div
                style={{
                  padding: '0.55rem 0.9rem',
                  borderRadius: 10,
                  background: 'rgba(16,185,129,0.12)',
                  border: '1px solid rgba(16,185,129,0.3)',
                  color: 'var(--emerald)',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                }}
              >
                {copilotSuccessMsg}
              </div>
            )}
            {error && (
              <div
                style={{
                  padding: '0.55rem 0.9rem',
                  borderRadius: 10,
                  background: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.25)',
                  color: 'var(--danger)',
                  fontSize: '0.82rem',
                }}
              >
                {error}
              </div>
            )}
          </div>

          {/* View Mode Switcher */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch', maxWidth: '100%', scrollbarWidth: 'none', paddingBottom: '2px' }}>
              <button
                type="button"
                onClick={() => setReviewTab('cards')}
                className={`concours-chip-btn ${reviewTab === 'cards' ? 'active' : ''}`}
                style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: isMobile ? '36px' : undefined }}
              >
                <LayoutGrid size={15} /> Cartes KaTeX + Copilot
              </button>
              <button
                type="button"
                onClick={() => setReviewTab('preview')}
                className={`concours-chip-btn ${reviewTab === 'preview' ? 'active' : ''}`}
                style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: isMobile ? '36px' : undefined }}
              >
                <Eye size={15} /> Aperçu COMPACT A4
              </button>
              <button
                type="button"
                onClick={() => setReviewTab('table')}
                className={`concours-chip-btn ${reviewTab === 'table' ? 'active' : ''}`}
                style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: isMobile ? '36px' : undefined }}
              >
                <List size={15} /> {isMobile ? 'Édition Rapide' : 'Tableau Rapide'}
              </button>
            </div>

            {/* Template Preset Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}>Modèle PDF :</span>
              <select
                className="input-control"
                value={pdfTemplateStyle}
                onChange={(e) => setPdfTemplateStyle(e.target.value)}
                style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.78rem', fontWeight: 700 }}
              >
                <option value="concours_compact">⚡ Concours Compact Pro</option>
                <option value="compact_eco">📄 Compact Éco (1 Colonne)</option>
                <option value="super_eco">🗜️ Super Éco Ultra-Dense</option>
                <option value="classic_latex">📐 Classique LaTeX</option>
              </select>
              {pdfTemplateStyle === 'concours_compact' && (
                <button
                  type="button"
                  onClick={() => setCompactColumns((c) => (c === 2 ? 1 : 2))}
                  className="concours-chip-btn"
                  title="Basculer entre 2 colonnes (haute densité) et 1 colonne"
                >
                  <Columns size={14} /> {compactColumns === 2 ? '2 Colonnes' : '1 Colonne'}
                </button>
              )}
            </div>
          </div>

          {/* ── TAB 1: INTERACTIVE KATEX CARDS + COPILOT ── */}
          {reviewTab === 'cards' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              {questions.map((q, idx) => {
                const isEditing = editingCardId === q.id;
                const isRtl = hasAr(`${q.question} ${q.context} ${q.astuce}`);
                const isBusy = copilotLoadingId === q.id;

                return (
                  <div
                    key={q.id}
                    className="glass-panel"
                    style={{
                      padding: '1rem 1.15rem',
                      borderRadius: 16,
                      border: isEditing ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                    }}
                  >
                    {/* Card Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            background: 'linear-gradient(135deg, #005086, var(--violet))',
                            color: '#fff',
                            fontWeight: 900,
                            fontSize: '0.8rem',
                            padding: '0.25rem 0.6rem',
                            borderRadius: 8,
                          }}
                        >
                          Q{q.question_number || idx + 1}
                        </span>
                        <input
                          value={q.chapter_label || q.subject || ''}
                          onChange={(e) => updateQuestion(idx, 'chapter_label', e.target.value)}
                          placeholder="Chapitre Programme Marocain"
                          style={{
                            background: 'var(--bg-glass)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: '0.22rem 0.55rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: 'var(--text-main)',
                            minWidth: isMobile ? 0 : 165,
                            flex: isMobile ? '1 1 160px' : '0 1 auto',
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          {['A', 'B', 'C', 'D', 'E'].slice(0, Math.max(4, q.options?.length || 4)).map((letter) => {
                            const isAns = q.correct_answer === letter;
                            return (
                              <button
                                key={letter}
                                type="button"
                                onClick={() => updateQuestion(idx, 'correct_answer', letter)}
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: 7,
                                  border: '1px solid',
                                  borderColor: isAns ? 'var(--emerald)' : 'var(--border)',
                                  background: isAns ? 'var(--emerald)' : 'var(--bg-glass)',
                                  color: isAns ? '#fff' : 'var(--text-muted)',
                                  fontWeight: 800,
                                  fontSize: '0.74rem',
                                  cursor: 'pointer',
                                }}
                              >
                                {letter}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Copilot + Edit Actions */}
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCopilot(idx, 'moroccan_solve')}
                          className="concours-chip-btn"
                          style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                          title="Résoudre selon le Programme Bac Marocain"
                        >
                          {isBusy ? <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} /> : '🇲🇦'} Corrigé Maroc
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCopilot(idx, 'variant')}
                          className="concours-chip-btn"
                          style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                        >
                          <Sparkles size={12} /> Variante
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCopilot(idx, 'harder')}
                          className="concours-chip-btn"
                          style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                          title="Rendre plus sélective"
                        >
                          <TrendingUp size={12} />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCopilot(idx, 'easier')}
                          className="concours-chip-btn"
                          style={{ padding: '0.26rem 0.55rem', fontSize: '0.71rem' }}
                          title="Rendre plus accessible"
                        >
                          <TrendingDown size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCardId(isEditing ? null : q.id)}
                          className={`concours-chip-btn ${isEditing ? 'active' : ''}`}
                          style={{ padding: '0.26rem 0.6rem', fontSize: '0.72rem' }}
                        >
                          {isEditing ? <Eye size={13} /> : <Edit3 size={13} />} {isEditing ? 'Aperçu' : 'Modifier'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteQuestion(idx)}
                          style={{
                            background: 'rgba(239,68,68,0.1)',
                            border: '1px solid rgba(239,68,68,0.2)',
                            color: 'var(--danger)',
                            borderRadius: 7,
                            padding: '0.3rem 0.45rem',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Question Body (Edit vs Live KaTeX Preview) */}
                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                        <div>
                          <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Contexte commun (optionnel)</label>
                          <textarea
                            rows={2}
                            className={`input-control ${isRtl ? 'concours-rtl-text' : ''}`}
                            value={q.context || ''}
                            onChange={(e) => updateQuestion(idx, 'context', e.target.value)}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Énoncé (LaTeX $...$)</label>
                          <textarea
                            rows={3}
                            className={`input-control ${isRtl ? 'concours-rtl-text' : ''}`}
                            value={q.question || ''}
                            onChange={(e) => updateQuestion(idx, 'question', e.target.value)}
                          />
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.5rem' }}>
                          {(q.options || []).map((opt, oi) => (
                            <input
                              key={oi}
                              className={`input-control ${isRtl ? 'concours-rtl-text' : ''}`}
                              value={opt}
                              onChange={(e) => {
                                const next = [...q.options];
                                next[oi] = e.target.value;
                                updateQuestion(idx, 'options', next);
                              }}
                            />
                          ))}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr', gap: '0.6rem' }}>
                          <div>
                            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0284c7' }}>Méthode Officielle Programme Marocain</label>
                            <textarea
                              rows={4}
                              className={`input-control ${isRtl ? 'concours-rtl-text' : ''}`}
                              value={q.astuce || ''}
                              onChange={(e) => updateQuestion(idx, 'astuce', e.target.value)}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--violet)' }}>⚡ Astuce Concours (&lt; 20s)</label>
                            <textarea
                              rows={4}
                              className={`input-control ${isRtl ? 'concours-rtl-text' : ''}`}
                              value={q.trick || ''}
                              onChange={(e) => updateQuestion(idx, 'trick', e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className={isRtl ? 'concours-rtl-text' : ''}>
                        {q.context && (
                          <div
                            style={{
                              padding: '0.45rem 0.7rem',
                              borderRadius: 8,
                              background: 'var(--bg-glass)',
                              borderLeft: isRtl ? 'none' : '3px solid #64748b',
                              borderRight: isRtl ? '3px solid #64748b' : 'none',
                              fontSize: '0.84rem',
                              marginBottom: '0.5rem',
                            }}
                          >
                            {renderWithMath(q.context)}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                          <div style={{ flex: 1, minWidth: isMobile ? 0 : 240, width: isMobile ? '100%' : 'auto', fontSize: '0.94rem', fontWeight: 600, lineHeight: 1.5, marginBottom: '0.55rem', overflowWrap: 'break-word' }}>
                            {renderWithMath(q.question || '')}
                          </div>
                          {q.image && (
                            <div style={{ position: 'relative', border: '1px solid var(--border)', borderRadius: 10, padding: 4, background: '#fff', maxWidth: 180 }}>
                              <img src={q.image} alt="Figure extraite" style={{ maxHeight: 110, maxWidth: '100%', display: 'block', objectFit: 'contain' }} />
                              <button
                                type="button"
                                onClick={() => updateQuestion(idx, 'image', '')}
                                style={{
                                  position: 'absolute',
                                  top: 2,
                                  right: 2,
                                  background: 'rgba(239,68,68,0.88)',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: 6,
                                  fontSize: '0.65rem',
                                  padding: '1px 5px',
                                  cursor: 'pointer',
                                }}
                              >
                                <ImageIcon size={10} /> ✕
                              </button>
                            </div>
                          )}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '0.45rem', marginBottom: '0.65rem' }}>
                          {(q.options || []).map((opt, oi) => {
                            const letter = ['A', 'B', 'C', 'D', 'E'][oi] || String(oi + 1);
                            const isAns = q.correct_answer === letter;
                            return (
                              <div
                                key={oi}
                                style={{
                                  padding: '0.4rem 0.65rem',
                                  borderRadius: 9,
                                  border: '1px solid',
                                  borderColor: isAns ? 'var(--emerald)' : 'var(--border)',
                                  background: isAns ? 'rgba(16,185,129,0.1)' : 'var(--bg-glass)',
                                  fontSize: '0.86rem',
                                  fontWeight: isAns ? 700 : 500,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.45rem',
                                }}
                              >
                                {renderWithMath(opt)}
                              </div>
                            );
                          })}
                        </div>

                        {(q.astuce || q.trick) && (
                          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : q.trick ? '1.35fr 1fr' : '1fr', gap: '0.6rem' }}>
                            {q.astuce && (
                              <div
                                style={{
                                  padding: '0.55rem 0.75rem',
                                  borderRadius: 10,
                                  background: 'rgba(2,132,199,0.06)',
                                  borderLeft: isRtl ? 'none' : '3px solid #0284c7',
                                  borderRight: isRtl ? '3px solid #0284c7' : 'none',
                                  fontSize: '0.82rem',
                                  lineHeight: 1.5,
                                }}
                              >
                                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#0284c7', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
                                  🇲🇦 Méthode Officielle Programme Marocain
                                </div>
                                {renderWithMath(q.astuce)}
                              </div>
                            )}
                            {q.trick && (
                              <div
                                style={{
                                  padding: '0.55rem 0.75rem',
                                  borderRadius: 10,
                                  background: 'rgba(124,58,237,0.06)',
                                  borderLeft: isRtl ? 'none' : '3px solid var(--violet)',
                                  borderRight: isRtl ? '3px solid var(--violet)' : 'none',
                                  fontSize: '0.82rem',
                                  lineHeight: 1.5,
                                }}
                              >
                                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--violet)', marginBottom: '0.25rem', textTransform: 'uppercase' }}>
                                  ⚡ Astuce Concours (&lt; 20s)
                                </div>
                                {renderWithMath(q.trick)}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── TAB 2: LIVE COMPACT A4 DOCUMENT PREVIEW ── */}
          {reviewTab === 'preview' && (
            <div className="glass-panel" style={{ padding: '1rem', borderRadius: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <button
                    type="button"
                    onClick={() => setPreviewDocKind('subject')}
                    className={`concours-chip-btn ${previewDocKind === 'subject' ? 'active' : ''}`}
                  >
                    📄 Sujet COMPACT
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDocKind('correction')}
                    className={`concours-chip-btn ${previewDocKind === 'correction' ? 'active' : ''}`}
                  >
                    ✅ Corrigé COMPACT + Grille Express
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="button" onClick={handleSubjectPDF} className="concours-chip-btn">
                    <Printer size={14} /> Imprimer Sujet
                  </button>
                  <button type="button" onClick={handleCorrectionPDF} className="concours-chip-btn active">
                    <Printer size={14} /> Imprimer Corrigé
                  </button>
                </div>
              </div>
              <iframe
                title="Aperçu Concours Compact"
                srcDoc={previewHtml}
                style={{
                  width: '100%',
                  height: isMobile ? '62dvh' : '72vh',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  background: '#ffffff',
                }}
              />
            </div>
          )}

          {/* ── TAB 3: QUICK TABLE VIEW (DESKTOP) / STACKED CARDS (MOBILE) ── */}
          {reviewTab === 'table' && (
            isMobile ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="glass-panel"
                    style={{ padding: '0.85rem', borderRadius: 14, border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)' }}>N°</span>
                        <input
                          type="number"
                          min={1}
                          value={q.question_number}
                          onChange={(e) => updateQuestion(idx, 'question_number', +e.target.value)}
                          style={{ width: 52, background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 7, padding: '0.28rem', textAlign: 'center', fontWeight: 800, color: 'var(--violet)' }}
                        />
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', marginLeft: '0.25rem' }}>Rép :</span>
                        <select
                          value={q.correct_answer}
                          onChange={(e) => updateQuestion(idx, 'correct_answer', e.target.value)}
                          style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid var(--emerald)', borderRadius: 7, padding: '0.28rem 0.5rem', color: 'var(--emerald)', fontWeight: 900 }}
                        >
                          {['A', 'B', 'C', 'D', 'E'].map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(idx)}
                        style={{ background: 'rgba(239,68,68,0.1)', border: 'none', color: 'var(--danger)', borderRadius: 8, padding: '0.42rem 0.55rem', cursor: 'pointer' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <input
                      value={q.chapter_label || q.subject || ''}
                      onChange={(e) => updateQuestion(idx, 'chapter_label', e.target.value)}
                      placeholder="Chapitre"
                      className="input-control"
                      style={{ fontSize: '0.78rem', padding: '0.42rem 0.6rem' }}
                    />
                    <textarea
                      rows={2}
                      value={q.question}
                      onChange={(e) => updateQuestion(idx, 'question', e.target.value)}
                      placeholder="Énoncé de la question"
                      className="input-control"
                      style={{ fontSize: '0.8rem', padding: '0.45rem 0.6rem', fontFamily: 'inherit' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                      {(q.options || []).map((opt, oi) => (
                        <input
                          key={oi}
                          value={opt}
                          onChange={(e) => {
                            const next = [...q.options];
                            next[oi] = e.target.value;
                            updateQuestion(idx, 'options', next);
                          }}
                          className="input-control"
                          style={{ fontSize: '0.76rem', padding: '0.35rem 0.55rem' }}
                        />
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={q.astuce}
                      onChange={(e) => updateQuestion(idx, 'astuce', e.target.value)}
                      placeholder="Méthode officielle Maroc"
                      className="input-control"
                      style={{ fontSize: '0.76rem', padding: '0.4rem 0.55rem', fontFamily: 'inherit' }}
                    />
                    <textarea
                      rows={1}
                      value={q.trick || ''}
                      onChange={(e) => updateQuestion(idx, 'trick', e.target.value)}
                      placeholder="Astuce Concours"
                      className="input-control"
                      style={{ fontSize: '0.76rem', padding: '0.4rem 0.55rem', fontFamily: 'inherit' }}
                    />
                  </div>
                ))}
              </div>
            ) : (
            <div style={{ borderRadius: 16, border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--bg-card)' }}>
              <div style={{ overflowX: 'auto', maxHeight: '62vh', overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--bg-card)' }}>
                    <tr style={{ borderBottom: '2px solid var(--border)' }}>
                      {['N°', 'Chapitre', 'Question', 'Options (A→D)', 'Rép.', 'Solution Maroc', 'Trick ⚡', ''].map((h, i) => (
                        <th key={i} style={{ padding: '0.75rem 0.65rem', textAlign: 'left', fontWeight: 700, fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {questions.map((q, idx) => (
                      <tr key={q.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.45rem', minWidth: 50 }}>
                          <input
                            type="number"
                            min={1}
                            value={q.question_number}
                            onChange={(e) => updateQuestion(idx, 'question_number', +e.target.value)}
                            style={{ width: 46, background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.25rem', textAlign: 'center', fontWeight: 800, color: 'var(--violet)' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem' }}>
                          <input
                            value={q.chapter_label || q.subject || ''}
                            onChange={(e) => updateQuestion(idx, 'chapter_label', e.target.value)}
                            style={{ minWidth: 110, width: '100%', background: 'var(--bg-glass)', border: '1px solid transparent', borderRadius: 6, padding: '0.28rem 0.45rem', color: 'var(--text-main)', fontSize: '0.76rem' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem', minWidth: 210 }}>
                          <textarea
                            rows={2}
                            value={q.question}
                            onChange={(e) => updateQuestion(idx, 'question', e.target.value)}
                            style={{ width: '100%', background: 'var(--bg-glass)', border: '1px solid transparent', borderRadius: 6, padding: '0.28rem 0.45rem', color: 'var(--text-main)', fontSize: '0.76rem', fontFamily: 'inherit' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem', minWidth: 190 }}>
                          {(q.options || []).map((opt, oi) => (
                            <input
                              key={oi}
                              value={opt}
                              onChange={(e) => {
                                const next = [...q.options];
                                next[oi] = e.target.value;
                                updateQuestion(idx, 'options', next);
                              }}
                              style={{ display: 'block', width: '100%', marginBottom: 2, background: 'var(--bg-glass)', border: '1px solid transparent', borderRadius: 5, padding: '0.2rem 0.4rem', color: 'var(--text-main)', fontSize: '0.74rem' }}
                            />
                          ))}
                        </td>
                        <td style={{ padding: '0.45rem', textAlign: 'center' }}>
                          <select
                            value={q.correct_answer}
                            onChange={(e) => updateQuestion(idx, 'correct_answer', e.target.value)}
                            style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid var(--emerald)', borderRadius: 7, padding: '0.25rem 0.4rem', color: 'var(--emerald)', fontWeight: 900 }}
                          >
                            {['A', 'B', 'C', 'D', 'E'].map((l) => (
                              <option key={l}>{l}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '0.45rem', minWidth: 185 }}>
                          <textarea
                            rows={2}
                            value={q.astuce}
                            onChange={(e) => updateQuestion(idx, 'astuce', e.target.value)}
                            style={{ width: '100%', background: 'var(--bg-glass)', border: '1px solid transparent', borderRadius: 6, padding: '0.28rem 0.45rem', color: 'var(--text-main)', fontSize: '0.74rem', fontFamily: 'inherit' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem', minWidth: 155 }}>
                          <textarea
                            rows={2}
                            value={q.trick || ''}
                            onChange={(e) => updateQuestion(idx, 'trick', e.target.value)}
                            style={{ width: '100%', background: 'var(--bg-glass)', border: '1px solid transparent', borderRadius: 6, padding: '0.28rem 0.45rem', color: 'var(--text-main)', fontSize: '0.74rem', fontFamily: 'inherit' }}
                          />
                        </td>
                        <td style={{ padding: '0.45rem' }}>
                          <button
                            type="button"
                            onClick={() => deleteQuestion(idx)}
                            style={{ background: 'rgba(239,68,68,0.1)', border: 'none', color: 'var(--danger)', borderRadius: 7, padding: '0.38rem', cursor: 'pointer' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )
          )}

          {/* Publish & Export Footer Bar */}
          <div className="glass-panel" style={{ padding: isMobile ? '0.9rem' : '1rem 1.25rem', borderRadius: 16, display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ flex: isMobile ? '1 1 100%' : 2, minWidth: 0 }}>
              <input
                type="text"
                className="input-control"
                placeholder="Titre du concours (ex: Concours Médecine Fès 2025)"
                value={examName}
                onChange={(e) => {
                  setExamName(e.target.value);
                  setError('');
                }}
                style={{ fontSize: '0.92rem', fontWeight: 700 }}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleSubjectPDF}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.7rem 0.95rem',
                  borderRadius: 10,
                  background: 'rgba(30,86,219,0.12)',
                  border: '1px solid rgba(30,86,219,0.3)',
                  color: '#1d4ed8',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <FileText size={15} /> Sujet COMPACT
              </button>
              <button
                type="button"
                onClick={handleCorrectionPDF}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.7rem 0.95rem',
                  borderRadius: 10,
                  background: 'rgba(124,58,237,0.12)',
                  border: '1px solid rgba(124,58,237,0.3)',
                  color: 'var(--violet)',
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                <FileText size={15} /> Corrigé COMPACT
              </button>
            </div>
            <button
              type="button"
              className="btn"
              onClick={handlePublish}
              style={{
                flex: 1,
                minWidth: 180,
                padding: '0.85rem 1.35rem',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, var(--emerald), #10b981)',
                boxShadow: '0 8px 24px rgba(16,185,129,0.3)',
                fontSize: '0.92rem',
                fontWeight: 800,
              }}
            >
              <Send size={17} /> Valider et Publier 🚀
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
