// src/pages/AdminAnnualPlanning.jsx
// Refined Editorial Pedagogical Studio for Annual Distribution (التوزيع السنوي)
// and Continuous Assessment / Exam Grading Plan (مخطط الفروض — المذكرة 142-08)

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  CalendarDays,
  ClipboardCheck,
  Printer,
  Sparkles,
  Sun,
  BookOpen,
  Clock,
  GraduationCap,
  Sliders,
  RotateCcw,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Award,
  Edit3,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Briefcase,
} from 'lucide-react';
import {
  MEMO_142_TRACKS,
  MEMO_142_METADATA,
  CYCLE_GROUPS,
  formatPointsValue,
} from '../utils/moroccanEvaluationMemo142';
import {
  AVAILABLE_ACADEMIC_YEARS,
  getDefaultAcademicYear,
  getMoroccanAcademicHolidays,
  normalizeHolidaysForYear,
  buildAnnualPlan,
  formatWeekRange,
  formatShortDate,
  formatFullDate,
} from '../utils/annualPlanningEngine';
import { openAnnualPlanningPrintWindow } from '../utils/generateAnnualPlanningPDF';
import ProfessorDossierModal from '../components/ProfessorDossierModal';
import {
  getSchoolHolidaysConfig,
  saveSchoolHolidaysConfig,
  getAnnualPlanningConfig,
  saveAnnualPlanningConfig,
} from '../services/schoolService';

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 860);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 860px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isMobile;
}

const HOLIDAY_CATEGORY_META = {
  inter_trimester: { ar: 'عطلة بينية', fr: 'Inter-trimestrielle', bg: 'rgba(180, 83, 9, 0.09)', color: '#b45309', border: 'rgba(180, 83, 9, 0.24)' },
  mid_year: { ar: 'منتصف السنة', fr: 'Mi-année', bg: 'rgba(67, 56, 202, 0.09)', color: '#4338ca', border: 'rgba(67, 56, 202, 0.24)' },
  national: { ar: 'عيد وطني', fr: 'Fête nationale', bg: 'rgba(15, 118, 110, 0.09)', color: '#0f766e', border: 'rgba(15, 118, 110, 0.24)' },
  religious: { ar: 'عيد ديني', fr: 'Fête religieuse', bg: 'rgba(109, 40, 217, 0.09)', color: '#6d28d9', border: 'rgba(109, 40, 217, 0.24)' },
};

const SCOPED_CSS = `
  .ap-studio {
    font-feature-settings: "cv02", "cv03", "cv04", "cv11";
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
  .ap-num {
    font-variant-numeric: tabular-nums;
  }
  .ap-btn-subtle {
    transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.15s ease, box-shadow 0.18s ease;
  }
  .ap-btn-subtle:hover {
    border-color: rgba(79, 70, 229, 0.35) !important;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
    transform: translateY(-1px);
  }
  .ap-btn-primary {
    transition: transform 0.15s ease, box-shadow 0.18s ease, filter 0.18s ease;
  }
  .ap-btn-primary:hover {
    filter: brightness(1.06);
    box-shadow: 0 6px 18px rgba(30, 41, 59, 0.22) !important;
    transform: translateY(-1px);
  }
  .ap-track-card {
    transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.18s ease, transform 0.15s ease;
  }
  .ap-track-card:hover {
    border-color: rgba(79, 70, 229, 0.42) !important;
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.05);
  }
  .ap-kpi-card {
    transition: border-color 0.18s ease, box-shadow 0.18s ease;
  }
  .ap-kpi-card:hover {
    border-color: rgba(79, 70, 229, 0.28) !important;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
  }
  .ap-table-row {
    transition: background-color 0.14s ease;
  }
  .ap-table-row:hover {
    background: rgba(79, 70, 229, 0.03);
  }
  .ap-hscroll {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .ap-hscroll::-webkit-scrollbar {
    display: none;
  }
`;

export default function AdminAnnualPlanning() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const { activeSeason, setSelectedSeason, saveSeasonDates } = useAuth();

  // ── Core View Controls ──
  const [lang, setLang] = useState('ar');
  const [activeTab, setActiveTab] = useState('annual'); // 'annual' | 'exams' | 'holidays'
  const [cycleFilter, setCycleFilter] = useState('all'); // 'all' | 'tc' | '1bac' | '2bac'
  const [trackId, setTrackId] = useState(() => {
    const incoming = location.state?.trackId;
    if (incoming && MEMO_142_TRACKS.some((t) => t.id === incoming)) return incoming;
    return '2bac_pc_svt';
  });
  const [academicYearState, setAcademicYearState] = useState(() => activeSeason || getDefaultAcademicYear());
  const academicYear = activeSeason || academicYearState;
  const setAcademicYear = useCallback((nextYr) => {
    setAcademicYearState(nextYr);
    if (setSelectedSeason) setSelectedSeason(nextYr);
  }, [setSelectedSeason]);
  const [semesterFilter, setSemesterFilter] = useState('all'); // 'all' | 'S1' | 'S2'
  const [printOrientation, setPrintOrientation] = useState('portrait');
  const [mobileDatesOpen, setMobileDatesOpen] = useState(false);
  const [mobileAddHolOpen, setMobileAddHolOpen] = useState(false);
  const [dossierModalOpen, setDossierModalOpen] = useState(() => Boolean(location.state?.openDossierModal));

  // ── Stored Overrides & Holidays ──
  const [allPlanningOverrides, setAllPlanningOverrides] = useState({});
  const [savedSchoolHolidays, setSavedSchoolHolidays] = useState([]);
  const [holidaysByYear, setHolidaysByYear] = useState({});
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  // ── Inline Editors ──
  const [editingHours, setEditingHours] = useState(false);
  const [editingExamKey, setEditingExamKey] = useState(null);
  const [draftExamWeights, setDraftExamWeights] = useState([]);
  const [newHoliday, setNewHoliday] = useState({
    labelAr: '',
    labelFr: '',
    category: 'inter_trimester',
    startDate: '',
    endDate: '',
  });

  const isAr = lang === 'ar';
  const headingFont = isAr ? "'Cairo', 'Inter', sans-serif" : "'Plus Jakarta Sans', 'Inter', sans-serif";
  const bodyFont = isAr ? "'Cairo', 'Inter', sans-serif" : "'Inter', 'Plus Jakarta Sans', sans-serif";

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  // Load saved overrides & school holidays from cloud/localStorage
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [planCfg, hols] = await Promise.all([
          getAnnualPlanningConfig().catch(() => ({})),
          getSchoolHolidaysConfig().catch(() => []),
        ]);
        if (!mounted) return;
        setAllPlanningOverrides(planCfg && typeof planCfg === 'object' ? planCfg : {});
        setSavedSchoolHolidays(Array.isArray(hols) ? hols : []);
      } finally {
        if (mounted) setLoadingConfig(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Active holidays for selected academic year
  const activeHolidays = useMemo(() => {
    if (Array.isArray(holidaysByYear[academicYear])) {
      return holidaysByYear[academicYear];
    }
    const storedCustom = allPlanningOverrides?.holidaysByYear?.[academicYear];
    if (Array.isArray(storedCustom) && storedCustom.length > 0) {
      return normalizeHolidaysForYear(storedCustom, academicYear);
    }
    const fromSchoolCfg = normalizeHolidaysForYear(savedSchoolHolidays, academicYear);
    if (fromSchoolCfg.length >= 4) {
      return fromSchoolCfg;
    }
    return getMoroccanAcademicHolidays(academicYear);
  }, [academicYear, holidaysByYear, allPlanningOverrides, savedSchoolHolidays]);

  const overrideScopeKey = `${academicYear}__${trackId}`;
  const currentOverrides = useMemo(
    () => allPlanningOverrides?.tracks?.[overrideScopeKey] || {},
    [allPlanningOverrides, overrideScopeKey]
  );

  // Build the full holiday-shifted annual distribution & exam plan
  const plan = useMemo(
    () =>
      buildAnnualPlan({
        trackId,
        academicYear,
        holidays: activeHolidays,
        overrides: currentOverrides,
      }),
    [trackId, academicYear, activeHolidays, currentOverrides]
  );

  const visibleTracks = useMemo(() => {
    if (cycleFilter === 'all') return MEMO_142_TRACKS;
    return MEMO_142_TRACKS.filter((t) => t.cycle === cycleFilter);
  }, [cycleFilter]);

  const updateCurrentOverrides = (updater) => {
    setAllPlanningOverrides((prev) => {
      const next = { ...(prev || {}), tracks: { ...(prev?.tracks || {}) } };
      const cur = next.tracks[overrideScopeKey] || {};
      next.tracks[overrideScopeKey] = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
      return next;
    });
  };

  const handlePersistAll = async (customState = null) => {
    setSaving(true);
    try {
      const payload = customState || {
        ...allPlanningOverrides,
        holidaysByYear: {
          ...(allPlanningOverrides?.holidaysByYear || {}),
          [academicYear]: activeHolidays,
        },
      };
      await saveAnnualPlanningConfig(payload);
      if (saveSeasonDates && (currentOverrides.s1Start || currentOverrides.s2Start)) {
        await saveSeasonDates(academicYear, {
          ...(currentOverrides.s1Start ? { s1Start: currentOverrides.s1Start } : {}),
          ...(currentOverrides.s2Start ? { s2Start: currentOverrides.s2Start } : {}),
        });
      }
      await saveSchoolHolidaysConfig(activeHolidays).catch(() => {});
      setSavedSchoolHolidays(activeHolidays);
      setAllPlanningOverrides(payload);
      showToast(isAr ? 'تم حفظ التوزيع السنوي والعطل بنجاح في قاعدة البيانات' : 'Planification et vacances enregistrées avec succès');
    } catch (_err) {
      showToast(isAr ? 'تعذر الحفظ، تم الاحتفاظ بالنسخة المحلية' : 'Erreur de sauvegarde serveur, conservé localement', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetTrackOverrides = async () => {
    const next = {
      ...(allPlanningOverrides || {}),
      tracks: { ...(allPlanningOverrides?.tracks || {}) },
    };
    delete next.tracks[overrideScopeKey];
    setAllPlanningOverrides(next);
    setEditingExamKey(null);
    await saveAnnualPlanningConfig(next).catch(() => {});
    showToast(isAr ? 'تمت استعادة المرجع الرسمي للمذكرة 142-08' : 'Référentiel officiel Note 142-08 restauré');
  };

  const handlePrint = (docType) => {
    openAnnualPlanningPrintWindow(plan, {
      docType,
      lang,
      orientation: printOrientation,
      semesterFilter,
    });
  };

  const handleLaunchAiExam = (exam) => {
    const componentsSummary = exam.breakdown.items
      .map((item) => {
        const name = isAr ? item.titleAr : item.titleFr;
        return `- ${name}: ${item.normalizedPercent}% (${formatPointsValue(item.points, lang)} / 20)`;
      })
      .join('\n');

    const sp = plan.skillProfile;
    const directives = isAr
      ? `فرض محروس رقم ${exam.num} (${exam.semester === 'S1' ? 'الأسدوس 1' : 'الأسدوس 2'}) — المدة: ${exam.durationHours} ساعات — مطابق للمذكرة الوزارية 142-08.\nتوزيع النقط الرسمي على 20:\n${componentsSummary}\nالمستويات المهارية: ${sp.ruleAr}`
      : `Devoir Surveillé n°${exam.num} (${exam.semester}) — Durée : ${exam.durationHours}h — Conforme à la Note Ministérielle 142-08.\nBarème officiel sur 20 :\n${componentsSummary}\nNiveaux de maîtrise : ${sp.ruleFr}`;

    const chapterTitle = isAr
      ? `فرض محروس ${exam.num} (${exam.semester}) — ${exam.breakdown.items.map((i) => i.titleAr).join(' + ')}`
      : `Devoir Surveillé n°${exam.num} (${exam.semester}) — ${exam.breakdown.items.map((i) => i.titleFr).join(' + ')}`;

    navigate('/admin/ai-generator?type=exercise', {
      state: {
        memoExamPreset: {
          level: plan.track.aiLevelId,
          docPreset: 'homework',
          chapterTitle,
          count: Math.max(2, Math.min(5, exam.breakdown.items.length + 1)),
          language: lang,
          directives,
        },
      },
    });
  };

  // ── Holiday Editing Helpers ──
  const setYearHolidays = (nextList) => {
    const sorted = [...nextList].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    setHolidaysByYear((prev) => ({ ...prev, [academicYear]: sorted }));
  };

  const handleUpdateHolidayField = (holId, field, value) => {
    const updated = activeHolidays.map((h) => {
      if (h.id !== holId) return h;
      const next = { ...h, [field]: value };
      if (field === 'startDate' && next.endDate < value) next.endDate = value;
      if (field === 'labelAr' && !next.labelFr) next.labelFr = value;
      if (field === 'labelFr') next.label = value;
      return next;
    });
    setYearHolidays(updated);
  };

  const handleDeleteHoliday = (holId) => {
    setYearHolidays(activeHolidays.filter((h) => h.id !== holId));
  };

  const handleAddHoliday = () => {
    if (!newHoliday.startDate || (!newHoliday.labelAr.trim() && !newHoliday.labelFr.trim())) {
      showToast(isAr ? 'يرجى إدخال اسم العطلة وتاريخ بدايتها' : 'Veuillez saisir le titre et la date de début', 'error');
      return;
    }
    const start = newHoliday.startDate;
    const end = newHoliday.endDate && newHoliday.endDate >= start ? newHoliday.endDate : start;
    const item = {
      id: `hol-custom-${Date.now()}`,
      label: newHoliday.labelFr.trim() || newHoliday.labelAr.trim(),
      labelAr: newHoliday.labelAr.trim() || newHoliday.labelFr.trim(),
      labelFr: newHoliday.labelFr.trim() || newHoliday.labelAr.trim(),
      category: newHoliday.category,
      startDate: start,
      endDate: end,
    };
    setYearHolidays([...activeHolidays, item]);
    setNewHoliday({ labelAr: '', labelFr: '', category: 'inter_trimester', startDate: '', endDate: '' });
    showToast(isAr ? 'تمت إضافة العطلة وتحديث التوزيع تلقائياً' : 'Vacance ajoutée et calendrier recalculé');
  };

  const handleRestoreOfficialHolidays = () => {
    setYearHolidays(getMoroccanAcademicHolidays(academicYear));
    showToast(isAr ? `تم تحميل العطل الرسمية المغربية لسنة ${academicYear}` : `Vacances officielles ${academicYear} restaurées`);
  };

  // ── Inline Exam Weights Editor ──
  const startEditExamWeights = (exam) => {
    setEditingExamKey(exam.overrideKey);
    setDraftExamWeights(exam.breakdown.items.map((it) => it.appliedPercent));
  };

  const applyExamWeights = (exam) => {
    const cleaned = draftExamWeights.map((v) => Math.max(0, Number(v) || 0));
    if (cleaned.reduce((a, b) => a + b, 0) <= 0) return;
    updateCurrentOverrides((cur) => ({
      ...cur,
      examWeights: { ...(cur.examWeights || {}), [exam.overrideKey]: cleaned },
    }));
    setEditingExamKey(null);
    showToast(isAr ? 'تم تحديث توزيع النقط (/20) — لا تنسَ الضغط على حفظ' : 'Barème (/20) mis à jour — pensez à enregistrer');
  };

  const semestersToShow = semesterFilter === 'S1'
    ? [plan.semesters.S1]
    : semesterFilter === 'S2'
    ? [plan.semesters.S2]
    : [plan.semesters.S1, plan.semesters.S2];

  const hasCustomTrackChanges = Boolean(
    currentOverrides.s1Start ||
    currentOverrides.s2Start ||
    (currentOverrides.lessonHours && Object.keys(currentOverrides.lessonHours).length > 0) ||
    (currentOverrides.examWeights && Object.keys(currentOverrides.examWeights).length > 0)
  );

  return (
    <div
      className="ap-studio"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        maxWidth: '1320px',
        margin: '0 auto',
        padding: isMobile ? '0.9rem 0.75rem 4rem' : '1.45rem 1.75rem 3.5rem',
        fontFamily: bodyFont,
      }}
    >
      <style>{SCOPED_CSS}</style>

      {/* ── Toast Notification ── */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '1.25rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            padding: '0.7rem 1.2rem',
            borderRadius: '999px',
            background: toast.tone === 'error' ? '#be123c' : '#0f766e',
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.84rem',
            letterSpacing: '0.005em',
            boxShadow: '0 12px 28px rgba(15, 23, 42, 0.24)',
          }}
        >
          {toast.tone === 'error' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          EXECUTIVE HERO HEADER + REFINED PRINT SUITE
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '18px',
          padding: isMobile ? '1.15rem 1.05rem' : '1.45rem 1.7rem',
          marginBottom: '1.15rem',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.03)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Subtle top editorial hairline accent */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '3px',
            background: 'linear-gradient(90deg, #312e81 0%, #4f46e5 50%, #0d9488 100%)',
            opacity: 0.85,
          }}
        />

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ flex: '1 1 340px', minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem', marginBottom: '0.6rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '0.24rem 0.68rem',
                  borderRadius: '999px',
                  background: 'rgba(79, 70, 229, 0.08)',
                  color: 'var(--violet)',
                  border: '1px solid rgba(79, 70, 229, 0.2)',
                  letterSpacing: '0.01em',
                }}
              >
                <Award size={12} />
                {isAr
                  ? `المذكرة الوزارية ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateAr})`
                  : `Note Ministérielle ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateFr})`}
              </span>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '0.24rem 0.68rem',
                  borderRadius: '999px',
                  background: 'rgba(13, 148, 136, 0.08)',
                  color: '#0f766e',
                  border: '1px solid rgba(13, 148, 136, 0.22)',
                }}
              >
                {isAr ? '12 مسلكاً رسمياً • متزامن مع العطل' : '12 filières officielles · Vacances dynamiques'}
              </span>
            </div>

            <h1
              style={{
                margin: 0,
                fontFamily: headingFont,
                fontSize: isMobile ? '1.3rem' : '1.62rem',
                fontWeight: 700,
                color: 'var(--text-main)',
                letterSpacing: isAr ? '0' : '-0.025em',
                lineHeight: 1.28,
              }}
            >
              {isAr ? 'التوزيع السنوي ومخطط الفروض والمراقبة المستمرة' : 'Répartition Annuelle & Plan des Devoirs'}
            </h1>
            <p
              style={{
                margin: '0.38rem 0 0',
                fontSize: '0.86rem',
                fontWeight: 400,
                color: 'var(--text-muted)',
                lineHeight: 1.55,
                maxWidth: '640px',
              }}
            >
              {isAr
                ? 'برمجة ذكية للأسابيع الفعلية حسب العطل الرسمية لكل سنة دراسية، مع توزيع نقط كل درس (/20) ونسخ رسمية جاهزة للطباعة.'
                : 'Planification intelligente des semaines effectives autour des vacances officielles, barème sur /20 par chapitre et impression PDF officielle.'}
            </p>
          </div>

          {/* Language + Save Controls */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '3px',
              }}
            >
              <button
                type="button"
                onClick={() => setLang('ar')}
                style={{
                  border: 'none',
                  borderRadius: '7px',
                  padding: '0.36rem 0.72rem',
                  fontSize: '0.78rem',
                  fontWeight: isAr ? 600 : 500,
                  cursor: 'pointer',
                  background: isAr ? 'var(--violet)' : 'transparent',
                  color: isAr ? '#fff' : 'var(--text-muted)',
                  transition: 'all 0.15s ease',
                }}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => setLang('fr')}
                style={{
                  border: 'none',
                  borderRadius: '7px',
                  padding: '0.36rem 0.72rem',
                  fontSize: '0.78rem',
                  fontWeight: !isAr ? 600 : 500,
                  cursor: 'pointer',
                  background: !isAr ? 'var(--violet)' : 'transparent',
                  color: !isAr ? '#fff' : 'var(--text-muted)',
                  transition: 'all 0.15s ease',
                }}
              >
                Français BIOF
              </button>
            </div>

            <button
              type="button"
              className="ap-btn-primary"
              onClick={() => handlePersistAll()}
              disabled={saving}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.42rem',
                padding: '0.48rem 0.98rem',
                borderRadius: '10px',
                border: 'none',
                background: '#0f766e',
                color: '#fff',
                fontSize: '0.8rem',
                fontWeight: 600,
                letterSpacing: '0.005em',
                cursor: saving ? 'wait' : 'pointer',
                opacity: saving ? 0.72 : 1,
                boxShadow: '0 2px 8px rgba(15, 118, 110, 0.22)',
              }}
            >
              <Save size={14} />
              <span>{saving ? (isAr ? 'جاري الحفظ...' : 'Sauvegarde...') : (isAr ? 'حفظ التعديلات' : 'Enregistrer')}</span>
            </button>
          </div>
        </div>

        {/* ── Cohesive Print Suite Bar ── */}
        <div
          style={{
            marginTop: '1.05rem',
            paddingTop: '0.9rem',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.65rem',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.55rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.42rem', fontSize: '0.79rem', fontWeight: 500, color: 'var(--text-muted)' }}>
              <Printer size={14} style={{ color: 'var(--violet)' }} />
              <span>{isAr ? 'طباعة رسمية (PDF A4):' : 'Impression PDF officielle A4 :'}</span>
            </div>
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '2px',
              }}
            >
              <button
                type="button"
                onClick={() => setPrintOrientation('portrait')}
                style={{
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.24rem 0.56rem',
                  fontSize: '0.73rem',
                  fontWeight: printOrientation === 'portrait' ? 600 : 500,
                  cursor: 'pointer',
                  background: printOrientation === 'portrait' ? 'var(--bg-card)' : 'transparent',
                  color: printOrientation === 'portrait' ? 'var(--text-main)' : 'var(--text-muted)',
                  boxShadow: printOrientation === 'portrait' ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                {isAr ? 'عمودي' : 'Portrait'}
              </button>
              <button
                type="button"
                onClick={() => setPrintOrientation('landscape')}
                style={{
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.24rem 0.56rem',
                  fontSize: '0.73rem',
                  fontWeight: printOrientation === 'landscape' ? 600 : 500,
                  cursor: 'pointer',
                  background: printOrientation === 'landscape' ? 'var(--bg-card)' : 'transparent',
                  color: printOrientation === 'landscape' ? 'var(--text-main)' : 'var(--text-muted)',
                  boxShadow: printOrientation === 'landscape' ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                {isAr ? 'أفقي' : 'Paysage'}
              </button>
            </div>
          </div>
          <div
            style={
              isMobile
                ? { display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.45rem', width: '100%' }
                : { display: 'flex', flexWrap: 'wrap', gap: '0.48rem' }
            }
          >
            <button
              type="button"
              className="ap-btn-subtle"
              onClick={() => handlePrint('annual')}
              style={{
                display: 'inline-flex',
                flexDirection: isMobile ? 'row' : 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: isMobile ? '0.52rem 0.55rem' : '0.46rem 0.88rem',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontSize: isMobile ? '0.74rem' : '0.79rem',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              <CalendarDays size={14} style={{ color: '#4f46e5', flexShrink: 0 }} />
              <span>{isAr ? (isMobile ? 'التوزيع السنوي' : 'التوزيع السنوي') : (isMobile ? 'Répartition' : 'Répartition Annuelle')}</span>
            </button>
            <button
              type="button"
              className="ap-btn-subtle"
              onClick={() => handlePrint('exams')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: isMobile ? '0.52rem 0.55rem' : '0.46rem 0.88rem',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontSize: isMobile ? '0.74rem' : '0.79rem',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              <ClipboardCheck size={14} style={{ color: '#be123c', flexShrink: 0 }} />
              <span>{isAr ? (isMobile ? 'الفروض /20' : 'مخطط الفروض (/20)') : (isMobile ? 'Devoirs /20' : 'Plan Devoirs (/20)')}</span>
            </button>
            <button
              type="button"
              className="ap-btn-subtle"
              onClick={() => handlePrint('full')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                padding: isMobile ? '0.52rem 0.55rem' : '0.46rem 0.92rem',
                borderRadius: '9px',
                border: '1px solid rgba(49, 46, 129, 0.28)',
                background: 'rgba(79, 70, 229, 0.07)',
                color: '#312e81',
                fontSize: isMobile ? '0.74rem' : '0.79rem',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              <FileText size={14} style={{ flexShrink: 0 }} />
              <span>{isAr ? (isMobile ? 'ملف المسلك' : 'ملف المسلك (PDF)') : (isMobile ? 'Filière PDF' : 'Dossier Filière (PDF)')}</span>
            </button>
            <button
              type="button"
              className="ap-btn-primary"
              onClick={() => setDossierModalOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.44rem',
                padding: isMobile ? '0.52rem 0.55rem' : '0.46rem 1.05rem',
                borderRadius: '9px',
                border: 'none',
                background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                color: '#fff',
                fontSize: isMobile ? '0.74rem' : '0.79rem',
                fontWeight: 600,
                letterSpacing: '0.005em',
                cursor: 'pointer',
                boxShadow: '0 3px 12px rgba(15, 23, 42, 0.18)',
                textAlign: 'center',
              }}
            >
              <Briefcase size={14} style={{ flexShrink: 0 }} />
              <span>{isAr ? (isMobile ? 'ملف الأستاذ الشامل' : 'ملف الأستاذ الشامل (متعدد المستويات)') : (isMobile ? 'Dossier Prof.' : 'Dossier Professeur (Multi-Niveaux)')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          TRACK, YEAR & SEMESTER SELECTOR PANEL
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          padding: isMobile ? '0.95rem' : '1.15rem 1.4rem',
          marginBottom: '1.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.95rem',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
        }}
      >
        {/* Row 1: Cycle Filter + Year + Semester */}
        {isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {/* Single-row horizontal scrollable Cycle Pills */}
            <div className="ap-hscroll" style={{ display: 'flex', flexWrap: 'nowrap', gap: '0.35rem', paddingBottom: '2px' }}>
              <button
                type="button"
                onClick={() => setCycleFilter('all')}
                style={{
                  flexShrink: 0,
                  padding: '0.34rem 0.72rem',
                  borderRadius: '999px',
                  border: cycleFilter === 'all' ? '1px solid transparent' : '1px solid var(--border)',
                  background: cycleFilter === 'all' ? 'var(--violet)' : 'var(--bg-surface)',
                  color: cycleFilter === 'all' ? '#fff' : 'var(--text-muted)',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isAr ? 'الكل (12)' : 'Tous (12)'}
              </button>
              {CYCLE_GROUPS.map((cg) => {
                const active = cycleFilter === cg.id;
                return (
                  <button
                    key={cg.id}
                    type="button"
                    onClick={() => {
                      setCycleFilter(cg.id);
                      const first = MEMO_142_TRACKS.find((t) => t.cycle === cg.id);
                      if (first && plan.track.cycle !== cg.id) setTrackId(first.id);
                    }}
                    style={{
                      flexShrink: 0,
                      padding: '0.34rem 0.72rem',
                      borderRadius: '999px',
                      border: active ? '1px solid transparent' : '1px solid var(--border)',
                      background: active ? 'var(--violet)' : 'var(--bg-surface)',
                      color: active ? '#fff' : 'var(--text-muted)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {isAr ? cg.shortAr : cg.shortFr}
                  </button>
                );
              })}
            </div>

            {/* Compact Executive Mobile Track Picker (Replaces 12-card wall) */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.28rem',
                padding: '0.58rem 0.72rem',
                borderRadius: '11px',
                background: 'rgba(79, 70, 229, 0.06)',
                border: '1.5px solid rgba(79, 70, 229, 0.35)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.7rem', fontWeight: 600, color: 'var(--violet)' }}>
                <span>{isAr ? 'المستوى والمسلك المختار' : 'Filière sélectionnée'}</span>
                <span className="ap-num">{plan.track.weeklyHours}{isAr ? 'س/أسبوع' : 'h/sem'} · {plan.track.examsPerSemester * 2} {isAr ? 'فروض' : 'DS'}</span>
              </div>
              <select
                value={trackId}
                onChange={(e) => {
                  setTrackId(e.target.value);
                  setEditingExamKey(null);
                }}
                style={{
                  width: '100%',
                  padding: '0.38rem 0.45rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontFamily: headingFont,
                  fontWeight: 600,
                  fontSize: '0.84rem',
                }}
              >
                {visibleTracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code} — {isAr ? t.shortAr : t.shortFr} ({t.weeklyHours}{isAr ? 'س' : 'h'})
                  </option>
                ))}
              </select>
            </div>

            {/* Compact Year + Semester Row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.5rem', alignItems: 'center' }}>
              <select
                className="ap-num"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                style={{
                  padding: '0.4rem 0.6rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-main)',
                  fontWeight: 600,
                  fontSize: '0.78rem',
                }}
              >
                {AVAILABLE_ACADEMIC_YEARS.map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '9px',
                  padding: '2px',
                }}
              >
                {[
                  { id: 'all', ar: 'السنة', fr: 'Année' },
                  { id: 'S1', ar: 'S1', fr: 'S1' },
                  { id: 'S2', ar: 'S2', fr: 'S2' },
                ].map((opt) => {
                  const active = semesterFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSemesterFilter(opt.id)}
                      style={{
                        border: 'none',
                        borderRadius: '7px',
                        padding: '0.32rem 0.4rem',
                        fontSize: '0.75rem',
                        fontWeight: active ? 600 : 500,
                        cursor: 'pointer',
                        background: active ? 'var(--violet)' : 'transparent',
                        color: active ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {isAr ? opt.ar : opt.fr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Semester Dates Toggle on Mobile */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setMobileDatesOpen((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  background: 'transparent',
                  border: 'none',
                  padding: '0.2rem 0',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <CalendarDays size={13} style={{ color: 'var(--violet)' }} />
                <span>{isAr ? 'ضبط تواريخ بداية الدورتين (S1 / S2)' : 'Dates de début S1 / S2'}</span>
                {mobileDatesOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
              {hasCustomTrackChanges && (
                <button
                  type="button"
                  onClick={handleResetTrackOverrides}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.26rem 0.55rem',
                    borderRadius: '7px',
                    border: '1px solid rgba(180, 83, 9, 0.28)',
                    background: 'rgba(180, 83, 9, 0.08)',
                    color: '#b45309',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>{isAr ? 'استعادة' : 'Reset'}</span>
                </button>
              )}
            </div>

            {mobileDatesOpen && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', paddingTop: '0.35rem', borderTop: '1px dashed var(--border)' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                  <span>{isAr ? 'بداية الأسدوس 1' : 'Début S1'}</span>
                  <input
                    type="date"
                    className="ap-num"
                    value={currentOverrides.s1Start || plan.s1Start}
                    onChange={(e) => updateCurrentOverrides({ s1Start: e.target.value })}
                    style={{
                      padding: '0.35rem 0.45rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-main)',
                      fontSize: '0.76rem',
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                  <span>{isAr ? 'بداية الأسدوس 2' : 'Début S2'}</span>
                  <input
                    type="date"
                    className="ap-num"
                    value={currentOverrides.s2Start || plan.s2Start}
                    onChange={(e) => updateCurrentOverrides({ s2Start: e.target.value })}
                    style={{
                      padding: '0.35rem 0.45rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                      color: 'var(--text-main)',
                      fontSize: '0.76rem',
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr auto auto auto',
                alignItems: 'center',
                gap: '0.7rem',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                <button
                  type="button"
                  onClick={() => setCycleFilter('all')}
                  style={{
                    padding: '0.36rem 0.78rem',
                    borderRadius: '999px',
                    border: cycleFilter === 'all' ? '1px solid transparent' : '1px solid var(--border)',
                    background: cycleFilter === 'all' ? 'var(--violet)' : 'var(--bg-surface)',
                    color: cycleFilter === 'all' ? '#fff' : 'var(--text-muted)',
                    fontSize: '0.77rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {isAr ? 'الكل (12)' : 'Tous (12)'}
                </button>
                {CYCLE_GROUPS.map((cg) => {
                  const active = cycleFilter === cg.id;
                  return (
                    <button
                      key={cg.id}
                      type="button"
                      onClick={() => {
                        setCycleFilter(cg.id);
                        const first = MEMO_142_TRACKS.find((t) => t.cycle === cg.id);
                        if (first && plan.track.cycle !== cg.id) setTrackId(first.id);
                      }}
                      style={{
                        padding: '0.36rem 0.78rem',
                        borderRadius: '999px',
                        border: active ? '1px solid transparent' : '1px solid var(--border)',
                        background: active ? 'var(--violet)' : 'var(--bg-surface)',
                        color: active ? '#fff' : 'var(--text-muted)',
                        fontSize: '0.77rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {isAr ? cg.shortAr : cg.shortFr}
                    </button>
                  );
                })}
              </div>

              <div />

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.79rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                <span>{isAr ? 'السنة الدراسية:' : 'Année :'}</span>
                <select
                  className="ap-num"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  style={{
                    padding: '0.38rem 0.7rem',
                    borderRadius: '9px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {AVAILABLE_ACADEMIC_YEARS.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </label>

              <div
                style={{
                  display: 'inline-flex',
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '3px',
                }}
              >
                {[
                  { id: 'all', ar: 'السنة كاملة', fr: 'Année' },
                  { id: 'S1', ar: 'الأسدوس 1', fr: 'S1' },
                  { id: 'S2', ar: 'الأسدوس 2', fr: 'S2' },
                ].map((opt) => {
                  const active = semesterFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSemesterFilter(opt.id)}
                      style={{
                        border: 'none',
                        borderRadius: '7px',
                        padding: '0.32rem 0.7rem',
                        fontSize: '0.77rem',
                        fontWeight: active ? 600 : 500,
                        cursor: 'pointer',
                        background: active ? 'var(--violet)' : 'transparent',
                        color: active ? '#fff' : 'var(--text-muted)',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {isAr ? opt.ar : opt.fr}
                    </button>
                  );
                })}
              </div>

              {hasCustomTrackChanges && (
                <button
                  type="button"
                  className="ap-btn-subtle"
                  onClick={handleResetTrackOverrides}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.4rem 0.72rem',
                    borderRadius: '9px',
                    border: '1px solid rgba(180, 83, 9, 0.28)',
                    background: 'rgba(180, 83, 9, 0.08)',
                    color: '#b45309',
                    fontSize: '0.77rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={13} />
                  <span>{isAr ? 'استعادة 142-08' : 'Réinitialiser'}</span>
                </button>
              )}
            </div>

            {/* Row 2: All 12 Official Tracks — Clean Single-Line Badges & Refined Weight */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                gap: '0.55rem',
              }}
            >
              {visibleTracks.map((t) => {
                const active = t.id === trackId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="ap-track-card"
                    onClick={() => {
                      setTrackId(t.id);
                      setEditingExamKey(null);
                    }}
                    style={{
                      textAlign: isAr ? 'right' : 'left',
                      padding: '0.68rem 0.82rem',
                      borderRadius: '12px',
                      border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: active ? 'rgba(79, 70, 229, 0.06)' : 'var(--bg-surface)',
                      boxShadow: active ? '0 4px 14px rgba(79, 70, 229, 0.11)' : 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.35rem',
                        width: '100%',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 600,
                          letterSpacing: '0.025em',
                          padding: '2px 7px',
                          borderRadius: '6px',
                          whiteSpace: 'nowrap',
                          background: active ? 'var(--violet)' : 'var(--bg-card)',
                          color: active ? '#fff' : 'var(--text-muted)',
                          border: active ? '1px solid transparent' : '1px solid var(--border)',
                        }}
                      >
                        {t.code}
                      </span>
                      <span
                        className="ap-num"
                        style={{
                          fontSize: '0.69rem',
                          fontWeight: 500,
                          color: active ? 'var(--violet)' : 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {t.weeklyHours}{isAr ? 'س' : 'h'} · {t.examsPerSemester * 2} {isAr ? 'فروض' : 'DS'}
                      </span>
                    </div>
                    <div
                      style={{
                        fontFamily: headingFont,
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        color: active ? 'var(--violet)' : 'var(--text-main)',
                        lineHeight: 1.32,
                        letterSpacing: isAr ? '0' : '-0.01em',
                      }}
                    >
                      {isAr ? t.shortAr : t.shortFr}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Row 3: Semester Start Dates */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '1rem',
                paddingTop: '0.7rem',
                borderTop: '1px solid var(--border)',
                fontSize: '0.79rem',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                <CalendarDays size={14} style={{ color: 'var(--violet)' }} />
                <span>{isAr ? 'انطلاق الأسدوس 1:' : 'Début S1 :'}</span>
                <input
                  type="date"
                  className="ap-num"
                  value={currentOverrides.s1Start || plan.s1Start}
                  onChange={(e) => updateCurrentOverrides({ s1Start: e.target.value })}
                  style={{
                    padding: '0.32rem 0.58rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontWeight: 500,
                    fontSize: '0.79rem',
                  }}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                <CalendarDays size={14} style={{ color: '#0f766e' }} />
                <span>{isAr ? 'انطلاق الأسدوس 2:' : 'Début S2 :'}</span>
                <input
                  type="date"
                  className="ap-num"
                  value={currentOverrides.s2Start || plan.s2Start}
                  onChange={(e) => updateCurrentOverrides({ s2Start: e.target.value })}
                  style={{
                    padding: '0.32rem 0.58rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontWeight: 500,
                    fontSize: '0.79rem',
                  }}
                />
              </label>
              <span className="ap-num" style={{ color: 'var(--text-muted)', fontSize: '0.76rem', fontWeight: 400 }}>
                {isAr
                  ? `• العطل المطبّقة: ${plan.summary.totalHolidaysCount} عطلة (${plan.summary.totalHolidayWeeks} أسابيع كاملة مزاحة تلقائياً)`
                  : `· Vacances actives : ${plan.summary.totalHolidaysCount} périodes (${plan.summary.totalHolidayWeeks} semaines complètes décalées)`}
              </span>
            </div>
          </>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          4 REFINED KPI CARDS
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)',
          gap: '0.75rem',
          marginBottom: '1.15rem',
        }}
      >
        {[
          {
            icon: BookOpen,
            color: '#4338ca',
            bg: 'rgba(67, 56, 202, 0.09)',
            label: isAr ? 'الدروس والغلاف الزمني' : 'Chapitres & Volume',
            value: `${plan.summary.totalLessons} ${isAr ? 'دروس' : 'leçons'}`,
            sub: `${plan.summary.totalHours} ${isAr ? 'ساعة سنوياً' : 'h / an'} (${plan.track.weeklyHours}${isAr ? 'س/أسبوع' : 'h/sem'})`,
          },
          {
            icon: Clock,
            color: '#6d28d9',
            bg: 'rgba(109, 40, 217, 0.09)',
            label: isAr ? 'الأسابيع الفعلية للتدريس' : 'Semaines effectives',
            value: `${plan.summary.totalEffectiveWeeks} ${isAr ? 'أسبوعاً' : 'semaines'}`,
            sub: `S1 : ${plan.semesters.S1.effectiveWeeks} · S2 : ${plan.semesters.S2.effectiveWeeks}`,
          },
          {
            icon: ClipboardCheck,
            color: '#be123c',
            bg: 'rgba(190, 18, 60, 0.08)',
            label: isAr ? 'فروض المراقبة المستمرة' : 'Contrôle Continu',
            value: `${plan.summary.totalExams} ${isAr ? 'فروض محروسة' : 'DS'}`,
            sub: `+ ${plan.summary.totalExams} ${isAr ? 'منزلية' : 'DM'} · ${isAr ? 'المدة:' : 'Durée :'} ${plan.track.examDurationHours}${isAr ? 'س' : 'h'}`,
          },
          {
            icon: Sun,
            color: '#b45309',
            bg: 'rgba(180, 83, 9, 0.09)',
            label: isAr ? 'العطل الرسمية المدمجة' : 'Vacances intégrées',
            value: `${plan.summary.totalHolidaysCount} ${isAr ? 'عطلة' : 'périodes'}`,
            sub: `${plan.summary.totalHolidayDays} ${isAr ? 'يوماً' : 'jours'} · ${plan.summary.totalHolidayWeeks} ${isAr ? 'أسابيع كاملة' : 'sem. pleines'}`,
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              className="ap-kpi-card"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: isMobile ? '0.82rem' : '0.95rem 1.12rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.82rem',
              }}
            >
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: kpi.bg,
                  color: kpi.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={18} strokeWidth={2} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 500, color: 'var(--text-muted)', letterSpacing: '0.01em' }}>
                  {kpi.label}
                </div>
                <div
                  className="ap-num"
                  style={{
                    fontFamily: headingFont,
                    fontSize: '1.08rem',
                    fontWeight: 700,
                    color: 'var(--text-main)',
                    lineHeight: 1.3,
                    letterSpacing: isAr ? '0' : '-0.015em',
                  }}
                >
                  {kpi.value}
                </div>
                <div className="ap-num" style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--text-muted)', marginTop: '1px' }}>
                  {kpi.sub}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          MAIN NAVIGATION TABS
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={
          isMobile
            ? {
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.3rem',
                marginBottom: '1rem',
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '13px',
                padding: '0.32rem',
              }
            : {
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.4rem',
                marginBottom: '1.15rem',
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: '0.4rem',
              }
        }
      >
        {[
          {
            id: 'annual',
            icon: CalendarDays,
            ar: '1. التوزيع السنوي الذكي (بالأسابيع والعطل)',
            fr: '1. Répartition Annuelle (Semaines & Vacances)',
            mobileAr: 'التوزيع',
            mobileFr: 'Répartition',
          },
          {
            id: 'exams',
            icon: ClipboardCheck,
            ar: '2. مخطط الفروض وسلم التنقيط (/20)',
            fr: '2. Plan des Devoirs & Barème (/20)',
            mobileAr: 'الفروض /20',
            mobileFr: 'Devoirs /20',
          },
          {
            id: 'holidays',
            icon: Sun,
            ar: `3. العطل الرسمية لسنة ${academicYear} (${activeHolidays.length})`,
            fr: `3. Vacances Officielles ${academicYear} (${activeHolidays.length})`,
            mobileAr: `العطل (${activeHolidays.length})`,
            mobileFr: `Vacances (${activeHolidays.length})`,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                flex: isMobile ? undefined : '1 1 200px',
                display: 'inline-flex',
                flexDirection: isMobile ? 'column' : 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: isMobile ? '0.22rem' : '0.48rem',
                padding: isMobile ? '0.52rem 0.35rem' : '0.64rem 1rem',
                borderRadius: '10px',
                border: 'none',
                background: active ? 'var(--violet)' : 'transparent',
                color: active ? '#fff' : 'var(--text-muted)',
                fontWeight: 600,
                fontSize: isMobile ? '0.73rem' : '0.83rem',
                cursor: 'pointer',
                transition: 'all 0.16s ease',
              }}
            >
              <Icon size={isMobile ? 16 : 15} />
              <span>{isMobile ? (isAr ? tab.mobileAr : tab.mobileFr) : (isAr ? tab.ar : tab.fr)}</span>
            </button>
          );
        })}
      </div>

      {loadingConfig && (
        <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)', fontWeight: 500, fontSize: '0.86rem' }}>
          {isAr ? 'جاري تحميل إعدادات السنة الدراسية والعطل...' : 'Chargement de la configuration annuelle...'}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 1: ANNUAL PEDAGOGICAL DISTRIBUTION
      ═══════════════════════════════════════════════════════════════════════ */}
      {!loadingConfig && activeTab === 'annual' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '0.72rem 1.05rem',
            }}
          >
            <div style={{ fontSize: '0.83rem', fontWeight: 500, color: 'var(--text-main)' }}>
              <strong style={{ fontWeight: 600 }}>{isAr ? plan.track.nameAr : plan.track.nameFr}</strong>
              <span style={{ color: 'var(--text-muted)', marginInlineStart: '0.5rem', fontSize: '0.79rem' }}>
                {isAr
                  ? '— التواريخ محسوبة آلياً بإزاحة أسابيع العطل الرسمية'
                  : '— Dates décalées automatiquement autour des vacances'}
              </span>
            </div>
            <button
              type="button"
              className="ap-btn-subtle"
              onClick={() => setEditingHours((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.4rem 0.82rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: editingHours ? 'rgba(79, 70, 229, 0.08)' : 'var(--bg-surface)',
                color: editingHours ? 'var(--violet)' : 'var(--text-main)',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Sliders size={13} />
              <span>
                {editingHours
                  ? (isAr ? 'إنهاء تعديل الغلاف الساعي' : 'Terminer édition heures')
                  : (isAr ? 'تخصيص الغلاف الساعي للدروس' : 'Personnaliser les heures')}
              </span>
            </button>
          </div>

          {editingHours && (
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid rgba(79, 70, 229, 0.28)',
                borderRadius: '14px',
                padding: '1rem 1.2rem',
              }}
            >
              <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-main)', marginBottom: '0.75rem' }}>
                {isAr ? 'تعديل عدد الساعات المخصصة لكل درس (يُحفظ لهذا المسلك وهذه السنة):' : 'Modifier le volume horaire par leçon :'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '0.55rem' }}>
                {semestersToShow.flatMap((sem) =>
                  sem.lessons.map((l) => (
                    <div
                      key={l.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        padding: '0.5rem 0.78rem',
                        borderRadius: '10px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-main)' }}>
                        <span style={{ color: 'var(--violet)', fontWeight: 600, marginInlineEnd: '0.4rem' }}>{sem.semester}</span>
                        {isAr ? l.titleAr : l.titleFr}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          className="ap-num"
                          value={l.hours}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            updateCurrentOverrides((cur) => ({
                              ...cur,
                              lessonHours: { ...(cur.lessonHours || {}), [l.id]: val },
                            }));
                          }}
                          style={{
                            width: '58px',
                            padding: '0.28rem 0.45rem',
                            borderRadius: '7px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontWeight: 600,
                            textAlign: 'center',
                          }}
                        />
                        <span style={{ fontSize: '0.77rem', fontWeight: 500, color: 'var(--text-muted)' }}>{isAr ? 'س' : 'h'}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Semester Weekly Progression Tables */}
          {semestersToShow.map((semPlan) => (
            <section
              key={semPlan.semester}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '16px',
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
              }}
            >
              {/* Semester Header Bar */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                  padding: '0.92rem 1.25rem',
                  background: 'var(--bg-surface)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span
                    style={{
                      background: semPlan.semester === 'S1' ? '#312e81' : '#0f766e',
                      color: '#fff',
                      fontWeight: 600,
                      fontSize: '0.74rem',
                      letterSpacing: '0.03em',
                      padding: '0.22rem 0.65rem',
                      borderRadius: '999px',
                    }}
                  >
                    {semPlan.semester}
                  </span>
                  <h2
                    style={{
                      margin: 0,
                      fontFamily: headingFont,
                      fontSize: '1.02rem',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      letterSpacing: isAr ? '0' : '-0.015em',
                    }}
                  >
                    {semPlan.semester === 'S1'
                      ? (isAr ? 'الأسدوس الأول (الدورة الأولى)' : 'Semestre 1 (S1)')
                      : (isAr ? 'الأسدوس الثاني (الدورة الثانية)' : 'Semestre 2 (S2)')}
                  </h2>
                </div>
                <div className="ap-num" style={{ fontSize: '0.78rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                  {formatFullDate(semPlan.startDate, lang)} {isAr ? '←' : '→'} {formatFullDate(semPlan.endDate, lang)}
                  {' · '}
                  {semPlan.effectiveWeeks} {isAr ? 'أسبوعاً فعلياً' : 'sem. effectives'}
                  {' · '}
                  {semPlan.totalHours} {isAr ? 'ساعة' : 'h'}
                </div>
              </div>

              {!isMobile ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: '0.68rem 0.85rem', textAlign: 'center', width: '74px', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '0.02em' }}>
                          {isAr ? 'الأسبوع' : 'Sem.'}
                        </th>
                        <th style={{ padding: '0.68rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '165px', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '0.02em' }}>
                          {isAr ? 'الفترة الزمنية' : 'Période'}
                        </th>
                        <th style={{ padding: '0.68rem 0.85rem', textAlign: isAr ? 'right' : 'left', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '0.02em' }}>
                          {isAr ? 'الدروس المقررة (الغلاف الساعي)' : 'Chapitres / Leçons (Heures)'}
                        </th>
                        <th style={{ padding: '0.68rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '250px', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '0.02em' }}>
                          {isAr ? 'محطات المراقبة المستمرة' : 'Évaluations (DM / DS)'}
                        </th>
                        <th style={{ padding: '0.68rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '190px', fontWeight: 600, fontSize: '0.75rem', color: 'var(--text-muted)', letterSpacing: '0.02em' }}>
                          {isAr ? 'عطل جزئية / ملاحظات' : 'Jours fériés / Notes'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {semPlan.rows.map((row) => {
                        const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);

                        if (row.type === 'holiday') {
                          return (
                            <tr
                              key={row.rowId}
                              style={{
                                background: 'rgba(180, 83, 9, 0.065)',
                                borderBottom: '1px solid rgba(180, 83, 9, 0.18)',
                              }}
                            >
                              <td style={{ padding: '0.68rem', textAlign: 'center', color: '#b45309' }}>
                                <Sun size={15} />
                              </td>
                              <td className="ap-num" style={{ padding: '0.68rem 0.85rem', fontWeight: 600, color: '#92400e', whiteSpace: 'nowrap', fontSize: '0.81rem' }}>
                                {rangeStr}
                              </td>
                              <td colSpan={3} style={{ padding: '0.68rem 0.85rem' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    background: 'rgba(180, 83, 9, 0.14)',
                                    color: '#92400e',
                                    border: '1px solid rgba(180, 83, 9, 0.28)',
                                    fontSize: '0.7rem',
                                    fontWeight: 600,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    marginInlineEnd: '0.55rem',
                                  }}
                                >
                                  {isAr ? 'عطلة مدرسية رسمية' : 'Vacances scolaires'}
                                </span>
                                <span style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '0.84rem' }}>
                                  {row.holidays.map((h) => (isAr ? h.labelAr : h.labelFr)).join(' · ')}
                                </span>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.rowId} className="ap-table-row" style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '0.72rem 0.6rem', textAlign: 'center' }}>
                              <span
                                className="ap-num"
                                style={{
                                  display: 'inline-block',
                                  minWidth: '34px',
                                  padding: '0.2rem 0.48rem',
                                  borderRadius: '7px',
                                  background: 'rgba(79, 70, 229, 0.08)',
                                  color: 'var(--violet)',
                                  fontWeight: 600,
                                  fontSize: '0.76rem',
                                }}
                              >
                                {isAr ? `أ ${row.effectiveWeek}` : `S${row.effectiveWeek}`}
                              </span>
                            </td>
                            <td className="ap-num" style={{ padding: '0.72rem 0.85rem', fontWeight: 500, color: 'var(--text-main)', whiteSpace: 'nowrap', fontSize: '0.81rem' }}>
                              {rangeStr}
                            </td>
                            <td style={{ padding: '0.72rem 0.85rem' }}>
                              {row.lessons.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                                  {row.lessons.map((l) => (
                                    <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                                      <span style={{ fontWeight: 500, color: 'var(--text-main)' }}>
                                        {isAr ? l.titleAr : l.titleFr}
                                      </span>
                                      <span
                                        className="ap-num"
                                        style={{
                                          fontSize: '0.71rem',
                                          fontWeight: 500,
                                          padding: '1px 7px',
                                          borderRadius: '6px',
                                          background: 'var(--bg-surface)',
                                          border: '1px solid var(--border)',
                                          color: 'var(--text-muted)',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {l.hours} {isAr ? 'س' : 'h'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.79rem' }}>
                                  {isAr ? 'دعم وتقويم / مراجعة' : 'Soutien & révision'}
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '0.72rem 0.85rem' }}>
                              {row.events.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                  {row.events.map((ev, eIdx) => {
                                    const styleMap = {
                                      ds_exam: { bg: 'rgba(190, 18, 60, 0.08)', color: '#be123c', border: 'rgba(190, 18, 60, 0.24)' },
                                      ds_correct: { bg: 'rgba(15, 118, 110, 0.08)', color: '#0f766e', border: 'rgba(15, 118, 110, 0.24)' },
                                      dm_give: { bg: 'rgba(67, 56, 202, 0.08)', color: '#4338ca', border: 'rgba(67, 56, 202, 0.22)' },
                                      dm_correct: { bg: 'rgba(109, 40, 217, 0.08)', color: '#6d28d9', border: 'rgba(109, 40, 217, 0.22)' },
                                    }[ev.kind];
                                    return (
                                      <span
                                        key={eIdx}
                                        style={{
                                          fontSize: '0.73rem',
                                          fontWeight: 600,
                                          padding: '0.2rem 0.56rem',
                                          borderRadius: '7px',
                                          background: styleMap.bg,
                                          color: styleMap.color,
                                          border: `1px solid ${styleMap.border}`,
                                        }}
                                      >
                                        {isAr ? ev.labelAr : ev.labelFr}
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', opacity: 0.6 }}>—</span>
                              )}
                            </td>
                            <td style={{ padding: '0.72rem 0.85rem' }}>
                              {row.holidays.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                  {row.holidays.map((h) => (
                                    <span
                                      key={h.id}
                                      style={{
                                        fontSize: '0.72rem',
                                        fontWeight: 500,
                                        padding: '0.18rem 0.5rem',
                                        borderRadius: '6px',
                                        background: 'rgba(180, 83, 9, 0.08)',
                                        color: '#92400e',
                                        border: '1px solid rgba(180, 83, 9, 0.22)',
                                      }}
                                    >
                                      {isAr ? h.labelAr : h.labelFr} ({formatShortDate(h.startDate, lang)})
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', opacity: 0.6 }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', padding: '0.68rem' }}>
                  {(() => {
                    const seenMobileLessons = new Set();
                    return semPlan.rows.map((row) => {
                      const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);
                      if (row.type === 'holiday') {
                        return (
                          <div
                            key={row.rowId}
                            style={{
                              padding: '0.68rem 0.78rem',
                              borderRadius: '11px',
                              background: 'rgba(180, 83, 9, 0.08)',
                              border: '1px solid rgba(180, 83, 9, 0.24)',
                              borderInlineStart: '3.5px solid #d97706',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.26rem' }}>
                              <span style={{ fontSize: '0.69rem', fontWeight: 600, color: '#92400e', background: 'rgba(180, 83, 9, 0.14)', padding: '1.5px 8px', borderRadius: '999px' }}>
                                {isAr ? 'عطلة رسمية' : 'Vacances'}
                              </span>
                              <span className="ap-num" style={{ fontSize: '0.74rem', fontWeight: 600, color: '#92400e' }}>{rangeStr}</span>
                            </div>
                            <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                              {row.holidays.map((h) => (isAr ? h.labelAr : h.labelFr)).join(' · ')}
                            </div>
                          </div>
                        );
                      }

                      const hasDs = row.events.some((e) => e.kind === 'ds_exam');
                      const hasDm = row.events.some((e) => e.kind === 'dm_give');
                      const accentBar = hasDs ? '#be123c' : hasDm ? '#4338ca' : 'rgba(79, 70, 229, 0.35)';

                      return (
                        <div
                          key={row.rowId}
                          style={{
                            padding: '0.72rem 0.78rem',
                            borderRadius: '11px',
                            background: 'var(--bg-surface)',
                            border: '1px solid var(--border)',
                            borderInlineStart: `3.5px solid ${accentBar}`,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                            <span className="ap-num" style={{ fontSize: '0.72rem', fontWeight: 600, padding: '2px 8px', borderRadius: '6px', background: 'rgba(79, 70, 229, 0.08)', color: 'var(--violet)' }}>
                              {isAr ? `الأسبوع ${row.effectiveWeek}` : `Semaine ${row.effectiveWeek}`}
                            </span>
                            <span className="ap-num" style={{ fontSize: '0.74rem', fontWeight: 500, color: 'var(--text-muted)' }}>{rangeStr}</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.26rem', marginBottom: row.events.length || row.holidays.length ? '0.45rem' : 0 }}>
                            {row.lessons.map((l) => {
                              const isFirst = !seenMobileLessons.has(l.id);
                              seenMobileLessons.add(l.id);
                              return (
                                <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', fontSize: '0.82rem' }}>
                                  <span style={{ fontWeight: isFirst ? 600 : 400, color: isFirst ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                    {isFirst ? '● ' : (isAr ? '↵ ' : '↳ ')}{isAr ? l.titleAr : l.titleFr}
                                  </span>
                                  {isFirst ? (
                                    <span className="ap-num" style={{ fontSize: '0.69rem', fontWeight: 600, padding: '1px 6px', borderRadius: '5px', background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-muted)', flexShrink: 0 }}>
                                      {l.hours}{isAr ? 'س' : 'h'}
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontStyle: 'italic', flexShrink: 0 }}>
                                      {isAr ? 'تتمة' : 'suite'}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {row.events.length > 0 && (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem', marginTop: '0.32rem' }}>
                              {row.events.map((ev, eIdx) => {
                                const evTone = {
                                  ds_exam: { bg: 'rgba(190, 18, 60, 0.09)', color: '#be123c' },
                                  ds_correct: { bg: 'rgba(15, 118, 110, 0.09)', color: '#0f766e' },
                                  dm_give: { bg: 'rgba(67, 56, 202, 0.09)', color: '#4338ca' },
                                  dm_correct: { bg: 'rgba(109, 40, 217, 0.09)', color: '#6d28d9' },
                                }[ev.kind];
                                return (
                                  <span
                                    key={eIdx}
                                    style={{
                                      fontSize: '0.7rem',
                                      fontWeight: 600,
                                      padding: '2px 7px',
                                      borderRadius: '6px',
                                      background: evTone.bg,
                                      color: evTone.color,
                                    }}
                                  >
                                    {isAr ? ev.labelAr : ev.labelFr}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {row.holidays.length > 0 && (
                            <div style={{ marginTop: '0.36rem', fontSize: '0.72rem', fontWeight: 500, color: '#92400e' }}>
                              ✦ {row.holidays.map((h) => `${isAr ? h.labelAr : h.labelFr} (${formatShortDate(h.startDate, lang)})`).join(' · ')}
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 2: EXAMS PLAN & OFFICIAL /20 GRADING MATRIX (MEMO 142-08)
      ═══════════════════════════════════════════════════════════════════════ */}
      {!loadingConfig && activeTab === 'exams' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Skill-Level Official Guidelines Card */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: isMobile ? '0.95rem' : '1.15rem 1.4rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <GraduationCap size={18} style={{ color: 'var(--violet)' }} />
              <h3 style={{ margin: 0, fontFamily: headingFont, fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {isAr
                  ? `ضوابط بناء الفروض والمستويات المهارية — ${plan.skillProfile.labelAr}`
                  : `Règles de conception & Niveaux de maîtrise — ${plan.skillProfile.labelFr}`}
              </h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.3fr 1fr', gap: '0.9rem' }}>
              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '0.88rem 1rem',
                }}
              >
                <p style={{ margin: '0 0 0.65rem', fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.55, fontWeight: 400 }}>
                  {isAr ? plan.skillProfile.ruleAr : plan.skillProfile.ruleFr}
                </p>
                <div style={{ display: 'flex', height: '8px', borderRadius: '999px', overflow: 'hidden', marginBottom: '0.6rem', gap: '2px' }}>
                  <div style={{ width: `${plan.skillProfile.n1}%`, background: '#0d9488', borderRadius: '999px' }} />
                  <div style={{ width: `${plan.skillProfile.n2}%`, background: '#4f46e5', borderRadius: '999px' }} />
                  {plan.skillProfile.n3 > 0 && <div style={{ width: `${plan.skillProfile.n3}%`, background: '#be123c', borderRadius: '999px' }} />}
                </div>
                <div className="ap-num" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', fontSize: '0.74rem', fontWeight: 600 }}>
                  <span style={{ color: '#0f766e' }}>
                    ● {isAr ? `المستوى 1 (تطبيق مباشر): ~${plan.skillProfile.n1}%` : `Niveau 1 : ~${plan.skillProfile.n1}%`}
                  </span>
                  <span style={{ color: '#4338ca' }}>
                    ● {isAr ? `المستوى 2 (تطبيق مركب): ~${plan.skillProfile.n2}%` : `Niveau 2 : ~${plan.skillProfile.n2}%`}
                  </span>
                  {plan.skillProfile.n3 > 0 && (
                    <span style={{ color: '#be123c' }}>
                      ● {isAr ? `المستوى 3 (حل مسائل): ~${plan.skillProfile.n3}%` : `Niveau 3 : ~${plan.skillProfile.n3}%`}
                    </span>
                  )}
                </div>
              </div>

              <div
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '0.88rem 1rem',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  justifyContent: 'center',
                  lineHeight: 1.5,
                }}
              >
                <div>
                  <strong style={{ color: 'var(--text-main)', fontWeight: 600 }}>{isAr ? 'الفروض المنزلية: ' : 'Devoirs Maison : '}</strong>
                  {isAr ? MEMO_142_METADATA.homeworkRules.ar : MEMO_142_METADATA.homeworkRules.fr}
                </div>
                <div>
                  <strong style={{ color: 'var(--text-main)', fontWeight: 600 }}>{isAr ? 'تغطية المقرر: ' : 'Couverture : '}</strong>
                  {isAr ? MEMO_142_METADATA.coverageRule.ar : MEMO_142_METADATA.coverageRule.fr}
                </div>
              </div>
            </div>
          </div>

          {/* Semesters Exams Grid */}
          {semestersToShow.map((semPlan) => (
            <section key={semPlan.semester}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.85rem' }}>
                <span
                  style={{
                    background: semPlan.semester === 'S1' ? '#312e81' : '#0f766e',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.74rem',
                    padding: '0.22rem 0.68rem',
                    borderRadius: '999px',
                    letterSpacing: '0.03em',
                  }}
                >
                  {semPlan.semester}
                </span>
                <h2 style={{ margin: 0, fontFamily: headingFont, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {semPlan.semester === 'S1'
                    ? (isAr ? 'مخطط فروض الأسدوس الأول ونقط كل درس (/20)' : 'Plan des Devoirs — Semestre 1 (Barème /20)')
                    : (isAr ? 'مخطط فروض الأسدوس الثاني ونقط كل درس (/20)' : 'Plan des Devoirs — Semestre 2 (Barème /20)')}
                </h2>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(380px, 1fr))',
                  gap: '1rem',
                }}
              >
                {semPlan.exams.map((ex) => {
                  const isEditingThis = editingExamKey === ex.overrideKey;
                  return (
                    <div
                      key={ex.overrideKey}
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        borderRadius: '16px',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.03)',
                      }}
                    >
                      {/* Card Top */}
                      <div
                        style={{
                          padding: '0.85rem 1.08rem',
                          background: 'var(--bg-surface)',
                          borderBottom: '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.6rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                          <span
                            style={{
                              background: '#1e293b',
                              color: '#fff',
                              fontWeight: 600,
                              fontSize: '0.8rem',
                              padding: '0.26rem 0.72rem',
                              borderRadius: '8px',
                            }}
                          >
                            {isAr ? `الفرض المحروس ${ex.num}` : `DS n°${ex.num}`}
                          </span>
                          <span className="ap-num" style={{ fontSize: '0.77rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                            {ex.durationHours} {isAr ? 'ساعات' : 'h'} · 20/20
                          </span>
                        </div>

                        {!isEditingThis ? (
                          <button
                            type="button"
                            className="ap-btn-subtle"
                            onClick={() => startEditExamWeights(ex)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.32rem',
                              padding: '0.32rem 0.65rem',
                              borderRadius: '8px',
                              border: '1px solid var(--border)',
                              background: 'var(--bg-card)',
                              color: 'var(--text-main)',
                              fontSize: '0.74rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                            }}
                          >
                            <Edit3 size={12} />
                            <span>{isAr ? 'تعديل النقط' : 'Ajuster %'}</span>
                          </button>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.3rem' }}>
                            <button
                              type="button"
                              onClick={() => applyExamWeights(ex)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                padding: '0.3rem 0.62rem',
                                borderRadius: '7px',
                                border: 'none',
                                background: '#0f766e',
                                color: '#fff',
                                fontSize: '0.74rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              <Check size={13} />
                              <span>{isAr ? 'تطبيق' : 'OK'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingExamKey(null)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '0.3rem 0.45rem',
                                borderRadius: '7px',
                                border: '1px solid var(--border)',
                                background: 'var(--bg-card)',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                              }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Dates Schedule Grid */}
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: '0.5rem',
                          padding: '0.78rem 1.08rem',
                          borderBottom: '1px dashed var(--border)',
                          fontSize: '0.75rem',
                        }}
                      >
                        <div style={{ background: 'rgba(67, 56, 202, 0.06)', borderRadius: '9px', padding: '0.46rem 0.65rem' }}>
                          <div style={{ fontWeight: 600, color: '#4338ca' }}>{isAr ? 'الفرض المنزلي (تسليم ← تصحيح)' : 'Devoir Maison (Remise → Corr.)'}</div>
                          <div className="ap-num" style={{ color: 'var(--text-main)', fontWeight: 500, marginTop: '2px' }}>
                            {ex.dmGiveRow ? formatWeekRange(ex.dmGiveRow.startDate, ex.dmGiveRow.endDate, lang) : `W${ex.dmGiveWeek}`}
                            {isAr ? ' ← ' : ' → '}
                            {ex.dmCorrectRow ? formatWeekRange(ex.dmCorrectRow.startDate, ex.dmCorrectRow.endDate, lang) : `W${ex.dmCorrectWeek}`}
                          </div>
                        </div>
                        <div style={{ background: 'rgba(190, 18, 60, 0.06)', borderRadius: '9px', padding: '0.46rem 0.65rem' }}>
                          <div style={{ fontWeight: 600, color: '#be123c' }}>{isAr ? 'الفرض المحروس (إنجاز ← تصحيح)' : 'Devoir Surveillé (Pass. → Corr.)'}</div>
                          <div className="ap-num" style={{ color: 'var(--text-main)', fontWeight: 500, marginTop: '2px' }}>
                            {ex.dsRow ? formatWeekRange(ex.dsRow.startDate, ex.dsRow.endDate, lang) : `W${ex.dsWeek}`}
                            {isAr ? ' ← ' : ' → '}
                            {ex.dsCorrectRow ? formatWeekRange(ex.dsCorrectRow.startDate, ex.dsCorrectRow.endDate, lang) : `W${ex.dsCorrectWeek}`}
                          </div>
                        </div>
                      </div>

                      {/* Lesson Weights & /20 Points */}
                      <div style={{ padding: '0.88rem 1.08rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                        {ex.breakdown.items.map((item, cIdx) => (
                          <div key={cIdx} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <span style={{ fontWeight: 500, fontSize: '0.83rem', color: 'var(--text-main)' }}>
                                {isAr ? item.titleAr : item.titleFr}
                              </span>
                              <div className="ap-num" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                                {isEditingThis ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={draftExamWeights[cIdx] ?? item.appliedPercent}
                                      onChange={(e) => {
                                        const next = [...draftExamWeights];
                                        next[cIdx] = Number(e.target.value);
                                        setDraftExamWeights(next);
                                      }}
                                      style={{
                                        width: '54px',
                                        padding: '0.2rem 0.35rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--violet)',
                                        background: 'var(--bg-surface)',
                                        color: 'var(--text-main)',
                                        fontWeight: 600,
                                        textAlign: 'center',
                                      }}
                                    />
                                    <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>%</span>
                                  </div>
                                ) : (
                                  <>
                                    <span style={{ fontSize: '0.76rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                                      {item.normalizedPercent}%
                                    </span>
                                    <span
                                      style={{
                                        fontSize: '0.78rem',
                                        fontWeight: 600,
                                        padding: '0.16rem 0.54rem',
                                        borderRadius: '7px',
                                        background: 'rgba(67, 56, 202, 0.09)',
                                        color: '#4338ca',
                                        border: '1px solid rgba(67, 56, 202, 0.22)',
                                        minWidth: '56px',
                                        textAlign: 'center',
                                      }}
                                    >
                                      {formatPointsValue(item.points, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div style={{ height: '6px', borderRadius: '999px', background: 'var(--bg-surface)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.min(100, item.normalizedPercent)}%`,
                                  height: '100%',
                                  borderRadius: '999px',
                                  background: 'linear-gradient(90deg, #4338ca, #6366f1)',
                                }}
                              />
                            </div>
                          </div>
                        ))}

                        {ex.breakdown.hasMemoTypo && (ex.memoTypoNoteAr || ex.memoTypoNoteFr) && (
                          <div
                            style={{
                              marginTop: '0.25rem',
                              padding: '0.5rem 0.65rem',
                              borderRadius: '9px',
                              background: 'rgba(180, 83, 9, 0.07)',
                              border: '1px solid rgba(180, 83, 9, 0.22)',
                              fontSize: '0.73rem',
                              color: '#92400e',
                              display: 'flex',
                              gap: '0.4rem',
                              alignItems: 'flex-start',
                              lineHeight: 1.45,
                            }}
                          >
                            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                            <span>{isAr ? ex.memoTypoNoteAr : ex.memoTypoNoteFr}</span>
                          </div>
                        )}
                      </div>

                      {/* Card Footer */}
                      <div
                        style={{
                          padding: '0.72rem 1.08rem',
                          borderTop: '1px solid var(--border)',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                        }}
                      >
                        <span className="ap-num" style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                          {isAr ? `المجموع: ${ex.breakdown.totalPoints} / 20` : `Total : ${ex.breakdown.totalPoints} / 20`}
                        </span>
                        <button
                          type="button"
                          className="ap-btn-primary"
                          onClick={() => handleLaunchAiExam(ex)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.42rem 0.84rem',
                            borderRadius: '9px',
                            border: 'none',
                            background: 'linear-gradient(135deg, #4338ca 0%, #6366f1 100%)',
                            color: '#fff',
                            fontSize: '0.76rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          <Sparkles size={13} />
                          <span>{isAr ? 'إنشاء فرض مطابق عبر مولد IA' : 'Générer ce DS avec l’IA'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 3: OFFICIAL MOROCCAN HOLIDAYS MANAGER
      ═══════════════════════════════════════════════════════════════════════ */}
      {!loadingConfig && activeTab === 'holidays' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: isMobile ? '0.95rem' : '1.25rem 1.45rem',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.7rem', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ margin: 0, fontFamily: headingFont, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {isAr ? `لائحة العطل الرسمية للسنة الدراسية ${academicYear}` : `Vacances scolaires officielles — ${academicYear}`}
                </h2>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                  {isAr
                    ? 'أي تعديل على تواريخ العطل البينية أو الدينية يعيد حساب التوزيع السنوي ومواعيد الفروض تلقائياً.'
                    : 'Toute modification des dates recalcule instantanément la répartition annuelle et le calendrier des devoirs.'}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="ap-btn-subtle"
                  onClick={handleRestoreOfficialHolidays}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem 0.85rem',
                    borderRadius: '9px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={13} />
                  <span>{isAr ? 'استعادة العطل الرسمية' : 'Restaurer officielles'}</span>
                </button>
                <button
                  type="button"
                  className="ap-btn-primary"
                  onClick={() => handlePersistAll()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem 0.92rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#0f766e',
                    color: '#fff',
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Save size={13} />
                  <span>{isAr ? 'حفظ ومزامنة مع دفتر النصوص' : 'Enregistrer & Synchroniser'}</span>
                </button>
              </div>
            </div>

            {/* Add New Holiday Bar (Collapsible on Mobile) */}
            {isMobile && (
              <button
                type="button"
                onClick={() => setMobileAddHolOpen((v) => !v)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem',
                  marginBottom: '0.75rem',
                  borderRadius: '10px',
                  border: '1px dashed var(--violet)',
                  background: 'rgba(79, 70, 229, 0.06)',
                  color: 'var(--violet)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Plus size={14} />
                <span>{isAr ? 'إضافة عطلة مخصصة' : 'Ajouter une vacance'}</span>
              </button>
            )}

            {(!isMobile || mobileAddHolOpen) && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1.2fr 1fr 1fr 1fr auto',
                  gap: '0.5rem',
                  padding: '0.8rem',
                  borderRadius: '12px',
                  background: 'var(--bg-surface)',
                  border: '1px dashed var(--border)',
                  marginBottom: '1rem',
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  placeholder={isAr ? 'اسم العطلة بالعربية...' : 'Nom en arabe (optionnel)...'}
                  value={newHoliday.labelAr}
                  onChange={(e) => setNewHoliday((p) => ({ ...p, labelAr: e.target.value }))}
                  style={{
                    padding: '0.44rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.8rem',
                  }}
                />
                <input
                  type="text"
                  placeholder={isAr ? 'الاسم بالفرنسية (اختياري)...' : 'Intitulé en français...'}
                  value={newHoliday.labelFr}
                  onChange={(e) => setNewHoliday((p) => ({ ...p, labelFr: e.target.value }))}
                  style={{
                    padding: '0.44rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.8rem',
                  }}
                />
                <select
                  value={newHoliday.category}
                  onChange={(e) => setNewHoliday((p) => ({ ...p, category: e.target.value }))}
                  style={{
                    padding: '0.44rem 0.55rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.79rem',
                    fontWeight: 500,
                  }}
                >
                  {Object.entries(HOLIDAY_CATEGORY_META).map(([key, meta]) => (
                    <option key={key} value={key}>{isAr ? meta.ar : meta.fr}</option>
                  ))}
                </select>
                <div style={isMobile ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' } : { display: 'contents' }}>
                  <input
                    type="date"
                    className="ap-num"
                    value={newHoliday.startDate}
                    onChange={(e) => setNewHoliday((p) => ({ ...p, startDate: e.target.value, endDate: p.endDate || e.target.value }))}
                    style={{
                      padding: '0.42rem 0.55rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-main)',
                      fontSize: '0.79rem',
                    }}
                  />
                  <input
                    type="date"
                    className="ap-num"
                    value={newHoliday.endDate}
                    onChange={(e) => setNewHoliday((p) => ({ ...p, endDate: e.target.value }))}
                    style={{
                      padding: '0.42rem 0.55rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-card)',
                      color: 'var(--text-main)',
                      fontSize: '0.79rem',
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="ap-btn-primary"
                  onClick={handleAddHoliday}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    padding: '0.46rem 0.85rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'var(--violet)',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.79rem',
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={14} />
                  <span>{isAr ? 'إضافة' : 'Ajouter'}</span>
                </button>
              </div>
            )}

            {/* Holidays List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {activeHolidays.map((h) => {
                const cat = HOLIDAY_CATEGORY_META[h.category] || HOLIDAY_CATEGORY_META.national;
                const sDate = new Date(`${h.startDate}T00:00:00Z`);
                const eDate = new Date(`${h.endDate}T00:00:00Z`);
                const days = Math.max(1, Math.round((eDate - sDate) / 86400000) + 1);

                if (isMobile) {
                  return (
                    <div
                      key={h.id}
                      style={{
                        padding: '0.65rem 0.78rem',
                        borderRadius: '11px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.48rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.45rem' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.83rem', color: 'var(--text-main)', lineHeight: 1.3 }}>
                            {isAr ? h.labelAr : h.labelFr}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.24rem' }}>
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: 600,
                                padding: '1px 7px',
                                borderRadius: '999px',
                                background: cat.bg,
                                color: cat.color,
                                border: `1px solid ${cat.border}`,
                              }}
                            >
                              {isAr ? cat.ar : cat.fr}
                            </span>
                            <span className="ap-num" style={{ fontSize: '0.71rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                              {days} {isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : 'j'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(h.id)}
                          title={isAr ? 'حذف' : 'Supprimer'}
                          style={{
                            border: 'none',
                            background: 'rgba(190, 18, 60, 0.08)',
                            color: '#be123c',
                            borderRadius: '8px',
                            width: '30px',
                            height: '30px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                        <input
                          type="date"
                          className="ap-num"
                          value={h.startDate}
                          onChange={(e) => handleUpdateHolidayField(h.id, 'startDate', e.target.value)}
                          style={{
                            padding: '0.32rem 0.45rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontSize: '0.75rem',
                            fontWeight: 500,
                          }}
                        />
                        <input
                          type="date"
                          className="ap-num"
                          value={h.endDate}
                          onChange={(e) => handleUpdateHolidayField(h.id, 'endDate', e.target.value)}
                          style={{
                            padding: '0.32rem 0.45rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontSize: '0.75rem',
                            fontWeight: 500,
                          }}
                        />
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={h.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.6fr 128px 145px 145px 72px 38px',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.62rem 0.85rem',
                      borderRadius: '11px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                        {isAr ? h.labelAr : h.labelFr}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                        {isAr ? h.labelFr : h.labelAr}
                      </div>
                    </div>
                    <div>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '0.71rem',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: cat.bg,
                          color: cat.color,
                          border: `1px solid ${cat.border}`,
                        }}
                      >
                        {isAr ? cat.ar : cat.fr}
                      </span>
                    </div>
                    <input
                      type="date"
                      className="ap-num"
                      value={h.startDate}
                      onChange={(e) => handleUpdateHolidayField(h.id, 'startDate', e.target.value)}
                      style={{
                        padding: '0.34rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '0.77rem',
                        fontWeight: 500,
                      }}
                    />
                    <input
                      type="date"
                      className="ap-num"
                      value={h.endDate}
                      onChange={(e) => handleUpdateHolidayField(h.id, 'endDate', e.target.value)}
                      style={{
                        padding: '0.34rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '0.77rem',
                        fontWeight: 500,
                      }}
                    />
                    <div className="ap-num" style={{ textAlign: 'center', fontWeight: 600, fontSize: '0.77rem', color: 'var(--text-main)' }}>
                      {days} {isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : 'j'}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(h.id)}
                      title={isAr ? 'حذف' : 'Supprimer'}
                      style={{
                        border: 'none',
                        background: 'rgba(190, 18, 60, 0.08)',
                        color: '#be123c',
                        borderRadius: '8px',
                        width: '32px',
                        height: '32px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ProfessorDossierModal
        isOpen={dossierModalOpen}
        onClose={() => setDossierModalOpen(false)}
        academicYear={academicYear}
        defaultLang={lang}
        activeHolidays={activeHolidays}
        planningOverrides={allPlanningOverrides}
      />
    </div>
  );
}
