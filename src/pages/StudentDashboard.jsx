import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Trophy, Flame, Target, BrainCircuit,
  Zap, Camera, CheckCircle2,
  FileText, Play, ArrowRight, ArrowLeft,
  BookOpen, Award, Sparkles
} from 'lucide-react';

import { getActiveLessons } from '../services/lessonService';
import { getLevelDisplayName, normalizeLevel } from '../utils/levelHelpers';
import WeeklyActivityChart from '../components/dashboard/WeeklyActivityChart';
import MockExamHistoryList from '../components/dashboard/MockExamHistoryList';
import DashboardSkeleton from '../components/dashboard/DashboardSkeleton';
import ModernExamRunner from '../components/ModernExamRunner';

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
    loading: authLoading,
    supabaseEnabled
  } = useAuth();
  
  const navigate = useNavigate();
  const location = useLocation();
  
  const stats = useMemo(() => getStudentStats(), [getStudentStats]);
  const [toastMessage, setToastMessage] = useState(null);
  const [activeQuickExam, setActiveQuickExam] = useState(null);
  const [levelLessons, setLevelLessons] = useState([]);
  const [loadingLessons, setLoadingLessons] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingLessons(true);
    getActiveLessons()
      .then((all) => {
        if (!active) return;
        const list = Array.isArray(all) ? all : [];
        const studentLvl = user?.level ? normalizeLevel(user.level) : '';
        const matched = studentLvl
          ? list.filter(l => normalizeLevel(l.level) === studentLvl)
          : list;
        const source = matched.length > 0 ? matched : list;
        const sorted = [...source].sort((a, b) => {
          const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
          const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
          return tB - tA;
        });
        setLevelLessons(sorted.slice(0, 4));
      })
      .catch(() => {
        if (active) setLevelLessons([]);
      })
      .finally(() => {
        if (active) setLoadingLessons(false);
      });
    return () => { active = false; };
  }, [user?.level]);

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

  const primaryAvailableExam = exams.find(e => e.isActive && !e.isArchived) || exams[0];
  const studentLevelLabel = user?.level ? getLevelDisplayName(user.level, false) : 'Filière Scientifique (2BAC / 1BAC / TC)';
  const userXp = Number(user?.xp ?? 0);
  const xpTier =
    userXp >= 3000 ? 'Excellence Nationale' :
    userXp >= 1500 ? 'Prépa Avancé' :
    userXp >= 500  ? 'Progression Active' : 'Nouveau Parcours';
  const topPercentile = Math.max(1, Math.min(100, Math.round((stats.rank / Math.max(1, stats.totalStudents)) * 100)));

  const getLessonTypeMeta = (docType) => {
    const t = String(docType || '').toLowerCase();
    if (t === 'devoir_prime') return { label: 'DEVOIR PRIME', color: '#d97706', bg: 'rgba(245, 158, 11, 0.14)' };
    if (t === 'summary' || t === 'resume') return { label: 'Résumé', color: '#059669', bg: 'rgba(16, 185, 129, 0.14)' };
    if (t === 'exercises' || t === 'exercices' || t === 'serie') return { label: 'Série & Exos', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.14)' };
    return { label: 'Cours', color: 'var(--violet)', bg: 'var(--violet-soft)' };
  };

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
          grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
          gap: 1.25rem;
          align-items: start;
        }
        .student-col {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
          min-width: 0;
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
          .student-hero { padding: 1.2rem 1.1rem; border-radius: 18px; }
          .student-lessons-grid { grid-template-columns: 1fr; }
          .student-cta-grid { width: 100%; }
          .student-cta-btn { flex: 1 1 calc(50% - 0.35rem); justify-content: center; padding: 0.68rem 0.75rem; font-size: 0.78rem; }
        }
      `}</style>

      {/* ── 1. HERO COMMAND HUB ── */}
      <section className="student-hero">
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          <div className="student-hero__meta">
            <span className="student-hero__pill">
              <Sparkles size={12} />
              <span>{studentLevelLabel}</span>
            </span>
            {user?.className && (
              <span className="student-hero__pill student-hero__pill--neutral">
                Classe : {user.className}
              </span>
            )}
            <span className="student-hero__pill student-hero__pill--neutral">
              {user?.school || 'Lycée Qualifiant Maroc'}
            </span>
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
            onClick={() => navigate('/scanner')}
            className="student-cta-btn"
            title="Scanner une feuille de réponses OMR"
          >
            <Camera size={15} />
            <span>Scanner OMR</span>
          </button>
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

      {/* ── 3. MAIN WORKSPACE BENTO GRID ── */}
      <div className="student-main-grid">
        {/* Left Column: Level Lessons & Mock Exam History */}
        <div className="student-col">
          {/* Recent Courses / Summaries for Student Level */}
          <div className="glass-panel" style={{ padding: '1.35rem 1.45rem', borderRadius: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, margin: 0, fontSize: '1rem', color: 'var(--text-main)' }}>
                <BookOpen size={18} color="var(--violet)" />
                <span>Mes Cours &amp; Fiches ({studentLevelLabel})</span>
              </h3>
              <button
                type="button"
                onClick={() => navigate('/levels')}
                className="btn-outline"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.38rem 0.8rem',
                  borderRadius: '9px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                }}
              >
                <span>Tout explorer</span>
                <ArrowRight size={13} />
              </button>
            </div>

            {loadingLessons ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Chargement de vos fiches de cours...
              </div>
            ) : levelLessons.length === 0 ? (
              <div style={{ padding: '1.75rem 1rem', textAlign: 'center', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px dashed var(--border)' }}>
                <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  Explorez les chapitres, résumés et séries d&apos;exercices classés par niveau.
                </p>
                <button type="button" onClick={() => navigate('/levels')} className="btn" style={{ fontSize: '0.8rem', padding: '0.5rem 1rem' }}>
                  Ouvrir la bibliothèque des cours
                </button>
              </div>
            ) : (
              <div className="student-lessons-grid">
                {levelLessons.map(lesson => {
                  const meta = getLessonTypeMeta(lesson.docType || lesson.type);
                  return (
                    <div
                      key={lesson.id}
                      className="student-lesson-tile"
                      onClick={() => navigate(`/lessons/${lesson.id}`)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          padding: '0.18rem 0.55rem',
                          borderRadius: '99px',
                          background: meta.bg,
                          color: meta.color,
                          textTransform: 'uppercase',
                          letterSpacing: '0.03em',
                        }}>
                          {meta.label}
                        </span>
                        <ArrowRight size={14} color="var(--text-subtle)" />
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 750, color: 'var(--text-main)', lineHeight: 1.35 }}>
                        {lesson.title}
                      </div>
                      {lesson.chapter && (
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {lesson.chapter}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
          <div className="glass-panel" style={{ padding: '1.35rem 1.45rem', borderRadius: '20px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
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
