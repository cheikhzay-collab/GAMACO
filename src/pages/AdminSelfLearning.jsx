import React, { lazy, Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    BookOpen, PenTool, Target, MessageSquare, Sparkles, Search, Star,
    Trash2, Eye, FileDown, X, Award, CheckCircle2, Clock, Circle,
    ChevronDown, ChevronRight, Layers, ArrowRight, Bookmark, Printer,
    FolderTree, LayoutGrid, FolderInput, AlertTriangle, Wand2, FileText
} from 'lucide-react';
import useIsMobile from '../hooks/useIsMobile';
import {
    SL_CURRICULA,
    makeTopicKey,
    openSelfLearningPrintWindow,
    extractExercises,
    groupNotesByCurriculum,
    detectDuplicateNoteIds,
    resolveNoteCurriculumPlacement,
} from '../utils/selfLearningData';

const AdminSLSummaryGenerator = lazy(() => import('./AdminSLSummaryGenerator'));
const AdminSLExercisesGenerator = lazy(() => import('./AdminSLExercisesGenerator'));
const AdminSLQuizMode = lazy(() => import('./AdminSLQuizMode'));
const AdminSLCoachMode = lazy(() => import('./AdminSLCoachMode'));

const SLModeLoader = () => (
    <div style={{ padding: '4rem 1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontWeight: 700 }}>
        Chargement du module d’auto-formation…
    </div>
);
import {
    getSelfLearningNotes,
    deleteSelfLearningNote,
    updateSelfLearningNote,
    getSelfLearningMastery,
    updateTopicMastery,
} from '../services/selfLearningService';
import { renderToHtmlString } from '../utils/mathRenderer';

const TYPE_META = {
    summary: { label: 'Résumé', color: '#8B5CF6', docLabel: 'RÉSUMÉ DE COURS', icon: BookOpen },
    exercises: { label: 'TD & Exercices', color: '#10B981', docLabel: 'SÉRIE D’EXERCICES', icon: PenTool },
    quiz: { label: 'Quiz QCM', color: '#6366F1', docLabel: 'QCM AUTO-ÉVALUATION', icon: Target },
    coach: { label: 'Coach IA', color: '#F59E0B', docLabel: 'STUDIO PREUVES & COACH', icon: MessageSquare },
};

const MASTERY_CYCLE = {
    not_started: { next: 'in_progress', label: 'À étudier', color: 'var(--text-muted)', bg: 'var(--bg-glass)', icon: Circle },
    in_progress: { next: 'mastered', label: 'En cours', color: '#D97706', bg: 'rgba(245, 158, 11, 0.14)', icon: Clock },
    mastered: { next: 'not_started', label: 'Maîtrisé ✓', color: '#10B981', bg: 'rgba(16, 185, 129, 0.14)', icon: CheckCircle2 },
};

const VALID_MODES = ['summary', 'exercises', 'quiz', 'coach'];

function buildSavedNotePrintBody(note) {
    if (!note) return { bodyHtml: '', hasSols: false, hasHints: false };
    if (note.type === 'exercises' && note.content) {
        const exercises = extractExercises(note.content);
        const hasHints = exercises.some((ex) => Boolean(ex.hint));
        const hasSols = exercises.some((ex) => Boolean(ex.solution));
        const bodyHtml = exercises
            .map((ex, idx) => {
                const hintHtml = ex.hint
                    ? `<div class="sl-ex-hint sl-toggle-hint"><strong>Indication :</strong> ${renderToHtmlString(ex.hint)}</div>`
                    : '';
                const solHtml = ex.solution
                    ? `<div class="sl-ex-sol sl-toggle-sol"><strong>Corrigé détaillé :</strong>${renderToHtmlString(ex.solution)}</div>`
                    : '';
                return `<section class="sl-ex-card">
                    <div class="sl-ex-head">
                        <span>${ex.title || `Exercice ${idx + 1}`}</span>
                        <span class="sl-ex-num-tag">Ex. ${idx + 1}</span>
                    </div>
                    <div class="sl-ex-body">${renderToHtmlString(ex.statement || '')}</div>
                    ${hintHtml}
                    ${solHtml}
                </section>`;
            })
            .join('');
        return { bodyHtml, hasSols, hasHints };
    }
    return { bodyHtml: renderToHtmlString(note.content || ''), hasSols: false, hasHints: false };
}

function NoteViewModal({ note, onClose, onToggleFavorite }) {
    const htmlContent = useMemo(() => renderToHtmlString(note?.content || ''), [note?.content]);
    if (!note) return null;
    const meta = TYPE_META[note.type] || TYPE_META.summary;

    const handleExportPdf = () => {
        const { bodyHtml, hasSols, hasHints } = buildSavedNotePrintBody(note);
        openSelfLearningPrintWindow({
            docTypeLabel: meta.docLabel,
            title: note.title || note.topic || 'Document Auto-Formation',
            moduleName: note.module || '',
            cycleLabel: SL_CURRICULA[note.cycle]?.label || note.cycle || '',
            subtitle: note.topic || '',
            bodyHtml,
            accentColor: meta.color,
            hasToggleableSolutions: hasSols,
            initialShowSolutions: true,
            hasToggleableHints: hasHints,
            initialShowHints: true,
        });
    };

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed', inset: 0, zIndex: 1200,
                background: 'rgba(15, 23, 42, 0.62)', backdropFilter: 'blur(6px)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px',
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: '100%', maxWidth: '920px', maxHeight: '88vh',
                    background: 'var(--bg-card)', color: 'var(--text-main)',
                    border: '1px solid var(--border)', borderRadius: '20px',
                    display: 'flex', flexDirection: 'column', overflow: 'hidden',
                    boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
                }}
            >
                {/* Header */}
                <div style={{
                    padding: '18px 24px', borderBottom: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap',
                    background: 'var(--bg-glass)',
                }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                            <span style={{
                                padding: '3px 10px', borderRadius: '99px', fontSize: '11px', fontWeight: 800,
                                background: `${meta.color}1F`, color: meta.color,
                            }}>
                                {meta.label}
                            </span>
                            {note.cycle && (
                                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                                    {note.cycle} • {note.module}
                                </span>
                            )}
                        </div>
                        <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                            {note.title || note.topic}
                        </h3>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                            onClick={() => onToggleFavorite(note)}
                            title={note.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: '5px',
                                padding: '8px 11px', borderRadius: '10px', cursor: 'pointer',
                                background: note.isFavorite ? 'rgba(245, 158, 11, 0.14)' : 'var(--bg-card)',
                                border: note.isFavorite ? '1px solid #F59E0B' : '1px solid var(--border)',
                                color: note.isFavorite ? '#F59E0B' : 'var(--text-muted)', fontSize: '12.5px', fontWeight: 700,
                            }}
                        >
                            <Star size={15} fill={note.isFavorite ? '#F59E0B' : 'none'} />
                            {note.isFavorite ? 'Favori' : 'Favoris'}
                        </button>
                        <button
                            onClick={handleExportPdf}
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: '6px',
                                padding: '8px 14px', borderRadius: '10px', border: 'none', cursor: 'pointer',
                                background: '#0F172A', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 700,
                            }}
                        >
                            <FileDown size={15} /> PDF Pro
                        </button>
                        <button
                            onClick={onClose}
                            style={{
                                width: '36px', height: '36px', borderRadius: '10px', cursor: 'pointer',
                                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-muted)',
                            }}
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Body */}
                <div
                    className="sl-markdown-body"
                    style={{ padding: '24px', overflowY: 'auto', fontSize: '14.5px', lineHeight: 1.7 }}
                    dangerouslySetInnerHTML={{ __html: htmlContent }}
                />
            </div>
        </div>
    );
}

export default function AdminSelfLearning() {
    const [searchParams, setSearchParams] = useSearchParams();
    const urlMode = searchParams.get('mode');
    const urlContext = useMemo(() => {
        const cycle = searchParams.get('cycle');
        const moduleId = searchParams.get('moduleId');
        const topic = searchParams.get('topic');
        return (cycle || moduleId || topic) ? { cycle, moduleId, topic } : null;
    }, [searchParams]);

    const [activeMode, setActiveMode] = useState(VALID_MODES.includes(urlMode) ? urlMode : null);
    const [activeContext, setActiveContext] = useState(urlContext);

    const [notes, setNotes] = useState([]);
    const [mastery, setMastery] = useState({});
    const [loadingData, setLoadingData] = useState(true);

    // Library filters & hierarchical organizer state
    const isMobile = useIsMobile();
    const [filterType, setFilterType] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedNote, setSelectedNote] = useState(null);
    const [libraryViewMode, setLibraryViewMode] = useState('tree'); // 'tree' | 'grid'
    const [libraryCycleFilter, setLibraryCycleFilter] = useState('all'); // 'all' | 'roadmap' | 'unclassified' | cycleKey
    const [onlyDuplicates, setOnlyDuplicates] = useState(false);
    const [collapsedLibraryModules, setCollapsedLibraryModules] = useState({});
    const [expandedTopicKeys, setExpandedTopicKeys] = useState({});
    const [reassignTarget, setReassignTarget] = useState(null);
    const [reassignForm, setReassignForm] = useState({ title: '', cycle: 'S1', module: '', topic: '' });
    const [savingReassign, setSavingReassign] = useState(false);
    const [autoSyncingAll, setAutoSyncingAll] = useState(false);
    const [orgToast, setOrgToast] = useState('');

    // Curriculum Roadmap explorer
    const [roadmapCycle, setRoadmapCycle] = useState('S1');
    const [expandedModuleIds, setExpandedModuleIds] = useState(() => {
        const firstId = SL_CURRICULA.S1?.modules?.[0]?.id;
        return firstId ? { [firstId]: true } : {};
    });

    const showOrgNotice = useCallback((msg) => {
        setOrgToast(msg);
        setTimeout(() => setOrgToast((prev) => (prev === msg ? '' : prev)), 3600);
    }, []);

    const loadHubData = useCallback(async () => {
        setLoadingData(true);
        try {
            const [fetchedNotes, fetchedMastery] = await Promise.all([
                getSelfLearningNotes(),
                getSelfLearningMastery(),
            ]);
            setNotes(Array.isArray(fetchedNotes) ? fetchedNotes : []);
            setMastery(fetchedMastery && typeof fetchedMastery === 'object' ? fetchedMastery : {});
        } finally {
            setLoadingData(false);
        }
    }, []);

    useEffect(() => {
        loadHubData();
    }, [loadHubData]);

    useEffect(() => {
        const m = searchParams.get('mode');
        setActiveMode(VALID_MODES.includes(m) ? m : null);
        if (urlContext && !activeContext) {
            setActiveContext(urlContext);
        }
    }, [searchParams, urlContext, activeContext]);

    const openMode = (mode, context = null) => {
        setActiveContext(context);
        setActiveMode(mode);
        if (context) {
            const params = { mode };
            if (context.cycle) params.cycle = context.cycle;
            if (context.moduleId) params.moduleId = context.moduleId;
            if (context.topic) params.topic = context.topic;
            setSearchParams(params);
        } else {
            setSearchParams({ mode });
        }
    };

    const handleBack = () => {
        setActiveMode(null);
        setActiveContext(null);
        setSearchParams({});
        loadHubData();
    };

    const handlePrintSavedNote = (note) => {
        const meta = TYPE_META[note.type] || TYPE_META.summary;
        const { bodyHtml, hasSols, hasHints } = buildSavedNotePrintBody(note);
        openSelfLearningPrintWindow({
            docTypeLabel: meta.docLabel,
            title: note.title || note.topic || 'Document Auto-Formation',
            moduleName: note.module || '',
            cycleLabel: SL_CURRICULA[note.cycle]?.label || note.cycle || '',
            subtitle: note.topic || '',
            bodyHtml,
            accentColor: meta.color,
            hasToggleableSolutions: hasSols,
            initialShowSolutions: true,
            hasToggleableHints: hasHints,
            initialShowHints: true,
        });
    };

    // Curriculum-linked grouping & duplicate detection across ALL saved notes
    const allGrouped = useMemo(() => groupNotesByCurriculum(notes), [notes]);
    const duplicateIds = useMemo(() => detectDuplicateNoteIds(notes), [notes]);

    const softMatchedNotesCount = useMemo(() => {
        let cnt = 0;
        for (const n of notes) {
            const p = allGrouped.placementByNoteId.get(n.id);
            if (p && !p.exact) cnt++;
        }
        return cnt;
    }, [notes, allGrouped]);

    const getModuleNotes = useCallback((mod, cycleKey) => {
        const collected = [];
        const seenIds = new Set();
        (mod?.topics || []).forEach((tName) => {
            const list = allGrouped.topicNotesMap.get(makeTopicKey(cycleKey, mod.name, tName)) || [];
            list.forEach((n) => {
                if (!seenIds.has(n.id)) {
                    seenIds.add(n.id);
                    collected.push(n);
                }
            });
        });
        return collected;
    }, [allGrouped]);

    const openReassignModal = (note) => {
        const placement = resolveNoteCurriculumPlacement(note);
        const initialCycle = placement?.cycleKey || (SL_CURRICULA[note.cycle] ? note.cycle : roadmapCycle);
        const curModules = SL_CURRICULA[initialCycle]?.modules || [];
        const matchedMod = curModules.find((m) => m.name === (placement?.moduleName || note.module)) || curModules[0];
        const initialModule = matchedMod?.name || '';
        const initialTopic = (matchedMod?.topics || []).includes(placement?.topicName || note.topic)
            ? (placement?.topicName || note.topic)
            : (matchedMod?.topics?.[0] || '');

        setReassignForm({
            title: note.title || note.topic || '',
            cycle: initialCycle,
            module: initialModule,
            topic: initialTopic,
        });
        setReassignTarget(note);
    };

    const handleSaveReassign = async (e) => {
        e.preventDefault();
        if (!reassignTarget) return;
        setSavingReassign(true);
        try {
            const patch = {
                title: reassignForm.title.trim() || reassignTarget.title || reassignForm.topic,
                cycle: reassignForm.cycle,
                module: reassignForm.module,
                topic: reassignForm.topic,
            };
            const updated = await updateSelfLearningNote(reassignTarget.id, patch);
            setNotes((prev) => prev.map((n) => (n.id === reassignTarget.id ? { ...n, ...(updated || patch) } : n)));
            setReassignTarget(null);
            showOrgNotice(`✅ Document rattaché à « ${patch.topic} » (${patch.cycle} · ${patch.module}).`);
        } finally {
            setSavingReassign(false);
        }
    };

    const handleAutoSyncAllPlacements = async () => {
        if (autoSyncingAll) return;
        setAutoSyncingAll(true);
        try {
            let count = 0;
            const nextNotes = [...notes];
            for (let i = 0; i < nextNotes.length; i++) {
                const n = nextNotes[i];
                const p = allGrouped.placementByNoteId.get(n.id);
                if (p && !p.exact) {
                    const patch = { cycle: p.cycleKey, module: p.moduleName, topic: p.topicName };
                    await updateSelfLearningNote(n.id, patch);
                    nextNotes[i] = { ...n, ...patch };
                    count++;
                }
            }
            setNotes(nextNotes);
            showOrgNotice(`✨ ${count} fichier(s) synchronisé(s) officiellement avec leurs thèmes !`);
        } finally {
            setAutoSyncingAll(false);
        }
    };

    const handlePrintTopicDossier = (cycleKey, modName, topicName, topicNotes) => {
        if (!topicNotes || topicNotes.length === 0) return;
        handlePrintModuleDossier(
            { name: `${modName} — ${topicName}`, topics: [topicName] },
            topicNotes,
            cycleKey
        );
    };

    const handlePrintModuleDossier = (mod, moduleNotes, cycleOverride = null) => {
        const targetCycle = cycleOverride || roadmapCycle;
        if (!moduleNotes || moduleNotes.length === 0) {
            window.alert(`Aucun fichier sauvegardé pour « ${mod.name} ». Générez d'abord un Résumé, un TD, un Quiz ou une session Coach sur un thème de ce module.`);
            return;
        }

        const safeEsc = (s) =>
            String(s ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');

        const counts = { summary: 0, exercises: 0, quiz: 0, coach: 0 };
        moduleNotes.forEach((n) => {
            if (counts[n.type] !== undefined) counts[n.type] += 1;
        });

        const statPills = [
            `<span class="sl-dossier-stat-pill">${moduleNotes.length} Document(s) indexé(s)</span>`,
            counts.summary ? `<span class="sl-dossier-stat-pill">${counts.summary} Résumé(s)</span>` : '',
            counts.exercises ? `<span class="sl-dossier-stat-pill">${counts.exercises} Série(s) TD</span>` : '',
            counts.quiz ? `<span class="sl-dossier-stat-pill">${counts.quiz} Quiz QCM</span>` : '',
            counts.coach ? `<span class="sl-dossier-stat-pill">${counts.coach} Session(s) Coach</span>` : '',
        ]
            .filter(Boolean)
            .join('');

        const tocRowsHtml = moduleNotes
            .map((note, idx) => {
                const meta = TYPE_META[note.type] || TYPE_META.summary;
                const num = String(idx + 1).padStart(2, '0');
                const dateStr = note.created_at ? new Date(note.created_at).toLocaleDateString('fr-FR') : '';
                return `<a class="sl-dossier-toc-row" href="#sl-doc-${idx + 1}">
                    <div class="sl-dossier-toc-left">
                        <span class="sl-dossier-num">${num}</span>
                        <span class="sl-dossier-type-tag" style="background:${meta.color}18;color:${meta.color};border:1px solid ${meta.color}40;">${safeEsc(meta.label)}</span>
                        <span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${safeEsc(note.title || note.topic)}</span>
                    </div>
                    <span style="font-size:7.6pt;color:#64748b;flex-shrink:0;">${safeEsc(dateStr)}</span>
                </a>`;
            })
            .join('');

        const tocCardHtml = `<section class="sl-dossier-toc">
            <h2 class="sl-dossier-toc-title">Sommaire &amp; Index du Module — ${safeEsc(mod.name)}</h2>
            <div class="sl-dossier-stats">${statPills}</div>
            <div class="sl-dossier-toc-list">${tocRowsHtml}</div>
        </section>`;

        let anySols = false;
        let anyHints = false;
        const sectionsHtml = moduleNotes
            .map((note, idx) => {
                const meta = TYPE_META[note.type] || TYPE_META.summary;
                const num = String(idx + 1).padStart(2, '0');
                const dateStr = note.created_at ? new Date(note.created_at).toLocaleDateString('fr-FR') : '';
                const { bodyHtml, hasSols, hasHints } = buildSavedNotePrintBody(note);
                if (hasSols) anySols = true;
                if (hasHints) anyHints = true;
                return `<article id="sl-doc-${idx + 1}" class="sl-dossier-section">
                    <div class="sl-dossier-doc-banner" style="border-left-color:${meta.color};">
                        <div>
                            <div class="sl-dossier-doc-kicker" style="color:${meta.color};">
                                Document ${num} · ${safeEsc(meta.docLabel)}
                            </div>
                            <h2 class="sl-dossier-doc-title" style="background:none;border:none;padding:0;margin:2px 0 0;">
                                ${safeEsc(note.title || note.topic)}
                            </h2>
                        </div>
                        <span style="font-family:'Inter',sans-serif;font-size:8pt;color:#475569;font-weight:600;">
                            ${safeEsc(note.topic || '')}${dateStr ? ` · ${safeEsc(dateStr)}` : ''}
                        </span>
                    </div>
                    ${bodyHtml}
                </article>`;
            })
            .join('');

        openSelfLearningPrintWindow({
            docTypeLabel: 'DOSSIER COMPLET DU MODULE',
            title: mod.name,
            moduleName: mod.name,
            cycleLabel: SL_CURRICULA[targetCycle]?.label || targetCycle,
            subtitle: `${moduleNotes.length} fichier(s) compilé(s) et indexé(s)`,
            bodyHtml: `${tocCardHtml}${sectionsHtml}`,
            accentColor: '#1e3a8a',
            hasToggleableSolutions: anySols,
            initialShowSolutions: true,
            hasToggleableHints: anyHints,
            initialShowHints: true,
            hasPageBreakToggle: true,
            initialPageBreaks: true,
        });
    };

    // Computed KPIs
    const totalCurriculumTopics = useMemo(() => {
        return Object.values(SL_CURRICULA).reduce(
            (sum, cur) => sum + cur.modules.reduce((mSum, m) => mSum + (m.topics?.length || 0), 0),
            0
        );
    }, []);

    const masteryEntries = useMemo(() => Object.values(mastery || {}), [mastery]);
    const masteredCount = useMemo(
        () => masteryEntries.filter((entry) => entry?.status === 'mastered').length,
        [masteryEntries]
    );
    const masteryPct = totalCurriculumTopics > 0
        ? Math.round((masteredCount / totalCurriculumTopics) * 100)
        : 0;

    const avgQuizScore = useMemo(() => {
        const scores = masteryEntries
            .map((e) => e?.quizScore)
            .filter((s) => typeof s === 'number' && !Number.isNaN(s));
        if (scores.length === 0) return null;
        return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    }, [masteryEntries]);

    const favoritesCount = useMemo(
        () => notes.filter((n) => n.isFavorite).length,
        [notes]
    );

    const handleCycleMastery = async (cycleKey, moduleName, topic) => {
        const topicKey = makeTopicKey(cycleKey, moduleName, topic);
        const currentStatus = mastery[topicKey]?.status || 'not_started';
        const nextStatus = MASTERY_CYCLE[currentStatus]?.next || 'in_progress';
        const updatedMap = await updateTopicMastery(topicKey, { status: nextStatus });
        setMastery({ ...updatedMap });
    };

    const handleToggleFavorite = async (note) => {
        const nextFav = !note.isFavorite;
        setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, isFavorite: nextFav } : n)));
        if (selectedNote?.id === note.id) {
            setSelectedNote((prev) => (prev ? { ...prev, isFavorite: nextFav } : null));
        }
        await updateSelfLearningNote(note.id, { isFavorite: nextFav });
    };

    const handleDeleteNote = async (noteId) => {
        if (!window.confirm('Supprimer définitivement cette ressource sauvegardée ?')) return;
        const ok = await deleteSelfLearningNote(noteId);
        if (ok) {
            setNotes((prev) => prev.filter((n) => n.id !== noteId));
            if (selectedNote?.id === noteId) setSelectedNote(null);
        }
    };

    const filteredNotes = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return notes.filter((n) => {
            if (onlyDuplicates && !duplicateIds.has(n.id)) return false;
            if (filterType === 'favorites' && !n.isFavorite) return false;
            if (filterType !== 'all' && filterType !== 'favorites' && n.type !== filterType) return false;

            const placement = allGrouped.placementByNoteId.get(n.id);
            if (libraryCycleFilter === 'roadmap') {
                if (!placement || placement.cycleKey !== roadmapCycle) return false;
            } else if (libraryCycleFilter === 'unclassified') {
                if (placement) return false;
            } else if (libraryCycleFilter !== 'all') {
                if (!placement || placement.cycleKey !== libraryCycleFilter) return false;
            }

            if (!q) return true;
            return (
                (n.title || '').toLowerCase().includes(q) ||
                (n.module || '').toLowerCase().includes(q) ||
                (n.topic || '').toLowerCase().includes(q) ||
                (placement?.topicName || '').toLowerCase().includes(q) ||
                (placement?.moduleName || '').toLowerCase().includes(q) ||
                (n.content || '').toLowerCase().includes(q)
            );
        });
    }, [notes, filterType, searchQuery, onlyDuplicates, duplicateIds, libraryCycleFilter, roadmapCycle, allGrouped]);

    const filteredGrouped = useMemo(() => groupNotesByCurriculum(filteredNotes), [filteredNotes]);

    // Render sub-modes (lazy-loaded on demand)
    if (activeMode === 'summary') {
        return <Suspense fallback={<SLModeLoader />}><AdminSLSummaryGenerator onBack={handleBack} initialContext={activeContext} /></Suspense>;
    }
    if (activeMode === 'exercises') {
        return <Suspense fallback={<SLModeLoader />}><AdminSLExercisesGenerator onBack={handleBack} initialContext={activeContext} /></Suspense>;
    }
    if (activeMode === 'quiz') {
        return <Suspense fallback={<SLModeLoader />}><AdminSLQuizMode onBack={handleBack} initialContext={activeContext} /></Suspense>;
    }
    if (activeMode === 'coach') {
        return <Suspense fallback={<SLModeLoader />}><AdminSLCoachMode onBack={handleBack} initialContext={activeContext} /></Suspense>;
    }

    const roadmapCurriculum = SL_CURRICULA[roadmapCycle] || SL_CURRICULA.S1;

    return (
        <div style={{ padding: '24px', maxWidth: '1220px', margin: '0 auto', color: 'var(--text-main)' }}>
            {/* Hero Header */}
            <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                borderRadius: '22px', padding: '28px', marginBottom: '24px',
                boxShadow: '0 8px 30px rgba(0,0,0,0.04)',
            }}>
                <div style={{ textAlign: 'center', maxWidth: '760px', margin: '0 auto 24px' }}>
                    <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: '7px',
                        padding: '6px 14px', borderRadius: '99px',
                        background: 'rgba(99, 102, 241, 0.12)', color: '#6366F1',
                        fontSize: '12px', fontWeight: 800, letterSpacing: '0.04em', marginBottom: '12px',
                    }}>
                        <Sparkles size={14} /> FORMATION CONTINUE — LICENCE MA, CRMEF, AGRÉGATION & BIOF
                    </span>
                    <h1 style={{ margin: '0 0 10px', fontSize: '30px', fontWeight: 900, letterSpacing: '-0.02em' }}>
                        Auto-Formation du Professeur
                    </h1>
                    <p style={{ margin: 0, fontSize: '15px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                        Un studio complet d’apprentissage actif : fiches de cours rigoureuses, séries TD avec indices progressifs,
                        quiz QCM auto-corrigés, coach IA de démonstrations et feuille de route interactive.
                    </p>
                </div>

                {/* KPI Stats Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                    <button
                        type="button"
                        onClick={() => document.getElementById('slLibrarySection')?.scrollIntoView({ behavior: 'smooth' })}
                        style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px solid var(--border)', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
                    >
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Fichiers sauvegardés</div>
                        <div style={{ fontSize: '22px', fontWeight: 900, color: '#6366F1' }}>{notes.length}</div>
                    </button>
                    <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Chapitres maîtrisés</div>
                        <div style={{ fontSize: '22px', fontWeight: 900, color: '#10B981' }}>
                            {masteredCount} <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-muted)' }}>/ {totalCurriculumTopics} ({masteryPct}%)</span>
                        </div>
                    </div>
                    <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Score moyen QCM</div>
                        <div style={{ fontSize: '22px', fontWeight: 900, color: '#F59E0B' }}>
                            {avgQuizScore !== null ? `${avgQuizScore}%` : '—'}
                        </div>
                    </div>
                    <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
                        <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px' }}>Favoris épinglés</div>
                        <div style={{ fontSize: '22px', fontWeight: 900, color: '#EC4899' }}>{favoritesCount}</div>
                    </div>
                </div>
            </div>

            {/* 4 Active Learning Modes */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(255px, 1fr))', gap: '16px', marginBottom: '28px' }}>
                {[
                    {
                        id: 'summary',
                        title: 'Résumé de Cours Pro',
                        desc: 'Définitions, théorèmes exacts, pièges classiques, exemples et passerelle didactique.',
                        tags: ['Théorèmes', 'Pièges', 'PDF Pro'],
                        cta: 'Créer une fiche',
                        color: '#8B5CF6',
                        icon: BookOpen,
                    },
                    {
                        id: 'exercises',
                        title: 'Série TD & Indices',
                        desc: 'Exercices gradués avec indices progressifs révélables et corrigés détaillés.',
                        tags: ['Indices', 'Corrigé', 'PDF Pro'],
                        cta: 'Générer une série',
                        color: '#10B981',
                        icon: PenTool,
                    },
                    {
                        id: 'quiz',
                        title: 'Quiz QCM Auto-Test',
                        desc: 'Évaluation interactive chronométrée avec explications et validation de maîtrise.',
                        tags: ['QCM', 'Score auto', 'Maîtrise'],
                        cta: 'Lancer un QCM',
                        color: '#6366F1',
                        icon: Target,
                    },
                    {
                        id: 'coach',
                        title: 'Coach & Preuves IA',
                        desc: 'Studio interactif pour démontrer un théorème, trouver des contre-exemples ou adapter au BIOF.',
                        tags: ['Preuves', 'Contre-exemples', 'Multi-tours'],
                        cta: 'Ouvrir le studio',
                        color: '#F59E0B',
                        icon: MessageSquare,
                    },
                ].map((card) => {
                    const Icon = card.icon;
                    return (
                        <div
                            key={card.id}
                            onClick={() => openMode(card.id)}
                            style={{
                                background: 'var(--bg-card)', border: '1px solid var(--border)',
                                borderRadius: '18px', padding: '20px', cursor: 'pointer',
                                display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
                                transition: 'transform 0.18s ease, box-shadow 0.18s ease',
                                boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-3px)'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; }}
                        >
                            <div>
                                <div style={{
                                    width: '44px', height: '44px', borderRadius: '12px',
                                    background: `${card.color}1C`, color: card.color,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '14px',
                                }}>
                                    <Icon size={22} />
                                </div>
                                <h3 style={{ margin: '0 0 8px', fontSize: '17px', fontWeight: 800 }}>{card.title}</h3>
                                <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                                    {card.desc}
                                </p>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
                                    {card.tags.map((t) => (
                                        <span
                                            key={t}
                                            style={{
                                                padding: '3px 9px', borderRadius: '7px', fontSize: '11.5px', fontWeight: 700,
                                                background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-muted)',
                                            }}
                                        >
                                            {t}
                                        </span>
                                    ))}
                                </div>
                            </div>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13.5px', fontWeight: 800, color: card.color }}>
                                <Sparkles size={15} /> {card.cta} <ArrowRight size={14} />
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Interactive Curriculum Roadmap */}
            <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                borderRadius: '20px', padding: '22px', marginBottom: '28px',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Layers size={20} color="#6366F1" />
                        <div>
                            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                                Feuille de route du Programme Officiel
                            </h2>
                            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                                Suivez votre progression par chapitre et lancez directement un Résumé, un TD, un Quiz ou le Coach.
                            </div>
                        </div>
                    </div>
                </div>

                {/* Cycle Tabs with live file counters */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
                    {Object.entries(SL_CURRICULA).map(([key, cur]) => {
                        const cCount = allGrouped.cycleCountMap.get(key) || 0;
                        const active = roadmapCycle === key;
                        return (
                            <button
                                key={key}
                                onClick={() => {
                                    setRoadmapCycle(key);
                                    const firstId = cur.modules?.[0]?.id;
                                    if (firstId) setExpandedModuleIds((prev) => ({ ...prev, [firstId]: true }));
                                }}
                                style={{
                                    padding: '7px 13px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                                    border: active ? '1px solid #6366F1' : '1px solid var(--border)',
                                    background: active ? '#6366F1' : 'var(--bg-glass)',
                                    color: active ? '#FFFFFF' : 'var(--text-main)',
                                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                                }}
                            >
                                <span>{cur.shortLabel || key}</span>
                                {cCount > 0 && (
                                    <span style={{
                                        padding: '1px 6px', borderRadius: '99px', fontSize: '11px', fontWeight: 800,
                                        background: active ? 'rgba(255,255,255,0.22)' : 'rgba(99, 102, 241, 0.14)',
                                        color: active ? '#FFFFFF' : '#6366F1',
                                    }}>
                                        {cCount}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Modules Accordion */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {roadmapCurriculum.modules.map((mod) => {
                        const isExpanded = !!expandedModuleIds[mod.id];
                        const modMastered = mod.topics.filter(
                            (t) => mastery[makeTopicKey(roadmapCycle, mod.name, t)]?.status === 'mastered'
                        ).length;
                        const moduleNotes = getModuleNotes(mod, roadmapCycle);

                        return (
                            <div
                                key={mod.id}
                                style={{
                                    borderRadius: '14px', border: '1px solid var(--border)',
                                    background: 'var(--bg-glass)', overflow: 'hidden',
                                }}
                            >
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setExpandedModuleIds((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            setExpandedModuleIds((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }));
                                        }
                                    }}
                                    style={{
                                        width: '100%', padding: '14px 16px', background: 'transparent',
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px',
                                        cursor: 'pointer', color: 'var(--text-main)', textAlign: 'left',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                                        <span style={{ fontSize: '15px', fontWeight: 800 }}>{mod.name}</span>
                                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                            ({mod.topics.length} thèmes)
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handlePrintModuleDossier(mod, moduleNotes);
                                            }}
                                            title={
                                                moduleNotes.length > 0
                                                    ? `Compiler et imprimer les ${moduleNotes.length} fichier(s) de ce module en un PDF indexé`
                                                    : 'Générez d’abord des fiches/exercices/QCM dans ce module pour imprimer le dossier complet'
                                            }
                                            style={{
                                                display: 'inline-flex', alignItems: 'center', gap: '6px',
                                                padding: '5px 12px', borderRadius: '99px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                                                background: moduleNotes.length > 0 ? '#0F172A' : 'var(--bg-card)',
                                                color: moduleNotes.length > 0 ? '#FFFFFF' : 'var(--text-muted)',
                                                border: moduleNotes.length > 0 ? '1px solid #0F172A' : '1px solid var(--border)',
                                            }}
                                        >
                                            <Printer size={13} />
                                            Imprimer le dossier
                                            <span style={{
                                                padding: '0 6px', borderRadius: '99px', fontSize: '11px', fontWeight: 800,
                                                background: moduleNotes.length > 0 ? 'rgba(255,255,255,0.18)' : 'var(--bg-glass)',
                                                color: moduleNotes.length > 0 ? '#FFFFFF' : 'var(--text-muted)',
                                            }}>
                                                {moduleNotes.length}
                                            </span>
                                        </button>
                                        <span style={{
                                            padding: '4px 10px', borderRadius: '99px', fontSize: '12px', fontWeight: 700,
                                            background: modMastered === mod.topics.length ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-card)',
                                            color: modMastered === mod.topics.length ? '#10B981' : 'var(--text-muted)',
                                            border: '1px solid var(--border)',
                                        }}>
                                            {modMastered} / {mod.topics.length} maîtrisés
                                        </span>
                                    </div>
                                </div>

                                {isExpanded && (
                                    <div style={{ borderTop: '1px solid var(--border)', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        {mod.topics.map((topicName, tIdx) => {
                                            const key = makeTopicKey(roadmapCycle, mod.name, topicName);
                                            const entry = mastery[key] || {};
                                            const statusKey = entry.status || 'not_started';
                                            const statusMeta = MASTERY_CYCLE[statusKey] || MASTERY_CYCLE.not_started;
                                            const StatusIcon = statusMeta.icon;
                                            const ctx = { cycle: roadmapCycle, moduleId: mod.id, topic: topicName };
                                            const topicNotes = allGrouped.topicNotesMap.get(key) || [];
                                            const hasType = (t) => topicNotes.some((n) => n.type === t);
                                            const isTopicOpen = Boolean(expandedTopicKeys[key]);

                                            return (
                                                <div
                                                    key={topicName}
                                                    style={{
                                                        borderRadius: '12px',
                                                        background: 'var(--bg-card)',
                                                        border: topicNotes.length > 0 ? '1px solid rgba(99, 102, 241, 0.28)' : '1px solid var(--border)',
                                                        overflow: 'hidden',
                                                    }}
                                                >
                                                    <div style={{
                                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                        flexWrap: 'wrap', gap: '10px', padding: '10px 12px',
                                                    }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 260px', flexWrap: 'wrap' }}>
                                                            <span style={{
                                                                fontSize: '11px', fontWeight: 800, color: 'var(--text-muted)',
                                                                background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                                                borderRadius: '6px', padding: '2px 6px', flexShrink: 0,
                                                            }}>
                                                                {String(tIdx + 1).padStart(2, '0')}
                                                            </span>
                                                            <button
                                                                onClick={() => handleCycleMastery(roadmapCycle, mod.name, topicName)}
                                                                title="Cliquer pour changer l’état de maîtrise"
                                                                style={{
                                                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                                    padding: '4px 9px', borderRadius: '99px', border: '1px solid var(--border)',
                                                                    background: statusMeta.bg, color: statusMeta.color,
                                                                    fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', flexShrink: 0,
                                                                }}
                                                            >
                                                                <StatusIcon size={13} /> {statusMeta.label}
                                                            </button>
                                                            <span style={{ fontSize: '13.5px', fontWeight: 700 }}>{topicName}</span>
                                                            {typeof entry.quizScore === 'number' && (
                                                                <span style={{
                                                                    padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800,
                                                                    background: 'rgba(99, 102, 241, 0.12)', color: '#6366F1',
                                                                }}>
                                                                    QCM {entry.quizScore}%
                                                                </span>
                                                            )}
                                                            {topicNotes.length > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedTopicKeys((prev) => ({ ...prev, [key]: !prev[key] }))}
                                                                    style={{
                                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                                        padding: '3px 9px', borderRadius: '99px', cursor: 'pointer',
                                                                        background: 'rgba(99, 102, 241, 0.12)', color: '#6366F1',
                                                                        border: '1px solid rgba(99, 102, 241, 0.25)',
                                                                        fontSize: '11.5px', fontWeight: 800,
                                                                    }}
                                                                >
                                                                    <FileText size={12} />
                                                                    <span>{topicNotes.length} fichier{topicNotes.length > 1 ? 's' : ''}</span>
                                                                    {isTopicOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                                </button>
                                                            )}
                                                        </div>

                                                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', alignItems: 'center' }}>
                                                            {[
                                                                { id: 'summary', label: 'Résumé', color: '#8B5CF6' },
                                                                { id: 'exercises', label: 'TD', color: '#10B981' },
                                                                { id: 'quiz', label: 'Quiz', color: '#6366F1' },
                                                                { id: 'coach', label: 'Coach', color: '#D97706' },
                                                            ].map((btn) => {
                                                                const exists = hasType(btn.id);
                                                                return (
                                                                    <button
                                                                        key={btn.id}
                                                                        onClick={() => openMode(btn.id, ctx)}
                                                                        title={exists ? `${btn.label} déjà généré — cliquer pour en créer un autre` : `Générer ${btn.label}`}
                                                                        style={{
                                                                            padding: '5px 9px', borderRadius: '8px', cursor: 'pointer',
                                                                            border: exists ? `1px solid ${btn.color}55` : '1px solid var(--border)',
                                                                            background: exists ? `${btn.color}16` : 'var(--bg-glass)',
                                                                            color: btn.color, fontSize: '12px', fontWeight: 700,
                                                                            display: 'inline-flex', alignItems: 'center', gap: '3px',
                                                                        }}
                                                                    >
                                                                        <span>{btn.label}</span>
                                                                        {exists && <span style={{ fontSize: '10px', fontWeight: 900 }}>✓</span>}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>

                                                    {/* Inline Topic Vault Chips (quick 1-click access) */}
                                                    {topicNotes.length > 0 && !isTopicOpen && (
                                                        <div style={{
                                                            padding: '0 12px 10px',
                                                            display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap',
                                                        }}>
                                                            {topicNotes.map((n) => {
                                                                const meta = TYPE_META[n.type] || TYPE_META.summary;
                                                                const isDup = duplicateIds.has(n.id);
                                                                return (
                                                                    <button
                                                                        key={n.id}
                                                                        type="button"
                                                                        onClick={() => setSelectedNote(n)}
                                                                        title={`Ouvrir : ${n.title || n.topic}`}
                                                                        style={{
                                                                            display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                                            padding: '4px 9px', borderRadius: '8px', cursor: 'pointer',
                                                                            background: 'var(--bg-glass)', border: `1px solid ${meta.color}40`,
                                                                            color: 'var(--text-main)', fontSize: '11.5px', fontWeight: 700,
                                                                            maxWidth: '280px',
                                                                        }}
                                                                    >
                                                                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
                                                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                            {meta.label} · {n.title || n.topic}
                                                                        </span>
                                                                        {isDup && <span style={{ fontSize: '9.5px', color: '#F59E0B', fontWeight: 800 }}>Doublon</span>}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}

                                                    {/* Expanded Topic File Drawer */}
                                                    {topicNotes.length > 0 && isTopicOpen && (
                                                        <div style={{
                                                            borderTop: '1px solid var(--border)',
                                                            background: 'var(--bg-glass)',
                                                            padding: '10px 12px',
                                                            display: 'flex', flexDirection: 'column', gap: '6px',
                                                        }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '2px' }}>
                                                                <span style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--text-muted)' }}>
                                                                    Ressources rattachées à ce thème ({topicNotes.length})
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handlePrintTopicDossier(roadmapCycle, mod.name, topicName, topicNotes)}
                                                                    style={{
                                                                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                                        padding: '4px 10px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                                                                        background: '#0F172A', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 700,
                                                                    }}
                                                                >
                                                                    <Printer size={12} /> Imprimer ce thème (PDF)
                                                                </button>
                                                            </div>
                                                            {topicNotes.map((n) => {
                                                                const meta = TYPE_META[n.type] || TYPE_META.summary;
                                                                const isDup = duplicateIds.has(n.id);
                                                                return (
                                                                    <div
                                                                        key={n.id}
                                                                        style={{
                                                                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                                            flexWrap: 'wrap', gap: '8px', padding: '7px 10px',
                                                                            borderRadius: '9px', background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                                        }}
                                                                    >
                                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 220px' }}>
                                                                            <span style={{
                                                                                padding: '2px 8px', borderRadius: '99px', fontSize: '10.5px', fontWeight: 800,
                                                                                background: `${meta.color}1F`, color: meta.color, flexShrink: 0,
                                                                            }}>
                                                                                {meta.label}
                                                                            </span>
                                                                            <span style={{ fontSize: '13px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                                {n.title || n.topic}
                                                                            </span>
                                                                            {isDup && (
                                                                                <span style={{ padding: '1px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 800, background: 'rgba(245,158,11,0.16)', color: '#D97706', flexShrink: 0 }}>
                                                                                    Doublon
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                                                                            <button onClick={() => setSelectedNote(n)} style={{ padding: '4px 9px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-main)', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                                                <Eye size={12} /> Ouvrir
                                                                            </button>
                                                                            <button onClick={() => handlePrintSavedNote(n)} style={{ padding: '4px 8px', borderRadius: '7px', border: 'none', background: '#0F172A', color: '#fff', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                                                                <FileDown size={12} /> PDF
                                                                            </button>
                                                                            <button onClick={() => openReassignModal(n)} title="Reclasser ou renommer" style={{ padding: '4px 7px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-muted)', cursor: 'pointer' }}>
                                                                                <FolderInput size={12} />
                                                                            </button>
                                                                            <button onClick={() => handleDeleteNote(n.id)} title="Supprimer" style={{ padding: '4px 7px', borderRadius: '7px', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.1)', color: '#EF4444', cursor: 'pointer' }}>
                                                                                <Trash2 size={12} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Saved Library Section — Organized by Curriculum Hierarchy */}
            <div
                id="slLibrarySection"
                style={{
                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                    borderRadius: '20px', padding: isMobile ? '16px' : '22px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <Bookmark size={20} color="#6366F1" />
                        <div>
                            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                                Bibliothèque classée par Thèmes ({filteredNotes.length})
                            </h2>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                Vos documents sont automatiquement rattachés à leur Cycle → Module → Thème officiel.
                            </div>
                        </div>
                    </div>

                    {/* View Toggle + Utility Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {softMatchedNotesCount > 0 && (
                            <button
                                type="button"
                                disabled={autoSyncingAll}
                                onClick={handleAutoSyncAllPlacements}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                    padding: '7px 11px', borderRadius: '9px', cursor: 'pointer',
                                    background: 'rgba(16, 185, 129, 0.12)', color: '#10B981',
                                    border: '1px solid rgba(16, 185, 129, 0.3)', fontSize: '12px', fontWeight: 800,
                                }}
                            >
                                <Wand2 size={13} />
                                {autoSyncingAll ? 'Synchronisation...' : `Lier auto (${softMatchedNotesCount})`}
                            </button>
                        )}
                        {duplicateIds.size > 0 && (
                            <button
                                type="button"
                                onClick={() => setOnlyDuplicates((d) => !d)}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                    padding: '7px 11px', borderRadius: '9px', cursor: 'pointer',
                                    background: onlyDuplicates ? '#F59E0B' : 'rgba(245, 158, 11, 0.12)',
                                    color: onlyDuplicates ? '#FFFFFF' : '#D97706',
                                    border: '1px solid rgba(245, 158, 11, 0.35)', fontSize: '12px', fontWeight: 800,
                                }}
                            >
                                <AlertTriangle size={13} />
                                {duplicateIds.size} doublon{duplicateIds.size > 1 ? 's' : ''}
                            </button>
                        )}
                        <div style={{
                            display: 'inline-flex', padding: '3px', borderRadius: '10px',
                            background: 'var(--bg-glass)', border: '1px solid var(--border)',
                        }}>
                            <button
                                type="button"
                                onClick={() => setLibraryViewMode('tree')}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                    padding: '5px 10px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                                    background: libraryViewMode === 'tree' ? '#6366F1' : 'transparent',
                                    color: libraryViewMode === 'tree' ? '#FFFFFF' : 'var(--text-muted)',
                                    fontSize: '12px', fontWeight: 700,
                                }}
                            >
                                <FolderTree size={13} /> Par Thèmes
                            </button>
                            <button
                                type="button"
                                onClick={() => setLibraryViewMode('grid')}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                    padding: '5px 10px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                                    background: libraryViewMode === 'grid' ? '#6366F1' : 'transparent',
                                    color: libraryViewMode === 'grid' ? '#FFFFFF' : 'var(--text-muted)',
                                    fontSize: '12px', fontWeight: 700,
                                }}
                            >
                                <LayoutGrid size={13} /> Grille
                            </button>
                        </div>
                    </div>
                </div>

                {orgToast && (
                    <div style={{
                        marginBottom: '12px', padding: '9px 12px', borderRadius: '10px',
                        background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.3)',
                        color: '#10B981', fontSize: '12.5px', fontWeight: 700,
                    }}>
                        {orgToast}
                    </div>
                )}

                {/* Search + Type Filter + Cycle Filter */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative', flex: isMobile ? '1 1 100%' : '0 1 260px' }}>
                            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Rechercher un titre, thème, module..."
                                style={{
                                    padding: '8px 12px 8px 34px', borderRadius: '10px', width: '100%', boxSizing: 'border-box',
                                    background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                    color: 'var(--text-main)', fontSize: '13px',
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {[
                                { id: 'all', label: 'Tout' },
                                { id: 'summary', label: 'Résumés' },
                                { id: 'exercises', label: 'TD / Exos' },
                                { id: 'quiz', label: 'QCM' },
                                { id: 'coach', label: 'Coach' },
                                { id: 'favorites', label: '★ Favoris' },
                            ].map((pill) => (
                                <button
                                    key={pill.id}
                                    onClick={() => setFilterType(pill.id)}
                                    style={{
                                        padding: '7px 11px', borderRadius: '9px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                                        border: filterType === pill.id ? '1px solid #6366F1' : '1px solid var(--border)',
                                        background: filterType === pill.id ? '#6366F1' : 'var(--bg-glass)',
                                        color: filterType === pill.id ? '#FFFFFF' : 'var(--text-muted)',
                                    }}
                                >
                                    {pill.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Cycle quick filter strip */}
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                        {[
                            { id: 'all', label: `Tous les cycles (${notes.length})` },
                            { id: 'roadmap', label: `Cycle actif : ${roadmapCycle} (${allGrouped.cycleCountMap.get(roadmapCycle) || 0})` },
                            ...Object.entries(SL_CURRICULA)
                                .filter(([k]) => (allGrouped.cycleCountMap.get(k) || 0) > 0 && k !== roadmapCycle)
                                .map(([k]) => ({ id: k, label: `${k} (${allGrouped.cycleCountMap.get(k)})` })),
                            ...(allGrouped.unclassified.length > 0
                                ? [{ id: 'unclassified', label: `Non classés (${allGrouped.unclassified.length})` }]
                                : []),
                        ].map((cf) => {
                            const active = libraryCycleFilter === cf.id;
                            return (
                                <button
                                    key={cf.id}
                                    type="button"
                                    onClick={() => setLibraryCycleFilter(cf.id)}
                                    style={{
                                        padding: '5px 10px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                                        border: active ? '1px solid var(--violet)' : '1px solid var(--border)',
                                        background: active ? 'var(--violet-soft)' : 'transparent',
                                        color: active ? 'var(--violet)' : 'var(--text-muted)',
                                    }}
                                >
                                    {cf.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {loadingData ? (
                    <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
                        Chargement de votre bibliothèque...
                    </div>
                ) : filteredNotes.length === 0 ? (
                    <div style={{
                        padding: '44px 20px', textAlign: 'center',
                        border: '1.5px dashed var(--border)', borderRadius: '14px', color: 'var(--text-muted)',
                    }}>
                        <Award size={28} style={{ margin: '0 auto 10px', opacity: 0.6 }} />
                        <div style={{ fontWeight: 700, marginBottom: '4px' }}>Aucune ressource trouvée</div>
                        <div style={{ fontSize: '13px' }}>
                            Modifiez vos filtres ou générez un Résumé, un TD, un Quiz ou une session Coach.
                        </div>
                    </div>
                ) : libraryViewMode === 'tree' ? (
                    /* ── HIERARCHICAL VIEW: CYCLE -> MODULE -> TOPIC ── */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        {filteredGrouped.cycles.map((cycleGroup) => (
                            <div key={cycleGroup.cycleKey} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <span style={{
                                            padding: '3px 10px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 900,
                                            background: '#6366F1', color: '#FFFFFF',
                                        }}>
                                            {cycleGroup.cycleKey}
                                        </span>
                                        <span style={{ fontSize: '14px', fontWeight: 800 }}>{cycleGroup.label}</span>
                                    </div>
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>
                                        {cycleGroup.totalCount} fichier{cycleGroup.totalCount > 1 ? 's' : ''}
                                    </span>
                                </div>

                                {cycleGroup.modules.map((modGroup) => {
                                    const modKey = `${cycleGroup.cycleKey}:${modGroup.moduleId}`;
                                    const isCollapsed = Boolean(collapsedLibraryModules[modKey]);
                                    const modAllNotes = modGroup.topics.flatMap((t) => t.notes);

                                    return (
                                        <div
                                            key={modKey}
                                            style={{
                                                borderRadius: '14px', border: '1px solid var(--border)',
                                                background: 'var(--bg-glass)', overflow: 'hidden',
                                            }}
                                        >
                                            <div
                                                role="button"
                                                tabIndex={0}
                                                onClick={() => setCollapsedLibraryModules((p) => ({ ...p, [modKey]: !p[modKey] }))}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        setCollapsedLibraryModules((p) => ({ ...p, [modKey]: !p[modKey] }));
                                                    }
                                                }}
                                                style={{
                                                    padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                    flexWrap: 'wrap', gap: '8px', cursor: 'pointer',
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                                                    <span style={{ fontSize: '14.5px', fontWeight: 800 }}>{modGroup.moduleName}</span>
                                                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                                        ({modGroup.topics.length} thème{modGroup.topics.length > 1 ? 's' : ''} · {modGroup.totalCount} fichier{modGroup.totalCount > 1 ? 's' : ''})
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handlePrintModuleDossier(
                                                            { name: modGroup.moduleName, topics: modGroup.topics.map((t) => t.topicName) },
                                                            modAllNotes,
                                                            cycleGroup.cycleKey
                                                        );
                                                    }}
                                                    style={{
                                                        display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                        padding: '4px 10px', borderRadius: '99px', border: 'none', cursor: 'pointer',
                                                        background: '#0F172A', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 700,
                                                    }}
                                                >
                                                    <Printer size={12} /> Dossier PDF ({modAllNotes.length})
                                                </button>
                                            </div>

                                            {!isCollapsed && (
                                                <div style={{ borderTop: '1px solid var(--border)', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                                    {modGroup.topics.map((topicGroup) => (
                                                        <div
                                                            key={topicGroup.topicKey}
                                                            style={{
                                                                borderRadius: '11px', background: 'var(--bg-card)',
                                                                border: '1px solid var(--border)', padding: '10px 12px',
                                                                display: 'flex', flexDirection: 'column', gap: '7px',
                                                            }}
                                                        >
                                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                                                                    <span style={{
                                                                        fontSize: '10.5px', fontWeight: 800, color: '#6366F1',
                                                                        background: 'rgba(99, 102, 241, 0.12)', borderRadius: '6px', padding: '2px 6px',
                                                                    }}>
                                                                        Thème {String(topicGroup.topicIndex).padStart(2, '0')}
                                                                    </span>
                                                                    <span style={{ fontSize: '13.5px', fontWeight: 800 }}>{topicGroup.topicName}</span>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handlePrintTopicDossier(cycleGroup.cycleKey, modGroup.moduleName, topicGroup.topicName, topicGroup.notes)}
                                                                    style={{
                                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                                        padding: '3px 9px', borderRadius: '7px', border: '1px solid var(--border)',
                                                                        background: 'var(--bg-glass)', color: 'var(--text-main)',
                                                                        fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                                                    }}
                                                                >
                                                                    <Printer size={11} /> PDF du thème
                                                                </button>
                                                            </div>

                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                                {topicGroup.notes.map((note) => {
                                                                    const meta = TYPE_META[note.type] || TYPE_META.summary;
                                                                    const isDup = duplicateIds.has(note.id);
                                                                    return (
                                                                        <div
                                                                            key={note.id}
                                                                            style={{
                                                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                                                flexWrap: 'wrap', gap: '8px', padding: '8px 10px',
                                                                                borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                                                            }}
                                                                        >
                                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 240px', minWidth: 0 }}>
                                                                                <span style={{
                                                                                    padding: '2px 8px', borderRadius: '99px', fontSize: '10.5px', fontWeight: 800,
                                                                                    background: `${meta.color}1F`, color: meta.color, flexShrink: 0,
                                                                                }}>
                                                                                    {meta.label}
                                                                                </span>
                                                                                <span style={{ fontSize: '13px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                                                    {note.title || note.topic}
                                                                                </span>
                                                                                {isDup && (
                                                                                    <span style={{ padding: '1px 6px', borderRadius: '6px', fontSize: '10px', fontWeight: 800, background: 'rgba(245,158,11,0.16)', color: '#D97706', flexShrink: 0 }}>
                                                                                        Doublon
                                                                                    </span>
                                                                                )}
                                                                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                                                                                    {note.created_at ? new Date(note.created_at).toLocaleDateString('fr-FR') : ''}
                                                                                </span>
                                                                            </div>

                                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                                                                                <button
                                                                                    onClick={() => handleToggleFavorite(note)}
                                                                                    title="Favori"
                                                                                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: note.isFavorite ? '#F59E0B' : 'var(--text-muted)', padding: '3px' }}
                                                                                >
                                                                                    <Star size={14} fill={note.isFavorite ? '#F59E0B' : 'none'} />
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => setSelectedNote(note)}
                                                                                    style={{
                                                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                                                        padding: '5px 10px', borderRadius: '7px', cursor: 'pointer',
                                                                                        background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                                                        color: 'var(--text-main)', fontSize: '11.5px', fontWeight: 700,
                                                                                    }}
                                                                                >
                                                                                    <Eye size={12} /> Ouvrir
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => handlePrintSavedNote(note)}
                                                                                    style={{
                                                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                                                        padding: '5px 9px', borderRadius: '7px', cursor: 'pointer',
                                                                                        background: '#0F172A', border: 'none',
                                                                                        color: '#FFFFFF', fontSize: '11.5px', fontWeight: 700,
                                                                                    }}
                                                                                >
                                                                                    <FileDown size={12} /> PDF
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => openReassignModal(note)}
                                                                                    title="Changer de thème / renommer"
                                                                                    style={{
                                                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                                                        padding: '5px 8px', borderRadius: '7px', cursor: 'pointer',
                                                                                        background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                                                        color: 'var(--text-muted)', fontSize: '11.5px', fontWeight: 700,
                                                                                    }}
                                                                                >
                                                                                    <FolderInput size={12} /> {!isMobile && 'Classer'}
                                                                                </button>
                                                                                <button
                                                                                    onClick={() => handleDeleteNote(note.id)}
                                                                                    title="Supprimer"
                                                                                    style={{
                                                                                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                                                        padding: '5px 8px', borderRadius: '7px', cursor: 'pointer',
                                                                                        background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)',
                                                                                        color: '#EF4444',
                                                                                    }}
                                                                                >
                                                                                    <Trash2 size={12} />
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}

                        {/* Unclassified Notes Group (Waiting for Manual Assignment) */}
                        {filteredGrouped.unclassified.length > 0 && (
                            <div style={{
                                borderRadius: '14px', border: '1.5px dashed rgba(245, 158, 11, 0.45)',
                                background: 'rgba(245, 158, 11, 0.05)', padding: '14px',
                                display: 'flex', flexDirection: 'column', gap: '8px',
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14px', color: '#D97706' }}>
                                    <AlertTriangle size={16} />
                                    <span>Documents à rattacher à un thème ({filteredGrouped.unclassified.length})</span>
                                </div>
                                {filteredGrouped.unclassified.map((note) => {
                                    const meta = TYPE_META[note.type] || TYPE_META.summary;
                                    return (
                                        <div
                                            key={note.id}
                                            style={{
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                flexWrap: 'wrap', gap: '8px', padding: '9px 11px',
                                                borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border)',
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 240px', minWidth: 0 }}>
                                                <span style={{ padding: '2px 8px', borderRadius: '99px', fontSize: '10.5px', fontWeight: 800, background: `${meta.color}1F`, color: meta.color }}>
                                                    {meta.label}
                                                </span>
                                                <span style={{ fontSize: '13px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {note.title || note.topic}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <button
                                                    onClick={() => openReassignModal(note)}
                                                    style={{
                                                        display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                        padding: '5px 11px', borderRadius: '8px', border: 'none', cursor: 'pointer',
                                                        background: '#6366F1', color: '#FFFFFF', fontSize: '11.5px', fontWeight: 800,
                                                    }}
                                                >
                                                    <FolderInput size={12} /> Rattacher à un thème
                                                </button>
                                                <button onClick={() => setSelectedNote(note)} style={{ padding: '5px 9px', borderRadius: '7px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-main)', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}>
                                                    <Eye size={12} />
                                                </button>
                                                <button onClick={() => handleDeleteNote(note.id)} style={{ padding: '5px 8px', borderRadius: '7px', border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.1)', color: '#EF4444', cursor: 'pointer' }}>
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    /* ── QUICK GRID VIEW ── */
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '14px' }}>
                        {filteredNotes.map((note) => {
                            const meta = TYPE_META[note.type] || TYPE_META.summary;
                            const placement = allGrouped.placementByNoteId.get(note.id);
                            const isDup = duplicateIds.has(note.id);
                            return (
                                <div
                                    key={note.id}
                                    style={{
                                        padding: '16px', borderRadius: '14px',
                                        background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                        display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '12px',
                                    }}
                                >
                                    <div>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <span style={{
                                                    padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: 800,
                                                    background: `${meta.color}1F`, color: meta.color,
                                                }}>
                                                    {meta.label}
                                                </span>
                                                {isDup && (
                                                    <span style={{ padding: '2px 7px', borderRadius: '6px', fontSize: '10px', fontWeight: 800, background: 'rgba(245,158,11,0.16)', color: '#D97706' }}>
                                                        Doublon
                                                    </span>
                                                )}
                                            </div>
                                            <button
                                                onClick={() => handleToggleFavorite(note)}
                                                title={note.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                                                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: note.isFavorite ? '#F59E0B' : 'var(--text-muted)', padding: '2px' }}
                                            >
                                                <Star size={16} fill={note.isFavorite ? '#F59E0B' : 'none'} />
                                            </button>
                                        </div>

                                        <h4 style={{ margin: '0 0 6px', fontSize: '15px', fontWeight: 800, lineHeight: 1.35 }}>
                                            {note.title || note.topic}
                                        </h4>
                                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                            {placement
                                                ? `${placement.cycleKey} • ${placement.moduleName} › ${placement.topicName}`
                                                : `${note.cycle ? `${note.cycle} • ` : ''}${note.module || 'Non classé'}`}
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
                                        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                                            {note.created_at ? new Date(note.created_at).toLocaleDateString('fr-FR') : ''}
                                        </span>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                            <button
                                                onClick={() => setSelectedNote(note)}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                    padding: '6px 10px', borderRadius: '8px', cursor: 'pointer',
                                                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                    color: 'var(--text-main)', fontSize: '12px', fontWeight: 700,
                                                }}
                                            >
                                                <Eye size={13} /> Ouvrir
                                            </button>
                                            <button
                                                onClick={() => openReassignModal(note)}
                                                title="Reclasser"
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                    padding: '6px 9px', borderRadius: '8px', cursor: 'pointer',
                                                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                    color: 'var(--text-muted)',
                                                }}
                                            >
                                                <FolderInput size={13} />
                                            </button>
                                            <button
                                                onClick={() => handlePrintSavedNote(note)}
                                                title="Imprimer / PDF Pro"
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                    padding: '6px 9px', borderRadius: '8px', cursor: 'pointer',
                                                    background: '#0F172A', border: 'none',
                                                    color: '#FFFFFF', fontSize: '12px', fontWeight: 700,
                                                }}
                                            >
                                                <FileDown size={13} /> PDF
                                            </button>
                                            <button
                                                onClick={() => handleDeleteNote(note.id)}
                                                title="Supprimer"
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                    padding: '6px 9px', borderRadius: '8px', cursor: 'pointer',
                                                    background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)',
                                                    color: '#EF4444',
                                                }}
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Quick Re-assign / Rename Modal */}
            {reassignTarget && (
                <div
                    onClick={() => !savingReassign && setReassignTarget(null)}
                    style={{
                        position: 'fixed', inset: 0, zIndex: 1300,
                        background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(6px)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px',
                    }}
                >
                    <form
                        onSubmit={handleSaveReassign}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%', maxWidth: '500px',
                            background: 'var(--bg-card)', color: 'var(--text-main)',
                            border: '1px solid var(--border)', borderRadius: '18px',
                            padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px',
                            boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 850 }}>
                                Classer &amp; Renommer le document
                            </h3>
                            <button type="button" onClick={() => setReassignTarget(null)} style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
                                <X size={18} />
                            </button>
                        </div>

                        <div>
                            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                                Titre du document
                            </label>
                            <input
                                type="text"
                                required
                                value={reassignForm.title}
                                onChange={(e) => setReassignForm((f) => ({ ...f, title: e.target.value }))}
                                style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13px' }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                                Cycle / Semestre
                            </label>
                            <select
                                value={reassignForm.cycle}
                                onChange={(e) => {
                                    const nextCycle = e.target.value;
                                    const firstMod = SL_CURRICULA[nextCycle]?.modules?.[0];
                                    setReassignForm((f) => ({
                                        ...f,
                                        cycle: nextCycle,
                                        module: firstMod?.name || '',
                                        topic: firstMod?.topics?.[0] || '',
                                    }));
                                }}
                                style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13px' }}
                            >
                                {Object.entries(SL_CURRICULA).map(([k, cur]) => (
                                    <option key={k} value={k}>{cur.label}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                                Module
                            </label>
                            <select
                                value={reassignForm.module}
                                onChange={(e) => {
                                    const nextModName = e.target.value;
                                    const modObj = (SL_CURRICULA[reassignForm.cycle]?.modules || []).find((m) => m.name === nextModName);
                                    setReassignForm((f) => ({
                                        ...f,
                                        module: nextModName,
                                        topic: modObj?.topics?.[0] || '',
                                    }));
                                }}
                                style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13px' }}
                            >
                                {(SL_CURRICULA[reassignForm.cycle]?.modules || []).map((m) => (
                                    <option key={m.id} value={m.name}>{m.name}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                                Thème / Axe officiel
                            </label>
                            <select
                                value={reassignForm.topic}
                                onChange={(e) => setReassignForm((f) => ({ ...f, topic: e.target.value }))}
                                style={{ width: '100%', padding: '8px 10px', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13px' }}
                            >
                                {((SL_CURRICULA[reassignForm.cycle]?.modules || []).find((m) => m.name === reassignForm.module)?.topics || []).map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                            <button
                                type="button"
                                onClick={() => setReassignTarget(null)}
                                style={{ padding: '8px 14px', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-muted)', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}
                            >
                                Annuler
                            </button>
                            <button
                                type="submit"
                                disabled={savingReassign}
                                style={{ padding: '8px 16px', borderRadius: '9px', border: 'none', background: '#6366F1', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 800, cursor: 'pointer' }}
                            >
                                {savingReassign ? 'Enregistrement...' : 'Enregistrer le classement'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Preview Modal */}
            <NoteViewModal
                note={selectedNote}
                onClose={() => setSelectedNote(null)}
                onToggleFavorite={handleToggleFavorite}
            />
        </div>
    );
}
