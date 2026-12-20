import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, ClipboardList, Sparkles, FileText,
  BookMarked, Camera, GraduationCap, FileUp, Layers, Settings,
  Trophy, BookOpen, Sun, Moon, LogOut, Menu, X, ChevronLeft, ChevronRight,
  BrainCircuit, ArrowLeft, Award, Eye
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import LconqLogo from './LconqLogo';
import { getLevelCycleId } from '../utils/levelHelpers';

function getMobileRouteMeta(pathname) {
  if (pathname === '/admin/dashboard') return { title: 'Tableau de bord', isRoot: true };
  if (pathname === '/dashboard') return { title: 'Accueil', isRoot: true };
  if (pathname === '/admin/lessons') return { title: 'Fiches & Cours', isRoot: true };
  if (pathname.startsWith('/admin/lessons/')) return { title: 'Édition fiche', isRoot: false };
  if (pathname.startsWith('/lessons/')) return { title: 'Lecteur de cours', isRoot: false };
  if (pathname === '/admin/national-exams' || pathname === '/national-exams') return { title: 'Examens Nationaux', isRoot: true };
  if (pathname === '/admin/logbook') return { title: 'Cahier de textes', isRoot: true };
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
const SidebarNavItem = ({ to, icon: Icon, label, collapsed, badge }) => (
  <NavLink
    to={to}
    className={({ isActive }) => `sidebar-nav-item${isActive ? ' sidebar-nav-item--active' : ''}`}
    title={collapsed ? label : undefined}
  >
    <span className="sidebar-nav-item__icon">
      <Icon size={19} />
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
        {badge && (
          <span
            style={{
              fontSize: '0.58rem',
              fontWeight: 800,
              padding: '2px 6px',
              borderRadius: '999px',
              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              color: '#fff',
              letterSpacing: '0.02em',
              boxShadow: '0 2px 6px rgba(245,158,11,0.25)',
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            {badge}
          </span>
        )}
      </span>
    )}
  </NavLink>
);

// ─── MAIN VERTICAL SIDEBAR COMPONENT ──────────────────────────────────────────
export default function Sidebar() {
  const { user, logout, theme, toggleTheme, eyeComfort, toggleEyeComfort } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMeta = getMobileRouteMeta(location.pathname);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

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

  const handleLogout = () => { logout(); navigate('/login'); };
  const isStudent = user?.role === 'student';
  const isAdmin   = user?.role === 'admin' || user?.role === 'prof' || user?.role === 'teacher';

  const adminLinks = [
    { to: '/admin/dashboard',      icon: LayoutDashboard, label: 'Tableau de bord'   },
    { to: '/admin/national-exams', icon: Award,           label: 'Examens Nationaux', badge: '2 Bac' },
    { to: '/admin/lessons',        icon: FileText,        label: 'Fiches de cours'   },
    { to: '/admin/classes',        icon: Users,           label: 'Classes'           },
    { to: '/admin/logbook',        icon: ClipboardList,   label: 'Cahier de textes'  },
    { to: '/admin/ai-generator',   icon: Sparkles,        label: 'Générateur IA'     },
    { to: '/admin/exams',          icon: GraduationCap,   label: 'Banque QCM'        },
    { to: '/admin/upload',         icon: FileUp,          label: 'Upload QCM'        },
    { to: '/scanner',              icon: Camera,          label: 'Scanner OMR'       },
    { to: '/admin/ebooks',         icon: BookMarked,      label: 'E-Books'           },
    { to: '/levels',               icon: Layers,          label: 'Niveaux'           },
    { to: '/admin/self-learning',  icon: BrainCircuit,    label: 'Auto-Formation'    },
    { to: '/admin/settings',       icon: Settings,        label: 'Paramètres'        },
  ];

  const is2BacOrUnset = !user?.level || getLevelCycleId(user.level) === '2bac';

  const studentLinks = [
    { to: '/dashboard',      icon: LayoutDashboard, label: 'Accueil'           },
    ...(is2BacOrUnset
      ? [{ to: '/national-exams', icon: Award, label: 'Examens Nationaux', badge: '2 Bac' }]
      : []),
    { to: '/levels',         icon: Layers,          label: 'Cours'             },
    { to: '/scanner',        icon: Camera,          label: 'Scanner'           },
    { to: '/study',          icon: BookOpen,        label: 'Révision'          },
    { to: '/ranking',        icon: Trophy,          label: 'Classement'        },
    ...(!is2BacOrUnset
      ? [{ to: '/national-exams', icon: Award, label: 'Annales Bac', badge: '2 Bac' }]
      : []),
  ];

  const guestLinks = [
    { to: '/national-exams', icon: Award,           label: 'Examens Nationaux', badge: '2 Bac' },
    { to: '/levels',         icon: Layers,          label: 'Niveaux & Cours'   },
    { to: '/scanner',        icon: Camera,          label: 'Scanner OMR'       },
  ];

  const links = isAdmin ? adminLinks : isStudent ? studentLinks : guestLinks;

  return (
    <>
      {/* Native-Feel Mobile Top App Bar (visible on <= 768px) */}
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
          <div className="sidebar__logo" onClick={() => navigate('/')} title="L'CONQ">
            <LconqLogo size={32} textSize={collapsed ? '0' : '1.15rem'} />
          </div>
          <button
            className="sidebar__collapse-btn"
            onClick={() => setCollapsed(v => !v)}
            title={collapsed ? 'Déplier la barre' : 'Réduire la barre'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {/* Sidebar Nav Items */}
        <nav className="sidebar__nav" onClick={() => setMobileOpen(false)}>
          {links.map(link => (
            <SidebarNavItem
              key={link.to}
              to={link.to}
              icon={link.icon}
              label={link.label}
              badge={link.badge}
              collapsed={collapsed}
            />
          ))}
        </nav>

        {/* Sidebar Footer: User Profile, Theme & Logout */}
        <div className="sidebar__footer">
          {/* User Info Card */}
          {user && (
            <div className="sidebar__user" title={user.name}>
              <div className="sidebar__avatar">
                {user.name?.[0]?.toUpperCase() || 'P'}
              </div>
              {!collapsed && (
                <div className="sidebar__user-info">
                  <div className="sidebar__user-name">{user.name}</div>
                  <span className={`badge ${isAdmin ? 'badge-emerald' : 'badge-free'}`}>
                    {isAdmin ? 'Professeur' : 'Élève'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Quick Actions Row */}
          <div className="sidebar__footer-actions">
            <button
              className="sidebar__footer-btn"
              onClick={toggleEyeComfort}
              title={eyeComfort ? 'Désactiver le confort oculaire' : 'Activer le confort oculaire'}
              style={eyeComfort ? { color: 'var(--emerald)', background: 'var(--emerald-soft)' } : undefined}
            >
              <Eye size={17} />
              {!collapsed && <span>{eyeComfort ? 'Confort actif' : 'Confort oculaire'}</span>}
            </button>

            <button
              className="sidebar__footer-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              {!collapsed && <span>{theme === 'dark' ? 'Mode clair' : 'Mode sombre'}</span>}
            </button>

            {user && (
              <button
                className="sidebar__footer-btn sidebar__footer-btn--danger"
                onClick={handleLogout}
                title="Déconnexion"
              >
                <LogOut size={17} />
                {!collapsed && <span>Déconnexion</span>}
              </button>
            )}
          </div>
        </div>

      </aside>
    </>
  );
}
