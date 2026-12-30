import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getActiveLessons } from '../services/lessonService';
import {
  GraduationCap, Search, ArrowLeft, BookOpen, CheckCircle2,
  User, ChevronRight, Sparkles, BookOpenCheck, QrCode,
  FileDown, Play, Clock, BrainCircuit, Calendar, Award, X, Layers, ListOrdered
} from 'lucide-react';
import { getStudentSyllabus } from '../services/homeShowcaseService';
import { getSyllabusForLevel } from '../utils/moroccanSyllabus';
import OfficialSyllabusChapters from '../components/OfficialSyllabusChapters';
import StudentQrScannerModal from '../components/StudentQrScannerModal';
import useIsMobile from '../hooks/useIsMobile';
import { renderWithMath } from '../utils/mathRenderer';
import { mapLegacySchoolToLevel, normalizeLevel, getLevelCycleId } from '../utils/levelHelpers';
import { getCompletedLessons, toggleCompletedLesson, STUDENT_PROGRESS_EVENT } from '../utils/studentProgressStorage';

const DOC_TYPE_META = {
  devoir_prime: { label: '⭐ DEVOIR PRIME', color: '#d97706', bg: 'rgba(245, 158, 11, 0.14)', accent: '#f59e0b' },
  homework:     { label: 'Devoir surveillé', color: 'var(--danger)', bg: 'rgba(239, 68, 68, 0.1)', accent: '#ef4444' },
  exercises:    { label: "Série d'exercices", color: '#d97706', bg: 'rgba(245, 158, 11, 0.1)', accent: '#f59e0b' },
  summary:      { label: 'Résumé', color: 'var(--emerald)', bg: 'rgba(16, 185, 129, 0.12)', accent: '#10b981' },
  national:     { label: 'Examen National', color: '#0369a1', bg: 'rgba(3, 105, 161, 0.12)', accent: '#0284c7' },
  concours:     { label: 'Concours', color: 'var(--emerald)', bg: 'rgba(16, 185, 129, 0.12)', accent: '#10b981' },
  ebook:        { label: 'E-Book', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.12)', accent: '#0ea5e9' },
  course:       { label: 'Cours', color: '#4f46e5', bg: 'rgba(99, 102, 241, 0.12)', accent: '#6366f1' },
};

const resolveResourceDocType = (l) => {
  if (!l) return 'course';
  const raw = String(l.docType || l.doc_type || l.content?.doc_type || '').toLowerCase().trim();
  if (raw === 'summary' || l.content?.is_summary) return 'summary';
  if (raw === 'national') return 'national';
  if (raw === 'concours' || l.isExam) return 'concours';
  if (raw === 'devoir_prime' || (Array.isArray(l.content?.devoir_prime_exercises) && l.content.devoir_prime_exercises.length > 0)) return 'devoir_prime';
  if (raw === 'homework' || raw === 'devoir') return 'homework';
  if (raw === 'exercice_synthese') return 'exercice_synthese';
  if (raw === 'olympiades') return 'olympiades';
  if (raw === 'exercises' || raw === 'serie') return 'exercises';
  if (raw === 'ebook') return 'ebook';
  return 'course';
};
import { generateSubjectHTML, generateCorrectionHTML, openPrintWindow } from '../utils/generateExamPDF';
import { generateAnswerSheet } from '../utils/generateAnswerSheet';

const MAIN_LEVELS = [
  {
    id: 'tc',
    name: 'Tronc Commun',
    subName: 'Tronc Commun',
    desc: 'Année de tronc commun pour s\'orienter vers les filières du baccalauréat.',
    icon: GraduationCap,
    gradient: 'linear-gradient(135deg, #10B981, #059669)',
    bgSoft: 'rgba(16, 185, 129, 0.05)',
    textColor: '#10B981',
    branches: [
      {
        id: 'common_core_sci',
        name: 'Tronc Commun Scientifique',
        subName: 'Tronc Commun Sciences',
        desc: 'Bases en Mathématiques, Physique-Chimie et SVT.'
      },
      {
        id: 'common_core_arts',
        name: 'Tronc Commun Littéraire',
        subName: 'Tronc Commun Lettres',
        desc: 'Bases en Langues, Littérature et Sciences Humaines.'
      }
    ]
  },
  {
    id: '1bac',
    name: '1ère Année Baccalauréat',
    subName: '1ère Année Bac',
    desc: 'Préparation aux examens régionaux marocains.',
    icon: Sparkles,
    gradient: 'linear-gradient(135deg, #3B82F6, #1D4ED8)',
    bgSoft: 'rgba(59, 130, 246, 0.05)',
    textColor: '#3B82F6',
    branches: [
      {
        id: '1bac_sci',
        name: '1ère Bac Sciences Expérimentales',
        subName: '1ère Bac Sciences Exp.',
        desc: 'Physique-Chimie, SVT, Mathématiques et Français.'
      },
      {
        id: '1bac_arts',
        name: '1ère Bac Littéraire',
        subName: '1ère Bac Lettres',
        desc: 'Matières littéraires et examen régional.'
      }
    ]
  },
  {
    id: '2bac',
    name: '2ème Année Baccalauréat',
    subName: '2ème Année Bac',
    desc: 'Dernière ligne droite pour l\'obtention du diplôme national du Baccalauréat.',
    icon: BookOpenCheck,
    gradient: 'linear-gradient(135deg, #8B5CF6, #6D28D9)',
    bgSoft: 'rgba(139, 92, 246, 0.05)',
    textColor: '#8B5CF6',
    branches: [
      {
        id: '2bac_sm',
        name: '2ème Bac Sciences Mathématiques',
        subName: '2ème Bac Sciences Maths',
        desc: 'Préparation intensive aux écoles d\'ingénieurs (Sciences Maths A & B).'
      },
      {
        id: '2bac_pc_svt',
        name: '2ème Bac Sciences Expérimentales',
        subName: '2ème Bac PC / SVT',
        desc: 'Préparation au concours de Médecine, ENSA et facultés des sciences.'
      },
      {
        id: '2bac_arts',
        name: '2ème Bac Lettres & Sciences Humaines',
        subName: '2ème Bac Lettres & Sc. Humaines',
        desc: 'Filière littéraire nationale.'
      }
    ]
  }
];

export default function LevelsPage() {
  const { user, exams, schools, loadExamQuestions, trackDownload, getStudentStats } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);
  const [searchParams, setSearchParams] = useSearchParams();

  // Navigation states synced with URL search params (?level=2bac&branch=2bac_pc_svt)
  const selectedParentId = searchParams.get('level') || null;
  const selectedBranchId = searchParams.get('branch') || null;
  const isManualBrowseAll = searchParams.get('browse') === 'all';

  const setSelectedParentId = (parentId) => {
    if (parentId) {
      setSearchParams({ level: parentId });
    } else {
      setSearchParams({ browse: 'all' });
    }
  };

  const setSelectedBranchId = (branchId) => {
    if (branchId) {
      setSearchParams({ level: selectedParentId || '', branch: branchId });
    } else if (selectedParentId) {
      setSearchParams({ level: selectedParentId, browse: 'all' });
    } else {
      setSearchParams({ browse: 'all' });
    }
  };

  // Auto-route students straight into their registered branch on initial /levels entry
  useEffect(() => {
    if (user?.role === 'student' && user?.level && !selectedParentId && !selectedBranchId && !isManualBrowseAll) {
      const norm = normalizeLevel(user.level);
      const cycleId = getLevelCycleId(norm);
      const parentObj = MAIN_LEVELS.find(p => p.id === cycleId);
      const branchExists = parentObj?.branches?.some(b => b.id === norm);
      const resolvedBranch = branchExists ? norm : parentObj?.branches?.[0]?.id;
      if (parentObj && resolvedBranch) {
        setSearchParams({ level: parentObj.id, branch: resolvedBranch }, { replace: true });
      }
    }
  }, [user?.role, user?.level, selectedParentId, selectedBranchId, isManualBrowseAll, setSearchParams]);

  // Track completed lessons live for student badges
  const [completedIds, setCompletedIds] = useState(() => getCompletedLessons(user));
  useEffect(() => {
    const sync = () => setCompletedIds(getCompletedLessons(user));
    sync();
    window.addEventListener(STUDENT_PROGRESS_EVENT, sync);
    return () => window.removeEventListener(STUDENT_PROGRESS_EVENT, sync);
  }, [user]);

  // Remember the exact origin so lesson viewer can return reliably
  useEffect(() => {
    const fullUrl = window.location.pathname + window.location.search;
    sessionStorage.setItem('last_lessons_origin', fullUrl);
  }, [selectedParentId, selectedBranchId]);

  const [lessons, setLessons] = useState([]);
  const [syllabusItems, setSyllabusItems] = useState([]);
  const [customChapters, setCustomChapters] = useState([]);
  const [currentClassChapterKey, setCurrentClassChapterKey] = useState('');
  const [latestClassTopic, setLatestClassTopic] = useState('');
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('Tous');
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'course', 'summary', 'exercises', 'homework', ...
  const [semesterFilter, setSemesterFilter] = useState('all'); // 'all' | 'S1' | 'S2'
  const [syllabusCatFilter, setSyllabusCatFilter] = useState('all'); // 'all' | 'course' | 'exercises' | 'devoir'
  const [onlyWithContent, setOnlyWithContent] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all', 'todo', 'done'
  const sortBy = 'recent';
  const [lessonViewMode, setLessonViewMode] = useState('syllabus'); // 'syllabus' | 'cards' | 'list'
  const [showQrScanner, setShowQrScanner] = useState(false);

  const studentStats = useMemo(() => (typeof getStudentStats === 'function' ? getStudentStats() : {}), [getStudentStats]);

  const handleToggleCompleted = (e, lessonId) => {
    e?.stopPropagation?.();
    if (!lessonId) return;
    const next = toggleCompletedLesson(user, lessonId);
    setCompletedIds(next);
  };

  // Load active lessons + official student syllabus mapping in parallel
  useEffect(() => {
    const fetchLessons = async () => {
      setLoading(true);
      try {
        const targetClassId = user?.classId || user?.class_id || '';
        const [data, syl] = await Promise.all([
          getActiveLessons(),
          getStudentSyllabus(targetClassId).catch(() => ({ items: [], customChapters: [] })),
        ]);
        setLessons(data || []);
        setSyllabusItems(syl?.items || []);
        setCustomChapters(syl?.customChapters || []);
        setCurrentClassChapterKey(syl?.currentClassChapterKey || '');
        setLatestClassTopic(syl?.latestClassTopic || '');
      } catch (err) {
        console.error('[LevelsPage] Error loading lessons:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchLessons();
  }, [user?.classId, user?.class_id]);

  // Combine lessons and exams into a single resources list
  const allResources = useMemo(() => {
    const rawLessons = lessons;
    const normalizedExams = (exams || [])
      .filter(e => !e.isArchived)
      .map(e => {
        const examLvl = e.level || mapLegacySchoolToLevel(e.school);
        return {
          id: `exam_${e.id}`,
          title: e.name,
          subject: 'Mathématiques', // default subject for filters compatibility
          docType: 'concours',
          teacher: e.year ? `Annales ${e.year}` : 'Concours Officiel',
          isExam: true,
          examId: e.id,
          tier: e.tier,
          level: examLvl,
          year: e.year,
          questions: e.questions,
          pdfUrl: e.pdfUrl,
          schools: e.tier === 'premium' ? ['premium'] : []
        };
      });
    return [...rawLessons, ...normalizedExams];
  }, [lessons, exams]);

  // Compute counts for parent levels
  const parentCounts = useMemo(() => {
    const counts = {};
    MAIN_LEVELS.forEach(parent => {
      const branchIds = parent.branches.map(b => b.id);
      counts[parent.id] = allResources.filter(l => branchIds.includes(normalizeLevel(l.level))).length;
    });
    return counts;
  }, [allResources]);

  // Compute counts for branches
  const branchCounts = useMemo(() => {
    const counts = {};
    MAIN_LEVELS.forEach(parent => {
      parent.branches.forEach(branch => {
        counts[branch.id] = allResources.filter(l => {
          const normLvl = normalizeLevel(l.level);
          if (normLvl === branch.id) return true;
          if (l.docType === 'concours' || l.isExam) {
            if ((normLvl === '2bac_pc_svt' || normLvl === '2bac_sm') && (branch.id === '2bac_pc_svt' || branch.id === '2bac_sm')) {
              return true;
            }
          }
          return false;
        }).length;
      });
    });
    return counts;
  }, [allResources]);

  // Current active data
  const selectedParent = useMemo(() => {
    return MAIN_LEVELS.find(p => p.id === selectedParentId);
  }, [selectedParentId]);

  const selectedBranch = useMemo(() => {
    if (!selectedParent) return null;
    return selectedParent.branches.find(b => b.id === selectedBranchId);
  }, [selectedParent, selectedBranchId]);

  // Lessons list filtered by the selected branch
  const branchLessons = useMemo(() => {
    if (!selectedBranchId) return [];
    return allResources.filter(l => {
      const normLvl = normalizeLevel(l.level);
      if (normLvl === selectedBranchId) return true;
      if (l.docType === 'concours' || l.isExam) {
        if ((normLvl === '2bac_pc_svt' || normLvl === '2bac_sm') && (selectedBranchId === '2bac_pc_svt' || selectedBranchId === '2bac_sm')) {
          return true;
        }
      }
      return false;
    });
  }, [allResources, selectedBranchId]);

  // Tab & Subject counts inside branch
  const branchStats = useMemo(() => {
    const tabCounts = {
      all: branchLessons.length,
      course: 0,
      summary: 0,
      ebook: 0,
      exercises: 0,
      homework: 0,
      devoir_prime: 0,
      concours: 0,
      national: 0,
    };
    const subjectCounts = {};
    let trackableTotal = 0;
    let completedCount = 0;

    branchLessons.forEach((l) => {
      const dt = resolveResourceDocType(l);
      if (tabCounts[dt] !== undefined) tabCounts[dt] += 1;
      if (dt === 'summary' || l.content?.is_summary) {
        tabCounts.summary = dt === 'summary' ? tabCounts.summary : tabCounts.summary + 1;
      }
      if (l.subject) {
        subjectCounts[l.subject] = (subjectCounts[l.subject] || 0) + 1;
      }
      if (!l.isExam) {
        trackableTotal += 1;
        if (completedIds.includes(String(l.id))) completedCount += 1;
      }
    });

    const progressPct = trackableTotal > 0 ? Math.round((completedCount / trackableTotal) * 100) : 0;
    return { tabCounts, subjectCounts, trackableTotal, completedCount, progressPct };
  }, [branchLessons, completedIds]);

  // Strict assigned-only docs & chapter stats for selectedBranchId
  const assignedBranchMeta = useMemo(() => {
    if (!selectedBranchId) {
      return { docs: [], chaptersTotal: 0, chaptersActive: 0, course: 0, exercises: 0, devoir: 0, doneCount: 0, pct: 0 };
    }
    const chapters = getSyllabusForLevel(selectedBranchId, customChapters);
    const chapKeySet = new Set(chapters.map(c => c.key));
    const docs = syllabusItems.filter(s => s.chapterKey && chapKeySet.has(s.chapterKey));
    const activeKeys = new Set(docs.map(d => d.chapterKey));
    let course = 0;
    let exercises = 0;
    let devoir = 0;
    let doneCount = 0;
    for (const d of docs) {
      if (d.category === 'exercises') exercises++;
      else if (d.category === 'devoir') devoir++;
      else course++;
      if (completedIds.includes(String(d.id))) doneCount++;
    }
    const pct = docs.length > 0 ? Math.round((doneCount / docs.length) * 100) : 0;
    return {
      docs,
      chaptersTotal: chapters.length,
      chaptersActive: activeKeys.size,
      course,
      exercises,
      devoir,
      doneCount,
      pct,
    };
  }, [selectedBranchId, customChapters, syllabusItems, completedIds]);
  // Filter & sort lessons (used for Concours & Annales tab)
  const filteredLessons = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    const list = branchLessons.filter(l => {
      const matchesSearch = !q ||
        l.title?.toLowerCase().includes(q) ||
        l.teacher?.toLowerCase().includes(q) ||
        l.chapter?.toLowerCase().includes(q);
      const matchesSubject = selectedSubject === 'Tous' || l.subject === selectedSubject || (l.isExam && ['Mathématiques', 'Physique', 'Chimie', 'Sciences'].includes(selectedSubject));
      const dt = resolveResourceDocType(l);
      const isSummaryDoc = dt === 'summary' || Boolean(l.content?.is_summary);
      const matchesTab = activeTab === 'all' || (activeTab === 'summary' ? isSummaryDoc : (activeTab === 'concours' ? (dt === 'concours' || dt === 'national') : dt === activeTab));
      const isDone = !l.isExam && completedIds.includes(String(l.id));
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'done' ? isDone : !isDone);
      return matchesSearch && matchesSubject && matchesTab && matchesStatus;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'alpha') {
        return String(a.title || '').localeCompare(String(b.title || ''), 'fr');
      }
      if (sortBy === 'todo_first') {
        const doneA = !a.isExam && completedIds.includes(String(a.id)) ? 1 : 0;
        const doneB = !b.isExam && completedIds.includes(String(b.id)) ? 1 : 0;
        if (doneA !== doneB) return doneA - doneB;
      }
      const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return tB - tA;
    });
  }, [branchLessons, searchTerm, selectedSubject, activeTab, statusFilter, sortBy, completedIds]);


  const handleDownloadPDF = async (exam) => {
    let questions = exam.questions;
    if (!questions || questions.length === 0) {
      try {
        questions = await loadExamQuestions(exam.examId);
      } catch (err) {
        console.error('Failed to load questions for OMR sheet:', err);
        return;
      }
    }
    await generateAnswerSheet({ id: exam.examId, name: exam.title, school: exam.level || exam.school || selectedBranchId || exam.title, level: exam.level || selectedBranchId, scoring: exam.scoring, questions }, user);
  };

  const handlePrintExam = async (exam, type) => {
    if (type === 'sujet' && exam.pdfUrl) {
      window.open(exam.pdfUrl, '_blank');
      return;
    }

    const isMobile = window.innerWidth <= 768;
    let win = null;
    if (!isMobile) {
      win = window.open('', '_blank');
      if (win) {
        win.document.write('<html><head><title>Génération du PDF...</title></head><body style="background:#09090b;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;margin:0;padding:20px;text-align:center;"><div><h3 style="margin:0 0 10px 0;">GAMA</h3><p style="margin:0;color:#a1a1aa;font-size:0.9rem;">Génération de votre document PDF en cours...</p></div></body></html>');
      }
    }

    try {
      let questions = exam.questions;
      if (!questions || questions.length === 0) {
        questions = await loadExamQuestions(exam.examId);
      }
      const schoolsList = schools && schools.length > 0 ? schools : Array.from(new Set((exams || []).map(e => e.school))).filter(Boolean);

      const targetLevel = exam.level || exam.school || selectedBranchId || exam.title;
      let html = '';
      if (type === 'corrige') {
        html = generateCorrectionHTML(exam.title, targetLevel, exam.year, questions || [], { examId: exam.examId, schoolsList, scoring: exam.scoring });
      } else {
        html = await generateSubjectHTML(exam.title, targetLevel, exam.year, questions || [], { examId: exam.examId, schoolsList, scoring: exam.scoring });
      }

      // Write to localStorage for PrintView / Mobile sync
      localStorage.setItem('print_html', html);

      if (isMobile) {
        window.open(`/print?examId=${exam.examId}&type=${type}`, '_blank');
      } else {
        openPrintWindow(html, type, win);
      }
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      if (win) win.close();
      alert('Erreur lors de la génération du PDF. Veuillez réessayer.');
    }
  };

  return (
    <div className="animate-fade-in" style={{ maxWidth: '1200px', margin: '0 auto', minHeight: '80vh', paddingBottom: '2rem' }}>

      {/* Background radial glow */}
      <div style={{
        position: 'absolute', top: '-10%', right: '-5%', width: '400px', height: '400px', borderRadius: '50%',
        background: 'radial-gradient(circle, rgba(124, 58, 237, 0.04) 0%, transparent 70%)',
        filter: 'blur(80px)', zIndex: 0, pointerEvents: 'none'
      }} />

      {/* ── BREADCRUMBS & NAVIGATION HEADER (compact when inside branch) ── */}
      <header style={{ marginBottom: selectedBranchId ? '0.9rem' : '2.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: selectedBranchId ? 0 : '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <span
              onClick={() => { setSelectedParentId(null); setSelectedBranchId(null); }}
              style={{
                color: selectedParentId ? 'var(--text-muted)' : 'var(--text-main)',
                cursor: selectedParentId ? 'pointer' : 'default',
                fontWeight: 800, fontSize: selectedBranchId ? '0.84rem' : '0.9rem'
              }}
            >
              Niveaux Scolaires
            </span>

            {selectedParentId && (
              <>
                <span style={{ color: 'var(--text-subtle)', fontSize: '0.8rem' }}>/</span>
                <span
                  onClick={() => setSelectedBranchId(null)}
                  style={{
                    color: selectedBranchId ? 'var(--text-muted)' : 'var(--text-main)',
                    cursor: selectedBranchId ? 'pointer' : 'default',
                    fontWeight: 800, fontSize: selectedBranchId ? '0.84rem' : '0.9rem'
                  }}
                >
                  {selectedParent?.name}
                </span>
              </>
            )}

            {selectedBranchId && (
              <>
                <span style={{ color: 'var(--text-subtle)', fontSize: '0.8rem' }}>/</span>
                <span style={{ color: 'var(--text-main)', fontWeight: 850, fontSize: '0.84rem' }}>
                  {selectedBranch?.name}
                </span>
              </>
            )}
          </div>

          {selectedBranchId && (
            <button
              type="button"
              onClick={() => setSearchParams({ browse: 'all' })}
              className="btn-outline"
              style={{ padding: '0.35rem 0.85rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 700 }}
            >
              Changer de niveau
            </button>
          )}
        </div>

        {!selectedBranchId && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              {selectedParentId && (
                <button
                  onClick={() => {
                    setSelectedParentId(null);
                    setSelectedSubject('Tous');
                    setSearchTerm('');
                  }}
                  className="btn-outline"
                  style={{ padding: '0.5rem 0.75rem', borderRadius: '12px' }}
                  title="Changer de niveau"
                >
                  <ArrowLeft size={16} />
                </button>
              )}
              <div>
                <h1 style={{ fontSize: '1.75rem', fontWeight: 900, margin: 0, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--text-main)' }}>
                  <GraduationCap size={28} style={{ color: selectedParent ? selectedParent.textColor : 'var(--violet)' }} />
                  {selectedParent ? selectedParent.name : 'Niveaux'}
                </h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {selectedParent ? (
                    <>
                      <span style={{ direction: 'rtl', fontFamily: 'inherit', fontWeight: 700, color: 'var(--text-subtle)' }}>{selectedParent.subName}</span>
                      <span>—</span>
                      <span>Sélectionnez votre filière / spécialité.</span>
                    </>
                  ) : (
                    <span>Choisissez votre niveau puis votre branche pour accéder aux ressources pédagogiques.</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ── STEP 1: MAIN LEVELS SELECTION ── */}
      {!selectedParentId && (
        <>
          {/* Direct Access Banner: Examens Nationaux 2 Bac */}
          <div
            onClick={() => navigate('/national-exams')}
            className="glass-panel"
            style={{
              marginBottom: '1.5rem',
              padding: '1.25rem 1.75rem',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.12) 0%, rgba(245, 158, 11, 0.05) 100%)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              boxShadow: '0 4px 20px rgba(245, 158, 11, 0.08)'
            }}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = 'none'; }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #d97706, #f59e0b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(217, 119, 6, 0.35)'
              }}>
                <Award size={24} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    Examens Nationaux Unifiés — 2ème Baccalauréat
                  </h3>
                  <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: '#d97706', color: '#fff' }}>
                    Nouveau • Disponible
                  </span>
                </div>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Parcourez tous les sujets des examens nationaux avec corrigés, classement par domaines et impression du recueil complet avec couverture et sommaire.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn"
              style={{
                background: 'linear-gradient(135deg, #d97706, #f59e0b)',
                color: '#fff',
                border: 'none',
                padding: '0.6rem 1.2rem',
                borderRadius: '10px',
                fontWeight: 700,
                fontSize: '0.85rem',
                whiteSpace: 'nowrap',
                flexShrink: 0
              }}
            >
              Voir les examens &rarr;
            </button>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
            gap: '1.5rem',
            marginTop: '1rem'
          }}>
            {MAIN_LEVELS.map((parent) => {
              const IconComponent = parent.icon;
              const count = parentCounts[parent.id] || 0;
              return (
                <div
                  key={parent.id}
                  onClick={() => setSelectedParentId(parent.id)}
                  className="glass-panel"
                  style={{
                    padding: '2.25rem 2rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.25rem',
                    cursor: 'pointer',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-glass)',
                    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.borderColor = parent.textColor;
                    e.currentTarget.style.transform = 'translateY(-4px)';
                    e.currentTarget.style.boxShadow = `0 12px 30px ${parent.bgSoft}`;
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.borderColor = 'var(--border)';
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
                    <div style={{
                      width: '48px', height: '48px', borderRadius: '14px',
                      background: parent.gradient, display: 'flex', alignItems: 'center',
                      justifyContent: 'center', color: '#fff', boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}>
                      <IconComponent size={22} />
                    </div>
                    <div>
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>{parent.name}</h3>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', fontWeight: 600 }}>{parent.subName}</span>
                    </div>
                  </div>

                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.55 }}>
                    {parent.desc}
                  </p>

                  <div style={{
                    marginTop: 'auto', paddingTop: '1.25rem', borderTop: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between'
                  }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 800, color: parent.textColor, background: parent.bgSoft, padding: '0.25rem 0.65rem', borderRadius: '6px' }}>
                      {count} {count > 1 ? 'Ressources' : 'Ressource'}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                      Voir les sections <ChevronRight size={14} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── STEP 2: BRANCHES/SECTIONS SELECTION (within selected level) ── */}
      {selectedParentId && !selectedBranchId && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
          gap: '1.5rem',
          marginTop: '1rem'
        }}>
          {selectedParent?.branches.map((branch) => {
            const count = branchCounts[branch.id] || 0;
            return (
              <div
                key={branch.id}
                onClick={() => setSelectedBranchId(branch.id)}
                className="glass-panel"
                style={{
                  padding: '2rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  cursor: 'pointer',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-glass)',
                  transition: 'all 0.2s ease',
                  position: 'relative'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = selectedParent.textColor;
                  e.currentTarget.style.transform = 'translateY(-3px)';
                  e.currentTarget.style.boxShadow = `0 10px 25px ${selectedParent.bgSoft}`;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: '0 0 0.2rem 0', color: 'var(--text-main)' }}>{branch.name}</h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', fontWeight: 600 }}>{branch.subName}</span>
                </div>

                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                  {branch.desc}
                </p>

                <div style={{
                  marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--border)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  fontSize: '0.8rem'
                }}>
                  <span style={{ fontWeight: 800, color: selectedParent.textColor }}>
                    {count} Ressources
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', fontWeight: 700, color: 'var(--text-muted)' }}>
                    Accéder aux cours <ChevronRight size={13} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── STEP 3: LESSONS LIST (within selected branch) ── */}
      {selectedBranchId && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <style>{`
            .lv-progress-banner {
              background: var(--bg-card);
              border: 1px solid var(--border);
              border-radius: 18px;
              padding: 1.05rem 1.25rem;
              box-shadow: var(--shadow-card);
              display: flex;
              flex-wrap: wrap;
              align-items: center;
              justify-content: space-between;
              gap: 1rem;
            }
            .lv-dock {
              background: var(--bg-card);
              border: 1px solid var(--border);
              border-radius: 18px;
              padding: 0.95rem 1.1rem;
              box-shadow: var(--shadow-card);
              display: flex;
              flex-direction: column;
              gap: 0.85rem;
            }
            .lv-dock-row {
              display: flex;
              align-items: center;
              justify-content: space-between;
              flex-wrap: wrap;
              gap: 0.75rem;
            }
            .lv-search-wrap {
              position: relative;
              flex: 1 1 260px;
              max-width: 400px;
            }
            .lv-search-input {
              width: 100%;
              box-sizing: border-box;
              padding: 0.65rem 2.3rem 0.65rem 2.5rem;
              background: var(--bg-glass);
              border: 1px solid var(--border);
              border-radius: 12px;
              color: var(--text-main);
              outline: none;
              font-size: 0.86rem;
              font-weight: 600;
              transition: border-color 0.18s ease, box-shadow 0.18s ease;
            }
            .lv-search-input:focus {
              border-color: var(--violet);
              box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.12);
            }
            .lv-bento-grid {
              display: grid;
              grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
              gap: 1rem;
            }
            .lv-bento-card {
              background: var(--bg-card);
              border: 1px solid var(--border);
              border-radius: 18px;
              padding: 1.15rem 1.2rem 1.05rem;
              display: flex;
              flex-direction: column;
              gap: 0.75rem;
              cursor: pointer;
              position: relative;
              overflow: hidden;
              box-shadow: var(--shadow-card);
              transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
            }
            .lv-bento-card:hover {
              transform: translateY(-3px);
              border-color: var(--violet);
              box-shadow: var(--shadow-lg);
            }
            .lv-bento-card__strip {
              position: absolute;
              top: 0;
              left: 0;
              right: 0;
              height: 3.5px;
            }
            @media (max-width: 768px) {
              .lv-progress-banner {
                padding: 0.85rem 0.95rem;
                border-radius: 15px;
                gap: 0.75rem;
              }
              .lv-dock {
                padding: 0.8rem 0.85rem;
                border-radius: 15px;
                gap: 0.65rem;
              }
              .lv-search-wrap {
                max-width: 100%;
                flex-basis: 100%;
              }
              .lv-bento-card {
                padding: 0.95rem;
                border-radius: 15px;
              }
              .exam-actions-container {
                width: 100%;
                flex-wrap: wrap;
                gap: 0.45rem !important;
              }
              .exam-actions-container .exam-action-btn {
                flex: 1 1 calc(50% - 0.25rem);
                justify-content: center;
                padding: 0.5rem 0.75rem !important;
              }
            }
          `}</style>

          {/* Branch Progress & Quick Study Bar (unified assigned-first header) */}
          <div className="lv-progress-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 220px', minWidth: 0 }}>
              <div style={{
                width: 42, height: 42, borderRadius: '12px',
                background: selectedParent?.bgSoft || 'var(--violet-soft)',
                color: selectedParent?.textColor || 'var(--violet)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>
                <Layers size={20} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.32rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 850, color: 'var(--text-main)' }}>
                    {selectedBranch?.name} — {lessonViewMode === 'syllabus' && activeTab !== 'concours'
                      ? `${assignedBranchMeta.chaptersActive} chapitre${assignedBranchMeta.chaptersActive > 1 ? 's' : ''} actif${assignedBranchMeta.chaptersActive > 1 ? 's' : ''} • ${assignedBranchMeta.doneCount} / ${assignedBranchMeta.docs.length} terminé${assignedBranchMeta.doneCount !== 1 ? 's' : ''}`
                      : `Progression • ${branchStats.completedCount} / ${branchStats.trackableTotal} fiche${branchStats.trackableTotal !== 1 ? 's' : ''} terminée${branchStats.completedCount !== 1 ? 's' : ''}`}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--emerald)', fontVariantNumeric: 'tabular-nums' }}>
                    {lessonViewMode === 'syllabus' && activeTab !== 'concours' ? assignedBranchMeta.pct : branchStats.progressPct}%
                  </span>
                </div>
                <div style={{ width: '100%', height: '6px', borderRadius: '99px', background: 'var(--bg-glass)', overflow: 'hidden' }}>
                  <div style={{
                    width: `${lessonViewMode === 'syllabus' && activeTab !== 'concours' ? assignedBranchMeta.pct : branchStats.progressPct}%`,
                    height: '100%',
                    borderRadius: '99px',
                    background: 'linear-gradient(90deg, var(--violet), var(--emerald))',
                    transition: 'width 0.35s ease'
                  }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.35rem', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  <span style={{ color: 'var(--emerald)' }}>✓ Corrigés complets débloqués</span>
                  <span>•</span>
                  <span style={{ color: 'var(--violet)' }}>✓ Programme officiel marocain</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowQrScanner(true)}
                className="btn-outline"
                style={{
                  padding: '0.45rem 0.85rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 800,
                  display: 'inline-flex', alignItems: 'center', gap: '0.38rem',
                  color: 'var(--emerald)', borderColor: 'rgba(16, 185, 129, 0.35)', background: 'rgba(16, 185, 129, 0.1)'
                }}
              >
                <QrCode size={14} /> Scanner QR
              </button>
              <button
                type="button"
                onClick={() => navigate('/study')}
                className="btn-outline"
                style={{
                  padding: '0.45rem 0.85rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 800,
                  display: 'inline-flex', alignItems: 'center', gap: '0.38rem',
                  color: 'var(--violet)', borderColor: 'rgba(99, 102, 241, 0.35)', background: 'var(--violet-soft)'
                }}
              >
                <BrainCircuit size={14} /> Réviser SRS
              </button>
            </div>
          </div>

          {/* Streamlined Unified Command Bar */}
          <div className="lv-dock">
            <div className="lv-dock-row">
              {/* Search Input */}
              <div className="lv-search-wrap">
                <Search size={16} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                <input
                  type="text"
                  className="lv-search-input"
                  placeholder="Rechercher un chapitre ou un document assigné..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Effacer la recherche"
                    style={{
                      position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)',
                      background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.2rem', display: 'inline-flex'
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Primary Mode Switch: Programme officiel | Concours & Annales | Cartes/Liste */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', maxWidth: '100%' }}>
                <div style={{ display: 'inline-flex', background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: '10px', padding: '3px', gap: '2px', overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none', maxWidth: '100%' }}>
                  <button
                    type="button"
                    onClick={() => { setActiveTab('all'); setLessonViewMode('syllabus'); }}
                    style={{
                      padding: '0.38rem 0.72rem', borderRadius: '7px', border: 'none', cursor: 'pointer',
                      background: lessonViewMode === 'syllabus' && activeTab !== 'concours' ? 'var(--violet)' : 'transparent',
                      color: lessonViewMode === 'syllabus' && activeTab !== 'concours' ? '#fff' : 'var(--text-muted)',
                      display: 'inline-flex', alignItems: 'center', gap: '0.32rem',
                      fontSize: '0.75rem', fontWeight: 800,
                    }}
                  >
                    <ListOrdered size={14} /> Programme ({assignedBranchMeta.docs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => { setActiveTab('concours'); }}
                    style={{
                      padding: '0.38rem 0.72rem', borderRadius: '7px', border: 'none', cursor: 'pointer',
                      background: activeTab === 'concours' ? 'var(--violet)' : 'transparent',
                      color: activeTab === 'concours' ? '#fff' : 'var(--text-muted)',
                      display: 'inline-flex', alignItems: 'center', gap: '0.32rem',
                      fontSize: '0.75rem', fontWeight: 800,
                    }}
                  >
                    <Award size={14} /> Concours ({branchStats.tabCounts.concours + branchStats.tabCounts.national})
                  </button>
                </div>

                <div style={{ display: 'inline-flex', background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: '10px', padding: '3px', gap: '2px' }}>
                  {[
                    { id: 'all', label: 'Tout' },
                    { id: 'todo', label: 'À faire' },
                    { id: 'done', label: 'Terminés' },
                  ].map(st => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStatusFilter(st.id)}
                      style={{
                        padding: '0.35rem 0.65rem', borderRadius: '7px', border: 'none', cursor: 'pointer',
                        fontSize: '0.74rem', fontWeight: 750,
                        background: statusFilter === st.id ? 'var(--emerald)' : 'transparent',
                        color: statusFilter === st.id ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Secondary Compact Filters for Syllabus Mode (single clean row) */}
            {lessonViewMode === 'syllabus' && activeTab !== 'concours' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', paddingTop: '0.2rem', borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch', maxWidth: '100%', scrollbarWidth: 'none', paddingBottom: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setOnlyWithContent(true)}
                    style={{
                      padding: '0.3rem 0.72rem', borderRadius: '99px', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer',
                      whiteSpace: 'nowrap', flexShrink: 0,
                      border: onlyWithContent ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: onlyWithContent ? 'var(--violet-soft)' : 'var(--surface-2)',
                      color: onlyWithContent ? 'var(--violet)' : 'var(--text-muted)',
                    }}
                  >
                    Publiés ({assignedBranchMeta.chaptersActive})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyWithContent(false)}
                    style={{
                      padding: '0.3rem 0.72rem', borderRadius: '99px', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer',
                      whiteSpace: 'nowrap', flexShrink: 0,
                      border: !onlyWithContent ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: !onlyWithContent ? 'var(--violet-soft)' : 'var(--surface-2)',
                      color: !onlyWithContent ? 'var(--violet)' : 'var(--text-muted)',
                    }}
                  >
                    Tout le programme ({assignedBranchMeta.chaptersTotal})
                  </button>

                  <span style={{ width: '1px', height: '16px', background: 'var(--border)', margin: '0 0.15rem', flexShrink: 0 }} />

                  {[
                    { id: 'all', label: 'S1 + S2' },
                    { id: 'S1', label: 'S1' },
                    { id: 'S2', label: 'S2' },
                  ].map(sem => (
                    <button
                      key={sem.id}
                      type="button"
                      onClick={() => setSemesterFilter(sem.id)}
                      style={{
                        padding: '0.3rem 0.68rem', borderRadius: '99px', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer',
                        whiteSpace: 'nowrap', flexShrink: 0,
                        border: semesterFilter === sem.id ? '1.5px solid var(--emerald)' : '1px solid var(--border)',
                        background: semesterFilter === sem.id ? 'var(--emerald-soft)' : 'var(--surface-2)',
                        color: semesterFilter === sem.id ? 'var(--emerald)' : 'var(--text-muted)',
                      }}
                    >
                      {sem.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch', maxWidth: '100%', scrollbarWidth: 'none' }}>
                  {[
                    { id: 'all', label: 'Tout', count: assignedBranchMeta.docs.length },
                    { id: 'course', label: 'Cours', count: assignedBranchMeta.course },
                    { id: 'exercises', label: 'Séries', count: assignedBranchMeta.exercises },
                    { id: 'devoir', label: 'Devoirs', count: assignedBranchMeta.devoir },
                  ].map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSyllabusCatFilter(cat.id)}
                      style={{
                        padding: '0.3rem 0.68rem', borderRadius: '99px', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer',
                        whiteSpace: 'nowrap', flexShrink: 0,
                        border: syllabusCatFilter === cat.id ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                        background: syllabusCatFilter === cat.id ? 'var(--violet-soft)' : 'var(--surface-2)',
                        color: syllabusCatFilter === cat.id ? 'var(--violet)' : 'var(--text-muted)',
                      }}
                    >
                      {cat.label} ({cat.count})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Lessons List Grid */}
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: '1rem', padding: '0.5rem 0' }}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="skeleton-card" style={{ minHeight: '155px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <div className="skeleton-line skeleton-shimmer" style={{ width: '76px', height: '22px', borderRadius: '99px' }} />
                      <div className="skeleton-line skeleton-shimmer" style={{ width: '64px', height: '22px', borderRadius: '99px' }} />
                    </div>
                    <div className="skeleton-line skeleton-shimmer" style={{ width: '88%', height: '18px', marginBottom: '0.45rem' }} />
                    <div className="skeleton-line skeleton-shimmer" style={{ width: '60%', height: '14px' }} />
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                    <div className="skeleton-line skeleton-shimmer" style={{ flex: 1, height: '34px', borderRadius: '10px' }} />
                    <div className="skeleton-line skeleton-shimmer" style={{ width: '90px', height: '34px', borderRadius: '10px' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : lessonViewMode === 'syllabus' && activeTab !== 'concours' ? (
            <OfficialSyllabusChapters
              branchId={selectedBranchId}
              items={assignedBranchMeta.docs}
              customChapters={customChapters}
              lang="fr"
              isMobile={isMobile}
              studentMode={true}
              semesterFilter={semesterFilter}
              categoryFilter={syllabusCatFilter}
              statusFilter={statusFilter}
              onlyWithContent={onlyWithContent && assignedBranchMeta.chaptersActive > 0}
              includeUnassigned={false}
              compactEmptyChapters={true}
              searchTerm={searchTerm}
              completedIds={completedIds}
              weakTopics={studentStats?.weakTopics || []}
              currentChapterKey={currentClassChapterKey}
              latestClassTopic={latestClassTopic}
              emptyMessage={
                assignedBranchMeta.docs.length === 0
                  ? 'Aucun document assigné au programme officiel de cette filière pour le moment.'
                  : 'Aucun chapitre assigné ne correspond à ces filtres.'
              }
              onOpenDoc={(doc) => navigate(`/lessons/${doc.id}`)}
              onToggleComplete={(docId, ev) => handleToggleCompleted(ev, docId)}
              onPracticeWeakChapter={() => navigate('/study')}
            />
          ) : filteredLessons.length === 0 ? (
            <div className="glass-panel" style={{ padding: '2.5rem 1.25rem', textAlign: 'center', borderRadius: '18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
              <Award size={32} color="var(--text-subtle)" />
              <div style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--text-main)' }}>
                Aucune ressource trouvée pour ces filtres
              </div>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: 400 }}>
                Essayez d’effacer votre recherche ou de réinitialiser le statut pour afficher tous les concours et fiches disponibles.
              </p>
              <button
                type="button"
                className="btn-outline"
                onClick={() => { setSearchTerm(''); setStatusFilter('all'); setSelectedSubject('Tous'); }}
                style={{ padding: '0.5rem 1rem', borderRadius: 10, fontSize: '0.8rem', fontWeight: 750 }}
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : activeTab === 'concours' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
              {filteredLessons.map((exam, idx) => {
                const qCount = exam.questions?.length || 0;
                const accent = selectedParent?.textColor || 'var(--violet)';
                const accentSoft = selectedParent?.bgSoft || 'rgba(99, 102, 241, 0.08)';

                return (
                  <div
                    key={exam.id}
                    className="exam-list-item"
                    style={{
                      borderLeft: `4px solid ${accent}`,
                      background: 'var(--bg-card)',
                      borderRadius: '12px',
                      padding: '1.25rem 1.5rem',
                      display: 'flex',
                      alignItems: isMobile ? 'stretch' : 'center',
                      flexDirection: isMobile ? 'column' : 'row',
                      justifyContent: 'space-between',
                      gap: isMobile ? '0.85rem' : '1.25rem',
                      border: '1px solid var(--border)',
                      borderLeftWidth: '4px',
                      borderLeftColor: accent,
                      transition: 'all 0.2s',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: 1, minWidth: 0 }}>
                      <div style={{
                        width: 42, height: 42, borderRadius: '12px', flexShrink: 0,
                        background: accentSoft,
                        border: `1px solid ${accent}33`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: '1rem', fontWeight: 900, color: accent,
                      }}>
                        {String(idx + 1).padStart(2, '0')}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem', flexWrap: 'wrap' }}>
                          <h3 style={{ fontWeight: 700, fontSize: '0.97rem', margin: 0, color: 'var(--text-main)', lineHeight: 1.35 }}>
                            {exam.title}
                          </h3>

                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.76rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                          {exam.year ? (
                            <span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                              <Clock size={11} /> {exam.year}
                            </span>
                          ) : null}
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                            <BookOpen size={11} /> {qCount} QCM
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                            <BrainCircuit size={11} /> Algorithme SRS
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="exam-actions-container" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <button
                        className="btn exam-action-btn srs-btn"
                        onClick={() => {
                          navigate(`/study?exam=${exam.examId}`, { state: { from: window.location.pathname } });
                        }}
                        title="Mode révision SRS"
                        style={{
                          fontWeight: 800,
                          background: accent,
                          boxShadow: `0 4px 12px ${accent}20`,
                          border: 'none',
                          color: '#fff',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          minHeight: '40px'
                        }}
                      >
                        <BrainCircuit size={14} /> SRS
                      </button>

                      <button
                        className="btn-outline exam-action-btn blanc-btn"
                        onClick={() => {
                          navigate(`/exam?exam=${exam.examId}`, { state: { from: window.location.pathname } });
                        }}
                        title="Concours blanc chronométré"
                        style={{
                          fontWeight: 700,
                          border: '1.5px solid var(--border)',
                          color: 'var(--text-main)',
                          background: 'transparent',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          minHeight: '40px'
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.borderColor = accent;
                          e.currentTarget.style.color = accent;
                          e.currentTarget.style.background = `${accent}0a`;
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.color = 'var(--text-main)';
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <Play size={14} /> Blanc
                      </button>

                      {!isMobile && <div style={{ height: '20px', width: '1px', background: 'var(--border)', margin: '0 0.25rem' }} />}

                      <button
                        className="btn-outline exam-action-btn sujet-btn"
                        onClick={() => {
                          if (typeof trackDownload === 'function') {
                            trackDownload({ type: 'sujet', id: exam.examId, title: `${exam.title} - Sujet` });
                          }
                          handlePrintExam(exam, 'sujet');
                        }}
                        title="Voir le sujet de l'examen"
                        style={{
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-glass)',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          minHeight: '40px'
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.borderColor = accent;
                          e.currentTarget.style.color = accent;
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.color = 'var(--text-muted)';
                        }}
                      >
                        <FileDown size={13} /> Sujet
                      </button>

                      <button
                        className="btn-outline exam-action-btn corrige-btn"
                        onClick={() => {
                          if (typeof trackDownload === 'function') {
                            trackDownload({ type: 'corrige', id: exam.examId, title: `${exam.title} - Corrigé` });
                          }
                          handlePrintExam(exam, 'corrige');
                        }}
                        title="Voir le corrigé de l'examen"
                        style={{
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-glass)',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          minHeight: '40px'
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.borderColor = accent;
                          e.currentTarget.style.color = accent;
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.color = 'var(--text-muted)';
                        }}
                      >
                        <FileDown size={13} /> Corrigé
                      </button>

                      <button
                        className="btn-outline exam-action-btn grille-btn"
                        onClick={() => {
                          if (typeof trackDownload === 'function') {
                            trackDownload({ type: 'grille', id: exam.examId, title: `${exam.title} - Grille OMR` });
                          }
                          handleDownloadPDF(exam);
                        }}
                        title="Télécharger la grille de réponse OMR"
                        style={{
                          color: 'var(--text-muted)',
                          fontWeight: 600,
                          border: '1px solid var(--border)',
                          background: 'var(--bg-glass)',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '8px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          cursor: 'pointer',
                          minHeight: '40px'
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.borderColor = accent;
                          e.currentTarget.style.color = accent;
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.borderColor = 'var(--border)';
                          e.currentTarget.style.color = 'var(--text-muted)';
                        }}
                      >
                        <FileDown size={13} /> Grille
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ──── LESSONS GRID / LIST ──── */
            lessonViewMode === 'list' ? (
              /* ──── LIST VIEW ──── */
              <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}>
                  <thead>
                    <tr style={{ background: 'rgba(255,255,255,0.025)', borderBottom: '1px solid var(--border)' }}>
                      <th style={{ padding: '0.9rem 1.25rem', fontWeight: 700, fontSize: '0.72rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Fiche de Cours</th>
                      <th style={{ padding: '0.9rem 1rem', fontWeight: 700, fontSize: '0.72rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Type</th>
                      <th style={{ padding: '0.9rem 1rem', fontWeight: 700, fontSize: '0.72rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Enseignant</th>
                      <th style={{ padding: '0.9rem 1rem', fontWeight: 700, fontSize: '0.72rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Date</th>
                      <th style={{ padding: '0.9rem 1.25rem', fontWeight: 700, fontSize: '0.72rem', color: 'var(--text-subtle)', textTransform: 'uppercase', letterSpacing: '0.08em', textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLessons.map((l) => {
                      const accent = selectedParent?.textColor || 'var(--violet)';
                      const dt = resolveResourceDocType(l);
                      const dtMeta = DOC_TYPE_META[dt] || DOC_TYPE_META.course;
                      const createdAt = l.createdAt ? new Date(l.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : null;
                      const viewerBase = user?.role === 'admin' ? '/admin/lessons' : '/lessons';
                      const isDone = !l.isExam && completedIds.includes(String(l.id));
                      return (
                        <tr
                          key={l.id}
                          className="table-row-hover"
                          style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.15s', cursor: 'pointer' }}
                          onClick={() => l.isExam ? navigate(`/study?exam=${l.examId}`) : navigate(`${viewerBase}/${l.id}`, { state: { from: window.location.pathname + window.location.search } })}
                        >
                          <td style={{ padding: '0.95rem 1.25rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                              <div style={{ width: 34, height: 34, borderRadius: '9px', flexShrink: 0, background: isDone ? 'rgba(16, 185, 129, 0.14)' : `${dtMeta.accent}15`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: isDone ? 'var(--emerald)' : dtMeta.accent }}>
                                {isDone ? <CheckCircle2 size={15} /> : <BookOpen size={14} />}
                              </div>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', lineHeight: 1.35, color: 'var(--text-main)' }}>
                                  {renderWithMath(l.title)}
                                </div>
                                {l.chapter && (
                                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{l.chapter}</div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <span style={{ background: dtMeta.bg, color: dtMeta.color, padding: '0.22rem 0.65rem', borderRadius: '20px', fontSize: '0.71rem', fontWeight: 800, whiteSpace: 'nowrap' }}>
                              {dtMeta.label}
                            </span>
                          </td>
                          <td style={{ padding: '0.95rem 1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: 'var(--text-subtle)' }}>
                              <User size={11} />
                              <span>{l.teacher || "Prof. L'CONQ"}</span>
                            </div>
                          </td>
                          <td style={{ padding: '0.95rem 1rem' }}>
                            {createdAt ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.73rem', color: 'var(--text-subtle)' }}>
                                <Calendar size={11} style={{ color: accent, opacity: 0.8 }} />
                                <span>{createdAt}</span>
                              </div>
                            ) : <span style={{ color: 'var(--text-subtle)', fontSize: '0.75rem' }}>—</span>}
                          </td>
                          <td style={{ padding: '0.95rem 1.25rem', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                              {user && !l.isExam && (
                                <button
                                  type="button"
                                  onClick={(e) => handleToggleCompleted(e, l.id)}
                                  title={isDone ? 'Marquer comme non terminé' : 'Marquer comme terminé'}
                                  style={{
                                    padding: '0.25rem 0.55rem', borderRadius: '99px', border: `1px solid ${isDone ? 'var(--emerald)' : 'var(--border)'}`,
                                    background: isDone ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                                    color: isDone ? 'var(--emerald)' : 'var(--text-muted)',
                                    fontSize: '0.7rem', fontWeight: 750, cursor: 'pointer'
                                  }}
                                >
                                  {isDone ? '✓ Fait' : 'Marquer'}
                                </button>
                              )}
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, color: accent, fontSize: '0.78rem' }}>
                                {l.isExam ? 'Commencer' : 'Ouvrir'} <ChevronRight size={13} />
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="lv-bento-grid">
                {filteredLessons.map((l) => {
                  const viewerBase = user?.role === 'admin' ? '/admin/lessons' : '/lessons';
                  const isDone = !l.isExam && completedIds.includes(String(l.id));
                  const dt = resolveResourceDocType(l);
                  const dtMeta = DOC_TYPE_META[dt] || DOC_TYPE_META.course;
                  const sectionCount = Array.isArray(l.content?.sections)
                    ? l.content.sections.length
                    : (Array.isArray(l.content?.devoir_prime_exercises) ? l.content.devoir_prime_exercises.length : 0);
                  const createdAt = l.createdAt ? new Date(l.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : null;

                  return (
                    <div
                      key={l.id}
                      onClick={() => {
                        if (l.isExam) {
                          navigate(`/study?exam=${l.examId}`, { state: { from: window.location.pathname + window.location.search } });
                        } else {
                          navigate(`${viewerBase}/${l.id}`, { state: { from: window.location.pathname + window.location.search } });
                        }
                      }}
                      className="lv-bento-card"
                    >
                      <div className="lv-bento-card__strip" style={{ background: isDone ? 'var(--emerald)' : dtMeta.accent }} />

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', paddingTop: '0.15rem' }}>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          {l.subject && (
                            <span style={{
                              background: l.subject === 'Physique' || l.subject === 'Chimie' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(99, 102, 241, 0.1)',
                              color: l.subject === 'Physique' || l.subject === 'Chimie' ? 'var(--emerald)' : 'var(--violet)',
                              padding: '0.2rem 0.55rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 800
                            }}>
                              {l.subject}
                            </span>
                          )}
                          <span style={{
                            background: dtMeta.bg,
                            color: dtMeta.color,
                            padding: '0.2rem 0.55rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 800
                          }}>
                            {dtMeta.label}
                          </span>
                        </div>

                        {user && !l.isExam && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleCompleted(e, l.id)}
                            title={isDone ? 'Marquer comme non terminé' : 'Marquer comme terminé'}
                            style={{
                              flexShrink: 0,
                              padding: '0.22rem 0.55rem',
                              borderRadius: '99px',
                              border: `1px solid ${isDone ? 'var(--emerald)' : 'var(--border)'}`,
                              background: isDone ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                              color: isDone ? 'var(--emerald)' : 'var(--text-subtle)',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <CheckCircle2 size={11} />
                            <span>{isDone ? 'Terminé' : 'À faire'}</span>
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <h3 style={{
                          fontSize: '1.02rem',
                          fontWeight: 800,
                          margin: 0,
                          color: 'var(--text-main)',
                          lineHeight: 1.4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}>
                          {renderWithMath(l.title)}
                        </h3>

                        {(l.chapter || sectionCount > 0 || createdAt) && (
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {l.chapter && <span>{l.chapter}</span>}
                            {sectionCount > 0 && (
                              <span>• {sectionCount} {sectionCount > 1 ? 'éléments' : 'élément'}</span>
                            )}
                            {createdAt && (
                              <span>• {createdAt}</span>
                            )}
                          </div>
                        )}
                      </div>

                      <div style={{
                        marginTop: 'auto', paddingTop: '0.75rem', borderTop: '1px solid var(--border)',
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                        fontSize: '0.75rem', color: 'var(--text-subtle)'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <User size={13} />
                          <span>{l.teacher || "Prof. L'CONQ"}</span>
                        </div>

                        <div style={{
                          display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
                          fontWeight: 800,
                          color: selectedParent?.textColor || 'var(--violet)',
                          background: selectedParent?.bgSoft || 'var(--violet-soft)',
                          padding: '0.25rem 0.65rem',
                          borderRadius: '99px',
                          fontSize: '0.72rem'
                        }}>
                          {l.isExam ? 'Démarrer' : 'Ouvrir'} <ChevronRight size={13} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

        </div>
      )}

      <StudentQrScannerModal isOpen={showQrScanner} onClose={() => setShowQrScanner(false)} />
    </div>
  );
}
