// src/components/AiFigureEnhancerModal.jsx
// Studio professionnel de régénération vectorielle, tracé analytique exact (Math Plotter + IA),
// import/changement d'image (Upload, Drag & Drop, Ctrl+V) et comparaison interactive Avant/Après.

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  X, Sparkles, Wand2, RefreshCw, CheckCircle, Download, Sliders,
  AlertCircle, FileCheck, ShieldCheck, Upload, RotateCw, Crop,
  ZoomIn, ZoomOut, Columns2, SplitSquareHorizontal, Image as ImageIcon,
  FunctionSquare, History, ClipboardPaste, RotateCcw, Plus, Trash2
} from 'lucide-react';
import useIsMobile from '../hooks/useIsMobile';
import { renderWithMath } from '../utils/mathRenderer';
import {
  extractMathGraphSpecWithAI,
  renderGraphSpecToFigure,
  regenerateMathFigureWithAI,
  enhanceMathLineArt,
  prepareUploadedImageFile,
  cropImageRegion,
  autoTrimWhiteMargins,
  rotateImage90
} from '../utils/aiFigureEnhancer';

const QUICK_CHIPS = [
  { label: 'Sans texte en bas', text: 'Ne pas inclure la légende texte en bas de la figure.' },
  { label: 'Quadrillage fin', text: 'Ajouter un quadrillage fin et discret.' },
  { label: 'Zone hachurée nette', text: 'Reproduire fidèlement le domaine hachuré d’intégrale.' },
  { label: 'Asymptotes rouges', text: 'Tracer les asymptotes en pointillés rouges avec leurs équations.' },
  { label: 'Style TikZ MEN', text: 'Rendu éditorial officiel de manuel marocain (TikZ / STIX).' }
];

const MODE_TABS = [
  { id: 'plotter', label: 'Courbes exactes', sub: 'IA + Traceur', icon: FunctionSquare },
  { id: 'vector', label: 'Vectoriel SVG', sub: 'Géométrie IA', icon: Wand2 },
  { id: 'enhance', label: 'Filtre HD', sub: 'Fidèle 100%', icon: Sliders }
];

const CURVE_PALETTE = ['#15803d', '#c2410c', '#1d4ed8', '#dc2626', '#7c3aed', '#0f766e'];

export default function AiFigureEnhancerModal({
  isOpen,
  onClose,
  imageSrc,
  caption = '',
  onApply
}) {
  const isMobile = useIsMobile();
  const fileInputRef = useRef(null);
  const curtainRef = useRef(null);
  const cropStageRef = useRef(null);
  const cropDragRef = useRef(null);

  // Image source active (modifiable via upload / drop / paste / crop / trim / rotate)
  const [workingImageSrc, setWorkingImageSrc] = useState(imageSrc || '');
  const [sourceName, setSourceName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  // Interactive visual crop state
  const [isCropping, setIsCropping] = useState(false);
  const [cropBox, setCropBox] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [cropImgNatural, setCropImgNatural] = useState({ w: 0, h: 0 });

  // Modes & affichage
  const [activeTab, setActiveTab] = useState('plotter'); // 'plotter' | 'vector' | 'enhance'
  const [viewMode, setViewMode] = useState('curtain');   // 'curtain' | 'split' | 'enhanced' | 'original'
  const [mobilePane, setMobilePane] = useState('preview'); // 'preview' | 'controls'
  const [zoomPct, setZoomPct] = useState(100);
  const [curtainPct, setCurtainPct] = useState(50);
  const [isDraggingCurtain, setIsDraggingCurtain] = useState(false);

  // Résultat généré + historique de session
  const [enhancedUrl, setEnhancedUrl] = useState(null);
  const [generatedSvg, setGeneratedSvg] = useState(null);
  const [graphSpec, setGraphSpec] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successApplied, setSuccessApplied] = useState(false);

  // Consignes IA
  const [customPrompt, setCustomPrompt] = useState('');

  // Paramètres Super-Résolution Canvas
  const [whitening, setWhitening] = useState(215);
  const [contrast, setContrast] = useState(1.42);
  const [sharpness, setSharpness] = useState(0.55);
  const [upscaleFactor, setUpscaleFactor] = useState(2.5);

  const geminiKey = (typeof window !== 'undefined' && window.localStorage
    ? (window.localStorage.getItem('geminiApiKey') || window.localStorage.getItem('gemini_api_key') || '')
    : '').trim();

  const pushHistory = useCallback((entry) => {
    setHistory((prev) => [{ ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }, ...prev].slice(0, 5));
  }, []);

  const runInstantHdPreview = useCallback(async (src) => {
    if (!src) return;
    try {
      const res = await enhanceMathLineArt(src, {
        whiteningThreshold: 215,
        contrast: 1.42,
        sharpness: 0.55,
        upscale: 2.5
      });
      setEnhancedUrl(res.dataUrl);
      setGeneratedSvg(null);
    } catch { /* ignore */ }
  }, []);

  // Initialisation à l'ouverture
  useEffect(() => {
    if (!isOpen) return;
    setWorkingImageSrc(imageSrc || '');
    setSourceName('');
    setEnhancedUrl(null);
    setGeneratedSvg(null);
    setGraphSpec(null);
    setHistory([]);
    setErrorMsg('');
    setStatusMsg('');
    setSuccessApplied(false);
    setZoomPct(100);
    setCurtainPct(50);
    setIsCropping(false);
    setCropBox({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
    setViewMode(imageSrc ? 'curtain' : 'enhanced');
    setMobilePane(imageSrc ? 'preview' : 'controls');

    if (imageSrc) {
      runInstantHdPreview(imageSrc);
    }
  }, [isOpen, imageSrc, runInstantHdPreview]);

  // Import d'une image (Fichier / Drag&Drop / Ctrl+V)
  const handleSelectImageFile = useCallback(async (file) => {
    if (!file) return;
    setErrorMsg('');
    setStatusMsg("Chargement et préparation de l'image...");
    try {
      const prepared = await prepareUploadedImageFile(file);
      setWorkingImageSrc(prepared.dataUrl);
      setSourceName(prepared.name || 'image.png');
      setGraphSpec(null);
      setGeneratedSvg(null);
      setViewMode('curtain');
      await runInstantHdPreview(prepared.dataUrl);
    } catch (err) {
      setErrorMsg(err.message || "Erreur lors de l'importation de l'image.");
    } finally {
      setStatusMsg('');
    }
  }, [runInstantHdPreview]);

  // Collage presse-papier Ctrl+V dans la modale
  useEffect(() => {
    if (!isOpen) return undefined;
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type?.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleSelectImageFile(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen, handleSelectImageFile]);

  // Gestion du curseur Rideau Avant/Après (souris + tactile)
  const updateCurtainFromClientX = useCallback((clientX) => {
    const el = curtainRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setCurtainPct(Math.max(4, Math.min(96, pct)));
  }, []);

  useEffect(() => {
    if (!isDraggingCurtain) return undefined;
    const onMove = (e) => {
      const clientX = e.touches ? e.touches[0]?.clientX : e.clientX;
      if (clientX !== undefined) updateCurtainFromClientX(clientX);
    };
    const onUp = () => setIsDraggingCurtain(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
  }, [isDraggingCurtain, updateCurtainFromClientX]);

  // Pointer drag/resize/draw handlers for interactive visual cropping
  const startCropDrag = useCallback((e, action) => {
    e.preventDefault();
    e.stopPropagation();
    const stageEl = cropStageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const startRelX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const startRelY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cropDragRef.current = {
      action,
      startRelX,
      startRelY,
      orig: { ...cropBox }
    };

    const onPointerMove = (ev) => {
      const drag = cropDragRef.current;
      const el = cropStageRef.current;
      if (!drag || !el) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const curX = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      const curY = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
      const dx = curX - drag.startRelX;
      const dy = curY - drag.startRelY;
      const o = drag.orig;
      const MIN = 0.05;

      if (drag.action === 'draw') {
        const x1 = Math.min(drag.startRelX, curX);
        const y1 = Math.min(drag.startRelY, curY);
        const w = Math.max(MIN, Math.abs(curX - drag.startRelX));
        const h = Math.max(MIN, Math.abs(curY - drag.startRelY));
        setCropBox({
          x: Math.min(x1, 1 - MIN),
          y: Math.min(y1, 1 - MIN),
          w: Math.min(w, 1 - Math.min(x1, 1 - MIN)),
          h: Math.min(h, 1 - Math.min(y1, 1 - MIN))
        });
        return;
      }

      if (drag.action === 'move') {
        const nx = Math.max(0, Math.min(1 - o.w, o.x + dx));
        const ny = Math.max(0, Math.min(1 - o.h, o.y + dy));
        setCropBox({ x: nx, y: ny, w: o.w, h: o.h });
        return;
      }

      let left = o.x;
      let top = o.y;
      let right = o.x + o.w;
      let bottom = o.y + o.h;

      if (drag.action.includes('w')) left = Math.max(0, Math.min(right - MIN, o.x + dx));
      if (drag.action.includes('e')) right = Math.min(1, Math.max(left + MIN, o.x + o.w + dx));
      if (drag.action.includes('n')) top = Math.max(0, Math.min(bottom - MIN, o.y + dy));
      if (drag.action.includes('s')) bottom = Math.min(1, Math.max(top + MIN, o.y + o.h + dy));

      setCropBox({ x: left, y: top, w: right - left, h: bottom - top });
    };

    const onPointerUp = () => {
      cropDragRef.current = null;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }, [cropBox]);

  // Outils rapides sur l'image source
  const handleToggleCropMode = () => {
    if (!workingImageSrc || loading) return;
    if (isCropping) {
      setIsCropping(false);
      return;
    }
    setErrorMsg('');
    setCropBox({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
    setIsCropping(true);
    if (isMobile) setMobilePane('preview');
  };

  const handleApplyManualCrop = async () => {
    if (!workingImageSrc || loading) return;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Application du rognage...');
    try {
      const cropped = await cropImageRegion(workingImageSrc, cropBox);
      setWorkingImageSrc(cropped.dataUrl);
      setIsCropping(false);
      await runInstantHdPreview(cropped.dataUrl);
      pushHistory({ mode: 'enhance', label: `Rogné (${cropped.width}×${cropped.height})`, pngDataUrl: cropped.dataUrl });
    } catch (err) {
      setErrorMsg(err.message || "Erreur lors du rognage de l'image.");
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleAutoTrimSource = async () => {
    if (!workingImageSrc || loading) return;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Recadrage automatique des marges blanches...');
    try {
      const trimmed = await autoTrimWhiteMargins(workingImageSrc, 18);
      setWorkingImageSrc(trimmed.dataUrl);
      setIsCropping(false);
      await runInstantHdPreview(trimmed.dataUrl);
      pushHistory({ mode: 'enhance', label: 'Marges rognées', pngDataUrl: trimmed.dataUrl });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleRotateSource = async () => {
    if (!workingImageSrc || loading) return;
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Rotation de 90°...');
    try {
      const rotated = await rotateImage90(workingImageSrc, true);
      setWorkingImageSrc(rotated.dataUrl);
      await runInstantHdPreview(rotated.dataUrl);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleResetToInitial = () => {
    if (!imageSrc) return;
    setWorkingImageSrc(imageSrc);
    setSourceName('');
    setGraphSpec(null);
    runInstantHdPreview(imageSrc);
  };

  // Moteur 1 : Courbes analytiques exactes (IA -> mathGraphPlotter.js)
  const handleGeneratePrecisionPlotter = async () => {
    if (!workingImageSrc && !customPrompt.trim()) {
      setErrorMsg('Veuillez importer une image ou décrire la courbe à tracer.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Extraction analytique des courbes, repères et zones hachurées...');
    try {
      const res = await extractMathGraphSpecWithAI(workingImageSrc, {
        apiKey: geminiKey,
        caption,
        customInstructions: customPrompt,
        onStatusUpdate: setStatusMsg
      });
      setGraphSpec(res.spec);
      setGeneratedSvg(res.svg);
      setEnhancedUrl(res.pngDataUrl);
      pushHistory({
        mode: 'plotter',
        label: 'Traceur exact',
        pngDataUrl: res.pngDataUrl,
        svg: res.svg,
        spec: res.spec
      });
      setViewMode(workingImageSrc ? 'curtain' : 'enhanced');
      if (isMobile) setMobilePane('preview');
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de tracer automatiquement cette figure.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  // Re-rendu instantané (0 ms) lorsque l'enseignant ajuste les équations / bornes dans l'éditeur live
  const handleUpdateGraphSpecLive = async (nextSpec) => {
    setGraphSpec(nextSpec);
    try {
      const res = await renderGraphSpecToFigure(nextSpec);
      setGeneratedSvg(res.svg);
      setEnhancedUrl(res.pngDataUrl);
      setErrorMsg('');
    } catch {
      // L'utilisateur est peut-être en train de taper une expression incomplète
    }
  };

  // Moteur 2 : Vectoriel libre SVG (Géométrie, 3D, arbres...)
  const handleGenerateAIVector = async () => {
    if (!workingImageSrc && !customPrompt.trim()) {
      setErrorMsg('Veuillez importer une image ou décrire la figure géométrique à créer.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Analyse géométrique et reconstruction vectorielle SVG...');
    try {
      const res = await regenerateMathFigureWithAI(workingImageSrc, {
        apiKey: geminiKey,
        caption,
        customInstructions: customPrompt,
        onStatusUpdate: setStatusMsg
      });
      setGeneratedSvg(res.svg);
      setEnhancedUrl(res.pngDataUrl);
      pushHistory({
        mode: 'vector',
        label: 'SVG IA',
        pngDataUrl: res.pngDataUrl,
        svg: res.svg,
        spec: null
      });
      setViewMode(workingImageSrc ? 'curtain' : 'enhanced');
      if (isMobile) setMobilePane('preview');
    } catch (err) {
      setErrorMsg(err.message || 'Erreur lors de la régénération vectorielle IA.');
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  // Moteur 3 : Filtre Super-Résolution HD Canvas
  const handleApplyCanvasFilter = async () => {
    if (!workingImageSrc) {
      setErrorMsg('Veuillez d’abord importer une image à améliorer.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setStatusMsg('Application du filtre HD et nettoyage du fond...');
    try {
      const res = await enhanceMathLineArt(workingImageSrc, {
        whiteningThreshold: whitening,
        contrast,
        sharpness,
        upscale: upscaleFactor
      });
      setEnhancedUrl(res.dataUrl);
      setGeneratedSvg(null);
      pushHistory({
        mode: 'enhance',
        label: `HD ${upscaleFactor}x`,
        pngDataUrl: res.dataUrl,
        svg: null,
        spec: null
      });
      setViewMode('curtain');
      if (isMobile) setMobilePane('preview');
    } catch (err) {
      setErrorMsg("Erreur lors de l'amélioration HD : " + err.message);
    } finally {
      setLoading(false);
      setStatusMsg('');
    }
  };

  const handleApplyAndSave = () => {
    const finalOutput = enhancedUrl || workingImageSrc;
    if (!finalOutput) return;
    if (onApply) onApply(finalOutput);
    setSuccessApplied(true);
    setTimeout(() => {
      setSuccessApplied(false);
      onClose();
    }, 650);
  };

  const handleDownloadPNG = () => {
    const url = enhancedUrl || workingImageSrc;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `Figure_Math_HD_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadSVG = () => {
    if (!generatedSvg) return;
    const blob = new Blob([generatedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Figure_Math_Vector_${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const appendChip = (chipText) => {
    setCustomPrompt((prev) => {
      const t = prev.trim();
      if (!t) return chipText;
      if (t.includes(chipText)) return prev;
      return `${t} ${chipText}`;
    });
  };

  if (!isOpen) return null;

  const canApply = Boolean(enhancedUrl || workingImageSrc) && !loading;

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setIsDragOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) handleSelectImageFile(file);
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '1rem',
        direction: 'ltr',
        boxSizing: 'border-box'
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectImageFile(f);
          e.target.value = '';
        }}
      />

      <div
        style={{
          width: isMobile ? '100vw' : '96vw',
          maxWidth: isMobile ? '100vw' : 1240,
          height: isMobile ? '100dvh' : '92vh',
          maxHeight: isMobile ? '100dvh' : 880,
          background: 'var(--bg-card)',
          color: 'var(--text-main)',
          borderRadius: isMobile ? 0 : 22,
          border: isDragOver ? '2px dashed var(--violet)' : '1px solid var(--border)',
          boxShadow: '0 28px 80px rgba(0, 0, 0, 0.35)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          position: 'relative'
        }}
      >
        {/* Drag-and-Drop Overlay */}
        {isDragOver && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 40,
            background: 'rgba(99, 102, 241, 0.14)', backdropFilter: 'blur(4px)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
            pointerEvents: 'none'
          }}>
            <div style={{
              width: 64, height: 64, borderRadius: 20, background: 'var(--violet)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <Upload size={30} />
            </div>
            <div style={{ fontSize: '1.05rem', fontWeight: 850, color: 'var(--text-main)' }}>
              Déposez votre image de figure ici
            </div>
          </div>
        )}

        {/* ══ HEADER ══ */}
        <div style={{
          padding: isMobile ? '0.75rem 0.9rem' : '0.9rem 1.35rem',
          background: 'var(--surface-1)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
            <div style={{
              width: isMobile ? 36 : 40, height: isMobile ? 36 : 40, borderRadius: 12,
              background: 'linear-gradient(135deg, var(--violet), #0ea5e9)',
              color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, boxShadow: '0 6px 18px rgba(99,102,241,0.32)'
            }}>
              <Sparkles size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: isMobile ? '0.92rem' : '1.04rem', fontWeight: 850, color: 'var(--text-main)' }}>
                  Studio Figures &amp; Courbes IA
                </h3>
                <span style={{
                  fontSize: '0.68rem', fontWeight: 800, padding: '0.16rem 0.55rem', borderRadius: 99,
                  background: 'var(--violet-soft)', color: 'var(--violet)', border: '1px solid rgba(99,102,241,0.28)'
                }}>
                  Math Plotter + SVG HD
                </span>
              </div>
              {!isMobile && (
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Tracé analytique exact, reconstruction vectorielle SVG, import d&apos;image (glisser / Ctrl+V) et comparaison interactive
                </p>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-outline"
              style={{
                padding: isMobile ? '0.4rem 0.65rem' : '0.45rem 0.85rem',
                borderRadius: 10, fontSize: '0.76rem', fontWeight: 750,
                display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
              }}
              title="Importer ou remplacer l'image source (ou coller avec Ctrl+V)"
            >
              <Upload size={14} />
              <span>{workingImageSrc ? (isMobile ? 'Changer' : "Changer l'image") : 'Importer'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              style={{
                width: 34, height: 34, borderRadius: 10,
                border: '1px solid var(--border)', background: 'var(--surface-2)',
                color: 'var(--text-muted)', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Mobile Segmented Switcher */}
        {isMobile && (
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem',
            padding: '0.5rem 0.75rem', background: 'var(--surface-2)',
            borderBottom: '1px solid var(--border)', flexShrink: 0
          }}>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              style={{
                padding: '0.46rem', borderRadius: 10, border: 'none',
                background: mobilePane === 'preview' ? 'var(--violet)' : 'transparent',
                color: mobilePane === 'preview' ? '#fff' : 'var(--text-muted)',
                fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer'
              }}
            >
              Aperçu &amp; Comparaison
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('controls')}
              style={{
                padding: '0.46rem', borderRadius: 10, border: 'none',
                background: mobilePane === 'controls' ? 'var(--violet)' : 'transparent',
                color: mobilePane === 'controls' ? '#fff' : 'var(--text-muted)',
                fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer'
              }}
            >
              Outils &amp; Génération IA
            </button>
          </div>
        )}

        {/* ══ BODY ══ */}
        <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>

          {/* ── LEFT SIDEBAR: CONTROLS ── */}
          {(!isMobile || mobilePane === 'controls') && (
            <div style={{
              width: isMobile ? '100%' : 395,
              flexShrink: 0,
              borderRight: isMobile ? 'none' : '1px solid var(--border)',
              background: 'var(--surface-1)',
              padding: '0.95rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              overflowY: 'auto'
            }}>

              {/* Source Image Mini-Card + Upload/Prep Controls */}
              <div style={{
                padding: '0.7rem', borderRadius: 13,
                background: 'var(--bg-card)', border: '1px solid var(--border)',
                display: 'flex', flexDirection: 'column', gap: '0.55rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    Image source
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ClipboardPaste size={11} /> Ctrl+V / Glisser
                  </span>
                </div>

                {workingImageSrc ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: 54, height: 54, borderRadius: 9, background: '#fff',
                      border: '1px solid var(--border)', overflow: 'hidden', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 3
                    }}>
                      <img src={workingImageSrc} alt="Source" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {sourceName || caption || 'Figure chargée'}
                      </div>
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-outline" style={{ padding: '0.24rem 0.5rem', borderRadius: 7, fontSize: '0.69rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Upload size={11} /> Changer
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleCropMode}
                          disabled={loading}
                          className="btn-outline"
                          title="Rogner manuellement ou supprimer les marges"
                          style={{
                            padding: '0.24rem 0.5rem',
                            borderRadius: 7,
                            fontSize: '0.69rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            background: isCropping ? 'var(--violet)' : undefined,
                            color: isCropping ? '#fff' : undefined,
                            borderColor: isCropping ? 'var(--violet)' : undefined
                          }}
                        >
                          <Crop size={11} /> {isCropping ? 'Rognage actif' : 'Rogner'}
                        </button>
                        <button type="button" onClick={handleRotateSource} disabled={loading} className="btn-outline" title="Pivoter de 90°" style={{ padding: '0.24rem 0.5rem', borderRadius: 7, fontSize: '0.69rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <RotateCw size={11} /> 90°
                        </button>
                        {imageSrc && workingImageSrc !== imageSrc && (
                          <button type="button" onClick={handleResetToInitial} className="btn-outline" title="Revenir à l'image initiale" style={{ padding: '0.24rem 0.48rem', borderRadius: 7, fontSize: '0.69rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <RotateCcw size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      padding: '0.9rem', borderRadius: 10, border: '1.5px dashed var(--border)',
                      background: 'var(--surface-2)', color: 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 700
                    }}
                  >
                    <Upload size={18} style={{ color: 'var(--violet)' }} />
                    <span>Importer une image (ou coller Ctrl+V)</span>
                  </button>
                )}
              </div>

              {/* Method Selector (3 Engines) */}
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Moteur de reconstruction
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
                  {MODE_TABS.map((t) => {
                    const active = activeTab === t.id;
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveTab(t.id)}
                        style={{
                          padding: '0.55rem 0.35rem', borderRadius: 11,
                          border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                          background: active ? 'var(--violet-soft)' : 'var(--bg-card)',
                          color: active ? 'var(--violet)' : 'var(--text-muted)',
                          cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2
                        }}
                      >
                        <Icon size={16} />
                        <span style={{ fontSize: '0.71rem', fontWeight: 800, lineHeight: 1.15 }}>{t.label}</span>
                        <span style={{ fontSize: '0.63rem', opacity: 0.8 }}>{t.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── ENGINE 1 & 2 SHARED PROMPT + ACTION PANEL ── */}
              {(activeTab === 'plotter' || activeTab === 'vector') && (
                <div style={{
                  padding: '0.85rem', borderRadius: 14,
                  background: 'var(--bg-card)', border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '0.7rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <ShieldCheck size={17} style={{ color: 'var(--emerald)', flexShrink: 0, marginTop: 2 }} />
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {activeTab === 'plotter' ? (
                        <>
                          Extrait les équations exactes de {renderWithMath('$(C_f)$')}, les asymptotes et les domaines hachurés, puis les trace au pixel près via le <strong>traceur mathématique</strong>.
                        </>
                      ) : (
                        <>
                          Reconstruit en <strong>Vector SVG</strong> pur qualité TikZ tout schéma géométrique, solide 3D, cercle trigonométrique ou arbre de probabilités.
                        </>
                      )}
                    </div>
                  </div>

                  {caption && (
                    <div style={{ fontSize: '0.73rem', background: 'var(--surface-2)', padding: '0.45rem 0.65rem', borderRadius: 8, border: '1px solid var(--border)' }}>
                      <strong style={{ color: 'var(--text-main)' }}>Légende :</strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>{renderWithMath(caption)}</span>
                    </div>
                  )}

                  {/* Quick Refinement Chips */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
                    {QUICK_CHIPS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => appendChip(c.text)}
                        style={{
                          fontSize: '0.68rem', fontWeight: 700, padding: '0.24rem 0.52rem', borderRadius: 99,
                          border: '1px solid var(--border)', background: 'var(--surface-2)',
                          color: 'var(--text-main)', cursor: 'pointer'
                        }}
                      >
                        + {c.label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label style={{ fontSize: '0.71rem', fontWeight: 750, color: 'var(--text-muted)', display: 'block', marginBottom: '0.28rem' }}>
                      Instructions ou équations (optionnel) :
                    </label>
                    <textarea
                      rows={3}
                      className="input-control"
                      placeholder={activeTab === 'plotter'
                        ? "Ex : g(x) = 1 - ln(x) en vert, h(x) = x^3 en orange, hachurer l'aire entre 0 et e..."
                        : "Ex : Triangle ABC rectangle en A, hauteur AH, cercle circonscrit en bleu..."}
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      style={{ width: '100%', padding: '0.55rem 0.65rem', borderRadius: 10, fontSize: '0.77rem', resize: 'vertical' }}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={activeTab === 'plotter' ? handleGeneratePrecisionPlotter : handleGenerateAIVector}
                    className="btn"
                    style={{
                      width: '100%', padding: '0.68rem', borderRadius: 11, fontSize: '0.82rem', fontWeight: 800,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem'
                    }}
                  >
                    {loading ? (
                      <><RefreshCw size={15} className="animate-spin" /> Traitement IA en cours...</>
                    ) : activeTab === 'plotter' ? (
                      <><FunctionSquare size={15} /> Analyser &amp; Tracer exactement (IA)</>
                    ) : (
                      <><Wand2 size={15} /> Régénérer en Vectoriel SVG (IA)</>
                    )}
                  </button>
                </div>
              )}

              {/* ── LIVE FORMULA & BOUNDS MINI-EDITOR (0ms Re-render after Plotter) ── */}
              {activeTab === 'plotter' && graphSpec && (
                <div style={{
                  padding: '0.8rem', borderRadius: 14,
                  background: 'var(--bg-card)', border: '1px solid rgba(99,102,241,0.32)',
                  display: 'flex', flexDirection: 'column', gap: '0.6rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.73rem', fontWeight: 850, color: 'var(--violet)' }}>
                      ⚡ Ajustement mathématique en direct
                    </span>
                    <label style={{ fontSize: '0.69rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={graphSpec.showGrid !== false}
                        onChange={(e) => handleUpdateGraphSpecLive({ ...graphSpec, showGrid: e.target.checked })}
                      />
                      Grille
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
                    {['xMin', 'xMax', 'yMin', 'yMax'].map((key) => (
                      <div key={key}>
                        <label style={{ fontSize: '0.64rem', fontWeight: 700, color: 'var(--text-muted)' }}>{key}</label>
                        <input
                          type="number"
                          step="0.5"
                          className="input-control"
                          value={graphSpec[key]}
                          onChange={(e) => handleUpdateGraphSpecLive({ ...graphSpec, [key]: Number(e.target.value) })}
                          style={{ width: '100%', padding: '0.28rem 0.35rem', borderRadius: 7, fontSize: '0.74rem' }}
                        />
                      </div>
                    ))}
                  </div>

                  {(graphSpec.curves || []).map((c, idx) => (
                    <div key={idx} style={{ display: 'grid', gridTemplateColumns: '28px 1fr 56px 26px', gap: '0.3rem', alignItems: 'center' }}>
                      <input
                        type="color"
                        value={c.color || '#1d4ed8'}
                        onChange={(e) => {
                          const nextCurves = graphSpec.curves.map((item, i) => (i === idx ? { ...item, color: e.target.value } : item));
                          handleUpdateGraphSpecLive({ ...graphSpec, curves: nextCurves });
                        }}
                        style={{ width: 28, height: 28, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
                      />
                      <input
                        type="text"
                        className="input-control"
                        value={c.expr}
                        onChange={(e) => {
                          const nextCurves = graphSpec.curves.map((item, i) => (i === idx ? { ...item, expr: e.target.value } : item));
                          handleUpdateGraphSpecLive({ ...graphSpec, curves: nextCurves });
                        }}
                        placeholder="ex: 1 - ln(x)"
                        style={{ width: '100%', padding: '0.3rem 0.45rem', borderRadius: 7, fontSize: '0.74rem', fontFamily: 'monospace' }}
                      />
                      <input
                        type="text"
                        className="input-control"
                        value={c.label || ''}
                        onChange={(e) => {
                          const nextCurves = graphSpec.curves.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item));
                          handleUpdateGraphSpecLive({ ...graphSpec, curves: nextCurves });
                        }}
                        placeholder="(Cf)"
                        style={{ width: '100%', padding: '0.3rem 0.35rem', borderRadius: 7, fontSize: '0.72rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextCurves = graphSpec.curves.filter((_, i) => i !== idx);
                          handleUpdateGraphSpecLive({ ...graphSpec, curves: nextCurves });
                        }}
                        style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: 2 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      const nextColor = CURVE_PALETTE[(graphSpec.curves?.length || 0) % CURVE_PALETTE.length];
                      handleUpdateGraphSpecLive({
                        ...graphSpec,
                        curves: [...(graphSpec.curves || []), { expr: 'x', label: '(D)', color: nextColor, strokeWidth: 2, dashed: false }]
                      });
                    }}
                    className="btn-outline"
                    style={{ padding: '0.32rem 0.6rem', borderRadius: 8, fontSize: '0.71rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                  >
                    <Plus size={13} /> Ajouter une courbe / droite
                  </button>
                </div>
              )}

              {/* ── ENGINE 3: CANVAS HD FILTER ── */}
              {activeTab === 'enhance' && (
                <div style={{
                  padding: '0.85rem', borderRadius: 14,
                  background: 'var(--bg-card)', border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '0.75rem'
                }}>
                  <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    Nettoyage matriciel instantané fidèle à <strong>100%</strong> au tracé d&apos;origine avec fond blanc pur et préservation des couleurs.
                  </p>

                  {[
                    { label: 'Blanchiment du fond', val: whitening, display: `${whitening}`, min: 165, max: 245, step: 1, set: setWhitening },
                    { label: 'Contraste de l’encre', val: contrast, display: `${contrast.toFixed(2)}x`, min: 1.0, max: 2.2, step: 0.05, set: setContrast },
                    { label: 'Netteté des traits', val: sharpness, display: `${Math.round(sharpness * 100)}%`, min: 0.05, max: 1.0, step: 0.05, set: setSharpness }
                  ].map((sl) => (
                    <div key={sl.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.73rem', fontWeight: 700, marginBottom: 3 }}>
                        <span>{sl.label}</span>
                        <span style={{ color: 'var(--violet)' }}>{sl.display}</span>
                      </div>
                      <input
                        type="range" min={sl.min} max={sl.max} step={sl.step} value={sl.val}
                        onChange={(e) => sl.set(Number(e.target.value))}
                        style={{ width: '100%', accentColor: 'var(--violet)', cursor: 'pointer' }}
                      />
                    </div>
                  ))}

                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, marginBottom: 4 }}>Facteur d&apos;agrandissement :</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
                      {[1.5, 2.0, 2.5, 3.5].map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setUpscaleFactor(sc)}
                          style={{
                            padding: '0.35rem 0', borderRadius: 8, fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer',
                            border: upscaleFactor === sc ? '1px solid var(--violet)' : '1px solid var(--border)',
                            background: upscaleFactor === sc ? 'var(--violet)' : 'var(--surface-2)',
                            color: upscaleFactor === sc ? '#fff' : 'var(--text-main)'
                          }}
                        >
                          {sc}x HD
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyCanvasFilter}
                    disabled={loading || !workingImageSrc}
                    className="btn"
                    style={{ width: '100%', padding: '0.62rem', borderRadius: 10, fontSize: '0.8rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                  >
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Appliquer le filtre HD
                  </button>
                </div>
              )}

              {/* Session History Strip */}
              {history.length > 0 && (
                <div style={{
                  padding: '0.65rem 0.75rem', borderRadius: 12,
                  background: 'var(--bg-card)', border: '1px solid var(--border)'
                }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <History size={12} /> Versions générées ({history.length})
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', overflowX: 'auto', paddingBottom: 2 }}>
                    {history.map((item) => {
                      const selected = enhancedUrl === item.pngDataUrl;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setEnhancedUrl(item.pngDataUrl);
                            setGeneratedSvg(item.svg);
                            if (item.spec) setGraphSpec(item.spec);
                          }}
                          style={{
                            border: selected ? '2px solid var(--emerald)' : '1px solid var(--border)',
                            borderRadius: 9, background: '#fff', padding: 3, cursor: 'pointer',
                            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, minWidth: 64, flexShrink: 0
                          }}
                        >
                          <img src={item.pngDataUrl} alt={item.label} style={{ width: 54, height: 38, objectFit: 'contain' }} />
                          <span style={{ fontSize: '0.6rem', fontWeight: 800, color: '#0f172a' }}>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div style={{
                  background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.32)',
                  borderRadius: 10, padding: '0.6rem 0.7rem', color: '#ef4444', fontSize: '0.75rem',
                  display: 'flex', alignItems: 'flex-start', gap: '0.45rem', lineHeight: 1.45
                }}>
                  <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {statusMsg && (
                <div style={{
                  background: 'var(--violet-soft)', border: '1px solid rgba(99,102,241,0.3)',
                  borderRadius: 10, padding: '0.58rem 0.7rem', color: 'var(--violet)', fontSize: '0.74rem', fontWeight: 700,
                  display: 'flex', alignItems: 'center', gap: '0.45rem'
                }}>
                  <RefreshCw size={14} className="animate-spin" style={{ flexShrink: 0 }} />
                  <span>{statusMsg}</span>
                </div>
              )}
            </div>
          )}

          {/* ── RIGHT PANEL: INTERACTIVE STUDIO STAGE ── */}
          {(!isMobile || mobilePane === 'preview') && (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-main)', overflow: 'hidden' }}>

              {/* Preview Toolbar (switches to dedicated Crop Toolbar while cropping) */}
              {isCropping && workingImageSrc ? (
                <div style={{
                  padding: '0.5rem 0.9rem', borderBottom: '1px solid rgba(99,102,241,0.3)',
                  background: 'var(--violet-soft)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.76rem', fontWeight: 800, color: 'var(--violet)' }}>
                      <Crop size={14} /> Mode Rognage interactif
                    </span>
                    {cropImgNatural.w > 0 && (
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: 'var(--bg-card)', color: 'var(--text-main)', border: '1px solid var(--border)' }}>
                        {Math.round(cropBox.w * cropImgNatural.w)} × {Math.round(cropBox.h * cropImgNatural.h)} px
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={handleAutoTrimSource}
                      disabled={loading}
                      className="btn-outline"
                      style={{ padding: '0.3rem 0.6rem', borderRadius: 8, fontSize: '0.72rem', fontWeight: 700, background: 'var(--bg-card)' }}
                      title="Supprimer automatiquement les marges blanches"
                    >
                      Auto-marges
                    </button>
                    <button
                      type="button"
                      onClick={() => setCropBox({ x: 0, y: 0, w: 1, h: 1 })}
                      className="btn-outline"
                      style={{ padding: '0.3rem 0.55rem', borderRadius: 8, fontSize: '0.72rem', fontWeight: 700, background: 'var(--bg-card)' }}
                    >
                      Tout
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCropping(false)}
                      className="btn-outline"
                      style={{ padding: '0.3rem 0.6rem', borderRadius: 8, fontSize: '0.72rem', fontWeight: 700, background: 'var(--bg-card)' }}
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyManualCrop}
                      disabled={loading}
                      style={{
                        padding: '0.34rem 0.85rem', borderRadius: 8, border: 'none',
                        background: '#059669', color: '#fff', fontSize: '0.74rem', fontWeight: 800,
                        cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5
                      }}
                    >
                      <CheckCircle size={13} /> Appliquer le rognage
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{
                  padding: '0.5rem 0.9rem', borderBottom: '1px solid var(--border)',
                  background: 'var(--surface-1)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {[
                      { id: 'curtain', label: 'Avant / Après', icon: SplitSquareHorizontal, disabled: !workingImageSrc || !enhancedUrl },
                      { id: 'split', label: 'Côte à côte', icon: Columns2, disabled: !workingImageSrc },
                      { id: 'enhanced', label: 'Résultat', icon: Sparkles, disabled: false },
                      { id: 'original', label: 'Source', icon: ImageIcon, disabled: !workingImageSrc }
                    ].map((m) => {
                      const Icon = m.icon;
                      const active = viewMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={m.disabled}
                          onClick={() => setViewMode(m.id)}
                          style={{
                            padding: '0.3rem 0.6rem', borderRadius: 8, fontSize: '0.72rem', fontWeight: 750,
                            border: active ? '1px solid var(--violet)' : '1px solid var(--border)',
                            background: active ? 'var(--violet-soft)' : 'var(--bg-card)',
                            color: active ? 'var(--violet)' : 'var(--text-muted)',
                            opacity: m.disabled ? 0.45 : 1,
                            cursor: m.disabled ? 'not-allowed' : 'pointer',
                            display: 'inline-flex', alignItems: 'center', gap: 4
                          }}
                        >
                          <Icon size={13} />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Zoom Controls */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <button type="button" onClick={() => setZoomPct((z) => Math.max(50, z - 25))} className="btn-outline" style={{ padding: '0.26rem 0.45rem', borderRadius: 7 }} title="Dézoomer">
                      <ZoomOut size={13} />
                    </button>
                    <button type="button" onClick={() => setZoomPct(100)} className="btn-outline" style={{ padding: '0.24rem 0.5rem', borderRadius: 7, fontSize: '0.7rem', fontWeight: 800 }}>
                      {zoomPct}%
                    </button>
                    <button type="button" onClick={() => setZoomPct((z) => Math.min(250, z + 25))} className="btn-outline" style={{ padding: '0.26rem 0.45rem', borderRadius: 7 }} title="Zoomer">
                      <ZoomIn size={13} />
                    </button>
                  </div>
                </div>
              )}

              {/* Canvas Area */}
              <div style={{
                flex: 1, overflow: 'auto', padding: isMobile ? '0.75rem' : '1.15rem',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                backgroundImage: 'radial-gradient(var(--border) 1px, transparent 1px)',
                backgroundSize: '18px 18px'
              }}>

                {/* INTERACTIVE VISUAL CROP STAGE */}
                {isCropping && workingImageSrc ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem', maxWidth: '100%' }}>
                    <div
                      ref={cropStageRef}
                      onPointerDown={(e) => startCropDrag(e, 'draw')}
                      style={{
                        position: 'relative',
                        display: 'inline-block',
                        background: '#ffffff',
                        borderRadius: 12,
                        border: '2px solid var(--violet)',
                        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
                        overflow: 'hidden',
                        userSelect: 'none',
                        touchAction: 'none',
                        cursor: 'crosshair',
                        lineHeight: 0
                      }}
                    >
                      <img
                        src={workingImageSrc}
                        alt="Zone à rogner"
                        draggable={false}
                        onLoad={(e) => {
                          setCropImgNatural({
                            w: e.currentTarget.naturalWidth || e.currentTarget.width,
                            h: e.currentTarget.naturalHeight || e.currentTarget.height
                          });
                        }}
                        style={{
                          display: 'block',
                          maxWidth: isMobile ? '86vw' : '720px',
                          maxHeight: isMobile ? '52vh' : '60vh',
                          width: 'auto',
                          height: 'auto',
                          pointerEvents: 'none'
                        }}
                      />

                      {/* 4 Darkened Mask Bands around the Crop Selection */}
                      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: `${cropBox.y * 100}%`, background: 'rgba(15, 23, 42, 0.52)', pointerEvents: 'none' }} />
                      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${Math.max(0, (1 - cropBox.y - cropBox.h) * 100)}%`, background: 'rgba(15, 23, 42, 0.52)', pointerEvents: 'none' }} />
                      <div style={{ position: 'absolute', left: 0, top: `${cropBox.y * 100}%`, height: `${cropBox.h * 100}%`, width: `${cropBox.x * 100}%`, background: 'rgba(15, 23, 42, 0.52)', pointerEvents: 'none' }} />
                      <div style={{ position: 'absolute', right: 0, top: `${cropBox.y * 100}%`, height: `${cropBox.h * 100}%`, width: `${Math.max(0, (1 - cropBox.x - cropBox.w) * 100)}%`, background: 'rgba(15, 23, 42, 0.52)', pointerEvents: 'none' }} />

                      {/* Draggable & Resizable Crop Rectangle */}
                      <div
                        onPointerDown={(e) => startCropDrag(e, 'move')}
                        style={{
                          position: 'absolute',
                          left: `${cropBox.x * 100}%`,
                          top: `${cropBox.y * 100}%`,
                          width: `${cropBox.w * 100}%`,
                          height: `${cropBox.h * 100}%`,
                          border: '2px solid #ffffff',
                          boxShadow: '0 0 0 1px rgba(79, 70, 229, 0.9), inset 0 0 0 1px rgba(79, 70, 229, 0.6)',
                          cursor: 'move',
                          touchAction: 'none'
                        }}
                      >
                        {/* Rule-of-thirds guides */}
                        <div style={{ position: 'absolute', left: '33.33%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.45)', pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', left: '66.66%', top: 0, bottom: 0, width: 1, background: 'rgba(255,255,255,0.45)', pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', top: '33.33%', left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.45)', pointerEvents: 'none' }} />
                        <div style={{ position: 'absolute', top: '66.66%', left: 0, right: 0, height: 1, background: 'rgba(255,255,255,0.45)', pointerEvents: 'none' }} />

                        {/* 8 Resize Handles */}
                        {[
                          { id: 'nw', style: { top: -6, left: -6, cursor: 'nwse-resize' } },
                          { id: 'n',  style: { top: -6, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' } },
                          { id: 'ne', style: { top: -6, right: -6, cursor: 'nesw-resize' } },
                          { id: 'e',  style: { top: '50%', right: -6, transform: 'translateY(-50%)', cursor: 'ew-resize' } },
                          { id: 'se', style: { bottom: -6, right: -6, cursor: 'nwse-resize' } },
                          { id: 's',  style: { bottom: -6, left: '50%', transform: 'translateX(-50%)', cursor: 'ns-resize' } },
                          { id: 'sw', style: { bottom: -6, left: -6, cursor: 'nesw-resize' } },
                          { id: 'w',  style: { top: '50%', left: -6, transform: 'translateY(-50%)', cursor: 'ew-resize' } }
                        ].map((h) => (
                          <div
                            key={h.id}
                            onPointerDown={(e) => startCropDrag(e, h.id)}
                            style={{
                              position: 'absolute',
                              width: 12,
                              height: 12,
                              borderRadius: 3,
                              background: '#ffffff',
                              border: '2px solid var(--violet)',
                              boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
                              touchAction: 'none',
                              ...h.style
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600, textAlign: 'center' }}>
                      Glissez les poignées ou tracez un cadre sur la zone à conserver, puis cliquez sur <strong>Appliquer le rognage</strong>.
                    </div>
                  </div>
                ) : !workingImageSrc && !enhancedUrl ? (
                  <div style={{
                    maxWidth: 420, textAlign: 'center', padding: '2rem 1.5rem', borderRadius: 20,
                    background: 'var(--bg-card)', border: '1.5px dashed var(--border)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem'
                  }}>
                    <div style={{ width: 54, height: 54, borderRadius: 16, background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Upload size={26} />
                    </div>
                    <div style={{ fontWeight: 850, fontSize: '1rem' }}>Importez une figure ou décrivez une courbe</div>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                      Glissez-déposez une image, collez une capture avec <strong>Ctrl+V</strong>, ou choisissez un fichier depuis votre appareil.
                    </p>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="btn" style={{ padding: '0.55rem 1.1rem', borderRadius: 10, fontSize: '0.8rem', fontWeight: 800 }}>
                      <Upload size={15} /> Choisir une image
                    </button>
                  </div>
                ) : viewMode === 'curtain' && workingImageSrc && enhancedUrl ? (
                  /* VIEW 1: INTERACTIVE BEFORE/AFTER CURTAIN SLIDER */
                  <div
                    ref={curtainRef}
                    onMouseDown={(e) => { setIsDraggingCurtain(true); updateCurtainFromClientX(e.clientX); }}
                    onTouchStart={(e) => { setIsDraggingCurtain(true); if (e.touches[0]) updateCurtainFromClientX(e.touches[0].clientX); }}
                    style={{
                      position: 'relative',
                      width: `${Math.min(100, zoomPct)}%`,
                      maxWidth: zoomPct > 100 ? `${zoomPct * 6.5}px` : '760px',
                      minHeight: isMobile ? 280 : 420,
                      background: '#ffffff',
                      borderRadius: 16,
                      border: '2px solid var(--emerald)',
                      boxShadow: '0 14px 38px rgba(15, 23, 42, 0.14)',
                      overflow: 'hidden',
                      userSelect: 'none',
                      cursor: 'ew-resize',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
                    }}
                  >
                    {/* Base layer: Enhanced / Generated */}
                    <img
                      src={enhancedUrl}
                      alt="Résultat HD"
                      draggable={false}
                      style={{ width: '100%', maxHeight: isMobile ? '52vh' : '60vh', objectFit: 'contain', display: 'block' }}
                    />

                    {/* Clipped top layer: Original */}
                    <div
                      style={{
                        position: 'absolute', inset: 0, padding: '1rem',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: '#ffffff',
                        clipPath: `inset(0 ${100 - curtainPct}% 0 0)`
                      }}
                    >
                      <img
                        src={workingImageSrc}
                        alt="Originale"
                        draggable={false}
                        style={{ width: '100%', maxHeight: isMobile ? '52vh' : '60vh', objectFit: 'contain', display: 'block' }}
                      />
                    </div>

                    {/* Divider Line + Handle */}
                    <div style={{
                      position: 'absolute', top: 0, bottom: 0, left: `${curtainPct}%`,
                      width: 2, background: 'var(--violet)', transform: 'translateX(-50%)', pointerEvents: 'none'
                    }}>
                      <div style={{
                        position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                        width: 34, height: 34, borderRadius: '50%', background: 'var(--violet)', color: '#fff',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 14px rgba(99,102,241,0.45)', border: '2px solid #fff'
                      }}>
                        <SplitSquareHorizontal size={15} />
                      </div>
                    </div>

                    <span style={{ position: 'absolute', top: 10, left: 10, fontSize: '0.68rem', fontWeight: 800, background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: 6, pointerEvents: 'none' }}>
                      Originale
                    </span>
                    <span style={{ position: 'absolute', top: 10, right: 10, fontSize: '0.68rem', fontWeight: 800, background: '#dcfce7', color: '#047857', padding: '2px 8px', borderRadius: 6, pointerEvents: 'none' }}>
                      {generatedSvg ? '✓ Vectoriel SVG / HD' : '✓ Améliorée HD'}
                    </span>
                  </div>
                ) : viewMode === 'split' && workingImageSrc ? (
                  /* VIEW 2: SIDE BY SIDE */
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                    gap: '0.9rem',
                    width: '100%',
                    maxWidth: 960
                  }}>
                    <div style={{ background: '#fff', borderRadius: 14, padding: '0.85rem', border: '1.5px solid rgba(239,68,68,0.35)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <span style={{ alignSelf: 'flex-start', fontSize: '0.7rem', fontWeight: 800, background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: 6 }}>
                        Image originale
                      </span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240 }}>
                        <img src={workingImageSrc} alt="Original" style={{ maxWidth: '100%', maxHeight: '52vh', transform: `scale(${zoomPct / 100})`, objectFit: 'contain' }} />
                      </div>
                    </div>
                    <div style={{ background: '#fff', borderRadius: 14, padding: '0.85rem', border: '2px solid var(--emerald)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <span style={{ alignSelf: 'flex-start', fontSize: '0.7rem', fontWeight: 800, background: '#dcfce7', color: '#047857', padding: '2px 8px', borderRadius: 6 }}>
                        {generatedSvg ? '✓ Vectoriel SVG pur' : '✓ Résultat HD'}
                      </span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240 }}>
                        {enhancedUrl ? (
                          <img src={enhancedUrl} alt="Enhanced" style={{ maxWidth: '100%', maxHeight: '52vh', transform: `scale(${zoomPct / 100})`, objectFit: 'contain' }} />
                        ) : (
                          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Lancez une génération pour voir le résultat</span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  /* VIEW 3 / 4: SINGLE FULL CANVAS */
                  <div style={{
                    width: '100%', maxWidth: 820, background: '#ffffff', borderRadius: 16, padding: '1rem',
                    border: viewMode === 'original' ? '1.5px solid var(--border)' : '2px solid var(--emerald)',
                    boxShadow: '0 12px 32px rgba(15,23,42,0.1)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem'
                  }}>
                    <span style={{
                      alignSelf: 'flex-start', fontSize: '0.72rem', fontWeight: 800, padding: '2px 9px', borderRadius: 6,
                      background: viewMode === 'original' ? '#f1f5f9' : '#dcfce7',
                      color: viewMode === 'original' ? '#334155' : '#047857'
                    }}>
                      {viewMode === 'original' ? 'Image source' : (generatedSvg ? '✓ Rendu Vectoriel SVG / 300+ DPI' : '✓ Image Haute Définition')}
                    </span>
                    <div style={{ width: '100%', minHeight: isMobile ? 240 : 380, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'auto' }}>
                      <img
                        src={viewMode === 'original' ? workingImageSrc : (enhancedUrl || workingImageSrc)}
                        alt="Aperçu"
                        style={{ maxWidth: '100%', maxHeight: '58vh', transform: `scale(${zoomPct / 100})`, objectFit: 'contain', transition: 'transform 0.15s' }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ══ STICKY FOOTER ACTION BAR (NEVER CLIPPED) ══ */}
        <div style={{
          padding: isMobile ? '0.65rem 0.85rem calc(0.65rem + env(safe-area-inset-bottom, 0px))' : '0.75rem 1.35rem',
          background: 'var(--surface-1)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.6rem',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleDownloadPNG}
              disabled={!canApply}
              className="btn-outline"
              style={{ padding: '0.45rem 0.8rem', borderRadius: 10, fontSize: '0.76rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Download size={14} />
              <span>PNG HD</span>
            </button>
            {generatedSvg && (
              <button
                type="button"
                onClick={handleDownloadSVG}
                className="btn-outline"
                style={{ padding: '0.45rem 0.8rem', borderRadius: 10, fontSize: '0.76rem', fontWeight: 750, color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <Download size={14} />
                <span>SVG Pur</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {!isMobile && (
              <button
                type="button"
                onClick={onClose}
                className="btn-outline"
                style={{ padding: '0.5rem 0.95rem', borderRadius: 10, fontSize: '0.78rem', fontWeight: 700 }}
              >
                Annuler
              </button>
            )}
            <button
              type="button"
              onClick={handleApplyAndSave}
              disabled={!canApply || successApplied}
              style={{
                padding: isMobile ? '0.56rem 1.05rem' : '0.58rem 1.35rem',
                borderRadius: 11, border: 'none',
                background: successApplied ? '#059669' : 'linear-gradient(135deg, #10b981, #0d9488)',
                color: '#fff', fontSize: '0.82rem', fontWeight: 850,
                cursor: canApply ? 'pointer' : 'not-allowed',
                opacity: canApply ? 1 : 0.45,
                display: 'inline-flex', alignItems: 'center', gap: '0.45rem',
                boxShadow: canApply ? '0 6px 18px rgba(16, 185, 129, 0.32)' : 'none'
              }}
            >
              {successApplied ? (
                <><CheckCircle size={16} /> Appliquée !</>
              ) : (
                <><FileCheck size={16} /> Enregistrer et appliquer</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
