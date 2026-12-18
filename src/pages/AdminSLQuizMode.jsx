import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    ArrowLeft, CheckCircle2, XCircle, Sparkles, Loader2, Save,
    FileDown, RotateCcw, Award, HelpCircle, Check, Target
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

const DIFFICULTIES = [
    { id: 'basic', label: 'Fondamental', desc: 'Définitions & théorèmes directs' },
    { id: 'intermediate', label: 'Licence / TD', desc: 'Applications & raisonnements' },
    { id: 'advanced', label: 'Concours / Pièges', desc: 'Cas limites & contre-exemples' },
];

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

function parseQuizPayload(rawText) {
    if (!rawText || typeof rawText !== 'string') {
        throw new Error('Réponse vide reçue de l’IA.');
    }
    let cleaned = rawText.trim();
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();

    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        throw new Error('Format JSON introuvable dans la réponse IA.');
    }
    const jsonSlice = cleaned.slice(firstBrace, lastBrace + 1);

    let parsed;
    try {
        parsed = JSON.parse(jsonSlice);
    } catch {
        // Fallback: escape raw single backslashes commonly emitted inside LaTeX JSON strings
        const sanitized = jsonSlice.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
        parsed = JSON.parse(sanitized);
    }

    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    if (rawQuestions.length === 0) {
        throw new Error('Aucune question QCM valide générée.');
    }

    const questions = rawQuestions
        .map((q, idx) => {
            const options = Array.isArray(q?.options)
                ? q.options.slice(0, 4).map((opt) => String(opt || '').trim())
                : [];
            while (options.length < 4) {
                options.push(`Option ${OPTION_LETTERS[options.length]}`);
            }
            const rawIdx = Number(q?.correctIndex);
            const correctIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < 4 ? rawIdx : 0;
            return {
                id: idx + 1,
                concept: String(q?.concept || '').trim(),
                question: String(q?.question || `Question ${idx + 1}`).trim(),
                options,
                correctIndex,
                explanation: String(q?.explanation || 'Voir le théorème associé du cours.').trim(),
            };
        })
        .filter((q) => q.question.length > 0);

    return {
        title: String(parsed?.title || 'Quiz d’auto-évaluation').trim(),
        questions,
    };
}

function quizToMarkdown(quiz, answers, submitted, topicTitle) {
    if (!quiz) return '';
    const lines = [`# ${quiz.title || topicTitle}`, ''];
    if (submitted) {
        const correct = quiz.questions.filter((q, i) => answers[i] === q.correctIndex).length;
        const pct = Math.round((correct / quiz.questions.length) * 100);
        lines.push(`**Score obtenu :** ${correct} / ${quiz.questions.length} (${pct}%)`, '');
    }
    quiz.questions.forEach((q, idx) => {
        lines.push(`### Question ${idx + 1}`, q.question, '');
        q.options.forEach((opt, optIdx) => {
            const mark = optIdx === q.correctIndex ? ' ✓' : '';
            lines.push(`- **${OPTION_LETTERS[optIdx]}.** ${opt}${mark}`);
        });
        lines.push('', `> **Justification :** ${q.explanation}`, '');
    });
    return lines.join('\n');
}

export default function AdminSLQuizMode({ onBack, initialContext }) {
    const initCtx = useMemo(() => resolveSelfLearningContext(initialContext), [initialContext]);

    const [cycle, setCycle] = useState(initCtx.cycleKey);
    const [moduleId, setModuleId] = useState(initCtx.moduleId);
    const [topic, setTopic] = useState(initCtx.isCustomTopic ? (SL_CURRICULA[initCtx.cycleKey]?.modules?.find((m) => m.id === initCtx.moduleId)?.topics?.[0] || '') : initCtx.topic);
    const [customTopic, setCustomTopic] = useState(initCtx.isCustomTopic ? initCtx.topic : '');
    const [difficulty, setDifficulty] = useState('intermediate');
    const [questionCount, setQuestionCount] = useState(5);

    const [quiz, setQuiz] = useState(null);
    const [answers, setAnswers] = useState({});
    const [submitted, setSubmitted] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const savedNoteIdRef = useRef(null);

    useEffect(() => {
        if (!initialContext) return;
        const resolved = resolveSelfLearningContext(initialContext);
        setCycle(resolved.cycleKey);
        setModuleId(resolved.moduleId);
        if (resolved.isCustomTopic) {
            setCustomTopic(resolved.topic);
        } else {
            setCustomTopic('');
            setTopic(resolved.topic);
        }
    }, [initialContext]);

    const currentCurriculum = SL_CURRICULA[cycle] || SL_CURRICULA.S1;
    const currentModule = useMemo(
        () => currentCurriculum.modules.find((m) => m.id === moduleId) || currentCurriculum.modules[0],
        [currentCurriculum, moduleId]
    );
    const effectiveTopic = customTopic.trim() || topic || currentModule?.topics[0] || '';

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

    const handleGenerateQuiz = async () => {
        if (!effectiveTopic) {
            setError('Veuillez choisir ou saisir un thème mathématique.');
            return;
        }
        setLoading(true);
        setError('');
        setSaved(false);
        savedNoteIdRef.current = null;
        setQuiz(null);
        setAnswers({});
        setSubmitted(false);

        const diffMeta = DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];
        const systemPrompt = `Tu es un Professeur Agrégé de Mathématiques au Maroc (Licence MA / CRMEF / Agrégation).
Conçois un QCM d'auto-évaluation académique de haut niveau au format JSON STRICT uniquement (aucun texte hors JSON).

Schéma JSON exact :
{
  "title": "Titre académique concis du QCM",
  "questions": [
    {
      "concept": "Nom court du théorème / critère testé (ex: Convergence uniforme, Théorème de Lagrange...)",
      "question": "Énoncé mathématique complet et sans ambiguïté en français avec LaTeX $...$ ou $$...$$",
      "options": ["Choix A", "Choix B", "Choix C", "Choix D"],
      "correctIndex": 0,
      "explanation": "Justification rigoureuse de la bonne réponse ET explication brève de l'erreur cachée dans les principaux distracteurs."
    }
  ]
}

Critères de qualité obligatoires :
- Chaque commande LaTeX doit être échappée avec doubles antislashes valides en JSON (ex: \\\\mathbb{R}, \\\\frac{a}{b}, \\\\forall, \\\\sum). N'imbrique jamais $ dans \\\\text{}.
- Les 3 distracteurs doivent être mathématiquement crédibles (oubli d'une hypothèse de continuité/compacité, erreur de signe ou d'ordre de dérivée, réciproque fausse, confusion simple/uniforme).
- Varie les positions de \`correctIndex\` (0, 1, 2, 3) de manière équilibrée.`;

        const userPrompt = `Cycle : ${currentCurriculum.label} (${currentCurriculum.track})
Module : ${currentModule.name}
Chapitre ciblé : ${effectiveTopic}
Difficulté : ${diffMeta.label} — ${diffMeta.desc}
Nombre exact de questions : ${questionCount}

Produis le JSON du QCM maintenant.`;

        try {
            const raw = await callSelfLearningAI({
                systemPrompt,
                userPrompt,
                temperature: 0.3,
                maxOutputTokens: 4096,
                responseMimeType: 'application/json',
            });
            const parsed = parseQuizPayload(raw);
            setQuiz(parsed);
            // Auto-save quiz into saved files library immediately
            setSaving(true);
            saveSelfLearningNote({
                type: 'quiz',
                cycle,
                module: currentModule.name,
                topic: effectiveTopic,
                title: parsed.title || `QCM — ${effectiveTopic}`,
                content: quizToMarkdown(parsed, {}, false, effectiveTopic),
                difficulty,
            })
                .then((rec) => {
                    if (rec?.id) savedNoteIdRef.current = rec.id;
                    setSaved(true);
                })
                .catch(() => {})
                .finally(() => setSaving(false));
        } catch (err) {
            setError(err.message || 'Erreur lors de la génération du QCM.');
        } finally {
            setLoading(false);
        }
    };

    const handleSelectOption = (qIdx, optIdx) => {
        if (submitted) return;
        setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
    };

    const answeredCount = Object.keys(answers).length;
    const totalQuestions = quiz?.questions?.length || 0;
    const correctCount = useMemo(() => {
        if (!quiz || !submitted) return 0;
        return quiz.questions.filter((q, idx) => answers[idx] === q.correctIndex).length;
    }, [quiz, answers, submitted]);
    const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

    const handleSubmitQuiz = async () => {
        if (!quiz || quiz.questions.length === 0) return;
        setSubmitted(true);
        const correct = quiz.questions.filter((q, idx) => answers[idx] === q.correctIndex).length;
        const pct = Math.round((correct / quiz.questions.length) * 100);
        const topicKey = makeTopicKey(cycle, currentModule.name, effectiveTopic);
        try {
            await updateTopicMastery(topicKey, {
                status: pct >= 75 ? 'mastered' : 'in_progress',
                quizScore: pct,
            });
            if (savedNoteIdRef.current) {
                await updateSelfLearningNote(savedNoteIdRef.current, {
                    content: quizToMarkdown(quiz, answers, true, effectiveTopic),
                    scorePct: pct,
                });
            }
        } catch {
            // Non-blocking mastery update
        }
    };

    const handleResetAttempt = () => {
        setAnswers({});
        setSubmitted(false);
    };

    const handleSave = async () => {
        if (!quiz) return;
        setSaving(true);
        try {
            const markdown = quizToMarkdown(quiz, answers, submitted, effectiveTopic);
            if (savedNoteIdRef.current) {
                await updateSelfLearningNote(savedNoteIdRef.current, {
                    title: quiz.title || `QCM — ${effectiveTopic}`,
                    content: markdown,
                    scorePct: submitted ? scorePct : null,
                });
            } else {
                const rec = await saveSelfLearningNote({
                    type: 'quiz',
                    cycle,
                    module: currentModule.name,
                    topic: effectiveTopic,
                    title: quiz.title || `QCM — ${effectiveTopic}`,
                    content: markdown,
                    difficulty,
                    scorePct: submitted ? scorePct : null,
                });
                if (rec?.id) savedNoteIdRef.current = rec.id;
            }
            setSaved(true);
        } catch (err) {
            setError(err.message || 'Impossible de sauvegarder ce QCM.');
        } finally {
            setSaving(false);
        }
    };

    const handleExportPdf = () => {
        if (!quiz) return;
        const questionsHtml = quiz.questions
            .map((q, idx) => {
                const optionsHtml = q.options
                    .map((opt, optIdx) => {
                        const isCorrectOpt = optIdx === q.correctIndex;
                        const isWrongPick = submitted && answers[idx] === optIdx && !isCorrectOpt;
                        const extraClass = isCorrectOpt
                            ? ' sl-qcm-opt-correct'
                            : (isWrongPick ? ' sl-qcm-opt-wrong' : '');
                        return `<div class="sl-qcm-opt${extraClass}">
                            <span class="sl-qcm-letter">${OPTION_LETTERS[optIdx]}</span>
                            <div class="sl-qcm-opt-text">${renderToHtmlString(opt)}</div>
                        </div>`;
                    })
                    .join('');
                const conceptBadge = q.concept
                    ? `<span class="sl-ex-num-tag">${q.concept}</span>`
                    : '';
                return `<section class="sl-ex-card sl-qcm-card">
                    <div class="sl-ex-head">
                        <span>Question ${idx + 1}</span>
                        ${conceptBadge}
                    </div>
                    <div class="sl-ex-body">
                        <div class="sl-qcm-question">${renderToHtmlString(q.question)}</div>
                        <div class="sl-qcm-grid">${optionsHtml}</div>
                    </div>
                    <div class="sl-ex-sol sl-toggle-sol">
                        <strong>Réponse exacte : (${OPTION_LETTERS[q.correctIndex]})</strong> — ${renderToHtmlString(q.explanation)}
                    </div>
                </section>`;
            })
            .join('');

        openSelfLearningPrintWindow({
            docTypeLabel: 'QCM AUTO-ÉVALUATION',
            title: quiz.title || effectiveTopic,
            moduleName: currentModule.name,
            cycleLabel: currentCurriculum.label,
            subtitle: submitted
                ? `Score obtenu : ${correctCount}/${totalQuestions} (${scorePct}%) • Niveau : ${difficulty}`
                : `${totalQuestions} questions • Niveau : ${difficulty}`,
            bodyHtml: questionsHtml,
            accentColor: '#4F46E5',
            hasToggleableSolutions: true,
            initialShowSolutions: true,
            solutionToggleLabels: ['Avec Corrigé', 'Version Vierge'],
        });
    };

    return (
        <div style={{ padding: '24px', maxWidth: '1080px', margin: '0 auto', color: 'var(--text-main)' }}>
            {/* Top Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px', flexWrap: 'wrap', gap: '12px' }}>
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
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 14px', borderRadius: '99px', background: 'rgba(99, 102, 241, 0.12)', color: '#6366F1', fontSize: '13px', fontWeight: 700 }}>
                    <Target size={15} /> Quiz QCM Auto-Test & Validation
                </div>
            </div>

            {/* Config Panel */}
            <div style={{
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                borderRadius: '18px', padding: '22px', marginBottom: '22px',
                boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
            }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
                    {Object.entries(SL_CURRICULA).map(([key, cur]) => (
                        <button
                            key={key}
                            onClick={() => handleCycleChange(key)}
                            style={{
                                padding: '7px 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                                border: cycle === key ? '1px solid #6366F1' : '1px solid var(--border)',
                                background: cycle === key ? '#6366F1' : 'var(--bg-glass)',
                                color: cycle === key ? '#FFFFFF' : 'var(--text-main)',
                            }}
                        >
                            {cur.shortLabel || key}
                        </button>
                    ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '16px' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Module ({currentCurriculum.track})
                        </label>
                        <select
                            value={moduleId}
                            onChange={(e) => handleModuleChange(e.target.value)}
                            style={{
                                width: '100%', padding: '10px 12px', borderRadius: '10px',
                                background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                color: 'var(--text-main)', fontSize: '13.5px',
                            }}
                        >
                            {currentCurriculum.modules.map((m) => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Chapitre / Thème du programme
                        </label>
                        <select
                            value={topic}
                            onChange={(e) => setTopic(e.target.value)}
                            style={{
                                width: '100%', padding: '10px 12px', borderRadius: '10px',
                                background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                color: 'var(--text-main)', fontSize: '13.5px',
                            }}
                        >
                            {(currentModule?.topics || []).map((t) => (
                                <option key={t} value={t}>{t}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Sujet personnalisé (optionnel)
                        </label>
                        <input
                            type="text"
                            value={customTopic}
                            onChange={(e) => setCustomTopic(e.target.value)}
                            placeholder="Ex: Théorème de Cauchy-Lipschitz..."
                            style={{
                                width: '100%', padding: '10px 12px', borderRadius: '10px',
                                background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                color: 'var(--text-main)', fontSize: '13.5px',
                            }}
                        />
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        {DIFFICULTIES.map((d) => (
                            <button
                                key={d.id}
                                onClick={() => setDifficulty(d.id)}
                                style={{
                                    padding: '7px 12px', borderRadius: '9px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
                                    border: difficulty === d.id ? '1px solid #6366F1' : '1px solid var(--border)',
                                    background: difficulty === d.id ? 'rgba(99, 102, 241, 0.14)' : 'var(--bg-glass)',
                                    color: difficulty === d.id ? '#6366F1' : 'var(--text-muted)',
                                }}
                                title={d.desc}
                            >
                                {d.label}
                            </button>
                        ))}
                        <select
                            value={questionCount}
                            onChange={(e) => setQuestionCount(Number(e.target.value))}
                            style={{
                                padding: '7px 12px', borderRadius: '9px', fontSize: '12.5px', fontWeight: 600,
                                background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)',
                            }}
                        >
                            <option value={5}>5 questions</option>
                            <option value={8}>8 questions</option>
                            <option value={10}>10 questions</option>
                        </select>
                    </div>

                    <button
                        onClick={handleGenerateQuiz}
                        disabled={loading}
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: '8px',
                            padding: '11px 20px', borderRadius: '12px', border: 'none',
                            background: 'linear-gradient(135deg, #6366F1, #4F46E5)',
                            color: '#FFFFFF', fontSize: '14px', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer',
                            opacity: loading ? 0.7 : 1,
                        }}
                    >
                        {loading ? <Loader2 size={17} className="animate-spin" /> : <Sparkles size={17} />}
                        {loading ? 'Génération du QCM...' : 'Lancer un QCM Auto-Test'}
                    </button>
                </div>

                {error && (
                    <div style={{ marginTop: '14px', padding: '12px 14px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.3)', color: '#EF4444', fontSize: '13.5px' }}>
                        {error}
                    </div>
                )}
            </div>

            {/* Active Quiz Area */}
            {quiz && (
                <div style={{
                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                    borderRadius: '18px', padding: '24px',
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', paddingBottom: '16px', marginBottom: '20px', borderBottom: '1px solid var(--border)' }}>
                        <div>
                            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800 }}>{quiz.title}</h2>
                            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
                                {currentModule.name} • {effectiveTopic} • {answeredCount}/{totalQuestions} répondues
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            {submitted && (
                                <button
                                    onClick={handleResetAttempt}
                                    style={{
                                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                                        padding: '8px 13px', borderRadius: '10px', cursor: 'pointer',
                                        background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', fontSize: '13px', fontWeight: 600,
                                    }}
                                >
                                    <RotateCcw size={14} /> Refaire
                                </button>
                            )}
                            <button
                                onClick={handleSave}
                                disabled={saving || saved}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                                    padding: '8px 14px', borderRadius: '10px', cursor: 'pointer',
                                    background: saved ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                                    border: saved ? '1px solid #10B981' : '1px solid var(--border)',
                                    color: saved ? '#10B981' : 'var(--text-main)', fontSize: '13px', fontWeight: 700,
                                }}
                            >
                                {saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />}
                                {saved ? 'Enregistré' : 'Sauvegarder'}
                            </button>
                            <button
                                onClick={handleExportPdf}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '6px',
                                    padding: '8px 14px', borderRadius: '10px', border: 'none', cursor: 'pointer',
                                    background: '#0F172A', color: '#FFFFFF', fontSize: '13px', fontWeight: 700,
                                }}
                            >
                                <FileDown size={14} /> PDF Pro
                            </button>
                        </div>
                    </div>

                    {/* Score Banner after submission */}
                    {submitted && (
                        <div style={{
                            marginBottom: '22px', padding: '16px 20px', borderRadius: '14px',
                            background: scorePct >= 75 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                            border: `1px solid ${scorePct >= 75 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <Award size={26} color={scorePct >= 75 ? '#10B981' : '#F59E0B'} />
                                <div>
                                    <div style={{ fontSize: '16px', fontWeight: 800 }}>
                                        Résultat : {correctCount} / {totalQuestions} ({scorePct}%)
                                    </div>
                                    <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                        {scorePct >= 75
                                            ? 'Thème marqué comme « Maîtrisé ✓ » dans votre feuille de route !'
                                            : 'Thème enregistré « En cours » — consultez les corrections ci-dessous.'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Question Cards */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                        {quiz.questions.map((q, qIdx) => {
                            const userChoice = answers[qIdx];
                            return (
                                <div
                                    key={q.id}
                                    style={{
                                        padding: '18px', borderRadius: '14px',
                                        background: 'var(--bg-glass)', border: '1px solid var(--border)',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '12px', fontWeight: 800, color: '#6366F1', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                                Question {qIdx + 1}
                                            </span>
                                            {q.concept && (
                                                <span style={{ padding: '2px 8px', borderRadius: '99px', fontSize: '11px', fontWeight: 700, background: 'rgba(99, 102, 241, 0.1)', color: '#6366F1' }}>
                                                    {q.concept}
                                                </span>
                                            )}
                                        </div>
                                        {submitted && (
                                            userChoice === q.correctIndex ? (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#10B981', fontSize: '12.5px', fontWeight: 700 }}>
                                                    <CheckCircle2 size={15} /> Correct
                                                </span>
                                            ) : (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#EF4444', fontSize: '12.5px', fontWeight: 700 }}>
                                                    <XCircle size={15} /> Incorrect ({OPTION_LETTERS[q.correctIndex]})
                                                </span>
                                            )
                                        )}
                                    </div>

                                    <div
                                        style={{ fontSize: '15px', lineHeight: 1.65, marginBottom: '14px' }}
                                        dangerouslySetInnerHTML={{ __html: renderToHtmlString(q.question) }}
                                    />

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
                                        {q.options.map((opt, optIdx) => {
                                            const isSelected = userChoice === optIdx;
                                            const isCorrect = submitted && optIdx === q.correctIndex;
                                            const isWrongSelected = submitted && isSelected && optIdx !== q.correctIndex;

                                            let borderColor = 'var(--border)';
                                            let bg = 'var(--bg-card)';
                                            if (isCorrect) {
                                                borderColor = '#10B981';
                                                bg = 'rgba(16, 185, 129, 0.12)';
                                            } else if (isWrongSelected) {
                                                borderColor = '#EF4444';
                                                bg = 'rgba(239, 68, 68, 0.12)';
                                            } else if (isSelected) {
                                                borderColor = '#6366F1';
                                                bg = 'rgba(99, 102, 241, 0.12)';
                                            }

                                            return (
                                                <button
                                                    key={optIdx}
                                                    onClick={() => handleSelectOption(qIdx, optIdx)}
                                                    disabled={submitted}
                                                    style={{
                                                        display: 'flex', alignItems: 'flex-start', gap: '10px', textAlign: 'left',
                                                        padding: '12px 14px', borderRadius: '11px',
                                                        border: `1.5px solid ${borderColor}`, background: bg,
                                                        color: 'var(--text-main)', cursor: submitted ? 'default' : 'pointer',
                                                        fontSize: '14px', lineHeight: 1.5,
                                                    }}
                                                >
                                                    <span style={{
                                                        width: '24px', height: '24px', borderRadius: '7px', flexShrink: 0,
                                                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                                        fontSize: '12px', fontWeight: 800,
                                                        background: isSelected || isCorrect ? borderColor : 'var(--bg-glass)',
                                                        color: isSelected || isCorrect ? '#FFFFFF' : 'var(--text-muted)',
                                                    }}>
                                                        {OPTION_LETTERS[optIdx]}
                                                    </span>
                                                    <span dangerouslySetInnerHTML={{ __html: renderToHtmlString(opt) }} />
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {submitted && (
                                        <div style={{
                                            marginTop: '14px', padding: '12px 14px', borderRadius: '10px',
                                            background: 'var(--bg-card)', borderLeft: '3px solid #6366F1',
                                            fontSize: '13.5px', lineHeight: 1.6,
                                        }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#6366F1', marginBottom: '4px' }}>
                                                <HelpCircle size={14} /> Explication détaillée
                                            </div>
                                            <div dangerouslySetInnerHTML={{ __html: renderToHtmlString(q.explanation) }} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {!submitted && (
                        <div style={{ marginTop: '22px', display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                                onClick={handleSubmitQuiz}
                                disabled={answeredCount === 0}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: '8px',
                                    padding: '12px 24px', borderRadius: '12px', border: 'none',
                                    background: answeredCount === 0 ? 'var(--border)' : 'linear-gradient(135deg, #10B981, #059669)',
                                    color: '#FFFFFF', fontSize: '14.5px', fontWeight: 800,
                                    cursor: answeredCount === 0 ? 'not-allowed' : 'pointer',
                                }}
                            >
                                <CheckCircle2 size={18} /> Valider mes réponses ({answeredCount}/{totalQuestions})
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
