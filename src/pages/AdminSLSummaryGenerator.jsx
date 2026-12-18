// src/pages/AdminSLSummaryGenerator.jsx
// Générateur de fiches de synthèse avancées — Auto-Formation du Professeur
// Référentiel multi-parcours + Tuteur IA d'approfondissement + PDF Pro KaTeX 0.19.1

import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft, BookOpenText, Sparkles, Save, Copy, Printer,
  CheckCircle2, AlertCircle, RefreshCw, Loader2, Send, Lightbulb
} from 'lucide-react';
import { renderToHtmlString } from '../utils/mathRenderer';
import { SL_CURRICULA, makeTopicKey, openSelfLearningPrintWindow } from '../utils/selfLearningData';
import { callSelfLearningAI, saveSelfLearningNote, updateTopicMastery } from '../services/selfLearningService';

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
  const [semester, setSemester] = useState(initialContext?.semester || 'S3');
  const [moduleId, setModuleId] = useState(initialContext?.moduleId || '');
  const [topic, setTopic] = useState(initialContext?.topic || '');
  const [useCustom, setUseCustom] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const [depth, setDepth] = useState('normal');
  const [includeTraps, setIncludeTraps] = useState(true);
  const [includeDidactics, setIncludeDidactics] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [generatedContent, setGeneratedContent] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [savingStatus, setSavingStatus] = useState(null);
  const [copyStatus, setCopyStatus] = useState(false);

  // Follow-up AI clarification on current summary
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [isDeepening, setIsDeepening] = useState(false);

  const currentSem = useMemo(() => SL_CURRICULA[semester] || SL_CURRICULA.S3, [semester]);

  useEffect(() => {
    if (initialContext?.semester) {
      setSemester(initialContext.semester);
      if (initialContext.moduleId) setModuleId(initialContext.moduleId);
      if (initialContext.topic) {
        setTopic(initialContext.topic);
        setUseCustom(false);
      }
    }
  }, [initialContext]);

  useEffect(() => {
    if (currentSem.modules.length > 0 && !currentSem.modules.some((m) => m.id === moduleId)) {
      setModuleId(currentSem.modules[0].id);
    }
  }, [currentSem, moduleId]);

  const currentModule = useMemo(
    () => currentSem.modules.find((m) => m.id === moduleId) || currentSem.modules[0],
    [currentSem, moduleId]
  );

  useEffect(() => {
    if (currentModule?.topics?.length && !currentModule.topics.includes(topic)) {
      setTopic(currentModule.topics[0]);
    }
  }, [currentModule, topic]);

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
      setGeneratedContent((prev) => `${prev}\n\n---\n\n${extractContent(answer)}`);
      if (!customAsk) setFollowUpPrompt('');
      setSavingStatus(null);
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
      await saveSelfLearningNote({
        type: 'summary',
        cycle: semester,
        module: moduleName,
        topic: resolvedTopic,
        content: generatedContent,
        language: 'fr',
        level: depth,
      });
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
    <div className="animate-fade-in" style={{ padding: '1.5rem', maxWidth: '1080px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.75rem' }}>
        <button
          onClick={onBack}
          style={{
            background: 'var(--bg-glass)', border: '1px solid var(--border)',
            borderRadius: '10px', padding: '8px', cursor: 'pointer', color: 'var(--text-main)', display: 'flex'
          }}
        >
          <ArrowLeft size={18} />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '12px',
            background: 'linear-gradient(135deg, #7C3AED, #A855F7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <BookOpenText size={20} color="white" />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-main)' }}>
              Synthèse &amp; Fiche de Cours Pro
            </h1>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Licence MA · Prépa / CRMEF · Perfectionnement Lycée BIOF
            </p>
          </div>
        </div>
      </div>

      <div className="sl-layout-grid" style={{ display: 'grid', gridTemplateColumns: '310px 1fr', gap: '1.5rem', alignItems: 'start' }}>
        {/* Formulaire */}
        <div className="card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
              🎓 Parcours / Semestre
            </label>
            <select value={semester} onChange={(e) => setSemester(e.target.value)} className="input" style={{ width: '100%' }}>
              {Object.entries(SL_CURRICULA).map(([key, val]) => (
                <option key={key} value={key}>{val.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
              📚 Module
            </label>
            <select value={moduleId} onChange={(e) => setModuleId(e.target.value)} className="input" style={{ width: '100%' }}>
              {currentSem.modules.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' }}>📌 Sujet</label>
              <button
                type="button"
                onClick={() => setUseCustom((v) => !v)}
                style={{ fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', background: 'none', border: 'none', color: 'var(--violet)', padding: 0 }}
              >
                {useCustom ? '← Liste officielle' : '+ Sujet personnalisé'}
              </button>
            </div>
            {useCustom ? (
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Ex : Théorème de convergence dominée…"
                className="input"
                style={{ width: '100%' }}
              />
            ) : (
              <select value={topic} onChange={(e) => setTopic(e.target.value)} className="input" style={{ width: '100%' }}>
                {currentModule?.topics?.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
              📊 Niveau de détail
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
                  fontSize: '0.8rem', fontWeight: 700, color: 'var(--violet)',
                  background: 'rgba(124,58,237,.1)', padding: '4px 11px', borderRadius: '20px',
                  border: '1px solid rgba(124,58,237,.22)'
                }}>
                  ✅ {resolvedTopic}
                </div>
                <div style={{ flex: 1 }} />
                <button onClick={handleCopy} className="btn-outline"
                  style={{ padding: '6px 11px', fontSize: '0.78rem', display: 'flex', gap: '0.35rem', alignItems: 'center', borderRadius: '8px' }}>
                  {copyStatus ? <CheckCircle2 size={14} style={{ color: '#10B981' }} /> : <Copy size={14} />}
                  {copyStatus ? 'Copié' : 'Copier'}
                </button>
                <button onClick={handlePrint} className="btn-outline"
                  style={{ padding: '6px 11px', fontSize: '0.78rem', display: 'flex', gap: '0.35rem', alignItems: 'center', borderRadius: '8px', borderColor: '#0284c7', color: '#0284c7' }}>
                  <Printer size={14} /> PDF Pro
                </button>
                <button onClick={handleSave} disabled={savingStatus === 'saving' || savingStatus === 'saved'}
                  className="btn-outline"
                  style={{
                    padding: '6px 11px', fontSize: '0.78rem', display: 'flex', gap: '0.35rem', alignItems: 'center',
                    borderRadius: '8px', borderColor: savingStatus === 'saved' ? '#10B981' : undefined,
                    color: savingStatus === 'saved' ? '#10B981' : undefined,
                  }}>
                  {savingStatus === 'saving' ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <Save size={14} />}
                  {savingStatus === 'saved' ? 'Sauvegardé ✓' : 'Sauvegarder'}
                </button>
                <button onClick={handleGenerate} className="btn-outline"
                  style={{ padding: '6px 10px', borderRadius: '8px', display: 'flex', alignItems: 'center' }}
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
