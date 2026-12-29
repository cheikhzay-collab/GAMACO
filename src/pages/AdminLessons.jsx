import { useState, useEffect, useMemo } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  getAllLessons, getLessonById, addLesson, toggleLessonStatus, deleteLesson, updateLesson, archiveLesson
} from '../services/lessonService';
import { getPublicHomeData } from '../services/homeShowcaseService';
import { queryCache } from '../services/queryCache';
import { getAllClasses } from '../services/classService';
import {
  BookOpen, Search, Trash2, Eye, Edit,
  CheckCircle, XCircle, Library, PlusCircle, AlertCircle, Languages,
  Edit3, X, Layers,
  HelpCircle, Loader2, Calendar, ArrowUpDown,
  LayoutGrid, List, User, ChevronRight, ChevronDown, ChevronLeft, RotateCcw,
  Download, FileCode, Printer, Archive, ArchiveRestore,
  MoreVertical, Copy, Globe
} from 'lucide-react';
import TranslateModal from '../components/TranslateModal';
import LessonBulkEditModal from '../components/LessonBulkEditModal';
import useIsMobile from '../hooks/useIsMobile';
import { renderWithMath } from '../utils/mathRenderer';
import { normalizeLevel, buildPdfDocumentTitle } from '../utils/levelHelpers';
import { openLessonPrintWindow } from '../utils/generateLessonPDF';
import { openExerciceSynthesePrintWindow } from '../utils/generateExerciceSynthesePDF';
import { openOlympiadesPrintWindow } from '../utils/generateOlympiadesPDF';
import { openEbookTemplatePrintWindow } from '../utils/generateEbookTemplatePDF';
import { openDevoirPrimePrintWindow } from '../utils/generateDevoirPrimePDF';

const getLevelLabel = (rawLevel) => {
  const level = normalizeLevel(rawLevel);
  switch (level) {
    case 'common_core_sci':
      return 'Tronc Commun Scientifique';
    case 'common_core_arts':
      return 'Tronc Commun Lettres';
    case '1bac_sci':
      return '1ère Bac Sciences Expérimentales';
    case '1bac_sm':
      return '1ère Bac Sciences Mathématiques';
    case '1bac_arts':
      return '1ère Bac Lettres';
    case '2bac_sm':
      return '2ème Bac Sciences Mathématiques';
    case '2bac_pc_svt':
      return '2ème Bac Sciences Expérimentales (PC/SVT)';
    case '2bac_arts':
      return '2ème Bac Lettres';
    default:
      return level || 'Non spécifié';
  }
};

const LEVEL_ORDER = [
  'common_core_sci',
  'common_core_arts',
  '1bac_sci',
  '1bac_sm',
  '1bac_arts',
  '2bac_pc_svt',
  '2bac_sm',
  '2bac_arts',
];

const getLevelShortLabel = (rawLevel) => {
  const level = normalizeLevel(rawLevel);
  switch (level) {
    case 'common_core_sci': return 'TC Scientifique';
    case 'common_core_arts': return 'TC Lettres';
    case '1bac_sci': return '1ère Bac Sci.';
    case '1bac_sm': return '1ère Bac SM';
    case '1bac_arts': return '1ère Bac Lettres';
    case '2bac_pc_svt': return '2ème Bac PC/SVT';
    case '2bac_sm': return '2ème Bac SM';
    case '2bac_arts': return '2ème Bac Lettres';
    default: return level || 'Autre';
  }
};

const DOC_TYPE_PILLS = [
  { id: 'course', label: 'Cours', color: '#4f46e5' },
  { id: 'exercises', label: 'Séries', color: '#d97706' },
  { id: 'homework', label: 'Devoirs', color: '#dc2626' },
  { id: 'devoir_prime', label: 'Devoir Prime', color: '#b45309' },
  { id: 'exercice_synthese', label: 'Synthèse', color: '#1d4ed8' },
  { id: 'olympiades', label: 'Olympiades', color: '#92660a' },
  { id: 'summary', label: 'Résumés', color: '#059669' },
  { id: 'national', label: 'National', color: '#7c3aed' },
  { id: 'concours', label: 'Concours', color: '#0f766e' },
  { id: 'ebook', label: 'E-Book', color: '#0284c7' },
];

const getCanonicalDocType = (l) => {
  const raw = String(l?.docType || l?.doc_type || l?.content?.doc_type || 'course').toLowerCase().trim();
  if (raw === 'summary' || l?.content?.is_summary) return 'summary';
  return raw || 'course';
};

const LESSON_DOC_META = {
  devoir_prime:       { label: 'DEVOIR PRIME', color: '#b45309', bg: 'rgba(245,158,11,0.14)', accent: '#f59e0b' },
  homework:           { label: 'Devoir surveillé', color: 'var(--danger)', bg: 'rgba(239,68,68,0.1)', accent: '#ef4444' },
  exercice_synthese:  { label: 'Synthèse', color: '#1d4ed8', bg: 'rgba(37,99,235,0.12)', accent: '#2563eb' },
  olympiades:         { label: 'Olympiades', color: '#92660a', bg: 'rgba(212,175,55,0.18)', accent: '#c9a227' },
  exercises:          { label: "Série d'exercices", color: '#d97706', bg: 'rgba(245,158,11,0.1)', accent: '#f59e0b' },
  summary: { label: 'Résumé', color: 'var(--emerald)', bg: 'rgba(16,185,129,0.12)', accent: '#10b981' },
  concours: { label: 'Concours', color: 'var(--emerald)', bg: 'rgba(16,185,129,0.1)', accent: '#10b981' },
  national: { label: 'Examen National', color: '#7c3aed', bg: 'rgba(168,85,247,0.1)', accent: '#a855f7' },
  ebook: { label: 'E-Book', color: '#0284c7', bg: 'rgba(2,132,199,0.12)', accent: '#0ea5e9' },
  course: { label: 'Cours', color: '#4f46e5', bg: 'rgba(59,130,246,0.1)', accent: '#6366f1' },
};

const getLessonDocMeta = (l) => {
  const canonical = getCanonicalDocType(l);
  return LESSON_DOC_META[canonical] || LESSON_DOC_META.course;
};

const printSingleLessonDocument = (item) => {
  const dt = getCanonicalDocType(item);
  if (dt === 'devoir_prime' || dt === 'national') {
    openDevoirPrimePrintWindow(item, { showSolutions: true });
  } else if (dt === 'exercice_synthese') {
    openExerciceSynthesePrintWindow(item, { showSolutions: true });
  } else if (dt === 'olympiades') {
    openOlympiadesPrintWindow(item, { includeSolutions: true });
  } else if (dt === 'ebook') {
    openEbookTemplatePrintWindow(item, { columnsCount: 3, showSolutions: true });
  } else {
    openLessonPrintWindow(item, { layoutMode: 'standard', forceStandard: true });
  }
};

export default function AdminLessons() {
  const { user, loading, profName, profPhone, addExam } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);

  // Component States — Warmed up instantly from local cache to eliminate reload lag
  const [lessons, setLessons] = useState(() => {
    try {
      const raw = localStorage.getItem('lconq_lessons_db');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) { }
    return [];
  });
  const [classes, setClasses] = useState(() => {
    try {
      const raw = localStorage.getItem('lconq_classes_db') || localStorage.getItem('lconq_classes_cache');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) { }
    return [];
  });
  const [loadingLessons, setLoadingLessons] = useState(() => {
    try {
      const raw = localStorage.getItem('lconq_lessons_db');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return false;
      }
    } catch (_) { }
    return true;
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    sessionStorage.setItem('last_lessons_origin', '/admin/lessons');
  }, []);
  const [success, setSuccess] = useState('');
  const [selectedLevelFilter, setSelectedLevelFilter] = useState('Tous');
  const [selectedDocTypeFilter, setSelectedDocTypeFilter] = useState('Tous');
  const [showConfirmDelete, setShowConfirmDelete] = useState(null); // id of lesson to delete
  const [showTranslateModal, setShowTranslateModal] = useState(null);
  const [generatingQcmLessonId, setGeneratingQcmLessonId] = useState(null);

  // Bulk selection and operations state
  const [selectedLessonIds, setSelectedLessonIds] = useState([]);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [showConfirmBulkDelete, setShowConfirmBulkDelete] = useState(false);
  const [showBulkDownloadModal, setShowBulkDownloadModal] = useState(false);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive' | 'vitrine'
  const [archiveView, setArchiveView] = useState('active_lib'); // 'active_lib' | 'archived'
  const [archivingLessonId, setArchivingLessonId] = useState(null);
  const [sortOrder, setSortOrder] = useState('newest'); // 'newest' | 'oldest' | 'title_asc' | 'level_asc'
  const [viewMode, setViewMode] = useState(() => (typeof window !== 'undefined' && window.innerWidth <= 768 ? 'cards' : 'table')); // 'table' | 'cards'
  const [groupByLevel, setGroupByLevel] = useState(false);
  const [collapsedLevels, setCollapsedLevels] = useState({});
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [vitrineIds, setVitrineIds] = useState(() => new Set());
  const [printingLessonId, setPrintingLessonId] = useState(null);
  const [duplicatingLessonId, setDuplicatingLessonId] = useState(null);
  const [openMenuState, setOpenMenuState] = useState(null); // { lesson, top, left }
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState('');

  const handleGenerateQcmFromLesson = async (lesson) => {
    const geminiKey = localStorage.getItem('geminiApiKey') || '';
    if (!geminiKey) {
      alert("Veuillez d'abord configurer votre clé API Google Gemini dans les paramètres de la plateforme (Espace Paramètres).");
      navigate('/admin/settings');
      return;
    }

    if (!window.confirm(`Voulez-vous générer un QCM de 20 questions de révision pour le cours "${lesson.title}" via l'IA ?`)) {
      return;
    }

    setGeneratingQcmLessonId(lesson.id);
    setError('');
    setSuccess('');

    try {
      // 1. Extract plain text — ensure full content is loaded
      let fullLesson = lesson;
      if (!fullLesson.content?.sections || fullLesson.content.sections.length === 0) {
        const loaded = await getLessonById(lesson.id);
        if (loaded) fullLesson = loaded;
      }

      // THEORY ONLY (exclude exercises)
      const sectionsContentText = (fullLesson.content?.sections || [])
        .filter(sec => sec.type !== 'exercise') // Exclude exercise sections
        .map(sec => {
          const header = sec.section_header ? `[${sec.section_header}] ` : '';
          const title = sec.title ? `${sec.title}\n` : '';
          const itemsText = (sec.items || [])
            .map(it => it.text || '')
            .filter(Boolean)
            .join('\n');
          const bodyContent = sec.content ? `${sec.content}\n` : '';
          return `${header}${title}${itemsText}\n${bodyContent}`;
        })
        .join('\n\n');

      // 2. Call Gemini model
      const storedModel = (localStorage.getItem('geminiModel') || '').trim();
      let modelToUse = storedModel;
      if (!modelToUse || ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-latest', '3.7', '3.5'].includes(modelToUse)) {
        modelToUse = 'gemini-2.0-flash';
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelToUse}:generateContent?key=${geminiKey}`;

      // 3. Detect lesson language (Arabic or French)
      const arabicRegex = /[\u0600-\u06FF]/;
      const lessonSample = (lesson.title || '') + sectionsContentText;
      const isArabicLesson = arabicRegex.test(lessonSample);

      const userText = isArabicLesson
        ? `يجب عليك توليد 20 سؤالاً من نوع اختيار متعدد (QCM) للمراجعة النظرية للدرس التالي.
عنوان الدرس: "${lesson.title}"
المادة: الرياضيات
المستوى: ${getLevelLabel(lesson.level)}

════════════════════════════════════
📖 المحتوى النظري للدرس (المصدر الحصري)
════════════════════════════════════
${sectionsContentText}
════════════════════════════════════

⚠️ قواعد صارمة للتوليد (يجب احترامها دون استثناء):

1. النظرية فقط: يجب أن تتناول جميع الأسئلة العشرين حصراً التعريفات والخصائص والمبرهنات والصيغ والمفاهيم النظرية للدرس أعلاه.
   ❌ محظور: أسئلة من نوع تمارين أو حسابات طويلة أو حل مسائل أو تطبيقات عددية معقدة.
   ✅ مسموح: تحديد التعريف الصحيح، التعرف على صيغة رياضية، تطبيق مبرهنة أساسية، صح/خطأ على خاصية ما.

2. يجب أن يحتوي كل سؤال على 4 خيارات بالضبط على شكل مصفوفة (مثال: ["أ) الخيار 1", "ب) الخيار 2", "ج) الخيار 3", "د) الخيار 4"]).

3. حدد الإجابة الصحيحة بحرف واحد فقط من بين: "A" أو "B" أو "C" أو "D".

4. اكتب شرح التصحيح (astuce) باللغة العربية كاملاً، مع كتابة جميع الصيغ الرياضية بتنسيق LaTeX القياسي ($...$ أو $$...$$).

5. أعد النتيجة بصيغة JSON خالصة وفق مخطط الإخراج المطلوب — 20 عنصراً بالضبط في المصفوفة.`
        : `Tu dois générer exactement 20 questions à choix multiples (QCM) de RÉVISION THÉORIQUE pour le cours suivant.
Titre du cours : "${lesson.title}"
Matière : Mathématiques
Niveau : ${getLevelLabel(lesson.level)}

════════════════════════════════════
📖 CONTENU THÉORIQUE DU COURS (BASE EXCLUSIVE)
════════════════════════════════════
${sectionsContentText}
════════════════════════════════════

⚠️ RÈGLES STRICTES DE GÉNÉRATION (à respecter impérativement) :

1. THÉORIE UNIQUEMENT : Toutes les 20 questions doivent porter EXCLUSIVEMENT sur les définitions, propriétés, théorèmes, formules et concepts théoriques du cours ci-dessus.
   ❌ INTERDIT : questions de type exercice, calcul long, résolution de problème, ou application numérique complexe.
   ✅ AUTORISÉ : identifier la bonne définition, reconnaître une formule, appliquer un théorème de base, vrai/faux sur une propriété.

2. Chaque question doit comporter exactement 4 options sous forme de tableau (ex: ["A) option1", "B) option2", "C) option3", "D) option4"]).

3. Indique la bonne réponse correcte : une seule lettre parmi "A", "B", "C", ou "D".

4. Rédige l'astuce de correction (explication rédigée complète) en français avec toutes les équations mathématiques en LaTeX standard ($...$ ou $$...$$).

5. Retourne le résultat au format JSON pur selon le schéma de sortie exigé — exactement 20 objets dans le tableau.`;

      const promptSchema = {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            question_number: { type: "INTEGER" },
            context: { type: "STRING" },
            subject: { type: "STRING" },
            question: { type: "STRING" },
            options: {
              type: "ARRAY",
              items: { type: "STRING" }
            },
            correct_answer: { type: "STRING" },
            astuce: { type: "STRING" },
            trick: { type: "STRING" }
          },
          required: ["question_number", "context", "subject", "question", "options", "correct_answer", "astuce", "trick"]
        }
      };

      const payload = {
        contents: [
          {
            parts: [{ text: userText }]
          }
        ],
        systemInstruction: {
          parts: [{
            text: isArabicLesson
              ? "أنت مفتش تربوي مغربي متخصص في الرياضيات. مهمتك هي إنشاء أسئلة اختيار متعدد للمراجعة النظرية — يجب أن يختبر كل سؤال معرفة التعريفات والصيغ والمبرهنات والخصائص من الدرس. لا تولّد أبدًا تمارين حسابية أو مسائل. جميع الصيغ الرياضية تستخدم تنسيق LaTeX القياسي ($...$ أو $$...$$). مستوى اللغة هو مستوى مصحح الامتحانات الرسمية للبكالوريا المغربية. اللغة الوحيدة للأسئلة والخيارات والشرح هي اللغة العربية."
              : "Tu es un inspecteur pédagogique de mathématiques marocain. Ta mission est de créer des QCM de RÉVISION THÉORIQUE — chaque question doit tester la connaissance des définitions, formules, théorèmes et propriétés du cours. Tu ne génères JAMAIS des exercices de calcul ou de résolution de problème. Toutes les formules utilisent la syntaxe LaTeX standard ($...$ ou $$...$$). Le niveau de langue est celui d'un correcteur officiel du Baccalauréat Marocain."
          }]
        },
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: promptSchema,
          maxOutputTokens: 8192,
          temperature: 0.2
        }
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error?.message || `Erreur HTTP ${res.status}`);
      }

      const data = await res.json();
      const candidate = data?.candidates?.[0];
      const nonThoughtParts = candidate?.content?.parts?.filter(p => !p.thought) || [];
      const rawText = (nonThoughtParts.length > 0 ? nonThoughtParts : (candidate?.content?.parts || []))
        .map(p => p.text || '')
        .join('');

      let questions = [];
      try {
        questions = JSON.parse(rawText);
      } catch (err) {
        console.error("Failed to parse JSON:", rawText);
        throw new Error("Le format de réponse de l'IA est invalide.", { cause: err });
      }

      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error("L'IA n'a pas retourné de questions.");
      }

      // 3. Save Exam to Database
      const examName = `QCM : ${lesson.title} (20 Questions)`;

      // Determine the level and first class name for the exam if any
      const levelClasses = classes.filter(c => normalizeLevel(c.level) === normalizeLevel(lesson.level));
      const targetSchool = levelClasses.length > 0 ? levelClasses[0].name : getLevelLabel(lesson.level);

      const year = new Date().getFullYear().toString();
      const tier = 'Moyen';

      await addExam(examName, targetSchool, year, tier, questions, null, lesson.level);

      setSuccess(`Le QCM de 20 questions pour "${lesson.title}" a été généré et enregistré !`);
      setTimeout(() => {
        setSuccess('');
        navigate('/admin/exams');
      }, 2000);

    } catch (err) {
      console.error("Failed to generate QCM:", err);
      setError(`Erreur lors de la génération du QCM : ${err.message}`);
    } finally {
      setGeneratingQcmLessonId(null);
    }
  };

  // Fetch Lessons
  const fetchLessonsList = async (force = false) => {
    if (force) setIsRefreshing(true);
    // Only show full loading spinner if we don't have any cached lessons yet
    setLessons(prev => {
      if (!prev || prev.length === 0) {
        setLoadingLessons(true);
      }
      return prev;
    });
    try {
      const data = await getAllLessons({ forceRefresh: force });
      if (Array.isArray(data) && data.length > 0) {
        setLessons(data);
        if (force) {
          setSyncSuccessMsg(`Base de données synchronisée (${data.length} fiches)`);
          setTimeout(() => setSyncSuccessMsg(''), 3500);
        }
      }
    } catch (err) {
      console.error(err);
      setError('Erreur lors du chargement des fiches de cours.');
    } finally {
      setLoadingLessons(false);
      if (force) setIsRefreshing(false);
    }
  };

  const fetchClassesList = async () => {
    try {
      const data = await getAllClasses();
      if (Array.isArray(data) && data.length > 0) {
        setClasses(data);
      }
    } catch (err) {
      console.error('Erreur lors du chargement des classes:', err);
    }
  };

  const fetchVitrineStatus = async () => {
    try {
      const data = await getPublicHomeData();
      const ids = new Set(
        (data?.items || [])
          .map((it) => it?.lessonId || it?.id)
          .filter(Boolean)
      );
      setVitrineIds(ids);
    } catch {
      // non-blocking showcase badge lookup
    }
  };

  useEffect(() => {
    fetchLessonsList(false);
    fetchClassesList();
    fetchVitrineStatus();

    const unsubscribe = queryCache.subscribe('lessons_all', (updated) => {
      if (Array.isArray(updated) && updated.length > 0) {
        setLessons(updated);
      }
    });

    return () => unsubscribe();
  }, []);

  // Close overflow action menu on outside click, Escape, or scroll (desktop popover only)
  useEffect(() => {
    if (!openMenuState) return undefined;
    const close = () => setOpenMenuState(null);
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    if (!isMobile) {
      window.addEventListener('click', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('resize', close);
    }
    return () => {
      window.removeEventListener('keydown', onKey);
      if (!isMobile) {
        window.removeEventListener('click', close);
        window.removeEventListener('scroll', close, true);
        window.removeEventListener('resize', close);
      }
    };
  }, [openMenuState, isMobile]);

  const handleOpenRowMenu = (e, lesson) => {
    e.stopPropagation();
    if (openMenuState?.lesson?.id === lesson.id) {
      setOpenMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const menuHeight = 230;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuHeight + 16 && rect.top > menuHeight;
    const left = Math.max(10, Math.min(window.innerWidth - menuWidth - 10, rect.right - menuWidth));
    const top = openUp ? Math.max(10, rect.top - menuHeight - 6) : Math.min(window.innerHeight - menuHeight - 10, rect.bottom + 6);
    setOpenMenuState({ lesson, top, left });
  };

  // Direct 1-click PDF Print
  const handleQuickPrintLesson = async (lesson) => {
    if (!lesson?.id) return;
    setPrintingLessonId(lesson.id);
    setError('');
    try {
      let fullLesson = lesson;
      const hasBody =
        (Array.isArray(fullLesson?.content?.sections) && fullLesson.content.sections.length > 0) ||
        (Array.isArray(fullLesson?.content?.devoir_prime_exercises) && fullLesson.content.devoir_prime_exercises.length > 0);
      if (!hasBody) {
        const loaded = await getLessonById(lesson.id);
        if (loaded) fullLesson = loaded;
      }
      printSingleLessonDocument(fullLesson);
    } catch (err) {
      console.error('Quick print error:', err);
      setError('Impossible de préparer l’impression PDF pour cette fiche.');
      setTimeout(() => setError(''), 4000);
    } finally {
      setPrintingLessonId(null);
    }
  };

  // Duplicate Lesson cleanly into MySQL + local cache
  const handleDuplicateLesson = async (lesson) => {
    if (!lesson?.id) return;
    setOpenMenuState(null);
    setDuplicatingLessonId(lesson.id);
    setError('');
    try {
      let source = lesson;
      const hasBody =
        (Array.isArray(source?.content?.sections) && source.content.sections.length > 0) ||
        (Array.isArray(source?.content?.devoir_prime_exercises) && source.content.devoir_prime_exercises.length > 0);
      if (!hasBody) {
        const loaded = await getLessonById(lesson.id);
        if (loaded) source = loaded;
      }
      const clonedContent = source.content ? JSON.parse(JSON.stringify(source.content)) : {};
      const newTitle = `${source.title || 'Fiche sans titre'} (Copie)`;
      if (clonedContent.header) {
        clonedContent.header = { ...clonedContent.header, fiche_title: newTitle };
      }
      const docType = getCanonicalDocType(source);
      await addLesson({
        title: newTitle,
        subject: source.subject || 'Mathématiques',
        chapterNumber: source.chapterNumber || source.chapter_number || '',
        teacher: source.teacher || profName || '',
        phone: source.phone || profPhone || '',
        schools: Array.isArray(source.schools) ? [...source.schools] : [],
        level: normalizeLevel(source.level || source.content?.level) || source.level,
        docType,
        isActive: true,
        content: {
          ...clonedContent,
          level: normalizeLevel(source.level || source.content?.level) || source.level,
          doc_type: docType,
        },
      });
      await fetchLessonsList(true);
      setSuccess(`Fiche dupliquée avec succès : « ${newTitle} »`);
      setTimeout(() => setSuccess(''), 4000);
    } catch (err) {
      console.error('Duplicate error:', err);
      setError(err?.message || 'Impossible de dupliquer cette fiche.');
      setTimeout(() => setError(''), 4500);
    } finally {
      setDuplicatingLessonId(null);
    }
  };

  // Handle Toggle Active/Inactive Status
  const handleToggleStatus = async (lessonId, currentStatus) => {
    try {
      await toggleLessonStatus(lessonId, currentStatus);
      setLessons(prev => prev.map(l => l.id === lessonId ? { ...l, isActive: !currentStatus } : l));
      setSuccess('Le statut de la fiche a été mis à jour.');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setError('Impossible de modifier le statut de la fiche.');
      setTimeout(() => setError(''), 4000);
    }
  };

  // Helper: Check if a lesson is archived
  const isLessonArchived = (l) => Boolean(l?.isArchived || l?.is_archived);

  // Switch between active library and archive tab
  const handleSwitchArchiveView = (mode) => {
    setArchiveView(mode);
    setSelectedLessonIds([]);
    if (mode === 'archived') {
      setStatusFilter('all');
    }
  };

  // Handle Archive / Restore single lesson
  const handleToggleArchive = async (lessonId, shouldArchive) => {
    setArchivingLessonId(lessonId);
    setError('');
    try {
      const now = new Date().toISOString();
      await archiveLesson(lessonId, shouldArchive);
      setLessons(prev => prev.map(l => l.id === lessonId ? {
        ...l,
        isArchived: shouldArchive,
        is_archived: shouldArchive,
        archivedAt: shouldArchive ? now : null,
        archived_at: shouldArchive ? now : null,
        ...(shouldArchive ? { isActive: false, is_active: false } : {})
      } : l));
      setSelectedLessonIds(prev => prev.filter(id => id !== lessonId));
      setSuccess(
        shouldArchive
          ? 'Fiche déplacée vers les archives (masquée pour les élèves).'
          : 'Fiche restaurée dans la bibliothèque active.'
      );
      setTimeout(() => setSuccess(''), 3500);
    } catch (err) {
      console.error(err);
      setError(err?.message || "Impossible de modifier l'état d'archivage de la fiche.");
      setTimeout(() => setError(''), 4500);
    } finally {
      setArchivingLessonId(null);
    }
  };

  // Handle Bulk Archive / Restore
  const handleBulkArchive = async (shouldArchive) => {
    if (selectedLessonIds.length === 0) return;
    setIsBulkProcessing(true);
    setError('');
    try {
      const now = new Date().toISOString();
      const targetIds = [...selectedLessonIds];
      await Promise.all(
        targetIds.map(id => archiveLesson(id, shouldArchive))
      );
      setLessons(prev => prev.map(l => targetIds.includes(l.id) ? {
        ...l,
        isArchived: shouldArchive,
        is_archived: shouldArchive,
        archivedAt: shouldArchive ? now : null,
        archived_at: shouldArchive ? now : null,
        ...(shouldArchive ? { isActive: false, is_active: false } : {})
      } : l));
      setSuccess(
        shouldArchive
          ? `${targetIds.length} fiche(s) déplacée(s) vers les archives.`
          : `${targetIds.length} fiche(s) restaurée(s) dans la bibliothèque active.`
      );
      setTimeout(() => setSuccess(''), 3500);
      handleClearSelection();
    } catch (err) {
      console.error(err);
      setError(err?.message || "Erreur lors de l'archivage en masse.");
      setTimeout(() => setError(''), 4500);
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Handle Delete (strict MySQL deletion)
  const handleDeleteLesson = async () => {
    if (!showConfirmDelete) return;
    const targetId = showConfirmDelete;
    setError('');
    try {
      await deleteLesson(targetId);
      setLessons(prev => prev.filter(l => l.id !== targetId));
      setSelectedLessonIds(prev => prev.filter(id => id !== targetId));
      setShowConfirmDelete(null);
      setSuccess('La fiche a été supprimée définitivement de la base de données MySQL.');
      setTimeout(() => setSuccess(''), 3500);
    } catch (err) {
      console.error(err);
      setShowConfirmDelete(null);
      setError(err?.message || 'Erreur lors de la suppression de la fiche dans la base de données.');
      setTimeout(() => setError(''), 5500);
    }
  };

  // Helper: format date nicely
  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch { return null; }
  };

  // Base pool separated between active library and archives
  const nonArchivedLessons = useMemo(
    () => lessons.filter((l) => !(l?.isArchived || l?.is_archived)),
    [lessons]
  );
  const archivedLessons = useMemo(
    () => lessons.filter((l) => Boolean(l?.isArchived || l?.is_archived)),
    [lessons]
  );
  const currentPool = archiveView === 'archived' ? archivedLessons : nonArchivedLessons;

  // Live counts for status, vitrine, levels, and docTypes
  const {
    totalCount,
    activeCount,
    inactiveCount,
    archivedCount,
    vitrineCount,
    levelCounts,
    docTypeCounts,
    presentLevels,
  } = useMemo(() => {
    const active = nonArchivedLessons.filter((l) => l.isActive !== false && l.is_active !== false).length;
    const vitCount = nonArchivedLessons.filter((l) => vitrineIds.has(l.id)).length;
    const lvlMap = {};
    const dtMap = {};

    currentPool.forEach((l) => {
      const nl = normalizeLevel(l.level) || 'other';
      lvlMap[nl] = (lvlMap[nl] || 0) + 1;
      const dt = getCanonicalDocType(l);
      dtMap[dt] = (dtMap[dt] || 0) + 1;
    });

    const orderedLvls = [
      ...LEVEL_ORDER.filter((id) => lvlMap[id] > 0),
      ...Object.keys(lvlMap).filter((id) => !LEVEL_ORDER.includes(id) && lvlMap[id] > 0),
    ];

    return {
      totalCount: nonArchivedLessons.length,
      activeCount: active,
      inactiveCount: nonArchivedLessons.length - active,
      archivedCount: archivedLessons.length,
      vitrineCount: vitCount,
      levelCounts: lvlMap,
      docTypeCounts: dtMap,
      presentLevels: orderedLvls,
    };
  }, [nonArchivedLessons, archivedLessons, currentPool, vitrineIds]);

  // Filtering & Sorting Logic (All lessons are Mathematics)
  const filteredLessons = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return currentPool
      .filter((l) => {
        const matchesSearch =
          !q ||
          l.title?.toLowerCase().includes(q) ||
          l.teacher?.toLowerCase().includes(q) ||
          getLevelLabel(l.level).toLowerCase().includes(q);
        const matchesLevel =
          selectedLevelFilter === 'Tous' || normalizeLevel(l.level) === selectedLevelFilter;
        const canonicalDt = getCanonicalDocType(l);
        const matchesDocType =
          selectedDocTypeFilter === 'Tous' || canonicalDt === selectedDocTypeFilter;
        const isActiveVal =
          l.isActive !== undefined
            ? Boolean(l.isActive)
            : l.is_active !== undefined
              ? Boolean(l.is_active)
              : true;
        const matchesStatus =
          archiveView === 'archived' ||
          statusFilter === 'all' ||
          (statusFilter === 'active' && isActiveVal) ||
          (statusFilter === 'inactive' && !isActiveVal) ||
          (statusFilter === 'vitrine' && vitrineIds.has(l.id));
        return matchesSearch && matchesLevel && matchesDocType && matchesStatus;
      })
      .sort((a, b) => {
        if (sortOrder === 'title_asc') {
          return String(a.title || '').localeCompare(String(b.title || ''), 'fr', { numeric: true, sensitivity: 'base' });
        }
        if (sortOrder === 'level_asc') {
          const idxA = LEVEL_ORDER.indexOf(normalizeLevel(a.level));
          const idxB = LEVEL_ORDER.indexOf(normalizeLevel(b.level));
          const ordA = idxA === -1 ? 99 : idxA;
          const ordB = idxB === -1 ? 99 : idxB;
          if (ordA !== ordB) return ordA - ordB;
          return String(a.title || '').localeCompare(String(b.title || ''), 'fr', { numeric: true, sensitivity: 'base' });
        }
        const timeA =
          archiveView === 'archived'
            ? a.archivedAt || a.archived_at || a.updatedAt || a.updated_at || a.createdAt || a.created_at
            : a.updatedAt || a.updated_at || a.createdAt || a.created_at;
        const timeB =
          archiveView === 'archived'
            ? b.archivedAt || b.archived_at || b.updatedAt || b.updated_at || b.createdAt || b.created_at
            : b.updatedAt || b.updated_at || b.createdAt || b.created_at;
        const dateA = timeA ? new Date(timeA).getTime() : 0;
        const dateB = timeB ? new Date(timeB).getTime() : 0;
        return sortOrder === 'newest' ? dateB - dateA : dateA - dateB;
      });
  }, [
    currentPool,
    searchTerm,
    selectedLevelFilter,
    selectedDocTypeFilter,
    archiveView,
    statusFilter,
    vitrineIds,
    sortOrder,
  ]);

  // Pagination (used when not grouped by level)
  const effectivePageSize = pageSize === 'all' ? Math.max(1, filteredLessons.length) : Number(pageSize) || 25;
  const totalPages = Math.max(1, Math.ceil(filteredLessons.length / effectivePageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * effectivePageSize;
  const paginatedLessons = useMemo(
    () => (groupByLevel ? filteredLessons : filteredLessons.slice(pageStartIdx, pageStartIdx + effectivePageSize)),
    [filteredLessons, groupByLevel, pageStartIdx, effectivePageSize]
  );

  // Grouped view (official Moroccan cycle order)
  const groupedLessons = useMemo(() => {
    if (!groupByLevel) return [];
    const map = new Map();
    filteredLessons.forEach((l) => {
      const key = normalizeLevel(l.level) || 'other';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(l);
    });
    const keys = [
      ...LEVEL_ORDER.filter((k) => map.has(k)),
      ...Array.from(map.keys()).filter((k) => !LEVEL_ORDER.includes(k)),
    ];
    return keys.map((key) => ({
      levelKey: key,
      label: getLevelLabel(key),
      shortLabel: getLevelShortLabel(key),
      items: map.get(key),
    }));
  }, [filteredLessons, groupByLevel]);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    selectedLevelFilter !== 'Tous' ||
    selectedDocTypeFilter !== 'Tous' ||
    statusFilter !== 'all';

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedLevelFilter('Tous');
    setSelectedDocTypeFilter('Tous');
    setStatusFilter('all');
    setCurrentPage(1);
  };

  const toggleGroupCollapse = (levelKey) => {
    setCollapsedLevels((prev) => ({ ...prev, [levelKey]: !prev[levelKey] }));
  };

  const handleToggleSelectGroup = (groupItems) => {
    const ids = groupItems.map((it) => it.id);
    const allInGroupSelected = ids.length > 0 && ids.every((id) => selectedLessonIds.includes(id));
    if (allInGroupSelected) {
      const idSet = new Set(ids);
      setSelectedLessonIds((prev) => prev.filter((id) => !idSet.has(id)));
    } else {
      setSelectedLessonIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  // Selection state helpers
  const visibleSelectionPool = groupByLevel ? filteredLessons : paginatedLessons;
  const isAllSelected = visibleSelectionPool.length > 0 && visibleSelectionPool.every(l => selectedLessonIds.includes(l.id));
  const isSomeSelected = visibleSelectionPool.some(l => selectedLessonIds.includes(l.id)) && !isAllSelected;

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const poolIds = new Set(visibleSelectionPool.map(l => l.id));
      setSelectedLessonIds(prev => prev.filter(id => !poolIds.has(id)));
    } else {
      const newIds = new Set([...selectedLessonIds, ...visibleSelectionPool.map(l => l.id)]);
      setSelectedLessonIds(Array.from(newIds));
    }
  };

  const handleToggleSelectLesson = (id) => {
    setSelectedLessonIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleClearSelection = () => {
    setSelectedLessonIds([]);
  };

  // Bulk Actions
  const handleBulkToggleStatus = async (newStatus) => {
    if (selectedLessonIds.length === 0) return;
    setIsBulkProcessing(true);
    setError('');
    try {
      await Promise.all(
        selectedLessonIds.map(id => updateLesson(id, { isActive: newStatus }))
      );
      setLessons(prev => prev.map(l => selectedLessonIds.includes(l.id) ? { ...l, isActive: newStatus } : l));
      setSuccess(`${selectedLessonIds.length} fiche(s) ${newStatus ? 'activée(s)' : 'masquée(s)'} avec succès.`);
      setTimeout(() => setSuccess(''), 3500);
      handleClearSelection();
    } catch (err) {
      console.error(err);
      setError('Erreur lors de la modification du statut.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedLessonIds.length === 0) return;
    setIsBulkProcessing(true);
    setError('');
    try {
      const targetIds = [...selectedLessonIds];
      await Promise.all(
        targetIds.map(id => deleteLesson(id))
      );
      setLessons(prev => prev.filter(l => !targetIds.includes(l.id)));
      setSuccess(`${targetIds.length} fiche(s) supprimée(s) définitivement de la base de données MySQL.`);
      setTimeout(() => setSuccess(''), 3500);
      setShowConfirmBulkDelete(false);
      handleClearSelection();
    } catch (err) {
      console.error(err);
      setShowConfirmBulkDelete(false);
      setError(err?.message || 'Erreur lors de la suppression des fiches dans la base de données.');
      setTimeout(() => setError(''), 5500);
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleApplyBulkEdit = async (payload) => {
    if (selectedLessonIds.length === 0) return;
    setIsBulkProcessing(true);
    setError('');
    try {
      await Promise.all(
        selectedLessonIds.map(async (id) => {
          const updates = {};
          if (payload.level) updates.level = payload.level;
          if (payload.docType) updates.docType = payload.docType;
          if (payload.subject) updates.subject = payload.subject;
          if (payload.teacher) updates.teacher = payload.teacher;
          if (payload.isActive !== undefined) updates.isActive = payload.isActive;

          if (payload.schoolUpdate) {
            const currentLesson = lessons.find(l => l.id === id);
            let currentSchools = Array.isArray(currentLesson?.schools) ? [...currentLesson.schools] : [];
            if (payload.schoolUpdate.action === 'add' && payload.schoolUpdate.schoolName) {
              if (!currentSchools.includes(payload.schoolUpdate.schoolName)) {
                currentSchools.push(payload.schoolUpdate.schoolName);
              }
            } else if (payload.schoolUpdate.action === 'replace' && payload.schoolUpdate.schoolName) {
              currentSchools = [payload.schoolUpdate.schoolName];
            } else if (payload.schoolUpdate.action === 'clear') {
              currentSchools = [];
            }
            updates.schools = currentSchools;
          }

          return updateLesson(id, updates);
        })
      );

      await fetchLessonsList(true);
      setShowBulkEditModal(false);
      setSuccess(`Mise à jour en masse appliquée à ${selectedLessonIds.length} fiche(s) de cours ✓`);
      setTimeout(() => setSuccess(''), 4000);
      handleClearSelection();
    } catch (err) {
      console.error(err);
      setError('Erreur lors de la mise à jour en masse.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // Bulk Download Helpers
  const fetchFullSelectedLessons = async () => {
    setIsBulkDownloading(true);
    try {
      const fullList = await Promise.all(
        selectedLessonIds.map(async (id) => {
          const inMemory = lessons.find(l => l.id === id);
          if (inMemory?.content?.sections && inMemory.content.sections.length > 0) {
            return inMemory;
          }
          const loaded = await getLessonById(id);
          return loaded || inMemory;
        })
      );
      return fullList.filter(Boolean);
    } catch (err) {
      console.error('Error fetching full lessons for download:', err);
      return lessons.filter(l => selectedLessonIds.includes(l.id));
    } finally {
      setIsBulkDownloading(false);
    }
  };

  const handleBulkDownloadJSON = async () => {
    const items = await fetchFullSelectedLessons();
    if (!items || items.length === 0) return;

    const dataStr = JSON.stringify(items, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = items.length === 1
      ? `${buildPdfDocumentTitle({
        level: items[0].level,
        docType: items[0].docType || items[0].type || 'cours',
        title: items[0].title,
        fallbackTitle: 'cours',
      })}_${dateStr}.json`
      : `fiches_lconq_${items.length}_elements_${dateStr}.json`;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setShowBulkDownloadModal(false);
    setSuccess(`✅ ${items.length} fiche(s) téléchargée(s) en format JSON avec succès.`);
    setTimeout(() => setSuccess(''), 4000);
  };

  const handleBulkDownloadPDF = async () => {
    const items = await fetchFullSelectedLessons();
    if (!items || items.length === 0) return;

    setShowBulkDownloadModal(false);

    if (items.length === 1) {
      printSingleLessonDocument(items[0]);
      return;
    }

    setSuccess(`Génération de ${items.length} fiches PDF en cours... Les fenêtres d'impression vont s'ouvrir.`);
    setTimeout(() => setSuccess(''), 5000);

    items.forEach((item, index) => {
      setTimeout(() => {
        printSingleLessonDocument(item);
      }, index * 750);
    });
  };

  // Role Guard (Must run after all hooks)
  if (!loading && user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  // Reusable Card Renderer (used in standard + grouped card views)
  const renderLessonCard = (l) => {
    const isSelected = selectedLessonIds.includes(l.id);
    const docMeta = getLessonDocMeta(l);
    const isInVitrine = vitrineIds.has(l.id);
    const isPrinting = printingLessonId === l.id;
    const isDuplicating = duplicatingLessonId === l.id;

    return (
      <div
        key={l.id}
        className="al-bento-card"
        style={{
          border: isSelected ? '1.5px solid var(--violet)' : '1px solid var(--border)',
          background: isSelected ? 'rgba(99,102,241,0.06)' : 'var(--bg-card)',
          cursor: 'default',
        }}
      >
        <div className="al-bento-card__strip" style={{ background: docMeta.accent }} />

        {/* Checkbox top-right */}
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => handleToggleSelectLesson(l.id)}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '0.95rem',
            right: '0.85rem',
            width: '15px',
            height: '15px',
            accentColor: 'var(--violet)',
            cursor: 'pointer',
          }}
        />

        {/* Badges row */}
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', paddingRight: '1.6rem', paddingTop: '0.1rem' }}>
          <span
            style={{
              background: docMeta.bg,
              color: docMeta.color,
              padding: '0.2rem 0.56rem',
              borderRadius: '6px',
              fontSize: '0.7rem',
              fontWeight: 700,
            }}
          >
            {docMeta.label}
          </span>
          <span
            style={{
              background: 'var(--bg-glass)',
              border: '1px solid var(--border)',
              color: 'var(--text-main)',
              padding: '0.18rem 0.52rem',
              borderRadius: '6px',
              fontSize: '0.69rem',
              fontWeight: 600,
            }}
          >
            {getLevelShortLabel(l.level)}
          </span>
          {isInVitrine && !isLessonArchived(l) && (
            <span
              title="Publiée sur la page d'accueil / Espace Élève"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.24rem',
                padding: '0.18rem 0.5rem',
                borderRadius: '6px',
                fontSize: '0.68rem',
                fontWeight: 700,
                background: 'rgba(13, 148, 136, 0.1)',
                color: '#0f766e',
                border: '1px solid rgba(13, 148, 136, 0.24)',
              }}
            >
              <Globe size={10} />
              Vitrine
            </span>
          )}
        </div>

        {/* Title */}
        <Link
          to={`/admin/lessons/${l.id}`}
          target={isMobile ? undefined : '_blank'}
          rel={isMobile ? undefined : 'noopener noreferrer'}
          style={{ textDecoration: 'none' }}
        >
          <h3
            style={{
              fontSize: '0.94rem',
              fontWeight: 600,
              margin: 0,
              color: 'var(--text-main)',
              lineHeight: 1.42,
              letterSpacing: '-0.01em',
              transition: 'color 0.15s',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--violet)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-main)'; }}
          >
            {renderWithMath(l.title)}
          </h3>
        </Link>

        {/* Status + Meta */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem', flexWrap: 'wrap' }}>
          {isLessonArchived(l) ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.28rem',
                padding: '0.2rem 0.58rem',
                borderRadius: '999px',
                fontSize: '0.69rem',
                fontWeight: 600,
                border: '1px solid rgba(245,158,11,0.32)',
                background: 'rgba(245,158,11,0.1)',
                color: '#d97706',
              }}
            >
              <Archive size={10} />
              Archivée
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handleToggleStatus(l.id, l.isActive)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.26rem',
                padding: '0.2rem 0.58rem',
                borderRadius: '999px',
                fontSize: '0.69rem',
                fontWeight: 600,
                border: l.isActive ? '1px solid rgba(16,185,129,0.25)' : '1px solid rgba(239,68,68,0.25)',
                cursor: 'pointer',
                background: l.isActive ? 'rgba(16,185,129,0.09)' : 'rgba(239,68,68,0.09)',
                color: l.isActive ? 'var(--emerald)' : 'var(--danger)',
              }}
              title="Basculer le statut Actif / Masqué"
            >
              {l.isActive ? <CheckCircle size={10} /> : <XCircle size={10} />}
              {l.isActive ? 'Actif' : 'Masqué'}
            </button>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', fontSize: '0.7rem', color: 'var(--text-subtle)' }}>
            {isMobile && l.teacher && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <User size={10} style={{ flexShrink: 0 }} />
                {l.teacher}
              </span>
            )}
            {formatDate(l.createdAt) && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.26rem' }}>
                <Calendar size={10} />
                {formatDate(l.createdAt)}
              </span>
            )}
          </div>
        </div>

        {/* Footer: Desktop (Teacher + Actions) | Mobile (Full-width touch action bar) */}
        <div
          style={{
            marginTop: 'auto',
            paddingTop: '0.72rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          {!isMobile && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.72rem', color: 'var(--text-subtle)', minWidth: 0 }}>
              <User size={11} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {l.teacher || 'Professeur'}
              </span>
            </div>
          )}

          <div
            style={
              isMobile
                ? { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 40px', gap: '0.38rem', width: '100%' }
                : { display: 'flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }
            }
          >
            <Link
              to={`/admin/lessons/${l.id}`}
              target={isMobile ? undefined : '_blank'}
              rel={isMobile ? undefined : 'noopener noreferrer'}
              className="al-act-btn"
              title="Consulter"
              style={isMobile ? { height: '38px', fontSize: '0.75rem', fontWeight: 600 } : undefined}
            >
              <Eye size={14} />
              {isMobile && <span>Voir</span>}
            </Link>
            <Link
              to={`/admin/lessons/${l.id}/edit`}
              target={isMobile ? undefined : '_blank'}
              rel={isMobile ? undefined : 'noopener noreferrer'}
              className="al-act-btn al-act-btn--edit"
              title="Modifier"
              style={isMobile ? { height: '38px', fontSize: '0.75rem', fontWeight: 600 } : undefined}
            >
              <Edit size={14} />
              {isMobile && <span>Éditer</span>}
            </Link>
            <button
              type="button"
              onClick={() => handleQuickPrintLesson(l)}
              disabled={isPrinting}
              className="al-act-btn al-act-btn--pdf"
              title="Imprimer / PDF direct"
              style={isMobile ? { height: '38px', fontSize: '0.75rem', fontWeight: 700 } : undefined}
            >
              {isPrinting ? <Loader2 size={14} className="spin" /> : <Printer size={14} />}
              <span style={{ fontSize: isMobile ? '0.75rem' : '0.71rem', fontWeight: 700 }}>PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => handleOpenRowMenu(e, l)}
              disabled={isDuplicating}
              className="al-act-btn"
              title="Plus d'actions"
              aria-label="Plus d'actions"
              style={isMobile ? { height: '38px', padding: 0 } : undefined}
            >
              {isDuplicating ? <Loader2 size={14} className="spin" /> : <MoreVertical size={15} />}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Reusable Table Row Renderer (used in standard + grouped table views)
  const renderLessonRow = (l) => {
    const isSelected = selectedLessonIds.includes(l.id);
    const dtMeta = getLessonDocMeta(l);
    const isInVitrine = vitrineIds.has(l.id);
    const isPrinting = printingLessonId === l.id;
    const isDuplicating = duplicatingLessonId === l.id;

    return (
      <tr
        key={l.id}
        style={{
          borderBottom: '1px solid var(--border)',
          background: isSelected ? 'rgba(99, 102, 241, 0.06)' : undefined,
          transition: 'background 0.16s ease',
        }}
        className="table-row-hover"
      >
        {/* Checkbox */}
        <td style={{ width: '44px', padding: '0.78rem 0.75rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => handleToggleSelectLesson(l.id)}
            style={{ width: '15px', height: '15px', accentColor: 'var(--violet)', cursor: 'pointer' }}
          />
        </td>

        {/* Fiche details */}
        <td style={{ padding: '0.78rem 0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                flexShrink: 0,
                background: dtMeta.bg,
                color: dtMeta.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: `1px solid ${dtMeta.accent}28`,
              }}
            >
              <BookOpen size={14} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <Link
                  to={`/admin/lessons/${l.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontWeight: 600,
                    fontSize: '0.86rem',
                    lineHeight: 1.35,
                    letterSpacing: '-0.01em',
                    color: 'var(--text-main)',
                    textDecoration: 'none',
                    transition: 'color 0.15s ease',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--violet)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-main)'; }}
                  title="Consulter la fiche"
                >
                  {renderWithMath(l.title)}
                </Link>
                {isInVitrine && !isLessonArchived(l) && (
                  <span
                    title="Publiée sur la page d'accueil visiteurs / espace élève"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.22rem',
                      padding: '0.1rem 0.45rem',
                      borderRadius: '999px',
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      background: 'rgba(13, 148, 136, 0.1)',
                      color: '#0f766e',
                      border: '1px solid rgba(13, 148, 136, 0.24)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <Globe size={9} />
                    Vitrine
                  </span>
                )}
              </div>
              {(l.teacher || l.chapterNumber) && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', marginTop: '0.2rem', display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {l.chapterNumber && (
                    <span style={{ color: 'var(--violet)', fontWeight: 600, fontSize: '0.69rem' }}>Ch.{l.chapterNumber}</span>
                  )}
                  {l.teacher && (
                    <span style={{ fontWeight: 500 }}>{l.chapterNumber ? '· ' : ''}{l.teacher}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </td>

        {/* Niveau / Classe */}
        <td style={{ padding: '0.78rem 0.85rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', alignItems: 'flex-start' }}>
            <span
              style={{
                background: 'var(--bg-glass)',
                color: 'var(--text-main)',
                padding: '0.2rem 0.55rem',
                borderRadius: '6px',
                fontSize: '0.72rem',
                fontWeight: 600,
                border: '1px solid var(--border)',
                whiteSpace: 'nowrap',
              }}
            >
              {getLevelShortLabel(l.level)}
            </span>
            {Array.isArray(l.schools) && l.schools.length > 0 && (
              <div style={{ display: 'flex', gap: '0.2rem', flexWrap: 'wrap' }}>
                {l.schools.map((sc, scIdx) => (
                  <span
                    key={scIdx}
                    style={{
                      fontSize: '0.65rem',
                      color: 'var(--violet)',
                      background: 'rgba(99, 102, 241, 0.09)',
                      padding: '0.06rem 0.4rem',
                      borderRadius: '4px',
                      fontWeight: 600,
                    }}
                  >
                    {sc}
                  </span>
                ))}
              </div>
            )}
          </div>
        </td>

        {/* Type */}
        <td style={{ padding: '0.78rem 0.85rem' }}>
          <span
            style={{
              background: dtMeta.bg,
              color: dtMeta.color,
              padding: '0.24rem 0.65rem',
              borderRadius: '999px',
              fontSize: '0.72rem',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              display: 'inline-block',
            }}
          >
            {dtMeta.label}
          </span>
        </td>

        {/* Date Ajout */}
        <td style={{ padding: '0.78rem 0.85rem' }}>
          {formatDate(l.createdAt) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.14rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                {formatDate(l.createdAt)}
              </span>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-subtle)', fontWeight: 500 }}>
                {(() => {
                  try {
                    const diff = Math.floor((Date.now() - new Date(l.createdAt).getTime()) / 86400000);
                    if (diff <= 0) return "Aujourd'hui";
                    if (diff === 1) return 'Hier';
                    if (diff < 7) return `Il y a ${diff}j`;
                    if (diff < 30) return `Il y a ${Math.floor(diff / 7)} sem.`;
                    if (diff < 365) return `Il y a ${Math.floor(diff / 30)} mois`;
                    return `Il y a ${Math.floor(diff / 365)} an(s)`;
                  } catch { return ''; }
                })()}
              </span>
            </div>
          ) : (
            <span style={{ fontSize: '0.76rem', color: 'var(--text-subtle)' }}>—</span>
          )}
        </td>

        {/* Statut */}
        <td style={{ padding: '0.78rem 0.85rem' }}>
          {isLessonArchived(l) ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.26rem 0.65rem',
                borderRadius: '999px',
                fontSize: '0.71rem',
                fontWeight: 600,
                border: '1px solid rgba(245,158,11,0.3)',
                background: 'rgba(245,158,11,0.1)',
                color: '#d97706',
                whiteSpace: 'nowrap',
              }}
            >
              <Archive size={11} />
              Archivée
            </span>
          ) : (
            <button
              type="button"
              onClick={() => handleToggleStatus(l.id, l.isActive)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.26rem 0.68rem',
                borderRadius: '999px',
                fontSize: '0.71rem',
                fontWeight: 600,
                border: l.isActive ? '1px solid rgba(16,185,129,0.24)' : '1px solid rgba(239,68,68,0.24)',
                cursor: 'pointer',
                background: l.isActive ? 'rgba(16,185,129,0.09)' : 'rgba(239,68,68,0.09)',
                color: l.isActive ? 'var(--emerald)' : 'var(--danger)',
                whiteSpace: 'nowrap',
              }}
              title="Cliquer pour basculer le statut"
            >
              {l.isActive ? <CheckCircle size={11} /> : <XCircle size={11} />}
              {l.isActive ? 'Actif' : 'Masqué'}
            </button>
          )}
        </td>

        {/* Actions: 3 Clear Primary + Overflow Menu */}
        <td style={{ padding: '0.78rem 0.9rem', textAlign: 'right' }}>
          <div style={{ display: 'inline-flex', gap: '0.3rem', alignItems: 'center', justifyContent: 'flex-end' }}>
            <Link
              to={`/admin/lessons/${l.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="al-act-btn"
              title="Aperçu de la fiche"
            >
              <Eye size={14} />
            </Link>
            <Link
              to={`/admin/lessons/${l.id}/edit`}
              target="_blank"
              rel="noopener noreferrer"
              className="al-act-btn al-act-btn--edit"
              title="Modifier la fiche"
            >
              <Edit size={14} />
            </Link>
            <button
              type="button"
              onClick={() => handleQuickPrintLesson(l)}
              disabled={isPrinting}
              className="al-act-btn al-act-btn--pdf"
              title="Imprimer / Exporter en PDF (1 clic)"
            >
              {isPrinting ? <Loader2 size={14} className="spin" /> : <Printer size={14} />}
              <span style={{ fontSize: '0.71rem', fontWeight: 700 }}>PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => handleOpenRowMenu(e, l)}
              disabled={isDuplicating}
              className={`al-act-btn${openMenuState?.lesson?.id === l.id ? ' al-act-btn--active' : ''}`}
              title="Dupliquer, Traduire, QCM, Archiver, Supprimer"
              aria-label="Plus d'actions"
            >
              {isDuplicating ? <Loader2 size={14} className="spin" /> : <MoreVertical size={14} />}
            </button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div
      className="animate-fade-in"
      style={{
        maxWidth: '1240px',
        margin: '0 auto',
        position: 'relative',
        paddingBottom: isMobile ? (selectedLessonIds.length > 0 ? '8.5rem' : '4.5rem') : '2rem',
      }}
    >
      <div style={{ position: 'relative', zIndex: 1 }}>
        <style>{`
          .al-stat-pill {
            display: inline-flex;
            align-items: center;
            gap: 0.42rem;
            padding: 0.42rem 0.78rem;
            border-radius: 10px;
            border: 1px solid var(--border);
            background: var(--bg-card);
            color: var(--text-main);
            font-size: 0.78rem;
            font-weight: 600;
            cursor: pointer;
            transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.14s ease;
            white-space: nowrap;
          }
          .al-stat-pill:hover {
            border-color: rgba(99, 102, 241, 0.35);
            transform: translateY(-1px);
          }
          .al-dock {
            background: var(--bg-card);
            border: 1px solid var(--border);
            border-radius: 16px;
            padding: 0.85rem 1rem;
            box-shadow: var(--shadow-card);
            margin-bottom: 1.05rem;
            display: flex;
            flex-direction: column;
            gap: 0.68rem;
          }
          .al-search-input {
            width: 100%;
            box-sizing: border-box;
            padding: 0.58rem 2.1rem 0.58rem 2.5rem;
            background: var(--bg-glass);
            border: 1px solid var(--border);
            border-radius: 10px;
            color: var(--text-main);
            outline: none;
            font-size: 0.84rem;
            font-weight: 500;
            transition: border-color 0.18s ease, box-shadow 0.18s ease;
          }
          .al-search-input:focus {
            border-color: var(--violet);
            box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
          }
          .al-pill-rail {
            display: flex;
            align-items: center;
            gap: 0.38rem;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            width: 100%;
            padding: 1px 0;
          }
          .al-pill-rail::-webkit-scrollbar {
            display: none;
          }
          .al-filter-chip {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            padding: 0.3rem 0.68rem;
            border-radius: 999px;
            border: 1px solid var(--border);
            background: var(--bg-glass);
            color: var(--text-muted);
            font-size: 0.74rem;
            font-weight: 600;
            white-space: nowrap;
            cursor: pointer;
            transition: all 0.15s ease;
            flex-shrink: 0;
          }
          .al-filter-chip:hover {
            border-color: rgba(99, 102, 241, 0.38);
            color: var(--text-main);
          }
          .al-filter-chip--active {
            border-color: var(--violet);
            background: rgba(99, 102, 241, 0.1);
            color: var(--violet);
            font-weight: 700;
          }
          .al-act-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.28rem;
            height: 31px;
            min-width: 31px;
            padding: 0 0.48rem;
            border-radius: 8px;
            border: 1px solid var(--border);
            background: var(--bg-surface, var(--bg-card));
            color: var(--text-main);
            text-decoration: none;
            cursor: pointer;
            transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.12s ease;
          }
          .al-act-btn:hover {
            border-color: rgba(99, 102, 241, 0.4);
            transform: translateY(-1px);
          }
          .al-act-btn--edit {
            border-color: rgba(99, 102, 241, 0.28);
            color: var(--violet);
            background: rgba(99, 102, 241, 0.06);
          }
          .al-act-btn--pdf {
            border-color: rgba(15, 23, 42, 0.2);
            color: var(--text-main);
            background: rgba(15, 118, 110, 0.08);
            border-color: rgba(15, 118, 110, 0.28);
            color: #0f766e;
            padding: 0 0.58rem;
          }
          .al-act-btn--pdf:hover {
            background: rgba(15, 118, 110, 0.15);
            border-color: #0f766e;
          }
          .al-act-btn--active {
            border-color: var(--violet);
            background: rgba(99, 102, 241, 0.12);
            color: var(--violet);
          }
          .al-menu-item {
            width: 100%;
            display: flex;
            align-items: center;
            gap: 0.55rem;
            padding: 0.52rem 0.72rem;
            border: none;
            border-radius: 8px;
            background: transparent;
            color: var(--text-main);
            font-size: 0.8rem;
            font-weight: 500;
            text-align: left;
            cursor: pointer;
            transition: background-color 0.14s ease;
          }
          .al-menu-item:hover {
            background: var(--bg-glass);
          }
          .al-menu-item--danger {
            color: var(--danger);
          }
          .al-menu-item--danger:hover {
            background: rgba(239, 68, 68, 0.09);
          }
          .al-bento-card {
            background: var(--bg-card);
            border-radius: 16px;
            padding: 1.05rem 1.1rem 0.92rem;
            display: flex;
            flex-direction: column;
            gap: 0.65rem;
            position: relative;
            overflow: hidden;
            box-shadow: var(--shadow-card);
            transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
          }
          .al-bento-card:hover {
            transform: translateY(-2px);
            box-shadow: var(--shadow-lg);
          }
          .al-bento-card__strip {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 3px;
          }
          @media (max-width: 768px) {
            .al-dock {
              padding: 0.72rem !important;
              border-radius: 14px !important;
            }
            .al-search-input {
              font-size: 16px !important;
              padding-top: 0.62rem !important;
              padding-bottom: 0.62rem !important;
            }
            .al-filter-chip {
              min-height: 34px;
              padding: 0.34rem 0.72rem;
              font-size: 0.76rem;
            }
            .al-stat-pill {
              min-height: 36px;
              flex-shrink: 0;
            }
            .al-act-btn {
              height: 36px;
              min-width: 36px;
            }
            .al-menu-item {
              padding: 0.78rem 0.95rem;
              font-size: 0.9rem;
              font-weight: 600;
              border-radius: 11px;
            }
          }
        `}</style>

        {/* ── Single-Row Executive Header ── */}
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '1rem',
            flexWrap: 'wrap',
            gap: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.78rem', minWidth: 0 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #312e81, var(--violet))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 6px 16px rgba(79, 70, 229, 0.2)',
                flexShrink: 0,
              }}
            >
              <Library size={20} color="#fff" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                <h1
                  style={{
                    fontSize: isMobile ? '1.3rem' : '1.48rem',
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    margin: 0,
                    color: 'var(--text-main)',
                  }}
                >
                  Bibliothèque de Fiches
                </h1>
                <span
                  title="Base de données MySQL synchronisée"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '0.16rem 0.58rem',
                    borderRadius: '999px',
                    background: 'rgba(16, 185, 129, 0.09)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    color: '#059669',
                    fontSize: '0.71rem',
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                  {totalCount} actives
                </span>
                {syncSuccessMsg && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '0.16rem 0.55rem',
                      borderRadius: '999px',
                      background: 'rgba(99, 102, 241, 0.1)',
                      border: '1px solid rgba(99, 102, 241, 0.25)',
                      color: 'var(--violet)',
                      fontSize: '0.71rem',
                      fontWeight: 600,
                    }}
                  >
                    <CheckCircle size={11} /> {syncSuccessMsg}
                  </span>
                )}
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', margin: '0.14rem 0 0' }}>
                Cours, séries, devoirs et olympiades LaTeX prêts pour l&apos;impression PDF.
              </p>
            </div>
          </div>

          {/* Right Action Controls (Desktop inline | Mobile clean 2-row grid) */}
          <div
            style={
              isMobile
                ? { display: 'flex', flexDirection: 'column', gap: '0.45rem', width: '100%' }
                : { display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0, flexWrap: 'wrap' }
            }
          >
            {isMobile ? (
              <>
                <div style={{ display: 'flex', gap: '0.45rem', width: '100%' }}>
                  <button
                    type="button"
                    onClick={() => navigate('/admin/ai-lessons')}
                    className="btn"
                    style={{
                      flex: 1,
                      background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                      border: 'none',
                      color: '#fff',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.45rem',
                      padding: '0.64rem 0.95rem',
                      fontSize: '0.84rem',
                      borderRadius: '11px',
                      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
                      cursor: 'pointer',
                    }}
                  >
                    <PlusCircle size={16} />
                    <span>Générer une fiche (IA)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      fetchLessonsList(true);
                      fetchVitrineStatus();
                    }}
                    disabled={isRefreshing}
                    aria-label="Actualiser la base de données"
                    title="Actualiser"
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '11px',
                      background: 'var(--bg-card)',
                      color: 'var(--violet)',
                      border: '1px solid var(--border)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: isRefreshing ? 'wait' : 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <RotateCcw
                      size={16}
                      style={{ animation: isRefreshing ? 'spin 1s linear infinite' : 'none' }}
                    />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.45rem', width: '100%' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setGroupByLevel((prev) => !prev);
                      setCurrentPage(1);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '10px',
                      border: groupByLevel ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: groupByLevel ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-card)',
                      color: groupByLevel ? 'var(--violet)' : 'var(--text-main)',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    <Layers size={14} />
                    <span>{groupByLevel ? 'Groupé par niveau ✓' : 'Grouper par niveau'}</span>
                  </button>

                  <div style={{ display: 'flex', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '3px', gap: '2px' }}>
                    <button
                      type="button"
                      onClick={() => setViewMode('cards')}
                      title="Vue cartes"
                      style={{
                        padding: '0.38rem 0.65rem',
                        borderRadius: '7px',
                        border: 'none',
                        cursor: 'pointer',
                        background: viewMode === 'cards' ? 'var(--violet)' : 'transparent',
                        color: viewMode === 'cards' ? '#fff' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <LayoutGrid size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      title="Vue tableau"
                      style={{
                        padding: '0.38rem 0.65rem',
                        borderRadius: '7px',
                        border: 'none',
                        cursor: 'pointer',
                        background: viewMode === 'table' ? 'var(--violet)' : 'transparent',
                        color: viewMode === 'table' ? '#fff' : 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      <List size={15} />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    fetchLessonsList(true);
                    fetchVitrineStatus();
                  }}
                  disabled={isRefreshing}
                  title="Synchroniser immédiatement avec la base de données"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.52rem 0.85rem',
                    borderRadius: '10px',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    border: '1px solid var(--border)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: isRefreshing ? 'wait' : 'pointer',
                  }}
                >
                  <RotateCcw
                    size={14}
                    style={{
                      color: 'var(--violet)',
                      animation: isRefreshing ? 'spin 1s linear infinite' : 'none',
                    }}
                  />
                  <span>{isRefreshing ? 'Sync...' : 'Actualiser'}</span>
                </button>

                {/* Group by level toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setGroupByLevel((prev) => !prev);
                    setCurrentPage(1);
                  }}
                  title="Grouper les fiches par niveau scolaire"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.38rem',
                    padding: '0.52rem 0.82rem',
                    borderRadius: '10px',
                    border: groupByLevel ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                    background: groupByLevel ? 'rgba(99, 102, 241, 0.1)' : 'var(--bg-card)',
                    color: groupByLevel ? 'var(--violet)' : 'var(--text-main)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  <Layers size={14} />
                  <span>Grouper</span>
                </button>

                {/* View mode toggle */}
                <div style={{ display: 'flex', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '10px', padding: '3px', gap: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    title="Vue tableau"
                    style={{
                      padding: '0.38rem 0.55rem',
                      borderRadius: '7px',
                      border: 'none',
                      cursor: 'pointer',
                      background: viewMode === 'table' ? 'var(--violet)' : 'transparent',
                      color: viewMode === 'table' ? '#fff' : 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <List size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    title="Vue cartes"
                    style={{
                      padding: '0.38rem 0.55rem',
                      borderRadius: '7px',
                      border: 'none',
                      cursor: 'pointer',
                      background: viewMode === 'cards' ? 'var(--violet)' : 'transparent',
                      color: viewMode === 'cards' ? '#fff' : 'var(--text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <LayoutGrid size={15} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/admin/ai-lessons')}
                  className="btn"
                  style={{
                    background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                    border: 'none',
                    color: '#fff',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.42rem',
                    padding: '0.56rem 1.05rem',
                    fontSize: '0.82rem',
                    borderRadius: '10px',
                    boxShadow: '0 4px 14px rgba(15, 23, 42, 0.18)',
                    cursor: 'pointer',
                  }}
                >
                  <PlusCircle size={15} />
                  <span>Générer (IA)</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* ── Status Notifications ── */}
        {error && (
          <div style={{ background: 'rgba(239,68,68,0.09)', border: '1px solid var(--danger)', borderRadius: '11px', padding: '0.78rem 1rem', color: 'var(--danger)', marginBottom: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <AlertCircle size={17} />
            <p style={{ margin: 0, fontWeight: 600, fontSize: '0.84rem' }}>{error}</p>
          </div>
        )}
        {success && (
          <div style={{ background: 'rgba(16,185,129,0.09)', border: '1px solid var(--emerald)', borderRadius: '11px', padding: '0.78rem 1rem', color: 'var(--emerald)', marginBottom: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <CheckCircle size={17} />
            <p style={{ margin: 0, fontWeight: 600, fontSize: '0.84rem' }}>{success}</p>
          </div>
        )}

        {/* ── Compact Unified Mode & Status KPI Strip ── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
            marginBottom: '0.9rem',
          }}
        >
          {/* Active Library vs Archives Switcher (Full-width 50/50 on mobile) */}
          <div
            className="admin-archive-switcher"
            style={{
              display: isMobile ? 'grid' : 'inline-flex',
              gridTemplateColumns: isMobile ? '1fr 1fr' : undefined,
              width: isMobile ? '100%' : 'auto',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '3px',
              gap: '3px',
            }}
          >
            <button
              type="button"
              onClick={() => {
                handleSwitchArchiveView('active_lib');
                setCurrentPage(1);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: isMobile ? '0.52rem 0.6rem' : '0.44rem 0.85rem',
                borderRadius: '9px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: isMobile ? '0.78rem' : '0.8rem',
                background: archiveView === 'active_lib' ? 'var(--violet)' : 'transparent',
                color: archiveView === 'active_lib' ? '#ffffff' : 'var(--text-muted)',
              }}
            >
              <Library size={14} />
              <span>{isMobile ? 'Active' : 'Bibliothèque active'}</span>
              <span
                style={{
                  padding: '0.08rem 0.44rem',
                  borderRadius: '999px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  background: archiveView === 'active_lib' ? 'rgba(255,255,255,0.22)' : 'rgba(99,102,241,0.1)',
                  color: archiveView === 'active_lib' ? '#ffffff' : 'var(--violet)',
                }}
              >
                {totalCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleSwitchArchiveView('archived');
                setCurrentPage(1);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: isMobile ? '0.52rem 0.6rem' : '0.44rem 0.85rem',
                borderRadius: '9px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: isMobile ? '0.78rem' : '0.8rem',
                background: archiveView === 'archived' ? '#d97706' : 'transparent',
                color: archiveView === 'archived' ? '#ffffff' : 'var(--text-muted)',
              }}
            >
              <Archive size={14} />
              <span>Archives</span>
              <span
                style={{
                  padding: '0.08rem 0.44rem',
                  borderRadius: '999px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  background: archiveView === 'archived' ? 'rgba(255,255,255,0.25)' : 'rgba(245,158,11,0.14)',
                  color: archiveView === 'archived' ? '#ffffff' : '#d97706',
                }}
              >
                {archivedCount}
              </span>
            </button>
          </div>

          {/* Clickable Compact Status & Vitrine KPI Pills (Single swipeable rail on mobile) */}
          {archiveView === 'active_lib' && (
            <div className={isMobile ? 'al-pill-rail' : undefined} style={isMobile ? undefined : { display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="al-stat-pill"
                onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
                style={
                  statusFilter === 'all'
                    ? { borderColor: 'var(--violet)', background: 'rgba(99,102,241,0.08)', color: 'var(--violet)' }
                    : undefined
                }
              >
                <BookOpen size={13} />
                <span>Toutes</span>
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{totalCount}</strong>
              </button>

              <button
                type="button"
                className="al-stat-pill"
                onClick={() => { setStatusFilter((s) => (s === 'active' ? 'all' : 'active')); setCurrentPage(1); }}
                style={
                  statusFilter === 'active'
                    ? { borderColor: 'var(--emerald)', background: 'rgba(16,185,129,0.1)', color: 'var(--emerald)' }
                    : undefined
                }
              >
                <CheckCircle size={13} style={{ color: 'var(--emerald)' }} />
                <span>Actives</span>
                <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--emerald)' }}>{activeCount}</strong>
              </button>

              <button
                type="button"
                className="al-stat-pill"
                onClick={() => { setStatusFilter((s) => (s === 'inactive' ? 'all' : 'inactive')); setCurrentPage(1); }}
                style={
                  statusFilter === 'inactive'
                    ? { borderColor: 'var(--danger)', background: 'rgba(239,68,68,0.09)', color: 'var(--danger)' }
                    : undefined
                }
              >
                <XCircle size={13} style={{ color: inactiveCount > 0 ? 'var(--danger)' : 'var(--text-subtle)' }} />
                <span>Masquées</span>
                <strong style={{ fontVariantNumeric: 'tabular-nums', color: inactiveCount > 0 ? 'var(--danger)' : 'var(--text-subtle)' }}>{inactiveCount}</strong>
              </button>

              <button
                type="button"
                className="al-stat-pill"
                onClick={() => { setStatusFilter((s) => (s === 'vitrine' ? 'all' : 'vitrine')); setCurrentPage(1); }}
                style={
                  statusFilter === 'vitrine'
                    ? { borderColor: '#0f766e', background: 'rgba(13,148,136,0.1)', color: '#0f766e' }
                    : undefined
                }
                title="Filtrer uniquement les fiches publiées sur l'accueil public et l'espace élève"
              >
                <Globe size={13} style={{ color: '#0f766e' }} />
                <span>Vitrine</span>
                <strong style={{ fontVariantNumeric: 'tabular-nums', color: '#0f766e' }}>{vitrineCount}</strong>
              </button>
            </div>
          )}
        </div>

        {/* ── Archive Mode Banner ── */}
        {archiveView === 'archived' && (
          <div
            style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.28)',
              borderRadius: '12px',
              padding: '0.75rem 1rem',
              marginBottom: '0.95rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.82rem', color: 'var(--text-main)' }}>
              <Archive size={16} style={{ flexShrink: 0, color: '#d97706' }} />
              <span>
                <strong>Espace Archives</strong> — Fiches conservées en sécurité, masquées pour les élèves et restaurables en un clic.
              </span>
            </div>
            <button
              type="button"
              onClick={() => { handleSwitchArchiveView('active_lib'); setCurrentPage(1); }}
              style={{
                padding: '0.38rem 0.78rem',
                borderRadius: '8px',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontWeight: 600,
                fontSize: '0.77rem',
                cursor: 'pointer',
              }}
            >
              ← Bibliothèque active
            </button>
          </div>
        )}

        {/* ── Command Filter Dock + Quick Filter Pills ── */}
        <div className="al-dock">
          {/* Top Row: Search + Clean Sort + Reset */}
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: isMobile ? '1 1 100%' : '2 1 260px', minWidth: isMobile ? '100%' : '210px' }}>
              <Search size={15} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
              <input
                type="text"
                className="al-search-input"
                placeholder="Rechercher par titre, enseignant ou niveau..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => { setSearchTerm(''); setCurrentPage(1); }}
                  aria-label="Effacer"
                  style={{ position: 'absolute', right: '0.55rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'inline-flex', padding: '0.2rem' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Clean Sort Selector (Fixed width on desktop, flexible on mobile) */}
            <div style={{ position: 'relative', minWidth: isMobile ? '160px' : '205px', flex: isMobile ? '1 1 160px' : '0 1 220px' }}>
              <div
                style={{
                  position: 'absolute',
                  left: '0.78rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--violet)',
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <ArrowUpDown size={14} />
              </div>
              <select
                value={sortOrder}
                onChange={(e) => {
                  setSortOrder(e.target.value);
                  setCurrentPage(1);
                }}
                className="input-control"
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  width: '100%',
                  padding: '0.54rem 0.75rem 0.54rem 2.15rem',
                  borderRadius: '10px',
                  border: sortOrder !== 'newest' ? '1px solid rgba(99, 102, 241, 0.45)' : '1px solid var(--border)',
                  background: sortOrder !== 'newest' ? 'rgba(99, 102, 241, 0.06)' : 'var(--bg-glass)',
                }}
              >
                <option value="newest">Tri : Récents d&apos;abord</option>
                <option value="oldest">Tri : Anciens d&apos;abord</option>
                <option value="title_asc">Tri : Titre (A → Z)</option>
                <option value="level_asc">Tri : Par niveau</option>
              </select>
            </div>

            {/* Result Counter + Reset Button */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: isMobile ? 0 : 'auto' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                {filteredLessons.length} résultat{filteredLessons.length > 1 ? 's' : ''}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.36rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(239, 68, 68, 0.28)',
                    background: 'rgba(239, 68, 68, 0.07)',
                    color: 'var(--danger)',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <X size={12} />
                  <span>Réinitialiser</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Level Filter Pills (Live Counts) */}
          <div className="al-pill-rail">
            <button
              type="button"
              className={`al-filter-chip${selectedLevelFilter === 'Tous' ? ' al-filter-chip--active' : ''}`}
              onClick={() => { setSelectedLevelFilter('Tous'); setCurrentPage(1); }}
            >
              <span>Tous les niveaux</span>
              <span style={{ opacity: 0.78, fontVariantNumeric: 'tabular-nums' }}>({currentPool.length})</span>
            </button>
            {presentLevels.map((lvlId) => {
              const active = selectedLevelFilter === lvlId;
              return (
                <button
                  key={lvlId}
                  type="button"
                  className={`al-filter-chip${active ? ' al-filter-chip--active' : ''}`}
                  onClick={() => { setSelectedLevelFilter(active ? 'Tous' : lvlId); setCurrentPage(1); }}
                >
                  <span>{getLevelShortLabel(lvlId)}</span>
                  <span style={{ opacity: 0.78, fontVariantNumeric: 'tabular-nums' }}>({levelCounts[lvlId] || 0})</span>
                </button>
              );
            })}
          </div>

          {/* Quick DocType Filter Pills (Live Counts with Color Dots) */}
          <div className="al-pill-rail">
            <button
              type="button"
              className={`al-filter-chip${selectedDocTypeFilter === 'Tous' ? ' al-filter-chip--active' : ''}`}
              onClick={() => { setSelectedDocTypeFilter('Tous'); setCurrentPage(1); }}
            >
              <span>Tous les types</span>
            </button>
            {DOC_TYPE_PILLS.filter((p) => (docTypeCounts[p.id] || 0) > 0 || selectedDocTypeFilter === p.id).map((pill) => {
              const active = selectedDocTypeFilter === pill.id;
              const cnt = docTypeCounts[pill.id] || 0;
              return (
                <button
                  key={pill.id}
                  type="button"
                  className={`al-filter-chip${active ? ' al-filter-chip--active' : ''}`}
                  onClick={() => { setSelectedDocTypeFilter(active ? 'Tous' : pill.id); setCurrentPage(1); }}
                  style={
                    active
                      ? { borderColor: pill.color, background: `${pill.color}16`, color: pill.color }
                      : undefined
                  }
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: pill.color, flexShrink: 0 }} />
                  <span>{pill.label}</span>
                  <span style={{ opacity: 0.78, fontVariantNumeric: 'tabular-nums' }}>({cnt})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Lessons List (Grouped by Level OR Paginated Table/Cards) ── */}
        <div className={viewMode === 'cards' || groupByLevel ? '' : 'glass-panel'} style={viewMode === 'cards' || groupByLevel ? {} : { overflow: 'hidden', padding: 0 }}>
          {loadingLessons ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '4rem 0', color: 'var(--text-muted)' }}>
              <div style={{ width: 38, height: 38, borderRadius: '50%', border: '3px solid rgba(99,102,241,0.12)', borderTop: '3px solid var(--violet)', animation: 'spinList 1s linear infinite', marginBottom: '0.9rem' }} />
              <p style={{ margin: 0, fontSize: '0.86rem' }}>Chargement des fiches de cours...</p>
              <style>{`@keyframes spinList { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
            </div>
          ) : filteredLessons.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3.5rem 1.8rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              {archiveView === 'archived' ? (
                <>
                  <Archive size={40} style={{ margin: '0 auto 0.85rem', opacity: 0.35, display: 'block', color: '#d97706' }} />
                  <p style={{ fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>Aucune fiche archivée pour le moment.</p>
                  <p style={{ fontSize: '0.83rem', marginTop: '0.28rem' }}>
                    {hasActiveFilters
                      ? 'Aucun résultat dans les archives pour ces filtres.'
                      : 'Utilisez le menu ⋮ d’une fiche pour l’archiver sans la supprimer.'}
                  </p>
                </>
              ) : (
                <>
                  <BookOpen size={40} style={{ margin: '0 auto 0.85rem', opacity: 0.3, display: 'block' }} />
                  <p style={{ fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>Aucune fiche trouvée.</p>
                  <p style={{ fontSize: '0.83rem', marginTop: '0.28rem' }}>
                    {hasActiveFilters
                      ? 'Essayez de réinitialiser vos filtres de recherche.'
                      : 'Générez votre première fiche de cours à l’aide de l’IA.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      style={{
                        marginTop: '0.75rem',
                        padding: '0.45rem 0.9rem',
                        borderRadius: '9px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--violet)',
                        fontWeight: 600,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      Réinitialiser les filtres
                    </button>
                  )}
                </>
              )}
            </div>
          ) : groupByLevel ? (
            /* ────────────── GROUPED BY LEVEL VIEW (Accordion Table or Cards) ────────────── */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {groupedLessons.map((grp) => {
                const isCollapsed = Boolean(collapsedLevels[grp.levelKey]);
                const grpIds = grp.items.map((it) => it.id);
                const allGrpSelected = grpIds.length > 0 && grpIds.every((id) => selectedLessonIds.includes(id));
                const someGrpSelected = grpIds.some((id) => selectedLessonIds.includes(id)) && !allGrpSelected;

                return (
                  <div
                    key={grp.levelKey}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      borderRadius: '15px',
                      overflow: 'hidden',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div
                      onClick={() => toggleGroupCollapse(grp.levelKey)}
                      style={{
                        padding: '0.72rem 1rem',
                        background: 'var(--bg-surface, var(--bg-glass))',
                        borderBottom: isCollapsed ? 'none' : '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                        <input
                          type="checkbox"
                          checked={allGrpSelected}
                          ref={(el) => { if (el) el.indeterminate = someGrpSelected; }}
                          onChange={() => handleToggleSelectGroup(grp.items)}
                          onClick={(e) => e.stopPropagation()}
                          style={{ width: '15px', height: '15px', accentColor: 'var(--violet)', cursor: 'pointer' }}
                          title="Sélectionner toutes les fiches de ce niveau"
                        />
                        {isCollapsed ? <ChevronRight size={16} style={{ color: 'var(--text-muted)' }} /> : <ChevronDown size={16} style={{ color: 'var(--violet)' }} />}
                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                          {grp.label}
                        </span>
                        <span
                          style={{
                            padding: '0.12rem 0.55rem',
                            borderRadius: '999px',
                            background: 'rgba(99, 102, 241, 0.1)',
                            color: 'var(--violet)',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {grp.items.length} fiche{grp.items.length > 1 ? 's' : ''}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                        {isCollapsed ? 'Déplier' : 'Replier'}
                      </span>
                    </div>

                    {!isCollapsed && (
                      viewMode === 'cards' ? (
                        <div
                          style={{
                            padding: '0.9rem',
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 275px), 1fr))',
                            gap: '0.9rem',
                          }}
                        >
                          {grp.items.map(renderLessonCard)}
                        </div>
                      ) : (
                        <div style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '820px', fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}>
                            <thead>
                              <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border)' }}>
                                <th style={{ width: '44px', padding: '0.68rem 0.75rem' }} />
                                <th style={{ padding: '0.68rem 0.9rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Fiche de Cours</th>
                                <th style={{ padding: '0.68rem 0.85rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Niveau</th>
                                <th style={{ padding: '0.68rem 0.85rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Type</th>
                                <th style={{ padding: '0.68rem 0.85rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Date</th>
                                <th style={{ padding: '0.68rem 0.85rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Statut</th>
                                <th style={{ padding: '0.68rem 0.9rem', fontWeight: 600, fontSize: '0.7rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'right' }}>Actions</th>
                              </tr>
                            </thead>
                            <tbody>{grp.items.map(renderLessonRow)}</tbody>
                          </table>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          ) : viewMode === 'cards' ? (
            /* ────────────── PAGINATED CARD GRID VIEW ────────────── */
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: '1rem',
              }}
            >
              {paginatedLessons.map(renderLessonCard)}
            </div>
          ) : (
            /* ────────────── PAGINATED TABLE VIEW ────────────── */
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '840px', fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.025)', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ width: '44px', padding: '0.8rem 0.75rem', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        ref={(el) => { if (el) el.indeterminate = isSomeSelected; }}
                        onChange={handleToggleSelectAll}
                        style={{ width: '15px', height: '15px', accentColor: 'var(--violet)', cursor: 'pointer' }}
                        title={isAllSelected ? 'Tout désélectionner sur cette page' : 'Tout sélectionner sur cette page'}
                      />
                    </th>
                    <th style={{ padding: '0.8rem 0.9rem', fontWeight: 600, fontSize: '0.71rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Fiche de Cours</th>
                    <th style={{ padding: '0.8rem 0.85rem', fontWeight: 600, fontSize: '0.71rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Niveau / Classe</th>
                    <th style={{ padding: '0.8rem 0.85rem', fontWeight: 600, fontSize: '0.71rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Type</th>
                    <th
                      onClick={() => { setSortOrder((s) => (s === 'newest' ? 'oldest' : 'newest')); setCurrentPage(1); }}
                      style={{
                        padding: '0.8rem 0.85rem',
                        fontWeight: 600,
                        fontSize: '0.71rem',
                        color: sortOrder === 'newest' || sortOrder === 'oldest' ? 'var(--violet)' : 'var(--text-subtle)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        cursor: 'pointer',
                        userSelect: 'none',
                        whiteSpace: 'nowrap',
                      }}
                      title="Cliquer pour inverser le tri par date"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Calendar size={12} />
                        Date ajout
                        {(sortOrder === 'newest' || sortOrder === 'oldest') && (
                          <span style={{ fontSize: '0.64rem', fontWeight: 800 }}>{sortOrder === 'newest' ? '▼' : '▲'}</span>
                        )}
                      </span>
                    </th>
                    <th style={{ padding: '0.8rem 0.85rem', fontWeight: 600, fontSize: '0.71rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Statut</th>
                    <th style={{ padding: '0.8rem 0.9rem', fontWeight: 600, fontSize: '0.71rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>{paginatedLessons.map(renderLessonRow)}</tbody>
              </table>
            </div>
          )}
        </div>

        {/* ── Smart Pagination Footer (Standard Ungrouped Mode) ── */}
        {!loadingLessons && !groupByLevel && filteredLessons.length > 0 && (
          <div
            style={{
              marginTop: '0.9rem',
              padding: isMobile ? '0.78rem 0.85rem' : '0.68rem 1rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '13px',
              display: 'flex',
              flexDirection: isMobile ? 'column' : 'row',
              alignItems: isMobile ? 'stretch' : 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: isMobile ? 'space-between' : 'flex-start', gap: '0.65rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
                Affichage{' '}
                <strong style={{ color: 'var(--text-main)' }}>
                  {pageStartIdx + 1}–{Math.min(pageStartIdx + effectivePageSize, filteredLessons.length)}
                </strong>{' '}
                sur <strong style={{ color: 'var(--text-main)' }}>{filteredLessons.length}</strong> fiches
              </span>

              <select
                value={String(pageSize)}
                onChange={(e) => {
                  const val = e.target.value;
                  setPageSize(val === 'all' ? 'all' : Number(val));
                  setCurrentPage(1);
                }}
                className="input-control"
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  padding: '0.28rem 0.55rem',
                  borderRadius: '8px',
                  width: 'auto',
                  minWidth: '108px',
                }}
              >
                <option value="20">20 / page</option>
                <option value="25">25 / page</option>
                <option value="50">50 / page</option>
                <option value="100">100 / page</option>
                <option value="all">Tout afficher</option>
              </select>
            </div>

            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: isMobile ? 'center' : 'flex-end', gap: '0.32rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="al-act-btn"
                  style={{ padding: '0 0.6rem', opacity: safePage <= 1 ? 0.4 : 1, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}
                >
                  <ChevronLeft size={14} />
                  {!isMobile && <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>Préc.</span>}
                </button>

                {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                  .reduce((acc, p, idx, arr) => {
                    if (idx > 0 && p - arr[idx - 1] > 1) acc.push('ellipsis-' + p);
                    acc.push(p);
                    return acc;
                  }, [])
                  .map((token) =>
                    typeof token === 'string' ? (
                      <span key={token} style={{ padding: '0 0.25rem', color: 'var(--text-subtle)', fontSize: '0.78rem' }}>…</span>
                    ) : (
                      <button
                        key={token}
                        type="button"
                        onClick={() => setCurrentPage(token)}
                        style={{
                          minWidth: '30px',
                          height: '30px',
                          borderRadius: '8px',
                          border: token === safePage ? '1px solid var(--violet)' : '1px solid var(--border)',
                          background: token === safePage ? 'var(--violet)' : 'var(--bg-surface, var(--bg-card))',
                          color: token === safePage ? '#fff' : 'var(--text-main)',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          fontVariantNumeric: 'tabular-nums',
                          cursor: 'pointer',
                        }}
                      >
                        {token}
                      </button>
                    )
                  )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="al-act-btn"
                  style={{ padding: '0 0.6rem', opacity: safePage >= totalPages ? 0.4 : 1, cursor: safePage >= totalPages ? 'not-allowed' : 'pointer' }}
                >
                  {!isMobile && <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>Suiv.</span>}
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        )}

      </div>

      {/* ── Overflow Action Menu: Native Bottom Sheet on Mobile | Unclippable Popover on Desktop ── */}
      {openMenuState?.lesson && (
        isMobile ? (
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setOpenMenuState(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10050,
              background: 'rgba(15, 23, 42, 0.52)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '520px',
                background: 'var(--bg-card)',
                borderTop: '1px solid var(--border)',
                borderRadius: '20px 20px 0 0',
                padding: '0.65rem 0.9rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
                boxShadow: '0 -12px 40px rgba(15, 23, 42, 0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.28rem',
              }}
            >
              <div style={{ width: '38px', height: '4px', borderRadius: '999px', background: 'var(--border)', margin: '0 auto 0.55rem' }} />
              <div style={{ padding: '0.15rem 0.45rem 0.65rem', borderBottom: '1px solid var(--border)', marginBottom: '0.25rem' }}>
                <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.35 }}>
                  {openMenuState.lesson.title}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.18rem' }}>
                  {getLevelShortLabel(openMenuState.lesson.level)} · {getLessonDocMeta(openMenuState.lesson).label}
                </div>
              </div>

              <button
                type="button"
                className="al-menu-item"
                onClick={() => handleDuplicateLesson(openMenuState.lesson)}
              >
                <Copy size={17} style={{ color: '#0f766e' }} />
                <span>Dupliquer la fiche</span>
              </button>

              <button
                type="button"
                className="al-menu-item"
                onClick={() => {
                  const target = openMenuState.lesson;
                  setOpenMenuState(null);
                  setShowTranslateModal(target);
                }}
              >
                <Languages size={17} style={{ color: '#2563eb' }} />
                <span>Traduire (IA Ar / Fr)</span>
              </button>

              <button
                type="button"
                className="al-menu-item"
                onClick={() => {
                  const target = openMenuState.lesson;
                  setOpenMenuState(null);
                  handleGenerateQcmFromLesson(target);
                }}
              >
                <HelpCircle size={17} style={{ color: '#d97706' }} />
                <span>Générer QCM (IA)</span>
              </button>

              <button
                type="button"
                className="al-menu-item"
                disabled={archivingLessonId === openMenuState.lesson.id}
                onClick={() => {
                  const target = openMenuState.lesson;
                  setOpenMenuState(null);
                  handleToggleArchive(target.id, !isLessonArchived(target));
                }}
              >
                {isLessonArchived(openMenuState.lesson) ? (
                  <>
                    <ArchiveRestore size={17} style={{ color: 'var(--emerald)' }} />
                    <span>Restaurer la fiche</span>
                  </>
                ) : (
                  <>
                    <Archive size={17} style={{ color: '#d97706' }} />
                    <span>Archiver la fiche</span>
                  </>
                )}
              </button>

              <div style={{ height: '1px', background: 'var(--border)', margin: '0.25rem 0.2rem' }} />

              <button
                type="button"
                className="al-menu-item al-menu-item--danger"
                onClick={() => {
                  const targetId = openMenuState.lesson.id;
                  setOpenMenuState(null);
                  setShowConfirmDelete(targetId);
                }}
              >
                <Trash2 size={17} />
                <span>Supprimer définitivement</span>
              </button>

              <button
                type="button"
                onClick={() => setOpenMenuState(null)}
                style={{
                  marginTop: '0.45rem',
                  width: '100%',
                  padding: '0.7rem',
                  borderRadius: '11px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-glass)',
                  color: 'var(--text-main)',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${openMenuState.top}px`,
              left: `${openMenuState.left}px`,
              width: '216px',
              zIndex: 10050,
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '0.38rem',
              boxShadow: '0 14px 36px rgba(15, 23, 42, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
            }}
          >
            <button
              type="button"
              className="al-menu-item"
              onClick={() => handleDuplicateLesson(openMenuState.lesson)}
            >
              <Copy size={14} style={{ color: '#0f766e' }} />
              <span>Dupliquer la fiche</span>
            </button>

            <button
              type="button"
              className="al-menu-item"
              onClick={() => {
                const target = openMenuState.lesson;
                setOpenMenuState(null);
                setShowTranslateModal(target);
              }}
            >
              <Languages size={14} style={{ color: '#2563eb' }} />
              <span>Traduire (IA Ar / Fr)</span>
            </button>

            <button
              type="button"
              className="al-menu-item"
              onClick={() => {
                const target = openMenuState.lesson;
                setOpenMenuState(null);
                handleGenerateQcmFromLesson(target);
              }}
            >
              <HelpCircle size={14} style={{ color: '#d97706' }} />
              <span>Générer QCM (IA)</span>
            </button>

            <button
              type="button"
              className="al-menu-item"
              disabled={archivingLessonId === openMenuState.lesson.id}
              onClick={() => {
                const target = openMenuState.lesson;
                setOpenMenuState(null);
                handleToggleArchive(target.id, !isLessonArchived(target));
              }}
            >
              {isLessonArchived(openMenuState.lesson) ? (
                <>
                  <ArchiveRestore size={14} style={{ color: 'var(--emerald)' }} />
                  <span>Restaurer la fiche</span>
                </>
              ) : (
                <>
                  <Archive size={14} style={{ color: '#d97706' }} />
                  <span>Archiver la fiche</span>
                </>
              )}
            </button>

            <div style={{ height: '1px', background: 'var(--border)', margin: '0.22rem 0.35rem' }} />

            <button
              type="button"
              className="al-menu-item al-menu-item--danger"
              onClick={() => {
                const targetId = openMenuState.lesson.id;
                setOpenMenuState(null);
                setShowConfirmDelete(targetId);
              }}
            >
              <Trash2 size={14} />
              <span>Supprimer définitivement</span>
            </button>
          </div>
        )
      )}

      {/* ── FLOATING BULK ACTION BAR ── */}
      {selectedLessonIds.length > 0 && (
        <div className="floating-bulk-bar" style={{
          position: 'fixed',
          bottom: isMobile ? 'calc(4.85rem + env(safe-area-inset-bottom, 0px))' : '2rem',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          background: 'var(--surface-1, rgba(21, 26, 36, 0.94))',
          backdropFilter: 'blur(20px) saturate(160%)',
          WebkitBackdropFilter: 'blur(20px) saturate(160%)',
          border: '1px solid var(--border-hover, rgba(139, 146, 246, 0.35))',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(139, 146, 246, 0.18)',
          borderRadius: '16px',
          padding: isMobile ? '0.6rem 0.85rem' : '0.65rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          gap: isMobile ? '0.55rem' : '0.85rem',
          maxWidth: '94vw',
          flexWrap: 'wrap',
          color: 'var(--text-main)'
        }}>
          {/* Badge with count */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderRight: '1px solid var(--border)', paddingRight: '0.85rem' }}>
            <span style={{
              background: 'var(--btn-primary-bg, linear-gradient(135deg, var(--violet), #8b5cf6))',
              color: '#ffffff',
              borderRadius: '8px',
              padding: '0.2rem 0.6rem',
              fontSize: '0.8rem',
              fontWeight: 900
            }}>
              {selectedLessonIds.length}
            </span>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-main)', fontWeight: 700 }}>
              sélectionnée{selectedLessonIds.length > 1 ? 's' : ''}
            </span>
          </div>

          {/* Bulk Edit Button */}
          <button
            type="button"
            onClick={() => setShowBulkEditModal(true)}
            disabled={isBulkProcessing}
            style={{
              background: 'linear-gradient(135deg, var(--violet), #8b5cf6)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.45rem 0.95rem',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)'
            }}
          >
            <Edit3 size={14} />
            <span>Modifier en masse (Bulk Edit)</span>
          </button>

          {/* Bulk Download Button */}
          <button
            type="button"
            onClick={() => setShowBulkDownloadModal(true)}
            disabled={isBulkProcessing || isBulkDownloading}
            style={{
              background: 'linear-gradient(135deg, #0284c7, #2563eb)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '0.45rem 0.95rem',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.35)',
              transition: 'all 0.15s ease'
            }}
            title="Télécharger les fiches sélectionnées (JSON ou PDF)"
          >
            {isBulkDownloading ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            <span>Télécharger ({selectedLessonIds.length})</span>
          </button>

          {/* Bulk Activate / Deactivate (only in active library) */}
          {archiveView === 'active_lib' && (
            <>
              <button
                type="button"
                onClick={() => handleBulkToggleStatus(true)}
                disabled={isBulkProcessing}
                style={{
                  background: 'rgba(16, 185, 129, 0.15)',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  color: '#34d399',
                  borderRadius: '8px',
                  padding: '0.45rem 0.8rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <CheckCircle size={13} />
                <span>Activer</span>
              </button>

              <button
                type="button"
                onClick={() => handleBulkToggleStatus(false)}
                disabled={isBulkProcessing}
                style={{
                  background: 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  color: '#fbbf24',
                  borderRadius: '8px',
                  padding: '0.45rem 0.8rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem'
                }}
              >
                <XCircle size={13} />
                <span>Masquer</span>
              </button>
            </>
          )}

          {/* Bulk Archive / Restore */}
          <button
            type="button"
            onClick={() => handleBulkArchive(archiveView !== 'archived')}
            disabled={isBulkProcessing}
            style={{
              background: archiveView === 'archived' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(245, 158, 11, 0.18)',
              border: archiveView === 'archived' ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
              color: archiveView === 'archived' ? '#34d399' : '#fbbf24',
              borderRadius: '8px',
              padding: '0.45rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem'
            }}
          >
            {archiveView === 'archived' ? <ArchiveRestore size={14} /> : <Archive size={14} />}
            <span>{archiveView === 'archived' ? 'Restaurer' : 'Archiver'}</span>
          </button>

          {/* Bulk Delete */}
          <button
            type="button"
            onClick={() => setShowConfirmBulkDelete(true)}
            disabled={isBulkProcessing}
            style={{
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#f87171',
              borderRadius: '8px',
              padding: '0.45rem 0.8rem',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem'
            }}
          >
            <Trash2 size={13} />
            <span>Supprimer</span>
          </button>

          {/* Clear selection */}
          <button
            type="button"
            onClick={handleClearSelection}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              padding: '0.35rem',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center'
            }}
            title="Désélectionner tout"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── Bulk Download Modal ── */}
      {showBulkDownloadModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
          backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 99999, padding: '1rem'
        }}>
          <div className="glass-panel" style={{
            maxWidth: '560px', width: '100%', padding: '1.75rem',
            background: 'var(--bg-surface, #1e293b)',
            borderRadius: '20px',
            border: '1px solid rgba(255,255,255,0.15)',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)'
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{
                  width: '38px', height: '38px', borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.15)', border: '1px solid rgba(59, 130, 246, 0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#60a5fa'
                }}>
                  <Download size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main, #ffffff)' }}>
                    Télécharger les fiches sélectionnées
                  </h3>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #94a3b8)', marginTop: '0.2rem' }}>
                    {selectedLessonIds.length} fiche{selectedLessonIds.length > 1 ? 's' : ''} sélectionnée{selectedLessonIds.length > 1 ? 's' : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkDownloadModal(false)}
                disabled={isBulkDownloading}
                style={{
                  background: 'rgba(255,255,255,0.06)', border: 'none', color: 'rgba(255,255,255,0.6)',
                  borderRadius: '8px', padding: '0.4rem', cursor: 'pointer', display: 'flex'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* List preview of selected fiches */}
            <div style={{
              maxHeight: '140px', overflowY: 'auto', marginBottom: '1.25rem',
              padding: '0.6rem 0.8rem', background: 'rgba(0,0,0,0.25)',
              borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)'
            }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-subtle, #94a3b8)', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Aperçu des éléments sélectionnés :
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {lessons
                  .filter(l => selectedLessonIds.includes(l.id))
                  .slice(0, 6)
                  .map(l => (
                    <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-main, #ffffff)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '340px' }}>
                        {l.title}
                      </span>
                      <span style={{ fontSize: '0.7rem', padding: '0.1rem 0.5rem', borderRadius: '12px', background: 'rgba(99,102,241,0.15)', color: '#818cf8', fontWeight: 600, flexShrink: 0 }}>
                        {getLevelLabel(l.level)}
                      </span>
                    </div>
                  ))}
                {selectedLessonIds.length > 6 && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted, #94a3b8)', fontStyle: 'italic', marginTop: '0.2rem' }}>
                    + {selectedLessonIds.length - 6} autre(s) fiche(s)...
                  </div>
                )}
              </div>
            </div>

            {/* Download Options Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.85rem', marginBottom: '1.25rem' }}>
              {/* Option 1: JSON */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.6)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                borderRadius: '12px', padding: '1rem',
                display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.4rem' }}>
                    <FileCode size={18} color="#60a5fa" />
                    <span style={{ fontWeight: 800, fontSize: '0.9rem', color: '#60a5fa' }}>Format JSON</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.74rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.45 }}>
                    Export complet des cours, exercices, formules LaTeX et solutions. Idéal pour sauvegarde et import.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBulkDownloadJSON}
                  disabled={isBulkDownloading}
                  style={{
                    background: 'linear-gradient(135deg, #0284c7, #2563eb)',
                    color: '#ffffff', border: 'none', borderRadius: '8px',
                    padding: '0.55rem', fontWeight: 800, fontSize: '0.8rem',
                    cursor: isBulkDownloading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: '0.4rem', opacity: isBulkDownloading ? 0.7 : 1
                  }}
                >
                  {isBulkDownloading ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                  <span>Télécharger JSON</span>
                </button>
              </div>

              {/* Option 2: PDF */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.6)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                borderRadius: '12px', padding: '1rem',
                display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.4rem' }}>
                    <Printer size={18} color="#f59e0b" />
                    <span style={{ fontWeight: 800, fontSize: '0.9rem', color: '#fbbf24' }}>Format PDF</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.74rem', color: 'rgba(255,255,255,0.7)', lineHeight: 1.45 }}>
                    Génération haute fidélité prête pour impression ou enregistrement PDF avec mise en page marocaine.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBulkDownloadPDF}
                  disabled={isBulkDownloading}
                  style={{
                    background: 'linear-gradient(135deg, #d97706, #b45309)',
                    color: '#ffffff', border: 'none', borderRadius: '8px',
                    padding: '0.55rem', fontWeight: 800, fontSize: '0.8rem',
                    cursor: isBulkDownloading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: '0.4rem', opacity: isBulkDownloading ? 0.7 : 1
                  }}
                >
                  {isBulkDownloading ? <Loader2 size={13} className="spin" /> : <Printer size={13} />}
                  <span>Imprimer / PDF</span>
                </button>
              </div>
            </div>

            {/* Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setShowBulkDownloadModal(false)}
                disabled={isBulkDownloading}
                className="btn-outline"
                style={{ padding: '0.45rem 1rem', fontSize: '0.82rem' }}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Edit Modal ── */}
      <LessonBulkEditModal
        isOpen={showBulkEditModal}
        onClose={() => setShowBulkEditModal(false)}
        selectedCount={selectedLessonIds.length}
        availableClasses={classes}
        onApply={handleApplyBulkEdit}
        loading={isBulkProcessing}
      />

      {/* ── Confirmation Modal for Bulk Deletion ── */}
      {showConfirmBulkDelete && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)',
          backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 99999, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ maxWidth: '440px', width: '100%', padding: '2rem', textAlign: 'center' }}>
            <Trash2 size={44} style={{ color: 'var(--danger)', margin: '0 auto 1.25rem', display: 'block' }} />
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 0.5rem 0' }}>
              Suppression en masse ({selectedLessonIds.length} fiches)
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', lineHeight: 1.5, margin: '0 0 2rem 0' }}>
              Êtes-vous sûr de vouloir supprimer définitivement ces <strong>{selectedLessonIds.length} fiches de cours</strong> ? Cette action est irréversible.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => setShowConfirmBulkDelete(false)}
                disabled={isBulkProcessing}
                className="btn-outline"
                style={{ flex: 1, padding: '0.75rem' }}
              >
                Annuler
              </button>
              <button
                onClick={handleBulkDelete}
                disabled={isBulkProcessing}
                className="btn"
                style={{ flex: 1, padding: '0.75rem', background: 'linear-gradient(135deg, var(--danger) 0%, #b91c1c 100%)', border: 'none' }}
              >
                {isBulkProcessing ? 'Suppression...' : `Supprimer (${selectedLessonIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Traduction IA ── */}
      {showTranslateModal && (
        <TranslateModal
          lesson={showTranslateModal}
          onClose={() => setShowTranslateModal(null)}
          onSuccess={({ language }) => {
            setShowTranslateModal(null);
            fetchLessonsList(); // Refresh the list to show the new translated lesson
            setSuccess(
              language === 'ar'
                ? '✅ Version arabe générée avec succès ! Vous pouvez la consulter dans la liste.'
                : `✅ La version traduite a été créée avec succès !`
            );
            setTimeout(() => setSuccess(''), 5000);
          }}
        />
      )}

      {/* ── Confirmation Modal for Deletion ── */}
      {showConfirmDelete && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', zIndex: 9999, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ maxWidth: '420px', width: '100%', padding: '2rem', textAlign: 'center' }}>
            <Trash2 size={44} style={{ color: 'var(--danger)', margin: '0 auto 1.25rem', display: 'block' }} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.5rem 0' }}>Confirmer la suppression</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', lineHeight: 1.5, margin: '0 0 2rem 0' }}>
              Êtes-vous sûr de vouloir supprimer définitivement cette fiche de cours ? Cette action est irréversible et retirera le cours de la base de données.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => setShowConfirmDelete(null)}
                className="btn-outline"
                style={{ flex: 1, padding: '0.75rem' }}
              >
                Annuler
              </button>
              <button
                onClick={handleDeleteLesson}
                className="btn"
                style={{ flex: 1, padding: '0.75rem', background: 'linear-gradient(135deg, var(--danger) 0%, #b91c1c 100%)', border: 'none' }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {generatingQcmLessonId && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%',
          background: 'rgba(9, 9, 11, 0.7)', backdropFilter: 'blur(5px)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999, color: 'white'
        }}>
          <div style={{ width: 60, height: 60, borderRadius: '50%', border: '4px solid rgba(16, 185, 129, 0.1)', borderTop: '4px solid var(--emerald)', animation: 'spinList 1s linear infinite', marginBottom: '1.5rem' }} />
          <h3 style={{ margin: 0, fontWeight: 800 }}>Génération du QCM de 20 questions par l'IA...</h3>
          <p style={{ margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'rgba(255,255,255,0.7)', maxWidth: '400px', textAlign: 'center' }}>
            L'IA analyse le contenu de la fiche de cours pour formuler des questions à choix multiples de haute qualité avec corrections détaillées en LaTeX. Cela peut prendre environ 30 secondes.
          </p>
        </div>
      )}

    </div>
  );
}
