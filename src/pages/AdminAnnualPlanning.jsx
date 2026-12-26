// src/pages/AdminAnnualPlanning.jsx
// Interactive Pedagogical Studio for Annual Distribution (التوزيع السنوي)
// and Continuous Assessment / Exam Grading Plan (مخطط الفروض — المذكرة 142-08)

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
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
  inter_trimester: { ar: 'عطلة بينية', fr: 'Inter-trimestrielle', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706', border: 'rgba(245, 158, 11, 0.35)' },
  mid_year: { ar: 'منتصف السنة', fr: 'Mi-année', bg: 'rgba(59, 130, 246, 0.14)', color: '#2563eb', border: 'rgba(59, 130, 246, 0.35)' },
  national: { ar: 'عيد وطني', fr: 'Fête nationale', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669', border: 'rgba(16, 185, 129, 0.35)' },
  religious: { ar: 'عيد ديني', fr: 'Fête religieuse', bg: 'rgba(139, 92, 246, 0.14)', color: '#7c3aed', border: 'rgba(139, 92, 246, 0.35)' },
};

export default function AdminAnnualPlanning() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  // ── Core View Controls ──
  const [lang, setLang] = useState('ar');
  const [activeTab, setActiveTab] = useState('annual'); // 'annual' | 'exams' | 'holidays'
  const [cycleFilter, setCycleFilter] = useState('all'); // 'all' | 'tc' | '1bac' | '2bac'
  const [trackId, setTrackId] = useState('2bac_pc_svt');
  const [academicYear, setAcademicYear] = useState(() => getDefaultAcademicYear());
  const [semesterFilter, setSemesterFilter] = useState('all'); // 'all' | 'S1' | 'S2'
  const [printOrientation, setPrintOrientation] = useState('portrait');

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
      // Also sync active year's holidays to school_holidays so Logbook stays aligned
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
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        maxWidth: '1320px',
        margin: '0 auto',
        padding: isMobile ? '0.9rem 0.75rem 4rem' : '1.5rem 1.75rem 3.5rem',
        fontFamily: isAr ? "'Cairo', var(--font-sans, sans-serif)" : 'inherit',
      }}
    >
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
            gap: '0.6rem',
            padding: '0.75rem 1.25rem',
            borderRadius: '999px',
            background: toast.tone === 'error' ? '#dc2626' : '#059669',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.88rem',
            boxShadow: '0 12px 32px rgba(0,0,0,0.28)',
          }}
        >
          {toast.tone === 'error' ? <AlertTriangle size={17} /> : <CheckCircle2 size={17} />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          HERO HEADER + PRINT SUITE
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '18px',
          padding: isMobile ? '1.1rem' : '1.4rem 1.6rem',
          marginBottom: '1.15rem',
          boxShadow: 'var(--shadow-sm)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  padding: '0.24rem 0.7rem',
                  borderRadius: '999px',
                  background: 'var(--violet-soft)',
                  color: 'var(--violet)',
                  border: '1px solid rgba(99, 102, 241, 0.25)',
                }}
              >
                <Award size={13} />
                {isAr
                  ? `المذكرة الوزارية ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateAr})`
                  : `Note Ministérielle ${MEMO_142_METADATA.number} (${MEMO_142_METADATA.dateFr})`}
              </span>
              <span
                style={{
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  padding: '0.22rem 0.65rem',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.12)',
                  color: '#059669',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                }}
              >
                {isAr ? '12 مسلكاً رسمياً • متزامن مع العطل' : '12 filières officielles • Vacances dynamiques'}
              </span>
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: isMobile ? '1.35rem' : '1.7rem',
                fontWeight: 800,
                color: 'var(--text-main)',
                lineHeight: 1.25,
              }}
            >
              {isAr ? 'التوزيع السنوي ومخطط الفروض والمراقبة المستمرة' : 'Répartition Annuelle & Plan des Devoirs (Note 142-08)'}
            </h1>
            <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              {isAr
                ? 'برمجة ذكية للأسابيع الفعلية حسب العطل الرسمية لكل سنة دراسية، مع توزيع نقط كل درس (/20) ونسخ رسمية جاهزة للطباعة.'
                : 'Planification intelligente des semaines effectives autour des vacances officielles, barème sur /20 par chapitre et impression PDF officielle.'}
            </p>
          </div>

          {/* Language + Orientation + Save Controls */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
            {/* Language Switcher */}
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
                  padding: '0.38rem 0.72rem',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: isAr ? 'var(--violet)' : 'transparent',
                  color: isAr ? '#fff' : 'var(--text-muted)',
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
                  padding: '0.38rem 0.72rem',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: !isAr ? 'var(--violet)' : 'transparent',
                  color: !isAr ? '#fff' : 'var(--text-muted)',
                }}
              >
                Français BIOF
              </button>
            </div>

            {/* Orientation Switcher */}
            <button
              type="button"
              onClick={() => setPrintOrientation((p) => (p === 'portrait' ? 'landscape' : 'portrait'))}
              title={isAr ? 'تبديل اتجاه ورقة الطباعة' : 'Changer l’orientation A4'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.48rem 0.8rem',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <FileText size={15} />
              {printOrientation === 'portrait'
                ? (isAr ? 'A4 عمودي' : 'A4 Portrait')
                : (isAr ? 'A4 أفقي' : 'A4 Paysage')}
            </button>

            <button
              type="button"
              onClick={() => handlePersistAll()}
              disabled={saving}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 0.95rem',
                borderRadius: '10px',
                border: 'none',
                background: '#059669',
                color: '#fff',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor: saving ? 'wait' : 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              <Save size={15} />
              {saving ? (isAr ? 'جاري الحفظ...' : 'Sauvegarde...') : (isAr ? 'حفظ التعديلات' : 'Enregistrer')}
            </button>
          </div>
        </div>

        {/* ── Quick Official Print Bar ── */}
        <div
          style={{
            marginTop: '1rem',
            paddingTop: '0.9rem',
            borderTop: '1px dashed var(--border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-muted)' }}>
            <Printer size={15} style={{ color: 'var(--violet)' }} />
            <span>{isAr ? 'طباعة رسمية فورية (PDF A4 بترويسة وزارية):' : 'Impression PDF officielle A4 (En-tête ministériel) :'}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => handlePrint('annual')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.48rem 0.9rem',
                borderRadius: '10px',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                background: 'rgba(59, 130, 246, 0.1)',
                color: '#2563eb',
                fontSize: '0.81rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <CalendarDays size={15} />
              {isAr ? 'طباعة التوزيع السنوي' : 'Imprimer Répartition'}
            </button>
            <button
              type="button"
              onClick={() => handlePrint('exams')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.48rem 0.9rem',
                borderRadius: '10px',
                border: '1px solid rgba(239, 68, 68, 0.32)',
                background: 'rgba(239, 68, 68, 0.09)',
                color: '#dc2626',
                fontSize: '0.81rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <ClipboardCheck size={15} />
              {isAr ? 'طباعة مخطط الفروض (/20)' : 'Imprimer Plan Devoirs (/20)'}
            </button>
            <button
              type="button"
              onClick={() => handlePrint('full')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.48rem 1rem',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #0f2d52 0%, #2563eb 100%)',
                color: '#fff',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
              }}
            >
              <Printer size={15} />
              {isAr ? 'طباعة الملف الشامل (التوزيع + الفروض + العطل)' : 'Dossier Complet (Répartition + Devoirs + Vacances)'}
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
          padding: isMobile ? '0.9rem' : '1.1rem 1.35rem',
          marginBottom: '1.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        {/* Row 1: Cycle Filter + Year + Semester + Dates */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr' : 'auto 1fr auto auto auto',
            alignItems: 'center',
            gap: '0.7rem',
          }}
        >
          {/* Cycle Filter Pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
            <button
              type="button"
              onClick={() => setCycleFilter('all')}
              style={{
                padding: '0.38rem 0.72rem',
                borderRadius: '999px',
                border: '1px solid var(--border)',
                background: cycleFilter === 'all' ? 'var(--violet)' : 'var(--bg-surface)',
                color: cycleFilter === 'all' ? '#fff' : 'var(--text-main)',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {isAr ? 'الكل (12)' : 'Tous (12)'}
            </button>
            {CYCLE_GROUPS.map((cg) => (
              <button
                key={cg.id}
                type="button"
                onClick={() => {
                  setCycleFilter(cg.id);
                  const first = MEMO_142_TRACKS.find((t) => t.cycle === cg.id);
                  if (first && plan.track.cycle !== cg.id) setTrackId(first.id);
                }}
                style={{
                  padding: '0.38rem 0.72rem',
                  borderRadius: '999px',
                  border: '1px solid var(--border)',
                  background: cycleFilter === cg.id ? 'var(--violet)' : 'var(--bg-surface)',
                  color: cycleFilter === cg.id ? '#fff' : 'var(--text-main)',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {isAr ? cg.shortAr : cg.shortFr}
              </button>
            ))}
          </div>

          <div />

          {/* Academic Year Select */}
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            <span>{isAr ? 'السنة الدراسية:' : 'Année :'}</span>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              style={{
                padding: '0.42rem 0.7rem',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontWeight: 800,
                fontSize: '0.82rem',
              }}
            >
              {AVAILABLE_ACADEMIC_YEARS.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </label>

          {/* Semester Filter */}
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
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSemesterFilter(opt.id)}
                style={{
                  border: 'none',
                  borderRadius: '7px',
                  padding: '0.34rem 0.68rem',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: semesterFilter === opt.id ? 'var(--violet)' : 'transparent',
                  color: semesterFilter === opt.id ? '#fff' : 'var(--text-muted)',
                }}
              >
                {isAr ? opt.ar : opt.fr}
              </button>
            ))}
          </div>

          {hasCustomTrackChanges && (
            <button
              type="button"
              onClick={handleResetTrackOverrides}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.42rem 0.72rem',
                borderRadius: '9px',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                background: 'rgba(245, 158, 11, 0.1)',
                color: '#d97706',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} />
              {isAr ? 'استعادة 142-08' : 'Réinitialiser'}
            </button>
          )}
        </div>

        {/* Row 2: All 12 Official Tracks Selector */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? 'repeat(auto-fill, minmax(150px, 1fr))' : 'repeat(auto-fill, minmax(195px, 1fr))',
            gap: '0.5rem',
          }}
        >
          {visibleTracks.map((t) => {
            const active = t.id === trackId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTrackId(t.id);
                  setEditingExamKey(null);
                }}
                style={{
                  textAlign: isAr ? 'right' : 'left',
                  padding: '0.62rem 0.78rem',
                  borderRadius: '11px',
                  border: active ? '2px solid var(--violet)' : '1px solid var(--border)',
                  background: active ? 'var(--violet-soft)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem' }}>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '5px',
                      background: active ? 'var(--violet)' : 'var(--bg-card)',
                      color: active ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {t.code}
                  </span>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t.weeklyHours}{isAr ? 'س' : 'h'} • {t.examsPerSemester * 2} {isAr ? 'فروض' : 'DS'}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: active ? 'var(--violet)' : 'var(--text-main)',
                    lineHeight: 1.3,
                  }}
                >
                  {isAr ? t.shortAr : t.shortFr}
                </div>
              </button>
            );
          })}
        </div>

        {/* Row 3: Semester Start Date Fine-Tuning */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '1rem',
            paddingTop: '0.6rem',
            borderTop: '1px solid var(--border)',
            fontSize: '0.8rem',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-muted)', fontWeight: 700 }}>
            <CalendarDays size={14} style={{ color: 'var(--violet)' }} />
            <span>{isAr ? 'انطلاق الأسدوس 1:' : 'Début S1 :'}</span>
            <input
              type="date"
              value={currentOverrides.s1Start || plan.s1Start}
              onChange={(e) => updateCurrentOverrides({ s1Start: e.target.value })}
              style={{
                padding: '0.32rem 0.55rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontWeight: 700,
                fontSize: '0.8rem',
              }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-muted)', fontWeight: 700 }}>
            <CalendarDays size={14} style={{ color: '#059669' }} />
            <span>{isAr ? 'انطلاق الأسدوس 2:' : 'Début S2 :'}</span>
            <input
              type="date"
              value={currentOverrides.s2Start || plan.s2Start}
              onChange={(e) => updateCurrentOverrides({ s2Start: e.target.value })}
              style={{
                padding: '0.32rem 0.55rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontWeight: 700,
                fontSize: '0.8rem',
              }}
            />
          </label>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
            {isAr
              ? `• العطل المطبّقة: ${plan.summary.totalHolidaysCount} عطلة (${plan.summary.totalHolidayWeeks} أسابيع كاملة مزاحة تلقائياً)`
              : `• Vacances actives : ${plan.summary.totalHolidaysCount} périodes (${plan.summary.totalHolidayWeeks} semaines complètes décalées)`}
          </span>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          4 KPI SUMMARY CARDS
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
            color: '#2563eb',
            bg: 'rgba(37, 99, 235, 0.12)',
            label: isAr ? 'الدروس والغلاف الزمني' : 'Chapitres & Volume',
            value: `${plan.summary.totalLessons} ${isAr ? 'دروس' : 'leçons'}`,
            sub: `${plan.summary.totalHours} ${isAr ? 'ساعة سنوياً' : 'h / an'} (${plan.track.weeklyHours}${isAr ? 'س/أسبوع' : 'h/sem'})`,
          },
          {
            icon: Clock,
            color: '#7c3aed',
            bg: 'rgba(124, 58, 237, 0.12)',
            label: isAr ? 'الأسابيع الفعلية للتدريس' : 'Semaines effectives',
            value: `${plan.summary.totalEffectiveWeeks} ${isAr ? 'أسبوعاً' : 'semaines'}`,
            sub: `${isAr ? 'S1:' : 'S1 :'} ${plan.semesters.S1.effectiveWeeks} • ${isAr ? 'S2:' : 'S2 :'} ${plan.semesters.S2.effectiveWeeks}`,
          },
          {
            icon: ClipboardCheck,
            color: '#dc2626',
            bg: 'rgba(220, 38, 38, 0.12)',
            label: isAr ? 'فروض المراقبة المستمرة' : 'Contrôle Continu',
            value: `${plan.summary.totalExams} ${isAr ? 'فروض محروسة' : 'DS'}`,
            sub: `+ ${plan.summary.totalExams} ${isAr ? 'منزلية' : 'DM'} • ${isAr ? 'المدة:' : 'Durée :'} ${plan.track.examDurationHours}${isAr ? 'س' : 'h'}`,
          },
          {
            icon: Sun,
            color: '#d97706',
            bg: 'rgba(217, 119, 6, 0.12)',
            label: isAr ? 'العطل الرسمية المدمجة' : 'Vacances intégrées',
            value: `${plan.summary.totalHolidaysCount} ${isAr ? 'عطلة' : 'périodes'}`,
            sub: `${plan.summary.totalHolidayDays} ${isAr ? 'يوماً' : 'jours'} • ${plan.summary.totalHolidayWeeks} ${isAr ? 'أسابيع كاملة' : 'sem. pleines'}`,
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                padding: isMobile ? '0.8rem' : '0.95rem 1.1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.8rem',
              }}
            >
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '11px',
                  background: kpi.bg,
                  color: kpi.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={20} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>{kpi.label}</div>
                <div style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.25 }}>{kpi.value}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>{kpi.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          MAIN NAVIGATION TABS
      ═══════════════════════════════════════════════════════════════════════ */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginBottom: '1.1rem',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '14px',
          padding: '0.45rem',
        }}
      >
        {[
          {
            id: 'annual',
            icon: CalendarDays,
            ar: '1. التوزيع السنوي الذكي (بالأسابيع والعطل)',
            fr: '1. Répartition Annuelle (Semaines & Vacances)',
          },
          {
            id: 'exams',
            icon: ClipboardCheck,
            ar: '2. مخطط الفروض وسلم التنقيط (/20)',
            fr: '2. Plan des Devoirs & Barème (/20)',
          },
          {
            id: 'holidays',
            icon: Sun,
            ar: `3. العطل الرسمية لسنة ${academicYear} (${activeHolidays.length})`,
            fr: `3. Vacances Officielles ${academicYear} (${activeHolidays.length})`,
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
                flex: '1 1 200px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.68rem 1rem',
                borderRadius: '10px',
                border: 'none',
                background: active ? 'var(--violet)' : 'transparent',
                color: active ? '#fff' : 'var(--text-muted)',
                fontWeight: 800,
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={16} />
              <span>{isAr ? tab.ar : tab.fr}</span>
            </button>
          );
        })}
      </div>

      {loadingConfig && (
        <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)', fontWeight: 700 }}>
          {isAr ? 'جاري تحميل إعدادات السنة الدراسية والعطل...' : 'Chargement de la configuration annuelle...'}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 1: ANNUAL PEDAGOGICAL DISTRIBUTION
      ═══════════════════════════════════════════════════════════════════════ */}
      {!loadingConfig && activeTab === 'annual' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Quick Lesson Hours Edit Toggle */}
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
              padding: '0.7rem 1rem',
            }}
          >
            <div style={{ fontSize: '0.83rem', fontWeight: 700, color: 'var(--text-main)' }}>
              {isAr
                ? `المسلك المختار: ${plan.track.nameAr} — التواريخ محسوبة آلياً بإزاحة أسابيع العطل الرسمية`
                : `Filière : ${plan.track.nameFr} — Dates décalées automatiquement autour des vacances`}
            </div>
            <button
              type="button"
              onClick={() => setEditingHours((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.4rem 0.8rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: editingHours ? 'var(--violet-soft)' : 'var(--bg-surface)',
                color: editingHours ? 'var(--violet)' : 'var(--text-main)',
                fontSize: '0.79rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              <Sliders size={14} />
              {editingHours
                ? (isAr ? 'إنهاء تعديل الغلاف الساعي' : 'Terminer édition heures')
                : (isAr ? 'تخصيص الغلاف الساعي للدروس' : 'Personnaliser les heures')}
            </button>
          </div>

          {editingHours && (
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid rgba(99, 102, 241, 0.35)',
                borderRadius: '14px',
                padding: '1rem 1.2rem',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--text-main)', marginBottom: '0.75rem' }}>
                {isAr ? 'تعديل عدد الساعات المخصصة لكل درس (يُحفظ لهذا المسلك وهذه السنة):' : 'Modifier le volume horaire par leçon :'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '0.6rem' }}>
                {semestersToShow.flatMap((sem) =>
                  sem.lessons.map((l) => (
                    <div
                      key={l.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '10px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        <span style={{ color: 'var(--violet)', marginInlineEnd: '0.4rem' }}>{sem.semester}</span>
                        {isAr ? l.titleAr : l.titleFr}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        <input
                          type="number"
                          min={1}
                          max={40}
                          value={l.hours}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            updateCurrentOverrides((cur) => ({
                              ...cur,
                              lessonHours: { ...(cur.lessonHours || {}), [l.id]: val },
                            }));
                          }}
                          style={{
                            width: '60px',
                            padding: '0.3rem 0.45rem',
                            borderRadius: '7px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontWeight: 800,
                            textAlign: 'center',
                          }}
                        />
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>{isAr ? 'س' : 'h'}</span>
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
                  padding: '0.9rem 1.2rem',
                  background: 'var(--bg-surface)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span
                    style={{
                      background: semPlan.semester === 'S1' ? '#2563eb' : '#059669',
                      color: '#fff',
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      padding: '0.24rem 0.65rem',
                      borderRadius: '999px',
                    }}
                  >
                    {semPlan.semester}
                  </span>
                  <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    {semPlan.semester === 'S1'
                      ? (isAr ? 'الأسدوس الأول (الدورة الأولى)' : 'Semestre 1 (S1)')
                      : (isAr ? 'الأسدوس الثاني (الدورة الثانية)' : 'Semestre 2 (S2)')}
                  </h2>
                </div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {formatFullDate(semPlan.startDate, lang)} ← {formatFullDate(semPlan.endDate, lang)}
                  {' • '}
                  {semPlan.effectiveWeeks} {isAr ? 'أسبوعاً فعلياً' : 'sem. effectives'}
                  {' • '}
                  {semPlan.totalHours} {isAr ? 'ساعة' : 'h'}
                </div>
              </div>

              {/* Desktop Table vs Mobile Stacked Cards */}
              {!isMobile ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)' }}>
                        <th style={{ padding: '0.72rem 0.85rem', textAlign: 'center', width: '74px', fontWeight: 800, color: 'var(--text-muted)' }}>
                          {isAr ? 'الأسبوع' : 'Sem.'}
                        </th>
                        <th style={{ padding: '0.72rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '165px', fontWeight: 800, color: 'var(--text-muted)' }}>
                          {isAr ? 'الفترة الزمنية' : 'Période'}
                        </th>
                        <th style={{ padding: '0.72rem 0.85rem', textAlign: isAr ? 'right' : 'left', fontWeight: 800, color: 'var(--text-muted)' }}>
                          {isAr ? 'الدروس المقررة (الغلاف الساعي)' : 'Chapitres / Leçons (Heures)'}
                        </th>
                        <th style={{ padding: '0.72rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '250px', fontWeight: 800, color: 'var(--text-muted)' }}>
                          {isAr ? 'محطات المراقبة المستمرة' : 'Évaluations (DM / DS)'}
                        </th>
                        <th style={{ padding: '0.72rem 0.85rem', textAlign: isAr ? 'right' : 'left', width: '190px', fontWeight: 800, color: 'var(--text-muted)' }}>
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
                                background: 'rgba(245, 158, 11, 0.11)',
                                borderBottom: '1px solid rgba(245, 158, 11, 0.28)',
                              }}
                            >
                              <td style={{ padding: '0.68rem', textAlign: 'center', color: '#d97706', fontWeight: 900 }}>
                                <Sun size={16} />
                              </td>
                              <td style={{ padding: '0.68rem 0.85rem', fontWeight: 800, color: '#b45309', whiteSpace: 'nowrap' }}>
                                {rangeStr}
                              </td>
                              <td colSpan={3} style={{ padding: '0.68rem 0.85rem' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    background: '#d97706',
                                    color: '#fff',
                                    fontSize: '0.71rem',
                                    fontWeight: 800,
                                    padding: '2px 8px',
                                    borderRadius: '999px',
                                    marginInlineEnd: '0.55rem',
                                  }}
                                >
                                  {isAr ? 'عطلة مدرسية رسمية' : 'VACANCES SCOLAIRES'}
                                </span>
                                <strong style={{ color: 'var(--text-main)' }}>
                                  {row.holidays.map((h) => (isAr ? h.labelAr : h.labelFr)).join(' • ')}
                                </strong>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.rowId} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '0.7rem 0.6rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  minWidth: '34px',
                                  padding: '0.2rem 0.45rem',
                                  borderRadius: '7px',
                                  background: 'var(--violet-soft)',
                                  color: 'var(--violet)',
                                  fontWeight: 800,
                                  fontSize: '0.78rem',
                                }}
                              >
                                {isAr ? `أ ${row.effectiveWeek}` : `S${row.effectiveWeek}`}
                              </span>
                            </td>
                            <td style={{ padding: '0.7rem 0.85rem', fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                              {rangeStr}
                            </td>
                            <td style={{ padding: '0.7rem 0.85rem' }}>
                              {row.lessons.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                  {row.lessons.map((l) => (
                                    <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                                      <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                                        • {isAr ? l.titleAr : l.titleFr}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: '0.72rem',
                                          fontWeight: 800,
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
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                  {isAr ? 'دعم وتقويم / مراجعة' : 'Soutien & révision'}
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '0.7rem 0.85rem' }}>
                              {row.events.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                  {row.events.map((ev, eIdx) => {
                                    const styleMap = {
                                      ds_exam: { bg: 'rgba(220, 38, 38, 0.13)', color: '#dc2626', border: 'rgba(220, 38, 38, 0.35)' },
                                      ds_correct: { bg: 'rgba(16, 185, 129, 0.13)', color: '#059669', border: 'rgba(16, 185, 129, 0.35)' },
                                      dm_give: { bg: 'rgba(79, 70, 229, 0.13)', color: '#4f46e5', border: 'rgba(79, 70, 229, 0.35)' },
                                      dm_correct: { bg: 'rgba(147, 51, 234, 0.13)', color: '#9333ea', border: 'rgba(147, 51, 234, 0.35)' },
                                    }[ev.kind];
                                    return (
                                      <span
                                        key={eIdx}
                                        style={{
                                          fontSize: '0.74rem',
                                          fontWeight: 800,
                                          padding: '0.2rem 0.55rem',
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
                                <span style={{ color: 'var(--text-muted)' }}>—</span>
                              )}
                            </td>
                            <td style={{ padding: '0.7rem 0.85rem' }}>
                              {row.holidays.length > 0 ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                  {row.holidays.map((h) => (
                                    <span
                                      key={h.id}
                                      style={{
                                        fontSize: '0.73rem',
                                        fontWeight: 700,
                                        padding: '0.18rem 0.5rem',
                                        borderRadius: '6px',
                                        background: 'rgba(245, 158, 11, 0.14)',
                                        color: '#b45309',
                                        border: '1px solid rgba(245, 158, 11, 0.3)',
                                      }}
                                    >
                                      {isAr ? h.labelAr : h.labelFr} ({formatShortDate(h.startDate, lang)})
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* Mobile Cards View */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', padding: '0.75rem' }}>
                  {semPlan.rows.map((row) => {
                    const rangeStr = formatWeekRange(row.startDate, row.endDate, lang);
                    if (row.type === 'holiday') {
                      return (
                        <div
                          key={row.rowId}
                          style={{
                            padding: '0.75rem',
                            borderRadius: '12px',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#fff', background: '#d97706', padding: '2px 8px', borderRadius: '999px' }}>
                              {isAr ? 'عطلة رسمية' : 'VACANCES'}
                            </span>
                            <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#b45309' }}>{rangeStr}</span>
                          </div>
                          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: 'var(--text-main)' }}>
                            {row.holidays.map((h) => (isAr ? h.labelAr : h.labelFr)).join(' • ')}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={row.rowId}
                        style={{
                          padding: '0.78rem',
                          borderRadius: '12px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                          <span style={{ fontSize: '0.76rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: 'var(--violet-soft)', color: 'var(--violet)' }}>
                            {isAr ? `الأسبوع ${row.effectiveWeek}` : `Semaine ${row.effectiveWeek}`}
                          </span>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>{rangeStr}</span>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginBottom: row.events.length || row.holidays.length ? '0.5rem' : 0 }}>
                          {row.lessons.map((l) => (
                            <div key={l.id} style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
                              • {isAr ? l.titleAr : l.titleFr} <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>({l.hours}{isAr ? 'س' : 'h'})</span>
                            </div>
                          ))}
                        </div>
                        {row.events.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                            {row.events.map((ev, eIdx) => (
                              <span
                                key={eIdx}
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: ev.kind === 'ds_exam' ? 'rgba(220, 38, 38, 0.14)' : 'rgba(79, 70, 229, 0.13)',
                                  color: ev.kind === 'ds_exam' ? '#dc2626' : '#4f46e5',
                                }}
                              >
                                {isAr ? ev.labelAr : ev.labelFr}
                              </span>
                            ))}
                          </div>
                        )}
                        {row.holidays.length > 0 && (
                          <div style={{ marginTop: '0.4rem', fontSize: '0.74rem', fontWeight: 700, color: '#b45309' }}>
                            ✦ {row.holidays.map((h) => `${isAr ? h.labelAr : h.labelFr} (${formatShortDate(h.startDate, lang)})`).join(' • ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.7rem' }}>
              <GraduationCap size={18} style={{ color: 'var(--violet)' }} />
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-main)' }}>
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
                  padding: '0.85rem 1rem',
                }}
              >
                <p style={{ margin: '0 0 0.65rem', fontSize: '0.83rem', color: 'var(--text-main)', lineHeight: 1.55 }}>
                  {isAr ? plan.skillProfile.ruleAr : plan.skillProfile.ruleFr}
                </p>
                {/* Visual Skill Bar */}
                <div style={{ display: 'flex', height: '10px', borderRadius: '999px', overflow: 'hidden', marginBottom: '0.55rem' }}>
                  <div style={{ width: `${plan.skillProfile.n1}%`, background: '#10b981' }} />
                  <div style={{ width: `${plan.skillProfile.n2}%`, background: '#3b82f6' }} />
                  {plan.skillProfile.n3 > 0 && <div style={{ width: `${plan.skillProfile.n3}%`, background: '#ec4899' }} />}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.75rem', fontWeight: 800 }}>
                  <span style={{ color: '#059669' }}>
                    ● {isAr ? `المستوى 1 (تطبيق مباشر): ~${plan.skillProfile.n1}%` : `Niveau 1 : ~${plan.skillProfile.n1}%`}
                  </span>
                  <span style={{ color: '#2563eb' }}>
                    ● {isAr ? `المستوى 2 (تطبيق مركب): ~${plan.skillProfile.n2}%` : `Niveau 2 : ~${plan.skillProfile.n2}%`}
                  </span>
                  {plan.skillProfile.n3 > 0 && (
                    <span style={{ color: '#db2777' }}>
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
                  padding: '0.85rem 1rem',
                  fontSize: '0.81rem',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  justifyContent: 'center',
                }}
              >
                <div>
                  <strong style={{ color: 'var(--text-main)' }}>{isAr ? 'الفروض المنزلية: ' : 'Devoirs Maison : '}</strong>
                  {isAr ? MEMO_142_METADATA.homeworkRules.ar : MEMO_142_METADATA.homeworkRules.fr}
                </div>
                <div>
                  <strong style={{ color: 'var(--text-main)' }}>{isAr ? 'تغطية المقرر: ' : 'Couverture : '}</strong>
                  {isAr ? MEMO_142_METADATA.coverageRule.ar : MEMO_142_METADATA.coverageRule.fr}
                </div>
              </div>
            </div>
          </div>

          {/* Semesters Exams Grid */}
          {semestersToShow.map((semPlan) => (
            <section key={semPlan.semester}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.8rem' }}>
                <span
                  style={{
                    background: semPlan.semester === 'S1' ? '#2563eb' : '#059669',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    padding: '0.24rem 0.7rem',
                    borderRadius: '999px',
                  }}
                >
                  {semPlan.semester}
                </span>
                <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>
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
                      }}
                    >
                      {/* Card Top */}
                      <div
                        style={{
                          padding: '0.85rem 1.05rem',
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
                              background: '#0f2d52',
                              color: '#fff',
                              fontWeight: 800,
                              fontSize: '0.84rem',
                              padding: '0.28rem 0.7rem',
                              borderRadius: '8px',
                            }}
                          >
                            {isAr ? `الفرض المحروس ${ex.num}` : `DS n°${ex.num}`}
                          </span>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                            {ex.durationHours} {isAr ? 'ساعات' : 'h'} • 20/20
                          </span>
                        </div>

                        {!isEditingThis ? (
                          <button
                            type="button"
                            onClick={() => startEditExamWeights(ex)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '0.32rem 0.65rem',
                              borderRadius: '8px',
                              border: '1px solid var(--border)',
                              background: 'var(--bg-card)',
                              color: 'var(--text-main)',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Edit3 size={13} />
                            {isAr ? 'تعديل النقط' : 'Ajuster %'}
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
                                padding: '0.3rem 0.6rem',
                                borderRadius: '7px',
                                border: 'none',
                                background: '#059669',
                                color: '#fff',
                                fontSize: '0.74rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                              }}
                            >
                              <Check size={13} />
                              {isAr ? 'تطبيق' : 'OK'}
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
                          gap: '0.45rem',
                          padding: '0.75rem 1.05rem',
                          borderBottom: '1px dashed var(--border)',
                          fontSize: '0.76rem',
                        }}
                      >
                        <div style={{ background: 'rgba(79, 70, 229, 0.08)', borderRadius: '8px', padding: '0.42rem 0.6rem' }}>
                          <div style={{ fontWeight: 800, color: '#4f46e5' }}>{isAr ? 'الفرض المنزلي (تسليم ← تصحيح)' : 'Devoir Maison (Remise → Corr.)'}</div>
                          <div style={{ color: 'var(--text-main)', fontWeight: 700, marginTop: '2px' }}>
                            {ex.dmGiveRow ? formatWeekRange(ex.dmGiveRow.startDate, ex.dmGiveRow.endDate, lang) : `W${ex.dmGiveWeek}`}
                            {' ← '}
                            {ex.dmCorrectRow ? formatWeekRange(ex.dmCorrectRow.startDate, ex.dmCorrectRow.endDate, lang) : `W${ex.dmCorrectWeek}`}
                          </div>
                        </div>
                        <div style={{ background: 'rgba(220, 38, 38, 0.08)', borderRadius: '8px', padding: '0.42rem 0.6rem' }}>
                          <div style={{ fontWeight: 800, color: '#dc2626' }}>{isAr ? 'الفرض المحروس (إنجاز ← تصحيح)' : 'Devoir Surveillé (Pass. → Corr.)'}</div>
                          <div style={{ color: 'var(--text-main)', fontWeight: 700, marginTop: '2px' }}>
                            {ex.dsRow ? formatWeekRange(ex.dsRow.startDate, ex.dsRow.endDate, lang) : `W${ex.dsWeek}`}
                            {' ← '}
                            {ex.dsCorrectRow ? formatWeekRange(ex.dsCorrectRow.startDate, ex.dsCorrectRow.endDate, lang) : `W${ex.dsCorrectWeek}`}
                          </div>
                        </div>
                      </div>

                      {/* Lesson Weights & /20 Points */}
                      <div style={{ padding: '0.85rem 1.05rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                        {ex.breakdown.items.map((item, cIdx) => (
                          <div key={cIdx} style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                                {isAr ? item.titleAr : item.titleFr}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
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
                                        width: '56px',
                                        padding: '0.2rem 0.35rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--violet)',
                                        background: 'var(--bg-surface)',
                                        color: 'var(--text-main)',
                                        fontWeight: 800,
                                        textAlign: 'center',
                                      }}
                                    />
                                    <span style={{ fontSize: '0.75rem', fontWeight: 800 }}>%</span>
                                  </div>
                                ) : (
                                  <>
                                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                                      {item.normalizedPercent}%
                                    </span>
                                    <span
                                      style={{
                                        fontSize: '0.8rem',
                                        fontWeight: 800,
                                        padding: '0.16rem 0.55rem',
                                        borderRadius: '7px',
                                        background: 'rgba(37, 99, 235, 0.13)',
                                        color: '#2563eb',
                                        border: '1px solid rgba(37, 99, 235, 0.3)',
                                        minWidth: '58px',
                                        textAlign: 'center',
                                      }}
                                    >
                                      {formatPointsValue(item.points, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                            <div style={{ height: '7px', borderRadius: '999px', background: 'var(--bg-surface)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.min(100, item.normalizedPercent)}%`,
                                  height: '100%',
                                  borderRadius: '999px',
                                  background: 'linear-gradient(90deg, #2563eb, #7c3aed)',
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
                              background: 'rgba(245, 158, 11, 0.1)',
                              border: '1px solid rgba(245, 158, 11, 0.32)',
                              fontSize: '0.74rem',
                              color: '#b45309',
                              display: 'flex',
                              gap: '0.4rem',
                              alignItems: 'flex-start',
                            }}
                          >
                            <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                            <span>{isAr ? ex.memoTypoNoteAr : ex.memoTypoNoteFr}</span>
                          </div>
                        )}
                      </div>

                      {/* Card Footer: 1-Click AI Generator Shortcut */}
                      <div
                        style={{
                          padding: '0.7rem 1.05rem',
                          borderTop: '1px solid var(--border)',
                          background: 'var(--bg-surface)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                        }}
                      >
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                          {isAr ? `المجموع: ${ex.breakdown.totalPoints} / 20` : `Total : ${ex.breakdown.totalPoints} / 20`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleLaunchAiExam(ex)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.42rem 0.8rem',
                            borderRadius: '9px',
                            border: 'none',
                            background: 'linear-gradient(135deg, #7c3aed, #2563eb)',
                            color: '#fff',
                            fontSize: '0.77rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          <Sparkles size={14} />
                          {isAr ? 'إنشاء فرض مطابق عبر مولد IA' : 'Générer ce DS avec l’IA'}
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
          TAB 3: OFFICIAL MOROCCAN HOLIDAYS MANAGER FOR ACADEMIC YEAR
      ═══════════════════════════════════════════════════════════════════════ */}
      {!loadingConfig && activeTab === 'holidays' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '16px',
              padding: isMobile ? '0.95rem' : '1.2rem 1.4rem',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.7rem', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  {isAr ? `لائحة العطل الرسمية للسنة الدراسية ${academicYear}` : `Vacances scolaires officielles — ${academicYear}`}
                </h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {isAr
                    ? 'أي تعديل على تواريخ العطل البينية أو الدينية يعيد حساب التوزيع السنوي ومواعيد الفروض تلقائياً.'
                    : 'Toute modification des dates recalcule instantanément la répartition annuelle et le calendrier des devoirs.'}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleRestoreOfficialHolidays}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.46rem 0.85rem',
                    borderRadius: '9px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={14} />
                  {isAr ? 'استعادة العطل الرسمية' : 'Restaurer officielles'}
                </button>
                <button
                  type="button"
                  onClick={() => handlePersistAll()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.46rem 0.9rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: '#059669',
                    color: '#fff',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <Save size={14} />
                  {isAr ? 'حفظ ومزامنة مع دفتر النصوص' : 'Enregistrer & Synchroniser'}
                </button>
              </div>
            </div>

            {/* Add New Holiday Bar */}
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
                  padding: '0.45rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                }}
              />
              <input
                type="text"
                placeholder={isAr ? 'الاسم بالفرنسية (اختياري)...' : 'Intitulé en français...'}
                value={newHoliday.labelFr}
                onChange={(e) => setNewHoliday((p) => ({ ...p, labelFr: e.target.value }))}
                style={{
                  padding: '0.45rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                }}
              />
              <select
                value={newHoliday.category}
                onChange={(e) => setNewHoliday((p) => ({ ...p, category: e.target.value }))}
                style={{
                  padding: '0.45rem 0.55rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                }}
              >
                {Object.entries(HOLIDAY_CATEGORY_META).map(([key, meta]) => (
                  <option key={key} value={key}>{isAr ? meta.ar : meta.fr}</option>
                ))}
              </select>
              <input
                type="date"
                value={newHoliday.startDate}
                onChange={(e) => setNewHoliday((p) => ({ ...p, startDate: e.target.value, endDate: p.endDate || e.target.value }))}
                style={{
                  padding: '0.42rem 0.55rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.8rem',
                }}
              />
              <input
                type="date"
                value={newHoliday.endDate}
                onChange={(e) => setNewHoliday((p) => ({ ...p, endDate: e.target.value }))}
                style={{
                  padding: '0.42rem 0.55rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontSize: '0.8rem',
                }}
              />
              <button
                type="button"
                onClick={handleAddHoliday}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem',
                  padding: '0.48rem 0.85rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'var(--violet)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                <Plus size={15} />
                {isAr ? 'إضافة' : 'Ajouter'}
              </button>
            </div>

            {/* Holidays List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              {activeHolidays.map((h) => {
                const cat = HOLIDAY_CATEGORY_META[h.category] || HOLIDAY_CATEGORY_META.national;
                const sDate = new Date(`${h.startDate}T00:00:00Z`);
                const eDate = new Date(`${h.endDate}T00:00:00Z`);
                const days = Math.max(1, Math.round((eDate - sDate) / 86400000) + 1);
                return (
                  <div
                    key={h.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : '1.6fr 125px 145px 145px 72px 40px',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '11px',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '0.86rem', color: 'var(--text-main)' }}>
                        {isAr ? h.labelAr : h.labelFr}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        {isAr ? h.labelFr : h.labelAr}
                      </div>
                    </div>
                    <div>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '0.72rem',
                          fontWeight: 800,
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
                      value={h.startDate}
                      onChange={(e) => handleUpdateHolidayField(h.id, 'startDate', e.target.value)}
                      style={{
                        padding: '0.35rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                      }}
                    />
                    <input
                      type="date"
                      value={h.endDate}
                      onChange={(e) => handleUpdateHolidayField(h.id, 'endDate', e.target.value)}
                      style={{
                        padding: '0.35rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                      }}
                    />
                    <div style={{ textAlign: 'center', fontWeight: 800, fontSize: '0.78rem', color: 'var(--text-main)' }}>
                      {days} {isAr ? (days > 2 && days <= 10 ? 'أيام' : 'يوم') : (days > 1 ? 'j' : 'j')}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(h.id)}
                      title={isAr ? 'حذف' : 'Supprimer'}
                      style={{
                        border: 'none',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        borderRadius: '8px',
                        width: '34px',
                        height: '34px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
