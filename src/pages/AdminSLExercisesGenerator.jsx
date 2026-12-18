// src/pages/AdminSLExercisesGenerator.jsx
// Générateur de séries TD & Problèmes — Indices progressifs + Corrigés détaillés + PDF Pro (KaTeX 0.19.1)

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft, PenLine, Sparkles, Save, Copy, Printer,
  CheckCircle2, AlertCircle, RefreshCw, Eye, EyeOff,
  Flame, Compass, Sliders, Award, Loader2, Lightbulb, Check
} from 'lucide-react';
import { renderToHtmlString } from '../utils/mathRenderer';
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

const DIFFICULTIES = [
  { id: 'basic',    label: 'Basique',            icon: Compass, color: '#10B981', desc: 'Application directe des définitions' },
  { id: 'medium',   label: 'Intermédiaire',      icon: Sliders, color: '#3B82F6', desc: 'Analyse et combinaison de concepts' },
  { id: 'advanced', label: 'Avancé',             icon: Flame,   color: '#F59E0B', desc: 'Raisonnement approfondi & preuves' },
  { id: 'exam',     label: 'Examen / Concours',  icon: Award,   color: '#EC4899', desc: 'Sujet complet type examen / agrégation' },
];

const EX_TYPES = [
  { id: 'definitional', label: 'Définitionnel' },
  { id: 'proof',        label: 'Démonstration' },
  { id: 'applied',      label: 'Applicatif' },
  { id: 'numerical',    label: 'Calcul numérique' },
  { id: 'counterex',    label: 'Contre-exemples' },
  { id: 'mixed',        label: 'Mixte' },
];

export function extractExercises(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const exercises = [];
  const cleanRaw = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleanRaw.split(/(?=^##\s+(?:Exercice|Problème|TD|Question)\s*\d*)/im);

  blocks.forEach((block) => {
    const trimmed = block.trim();
    if (!trimmed || !trimmed.startsWith('##')) return;

    const titleMatch = trimmed.match(/^##\s+(?:Exercice|Problème|TD|Question)?\s*(\d*)\s*[:\-–]?\s*([^\n]+)?/i);
    const num = titleMatch?.[1] || `${exercises.length + 1}`;
    const restOfTitle = titleMatch?.[2]?.trim() || '';
    const title = restOfTitle ? `Exercice ${num} : ${restOfTitle}` : `Exercice ${num}`;

    const bodyWithoutTitle = trimmed.replace(/^##[^\n]*\n?/, '').trim();
    const solParts = bodyWithoutTitle.split(/^###\s*(?:Corrigé|Solution|Correction|Résolution)[^\n]*/im);
    const beforeSol = solParts[0]?.trim() || '';
    const solution = solParts[1]?.trim() || '';

    const hintParts = beforeSol.split(/^###\s*(?:Indication|Indice|Piste)[^\n]*/im);
    const statement = hintParts[0]?.trim() || '';
    const hint = hintParts[1]?.trim() || '';

    if (statement || hint || solution) {
      exercises.push({
        id: `ex-${exercises.length + 1}`,
        title,
        statement,
        hint,
        solution,
      });
    }
  });

  if (exercises.length > 0) return exercises;
  return [{ id: 'ex-1', title: 'Exercices générés', statement: raw.trim(), hint: '', solution: '' }];
}

export default function AdminSLExercisesGenerator({ onBack, initialContext = null }) {
  const initCtx = useMemo(() => resolveSelfLearningContext(initialContext), [initialContext]);

  const [semester, setSemester] = useState(initCtx.cycleKey);
  const [moduleId, setModuleId] = useState(initCtx.moduleId);
  const [topic, setTopic] = useState(initCtx.isCustomTopic ? '' : initCtx.topic);
  const [useCustom, setUseCustom] = useState(initCtx.isCustomTopic);
  const [customTopic, setCustomTopic] = useState(initCtx.isCustomTopic ? initCtx.topic : '');
  const [count, setCount] = useState(3);
  const [difficulty, setDifficulty] = useState('medium');
  const [exTypes, setExTypes] = useState(['mixed']);
  const [withHints, setWithHints] = useState(true);
  const [withSol, setWithSol] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [sheet, setSheet] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [savingStatus, setSavingStatus] = useState(null);
  const [copyStatus, setCopyStatus] = useState(false);
  const [expandedHints, setExpandedHints] = useState({});
  const [expandedSols, setExpandedSols] = useState({});
  const savedNoteIdRef = useRef(null);

  const currentSem = useMemo(() => SL_CURRICULA[semester] || SL_CURRICULA.S1, [semester]);

  useEffect(() => {
    if (!initialContext) return;
    const resolved = resolveSelfLearningContext(initialContext);
    setSemester(resolved.cycleKey);
    setModuleId(resolved.moduleId);
    if (resolved.isCustomTopic) {
      setUseCustom(true);
      setCustomTopic(resolved.topic);
    } else {
      setUseCustom(false);
      setCustomTopic('');
      setTopic(resolved.topic);
    }
  }, [initialContext]);

  const currentModule = useMemo(
    () => currentSem.modules.find((m) => m.id === moduleId) || currentSem.modules[0],
    [currentSem, moduleId]
  );

  const handleSemesterChange = (nextCycle) => {
    setSemester(nextCycle);
    const firstMod = SL_CURRICULA[nextCycle]?.modules?.[0];
    if (firstMod) {
      setModuleId(firstMod.id);
      setTopic(firstMod.topics?.[0] || '');
      setUseCustom(false);
    }
  };

  const handleModuleChange = (nextModId) => {
    setModuleId(nextModId);
    const mod = currentSem.modules.find((m) => m.id === nextModId);
    if (mod) {
      setTopic(mod.topics?.[0] || '');
      setUseCustom(false);
    }
  };

  const resolvedTopic = useCustom ? customTopic.trim() : topic;
  const moduleName = currentModule?.name || '';
  const diffObj = DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];

  const toggleExType = (id) => {
    setExTypes((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((t) => t !== id) : prev) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    if (!resolvedTopic.trim()) {
      setErrorMsg('Veuillez sélectionner ou saisir un sujet.');
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);
    setSheet(null);
    setSavingStatus(null);
    savedNoteIdRef.current = null;
    setExpandedHints({});
    setExpandedSols({});

    try {
      setProgressMsg('Élaboration de la série d’exercices…');
      const typesList = exTypes.map((t) => EX_TYPES.find((e) => e.id === t)?.label).join(', ');
      const hintInstruction = withHints
        ? '- Juste après l’énoncé, ajoute obligatoirement la section `### Indication` (1 à 2 phrases ciblées nommant le théorème, changement de variable ou astuce décisive, sans dévoiler le résultat).'
        : '';
      const solInstruction = withSol
        ? `- Ajoute ensuite la section \`### Corrigé\` avant l’exercice suivant :
     * Réponds question par question (\`1.\`, \`2. a)\`...) en vérifiant EXPLICITEMENT toutes les hypothèses de chaque théorème utilisé avant de l’appliquer.
     * Aligne les calculs longs via \`$$\\begin{aligned} ... \\end{aligned}$$\` et mets chaque résultat final en valeur via \`\\boxed{...}\` ou \`> **Conclusion :** ...\`.`
        : '- Ne fournis PAS de corrigé.';

      const systemPrompt = `Tu es Professeur Agrégé de Mathématiques au Maroc, concepteur de feuilles de TD universitaires et de sujets de concours (Licence MA, CRMEF, Agrégation).
Ton objectif : concevoir une série d’exercices mathématiquement irréprochables, progressifs et sans erreur de calcul ni d’énoncé.

RÈGLES DE STRUCTURE IMPÉRATIVES :
1. Zéro texte introductif ni commentaire final. Commence IMMEDIATEMENT par \`## Exercice 1 : [Titre court et précis]\`.
2. Génère EXACTEMENT ${count} exercice(s) distincts et complémentaires (évite les doublons répétitifs).
3. Chaque exercice doit comporter un cadre clair (hypothèses complètes et domaine de définition explicite) et des questions progressives bien numérotées (\`1.\`, \`2. a)\`, \`2. b)\`...).
4. ${hintInstruction}
5. ${solInstruction}

RÈGLES TYPOGRAPHIQUES & LaTeX STRICTES :
- Inline : \`$...$\` | Display : \`$$...$$\` sur ses propres lignes.
- Ensembles : \`\\mathbb{R}\`, \`\\mathbb{N}\`, \`\\mathbb{Z}\`, \`\\mathbb{C}\`, \`\\mathbb{K}\`.
- Zéro \`$\` imbriqué dans \`\\text{...}\` ; écris \`\\frac{a}{b}\`, \`\\sqrt{x}\`, \`\\lim\`, \`\\sum\` avec un seul antislash.`;

      const userPrompt = `Conçois une série de ${count} exercice(s) de niveau [${diffObj.label} : ${diffObj.desc}]
- Module : ${moduleName} (${currentSem.label})
- Chapitre ciblé : ${resolvedTopic}
- Orientation pédagogique : ${typesList}`;

      const rawText = await callSelfLearningAI({
        systemPrompt,
        userPrompt,
        temperature: 0.4,
        maxOutputTokens: 8192,
      });

      const exercises = extractExercises(rawText);
      setSheet({ exercises, raw: rawText, topic: resolvedTopic, module: moduleName, semester });

      updateTopicMastery(makeTopicKey(semester, moduleName, resolvedTopic), {
        status: 'in_progress',
        lastStudiedType: 'exercises',
      }).catch(() => {});

      // Auto-save generated TD series to saved files library immediately
      setSavingStatus('saving');
      saveSelfLearningNote({
        type: 'exercises',
        cycle: semester,
        module: moduleName,
        topic: resolvedTopic,
        title: `Série TD (${exercises.length} exos) — ${resolvedTopic}`,
        content: rawText,
        language: 'fr',
        level: difficulty,
      })
        .then((saved) => {
          if (saved?.id) savedNoteIdRef.current = saved.id;
          setSavingStatus('saved');
        })
        .catch(() => setSavingStatus(null));
    } catch (e) {
      setErrorMsg(e?.message || 'Erreur lors de la génération.');
    } finally {
      setIsGenerating(false);
      setProgressMsg('');
    }
  };

  const handleSave = async () => {
    if (!sheet) return;
    setSavingStatus('saving');
    try {
      if (savedNoteIdRef.current) {
        await updateSelfLearningNote(savedNoteIdRef.current, {
          content: sheet.raw,
          title: `Série TD (${sheet.exercises?.length || count} exos) — ${resolvedTopic}`,
        });
      } else {
        const saved = await saveSelfLearningNote({
          type: 'exercises',
          cycle: semester,
          module: moduleName,
          topic: resolvedTopic,
          title: `Série TD (${sheet.exercises?.length || count} exos) — ${resolvedTopic}`,
          content: sheet.raw,
          language: 'fr',
          level: difficulty,
        });
        if (saved?.id) savedNoteIdRef.current = saved.id;
      }
      setSavingStatus('saved');
    } catch (e) {
      setSavingStatus(null);
      setErrorMsg('Erreur de sauvegarde : ' + (e?.message || 'Inconnue'));
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(sheet?.raw || '').then(() => {
      setCopyStatus(true);
      setTimeout(() => setCopyStatus(false), 2000);
    });
  };

  const handlePrint = (avecCorrige = true) => {
    const exercises = sheet?.exercises || [];
    const hasHints = exercises.some((ex) => Boolean(ex.hint));
    const hasSols = exercises.some((ex) => Boolean(ex.solution));

    const cardsHtml = exercises
      .map((ex, idx) => {
        const stmtHtml = renderToHtmlString(ex.statement || '');
        const hintHtml = ex.hint
          ? `<div class="sl-ex-hint sl-toggle-hint"><strong>Indication :</strong> ${renderToHtmlString(ex.hint)}</div>`
          : '';
        const solHtml = ex.solution
          ? `<div class="sl-ex-sol sl-toggle-sol"><strong>Corrigé détaillé :</strong>${renderToHtmlString(ex.solution)}</div>`
          : '';
        return `
          <section class="sl-ex-card">
            <div class="sl-ex-head">
              <span>${ex.title}</span>
              <span class="sl-ex-num-tag">Ex. ${idx + 1} · ${diffObj.label}</span>
            </div>
            <div class="sl-ex-body">${stmtHtml}</div>
            ${hintHtml}
            ${solHtml}
          </section>
        `;
      })
      .join('');

    openSelfLearningPrintWindow({
      docTypeLabel: avecCorrige ? 'SÉRIE TD + CORRIGÉ • AUTO-FORMATION' : 'SÉRIE D’EXERCICES • ÉNONCÉS',
      title: resolvedTopic,
      moduleName,
      cycleLabel: currentSem.label,
      subtitle: `${exercises.length} exercice(s) · Niveau ${diffObj.label}`,
      bodyHtml: cardsHtml,
      accentColor: '#059669',
      hasToggleableSolutions: hasSols,
      initialShowSolutions: avecCorrige && hasSols,
      hasToggleableHints: hasHints,
      initialShowHints: !avecCorrige && hasHints,
    });
  };

  const toggleHint = (id) => setExpandedHints((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleSol = (id) => setExpandedSols((prev) => ({ ...prev, [id]: !prev[id] }));
  const allOpen = sheet?.exercises?.length > 0 && sheet.exercises.every((ex) => expandedSols[ex.id]);
  const toggleAll = () => {
    if (!sheet?.exercises) return;
    const next = {};
    if (!allOpen) sheet.exercises.forEach((ex) => { next[ex.id] = true; });
    setExpandedSols(next);
  };

  return (
    <div className="animate-fade-in" style={{ padding: '24px', maxWidth: '1120px', margin: '0 auto', color: 'var(--text-main)' }}>
      {/* Unified Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '22px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '40px', height: '40px', borderRadius: '12px',
              background: 'linear-gradient(135deg, #059669, #10B981)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <PenLine size={19} color="white" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: 'var(--text-main)' }}>
                Séries TD, Problèmes &amp; Indices
              </h1>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-muted)' }}>
                {semester} · {moduleName}
              </p>
            </div>
          </div>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '6px 14px', borderRadius: '99px', background: 'rgba(16, 185, 129, 0.12)', color: '#10B981', fontSize: '12.5px', fontWeight: 700 }}>
          <PenLine size={14} /> Entraînement &amp; Corrigés Pro
        </div>
      </div>

      <div className="sl-layout-grid" style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '20px', alignItems: 'start' }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '18px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Parcours / Semestre</label>
            <select value={semester} onChange={(e) => handleSemesterChange(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
              {Object.entries(SL_CURRICULA).map(([key, val]) => (
                <option key={key} value={key}>{val.shortLabel || key} — {val.track}</option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Module</label>
            <select value={moduleId} onChange={(e) => handleModuleChange(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
              {currentSem.modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>Chapitre / Sujet</label>
              <button
                type="button"
                onClick={() => setUseCustom((v) => !v)}
                style={{ fontSize: '12px', fontWeight: 700, cursor: 'pointer', background: 'none', border: 'none', color: '#059669', padding: 0 }}
              >
                {useCustom ? 'Liste officielle' : '+ Sujet libre'}
              </button>
            </div>
            {useCustom
              ? <input type="text" value={customTopic} onChange={(e) => setCustomTopic(e.target.value)} placeholder="Ex : Méthode de Newton-Raphson…" className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px' }} />
              : <select value={topic} onChange={(e) => setTopic(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
                  {currentModule?.topics?.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>}
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
              Nombre d&apos;exercices : <span style={{ color: '#059669', fontWeight: 900 }}>{count}</span>
            </label>
            <input type="range" min={1} max={8} value={count} onChange={(e) => setCount(+e.target.value)} style={{ width: '100%', accentColor: '#059669' }} />
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Difficulté</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {DIFFICULTIES.map((d) => {
                const Icon = d.icon;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDifficulty(d.id)}
                    style={{
                      padding: '7px 10px', borderRadius: '9px', cursor: 'pointer', textAlign: 'left',
                      border: '1px solid', transition: 'all .18s',
                      borderColor: difficulty === d.id ? d.color : 'var(--border)',
                      background: difficulty === d.id ? `${d.color}14` : 'var(--bg-glass)',
                      display: 'flex', alignItems: 'center', gap: '0.5rem',
                    }}
                  >
                    <Icon size={14} style={{ color: d.color, flexShrink: 0 }} />
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: difficulty === d.id ? d.color : 'var(--text-main)' }}>
                      {d.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>Orientation</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {EX_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleExType(t.id)}
                  style={{
                    padding: '4px 10px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: 700,
                    cursor: 'pointer', border: '1px solid var(--border)',
                    background: exTypes.includes(t.id) ? '#059669' : 'var(--bg-glass)',
                    color: exTypes.includes(t.id) ? '#fff' : 'var(--text-muted)',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.7rem 0.8rem', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input type="checkbox" checked={withHints} onChange={(e) => setWithHints(e.target.checked)} style={{ accentColor: '#d97706' }} />
              Inclure des indices (pistes)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input type="checkbox" checked={withSol} onChange={(e) => setWithSol(e.target.checked)} style={{ accentColor: '#059669' }} />
              Inclure le corrigé détaillé
            </label>
          </div>

          {errorMsg && (
            <div style={{
              background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.25)',
              borderRadius: '10px', padding: '0.7rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start'
            }}>
              <AlertCircle size={14} style={{ color: '#EF4444', flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.8rem', color: '#EF4444' }}>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !resolvedTopic.trim()}
            className="btn"
            style={{
              width: '100%', padding: '11px', fontWeight: 800, fontSize: '0.92rem',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
              background: 'linear-gradient(135deg, #059669, #10B981)', border: 'none', color: '#fff',
              opacity: (isGenerating || !resolvedTopic.trim()) ? 0.6 : 1,
            }}
          >
            {isGenerating
              ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />{progressMsg || 'Génération…'}</>
              : <><Sparkles size={16} />Générer la série</>}
          </button>
        </div>

        {/* Résultats */}
        <div>
          {!sheet && !isGenerating && (
            <div style={{
              border: '2px dashed var(--border)', borderRadius: '16px', padding: '3.5rem 2rem',
              textAlign: 'center', color: 'var(--text-muted)'
            }}>
              <PenLine size={42} style={{ marginBottom: '1rem', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>La série d&apos;exercices apparaîtra ici</div>
              <div style={{ fontSize: '0.82rem', marginTop: '0.4rem' }}>
                Utilisez les indices pour chercher avant de consulter les corrigés détaillés.
              </div>
            </div>
          )}

          {isGenerating && (
            <div className="card" style={{ padding: '3.5rem 2rem', textAlign: 'center' }}>
              <Loader2 size={36} style={{ animation: 'spin 1s linear infinite', marginBottom: '1rem', color: '#059669' }} />
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#059669' }}>{progressMsg}</div>
            </div>
          )}

          {sheet && (
            <div className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.1rem', flexWrap: 'wrap' }}>
                <div style={{
                  fontSize: '12.5px', fontWeight: 700, color: '#059669',
                  background: 'rgba(16, 185, 129, 0.12)', padding: '5px 12px', borderRadius: '99px',
                  border: '1px solid rgba(16, 185, 129, 0.25)'
                }}>
                  {sheet.exercises?.length} exercice(s) — {resolvedTopic}
                </div>
                <div style={{ flex: 1 }} />
                {withSol && (
                  <button onClick={toggleAll}
                    style={{ padding: '7px 12px', fontSize: '12.5px', fontWeight: 600, display: 'inline-flex', gap: '6px', alignItems: 'center', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', cursor: 'pointer' }}>
                    {allOpen ? <EyeOff size={14} /> : <Eye size={14} />}
                    {allOpen ? 'Masquer corrigés' : 'Tout corriger'}
                  </button>
                )}
                <button onClick={handleCopy}
                  style={{ padding: '7px 12px', fontSize: '12.5px', fontWeight: 600, display: 'inline-flex', gap: '6px', alignItems: 'center', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', cursor: 'pointer' }}>
                  {copyStatus ? <CheckCircle2 size={14} style={{ color: '#10B981' }} /> : <Copy size={14} />}
                  {copyStatus ? 'Copié' : 'Copier'}
                </button>
                <button onClick={() => handlePrint(false)}
                  style={{ padding: '7px 12px', fontSize: '12.5px', fontWeight: 600, display: 'inline-flex', gap: '6px', alignItems: 'center', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', cursor: 'pointer' }}>
                  <Printer size={14} /> Sujet
                </button>
                <button onClick={() => handlePrint(true)}
                  style={{ padding: '7px 13px', fontSize: '12.5px', fontWeight: 700, display: 'inline-flex', gap: '6px', alignItems: 'center', borderRadius: '9px', background: '#0F172A', border: 'none', color: '#FFFFFF', cursor: 'pointer' }}>
                  <Printer size={14} /> PDF Pro
                </button>
                <button onClick={handleSave} disabled={savingStatus === 'saving'}
                  style={{
                    padding: '7px 13px', fontSize: '12.5px', fontWeight: 700, display: 'inline-flex', gap: '6px', alignItems: 'center',
                    borderRadius: '9px', cursor: 'pointer',
                    background: savingStatus === 'saved' ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                    border: savingStatus === 'saved' ? '1px solid #10B981' : '1px solid var(--border)',
                    color: savingStatus === 'saved' ? '#10B981' : 'var(--text-main)',
                  }}>
                  {savingStatus === 'saving' ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : savingStatus === 'saved' ? <Check size={14} /> : <Save size={14} />}
                  {savingStatus === 'saved' ? 'Enregistré ✓' : 'Sauvegarder'}
                </button>
                <button onClick={handleGenerate}
                  style={{ padding: '7px 10px', borderRadius: '9px', display: 'inline-flex', alignItems: 'center', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', cursor: 'pointer' }}
                  title="Régénérer">
                  <RefreshCw size={14} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem', maxHeight: '68vh', overflowY: 'auto' }}>
                {(sheet.exercises || []).map((ex, idx) => {
                  const hintOpen = !!expandedHints[ex.id];
                  const solOpen = !!expandedSols[ex.id];
                  const hasHint = !!ex.hint?.trim();
                  const hasSol = !!ex.solution?.trim();
                  return (
                    <div key={ex.id} style={{ border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden', background: 'var(--bg-glass)' }}>
                      <div style={{
                        padding: '0.75rem 1rem', background: 'var(--bg-card)',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap'
                      }}>
                        <span style={{ fontWeight: 800, fontSize: '0.9rem', color: '#059669' }}>
                          {ex.title || `Exercice ${idx + 1}`}
                        </span>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          {hasHint && (
                            <button
                              type="button"
                              onClick={() => toggleHint(ex.id)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700,
                                background: hintOpen ? 'rgba(245,158,11,0.14)' : 'var(--bg-glass)',
                                color: '#d97706', border: '1px solid rgba(245,158,11,0.35)',
                                borderRadius: '8px', padding: '4px 10px', cursor: 'pointer',
                              }}
                            >
                              <Lightbulb size={12} /> {hintOpen ? 'Masquer indice' : 'Indice'}
                            </button>
                          )}
                          {withSol && hasSol && (
                            <button
                              type="button"
                              onClick={() => toggleSol(ex.id)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700,
                                background: solOpen ? 'rgba(124,58,237,.12)' : 'var(--bg-glass)',
                                color: solOpen ? 'var(--violet)' : 'var(--text-muted)',
                                border: '1px solid var(--border)', borderRadius: '8px',
                                padding: '4px 10px', cursor: 'pointer',
                              }}
                            >
                              {solOpen ? <EyeOff size={12} /> : <Eye size={12} />}
                              {solOpen ? 'Masquer corrigé' : 'Voir corrigé'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="math-content"
                        style={{ padding: '1rem', fontSize: '0.89rem', lineHeight: 1.85 }}
                        dangerouslySetInnerHTML={{ __html: renderToHtmlString(ex.statement || '') }}
                      />

                      {hasHint && hintOpen && (
                        <div style={{ borderTop: '1px dashed rgba(245,158,11,0.4)', padding: '0.8rem 1rem', background: 'rgba(245,158,11,0.06)' }}>
                          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#d97706', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Lightbulb size={13} /> Indication de recherche
                          </div>
                          <div className="math-content" style={{ fontSize: '0.85rem', lineHeight: 1.75 }}
                            dangerouslySetInnerHTML={{ __html: renderToHtmlString(ex.hint) }}
                          />
                        </div>
                      )}

                      {withSol && hasSol && solOpen && (
                        <div style={{ borderTop: '1px solid var(--border)', padding: '1rem', background: 'rgba(124,58,237,.04)' }}>
                          <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--violet)', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <CheckCircle2 size={13} /> Corrigé détaillé
                          </div>
                          <div className="math-content"
                            style={{ fontSize: '0.86rem', lineHeight: 1.85 }}
                            dangerouslySetInnerHTML={{ __html: renderToHtmlString(ex.solution) }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @media (max-width: 820px) { .sl-layout-grid { grid-template-columns: 1fr !important; } }
      `}</style>
    </div>
  );
}
