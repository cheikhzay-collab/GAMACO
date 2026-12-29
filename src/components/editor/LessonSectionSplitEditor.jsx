// src/components/editor/LessonSectionSplitEditor.jsx
// Modern Split-View Section Editor: clean left editor pane (non-intrusive inline LaTeX chips,
// content textarea, collapsible AI-powered solution editor, clean figure manager)
// paired with an instant live KaTeX preview pane on the right.

import { useState, useRef, useEffect, useMemo } from 'react';
import {
  ChevronUp, ChevronDown, MoreHorizontal, Copy, Trash2, Plus,
  Sparkles, Wand2, Loader2, CheckCircle2, ChevronRight,
  Image as ImageIcon, Crop, Upload, Sigma, AlertTriangle,
  AlignLeft, AlignCenter, AlignRight, Heading, Table as TableIcon,
  Eye, FileText, RotateCcw, X
} from 'lucide-react';
import { renderWithMath } from '../../utils/mathRenderer';
import { ensureMathDelimiters } from '../../utils/devoirPrimeHelpers';
import {
  inspectSectionLatex,
  repairSectionLatex,
  aiRepairLatexSection,
} from '../../utils/latexRepairEngine';
import {
  SECTION_LAYOUT_OPTIONS,
  normalizeSectionLayout,
  detectCompactableLines,
  partitionSmartLayoutBlocks,
  convertLinesToTable,
} from '../../utils/sectionLayoutHelpers';
import { validateExercisePoints } from '../../utils/scoreBalancingValidator';
import {
  getSectionImageEntries,
  getSectionImageMap,
  getReferencedFigIds,
  splitTextByFigureTokens,
  resolveFigureItem,
  normalizeFigurePosition,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from '../../utils/figureShortcodes';
import SmartTableRenderer, { parseMarkdownTable } from '../SmartTableRenderer';

const normalizeEditableTable = (item) => {
  if (!item || typeof item !== 'object') return null;
  const candidate = item.table_data || item.table || item.data || item;
  if (typeof candidate === 'string') {
    const parsed = parseMarkdownTable(candidate);
    if (parsed && Array.isArray(parsed.headers) && parsed.headers.length > 0) {
      return {
        headers: parsed.headers.map(h => String(h ?? '')),
        rows: (parsed.rows || []).map(r => r.map(c => String(c ?? ''))),
        alignment: parsed.alignment || parsed.headers.map(() => 'center'),
      };
    }
    return null;
  }
  if (candidate && Array.isArray(candidate.headers) && Array.isArray(candidate.rows)) {
    const cols = Math.max(1, candidate.headers.length);
    return {
      headers: candidate.headers.map(h => String(h ?? '')),
      rows: candidate.rows.map(r => {
        const arr = Array.isArray(r) ? r.map(c => String(c ?? '')) : [];
        while (arr.length < cols) arr.push('');
        return arr.slice(0, cols);
      }),
      alignment: Array.isArray(candidate.alignment) ? candidate.alignment : candidate.headers.map(() => 'center'),
    };
  }
  if (typeof item.text === 'string' && item.text.includes('|')) {
    const parsed = parseMarkdownTable(item.text);
    if (parsed && Array.isArray(parsed.headers) && parsed.headers.length > 0) {
      return {
        headers: parsed.headers.map(h => String(h ?? '')),
        rows: (parsed.rows || []).map(r => r.map(c => String(c ?? ''))),
        alignment: parsed.alignment || parsed.headers.map(() => 'center'),
      };
    }
  }
  return null;
};

const SECTION_TYPES = [
  { id: 'content', label: 'Paragraphe', labelFr: 'Paragraphe', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.1)' },
  { id: 'definition', label: 'Définition', labelFr: 'Définition', color: '#4338ca', bg: 'rgba(67, 56, 202, 0.1)' },
  { id: 'theorem', label: 'Théorème', labelFr: 'Théorème', color: '#b91c1c', bg: 'rgba(185, 28, 28, 0.1)' },
  { id: 'property', label: 'Propriété', labelFr: 'Propriété', color: '#0369a1', bg: 'rgba(3, 105, 161, 0.1)' },
  { id: 'corollary', label: 'Corollaire', labelFr: 'Corollaire', color: '#0f766e', bg: 'rgba(15, 118, 110, 0.1)' },
  { id: 'methode', label: 'Méthode', labelFr: 'Méthode', color: '#b45309', bg: 'rgba(180, 83, 9, 0.1)' },
  { id: 'demonstration', label: 'Démonstration', labelFr: 'Démonstration', color: '#475569', bg: 'rgba(71, 85, 105, 0.12)' },
  { id: 'example', label: 'Exemple', labelFr: 'Exemple', color: '#047857', bg: 'rgba(4, 120, 87, 0.1)' },
  { id: 'remark', label: 'Remarque', labelFr: 'Remarque', color: '#d97706', bg: 'rgba(217, 119, 6, 0.1)' },
  { id: 'activity', label: 'Activité', labelFr: 'Activité', color: '#0d9488', bg: 'rgba(13, 148, 136, 0.1)' },
  { id: 'exercise', label: 'Exercice', labelFr: 'Exercice', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.1)' },
];

const QUICK_CHIPS = [
  { label: 'a/b', latex: '\\dfrac{a}{b}', title: 'Fraction' },
  { label: '√x', latex: '\\sqrt{x}', title: 'Racine carrée' },
  { label: 'lim', latex: '\\lim_{x \\to x_0}', title: 'Limite' },
  { label: 'x²', latex: 'x^{2}', title: 'Puissance / Exposant' },
  { label: 'uₙ', latex: 'u_{n}', title: 'Indice' },
  { label: '→', latex: '\\to', title: 'Tend vers' },
  { label: '∈', latex: '\\in', title: 'Appartient à' },
  { label: 'ℝ', latex: '\\mathbb{R}', title: 'Ensemble des réels' },
  { label: '∫', latex: '\\int_{a}^{b} f(x)\\,dx', title: 'Intégrale' },
  { label: '⇔', latex: '\\Leftrightarrow', title: 'Équivalence' },
  { label: 'vec', latex: '\\overrightarrow{AB}', title: 'Vecteur' },
  { label: '{...}', latex: '\\begin{cases} a \\\\ b \\end{cases}', title: 'Système' },
];

const BG_PRESETS = [
  { label: 'Transparent', val: 'transparent', swatch: '#ffffff', border: '#cbd5e1' },
  { label: 'Bleu doux', val: '#f0f9ff', swatch: '#f0f9ff', border: '#bae6fd' },
  { label: 'Jaune doux', val: '#fefce8', swatch: '#fefce8', border: '#fde047' },
  { label: 'Vert menthe', val: '#f0fdf4', swatch: '#f0fdf4', border: '#86efac' },
  { label: 'Gris clair', val: '#f8fafc', swatch: '#f8fafc', border: '#cbd5e1' },
];

function renderPreviewFigureCard(imgItem, key) {
  const pos = normalizeFigurePosition(imgItem.position);
  const isSide = pos === 'side_right' || pos === 'side_left';
  const align = imgItem.align || 'center';
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  const widthPct = isSide
    ? resolveSideFigureWidthPct(imgItem.width_pct)
    : Math.min(100, Math.max(20, Number(imgItem.width_pct) || 75));

  if (isSide) {
    return (
      <div
        key={key}
        style={{
          float: pos === 'side_left' ? 'left' : 'right',
          width: `${widthPct}%`,
          maxWidth: '100%',
          margin: pos === 'side_left' ? '0.15rem 1rem 0.6rem 0' : '0.15rem 0 0.6rem 1rem',
          textAlign: 'center',
          position: 'relative',
          zIndex: 2,
        }}
      >
        <img
          src={imgItem.url || imgItem.src}
          alt={imgItem.alt || 'Figure'}
          style={{
            width: '100%',
            maxWidth: '100%',
            height: 'auto',
            borderRadius: '8px',
            border: '1px solid #e2e8f0',
            background: '#fff',
            display: 'block',
          }}
        />
        {imgItem.alt && (
          <span style={{ display: 'block', fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', fontStyle: 'italic' }}>
            {imgItem.alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <div key={key} style={{ display: 'flex', flexDirection: 'column', alignItems: justify, margin: '0.55rem 0' }}>
      <img
        src={imgItem.url || imgItem.src}
        alt={imgItem.alt || 'Figure'}
        style={{
          width: `${widthPct}%`,
          maxWidth: '100%',
          height: 'auto',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          background: '#fff',
        }}
      />
      {imgItem.alt && (
        <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', fontStyle: 'italic' }}>
          {imgItem.alt}
        </span>
      )}
    </div>
  );
}

function renderPreviewParagraphs(rawText, isAr, imageMap = null, extraSideFigs = [], layoutMode = '1col') {
  const hasRaw = Boolean(rawText && String(rawText).trim());
  const hasExtras = Array.isArray(extraSideFigs) && extraSideFigs.length > 0;
  if (!hasRaw && !hasExtras) return null;

  const part = partitionTextAndFiguresByPosition(String(rawText || ''), imageMap, extraSideFigs);
  const out = [];
  const normLayout = normalizeSectionLayout(layoutMode);

  part.topFigs.forEach((f, idx) => out.push(renderPreviewFigureCard(f, `top-fig-${idx}`)));
  part.sideRightFigs.forEach((f, idx) => out.push(renderPreviewFigureCard(f, `sr-fig-${idx}`)));
  part.sideLeftFigs.forEach((f, idx) => out.push(renderPreviewFigureCard(f, `sl-fig-${idx}`)));

  const segments = part.cleanedText ? splitTextByFigureTokens(part.cleanedText) : [];
  segments.forEach((seg, segIdx) => {
    if (seg.type === 'figure') {
      const resolved = resolveFigureItem(imageMap, seg);
      if (resolved) {
        out.push(renderPreviewFigureCard(resolved, `fig-${segIdx}-${seg.figId}`));
      } else {
        out.push(
          <div
            key={`missing-fig-${segIdx}`}
            style={{
              margin: '0.35rem 0',
              padding: '0.3rem 0.6rem',
              borderRadius: '6px',
              background: '#fef3c7',
              border: '1px dashed #f59e0b',
              color: '#92400e',
              fontSize: '0.75rem',
              fontWeight: 700,
              display: 'inline-block',
            }}
          >
            ⚠️ {seg.rawToken} (image introuvable dans cet exercice)
          </div>
        );
      }
      return;
    }

    const safe = ensureMathDelimiters(seg.value);
    if (normLayout !== '1col') {
      const blocks = partitionSmartLayoutBlocks(safe, normLayout);
      blocks.forEach((blk, bIdx) => {
        if (blk.kind === 'full') {
          out.push(
            <div
              key={`blk-f-${segIdx}-${bIdx}`}
              style={{
                marginBottom: '0.35rem',
                lineHeight: 1.7,
                direction: isAr ? 'rtl' : 'ltr',
                textAlign: isAr ? 'right' : 'left',
                wordBreak: 'break-word',
              }}
            >
              {renderWithMath(blk.line)}
            </div>
          );
          return;
        }
        const colCount = blk.layout === '3col' ? 3 : 2;
        const isCards = blk.layout === 'cards2';
        out.push(
          <div
            key={`blk-g-${segIdx}-${bIdx}`}
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              gap: isCards ? '0.48rem 0.55rem' : '0.32rem 0.9rem',
              margin: '0.3rem 0 0.45rem',
              direction: isAr ? 'rtl' : 'ltr',
              alignItems: 'center',
            }}
          >
            {blk.lines.map((ln, lIdx) => (
              <div
                key={`cell-${lIdx}`}
                style={
                  isCards
                    ? {
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '0.42rem 0.6rem',
                        textAlign: 'center',
                        lineHeight: 1.55,
                        wordBreak: 'break-word',
                      }
                    : {
                        padding: '0.14rem 0.2rem',
                        lineHeight: 1.65,
                        textAlign: isAr ? 'right' : 'left',
                        wordBreak: 'break-word',
                      }
                }
              >
                {renderWithMath(ln)}
              </div>
            ))}
          </div>
        );
      });
      return;
    }

    const lines = safe.split(/\n/);
    lines.forEach((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) {
        if (i > 0 && i < lines.length - 1) {
          out.push(<div key={`sp-${segIdx}-${i}`} style={{ height: '0.4rem' }} />);
        }
        return;
      }
      out.push(
        <div
          key={`ln-${segIdx}-${i}`}
          style={{
            marginBottom: '0.32rem',
            lineHeight: 1.7,
            direction: isAr ? 'rtl' : 'ltr',
            textAlign: isAr ? 'right' : 'left',
            wordBreak: 'break-word',
          }}
        >
          {renderWithMath(trimmed)}
        </div>
      );
    });
  });

  part.bottomFigs.forEach((f, idx) => out.push(renderPreviewFigureCard(f, `bot-fig-${idx}`)));
  if (part.sideRightFigs.length > 0 || part.sideLeftFigs.length > 0) {
    out.push(<div key="side-clear" style={{ clear: 'both' }} />);
  }

  return out;
}

export default function LessonSectionSplitEditor({
  section,
  secIdx,
  totalSections,
  viewMode = 'split', // 'split' | 'write' | 'preview'
  isArMode = false,
  isMobile = false,
  onUpdateSection,
  onUpdateItem,
  onAddImageFile,
  onAddTableItem,
  onRemoveItem,
  onMoveSection,
  onDuplicateSection,
  onDeleteSection,
  onSolveSection,
  solvingSecIdx = null,
  onOpenCropper,
  onOpenAiEnhancer,
  onOpenLatexPalette,
  onRegisterActiveTextarea,
  onInsertSnippet,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showHeaderField, setShowHeaderField] = useState(Boolean(section.section_header));
  const [solutionExpanded, setSolutionExpanded] = useState(
    Boolean(section.solution && String(section.solution).trim())
  );
  const [mobileTab, setMobileTab] = useState('content'); // 'content' | 'solution' | 'media' | 'preview'
  const [uploadingImg, setUploadingImg] = useState(false);
  const [copiedToken, setCopiedToken] = useState('');
  const [repairReport, setRepairReport] = useState(null); // { status: 'fixed' | 'clean' | 'errors' | 'ai_error', message, summaryItems, remainingErrors, undoSnapshot }
  const [aiRepairing, setAiRepairing] = useState(false);
  const [tableMenuOpen, setTableMenuOpen] = useState(false);
  const [dismissedLayoutHint, setDismissedLayoutHint] = useState(false);

  const menuRef = useRef(null);
  const tableMenuRef = useRef(null);
  const contentRef = useRef(null);
  const solutionRef = useRef(null);
  const fileInputRef = useRef(null);

  // Live KaTeX diagnostic health & smart space-waste detection for the current section
  const latexHealth = useMemo(() => inspectSectionLatex(section), [section]);
  const contentLayout = normalizeSectionLayout(section);
  const layoutSuggestion = useMemo(
    () => (contentLayout === '1col' ? detectCompactableLines(section.content || '') : { shouldSuggest: false }),
    [contentLayout, section.content]
  );

  // Sync expanded states if user switches section in Focus Mode
  useEffect(() => {
    setShowHeaderField(Boolean(section.section_header));
    setSolutionExpanded(Boolean(section.solution && String(section.solution).trim()));
    setMenuOpen(false);
    setTableMenuOpen(false);
    setDismissedLayoutHint(false);
    setMobileTab('content');
    setRepairReport(null);
  }, [section.id, secIdx]);

  // Close table conversion dropdown on outside click
  useEffect(() => {
    if (!tableMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (tableMenuRef.current && !tableMenuRef.current.contains(e.target)) {
        setTableMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [tableMenuOpen]);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const typeMeta = SECTION_TYPES.find(t => t.id === section.type) || SECTION_TYPES[0];
  const secIsAr = section.language === 'ar' || isArMode || /[\u0600-\u06FF]/.test((section.title || '') + (section.content || ''));
  const isSolving = solvingSecIdx === secIdx;
  const hasSolution = Boolean(section.solution && String(section.solution).trim());

  const imageEntries = getSectionImageEntries(section);
  const imageItems = imageEntries.map(({ item, itemIdx, figId, token }) => ({ item, idx: itemIdx, figId, token }));
  const imageMap = getSectionImageMap(section);
  const referencedFigIds = getReferencedFigIds(section);

  const tableItems = (section.items || [])
    .map((item, idx) => {
      const isTableLike = Boolean(
        item &&
        typeof item === 'object' &&
        (item.type === 'table' || item.table_data || item.table || (Array.isArray(item.headers) && Array.isArray(item.rows)))
      );
      if (!isTableLike) return null;
      const parsedTable = normalizeEditableTable(item);
      if (!parsedTable) return null;
      return { item, idx, parsedTable };
    })
    .filter(Boolean);

  const commitTableUpdate = (itemIdx, nextTable) => {
    onUpdateItem?.(secIdx, itemIdx, 'table_data', nextTable);
    onUpdateItem?.(secIdx, itemIdx, 'headers', nextTable.headers);
    onUpdateItem?.(secIdx, itemIdx, 'rows', nextTable.rows);
    onUpdateItem?.(secIdx, itemIdx, 'table', undefined);
  };

  const handleCopyFigureToken = async (item, itemIdx, figId, token) => {
    if (!item.figId) {
      onUpdateItem(secIdx, itemIdx, 'figId', figId);
    }
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      // Fallback copy
      const ta = document.createElement('textarea');
      ta.value = token;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(prev => (prev === token ? '' : prev)), 1600);
  };

  const handleInsertFigureToken = (field, item, itemIdx, figId, token) => {
    if (!item.figId) {
      onUpdateItem(secIdx, itemIdx, 'figId', figId);
    }
    if (normalizeFigurePosition(item.position) === 'top') {
      onUpdateItem(secIdx, itemIdx, 'position', 'bottom');
    }
    if (field === 'solution' && !solutionExpanded) {
      setSolutionExpanded(true);
    }
    const currentText = String(section[field] || '');
    const ta = field === 'solution' ? solutionRef.current : contentRef.current;

    let nextText;
    let nextCursorPos = null;
    if (ta && typeof ta.selectionStart === 'number') {
      const start = ta.selectionStart;
      const end = ta.selectionEnd ?? start;
      const before = currentText.slice(0, start);
      const after = currentText.slice(end);
      const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
      const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : '';
      const insertChunk = `${prefix}${token}${suffix}`;
      nextText = before + insertChunk + after;
      nextCursorPos = start + insertChunk.length;
    } else {
      nextText = currentText.trim()
        ? `${currentText.replace(/\s+$/, '')}\n${token}\n`
        : `${token}\n`;
    }

    onUpdateSection(secIdx, field, nextText);
    requestAnimationFrame(() => {
      const targetTa = field === 'solution' ? solutionRef.current : contentRef.current;
      if (targetTa) {
        targetTa.focus();
        if (nextCursorPos !== null) {
          targetTa.setSelectionRange(nextCursorPos, nextCursorPos);
        }
        onRegisterActiveTextarea?.(secIdx, field, targetTa);
      }
    });
  };

  const pointsCheck = section.type === 'exercise' ? validateExercisePoints(section) : null;

  const createUndoSnapshot = () => ({
    title: section.title,
    section_header: section.section_header,
    content: section.content,
    solution: section.solution,
    items: Array.isArray(section.items)
      ? section.items.map((it) => (it && typeof it === 'object' ? JSON.parse(JSON.stringify(it)) : it))
      : section.items,
  });

  const handleUndoLatexRepair = () => {
    const snap = repairReport?.undoSnapshot;
    if (!snap) return;
    if (snap.title !== section.title) onUpdateSection(secIdx, 'title', snap.title ?? '');
    if (snap.section_header !== section.section_header) onUpdateSection(secIdx, 'section_header', snap.section_header ?? '');
    if (snap.content !== section.content) onUpdateSection(secIdx, 'content', snap.content ?? '');
    if (snap.solution !== section.solution) onUpdateSection(secIdx, 'solution', snap.solution ?? '');
    if (Array.isArray(snap.items) && onUpdateItem) {
      snap.items.forEach((it, itemIdx) => {
        if (!it || typeof it !== 'object') return;
        if (typeof it.text === 'string') onUpdateItem(secIdx, itemIdx, 'text', it.text);
        if (it.table_data) commitTableUpdate(itemIdx, it.table_data);
      });
    }
    setRepairReport(null);
  };

  const handleRepairLatex = () => {
    try {
      const undoSnapshot = createUndoSnapshot();
      const result = repairSectionLatex(section);

      if (result.changed) {
        Object.entries(result.patches).forEach(([field, val]) => {
          onUpdateSection(secIdx, field, val);
        });
        if (onUpdateItem && result.itemPatches.length > 0) {
          result.itemPatches.forEach(({ itemIdx, field, value }) => {
            if (field === 'table_data') {
              commitTableUpdate(itemIdx, value);
            } else {
              onUpdateItem(secIdx, itemIdx, field, value);
            }
          });
        }
      }

      if (result.remainingErrors.length > 0) {
        setRepairReport({
          status: 'errors',
          totalFixes: result.totalFixes,
          summaryItems: result.summaryItems,
          remainingErrors: result.remainingErrors,
          undoSnapshot: result.changed ? undoSnapshot : null,
          message:
            result.changed
              ? `${result.totalFixes} correction(s) appliquée(s), mais ${result.remainingErrors.length} erreur(s) KaTeX restante(s).`
              : `${result.remainingErrors.length} erreur(s) KaTeX détectée(s) nécessitant une réparation IA.`,
        });
      } else if (result.changed) {
        setRepairReport({
          status: 'fixed',
          totalFixes: result.totalFixes,
          summaryItems: result.summaryItems,
          remainingErrors: [],
          undoSnapshot,
          message: `${result.totalFixes} amélioration${result.totalFixes > 1 ? 's' : ''} appliquée${result.totalFixes > 1 ? 's' : ''} · 0 erreur KaTeX`,
        });
      } else {
        setRepairReport({
          status: 'clean',
          totalFixes: 0,
          summaryItems: [],
          remainingErrors: [],
          undoSnapshot: null,
          message: 'Toutes les formules sont déjà 100% conformes KaTeX (0 erreur).',
        });
      }
    } catch (err) {
      console.error('[Corriger LaTeX] Error:', err);
      setRepairReport({
        status: 'ai_error',
        message: `Erreur lors de l'analyse LaTeX : ${err?.message || 'inconnue'}`,
        remainingErrors: [],
        summaryItems: [],
        undoSnapshot: null,
      });
    }
  };

  const handleAiDeepRepairLatex = async () => {
    if (aiRepairing) return;
    setAiRepairing(true);
    try {
      const undoSnapshot = repairReport?.undoSnapshot || createUndoSnapshot();
      const aiRes = await aiRepairLatexSection(section, repairReport?.remainingErrors || latexHealth.errors);
      if (aiRes.changed) {
        Object.entries(aiRes.patches).forEach(([field, val]) => {
          onUpdateSection(secIdx, field, val);
        });
      }
      if (aiRes.remainingErrors.length > 0) {
        setRepairReport({
          status: 'errors',
          totalFixes: Object.keys(aiRes.patches).length,
          summaryItems: ['Réparation IA appliquée'],
          remainingErrors: aiRes.remainingErrors,
          undoSnapshot: aiRes.changed ? undoSnapshot : null,
          message: `Réparation IA terminée (${aiRes.remainingErrors.length} anomalie(s) restante(s)).`,
        });
      } else if (aiRes.changed) {
        setRepairReport({
          status: 'fixed',
          totalFixes: Object.keys(aiRes.patches).length,
          summaryItems: ['Réparation profonde par IA vérifiée par KaTeX'],
          remainingErrors: [],
          undoSnapshot,
          message: 'LaTeX réparé et validé par KaTeX (0 erreur) ✓',
        });
      } else {
        setRepairReport({
          status: 'clean',
          totalFixes: 0,
          summaryItems: [],
          remainingErrors: [],
          undoSnapshot: null,
          message: 'L’IA confirme que le LaTeX est déjà propre et valide ✓',
        });
      }
    } catch (err) {
      setRepairReport({
        status: 'ai_error',
        message: `Réparation IA indisponible : ${err?.message || 'vérifiez la clé API'}`,
        remainingErrors: repairReport?.remainingErrors || [],
        summaryItems: [],
        undoSnapshot: repairReport?.undoSnapshot || null,
      });
    } finally {
      setAiRepairing(false);
    }
  };

  const handleConvertListToTable = (mode) => {
    const rawContent = String(section.content || '');
    const ta = contentRef.current;
    let sourceText = rawContent;
    let nextContent = '';
    let usedSelection = false;

    if (ta && typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number' && ta.selectionEnd > ta.selectionStart) {
      const selected = rawContent.slice(ta.selectionStart, ta.selectionEnd);
      if (selected.trim()) {
        sourceText = selected;
        usedSelection = true;
        const before = rawContent.slice(0, ta.selectionStart).replace(/\s+$/, '');
        const after = rawContent.slice(ta.selectionEnd).replace(/^\s+/, '');
        nextContent = [before, after].filter(Boolean).join('\n');
      }
    }

    const converted = convertLinesToTable(sourceText, mode, {
      isArabic: secIsAr,
      sectionTitle: section.title || '',
    });

    if (!converted) {
      setTableMenuOpen(false);
      return;
    }

    const finalContent = usedSelection
      ? [nextContent, converted.remainingText].filter(Boolean).join('\n')
      : converted.remainingText;

    onAddTableItem?.(secIdx, converted.tableData, converted.title, finalContent);
    setTableMenuOpen(false);
    setRepairReport({
      status: 'fixed',
      totalFixes: converted.convertedCount,
      summaryItems: [
        `${converted.convertedCount} ligne${converted.convertedCount > 1 ? 's' : ''} convertie${converted.convertedCount > 1 ? 's' : ''} en tableau (${mode === 'split' ? '2 col. Expression | Résultat' : mode === 'grid3' ? 'Grille 3 colonnes' : 'Grille 2 colonnes'})`,
      ],
      remainingErrors: [],
      undoSnapshot: null,
      message: 'Liste convertie en tableau éditable ✓ (Ctrl+Z pour annuler)',
    });
  };

  const handleSetContentLayout = (nextLayout) => {
    onUpdateSection(secIdx, 'content_layout', nextLayout);
  };

  const handleChipClick = (latex, preferredField = null) => {
    const activeEl = document.activeElement;
    const isContentFocused = activeEl === contentRef.current;
    const isSolutionFocused = activeEl === solutionRef.current;
    if (!isContentFocused && !isSolutionFocused) {
      const targetField = preferredField || (isMobile && mobileTab === 'solution' ? 'solution' : 'content');
      const targetEl = targetField === 'solution' ? solutionRef.current : contentRef.current;
      if (targetEl) {
        targetEl.focus();
        onRegisterActiveTextarea?.(secIdx, targetField, targetEl);
      }
    }
    onInsertSnippet?.(latex);
  };

  const renderQuickMathRibbon = (targetField = 'content') => {
    const targetRef = targetField === 'solution' ? solutionRef.current : contentRef.current;
    const btnPad = isMobile ? '0.34rem 0.62rem' : '0.18rem 0.42rem';
    const btnFont = isMobile ? '0.8rem' : '0.74rem';
    const totalHealthCount = latexHealth.errorCount + latexHealth.fixableCount;
    const hasErrors = latexHealth.errorCount > 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        <div
          className={isMobile ? 'mobile-editor-chip-rail' : undefined}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: isMobile ? '0.38rem' : '0.28rem',
            flexWrap: isMobile ? 'nowrap' : 'wrap',
            overflowX: isMobile ? 'auto' : 'visible',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            padding: isMobile ? '0.42rem 0.5rem' : '0.38rem 0.5rem',
            borderRadius: '10px',
            background: 'var(--surface-2, rgba(148, 163, 184, 0.08))',
            border: '1px solid var(--border)',
          }}
        >
          {isMobile && (
            <button
              type="button"
              title="Encadrer / insérer des délimiteurs $...$"
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleChipClick('$$', targetField)}
              style={{
                padding: btnPad,
                borderRadius: '8px',
                border: '1px solid rgba(2, 132, 199, 0.35)',
                background: 'rgba(14, 165, 233, 0.1)',
                color: '#0284c7',
                fontSize: btnFont,
                fontWeight: 800,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                cursor: 'pointer',
                flexShrink: 0,
                minHeight: '34px',
              }}
            >
              $…$
            </button>
          )}

          {QUICK_CHIPS.map(chip => (
            <button
              key={chip.label}
              type="button"
              title={chip.title}
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleChipClick(chip.latex, targetField)}
              style={{
                padding: btnPad,
                borderRadius: isMobile ? '8px' : '6px',
                border: '1px solid var(--border)',
                background: 'var(--surface-1, var(--bg-card))',
                color: 'var(--text-main)',
                fontSize: btnFont,
                fontWeight: 700,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                cursor: 'pointer',
                flexShrink: 0,
                minHeight: isMobile ? '34px' : 'auto',
              }}
            >
              {chip.label}
            </button>
          ))}

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => onOpenLatexPalette?.(secIdx, targetField, targetRef)}
            style={{
              padding: isMobile ? '0.34rem 0.7rem' : '0.18rem 0.48rem',
              borderRadius: isMobile ? '8px' : '6px',
              border: '1px solid rgba(99, 102, 241, 0.4)',
              background: 'rgba(99, 102, 241, 0.14)',
              color: 'var(--violet)',
              fontSize: isMobile ? '0.78rem' : '0.73rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              flexShrink: 0,
              minHeight: isMobile ? '34px' : 'auto',
            }}
            title="Ouvrir la palette complète de symboles mathématiques"
          >
            <Sigma size={13} /> Symboles +
          </button>

          {/* Smart List -> Table Converter Dropdown (beside Corriger LaTeX) */}
          {targetField === 'content' && (section.content || '').trim().length > 0 && (
            <div ref={tableMenuRef} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => setTableMenuOpen(o => !o)}
                style={{
                  padding: isMobile ? '0.34rem 0.68rem' : '0.2rem 0.52rem',
                  borderRadius: isMobile ? '8px' : '6px',
                  border: tableMenuOpen ? '1px solid var(--violet)' : '1px solid rgba(14, 165, 233, 0.38)',
                  background: tableMenuOpen ? 'rgba(99, 102, 241, 0.14)' : 'rgba(14, 165, 233, 0.1)',
                  color: tableMenuOpen ? 'var(--violet)' : '#0369a1',
                  fontSize: isMobile ? '0.76rem' : '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  minHeight: isMobile ? '34px' : 'auto',
                }}
                title="Convertir la liste (ou la sélection) en tableau organisé"
              >
                <TableIcon size={12} />
                <span>→ Tableau</span>
              </button>

              {tableMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    width: '235px',
                    zIndex: 60,
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    borderRadius: '11px',
                    boxShadow: '0 12px 30px rgba(15, 23, 42, 0.22)',
                    padding: '0.4rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.22rem',
                  }}
                >
                  <div style={{ fontSize: '0.66rem', fontWeight: 800, color: 'var(--text-muted)', padding: '0.22rem 0.45rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Convertir en tableau
                  </div>
                  {[
                    { id: 'grid2', label: 'Grille 2 colonnes (2×N)', desc: 'Répartit les formules sur 2 colonnes' },
                    { id: 'grid3', label: 'Grille 3 colonnes (3×N)', desc: 'Idéal pour 6+ formules courtes' },
                    { id: 'split', label: '2 col. (Condition | Résultat)', desc: 'Sépare automatiquement à = ou ⇔' },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleConvertListToTable(opt.id)}
                      style={{
                        textAlign: 'left',
                        padding: '0.42rem 0.55rem',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1px',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-2, rgba(99,102,241,0.08))'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-main)' }}>{opt.label}</span>
                      <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>{opt.desc}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={handleRepairLatex}
            disabled={aiRepairing}
            style={{
              marginLeft: isMobile ? 0 : 'auto',
              padding: isMobile ? '0.34rem 0.72rem' : '0.2rem 0.55rem',
              borderRadius: isMobile ? '8px' : '6px',
              border: hasErrors
                ? '1px solid rgba(239, 68, 68, 0.55)'
                : repairReport?.status === 'fixed'
                  ? '1px solid #059669'
                  : repairReport?.status === 'clean'
                    ? '1px solid #0284c7'
                    : '1px solid rgba(16, 185, 129, 0.4)',
              background: hasErrors
                ? 'rgba(239, 68, 68, 0.12)'
                : repairReport?.status === 'fixed'
                  ? '#10b981'
                  : repairReport?.status === 'clean'
                    ? 'rgba(14, 165, 233, 0.12)'
                    : 'rgba(16, 185, 129, 0.12)',
              color: hasErrors
                ? '#dc2626'
                : repairReport?.status === 'fixed'
                  ? '#ffffff'
                  : repairReport?.status === 'clean'
                    ? '#0369a1'
                    : '#059669',
              fontSize: isMobile ? '0.76rem' : '0.72rem',
              fontWeight: 800,
              cursor: aiRepairing ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              transition: 'all 0.15s ease',
              flexShrink: 0,
              minHeight: isMobile ? '34px' : 'auto',
            }}
            title={
              hasErrors
                ? `${latexHealth.errorCount} erreur(s) KaTeX détectée(s) — cliquez pour réparer automatiquement`
                : totalHealthCount > 0
                  ? `${totalHealthCount} amélioration(s) typographique(s) LaTeX disponible(s)`
                  : 'Vérifier et réparer automatiquement les formules LaTeX (KaTeX + IA)'
            }
          >
            {aiRepairing ? <Loader2 size={12} className="spin" /> : <Wand2 size={12} />}
            <span>
              {aiRepairing
                ? 'Réparation IA...'
                : repairReport?.status === 'fixed'
                  ? 'Corrigé ✓'
                  : 'Corriger LaTeX'}
            </span>
            {totalHealthCount > 0 && !aiRepairing && (
              <span
                style={{
                  padding: '0px 5px',
                  borderRadius: '99px',
                  fontSize: '0.66rem',
                  fontWeight: 900,
                  background: hasErrors ? '#dc2626' : '#059669',
                  color: '#ffffff',
                  lineHeight: 1.45,
                }}
              >
                {totalHealthCount}
              </span>
            )}
          </button>
        </div>

        {/* Smart Auto-Detect Space-Optimization Hint */}
        {targetField === 'content' && !dismissedLayoutHint && layoutSuggestion.shouldSuggest && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.4rem',
              padding: '0.42rem 0.65rem',
              borderRadius: '9px',
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.25)',
              color: 'var(--violet)',
              fontSize: '0.72rem',
              fontWeight: 750,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={13} />
              <span>{layoutSuggestion.shortLineCount} lignes courtes détectées — optimiser l&apos;espace ?</span>
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexWrap: 'wrap' }}>
              {[
                { id: '2col', label: '2 Col' },
                { id: '3col', label: '3 Col' },
                { id: 'cards2', label: 'Cartes' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSetContentLayout(opt.id)}
                  style={{
                    padding: '0.18rem 0.52rem',
                    borderRadius: '6px',
                    border: opt.id === layoutSuggestion.suggestedLayout ? 'none' : '1px solid rgba(99, 102, 241, 0.35)',
                    background: opt.id === layoutSuggestion.suggestedLayout ? 'var(--violet)' : 'var(--bg-card)',
                    color: opt.id === layoutSuggestion.suggestedLayout ? '#fff' : 'var(--violet)',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleConvertListToTable('grid2')}
                style={{
                  padding: '0.18rem 0.52rem',
                  borderRadius: '6px',
                  border: '1px solid rgba(14, 165, 233, 0.4)',
                  background: 'rgba(14, 165, 233, 0.1)',
                  color: '#0369a1',
                  fontSize: '0.69rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                → Tableau
              </button>
              <button
                type="button"
                onClick={() => setDismissedLayoutHint(true)}
                aria-label="Ignorer la suggestion"
                style={{ background: 'transparent', border: 'none', color: 'inherit', opacity: 0.7, cursor: 'pointer', padding: '2px', display: 'inline-flex' }}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Detailed Live Diagnostic & Repair Report Bar (with 1-Click Undo & AI Escalation) */}
        {repairReport && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.45rem',
              padding: '0.48rem 0.68rem',
              borderRadius: '9px',
              fontSize: '0.73rem',
              fontWeight: 700,
              background:
                repairReport.status === 'fixed'
                  ? 'rgba(16, 185, 129, 0.1)'
                  : repairReport.status === 'errors' || repairReport.status === 'ai_error'
                    ? 'rgba(245, 158, 11, 0.12)'
                    : 'rgba(14, 165, 233, 0.1)',
              border: `1px solid ${
                repairReport.status === 'fixed'
                  ? 'rgba(16, 185, 129, 0.32)'
                  : repairReport.status === 'errors' || repairReport.status === 'ai_error'
                    ? 'rgba(245, 158, 11, 0.4)'
                    : 'rgba(14, 165, 233, 0.28)'
              }`,
              color:
                repairReport.status === 'fixed'
                  ? '#047857'
                  : repairReport.status === 'errors' || repairReport.status === 'ai_error'
                    ? '#b45309'
                    : '#0369a1',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 200px', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {repairReport.status === 'errors' || repairReport.status === 'ai_error' ? (
                  <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                ) : (
                  <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                )}
                <span>{repairReport.message}</span>
              </div>
              {repairReport.summaryItems?.length > 0 && (
                <div style={{ fontSize: '0.68rem', opacity: 0.88, fontWeight: 600 }}>
                  {repairReport.summaryItems.join(' · ')}
                </div>
              )}
              {repairReport.remainingErrors?.length > 0 && (
                <div style={{ fontSize: '0.68rem', color: '#b91c1c', fontWeight: 600 }}>
                  {repairReport.remainingErrors[0].message} ({repairReport.remainingErrors[0].snippet})
                </div>
              )}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {repairReport.undoSnapshot && (
                <button
                  type="button"
                  onClick={handleUndoLatexRepair}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    padding: '0.22rem 0.52rem',
                    borderRadius: '6px',
                    border: '1px solid currentColor',
                    background: 'transparent',
                    color: 'inherit',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={11} /> Annuler
                </button>
              )}

              {(repairReport.status === 'errors' || repairReport.status === 'clean') && (
                <button
                  type="button"
                  onClick={handleAiDeepRepairLatex}
                  disabled={aiRepairing}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '0.24rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                    color: '#fff',
                    fontSize: '0.69rem',
                    fontWeight: 800,
                    cursor: aiRepairing ? 'wait' : 'pointer',
                  }}
                >
                  {aiRepairing ? <Loader2 size={11} className="spin" /> : <Sparkles size={11} />}
                  <span>{repairReport.status === 'errors' ? 'Réparer via IA' : 'Optimiser IA'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setRepairReport(null)}
                aria-label="Fermer le rapport"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'inherit',
                  opacity: 0.7,
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'inline-flex',
                }}
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const handleLocalFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await onAddImageFile?.(secIdx, dataUrl, file.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      console.error('Image upload failed:', err);
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const isMobilePreviewTab = isMobile && viewMode !== 'preview' && mobileTab === 'preview';
  const showEditorPane = !isMobilePreviewTab && (viewMode === 'split' || viewMode === 'write');
  const showPreviewPane = viewMode === 'split' || viewMode === 'preview' || isMobilePreviewTab;
  const gridCols = !isMobile && viewMode === 'split' ? 'minmax(0, 1.05fr) minmax(0, 0.95fr)' : 'minmax(0, 1fr)';
  const mediaTotalCount = imageItems.length + tableItems.length;
  const mobileShowContent = !isMobile || mobileTab === 'content';
  const mobileShowSolution = !isMobile || mobileTab === 'solution';
  const mobileShowMedia = !isMobile || mobileTab === 'media';

  const renderPreviewImages = (bucket) => {
    const matching = imageItems.filter(({ item, figId }) => {
      if (referencedFigIds.has(figId.toLowerCase())) return false;
      const norm = normalizeFigurePosition(item.position);
      if (bucket === 'before') return norm === 'top';
      if (bucket === 'side') return norm === 'side_right' || norm === 'side_left';
      return !norm || norm === 'bottom';
    });
    if (bucket === 'side') return matching.map(({ item }) => item);
    if (matching.length === 0) return null;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', margin: '0.65rem 0' }}>
        {matching.map(({ item, idx }) => renderPreviewFigureCard(item, idx))}
      </div>
    );
  };
  const unplacedSideImages = renderPreviewImages('side');

  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderTop: `3px solid ${typeMeta.color}`,
        borderRadius: '14px',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.06)',
        overflow: 'visible',
      }}
    >
      {/* 1. CLEAN CARD HEADER */}
      <div
        style={{
          padding: isMobile ? '0.65rem 0.75rem' : '0.65rem 0.9rem',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: isMobile ? '0.45rem' : '0.5rem',
          background: 'rgba(148, 163, 184, 0.04)',
          borderTopLeftRadius: '12px',
          borderTopRightRadius: '12px',
        }}
      >
        {/* Index Badge */}
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 900,
            padding: '0.2rem 0.48rem',
            borderRadius: '6px',
            background: typeMeta.bg,
            color: typeMeta.color,
            flexShrink: 0,
          }}
        >
          #{secIdx + 1}
        </span>

        {/* Section Type Select */}
        <select
          value={section.type || 'content'}
          onChange={e => onUpdateSection(secIdx, 'type', e.target.value)}
          style={{
            padding: isMobile ? '0.38rem 0.55rem' : '0.32rem 0.5rem',
            borderRadius: '8px',
            border: `1px solid ${typeMeta.color}44`,
            background: typeMeta.bg,
            color: typeMeta.color,
            fontWeight: 800,
            fontSize: '0.78rem',
            cursor: 'pointer',
            outline: 'none',
            minHeight: isMobile ? '36px' : 'auto',
          }}
        >
          {SECTION_TYPES.map(t => (
            <option key={t.id} value={t.id} style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>
              {isMobile ? t.label : `${t.label} (${t.labelFr})`}
            </option>
          ))}
        </select>

        {/* Move Up / Down + Overflow Menu */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', marginLeft: 'auto', order: isMobile ? 2 : 5 }}>
          <button
            type="button"
            disabled={secIdx === 0}
            onClick={() => onMoveSection(secIdx, 'up')}
            className="btn-outline"
            style={{ padding: isMobile ? '0.42rem' : '0.3rem', borderRadius: '8px', opacity: secIdx === 0 ? 0.3 : 1, minWidth: isMobile ? '36px' : 'auto', minHeight: isMobile ? '36px' : 'auto', justifyContent: 'center' }}
            title="Monter"
          >
            <ChevronUp size={isMobile ? 16 : 14} />
          </button>
          <button
            type="button"
            disabled={secIdx === totalSections - 1}
            onClick={() => onMoveSection(secIdx, 'down')}
            className="btn-outline"
            style={{ padding: isMobile ? '0.42rem' : '0.3rem', borderRadius: '8px', opacity: secIdx === totalSections - 1 ? 0.3 : 1, minWidth: isMobile ? '36px' : 'auto', minHeight: isMobile ? '36px' : 'auto', justifyContent: 'center' }}
            title="Descendre"
          >
            <ChevronDown size={isMobile ? 16 : 14} />
          </button>

          {/* Overflow Options Menu */}
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className="btn-outline"
              style={{
                padding: isMobile ? '0.42rem 0.5rem' : '0.3rem 0.45rem',
                borderRadius: '8px',
                minWidth: isMobile ? '36px' : 'auto',
                minHeight: isMobile ? '36px' : 'auto',
                justifyContent: 'center',
                background: menuOpen ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
              }}
              title="Options de mise en forme & actions"
            >
              <MoreHorizontal size={isMobile ? 16 : 15} />
            </button>

            {menuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: isArMode ? 0 : 'auto',
                  right: isArMode ? 'auto' : 0,
                  width: '250px',
                  zIndex: 50,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '0.65rem',
                  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.2)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                {/* Toggle Grand Header */}
                <button
                  type="button"
                  onClick={() => { setShowHeaderField(v => !v); setMenuOpen(false); }}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.55rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                    background: 'transparent',
                    color: 'var(--text-main)',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <Heading size={13} style={{ color: 'var(--violet)' }} />
                  {showHeaderField ? 'Masquer le grand titre (I. / II.)' : 'Ajouter un grand titre (I. / II.)'}
                </button>

                {/* Background Color */}
                <div>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                    Couleur de fond
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    {BG_PRESETS.map(p => (
                      <button
                        key={p.val}
                        type="button"
                        title={p.label}
                        onClick={() => {
                          onUpdateSection(secIdx, 'bgColor', p.val);
                          onUpdateSection(secIdx, 'bg_color', p.val);
                        }}
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          background: p.swatch,
                          border: `2px solid ${(section.bgColor || 'transparent') === p.val ? 'var(--violet)' : p.border}`,
                          cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Font size & line height */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                  <select
                    className="input-control"
                    value={section.fontSize || section.font_size || ''}
                    onChange={e => {
                      onUpdateSection(secIdx, 'fontSize', e.target.value);
                      onUpdateSection(secIdx, 'font_size', e.target.value);
                    }}
                    style={{ padding: '0.32rem', fontSize: '0.74rem' }}
                  >
                    <option value="">Taille normale</option>
                    <option value="8.5pt">8.5pt</option>
                    <option value="9.5pt">9.5pt</option>
                    <option value="10.5pt">10.5pt</option>
                    <option value="11.5pt">11.5pt</option>
                  </select>
                  <select
                    className="input-control"
                    value={section.lineHeight || section.line_height || ''}
                    onChange={e => {
                      onUpdateSection(secIdx, 'lineHeight', e.target.value);
                      onUpdateSection(secIdx, 'line_height', e.target.value);
                    }}
                    style={{ padding: '0.32rem', fontSize: '0.74rem' }}
                  >
                    <option value="">Interligne normal</option>
                    <option value="1.35">1.35</option>
                    <option value="1.55">1.55</option>
                    <option value="1.75">1.75</option>
                    <option value="2.0">2.0</option>
                  </select>
                </div>

                <div style={{ height: '1px', background: 'var(--border)' }} />

                {/* Duplicate & Delete */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={() => { onDuplicateSection(secIdx); setMenuOpen(false); }}
                    style={{
                      padding: '0.45rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.3rem',
                    }}
                  >
                    <Copy size={12} /> Dupliquer
                  </button>
                  <button
                    type="button"
                    onClick={() => { onDeleteSection(secIdx); setMenuOpen(false); }}
                    style={{
                      padding: '0.45rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      background: 'rgba(239, 68, 68, 0.08)',
                      color: '#ef4444',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.3rem',
                    }}
                  >
                    <Trash2 size={12} /> Supprimer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Editable Section Title + Points (full-width clean row on mobile) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            flex: isMobile ? '1 0 100%' : '1 1 200px',
            order: isMobile ? 4 : 3,
            minWidth: 0,
          }}
        >
          <input
            type="text"
            value={section.title || ''}
            onChange={e => onUpdateSection(secIdx, 'title', e.target.value)}
            placeholder={section.type === 'exercise' ? 'Ex: Exercice 1 — Limites...' : 'Titre du paragraphe...'}
            style={{
              flex: 1,
              minWidth: 0,
              padding: isMobile ? '0.48rem 0.7rem' : '0.35rem 0.65rem',
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--bg-main)',
              color: 'var(--text-main)',
              fontWeight: 800,
              fontSize: isMobile ? '0.96rem' : '0.88rem',
              outline: 'none',
              direction: secIsAr ? 'rtl' : 'ltr',
            }}
          />

          {/* Points Input (Exercises only) */}
          {section.type === 'exercise' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexShrink: 0 }}>
              <input
                type="text"
                inputMode="decimal"
                value={section.points ?? ''}
                onChange={e => onUpdateSection(secIdx, 'points', e.target.value)}
                placeholder="pts"
                title="Barème de l'exercice"
                style={{
                  width: isMobile ? '54px' : '58px',
                  padding: isMobile ? '0.45rem 0.35rem' : '0.32rem 0.45rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(2, 132, 199, 0.35)',
                  background: 'rgba(14, 165, 233, 0.08)',
                  color: '#0284c7',
                  fontWeight: 800,
                  fontSize: '0.84rem',
                  textAlign: 'center',
                  outline: 'none',
                }}
              />
              {!isMobile && <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>pts</span>}
              {pointsCheck && !pointsCheck.isValid && pointsCheck.calculatedSum > 0 && (
                <span
                  title={`La somme des sous-questions (${pointsCheck.calculatedSum}) diffère du barème total`}
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: '#d97706',
                    background: 'rgba(245, 158, 11, 0.14)',
                    padding: '0.18rem 0.4rem',
                    borderRadius: '6px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                >
                  <AlertTriangle size={11} /> ∑={pointsCheck.calculatedSum}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* MOBILE SEGMENTED SECTION SUB-TABS (Énoncé / Corrigé / Médias / Aperçu) */}
      {isMobile && viewMode !== 'preview' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '4px',
            padding: '0.42rem 0.65rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface-2, rgba(148, 163, 184, 0.06))',
          }}
        >
          {[
            { id: 'content', label: 'Énoncé', icon: FileText, active: mobileTab === 'content' },
            {
              id: 'solution',
              label: hasSolution ? 'Corrigé ✓' : 'Corrigé',
              icon: CheckCircle2,
              active: mobileTab === 'solution',
              accent: hasSolution ? '#059669' : null,
            },
            {
              id: 'media',
              label: mediaTotalCount > 0 ? `Médias (${mediaTotalCount})` : 'Médias',
              icon: ImageIcon,
              active: mobileTab === 'media',
            },
            { id: 'preview', label: 'Aperçu', icon: Eye, active: mobileTab === 'preview' },
          ].map(tab => {
            const TabIcon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMobileTab(tab.id);
                  if (tab.id === 'solution') setSolutionExpanded(true);
                }}
                style={{
                  padding: '0.42rem 0.25rem',
                  borderRadius: '8px',
                  border: tab.active ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid transparent',
                  background: tab.active ? 'var(--surface-1, var(--bg-card))' : 'transparent',
                  color: tab.active ? 'var(--violet)' : (tab.accent || 'var(--text-muted)'),
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  whiteSpace: 'nowrap',
                  boxShadow: tab.active ? '0 2px 8px rgba(15, 23, 42, 0.06)' : 'none',
                  minHeight: '36px',
                }}
              >
                <TabIcon size={13} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Optional Grand Section Header Input */}
      {showHeaderField && (
        <div style={{ padding: '0.5rem 0.9rem', borderBottom: '1px solid var(--border)', background: 'rgba(99, 102, 241, 0.05)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--violet)', whiteSpace: 'nowrap' }}>Grand titre :</span>
          <input
            type="text"
            value={section.section_header || ''}
            onChange={e => onUpdateSection(secIdx, 'section_header', e.target.value)}
            placeholder="Ex: I. Limite d'une fonction numérique..."
            style={{
              flex: 1,
              padding: '0.3rem 0.55rem',
              borderRadius: '7px',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              background: 'var(--bg-main)',
              color: 'var(--text-main)',
              fontSize: '0.82rem',
              fontWeight: 700,
            }}
          />
        </div>
      )}

      {/* 2. SPLIT VIEW BODY */}
      <div style={{ display: 'grid', gridTemplateColumns: gridCols, minHeight: '280px' }}>
        {/* LEFT PANE: EDITOR */}
        {showEditorPane && (
          <div
            style={{
              padding: isMobile ? '0.72rem' : '0.85rem',
              borderRight: showPreviewPane && !isMobile ? '1px solid var(--border)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              minWidth: 0,
            }}
          >
            {mobileShowContent && (
              <>
                {renderQuickMathRibbon('content')}

                {/* Content Textarea */}
                <div>
                  <textarea
                    ref={contentRef}
                    value={section.content || ''}
                    onFocus={e => onRegisterActiveTextarea?.(secIdx, 'content', e.target)}
                    onChange={e => onUpdateSection(secIdx, 'content', e.target.value)}
                    rows={isMobile
                      ? Math.min(20, Math.max(9, (section.content || '').split('\n').length + 2))
                      : Math.min(18, Math.max(6, (section.content || '').split('\n').length + 2))}
                    placeholder={
                      section.type === 'exercise'
                        ? 'Saisissez l’énoncé ici... Ex: Calculer $\\lim_{x \\to 0} \\dfrac{\\sin x}{x}$'
                        : 'Saisissez le contenu ici avec formules LaTeX entre $...$'
                    }
                    style={{
                      width: '100%',
                      padding: isMobile ? '0.75rem 0.85rem' : '0.75rem 0.85rem',
                      borderRadius: '11px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-main)',
                      color: 'var(--text-main)',
                      fontSize: isMobile ? '1rem' : '0.88rem',
                      lineHeight: 1.65,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                      resize: 'vertical',
                      outline: 'none',
                      minHeight: isMobile ? '220px' : 'auto',
                      direction: secIsAr ? 'rtl' : 'ltr',
                    }}
                  />
                </div>
              </>
            )}

            {/* Collapsible Solution Box (or direct tab on mobile) */}
            {mobileShowSolution && (
              <div
                style={{
                  borderRadius: '11px',
                  border: `1px solid ${hasSolution ? 'rgba(16, 185, 129, 0.38)' : 'var(--border)'}`,
                  background: hasSolution ? 'rgba(16, 185, 129, 0.04)' : 'rgba(148, 163, 184, 0.03)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: isMobile ? '0.6rem' : 0,
                }}
              >
                <div
                  style={{
                    padding: isMobile ? '0.6rem 0.75rem' : '0.48rem 0.7rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    cursor: isMobile ? 'default' : 'pointer',
                  }}
                  onClick={() => { if (!isMobile) setSolutionExpanded(v => !v); }}
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800, fontSize: '0.82rem', color: hasSolution ? '#059669' : 'var(--text-main)' }}>
                    {!isMobile && (
                      <ChevronRight
                        size={15}
                        style={{
                          transform: solutionExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                          transition: 'transform 0.15s ease',
                        }}
                      />
                    )}
                    <CheckCircle2 size={14} style={{ color: hasSolution ? '#10b981' : 'var(--text-muted)' }} />
                    <span>Corrigé</span>
                    {hasSolution && (
                      <span style={{ fontSize: '0.68rem', padding: '0.08rem 0.4rem', borderRadius: '99px', background: 'rgba(16, 185, 129, 0.15)', color: '#059669' }}>
                        Prêt ✓
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isSolving}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSolutionExpanded(true);
                      onSolveSection?.(secIdx);
                    }}
                    style={{
                      padding: isMobile ? '0.42rem 0.85rem' : '0.26rem 0.6rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(245, 158, 11, 0.45)',
                      background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.15), rgba(99, 102, 241, 0.12))',
                      color: 'var(--text-main)',
                      fontSize: isMobile ? '0.78rem' : '0.74rem',
                      fontWeight: 800,
                      cursor: isSolving ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      minHeight: isMobile ? '36px' : 'auto',
                    }}
                  >
                    {isSolving ? (
                      <><Loader2 size={13} className="animate-spin" /> Résolution...</>
                    ) : (
                      <><Sparkles size={13} style={{ color: '#f59e0b' }} /> Résoudre avec l&apos;IA</>
                    )}
                  </button>
                </div>

                {(solutionExpanded || isMobile) && (
                  <div style={{ padding: isMobile ? '0 0.72rem 0.75rem' : '0 0.7rem 0.7rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {isMobile && renderQuickMathRibbon('solution')}
                    <textarea
                      ref={solutionRef}
                      value={section.solution || ''}
                      onFocus={e => onRegisterActiveTextarea?.(secIdx, 'solution', e.target)}
                      onChange={e => onUpdateSection(secIdx, 'solution', e.target.value)}
                      rows={isMobile
                        ? Math.min(18, Math.max(8, (section.solution || '').split('\n').length + 2))
                        : Math.min(16, Math.max(4, (section.solution || '').split('\n').length + 1))}
                      placeholder="Saisissez le corrigé détaillé ou cliquez sur Résoudre avec l’IA..."
                      style={{
                        width: '100%',
                        padding: '0.7rem 0.8rem',
                        borderRadius: '10px',
                        border: '1px solid rgba(16, 185, 129, 0.35)',
                        background: 'var(--bg-main)',
                        color: 'var(--text-main)',
                        fontSize: isMobile ? '1rem' : '0.84rem',
                        lineHeight: 1.6,
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                        resize: 'vertical',
                        outline: 'none',
                        minHeight: isMobile ? '200px' : 'auto',
                        direction: secIsAr ? 'rtl' : 'ltr',
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Compact Figures / Images Strip */}
            {mobileShowMedia && (
              <>
            <div
              style={{
                padding: isMobile ? '0.68rem' : '0.55rem 0.7rem',
                borderRadius: '11px',
                border: '1px dashed var(--border)',
                background: 'rgba(148, 163, 184, 0.03)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <ImageIcon size={14} /> Figures &amp; images ({imageItems.length})
                </span>
                <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLocalFileChange}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    disabled={uploadingImg}
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-outline"
                    style={{ padding: isMobile ? '0.42rem 0.75rem' : '0.25rem 0.55rem', fontSize: isMobile ? '0.78rem' : '0.73rem', fontWeight: 700, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minHeight: isMobile ? '38px' : 'auto' }}
                  >
                    {uploadingImg ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    Importer une image
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenCropper?.(secIdx, null)}
                    className="btn-outline"
                    style={{ padding: isMobile ? '0.42rem 0.75rem' : '0.25rem 0.55rem', fontSize: isMobile ? '0.78rem' : '0.73rem', fontWeight: 700, borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minHeight: isMobile ? '38px' : 'auto' }}
                  >
                    <Crop size={13} /> Recadrer PDF
                  </button>
                </div>
              </div>

              {imageItems.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {imageItems.map(({ item, idx, figId, token }) => {
                    const isPlacedViaCode = referencedFigIds.has(figId.toLowerCase());
                    return (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        padding: '0.5rem',
                        borderRadius: '8px',
                        background: 'var(--bg-card)',
                        border: isPlacedViaCode ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid var(--border)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <img
                          src={item.url || item.src}
                          alt={item.alt || 'Figure'}
                          style={{ width: '54px', height: '42px', objectFit: 'contain', borderRadius: '6px', background: '#fff', border: '1px solid var(--border)' }}
                        />
                        <div style={{ flex: 1, minWidth: '140px', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                          <input
                            type="text"
                            value={item.alt || ''}
                            onChange={e => onUpdateItem(secIdx, idx, 'alt', e.target.value)}
                            placeholder="Légende de la figure (optionnel)"
                            style={{
                              width: '100%',
                              padding: '0.22rem 0.45rem',
                              borderRadius: '6px',
                              border: '1px solid var(--border)',
                              background: 'var(--bg-main)',
                              color: 'var(--text-main)',
                              fontSize: '0.74rem',
                            }}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.7rem' }}>
                            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>{item.width_pct || 75}%</span>
                            <input
                              type="range"
                              min={25}
                              max={100}
                              step={5}
                              value={item.width_pct || 75}
                              onChange={e => onUpdateItem(secIdx, idx, 'width_pct', Number(e.target.value))}
                              style={{ width: '72px' }}
                            />
                            <div style={{ display: 'inline-flex', gap: '2px' }}>
                              {[
                                { id: 'left', icon: AlignLeft },
                                { id: 'center', icon: AlignCenter },
                                { id: 'right', icon: AlignRight },
                              ].map(({ id: al, icon: Icon }) => (
                                <button
                                  key={al}
                                  type="button"
                                  onClick={() => onUpdateItem(secIdx, idx, 'align', al)}
                                  style={{
                                    padding: '2px 4px',
                                    borderRadius: '4px',
                                    border: '1px solid var(--border)',
                                    background: (item.align || 'center') === al ? 'var(--violet)' : 'transparent',
                                    color: (item.align || 'center') === al ? '#fff' : 'var(--text-muted)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Icon size={11} />
                                </button>
                              ))}
                            </div>
                            <select
                              value={normalizeFigurePosition(item.position) || 'bottom'}
                              onChange={e => {
                                const pos = e.target.value;
                                onUpdateItem(secIdx, idx, 'position', pos);
                                if ((pos === 'side_right' || pos === 'side_left') && (!item.width_pct || Number(item.width_pct) > 55)) {
                                  onUpdateItem(secIdx, idx, 'width_pct', 40);
                                } else if ((pos === 'bottom' || pos === 'top') && Number(item.width_pct) < 55) {
                                  onUpdateItem(secIdx, idx, 'width_pct', 75);
                                }
                              }}
                              title="Emplacement par rapport au texte"
                              style={{
                                padding: '2px 6px',
                                borderRadius: '5px',
                                border: '1px solid var(--border)',
                                background: (item.position === 'side_right' || item.position === 'side_left') ? 'rgba(16,185,129,0.14)' : 'var(--bg-main)',
                                color: (item.position === 'side_right' || item.position === 'side_left') ? '#059669' : 'var(--text-main)',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              <option value="bottom">⬇️ En bas du texte</option>
                              <option value="side_right">➡️ À droite (ci-contre)</option>
                              <option value="side_left">⬅️ À gauche du texte</option>
                              <option value="top">⬆️ Au-dessus du texte</option>
                            </select>
                            {isPlacedViaCode && (
                              <span
                                title="La figure s’affiche automatiquement à l’emplacement du shortcode"
                                style={{
                                  padding: '1px 6px',
                                  borderRadius: '99px',
                                  background: 'rgba(16, 185, 129, 0.12)',
                                  border: '1px solid rgba(16, 185, 129, 0.35)',
                                  color: '#059669',
                                  fontSize: '0.66rem',
                                  fontWeight: 800,
                                }}
                              >
                                ✓ Insérée par code
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                          <button
                            type="button"
                            onClick={() => onOpenAiEnhancer?.(secIdx, idx, item)}
                            title="Améliorer la qualité de la figure par IA (HD)"
                            style={{
                              padding: '0.28rem 0.45rem',
                              borderRadius: '6px',
                              border: '1px solid rgba(139, 92, 246, 0.35)',
                              background: 'rgba(139, 92, 246, 0.1)',
                              color: '#7c3aed',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '2px',
                            }}
                          >
                            <Sparkles size={11} /> HD
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(secIdx, idx)}
                            title="Supprimer l'image"
                            style={{
                              padding: '0.28rem',
                              borderRadius: '6px',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              background: 'rgba(239, 68, 68, 0.08)',
                              color: '#ef4444',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {/* Shortcode Positioning Toolbar */}
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '0.35rem',
                          paddingTop: '0.35rem',
                          borderTop: '1px dashed var(--border)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleCopyFigureToken(item, idx, figId, token)}
                          title="Cliquer pour copier le code de l’image"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.18rem 0.5rem',
                            borderRadius: '6px',
                            border: '1px solid rgba(99, 102, 241, 0.35)',
                            background: copiedToken === token ? 'rgba(16, 185, 129, 0.14)' : 'rgba(99, 102, 241, 0.08)',
                            color: copiedToken === token ? '#059669' : '#4f46e5',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            direction: 'ltr',
                          }}
                        >
                          <Copy size={11} />
                          <span>{copiedToken === token ? 'Copié ✓' : token}</span>
                        </button>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleInsertFigureToken('content', item, idx, figId, token)}
                            title="Insérer le code de l’image au curseur dans l’énoncé"
                            style={{
                              padding: '0.18rem 0.5rem',
                              borderRadius: '6px',
                              border: '1px solid rgba(37, 99, 235, 0.3)',
                              background: 'rgba(37, 99, 235, 0.08)',
                              color: '#2563eb',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            + Insérer (Énoncé)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInsertFigureToken('solution', item, idx, figId, token)}
                            title="Insérer le code de l’image au curseur dans le corrigé"
                            style={{
                              padding: '0.18rem 0.5rem',
                              borderRadius: '6px',
                              border: '1px solid rgba(16, 185, 129, 0.35)',
                              background: 'rgba(16, 185, 129, 0.08)',
                              color: '#059669',
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                            }}
                          >
                            + Insérer (Corrigé)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>

            {/* Interactive Table Editor (Tableau de variation / signes) */}
            <div
              style={{
                padding: '0.55rem 0.7rem',
                borderRadius: '10px',
                border: '1px dashed var(--border)',
                background: 'rgba(14, 165, 233, 0.03)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <TableIcon size={13} /> Tableaux ({tableItems.length})
                </span>
                {onAddTableItem && (
                  <button
                    type="button"
                    onClick={() => onAddTableItem(secIdx)}
                    className="btn-outline"
                    style={{ padding: '0.25rem 0.55rem', fontSize: '0.73rem', fontWeight: 700, borderRadius: '7px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <Plus size={12} /> Ajouter un tableau
                  </button>
                )}
              </div>

              {tableItems.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {tableItems.map(({ item, idx, parsedTable }) => (
                    <div
                      key={idx}
                      style={{
                        padding: '0.55rem',
                        borderRadius: '8px',
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={item.title || ''}
                          onChange={e => onUpdateItem?.(secIdx, idx, 'title', e.target.value)}
                          placeholder="Titre du tableau (ex: Tableau de variation / signes)"
                          style={{
                            flex: 1,
                            minWidth: '150px',
                            padding: '0.26rem 0.5rem',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-main)',
                            color: 'var(--text-main)',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                          }}
                        />
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => {
                              const nextHeaders = [...parsedTable.headers, ''];
                              const nextRows = parsedTable.rows.map(r => [...r, '']);
                              commitTableUpdate(idx, {
                                headers: nextHeaders,
                                rows: nextRows,
                                alignment: nextHeaders.map(() => 'center'),
                              });
                            }}
                            className="btn-outline"
                            style={{ padding: '0.18rem 0.45rem', fontSize: '0.68rem', fontWeight: 700, borderRadius: '6px' }}
                          >
                            + Col
                          </button>
                          <button
                            type="button"
                            disabled={parsedTable.headers.length <= 2}
                            onClick={() => {
                              if (parsedTable.headers.length <= 2) return;
                              const nextHeaders = parsedTable.headers.slice(0, -1);
                              const nextRows = parsedTable.rows.map(r => r.slice(0, -1));
                              commitTableUpdate(idx, {
                                headers: nextHeaders,
                                rows: nextRows,
                                alignment: nextHeaders.map(() => 'center'),
                              });
                            }}
                            className="btn-outline"
                            style={{ padding: '0.18rem 0.45rem', fontSize: '0.68rem', fontWeight: 700, borderRadius: '6px', opacity: parsedTable.headers.length <= 2 ? 0.4 : 1 }}
                          >
                            - Col
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const emptyRow = parsedTable.headers.map(() => '');
                              commitTableUpdate(idx, {
                                ...parsedTable,
                                rows: [...parsedTable.rows, emptyRow],
                              });
                            }}
                            className="btn-outline"
                            style={{ padding: '0.18rem 0.45rem', fontSize: '0.68rem', fontWeight: 700, borderRadius: '6px' }}
                          >
                            + Ligne
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveItem?.(secIdx, idx)}
                            title="Supprimer le tableau"
                            style={{
                              padding: '0.25rem',
                              borderRadius: '6px',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              background: 'rgba(239, 68, 68, 0.08)',
                              color: '#ef4444',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      <div style={{ overflowX: 'auto' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                          <thead>
                            <tr>
                              {parsedTable.headers.map((hVal, cIdx) => (
                                <th key={cIdx} style={{ padding: '2px', border: '1px solid var(--border)', background: 'rgba(0,80,134,0.06)' }}>
                                  <input
                                    type="text"
                                    value={hVal}
                                    onChange={e => {
                                      const nextHeaders = parsedTable.headers.map((v, i) => (i === cIdx ? e.target.value : v));
                                      commitTableUpdate(idx, { ...parsedTable, headers: nextHeaders });
                                    }}
                                    placeholder={cIdx === 0 ? 'x' : `Val ${cIdx}`}
                                    style={{
                                      width: '100%',
                                      minWidth: '52px',
                                      padding: '0.22rem 0.35rem',
                                      border: 'none',
                                      background: 'transparent',
                                      color: 'var(--text-main)',
                                      fontWeight: 800,
                                      textAlign: 'center',
                                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                                      fontSize: '0.75rem',
                                    }}
                                  />
                                </th>
                              ))}
                              <th style={{ width: '24px' }} />
                            </tr>
                          </thead>
                          <tbody>
                            {parsedTable.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cellVal, cIdx) => (
                                  <td key={cIdx} style={{ padding: '2px', border: '1px solid var(--border)' }}>
                                    <input
                                      type="text"
                                      value={cellVal}
                                      onChange={e => {
                                        const nextRows = parsedTable.rows.map((r, ri) =>
                                          ri === rIdx ? r.map((v, ci) => (ci === cIdx ? e.target.value : v)) : r
                                        );
                                        commitTableUpdate(idx, { ...parsedTable, rows: nextRows });
                                      }}
                                      placeholder={cIdx === 0 ? 'f(x)' : '|| / + / -'}
                                      style={{
                                        width: '100%',
                                        minWidth: '52px',
                                        padding: '0.22rem 0.35rem',
                                        border: 'none',
                                        background: 'transparent',
                                        color: 'var(--text-main)',
                                        fontWeight: cIdx === 0 ? 700 : 500,
                                        textAlign: 'center',
                                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                                        fontSize: '0.75rem',
                                      }}
                                    />
                                  </td>
                                ))}
                                <td style={{ textAlign: 'center', padding: '0 2px' }}>
                                  {parsedTable.rows.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextRows = parsedTable.rows.filter((_, ri) => ri !== rIdx);
                                        commitTableUpdate(idx, { ...parsedTable, rows: nextRows });
                                      }}
                                      title="Supprimer cette ligne"
                                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
              </>
            )}
          </div>
        )}

        {/* RIGHT PANE: LIVE KATEX PAPER PREVIEW */}
        {showPreviewPane && (
          <div
            style={{
              padding: isMobile ? '0.72rem' : '1rem 1.15rem',
              background: 'var(--surface-2, #f8fafc)',
              color: 'var(--text-main, #0f172a)',
              borderBottomLeftRadius: !showEditorPane ? '13px' : 0,
              borderBottomRightRadius: '13px',
              minWidth: 0,
              overflowX: 'auto',
            }}
          >
            <div
              style={{
                background: section.bgColor && section.bgColor !== 'transparent' ? section.bgColor : '#ffffff',
                border: `1px solid ${typeMeta.color}33`,
                borderLeft: secIsAr ? `1px solid ${typeMeta.color}33` : `4px solid ${typeMeta.color}`,
                borderRight: secIsAr ? `4px solid ${typeMeta.color}` : `1px solid ${typeMeta.color}33`,
                borderRadius: '10px',
                padding: isMobile ? '0.8rem 0.9rem' : '0.95rem 1.1rem',
                boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
                color: '#0f172a',
                fontSize: section.fontSize || '0.93rem',
                lineHeight: section.lineHeight || 1.65,
              }}
            >
              {/* Preview label + Live Multi-Column / Cards Layout Switcher */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.67rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#94a3b8' }}>
                  Aperçu en direct (KaTeX)
                </span>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {/* 1 Col | 2 Col | 3 Col | Cartes instant switcher */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px',
                      padding: '2px',
                      borderRadius: '8px',
                      background: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                    }}
                    title="Disposition des lignes courtes (appliquée dans l'aperçu, l'espace élève et le PDF)"
                  >
                    {SECTION_LAYOUT_OPTIONS.map((opt) => {
                      const active = contentLayout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSetContentLayout(opt.id)}
                          title={opt.title}
                          style={{
                            padding: '0.16rem 0.45rem',
                            borderRadius: '6px',
                            border: 'none',
                            background: active ? '#4f46e5' : 'transparent',
                            color: active ? '#ffffff' : '#475569',
                            fontSize: '0.67rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {section.points && section.type === 'exercise' && (
                    <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#0369a1', background: '#e0f2fe', padding: '0.1rem 0.5rem', borderRadius: '99px' }}>
                      {section.points} pts
                    </span>
                  )}
                </div>
              </div>

              {/* Grand Header */}
              {section.section_header && (
                <div
                  style={{
                    fontWeight: 900,
                    fontSize: '1.05rem',
                    color: '#1e1b4b',
                    paddingBottom: '0.35rem',
                    marginBottom: '0.6rem',
                    borderBottom: '2px solid #e2e8f0',
                    direction: secIsAr ? 'rtl' : 'ltr',
                  }}
                >
                  {renderWithMath(ensureMathDelimiters(section.section_header))}
                </div>
              )}

              {/* Title */}
              {section.title && (
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: '0.98rem',
                    color: typeMeta.color,
                    marginBottom: '0.55rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    direction: secIsAr ? 'rtl' : 'ltr',
                  }}
                >
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: typeMeta.color, flexShrink: 0 }} />
                  <span>{renderWithMath(ensureMathDelimiters(section.title))}</span>
                </div>
              )}

              {/* Before Images */}
              {renderPreviewImages('before')}

              {/* Main Rendered Math Content (also wraps unplaced side images cleanly beside text) */}
              {(section.content && String(section.content).trim()) || unplacedSideImages.length > 0 ? (
                <div style={{ color: '#0f172a', display: 'block' }}>
                  {renderPreviewParagraphs(section.content || '', secIsAr, imageMap, unplacedSideImages, contentLayout)}
                </div>
              ) : (
                <div style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.84rem', padding: '0.6rem 0' }}>
                  Saisissez le texte de la section ou de l’exercice dans l’éditeur pour prévisualiser les formules ici...
                </div>
              )}

              {/* Tables (if any) */}
              {tableItems.map(({ item, idx, parsedTable }) => (
                <div key={idx} style={{ margin: '0.7rem 0' }}>
                  <SmartTableRenderer table={parsedTable} title={item.title} />
                </div>
              ))}

              {/* After Images */}
              {renderPreviewImages('after')}

              {/* Solution Live Preview */}
              {hasSolution && (
                <div
                  style={{
                    marginTop: '0.85rem',
                    padding: '0.75rem 0.9rem',
                    borderRadius: '9px',
                    background: '#f0fdf4',
                    border: '1px solid #86efac',
                    color: '#14532d',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 900, color: '#15803d', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <CheckCircle2 size={13} /> Corrigé détaillé
                  </div>
                  <div style={{ fontSize: '0.88rem', color: '#0f172a' }}>
                    {renderPreviewParagraphs(section.solution, secIsAr, imageMap)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
