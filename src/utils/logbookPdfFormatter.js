// src/utils/logbookPdfFormatter.js
// Shared formatting, bilingual bidi sanitization, administrative event classification,
// and smart deduplication helpers for Cahier de Textes PDF exports (single & master).

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_CHAR_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/;

const escHtml = (s) => {
  if (typeof s !== 'string') return String(s ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

/**
 * Convert an ISO date 'YYYY-MM-DD' into clean 'DD/MM/YYYY' without timezone drift.
 */
export function formatIsoToFrDate(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('fr-FR');
  }
  return str;
}

/**
 * Fix #1: Format logbook date cells cleanly on 1 line (single date) or 2 crisp non-breaking lines (date range).
 * Eliminates ugly 4-line wrapped ISO strings like "Du 2026-\n09-15 au\n2026-09-\n16".
 */
export function formatLogbookDateCellHtml(entry, isArMode = false) {
  if (!entry) return '';
  const displayRaw = String(entry.displayDate || '').trim();
  const isoMatches = displayRaw.match(/\d{4}-\d{2}-\d{2}/g) || [];

  let startIso = '';
  let endIso = '';

  if (isoMatches.length >= 2) {
    startIso = isoMatches[0];
    endIso = isoMatches[1];
  } else if (entry.date && entry.endDate && String(entry.endDate).slice(0, 10) !== String(entry.date).slice(0, 10)) {
    startIso = String(entry.date).slice(0, 10);
    endIso = String(entry.endDate).slice(0, 10);
  } else if (isoMatches.length === 1) {
    startIso = isoMatches[0];
  } else if (entry.date) {
    startIso = String(entry.date).slice(0, 10);
  }

  const startFormatted = formatIsoToFrDate(startIso);
  const endFormatted = endIso ? formatIsoToFrDate(endIso) : '';

  if (startFormatted && endFormatted && startFormatted !== endFormatted) {
    const arrow = isArMode ? '←' : '→';
    return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;line-height:1.25;white-space:nowrap;font-variant-numeric:tabular-nums;"><span>${escHtml(startFormatted)}</span><span style="font-size:0.7rem;color:#64748b;font-weight:700;">${arrow} ${escHtml(endFormatted)}</span></div>`;
  }

  if (startFormatted) {
    return `<span style="white-space:nowrap;font-variant-numeric:tabular-nums;">${escHtml(startFormatted)}</span>`;
  }

  return escHtml(displayRaw);
}

/**
 * Strip boilerplate markers (===, "Vacances scolaires :", "عطلة مدرسية:", etc.) from a special event title.
 */
function stripEventBoilerplate(raw) {
  return String(raw || '')
    .replace(/={2,}/g, '')
    .replace(/^\s*(?:vacances\s+scolaires|vacances|عطلة\s+مدرسية|عطلة|absence\s*\/\s*cong[eé]|cong[eé]\s*\/\s*absence|رخصة\s*\/\s*غياب|غياب\s+الأستاذ)\s*[:：\-–—]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Fix #2: Clean bilingual event labels (e.g. "الفترة البينية الأولى | 1ère Période de vacances"
 * or "عيد المولد النبوي الشريف L'anniversaire du Prophète") so they match the class language
 * without RTL/LTR number detachment like "1 | الفترة البينية الأولى ère Période".
 */
export function formatBilingualEventLabel(rawLabel, isArMode = false) {
  const cleaned = stripEventBoilerplate(rawLabel);
  if (!cleaned) return '';

  // Case A: Explicit separator ("AR | FR" or "FR | AR")
  if (cleaned.includes('|')) {
    const parts = cleaned.split('|').map((p) => p.trim()).filter(Boolean);
    const arPart = parts.find((p) => ARABIC_CHAR_RE.test(p) && !LATIN_CHAR_RE.test(p));
    const frPart = parts.find((p) => LATIN_CHAR_RE.test(p) && !ARABIC_CHAR_RE.test(p));
    if (isArMode && arPart) return arPart;
    if (!isArMode && frPart) return frPart;
    if (parts.length >= 2) {
      const hasArFirst = ARABIC_CHAR_RE.test(parts[0]);
      if (isArMode) return hasArFirst ? parts[0] : parts[parts.length - 1];
      return hasArFirst ? parts[parts.length - 1] : parts[0];
    }
  }

  // Case B: Inline Arabic + French without pipe (e.g. "عيد المولد النبوي الشريف L'anniversaire du Prophète")
  if (ARABIC_CHAR_RE.test(cleaned) && LATIN_CHAR_RE.test(cleaned)) {
    const arFirstMatch = cleaned.match(/^([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\s،؛\-–—()0-9]+?)\s+([A-Za-zÀ-ÖØ-öø-ÿ0-9].*)$/);
    if (arFirstMatch) {
      const arSeg = arFirstMatch[1].replace(/[-–—\s]+$/, '').trim();
      const frSeg = arFirstMatch[2].replace(/^[-–—\s]+/, '').trim();
      if (arSeg && frSeg && LATIN_CHAR_RE.test(frSeg)) {
        return isArMode ? arSeg : frSeg;
      }
    }
    const frFirstMatch = cleaned.match(/^([A-Za-zÀ-ÖØ-öø-ÿ0-9'’.,\-–—()\s]+?)\s+([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF].*)$/);
    if (frFirstMatch) {
      const frSeg = frFirstMatch[1].replace(/[-–—\s]+$/, '').trim();
      const arSeg = frFirstMatch[2].replace(/^[-–—\s]+/, '').trim();
      if (arSeg && frSeg && ARABIC_CHAR_RE.test(arSeg)) {
        return isArMode ? arSeg : frSeg;
      }
    }
  }

  return cleaned;
}

/**
 * Fix #3: Classify special logbook rows into 3 distinct administrative categories:
 *  - 'absence': Sick leave, administrative leave, training, teacher absence (Amber)
 *  - 'suspension': Exceptional suspension of classes / weather / force majeure (Slate Blue)
 *  - 'holiday': Official school vacations & national/religious holidays (Emerald)
 */
export function classifyLogbookSpecialEvent(entry, isArMode = false) {
  const rawCombined = [
    entry?.holidayLabel || '',
    entry?.customContent || '',
    entry?.component || '',
  ].join(' ');

  const firstLineRaw = String(entry?.holidayLabel || entry?.customContent || '')
    .split('\n')[0]
    .trim();
  const extraLines = String(entry?.customContent || '')
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter(Boolean);

  const isAbsence =
    Boolean(entry?.isAbsenceEntry) ||
    /\b(cong[eé]|maladie|absence|autorisation|formation|stage|maternit[eé])\b/i.test(rawCombined) ||
    /(رخصة|مرضية|مرض|غياب|إذن بالغياب|تكوين)/i.test(rawCombined);

  const isSuspension =
    !isAbsence && (
      /\b(arr[eê]t\s+exceptionnel|suspension|intemp[eé]ries?|gr[eè]ve|force\s+majeure|fermeture\s+exceptionnelle)\b/i.test(rawCombined) ||
      /(توقف\s+استثنائي|توقيف\s+الدراسة|اضطراب\s+جوي|إضراب)/i.test(rawCombined)
    );

  const cleanLabel = formatBilingualEventLabel(firstLineRaw, isArMode);
  const labelDir = ARABIC_CHAR_RE.test(cleanLabel) && !LATIN_CHAR_RE.test(cleanLabel) ? 'rtl' : 'ltr';
  const safeLabelHtml = `<bdi dir="${labelDir}">${escHtml(cleanLabel)}</bdi>`;
  const extraHtml = extraLines.length > 0
    ? ` <span style="font-weight:600;opacity:0.85;">— ${escHtml(extraLines.join(' · '))}</span>`
    : '';

  if (isAbsence) {
    const badge = isArMode ? 'رخصة / غياب' : 'Congé / Absence';
    const alreadyPrefixed = /^(cong[eé]|absence|رخصة|غياب)/i.test(cleanLabel);
    const bodyHtml = alreadyPrefixed
      ? `<span style="display:inline-block;padding:1px 7px;border-radius:99px;background:rgba(217,119,6,0.14);border:1px solid rgba(217,119,6,0.32);font-size:0.68rem;font-weight:800;margin-inline-end:6px;">${escHtml(badge)}</span>${safeLabelHtml}${extraHtml}`
      : `${escHtml(badge)} : ${safeLabelHtml}${extraHtml}`;
    return {
      kind: 'absence',
      cssClass: 'absence',
      componentLabel: isArMode ? 'رخصة / غياب' : 'Congé / Absence',
      badge,
      cleanLabel,
      bannerHtml: bodyHtml,
      bg: '#fffbeb',
      border: '#f59e0b',
      color: '#b45309',
    };
  }

  if (isSuspension) {
    const badge = isArMode ? 'توقف استثنائي' : 'Arrêt exceptionnel';
    const alreadyPrefixed = /^(arr[eê]t\s+exceptionnel|suspension|توقف\s+استثنائي)/i.test(cleanLabel);
    const bodyHtml = alreadyPrefixed
      ? `<span style="display:inline-block;padding:1px 7px;border-radius:99px;background:rgba(30,64,175,0.12);border:1px solid rgba(59,130,246,0.32);font-size:0.68rem;font-weight:800;margin-inline-end:6px;">${escHtml(badge)}</span>${safeLabelHtml}${extraHtml}`
      : `${escHtml(badge)} : ${safeLabelHtml}${extraHtml}`;
    return {
      kind: 'suspension',
      cssClass: 'suspension',
      componentLabel: isArMode ? 'توقف استثنائي' : 'Arrêt exceptionnel',
      badge,
      cleanLabel,
      bannerHtml: bodyHtml,
      bg: '#eff6ff',
      border: '#60a5fa',
      color: '#1e40af',
    };
  }

  const badge = isArMode ? 'عطلة مدرسية' : 'Vacances scolaires';
  return {
    kind: 'holiday',
    cssClass: 'holiday',
    componentLabel: isArMode ? 'عطلة مدرسية' : 'Vacances',
    badge,
    cleanLabel,
    bannerHtml: `${escHtml(badge)} : ${safeLabelHtml}${extraHtml}`,
    bg: '#ecfdf5',
    border: '#34d399',
    color: '#15803d',
  };
}

/**
 * Normalize a logbook line into a canonical comparison key for smart deduplication.
 * e.g. "=== SIGNATURE DU PV DE RENTRÉE ===" === "Signature du PV de rentrée"
 *      "Exercice 01 :" === "Exercice 1"
 *      "Activité ① :" === "Activité ①"
 */
function canonicalLineKey(rawLine) {
  let s = String(rawLine || '').trim();
  if (!s) return '';
  s = s
    .replace(/^={2,}\s*(.*?)\s*={2,}$/, '$1')
    .replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '')
    .replace(/\*\*/g, '')
    .replace(/\s*[:：]\s*$/, '')
    .replace(/\b0+(\d+)\b/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const isRomanAxisLine = (rawLine) => {
  const plain = String(rawLine || '')
    .trim()
    .replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '')
    .replace(/\*\*/g, '')
    .trim();
  return /^(I{1,3}|IV|V?I{0,3}|IX|X{0,3})\.\s+/i.test(plain);
};

const isStubPedagLine = (rawLine) => {
  const plain = String(rawLine || '')
    .trim()
    .replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '')
    .replace(/\*\*/g, '')
    .trim();
  return /^(activit[eé]|application|exercice|d[eé]finition|propri[eé]t[eé]|exemple|remarque|th[eé]or[eè]me|1\.\s+l'ordre)\s*[①②③④⑤⑥⑦⑧⑨⑩\d]*\s*[:：]?\s*$/i.test(plain);
};

/**
 * Fix #4: Smart Cleaner & Deduplicator for session content before PDF rendering.
 *  - Repairs "N' 1" -> "N° 1"
 *  - Removes stray single isolated Arabic character artifacts (e.g. lone "د") in French entries
 *  - Removes consecutive duplicate headings/lines (e.g. "Exercice 01 :" + "Exercice 01",
 *    "SIGNATURE DU PV DE RENTRÉE" + "Signature du PV de rentrée", repeated "Application ① :")
 *  - Removes header-sandwich stub duplicates (e.g. "Activité ① :" -> "I. ..." -> "Activité ① : ...")
 *  - Collapses immediately repeated contiguous multi-line exercise blocks (e.g. Exercice 01 pasted twice)
 */
export function cleanAndDeduplicateLogbookContent(content, isArMode = false) {
  if (!content || typeof content !== 'string') return '';

  // Step 1: Typography repairs & stray artifact removal
  const rawLines = content
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\bN['’`]\s*(\d+)/g, 'N° $1')
    .split('\n');

  const filtered = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    // Remove stray lone single Arabic letter (like isolated "د") in French BIOF sessions
    if (!isArMode && /^[\u0600-\u06FF]$/.test(trimmed)) {
      continue;
    }
    filtered.push(line);
  }

  // Step 2: Remove consecutive normalized duplicates & header-sandwich stub duplicates
  const deduped = [];
  for (let i = 0; i < filtered.length; i += 1) {
    const cur = filtered[i];
    const curKey = canonicalLineKey(cur);

    if (!curKey) {
      // Collapse consecutive empty lines
      if (deduped.length > 0 && canonicalLineKey(deduped[deduped.length - 1]) !== '') {
        deduped.push('');
      }
      continue;
    }

    // Header-sandwich check: stub line immediately before a Roman axis "I. ...", followed by same key right after
    if (
      isStubPedagLine(cur) &&
      i + 2 < filtered.length &&
      isRomanAxisLine(filtered[i + 1])
    ) {
      const afterAxisKey = canonicalLineKey(filtered[i + 2]);
      if (afterAxisKey && (afterAxisKey === curKey || afterAxisKey.startsWith(`${curKey} `) || afterAxisKey.startsWith(`${curKey} -`))) {
        continue;
      }
    }

    // Find last non-empty line in deduped
    let lastIdx = deduped.length - 1;
    while (lastIdx >= 0 && !canonicalLineKey(deduped[lastIdx])) lastIdx -= 1;

    if (lastIdx >= 0) {
      const prevKey = canonicalLineKey(deduped[lastIdx]);
      if (prevKey === curKey) {
        // Keep the richer / header-formatted version (prefer === TITLE === or longer descriptive text)
        const prevIsHeader = /^={2,}.*={2,}$/.test(deduped[lastIdx].trim());
        const curIsHeader = /^={2,}.*={2,}$/.test(cur.trim());
        if (!prevIsHeader && (curIsHeader || cur.trim().length > deduped[lastIdx].trim().length)) {
          deduped[lastIdx] = cur;
        }
        continue;
      }
    }

    deduped.push(cur);
  }

  // Step 3: Collapse immediately repeated multi-line blocks (window size 2..12 non-empty lines)
  const nonEmptyLines = deduped.filter((l) => canonicalLineKey(l) !== '');
  const keys = nonEmptyLines.map(canonicalLineKey);
  const blockCleaned = [];
  let idx = 0;

  while (idx < nonEmptyLines.length) {
    let matchedLen = 0;
    const maxLen = Math.min(12, Math.floor((nonEmptyLines.length - idx) / 2));
    for (let len = maxLen; len >= 2; len -= 1) {
      let allEqual = true;
      for (let k = 0; k < len; k += 1) {
        if (keys[idx + k] !== keys[idx + len + k]) {
          allEqual = false;
          break;
        }
      }
      if (allEqual) {
        matchedLen = len;
        break;
      }
    }

    if (matchedLen > 0) {
      for (let k = 0; k < matchedLen; k += 1) {
        blockCleaned.push(nonEmptyLines[idx + k]);
      }
      idx += matchedLen * 2;
    } else {
      blockCleaned.push(nonEmptyLines[idx]);
      idx += 1;
    }
  }

  return blockCleaned.join('\n');
}
