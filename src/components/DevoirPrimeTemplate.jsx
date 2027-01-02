// src/components/DevoirPrimeTemplate.jsx
// Interactive viewer, editor, concise AI solver, and print controller for DEVOIR PRIME.

import { useState, useEffect, useMemo, useRef } from 'react';
import { generateStyledQrDataUrl } from '../utils/qrEngine';
import {
  Printer, Sparkles, Settings, Save, Eye, EyeOff,
  Plus, Minus, Trash2, Edit3, Check, Loader2, Columns, Scissors,
  Lock, Unlock, Clock, KeyRound, ShieldAlert, ShieldCheck
} from 'lucide-react';
import { getLessonQrLockStatus, lockLessonQrLinks } from '../services/qrService';
import { useAuth } from '../context/AuthContext';
import { renderWithMath } from '../utils/mathRenderer';
import {
  getDefaultDevoirPrimeMeta,
  getGlobalPrimeSettings,
  normalizeToDevoirPrimeExercises,
  buildQuestionQrPayload,
  parseNumericPoints,
  ensureMathDelimiters,
  isArabicPrimeDoc,
  isArabicPrimeText,
  formatDisplayPoints,
  updateFigureStyleInExercise,
  splitQuestionIntoTwoHelper,
  isPartHeadingText,
  sanitizePrimeQuestionNumber,
  MIN_DP_LINES,
  MAX_DP_LINES,
  estimateSolutionLineCount,
} from '../utils/devoirPrimeHelpers';
import { getDevoirPrimeSheet, saveDevoirPrimeSheet } from '../services/solutionService';
import { solveDevoirPrimeWithAI } from '../utils/aiExerciseSolver';
import { openDevoirPrimePrintWindow } from '../utils/generateDevoirPrimePDF';
import { buildMathGraphSvg, normalizeGraphSpec } from '../utils/mathGraphPlotter';
import { ensureHandwritingFontsLoaded } from '../utils/fontLoader';
import {
  buildFigureMapFromList,
  getSectionImageEntries,
  splitTextByFigureTokens,
  resolveFigureItem,
  hasFigureToken,
  getImageItemUrl,
  normalizeFigurePosition,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from '../utils/figureShortcodes';

const UKIJ_MERDANE_FONT = "'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', 'STIX Two Text', serif";

const renderPrimeMath = (txt) => renderWithMath(ensureMathDelimiters(txt || ''));

const renderPrimeFigureControls = (fig, pos, widthPct, align, onStyleChange) => {
  if (!onStyleChange) return null;
  const isSide = pos === 'side_right' || pos === 'side_left';
  const minW = isSide ? 22 : 25;
  const maxW = isSide ? 58 : 100;
  const stepBtnStyle = (active = false) => ({
    padding: '2px 6px',
    borderRadius: '4px',
    border: active ? '1px solid #1d4ed8' : '1px solid #cbd5e1',
    background: active ? '#1e3a8a' : '#fff',
    color: active ? '#fff' : '#334155',
    fontSize: '10.5px',
    fontWeight: 700,
    cursor: 'pointer',
    lineHeight: 1.2,
  });

  const handleSetPos = (nextPos) => {
    const nextIsSide = nextPos === 'side_right' || nextPos === 'side_left';
    const rawW = Number(fig.width_pct) || 75;
    const patch = { position: nextPos };
    if (nextIsSide && rawW > 55) patch.width_pct = 40;
    else if (!nextIsSide && rawW < 55) patch.width_pct = 75;
    onStyleChange(fig, patch);
  };

  return (
    <div
      className="no-print"
      dir="ltr"
      style={{
        marginTop: '5px',
        display: 'inline-flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '3px',
        padding: '3px 6px',
        borderRadius: '6px',
        background: '#f8fafc',
        border: '1px solid #cbd5e1',
        fontFamily: 'Tajawal, sans-serif',
      }}
    >
      <button type="button" onClick={() => handleSetPos('bottom')} style={stepBtnStyle(!pos || pos === 'bottom')} title="En bas du texte">
        ⬇️ Bas
      </button>
      <button type="button" onClick={() => handleSetPos('side_right')} style={stepBtnStyle(pos === 'side_right')} title="Placer à droite du texte (ci-contre)">
        ➡️ À droite
      </button>
      <button type="button" onClick={() => handleSetPos('side_left')} style={stepBtnStyle(pos === 'side_left')} title="Placer à gauche du texte">
        ⬅️ À gauche
      </button>
      <button type="button" onClick={() => handleSetPos('top')} style={stepBtnStyle(pos === 'top')} title="Au-dessus du texte">
        ⬆️ Haut
      </button>
      <span style={{ width: '1px', height: '14px', background: '#cbd5e1', margin: '0 2px' }} />
      {!isSide && (
        <>
          {['left', 'center', 'right'].map((al) => (
            <button
              key={al}
              type="button"
              onClick={() => onStyleChange(fig, { align: al })}
              style={stepBtnStyle(align === al)}
              title={`Aligner : ${al}`}
            >
              {al === 'left' ? 'G' : al === 'center' ? 'C' : 'D'}
            </button>
          ))}
          <span style={{ width: '1px', height: '14px', background: '#cbd5e1', margin: '0 2px' }} />
        </>
      )}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}>
        <button
          type="button"
          onClick={() => onStyleChange(fig, { width_pct: Math.max(minW, widthPct - 5) })}
          style={stepBtnStyle(false)}
          title="Réduire la largeur"
        >
          −
        </button>
        <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#0f172a', minWidth: '30px', textAlign: 'center' }}>{widthPct}%</span>
        <button
          type="button"
          onClick={() => onStyleChange(fig, { width_pct: Math.min(maxW, widthPct + 5) })}
          style={stepBtnStyle(false)}
          title="Agrandir la largeur"
        >
          +
        </button>
      </span>
    </div>
  );
};

const renderPrimeFigureNode = (fig, key, onStyleChange = null, inFlexSideSlot = false) => {
  const url = getImageItemUrl(fig);
  if (!url) return null;
  const pos = normalizeFigurePosition(fig.position);
  const isSide = pos === 'side_right' || pos === 'side_left';
  const align = fig.align || 'center';
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  const widthPct = isSide
    ? resolveSideFigureWidthPct(fig.width_pct)
    : Math.min(100, Math.max(20, Number(fig.width_pct) || 75));
  const rawCap = (fig.caption || fig.alt || '').trim();
  const isRedundant = !rawCap || /^(figure(\s*g[ée]om[ée]trique)?|figure|image|photo|شكل(\s*هندسي)?)$/i.test(rawCap);

  const figureContent = (
    <figure style={{ margin: 0, width: isSide ? '100%' : `${widthPct}%`, maxWidth: '100%', textAlign: 'center' }}>
      <img
        src={url}
        alt={rawCap || 'Figure'}
        style={{
          maxWidth: '100%',
          maxHeight: '300px',
          width: isSide ? '100%' : 'auto',
          height: 'auto',
          objectFit: 'contain',
          display: 'block',
          margin: isSide ? '0 auto' : (align === 'center' ? '0 auto' : align === 'right' ? '0 0 0 auto' : '0 auto 0 0'),
          borderRadius: '4px',
        }}
      />
      {!isRedundant && (
        <figcaption style={{ marginTop: '4px', fontSize: '11.5px', color: '#475569', fontStyle: 'italic' }}>
          {renderPrimeMath(rawCap)}
        </figcaption>
      )}
      {renderPrimeFigureControls(fig, pos, widthPct, align, onStyleChange)}
    </figure>
  );

  if (isSide && inFlexSideSlot) {
    return (
      <div
        key={key}
        style={{
          width: `${widthPct}%`,
          flexShrink: 0,
          maxWidth: '100%',
          textAlign: 'center',
        }}
      >
        {figureContent}
      </div>
    );
  }

  if (pos === 'side_right' || pos === 'side_left') {
    return (
      <div
        key={key}
        style={{
          float: pos === 'side_left' ? 'left' : 'right',
          width: `${widthPct}%`,
          maxWidth: '100%',
          margin: pos === 'side_left' ? '2px 14px 8px 0' : '2px 0 8px 14px',
          position: 'relative',
          zIndex: 2,
          textAlign: 'center',
        }}
      >
        {figureContent}
      </div>
    );
  }

  return (
    <div key={key} style={{ display: 'flex', justifyContent: justify, margin: '8px 0', width: '100%' }}>
      {figureContent}
    </div>
  );
};

const renderPrimeRichWithFigures = (txt, figMap, renderedUrlsSet = null, onStyleChange = null) => {
  if (txt === null || txt === undefined) return null;
  const raw = String(txt);
  if (!raw.trim()) return null;
  const hasToken = hasFigureToken(raw) || /\[IMAGE:[^\]]+\]/i.test(raw);
  if (!hasToken) {
    return renderPrimeMath(raw);
  }

  // Handle both [[FIG:...]] and legacy [IMAGE:url]
  const normalized = raw.replace(/\[IMAGE:([^\]]+)\]/gi, (_, url) => `[[IMGURL:${url.trim()}]]`);
  const parts = normalized.split(/(\[\[IMGURL:[^\]]+\]\])/g);

  return (
    <>
      {parts.map((part, pIdx) => {
        const legacyMatch = part.match(/^\[\[IMGURL:(.+)\]\]$/);
        if (legacyMatch) {
          const url = legacyMatch[1].trim();
          if (renderedUrlsSet) renderedUrlsSet.add(url);
          return renderPrimeFigureNode({ url, align: 'center', width_pct: 75 }, `leg-fig-${pIdx}`, onStyleChange);
        }
        if (!part) return null;
        if (!hasFigureToken(part) || !figMap || figMap.size === 0) {
          return part.trim() ? <span key={`txt-${pIdx}`}>{renderPrimeMath(part)}</span> : null;
        }
        const segs = splitTextByFigureTokens(part);
        return segs.map((seg, sIdx) => {
          if (seg.type === 'figure') {
            const resolved = resolveFigureItem(figMap, seg);
            if (!resolved) return null;
            if (renderedUrlsSet && resolved.url) renderedUrlsSet.add(resolved.url);
            return renderPrimeFigureNode(resolved, `fig-${pIdx}-${sIdx}-${seg.figId}`, onStyleChange);
          }
          return seg.value.trim() ? <span key={`seg-${pIdx}-${sIdx}`}>{renderPrimeMath(seg.value)}</span> : null;
        });
      })}
    </>
  );
};

const MOROCCO_EMBLEM = (
  <svg width="38" height="38" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="46" stroke="#854d0e" strokeWidth="2.2" fill="#fffbeb" />
    <path d="M35 23 Q50 13 65 23 L61 28 Q50 20 39 28 Z" fill="#b45309" />
    <circle cx="50" cy="14" r="3" fill="#b45309" />
    <path d="M32 32 Q50 35 68 32 Q68 62 50 74 Q32 62 32 32 Z" stroke="#991b1b" strokeWidth="2.2" fill="#fef2f2" />
    <path d="M50 39 L53.5 48 L63 48 L55.5 53.5 L58.5 63 L50 57 L41.5 63 L44.5 53.5 L37 48 L46.5 48 Z" stroke="#15803d" strokeWidth="2.2" fill="none" />
    <path d="M26 78 Q50 86 74 78" stroke="#854d0e" strokeWidth="2" fill="none" />
  </svg>
);

export default function DevoirPrimeTemplate({
  lesson = {},
  editable = true,
  onChange = null,
  onSave = null,
  isConvertedPreview = false,
}) {
  const { ministryLogo: authMinistryLogo } = useAuth();
  const [meta, setMeta] = useState(() => getDefaultDevoirPrimeMeta(lesson));
  const [exercises, setExercises] = useState(() => normalizeToDevoirPrimeExercises(lesson));
  const [showSolutions, setShowSolutions] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [editingQKey, setEditingQKey] = useState(null); // `${eIdx}_${qIdx}`
  const [editingPreambleIdx, setEditingPreambleIdx] = useState(null);
  const [solvingAll, setSolvingAll] = useState(false);
  const [solvingStatus, setSolvingStatus] = useState('');
  const [solvingQKey, setSolvingQKey] = useState(null);
  const [saving, setSaving] = useState(false);
  const [autoSaveState, setAutoSaveState] = useState('idle'); // 'idle' | 'saving' | 'saved'
  const [saveToast, setSaveToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [qrMap, setQrMap] = useState({});
  // Document-Level Master QR Lock state (locks ALL per-question QRs atomically)
  const [qrLock, setQrLock] = useState(() => {
    const initialMeta = getDefaultDevoirPrimeMeta(lesson);
    return initialMeta?.qrLock?.mode
      ? { mode: initialMeta.qrLock.mode, unlockAt: initialMeta.qrLock.unlockAt || '', pinCode: initialMeta.qrLock.pinCode || '' }
      : { mode: 'locked', unlockAt: '', pinCode: '' };
  });
  const [qrLockStats, setQrLockStats] = useState({ totalQrCount: 0, blockedScans: 0, totalScans: 0, loaded: false });
  const [showLockPanel, setShowLockPanel] = useState(false);
  const [lockDraft, setLockDraft] = useState({ mode: 'locked', unlockAt: '', pinCode: '' });
  const [lockSaving, setLockSaving] = useState(false);
  const [showPrintGuard, setShowPrintGuard] = useState(false);
  const hasEditedRef = useRef(false);
  const autoSaveTimerRef = useRef(null);
  const editTextareaRef = useRef(null);
  const latestStateRef = useRef({ meta, exercises });
  latestStateRef.current = { meta, exercises };

  const persistPrimeState = async (targetMeta, targetExercises, convertToPrime = false) => {
    if (!editable || !lesson?.id) return;
    if (typeof onSave === 'function') {
      await onSave(targetMeta, targetExercises, convertToPrime);
      return;
    }
    const ptsTotal = (targetExercises || []).reduce((acc, ex) => {
      const qSum = (ex.questions || []).filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return acc + (qSum > 0 ? qSum : parseNumericPoints(ex.points));
    }, 0) || 20;
    await saveDevoirPrimeSheet({
      lessonId: lesson.id,
      meta: targetMeta,
      exercises: targetExercises,
      totalPoints: Number(ptsTotal.toFixed(2)),
    });
  };

  // Re-sync if parent switches to a different lesson id & hydrate freshest DB sheet if newer
  useEffect(() => {
    hasEditedRef.current = false;
    setMeta(getDefaultDevoirPrimeMeta(lesson));
    setExercises(normalizeToDevoirPrimeExercises(lesson));

    let cancelled = false;
    if (lesson?.id) {
      getDevoirPrimeSheet(lesson.id).then((savedSheet) => {
        if (cancelled || hasEditedRef.current || !savedSheet) return;
        const savedExs = savedSheet.exercises;
        if (!Array.isArray(savedExs) || savedExs.length === 0) return;

        const savedTs = savedSheet.updated_at ? new Date(savedSheet.updated_at).getTime() : 0;
        const lessonTs = new Date(lesson.updatedAt || lesson.updated_at || 0).getTime();
        const hadNoSavedExs = !Array.isArray(lesson?.content?.devoir_prime_exercises) || lesson.content.devoir_prime_exercises.length === 0;

        if (hadNoSavedExs || savedTs >= lessonTs) {
          const hydratedLesson = {
            ...lesson,
            content: {
              ...(lesson.content || {}),
              ...(savedSheet.meta ? { devoir_prime_meta: savedSheet.meta } : {}),
              devoir_prime_exercises: savedExs,
            },
          };
          setMeta(getDefaultDevoirPrimeMeta(hydratedLesson));
          setExercises(normalizeToDevoirPrimeExercises(hydratedLesson));
        }
      }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [lesson?.id]);

  // Listen for live line/content updates saved inside the print preview popup
  useEffect(() => {
    const onMessage = (ev) => {
      const msg = ev?.data;
      if (!msg || msg.type !== 'DEVOIR_PRIME_SYNC') return;
      if (!lesson?.id || String(msg.lessonId) !== String(lesson.id)) return;
      if (Array.isArray(msg.exercises) && msg.exercises.length > 0) {
        hasEditedRef.current = false;
        setExercises(normalizeToDevoirPrimeExercises({
          ...lesson,
          content: {
            ...(lesson.content || {}),
            ...(msg.meta ? { devoir_prime_meta: msg.meta } : {}),
            devoir_prime_exercises: msg.exercises,
          },
        }));
        if (msg.meta && typeof msg.meta === 'object') {
          setMeta(prev => ({ ...prev, ...msg.meta }));
        }
        setAutoSaveState('saved');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [lesson?.id]);

  // Notify parent when meta or exercises change + fast debounced auto-save to MySQL
  useEffect(() => {
    if (typeof onChange === 'function') {
      onChange(meta, exercises);
    }
    if (!hasEditedRef.current || !editable || !lesson?.id) return;

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    setAutoSaveState('saving');
    autoSaveTimerRef.current = setTimeout(async () => {
      try {
        await persistPrimeState(meta, exercises, false);
        hasEditedRef.current = false;
        setAutoSaveState('saved');
      } catch (e) {
        console.warn('[DEVOIR PRIME] Auto-save warning:', e?.message || e);
        setAutoSaveState('idle');
      }
    }, 550);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [meta, exercises]);

  // Flush any pending line/content edits if the user closes/navigates away before debounce completes
  useEffect(() => {
    const flushIfDirty = () => {
      if (hasEditedRef.current && editable && lesson?.id) {
        if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
        const snap = latestStateRef.current;
        hasEditedRef.current = false;
        persistPrimeState(snap.meta, snap.exercises, false).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', flushIfDirty);
    return () => {
      window.removeEventListener('beforeunload', flushIfDirty);
      flushIfDirty();
    };
  }, [editable, lesson?.id]);

  // Load handwriting fonts on demand when DEVOIR PRIME is viewed
  useEffect(() => {
    ensureHandwritingFontsLoaded();
  }, []);

  // Fetch authoritative Document-Level Master QR Lock status from server
  useEffect(() => {
    if (!editable || !lesson?.id) return;
    let cancelled = false;
    getLessonQrLockStatus(lesson.id)
      .then((res) => {
        if (cancelled || !res?.lock) return;
        const nextLock = {
          mode: res.lock.mode || 'locked',
          unlockAt: res.lock.unlockAt || '',
          pinCode: res.lock.pinCode || '',
        };
        setQrLock(nextLock);
        setLockDraft(nextLock);
        setQrLockStats({
          totalQrCount: Number(res.totalQrCount || 0),
          blockedScans: Number(res.blockedScans || 0),
          totalScans: Number(res.totalScans || 0),
          loaded: true,
        });
      })
      .catch(() => {
        if (!cancelled) setQrLockStats(prev => ({ ...prev, loaded: true }));
      });
    return () => { cancelled = true; };
  }, [editable, lesson?.id]);

  // Generate QR codes for every question asynchronously
  useEffect(() => {
    if (!meta.showQR) return;
    let cancelled = false;
    const generateAll = async () => {
      const next = {};
      for (let eIdx = 0; eIdx < exercises.length; eIdx++) {
        const qs = exercises[eIdx]?.questions || [];
        for (let qIdx = 0; qIdx < qs.length; qIdx++) {
          const q = qs[qIdx];
          const key = `${eIdx}_${qIdx}`;
          const payload = buildQuestionQrPayload(lesson, meta, eIdx, q, qIdx);
          try {
            next[key] = payload ? await generateStyledQrDataUrl(payload, { compact: true, width: 96, margin: 1 }) : '';
          } catch {
            next[key] = '';
          }
        }
      }
      if (!cancelled) setQrMap(next);
    };
    generateAll();
    return () => { cancelled = true; };
  }, [exercises, meta.showQR, meta.title, lesson?.id]);

  // Estimate page count for preview badge
  const estimatedPages = useMemo(() => {
    let totalUnits = 12; // Page 1 header
    exercises.forEach(ex => {
      totalUnits += 2;
      (ex.questions || []).forEach(q => {
        totalUnits += 3 + (Number(q.linesCount) || 5);
      });
    });
    return Math.max(1, Math.ceil(totalUnits / 28));
  }, [exercises]);

  const totalPoints = useMemo(() => {
    let sum = 0;
    exercises.forEach(ex => {
      const qSum = (ex.questions || []).filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      sum += qSum > 0 ? qSum : parseNumericPoints(ex.points);
    });
    return Number(sum.toFixed(2));
  }, [exercises]);

  const isArabicDoc = useMemo(() => isArabicPrimeDoc(meta, exercises), [meta, exercises]);

  const updateMetaField = (field, value) => {
    hasEditedRef.current = true;
    setMeta(prev => {
      const next = { ...prev, [field]: value };
      try {
        if (field === 'brandName') localStorage.setItem('devoirPrimeBrand', value);
        if (field === 'handle') localStorage.setItem('devoirPrimeHandle', value);
      } catch { }
      return next;
    });
  };

  const updateQuestion = (eIdx, qIdx, patch) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => {
      if (ei !== eIdx) return ex;
      const updatedQs = (ex.questions || []).map((q, qi) => (qi === qIdx ? { ...q, ...patch } : q));
      const exSum = updatedQs.filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return {
        ...ex,
        points: exSum > 0 ? (Number.isInteger(exSum) ? String(exSum) : String(Number(exSum.toFixed(2)))) : ex.points,
        questions: updatedQs,
      };
    }));
  };

  const updateExerciseFigureStyle = (eIdx, targetFig, patch) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => (ei === eIdx ? updateFigureStyleInExercise(ex, targetFig, patch) : ex)));
  };

  const updateExerciseField = (eIdx, patch) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => (ei === eIdx ? { ...ex, ...patch } : ex)));
  };

  const toggleQuestionStem = (eIdx, qIdx) => {
    const q = exercises[eIdx]?.questions?.[qIdx];
    if (!q) return;
    if (q.isStem) {
      updateQuestion(eIdx, qIdx, {
        isStem: false,
        number: q.number || `${qIdx + 1}.`,
        points: '1 pt',
        linesCount: 5,
      });
    } else {
      const cleanedNum = (isPartHeadingText(q.text) && /^\d+\s*[.)-]?$/.test(String(q.number || '').trim()))
        ? ''
        : (q.number ?? '');
      updateQuestion(eIdx, qIdx, {
        isStem: true,
        number: cleanedNum,
        points: '',
        linesCount: 0,
        steps: [],
        finalBox: '',
        leftSteps: [],
        rightSteps: [],
        leftConclusion: '',
        rightConclusion: '',
      });
    }
  };

  const mergeWithNextQuestion = (eIdx, qIdx) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => {
      if (ei !== eIdx) return ex;
      const qs = [...(ex.questions || [])];
      if (qIdx < 0 || qIdx >= qs.length - 1) return ex;
      const curr = qs[qIdx];
      const next = qs[qIdx + 1];
      const combinedPtsNum = (curr.isStem ? 0 : parseNumericPoints(curr.points)) + (next.isStem ? 0 : parseNumericPoints(next.points));
      const combinedPts = combinedPtsNum > 0
        ? `${Number.isInteger(combinedPtsNum) ? combinedPtsNum : Number(combinedPtsNum.toFixed(2))} pt`
        : (next.points || curr.points || '1 pt');

      const merged = {
        ...curr,
        isStem: false,
        text: `${curr.text || ''}\n${next.number ? `**${next.number}** ` : ''}${next.text || ''}`.trim(),
        points: combinedPts,
        linesCount: Math.max(curr.linesCount || 4, next.linesCount || 5),
        steps: (curr.steps && curr.steps.length > 0) ? curr.steps : (next.steps || []),
        finalBox: curr.finalBox || next.finalBox || '',
      };
      qs.splice(qIdx, 2, merged);
      const exSum = qs.filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return {
        ...ex,
        points: exSum > 0 ? (Number.isInteger(exSum) ? String(exSum) : String(Number(exSum.toFixed(2)))) : ex.points,
        questions: qs,
      };
    }));
  };

  const splitQuestionIntoTwo = (eIdx, qIdx, cursorPos = null) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => {
      if (ei !== eIdx) return ex;
      const qs = [...(ex.questions || [])];
      const curr = qs[qIdx];
      if (!curr) return ex;
      const [q1, q2] = splitQuestionIntoTwoHelper(curr, cursorPos);
      qs.splice(qIdx, 1, q1, q2);
      const exSum = qs.filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return {
        ...ex,
        points: exSum > 0 ? (Number.isInteger(exSum) ? String(exSum) : String(Number(exSum.toFixed(2)))) : ex.points,
        questions: qs,
      };
    }));
  };

  const addQuestionToExercise = (eIdx) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => {
      if (ei !== eIdx) return ex;
      const nextNum = (ex.questions?.length || 0) + 1;
      const updatedQs = [
        ...(ex.questions || []),
        {
          id: `dp-ex${eIdx + 1}-q${nextNum}-${Date.now()}`,
          number: `${nextNum}.`,
          text: 'Nouvelle question...',
          points: '1 pt',
          linesCount: 5,
          layout: 'single',
          steps: [],
          finalBox: '',
          leftTitle: '',
          leftSteps: [],
          leftConclusion: '',
          rightTitle: '',
          rightSteps: [],
          rightConclusion: '',
          qrUrl: '',
          image: null,
        }
      ];
      const exSum = updatedQs.filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return {
        ...ex,
        points: exSum > 0 ? (Number.isInteger(exSum) ? String(exSum) : String(Number(exSum.toFixed(2)))) : ex.points,
        questions: updatedQs,
      };
    }));
  };

  const deleteQuestion = (eIdx, qIdx) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map((ex, ei) => {
      if (ei !== eIdx) return ex;
      const updatedQs = (ex.questions || []).filter((_, qi) => qi !== qIdx);
      const exSum = updatedQs.filter(q => !q.isStem).reduce((s, q) => s + parseNumericPoints(q.points), 0);
      return {
        ...ex,
        points: exSum > 0 ? (Number.isInteger(exSum) ? String(exSum) : String(Number(exSum.toFixed(2)))) : '0',
        questions: updatedQs,
      };
    }));
  };

  const handleSolveSingleQuestion = async (eIdx, qIdx) => {
    const key = `${eIdx}_${qIdx}`;
    const ex = exercises[eIdx];
    const q = ex?.questions?.[qIdx];
    if (!ex || !q) return;

    setSolvingQKey(key);
    setErrorMsg('');
    try {
      const qIsAr = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicDoc || isArabicPrimeText(`${ex.title || ''} ${ex.preamble || ''} ${q.text || ''}`));
      const results = await solveDevoirPrimeWithAI(ex, {
        level: meta.level || lesson?.level || '2bac_pc_svt',
        language: qIsAr ? 'ar' : 'fr',
        docTitle: meta.title,
        targetQuestionId: q.id,
      });
      const res = results[0];
      if (res) {
        const estimatedSolLines = estimateSolutionLineCount(res);
        const targetLines = Math.min(
          MAX_DP_LINES,
          Math.max(Number(q.linesCount) || 4, Number(res.recommendedLines) || 5, estimatedSolLines)
        );
        const qPatch = {
          layout: res.layout || 'single',
          steps: res.steps || [],
          finalBox: res.finalBox || '',
          leftTitle: res.leftTitle || '',
          leftSteps: res.leftSteps || [],
          leftConclusion: res.leftConclusion || '',
          rightTitle: res.rightTitle || '',
          rightSteps: res.rightSteps || [],
          rightConclusion: res.rightConclusion || '',
          graph: res.graph || null,
          linesCount: targetLines,
          _linesManuallySet: false,
        };
        const nextExercises = exercises.map((itemEx, ei) => {
          if (ei !== eIdx) return itemEx;
          return {
            ...itemEx,
            questions: (itemEx.questions || []).map((itemQ, qi) => (qi === qIdx ? { ...itemQ, ...qPatch } : itemQ)),
          };
        });
        hasEditedRef.current = false;
        setExercises(nextExercises);
        setShowSolutions(true);

        if (editable && lesson?.id) {
          setAutoSaveState('saving');
          try {
            await persistPrimeState(meta, nextExercises, false);
            setAutoSaveState('saved');
          } catch (saveErr) {
            console.warn('[DEVOIR PRIME] Post-single-solve save warning:', saveErr);
            setAutoSaveState('idle');
          }
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Erreur lors de la résolution IA.');
    } finally {
      setSolvingQKey(null);
    }
  };

  const handleSolveAllExercises = async () => {
    if (exercises.length === 0) return;
    setSolvingAll(true);
    setErrorMsg('');
    try {
      const updated = [...exercises];
      for (let eIdx = 0; eIdx < updated.length; eIdx++) {
        const ex = updated[eIdx];
        const exIsAr = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicDoc || isArabicPrimeText(`${ex.title || ''} ${ex.preamble || ''} ${(ex.questions || []).map(x => x.text || '').join(' ')}`));
        setSolvingStatus(`Résolution de ${ex.title || `Exercice ${eIdx + 1}`} (${eIdx + 1}/${updated.length}) en style rédigé détaillé...`);
        const results = await solveDevoirPrimeWithAI(ex, {
          level: meta.level || lesson?.level || '2bac_pc_svt',
          language: exIsAr ? 'ar' : 'fr',
          docTitle: meta.title,
        });
        if (Array.isArray(results) && results.length > 0) {
          const byId = new Map(results.map(r => [r.id, r]));
          let nonStemIdx = 0;
          updated[eIdx] = {
            ...ex,
            questions: (ex.questions || []).map((q) => {
              if (q.isStem) return q;
              const r = byId.get(q.id) || results[nonStemIdx++];
              if (!r) return q;
              const estimatedSolLines = estimateSolutionLineCount(r);
              return {
                ...q,
                layout: r.layout || 'single',
                steps: r.steps || [],
                finalBox: r.finalBox || '',
                leftTitle: r.leftTitle || '',
                leftSteps: r.leftSteps || [],
                leftConclusion: r.leftConclusion || '',
                rightTitle: r.rightTitle || '',
                rightSteps: r.rightSteps || [],
                rightConclusion: r.rightConclusion || '',
                graph: r.graph || null,
                linesCount: Math.min(MAX_DP_LINES, Math.max(Number(q.linesCount) || 4, Number(r.recommendedLines) || 5, estimatedSolLines)),
                _linesManuallySet: false,
              };
            }),
          };
          hasEditedRef.current = true;
          setExercises([...updated]);
        }
      }
      setShowSolutions(true);
      setSolvingStatus('');
      // Immediately persist all generated concise solutions & expanded lines to MySQL
      if (editable && lesson?.id) {
        setAutoSaveState('saving');
        try {
          await persistPrimeState(meta, updated, false);
          hasEditedRef.current = false;
          setAutoSaveState('saved');
        } catch (saveErr) {
          console.warn('[DEVOIR PRIME] Immediate post-solve save warning:', saveErr);
          setAutoSaveState('idle');
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Erreur lors de la génération des solutions.');
      setSolvingStatus('');
    } finally {
      setSolvingAll(false);
    }
  };

  const handleApplyMasterLock = async (overrideLock = null) => {
    if (!lesson?.id) return false;
    const target = overrideLock || lockDraft;
    const mode = target.mode || 'locked';
    if (mode === 'scheduled' && !target.unlockAt) {
      setErrorMsg('يرجى تحديد تاريخ وساعة الفتح التلقائي للفرض.');
      return false;
    }
    if (mode === 'pin' && !String(target.pinCode || '').trim()) {
      setErrorMsg('يرجى إدخال رمز PIN (مثلاً 4 أرقام).');
      return false;
    }
    setLockSaving(true);
    setErrorMsg('');
    try {
      const res = await lockLessonQrLinks({
        lessonId: lesson.id,
        mode,
        unlockAt: mode === 'scheduled' ? target.unlockAt : '',
        pinCode: mode === 'pin' ? String(target.pinCode || '').trim() : '',
        title: meta.title || lesson.title || 'Devoir',
        docType: 'devoir_prime',
        level: meta.level || lesson.level || '',
      });
      const applied = {
        mode: res?.lock?.mode || mode,
        unlockAt: res?.lock?.unlockAt || '',
        pinCode: res?.lock?.pinCode || '',
      };
      setQrLock(applied);
      setLockDraft(applied);
      setMeta(prev => ({ ...prev, qrLock: applied }));
      setQrLockStats(prev => ({
        ...prev,
        totalQrCount: Number(res?.updatedCount ?? prev.totalQrCount),
        blockedScans: Number(res?.blockedScans ?? prev.blockedScans),
        loaded: true,
      }));
      const msgMap = {
        locked: '🔒 تم قفل الامتحان وجميع رموز QR للأسئلة بنجاح (ممنوع المسح أثناء الفرض).',
        scheduled: '⏰ تم تفعيل الفتح المجدول تلقائياً لجميع رموز QR في الامتحان.',
        pin: `🔑 تم قفل جميع رموز QR في الامتحان برمز PIN (${applied.pinCode}).`,
        active: '🔓 تم فتح التصحيح لجميع رموز QR الخاصة بهذا الامتحان للتلاميذ.',
      };
      setSaveToast(msgMap[applied.mode] || '✅ تم تحديث حالة قفل رموز QR بنجاح.');
      setTimeout(() => setSaveToast(''), 4200);
      setShowPrintGuard(false);
      return true;
    } catch (err) {
      setErrorMsg(err?.message || 'تعذّر تحديث حالة قفل رموز QR.');
      return false;
    } finally {
      setLockSaving(false);
    }
  };

  const handleTriggerPrint = async (withSolutions, skipGuard = false) => {
    // Pre-Print Security Guard: warn before printing Student Copy if QR solutions are currently UNLOCKED
    if (
      !withSolutions &&
      !skipGuard &&
      editable &&
      lesson?.id &&
      meta.showQR !== false &&
      qrLock.mode === 'active'
    ) {
      setShowPrintGuard(true);
      return;
    }
    setShowPrintGuard(false);
    await openDevoirPrimePrintWindow(lesson, {
      showSolutions: withSolutions,
      metaOverride: meta,
      exercisesOverride: exercises,
    });
  };

  const adjustAllLinesCount = (delta) => {
    hasEditedRef.current = true;
    setExercises(prev => prev.map(ex => ({
      ...ex,
      questions: (ex.questions || []).map(q => {
        if (q.isStem) return q;
        const curr = Number(q.linesCount) || 5;
        const next = Math.max(MIN_DP_LINES, Math.min(MAX_DP_LINES, curr + delta));
        return { ...q, linesCount: next, _linesManuallySet: true };
      }),
    })));
  };

  const handleSaveClick = async (convertToPrime = false) => {
    if (!lesson?.id) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await persistPrimeState(meta, exercises, convertToPrime);
      hasEditedRef.current = false;
      setAutoSaveState('saved');
      setSaveToast(convertToPrime ? '✅ Converti et enregistré en mode DEVOIR PRIME avec succès !' : '✅ Modifications DEVOIR PRIME enregistrées avec succès !');
      setTimeout(() => setSaveToast(''), 3500);
    } catch (err) {
      setErrorMsg(err.message || "Erreur lors de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* ── TOP STICKY CONTROL BAR (Theme-Adaptive Light & Dark) ── */}
      <div
        className="no-print dp-control-bar"
        style={{
          padding: '0.95rem 1.15rem',
          borderRadius: '16px',
          border: '1px solid rgba(217, 119, 6, 0.35)',
          background: 'var(--bg-card)',
          boxShadow: 'var(--shadow-card)',
          color: 'var(--text-main)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* Row 1: Identity, Document Stats & Primary Save/Settings */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <span style={{
              background: 'linear-gradient(135deg, #f59e0b, #d97706)',
              color: '#fff',
              padding: '0.24rem 0.72rem',
              borderRadius: '99px',
              fontWeight: 900,
              fontSize: '0.74rem',
              letterSpacing: '0.4px',
              boxShadow: '0 2px 8px rgba(217, 119, 6, 0.28)',
            }}>
              ⭐ DEVOIR PRIME
            </span>
            <span style={{ fontWeight: 850, fontSize: '0.98rem', color: 'var(--text-main)' }}>
              {meta.title}
            </span>
            <span style={{
              fontSize: '0.74rem',
              padding: '0.18rem 0.6rem',
              borderRadius: '99px',
              background: 'var(--surface-2, var(--bg-glass))',
              border: '1px solid var(--border)',
              color: 'var(--text-muted)',
              fontWeight: 750,
            }}>
              {totalPoints} pts • ~{estimatedPages} pages
            </span>
            {autoSaveState === 'saving' && (
              <span style={{
                fontSize: '0.73rem',
                padding: '0.18rem 0.6rem',
                borderRadius: '99px',
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#b45309',
                fontWeight: 750,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}>
                <Loader2 size={11} className="spin" /> Enregistrement...
              </span>
            )}
            {autoSaveState === 'saved' && (
              <span style={{
                fontSize: '0.73rem',
                padding: '0.18rem 0.6rem',
                borderRadius: '99px',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#047857',
                fontWeight: 800,
              }}>
                ✓ Enregistré
              </span>
            )}
          </div>

          {editable && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              {Boolean(lesson?.id) && (() => {
                const isSealed = qrLock.mode === 'locked';
                const isScheduled = qrLock.mode === 'scheduled';
                const isPin = qrLock.mode === 'pin';
                const palette = isSealed
                  ? { bg: 'rgba(239, 68, 68, 0.14)', border: 'rgba(239, 68, 68, 0.45)', color: '#dc2626', label: 'الفرض مقفل (QR محمي)' }
                  : isScheduled
                    ? { bg: 'rgba(245, 158, 11, 0.15)', border: 'rgba(245, 158, 11, 0.45)', color: '#b45309', label: 'فتح QR مجدول' }
                    : isPin
                      ? { bg: 'rgba(99, 102, 241, 0.14)', border: 'rgba(99, 102, 241, 0.45)', color: '#4f46e5', label: 'QR محمي بـ PIN' }
                      : { bg: 'rgba(16, 185, 129, 0.14)', border: 'rgba(16, 185, 129, 0.45)', color: '#047857', label: 'التصحيح مفتوح (QR)' };
                const LockStatusIcon = isSealed ? Lock : isScheduled ? Clock : isPin ? KeyRound : Unlock;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setShowLockPanel(prev => !prev);
                      setShowSettings(false);
                    }}
                    style={{
                      padding: '0.42rem 0.82rem',
                      borderRadius: '9px',
                      border: showLockPanel ? `1.5px solid ${palette.color}` : `1px solid ${palette.border}`,
                      background: palette.bg,
                      color: palette.color,
                      fontWeight: 800,
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.38rem',
                    }}
                    title="التحكم الشامل في قفل/فتح جميع رموز QR لهذا الفرض"
                    dir="rtl"
                  >
                    <LockStatusIcon size={14} />
                    <span>{palette.label}</span>
                    {qrLockStats.blockedScans > 0 && (
                      <span style={{
                        fontSize: '0.68rem',
                        padding: '0.08rem 0.4rem',
                        borderRadius: '99px',
                        background: '#dc2626',
                        color: '#fff',
                        fontWeight: 900,
                      }}>
                        🛡️ {qrLockStats.blockedScans}
                      </span>
                    )}
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => {
                  setShowSettings(!showSettings);
                  setShowLockPanel(false);
                }}
                style={{
                  padding: '0.42rem 0.8rem',
                  borderRadius: '9px',
                  border: showSettings ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                  background: showSettings ? 'var(--violet-soft)' : 'var(--surface-2, var(--bg-glass))',
                  color: showSettings ? 'var(--violet)' : 'var(--text-main)',
                  fontWeight: 750,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <Settings size={14} /> Paramètres d&apos;en-tête
              </button>

              {Boolean(lesson?.id) && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveClick(isConvertedPreview)}
                  style={{
                    padding: '0.42rem 0.9rem',
                    borderRadius: '9px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #6366f1, #4f46e5)',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.78rem',
                    cursor: saving ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.38rem',
                    boxShadow: '0 4px 12px rgba(79, 70, 229, 0.28)',
                  }}
                >
                  {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                  {isConvertedPreview ? 'Enregistrer en DEVOIR PRIME' : 'Enregistrer'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Row 2: View Toggle, Global Line Adjuster, Print Actions & AI Solver */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.5rem',
          paddingTop: '0.65rem',
          borderTop: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {/* Toggle Student vs Solutions Mode */}
            <button
              type="button"
              onClick={() => setShowSolutions(!showSolutions)}
              style={{
                padding: '0.42rem 0.82rem',
                borderRadius: '9px',
                border: showSolutions ? '1px solid #0284c7' : '1px solid var(--border)',
                background: showSolutions ? '#0284c7' : 'var(--surface-2, var(--bg-glass))',
                color: showSolutions ? '#fff' : 'var(--text-main)',
                fontWeight: 750,
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem',
              }}
            >
              {showSolutions ? <><Eye size={14} /> Corrigés visibles</> : <><EyeOff size={14} /> Copie élève (pointillés)</>}
            </button>

            {editable && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  background: 'var(--surface-2, var(--bg-glass))',
                  padding: '0.22rem 0.45rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                }}
                dir="rtl"
              >
                <span style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--text-muted)', padding: '0 0.2rem' }}>📏 الأسطر:</span>
                <button
                  type="button"
                  onClick={() => adjustAllLinesCount(1)}
                  style={{
                    padding: '0.22rem 0.52rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                  title="إضافة سطر في جميع الأسئلة وحفظه تلقائياً"
                >
                  + سطر للكل
                </button>
                <button
                  type="button"
                  onClick={() => adjustAllLinesCount(-1)}
                  style={{
                    padding: '0.22rem 0.52rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-main)',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                  title="إنقاص سطر في جميع الأسئلة وحفظه تلقائياً"
                >
                  − سطر للكل
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {/* Print Student Copy (Dotted lines ONLY) */}
            <button
              type="button"
              onClick={() => handleTriggerPrint(false)}
              style={{
                padding: '0.42rem 0.82rem',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--surface-2, var(--bg-glass))',
                color: 'var(--text-main)',
                fontWeight: 750,
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem',
              }}
              title="Imprimer le sujet vierge avec lignes pointillées uniquement"
            >
              <Printer size={14} /> Imprimer sans corrigé
            </button>

            {/* Print Teacher Corrigé Copy */}
            <button
              type="button"
              onClick={() => handleTriggerPrint(true)}
              style={{
                padding: '0.42rem 0.85rem',
                borderRadius: '9px',
                border: 'none',
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem',
                boxShadow: '0 3px 10px rgba(5, 150, 105, 0.25)',
              }}
              title="Imprimer le sujet avec corrigé détaillé"
            >
              <Printer size={14} /> Imprimer avec corrigé
            </button>

            {editable && (
              <button
                type="button"
                disabled={solvingAll}
                onClick={handleSolveAllExercises}
                style={{
                  padding: '0.42rem 0.85rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: solvingAll ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.38rem',
                  boxShadow: '0 3px 10px rgba(217, 119, 6, 0.26)',
                }}
              >
                {solvingAll ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                {solvingAll ? 'Résolution en cours...' : 'Tout résoudre (IA)'}
              </button>
            )}
          </div>
        </div>

        {/* Progress / Toast / Error */}
        {solvingStatus && (
          <div style={{ fontSize: '0.82rem', color: '#b45309', fontWeight: 750, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Loader2 size={14} className="spin" /> {solvingStatus}
          </div>
        )}
        {saveToast && (
          <div style={{ fontSize: '0.82rem', color: '#047857', fontWeight: 800 }}>{saveToast}</div>
        )}
        {errorMsg && (
          <div style={{ fontSize: '0.82rem', color: '#dc2626', fontWeight: 750 }}>⚠️ {errorMsg}</div>
        )}

        {/* Pre-Print Security Guard Banner (when printing Student Copy while QR solutions are unlocked) */}
        {showPrintGuard && editable && (
          <div
            dir="rtl"
            style={{
              padding: '0.9rem 1.05rem',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.12), rgba(245, 158, 11, 0.12))',
              border: '1.5px solid rgba(220, 38, 38, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', flex: '1 1 300px' }}>
              <ShieldAlert size={20} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 850, fontSize: '0.85rem', color: '#b91c1c' }}>
                  تنبيه أمني قبل طباعة نسخة التلاميذ
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-main)', marginTop: '0.18rem', lineHeight: 1.45 }}>
                  رموز QR للتصحيح <strong>مفتوحة حالياً</strong>! إذا وزّعت الورقة الآن سيتمكن التلاميذ من مسح أي رمز سؤال والاطلاع على الحل فوراً.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={lockSaving}
                onClick={async () => {
                  const ok = await handleApplyMasterLock({ mode: 'locked', unlockAt: '', pinCode: '' });
                  if (ok) await handleTriggerPrint(false, true);
                }}
                style={{
                  padding: '0.46rem 0.92rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #dc2626, #b91c1c)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.78rem',
                  cursor: lockSaving ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.38rem',
                  boxShadow: '0 4px 12px rgba(220, 38, 38, 0.3)',
                }}
              >
                {lockSaving ? <Loader2 size={14} className="spin" /> : <Lock size={14} />}
                <span>قفل الفرض كاملاً ثم الطباعة الآن</span>
              </button>
              <button
                type="button"
                onClick={() => handleTriggerPrint(false, true)}
                style={{
                  padding: '0.44rem 0.78rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-main)',
                  fontWeight: 750,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                }}
              >
                طباعة بدون قفل
              </button>
              <button
                type="button"
                onClick={() => setShowPrintGuard(false)}
                style={{
                  padding: '0.44rem 0.7rem',
                  borderRadius: '9px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  fontWeight: 700,
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Master QR Lock Control Panel */}
        {showLockPanel && editable && Boolean(lesson?.id) && (
          <div
            dir="rtl"
            style={{
              marginTop: '0.2rem',
              padding: '1rem 1.1rem',
              borderRadius: '12px',
              background: 'var(--surface-2, var(--bg-glass))',
              border: '1px solid var(--border)',
              color: 'var(--text-main)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <ShieldCheck size={18} style={{ color: 'var(--violet)' }} />
                <span style={{ fontWeight: 850, fontSize: '0.88rem' }}>
                  القفل الشامل لرموز QR للامتحان (Master Lock)
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                <span>عدد رموز QR المسجلة: {qrLockStats.totalQrCount}</span>
                <span>•</span>
                <span>👁️ {qrLockStats.totalScans} مسح مقبول</span>
                {qrLockStats.blockedScans > 0 && (
                  <span style={{
                    padding: '0.15rem 0.55rem',
                    borderRadius: '99px',
                    background: 'rgba(220, 38, 38, 0.14)',
                    color: '#dc2626',
                    fontWeight: 850,
                  }}>
                    🛡️ {qrLockStats.blockedScans} محاولات مسح محجوبة أثناء القفل
                  </span>
                )}
              </div>
            </div>

            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              يتحكم هذا القفل فورياً في <strong>الامتحان كاملاً وجميع رموز QR لكل سؤال</strong> (حتى الأسئلة التي لم تُمسح من قبل) ويمنع أيضاً تسرب الحلول من الرابط العام.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.5rem' }}>
              {[
                { id: 'locked', label: 'قفل كامل (أثناء التمرير)', desc: 'حجب فوري لجميع الحلول', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.12)', Icon: Lock },
                { id: 'scheduled', label: 'فتح مجدول تلقائياً', desc: 'يُفتح بعد انتهاء وقت الفرض', color: '#d97706', bg: 'rgba(245, 158, 11, 0.12)', Icon: Clock },
                { id: 'pin', label: 'محمي برمز PIN', desc: 'يفتح فقط بالرمز السري', color: '#4f46e5', bg: 'rgba(99, 102, 241, 0.12)', Icon: KeyRound },
                { id: 'active', label: 'فتح التصحيح للكل', desc: 'متاح لجميع التلاميذ', color: '#059669', bg: 'rgba(16, 185, 129, 0.12)', Icon: Unlock },
              ].map((opt) => {
                const selected = lockDraft.mode === opt.id;
                const OptIcon = opt.Icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={lockSaving}
                    onClick={() => {
                      const next = { ...lockDraft, mode: opt.id };
                      setLockDraft(next);
                      if (opt.id === 'locked' || opt.id === 'active') {
                        handleApplyMasterLock(next);
                      }
                    }}
                    style={{
                      textAlign: 'right',
                      padding: '0.62rem 0.78rem',
                      borderRadius: '10px',
                      border: selected ? `2px solid ${opt.color}` : '1px solid var(--border)',
                      background: selected ? opt.bg : 'var(--bg-card)',
                      cursor: lockSaving ? 'wait' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.2rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: opt.color, fontWeight: 850, fontSize: '0.8rem' }}>
                      <OptIcon size={14} />
                      <span>{opt.label}</span>
                    </div>
                    <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)', fontWeight: 600 }}>{opt.desc}</span>
                  </button>
                );
              })}
            </div>

            {lockDraft.mode === 'scheduled' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', paddingTop: '0.35rem' }}>
                <label style={{ fontSize: '0.76rem', fontWeight: 800 }}>تاريخ وساعة الفتح التلقائي:</label>
                <input
                  type="datetime-local"
                  className="input-control"
                  value={lockDraft.unlockAt ? new Date(new Date(lockDraft.unlockAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''}
                  onChange={(e) => setLockDraft(prev => ({ ...prev, unlockAt: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                  style={{ padding: '0.38rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem', color: '#0f172a', background: '#fff' }}
                />
                <button
                  type="button"
                  onClick={() => setLockDraft(prev => ({ ...prev, unlockAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() }))}
                  style={{ padding: '0.34rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.72rem', fontWeight: 750, cursor: 'pointer' }}
                >
                  + ساعتين
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tomorrow = new Date();
                    tomorrow.setDate(tomorrow.getDate() + 1);
                    tomorrow.setHours(18, 0, 0, 0);
                    setLockDraft(prev => ({ ...prev, unlockAt: tomorrow.toISOString() }));
                  }}
                  style={{ padding: '0.34rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.72rem', fontWeight: 750, cursor: 'pointer' }}
                >
                  غداً 18:00
                </button>
                <button
                  type="button"
                  disabled={lockSaving}
                  onClick={() => handleApplyMasterLock(lockDraft)}
                  style={{
                    padding: '0.42rem 0.9rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#d97706',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.76rem',
                    cursor: lockSaving ? 'wait' : 'pointer',
                  }}
                >
                  {lockSaving ? 'جاري التفعيل...' : 'تأكيد الجدولة'}
                </button>
              </div>
            )}

            {lockDraft.mode === 'pin' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', paddingTop: '0.35rem' }}>
                <label style={{ fontSize: '0.76rem', fontWeight: 800 }}>الرمز السري (PIN):</label>
                <input
                  type="text"
                  className="input-control"
                  value={lockDraft.pinCode || ''}
                  onChange={(e) => setLockDraft(prev => ({ ...prev, pinCode: e.target.value }))}
                  placeholder="مثال: 2027"
                  style={{ width: '130px', padding: '0.38rem 0.65rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 800, letterSpacing: '1.5px', color: '#0f172a', background: '#fff' }}
                />
                <button
                  type="button"
                  onClick={() => setLockDraft(prev => ({ ...prev, pinCode: String(Math.floor(1000 + Math.random() * 9000)) }))}
                  style={{ padding: '0.34rem 0.62rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.72rem', fontWeight: 750, cursor: 'pointer' }}
                >
                  توليد عشوائي
                </button>
                <button
                  type="button"
                  disabled={lockSaving}
                  onClick={() => handleApplyMasterLock(lockDraft)}
                  style={{
                    padding: '0.42rem 0.9rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#4f46e5',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '0.76rem',
                    cursor: lockSaving ? 'wait' : 'pointer',
                  }}
                >
                  {lockSaving ? 'جاري التفعيل...' : 'تطبيق رمز PIN على الكل'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Header Metadata Editor */}
        {showSettings && editable && (
          <div style={{
            marginTop: '0.2rem',
            padding: '1rem',
            borderRadius: '12px',
            background: 'var(--surface-2, var(--bg-glass))',
            border: '1px solid var(--border)',
            color: 'var(--text-main)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '0.75rem',
            fontSize: '0.8rem',
            fontWeight: 650,
          }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Titre du document (Page 1 &amp; en-tête)</span>
              <input className="input-control" value={meta.title} onChange={e => updateMetaField('title', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Semestre / Session</span>
              <input className="input-control" value={meta.semester} onChange={e => updateMetaField('semester', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Année scolaire</span>
              <input className="input-control" value={meta.academicYear} onChange={e => updateMetaField('academicYear', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Professeur (Réalisé par)</span>
              <input className="input-control" value={meta.teacher} onChange={e => updateMetaField('teacher', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Marque / Label (droite)</span>
              <input className="input-control" value={meta.brandName} onChange={e => updateMetaField('brandName', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Téléphone / Compte (gauche)</span>
              <input className="input-control" value={meta.handle} onChange={e => updateMetaField('handle', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Matière</span>
              <input className="input-control" value={meta.subject} onChange={e => updateMetaField('subject', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Durée</span>
              <input className="input-control" value={meta.duration} onChange={e => updateMetaField('duration', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Coefficient</span>
              <input className="input-control" value={meta.coefficient} onChange={e => updateMetaField('coefficient', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', gridColumn: 'span 2' }}>
              <span>Filière / Niveau</span>
              <input className="input-control" value={meta.branch} onChange={e => updateMetaField('branch', e.target.value)} style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Style d&apos;écriture du corrigé</span>
              <select
                value={meta.solutionStyle}
                onChange={e => updateMetaField('solutionStyle', e.target.value)}
                style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }}
              >
                <option value="clean_math">Police mathématique nette (bleu) — Recommandé</option>
                <option value="handwritten">Style manuscrit italique</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <span>Langue / Direction &amp; Police</span>
              <select
                value={meta.docLang || 'auto'}
                onChange={e => updateMetaField('docLang', e.target.value)}
                style={{ color: '#0f172a', background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '6px' }}
              >
                <option value="auto">Détection auto (FR / AR - UKIJ Merdane)</option>
                <option value="ar">Arabe RTL (خط UKIJ Merdane)</option>
                <option value="fr">Français LTR</option>
              </select>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', gridColumn: '1 / -1', paddingTop: '0.25rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={meta.showQR} onChange={e => updateMetaField('showQR', e.target.checked)} />
                <span>Afficher un QR Code par question</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={meta.showStudentStrip} onChange={e => updateMetaField('showStudentStrip', e.target.checked)} />
                <span>Afficher le bandeau élève (Nom et prénom / Classe / N°) en page 1</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* ── FAITHFUL A4 DOCUMENT SHEET PREVIEW ── */}
      <div
        className={`dp-sheet-card ${isArabicDoc ? 'dp-rtl-sheet' : 'dp-ltr-sheet'}`}
        style={{
          width: '100%',
          maxWidth: '860px',
          margin: '0 auto',
          background: '#ffffff',
          color: '#000000',
          padding: '28px 32px',
          borderRadius: '10px',
          boxShadow: '0 8px 30px rgba(15, 23, 42, 0.14)',
          border: '1px solid #cbd5e1',
          fontFamily: "'STIX Two Text', 'Times New Roman', 'Tajawal', serif",
          boxSizing: 'border-box',
        }}
      >
        <style>{`
          .dp-rtl-zone .katex, .dp-rtl-sheet [dir="rtl"] .katex {
            direction: ltr;
            unicode-bidi: isolate;
          }
          .dp-rtl-zone .katex-display {
            margin: 0.3em 0 !important;
            max-width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
          }
          .dp-col-page { width: 96px; }
          .dp-col-label { width: 92px; }
          .dp-col-handle { width: 188px; }
          .dp-col-brand { width: 185px; }
          @media screen and (max-width: 680px) {
            .dp-control-bar { padding: 0.7rem 0.85rem !important; border-radius: 10px !important; gap: 0.6rem !important; }
            .dp-sheet-card { padding: 12px 10px !important; border-radius: 8px !important; font-size: 9.5pt !important; overflow-x: hidden; }
            .dp-col-page { width: 52px !important; }
            .dp-col-label { width: 52px !important; font-size: 10px !important; }
            .dp-col-handle { width: 104px !important; font-size: 10px !important; }
            .dp-col-brand { width: 108px !important; font-size: 10px !important; }
            .dp-col-brand img { max-height: 30px !important; max-width: 90px !important; }
            .dp-sheet-card table { font-size: 9.5px !important; }
            .dp-cover-title-text { font-size: 14px !important; }
            .dp-cover-subtitle-text { font-size: 11px !important; }
          }
        `}</style>
        {/* ── 1. PAGE 1 OFFICIAL COVER HEADER ── */}
        <div style={{ marginBottom: '12px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
            <tbody>
              <tr>
                {/* Left: Page Diagonal Box */}
                <td className="dp-col-page" style={{ border: '1.5px solid #000', padding: 0, verticalAlign: 'top', textAlign: 'center' }}>
                  <div style={{ fontFamily: 'Tajawal, sans-serif', fontWeight: 800, fontSize: '13px', padding: '5px 4px', borderBottom: '1.4px solid #000', background: '#fafafa' }}>
                    الصفحة
                  </div>
                  <div style={{ position: 'relative', height: '82px', width: '100%' }}>
                    <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} viewBox="0 0 100 100" preserveAspectRatio="none">
                      <line x1="0" y1="0" x2="100" y2="100" stroke="#000" strokeWidth="1.4" />
                    </svg>
                    <span style={{ position: 'absolute', top: '10px', right: '15px', fontSize: '17px', fontWeight: 700 }}>1</span>
                    <span style={{ position: 'absolute', bottom: '8px', left: '15px', fontSize: '17px', fontWeight: 700 }}>{estimatedPages}</span>
                  </div>
                </td>

                {/* Center: Title + Semester + Teacher */}
                <td style={{ border: '1.5px solid #000', textAlign: 'center', padding: '8px 10px', verticalAlign: 'middle' }}>
                  <div className="dp-cover-title-text" style={{ fontFamily: 'Tajawal, sans-serif', fontSize: '21px', fontWeight: 900, lineHeight: 1.2, marginBottom: '3px' }}>
                    {meta.title}
                  </div>
                  {meta.isNational && (
                    <div className="dp-cover-subtitle-text" style={{ fontFamily: 'Tajawal, sans-serif', fontSize: '13.5px', fontWeight: 800, color: '#b45309', marginBottom: '2px' }}>
                      الامتحان الوطني الموحد لنيل شهادة البكالوريا
                    </div>
                  )}
                  <div className="dp-cover-subtitle-text" style={{ fontFamily: 'Tajawal, sans-serif', fontSize: '14.5px', fontWeight: 800, marginBottom: '4px' }}>
                    – {meta.semester} {meta.academicYear} –
                  </div>
                  {meta.teacher && !meta.teacher.includes('Professeur') ? (
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#1e3a8a' }}>
                      {meta.teacher}
                    </div>
                  ) : (!meta.isNational && meta.teacher && (
                    <div style={{ fontSize: '14px', fontWeight: 700, color: '#1e3a8a' }}>
                      Réalisé par : {meta.teacher}
                    </div>
                  ))}
                </td>

                {/* Right: Ministry Emblem / Uploaded Logo */}
                {(() => {
                  const activeMinistryLogo = authMinistryLogo || getGlobalPrimeSettings().ministryLogo || meta.ministryLogo || '';
                  return (
                    <td className="dp-col-brand" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '5px 6px', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '2px', minHeight: '38px' }}>
                        {activeMinistryLogo ? (
                          <img
                            src={activeMinistryLogo}
                            alt="Logo du Ministère"
                            style={{ maxHeight: '46px', maxWidth: '165px', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block', margin: '0 auto' }}
                          />
                        ) : MOROCCO_EMBLEM}
                      </div>
                      <div style={{ fontFamily: 'Tajawal, sans-serif', fontSize: '9.5px', lineHeight: 1.25 }}>
                        <div style={{ fontWeight: 800, fontSize: '10.5px' }}>{meta.ministryLine1}</div>
                        <div>{meta.ministryLine2}</div>
                        <div style={{ fontWeight: 700, fontSize: '9px', marginTop: '2px' }}>{meta.ministryLine3}</div>
                      </div>
                    </td>
                  );
                })()}
              </tr>
            </tbody>
          </table>

          {/* Attached Metadata Rows */}
          <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', marginTop: '-1.5px' }}>
            <tbody>
              <tr>
                <td colSpan={2} className="dp-col-handle" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontWeight: 700, fontSize: '13px' }}>
                  {meta.handle}
                </td>
                <td style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontFamily: 'Tajawal, sans-serif', fontWeight: 900, fontSize: '14px' }}>
                  الموضوع
                </td>
                <td className="dp-col-brand" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontWeight: 800, fontSize: '14px', letterSpacing: '0.5px' }}>
                  {meta.brandName}
                </td>
              </tr>
              <tr>
                <td className="dp-col-page" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 6px', fontFamily: 'Tajawal, sans-serif', fontWeight: 700, fontSize: '13px' }}>
                  {meta.duration}
                </td>
                <td className="dp-col-label" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 6px', fontFamily: 'Tajawal, sans-serif', fontWeight: 800, fontSize: '13px', background: '#fafafa' }}>
                  مدة الإنجاز
                </td>
                <td style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontFamily: 'Tajawal, sans-serif', fontSize: '13px' }}>
                  {meta.subject}
                </td>
                <td className="dp-col-brand" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontFamily: 'Tajawal, sans-serif', fontWeight: 800, fontSize: '13px', background: '#fafafa' }}>
                  المادة
                </td>
              </tr>
              <tr>
                <td className="dp-col-page" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 6px', fontFamily: 'Tajawal, sans-serif', fontWeight: 700, fontSize: '13px' }}>
                  {meta.coefficient}
                </td>
                <td className="dp-col-label" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 6px', fontFamily: 'Tajawal, sans-serif', fontWeight: 800, fontSize: '13px', background: '#fafafa' }}>
                  المعامل
                </td>
                <td style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontFamily: 'Tajawal, sans-serif', fontWeight: 600, fontSize: '12.5px' }}>
                  {meta.branch}
                </td>
                <td className="dp-col-brand" style={{ border: '1.5px solid #000', textAlign: 'center', padding: '4px 8px', fontFamily: 'Tajawal, sans-serif', fontWeight: 800, fontSize: '13px', background: '#fafafa' }}>
                  الشعبة والمسلك
                </td>
              </tr>
            </tbody>
          </table>

          {/* Student Strip (Page 1 only — supports Arabic RTL & French LTR) */}
          {meta.showStudentStrip && (
            <table dir={isArabicDoc ? 'rtl' : 'ltr'} style={{ width: '100%', borderCollapse: 'collapse', marginTop: '8px', fontFamily: isArabicDoc ? 'Tajawal, sans-serif' : 'inherit' }}>
              <tbody>
                <tr>
                  <td style={{ width: '120px', border: '1.4px solid #000', background: '#f3f4f6', fontWeight: 700, textAlign: 'center', padding: '4px 6px', fontSize: '12.5px' }}>
                    {isArabicDoc ? 'الاسم الكامل' : 'Nom et prénom'}
                  </td>
                  <td style={{ border: '1.4px solid #000', padding: '4px 8px', color: '#475569', letterSpacing: '1px', textAlign: 'center' }}>....................................................</td>
                  <td style={{ width: '62px', border: '1.4px solid #000', background: '#f3f4f6', fontWeight: 700, textAlign: 'center', padding: '4px 6px', fontSize: '12.5px' }}>
                    {isArabicDoc ? 'القسم' : 'Classe'}
                  </td>
                  <td style={{ width: '125px', border: '1.4px solid #000', padding: '4px 6px', color: '#475569', textAlign: 'center' }}>.......................</td>
                  <td style={{ width: '44px', border: '1.4px solid #000', background: '#f3f4f6', fontWeight: 700, textAlign: 'center', padding: '4px 4px', fontSize: '12.5px' }}>
                    {isArabicDoc ? 'الرقم' : 'N°'}
                  </td>
                  <td style={{ width: '54px', border: '1.4px solid #000', padding: '4px 6px', color: '#475569', textAlign: 'center' }}>.......</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* ── 2. RUNNING HEADER PREVIEW (Pages 2..N indicator) ── */}
        <div style={{
          margin: '12px 0 18px',
          padding: '8px 10px',
          borderRadius: '8px',
          background: '#f8fafc',
          border: '1px dashed #94a3b8',
        }}>
          <div style={{ fontSize: '11px', fontFamily: 'Inter, sans-serif', color: '#64748b', fontWeight: 700, marginBottom: '6px', textAlign: 'left' }}>
            Aperçu de l’en-tête répété automatiquement à partir de la page 2 lors de l’impression :
          </div>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: '6px', height: '50px' }}>
            <div style={{ width: '92px', border: '1.4px solid #000', borderRadius: '7px', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'Tajawal, sans-serif' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 800 }}>الصفحة</div>
              <div style={{ width: '65%', height: '1px', background: '#000', margin: '2px 0' }} />
              <div style={{ fontSize: '12px', fontWeight: 800, direction: 'ltr' }}>2 / {estimatedPages}</div>
            </div>
            <div style={{ flex: 1, border: '1.4px solid #000', borderRadius: '7px', background: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: 'Tajawal, sans-serif', padding: '2px 8px' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 900 }}>
                {meta.isNational
                  ? `موضوع الامتحان الوطني الموحد للبكالوريا - ${meta.semester} -`
                  : `${meta.semester} - ${meta.title} - ${meta.academicYear}`}
              </div>
              <div style={{ fontSize: '11px', fontWeight: 600, color: '#1e293b' }}>مادة : {meta.subject} - {meta.branch}</div>
            </div>
            <div style={{ width: '92px', border: '1.4px solid #000', borderRadius: '7px', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontWeight: 800, fontSize: '12px', padding: '4px' }}>
              {meta.isNational && meta.code ? meta.code : meta.brandName}
            </div>
          </div>
        </div>

        {/* ── 3. EXERCISES & QUESTION CARDS ── */}
        {exercises.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b', fontFamily: 'Inter, sans-serif' }}>
            Aucun exercice dans ce document pour le moment.
          </div>
        ) : (
          exercises.map((ex, eIdx) => {
            const rawSec = lesson?.content?.sections?.[eIdx] || lesson?.sections?.[eIdx];
            const secFigs = rawSec
              ? getSectionImageEntries(rawSec).map(e => ({ ...e.item, figId: e.figId }))
              : [];
            const figMap = buildFigureMapFromList([...secFigs, ...(ex.figures || [])]);
            const renderedExUrls = new Set();
            const onFigStyle = editable ? (figObj, patch) => updateExerciseFigureStyle(eIdx, figObj, patch) : null;
            const preamblePart = partitionTextAndFiguresByPosition(
              ex.preamble || '',
              figMap,
              ex.preambleImages,
              ex.preambleImage,
              renderedExUrls
            );
            const hasPreSideFigs = preamblePart.sideRightFigs.length > 0 || preamblePart.sideLeftFigs.length > 0;
            const hasPreContent = Boolean(preamblePart.cleanedText)
              || preamblePart.topFigs.length > 0
              || preamblePart.bottomFigs.length > 0
              || hasPreSideFigs;
            const isArabicEx = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicDoc || isArabicPrimeText(`${ex.title || ''} ${ex.preamble || ''}`));

            return (
              <div key={ex.id || eIdx} className={isArabicEx ? 'dp-rtl-zone' : ''} style={{ marginBottom: '20px', fontFamily: isArabicEx ? UKIJ_MERDANE_FONT : 'inherit' }}>
                {/* Exercise Header */}
                <div dir={isArabicEx ? 'rtl' : 'ltr'} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <div style={{ fontSize: '16px', fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: '4px', color: '#000', textAlign: isArabicEx ? 'right' : 'left' }}>
                    {renderWithMath(ensureMathDelimiters(ex.title || ''))}{ex.points ? ` (${ex.points} ${isArabicEx ? 'نقط' : 'points'})` : ''} :
                  </div>
                  {editable && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setEditingPreambleIdx(editingPreambleIdx === eIdx ? null : eIdx)}
                        style={{
                          fontSize: '11.5px',
                          fontFamily: 'Tajawal, sans-serif',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          border: '1px solid #93c5fd',
                          background: editingPreambleIdx === eIdx ? '#2563eb' : '#eff6ff',
                          color: editingPreambleIdx === eIdx ? '#fff' : '#1d4ed8',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                        title="Modifier le texte d'introduction (supporte **gras** et LaTeX)"
                      >
                        <Edit3 size={11} /> {editingPreambleIdx === eIdx ? '✓' : (isArabicEx ? 'تعديل التمهيد' : 'Préambule')}
                      </button>
                      <button
                        type="button"
                        onClick={() => addQuestionToExercise(eIdx)}
                        style={{
                          fontSize: '11.5px',
                          fontFamily: 'Tajawal, sans-serif',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#f8fafc',
                          color: '#0f172a',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Plus size={12} /> {isArabicEx ? 'إضافة سؤال' : 'Ajouter une question'}
                      </button>
                    </div>
                  )}
                </div>

                {editable && editingPreambleIdx === eIdx && (
                  <div className="no-print" style={{ marginBottom: '8px', padding: '8px', background: '#f0f9ff', border: '1px dashed #93c5fd', borderRadius: '6px' }}>
                    <textarea
                      rows={3}
                      value={ex.preamble || ''}
                      onChange={e => updateExerciseField(eIdx, { preamble: e.target.value })}
                      placeholder="Ex: **Partie I :** On considère les fonctions..."
                      style={{ width: '100%', padding: '6px', borderRadius: '5px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '12px' }}
                    />
                  </div>
                )}

                {/* Top Figures Above Preamble */}
                {preamblePart.topFigs.map((img, iIdx) =>
                  renderPrimeFigureNode(img, `pre-top-img-${eIdx}-${iIdx}`, onFigStyle)
                )}

                {/* Preamble Text + Side Figures scoped strictly to Preamble (keeps Question 1 card full-width below!) */}
                {hasPreContent && (hasPreSideFigs ? (
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', marginBottom: '10px', width: '100%' }}>
                    {preamblePart.sideLeftFigs.map((img, iIdx) =>
                      renderPrimeFigureNode(img, `pre-sl-img-${eIdx}-${iIdx}`, onFigStyle, true)
                    )}
                    <div dir={isArabicEx ? 'rtl' : 'ltr'} style={{ flex: 1, minWidth: 0, fontSize: isArabicEx ? '14.5px' : '13.5px', lineHeight: 1.65, textAlign: isArabicEx ? 'right' : 'left' }}>
                      {preamblePart.cleanedText && renderPrimeRichWithFigures(preamblePart.cleanedText, figMap, renderedExUrls, onFigStyle)}
                      {preamblePart.bottomFigs.map((img, iIdx) =>
                        renderPrimeFigureNode(img, `pre-img-${eIdx}-${iIdx}`, onFigStyle)
                      )}
                    </div>
                    {preamblePart.sideRightFigs.map((img, iIdx) =>
                      renderPrimeFigureNode(img, `pre-sr-img-${eIdx}-${iIdx}`, onFigStyle, true)
                    )}
                  </div>
                ) : (preamblePart.cleanedText || preamblePart.bottomFigs.length > 0) && (
                  <div dir={isArabicEx ? 'rtl' : 'ltr'} style={{ fontSize: isArabicEx ? '14.5px' : '13.5px', marginBottom: '8px', lineHeight: 1.6, textAlign: isArabicEx ? 'right' : 'left' }}>
                    {preamblePart.cleanedText && renderPrimeRichWithFigures(preamblePart.cleanedText, figMap, renderedExUrls, onFigStyle)}
                    {preamblePart.bottomFigs.map((img, iIdx) =>
                      renderPrimeFigureNode(img, `pre-img-${eIdx}-${iIdx}`, onFigStyle)
                    )}
                  </div>
                ))}

                {/* Question Cards & Parent Stems */}
                {(ex.questions || []).map((q, qIdx) => {
                  const key = `${eIdx}_${qIdx}`;
                  const isEditing = editingQKey === key;
                  const isSolving = solvingQKey === key;
                  const qrDataUrl = qrMap[key] || '';
                  const linesCount = Math.max(3, Math.min(24, Number(q.linesCount) || 5));
                  const minBoxHeight = linesCount * 29 + 14;
                  const graphSvg = q.graph ? buildMathGraphSvg(q.graph, { maxWidth: 500, maxHeight: 300 }) : '';
                  const hasSolution = (q.steps && q.steps.length > 0) || Boolean(q.finalBox) || Boolean(graphSvg) || (q.layout === 'two_columns' && ((q.leftSteps && q.leftSteps.length > 0) || (q.rightSteps && q.rightSteps.length > 0)));
                  const renderedQUrls = new Set();
                  const isArabicQ = meta.docLang === 'ar' ? true : meta.docLang === 'fr' ? false : (isArabicEx || isArabicPrimeText(`${q.text || ''} ${(q.steps || []).join(' ')}`));
                  const qPart = partitionTextAndFiguresByPosition(
                    String(q.text || '').replace(/^\s+/, ''),
                    figMap,
                    q.images,
                    q.image,
                    renderedQUrls
                  );
                  const hasQSideFigs = qPart.sideRightFigs.length > 0 || qPart.sideLeftFigs.length > 0;

                  // Parent Stem Banner (e.g. "2. Calculer les limites suivantes :" before a), b), c) — NO points, NO QR, NO dotted box!)
                  if (q.isStem) {
                    const stemDisplayNum = sanitizePrimeQuestionNumber(q, qIdx);
                    return (
                      <div key={q.id || key} dir={isArabicQ ? 'rtl' : 'ltr'} style={{
                        margin: '10px 0 6px 0',
                        padding: '6px 10px',
                        borderInlineStart: '3px solid #1e3a8a',
                        background: '#f8fafc',
                        display: 'flow-root',
                        fontFamily: isArabicQ ? UKIJ_MERDANE_FONT : 'inherit',
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ fontSize: isArabicQ ? '15px' : '14px', fontWeight: 700, color: '#000', lineHeight: 1.55, flex: 1, textAlign: isArabicQ ? 'right' : 'left' }}>
                            {qPart.topFigs.map((img, iIdx) =>
                              renderPrimeFigureNode(img, `stem-top-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                            )}
                            <div style={{ display: 'block' }}>
                              {qPart.sideRightFigs.map((img, iIdx) =>
                                renderPrimeFigureNode(img, `stem-sr-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                              )}
                              {qPart.sideLeftFigs.map((img, iIdx) =>
                                renderPrimeFigureNode(img, `stem-sl-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                              )}
                              {renderPrimeRichWithFigures(`${stemDisplayNum ? `**${stemDisplayNum}** ` : ''}${qPart.cleanedText}`, figMap, renderedQUrls, onFigStyle)}
                              {hasQSideFigs && <div style={{ clear: 'both' }} />}
                            </div>
                            {qPart.bottomFigs.map((img, iIdx) =>
                              renderPrimeFigureNode(img, `stem-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                            )}
                          </div>
                          {editable && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontFamily: 'Tajawal, sans-serif', fontSize: '11.5px' }}>
                              <button
                                type="button"
                                onClick={() => toggleQuestionStem(eIdx, qIdx)}
                                style={{ padding: '2px 7px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, cursor: 'pointer' }}
                                title="Convertir en carte de question avec barème et pointillés"
                              >
                                ↩️ Convertir en question
                              </button>
                              {qIdx < (ex.questions?.length || 0) - 1 && (
                                <button
                                  type="button"
                                  onClick={() => mergeWithNextQuestion(eIdx, qIdx)}
                                  style={{ padding: '2px 7px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', color: '#0369a1', fontWeight: 700, cursor: 'pointer' }}
                                  title="Fusionner l'énoncé introductif avec la sous-question suivante"
                                >
                                  🔗 Fusionner avec suivante
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setEditingQKey(isEditing ? null : key)}
                                style={{ padding: '2px 7px', borderRadius: '5px', border: '1px solid #93c5fd', background: isEditing ? '#2563eb' : '#eff6ff', color: isEditing ? '#fff' : '#1d4ed8', fontWeight: 700, cursor: 'pointer' }}
                              >
                                {isEditing ? '✓' : '✏️'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteQuestion(eIdx, qIdx)}
                                style={{ padding: '2px 6px', borderRadius: '5px', border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          )}
                        </div>
                        {editable && isEditing && (
                          <div style={{ display: 'grid', gridTemplateColumns: '80px 1fr', gap: '6px', marginTop: '4px' }}>
                            <input
                              value={q.number || ''}
                              onChange={e => updateQuestion(eIdx, qIdx, { number: e.target.value })}
                              style={{ padding: '4px 6px', borderRadius: '5px', border: '1px solid #94a3b8', fontSize: '12px' }}
                            />
                            <input
                              value={q.text || ''}
                              onChange={e => updateQuestion(eIdx, qIdx, { text: e.target.value })}
                              style={{ padding: '4px 6px', borderRadius: '5px', border: '1px solid #94a3b8', fontSize: '12px', fontFamily: 'monospace' }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={q.id || key} className={isArabicQ ? 'dp-rtl-zone' : ''} style={{ border: '1.4px solid #000', marginBottom: '12px', background: '#fff', display: 'flow-root', fontFamily: isArabicQ ? UKIJ_MERDANE_FONT : 'inherit' }}>
                      {/* Top Row: Points | Question Statement | QR Code (auto-mirrors cleanly when dir="rtl") */}
                      <div dir={isArabicQ ? 'rtl' : 'ltr'} style={{ display: 'flex', alignItems: 'stretch', borderBottom: '1.4px solid #000', minHeight: '54px' }}>
                        {/* Barème Cell */}
                        <div style={{
                          width: '70px',
                          flexShrink: 0,
                          background: '#f1f3f5',
                          borderInlineEnd: '1.3px solid #000',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '13.5px',
                          padding: '4px',
                          textAlign: 'center',
                        }}>
                          {editable ? (
                            <input
                              type="text"
                              value={q.points || ''}
                              onChange={e => updateQuestion(eIdx, qIdx, { points: e.target.value })}
                              style={{
                                width: '100%',
                                textAlign: 'center',
                                border: 'none',
                                background: 'transparent',
                                fontWeight: 700,
                                fontSize: '13.5px',
                                fontFamily: 'inherit',
                                color: '#000',
                              }}
                            />
                          ) : formatDisplayPoints(q.points || '1 pt', isArabicQ)}
                        </div>

                        {/* Center Question Statement */}
                        <div style={{ flex: 1, padding: '8px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'center', fontSize: isArabicQ ? '14.5px' : '13.5px', textAlign: isArabicQ ? 'right' : 'left' }}>
                          {qPart.topFigs.map((img, iIdx) =>
                            renderPrimeFigureNode(img, `q-top-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                          )}
                          <div style={{ display: 'block', lineHeight: isArabicQ ? 1.7 : 1.5 }}>
                            {qPart.sideRightFigs.map((img, iIdx) =>
                              renderPrimeFigureNode(img, `q-sr-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                            )}
                            {qPart.sideLeftFigs.map((img, iIdx) =>
                              renderPrimeFigureNode(img, `q-sl-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                            )}
                            {(() => {
                              const qDisplayNum = sanitizePrimeQuestionNumber(q, qIdx);
                              return renderPrimeRichWithFigures(`${qDisplayNum ? `**${qDisplayNum}** ` : ''}${qPart.cleanedText}`, figMap, renderedQUrls, onFigStyle);
                            })()}
                            {hasQSideFigs && <div style={{ clear: 'both' }} />}
                          </div>
                          {qPart.bottomFigs.map((img, iIdx) =>
                            renderPrimeFigureNode(img, `q-img-${eIdx}-${qIdx}-${iIdx}`, onFigStyle)
                          )}
                        </div>

                        {/* QR Cell */}
                        {meta.showQR && (
                          <div
                            style={{
                              width: '70px',
                              flexShrink: 0,
                              background: '#f1f3f5',
                              borderInlineStart: '1.3px solid #000',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '3px',
                            }}
                            title={`QR: ${buildQuestionQrPayload(lesson, meta, eIdx, q, qIdx)}`}
                          >
                            {qrDataUrl ? (
                              <img src={qrDataUrl} alt="QR" style={{ width: '54px', height: '54px', objectFit: 'contain' }} />
                            ) : (
                              <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>QR</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Dotted Answer Zone */}
                      <div style={{ position: 'relative', minHeight: `${minBoxHeight}px`, padding: '6px 12px 10px', background: '#fff' }}>
                        {/* Dotted Lines Background */}
                        <div style={{
                          position: 'absolute',
                          inset: '6px 10px 8px 10px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          pointerEvents: 'none',
                          zIndex: 1,
                        }}>
                          {Array.from({ length: linesCount }).map((_, lIdx) => (
                            <div key={lIdx} style={{ height: '28px', borderBottom: `1.4px dotted ${showSolutions && hasSolution ? 'rgba(51, 65, 85, 0.32)' : '#334155'}`, width: '100%' }} />
                          ))}
                        </div>

                        {/* Detailed Solution Overlay (ONLY visible when showSolutions === true) */}
                        {showSolutions && hasSolution && (
                          <div dir={isArabicQ ? 'rtl' : 'ltr'} style={{
                            position: 'relative',
                            zIndex: 2,
                            color: '#1e3a8a',
                            fontFamily: meta.solutionStyle === 'handwritten'
                              ? (isArabicQ ? UKIJ_MERDANE_FONT : "'Kalam', 'UKIJ Merdane', cursive")
                              : (isArabicQ ? UKIJ_MERDANE_FONT : "'STIX Two Text', 'Times New Roman', 'UKIJ Merdane', serif"),
                            fontSize: isArabicQ ? '14.5px' : '13.5px',
                            lineHeight: '29px',
                            padding: '2px 4px',
                            textAlign: isArabicQ ? 'right' : 'left',
                          }}>
                            {q.layout === 'two_columns' ? (
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', marginBottom: '6px' }}>
                                <div style={{ padding: '2px 8px', borderInlineEnd: '1.4px solid #0f172a' }}>
                                  {q.leftTitle && <div style={{ fontWeight: 700, textDecoration: 'underline' }}>{renderPrimeRichWithFigures(q.leftTitle, figMap)}</div>}
                                  {(q.leftSteps || []).map((st, sIdx) => (
                                    <div key={sIdx}>{renderPrimeRichWithFigures(st, figMap)}</div>
                                  ))}
                                  {q.leftConclusion && (
                                    <div style={{ marginTop: '4px', padding: '3px 6px', background: 'rgba(254, 240, 138, 0.85)', borderRadius: '3px', fontWeight: 700, lineHeight: 1.35 }}>
                                      {renderPrimeRichWithFigures(q.leftConclusion, figMap)}
                                    </div>
                                  )}
                                </div>
                                <div style={{ padding: '2px 8px' }}>
                                  {q.rightTitle && <div style={{ fontWeight: 700, textDecoration: 'underline' }}>{renderPrimeRichWithFigures(q.rightTitle, figMap)}</div>}
                                  {(q.rightSteps || []).map((st, sIdx) => (
                                    <div key={sIdx}>{renderPrimeRichWithFigures(st, figMap)}</div>
                                  ))}
                                  {q.rightConclusion && (
                                    <div style={{ marginTop: '4px', padding: '3px 6px', background: 'rgba(254, 240, 138, 0.85)', borderRadius: '3px', fontWeight: 700, lineHeight: 1.35 }}>
                                      {renderPrimeRichWithFigures(q.rightConclusion, figMap)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              (q.steps || []).map((st, sIdx) => (
                                <div key={sIdx}>{renderPrimeRichWithFigures(st, figMap)}</div>
                              ))
                            )}
                            {graphSvg && (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: '8px 0', gap: '6px' }}>
                                <div dangerouslySetInnerHTML={{ __html: graphSvg }} />
                                {editable && (
                                  <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    justifyContent: 'center',
                                    gap: '8px',
                                    padding: '4px 10px',
                                    background: '#f8fafc',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '8px',
                                    fontFamily: 'Tajawal, sans-serif',
                                    fontSize: '11.5px',
                                    color: '#334155',
                                    lineHeight: 1.2,
                                  }}>
                                    <span style={{ fontWeight: 700 }}>Largeur :</span>
                                    <button
                                      type="button"
                                      onClick={() => updateQuestion(eIdx, qIdx, { graph: { ...q.graph, width: Math.max(220, (q.graph.width || 500) - 40) } })}
                                      style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 700 }}
                                    >−</button>
                                    <strong style={{ minWidth: '42px', textAlign: 'center' }}>{q.graph.width || 500}px</strong>
                                    <button
                                      type="button"
                                      onClick={() => updateQuestion(eIdx, qIdx, { graph: { ...q.graph, width: Math.min(720, (q.graph.width || 500) + 40) } })}
                                      style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 700 }}
                                    >+</button>

                                    <span style={{ fontWeight: 700, marginLeft: '6px' }}>Hauteur :</span>
                                    <button
                                      type="button"
                                      onClick={() => updateQuestion(eIdx, qIdx, { graph: { ...q.graph, height: Math.max(160, (q.graph.height || 300) - 30) } })}
                                      style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 700 }}
                                    >−</button>
                                    <strong style={{ minWidth: '42px', textAlign: 'center' }}>{q.graph.height || 300}px</strong>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextH = Math.min(580, (q.graph.height || 300) + 30);
                                        updateQuestion(eIdx, qIdx, {
                                          graph: { ...q.graph, height: nextH },
                                          linesCount: Math.min(24, Math.max(linesCount, Math.ceil(nextH / 29) + 2)),
                                        });
                                      }}
                                      style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 700 }}
                                    >+</button>

                                    <button
                                      type="button"
                                      onClick={() => updateQuestion(eIdx, qIdx, { graph: { ...q.graph, orthonormal: !q.graph.orthonormal } })}
                                      style={{
                                        marginLeft: '6px',
                                        padding: '3px 8px',
                                        borderRadius: '5px',
                                        border: '1px solid #0284c7',
                                        background: q.graph.orthonormal ? '#0284c7' : '#fff',
                                        color: q.graph.orthonormal ? '#fff' : '#0369a1',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                      title="Basculer entre repère orthonormé 1:1 et repère adapté à la largeur/hauteur"
                                    >
                                      {q.graph.orthonormal ? '📐 Orthonormé (1:1)' : '↔️ Taille adaptée'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                            {q.finalBox && (
                              <div style={{ display: 'flex', justifyContent: 'center', marginTop: '4px' }}>
                                <span style={{
                                  display: 'inline-block',
                                  background: '#fef08a',
                                  border: '1.6px solid #1d4ed8',
                                  borderRadius: '3px',
                                  padding: '2px 12px',
                                  fontWeight: 700,
                                  lineHeight: 1.4,
                                }}>
                                  {renderPrimeRichWithFigures(q.finalBox, figMap)}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Per-question micro-toolbar (Editable mode only) */}
                      {editable && (
                        <div style={{
                          borderTop: '1px solid #e2e8f0',
                          background: '#f8fafc',
                          padding: '5px 10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '6px',
                          fontFamily: 'Tajawal, sans-serif',
                          fontSize: '12px',
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#475569', fontWeight: 700 }}>Lignes pointillées :</span>
                            <button
                              type="button"
                              onClick={() => updateQuestion(eIdx, qIdx, { linesCount: Math.max(MIN_DP_LINES, linesCount - 1), _linesManuallySet: true })}
                              style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Minus size={12} />
                            </button>
                            <strong style={{ minWidth: '18px', textAlign: 'center', color: '#0f172a' }}>{linesCount}</strong>
                            <button
                              type="button"
                              onClick={() => updateQuestion(eIdx, qIdx, { linesCount: Math.min(MAX_DP_LINES, linesCount + 1), _linesManuallySet: true })}
                              style={{ width: '22px', height: '22px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            >
                              <Plus size={12} />
                            </button>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={isSolving}
                              onClick={() => handleSolveSingleQuestion(eIdx, qIdx)}
                              style={{
                                padding: '3px 9px',
                                borderRadius: '6px',
                                border: '1px solid #f59e0b',
                                background: '#fffbeb',
                                color: '#b45309',
                                fontWeight: 700,
                                cursor: isSolving ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              {isSolving ? <Loader2 size={12} className="spin" /> : <Sparkles size={12} />}
                              {isSolving ? 'Résolution...' : 'Corrigé détaillé (IA)'}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleQuestionStem(eIdx, qIdx)}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                                color: '#475569',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Convertir en consigne / en-tête sans barème ni pointillés"
                            >
                              📌 En-tête (sans barème)
                            </button>

                            {qIdx < (ex.questions?.length || 0) - 1 && (
                              <button
                                type="button"
                                onClick={() => mergeWithNextQuestion(eIdx, qIdx)}
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid #cbd5e1',
                                  background: '#fff',
                                  color: '#0369a1',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                                title="Fusionner cette question avec la suivante dans une seule carte"
                              >
                                🔗 Fusionner avec suivante
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const ta = isEditing ? editTextareaRef.current : null;
                                const cursor = (ta && typeof ta.selectionStart === 'number' && ta.selectionStart > 0 && ta.selectionStart < (q.text || '').length)
                                  ? ta.selectionStart
                                  : null;
                                splitQuestionIntoTwo(eIdx, qIdx, cursor);
                                if (isEditing) setEditingQKey(null);
                              }}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: '1px solid #ddd6fe',
                                background: '#f5f3ff',
                                color: '#6d28d9',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Séparer en deux questions distinctes (ou scinder au curseur en mode Modifier)"
                            >
                              <Scissors size={12} /> Scinder en 2
                            </button>

                            <button
                              type="button"
                              onClick={() => updateQuestion(eIdx, qIdx, { layout: q.layout === 'two_columns' ? 'single' : 'two_columns' })}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                background: q.layout === 'two_columns' ? '#e0f2fe' : '#fff',
                                color: q.layout === 'two_columns' ? '#0369a1' : '#334155',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Basculer entre 1 colonne et 2 colonnes"
                            >
                              <Columns size={12} /> {q.layout === 'two_columns' ? '2 colonnes' : '1 colonne'}
                            </button>

                            <button
                              type="button"
                              onClick={() => setEditingQKey(isEditing ? null : key)}
                              style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                border: '1px solid #93c5fd',
                                background: isEditing ? '#2563eb' : '#eff6ff',
                                color: isEditing ? '#fff' : '#1d4ed8',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                            >
                              {isEditing ? <><Check size={12} /> Terminer</> : <><Edit3 size={12} /> Modifier</>}
                            </button>

                            <button
                              type="button"
                              onClick={() => deleteQuestion(eIdx, qIdx)}
                              style={{
                                padding: '3px 6px',
                                borderRadius: '6px',
                                border: '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#dc2626',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                              }}
                              title="Supprimer la question"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Expanded Inline Editor for Question & Concise Solution */}
                      {editable && isEditing && (
                        <div style={{
                          borderTop: '1px dashed #93c5fd',
                          background: '#f0f9ff',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          fontFamily: 'Inter, sans-serif',
                          fontSize: '12.5px',
                        }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 140px', gap: '8px' }}>
                            <label>
                              <span style={{ fontWeight: 700 }}>N°</span>
                              <input
                                value={q.number || ''}
                                onChange={e => updateQuestion(eIdx, qIdx, { number: e.target.value })}
                                style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #94a3b8' }}
                              />
                            </label>
                            <label>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontWeight: 700 }}>Énoncé (LaTeX supporté)</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const ta = editTextareaRef.current;
                                    const cursor = (ta && typeof ta.selectionStart === 'number' && ta.selectionStart > 0 && ta.selectionStart < (q.text || '').length)
                                      ? ta.selectionStart
                                      : null;
                                    splitQuestionIntoTwo(eIdx, qIdx, cursor);
                                    setEditingQKey(null);
                                  }}
                                  style={{
                                    padding: '2px 7px',
                                    borderRadius: '5px',
                                    border: '1px solid #c4b5fd',
                                    background: '#f5f3ff',
                                    color: '#6d28d9',
                                    fontWeight: 700,
                                    fontSize: '11px',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                  }}
                                  title="Placez le curseur là où vous voulez séparer la question puis cliquez ici"
                                >
                                  <Scissors size={11} /> Scinder au curseur
                                </button>
                              </div>
                              <textarea
                                ref={editTextareaRef}
                                rows={2}
                                value={q.text || ''}
                                onChange={e => updateQuestion(eIdx, qIdx, { text: e.target.value })}
                                style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '12px' }}
                              />
                            </label>
                            <label>
                              <span style={{ fontWeight: 700 }}>Lien QR (optionnel)</span>
                              <input
                                value={q.qrUrl || ''}
                                onChange={e => updateQuestion(eIdx, qIdx, { qrUrl: e.target.value })}
                                placeholder="Auto (Question + Barème)"
                                style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #94a3b8', fontSize: '11.5px' }}
                              />
                            </label>
                          </div>

                          {q.layout === 'two_columns' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <div>
                                <span style={{ fontWeight: 700 }}>Étapes colonne gauche (1 ligne par étape) :</span>
                                <textarea
                                  rows={4}
                                  value={(q.leftSteps || []).join('\n')}
                                  onChange={e => updateQuestion(eIdx, qIdx, { leftSteps: e.target.value.split('\n') })}
                                  style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '12px' }}
                                />
                                <input
                                  value={q.leftConclusion || ''}
                                  onChange={e => updateQuestion(eIdx, qIdx, { leftConclusion: e.target.value })}
                                  placeholder="Conclusion gauche (surlignée en jaune)"
                                  style={{ width: '100%', marginTop: '4px', padding: '5px', borderRadius: '6px', border: '1px solid #eab308', background: '#fefce8' }}
                                />
                              </div>
                              <div>
                                <span style={{ fontWeight: 700 }}>Étapes colonne droite (1 ligne par étape) :</span>
                                <textarea
                                  rows={4}
                                  value={(q.rightSteps || []).join('\n')}
                                  onChange={e => updateQuestion(eIdx, qIdx, { rightSteps: e.target.value.split('\n') })}
                                  style={{ width: '100%', padding: '5px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '12px' }}
                                />
                                <input
                                  value={q.rightConclusion || ''}
                                  onChange={e => updateQuestion(eIdx, qIdx, { rightConclusion: e.target.value })}
                                  placeholder="Conclusion droite (surlignée en jaune)"
                                  style={{ width: '100%', marginTop: '4px', padding: '5px', borderRadius: '6px', border: '1px solid #eab308', background: '#fefce8' }}
                                />
                              </div>
                            </div>
                          ) : (
                            <label>
                              <span style={{ fontWeight: 700 }}>Étapes du corrigé détaillé (1 ligne par étape — LaTeX supporté) :</span>
                              <textarea
                                rows={4}
                                value={(q.steps || []).join('\n')}
                                onChange={e => updateQuestion(eIdx, qIdx, { steps: e.target.value.split('\n') })}
                                placeholder="On a : $... = ...$"
                                style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '12px' }}
                              />
                            </label>
                          )}

                          <label>
                            <span style={{ fontWeight: 700 }}>Résultat final / Conclusion encadrée (jaune) :</span>
                            <input
                              value={q.finalBox || ''}
                              onChange={e => updateQuestion(eIdx, qIdx, { finalBox: e.target.value })}
                              placeholder="Ex: $= 1$ ou D'où la fonction $f$ est continue en $-1$."
                              style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1.5px solid #2563eb', background: '#fef9c3', fontWeight: 700 }}
                            />
                          </label>

                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <span style={{ fontWeight: 700 }}>Repère & Courbe mathématique SVG (JSON optionnel) :</span>
                              <div style={{ display: 'flex', gap: '6px' }}>
                                {!q.graph ? (
                                  <button
                                    type="button"
                                    onClick={() => updateQuestion(eIdx, qIdx, {
                                      graph: {
                                        xMin: -2,
                                        xMax: 6,
                                        yMin: -2,
                                        yMax: 5,
                                        curves: [{ expr: 'x - 1 + ln(x)', label: '(C)', domain: [0.05, 6] }],
                                        asymptotes: [{ type: 'vertical', value: 0, label: 'x=0' }],
                                        tangents: [],
                                        points: [{ x: 1, y: 0, label: 'A', project: false }],
                                      },
                                      linesCount: Math.max(linesCount, 12),
                                    })}
                                    style={{ padding: '2px 8px', borderRadius: '5px', border: '1px solid #0284c7', background: '#e0f2fe', color: '#0369a1', fontWeight: 700, cursor: 'pointer', fontSize: '11.5px' }}
                                  >
                                    + Ajouter un repère / courbe
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => updateQuestion(eIdx, qIdx, { graph: null })}
                                    style={{ padding: '2px 8px', borderRadius: '5px', border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontWeight: 700, cursor: 'pointer', fontSize: '11.5px' }}
                                  >
                                    Supprimer le graphique
                                  </button>
                                )}
                              </div>
                            </div>
                            {q.graph && (
                              <textarea
                                rows={5}
                                defaultValue={JSON.stringify(q.graph, null, 2)}
                                key={`${q.id}-graph-${JSON.stringify(q.graph).length}`}
                                onBlur={e => {
                                  const raw = e.target.value.trim();
                                  if (!raw) {
                                    updateQuestion(eIdx, qIdx, { graph: null });
                                    return;
                                  }
                                  try {
                                    const parsed = normalizeGraphSpec(JSON.parse(raw));
                                    if (parsed) updateQuestion(eIdx, qIdx, { graph: parsed });
                                  } catch (_) {}
                                }}
                                style={{ width: '100%', padding: '6px', borderRadius: '6px', border: '1px solid #94a3b8', fontFamily: 'monospace', fontSize: '11.5px' }}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {hasPreSideFigs && <div style={{ clear: 'both' }} />}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
