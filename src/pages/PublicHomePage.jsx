// src/pages/PublicHomePage.jsx
// Public Visitor Home Showcase: High-School Qualifying (Thanaoui Taahili) Directory
// displaying ONLY resources explicitly approved by the Director in AdminHomeManager.

import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen, Layers, FileText, Sparkles, Search, ArrowRight,
  GraduationCap, Sun, Moon, Eye, LogIn, LayoutDashboard,
  Settings2, CheckCircle2, Star, ClipboardList, Award,
  Globe, ChevronRight, FolderOpen, Compass
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LconqLogo from '../components/LconqLogo';
import { renderWithMath } from '../utils/mathRenderer';
import {
  LYCEE_QUALIFIANT_CATALOG,
  ALL_QUALIFIANT_BRANCHES,
  getPublicHomeData,
} from '../services/homeShowcaseService';
import { getSyllabusForLevel } from '../utils/moroccanSyllabus';
import useIsMobile from '../hooks/useIsMobile';

const DOC_TYPE_BADGES = {
  devoir_prime: { labelFr: 'DEVOIR PRIME ⭐', labelAr: 'فرض ممتاز ⭐', color: '#D97706', bg: 'rgba(223, 170, 86, 0.14)' },
  homework:     { labelFr: 'Devoir surveillé', labelAr: 'فرض محروس', color: '#DF717A', bg: 'rgba(223, 113, 122, 0.14)' },
  national:     { labelFr: 'Examen National', labelAr: 'امتحان وطني', color: '#9893E6', bg: 'rgba(152, 147, 230, 0.14)' },
  concours:     { labelFr: 'Concours', labelAr: 'مباراة', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  exercises:    { labelFr: "Série d'exercices", labelAr: 'سلسلة تمارين', color: '#DFAA56', bg: 'rgba(223, 170, 86, 0.14)' },
  summary:      { labelFr: 'Résumé de cours', labelAr: 'ملخص درس', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  ebook:        { labelFr: 'E-Book', labelAr: 'كتاب إلكتروني', color: '#6EB0EC', bg: 'rgba(110, 176, 236, 0.14)' },
  course:       { labelFr: 'Cours complet', labelAr: 'درس مفصل', color: '#8B92F6', bg: 'rgba(139, 146, 246, 0.14)' },
};

export default function PublicHomePage() {
  const { user, theme, toggleTheme, eyeComfort, toggleEyeComfort } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);
  const catalogRef = useRef(null);

  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('gamaco_public_lang') || 'fr'; } catch { return 'fr'; }
  });
  const isAr = lang === 'ar';

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [customChapters, setCustomChapters] = useState([]);
  const [settings, setSettings] = useState({});
  const [branding, setBranding] = useState({});

  const [selectedCycle, setSelectedCycle] = useState('all'); // 'all' | '2bac' | '1bac' | 'tc'
  const [selectedBranch, setSelectedBranch] = useState('2bac_pc_svt'); // default to 2bac_pc_svt or clicked branch
  const [selectedCategory, setSelectedCategory] = useState('all'); // 'all' | 'course' | 'exercises' | 'devoir'
  const [semesterFilter, setSemesterFilter] = useState('all'); // 'all' | 'S1' | 'S2'
  const [onlyWithContent, setOnlyWithContent] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    getPublicHomeData()
      .then((res) => {
        if (!active) return;
        setItems(res.items || []);
        setCustomChapters(res.customChapters || []);
        setSettings(res.settings || {});
        setBranding(res.branding || {});
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const toggleLanguage = () => {
    const next = lang === 'fr' ? 'ar' : 'fr';
    setLang(next);
    try { localStorage.setItem('gamaco_public_lang', next); } catch {}
  };

  // Global counts across approved content
  const counts = useMemo(() => {
    let courses = 0;
    let exercises = 0;
    let devoirs = 0;
    const byBranch = {};
    for (const b of ALL_QUALIFIANT_BRANCHES) {
      byBranch[b.id] = { total: 0, course: 0, exercises: 0, devoir: 0 };
    }
    const chapterBranchMap = new Map();
    ALL_QUALIFIANT_BRANCHES.forEach(b => {
      getSyllabusForLevel(b.id, customChapters).forEach(ch => chapterBranchMap.set(ch.key, b.id));
    });
    for (const it of items) {
      const cat = it.category || 'course';
      if (cat === 'exercises') exercises++;
      else if (cat === 'devoir') devoirs++;
      else courses++;

      const effectiveBranch = (it.chapterKey && chapterBranchMap.get(it.chapterKey)) || it.normalizedLevel;
      if (!byBranch[effectiveBranch]) {
        byBranch[effectiveBranch] = { total: 0, course: 0, exercises: 0, devoir: 0 };
      }
      byBranch[effectiveBranch].total++;
      byBranch[effectiveBranch][cat] = (byBranch[effectiveBranch][cat] || 0) + 1;
    }
    return { total: items.length, courses, exercises, devoirs, byBranch };
  }, [items, customChapters]);

  // Visible branches for the selected cycle
  const visibleCycles = useMemo(() => {
    if (selectedCycle === 'all') return LYCEE_QUALIFIANT_CATALOG;
    return LYCEE_QUALIFIANT_CATALOG.filter(c => c.cycleId === selectedCycle);
  }, [selectedCycle]);

  // Filtered resource cards
  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter(it => {
      if (selectedBranch !== 'all') {
        if (it.normalizedLevel !== selectedBranch) return false;
      } else if (selectedCycle !== 'all') {
        const cycleBranchIds = LYCEE_QUALIFIANT_CATALOG.find(c => c.cycleId === selectedCycle)?.branches.map(b => b.id) || [];
        if (!cycleBranchIds.includes(it.normalizedLevel)) return false;
      }
      if (selectedCategory !== 'all' && it.category !== selectedCategory) return false;
      if (q) {
        const hay = `${it.title || ''} ${it.originalTitle || ''} ${it.subject || ''} ${it.teacher || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedCycle, selectedBranch, selectedCategory, searchTerm]);

  const featuredItems = useMemo(() => items.filter(it => it.isFeatured).slice(0, 4), [items]);

  // Official numbered Moroccan chapters for the selected branch, enriched with attached docs
  const branchSyllabusData = useMemo(() => {
    if (selectedBranch === 'all') return { chapters: [], unassigned: [] };
    const chapters = getSyllabusForLevel(selectedBranch, customChapters);
    const q = searchTerm.trim().toLowerCase();

    const matchesFilter = (it) => {
      if (selectedCategory !== 'all' && it.category !== selectedCategory) return false;
      if (q) {
        const hay = `${it.title || ''} ${it.originalTitle || ''} ${it.subject || ''} ${it.teacher || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const byChapter = new Map(chapters.map(c => [c.key, { ...c, courses: [], exercises: [], devoirs: [] }]));
    const unassigned = [];

    for (const it of items) {
      const target = it.chapterKey ? byChapter.get(it.chapterKey) : null;
      if (target) {
        if (it.category === 'exercises') target.exercises.push(it);
        else if (it.category === 'devoir') target.devoirs.push(it);
        else target.courses.push(it);
      } else if (it.normalizedLevel === selectedBranch && matchesFilter(it)) {
        unassigned.push(it);
      }
    }

    const enrichedChapters = Array.from(byChapter.values())
      .filter(ch => {
        if (semesterFilter !== 'all' && ch.semester !== semesterFilter) return false;
        const totalInChap = ch.courses.length + ch.exercises.length + ch.devoirs.length;
        if (onlyWithContent && totalInChap === 0) return false;
        if (q) {
          const chapHay = `${ch.titleFr} ${ch.titleAr}`.toLowerCase();
          const anyDocMatch = [...ch.courses, ...ch.exercises, ...ch.devoirs].some(matchesFilter);
          if (!chapHay.includes(q) && !anyDocMatch) return false;
        }
        return true;
      })
      .map(ch => ({
        ...ch,
        courses: ch.courses.filter(matchesFilter),
        exercises: ch.exercises.filter(matchesFilter),
        devoirs: ch.devoirs.filter(matchesFilter),
      }));

    return { chapters: enrichedChapters, unassigned };
  }, [selectedBranch, customChapters, items, semesterFilter, onlyWithContent, selectedCategory, searchTerm]);

  const handleOpenBranch = (branchId, cycleId) => {
    setSelectedCycle(cycleId);
    setSelectedBranch(branchId);
    setTimeout(() => {
      catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const scrollToProgram = () => {
    catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const heroTitle = isAr
    ? (settings.heroTitleAr || 'الرياضيات بالثانوي التأهيلي')
    : (settings.heroTitle || 'Mathématiques au Lycée Qualifiant');
  const heroSubtitle = isAr
    ? (settings.heroSubtitleAr || 'دروس منظمة، سلاسل تمارين منتقاة وفروض محروسة مصححة وفق التوجيهات التربوية الرسمية.')
    : (settings.heroSubtitle || 'Cours structurés, séries d’exercices ciblées et devoirs corrigés conformes au programme officiel marocain.');

  const isAdmin = user?.role === 'admin' || user?.role === 'prof' || user?.role === 'teacher';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="public-home-root"
      style={{
        minHeight: '100vh',
        background: 'var(--bg-base)',
        color: 'var(--text-main)',
        position: 'relative',
        overflowX: 'clip',
      }}
    >
      {/* Subtle Ambient Light Orbs */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: '-14%',
          left: isAr ? 'auto' : '-8%',
          right: isAr ? '-8%' : 'auto',
          width: '460px',
          height: '460px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, var(--violet-glow) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          bottom: '-10%',
          right: isAr ? 'auto' : '-6%',
          left: isAr ? '-6%' : 'auto',
          width: '420px',
          height: '420px',
          borderRadius: '50%',
          background: 'radial-gradient(circle, var(--emerald-glow) 0%, transparent 70%)',
          pointerEvents: 'none',
          zIndex: 0,
        }}
      />

      {/* ── STICKY FROSTED TOP NAVBAR ── */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          backdropFilter: 'blur(20px) saturate(165%)',
          WebkitBackdropFilter: 'blur(20px) saturate(165%)',
          background: 'var(--bg-card)',
          borderBottom: '1px solid var(--border)',
          padding: isMobile ? '0.6rem 0.85rem' : '0.72rem 2rem',
        }}
      >
        <div
          style={{
            maxWidth: '1320px',
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          {/* Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
            <LconqLogo size={isMobile ? 34 : 38} iconOnly />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 900, fontSize: isMobile ? '0.96rem' : '1.08rem', letterSpacing: '-0.02em', color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                L&apos;<span style={{ color: 'var(--violet)' }}>CONQ</span>{' '}
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--emerald)' }}>• {branding.profSubject || 'Mathématiques'}</span>
              </div>
              {!isMobile && (branding.profSchool || branding.profName) && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {branding.profName ? `Pr. ${branding.profName}` : ''}{branding.profSchool ? ` · ${branding.profSchool}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '0.35rem' : '0.55rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={toggleLanguage}
              className="btn-outline"
              style={{
                padding: isMobile ? '0.4rem 0.6rem' : '0.44rem 0.8rem',
                borderRadius: '10px',
                fontSize: '0.76rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                minHeight: '38px',
              }}
              title="FR / العربية"
            >
              <Globe size={14} style={{ color: 'var(--violet)' }} />
              <span>{isAr ? 'FR' : 'العربية'}</span>
            </button>

            <button
              type="button"
              onClick={toggleEyeComfort}
              className="btn-outline"
              style={{
                width: '38px',
                height: '38px',
                padding: 0,
                borderRadius: '10px',
                justifyContent: 'center',
                borderColor: eyeComfort ? 'var(--emerald)' : 'var(--border)',
                color: eyeComfort ? 'var(--emerald)' : 'var(--text-muted)',
                background: eyeComfort ? 'var(--emerald-soft)' : 'transparent',
              }}
              title={isAr ? 'وضع راحة العين' : 'Confort oculaire'}
              aria-label="Confort oculaire"
            >
              <Eye size={16} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-outline"
              style={{
                width: '38px',
                height: '38px',
                padding: 0,
                borderRadius: '10px',
                justifyContent: 'center',
              }}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
              aria-label="Changer de thème"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {user ? (
              <>
                {isAdmin && !isMobile && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin/home-showcase')}
                    className="btn-outline"
                    style={{
                      padding: '0.45rem 0.85rem',
                      borderRadius: '10px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      borderColor: 'var(--violet)',
                      color: 'var(--violet)',
                      background: 'var(--violet-soft)',
                      minHeight: '38px',
                    }}
                  >
                    <Settings2 size={14} /> {isAr ? 'إدارة الواجهة' : "Gérer l'accueil"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(isAdmin ? '/admin/dashboard' : '/dashboard')}
                  className="btn"
                  style={{
                    padding: isMobile ? '0.42rem 0.78rem' : '0.48rem 1rem',
                    borderRadius: '10px',
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    minHeight: '38px',
                  }}
                >
                  <LayoutDashboard size={15} />
                  <span>{isAr ? 'لوحتي' : 'Mon Espace'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="btn"
                style={{
                  padding: isMobile ? '0.42rem 0.85rem' : '0.48rem 1.15rem',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  minHeight: '38px',
                }}
              >
                <LogIn size={15} />
                <span>{isAr ? 'تسجيل الدخول' : 'Se connecter'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '1320px', margin: '0 auto', padding: isMobile ? '1rem 0.85rem 3.5rem' : '2rem 2rem 4rem', position: 'relative', zIndex: 1 }}>
        {/* Optional Admin Announcement Banner */}
        {settings.announcementText && (
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '0.7rem 1.1rem',
              borderRadius: '14px',
              background: 'var(--emerald-soft)',
              border: '1px solid rgba(82, 193, 158, 0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              color: 'var(--text-main)',
            }}
          >
            <Sparkles size={16} style={{ color: 'var(--emerald)', flexShrink: 0 }} />
            <span>{settings.announcementText}</span>
          </div>
        )}

        {/* ── HERO SHOWCASE BANNER ── */}
        <section
          style={{
            borderRadius: isMobile ? '22px' : '28px',
            padding: isMobile ? '1.5rem 1.25rem' : '2.75rem 3rem',
            background:
              'radial-gradient(circle at 0% 0%, var(--violet-soft), transparent 48%), radial-gradient(circle at 100% 100%, var(--emerald-soft), transparent 48%), var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-card)',
            marginBottom: '2rem',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '860px' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  padding: '0.28rem 0.85rem',
                  borderRadius: '99px',
                  background: 'var(--violet-soft)',
                  border: '1px solid rgba(139, 146, 246, 0.3)',
                  color: 'var(--violet)',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <GraduationCap size={14} />
                {isAr ? 'التعليم الثانوي التأهيلي • المنهاج المغربي' : 'Lycée Qualifiant • Programme Officiel Marocain'}
              </span>
              {branding.profAcademicYear && (
                <span
                  style={{
                    padding: '0.26rem 0.72rem',
                    borderRadius: '99px',
                    background: 'var(--surface-2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-muted)',
                    fontSize: '0.73rem',
                    fontWeight: 700,
                  }}
                >
                  {branding.profAcademicYear}
                </span>
              )}
            </div>

            <h1
              style={{
                margin: 0,
                fontSize: isMobile ? '1.65rem' : '2.55rem',
                fontWeight: 900,
                lineHeight: 1.18,
                letterSpacing: '-0.03em',
                color: 'var(--text-main)',
              }}
            >
              {heroTitle}
            </h1>

            <p
              style={{
                margin: 0,
                fontSize: isMobile ? '0.92rem' : '1.06rem',
                lineHeight: 1.65,
                color: 'var(--text-muted)',
                fontWeight: 500,
                maxWidth: '720px',
              }}
            >
              {heroSubtitle}
            </p>

            {/* Primary Hero Actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
              <button
                type="button"
                onClick={scrollToProgram}
                className="btn"
                style={{
                  padding: isMobile ? '0.72rem 1.25rem' : '0.82rem 1.65rem',
                  borderRadius: '14px',
                  fontSize: '0.9rem',
                  fontWeight: 800,
                }}
              >
                <Compass size={17} />
                <span>{isAr ? 'تصفح فهرس المستويات والدروس' : 'Explorer le programme'}</span>
              </button>

              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => navigate('/admin/home-showcase')}
                  className="btn-outline"
                  style={{
                    padding: isMobile ? '0.7rem 1.1rem' : '0.8rem 1.35rem',
                    borderRadius: '14px',
                    fontSize: '0.88rem',
                    fontWeight: 800,
                    borderColor: 'var(--violet)',
                    color: 'var(--violet)',
                  }}
                >
                  <Settings2 size={16} />
                  <span>{isAr ? 'تحديد الدروس والتمارين المعروضة' : 'Choisir les cours & devoirs publiés'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(user ? '/dashboard' : '/login')}
                  className="btn-outline"
                  style={{
                    padding: isMobile ? '0.7rem 1.1rem' : '0.8rem 1.35rem',
                    borderRadius: '14px',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                  }}
                >
                  <span>{user ? (isAr ? 'دخول مساحة التلميذ' : 'Accéder à mon espace') : (isAr ? 'فضاء التلميذ والأستاذ' : 'Espace Élève / Prof')}</span>
                  <ArrowRight size={15} style={{ transform: isAr ? 'rotate(180deg)' : 'none' }} />
                </button>
              )}
            </div>
          </div>

          {/* Live Counters Banner */}
          {settings.showStatsBanner !== false && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)',
                gap: isMobile ? '0.65rem' : '1rem',
                marginTop: '1.85rem',
                paddingTop: '1.35rem',
                borderTop: '1px solid var(--border)',
              }}
            >
              {[
                { label: isAr ? 'الدروس والملخصات' : 'Cours & Résumés', val: counts.courses, icon: BookOpen, color: 'var(--violet)', bg: 'var(--violet-soft)' },
                { label: isAr ? 'سلاسل التمارين' : "Séries d'exercices", val: counts.exercises, icon: Layers, color: 'var(--warning)', bg: 'var(--warning-soft)' },
                { label: isAr ? 'الفروض والامتحانات' : 'Devoirs & Examens', val: counts.devoirs, icon: Award, color: 'var(--emerald)', bg: 'var(--emerald-soft)' },
                { label: isAr ? 'المستويات والشعب' : 'Filières Lycée', val: ALL_QUALIFIANT_BRANCHES.length, icon: GraduationCap, color: 'var(--sky, #6EB0EC)', bg: 'var(--sky-soft, rgba(110,176,236,0.12))' },
              ].map((stat, idx) => {
                const StatIcon = stat.icon;
                return (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: isMobile ? '0.75rem 0.85rem' : '0.85rem 1rem',
                      borderRadius: '14px',
                      background: 'var(--surface-2)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ width: '38px', height: '38px', borderRadius: '11px', background: stat.bg, color: stat.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <StatIcon size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.1 }}>
                        {loading ? '—' : stat.val}
                      </div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {stat.label}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ── FEATURED RESOURCES SPOTLIGHT (if admin pinned any) ── */}
        {featuredItems.length > 0 && (
          <section style={{ marginBottom: '2.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', gap: '0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: isMobile ? '1.1rem' : '1.28rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Star size={18} style={{ color: 'var(--warning)' }} />
                <span>{isAr ? 'مختارات مميزة' : 'Sélection à la une'}</span>
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '1rem' }}>
              {featuredItems.map((it) => {
                const badgeMeta = DOC_TYPE_BADGES[it.docType] || DOC_TYPE_BADGES.course;
                const branch = ALL_QUALIFIANT_BRANCHES.find(b => b.id === it.normalizedLevel);
                return (
                  <div
                    key={it.id}
                    onClick={() => navigate(`/vitrine/lesson/${it.id}`)}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1.5px solid rgba(223, 170, 86, 0.35)',
                      borderRadius: '18px',
                      padding: '1.15rem',
                      cursor: 'pointer',
                      boxShadow: 'var(--shadow-card)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.65rem',
                      transition: 'transform 0.18s ease, border-color 0.18s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ padding: '0.2rem 0.6rem', borderRadius: '7px', fontSize: '0.7rem', fontWeight: 800, background: badgeMeta.bg, color: badgeMeta.color }}>
                        {isAr ? badgeMeta.labelAr : badgeMeta.labelFr}
                      </span>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--warning)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Star size={11} fill="currentColor" /> {it.customBadge || (isAr ? 'مميز' : 'À la une')}
                      </span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.45 }}>
                      {renderWithMath(it.title)}
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.65rem', borderTop: '1px solid var(--border)', fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      <span>{branch ? (isAr ? branch.labelAr : branch.short) : it.normalizedLevel}</span>
                      <span style={{ color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        {isAr ? 'فتح' : 'Consulter'} <ChevronRight size={14} style={{ transform: isAr ? 'rotate(180deg)' : 'none' }} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── COMPACT HIGH-SCHOOL QUALIFYING CURRICULUM INDEX ── */}
        <section ref={catalogRef} style={{ scrollMarginTop: '84px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem', marginBottom: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: isMobile ? '1.12rem' : '1.32rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BookOpen size={19} style={{ color: 'var(--violet)' }} />
                <span>{isAr ? 'فهرس مستويات الثانوي التأهيلي' : 'Programme — Lycée Qualifiant'}</span>
              </h2>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                {isAr ? 'اختر الشعبة لعرض الدروس المرقّمة' : '· Choisissez une filière'}
              </span>
            </div>

            {/* Compact Cycle Filter Pills */}
            <div
              style={{
                display: 'inline-flex',
                gap: '3px',
                padding: '3px',
                borderRadius: '11px',
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                overflowX: 'auto',
                scrollbarWidth: 'none',
                maxWidth: '100%',
              }}
            >
              {[
                { id: 'all', fr: 'Tous', ar: 'الكل' },
                { id: '2bac', fr: '2ème Bac', ar: '2 باك' },
                { id: '1bac', fr: '1ère Bac', ar: '1 باك' },
                { id: 'tc', fr: 'Tronc Commun', ar: 'الجذع المشترك' },
              ].map(c => {
                const active = selectedCycle === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCycle(c.id);
                      if (c.id !== 'all') {
                        const firstBranch = LYCEE_QUALIFIANT_CATALOG.find(cy => cy.cycleId === c.id)?.branches[0]?.id;
                        if (firstBranch) setSelectedBranch(firstBranch);
                      }
                    }}
                    style={{
                      padding: '0.32rem 0.72rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: active ? 'var(--violet)' : 'transparent',
                      color: active ? '#fff' : 'var(--text-muted)',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isAr ? c.ar : c.fr}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sleek Compact 3-Column Bento Selector (or single compact strip when filtered to 1 cycle) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: isMobile
                ? '1fr'
                : (visibleCycles.length === 1 ? '1fr' : 'repeat(3, minmax(0, 1fr))'),
              gap: '0.7rem',
              marginBottom: '1rem',
            }}
          >
            {visibleCycles.map((cycle) => (
              <div
                key={cycle.cycleId}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: '16px',
                  padding: '0.68rem 0.78rem',
                  boxShadow: 'var(--shadow-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.48rem',
                  minWidth: 0,
                  overflow: 'hidden',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', paddingInline: '0.15rem', minWidth: 0 }}>
                  <span
                    style={{
                      padding: '0.12rem 0.48rem',
                      borderRadius: '6px',
                      fontSize: '0.66rem',
                      fontWeight: 900,
                      background: `${cycle.accent}20`,
                      color: cycle.accent,
                      border: `1px solid ${cycle.accent}40`,
                      flexShrink: 0,
                    }}
                  >
                    {cycle.badge}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {isAr ? cycle.cycleAr : cycle.cycleFr}
                  </span>
                </div>

                <div
                  style={{
                    display: visibleCycles.length === 1 && !isMobile ? 'grid' : 'flex',
                    gridTemplateColumns: visibleCycles.length === 1 && !isMobile ? 'repeat(auto-fit, minmax(220px, 1fr))' : undefined,
                    flexDirection: isMobile && visibleCycles.length > 1 ? 'row' : 'column',
                    flexWrap: isMobile && visibleCycles.length > 1 ? 'wrap' : 'nowrap',
                    gap: '0.35rem',
                    minWidth: 0,
                    width: '100%',
                  }}
                >
                  {cycle.branches.map((branch) => {
                    const bCounts = counts.byBranch[branch.id] || { total: 0, course: 0, exercises: 0, devoir: 0 };
                    const isSelected = selectedBranch === branch.id;
                    const compactLabel = isAr
                      ? branch.labelAr.replace(/^(الثانية باك |الأولى باك |الجذع المشترك لل|الجذع المشترك ال|الجذع المشترك )/, '').trim()
                      : branch.labelFr.replace(/^(2ème Bac |1ère Bac |Tronc Commun )/, '').trim();
                    return (
                      <button
                        key={branch.id}
                        type="button"
                        title={isAr ? branch.labelAr : branch.labelFr}
                        onClick={() => handleOpenBranch(branch.id, cycle.cycleId)}
                        style={{
                          flex: isMobile && visibleCycles.length > 1 ? '1 1 200px' : undefined,
                          width: isMobile && visibleCycles.length > 1 ? undefined : '100%',
                          minWidth: 0,
                          maxWidth: '100%',
                          boxSizing: 'border-box',
                          overflow: 'hidden',
                          textAlign: isAr ? 'right' : 'left',
                          padding: '0.44rem 0.65rem',
                          borderRadius: '10px',
                          border: isSelected ? `1.5px solid ${branch.color}` : '1px solid var(--border)',
                          background: isSelected ? branch.bgSoft : 'var(--surface-2)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.45rem',
                          transition: 'all 0.14s ease',
                        }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: '0.78rem',
                            fontWeight: isSelected ? 800 : 700,
                            color: isSelected ? 'var(--text-main)' : 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {compactLabel}
                        </span>

                        {bCounts.total > 0 ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0, fontSize: '0.67rem', fontWeight: 800 }}>
                            {bCounts.course > 0 && (
                              <span style={{ padding: '0.1rem 0.36rem', borderRadius: '5px', background: 'var(--surface-1)', color: 'var(--violet)', border: '1px solid var(--border)' }}>
                                {bCounts.course}C
                              </span>
                            )}
                            {bCounts.exercises > 0 && (
                              <span style={{ padding: '0.1rem 0.36rem', borderRadius: '5px', background: 'var(--surface-1)', color: 'var(--warning)', border: '1px solid var(--border)' }}>
                                {bCounts.exercises}S
                              </span>
                            )}
                            {bCounts.devoir > 0 && (
                              <span style={{ padding: '0.1rem 0.36rem', borderRadius: '5px', background: 'var(--surface-1)', color: 'var(--emerald)', border: '1px solid var(--border)' }}>
                                {bCounts.devoir}D
                              </span>
                            )}
                          </span>
                        ) : (
                          <ChevronRight
                            size={13}
                            style={{
                              color: isSelected ? branch.color : 'var(--text-subtle)',
                              opacity: isSelected ? 1 : 0.45,
                              flexShrink: 0,
                              transform: isAr ? 'rotate(180deg)' : 'none',
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* ── NUMBERED OFFICIAL SYLLABUS CHAPTERS + RESOURCES FOR SELECTED LEVEL ── */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: '22px',
              padding: isMobile ? '1rem' : '1.5rem',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            {/* Header + Semester + Category Filter + Search */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', marginBottom: '1.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: isMobile ? '1.05rem' : '1.22rem', fontWeight: 900, color: 'var(--text-main)' }}>
                    {selectedBranch !== 'all'
                      ? (() => {
                          const br = ALL_QUALIFIANT_BRANCHES.find(b => b.id === selectedBranch);
                          return br ? (isAr ? br.labelAr : br.labelFr) : selectedBranch;
                        })()
                      : (isAr ? 'جميع الوثائق المعتمدة للعرض' : 'Ressources publiées pour ce cycle')}
                  </h3>
                  <span style={{ padding: '0.18rem 0.65rem', borderRadius: '99px', fontSize: '0.73rem', fontWeight: 800, background: 'var(--violet-soft)', color: 'var(--violet)' }}>
                    {selectedBranch !== 'all'
                      ? `${branchSyllabusData.chapters.length} ${isAr ? 'دروس رسمية' : 'chapitres officiels'}`
                      : filteredItems.length}
                  </span>
                </div>

                {/* Search box */}
                <div style={{ position: 'relative', flex: isMobile ? '1 0 100%' : '0 1 300px' }}>
                  <Search size={15} style={{ position: 'absolute', [isAr ? 'right' : 'left']: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="input-control"
                    placeholder={isAr ? 'ابحث عن درس، سلسلة، فرض...' : 'Rechercher un chapitre, cours, série, devoir...'}
                    style={{
                      width: '100%',
                      [isAr ? 'paddingRight' : 'paddingLeft']: '2.35rem',
                      paddingTop: '0.55rem',
                      paddingBottom: '0.55rem',
                      fontSize: '0.85rem',
                    }}
                  />
                </div>
              </div>

              {/* Filter Bar: Semester + Resource Type + Only Available Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: '2px' }}>
                  {selectedBranch !== 'all' && [
                    { id: 'all', fr: 'Toute l’année', ar: 'السنة كاملة' },
                    { id: 'S1', fr: '1er Semestre', ar: 'الدورة الأولى' },
                    { id: 'S2', fr: '2ème Semestre', ar: 'الدورة الثانية' },
                  ].map(sem => {
                    const active = semesterFilter === sem.id;
                    return (
                      <button
                        key={sem.id}
                        type="button"
                        onClick={() => setSemesterFilter(sem.id)}
                        style={{
                          padding: '0.38rem 0.82rem',
                          borderRadius: '99px',
                          border: active ? '1.5px solid var(--emerald)' : '1px solid var(--border)',
                          background: active ? 'var(--emerald-soft)' : 'var(--surface-2)',
                          color: active ? 'var(--emerald)' : 'var(--text-muted)',
                          fontSize: '0.76rem',
                          fontWeight: active ? 800 : 700,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          cursor: 'pointer',
                        }}
                      >
                        {isAr ? sem.ar : sem.fr}
                      </button>
                    );
                  })}

                  {[
                    { id: 'all', fr: 'Tout', ar: 'الكل', icon: Layers },
                    { id: 'course', fr: 'Cours', ar: 'الدروس', icon: BookOpen },
                    { id: 'exercises', fr: 'Séries', ar: 'التمارين', icon: ClipboardList },
                    { id: 'devoir', fr: 'Devoirs', ar: 'الفروض', icon: Award },
                  ].map(cat => {
                    const active = selectedCategory === cat.id;
                    const CatIcon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        style={{
                          padding: '0.38rem 0.82rem',
                          borderRadius: '99px',
                          border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                          background: active ? 'var(--violet-soft)' : 'var(--surface-2)',
                          color: active ? 'var(--violet)' : 'var(--text-muted)',
                          fontSize: '0.76rem',
                          fontWeight: active ? 800 : 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                          cursor: 'pointer',
                        }}
                      >
                        <CatIcon size={13} />
                        <span>{isAr ? cat.ar : cat.fr}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedBranch !== 'all' && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={onlyWithContent}
                      onChange={e => setOnlyWithContent(e.target.checked)}
                      style={{ width: '15px', height: '15px', accentColor: 'var(--violet)' }}
                    />
                    <span>{isAr ? 'إخفاء الدروس التي لم تُرفق بوثائق بعد' : 'Masquer chapitres sans document'}</span>
                  </label>
                )}
              </div>
            </div>

            {/* Numbered Official Moroccan Chapters View */}
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {[1, 2, 3, 4].map(i => (
                  <div key={i} className="skeleton-card" style={{ height: '112px' }}>
                    <div className="skeleton-line skeleton-shimmer" style={{ height: '20px', width: '48%', marginBottom: '0.75rem' }} />
                    <div className="skeleton-line skeleton-shimmer" style={{ height: '38px', width: '100%' }} />
                  </div>
                ))}
              </div>
            ) : selectedBranch !== 'all' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
                {branchSyllabusData.chapters.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
                    <FolderOpen size={38} style={{ opacity: 0.3, marginBottom: '0.6rem' }} />
                    <p style={{ margin: 0, fontWeight: 700 }}>
                      {isAr ? 'لا توجد دروس مطابقة لهذا البحث حالياً.' : 'Aucun chapitre ne correspond à ce filtre.'}
                    </p>
                  </div>
                ) : (
                  branchSyllabusData.chapters.map((chap) => {
                    const numStr = String(chap.num).padStart(2, '0');
                    const hasAnyDoc = chap.courses.length + chap.exercises.length + chap.devoirs.length > 0;

                    const renderSlot = (slotTitleFr, slotTitleAr, slotColor, slotBg, SlotIcon, docList) => (
                      <div
                        style={{
                          background: 'var(--surface-1)',
                          border: `1px solid ${docList.length > 0 ? slotColor + '44' : 'var(--border)'}`,
                          borderRadius: '13px',
                          padding: '0.72rem 0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.48rem',
                          minWidth: 0,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.74rem', fontWeight: 800, color: slotColor, display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}>
                            <SlotIcon size={13} />
                            {isAr ? slotTitleAr : slotTitleFr}
                          </span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.08rem 0.42rem', borderRadius: '99px', background: slotBg, color: slotColor }}>
                            {docList.length}
                          </span>
                        </div>

                        {docList.length === 0 ? (
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-subtle)', fontStyle: 'italic', padding: '0.2rem 0' }}>
                            {isAr ? 'قريباً — في انتظار النشر' : 'À venir — non encore publié'}
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
                            {docList.map((doc) => (
                              <button
                                key={doc.id}
                                type="button"
                                onClick={() => navigate(`/vitrine/lesson/${doc.id}`)}
                                style={{
                                  width: '100%',
                                  textAlign: isAr ? 'right' : 'left',
                                  padding: '0.48rem 0.65rem',
                                  borderRadius: '9px',
                                  border: `1px solid ${slotColor}33`,
                                  background: slotBg,
                                  color: 'var(--text-main)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.45rem',
                                  fontSize: '0.79rem',
                                  fontWeight: 700,
                                  transition: 'transform 0.14s ease',
                                }}
                              >
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                                  {renderWithMath(doc.title)}
                                </span>
                                <span style={{ fontSize: '0.7rem', fontWeight: 800, color: slotColor, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                  {doc.hasSolutions && settings.showSolutionsPublic !== false && <CheckCircle2 size={11} />}
                                  {isAr ? 'فتح' : 'Ouvrir'}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );

                    return (
                      <div
                        key={chap.key}
                        style={{
                          background: 'var(--surface-2)',
                          border: hasAnyDoc ? '1.5px solid rgba(139, 146, 246, 0.32)' : '1px solid var(--border)',
                          borderRadius: '18px',
                          padding: isMobile ? '0.95rem' : '1.15rem 1.25rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.9rem',
                        }}
                      >
                        {/* Chapter Header with Official Number & Semester Badge */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
                            <span
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '11px',
                                background: hasAnyDoc ? 'var(--btn-primary-bg)' : 'var(--surface-1)',
                                border: hasAnyDoc ? 'none' : '1px solid var(--border)',
                                color: hasAnyDoc ? '#ffffff' : 'var(--text-muted)',
                                fontWeight: 900,
                                fontSize: '0.88rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {numStr}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <h4 style={{ margin: 0, fontSize: isMobile ? '0.96rem' : '1.05rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.35 }}>
                                {renderWithMath(isAr ? chap.titleAr : chap.titleFr)}
                              </h4>
                              <div style={{ fontSize: '0.73rem', color: 'var(--text-subtle)', marginTop: '2px', fontWeight: 600 }}>
                                {isAr ? chap.titleFr : chap.titleAr}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                            <span
                              style={{
                                padding: '0.2rem 0.62rem',
                                borderRadius: '99px',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                background: chap.semester === 'S2' ? 'var(--emerald-soft)' : 'var(--violet-soft)',
                                color: chap.semester === 'S2' ? 'var(--emerald)' : 'var(--violet)',
                              }}
                            >
                              {chap.semester === 'S2' ? (isAr ? 'الدورة الثانية' : 'Semestre 2') : (isAr ? 'الدورة الأولى' : 'Semestre 1')}
                            </span>
                          </div>
                        </div>

                        {/* 3 Official Slots per Chapter: Cours | Exercices | Devoirs */}
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                            gap: '0.7rem',
                          }}
                        >
                          {renderSlot('Cours & Résumé', 'الدرس والملخص', 'var(--violet)', 'var(--violet-soft)', BookOpen, chap.courses)}
                          {renderSlot("Série d'Exercices", 'سلسلة التمارين', 'var(--warning)', 'var(--warning-soft)', ClipboardList, chap.exercises)}
                          {renderSlot('Devoirs & Contrôles', 'الفروض المحروسة', 'var(--emerald)', 'var(--emerald-soft)', Award, chap.devoirs)}
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Approved resources for this level not yet assigned to a specific chapter */}
                {branchSyllabusData.unassigned.length > 0 && (
                  <div
                    style={{
                      marginTop: '0.5rem',
                      padding: '1rem 1.15rem',
                      borderRadius: '16px',
                      background: 'var(--surface-2)',
                      border: '1px dashed var(--border)',
                    }}
                  >
                    <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      {isAr ? 'وثائق وفروض عامة للمستوى' : 'Devoirs généraux & ressources complémentaires du niveau'}
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '0.75rem' }}>
                      {branchSyllabusData.unassigned.map((it) => {
                        const badgeMeta = DOC_TYPE_BADGES[it.docType] || DOC_TYPE_BADGES.course;
                        return (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => navigate(`/vitrine/lesson/${it.id}`)}
                            style={{
                              textAlign: isAr ? 'right' : 'left',
                              padding: '0.75rem 0.9rem',
                              borderRadius: '12px',
                              border: '1px solid var(--border)',
                              background: 'var(--surface-1)',
                              color: 'var(--text-main)',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.4rem',
                            }}
                          >
                            <span style={{ alignSelf: 'flex-start', padding: '0.16rem 0.5rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 800, background: badgeMeta.bg, color: badgeMeta.color }}>
                              {isAr ? badgeMeta.labelAr : badgeMeta.labelFr}
                            </span>
                            <span style={{ fontSize: '0.88rem', fontWeight: 800 }}>{renderWithMath(it.title)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isAdmin && (
                  <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/home-showcase')}
                      className="btn-outline"
                      style={{ padding: '0.5rem 1.05rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800, borderColor: 'var(--violet)', color: 'var(--violet)' }}
                    >
                      <Settings2 size={14} /> {isAr ? 'إسناد الدروس والتمارين والفروض من لوحة المدير' : 'Assigner des cours, séries et devoirs aux chapitres'}
                    </button>
                  </div>
                )}
              </div>
            ) : filteredItems.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem 1.25rem', color: 'var(--text-muted)' }}>
                <FolderOpen size={42} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
                <div style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--text-main)' }}>
                  {items.length === 0
                    ? (isAr ? 'لم يتم اعتماد محتوى عام للعرض بعد.' : 'Aucune ressource publique publiée pour le moment.')
                    : (isAr ? 'لا توجد وثائق مطابقة لهذا الاختيار.' : 'Aucun document ne correspond à ces critères.')}
                </div>
                <p style={{ fontSize: '0.84rem', marginTop: '0.35rem', maxWidth: '480px', marginInline: 'auto' }}>
                  {isAdmin
                    ? (isAr ? 'يمكنك الموافقة على الدروس والتمارين والفروض التي ترغب في إظهارها من صفحة إدارة الصفحة الرئيسية.' : "Approuvez des cours, séries d'exercices ou devoirs depuis l'espace d'administration.")
                    : (isAr ? 'جرّب اختيار شعبة أو فئة أخرى، أو قم بتسجيل الدخول لمتابعة برنامج قسمك.' : 'Essayez une autre filière ou connectez-vous pour accéder à votre espace.')}
                </p>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin/home-showcase')}
                    className="btn"
                    style={{ marginTop: '0.75rem', padding: '0.55rem 1.15rem', borderRadius: '10px', fontSize: '0.82rem' }}
                  >
                    <Settings2 size={15} /> {isAr ? 'فتح إدارة الصفحة الرئيسية' : "Gérer la page d'accueil"}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))', gap: '1rem' }}>
                {filteredItems.map((it) => {
                  const badgeMeta = DOC_TYPE_BADGES[it.docType] || DOC_TYPE_BADGES.course;
                  const branch = ALL_QUALIFIANT_BRANCHES.find(b => b.id === it.normalizedLevel);
                  return (
                    <article
                      key={it.id}
                      onClick={() => navigate(`/vitrine/lesson/${it.id}`)}
                      style={{
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        borderRadius: '18px',
                        padding: '1.15rem 1.2rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                        transition: 'transform 0.16s ease, border-color 0.16s ease',
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: badgeMeta.color }} />

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', paddingTop: '0.1rem' }}>
                        <span style={{ padding: '0.2rem 0.58rem', borderRadius: '7px', fontSize: '0.7rem', fontWeight: 800, background: badgeMeta.bg, color: badgeMeta.color }}>
                          {isAr ? badgeMeta.labelAr : badgeMeta.labelFr}
                        </span>
                        {branch && (
                          <span style={{ padding: '0.2rem 0.55rem', borderRadius: '7px', fontSize: '0.68rem', fontWeight: 700, background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                            {branch.short}
                          </span>
                        )}
                        {it.customBadge && (
                          <span style={{ padding: '0.2rem 0.55rem', borderRadius: '7px', fontSize: '0.68rem', fontWeight: 800, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                            {it.customBadge}
                          </span>
                        )}
                      </div>

                      <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.45 }}>
                        {renderWithMath(it.title)}
                      </h4>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', fontSize: '0.73rem', color: 'var(--text-subtle)', fontWeight: 600 }}>
                        {it.chapterNumber && <span>{isAr ? `الدرس ${it.chapterNumber}` : `Chap. ${it.chapterNumber}`}</span>}
                        {it.sectionCount > 0 && <span>{it.sectionCount} {isAr ? 'فقرات' : 'sections'}</span>}
                        {it.hasSolutions && settings.showSolutionsPublic !== false && (
                          <span style={{ color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 800 }}>
                            <CheckCircle2 size={12} /> {isAr ? 'مرفق بالتصحيح' : 'Corrigé inclus'}
                          </span>
                        )}
                      </div>

                      <div style={{ marginTop: 'auto', paddingTop: '0.75rem', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {it.teacher ? `Pr. ${it.teacher}` : (it.subject || 'Mathématiques')}
                        </span>
                        <span
                          style={{
                            padding: '0.32rem 0.72rem',
                            borderRadius: '9px',
                            background: 'var(--violet-soft)',
                            color: 'var(--violet)',
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            flexShrink: 0,
                          }}
                        >
                          <FileText size={13} />
                          <span>{isAr ? 'مطالعة' : 'Ouvrir'}</span>
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* ── CLEAN FOOTER ── */}
      <footer
        style={{
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-card)',
          padding: isMobile ? '1.35rem 1rem' : '1.75rem 2rem',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div style={{ maxWidth: '1320px', margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <LconqLogo size={26} iconOnly />
            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              L&apos;CONQ · {branding.profSchool || 'Mathématiques Lycée Qualifiant'} {branding.profCity ? `(${branding.profCity})` : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.8rem', fontWeight: 700 }}>
            <button
              type="button"
              onClick={() => navigate(user ? (isAdmin ? '/admin/dashboard' : '/dashboard') : '/login')}
              style={{ background: 'none', border: 'none', color: 'var(--violet)', fontWeight: 800, cursor: 'pointer' }}
            >
              {user ? (isAr ? 'لوحة التحكم' : 'Tableau de bord') : (isAr ? 'تسجيل الدخول' : 'Connexion Élève / Prof')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
