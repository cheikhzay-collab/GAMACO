import React, { lazy, Suspense, useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    BookOpen, PenTool, Target, MessageSquare, Sparkles, Search, Star,
    Trash2, Eye, FileDown, X, Award, CheckCircle2, Clock, Circle,
    ChevronDown, ChevronRight, Layers, ArrowRight, Bookmark, Printer
} from 'lucide-react';
import {
    SL_CURRICULA,
    makeTopicKey,
    openSelfLearningPrintWindow,
    extractExercises,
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

    // Library filters
    const [filterType, setFilterType] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedNote, setSelectedNote] = useState(null);

    // Curriculum Roadmap explorer
    const [roadmapCycle, setRoadmapCycle] = useState('S1');
    const [expandedModuleIds, setExpandedModuleIds] = useState(() => {
        const firstId = SL_CURRICULA.S1?.modules?.[0]?.id;
        return firstId ? { [firstId]: true } : {};
    });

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

    const getModuleNotes = useCallback((mod, cycleKey) => {
        const modLower = (mod?.name || '').trim().toLowerCase();
        const topicOrder = new Map((mod?.topics || []).map((t, idx) => [t.trim().toLowerCase(), idx]));
        const typeOrder = { summary: 0, exercises: 1, quiz: 2, coach: 3 };

        return notes
            .filter((n) => {
                if ((n.module || '').trim().toLowerCase() !== modLower) return false;
                return !n.cycle || n.cycle === cycleKey;
            })
            .sort((a, b) => {
                const ta = topicOrder.has((a.topic || '').trim().toLowerCase())
                    ? topicOrder.get((a.topic || '').trim().toLowerCase())
                    : 9999;
                const tb = topicOrder.has((b.topic || '').trim().toLowerCase())
                    ? topicOrder.get((b.topic || '').trim().toLowerCase())
                    : 9999;
                if (ta !== tb) return ta - tb;
                const pa = typeOrder[a.type] ?? 9;
                const pb = typeOrder[b.type] ?? 9;
                if (pa !== pb) return pa - pb;
                return new Date(a.created_at || 0) - new Date(b.created_at || 0);
            });
    }, [notes]);

    const handlePrintModuleDossier = (mod, moduleNotes) => {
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
            cycleLabel: SL_CURRICULA[roadmapCycle]?.label || roadmapCycle,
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
            if (filterType === 'favorites' && !n.isFavorite) return false;
            if (filterType !== 'all' && filterType !== 'favorites' && n.type !== filterType) return false;
            if (!q) return true;
            return (
                (n.title || '').toLowerCase().includes(q) ||
                (n.module || '').toLowerCase().includes(q) ||
                (n.topic || '').toLowerCase().includes(q) ||
                (n.content || '').toLowerCase().includes(q)
            );
        });
    }, [notes, filterType, searchQuery]);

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

                {/* Cycle Tabs */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
                    {Object.entries(SL_CURRICULA).map(([key, cur]) => (
                        <button
                            key={key}
                            onClick={() => {
                                setRoadmapCycle(key);
                                const firstId = cur.modules?.[0]?.id;
                                if (firstId) setExpandedModuleIds((prev) => ({ ...prev, [firstId]: true }));
                            }}
                            style={{
                                padding: '7px 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                                border: roadmapCycle === key ? '1px solid #6366F1' : '1px solid var(--border)',
                                background: roadmapCycle === key ? '#6366F1' : 'var(--bg-glass)',
                                color: roadmapCycle === key ? '#FFFFFF' : 'var(--text-main)',
                            }}
                        >
                            {cur.shortLabel || key}
                        </button>
                    ))}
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
                                        {mod.topics.map((topicName) => {
                                            const key = makeTopicKey(roadmapCycle, mod.name, topicName);
                                            const entry = mastery[key] || {};
                                            const statusKey = entry.status || 'not_started';
                                            const statusMeta = MASTERY_CYCLE[statusKey] || MASTERY_CYCLE.not_started;
                                            const StatusIcon = statusMeta.icon;
                                            const ctx = { cycle: roadmapCycle, moduleId: mod.id, topic: topicName };

                                            return (
                                                <div
                                                    key={topicName}
                                                    style={{
                                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                        flexWrap: 'wrap', gap: '10px',
                                                        padding: '10px 12px', borderRadius: '11px',
                                                        background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 260px' }}>
                                                        <button
                                                            onClick={() => handleCycleMastery(roadmapCycle, mod.name, topicName)}
                                                            title="Cliquer pour changer l’état de maîtrise"
                                                            style={{
                                                                display: 'inline-flex', alignItems: 'center', gap: '5px',
                                                                padding: '4px 10px', borderRadius: '99px', border: '1px solid var(--border)',
                                                                background: statusMeta.bg, color: statusMeta.color,
                                                                fontSize: '11.5px', fontWeight: 700, cursor: 'pointer', flexShrink: 0,
                                                            }}
                                                        >
                                                            <StatusIcon size={13} /> {statusMeta.label}
                                                        </button>
                                                        <span style={{ fontSize: '13.5px', fontWeight: 600 }}>{topicName}</span>
                                                        {typeof entry.quizScore === 'number' && (
                                                            <span style={{
                                                                padding: '2px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 800,
                                                                background: 'rgba(99, 102, 241, 0.12)', color: '#6366F1',
                                                            }}>
                                                                QCM {entry.quizScore}%
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                                        <button
                                                            onClick={() => openMode('summary', ctx)}
                                                            style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: '#8B5CF6', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                                        >
                                                            Résumé
                                                        </button>
                                                        <button
                                                            onClick={() => openMode('exercises', ctx)}
                                                            style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: '#10B981', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                                        >
                                                            TD
                                                        </button>
                                                        <button
                                                            onClick={() => openMode('quiz', ctx)}
                                                            style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: '#6366F1', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                                        >
                                                            Quiz
                                                        </button>
                                                        <button
                                                            onClick={() => openMode('coach', ctx)}
                                                            style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-glass)', color: '#D97706', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                                                        >
                                                            Coach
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
            </div>

            {/* Saved Library Section */}
            <div
                id="slLibrarySection"
                style={{
                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                    borderRadius: '20px', padding: '22px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px', marginBottom: '18px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Bookmark size={20} color="#6366F1" />
                        <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
                            Bibliothèque &amp; Fichiers sauvegardés ({filteredNotes.length})
                        </h2>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <div style={{ position: 'relative' }}>
                            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Rechercher un titre, module..."
                                style={{
                                    padding: '8px 12px 8px 34px', borderRadius: '10px', width: '230px',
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
                                        padding: '7px 12px', borderRadius: '9px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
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
                            Générez un résumé, une série TD, un quiz ou une session Coach puis cliquez sur « Sauvegarder ».
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '14px' }}>
                        {filteredNotes.map((note) => {
                            const meta = TYPE_META[note.type] || TYPE_META.summary;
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
                                            <span style={{
                                                padding: '3px 9px', borderRadius: '99px', fontSize: '11px', fontWeight: 800,
                                                background: `${meta.color}1F`, color: meta.color,
                                            }}>
                                                {meta.label}
                                            </span>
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
                                            {note.cycle ? `${note.cycle} • ` : ''}{note.module || 'Auto-formation'}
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
                                                    padding: '6px 11px', borderRadius: '8px', cursor: 'pointer',
                                                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                                                    color: 'var(--text-main)', fontSize: '12px', fontWeight: 700,
                                                }}
                                            >
                                                <Eye size={13} /> Ouvrir
                                            </button>
                                            <button
                                                onClick={() => handlePrintSavedNote(note)}
                                                title="Imprimer / PDF Pro"
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: '4px',
                                                    padding: '6px 10px', borderRadius: '8px', cursor: 'pointer',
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

            {/* Preview Modal */}
            <NoteViewModal
                note={selectedNote}
                onClose={() => setSelectedNote(null)}
                onToggleFavorite={handleToggleFavorite}
            />
        </div>
    );
}
