// src/components/OfficialSyllabusChapters.jsx
// Shared Numbered Moroccan Official Syllabus Renderer for both Visitor Home & Student Mode.

import { useMemo, useState } from 'react';
import {
  BookOpen, ClipboardList, Award, CheckCircle2, FolderOpen,
  AlertTriangle, Sparkles, LockOpen, ChevronDown, ChevronsUpDown
} from 'lucide-react';
import { getSyllabusForLevel } from '../utils/moroccanSyllabus';
import { renderWithMath } from '../utils/mathRenderer';

const DEFAULT_DOC_BADGES = {
  devoir_prime:       { labelFr: 'DEVOIR PRIME ⭐', labelAr: 'فرض ممتاز ⭐', color: '#D97706', bg: 'rgba(223, 170, 86, 0.14)' },
  homework:           { labelFr: 'Devoir surveillé', labelAr: 'فرض محروس', color: '#DF717A', bg: 'rgba(223, 113, 122, 0.14)' },
  national:           { labelFr: 'Examen National', labelAr: 'امتحان وطني', color: '#9893E6', bg: 'rgba(152, 147, 230, 0.14)' },
  concours:           { labelFr: 'Concours', labelAr: 'مباراة', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  exercice_synthese:  { labelFr: 'Synthèse ✍️', labelAr: 'تمرين توليفي ✍️', color: '#1D4ED8', bg: 'rgba(37, 99, 235, 0.13)' },
  olympiades:         { labelFr: '🏆 Olympiades', labelAr: '🏆 أولمبياد', color: '#92660A', bg: 'rgba(212, 175, 55, 0.18)' },
  exercises:          { labelFr: "Série d'exercices", labelAr: 'سلسلة تمارين', color: '#DFAA56', bg: 'rgba(223, 170, 86, 0.14)' },
  summary:            { labelFr: 'Résumé de cours', labelAr: 'ملخص درس', color: '#52C19E', bg: 'rgba(82, 193, 158, 0.14)' },
  ebook:              { labelFr: 'E-Book', labelAr: 'كتاب إلكتروني', color: '#6EB0EC', bg: 'rgba(110, 176, 236, 0.14)' },
  course:             { labelFr: 'Cours complet', labelAr: 'درس مفصل', color: '#8B92F6', bg: 'rgba(139, 146, 246, 0.14)' },
};

/**
 * Renders an official numbered curriculum for a given Lycée branch (`2bac_pc_svt`, etc.)
 * with 3 structured slots per chapter: Cours & Résumé, Série d'Exercices, Devoirs & Contrôles.
 * Supports both Visitor showcase mode and enhanced Student progress/remediation mode.
 */
export default function OfficialSyllabusChapters({
  branchId,
  items = [],
  customChapters = [],
  lang = 'fr',
  isMobile = false,
  studentMode = false,
  showSolutionsPublic = true,
  semesterFilter = 'all',
  categoryFilter = 'all',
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
    if (!branchId || branchId === 'all') return { chapters: [], unassigned: [], totalDocs: 0, doneDocs: 0 };
    const chapters = getSyllabusForLevel(branchId, customChapters);
    const q = searchTerm.trim().toLowerCase();

    const matchesFilter = (it) => {
      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;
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

    const byChapter = new Map(chapters.map(c => [c.key, { ...c, courses: [], exercises: [], devoirs: [] }]));
    const unassigned = [];

    let totalDocs = 0;
    let doneDocs = 0;

    for (const it of items) {
      const target = it.chapterKey ? byChapter.get(it.chapterKey) : null;
      if (target) {
        totalDocs++;
        if (completedSet.has(String(it.id))) doneDocs++;
        if (it.category === 'exercises') target.exercises.push(it);
        else if (it.category === 'devoir') target.devoirs.push(it);
        else target.courses.push(it);
      } else if (includeUnassigned && it.normalizedLevel === branchId) {
        totalDocs++;
        if (completedSet.has(String(it.id))) doneDocs++;
        if (matchesFilter(it)) {
          unassigned.push(it);
        }
      }
    }

    const enrichedChapters = Array.from(byChapter.values())
      .filter(ch => {
        if (semesterFilter !== 'all' && ch.semester !== semesterFilter) return false;
        const allChapDocs = [...ch.courses, ...ch.exercises, ...ch.devoirs];
        if (onlyWithContent && allChapDocs.length === 0) return false;
        if (categoryFilter !== 'all' && !allChapDocs.some(matchesFilter)) {
          if (onlyWithContent || allChapDocs.length > 0) return false;
        }
        if (studentMode && statusFilter !== 'all') {
          if (!allChapDocs.some(matchesFilter)) return false;
        }
        if (q) {
          const chapHay = `${ch.titleFr} ${ch.titleAr}`.toLowerCase();
          if (!chapHay.includes(q) && !allChapDocs.some(matchesFilter)) return false;
        }
        return true;
      })
      .map(ch => {
        const allDocs = [...ch.courses, ...ch.exercises, ...ch.devoirs];
        const chapDoneCount = allDocs.filter(d => completedSet.has(String(d.id))).length;
        const chapLower = `${ch.titleFr} ${ch.titleAr}`.toLowerCase();
        const isWeak =
          studentMode &&
          weakKeywords.some(wk => wk.length >= 4 && (chapLower.includes(wk) || wk.split(/\s+/).some(tok => tok.length >= 5 && chapLower.includes(tok))));
        const topicLower = String(latestClassTopic || '').toLowerCase().trim();
        const isInClass =
          studentMode &&
          ((currentChapterKey && ch.key === currentChapterKey) ||
            (topicLower.length >= 4 && (chapLower.includes(topicLower) || topicLower.includes(ch.titleFr.toLowerCase()))));

        return {
          ...ch,
          totalCount: allDocs.length,
          doneCount: chapDoneCount,
          isWeak,
          isInClass,
          courses: ch.courses.filter(matchesFilter),
          exercises: ch.exercises.filter(matchesFilter),
          devoirs: ch.devoirs.filter(matchesFilter),
        };
      });

    return { chapters: enrichedChapters, unassigned, totalDocs, doneDocs };
  }, [branchId, customChapters, items, searchTerm, categoryFilter, studentMode, statusFilter, semesterFilter, onlyWithContent, includeUnassigned, completedSet, weakKeywords, currentChapterKey, latestClassTopic]);

  const populatedChapters = useMemo(
    () => syllabusData.chapters.filter(ch => ch.totalCount > 0),
    [syllabusData.chapters]
  );

  const isFilteringActive = Boolean(searchTerm.trim()) || categoryFilter !== 'all';

  const getIsExpanded = (chap) => {
    const mapKey = `${branchId}::${chap.key}`;
    if (Object.prototype.hasOwnProperty.call(expandedOverrides, mapKey)) {
      return expandedOverrides[mapKey];
    }
    if (isFilteringActive) return true;
    if (chap.isInClass) return true;
    return populatedChapters.length === 1;
  };

  const toggleChapter = (chap) => {
    const mapKey = `${branchId}::${chap.key}`;
    const curr = getIsExpanded(chap);
    setExpandedOverrides(prev => ({ ...prev, [mapKey]: !curr }));
  };

  const allPopulatedExpanded = populatedChapters.length > 0 && populatedChapters.every(getIsExpanded);

  const handleToggleAll = () => {
    const targetState = !allPopulatedExpanded;
    setExpandedOverrides(prev => {
      const next = { ...prev };
      populatedChapters.forEach(ch => {
        next[`${branchId}::${ch.key}`] = targetState;
      });
      return next;
    });
  };

  if (syllabusData.chapters.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
        <FolderOpen size={38} style={{ opacity: 0.3, marginBottom: '0.6rem' }} />
        <p style={{ margin: 0, fontWeight: 700 }}>
          {emptyMessage || (isAr ? 'لا توجد دروس مطابقة لهذا البحث حالياً.' : 'Aucun chapitre ne correspond à ce filtre.')}
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.72rem' }}>
      {/* Slim Expand / Collapse All Control Bar */}
      {populatedChapters.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', paddingInline: '0.15rem' }}>
          <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            {isAr
              ? `${populatedChapters.length} فصول بمحتوى متاح — اضغط على أي فصل لفتحه أو طيّه`
              : `${populatedChapters.length} chapitres avec contenu — cliquez sur un chapitre pour déplier / replier`}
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

      {syllabusData.chapters.map((chap) => {
        const numStr = String(chap.num).padStart(2, '0');
        const hasAnyDoc = chap.totalCount > 0;
        const chapPct = chap.totalCount > 0 ? Math.round((chap.doneCount / chap.totalCount) * 100) : 0;
        const isExpanded = hasAnyDoc ? getIsExpanded(chap) : !compactEmptyChapters;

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
              <div style={{ fontSize: '0.73rem', color: 'var(--text-subtle)', fontStyle: 'italic', padding: '0.2rem 0' }}>
                {isAr ? 'قريباً — في انتظار الإضافة' : 'À venir — non encore publié'}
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
                        padding: '0.44rem 0.58rem',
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

        // Slim 1-line row for unpopulated chapters when compactEmptyChapters is enabled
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
              onClick={() => hasAnyDoc && toggleChapter(chap)}
              onKeyDown={(e) => {
                if (hasAnyDoc && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  toggleChapter(chap);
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
                        {chap.courses.length} {isAr ? 'درس' : (chap.courses.length > 1 ? 'Cours' : 'Cours')}
                      </span>
                    )}
                    {chap.exercises.length > 0 && (
                      <span style={{ padding: '0.18rem 0.55rem', borderRadius: '8px', fontSize: '0.69rem', fontWeight: 800, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                        {chap.exercises.length} {isAr ? 'تمارين' : (chap.exercises.length > 1 ? 'Séries' : 'Série')}
                      </span>
                    )}
                    {chap.devoirs.length > 0 && (
                      <span style={{ padding: '0.18rem 0.55rem', borderRadius: '8px', fontSize: '0.69rem', fontWeight: 800, background: 'var(--emerald-soft)', color: 'var(--emerald)' }}>
                        {chap.devoirs.length} {isAr ? 'فروض' : (chap.devoirs.length > 1 ? 'Devoirs' : 'Devoir')}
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

            {/* Smooth CSS-Grid Accordion Content */}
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

                  {/* 3 Official Slots per Chapter: Cours | Exercices | Devoirs */}
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: '0.65rem' }}>
                    {renderSlot('Cours & Résumé', 'الدرس والملخص', 'var(--violet)', 'var(--violet-soft)', BookOpen, chap.courses)}
                    {renderSlot("Série d'Exercices", 'سلسلة التمارين', 'var(--warning)', 'var(--warning-soft)', ClipboardList, chap.exercises)}
                    {renderSlot('Devoirs & Contrôles', 'الفروض والمراقبة', 'var(--emerald)', 'var(--emerald-soft)', Award, chap.devoirs)}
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
