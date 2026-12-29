// src/utils/latexRepairEngine.js
// Professional LaTeX / KaTeX Diagnostic, Deterministic Repair & AI Deep-Repair Engine
// Designed for Moroccan Mathematics Documents (BIOF French & Arabic MEN)

import katex from 'katex';
import {
  autoRepairMathText,
  repairMathExpression,
  wrapStandaloneLatexCommands,
} from './mathRenderer';
import { ensureMathDelimiters } from './devoirPrimeHelpers';
import { callAIWithFailover } from '../services/translationService';
import { parseAiJsonResponse } from './safeJsonParser';

const LATEX_CMDS_RE =
  '(?:frac|dfrac|tfrac|sqrt|mathbb|mathbf|mathcal|mathrm|text|textbf|textit|bar|overline|vec|overrightarrow|widehat|widetilde|lim|int|iint|sum|prod|left|right|begin|end|pi|alpha|beta|gamma|delta|Delta|theta|lambda|omega|Omega|infty|leq|le|geq|ge|neq|ne|approx|equiv|pm|mp|times|cdot|div|in|notin|subset|supset|cup|cap|emptyset|forall|exists|implies|iff|Rightarrow|Leftrightarrow|to|rightarrow|mapsto|sin|cos|tan|ln|log|exp|arg|Re|Im|boxed|quad|qquad|dots|ldots|cdots)';

const UNICODE_TO_LATEX = [
  [/ℝ/g, '\\mathbb{R}'],
  [/ℕ/g, '\\mathbb{N}'],
  [/ℤ/g, '\\mathbb{Z}'],
  [/ℚ/g, '\\mathbb{Q}'],
  [/ℂ/g, '\\mathbb{C}'],
  [/∞/g, '\\infty'],
  [/≤/g, '\\leq '],
  [/≥/g, '\\geq '],
  [/≠/g, '\\neq '],
  [/≈/g, '\\approx '],
  [/≡/g, '\\equiv '],
  [/±/g, '\\pm '],
  [/×/g, '\\times '],
  [/÷/g, '\\div '],
  [/∈/g, '\\in '],
  [/∉/g, '\\notin '],
  [/⊂/g, '\\subset '],
  [/∪/g, '\\cup '],
  [/∩/g, '\\cap '],
  [/∅/g, '\\emptyset'],
  [/∀/g, '\\forall '],
  [/∃/g, '\\exists '],
  [/⇒/g, '\\implies '],
  [/⇔/g, '\\iff '],
  [/→/g, '\\to '],
  [/↦/g, '\\mapsto '],
  [/π/g, '\\pi'],
  [/α/g, '\\alpha'],
  [/β/g, '\\beta'],
  [/γ/g, '\\gamma'],
  [/δ/g, '\\delta'],
  [/Δ/g, '\\Delta'],
  [/θ/g, '\\theta'],
  [/λ/g, '\\lambda'],
  [/ω/g, '\\omega'],
  [/Ω/g, '\\Omega'],
  [/−/g, '-'],
  [/²/g, '^{2}'],
  [/³/g, '^{3}'],
];

/**
 * Split text into alternating prose / math segments preserving $$...$$ and $...$.
 * Respects escaped \$.
 */
function splitMathSegments(text) {
  const s = String(text ?? '');
  const segments = [];
  let i = 0;
  let proseStart = 0;

  const flushProse = (end) => {
    if (end > proseStart) {
      segments.push({ type: 'text', raw: s.slice(proseStart, end) });
    }
  };

  while (i < s.length) {
    if (s[i] === '\\' && s[i + 1] === '$') {
      i += 2;
      continue;
    }

    // Block math $$...$$
    if (s[i] === '$' && s[i + 1] === '$') {
      let end = i + 2;
      let found = -1;
      while (end < s.length - 1) {
        if (s[end] === '\\' && s[end + 1] === '$') {
          end += 2;
          continue;
        }
        if (s[end] === '$' && s[end + 1] === '$') {
          found = end;
          break;
        }
        end += 1;
      }
      if (found !== -1) {
        flushProse(i);
        const inner = s.slice(i + 2, found);
        segments.push({ type: 'math', display: true, inner, raw: s.slice(i, found + 2) });
        i = found + 2;
        proseStart = i;
        continue;
      }
    }

    // Inline math $...$
    if (s[i] === '$') {
      let end = i + 1;
      let found = -1;
      while (end < s.length) {
        if (s[end] === '\\' && s[end + 1] === '$') {
          end += 2;
          continue;
        }
        if (s[end] === '\n') break; // inline $...$ should not span lines
        if (s[end] === '$') {
          found = end;
          break;
        }
        end += 1;
      }
      if (found !== -1 && found > i + 1) {
        flushProse(i);
        const inner = s.slice(i + 1, found);
        segments.push({ type: 'math', display: false, inner, raw: s.slice(i, found + 1) });
        i = found + 1;
        proseStart = i;
        continue;
      }
    }

    i += 1;
  }

  flushProse(s.length);
  return segments;
}

/**
 * Upgrade top-level \frac to \dfrac for crisp textbook proportions,
 * while keeping fractions inside superscripts/subscripts (e.g. e^{i\frac{\pi}{6}}) compact!
 */
function upgradeTopLevelFracToDfrac(mathStr) {
  let out = '';
  let i = 0;
  let scriptBraceStack = []; // tracks whether each open '{' belongs to ^ or _

  while (i < mathStr.length) {
    // Handle escaped characters
    if (mathStr[i] === '\\' && i + 1 < mathStr.length) {
      // Check for \frac (not followed by letter)
      if (mathStr.startsWith('\\frac', i) && !/[a-zA-Z]/.test(mathStr[i + 5] || '')) {
        const insideScript = scriptBraceStack.some(Boolean);
        out += insideScript ? '\\frac' : '\\dfrac';
        i += 5;
        continue;
      }
      out += mathStr.slice(i, i + 2);
      i += 2;
      continue;
    }

    const ch = mathStr[i];
    if ((ch === '^' || ch === '_') && mathStr[i + 1] === '{') {
      out += ch + '{';
      scriptBraceStack.push(true);
      i += 2;
      continue;
    }
    if (ch === '{') {
      scriptBraceStack.push(false);
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '}') {
      if (scriptBraceStack.length > 0) scriptBraceStack.pop();
      out += ch;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Balance curly braces { and } inside a math expression without corrupting \{ or \}.
 */
function balanceBracesInMath(mathStr) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < mathStr.length; i++) {
    if (mathStr[i] === '\\' && (mathStr[i + 1] === '{' || mathStr[i + 1] === '}')) {
      out += mathStr[i] + mathStr[i + 1];
      i += 1;
      continue;
    }
    if (mathStr[i] === '{') {
      depth += 1;
      out += '{';
    } else if (mathStr[i] === '}') {
      if (depth > 0) {
        depth -= 1;
        out += '}';
      }
      // else drop stray unmatched '}'
    } else {
      out += mathStr[i];
    }
  }
  while (depth > 0) {
    out += '}';
    depth -= 1;
  }
  return out;
}

/**
 * Balance \left and \right delimiters inside a math expression.
 */
function balanceLeftRight(mathStr) {
  const lefts = (mathStr.match(/\\left(?![a-zA-Z])/g) || []).length;
  const rights = (mathStr.match(/\\right(?![a-zA-Z])/g) || []).length;
  if (lefts === rights) return mathStr;
  let s = mathStr;
  if (lefts > rights) {
    s += ' \\right.'.repeat(lefts - rights);
  } else {
    s = '\\left. '.repeat(rights - lefts) + s;
  }
  return s;
}

/**
 * Repair common KaTeX environment mistakes (\begin{case}, unclosed \begin{cases}, \eqnarray).
 */
function repairEnvironments(mathStr) {
  let s = mathStr
    .replace(/\\begin\{case\}/g, '\\begin{cases}')
    .replace(/\\end\{case\}/g, '\\end{cases}')
    .replace(/\\begin\{eqnarray\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{eqnarray\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{align\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{align\*?\}/g, '\\end{aligned}')
    .replace(/\\cline\s*(?:\{[0-9\- ]+\}|[0-9\- ]+)/g, '\\hline');

  // Auto-close unclosed \begin{env}
  const openStack = [];
  const envRegex = /\\(begin|end)\{([a-zA-Z*]+)\}/g;
  let match;
  while ((match = envRegex.exec(s)) !== null) {
    const [, kind, name] = match;
    if (kind === 'begin') {
      openStack.push(name);
    } else if (kind === 'end') {
      const idx = openStack.lastIndexOf(name);
      if (idx !== -1) openStack.splice(idx, 1);
    }
  }
  while (openStack.length > 0) {
    const missing = openStack.pop();
    s += ` \\end{${missing}}`;
  }
  return s;
}

/**
 * Fix odd/unbalanced single $ delimiters per line (outside $$...$$ display blocks).
 */
function fixUnbalancedDollars(text) {
  // Temporarily protect $$...$$ blocks
  const displayBlocks = [];
  const masked = text.replace(/\$\$[\s\S]*?\$\$/g, (m) => {
    const idx = displayBlocks.length;
    displayBlocks.push(m);
    return `__DISP_MATH_${idx}__`;
  });

  const fixedLines = masked.split('\n').map((line) => {
    // Count unescaped $
    const positions = [];
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\' && line[i + 1] === '$') {
        i += 1;
        continue;
      }
      if (line[i] === '$') positions.push(i);
    }
    if (positions.length % 2 === 0) return line;

    const lastIdx = positions[positions.length - 1];
    const afterLast = line.slice(lastIdx + 1);

    // Case 1: Stray $ at end of line with nothing after it -> remove it
    if (!afterLast.trim()) {
      return line.slice(0, lastIdx) + afterLast;
    }

    // Case 2: Unclosed math expression extending to end of line (close before trailing punctuation)
    const punctMatch = afterLast.match(/^(.*?)([.,;:!?]?\s*)$/);
    if (punctMatch && punctMatch[1].trim()) {
      return `${line.slice(0, lastIdx + 1)}${punctMatch[1].trimEnd()}$${punctMatch[2]}`;
    }

    return line + '$';
  });

  return fixedLines.join('\n').replace(/__DISP_MATH_(\d+)__/g, (_, i) => displayBlocks[Number(i)] || '');
}

/**
 * Repair a single math expression (inside $...$ or $$...$$) thoroughly.
 */
function repairSingleMathInner(rawInner, isDisplay = false) {
  let s = String(rawInner ?? '').trim();
  if (!s) return s;

  // 1. Recover double-escaped commands (\\frac -> \frac) while preserving line breaks \\ inside environments
  s = s.replace(new RegExp(`\\\\\\\\(${LATEX_CMDS_RE})\\b`, 'g'), '\\$1');

  // 2. Recover JSON-eaten escapes (\f, \b, \t, \r, \n)
  s = s
    .replace(/(?<![a-zA-Z\\])rac\{/g, '\\frac{')
    .replace(/(?<![a-zA-Z\\])egin\{/g, '\\begin{')
    .replace(/(?<![a-zA-Z\\])ar\{([a-zA-Z0-9]+)\}/g, '\\overline{$1}')
    .replace(/(?<![a-zA-Z\\])ight([)\]|.])/g, '\\right$1')
    .replace(/(?<![a-zA-Z\\])eq(?=\s|[0-9a-zA-Z\\(])/g, '\\neq ')
    .replace(/(?<![a-zA-Z\\])otin(?=[\\{\sA-Z0-9([]|$)/g, '\\notin ');

  // 3. Convert Unicode math symbols inside math
  for (const [re, rep] of UNICODE_TO_LATEX) {
    s = s.replace(re, rep);
  }
  s = s.replace(/√\(([^)]+)\)/g, '\\sqrt{$1}').replace(/√([0-9a-zA-Z])/g, '\\sqrt{$1}');

  // 4. Repair shorthand commands (\frac12 -> \frac{1}{2}, \sqrt 3 -> \sqrt{3})
  s = s
    .replace(/\\(d?frac)\s*([0-9a-zA-Z])\s*([0-9a-zA-Z])(?![a-zA-Z0-9{])/g, '\\$1{$2}{$3}')
    .replace(/\\sqrt\s+([0-9a-zA-Z])(?![a-zA-Z0-9{])/g, '\\sqrt{$1}');

  // 5. Standard Moroccan math & KaTeX expression repair (runs on non-env expressions and safe inside env lines)
  if (!/\\begin\{/.test(s)) {
    s = repairMathExpression(s);
  } else {
    s = repairEnvironments(s);
  }

  // 6. Moroccan textbook typography polish:
  //    - \bar{z} -> \overline{z} (cleaner complex conjugate / closure bar)
  //    - \vec{u} -> \overrightarrow{u}
  //    - <= / >= / != -> \leq / \geq / \neq
  //    - Top-level \frac -> \dfrac (keeps exponent fractions like e^{i\frac{\pi}{6}} compact!)
  s = s
    .replace(/\\bar\{([^{}]+)\}/g, '\\overline{$1}')
    .replace(/\\vec\{([^{}]+)\}/g, '\\overrightarrow{$1}')
    .replace(/<=/g, '\\leq ')
    .replace(/>=/g, '\\geq ')
    .replace(/!=/g, '\\neq ')
    .replace(/\+-/g, '\\pm ');

  if (!isDisplay) {
    s = upgradeTopLevelFracToDfrac(s);
  } else {
    // In display mode, \frac already renders at display size, but \dfrac stays consistent too
    s = upgradeTopLevelFracToDfrac(s);
  }

  // 7. Structural safety: balance braces & \left/\right
  s = balanceBracesInMath(s);
  s = balanceLeftRight(s);

  // Clean redundant double spaces (never collapsing \\ linebreaks)
  s = s.replace(/[ \t]{2,}/g, ' ').trim();
  return s;
}

/**
 * Validate a text field using the real KaTeX parser (`throwOnError: true`)
 * AND detect unwrapped LaTeX / unbalanced delimiters / fixable typography.
 */
export function validateLatexWithKatex(text) {
  const s = String(text ?? '');
  if (!s.trim()) {
    return { isValid: true, errorCount: 0, errors: [], fixableCount: 0 };
  }

  const errors = [];
  let fixableCount = 0;

  // Mask [FIG:...] tokens and URLs
  const cleanText = s
    .replace(/\[FIG:[^\]]+\]/gi, '')
    .replace(/https?:\/\/\S+/gi, '');

  // Check unbalanced $ per line (outside $$...$$)
  const noDisplay = cleanText.replace(/\$\$[\s\S]*?\$\$/g, '');
  noDisplay.split('\n').forEach((line, lineIdx) => {
    let count = 0;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '\\' && line[i + 1] === '$') {
        i += 1;
        continue;
      }
      if (line[i] === '$') count += 1;
    }
    if (count % 2 !== 0) {
      errors.push({
        type: 'unbalanced_dollar',
        snippet: line.trim().slice(0, 60),
        message: `Ligne ${lineIdx + 1} : délimiteur $ non fermé`,
      });
    }
  });

  // Check every math block with REAL KaTeX parser
  const segments = splitMathSegments(cleanText);
  segments.forEach((seg) => {
    if (seg.type === 'math') {
      try {
        katex.renderToString(seg.inner, {
          displayMode: seg.display,
          throwOnError: true,
          strict: 'ignore',
          trust: false,
        });
      } catch (err) {
        errors.push({
          type: 'katex_syntax',
          snippet: seg.raw.slice(0, 60),
          message: (err?.message || 'Erreur de syntaxe KaTeX').replace(/^KaTeX parse error:\s*/i, ''),
        });
      }

      // Check typography improvements available inside valid math
      if (/\\bar\{/.test(seg.inner) || /\\vec\{/.test(seg.inner) || upgradeTopLevelFracToDfrac(seg.inner) !== seg.inner) {
        fixableCount += 1;
      }
      if (/[ℝℕℤℚℂ∞≤≥≠×∈∉∀∃⇒⇔→πθΔ²³√]/.test(seg.inner)) {
        fixableCount += 1;
      }
    } else {
      // Check prose outside $...$ for unwrapped raw LaTeX commands or Unicode math symbols
      const unwrappedCmds = seg.raw.match(new RegExp(`\\\\${LATEX_CMDS_RE}\\b`, 'g'));
      if (unwrappedCmds) {
        errors.push({
          type: 'unwrapped_latex',
          snippet: unwrappedCmds[0],
          message: `Commande LaTeX hors délimiteurs $...$ : ${unwrappedCmds[0]}`,
        });
      }
      if (/[ℝℕℤℚℂ∞≤≥≠∈∉∀∃⇒⇔√]/.test(seg.raw)) {
        fixableCount += 1;
      }
      if (/\\\[|\\\(/.test(seg.raw)) {
        fixableCount += 1;
      }
    }
  });

  return {
    isValid: errors.length === 0,
    errorCount: errors.length,
    errors,
    fixableCount,
  };
}

/**
 * Run the full deterministic multi-stage LaTeX repair on a single string field.
 */
export function repairLatexField(inputText) {
  if (!inputText || typeof inputText !== 'string') {
    return {
      text: inputText || '',
      changed: false,
      fixesCount: 0,
      summaryItems: [],
      beforeValidation: { isValid: true, errorCount: 0, errors: [], fixableCount: 0 },
      afterValidation: { isValid: true, errorCount: 0, errors: [], fixableCount: 0 },
    };
  }

  const beforeValidation = validateLatexWithKatex(inputText);
  const summarySet = new Set();

  // Vault [FIG:...] tokens and URLs so nothing touches them
  const protectedTokens = [];
  let s = inputText.replace(/(\[FIG:[^\]]+\]|https?:\/\/\S+)/gi, (m) => {
    const idx = protectedTokens.length;
    protectedTokens.push(m);
    return `__LATEX_PROTECT_${idx}__`;
  });

  const beforeDelims = s;
  s = s
    .replace(/\*\s*\r?\n\s*(\([^*\n]+\)\*)/g, '*$1')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, body) => `$$${body.trim()}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, body) => `$${body.trim()}$`);
  if (s !== beforeDelims) summarySet.add('Délimiteurs \\(...\\) / \\[...\\] normalisés');

  const beforeUnbal = s;
  s = fixUnbalancedDollars(s);
  if (s !== beforeUnbal) summarySet.add('Délimiteurs $ équilibrés');

  // Recover double-escaped commands in prose too before wrapping
  const beforeEsc = s;
  s = s.replace(new RegExp(`\\\\\\\\(${LATEX_CMDS_RE})\\b`, 'g'), '\\$1');
  if (s !== beforeEsc) summarySet.add('Antislashs doubles corrigés');

  // Wrap Unicode math expressions outside $...$ (e.g. ∀ x ∈ ℝ, x² + 1 ≥ 0)
  const beforeUni = s;
  s = splitMathSegments(s)
    .map((seg) => {
      if (seg.type === 'math') return seg.raw;
      let prose = seg.raw;
      // Convert isolated Unicode math symbols in prose into wrapped LaTeX
      prose = prose.replace(/([∀∃]\s*[a-zA-Z0-9,\s]+\s*[∈∉]\s*[ℝℕℤℚℂ][^\n.,;:!?]{0,24})/g, (m) => {
        let converted = m;
        for (const [re, rep] of UNICODE_TO_LATEX) converted = converted.replace(re, rep);
        return `$${converted.trim()}$`;
      });
      prose = prose.replace(/([ℝℕℤℚℂ∞≤≥≠∈∉∀∃⇒⇔√])/g, (sym) => {
        let converted = sym;
        for (const [re, rep] of UNICODE_TO_LATEX) converted = converted.replace(re, rep);
        return `$${converted.trim()}$`;
      });
      return prose;
    })
    .join('');
  if (s !== beforeUni) summarySet.add('Symboles Unicode convertis en LaTeX');

  // Existing app auto-repair & delimiter wrapping
  const beforeWrap = s;
  s = autoRepairMathText(s);
  s = ensureMathDelimiters(s);
  s = wrapStandaloneLatexCommands(s);
  if (s !== beforeWrap) summarySet.add('Commandes LaTeX hors $...$ encadrées');

  // Wrap Moroccan intervals left outside $...$ (e.g. ]0, +\infty[ or [a; b])
  const beforeInterval = s;
  s = splitMathSegments(s)
    .map((seg) => {
      if (seg.type === 'math') return seg.raw;
      return seg.raw.replace(/(?<![$\w\\])([\][][^$\n,;]{1,28}[,;]\s*[^$\n,;]{1,28}[\][])(?![$\w\\])/g, (m, interval) => {
        if (/[a-zA-ZÀ-ÿ]{4,}/.test(interval.replace(/infty/g, ''))) return m;
        if (/^\[FIG:/i.test(interval)) return m;
        return `$${interval.trim()}$`;
      });
    })
    .join('');
  if (s !== beforeInterval) summarySet.add('Intervalles encadrés');

  // Deep repair inside every $...$ and $$...$$ block
  let upgradedFracs = false;
  let upgradedBars = false;
  let repairedBlocks = 0;

  s = splitMathSegments(s)
    .map((seg) => {
      if (seg.type !== 'math') return seg.raw;
      const repairedInner = repairSingleMathInner(seg.inner, seg.display);
      if (repairedInner !== seg.inner.trim()) {
        repairedBlocks += 1;
        if (/\\frac/.test(seg.inner) && /\\dfrac/.test(repairedInner)) upgradedFracs = true;
        if (/\\bar\{/.test(seg.inner) && /\\overline\{/.test(repairedInner)) upgradedBars = true;
      }
      return seg.display ? `$$${repairedInner}$$` : `$${repairedInner}$`;
    })
    .join('');

  if (upgradedFracs) summarySet.add('Fractions optimisées (\\dfrac)');
  if (upgradedBars) summarySet.add('Conjugués & vecteurs améliorés (\\overline / \\overrightarrow)');
  if (repairedBlocks > 0 && !upgradedFracs && !upgradedBars) {
    summarySet.add(`${repairedBlocks} formule${repairedBlocks > 1 ? 's' : ''} corrigée${repairedBlocks > 1 ? 's' : ''}`);
  }

  // Restore protected [FIG:...] and URLs
  s = s.replace(/__LATEX_PROTECT_(\d+)__/g, (_, i) => protectedTokens[Number(i)] || '');

  const afterValidation = validateLatexWithKatex(s);
  const changed = s !== inputText;
  const fixesCount =
    Math.max(
      0,
      beforeValidation.errorCount - afterValidation.errorCount
    ) + repairedBlocks + (changed && repairedBlocks === 0 ? 1 : 0);

  return {
    text: s,
    changed,
    fixesCount,
    summaryItems: Array.from(summarySet),
    beforeValidation,
    afterValidation,
  };
}

/**
 * Inspect health of an entire section (title, header, content, solution, items & tables).
 */
export function inspectSectionLatex(section) {
  if (!section) return { errorCount: 0, fixableCount: 0, errors: [] };
  const fields = [
    section.title,
    section.section_header,
    section.content,
    section.solution,
  ];
  if (Array.isArray(section.items)) {
    section.items.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      if (it.type !== 'image' && typeof it.text === 'string') fields.push(it.text);
      const td = it.table_data || it.table;
      if (td && typeof td === 'object') {
        if (Array.isArray(td.headers)) td.headers.forEach((h) => fields.push(String(h ?? '')));
        if (Array.isArray(td.rows)) td.rows.forEach((r) => Array.isArray(r) && r.forEach((c) => fields.push(String(c ?? ''))));
      }
    });
  }

  let errorCount = 0;
  let fixableCount = 0;
  const errors = [];
  fields.forEach((f) => {
    if (!f || typeof f !== 'string') return;
    const res = validateLatexWithKatex(f);
    errorCount += res.errorCount;
    fixableCount += res.fixableCount;
    if (res.errors.length > 0) errors.push(...res.errors);
  });

  return { errorCount, fixableCount, errors };
}

/**
 * Repair an entire section synchronously (title, header, content, solution, text items & tables).
 */
export function repairSectionLatex(section) {
  const patches = {};
  const itemPatches = []; // { itemIdx, field, value }
  const summarySet = new Set();
  let totalFixes = 0;
  const remainingErrors = [];

  const processField = (fieldName, val) => {
    if (typeof val !== 'string' || !val.trim()) return;
    const res = repairLatexField(val);
    if (res.changed) {
      patches[fieldName] = res.text;
      totalFixes += Math.max(1, res.fixesCount);
      res.summaryItems.forEach((item) => summarySet.add(item));
    }
    if (res.afterValidation.errors.length > 0) {
      remainingErrors.push(
        ...res.afterValidation.errors.map((e) => ({ ...e, field: fieldName }))
      );
    }
  };

  processField('title', section.title);
  processField('section_header', section.section_header);
  processField('content', section.content);
  processField('solution', section.solution);

  if (Array.isArray(section.items)) {
    section.items.forEach((it, itemIdx) => {
      if (!it || typeof it !== 'object') return;
      if (it.type !== 'image' && it.type !== 'table' && typeof it.text === 'string') {
        const res = repairLatexField(it.text);
        if (res.changed) {
          itemPatches.push({ itemIdx, field: 'text', value: res.text });
          totalFixes += Math.max(1, res.fixesCount);
          res.summaryItems.forEach((s) => summarySet.add(s));
        }
        if (res.afterValidation.errors.length > 0) {
          remainingErrors.push(...res.afterValidation.errors.map((e) => ({ ...e, field: `item_${itemIdx}` })));
        }
      }

      const td = it.table_data || (Array.isArray(it.headers) && Array.isArray(it.rows) ? { headers: it.headers, rows: it.rows, alignment: it.alignment } : null);
      if (td && Array.isArray(td.headers) && Array.isArray(td.rows)) {
        let tableChanged = false;
        const nextHeaders = td.headers.map((h) => {
          const r = repairLatexField(String(h ?? ''));
          if (r.changed) {
            tableChanged = true;
            totalFixes += 1;
          }
          return r.text;
        });
        const nextRows = td.rows.map((row) =>
          (Array.isArray(row) ? row : []).map((cell) => {
            const r = repairLatexField(String(cell ?? ''));
            if (r.changed) {
              tableChanged = true;
              totalFixes += 1;
            }
            return r.text;
          })
        );
        if (tableChanged) {
          itemPatches.push({
            itemIdx,
            field: 'table_data',
            value: { ...td, headers: nextHeaders, rows: nextRows },
          });
          summarySet.add('Formules des tableaux corrigées');
        }
      }
    });
  }

  return {
    patches,
    itemPatches,
    changed: Object.keys(patches).length > 0 || itemPatches.length > 0,
    totalFixes,
    summaryItems: Array.from(summarySet),
    remainingErrors,
  };
}

/**
 * AI Deep-Repair for severely broken / OCR-garbled LaTeX that deterministic rules couldn't resolve.
 * Uses the platform's multi-provider failover engine and validates output with KaTeX before returning.
 */
export async function aiRepairLatexSection(section, remainingErrors = []) {
  const errorHints = remainingErrors
    .slice(0, 8)
    .map((e) => `- [${e.field || 'texte'}] ${e.message} (extrait: ${e.snippet})`)
    .join('\n');

  const prompt = `Tu es un expert en typographie mathématique LaTeX/KaTeX pour le lycée marocain (BIOF & Arabe).
Ta mission UNIQUE est de corriger toutes les erreurs de syntaxe LaTeX/KaTeX, délimiteurs $...$ / $$...$$ manquants ou cassés, accolades non fermées, commandes tronquées ou formules mal formatées dans le JSON ci-dessous.

RÈGLES STRICTES :
1. NE MODIFIE PAS le sens mathématique, les valeurs numériques, la langue (français ou arabe) ni la numérotation des questions.
2. PRÉSERVE STRICTEMENT tous les marqueurs de figure tels que [FIG:1], [FIG:2], etc.
3. Utilise uniquement des commandes 100% compatibles KaTeX (\\dfrac pour les fractions en ligne, \\frac dans les exposants/indices, \\overline{z} pour les conjugués, \\overrightarrow{AB} pour les vecteurs, \\mathbb{R}, \\begin{cases}...\\end{cases}).
4. Retourne UNIQUEMENT un objet JSON valide avec les clés "title", "content", "solution".

${errorHints ? `ERREURS KATEX DÉTECTÉES À CORRIGER EN PRIORITÉ :\n${errorHints}\n` : ''}
DONNÉES ACTUELLES :
${JSON.stringify({
  title: section.title || '',
  content: section.content || '',
  solution: section.solution || '',
})}`;

  const rawResp = await callAIWithFailover(prompt, { temperature: 0.05 });
  const parsed = parseAiJsonResponse(rawResp);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Réponse IA invalide lors de la réparation LaTeX.');
  }

  const patches = {};
  const remainingAfterAi = [];

  for (const field of ['title', 'content', 'solution']) {
    if (typeof parsed[field] === 'string' && parsed[field] !== (section[field] || '')) {
      const cleaned = repairLatexField(parsed[field]);
      patches[field] = cleaned.text;
      if (cleaned.afterValidation.errors.length > 0) {
        remainingAfterAi.push(...cleaned.afterValidation.errors.map((e) => ({ ...e, field })));
      }
    }
  }

  return {
    patches,
    changed: Object.keys(patches).length > 0,
    remainingErrors: remainingAfterAi,
  };
}
