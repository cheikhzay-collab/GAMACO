// src/utils/figureShortcodes.js
// Shared shortcode engine for placing section images anywhere inside text or solutions
// using concise tokens like [[FIG:1]] (or optional [[FIG:1|40%|side_right]]).

export const FIGURE_TOKEN_GLOBAL_RE = /\[{1,2}\s*FIG\s*(?::\s*([^\]|\s]+)|\s+(\d+))(?:\s*\|([^\]]*))?\s*\]{1,2}/gi;
export const FIGURE_TOKEN_SINGLE_RE = /^\[{1,2}\s*FIG\s*(?::\s*([^\]|\s]+)|\s+(\d+))(?:\s*\|([^\]]*))?\s*\]{1,2}$/i;

const DOLLAR_WRAPPED_FIG_RE = /\$\$?\s*(\[{1,2}\s*FIG\s*(?::|\s+)[^\]]+\]{1,2})\s*\$\$?/gi;

export const unwrapMathAroundFigureTokens = (text = '') => {
  if (!text || typeof text !== 'string') return '';
  return text.replace(DOLLAR_WRAPPED_FIG_RE, '$1');
};

export const stripFigureTokens = (text = '') => {
  if (!text || typeof text !== 'string') return '';
  return unwrapMathAroundFigureTokens(text)
    .replace(new RegExp(FIGURE_TOKEN_GLOBAL_RE.source, 'gi'), '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

export const normalizeFigurePosition = (pos = '') => {
  const lower = String(pos || '').trim().toLowerCase();
  if (!lower) return '';
  if (
    lower === 'side_right' || lower === 'side-right' || lower === 'float_right' ||
    lower === 'beside_right' || lower === 'ci-contre' || lower === 'droite-texte' ||
    lower === 'à droite' || lower === 'a droite' || lower === 'بجانب_يمين'
  ) return 'side_right';
  if (
    lower === 'side_left' || lower === 'side-left' || lower === 'float_left' ||
    lower === 'beside_left' || lower === 'gauche-texte' ||
    lower === 'à gauche' || lower === 'a gauche' || lower === 'بجانب_يسار'
  ) return 'side_left';
  if (lower === 'top' || lower === 'before' || lower === 'above' || lower === 'haut' || lower === 'أعلى') return 'top';
  if (lower === 'bottom' || lower === 'after' || lower === 'below' || lower === 'bas' || lower === 'أسفل') return 'bottom';
  return '';
};

export const isSideFigurePosition = (pos = '') => {
  const norm = normalizeFigurePosition(pos);
  return norm === 'side_right' || norm === 'side_left';
};

export const resolveSideFigureWidthPct = (widthPct) => {
  const n = Number(widthPct);
  if (!Number.isFinite(n) || n <= 0) return 40;
  // Convert large full-width defaults (e.g. 75% / 80%) cleanly when placing side-by-side
  if (n > 60) return 40;
  return Math.min(58, Math.max(20, n));
};

const parseOptionalParams = (paramStr = '') => {
  let widthOverride = null;
  let alignOverride = null;
  let posOverride = '';
  if (!paramStr) return { widthOverride, alignOverride, posOverride };
  const parts = String(paramStr).split('|').map(p => p.trim()).filter(Boolean);
  for (const part of parts) {
    const pctMatch = part.match(/^(\d{2,3})\s*%?$/);
    if (pctMatch) {
      const n = Number(pctMatch[1]);
      if (n >= 15 && n <= 100) widthOverride = n;
      continue;
    }
    const lower = part.toLowerCase();
    const normPos = normalizeFigurePosition(lower);
    if (normPos) {
      posOverride = normPos;
      continue;
    }
    if (lower === 'left' || lower === 'gauche' || lower === 'يسار') alignOverride = 'left';
    else if (lower === 'center' || lower === 'centre' || lower === 'وسط') alignOverride = 'center';
    else if (lower === 'right' || lower === 'droite' || lower === 'يمين') alignOverride = 'right';
  }
  return { widthOverride, alignOverride, posOverride };
};

export const getImageItemUrl = (item) => {
  if (!item || typeof item !== 'object') return '';
  return String(
    item.url ||
    item.src ||
    item.dataUrl ||
    item.imageUrl ||
    item.image_url ||
    item.image ||
    item.uri ||
    item.figure?.url ||
    ''
  ).trim();
};

/**
 * Returns normalized image entries for a section with stable figId & shortcode token.
 */
export const getSectionImageEntries = (section) => {
  const items = [
    ...(Array.isArray(section?.items) ? section.items : []),
    ...(Array.isArray(section?.images) ? section.images.map(img => (typeof img === 'string' ? { type: 'image', url: img } : { type: 'image', ...img })) : []),
  ];
  const entries = [];
  let fallbackCounter = 0;

  items.forEach((item, itemIdx) => {
    if (item?.type !== 'image') return;
    const url = getImageItemUrl(item);
    if (!url) return;
    fallbackCounter += 1;
    const figId = item.figId !== undefined && item.figId !== null && String(item.figId).trim() !== ''
      ? String(item.figId).trim()
      : String(fallbackCounter);
    entries.push({
      item: item.url ? item : { ...item, url },
      itemIdx,
      figId,
      token: `[[FIG:${figId}]]`,
    });
  });

  return entries;
};

/**
 * Builds a lookup Map (lowercase figId -> { item, figId }) from a normalized figures array.
 */
export const buildFigureMapFromList = (figures = []) => {
  const map = new Map();
  if (!Array.isArray(figures)) return map;
  figures.forEach((fig, idx) => {
    const url = getImageItemUrl(fig);
    if (!url) return;
    const figId = fig.figId !== undefined && fig.figId !== null && String(fig.figId).trim() !== ''
      ? String(fig.figId).trim()
      : String(idx + 1);
    const entry = {
      figId,
      item: {
        url,
        caption: fig.caption || fig.alt || '',
        alt: fig.alt || fig.caption || '',
        width_pct: fig.width_pct || 75,
        align: fig.align || 'center',
        position: fig.position || '',
      },
    };
    map.set(figId.toLowerCase(), entry);
    const posKey = String(idx + 1);
    if (!map.has(posKey)) map.set(posKey, entry);
  });
  return map;
};

/**
 * Builds a lookup Map (lowercase figId -> entry) for fast token resolution.
 */
export const getSectionImageMap = (section) => {
  const entries = getSectionImageEntries(section);
  const map = new Map();
  entries.forEach((entry, orderIdx) => {
    map.set(entry.figId.toLowerCase(), entry);
    // Also index by 1-based position if not colliding, for convenience
    const posKey = String(orderIdx + 1);
    if (!map.has(posKey)) {
      map.set(posKey, entry);
    }
  });
  return map;
};

/**
 * Computes the next unused numeric figId string when adding a new image to a section.
 */
export const getNextFigId = (items = []) => {
  const list = Array.isArray(items) ? items : [];
  let maxId = 0;
  let imgCount = 0;
  list.forEach((item) => {
    if (item?.type !== 'image') return;
    imgCount += 1;
    const parsed = parseInt(String(item.figId || '').replace(/[^\d]/g, ''), 10);
    if (!Number.isNaN(parsed) && parsed > maxId) {
      maxId = parsed;
    }
  });
  return String(Math.max(maxId, imgCount) + 1);
};

export const hasFigureToken = (text) => {
  if (!text) return false;
  FIGURE_TOKEN_GLOBAL_RE.lastIndex = 0;
  return FIGURE_TOKEN_GLOBAL_RE.test(String(text));
};

export const isStandaloneFigureLine = (line) => {
  if (!line) return null;
  const cleanedLine = unwrapMathAroundFigureTokens(String(line)).trim();
  const m = cleanedLine.match(FIGURE_TOKEN_SINGLE_RE);
  if (!m) return null;
  const rawId = (m[1] || m[2] || '').trim();
  const { widthOverride, alignOverride, posOverride } = parseOptionalParams(m[3]);
  return {
    figId: rawId,
    widthOverride,
    alignOverride,
    posOverride,
    rawToken: m[0],
  };
};

/**
 * Splits a string into alternating text and figure-token segments.
 */
export const splitTextByFigureTokens = (text) => {
  if (text === null || text === undefined) return [];
  const str = unwrapMathAroundFigureTokens(String(text));
  const segments = [];
  const re = new RegExp(FIGURE_TOKEN_GLOBAL_RE.source, 'gi');
  let lastIndex = 0;
  let match;

  while ((match = re.exec(str)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: str.slice(lastIndex, match.index) });
    }
    const rawId = (match[1] || match[2] || '').trim();
    const { widthOverride, alignOverride, posOverride } = parseOptionalParams(match[3]);
    segments.push({
      type: 'figure',
      figId: rawId,
      widthOverride,
      alignOverride,
      posOverride,
      rawToken: match[0],
    });
    lastIndex = re.lastIndex;
  }

  if (lastIndex < str.length) {
    segments.push({ type: 'text', value: str.slice(lastIndex) });
  }

  return segments;
};

/**
 * Collects all figIds explicitly referenced anywhere in a section's content, solution, or text items.
 */
export const getReferencedFigIds = (section) => {
  const referenced = new Set();
  if (!section) return referenced;

  const scan = (str) => {
    if (!str) return;
    const re = new RegExp(FIGURE_TOKEN_GLOBAL_RE.source, 'gi');
    let m;
    while ((m = re.exec(String(str))) !== null) {
      const id = (m[1] || m[2] || '').trim().toLowerCase();
      if (id) referenced.add(id);
    }
  };

  scan(section.content);
  scan(section.solution);
  if (Array.isArray(section.items)) {
    section.items.forEach((it) => {
      if (it?.type !== 'image') {
        scan(it?.text);
        scan(it?.content);
      }
    });
  }

  return referenced;
};

/**
 * Resolves a figure token against the section's image map and merges any optional inline overrides.
 */
export const resolveFigureItem = (imageMap, tokenObj) => {
  if (!imageMap || !tokenObj?.figId) return null;
  const entry = imageMap.get(String(tokenObj.figId).trim().toLowerCase());
  if (!entry?.item) return null;
  return {
    ...entry.item,
    figId: entry.figId,
    width_pct: tokenObj.widthOverride || entry.item.width_pct || 75,
    align: tokenObj.alignOverride || entry.item.align || 'center',
    position: tokenObj.posOverride || normalizeFigurePosition(entry.item.position) || '',
  };
};

/**
 * Partitions both inline [[FIG:...]] tokens and unrendered attached images into
 * positioned buckets (`topFigs`, `sideRightFigs`, `sideLeftFigs`, `bottomFigs`),
 * stripping top/side tokens out of `cleanedText` so side/top figures float cleanly
 * beside or above the full text block rather than where the token sat in string order.
 */
export const partitionTextAndFiguresByPosition = (
  text = '',
  figMap = null,
  rawExtraList = [],
  primaryExtraUrl = '',
  renderedUrlsSet = null
) => {
  const topFigs = [];
  const sideRightFigs = [];
  const sideLeftFigs = [];
  const bottomFigs = [];
  const inlineUrls = new Set(renderedUrlsSet || []);

  const pushPositioned = (fig) => {
    const pos = normalizeFigurePosition(fig?.position);
    if (pos === 'side_right') sideRightFigs.push(fig);
    else if (pos === 'side_left') sideLeftFigs.push(fig);
    else if (pos === 'top') topFigs.push(fig);
    else bottomFigs.push(fig);
  };

  let cleanedText = String(text || '');
  // Track legacy [IMAGE:url] URLs so attached copies don't duplicate
  cleanedText.replace(/\[IMAGE:([^\]]+)\]/gi, (_, u) => {
    const url = String(u || '').trim();
    if (url) inlineUrls.add(url);
    return _;
  });

  if (cleanedText && figMap && figMap.size > 0 && hasFigureToken(cleanedText)) {
    const segs = splitTextByFigureTokens(cleanedText);
    const rebuilt = [];
    for (const seg of segs) {
      if (seg.type !== 'figure') {
        rebuilt.push(seg.value);
        continue;
      }
      const resolved = resolveFigureItem(figMap, seg);
      if (!resolved) {
        rebuilt.push(seg.rawToken);
        continue;
      }
      if (resolved.url) inlineUrls.add(resolved.url);
      const pos = normalizeFigurePosition(resolved.position);
      const textBeforeToken = rebuilt.join('').trim();
      const explicitTop = seg.posOverride === 'top';
      const explicitSide = seg.posOverride === 'side_right' || seg.posOverride === 'side_left';
      // Respect inline [[FIG:N]] placement: never hoist an inline token to top of the section
      // unless [[FIG:N|top]] was explicitly written; and only float side_right/side_left
      // to the block wrapper when explicitly overridden or in the opening short paragraph.
      const shouldLiftTop = pos === 'top' && (explicitTop || textBeforeToken.length === 0);
      const shouldLiftSide = (pos === 'side_right' || pos === 'side_left') &&
        (explicitSide || (textBeforeToken.length < 220 && !textBeforeToken.includes('\n\n')));

      if (shouldLiftTop || shouldLiftSide) {
        if (renderedUrlsSet && resolved.url) renderedUrlsSet.add(resolved.url);
        pushPositioned(resolved);
      } else {
        rebuilt.push(seg.rawToken);
      }
    }
    cleanedText = rebuilt.join('').replace(/\n{3,}/g, '\n\n').trim();
  }

  const pushExtra = (entry) => {
    if (!entry) return;
    const obj = typeof entry === 'string'
      ? { url: entry, align: 'center', width_pct: 75, position: '' }
      : entry;
    const u = getImageItemUrl(obj);
    if (!u || inlineUrls.has(u)) return;
    inlineUrls.add(u);
    if (renderedUrlsSet) renderedUrlsSet.add(u);
    pushPositioned({ ...obj, url: u });
  };

  if (Array.isArray(rawExtraList)) rawExtraList.forEach(pushExtra);
  if (primaryExtraUrl) pushExtra(primaryExtraUrl);

  return { cleanedText, topFigs, sideRightFigs, sideLeftFigs, bottomFigs };
};
