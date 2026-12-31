// src/components/brain/BrainFormationGoals.jsx
// Journal & Objectifs de Formation Continue du Professeur (Livres en cours, thèmes d'approfondissement, jalons).

import { useState } from 'react';
import { Target, Plus, Trash2, CheckSquare, Square, BookOpen, Sparkles } from 'lucide-react';

const PRESET_GOALS = [
  {
    title: 'Approfondissement Analyse — Gourdon / CPGE',
    sourceRef: 'Xavier Gourdon — Les Maths en tête (Analyse)',
    milestones: ['Suites récurrentes & théorèmes de Cesàro', 'Développements limités & équivalents fins', 'Intégrales à paramètres & convergence'],
  },
  {
    title: 'Didactique des Erreurs Fréquentes (2ème Bac)',
    sourceRef: 'Observations de classe & Examens Nationaux',
    milestones: ['Pièges des limites & formes indéterminées', 'Erreurs de signe sur ln(x) et exp(x)', 'Rédaction rigoureuse des récurrences'],
  },
  {
    title: 'Olympiades : Inégalités & Arithmétique',
    sourceRef: 'Recueil Olympiades Marocaines & OIM',
    milestones: ['Cauchy-Schwarz, AM-GM et réordonnement', 'Congruences avancées & Fermat/Euler', 'Problèmes de combinatoire & invariants'],
  },
];

export default function BrainFormationGoals({ goals = [], onCreateGoal, onUpdateGoal, onDeleteGoal, onQuickNoteForGoal }) {
  const [title, setTitle] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [creating, setCreating] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      const milestones = milestonesText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((text, i) => ({ id: `m_${Date.now()}_${i}`, text, done: false }));

      await onCreateGoal({
        kind: 'goal',
        title: title.trim(),
        sourceRef: sourceRef.trim(),
        content: sourceRef.trim(),
        milestones,
        progress: 0,
        status: 'in_progress',
      });
      setTitle('');
      setSourceRef('');
      setMilestonesText('');
    } finally {
      setCreating(false);
    }
  };

  const handleAddPreset = async (preset) => {
    const milestones = preset.milestones.map((text, i) => ({ id: `m_${Date.now()}_${i}`, text, done: false }));
    await onCreateGoal({
      kind: 'goal',
      title: preset.title,
      sourceRef: preset.sourceRef,
      content: preset.sourceRef,
      milestones,
      progress: 0,
      status: 'in_progress',
    });
  };

  const handleToggleMilestone = async (goal, mId) => {
    const nextMilestones = (goal.milestones || []).map((m) =>
      m.id === mId ? { ...m, done: !m.done } : m
    );
    const doneCount = nextMilestones.filter((m) => m.done).length;
    const progress = nextMilestones.length > 0 ? Math.round((doneCount / nextMilestones.length) * 100) : 0;
    await onUpdateGoal(goal.id, {
      milestones: nextMilestones,
      progress,
      status: progress === 100 ? 'published' : 'in_progress',
    });
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: '1.15rem', alignItems: 'start' }}>
      {/* Left: Create New Personal Formation Goal */}
      <form
        onSubmit={handleSubmit}
        className="glass-panel"
        style={{
          padding: '1.2rem',
          borderRadius: '18px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <Target size={18} style={{ color: 'var(--violet)' }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 850 }}>
              Nouveau Parcours de Formation
            </h3>
            <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Suivez un livre, un chantier didactique ou un thème mathématique
            </p>
          </div>
        </div>

        <div>
          <label style={{ fontSize: '0.75rem', fontWeight: 750, color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
            Objectif / Livre / Thème
          </label>
          <input
            type="text"
            className="input-control"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Maîtriser la Topologie des espaces métriques..."
            style={{ width: '100%', padding: '0.52rem 0.75rem', borderRadius: '10px', fontSize: '0.84rem' }}
          />
        </div>

        <div>
          <label style={{ fontSize: '0.75rem', fontWeight: 750, color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
            Référence / Ressource (optionnel)
          </label>
          <input
            type="text"
            className="input-control"
            value={sourceRef}
            onChange={(e) => setSourceRef(e.target.value)}
            placeholder="Ex: Livre, PDF, Chaîne, Formation AREF..."
            style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem' }}
          />
        </div>

        <div>
          <label style={{ fontSize: '0.75rem', fontWeight: 750, color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>
            Étapes / Chapitres (1 par ligne)
          </label>
          <textarea
            className="input-control"
            rows={4}
            value={milestonesText}
            onChange={(e) => setMilestonesText(e.target.value)}
            placeholder={'Chapitre 1 : Définitions clés\nChapitre 2 : Contre-exemples\nChapitre 3 : Synthèse & fiche classe'}
            style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }}
          />
        </div>

        <button
          type="submit"
          disabled={creating || !title.trim()}
          className="btn"
          style={{ padding: '0.6rem 1rem', borderRadius: '11px', fontSize: '0.82rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
        >
          <Plus size={15} />
          <span>{creating ? 'Ajout...' : 'Ajouter au Journal de Formation'}</span>
        </button>

        {/* Ready-made inspirations */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Sparkles size={13} style={{ color: '#f59e0b' }} />
            <span>Modèles rapides d’inspiration</span>
          </div>
          {PRESET_GOALS.map((p) => (
            <button
              key={p.title}
              type="button"
              onClick={() => handleAddPreset(p)}
              style={{
                textAlign: 'left',
                padding: '0.48rem 0.7rem',
                borderRadius: '9px',
                border: '1px dashed var(--border)',
                background: 'var(--bg-glass)',
                color: 'var(--text-main)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + {p.title}
            </button>
          ))}
        </div>
      </form>

      {/* Right: Active Learning Projects */}
      <div style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {goals.length === 0 ? (
          <div className="glass-panel" style={{ padding: '3rem 1.5rem', borderRadius: '18px', textAlign: 'center', color: 'var(--text-muted)' }}>
            <BookOpen size={42} style={{ margin: '0 auto 0.75rem', opacity: 0.35 }} />
            <div style={{ fontWeight: 800, fontSize: '0.96rem', color: 'var(--text-main)' }}>
              Votre Journal de Formation est prêt
            </div>
            <p style={{ fontSize: '0.82rem', maxWidth: '420px', margin: '0.4rem auto 0' }}>
              Créez un objectif personnel ou cliquez sur un modèle rapide à gauche pour suivre vos lectures et vos recherches pédagogiques.
            </p>
          </div>
        ) : (
          goals.map((goal) => {
            const pct = Number(goal.progress || 0);
            return (
              <div
                key={goal.id}
                className="glass-panel"
                style={{
                  padding: '1.15rem 1.25rem',
                  borderRadius: '16px',
                  border: pct === 100 ? '1px solid rgba(16,185,129,0.45)' : '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontWeight: 850, fontSize: '1rem', color: 'var(--text-main)' }}>
                      {goal.title}
                    </div>
                    {goal.sourceRef && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                        📚 {goal.sourceRef}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span
                      style={{
                        padding: '0.2rem 0.65rem',
                        borderRadius: '99px',
                        fontSize: '0.75rem',
                        fontWeight: 850,
                        background: pct === 100 ? 'rgba(16,185,129,0.14)' : 'rgba(99,102,241,0.12)',
                        color: pct === 100 ? '#059669' : 'var(--violet)',
                      }}
                    >
                      {pct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onQuickNoteForGoal?.(goal)}
                      className="btn-outline"
                      style={{ padding: '0.32rem 0.65rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 750 }}
                      title="Capturer une note liée à ce parcours"
                    >
                      + Note
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal?.(goal.id)}
                      style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '0.25rem' }}
                      title="Supprimer ce parcours"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div style={{ height: '7px', borderRadius: '99px', background: 'var(--surface-2)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: '99px',
                      background: pct === 100 ? 'linear-gradient(90deg, #10b981, #059669)' : 'linear-gradient(90deg, #6366f1, #0ea5e9)',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>

                {/* Milestones */}
                {Array.isArray(goal.milestones) && goal.milestones.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    {goal.milestones.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleToggleMilestone(goal, m.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          border: 'none',
                          background: 'transparent',
                          color: m.done ? 'var(--text-muted)' : 'var(--text-main)',
                          textDecoration: m.done ? 'line-through' : 'none',
                          fontSize: '0.83rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left',
                          padding: '0.2rem 0',
                        }}
                      >
                        {m.done ? (
                          <CheckSquare size={16} style={{ color: '#10b981', flexShrink: 0 }} />
                        ) : (
                          <Square size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                        )}
                        <span>{m.text}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
