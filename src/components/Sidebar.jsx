import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, ClipboardList, Sparkles, FileText,
  BookMarked, Camera, GraduationCap, FileUp, Layers, Settings,
  Trophy, BookOpen, Sun, Moon, LogOut, Menu, X, ChevronLeft, ChevronRight,
  BrainCircuit, ArrowLeft, Award, Eye, Search, Zap, Globe, CalendarDays
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LconqLogo from './LconqLogo';
import { getLevelCycleId } from '../utils/levelHelpers';

function getMobileRouteMeta(pathname) {
  if (pathname === '/admin/dashboard') return { title: 'Tableau de bord', isRoot: true };
  if (pathname === '/admin/home-showcase') return { title: 'Page d’accueil', isRoot: false };
  if (pathname === '/dashboard') return { title: 'Accueil', isRoot: true };
  if (pathname === '/admin/lessons') return { title: 'Fiches & Cours', isRoot: true };
  if (pathname.startsWith('/admin/lessons/')) return { title: 'Édition fiche', isRoot: false };
  if (pathname.startsWith('/lessons/')) return { title: 'Lecteur de cours', isRoot: false };
  if (pathname === '/admin/national-exams' || pathname === '/national-exams') return { title: 'Examens Nationaux', isRoot: true };
  if (pathname === '/admin/logbook') return { title: 'Cahier de textes', isRoot: true };
  if (pathname === '/admin/annual-planning') return { title: 'Planification & Devoirs', isRoot: true };
  if (pathname === '/admin/classes') return { title: 'Classes & Élèves', isRoot: true };
  if (pathname.startsWith('/admin/classes/')) return { title: 'Détails de la classe', isRoot: false };
  if (pathname.startsWith('/admin/users/')) return { title: 'Dossier élève', isRoot: false };
  if (pathname.startsWith('/admin/ai-')) return { title: 'Générateur IA', isRoot: false };
  if (pathname === '/admin/exams') return { title: 'Banque QCM', isRoot: false };
  if (pathname.startsWith('/admin/exams/')) return { title: 'Édition examen', isRoot: false };
  if (pathname === '/admin/ebooks') return { title: 'E-Books', isRoot: false };
  if (pathname === '/admin/upload') return { title: 'Upload QCM', isRoot: false };
  if (pathname === '/admin/self-learning') return { title: 'Auto-Formation', isRoot: false };
  if (pathname === '/admin/settings') return { title: 'Paramètres', isRoot: false };
  if (pathname === '/levels') return { title: 'Niveaux & Cours', isRoot: true };
  if (pathname === '/scanner' || pathname === '/scan') return { title: 'Scanner OMR', isRoot: true };
  if (pathname === '/study/suites-numeriques') return { title: 'Suites Numériques', isRoot: false };
  if (pathname.startsWith('/study')) return { title: 'Révision SRS', isRoot: false };
  if (pathname.startsWith('/exam')) return { title: 'Examen Blanc', isRoot: false };
  if (pathname === '/ranking') return { title: 'Classement général', isRoot: false };
  if (pathname === '/schools' || pathname.startsWith('/schools/')) return { title: 'Concours & Écoles', isRoot: true };
  return { title: 'GAMACO', isRoot: true };
}

// ─── NAV ITEM COMPONENT ────────────────────────────────────────────────────────
const SidebarNavItem = ({ to, icon: Icon, label, collapsed, badge, badgeTone = 'amber' }) => {
  const badgeStyle =
    badgeTone === 'emerald'
      ? { background: 'rgba(16, 185, 129, 0.16)', color: 'var(--emerald)', border: '1px solid rgba(16, 185, 129, 0.35)' }
      : badgeTone === 'violet'
      ? { background: 'var(--violet-soft)', color: 'var(--violet)', border: '1px solid rgba(99, 102, 241, 0.3)' }
      : { background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: '#fff', boxShadow: '0 2px 6px rgba(245,158,11,0.25)' };

  return (
    <NavLink
      to={to}
      className={({ isActive }) => `sidebar-nav-item${isActive ? ' sidebar-nav-item--active' : ''}`}
      title={collapsed ? (badge ? `${label} (${badge})` : label) : undefined}
    >
      <span className="sidebar-nav-item__icon">
        <Icon size={17} />
      </span>
      {!collapsed && (
        <span
          className="sidebar-nav-item__label"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flex: 1,
            minWidth: 0,
            gap: '0.35rem',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
          {badge !== undefined && badge !== null && badge !== '' && (
            <span
              style={{
                fontSize: '0.58rem',
                fontWeight: 800,
                padding: '2px 6px',
                borderRadius: '999px',
                letterSpacing: '0.02em',
                flexShrink: 0,
                whiteSpace: 'nowrap',
                ...badgeStyle,
              }}
            >
              {badge}
            </span>
          )}
        </span>
      )}
    </NavLink>
  );
};

// ─── MAIN VERTICAL SIDEBAR COMPONENT ──────────────────────────────────────────
export default function Sidebar() {
  const {
    user, logout, theme, toggleTheme, eyeComfort, toggleEyeComfort, dueTodayCount,
    seasonsRegistry, primaryActiveSeasonId, activeSeason, isArchiveSeason,
    semesterMode, activeSemester, currentAcademicPeriod,
    setSelectedSeason, setSemesterMode, returnToActiveSeason,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [seasonPickerOpen, setSeasonPickerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMeta = getMobileRouteMeta(location.pathname);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('sidebar_collapsed', next ? '1' : '0'); } catch {}
      return next;
    });
  };

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Ctrl+B / Cmd+B shortcut to collapse or expand the rail
  useEffect(() => {
    const onShortcut = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const handleOpenCommandPalette = () => {
    setMobileOpen(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  };

  const handleLogout = () => { logout(); navigate('/login'); };
  const isStudent = user?.role === 'student';
  const isAdmin   = user?.role === 'admin' || user?.role === 'prof' || user?.role === 'teacher';

  const adminSections = [
    {
      title: 'Pilotage',
      items: [
        { to: '/admin/dashboard',     icon: LayoutDashboard, label: 'Tableau de bord' },
        { to: '/admin/home-showcase', icon: Globe,           label: 'Page d’accueil'  },
      ],
    },
    {
      title: 'Pédagogie & Classes',
      items: [
        { to: '/admin/classes',         icon: Users,         label: 'Classes'          },
        { to: '/admin/annual-planning', icon: CalendarDays,  label: 'Planification',   badge: '142-08', badgeTone: 'emerald' },
        { to: '/admin/logbook',         icon: ClipboardList, label: 'Cahier de textes' },
        { to: '/admin/lessons',         icon: FileText,      label: 'Fiches de cours'  },
        { to: '/levels',                icon: Layers,        label: 'Niveaux'          },
      ],
    },
    {
      title: 'Examens & Outils IA',
      items: [
        { to: '/admin/national-exams', icon: Award,        label: 'Examens Nationaux', badge: '2 Bac', badgeTone: 'amber' },
        { to: '/admin/exams',          icon: GraduationCap, label: 'Banque QCM'       },
        { to: '/admin/upload',         icon: FileUp,       label: 'Upload QCM'       },
        { to: '/admin/ai-generator',   icon: Sparkles,     label: 'Générateur IA'    },
        { to: '/admin/ebooks',         icon: BookMarked,   label: 'E-Books'          },
        { to: '/admin/self-learning',  icon: BrainCircuit, label: 'Auto-Formation'   },
        { to: '/scanner',              icon: Camera,       label: 'Scanner OMR'      },
      ],
    },
    {
      title: 'Système',
      items: [
        { to: '/admin/settings', icon: Settings, label: 'Paramètres' },
      ],
    },
  ];

  const cycleId = user?.level ? getLevelCycleId(user.level) : null;
  const is2BacOrUnset = !cycleId || cycleId === '2bac';
  const levelBadge = cycleId === '2bac' ? '2 Bac' : cycleId === '1bac' ? '1 Bac' : cycleId === 'tc' ? 'TC' : null;

  const studentSections = [
    {
      title: 'Mon Programme',
      items: [
        { to: '/dashboard', icon: LayoutDashboard, label: 'Accueil' },
        {
          to: '/levels',
          icon: Layers,
          label: 'Cours & Fiches',
          ...(levelBadge ? { badge: levelBadge, badgeTone: 'violet' } : {}),
        },
        ...(is2BacOrUnset
          ? [{ to: '/national-exams', icon: Award, label: 'Examens Nationaux', badge: '2 Bac', badgeTone: 'amber' }]
          : []),
      ],
    },
    {
      title: 'Entraînement & Progrès',
      items: [
        {
          to: '/study',
          icon: BookOpen,
          label: 'Révision SRS',
          ...(dueTodayCount > 0 ? { badge: dueTodayCount, badgeTone: 'emerald' } : {}),
        },
        { to: '/exam',    icon: Zap,    label: 'Examen Blanc' },
        { to: '/scanner', icon: Camera, label: 'Scanner OMR'  },
        { to: '/ranking', icon: Trophy, label: 'Classement'   },
        ...(!is2BacOrUnset
          ? [{ to: '/national-exams', icon: Award, label: 'Annales Bac', badge: '2 Bac', badgeTone: 'amber' }]
          : []),
      ],
    },
  ];

  const guestSections = [
    {
      title: 'Découvrir',
      items: [
        { to: '/national-exams', icon: Award,  label: 'Examens Nationaux', badge: '2 Bac', badgeTone: 'amber' },
        { to: '/levels',         icon: Layers, label: 'Niveaux & Cours'   },
        { to: '/scanner',        icon: Camera, label: 'Scanner OMR'       },
      ],
    },
  ];

  const sections = isAdmin ? adminSections : isStudent ? studentSections : guestSections;

  return (
    <>
      {/* Native-Feel Mobile Top App Bar (visible on <= 1024px) */}
      <div className="mobile-header">
        {!mobileMeta.isRoot ? (
          <button
            className="mobile-header__toggle"
            onClick={() => navigate(-1)}
            aria-label="Retour"
          >
            <ArrowLeft size={20} />
          </button>
        ) : (
          <button
            className="mobile-header__toggle"
            onClick={() => setMobileOpen(v => !v)}
            aria-label="Menu"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}

        <div
          className="mobile-header__title-wrap"
          onClick={() => mobileMeta.isRoot && navigate(isAdmin ? '/admin/dashboard' : '/dashboard')}
        >
          <span className="mobile-header__title">{mobileMeta.title}</span>
          <span className="mobile-header__subtitle">GAMACO</span>
        </div>

        <div className="mobile-header__actions">
          <button
            className={`mobile-header__icon-btn${eyeComfort ? ' mobile-header__icon-btn--active' : ''}`}
            onClick={toggleEyeComfort}
            aria-label={eyeComfort ? 'Désactiver le confort oculaire' : 'Activer le confort oculaire'}
            title={eyeComfort ? 'Confort oculaire activé' : 'Confort oculaire (filtre doux)'}
          >
            <Eye size={17} />
          </button>
          <button className="mobile-header__icon-btn" onClick={toggleTheme} aria-label="Changer de thème">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </div>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div className="mobile-backdrop" onClick={() => setMobileOpen(false)} />
      )}

      {/* Vertical Fixed Sidebar */}
      <aside className={`sidebar${collapsed ? ' sidebar--collapsed' : ''}${mobileOpen ? ' sidebar--mobile-open' : ''}`}>
        
        {/* Sidebar Header: Logo & Collapse Button */}
        <div className="sidebar__header">
          <div className="sidebar__logo" onClick={() => navigate(isAdmin ? '/admin/dashboard' : '/dashboard')} title="L'CONQ">
            <LconqLogo size={30} textSize={collapsed ? '0' : '1.1rem'} />
          </div>
          <button
            className="sidebar__collapse-btn"
            onClick={toggleCollapsed}
            title={`${collapsed ? 'Déplier' : 'Réduire'} la barre (Ctrl+B)`}
            aria-label={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        {/* Command Palette Quick Search Trigger */}
        <button
          type="button"
          className="sidebar__search-btn"
          onClick={handleOpenCommandPalette}
          title="Recherche rapide (Ctrl+K)"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Search size={14} />
            {!collapsed && <span>Accès rapide...</span>}
          </span>
          {!collapsed && <kbd className="sidebar__kbd">Ctrl K</kbd>}
        </button>

        {/* Global Academic Season & Semester Switcher (Admin/Prof) */}
        {isAdmin && activeSeason && (
          <div style={{ padding: collapsed ? '0.25rem 0.45rem' : '0.25rem 0.75rem 0.4rem', position: 'relative' }}>
            <button
              type="button"
              onClick={() => setSeasonPickerOpen((v) => !v)}
              title={`Saison ${activeSeason} · ${activeSemester === 'all' ? 'S1+S2' : activeSemester}${semesterMode === 'auto' ? ' (Auto)' : ''}`}
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.32rem',
                padding: collapsed ? '0.48rem 0' : '0.5rem 0.65rem',
                alignItems: collapsed ? 'center' : 'stretch',
                borderRadius: '11px',
                border: `1px solid ${isArchiveSeason ? 'rgba(245, 158, 11, 0.5)' : 'var(--border)'}`,
                background: isArchiveSeason ? 'rgba(245, 158, 11, 0.1)' : 'var(--surface-2, var(--bg-glass))',
                color: 'var(--text-main)',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: collapsed ? 'center' : 'space-between', gap: '0.35rem', width: '100%' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', fontWeight: 800, color: isArchiveSeason ? '#d97706' : 'var(--text-main)' }}>
                  <CalendarDays size={14} color={isArchiveSeason ? '#d97706' : 'var(--violet)'} />
                  {!collapsed && <span>{activeSeason}</span>}
                </span>
                {!collapsed && (
                  <span style={{
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    padding: '1.5px 6px',
                    borderRadius: '999px',
                    background: isArchiveSeason
                      ? 'rgba(245, 158, 11, 0.2)'
                      : activeSemester === 'S2'
                        ? 'rgba(16, 185, 129, 0.16)'
                        : 'var(--violet-soft)',
                    color: isArchiveSeason
                      ? '#b45309'
                      : activeSemester === 'S2'
                        ? 'var(--emerald)'
                        : 'var(--violet)',
                  }}>
                    {isArchiveSeason
                      ? 'Archive'
                      : activeSemester === 'all'
                        ? 'S1+S2'
                        : `${activeSemester}${semesterMode === 'auto' ? ' · Auto' : ''}`}
                  </span>
                )}
              </div>

              {!collapsed && currentAcademicPeriod && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.63rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    <span>
                      {currentAcademicPeriod.phase === 'mid_year_break'
                        ? 'Vacances mi-année'
                        : `Sem. ${currentAcademicPeriod.weekInSemester}/${currentAcademicPeriod.totalWeeksInSemester}`}
                    </span>
                    <span>{currentAcademicPeriod.progressPct}%</span>
                  </div>
                  <div style={{ height: 4, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
                    <div style={{
                      width: `${currentAcademicPeriod.progressPct}%`,
                      height: '100%',
                      borderRadius: 99,
                      background: isArchiveSeason
                        ? '#f59e0b'
                        : activeSemester === 'S2'
                          ? 'var(--emerald)'
                          : 'var(--violet)',
                      transition: 'width 0.3s ease',
                    }} />
                  </div>
                </div>
              )}
            </button>

            {/* Quick Season & Semester Popover */}
            {seasonPickerOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  marginTop: '0.4rem',
                  padding: '0.65rem',
                  borderRadius: '12px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  boxShadow: '0 12px 30px rgba(0,0,0,0.18)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                  position: collapsed ? 'fixed' : 'relative',
                  left: collapsed ? '74px' : undefined,
                  top: collapsed ? '110px' : undefined,
                  width: collapsed ? '220px' : '100%',
                  zIndex: 1200,
                }}
              >
                <div>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '0.28rem' }}>
                    Saison scolaire
                  </div>
                  <select
                    value={activeSeason}
                    onChange={(e) => {
                      setSelectedSeason(e.target.value);
                    }}
                    style={{
                      width: '100%',
                      padding: '0.38rem 0.5rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-base)',
                      color: 'var(--text-main)',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {(seasonsRegistry?.yearIds || [activeSeason]).map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}{yr === primaryActiveSeasonId ? ' (Active)' : yr < primaryActiveSeasonId ? ' (Archive)' : ' (À venir)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '0.28rem' }}>
                    Semestre affiché
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '3px' }}>
                    {[
                      { id: 'auto', label: 'Auto' },
                      { id: 'S1', label: 'S1' },
                      { id: 'S2', label: 'S2' },
                      { id: 'all', label: 'Tout' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSemesterMode(opt.id)}
                        style={{
                          padding: '0.28rem 0.2rem',
                          borderRadius: '7px',
                          border: `1px solid ${semesterMode === opt.id ? 'var(--violet)' : 'var(--border)'}`,
                          background: semesterMode === opt.id ? 'var(--violet-soft)' : 'var(--bg-base)',
                          color: semesterMode === opt.id ? 'var(--violet)' : 'var(--text-muted)',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.35rem', paddingTop: '0.15rem', borderTop: '1px solid var(--border)' }}>
                  {isArchiveSeason && (
                    <button
                      type="button"
                      onClick={() => {
                        returnToActiveSeason();
                        setSeasonPickerOpen(false);
                      }}
                      style={{
                        flex: 1,
                        padding: '0.32rem 0.45rem',
                        borderRadius: '7px',
                        border: 'none',
                        background: '#f59e0b',
                        color: '#fff',
                        fontSize: '0.68rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Retour {primaryActiveSeasonId}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSeasonPickerOpen(false);
                      navigate('/admin/settings?tab=seasons');
                    }}
                    style={{
                      flex: 1,
                      padding: '0.32rem 0.45rem',
                      borderRadius: '7px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-base)',
                      color: 'var(--text-main)',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Gérer saisons
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Categorized Nav Sections */}
        <nav className="sidebar__nav" onClick={() => setMobileOpen(false)}>
          {sections.map((section, idx) => (
            <div key={section.title} style={{ display: 'flex', flexDirection: 'column', gap: '0.16rem' }}>
              {collapsed ? (
                idx > 0 && <div className="sidebar__divider" />
              ) : (
                <div className="sidebar__section-label">{section.title}</div>
              )}
              {section.items.map((link) => (
                <SidebarNavItem
                  key={link.to}
                  to={link.to}
                  icon={link.icon}
                  label={link.label}
                  badge={link.badge}
                  badgeTone={link.badgeTone}
                  collapsed={collapsed}
                />
              ))}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: User Card + Compact 3-Action Dock */}
        <div className="sidebar__footer">
          {user && (
            <div
              className="sidebar__user"
              title={`${user.name}${user.className ? ` • ${user.className}` : ''}`}
              onClick={() => navigate(isAdmin ? '/admin/settings' : '/dashboard')}
              style={{ cursor: 'pointer' }}
            >
              <div className="sidebar__avatar">
                {user.name?.[0]?.toUpperCase() || 'P'}
              </div>
              {!collapsed && (
                <div className="sidebar__user-info">
                  <div className="sidebar__user-name">{user.name}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px', flexWrap: 'wrap' }}>
                    <span className={`badge ${isAdmin ? 'badge-emerald' : 'badge-free'}`} style={{ fontSize: '0.6rem', padding: '1px 6px' }}>
                      {isAdmin ? 'Professeur' : (user.className || 'Élève')}
                    </span>
                    {isStudent && Number(user.xp) > 0 && (
                      <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--violet)' }}>
                        {user.xp} XP
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact 3-Action Icon Toolbar */}
          <div className="sidebar__footer-actions">
            <button
              className={`sidebar__footer-btn${eyeComfort ? ' sidebar__footer-btn--active' : ''}`}
              onClick={toggleEyeComfort}
              title={eyeComfort ? 'Désactiver le confort oculaire' : 'Activer le confort oculaire'}
              aria-label="Confort oculaire"
            >
              <Eye size={16} />
              {!collapsed && <span>Confort</span>}
            </button>

            <button
              className="sidebar__footer-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Passer au mode clair' : 'Passer au mode sombre'}
              aria-label="Changer de thème"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              {!collapsed && <span>{theme === 'dark' ? 'Clair' : 'Sombre'}</span>}
            </button>

            {user && (
              <button
                className="sidebar__footer-btn sidebar__footer-btn--danger"
                onClick={handleLogout}
                title="Déconnexion"
                aria-label="Déconnexion"
              >
                <LogOut size={16} />
                {!collapsed && <span>Quitter</span>}
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
