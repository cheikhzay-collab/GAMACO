// src/utils/mathEnvHelper.js
// Pure helpers for normalizing LaTeX math environments without corrupting
// enclosing or trailing `$...$` delimiters, and deduplicating sec.content vs sec.items.

const MATH_ENV_NAMES = 'cases|aligned|matrix|pmatrix|vmatrix|array|gather|split|bmatrix|Bmatrix';
const HAS_MATH_ENV_RE = new RegExp(`\\\\begin\\{(${MATH_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\1\\}`);
const LAST_MATH_ENV_RE = new RegExp(`\\\\end\\{(?:${MATH_ENV_NAMES})\\}(?:\\s*\\\\right\\.)?`, 'g');
const BARE_ENV_PATTERN = new RegExp(
  `(?:(?:\\$\\$|\\$)\\s*)?((?:(?:[a-zA-Z0-9_'\\(\\)\\s\\^\\{\\}\\[\\]+\\\\-]+|\\\\left\\.?|\\\\left\\\\\\{)\\s*[:=]\\s*)?\\\\begin\\{(${MATH_ENV_NAMES})\\}[\\s\\S]*?\\\\end\\{\\2\\}(?:\\s*\\\\right\\.)?)(?:\\s*(?:\\$\\$|\\$))?`,
  'g'
);

/**
 * Splits a string into balanced `$$...$$` / `$...$` math segments and plain text segments.
 * Escaped `\$` does not start or close a math delimiter.
 */
export function splitBalancedMathSegments(text) {
  if (!text || typeof text !== 'string') return [];
  const segments = [];
  let buf = '';
  let i = 0;

  while (i < text.length) {
    if (text[i] === '\\' && text[i + 1] === '$') {
      buf += '\\$';
      i += 2;
      continue;
    }

    if (text[i] === '$' && text[i + 1] === '$') {
      let j = i + 2;
      let found = -1;
      while (j < text.length - 1) {
        if (text[j] === '\\' && text[j + 1] === '$') { j += 2; continue; }
        if (text[j] === '$' && text[j + 1] === '$') { found = j; break; }
        j++;
      }
      if (found !== -1) {
        if (buf) { segments.push({ isMath: false, raw: buf }); buf = ''; }
        const content = text.slice(i + 2, found);
        segments.push({ isMath: true, delim: '$$', content, raw: text.slice(i, found + 2) });
        i = found + 2;
        continue;
      }
    }

    if (text[i] === '$') {
      let j = i + 1;
      let found = -1;
      while (j < text.length) {
        if (text[j] === '\\' && text[j + 1] === '$') { j += 2; continue; }
        if (text[j] === '$' && text[j + 1] === '$') { j += 2; continue; }
        if (text[j] === '$') { found = j; break; }
        j++;
      }
      if (found !== -1) {
        if (buf) { segments.push({ isMath: false, raw: buf }); buf = ''; }
        const content = text.slice(i + 1, found);
        segments.push({ isMath: true, delim: '$', content, raw: text.slice(i, found + 1) });
        i = found + 1;
        continue;
      }
    }

    buf += text[i];
    i++;
  }

  if (buf) segments.push({ isMath: false, raw: buf });
  return segments;
}

/**
 * Returns true if a trailing tail after `\end{env}` consists purely of math notation
 * (e.g. `; (\forall n \in \mathbb{N})`, `\quad x > 0`) rather than prose sentences.
 */
export function isTrailingMathCondition(tail) {
  const trimmed = String(tail || '').trim();
  if (!trimmed) return true;
  if (/[\u0600-\u06FF]/.test(trimmed)) return false;
  if (/\n\s*(?:[①②③④⑤⑥⑦⑧⑨⑩•#]|(?:\*\*)?\d+[.)])/.test(trimmed)) return false;

  // Strip LaTeX commands (\forall, \mathbb, etc.) and short single/two-letter identifiers
  const stripped = trimmed
    .replace(/\\text\{[^{}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[^a-zA-ZÀ-ÿ\s]/g, ' ');
  const words = stripped.split(/\s+/).filter(Boolean);
  return !words.some(w => w.length >= 3);
}

/**
 * Normalizes math environments (`cases`, `aligned`, `array`, etc.) into display math blocks
 * while preserving trailing mathematical conditions inside balanced delimiters and repairing
 * orphaned closing `$` / `$$` after `\end{env}$$ ; (\forall ...)`.
 */
export function normalizeMathEnvironments(text, { cleanCline = true } = {}) {
  if (!text || typeof text !== 'string') return text;

  const maybeCleanCline = (s) => (cleanCline ? s.replace(/\\cline\s*(?:\{[0-9\- ]+\}|[0-9\- ]+)/g, '\\hline') : s);

  const segments = splitBalancedMathSegments(text);
  let res = segments.map((seg) => {
    if (seg.isMath) {
      if (!HAS_MATH_ENV_RE.test(seg.content)) {
        return seg.raw;
      }
      const cleanedInner = maybeCleanCline(seg.content);
      let lastEnd = -1;
      LAST_MATH_ENV_RE.lastIndex = 0;
      let m;
      while ((m = LAST_MATH_ENV_RE.exec(cleanedInner)) !== null) {
        lastEnd = m.index + m[0].length;
      }
      const afterEnv = lastEnd !== -1 ? cleanedInner.slice(lastEnd) : '';

      if (seg.delim === '$$' || !afterEnv.trim() || isTrailingMathCondition(afterEnv)) {
        return `\n\n$$${cleanedInner.trim()}$$\n\n`;
      }

      // Single `$` around \begin{env}...\end{env} leaked into following prose because closing `$` was omitted
      const beforeAndEnv = cleanedInner.slice(0, lastEnd).trim();
      return `\n\n$$${beforeAndEnv}$$\n\n${afterEnv.replace(/^\s+/, '')}${seg.delim}`;
    }

    return seg.raw.replace(BARE_ENV_PATTERN, (_, body) => {
      let cleanBody = maybeCleanCline(body).trim();
      cleanBody = cleanBody.replace(/^\${1,2}/, '').replace(/\${1,2}$/, '').trim();
      return `\n\n$$${cleanBody}$$\n\n`;
    });
  }).join('');

  // Retroactively heal already-broken stored text where `; (\forall ...)$` was left outside `$$...$$`
  const brokenTrailerRe = new RegExp(
    `(\\$\\$[\\s\\S]*?\\\\end\\{(?:${MATH_ENV_NAMES})\\}(?:\\s*\\\\right\\.)?\\s*\\$\\$)([ \\t]*\\n+[ \\t]*|[ \\t]*)([;,:\\s]*\\(?[^$\\n]{1,140}?)(\\$\\$|\\$)`,
    'g'
  );

  res = res.replace(brokenTrailerRe, (full, envBlock, ws, trailer, closingDelim) => {
    const hasLatexCmd = /\\(?:forall|exists|in|notin|mathbb|le|ge|leq|geq|neq|equiv|approx|quad|qquad|cdot|times|frac|dfrac|subset|supset)/.test(trailer);
    if (!hasLatexCmd || !isTrailingMathCondition(trailer)) {
      return full;
    }
    const leadMatch = trailer.match(/^([;,:\s]*)(.*)$/);
    const leadingPunct = leadMatch ? leadMatch[1] : '';
    const mathCore = (leadMatch ? leadMatch[2] : trailer).trim();
    if (!mathCore) return full;
    return `${envBlock}${ws}${leadingPunct}$${mathCore}$`;
  });

  return res.replace(/\n{3,}/g, '\n\n');
}

const normalizeForOverlap = (str) => String(str || '')
  .replace(/\$+/g, '')
  .replace(/\*\*/g, '')
  .replace(/\\[a-zA-Z]+/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, '')
  .toLowerCase();

/**
 * Determines whether `sec.content` and non-media `sec.items` duplicate each other,
 * returning `{ showContent, showItems }` so neither section part renders twice.
 */
export function resolveSectionContentVsItems(sec) {
  const rawContent = (sec?.content || '').trim();
  const textItems = (sec?.items || []).filter((it) => {
    if (!it || it.type === 'image' || it.type === 'table') return false;
    const t = typeof it === 'string' ? it : (it.text || it.content || '');
    return String(t).trim().length > 0;
  });

  if (!rawContent && textItems.length === 0) return { showContent: false, showItems: false };
  if (!rawContent) return { showContent: false, showItems: true };
  if (textItems.length === 0) return { showContent: true, showItems: false };

  const normC = normalizeForOverlap(rawContent);
  const firstText = typeof textItems[0] === 'string' ? textItems[0] : (textItems[0].text || textItems[0].content || '');
  const normFirst = normalizeForOverlap(firstText);
  const normAll = normalizeForOverlap(
    textItems.map(it => (typeof it === 'string' ? it : (it.text || it.content || ''))).join(' ')
  );

  if (!normC) return { showContent: false, showItems: true };

  const pLen = Math.min(30, normC.length, normFirst.length);
  const sameStart = pLen >= 10 && (normC.startsWith(normFirst.slice(0, pLen)) || normFirst.startsWith(normC.slice(0, pLen)));

  // Prefer structured `items` whenever they already cover `content`
  if (
    normAll.includes(normC) ||
    (normAll.length >= normC.length * 0.85 && (sameStart || normAll.includes(normC.slice(0, Math.min(45, normC.length)))))
  ) {
    return { showContent: false, showItems: true };
  }

  // Otherwise if `content` strictly supersedes partial/stale `items`, show `content` only
  if (normC.includes(normAll) || (normC.length > normAll.length * 1.1 && sameStart)) {
    return { showContent: true, showItems: false };
  }

  return { showContent: true, showItems: true };
}

/**
 * Unifies `sec.content` and non-media text items from `sec.items` without duplication.
 * Prevents homework preambles in `sec.content` from hiding numbered questions stored in `sec.items`.
 */
export function buildUnifiedSectionText(sec) {
  if (!sec || typeof sec !== 'object') return '';
  const { showContent, showItems } = resolveSectionContentVsItems(sec);
  const parts = [];
  if (showContent && sec.content) {
    parts.push(String(sec.content).trim());
  }
  if (showItems && Array.isArray(sec.items)) {
    const itemText = sec.items
      .filter(it => it && it.type !== 'image' && it.type !== 'table' && it.type !== 'notation_grid')
      .map(it => (typeof it === 'string' ? it : (it.text || it.content || '')))
      .map(t => String(t).trim())
      .filter(Boolean)
      .join('\n');
    if (itemText) parts.push(itemText);
  }
  return parts.join('\n');
}
