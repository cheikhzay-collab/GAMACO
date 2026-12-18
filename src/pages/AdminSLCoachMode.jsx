import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, MessageSquare, Send, Sparkles, Loader2, Save,
    FileDown, Check, BookOpen, ShieldAlert, Lightbulb, GraduationCap, Trash2
} from 'lucide-react';
import {
    SL_CURRICULA,
    makeTopicKey,
    openSelfLearningPrintWindow,
    resolveSelfLearningContext,
} from '../utils/selfLearningData';
import {
    callSelfLearningAI,
    saveSelfLearningNote,
    updateSelfLearningNote,
    updateTopicMastery,
} from '../services/selfLearningService';
import { renderToHtmlString } from '../utils/mathRenderer';

const COACH_MODES = [
    {
        id: 'proof',
        label: 'Preuve rigoureuse',
        icon: BookOpen,
        color: '#6366F1',
        promptHint: 'Rédige une démonstration complète étape par étape avec vérification explicite de toutes les hypothèses.',
    },
    {
        id: 'intuition',
        label: 'Intuition & Idée clé',
        icon: Lightbulb,
        color: '#F59E0B',
        promptHint: 'Explique l’idée géométrique ou analytique profonde derrière ce concept, sans masquer la rigueur.',
    },
    {
        id: 'counterexample',
        label: 'Contre-exemples & Pièges',
        icon: ShieldAlert,
        color: '#EF4444',
        promptHint: 'Donne des contre-exemples classiques lorsque chaque hypothèse est affaiblie, et liste les erreurs fréquentes.',
    },
    {
        id: 'didactics',
        label: 'Transposition BIOF',
        icon: GraduationCap,
        color: '#10B981',
        promptHint: 'Montre comment relier cette notion universitaire à l’enseignement au Lycée marocain (BIOF 1ère/2ème Bac) et répondre aux questions d’élèves.',
    },
];

const QUICK_FOLLOWUPS = [
    'Vérifier les hypothèses nécessaires et suffisantes',
    'Donner un exemple numérique ou concret',
    'Proposer un contre-exemple si une hypothèse manque',
    'Résumer la méthode en 3 étapes clés',
];

export default function AdminSLCoachMode({ onBack, initialContext }) {
    const initCtx = useMemo(() => resolveSelfLearningContext(initialContext), [initialContext]);

    const [cycle, setCycle] = useState(initCtx.cycleKey);
    const [moduleId, setModuleId] = useState(initCtx.moduleId);
    const [topic, setTopic] = useState(initCtx.topic);
    const [coachMode, setCoachMode] = useState('proof');
    const [questionInput, setQuestionInput] = useState('');
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const savedNoteIdRef = useRef(null);
    const endOfThreadRef = useRef(null);

    useEffect(() => {
        if (!initialContext) return;
        const resolved = resolveSelfLearningContext(initialContext);
        setCycle(resolved.cycleKey);
        setModuleId(resolved.moduleId);
        setTopic(resolved.topic);
    }, [initialContext]);

    useEffect(() => {
        if (messages.length > 0 && endOfThreadRef.current) {
            endOfThreadRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [messages.length]);

    const currentCurriculum = SL_CURRICULA[cycle] || SL_CURRICULA.S1;
    const currentModule = useMemo(
        () => currentCurriculum.modules.find((m) => m.id === moduleId) || currentCurriculum.modules[0],
        [currentCurriculum, moduleId]
    );
    const activeModeMeta = COACH_MODES.find((m) => m.id === coachMode) || COACH_MODES[0];

    const handleCycleChange = (nextCycle) => {
        setCycle(nextCycle);
        const firstMod = SL_CURRICULA[nextCycle]?.modules?.[0];
        if (firstMod) {
            setModuleId(firstMod.id);
            setTopic(firstMod.topics[0] || '');
        }
    };

    const handleModuleChange = (nextModId) => {
        setModuleId(nextModId);
        const mod = currentCurriculum.modules.find((m) => m.id === nextModId);
        if (mod) {
            setTopic(mod.topics[0] || '');
        }
    };

    const sendCoachPrompt = async (customText) => {
        const promptText = (customText ?? questionInput).trim();
        if (!promptText && messages.length === 0) {
            // Allow 1-click launch on selected topic using selected mode
        }
        const finalUserText = promptText || `${activeModeMeta.label} sur : ${topic}`;

        const nextMessages = [
            ...messages,
            { role: 'user', content: finalUserText, mode: coachMode },
        ];
        setMessages(nextMessages);
        setQuestionInput('');
        setLoading(true);
        setError('');
        setSaved(false);

        const systemPrompt = `Tu es un Mentor et Professeur Agrégé de Mathématiques accompagnant un enseignant de mathématiques au Maroc (Licence MA, CRMEF, Agrégation, Lycée BIOF).
Contexte de travail :
- Cycle : ${currentCurriculum.label} (${currentCurriculum.track})
- Module : ${currentModule.name}
- Chapitre : ${topic}
- Angle prioritaire demandé : ${activeModeMeta.label} — ${activeModeMeta.promptHint}

Structure et qualité rédactionnelle attendues :
- Organise ta réponse avec des titres clairs (## 1. Idée directrice, ## 2. Démonstration / Analyse rigoureuse, ## 3. Cas limites & Pièges).
- Mets en valeur les théorèmes, lemmes et avertissements dans des blocs Markdown structurés :
  \`> **Lemme / Théorème :** ...\`
  \`> **Méthode :** ...\`
  \`> **Attention :** ...\`
  \`> **Passerelle BIOF :** ...\`
- Utilise exclusivement LaTeX (\`$...$\` et \`$$...$$\`) pour toute formule, sans jamais imbriquer de \`$\` dans \`\\text{...}\`.
- Sois exhaustif sur les hypothèses (compacité, continuité, convergence normale, domaine de dérivabilité...) avant d’appliquer un résultat.`;

        const contents = nextMessages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
        }));

        try {
            const reply = await callSelfLearningAI({
                systemPrompt,
                contents,
                temperature: 0.35,
                maxOutputTokens: 4096,
            });
            const updatedThread = [...nextMessages, { role: 'assistant', content: reply, mode: coachMode }];
            setMessages(updatedThread);

            const topicKey = makeTopicKey(cycle, currentModule.name, topic);
            updateTopicMastery(topicKey, { status: 'in_progress' }).catch(() => { });

            // Auto-save / upsert thread into saved files library
            const md = threadToMarkdown(updatedThread);
            setSaving(true);
            if (savedNoteIdRef.current) {
                updateSelfLearningNote(savedNoteIdRef.current, { content: md })
                    .then(() => setSaved(true))
                    .catch(() => {})
                    .finally(() => setSaving(false));
            } else {
                saveSelfLearningNote({
                    type: 'coach',
                    cycle,
                    module: currentModule.name,
                    topic,
                    title: `Coach (${activeModeMeta.label}) — ${topic}`,
                    content: md,
                })
                    .then((rec) => {
                        if (rec?.id) savedNoteIdRef.current = rec.id;
                        setSaved(true);
                    })
                    .catch(() => {})
                    .finally(() => setSaving(false));
            }
        } catch (err) {
            setError(err.message || 'Erreur lors de l’échange avec le Coach IA.');
        } finally {
            setLoading(false);
        }
    };

    const threadToMarkdown = (msgList = messages) => {
        const lines = [`# Session Coach IA — ${topic}`, `**Module :** ${currentModule.name} (${currentCurriculum.label})`, ''];
        msgList.forEach((m) => {
            if (m.role === 'user') {
                lines.push(`### Question / Demande`, m.content, '');
            } else {
                lines.push(`### Réponse du Coach`, m.content, '', '---', '');
            }
        });
        return lines.join('\n');
    };

    const handleSave = async () => {
        if (messages.length === 0) return;
        setSaving(true);
        try {
            const md = threadToMarkdown(messages);
            if (savedNoteIdRef.current) {
                await updateSelfLearningNote(savedNoteIdRef.current, { content: md });
            } else {
                const rec = await saveSelfLearningNote({
                    type: 'coach',
                    cycle,
                    module: currentModule.name,
                    topic,
                    title: `Coach (${activeModeMeta.label}) — ${topic}`,
                    content: md,
                });
                if (rec?.id) savedNoteIdRef.current = rec.id;
            }
            setSaved(true);
        } catch (err) {
            setError(err.message || 'Impossible de sauvegarder cette session.');
        } finally {
            setSaving(false);
        }
    };

    const handleExportPdf = () => {
        if (messages.length === 0) return;
        const bodyHtml = messages
            .map((m) => {
                const isUser = m.role === 'user';
                return `<section class="sl-coach-msg ${isUser ? 'sl-coach-user' : 'sl-coach-ai'}">
                    <div class="sl-coach-role">${isUser ? 'Question de l’enseignant' : `Coach Mathématiques IA · ${activeModeMeta.label}`}</div>
                    <div class="sl-coach-content">${renderToHtmlString(m.content)}</div>
                </section>`;
            })
            .join('');

        openSelfLearningPrintWindow({
            docTypeLabel: 'STUDIO PREUVES & COACH',
            title: topic,
            moduleName: currentModule.name,
            cycleLabel: currentCurriculum.label,
            subtitle: `Approche : ${activeModeMeta.label} • ${messages.length} échanges`,
            bodyHtml,
            accentColor: activeModeMeta.color,
        });
    };

    return (
        <div style={{ padding: '24px', maxWidth: '1080px', margin: '0 auto', color: 'var(--text-main)' }}>
            {/* Top Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <button
                    onClick={onBack}
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: '8px',
                        padding: '8px 14px', borderRadius: '10px', cursor: 'pointer',
                        background: 'var(--bg-card)', border: '1px solid var(--border)',
                        color: 'var(--text-main)', fontSize: '14px', fontWeight: 600,
                    }}
                >
                    <ArrowLeft size={16} /> Retour au Hub
                </button>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 14px', borderRadius: '99px', background: 'rgba(245, 158, 11, 0.14)', color: '#D97706', fontSize: '13px', fontWeight: 700 }}>
                    <MessageSquare size={15} /> Studio Preuves & Coach Didactique IA
                </div>
            </div>

            {/* Context & Angle Selector */}
            <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                borderRadius: '18px', padding: '20px', marginBottom: '18px',
            }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', marginBottom: '16px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>Cycle</label>
                        <select
                            value={cycle}
                            onChange={(e) => handleCycleChange(e.target.value)}
                            style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13.5px' }}
                        >
                            {Object.entries(SL_CURRICULA).map(([k, v]) => (
                                <option key={k} value={k}>{v.shortLabel || k} — {v.track}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>Module</label>
                        <select
                            value={moduleId}
                            onChange={(e) => handleModuleChange(e.target.value)}
                            style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13.5px' }}
                        >
                            {currentCurriculum.modules.map((m) => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '5px' }}>Thème</label>
                        <select
                            value={topic}
                            onChange={(e) => setTopic(e.target.value)}
                            style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13.5px' }}
                        >
                            {(currentModule?.topics || []).map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* 4 Coaching Angles */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
                    {COACH_MODES.map((m) => {
                        const Icon = m.icon;
                        const active = coachMode === m.id;
                        return (
                            <button
                                key={m.id}
                                onClick={() => setCoachMode(m.id)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: '9px',
                                    padding: '10px 12px', borderRadius: '11px', cursor: 'pointer', textAlign: 'left',
                                    border: active ? `1.5px solid ${m.color}` : '1px solid var(--border)',
                                    background: active ? `${m.color}18` : 'var(--bg-glass)',
                                    color: active ? m.color : 'var(--text-main)', fontSize: '13px', fontWeight: 700,
                                }}
                            >
                                <Icon size={16} />
                                <span>{m.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Thread Window */}
            <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                borderRadius: '18px', padding: '20px',
            }}>
                {messages.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', paddingBottom: '14px', marginBottom: '16px', borderBottom: '1px solid var(--border)' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-muted)' }}>
                            {messages.length} message(s) • {topic}
                        </span>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                                onClick={() => { setMessages([]); setSaved(false); savedNoteIdRef.current = null; }}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '7px 12px',
                                    borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                    color: 'var(--text-muted)', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                <Trash2 size={14} /> Effacer
                            </button>
                            <button
                                onClick={handleSave}
                                disabled={saving || saved}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 13px',
                                    borderRadius: '9px', cursor: 'pointer', fontSize: '12.5px', fontWeight: 700,
                                    background: saved ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                                    border: saved ? '1px solid #10B981' : '1px solid var(--border)',
                                    color: saved ? '#10B981' : 'var(--text-main)',
                                }}
                            >
                                {saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />}
                                {saved ? 'Enregistré' : 'Sauvegarder'}
                            </button>
                            <button
                                onClick={handleExportPdf}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 13px',
                                    borderRadius: '9px', border: 'none', cursor: 'pointer',
                                    background: '#0F172A', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 700,
                                }}
                            >
                                <FileDown size={14} /> PDF Pro
                            </button>
                        </div>
                    </div>
                )}

                {/* Messages */}
                {messages.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '32px 16px' }}>
                        <Sparkles size={32} color={activeModeMeta.color} style={{ margin: '0 auto 12px' }} />
                        <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 800 }}>
                            Posez votre question ou lancez l’analyse sur « {topic} »
                        </h3>
                        <p style={{ margin: '0 auto 18px', maxWidth: '560px', fontSize: '13.5px', color: 'var(--text-muted)' }}>
                            {activeModeMeta.promptHint}
                        </p>
                        <button
                            onClick={() => sendCoachPrompt(`Fais une analyse complète (${activeModeMeta.label}) sur le thème : ${topic}`)}
                            disabled={loading}
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: '8px',
                                padding: '10px 20px', borderRadius: '11px', border: 'none',
                                background: activeModeMeta.color, color: '#FFFFFF', fontSize: '14px', fontWeight: 700, cursor: 'pointer',
                            }}
                        >
                            <Sparkles size={16} /> Démarrer sur ce thème
                        </button>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '18px' }}>
                        {messages.map((m, idx) => {
                            const isUser = m.role === 'user';
                            return (
                                <div
                                    key={idx}
                                    style={{
                                        padding: '14px 18px', borderRadius: '14px',
                                        background: isUser ? 'var(--bg-glass)' : 'var(--bg-card)',
                                        border: isUser ? '1px solid var(--border)' : `1px solid ${activeModeMeta.color}40`,
                                    }}
                                >
                                    <div style={{ fontSize: '11.5px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: isUser ? 'var(--text-muted)' : activeModeMeta.color, marginBottom: '6px' }}>
                                        {isUser ? 'Votre question' : 'Coach Mathématiques IA'}
                                    </div>
                                    <div
                                        className="sl-markdown-body"
                                        style={{ fontSize: '14.5px', lineHeight: 1.7 }}
                                        dangerouslySetInnerHTML={{ __html: renderToHtmlString(m.content) }}
                                    />
                                </div>
                            );
                        })}
                        {loading && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '14px', color: 'var(--text-muted)', fontSize: '13.5px' }}>
                                <Loader2 size={16} className="animate-spin" /> Rédaction de la démonstration mathématique...
                            </div>
                        )}
                        <div ref={endOfThreadRef} />
                    </div>
                )}

                {error && (
                    <div style={{ marginBottom: '14px', padding: '10px 14px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', color: '#EF4444', fontSize: '13px' }}>
                        {error}
                    </div>
                )}

                {/* Quick Follow-up Chips */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
                    {QUICK_FOLLOWUPS.map((chip) => (
                        <button
                            key={chip}
                            onClick={() => sendCoachPrompt(chip)}
                            disabled={loading}
                            style={{
                                padding: '6px 11px', borderRadius: '99px', fontSize: '12px', fontWeight: 600,
                                background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                color: 'var(--text-muted)', cursor: loading ? 'not-allowed' : 'pointer',
                            }}
                        >
                            + {chip}
                        </button>
                    ))}
                </div>

                {/* Input Form */}
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!loading && questionInput.trim()) sendCoachPrompt();
                    }}
                    style={{ display: 'flex', gap: '10px', alignItems: 'flex-end' }}
                >
                    <textarea
                        rows={2}
                        value={questionInput}
                        onChange={(e) => setQuestionInput(e.target.value)}
                        placeholder="Posez une question mathématique précise, demandez une preuve ou un contre-exemple (LaTeX accepté)..."
                        style={{
                            flex: 1, padding: '11px 14px', borderRadius: '12px', resize: 'vertical',
                            background: 'var(--bg-glass)', border: '1px solid var(--border)',
                            color: 'var(--text-main)', fontSize: '14px', lineHeight: 1.5,
                        }}
                    />
                    <button
                        type="submit"
                        disabled={loading || !questionInput.trim()}
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: '7px',
                            padding: '12px 18px', borderRadius: '12px', border: 'none',
                            background: loading || !questionInput.trim() ? 'var(--border)' : activeModeMeta.color,
                            color: '#FFFFFF', fontSize: '14px', fontWeight: 700,
                            cursor: loading || !questionInput.trim() ? 'not-allowed' : 'pointer',
                            height: '46px',
                        }}
                    >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                        Envoyer
                    </button>
                </form>
            </div>
        </div>
    );
}
