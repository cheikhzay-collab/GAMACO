// src/pages/AdminSLSummaryGenerator.jsx
// Générateur de fiches de synthèse avancées — Auto-Formation du Professeur
// Référentiel multi-parcours + Tuteur IA d'approfondissement + PDF Pro KaTeX 0.19.1

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft, BookOpenText, Sparkles, Save, Copy, Printer,
  CheckCircle2, AlertCircle, RefreshCw, Loader2, Send, Lightbulb, Check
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

const DEPTH_OPTIONS = [
  { id: 'brief',    label: 'Essentiel',        desc: 'Définitions clés et formules à retenir' },
  { id: 'normal',   label: 'Standard',         desc: 'Définitions + théorèmes + méthodes + exemples' },
  { id: 'detailed', label: 'Approfondi (Pro)', desc: 'Complet avec démonstrations et applications' },
];

function extractContent(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  const jsonBlock = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const str = jsonBlock ? jsonBlock[1] : raw;
  try {
    const obj = JSON.parse(str);
    if (obj.content) return obj.content;
    if (obj.summary) return obj.summary;
    if (obj.text) return obj.text;
  } catch (_) {}
  return raw;
}

export default function AdminSLSummaryGenerator({ onBack, initialContext = null }) {
  const initCtx = useMemo(() => resolveSelfLearningContext(initialContext), [initialContext]);

  const [semester, setSemester] = useState(initCtx.cycleKey);
  const [moduleId, setModuleId] = useState(initCtx.moduleId);
  const [topic, setTopic] = useState(initCtx.isCustomTopic ? '' : initCtx.topic);
  const [useCustom, setUseCustom] = useState(initCtx.isCustomTopic);
  const [customTopic, setCustomTopic] = useState(initCtx.isCustomTopic ? initCtx.topic : '');
  const [depth, setDepth] = useState('normal');
  const [includeTraps, setIncludeTraps] = useState(true);
  const [includeDidactics, setIncludeDidactics] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [generatedContent, setGeneratedContent] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [savingStatus, setSavingStatus] = useState(null);
  const [copyStatus, setCopyStatus] = useState(false);
  const savedNoteIdRef = useRef(null);

  // Follow-up AI clarification on current summary
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [isDeepening, setIsDeepening] = useState(false);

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
  const depthObj = DEPTH_OPTIONS.find((d) => d.id === depth) || DEPTH_OPTIONS[1];

  const handleGenerate = async () => {
    if (!resolvedTopic.trim()) {
      setErrorMsg('Veuillez sélectionner ou saisir un sujet.');
      return;
    }

    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedContent(null);
    setSavingStatus(null);
    savedNoteIdRef.current = null;

    try {
      setProgressMsg('Rédaction de la fiche universitaire…');

      const extraSections = [
        includeTraps
          ? '## 6. Pièges classiques, contre-exemples & erreurs à éviter\nPrésente 2 à 3 contre-exemples ciblés dans des encadrés `> **Piège classique :** ...` en expliquant exactement quelle hypothèse tombe en défaut.'
          : '',
        includeDidactics
          ? '## 7. Transposition didactique (Lycée BIOF & Supérieur)\nPrésente dans un encadré `> **Passerelle BIOF :** ...` comment introduire intuitivement cette notion en Terminale/1ère Bac puis la formaliser rigoureusement à l’université.'
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const systemPrompt = `Tu es Professeur Agrégé et Chercheur en Mathématiques au Maroc (Licence MA, CRMEF, Agrégation).
Ta mission : rédiger une fiche de synthèse universitaire de très haute tenue, niveau [${depthObj.label} : ${depthObj.desc}], portant sur "${resolvedTopic}" du module "${moduleName}" (${currentSem.label}).

STRUCTURE OBLIGATOIRE (Markdown structuré) :
## 1. Définitions et cadre formel
Formule les définitions exactes avec tous les quantificateurs requis. Mets les définitions centrales dans des blocs :
> **Définition :** ...

## 2. Théorèmes, propositions et propriétés majeures
Pour chaque résultat, énonce explicitement TOUTES les hypothèses avant la conclusion. Encadre les énoncés clés avec :
> **Théorème :** ...
${depth === 'detailed' ? '\nAjoute immédiatement après chaque théorème majeur une sous-section **Idée de la démonstration** rigoureuse.' : ''}

## 3. Méthodes opératoires & critères de choix
Synthétise les stratégies de résolution étape par étape. Utilise quand c’est pertinent un tableau comparatif Markdown (\`| Situation / Cas | Hypothèses à vérifier | Critère / Outil | Conclusion |\`) et des blocs :
> **Méthode :** ...

## 4. Exemples illustratifs entièrement rédigés
Propose 2 exemples progressifs (un direct, un plus fin) avec calculs détaillés et alignés.

## 5. Formulaire & essentiels à retenir
Liste claire et dense des formules, équivalents ou critères incontournables.

${extraSections}

RÈGLES TYPOGRAPHIQUES & LaTeX IMPÉRATIVES :
- Mathématiques inline : $...$ | Mathématiques centrées : $$...$$ sur des lignes dédiées.
- Pour les suites d’égalités ou systèmes, utilise \`\\begin{aligned} ... \\end{aligned}\` ou \`\\begin{cases} ... \\end{cases}\` à l’intérieur de \`$$...$$\`.
- Ensembles standard : \`\\mathbb{R}\`, \`\\mathbb{N}\`, \`\\mathbb{Z}\`, \`\\mathbb{Q}\`, \`\\mathbb{C}\`, \`\\mathbb{K}\`.
- N’imbrique JAMAIS \`$\` à l’intérieur de \`\\text{...}\` et n’utilise jamais de double antislash superflu (écris \`\\frac{a}{b}\`, \`\\sqrt{x}\`, \`\\lim_{n\\to+\\infty}\`).
- Zéro bavardage introductif ni phrase finale conversationnelle : produis directement le document Markdown académique.`;

      const userPrompt = `Rédige la fiche de synthèse (${depthObj.label}) sur le chapitre : "${resolvedTopic}" — Module "${moduleName}" (${currentSem.label}).`;

      const rawText = await callSelfLearningAI({
        systemPrompt,
        userPrompt,
        temperature: 0.3,
        maxOutputTokens: 8192,
      });

      const cleanMd = extractContent(rawText);
      setGeneratedContent(cleanMd);
      updateTopicMastery(makeTopicKey(semester, moduleName, resolvedTopic), {
        status: 'in_progress',
        lastStudiedType: 'summary',
      }).catch(() => {});

      // Auto-save into saved files library immediately
      setSavingStatus('saving');
      saveSelfLearningNote({
        type: 'summary',
        cycle: semester,
        module: moduleName,
        topic: resolvedTopic,
        title: `Résumé (${depthObj.label}) — ${resolvedTopic}`,
        content: cleanMd,
        language: 'fr',
        level: depth,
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

  const handleDeepen = async (customAsk = '') => {
    const q = (customAsk || followUpPrompt).trim();
    if (!q || !generatedContent || isDeepening) return;

    setIsDeepening(true);
    setErrorMsg(null);
    try {
      const answer = await callSelfLearningAI({
        systemPrompt:
          'Tu es Professeur Agrégé en Mathématiques. Rédige une extension rigoureuse en Markdown + LaTeX ($...$ / $$...$$), en utilisant si utile des encadrés (`> **Preuve :**`, `> **Remarque :**`, `> **Exemple :**`), sans jamais imbriquer de `$` dans `\\text{...}`.',
        userPrompt: `Contexte du cours ("${resolvedTopic}" — ${moduleName}) :\n${generatedContent.slice(0, 6000)}\n\n---\nDemande du professeur : ${q}\nRédige directement une section "## Approfondissement : ${q.slice(0, 70)}" structurée et immédiatement intégrable à la fiche.`,
        temperature: 0.3,
        maxOutputTokens: 4096,
      });
      const appended = `${generatedContent}\n\n---\n\n${extractContent(answer)}`;
      setGeneratedContent(appended);
      if (!customAsk) setFollowUpPrompt('');
      if (savedNoteIdRef.current) {
        updateSelfLearningNote(savedNoteIdRef.current, { content: appended })
          .then(() => setSavingStatus('saved'))
          .catch(() => setSavingStatus(null));
      } else {
        setSavingStatus(null);
      }
    } catch (e) {
      setErrorMsg(e?.message || "Impossible d'approfondir ce point.");
    } finally {
      setIsDeepening(false);
    }
  };

  const handleSave = async () => {
    if (!generatedContent) return;
    setSavingStatus('saving');
    try {
      if (savedNoteIdRef.current) {
        await updateSelfLearningNote(savedNoteIdRef.current, {
          content: generatedContent,
          title: `Résumé (${depthObj.label}) — ${resolvedTopic}`,
        });
      } else {
        const saved = await saveSelfLearningNote({
          type: 'summary',
          cycle: semester,
          module: moduleName,
          topic: resolvedTopic,
          title: `Résumé (${depthObj.label}) — ${resolvedTopic}`,
          content: generatedContent,
          language: 'fr',
          level: depth,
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
    navigator.clipboard.writeText(generatedContent || '').then(() => {
      setCopyStatus(true);
      setTimeout(() => setCopyStatus(false), 2000);
    });
  };

  const handlePrint = () => {
    openSelfLearningPrintWindow({
      docTypeLabel: 'FICHE DE SYNTHÈSE • AUTO-FORMATION',
      title: resolvedTopic,
      moduleName,
      cycleLabel: currentSem.label,
      subtitle: depthObj.label,
      bodyHtml: renderToHtmlString(generatedContent || ''),
      accentColor: '#6d28d9',
    });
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
              background: 'linear-gradient(135deg, #7C3AED, #A855F7)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>
              <BookOpenText size={19} color="white" />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: 'var(--text-main)' }}>
                Synthèse &amp; Fiche de Cours Pro
              </h1>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-muted)' }}>
                {semester} · {moduleName}
              </p>
            </div>
          </div>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '6px 14px', borderRadius: '99px', background: 'rgba(139, 92, 246, 0.12)', color: '#8B5CF6', fontSize: '12.5px', fontWeight: 700 }}>
          <BookOpenText size={14} /> Mode Synthèse Académique
        </div>
      </div>

      <div className="sl-layout-grid" style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Formulaire */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '18px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
              Parcours / Semestre
            </label>
            <select value={semester} onChange={(e) => handleSemesterChange(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
              {Object.entries(SL_CURRICULA).map(([key, val]) => (
                <option key={key} value={key}>{val.shortLabel || key} — {val.track}</option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
              Module
            </label>
            <select value={moduleId} onChange={(e) => handleModuleChange(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
              {currentSem.modules.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)' }}>Chapitre / Sujet</label>
              <button
                type="button"
                onClick={() => setUseCustom((v) => !v)}
                style={{ fontSize: '12px', fontWeight: 700, cursor: 'pointer', background: 'none', border: 'none', color: '#8B5CF6', padding: 0 }}
              >
                {useCustom ? 'Liste officielle' : '+ Sujet libre'}
              </button>
            </div>
            {useCustom ? (
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Ex : Théorème de convergence dominée…"
                className="input"
                style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px' }}
              />
            ) : (
              <select value={topic} onChange={(e) => setTopic(e.target.value)} className="input" style={{ width: '100%', padding: '9px 12px', borderRadius: '10px', fontSize: '13.5px', textOverflow: 'ellipsis' }}>
                {currentModule?.topics?.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
              Niveau de détail
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {DEPTH_OPTIONS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDepth(d.id)}
                  style={{
                    padding: '8px 11px', borderRadius: '10px', cursor: 'pointer',
                    textAlign: 'left', border: '1px solid', transition: 'all .18s',
                    borderColor: depth === d.id ? 'var(--violet)' : 'var(--border)',
                    background: depth === d.id ? 'rgba(124,58,237,.1)' : 'var(--bg-glass)',
                  }}
                >
                  <div style={{ fontSize: '0.83rem', fontWeight: 700, color: depth === d.id ? 'var(--violet)' : 'var(--text-main)' }}>
                    {d.label}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: '2px' }}>{d.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Options pédagogiques */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.7rem 0.8rem', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input type="checkbox" checked={includeTraps} onChange={(e) => setIncludeTraps(e.target.checked)} style={{ accentColor: '#7C3AED' }} />
              Inclure pièges &amp; contre-exemples
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input type="checkbox" checked={includeDidactics} onChange={(e) => setIncludeDidactics(e.target.checked)} style={{ accentColor: '#7C3AED' }} />
              Inclure notes didactiques BIOF
            </label>
          </div>

          {errorMsg && (
            <div style={{
              background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.25)',
              borderRadius: '10px', padding: '0.7rem 0.9rem', display: 'flex', gap: '0.5rem', alignItems: 'flex-start'
            }}>
              <AlertCircle size={14} style={{ color: '#EF4444', flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.8rem', color: '#EF4444' }}>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating || !resolvedTopic.trim()}
            className="btn btn-primary"
            style={{
              width: '100%', padding: '11px', fontWeight: 800, fontSize: '0.92rem',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
              opacity: (isGenerating || !resolvedTopic.trim()) ? 0.6 : 1,
            }}
          >
            {isGenerating
              ? <><Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />{progressMsg || 'Génération…'}</>
              : <><Sparkles size={16} />Générer la fiche</>}
          </button>
        </div>

        {/* Résultat */}
        <div>
          {!generatedContent && !isGenerating && (
            <div style={{
              border: '2px dashed var(--border)', borderRadius: '16px', padding: '3.5rem 2rem',
              textAlign: 'center', color: 'var(--text-muted)'
            }}>
              <BookOpenText size={42} style={{ marginBottom: '1rem', opacity: 0.3 }} />
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>Votre fiche de synthèse apparaîtra ici</div>
              <div style={{ fontSize: '0.82rem', marginTop: '0.4rem' }}>
                Choisissez un thème ou saisissez un sujet libre puis cliquez sur « Générer la fiche ».
              </div>
            </div>
          )}

          {isGenerating && (
            <div className="card" style={{ padding: '3.5rem 2rem', textAlign: 'center' }}>
              <Loader2 size={36} style={{ animation: 'spin 1s linear infinite', marginBottom: '1rem', color: 'var(--violet)' }} />
              <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--violet)' }}>{progressMsg}</div>
            </div>
          )}

          {generatedContent && (
            <div className="card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                  <div style={{
                    fontSize: '12.5px', fontWeight: 700, color: '#8B5CF6',
                    background: 'rgba(139, 92, 246, 0.12)', padding: '5px 12px', borderRadius: '99px',
                    border: '1px solid rgba(139, 92, 246, 0.25)'
                  }}>
                    {resolvedTopic}
                  </div>
                  <div style={{ flex: 1 }} />
                  <button onClick={handleCopy}
                    style={{ padding: '7px 12px', fontSize: '12.5px', fontWeight: 600, display: 'inline-flex', gap: '6px', alignItems: 'center', borderRadius: '9px', background: 'var(--bg-glass)', border: '1px solid var(--border)', color: 'var(--text-main)', cursor: 'pointer' }}>
                    {copyStatus ? <CheckCircle2 size={14} style={{ color: '#10B981' }} /> : <Copy size={14} />}
                    {copyStatus ? 'Copié' : 'Copier'}
                  </button>
                  <button onClick={handlePrint}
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

              <div
                className="math-content lesson-body"
                style={{ maxHeight: '60vh', overflowY: 'auto', fontSize: '0.92rem', lineHeight: 1.85, paddingRight: '0.25rem' }}
                dangerouslySetInnerHTML={{ __html: renderToHtmlString(generatedContent) }}
              />

              {/* Approfondissement interactif sur la fiche */}
              <div style={{ marginTop: '1.15rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 800, color: 'var(--violet)', marginBottom: '0.5rem' }}>
                  <Lightbulb size={14} /> Approfondir cette fiche avec l&apos;IA
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                  {[
                    'Démontre le théorème clé en détail',
                    'Donne un contre-exemple classique',
                    'Ajoute un exercice d’application corrigé',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={isDeepening}
                      onClick={() => handleDeepen(chip)}
                      style={{
                        fontSize: '0.72rem', fontWeight: 600, padding: '4px 10px', borderRadius: '999px',
                        border: '1px solid rgba(124,58,237,0.28)', background: 'rgba(124,58,237,0.06)',
                        color: 'var(--violet)', cursor: 'pointer'
                      }}
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="text"
                    value={followUpPrompt}
                    onChange={(e) => setFollowUpPrompt(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleDeepen(); }}
                    placeholder="Posez une question précise sur cette fiche…"
                    className="input"
                    style={{ flex: 1, fontSize: '0.84rem' }}
                  />
                  <button
                    type="button"
                    disabled={isDeepening || !followUpPrompt.trim()}
                    onClick={() => handleDeepen()}
                    className="btn"
                    style={{ padding: '0 14px', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
                  >
                    {isDeepening ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={14} />}
                    Ajouter
                  </button>
                </div>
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
