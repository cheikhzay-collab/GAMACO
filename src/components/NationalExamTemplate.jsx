import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { resolveDocumentQrPayload, generateStyledQrDataUrl } from '../utils/qrEngine';
import { getGlobalPrimeSettings } from '../utils/devoirPrimeHelpers';
import { renderWithMath } from '../utils/mathRenderer';
import { parseNationalExamExercise, extractNationalExamMeta } from '../utils/nationalExamHelpers';
import {
  buildFigureMapFromList,
  splitTextByFigureTokens,
  resolveFigureItem,
  hasFigureToken,
  stripFigureTokens,
  getImageItemUrl,
  normalizeFigurePosition,
  isSideFigurePosition,
  resolveSideFigureWidthPct,
  partitionTextAndFiguresByPosition,
} from '../utils/figureShortcodes';

const renderNeFigure = (fig, key, asRowSide = false) => {
  const url = getImageItemUrl(fig);
  if (!url) return null;
  const pos = normalizeFigurePosition(fig.position);
  const isSide = pos === 'side_right' || pos === 'side_left';
  const align = fig.align === 'left' || fig.align === 'right' ? fig.align : 'center';
  const justify = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  const widthPct = isSide
    ? resolveSideFigureWidthPct(fig.width_pct)
    : Math.min(100, Math.max(20, Number(fig.width_pct) || 75));
  const rawCap = (fig.caption || fig.alt || '').trim();
  const isRedundant = !rawCap || /^(figure(\s*g[ée]om[ée]trique)?|figure|image|photo|شكل(\s*هندسي)?)$/i.test(rawCap);

  const figEl = (
    <figure style={{ margin: 0, width: (isSide || asRowSide) ? '100%' : `${widthPct}%`, maxWidth: '100%', textAlign: 'center' }}>
      <img
        src={url}
        alt={rawCap || 'Figure'}
        style={{ width: (isSide || asRowSide) ? '100%' : 'auto', maxWidth: '100%', maxHeight: (isSide || asRowSide) ? '220px' : '300px', objectFit: 'contain', display: 'block', margin: '0 auto', borderRadius: '4px' }}
      />
      {!isRedundant && (
        <figcaption style={{ marginTop: '4px', fontSize: '9pt', color: '#475569', fontStyle: 'italic' }}>
          {renderWithMath(rawCap)}
        </figcaption>
      )}
    </figure>
  );

  if (asRowSide) {
    return (
      <div
        key={key}
        style={{
          width: `${widthPct}%`,
          maxWidth: '46%',
          flexShrink: 0,
          textAlign: 'center',
        }}
      >
        {figEl}
      </div>
    );
  }

  if (isSide) {
    return (
      <div
        key={key}
        style={{
          float: pos === 'side_left' ? 'left' : 'right',
          width: `${widthPct}%`,
          maxWidth: '100%',
          margin: pos === 'side_left' ? '2px 14px 8px 0' : '2px 0 8px 14px',
          textAlign: 'center',
          position: 'relative',
          zIndex: 2,
        }}
      >
        {figEl}
      </div>
    );
  }

  return (
    <div key={key} style={{ display: 'flex', justifyContent: justify, margin: '10px 0', width: '100%' }}>
      {figEl}
    </div>
  );
};

const renderNeSideRow = (sideFigs, mainContent, key, isInlineInBox = false) => {
  const leftFigs = sideFigs.filter(f => normalizeFigurePosition(f.position) === 'side_left');
  const rightFigs = sideFigs.filter(f => normalizeFigurePosition(f.position) !== 'side_left');
  return (
    <div
      key={key}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: isInlineInBox ? '12px' : '16px',
        margin: isInlineInBox ? '0' : '6px 0 10px 0',
        width: '100%',
      }}
    >
      {leftFigs.map((f, idx) => renderNeFigure(f, `${key}-sl-${idx}`, true))}
      <div style={{ flex: 1, minWidth: 0 }}>
        {mainContent}
      </div>
      {rightFigs.map((f, idx) => renderNeFigure(f, `${key}-sr-${idx}`, true))}
    </div>
  );
};

const renderNeRichText = (txt, figMap, wrapBlockSide = true) => {
  if (txt === null || txt === undefined) return null;
  const str = String(txt);
  if (!hasFigureToken(str)) {
    return renderWithMath(str);
  }
  if (!figMap || figMap.size === 0) {
    const cleanedOrphan = stripFigureTokens(str);
    return cleanedOrphan ? renderWithMath(cleanedOrphan) : null;
  }
  const part = partitionTextAndFiguresByPosition(str, figMap);
  const hasTop = part.topFigs.length > 0;
  const hasSide = part.sideRightFigs.length > 0 || part.sideLeftFigs.length > 0;
  const inner = (part.cleanedText ? splitTextByFigureTokens(part.cleanedText) : []).map((seg, i) => {
    if (seg.type === 'figure') {
      const resolved = resolveFigureItem(figMap, seg);
      return resolved ? renderNeFigure(resolved, `ne-fig-${i}-${seg.figId}`) : null;
    }
    return seg.value.trim() ? <span key={`ne-txt-${i}`}>{renderWithMath(seg.value)}</span> : null;
  });

  if (!hasTop && !hasSide) return inner;
  const sideFigs = [...part.sideLeftFigs, ...part.sideRightFigs];
  return (
    <div style={{ display: 'block' }}>
      {part.topFigs.map((f, idx) => renderNeFigure(f, `ne-top-fig-${idx}`))}
      {wrapBlockSide && hasSide
        ? renderNeSideRow(sideFigs, inner, 'ne-inline-side-row')
        : inner}
    </div>
  );
};

// High-precision Moroccan Emblem Coat of Arms SVG Icon
const MoroccanEmblemSVG = () => (
  <svg width="42" height="42" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="46" stroke="#0f172a" strokeWidth="2" fill="none" />
    <path d="M40 22 Q50 14 60 22 L57 26 Q50 19 43 26 Z" fill="#0f172a" />
    <circle cx="50" cy="15" r="2.5" fill="#0f172a" />
    <path d="M34 30 Q50 32 66 30 Q66 58 50 68 Q34 58 34 30 Z" stroke="#0f172a" strokeWidth="2" fill="#ffffff" />
    <path d="M50 36 L53 44 L61 44 L55 49 L57 57 L50 52 L43 57 L45 49 L39 44 L47 44 Z" stroke="#0f172a" strokeWidth="1.5" fill="#0f172a" fillOpacity="0.12" />
    <circle cx="50" cy="30" r="3" fill="#0f172a" />
    <path d="M50 25 L50 21 M44 26 L41 23 M56 26 L59 23" stroke="#0f172a" strokeWidth="1.5" />
    <path d="M30 74 Q50 80 70 74 Q60 84 50 82 Q40 84 30 74 Z" stroke="#0f172a" strokeWidth="1.5" fill="#0f172a" />
  </svg>
);

const isArabicStr = (s) => /[\u0600-\u06FF]/.test(String(s || ''));

const renderGridTable = (blk, key) => {
  const cells = Array.isArray(blk.grid_items) ? blk.grid_items : [];
  if (cells.length === 0) return null;
  const rowLen = cells.length >= 6 && cells.length % 2 === 0 ? cells.length / 2 : Math.max(2, Number(blk.cols) || 4);
  const rows = [];
  for (let i = 0; i < cells.length; i += rowLen) {
    rows.push(cells.slice(i, i + rowLen));
  }
  return (
    <div key={key} style={{ margin: '10px 0 14px', display: 'flex', justifyContent: 'center', overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: '10.2pt' }}>
        <tbody>
          {rows.map((r, rIdx) => (
            <tr key={rIdx}>
              {r.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  style={{
                    border: '1px solid #0f172a',
                    padding: '6px 14px',
                    textAlign: 'center',
                    minWidth: '52px',
                    fontWeight: cIdx === 0 || rIdx === 0 ? 700 : 400,
                    backgroundColor: cIdx === 0 || rIdx === 0 ? '#f8fafc' : '#ffffff',
                  }}
                >
                  {cell ? renderWithMath(String(cell)) : '\u00A0'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default function NationalExamTemplate({ examData, solutionMode = false }) {
  const { ministryLogo: authMinistryLogo } = useAuth();
  const activeMinistryLogo = authMinistryLogo || getGlobalPrimeSettings().ministryLogo || '';
  const [qrCodeUrls, setQrCodeUrls] = useState({});

  const {
    session,
    subject,
    branch,
    code,
    duration,
    coeff,
    subjectNumber,
    totalPages,
    instructions,
    components,
    notations,
  } = useMemo(() => extractNationalExamMeta(examData), [examData]);

  const exercises = useMemo(() => {
    const rawSections = examData?.sections || examData?.items || examData?.questions || [];
    if (!Array.isArray(rawSections)) return [];
    return rawSections
      .filter(sec => {
        const t = (sec.title || sec.name || '').toLowerCase().trim();
        return !t.includes('composante') && !t.includes('instruction') && !t.includes('notation');
      })
      .map((sec, idx) => parseNationalExamExercise(sec, idx));
  }, [examData]);

  // Generate compact QR codes for graded questions
  useEffect(() => {
    let active = true;
    const generateQRs = async () => {
      const urls = {};
      for (let eIdx = 0; eIdx < exercises.length; eIdx++) {
        const ex = exercises[eIdx];
        const blocks = ex.blocks || [];
        let qCounter = 0;
        for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
          const blk = blocks[bIdx];
          if (blk.kind !== 'question') continue;
          qCounter++;
          const key = `ex${eIdx}_b${bIdx}`;
          const payload = blk.qr_code_data || blk.qr_code_url || resolveDocumentQrPayload({
            docType: 'national',
            lesson: examData,
            code,
            exIdx: eIdx,
            qIdx: qCounter - 1,
            title: examData?.title || `${subject || 'Examen National'} ${session || ''}`.trim(),
            level: branch || examData?.level || ''
          });
          try {
            const url = payload ? await generateStyledQrDataUrl(payload, { compact: true, width: 96, margin: 1 }) : '';
            if (active) urls[key] = url;
          } catch {
            // ignore QR failure
          }
        }
      }
      if (active) setQrCodeUrls(urls);
    };
    generateQRs();
    return () => { active = false; };
  }, [exercises, code]);

  return (
    <div
      className="national-exam-wrapper"
      dir="ltr"
      style={{
        backgroundColor: '#f1f5f9',
        padding: '20px 10px',
        display: 'flex',
        justifyContent: 'center'
      }}
    >
      {/* Authentic Academic & Arabic Fonts */}
      <link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@600;700;800&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400&family=Tajawal:wght@400;500;700;800;900&display=swap" rel="stylesheet" />
      <link href="https://cdn.jsdelivr.net/gh/dreampulse/computer-modern-web-font@master/fonts.css" rel="stylesheet" />

      <div
        className="national-exam-container"
        style={{
          fontFamily: "'Computer Modern Serif', 'STIX Two Text', 'Times New Roman', Georgia, serif",
          backgroundColor: '#ffffff',
          color: '#0f172a',
          width: '100%',
          maxWidth: '820px',
          padding: '28px 34px',
          boxSizing: 'border-box',
          boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
          border: '1px solid #cbd5e1',
          borderRadius: '2px',
          fontSize: '11pt',
          lineHeight: 1.62
        }}
      >
        <style>{`
          .ne-box { border: 1.5px solid #0f172a; box-sizing: border-box; }
          .ne-cover-grid { display: grid; grid-template-columns: 112px minmax(0, 1fr) 220px; min-height: 136px; margin-bottom: 14px; }
          .ne-cover-page { border-right: 1.5px solid #0f172a; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px; min-width: 0; }
          .ne-cover-title-col { border-right: 1.5px solid #0f172a; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 10px 12px; min-width: 0; }
          .ne-cover-emblem-col { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px 10px; min-width: 0; overflow: hidden; }
          .ne-cover-h1 { font-size: 15.5pt; font-weight: 900; margin: 0 0 6px 0; font-family: 'Tajawal', sans-serif; color: #0f172a; line-height: 1.25; }
          .ne-cover-h2 { font-size: 11.5pt; font-weight: 700; margin: 0; font-family: 'Tajawal', sans-serif; color: #1e293b; line-height: 1.3; }
          .ne-cover-ministry { font-size: 7.5pt; font-weight: 700; line-height: 1.3; margin-top: 4px; font-family: 'Tajawal', sans-serif; }
          .ne-meta-code-td { width: 112px; font-weight: 800; font-size: 11pt; background-color: #f8fafc; }
          .ne-comp-name-td { width: 140px; font-weight: 700; text-align: left !important; padding-left: 12px !important; }
          .ne-comp-pts-td { width: 110px; font-weight: 700; }
          .ne-p2-header { display: flex; align-items: stretch; gap: 6px; min-height: 52px; margin-bottom: 14px; }
          .ne-p2-badge { width: 92px; border: 1.4px solid #000; border-radius: 7px; background: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: 'Tajawal', sans-serif; flex-shrink: 0; padding: 2px 4px; text-align: center; }
          .ne-p2-center { flex: 1; min-width: 0; border: 1.4px solid #000; border-radius: 7px; background: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-family: 'Tajawal', sans-serif; padding: 3px 10px; }
          .ne-table { border-collapse: collapse; width: 100%; font-size: 10.4pt; }
          .ne-table td, .ne-table th { border: 1.25px solid #0f172a; padding: 7px 10px; text-align: center; }
          .ne-q-box { border: 1px solid #334155; border-radius: 3px; margin-bottom: 7px; display: flex; box-sizing: border-box; min-height: 40px; }
          .ne-q-points { width: 68px; border-right: 1px solid #334155; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 9.5pt; background: #f8fafc; color: #0f172a; text-align: center; padding: 4px; flex-shrink: 0; }
          .ne-q-content { flex: 1; min-width: 0; padding: 7px 12px; font-size: 10.6pt; line-height: 1.64; display: flex; flex-direction: column; justify-content: center; overflow-wrap: anywhere; }
          .ne-q-content .katex-display, .ne-sol-box .katex-display { max-width: 100%; overflow-x: auto; overflow-y: hidden; }
          .ne-q-qr { width: 52px; border-left: 1px solid #334155; display: flex; align-items: center; justify-content: center; background: #fff; padding: 3px; flex-shrink: 0; }
          .ne-q-qr img { width: 42px; height: 42px; object-fit: contain; }
          .ne-sol-box { border-left: 3px solid #059669; background: #f0fdf4; padding: 8px 12px; margin: 4px 0 10px 0; font-size: 10.2pt; line-height: 1.58; color: #064e3b; border-radius: 0 4px 4px 0; overflow-wrap: anywhere; }
          .ne-ex-head { display: flex; align-items: baseline; justify-content: space-between; border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; margin: 16px 0 8px 0; gap: 8px; flex-wrap: wrap; }
          .ne-section-title { text-align: center; font-size: 12pt; font-weight: 700; margin: 0 0 10px 0; }
          .ne-section-title > span { border-bottom: 1.5px solid #0f172a; padding-bottom: 2px; display: inline-block; }

          @media screen and (max-width: 680px) {
            .national-exam-wrapper { padding: 6px 2px !important; background: #f1f5f9 !important; }
            .national-exam-container { padding: 12px 10px !important; font-size: 9.5pt !important; line-height: 1.54 !important; border-radius: 8px !important; }
            .ne-cover-grid { grid-template-columns: 58px minmax(0, 1fr) 108px; min-height: auto; margin-bottom: 10px; }
            .ne-cover-page { padding: 6px 3px; }
            .ne-cover-title-col { padding: 8px 5px; }
            .ne-cover-emblem-col { padding: 18px 4px 6px 4px; }
            .ne-cover-emblem-col svg:first-child { width: 24px; height: 24px; }
            .ne-cover-emblem-col img { max-height: 30px !important; max-width: 90px !important; }
            .ne-cover-h1 { font-size: 10.5pt; margin-bottom: 3px; }
            .ne-cover-h2 { font-size: 8.5pt; }
            .ne-cover-ministry { font-size: 5.8pt; line-height: 1.22; }
            .ne-meta-code-td { width: 88px; font-size: 9.2pt; }
            .ne-table { font-size: 8.8pt; }
            .ne-table td, .ne-table th { padding: 5px 6px; }
            .ne-comp-name-td { width: 30%; padding-left: 6px !important; }
            .ne-comp-pts-td { width: 68px; }
            .ne-p2-header { gap: 4px; min-height: 44px; margin-bottom: 10px; }
            .ne-p2-badge { width: 58px; font-size: 9.5px !important; }
            .ne-p2-center { padding: 3px 6px; }
            .ne-q-points { width: 44px; font-size: 8.2pt; padding: 3px 2px; }
            .ne-q-content { padding: 6px 8px; font-size: 9.6pt; line-height: 1.54; }
            .ne-q-qr { width: 36px; padding: 2px; }
            .ne-q-qr img { width: 28px; height: 28px; }
            .ne-sol-box { padding: 7px 9px; font-size: 9.3pt; }
          }

          @media print {
            .national-exam-wrapper { background: #fff !important; padding: 0 !important; }
            .national-exam-container { width: 100% !important; max-width: none !important; padding: 0 !important; box-shadow: none !important; border: none !important; }
            .ne-page-break { page-break-before: always; break-before: page; }
          }
        `}</style>

        {/* ════════════════════════════════════════════════════════════ */}
        {/* PAGE 1: OFFICIAL COVER & HEADER SHEET */}
        {/* ════════════════════════════════════════════════════════════ */}
        <div className="ne-box ne-cover-grid">
          {/* Left Column: Page 1 Badge */}
          <div className="ne-cover-page">
            <div style={{ fontSize: '10.5pt', fontWeight: 800, marginBottom: '6px', fontFamily: "'Tajawal', sans-serif" }} dir="rtl">الصفحة</div>
            <div style={{ fontSize: '20pt', fontWeight: 900, lineHeight: 1 }}>1</div>
            <div style={{ width: '34px', height: '1.5px', backgroundColor: '#0f172a', margin: '5px 0' }} />
            <div style={{ fontSize: '9pt', fontWeight: 700, color: '#334155', fontFamily: "'Tajawal', sans-serif" }} dir="rtl">الموضوع</div>
          </div>

          {/* Middle Column: Title & Session */}
          <div className="ne-cover-title-col" dir="rtl">
            <h1 className="ne-cover-h1">
              الامتحان الوطني الموحد للبكالوريا
            </h1>
            <h2 className="ne-cover-h2">
              - {session} -
            </h2>
          </div>

          {/* Right Column: Emblem & Ministry Text */}
          <div className="ne-cover-emblem-col">
            <svg width="36" height="36" viewBox="0 0 36 36" style={{ position: 'absolute', top: 0, left: 0 }}>
              <polygon points="0,0 36,0 0,36" fill="#0f172a" />
              <text x="6" y="15" fill="#ffffff" fontFamily="STIX Two Text, Tajawal, sans-serif" fontSize="11" fontWeight="800">{subjectNumber}</text>
            </svg>

            {activeMinistryLogo ? (
              <img
                src={activeMinistryLogo}
                alt="Logo du Ministère"
                style={{ maxHeight: '46px', maxWidth: '175px', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block', margin: '0 auto' }}
              />
            ) : (
              <MoroccanEmblemSVG />
            )}
            <div className="ne-cover-ministry" dir="rtl">
              المملكة المغربية<br />
              وزارة التربية الوطنية والتعليم الأولي والرياضة<br />
              <span style={{ fontSize: '0.9em', fontWeight: 500, color: '#334155' }}>المركز الوطني للتقويم والامتحانات والتوجيه</span>
            </div>
          </div>
        </div>

        {/* Metadata Grid Table (Page 1) */}
        <table className="ne-table" style={{ marginBottom: '20px' }}>
          <tbody>
            <tr>
              <td className="ne-meta-code-td">{code}</td>
              <td style={{ fontWeight: 900, fontSize: '13pt', fontFamily: "'Tajawal', sans-serif" }} dir="rtl">الموضوع</td>
            </tr>
            <tr>
              <td style={{ padding: '7px' }} dir="rtl">
                <div style={{ fontSize: '8pt', fontFamily: "'Tajawal', sans-serif", color: '#475569' }}>مدة الإنجاز</div>
                <div style={{ fontWeight: 800, fontSize: '11pt', fontFamily: "'Tajawal', sans-serif" }}>{duration}</div>
              </td>
              <td style={{ fontWeight: 800, fontSize: '11.5pt', textAlign: 'center', padding: '7px', fontFamily: "'Tajawal', sans-serif" }} dir={isArabicStr(subject) ? 'rtl' : 'ltr'}>
                <div style={{ fontSize: '8pt', fontWeight: 500, color: '#475569', marginBottom: '2px' }} dir="rtl">المادة</div>
                {subject}
              </td>
            </tr>
            <tr>
              <td style={{ padding: '7px' }} dir="rtl">
                <div style={{ fontSize: '8pt', fontFamily: "'Tajawal', sans-serif", color: '#475569' }}>المعامل</div>
                <div style={{ fontWeight: 800, fontSize: '11pt', fontFamily: "'Tajawal', sans-serif" }}>{coeff}</div>
              </td>
              <td style={{ fontWeight: 700, fontSize: '10.2pt', textAlign: 'center', padding: '7px', fontFamily: "'Tajawal', sans-serif" }} dir={isArabicStr(branch) ? 'rtl' : 'ltr'}>
                <div style={{ fontSize: '8pt', fontWeight: 500, color: '#475569', marginBottom: '2px' }} dir="rtl">الشعبة والمسلك</div>
                {branch}
              </td>
            </tr>
          </tbody>
        </table>

        {/* General Instructions Section */}
        <div style={{ marginBottom: '20px' }}>
          <h3 className="ne-section-title"><span>Instructions générales</span></h3>
          <ul style={{ margin: 0, paddingLeft: '24px', fontSize: '10.8pt', lineHeight: 1.58 }}>
            {instructions.map((inst, idx) => (
              <li key={idx} style={{ marginBottom: '4px' }} dir={isArabicStr(inst) ? 'rtl' : 'ltr'}>{renderWithMath(inst)}</li>
            ))}
          </ul>
        </div>

        {/* Composantes du Sujet Section */}
        <div style={{ marginBottom: '20px' }}>
          <h3 className="ne-section-title"><span>Composantes du sujet</span></h3>
          <p style={{ fontSize: '10.6pt', margin: '0 0 10px 0', lineHeight: 1.55 }}>
            L&apos;épreuve est composée des exercices et du problème suivants, indépendants entre eux, et répartis selon les domaines comme suit :
          </p>

          <table className="ne-table" style={{ fontSize: '10.4pt' }}>
            <tbody>
              {components.map((comp, idx) => (
                <tr key={idx}>
                  <td className="ne-comp-name-td" dir={isArabicStr(comp.name) ? 'rtl' : 'ltr'}>
                    {comp.name}
                  </td>
                  <td style={{ textAlign: 'left', paddingLeft: '12px' }} dir={isArabicStr(comp.topic) ? 'rtl' : 'ltr'}>
                    {comp.topic}
                  </td>
                  <td className="ne-comp-pts-td" dir={isArabicStr(comp.points) ? 'rtl' : 'ltr'}>
                    {comp.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Notations Section */}
        <div style={{ marginBottom: '20px' }}>
          <h3 className="ne-section-title"><span>Notations</span></h3>
          <ul style={{ margin: 0, paddingLeft: '24px', fontSize: '10.8pt', lineHeight: 1.58 }}>
            {notations.map((not, idx) => (
              <li key={idx} style={{ marginBottom: '4px' }} dir={isArabicStr(not) ? 'rtl' : 'ltr'}>
                {renderWithMath(not)}
              </li>
            ))}
          </ul>
        </div>

        {/* ════════════════════════════════════════════════════════════ */}
        {/* PAGES 2+: EXERCISES (Clean sequential flow) */}
        {/* ════════════════════════════════════════════════════════════ */}
        {exercises.length > 0 && (
          <div className="ne-page-break" style={{ borderTop: '2px dashed #cbd5e1', paddingTop: '18px', marginTop: '22px' }}>
            {/* Compact 3-Part Running Header repeated on Pages 2..N (matching official layout) */}
            <div className="ne-p2-header">
              <div className="ne-p2-badge">
                <div style={{ fontSize: '11.5px', fontWeight: 800, lineHeight: 1.1 }}>الصفحة</div>
                <div style={{ width: '68%', height: '1px', background: '#000', margin: '3px 0' }} />
                <div style={{ fontSize: '12px', fontWeight: 800, lineHeight: 1.1, direction: 'ltr' }}>2 / {totalPages || 4}</div>
              </div>
              <div className="ne-p2-center" dir="rtl">
                <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#000', lineHeight: 1.25 }}>
                  موضوع الامتحان الوطني الموحد للبكالوريا - {session} -
                </div>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#1e293b', lineHeight: 1.25 }}>
                  مادة : {subject} - {branch}
                </div>
              </div>
              <div className="ne-p2-badge" style={{ fontFamily: "'STIX Two Text', Georgia, serif", fontWeight: 800, fontSize: '12.5px' }}>
                {code}
              </div>
            </div>

            {exercises.map((ex, eIdx) => {
              const titleHasPoints = /point|pt|نقط/i.test(ex.title);
              const blocks = ex.blocks || [];
              const figMap = buildFigureMapFromList(ex.figures || []);

              return (
                <div key={eIdx} style={{ marginBottom: '18px' }}>
                  <div className="ne-ex-head" dir={isArabicStr(ex.title) ? 'rtl' : 'ltr'}>
                    <h3 style={{ fontSize: '12.2pt', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                      {ex.title}
                    </h3>
                    {(ex.points && !titleHasPoints) && (
                      <span style={{ fontSize: '10.5pt', fontWeight: 700, color: '#005086', whiteSpace: 'nowrap', marginLeft: '12px' }}>
                        ({ex.points})
                      </span>
                    )}
                  </div>

                  {(() => {
                    const renderedNodes = [];
                    const renderTextDiv = (textVal, nodeKey) => (
                      <div
                        key={nodeKey}
                        style={{ fontSize: '10.8pt', lineHeight: 1.62, margin: '5px 0 8px 0', color: '#111827', textAlign: 'justify' }}
                        dir={isArabicStr(textVal) ? 'rtl' : 'ltr'}
                      >
                        {renderNeRichText(textVal, figMap, false)}
                      </div>
                    );
                    const renderQuestionBox = (qBlk, qIdx, extraSideFigs = []) => {
                      const qPart = (figMap.size > 0 && hasFigureToken(qBlk.text))
                        ? partitionTextAndFiguresByPosition(qBlk.text, figMap)
                        : null;
                      const qTopFigs = qPart ? qPart.topFigs : [];
                      const qSideFigs = [
                        ...(extraSideFigs || []),
                        ...(qPart ? [...qPart.sideLeftFigs, ...qPart.sideRightFigs] : []),
                      ];
                      const qDisplayText = qPart ? qPart.cleanedText : qBlk.text;
                      const qrUrl = qrCodeUrls[`ex${eIdx}_b${qIdx}`] || '';
                      const qTextNode = (
                        <div>
                          {qBlk.number && <strong style={{ marginRight: '6px' }}>{qBlk.number}</strong>}
                          {renderNeRichText(qDisplayText, figMap, false)}
                        </div>
                      );
                      return (
                        <React.Fragment key={`q-${qIdx}`}>
                          <div className="ne-q-box">
                            <div className="ne-q-points">
                              {qBlk.points || '—'}
                            </div>
                            <div className="ne-q-content" dir={isArabicStr(qDisplayText) ? 'rtl' : 'ltr'}>
                              {qTopFigs.map((f, i) => renderNeFigure(f, `q-top-${eIdx}-${qIdx}-${i}`))}
                              {qSideFigs.length > 0
                                ? renderNeSideRow(qSideFigs, qTextNode, `q-in-side-${eIdx}-${qIdx}`, true)
                                : qTextNode}
                            </div>
                            <div className="ne-q-qr">
                              {qrUrl && <img src={qrUrl} alt="QR" />}
                            </div>
                          </div>
                          {solutionMode && qBlk.solution && (
                            <div className="ne-sol-box" dir={isArabicStr(qBlk.solution) ? 'rtl' : 'ltr'}>
                              <strong>Corrigé : </strong>
                              {renderNeRichText(qBlk.solution, figMap)}
                            </div>
                          )}
                        </React.Fragment>
                      );
                    };

                    for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                      const blk = blocks[bIdx];
                      if (blk.kind === 'table') {
                        renderedNodes.push(renderGridTable(blk, `tbl-${bIdx}`));
                        continue;
                      }

                      if (blk.kind === 'image') {
                        // Pair side-positioned standalone image strictly with consecutive intro text OR embedded inside that single question box.
                        if (isSideFigurePosition(blk.position) && bIdx + 1 < blocks.length) {
                          const nextBlk = blocks[bIdx + 1];
                          if (nextBlk.kind === 'text') {
                            const textNodes = [renderTextDiv(nextBlk.text, `txt-${bIdx + 1}`)];
                            let endIdx = bIdx + 1;
                            while (
                              endIdx + 1 < blocks.length &&
                              blocks[endIdx + 1].kind === 'text' &&
                              !hasFigureToken(blocks[endIdx + 1].text)
                            ) {
                              endIdx += 1;
                              textNodes.push(renderTextDiv(blocks[endIdx].text, `txt-${endIdx}`));
                            }
                            renderedNodes.push(renderNeSideRow([blk], textNodes, `side-img-${eIdx}-${bIdx}`));
                            bIdx = endIdx;
                            continue;
                          }
                          if (nextBlk.kind === 'question') {
                            renderedNodes.push(renderQuestionBox(nextBlk, bIdx + 1, [blk]));
                            bIdx += 1;
                            continue;
                          }
                        }
                        renderedNodes.push(renderNeFigure(blk, `blk-img-${eIdx}-${bIdx}`));
                        continue;
                      }

                      if (blk.kind === 'text') {
                        const part = (figMap.size > 0 && hasFigureToken(blk.text))
                          ? partitionTextAndFiguresByPosition(blk.text, figMap)
                          : null;
                        const blkSide = part ? [...part.sideRightFigs, ...part.sideLeftFigs] : [];
                        if (blkSide.length > 0) {
                          const textNodes = [renderTextDiv(part.cleanedText, `txt-${bIdx}`)];
                          let endIdx = bIdx;
                          while (
                            endIdx + 1 < blocks.length &&
                            blocks[endIdx + 1].kind === 'text' &&
                            !hasFigureToken(blocks[endIdx + 1].text)
                          ) {
                            endIdx += 1;
                            textNodes.push(renderTextDiv(blocks[endIdx].text, `txt-${endIdx}`));
                          }
                          renderedNodes.push(
                            <React.Fragment key={`txt-side-${eIdx}-${bIdx}`}>
                              {part.topFigs.map((f, i) => renderNeFigure(f, `blk-top-${eIdx}-${bIdx}-${i}`))}
                              {renderNeSideRow(blkSide, textNodes, `blk-siderow-${eIdx}-${bIdx}`)}
                            </React.Fragment>
                          );
                          bIdx = endIdx;
                          continue;
                        }
                        renderedNodes.push(
                          <React.Fragment key={`txt-${bIdx}`}>
                            {part && part.topFigs.map((f, i) => renderNeFigure(f, `blk-top-${eIdx}-${bIdx}-${i}`))}
                            {renderTextDiv(part ? part.cleanedText : blk.text, `txt-inner-${bIdx}`)}
                          </React.Fragment>
                        );
                        continue;
                      }

                      renderedNodes.push(renderQuestionBox(blk, bIdx));
                    }

                    return renderedNodes;
                  })()}

                  {solutionMode && ex.solution && (
                    <div className="ne-sol-box" dir={isArabicStr(ex.solution) ? 'rtl' : 'ltr'}>
                      <strong style={{ display: 'block', marginBottom: '3px' }}>📖 Éléments de réponse / Corrigé détaillé :</strong>
                      {renderNeRichText(ex.solution, figMap)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
