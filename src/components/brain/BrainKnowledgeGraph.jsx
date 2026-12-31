// src/components/brain/BrainKnowledgeGraph.jsx
// Carte mentale / Graphe de Connaissances interactif (style Obsidian) + Flashback de révision espacée (style Readwise).

import { useMemo, useState } from 'react';
import { Sparkles, CheckCircle2, Hash, Network, ArrowUpRight } from 'lucide-react';
import { BRAIN_CARD_KINDS, getKindMeta, pickDailyFlashbacks } from '../../services/teacherBrainService';
import { renderWithMath } from '../../utils/mathRenderer';

export default function BrainKnowledgeGraph({ cards = [], onSelectCard, onMarkReviewed, onFilterTag }) {
  const [hoveredId, setHoveredId] = useState(null);

  const noteCards = useMemo(
    () => (cards || []).filter((c) => c.kind !== 'goal' && c.status !== 'archived'),
    [cards]
  );

  const flashbacks = useMemo(() => pickDailyFlashbacks(noteCards, 3), [noteCards]);

  // Build deterministic radial-cluster SVG graph connecting cards, #tags & [[wikilinks]]
  const graph = useMemo(() => {
    const W = 720;
    const H = 430;
    const cx = W / 2;
    const cy = H / 2;

    const displayedCards = noteCards.slice(0, 32);
    const tagCounts = new Map();
    displayedCards.forEach((c) => {
      (c.tags || []).forEach((t) => {
        const key = t.toLowerCase();
        tagCounts.set(key, { label: t, count: (tagCounts.get(key)?.count || 0) + 1 });
      });
    });

    // Keep top tags that appear on >= 1 card (prioritize shared hub tags)
    const hubTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 12);

    const nodes = [];
    const nodeMap = new Map();

    // Inner ring: tag hubs
    const tagRadius = hubTags.length > 0 ? Math.min(110, 62 + hubTags.length * 4) : 0;
    hubTags.forEach(([key, info], idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, hubTags.length) - Math.PI / 2;
      const node = {
        id: `tag:${key}`,
        nodeType: 'tag',
        label: `#${info.label}`,
        rawTag: info.label,
        count: info.count,
        x: cx + Math.cos(angle) * tagRadius,
        y: cy + Math.sin(angle) * tagRadius,
        r: Math.min(17, 10 + info.count * 2),
        color: '#6366f1',
      };
      nodes.push(node);
      nodeMap.set(node.id, node);
    });

    // Outer ring: note cards grouped by kind for clean visual clustering
    const kindOrder = new Map(BRAIN_CARD_KINDS.map((k, i) => [k.id, i]));
    const sortedCards = [...displayedCards].sort(
      (a, b) => (kindOrder.get(a.kind) ?? 9) - (kindOrder.get(b.kind) ?? 9)
    );
    const cardRadiusX = 275;
    const cardRadiusY = 170;

    sortedCards.forEach((c, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, sortedCards.length) - Math.PI / 2;
      const jitter = (idx % 2 === 0 ? 1 : 0.88);
      const meta = getKindMeta(c.kind);
      const node = {
        id: c.id,
        nodeType: 'card',
        card: c,
        label: (c.title || 'Note').slice(0, 26),
        icon: meta.icon,
        x: cx + Math.cos(angle) * cardRadiusX * jitter,
        y: cy + Math.sin(angle) * cardRadiusY * jitter,
        r: c.isPinned ? 14 : 11,
        color: meta.color,
      };
      nodes.push(node);
      nodeMap.set(node.id, node);
    });

    const edges = [];
    const edgeKeys = new Set();
    const addEdge = (a, b, kind = 'tag') => {
      if (!nodeMap.has(a) || !nodeMap.has(b) || a === b) return;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (edgeKeys.has(k)) return;
      edgeKeys.add(k);
      edges.push({ from: a, to: b, kind });
    };

    // Card -> Tag edges
    sortedCards.forEach((c) => {
      (c.tags || []).forEach((t) => addEdge(c.id, `tag:${t.toLowerCase()}`, 'tag'));
      // Card -> Card explicit [[wikilinks]]
      (c.links || []).forEach((linkTitle) => {
        const needle = linkTitle.toLowerCase();
        const target = sortedCards.find(
          (other) => other.id !== c.id && String(other.title || '').toLowerCase().includes(needle)
        );
        if (target) addEdge(c.id, target.id, 'wiki');
      });
    });

    // Card -> Card shared lessonId edges
    for (let i = 0; i < sortedCards.length; i++) {
      for (let j = i + 1; j < sortedCards.length; j++) {
        if (sortedCards[i].lessonId && sortedCards[i].lessonId === sortedCards[j].lessonId) {
          addEdge(sortedCards[i].id, sortedCards[j].id, 'lesson');
        }
      }
    }

    return { W, H, nodes, nodeMap, edges };
  }, [noteCards]);

  const activeNeighbors = useMemo(() => {
    if (!hoveredId) return null;
    const set = new Set([hoveredId]);
    graph.edges.forEach((e) => {
      if (e.from === hoveredId) set.add(e.to);
      if (e.to === hoveredId) set.add(e.from);
    });
    return set;
  }, [hoveredId, graph.edges]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.15rem', alignItems: 'start' }}>
      {/* Left / Main: Interactive SVG Knowledge Graph */}
      <div
        className="glass-panel"
        style={{
          gridColumn: 'span 2',
          padding: '1.15rem',
          borderRadius: '18px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Network size={18} style={{ color: 'var(--violet)' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 850, color: 'var(--text-main)' }}>
                Graphe de Connaissances (Style Obsidian)
              </h3>
              <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Survolez un nœud pour éclairer ses connexions (<code style={{ fontSize: '0.72rem' }}>#tags</code> &amp; <code style={{ fontSize: '0.72rem' }}>[[liens]]</code>) · Cliquez pour ouvrir
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {BRAIN_CARD_KINDS.map((k) => (
              <span
                key={k.id}
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 750,
                  padding: '0.16rem 0.5rem',
                  borderRadius: '99px',
                  background: k.bg,
                  color: k.color,
                  border: `1px solid ${k.border}`,
                }}
              >
                {k.icon} {k.short}
              </span>
            ))}
          </div>
        </div>

        {noteCards.length === 0 ? (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Ajoutez vos premières cartes avec des <strong>#tags</strong> (ex: <code>#Analyse</code>, <code>#Erreurs</code>) ou des liens <code>[[Titre]]</code> pour voir votre graphe personnel prendre vie !
          </div>
        ) : (
          <div
            style={{
              width: '100%',
              borderRadius: '14px',
              background: 'radial-gradient(circle at 50% 50%, rgba(99,102,241,0.08), rgba(15,23,42,0.03) 75%)',
              border: '1px solid var(--border)',
              overflow: 'hidden',
            }}
          >
            <svg viewBox={`0 0 ${graph.W} ${graph.H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              {/* Edges */}
              {graph.edges.map((e, i) => {
                const n1 = graph.nodeMap.get(e.from);
                const n2 = graph.nodeMap.get(e.to);
                if (!n1 || !n2) return null;
                const isLit = !activeNeighbors || (activeNeighbors.has(e.from) && activeNeighbors.has(e.to));
                const stroke =
                  e.kind === 'wiki' ? '#10b981' : e.kind === 'lesson' ? '#f59e0b' : '#94a3b8';
                return (
                  <line
                    key={i}
                    x1={n1.x}
                    y1={n1.y}
                    x2={n2.x}
                    y2={n2.y}
                    stroke={stroke}
                    strokeWidth={e.kind === 'wiki' ? 2 : 1.2}
                    strokeDasharray={e.kind === 'lesson' ? '4 3' : undefined}
                    opacity={isLit ? 0.65 : 0.12}
                  />
                );
              })}

              {/* Nodes */}
              {graph.nodes.map((n) => {
                const isDim = activeNeighbors && !activeNeighbors.has(n.id);
                const isHover = hoveredId === n.id;
                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                    opacity={isDim ? 0.2 : 1}
                    onMouseEnter={() => setHoveredId(n.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => {
                      if (n.nodeType === 'card' && n.card) onSelectCard?.(n.card);
                      else if (n.nodeType === 'tag') onFilterTag?.(n.rawTag);
                    }}
                  >
                    {n.nodeType === 'tag' ? (
                      <rect
                        x={-n.r}
                        y={-n.r}
                        width={n.r * 2}
                        height={n.r * 2}
                        rx={5}
                        transform="rotate(45)"
                        fill={isHover ? '#4f46e5' : 'rgba(99, 102, 241, 0.2)'}
                        stroke="#6366f1"
                        strokeWidth={isHover ? 2.5 : 1.5}
                      />
                    ) : (
                      <circle
                        r={isHover ? n.r + 3 : n.r}
                        fill={n.color}
                        fillOpacity={isHover ? 1 : 0.85}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                    )}
                    <text
                      y={n.r + 13}
                      textAnchor="middle"
                      fontSize={n.nodeType === 'tag' ? '10.5' : '9.5'}
                      fontWeight={n.nodeType === 'tag' || isHover ? '800' : '650'}
                      fill="currentColor"
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      {n.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Right / Secondary: Daily Readwise Flashback Review */}
      <div
        className="glass-panel"
        style={{
          padding: '1.15rem',
          borderRadius: '18px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Sparkles size={17} style={{ color: '#f59e0b' }} />
          <div>
            <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 850, color: 'var(--text-main)' }}>
              Flashback du Jour (Readwise)
            </h3>
            <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              3 idées à revisiter aujourd’hui pour qu’aucune intuition ne s’efface
            </p>
          </div>
        </div>

        {flashbacks.length === 0 ? (
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '1.25rem 0' }}>
            Vos cartes à réviser apparaîtront ici automatiquement.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {flashbacks.map((card) => {
              const meta = getKindMeta(card.kind);
              const isAr = /[\u0600-\u06FF]/.test(`${card.title || ''} ${card.content || ''}`);
              return (
                <div
                  key={card.id}
                  dir={isAr ? 'rtl' : 'ltr'}
                  style={{
                    padding: '0.85rem',
                    borderRadius: '13px',
                    background: 'var(--bg-glass)',
                    border: `1px solid ${meta.border}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: meta.color }}>
                      {meta.icon} {meta.label}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      {Number(card.reviewCount || 0)} révision{Number(card.reviewCount || 0) > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.86rem', color: 'var(--text-main)' }}>
                    {card.title || 'Note sans titre'}
                  </div>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.55,
                      maxHeight: '84px',
                      overflow: 'hidden',
                    }}
                  >
                    {renderWithMath((card.content || '').slice(0, 180))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginTop: '0.2rem' }}>
                    <button
                      type="button"
                      onClick={() => onSelectCard?.(card)}
                      className="btn-outline"
                      style={{ padding: '0.3rem 0.6rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <span>Ouvrir</span>
                      <ArrowUpRight size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkReviewed?.(card)}
                      style={{
                        border: '1px solid rgba(16,185,129,0.35)',
                        background: 'rgba(16,185,129,0.12)',
                        color: '#059669',
                        padding: '0.3rem 0.65rem',
                        borderRadius: '8px',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                      }}
                    >
                      <CheckCircle2 size={13} />
                      <span>Révisée</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quick Tag Cloud */}
        {graph.nodes.some((n) => n.nodeType === 'tag') && (
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
            <div style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <Hash size={13} />
              <span>Thèmes les plus connectés</span>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {graph.nodes
                .filter((n) => n.nodeType === 'tag')
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onFilterTag?.(t.rawTag)}
                    style={{
                      border: '1px solid var(--border)',
                      background: 'var(--surface-2)',
                      color: 'var(--violet)',
                      borderRadius: '99px',
                      padding: '0.2rem 0.6rem',
                      fontSize: '0.72rem',
                      fontWeight: 750,
                      cursor: 'pointer',
                    }}
                  >
                    {t.label} ({t.count})
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
