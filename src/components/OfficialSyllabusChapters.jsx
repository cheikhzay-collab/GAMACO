// src/components/OfficialSyllabusChapters.jsx
// Shared Numbered Moroccan Official Syllabus Renderer for both Visitor Home & Student Mode.
// Structured strictly according to Moroccan Ministerial Note 142-08:
//  - Chapter cards contain 2 clean slots: Cours & Résumé | Série d'Exercices
//  - Standalone Devoir Milestone cards appear AFTER their covered group of chapters,
//    with a distinct evaluation badge/color and 2 dedicated slots: Devoir Surveillé (DS) | Devoir à la maison (DM).

import { useMemo, useState } from 'react';
import {
  BookOpen, ClipboardList, Award, CheckCircle2, FolderOpen,
  AlertTriangle, Sparkles, LockOpen, ChevronDown, ChevronsUpDown,
  ShieldCheck, Home,
} from 'lucide-react';
import {
  getSyllabusForLevel,
  buildSyllabusTimeline,
  isDevoirMilestoneKey,
  isDevoirCategory,
  resolveDevoirKind,
  findMilestoneForLegacyChapter,
} from '../utils/moroccanSyllabus';
import { renderWithMath } from '../utils/mathRenderer';

const DEFAULT_DOC_BADGES = {
  devoir_prime:       { labelFr: 'DEVOIR PRIME ⭐', labelAr: 'فرض ممتاز ⭐', color: '#D97706', bg: 'rgba(223, 170, 86, 0.14)' },
  homework:           { labelFr: 'Devoir surveillé', labelAr: 'فرض محروس', color: '#E11D48', bg: 'rgba(225, 29, 72, 0.12)' },
  devoir_maison:      { labelFr: 'Devoir maison', labelAr: 'فرض منزلي', color: '#0D9488', bg: 'rgba(13, 148, 136, 0.12)' },
  devoir_libre:       { labelFr: 'Devoir libre', labelAr: 'فرض منزلي', color: '#0D9488', bg: 'rgba(13, 148, 136, 0.12)' },
  national:           { labelFr: 'Examen National', labelAr: 'امتحان وطني', color: '#9893E6', bg: 'rgba(152, 147, 230, 0.14)' },
  concours:           { labelFr: 'Concours', labelAr: 'مباراة', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  exercice_synthese:  { labelFr: 'Synthèse ✍️', labelAr: 'تمرين توليفي ✍️', color: '#1D4ED8', bg: 'rgba(37, 99, 235, 0.13)' },
  olympiades:         { labelFr: '🏆 Olympiades', labelAr: '🏆 أولمبياد', color: '#92660A', bg: 'rgba(212, 175, 55, 0.18)' },
  exercises:          { labelFr: "Série d'exercices", labelAr: 'سلسلة تمارين', color: '#DFAA56', bg: 'rgba(223, 170, 86, 0.14)' },
  summary:            { labelFr: 'Résumé de cours', labelAr: 'ملخص درس', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  ebook:              { labelFr: 'E-Book', labelAr: 'كتاب إلكتروني', color: '#6EB0EC', bg: 'rgba(110, 176, 236, 0.14)' },
  course:             { labelFr: 'Cours complet', labelAr: 'درس مفصل', color: '#8B92F6', bg: 'rgba(139, 146, 246, 0.14)' },
};

const DS_COLOR = '#e11d48';
const DS_BG = 'rgba(225, 29, 72, 0.11)';
const DM_COLOR = '#0d9488';
const DM_BG = 'rgba(13, 148, 136, 0.12)';

export default function OfficialSyllabusChapters({
  branchId,
  items = [],
  customChapters = [],
  lang = 'fr',
  isMobile = false,
  studentMode = false,
  showSolutionsPublic = true,
  semesterFilter = 'all',
  categoryFilter = 'all', // 'all' | 'course' | 'exercises' | 'devoir'
  statusFilter = 'all', // studentMode only: 'all' | 'todo' | 'done'
  onlyWithContent = false,
  includeUnassigned = false,
  compactEmptyChapters = true,
  searchTerm = '',
  completedIds = [],
  weakTopics = [],
  currentChapterKey = '',
  latestClassTopic = '',
  onOpenDoc,
  onToggleComplete,
  onPracticeWeakChapter,
  emptyMessage,
  extraFooterAction = null,
}) {
  const isAr = lang === 'ar';
  const [expandedOverrides, setExpandedOverrides] = useState({});
  const completedSet = useMemo(() => new Set((completedIds || []).map(String)), [completedIds]);

  const weakKeywords = useMemo(
    () => (Array.isArray(weakTopics) ? weakTopics.map(w => String(w?.name || w || '').toLowerCase().trim()).filter(Boolean) : []),
    [weakTopics]
  );

  const syllabusData = useMemo(() => {
    if (!branchId || branchId === 'all') {
      return { timeline: [], unassigned: [], totalDocs: 0, doneDocs: 0 };
    }

    const baseChapters = getSyllabusForLevel(branchId, customChapters);
    const rawTimeline = buildSyllabusTimeline(branchId, customChapters);
    const chapterMetaByKey = new Map(baseChapters.map(c => [c.key, c]));
    const q = searchTerm.trim().toLowerCase();

    const matchesFilter = (it) => {
      const itIsDevoir = isDevoirCategory(it.category, it.docType);
      if (categoryFilter === 'devoir' && !itIsDevoir) return false;
      if (categoryFilter === 'course' && (itIsDevoir || it.category === 'exercises')) return false;
      if (categoryFilter === 'exercises' && it.category !== 'exercises') return false;

      if (studentMode && statusFilter !== 'all') {
        const done = completedSet.has(String(it.id));
        if (statusFilter === 'done' && !done) return false;
        if (statusFilter === 'todo' && done) return false;
      }
      if (q) {
        const hay = `${it.title || ''} ${it.originalTitle || ''} ${it.subject || ''} ${it.teacher || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const byChapter = new Map();
    const byMilestone = new Map();
    for (const node of rawTimeline) {
      if (node.kind === 'chapter') {
        byChapter.set(node.key, { ...node, courses: [], exercises: [] });
      } else {
        byMilestone.set(node.key, { ...node, dsDocs: [], dmDocs: [] });
      }
    }

    const unassigned = [];
    let totalDocs = 0;
    let doneDocs = 0;

    for (const it of items) {
      const itIsDevoir = isDevoirCategory(it.category, it.docType);
      const rawKey = it.chapterKey || '';

      // 1. Explicitly assigned to a Devoir Milestone (`devoir::...`)
      if (isDevoirMilestoneKey(rawKey) && byMilestone.has(rawKey)) {
        const targetM = byMilestone.get(rawKey);
        totalDocs++;
        if (completedSet.has(String(it.id))) doneDocs++;
        if (resolveDevoirKind(it) === 'dm') targetM.dmDocs.push(it);
        else targetM.dsDocs.push(it);
        continue;
      }

      // 2. Legacy devoir assigned to a chapter key -> route seamlessly to the covering official milestone!
      if (itIsDevoir && rawKey && byChapter.has(rawKey)) {
        const fallbackM = findMilestoneForLegacyChapter(branchId, rawKey);
        if (fallbackM && byMilestone.has(fallbackM.key)) {
          const targetM = byMilestone.get(fallbackM.key);
          totalDocs++;
          if (completedSet.has(String(it.id))) doneDocs++;
          if (resolveDevoirKind(it) === 'dm') targetM.dmDocs.push(it);
          else targetM.dsDocs.push(it);
          continue;
        }
      }

      // 3. Regular Course or Exercise Series assigned to a Chapter
      if (rawKey && byChapter.has(rawKey)) {
        const targetCh = byChapter.get(rawKey);
        totalDocs++;
        if (completedSet.has(String(it.id))) doneDocs++;
        if (it.category === 'exercises') targetCh.exercises.push(it);
        else targetCh.courses.push(it);
        continue;
      }

      // 4. Unassigned document belonging to this branch
      if (includeUnassigned && it.normalizedLevel === branchId) {
        totalDocs++;
        if (completedSet.has(String(it.id))) doneDocs++;
        if (matchesFilter(it)) {
          unassigned.push(it);
        }
      }
    }

    const enrichedTimeline = [];

    for (const node of rawTimeline) {
      if (semesterFilter !== 'all' && node.semester !== semesterFilter) continue;

      if (node.kind === 'chapter') {
        // When filtering exclusively by Devoirs, skip lesson chapters
        if (categoryFilter === 'devoir') continue;

        const ch = byChapter.get(node.key);
        const allChapDocs = [...ch.courses, ...ch.exercises];
        if (onlyWithContent && allChapDocs.length === 0) continue;

        const filteredCourses = ch.courses.filter(matchesFilter);
        const filteredExercises = ch.exercises.filter(matchesFilter);
        const matchedAnyDoc = filteredCourses.length > 0 || filteredExercises.length > 0;

        if (categoryFilter !== 'all' && !matchedAnyDoc) {
          if (onlyWithContent || allChapDocs.length > 0) continue;
        }
        if (studentMode && statusFilter !== 'all' && !matchedAnyDoc) continue;

        if (q) {
          const chapHay = `${ch.titleFr} ${ch.titleAr}`.toLowerCase();
          if (!chapHay.includes(q) && !matchedAnyDoc) continue;
        }

        const chapDoneCount = allChapDocs.filter(d => completedSet.has(String(d.id))).length;
        const chapLower = `${ch.titleFr} ${ch.titleAr}`.toLowerCase();
        const isWeak =
          studentMode &&
          weakKeywords.some(wk => wk.length >= 4 && (chapLower.includes(wk) || wk.split(/\s+/).some(tok => tok.length >= 5 && chapLower.includes(tok))));
        const topicLower = String(latestClassTopic || '').toLowerCase().trim();
        const isInClass =
          studentMode &&
          ((currentChapterKey && ch.key === currentChapterKey) ||
            (topicLower.length >= 4 && (chapLower.includes(topicLower) || topicLower.includes(ch.titleFr.toLowerCase()))));

        enrichedTimeline.push({
          ...ch,
          kind: 'chapter',
          totalCount: allChapDocs.length,
          doneCount: chapDoneCount,
          isWeak,
          isInClass,
          courses: filteredCourses,
          exercises: filteredExercises,
        });
      } else {
        // Devoir Milestone Node
        if (categoryFilter === 'course' || categoryFilter === 'exercises') continue;

        const m = byMilestone.get(node.key);
        const allDevoirs = [...m.dsDocs, ...m.dmDocs];
        if (onlyWithContent && allDevoirs.length === 0) continue;

        const filteredDs = m.dsDocs.filter(matchesFilter);
        const filteredDm = m.dmDocs.filter(matchesFilter);
        const matchedAnyDoc = filteredDs.length > 0 || filteredDm.length > 0;

        if (studentMode && statusFilter !== 'all' && !matchedAnyDoc) continue;

        const coveredChapters = (m.coveredChapterKeys || [])
          .map(ck => chapterMetaByKey.get(ck))
          .filter(Boolean);

        if (q) {
          const covHay = coveredChapters.map(c => `${c.titleFr} ${c.titleAr}`).join(' ');
          const mHay = `${m.titleFr} ${m.titleAr} devoir controle فرض محروس منزلي ds dm ${covHay}`.toLowerCase();
          if (!mHay.includes(q) && !matchedAnyDoc) continue;
        }

        const doneCount = allDevoirs.filter(d => completedSet.has(String(d.id))).length;

        enrichedTimeline.push({
          ...m,
          kind: 'devoir',
          totalCount: allDevoirs.length,
          doneCount,
          coveredChapters,
          dsDocs: filteredDs,
          dmDocs: filteredDm,
        });
      }
    }

    return { timeline: enrichedTimeline, unassigned, totalDocs, doneDocs };
  }, [branchId, customChapters, items, searchTerm, categoryFilter, studentMode, statusFilter, semesterFilter, onlyWithContent, includeUnassigned, completedSet, weakKeywords, currentChapterKey, latestClassTopic]);

  const populatedNodes = useMemo(
    () => syllabusData.timeline.filter(n => n.totalCount > 0),
    [syllabusData.timeline]
  );

  const populatedChapterCount = useMemo(
    () => populatedNodes.filter(n => n.kind === 'chapter').length,
    [populatedNodes]
  );

  const populatedDevoirCount = useMemo(
    () => populatedNodes.filter(n => n.kind === 'devoir').length,
    [populatedNodes]
  );

  const isFilteringActive = Boolean(searchTerm.trim()) || categoryFilter !== 'all';

  const getIsExpanded = (node) => {
    const mapKey = `${branchId}::${node.key}`;
    if (Object.prototype.hasOwnProperty.call(expandedOverrides, mapKey)) {
      return expandedOverrides[mapKey];
    }
    if (isFilteringActive) return true;
    if (node.kind === 'chapter' && node.isInClass) return true;
    // Keep populated Devoir Milestones open by default when there are only a few, or single item
    if (node.kind === 'devoir' && populatedNodes.length <= 4) return true;
    return populatedNodes.length === 1;
  };

  const toggleNode = (node) => {
    const mapKey = `${branchId}::${node.key}`;
    const curr = getIsExpanded(node);
    setExpandedOverrides(prev => ({ ...prev, [mapKey]: !curr }));
  };

  const allPopulatedExpanded = populatedNodes.length > 0 && populatedNodes.every(getIsExpanded);

  const handleToggleAll = () => {
    const targetState = !allPopulatedExpanded;
    setExpandedOverrides(prev => {
      const next = { ...prev };
      populatedNodes.forEach(n => {
        next[`${branchId}::${n.key}`] = targetState;
      });
      return next;
    });
  };

  if (syllabusData.timeline.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
        <FolderOpen size={38} style={{ opacity: 0.3, marginBottom: '0.6rem' }} />
        <p style={{ margin: 0, fontWeight: 700 }}>
          {emptyMessage || (isAr ? 'لا توجد دروس أو فروض مطابقة لهذا البحث حالياً.' : 'Aucun chapitre ou devoir ne correspond à ce filtre.')}
        </p>
      </div>
    );
  }

  const renderSlot = (slotTitleFr, slotTitleAr, slotColor, slotBg, SlotIcon, docList, emptyTextFr, emptyTextAr) => (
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
        <span style={{ fontSize: '0.75rem', fontWeight: 800, color: slotColor, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          <SlotIcon size={14} />
          {isAr ? slotTitleAr : slotTitleFr}
        </span>
        <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.08rem 0.44rem', borderRadius: '99px', background: slotBg, color: slotColor }}>
          {docList.length}
        </span>
      </div>

      {docList.length === 0 ? (
        <div style={{ fontSize: '0.73rem', color: 'var(--text-subtle)', fontStyle: 'italic', padding: '0.2rem 0' }}>
          {isAr ? (emptyTextAr || 'قريباً — في انتظار الإضافة') : (emptyTextFr || 'À venir — non encore publié')}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.38rem' }}>
          {docList.map((doc) => {
            const isDone = studentMode && completedSet.has(String(doc.id));
            const canSeeSolution = studentMode || (showSolutionsPublic !== false);
            return (
              <div
                key={doc.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  width: '100%',
                  padding: '0.46rem 0.6rem',
                  borderRadius: '9px',
                  border: isDone ? '1px solid rgba(16, 185, 129, 0.42)' : `1px solid ${slotColor}33`,
                  background: isDone ? 'rgba(16, 185, 129, 0.08)' : slotBg,
                  transition: 'transform 0.14s ease',
                }}
              >
                {studentMode && typeof onToggleComplete === 'function' && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleComplete(doc.id, e);
                    }}
                    title={isDone ? 'Marqué comme terminé' : 'Marquer comme terminé'}
                    aria-label={isDone ? 'Marqué comme terminé' : 'Marquer comme terminé'}
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '6px',
                      border: isDone ? 'none' : '1.5px solid var(--border-hover, var(--border))',
                      background: isDone ? 'var(--emerald)' : 'var(--surface-1)',
                      color: isDone ? '#ffffff' : 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                      padding: 0,
                    }}
                  >
                    <CheckCircle2 size={13} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenDoc?.(doc)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: isMobile ? '40px' : 'auto',
                    background: 'none',
                    border: 'none',
                    padding: isMobile ? '0.15rem 0' : 0,
                    textAlign: isAr ? 'right' : 'left',
                    color: 'var(--text-main)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: isMobile ? 'column' : 'row',
                    alignItems: isMobile ? 'stretch' : 'center',
                    justifyContent: 'space-between',
                    gap: isMobile ? '0.32rem' : '0.4rem',
                    fontSize: isMobile ? '0.82rem' : '0.79rem',
                    fontWeight: 700,
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: isMobile ? 'normal' : 'nowrap',
                      minWidth: 0,
                      display: isMobile ? '-webkit-box' : 'inline-flex',
                      WebkitLineClamp: isMobile ? 2 : undefined,
                      WebkitBoxOrient: isMobile ? 'vertical' : undefined,
                      alignItems: isMobile ? undefined : 'center',
                      gap: isMobile ? undefined : '0.35rem',
                      lineHeight: isMobile ? 1.38 : undefined,
                    }}
                  >
                    {!isMobile && ['summary', 'devoir_prime', 'national', 'concours', 'ebook', 'exercice_synthese', 'olympiades'].includes(doc.docType) && (
                      <span
                        style={{
                          padding: '0.06rem 0.36rem',
                          borderRadius: '5px',
                          fontSize: '0.6rem',
                          fontWeight: 900,
                          flexShrink: 0,
                          background: DEFAULT_DOC_BADGES[doc.docType]?.bg || slotBg,
                          color: DEFAULT_DOC_BADGES[doc.docType]?.color || slotColor,
                        }}
                      >
                        {doc.docType === 'devoir_prime' ? 'PRIME ⭐' : (isAr ? DEFAULT_DOC_BADGES[doc.docType]?.labelAr : DEFAULT_DOC_BADGES[doc.docType]?.labelFr)}
                      </span>
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: isMobile ? 'normal' : 'nowrap' }}>
                      {renderWithMath(doc.title)}
                    </span>
                  </span>
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      color: slotColor,
                      flexShrink: 0,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: isMobile ? 'space-between' : 'flex-end',
                      flexWrap: 'wrap',
                      gap: '4px',
                      width: isMobile ? '100%' : 'auto',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      {isMobile && ['summary', 'devoir_prime', 'national', 'concours', 'ebook', 'exercice_synthese', 'olympiades'].includes(doc.docType) && (
                        <span
                          style={{
                            padding: '0.08rem 0.42rem',
                            borderRadius: '5px',
                            fontSize: '0.62rem',
                            fontWeight: 900,
                            background: DEFAULT_DOC_BADGES[doc.docType]?.bg || slotBg,
                            color: DEFAULT_DOC_BADGES[doc.docType]?.color || slotColor,
                          }}
                        >
                          {doc.docType === 'devoir_prime' ? 'PRIME ⭐' : (isAr ? DEFAULT_DOC_BADGES[doc.docType]?.labelAr : DEFAULT_DOC_BADGES[doc.docType]?.labelFr)}
                        </span>
                      )}
                      {studentMode && doc.isPublicApproved === false && (
                        <span
                          title="Contenu réservé aux élèves inscrits"
                          style={{
                            padding: '0.08rem 0.35rem',
                            borderRadius: '5px',
                            background: 'var(--violet-soft)',
                            color: 'var(--violet)',
                            fontSize: '0.62rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '2px',
                          }}
                        >
                          <LockOpen size={10} /> Élève
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginInlineStart: isMobile ? 'auto' : 0 }}>
                      {doc.hasSolutions && canSeeSolution && <CheckCircle2 size={11} />}
                      <span>{isAr ? 'فتح' : 'Ouvrir'}</span>
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.72rem' }}>
      {/* Slim Expand / Collapse All Control Bar */}
      {populatedNodes.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', paddingInline: '0.15rem' }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            {isAr
              ? `${populatedChapterCount} فصل${populatedDevoirCount > 0 ? ` · ${populatedDevoirCount} محطة فرض` : ''} — اضغط للفتح أو الطيّ`
              : `${populatedChapterCount} chapitre${populatedChapterCount > 1 ? 's' : ''}${populatedDevoirCount > 0 ? ` · ${populatedDevoirCount} devoir${populatedDevoirCount > 1 ? 's' : ''}` : ''} — cliquez pour déplier / replier`}
          </span>
          <button
            type="button"
            onClick={handleToggleAll}
            className="btn-outline"
            style={{
              padding: '0.28rem 0.72rem',
              borderRadius: '99px',
              fontSize: '0.72rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.32rem',
              whiteSpace: 'nowrap',
            }}
          >
            <ChevronsUpDown size={13} />
            <span>
              {allPopulatedExpanded
                ? (isAr ? 'طيّ الكل' : 'Tout replier')
                : (isAr ? 'فتح الكل' : 'Tout déplier')}
            </span>
          </button>
        </div>
      )}

      {syllabusData.timeline.map((node) => {
        /* ════════════════════════════════════════════════════════════════
           A) STANDALONE DEVOIR MILESTONE CARD (between chapters, distinct color & DS/DM slots!)
           ════════════════════════════════════════════════════════════════ */
        if (node.kind === 'devoir') {
          const hasAnyDevoir = node.totalCount > 0;
          const isExpanded = hasAnyDevoir ? getIsExpanded(node) : !compactEmptyChapters;
          const mPct = node.totalCount > 0 ? Math.round((node.doneCount / node.totalCount) * 100) : 0;

          if (!hasAnyDevoir && compactEmptyChapters) {
            return (
              <div
                key={node.key}
                style={{
                  background: 'linear-gradient(135deg, rgba(225, 29, 72, 0.055), rgba(13, 148, 136, 0.045))',
                  border: '1px dashed rgba(225, 29, 72, 0.34)',
                  borderInlineStart: `3.5px solid ${DS_COLOR}`,
                  borderRadius: '13px',
                  padding: isMobile ? '0.62rem 0.82rem' : '0.66rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.55rem',
                  opacity: 0.86,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: '1 1 200px' }}>
                  <span
                    style={{
                      padding: '0.24rem 0.52rem',
                      borderRadius: '8px',
                      background: DS_BG,
                      border: `1px solid ${DS_COLOR}44`,
                      color: DS_COLOR,
                      fontWeight: 900,
                      fontSize: '0.73rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      flexShrink: 0,
                    }}
                  >
                    <Award size={13} />
                    <span>D{node.num}</span>
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: isMobile ? '0.82rem' : '0.86rem', fontWeight: 850, color: 'var(--text-main)', lineHeight: 1.3 }}>
                      {isAr ? node.titleAr : node.titleFr}
                    </div>
                    {node.coveredChapters.length > 0 && (
                      <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: isMobile ? 'normal' : 'nowrap' }}>
                        {isAr ? 'يشمل: ' : 'Porte sur : '}
                        {node.coveredChapters.map(c => `${String(c.num).padStart(2, '0')} ${isAr ? c.titleAr : c.titleFr}`).join(' · ')}
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                  <span style={{ fontSize: '0.67rem', fontWeight: 700, color: DS_COLOR, fontStyle: 'italic' }}>
                    {isAr ? 'محطة فرض — قريباً' : 'Étape devoir — À venir'}
                  </span>
                  <span
                    style={{
                      padding: '0.14rem 0.5rem',
                      borderRadius: '99px',
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      background: DS_BG,
                      color: DS_COLOR,
                    }}
                  >
                    {node.semester}
                  </span>
                </div>
              </div>
            );
          }

          return (
            <div
              key={node.key}
              style={{
                background: 'linear-gradient(135deg, rgba(225, 29, 72, 0.065) 0%, rgba(13, 148, 136, 0.05) 100%)',
                border: `1.5px solid ${hasAnyDevoir ? 'rgba(225, 29, 72, 0.36)' : 'rgba(225, 29, 72, 0.25)'}`,
                borderInlineStart: `4px solid ${DS_COLOR}`,
                borderRadius: '16px',
                padding: isMobile ? '0.82rem 0.88rem' : '0.92rem 1.15rem',
                transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                boxShadow: isExpanded ? '0 8px 24px rgba(225, 29, 72, 0.08)' : 'none',
              }}
            >
              {/* Devoir Milestone Accordion Header */}
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isExpanded}
                onClick={() => hasAnyDevoir && toggleNode(node)}
                onKeyDown={(e) => {
                  if (hasAnyDevoir && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    toggleNode(node);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                  cursor: hasAnyDevoir ? 'pointer' : 'default',
                  userSelect: 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '0.58rem' : '0.75rem', minWidth: 0, flex: '1 1 220px' }}>
                  <span
                    style={{
                      minWidth: '38px',
                      height: '38px',
                      padding: '0 0.45rem',
                      borderRadius: '11px',
                      background: mPct === 100 && hasAnyDevoir
                        ? 'var(--emerald)'
                        : 'linear-gradient(135deg, #e11d48 0%, #be123c 100%)',
                      color: '#ffffff',
                      fontWeight: 900,
                      fontSize: '0.78rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '3px',
                      flexShrink: 0,
                      boxShadow: '0 4px 12px rgba(225, 29, 72, 0.28)',
                    }}
                  >
                    <Award size={14} />
                    <span>D{node.num}</span>
                  </span>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          fontSize: '0.62rem',
                          fontWeight: 900,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          padding: '0.1rem 0.45rem',
                          borderRadius: '99px',
                          background: DS_BG,
                          color: DS_COLOR,
                        }}
                      >
                        {isAr ? 'محطة فرض دوري' : 'Étape Évaluation · 142-08'}
                      </span>
                    </div>
                    <h4 style={{ margin: '2px 0 0', fontSize: isMobile ? '0.94rem' : '1.02rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.3 }}>
                      {isAr ? node.titleAr : node.titleFr}
                    </h4>
                    {/* Covered Chapters Pills */}
                    {node.coveredChapters.length > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', marginTop: '0.32rem' }}>
                        <span style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-subtle)' }}>
                          {isAr ? 'الدروس المشمولة:' : 'Chapitres couverts :'}
                        </span>
                        {node.coveredChapters.map((c) => (
                          <span
                            key={c.key}
                            style={{
                              fontSize: '0.66rem',
                              fontWeight: 700,
                              padding: '0.08rem 0.42rem',
                              borderRadius: '6px',
                              background: 'var(--surface-1)',
                              border: '1px solid var(--border)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {String(c.num).padStart(2, '0')} · {renderWithMath(isAr ? c.titleAr : c.titleFr)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Summary Pills */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap', flexShrink: 0 }}>
                  {node.dsDocs.length > 0 && (
                    <span
                      style={{
                        padding: '0.2rem 0.56rem',
                        borderRadius: '8px',
                        fontSize: '0.69rem',
                        fontWeight: 800,
                        background: DS_BG,
                        color: DS_COLOR,
                        border: `1px solid ${DS_COLOR}33`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                    >
                      <ShieldCheck size={12} />
                      {node.dsDocs.length} {isAr ? 'محروس' : 'DS'}
                    </span>
                  )}
                  {node.dmDocs.length > 0 && (
                    <span
                      style={{
                        padding: '0.2rem 0.56rem',
                        borderRadius: '8px',
                        fontSize: '0.69rem',
                        fontWeight: 800,
                        background: DM_BG,
                        color: DM_COLOR,
                        border: `1px solid ${DM_COLOR}33`,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                    >
                      <Home size={12} />
                      {node.dmDocs.length} {isAr ? 'منزلي' : 'DM'}
                    </span>
                  )}

                  {studentMode && hasAnyDevoir && (
                    <span
                      style={{
                        padding: '0.18rem 0.52rem',
                        borderRadius: '99px',
                        fontSize: '0.69rem',
                        fontWeight: 800,
                        background: mPct === 100 ? 'var(--emerald-soft)' : 'var(--surface-1)',
                        color: mPct === 100 ? 'var(--emerald)' : 'var(--text-muted)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {node.doneCount}/{node.totalCount}
                    </span>
                  )}

                  <span
                    style={{
                      padding: '0.18rem 0.56rem',
                      borderRadius: '99px',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      background: DS_BG,
                      color: DS_COLOR,
                    }}
                  >
                    {node.semester === 'S2' ? (isAr ? 'الدورة الثانية' : 'Semestre 2') : (isAr ? 'الدورة الأولى' : 'Semestre 1')}
                  </span>

                  {hasAnyDevoir && (
                    <span
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '8px',
                        background: isExpanded ? DS_BG : 'var(--surface-1)',
                        border: `1px solid ${isExpanded ? DS_COLOR + '44' : 'var(--border)'}`,
                        color: isExpanded ? DS_COLOR : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease',
                        transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    >
                      <ChevronDown size={15} />
                    </span>
                  )}
                </div>
              </div>

              {/* Expanded 2-Column Devoir Content: Surveillé (DS) vs Maison (DM) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateRows: isExpanded ? '1fr' : '0fr',
                  opacity: isExpanded ? 1 : 0,
                  transition: 'grid-template-rows 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease',
                }}
              >
                <div style={{ overflow: 'hidden', minHeight: 0 }}>
                  <div style={{ paddingTop: '0.82rem', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '0.65rem' }}>
                    {renderSlot(
                      'Devoir Surveillé (DS)',
                      'فرض محروس (DS)',
                      DS_COLOR,
                      DS_BG,
                      ShieldCheck,
                      node.dsDocs,
                      'Aucun devoir surveillé publié pour cette étape',
                      'لا يوجد فرض محروس منشور بعد لهذه المحطة'
                    )}
                    {renderSlot(
                      'Devoir à la maison (DM)',
                      'فرض منزلي (DM)',
                      DM_COLOR,
                      DM_BG,
                      Home,
                      node.dmDocs,
                      'Aucun devoir à la maison publié pour cette étape',
                      'لا يوجد فرض منزلي منشور بعد لهذه المحطة'
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        }

        /* ════════════════════════════════════════════════════════════════
           B) OFFICIAL LESSON CHAPTER CARD (2 Clean Slots: Cours & Résumé | Série d'Exercices)
           ════════════════════════════════════════════════════════════════ */
        const chap = node;
        const numStr = String(chap.num).padStart(2, '0');
        const hasAnyDoc = chap.totalCount > 0;
        const chapPct = chap.totalCount > 0 ? Math.round((chap.doneCount / chap.totalCount) * 100) : 0;
        const isExpanded = hasAnyDoc ? getIsExpanded(chap) : !compactEmptyChapters;

        if (!hasAnyDoc && compactEmptyChapters) {
          return (
            <div
              key={chap.key}
              style={{
                background: 'var(--surface-2)',
                border: '1px solid var(--border)',
                borderRadius: '13px',
                padding: isMobile ? '0.6rem 0.8rem' : '0.65rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.65rem',
                opacity: 0.78,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                <span
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '8px',
                    background: 'var(--surface-1)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-muted)',
                    fontWeight: 900,
                    fontSize: '0.76rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {numStr}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: isMobile ? '0.82rem' : '0.86rem', fontWeight: 800, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: isMobile ? 'normal' : 'nowrap', lineHeight: 1.35 }}>
                    {renderWithMath(isAr ? chap.titleAr : chap.titleFr)}
                  </div>
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                <span style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-subtle)', fontStyle: 'italic' }}>
                  {isAr ? 'قريباً' : 'À venir'}
                </span>
                <span
                  style={{
                    padding: '0.14rem 0.5rem',
                    borderRadius: '99px',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    background: chap.semester === 'S2' ? 'var(--emerald-soft)' : 'var(--violet-soft)',
                    color: chap.semester === 'S2' ? 'var(--emerald)' : 'var(--violet)',
                  }}
                >
                  {chap.semester}
                </span>
              </div>
            </div>
          );
        }

        return (
          <div
            key={chap.key}
            style={{
              background: isExpanded ? 'var(--surface-2)' : 'var(--surface-1)',
              border: chap.isWeak
                ? '1.5px solid rgba(245, 158, 11, 0.55)'
                : isExpanded && hasAnyDoc
                  ? '1.5px solid rgba(139, 146, 246, 0.38)'
                  : '1px solid var(--border)',
              borderRadius: '16px',
              padding: isMobile ? '0.8rem 0.85rem' : '0.88rem 1.15rem',
              transition: 'background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
              boxShadow: isExpanded ? 'var(--shadow-card)' : 'none',
            }}
          >
            {/* Interactive Accordion Header Row */}
            <div
              role="button"
              tabIndex={0}
              aria-expanded={isExpanded}
              onClick={() => hasAnyDoc && toggleNode(chap)}
              onKeyDown={(e) => {
                if (hasAnyDoc && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  toggleNode(chap);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem',
                cursor: hasAnyDoc ? 'pointer' : 'default',
                userSelect: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', gap: isMobile ? '0.58rem' : '0.7rem', minWidth: 0, flex: '1 1 200px' }}>
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '10px',
                    background: chapPct === 100 && hasAnyDoc
                      ? 'var(--emerald)'
                      : hasAnyDoc
                        ? 'var(--btn-primary-bg)'
                        : 'var(--surface-1)',
                    border: hasAnyDoc ? 'none' : '1px solid var(--border)',
                    color: hasAnyDoc ? '#ffffff' : 'var(--text-muted)',
                    fontWeight: 900,
                    fontSize: '0.85rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {numStr}
                </span>
                <div style={{ minWidth: 0 }}>
                  <h4 style={{ margin: 0, fontSize: isMobile ? '0.93rem' : '1rem', fontWeight: 900, color: 'var(--text-main)', lineHeight: 1.32 }}>
                    {renderWithMath(isAr ? chap.titleAr : chap.titleFr)}
                  </h4>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', marginTop: '1px', fontWeight: 600 }}>
                    {isAr ? chap.titleFr : chap.titleAr}
                  </div>
                </div>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', flexShrink: 0 }}>
                {/* Compact slot count summary pills visible when collapsed */}
                {!isExpanded && hasAnyDoc && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {chap.courses.length > 0 && (
                      <span style={{ padding: '0.18rem 0.55rem', borderRadius: '8px', fontSize: '0.69rem', fontWeight: 800, background: 'var(--violet-soft)', color: 'var(--violet)' }}>
                        {chap.courses.length} {isAr ? 'درس' : 'Cours'}
                      </span>
                    )}
                    {chap.exercises.length > 0 && (
                      <span style={{ padding: '0.18rem 0.55rem', borderRadius: '8px', fontSize: '0.69rem', fontWeight: 800, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                        {chap.exercises.length} {isAr ? 'تمارين' : (chap.exercises.length > 1 ? 'Séries' : 'Série')}
                      </span>
                    )}
                  </div>
                )}

                {chap.isInClass && (
                  <span
                    style={{
                      padding: '0.18rem 0.58rem',
                      borderRadius: '99px',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      border: '1px solid rgba(16, 185, 129, 0.4)',
                      background: 'rgba(16, 185, 129, 0.14)',
                      color: 'var(--emerald)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                    }}
                  >
                    <BookOpen size={11} />
                    <span>{isAr ? 'الدرس الحالي في القسم' : 'Vu en classe'}</span>
                  </span>
                )}

                {chap.isWeak && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPracticeWeakChapter?.(chap);
                    }}
                    style={{
                      padding: '0.18rem 0.58rem',
                      borderRadius: '99px',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      border: '1px solid rgba(245, 158, 11, 0.4)',
                      background: 'rgba(245, 158, 11, 0.14)',
                      color: '#d97706',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      cursor: onPracticeWeakChapter ? 'pointer' : 'default',
                    }}
                  >
                    <AlertTriangle size={11} />
                    <span>{isAr ? 'يحتاج مراجعة' : 'À renforcer'}</span>
                  </button>
                )}

                {studentMode && hasAnyDoc && (
                  <span
                    style={{
                      padding: '0.18rem 0.55rem',
                      borderRadius: '99px',
                      fontSize: '0.69rem',
                      fontWeight: 800,
                      background: chapPct === 100 ? 'var(--emerald-soft)' : 'var(--surface-2)',
                      color: chapPct === 100 ? 'var(--emerald)' : 'var(--text-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {chap.doneCount}/{chap.totalCount} ({chapPct}%)
                  </span>
                )}

                <span
                  style={{
                    padding: '0.18rem 0.58rem',
                    borderRadius: '99px',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    background: chap.semester === 'S2' ? 'var(--emerald-soft)' : 'var(--violet-soft)',
                    color: chap.semester === 'S2' ? 'var(--emerald)' : 'var(--violet)',
                  }}
                >
                  {chap.semester === 'S2' ? (isAr ? 'الدورة الثانية' : 'Semestre 2') : (isAr ? 'الدورة الأولى' : 'Semestre 1')}
                </span>

                {hasAnyDoc && (
                  <span
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '8px',
                      background: isExpanded ? 'var(--violet-soft)' : 'var(--surface-2)',
                      border: '1px solid var(--border)',
                      color: isExpanded ? 'var(--violet)' : 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease',
                      transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  >
                    <ChevronDown size={15} />
                  </span>
                )}
              </div>
            </div>

            {/* Smooth CSS-Grid Accordion Content — 2 Clean Slots: Cours & Résumé | Série d'Exercices */}
            <div
              style={{
                display: 'grid',
                gridTemplateRows: isExpanded ? '1fr' : '0fr',
                opacity: isExpanded ? 1 : 0,
                transition: 'grid-template-rows 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease',
              }}
            >
              <div style={{ overflow: 'hidden', minHeight: 0 }}>
                <div style={{ paddingTop: '0.82rem', display: 'flex', flexDirection: 'column', gap: '0.72rem' }}>
                  {studentMode && hasAnyDoc && (
                    <div style={{ width: '100%', height: '4.5px', borderRadius: '99px', background: 'var(--surface-1)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${chapPct}%`,
                          height: '100%',
                          borderRadius: '99px',
                          background: chapPct === 100 ? 'var(--emerald)' : 'var(--violet)',
                          transition: 'width 0.35s ease',
                        }}
                      />
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '0.65rem' }}>
                    {renderSlot('Cours & Résumé', 'الدرس والملخص', 'var(--violet)', 'var(--violet-soft)', BookOpen, chap.courses)}
                    {renderSlot("Série d'Exercices", 'سلسلة التمارين', 'var(--warning)', 'var(--warning-soft)', ClipboardList, chap.exercises)}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Unassigned docs belonging to this level */}
      {syllabusData.unassigned.length > 0 && (
        <div
          style={{
            marginTop: '0.35rem',
            padding: '1rem 1.15rem',
            borderRadius: '16px',
            background: 'var(--surface-2)',
            border: '1px dashed var(--border)',
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Sparkles size={15} style={{ color: 'var(--violet)' }} />
            <span>
              {isAr
                ? 'وثائق إضافية معتمدة لهذا المستوى'
                : 'Autres ressources complémentaires du niveau'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))', gap: '0.65rem' }}>
            {syllabusData.unassigned.map((it) => {
              const badgeMeta = DEFAULT_DOC_BADGES[it.docType] || DEFAULT_DOC_BADGES.course;
              const isDone = studentMode && completedSet.has(String(it.id));
              return (
                <div
                  key={it.id}
                  style={{
                    padding: '0.72rem 0.85rem',
                    borderRadius: '12px',
                    border: isDone ? '1px solid rgba(16, 185, 129, 0.42)' : '1px solid var(--border)',
                    background: 'var(--surface-1)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ padding: '0.16rem 0.5rem', borderRadius: '6px', fontSize: '0.68rem', fontWeight: 800, background: badgeMeta.bg, color: badgeMeta.color }}>
                      {isAr ? badgeMeta.labelAr : badgeMeta.labelFr}
                    </span>
                    {studentMode && typeof onToggleComplete === 'function' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleComplete(it.id, e);
                        }}
                        style={{
                          padding: '0.12rem 0.45rem',
                          borderRadius: '99px',
                          border: isDone ? 'none' : '1px solid var(--border)',
                          background: isDone ? 'var(--emerald)' : 'var(--surface-2)',
                          color: isDone ? '#fff' : 'var(--text-muted)',
                          fontSize: '0.65rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {isDone ? '✓ Fait' : 'Marquer'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDoc?.(it)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      textAlign: isAr ? 'right' : 'left',
                      color: 'var(--text-main)',
                      fontSize: '0.86rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {renderWithMath(it.title)}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {extraFooterAction}
    </div>
  );
}
