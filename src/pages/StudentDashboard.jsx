import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Trophy, Flame, Target, BrainCircuit,
  Zap, Camera, CheckCircle2, QrCode,
  FileText, Play, ArrowRight, ArrowLeft,
  BookOpen, Award, Sparkles, UserCog, GraduationCap, X, KeyRound
} from 'lucide-react';
import { localDb } from '../lib/localDbClient';

import { getActiveLessons } from '../services/lessonService';
import { getStudentSyllabus } from '../services/homeShowcaseService';
import { getAllClasses } from '../services/classService';
import { getLevelDisplayName, normalizeLevel, doesResourceMatchStudentLevel } from '../utils/levelHelpers';
import {
  getCompletedLessons,
  getCompletedNationalExams,
  toggleCompletedLesson,
  STUDENT_PROGRESS_EVENT,
} from '../utils/studentProgressStorage';
import OfficialSyllabusChapters from '../components/OfficialSyllabusChapters';
import useIsMobile from '../hooks/useIsMobile';
import WeeklyActivityChart from '../components/dashboard/WeeklyActivityChart';
import MockExamHistoryList from '../components/dashboard/MockExamHistoryList';
import DashboardSkeleton from '../components/dashboard/DashboardSkeleton';
import ModernExamRunner from '../components/ModernExamRunner';
import StudentQrScannerModal from '../components/StudentQrScannerModal';

export default function StudentDashboard() {
  const { 
    user, 
    exams, 
    getStudentStats, 
    mockExamHistory, 
    profName, 
    profPhone, 
    profSite, 
    trackDownload,
    loadExamQuestions,
    updateProfile,
    loading: authLoading,
    supabaseEnabled
  } = useAuth();
  
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile(900);
  
  const stats = useMemo(() => getStudentStats(), [getStudentStats]);
  const [toastMessage, setToastMessage] = useState(null);
  const [activeQuickExam, setActiveQuickExam] = useState(null);
  const [syllabusItems, setSyllabusItems] = useState([]);
  const [customChapters, setCustomChapters] = useState([]);
  const [currentClassChapterKey, setCurrentClassChapterKey] = useState('');
  const [latestClassTopic, setLatestClassTopic] = useState('');
  const [loadingLessons, setLoadingLessons] = useState(true);
  const [syllabusSemester, setSyllabusSemester] = useState('all'); // 'all' | 'S1' | 'S2'
  const [syllabusCategory, setSyllabusCategory] = useState('all'); // 'all' | 'course' | 'exercises' | 'devoir'
  const [onlyWithContent, setOnlyWithContent] = useState(true);
  const [completedLessonIds, setCompletedLessonIds] = useState(() => getCompletedLessons(user));
  const [completedNatIds, setCompletedNatIds] = useState(() => getCompletedNationalExams(user));
  const [classRecord, setClassRecord] = useState(null);
  const [classGradesList, setClassGradesList] = useState([]);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [profileForm, setProfileForm] = useState({
    level: user?.level || '2bac_pc_svt',
    school: user?.school || '',
    city: user?.city || '',
    phone: user?.phone || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    setProfileForm({
      level: user?.level ? normalizeLevel(user.level) : '2bac_pc_svt',
      school: user?.school || '',
      city: user?.city || '',
      phone: user?.phone || '',
    });
  }, [user?.level, user?.school, user?.city, user?.phone]);

  useEffect(() => {
    const sync = () => {
      setCompletedLessonIds(getCompletedLessons(user));
      setCompletedNatIds(getCompletedNationalExams(user));
    };
    sync();
    window.addEventListener(STUDENT_PROGRESS_EVENT, sync);
    return () => window.removeEventListener(STUDENT_PROGRESS_EVENT, sync);
  }, [user]);

  useEffect(() => {
    let active = true;
    const studentKeys = [
      user?.massarCode,
      user?.massar_code,
      user?.cne,
      user?.id,
      user?.uid,
    ].filter(Boolean).map(v => String(v).trim().toUpperCase());

    if (!user || (studentKeys.length === 0 && !user.email && !user.classId && !user.class_id)) {
      return undefined;
    }

    getAllClasses()
      .then((allClasses) => {
        if (!active || !Array.isArray(allClasses)) return;
        const targetClass = allClasses.find((cls) => {
          if ((user.class_id && cls.id === user.class_id) || (user.classId && cls.id === user.classId)) {
            return true;
          }
          return (cls.students || []).some((s) => {
            const sMassar = s.massarCode ? String(s.massarCode).trim().toUpperCase() : '';
            const sId = s.id ? String(s.id).trim().toUpperCase() : '';
            const sEmail = s.email ? String(s.email).trim().toLowerCase() : '';
            return (
              (sMassar && studentKeys.includes(sMassar)) ||
              (sId && studentKeys.includes(sId)) ||
              (sEmail && user.email && sEmail === String(user.email).trim().toLowerCase())
            );
          });
        });

        if (!targetClass) {
          setClassRecord(null);
          setClassGradesList([]);
          return;
        }

        setClassRecord(targetClass);
        const matchedStudent = (targetClass.students || []).find((s) => {
          const sMassar = s.massarCode ? String(s.massarCode).trim().toUpperCase() : '';
          const sId = s.id ? String(s.id).trim().toUpperCase() : '';
          const sEmail = s.email ? String(s.email).trim().toLowerCase() : '';
          return (
            (sMassar && studentKeys.includes(sMassar)) ||
            (sId && studentKeys.includes(sId)) ||
            (sEmail && user.email && sEmail === String(user.email).trim().toLowerCase())
          );
        });

        const lookupKeys = new Set([
          ...studentKeys,
          ...(matchedStudent?.id ? [String(matchedStudent.id), String(matchedStudent.id).toUpperCase()] : []),
          ...(matchedStudent?.massarCode ? [String(matchedStudent.massarCode), String(matchedStudent.massarCode).toUpperCase()] : []),
        ]);

        const mergedGrades = {};
        const sources = [targetClass.grades || {}, targetClass.competitionGrades || {}];
        sources.forEach((src) => {
          lookupKeys.forEach((k) => {
            const entry = src[k];
            if (entry && typeof entry === 'object') {
              Object.entries(entry).forEach(([examLabel, scoreVal]) => {
                if (scoreVal !== undefined && scoreVal !== null && scoreVal !== '') {
                  mergedGrades[examLabel] = scoreVal;
                }
              });
            }
          });
        });

        setClassGradesList(
          Object.entries(mergedGrades).map(([examLabel, scoreVal]) => ({ examLabel, scoreVal }))
        );
      })
      .catch(() => {
        if (active) {
          setClassRecord(null);
          setClassGradesList([]);
        }
      });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoadingLessons(true);
    const targetClassId = classRecord?.id || user?.classId || user?.class_id || '';
    getStudentSyllabus(targetClassId)
      .then((res) => {
        if (!active) return;
        setSyllabusItems(res?.items || []);
        setCustomChapters(res?.customChapters || []);
        setCurrentClassChapterKey(res?.currentClassChapterKey || '');
        setLatestClassTopic(res?.latestClassTopic || '');
      })
      .catch(async () => {
        try {
          const all = await getActiveLessons();
          if (!active) return;
          setSyllabusItems(
            (Array.isArray(all) ? all : []).map(l => ({
              ...l,
              normalizedLevel: normalizeLevel(l.level),
              chapterKey: l.chapterKey || '',
              category: l.docType === 'exercises' ? 'exercises' : (['homework', 'devoir_prime', 'national', 'concours'].includes(l.docType) ? 'devoir' : 'course'),
              isPublicApproved: true,
            }))
          );
        } catch {
          if (active) setSyllabusItems([]);
        }
      })
      .finally(() => {
        if (active) setLoadingLessons(false);
      });
    return () => { active = false; };
  }, [user?.level, classRecord?.id, user?.classId, user?.class_id]);

  useEffect(() => {
    if (location.state?.partialSave) {
      const count = location.state.count || 0;
      const message = `Session enregistrée ! Progression sauvegardée sur ${count} fiches révisées.`;
      
      const timer = setTimeout(() => {
        setToastMessage(message);
        navigate(location.pathname, { replace: true, state: {} });
      }, 0);
      
      const dismissTimer = setTimeout(() => {
        setToastMessage(null);
      }, 5000);
      
      return () => {
        clearTimeout(timer);
        clearTimeout(dismissTimer);
      };
    }
  }, [location, navigate]);

  const handleDownloadReport = useCallback(async (item) => {
    const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768;
    const win = !isMobile ? window.open('', '_blank') : null;
    if (win) {
      win.document.write('<html><head><title>Génération du PDF...</title></head><body style="background:#09090b;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;margin:0;padding:20px;text-align:center;"><div><h3 style="margin:0 0 10px 0;">L\'CONQ</h3><p style="margin:0;color:#a1a1aa;font-size:0.9rem;">Génération de votre bulletin PDF en cours...</p></div></body></html>');
    }

    try {
      let exam = exams.find(e => e.id === item.examId);
      if (!exam && supabaseEnabled && item.examId) {
        try {
          const { getExamById } = await import('../services/examService');
          exam = await getExamById(item.examId);
        } catch (err) {
          console.warn('[StudentDashboard] Failed to fetch exam:', err);
        }
      }

      if (!exam) {
        exam = {
          id: item.examId || 'fallback',
          name: item.examName || "Examen Blanc",
          school: item.school || "—",
          year: item.date ? new Date(item.date).getFullYear().toString() : "—",
          questions: Array.from({ length: item.maxScore || 20 }, (_, i) => ({
            id: `q-${i + 1}`,
            question: `Question ${i + 1}`,
            correct_answer: '—',
            topic: 'Général'
          }))
        };
      }
      
      let questions = exam.questions;
      if (!questions || questions.length === 0) {
        try {
          questions = await loadExamQuestions(exam.id);
        } catch (_err) {
          questions = Array.from({ length: item.maxScore || 20 }, (_, i) => ({
            id: `q-${i + 1}`,
            question: `Question ${i + 1}`,
            correct_answer: '—',
            topic: 'Général'
          }));
        }
      }
      
      const totalQuestions = questions.length;
      const indices = Array.from({ length: totalQuestions }, (_, i) => i);
      const statusMap = {};
      let c = item.correctCount || 0;
      let w = item.wrongCount || 0;
      
      indices.forEach(idx => {
        if (c > 0) { statusMap[idx] = 'correct'; c--; }
        else if (w > 0) { statusMap[idx] = 'wrong'; w--; }
        else { statusMap[idx] = 'empty'; }
      });
  
      const corrected = (questions || []).map((q, idx) => ({
        index: idx + 1,
        question: q.question,
        topic: q.topic || 'Général',
        correctAnswer: q.correct_answer || 'A',
        studentAnswer: statusMap[idx] === 'correct' ? (q.correct_answer || 'A') : (statusMap[idx] === 'wrong' ? 'B' : '—'),
        isCorrect: statusMap[idx] === 'correct',
        isWrong: statusMap[idx] === 'wrong',
        isEmpty: statusMap[idx] === 'empty'
      }));

      const wrongPenalty = 0.25;
      const scoreObj = {
        pts: item.score,
        neg: (item.wrongCount || 0) * wrongPenalty,
        max: item.maxScore,
        pct: item.pct
      };
      
      const settings = {
        profName: profName || '',
        profPhone: profPhone || '',
        profSite: profSite || 'www.lconq.ma'
      };
      
      const { generateStudentReportHTML, openPrintWindow } = await import('../utils/generateExamPDF');
      const html = generateStudentReportHTML({ ...exam, questions }, scoreObj, corrected, settings);
      localStorage.setItem('print_html', html);
      openPrintWindow(html, `bulletin-${exam.name.toLowerCase().replace(/\s+/g, '-')}`, win);
  
      if (trackDownload) {
        trackDownload({
          type: 'report',
          id: item.examId || 'unknown',
          title: `Bulletin : ${item.examName || 'Examen Blanc'}`
        });
      }
    } catch (err) {
      console.error('Failed to generate student report:', err);
      alert('Erreur de génération : ' + (err.message || err));
      if (win) {
        try { win.close(); } catch {}
      }
    }
  }, [exams, profName, profPhone, profSite, loadExamQuestions, trackDownload, supabaseEnabled]);

  const handlePrintWeakTopics = useCallback(async () => {
    if (!stats.weakTopics || stats.weakTopics.length === 0) return;
    const topicsToPrint = stats.weakTopics.map(t => t.name);
    const activeExams = exams.filter(e => e.isActive && !e.isArchived);

    const questionsToPrint = [];
    activeExams.forEach(exam => {
      (exam.questions || []).forEach(q => {
        const t = q.subject || q.topic || 'Général';
        if (topicsToPrint.includes(t)) {
          questionsToPrint.push({
            ...q,
            _source: exam.name,
            _year: exam.year
          });
        }
      });
    });

    if (questionsToPrint.length === 0) {
      alert("Aucune question trouvée pour vos axes de révision.");
      return;
    }

    const s = {
      showCover: true,
      showTricks: true,
      showPageNumbers: true,
      startPage: 1,
      questionsPerPage: 3,
      profName: profName || '',
      profPhone: profPhone || '',
      profSite: profSite || 'www.lconq.ma'
    };
    
    const { generateEbookHTML, openPrintWindow } = await import('../utils/generateExamPDF');
    const title = "Fascicule de Révision Personnalisé";
    const html = generateEbookHTML(title, questionsToPrint, s);
    openPrintWindow(html, `cahier-revision-points-faibles`);
  }, [stats.weakTopics, exams, profName, profPhone, profSite]);

  if (authLoading && !user) {
    return <DashboardSkeleton />;
  }

  // If student clicked to run an interactive exam right inside the dashboard:
  if (activeQuickExam) {
    return (
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '1rem 0 2.5rem' }}>
        <button
          type="button"
          onClick={() => setActiveQuickExam(null)}
          className="btn-outline"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            marginBottom: '1rem',
            padding: '0.5rem 0.95rem',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 700,
          }}
        >
          <ArrowLeft size={15} />
          <span>Revenir au tableau de bord</span>
        </button>
        <ModernExamRunner
          initialExam={activeQuickExam}
          onFinish={() => setActiveQuickExam(null)}
        />
      </div>
    );
  }

  const primaryAvailableExam =
    exams.find(e => e.isActive && !e.isArchived && doesResourceMatchStudentLevel(e, user?.level)) ||
    exams.find(e => e.isActive && !e.isArchived) ||
    exams[0];
  const studentBranchId = normalizeLevel(user?.level || classRecord?.level || '2bac_pc_svt');
  const studentLevelLabel = user?.level ? getLevelDisplayName(user.level, false) : 'Filière Scientifique (2BAC / 1BAC / TC)';
  const userXp = Number(user?.xp ?? 0);
  const xpTier =
    userXp >= 3000 ? 'Excellence Nationale' :
    userXp >= 1500 ? 'Prépa Avancé' :
    userXp >= 500  ? 'Progression Active' : 'Nouveau Parcours';
  const nextTierTarget =
    userXp >= 3000 ? 5000 :
    userXp >= 1500 ? 3000 :
    userXp >= 500  ? 1500 : 500;
  const nextTierName =
    userXp >= 3000 ? 'Légende Bac' :
    userXp >= 1500 ? 'Excellence Nationale' :
    userXp >= 500  ? 'Prépa Avancé' : 'Progression Active';
  const xpTierPct = Math.min(100, Math.round((userXp / nextTierTarget) * 100));
  const branchAssignedDocs = syllabusItems.filter(
    (it) => it.chapterKey && (!it.normalizedLevel || it.normalizedLevel === studentBranchId)
  );
  const branchCompletedCount = branchAssignedDocs.filter((d) => completedLessonIds.includes(String(d.id))).length;
  const branchCompletionPct =
    branchAssignedDocs.length > 0 ? Math.round((branchCompletedCount / branchAssignedDocs.length) * 100) : 0;
  const nextRecommendedDoc =
    branchAssignedDocs.find((d) => d.chapterKey === currentClassChapterKey && !completedLessonIds.includes(String(d.id))) ||
    branchAssignedDocs.find((d) => !completedLessonIds.includes(String(d.id))) ||
    branchAssignedDocs[0] ||
    null;
  const topPercentile = Math.max(1, Math.min(100, Math.round((stats.rank / Math.max(1, stats.totalStudents)) * 100)));

  return (
    <div className="animate-fade-in student-hub">
      <style>{`
        .student-hub {
          width: 100%;
          max-width: 1240px;
          margin: 0 auto;
          padding-bottom: 3rem;
          display: flex;
          flex-direction: column;
          gap: 1.35rem;
        }
        .student-hero {
          position: relative;
          overflow: hidden;
          border-radius: 24px;
          padding: 1.65rem 1.85rem;
          background:
            radial-gradient(circle at 92% 15%, rgba(99, 102, 241, 0.14) 0%, transparent 45%),
            radial-gradient(circle at 8% 90%, rgba(16, 185, 129, 0.1) 0%, transparent 42%),
            var(--bg-card);
          border: 1px solid var(--border);
          box-shadow: var(--shadow-card);
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 1.35rem;
        }
        .student-hero__meta {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.45rem;
          margin-bottom: 0.55rem;
        }
        .student-hero__pill {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.25rem 0.65rem;
          border-radius: 99px;
          font-size: 0.72rem;
          font-weight: 750;
          background: var(--violet-soft);
          color: var(--violet);
          border: 1px solid rgba(99, 102, 241, 0.22);
        }
        .student-hero__pill--neutral {
          background: var(--bg-glass);
          color: var(--text-muted);
          border: 1px solid var(--border);
        }
        .student-hero__title {
          font-size: clamp(1.45rem, 2.5vw, 2rem);
          font-weight: 900;
          color: var(--text-main);
          letter-spacing: -0.025em;
          margin: 0 0 0.4rem 0;
          line-height: 1.15;
        }
        .student-hero__sub {
          font-size: 0.88rem;
          color: var(--text-muted);
          margin: 0;
          line-height: 1.55;
          max-width: 640px;
        }
        .student-cta-grid {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0.6rem;
        }
        .student-cta-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.48rem;
          padding: 0.72rem 1.15rem;
          border-radius: 13px;
          font-size: 0.82rem;
          font-weight: 750;
          cursor: pointer;
          border: 1px solid var(--border);
          background: var(--surface-1, var(--bg-glass));
          color: var(--text-main);
          transition: transform 0.16s ease, box-shadow 0.18s ease, border-color 0.18s ease;
          white-space: nowrap;
        }
        .student-cta-btn:hover {
          transform: translateY(-2px);
          border-color: var(--violet);
          box-shadow: var(--shadow-sm);
        }
        .student-cta-btn--primary {
          background: var(--btn-primary-bg, linear-gradient(135deg, #4f46e5 0%, #6366f1 100%));
          color: #ffffff;
          border-color: transparent;
          box-shadow: var(--btn-primary-shadow, 0 8px 20px -6px rgba(79, 70, 229, 0.55));
        }
        .student-cta-btn--primary:hover {
          color: #ffffff;
          box-shadow: 0 12px 24px -6px rgba(79, 70, 229, 0.65);
        }
        .student-cta-btn--emerald {
          background: rgba(16, 185, 129, 0.12);
          border-color: rgba(16, 185, 129, 0.35);
          color: var(--emerald);
        }
        .student-cta-btn--amber {
          background: rgba(245, 158, 11, 0.12);
          border-color: rgba(245, 158, 11, 0.35);
          color: #d97706;
        }
        .student-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 0.9rem;
        }
        .student-kpi-card {
          background: var(--bg-card);
          border: 1px solid var(--border);
          border-radius: 18px;
          padding: 1.05rem 1.15rem;
          box-shadow: var(--shadow-card);
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          transition: transform 0.18s ease, border-color 0.18s ease;
        }
        .student-kpi-card:hover {
          transform: translateY(-2px);
          border-color: var(--border-hover);
        }
        .student-kpi-card__top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.5rem;
          font-size: 0.74rem;
          font-weight: 700;
          color: var(--text-muted);
        }
        .student-kpi-card__icon {
          width: 32px;
          height: 32px;
          border-radius: 9px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }
        .student-kpi-card__val {
          font-size: 1.5rem;
          font-weight: 900;
          color: var(--text-main);
          letter-spacing: -0.02em;
          font-variant-numeric: tabular-nums;
          line-height: 1.15;
        }
        .student-kpi-card__unit {
          font-size: 0.74rem;
          font-weight: 600;
          color: var(--text-subtle);
          margin-left: 0.3rem;
        }
        .student-kpi-card__sub {
          font-size: 0.72rem;
          font-weight: 650;
          color: var(--text-subtle);
        }
        .student-main-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr);
          gap: 1.1rem;
          align-items: stretch;
        }
        .student-col {
          display: flex;
          flex-direction: column;
          gap: 1.1rem;
          min-width: 0;
          height: 100%;
        }
        .student-lessons-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 0.75rem;
        }
        .student-lesson-tile {
          background: var(--bg-glass);
          border: 1px solid var(--border);
          border-radius: 14px;
          padding: 0.9rem 1rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 0.55rem;
          cursor: pointer;
          transition: transform 0.16s ease, border-color 0.18s ease, background 0.18s ease;
        }
        .student-lesson-tile:hover {
          transform: translateY(-2px);
          border-color: var(--violet);
          background: var(--bg-hover);
        }
        @media (max-width: 1024px) {
          .student-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .student-main-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
          .student-hub { gap: 1rem; padding-bottom: 2rem; }
          .student-hero { padding: 1.05rem 1rem; border-radius: 18px; gap: 1rem; }
          .student-kpi-grid { gap: 0.65rem; }
          .student-kpi-card { padding: 0.85rem 0.9rem; border-radius: 15px; }
          .student-kpi-card__val { font-size: 1.3rem; }
          .student-lessons-grid { grid-template-columns: 1fr; }
          .student-cta-grid { width: 100%; gap: 0.5rem; }
          .student-cta-btn { flex: 1 1 calc(50% - 0.3rem); justify-content: center; padding: 0.68rem 0.72rem; font-size: 0.78rem; min-height: 42px; }
        }
      `}</style>

      {/* ── 1. HERO COMMAND HUB ── */}
      <section className="student-hero">
        <div style={{ flex: '1 1 250px', minWidth: 0 }}>
          <div className="student-hero__meta">
            <span className="student-hero__pill">
              <Sparkles size={12} />
              <span>{studentLevelLabel}</span>
            </span>
            {(classRecord?.name || user?.className) && (
              <span className="student-hero__pill student-hero__pill--neutral">
                Classe : {classRecord?.name || user.className}
              </span>
            )}
            <span className="student-hero__pill student-hero__pill--neutral">
              {user?.school || 'Lycée Qualifiant Maroc'}
            </span>
            <button
              type="button"
              onClick={() => { setProfileError(''); setShowProfileModal(true); }}
              className="student-hero__pill"
              style={{
                cursor: 'pointer',
                background: 'var(--bg-glass)',
                color: 'var(--text-main)',
                borderColor: 'var(--border)',
              }}
              title="Modifier mon niveau et consulter mes notes de classe"
            >
              <UserCog size={12} />
              <span>Profil &amp; Notes{classGradesList.length > 0 ? ` (${classGradesList.length})` : ''}</span>
            </button>
          </div>

          <h1 className="student-hero__title">
            Bonjour, {user?.name || 'Élève'} 👋
          </h1>

          <p className="student-hero__sub">
            {stats.dueToday > 0
              ? `Vous avez ${stats.dueToday} carte(s) de révision espacée (SRS) prête(s) aujourd'hui. Retrouvez aussi vos cours, résumés et examens nationaux corrigés.`
              : 'Accédez en un clic à vos cours structurés, examens nationaux corrigés, révisions SRS et simulations QCM chronométrées.'}
          </p>
        </div>

        <div className="student-cta-grid">
          <button
            type="button"
            onClick={() => navigate('/levels')}
            className="student-cta-btn student-cta-btn--primary"
          >
            <BookOpen size={16} />
            <span>Mes Cours &amp; Fiches</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/national-exams')}
            className="student-cta-btn student-cta-btn--amber"
          >
            <Award size={16} />
            <span>Examens Nationaux</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/study')}
            className="student-cta-btn student-cta-btn--emerald"
          >
            <BrainCircuit size={16} />
            <span>Révision SRS ({stats.dueToday})</span>
          </button>

          {primaryAvailableExam && (
            <button
              type="button"
              onClick={() => setActiveQuickExam(primaryAvailableExam)}
              className="student-cta-btn"
              title="Lancer un QCM chronométré"
            >
              <Play size={15} />
              <span>Simuler QCM</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className="student-cta-btn"
            style={{
              background: 'rgba(139, 92, 246, 0.12)',
              borderColor: 'rgba(139, 92, 246, 0.35)',
              color: 'var(--violet)',
            }}
            title="Scanner le QR code d’une fiche de cours ou d’exercices"
          >
            <QrCode size={15} />
            <span>Scanner QR Fiche</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/scanner')}
            className="student-cta-btn"
            title="Scanner une feuille de réponses OMR"
          >
            <Camera size={15} />
            <span>Scanner OMR</span>
          </button>
        </div>
      </section>

      {/* ── 1.5. GAMIFICATION & CONTINUITY STRIP (XP Tier + Programme Progress + Class Notes) ── */}
      <section
        aria-label="Progression du parcours"
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : '1.15fr 1fr',
          gap: '0.85rem',
        }}
      >
        {/* Next Step & Official Syllabus Progress */}
        <div
          className="glass-panel"
          style={{
            padding: isMobile ? '0.95rem 1rem' : '1.05rem 1.25rem',
            borderRadius: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 850, color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <BookOpen size={15} color="var(--violet)" />
              Avancement du Programme ({branchCompletedCount}/{branchAssignedDocs.length || 0})
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--emerald)', fontVariantNumeric: 'tabular-nums' }}>
              {branchCompletionPct}%
            </span>
          </div>
          <div style={{ width: '100%', height: 7, borderRadius: 99, background: 'var(--bg-glass)', overflow: 'hidden' }}>
            <div style={{ width: `${branchCompletionPct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--violet), var(--emerald))', transition: 'width 0.45s ease' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 160px' }}>
              {nextRecommendedDoc ? `À suivre : ${nextRecommendedDoc.title}` : 'Parcourez vos chapitres officiels ci-dessous'}
            </span>
            {nextRecommendedDoc && (
              <button
                type="button"
                onClick={() => navigate(`/lessons/${nextRecommendedDoc.id}`)}
                style={{
                  padding: '0.35rem 0.78rem',
                  borderRadius: 99,
                  border: 'none',
                  background: 'var(--violet)',
                  color: '#fff',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  flexShrink: 0,
                }}
              >
                <span>Continuer</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>
        </div>

        {/* XP Level Progress + Recent Class Grades */}
        <div
          className="glass-panel"
          style={{
            padding: isMobile ? '0.95rem 1rem' : '1.05rem 1.25rem',
            borderRadius: '18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 850, color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Trophy size={15} color="#d97706" />
              Palier : {xpTier}
            </span>
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--violet)', fontVariantNumeric: 'tabular-nums' }}>
              {userXp} / {nextTierTarget} XP → {nextTierName}
            </span>
          </div>
          <div style={{ width: '100%', height: 7, borderRadius: 99, background: 'var(--bg-glass)', overflow: 'hidden' }}>
            <div style={{ width: `${xpTierPct}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, #f59e0b, #6366f1)', transition: 'width 0.45s ease' }} />
          </div>
          {classGradesList.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
              {classGradesList.slice(0, 3).map(({ examLabel, scoreVal }) => (
                <span
                  key={examLabel}
                  onClick={() => { setProfileError(''); setShowProfileModal(true); }}
                  style={{
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                    padding: '0.2rem 0.55rem',
                    borderRadius: 99,
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.25)',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: 'var(--emerald)',
                    cursor: 'pointer',
                  }}
                >
                  {examLabel}: {scoreVal}
                </span>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span>Gagnez de l’XP via les révisions SRS &amp; QCM</span>
              <span style={{ color: '#d97706', fontWeight: 800, whiteSpace: 'nowrap' }}>🔥 {stats.streak}j</span>
            </div>
          )}
        </div>
      </section>

      {/* ── 2. METRIC STATS BENTO CARDS ── */}
      <section aria-label="Statistiques de révision" className="student-kpi-grid">
        <div
          className="student-kpi-card"
          style={{ cursor: 'pointer' }}
          onClick={() => navigate('/ranking')}
          title="Voir le classement national complet"
        >
          <div className="student-kpi-card__top">
            <span>Classement National</span>
            <div className="student-kpi-card__icon" style={{ background: 'rgba(245, 158, 11, 0.14)', color: '#d97706' }}>
              <Trophy size={16} />
            </div>
          </div>
          <div className="student-kpi-card__val">
            #{stats.rank}
            <span className="student-kpi-card__unit">/ {stats.totalStudents}</span>
          </div>
          <div className="student-kpi-card__sub" style={{ color: 'var(--emerald)' }}>
            Top {topPercentile}% académique →
          </div>
        </div>

        <div className="student-kpi-card">
          <div className="student-kpi-card__top">
            <span>Série de Travail</span>
            <div className="student-kpi-card__icon" style={{ background: 'rgba(249, 115, 22, 0.14)', color: '#ea580c' }}>
              <Flame size={16} />
            </div>
          </div>
          <div className="student-kpi-card__val">
            {stats.streak}
            <span className="student-kpi-card__unit">jour{stats.streak !== 1 ? 's' : ''}</span>
          </div>
          <div className="student-kpi-card__sub">
            {stats.streak > 0 ? 'Régularité optimale' : 'Complétez une séance aujourd’hui'}
          </div>
        </div>

        <div className="student-kpi-card">
          <div className="student-kpi-card__top">
            <span>Maîtrise Globale</span>
            <div className="student-kpi-card__icon" style={{ background: 'rgba(16, 185, 129, 0.14)', color: 'var(--emerald)' }}>
              <Target size={16} />
            </div>
          </div>
          <div className="student-kpi-card__val">{stats.globalMasteryPct}%</div>
          <div style={{ width: '100%', height: '5px', borderRadius: '99px', background: 'var(--bg-glass)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.min(100, stats.globalMasteryPct)}%`, height: '100%', background: 'var(--emerald)', borderRadius: '99px' }} />
          </div>
          <div className="student-kpi-card__sub">
            {stats.masteredCards} / {stats.totalCards || 0} fiches mémorisées
          </div>
        </div>

        <div className="student-kpi-card">
          <div className="student-kpi-card__top">
            <span>Expérience (XP)</span>
            <div className="student-kpi-card__icon" style={{ background: 'var(--violet-soft)', color: 'var(--violet)' }}>
              <Zap size={16} />
            </div>
          </div>
          <div className="student-kpi-card__val">
            {userXp}
            <span className="student-kpi-card__unit">pts</span>
          </div>
          <div className="student-kpi-card__sub" style={{ color: 'var(--violet)' }}>
            {xpTier}
          </div>
        </div>
      </section>

      {/* ── 3. ANALYTICS, EXAMS HISTORY & REMEDIATION GRID ── */}
      <div className="student-main-grid">
        {/* Left Column: Mock Exam History */}
        <div className="student-col">
          {/* Mock Exam History (already wrapped cleanly in glass-panel inside MockExamHistoryList) */}
          <MockExamHistoryList
            mockExamHistory={mockExamHistory}
            exams={exams}
            onDownloadReport={handleDownloadReport}
            onNavigateToLevels={() => navigate('/levels')}
            onNavigateToScanner={() => navigate('/scanner')}
          />
        </div>

        {/* Right Column: Weekly Activity & Diagnostic Remediation */}
        <aside className="student-col">
          {/* Weekly Activity Chart (already wrapped cleanly in glass-panel) */}
          <WeeklyActivityChart data={stats.weeklyActivity} />

          {/* Diagnostic Remediation Hub */}
          <div className="glass-panel" style={{ padding: '1.25rem 1.35rem', borderRadius: '20px', display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Target size={16} color="#d97706" />
                <span>Axes de Remédiation Ciblés</span>
              </h3>
              <span style={{
                fontSize: '0.72rem',
                fontWeight: 750,
                padding: '0.18rem 0.55rem',
                borderRadius: '99px',
                background: 'var(--bg-glass)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
              }}>
                {stats.weakTopics.length} axe{stats.weakTopics.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {stats.weakTopics.length === 0 ? (
                <div style={{ padding: '1.35rem 1rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
                  <CheckCircle2 size={24} color="var(--emerald)" style={{ margin: '0 auto 0.5rem', display: 'block' }} />
                  Aucune lacune critique détectée. Vos chapitres maîtrisés apparaîtront ici au fil de vos révisions.
                </div>
              ) : (
                stats.weakTopics.map(({ name, masteryPct }) => (
                  <div key={name} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      <span>{name}</span>
                      <span style={{ fontVariantNumeric: 'tabular-nums', color: masteryPct < 40 ? 'var(--danger)' : '#d97706' }}>
                        {masteryPct}% maîtrisé
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '7px', borderRadius: '99px', background: 'var(--bg-glass)', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          borderRadius: '99px',
                          width: `${masteryPct}%`,
                          background: masteryPct < 40 ? 'var(--danger)' : '#f59e0b',
                          transition: 'width 0.45s ease',
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={handlePrintWeakTopics}
              disabled={stats.weakTopics.length === 0}
              className="btn-outline"
              style={{
                width: '100%',
                padding: '0.7rem 1rem',
                borderRadius: '12px',
                fontSize: '0.8rem',
                fontWeight: 750,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                opacity: stats.weakTopics.length === 0 ? 0.5 : 1,
                cursor: stats.weakTopics.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <FileText size={15} color="var(--violet)" />
              <span>Générer mon Cahier d&apos;Erreurs PDF</span>
            </button>
          </div>
        </aside>
      </div>

      {/* ── 4. FULL-WIDTH OFFICIAL SYLLABUS FOR STUDENT LEVEL ── */}
      <section className="glass-panel" style={{ padding: isMobile ? '1rem' : '1.35rem 1.5rem', borderRadius: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 900, margin: 0, fontSize: '1.08rem', color: 'var(--text-main)' }}>
              <BookOpen size={19} color="var(--violet)" />
              <span>Mon Programme Officiel — {studentLevelLabel}</span>
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.35rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              <span style={{ color: 'var(--emerald)' }}>✓ Corrigés complets débloqués</span>
              <span>•</span>
              <span style={{ color: 'var(--violet)' }}>✓ Suivi d&apos;avancement par chapitre</span>
              {classGradesList.length > 0 && (
                <>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => { setProfileError(''); setShowProfileModal(true); }}
                    style={{ background: 'none', border: 'none', padding: 0, color: '#d97706', fontWeight: 800, cursor: 'pointer', fontSize: '0.72rem' }}
                  >
                    ★ Mes notes ({classGradesList.length})
                  </button>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/levels')}
            className="btn-outline"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.42rem 0.85rem',
              borderRadius: '10px',
              fontSize: '0.77rem',
              fontWeight: 750,
            }}
          >
            <span>Tout le programme &amp; Concours</span>
            <ArrowRight size={13} />
          </button>
        </div>

        {/* Compact Semester + Category Filters */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem', marginBottom: '0.95rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', WebkitOverflowScrolling: 'touch', maxWidth: '100%', scrollbarWidth: 'none', paddingBottom: '2px' }}>
            {[
              { id: 'all', label: 'Toute l’année' },
              { id: 'S1', label: 'S1' },
              { id: 'S2', label: 'S2' },
            ].map(sem => (
              <button
                key={sem.id}
                type="button"
                onClick={() => setSyllabusSemester(sem.id)}
                style={{
                  padding: '0.28rem 0.68rem',
                  borderRadius: '99px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  border: syllabusSemester === sem.id ? '1.5px solid var(--emerald)' : '1px solid var(--border)',
                  background: syllabusSemester === sem.id ? 'var(--emerald-soft)' : 'var(--surface-2)',
                  color: syllabusSemester === sem.id ? 'var(--emerald)' : 'var(--text-muted)',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {sem.label}
              </button>
            ))}
            {[
              { id: 'all', label: 'Tout' },
              { id: 'course', label: 'Cours' },
              { id: 'exercises', label: 'Séries' },
              { id: 'devoir', label: 'Devoirs' },
            ].map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSyllabusCategory(cat.id)}
                style={{
                  padding: '0.28rem 0.68rem',
                  borderRadius: '99px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  border: syllabusCategory === cat.id ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                  background: syllabusCategory === cat.id ? 'var(--violet-soft)' : 'var(--surface-2)',
                  color: syllabusCategory === cat.id ? 'var(--violet)' : 'var(--text-muted)',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!onlyWithContent}
              onChange={e => setOnlyWithContent(!e.target.checked)}
              style={{ width: '14px', height: '14px', accentColor: 'var(--violet)' }}
            />
            <span>Afficher tout le programme</span>
          </label>
        </div>

        {loadingLessons ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Chargement de votre programme officiel...
          </div>
        ) : (
          <OfficialSyllabusChapters
            branchId={studentBranchId}
            items={syllabusItems}
            customChapters={customChapters}
            lang="fr"
            isMobile={isMobile}
            studentMode={true}
            semesterFilter={syllabusSemester}
            categoryFilter={syllabusCategory}
            onlyWithContent={onlyWithContent && syllabusItems.some(it => Boolean(it.chapterKey))}
            includeUnassigned={false}
            compactEmptyChapters={true}
            completedIds={completedLessonIds}
            weakTopics={stats.weakTopics || []}
            currentChapterKey={currentClassChapterKey}
            latestClassTopic={latestClassTopic}
            emptyMessage="Aucun document assigné à un chapitre officiel pour ce niveau."
            onOpenDoc={(doc) => navigate(`/lessons/${doc.id}`)}
            onToggleComplete={(docId) => setCompletedLessonIds(toggleCompletedLesson(user, docId))}
            onPracticeWeakChapter={() => navigate('/study')}
          />
        )}
        {(completedLessonIds.length > 0 || completedNatIds.length > 0) && (
          <div style={{
            marginTop: '0.9rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            color: 'var(--text-muted)',
          }}>
            <span style={{ color: 'var(--emerald)' }}>
              ✓ {completedLessonIds.length} cours/fiche{completedLessonIds.length !== 1 ? 's' : ''} terminé{completedLessonIds.length !== 1 ? 's' : ''}
            </span>
            <span style={{ color: '#d97706' }}>
              ★ {completedNatIds.length} examen{completedNatIds.length !== 1 ? 's' : ''} national{completedNatIds.length !== 1 ? 'aux' : ''} accompli{completedNatIds.length !== 1 ? 's' : ''}
            </span>
          </div>
        )}
      </section>

      {/* ── Student Profile & Class Grades Modal ── */}
      {showProfileModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.7)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => setShowProfileModal(false)}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '540px',
              maxHeight: '92dvh',
              overflowY: 'auto',
              padding: isMobile ? '1.1rem' : '1.5rem',
              borderRadius: isMobile ? '18px' : '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: '11px', background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <GraduationCap size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 850, color: 'var(--text-main)' }}>
                    Mon Profil &amp; Notes de Classe
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {user?.name || 'Élève'}{user?.massarCode ? ` • Massar : ${user.massarCode}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                style={{ background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: '9px', width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Class & Teacher Recorded Grades */}
            <div style={{
              background: 'var(--bg-glass)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              padding: '1rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  Notes enregistrées en classe {classRecord?.name ? `(${classRecord.name})` : ''}
                </span>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--violet)' }}>
                  {classGradesList.length} note{classGradesList.length !== 1 ? 's' : ''}
                </span>
              </div>
              {classGradesList.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Aucune note de contrôle ou d&apos;examen n&apos;est encore associée à votre dossier de classe.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {classGradesList.map(({ examLabel, scoreVal }) => (
                    <div
                      key={examLabel}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        padding: '0.5rem 0.7rem',
                        borderRadius: '10px',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{examLabel}</span>
                      <span style={{ fontWeight: 900, color: 'var(--emerald)', fontVariantNumeric: 'tabular-nums' }}>{scoreVal}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Editable Academic Settings */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!updateProfile) return;
                setSavingProfile(true);
                setProfileError('');
                try {
                  await updateProfile({
                    level: profileForm.level,
                    school: profileForm.school,
                    city: profileForm.city,
                    phone: profileForm.phone,
                  });
                  setShowProfileModal(false);
                  setToastMessage('Profil scolaire mis à jour avec succès.');
                  setTimeout(() => setToastMessage(null), 4000);
                } catch (err) {
                  setProfileError(err?.message || 'Impossible de enregistrer le profil.');
                } finally {
                  setSavingProfile(false);
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
            >
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                  Niveau &amp; Filière
                </label>
                <select
                  className="input-control"
                  value={profileForm.level}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, level: e.target.value }))}
                  style={{ width: '100%' }}
                >
                  <option value="2bac_pc_svt">2ème Bac Sciences Expérimentales (PC / SVT)</option>
                  <option value="2bac_sm">2ème Bac Sciences Mathématiques</option>
                  <option value="2bac_arts">2ème Bac Lettres &amp; Sciences Humaines</option>
                  <option value="1bac_sci">1ère Bac Sciences Expérimentales</option>
                  <option value="1bac_sm">1ère Bac Sciences Mathématiques</option>
                  <option value="1bac_arts">1ère Bac Littéraire</option>
                  <option value="common_core_sci">Tronc Commun Scientifique</option>
                  <option value="common_core_arts">Tronc Commun Littéraire</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                    Établissement / Lycée
                  </label>
                  <input
                    type="text"
                    className="input-control"
                    value={profileForm.school}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, school: e.target.value }))}
                    placeholder="Ex : Lycée 18 Novembre"
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                    Ville
                  </label>
                  <input
                    type="text"
                    className="input-control"
                    value={profileForm.city}
                    onChange={(e) => setProfileForm(prev => ({ ...prev, city: e.target.value }))}
                    placeholder="Ex : Casablanca"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                  Téléphone
                </label>
                <input
                  type="text"
                  className="input-control"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, phone: e.target.value }))}
                  placeholder="06XXXXXXXX"
                  style={{ width: '100%' }}
                />
              </div>

              {profileError && (
                <div style={{ color: 'var(--danger)', fontSize: '0.78rem', fontWeight: 700 }}>
                  {profileError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowProfileModal(false)}
                  style={{ padding: '0.55rem 1rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 700 }}
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  className="btn"
                  disabled={savingProfile}
                  style={{ padding: '0.55rem 1.15rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800 }}
                >
                  {savingProfile ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>

            {/* Student Password Change Section */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPwdFeedback({ type: '', text: '' });
                if (!pwdForm.currentPassword || pwdForm.newPassword.length < 6) {
                  setPwdFeedback({ type: 'error', text: 'Mot de passe actuel requis et nouveau mot de passe d’au moins 6 caractères.' });
                  return;
                }
                if (pwdForm.newPassword !== pwdForm.confirmPassword) {
                  setPwdFeedback({ type: 'error', text: 'La confirmation du mot de passe ne correspond pas.' });
                  return;
                }
                setSavingPwd(true);
                try {
                  await localDb.post('/auth/change-password', {
                    currentPassword: pwdForm.currentPassword,
                    newPassword: pwdForm.newPassword,
                  });
                  setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                  setPwdFeedback({ type: 'success', text: 'Votre mot de passe personnel a été modifié avec succès.' });
                } catch (err) {
                  setPwdFeedback({ type: 'error', text: err?.message || 'Erreur lors du changement de mot de passe.' });
                } finally {
                  setSavingPwd(false);
                }
              }}
              style={{
                marginTop: '1.1rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)' }}>
                <KeyRound size={14} color="var(--violet)" />
                <span>Sécurité : Modifier mon mot de passe</span>
              </div>

              <input
                type="password"
                className="input-control"
                placeholder="Mot de passe actuel (ou date JJMMAAAA)"
                value={pwdForm.currentPassword}
                onChange={e => setPwdForm(p => ({ ...p, currentPassword: e.target.value }))}
                style={{ width: '100%' }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.55rem' }}>
                <input
                  type="password"
                  className="input-control"
                  placeholder="Nouveau (min 6 car.)"
                  value={pwdForm.newPassword}
                  onChange={e => setPwdForm(p => ({ ...p, newPassword: e.target.value }))}
                  style={{ width: '100%' }}
                />
                <input
                  type="password"
                  className="input-control"
                  placeholder="Confirmer"
                  value={pwdForm.confirmPassword}
                  onChange={e => setPwdForm(p => ({ ...p, confirmPassword: e.target.value }))}
                  style={{ width: '100%' }}
                />
              </div>

              {pwdFeedback.text && (
                <div style={{
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: pwdFeedback.type === 'success' ? 'var(--emerald)' : 'var(--danger)',
                }}>
                  {pwdFeedback.text}
                </div>
              )}

              <button
                type="submit"
                className="btn-outline"
                disabled={savingPwd}
                style={{ alignSelf: 'flex-end', padding: '0.48rem 0.95rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 800, borderColor: 'var(--violet)', color: 'var(--violet)' }}
              >
                {savingPwd ? 'Modification...' : 'Mettre à jour le mot de passe'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── Quick QR Scanner Modal for Printed Sheets & Lessons ── */}
      <StudentQrScannerModal isOpen={showQrScanner} onClose={() => setShowQrScanner(false)} />

      {/* ── Toast Feedback Notification ── */}
      {toastMessage && (
        <div style={{
          position: 'fixed',
          bottom: '1.5rem',
          right: '1.5rem',
          zIndex: 50,
          padding: '0.85rem 1rem',
          borderRadius: '14px',
          background: 'var(--bg-card)',
          border: '1px solid rgba(16, 185, 129, 0.35)',
          boxShadow: 'var(--shadow-card)',
          color: 'var(--text-main)',
          fontSize: '0.8rem',
          fontWeight: 650,
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          maxWidth: '340px',
        }}>
          <CheckCircle2 size={16} color="var(--emerald)" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-subtle)', fontWeight: 800, cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
