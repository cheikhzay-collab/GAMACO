// src/pages/AdminHomeManager.jsx
// Dedicated Director Workspace for Curating & Approving Public Home Page Content
// (Courses, Exercise Series, Supervised Devoirs) and Public Showcase Settings.

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Globe, CheckCircle2, XCircle, Star, Search, Settings2,
  BookOpen, Layers, Award, ExternalLink, Loader2, Save,
  SlidersHorizontal, CheckCheck, Eye, RotateCcw, Sparkles, X,
  Plus, ListOrdered, ShieldCheck, Home
} from 'lucide-react';
import {
  ALL_QUALIFIANT_BRANCHES,
  classifyShowcaseCategory,
  getAdminHomeShowcase,
  saveHomeShowcaseApprovals,
  saveOfficialChapter,
  saveHomeShowcaseSettings,
} from '../services/homeShowcaseService';
import {
  getSyllabusForLevel,
  getDevoirMilestonesForLevel,
  isDevoirCategory,
  isDevoirMilestoneKey,
  resolveDevoirKind,
} from '../utils/moroccanSyllabus';
import { formatPlainSelectTitle } from '../utils/programHelpers';
import { renderWithMath } from '../utils/mathRenderer';
import useIsMobile from '../hooks/useIsMobile';

const CATEGORY_TABS = [
  { id: 'all', label: 'Tous les documents', icon: SlidersHorizontal },
  { id: 'course', label: 'Cours & Résumés', icon: BookOpen },
  { id: 'exercises', label: "Séries d'exercices", icon: Layers },
  { id: 'devoir', label: 'Devoirs & Examens', icon: Award },
];

const DOC_BADGES = {
  devoir_prime:       { label: 'DEVOIR PRIME ⭐', color: '#D97706', bg: 'rgba(223, 170, 86, 0.14)' },
  homework:           { label: 'Devoir surveillé', color: '#DF717A', bg: 'rgba(223, 113, 122, 0.14)' },
  national:           { label: 'Examen National', color: '#9893E6', bg: 'rgba(152, 147, 230, 0.14)' },
  concours:           { label: 'Concours', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  exercice_synthese:  { label: 'Synthèse ✍️', color: '#1D4ED8', bg: 'rgba(37, 99, 235, 0.13)' },
  olympiades:         { label: '🏆 Olympiades', color: '#92660A', bg: 'rgba(212, 175, 55, 0.18)' },
  exercises:          { label: "Série d'exercices", color: '#DFAA56', bg: 'rgba(223, 170, 86, 0.14)' },
  summary:            { label: 'Résumé', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  ebook:              { label: 'E-Book', color: '#6EB0EC', bg: 'rgba(110, 176, 236, 0.14)' },
  course:             { label: 'Cours', color: '#8B92F6', bg: 'rgba(139, 146, 246, 0.14)' },
};

export default function AdminHomeManager() {
  const navigate = useNavigate();
  const isMobile = useIsMobile(900);

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [customChapters, setCustomChapters] = useState([]);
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
  const [chapterFilter, setChapterFilter] = useState('all'); // 'all' | 'unassigned' | <chapterKey>
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [savingId, setSavingId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [chaptersModalOpen, setChaptersModalOpen] = useState(false);
  const [chaptersModalLevel, setChaptersModalLevel] = useState('common_core_sci');
  const [savingChapter, setSavingChapter] = useState(false);
  const [newChapterDraft, setNewChapterDraft] = useState({ key: '', num: 1, semester: 'S1', titleFr: '', titleAr: '' });
  const [toast, setToast] = useState('');
  const [editingMetaId, setEditingMetaId] = useState(null);
  const [metaDraft, setMetaDraft] = useState({ displayOrder: 100, customBadge: '', customTitle: '', level: '', chapterKey: '' });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2600);
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await getAdminHomeShowcase();
      setItems(res.items || []);
      setCustomChapters(res.customChapters || []);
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
      approvedCourses: approved.filter(it => !isDevoirCategory(it.category, it.docType) && it.category !== 'exercises').length,
      approvedExercises: approved.filter(it => it.category === 'exercises').length,
      approvedDevoirs: approved.filter(it => isDevoirCategory(it.category, it.docType)).length,
      featuredCount: approved.filter(it => it.isFeatured).length,
    };
  }, [items]);

  const { chaptersByLevel, milestonesByLevel, chapterLookup } = useMemo(() => {
    const byLvl = {};
    const mByLvl = {};
    const lookup = {};
    ALL_QUALIFIANT_BRANCHES.forEach(b => {
      const list = getSyllabusForLevel(b.id, customChapters);
      byLvl[b.id] = list;
      list.forEach(ch => {
        lookup[ch.key] = { ...ch, level: b.id, branchShort: b.short, isDevoirMilestone: false };
      });
      const mList = getDevoirMilestonesForLevel(b.id);
      mByLvl[b.id] = mList;
      mList.forEach(m => {
        lookup[m.key] = { ...m, level: b.id, branchShort: b.short, isDevoirMilestone: true };
      });
    });
    return { chaptersByLevel: byLvl, milestonesByLevel: mByLvl, chapterLookup: lookup };
  }, [customChapters]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter(it => {
      const itIsDevoir = isDevoirCategory(it.category, it.docType);
      if (categoryFilter === 'devoir' && !itIsDevoir) return false;
      if (categoryFilter === 'course' && (itIsDevoir || it.category === 'exercises')) return false;
      if (categoryFilter === 'exercises' && it.category !== 'exercises') return false;
      if (approvalFilter === 'approved' && !it.isApproved) return false;
      if (approvalFilter === 'pending' && it.isApproved) return false;
      if (levelFilter !== 'all' && it.normalizedLevel !== levelFilter) return false;
      if (chapterFilter === 'unassigned' && it.chapterKey) return false;
      if (chapterFilter !== 'all' && chapterFilter !== 'unassigned' && it.chapterKey !== chapterFilter) return false;
      if (q) {
        const ch = it.chapterKey ? chapterLookup[it.chapterKey] : null;
        const hay = `${it.title || ''} ${it.customTitle || ''} ${it.teacher || ''} ${it.docType || ''} ${ch?.titleFr || ''} ${ch?.titleAr || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, categoryFilter, approvalFilter, levelFilter, chapterFilter, searchTerm, chapterLookup]);

  const handleToggleApprove = async (item) => {
    const nextApproved = !item.isApproved;
    setSavingId(item.id);
    setItems(prev => prev.map(x => (x.id === item.id ? { ...x, isApproved: nextApproved } : x)));
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: item.normalizedLevel || item.level,
        chapterKey: item.chapterKey || '',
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
        chapterKey: item.chapterKey || '',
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
      chapterKey: item.chapterKey || '',
    });
  };

  const handleAssignChapter = async (item, nextChapterKey) => {
    const prevKey = item.chapterKey || '';
    const prevApproved = Boolean(item.isApproved);
    const prevLevel = item.level;
    const prevNormLevel = item.normalizedLevel;
    const prevCategory = item.category;
    const ch = nextChapterKey ? chapterLookup[nextChapterKey] : null;
    const targetLevel = ch?.level || item.normalizedLevel || item.level;
    const nextApproved = nextChapterKey ? true : item.isApproved;
    const nextCategory = isDevoirMilestoneKey(nextChapterKey)
      ? (resolveDevoirKind(item) === 'dm' ? 'devoir_dm' : 'devoir_ds')
      : (item.category || classifyShowcaseCategory(item.docType));

    setSavingId(item.id);
    setItems(prev =>
      prev.map(x =>
        x.id === item.id
          ? {
              ...x,
              chapterKey: nextChapterKey,
              category: nextCategory,
              isApproved: nextApproved,
              level: targetLevel,
              normalizedLevel: targetLevel,
            }
          : x
      )
    );
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: targetLevel,
        chapterKey: nextChapterKey,
        category: nextCategory,
        docType: item.docType,
        isApproved: nextApproved,
        isFeatured: item.isFeatured,
        displayOrder: item.displayOrder ?? 100,
        customTitle: item.customTitle || '',
        customBadge: item.customBadge || '',
      });
      showToast(
        ch
          ? ch.isDevoirMilestone
            ? `Rattaché à ${ch.titleFr} et publié sur l’accueil ✓`
            : `Rattaché au chapitre ${String(ch.num).padStart(2, '0')} et publié sur l’accueil ✓`
          : 'Position retirée'
      );
    } catch (err) {
      setItems(prev =>
        prev.map(x =>
          x.id === item.id
            ? {
                ...x,
                chapterKey: prevKey,
                category: prevCategory,
                isApproved: prevApproved,
                level: prevLevel,
                normalizedLevel: prevNormLevel,
              }
            : x
        )
      );
      showToast(err?.message || 'Erreur lors de l’assignation');
    } finally {
      setSavingId(null);
    }
  };

  const handleSetDevoirKind = async (item, nextKind) => {
    const nextCategory = nextKind === 'dm' ? 'devoir_dm' : 'devoir_ds';
    const prevCategory = item.category;
    setSavingId(item.id);
    setItems(prev => prev.map(x => (x.id === item.id ? { ...x, category: nextCategory } : x)));
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: item.normalizedLevel || item.level,
        chapterKey: item.chapterKey || '',
        category: nextCategory,
        docType: item.docType,
        isApproved: item.isApproved,
        isFeatured: item.isFeatured,
        displayOrder: item.displayOrder ?? 100,
        customTitle: item.customTitle || '',
        customBadge: item.customBadge || '',
      });
      showToast(nextKind === 'dm' ? 'Classé comme Devoir à la maison (DM) ✓' : 'Classé comme Devoir Surveillé (DS) ✓');
    } catch (err) {
      setItems(prev => prev.map(x => (x.id === item.id ? { ...x, category: prevCategory } : x)));
      showToast(err?.message || 'Erreur lors de la classification');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveMeta = async (item) => {
    setSavingId(item.id);
    const nextApproved = (!item.isApproved && metaDraft.chapterKey) ? true : item.isApproved;
    try {
      await saveHomeShowcaseApprovals({
        lessonId: item.id,
        level: metaDraft.level,
        chapterKey: metaDraft.chapterKey || '',
        category: item.category || classifyShowcaseCategory(item.docType),
        docType: item.docType,
        isApproved: nextApproved,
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
                chapterKey: metaDraft.chapterKey || '',
                isApproved: nextApproved,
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
          chapterKey: it.chapterKey || '',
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

  const handleBulkAssignChapter = async (targetChapterKey) => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const selectedSet = new Set(selectedIds);
      const targetChapter = chapterLookup[targetChapterKey];
      const approveOnAssign = Boolean(targetChapterKey);
      const updates = items
        .filter(it => selectedSet.has(it.id))
        .map(it => ({
          lessonId: it.id,
          level: targetChapter?.level || it.normalizedLevel || it.level,
          chapterKey: targetChapterKey,
          category: it.category || classifyShowcaseCategory(it.docType),
          docType: it.docType,
          isApproved: approveOnAssign ? true : it.isApproved,
          isFeatured: it.isFeatured,
          displayOrder: it.displayOrder ?? 100,
          customTitle: it.customTitle || '',
          customBadge: it.customBadge || '',
        }));
      await saveHomeShowcaseApprovals({ updates });
      setItems(prev =>
        prev.map(it =>
          selectedSet.has(it.id)
            ? {
                ...it,
                chapterKey: targetChapterKey,
                isApproved: approveOnAssign ? true : it.isApproved,
                ...(targetChapter?.level ? { level: targetChapter.level, normalizedLevel: targetChapter.level } : {}),
              }
            : it
        )
      );
      setSelectedIds([]);
      showToast(
        targetChapter
          ? `${updates.length} document(s) rattaché(s) à ${String(targetChapter.num).padStart(2, '0')} · ${formatPlainSelectTitle(targetChapter.titleFr)} et publié(s) ✓`
          : `Chapitre retiré pour ${updates.length} document(s)`
      );
    } catch (err) {
      showToast(err?.message || 'Erreur lors de l’assignation groupée');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleSaveCustomChapter = async (e) => {
    e.preventDefault();
    if (!newChapterDraft.titleFr.trim()) {
      showToast('Veuillez saisir le titre du chapitre en français');
      return;
    }
    setSavingChapter(true);
    try {
      await saveOfficialChapter({
        key: newChapterDraft.key || undefined,
        level: chaptersModalLevel,
        num: Number(newChapterDraft.num) || 1,
        semester: newChapterDraft.semester || 'S1',
        titleFr: newChapterDraft.titleFr.trim(),
        titleAr: newChapterDraft.titleAr.trim(),
      });
      await fetchData();
      setNewChapterDraft({
        key: '',
        num: (chaptersByLevel[chaptersModalLevel]?.length || 0) + 1,
        semester: 'S1',
        titleFr: '',
        titleAr: '',
      });
      showToast('Chapitre officiel enregistré ✓');
    } catch (err) {
      showToast(err?.message || 'Erreur de sauvegarde du chapitre');
    } finally {
      setSavingChapter(false);
    }
  };

  const pendingWithChapter = useMemo(
    () => items.filter(it => Boolean(it.chapterKey) && !it.isApproved),
    [items]
  );

  const handlePublishPendingAssigned = async () => {
    if (pendingWithChapter.length === 0) return;
    setBulkBusy(true);
    try {
      const pendingSet = new Set(pendingWithChapter.map(it => it.id));
      const updates = pendingWithChapter.map(it => {
        const ch = chapterLookup[it.chapterKey];
        return {
          lessonId: it.id,
          level: ch?.level || it.normalizedLevel || it.level,
          chapterKey: it.chapterKey,
          category: it.category || classifyShowcaseCategory(it.docType),
          docType: it.docType,
          isApproved: true,
          isFeatured: it.isFeatured,
          displayOrder: it.displayOrder ?? 100,
          customTitle: it.customTitle || '',
          customBadge: it.customBadge || '',
        };
      });
      await saveHomeShowcaseApprovals({ updates });
      setItems(prev =>
        prev.map(it => {
          if (!pendingSet.has(it.id)) return it;
          const ch = chapterLookup[it.chapterKey];
          return {
            ...it,
            isApproved: true,
            ...(ch?.level ? { level: ch.level, normalizedLevel: ch.level } : {}),
          };
        })
      );
      showToast(`${updates.length} document(s) déjà rattaché(s) publié(s) sur l’accueil ✓`);
    } catch (err) {
      showToast(err?.message || 'Erreur lors de la publication');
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

        <div
          style={{
            display: isMobile ? 'grid' : 'flex',
            gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : undefined,
            width: isMobile ? '100%' : 'auto',
            alignItems: 'center',
            gap: '0.55rem',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={fetchData}
            className="btn-outline"
            style={{ padding: '0.55rem 0.85rem', borderRadius: '11px', fontSize: isMobile ? '0.78rem' : '0.82rem', fontWeight: 700, justifyContent: 'center', minHeight: '40px' }}
          >
            <RotateCcw size={15} /> Actualiser
          </button>

          <button
            type="button"
            onClick={() => {
              const targetLvl = levelFilter !== 'all' ? levelFilter : 'common_core_sci';
              setChaptersModalLevel(targetLvl);
              setNewChapterDraft({
                key: '',
                num: (chaptersByLevel[targetLvl]?.length || 0) + 1,
                semester: 'S1',
                titleFr: '',
                titleAr: '',
              });
              setChaptersModalOpen(true);
            }}
            className="btn-outline"
            style={{ padding: '0.55rem 0.85rem', borderRadius: '11px', fontSize: isMobile ? '0.78rem' : '0.82rem', fontWeight: 800, borderColor: 'var(--emerald)', color: 'var(--emerald)', justifyContent: 'center', minHeight: '40px' }}
          >
            <ListOrdered size={15} /> Chapitres
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="btn-outline"
            style={{ padding: '0.55rem 0.85rem', borderRadius: '11px', fontSize: isMobile ? '0.78rem' : '0.82rem', fontWeight: 800, borderColor: 'var(--violet)', color: 'var(--violet)', justifyContent: 'center', minHeight: '40px' }}
          >
            <Settings2 size={15} /> {isMobile ? 'Options Vitrine' : 'Textes & Options Vitrine'}
          </button>

          <button
            type="button"
            onClick={() => window.open('/', '_blank')}
            className="btn"
            style={{ padding: '0.55rem 0.95rem', borderRadius: '11px', fontSize: isMobile ? '0.78rem' : '0.84rem', fontWeight: 800, justifyContent: 'center', minHeight: '40px' }}
          >
            <ExternalLink size={15} /> {isMobile ? 'Voir (/)' : 'Voir la Page Visiteur (/)'}
          </button>
        </div>
      </header>

      {/* Live KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(5, minmax(0, 1fr))',
          gap: isMobile ? '0.65rem' : '0.85rem',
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
                padding: isMobile ? '0.8rem 0.9rem' : '0.95rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                boxShadow: 'var(--shadow-card)',
                gridColumn: isMobile && idx === 0 ? 'span 2' : 'auto',
                minWidth: 0,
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
          <div style={{ position: 'relative', flex: isMobile ? '1 1 100%' : '2 1 240px', minWidth: 0 }}>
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
            onChange={e => {
              setLevelFilter(e.target.value);
              setChapterFilter('all');
            }}
            className="input-control"
            style={{ flex: '1 1 190px' }}
          >
            <option value="all">Tous les niveaux (Lycée)</option>
            {ALL_QUALIFIANT_BRANCHES.map(b => (
              <option key={b.id} value={b.id}>{b.labelFr}</option>
            ))}
          </select>

          <select
            value={chapterFilter}
            onChange={e => setChapterFilter(e.target.value)}
            className="input-control"
            style={{ flex: '1.2 1 200px' }}
          >
            <option value="all">Tous les chapitres &amp; devoirs</option>
            <option value="unassigned">○ Non assigné</option>
            {levelFilter !== 'all' && (milestonesByLevel[levelFilter] || []).length > 0 && (
              <optgroup label="🏆 Étapes Devoirs (Note 142-08)">
                {(milestonesByLevel[levelFilter] || []).map(m => (
                  <option key={m.key} value={m.key}>
                    🏆 {m.titleFr}
                  </option>
                ))}
              </optgroup>
            )}
            {levelFilter !== 'all' && (
              <optgroup label="📚 Chapitres officiels">
                {(chaptersByLevel[levelFilter] || []).map(ch => (
                  <option key={ch.key} value={ch.key}>
                    {String(ch.num).padStart(2, '0')} · {formatPlainSelectTitle(ch.titleFr)} ({ch.semester})
                  </option>
                ))}
              </optgroup>
            )}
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

      {/* Pending Assigned Chapters Alert Banner */}
      {pendingWithChapter.length > 0 && (
        <div
          style={{
            marginBottom: '1.15rem',
            padding: '0.85rem 1.05rem',
            borderRadius: '14px',
            background: 'var(--warning-soft)',
            border: '1.5px solid rgba(223, 170, 86, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
            ⚠ {pendingWithChapter.length} document{pendingWithChapter.length > 1 ? 's' : ''} rattaché{pendingWithChapter.length > 1 ? 's' : ''} à un chapitre officiel {pendingWithChapter.length > 1 ? 'sont encore en attente' : 'est encore en attente'} d&apos;approbation publique.
          </span>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={handlePublishPendingAssigned}
            className="btn"
            style={{ padding: '0.48rem 1rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800, background: 'var(--emerald)' }}
          >
            <CheckCheck size={14} /> Tout publier maintenant ({pendingWithChapter.length})
          </button>
        </div>
      )}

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
            <select
              disabled={bulkBusy}
              value=""
              onChange={e => {
                if (e.target.value === '__clear__') {
                  handleBulkAssignChapter('');
                } else if (e.target.value) {
                  handleBulkAssignChapter(e.target.value);
                }
              }}
              className="input-control"
              style={{ padding: '0.45rem 0.7rem', fontSize: '0.78rem', width: isMobile ? '100%' : 'auto', minWidth: isMobile ? 0 : '210px', maxWidth: isMobile ? '100%' : '300px' }}
            >
              <option value="">↳ Assigner la sélection à un chapitre / devoir...</option>
              <option value="__clear__">✕ Détacher de la position actuelle</option>
              {(levelFilter !== 'all'
                ? ALL_QUALIFIANT_BRANCHES.filter(b => b.id === levelFilter)
                : ALL_QUALIFIANT_BRANCHES
              ).map(b => (
                <optgroup key={b.id} label={b.labelFr}>
                  {(milestonesByLevel[b.id] || []).map(m => (
                    <option key={m.key} value={m.key}>
                      🏆 {m.titleFr}
                    </option>
                  ))}
                  {(chaptersByLevel[b.id] || []).map(ch => (
                    <option key={ch.key} value={ch.key}>
                      {String(ch.num).padStart(2, '0')} · {formatPlainSelectTitle(ch.titleFr)} ({ch.semester})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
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
            const levelChapters = chaptersByLevel[item.normalizedLevel] || chaptersByLevel.common_core_sci || [];
            const levelMilestones = milestonesByLevel[item.normalizedLevel] || milestonesByLevel.common_core_sci || [];
            const assignedChapter = item.chapterKey ? chapterLookup[item.chapterKey] : null;
            const itemIsDevoir = isDevoirCategory(item.category, item.docType) || isDevoirMilestoneKey(item.chapterKey);
            const itemDevoirKind = itemIsDevoir ? resolveDevoirKind(item) : null;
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
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.7rem', flex: isMobile ? '1 1 100%' : '1 1 320px', minWidth: 0 }}>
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
                        {assignedChapter ? (
                          <span
                            style={{
                              padding: '0.16rem 0.55rem',
                              borderRadius: '6px',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              background: assignedChapter.isDevoirMilestone ? 'rgba(225, 29, 72, 0.12)' : 'var(--violet-soft)',
                              color: assignedChapter.isDevoirMilestone ? '#e11d48' : 'var(--violet)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            {assignedChapter.isDevoirMilestone
                              ? `🏆 ${assignedChapter.titleFr}`
                              : `${String(assignedChapter.num).padStart(2, '0')} · ${formatPlainSelectTitle(assignedChapter.titleFr)} (${assignedChapter.semester})`}
                          </span>
                        ) : (
                          <span style={{ padding: '0.16rem 0.55rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 700, background: 'rgba(232,163,82,0.1)', color: 'var(--warning)' }}>
                            {itemIsDevoir ? 'Étape devoir non assignée' : 'Chapitre non assigné'}
                          </span>
                        )}
                        {itemIsDevoir && (
                          <span
                            style={{
                              padding: '0.16rem 0.55rem',
                              borderRadius: '6px',
                              fontSize: '0.69rem',
                              fontWeight: 800,
                              background: itemDevoirKind === 'dm' ? 'rgba(13, 148, 136, 0.12)' : 'rgba(225, 29, 72, 0.12)',
                              color: itemDevoirKind === 'dm' ? '#0d9488' : '#e11d48',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.22rem',
                            }}
                          >
                            {itemDevoirKind === 'dm' ? <Home size={11} /> : <ShieldCheck size={11} />}
                            {itemDevoirKind === 'dm' ? 'Maison (DM)' : 'Surveillé (DS)'}
                          </span>
                        )}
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

                      {/* Direct 1-click Official Chapter / Devoir Milestone Selector + DS/DM Quick Toggle */}
                      <div style={{ marginTop: '0.55rem', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                          {itemIsDevoir ? <Award size={13} color="#e11d48" /> : <ListOrdered size={13} />}
                          {itemIsDevoir ? 'Étape Devoir :' : 'Chapitre officiel :'}
                        </span>
                        <select
                          disabled={isSaving}
                          value={item.chapterKey || ''}
                          onChange={e => handleAssignChapter(item, e.target.value)}
                          className="input-control"
                          style={{
                            padding: '0.32rem 0.65rem',
                            fontSize: '0.76rem',
                            fontWeight: item.chapterKey ? 700 : 600,
                            borderColor: assignedChapter?.isDevoirMilestone
                              ? 'rgba(225, 29, 72, 0.45)'
                              : item.chapterKey
                                ? 'rgba(139, 124, 246, 0.45)'
                                : 'var(--border)',
                            maxWidth: isMobile ? '100%' : '360px',
                            minWidth: isMobile ? '100%' : '250px',
                          }}
                        >
                          <option value="">— Non assigné —</option>
                          {itemIsDevoir ? (
                            <>
                              <optgroup label="🏆 Étapes Devoirs (Note 142-08)">
                                {levelMilestones.map(m => (
                                  <option key={m.key} value={m.key}>
                                    🏆 {m.titleFr}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="📚 Chapitres officiels">
                                {levelChapters.map(ch => (
                                  <option key={ch.key} value={ch.key}>
                                    {String(ch.num).padStart(2, '0')} · {formatPlainSelectTitle(ch.titleFr)} ({ch.semester})
                                  </option>
                                ))}
                              </optgroup>
                            </>
                          ) : (
                            <>
                              <optgroup label="📚 Chapitres officiels">
                                {levelChapters.map(ch => (
                                  <option key={ch.key} value={ch.key}>
                                    {String(ch.num).padStart(2, '0')} · {formatPlainSelectTitle(ch.titleFr)} ({ch.semester})
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="🏆 Étapes Devoirs (Note 142-08)">
                                {levelMilestones.map(m => (
                                  <option key={m.key} value={m.key}>
                                    🏆 {m.titleFr}
                                  </option>
                                ))}
                              </optgroup>
                            </>
                          )}
                        </select>

                        {itemIsDevoir && (
                          <div
                            style={{
                              display: 'inline-flex',
                              padding: '2px',
                              borderRadius: '9px',
                              background: 'var(--surface-1)',
                              border: '1px solid var(--border)',
                              gap: '2px',
                            }}
                          >
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSetDevoirKind(item, 'ds')}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                padding: '0.24rem 0.58rem',
                                borderRadius: '7px',
                                border: 'none',
                                cursor: 'pointer',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                background: itemDevoirKind === 'ds' ? '#e11d48' : 'transparent',
                                color: itemDevoirKind === 'ds' ? '#fff' : 'var(--text-muted)',
                              }}
                            >
                              <ShieldCheck size={12} /> Surveillé (DS)
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleSetDevoirKind(item, 'dm')}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                padding: '0.24rem 0.58rem',
                                borderRadius: '7px',
                                border: 'none',
                                cursor: 'pointer',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                background: itemDevoirKind === 'dm' ? '#0d9488' : 'transparent',
                                color: itemDevoirKind === 'dm' ? '#fff' : 'var(--text-muted)',
                              }}
                            >
                              <Home size={12} /> Maison (DM)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', flexShrink: 0, width: isMobile ? '100%' : 'auto', justifyContent: isMobile ? 'space-between' : 'flex-end' }}>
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
                      gridTemplateColumns: isMobile ? '1fr' : '1.2fr 0.9fr 1fr 0.7fr 0.45fr auto',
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
                        onChange={e => setMetaDraft(prev => ({ ...prev, level: e.target.value, chapterKey: '' }))}
                      >
                        {ALL_QUALIFIANT_BRANCHES.map(b => (
                          <option key={b.id} value={b.id}>{b.labelFr}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                        Chapitre ou étape devoir
                      </label>
                      <select
                        className="input-control"
                        value={metaDraft.chapterKey}
                        onChange={e => setMetaDraft(prev => ({ ...prev, chapterKey: e.target.value }))}
                      >
                        <option value="">— Non assigné —</option>
                        <optgroup label="🏆 Étapes Devoirs (Note 142-08)">
                          {(milestonesByLevel[metaDraft.level] || []).map(m => (
                            <option key={m.key} value={m.key}>
                              🏆 {m.titleFr}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="📚 Chapitres officiels">
                          {(chaptersByLevel[metaDraft.level] || []).map(ch => (
                            <option key={ch.key} value={ch.key}>
                              {String(ch.num).padStart(2, '0')} · {formatPlainSelectTitle(ch.titleFr)} ({ch.semester})
                            </option>
                          ))}
                        </optgroup>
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

      {/* Official Moroccan Syllabus Chapters Modal */}
      {chaptersModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1250,
            background: 'rgba(10, 14, 24, 0.65)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: isMobile ? 'flex-end' : 'center',
            justifyContent: 'center',
            padding: isMobile ? 0 : '1rem',
          }}
          onClick={() => setChaptersModalOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '760px',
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ListOrdered size={18} style={{ color: 'var(--emerald)' }} />
                  Chapitres Officiels du Programme Marocain
                </h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Consultez l&apos;ordre officiel ou ajoutez / renommez un chapitre pour chaque filière.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChaptersModalOpen(false)}
                className="btn-outline"
                style={{ width: '36px', height: '36px', padding: 0, borderRadius: '10px', justifyContent: 'center', flexShrink: 0 }}
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                Filière / Niveau
              </label>
              <select
                className="input-control"
                value={chaptersModalLevel}
                onChange={e => {
                  const lvl = e.target.value;
                  setChaptersModalLevel(lvl);
                  setNewChapterDraft({
                    key: '',
                    num: (chaptersByLevel[lvl]?.length || 0) + 1,
                    semester: 'S1',
                    titleFr: '',
                    titleAr: '',
                  });
                }}
              >
                {ALL_QUALIFIANT_BRANCHES.map(b => (
                  <option key={b.id} value={b.id}>{b.labelFr} — {b.labelAr}</option>
                ))}
              </select>
            </div>

            {/* Existing Ordered Chapters */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                maxHeight: '260px',
                overflowY: 'auto',
                padding: '0.75rem',
                borderRadius: '14px',
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
              }}
            >
              {(chaptersByLevel[chaptersModalLevel] || []).map(ch => (
                <div
                  key={ch.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                    padding: '0.5rem 0.7rem',
                    borderRadius: '10px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                    <span
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '8px',
                        background: ch.semester === 'S1' ? 'var(--violet-soft)' : 'var(--emerald-soft)',
                        color: ch.semester === 'S1' ? 'var(--violet)' : 'var(--emerald)',
                        fontWeight: 900,
                        fontSize: '0.76rem',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {String(ch.num).padStart(2, '0')}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-main)' }}>
                        {renderWithMath(ch.titleFr)}
                      </div>
                      {ch.titleAr && (
                        <div dir="rtl" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {ch.titleAr}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', padding: '0.16rem 0.45rem', borderRadius: '6px', background: 'var(--surface-2)' }}>
                      {ch.semester}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setNewChapterDraft({
                          key: ch.key,
                          num: ch.num,
                          semester: ch.semester || 'S1',
                          titleFr: ch.titleFr || '',
                          titleAr: ch.titleAr || '',
                        })
                      }
                      className="btn-outline"
                      style={{ padding: '0.25rem 0.55rem', borderRadius: '7px', fontSize: '0.72rem', fontWeight: 700 }}
                    >
                      Modifier
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add / Edit Official Chapter Form */}
            <form
              onSubmit={handleSaveCustomChapter}
              style={{
                padding: '0.9rem',
                borderRadius: '14px',
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>{newChapterDraft.key ? `Modifier le chapitre (${newChapterDraft.key})` : 'Ajouter un chapitre personnalisé au programme'}</span>
                {newChapterDraft.key && (
                  <button
                    type="button"
                    onClick={() =>
                      setNewChapterDraft({
                        key: '',
                        num: (chaptersByLevel[chaptersModalLevel]?.length || 0) + 1,
                        semester: 'S1',
                        titleFr: '',
                        titleAr: '',
                      })
                    }
                    className="btn-outline"
                    style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.7rem' }}
                  >
                    Nouveau chapitre
                  </button>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '0.45fr 0.55fr 1.5fr 1.3fr', gap: '0.55rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>N°</label>
                  <input
                    type="number"
                    min="1"
                    className="input-control"
                    value={newChapterDraft.num}
                    onChange={e => setNewChapterDraft(d => ({ ...d, num: e.target.value }))}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Semestre</label>
                  <select
                    className="input-control"
                    value={newChapterDraft.semester}
                    onChange={e => setNewChapterDraft(d => ({ ...d, semester: e.target.value }))}
                  >
                    <option value="S1">S1</option>
                    <option value="S2">S2</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>Titre (FR)</label>
                  <input
                    className="input-control"
                    value={newChapterDraft.titleFr}
                    onChange={e => setNewChapterDraft(d => ({ ...d, titleFr: e.target.value }))}
                    placeholder="Ex: Dérivabilité et étude de fonctions"
                  />
                </div>
                <div dir="rtl">
                  <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>العنوان (AR)</label>
                  <input
                    className="input-control"
                    value={newChapterDraft.titleAr}
                    onChange={e => setNewChapterDraft(d => ({ ...d, titleAr: e.target.value }))}
                    placeholder="الاشتقاق ودراسة الدوال"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem' }}>
                <button
                  type="submit"
                  disabled={savingChapter}
                  className="btn"
                  style={{ padding: '0.5rem 1rem', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 800, background: 'var(--emerald)' }}
                >
                  {savingChapter ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  {newChapterDraft.key ? 'Mettre à jour le chapitre' : 'Ajouter au programme'}
                </button>
              </div>
            </form>
          </div>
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
