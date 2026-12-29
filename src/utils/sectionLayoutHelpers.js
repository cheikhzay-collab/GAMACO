// src/utils/sectionLayoutHelpers.js
// Smart Section Content Layout & List-to-Table Conversion Helpers
// Supports: 1-Col | 2-Col | 3-Col | Formula Cards Grid + Auto-Detect + Smart List -> Table
// Shared across LessonSectionSplitEditor (live preview), LessonViewerPage, and PDF generators.

export const SECTION_LAYOUT_OPTIONS = [
  { id: '1col', label: '1 Col', title: 'Disposition standard (1 colonne)' },
  { id: '2col', label: '2 Col', title: 'Répartir automatiquement sur 2 colonnes équilibrées' },
  { id: '3col', label: '3 Col', title: 'Répartir automatiquement sur 3 colonnes compactes' },
  { id: 'cards2', label: 'Cartes', title: 'Grille de fiches / formules encadrées (2 colonnes)' },
];

export function normalizeSectionLayout(sectionOrMode) {
  const raw =
    typeof sectionOrMode === 'string'
      ? sectionOrMode
      : sectionOrMode?.content_layout || sectionOrMode?.contentLayout || '1col';
  if (raw === '2col' || raw === '3col' || raw === 'cards2') return raw;
  return '1col';
}

/**
 * Estimate printed visual length of a line containing LaTeX commands.
 * Example: `$\overline{z + z'} = \overline{z} + \overline{z}'$` -> ~16 chars (not 52).
 */
export function estimateVisualLineLength(line) {
  const raw = String(line || '').trim();
  if (!raw) return 0;
  return raw
    .replace(/\[FIG:[^\]]+\]/gi, '')
    .replace(/\\(overline|underline|overrightarrow|widehat|widetilde|mathbb|mathbf|mathcal|mathrm|text|textbf|textit|dfrac|frac|sqrt|left|right)\b/g, '')
    .replace(/\\(times|cdot|iff|Leftrightarrow|implies|Rightarrow|leq|geq|neq|approx|infty|in|notin|forall|exists|pi|theta|alpha|beta|gamma|delta|Delta|to|rightarrow)\b/g, 'XX')
    .replace(/[$^{}\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

/**
 * Detect whether a section has a vertical stack of short lines wasting horizontal space.
 */
export function detectCompactableLines(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    return { shouldSuggest: false, shortLineCount: 0, totalLines: 0, suggestedLayout: '1col' };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\[FIG:[^\]]+\]$/i.test(l) && !(l.startsWith('|') && l.endsWith('|')));

  if (lines.length < 4) {
    return { shouldSuggest: false, shortLineCount: 0, totalLines: lines.length, suggestedLayout: '1col' };
  }

  let shortCount = 0;
  let maxConsecutiveShort = 0;
  let curConsecutive = 0;
  let pureFormulaLines = 0;
  let shortLenSum = 0;

  for (const line of lines) {
    const vLen = estimateVisualLineLength(line);
    const endsWithIntroColon = /:\s*$/.test(line) && !/\$[^$]*:\s*\$/.test(line);
    const isShort = vLen > 0 && vLen <= 44 && !endsWithIntroColon;

    if (isShort) {
      shortCount += 1;
      shortLenSum += vLen;
      curConsecutive += 1;
      if (curConsecutive > maxConsecutiveShort) maxConsecutiveShort = curConsecutive;
      if (/^\$[\s\S]+\$$/.test(line)) pureFormulaLines += 1;
    } else {
      curConsecutive = 0;
    }
  }

  const shouldSuggest = maxConsecutiveShort >= 4 || (shortCount >= 4 && shortCount / lines.length >= 0.65);
  const avgShortLen = shortCount > 0 ? shortLenSum / shortCount : 99;

  let suggestedLayout = '2col';
  if (pureFormulaLines >= 4 && pureFormulaLines >= shortCount * 0.65) {
    suggestedLayout = 'cards2';
  } else if (shortCount >= 6 && avgShortLen <= 18) {
    suggestedLayout = '3col';
  }

  return {
    shouldSuggest,
    shortLineCount: shortCount,
    totalLines: lines.length,
    suggestedLayout,
  };
}

/**
 * Partition lines into full-width intro/prose blocks and multi-column grid blocks.
 * Keeps long question statements or intro lines ending in `:` full-width while
 * packing consecutive short items/formulas into balanced 2-col, 3-col, or cards grids!
 */
export function partitionSmartLayoutBlocks(rawText, layoutMode = '1col') {
  const mode = normalizeSectionLayout(layoutMode);
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (mode === '1col' || lines.length < 2) {
    return lines.map((line) => ({ kind: 'full', line }));
  }

  const blocks = [];
  let gridBuffer = [];

  const flushGrid = () => {
    if (gridBuffer.length === 0) return;
    if (gridBuffer.length === 1) {
      blocks.push({ kind: 'full', line: gridBuffer[0] });
    } else {
      blocks.push({ kind: 'grid', layout: mode, lines: [...gridBuffer] });
    }
    gridBuffer = [];
  };

  for (const line of lines) {
    const vLen = estimateVisualLineLength(line);
    const isIntroColon = /:\s*$/.test(line) && !/\$[^$]*:\s*\$/.test(line);
    const isDisplayBlock = /^\$\$[\s\S]+\$\$$/.test(line);
    const isTableRow = line.startsWith('|') && line.endsWith('|');
    const maxLenForGrid = mode === '3col' ? 42 : 64;

    if (isIntroColon || isDisplayBlock || isTableRow || vLen > maxLenForGrid) {
      flushGrid();
      blocks.push({ kind: 'full', line });
    } else {
      gridBuffer.push(line);
    }
  }
  flushGrid();

  return blocks;
}

/**
 * Safely split a single formula/line at a primary separator (\iff, \Leftrightarrow, \implies, =, :)
 * while keeping $...$ math delimiters balanced on BOTH resulting cells!
 */
function splitLineIntoTwoCells(line) {
  const trimmed = String(line || '').trim();
  const isWrappedMath = trimmed.startsWith('$') && trimmed.endsWith('$') && !trimmed.startsWith('$$') && trimmed.slice(1, -1).indexOf('$') === -1;

  if (isWrappedMath) {
    const inner = trimmed.slice(1, -1).trim();
    // Priority: \iff / \Leftrightarrow -> \implies / \Rightarrow -> =
    const ops = ['\\iff', '\\Leftrightarrow', '\\implies', '\\Rightarrow', '='];
    for (const op of ops) {
      let depth = 0;
      for (let i = 0; i <= inner.length - op.length; i++) {
        const ch = inner[i];
        if (ch === '{') depth += 1;
        else if (ch === '}') depth = Math.max(0, depth - 1);
        else if (depth === 0 && inner.startsWith(op, i)) {
          // Avoid splitting inside \neq, \leq, \geq, \approx, etc.
          if (op === '=' && i > 0 && /[\\<>!:]/.test(inner[i - 1])) continue;
          const left = inner.slice(0, i).trim();
          const right = inner.slice(i + op.length).trim();
          if (left && right) {
            const labelOp = op === '=' ? '' : '';
            void labelOp;
            return [`$${left}$`, `$${right}$`];
          }
        }
      }
    }
    return [trimmed, ''];
  }

  // Non-pure-math line: try splitting on `:` or `=` or `⇔` / `⇒` outside math
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 1 && colonIdx < trimmed.length - 1) {
    const left = trimmed.slice(0, colonIdx).trim();
    const right = trimmed.slice(colonIdx + 1).trim();
    if (left && right) return [left, right];
  }

  return [trimmed, ''];
}

/**
 * Convert a list of lines (full content or selected subset) into an editable table_data object.
 * @param {string} rawText
 * @param {'grid2' | 'grid3' | 'split'} mode
 * @param {object} options
 */
export function convertLinesToTable(rawText, mode = 'grid2', { isArabic = false, sectionTitle = '' } = {}) {
  const allLines = String(rawText || '').split(/\r?\n/);
  const keptLines = [];
  const itemLines = [];

  for (const rawLine of allLines) {
    const t = rawLine.trim();
    if (!t) continue;
    if (/^\[FIG:[^\]]+\]$/i.test(t)) {
      keptLines.push(t);
    } else {
      itemLines.push(t);
    }
  }

  if (itemLines.length === 0) {
    return null;
  }

  if (mode === 'split') {
    const rows = itemLines.map((l) => splitLineIntoTwoCells(l));
    const headers = isArabic ? ['العبارة / الشرط', 'الخاصية / النتيجة'] : ['Expression / Condition', 'Propriété / Résultat'];
    return {
      title: sectionTitle || (isArabic ? 'جدول الخصائص' : 'Tableau des propriétés'),
      tableData: {
        headers,
        rows,
        alignment: ['center', 'center'],
      },
      convertedCount: itemLines.length,
      remainingText: keptLines.join('\n'),
    };
  }

  const cols = mode === 'grid3' ? 3 : 2;
  const rows = [];
  for (let i = 0; i < itemLines.length; i += cols) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push(itemLines[i + c] || '');
    }
    rows.push(row);
  }

  const baseLabel = isArabic ? 'الصيغ والخصائص' : 'Propriétés & Formules';
  const headers = Array.from({ length: cols }, (_, idx) => `${baseLabel} (${idx + 1})`);

  return {
    title: sectionTitle || (isArabic ? 'جدول الصيغ والخصائص' : 'Tableau des propriétés'),
    tableData: {
      headers,
      rows,
      alignment: Array(cols).fill('center'),
    },
    convertedCount: itemLines.length,
    remainingText: keptLines.join('\n'),
  };
}

/**
 * Render multi-column or formula-cards HTML for PDF templates (`generateLessonPDF`, `generateCourseSummaryPDF`).
 */
export function renderSmartLayoutHtml(rawText, layoutMode, renderLineHtmlFn, isArabic = false) {
  const mode = normalizeSectionLayout(layoutMode);
  if (mode === '1col') {
    return renderLineHtmlFn(rawText);
  }

  const blocks = partitionSmartLayoutBlocks(rawText, mode);
  const dirAttr = isArabic ? 'dir="rtl"' : 'dir="ltr"';

  return blocks
    .map((blk) => {
      if (blk.kind === 'full') {
        return `<div class="sl-full-line" ${dirAttr} style="margin-bottom:0.28rem;">${renderLineHtmlFn(blk.line)}</div>`;
      }

      const colCount = blk.layout === '3col' ? 3 : 2;
      const isCards = blk.layout === 'cards2';
      const cellsHtml = blk.lines
        .map((ln) => {
          if (isCards) {
            return `<div class="sl-formula-card" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:7px;padding:0.36rem 0.58rem;text-align:center;break-inside:avoid;page-break-inside:avoid;">${renderLineHtmlFn(ln)}</div>`;
          }
          return `<div class="sl-col-item" style="padding:0.12rem 0.25rem;break-inside:avoid;page-break-inside:avoid;">${renderLineHtmlFn(ln)}</div>`;
        })
        .join('');

      return `<div class="sl-grid sl-grid-${blk.layout}" ${dirAttr} style="display:grid;grid-template-columns:repeat(${colCount}, minmax(0, 1fr));gap:${isCards ? '0.45rem 0.55rem' : '0.28rem 1rem'};margin:0.25rem 0 0.35rem;align-items:center;width:100%;">${cellsHtml}</div>`;
    })
    .join('');
}
