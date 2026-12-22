// src/pages/AdminHomeManager.jsx
// Dedicated Director Workspace for Curating & Approving Public Home Page Content
// (Courses, Exercise Series, Supervised Devoirs) and Public Showcase Settings.

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Globe, CheckCircle2, XCircle, Star, Search, Settings2,
  BookOpen, Layers, Award, ExternalLink, Loader2, Save,
  SlidersHorizontal, CheckCheck, Eye, RotateCcw, Sparkles, X
} from 'lucide-react';
import {
  ALL_QUALIFIANT_BRANCHES,
  classifyShowcaseCategory,
  getAdminHomeShowcase,
  saveHomeShowcaseApprovals,
  saveHomeShowcaseSettings,
} from '../services/homeShowcaseService';
import { renderWithMath } from '../utils/mathRenderer';
import useIsMobile from '../hooks/useIsMobile';

const CATEGORY_TABS = [
  { id: 'all', label: 'Tous les documents', icon: SlidersHorizontal },
  { id: 'course', label: 'Cours & Résumés', icon: BookOpen },
  { id: 'exercises', label: "Séries d'exercices", icon: Layers },
  { id: 'devoir', label: 'Devoirs & Examens', icon: Award },
];

const DOC_BADGES = {
  devoir_prime: { label: 'DEVOIR PRIME ⭐', color: '#D97706', bg: 'rgba(223, 170, 86, 0.14)' },
  homework:     { label: 'Devoir surveillé', color: '#DF717A', bg: 'rgba(223, 113, 122, 0.14)' },
  national:     { label: 'Examen National', color: '#9893E6', bg: 'rgba(152, 147, 230, 0.14)' },
  concours:     { label: 'Concours', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  exercises:    { label: "Série d'exercices", color: '#DFAA56', bg: 'rgba(223, 170, 86, 0.14)' },
  summary:      { label: 'Résumé', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  ebook:        { label: 'E-Book', color: '#6EB0EC', bg: 'rgba(110, 176, 236, 0.14)' },
  course:       { label: 'Cours', color: '#8B92F6', bg: 'rgba(139, 146, 246, 0.14)' },
};

export default function AdminHomeManager() {
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [settings, setSettings] = useState({
    heroTitle: '',
    heroTitleAr: '',
    heroSubtitle: '',
    heroSubtitleAr: '',
    announcementText: '',
    showSolutionsPublic: true,
    showStatsBanner: true,
    allowPublicPdf: true,
  });

  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | 'course' | 'exercises' | 'devoir'
  const [approvalFilter, setApprovalFilter] = useState('all'); // 'all' | 'approved' | 'pending'
  const [levelFilter, setLevelFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [savingId, setSavingId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [toast, setToast] = useState('');
  const [editingMetaId, setEditingMetaId] = useState(null);
  const [metaDraft, setMetaDraft] = useState({ displayOrder: 100, customBadge: '', customTitle: '', level: '' });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2600);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await getAdminHomeShowcase();
      setItems(res.items || []);
      if (res.settings) setSettings(prev => ({ ...prev, ...res.settings }));
    } catch (err) {
      console.error('[AdminHomeManager] Load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const stats = useMemo(() => {
    const approved = items.filter(it => it.isApproved);
    return {
      approvedTotal: approved.length,
      approvedCourses: approved.filter(it => it.category === 'course').length,
      approvedExercises: approved.filter(it => it.category === 'exercises').length,
      approvedDevoirs: approved.filter(it => it.category === 'devoir').length,
      featuredCount: approved.filter(it => it.isFeatured).length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter(it => {
      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;
      if (approvalFilter === 'approved' && !it.isApproved) return false;
      if (approvalFilter === 'pending' && it.isApproved) return false;
      if (levelFilter !== 'all' && it.normalizedLevel !== levelFilter) return false;
      if (q) {
        const hay = `${it.title || ''} ${it.customTitle || ''} ${it.teacher || ''} ${it.docType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryFilter, approvalFilter, levelFilter, searchTerm]);

  const handleToggleApprove = async (item) => {
    const nextApproved = !item.isApproved;
    setSavingId(item.id);
    setItems(prev => prev.map(x => (x.id === item.id ? { ...x, isApproved: nextApproved } : x)));
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: item.normalizedLevel || item.level,
        category: item.category || classifyShowcaseCategory(item.docType),
        docType: item.docType,
        isApproved: nextApproved,
        isFeatured: nextApproved ? item.isFeatured : false,
        displayOrder: item.displayOrder ?? 100,
        customTitle: item.customTitle || '',
        customBadge: item.customBadge || '',
      });
      showToast(nextApproved ? 'Publié sur la page d’accueil ✓' : 'Retiré de la page d’accueil');
    } catch (err) {
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, isApproved: !nextApproved } : x)));
      showToast(err?.message || 'Erreur lors de la mise à jour');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleFeatured = async (item) => {
    const nextFeatured = !item.isFeatured;
    const nextApproved = nextFeatured ? true : item.isApproved;
    setSavingId(item.id);
    setItems(prev => prev.map(x => (x.id === item.id ? { ...x, isFeatured: nextFeatured, isApproved: nextApproved } : x)));
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: item.normalizedLevel || item.level,
        category: item.category || classifyShowcaseCategory(item.docType),
        docType: item.docType,
        isApproved: nextApproved,
        isFeatured: nextFeatured,
        displayOrder: item.displayOrder ?? 100,
        customTitle: item.customTitle || '',
        customBadge: item.customBadge || '',
      });
      showToast(nextFeatured ? 'Épinglé À la une ⭐' : 'Retiré des favoris');
    } catch (err) {
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, isFeatured: !nextFeatured } : x)));
      showToast(err?.message || 'Erreur lors de la mise à jour');
    } finally {
      setSavingId(null);
    }
  };

  const handleOpenMetaEdit = (item) => {
    setEditingMetaId(item.id);
    setMetaDraft({
      displayOrder: item.displayOrder ?? 100,
      customBadge: item.customBadge || '',
      customTitle: item.customTitle || '',
      level: item.normalizedLevel || item.level || 'common_core_sci',
    });
  };

  const handleSaveMeta = async (item) => {
    setSavingId(item.id);
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: metaDraft.level,
        category: item.category || classifyShowcaseCategory(item.docType),
        docType: item.docType,
        isApproved: item.isApproved,
        isFeatured: item.isFeatured,
        displayOrder: Number(metaDraft.displayOrder) || 100,
        customTitle: metaDraft.customTitle,
        customBadge: metaDraft.customBadge,
      });
      setItems(prev =>
        prev.map(x =>
          x.id === item.id
            ? {
                ...x,
                level: metaDraft.level,
                normalizedLevel: metaDraft.level,
                displayOrder: Number(metaDraft.displayOrder) || 100,
                customTitle: metaDraft.customTitle,
                customBadge: metaDraft.customBadge,
              }
            : x
        )
      );
      setEditingMetaId(null);
      showToast('Options de vitrine enregistrées ✓');
    } catch (err) {
      showToast(err?.message || 'Erreur de sauvegarde');
    } finally {
      setSavingId(null);
    }
  };

  const handleBulkApproval = async (approveState) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const selectedSet = new Set(selectedIds);
      const updates = items
        .filter(it => selectedSet.has(it.id))
        .map(it => ({
          lessonId: it.id,
          level: it.normalizedLevel || it.level,
          category: it.category || classifyShowcaseCategory(it.docType),
          docType: it.docType,
          isApproved: approveState,
          isFeatured: approveState ? it.isFeatured : false,
          displayOrder: it.displayOrder ?? 100,
          customTitle: it.customTitle || '',
          customBadge: it.customBadge || '',
        }));
      await saveHomeShowcaseApprovals({ updates });
      setItems(prev =>
        prev.map(it =>
          selectedSet.has(it.id)
            ? { ...it, isApproved: approveState, isFeatured: approveState ? it.isFeatured : false }
            : it
        )
      );
      setSelectedIds([]);
      showToast(approveState ? `${updates.length} document(s) approuvé(s) ✓` : `${updates.length} document(s) masqué(s)`);
    } catch (err) {
      showToast(err?.message || 'Erreur groupée');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      await saveHomeShowcaseSettings(settings);
      setSettingsOpen(false);
      showToast('Paramètres de la page d’accueil enregistrés ✓');
    } catch (err) {
      showToast(err?.message || 'Erreur d’enregistrement');
    } finally {
      setSavingSettings(false);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const allFilteredSelected = filteredItems.length > 0 && filteredItems.every(it => selectedIds.includes(it.id));

  return (
    <div style={{ maxWidth: '1260px', margin: '0 auto', paddingBottom: isMobile ? '6rem' : '3rem' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '14px',
                background: 'var(--btn-primary-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <Globe size={22} />
            </div>
            <h1 style={{ margin: 0, fontSize: isMobile ? '1.35rem' : '1.75rem', fontWeight: 900, color: 'var(--text-main)' }}>
              Gestion de la Page d&apos;Accueil Visiteur
            </h1>
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)' }}>
            Sélectionnez et approuvez les cours, séries d&apos;exercices et devoirs qui s&apos;affichent publiquement par niveau du Lycée Qualifiant.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={fetchData}
            className="btn-outline"
            style={{ padding: '0.55rem 0.95rem', borderRadius: '11px', fontSize: '0.82rem', fontWeight: 700 }}
          >
            <RotateCcw size={15} /> Actualiser
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="btn-outline"
            style={{ padding: '0.55rem 0.95rem', borderRadius: '11px', fontSize: '0.82rem', fontWeight: 800, borderColor: 'var(--violet)', color: 'var(--violet)' }}
          >
            <Settings2 size={15} /> Textes &amp; Options Vitrine
          </button>

          <button
            type="button"
            onClick={() => window.open('/', '_blank')}
            className="btn"
            style={{ padding: '0.55rem 1.15rem', borderRadius: '11px', fontSize: '0.84rem', fontWeight: 800 }}
          >
            <ExternalLink size={15} /> Voir la Page Visiteur (/)
          </button>
        </div>
      </header>

      {/* Live KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(5, 1fr)',
          gap: '0.85rem',
          marginBottom: '1.35rem',
        }}
      >
        {[
          { label: 'Total Publiés', val: stats.approvedTotal, color: 'var(--emerald)', bg: 'var(--emerald-soft)', icon: CheckCircle2 },
          { label: 'Cours & Résumés', val: stats.approvedCourses, color: 'var(--violet)', bg: 'var(--violet-soft)', icon: BookOpen },
          { label: 'Séries Exercices', val: stats.approvedExercises, color: 'var(--warning)', bg: 'var(--warning-soft)', icon: Layers },
          { label: 'Devoirs & Examens', val: stats.approvedDevoirs, color: 'var(--sky, #6EB0EC)', bg: 'var(--sky-soft, rgba(110,176,236,0.12))', icon: Award },
          { label: 'À la une', val: stats.featuredCount, color: 'var(--rose, #D984A7)', bg: 'var(--rose-soft, rgba(217,132,167,0.12))', icon: Star },
        ].map((st, idx) => {
          const Icon = st.icon;
          return (
            <div
              key={idx}
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: '16px',
                padding: '0.95rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div style={{ width: '38px', height: '38px', borderRadius: '11px', background: st.bg, color: st.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={18} />
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>{st.label}</div>
                <div style={{ fontSize: '1.3rem', fontWeight: 900, color: 'var(--text-main)' }}>{loading ? '—' : st.val}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter & Search Dock */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '18px',
          padding: '1rem 1.1rem',
          boxShadow: 'var(--shadow-card)',
          marginBottom: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '2 1 240px', minWidth: '210px' }}>
            <Search size={15} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="input-control"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Rechercher un cours, série, devoir..."
              style={{ width: '100%', paddingLeft: '2.35rem' }}
            />
          </div>

          <select
            value={levelFilter}
            onChange={e => setLevelFilter(e.target.value)}
            className="input-control"
            style={{ flex: '1 1 190px' }}
          >
            <option value="all">Tous les niveaux (Lycée)</option>
            {ALL_QUALIFIANT_BRANCHES.map(b => (
              <option key={b.id} value={b.id}>{b.labelFr}</option>
            ))}
          </select>

          <select
            value={approvalFilter}
            onChange={e => setApprovalFilter(e.target.value)}
            className="input-control"
            style={{ flex: '1 1 160px' }}
          >
            <option value="all">Tous statuts</option>
            <option value="approved">✓ Approuvés (Publics)</option>
            <option value="pending">○ En attente / Masqués</option>
          </select>
        </div>

        {/* Category Pills + Select All */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
          <div style={{ display: 'flex', gap: '0.45rem', overflowX: 'auto', scrollbarWidth: 'none' }}>
            {CATEGORY_TABS.map(tab => {
              const active = categoryFilter === tab.id;
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  style={{
                    padding: '0.4rem 0.85rem',
                    borderRadius: '99px',
                    border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                    background: active ? 'var(--violet-soft)' : 'var(--surface-2)',
                    color: active ? 'var(--violet)' : 'var(--text-muted)',
                    fontSize: '0.78rem',
                    fontWeight: active ? 800 : 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  <TabIcon size={14} /> {tab.label}
                </button>
              );
            })}
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={() => {
                if (allFilteredSelected) {
                  setSelectedIds([]);
                } else {
                  setSelectedIds(filteredItems.map(it => it.id));
                }
              }}
              style={{ width: '16px', height: '16px', accentColor: 'var(--violet)' }}
            />
            <span>Tout sélectionner ({filteredItems.length})</span>
          </label>
        </div>
      </div>

      {/* Bulk Action Strip */}
      {selectedIds.length > 0 && (
        <div
          style={{
            marginBottom: '1.15rem',
            padding: '0.75rem 1rem',
            borderRadius: '14px',
            background: 'var(--surface-1)',
            border: '1.5px solid var(--violet)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-main)' }}>
            {selectedIds.length} document{selectedIds.length > 1 ? 's' : ''} sélectionné{selectedIds.length > 1 ? 's' : ''}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulkApproval(true)}
              className="btn"
              style={{ padding: '0.45rem 0.95rem', borderRadius: '9px', fontSize: '0.8rem', background: 'var(--emerald)' }}
            >
              <CheckCheck size={14} /> Approuver et publier
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => handleBulkApproval(false)}
              className="btn-outline"
              style={{ padding: '0.45rem 0.95rem', borderRadius: '9px', fontSize: '0.8rem', color: 'var(--danger)', borderColor: 'rgba(223,113,122,0.4)' }}
            >
              <XCircle size={14} /> Retirer de l&apos;accueil
            </button>
          </div>
        </div>
      )}

      {/* Items Approval List */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="skeleton-card" style={{ height: '92px' }}>
              <div className="skeleton-line skeleton-shimmer" style={{ height: '18px', width: '40%', marginBottom: '0.6rem' }} />
              <div className="skeleton-line skeleton-shimmer" style={{ height: '14px', width: '70%' }} />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px dashed var(--border)',
            borderRadius: '18px',
            padding: '3rem 1.5rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
          }}
        >
          <Sparkles size={34} style={{ opacity: 0.35, marginBottom: '0.6rem' }} />
          <p style={{ margin: 0, fontWeight: 700 }}>Aucun document ne correspond à ces filtres.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredItems.map(item => {
            const badge = DOC_BADGES[item.docType] || DOC_BADGES.course;
            const branch = ALL_QUALIFIANT_BRANCHES.find(b => b.id === item.normalizedLevel);
            const isSaving = savingId === item.id;
            const isEditingMeta = editingMetaId === item.id;
            const isChecked = selectedIds.includes(item.id);

            return (
              <div
                key={item.id}
                style={{
                  background: item.isApproved ? 'var(--bg-card)' : 'var(--surface-2)',
                  border: item.isApproved ? '1.5px solid rgba(82, 193, 158, 0.38)' : '1px solid var(--border)',
                  borderRadius: '16px',
                  padding: isMobile ? '0.9rem' : '1rem 1.25rem',
                  boxShadow: 'var(--shadow-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
                  {/* Left: Checkbox + Info */}
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.8rem', flex: '1 1 320px', minWidth: 0 }}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(item.id)}
                      style={{ marginTop: '4px', width: '17px', height: '17px', accentColor: 'var(--violet)', cursor: 'pointer', flexShrink: 0 }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                        <span style={{ padding: '0.16rem 0.55rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 800, background: badge.bg, color: badge.color }}>
                          {badge.label}
                        </span>
                        <span style={{ padding: '0.16rem 0.55rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 700, background: 'var(--surface-1)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                          {branch ? branch.short : item.normalizedLevel}
                        </span>
                        {item.customBadge && (
                          <span style={{ padding: '0.16rem 0.55rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 800, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                            {item.customBadge}
                          </span>
                        )}
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-subtle)', fontWeight: 700 }}>
                          Ordre #{item.displayOrder ?? 100}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.4 }}>
                        {renderWithMath(item.customTitle || item.title)}
                      </div>
                      {item.customTitle && item.customTitle !== item.title && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-subtle)', marginTop: '2px' }}>
                          Original : {item.title}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/lessons/${item.id}`, { state: { from: '/admin/home-showcase' } })}
                      className="btn-outline"
                      style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 700 }}
                      title="Aperçu du document"
                    >
                      <Eye size={14} /> Voir
                    </button>

                    <button
                      type="button"
                      onClick={() => (isEditingMeta ? setEditingMetaId(null) : handleOpenMetaEdit(item))}
                      className="btn-outline"
                      style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 700 }}
                      title="Ordre, badge, niveau d'affichage"
                    >
                      <SlidersHorizontal size={14} /> Options
                    </button>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleToggleFeatured(item)}
                      className="btn-outline"
                      style={{
                        padding: '0.42rem 0.72rem',
                        borderRadius: '9px',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        borderColor: item.isFeatured ? 'var(--warning)' : 'var(--border)',
                        background: item.isFeatured ? 'var(--warning-soft)' : 'transparent',
                        color: item.isFeatured ? 'var(--warning)' : 'var(--text-muted)',
                      }}
                      title="Épingler dans la sélection À la une"
                    >
                      <Star size={14} fill={item.isFeatured ? 'currentColor' : 'none'} />
                      {item.isFeatured ? 'À la une' : 'Épingler'}
                    </button>

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleToggleApprove(item)}
                      style={{
                        padding: '0.46rem 0.95rem',
                        borderRadius: '10px',
                        border: item.isApproved ? '1px solid rgba(82, 193, 158, 0.45)' : '1px solid transparent',
                        background: item.isApproved ? 'var(--emerald)' : 'var(--btn-primary-bg)',
                        color: '#fff',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        cursor: isSaving ? 'wait' : 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        minHeight: '36px',
                      }}
                    >
                      {isSaving ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : item.isApproved ? (
                        <><CheckCircle2 size={14} /> Publié sur l&apos;accueil</>
                      ) : (
                        <><CheckCheck size={14} /> Approuver l&apos;affichage</>
                      )}
                    </button>
                  </div>
                </div>

                {/* Inline Showcase Metadata Editor */}
                {isEditingMeta && (
                  <div
                    style={{
                      padding: '0.85rem',
                      borderRadius: '12px',
                      background: 'var(--surface-1)',
                      border: '1px solid var(--border)',
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1fr 0.9fr 0.55fr auto',
                      gap: '0.65rem',
                      alignItems: 'end',
                    }}
                  >
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        Titre personnalisé sur la vitrine (optionnel)
                      </label>
                      <input
                        type="text"
                        className="input-control"
                        value={metaDraft.customTitle}
                        onChange={e => setMetaDraft(prev => ({ ...prev, customTitle: e.target.value }))}
                        placeholder={item.title}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        Niveau dans le catalogue
                      </label>
                      <select
                        className="input-control"
                        value={metaDraft.level}
                        onChange={e => setMetaDraft(prev => ({ ...prev, level: e.target.value }))}
                      >
                        {ALL_QUALIFIANT_BRANCHES.map(b => (
                          <option key={b.id} value={b.id}>{b.labelFr}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        Badge (ex: Nouveau, Top)
                      </label>
                      <input
                        type="text"
                        className="input-control"
                        value={metaDraft.customBadge}
                        onChange={e => setMetaDraft(prev => ({ ...prev, customBadge: e.target.value }))}
                        placeholder="Ex: Recommandé"
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        Ordre
                      </label>
                      <input
                        type="number"
                        className="input-control"
                        value={metaDraft.displayOrder}
                        onChange={e => setMetaDraft(prev => ({ ...prev, displayOrder: e.target.value }))}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSaveMeta(item)}
                      className="btn"
                      style={{ padding: '0.62rem 1rem', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 800 }}
                    >
                      <Save size={14} /> Enregistrer
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Showcase Texts & Options Modal */}
      {settingsOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(10, 14, 24, 0.62)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: isMobile ? 'flex-end' : 'center',
            justifyContent: 'center',
            padding: isMobile ? 0 : '1rem',
          }}
          onClick={() => setSettingsOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '620px',
              maxHeight: '90dvh',
              overflowY: 'auto',
              background: 'var(--surface-1)',
              border: '1px solid var(--border)',
              borderRadius: isMobile ? '22px 22px 0 0' : '22px',
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 24px 60px rgba(0,0,0,0.4)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Settings2 size={18} style={{ color: 'var(--violet)' }} />
                Paramètres de la Page d&apos;Accueil Publique
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="btn-outline"
                style={{ width: '36px', height: '36px', padding: 0, borderRadius: '10px', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.8rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>Titre Principal (FR)</label>
                <input className="input-control" value={settings.heroTitle} onChange={e => setSettings(s => ({ ...s, heroTitle: e.target.value }))} />
              </div>
              <div dir="rtl">
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>العنوان الرئيسي (AR)</label>
                <input className="input-control" value={settings.heroTitleAr} onChange={e => setSettings(s => ({ ...s, heroTitleAr: e.target.value }))} />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>Sous-titre de présentation (FR)</label>
              <textarea rows={2} className="input-control" value={settings.heroSubtitle} onChange={e => setSettings(s => ({ ...s, heroSubtitle: e.target.value }))} />
            </div>

            <div dir="rtl">
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>النص التقديمي (AR)</label>
              <textarea rows={2} className="input-control" value={settings.heroSubtitleAr} onChange={e => setSettings(s => ({ ...s, heroSubtitleAr: e.target.value }))} />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>Bannière d&apos;annonce visiteurs (optionnel)</label>
              <input
                className="input-control"
                value={settings.announcementText}
                onChange={e => setSettings(s => ({ ...s, announcementText: e.target.value }))}
                placeholder="Ex: Nouveaux devoirs corrigés 2ème Bac disponibles !"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', padding: '0.85rem', borderRadius: '14px', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
              {[
                { key: 'showSolutionsPublic', label: 'Afficher les corrigés détaillés aux visiteurs non connectés' },
                { key: 'showStatsBanner', label: 'Afficher les compteurs de ressources dans la bannière' },
                { key: 'allowPublicPdf', label: 'Autoriser le téléchargement PDF sur les fiches publiques' },
              ].map(opt => (
                <label key={opt.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.83rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer' }}>
                  <span>{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[opt.key])}
                    onChange={e => setSettings(s => ({ ...s, [opt.key]: e.target.checked }))}
                    style={{ width: '18px', height: '18px', accentColor: 'var(--emerald)' }}
                  />
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', paddingTop: '0.35rem' }}>
              <button type="button" onClick={() => setSettingsOpen(false)} className="btn-outline" style={{ padding: '0.55rem 1rem', borderRadius: '10px' }}>
                Annuler
              </button>
              <button type="button" disabled={savingSettings} onClick={handleSaveSettings} className="btn" style={{ padding: '0.55rem 1.2rem', borderRadius: '10px', fontWeight: 800 }}>
                {savingSettings ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: isMobile ? 'calc(5rem + env(safe-area-inset-bottom, 0px))' : '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1400,
            padding: '0.65rem 1.25rem',
            borderRadius: '99px',
            background: 'var(--surface-1)',
            border: '1px solid var(--emerald)',
            color: 'var(--text-main)',
            fontWeight: 800,
            fontSize: '0.84rem',
            boxShadow: '0 12px 32px rgba(0,0,0,0.3)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <CheckCircle2 size={16} style={{ color: 'var(--emerald)' }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
