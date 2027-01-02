import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Upload, Camera, CheckCircle2, XCircle, AlertCircle,
  BrainCircuit, Zap, RotateCcw, Loader2, Check, TrendingUp, Printer, Home,
  Sparkles, Crosshair, Filter, AlertTriangle, ZoomIn, ZoomOut, ListChecks, FileImage, Scale,
  WifiOff, RefreshCw, CloudUpload
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  scanAnswerSheet,
  readQRCodeFromImage,
  verifyGridWithGeminiVision,
  OMR_GEOMETRY,
} from '../utils/OMRScanner';
import { detectExamOptionCount } from '../utils/generateAnswerSheet';
import {
  resolveExamScoring,
  getQuestionScoring,
  scoreQcmAnswers,
  formatScoringRule,
  hasPerQuestionScoringOverrides,
} from '../utils/qcmScoring';
import { getExamById } from '../services/examService';
import QcmScoringModal from '../components/QcmScoringModal';
import DiagnosticReport from '../components/DiagnosticReport';
import { renderWithMath } from '../utils/mathRenderer';
import SmartCameraScanner from '../components/SmartCameraScanner';
import OMRCornerAdjusterModal from '../components/OMRCornerAdjusterModal';
import OMRBatchSessionPanel from '../components/OMRBatchSessionPanel';
import { generateStudentReportHTML, openPrintWindow } from '../utils/generateExamPDF';
import { getAllClasses, recordStudentExamGrade } from '../services/classService';
import { getAllUsers } from '../services/userService';

const CHOICES = ['A', 'B', 'C', 'D', 'E'];

/* ── Math Helper ──────────────────────────────────────────────── */
function renderMathSnippet(text) {
  return renderWithMath(text);
}

/* ── Confidence Indicator ────────────────────────────────────────── */
function ConfidenceDot({ confidence, isMultiple, verifiedByAI }) {
  if (isMultiple) {
    return (
      <span
        title="Double coche détectée sur cette ligne"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.25rem',
          fontSize: '0.7rem',
          padding: '2px 7px',
          borderRadius: '999px',
          background: 'rgba(220, 38, 38, 0.12)',
          color: 'var(--danger)',
          fontWeight: 700,
        }}
      >
        <AlertTriangle size={11} />
        Double coche
      </span>
    );
  }
  const color = confidence >= 0.6 ? 'var(--emerald)' : confidence >= 0.35 ? 'var(--warning)' : 'var(--danger)';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', fontSize: '0.7rem', color, fontWeight: 700 }}>
      {verifiedByAI && (
        <span style={{ padding: '1px 5px', borderRadius: '5px', background: 'rgba(79,70,229,0.12)', color: 'var(--violet)', fontSize: '0.64rem', fontWeight: 700 }}>
          IA ✓
        </span>
      )}
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, display: 'inline-block' }} />
      {Math.round(confidence * 100)}%
    </span>
  );
}

/* ── Interactive Clickable & Pinch-Zoomable Dewarped A4 Verification Overlay ───────── */
function VerifySheetOverlay({ dewarpedDataUrl, scanned, canonicalW, canonicalH, onToggleBubble, choices = CHOICES, isMobile = false }) {
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const viewportRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isGesturing, setIsGesturing] = useState(false);
  const touchStateRef = useRef({ mode: null, startDist: 0, startZoom: 1, startX: 0, startY: 0, startPanX: 0, startPanY: 0, moved: false });

  const clampZoom = (z) => Math.max(1, Math.min(3, Number(z.toFixed(2))));

  const handleSetZoom = (nextZ) => {
    const z = clampZoom(nextZ);
    setZoom(z);
    if (z <= 1.02) setPan({ x: 0, y: 0 });
  };

  const redraw = useCallback(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !img.complete || img.naturalWidth === 0) return;

    canvas.width = img.clientWidth;
    canvas.height = img.clientHeight;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sx = canvas.width / (canonicalW || 1260);
    const sy = canvas.height / (canonicalH || 1782);
    const r = (3.3 / OMR_GEOMETRY.PAGE_W) * canvas.width;

    scanned.forEach((row) => {
      const coords = row.canonicalCoords || row.coords;
      if (!coords) return;

      // Subtle guide ring on active bubbles so teacher sees exact alignment
      choices.forEach((opt) => {
        const pt = coords[opt];
        if (!pt) return;
        const cx = pt.x * sx;
        const cy = pt.y * sy;
        const isSelected = row.answer === opt;
        const isMarkedExtra = row.isMultiple && Array.isArray(row.markedOptions) && row.markedOptions.includes(opt);

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);

        if (isSelected) {
          const col = row.isMultiple ? '#ef4444' : row.confidence < 0.55 ? '#f59e0b' : '#10b981';
          ctx.fillStyle = row.isMultiple ? 'rgba(239,68,68,0.28)' : row.confidence < 0.55 ? 'rgba(245,158,11,0.28)' : 'rgba(16,185,129,0.28)';
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1.8, canvas.width / 320);
          ctx.stroke();
        } else if (isMarkedExtra) {
          ctx.fillStyle = 'rgba(239,68,68,0.22)';
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = Math.max(1.4, canvas.width / 380);
          ctx.setLineDash([2, 2]);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = 'rgba(99, 102, 241, 0.25)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      });
    });
  }, [scanned, canonicalW, canonicalH, choices]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return undefined;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(img);
    return () => ro.disconnect();
  }, [redraw]);

  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      setIsGesturing(true);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchStateRef.current = {
        mode: 'pinch',
        startDist: Math.hypot(dx, dy) || 1,
        startZoom: zoom,
        startX: 0,
        startY: 0,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: true,
      };
    } else if (e.touches.length === 1 && zoom > 1.05) {
      setIsGesturing(true);
      touchStateRef.current = {
        mode: 'pan',
        startDist: 0,
        startZoom: zoom,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        moved: false,
      };
    } else {
      touchStateRef.current.mode = null;
      touchStateRef.current.moved = false;
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current.mode = null;
    setIsGesturing(false);
  };

  const handleTouchMove = (e) => {
    const ts = touchStateRef.current;
    if (ts.mode === 'pinch' && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const nextZ = clampZoom(ts.startZoom * (dist / ts.startDist));
      setZoom(nextZ);
      if (nextZ <= 1.02) setPan({ x: 0, y: 0 });
    } else if (ts.mode === 'pan' && e.touches.length === 1) {
      const dx = e.touches[0].clientX - ts.startX;
      const dy = e.touches[0].clientY - ts.startY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) ts.moved = true;
      const maxPan = 220 * (zoom - 1);
      setPan({
        x: Math.max(-maxPan, Math.min(maxPan, ts.startPanX + dx)),
        y: Math.max(-maxPan, Math.min(maxPan, ts.startPanY + dy)),
      });
    }
  };

  const handleCanvasClick = (e) => {
    if (touchStateRef.current.moved) {
      touchStateRef.current.moved = false;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    // getBoundingClientRect reflects the zoomed CSS transform; normalize back to unscaled canvas pixels!
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const sx = canvas.width / (canonicalW || 1260);
    const sy = canvas.height / (canonicalH || 1782);
    const hitR = Math.max(11, (4.5 / OMR_GEOMETRY.PAGE_W) * canvas.width);

    for (let idx = 0; idx < scanned.length; idx++) {
      const row = scanned[idx];
      const coords = row.canonicalCoords || row.coords;
      if (!coords) continue;
      for (const opt of choices) {
        const pt = coords[opt];
        if (!pt) continue;
        const dx = mx - pt.x * sx;
        const dy = my - pt.y * sy;
        if (dx * dx + dy * dy <= hitR * hitR) {
          onToggleBubble(idx, row.answer === opt ? null : opt);
          return;
        }
      }
    }
  };

  if (!dewarpedDataUrl) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          {isMobile ? 'Pincez pour zoomer · Touchez un cercle pour corriger' : 'Feuille redressée (A4) — Cliquez directement sur un cercle pour corriger :'}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 99, padding: '2px 4px' }}>
          <button
            type="button"
            onClick={() => handleSetZoom(zoom - 0.5)}
            disabled={zoom <= 1}
            aria-label="Dézoomer"
            style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: 'transparent', color: zoom <= 1 ? 'var(--text-subtle)' : 'var(--text-main)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: zoom <= 1 ? 'default' : 'pointer' }}
          >
            <ZoomOut size={13} />
          </button>
          {[1, 1.5, 2.2].map((lvl) => {
            const active = Math.abs(zoom - lvl) < 0.15;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => handleSetZoom(lvl)}
                style={{
                  padding: '0.18rem 0.48rem',
                  borderRadius: 99,
                  border: 'none',
                  background: active ? 'var(--violet)' : 'transparent',
                  color: active ? '#fff' : 'var(--text-muted)',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {lvl}x
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => handleSetZoom(zoom + 0.5)}
            disabled={zoom >= 3}
            aria-label="Zoomer"
            style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', background: 'transparent', color: zoom >= 3 ? 'var(--text-subtle)' : 'var(--text-main)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: zoom >= 3 ? 'default' : 'pointer' }}
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          position: 'relative',
          borderRadius: '14px',
          border: '1px solid var(--border)',
          overflow: 'hidden',
          background: 'var(--bg-glass)',
          display: 'flex',
          justifyContent: 'center',
          touchAction: zoom > 1.02 ? 'none' : 'pan-y',
        }}
      >
        <div
          style={{
            position: 'relative',
            display: 'inline-block',
            maxWidth: '100%',
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isGesturing ? 'none' : 'transform 0.18s ease-out',
          }}
        >
          <img
            ref={imgRef}
            src={dewarpedDataUrl}
            alt="Feuille redressée"
            onLoad={redraw}
            draggable={false}
            style={{ display: 'block', maxWidth: '100%', maxHeight: isMobile ? '62vh' : '540px', height: 'auto', userSelect: 'none' }}
          />
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }}
          />
        </div>
      </div>

      {/* Compact color legend */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.85rem', flexWrap: 'wrap', fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} /> Sûr</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} /> À vérifier</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} /> Double coche</span>
      </div>
    </div>
  );
}

/* ── Verification Row List ───────────────────────────────────────── */
function VerifyGrid({ scanned, questions, activeExam, schoolBranding, onChange, isMobile, filterMode = 'all', choices = CHOICES }) {
  const rowsToRender = scanned
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => {
      if (filterMode === 'flagged') return row.confidence < 0.55 || row.isMultiple;
      if (filterMode === 'empty') return row.answer === null;
      return true;
    });

  if (rowsToRender.length === 0) {
    return (
      <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--emerald)', background: 'var(--emerald-soft)', borderRadius: '14px', fontSize: '0.84rem', fontWeight: 600 }}>
        <CheckCircle2 size={24} style={{ display: 'block', margin: '0 auto 0.45rem' }} />
        {filterMode === 'empty'
          ? 'Aucune question laissée vide sur cette copie !'
          : 'Aucune question ambiguë ou double coche ! Toutes les réponses sont nettes.'}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: isMobile ? 'none' : 520, overflowY: isMobile ? 'visible' : 'auto', paddingRight: isMobile ? 0 : '4px' }}>
      {rowsToRender.map(({ row, idx }) => {
        const qObj = questions[idx];
        const qTextRaw = qObj?.question || `Question ${row.q}`;
        const qRule = getQuestionScoring(activeExam, qObj, schoolBranding);
        const isFlagged = row.confidence < 0.55 || row.isMultiple;
        return (
          <div
            key={row.q}
            className="verify-grid-row"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              padding: isMobile ? '0.62rem 0.78rem' : '0.7rem 0.92rem',
              background: row.isMultiple
                ? 'rgba(220, 38, 38, 0.05)'
                : isFlagged
                  ? 'rgba(245, 158, 11, 0.06)'
                  : 'var(--bg-glass)',
              borderRadius: '13px',
              border: `1.5px solid ${
                row.isMultiple
                  ? 'rgba(220, 38, 38, 0.3)'
                  : isFlagged
                    ? 'rgba(245, 158, 11, 0.3)'
                    : 'var(--border)'
              }`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', width: '100%' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>
                  Question {row.q}
                </span>
                <span
                  title="Barème appliqué à cette question"
                  style={{
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    padding: '1px 6px',
                    borderRadius: 99,
                    background: qRule.hasCustomPoints || qRule.hasCustomWrong ? 'var(--violet-soft)' : 'rgba(148,163,184,0.14)',
                    color: qRule.hasCustomPoints || qRule.hasCustomWrong ? 'var(--violet)' : 'var(--text-muted)',
                  }}
                >
                  +{qRule.correct}{qRule.wrong !== 0 ? ` / ${qRule.wrong}` : ''} pt{qRule.correct > 1 ? 's' : ''}
                </span>
              </div>
              <ConfidenceDot
                confidence={row.confidence}
                isMultiple={row.isMultiple}
                verifiedByAI={row.verifiedByAI}
              />
            </div>

            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', display: 'block', width: '100%' }}>
              {renderMathSnippet(qTextRaw)}
            </span>

            {row.isMultiple && Array.isArray(row.markedOptions) && row.markedOptions.length > 1 && (
              <div style={{ fontSize: '0.71rem', color: 'var(--danger)', fontWeight: 600 }}>
                Cases détectées : {row.markedOptions.join(' & ')} — Sélectionnez la réponse retenue ou « Vide ».
              </div>
            )}

            <div style={{ display: 'flex', gap: isMobile ? '0.4rem' : '0.32rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {choices.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange(idx, opt)}
                  style={{
                    width: isMobile ? 38 : 32,
                    height: isMobile ? 38 : 32,
                    borderRadius: '50%',
                    fontWeight: 700,
                    fontSize: isMobile ? '0.9rem' : '0.82rem',
                    cursor: 'pointer',
                    background: row.answer === opt ? 'var(--violet)' : 'var(--bg-card)',
                    color: row.answer === opt ? '#fff' : 'var(--text-muted)',
                    border: row.answer === opt ? '2px solid var(--violet)' : '1px solid var(--border)',
                  }}
                >
                  {opt}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onChange(idx, null)}
                style={{
                  padding: isMobile ? '0 0.85rem' : '0 0.68rem',
                  height: isMobile ? 38 : 32,
                  borderRadius: '8px',
                  fontWeight: 600,
                  fontSize: '0.74rem',
                  cursor: 'pointer',
                  background: row.answer === null ? 'var(--danger-soft)' : 'var(--bg-card)',
                  color: row.answer === null ? 'var(--danger)' : 'var(--text-muted)',
                  border: `1px solid ${row.answer === null ? 'var(--danger)' : 'var(--border)'}`,
                }}
              >
                Vide
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ── Correction Result Row ───────────────────────────────────────── */
function ResultRow({ row }) {
  const cfg = {
    correct: { bg: 'var(--emerald-soft)', border: 'var(--emerald)', icon: <CheckCircle2 size={16}/>, label: 'Correct', color: 'var(--emerald)' },
    wrong: { bg: 'var(--danger-soft)', border: 'var(--danger)', icon: <XCircle size={16}/>, label: 'Incorrect', color: 'var(--danger)' },
    empty: { bg: 'rgba(255,255,255,0.01)', border: 'var(--border)', icon: <AlertCircle size={16}/>, label: 'Laissé Vide', color: 'var(--text-muted)' },
  };
  const status = row.detected === null ? 'empty' : row.result;
  const c = cfg[status];
  const isDark = document.body.classList.contains('light-theme') === false;

  return (
    <div 
      className="result-row-card-2026"
      style={{
        display: 'flex', 
        flexDirection: 'column', 
        gap: '0.65rem',
        padding: '1.1rem 1.35rem',
        background: c.bg, 
        borderRadius: '1.25rem',
        borderLeft: `4px solid ${c.border}`,
        borderTop: '1px solid var(--border)',
        borderRight: '1px solid var(--border)',
        borderBottom: '1px solid var(--border)',
        boxShadow: '0 2px 8px rgba(0,0,0,0.015)',
        transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.25s cubic-bezier(0.4, 0, 0.2, 1)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
          <span style={{ fontWeight: 900, fontSize: '0.98rem', color: 'var(--text-main)' }}>Question {row.q}</span>
          {typeof row.maxPoints === 'number' && (
            <span style={{
              fontSize: '0.7rem',
              fontWeight: 850,
              padding: '2px 7px',
              borderRadius: 99,
              background: row.earned > 0 ? 'rgba(16,185,129,0.14)' : row.earned < 0 ? 'rgba(239,68,68,0.14)' : 'rgba(148,163,184,0.14)',
              color: row.earned > 0 ? 'var(--emerald)' : row.earned < 0 ? 'var(--danger)' : 'var(--text-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}>
              {row.earned > 0 ? `+${row.earned}` : row.earned} / {row.maxPoints} pt{row.maxPoints > 1 ? 's' : ''}
            </span>
          )}
        </div>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: c.color, fontSize: '0.82rem', fontWeight: 800 }}>
          {c.icon} {row.isMultiple ? 'Double coche' : c.label}
        </span>
      </div>
      
      <span style={{ fontSize: '0.88rem', color: 'var(--text-muted)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', display: 'block', margin: '0.1rem 0' }}>
        {renderMathSnippet(row.question)}
      </span>
      
      <div className="result-row-details" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.82rem', marginTop: '0.2rem' }}>
        <span style={{ color: 'var(--text-subtle)', fontWeight: 600 }}>Réponse cochée :</span>
        <span style={{ 
          padding: '0.25rem 0.65rem', 
          borderRadius: '0.5rem', 
          background: status === 'correct' ? 'rgba(16, 185, 129, 0.12)' : status === 'wrong' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(255, 255, 255, 0.05)', 
          fontWeight: 900, 
          color: status === 'correct' ? 'var(--emerald)' : status === 'wrong' ? 'var(--danger)' : 'var(--text-muted)',
          border: `1.5px solid ${status === 'correct' ? 'rgba(16, 185, 129, 0.25)' : status === 'wrong' ? 'rgba(239, 68, 68, 0.25)' : 'var(--border)'}`
        }}>
          {row.detected || '—'}
        </span>
        {status !== 'correct' && (
          <>
            <span style={{ color: 'var(--text-subtle)', opacity: 0.5 }}>→</span>
            <span style={{ color: 'var(--text-subtle)', fontWeight: 600 }}>Réponse attendue :</span>
            <span style={{ 
              padding: '0.25rem 0.65rem', 
              borderRadius: '0.5rem', 
              background: 'rgba(16, 185, 129, 0.12)', 
              fontWeight: 900, 
              color: 'var(--emerald)',
              border: '1.5px solid rgba(16, 185, 129, 0.25)'
            }}>
              {row.correct}
            </span>
          </>
        )}
        <span style={{ flexGrow: 1 }} />
        {/* Topic Badge */}
        <span style={{
          fontSize: '0.72rem',
          padding: '0.2rem 0.6rem',
          background: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.03)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          color: 'var(--text-muted)',
          fontWeight: 700
        }}>
          {row.topic}
        </span>
      </div>
    </div>
  );
}

/* ── Interactive AR OMR Copy Overlay Component (prefers flat dewarped A4 for mm-exact circles) ── */
function ARCopyOverlay({ imagePreview, dewarpedDataUrl, canonicalW, canonicalH, corrected }) {
  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const [hoveredQuestion, setHoveredQuestion] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const useDewarped = Boolean(dewarpedDataUrl && corrected.some((r) => r.canonicalCoords));
  const displaySrc = useDewarped ? dewarpedDataUrl : imagePreview;

  // Redraw overlays on image load, resize, or data changes
  const redraw = useCallback(() => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas || !img.complete || img.naturalWidth === 0) return;

    // Match canvas dimensions to the image's displayed size
    canvas.width = img.clientWidth;
    canvas.height = img.clientHeight;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const scaleX = canvas.width / (useDewarped ? (canonicalW || 1260) : img.naturalWidth);
    const scaleY = canvas.height / (useDewarped ? (canonicalH || 1782) : img.naturalHeight);

    // Draw bubbles
    corrected.forEach(row => {
      const rowCoords = useDewarped ? (row.canonicalCoords || row.coords) : row.coords;
      if (!rowCoords) return;

      const correctOpt = row.correct;
      const detectedOpt = row.detected;
      const result = row.result; // 'correct', 'wrong', 'empty'

      // Radius of the overlay circle (~3.1mm on A4)
      const r = (3.15 / 210) * canvas.width;

      // Draw correct bubble (always highlight in green)
      if (rowCoords[correctOpt]) {
        const cx = rowCoords[correctOpt].x * scaleX;
        const cy = rowCoords[correctOpt].y * scaleY;

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
        ctx.fill();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = Math.max(1.5, canvas.width / 400);
        ctx.shadowColor = 'rgba(16, 185, 129, 0.6)';
        ctx.shadowBlur = 4;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Draw wrong bubble (highlight in red)
      if (result === 'wrong' && detectedOpt && rowCoords[detectedOpt]) {
        const cx = rowCoords[detectedOpt].x * scaleX;
        const cy = rowCoords[detectedOpt].y * scaleY;

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = Math.max(1.5, canvas.width / 400);
        ctx.shadowColor = 'rgba(239, 68, 68, 0.6)';
        ctx.shadowBlur = 4;
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.beginPath();
        const size = r * 0.5;
        ctx.moveTo(cx - size, cy - size);
        ctx.lineTo(cx + size, cy + size);
        ctx.moveTo(cx + size, cy - size);
        ctx.lineTo(cx - size, cy + size);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = Math.max(2, canvas.width / 350);
        ctx.stroke();
      }

      // Draw empty reminder (dashed warning/orange circle around expected correct answer)
      if (result === 'empty' && rowCoords[correctOpt]) {
        const cx = rowCoords[correctOpt].x * scaleX;
        const cy = rowCoords[correctOpt].y * scaleY;

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = Math.max(1.5, canvas.width / 450);
        ctx.setLineDash([3, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
  }, [corrected, useDewarped, canonicalW, canonicalH]);

  const handleImageLoad = () => {
    redraw();
  };

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;

    const resizeObserver = new ResizeObserver(() => {
      redraw();
    });
    resizeObserver.observe(img);

    return () => {
      resizeObserver.disconnect();
    };
  }, [redraw]);

  const handleMouseMove = (e) => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !img.complete) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const scaleX = canvas.width / (useDewarped ? (canonicalW || 1260) : img.naturalWidth);
    const scaleY = canvas.height / (useDewarped ? (canonicalH || 1782) : img.naturalHeight);
    const r = (4.2 / 210) * canvas.width;

    let foundQuestion = null;

    for (const row of corrected) {
      const rowCoords = useDewarped ? (row.canonicalCoords || row.coords) : row.coords;
      if (!rowCoords) continue;

      for (const [, coord] of Object.entries(rowCoords)) {
        const cx = coord.x * scaleX;
        const cy = coord.y * scaleY;
        const distSq = (mx - cx) * (mx - cx) + (my - cy) * (my - cy);

        if (distSq <= r * r) {
          foundQuestion = row;
          break;
        }
      }
      if (foundQuestion) break;
    }

    if (foundQuestion) {
      setHoveredQuestion(foundQuestion);
      setTooltipPos({ x: mx + 15, y: my - 30 });
    } else {
      setHoveredQuestion(null);
    }
  };

  const handleMouseLeave = () => {
    setHoveredQuestion(null);
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        maxHeight: '650px',
        overflow: 'hidden',
        borderRadius: '1.5rem',
        border: '1px solid var(--border)',
        background: 'var(--bg-glass)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: hoveredQuestion ? 'help' : 'default'
      }}
    >
      <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', maxHeight: '650px' }}>
        <img
          ref={imgRef}
          src={displaySrc}
          alt="Feuille corrigée"
          onLoad={handleImageLoad}
          style={{
            maxWidth: '100%',
            height: 'auto',
            maxHeight: '650px',
            display: 'block'
          }}
        />
        
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'auto'
          }}
        />

        {/* Floating glassmorphic tooltip (relative to wrapper coordinates) */}
        {hoveredQuestion && (
          <div style={{
            position: 'absolute',
            left: tooltipPos.x,
            top: tooltipPos.y,
            background: 'rgba(15, 23, 42, 0.92)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255,255,255,0.15)',
            padding: '0.65rem 1rem',
            borderRadius: '0.75rem',
            color: '#fff',
            fontSize: '0.78rem',
            pointerEvents: 'none',
            zIndex: 50,
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.2rem',
            whiteSpace: 'nowrap',
            transition: 'left 0.05s ease, top 0.05s ease'
          }}>
            <div style={{ fontWeight: 800, color: '#a5b4fc', fontSize: '0.82rem' }}>
              Question {hoveredQuestion.q}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', fontWeight: 600 }}>
              <span>Statut :</span>
              <span style={{ 
                color: hoveredQuestion.result === 'correct' ? '#10b981' : hoveredQuestion.result === 'wrong' ? '#ef4444' : '#f59e0b',
                fontWeight: 800
              }}>
                {hoveredQuestion.result === 'correct' ? 'Correct' : hoveredQuestion.result === 'wrong' ? 'Incorrect' : 'Laissé Vide'}
              </span>
            </div>
            <div style={{ fontWeight: 500, color: '#94a3b8' }}>
              Sujet : {hoveredQuestion.topic}
            </div>
            <div style={{ fontWeight: 700, color: '#f8fafc' }}>
              Attendu : {hoveredQuestion.correct} {hoveredQuestion.detected ? `| Coché : ${hoveredQuestion.detected}` : ''}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Main Global Scanner Page ────────────────────────────────────── */
export default function OMRScannerPage() {
  const { user, theme, mockExamHistory, updateCardProgress, saveMockExamResult, schoolBranding, exams, profName, profPhone, profSite, loadExamQuestions, updateExamDetails } = useAuth();
  const navigate = useNavigate();

  const isDark = theme === 'dark';
  const textMainColor = isDark ? '#E4E4E7' : '#0F172A';
  const textMutedColor = isDark ? '#A1A1AA' : '#334155';
  const textSubtleColor = isDark ? '#8F8F98' : '#4E5D73';
  const borderCol = isDark ? 'rgba(255, 255, 255, 0.05)' : '#E2E8F0';
  const cardBg = isDark ? 'rgba(24, 24, 27, 0.7)' : '#FFFFFF';

  const emeraldColor = isDark ? '#10B981' : '#059669';
  const dangerColor = isDark ? '#EF4444' : '#DC2626';
  const warningColor = isDark ? '#F59E0B' : '#D97706';
  const emeraldSoftColor = isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(5, 150, 105, 0.08)';
  const dangerSoftColor = isDark ? 'rgba(239, 68, 68, 0.08)' : 'rgba(220, 38, 38, 0.08)';

  const isPremium = user?.isPremium || user?.role === 'admin' || user?.role === 'prof';
  const omrScansCount = user?.omrScansCount || 0;
  const scanLimit = 50;
  const hasReachedLimit = !isPremium && omrScansCount >= scanLimit;


  const [searchParams] = useSearchParams();
  const initialExamId = searchParams.get('examId') || '';
  const isDirectCaptureEnabled = localStorage.getItem('scanner_direct_capture_enabled') !== 'false';
  const [activeExam,   setActiveExam]   = useState(null);
  const [manualExamId, setManualExamId] = useState(initialExamId);
  const [phase,        setPhase]        = useState('upload');
  const [scanMethod,   setScanMethod]   = useState(() => localStorage.getItem('scanner_direct_capture_enabled') !== 'false' ? 'camera' : 'file');
  const [imagePreview, setImagePreview] = useState(null);
  const [lastImageFile, setLastImageFile] = useState(null);
  const [scanned,      setScanned]      = useState([]);
  const [scanMeta,     setScanMeta]     = useState(null);
  const [corrected,    setCorrected]    = useState([]);
  const [score,        setScore]        = useState(null);
  const [scanError,    setScanError]    = useState(null);
  const [scanStep,     setScanStep]     = useState(0);
  const [resultsTab,   setResultsTab]   = useState('list');
  const [scannedStudent, setScannedStudent] = useState(null);
  const [assignedClassName, setAssignedClassName] = useState(null);
  const [autoScanNext, setAutoScanNext] = useState(false);
  const [expressMode, setExpressMode]   = useState(false);
  const [expressStatus, setExpressStatus] = useState(null);
  const [cameraResumeToken, setCameraResumeToken] = useState(0);
  const [verifyFilter, setVerifyFilter] = useState('all'); // 'all' | 'flagged' | 'empty'
  const [verifyMobileTab, setVerifyMobileTab] = useState('list'); // 'list' | 'sheet'
  const [showCornerAdjuster, setShowCornerAdjuster] = useState(false);
  const [showScoringModal, setShowScoringModal] = useState(false);
  const [recalibrating, setRecalibrating] = useState(false);
  const [aiVerifying, setAiVerifying]   = useState(false);
  const [aiNotice, setAiNotice]         = useState('');
  const [sessionRecords, setSessionRecords] = useState([]);

  // ── Offline-First OMR Pre-Cache & Persistent Grade Sync Queue ──
  const CLASSES_CACHE_KEY = 'lconq_omr_classes_cache_v1';
  const USERS_CACHE_KEY = 'lconq_omr_users_cache_v1';
  const PENDING_GRADES_KEY = 'lconq_omr_pending_grades_v1';
  const EXAM_QS_PREFIX = 'lconq_omr_exam_qs_';

  const classesCacheRef = useRef((() => {
    try { const r = JSON.parse(localStorage.getItem(CLASSES_CACHE_KEY) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
  })());
  const usersCacheRef = useRef((() => {
    try { const r = JSON.parse(localStorage.getItem(USERS_CACHE_KEY) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
  })());
  const [pendingGrades, setPendingGrades] = useState(() => {
    try { const r = JSON.parse(localStorage.getItem(PENDING_GRADES_KEY) || '[]'); return Array.isArray(r) ? r : []; } catch { return []; }
  });
  const [syncingPending, setSyncingPending] = useState(false);
  const [isOfflineNet, setIsOfflineNet] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [offlineExamReadyCount, setOfflineExamReadyCount] = useState(0);

  const persistPendingGrades = useCallback((nextList) => {
    setPendingGrades(nextList);
    try { localStorage.setItem(PENDING_GRADES_KEY, JSON.stringify(nextList)); } catch {}
  }, []);

  const flushPendingGrades = useCallback(async (overrideList = null) => {
    const queue = Array.isArray(overrideList) ? overrideList : (() => {
      try { return JSON.parse(localStorage.getItem(PENDING_GRADES_KEY) || '[]'); } catch { return []; }
    })();
    if (!queue.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    setSyncingPending(true);
    const remaining = [];
    for (const item of queue) {
      try {
        let targetClassId = item.classId;
        if (!targetClassId) {
          const clsList = classesCacheRef.current.length > 0 ? classesCacheRef.current : await getAllClasses().catch(() => []);
          const upper = String(item.massarCode || '').toUpperCase();
          const matched = clsList.find((c) =>
            (c.students || []).some((s) =>
              (s.massarCode && s.massarCode.toUpperCase() === upper) || (s.id && s.id.toUpperCase() === upper)
            )
          ) || clsList[0];
          targetClassId = matched?.id || null;
        }
        if (targetClassId) {
          await recordStudentExamGrade(targetClassId, item.massarCode, item.examName, item.pts, item.maxScore, {
            note20: item.note20,
          });
          if (item.className) setAssignedClassName(item.className);
        }
      } catch {
        remaining.push(item);
      }
    }
    persistPendingGrades(remaining);
    setSyncingPending(false);
  }, [persistPendingGrades]);

  const enqueueStudentGradeRecord = useCallback(async ({ classId, className, massarCode, examName, pts, maxScore, note20 }) => {
    if (!massarCode) return;
    const entry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      classId: classId || null,
      className: className || '',
      massarCode,
      examName,
      pts,
      maxScore,
      note20,
      createdAt: Date.now(),
    };
    const current = (() => {
      try { return JSON.parse(localStorage.getItem(PENDING_GRADES_KEY) || '[]'); } catch { return []; }
    })();
    const next = [...current, entry];
    persistPendingGrades(next);
    await flushPendingGrades(next);
  }, [persistPendingGrades, flushPendingGrades]);

  // Pre-warm classes & users once in background (zero network wait per scanned paper!)
  useEffect(() => {
    let active = true;
    const warmRosterCache = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const [clsList, usrList] = await Promise.all([
          getAllClasses().catch(() => null),
          getAllUsers().catch(() => null),
        ]);
        if (!active) return;
        if (Array.isArray(clsList) && clsList.length > 0) {
          classesCacheRef.current = clsList;
          try { localStorage.setItem(CLASSES_CACHE_KEY, JSON.stringify(clsList)); } catch {}
        }
        if (Array.isArray(usrList) && usrList.length > 0) {
          usersCacheRef.current = usrList;
          try { localStorage.setItem(USERS_CACHE_KEY, JSON.stringify(usrList)); } catch {}
        }
      } catch {}
    };
    warmRosterCache();
    flushPendingGrades();

    const onOnline = () => {
      setIsOfflineNet(false);
      warmRosterCache();
      flushPendingGrades();
    };
    const onOffline = () => setIsOfflineNet(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushPendingGrades]);

  // Pre-cache selected manual exam questions so teacher can scan 100% offline in classroom
  useEffect(() => {
    if (!manualExamId) {
      setOfflineExamReadyCount(0);
      return;
    }
    const ex = exams.find((e) => e.id === manualExamId);
    if (ex && Array.isArray(ex.questions) && ex.questions.length > 0) {
      setOfflineExamReadyCount(ex.questions.length);
      try {
        localStorage.setItem(`${EXAM_QS_PREFIX}${manualExamId}`, JSON.stringify({ scoring: ex.scoring, questions: ex.questions }));
      } catch {}
      return;
    }
    try {
      const cached = JSON.parse(localStorage.getItem(`${EXAM_QS_PREFIX}${manualExamId}`) || 'null');
      const cachedList = Array.isArray(cached) ? cached : (Array.isArray(cached?.questions) ? cached.questions : []);
      if (cachedList.length > 0) {
        setOfflineExamReadyCount(cachedList.length);
      }
    } catch {}
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      getExamById(manualExamId)
        .then((full) => {
          const qs = full?.questions || [];
          if (Array.isArray(qs) && qs.length > 0) {
            setOfflineExamReadyCount(qs.length);
            try {
              localStorage.setItem(`${EXAM_QS_PREFIX}${manualExamId}`, JSON.stringify({ scoring: full.scoring, questions: qs }));
            } catch {}
          }
        })
        .catch(() => {});
    }
  }, [manualExamId, exams]);

  const resolveStudentOffline = useCallback((massar, fallbackName = '') => {
    if (!massar && !fallbackName) return { student: null, classObj: null };
    let foundName = fallbackName || '';
    let foundClassName = '';
    let resolvedClassObj = null;
    if (massar) {
      const upper = massar.toUpperCase();
      for (const cls of classesCacheRef.current || []) {
        const st = (cls.students || []).find(
          (s) =>
            (s.massarCode && s.massarCode.toUpperCase() === upper) ||
            (s.id && s.id.toUpperCase() === upper)
        );
        if (st) {
          foundName = st.name;
          foundClassName = cls.name;
          resolvedClassObj = cls;
          break;
        }
      }
      if (!foundName) {
        const u = (usersCacheRef.current || []).find(
          (usr) =>
            (usr.massarCode && usr.massarCode.toUpperCase() === upper) ||
            (usr.cne && usr.cne.toUpperCase() === upper) ||
            (usr.id && usr.id.toUpperCase() === upper)
        );
        if (u?.name) foundName = u.name;
      }
    }
    return {
      student: { massarCode: massar || '', name: foundName, className: foundClassName },
      classObj: resolvedClassObj,
    };
  }, []);

  const loadFullExamOfflineFirst = useCallback(async (examObj) => {
    const cacheKey = `${EXAM_QS_PREFIX}${examObj.id}`;
    // Try fetching fresh full exam (scoring + per-question points + questions) when online
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      try {
        const full = await getExamById(examObj.id);
        if (full && Array.isArray(full.questions) && full.questions.length > 0) {
          const merged = {
            ...examObj,
            ...full,
            scoring: full.scoring || examObj.scoring,
            questions: full.questions,
          };
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ scoring: merged.scoring, questions: merged.questions }));
          } catch {}
          return merged;
        }
      } catch {
        // fall back seamlessly to local cache
      }
    }

    // Check in-memory exam object
    if (Array.isArray(examObj?.questions) && examObj.questions.length > 0) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ scoring: examObj.scoring, questions: examObj.questions }));
      } catch {}
      return examObj;
    }

    // Check offline localStorage cache (supports both legacy array and { scoring, questions } object)
    try {
      const raw = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (Array.isArray(raw) && raw.length > 0) {
        return { ...examObj, questions: raw };
      }
      if (raw && Array.isArray(raw.questions) && raw.questions.length > 0) {
        return { ...examObj, scoring: raw.scoring || examObj.scoring, questions: raw.questions };
      }
    } catch {}

    // Final fallback via AuthContext loader
    try {
      const fetched = await loadExamQuestions(examObj.id);
      if (Array.isArray(fetched) && fetched.length > 0) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ scoring: examObj.scoring, questions: fetched }));
        } catch {}
        return { ...examObj, questions: fetched };
      }
    } catch {
      // network failed
    }
    throw new Error("Impossible de charger les questions de l'examen hors-ligne. Sélectionnez l'examen une fois avec connexion pour le mettre en cache.");
  }, [loadExamQuestions]);

  const lastExpressSnapshotRef = useRef(null);
  const recentExpressKeysRef = useRef(new Map());
  const expressTimerRef = useRef(null);
  const expressModeRef = useRef(expressMode);
  useEffect(() => {
    expressModeRef.current = expressMode;
  }, [expressMode]);

  const playExpressChime = useCallback((ok = true) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = ok ? [880, 1320] : [440, 320];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t0 = ctx.currentTime + i * 0.085;
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.16, t0);
        gain.gain.exponentialRampToValueAtTime(0.004, t0 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.15);
      });
    } catch {
      // ignore audio context block
    }
  }, []);

  const selectedManualExam = manualExamId ? exams.find((e) => e.id === manualExamId) || null : null;

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const fileRef = useRef(null);

  const handlePrintReport = () => {
    if (!activeExam || !score || !corrected.length) return;
    const settings = {
      profName: profName || '',
      profPhone: profPhone || '',
      profSite: profSite || 'www.lconq.ma'
    };
    const html = generateStudentReportHTML(activeExam, score, corrected, settings);
    openPrintWindow(html);
  };

  const questions = activeExam?.questions || [];
  const Q = questions.length;

  const rules = resolveExamScoring(activeExam, schoolBranding);
  const hasCustomPerQuestion = hasPerQuestionScoringOverrides(activeExam);


  const handleFile = useCallback(async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    const isExpressCamera = expressModeRef.current && scanMethod === 'camera' && phase === 'upload';

    setScanError(null);
    setAiNotice('');
    setVerifyFilter('all');
    setLastImageFile(file);
    const url = URL.createObjectURL(file);

    if (isExpressCamera) {
      if (expressTimerRef.current) clearTimeout(expressTimerRef.current);
      setExpressStatus({ state: 'processing', title: 'Analyse OMR Express...', subtitle: 'Lecture QR & grille optique' });
    } else {
      setImagePreview(url);
      setPhase('scanning');
      setScanStep(1);
    }

    try {
      // 1. Multi-pass QR decoding (with Manual Exam fallback if QR is damaged/unreadable)
      const qrPayload = await readQRCodeFromImage(file);
      if (!isExpressCamera) setScanStep(2);

      let foundExam = null;
      if (qrPayload?.examId) {
        foundExam = exams.find((e) =>
          qrPayload.examId.length <= 8
            ? String(e.id).toLowerCase().startsWith(qrPayload.examId.toLowerCase())
            : e.id === qrPayload.examId
        );
      }

      if (!foundExam && manualExamId) {
        foundExam = exams.find((e) => e.id === manualExamId) || null;
      }

      if (!foundExam) {
        if (!qrPayload || !qrPayload.examId) {
          throw new Error(
            "Code QR introuvable. Cadrez bien le haut de la feuille ou sélectionnez l'examen manuellement ci-dessous avant d'importer."
          );
        }
        throw new Error(`Examen introuvable dans la bibliothèque (ID : ${qrPayload.examId.slice(0, 8)})`);
      }

      // Resolve student identity INSTANTLY (0ms) from local pre-cached roster (zero network stall per sheet!)
      const { student: resolvedStudent, classObj: resolvedClassObj } = resolveStudentOffline(
        qrPayload?.massarCode || '',
        qrPayload?.studentName || ''
      );

      // Duplicate guard in Express mode (prevents double-scanning the same sheet while lifting it)
      if (isExpressCamera && resolvedStudent?.massarCode) {
        const dupKey = `${foundExam.id}:${resolvedStudent.massarCode.toUpperCase()}`;
        const lastTs = recentExpressKeysRef.current.get(dupKey) || 0;
        if (Date.now() - lastTs < 8000) {
          URL.revokeObjectURL(url);
          playExpressChime(false);
          setExpressStatus({
            state: 'duplicate',
            title: resolvedStudent.name || resolvedStudent.massarCode,
            subtitle: 'Déjà scannée — Passez à la copie suivante',
          });
          expressTimerRef.current = setTimeout(() => {
            setCameraResumeToken((t) => t + 1);
          }, 1150);
          return;
        }
      }

      // 2. Load full exam (latest scoring + per-question points + questions) Offline-First
      const updatedExam = await loadFullExamOfflineFirst(foundExam);
      const loadedQuestions = updatedExam.questions || [];

      // 3. Run OMR Engine v4 (Blue/Black Ink Channel + Clean Paper Ring + Bimodal Otsu + Post-Dewarp QR)
      const inferredOptCount = qrPayload?.optionCount || detectExamOptionCount(updatedExam);
      const results = await scanAnswerSheet(file, loadedQuestions?.length || 0, {
        layoutVersion: qrPayload?.layoutVersion,
        optionCount: inferredOptCount,
      });

      // If QR was unreadable before dewarp, check post-dewarp recovered QR for student Massar ID!
      let finalStudent = resolvedStudent;
      let finalClassObj = resolvedClassObj;
      if (!finalStudent?.massarCode && results.meta?.qrPayload?.massarCode) {
        const recovered = resolveStudentOffline(
          results.meta.qrPayload.massarCode,
          results.meta.qrPayload.studentName || ''
        );
        finalStudent = recovered.student;
        finalClassObj = recovered.classObj;
      }

      const localAmbiguous = results.filter((r) => r.confidence < 0.55 || r.isMultiple).length;
      const avgConf = results.meta?.avgConfidence ?? 0;

      // ── EXPRESS AUTO-SAVE FAST PATH (confidence ≥ 90% & zero ambiguous/double marks) ──
      if (isExpressCamera && localAmbiguous === 0 && avgConf >= 0.90 && loadedQuestions?.length > 0) {
        const scored = scoreQcmAnswers(updatedExam, results, schoolBranding);
        const { pts, max: maxScore, pct, note20, correctCount, wrongCount, emptyCount } = scored;
        const rows = scored.rows.map((r, idx) => ({
          ...r,
          coords: results[idx]?.coords,
          canonicalCoords: results[idx]?.canonicalCoords,
        }));
        const recordId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        saveMockExamResult({
          examId: updatedExam.id,
          examName: updatedExam.name,
          school: updatedExam.school,
          score: pts,
          maxScore,
          correctCount,
          wrongCount,
          emptyCount,
          pct,
          mode: 'omr',
        });

        if (finalStudent?.massarCode) {
          recentExpressKeysRef.current.set(`${updatedExam.id}:${finalStudent.massarCode.toUpperCase()}`, Date.now());
          enqueueStudentGradeRecord({
            classId: finalClassObj?.id || null,
            className: finalClassObj?.name || finalStudent.className || '',
            massarCode: finalStudent.massarCode,
            examName: updatedExam.name,
            pts,
            maxScore,
            note20,
          });
        }

        const displayName = finalStudent?.name || finalStudent?.massarCode || `Copie #${sessionRecords.length + 1}`;
        setSessionRecords((prev) => [
          {
            id: recordId,
            studentName: displayName,
            massarCode: finalStudent?.massarCode || '',
            className: finalStudent?.className || updatedExam.school || '',
            examName: updatedExam.name,
            pts,
            max: maxScore,
            note20,
            correctCount,
            wrongCount,
            emptyCount,
            rows,
            timestamp: Date.now(),
          },
          ...prev,
        ]);

        lastExpressSnapshotRef.current = {
          file,
          imageUrl: url,
          activeExam: updatedExam,
          scanned: results,
          scanMeta: results.meta || null,
          scannedStudent: finalStudent,
          recordId,
        };

        playExpressChime(true);
        if (navigator.vibrate) navigator.vibrate([30, 40, 60]);
        setExpressStatus({
          state: 'saved',
          title: displayName,
          note20,
          recordId,
          subtitle: `${Math.round(avgConf * 100)}% sûr · ${isOfflineNet ? 'Enregistré localement ✓' : 'Enregistré ✓'} · Copie suivante prête`,
        });

        expressTimerRef.current = setTimeout(() => {
          setCameraResumeToken((t) => t + 1);
        }, 1050);
        return;
      }

      // Standard verification flow (or Express fallback when confidence < 90% or double marks detected)
      setImagePreview(url);
      setScannedStudent(finalStudent);
      setActiveExam(updatedExam);
      setScanStep(3);
      setScanned(results);
      setScanMeta(results.meta || null);
      if (isExpressCamera) {
        setExpressStatus(null);
        setVerifyFilter(localAmbiguous > 0 ? 'flagged' : 'all');
        setAiNotice(
          localAmbiguous > 0
            ? `Mode Express en pause : ${localAmbiguous} question(s) à confirmer rapidement.`
            : `Mode Express en pause : confiance optique ${Math.round(avgConf * 100)}% (< 90%).`
        );
      }
      setPhase('verify');
    } catch (e) {
      if (isExpressCamera) {
        URL.revokeObjectURL(url);
        playExpressChime(false);
        setExpressStatus({
          state: 'error',
          title: 'Lecture échouée',
          subtitle: e.message || 'Repositionnez la feuille dans le cadre',
        });
        expressTimerRef.current = setTimeout(() => {
          setCameraResumeToken((t) => t + 1);
        }, 1450);
      } else {
        setScanError(e.message);
        setPhase('upload');
      }
    }
  }, [exams, manualExamId, scanMethod, phase, schoolBranding, saveMockExamResult, sessionRecords.length, playExpressChime, resolveStudentOffline, loadFullExamOfflineFirst, enqueueStudentGradeRecord, isOfflineNet]);

  const handleInspectLastExpress = useCallback(() => {
    const snap = lastExpressSnapshotRef.current;
    if (!snap) return;
    setExpressStatus(null);
    setLastImageFile(snap.file);
    setImagePreview(snap.imageUrl);
    setActiveExam(snap.activeExam);
    setScanned(snap.scanned);
    setScanMeta(snap.scanMeta);
    setScannedStudent(snap.scannedStudent);
    setVerifyFilter('all');
    setPhase('verify');
  }, []);

  const handleUndoLastExpress = useCallback(() => {
    const snap = lastExpressSnapshotRef.current;
    if (!snap) return;
    setSessionRecords((prev) => prev.filter((r) => r.id !== snap.recordId));
    if (snap.scannedStudent?.massarCode && snap.activeExam?.id) {
      recentExpressKeysRef.current.delete(`${snap.activeExam.id}:${snap.scannedStudent.massarCode.toUpperCase()}`);
    }
    lastExpressSnapshotRef.current = null;
    setExpressStatus({ state: 'duplicate', title: 'Copie annulée', subtitle: 'Retirée de la session — Prêt à rescanner' });
    setCameraResumeToken((t) => t + 1);
  }, []);

  // Manual 4-Corner Re-Calibration Handler
  const handleApplyManualCorners = async (customCorners) => {
    if (!lastImageFile || !activeExam) return;
    setRecalibrating(true);
    setAiNotice('');
    try {
      const results = await scanAnswerSheet(lastImageFile, activeExam.questions?.length || 0, {
        customCorners,
        layoutVersion: scanMeta?.layoutVersion,
        optionCount: scanMeta?.optionCount,
      });
      setScanned(results);
      setScanMeta(results.meta || null);
      setShowCornerAdjuster(false);
      setAiNotice('✓ Grille recalibrée avec vos 4 repères manuels.');
    } catch (err) {
      setScanError(err?.message || 'Erreur lors du recalibrage.');
    } finally {
      setRecalibrating(false);
    }
  };

  // Hybrid Gemini Vision Verification Handler
  const handleAiVerifyGrid = async () => {
    if (!scanMeta?.gridCropDataUrl || !activeExam) return;
    setAiVerifying(true);
    setAiNotice('');
    try {
      const { merged, updatedCount } = await verifyGridWithGeminiVision(
        scanMeta.gridCropDataUrl,
        activeExam.questions?.length || scanned.length,
        scanned,
        { optionCount: scanMeta?.optionCount || 5 }
      );
      setScanned(merged);
      setScanMeta(merged.meta || scanMeta);
      setAiNotice(
        updatedCount > 0
          ? `✓ Vérification Gemini Vision terminée : ${updatedCount} réponse(s) affinée(s).`
          : '✓ Vérification Gemini Vision terminée : 100% d’accord avec la lecture optique.'
      );
    } catch (err) {
      setAiNotice(`Erreur IA : ${err?.message || 'Vérifiez votre clé API Gemini.'}`);
    } finally {
      setAiVerifying(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    handleFile(e.dataTransfer.files[0]);
  };

  const handleVerifyChange = (idx, newAnswer) => {
    setScanned((prev) =>
      prev.map((r, i) =>
        i === idx
          ? { ...r, answer: newAnswer, isMultiple: false, confidence: 1 }
          : r
      )
    );
  };

  const handleConfirmVerify = () => {
    if (!activeExam) return;
    const scored = scoreQcmAnswers(activeExam, scanned, schoolBranding);
    const { pts, neg, max: maxScore, pct, note20, correctCount, wrongCount, emptyCount } = scored;
    const rows = scored.rows.map((r, idx) => ({
      ...r,
      coords: scanned[idx]?.coords,
      canonicalCoords: scanned[idx]?.canonicalCoords,
    }));

    setCorrected(rows);
    setScore({ pts, neg, max: maxScore, pct, note20, hasOverrides: scored.hasOverrides });
    setResultsTab('list');

    // Push to Spaced Repetition (SRS)
    rows.forEach((row, idx) => {
      const id = questions[idx]?.id || idx;
      updateCardProgress(id, row.result === 'correct' ? 4 : 0);
    });

    saveMockExamResult({
      examId: activeExam.id,
      examName: activeExam.name,
      school: activeExam.school,
      score: pts,
      maxScore,
      correctCount,
      wrongCount,
      emptyCount,
      pct,
      mode: 'omr'
    });

    // Auto-record grade via Offline-Safe Persistent Sync Queue (never drops grades on weak internet!)
    if (scannedStudent && scannedStudent.massarCode) {
      const { classObj: matchedClass } = resolveStudentOffline(scannedStudent.massarCode, scannedStudent.name);
      enqueueStudentGradeRecord({
        classId: matchedClass?.id || null,
        className: matchedClass?.name || scannedStudent.className || '',
        massarCode: scannedStudent.massarCode,
        examName: activeExam.name,
        pts,
        maxScore,
        note20,
      });
    }

    // Append to live Batch Class Session (for Item Analysis & Excel/PDF export)
    setSessionRecords((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        studentName: scannedStudent?.name || `Copie #${prev.length + 1}`,
        massarCode: scannedStudent?.massarCode || '',
        className: scannedStudent?.className || activeExam.school || '',
        examName: activeExam.name,
        pts,
        max: maxScore,
        note20,
        correctCount,
        wrongCount,
        emptyCount,
        rows,
        timestamp: Date.now(),
      },
      ...prev,
    ]);

    setPhase('results');

    if (autoScanNext || expressMode) {
      setTimeout(() => {
        setPhase('upload');
        setImagePreview(url => { if (url) URL.revokeObjectURL(url); return null; });
        setLastImageFile(null);
        setScanned([]); setScanMeta(null); setCorrected([]); setScore(null); setScanStep(0); setScanError(null); setResultsTab('list');
        setScannedStudent(null); setAssignedClassName(null); setAiNotice(''); setVerifyFilter('all');
        setScanMethod(localStorage.getItem('scanner_direct_capture_enabled') !== 'false' ? 'camera' : 'file');
      }, expressMode ? 750 : 1400);
    }
  };

  const reset = () => {
    setPhase('upload'); setActiveExam(null); setImagePreview(url => { if (url) URL.revokeObjectURL(url); return null; });
    setLastImageFile(null); setScanned([]); setScanMeta(null);
    setCorrected([]); setScore(null); setScanStep(0); setScanError(null); setResultsTab('list');
    setScannedStudent(null); setAssignedClassName(null); setAiNotice(''); setVerifyFilter('all'); setExpressStatus(null);
    setScanMethod(localStorage.getItem('scanner_direct_capture_enabled') !== 'false' ? 'camera' : 'file');
  };

  const ambiguousCount = scanned.filter(r => r.confidence < 0.55 || r.isMultiple).length;
  const multipleCount  = scanned.filter(r => r.isMultiple).length;
  const emptyScanCount = scanned.filter(r => r.answer === null).length;
  const liveVerifyScored = (() => {
    if (!activeExam || !questions.length || !scanned.length) return null;
    return scoreQcmAnswers(activeExam, scanned, schoolBranding);
  })();
  const liveVerifyNote20 = liveVerifyScored ? liveVerifyScored.note20 : null;
  const wrongCount     = corrected.filter(r => r.result === 'wrong').length;
  const correctCount   = corrected.filter(r => r.result === 'correct').length;

  const phaseLabel = { upload:'Uploader', scanning:'Analyse…', verify:'Vérification', results:'Résultats' };

  const currentStepIndex = ['upload', 'scanning', 'verify', 'results'].indexOf(phase);

  return (
    <div className="animate-fade-in" style={{ padding: isMobile ? '0.5rem 0 5rem 0' : '0.5rem 0 3rem 0', width: '100%', overflowX: 'hidden' }}>
      {/* Page Title & Phase Indicators */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: isMobile ? '0.75rem' : '1.25rem', marginBottom: isMobile ? '1.25rem' : '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: isMobile ? '0.15rem' : '0.4rem' }}>
              <div style={{ 
                width: isMobile ? 34 : 42, 
                height: isMobile ? 34 : 42, 
                borderRadius: isMobile ? '10px' : '12px', 
                background: 'linear-gradient(135deg, var(--violet), var(--emerald))', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                flexShrink: 0,
                boxShadow: '0 4px 14px var(--violet-glow)'
              }}>
                <Camera size={isMobile ? 16 : 20} color="#fff" />
              </div>
              <h1 style={{ fontSize: isMobile ? '1.35rem' : '1.6rem', fontWeight: 900, letterSpacing: '-0.03em', margin: 0, color: 'var(--text-main)' }}>
                Scanner Intelligent
              </h1>
            </div>
            {(!isMobile || phase === 'upload') && (
              <p style={{ color: 'var(--text-muted)', fontSize: isMobile ? '0.8rem' : '0.88rem', margin: 0, lineHeight: 1.5 }}>
                Moteur OMR v4 (100% hors-ligne · Détection stylo bleu/noir · File d&apos;attente sécurisée).
              </p>
            )}
          </div>
          {(isOfflineNet || pendingGrades.length > 0) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              {isOfflineNet && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.32rem 0.72rem', borderRadius: 99, background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.42)', color: '#d97706', fontSize: '0.74rem', fontWeight: 800 }}>
                  <WifiOff size={13} />
                  <span>Mode Hors-Ligne actif (Lecture optique OK)</span>
                </span>
              )}
              {pendingGrades.length > 0 && (
                <button
                  type="button"
                  disabled={syncingPending || isOfflineNet}
                  onClick={() => flushPendingGrades()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.34rem 0.78rem',
                    borderRadius: 99,
                    background: 'rgba(99,102,241,0.14)',
                    border: '1px solid rgba(99,102,241,0.45)',
                    color: 'var(--violet)',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: syncingPending || isOfflineNet ? 'default' : 'pointer',
                  }}
                >
                  {syncingPending ? <RefreshCw size={13} className="animate-spin" /> : <CloudUpload size={13} />}
                  <span>
                    {syncingPending
                      ? 'Synchronisation...'
                      : `${pendingGrades.length} note(s) en attente · Synchroniser`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
        
        {/* Phase indicators */}
        {isMobile ? (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-card)',
            padding: '0.78rem 1rem',
            borderRadius: '1.25rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                color: '#fff',
                fontSize: '0.85rem',
                fontWeight: 800,
                boxShadow: '0 4px 10px var(--violet-glow)'
              }}>
                {currentStepIndex + 1}
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Étape {currentStepIndex + 1} sur 4
                </span>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontWeight: 800 }}>
                  {phaseLabel[phase]}
                </span>
              </div>
            </div>
            
            {/* Mini progress bar on the right */}
            <div style={{ width: '80px', height: '6px', background: 'var(--bg-glass)', borderRadius: '3px', overflow: 'hidden', border: '1px solid var(--border)' }}>
              <div style={{
                width: `${((currentStepIndex + 1) / 4) * 100}%`,
                height: '100%',
                background: 'linear-gradient(90deg, var(--violet), var(--emerald))',
                borderRadius: '3px',
                transition: 'width 0.3s ease'
              }} />
            </div>
          </div>
        ) : (
          <div className="stepper-container" style={{ 
            display: 'flex', 
            alignItems: 'center', 
            width: '100%', 
            background: 'var(--bg-card)',
            boxShadow: 'var(--shadow-card)',
            border: '1px solid var(--border)', 
            padding: '0.85rem 1.35rem', 
            borderRadius: '1.25rem',
            justifyContent: 'space-between',
            position: 'relative',
            overflow: 'hidden'
          }}>
            {['upload', 'scanning', 'verify', 'results'].map((p, i) => {
              const isActive = phase === p;
              const isCompleted = ['upload', 'scanning', 'verify', 'results'].indexOf(phase) > i;
              return (
                <div key={p} className="step-item" style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '0.55rem',
                  flex: i === 3 ? 'none' : 1,
                  position: 'relative'
                }}>
                  <div style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center',
                    width: 26, 
                    height: 26, 
                    borderRadius: '50%', 
                    background: isActive ? 'linear-gradient(135deg, var(--violet), #4f46e5)' : isCompleted ? 'var(--emerald)' : 'var(--bg-glass)',
                    border: `1.5px solid ${isActive ? 'var(--violet)' : isCompleted ? 'var(--emerald)' : 'var(--border)'}`,
                    color: isActive || isCompleted ? '#fff' : 'var(--text-muted)',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    boxShadow: isActive ? '0 0 12px var(--violet-glow)' : 'none',
                    transition: 'all 0.3s ease'
                  }}>
                    {isCompleted ? <Check size={13} strokeWidth={3} /> : i + 1}
                  </div>
                  <span className={`step-label ${isActive ? 'active' : ''}`} style={{ 
                    fontSize: '0.82rem', 
                    fontWeight: isActive ? 800 : 600, 
                    color: isActive ? 'var(--text-main)' : 'var(--text-muted)',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.3s ease'
                  }}>
                    {phaseLabel[p]}
                  </span>
                  
                  {i < 3 && (
                    <div className="step-line" style={{ 
                      flex: 1, 
                      height: 2, 
                      background: isCompleted ? 'var(--emerald)' : 'var(--border)', 
                      marginLeft: '0.75rem', 
                      marginRight: '0.75rem',
                      minWidth: 16
                    }} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.25rem', width: '100%' }}>
        <div className="glass-panel" style={{ padding: isMobile ? '1rem' : '1.5rem', borderRadius: '1.5rem', border: '1px solid var(--border)', width: '100%', boxSizing: 'border-box' }}>
          
          {/* ── UPLOAD PHASE ── */}
          {phase === 'upload' && (
            <div style={{ maxWidth: 640, margin: '0 auto' }}>
              {hasReachedLimit ? (
                <div style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
                  <div style={{ 
                    width: 72, 
                    height: 72, 
                    borderRadius: '50%', 
                    background: 'var(--violet-soft)', 
                    color: 'var(--violet)', 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    margin: '0 auto 1.75rem', 
                    boxShadow: '0 8px 32px var(--violet-glow)',
                    border: '1.5px solid rgba(113, 109, 242, 0.2)'
                  }}>
                    <Zap size={32} fill="currentColor" />
                  </div>
                  <h3 style={{ fontWeight: 900, fontSize: '1.35rem', letterSpacing: '-0.02em', marginBottom: '0.75rem', color: 'var(--text-main)' }}>
                    Limite de scans gratuite atteinte
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.92rem', lineHeight: 1.6, maxWidth: '440px', margin: '0 auto 2.5rem' }}>
                    Vous avez utilisé vos 3 scans gratuits OMR. Abonnez-vous pour profiter d'analyses de copies et de rapports d'erreurs illimités.
                  </p>
                  <div style={{ display: 'flex', gap: '1rem', flexDirection: 'column', width: '100%', maxWidth: '300px', margin: '0 auto' }}>
                    <button onClick={() => navigate('/subscription')} className="btn" style={{ background: 'var(--btn-primary-bg)', boxShadow: 'var(--btn-primary-shadow)' }}>
                      ✦ Passer à l'offre Premium
                    </button>
                    <button onClick={() => navigate('/dashboard')} className="btn-outline">
                      Retour au Dashboard
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {scanError && (
                    <div style={{ 
                      padding: '1rem 1.25rem', 
                      background: 'var(--danger-soft)', 
                      border: '1px solid rgba(239, 68, 68, 0.2)', 
                      borderRadius: '1rem', 
                      marginBottom: '1.5rem', 
                      color: 'var(--danger)', 
                      fontSize: '0.88rem', 
                      fontWeight: 600, 
                      display: 'flex', 
                      gap: '0.75rem', 
                      alignItems: 'flex-start' 
                    }}>
                      <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                        <span style={{ fontWeight: 700 }}>Erreur d'analyse</span>
                        <span style={{ color: 'var(--text-main)', opacity: 0.95, fontWeight: 500 }}>{scanError}</span>
                        {scanError.includes("Premium") && (
                          <button 
                            onClick={() => navigate('/subscription')} 
                            style={{ background: 'none', border: 'none', color: 'var(--violet)', padding: 0, fontSize: '0.8rem', fontWeight: 800, cursor: 'pointer', textAlign: 'left', textDecoration: 'underline', marginTop: '0.2rem' }}
                          >
                            Voir les formules d'abonnement formule Premium
                          </button>
                        )}
                      </div>
                    </div>
                  )}
              
                  {/* Premium Segmented Controller */}
                  {isDirectCaptureEnabled && (
                    <>
                      <div style={{ 
                        display: 'flex', 
                        background: 'var(--bg-glass)', 
                        border: '1px solid var(--border)', 
                        padding: '0.3rem', 
                        borderRadius: '1.25rem', 
                        width: '100%',
                        marginBottom: '1rem'
                      }}>
                        <button 
                          onClick={() => setScanMethod('camera')}
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.5rem',
                            padding: '0.75rem 1rem',
                            borderRadius: '1rem',
                            border: 'none',
                            fontWeight: 800,
                            fontSize: '0.85rem',
                            fontFamily: 'inherit',
                            cursor: 'pointer',
                            transition: 'all 0.25s',
                            background: scanMethod === 'camera' ? 'var(--violet)' : 'transparent',
                            color: scanMethod === 'camera' ? '#fff' : 'var(--text-muted)',
                            boxShadow: scanMethod === 'camera' ? '0 4px 16px var(--violet-glow)' : 'none'
                          }}
                        >
                          <Camera size={16} />
                          Utiliser la caméra
                        </button>
                        <button 
                          onClick={() => setScanMethod('file')}
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.5rem',
                            padding: '0.75rem 1rem',
                            borderRadius: '1rem',
                            border: 'none',
                            fontWeight: 800,
                            fontSize: '0.85rem',
                            fontFamily: 'inherit',
                            cursor: 'pointer',
                            transition: 'all 0.25s',
                            background: scanMethod === 'file' ? 'var(--violet)' : 'transparent',
                            color: scanMethod === 'file' ? '#fff' : 'var(--text-muted)',
                            boxShadow: scanMethod === 'file' ? '0 4px 16px var(--violet-glow)' : 'none'
                          }}
                        >
                          <Upload size={16} />
                          Importer un fichier
                        </button>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.55rem', marginTop: '0.75rem', marginBottom: '0.9rem' }}>
                        <label style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.68rem 0.9rem',
                          borderRadius: '1rem',
                          border: expressMode ? '1.5px solid var(--emerald)' : '1px solid var(--border)',
                          background: expressMode ? 'rgba(16, 185, 129, 0.14)' : 'var(--bg-glass)',
                          color: expressMode ? 'var(--emerald)' : 'var(--text-main)',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: '0.8rem',
                          transition: 'all 0.2s ease'
                        }}>
                          <input
                            type="checkbox"
                            checked={expressMode}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setExpressMode(next);
                              if (next) setAutoScanNext(true);
                            }}
                            style={{ cursor: 'pointer', accentColor: 'var(--emerald)', width: 16, height: 16, flexShrink: 0 }}
                          />
                          <span>⚡ Mode Express Batch (Auto-save ≥ 90% sans quitter la caméra)</span>
                        </label>

                        <label style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.68rem 0.9rem',
                          borderRadius: '1rem',
                          border: autoScanNext ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                          background: autoScanNext ? 'var(--violet-soft)' : 'var(--bg-glass)',
                          color: autoScanNext ? 'var(--violet)' : 'var(--text-muted)',
                          cursor: 'pointer',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          transition: 'all 0.2s ease'
                        }}>
                          <input
                            type="checkbox"
                            checked={autoScanNext}
                            onChange={(e) => setAutoScanNext(e.target.checked)}
                            style={{ cursor: 'pointer', accentColor: 'var(--violet)', width: 16, height: 16, flexShrink: 0 }}
                          />
                          <span>Enchaînement Auto-Next après validation</span>
                        </label>
                      </div>
                      {/* Optional Manual Exam Selector Fallback (for sheets with damaged/missing QR) */}
                      {Array.isArray(exams) && exams.length > 0 && (
                        <div style={{ marginBottom: '0.9rem' }}>
                          <select
                            value={manualExamId}
                            onChange={(e) => setManualExamId(e.target.value)}
                            className="input-control"
                            style={{
                              width: '100%',
                              padding: '0.56rem 0.85rem',
                              borderRadius: '11px',
                              fontSize: '0.81rem',
                              fontWeight: 600,
                              background: 'var(--bg-glass)',
                              border: manualExamId ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                            }}
                          >
                            <option value="">Détection automatique par QR Code (Recommandé)</option>
                            {exams.map((ex) => (
                              <option key={ex.id} value={ex.id}>
                                Forcer l&apos;examen : {ex.name} ({ex.school})
                              </option>
                            ))}
                          </select>
                          {manualExamId && offlineExamReadyCount > 0 && (
                            <div style={{ marginTop: '0.35rem', fontSize: '0.72rem', fontWeight: 750, color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                              <CheckCircle2 size={13} />
                              <span>Prêt 100% hors-ligne ({offlineExamReadyCount} questions + classes en cache local)</span>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}

                  {scanMethod === 'camera' ? (
                    <SmartCameraScanner
                      onCapture={handleFile}
                      onCancel={() => { setExpressStatus(null); setScanMethod('file'); }}
                      activeExam={selectedManualExam || activeExam}
                      sessionCount={sessionRecords.length}
                      autoScanNext={autoScanNext}
                      expressMode={expressMode}
                      onToggleExpressMode={() => {
                        setExpressMode((v) => {
                          const next = !v;
                          if (next) setAutoScanNext(true);
                          if (!next) setExpressStatus(null);
                          return next;
                        });
                      }}
                      expressStatus={expressStatus}
                      onInspectLastExpress={handleInspectLastExpress}
                      onUndoLastExpress={handleUndoLastExpress}
                      resumeToken={cameraResumeToken}
                    />
                  ) : (
                    <div
                      onDrop={handleDrop} onDragOver={e => e.preventDefault()}
                      onClick={() => fileRef.current?.click()}
                      style={{ 
                        border: '2px dashed var(--border)', 
                        borderRadius: '1.5rem', 
                        padding: '3rem 1.5rem', 
                        textAlign: 'center', 
                        cursor: 'pointer', 
                        transition: 'all 0.25s', 
                        background: 'var(--bg-glass)',
                        position: 'relative',
                        overflow: 'hidden'
                      }}
                      onMouseEnter={e => { 
                        e.currentTarget.style.borderColor = 'var(--violet)'; 
                        e.currentTarget.style.background = 'var(--violet-soft)'; 
                      }}
                      onMouseLeave={e => { 
                        e.currentTarget.style.borderColor = 'var(--border)';  
                        e.currentTarget.style.background = 'var(--bg-glass)'; 
                      }}
                    >
                      <input ref={fileRef} type="file" accept="image/*" style={{ display:'none' }} onChange={e => handleFile(e.target.files[0])} />
                      <div style={{ 
                        width: 60, 
                        height: 60, 
                        borderRadius: '50%', 
                        background: 'var(--violet-soft)', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        margin: '0 auto 1.25rem',
                        border: '1.5px solid rgba(113, 109, 242, 0.15)'
                      }}>
                        <Upload size={24} color="var(--violet)" />
                      </div>
                      <h3 style={{ fontWeight: 800, marginBottom: '0.35rem', fontSize: '1.1rem', color: 'var(--text-main)', letterSpacing: '-0.01em' }}>
                        Sélectionner une photo
                      </h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.6, maxWidth: 380, margin: '0 auto' }}>
                        Faites glisser votre feuille de réponses ici ou cliquez pour parcourir vos dossiers.<br/>
                        <span style={{ color: 'var(--violet)', fontWeight: 700, fontSize: '0.78rem', marginTop: '0.5rem', display: 'inline-block' }}>
                          ⚡ Identification automatique par QR Code
                        </span>
                      </p>
                    </div>
                  )}

                  {/* Pro Tips (2x2 Bento Cards) */}
                  <div style={{ marginTop: '2rem' }}>
                    <h4 style={{ fontWeight: 800, fontSize: '0.82rem', marginBottom: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                      💡 Conseils pour un scan optimal :
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
                      {[
                        ['💡','Éclairage homogène','Évitez les ombres portées et les reflets directs sur la feuille.'],
                        ['📐','Cadrage parallèle','Tenez votre caméra bien parallèle et au-dessus de la feuille.'],
                        ['🖊️','Remplissage complet','Remplissez entièrement les cercles de réponses au stylo noir ou bleu.'],
                        ['📷','Repères visibles','Les 4 repères carrés aux coins de la feuille doivent être parfaitement visibles.'],
                      ].map(([ic,t,d]) => (
                        <div key={t} style={{ display: 'flex', gap: '0.75rem', padding: '0.85rem 1rem', background: 'var(--bg-glass)', borderRadius: '1rem', border: '1px solid var(--border)' }}>
                          <span style={{ fontSize: '1.2rem', flexShrink: 0, marginTop: '0.05rem' }}>{ic}</span>
                          <div>
                            <p style={{ fontWeight: 800, fontSize: '0.83rem', marginBottom: '0.15rem', color: 'var(--text-main)' }}>{t}</p>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.76rem', lineHeight: 1.45, margin: 0 }}>{d}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── SCANNING PHASE ── */}
          {phase === 'scanning' && (
            <div style={{ textAlign: 'center', padding: '2.5rem 0', maxWidth: 440, margin: '0 auto' }}>
              {imagePreview && (
                <div style={{ position: 'relative', display: 'inline-block', marginBottom: '2rem', borderRadius: '1.5rem', overflow: 'hidden', border: '1px solid var(--border)', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
                  <img src={imagePreview} alt="scan" style={{ maxHeight: 250, maxWidth: '100%', objectFit: 'contain', display: 'block' }} />
                  {/* Glowing futuristic scanning beam */}
                  <div style={{
                    position: 'absolute', left: 0, right: 0, height: '3px',
                    background: 'linear-gradient(90deg, transparent, var(--violet), transparent)',
                    boxShadow: '0 0 16px var(--violet)',
                    animation: 'scanBeam 1.8s ease-in-out infinite'
                  }} />
                </div>
              )}
              
              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', position: 'relative', width: 80, height: 80, marginBottom: '1.5rem' }}>
                <svg viewBox="0 0 72 72" style={{ position: 'absolute', inset: 0, animation: 'spin 1.2s linear infinite' }}>
                  <circle cx="36" cy="36" r="30" fill="none" stroke="var(--violet)" strokeWidth="3.5" strokeDasharray="60 100" strokeLinecap="round"/>
                </svg>
                <BrainCircuit size={32} color="var(--violet)" />
              </div>
              <h3 style={{ fontWeight: 900, fontSize: '1.3rem', letterSpacing: '-0.02em', marginBottom: '0.5rem' }}>Analyse OMR intelligente…</h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '2.25rem', lineHeight: 1.5 }}>L'IA calibre la feuille et extrait les réponses détectées.</p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {[
                  'Traitement numérique & contraste',
                  "Lecture du QR Code & identification QCM",
                  'Extraction des réponses cochées',
                ].map((step, i) => (
                  <div key={step} style={{
                    display: 'flex', alignItems: 'center', gap: '0.85rem',
                    padding: '0.75rem 1.1rem', borderRadius: '1rem',
                    background: scanStep > i ? 'var(--emerald-soft)' : 'var(--bg-glass)',
                    border: `1px solid ${scanStep > i ? 'rgba(16, 185, 129, 0.2)' : 'var(--border)'}`,
                    transition: 'all 0.3s ease',
                  }}>
                    {scanStep > i
                      ? <CheckCircle2 size={16} color="var(--emerald)" style={{ flexShrink: 0 }} />
                      : <Loader2 size={16} color="var(--violet)" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }} />}
                    <span style={{ fontSize: '0.85rem', color: scanStep > i ? 'var(--emerald)' : 'var(--text-muted)', fontWeight: scanStep > i ? 700 : 500 }}>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── VERIFY PHASE (Interactive Dual Studio: Dewarped Clickable Sheet + Filtered Grid) ── */}
          {phase === 'verify' && activeExam && (
            <div style={{ maxWidth: 1040, margin: '0 auto' }}>
              {/* Status Banner + Engine Telemetry + Action Tools */}
              <div
                style={{
                  padding: isMobile ? '0.9rem 1rem' : '1rem 1.25rem',
                  borderRadius: '15px',
                  marginBottom: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  background: ambiguousCount > 0 ? 'var(--warning-soft)' : 'var(--emerald-soft)',
                  border: `1px solid ${ambiguousCount > 0 ? 'rgba(245, 158, 11, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
                    {ambiguousCount > 0 ? (
                      <AlertCircle size={20} color="var(--warning)" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <CheckCircle2 size={20} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                    )}
                    <div>
                      <h4 style={{ fontWeight: 700, fontSize: '0.95rem', margin: 0, color: 'var(--text-main)' }}>
                        {ambiguousCount > 0
                          ? `${ambiguousCount} question${ambiguousCount > 1 ? 's' : ''} à vérifier${multipleCount > 0 ? ` (dont ${multipleCount} double coche)` : ''}`
                          : `Lecture optique haute précision (${Math.round((scanMeta?.avgConfidence || 0.95) * 100)}%)`}
                      </h4>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.3rem', fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                        <span>
                          Calibrage :{' '}
                          {scanMeta?.alignmentMethod === '4-anchors'
                            ? '4 repères verrouillés ✓'
                            : scanMeta?.alignmentMethod === '3-anchors-reconstructed'
                              ? '3 repères + 4e calculé'
                              : scanMeta?.alignmentMethod === 'manual-4-corners'
                                ? 'Calibrage manuel ✓'
                                : scanMeta?.alignmentMethod === 'qr-homography'
                                  ? 'Homographie QR'
                                  : 'Standard'}
                        </span>
                        {scanMeta?.wasRotated180 && <span>· Pivoté 180° auto ✓</span>}
                        {scanMeta?.layoutVersion && (
                          <span>· Grille {scanMeta.layoutVersion.toUpperCase()} ({scanMeta.optionCount || 5} choix)</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Pro Tools: Hybrid Gemini Vision + Manual 4-Corner Adjuster */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleAiVerifyGrid}
                      disabled={aiVerifying || !scanMeta?.gridCropDataUrl}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.42rem 0.78rem',
                        borderRadius: '9px',
                        border: 'none',
                        background: 'linear-gradient(135deg, #4f46e5 0%, #0f766e 100%)',
                        color: '#fff',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: aiVerifying ? 'wait' : 'pointer',
                      }}
                    >
                      {aiVerifying ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                      <span>{aiVerifying ? 'Audit IA...' : 'Vérifier via Gemini Vision'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowCornerAdjuster(true)}
                      disabled={!imagePreview}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.42rem 0.75rem',
                        borderRadius: '9px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Crosshair size={13} />
                      <span>Ajuster 4 coins</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowScoringModal(true)}
                      title="Modifier le barème de ce QCM (+points / pénalité d'erreur)"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.42rem 0.75rem',
                        borderRadius: '9px',
                        border: '1px solid rgba(99, 102, 241, 0.35)',
                        background: 'rgba(99, 102, 241, 0.1)',
                        color: 'var(--violet)',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <Scale size={13} />
                      <span>{formatScoringRule(rules, { compact: true })}</span>
                    </button>
                  </div>
                </div>

                {aiNotice && (
                  <div style={{ fontSize: '0.77rem', fontWeight: 600, color: aiNotice.startsWith('Erreur') ? 'var(--danger)' : '#0f766e', paddingTop: '0.2rem' }}>
                    {aiNotice}
                  </div>
                )}
              </div>

              {/* Exam + Student Compact Strip + 3-Way Filter Pills */}
              <div className="exam-banner" style={{ marginBottom: '1rem', padding: isMobile ? '0.85rem 0.95rem' : '0.9rem 1.15rem' }}>
                <div className="exam-banner-left" style={{ width: isMobile ? '100%' : 'auto' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--violet)', letterSpacing: '0.08em' }}>
                      Examen · {Q} questions
                    </span>
                    {liveVerifyScored !== null && (
                      <span style={{
                        fontSize: '0.74rem',
                        fontWeight: 900,
                        padding: '0.18rem 0.6rem',
                        borderRadius: 99,
                        background: liveVerifyScored.note20 >= 10 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.12)',
                        color: liveVerifyScored.note20 >= 10 ? 'var(--emerald)' : 'var(--danger)',
                        fontVariantNumeric: 'tabular-nums',
                      }}>
                        Aperçu : {Math.abs(liveVerifyScored.max - 20) > 0.001 ? `${liveVerifyScored.pts}/${liveVerifyScored.max} → ` : ''}{liveVerifyScored.note20.toFixed(2)} / 20
                      </span>
                    )}
                  </div>
                  <h3 style={{ fontWeight: 700, fontSize: isMobile ? '0.98rem' : '1.05rem', margin: '3px 0 0', color: 'var(--text-main)' }}>
                    {activeExam.name}
                  </h3>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', margin: '2px 0 0' }}>
                    {activeExam.school}{activeExam.year ? ` · ${activeExam.year}` : ''}
                    {scannedStudent ? ` · Élève : ${scannedStudent.name || scannedStudent.massarCode}${scannedStudent.className ? ` (${scannedStudent.className})` : ''}` : ''}
                  </p>
                </div>

                {/* Instant Filter Pills: Tout / Douteuses / Vides */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
                  {[
                    { id: 'all', label: `Tout (${scanned.length})`, tone: 'violet' },
                    { id: 'flagged', label: `Douteuses (${ambiguousCount})`, tone: ambiguousCount > 0 ? 'warning' : 'neutral' },
                    { id: 'empty', label: `Vides (${emptyScanCount})`, tone: 'neutral' },
                  ].map((f) => {
                    const active = verifyFilter === f.id;
                    const activeBorder = f.tone === 'warning' ? 'var(--warning)' : 'var(--violet)';
                    const activeBg = f.tone === 'warning' ? 'var(--warning-soft)' : 'var(--violet-soft)';
                    const activeCol = f.tone === 'warning' ? 'var(--warning)' : 'var(--violet)';
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setVerifyFilter(f.id)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.28rem',
                          padding: isMobile ? '0.4rem 0.68rem' : '0.38rem 0.72rem',
                          borderRadius: '99px',
                          border: active ? `1.5px solid ${activeBorder}` : '1px solid var(--border)',
                          background: active ? activeBg : 'var(--bg-card)',
                          color: active ? activeCol : 'var(--text-muted)',
                          fontSize: '0.73rem',
                          fontWeight: 750,
                          cursor: 'pointer',
                        }}
                      >
                        {f.id === 'flagged' && <Filter size={12} />}
                        <span>{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dual-Pane Interactive Studio (Desktop) | Tabbed (Mobile) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: !isMobile && scanMeta?.dewarpedDataUrl ? '1fr 1.05fr' : '1fr',
                  gap: '1rem',
                  alignItems: 'start',
                  paddingBottom: isMobile ? '5.5rem' : 0,
                }}
              >
                {(!isMobile || verifyMobileTab === 'sheet') && scanMeta?.dewarpedDataUrl && (
                  <VerifySheetOverlay
                    dewarpedDataUrl={scanMeta.dewarpedDataUrl}
                    scanned={scanned}
                    canonicalW={scanMeta.canonicalWidth}
                    canonicalH={scanMeta.canonicalHeight}
                    onToggleBubble={handleVerifyChange}
                    choices={CHOICES.slice(0, scanMeta?.optionCount === 4 ? 4 : 5)}
                    isMobile={isMobile}
                  />
                )}

                {(!isMobile || verifyMobileTab === 'list') && (
                  <VerifyGrid
                    scanned={scanned}
                    questions={questions}
                    activeExam={activeExam}
                    schoolBranding={schoolBranding}
                    onChange={handleVerifyChange}
                    isMobile={isMobile}
                    filterMode={verifyFilter}
                    choices={CHOICES.slice(0, scanMeta?.optionCount === 4 ? 4 : 5)}
                  />
                )}
              </div>

              {/* Desktop Action Row | Mobile Sticky One-Hand Bottom-Sheet Dock */}
              {isMobile ? (
                <div
                  style={{
                    position: 'fixed',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    zIndex: 80,
                    background: isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    borderTop: '1px solid var(--border)',
                    boxShadow: '0 -10px 30px rgba(0, 0, 0, 0.14)',
                    padding: '0.6rem 0.85rem calc(env(safe-area-inset-bottom, 0px) + 0.7rem)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  {scanMeta?.dewarpedDataUrl && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 3, borderRadius: 11, background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
                      <button
                        type="button"
                        onClick={() => setVerifyMobileTab('list')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          padding: '0.42rem 0.6rem',
                          borderRadius: 8,
                          border: 'none',
                          background: verifyMobileTab === 'list' ? 'var(--violet)' : 'transparent',
                          color: verifyMobileTab === 'list' ? '#fff' : 'var(--text-muted)',
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        <ListChecks size={14} /> Liste ({verifyFilter === 'flagged' ? ambiguousCount : verifyFilter === 'empty' ? emptyScanCount : scanned.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerifyMobileTab('sheet')}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          padding: '0.42rem 0.6rem',
                          borderRadius: 8,
                          border: 'none',
                          background: verifyMobileTab === 'sheet' ? 'var(--violet)' : 'transparent',
                          color: verifyMobileTab === 'sheet' ? '#fff' : 'var(--text-muted)',
                          fontSize: '0.76rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        <FileImage size={14} /> Feuille A4 (Zoom)
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '0.55rem', width: '100%' }}>
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={reset}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem',
                        borderRadius: '12px',
                        padding: '0.72rem 0.85rem',
                        fontWeight: 750,
                        fontSize: '0.82rem',
                        flex: 1,
                      }}
                    >
                      <RotateCcw size={15} /> Rescanner
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={handleConfirmVerify}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        padding: '0.72rem 1.1rem',
                        borderRadius: '12px',
                        background: 'var(--emerald)',
                        color: '#fff',
                        fontWeight: 850,
                        fontSize: '0.84rem',
                        boxShadow: '0 6px 18px rgba(16, 185, 129, 0.28)',
                        flex: 2,
                      }}
                    >
                      <Check size={16} strokeWidth={2.5} />
                      <span>
                        {autoScanNext || expressMode
                          ? `Valider & Suivant ⚡${liveVerifyNote20 !== null ? ` (${liveVerifyNote20.toFixed(1)})` : ''}`
                          : `Valider${liveVerifyNote20 !== null ? ` (${liveVerifyNote20.toFixed(1)}/20)` : ''}`}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className="actions-row"
                  style={{
                    display: 'flex',
                    gap: '0.75rem',
                    marginTop: '1.25rem',
                    justifyContent: 'flex-end',
                    width: '100%',
                  }}
                >
                  <button type="button" className="btn-outline" onClick={reset} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderRadius: '0.875rem' }}>
                    <RotateCcw size={15} /> Rescanner
                  </button>
                  <button type="button" className="btn" onClick={handleConfirmVerify} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1.8rem', borderRadius: '0.875rem', background: 'var(--emerald)', boxShadow: '0 4px 14px rgba(16, 185, 129, 0.2)' }}>
                    <Check size={16} strokeWidth={2.5} /> {autoScanNext || expressMode ? 'Valider & Passer à la suivante ⚡' : 'Confirmer & Calculer la note'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── RESULTS PHASE ── */}
          {phase === 'results' && score && activeExam && (
            <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
              
              {/* Student identification banner */}
              {scannedStudent && (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(124, 58, 237, 0.12), rgba(16, 185, 129, 0.12))',
                  border: '1px solid rgba(124, 58, 237, 0.3)',
                  borderRadius: '1.25rem',
                  padding: '1.1rem 1.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  boxShadow: '0 8px 24px rgba(124, 58, 237, 0.08)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: '50%',
                      background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                      color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontWeight: 900, fontSize: '1.2rem', boxShadow: '0 4px 12px var(--violet-glow)'
                    }}>
                      {(scannedStudent.name || 'E')[0]}
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--violet)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Élève identifié automatiquement par QR Code
                      </div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>
                        {(scannedStudent.name && !scannedStudent.name.startsWith('Élève (')) ? scannedStudent.name : 'Élève'} {scannedStudent.massarCode ? `(${scannedStudent.massarCode})` : ''}
                      </div>
                      {assignedClassName && (
                        <div style={{ fontSize: '0.82rem', color: 'var(--emerald)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '0.2rem' }}>
                          <CheckCircle2 size={14} /> Note attribuée et enregistrée automatiquement dans le carnet de classe : <strong>{assignedClassName}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                  <span style={{
                    padding: '0.4rem 0.85rem', borderRadius: '20px',
                    background: 'rgba(16, 185, 129, 0.15)', color: 'var(--emerald)',
                    fontWeight: 800, fontSize: '0.82rem', border: '1px solid rgba(16, 185, 129, 0.3)'
                  }}>
                    Attribution Automatique ✓
                  </span>
                </div>
              )}

              {/* Bento Grid Scorecard */}
              <div className="scorecard-bento-grid">
                
                {/* Main Bento Cell: Score Circle Gauge */}
                <div className="bento-score-main" style={{
                  background: isDark 
                    ? 'radial-gradient(circle at top right, rgba(113, 109, 242, 0.1), rgba(24, 24, 27, 0.7))'
                    : 'radial-gradient(circle at top right, rgba(113, 109, 242, 0.04), #ffffff)',
                  border: '1px solid var(--border)',
                  borderRadius: '2rem',
                  padding: '2rem',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  overflow: 'hidden',
                  boxShadow: 'var(--shadow-card)',
                  textAlign: 'center'
                }}>
                  {/* Glowing aura */}
                  <div style={{
                    position: 'absolute',
                    top: '-20%',
                    right: '-20%',
                    width: '180px',
                    height: '180px',
                    background: score.pct >= 70 ? 'var(--emerald-soft)' : score.pct >= 50 ? 'var(--warning-soft)' : 'var(--danger-soft)',
                    filter: 'blur(50px)',
                    borderRadius: '50%',
                    pointerEvents: 'none'
                  }} />

                  <p style={{ 
                    color: 'var(--text-muted)', 
                    fontSize: '0.75rem', 
                    fontWeight: 800, 
                    textTransform: 'uppercase', 
                    letterSpacing: '0.15em', 
                    marginBottom: '1rem',
                    position: 'relative',
                    zIndex: 2
                  }}>
                    Note obtenue
                  </p>

                  {/* Circular Gauge */}
                  <div style={{ position: 'relative', width: 140, height: 140, display: 'flex', alignItems: 'center', justifycontent: 'center', marginBottom: '1.25rem', zIndex: 2 }}>
                    <svg width="140" height="140" viewBox="0 0 100 100" style={{ transform: 'rotate(-90deg)' }}>
                      {/* Background circle */}
                      <circle 
                        cx="50" 
                        cy="50" 
                        r="42" 
                        fill="none" 
                        stroke={isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)'} 
                        strokeWidth="7" 
                      />
                      {/* Progress circle */}
                      <circle 
                        cx="50" 
                        cy="50" 
                        r="42" 
                        fill="none" 
                        stroke={score.pct >= 70 ? 'var(--emerald)' : score.pct >= 50 ? 'var(--warning)' : 'var(--danger)'} 
                        strokeWidth="8" 
                        strokeDasharray="263.89" 
                        strokeDashoffset={263.89 - (263.89 * Math.max(0, Math.min(100, score.pct))) / 100} 
                        strokeLinecap="round" 
                        style={{ 
                          transition: 'stroke-dashoffset 1.5s cubic-bezier(0.4, 0, 0.2, 1)',
                          filter: `drop-shadow(0 0 8px ${score.pct >= 70 ? 'rgba(16,185,129,0.3)' : score.pct >= 50 ? 'rgba(245,158,11,0.3)' : 'rgba(239,68,68,0.3)'})`
                        }}
                      />
                    </svg>
                    
                    {/* Score value in the center */}
                    <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                      <span style={{ 
                        fontSize: '2rem', 
                        fontWeight: 900, 
                        color: score.pct >= 70 ? 'var(--emerald)' : score.pct >= 50 ? 'var(--warning)' : 'var(--danger)',
                        lineHeight: 1
                      }}>
                        {(score.note20 !== undefined ? score.note20 : ((score.pts / (score.max || Q || 1)) * 20)).toFixed(2)}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', fontWeight: 600, marginTop: '2px' }}>
                        sur 20
                      </span>
                    </div>
                  </div>

                  {/* Score details */}
                  <div style={{ zIndex: 2 }}>
                    <p style={{ color: 'var(--text-main)', fontSize: '0.95rem', fontWeight: 800, margin: 0 }}>
                      Score : {score.pts.toFixed(2)} / {Number(score.max ?? Q).toFixed(2).replace(/\.00$/, '')} pts
                    </p>
                    <p style={{ color: 'var(--text-subtle)', fontSize: '0.78rem', marginTop: '0.25rem', margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                      <span>Pénalités : -{score.neg.toFixed(2)} pts</span>
                      <span style={{ opacity: 0.3 }}>•</span>
                      <span>Faux : {wrongCount}</span>
                    </p>
                  </div>
                </div>

                {/* Sub-grid of stats bento cells */}
                <div className="bento-stats-subgrid">
                  
                  {/* Correct Answers Card */}
                  <div className="bento-card-stat" style={{
                    background: isDark ? 'rgba(16, 185, 129, 0.04)' : 'rgba(16, 185, 129, 0.02)',
                    border: '1px solid rgba(16, 185, 129, 0.12)',
                    borderRadius: '1.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--shadow-card)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--emerald)', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Correctes</span>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(16, 185, 129, 0.1)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Check size={14} strokeWidth={3} />
                      </div>
                    </div>
                    <div style={{ marginTop: '1rem' }}>
                      <h3 style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--emerald)', margin: 0 }}>{correctCount}</h3>
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', margin: '0.15rem 0 0 0', fontWeight: 500 }}>
                        {((correctCount / Q) * 100).toFixed(0)}% des questions lues
                      </p>
                    </div>
                  </div>

                  {/* Wrong Answers Card */}
                  <div className="bento-card-stat" style={{
                    background: isDark ? 'rgba(239, 68, 68, 0.04)' : 'rgba(239, 68, 68, 0.02)',
                    border: '1px solid rgba(239, 68, 68, 0.12)',
                    borderRadius: '1.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--shadow-card)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--danger)', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Fausses</span>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <XCircle size={14} />
                      </div>
                    </div>
                    <div style={{ marginTop: '1rem' }}>
                      <h3 style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--danger)', margin: 0 }}>{wrongCount}</h3>
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', margin: '0.15rem 0 0 0', fontWeight: 500 }}>
                        {((wrongCount / Q) * 100).toFixed(0)}% des questions lues
                      </p>
                    </div>
                  </div>

                  {/* Empty Answers Card */}
                  <div className="bento-card-stat" style={{
                    background: 'var(--bg-glass)',
                    border: '1px solid var(--border)',
                    borderRadius: '1.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--shadow-card)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Vides</span>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <AlertCircle size={14} />
                      </div>
                    </div>
                    <div style={{ marginTop: '1rem' }}>
                      <h3 style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--text-main)', margin: 0 }}>{Q - correctCount - wrongCount}</h3>
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-subtle)', margin: '0.15rem 0 0 0', fontWeight: 500 }}>
                        Sans pénalité appliquée
                      </p>
                    </div>
                  </div>

                  {/* Rules / Scale Card */}
                  <div className="bento-card-stat" style={{
                    background: 'rgba(255, 255, 255, 0.015)',
                    border: '1px solid var(--border)',
                    borderRadius: '1.5rem',
                    padding: '1.25rem',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--shadow-card)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Barème</span>
                      <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <TrendingUp size={14} />
                      </div>
                    </div>
                    <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Correcte :</span>
                        <span style={{ color: 'var(--emerald)' }}>+{rules.correct} pt</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Fausse :</span>
                        <span style={{ color: 'var(--danger)' }}>{rules.wrong} pt</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Vide :</span>
                        <span>{rules.empty === 0 ? '0' : rules.empty} pt</span>
                      </div>
                      {hasCustomPerQuestion && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--violet)', marginTop: '0.15rem' }}>
                          • Pondérations par question actives
                        </div>
                      )}
                    </div>
                  </div>

                </div>
              </div>

              {/* SRS Reminder Card */}
              {wrongCount > 0 && (
                <div className="srs-reminder-card-futuristic" style={{
                  padding: '1.5rem',
                  background: isDark
                    ? 'linear-gradient(135deg, rgba(113, 109, 242, 0.15) 0%, rgba(24, 24, 27, 0.8) 100%)'
                    : 'linear-gradient(135deg, rgba(113, 109, 242, 0.06) 0%, #ffffff 100%)',
                  border: '1px solid rgba(113, 109, 242, 0.25)',
                  borderRadius: '2rem',
                  display: 'flex',
                  flexDirection: isMobile ? 'column' : 'row',
                  justifyContent: 'space-between',
                  alignItems: isMobile ? 'stretch' : 'center',
                  gap: '1.25rem',
                  boxShadow: 'var(--shadow-card)',
                  position: 'relative',
                  overflow: 'hidden'
                }}>
                  {/* Subtle blur background icon decoration */}
                  <div style={{
                    position: 'absolute',
                    right: '-5%',
                    bottom: '-15%',
                    opacity: 0.06,
                    color: 'var(--violet)',
                    pointerEvents: 'none'
                  }}>
                    <BrainCircuit size={120} />
                  </div>

                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    <div style={{ 
                      width: 48, 
                      height: 48, 
                      borderRadius: '1rem', 
                      background: 'var(--violet-soft)', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      flexShrink: 0,
                      boxShadow: '0 4px 12px rgba(113, 109, 242, 0.15)'
                    }}>
                      <BrainCircuit size={22} color="var(--violet)" />
                    </div>
                    <div>
                      <h4 style={{ fontWeight: 800, fontSize: '0.98rem', margin: 0, color: 'var(--text-main)' }}>Planification SRS Activée</h4>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0.35rem 0 0 0', lineHeight: 1.5 }}>
                        Les <strong>{wrongCount} questions incorrectes</strong> ont été injectées dans votre cycle d'apprentissage personnalisé pour révision.
                      </p>
                    </div>
                  </div>
                  <button 
                    className="btn" 
                    onClick={() => navigate(`/study?exam=${activeExam.id}`)} 
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      gap: '0.5rem', 
                      fontSize: '0.85rem', 
                      fontWeight: 800, 
                      whiteSpace: 'nowrap', 
                      padding: '0.75rem 1.5rem', 
                      borderRadius: '1rem',
                      background: 'var(--violet)',
                      boxShadow: '0 4px 14px var(--violet-glow)'
                    }}
                  >
                    <Zap size={14} /> Lancer la révision
                  </button>
                </div>
              )}

              {/* Tab Selector & Corrections List */}
              <div style={{ 
                background: 'var(--bg-card)', 
                border: '1px solid var(--border)', 
                borderRadius: '2rem', 
                padding: isMobile ? '1rem' : '1.5rem',
                boxShadow: 'var(--shadow-card)' 
              }}>
                <div className="results-tabs-wrapper" style={{ marginBottom: '1.5rem' }}>
                  <div className="results-tabs-container" style={{ 
                    display: 'flex', 
                    gap: '0.4rem', 
                    background: 'var(--bg-glass)', 
                    padding: '0.3rem', 
                    borderRadius: '1.25rem',
                    border: '1px solid var(--border)',
                    width: '100%'
                  }}>
                    {[
                      { id: 'list', label: isMobile ? 'Correction' : 'Feuille de Correction', icon: <CheckCircle2 size={15}/> },
                      { id: 'overlay', label: isMobile ? 'Copie AR' : 'Copie Numérisée (AR)', icon: <Camera size={15}/> },
                      { id: 'diagnostic', label: isMobile ? 'Analyse' : 'Analyse Thématique', icon: <TrendingUp size={15}/> }
                    ].map(t => (
                      <button 
                        key={t.id} 
                        onClick={() => setResultsTab(t.id)}
                        className="results-tab-button"
                        style={{ 
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: isMobile ? '0.3rem' : '0.5rem',
                          padding: isMobile ? '0.6rem 0.4rem' : '0.75rem 1rem',
                          borderRadius: '1rem',
                          border: 'none',
                          cursor: 'pointer',
                          fontWeight: 800,
                          fontSize: isMobile ? '0.75rem' : '0.85rem',
                          fontFamily: 'inherit',
                          transition: 'all 0.25s',
                          background: resultsTab === t.id ? 'var(--violet)' : 'transparent',
                          color: resultsTab === t.id ? '#fff' : 'var(--text-muted)',
                          boxShadow: resultsTab === t.id ? '0 4px 12px var(--violet-glow)' : 'none'
                        }}
                      >
                        {t.icon}
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {resultsTab === 'overlay' && (
                  <div style={{ padding: '0.25rem 0' }}>
                    <ARCopyOverlay
                      imagePreview={imagePreview}
                      dewarpedDataUrl={scanMeta?.dewarpedDataUrl}
                      canonicalW={scanMeta?.canonicalWidth}
                      canonicalH={scanMeta?.canonicalHeight}
                      corrected={corrected}
                    />
                  </div>
                )}

                {resultsTab === 'list' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', maxHeight: 440, overflowY: 'auto', paddingRight: '6px' }}>
                    {corrected.map(row => <ResultRow key={row.q} row={row} />)}
                  </div>
                )}

                {resultsTab === 'diagnostic' && (
                  <div style={{ maxHeight: 440, overflowY: 'auto' }}>
                    <DiagnosticReport corrected={corrected} exam={activeExam} onClose={() => {}} />
                  </div>
                )}
              </div>

              {/* Action Buttons Row */}
              <div className="results-actions-row-modern" style={{
                display: 'flex',
                gap: '0.75rem',
                marginTop: '1.5rem',
                justifyContent: isMobile ? 'stretch' : 'flex-end',
                width: '100%'
              }}>
                <button 
                  className="btn-outline" 
                  onClick={reset} 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.5rem', 
                    padding: '0.85rem 1.5rem', 
                    borderRadius: '1.1rem', 
                    flex: isMobile ? 1 : 'none', 
                    fontSize: '0.88rem',
                    fontWeight: 700
                  }}
                >
                  <RotateCcw size={16} /> {isMobile ? 'Recommencer' : 'Scanner une autre copie'}
                </button>
                <button 
                  className="btn" 
                  onClick={handlePrintReport} 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center',
                    gap: '0.5rem', 
                    padding: '0.85rem 2rem', 
                    borderRadius: '1.1rem',
                    fontWeight: 800,
                    flex: isMobile ? 2 : 'none',
                    fontSize: '0.88rem'
                  }}
                >
                  <Printer size={16} /> {isMobile ? 'Rapport PDF' : 'Télécharger le Rapport PDF'}
                </button>
                {!isMobile && (
                  <button 
                    className="btn-outline" 
                    onClick={() => navigate('/dashboard')} 
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      padding: '0.85rem', 
                      borderRadius: '1.1rem', 
                      width: 46, 
                      height: 46, 
                      flexShrink: 0 
                    }}
                    title="Retour à l'accueil"
                  >
                    <Home size={18} />
                  </button>
                )}
              </div>

            </div>
          )}

        </div>

        {/* ── Live Batch Class Grading Session & Item Analysis Panel ── */}
        {sessionRecords.length > 0 && (
          <OMRBatchSessionPanel
            sessionRecords={sessionRecords}
            onRemoveRecord={(id) => setSessionRecords((prev) => prev.filter((r) => r.id !== id))}
            onClearSession={() => setSessionRecords([])}
            isMobile={isMobile}
          />
        )}
      </div>

      {/* ── Manual 4-Corner Perspective Adjuster Modal ── */}
      {showCornerAdjuster && imagePreview && (
        <OMRCornerAdjusterModal
          imagePreview={imagePreview}
          initialCorners={scanMeta?.detectedCorners}
          applying={recalibrating}
          onApply={handleApplyManualCorners}
          onClose={() => setShowCornerAdjuster(false)}
        />
      )}

      {/* ── Live QCM Scoring & Per-Question Barème Editor Modal ── */}
      {showScoringModal && activeExam && (
        <QcmScoringModal
          exam={activeExam}
          schoolBranding={schoolBranding}
          onClose={() => setShowScoringModal(false)}
          onSave={async (nextScoring, nextQuestions = null) => {
            const updatedExamObj = {
              ...activeExam,
              scoring: nextScoring,
              ...(Array.isArray(nextQuestions) ? { questions: nextQuestions } : {}),
            };
            setActiveExam(updatedExamObj);

            // Update offline cache immediately
            try {
              localStorage.setItem(
                `${EXAM_QS_PREFIX}${updatedExamObj.id}`,
                JSON.stringify({ scoring: updatedExamObj.scoring, questions: updatedExamObj.questions || [] })
              );
            } catch {}

            // Immediately recalculate Results if currently on Results screen!
            if (phase === 'results' && scanned.length > 0) {
              const rescore = scoreQcmAnswers(updatedExamObj, scanned, schoolBranding);
              const nextRows = rescore.rows.map((r, idx) => ({
                ...r,
                coords: scanned[idx]?.coords,
                canonicalCoords: scanned[idx]?.canonicalCoords,
              }));
              setCorrected(nextRows);
              setScore({
                pts: rescore.pts,
                neg: rescore.neg,
                max: rescore.max,
                pct: rescore.pct,
                note20: rescore.note20,
                hasOverrides: rescore.hasOverrides,
              });
              // Refresh latest batch session entry for this copy
              setSessionRecords((prev) => {
                if (prev.length === 0) return prev;
                const [first, ...rest] = prev;
                if (first.examName !== updatedExamObj.name) return prev;
                return [
                  {
                    ...first,
                    pts: rescore.pts,
                    max: rescore.max,
                    note20: rescore.note20,
                    correctCount: rescore.correctCount,
                    wrongCount: rescore.wrongCount,
                    emptyCount: rescore.emptyCount,
                    rows: nextRows,
                  },
                  ...rest,
                ];
              });
            }

            if (updateExamDetails && activeExam?.id) {
              try {
                const patch = {
                  scoring: nextScoring,
                  ...(Array.isArray(nextQuestions) ? { questions: nextQuestions } : {}),
                };
                await updateExamDetails(activeExam.id, patch);
              } catch (err) {
                console.warn('Could not persist exam scoring from OMR scanner:', err);
              }
            }
          }}
        />
      )}
      <style>{`
        @keyframes scanBeam {
          0% { top: 0%; opacity: 0.3; }
          50% { top: 100%; opacity: 1; }
          100% { top: 0%; opacity: 0.3; }
        }

        /* Responsive stepper wizard */
        @media (max-width: 768px) {
          .stepper-container {
            padding: 0.6rem 0.8rem !important;
            border-radius: 1rem !important;
          }
          .step-item {
            gap: 0.25rem !important;
          }
          .step-label {
            display: none;
          }
          .step-label.active {
            display: inline;
            font-size: 0.75rem !important;
          }
          .step-line {
            margin-left: 0.4rem !important;
            margin-right: 0.4rem !important;
            min-width: 8px !important;
          }
        }

        /* Responsive Scorecard Header (legacy class cleanups) */
        .scorecard-header {
          display: none;
        }

        /* 2026 Bento grid layouts */
        .scorecard-bento-grid {
          display: grid;
          grid-template-columns: 1fr 1.25fr;
          gap: 1.5rem;
          width: 100%;
        }
        @media (max-width: 768px) {
          .scorecard-bento-grid {
            grid-template-columns: 1fr;
            gap: 1rem;
          }
        }

        .bento-stats-subgrid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          grid-template-rows: 1fr 1fr;
          gap: 0.75rem;
        }
        @media (max-width: 480px) {
          .bento-stats-subgrid {
            grid-template-columns: 1fr 1fr;
            gap: 0.6rem;
          }
          .bento-card-stat {
            padding: 0.9rem !important;
            border-radius: 1.15rem !important;
          }
        }

        .bento-card-stat {
          transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), border-color 0.25s ease, box-shadow 0.25s ease;
        }
        .bento-card-stat:hover {
          transform: translateY(-2px);
          border-color: rgba(113, 109, 242, 0.2) !important;
          box-shadow: 0 8px 20px rgba(0,0,0,0.03) !important;
        }

        .result-row-card-2026 {
          transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .result-row-card-2026:hover {
          transform: translateX(3px);
          box-shadow: 0 4px 12px rgba(0,0,0,0.02) !important;
        }

        /* Responsive Exam Banner in Verify */
        .exam-banner {
          background: rgba(255, 255, 255, 0.01); 
          border: 1px solid var(--border); 
          border-radius: 1.25rem; 
          padding: 1.25rem 1.5rem; 
          margin-bottom: 1.75rem; 
          display: flex; 
          justify-content: space-between; 
          align-items: center;
          gap: 1rem;
        }
        .exam-banner-left {
          text-align: left;
        }
        .exam-banner-right {
          text-align: right;
          flex-shrink: 0;
        }
        @media (max-width: 480px) {
          .exam-banner {
            flex-direction: column;
            align-items: flex-start;
            padding: 1rem;
          }
          .exam-banner-right {
            text-align: left;
            margin-top: 0.25rem;
          }
        }

        /* Responsive Action Row Buttons */
        .actions-row {
          display: flex;
          gap: 0.85rem;
          margin-top: 2.5rem;
          justify-content: flex-end;
          flex-wrap: wrap;
        }
        @media (max-width: 600px) {
          .actions-row {
            flex-direction: column;
            align-items: stretch;
            width: 100%;
          }
          .actions-row button {
            width: 100%;
            justify-content: center;
          }
        }

        /* Results Tab responsiveness */
        .results-tabs-wrapper {
          display: flex;
          align-items: center;
        }
        .results-tabs-container {
          display: flex;
          gap: 0.3rem;
          background: rgba(255, 255, 255, 0.02);
          padding: 0.25rem;
          border-radius: 0.875rem;
          border: 1px solid var(--border);
          width: 100%;
        }
        .results-tab-button {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 0.4rem;
          padding: 0.5rem 1rem;
          border-radius: 0.65rem;
          border: none;
          cursor: pointer;
          font-weight: 700;
          font-size: 0.82rem;
          font-family: inherit;
          transition: all 0.2s;
        }
        @media (max-width: 480px) {
          .results-tab-button {
            padding: 0.5rem 0.5rem;
            font-size: 0.75rem;
          }
        }

        .result-row-details {
          display: flex;
          gap: 0.6rem;
          align-items: center;
          font-size: 0.82rem;
          margin-top: 0.2rem;
          flex-wrap: wrap;
        }
      `}</style>
    </div>
  );
}
