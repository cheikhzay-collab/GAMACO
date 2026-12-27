// src/components/ProfessorDossierModal.jsx
// Executive Multi-Level Professor Pedagogical Dossier Builder Modal (Inspector & Administration Ready)

import { useState, useEffect, useMemo } from 'react';
import {
  X,
  Briefcase,
  Check,
  FileText,
  CalendarDays,
  ClipboardCheck,
  Sun,
  Users,
  Sparkles,
  Printer,
  BadgeCheck,
  Layers,
  Loader2,
} from 'lucide-react';
import { MEMO_142_TRACKS } from '../utils/moroccanEvaluationMemo142';
import { openProfessorDossierPrintWindow } from '../utils/generateProfessorDossierPDF';
import { getAllClasses } from '../services/classService';
import { getTeacherScheduleConfig } from '../services/schoolService';

const LS_KEY_SOM = 'profSom';
const LS_KEY_GRADE = 'profGrade';

function readSafeLS(key, fallback = '') {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeSafeLS(key, value) {
  try {
    if (value && String(value).trim()) {
      localStorage.setItem(key, String(value).trim());
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
}

export default function ProfessorDossierModal({
  isOpen,
  onClose,
  academicYear = '2026/2027',
  defaultLang = 'fr',
  activeHolidays = [],
  planningOverrides = {},
}) {
  const [langOverride, setLangOverride] = useState(null);
  const lang = langOverride || (defaultLang === 'ar' ? 'ar' : 'fr');
  const setLang = (nextLang) => setLangOverride(nextLang);
  const [orientation, setOrientation] = useState('portrait');
  const [dataLoaded, setDataLoaded] = useState(false);
  const [classes, setClasses] = useState([]);
  const [schedule, setSchedule] = useState({});
  const [selectedTracks, setSelectedTracks] = useState([]);
  const [hasInitializedSelection, setHasInitializedSelection] = useState(false);

  const [teacherSom, setTeacherSom] = useState(() => readSafeLS(LS_KEY_SOM, ''));
  const [teacherGrade, setTeacherGrade] = useState(() => readSafeLS(LS_KEY_GRADE, ''));

  const [sectionsIncluded, setSectionsIncluded] = useState({
    cover: true,
    classesAndSchedule: true,
    holidays: true,
    annual: true,
    exams: true,
  });

  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 720);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 720px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Fetch classes & weekly timetable when modal opens
  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    Promise.all([
      getAllClasses().catch(() => []),
      getTeacherScheduleConfig().catch(() => ({})),
    ])
      .then(([clsList, schedObj]) => {
        if (!active) return;
        const safeClasses = Array.isArray(clsList) ? clsList : [];
        const safeSched = schedObj && typeof schedObj === 'object' ? schedObj : {};
        setClasses(safeClasses);
        setSchedule(safeSched);
        setDataLoaded(true);

        if (!hasInitializedSelection) {
          const validIds = new Set(MEMO_142_TRACKS.map((t) => t.id));
          const detected = [
            ...new Set(
              safeClasses
                .map((c) => c?.level)
                .filter((lvl) => lvl && validIds.has(lvl))
            ),
          ];
          setSelectedTracks(
            detected.length > 0 ? detected : ['common_core_sci', '1bac_sci', '2bac_pc_svt']
          );
          setHasInitializedSelection(true);
        }
      });

    return () => {
      active = false;
    };
  }, [isOpen, hasInitializedSelection]);

  const loadingData = isOpen && !dataLoaded;

  const classCountByTrack = useMemo(() => {
    const map = {};
    (classes || []).forEach((c) => {
      if (!c?.level) return;
      map[c.level] = (map[c.level] || 0) + 1;
    });
    return map;
  }, [classes]);

  const assignedTrackIds = useMemo(() => {
    const validIds = new Set(MEMO_142_TRACKS.map((t) => t.id));
    return [...new Set((classes || []).map((c) => c?.level).filter((lvl) => lvl && validIds.has(lvl)))];
  }, [classes]);

  const weeklyHours = useMemo(() => {
    if (!schedule || typeof schedule !== 'object') return 0;
    return Object.values(schedule).filter((v) => v && v.classId).length;
  }, [schedule]);

  const totalStudents = useMemo(
    () => (classes || []).reduce((sum, c) => sum + (c?.students?.length || 0), 0),
    [classes]
  );

  if (!isOpen) return null;

  const isAr = lang === 'ar';
  const headingFont = isAr ? "'Cairo', 'Inter', sans-serif" : "'Plus Jakarta Sans', 'Inter', sans-serif";
  const bodyFont = isAr ? "'Cairo', 'Inter', sans-serif" : "'Inter', 'Plus Jakarta Sans', sans-serif";

  const toggleTrack = (id) => {
    setSelectedTracks((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSection = (key) => {
    setSectionsIncluded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const enabledSectionsCount = Object.values(sectionsIncluded).filter(Boolean).length;
  const needsTracks = sectionsIncluded.annual || sectionsIncluded.exams;
  const canGenerate = enabledSectionsCount > 0 && (!needsTracks || selectedTracks.length > 0);

  const handleGenerate = () => {
    if (!canGenerate) return;
    writeSafeLS(LS_KEY_SOM, teacherSom);
    writeSafeLS(LS_KEY_GRADE, teacherGrade);

    openProfessorDossierPrintWindow({
      trackIds: selectedTracks.length > 0 ? selectedTracks : ['2bac_pc_svt'],
      academicYear,
      holidays: activeHolidays,
      planningOverrides,
      classes,
      schedule,
      teacherSom: teacherSom.trim(),
      teacherGrade: teacherGrade.trim(),
      sectionsIncluded,
      lang,
      orientation,
    });
  };

  const sectionItems = [
    {
      key: 'cover',
      icon: BadgeCheck,
      color: '#312e81',
      titleFr: 'Page de garde ministérielle, Fiche & Sommaire',
      titleAr: 'صفحة الغلاف الرسمية، بطاقة الأستاذ والفهرس',
      subFr: 'En-tête officiel, identité administrative, sommaire automatique & visas',
      subAr: 'الترويسة الوزارية، الهوية الإدارية، الفهرس التلقائي وخانات التأشير والتوقيع',
    },
    {
      key: 'classesAndSchedule',
      icon: Users,
      color: '#0f766e',
      titleFr: 'Classes attribuées & Emploi du temps',
      titleAr: 'الأقسام المسندة وجدول الحصص الأسبوعي',
      subFr: `${classes.length} classe(s) · ${totalStudents} élèves · ${weeklyHours}h/sem.`,
      subAr: `${classes.length} أقسام · ${totalStudents} تلميذ · ${weeklyHours} ساعة/أسبوع`,
    },
    {
      key: 'holidays',
      icon: Sun,
      color: '#b45309',
      titleFr: 'Calendrier officiel des vacances scolaires',
      titleAr: 'لائحة العطل المدرسية الرسمية للسنة الدراسية',
      subFr: `${activeHolidays.length} périodes officielles (${academicYear})`,
      subAr: `${activeHolidays.length} عطلة ومحطة رسمية (${academicYear})`,
    },
    {
      key: 'annual',
      icon: CalendarDays,
      color: '#4f46e5',
      titleFr: 'Répartitions annuelles (S1 & S2)',
      titleAr: 'التوازيع السنوية للبرنامج (الأسدوس 1 و 2)',
      subFr: 'Tableaux hebdomadaires complets pour chaque filière sélectionnée',
      subAr: 'جداول أسبوعية مفصلة ومحينة بالعطل لكل مستوى مختار',
    },
    {
      key: 'exams',
      icon: ClipboardCheck,
      color: '#be123c',
      titleFr: 'Plans des devoirs & Barèmes /20 (Note 142-08)',
      titleAr: 'مخططات الفروض وسلم التنقيط (/20 — المذكرة 142-08)',
      subFr: 'Calendrier DM/DS, pondérations (%) et points exacts par chapitre',
      subAr: 'تواريخ الفروض المنزلية والمحروسة ونسب ونقط كل درس',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'توليد ملف الأستاذ التربوي الشامل' : 'Générateur du Dossier Pédagogique du Professeur'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? '0' : '1.25rem',
        direction: isAr ? 'rtl' : 'ltr',
        fontFamily: bodyFont,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '860px',
          maxHeight: isMobile ? '92vh' : '90vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── MODAL HEADER ── */}
        <div
          style={{
            padding: isMobile ? '1rem 1.05rem' : '1.15rem 1.45rem',
            borderBottom: '1px solid var(--border)',
            background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.03) 0%, rgba(79, 70, 229, 0.05) 100%)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.8rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.78rem', minWidth: 0 }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(49, 46, 129, 0.22)',
              }}
            >
              <Briefcase size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h2
                  style={{
                    margin: 0,
                    fontSize: isMobile ? '1.02rem' : '1.14rem',
                    fontWeight: 700,
                    fontFamily: headingFont,
                    color: 'var(--text-main)',
                    letterSpacing: '-0.015em',
                  }}
                >
                  {isAr ? 'ملف الأستاذ التربوي الشامل (للمفتش والإدارة)' : 'Dossier Pédagogique Complet du Professeur'}
                </h2>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'rgba(13, 148, 136, 0.1)',
                    color: '#0f766e',
                    border: '1px solid rgba(13, 148, 136, 0.24)',
                  }}
                >
                  {academicYear}
                </span>
              </div>
              <p
                style={{
                  margin: '0.2rem 0 0',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  lineHeight: 1.45,
                }}
              >
                {isAr
                  ? 'وثيقة رسمية واحدة جاهزة للطباعة تجمع الغلاف، جدول الحصص، العطل، التوازيع السنوية ومخططات الفروض لجميع مستوياتك.'
                  : 'Un seul PDF officiel prêt pour l’inspection : couverture, emploi du temps, vacances, répartitions et plans des devoirs.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--bg-surface)',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* ── MODAL BODY ── */}
        <div
          style={{
            padding: isMobile ? '1rem 1.05rem' : '1.25rem 1.45rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.2rem',
            flex: 1,
          }}
        >
          {/* Row 1: Language, Orientation & Administrative IDs */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
              gap: '0.85rem',
              padding: '0.95rem 1.05rem',
              borderRadius: '14px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
            }}
          >
            {/* Language & Format */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: isAr ? 'none' : 'uppercase', letterSpacing: isAr ? '0' : '0.04em' }}>
                {isAr ? 'لغة الوثيقة واتجاه الطباعة' : 'Langue & Orientation A4'}
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                <div
                  style={{
                    display: 'inline-flex',
                    padding: '3px',
                    borderRadius: '9px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {[
                    { id: 'fr', label: 'Français BIOF' },
                    { id: 'ar', label: 'العربية' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLang(opt.id)}
                      style={{
                        border: 'none',
                        padding: '0.34rem 0.72rem',
                        borderRadius: '7px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: lang === opt.id ? '#312e81' : 'transparent',
                        color: lang === opt.id ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div
                  style={{
                    display: 'inline-flex',
                    padding: '3px',
                    borderRadius: '9px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {[
                    { id: 'portrait', label: isAr ? 'A4 عمودي' : 'A4 Portrait' },
                    { id: 'landscape', label: isAr ? 'A4 أفقي' : 'A4 Paysage' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOrientation(opt.id)}
                      style={{
                        border: 'none',
                        padding: '0.34rem 0.68rem',
                        borderRadius: '7px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: orientation === opt.id ? '#0f172a' : 'transparent',
                        color: orientation === opt.id ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional PPR/SOM & Cadre/Grade */}
            <div style={{ display: 'grid', gridTemplateColumns: '0.85fr 1.15fr', gap: '0.55rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {isAr ? 'رقم التأجير (اختياري)' : 'N° SOM / PPR (optionnel)'}
                </label>
                <input
                  type="text"
                  value={teacherSom}
                  onChange={(e) => setTeacherSom(e.target.value)}
                  placeholder={isAr ? 'مثال: 1654321' : 'Ex : 1654321'}
                  style={{
                    width: '100%',
                    padding: '0.44rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.78rem',
                    fontWeight: 500,
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {isAr ? 'الإطار والدرجة (اختياري)' : 'Cadre / Grade (optionnel)'}
                </label>
                <input
                  type="text"
                  value={teacherGrade}
                  onChange={(e) => setTeacherGrade(e.target.value)}
                  placeholder={isAr ? 'أستاذ التعليم الثانوي التأهيلي' : 'Prof. Ens. Sec. Qualifiant — 1er Grade'}
                  style={{
                    width: '100%',
                    padding: '0.44rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.78rem',
                    fontWeight: 500,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Row 2: Multi-Level Tracks Selector */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                marginBottom: '0.65rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Layers size={15} style={{ color: '#4f46e5' }} />
                <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: headingFont }}>
                  {isAr ? 'المستويات والشعب المدمجة في الملف' : 'Niveaux & Filières à inclure dans le dossier'}
                </span>
                <span
                  style={{
                    fontSize: '0.71rem',
                    fontWeight: 600,
                    padding: '1px 8px',
                    borderRadius: '999px',
                    background: 'rgba(79, 70, 229, 0.1)',
                    color: '#4338ca',
                  }}
                >
                  {selectedTracks.length} / {MEMO_142_TRACKS.length}
                </span>
                {loadingData && <Loader2 size={14} className="spin" style={{ color: 'var(--text-muted)' }} />}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                {assignedTrackIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedTracks(assignedTrackIds)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      padding: '0.26rem 0.6rem',
                      borderRadius: '7px',
                      border: '1px solid rgba(15, 118, 110, 0.28)',
                      background: 'rgba(15, 118, 110, 0.08)',
                      color: '#0f766e',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Sparkles size={12} />
                    <span>{isAr ? `مستوياتي المسندة (${assignedTrackIds.length})` : `Mes niveaux (${assignedTrackIds.length})`}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedTracks(MEMO_142_TRACKS.map((t) => t.id))}
                  style={{
                    padding: '0.26rem 0.56rem',
                    borderRadius: '7px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {isAr ? 'الكل' : 'Tout'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedTracks([])}
                  style={{
                    padding: '0.26rem 0.56rem',
                    borderRadius: '7px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-muted)',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {isAr ? 'مسح' : 'Effacer'}
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                gap: '0.5rem',
              }}
            >
              {MEMO_142_TRACKS.map((track) => {
                const isSelected = selectedTracks.includes(track.id);
                const clsCount = classCountByTrack[track.id] || 0;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => toggleTrack(track.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.55rem',
                      padding: '0.62rem 0.72rem',
                      borderRadius: '11px',
                      border: isSelected ? '1.5px solid #4f46e5' : '1px solid var(--border)',
                      background: isSelected ? 'rgba(79, 70, 229, 0.06)' : 'var(--bg-surface)',
                      textAlign: isAr ? 'right' : 'left',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s ease, background-color 0.15s ease',
                    }}
                  >
                    <span
                      style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '5px',
                        border: isSelected ? 'none' : '1.5px solid var(--border)',
                        background: isSelected ? '#4f46e5' : 'var(--bg-card)',
                        color: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: '2px',
                      }}
                    >
                      {isSelected && <Check size={12} strokeWidth={2.8} />}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                        <span
                          style={{
                            fontSize: '0.67rem',
                            fontWeight: 700,
                            color: isSelected ? '#4338ca' : 'var(--text-muted)',
                          }}
                        >
                          {track.code}
                        </span>
                        {clsCount > 0 && (
                          <span
                            style={{
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: '999px',
                              background: 'rgba(15, 118, 110, 0.1)',
                              color: '#0f766e',
                              border: '1px solid rgba(15, 118, 110, 0.22)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {clsCount} {isAr ? (clsCount > 1 ? 'أقسام' : 'قسم') : (clsCount > 1 ? 'classes' : 'classe')}
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: 'var(--text-main)',
                          marginTop: '2px',
                          lineHeight: 1.3,
                        }}
                      >
                        {isAr ? track.shortAr : track.shortFr}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {track.weeklyHours}{isAr ? 'س/أسبوع' : 'h/sem.'} · {track.totalExams} DS
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 3: Dossier Sections Toggle List */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.6rem' }}>
              <FileText size={15} style={{ color: '#0f172a' }} />
              <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: headingFont }}>
                {isAr ? 'أقسام ومكونات الملف التربوي' : 'Sections incluses dans le Dossier PDF'}
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                gap: '0.5rem',
              }}
            >
              {sectionItems.map((sec) => {
                const Icon = sec.icon;
                const checked = Boolean(sectionsIncluded[sec.key]);
                return (
                  <button
                    key={sec.key}
                    type="button"
                    onClick={() => toggleSection(sec.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.65rem',
                      padding: '0.68rem 0.8rem',
                      borderRadius: '11px',
                      border: checked ? '1px solid rgba(79, 70, 229, 0.34)' : '1px solid var(--border)',
                      background: checked ? 'var(--bg-card)' : 'var(--bg-surface)',
                      opacity: checked ? 1 : 0.66,
                      textAlign: isAr ? 'right' : 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '8px',
                        background: `${sec.color}14`,
                        color: sec.color,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: '1px',
                      }}
                    >
                      <Icon size={15} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-main)', lineHeight: 1.3 }}>
                        {isAr ? sec.titleAr : sec.titleFr}
                      </div>
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.35 }}>
                        {isAr ? sec.subAr : sec.subFr}
                      </div>
                    </div>
                    <span
                      style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '5px',
                        border: checked ? 'none' : '1.5px solid var(--border)',
                        background: checked ? '#0f766e' : 'transparent',
                        color: '#fff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: '3px',
                      }}
                    >
                      {checked && <Check size={12} strokeWidth={2.8} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── MODAL FOOTER ── */}
        <div
          style={{
            padding: isMobile ? '0.85rem 1.05rem' : '0.95rem 1.45rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.7rem',
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            {canGenerate ? (
              <span>
                {isAr
                  ? `${selectedTracks.length} مسالك · ${enabledSectionsCount} أقسام · ${orientation === 'landscape' ? 'A4 أفقي' : 'A4 عمودي'}`
                  : `${selectedTracks.length} filière(s) · ${enabledSectionsCount} sections · ${orientation === 'landscape' ? 'A4 Paysage' : 'A4 Portrait'}`}
              </span>
            ) : (
              <span style={{ color: '#be123c', fontWeight: 600 }}>
                {isAr
                  ? 'يرجى اختيار مستوى واحد على الأقل وقسم واحد.'
                  : 'Veuillez sélectionner au moins une filière et une section.'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', width: isMobile ? '100%' : 'auto' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.54rem 0.95rem',
                borderRadius: '10px',
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {isAr ? 'إلغاء' : 'Annuler'}
            </button>
            <button
              type="button"
              disabled={!canGenerate}
              onClick={handleGenerate}
              style={{
                flex: isMobile ? 1 : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                padding: '0.56rem 1.2rem',
                borderRadius: '10px',
                border: 'none',
                background: canGenerate
                  ? 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)'
                  : 'var(--border)',
                color: canGenerate ? '#fff' : 'var(--text-muted)',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: canGenerate ? 'pointer' : 'not-allowed',
                boxShadow: canGenerate ? '0 4px 14px rgba(15, 23, 42, 0.2)' : 'none',
              }}
            >
              <Printer size={15} />
              <span>
                {isAr ? 'توليد وطباعة الملف الشامل (PDF)' : 'Générer le Dossier Complet (PDF)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
