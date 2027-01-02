import { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import {
  Library,
  Eye,
  EyeOff,
  Edit,
  X,
  FileText,
  CheckCircle2,
  Download,
  Search,
  BookOpen,
  Trash2,
  Archive,
  MoreVertical,
  Calendar,
  Layers,
  Sparkles,
  RotateCcw,
  Plus,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  FileCheck,
  LayoutGrid,
  List,
  Camera,
  Copy,
  Shuffle,
  CheckSquare,
  Square,
  ArrowUpDown,
  FolderTree,
  Crown,
  Unlock,
  Loader2,
  Scale,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { generateEbookHTML, openPrintWindow } from '../utils/generateExamPDF';
import { generateAnswerSheet } from '../utils/generateAnswerSheet';
import { getLevelDisplayName, mapLegacySchoolToLevel } from '../utils/levelHelpers';
import ExamQuickPreviewDrawer from '../components/ExamQuickPreviewDrawer';
import QcmScoringModal from '../components/QcmScoringModal';
import QcmPrintStudioModal from '../components/QcmPrintStudioModal';
import { resolveExamScoring, formatScoringRule } from '../utils/qcmScoring';

const PAGE_SIZE = 15;

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= breakpoint);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [breakpoint]);
  return isMobile;
}

// Canonical tier helpers — ensures legacy difficulty values ('Moyen', etc.) count as Gratuit
const isExamPremium = (exam) => exam?.tier === 'premium';

const getExamDifficulty = (exam) => {
  if (exam?.difficulty) return exam.difficulty;
  if (exam?.tier && exam.tier !== 'freemium' && exam.tier !== 'premium') return exam.tier;
  return null;
};

const isAiGeneratedExam = (exam) =>
  Boolean(exam?.difficulty) ||
  (exam?.tier && exam.tier !== 'freemium' && exam.tier !== 'premium') ||
  /^QCM\s*:/i.test(String(exam?.name || '').trim());

function formatRelativeDate(isoStr) {
  if (!isoStr) return '';
  const ts = new Date(isoStr).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffDays = Math.floor((Date.now() - ts) / 86400000);
  if (diffDays <= 0) return "Aujourd'hui";
  if (diffDays === 1) return 'Hier';
  if (diffDays < 7) return `Il y a ${diffDays}j`;
  if (diffDays < 30) return `Il y a ${Math.floor(diffDays / 7)} sem.`;
  if (diffDays < 365) return `Il y a ${Math.floor(diffDays / 30)} mois`;
  return `Il y a ${Math.floor(diffDays / 365)} an(s)`;
}

function formatShortDate(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Helper to get formatted level badge metadata
function getLevelBadgeInfo(levelKey, rawSchool) {
  const normalized = levelKey || mapLegacySchoolToLevel(rawSchool);
  if (normalized === '2bac_pc_svt') {
    return {
      key: '2bac_pc_svt',
      label: '2BAC PC / SVT',
      full: '2ème Bac Sciences Expérimentales (PC/SVT)',
      bg: 'rgba(16, 185, 129, 0.08)',
      color: '#059669',
      border: 'rgba(16, 185, 129, 0.25)',
      dot: '#10B981',
    };
  }
  if (normalized === '2bac_sm') {
    return {
      key: '2bac_sm',
      label: '2BAC SM',
      full: '2ème Bac Sciences Mathématiques (A/B)',
      bg: 'rgba(113, 109, 242, 0.08)',
      color: 'var(--violet)',
      border: 'rgba(113, 109, 242, 0.25)',
      dot: '#716DF2',
    };
  }
  if (normalized === '2bac_arts') {
    return {
      key: '2bac_arts',
      label: '2BAC Lettres',
      full: '2ème Bac Lettres & Sciences Humaines',
      bg: 'rgba(245, 158, 11, 0.09)',
      color: '#d97706',
      border: 'rgba(245, 158, 11, 0.25)',
      dot: '#f59e0b',
    };
  }
  if (normalized === '1bac_sm') {
    return {
      key: '1bac_sm',
      label: '1BAC SM',
      full: '1ère Bac Sciences Mathématiques',
      bg: 'rgba(99, 102, 241, 0.09)',
      color: '#4f46e5',
      border: 'rgba(99, 102, 241, 0.25)',
      dot: '#6366f1',
    };
  }
  if (normalized === '1bac_sci') {
    return {
      key: '1bac_sci',
      label: '1BAC Sc. Exp',
      full: '1ère Bac Sciences Expérimentales',
      bg: 'rgba(20, 184, 166, 0.09)',
      color: '#0f766e',
      border: 'rgba(20, 184, 166, 0.25)',
      dot: '#14b8a6',
    };
  }
  if (normalized === 'common_core_sci') {
    return {
      key: 'common_core_sci',
      label: 'TC Scientifique',
      full: 'Tronc Commun Scientifique',
      bg: 'rgba(14, 165, 233, 0.08)',
      color: '#0284c7',
      border: 'rgba(14, 165, 233, 0.25)',
      dot: '#0ea5e9',
    };
  }
  if (normalized === 'common_core_arts') {
    return {
      key: 'common_core_arts',
      label: 'TC Lettres',
      full: 'Tronc Commun Lettres & Originel',
      bg: 'rgba(236, 72, 153, 0.08)',
      color: '#db2777',
      border: 'rgba(236, 72, 153, 0.24)',
      dot: '#ec4899',
    };
  }
  const display = getLevelDisplayName(rawSchool || levelKey) || 'Général';
  return {
    key: normalized || 'other',
    label: display.length > 20 ? `${display.slice(0, 18)}…` : display,
    full: display,
    bg: 'rgba(100, 116, 139, 0.08)',
    color: 'var(--text-muted)',
    border: 'var(--border)',
    dot: 'var(--text-subtle)',
  };
}

// Fisher-Yates unbiased shuffle
function fisherYatesShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildShuffledModelBQuestions(questions) {
  return fisherYatesShuffle(questions).map((q, idx) => {
    const rawOpts = Array.isArray(q.options) ? [...q.options] : [];
    const origExpected = String(q.correct_answer || q.expected_answer || 'A').trim().toUpperCase();

    const normalizedOpts = rawOpts.map((opt, oIdx) => {
      const letter = String.fromCharCode(65 + oIdx);
      if (typeof opt === 'string') {
        const m = opt.match(/^([A-Ea-e])\s*[).\-:]\s*(.*)/s);
        return m ? { id: m[1].toUpperCase(), text: m[2].trim() } : { id: letter, text: opt.trim() };
      }
      return { id: String(opt?.id || letter).toUpperCase(), text: opt?.text || '' };
    });

    const correctItem = normalizedOpts.find((o) => o.id === origExpected) || normalizedOpts[0];
    const shuffledOpts = fisherYatesShuffle(normalizedOpts);

    let newExpected = 'A';
    const finalOptions = shuffledOpts.map((opt, oIdx) => {
      const newLetter = String.fromCharCode(65 + oIdx);
      if (correctItem && opt === correctItem) {
        newExpected = newLetter;
      }
      return { id: newLetter, text: opt.text };
    });

    return {
      ...q,
      id: `q_b_${Date.now()}_${idx}`,
      question_number: idx + 1,
      question_idx: idx + 1,
      options: finalOptions,
      correct_answer: newExpected,
      expected_answer: newExpected,
    };
  });
}

// Compute smart portal popover coordinates (auto-flips up if near bottom)
function computePopoverPosition(triggerEl, menuWidth, estHeight = 250) {
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(12, Math.min(rect.right - menuWidth, vw - menuWidth - 12));
  const spaceBelow = vh - rect.bottom;
  const openUpward = spaceBelow < estHeight + 16 && rect.top > estHeight;
  const top = openUpward
    ? Math.max(12, rect.top - estHeight - 6)
    : Math.min(rect.bottom + 6, vh - estHeight - 12);
  return { top, left, openUpward };
}

export default function AdminExams() {
  const {
    exams,
    addExam,
    updateExamDetails,
    toggleExamStatus,
    schools,
    deleteExam,
    toggleArchiveExam,
    loadExamQuestions,
    refreshExams,
    isRefreshingExams,
    schoolBranding,
  } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile(820);

  // Modals / Drawers / Menus
  const [showEbook, setShowEbook] = useState(false);
  const [loadingEbookData, setLoadingEbookData] = useState(false);
  const [selectedTopic, setSelectedTopic] = useState('');
  const [archiveTab, setArchiveTab] = useState('active'); // 'active' | 'archived'
  const [deleteConfirmExam, setDeleteConfirmExam] = useState(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [previewExam, setPreviewExam] = useState(null);
  const [scoringExam, setScoringExam] = useState(null);
  const [printStudioState, setPrintStudioState] = useState(null); // { exam, mode: 'sujet' | 'corrige' }

  // Floating Portal Popover state: { type: 'omr' | 'more', exam, pos }
  const [floatingMenu, setFloatingMenu] = useState(null);

  // Loading / Feedback states
  const [downloadingOmrId, setDownloadingOmrId] = useState(null);
  const [busyActionId, setBusyActionId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'success' | 'error', text }

  const showToast = useCallback((text, type = 'success') => {
    setToast({ type, text });
    window.clearTimeout(window.__lconqExamToastTimer);
    window.__lconqExamToastTimer = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // View / Layout preferences
  const [viewMode, setViewMode] = useState(() => {
    try {
      const saved = localStorage.getItem('admin_exams_view_mode');
      if (saved === 'cards' || saved === 'table') return saved;
    } catch {}
    return 'table';
  });
  const [pdfStyle, setPdfStyle] = useState(() => {
    try {
      return localStorage.getItem('pdf_template_style') || 'concours_compact';
    } catch {}
    return 'concours_compact';
  });
  const [groupByLevel, setGroupByLevel] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'questions_desc' | 'year_desc' | 'title_asc'
  const [pageState, setPageState] = useState({ key: '', page: 1 });

  // Bulk selection
  const [rawSelectedIds, setSelectedIds] = useState(() => new Set());

  // Filters
  const [search, setSearch] = useState('');
  const [filterSchool, setFilterSchool] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterTier, setFilterTier] = useState('');

  const handleSetPdfStyle = (styleVal) => {
    setPdfStyle(styleVal);
    try { localStorage.setItem('pdf_template_style', styleVal); } catch {}
  };

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try { localStorage.setItem('admin_exams_view_mode', mode); } catch {}
  };

  // Auto-refresh on mount
  useEffect(() => {
    if (refreshExams) {
      refreshExams({ forceRefresh: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close floating portal menu on Escape / scroll / resize
  useEffect(() => {
    if (!floatingMenu) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setFloatingMenu(null);
    };
    const onResize = () => setFloatingMenu(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [floatingMenu]);

  // Derive valid selection and filter-scoped page without setState-in-effect
  const examIdSet = useMemo(() => new Set(exams.map((e) => e.id)), [exams]);
  const selectedIds = useMemo(() => {
    const next = new Set();
    rawSelectedIds.forEach((id) => {
      if (examIdSet.has(id)) next.add(id);
    });
    return next;
  }, [rawSelectedIds, examIdSet]);

  const filterScopeKey = `${archiveTab}|${search}|${filterSchool}|${filterYear}|${filterStatus}|${filterTier}|${sortBy}|${groupByLevel}`;
  const page = pageState.key === filterScopeKey ? pageState.page : 1;
  const setPage = (updater) => {
    setPageState((prev) => {
      const current = prev.key === filterScopeKey ? prev.page : 1;
      const nextPage = typeof updater === 'function' ? updater(current) : updater;
      return { key: filterScopeKey, page: nextPage };
    });
  };

  const openPortalMenu = (type, exam, triggerEl) => {
    if (floatingMenu && floatingMenu.type === type && floatingMenu.exam.id === exam.id) {
      setFloatingMenu(null);
      return;
    }
    const width = type === 'omr' ? 250 : 236;
    const estHeight = type === 'omr' ? 225 : 330;
    const pos = isMobile ? null : computePopoverPosition(triggerEl, width, estHeight);
    setFloatingMenu({ type, exam, pos });
  };

  // ── Unified PDF / OMR / Scanner / Duplicate / Modèle B Handlers ──
  const ensureExamQuestions = async (exam) => {
    let questions = exam.questions;
    if (!questions || questions.length === 0) {
      questions = await loadExamQuestions(exam.id);
    }
    return Array.isArray(questions) ? questions : [];
  };

  const handlePrintExamSubject = async (exam) => {
    setBusyActionId(exam.id);
    try {
      const questions = await ensureExamQuestions(exam);
      setPrintStudioState({ exam: { ...exam, questions }, mode: 'sujet' });
    } catch (err) {
      showToast(err?.message || 'Impossible de préparer le sujet PDF.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePrintExamCorrection = async (exam) => {
    setBusyActionId(exam.id);
    try {
      const questions = await ensureExamQuestions(exam);
      setPrintStudioState({ exam: { ...exam, questions }, mode: 'corrige' });
    } catch (err) {
      showToast(err?.message || 'Impossible de préparer le corrigé PDF.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDownloadOMR = async (exam, withAnswers = false) => {
    const opKey = `${exam.id}-${withAnswers ? 'ans' : 'blank'}`;
    setDownloadingOmrId(opKey);
    try {
      const questions = await ensureExamQuestions(exam);
      await generateAnswerSheet({ ...exam, questions }, null, { withAnswers });
    } catch (err) {
      console.error('Failed to generate answer sheet:', err);
      showToast('Erreur lors de la génération de la feuille OMR.', 'error');
    } finally {
      setDownloadingOmrId(null);
    }
  };

  const handleOpenScanner = (exam) => {
    navigate(`/scanner?examId=${encodeURIComponent(exam.id)}`);
  };

  const handleDuplicateExam = async (exam) => {
    setBusyActionId(exam.id);
    try {
      const questions = await ensureExamQuestions(exam);
      await addExam({
        name: `${exam.name} (Copie)`,
        school: exam.school,
        level: exam.level || mapLegacySchoolToLevel(exam.school),
        year: exam.year,
        tier: isExamPremium(exam) ? 'premium' : 'freemium',
        difficulty: getExamDifficulty(exam),
        questions,
        pdfUrl: exam.pdfUrl || null,
      });
      showToast(`Copie créée : « ${exam.name} (Copie) »`);
    } catch (err) {
      showToast(err?.message || 'Échec de la duplication du QCM.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleGenerateModelB = async (exam) => {
    setBusyActionId(exam.id);
    try {
      const questions = await ensureExamQuestions(exam);
      if (questions.length === 0) {
        showToast('Aucune question trouvée pour générer le Modèle B.', 'error');
        return;
      }
      const shuffled = buildShuffledModelBQuestions(questions);
      const baseTitle = String(exam.name || 'QCM').replace(/\s*\(Modèle B[^)]*\)\s*$/i, '').trim();
      const newName = `${baseTitle} (Modèle B - Anti-Triche)`;
      await addExam({
        name: newName,
        school: exam.school,
        level: exam.level || mapLegacySchoolToLevel(exam.school),
        year: exam.year,
        tier: isExamPremium(exam) ? 'premium' : 'freemium',
        difficulty: getExamDifficulty(exam),
        questions: shuffled,
      });
      showToast(`Modèle B généré (${shuffled.length} Q mélangées + clé OMR mise à jour) !`);
    } catch (err) {
      showToast(err?.message || 'Échec de la génération du Modèle B.', 'error');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleManualSync = async () => {
    if (refreshExams) {
      const res = await refreshExams({ forceRefresh: true });
      showToast(`Base de données synchronisée (${res?.length || 0} QCM)`);
    }
  };

  // Load questions for all active exams on opening the E-Book Modal
  const handleOpenEbook = () => {
    setShowEbook(true);
    const examsToLoad = exams.filter((e) => !e.isArchived && (!e.questions || e.questions.length === 0));
    if (examsToLoad.length > 0) {
      setLoadingEbookData(true);
      Promise.all(examsToLoad.map((e) => loadExamQuestions(e.id)))
        .catch((err) => console.error('Failed to load exam questions for E-book:', err))
        .finally(() => setLoadingEbookData(false));
    }
  };

  // All unique topics + question count across all exams
  const topicMap = useMemo(() => {
    const map = {};
    exams
      .filter((e) => !e.isArchived)
      .forEach((exam) => {
        (exam.questions || []).forEach((q) => {
          const t = q.subject || q.topic || 'Général';
          if (!map[t]) map[t] = [];
          map[t].push({ ...q, _source: exam.name, _year: exam.year });
        });
      });
    return map;
  }, [exams]);
  const topicList = Object.entries(topicMap).sort((a, b) => b[1].length - a[1].length);

  const handleGenerateEbook = () => {
    if (!selectedTopic || !topicMap[selectedTopic]?.length) return;
    const html = generateEbookHTML(selectedTopic, topicMap[selectedTopic]);
    openPrintWindow(html, `ebook-${selectedTopic}`);
    setShowEbook(false);
  };

  // ── KPI Counts (100% consistent: freeCount + premiumCount === activeCount) ──
  const activeExams = useMemo(() => exams.filter((e) => !e.isArchived), [exams]);
  const archivedExams = useMemo(() => exams.filter((e) => e.isArchived), [exams]);
  const activeCount = activeExams.length;
  const archivedCount = archivedExams.length;
  const totalQuestions = useMemo(
    () => activeExams.reduce((acc, e) => acc + (e.questionsCount || e.questions?.length || 0), 0),
    [activeExams]
  );
  const freeCount = useMemo(() => activeExams.filter((e) => !isExamPremium(e)).length, [activeExams]);
  const premiumCount = useMemo(() => activeExams.filter((e) => isExamPremium(e)).length, [activeExams]);

  // Level quick pills with live counts for current archive tab
  const tabPool = archiveTab === 'active' ? activeExams : archivedExams;
  const levelPills = useMemo(() => {
    const counts = new Map();
    tabPool.forEach((e) => {
      const info = getLevelBadgeInfo(e.level, e.school);
      const prev = counts.get(info.key);
      if (prev) prev.count += 1;
      else counts.set(info.key, { ...info, count: 1 });
    });
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [tabPool]);

  const years = useMemo(
    () => [...new Set(exams.map((e) => e.year).filter(Boolean))].sort().reverse(),
    [exams]
  );

  // Filtered + Sorted list
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tabPool.filter((e) => {
      const lvlInfo = getLevelBadgeInfo(e.level, e.school);
      if (q) {
        const hay = `${e.name || ''} ${e.school || ''} ${lvlInfo.label} ${lvlInfo.full} ${e.year || ''} ${getExamDifficulty(e) || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterSchool && lvlInfo.key !== filterSchool) return false;
      if (filterYear && String(e.year) !== String(filterYear)) return false;
      if (filterStatus === 'active' && e.isActive === false) return false;
      if (filterStatus === 'inactive' && e.isActive !== false) return false;
      if (filterTier === 'freemium' && isExamPremium(e)) return false;
      if (filterTier === 'premium' && !isExamPremium(e)) return false;
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'questions_desc') {
        return (b.questionsCount || b.questions?.length || 0) - (a.questionsCount || a.questions?.length || 0);
      }
      if (sortBy === 'year_desc') {
        return Number(b.year || 0) - Number(a.year || 0);
      }
      if (sortBy === 'title_asc') {
        return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
      }
      // default: newest
      const ta = new Date(a.updatedAt || a.dateAdded || 0).getTime();
      const tb = new Date(b.updatedAt || b.dateAdded || 0).getTime();
      return tb - ta;
    });
    return sorted;
  }, [tabPool, search, filterSchool, filterYear, filterStatus, filterTier, sortBy]);

  // Pagination (disabled when groupByLevel is active)
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedExams = useMemo(() => {
    if (groupByLevel) return filtered;
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, groupByLevel, safePage]);

  // Grouped view
  const groupedSections = useMemo(() => {
    if (!groupByLevel) return null;
    const map = new Map();
    filtered.forEach((e) => {
      const info = getLevelBadgeInfo(e.level, e.school);
      if (!map.has(info.key)) map.set(info.key, { info, items: [] });
      map.get(info.key).items.push(e);
    });
    return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
  }, [filtered, groupByLevel]);

  const hasFilters = Boolean(search || filterSchool || filterYear || filterStatus || filterTier);
  const clearFilters = () => {
    setSearch('');
    setFilterSchool('');
    setFilterYear('');
    setFilterStatus('');
    setFilterTier('');
  };

  // ── Bulk Selection & Actions ──
  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    paginatedExams.length > 0 && paginatedExams.every((e) => selectedIds.has(e.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedExams.forEach((e) => next.delete(e.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        paginatedExams.forEach((e) => next.add(e.id));
        return next;
      });
    }
  };

  const runBulkAction = async (action) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      if (action === 'activate') {
        await Promise.all(ids.map((id) => updateExamDetails(id, { isActive: true })));
        showToast(`${ids.length} QCM activé(s)`);
      } else if (action === 'deactivate') {
        await Promise.all(ids.map((id) => updateExamDetails(id, { isActive: false })));
        showToast(`${ids.length} QCM masqué(s)`);
      } else if (action === 'freemium') {
        await Promise.all(ids.map((id) => updateExamDetails(id, { tier: 'freemium' })));
        showToast(`${ids.length} QCM passé(s) en Gratuit`);
      } else if (action === 'premium') {
        await Promise.all(ids.map((id) => updateExamDetails(id, { tier: 'premium' })));
        showToast(`${ids.length} QCM passé(s) en VIP Premium`);
      } else if (action === 'archive') {
        const toArchived = archiveTab === 'active';
        await Promise.all(ids.map((id) => updateExamDetails(id, { isArchived: toArchived })));
        showToast(toArchived ? `${ids.length} QCM archivé(s)` : `${ids.length} QCM restauré(s)`);
      } else if (action === 'delete') {
        for (const id of ids) {
          await deleteExam(id);
        }
        showToast(`${ids.length} QCM supprimé(s) définitivement`);
      }
      setSelectedIds(new Set());
      setBulkDeleteConfirm(false);
    } catch (err) {
      showToast(err?.message || 'Erreur lors de l’action groupée.', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  // ── CSV Export ──
  const downloadCSV = async (exam) => {
    try {
      const questions = await ensureExamQuestions(exam);
      const esc = (v = '') => {
        const s = String(v).replace(/"/g, '""');
        return /[,"\n]/.test(s) ? `"${s}"` : s;
      };
      const rows = [
        ['Context', 'Topic', 'Question', 'Options', 'Réponse', 'Astuce', 'Trick'],
        ...questions.map((q) => [
          esc(q.context || ''),
          esc(q.subject || q.topic || 'Général'),
          esc(q.question || ''),
          esc(
            (q.options || [])
              .map((o, i) => `${['A', 'B', 'C', 'D', 'E'][i]}) ${typeof o === 'string' ? o.replace(/^[A-E]\)\s*/, '') : o?.text || ''}`)
              .join(', ')
          ),
          esc(q.correct_answer || ''),
          esc(q.astuce || ''),
          esc(q.trick || ''),
        ]),
      ];
      const csv = rows.map((r) => r.join(',')).join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${exam.name || 'exam'}_${exam.year || ''}.csv`.replace(/\s+/g, '_');
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      showToast('Échec du téléchargement CSV.', 'error');
    }
  };

  // ── Render helpers for Table Rows & Bento Cards ──
  const renderTableRow = (exam) => {
    const lvl = getLevelBadgeInfo(exam.level, exam.school);
    const qCount = exam.questionsCount || exam.questions?.length || 0;
    const premium = isExamPremium(exam);
    const diff = getExamDifficulty(exam);
    const isAi = isAiGeneratedExam(exam);
    const relDate = formatRelativeDate(exam.updatedAt || exam.dateAdded);
    const shortDate = formatShortDate(exam.dateAdded || exam.updatedAt);
    const isSelected = selectedIds.has(exam.id);
    const isBusy = busyActionId === exam.id;

    return (
      <tr
        key={exam.id}
        className="table-row-item"
        style={{
          opacity: exam.isActive === false ? 0.62 : 1,
          background: isSelected ? 'rgba(113, 109, 242, 0.06)' : undefined,
        }}
      >
        {/* Checkbox */}
        <td style={{ padding: '0.82rem 0.5rem 0.82rem 0.95rem', width: 34 }}>
          <button
            type="button"
            onClick={() => toggleSelectOne(exam.id)}
            aria-label={`Sélectionner ${exam.name}`}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 2,
              cursor: 'pointer',
              color: isSelected ? 'var(--violet)' : 'var(--text-subtle)',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
          </button>
        </td>

        {/* Name & Badges */}
        <td style={{ padding: '0.82rem 0.9rem', maxWidth: 340 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.68rem' }}>
            <div
              style={{
                width: 35,
                height: 35,
                borderRadius: 10,
                background: isAi
                  ? 'linear-gradient(135deg, rgba(217, 119, 6, 0.14), rgba(99, 102, 241, 0.14))'
                  : 'linear-gradient(135deg, rgba(113, 109, 242, 0.1), rgba(16, 185, 129, 0.1))',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isAi ? '#d97706' : 'var(--violet)',
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              {isBusy ? <Loader2 size={16} className="spin" /> : isAi ? <Sparkles size={16} /> : <FileText size={16} />}
            </div>

            <div style={{ minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setPreviewExam(exam)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: 'var(--text-main)',
                  lineHeight: 1.35,
                  cursor: 'pointer',
                  transition: 'color 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--violet)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-main)')}
                title="Cliquer pour un aperçu rapide des questions"
                dir="auto"
              >
                {exam.name}
              </button>

              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                <span
                  style={{
                    fontSize: '0.65rem',
                    background: premium ? 'rgba(245, 158, 11, 0.11)' : 'rgba(16, 185, 129, 0.09)',
                    color: premium ? '#d97706' : 'var(--emerald)',
                    border: `1px solid ${premium ? 'rgba(245, 158, 11, 0.28)' : 'rgba(16, 185, 129, 0.22)'}`,
                    borderRadius: 5,
                    padding: '1px 6px',
                    fontWeight: 800,
                  }}
                >
                  {premium ? '★ VIP' : 'Gratuit'}
                </span>

                {isAi && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      background: 'rgba(217, 119, 6, 0.1)',
                      color: '#b45309',
                      border: '1px solid rgba(217, 119, 6, 0.24)',
                      borderRadius: 5,
                      padding: '1px 5px',
                      fontWeight: 800,
                    }}
                  >
                    IA
                  </span>
                )}

                {diff && (
                  <span
                    style={{
                      fontSize: '0.64rem',
                      background: 'rgba(113, 109, 242, 0.09)',
                      color: 'var(--violet)',
                      border: '1px solid rgba(113, 109, 242, 0.2)',
                      borderRadius: 5,
                      padding: '1px 6px',
                      fontWeight: 700,
                    }}
                  >
                    {diff}
                  </span>
                )}

                {exam.isActive === false && (
                  <span
                    style={{
                      fontSize: '0.65rem',
                      color: 'var(--danger)',
                      background: 'rgba(239, 68, 68, 0.08)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      borderRadius: 5,
                      padding: '1px 6px',
                      fontWeight: 800,
                    }}
                  >
                    Masqué
                  </span>
                )}

                {exam.isArchived && (
                  <span
                    style={{
                      fontSize: '0.65rem',
                      color: '#d97706',
                      background: 'rgba(245, 158, 11, 0.08)',
                      border: '1px solid rgba(245, 158, 11, 0.25)',
                      borderRadius: 5,
                      padding: '1px 6px',
                      fontWeight: 800,
                    }}
                  >
                    Archivé
                  </span>
                )}
              </div>
            </div>
          </div>
        </td>

        {/* Level */}
        <td style={{ padding: '0.82rem 0.85rem' }}>
          <span
            title={lvl.full}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              background: lvl.bg,
              color: lvl.color,
              border: `1px solid ${lvl.border}`,
              borderRadius: '7px',
              padding: '0.22rem 0.56rem',
              fontSize: '0.73rem',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: lvl.dot }} />
            {lvl.label}
          </span>
        </td>

        {/* Date / Year */}
        <td style={{ padding: '0.82rem 0.85rem', whiteSpace: 'nowrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: '0.77rem',
                fontWeight: 700,
                color: 'var(--text-main)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Calendar size={11} color="var(--text-subtle)" />
              {shortDate || exam.year || '—'}
            </span>
            {(relDate || exam.year) && (
              <span style={{ fontSize: '0.68rem', color: 'var(--text-subtle)', fontWeight: 600 }}>
                {relDate || `Session ${exam.year}`}
              </span>
            )}
          </div>
        </td>

        {/* Questions Count & Live Clickable Scoring Pill */}
        <td style={{ padding: '0.82rem 0.8rem', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <span
              style={{
                display: 'inline-block',
                background: 'rgba(113, 109, 242, 0.09)',
                color: 'var(--violet)',
                border: '1px solid rgba(113, 109, 242, 0.22)',
                borderRadius: 6,
                padding: '0.18rem 0.5rem',
                fontSize: '0.75rem',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {qCount} Q
            </span>
            {(() => {
              const sc = resolveExamScoring(exam, schoolBranding);
              const isCustom = Boolean(exam.scoring);
              return (
                <button
                  type="button"
                  onClick={() => setScoringExam(exam)}
                  title="Modifier la note par question et la pénalité d'erreur"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '0.14rem 0.44rem',
                    borderRadius: 99,
                    border: `1px solid ${isCustom ? 'rgba(16, 185, 129, 0.38)' : 'var(--border)'}`,
                    background: isCustom ? 'rgba(16, 185, 129, 0.1)' : 'var(--bg-glass)',
                    color: isCustom ? '#047857' : 'var(--text-muted)',
                    fontSize: '0.65rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <Scale size={10} />
                  <span>{formatScoringRule(sc)}</span>
                </button>
              );
            })()}
          </div>
        </td>

        {/* Actions */}
        <td style={{ padding: '0.82rem 0.95rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center', justifyContent: 'flex-end' }}>
            {/* Quick KaTeX Preview */}
            <button
              type="button"
              onClick={() => setPreviewExam(exam)}
              title="Aperçu rapide des questions (KaTeX)"
              className="btn-action-icon"
            >
              <Eye size={14} />
            </button>

            {/* Sujet PDF (now respects pdfStyle!) */}
            <button
              type="button"
              onClick={() => handlePrintExamSubject(exam)}
              title="Imprimer le Sujet PDF avec le modèle sélectionné"
              className="btn-action-pill btn-action-sujet"
            >
              <FileText size={13} />
              <span>Sujet</span>
            </button>

            {/* Corrigé PDF (now respects pdfStyle!) */}
            <button
              type="button"
              onClick={() => handlePrintExamCorrection(exam)}
              title="Imprimer le Corrigé PDF avec le modèle sélectionné"
              className="btn-action-pill btn-action-corrige"
            >
              <CheckCircle2 size={13} />
              <span>Corrigé</span>
            </button>

            {/* OMR Portal Popover Trigger */}
            <button
              type="button"
              onClick={(e) => openPortalMenu('omr', exam, e.currentTarget)}
              title="Feuille OMR & Scanner de copies"
              className={`btn-action-pill btn-action-omr ${floatingMenu?.type === 'omr' && floatingMenu.exam.id === exam.id ? 'active' : ''}`}
            >
              <FileCheck size={13} />
              <span>OMR</span>
              <ChevronDown size={11} style={{ opacity: 0.7 }} />
            </button>

            {/* Edit */}
            <Link
              to={`/admin/exams/${exam.id}/edit`}
              title="Modifier ce QCM et ses questions"
              className="btn-action-icon"
              style={{ textDecoration: 'none' }}
            >
              <Edit size={14} />
            </Link>

            {/* More Actions Portal Popover Trigger */}
            <button
              type="button"
              onClick={(e) => openPortalMenu('more', exam, e.currentTarget)}
              title="Plus d'actions (Dupliquer, Modèle B, CSV, Archiver...)"
              className={`btn-action-more ${floatingMenu?.type === 'more' && floatingMenu.exam.id === exam.id ? 'active' : ''}`}
            >
              <MoreVertical size={15} />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderBentoCard = (exam) => {
    const lvl = getLevelBadgeInfo(exam.level, exam.school);
    const qCount = exam.questionsCount || exam.questions?.length || 0;
    const premium = isExamPremium(exam);
    const diff = getExamDifficulty(exam);
    const isAi = isAiGeneratedExam(exam);
    const relDate = formatRelativeDate(exam.updatedAt || exam.dateAdded);
    const isSelected = selectedIds.has(exam.id);
    const isBusy = busyActionId === exam.id;

    return (
      <div
        key={exam.id}
        className="ae-bento-card"
        style={{
          opacity: exam.isActive === false ? 0.72 : 1,
          borderColor: isSelected ? 'var(--violet)' : undefined,
          boxShadow: isSelected ? '0 0 0 2px rgba(113, 109, 242, 0.22)' : undefined,
        }}
      >
        <div className="ae-bento-card__strip" style={{ background: lvl.dot || 'var(--violet)' }} />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.45rem', paddingTop: '0.1rem' }}>
          <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap', alignItems: 'center', flex: 1 }}>
            <button
              type="button"
              onClick={() => toggleSelectOne(exam.id)}
              aria-label={`Sélectionner ${exam.name}`}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                color: isSelected ? 'var(--violet)' : 'var(--text-subtle)',
                display: 'inline-flex',
                alignItems: 'center',
                marginRight: 2,
              }}
            >
              {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
            </button>
            <span
              style={{
                background: lvl.bg,
                color: lvl.color,
                border: `1px solid ${lvl.border}`,
                borderRadius: 6,
                padding: '0.16rem 0.5rem',
                fontSize: '0.68rem',
                fontWeight: 800,
              }}
            >
              {lvl.label}
            </span>
            <span
              style={{
                fontSize: '0.65rem',
                background: premium ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.1)',
                color: premium ? '#d97706' : 'var(--emerald)',
                border: `1px solid ${premium ? 'rgba(245, 158, 11, 0.25)' : 'rgba(16, 185, 129, 0.22)'}`,
                borderRadius: 6,
                padding: '0.15rem 0.46rem',
                fontWeight: 800,
              }}
            >
              {premium ? '★ VIP' : 'Gratuit'}
            </span>
            {isAi && (
              <span
                style={{
                  fontSize: '0.64rem',
                  background: 'rgba(217, 119, 6, 0.1)',
                  color: '#b45309',
                  border: '1px solid rgba(217, 119, 6, 0.24)',
                  borderRadius: 6,
                  padding: '0.14rem 0.42rem',
                  fontWeight: 800,
                }}
              >
                IA
              </span>
            )}
            {diff && (
              <span
                style={{
                  fontSize: '0.64rem',
                  background: 'rgba(113, 109, 242, 0.09)',
                  color: 'var(--violet)',
                  borderRadius: 6,
                  padding: '0.14rem 0.44rem',
                  fontWeight: 700,
                }}
              >
                {diff}
              </span>
            )}
            <button
              type="button"
              onClick={() => setScoringExam(exam)}
              title="Modifier le barème (+pts / -pénalité)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                fontSize: '0.64rem',
                background: exam.scoring ? 'rgba(16, 185, 129, 0.12)' : 'var(--bg-glass)',
                color: exam.scoring ? '#047857' : 'var(--text-muted)',
                border: `1px solid ${exam.scoring ? 'rgba(16, 185, 129, 0.35)' : 'var(--border)'}`,
                borderRadius: 6,
                padding: '0.14rem 0.46rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <Scale size={10} />
              <span>{formatScoringRule(resolveExamScoring(exam, schoolBranding))}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => toggleExamStatus(exam.id)}
            style={{
              border: `1px solid ${exam.isActive === false ? 'rgba(239,68,68,0.28)' : 'rgba(16,185,129,0.28)'}`,
              background: exam.isActive === false ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
              color: exam.isActive === false ? 'var(--danger)' : 'var(--emerald)',
              borderRadius: '99px',
              padding: '0.16rem 0.5rem',
              fontSize: '0.66rem',
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
            title="Basculer actif / masqué"
          >
            {exam.isActive === false ? 'Masqué' : 'Actif'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreviewExam(exam)}
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            textAlign: 'left',
            fontWeight: 800,
            fontSize: '0.96rem',
            color: 'var(--text-main)',
            lineHeight: 1.38,
            cursor: 'pointer',
          }}
          dir="auto"
        >
          {exam.name}
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          <span
            style={{
              background: 'rgba(124, 58, 237, 0.1)',
              color: 'var(--violet)',
              borderRadius: 6,
              padding: '0.15rem 0.48rem',
              fontWeight: 800,
            }}
          >
            {qCount} question{qCount !== 1 ? 's' : ''}
          </span>
          {exam.year && <span>· {exam.year}</span>}
          {relDate && <span>· {relDate}</span>}
          {isBusy && <Loader2 size={13} className="spin" style={{ color: 'var(--violet)' }} />}
        </div>

        {/* Action Row 1: Preview + Sujet + Corrigé */}
        <div style={{ display: 'flex', gap: '0.35rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border)', marginTop: 'auto' }}>
          <button
            type="button"
            onClick={() => setPreviewExam(exam)}
            className="btn-action-pill"
            style={{ flex: 1, justifyContent: 'center', background: 'var(--bg-glass)', borderColor: 'var(--border)', color: 'var(--text-main)' }}
          >
            <Eye size={13} /> Aperçu
          </button>
          <button
            type="button"
            onClick={() => handlePrintExamSubject(exam)}
            className="btn-action-pill btn-action-sujet"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <FileText size={13} /> Sujet
          </button>
          <button
            type="button"
            onClick={() => handlePrintExamCorrection(exam)}
            className="btn-action-pill btn-action-corrige"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <CheckCircle2 size={13} /> Corrigé
          </button>
        </div>

        {/* Action Row 2: OMR + Edit + More */}
        <div style={{ display: 'flex', gap: '0.35rem' }}>
          <button
            type="button"
            onClick={(e) => openPortalMenu('omr', exam, e.currentTarget)}
            className="btn-action-pill btn-action-omr"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <FileCheck size={13} /> OMR & Scan
          </button>
          <button
            type="button"
            onClick={() => navigate(`/admin/exams/${exam.id}/edit`)}
            className="btn-action-pill btn-action-edit"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Edit size={13} /> Éditer
          </button>
          <button
            type="button"
            onClick={(e) => openPortalMenu('more', exam, e.currentTarget)}
            className="btn-action-more"
            aria-label="Plus d'actions"
            style={{ width: 34, flexShrink: 0 }}
          >
            <MoreVertical size={15} />
          </button>
        </div>
      </div>
    );
  };

  const renderExamCollection = (list) => {
    if (isMobile || viewMode === 'cards') {
      return <div className="ae-bento-grid">{list.map(renderBentoCard)}</div>;
    }
    return (
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 880 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-hover)' }}>
              <th style={{ padding: '0.78rem 0.5rem 0.78rem 0.95rem', width: 34 }}>
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  aria-label="Tout sélectionner"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 2,
                    cursor: 'pointer',
                    color: allVisibleSelected ? 'var(--violet)' : 'var(--text-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {allVisibleSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                </button>
              </th>
              <th style={{ padding: '0.78rem 0.9rem', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)' }}>
                QCM & Concours
              </th>
              <th style={{ padding: '0.78rem 0.85rem', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)' }}>
                Niveau
              </th>
              <th style={{ padding: '0.78rem 0.85rem', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)' }}>
                Date
              </th>
              <th style={{ padding: '0.78rem 0.8rem', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)', textAlign: 'center' }}>
                Questions
              </th>
              <th style={{ padding: '0.78rem 0.95rem', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)', textAlign: 'right' }}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>{list.map(renderTableRow)}</tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="animate-fade-in admin-exams-container" style={{ maxWidth: '1260px', margin: '0 auto', position: 'relative', paddingBottom: selectedIds.size > 0 ? '5.5rem' : '3rem' }}>
      <style>{`
        .admin-exams-container {
          font-family: inherit;
        }
        .ae-kpi-strip {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: 0.65rem;
          margin-bottom: 1.05rem;
        }
        @media (max-width: 960px) {
          .ae-kpi-strip {
            display: flex;
            overflow-x: auto;
            scrollbar-width: none;
            padding-bottom: 2px;
          }
          .ae-kpi-strip::-webkit-scrollbar { display: none; }
          .ae-kpi-pill { flex: 0 0 auto; min-width: 152px; }
        }
        .ae-kpi-pill {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: 13px;
          padding: 0.72rem 0.9rem;
          display: flex;
          align-items: center;
          gap: 0.7rem;
          box-shadow: var(--shadow-card);
          cursor: pointer;
          text-align: left;
          transition: all 0.16s ease;
        }
        .ae-kpi-pill:hover {
          border-color: var(--violet);
          transform: translateY(-1px);
        }
        .ae-kpi-pill.active {
          border-color: var(--violet);
          background: rgba(113, 109, 242, 0.07);
          box-shadow: 0 0 0 2px rgba(113, 109, 242, 0.16);
        }
        .ae-level-rail {
          display: flex;
          align-items: center;
          gap: 0.42rem;
          flex-wrap: wrap;
          margin-bottom: 0.9rem;
        }
        @media (max-width: 820px) {
          .ae-level-rail {
            flex-wrap: nowrap;
            overflow-x: auto;
            scrollbar-width: none;
            padding-bottom: 3px;
          }
          .ae-level-rail::-webkit-scrollbar { display: none; }
        }
        .ae-level-chip {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.34rem 0.72rem;
          border-radius: 999px;
          border: 1px solid var(--border);
          background: var(--bg-card);
          color: var(--text-muted);
          font-size: 0.75rem;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          transition: all 0.15s ease;
        }
        .ae-level-chip:hover {
          border-color: var(--violet);
          color: var(--text-main);
        }
        .ae-level-chip.active {
          background: var(--violet);
          border-color: var(--violet);
          color: #fff;
          box-shadow: 0 2px 8px var(--violet-glow);
        }
        .filter-input-unified {
          width: 100%;
          height: 38px;
          border-radius: 10px;
          border: 1px solid var(--border);
          background: var(--bg-base);
          color: var(--text-main);
          font-size: 0.82rem;
          font-weight: 500;
          padding: 0 0.75rem;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
          outline: none;
          box-sizing: border-box;
        }
        .filter-input-unified:focus {
          border-color: var(--violet);
          box-shadow: 0 0 0 3px var(--violet-soft);
        }
        .segmented-tab {
          padding: 0.42rem 0.9rem;
          border-radius: 9px;
          font-size: 0.81rem;
          font-weight: 700;
          cursor: pointer;
          border: none;
          display: inline-flex;
          align-items: center;
          gap: 0.42rem;
          transition: all 0.18s ease;
        }
        .table-row-item {
          border-bottom: 1px solid var(--border);
          transition: background-color 0.14s ease;
        }
        .table-row-item:hover {
          background-color: var(--bg-hover);
        }
        .table-row-item:last-child {
          border-bottom: none;
        }
        .btn-action-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          height: 31px;
          padding: 0 0.62rem;
          border-radius: 8px;
          font-size: 0.75rem;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.14s ease;
          border: 1px solid transparent;
          white-space: nowrap;
        }
        .btn-action-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 31px;
          height: 31px;
          border-radius: 8px;
          border: 1px solid var(--border);
          background: var(--bg-card);
          color: var(--text-muted);
          cursor: pointer;
          transition: all 0.14s ease;
        }
        .btn-action-icon:hover {
          border-color: var(--violet);
          color: var(--violet);
          background: rgba(113, 109, 242, 0.08);
        }
        .btn-action-sujet {
          background: rgba(59, 130, 246, 0.08);
          border-color: rgba(59, 130, 246, 0.22);
          color: #2563eb;
        }
        .btn-action-sujet:hover {
          background: rgba(59, 130, 246, 0.16);
          border-color: #3b82f6;
        }
        .btn-action-corrige {
          background: rgba(139, 92, 246, 0.08);
          border-color: rgba(139, 92, 246, 0.22);
          color: var(--violet);
        }
        .btn-action-corrige:hover {
          background: rgba(139, 92, 246, 0.16);
          border-color: var(--violet);
        }
        .btn-action-omr {
          background: rgba(16, 185, 129, 0.08);
          border-color: rgba(16, 185, 129, 0.25);
          color: #059669;
        }
        .btn-action-omr:hover, .btn-action-omr.active {
          background: rgba(16, 185, 129, 0.18);
          border-color: var(--emerald);
        }
        .btn-action-edit {
          background: var(--bg-card);
          border-color: var(--border);
          color: var(--text-main);
        }
        .btn-action-edit:hover {
          border-color: var(--violet);
          color: var(--violet);
        }
        .btn-action-more {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 31px;
          height: 31px;
          border-radius: 8px;
          border: 1px solid var(--border);
          background: var(--bg-card);
          color: var(--text-muted);
          cursor: pointer;
          transition: all 0.14s ease;
        }
        .btn-action-more:hover, .btn-action-more.active {
          border-color: var(--violet);
          color: var(--violet);
          background: rgba(113, 109, 242, 0.08);
        }
        .menu-item-btn {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 0.52rem 0.72rem;
          border: none;
          background: transparent;
          color: var(--text-main);
          font-size: 0.81rem;
          font-weight: 600;
          border-radius: 8px;
          cursor: pointer;
          text-align: left;
          transition: background 0.14s ease;
        }
        .menu-item-btn:hover {
          background: var(--bg-hover);
        }
        .menu-item-btn.danger {
          color: var(--danger);
        }
        .menu-item-btn.danger:hover {
          background: rgba(239, 68, 68, 0.1);
        }
        .ae-bento-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(100%, 315px), 1fr));
          gap: 0.95rem;
          padding: 1rem;
        }
        .ae-bento-card {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: 16px;
          padding: 1.05rem 1.1rem 0.95rem;
          display: flex;
          flex-direction: column;
          gap: 0.68rem;
          position: relative;
          overflow: hidden;
          box-shadow: var(--shadow-card);
          transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
        }
        .ae-bento-card:hover {
          transform: translateY(-2px);
          border-color: var(--violet);
          box-shadow: var(--shadow-lg);
        }
        .ae-bento-card__strip {
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
        }
      `}</style>

      {/* ── Toast Notification ── */}
      {toast && (
        <div
          className="animate-fade-in"
          style={{
            position: 'fixed',
            bottom: selectedIds.size > 0 ? 86 : 22,
            right: 22,
            zIndex: 10090,
            maxWidth: 'calc(100vw - 44px)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.7rem 1rem',
            borderRadius: 12,
            background: toast.type === 'error' ? '#991b1b' : '#065f46',
            color: '#fff',
            fontSize: '0.82rem',
            fontWeight: 700,
            boxShadow: '0 14px 32px rgba(15, 23, 42, 0.28)',
          }}
        >
          <CheckCircle2 size={15} />
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            style={{ background: 'transparent', border: 'none', color: '#fff', opacity: 0.75, cursor: 'pointer', padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ── Compact Single-Row Header ── */}
      <header
        style={{
          display: 'flex',
          flexDirection: isMobile ? 'column' : 'row',
          justifyContent: 'space-between',
          alignItems: isMobile ? 'flex-start' : 'center',
          gap: '0.85rem',
          marginBottom: '1.1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'var(--btn-primary-bg)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: 'var(--btn-primary-shadow)',
              flexShrink: 0,
            }}
          >
            <Library size={21} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: isMobile ? '1.3rem' : '1.55rem', fontWeight: 900, margin: 0, letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
                Bibliothèque QCM
              </h1>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.71rem',
                  fontWeight: 700,
                  padding: '0.18rem 0.58rem',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.1)',
                  color: '#059669',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                }}
              >
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
                {exams.length} QCM · {totalQuestions} Q
              </span>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.81rem', margin: '2px 0 0' }}>
              Banque centralisée des QCM, concours, feuilles OMR v3 et corrigés PDF
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', width: isMobile ? '100%' : 'auto', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={isRefreshingExams}
            title="Synchroniser immédiatement avec la base de données"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: 38,
              padding: '0 0.85rem',
              borderRadius: 10,
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              fontWeight: 700,
              fontSize: '0.81rem',
              cursor: isRefreshingExams ? 'wait' : 'pointer',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <RotateCcw size={14} style={{ color: 'var(--violet)', animation: isRefreshingExams ? 'spin 1s linear infinite' : 'none' }} />
            <span>{isRefreshingExams ? 'Sync...' : isMobile ? 'Sync' : 'Actualiser'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/scanner')}
            title="Ouvrir le Scanner OMR v3"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: 38,
              padding: '0 0.88rem',
              borderRadius: 10,
              background: 'rgba(14, 165, 233, 0.1)',
              color: '#0284c7',
              border: '1px solid rgba(14, 165, 233, 0.28)',
              fontWeight: 700,
              fontSize: '0.81rem',
              cursor: 'pointer',
            }}
          >
            <Camera size={14} />
            <span>Scanner OMR</span>
          </button>

          <button
            type="button"
            onClick={handleOpenEbook}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: 38,
              padding: '0 0.88rem',
              borderRadius: 10,
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              fontWeight: 700,
              fontSize: '0.81rem',
              cursor: 'pointer',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <BookOpen size={14} style={{ color: 'var(--violet)' }} />
            <span>E-Book</span>
          </button>

          <Link
            to="/admin/upload"
            style={{
              flex: isMobile ? 1 : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              height: 38,
              padding: '0 1.05rem',
              borderRadius: 10,
              background: 'var(--btn-primary-bg)',
              color: '#fff',
              border: 'none',
              fontWeight: 700,
              fontSize: '0.82rem',
              textDecoration: 'none',
              boxShadow: 'var(--btn-primary-shadow)',
            }}
          >
            <Plus size={15} strokeWidth={2.8} />
            <span>{isMobile ? 'Nouveau' : 'Nouveau QCM'}</span>
          </Link>

          {!isMobile && (
            <div style={{ display: 'flex', background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 10, padding: 3, gap: 2 }}>
              <button
                type="button"
                onClick={() => handleSetViewMode('cards')}
                title="Vue cartes Bento"
                style={{
                  padding: '0.4rem 0.56rem',
                  borderRadius: 7,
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
                onClick={() => handleSetViewMode('table')}
                title="Vue tableau"
                style={{
                  padding: '0.4rem 0.56rem',
                  borderRadius: 7,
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
          )}
        </div>
      </header>

      {/* ── Interactive Compact KPI Strip ── */}
      <div className="ae-kpi-strip">
        <button
          type="button"
          className={`ae-kpi-pill ${archiveTab === 'active' && !filterTier ? 'active' : ''}`}
          onClick={() => {
            setArchiveTab('active');
            setFilterTier('');
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(113, 109, 242, 0.12)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Layers size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-subtle)' }}>Actifs</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.15 }}>{activeCount}</div>
          </div>
        </button>

        <div className="ae-kpi-pill" style={{ cursor: 'default' }}>
          <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(16, 185, 129, 0.12)', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Sparkles size={17} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-subtle)' }}>Questions</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.15 }}>{totalQuestions}</div>
          </div>
        </div>

        <button
          type="button"
          className={`ae-kpi-pill ${archiveTab === 'active' && filterTier === 'freemium' ? 'active' : ''}`}
          onClick={() => {
            setArchiveTab('active');
            setFilterTier((prev) => (prev === 'freemium' ? '' : 'freemium'));
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Unlock size={16} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-subtle)' }}>Gratuits</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--emerald)', lineHeight: 1.15 }}>{freeCount}</div>
          </div>
        </button>

        <button
          type="button"
          className={`ae-kpi-pill ${archiveTab === 'active' && filterTier === 'premium' ? 'active' : ''}`}
          onClick={() => {
            setArchiveTab('active');
            setFilterTier((prev) => (prev === 'premium' ? '' : 'premium'));
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(245, 158, 11, 0.12)', color: '#d97706', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Crown size={16} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-subtle)' }}>VIP</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#d97706', lineHeight: 1.15 }}>{premiumCount}</div>
          </div>
        </button>

        <button
          type="button"
          className={`ae-kpi-pill ${archiveTab === 'archived' ? 'active' : ''}`}
          onClick={() => {
            setArchiveTab((prev) => (prev === 'archived' ? 'active' : 'archived'));
            setFilterTier('');
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 9, background: 'rgba(100, 116, 139, 0.12)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Archive size={16} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.67rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-subtle)' }}>Archivés</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.15 }}>{archivedCount}</div>
          </div>
        </button>
      </div>

      {/* ── Level Quick-Filter Pills Bar ── */}
      {levelPills.length > 0 && (
        <div className="ae-level-rail">
          <button
            type="button"
            className={`ae-level-chip ${!filterSchool ? 'active' : ''}`}
            onClick={() => setFilterSchool('')}
          >
            <span>Tous les niveaux</span>
            <span style={{ opacity: 0.8, fontSize: '0.69rem' }}>{tabPool.length}</span>
          </button>
          {levelPills.map((pill) => {
            const active = filterSchool === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                className={`ae-level-chip ${active ? 'active' : ''}`}
                onClick={() => setFilterSchool((prev) => (prev === pill.key ? '' : pill.key))}
                title={pill.full}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: active ? '#fff' : pill.dot }} />
                <span>{pill.label}</span>
                <span style={{ opacity: 0.8, fontSize: '0.69rem' }}>{pill.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Tabs + PDF Style + Group Toggle ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.55rem' }}>
        <div style={{ display: 'inline-flex', background: 'var(--bg-card)', padding: 4, borderRadius: 11, border: '1px solid var(--border)' }}>
          <button
            type="button"
            onClick={() => setArchiveTab('active')}
            className="segmented-tab"
            style={{
              background: archiveTab === 'active' ? 'var(--violet)' : 'transparent',
              color: archiveTab === 'active' ? '#fff' : 'var(--text-muted)',
              boxShadow: archiveTab === 'active' ? '0 2px 8px var(--violet-glow)' : 'none',
            }}
          >
            <Library size={14} />
            <span>Actifs</span>
            <span style={{ background: archiveTab === 'active' ? 'rgba(255,255,255,0.22)' : 'rgba(100,116,139,0.12)', fontSize: '0.69rem', padding: '1px 6px', borderRadius: 6, fontWeight: 800 }}>
              {activeCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setArchiveTab('archived')}
            className="segmented-tab"
            style={{
              background: archiveTab === 'archived' ? 'var(--violet)' : 'transparent',
              color: archiveTab === 'archived' ? '#fff' : 'var(--text-muted)',
              boxShadow: archiveTab === 'archived' ? '0 2px 8px var(--violet-glow)' : 'none',
            }}
          >
            <Archive size={14} />
            <span>Archivés</span>
            <span style={{ background: archiveTab === 'archived' ? 'rgba(255,255,255,0.22)' : 'rgba(100,116,139,0.12)', fontSize: '0.69rem', padding: '1px 6px', borderRadius: 6, fontWeight: 800 }}>
              {archivedCount}
            </span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          {/* Group by Level toggle */}
          <button
            type="button"
            onClick={() => setGroupByLevel((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              height: 34,
              padding: '0 0.72rem',
              borderRadius: 9,
              border: `1px solid ${groupByLevel ? 'var(--violet)' : 'var(--border)'}`,
              background: groupByLevel ? 'rgba(113, 109, 242, 0.1)' : 'var(--bg-card)',
              color: groupByLevel ? 'var(--violet)' : 'var(--text-muted)',
              fontSize: '0.76rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <FolderTree size={13} />
            <span>Grouper par niveau</span>
          </button>

          {/* PDF Template Style Selector (applies to BOTH table and cards) */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-card)', height: 34, padding: '0 0.65rem', borderRadius: 9, border: '1px solid var(--border)' }}>
            <FileText size={13} style={{ color: 'var(--violet)', flexShrink: 0 }} />
            <span style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>PDF :</span>
            <select
              value={pdfStyle}
              onChange={(e) => handleSetPdfStyle(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-main)',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="concours_compact">Concours Compact (2 Col)</option>
              <option value="compact_eco">Compact Éco (1 Col)</option>
              <option value="classic_latex">Classique Pro</option>
              <option value="modern_minimalist">Moderne Épuré</option>
              <option value="premium_royal">Royal Institutionnel</option>
              <option value="anisse_classic">Modèle ANISSE</option>
              <option value="super_eco">Super Économique</option>
            </select>
          </div>

          <span style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', fontWeight: 600 }}>
            <strong style={{ color: 'var(--text-main)' }}>{filtered.length}</strong> QCM{hasFilters ? ' filtrés' : ''}
          </span>
        </div>
      </div>

      {/* ── Unified Search + Filter + Sort Toolbar ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr 1fr' : 'minmax(220px, 1.5fr) repeat(4, minmax(125px, 1fr)) auto',
          gap: '0.55rem',
          alignItems: 'center',
          background: 'var(--bg-card)',
          padding: '0.75rem 0.9rem',
          borderRadius: 14,
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-card)',
          marginBottom: '1rem',
        }}
      >
        {/* Search */}
        <div style={{ position: 'relative', gridColumn: isMobile ? '1 / -1' : 'auto' }}>
          <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)', pointerEvents: 'none' }} />
          <input
            type="text"
            placeholder="Rechercher un QCM, niveau, difficulté..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="filter-input-unified"
            style={{ paddingLeft: 32, paddingRight: search ? 28 : 10 }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer', padding: 2 }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Year filter */}
        <select value={filterYear} onChange={(e) => setFilterYear(e.target.value)} className="filter-input-unified" style={{ cursor: 'pointer' }}>
          <option value="">Toutes années</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        {/* Status filter */}
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="filter-input-unified" style={{ cursor: 'pointer' }}>
          <option value="">Tous statuts</option>
          <option value="active">Actifs uniquement</option>
          <option value="inactive">Masqués</option>
        </select>

        {/* Tier filter */}
        <select value={filterTier} onChange={(e) => setFilterTier(e.target.value)} className="filter-input-unified" style={{ cursor: 'pointer' }}>
          <option value="">Tous accès</option>
          <option value="freemium">Gratuit</option>
          <option value="premium">VIP Premium</option>
        </select>

        {/* Smart Sort */}
        <div style={{ position: 'relative' }}>
          <ArrowUpDown size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--violet)', pointerEvents: 'none' }} />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="filter-input-unified"
            style={{ cursor: 'pointer', paddingLeft: 28 }}
          >
            <option value="newest">Ajout : Récent</option>
            <option value="questions_desc">Questions : + → -</option>
            <option value="year_desc">Année : Récente</option>
            <option value="title_asc">Titre : A → Z</option>
          </select>
        </div>

        {/* Reset button */}
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="btn-action-pill"
            style={{
              height: 38,
              gridColumn: isMobile ? '1 / -1' : 'auto',
              background: 'rgba(239, 68, 68, 0.08)',
              borderColor: 'rgba(239, 68, 68, 0.22)',
              color: 'var(--danger)',
              justifyContent: 'center',
            }}
          >
            <RotateCcw size={13} />
            <span>Réinitialiser</span>
          </button>
        )}
      </div>

      {/* ── Main Content Container ── */}
      {filtered.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: 16,
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-card)',
            padding: '3.5rem 1.5rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--bg-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 0.9rem' }}>
            <Library size={26} style={{ opacity: 0.5, color: 'var(--violet)' }} />
          </div>
          <h3 style={{ fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
            {exams.length === 0
              ? 'La bibliothèque QCM est encore vide'
              : archiveTab === 'archived'
                ? 'Aucun QCM archivé'
                : 'Aucun QCM ne correspond à vos filtres'}
          </h3>
          <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', maxWidth: 400, margin: '0 auto 1.15rem' }}>
            {exams.length === 0
              ? 'Créez un QCM depuis une fiche de cours (IA) ou importez un nouveau concours.'
              : 'Modifiez vos critères de recherche ou réinitialisez les filtres.'}
          </p>
          {hasFilters && (
            <button type="button" onClick={clearFilters} className="btn-action-pill btn-action-edit" style={{ height: 36, padding: '0 1rem' }}>
              <RotateCcw size={13} /> Effacer les filtres
            </button>
          )}
        </div>
      ) : groupByLevel && groupedSections ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {groupedSections.map(({ info, items }) => {
            const isCollapsed = Boolean(collapsedGroups[info.key]);
            return (
              <div
                key={info.key}
                style={{
                  background: 'var(--bg-card)',
                  borderRadius: 15,
                  border: '1px solid var(--border)',
                  boxShadow: 'var(--shadow-card)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setCollapsedGroups((prev) => ({ ...prev, [info.key]: !prev[info.key] }))}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.78rem 1rem',
                    border: 'none',
                    borderBottom: isCollapsed ? 'none' : '1px solid var(--border)',
                    background: 'var(--bg-surface, var(--bg-glass))',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    {isCollapsed ? <ChevronRight size={16} color="var(--text-muted)" /> : <ChevronDown size={16} color="var(--text-muted)" />}
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: info.dot }} />
                    <span style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-main)' }}>{info.full}</span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, padding: '0.12rem 0.5rem', borderRadius: 99, background: info.bg, color: info.color, border: `1px solid ${info.border}` }}>
                      {items.length} QCM
                    </span>
                  </div>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-subtle)', fontWeight: 700 }}>
                    {items.reduce((s, e) => s + (e.questionsCount || e.questions?.length || 0), 0)} questions
                  </span>
                </button>
                {!isCollapsed && renderExamCollection(items)}
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            background: 'var(--bg-card)',
            borderRadius: 16,
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-card)',
            overflow: 'hidden',
          }}
        >
          {renderExamCollection(paginatedExams)}

          {/* Smart Pagination Bar */}
          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-surface, var(--bg-glass))',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                Page <strong style={{ color: 'var(--text-main)' }}>{safePage}</strong> / {totalPages} · {filtered.length} QCM
              </span>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-action-pill btn-action-edit"
                  style={{ opacity: safePage <= 1 ? 0.45 : 1 }}
                >
                  <ChevronLeft size={14} /> Précédent
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-action-pill btn-action-edit"
                  style={{ opacity: safePage >= totalPages ? 0.45 : 1 }}
                >
                  Suivant <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Sticky Floating Bulk Action Bar ── */}
      {selectedIds.size > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="animate-fade-in"
            style={{
              position: 'fixed',
              bottom: 18,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 10050,
              maxWidth: 'calc(100vw - 24px)',
              background: '#0f172a',
              color: '#fff',
              borderRadius: 14,
              padding: '0.55rem 0.85rem',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.42)',
              border: '1px solid rgba(255,255,255,0.12)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: '0.78rem', fontWeight: 800, padding: '0.2rem 0.55rem', borderRadius: 8, background: 'rgba(113,109,242,0.28)', color: '#c7d2fe' }}>
              {selectedIds.size} sélectionné{selectedIds.size > 1 ? 's' : ''}
            </span>

            <button type="button" disabled={bulkBusy} onClick={() => runBulkAction('activate')} className="btn-action-pill" style={{ background: 'rgba(16,185,129,0.2)', color: '#6ee7b7', borderColor: 'rgba(16,185,129,0.35)' }}>
              <Eye size={13} /> Activer
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => runBulkAction('deactivate')} className="btn-action-pill" style={{ background: 'rgba(255,255,255,0.09)', color: '#e2e8f0' }}>
              <EyeOff size={13} /> Masquer
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => runBulkAction('freemium')} className="btn-action-pill" style={{ background: 'rgba(16,185,129,0.16)', color: '#a7f3d0' }}>
              <Unlock size={13} /> Gratuit
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => runBulkAction('premium')} className="btn-action-pill" style={{ background: 'rgba(245,158,11,0.2)', color: '#fcd34d' }}>
              <Crown size={13} /> VIP
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => runBulkAction('archive')} className="btn-action-pill" style={{ background: 'rgba(139,92,246,0.22)', color: '#ddd6fe' }}>
              <Archive size={13} /> {archiveTab === 'active' ? 'Archiver' : 'Restaurer'}
            </button>
            <button type="button" disabled={bulkBusy} onClick={() => setBulkDeleteConfirm(true)} className="btn-action-pill" style={{ background: 'rgba(239,68,68,0.24)', color: '#fca5a5' }}>
              <Trash2 size={13} /> Supprimer
            </button>

            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              title="Annuler la sélection"
              style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 4, display: 'flex' }}
            >
              <X size={16} />
            </button>
          </div>,
          document.body
        )}

      {/* ── Unclippable Floating Portal Menu (Desktop Popover / Mobile Bottom Sheet) ── */}
      {floatingMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setFloatingMenu(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10070,
              background: isMobile ? 'rgba(15, 23, 42, 0.5)' : 'transparent',
              backdropFilter: isMobile ? 'blur(4px)' : 'none',
              display: isMobile ? 'flex' : 'block',
              alignItems: 'flex-end',
            }}
          >
            <div
              className="animate-fade-in"
              style={
                isMobile
                  ? {
                      width: '100%',
                      background: 'var(--bg-card)',
                      borderTop: '1px solid var(--border)',
                      borderRadius: '20px 20px 0 0',
                      padding: '0.75rem 0.9rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
                      boxShadow: '0 -12px 40px rgba(15, 23, 42, 0.3)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }
                  : {
                      position: 'fixed',
                      top: floatingMenu.pos?.top ?? 120,
                      left: floatingMenu.pos?.left ?? 120,
                      width: floatingMenu.type === 'omr' ? 250 : 238,
                      background: 'var(--bg-card)',
                      backdropFilter: 'blur(16px)',
                      borderRadius: 13,
                      border: '1px solid var(--border)',
                      boxShadow: '0 16px 38px -6px rgba(15, 23, 42, 0.3), 0 4px 12px rgba(0, 0, 0, 0.08)',
                      padding: '0.45rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }
              }
            >
              {isMobile && (
                <>
                  <div style={{ width: 38, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto 0.55rem' }} />
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)', padding: '0 0.55rem 0.45rem', borderBottom: '1px solid var(--border)', marginBottom: 4 }} dir="auto">
                    {floatingMenu.exam.name}
                  </div>
                </>
              )}

              {floatingMenu.type === 'omr' ? (
                <>
                  <div style={{ padding: '0.2rem 0.65rem 0.15rem', fontSize: '0.67rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}>
                    Feuille & Scanner OMR v3
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      handleDownloadOMR(floatingMenu.exam, false);
                      setFloatingMenu(null);
                    }}
                    disabled={downloadingOmrId === `${floatingMenu.exam.id}-blank`}
                    className="menu-item-btn"
                  >
                    <div style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(14, 165, 233, 0.12)', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <FileText size={13} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>Feuille Vierge (Élèves)</div>
                      <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>Grille OMR v3 prête à imprimer</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleDownloadOMR(floatingMenu.exam, true);
                      setFloatingMenu(null);
                    }}
                    disabled={downloadingOmrId === `${floatingMenu.exam.id}-ans`}
                    className="menu-item-btn"
                  >
                    <div style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(16, 185, 129, 0.12)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <CheckCircle2 size={13} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--emerald)' }}>Feuille Corrigée (Clé)</div>
                      <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>Bonnes réponses pré-noircies</div>
                    </div>
                  </button>

                  <div style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      handleOpenScanner(target);
                    }}
                    className="menu-item-btn"
                  >
                    <div style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(113, 109, 242, 0.14)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Camera size={13} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--violet)' }}>Scanner les copies (OMR)</div>
                      <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>Ouvre le scanner avec ce QCM</div>
                    </div>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      setPreviewExam(target);
                    }}
                    className="menu-item-btn"
                  >
                    <Eye size={14} color="var(--violet)" />
                    <span>Aperçu rapide (KaTeX)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      handleOpenScanner(target);
                    }}
                    className="menu-item-btn"
                  >
                    <Camera size={14} color="#0284c7" />
                    <span>Scanner les copies (OMR)</span>
                  </button>

                  <div style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      handleDuplicateExam(target);
                    }}
                    className="menu-item-btn"
                  >
                    <Copy size={14} color="#0284c7" />
                    <span>Dupliquer ce QCM</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      handleGenerateModelB(target);
                    }}
                    className="menu-item-btn"
                  >
                    <Shuffle size={14} color="#d97706" />
                    <span>Générer Modèle B (Anti-Triche)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      downloadCSV(target);
                    }}
                    disabled={!(floatingMenu.exam.questionsCount || floatingMenu.exam.questions?.length)}
                    className="menu-item-btn"
                    style={{ opacity: floatingMenu.exam.questionsCount || floatingMenu.exam.questions?.length ? 1 : 0.4 }}
                  >
                    <Download size={14} color="var(--emerald)" />
                    <span>Télécharger CSV</span>
                  </button>

                  <div style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />

                  <button
                    type="button"
                    onClick={() => {
                      toggleExamStatus(floatingMenu.exam.id);
                      setFloatingMenu(null);
                    }}
                    className="menu-item-btn"
                  >
                    {floatingMenu.exam.isActive === false ? (
                      <>
                        <Eye size={14} color="var(--emerald)" />
                        <span>Rendre Actif</span>
                      </>
                    ) : (
                      <>
                        <EyeOff size={14} color="#d97706" />
                        <span>Masquer aux élèves</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextTier = isExamPremium(floatingMenu.exam) ? 'freemium' : 'premium';
                      updateExamDetails(floatingMenu.exam.id, { tier: nextTier });
                      showToast(nextTier === 'premium' ? 'Passé en VIP Premium' : 'Passé en accès Gratuit');
                      setFloatingMenu(null);
                    }}
                    className="menu-item-btn"
                  >
                    {isExamPremium(floatingMenu.exam) ? (
                      <>
                        <Unlock size={14} color="var(--emerald)" />
                        <span>Passer en Gratuit</span>
                      </>
                    ) : (
                      <>
                        <Crown size={14} color="#d97706" />
                        <span>Passer en VIP Premium</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      setScoringExam(target);
                    }}
                    className="menu-item-btn"
                  >
                    <Scale size={14} color="#059669" />
                    <span>Barème &amp; pénalité ({formatScoringRule(resolveExamScoring(floatingMenu.exam, schoolBranding))})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      toggleArchiveExam(floatingMenu.exam.id);
                      setFloatingMenu(null);
                    }}
                    className="menu-item-btn"
                  >
                    <Archive size={14} color="var(--violet)" />
                    <span>{floatingMenu.exam.isArchived ? 'Désarchiver' : 'Archiver'}</span>
                  </button>

                  <div style={{ height: 1, background: 'var(--border)', margin: '4px 6px' }} />

                  <button
                    type="button"
                    onClick={() => {
                      const target = floatingMenu.exam;
                      setFloatingMenu(null);
                      setDeleteConfirmExam(target);
                    }}
                    className="menu-item-btn danger"
                  >
                    <Trash2 size={14} color="var(--danger)" />
                    <span>Supprimer définitivement</span>
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* ── Quick KaTeX Preview Drawer ── */}
      {previewExam && (
        <ExamQuickPreviewDrawer
          exam={previewExam}
          levelInfo={getLevelBadgeInfo(previewExam.level, previewExam.school)}
          isMobile={isMobile}
          loadExamQuestions={loadExamQuestions}
          onClose={() => setPreviewExam(null)}
          onPrintSubject={handlePrintExamSubject}
          onPrintCorrection={handlePrintExamCorrection}
          onDownloadOmr={handleDownloadOMR}
          onOpenScanner={handleOpenScanner}
          onEdit={(ex) => navigate(`/admin/exams/${ex.id}/edit`)}
        />
      )}

      {/* ── QCM Scoring & Penalty Quick Config Modal ── */}
      {scoringExam && (
        <QcmScoringModal
          exam={scoringExam}
          schoolBranding={schoolBranding}
          onClose={() => setScoringExam(null)}
          onSave={async (nextScoring, nextQuestions = null) => {
            const patch = {
              scoring: nextScoring,
              ...(Array.isArray(nextQuestions) ? { questions: nextQuestions } : {}),
            };
            await updateExamDetails(scoringExam.id, patch);
            showToast(`Barème mis à jour (${formatScoringRule(nextScoring, { includeEmpty: true })}) ✓`, 'success');
          }}
        />
      )}

      {/* ── E-Book Modal ── */}
      {showEbook && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)', zIndex: 10080, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: 560, padding: '1.75rem', borderRadius: 18, boxShadow: '0 30px 60px -12px rgba(0,0,0,0.6)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-main)' }}>
                  <BookOpen size={19} style={{ color: 'var(--violet)' }} /> Générer un E-Book
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Compilez toutes les questions d&apos;un domaine en un livret complet imprimable
                </p>
              </div>
              <button type="button" onClick={() => setShowEbook(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}>
                <X size={20} />
              </button>
            </div>

            {loadingEbookData ? (
              <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Loader2 size={28} className="spin" style={{ color: 'var(--violet)', marginBottom: '0.75rem' }} />
                <p style={{ fontWeight: 700, fontSize: '0.88rem' }}>Chargement des données de l&apos;E-book...</p>
              </div>
            ) : topicList.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                Aucun topic trouvé. Importez d&apos;abord des examens avec questions.
              </p>
            ) : (
              <>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-subtle)', marginBottom: '0.65rem', fontWeight: 700 }}>
                  Sélectionnez un domaine à compiler :
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.5rem', maxHeight: 320, overflowY: 'auto', paddingRight: 4, marginBottom: '1.3rem' }}>
                  {topicList.map(([topic, qs]) => (
                    <button
                      type="button"
                      key={topic}
                      onClick={() => setSelectedTopic(topic)}
                      style={{
                        padding: '0.7rem 0.9rem',
                        borderRadius: 11,
                        border: `1.5px solid ${selectedTopic === topic ? 'var(--violet)' : 'var(--border)'}`,
                        background: selectedTopic === topic ? 'var(--violet-soft)' : 'var(--bg-base)',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '0.83rem', color: selectedTopic === topic ? 'var(--violet)' : 'var(--text-main)' }}>
                        {topic}
                      </div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {qs.length} Q · {[...new Set(qs.map((q) => q._source))].length} QCM
                      </div>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleGenerateEbook}
                  disabled={!selectedTopic}
                  style={{
                    width: '100%',
                    padding: '0.82rem',
                    borderRadius: 12,
                    border: 'none',
                    background: selectedTopic ? 'var(--btn-primary-bg)' : 'var(--bg-glass)',
                    color: selectedTopic ? '#fff' : 'var(--text-subtle)',
                    fontWeight: 800,
                    fontSize: '0.88rem',
                    cursor: selectedTopic ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    boxShadow: selectedTopic ? 'var(--btn-primary-shadow)' : 'none',
                  }}
                >
                  <BookOpen size={17} />
                  {selectedTopic ? `Générer « Guide ${selectedTopic} » (${topicMap[selectedTopic]?.length} Q)` : 'Choisissez un domaine'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Single Delete Confirmation Modal ── */}
      {deleteConfirmExam && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)', zIndex: 10085, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }}>
          <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: 420, padding: '1.85rem', borderRadius: 20, border: '1px solid var(--border)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)', textAlign: 'center' }}>
            <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.1rem', border: '1px solid rgba(239,68,68,0.2)' }}>
              <Trash2 size={23} color="var(--danger)" />
            </div>
            <h3 style={{ fontWeight: 800, fontSize: '1.15rem', marginBottom: '0.45rem', color: 'var(--text-main)' }}>
              Supprimer ce QCM ?
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
              Êtes-vous sûr de vouloir supprimer définitivement <strong>{deleteConfirmExam.name}</strong> ? Cette action est irréversible.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={() => setDeleteConfirmExam(null)}
                style={{ flex: 1, padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deleteConfirmExam;
                  setDeleteConfirmExam(null);
                  try {
                    await deleteExam(target.id);
                    showToast(`QCM supprimé : « ${target.name} »`);
                  } catch (err) {
                    showToast(err?.message || 'Erreur lors de la suppression.', 'error');
                  }
                }}
                style={{ flex: 1, padding: '0.65rem', background: 'var(--danger)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                <Trash2 size={14} /> Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bulk Delete Confirmation Modal ── */}
      {bulkDeleteConfirm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)', zIndex: 10085, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }}>
          <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: 420, padding: '1.85rem', borderRadius: 20, border: '1px solid var(--border)', textAlign: 'center' }}>
            <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.1rem', border: '1px solid rgba(239,68,68,0.2)' }}>
              <Trash2 size={23} color="var(--danger)" />
            </div>
            <h3 style={{ fontWeight: 800, fontSize: '1.15rem', marginBottom: '0.45rem', color: 'var(--text-main)' }}>
              Supprimer {selectedIds.size} QCM ?
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', lineHeight: 1.5, marginBottom: '1.5rem' }}>
              Les {selectedIds.size} QCM sélectionnés et toutes leurs questions seront définitivement supprimés de la base de données.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setBulkDeleteConfirm(false)}
                style={{ flex: 1, padding: '0.65rem', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer' }}
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => runBulkAction('delete')}
                style={{ flex: 1, padding: '0.65rem', background: 'var(--danger)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 800, fontSize: '0.84rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                {bulkBusy ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Live QCM Print Studio Pro Modal ── */}
      {printStudioState && (
        <QcmPrintStudioModal
          exam={printStudioState.exam}
          initialMode={printStudioState.mode}
          schoolsList={schools}
          schoolBranding={schoolBranding}
          onClose={() => setPrintStudioState(null)}
          onTemplateSaved={(nextTpl) => setPdfStyle(nextTpl)}
          onUpdateScoring={async (examId, nextScoring) => {
            await updateExamDetails(examId, { scoring: nextScoring });
            setPrintStudioState((prev) =>
              prev ? { ...prev, exam: { ...prev.exam, scoring: nextScoring } } : null
            );
          }}
        />
      )}
    </div>
  );
}
