import { useEffect, useMemo, useState } from 'react';
import { Printer, Eye, EyeOff, PenTool, CheckCircle2, Sigma } from 'lucide-react';
import { resolveDocumentQrPayload, generateStyledQrDataUrl } from '../utils/qrEngine';
import useIsMobile from '../hooks/useIsMobile';
import { getLevelDisplayName, normalizeLevel } from '../utils/levelHelpers';
import { buildUnifiedSectionText } from '../utils/mathEnvHelper';
import { renderWithMath, SmartTableRenderer } from '../utils/mathRenderer';
import { ensureHandwritingFontsLoaded } from '../utils/fontLoader';
import {
  SYNTHESE_FONT_OPTIONS,
  SYNTHESE_HANDWRITTEN_MATH_CSS,
  getSyntheseHwFontStack,
  buildSyntheseFigureMap,
  fixStrayNumberedBold,
  collectSectionAllImages,
  resolveSyntheseFicheBadge,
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

const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

function renderSyntheseFigureNode(fig, key, isMobile = false) {
  const src = getImageItemUrl(fig);
  if (!src) return null;
  const align = fig.align || 'center';
  const widthPct = Math.min(100, Math.max(25, Number(fig.width_pct) || 75));
  const cap = fig.caption || fig.alt || '';
  const showCap = cap && !/^(figure(\s*g[ée]om[ée]trique)?|illustration|image|photo|شكل(\s*هندسي)?)$/i.test(cap.trim());

  return (
    <figure key={key} style={{ margin: '0.75rem 0', textAlign: align }}>
      <div style={{ display: 'inline-block', maxWidth: isMobile ? '100%' : `${widthPct}%` }}>
        <img
          src={src}
          alt={cap || 'Figure'}
          style={{
            maxWidth: '100%',
            maxHeight: '290px',
            borderRadius: '10px',
            border: '1px solid #cbd5e1',
            background: '#fff',
            padding: '4px',
            display: 'block',
            margin: align === 'center' ? '0 auto' : undefined,
          }}
        />
        {showCap && (
          <figcaption style={{ fontSize: '0.78em', color: '#64748b', marginTop: '4px', textAlign: 'center' }}>
            {renderWithMath(cap)}
          </figcaption>
        )}
      </div>
    </figure>
  );
}

function renderInlineWithFigures(text, { figMap, renderedUrls, isMobile = false, keyPrefix = 'inl' } = {}) {
  if (!text) return null;
  if (!figMap || figMap.size === 0 || !hasFigureToken(text)) {
    return renderWithMath(text);
  }
  const segs = splitTextByFigureTokens(text);
  return segs.map((seg, sIdx) => {
    if (seg.type !== 'figure') {
      return seg.value ? <span key={`${keyPrefix}-t-${sIdx}`}>{renderWithMath(seg.value)}</span> : null;
    }
    const fig = resolveFigureItem(figMap, seg);
    if (!fig) return <span key={`${keyPrefix}-raw-${sIdx}`}>{seg.rawToken}</span>;
    const url = getImageItemUrl(fig);
    if (url && renderedUrls) renderedUrls.add(url);
    return renderSyntheseFigureNode(fig, `${keyPrefix}-f-${sIdx}`, isMobile);
  });
}

function renderSyntheseLines(rawText, { isArabic = false, isCorrection = false, figMap = null, renderedUrls = null, isMobile = false } = {}) {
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
      nodes.push(<div key={`sp-${i}`} style={{ height: '0.45rem' }} />);
      i++;
      continue;
    }

    // Standalone [[FIG:N]] line
    const figTok = isStandaloneFigureLine(t);
    if (figTok && figMap) {
      const fig = resolveFigureItem(figMap, figTok);
      if (fig) {
        const url = getImageItemUrl(fig);
        if (url && renderedUrls) renderedUrls.add(url);
        nodes.push(renderSyntheseFigureNode(fig, `fig-${i}`, isMobile));
        i++;
        continue;
      }
    }

    // Multi-line block math $$...$$
    if (t.startsWith('$$') && (!t.endsWith('$$') || t.length <= 4)) {
      const buf = [t];
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        buf.push(lines[i]);
        i++;
      }
      nodes.push(
        <div key={`bm-${i}`} style={{ margin: '0.5rem 0', overflowX: 'auto' }}>
          {renderWithMath(buf.join('\n'))}
        </div>
      );
      continue;
    }

    // Markdown table
    if (t.startsWith('|') && t.endsWith('|') && i + 1 < lines.length && /^[|\-:\s]+$/.test(lines[i + 1].trim())) {
      const tableLines = [t, lines[i + 1].trim()];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      nodes.push(
        <div key={`tbl-${i}`} style={{ margin: '0.6rem 0', overflowX: 'auto' }}>
          <SmartTableRenderer markdown={tableLines.join('\n')} />
        </div>
      );
      continue;
    }

    // Partie header
    const partieMatch = t.match(/^(?:\*\*)?\s*(Partie\s+[IVX0-9]+|الجزء\s+[\u0600-\u06FF0-9]+)\s*(?:[:\-–—]\s*(.*))?(?:\*\*)?$/i);
    if (partieMatch) {
      const pLabel = partieMatch[1].replace(/\*\*/g, '').trim();
      const pSub = (partieMatch[2] || '').replace(/\*\*/g, '').trim();
      nodes.push(
        <div
          key={`pt-${i}`}
          style={{
            display: 'inline-block',
            margin: '0.75rem 0 0.4rem',
            padding: '0.18rem 0.85rem',
            borderRadius: '8px',
            background: isCorrection ? 'rgba(5, 150, 105, 0.1)' : 'rgba(30, 58, 138, 0.08)',
            borderBottom: `2px solid ${isCorrection ? '#059669' : '#1d4ed8'}`,
            color: isCorrection ? '#065f46' : '#1e3a8a',
            fontWeight: 700,
            fontSize: '1.05em',
          }}
        >
          <span>{pLabel}</span>
          {pSub ? <> — {renderWithMath(pSub)}</> : null}
        </div>
      );
      i++;
      continue;
    }

    // Markdown Heading
    if (/^#{1,4}\s+/.test(t)) {
      nodes.push(
        <div
          key={`hd-${i}`}
          style={{
            fontWeight: 700,
            fontSize: '1.08em',
            color: isCorrection ? '#047857' : '#005086',
            borderBottom: '1px dashed rgba(0, 80, 134, 0.28)',
            paddingBottom: '2px',
            margin: '0.6rem 0 0.3rem',
          }}
        >
          {renderWithMath(t.replace(/^#{1,4}\s+/, ''))}
        </div>
      );
      i++;
      continue;
    }

    // Correction callout
    const calloutMatch = t.match(/^(?:\*\*)?(R[ée]ponse|Conclusion|Astuce|Remarque|M[ée]thode|الجواب|النتيجة|ملاحظة)\s*:?\s*(?:\*\*)?(.*)$/i);
    if (calloutMatch && isCorrection) {
      nodes.push(
        <div
          key={`co-${i}`}
          style={{
            margin: '0.45rem 0',
            padding: '0.45rem 0.85rem',
            borderRadius: '9px',
            background: 'rgba(16, 185, 129, 0.09)',
            borderInlineStart: '3.5px solid #059669',
            color: '#064e3b',
          }}
        >
          <strong>{calloutMatch[1]} :</strong> {renderWithMath(calloutMatch[2].replace(/^\*\*/, '').trim())}
        </div>
      );
      i++;
      continue;
    }

    // Numbered question 1) or 1.
    const numMatch = t.match(/^(?:\*\*)?(\d+)\s*[.)]\s*(?:\*\*)?(.*)$/);
    if (numMatch) {
      nodes.push(
        <div
          key={`q-${i}`}
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', margin: '0.45rem 0' }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              minWidth: '25px',
              height: '25px',
              padding: '0 6px',
              borderRadius: '7px',
              background: isCorrection ? '#ecfdf5' : '#eff6ff',
              border: `1.5px solid ${isCorrection ? '#059669' : '#2563eb'}`,
              color: isCorrection ? '#047857' : '#1d4ed8',
              fontFamily: "'Inter', sans-serif",
              fontWeight: 900,
              fontSize: '0.76em',
              marginTop: '0.2rem',
              flexShrink: 0,
            }}
          >
            {numMatch[1]}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineWithFigures(fixStrayNumberedBold(t, numMatch[2]), { figMap, renderedUrls, isMobile, keyPrefix: `q-${i}` })}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // Sub-question a) b)
    const subMatch = t.match(/^(?:\*\*)?([a-e]|i{1,3}|iv)\s*[.)]\s*(?:\*\*)?(.*)$/i);
    if (subMatch && t.length < 400) {
      nodes.push(
        <div
          key={`sq-${i}`}
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.45rem',
            margin: '0.25rem 0',
            paddingInlineStart: '1.15rem',
          }}
        >
          <span
            style={{
              fontFamily: "'Inter', sans-serif",
              fontWeight: 800,
              fontSize: '0.84em',
              color: isCorrection ? '#047857' : '#1d4ed8',
              minWidth: '22px',
              marginTop: '0.18rem',
              flexShrink: 0,
            }}
          >
            {subMatch[1]})
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineWithFigures(fixStrayNumberedBold(t, subMatch[2]), { figMap, renderedUrls, isMobile, keyPrefix: `sq-${i}` })}
          </div>
        </div>
      );
      i++;
      continue;
    }

    // Bullet
    if (/^[-•*]\s+/.test(t) && !t.startsWith('**')) {
      nodes.push(
        <div
          key={`bl-${i}`}
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', margin: '0.25rem 0', paddingInlineStart: '0.6rem' }}
        >
          <span style={{ color: isCorrection ? '#059669' : '#1d4ed8', fontWeight: 900, flexShrink: 0 }}>•</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineWithFigures(t.replace(/^[-•*]\s+/, ''), { figMap, renderedUrls, isMobile, keyPrefix: `bl-${i}` })}
          </div>
        </div>
      );
      i++;
      continue;
    }

    nodes.push(
      <div key={`p-${i}`} style={{ marginBottom: '0.3rem' }}>
        {renderInlineWithFigures(t, { figMap, renderedUrls, isMobile, keyPrefix: `p-${i}` })}
      </div>
    );
    i++;
  }

  return nodes;
}

export default function ExerciceSyntheseTemplate({
  lesson,
  onExportPDF,
  showSolutionsDefault = true,
}) {
  const isMobile = useIsMobile(768);
  const [fontId, setFontId] = useState('Patrick Hand');
  const [handwrittenMath, setHandwrittenMath] = useState(true);
  const [showSolutionSheet, setShowSolutionSheet] = useState(showSolutionsDefault);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const header = lesson?.content?.header || {};
  const initialFicheNumber = String(
    header.fiche_number ??
      lesson?.chapterNumber ??
      lesson?.chapter_number ??
      header.chapter_number ??
      '01'
  ).trim() || '01';
  const [ficheNumberInput, setFicheNumberInput] = useState(initialFicheNumber);
  const sections = useMemo(() => lesson?.content?.sections || lesson?.sections || [], [lesson]);

  useEffect(() => {
    setFicheNumberInput(initialFicheNumber);
  }, [initialFicheNumber]);

  const stepFicheNumber = (delta) => {
    const parsed = parseInt(String(ficheNumberInput || '1').replace(/[^\d]/g, ''), 10);
    const cur = Number.isNaN(parsed) ? 1 : parsed;
    const next = Math.max(1, Math.min(999, cur + delta));
    setFicheNumberInput(String(next).padStart(2, '0'));
  };

  const title = header.fiche_title || lesson?.title || 'Exercice de Synthèse';
  const rawLevel = lesson?.level || header.level || '';
  const normLevel = normalizeLevel(rawLevel);

  const isArabic = useMemo(
    () =>
      lesson?.content?.metadata?.language === 'ar' ||
      HAS_ARABIC_RE.test(title) ||
      sections.some((s) => HAS_ARABIC_RE.test(`${s?.title || ''} ${s?.content || ''}`)),
    [lesson, title, sections]
  );

  const levelLabel = getLevelDisplayName(normLevel, isArabic) || rawLevel || (isArabic ? 'ثانوي تأهيلي' : 'Lycée Qualifiant');
  const teacher =
    lesson?.teacher ||
    header.teacher ||
    (typeof window !== 'undefined' && window.localStorage?.getItem('profName')) ||
    '';
  const phone =
    lesson?.phone ||
    header.phone ||
    (typeof window !== 'undefined' && window.localStorage?.getItem('profPhone')) ||
    '';
  const academicYear =
    header.academic_year ||
    (typeof window !== 'undefined' &&
      (window.localStorage?.getItem('profAcademicYear') || window.localStorage?.getItem('academicYear'))) ||
    '2026/2027';

  const targetSections = useMemo(() => {
    const filtered = sections.filter((s) => s && (s.type === 'exercise' || buildUnifiedSectionText(s).trim() !== ''));
    return filtered.length > 0 ? filtered : sections.slice(0, 1);
  }, [sections]);

  const hasAnySolution = targetSections.some((s) => s?.solution && String(s.solution).trim().length > 0);

  useEffect(() => {
    ensureHandwritingFontsLoaded();
  }, []);

  useEffect(() => {
    let active = true;
    const target = resolveDocumentQrPayload({
      docType: 'exercice_synthese',
      lesson,
      header,
      title,
      level: normLevel,
      phone,
      customMessage: isArabic
        ? `السلام عليكم أستاذ، أريد تصحيح التمرين التوليفي: ${title}`
        : `Bonjour Professeur, corrigé de l'Exercice de Synthèse : ${title}`
    });
    if (!target) {
      setQrDataUrl('');
      return () => { active = false; };
    }
    generateStyledQrDataUrl(target, { width: 120, margin: 1 })
      .then((url) => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setQrDataUrl(''); });
    return () => { active = false; };
  }, [lesson, header, phone, title, normLevel, isArabic]);

  const selectedFont = SYNTHESE_FONT_OPTIONS.find((f) => f.id === fontId) || SYNTHESE_FONT_OPTIONS[0];
  const handwritingFamily = isArabic ? "'Aref Ruqaa', 'Cairo', serif" : selectedFont.family;
  const mathFontStack = getSyntheseHwFontStack(fontId, isArabic);
  const mathScale = fontId === 'Caveat' && !isArabic ? '1.14em' : '1.04em';

  const sheetBaseStyle = (isCorr = false) => ({
    position: 'relative',
    width: '100%',
    maxWidth: '820px',
    margin: '0 auto 1.5rem',
    backgroundColor: '#fffefb',
    backgroundImage: 'linear-gradient(to bottom, transparent 29px, rgba(148, 163, 184, 0.12) 30px)',
    backgroundSize: '100% 30px',
    border: `1.5px solid ${isCorr ? '#6ee7b7' : '#cbd5e1'}`,
    borderRadius: isMobile ? '14px' : '16px',
    padding: isMobile
      ? isArabic
        ? '1rem 1.35rem 1rem 0.9rem'
        : '1rem 0.9rem 1rem 1.35rem'
      : isArabic
        ? '1.65rem 2.6rem 1.5rem 1.85rem'
        : '1.65rem 1.85rem 1.5rem 2.6rem',
    boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
    color: '#1e293b',
    fontFamily: handwritingFamily,
    '--es-hw-font': mathFontStack,
    '--es-hw-math-scale': mathScale,
    overflow: 'hidden',
  });

  return (
    <div style={{ width: '100%', paddingBottom: '2rem' }} dir={isArabic ? 'rtl' : 'ltr'}>
      <style>{SYNTHESE_HANDWRITTEN_MATH_CSS}</style>
      {/* Toolbar */}
      <div
        className="no-print"
        style={{
          maxWidth: '820px',
          margin: '0 auto 1rem',
          padding: isMobile ? '0.65rem 0.85rem' : '0.7rem 1rem',
          borderRadius: '14px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.28rem 0.7rem',
              borderRadius: '99px',
              background: 'rgba(37, 99, 235, 0.12)',
              color: '#1d4ed8',
              fontSize: '0.75rem',
              fontWeight: 800,
            }}
          >
            <PenTool size={13} />
            {isArabic ? 'ورقة تمرين توليفي' : 'Modèle Exercice de Synthèse'}
          </span>

          {!isArabic && (
            <select
              value={fontId}
              onChange={(e) => setFontId(e.target.value)}
              className="input-control"
              style={{ width: 'auto', padding: '0.32rem 0.65rem', fontSize: '0.76rem', fontWeight: 700 }}
              title="Style manuscrit"
            >
              {SYNTHESE_FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setHandwrittenMath((v) => !v)}
            className="btn-outline"
            style={{
              padding: '0.32rem 0.72rem',
              borderRadius: '99px',
              fontSize: '0.74rem',
              fontWeight: 800,
              borderColor: handwrittenMath ? '#2563eb' : 'var(--border)',
              color: handwrittenMath ? '#1d4ed8' : 'var(--text-muted)',
              background: handwrittenMath ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
            }}
            title={isArabic ? 'تفعيل أو إيقاف خط اليد للرموز الرياضية' : 'Activer/désactiver les symboles mathématiques manuscrits'}
          >
            <Sigma size={13} />
            <span>
              {handwrittenMath
                ? isArabic ? 'رموز بخط اليد ✓' : 'Maths manuscrites ✓'
                : isArabic ? 'رموز LaTeX عادية' : 'Maths LaTeX'}
            </span>
          </button>

          {/* Fiche Number Control */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              padding: '2px 5px',
              borderRadius: '99px',
              border: '1px solid var(--border)',
              background: 'var(--bg-main)',
              fontSize: '0.73rem',
              fontWeight: 800,
            }}
            title={isArabic ? 'تعديل رقم الورقة (FICHE)' : 'Modifier le numéro de FICHE'}
          >
            <span style={{ padding: '0 4px', color: 'var(--text-muted)' }}>
              {isArabic ? 'ورقة N°' : 'FICHE N°'}
            </span>
            <button
              type="button"
              onClick={() => stepFicheNumber(-1)}
              style={{
                width: 22,
                height: 22,
                borderRadius: '99px',
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontWeight: 900,
                cursor: 'pointer',
                lineHeight: 1,
              }}
            >
              −
            </button>
            <input
              type="text"
              value={ficheNumberInput}
              onChange={(e) => setFicheNumberInput(e.target.value)}
              maxLength={6}
              style={{
                width: '36px',
                textAlign: 'center',
                border: 'none',
                background: 'transparent',
                color: '#1d4ed8',
                fontWeight: 900,
                fontSize: '0.78rem',
                outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={() => stepFicheNumber(1)}
              style={{
                width: 22,
                height: 22,
                borderRadius: '99px',
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontWeight: 900,
                cursor: 'pointer',
                lineHeight: 1,
              }}
            >
              +
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {hasAnySolution && (
            <button
              type="button"
              onClick={() => setShowSolutionSheet((v) => !v)}
              className="btn-outline"
              style={{
                padding: '0.38rem 0.85rem',
                borderRadius: '99px',
                fontSize: '0.76rem',
                fontWeight: 800,
                borderColor: showSolutionSheet ? 'var(--emerald)' : 'var(--border)',
                color: showSolutionSheet ? 'var(--emerald)' : 'var(--text-main)',
                background: showSolutionSheet ? 'var(--emerald-soft)' : 'transparent',
              }}
            >
              {showSolutionSheet ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>
                {showSolutionSheet
                  ? isArabic
                    ? 'إظهار ورقة التصحيح'
                    : 'Feuille Corrigé visible'
                  : isArabic
                    ? 'إظهار التصحيح'
                    : 'Afficher la feuille Corrigé'}
              </span>
            </button>
          )}

          {typeof onExportPDF === 'function' && (
            <button
              type="button"
              onClick={() =>
                onExportPDF({
                  handwritingFont: fontId,
                  showSolutions: showSolutionSheet,
                  handwrittenMath,
                  ficheNumber: ficheNumberInput,
                })
              }
              className="btn"
              style={{
                padding: '0.4rem 0.95rem',
                borderRadius: '99px',
                fontSize: '0.78rem',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
              }}
            >
              <Printer size={14} />
              <span>{isArabic ? 'طباعة PDF' : 'Imprimer PDF'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Render Sheets (1 Exercise Énoncé Sheet + Separate Corrigé Sheet) */}
      {targetSections.map((sec, idx) => {
        const statementText = buildUnifiedSectionText(sec) || sec?.content || '';
        const secTitle = sec?.title && sec.title !== title ? sec.title : '';
        const numBadge = resolveSyntheseFicheBadge(
          ficheNumberInput,
          idx,
          sec?.fiche_number || sec?.exercise_number
        );
        const solText = String(sec?.solution || '').trim();

        return (
          <div key={sec.id || idx}>
            {/* SHEET 1: ÉNONCÉ */}
            <section style={sheetBaseStyle(false)}>
              {/* Vertical margin double line */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  [isArabic ? 'right' : 'left']: isMobile ? '0.68rem' : '1.45rem',
                  width: '3px',
                  borderLeft: '1px solid rgba(225, 29, 72, 0.28)',
                  borderRight: '1px solid rgba(225, 29, 72, 0.16)',
                  pointerEvents: 'none',
                }}
              />

              {/* Signature Masthead */}
              <header
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '1fr 1.8fr auto',
                  alignItems: 'center',
                  gap: isMobile ? '0.65rem' : '0.85rem',
                  background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 55%, #eef2ff 100%)',
                  border: '1.5px solid #1e3a8a',
                  borderTop: '4px solid #1d4ed8',
                  borderRadius: '12px',
                  padding: isMobile ? '0.75rem 0.85rem' : '0.75rem 1rem',
                  marginBottom: '1rem',
                  boxShadow: '0 3px 10px rgba(30, 58, 138, 0.08)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexDirection: isMobile ? 'row' : 'column',
                    flexWrap: 'wrap',
                    alignItems: isMobile ? 'center' : 'flex-start',
                    gap: isMobile ? '0.4rem 0.8rem' : '0.2rem',
                    fontFamily: "'Inter', sans-serif",
                  }}
                >
                  <span
                    style={{
                      background: '#1e3a8a',
                      color: '#fff',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '0.66rem',
                      fontWeight: 900,
                      letterSpacing: '0.07em',
                    }}
                  >
                    L&apos;CONQ · {isArabic ? 'الرياضيات' : 'MATHS'}
                  </span>
                  {teacher && (
                    <span style={{ fontSize: '0.74rem', color: '#334155', fontWeight: 600 }}>
                      <strong style={{ color: '#0f172a' }}>{isArabic ? 'الأستاذ:' : 'Pr.'}</strong> {teacher}
                    </span>
                  )}
                  <span style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>
                    <strong>{isArabic ? 'السنة:' : 'A.S.'}</strong> {academicYear}
                  </span>
                </div>

                <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
                  <span
                    style={{
                      fontFamily: "'Inter', sans-serif",
                      fontSize: '0.68rem',
                      fontWeight: 900,
                      letterSpacing: '0.1em',
                      color: '#1d4ed8',
                      background: '#fff',
                      border: '1px solid #93c5fd',
                      padding: '2px 11px',
                      borderRadius: '99px',
                    }}
                  >
                    ✍️ {isArabic ? 'تمرين توليفي شامل' : 'EXERCICE DE SYNTHÈSE'}
                  </span>
                  <h1 style={{ margin: 0, fontSize: isMobile ? '1.35rem' : '1.65rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.15 }}>
                    {title}
                  </h1>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.35rem', fontFamily: "'Inter', sans-serif" }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#1e3a8a', background: 'rgba(30, 58, 138, 0.08)', padding: '2px 8px', borderRadius: '99px' }}>
                      {levelLabel}
                    </span>
                    {sec?.points && (
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#9a3412', background: '#ffedd5', border: '1px solid #fdba74', padding: '2px 8px', borderRadius: '99px' }}>
                        ⚖️ {sec.points}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: isMobile ? 'center' : 'flex-end', gap: '0.5rem', fontFamily: "'Inter', sans-serif" }}>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 44,
                      height: 46,
                      borderRadius: '9px',
                      background: 'linear-gradient(155deg, #1e3a8a, #2563eb)',
                      color: '#fff',
                    }}
                  >
                    <span style={{ fontSize: '0.52rem', fontWeight: 800, opacity: 0.85 }}>{isArabic ? 'ورقة' : 'FICHE'}</span>
                    <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>{numBadge}</span>
                  </div>
                  {qrDataUrl && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '7px', padding: '3px' }}>
                      <img src={qrDataUrl} alt="QR Corrigé" style={{ width: 38, height: 38, display: 'block' }} />
                      <span style={{ fontSize: '0.5rem', fontWeight: 900, color: '#1e3a8a' }}>{isArabic ? 'الحل' : 'CORRIGÉ'}</span>
                    </div>
                  )}
                </div>
              </header>

              {secTitle && (
                <div
                  style={{
                    margin: '0 0 0.75rem',
                    padding: '0.3rem 0.75rem',
                    borderRadius: '8px',
                    background: 'rgba(37, 99, 235, 0.07)',
                    borderInlineStart: '3.5px solid #1d4ed8',
                    fontSize: isMobile ? '1.05rem' : '1.18rem',
                    fontWeight: 700,
                    color: '#1e3a8a',
                  }}
                >
                  {secTitle}
                </div>
              )}

              {/* Handwritten Exercise Body (with inline [[FIG:N]] & side/top/bottom figure support) */}
              {(() => {
                const figMap = buildSyntheseFigureMap(sec, sections, lesson);
                const renderedUrls = new Set();
                const allFigs = collectSectionAllImages(sec);
                const {
                  cleanedText,
                  topFigs,
                  sideRightFigs,
                  sideLeftFigs,
                  bottomFigs,
                } = partitionTextAndFiguresByPosition(statementText, figMap, allFigs, sec?.image || '', renderedUrls);

                const bodyNodes = renderSyntheseLines(cleanedText, {
                  isArabic,
                  isCorrection: false,
                  figMap,
                  renderedUrls,
                  isMobile,
                });

                const extraBottom = (bottomFigs || []).filter((f) => {
                  const u = getImageItemUrl(f);
                  if (!u || renderedUrls.has(u)) return false;
                  renderedUrls.add(u);
                  return true;
                });

                const hasSide = !isMobile && (sideRightFigs.length > 0 || sideLeftFigs.length > 0);
                const sideFig = sideRightFigs[0] || sideLeftFigs[0];
                const sidePct = sideFig ? resolveSideFigureWidthPct(sideFig.width_pct) : 38;

                return (
                  <div
                    className={handwrittenMath ? 'es-handwriting-math' : ''}
                    style={{ fontSize: isMobile ? '1.12rem' : '1.28rem', lineHeight: 1.76, color: '#1e293b' }}
                  >
                    {topFigs.map((f, fIdx) => renderSyntheseFigureNode(f, `top-f-${fIdx}`, isMobile))}
                    {hasSide ? (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: sideLeftFigs.length > 0 ? 'row-reverse' : 'row',
                          gap: '1.1rem',
                          alignItems: 'flex-start',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>{bodyNodes}</div>
                        <div style={{ width: `${sidePct}%`, flexShrink: 0 }}>
                          {[...sideRightFigs, ...sideLeftFigs].map((f, fIdx) => renderSyntheseFigureNode(f, `side-f-${fIdx}`, false))}
                        </div>
                      </div>
                    ) : (
                      <>
                        {bodyNodes}
                        {isMobile && [...sideRightFigs, ...sideLeftFigs].map((f, fIdx) => renderSyntheseFigureNode(f, `mside-f-${fIdx}`, true))}
                      </>
                    )}
                    {extraBottom.map((f, fIdx) => renderSyntheseFigureNode(f, `bot-f-${fIdx}`, isMobile))}
                  </div>
                );
              })()}

              <footer
                style={{
                  marginTop: '1.25rem',
                  paddingTop: '0.5rem',
                  borderTop: '1px dashed rgba(30, 58, 138, 0.25)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                  fontFamily: "'Inter', sans-serif",
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: '#64748b',
                }}
              >
                <span>{isArabic ? 'تمنياتي لكم بالتوفيق والتميز ✍️' : 'Prenez le temps de bien rédiger chaque étape ✍️'}</span>
                <span>L&apos;CONQ Edition · {levelLabel}</span>
              </footer>
            </section>

            {/* SHEET 2: DEDICATED CORRIGÉ SHEET */}
            {showSolutionSheet && solText && (
              <section className="es-sheet-corrige" style={sheetBaseStyle(true)}>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    [isArabic ? 'right' : 'left']: isMobile ? '0.68rem' : '1.45rem',
                    width: '3px',
                    borderLeft: '1px solid rgba(5, 150, 105, 0.3)',
                    borderRight: '1px solid rgba(5, 150, 105, 0.18)',
                    pointerEvents: 'none',
                  }}
                />

                <header
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : '1fr 1.8fr auto',
                    alignItems: 'center',
                    gap: isMobile ? '0.6rem' : '0.85rem',
                    background: 'linear-gradient(135deg, #f0fdf4 0%, #ecfdf5 60%, #e6fffa 100%)',
                    border: '1.5px solid #047857',
                    borderTop: '4px solid #059669',
                    borderRadius: '12px',
                    padding: isMobile ? '0.75rem 0.85rem' : '0.75rem 1rem',
                    marginBottom: '1rem',
                    boxShadow: '0 3px 10px rgba(4, 120, 87, 0.08)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: isMobile ? 'row' : 'column', flexWrap: 'wrap', gap: isMobile ? '0.4rem 0.8rem' : '0.2rem', fontFamily: "'Inter', sans-serif" }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        width: 'fit-content',
                        background: '#047857',
                        color: '#fff',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '0.66rem',
                        fontWeight: 900,
                      }}
                    >
                      <CheckCircle2 size={11} /> {isArabic ? 'ورقة التصحيح' : 'CORRIGÉ OFFICIEL'}
                    </span>
                    {teacher && (
                      <span style={{ fontSize: '0.74rem', color: '#334155', fontWeight: 600 }}>
                        <strong style={{ color: '#0f172a' }}>{isArabic ? 'الأستاذ:' : 'Pr.'}</strong> {teacher}
                      </span>
                    )}
                  </div>

                  <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25rem' }}>
                    <span
                      style={{
                        fontFamily: "'Inter', sans-serif",
                        fontSize: '0.68rem',
                        fontWeight: 900,
                        letterSpacing: '0.1em',
                        color: '#047857',
                        background: '#fff',
                        border: '1px solid #6ee7b7',
                        padding: '2px 11px',
                        borderRadius: '99px',
                      }}
                    >
                      ✓ {isArabic ? 'الحل المفصل — التمرين التوليفي' : 'CORRIGÉ DÉTAILLÉ — SYNTHÈSE'}
                    </span>
                    <h2 style={{ margin: 0, fontSize: isMobile ? '1.25rem' : '1.48rem', fontWeight: 700, color: '#064e3b', lineHeight: 1.15 }}>
                      {title}
                    </h2>
                  </div>

                  <div style={{ display: 'flex', justifyContent: isMobile ? 'center' : 'flex-end', fontFamily: "'Inter', sans-serif" }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 44,
                        height: 46,
                        borderRadius: '9px',
                        background: 'linear-gradient(155deg, #065f46, #059669)',
                        color: '#fff',
                      }}
                    >
                      <span style={{ fontSize: '0.52rem', fontWeight: 800, opacity: 0.85 }}>{isArabic ? 'تصحيح' : 'SOL.'}</span>
                      <span style={{ fontSize: '1.05rem', fontWeight: 900, lineHeight: 1 }}>{numBadge}</span>
                    </div>
                  </div>
                </header>

                {(() => {
                  const figMap = buildSyntheseFigureMap(sec, sections, lesson);
                  const renderedUrls = new Set();
                  return (
                    <div
                      className={handwrittenMath ? 'es-handwriting-math es-canvas-corr' : 'es-canvas-corr'}
                      style={{ fontSize: isMobile ? '1.1rem' : '1.25rem', lineHeight: 1.76, color: '#1e293b' }}
                    >
                      {renderSyntheseLines(solText, { isArabic, isCorrection: true, figMap, renderedUrls, isMobile })}
                    </div>
                  );
                })()}

                <footer
                  style={{
                    marginTop: '1.25rem',
                    paddingTop: '0.5rem',
                    borderTop: '1px dashed rgba(5, 150, 105, 0.3)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.4rem',
                    fontFamily: "'Inter', sans-serif",
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: '#047857',
                  }}
                >
                  <span>{isArabic ? 'منهجية مصححة وفق التوجيهات الرسمية' : 'Rédaction rigoureuse conforme au Programme Marocain'}</span>
                  <span>L&apos;CONQ Edition · Corrigé {numBadge}</span>
                </footer>
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}
