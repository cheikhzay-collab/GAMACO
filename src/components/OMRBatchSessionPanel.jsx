// src/components/OMRBatchSessionPanel.jsx
// Live Batch Class Grading Session Panel:
//  - Aggregates all scanned copies in the current session (works great with Auto-Next!)
//  - Displays Class KPIs (Average /20, Highest, Lowest, Pass Rate >= 10/20)
//  - Per-Question Item Analysis (identifies concepts students missed most)
//  - 1-Click UTF-8 CSV/Excel Export & Printable Class Summary PDF

import { useMemo, useState } from 'react';
import {
  Users,
  Download,
  Printer,
  Trash2,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Award,
} from 'lucide-react';
import { openHtmlPrintWindow } from '../utils/levelHelpers';

const escHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export default function OMRBatchSessionPanel({
  sessionRecords = [],
  onRemoveRecord,
  onClearSession,
  isMobile = false,
}) {
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState('students'); // 'students' | 'items'

  const summary = useMemo(() => {
    const count = sessionRecords.length;
    if (count === 0) return null;

    const notes20 = sessionRecords.map((r) => r.note20);
    const avg20 = notes20.reduce((a, b) => a + b, 0) / count;
    const max20 = Math.max(...notes20);
    const min20 = Math.min(...notes20);
    const passCount = notes20.filter((n) => n >= 10).length;
    const passRate = Math.round((passCount / count) * 100);

    // Item analysis across questions
    const qMap = new Map();
    sessionRecords.forEach((rec) => {
      (rec.rows || []).forEach((row) => {
        const cur = qMap.get(row.q) || { q: row.q, topic: row.topic || 'Général', correct: 0, wrong: 0, empty: 0, total: 0 };
        cur.total += 1;
        if (row.result === 'correct') cur.correct += 1;
        else if (row.result === 'wrong') cur.wrong += 1;
        else cur.empty += 1;
        qMap.set(row.q, cur);
      });
    });

    const items = Array.from(qMap.values())
      .sort((a, b) => a.q - b.q)
      .map((it) => ({
        ...it,
        successPct: it.total > 0 ? Math.round((it.correct / it.total) * 100) : 0,
      }));

    return { count, avg20, max20, min20, passRate, items };
  }, [sessionRecords]);

  if (!summary) return null;

  const handleExportCSV = () => {
    const headers = ['N°', 'Élève', 'Code Massar', 'Classe', 'Examen', 'Note /20', 'Score Brut', 'Correctes', 'Fausses', 'Vides', 'Date'];
    const lines = [
      headers.join(';'),
      ...sessionRecords.map((r, i) =>
        [
          i + 1,
          `"${String(r.studentName || 'Élève anonyme').replace(/"/g, '""')}"`,
          `"${String(r.massarCode || '—').replace(/"/g, '""')}"`,
          `"${String(r.className || '—').replace(/"/g, '""')}"`,
          `"${String(r.examName || '').replace(/"/g, '""')}"`,
          r.note20.toFixed(2).replace('.', ','),
          `${r.pts.toFixed(2)}/${r.max}`,
          r.correctCount,
          r.wrongCount,
          r.emptyCount,
          new Date(r.timestamp).toLocaleString('fr-FR'),
        ].join(';')
      ),
    ];
    const csv = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Resultats_OMR_Classe_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintClassPDF = () => {
    const examTitle = sessionRecords[0]?.examName || 'Évaluation QCM OMR';
    const classTitle = sessionRecords.find((r) => r.className)?.className || 'Session Classe';
    const rowsHtml = sessionRecords
      .map(
        (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td><strong>${escHtml(r.studentName || 'Élève anonyme')}</strong></td>
        <td>${escHtml(r.massarCode || '—')}</td>
        <td>${escHtml(r.className || '—')}</td>
        <td style="text-align:center;font-weight:700;color:${r.note20 >= 10 ? '#0f766e' : '#be123c'};">${r.note20.toFixed(2)} / 20</td>
        <td style="text-align:center;">${r.correctCount} ✓ / ${r.wrongCount} ✗ / ${r.emptyCount} —</td>
      </tr>`
      )
      .join('');

    const itemsHtml = summary.items
      .map(
        (it) => `
      <tr>
        <td style="text-align:center;font-weight:700;">Q${it.q}</td>
        <td>${escHtml(it.topic)}</td>
        <td style="text-align:center;font-weight:700;color:${it.successPct >= 60 ? '#0f766e' : it.successPct >= 40 ? '#b45309' : '#be123c'};">${it.successPct}%</td>
        <td style="text-align:center;">${it.correct} / ${it.total}</td>
      </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Bilan_OMR_${escHtml(classTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: 'Inter', system-ui, sans-serif; color: #0f172a; font-size: 9pt; margin: 0; }
    .hdr { background: linear-gradient(135deg,#0f172a,#312e81); color: #fff; padding: 14px 18px; border-radius: 9px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
    .kpis { display: grid; grid-template-columns: repeat(4,1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
    .kpi-l { font-size: 7.5pt; color: #64748b; font-weight: 600; }
    .kpi-v { font-size: 13pt; font-weight: 700; color: #0f172a; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 8.3pt; }
    th { background: #1e293b; color: #fff; padding: 6px 8px; text-align: left; }
    td { padding: 5.5px 8px; border-bottom: 1px solid #e2e8f0; }
    h3 { font-size: 10pt; margin: 10px 0 6px; color: #1e293b; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div style="font-size:12pt;font-weight:700;">Bilan Collectif OMR — ${escHtml(examTitle)}</div>
      <div style="font-size:8.2pt;opacity:0.85;">${escHtml(classTitle)} · Édité le ${new Date().toLocaleDateString('fr-FR')}</div>
    </div>
    <div style="font-size:9pt;font-weight:700;">${summary.count} copies</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-l">Moyenne de classe</div><div class="kpi-v">${summary.avg20.toFixed(2)} / 20</div></div>
    <div class="kpi"><div class="kpi-l">Taux de réussite (≥10)</div><div class="kpi-v">${summary.passRate}%</div></div>
    <div class="kpi"><div class="kpi-l">Meilleure note</div><div class="kpi-v">${summary.max20.toFixed(2)}</div></div>
    <div class="kpi"><div class="kpi-l">Note minimale</div><div class="kpi-v">${summary.min20.toFixed(2)}</div></div>
  </div>
  <h3>Relevé des notes</h3>
  <table>
    <thead><tr><th style="width:6%;text-align:center;">#</th><th>Élève</th><th>Massar</th><th>Classe</th><th style="text-align:center;">Note /20</th><th style="text-align:center;">Détail</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <h3>Analyse par question (Taux de réussite)</h3>
  <table>
    <thead><tr><th style="width:12%;text-align:center;">Question</th><th>Thème</th><th style="text-align:center;">Réussite</th><th style="text-align:center;">Correctes</th></tr></thead>
    <tbody>${itemsHtml}</tbody>
  </table>
</body>
</html>`;
    openHtmlPrintWindow(html, { title: `Bilan_OMR_${classTitle}` });
  };

  return (
    <section
      style={{
        marginTop: '1.25rem',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '18px',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Header Bar */}
      <div
        onClick={() => setExpanded((e) => !e)}
        style={{
          padding: isMobile ? '0.85rem 1rem' : '0.95rem 1.25rem',
          background: 'var(--bg-surface, var(--bg-glass))',
          borderBottom: expanded ? '1px solid var(--border)' : 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.6rem',
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              background: 'rgba(15, 118, 110, 0.12)',
              color: '#0f766e',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Users size={17} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-main)' }}>
                Session de correction de classe
              </span>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '1px 8px',
                  borderRadius: '999px',
                  background: 'rgba(15, 118, 110, 0.12)',
                  color: '#0f766e',
                }}
              >
                {summary.count} copie{summary.count > 1 ? 's' : ''} · Moy. {summary.avg20.toFixed(2)}/20
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', width: isMobile ? '100%' : 'auto', justifyContent: isMobile ? 'space-between' : 'flex-end' }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flex: isMobile ? 1 : 'none' }}>
            <button
              type="button"
              onClick={handleExportCSV}
              style={{
                flex: isMobile ? 1 : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.32rem',
                minHeight: isMobile ? 36 : 30,
                padding: '0.38rem 0.72rem',
                borderRadius: '8px',
                border: '1px solid rgba(15, 118, 110, 0.3)',
                background: 'rgba(15, 118, 110, 0.08)',
                color: '#0f766e',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Download size={13} />
              <span>{isMobile ? 'Excel' : 'CSV / Excel'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintClassPDF}
              style={{
                flex: isMobile ? 1 : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.32rem',
                minHeight: isMobile ? 36 : 30,
                padding: '0.38rem 0.72rem',
                borderRadius: '8px',
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Printer size={13} />
              <span>PDF Classe</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            style={{
              width: isMobile ? 36 : 30,
              height: isMobile ? 36 : 30,
              borderRadius: '8px',
              border: '1px solid var(--border)',
              background: 'var(--bg-card)',
              color: 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div style={{ padding: isMobile ? '0.85rem' : '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {/* 4 Mini KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: '0.55rem' }}>
            {[
              { label: 'Moyenne', val: `${summary.avg20.toFixed(2)} / 20`, color: '#4f46e5' },
              { label: 'Réussite (≥10)', val: `${summary.passRate}%`, color: '#0f766e' },
              { label: 'Max', val: `${summary.max20.toFixed(2)}`, color: '#059669' },
              { label: 'Min', val: `${summary.min20.toFixed(2)}`, color: '#be123c' },
            ].map((k) => (
              <div
                key={k.label}
                style={{
                  padding: '0.6rem 0.78rem',
                  borderRadius: '11px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)' }}>{k.label}</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: k.color, fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          {/* Sub-tabs: Students vs Item Analysis */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'inline-flex', padding: '3px', borderRadius: '10px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.36rem 0.75rem',
                  borderRadius: '7px',
                  border: 'none',
                  background: activeTab === 'students' ? 'var(--violet)' : 'transparent',
                  color: activeTab === 'students' ? '#fff' : 'var(--text-muted)',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Award size={13} />
                <span>Relevé ({summary.count})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('items')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.36rem 0.75rem',
                  borderRadius: '7px',
                  border: 'none',
                  background: activeTab === 'items' ? 'var(--violet)' : 'transparent',
                  color: activeTab === 'items' ? '#fff' : 'var(--text-muted)',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <BarChart3 size={13} />
                <span>Analyse par question</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClearSession}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--danger)',
                fontSize: '0.74rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Vider la session
            </button>
          </div>

          {activeTab === 'students' ? (
            isMobile ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {sessionRecords.map((rec, idx) => (
                  <div
                    key={rec.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.6rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '11px',
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-subtle)' }}>#{idx + 1}</span>
                        <span style={{ fontWeight: 750, fontSize: '0.84rem', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {rec.studentName || 'Élève anonyme'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginTop: 2, fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {rec.massarCode && <span>{rec.massarCode}</span>}
                        {rec.className && <span>· {rec.className}</span>}
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          · <strong style={{ color: '#059669' }}>{rec.correctCount}✓</strong> / <strong style={{ color: '#be123c' }}>{rec.wrongCount}✗</strong> / {rec.emptyCount}—
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                      <span
                        style={{
                          padding: '0.24rem 0.55rem',
                          borderRadius: 99,
                          fontWeight: 850,
                          fontSize: '0.78rem',
                          fontVariantNumeric: 'tabular-nums',
                          background: rec.note20 >= 10 ? 'rgba(5, 150, 105, 0.14)' : 'rgba(190, 18, 60, 0.14)',
                          color: rec.note20 >= 10 ? '#059669' : '#be123c',
                        }}
                      >
                        {rec.note20.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveRecord?.(rec.id)}
                        title="Retirer de la session"
                        style={{
                          border: 'none',
                          background: 'rgba(239,68,68,0.1)',
                          color: 'var(--danger)',
                          borderRadius: '8px',
                          width: 32,
                          height: 32,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', minWidth: '520px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)', textAlign: 'left', fontSize: '0.71rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '0.5rem' }}>#</th>
                    <th style={{ padding: '0.5rem' }}>Élève</th>
                    <th style={{ padding: '0.5rem' }}>Classe</th>
                    <th style={{ padding: '0.5rem', textAlign: 'center' }}>Note /20</th>
                    <th style={{ padding: '0.5rem', textAlign: 'center' }}>✓ / ✗ / —</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionRecords.map((rec, idx) => (
                    <tr key={rec.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.55rem 0.5rem', color: 'var(--text-muted)', fontWeight: 600 }}>{idx + 1}</td>
                      <td style={{ padding: '0.55rem 0.5rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{rec.studentName || 'Élève anonyme'}</div>
                        {rec.massarCode && <div style={{ fontSize: '0.69rem', color: 'var(--text-subtle)' }}>{rec.massarCode}</div>}
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem', color: 'var(--text-muted)' }}>{rec.className || '—'}</td>
                      <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: rec.note20 >= 10 ? '#059669' : '#be123c' }}>
                        {rec.note20.toFixed(2)}
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center', fontSize: '0.75rem', fontVariantNumeric: 'tabular-nums' }}>
                        <span style={{ color: '#059669', fontWeight: 600 }}>{rec.correctCount}</span>
                        {' / '}
                        <span style={{ color: '#be123c', fontWeight: 600 }}>{rec.wrongCount}</span>
                        {' / '}
                        <span style={{ color: 'var(--text-muted)' }}>{rec.emptyCount}</span>
                      </td>
                      <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => onRemoveRecord?.(rec.id)}
                          title="Retirer de la session"
                          style={{
                            border: 'none',
                            background: 'rgba(239,68,68,0.08)',
                            color: 'var(--danger)',
                            borderRadius: '7px',
                            width: 28,
                            height: 28,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '0.5rem' }}>
              {summary.items.map((it) => {
                const barColor = it.successPct >= 65 ? '#059669' : it.successPct >= 40 ? '#d97706' : '#be123c';
                return (
                  <div
                    key={it.q}
                    style={{
                      padding: '0.55rem 0.72rem',
                      borderRadius: '10px',
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.76rem' }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                        Q{it.q} <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>· {it.topic}</span>
                      </span>
                      <span style={{ fontWeight: 700, color: barColor, fontVariantNumeric: 'tabular-nums' }}>
                        {it.successPct}% ({it.correct}/{it.total})
                      </span>
                    </div>
                    <div style={{ height: 6, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
                      <div style={{ width: `${it.successPct}%`, height: '100%', background: barColor, borderRadius: 99 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
