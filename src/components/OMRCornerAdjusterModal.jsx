// src/components/OMRCornerAdjusterModal.jsx
// Interactive 4-Corner Manual Perspective Adjuster (Mouse + Touch Pointer Events)

import { useState, useRef } from 'react';
import { X, Crosshair, RotateCcw, CheckCircle2, Loader2 } from 'lucide-react';
import useIsMobile from '../hooks/useIsMobile';

const CORNER_LABELS = ['HG (Haut-Gauche)', 'HD (Haut-Droite)', 'BD (Bas-Droite)', 'BG (Bas-Gauche)'];
const CORNER_SHORT = ['HG', 'HD', 'BD', 'BG'];
const DEFAULT_CORNERS = [
  { x: 0.06, y: 0.04 },
  { x: 0.94, y: 0.04 },
  { x: 0.94, y: 0.96 },
  { x: 0.06, y: 0.96 },
];

export default function OMRCornerAdjusterModal({
  imagePreview,
  initialCorners,
  onApply,
  onClose,
  applying = false,
}) {
  const isMobile = useIsMobile(720);
  const [corners, setCorners] = useState(() =>
    Array.isArray(initialCorners) && initialCorners.length === 4
      ? initialCorners.map((p) => ({ x: p.x, y: p.y }))
      : DEFAULT_CORNERS
  );
  const [draggingIdx, setDraggingIdx] = useState(null);
  const stageRef = useRef(null);

  const updateCornerFromPointer = (clientX, clientY, idx) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.005, Math.min(0.995, (clientX - rect.left) / rect.width));
    const ny = Math.max(0.005, Math.min(0.995, (clientY - rect.top) / rect.height));
    setCorners((prev) => prev.map((pt, i) => (i === idx ? { x: nx, y: ny } : pt)));
  };

  const handlePointerDown = (e, idx) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDraggingIdx(idx);
  };

  const handlePointerMove = (e) => {
    if (draggingIdx === null) return;
    updateCornerFromPointer(e.clientX, e.clientY, draggingIdx);
  };

  const handlePointerUp = () => {
    setDraggingIdx(null);
  };

  const polyPoints = corners.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ajustement manuel des 4 coins"
      onClick={(e) => {
        if (e.target === e.currentTarget && !applying) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10090,
        background: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '680px',
          maxHeight: isMobile ? '94dvh' : '92vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.95rem 1.25rem',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: '10px',
                background: 'rgba(79, 70, 229, 0.12)',
                color: 'var(--violet)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Crosshair size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-main)' }}>
                Calibrage manuel des 4 repères noirs
              </h3>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Glissez chaque viseur exactement au centre des 4 carrés noirs aux coins de la feuille.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            style={{
              width: 34,
              height: 34,
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--bg-glass)',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Interactive Image Stage */}
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg-glass)',
          }}
        >
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              position: 'relative',
              display: 'inline-block',
              maxWidth: '100%',
              maxHeight: isMobile ? '58vh' : '62vh',
              userSelect: 'none',
              touchAction: 'none',
            }}
          >
            <img
              src={imagePreview}
              alt="Ajustement 4 coins"
              draggable={false}
              style={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: isMobile ? '58vh' : '62vh',
                borderRadius: '10px',
                border: '1px solid var(--border)',
              }}
            />

            {/* Live Perspective Polygon */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
            >
              <polygon
                points={polyPoints}
                fill="rgba(16, 185, 129, 0.14)"
                stroke="#10b981"
                strokeWidth="0.65"
                strokeLinejoin="round"
              />
            </svg>

            {/* 4 Draggable Crosshair Handles */}
            {corners.map((pt, idx) => {
              const active = draggingIdx === idx;
              return (
                <div
                  key={idx}
                  title={CORNER_LABELS[idx]}
                  onPointerDown={(e) => handlePointerDown(e, idx)}
                  style={{
                    position: 'absolute',
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    width: isMobile ? 46 : 34,
                    height: isMobile ? 46 : 34,
                    borderRadius: '50%',
                    border: `2.5px solid ${active ? '#4f46e5' : '#10b981'}`,
                    background: active ? 'rgba(79, 70, 229, 0.28)' : 'rgba(16, 185, 129, 0.2)',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
                    cursor: 'grab',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    touchAction: 'none',
                  }}
                >
                  <div
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: active ? '#4f46e5' : '#10b981',
                      border: '1.5px solid #fff',
                    }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      top: -16,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      fontSize: '0.6rem',
                      fontWeight: 800,
                      padding: '1px 5px',
                      borderRadius: 99,
                      background: active ? '#4f46e5' : 'rgba(15, 23, 42, 0.85)',
                      color: '#fff',
                      pointerEvents: 'none',
                    }}
                  >
                    {CORNER_SHORT[idx]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: isMobile
              ? '0.8rem 1rem calc(0.95rem + env(safe-area-inset-bottom, 0px))'
              : '0.85rem 1.25rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-surface, var(--bg-card))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <button
            type="button"
            onClick={() => setCorners(DEFAULT_CORNERS)}
            disabled={applying}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              minHeight: isMobile ? 42 : 36,
              padding: isMobile ? '0.5rem 0.85rem' : '0.54rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--bg-glass)',
              color: 'var(--text-main)',
              fontSize: '0.79rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <RotateCcw size={13} />
            <span>{isMobile ? 'Réinit.' : 'Réinitialiser'}</span>
          </button>

          <button
            type="button"
            disabled={applying}
            onClick={() => onApply(corners)}
            style={{
              flex: isMobile ? 1 : 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              minHeight: isMobile ? 42 : 36,
              padding: isMobile ? '0.55rem 0.9rem' : '0.58rem 1.2rem',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #059669 0%, #0f766e 100%)',
              color: '#fff',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: applying ? 'wait' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {applying ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
            <span>{applying ? 'Recalcul…' : isMobile ? 'Appliquer & Recalculer' : 'Appliquer & Recalculer la grille'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
