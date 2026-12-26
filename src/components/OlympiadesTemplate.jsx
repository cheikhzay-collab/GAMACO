// src/components/OlympiadesTemplate.jsx
// Interactive Golden Prestige Viewer for "OLYMPIADES DE MATHÉMATIQUES"
// Matches generateOlympiadesPDF.js with Crowned Golden Laurel Crest,
// Obsidian-Gold Header, KaTeX math rendering, inline [[FIG:N]] figures, and toggleable Corrigé.

import { useEffect, useMemo, useState } from 'react';
import { Printer, Eye, EyeOff, Trophy, CheckCircle2 } from 'lucide-react';
import { resolveDocumentQrPayload, generateStyledQrDataUrl } from '../utils/qrEngine';
import useIsMobile from '../hooks/useIsMobile';
import { getLevelDisplayName, normalizeLevel } from '../utils/levelHelpers';
import { buildUnifiedSectionText } from '../utils/mathEnvHelper';
import { renderWithMath, SmartTableRenderer } from '../utils/mathRenderer';
import {
  buildSyntheseFigureMap,
  fixStrayNumberedBold,
  collectSectionAllImages,
} from '../utils/syntheseMathTheme';
import {
  hasFigureToken,
  isStandaloneFigureLine,
  splitTextByFigureTokens,
  resolveFigureItem,
  getImageItemUrl,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from '../utils/figureShortcodes';
import {
  openOlympiadesPrintWindow,
  cleanOlympiadDisplayTitle,
  resolveOlympiadNumber,
} from '../utils/generateOlympiadesPDF';

const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

const OLYMPIAD_SERIF_FONT_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=Cinzel:wght@600;700&family=Playfair+Display:wght@600;700&display=swap');
`;

function FiligreeCorner({ position }) {
  const transforms = {
    tl: undefined,
    tr: 'scaleX(-1)',
    bl: 'scaleY(-1)',
    br: 'scale(-1)',
  };
  const posStyles = {
    tl: { top: '8px', left: '8px' },
    tr: { top: '8px', right: '8px' },
    bl: { bottom: '8px', left: '8px' },
    br: { bottom: '8px', right: '8px' },
  };
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ position: 'absolute', zIndex: 2, pointerEvents: 'none', transform: transforms[position], ...posStyles[position] }}
    >
      <path d="M2 22 V4 C2 2.9 2.9 2 4 2 H22" stroke="#D4AF37" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6 17 V7.5 C6 6.7 6.7 6 7.5 6 H17" stroke="#E5C66B" strokeWidth="0.85" strokeLinecap="round" opacity="0.75" />
      <polygon points="4.8,4.8 6.4,6.4 4.8,8 3.2,6.4" fill="#F5D061" />
    </svg>
  );
}

function GoldenCrestIcon({ size = 54 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="olyUiGold" x1="10" y1="8" x2="70" y2="72" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="35%" stopColor="#D4AF37" />
          <stop offset="70%" stopColor="#B8860B" />
          <stop offset="100%" stopColor="#F5D061" />
        </linearGradient>
        <linearGradient id="olyUiGoldDeep" x1="20" y1="12" x2="60" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2B2" />
          <stop offset="50%" stopColor="#C9A227" />
          <stop offset="100%" stopColor="#8B6508" />
        </linearGradient>
      </defs>
      <path d="M22 62 C11 52 10 34 19 20" stroke="url(#olyUiGold)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M58 62 C69 52 70 34 61 20" stroke="url(#olyUiGold)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <ellipse cx="14.5" cy="48" rx="4.2" ry="2" transform="rotate(-35 14.5 48)" fill="url(#olyUiGold)" />
      <ellipse cx="12.5" cy="39" rx="4.2" ry="2" transform="rotate(-18 12.5 39)" fill="url(#olyUiGold)" />
      <ellipse cx="14" cy="30" rx="4.2" ry="2" transform="rotate(8 14 30)" fill="url(#olyUiGold)" />
      <ellipse cx="18.5" cy="22" rx="3.8" ry="1.8" transform="rotate(32 18.5 22)" fill="url(#olyUiGold)" />
      <ellipse cx="19" cy="56" rx="4" ry="1.9" transform="rotate(-55 19 56)" fill="url(#olyUiGold)" />
      <ellipse cx="65.5" cy="48" rx="4.2" ry="2" transform="rotate(35 65.5 48)" fill="url(#olyUiGold)" />
      <ellipse cx="67.5" cy="39" rx="4.2" ry="2" transform="rotate(18 67.5 39)" fill="url(#olyUiGold)" />
      <ellipse cx="66" cy="30" rx="4.2" ry="2" transform="rotate(-8 66 30)" fill="url(#olyUiGold)" />
      <ellipse cx="61.5" cy="22" rx="3.8" ry="1.8" transform="rotate(-32 61.5 22)" fill="url(#olyUiGold)" />
      <ellipse cx="61" cy="56" rx="4" ry="1.9" transform="rotate(55 61 56)" fill="url(#olyUiGold)" />
      <path d="M29 66 L40 61 L51 66 L47 71 L40 67.5 L33 71 Z" fill="url(#olyUiGoldDeep)" />
      <path d="M30 17 L33 9 L37.5 14 L40 7.5 L42.5 14 L47 9 L50 17 Z" fill="url(#olyUiGold)" stroke="#785206" strokeWidth="0.7" strokeLinejoin="round" />
      <circle cx="40" cy="40" r="19" fill="#0F172A" stroke="url(#olyUiGold)" strokeWidth="2.2" />
      <circle cx="40" cy="40" r="15.5" fill="none" stroke="url(#olyUiGoldDeep)" strokeWidth="0.9" strokeDasharray="2 2" />
      <polygon points="40,26 43.2,35.2 52.8,35.2 45.1,40.8 48,50 40,44.4 32,50 34.9,40.8 27.2,35.2 36.8,35.2" fill="url(#olyUiGold)" stroke="#8B6508" strokeWidth="0.6" strokeLinejoin="round" />
    </svg>
  );
}

function renderFigureNode(fig, key, isMobile = false) {
  const src = getImageItemUrl(fig);
  if (!src) return null;
  const align = fig.align || 'center';
  const widthPct = Math.min(100, Math.max(25, Number(fig.width_pct) || 74));
  const cap = fig.caption || fig.alt || '';
  const showCap = cap && !/^(figure(\s*g[ée]om[ée]trique)?|illustration|image|photo|شكل(\s*هندسي)?)$/i.test(cap.trim());

  return (
    <figure key={key} style={{ margin: '0.7rem 0', textAlign: align }}>
      <div style={{ display: 'inline-block', maxWidth: isMobile ? '100%' : `${widthPct}%` }}>
        <img
          src={src}
          alt={cap || 'Figure'}
          style={{
            maxWidth: '100%',
            maxHeight: '280px',
            borderRadius: '10px',
            border: '1px solid #dfd3b8',
            background: '#fff',
            padding: '4px',
            display: 'block',
            margin: align === 'center' ? '0 auto' : undefined,
          }}
        />
        {showCap && (
          <figcaption style={{ fontSize: '0.78em', color: '#64748b', marginTop: '4px', textAlign: 'center', fontStyle: 'italic' }}>
            {renderWithMath(cap)}
          </figcaption>
        )}
      </div>
    </figure>
  );
}

function renderInlineWithFigs(text, { figMap, renderedUrls, isMobile = false, keyPrefix = 'inl' } = {}) {
  if (!text) return null;
  if (!figMap || figMap.size === 0 || !hasFigureToken(text)) {
    return renderWithMath(text);
  }
  return splitTextByFigureTokens(text).map((seg, sIdx) => {
    if (seg.type !== 'figure') {
      return seg.value ? <span key={`${keyPrefix}-t-${sIdx}`}>{renderWithMath(seg.value)}</span> : null;
    }
    const fig = resolveFigureItem(figMap, seg);
    if (!fig) return <span key={`${keyPrefix}-raw-${sIdx}`}>{seg.rawToken}</span>;
    const url = getImageItemUrl(fig);
    if (url && renderedUrls) renderedUrls.add(url);
    return renderFigureNode(fig, `${keyPrefix}-f-${sIdx}`, isMobile);
  });
}

function renderOlympiadLines(rawText, { isArabic = false, isCorrection = false, figMap = null, renderedUrls = null, isMobile = false } = {}) {
  if (!rawText) return null;
  const cleaned = String(rawText)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g)
    .map((p, idx) =>
      idx % 2 === 1
        ? p
        : p.replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg)\b)/gi, '\n')
    )
    .join('');

  const lines = cleaned.split('\n');
  const nodes = [];
  let i = 0;

  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) {
      nodes.push(<div key={`sp-${i}`} style={{ height: '0.38rem' }} />);
      i++;
      continue;
    }

    const figTok = isStandaloneFigureLine(t);
    if (figTok && figMap) {
      const fig = resolveFigureItem(figMap, figTok);
      if (fig) {
        const url = getImageItemUrl(fig);
        if (url && renderedUrls) renderedUrls.add(url);
        nodes.push(renderFigureNode(fig, `fig-${i}`, isMobile));
        i++;
        continue;
      }
    }

    // Markdown table
    if (t.startsWith('|') && t.endsWith('|') && i + 1 < lines.length && /^[|\-:\s]+$/.test(lines[i + 1].trim())) {
      const tblLines = [lines[i], lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tblLines.push(lines[i]);
        i++;
      }
      nodes.push(
        <div key={`tbl-${i}`} style={{ margin: '0.65rem 0', overflowX: 'auto' }}>
          <SmartTableRenderer content={tblLines.join('\n')} />
        </div>
      );
      continue;
    }

    const partieMatch = t.match(/^(?:\*\*)?\s*(Partie\s+[IVX0-9]+|الجزء\s+[\u0600-\u06FF0-9]+)\s*(?:[:\-–—]\s*(.*))?(?:\*\*)?$/i);
    if (partieMatch) {
      const pLabel = partieMatch[1].replace(/\*\*/g, '').trim();
      const pSub = (partieMatch[2] || '').replace(/\*\*/g, '').trim();
      nodes.push(
        <div
          key={`pt-${i}`}
          style={{
            display: 'inline-block',
            margin: '0.6rem 0 0.35rem',
            padding: '0.24rem 0.78rem',
            borderRadius: '7px',
            background: isCorrection ? '#f0fdfa' : '#fef9e7',
            border: `1px solid ${isCorrection ? '#99f6e4' : '#e5c66b'}`,
            color: isCorrection ? '#0f766e' : '#785206',
            fontWeight: 700,
            fontSize: '0.88rem',
          }}
        >
          <span>{pLabel}</span>
          {pSub ? <> — {renderWithMath(pSub)}</> : null}
        </div>
      );
      i++;
      continue;
    }

    const hintMatch = t.match(/^(?:\*\*)?(Indication|Astuce|Id[ée]e\s*cl[ée]|Piste|تلميح|إشارة|فكرة\s*مفتاحية|مفتاح\s*الحل)\s*:?\s*(?:\*\*)?(.*)$/i);
    if (hintMatch) {
      nodes.push(
        <div
          key={`ht-${i}`}
          style={{
            margin: '0.5rem 0',
            padding: '0.5rem 0.8rem',
            borderRadius: '8px',
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            borderInlineStart: '3.5px solid #d4af37',
            color: '#78350f',
            fontSize: '0.88rem',
          }}
        >
          <strong style={{ color: '#92400e' }}>✦ {hintMatch[1]} : </strong>
          {renderInlineWithFigs(hintMatch[2].replace(/^\*\*/, '').trim(), { figMap, renderedUrls, isMobile, keyPrefix: `ht-${i}` })}
        </div>
      );
      i++;
      continue;
    }

    const numMatch = t.match(/^(?:\*\*)?(\d+)\s*[.)]\s*(?:\*\*)?(.*)$/);
    if (numMatch) {
      nodes.push(
        <div key={`q-${i}`} dir={isArabic ? 'rtl' : 'ltr'} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', margin: '0.35rem 0' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '24px',
              height: '24px',
              borderRadius: '7px',
              background: isCorrection ? '#f0fdfa' : '#fef9e7',
              border: `1.5px solid ${isCorrection ? '#0f766e' : '#c9a227'}`,
              color: isCorrection ? '#0f766e' : '#785206',
              fontWeight: 700,
              fontSize: '0.82rem',
              marginTop: '2px',
              flexShrink: 0,
            }}
          >
            {numMatch[1]}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineWithFigs(fixStrayNumberedBold(t, numMatch[2]), { figMap, renderedUrls, isMobile, keyPrefix: `q-${i}` })}
          </div>
        </div>
      );
      i++;
      continue;
    }

    const subMatch = t.match(/^(?:\*\*)?([a-z]|أ|ب|ج|د|هـ)\s*[.)]\s*(?:\*\*)?(.*)$/i);
    if (subMatch) {
      nodes.push(
        <div
          key={`sq-${i}`}
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', margin: '0.25rem 0', paddingInlineStart: '1.65rem' }}
        >
          <span style={{ color: isCorrection ? '#0f766e' : '#92660a', fontWeight: 700, minWidth: '22px', flexShrink: 0 }}>
            {subMatch[1]})
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineWithFigs(fixStrayNumberedBold(t, subMatch[2]), { figMap, renderedUrls, isMobile, keyPrefix: `sq-${i}` })}
          </div>
        </div>
      );
      i++;
      continue;
    }

    nodes.push(
      <div key={`p-${i}`} style={{ marginBottom: '0.32rem' }}>
        {renderInlineWithFigs(t, { figMap, renderedUrls, isMobile, keyPrefix: `p-${i}` })}
      </div>
    );
    i++;
  }

  return nodes;
}

export default function OlympiadesTemplate({
  lesson,
  onExportPDF,
  showSolutionsDefault = true,
}) {
  const isMobile = useIsMobile(768);
  const [showSolutionSheet, setShowSolutionSheet] = useState(showSolutionsDefault);
  const [headerTheme, setHeaderTheme] = useState('obsidian'); // 'obsidian' | 'ivory'
  const [qrDataUrl, setQrDataUrl] = useState('');

  const header = lesson?.content?.header || {};
  const [olympiadNumOverride, setOlympiadNumOverride] = useState(null);
  const olympiadNum = resolveOlympiadNumber(lesson, olympiadNumOverride);
  const sections = useMemo(() => lesson?.content?.sections || lesson?.sections || [], [lesson]);

  const rawTitle = lesson?.title || header.title || 'Olympiades de Mathématiques';
  const displayTitle = cleanOlympiadDisplayTitle(rawTitle);
  const isArabic =
    lesson?.language === 'ar' ||
    header.language === 'ar' ||
    HAS_ARABIC_RE.test(rawTitle);

  const normLevel = normalizeLevel(lesson?.level || header.level || '2bac_sm');
  const levelLabel = getLevelDisplayName(normLevel, isArabic);
  const isIvory = headerTheme === 'ivory';

  const teacher = (typeof window !== 'undefined' && localStorage.getItem('profName')) || header.teacher || 'Professeur';
  const school = (typeof window !== 'undefined' && localStorage.getItem('profSchool')) || header.school || "L'CONQ · Excellence";
  const nowYear = new Date().getFullYear();
  const year = (typeof window !== 'undefined' && (localStorage.getItem('profAcademicYear') || localStorage.getItem('academicYear')))
    || header.year
    || `${nowYear}/${nowYear + 1}`;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const payload = await resolveDocumentQrPayload(lesson, { docType: 'olympiades' });
        const targetUrl = payload?.url || (lesson?.id ? `https://lconq.com/vitrine/lesson/${encodeURIComponent(lesson.id)}` : 'https://lconq.com');
        if (!active) return;
        const url = await generateStyledQrDataUrl(targetUrl, { darkColor: '#0f172a', lightColor: '#fffdf7', sizePdf: 120 });
        if (active) setQrDataUrl(url);
      } catch { /* ignore */ }
    })();
    return () => { active = false; };
  }, [lesson]);

  const hasSolutions = useMemo(
    () => sections.some((s) => (s.solution || s.corrige || '').trim().length > 0),
    [sections]
  );

  const stepNum = (delta) => {
    const parsed = parseInt(String(olympiadNum || '1').replace(/[^\d]/g, ''), 10);
    const next = Math.max(1, (Number.isFinite(parsed) ? parsed : 1) + delta);
    setOlympiadNumOverride(String(next).padStart(2, '0'));
  };

  const handlePrint = () => {
    if (typeof onExportPDF === 'function') {
      onExportPDF({ includeSolutions: showSolutionSheet, ficheNumberOverride: olympiadNum, headerTheme });
      return;
    }
    openOlympiadesPrintWindow(lesson, {
      includeSolutions: showSolutionSheet,
      ficheNumberOverride: olympiadNum,
      headerTheme,
    });
  };

  const renderSectionCard = (sec, idx, isCorrection = false) => {
    const allImgs = collectSectionAllImages(sec);
    const figMap = buildSyntheseFigureMap(sec);
    const renderedUrls = new Set();
    const rawText = isCorrection ? (sec.solution || sec.corrige || '') : buildUnifiedSectionText(sec);
    if (!rawText && allImgs.length === 0) return null;

    const hasInline = hasFigureToken(rawText);
    let topImgs = [];
    let sideImgs = [];
    let bottomImgs = [];
    if (!isCorrection && allImgs.length > 0 && !hasInline) {
      const part = partitionTextAndFiguresByPosition(allImgs);
      topImgs = part.beforeImgs;
      sideImgs = part.sideImgs;
      bottomImgs = part.afterImgs;
    }

    const bodyNodes = renderOlympiadLines(rawText, {
      isArabic,
      isCorrection,
      figMap: !isCorrection ? figMap : null,
      renderedUrls,
      isMobile,
    });

    if (!isCorrection && hasInline && allImgs.length > 0) {
      bottomImgs = allImgs.filter((img) => {
        const u = getImageItemUrl(img);
        return u && !renderedUrls.has(u);
      });
    }

    const title = sec.title || (isArabic ? `المسألة ${idx + 1}` : `Problème ${idx + 1}`);
    const code = isArabic ? `م${idx + 1}` : `P${idx + 1}`;
    const sidePos = sideImgs[0]?.position === 'left' ? 'left' : 'right';
    const sideW = sideImgs.length > 0 ? resolveSideFigureWidthPct(sideImgs[0]) : 35;

    return (
      <article
        key={`${isCorrection ? 'corr' : 'pb'}-${idx}`}
        style={{
          border: `1px solid ${isCorrection ? '#cbd5e1' : '#dfd3b8'}`,
          borderRadius: '12px',
          background: '#ffffff',
          marginBottom: '1rem',
          overflow: 'hidden',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            padding: isMobile ? '0.6rem 0.75rem' : '0.7rem 1rem',
            background: isCorrection
              ? 'linear-gradient(90deg, #f0fdfa 0%, #ffffff 100%)'
              : 'linear-gradient(90deg, #fcf6e4 0%, #fffdf8 100%)',
            borderBottom: `1px solid ${isCorrection ? '#ccfbf1' : '#e7dcc4'}`,
            borderInlineStart: `4px solid ${isCorrection ? '#0f766e' : '#c9a227'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '28px',
                height: '24px',
                padding: '0 7px',
                borderRadius: '6px',
                background: isCorrection ? '#0f766e' : '#0f172a',
                border: `1px solid ${isCorrection ? '#5eead4' : '#d4af37'}`,
                color: isCorrection ? '#fff' : '#fde68a',
                fontSize: '0.75rem',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {code}
            </span>
            <h3 style={{ margin: 0, fontSize: isMobile ? '0.92rem' : '1rem', fontWeight: 700, color: '#0f172a' }}>
              {renderWithMath(title)}
            </h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            {sec.points ? (
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#8b6508', background: '#fef3c7', border: '1px solid #e5b84b', padding: '1px 7px', borderRadius: '999px' }}>
                {sec.points} {isArabic ? 'ن' : 'pts'}
              </span>
            ) : null}
            <span style={{ color: '#d4af37', fontSize: '0.82rem', letterSpacing: '1px' }}>★★★</span>
          </div>
        </div>

        <div style={{ padding: isMobile ? '0.75rem' : '0.95rem 1.2rem', color: '#0f172a', fontSize: isMobile ? '0.9rem' : '0.96rem', lineHeight: 1.6 }}>
          {sideImgs.length > 0 && !isMobile ? (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
              {sidePos === 'left' && (
                <div style={{ width: `${sideW}%`, flexShrink: 0 }}>
                  {sideImgs.map((f, fIdx) => renderFigureNode(f, `side-${fIdx}`, isMobile))}
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                {topImgs.map((f, fIdx) => renderFigureNode(f, `top-${fIdx}`, isMobile))}
                {bodyNodes}
              </div>
              {sidePos === 'right' && (
                <div style={{ width: `${sideW}%`, flexShrink: 0 }}>
                  {sideImgs.map((f, fIdx) => renderFigureNode(f, `side-${fIdx}`, isMobile))}
                </div>
              )}
            </div>
          ) : (
            <>
              {topImgs.map((f, fIdx) => renderFigureNode(f, `top-${fIdx}`, isMobile))}
              {bodyNodes}
              {sideImgs.map((f, fIdx) => renderFigureNode(f, `side-m-${fIdx}`, isMobile))}
            </>
          )}
          {bottomImgs.map((f, fIdx) => renderFigureNode(f, `bot-${fIdx}`, isMobile))}
        </div>
      </article>
    );
  };

  return (
    <div style={{ width: '100%', paddingBottom: '2rem' }} dir={isArabic ? 'rtl' : 'ltr'}>
      <style>{OLYMPIAD_SERIF_FONT_CSS}</style>
      {/* ── Control Bar ── */}
      <div
        className="no-print"
        style={{
          maxWidth: '840px',
          margin: '0 auto 1rem',
          padding: isMobile ? '0.65rem 0.78rem' : '0.72rem 1rem',
          borderRadius: '14px',
          background: 'var(--bg-card)',
          border: '1px solid rgba(201, 162, 39, 0.4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.6rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.26rem 0.72rem',
              borderRadius: '999px',
              background: 'linear-gradient(135deg, rgba(212, 175, 55, 0.18), rgba(184, 134, 11, 0.12))',
              border: '1px solid rgba(201, 162, 39, 0.42)',
              color: '#b8860b',
              fontSize: '0.75rem',
              fontWeight: 700,
            }}
          >
            <Trophy size={13} />
            <span>{isArabic ? 'أولمبياد التميز الذهبي' : 'Olympiades · Prestige Or'}</span>
          </span>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '2px 5px',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: 'var(--text-main)',
            }}
          >
            <span style={{ color: 'var(--text-muted)' }}>N°</span>
            <button type="button" onClick={() => stepNum(-1)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-main)', fontWeight: 700, padding: '0 4px' }}>−</button>
            <span style={{ minWidth: '22px', textAlign: 'center', color: '#b8860b', fontWeight: 700 }}>{olympiadNum}</span>
            <button type="button" onClick={() => stepNum(1)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-main)', fontWeight: 700, padding: '0 4px' }}>+</button>
          </div>

          {/* Dual Royal Header Theme Switcher (Obsidian Gold / Ivory & Gold) */}
          <div
            style={{
              display: 'inline-flex',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '2px',
            }}
          >
            <button
              type="button"
              onClick={() => setHeaderTheme('obsidian')}
              style={{
                border: 'none',
                borderRadius: '6px',
                padding: '0.22rem 0.55rem',
                fontSize: '0.72rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: !isIvory ? '#0f172a' : 'transparent',
                color: !isIvory ? '#fde68a' : 'var(--text-muted)',
              }}
            >
              {isArabic ? 'ليلي ذهبي' : 'Obsidian Or'}
            </button>
            <button
              type="button"
              onClick={() => setHeaderTheme('ivory')}
              style={{
                border: 'none',
                borderRadius: '6px',
                padding: '0.22rem 0.55rem',
                fontSize: '0.72rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: isIvory ? '#fef3c7' : 'transparent',
                color: isIvory ? '#785206' : 'var(--text-muted)',
              }}
            >
              {isArabic ? 'عاجي ذهبي' : 'Ivoire & Or'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {hasSolutions && (
            <button
              type="button"
              onClick={() => setShowSolutionSheet((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.42rem 0.78rem',
                borderRadius: '9px',
                border: '1px solid var(--border)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontSize: '0.77rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {showSolutionSheet ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{showSolutionSheet ? (isArabic ? 'إخفاء التصحيح' : 'Masquer Corrigé') : (isArabic ? 'عرض التصحيح' : 'Voir Corrigé')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.44rem 0.95rem',
              borderRadius: '9px',
              border: '1px solid #fde68a',
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #b8860b 140%)',
              color: '#fef3c7',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 3px 12px rgba(184, 134, 11, 0.25)',
            }}
          >
            <Printer size={14} />
            <span>{isArabic ? 'طباعة PDF الذهبي' : 'Imprimer PDF Prestige'}</span>
          </button>
        </div>
      </div>

      {/* ── Main Prestige Olympiad Sheet ── */}
      <div
        style={{
          maxWidth: '840px',
          margin: '0 auto 1.4rem',
          background: '#fffefb',
          border: '1.5px solid #dfd3b8',
          borderRadius: '16px',
          padding: isMobile ? '0.9rem' : '1.4rem 1.55rem',
          boxShadow: '0 10px 32px rgba(15, 23, 42, 0.08)',
        }}
      >
        {/* Golden Prestige Header (Obsidian Gold / Ivory & Gold) */}
        <header
          style={{
            position: 'relative',
            border: '1.8px solid #c9a227',
            borderRadius: '12px',
            background: isIvory
              ? 'radial-gradient(circle at 50% 22%, rgba(212, 175, 55, 0.14) 0%, rgba(212, 175, 55, 0) 58%), linear-gradient(145deg, #fffdf6 0%, #faf3e0 55%, #fffef9 100%)'
              : 'radial-gradient(circle at 50% 22%, rgba(212, 175, 55, 0.22) 0%, rgba(212, 175, 55, 0) 56%), linear-gradient(145deg, #0b132b 0%, #15213c 55%, #0e172a 100%)',
            color: isIvory ? '#0f172a' : '#fff',
            padding: isMobile ? '0.9rem 0.85rem' : '0.95rem 1.35rem',
            marginBottom: '1rem',
            boxShadow: isIvory
              ? 'inset 0 0 0 3px rgba(201, 162, 39, 0.2)'
              : 'inset 0 0 0 3px rgba(201, 162, 39, 0.18)',
            overflow: 'hidden',
          }}
        >
          {/* Inner delicate gold frame & 4 engraved filigree corners */}
          <div
            style={{
              position: 'absolute',
              inset: '5px',
              border: `1px solid ${isIvory ? 'rgba(184, 134, 11, 0.34)' : 'rgba(245, 208, 97, 0.26)'}`,
              borderRadius: '8px',
              pointerEvents: 'none',
            }}
          />
          <FiligreeCorner position="tl" />
          <FiligreeCorner position="tr" />
          <FiligreeCorner position="bl" />
          <FiligreeCorner position="br" />

          <div
            style={{
              position: 'relative',
              zIndex: 1,
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : '158px 1fr 158px',
              alignItems: 'center',
              gap: '0.75rem',
              textAlign: isMobile ? 'center' : 'inherit',
            }}
          >
            {!isMobile && (
              <div
                style={{
                  fontSize: '0.75rem',
                  color: isIvory ? '#475569' : '#cbd5e1',
                  lineHeight: 1.5,
                  paddingInlineEnd: '0.6rem',
                  borderInlineEnd: `1px solid ${isIvory ? 'rgba(184, 134, 11, 0.26)' : 'rgba(212, 175, 55, 0.24)'}`,
                }}
              >
                <div
                  style={{
                    display: 'inline-block',
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: '#fde68a',
                    border: `1px solid ${isIvory ? '#c9a227' : 'rgba(245,208,97,0.42)'}`,
                    background: isIvory ? '#0f172a' : 'rgba(212,175,55,0.13)',
                    padding: '1.5px 8px',
                    borderRadius: '999px',
                    marginBottom: '4px',
                  }}
                >
                  {school}
                </div>
                <div><strong style={{ color: isIvory ? '#0f172a' : '#fff', fontWeight: 600 }}>{isArabic ? 'الأستاذ:' : 'Pr.'}</strong> {teacher}</div>
                <div><strong style={{ color: isIvory ? '#0f172a' : '#fff', fontWeight: 600 }}>{isArabic ? 'السنة:' : 'A.S.'}</strong> {year}</div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '0.22rem' }}>
              <GoldenCrestIcon size={isMobile ? 44 : 48} />
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  letterSpacing: isArabic ? '0.02em' : '0.12em',
                  textTransform: 'uppercase',
                  color: isIvory ? '#fde68a' : '#0f172a',
                  background: isIvory
                    ? 'linear-gradient(90deg, #0f172a 0%, #1e293b 50%, #0f172a 100%)'
                    : 'linear-gradient(90deg, #d4af37 0%, #fef08a 50%, #d4af37 100%)',
                  border: isIvory ? '1px solid #d4af37' : 'none',
                  padding: '2px 13px',
                  borderRadius: '999px',
                  boxShadow: '0 2px 8px rgba(212, 175, 55, 0.25)',
                }}
              >
                <span>✦</span>
                <span>{isArabic ? 'إصدار التميّز والتفوّق · أولمبياد الرياضيات' : 'ÉDITION PRESTIGE · OLYMPIADES'}</span>
                <span>✦</span>
              </div>
              <h1
                style={{
                  margin: '0.2rem 0 0',
                  fontFamily: isArabic ? "'Amiri', 'Cairo', serif" : "'Playfair Display', 'Cinzel', Georgia, serif",
                  fontSize: isMobile ? '1.16rem' : '1.36rem',
                  fontWeight: 700,
                  color: isIvory ? '#0f172a' : '#fffdf5',
                  lineHeight: 1.24,
                  letterSpacing: isArabic ? '0' : '0.005em',
                }}
              >
                {displayTitle}
              </h1>
              <div style={{ fontSize: '0.72rem', color: '#d4af37', letterSpacing: '3.5px' }}>✦ ─── ❖ ─── ✦</div>
              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: isIvory ? '#785206' : '#fef3c7',
                  background: isIvory ? '#ffffff' : 'rgba(255,255,255,0.08)',
                  border: `1px solid ${isIvory ? '#d4af37' : 'rgba(245,208,97,0.34)'}`,
                  padding: '1.5px 11px',
                  borderRadius: '999px',
                }}
              >
                {levelLabel}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isMobile ? 'center' : 'flex-end',
                gap: '0.5rem',
                paddingInlineStart: isMobile ? 0 : '0.6rem',
                borderInlineStart: isMobile ? 'none' : `1px solid ${isIvory ? 'rgba(184, 134, 11, 0.26)' : 'rgba(212, 175, 55, 0.24)'}`,
              }}
            >
              <div
                style={{
                  textAlign: 'center',
                  padding: '0.32rem 0.62rem 0.26rem',
                  borderRadius: '10px',
                  background: 'linear-gradient(155deg, #f5d061 0%, #d4af37 48%, #a67c00 100%)',
                  border: '1.5px solid #fef3c7',
                  boxShadow: 'inset 0 0 0 1.5px rgba(15, 23, 42, 0.22), 0 3px 10px rgba(0, 0, 0, 0.22)',
                  color: '#0f172a',
                  minWidth: '64px',
                }}
              >
                <div style={{ fontSize: '0.55rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', opacity: 0.9 }}>
                  {isArabic ? 'أولمبياد' : 'OLYMPIADE'}
                </div>
                <div style={{ fontFamily: "'Cinzel', 'Cairo', serif", fontSize: '1.22rem', fontWeight: 700, lineHeight: 1.1, margin: '1px 0' }}>
                  {olympiadNum}
                </div>
                <div style={{ fontSize: '0.52rem', letterSpacing: '1.5px', color: '#451a03', opacity: 0.8 }}>
                  ★ ★ ★
                </div>
              </div>
              {qrDataUrl && (
                <div style={{ background: '#fffdf7', border: '1.5px solid #d4af37', borderRadius: '8px', padding: '3px', textAlign: 'center' }}>
                  <img src={qrDataUrl} alt="QR" style={{ width: '44px', height: '44px', display: 'block' }} />
                  <div style={{ fontSize: '0.52rem', fontWeight: 700, color: '#8b6508' }}>{isArabic ? 'الحل' : 'CORRIGÉ'}</div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Problems List */}
        <div>
          {sections.map((sec, idx) => renderSectionCard(sec, idx, false))}
        </div>
      </div>

      {/* ── Separate Golden Corrigé Sheet ── */}
      {hasSolutions && showSolutionSheet && (
        <div
          style={{
            maxWidth: '840px',
            margin: '0 auto',
            background: '#fffefb',
            border: '1.5px solid #99f6e4',
            borderRadius: '16px',
            padding: isMobile ? '0.9rem' : '1.4rem 1.55rem',
            boxShadow: '0 10px 32px rgba(15, 23, 42, 0.07)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.85rem 1.1rem',
              borderRadius: '11px',
              background: 'linear-gradient(135deg, #0f172a 0%, #134e4a 100%)',
              border: '1.5px solid #c9a227',
              color: '#fff',
              marginBottom: '1rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '1rem', fontWeight: 700, color: '#fef3c7' }}>
                <CheckCircle2 size={17} style={{ color: '#5eead4' }} />
                <span>{isArabic ? 'التصحيح النموذجي واستراتيجيات الحل الأولمبي' : 'CORRIGÉ OFFICIEL & STRATÉGIES DE RÉSOLUTION'}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: '#cbd5e1', marginTop: '2px' }}>
                {rawTitle} — {levelLabel}
              </div>
            </div>
            <GoldenCrestIcon size={36} />
          </div>

          {sections.map((sec, idx) =>
            (sec.solution || sec.corrige || '').trim() ? renderSectionCard(sec, idx, true) : null
          )}
        </div>
      )}
    </div>
  );
}
