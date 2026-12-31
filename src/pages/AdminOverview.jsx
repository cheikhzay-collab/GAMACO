import { useState, useEffect, useMemo, useRef } from 'react';
import { 
  FolderOpen, BookOpen, ClipboardList, Camera, Sparkles,
  ChevronRight, Calendar, CalendarDays, Clock, Award, TrendingUp, Plus,
  FileText, ArrowLeft, Layers, Users, GraduationCap,
  Activity, BarChart3, ArrowUpRight, Zap, Target, BookMarked, BellRing, Briefcase
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getAllClasses } from '../services/classService';
import { getAllLessons } from '../services/lessonService';
import { getLogbookEntries } from '../services/logbookService';
import { getAllUsers } from '../services/userService';
import { getSchoolHolidaysConfig, getAnnualPlanningConfig, getTeacherScheduleConfig } from '../services/schoolService';
import { getWeeklyPlanningDigest } from '../utils/annualPlanningEngine';
import { matchesAcademicSeason, formatSemesterLabel } from '../utils/academicSeason';
import { getMergedDaySessions } from '../utils/scheduleHelpers';
import { MEMO_142_TRACKS } from '../utils/moroccanEvaluationMemo142';
import SectionErrorBoundary from '../components/SectionErrorBoundary';
import useIsMobile from '../hooks/useIsMobile';

// ─── HOOKS ─────────────────────────────────────────────────────────────────────

/**
 * Animated counter hook
 */
function useCountUp(target, duration = 1000) {
  const [count, setCount] = useState(0);
  const ref = useRef(null);
  const startTime = useRef(null);

  useEffect(() => {
    if (target <= 0) { setCount(0); return; }
    const ease = (t) => 1 - Math.pow(1 - t, 4);

    const animate = (timestamp) => {
      if (!startTime.current) startTime.current = timestamp;
      const elapsed = timestamp - startTime.current;
      const progress = Math.min(elapsed / duration, 1);
      setCount(Math.round(ease(progress) * target));

      if (progress < 1) {
        ref.current = requestAnimationFrame(animate);
      }
    };

    startTime.current = null;
    ref.current = requestAnimationFrame(animate);
    return () => { if (ref.current) cancelAnimationFrame(ref.current); };
  }, [target, duration]);

  return count;
}

// ─── CONSTANTS ─────────────────────────────────────────────────────────────────

const SYSTEM_LEVELS = [
  { id: 'common_core_sci', label: 'Tronc Commun Scientifique', short: 'TCS' },
  { id: 'common_core_arts', label: 'Tronc Commun Lettres', short: 'TCL' },
  { id: '1bac_sci', label: '1ère Bac Sciences', short: '1Bac Sci' },
  { id: '1bac_arts', label: '1ère Bac Lettres', short: '1Bac Let' },
  { id: '2bac_pc_svt', label: '2ème Bac PC / SVT', short: '2Bac PC' },
  { id: '2bac_sm', label: '2ème Bac Sciences Math', short: '2Bac SM' },
];

const WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const getEntryTypeLabel = (type) => {
  switch (type) {
    case 'cours': return { label: 'Cours', color: '#10B981' };
    case 'td': return { label: 'TD / Exercices', color: '#3B82F6' };
    case 'devoir': return { label: 'Devoir', color: '#EF4444' };
    case 'controle': return { label: 'Contrôle', color: '#F59E0B' };
    default: return { label: type || 'Séance', color: '#6B7280' };
  }
};

const LEVEL_COLORS = ['#716DF2', '#10B981', '#F59E0B', '#3B82F6', '#EC4899', '#06B6D4'];

function computeDashboardTickerState({ teacherSchedule, classes, todayEntries, schoolHolidays, weeklyDigest }) {
  const pad2 = (n) => String(n).padStart(2, '0');
  const toLocalYMD = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const todayDate = new Date();
  const todayYMD = toLocalYMD(todayDate);
  const todayDayName = WEEKDAYS[todayDate.getDay()];

  const findHolidayForYMD = (ymd) =>
    (Array.isArray(schoolHolidays) ? schoolHolidays : []).find(
      (h) => h?.startDate && h?.endDate && ymd >= String(h.startDate).slice(0, 10) && ymd <= String(h.endDate).slice(0, 10)
    ) || null;

  const getChapterHintForClass = (clsObj) => {
    if (!clsObj?.level) return '';
    const match = (weeklyDigest?.items || []).find((it) => it.trackId === clsObj.level);
    return match?.primaryLessonFr || '';
  };

  const buildMergedItemsForDay = (dayName, loggedList = []) => {
    const scheduled = getMergedDaySessions(dayName, teacherSchedule || {}, classes || []);
    const items = [];
    const usedLoggedIds = new Set();

    scheduled.forEach((sess, idx) => {
      const matchedLogged = loggedList.find((e) => {
        const sameCls = e.classId === sess.class?.id || e.classId === sess.className;
        return sameCls && !usedLoggedIds.has(e.id || idx);
      });
      if (matchedLogged) usedLoggedIds.add(matchedLogged.id || idx);
      const typeMeta = matchedLogged
        ? getEntryTypeLabel(matchedLogged.type || matchedLogged.component?.toLowerCase())
        : { label: sess.isDoubleHour ? 'Séance 2h' : 'Séance 1h', color: '#4f46e5' };
      const chapterHint = getChapterHintForClass(sess.class);
      items.push({
        key: `sched-${sess.id}-${idx}`,
        className: sess.className || 'Classe',
        tagLabel: typeMeta.label,
        tagColor: typeMeta.color,
        title: matchedLogged?.title || matchedLogged?.lessonTitle || chapterHint || 'Séance programmée',
        time: sess.displayTime || sess.time || '',
        room: sess.room && sess.room !== '—' ? sess.room : '',
        isLogged: Boolean(matchedLogged),
      });
    });

    loggedList.forEach((entry, idx) => {
      if (usedLoggedIds.has(entry.id || idx)) return;
      const cls = classes.find((c) => c.id === entry.classId || c.name === entry.classId);
      const typeMeta = getEntryTypeLabel(entry.type);
      items.push({
        key: `log-${entry.id || idx}`,
        className: cls?.name || 'Classe',
        tagLabel: typeMeta.label,
        tagColor: typeMeta.color,
        title: entry.title || entry.lessonTitle || 'Séance de cours',
        time: entry.time || '',
        room: '',
        isLogged: true,
      });
    });

    return items;
  };

  const todayHoliday = findHolidayForYMD(todayYMD);
  const todayItems = todayHoliday ? [] : buildMergedItemsForDay(todayDayName, todayEntries);

  if (todayItems.length > 0) {
    return {
      badgeLabel: 'Séances du jour',
      badgeBg: undefined,
      items: todayItems,
      emptyText: '',
    };
  }

  const hasAnySchedule = teacherSchedule && Object.values(teacherSchedule).some((v) => v && v.classId);
  if (hasAnySchedule) {
    for (let offset = 1; offset <= 14; offset += 1) {
      const probe = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + offset);
      if (probe.getDay() === 0) continue;
      const probeYMD = toLocalYMD(probe);
      if (findHolidayForYMD(probeYMD)) continue;
      const probeDayName = WEEKDAYS[probe.getDay()];
      const nextItems = buildMergedItemsForDay(probeDayName, []);
      if (nextItems.length > 0) {
        const dayShort = offset === 1 ? `Demain (${probeDayName})` : `${probeDayName} ${probe.getDate()} ${MONTHS[probe.getMonth()].slice(0, 4)}.`;
        const prefixItems = todayHoliday
          ? [{
              key: 'today-hol',
              className: 'Vacances',
              tagLabel: 'Repos',
              tagColor: '#d97706',
              title: todayHoliday.labelFr || todayHoliday.label || 'Vacances scolaires',
              time: '',
              room: '',
            }, ...nextItems]
          : nextItems;
        return {
          badgeLabel: `Prochaines · ${dayShort}`,
          badgeBg: 'linear-gradient(135deg, #4338ca, #6366f1)',
          items: prefixItems,
          emptyText: '',
        };
      }
    }
  }

  if (todayHoliday) {
    return {
      badgeLabel: 'Vacances',
      badgeBg: 'linear-gradient(135deg, #b45309, #d97706)',
      items: [{
        key: 'only-hol',
        className: 'Congé officiel',
        tagLabel: 'Vacances',
        tagColor: '#d97706',
        title: todayHoliday.labelFr || todayHoliday.label || 'Vacances scolaires',
        time: '',
        room: '',
      }],
      emptyText: '',
    };
  }

  return {
    badgeLabel: 'Séances du jour',
    badgeBg: undefined,
    items: [],
    emptyText: hasAnySchedule
      ? `Repos (${todayDayName}) — Cliquez pour ouvrir le cahier de textes`
      : 'Configurez votre emploi du temps dans Cahier de textes →',
  };
}

// ─── STAT CARD (uses useCountUp inside) ────────────────────────────────────────

function StatCard({ label, value, sub, Icon, accentColor, accentBg, glowColor, onClick, loading, delay = 0 }) {
  const animatedValue = useCountUp(loading ? 0 : value, 1000);
  return (
    <div
      className="dash-stat"
      onClick={onClick}
      style={{
        '--stat-color': accentColor,
        '--stat-glow': glowColor,
        animationDelay: `${delay}s`,
      }}
    >
      <div className="dash-stat__icon" style={{ background: accentBg, color: accentColor }}>
        <Icon size={22} />
      </div>
      <div className="dash-stat__label">{label}</div>
      <div className="dash-stat__value">
        {loading ? '—' : animatedValue}
      </div>
      <div className="dash-stat__sub">
        <TrendingUp size={12} />
        <span>{sub}</span>
      </div>
    </div>
  );
}

// ─── MAIN COMPONENT ────────────────────────────────────────────────────────────

export default function AdminOverview() {
  const {
    user,
    exams,
    activeSeason,
    primaryActiveSeasonId,
    activeSemester,
    semesterMode,
    currentAcademicPeriod,
  } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);

  // Local data states
  const [classes, setClasses] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [logbookEntries, setLogbookEntries] = useState([]);
  const [schoolHolidays, setSchoolHolidays] = useState([]);
  const [planningConfig, setPlanningConfig] = useState({});
  const [teacherSchedule, setTeacherSchedule] = useState({});
  const [loading, setLoading] = useState(true);

  // Fetch all data on mount
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [cls, les, entries, _users, hols, planCfg, sched] = await Promise.all([
          getAllClasses().catch(() => []),
          getAllLessons().catch(() => []),
          getLogbookEntries().catch(() => []),
          getAllUsers().catch(() => []),
          getSchoolHolidaysConfig().catch(() => []),
          getAnnualPlanningConfig().catch(() => ({})),
          getTeacherScheduleConfig().catch(() => ({}))
        ]);
        setClasses(cls || []);
        setLessons(les || []);
        setLogbookEntries(entries || []);
        setSchoolHolidays(Array.isArray(hols) ? hols : []);
        setPlanningConfig(planCfg && typeof planCfg === 'object' ? planCfg : {});
        setTeacherSchedule(sched && typeof sched === 'object' ? sched : {});
      } catch (err) {
        console.warn('[AdminOverview] Failed to load data:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Season-scoped classes & logbook entries (zero legacy data loss)
  const seasonClasses = useMemo(
    () => classes.filter((c) => matchesAcademicSeason(c.academicYear, activeSeason, primaryActiveSeasonId)),
    [classes, activeSeason, primaryActiveSeasonId]
  );
  const seasonLogbookEntries = useMemo(
    () => logbookEntries.filter((e) => matchesAcademicSeason(e.academicYear, activeSeason, primaryActiveSeasonId)),
    [logbookEntries, activeSeason, primaryActiveSeasonId]
  );

  // Derived stats
  const totalLessons = lessons.length;
  const totalExams = exams?.length || 0;
  const totalQuestions = useMemo(() => (exams || []).reduce((acc, e) => acc + (e.questions?.length || 0), 0), [exams]);
  const totalClasses = seasonClasses.length;
  const totalStudents = useMemo(() => {
    return seasonClasses.reduce((sum, cls) => sum + (cls.students?.length || 0), 0);
  }, [seasonClasses]);

  // Current month logbook entries
  const now = new Date();
  const currentMonthEntries = useMemo(() => {
    const month = now.getMonth();
    const year = now.getFullYear();
    return seasonLogbookEntries.filter(e => {
      const d = new Date(e.date);
      return d.getMonth() === month && d.getFullYear() === year;
    });
  }, [seasonLogbookEntries, now]);

  // Recent 4 logbook entries (balanced column height)
  const recentEntries = useMemo(() => {
    return [...seasonLogbookEntries]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 4);
  }, [seasonLogbookEntries]);

  // Today's date formatted in French
  const todayStr = `${WEEKDAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

  // Per-level breakdown
  const levelBreakdown = useMemo(() => {
    return SYSTEM_LEVELS.map(level => {
      const levelClasses = seasonClasses.filter(c => c.level === level.id);
      const levelLessons = lessons.filter(l => {
        const ll = l.level || l.content?.level;
        return ll === level.id;
      });
      const levelExams = (exams || []).filter(e => {
        return e.level === level.id;
      });
      return {
        ...level,
        classCount: levelClasses.length,
        lessonCount: levelLessons.length,
        examCount: levelExams.length,
      };
    }).filter(l => l.classCount > 0 || l.lessonCount > 0 || l.examCount > 0);
  }, [seasonClasses, lessons, exams]);

  const profName = useMemo(() => localStorage.getItem('profName') || user?.name || 'Professeur', [user]);
  const profSchool = useMemo(() => localStorage.getItem('profSchool') || '', []);
  const profDirection = useMemo(() => localStorage.getItem('profDirection') || '', []);

  // Today's entries for News Ticker
  const todayEntries = useMemo(() => {
    const todayYMD = new Date().toISOString().split('T')[0];
    return seasonLogbookEntries.filter(e => {
      if (!e.date) return false;
      const dYMD = new Date(e.date).toISOString().split('T')[0];
      return dYMD === todayYMD;
    });
  }, [seasonLogbookEntries]);

  // Weekly Memo 142-08 Milestones Digest across the teacher's active levels
  const weeklyDigest = useMemo(() => {
    const validIds = new Set(MEMO_142_TRACKS.map(t => t.id));
    const activeTrackIds = seasonClasses
      .map(c => c.level)
      .filter(lvl => lvl && validIds.has(lvl));
    return getWeeklyPlanningDigest({
      academicYear: activeSeason,
      trackIds: activeTrackIds.length > 0 ? activeTrackIds : ['common_core_sci', '1bac_sci', '2bac_pc_svt'],
      holidays: schoolHolidays,
      planningConfig,
    });
  }, [seasonClasses, activeSeason, schoolHolidays, planningConfig]);

  // Smart "Séances du jour" Ticker powered by Emploi du temps + Logbook + Holidays + Next teaching day fallback
  const tickerState = useMemo(
    () => computeDashboardTickerState({ teacherSchedule, classes: seasonClasses, todayEntries, schoolHolidays, weeklyDigest }),
    [teacherSchedule, seasonClasses, todayEntries, schoolHolidays, weeklyDigest]
  );

  return (
    <div className="dash-2026">

      {/* Background Orbs */}
      <div className="dash-2026__orb dash-2026__orb--violet" />
      <div className="dash-2026__orb dash-2026__orb--emerald" />
      <div className="dash-2026__orb dash-2026__orb--cyan" />

      <div className="dash-2026__content">

        {/* ── HERO BANNER WITH INTEGRATED SESSIONS TICKER ── */}
        <div className="dash-hero" style={{ paddingBottom: '1.25rem' }}>
          <div className="dash-hero__row">
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div className="dash-hero__avatar">
                {profName[0]?.toUpperCase() || 'P'}
                <div className="dash-hero__avatar-dot" />
              </div>
              <div className="dash-hero__info">
                <h1>
                  Tableau de bord — <span>Prof. {profName}</span>
                </h1>
                <p className="dash-hero__subtitle">
                  <Calendar size={13} style={{ flexShrink: 0 }} />
                  <span>{todayStr}</span>
                  {activeSeason && (
                    <span
                      onClick={() => navigate('/admin/settings?tab=seasons')}
                      title="Gérer les saisons scolaires et semestres"
                      style={{
                        marginLeft: '0.4rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '2px 9px',
                        borderRadius: '999px',
                        background: activeSemester === 'S2' ? 'rgba(16, 185, 129, 0.12)' : 'var(--violet-soft)',
                        color: activeSemester === 'S2' ? 'var(--emerald)' : 'var(--violet)',
                        border: `1px solid ${activeSemester === 'S2' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(99, 102, 241, 0.28)'}`,
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{activeSeason}</span>
                      <span>·</span>
                      <span>{formatSemesterLabel(activeSemester, 'fr')}</span>
                      {semesterMode === 'auto' && currentAcademicPeriod?.isWithinSeason && (
                        <span>· Sem. {currentAcademicPeriod.weekInSemester}/{currentAcademicPeriod.totalWeeksInSemester} ({currentAcademicPeriod.progressPct}%)</span>
                      )}
                    </span>
                  )}
                  {profSchool && (
                    <>
                      <span style={{ margin: '0 0.3rem', opacity: 0.6 }}>•</span>
                      <span style={{ color: 'var(--text-main)', fontWeight: 700 }}>{profSchool}</span>
                    </>
                  )}
                  {profDirection && (
                    <>
                      <span style={{ margin: '0 0.3rem', opacity: 0.6 }}>•</span>
                      <span style={{ color: 'var(--text-subtle)', fontWeight: 600 }}>{profDirection}</span>
                    </>
                  )}
                  <span style={{ margin: '0 0.3rem', opacity: 0.6 }}>•</span>
                  <span className="dash-hero__badge">
                    <Activity size={11} />
                    L'CONQ
                  </span>
                </p>
              </div>
            </div>

            <div className="dash-hero__actions">
              <button className="dash-hero__btn-primary" onClick={() => navigate('/scanner')}>
                <Camera size={16} />
                <span>Scanner OMR</span>
              </button>
              <button className="dash-hero__btn-secondary" onClick={() => navigate('/admin/ai-generator')}>
                <Sparkles size={15} />
                <span>Générateur IA</span>
              </button>
              <button className="dash-hero__btn-secondary" onClick={() => navigate('/admin/logbook')}>
                <ClipboardList size={15} />
                <span>Cahier de textes</span>
              </button>
            </div>
          </div>

          {/* Integrated Séances du Jour Ticker inside Hero Header */}
          <div 
            className={`dash-ticker${tickerState.items.length === 0 ? ' dash-ticker--empty' : ''}`}
            onClick={() => navigate('/admin/logbook')} 
            title="Cliquez pour ouvrir le cahier de textes & emploi du temps"
            style={{ 
              marginTop: '1.25rem', 
              marginBottom: 0,
              background: 'var(--bg-glass)',
              backdropFilter: 'blur(16px)',
              borderColor: 'var(--border)',
              boxShadow: 'none',
            }}
          >
            <div className="dash-ticker__badge" style={tickerState.badgeBg ? { background: tickerState.badgeBg } : undefined}>
              <div className="dash-ticker__dot" />
              <span>{tickerState.badgeLabel}</span>
            </div>
            <div className="dash-ticker__track">
              <div className="dash-ticker__content">
                {tickerState.items.length === 0 ? (
                  <div className="dash-ticker__item">
                    <span>{tickerState.emptyText}</span>
                  </div>
                ) : (
                  [...tickerState.items, ...tickerState.items, ...tickerState.items].map((item, idx) => (
                    <div key={`${item.key}-${idx}`} className="dash-ticker__item">
                      <span
                        className="dash-ticker__item-tag"
                        style={{
                          background: item.tagColor + '20',
                          color: item.tagColor,
                          border: `1px solid ${item.tagColor}38`,
                          fontWeight: 700,
                        }}
                      >
                        {item.className} · {item.tagLabel}
                      </span>
                      {item.time && (
                        <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                          {item.time}
                        </span>
                      )}
                      <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
                        — {item.title}{item.room ? ` (${item.room})` : ''}
                      </span>
                      <span className="dash-ticker__separator">•</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <SectionErrorBoundary title="Statistiques & Activités">
        {/* ── KPI STAT CARDS ── */}
        <section className="dash-stats">
          <StatCard
            label="Classes & Sections"
            value={totalClasses}
            sub={totalStudents > 0 ? `${totalStudents} élèves inscrits` : 'Accéder aux carnets'}
            Icon={Users}
            accentColor="var(--emerald)"
            accentBg="var(--emerald-soft)"
            glowColor="var(--emerald-glow)"
            onClick={() => navigate('/admin/classes')}
            loading={loading}
            delay={0.1}
          />
          <StatCard
            label="QCM & Concours"
            value={totalExams}
            sub={`${totalQuestions} questions crées`}
            Icon={GraduationCap}
            accentColor="var(--warning)"
            accentBg="var(--warning-soft)"
            glowColor="rgba(223, 170, 86, 0.14)"
            onClick={() => navigate('/admin/exams')}
            loading={loading}
            delay={0.2}
          />
          <StatCard
            label="Fiches de Cours"
            value={totalLessons}
            sub="Ressources pédagogiques"
            Icon={FileText}
            accentColor="var(--sky, #6EB0EC)"
            accentBg="var(--sky-soft, rgba(110, 176, 236, 0.11))"
            glowColor="rgba(110, 176, 236, 0.14)"
            onClick={() => navigate('/admin/lessons')}
            loading={loading}
            delay={0.3}
          />
          <StatCard
            label="Cahier de Textes"
            value={currentMonthEntries.length}
            sub={`Séances en ${MONTHS[now.getMonth()]}`}
            Icon={ClipboardList}
            accentColor="var(--violet)"
            accentBg="var(--violet-soft)"
            glowColor="var(--violet-glow)"
            onClick={() => navigate('/admin/logbook')}
            loading={loading}
            delay={0.4}
          />
        </section>

        {/* ── COMPACT WEEKLY MEMO 142-08 MILESTONES REMINDER CARD ── */}
        <section
          className="dash-card"
          style={{
            marginBottom: '1.15rem',
            padding: isMobile ? '0.9rem 0.95rem' : '1.05rem 1.3rem',
            borderLeft: '3.5px solid var(--violet)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              marginBottom: '0.82rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9,
                  background: 'var(--violet-soft)',
                  color: 'var(--violet)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <BellRing size={15} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.01em' }}>
                  Échéances pédagogiques de la semaine
                </h3>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'rgba(13, 148, 136, 0.09)',
                    color: '#0f766e',
                    border: '1px solid rgba(13, 148, 136, 0.22)',
                  }}
                >
                  Note 142-08 · {weeklyDigest.academicYear}
                </span>
                {weeklyDigest.urgentCount > 0 && (
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: 'rgba(190, 18, 60, 0.09)',
                      color: '#be123c',
                      border: '1px solid rgba(190, 18, 60, 0.22)',
                    }}
                  >
                    {weeklyDigest.urgentCount} {weeklyDigest.urgentCount > 1 ? 'devoirs à prévoir' : 'devoir à prévoir'}
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="dash-card__action"
                onClick={() => navigate('/admin/annual-planning', { state: { openDossierModal: true } })}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.76rem',
                  background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                  color: '#fff',
                  borderColor: 'transparent',
                }}
                title="Générer le Dossier Pédagogique Complet du Professeur (PDF multi-niveaux)"
              >
                <Briefcase size={13} />
                <span>Dossier Prof. PDF</span>
              </button>
              <button
                type="button"
                className="dash-card__action"
                onClick={() => navigate('/admin/annual-planning')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.77rem' }}
              >
                <CalendarDays size={13} />
                <span>Planification & Devoirs</span>
                <ChevronRight size={12} />
              </button>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : `repeat(${Math.min(4, Math.max(1, weeklyDigest.items.length))}, minmax(0, 1fr))`,
              gap: '0.65rem',
            }}
          >
            {weeklyDigest.items.slice(0, 4).map((item) => {
              const alert = item.primaryAlert;
              const toneStyles = {
                rose: { bg: 'rgba(190, 18, 60, 0.08)', color: '#be123c', border: 'rgba(190, 18, 60, 0.22)' },
                amber: { bg: 'rgba(180, 83, 9, 0.08)', color: '#b45309', border: 'rgba(180, 83, 9, 0.22)' },
                indigo: { bg: 'rgba(67, 56, 202, 0.08)', color: '#4338ca', border: 'rgba(67, 56, 202, 0.2)' },
                teal: { bg: 'rgba(15, 118, 110, 0.08)', color: '#0f766e', border: 'rgba(15, 118, 110, 0.2)' },
              }[alert?.tone || 'indigo'];

              return (
                <div
                  key={item.trackId}
                  onClick={() => navigate('/admin/annual-planning', { state: { trackId: item.trackId } })}
                  style={{
                    padding: '0.7rem 0.85rem',
                    borderRadius: '11px',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.36rem',
                    transition: 'border-color 0.16s ease, transform 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.shortFr}
                    </span>
                    <span
                      style={{
                        fontSize: '0.67rem',
                        fontWeight: 600,
                        padding: '1.5px 6.5px',
                        borderRadius: '6px',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {item.semester}{item.effectiveWeek ? ` · Sem. ${item.effectiveWeek}` : ''}
                    </span>
                  </div>

                  {alert ? (
                    <div
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        padding: '0.28rem 0.54rem',
                        borderRadius: '7px',
                        background: toneStyles.bg,
                        color: toneStyles.color,
                        border: `1px solid ${toneStyles.border}`,
                        lineHeight: 1.38,
                      }}
                    >
                      {alert.textFr}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.75rem', fontWeight: 400, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                      {item.primaryLessonFr
                        ? `Chapitre en cours : ${item.primaryLessonFr}`
                        : 'Progression normale du programme'}
                    </div>
                  )}

                  {alert && item.primaryLessonFr && !item.isHolidayWeek && (
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Chapitre : {item.primaryLessonFr}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* ── ROW 2: Classes + Studio IA ── */}
        <div className="dash-bento">

          {/* Classes Panel */}
          <div className="dash-card dash-card--delay-1">
            <div className="dash-card__header">
              <div>
                <h3 className="dash-card__title">
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Users size={18} style={{ color: 'var(--emerald)' }} />
                  </div>
                  Classes & Carnets de Notes
                </h3>
                <p className="dash-card__subtitle">Suivi des élèves, résultats des tests et export Massar</p>
              </div>
              <button className="dash-card__action" onClick={() => navigate('/admin/classes')}>
                <span>Gérer</span>
                <ChevronRight size={12} />
              </button>
            </div>

            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {[1,2,3].map(i => <div key={i} className="dash-skeleton" style={{ height: '52px' }} />)}
              </div>
            ) : classes.length === 0 ? (
              <div className="dash-empty">
                <div className="dash-empty__icon"><FolderOpen size={40} /></div>
                <p className="dash-empty__text">Aucune classe configurée</p>
                <button className="dash-empty__btn" onClick={() => navigate('/admin/classes')}>
                  <Plus size={14} />
                  <span>Ajouter une classe</span>
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {classes.slice(0, 5).map((cls, i) => {
                  const lv = SYSTEM_LEVELS.find(l => l.id === cls.level);
                  const avatarColor = LEVEL_COLORS[i % LEVEL_COLORS.length];
                  return (
                    <div
                      key={cls.id || i}
                      className="dash-class-item"
                      onClick={() => navigate(`/admin/classes/${cls.id}`)}
                      style={{ animationDelay: `${0.1 + i * 0.08}s` }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                        <div
                          className="dash-class-item__avatar"
                          style={{
                            background: `${avatarColor}20`,
                            color: avatarColor,
                            border: `1.5px solid ${avatarColor}40`,
                          }}
                        >
                          {cls.name?.[0]?.toUpperCase() || '—'}
                        </div>
                        <div>
                          <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.15rem' }}>
                            {cls.name}
                          </div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-subtle)' }}>
                            {cls.students?.length || 0} élèves • {lv?.label || 'Secondaire'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          color: 'var(--emerald)',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '8px',
                          background: 'var(--emerald-soft)',
                          border: '1px solid rgba(16, 185, 129, 0.25)',
                          boxShadow: '0 1px 4px rgba(16, 185, 129, 0.1)',
                        }}>
                          {cls.competitions?.length || 0} QCMs
                        </span>
                        <ChevronRight size={14} style={{ color: 'var(--text-subtle)' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Studio IA Panel */}
          <div className="dash-card dash-ai-card dash-card--delay-2">
            <div className="dash-card__header">
              <div>
                <h3 className="dash-card__title">
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(113, 109, 242, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Sparkles size={18} style={{ color: 'var(--violet)' }} />
                  </div>
                  Studio de Création IA
                </h3>
                <p className="dash-card__subtitle">Production intelligente de ressources pédagogiques</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <button
                className="dash-ai-btn dash-ai-btn--rose"
                onClick={() => navigate('/admin/ai-generator?type=exercise')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <Layers size={20} />
                  <span>Générer une Série d'Exercices IA</span>
                </div>
                <ArrowUpRight size={15} style={{ opacity: 0.78 }} />
              </button>

              <button
                className="dash-ai-btn dash-ai-btn--warning"
                onClick={() => navigate('/admin/ai-generator?type=exam')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <GraduationCap size={20} />
                  <span>Générer un QCM / Examen</span>
                </div>
                <ArrowUpRight size={15} style={{ opacity: 0.7 }} />
              </button>

              <button
                className="dash-ai-btn dash-ai-btn--emerald"
                onClick={() => navigate('/admin/ai-generator?type=lesson')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <FileText size={20} />
                  <span>Générer une Fiche de Cours</span>
                </div>
                <ArrowUpRight size={15} style={{ opacity: 0.7 }} />
              </button>

              <button
                className="dash-ai-btn dash-ai-btn--violet"
                onClick={() => navigate('/admin/logbook')}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <ClipboardList size={20} />
                  <span>Ajouter une séance au cahier</span>
                </div>
                <ArrowUpRight size={15} style={{ opacity: 0.7 }} />
              </button>
            </div>
          </div>
        </div>

        {/* ── ROW 3: Logbook + Level Breakdown & Bilan Insights ── */}
        <div className="dash-bento">

          {/* Logbook Panel (Left Column) */}
          <div className="dash-card dash-card--delay-3">
            <div className="dash-card__header">
              <div>
                <h3 className="dash-card__title">
                  <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(113, 109, 242, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ClipboardList size={18} style={{ color: 'var(--violet)' }} />
                  </div>
                  Cahier de Textes — Séances récentes
                </h3>
                <p className="dash-card__subtitle">Historique des séances de cours et devoirs planifiés</p>
              </div>
              <button className="dash-card__action" onClick={() => navigate('/admin/logbook')}>
                <span>Voir tout</span>
                <ChevronRight size={12} />
              </button>
            </div>

            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {[1,2,3,4].map(i => <div key={i} className="dash-skeleton" style={{ height: '52px' }} />)}
              </div>
            ) : recentEntries.length === 0 ? (
              <div className="dash-empty">
                <div className="dash-empty__icon"><BookOpen size={40} /></div>
                <p className="dash-empty__text">Aucune séance enregistrée</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {recentEntries.map((e, i) => {
                  const d = new Date(e.date);
                  const cls = classes.find(c => c.id === e.classId);
                  const typeLabel = getEntryTypeLabel(e.type);
                  return (
                    <div
                      key={e.id || i}
                      className="dash-feed-item"
                      onClick={() => navigate('/admin/logbook')}
                      style={{ animationDelay: `${0.08 + i * 0.08}s` }}
                    >
                      {/* Date badge */}
                      <div className="dash-feed-item__date">
                        <div className="dash-feed-item__day">{d.getDate()}</div>
                        <div className="dash-feed-item__month">{MONTHS[d.getMonth()]?.slice(0, 3)}</div>
                      </div>

                      {/* Content */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.15rem' }}>
                          <span style={{
                            fontSize: '0.9rem',
                            fontWeight: 800,
                            color: 'var(--text-main)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}>
                            {e.title || 'Séance'}
                          </span>
                          <span
                            className="dash-feed-item__type-badge"
                            style={{
                              background: typeLabel.color + '20',
                              color: typeLabel.color,
                              border: `1px solid ${typeLabel.color}35`,
                              fontWeight: 800,
                            }}
                          >
                            {typeLabel.label}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-subtle)' }}>
                          {cls?.name || 'Classe'} • {d.getDate()} {MONTHS[d.getMonth()]}
                        </div>
                      </div>

                      <ChevronRight size={15} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column Container: Level Breakdown + Bilan Widget */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

            {/* Level Breakdown Panel */}
            <div className="dash-card dash-card--delay-4">
              <div className="dash-card__header">
                <div>
                  <h3 className="dash-card__title">
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <BarChart3 size={18} style={{ color: 'var(--emerald)' }} />
                    </div>
                    Répartition par Niveau
                  </h3>
                  <p className="dash-card__subtitle">Vue synthétique de l'architecture des cours</p>
                </div>
              </div>

              {levelBreakdown.length === 0 ? (
                <div className="dash-empty">
                  <div className="dash-empty__icon"><Layers size={40} /></div>
                  <p className="dash-empty__text">Aucune répartition disponible</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {levelBreakdown.map((lv, i) => (
                    <div
                      key={lv.id || i}
                      className="dash-level-item"
                      style={{
                        '--level-color': LEVEL_COLORS[i % LEVEL_COLORS.length],
                        animationDelay: `${0.1 + i * 0.1}s`,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.15rem' }}>
                          {lv.label}
                        </div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-subtle)' }}>
                          {lv.classCount} classes • {lv.lessonCount} fiches • {lv.examCount} QCMs
                        </div>
                      </div>
                      <span style={{
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        color: LEVEL_COLORS[i % LEVEL_COLORS.length],
                        padding: '0.22rem 0.65rem',
                        borderRadius: '8px',
                        background: LEVEL_COLORS[i % LEVEL_COLORS.length] + '18',
                        border: `1.5px solid ${LEVEL_COLORS[i % LEVEL_COLORS.length]}35`,
                        boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                        cursor: 'pointer',
                      }}>
                        {lv.short}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bilan & Indicateurs Clés Panel (Fills empty bottom-right space) */}
            <div className="dash-card dash-card--delay-5">
              <div className="dash-card__header" style={{ marginBottom: '0.85rem' }}>
                <div>
                  <h3 className="dash-card__title">
                    <div style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--sky-soft, rgba(110, 176, 236, 0.12))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Target size={18} style={{ color: 'var(--sky, #6EB0EC)' }} />
                    </div>
                    Bilan & Activité
                  </h3>
                  <p className="dash-card__subtitle">Indicateurs de préparation et ressources</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <div style={{
                  padding: '0.75rem 0.85rem',
                  borderRadius: '12px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase' }}>Classes</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--emerald)', marginTop: '0.1rem' }}>{totalClasses}</div>
                </div>
                <div style={{
                  padding: '0.75rem 0.85rem',
                  borderRadius: '12px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-subtle)', textTransform: 'uppercase' }}>Ressources</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--violet)', marginTop: '0.1rem' }}>{totalLessons + totalExams}</div>
                </div>
              </div>

              <button
                className="dash-card__action"
                style={{ width: '100%', justifyContent: 'center', padding: '0.6rem 1rem', background: 'rgba(113, 109, 242, 0.08)', borderColor: 'rgba(113, 109, 242, 0.25)', color: 'var(--violet)' }}
                onClick={() => navigate('/admin/classes')}
              >
                <Zap size={14} />
                <span>Exporter le carnet Massar</span>
              </button>
            </div>

          </div>
        </div>
        </SectionErrorBoundary>

      </div>
    </div>
  );
}
