import katex from 'katex';
import katexCss from './katexInlineCss.js';
import { buildPdfDocumentTitle, openHtmlPrintWindow, injectKatexPrintFixHtml } from './levelHelpers.js';
import {
  normalizeMathEnvironments,
  resolveSectionContentVsItems,
  buildUnifiedSectionText,
  HOMEWORK_POINTS_REGEX,
  stripCorruptHomeworkPoints,
  isHomeworkBlockStartLine,
} from './mathEnvHelper.js';
import { openNationalExamPrintWindow } from './generateNationalExamPDF.js';
import { openCourseSummaryPrintWindow } from './generateCourseSummaryPDF.js';
import { resolveDocumentQrPayload, generateStyledQrSvgDataUrl } from './qrEngine.js';
import { normalizeSectionLayout, renderSmartLayoutHtml } from './sectionLayoutHelpers.js';
import {
  getSectionImageEntries,
  getSectionImageMap,
  getReferencedFigIds,
  hasFigureToken,
  isStandaloneFigureLine,
  splitTextByFigureTokens,
  resolveFigureItem,
  normalizeFigurePosition,
  isSideFigurePosition,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from './figureShortcodes.js';

/* ── RTL mode flag — set per render call ── */
let _rtlMode = false;

/* ── Level key to display name mapping ── */
const getLevelDisplayName = (levelKey, isArabic) => {
  const mapping = {
    'common_core_sci': {
      fr: 'Tronc Commun Scientifique',
      ar: 'جدع مشترك علوم'
    },
    'common_core_arts': {
      fr: 'Tronc Commun Lettres',
      ar: 'جدع مشترك آداب'
    },
    '1bac_sci': {
      fr: '1ère Bac Sciences',
      ar: 'أولى باك علوم'
    },
    '1bac_arts': {
      fr: '1ère Bac Lettres',
      ar: 'أولى باك آداب'
    },
    '2bac_sm': {
      fr: '2ème Bac Sciences Maths',
      ar: 'ثانية باك علوم رياضية'
    },
    '2bac_pc_svt': {
      fr: '2ème Bac PC/SVT',
      ar: 'ثانية باك علوم تجريبية'
    },
    '2bac_arts': {
      fr: '2ème Bac Lettres',
      ar: 'ثانية باك آداب'
    }
  };

  const match = mapping[levelKey];
  if (match) return isArabic ? match.ar : match.fr;
  return levelKey || '';
};

/* ── Math renderer: same tokenizer as generateExamPDF.js ── */
const KATEX_OPTIONS = {
  strict: 'ignore',
  throwOnError: false,
  trust: false,
};

const esc = (s) => {
  if (typeof s !== 'string') return String(s ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

const LATEX_COMMAND_RE = /\\(?:boxed|lim|frac|dfrac|left|right|cdot|sqrt|sum|int|prod|infty|to|ln|log|exp|sin|cos|tan|arcsin|arccos|arctan|alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|mathbb|mathcal|mathbf|mathrm|text|vec|hat|bar|tilde|overline|underline|widehat|widetilde|dot|ddot|pm|mp|times|div|cap|cup|in|notin|subset|supset|leq|geq|le|ge|neq|approx|equiv|sim|forall|exists|partial|nabla|rightarrow|leftarrow|Rightarrow|Leftarrow|Leftrightarrow|iff|implies|quad|qquad|ell|Re|Im|max|min|sup|inf|det|dim|ker|rank|mod|circ|bullet|star|oplus|otimes|begin|end)\b/;

const wrapStandaloneLatexCommands = (text) => {
  if (!text || typeof text !== 'string') return '';
  const parts = text.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) return part; // inside existing math block, leave as-is

    // If the non-math part already contains unresolved complex LaTeX, do NOT blindly wrap single operators!
    if (/[\\^_{}]/.test(part) && /\\(?:lim|frac|dfrac|sqrt|sum|int|prod|begin)\b/.test(part)) {
      return part;
    }

    return part
      .replace(/[\u2115]/g, '$\\mathbb{N}$')
      .replace(/[\u211D]/g, '$\\mathbb{R}$')
      .replace(/[\u2124]/g, '$\\mathbb{Z}$')
      .replace(/[\u211A]/g, '$\\mathbb{Q}$')
      .replace(/[\u2102]/g, '$\\mathbb{C}$')
      .replace(/(?<![$\w\\])(\\boxed\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})+)\})(?![$\w\\])/g, (_, m, inner) => {
        const cleanInner = inner.trim();
        const isPureText = !cleanInner.includes('\\') && !/[=<>+\-*\/^_]/.test(cleanInner) && /[a-zA-ZÀ-ÿ]{2,}\s+[a-zA-ZÀ-ÿ]/.test(cleanInner);
        const formattedInner = isPureText && !cleanInner.includes('\\text{')
          ? `\\text{${cleanInner}}`
          : cleanInner;
        return `$\\boxed{${formattedInner}}$`;
      })
      .replace(/(?<![$\w\\])(\\(?:mathbb|mathbf|mathcal|mathrm)\{[a-zA-Z0-9]+\})(?![$\w\\])/g, (_, m) => `$${m}$`)
      .replace(/(?<![$\w\\])(\\mathbb[a-zA-Z0-9])(?![$\w\\])/g, (_, m) => `$${m}$`)
      .replace(/(?<![$\w\\])(\\(?:sqrt|vec|overrightarrow)\{[^{}]+\})(?![$\w\\])/g, (_, m) => `$${m}$`)
      .replace(/(?<![$\w\\])(\\(?:notin|in|subset|subseteq|cap|cup|emptyset|implies|iff|to|rightarrow|leftarrow|leq|geq|neq|approx|pm|mp|times|cdot))\b(?![$\w\\])/g, (_, m) => `$${m}$`);
  }).join('');
};

function autoWrapLatex(text) {
  if (!text) return '';
  if (text.includes('$')) return text;

  // Don't auto-wrap if it's a markdown bullet point or contains markdown bold/italic
  if (/^\s*[\*\-+]\s+/.test(text) || text.includes('**') || /(?<!\*)\*[^*]+\*/.test(text)) {
    return text;
  }

  // Any text containing Arabic characters is a textual sentence/instruction, NEVER wrap the whole string in $...$
  if (/[\u0600-\u06FF]/.test(text)) {
    return text;
  }

  // Check if string starts with an item label like "a.", "1.", "b)", "1)", "(a)", "**1.**", etc.
  const prefixMatch = text.match(/^(\s*(?:\*\*[a-zA-Z0-9]+[.)]\*\*|\([a-zA-Z0-9]+\)|[a-zA-Z0-9]+[.)])\s*)(.*)$/);
  let prefix = '';
  let candidate = text;
  if (prefixMatch) {
    prefix = prefixMatch[1];
    candidate = prefixMatch[2];
  }

  // Check if candidate looks like a normal language sentence
  if (candidate.includes(' ')) {
    // Strip mathematical punctuation: brackets, parens, commas, plus, minus, slashes, braces, backslashes
    const cleanWords = candidate.replace(/[{}\[\]\(\),;=+\-*\/\\]/g, ' ').split(/\s+/).filter(Boolean);
    const mathCommands = new Set(['sin', 'cos', 'tan', 'lim', 'log', 'ln', 'exp', 'max', 'min', 'det', 'dim', 'ker', 'mod', 'frac', 'sqrt', 'infty', 'to', 'pi', 'dx', 'dy', 'dt', 'df']);
    for (const word of cleanWords) {
      if (/^[a-zA-ZÀ-ÿ]{3,}$/.test(word) && !mathCommands.has(word.toLowerCase())) {
        return text; // It contains normal text words
      }
    }
  }

  const mathWords = /\b(?:sqrt|pi|theta|infty|sin|cos|tan|ln|log|exp|lim)\b/i;
  const hasDivision = /\b\d+\s*\/\s*\d+\b/.test(candidate) ||
    /\b[a-zA-Z0-9_]\s*\/\s*[a-zA-Z0-9(]/.test(candidate) ||
    /\)\s*\/\s*[\d(a-zA-Z]/.test(candidate) ||
    /[\d(a-zA-Z]\s*\/\s*\(/.test(candidate);

  if (/[\\^_{}]/.test(candidate) ||
    LATEX_COMMAND_RE.test(candidate) ||
    mathWords.test(candidate) ||
    candidate.includes('*') ||
    hasDivision ||
    /^[\[\]].*[\[\]]$/.test(candidate.trim())) {
    if (prefix) {
      return `${prefix}$${candidate}$`;
    }
    return `$${text}$`;
  }

  return text;
}

function tokenizeMath(text) {
  const tokens = [];
  let i = 0;
  let buf = '';

  while (i < text.length) {
    if (text[i] === '$' && text[i + 1] === '$') {
      if (buf) { tokens.push({ type: 'text', content: buf }); buf = ''; }
      const start = i + 2;
      const end = text.indexOf('$$', start);
      if (end === -1) { buf += text.slice(i); i = text.length; }
      else { tokens.push({ type: 'block', content: text.slice(start, end) }); i = end + 2; }
      continue;
    }
    if (text[i] === '\\' && text[i + 1] === '$') { buf += '$'; i += 2; continue; }
    if (text[i] === '$') {
      let j = i + 1; let found = false;
      while (j < text.length) { if (text[j] === '\\') { j += 2; continue; } if (text[j] === '$') { found = true; break; } j++; }
      if (!found || j === i + 1) {
        // Fallback resilience: If unclosed $ is followed by LaTeX commands or math environments,
        // treat remainder of expression as inline math rather than dumping raw code to screen!
        const remainder = text.slice(i + 1);
        if (!found && remainder.trim().length > 0 && (LATEX_COMMAND_RE.test(remainder) || /\\begin\{/.test(remainder))) {
          if (buf) { tokens.push({ type: 'text', content: buf }); buf = ''; }
          tokens.push({ type: 'inline', content: remainder });
          i = text.length;
          break;
        }
        buf += '$'; i++;
      }
      else {
        if (buf) { tokens.push({ type: 'text', content: buf }); buf = ''; }
        const mathContent = text.slice(i + 1, j);
        if (/\\begin\{(?:cases|aligned|matrix|pmatrix|vmatrix|array|gather|split|bmatrix|Bmatrix)\}/.test(mathContent)) {
          tokens.push({ type: 'block', content: mathContent });
        } else {
          tokens.push({ type: 'inline', content: mathContent });
        }
        i = j + 1;
      }
      continue;
    }
    buf += text[i]; i++;
  }
  if (buf) tokens.push({ type: 'text', content: buf });
  return tokens;
}

const repairMathExpression = (latex) => {
  if (!latex) return '';

  let repaired = latex;

  // 1. Repair missing backslashes for Greek letters and standard functions
  repaired = repaired
    .replace(/(?<![a-zA-Z\\])pi\b/g, '\\pi')
    .replace(/(?<![a-zA-Z\\])theta\b/g, '\\theta')
    .replace(/(?<![a-zA-Z\\])infty\b/g, '\\infty')
    .replace(/(?<![a-zA-Z\\])sin\b/g, '\\sin')
    .replace(/(?<![a-zA-Z\\])cos\b/g, '\\cos')
    .replace(/(?<![a-zA-Z\\])tan\b/g, '\\tan')
    .replace(/(?<![a-zA-Z\\])ln\b/g, '\\ln')
    .replace(/(?<![a-zA-Z\\])log\b/g, '\\log')
    .replace(/(?<![a-zA-Z\\])exp\b/g, '\\exp')
    .replace(/(?<![a-zA-Z\\])lim\b/g, '\\lim');

  // 2. Convert sqrt(xxx) to \sqrt{xxx}
  repaired = repaired.replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}');

  // Convert parenthesized powers ^(xxx) to ^{xxx}
  repaired = repaired.replace(/\^\(([^)]+)\)/g, '^{$1}');

  // 3. Convert multiplication asterisk * to \cdot ONLY when used as binary multiplication
  // Never convert superscript asterisks (e.g. \mathbb{R}^*, \mathbb{N}^*, x^*, ^{*})
  repaired = repaired.replace(/(\\mathbb\{[A-Z]\})\*/g, '$1^*');
  repaired = repaired.replace(/(?<!\^|\^\{)\*/g, '\\cdot');

  // 4. Convert division slashes to textbook fractions (\frac)
  // Case A: number/var / (expr) -> \frac{number/var}{expr}
  repaired = repaired.replace(/(?<![a-zA-Z0-9\\_])([a-zA-Z0-9\\_]+)\s*\/\s*\(([^)]+)\)/g, '\\frac{$1}{$2}');

  // Case B: (expr) / (expr) -> \frac{expr}{expr}
  repaired = repaired.replace(/\(([^)]+)\)\s*\/\s*\(([^)]+)\)/g, '\\frac{$1}{$2}');

  // Case C: (expr) / number/var -> \frac{expr}{number/var}
  repaired = repaired.replace(/\(([^)]+)\)\s*\/\s*([a-zA-Z0-9\\_]+)(?![a-zA-Z0-9\\_])/g, '\\frac{$1}{$2}');

  // Case D: number/var / number/var -> \frac{number/var}{number/var}
  repaired = repaired.replace(/(?<![a-zA-Z0-9\\_])([a-zA-Z0-9\\_]+)\s*\/\s*([a-zA-Z0-9\\_]+)(?![a-zA-Z0-9\\_])/g, '\\frac{$1}{$2}');

  // 4b. Enhance fractions containing square roots to \dfrac for optimal textbook vertical clearance
  repaired = repaired.replace(/\\frac(?=\s*\{(?:[^{}]|\{[^{}]*\})*\\sqrt)/g, '\\dfrac');
  repaired = repaired.replace(/\\frac(\s*\{(?:[^{}]|\{[^{}]*\})*\})(\s*\{(?:[^{}]|\{[^{}]*\})*\\sqrt)/g, '\\dfrac$1$2');

  // 5. Convert multi-letter vectors to \overrightarrow for standard textbook styling
  repaired = repaired
    .replace(/\\vec\{([a-zA-Z0-9]{2,})\}/g, '\\overrightarrow{$1}')
    .replace(/(?<![a-zA-Z\\])vec\{([a-zA-Z0-9]{2,})\}/g, '\\overrightarrow{$1}');

  // 6. Unwrap invalid \text{...} inside math if it wraps LaTeX commands
  repaired = repaired.replace(/\\text\{((?:[^{}]|\{[^{}]*\})*\\(?:exists|forall|in|notin|subset|supset|implies|iff|land|lor|neg|ne|neq|le|leq|ge|geq|to|cdot|times|frac|dfrac|sqrt|int|sum|prod|lim|alpha|beta|gamma|delta|pi|theta|infty|mathbb|mathbf|mathcal)\b(?:[^{}]|\{[^{}]*\})*)\}/g, '$1');

  // 6b. Repair broken otin -> \notin (e.g. \sqrt{2}otin\mathbb{R} -> \sqrt{2}\notin\mathbb{R})
  repaired = repaired.replace(/(?<![a-zA-Z\\])otin(?=[\\\{\sA-Z0-9\(\[]|$)/g, '\\notin ');

  // 6c. Repair missing spaces after quantifiers & set relations
  repaired = repaired
    .replace(/\\exists([a-zA-Z0-9])/g, (_, l) => `\\exists ${l}`)
    .replace(/\\exists!([a-zA-Z0-9])/g, (_, l) => `\\exists! ${l}`)
    .replace(/\\forall([a-zA-Z0-9])/g, (_, l) => `\\forall ${l}`)
    .replace(/\\in([A-Z])(?![a-zA-Z])/g, (_, l) => `\\in ${l}`)
    .replace(/\\notin([A-Z])(?![a-zA-Z])/g, (_, l) => `\\notin ${l}`);

  // 6d. Ensure PURE words with spaces inside \boxed{} are wrapped in \text{} for crisp KaTeX rendering
  repaired = repaired.replace(/\\boxed\{((?:[^{}]|\{[^{}]*\})+)\}/g, (match, inner) => {
    const cleanInner = inner.trim();
    const isPureText = !cleanInner.includes('\\') && !/[=<>+\-*\/^_]/.test(cleanInner) && /[a-zA-ZÀ-ÿ]{2,}\s+[a-zA-ZÀ-ÿ]/.test(cleanInner);
    if (isPureText && !cleanInner.includes('\\text{')) {
      return `\\boxed{\\text{${cleanInner}}}`;
    }
    return match;
  });

  return repaired;
};

const renderInlineKatex = (latex) => {
  try {
    const repaired = repairMathExpression(latex);
    return `<span class="katex-inline">${katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: false })}</span>`;
  }
  catch { return `<span style="font-style:italic;opacity:0.75">${esc(latex)}</span>`; }
};

const renderBlockKatex = (latex) => {
  try {
    const repaired = repairMathExpression(latex);
    return katex.renderToString(repaired, { ...KATEX_OPTIONS, displayMode: true });
  }
  catch { return `<span style="font-style:italic;opacity:0.75;display:block">${esc(latex)}</span>`; }
};

const renderTextWithBold = (text) => {
  let html = esc(text);
  html = html.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([\s\S]+?)\*/g, '<em>$1</em>');
  return html;
};

const repairCorruptedLatex = (text) => {
  if (!text) return text;
  let s = text;

  // 1. Repair broken \neq (e.g. \n eq, newline + eq, or plain eq 0 in conditions)
  s = s
    .replace(/\\n\s*eq\b/g, '\\neq')
    .replace(/(?<=[x-z0-9\s])\beq\s*([0-9a-zA-Z])/g, '\\neq $1')
    .replace(/(?<![a-zA-Z\\])neq\b/g, '\\neq');

  // 2. Repair other stripped backslashes
  s = s
    .replace(/(?<![a-zA-Z\\])ight\b/g, '\\right')
    .replace(/(?<!\\)right\b/g, '\\right')
    .replace(/(?<!\\)left\b/g, '\\left')
    .replace(/(?<![a-zA-Z\\])frac\{/g, '\\frac{')
    .replace(/(?<![a-zA-Z\\])dfrac\{/g, '\\dfrac{')
    .replace(/(?<![a-zA-Z\\])rac\{/g, '\\frac{')
    .replace(/(?<![a-zA-Z\\])otin(?=[\\\{\sA-Z0-9\(\[]|$)/g, '\\notin ')
    .replace(/\\exists([a-zA-Z0-9])/g, (_, l) => `\\exists ${l}`)
    .replace(/\\exists!([a-zA-Z0-9])/g, (_, l) => `\\exists! ${l}`)
    .replace(/\\forall([a-zA-Z0-9])/g, (_, l) => `\\forall ${l}`)
    .replace(/\\in([A-Z])(?![a-zA-Z])/g, (_, l) => `\\in ${l}`)
    .replace(/\\notin([A-Z])(?![a-zA-Z])/g, (_, l) => `\\notin ${l}`);

  // 2b. Unwrap invalid \text{...} inside \boxed{}
  s = s.replace(/\\boxed\{\\text\{((?:[^{}]|\{[^{}]*\})*\\(?:exists|forall|in|notin|subset|supset|implies|iff|land|lor|neg|ne|neq|le|leq|ge|geq|to|cdot|times|frac|dfrac|sqrt|int|sum|prod|lim|alpha|beta|gamma|delta|pi|theta|infty|mathbb|mathbf|mathcal)\b(?:[^{}]|\{[^{}]*\})*)\}\}/g, '\\boxed{$1}');

  // 2c. Wrap standalone bare \boxed{...} with $ if not already in math
  s = s.replace(/(?<![$a-zA-Z0-9_\\])(\\boxed\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})+)\})(?![$a-zA-Z0-9_\\])/g, '$$$1$$');

  // 3. Robust math environment wrapper preserving trailing conditions & balanced $
  s = normalizeMathEnvironments(s, { cleanCline: false });

  // 4. Repair intervals that were split across math tags or newlines (e.g. ]-\infty;$\n\n$$1[$$ -> ]-\infty; 1[$)
  s = s.replace(/([\]\[\(][^$\n]*[;,])\s*\${1,2}\s*\n+\s*\${1,2}\s*([^$\n]*?[\]\[\)])\${1,2}/g, '$1 $2$');
  s = s.replace(/([\]\[\(][^$\n]*)\s*\${1,2}\s*\n+\s*\${1,2}\s*([;,][^$\n]*?[\]\[\)])\${1,2}/g, '$1$2$');

  return s;
};

const renderLineContent = (text) => {
  const repaired = repairCorruptedLatex(text);
  const autoWrapped = autoWrapLatex(repaired);
  const prepared = wrapStandaloneLatexCommands(autoWrapped);
  const tokens = tokenizeMath(prepared);

  // Count ** markers across all text tokens so bold spans like **$(I_1)$ :** work seamlessly across math
  let totalBoldMarkers = 0;
  for (const t of tokens) {
    if (t.type === 'text' && t.content.includes('**')) {
      const m = t.content.match(/\*\*/g);
      if (m) totalBoldMarkers += m.length;
    }
  }
  const usableBoldMarkers = totalBoldMarkers - (totalBoldMarkers % 2);
  let seenBoldMarkers = 0;
  let inBold = false;

  const renderTextSeg = (seg) => {
    if (!seg) return '';
    let h = esc(seg);
    h = h.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
    return inBold ? `<strong>${h}</strong>` : h;
  };

  let html = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'block') {
      html += renderBlockKatex(tok.content);
    } else if (tok.type === 'inline') {
      const rendered = renderInlineKatex(tok.content);
      let chunk = rendered;
      // If immediately followed by punctuation (e.g. '.', ',', ';', ':', '?', '!'), glue them together
      if (i + 1 < tokens.length && tokens[i + 1].type === 'text') {
        const nextContent = tokens[i + 1].content;
        const punctMatch = nextContent.match(/^([.,;:?!]+)(.*)$/s);
        if (punctMatch) {
          const punct = punctMatch[1];
          tokens[i + 1].content = punctMatch[2];
          chunk = `<span class="math-punct-wrapper" style="white-space:nowrap;display:inline-block">${rendered}${esc(punct)}</span>`;
        }
      }
      html += inBold ? `<strong>${chunk}</strong>` : chunk;
    } else {
      const rawText = tok.content || '';
      if (!rawText.includes('**')) {
        html += renderTextSeg(rawText);
      } else {
        const parts = rawText.split('**');
        for (let p = 0; p < parts.length; p++) {
          if (parts[p]) html += renderTextSeg(parts[p]);
          if (p < parts.length - 1) {
            if (seenBoldMarkers < usableBoldMarkers) {
              inBold = !inBold;
            }
            seenBoldMarkers++;
          }
        }
      }
    }
  }
  return html;
};

const renderLine = (line) => {
  const cleaned = line.replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (!cleaned) return '';

  // Bare LaTeX block: Line starts with \ and does not contain $
  if (cleaned.startsWith('\\') && !cleaned.includes('$')) {
    return renderBlockKatex(repairCorruptedLatex(cleaned));
  }

  // Markdown Headings: ###### ##### #### ### ## #
  if (/^######\s+/.test(cleaned)) {
    const text = cleaned.replace(/^######\s+/, '');
    return `<div style="font-weight:800;font-size:0.85rem;color:#334155;text-transform:uppercase;letter-spacing:0.05em;margin:0.5rem 0 0.25rem">${renderLineContent(text)}</div>`;
  }
  if (/^#####\s+/.test(cleaned)) {
    const text = cleaned.replace(/^#####\s+/, '');
    return `<div style="font-weight:800;font-size:0.88rem;color:#005086;margin:0.6rem 0 0.3rem">${renderLineContent(text)}</div>`;
  }
  if (/^####\s+/.test(cleaned)) {
    const text = cleaned.replace(/^####\s+/, '');
    return `<div style="font-weight:800;font-size:0.92rem;color:#005086;border-bottom:1px dashed rgba(0,80,134,0.15);padding-bottom:0.2rem;margin:0.75rem 0 0.35rem">${renderLineContent(text)}</div>`;
  }
  if (/^###\s+/.test(cleaned)) {
    const text = cleaned.replace(/^###\s+/, '');
    return `<div style="font-weight:800;font-size:0.98rem;color:#005086;border-bottom:1px solid rgba(0,80,134,0.15);padding-bottom:0.25rem;margin:0.85rem 0 0.4rem">${renderLineContent(text)}</div>`;
  }
  if (/^##\s+/.test(cleaned)) {
    const text = cleaned.replace(/^##\s+/, '');
    return `<div style="font-weight:900;font-size:1.08rem;color:#005086;border-bottom:1.5px solid rgba(0,80,134,0.2);padding-bottom:0.3rem;margin:1rem 0 0.5rem">${renderLineContent(text)}</div>`;
  }
  if (/^#\s+/.test(cleaned)) {
    const text = cleaned.replace(/^#\s+/, '');
    return `<div style="font-weight:900;font-size:1.25rem;color:#005086;border-bottom:2px solid rgba(0,80,134,0.3);padding-bottom:0.4rem;margin:1.1rem 0 0.6rem">${renderLineContent(text)}</div>`;
  }

  // Horizontal Rule / Separator: ---, ***, ___
  if (/^(?:---|\*\*\*|___)\s*$/.test(cleaned)) {
    return `<hr style="border:none;border-top:1px solid #cbd5e1;margin:0.85rem 0;" />`;
  }

  // Response Block
  if (cleaned.toLowerCase().startsWith('**réponse') || cleaned.toLowerCase().startsWith('réponse') ||
    cleaned.toLowerCase().startsWith('**reponse') || cleaned.toLowerCase().startsWith('reponse')) {
    const contentText = cleaned.replace(/^(\*\*)?r[eé]ponse\s*:?\s*/i, '').replace(/\*\*$/, '');
    return `<span style="display:block;line-height:1.75"><strong>Réponse :</strong> ${renderLineContent(contentText)}</span>`;
  }

  // Attention Block
  if (cleaned.toLowerCase().startsWith('**attention') || cleaned.toLowerCase().startsWith('attention')) {
    const contentText = cleaned.replace(/^(\*\*)?attention\s*:?\s*/i, '').replace(/\*\*$/, '');
    return `<span style="display:block;line-height:1.75"><strong>Attention :</strong> ${renderLineContent(contentText)}</span>`;
  }

  // Step Block
  const stepRegex = /^(\*\*)?(Étape|Step|الخطوة)\s*(\d+)\s*(?:—|-|:)?\s*(.*)$/i;
  const stepMatch = cleaned.match(stepRegex);
  if (stepMatch) {
    const stepLabel = stepMatch[2];
    const stepNum = stepMatch[3];
    const stepText = stepMatch[4].replace(/\*\*$/, '');
    const formattedLabel = stepLabel.toLowerCase().includes('خطوة') ? `الخطوة ${stepNum}` : `${stepLabel} ${stepNum}`;
    return `<span style="display:block;line-height:1.75;margin-top:0.5rem"><strong>${formattedLabel} :</strong> ${stepText ? renderLineContent(stepText) : ''}</span>`;
  }

  // Markdown unordered list: - item or • item
  if (/^[-•]\s+/.test(cleaned) || (/^\*\s+/.test(cleaned) && !cleaned.startsWith('**'))) {
    const text = cleaned.replace(/^[-•*]\s+/, '');
    if (_rtlMode) {
      return `<div class="exercise-item-row" style="display:flex;align-items:flex-start;flex-direction:row;gap:0.42rem;margin:0.24rem 0;line-height:1.65;text-align:right">
        <span style="color:#005086;font-weight:700;flex-shrink:0;margin-top:0.04em;opacity:0.85">•</span>
        <span style="flex:1;direction:rtl;text-align:right">${renderLineContent(text)}</span>
      </div>`;
    }
    return `<div class="exercise-item-row" style="display:flex;align-items:flex-start;gap:0.48rem;margin:0.24rem 0;line-height:1.65">
      <span style="color:#005086;font-weight:700;flex-shrink:0;margin-top:0.04em;opacity:0.85">•</span>
      <span style="flex:1">${renderLineContent(text)}</span>
    </div>`;
  }

  // Markdown numbered list: 1. or 1)
  const numberedMatch = cleaned.match(/^(\d+)[.)]/);
  if (numberedMatch && /^\d+[.)\s]/.test(cleaned)) {
    const num = numberedMatch[1];
    const text = cleaned.replace(/^\d+[.)\s]+/, '');
    if (_rtlMode) {
      return `<div class="exercise-item-row" style="display:flex;align-items:flex-start;flex-direction:row;gap:0.42rem;margin:0.24rem 0;line-height:1.65;text-align:right">
        <span style="color:#005086;font-weight:700;flex-shrink:0;min-width:1.35em;text-align:center">${num}.</span>
        <span style="flex:1;direction:rtl;text-align:right">${renderLineContent(text)}</span>
      </div>`;
    }
    return `<div class="exercise-item-row" style="display:flex;align-items:flex-start;gap:0.45rem;margin:0.24rem 0;line-height:1.65">
      <span style="color:#005086;font-weight:700;flex-shrink:0;min-width:1.35em">${num}.</span>
      <span style="flex:1">${renderLineContent(text)}</span>
    </div>`;
  }

  if (_rtlMode) {
    return `<span class="exercise-text-line" style="display:block;margin-bottom:0.18rem;line-height:1.68;direction:rtl;text-align:right">${renderLineContent(cleaned)}</span>`;
  }
  return `<span class="exercise-text-line" style="display:block;margin-bottom:0.18rem;line-height:1.68">${renderLineContent(cleaned)}</span>`;
};

const extractTablesAndText = (text) => {
  if (!text) return [];
  const lines = text.split('\n');
  const segments = [];
  let currentTextLines = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    // Check if it's the start of a table
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length) {
      const nextLine = lines[i + 1].trim();
      if (nextLine.startsWith('|') && nextLine.endsWith('|') && /^[|\-:\s]+$/.test(nextLine)) {
        // First push any accumulated text segment
        if (currentTextLines.length > 0) {
          segments.push({ type: 'text', content: currentTextLines.join('\n') });
          currentTextLines = [];
        }

        // Accumulate all consecutive table rows
        const headerRow = line;
        const separatorRow = nextLine;
        const dataRows = [];
        i += 2;
        while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
          dataRows.push(lines[i].trim());
          i++;
        }

        segments.push({
          type: 'table',
          headerRow,
          separatorRow,
          dataRows
        });
        continue;
      }
    }

    currentTextLines.push(lines[i]);
    i++;
  }

  if (currentTextLines.length > 0) {
    segments.push({ type: 'text', content: currentTextLines.join('\n') });
  }

  return segments;
};

const renderTableSegmentHTML = (segment) => {
  const parseRowCells = (rowText) => {
    const cells = rowText.split('|').map(c => c.trim());
    if (cells[0] === '') cells.shift();
    if (cells[cells.length - 1] === '') cells.pop();
    return cells;
  };

  const headerCells = parseRowCells(segment.headerRow);
  const sepCells = parseRowCells(segment.separatorRow);

  const alignments = sepCells.map(cell => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });

  const headerHtml = `
    <tr style="background: #f1f5f9; border-bottom: 1.5px solid #cbd5e1;">
      ${headerCells.map((cell, idx) => `
        <th style="padding: 5px 8px; border: 1px solid #cbd5e1; font-weight: 800; color: #005086; text-align: ${alignments[idx] || 'center'}; font-size: 0.8rem; line-height: 1.3;">
          ${renderLineContent(cell)}
        </th>
      `).join('')}
    </tr>`;

  const rowsHtml = segment.dataRows.map((row, rIdx) => {
    const cells = parseRowCells(row);
    const isAlt = rIdx % 2 === 1 ? 'background-color: #f8fafc;' : 'background-color: #ffffff;';
    return `
      <tr style="${isAlt}">
        ${cells.map((cell, idx) => `
          <td style="padding: 4px 8px; border: 1px solid #cbd5e1; text-align: ${alignments[idx] || 'center'}; color: #334155; font-size: 0.8rem; line-height: 1.3;">
            ${renderLineContent(cell)}
          </td>
        `).join('')}
      </tr>`;
  }).join('');

  return `
    <div class="markdown-table-wrapper" style="display: flex; justify-content: center; margin: 0.6rem 0; width: 100%; max-width: 100%; overflow: hidden; break-inside: avoid; page-break-inside: avoid;">
      <table class="markdown-table" style="border-collapse: collapse; width: 100%; max-width: 100%; border: 1px solid #cbd5e1; font-size: 0.8rem; background: #ffffff; border-radius: 6px; overflow: hidden; table-layout: auto;">
        <thead>
          ${headerHtml}
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>`;
};

const renderMath = (text) => {
  if (text === null || text === undefined) return '';

  // Step 1: Repair corrupted LaTeX environments and commands FIRST before line splitting or \n processing
  let rawText = repairCorruptedLatex(String(text));

  // Regex to safely convert literal \n to real newline while protecting rare LaTeX commands that start with \n (\neq, \notin, \nabla)
  const SAFE_NEWLINE_RE = /\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi;

  // Split by math blocks to safely replace literal \n
  const parts = rawText.split(/(\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
  const processedParts = parts.map((part, idx) => {
    if (idx % 2 === 1) {
      // Inside math block: only replace literal \n if NOT a LaTeX \n-command like \neq
      return part.replace(SAFE_NEWLINE_RE, '\n');
    } else {
      // Outside math block: replace all literal \n with real newlines
      return part.replace(SAFE_NEWLINE_RE, '\n');
    }
  });
  rawText = processedParts.join('');

  rawText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = rawText.split('\n');
  const mergedLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // Match prefix like "1.", "a)", "B.", "**1.**", "**a)**" on its own line
    if (/^(\*\*)?([a-zA-Z]|\d+)[.)](\*\*)?$/.test(line) && i + 1 < lines.length) {
      let nextNonEmptyIdx = i + 1;
      while (nextNonEmptyIdx < lines.length && lines[nextNonEmptyIdx].trim() === '') {
        nextNonEmptyIdx++;
      }
      if (nextNonEmptyIdx < lines.length) {
        mergedLines.push(line + ' ' + lines[nextNonEmptyIdx].trim());
        i = nextNonEmptyIdx;
        continue;
      }
    }
    mergedLines.push(lines[i]);
  }
  rawText = mergedLines.join('\n');

  const raw = rawText;
  if (!raw.trim()) return '';

  const segments = extractTablesAndText(raw);

  if (segments.length === 1 && segments[0].type === 'text') {
    return renderMathInternal(segments[0].content);
  }

  return segments.map(seg => {
    if (seg.type === 'table') {
      return renderTableSegmentHTML(seg);
    }
    return renderMathInternal(seg.content);
  }).join('');
};

const generateSignTableHtml = (altText) => {
  const alt = (altText || '').toLowerCase();

  if (alt.includes('ax+b') || alt.includes('ax + b') || (alt.includes('signe') && (alt.includes('1er degré') || alt.includes('1er degre')))) {
    return `<div style="margin:0.85rem 0;padding:0.95rem;border-radius:12px;border:1px solid #cbd5e1;background:#ffffff;box-shadow:0 4px 16px rgba(0,0,0,0.04)">
      <div style="font-weight:800;font-size:0.88rem;color:#1e3a8a;margin-bottom:0.65rem;display:flex;align-items:center;gap:0.4rem">📊 Tableaux de signe de f(x) = ax + b (a &ne; 0)</div>
      <div style="display:flex;gap:0.85rem;flex-wrap:wrap">
        <div style="flex:1;min-width:220px">
          <div style="font-size:0.78rem;font-weight:700;color:#059669;margin-bottom:0.3rem">Premier cas : a &gt; 0</div>
          <table class="sheet-table" style="width:100%;border-collapse:collapse;text-align:center;font-size:0.84rem">
            <thead>
              <tr style="background:rgba(124,58,237,0.07)">
                <th>${renderMath('$x$')}</th>
                <th>${renderMath('$-\\infty$')}</th>
                <th></th>
                <th>${renderMath('$-\\frac{b}{a}$')}</th>
                <th></th>
                <th>${renderMath('$+\\infty$')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:800;background:#f8fafc">${renderMath('$ax+b$')}</td>
                <td></td>
                <td style="color:#ef4444;font-weight:900;font-size:1.05rem">&minus;</td>
                <td><span style="background:linear-gradient(135deg, #fef3c7, #fde68a);color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-weight:900;font-size:0.82rem;display:inline-block">0</span></td>
                <td style="color:#10b981;font-weight:900;font-size:1.05rem">+</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style="flex:1;min-width:220px">
          <div style="font-size:0.78rem;font-weight:700;color:#d97706;margin-bottom:0.3rem">Deuxième cas : a &lt; 0</div>
          <table class="sheet-table" style="width:100%;border-collapse:collapse;text-align:center;font-size:0.84rem">
            <thead>
              <tr style="background:rgba(124,58,237,0.07)">
                <th>${renderMath('$x$')}</th>
                <th>${renderMath('$-\\infty$')}</th>
                <th></th>
                <th>${renderMath('$-\\frac{b}{a}$')}</th>
                <th></th>
                <th>${renderMath('$+\\infty$')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:800;background:#f8fafc">${renderMath('$ax+b$')}</td>
                <td></td>
                <td style="color:#10b981;font-weight:900;font-size:1.05rem">+</td>
                <td><span style="background:linear-gradient(135deg, #fef3c7, #fde68a);color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-weight:900;font-size:0.82rem;display:inline-block">0</span></td>
                <td style="color:#ef4444;font-weight:900;font-size:1.05rem">&minus;</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  if (alt.includes('ax^2') || alt.includes('ax2') || alt.includes('delta') || alt.includes('trinôme') || alt.includes('trinome') || alt.includes('2nd degré') || alt.includes('2ème degré')) {
    return `<div style="margin:0.85rem 0;padding:0.95rem;border-radius:12px;border:1px solid #cbd5e1;background:#ffffff;box-shadow:0 4px 16px rgba(0,0,0,0.04)">
      <div style="font-weight:800;font-size:0.88rem;color:#059669;margin-bottom:0.65rem;display:flex;align-items:center;gap:0.4rem">📊 Tableaux de signe du trinôme f(x) = ax&sup2; + bx + c (a &ne; 0)</div>
      <div style="display:flex;flex-direction:column;gap:0.75rem">
        <div>
          <div style="font-size:0.78rem;font-weight:700;color:#7c3aed;margin-bottom:0.25rem">${renderMath('1er cas : $\\Delta > 0$ ($x_1 < x_2$ deux racines distinctes)')}</div>
          <table class="sheet-table" style="width:100%;border-collapse:collapse;text-align:center;font-size:0.84rem">
            <thead>
              <tr style="background:rgba(124,58,237,0.07)">
                <th>${renderMath('$x$')}</th>
                <th>${renderMath('$-\\infty$')}</th>
                <th></th>
                <th>${renderMath('$x_1$')}</th>
                <th></th>
                <th>${renderMath('$x_2$')}</th>
                <th></th>
                <th>${renderMath('$+\\infty$')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:800;background:#f8fafc">${renderMath('$ax^2+bx+c$')}</td>
                <td></td>
                <td style="font-weight:700">Signe de ${renderMath('$a$')}</td>
                <td><span style="background:linear-gradient(135deg, #fef3c7, #fde68a);color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-weight:900;font-size:0.82rem;display:inline-block">0</span></td>
                <td style="color:#7c3aed;font-weight:800">Signe de ${renderMath('$-a$')}</td>
                <td><span style="background:linear-gradient(135deg, #fef3c7, #fde68a);color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-weight:900;font-size:0.82rem;display:inline-block">0</span></td>
                <td style="font-weight:700">Signe de ${renderMath('$a$')}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <div style="font-size:0.78rem;font-weight:700;color:#059669;margin-bottom:0.25rem">${renderMath('2ème cas : $\\Delta = 0$ ($x_0 = -\\frac{b}{2a}$ racine double)')}</div>
          <table class="sheet-table" style="width:100%;border-collapse:collapse;text-align:center;font-size:0.84rem">
            <thead>
              <tr style="background:rgba(16,185,129,0.07)">
                <th>${renderMath('$x$')}</th>
                <th>${renderMath('$-\\infty$')}</th>
                <th></th>
                <th>${renderMath('$x_0$')}</th>
                <th></th>
                <th>${renderMath('$+\\infty$')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:800;background:#f8fafc">${renderMath('$ax^2+bx+c$')}</td>
                <td></td>
                <td style="font-weight:700">Signe de ${renderMath('$a$')}</td>
                <td><span style="background:linear-gradient(135deg, #fef3c7, #fde68a);color:#92400e;border:1px solid #fcd34d;padding:1px 6px;border-radius:4px;font-weight:900;font-size:0.82rem;display:inline-block">0</span></td>
                <td style="font-weight:700">Signe de ${renderMath('$a$')}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <div style="font-size:0.78rem;font-weight:700;color:#d97706;margin-bottom:0.25rem">${renderMath('3ème cas : $\\Delta < 0$ (aucune racine réelle)')}</div>
          <table class="sheet-table" style="width:100%;border-collapse:collapse;text-align:center;font-size:0.84rem">
            <thead>
              <tr style="background:rgba(245,158,11,0.07)">
                <th>${renderMath('$x$')}</th>
                <th>${renderMath('$-\\infty$')}</th>
                <th></th>
                <th>${renderMath('$+\\infty$')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight:800;background:#f8fafc">${renderMath('$ax^2+bx+c$')}</td>
                <td></td>
                <td style="font-weight:700">Signe de ${renderMath('$a$')} sur ${renderMath('$\\mathbb{R}$')} tout entier</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>`;
  }

  return `<div style="text-align:center;margin:0.5rem 0;font-style:italic;color:#64748b">${renderMath(altText)}</div>`;
};

const renderMathInternal = (text) => {
  if (text === null || text === undefined) return '';
  const repaired = text;
  if (!repaired.trim()) return '';

  // Image shorthand
  if (repaired.trim().startsWith('img:')) {
    const url = repaired.trim().slice(4).trim();
    return `<div style="text-align:center;margin:0.5rem 0"><img src="${url}" alt="" style="max-width:100%;max-height:200px;border-radius:8px;object-fit:contain" /></div>`;
  }

  // SVG shorthand (for physics/chemistry curves, graphs, and schemas)
  if (repaired.trim().startsWith('svg:')) {
    const svgCode = repaired.trim().slice(4).trim();
    return `<div style="display:flex;justify-content:center;align-items:center;margin:0.5rem 0;width:100%;overflow-x:auto;">${svgCode}</div>`;
  }

  // Normalize line endings & escaped \n → real newlines (outside math blocks only)
  let normalised = repaired.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  normalised = normalised.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g)
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // inside math — leave as-is
      let p = part.replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi, '\n');

      // Force line break after period followed by space and uppercase letter/backslash/math delimiter
      // NOTE: exclude when preceded by a digit (numbered list item like "1. Calculer") or single letter (like "A. Calculer")
      p = p.replace(/(?<!\d|^|\n|\b\d\.[a-zA-Z]|\bex|\betc|\bvs|\b[a-zA-Z])\.\s+([A-ZÀ-ÖØ-ß]|\\|\$)/g, '.\n$1');

      // Force line break before Step / Response / Attention blocks
      if (idx > 0) p = p.replace(/^\s*(\*\*)?(étape|etape|step|الخطوة)\b/gi, '\n$1$2');
      p = p.replace(/(?<=[.!?$;:\-)\]}»*])\s+(\*\*)?(étape|etape|step|الخطوة)\b/gi, '\n$1$2');
      if (idx > 0) p = p.replace(/^\s*(\*\*)?(réponse|reponse|attention)\b/gi, '\n$1$2');
      p = p.replace(/(?<=[.!?$;:\-)\]}»*])\s+(\*\*)?(réponse|reponse|attention)\b/gi, '\n$1$2');
      return p;
    }).join('');

  const tokens = tokenizeMath(normalised);

  let lines = [[]];
  for (const tok of tokens) {
    if (tok.type === 'block' || tok.type === 'inline') {
      lines[lines.length - 1].push(tok);
    } else {
      const parts = tok.content.split('\n');
      for (let i = 0; i < parts.length; i++) {
        if (i > 0) {
          lines.push([]);
        }
        if (parts[i]) {
          lines[lines.length - 1].push({ type: 'text', content: parts[i] });
        }
      }
    }
  }

  let html = '';
  for (const lineTokens of lines) {
    if (lineTokens.length === 0) continue;

    if (lineTokens.length === 1 && lineTokens[0].type === 'block') {
      html += renderBlockKatex(lineTokens[0].content);
      continue;
    }

    const reconstructedLine = lineTokens.map(t => {
      if (t.type === 'inline') return `$${t.content}$`;
      if (t.type === 'block') return `$$${t.content}$$`;
      return t.content;
    }).join('');

    html += renderLine(reconstructedLine);
  }

  return html || '';
};


/* ── Parse exercise title helper ── */
const parseExerciseTitle = (title, fallbackIdx, isArabicMode = false, sectionNumber = '') => {
  if (!title) return { number: sectionNumber || String(fallbackIdx + 1), label: '' };
  let clean = title.trim();

  // Strip markdown bold markers
  clean = clean.replace(/\*\*/g, '').trim();

  // Handle Arabic titles: "تمرين 1" or "تمرين: 1"
  const arabicMatch = clean.match(/^تمرين[:\s]*([\d١-٩]+)?\s*[:\-–—\s]*(.*)$/);
  if (arabicMatch && (isArabicMode || arabicMatch[1])) {
    return { number: arabicMatch[1] || sectionNumber || String(fallbackIdx + 1), label: (arabicMatch[2] || '').trim() };
  }

  // Original French parsing (e.g. "Exercice 1", "Exercice (1)", "Exercice N°2 : Trigonométrie")
  const prefixMatch = clean.match(/^Exercice\s*(?:N?°|N)?\s*(?:\(?([0-9]+)\)?|([a-zA-Z])(?=\s*[:.)\-–—]|\s|$))\s*[:\-–—\s]*(.*)$/i);
  if (prefixMatch) {
    return { number: (prefixMatch[1] || prefixMatch[2] || sectionNumber || String(fallbackIdx + 1)).trim(), label: (prefixMatch[3] || '').trim() };
  }

  // Strip bare "Exercice " word if title was "Exercice Calcul de primitives"
  clean = clean.replace(/^Exercice\s+/i, '').trim();

  // Number with parentheses or standalone, e.g. "(1) : ...", "1 : ...", "1. ...", "A : ..."
  const match = clean.match(/^(?:\(([0-9]+|[a-zA-Z])\)|([0-9]+)|([a-zA-Z])(?=\s*[:.)\-–—]|\s))\s*[:.\-–—\s]+(.*)$/);
  if (match) {
    return { number: (match[1] || match[2] || match[3]).trim(), label: match[4].trim() };
  }

  // If clean does not have leading number, treat the whole clean text as label with sectionNumber fallback
  return { number: sectionNumber || String(fallbackIdx + 1), label: clean };
};

/* ── Render math text with inline [[FIG:N]] figure shortcode resolution + smart columns/cards ── */
const renderMathWithFigures = (text, imageMap = null, renderFigureFn = null, layoutMode = '1col') => {
  if (text === null || text === undefined) return '';
  const normLayout = normalizeSectionLayout(layoutMode);
  const renderChunk = (chunk) =>
    normLayout !== '1col' ? renderSmartLayoutHtml(chunk, normLayout, renderMath, _rtlMode) : renderMath(chunk);

  if (!imageMap || !renderFigureFn || !hasFigureToken(text)) {
    return renderChunk(text);
  }
  const part = partitionTextAndFiguresByPosition(String(text), imageMap);
  const topHtml = part.topFigs.map(f => renderFigureFn(f)).join('');
  const sideHtml = [...part.sideRightFigs, ...part.sideLeftFigs].map(f => renderFigureFn(f)).join('');
  const segments = part.cleanedText ? splitTextByFigureTokens(part.cleanedText) : [];
  const bodyHtml = segments.map((seg) => {
    if (seg.type === 'figure') {
      const resolved = resolveFigureItem(imageMap, seg);
      if (resolved) {
        return renderFigureFn(resolved);
      }
      return '';
    }
    return seg.value.trim() ? renderChunk(seg.value) : '';
  }).join('');

  if (!topHtml && !sideHtml) return bodyHtml;
  return `<div style="display:block;">${topHtml}${sideHtml}${bodyHtml}${sideHtml ? '<div style="clear:both;"></div>' : ''}</div>`;
};

/* ── Render Devoir Surveillé homework body with barème ── */
const renderHomeworkBody = (text, isArabicMode, imageMap = null, renderFigureFn = null) => {
  if (text === null || text === undefined) return '';

  let rawText = String(text);

  // Split by math blocks to safely replace literal \n outside math without corrupting LaTeX commands like \neq
  const parts = rawText.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
  const processedParts = parts.map((part, idx) => {
    if (idx % 2 === 1) {
      return part.replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi, '\n');
    } else {
      // Outside math block: replace all literal \n with real newlines safely
      return part.replace(/\\n/g, '\n');
    }
  });
  rawText = processedParts.join('');

  // Heal split intervals (e.g. ]-\infty;$\n\n$$1[$$ -> ]-\infty; 1[$)
  rawText = rawText.replace(/([\]\[\(][^$\n]*[;,])\s*\${1,2}\s*\n+\s*\${1,2}\s*([^$\n]*?[\]\[\)])\${1,2}/g, '$1 $2$');
  rawText = rawText.replace(/([\]\[\(][^$\n]*)\s*\${1,2}\s*\n+\s*\${1,2}\s*([;,][^$\n]*?[\]\[\)])\${1,2}/g, '$1$2$');
  rawText = rawText.replace(/\n{3,}/g, '\n\n');

  // Collapse colon followed by newline and math formula into a single line
  rawText = rawText.replace(/(:\s*)\n+\s*(\$\$|\$)/g, ' : $2');

  const lines = rawText.split('\n');
  const mergedLines = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^(\*\*)?([a-zA-Z]|\d+)[.)](\*\*)?$/.test(line) && i + 1 < lines.length) {
      let nextNonEmptyIdx = i + 1;
      while (nextNonEmptyIdx < lines.length && lines[nextNonEmptyIdx].trim() === '') {
        nextNonEmptyIdx++;
      }
      if (nextNonEmptyIdx < lines.length) {
        mergedLines.push(line + ' ' + lines[nextNonEmptyIdx].trim());
        i = nextNonEmptyIdx;
        continue;
      }
    }
    mergedLines.push(lines[i]);
  }

  const pointsRegex = HOMEWORK_POINTS_REGEX;
  const parenthesizedNumRegex = /^(\s*(?:\d+|[a-zA-Z])[.)]\s*)\(([\d.,]+)\)/;

  const parsedItems = [];
  mergedLines.forEach(line => {
    let cleanLine = stripCorruptHomeworkPoints(line.trim());
    if (!cleanLine) return;

    let pointsStr = '';
    const match = cleanLine.match(pointsRegex);
    if (match) {
      const valStr = match[1].replace(',', '.');
      const numVal = parseFloat(valStr);
      const ptsWord = isArabicMode ? 'ن' : (numVal > 1 ? 'pts' : 'pt');
      pointsStr = `(${match[1]} ${ptsWord})`;
      cleanLine = cleanLine.replace(pointsRegex, '').replace(/\s{2,}/g, ' ').trim();
    } else {
      const pMatch = cleanLine.match(parenthesizedNumRegex);
      if (pMatch) {
        const prefix = pMatch[1];
        const valStr = pMatch[2].replace(',', '.');
        const numVal = parseFloat(valStr);
        const ptsWord = isArabicMode ? 'ن' : (numVal > 1 ? 'pts' : 'pt');
        pointsStr = `(${pMatch[2]} ${ptsWord})`;
        cleanLine = cleanLine.replace(parenthesizedNumRegex, prefix).trim();
      }
    }

    if (!cleanLine) return;

    const standaloneFig = isStandaloneFigureLine(cleanLine);
    if (standaloneFig) {
      parsedItems.push({
        cleanLine,
        pointsStr: '',
        isSubQ: false,
        isFigure: true,
        figToken: standaloneFig,
      });
      return;
    }

    const isSubQ = isHomeworkBlockStartLine(cleanLine);
    parsedItems.push({
      cleanLine,
      pointsStr,
      isSubQ,
      isFigure: false,
    });
  });

  const blocks = [];
  let i = 0;
  while (i < parsedItems.length) {
    const item = parsedItems[i];
    if (item.isFigure) {
      blocks.push({ isFigureBlock: true, figToken: item.figToken });
      i++;
      continue;
    }
    if (item.pointsStr || item.isSubQ || blocks.length === 0) {
      const block = { headerItem: item, subItems: [] };
      i++;
      while (i < parsedItems.length && !parsedItems[i].isFigure && !parsedItems[i].pointsStr && !parsedItems[i].isSubQ) {
        block.headerItem.cleanLine += '\n' + parsedItems[i].cleanLine;
        i++;
      }
      blocks.push(block);
    } else {
      const lastBlock = blocks[blocks.length - 1];
      if (lastBlock && lastBlock.headerItem) {
        lastBlock.headerItem.cleanLine += '\n' + item.cleanLine;
      } else {
        blocks.push({ headerItem: item, subItems: [] });
      }
      i++;
    }
  }

  const rows = blocks.map(b => {
    if (b.isFigureBlock) {
      const resolved = resolveFigureItem(imageMap, b.figToken);
      if (!resolved || !renderFigureFn) return '';
      return `
        <div class="homework-row homework-media-row">
          <div class="homework-bareme-cell"></div>
          <div class="homework-content-cell homework-media-cell">${renderFigureFn(resolved)}</div>
        </div>`;
    }

    const ptsStr = b.headerItem ? b.headerItem.pointsStr : '';
    const headerHtml = b.headerItem ? `<div>${renderMathWithFigures(b.headerItem.cleanLine, imageMap, renderFigureFn)}</div>` : '';

    let subHtml = '';
    if (b.subItems.length >= 2) {
      const allShort = b.subItems.every(si => si.cleanLine.length < 50);
      const cols = allShort && b.subItems.length >= 3 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)';
      subHtml = `
        <div class="homework-subquestions-grid" style="display: grid; grid-template-columns: ${cols}; gap: 0.35rem 1.0rem; margin-top: 0.35rem;">
          ${b.subItems.map((si, idx) => {
        const cleanText = si.cleanLine.trim();
        const needsSemi = allShort && idx < b.subItems.length - 1 && !cleanText.endsWith(';') && !cleanText.endsWith(':');
        const displayText = needsSemi ? `${cleanText} ;` : cleanText;
        return `<div class="homework-subq-item" style="padding: 0.1rem 0;">${renderMathWithFigures(displayText, imageMap, renderFigureFn)}</div>`;
      }).join('')}
        </div>`;
    } else if (b.subItems.length === 1) {
      subHtml = `<div style="margin-top: 0.25rem;">${renderMathWithFigures(b.subItems[0].cleanLine, imageMap, renderFigureFn)}</div>`;
    }

    return `
      <div class="homework-row">
        <div class="homework-bareme-cell">${esc(ptsStr)}</div>
        <div class="homework-content-cell">${headerHtml}${subHtml}</div>
      </div>`;
  }).join('');

  return rows;
};

/* ── Calculate total points for Devoir Surveillé homework ── */
const calculateTotalPoints = (text, isArabicMode, fallbackHeader = '') => {
  let rawText = text ? String(text) : '';

  // Split by math blocks to safely replace literal \n outside math without corrupting LaTeX commands like \neq
  const parts = rawText.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
  const processedParts = parts.map((part, idx) => {
    const SAFE_NEWLINE_RE = /\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi;
    return part.replace(SAFE_NEWLINE_RE, '\n');
  });
  rawText = processedParts.join('');

  rawText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = rawText.split('\n');
  let total = 0;

  const pointsRegex = /\(\s*([\d.,]+)\s*(?:pts?|points?|\u0646|\u0646\u0642\u0637\u0629?|\u0646\u0642\u0637)\s*\)/i;
  const parenthesizedNumRegex = /^(\s*(?:\d+|[a-zA-Z])[.)]\s*)\(([\d.,]+)\)/;

  lines.forEach(line => {
    const cleanLine = line.trim();
    if (!cleanLine) return;

    const match = cleanLine.match(pointsRegex);
    if (match) {
      const val = parseFloat(match[1].replace(',', '.'));
      if (!isNaN(val)) total += val;
    } else {
      const pMatch = cleanLine.match(parenthesizedNumRegex);
      if (pMatch) {
        const val = parseFloat(pMatch[2].replace(',', '.'));
        if (!isNaN(val)) total += val;
      }
    }
  });

  // If no points found in questions body, check if section header or title contains the total points, e.g. "Exercice (1) (4 Pts)"
  if (total === 0 && fallbackHeader) {
    const headerMatch = String(fallbackHeader).match(pointsRegex);
    if (headerMatch) {
      const val = parseFloat(headerMatch[1].replace(',', '.'));
      if (!isNaN(val)) total = val;
    }
  }

  const totalStr = String(total).replace('.', ',');
  const ptsWord = isArabicMode ? 'ن' : (total > 1 ? 'pts' : 'pt');
  return `${totalStr} ${ptsWord}`;
};

const formatExercisePointsBadge = (points, isArabicMode) => {
  if (!points) return '';
  const raw = String(points).trim();
  const cleanNum = raw.replace(/\s*(?:pts?|points?|ن|نقطة|نقط)\s*$/i, '').trim();
  if (!cleanNum) return '';
  const numVal = parseFloat(cleanNum.replace(',', '.'));
  const unit = isArabicMode ? 'ن' : (!isNaN(numVal) && numVal <= 1 ? 'pt' : 'pts');
  return `${cleanNum} ${unit}`;
};





/* ═══════════════════════════════════════════════════════════
   GENERATE LESSON / FICHE PDF HTML
   ═══════════════════════════════════════════════════════════ */
export const generateLessonHTML = (lesson, settings = {}) => {
  const savedPdfSolutions = typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('pdf_series_solutions') : null;
  const showSolutions = settings.showSolutions !== undefined
    ? Boolean(settings.showSolutions)
    : (savedPdfSolutions !== null ? savedPdfSolutions === 'true' : true);
  const seriesStyle = settings.seriesStyle || (typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('pdf_series_style') : null) || 'modern_pro_2026';
  const isModernPro = seriesStyle === 'modern_pro_2026';
  const content = lesson?.content || lesson || {};
  const header = content?.header || {};
  const sections = Array.isArray(content?.sections) ? content.sections : (Array.isArray(lesson?.sections) ? lesson.sections : (Array.isArray(content) ? content : []));

  // Homework (Devoir Surveillé) detection
  const isHomework = Boolean(
    lesson?.docType === 'homework' ||
    content?.doc_type === 'homework' ||
    lesson?.type === 'homework' ||
    content?.type === 'homework' ||
    header?.doc_type === 'homework' ||
    lesson?.isHomework ||
    /devoir|فرض|contr[ôo]le/i.test(lesson?.title || header?.fiche_title || header?.prep_title || '')
  );

  const savedPdfCols = typeof window !== 'undefined' && window.localStorage ? localStorage.getItem('pdf_series_columns') : null;
  // Homework (Devoir Surveillé) is STRICTLY 1 column (Full Width). It must NEVER be multi-column.
  const columnsCount = isHomework
    ? 1
    : (settings.columnsCount !== undefined
      ? Number(settings.columnsCount)
      : (savedPdfCols ? Number(savedPdfCols) : (Number(lesson?.content?.columns_count || lesson?.columns_count || 2))));

  const title = header?.fiche_title || lesson?.title || 'Fiche de Cours';
  const subject = header?.subject || '';
  const globalProfName = (typeof window !== 'undefined' && window.localStorage) ? localStorage.getItem('profName') || '' : '';
  const globalProfPhone = (typeof window !== 'undefined' && window.localStorage) ? localStorage.getItem('profPhone') || '' : '';
  const globalAcademicYear = (typeof window !== 'undefined' && window.localStorage)
    ? (localStorage.getItem('profAcademicYear') || localStorage.getItem('academicYear') || '')
    : '';

  let academicYear = settings?.academicYear ||
    settings?.profAcademicYear ||
    header?.academic_year ||
    header?.academicYear ||
    content?.metadata?.academic_year ||
    content?.metadata?.academicYear ||
    lesson?.academicYear ||
    lesson?.content?.academicYear ||
    globalAcademicYear;

  if (!academicYear && typeof window !== 'undefined' && window.localStorage) {
    try {
      const cached = localStorage.getItem('branding_config') || localStorage.getItem('config_branding');
      if (cached) {
        const parsed = JSON.parse(cached);
        academicYear = parsed.profAcademicYear || parsed.academicYear || '';
      }
    } catch (_) { }
  }

  if (!academicYear) {
    const y = new Date().getFullYear();
    academicYear = `${y - 1}/${y}`;
  }

  const teacher = header?.teacher || globalProfName || '';
  const phone = header?.phone || globalProfPhone || '';
  const prepTitle = header?.prep_title || '';
  const schools = header?.schools || [];

  const isExercises = !isHomework && Boolean(
    lesson.docType === 'exercises' ||
    content?.doc_type === 'exercises' ||
    lesson?.type === 'exercises' ||
    content?.type === 'exercises' ||
    /s[ée]rie|تمر[يی]ن/i.test(lesson?.title || header?.fiche_title || '')
  );

  const columnsClass = isHomework
    ? 'exercises-one-column homework-sections-container'
    : (columnsCount === 3 ? 'exercises-three-columns' : (columnsCount === 1 ? 'exercises-one-column' : 'exercises-two-columns'));
  const isTwoColumns = !isHomework && columnsCount === 2;
  const isThreeColumns = !isHomework && columnsCount === 3;
  const isConcours = lesson.docType === 'concours' || content?.doc_type === 'concours';
  const checkArabicText = () => {
    // 1. Explicit settings or metadata language (Highest priority)
    const lang = (
      settings?.language ||
      content?.metadata?.language ||
      lesson?.language ||
      content?.language ||
      header?.language ||
      ''
    ).toLowerCase().trim();
    if (lang === 'ar' || lang.startsWith('ar-')) return true;
    if (lang === 'fr' || lang.startsWith('fr-') || lang === 'en' || lang.startsWith('en-')) return false;

    // 2. Explicit direction settings
    const explicitDir = (content?.metadata?.dir || lesson?.dir || '').toLowerCase().trim();
    if (explicitDir === 'rtl') return true;
    if (explicitDir === 'ltr') return false;

    // 3. Title markers (e.g. from translation suffixes)
    const allTitles = `${lesson?.title || ''} ${header?.fiche_title || ''}`;
    if (/\(نسخة عربية\)/i.test(allTitles)) return true;
    if (/\(version fran[çc]aise\)/i.test(allTitles) || /\(english version\)/i.test(allTitles)) return false;

    // 4. Sample the actual body content (questions, exercise text, section contents)
    // Exclude teacher name, school, or subject which might be legacy Arabic metadata
    const contentSample = (sections || [])
      .map(s => `${s?.title || ''} ${s?.content || ''} ${(s?.items || []).map(it => it?.text || '').join(' ')}`)
      .join(' ');

    const arabicLetters = (contentSample.match(/[\u0600-\u06FF]/g) || []).length;
    const latinLetters = (contentSample.match(/[a-zA-Z]/g) || []).length;

    if (arabicLetters > 0 || latinLetters > 0) {
      return arabicLetters > latinLetters;
    }

    // 5. Fallback: test title
    const titleAr = (allTitles.match(/[\u0600-\u06FF]/g) || []).length;
    const titleLat = (allTitles.match(/[a-zA-Z]/g) || []).length;
    return titleAr > titleLat;
  };
  const isArabic = checkArabicText();
  const levelKey = lesson.level || content?.level || header?.level || '';
  const levelDisplayName = getLevelDisplayName(levelKey, isArabic);
  const fallbackLevel = prepTitle ? (isArabic ? prepTitle : getLevelDisplayName(prepTitle, false)) : '';
  const levelText = levelDisplayName || fallbackLevel || '';

  // ── Retrieve WhatsApp phone number from Platform Settings ─────────────────
  let settingsPhone = '';
  let customWaMessage = '';
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const waRaw = localStorage.getItem('whatsappSettings');
      if (waRaw) {
        const waParsed = JSON.parse(waRaw);
        settingsPhone = waParsed.phoneNumber || '';
        customWaMessage = waParsed.message || '';
      }
    } catch (_) { }

    if (!settingsPhone) {
      settingsPhone = localStorage.getItem('profPhone') || '';
    }
  }

  // Fallback to lesson header or teacher phone
  const rawTargetPhone = settingsPhone || header?.phone || lesson?.phone || globalProfPhone || '';

  // Format phone number to international format for wa.me API
  let cleanWaPhone = (rawTargetPhone || '').replace(/[^\d+]/g, '');
  if (cleanWaPhone.startsWith('0') && cleanWaPhone.length === 10) {
    cleanWaPhone = '212' + cleanWaPhone.slice(1);
  } else if (!cleanWaPhone.startsWith('+') && !cleanWaPhone.startsWith('212') && cleanWaPhone.length === 9) {
    cleanWaPhone = '212' + cleanWaPhone;
  }
  cleanWaPhone = cleanWaPhone.replace(/^\+/, '');

  if (!cleanWaPhone) {
    cleanWaPhone = '212681399067'; // Default fallback
  }

  const defaultWaMessage = isArabic
    ? `السلام عليكم أستاذ، أود الحصول على حلول وتصحيح: ${title}`
    : `Bonjour Professeur, je souhaite avoir les solutions de : ${title}`;

  const finalWaMessage = customWaMessage || defaultWaMessage;
  const qrDocType = isHomework
    ? 'devoir_prime'
    : isExercises
      ? 'exercises'
      : isConcours
        ? 'national'
        : 'course';
  const qrData = resolveDocumentQrPayload({
    docType: qrDocType,
    lesson,
    header,
    title,
    level: levelText,
    phone: rawTargetPhone || cleanWaPhone,
    customMessage: finalWaMessage
  });
  const qrImageUrl = qrData
    ? generateStyledQrSvgDataUrl(qrData, { allowFrame: false })
    : '';
  const qrLinkTitle = qrData.startsWith('https://wa.me')
    ? (isArabic ? 'فتح واتساب' : 'Ouvrir WhatsApp')
    : (isArabic ? 'فتح الحل التفاعلي على L\'CONQ' : 'Ouvrir la solution interactive L\'CONQ');
  const docTypeFilename = isHomework
    ? (isArabic ? 'فرض محروس' : 'Devoir Surveille')
    : isExercises
      ? (isArabic ? 'سلسلة تمارين' : 'Serie d exercices')
      : isConcours
        ? (isArabic ? 'مباراة' : 'Concours')
        : (isArabic ? 'درس' : 'Cours');

  const pdfDocumentTitleSubject = buildPdfDocumentTitle({
    level: levelKey,
    docType: isHomework || isConcours ? `${docTypeFilename} (${isArabic ? 'الموضوع' : 'Sujet'})` : docTypeFilename,
    title,
    isArabic,
    fallbackLevel: isArabic ? 'مستوى' : 'Niveau',
    fallbackTitle: 'Fiche',
  });
  const pdfDocumentTitleCorrige = buildPdfDocumentTitle({
    level: levelKey,
    docType: isHomework || isConcours ? `${docTypeFilename} (${isArabic ? 'التصحيح' : 'Corrigé'})` : `${docTypeFilename} (${isArabic ? 'مع الحلول' : 'Corrigé'})`,
    title,
    isArabic,
    fallbackLevel: isArabic ? 'مستوى' : 'Niveau',
    fallbackTitle: 'Fiche',
  });
  const pdfDocumentTitle = showSolutions ? pdfDocumentTitleCorrige : pdfDocumentTitleSubject;
  const dir = isArabic ? 'rtl' : 'ltr';
  const savedFontSetting = (typeof window !== 'undefined' && window.localStorage) ? (localStorage.getItem('pdf_font_family') || '') : '';
  const savedSizeSetting = (typeof window !== 'undefined' && window.localStorage) ? (localStorage.getItem('pdf_font_size') || '') : '';
  const savedMarginSetting = (typeof window !== 'undefined' && window.localStorage) ? (localStorage.getItem('pdf_page_margins') || 'standard') : 'standard';
  const savedForceColors = (typeof window !== 'undefined' && window.localStorage) ? (localStorage.getItem('pdf_force_print_colors') !== 'false') : true;
  const lessonPageMarginCSS = savedMarginSetting === 'compact' ? '4mm 5.5mm 4mm 5.5mm' : savedMarginSetting === 'wide' ? '12mm 14mm 10mm 14mm' : '6mm 8mm 6mm 8mm';
  const resolvedLessonFontPt = parseFloat(savedSizeSetting) || parseFloat((typeof window !== 'undefined' && window.localStorage) ? (localStorage.getItem('pdf_font_size_pt') || '10') : '10') || 10;
  const handwrittenSet = new Set(['Caveat', 'Patrick Hand', 'Kalam', 'Marck Script', 'Dancing Script', 'Indie Flower', 'Architects Daughter']);
  const frenchBodyFont = handwrittenSet.has(savedFontSetting)
    ? `'${savedFontSetting}', 'Plus Jakarta Sans', cursive, serif`
    : savedFontSetting === 'Times New Roman'
      ? "'Times New Roman', Times, serif"
      : savedFontSetting === 'Inter'
        ? "'Inter', sans-serif"
        : "'Computer Modern Serif', 'STIX Two Text', 'Times New Roman', serif";
  const arabicFontFamily = "'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', 'Noto Naskh Arabic', Arial, sans-serif";
  const bodyFont = isArabic ? arabicFontFamily : frenchBodyFont;

  // Set module-level RTL flag for renderLine
  _rtlMode = isArabic;

  const formatTeacherName = (name) => {
    if (!name) return '';
    return name.replace(/^prof[:.\s]*/i, '').replace(/^pr[:.\s]*/i, '').replace(/^أستاذ[:.\s]*/i, '').trim();
  };

  const renderItemHtml = (item, secImageMap = null) => {
    if (!item) return '';
    if (item.type === 'highlight_box') {
      return `<div class="highlight-box">${renderMathWithFigures(item.text, secImageMap, renderItemHtml)}</div>`;
    } else if (item.type === 'notation_grid') {
      let colsHtml = '';
      item.notation_columns?.forEach((col) => {
        let blocksHtml = '';
        col.math_blocks?.forEach((block) => {
          blocksHtml += `<div style="display:block;margin:0.2rem 0">${renderMath(block)}</div>`;
        });
        colsHtml += `<div class="notation-column">
          <strong style="font-size:0.85rem;color:#005086">${esc(col.title)}</strong>
          ${blocksHtml}
        </div>`;
      });
      return `<div class="notation-grid">${colsHtml}</div>`;
    } else if (item.type === 'table') {
      let headersHtml = '';
      item.table_data?.headers?.forEach(h => { headersHtml += `<th>${renderMath(h)}</th>`; });
      let rowsHtml = '';
      item.table_data?.rows?.forEach(row => {
        let cellsHtml = '';
        row.forEach(cell => { cellsHtml += `<td>${renderMath(cell)}</td>`; });
        rowsHtml += `<tr>${cellsHtml}</tr>`;
      });
      return `<div style="overflow-x:auto;width:100%;margin:0.4rem 0">
        <table class="sheet-table">
          <thead><tr>${headersHtml}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
    } else if (item.type === 'image') {
      const pos = normalizeFigurePosition(item.position);
      const isSide = pos === 'side_right' || pos === 'side_left';
      const align = item.align || 'center';
      const widthPct = isSide ? resolveSideFigureWidthPct(item.width_pct) : (item.width_pct || 80);
      const textAlign = align;
      const rawUrl = (item.url || '').trim();
      const altText = item.alt || item.description || '';
      const altLower = altText.toLowerCase();
      const urlLower = rawUrl.toLowerCase();

      const isInvalidUrl = !rawUrl || rawUrl.length < 5 || rawUrl.includes('placeholder') || rawUrl.includes('example.com') || rawUrl === 'none' || rawUrl === 'url' || rawUrl === 'image';
      const isSignTable = altLower.includes('tableau de signe') || altLower.includes('sign_table') || urlLower.includes('sign_table');

      if (isSignTable) {
        return generateSignTableHtml(altText || rawUrl);
      } else if (isInvalidUrl) {
        return `<div style="text-align:${textAlign};margin:0.75rem 0">
          <div style="display:inline-block;padding:0.75rem 1rem;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 3px 12px rgba(0,0,0,0.04);max-width:${widthPct}%;">
            <div style="font-size:1.5rem;margin-bottom:0.25rem">📈</div>
            <div style="font-size:0.82rem;font-weight:700;color:#334155;">${altText ? renderMath(altText) : (isArabic ? 'شكل هندسي / منحنى دالة' : 'Figure / Courbe représentative')}</div>
          </div>
        </div>`;
      } else {
        const isRedundantAlt = !altText || /^(figure(\s*g[ée]om[ée]trique)?|figure|image|photo|dessin|شكل(\s*هندسي)?)$/i.test(String(altText).trim());
        if (isSide) {
          const floatDir = pos === 'side_left' ? 'left' : 'right';
          const floatMargin = pos === 'side_left' ? '0.15rem 1rem 0.6rem 0' : '0.15rem 0 0.6rem 1rem';
          return `<div class="${isModernPro ? 'modern-figure-wrapper ' : ''}lesson-fig-side-${floatDir}" style="float:${floatDir};width:${widthPct}%;max-width:100%;margin:${floatMargin};text-align:center;">
            <div style="padding:4px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.03);">
              <img src="${esc(rawUrl)}" alt="${esc(altText)}"
                style="width:100%;max-width:100%;border-radius:6px;object-fit:contain;display:block;"
              />
              ${(!isRedundantAlt) ? `<div style="font-size:0.75rem;font-weight:600;color:#64748b;margin-top:0.25rem;text-align:center">${renderMath(altText)}</div>` : ''}
            </div>
          </div>`;
        }
        if (isModernPro) {
          return `<div class="modern-figure-wrapper" style="text-align:${textAlign};margin:0.35rem 0;">
            <div style="display:inline-block;padding:4px;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.03);width:${widthPct}%;max-width:100%;">
              <img src="${esc(rawUrl)}" alt="${esc(altText)}"
                style="width:100%;max-width:100%;height:auto;border-radius:6px;object-fit:contain;display:block;"
              />
              ${(!isRedundantAlt) ? `<div style="font-size:0.75rem;font-weight:600;color:#64748b;margin-top:0.25rem;text-align:center">${renderMath(altText)}</div>` : ''}
            </div>
          </div>`;
        } else {
          return `<div style="text-align:${textAlign};margin:0.75rem 0">
            <div style="display:inline-block;padding:0.6rem;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 4px 15px rgba(0,0,0,0.05);width:${widthPct}%;max-width:100%;">
              <img src="${esc(rawUrl)}" alt="${esc(altText)}"
                style="width:100%;max-width:100%;height:auto;border-radius:8px;object-fit:contain;display:block;"
              />
              ${altText ? `<div style="font-size:0.8rem;font-weight:700;color:#475569;margin-top:0.4rem;text-align:center">${renderMath(altText)}</div>` : ''}
            </div>
          </div>`;
        }
      }
    } else if (item.type === 'grid_items' || Array.isArray(item.grid_items)) {
      const gList = item.grid_items || item.items || [];
      let tableRows = '';
      for (let i = 0; i < gList.length; i += 2) {
        const item1 = gList[i];
        const item2 = gList[i + 1];
        const text1 = typeof item1 === 'string' ? item1 : (item1?.text || '');
        const text2 = item2 ? (typeof item2 === 'string' ? item2 : (item2?.text || '')) : '';
        tableRows += `
          <tr>
            <td style="width:50%; padding: 6px 10px; vertical-align: top; border: none;">
              <div style="display:flex; align-items:flex-start; gap:0.4rem;">
                <span style="color:#6366f1; font-weight:800;">•</span>
                <div style="flex:1;">${renderMath(text1)}</div>
              </div>
            </td>
            <td style="width:50%; padding: 6px 10px; vertical-align: top; border: none;">
              ${text2 ? `
              <div style="display:flex; align-items:flex-start; gap:0.4rem;">
                <span style="color:#6366f1; font-weight:800;">•</span>
                <div style="flex:1;">${renderMath(text2)}</div>
              </div>` : ''}
            </td>
          </tr>
        `;
      }
      return `<table style="width:100%; border-collapse:collapse; margin: 8px 0; border: none;"><tbody>${tableRows}</tbody></table>`;
    } else {
      // bullet or text
      let itemText = item.text || '';
      const startsWithNumber = /^(\d+[\.\)]|[a-zA-Z][\.\)])\s*/.test(itemText.trim());
      const bulletDot = (item.type === 'bullet' && !startsWithNumber)
        ? `<span class="bullet-dot" style="${isArabic ? 'margin-left:0.4rem;margin-right:0' : ''}">•</span>`
        : '';
      const bulletStyle = isArabic
        ? 'flex-direction:row;text-align:right;'
        : '';
      return `<div class="bullet-item" style="${bulletStyle}">${bulletDot}<span style="flex:1;font-family:${isArabic ? arabicFontFamily : 'inherit'}">${renderMathWithFigures(itemText, secImageMap, renderItemHtml)}</span></div>`;
    }
  };

  /* ── Build sections HTML ── */
  let sectionsHtml = '';
  let prevSectionHeader = null;

  let processedSections = [...(sections || [])];
  if (isExercises && isModernPro) {
    processedSections.sort((a, b) => {
      const getNum = (s, fallback) => {
        if (s.section_number !== undefined && s.section_number !== null && String(s.section_number).trim() !== '') {
          const p = parseInt(s.section_number, 10);
          if (!isNaN(p)) return p;
        }
        const parsedTitle = parseExerciseTitle(s.title, fallback, isArabic);
        const pTitle = parseInt(parsedTitle.number, 10);
        if (!isNaN(pTitle)) return pTitle;
        return fallback + 1;
      };
      return getNum(a, 0) - getNum(b, 0);
    });
  }

  processedSections.forEach((sec, idx) => {
    const isTheory = sec.type !== 'exercise';
    const secImageEntries = getSectionImageEntries(sec);
    const secImageMap = getSectionImageMap(sec);
    const secReferencedFigs = getReferencedFigIds(sec);
    const secFigIdByItemIdx = new Map(secImageEntries.map(e => [e.itemIdx, e.figId.toLowerCase()]));
    const isItemReferencedByCode = (itemIdx) => {
      const fid = secFigIdByItemIdx.get(itemIdx);
      return Boolean(fid && secReferencedFigs.has(fid));
    };

    // Section header row — shown only for theory/lesson docs or genuine part headers (skip redundant "Exercice 1" above blue exercise box)
    const rawSecHeaderTrim = String(sec.section_header || '').trim();
    const isRedundantPdfExHeader = !isTheory && Boolean(
      rawSecHeaderTrim && (
        /^(?:exercice|application|activit[ée]|تمرين|تطبيق|نشاط)\s*(?:n[°º]?\s*)?(?:[IVXLCDM]+|\d+)?\s*$/i.test(rawSecHeaderTrim) ||
        rawSecHeaderTrim.toLowerCase() === String(sec.title || '').trim().toLowerCase()
      )
    );
    if (!isExercises && rawSecHeaderTrim && !isRedundantPdfExHeader && sec.section_header !== prevSectionHeader) {
      sectionsHtml += `
        <div style="text-align: center; margin: 0.7rem 0 0.35rem; page-break-after: avoid;">
          <h2 style="font-size: 1.05rem; font-weight: 800; font-style: italic; color: #0f172a; margin: 0; font-family: ${isArabic ? arabicFontFamily : 'inherit'}">
            ${renderLineContent(sec.section_header || '')}
          </h2>
        </div>`;
      prevSectionHeader = sec.section_header;
    }

    if (isTheory) {
      // Theory/content subsection (skip auto-rendering images already placed inline via [[FIG:N]])
      const secLayout = normalizeSectionLayout(sec);
      const { showContent: showTheoryContent, showItems: showTheoryItems } = resolveSectionContentVsItems(sec);
      const unplacedItems = (sec.items || []).filter((item, itIdx) => !(item?.type === 'image' && isItemReferencedByCode(itIdx)));
      const richUnplacedItems = unplacedItems.filter(it => it && (it.type === 'image' || it.type === 'table' || it.type === 'grid_items' || it.type === 'notation_grid' || it.table_data || it.table));
      const itemsToRender = showTheoryItems ? unplacedItems : richUnplacedItems;
      const hasImageItem = itemsToRender.some(item => item.type === 'image');
      let itemsHtml = '';

      const renderItemsSequenceHtml = (list) => {
        if (!Array.isArray(list) || list.length === 0) return '';
        if (secLayout === '1col') {
          return list.map((item) => renderItemHtml(item, secImageMap)).join('');
        }
        let out = '';
        let plainTextBuf = [];
        const flushPlain = () => {
          if (plainTextBuf.length === 0) return;
          out += renderSmartLayoutHtml(plainTextBuf.join('\n'), secLayout, renderMath, isArabic);
          plainTextBuf = [];
        };
        list.forEach((item) => {
          if (!item) return;
          const isPlain = typeof item === 'string' || (!['image', 'table', 'grid_items', 'notation_grid', 'highlight_box'].includes(item.type) && !item.table_data && !item.table);
          if (isPlain) {
            const t = typeof item === 'string' ? item : (item.text || item.content || '');
            if (t.trim()) plainTextBuf.push(t.trim());
          } else {
            flushPlain();
            out += renderItemHtml(item, secImageMap);
          }
        });
        flushPlain();
        return out;
      };

      const contentHtml = (showTheoryContent && sec.content)
        ? renderMathWithFigures(sec.content, secImageMap, renderItemHtml, secLayout)
        : '';

      if (hasImageItem) {
        const imageItem = itemsToRender.find(item => item.type === 'image');
        const nonImageItems = itemsToRender.filter(item => item.type !== 'image');
        const widthPct = imageItem.width_pct || 80;
        const align = imageItem.align || 'center';

        if ((nonImageItems.length === 0 && !contentHtml) || align === 'center' || widthPct >= 70) {
          // Full-width / Centered Figure Block
          itemsHtml = contentHtml + renderItemsSequenceHtml(itemsToRender);
        } else {
          // Side-by-Side layout for small side images (widthPct < 70)
          const nonImageHtml = contentHtml + renderItemsSequenceHtml(nonImageItems);

          const rawUrl = (imageItem.url || '').trim();
          const altText = imageItem.alt || imageItem.description || '';
          const altLower = altText.toLowerCase();
          const urlLower = rawUrl.toLowerCase();

          const isInvalidUrl = !rawUrl || rawUrl.length < 5 || rawUrl.includes('placeholder') || rawUrl.includes('example.com') || rawUrl === 'none' || rawUrl === 'url' || rawUrl === 'image';
          const isSignTable = altLower.includes('tableau de signe') || altLower.includes('sign_table') || urlLower.includes('sign_table');

          let imgHtml = '';
          if (isSignTable) {
            imgHtml = generateSignTableHtml(altText || rawUrl);
          } else if (isInvalidUrl) {
            imgHtml = `
              <div class="side-image-wrapper" style="min-width:220px; max-width:400px; flex-shrink:0; text-align:center;">
                <div style="padding:0.75rem 1rem;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 3px 12px rgba(0,0,0,0.04);">
                  <div style="font-size:1.5rem;margin-bottom:0.2rem">📈</div>
                  <div style="font-size:0.8rem;font-weight:700;color:#334155">${altText ? renderMath(altText) : (isArabic ? 'شكل هندسي / منحنى دالة' : 'Figure / Courbe')}</div>
                </div>
              </div>`;
          } else {
            imgHtml = `
              <div class="side-image-wrapper" style="width:${widthPct}%; max-width:100%; flex-shrink:0; text-align:center;">
                <div style="padding:0.6rem;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 4px 15px rgba(0,0,0,0.05)">
                  <img src="${esc(imageItem.url)}" alt="${esc(altText)}"
                    style="width:100%; max-width:100%; height:auto; display:block; border-radius:8px; object-fit:contain;"
                  />
                  ${altText ? `<div style="font-size:0.8rem; font-weight:700; color:#475569; margin-top:0.35rem">${renderMath(altText)}</div>` : ''}
                </div>
              </div>`;
          }

          const flexDir = isArabic ? 'row-reverse' : 'row';
          itemsHtml = `
            <div class="side-by-side-container" style="display:flex; flex-direction:${flexDir}; gap:1.2rem; align-items:center; width:100%; justify-content:space-between;">
              <div style="flex:1; display:flex; flex-direction:column; gap:0.25rem;">
                ${nonImageHtml}
              </div>
              ${imgHtml}
            </div>`;
        }
      } else {
        itemsHtml = contentHtml + renderItemsSequenceHtml(itemsToRender);
      }
      if (!itemsHtml && sec.content) {
        itemsHtml = renderMathWithFigures(sec.content, secImageMap, renderItemHtml, secLayout);
      }

      const type = sec.type || 'content';
      let cleanTitleText = (sec.title || '').trim();
      const titleLower = cleanTitleText.toLowerCase();
      const isDefinition = type === 'definition' || titleLower.includes('définition') || titleLower.includes('definition') || titleLower.includes('تعريف');
      const isProperty = type === 'property' || titleLower.includes('propriété') || titleLower.includes('propriete') || titleLower.includes('خاصية');
      const isTheorem = type === 'theorem' || titleLower.includes('théorème') || titleLower.includes('theoreme') || titleLower.includes('مبرهنة');
      const isCorollary = type === 'corollary' || titleLower.includes('corollaire') || titleLower.includes('نتيجة');
      const isExample = type === 'example' || titleLower.includes('exemple') || titleLower.includes('مثال');
      const isRemark = type === 'remark' || titleLower.includes('remarque') || titleLower.includes('ملاحظة');
      const isActivity = type === 'activity' || titleLower.includes('activité') || titleLower.includes('activite') || titleLower.includes('تطبيق');
      const isTechnique = type === 'technique' || titleLower.includes('technique');

      let prefix = '';
      const isBoxed = isDefinition || isProperty || isTheorem || isCorollary;
      let borderAccentColor = '#0284c7';

      const stripSectionKeyword = (text, keywordRegex) => {
        if (!text) return '';
        let cleaned = text.replace(/^[*\s_#.\-0-9📌🔍💡✨⚖️🎯🚀🛠️]+/gu, '').trim();
        cleaned = cleaned.replace(keywordRegex, '').trim();
        cleaned = cleaned.replace(/^[*_:\-\s]+|[*_:\-\s]+$/g, '').trim();
        return cleaned;
      };

      if (isDefinition) {
        prefix = `<span class="doc-badge-pill badge-def">${isArabic ? '📌 تعريف :' : '📌 Définition :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(D[ée]finitions?|definition|تعريف)\s*[:\-]*\s*/i);
        borderAccentColor = '#7c3aed';
      } else if (isProperty) {
        prefix = `<span class="doc-badge-pill badge-prop">${isArabic ? '✨ خاصية :' : '✨ Propriété :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Propri[ée]t[ée]s?|propriete|خاصية)\s*[:\-]*\s*/i);
        borderAccentColor = '#0284c7';
      } else if (isTheorem) {
        prefix = `<span class="doc-badge-pill badge-thm">${isArabic ? '⚖️ مبرهنة :' : '⚖️ Théorème :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Th[ée]or[èe]mes?|theoreme|مبرهنة)\s*[:\-]*\s*/i);
        borderAccentColor = '#10b981';
      } else if (isCorollary) {
        prefix = `<span class="doc-badge-pill badge-cor">${isArabic ? '🎯 نتيجة :' : '🎯 Corollaire :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Corollaires?|نتيجة)\s*[:\-]*\s*/i);
        borderAccentColor = '#f59e0b';
      } else if (isExample) {
        prefix = `<span class="doc-badge-pill badge-ex">${isArabic ? '💡 مثال :' : '💡 Exemple :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Exemples?|مثال)\s*[:\-]*\s*/i);
      } else if (isRemark) {
        prefix = `<span class="doc-badge-pill badge-rem">${isArabic ? '🔍 ملاحظة :' : '🔍 Remarque :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Remarques?|ملاحظة)\s*[:\-]*\s*/i);
      } else if (isActivity) {
        prefix = `<span class="doc-badge-pill badge-act">${isArabic ? '🚀 نشاط :' : '🚀 Activité :'}</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Activit[ée]s?|activite|نشاط|تطبيق)\s*[:\-]*\s*/i);
      } else if (isTechnique) {
        prefix = `<span class="doc-badge-pill badge-tech">🛠️ Technique :</span>`;
        cleanTitleText = stripSectionKeyword(cleanTitleText, /^(Techniques?)\s*[:\-]*\s*/i);
      }

      let cardStyles = `margin-bottom: 0.45rem; padding: 0.15rem 0; display: flex; flex-direction: column; gap: 0.2rem; break-inside: auto; page-break-inside: auto;`;
      let headerStyles = `font-size: 0.95rem; font-weight: 800; margin-bottom: 0.25rem; display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; break-after: avoid; page-break-after: avoid;`;

      if (isArabic) {
        cardStyles += ` font-family: ${arabicFontFamily}; direction: rtl; text-align: right;`;
      }

      if (isBoxed) {
        sectionsHtml += `
          <div class="theory-section-wrapper" style="${cardStyles}">
            <div style="${headerStyles}">${prefix}${cleanTitleText ? ' ' + renderLineContent(cleanTitleText) : ''}</div>
            ${sec.accent_text ? `<div style="color:#0f766e;font-weight:700;font-style:italic;margin-bottom:0.2rem">${renderMath((sec.accent_text || '').replace(/\\n/g, '\n'))}</div>` : ''}
            <div class="theory-box-content" style="border: 1px solid #cbd5e1; border-left: 4px solid ${borderAccentColor}; border-radius: 8px; background: #ffffff; box-shadow: 0 2px 10px rgba(0,0,0,0.03); padding: 0.55rem 0.8rem; margin-top: 0.1rem; break-inside: auto; page-break-inside: auto;">
              ${itemsHtml}
            </div>
          </div>`;
      } else {
        // Examples, Remarks, Activities, Technique: NO frame, just content flows below the title
        sectionsHtml += `
          <div class="theory-section-wrapper" style="${cardStyles}">
            <div style="${headerStyles}">${prefix}${cleanTitleText ? ' ' + renderLineContent(cleanTitleText) : ''}</div>
            ${sec.accent_text ? `<div style="color:#009688;font-weight:700;font-style:italic;margin-bottom:0.1rem">${renderMath((sec.accent_text || '').replace(/\\n/g, '\n'))}</div>` : ''}
            ${itemsHtml}
          </div>`;
      }

    } else {
      // Exercise section
      const { number: exeNumber, label: exeLabel } = parseExerciseTitle(sec.title, idx, isArabic, sec.section_number);
      const isHomeworkSec = isHomework;

      // Render any attached images or tables in exercise items (skip images already placed via [[FIG:N]] shortcode)
      let exerciseBeforeHtml = '';
      let exerciseSideHtml = '';
      let exerciseAfterHtml = '';
      if (Array.isArray(sec.items)) {
        sec.items.forEach((it, itIdx) => {
          if (it.type === 'image' && isItemReferencedByCode(itIdx)) return;
          if (it.type === 'image' || it.type === 'table') {
            const normPos = it.type === 'image' ? normalizeFigurePosition(it.position) : '';
            if (normPos === 'top' || it.position === 'before') {
              exerciseBeforeHtml += renderItemHtml(it, secImageMap);
            } else if (normPos === 'side_right' || normPos === 'side_left') {
              exerciseSideHtml += renderItemHtml(it, secImageMap);
            } else {
              exerciseAfterHtml += renderItemHtml(it, secImageMap);
            }
          }
        });
      }

      if (isHomeworkSec) {
        const hwFullText = buildUnifiedSectionText(sec);
        const totalPointsFallback = `${sec.points ? `(${sec.points} pts) ` : ''}${sec.title || ''} ${sec.section_header || ''}`.trim();
        sectionsHtml += `
          <div class="homework-table" ${isArabic ? `style="font-family:${arabicFontFamily}"` : ''}>
            <div class="homework-header-row">
              <div class="homework-bareme-header">${calculateTotalPoints(hwFullText, isArabic, totalPointsFallback)}</div>
              <div class="homework-content-header">
                ${isArabic ? 'تمرين' : 'Exercice'} ${esc(exeNumber)}${exeLabel ? ` : ${renderLineContent(exeLabel)}` : ''}
              </div>
            </div>
            ${exerciseBeforeHtml ? `
            <div class="homework-row homework-media-row">
              <div class="homework-bareme-cell"></div>
              <div class="homework-content-cell homework-media-cell">${exerciseBeforeHtml}</div>
            </div>` : ''}
            ${renderHomeworkBody(hwFullText, isArabic, secImageMap, renderItemHtml)}
            ${(exerciseSideHtml || exerciseAfterHtml) ? `
            <div class="homework-row homework-media-row">
              <div class="homework-bareme-cell"></div>
              <div class="homework-content-cell homework-media-cell">${exerciseSideHtml}${exerciseAfterHtml}</div>
            </div>` : ''}
            ${sec.solution ? `
            <div class="homework-row homework-solution-row" style="background: rgba(16,185,129,0.01);">
              <div class="homework-bareme-cell" style="background: rgba(16,185,129,0.03); color: #059669; border-top: 1px solid rgba(16,185,129,0.15)">📖</div>
              <div class="homework-content-cell" style="border-top: 1px solid rgba(16,185,129,0.15)">
                <div class="solution-block" style="margin-top: 0; padding: 0.5rem 0;">
                  <h4 class="solution-title" ${isArabic ? `style="flex-direction:row;font-family:${arabicFontFamily}"` : ''}>📖 ${isArabic ? 'الحل المفصل' : 'Démonstration rédigée'}</h4>
                  <div class="solution-content" ${isArabic ? `style="text-align:right;direction:rtl;font-family:${arabicFontFamily}"` : ''}>${renderMathWithFigures(sec.solution, secImageMap, renderItemHtml)}</div>
                </div>
              </div>
            </div>` : ''}
          </div>`;
      } else {
        const customBg = sec.bgColor || sec.bg_color || '';
        const customFontSize = sec.fontSize || sec.font_size || '';
        const customLineHeight = sec.lineHeight || sec.line_height || '';
        let customBodyStyle = '';
        if (customBg && customBg !== 'transparent' && customBg !== '#ffffff') {
          customBodyStyle += `background:${customBg};padding:0.35rem 0.55rem;border-radius:6px;border:1px solid rgba(0,80,134,0.15);`;
        }
        if (customFontSize) {
          customBodyStyle += `font-size:${customFontSize} !important;`;
        }
        if (customLineHeight) {
          customBodyStyle += `line-height:${customLineHeight} !important;`;
        }

        const { showContent: showExContent, showItems: showExItems } = resolveSectionContentVsItems(sec);
        const contentPart = showExContent && sec.content && showExItems
          ? partitionTextAndFiguresByPosition(sec.content, secImageMap)
          : null;
        const liftedTopHtml = contentPart ? contentPart.topFigs.map(f => renderItemHtml({ ...f, type: 'image' }, secImageMap)).join('') : '';
        const liftedSideHtml = contentPart ? [...contentPart.sideRightFigs, ...contentPart.sideLeftFigs].map(f => renderItemHtml({ ...f, type: 'image' }, secImageMap)).join('') : '';
        const combinedSideHtml = exerciseSideHtml + liftedSideHtml;

        let exBodyContentHtml = '';
        if (liftedTopHtml) exBodyContentHtml += liftedTopHtml;
        if (combinedSideHtml) exBodyContentHtml += combinedSideHtml;
        if (showExContent && sec.content) {
          exBodyContentHtml += renderMathWithFigures(contentPart ? contentPart.cleanedText : sec.content, secImageMap, renderItemHtml, normalizeSectionLayout(sec));
        }
        if (showExItems && Array.isArray(sec.items)) {
          const exPlainItems = sec.items.filter(it => it && it.type !== 'image' && it.type !== 'table' && it.type !== 'grid_items' && it.type !== 'notation_grid');
          const exSecLayout = normalizeSectionLayout(sec);
          if (exSecLayout !== '1col' && exPlainItems.length >= 2) {
            const joinedExText = exPlainItems.map(it => (typeof it === 'string' ? it : (it.text || it.content || ''))).filter(Boolean).join('\n');
            exBodyContentHtml += renderSmartLayoutHtml(joinedExText, exSecLayout, renderMath, isArabic);
          } else {
            exBodyContentHtml += exPlainItems
              .map(it => renderItemHtml(typeof it === 'string' ? { type: 'text', text: it } : it, secImageMap))
              .join('');
          }
        }
        if (combinedSideHtml) exBodyContentHtml += '<div style="clear:both;"></div>';

        const hasSolution = Boolean(sec.solution);
        if (isModernPro) {
          sectionsHtml += `
          <div class="exercise-wrapper modern-exercise-wrapper ${hasSolution ? 'exercise-has-solution' : 'exercise-no-solution'}" ${isArabic ? `style="font-family:${arabicFontFamily}"` : ''}>
            <div class="exercise-banner modern-exercise-banner" ${isArabic ? 'style="flex-direction:row"' : ''}>
              <div class="exercise-pill modern-exercise-pill" ${isArabic ? 'style="flex-direction:row"' : ''}>
                <span class="modern-pill-text">${isArabic ? 'تمرين' : 'Exercice'}</span>
                <span class="exercise-num modern-exercise-num">${esc(exeNumber)}</span>
              </div>
              ${sec.points ? `<span class="modern-exercise-points">${esc(formatExercisePointsBadge(sec.points, isArabic))}</span>` : ''}
              ${exeLabel ? `<span class="exercise-label modern-exercise-title" ${isArabic ? `style="font-family:${arabicFontFamily}"` : ''}>${esc(exeLabel)}</span>` : ''}
            </div>
            <div class="exercise-body modern-exercise-body" style="${customBodyStyle} ${isArabic ? 'text-align:right;direction:rtl' : ''}">
              ${exerciseBeforeHtml}
              ${exBodyContentHtml}
              ${exerciseAfterHtml}
            </div>
            ${sec.solution ? `
            <div class="solution-block modern-solution-block">
              <h4 class="solution-title" ${isArabic ? `style="flex-direction:row;font-family:${arabicFontFamily}"` : ''}><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:-1px;margin-${isArabic ? 'left' : 'right'}:5px"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>${isArabic ? 'الحل المفصل' : 'Démonstration rédigée'}</h4>
              <div class="solution-content" ${isArabic ? `style="text-align:right;direction:rtl;font-family:${arabicFontFamily}"` : ''}>${renderMathWithFigures(sec.solution, secImageMap, renderItemHtml)}</div>
            </div>` : ''}
          </div>`;
        } else {
          sectionsHtml += `
          <div class="exercise-wrapper ${hasSolution ? 'exercise-has-solution' : 'exercise-no-solution'}" ${isArabic ? `style="font-family:${arabicFontFamily}"` : ''}>
            <div class="exercise-banner" ${isArabic ? 'style="flex-direction:row"' : ''}>
              <div class="exercise-pill" ${isArabic ? 'style="flex-direction:row"' : ''}>
                <span>${isArabic ? 'تمرين' : 'Exercice N°'}</span>
                <span class="exercise-num">${esc(exeNumber)}</span>
              </div>
              ${exeLabel ? `<span class="exercise-label" ${isArabic ? `style="font-family:${arabicFontFamily}"` : ''}>${esc(exeLabel)}</span>` : ''}
            </div>
            <div class="exercise-body" style="${customBodyStyle} ${isArabic ? 'text-align:right;direction:rtl' : ''}">
              ${exerciseBeforeHtml}
              ${exBodyContentHtml}
              ${exerciseAfterHtml}
            </div>
            ${sec.solution ? `
            <div class="solution-block">
              <h4 class="solution-title" ${isArabic ? `style="flex-direction:row;font-family:${arabicFontFamily}"` : ''}>📖 ${isArabic ? 'الحل المفصل' : 'Démonstration rédigée'}</h4>
              <div class="solution-content" ${isArabic ? `style="text-align:right;direction:rtl;font-family:${arabicFontFamily}"` : ''}>${renderMathWithFigures(sec.solution, secImageMap, renderItemHtml)}</div>
            </div>` : ''}
          </div>`;
        }
      }
    }
  });


  /* ── Full HTML document ── */
  return `<!DOCTYPE html>
<html lang="${isArabic ? 'ar' : 'fr'}" dir="${dir}">
<head>
<meta charset="UTF-8">
<base href="${(typeof window !== 'undefined') ? window.location.origin : ''}/">
<title>${esc(pdfDocumentTitle)}</title>
<style id="katex-inline-css">${katexCss}</style>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Cairo:wght@400;600;700;800;900&family=Caveat:wght@400;600;700&family=Dancing+Script:wght@500;700&family=Indie+Flower&family=Inter:wght@300;400;500;600;700;800;900&family=Kalam:wght@300;400;700&family=Marck+Script&family=Patrick+Hand&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400;1,600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/dreampulse/computer-modern-web-font@master/fonts.css">
<style>
@font-face {
  font-family: 'UKIJMerdaneRegular';
  src: url('/fonts/UKIJMerdaneRegular.ttf') format('truetype');
  font-weight: normal;
  font-style: normal;
}
/* ═══════════════════════════════════════
   BASE RESET & PAGE SETUP
   ═══════════════════════════════════════ */
*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

@page {
  size: A4 portrait;
  margin: ${lessonPageMarginCSS};
  @bottom-left {
    content: "${esc(teacher || (isArabic ? 'زياتي محمد' : 'Pr. LATRACH ABDELKBIR'))}";
    font-family: 'Computer Modern Serif', 'STIX Two Text', 'Times New Roman', serif;
    font-size: 8pt;
    color: #475569;
  }
  @bottom-right {
    content: "Page | " counter(page);
    font-family: 'Computer Modern Serif', 'STIX Two Text', 'Times New Roman', serif;
    font-size: 8pt;
    color: #475569;
    font-weight: bold;
  }
}

@page :first {
  @bottom-left { content: none; }
  @bottom-right { content: none; }
}

html {
  font-size: ${resolvedLessonFontPt}pt;
}

body {
  font-family: ${bodyFont};
  color: #0f172a;
  background: #ffffff;
  line-height: 1.6;
  print-color-adjust: ${savedForceColors ? 'exact' : 'economy'};
  -webkit-print-color-adjust: ${savedForceColors ? 'exact' : 'economy'};
  font-feature-settings: 'liga' 1, 'kern' 1;
}

@media print {
  body {
    border: none !important;
    padding: 0 !important;
    min-height: auto;
  }
}

/* Fiche pedagogique header grid — royal blue layout */
.fiche-pedagogique-header {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  border: 1.5px solid #005086;
  border-radius: 6px;
  overflow: hidden;
  margin-bottom: 0.75rem;
  font-size: 8.5pt;
  line-height: 1.35;
  color: #1e293b;
  background-color: #ffffff;
  box-shadow: 0 2px 8px rgba(0,80,134,0.06);
  font-family: inherit;
}
.fiche-pedagogique-header td {
  border-right: 1.5px solid #005086;
  border-bottom: 1.5px solid #005086;
  vertical-align: top;
}
.fiche-pedagogique-header td:last-child {
  border-right: none;
}
.fiche-pedagogique-header tr:last-child td {
  border-bottom: none;
}
.fiche-pedagogique-header .title-cell {
  background: #005086;
  text-align: center;
  font-weight: 900;
  font-size: 13.5pt;
  color: #ffffff;
  padding: 10px 14px;
  letter-spacing: 0.04em;
  border-bottom: 1.5px solid #005086;
}
.fiche-pedagogique-header .header-section-title {
  font-weight: 800;
  text-align: center;
  background-color: #f8fafc;
  border-bottom: 1.5px solid #005086;
  padding: 5px 8px;
  font-size: 8.2pt;
  color: #005086;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.fiche-pedagogique-header .right-info-table td {
  padding: 5px 8px;
  font-size: 8pt;
  border-bottom: 1.5px solid #005086;
  color: #1e293b;
}
.fiche-pedagogique-header .right-info-table tr:last-child td {
  border-bottom: none;
}

/* Compact Pedagogical Header (used when pedagogic competencies/contents are empty to save space) */
.fiche-pedagogique-compact-header {
  width: 100%;
  border: 1.5px solid #005086;
  border-radius: 6px;
  overflow: hidden;
  margin-bottom: 0.65rem;
  background-color: #ffffff;
  box-shadow: 0 2px 8px rgba(0,80,134,0.06);
  font-family: inherit;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
  break-after: avoid !important;
  page-break-after: avoid !important;
}
.fiche-pedagogique-compact-header .compact-title-cell {
  background: #005086;
  text-align: center;
  font-weight: 900;
  font-size: 13pt;
  color: #ffffff;
  padding: 8px 14px;
  letter-spacing: 0.04em;
}
.fiche-pedagogique-compact-header .compact-meta-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 5px 12px;
  background: #f8fafc;
  gap: 6px 14px;
  font-size: 8.2pt;
  color: #1e293b;
  border-top: 1px solid rgba(0,80,134,0.15);
}
.fiche-pedagogique-compact-header .compact-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.fiche-pedagogique-compact-header .meta-lbl {
  color: #64748b;
  font-weight: 700;
}
.fiche-pedagogique-compact-header .meta-val {
  color: #0f172a;
  font-weight: 800;
}
.fiche-pedagogique-compact-header .level-val {
  color: #005086;
}
.fiche-pedagogique-compact-header .compact-badge-degre {
  background-color: #fef08a;
  color: #854d0e;
  padding: 1px 6px;
  font-weight: 800;
  border-radius: 4px;
  font-size: 8pt;
}

/* Badge pill styles for definitions, properties, theorems, etc. */
.doc-badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 0.85rem;
  font-weight: 800;
  margin-right: 6px;
  text-decoration: none !important;
}
.badge-def { background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe; }
.badge-prop { background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; }
.badge-thm { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
.badge-cor { background: #fef3c7; color: #b45309; border: 1px solid #fcd34d; }
.badge-ex { background: #ffe4e6; color: #be123c; border: 1px solid #fca5a5; }
.badge-rem { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
.badge-act { background: #ccfbf1; color: #0f766e; border: 1px solid #5eead4; }
.badge-tech { background: #fae8ff; color: #86198f; border: 1px solid #f0abfc; }


/* ═══════════════════════════════════════
   PRINT HINT BAR (hidden on print)
   ═══════════════════════════════════════ */
.print-hint {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 9999;
  background: linear-gradient(135deg, #0f172a, #1e293b);
  color: #fff;
  padding: 0.85rem 1.5rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9.5pt;
  gap: 1rem;
  font-family: 'Inter', sans-serif;
  box-shadow: 0 4px 20px rgba(0,0,0,0.15);
}
.print-hint-msg {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.print-hint-icon { font-size: 1.4rem; }
.print-hint-text strong { font-size: 10pt; color: #38bdf8; }
.print-hint-text span { color: rgba(255,255,255,0.7); font-size: 8.5pt; }
.hint-badge {
  background: #0284c7;
  color: #fff;
  font-size: 8.5pt;
  font-weight: 700;
  padding: 6px 18px;
  border-radius: 20px;
  white-space: nowrap;
  cursor: pointer;
  border: none;
  font-family: inherit;
  letter-spacing: 0.5px;
  transition: all 0.2s;
}
.hint-badge:hover { background: #0369a1; }

@media print {
  .print-hint { display: none !important; }
  body { padding-top: 0 !important; }
}

.katex-display {
  display: inline-block !important;
  margin: 0.15em 0.35em !important;
  vertical-align: middle !important;
  text-align: left !important;
}
.katex-display > .katex {
  display: inline-block !important;
  text-align: left !important;
}

@media screen {
  body { padding-top: 52px; }
}

/* ═══════════════════════════════════════
   CONTENT WRAPPER (screen preview only)
   ═══════════════════════════════════════ */
@media screen {
  .page-content {
    max-width: 210mm;
    margin: 0 auto;
    padding: 6mm 8mm;
    background: #fff;
    box-shadow: 0 0 40px rgba(0,0,0,0.08);
  }
}

/* ═══════════════════════════════════════
   HEADER — Designer 2026 Academic Grid
   ═══════════════════════════════════════ */
.fiche-header {
  display: grid;
  grid-template-columns: 1.18fr 1.68fr 1.18fr auto;
  background-color: #005086;
  gap: 1.5px;
  border: 1.5px solid #005086;
  border-radius: 7px;
  margin-bottom: 0.8rem;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 80, 134, 0.08);
}

.fiche-header .hcell {
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  background-color: #ffffff;
}

/* Left & Right Info Cells */
.fiche-header .h-left {
  background-color: #f8fafc;
  justify-content: center;
}

.fiche-header .h-right {
  background-color: #f8fafc;
  justify-content: center;
  align-items: flex-end;
  text-align: right;
}

.header-info-row {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 8.5pt;
  line-height: 1.35;
  color: #334155;
  white-space: nowrap;
}

.header-info-row .info-label {
  font-size: 8pt;
  color: #64748b;
  font-weight: 600;
}

.header-info-row .info-val {
  color: #0f172a;
  font-weight: 700;
  font-size: 8.5pt;
}

.header-info-row .info-val-level {
  color: #005086;
  font-weight: 800;
  font-size: 8.8pt;
}

/* Center Hero Title */
.fiche-header .h-center {
  background-color: #ffffff;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 4px;
  padding: 6px 8px;
}

.header-title-text {
  color: #005086;
  font-weight: 900;
  font-size: 13pt;
  line-height: 1.2;
  letter-spacing: -0.01em;
  text-align: center;
  max-width: 100%;
}

.header-badge-type {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 80, 134, 0.07);
  color: #005086;
  font-size: 7.2pt;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  padding: 1.5px 10px;
  border-radius: 12px;
  border: 1px solid rgba(0, 80, 134, 0.2);
}

/* QR Code Cell */
.fiche-header .h-page {
  background-color: #005086;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 5px 8px;
  gap: 2px;
}

.fiche-header .h-page .qr-wrapper {
  background-color: #ffffff;
  padding: 2.5px;
  border-radius: 4px;
  display: inline-flex;
  box-shadow: 0 1px 4px rgba(0,0,0,0.15);
}

.fiche-header .h-page .qr-img {
  width: 48px;
  height: 48px;
  display: block;
}

.fiche-header .h-page .qr-label {
  font-family: 'Inter', -apple-system, sans-serif;
  font-size: 7pt;
  font-weight: 900;
  color: #ffffff;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  line-height: 1.1;
  margin-top: 3px;
}

/* RTL Layout support for Header */
html[dir="rtl"] .fiche-header .h-left {
  align-items: flex-start;
  text-align: right;
}

html[dir="rtl"] .fiche-header .h-right {
  align-items: flex-end;
  text-align: left;
}

html[dir="rtl"] .header-info-row {
  flex-direction: row;
}

/* ═══════════════════════════════════════
   CLASSIC HEADER (lessons / courses)
   ═══════════════════════════════════════ */
.fiche-header-classic {
  display: grid;
  grid-template-columns: 1fr 1.5fr 1fr;
  border-bottom: 2.5px solid #005086;
  padding-bottom: 0.4rem;
  margin-bottom: 0.6rem;
  align-items: center;
}
.fiche-header-classic .left-classic {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: #1a202c;
}
.fiche-header-classic .left-classic .schools-classic {
  color: #005086;
  font-weight: 800;
}
.fiche-header-classic .center-classic {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  align-items: center;
}
.fiche-header-classic .center-classic .subject-label-classic {
  font-size: 0.72rem;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.fiche-header-classic .center-classic .fiche-title-classic {
  font-weight: 900;
  font-size: 1.1rem;
  color: #b91c1c;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.fiche-header-classic .right-classic {
  text-align: right;
  font-size: 0.82rem;
  font-weight: 700;
  color: #1a202c;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  align-items: flex-end;
}
.fiche-header-classic .right-classic .phone-classic {
  color: #4b5563;
  font-weight: 600;
}

/* ═══════════════════════════════════════
   BANNER TITLE
   ═══════════════════════════════════════ */
.banner-title {
  background: #005086;
  color: #ffffff;
  border-radius: 20px;
  padding: 0.3rem 2rem;
  font-weight: 800;
  font-size: 1.2rem;
  display: inline-block;
  margin: 0 auto;
  text-align: center;
  letter-spacing: 0.02em;
}
.banner-wrapper {
  text-align: center;
  margin-bottom: 0.6rem;
}

/* ═══════════════════════════════════════
   SECTION HEADER ROW (numbering + title)
   ═══════════════════════════════════════ */
.section-header-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  border-bottom: 2px solid rgba(0,80,134,0.15);
  padding-bottom: 0.25rem;
  margin-bottom: 0.4rem;
  page-break-after: avoid;
}
.section-badge {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: #005086;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 900;
  font-size: 0.85rem;
  flex-shrink: 0;
}
.section-title-pill {
  font-size: 1.05rem;
  font-weight: 800;
  color: #005086;
  border: 1.5px solid rgba(0,80,134,0.4);
  border-radius: 99px;
  padding: 0.2rem 1.1rem;
  display: inline-flex;
  background: rgba(0,80,134,0.03);
}

/* ═══════════════════════════════════════
   BULLET ITEMS
   ═══════════════════════════════════════ */
.bullet-item {
  display: flex;
  align-items: flex-start;
  gap: 0.42rem;
  line-height: 1.62;
  margin: 0.22rem 0;
}
.bullet-dot {
  color: #005086;
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.2;
  margin-top: 0.14rem;
  opacity: 0.85;
  flex-shrink: 0;
}

/* ═══════════════════════════════════════
   HIGHLIGHT BOX (green tint like reference)
   ═══════════════════════════════════════ */
.highlight-box {
  background: rgba(144, 238, 144, 0.22);
  border: none;
  padding: 0.4rem 0.75rem;
  margin: 0.2rem 0;
  line-height: 1.55;
  text-align: left;
  border-radius: 6px;
  font-weight: 500;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}
[dir="rtl"] .highlight-box,
.arabic-content .highlight-box {
  text-align: right;
}

/* ═══════════════════════════════════════
   NOTATION GRID
   ═══════════════════════════════════════ */
.notation-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
  margin: 0.2rem 0;
  padding: 0.2rem 0;
  background: transparent;
  border: none;
}
.notation-column {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  border-left: none;
  padding-left: 0.5rem;
}

/* ═══════════════════════════════════════
   TABLES
   ═══════════════════════════════════════ */
.sheet-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 0.4rem;
  border: none;
  font-size: 0.92rem;
}
.sheet-table th,
.sheet-table td {
  border: none;
  border-bottom: 1px solid #cbd5e1;
  padding: 0.45rem 0.6rem;
  text-align: center;
  color: #1a202c;
}
.sheet-table th {
  background: transparent;
  font-weight: 800;
  color: #005086;
  border-bottom: 2px solid #005086;
}

/* ═══════════════════════════════════════
   EXERCISES
   ═══════════════════════════════════════ */
.exercise-wrapper {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  margin-bottom: 0.4rem;
}
.exercise-banner {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.exercise-pill {
  background: #005086;
  color: #ffffff;
  padding: 0.3rem 1.1rem;
  border-radius: 99px;
  font-weight: 800;
  font-size: 0.85rem;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.exercise-num {
  background: #ffffff;
  color: #005086;
  min-width: 20px;
  height: 20px;
  border-radius: 10px;
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.72rem;
  font-weight: 900;
  white-space: nowrap;
}
.exercise-label {
  font-weight: 800;
  font-size: 0.95rem;
  color: #1a202c;
}
.exercise-body {
  border: none;
  background: transparent;
  padding: 0.2rem 0;
  line-height: 1.6;
}

/* ═══════════════════════════════════════
   SOLUTION BLOCK
   ═══════════════════════════════════════ */
.solution-block {
  background: transparent;
  border: none;
  border-top: 1px dashed rgba(16,185,129,0.3);
  padding: 0.4rem 0;
  margin-top: 0.2rem;
}
.solution-title {
  color: #059669;
  font-weight: 800;
  font-size: 0.9rem;
  margin-bottom: 0.3rem;
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.solution-content {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.9rem;
  line-height: 1.6;
}
body.hide-solutions .solution-block,
body.hide-solutions .homework-solution-row,
body.hide-solutions .modern-solution-block {
  display: none !important;
}

/* ═══════════════════════════════════════
   CALLOUTS (response / attention)
   ═══════════════════════════════════════ */
.mfc-callout-response {
  background: transparent;
  border: none;
  padding: 0.25rem 0;
  margin: 0.3rem 0;
  color: #059669;
}
.mfc-callout-attention {
  background: transparent;
  border: none;
  padding: 0.25rem 0;
  margin: 0.3rem 0;
  color: #d97706;
}

/* ═══════════════════════════════════════
   FOOTER
   ═══════════════════════════════════════ */
.fiche-footer {
  margin-top: 1rem;
  padding-top: 0.3rem;
  border-top: 1.5px solid #e2e8f0;
  text-align: center;
  font-size: 0.7rem;
  color: #94a3b8;
  font-family: 'Inter', sans-serif;
}

/* ═══════════════════════════════════════
   KATEX — PREMIUM ACADEMIC TYPOGRAPHY
   ═══════════════════════════════════════ */

/* Base: all KaTeX elements inherit color, never bold from context */
.katex,
.katex *,
.katex .mathnormal,
.katex .mord,
.katex .mbin,
.katex .mrel,
.katex .mopen,
.katex .mclose,
.katex .mpunct,
.katex .minner,
.katex .mop {
  color: #0f172a !important;
  font-weight: normal !important;
}

/* Explicit \mathbf{} remains bold — by design */
.katex .mathbf,
.katex .mathbf * {
  font-weight: bold !important;
}

/* Inline math containers: crisp, no-wrap, elegant */
.inline-math-container,
.katex-inline {
  white-space: nowrap !important;
  display: inline-block !important;
  vertical-align: -0.04em !important;
  font-weight: normal !important;
}

/* Universal content-box metric isolation for KaTeX (prevents border-box metric distortions) */
.katex,
.katex *,
.katex *::before,
.katex *::after {
  box-sizing: content-box !important;
}
.katex .fbox,
.katex .fcolorbox,
.katex .angl {
  box-sizing: border-box !important;
}

/* KaTeX base spans: must remain inline-block with relative positioning for radical clipping */
.inline-math-container .katex .base,
.inline-math-container .katex .katex-base {
  white-space: nowrap !important;
  display: inline-block !important;
  font-weight: normal !important;
}


.math-punct-wrapper {
  white-space: nowrap !important;
  display: inline-block !important;
}

/* Inline and block math size: strictly matches 1:1 with surrounding text font size */
.inline-math-container .katex,
.katex-inline .katex,
.katex {
  font-size: 1.0em !important;
  color: #0f172a !important;
  font-weight: normal !important;
}

/* Targeted refined scale for superscripts / powers (الأس) */
.katex .msupsub {
  font-size: 1.0em !important;
}
.katex .msupsub .sizing.size3,
.katex .msupsub .sizing.reset-size6.size3,
.katex .msupsub .vlist-t:not(.vlist-t2) .sizing.size3,
.katex .msupsub .vlist-t:not(.vlist-t2) .sizing.reset-size6.size3,
.katex .msupsub .vlist-t.vlist-t2 span[style*="top:-3"] .sizing.size3,
.katex .msupsub .vlist-t.vlist-t2 span[style*="top:-3"] .sizing.reset-size6.size3,
.katex .msupsub .vlist-t .sizing.size3,
.katex .msupsub .vlist-t .sizing.reset-size6.size3 {
  font-size: 0.70em !important;
}
.katex .msupsub .sizing > span,
.katex .msupsub .sizing .mord,
.katex .msupsub .sizing .mtight {
  font-size: inherit !important;
}

/* N-th root index (الجذر النوني): perfectly proportioned in radical hook (KaTeX 0.19.1 + legacy) */
.katex .sqrt > .root,
.katex .sqrt > .katex-root {
  font-size: 1.0em !important;
}
.katex .sqrt > .root .sizing,
.katex .sqrt > .root .sizing.size1,
.katex .sqrt > .root .sizing.reset-size6.size1,
.katex .sqrt > .katex-root .katex-sizing,
.katex .sqrt > .katex-root .katex-sizing.size1,
.katex .sqrt > .katex-root .katex-sizing.reset-size6.size1 {
  font-size: 0.58em !important;
}
.katex .sqrt > .root .sizing > span,
.katex .sqrt > .root .sizing .mord,
.katex .sqrt > .root .sizing .mtight,
.katex .sqrt > .katex-root .katex-sizing > span,
.katex .sqrt > .katex-root .katex-sizing .mord,
.katex .sqrt > .katex-root .katex-sizing .mtight {
  font-size: inherit !important;
}

/* Block display-mode math: visible breathing room */
.katex-display {
  margin: 0.45rem 0 !important;
  white-space: normal !important;
  font-size: 1.0em !important;
  color: #0f172a !important;
}

/* Strong / bold context must NOT propagate weight into math */
strong .katex,
b .katex,
strong .katex *,
b .katex * {
  font-weight: normal !important;
}

/* ═══════════════════════════════════════
   SECTIONS CONTAINER
   ═══════════════════════════════════════ */
.sections-container {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  width: 100%;
}

.exercises-two-columns {
  display: block !important;
  column-count: 2 !important;
  column-gap: 1.5rem !important;
  column-rule: 1px solid rgba(0, 80, 134, 0.2) !important;
  column-fill: balance !important;
}

.theory-section-wrapper,
.theory-box-content,
.sections-container > div,
.exercises-two-columns > *,
.exercises-three-columns > *,
.exercise-wrapper,
.modern-exercise-wrapper {
  margin-bottom: 0.65rem !important;
  break-inside: auto !important;
  page-break-inside: auto !important;
  -webkit-column-break-inside: auto !important;
}

/* Exercises wrapper and body can break naturally across columns and pages to fill columns continuously */
.exercise-no-solution,
.exercise-has-solution,
.exercise-wrapper,
.modern-exercise-wrapper,
.exercise-body,
.modern-exercise-body {
  break-inside: auto !important;
  page-break-inside: auto !important;
  -webkit-column-break-inside: auto !important;
}

/* Atomic question rows and display equations: NEVER break in the middle of an individual question */
.exercise-item-row,
.exercise-bullet-item,
.exercise-question-item,
.exercise-text-line,
.list-item-row,
.bullet-item,
.highlight-box,
.modern-figure-wrapper,
.side-image-wrapper,
.side-by-side-container,
.notation-column,
.exercises-two-columns .exercise-body > div,
.exercises-two-columns .exercise-body > span,
.exercises-two-columns .katex-display,
.exercises-three-columns .katex-display {
  break-inside: avoid !important;
  page-break-inside: avoid !important;
  -webkit-column-break-inside: avoid !important;
}

/* Keep exercise header attached to its body — never break between banner and first question */
.section-header-row,
.section-badge,
.doc-badge-pill,
.exercise-banner,
.modern-exercise-banner,
.solution-title,
  .fiche-pedagogique-header,
  .fiche-pedagogique-compact-header,
  h1, h2, h3, h4 {
    break-inside: avoid !important;
    break-after: avoid !important;
    page-break-after: avoid !important;
    -webkit-column-break-after: avoid !important;
  }

/* Solution title attached to solution content */
.solution-title {
  break-inside: avoid !important;
  break-after: avoid !important;
  page-break-after: avoid !important;
  -webkit-column-break-after: avoid !important;
}

/* Solution block: flows smoothly across columns/pages without locking the whole exercise */
.exercises-two-columns .solution-block,
.modern-solution-block {
  break-inside: auto !important;
  page-break-inside: auto !important;
  margin-top: 0.5rem !important;
}

/* Table containment in 2-column mode: strictly keep within column width, never collide with next column */
.exercises-two-columns .markdown-table-wrapper {
  margin: 0.45rem 0 !important;
  width: 100% !important;
  max-width: 100% !important;
  overflow: hidden !important;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}

.exercises-two-columns table,
.exercises-two-columns .markdown-table {
  width: 100% !important;
  max-width: 100% !important;
  table-layout: fixed !important;
  font-size: 0.74rem !important;
  border-collapse: collapse !important;
  word-break: break-word !important;
  overflow-wrap: break-word !important;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}

.exercises-two-columns table th,
.exercises-two-columns table td,
.exercises-two-columns .markdown-table th,
.exercises-two-columns .markdown-table td {
  padding: 3px 4px !important;
  font-size: 0.74rem !important;
  line-height: 1.25 !important;
  word-break: break-word !important;
  overflow-wrap: break-word !important;
  box-sizing: border-box !important;
}

/* Prevent math formulas from overflowing two-column layouts in compiled PDF */
.exercises-two-columns .katex-display,
.exercises-three-columns .katex-display,
.homework-table .katex-display {
  display: block !important;
  max-width: 100% !important;
  margin: 0.35em auto !important;
  text-align: center !important;
  box-sizing: border-box !important;
  font-size: 0.95em !important;
}
.exercises-two-columns .katex-display > .katex,
.exercises-three-columns .katex-display > .katex,
.homework-table .katex-display > .katex {
  display: inline-block !important;
  max-width: 100% !important;
  text-align: center !important;
}
.exercises-two-columns .katex-inline,
.exercises-three-columns .katex-inline,
.exercises-two-columns .inline-math-container,
.exercises-three-columns .inline-math-container {
  display: inline !important;
  white-space: normal !important;
  max-width: 100% !important;
}
.exercises-two-columns .katex,
.exercises-three-columns .katex,
.exercises-two-columns .katex-html,
.exercises-three-columns .katex-html {
  white-space: normal !important;
  max-width: 100% !important;
  font-size: 1em !important;
}
.exercises-two-columns .katex .base,
.exercises-three-columns .katex .base {
  white-space: nowrap !important;
  display: inline-block !important;
  max-width: 100% !important;
  margin-top: 1px;
  margin-bottom: 1px;
}

/* ═══════════════════════════════════════
   3-COLUMNS EXERCISES LAYOUT (COMPACT)
   ═══════════════════════════════════════ */
.exercises-three-columns {
  display: block !important;
  column-count: 3 !important;
  column-gap: 1.2rem !important;
  column-rule: 1px solid rgba(0, 80, 134, 0.2) !important;
  column-fill: balance !important;
}

.exercises-three-columns > * {
  margin-bottom: 0.65rem !important;
  break-inside: auto !important;
  page-break-inside: auto !important;
  -webkit-column-break-inside: auto !important;
}

.exercises-three-columns .exercise-no-solution,
.exercises-three-columns .exercise-has-solution,
.exercises-three-columns .exercise-wrapper {
  break-inside: auto !important;
  page-break-inside: auto !important;
  -webkit-column-break-inside: auto !important;
}

.exercises-three-columns .exercise-body > div,
.exercises-three-columns .exercise-body > span,
.exercises-three-columns .katex-display {
  break-inside: avoid !important;
  page-break-inside: avoid !important;
  -webkit-column-break-inside: avoid !important;
}

.exercises-three-columns .solution-block {
  break-inside: auto !important;
  page-break-inside: auto !important;
  margin-top: 0.4rem !important;
}

.exercises-three-columns .markdown-table-wrapper {
  margin: 0.35rem 0 !important;
  width: 100% !important;
  max-width: 100% !important;
  overflow: hidden !important;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}

.exercises-three-columns table,
.exercises-three-columns .markdown-table {
  width: 100% !important;
  max-width: 100% !important;
  table-layout: fixed !important;
  font-size: 0.68rem !important;
  border-collapse: collapse !important;
  word-break: break-word !important;
  overflow-wrap: break-word !important;
  break-inside: avoid !important;
  page-break-inside: avoid !important;
}

.exercises-three-columns table th,
.exercises-three-columns table td,
.exercises-three-columns .markdown-table th,
.exercises-three-columns .markdown-table td {
  padding: 2px 3px !important;
  font-size: 0.68rem !important;
  line-height: 1.2 !important;
  word-break: break-word !important;
  overflow-wrap: break-word !important;
  box-sizing: border-box !important;
}

.exercises-three-columns .katex-display {
  display: block !important;
  max-width: 100% !important;
  margin: 0.3em auto !important;
  text-align: center !important;
  box-sizing: border-box !important;
  font-size: 0.88em !important;
}

.exercises-three-columns .katex {
  font-size: 0.92em !important;
  white-space: normal !important;
  max-width: 100% !important;
}

.exercises-three-columns .katex .base {
  white-space: nowrap !important;
  display: inline-block !important;
  max-width: 100% !important;
  margin-top: 1px;
  margin-bottom: 1px;
}

/* ═══════════════════════════════════════
   MODERN PRO 2026 DESIGN SYSTEM
   ═══════════════════════════════════════ */
.fiche-header-modern-pro {
  display: grid !important;
  grid-template-columns: 1.22fr 1.65fr 1.05fr auto !important;
  align-items: stretch !important;
  width: 100% !important;
  box-sizing: border-box !important;
  background: #ffffff;
  border: 1.5px solid #005086;
  border-top: 3.5px solid #005086;
  border-radius: 10px;
  margin-bottom: 1.05rem;
  overflow: hidden;
  box-shadow: 0 3px 14px rgba(0, 80, 134, 0.08);
  font-family: inherit;
  page-break-inside: avoid;
}

.fiche-header-modern-pro .modern-header-col {
  padding: 9px 14px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  border-right: 1px solid rgba(0, 80, 134, 0.14);
  box-sizing: border-box;
}

.fiche-header-modern-pro .modern-header-left {
  background: #f8fafc;
  gap: 4px;
  min-width: 0;
}

.fiche-header-modern-pro .modern-header-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 8.2pt;
  line-height: 1.38;
  color: #334155;
  white-space: nowrap;
}

.fiche-header-modern-pro .modern-meta-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  color: #005086;
  flex-shrink: 0;
}

.fiche-header-modern-pro .modern-meta-icon svg {
  width: 12.5px;
  height: 12.5px;
  stroke: #005086;
  display: block;
}

.fiche-header-modern-pro .modern-meta-label {
  font-size: 7.8pt;
  color: #64748b;
  font-weight: 500;
}

.fiche-header-modern-pro .modern-meta-val {
  color: #0f172a;
  font-weight: 600;
  font-size: 8.4pt;
}
.fiche-header-modern-pro strong.modern-meta-val {
  font-weight: 700;
}

.fiche-header-modern-pro .modern-header-center {
  background: #ffffff;
  align-items: center;
  text-align: center;
  gap: 5px;
  padding: 9px 14px;
  min-width: 0;
}

.fiche-header-modern-pro .modern-header-title {
  color: #0f172a;
  font-weight: 800;
  font-size: 13.8pt;
  line-height: 1.22;
  letter-spacing: -0.015em;
  text-align: center;
  font-family: 'STIX Two Text', 'Computer Modern Serif', serif;
}

.fiche-header-modern-pro .modern-header-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: #eff6ff;
  color: #005086;
  font-family: 'Inter', -apple-system, sans-serif;
  font-size: 6.8pt;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  padding: 2px 11px;
  border-radius: 99px;
  border: 1px solid #bfdbfe;
}

.fiche-header-modern-pro .modern-badge-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #005086;
}

.fiche-header-modern-pro .modern-header-right {
  background: #f8fafc;
  align-items: flex-end;
  text-align: right;
  gap: 3px;
  justify-content: center;
  padding: 9px 14px;
  min-width: 0;
}

.fiche-header-modern-pro .modern-level-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.fiche-header-modern-pro .modern-level-label {
  font-family: 'Inter', -apple-system, sans-serif;
  font-size: 6.6pt;
  color: #64748b;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.09em;
}

.fiche-header-modern-pro .modern-level-val {
  color: #005086;
  font-weight: 700;
  font-size: 8.6pt;
  line-height: 1.28;
}

.fiche-header-modern-pro .modern-subschool {
  font-size: 7.6pt;
  color: #475569;
  font-weight: 500;
}

.fiche-header-modern-pro .modern-header-qr {
  border-right: none;
  background: linear-gradient(155deg, #003d6b 0%, #005086 60%, #0369a1 100%);
  align-items: center;
  justify-content: center;
  padding: 8px 12px;
  gap: 3px;
  flex: 0 0 auto;
  margin-inline-start: auto;
}

.fiche-header-modern-pro .modern-qr-box {
  background: #ffffff;
  padding: 3px;
  border-radius: 5px;
  display: inline-flex;
  box-shadow: 0 2px 6px rgba(0,0,0,0.18);
}

.fiche-header-modern-pro .modern-qr-img {
  width: 46px;
  height: 46px;
  display: block;
}

.fiche-header-modern-pro .modern-qr-text {
  font-family: 'Inter', -apple-system, sans-serif;
  font-size: 6.5pt;
  font-weight: 800;
  color: #ffffff;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  line-height: 1.1;
  margin-top: 3px;
}

/* Modern Exercise Badges & Cards */
.modern-exercise-wrapper {
  margin-bottom: 1.05rem !important;
}

.modern-exercise-banner {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-bottom: 0.35rem !important;
}

.modern-exercise-pill {
  background: #005086 !important;
  color: #ffffff !important;
  padding: 2.5px 9px 2.5px 10px !important;
  border-radius: 99px !important;
  font-weight: 700 !important;
  font-size: 9pt !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  box-shadow: none !important;
  line-height: 1.25 !important;
  letter-spacing: 0.02em;
}

.modern-exercise-num {
  background: #ffffff !important;
  color: #005086 !important;
  min-width: 17px !important;
  height: 17px !important;
  border-radius: 50% !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  font-size: 7.8pt !important;
  font-weight: 800 !important;
  line-height: 1 !important;
  padding: 0 2px !important;
  box-shadow: none !important;
}

.modern-exercise-points {
  font-size: 7pt;
  font-weight: 700;
  color: #005086;
  background: rgba(0, 80, 134, 0.07);
  border: 1px solid rgba(0, 80, 134, 0.18);
  padding: 0.5px 6px;
  border-radius: 99px;
  line-height: 1.2;
}

.modern-exercise-title {
  font-weight: 700;
  font-size: 9pt;
  color: #1e293b;
}

.modern-exercise-body {
  border: none;
  background: transparent;
  padding: 0 !important;
  margin-top: 3px !important;
  line-height: 1.62 !important;
  font-size: 9.4pt;
  font-weight: 400;
  color: #1e293b;
}
.modern-exercise-body strong,
.modern-exercise-body b,
.exercise-body strong,
.exercise-body b {
  font-weight: 700;
  color: #0f172a;
}

.modern-exercise-body > *:first-child,
.modern-exercise-body > span:first-child,
.modern-exercise-body > p:first-child,
.modern-exercise-body > div:first-child {
  margin-top: 0 !important;
  padding-top: 0 !important;
}

.modern-pro-layout .exercises-two-columns {
  column-gap: 1.8rem !important;
  column-rule: 1.2px solid rgba(0, 80, 134, 0.18) !important;
  column-fill: balance !important;
}

.modern-pro-layout .exercises-three-columns {
  column-gap: 1.2rem !important;
  column-rule: 1.2px solid rgba(0, 80, 134, 0.18) !important;
  column-fill: balance !important;
}

.modern-pro-layout .exercise-wrapper {
  margin-bottom: 1.05rem !important;
  break-inside: auto !important;
  page-break-inside: auto !important;
  -webkit-column-break-inside: auto !important;
}

.fiche-footer-modern-pro {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.45rem;
  padding-bottom: 0.15rem;
  border-top: 1.2px solid rgba(0, 80, 134, 0.28);
  font-size: 7.8pt;
  color: #475569;
  font-family: inherit;
  width: 100%;
}

.fiche-footer-modern-pro .footer-meta-left {
  font-weight: 600;
  color: #334155;
}

.fiche-footer-modern-pro .footer-meta-center {
  font-style: italic;
  font-weight: 500;
  color: #64748b;
}

.fiche-footer-modern-pro .footer-meta-right {
  font-weight: 800;
  color: #005086;
}

/* Style switcher in Print Hint bar */
.style-toggle-container {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: rgba(255, 255, 255, 0.08);
  padding: 2px 5px;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.15);
}

.hint-style-btn {
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.75);
  font-size: 7.6pt;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
  font-family: inherit;
}

.hint-style-btn.active {
  background: #0284c7;
  color: #ffffff;
  box-shadow: 0 1px 4px rgba(0,0,0,0.25);
}

.hint-style-btn:hover:not(.active) {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

html[dir="rtl"] .fiche-header-modern-pro .modern-header-col {
  border-right: none;
  border-left: 1.5px solid rgba(0, 80, 134, 0.2);
}
html[dir="rtl"] .fiche-header-modern-pro .modern-header-qr {
  border-left: none;
}
html[dir="rtl"] .fiche-header-modern-pro .modern-header-left {
  align-items: flex-start;
  text-align: right;
}
html[dir="rtl"] .fiche-header-modern-pro .modern-header-right {
  align-items: flex-start;
  text-align: left;
}
html[dir="rtl"] .fiche-header-modern-pro .modern-level-box {
  align-items: flex-start;
}


/* ═══════════════════════════════════════
   RTL — Arabic Language Support
   ═══════════════════════════════════════ */
html[dir="rtl"] body {
  font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', 'Noto Naskh Arabic', Arial, sans-serif;
  direction: rtl;
  text-align: right;
}
html[dir="rtl"] .sections-container,
html[dir="rtl"] .section-header-row,
html[dir="rtl"] .subsection-header,
html[dir="rtl"] .exercise-banner,
html[dir="rtl"] .fiche-header,
html[dir="rtl"] .fiche-header-classic,
html[dir="rtl"] .fiche-footer,
html[dir="rtl"] .print-hint {
  direction: rtl;
  font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', 'Noto Naskh Arabic', Arial, sans-serif !important;
}
html[dir="rtl"] span[style*="display:block"],
html[dir="rtl"] span[style*="display: block"] {
  text-align: right;
  direction: rtl;
  font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', Arial, sans-serif;
}
/* Bullet and numbered lists reverse in RTL */
html[dir="rtl"] div[style*="display:flex"][style*="align-items:flex-start"],
html[dir="rtl"] div[style*="display: flex"][style*="align-items: flex-start"] {
  flex-direction: row !important;
  text-align: right;
}
/* KaTeX stays LTR inside RTL */
html[dir="rtl"] .katex,
html[dir="rtl"] .katex-display {
  direction: ltr !important;
  unicode-bidi: isolate;
}
/* Arabic badge in translated lessons */
html[dir="rtl"] .banner-title {
  font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', Arial, sans-serif;
  direction: rtl;
}
/* Callout blocks — flip border */
html[dir="rtl"] .mfc-callout-response {
  border-left: none !important;
  border-right: 4px solid #009688 !important;
  border-radius: 6px 0 0 6px !important;
}
html[dir="rtl"] .mfc-callout-attention {
  border-left: none !important;
  border-right: 4px solid #d97706 !important;
  border-radius: 6px 0 0 6px !important;
}
/* Section title pill in RTL */
html[dir="rtl"] .section-header-row {
  flex-direction: row;
}

/* ═══════════════════════════════════════
   HOMEWORK EXAM LAYOUT (Devoir Surveillé)
   ═══════════════════════════════════════ */
.homework-sections-container,
.sections-container.homework-sections-container,
.sections-container:has(.homework-table),
.sections-list-container:has(.homework-table) {
  column-count: 1 !important;
  display: block !important;
  width: 100% !important;
  column-rule: none !important;
}

.homework-table {
  width: 100% !important;
  max-width: 100% !important;
  border-collapse: collapse;
  border: 1.5px solid #005086;
  border-radius: 4px;
  overflow: visible;
  margin-bottom: 0.8rem;
  page-break-inside: auto;
  break-inside: auto;
  box-shadow: 0 2px 8px rgba(0,80,134,0.04);
}
.homework-header-row {
  display: flex;
  background: #005086;
  color: #ffffff;
  font-weight: 800;
  border-bottom: 1.5px solid #005086;
  align-items: stretch;
  page-break-after: avoid;
  break-after: avoid;
}
.homework-bareme-header {
  width: 84px;
  min-width: 84px;
  background: #005086;
  color: #ffffff;
  border-right: 1.5px solid #ffffff;
  text-align: center;
  font-size: 0.85rem;
  padding: 0.45rem 0.35rem;
  white-space: nowrap;
  display: flex;
  align-items: center;
  justify-content: center;
}
.homework-content-header {
  flex: 1;
  background: #005086;
  color: #ffffff;
  font-weight: 800;
  font-size: 0.95rem;
  padding: 0.45rem 0.85rem;
  display: flex;
  align-items: center;
}
.homework-row {
  display: flex;
  border-bottom: 1px solid #cbd5e1;
  align-items: stretch;
  page-break-inside: avoid;
  break-inside: avoid;
}
.homework-row:last-child {
  border-bottom: none;
}
.homework-bareme-cell {
  width: 84px;
  min-width: 84px;
  background: #f8fafc;
  color: #475569;
  border-right: 1.5px solid #005086;
  white-space: nowrap;
  font-weight: 600;
  font-size: 0.82rem;
  text-align: center;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.45rem 0.3rem;
}
.homework-content-cell {
  flex: 1;
  padding: 0.55rem 0.85rem;
  font-size: 0.95rem;
  line-height: 1.6;
  color: #0f172a;
}
.homework-media-cell {
  text-align: center;
  padding: 0.55rem 0.85rem;
}
.homework-media-cell .modern-figure-wrapper {
  width: 100%;
  margin: 0.2rem auto !important;
}
.homework-media-cell img {
  max-width: 100% !important;
  height: auto !important;
  object-fit: contain;
}
.homework-table .katex,
.homework-content-cell .katex,
.homework-subq-item .katex,
.homework-row .katex {
  font-size: 1.0em !important;
  line-height: inherit !important;
}

@media print {
  .sections-container, .sections-list-container {
    overflow: visible !important;
  }
  .homework-sections-container,
  .sections-container.homework-sections-container,
  .sections-container:has(.homework-table),
  .sections-list-container:has(.homework-table) {
    column-count: 1 !important;
    display: block !important;
    width: 100% !important;
    column-rule: none !important;
  }
  .homework-table {
    display: table !important;
    width: 100% !important;
    max-width: 100% !important;
    border-collapse: collapse !important;
    border: 1.5px solid #005086 !important;
    overflow: visible !important;
    page-break-inside: auto !important;
    break-inside: auto !important;
  }
  .homework-header-row {
    display: table-row !important;
    background: #005086 !important;
    color: #ffffff !important;
    page-break-after: avoid !important;
    break-after: avoid !important;
  }
  .homework-row {
    display: table-row !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .homework-bareme-cell, .homework-bareme-header {
    display: table-cell !important;
    width: 75px !important;
    min-width: 75px !important;
    max-width: 75px !important;
    vertical-align: middle !important;
    background: #f8fafc !important;
    border-right: 1.5px solid #005086 !important;
  }
  .homework-bareme-header {
    background: #005086 !important;
    color: #ffffff !important;
    border-right: 1.5px solid #ffffff !important;
  }
  .homework-content-cell, .homework-content-header {
    display: table-cell !important;
    vertical-align: top !important;
    padding: 0.45rem 0.75rem !important;
  }
  .homework-content-header {
    background: #005086 !important;
    color: #ffffff !important;
  }
  .homework-table .katex,
  .homework-content-cell .katex,
  .homework-subq-item .katex {
    font-size: 1.0em !important;
  }
  .page-content,
  .modern-pro-layout {
    min-height: 0 !important;
    height: auto !important;
    display: block !important;
    padding: 0 !important;
    margin: 0 !important;
    box-shadow: none !important;
  }
  .modern-pro-layout .sections-container,
  .sections-container {
    flex: none !important;
    height: auto !important;
  }
  .exercises-two-columns {
    display: block !important;
    column-count: 2 !important;
    column-gap: 1.5rem !important;
    column-rule: 1px solid rgba(0, 80, 134, 0.2) !important;
    column-fill: auto !important;
    width: 100% !important;
  }
  .exercises-three-columns {
    display: block !important;
    column-count: 3 !important;
    column-gap: 1.2rem !important;
    column-rule: 1px solid rgba(0, 80, 134, 0.2) !important;
    column-fill: auto !important;
    width: 100% !important;
  }
  .exercises-two-columns > *,
  .exercises-three-columns > *,
  .exercise-wrapper,
  .exercise-no-solution,
  .exercise-has-solution,
  .modern-exercise-wrapper,
  .exercise-body,
  .modern-exercise-body {
    break-inside: auto !important;
    page-break-inside: auto !important;
    -webkit-column-break-inside: auto !important;
  }
  .exercise-item-row,
  .exercise-bullet-item,
  .exercise-question-item,
  .exercise-text-line,
  .list-item-row,
  .exercises-two-columns .exercise-body > div,
  .exercises-two-columns .exercise-body > span,
  .exercises-three-columns .exercise-body > div,
  .exercises-three-columns .exercise-body > span,
  .exercises-two-columns .katex-display,
  .exercises-three-columns .katex-display {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    -webkit-column-break-inside: auto !important;
  }
  .exercise-banner,
  .modern-exercise-banner {
    break-inside: avoid !important;
    break-after: avoid !important;
    page-break-after: avoid !important;
    -webkit-column-break-after: avoid !important;
  }
  .exercises-one-column {
    display: block !important;
    column-count: 1 !important;
    width: 100% !important;
  }
  .modern-pro-layout .fiche-header-modern-pro {
    display: grid !important;
    grid-template-columns: 1.22fr 1.65fr 1.05fr auto !important;
    width: 100% !important;
    box-sizing: border-box !important;
  }
  .modern-pro-layout .fiche-header {
    display: none !important;
  }
  .modern-pro-layout .fiche-footer-modern-pro {
    display: flex !important;
    justify-content: space-between !important;
    align-items: center !important;
    width: 100% !important;
    margin-top: 0.5rem !important;
    padding-top: 4px !important;
    padding-bottom: 2px !important;
    background: #ffffff !important;
    border-top: 1.2px solid rgba(0, 80, 134, 0.3) !important;
    page-break-inside: avoid !important;
    break-inside: avoid !important;
  }
  .modern-pro-layout .fiche-footer {
    display: none !important;
  }
  .page-content:not(.modern-pro-layout) .fiche-header-modern-pro,
  .page-content:not(.modern-pro-layout) .fiche-footer-modern-pro {
    display: none !important;
  }
  .page-content:not(.modern-pro-layout) .fiche-header {
    display: flex !important;
  }
  .page-content:not(.modern-pro-layout) .fiche-footer {
    display: block !important;
  }
  body.hide-solutions .solution-block,
  body.hide-solutions .homework-solution-row,
  body.hide-solutions .modern-solution-block {
    display: none !important;
  }
}
.exercises-one-column {
  display: block !important;
  column-count: 1 !important;
  width: 100% !important;
}
.modern-pro-layout .fiche-header-modern-pro {
  display: grid !important;
  grid-template-columns: 1.22fr 1.65fr 1.05fr auto !important;
  width: 100% !important;
  box-sizing: border-box !important;
}
.modern-pro-layout .fiche-header { display: none !important; }
.modern-pro-layout .fiche-footer-modern-pro { display: flex !important; }
.modern-pro-layout .fiche-footer { display: none !important; }

.page-content:not(.modern-pro-layout) .fiche-header-modern-pro { display: none !important; }
.page-content:not(.modern-pro-layout) .fiche-header { display: flex !important; }
.page-content:not(.modern-pro-layout) .fiche-footer-modern-pro { display: none !important; }
.page-content:not(.modern-pro-layout) .fiche-footer { display: block !important; }

.homework-content-header {
  font-size: 1.02rem;
  display: flex;
  align-items: center;
  font-weight: 800;
}
/* RTL support for homework table */
html[dir="rtl"] .homework-header-row,
html[dir="rtl"] .homework-row {
  flex-direction: row-reverse;
}
html[dir="rtl"] .homework-bareme-cell {
  border-right: none;
  border-left: 2px solid #005086;
}
html[dir="rtl"] .homework-bareme-header {
  border-right: none;
  border-left: 2px solid #ffffff;
}
html[dir="ltr"] .homework-content-cell {
  text-align: left !important;
  direction: ltr !important;
}
html[dir="rtl"] .homework-content-cell {
  text-align: right !important;
  direction: rtl !important;
}


</style>
</head>
<body class="${showSolutions ? '' : 'hide-solutions'}" style="font-family:${bodyFont}">

<!-- Print Hint Bar (visible on screen only) -->
<div class="print-hint" id="printHint">
  <div class="print-hint-msg">
    <span class="print-hint-icon">🖨️</span>
    <div class="print-hint-text">
      ${isArabic
      ? '<strong style="color:#38bdf8">الملف جاهز للطباعة أو الحفظ كـ PDF</strong><br><span>اضغط على <b>Ctrl+P</b> للطباعة.</span>'
      : '<strong>Fiche prête pour impression / Export PDF</strong><br><span>Appuyez sur <b>Ctrl+P</b>. Les boutons ci-dessous modifient la mise en page en temps réel.</span>'
    }
    </div>
  </div>
  <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
    ${!isHomework ? `
    <div class="style-toggle-container">
      <span style="font-size:0.72rem;color:rgba(255,255,255,0.85);font-weight:700;">${isArabic ? 'الأعمدة:' : 'Colonnes:'}</span>
      <button id="colBtn1" class="hint-style-btn ${columnsCount === 1 ? 'active' : ''}" onclick="setSeriesColumns(1)">1 ${isArabic ? 'عمود' : 'Col'}</button>
      <button id="colBtn2" class="hint-style-btn ${columnsCount === 2 ? 'active' : ''}" onclick="setSeriesColumns(2)">2 ${isArabic ? 'عمودين' : 'Cols'}</button>
      <button id="colBtn3" class="hint-style-btn ${columnsCount === 3 ? 'active' : ''}" onclick="setSeriesColumns(3)">3 ${isArabic ? 'أعمدة' : 'Cols'}</button>
    </div>` : ''}
    <div class="style-toggle-container">
      <span style="font-size:0.72rem;color:rgba(255,255,255,0.85);font-weight:700;">${isArabic ? 'الحلول:' : 'Solutions:'}</span>
      <button id="btnSolAvec" class="hint-style-btn ${showSolutions ? 'active' : ''}" onclick="setSeriesSolutions(true)">${isArabic ? 'مع الحلول' : 'Avec'}</button>
      <button id="btnSolSans" class="hint-style-btn ${!showSolutions ? 'active' : ''}" onclick="setSeriesSolutions(false)">${isArabic ? 'بدون' : 'Sans'}</button>
    </div>
    <div class="style-toggle-container">
      <span style="font-size:0.72rem;color:rgba(255,255,255,0.85);font-weight:700;">${isArabic ? 'النموذج:' : 'Style:'}</span>
      <button id="btnStyleModern" class="hint-style-btn ${isModernPro ? 'active' : ''}" onclick="setSeriesStyle('modern_pro_2026')">✨ ${isArabic ? 'عصري' : 'Moderne Pro'}</button>
      <button id="btnStyleClassic" class="hint-style-btn ${!isModernPro ? 'active' : ''}" onclick="setSeriesStyle('classic_original')">🏛️ ${isArabic ? 'كلاسيكي' : 'Classique'}</button>
    </div>
    <!-- Font size control -->
    <div class="style-toggle-container" style="gap:0.35rem;">
      <span style="font-size:0.72rem;color:rgba(255,255,255,0.85);font-weight:700;">${isArabic ? 'الخط:' : 'Police:'}</span>
      <button class="hint-style-btn" onclick="adjustFontSize(-0.5)" title="Réduire la taille">A−</button>
      <span id="fontSizeDisplay" style="font-size:0.72rem;color:#fff;min-width:2.5rem;text-align:center;font-weight:700;">10pt</span>
      <button class="hint-style-btn" onclick="adjustFontSize(0.5)" title="Augmenter la taille">A+</button>
    </div>
    <!-- Line spacing control -->
    <div class="style-toggle-container" style="gap:0.35rem;">
      <span style="font-size:0.72rem;color:rgba(255,255,255,0.85);font-weight:700;">${isArabic ? 'الفراغ:' : 'Interligne:'}</span>
      <button class="hint-style-btn" onclick="adjustLineHeight(-0.1)" title="Réduire l'interligne">↑↓−</button>
      <span id="lineHeightDisplay" style="font-size:0.72rem;color:#fff;min-width:2.2rem;text-align:center;font-weight:700;">1.6</span>
      <button class="hint-style-btn" onclick="adjustLineHeight(0.1)" title="Augmenter l'interligne">↑↓+</button>
    </div>
    <button class="hint-badge" onclick="printNow()">${isArabic ? '⚡ طباعة' : '⚡ Imprimer'}</button>
  </div>
</div>

<div class="page-content ${isModernPro ? 'modern-pro-layout' : ''}">
  <!-- HEADER -->
  ${(isExercises || isHomework) ? `
  <!-- MODERN PRO 2026 HEADER: exercises and homework -->
  <div class="fiche-header-modern-pro" style="${isModernPro ? 'display:grid;' : 'display:none;'} ${isArabic ? `font-family:${arabicFontFamily};` : ''}">
    <div class="modern-header-col modern-header-left">
      ${teacher ? `<div class="modern-header-row"><span class="modern-meta-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span><span class="modern-meta-label">${isArabic ? 'الأستاذ' : 'Prof'} :</span> <strong class="modern-meta-val">${esc(formatTeacherName(teacher))}</strong></div>` : ''}
      <div class="modern-header-row"><span class="modern-meta-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span><span class="modern-meta-label">${isArabic ? 'السنة الدراسية' : 'A.S'} :</span> <span class="modern-meta-val">${esc(academicYear)}</span></div>
      ${schools.length ? `<div class="modern-header-row"><span class="modern-meta-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l8-4 8 4v14"/><path d="M9 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4"/></svg></span><span class="modern-meta-label">${isArabic ? 'المؤسسة' : 'Établissement'} :</span> <span class="modern-meta-val">${esc(schools[0])}</span></div>` : ''}
    </div>
    <div class="modern-header-col modern-header-center">
      <div class="modern-header-title">${esc(title)}</div>
      <div class="modern-header-badge">
        <span class="modern-badge-dot"></span>
        <span>${isArabic ? (isHomework ? 'فرض محروس' : 'سلسلة تمارين') : (isHomework ? 'DEVOIR SURVEILLÉ' : 'SÉRIE D\'EXERCICES')}</span>
      </div>
    </div>
    <div class="modern-header-col modern-header-right">
      ${levelText ? `<div class="modern-level-box"><span class="modern-level-label">${isArabic ? 'المستوى' : 'Niveau'}</span><strong class="modern-level-val">${esc(levelText)}</strong></div>` : ''}
      ${schools.length > 1 ? `<div class="modern-subschool">${esc(schools[1])}</div>` : ''}
    </div>
    ${qrImageUrl ? `<div class="modern-header-col modern-header-qr">
      <a href="${esc(qrData)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; color:inherit; display:flex; flex-direction:column; align-items:center; cursor:pointer;" title="${esc(qrLinkTitle)}">
        <div class="modern-qr-box">
          <img src="${qrImageUrl}" class="modern-qr-img" alt="QR Code L'CONQ" />
        </div>
        <span class="modern-qr-text">${isArabic ? 'امسح للحل' : 'SOLUTION'}</span>
      </a>
    </div>` : ''}
  </div>

  <!-- CLASSIC ORIGINAL HEADER: exercises and homework -->
  <div class="fiche-header" style="${!isModernPro ? 'display:flex;' : 'display:none;'} ${isArabic ? `font-family:${arabicFontFamily};` : ''}">
    <div class="hcell h-left">
      ${teacher ? `<div class="header-info-row"><span class="info-label">${isArabic ? 'الأستاذ' : 'Prof'} :</span><strong class="info-val">${esc(formatTeacherName(teacher))}</strong></div>` : ''}
      <div class="header-info-row"><span class="info-label">${isArabic ? 'السنة الدراسية' : 'A.S'} :</span><span class="info-val">${esc(academicYear)}</span></div>
      ${schools.length ? `<div class="header-info-row"><span class="info-label">${isArabic ? 'المؤسسة' : 'Établissement'} :</span><span class="info-val">${esc(schools[0])}</span></div>` : ''}
    </div>
    <div class="hcell h-center">
      <div class="header-title-text">${esc(title)}</div>
      <div class="header-badge-type">${isArabic ? (isHomework ? 'فرض محروس' : 'سلسلة تمارين') : (isHomework ? 'Devoir Surveillé' : 'Série d\'exercices')}</div>
    </div>
    <div class="hcell h-right">
      ${levelText ? `<div class="header-info-row"><span class="info-label">${isArabic ? 'المستوى' : 'Niveau'} :</span><strong class="info-val-level">${esc(levelText)}</strong></div>` : ''}
      ${schools.length > 1 ? `<div class="header-info-row"><span class="info-label">${isArabic ? 'المؤسسة' : 'Lycée'} :</span><span class="info-val">${esc(schools[1])}</span></div>` : ''}
    </div>
    ${qrImageUrl ? `<div class="hcell h-page">
      <a href="${esc(qrData)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; color:inherit; display:flex; flex-direction:column; align-items:center; cursor:pointer;" title="${esc(qrLinkTitle)}">
        <div class="qr-wrapper">
          <img src="${qrImageUrl}" class="qr-img" alt="QR Code L'CONQ" />
        </div>
        <span class="qr-label">${isArabic ? 'التصحيح' : 'Solution'}</span>
      </a>
    </div>` : ''}
  </div>
  ` : `
  <!-- CLASSIC HEADER: lessons / courses -->
  ${(() => {
      const capacitesRaw = (lesson.header?.capacites_attendues || lesson.header?.capacites || lesson.content?.capacites_attendues || '').trim();
      const contenusRaw = (lesson.header?.contenus || lesson.header?.prerequisites || lesson.content?.contenus || '').trim();
      const leContenuRaw = (lesson.header?.le_contenu || lesson.header?.overview || lesson.content?.le_contenu || '').trim();
      const remarquesRaw = (lesson.header?.remarques || '').trim();
      const hasPedagogicalDetails = Boolean(capacitesRaw || contenusRaw || leContenuRaw);

      const academieVal = lesson.header?.academie || (isArabic ? 'فاس - مكناس' : 'FES-MEKNES');
      const directionVal = lesson.header?.direction || (isArabic ? 'مكناس' : 'MY');
      const etablissementVal = lesson.header?.etablissement || schools[0] || (isArabic ? '18 نونبر' : '18 NOVEMBRE');
      const degreVal = lesson.header?.degre_importance || '40%';

      if (!hasPedagogicalDetails) {
        // Sleek, compact academic header — saves 160px of space on Page 1!
        return `
      <div class="fiche-pedagogique-compact-header" style="${isArabic ? `font-family:${arabicFontFamily};direction:rtl;` : ''}">
        <div class="compact-title-cell">${esc(title)}</div>
        <div class="compact-meta-bar">
          <div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'الأكاديمية' : 'Académie'} :</span> <strong class="meta-val">${esc(academieVal)}</strong></div>
          <div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'المديرية الإقليمية' : 'Direction'} :</span> <strong class="meta-val">${esc(directionVal)}</strong></div>
          <div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'المؤسسة' : 'Établissement'} :</span> <strong class="meta-val">${esc(etablissementVal)}</strong></div>
          ${levelText ? `<div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'المستوى' : 'Niveau'} :</span> <strong class="meta-val level-val">${esc(levelText)}</strong></div>` : ''}
          ${teacher ? `<div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'الأستاذ' : 'Prof'} :</span> <strong class="meta-val">${esc(formatTeacherName(teacher))}</strong></div>` : ''}
          <div class="compact-meta-item"><span class="meta-lbl">${isArabic ? 'الأهمية' : 'Importance'} :</span> <span class="compact-badge-degre">${esc(degreVal)}</span></div>
        </div>
      </div>`;
      }

      // Full pedagogical table (when teacher entered competencies/contents) with dynamic heights
      return `
    <table class="fiche-pedagogique-header" style="${isArabic ? `font-family:${arabicFontFamily};direction:rtl;` : ''}">
      <tr>
        <!-- Left Side (73% width) -->
        <td style="width: 73%; padding: 0;" rowspan="1">
          <table style="width: 100%; border-collapse: collapse; height: 100%;">
            <tr>
              <td colspan="2" class="title-cell">
                ${esc(title)}
              </td>
            </tr>
            <tr>
              <td style="width: 50%; padding: 0;">
                <div class="header-section-title">${isArabic ? 'القدرات المنتظرة' : 'Les capacités attendues'}</div>
                <div style="padding: 5px 8px; font-size: 8pt; min-height: 24px; font-family: ${isArabic ? arabicFontFamily : 'inherit'}">
                  ${renderMath(capacitesRaw || '—')}
                </div>
              </td>
              <td style="width: 50%; padding: 0;">
                <div class="header-section-title">${isArabic ? 'المحتويات' : 'Contenus'}</div>
                <div style="padding: 5px 8px; font-size: 8pt; min-height: 24px; font-family: ${isArabic ? arabicFontFamily : 'inherit'}">
                  ${renderMath(contenusRaw || '—')}
                </div>
              </td>
            </tr>
            ${leContenuRaw ? `
            <tr>
              <td colspan="2" style="padding: 0;">
                <div class="header-section-title">${isArabic ? 'المحتوى' : 'Le contenu'}</div>
                <div style="padding: 5px 8px; font-size: 8pt; min-height: 24px; font-family: ${isArabic ? arabicFontFamily : 'inherit'}">
                  ${renderMath(leContenuRaw)}
                </div>
              </td>
            </tr>` : ''}
          </table>
        </td>
        
        <!-- Right Side (27% width) -->
        <td style="width: 27%; padding: 0;">
          <table class="right-info-table" style="width: 100%; border-collapse: collapse; height: 100%;">
            <tr>
              <td style="font-family: ${isArabic ? arabicFontFamily : 'inherit'}"><strong>${isArabic ? 'الأكاديمية' : 'Académie'} :</strong><br/>${esc(academieVal)}</td>
            </tr>
            <tr>
              <td style="font-family: ${isArabic ? arabicFontFamily : 'inherit'}"><strong>${isArabic ? 'المديرية الإقليمية' : 'Direction Provinciale'} :</strong><br/>${esc(directionVal)}</td>
            </tr>
            <tr>
              <td style="font-family: ${isArabic ? arabicFontFamily : 'inherit'}"><strong>${isArabic ? 'المؤسسة' : 'Etablissement'} :</strong><br/>${esc(etablissementVal)}</td>
            </tr>
            <tr>
              <td style="font-family: ${isArabic ? arabicFontFamily : 'inherit'}">
                <strong>${isArabic ? 'الأهمية' : "Degré d'importance"} :</strong><br/>
                <span style="background-color: #fef08a; padding: 1px 5px; font-weight: 800; color: #854d0e; font-size: 8.5pt; display: inline-block; margin-top: 2px;">${esc(degreVal)}</span>
              </td>
            </tr>
            ${remarquesRaw ? `
            <tr>
              <td style="font-family: ${isArabic ? arabicFontFamily : 'inherit'}; border-bottom: none;">
                <strong>${isArabic ? 'ملاحظات' : 'Remarques'} :</strong><br/>
                ${renderMath(remarquesRaw)}
              </td>
            </tr>` : ''}
          </table>
        </td>
      </tr>
    </table>`;
    })()}
  `}

  <!-- BANNER: only for classic (non-exercise/non-homework) docs -->
  ${/* No duplicate banner — title is already in the header table */''}

  <!-- SECTIONS -->
  <div class="sections-container ${columnsClass}">
    ${sectionsHtml}
  </div>

  <!-- FOOTER -->
  <div class="fiche-footer-modern-pro" style="${isModernPro ? 'display:flex;' : 'display:none;'}">
    <div class="footer-meta-left">
      <span>${esc(teacher || (isArabic ? 'الأستاذ' : 'L\'CONQ'))}</span>
      ${schools.length ? ` · <span>${esc(schools[0])}</span>` : ''}
    </div>
    <div class="footer-meta-center">
      <span>${esc(title)}</span>
    </div>
    <div class="footer-meta-right">
      <span>${esc(levelText || "L'CONQ ACADÉMIE")}</span>
    </div>
  </div>
  <div class="fiche-footer" style="${!isModernPro ? 'display:block;' : 'display:none;'}"></div>
</div>

<script>
// ── State ────────────────────────────────────────────────────────────────────
var _isHomework = ${isHomework ? 'true' : 'false'};
var _currentFontSize = parseFloat(localStorage.getItem('pdf_font_size') || localStorage.getItem('pdf_font_size_pt') || '${resolvedLessonFontPt}');
var _currentLineHeight = parseFloat(localStorage.getItem('pdf_line_height') || '1.6');
var _currentColumns = _isHomework ? 1 : (parseInt(localStorage.getItem('pdf_series_columns') || '${columnsCount}', 10) || ${columnsCount});
var _currentShowSolutions = localStorage.getItem('pdf_series_solutions') !== null 
  ? (localStorage.getItem('pdf_series_solutions') === 'true') 
  : ${showSolutions ? 'true' : 'false'};
var _currentStyle = localStorage.getItem('pdf_series_style') || '${isModernPro ? 'modern_pro_2026' : 'classic_original'}';

// ── Helper: toggle active class within a sibling group ──────────────────────
function _setActiveBtn(activeId, groupIds) {
  groupIds.forEach(function(id) {
    var el = document.getElementById(id);
    if (el) el.classList.toggle('active', id === activeId);
  });
}

// ── Colonnes ─────────────────────────────────────────────────────────────────
function setSeriesColumns(cols) {
  try {
    if (_isHomework) {
      cols = 1;
    } else {
      localStorage.setItem('pdf_series_columns', cols);
    }
    _currentColumns = cols;
    var container = document.querySelector('.sections-container');
    if (container) {
      container.classList.remove('exercises-one-column', 'exercises-two-columns', 'exercises-three-columns');
      if (cols === 1 || _isHomework) {
        container.classList.add('exercises-one-column');
        if (_isHomework) container.classList.add('homework-sections-container');
      } else if (cols === 3) {
        container.classList.add('exercises-three-columns');
      } else {
        container.classList.add('exercises-two-columns');
      }
    }
    _setActiveBtn('colBtn' + cols, ['colBtn1','colBtn2','colBtn3']);
    _applyPrintStyles();
  } catch (err) { console.error(err); }
}

// ── Solutions ─────────────────────────────────────────────────────────────────
var _pdfTitleSubject = ${JSON.stringify(pdfDocumentTitleSubject).replace(/<\/script>/gi, '<\\/script>')};
var _pdfTitleCorrige = ${JSON.stringify(pdfDocumentTitleCorrige).replace(/<\/script>/gi, '<\\/script>')};
function setSeriesSolutions(val) {
  try {
    localStorage.setItem('pdf_series_solutions', val);
    _currentShowSolutions = val;
    if (val) document.body.classList.remove('hide-solutions');
    else document.body.classList.add('hide-solutions');
    document.title = val ? _pdfTitleCorrige : _pdfTitleSubject;
    _setActiveBtn(val ? 'btnSolAvec' : 'btnSolSans', ['btnSolAvec','btnSolSans']);
    _applyPrintStyles();
  } catch (err) { console.error(err); }
}

// ── Style (Modern Pro / Classique) ────────────────────────────────────────────
function setSeriesStyle(style) {
  try {
    localStorage.setItem('pdf_series_style', style);
    _currentStyle = style;
    var pc = document.querySelector('.page-content');
    if (pc) {
      if (style === 'modern_pro_2026') pc.classList.add('modern-pro-layout');
      else pc.classList.remove('modern-pro-layout');
    }
    // Toggle header visibility
    var modernHeader = document.querySelector('.fiche-header-modern-pro');
    var classicHeader = document.querySelector('.fiche-header');
    if (modernHeader) modernHeader.style.display = (style === 'modern_pro_2026') ? 'flex' : 'none';
    if (classicHeader) classicHeader.style.display = (style === 'classic_original') ? 'flex' : 'none';
    // Modern footer
    var modernFooter = document.querySelector('.fiche-footer-modern-pro');
    var classicFooter = document.querySelector('.fiche-footer');
    if (modernFooter) modernFooter.style.display = (style === 'modern_pro_2026') ? 'flex' : 'none';
    if (classicFooter) classicFooter.style.display = (style === 'classic_original') ? 'block' : 'none';
    _setActiveBtn(style === 'modern_pro_2026' ? 'btnStyleModern' : 'btnStyleClassic', ['btnStyleModern','btnStyleClassic']);
    _applyPrintStyles();
  } catch (err) { console.error(err); }
}

// ── Dynamic print style injector ─────────────────────────────────────────────
// Applies font size, line height, columns, and solutions both on screen and in @media print.
function _applyPrintStyles() {
  var tag = document.getElementById('_dynamicPrintStyle');
  if (!tag) {
    tag = document.createElement('style');
    tag.id = '_dynamicPrintStyle';
    document.head.appendChild(tag);
  }

  var contentSelectors = [
    '.sections-container',
    '.sections-list-container',
    '.sections-container .exercise-body',
    '.sections-container .modern-exercise-body',
    '.sections-container .exercise-text-line',
    '.sections-container .exercise-item-row',
    '.sections-container .exercise-bullet-item',
    '.sections-container .exercise-question-item',
    '.sections-container .exercise-statement',
    '.sections-container .list-item-row',
    '.sections-container .homework-content-cell',
    '.sections-container .homework-bareme-cell',
    '.sections-container .solution-block',
    '.sections-container .modern-solution-block',
    '.sections-container .solution-content',
    '.sections-container .markdown-table',
    '.sections-container .markdown-table th',
    '.sections-container .markdown-table td',
    '.sections-container .sheet-table',
    '.sections-container .sheet-table th',
    '.sections-container .sheet-table td',
    '.sections-container p',
    '.sections-container li',
    '.sections-container dd',
    '.sections-container dt',
    '.sections-container td',
    '.sections-container blockquote'
  ].join(',\\n');

  var css = [
    contentSelectors + ' {',
    '  font-size: ' + _currentFontSize + 'pt !important;',
    '  line-height: ' + _currentLineHeight + ' !important;',
    '}',
    '.katex, .homework-table .katex, .homework-content-cell .katex, .homework-subq-item .katex, .katex-inline .katex {',
    '  font-size: 1.0em !important;',
    '}',
    '/* KaTeX root index & exponent protection in dynamic print styles (KaTeX 0.19.1 + legacy) */',
    '.katex .sqrt > .root, .katex .sqrt > .katex-root { font-size: 1.0em !important; }',
    '.katex .sqrt > .root .sizing, .katex .sqrt > .root .sizing.size1, .katex .sqrt > .root .sizing.reset-size6.size1, .katex .sqrt > .katex-root .katex-sizing, .katex .sqrt > .katex-root .katex-sizing.size1, .katex .sqrt > .katex-root .katex-sizing.reset-size6.size1 { font-size: 0.58em !important; }',
    '.katex .sqrt > .root .sizing > span, .katex .sqrt > .root .sizing .mord, .katex .sqrt > .root .sizing .mtight, .katex .sqrt > .katex-root .katex-sizing > span, .katex .sqrt > .katex-root .katex-sizing .mord, .katex .sqrt > .katex-root .katex-sizing .mtight { font-size: inherit !important; }',
    '.katex .msupsub { font-size: 1.0em !important; }',
    '.katex .msupsub .sizing.size3, .katex .msupsub .sizing.reset-size6.size3, .katex .msupsub .katex-sizing.size3, .katex .msupsub .katex-sizing.reset-size6.size3, .katex .msupsub .vlist-t .sizing.size3, .katex .msupsub .vlist-t .katex-sizing.size3, .katex .msupsub .vlist-t:not(.vlist-t2) .sizing.size3, .katex .msupsub .vlist-t:not(.vlist-t2) .katex-sizing.size3 { font-size: 0.70em !important; }',
    '.katex .msupsub .sizing > span, .katex .msupsub .sizing .mord, .katex .msupsub .sizing .mtight, .katex .msupsub .katex-sizing > span, .katex .msupsub .katex-sizing .mord, .katex .msupsub .katex-sizing .mtight { font-size: inherit !important; }',
    '@media print {',
    '  ' + contentSelectors + ' {',
    '    font-size: ' + _currentFontSize + 'pt !important;',
    '    line-height: ' + _currentLineHeight + ' !important;',
    '  }',
    '  .katex, .homework-table .katex, .homework-content-cell .katex, .homework-subq-item .katex, .katex-inline .katex {',
    '    font-size: 1.0em !important;',
    '  }',
    '  .katex .sqrt > .root, .katex .sqrt > .katex-root { font-size: 1.0em !important; }',
    '  .katex .sqrt > .root .sizing, .katex .sqrt > .root .sizing.size1, .katex .sqrt > .root .sizing.reset-size6.size1, .katex .sqrt > .katex-root .katex-sizing, .katex .sqrt > .katex-root .katex-sizing.size1, .katex .sqrt > .katex-root .katex-sizing.reset-size6.size1 { font-size: 0.58em !important; }',
    '  .katex .sqrt > .root .sizing > span, .katex .sqrt > .root .sizing .mord, .katex .sqrt > .root .sizing .mtight, .katex .sqrt > .katex-root .katex-sizing > span, .katex .sqrt > .katex-root .katex-sizing .mord, .katex .sqrt > .katex-root .katex-sizing .mtight { font-size: inherit !important; }',
    '  .katex .msupsub { font-size: 1.0em !important; }',
    '  .katex .msupsub .sizing.size3, .katex .msupsub .sizing.reset-size6.size3, .katex .msupsub .katex-sizing.size3, .katex .msupsub .katex-sizing.reset-size6.size3, .katex .msupsub .vlist-t .sizing.size3, .katex .msupsub .vlist-t .katex-sizing.size3, .katex .msupsub .vlist-t:not(.vlist-t2) .sizing.size3, .katex .msupsub .vlist-t:not(.vlist-t2) .katex-sizing.size3 { font-size: 0.70em !important; }',
    '  .katex .msupsub .sizing > span, .katex .msupsub .sizing .mord, .katex .msupsub .sizing .mtight, .katex .msupsub .katex-sizing > span, .katex .msupsub .katex-sizing .mord, .katex .msupsub .katex-sizing .mtight { font-size: inherit !important; }',
    '}',
    '.exercises-one-column { column-count: 1 !important; display: block !important; width: 100% !important; column-rule: none !important; }',
    '.homework-sections-container, .sections-container.homework-sections-container, .sections-container:has(.homework-table), .sections-list-container:has(.homework-table) { column-count: 1 !important; display: block !important; width: 100% !important; column-rule: none !important; }',
    '.homework-table { width: 100% !important; max-width: 100% !important; }',
    (_isHomework ? '' : '.exercises-two-columns { column-count: 2 !important; display: block !important; width: 100% !important; }'),
    (_isHomework ? '' : '.exercises-three-columns { column-count: 3 !important; display: block !important; width: 100% !important; }'),
    '.exercises-two-columns .katex-display, .exercises-three-columns .katex-display { display: block !important; max-width: 100% !important; margin: 0.35em auto !important; text-align: center !important; }',
    '.exercises-two-columns .katex-inline, .exercises-three-columns .katex-inline, .exercises-two-columns .inline-math-container, .exercises-three-columns .inline-math-container { display: inline !important; white-space: normal !important; max-width: 100% !important; }',
    '.exercises-two-columns .katex, .exercises-three-columns .katex, .exercises-two-columns .katex-html, .exercises-three-columns .katex-html { white-space: normal !important; max-width: 100% !important; }',
    '.exercises-two-columns .katex .base, .exercises-three-columns .katex .base { max-width: 100% !important; }',
    '@media print {',
    '  .theory-section-wrapper, .theory-box-content, .sections-container > div, .exercise-wrapper, .modern-exercise-wrapper { break-inside: auto !important; page-break-inside: auto !important; }',
    '  .section-header-row, .section-badge, .doc-badge-pill, .exercise-banner, .modern-exercise-banner, .solution-title, .fiche-pedagogique-header, .fiche-pedagogique-compact-header, h1, h2, h3, h4 { break-inside: avoid !important; break-after: avoid !important; page-break-after: avoid !important; }',
    '  .exercise-item-row, .exercise-bullet-item, .exercise-question-item, .bullet-item, .highlight-box, .modern-figure-wrapper, .side-image-wrapper, .side-by-side-container, .notation-column { break-inside: avoid !important; page-break-inside: avoid !important; }',
    '  .exercises-one-column { column-count: 1 !important; display: block !important; width: 100% !important; column-rule: none !important; }',
    '  .homework-sections-container, .sections-container.homework-sections-container, .sections-container:has(.homework-table), .sections-list-container:has(.homework-table) { column-count: 1 !important; display: block !important; width: 100% !important; column-rule: none !important; }',
    '  .homework-table { display: table !important; width: 100% !important; max-width: 100% !important; border-collapse: collapse !important; break-inside: auto !important; page-break-inside: auto !important; }',
    '  .homework-row { display: table-row !important; width: 100% !important; break-inside: avoid !important; page-break-inside: avoid !important; }',
    '  .homework-bareme-cell, .homework-bareme-header { display: table-cell !important; width: 84px !important; min-width: 84px !important; max-width: 84px !important; white-space: nowrap !important; }',
    '  .homework-content-cell, .homework-content-header { display: table-cell !important; width: auto !important; }',
    '  ' + (_isHomework ? '' : '.exercises-two-columns { column-count: 2 !important; display: block !important; width: 100% !important; }'),
    '  ' + (_isHomework ? '' : '.exercises-three-columns { column-count: 3 !important; display: block !important; width: 100% !important; }'),
    '  .exercises-two-columns .katex-display, .exercises-three-columns .katex-display { display: block !important; max-width: 100% !important; margin: 0.35em auto !important; text-align: center !important; }',
    '  .exercises-two-columns .katex-inline, .exercises-three-columns .katex-inline, .exercises-two-columns .inline-math-container, .exercises-three-columns .inline-math-container { display: inline !important; white-space: normal !important; max-width: 100% !important; }',
    '  .exercises-two-columns .katex, .exercises-three-columns .katex, .exercises-two-columns .katex-html, .exercises-three-columns .katex-html { white-space: normal !important; max-width: 100% !important; }',
    '  .exercises-two-columns .katex .base, .exercises-three-columns .katex .base { max-width: 100% !important; }',
    '}'
  ];

  if (!_currentShowSolutions) {
    css.push(
      'body.hide-solutions .solution-block, body.hide-solutions .modern-solution-block, body.hide-solutions .homework-solution-row { display: none !important; }',
      '@media print { body.hide-solutions .solution-block, body.hide-solutions .modern-solution-block, body.hide-solutions .homework-solution-row { display: none !important; } }'
    );
  } else {
    css.push(
      '.solution-block, .modern-solution-block { display: block !important; }',
      '.homework-solution-row { display: flex !important; }',
      '@media print { .solution-block, .modern-solution-block { display: block !important; } .homework-solution-row { display: table-row !important; } }'
    );
  }

  tag.textContent = css.join('\\n');
}

// ── Font Size ─────────────────────────────────────────────────────────────────
function adjustFontSize(delta) {
  try {
    _currentFontSize = Math.max(7, Math.min(16, Math.round((_currentFontSize + delta) * 10) / 10));
    localStorage.setItem('pdf_font_size_pt', _currentFontSize);
    _applyPrintStyles();
    var display = document.getElementById('fontSizeDisplay');
    if (display) display.textContent = _currentFontSize + 'pt';
  } catch (err) { console.error(err); }
}

// ── Line Height ───────────────────────────────────────────────────────────────
function adjustLineHeight(delta) {
  try {
    _currentLineHeight = Math.max(1.0, Math.min(3.0, Math.round((_currentLineHeight + delta) * 10) / 10));
    localStorage.setItem('pdf_line_height', _currentLineHeight);
    _applyPrintStyles();
    var display = document.getElementById('lineHeightDisplay');
    if (display) display.textContent = _currentLineHeight.toFixed(1);
  } catch (err) { console.error(err); }
}

// ── Dynamic Math & Element Auto-Fit Scaler ────────────────────────────────────
// Scans for any formulas or text that exceed column width and scales font-size smoothly to fit 100%
function _fitFormulasToColumns() {
  try {
    var targets = document.querySelectorAll('.katex-display, .katex-inline, .inline-math-container, .exercise-item-row, .exercise-text-line');
    targets.forEach(function(el) {
      var container = el.closest('.exercise-body, .modern-exercise-body, .homework-content-cell, .sections-container > div, .bullet-item');
      if (container) {
        var inner = el.querySelector('.katex-html') || el.querySelector('.katex') || el;
        var avail = (container.clientWidth || container.offsetWidth) - 10;
        if (avail > 40 && inner.scrollWidth > avail) {
          var ratio = Math.max(0.68, Math.min(1, avail / inner.scrollWidth));
          if (ratio < 0.98) {
            el.style.fontSize = (ratio * 100).toFixed(1) + '%';
            el.style.lineHeight = '1.25';
          }
        }
      }
    });
    if (window.__lconqFixKatexPrintSvgs) window.__lconqFixKatexPrintSvgs();
  } catch(e) {}
}

// ── Print ─────────────────────────────────────────────────────────────────────
async function printNow() {
  _applyPrintStyles();
  _fitFormulasToColumns();
  await document.fonts.ready;
  await new Promise(r => setTimeout(r, 600));
  _fitFormulasToColumns();
  if (window.__lconqFixKatexPrintSvgs) window.__lconqFixKatexPrintSvgs();
  var hint = document.getElementById('printHint');
  if (hint) hint.style.display = 'none';
  window.print();
  if (hint) hint.style.display = 'flex';
}

window.addEventListener('beforeprint', function() {
  _applyPrintStyles();
  _fitFormulasToColumns();
});
window.addEventListener('resize', function() {
  _fitFormulasToColumns();
});

// ── Init: restore saved state on page load ──────────────────────────────────
(function init() {
  if (_isHomework) {
    setSeriesColumns(1);
  } else if (_currentColumns) {
    setSeriesColumns(_currentColumns);
  }
  setSeriesSolutions(_currentShowSolutions);
  if (_currentStyle) setSeriesStyle(_currentStyle);
  _applyPrintStyles();
  var fDisplay = document.getElementById('fontSizeDisplay');
  if (fDisplay) fDisplay.textContent = _currentFontSize + 'pt';
  var lDisplay = document.getElementById('lineHeightDisplay');
  if (lDisplay) lDisplay.textContent = _currentLineHeight.toFixed(1);
})();

// Auto-print when ready
printNow();
</script>

</body>
</html>`;
};


/* ── Open the lesson HTML in a new window ── */
export const openLessonPrintWindow = (lesson, settings = {}) => {
  const isHomework = Boolean(
    lesson?.docType === 'homework' ||
    lesson?.type === 'homework' ||
    lesson?.content?.doc_type === 'homework' ||
    lesson?.content?.type === 'homework' ||
    lesson?.content?.header?.doc_type === 'homework' ||
    lesson?.isHomework ||
    /devoir|فرض|contr[ôo]le/i.test(lesson?.title || lesson?.content?.header?.fiche_title || lesson?.content?.header?.prep_title || '')
  );
  if (isHomework) {
    settings = { ...settings, columnsCount: 1 };
  }

  const isSeriesOrHomework = isHomework || lesson?.docType === 'exercises' || lesson?.content?.doc_type === 'exercises' || /سلسلة|s[ée]rie/i.test(lesson?.title || '');
  const isNat = !isSeriesOrHomework && Boolean(lesson?.docType === 'national' || lesson?.content?.doc_type === 'national' || lesson?.content?.header?.is_national_exam || lesson?.is_national_exam);
  if (isNat) {
    return openNationalExamPrintWindow(lesson?.content || lesson, settings);
  }

  // Check explicit layout mode
  const isForceStandard = settings?.layoutMode === 'standard' || settings?.forceStandard === true;
  const isForceSummary = settings?.layoutMode === 'summary' || settings?.layoutMode === 'three_columns';

  if (!isForceStandard) {
    const isSummary = isForceSummary || (!isSeriesOrHomework && Boolean(
      lesson?.docType === 'summary' ||
      lesson?.content?.doc_type === 'summary' ||
      lesson?.is_summary ||
      lesson?.content?.header?.is_summary ||
      /ملخص|r[ée]sum[ée]|synth[èe]se/i.test(lesson?.title || lesson?.content?.header?.fiche_title || '')
    ));
    if (isSummary) {
      return openCourseSummaryPrintWindow(lesson, settings);
    }
  }

  const html = generateLessonHTML(lesson, settings);
  const title = lesson?.content?.header?.fiche_title || lesson?.title || 'Fiche_de_cours';

  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768;

  if (isMobile) {
    const mobileHtml = injectKatexPrintFixHtml(html);
    const blob = new Blob([mobileHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  // Store the HTML so the print window can re-render if needed
  try { localStorage.setItem('print_html_series', html); } catch (_) { }

  // Expose regeneration function so child window can request a new render
  window._regeneratePrintHTML = (childWin, newStyle) => {
    const newHtml = generateLessonHTML(lesson, { ...settings, style: newStyle });
    try { localStorage.setItem('print_html_series', newHtml); } catch (_) { }
    openHtmlPrintWindow(newHtml, { existingWindow: childWin });
  };

  openHtmlPrintWindow(html, {
    features: 'width=960,height=720,scrollbars=yes',
    fallbackAlert: 'Veuillez autoriser les popups pour ce site.',
  });
};
