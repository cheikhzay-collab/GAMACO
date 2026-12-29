// src/components/ClassProgramStudio.jsx
// Modern Interactive Class Programme Studio:
// - Sync/Import from Official Periodic Distribution (Note 142-08 S1/S2 + DS)
// - 100% Logbook Preservation (never deletes or alters tbl_logbook entries)
// - Drag & Drop Reordering (Mouse) + Quick Up/Down (Touch/Mobile)
// - Inline "+ Insérer ici" between any two lessons
// - Inline Document Linker ("+ Associer une fiche" / "Changer" / "Détacher" + Auto-match)
// - Per-class Manual Completion Toggle (Terminé / En cours / Auto Cahier de textes)

import { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  GripVertical,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Link2,
  Unlink,
  Sparkles,
  Calendar,
  Search,
  X,
  FileText,
  ChevronUp,
  ChevronDown,
  ShieldCheck,
  Wand2,
  RotateCcw,
  ExternalLink,
  BookOpen,
  Minimize2,
  Maximize2,
  ChevronRight,
} from 'lucide-react';
import {
  matchesClassLevel,
  classifyDocumentKind,
  getProgramItemBadge,
  formatPlainSelectTitle,
  computeProgramItemStatus,
  buildProgramFromAnnualDistribution,
  findBestMatchingDocument,
  computeTitleSimilarity,
} from '../utils/programHelpers';

const CUSTOM_KIND_OPTIONS = [
  { id: 'course', label: 'Cours / Chapitre' },
  { id: 'exercises', label: 'Série / TD' },
  { id: 'homework', label: 'Devoir / Contrôle' },
  { id: 'summary', label: 'Résumé / Soutien' },
  { id: 'custom', label: 'Activité personnalisée' },
];

export default function ClassProgramStudio({
  classObj,
  lessons = [],
  logbookEntries = [],
  peerSameLevelNames = [],
  isMobile = false,
  academicYear = null,
  onSaveProgram,
  onSaveCompletion,
  onOpenLesson,
}) {
  const program = useMemo(
    () => (Array.isArray(classObj?.program) ? classObj.program : []),
    [classObj]
  );
  const completionMap = useMemo(
    () => (classObj?.programCompletion && typeof classObj.programCompletion === 'object' ? classObj.programCompletion : {}),
    [classObj]
  );
  const isArMode = String(classObj?.language || 'fr').toLowerCase() === 'ar';

  // UI Filters & Panels
  const [semesterFilter, setSemesterFilter] = useState('ALL'); // 'ALL' | 'S1' | 'S2'
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);

  // Compact / Collapse-Expand State (Global + Per-Item)
  const [compactMode, setCompactMode] = useState(() => {
    try {
      return localStorage.getItem('lconq_program_compact_mode') === '1';
    } catch {
      return false;
    }
  });
  const [itemCollapseOverrides, setItemCollapseOverrides] = useState({}); // { [itemId]: true (collapsed) | false (expanded) }

  const isItemCollapsed = (itemId) => {
    if (itemCollapseOverrides[itemId] !== undefined) return Boolean(itemCollapseOverrides[itemId]);
    return compactMode;
  };

  const toggleItemCollapsed = (itemId) => {
    setItemCollapseOverrides((prev) => ({
      ...prev,
      [itemId]: !isItemCollapsed(itemId),
    }));
  };

  const handleSetAllCollapsed = (collapseAll) => {
    setCompactMode(collapseAll);
    setItemCollapseOverrides({});
    try {
      localStorage.setItem('lconq_program_compact_mode', collapseAll ? '1' : '0');
    } catch {}
  };

  // Import from Periodic Distribution Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState('merge'); // 'merge' | 'reorder'
  const [importIncludeExams, setImportIncludeExams] = useState(true);
  const [importAutoLink, setImportAutoLink] = useState(true);

  // Document Linker Modal (assign / change linked document for any slot)
  const [linkingItemId, setLinkingItemId] = useState(null);
  const [docSearch, setDocSearch] = useState('');
  const [docKindFilter, setDocKindFilter] = useState('all');

  // Inline Insert-Between State: null or index (0..program.length)
  const [insertAtIndex, setInsertAtIndex] = useState(null);
  const [inlineLessonId, setInlineLessonId] = useState('');
  const [inlineCustomTitle, setInlineCustomTitle] = useState('');
  const [inlineKind, setInlineKind] = useState('exercises');
  const [inlineSemester, setInlineSemester] = useState('S1');

  // Sidebar Quick Add Form
  const [sideLessonId, setSideLessonId] = useState('');
  const [sideCustomTitle, setSideCustomTitle] = useState('');
  const [sideKind, setSideKind] = useState('course');
  const [sideSemester, setSideSemester] = useState('S1');

  // Drag & Drop State
  const [draggedItemId, setDraggedItemId] = useState(null);
  const [dragOverInfo, setDragOverInfo] = useState(null); // { itemId, position: 'before' | 'after' }
  const dragNodeRef = useRef(null);

  // Level-matched library documents
  const levelDocs = useMemo(
    () => (lessons || []).filter((l) => matchesClassLevel(l, classObj)),
    [lessons, classObj]
  );

  const lessonsById = useMemo(() => {
    const map = new Map();
    (lessons || []).forEach((l) => {
      if (l?.id) map.set(String(l.id), l);
    });
    return map;
  }, [lessons]);

  const plannedLessonIds = useMemo(
    () => new Set(program.map((p) => p.lessonId).filter(Boolean).map(String)),
    [program]
  );

  // Enrich each program item with real index, status, linked doc & badge
  const enrichedProgram = useMemo(() => {
    return program.map((item, realIdx) => {
      const linkedLesson = item.lessonId ? lessonsById.get(String(item.lessonId)) || null : null;
      const status = computeProgramItemStatus(item, {
        lessons,
        entries: logbookEntries,
        classId: classObj?.id,
        isArMode: false,
        completionMap,
      });
      const badge = getProgramItemBadge(item, linkedLesson, false);
      return { item, realIdx, linkedLesson, status, badge };
    });
  }, [program, lessonsById, lessons, logbookEntries, classObj?.id, completionMap]);

  const handleCollapseCompletedOnly = () => {
    const next = {};
    enrichedProgram.forEach(({ item, status }) => {
      if (item?.id) next[item.id] = Boolean(status.isDone);
    });
    setCompactMode(false);
    setItemCollapseOverrides(next);
    try {
      localStorage.setItem('lconq_program_compact_mode', '0');
    } catch {}
  };

  // Stats (Overall, S1, S2, Linked Docs)
  const stats = useMemo(() => {
    const total = enrichedProgram.length;
    const completed = enrichedProgram.filter((x) => x.status.isDone).length;
    const linked = enrichedProgram.filter((x) => Boolean(x.item.lessonId)).length;
    const s1Items = enrichedProgram.filter((x) => (x.item.semester || 'S1') === 'S1');
    const s2Items = enrichedProgram.filter((x) => x.item.semester === 'S2');
    const s1Done = s1Items.filter((x) => x.status.isDone).length;
    const s2Done = s2Items.filter((x) => x.status.isDone).length;
    return {
      total,
      completed,
      pct: total > 0 ? Math.round((completed / total) * 100) : 0,
      linked,
      unlinked: total - linked,
      s1Total: s1Items.length,
      s1Pct: s1Items.length > 0 ? Math.round((s1Done / s1Items.length) * 100) : 0,
      s2Total: s2Items.length,
      s2Pct: s2Items.length > 0 ? Math.round((s2Done / s2Items.length) * 100) : 0,
    };
  }, [enrichedProgram]);

  // Visible filtered list
  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedProgram.filter(({ item, linkedLesson }) => {
      if (semesterFilter !== 'ALL' && (item.semester || 'S1') !== semesterFilter) return false;
      if (q) {
        const hay = `${item.title || ''} ${linkedLesson?.title || ''} ${item.weekRange || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedProgram, semesterFilter, searchQuery]);

  const canDragDrop = !searchQuery.trim() && semesterFilter === 'ALL' && !isMobile;

  // ── Persistence Helpers ──
  const persistProgram = async (nextProgram, successMessage) => {
    setSaving(true);
    try {
      await onSaveProgram(nextProgram, successMessage);
    } finally {
      setSaving(false);
    }
  };

  // ── 1. Import from Periodic Distribution (Note 142-08) ──
  const handleRunDistributionImport = async () => {
    const { nextProgram, stats: impStats } = buildProgramFromAnnualDistribution({
      classObj,
      existingProgram: program,
      availableLessons: lessons,
      includeExams: importIncludeExams,
      autoLinkDocs: importAutoLink,
      mode: importMode,
      academicYear,
    });
    setShowImportModal(false);
    await persistProgram(
      nextProgram,
      `Répartition périodique synchronisée : +${impStats.addedCount} ajouté(s), ${impStats.autoLinkedCount} fiche(s) associée(s) · Cahier de textes intact.`
    );
  };

  // ── 2. Smart Auto-Link Unlinked Items ──
  const handleAutoLinkAll = async () => {
    const usedIds = new Set(program.map((p) => p.lessonId).filter(Boolean).map(String));
    let linkedCount = 0;
    const nextProgram = program.map((item) => {
      if (item.lessonId) return item;
      const prefKind = item.type === 'homework' ? 'homework' : 'course';
      const match = findBestMatchingDocument(item.title || '', levelDocs, prefKind, usedIds);
      if (!match) return item;
      usedIds.add(String(match.id));
      linkedCount += 1;
      return {
        ...item,
        lessonId: match.id,
        docType: classifyDocumentKind(match),
      };
    });

    if (linkedCount === 0) {
      await persistProgram(program, 'Aucune nouvelle fiche correspondante à associer automatiquement.');
      return;
    }
    await persistProgram(nextProgram, `${linkedCount} fiche(s) associée(s) automatiquement aux chapitres du programme.`);
  };

  // ── 3. Add / Insert Item at Exact Position ──
  const buildNewProgramItem = ({ lessonId, customTitle, kind, semester }) => {
    if (lessonId) {
      const found = lessonsById.get(String(lessonId));
      if (!found) return null;
      const docKind = classifyDocumentKind(found);
      return {
        id: `prog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: docKind === 'devoir_prime' ? 'homework' : docKind,
        docType: docKind,
        title: docKind === 'devoir_prime'
          ? (found.title.toUpperCase().includes('PRIME') ? found.title : `⭐ DEVOIR PRIME : ${found.title}`)
          : found.title,
        lessonId: found.id,
        semester: semester || 'S1',
      };
    }
    const clean = String(customTitle || '').trim();
    if (!clean) return null;
    return {
      id: `prog_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: kind || 'custom',
      docType: kind || 'custom',
      title: clean,
      lessonId: null,
      semester: semester || 'S1',
    };
  };

  const handleConfirmInlineInsert = async (e) => {
    e.preventDefault();
    const newItem = buildNewProgramItem({
      lessonId: inlineLessonId,
      customTitle: inlineCustomTitle,
      kind: inlineKind,
      semester: inlineSemester,
    });
    if (!newItem) return;

    const idx = Math.max(0, Math.min(insertAtIndex ?? program.length, program.length));
    const nextProgram = [...program];
    nextProgram.splice(idx, 0, newItem);

    setInsertAtIndex(null);
    setInlineLessonId('');
    setInlineCustomTitle('');
    await persistProgram(nextProgram, `« ${formatPlainSelectTitle(newItem.title)} » inséré à la position N°${idx + 1}.`);
  };

  const handleSidebarAdd = async (e) => {
    e.preventDefault();
    const newItem = buildNewProgramItem({
      lessonId: sideLessonId,
      customTitle: sideCustomTitle,
      kind: sideKind,
      semester: sideSemester,
    });
    if (!newItem) return;
    setSideLessonId('');
    setSideCustomTitle('');
    await persistProgram([...program, newItem], `« ${formatPlainSelectTitle(newItem.title)} » ajouté au programme.`);
  };

  // ── 4. Link / Swap / Unlink Document on an Existing Slot (keeps item.id intact!) ──
  const handleAttachDocumentToItem = async (itemId, doc) => {
    const nextProgram = program.map((it) => {
      if (it.id !== itemId) return it;
      if (!doc) {
        return { ...it, lessonId: null };
      }
      const kind = classifyDocumentKind(doc);
      return {
        ...it,
        lessonId: doc.id,
        docType: kind,
      };
    });
    setLinkingItemId(null);
    setDocSearch('');
    await persistProgram(
      nextProgram,
      doc ? `Document « ${formatPlainSelectTitle(doc.title)} » associé avec succès.` : 'Document détaché (le chapitre et le cahier de textes restent intacts).'
    );
  };

  // ── 5. Toggle Per-Class Completion Status (NEVER touches Logbook!) ──
  const handleCycleCompletion = async (item, currentStatus) => {
    const currentOverride = completionMap[item.id]?.status || (typeof completionMap[item.id] === 'string' ? completionMap[item.id] : null);
    let nextStatus;
    if (currentStatus.isDone) {
      nextStatus = currentOverride === 'done' ? null : 'in_progress';
    } else {
      nextStatus = 'done';
    }

    const nextMap = { ...completionMap };
    if (!nextStatus) {
      delete nextMap[item.id];
    } else {
      nextMap[item.id] = { status: nextStatus, updatedAt: new Date().toISOString() };
    }
    await onSaveCompletion(nextMap);
  };

  const handleSetExplicitStatus = async (itemId, targetStatus) => {
    const nextMap = { ...completionMap };
    if (targetStatus === 'auto') {
      delete nextMap[itemId];
    } else {
      nextMap[itemId] = { status: targetStatus, updatedAt: new Date().toISOString() };
    }
    await onSaveCompletion(nextMap);
  };

  // ── 6. Toggle Semester Pill S1 <-> S2 ──
  const handleToggleItemSemester = async (itemId) => {
    const nextProgram = program.map((it) =>
      it.id === itemId ? { ...it, semester: it.semester === 'S2' ? 'S1' : 'S2' } : it
    );
    await persistProgram(nextProgram);
  };

  // ── 7. Move Up / Down & Drag-and-Drop Reorder ──
  const handleMoveByIndex = async (realIdx, direction) => {
    const targetIdx = direction === 'up' ? realIdx - 1 : realIdx + 1;
    if (targetIdx < 0 || targetIdx >= program.length) return;
    const nextProgram = [...program];
    const [moved] = nextProgram.splice(realIdx, 1);
    nextProgram.splice(targetIdx, 0, moved);
    await persistProgram(nextProgram);
  };

  const handleRemoveItem = async (realIdx, itemTitle) => {
    if (!window.confirm(`Retirer « ${formatPlainSelectTitle(itemTitle)} » du programme ?\n\n(Les séances déjà enregistrées dans le Cahier de textes seront conservées intactes.)`)) {
      return;
    }
    const nextProgram = program.filter((_, i) => i !== realIdx);
    await persistProgram(nextProgram, 'Élément retiré du programme (Cahier de textes préservé).');
  };

  const handleDragStart = (e, itemId) => {
    setDraggedItemId(itemId);
    dragNodeRef.current = e.currentTarget;
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', itemId);
    } catch {}
  };

  const handleDragOver = (e, targetItemId) => {
    e.preventDefault();
    if (!draggedItemId || draggedItemId === targetItemId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const position = e.clientY < midY ? 'before' : 'after';
    if (dragOverInfo?.itemId !== targetItemId || dragOverInfo?.position !== position) {
      setDragOverInfo({ itemId: targetItemId, position });
    }
  };

  const handleDrop = async (e, targetItemId) => {
    e.preventDefault();
    const sourceId = draggedItemId;
    const dropPos = dragOverInfo?.position || 'after';
    setDraggedItemId(null);
    setDragOverInfo(null);
    if (!sourceId || sourceId === targetItemId) return;

    const fromIdx = program.findIndex((p) => p.id === sourceId);
    const toIdxOrig = program.findIndex((p) => p.id === targetItemId);
    if (fromIdx === -1 || toIdxOrig === -1) return;

    const nextProgram = [...program];
    const [moved] = nextProgram.splice(fromIdx, 1);
    let insertIdx = nextProgram.findIndex((p) => p.id === targetItemId);
    if (dropPos === 'after') insertIdx += 1;
    nextProgram.splice(insertIdx, 0, moved);

    await persistProgram(nextProgram, 'Ordre du programme mis à jour.');
  };

  const handleDragEnd = () => {
    setDraggedItemId(null);
    setDragOverInfo(null);
  };

  // Document picker grouped options helper
  const renderGroupedLessonOptions = () => {
    if (levelDocs.length === 0) {
      return <option value="" disabled>Aucun document trouvé pour ce niveau</option>;
    }
    const groups = [
      { label: '⭐ DEVOIR PRIME', items: levelDocs.filter((l) => classifyDocumentKind(l) === 'devoir_prime') },
      { label: '📖 Cours & Chapitres', items: levelDocs.filter((l) => classifyDocumentKind(l) === 'course') },
      { label: '📋 Résumés', items: levelDocs.filter((l) => classifyDocumentKind(l) === 'summary') },
      { label: '📝 Séries & Exercices', items: levelDocs.filter((l) => classifyDocumentKind(l) === 'exercises') },
      { label: '📑 Devoirs & Examens', items: levelDocs.filter((l) => ['homework', 'national', 'concours'].includes(classifyDocumentKind(l))) },
      { label: '📚 E-Books', items: levelDocs.filter((l) => classifyDocumentKind(l) === 'ebook') },
    ];
    return groups
      .filter((g) => g.items.length > 0)
      .map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.items.map((l) => {
            const already = plannedLessonIds.has(String(l.id));
            return (
              <option key={l.id} value={l.id}>
                {formatPlainSelectTitle(l.title)}{already ? ' (déjà lié)' : ''}
              </option>
            );
          })}
        </optgroup>
      ));
  };

  // Document Linker Modal candidates sorted by relevance to the target chapter
  const linkingTargetItem = linkingItemId ? program.find((p) => p.id === linkingItemId) || null : null;
  const linkerCandidates = useMemo(() => {
    if (!linkingTargetItem) return [];
    const q = docSearch.trim().toLowerCase();
    return levelDocs
      .filter((doc) => {
        if (docKindFilter !== 'all' && classifyDocumentKind(doc) !== docKindFilter) return false;
        if (q && !`${doc.title || ''} ${doc.subject || ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .map((doc) => ({
        doc,
        kind: classifyDocumentKind(doc),
        score: computeTitleSimilarity(linkingTargetItem.title || '', doc.title || ''),
      }))
      .sort((a, b) => b.score - a.score);
  }, [linkingTargetItem, levelDocs, docSearch, docKindFilter]);

  const openInlineInsert = (targetIndex, defaultSem = 'S1') => {
    if (insertAtIndex === targetIndex) {
      setInsertAtIndex(null);
      return;
    }
    setInsertAtIndex(targetIndex);
    setInlineSemester(defaultSem || 'S1');
    setInlineLessonId('');
    setInlineCustomTitle('');
    setInlineKind('exercises');
  };

  // Inline insertion box UI
  const renderInlineInsertBox = (targetIdx) => (
    <form
      onSubmit={handleConfirmInlineInsert}
      className="animate-fade-in"
      style={{
        margin: '0.45rem 0',
        padding: '0.85rem 1rem',
        borderRadius: 12,
        background: 'rgba(113, 109, 242, 0.07)',
        border: '1.5px dashed var(--violet)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <Plus size={14} /> Insérer un élément à la position N°{targetIdx + 1}
        </span>
        <button
          type="button"
          onClick={() => setInsertAtIndex(null)}
          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2 }}
        >
          <X size={15} />
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1.2fr 0.85fr 0.55fr', gap: '0.5rem' }}>
        <select
          className="input-control"
          value={inlineLessonId}
          onChange={(e) => {
            setInlineLessonId(e.target.value);
            if (e.target.value) setInlineCustomTitle('');
          }}
          style={{ fontSize: '0.8rem', height: 36, padding: '0 0.6rem' }}
        >
          <option value="">-- Choisir une fiche --</option>
          {renderGroupedLessonOptions()}
        </select>

        <input
          type="text"
          className="input-control"
          placeholder="Ou titre libre (Ex: Série TD, Soutien...)"
          value={inlineCustomTitle}
          onChange={(e) => {
            setInlineCustomTitle(e.target.value);
            if (e.target.value) setInlineLessonId('');
          }}
          style={{ fontSize: '0.8rem', height: 36, padding: '0 0.65rem' }}
        />

        <select
          className="input-control"
          value={inlineKind}
          onChange={(e) => setInlineKind(e.target.value)}
          disabled={Boolean(inlineLessonId)}
          style={{ fontSize: '0.78rem', height: 36, padding: '0 0.5rem', opacity: inlineLessonId ? 0.55 : 1 }}
        >
          {CUSTOM_KIND_OPTIONS.map((k) => (
            <option key={k.id} value={k.id}>{k.label}</option>
          ))}
        </select>

        <select
          className="input-control"
          value={inlineSemester}
          onChange={(e) => setInlineSemester(e.target.value)}
          style={{ fontSize: '0.78rem', height: 36, padding: '0 0.5rem', fontWeight: 700 }}
        >
          <option value="S1">S1</option>
          <option value="S2">S2</option>
        </select>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem' }}>
        <button
          type="button"
          onClick={() => setInsertAtIndex(null)}
          className="btn-outline"
          style={{ height: 32, padding: '0 0.75rem', borderRadius: 8, fontSize: '0.76rem', fontWeight: 700 }}
        >
          Annuler
        </button>
        <button
          type="submit"
          disabled={!inlineLessonId && !inlineCustomTitle.trim()}
          className="btn"
          style={{
            height: 32,
            padding: '0 0.9rem',
            borderRadius: 8,
            fontSize: '0.76rem',
            fontWeight: 800,
            border: 'none',
            background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
            opacity: !inlineLessonId && !inlineCustomTitle.trim() ? 0.5 : 1,
          }}
        >
          Insérer ici
        </button>
      </div>
    </form>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      <style>{`
        .prog-insert-rail {
          height: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          margin: 1px 0;
          cursor: pointer;
        }
        .prog-insert-rail::before {
          content: '';
          position: absolute;
          left: 14px;
          right: 14px;
          height: 1.5px;
          background: transparent;
          transition: background 0.16s ease;
        }
        .prog-insert-rail:hover::before {
          background: rgba(113, 109, 242, 0.45);
        }
        .prog-insert-pill {
          position: relative;
          z-index: 2;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 1px 10px;
          border-radius: 999px;
          font-size: 0.68rem;
          font-weight: 800;
          background: var(--bg-card);
          border: 1px solid rgba(113, 109, 242, 0.4);
          color: var(--violet);
          opacity: 0;
          transform: scale(0.94);
          transition: opacity 0.15s ease, transform 0.15s ease;
        }
        .prog-insert-rail:hover .prog-insert-pill,
        .prog-insert-rail:focus-within .prog-insert-pill {
          opacity: 1;
          transform: scale(1);
        }
        .prog-item-card {
          position: relative;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 0.75rem;
          padding: 0.85rem 0.95rem;
          border-radius: 13px;
          background: var(--bg-card);
          border: 1px solid var(--border);
          transition: border-color 0.16s ease, box-shadow 0.16s ease, opacity 0.16s ease, transform 0.16s ease;
        }
        .prog-item-card:hover {
          border-color: rgba(113, 109, 242, 0.42);
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
        }
        .prog-item-card.dragging {
          opacity: 0.42;
          border-style: dashed;
        }
        .prog-item-card.drop-before {
          box-shadow: 0 -3px 0 0 var(--violet);
        }
        .prog-item-card.drop-after {
          box-shadow: 0 3px 0 0 var(--violet);
        }
      `}</style>

      {/* ── Top Executive Progress & Periodic Sync Header ── */}
      <div
        className="glass-panel"
        style={{
          padding: isMobile ? '1rem' : '1.25rem 1.45rem',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: '1 1 280px' }}>
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: `conic-gradient(${stats.pct === 100 ? '#10b981' : '#6366f1'} ${stats.pct * 3.6}deg, rgba(148, 163, 184, 0.18) 0deg)`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: 'var(--bg-card)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <span style={{ fontSize: '0.98rem', fontWeight: 900, color: stats.pct === 100 ? 'var(--emerald)' : 'var(--violet)', lineHeight: 1 }}>
                  {stats.pct}%
                </span>
                <span style={{ fontSize: '0.56rem', fontWeight: 700, color: 'var(--text-subtle)', marginTop: 2 }}>
                  {stats.completed}/{stats.total}
                </span>
              </div>
            </div>

            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: isMobile ? '1.02rem' : '1.14rem', fontWeight: 900, color: 'var(--text-main)' }}>
                Programme & Avancement — {classObj?.name}
              </h3>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.32rem', fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                <span>S1 : <strong style={{ color: 'var(--text-main)' }}>{stats.s1Pct}%</strong> ({stats.s1Total})</span>
                <span>·</span>
                <span>S2 : <strong style={{ color: 'var(--text-main)' }}>{stats.s2Pct}%</strong> ({stats.s2Total})</span>
                <span>·</span>
                <span>Fiches liées : <strong style={{ color: stats.unlinked === 0 ? 'var(--emerald)' : '#d97706' }}>{stats.linked}/{stats.total}</strong></span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
            <button
              type="button"
              disabled={saving}
              onClick={() => setShowImportModal(true)}
              style={{
                flex: isMobile ? '1 1 100%' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                height: 38,
                padding: '0 0.95rem',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 65%, #059669 100%)',
                color: '#fff',
                fontSize: '0.8rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(79, 70, 229, 0.25)',
              }}
            >
              <Calendar size={14} />
              <span>Importer Répartition (Note 142-08)</span>
            </button>

            {stats.unlinked > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={handleAutoLinkAll}
                className="btn-outline"
                style={{
                  flex: isMobile ? 1 : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  height: 38,
                  padding: '0 0.85rem',
                  borderRadius: 10,
                  fontSize: '0.79rem',
                  fontWeight: 700,
                  borderColor: 'rgba(113, 109, 242, 0.38)',
                  color: 'var(--violet)',
                }}
                title="Associe automatiquement les fiches de votre bibliothèque aux chapitres sans document"
              >
                <Wand2 size={14} />
                <span>Auto-associer ({stats.unlinked})</span>
              </button>
            )}
          </div>
        </div>

        {/* Logbook Safety & Peer-Level Info Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.55rem 0.8rem',
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.07)',
            border: '1px solid rgba(16, 185, 129, 0.24)',
            fontSize: '0.75rem',
            color: 'var(--text-main)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#047857' }}>
            <ShieldCheck size={14} />
            Cahier de textes protégé : aucune séance n&apos;est effacée lors de la réorganisation ou de l&apos;import.
          </span>
          {peerSameLevelNames.length > 1 && (
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
              Structure partagée : <strong>{peerSameLevelNames.join(' · ')}</strong> (avancement propre à {classObj?.name})
            </span>
          )}
        </div>
      </div>

      {/* ── Main Two-Column Grid ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 330px', gap: '1.25rem', alignItems: 'start' }}>
        {/* Left: Interactive Ordered Programme List */}
        <div className="glass-panel" style={{ padding: isMobile ? '0.95rem' : '1.25rem', border: '1px solid var(--border)', margin: 0 }}>
          {/* Organized 2-Row Toolbar: (1) Semester Tabs + Compact Controls | (2) Search + Drag Hint */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '0.85rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
            {/* Row 1: Semesters (Left) & Collapse/Expand Actions (Right) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'inline-flex', background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 10, padding: 3, gap: 2 }}>
                {[
                  { id: 'ALL', label: `Tout (${stats.total})` },
                  { id: 'S1', label: `Semestre 1 (${stats.s1Total})` },
                  { id: 'S2', label: `Semestre 2 (${stats.s2Total})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSemesterFilter(t.id)}
                    style={{
                      padding: '0.32rem 0.72rem',
                      borderRadius: 7,
                      border: 'none',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      background: semesterFilter === t.id ? 'var(--violet)' : 'transparent',
                      color: semesterFilter === t.id ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {stats.total > 0 && (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleSetAllCollapsed(!compactMode)}
                    title={compactMode ? 'Déplier tous les éléments' : 'Réduire tous les éléments (Mode Compact)'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 33,
                      padding: '0 0.72rem',
                      borderRadius: 8,
                      border: `1px solid ${compactMode ? 'var(--violet)' : 'var(--border)'}`,
                      background: compactMode ? 'rgba(113, 109, 242, 0.1)' : 'var(--bg-base)',
                      color: compactMode ? 'var(--violet)' : 'var(--text-main)',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {compactMode ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                    <span>{compactMode ? 'Tout déplier' : 'Tout réduire'}</span>
                  </button>

                  {stats.completed > 0 && stats.completed < stats.total && (
                    <button
                      type="button"
                      onClick={handleCollapseCompletedOnly}
                      title="Réduire uniquement les chapitres déjà terminés"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        height: 33,
                        padding: '0 0.7rem',
                        borderRadius: 8,
                        border: '1px solid rgba(16, 185, 129, 0.32)',
                        background: 'rgba(16, 185, 129, 0.08)',
                        color: '#047857',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <CheckCircle2 size={13} />
                      <span>Réduire terminés ({stats.completed})</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Row 2: Full Search Bar (Left) & Subtle Drag/Insert Hint (Right) */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: isMobile ? '100%' : 360 }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)', pointerEvents: 'none' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrer un chapitre, une série ou un devoir..."
                  style={{
                    width: '100%',
                    height: 34,
                    paddingLeft: 30,
                    paddingRight: searchQuery ? 26 : 10,
                    borderRadius: 9,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-base)',
                    color: 'var(--text-main)',
                    fontSize: '0.79rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{ position: 'absolute', right: 7, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer', padding: 2 }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {canDragDrop && visibleItems.length > 1 && (
                <div style={{ fontSize: '0.71rem', color: 'var(--text-subtle)', display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
                  <GripVertical size={12} />
                  <span>Glisser pour réorganiser · Survoler entre 2 cours pour insérer</span>
                </div>
              )}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div style={{ padding: '2.8rem 1.25rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <BookOpen size={36} style={{ opacity: 0.35, margin: '0 auto 0.7rem', display: 'block', color: 'var(--violet)' }} />
              <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                {program.length === 0 ? 'Aucun programme configuré pour ce niveau' : 'Aucun élément dans ce filtre'}
              </div>
              <p style={{ fontSize: '0.8rem', margin: '0 auto 1rem', maxWidth: 380 }}>
                {program.length === 0
                  ? 'Importez automatiquement tous les chapitres et devoirs officiels (Note 142-08) en un clic, puis associez vos fiches.'
                  : 'Essayez un autre semestre ou réinitialisez la recherche.'}
              </p>
              {program.length === 0 && (
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="btn"
                  style={{ background: 'linear-gradient(135deg, #4f46e5, #059669)', border: 'none', padding: '0.6rem 1.15rem', borderRadius: 10, fontWeight: 800, fontSize: '0.82rem' }}
                >
                  <Calendar size={14} /> Importer la Répartition Officielle
                </button>
              )}
            </div>
          ) : (
            <div>
              {/* Top insert rail (insert at index 0) */}
              {insertAtIndex === 0 ? (
                renderInlineInsertBox(0)
              ) : (
                <div className="prog-insert-rail" onClick={() => openInlineInsert(0, semesterFilter === 'S2' ? 'S2' : 'S1')}>
                  <span className="prog-insert-pill"><Plus size={11} /> Insérer en début de liste</span>
                </div>
              )}

              {visibleItems.map(({ item, realIdx, linkedLesson, status, badge }) => {
                const isDragging = draggedItemId === item.id;
                const collapsed = isItemCollapsed(item.id);
                const dropClass =
                  dragOverInfo?.itemId === item.id
                    ? dragOverInfo.position === 'before'
                      ? 'drop-before'
                      : 'drop-after'
                    : '';

                return (
                  <div key={item.id || realIdx}>
                    <div
                      draggable={canDragDrop}
                      onDragStart={(e) => canDragDrop && handleDragStart(e, item.id)}
                      onDragOver={(e) => canDragDrop && handleDragOver(e, item.id)}
                      onDrop={(e) => canDragDrop && handleDrop(e, item.id)}
                      onDragEnd={handleDragEnd}
                      className={`prog-item-card ${isDragging ? 'dragging' : ''} ${dropClass}`}
                      style={{
                        borderLeft: `3.5px solid ${status.isDone ? 'var(--emerald)' : status.isInProgress ? 'var(--violet)' : 'var(--border)'}`,
                        background: status.isDone ? 'rgba(16, 185, 129, 0.03)' : 'var(--bg-card)',
                        padding: collapsed ? '0.46rem 0.78rem' : '0.85rem 0.95rem',
                        alignItems: collapsed ? 'center' : 'flex-start',
                        borderRadius: collapsed ? 10 : 13,
                      }}
                    >
                      {/* Left: Drag Handle + Order + Completion Checkbox + Content */}
                      <div style={{ display: 'flex', alignItems: collapsed ? 'center' : 'flex-start', gap: '0.55rem', flex: 1, minWidth: 0 }}>
                        {canDragDrop && (
                          <div
                            title="Glisser pour déplacer"
                            style={{ cursor: 'grab', color: 'var(--text-subtle)', paddingTop: collapsed ? 0 : 5, flexShrink: 0, display: 'flex' }}
                          >
                            <GripVertical size={15} />
                          </div>
                        )}

                        {/* 1-Click Completion Toggle Button */}
                        <button
                          type="button"
                          onClick={() => handleCycleCompletion(item, status)}
                          title={status.isDone ? 'Marqué comme terminé (cliquer pour basculer)' : 'Marquer cet élément comme terminé'}
                          style={{
                            width: collapsed ? 23 : 26,
                            height: collapsed ? 23 : 26,
                            borderRadius: '50%',
                            border: `1.5px solid ${status.isDone ? 'var(--emerald)' : 'var(--border)'}`,
                            background: status.isDone ? 'var(--emerald)' : 'var(--bg-base)',
                            color: status.isDone ? '#fff' : 'var(--text-subtle)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                            marginTop: collapsed ? 0 : 2,
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {status.isDone ? <CheckCircle2 size={collapsed ? 13 : 15} /> : <span style={{ fontSize: '0.68rem', fontWeight: 800 }}>{realIdx + 1}</span>}
                        </button>

                        {collapsed ? (
                          /* ── Ultra-Compact Single-Line View (~42px tall) ── */
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flex: 1, minWidth: 0, flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                            <button
                              type="button"
                              onClick={() => toggleItemCollapsed(item.id)}
                              title="Cliquer pour déplier les détails"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                padding: 0,
                                textAlign: 'left',
                                fontWeight: 800,
                                fontSize: '0.84rem',
                                color: 'var(--text-main)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                flex: 1,
                                minWidth: 110,
                                cursor: 'pointer',
                              }}
                              dir="auto"
                            >
                              {formatPlainSelectTitle(item.title)}
                            </button>

                            <span style={{ fontSize: '0.61rem', padding: '0.1rem 0.4rem', borderRadius: 5, background: badge.bg, color: badge.color, fontWeight: 800, flexShrink: 0 }}>
                              {badge.label}
                            </span>

                            <span style={{ fontSize: '0.61rem', padding: '0.1rem 0.38rem', borderRadius: 5, background: item.semester === 'S2' ? 'rgba(14, 165, 233, 0.1)' : 'rgba(99, 102, 241, 0.08)', color: item.semester === 'S2' ? '#0284c7' : 'var(--violet)', fontWeight: 800, flexShrink: 0 }}>
                              {item.semester || 'S1'}
                            </span>

                            <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '0.1rem 0.42rem', borderRadius: 6, background: status.bg, color: status.color, flexShrink: 0, whiteSpace: 'nowrap' }}>
                              {status.label}
                            </span>

                            {linkedLesson && (
                              <a
                                href={`/admin/lessons/${encodeURIComponent(linkedLesson.id)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Ouvrir : ${formatPlainSelectTitle(linkedLesson.title)}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  padding: '0.14rem 0.42rem',
                                  borderRadius: 6,
                                  background: 'rgba(16, 185, 129, 0.1)',
                                  border: '1px solid rgba(16, 185, 129, 0.28)',
                                  color: '#047857',
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                  flexShrink: 0,
                                }}
                              >
                                <FileText size={11} />
                                <span>Fiche</span>
                              </a>
                            )}
                          </div>
                        ) : (
                          /* ── Full Expanded View ── */
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <button
                              type="button"
                              onClick={() => toggleItemCollapsed(item.id)}
                              title="Cliquer pour réduire cet élément"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                padding: 0,
                                width: '100%',
                                textAlign: 'left',
                                fontWeight: 800,
                                fontSize: '0.89rem',
                                color: 'var(--text-main)',
                                lineHeight: 1.38,
                                cursor: 'pointer',
                              }}
                              dir="auto"
                            >
                              {formatPlainSelectTitle(item.title)}
                            </button>

                            {/* Badges & Metadata Row */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                              <span style={{ fontSize: '0.64rem', padding: '0.12rem 0.45rem', borderRadius: 5, background: badge.bg, color: badge.color, fontWeight: 800 }}>
                                {badge.label}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleToggleItemSemester(item.id)}
                                title="Cliquer pour basculer Semestre 1 ↔ Semestre 2"
                                style={{
                                  fontSize: '0.64rem',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: 5,
                                  border: '1px solid var(--border)',
                                  background: item.semester === 'S2' ? 'rgba(14, 165, 233, 0.1)' : 'rgba(99, 102, 241, 0.08)',
                                  color: item.semester === 'S2' ? '#0284c7' : 'var(--violet)',
                                  fontWeight: 800,
                                  cursor: 'pointer',
                                }}
                              >
                                {item.semester || 'S1'}
                              </button>

                              {(item.plannedHours > 0 || item.weekRange) && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.67rem', color: 'var(--text-subtle)', fontWeight: 600 }}>
                                  <Clock size={11} />
                                  {item.plannedHours ? `${item.plannedHours}h` : ''}
                                  {item.plannedHours && item.weekRange ? ' · ' : ''}
                                  {item.weekRange || ''}
                                </span>
                              )}

                              {/* Status Pill + Revert to Auto button */}
                              <span style={{ fontSize: '0.67rem', fontWeight: 800, padding: '0.12rem 0.48rem', borderRadius: 6, background: status.bg, color: status.color }}>
                                {status.label}
                                {status.isManualOverride ? ' · Manuel' : ''}
                              </span>

                              {status.isManualOverride && (
                                <button
                                  type="button"
                                  onClick={() => handleSetExplicitStatus(item.id, 'auto')}
                                  title="Revenir au suivi automatique du Cahier de textes"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    fontSize: '0.65rem',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: 5,
                                    border: '1px solid var(--border)',
                                    background: 'transparent',
                                    color: 'var(--text-subtle)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <RotateCcw size={10} /> Auto
                                </button>
                              )}
                            </div>

                            {/* Linked Document Row (Assign / Swap / Open / Unlink) */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                              {linkedLesson ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onOpenLesson?.(linkedLesson, { newTab: false })}
                                    title={`Ouvrir la fiche : ${formatPlainSelectTitle(linkedLesson.title)}`}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 5,
                                      fontSize: '0.71rem',
                                      fontWeight: 700,
                                      padding: '0.2rem 0.58rem',
                                      borderRadius: 7,
                                      background: 'rgba(16, 185, 129, 0.1)',
                                      border: '1px solid rgba(16, 185, 129, 0.3)',
                                      color: '#047857',
                                      maxWidth: '100%',
                                      cursor: 'pointer',
                                      transition: 'background 0.15s ease, border-color 0.15s ease',
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = 'rgba(16, 185, 129, 0.18)';
                                      e.currentTarget.style.borderColor = '#10b981';
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = 'rgba(16, 185, 129, 0.1)';
                                      e.currentTarget.style.borderColor = 'rgba(16, 185, 129, 0.3)';
                                    }}
                                  >
                                    <FileText size={11} style={{ flexShrink: 0 }} />
                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
                                      {formatPlainSelectTitle(linkedLesson.title)}
                                    </span>
                                  </button>
                                  <a
                                    href={`/admin/lessons/${encodeURIComponent(linkedLesson.id)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Ouvrir la fiche dans un nouvel onglet"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      fontSize: '0.69rem',
                                      fontWeight: 700,
                                      padding: '0.2rem 0.5rem',
                                      borderRadius: 6,
                                      border: '1px solid var(--border)',
                                      background: 'var(--bg-base)',
                                      color: 'var(--text-main)',
                                      textDecoration: 'none',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <ExternalLink size={11} /> Ouvrir
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLinkingItemId(item.id);
                                      setDocSearch('');
                                      setDocKindFilter('all');
                                    }}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      fontSize: '0.69rem',
                                      fontWeight: 700,
                                      padding: '0.18rem 0.48rem',
                                      borderRadius: 6,
                                      border: '1px solid var(--border)',
                                      background: 'var(--bg-base)',
                                      color: 'var(--violet)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <Link2 size={11} /> Changer
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAttachDocumentToItem(item.id, null)}
                                    title="Détacher la fiche"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      padding: '0.18rem 0.38rem',
                                      borderRadius: 6,
                                      border: '1px solid var(--border)',
                                      background: 'transparent',
                                      color: 'var(--text-subtle)',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <Unlink size={11} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLinkingItemId(item.id);
                                    setDocSearch('');
                                    setDocKindFilter('all');
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    fontSize: '0.71rem',
                                    fontWeight: 800,
                                    padding: '0.2rem 0.58rem',
                                    borderRadius: 7,
                                    border: '1px dashed rgba(113, 109, 242, 0.55)',
                                    background: 'rgba(113, 109, 242, 0.06)',
                                    color: 'var(--violet)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Link2 size={12} /> + Associer une fiche
                                </button>
                              )}
                            </div>

                            {/* Thin live progress bar when linked lesson has sections */}
                            {status.total > 1 && (
                              <div style={{ marginTop: '0.45rem', height: 4, borderRadius: 99, background: 'rgba(148, 163, 184, 0.18)', overflow: 'hidden', maxWidth: 260 }}>
                                <div
                                  style={{
                                    width: `${status.pct}%`,
                                    height: '100%',
                                    background: status.isDone ? 'var(--emerald)' : 'var(--violet)',
                                    transition: 'width 0.25s ease',
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Right: Expand/Collapse Chevron + Compact Action Controls */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.24rem', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => toggleItemCollapsed(item.id)}
                          title={collapsed ? 'Déplier cet élément' : 'Réduire cet élément'}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 7,
                            border: '1px solid var(--border)',
                            background: 'var(--bg-base)',
                            color: 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                        </button>
                        {!collapsed && (
                          <button
                            type="button"
                            onClick={() => openInlineInsert(realIdx + 1, item.semester || 'S1')}
                            title="Insérer un élément juste après celui-ci"
                            style={{
                              width: 26,
                              height: 26,
                              borderRadius: 7,
                              border: '1px solid rgba(113, 109, 242, 0.3)',
                              background: 'rgba(113, 109, 242, 0.07)',
                              color: 'var(--violet)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <Plus size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={realIdx === 0}
                          onClick={() => handleMoveByIndex(realIdx, 'up')}
                          title="Monter"
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 7,
                            border: '1px solid var(--border)',
                            background: 'transparent',
                            color: realIdx === 0 ? 'var(--border)' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: realIdx === 0 ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={realIdx === program.length - 1}
                          onClick={() => handleMoveByIndex(realIdx, 'down')}
                          title="Descendre"
                          style={{
                            width: 27,
                            height: 27,
                            borderRadius: 7,
                            border: '1px solid var(--border)',
                            background: 'transparent',
                            color: realIdx === program.length - 1 ? 'var(--border)' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: realIdx === program.length - 1 ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronDown size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(realIdx, item.title)}
                          title="Retirer du programme"
                          style={{
                            width: 27,
                            height: 27,
                            borderRadius: 7,
                            border: '1px solid rgba(239, 68, 68, 0.2)',
                            background: 'rgba(239, 68, 68, 0.05)',
                            color: 'var(--danger)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Interactive Insert-Between Rail after each card */}
                    {insertAtIndex === realIdx + 1 ? (
                      renderInlineInsertBox(realIdx + 1)
                    ) : (
                      <div
                        className="prog-insert-rail"
                        onClick={() => openInlineInsert(realIdx + 1, item.semester || 'S1')}
                      >
                        <span className="prog-insert-pill">
                          <Plus size={11} /> Insérer ici
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Compact Quick Add Sidebar */}
        <div className="glass-panel" style={{ padding: '1.25rem', border: '1px solid var(--border)', margin: 0, position: isMobile ? 'static' : 'sticky', top: 18 }}>
          <h3 style={{ fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-main)', margin: '0 0 1rem 0', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Sparkles size={16} color="var(--violet)" /> Planifier une Activité
          </h3>

          <form onSubmit={handleSidebarAdd} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-subtle)', display: 'block', marginBottom: 4, fontWeight: 700 }}>
                Document de la bibliothèque
              </label>
              <select
                className="input-control"
                value={sideLessonId}
                onChange={(e) => {
                  setSideLessonId(e.target.value);
                  if (e.target.value) setSideCustomTitle('');
                }}
                style={{ width: '100%', fontSize: '0.82rem' }}
              >
                <option value="">-- Choisir une fiche (Cours, Série, Devoir) --</option>
                {renderGroupedLessonOptions()}
              </select>
            </div>

            <div style={{ textAlign: 'center', fontSize: '0.73rem', color: 'var(--text-subtle)', fontWeight: 700 }}>— OU —</div>

            <div>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-subtle)', display: 'block', marginBottom: 4, fontWeight: 700 }}>
                Titre personnalisé
              </label>
              <input
                type="text"
                className="input-control"
                placeholder="Ex: Séance de soutien, Correction DS1..."
                value={sideCustomTitle}
                onChange={(e) => {
                  setSideCustomTitle(e.target.value);
                  if (e.target.value) setSideLessonId('');
                }}
                style={{ width: '100%', fontSize: '0.82rem' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: '0.5rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', display: 'block', marginBottom: 3, fontWeight: 700 }}>Type</label>
                <select
                  className="input-control"
                  value={sideKind}
                  onChange={(e) => setSideKind(e.target.value)}
                  disabled={Boolean(sideLessonId)}
                  style={{ width: '100%', fontSize: '0.78rem', opacity: sideLessonId ? 0.55 : 1 }}
                >
                  {CUSTOM_KIND_OPTIONS.map((k) => (
                    <option key={k.id} value={k.id}>{k.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', display: 'block', marginBottom: 3, fontWeight: 700 }}>Semestre</label>
                <select
                  className="input-control"
                  value={sideSemester}
                  onChange={(e) => setSideSemester(e.target.value)}
                  style={{ width: '100%', fontSize: '0.78rem', fontWeight: 700 }}
                >
                  <option value="S1">S1</option>
                  <option value="S2">S2</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving || (!sideLessonId && !sideCustomTitle.trim())}
              className="btn"
              style={{
                width: '100%',
                padding: '0.68rem',
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                border: 'none',
                fontWeight: 800,
                fontSize: '0.83rem',
                opacity: !sideLessonId && !sideCustomTitle.trim() ? 0.55 : 1,
              }}
            >
              <Plus size={15} /> Ajouter au programme
            </button>
          </form>

          <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border)', fontSize: '0.73rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            <strong>Astuce :</strong> cliquez sur le cercle à gauche d&apos;un cours pour le marquer <strong>Terminé ✓</strong> pour <strong>{classObj?.name}</strong> uniquement.
          </div>
        </div>
      </div>

      {/* ── Modal 1: Import from Periodic Distribution (Note 142-08) ── */}
      {showImportModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setShowImportModal(false); }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10085,
              background: 'rgba(15, 23, 42, 0.58)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              padding: isMobile ? 0 : '1rem',
            }}
          >
            <div
              className="animate-fade-in"
              style={{
                width: '100%',
                maxWidth: 540,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: isMobile ? '20px 20px 0 0' : 18,
                padding: '1.35rem',
                boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Calendar size={18} color="var(--violet)" /> Importer la Répartition Périodique (142-08)
                </h3>
                <button type="button" onClick={() => setShowImportModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: '0.65rem 0.85rem', borderRadius: 10, background: 'rgba(16, 185, 129, 0.09)', border: '1px solid rgba(16, 185, 129, 0.28)', fontSize: '0.78rem', color: '#047857', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 7 }}>
                <ShieldCheck size={16} style={{ flexShrink: 0 }} />
                <span>Garantie sécurité : vos séances du Cahier de textes et vos fiches déjà associées sont 100% conservées.</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1rem' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 9,
                    padding: '0.72rem 0.85rem',
                    borderRadius: 11,
                    border: `1.5px solid ${importMode === 'merge' ? 'var(--violet)' : 'var(--border)'}`,
                    background: importMode === 'merge' ? 'rgba(113, 109, 242, 0.08)' : 'var(--bg-base)',
                    cursor: 'pointer',
                  }}
                >
                  <input type="radio" name="impMode" checked={importMode === 'merge'} onChange={() => setImportMode('merge')} style={{ marginTop: 3, accentColor: 'var(--violet)' }} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--text-main)' }}>Fusionner (Recommandé)</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Garde votre ordre actuel, enrichit les chapitres existants (S1/S2, heures) et ajoute uniquement les chapitres manquants.</div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 9,
                    padding: '0.72rem 0.85rem',
                    borderRadius: 11,
                    border: `1.5px solid ${importMode === 'reorder' ? 'var(--violet)' : 'var(--border)'}`,
                    background: importMode === 'reorder' ? 'rgba(113, 109, 242, 0.08)' : 'var(--bg-base)',
                    cursor: 'pointer',
                  }}
                >
                  <input type="radio" name="impMode" checked={importMode === 'reorder'} onChange={() => setImportMode('reorder')} style={{ marginTop: 3, accentColor: 'var(--violet)' }} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem', color: 'var(--text-main)' }}>Réorganiser dans l&apos;ordre officiel S1 → S2</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Range tous les chapitres selon la Note 142-08 tout en conservant vos liens vers les fiches, les séries et le Cahier de textes.</div>
                  </div>
                </label>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1.2rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', color: 'var(--text-main)' }}>
                  <input type="checkbox" checked={importIncludeExams} onChange={(e) => setImportIncludeExams(e.target.checked)} style={{ accentColor: 'var(--violet)' }} />
                  Inclure les jalons des Devoirs Surveillés (DS1, DS2, DS3...)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', color: 'var(--text-main)' }}>
                  <input type="checkbox" checked={importAutoLink} onChange={(e) => setImportAutoLink(e.target.checked)} style={{ accentColor: 'var(--violet)' }} />
                  Associer automatiquement les fiches correspondantes de votre bibliothèque
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem' }}>
                <button type="button" onClick={() => setShowImportModal(false)} className="btn-outline" style={{ padding: '0.55rem 1rem', borderRadius: 9, fontWeight: 700, fontSize: '0.82rem' }}>
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleRunDistributionImport}
                  className="btn"
                  style={{ padding: '0.55rem 1.15rem', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, #4f46e5, #059669)', color: '#fff', fontWeight: 800, fontSize: '0.82rem' }}
                >
                  Importer la Répartition ({isArMode ? 'عربي' : 'BIOF'})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ── Modal 2: Document Linker Modal / Bottom Sheet ── */}
      {linkingTargetItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => { if (e.target === e.currentTarget) setLinkingItemId(null); }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10085,
              background: 'rgba(15, 23, 42, 0.58)',
              backdropFilter: 'blur(5px)',
              display: 'flex',
              alignItems: isMobile ? 'flex-end' : 'center',
              justifyContent: 'center',
              padding: isMobile ? 0 : '1rem',
            }}
          >
            <div
              className="animate-fade-in"
              style={{
                width: '100%',
                maxWidth: 580,
                maxHeight: '86vh',
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                borderRadius: isMobile ? '20px 20px 0 0' : 18,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35)',
              }}
            >
              <div style={{ padding: '1.1rem 1.25rem 0.85rem', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 900, color: 'var(--text-main)' }}>
                      Associer une fiche de la bibliothèque
                    </h3>
                    <div style={{ fontSize: '0.78rem', color: 'var(--violet)', fontWeight: 700, marginTop: 2 }} dir="auto">
                      Chapitre : {formatPlainSelectTitle(linkingTargetItem.title)}
                    </div>
                  </div>
                  <button type="button" onClick={() => setLinkingItemId(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                    <X size={18} />
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: '1 1 200px' }}>
                    <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)' }} />
                    <input
                      type="text"
                      value={docSearch}
                      onChange={(e) => setDocSearch(e.target.value)}
                      placeholder="Rechercher une fiche..."
                      style={{ width: '100%', height: 35, paddingLeft: 28, paddingRight: 10, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontSize: '0.8rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <select
                    value={docKindFilter}
                    onChange={(e) => setDocKindFilter(e.target.value)}
                    style={{ height: 35, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontSize: '0.78rem', padding: '0 0.6rem', fontWeight: 700 }}
                  >
                    <option value="all">Tous types</option>
                    <option value="course">Cours</option>
                    <option value="exercises">Séries</option>
                    <option value="summary">Résumés</option>
                    <option value="homework">Devoirs</option>
                    <option value="devoir_prime">Devoir Prime</option>
                  </select>
                </div>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {linkerCandidates.length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    Aucune fiche trouvée pour ce niveau.
                  </div>
                ) : (
                  linkerCandidates.map(({ doc, kind, score }) => {
                    const isCurrent = String(linkingTargetItem.lessonId || '') === String(doc.id);
                    const b = getProgramItemBadge({ docType: kind, title: doc.title }, doc);
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => handleAttachDocumentToItem(linkingTargetItem.id, doc)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          padding: '0.65rem 0.85rem',
                          borderRadius: 10,
                          border: `1.5px solid ${isCurrent ? 'var(--emerald)' : score >= 0.45 ? 'rgba(113, 109, 242, 0.35)' : 'var(--border)'}`,
                          background: isCurrent ? 'rgba(16, 185, 129, 0.08)' : 'var(--bg-base)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: '0.83rem', color: 'var(--text-main)' }} dir="auto">
                            {formatPlainSelectTitle(doc.title)}
                          </div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 3 }}>
                            <span style={{ fontSize: '0.65rem', padding: '1px 6px', borderRadius: 5, background: b.bg, color: b.color, fontWeight: 800 }}>
                              {b.label}
                            </span>
                            {score >= 0.45 && (
                              <span style={{ fontSize: '0.65rem', color: 'var(--violet)', fontWeight: 800 }}>
                                ★ Suggestion recommandée
                              </span>
                            )}
                          </div>
                        </div>
                        {isCurrent ? (
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--emerald)', flexShrink: 0 }}>✓ Liée</span>
                        ) : (
                          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--violet)', flexShrink: 0 }}>Choisir</span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
