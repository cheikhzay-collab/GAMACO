// src/components/MassarRemarksStudioModal.jsx
// استوديو توليد وتخصيص الملاحظات التربوية لمنظومة مسار (Massar Pedagogical Remarks Studio)

import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Sparkles, RefreshCw, Copy, Check, Save, FileSpreadsheet,
  TrendingUp, TrendingDown, Minus, Loader2, MessageSquareText
} from 'lucide-react';
import {
  REMARK_TONES,
  getTierMeta,
  analyzeStudentGradeProfile,
  generateStudentRemark,
  generateClassRemarks,
  generateAiPersonalizedRemarks,
} from '../utils/massarRemarksGenerator';

export default function MassarRemarksStudioModal({
  isOpen,
  onClose,
  students = [],
  classObj = null,
  controls = [],
  grades = {},
  onSaveRemarks,
  onSaveAndExportMassar,
  isMobile = false,
}) {
  const defaultLang = 'ar';
  const [language, setLanguage] = useState(defaultLang);
  const [tone, setTone] = useState('encouraging');
  const [useTrajectory, setUseTrajectory] = useState(true);
  const [seedOffset, setSeedOffset] = useState(0);
  const [filterBand, setFilterBand] = useState('all'); // all | below | near | top
  const [draftRemarks, setDraftRemarks] = useState({});
  const [variantCounters, setVariantCounters] = useState({});
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');

  const sortedStudents = useMemo(() => {
    return [...(students || [])].sort((a, b) => {
      const na = Number(a?.studentNumber ?? a?.numero ?? 9999);
      const nb = Number(b?.studentNumber ?? b?.numero ?? 9999);
      if (na !== nb) return na - nb;
      return String(a?.name || '').localeCompare(String(b?.name || ''), 'fr');
    });
  }, [students]);

  const profilesMap = useMemo(() => {
    const map = {};
    sortedStudents.forEach((st) => {
      const key = st?.id || st?.massarCode || '';
      if (!key) return;
      map[key] = analyzeStudentGradeProfile(st, grades || classObj?.grades || {}, controls);
    });
    return map;
  }, [sortedStudents, grades, classObj?.grades, controls]);

  const filteredStudents = useMemo(() => {
    return sortedStudents.filter((st) => {
      const p = profilesMap[st?.id || st?.massarCode || ''];
      if (filterBand === 'all') return true;
      if (filterBand === 'below') return p?.avg !== null && p.avg < 10;
      if (filterBand === 'near') return p?.avg !== null && p.avg >= 8.5 && p.avg < 10;
      if (filterBand === 'top') return p?.avg !== null && p.avg >= 14;
      return true;
    });
  }, [sortedStudents, profilesMap, filterBand]);

  // Hydrate saved remarks or auto-generate smart non-repeating remarks when opened
  useEffect(() => {
    if (!isOpen) return;
    const saved = classObj?.remarks && typeof classObj.remarks === 'object' ? classObj.remarks : {};
    const { remarksMap: generated } = generateClassRemarks(sortedStudents, {
      grades: grades || classObj?.grades || {},
      controls,
      language,
      tone,
      useTrajectory,
      seedOffset: 0,
    });
    const merged = {};
    sortedStudents.forEach((st) => {
      const key = st?.id || st?.massarCode || '';
      if (!key) return;
      merged[key] = saved[key] !== undefined && saved[key] !== '' ? saved[key] : (generated[key] || '');
    });
    setDraftRemarks(merged);
    setNotice('');
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const showTempNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 3800);
  };

  const handleRegenerateAll = (nextLang = language, nextTone = tone, nextTraj = useTrajectory, bumpSeed = true) => {
    const nextSeed = bumpSeed ? seedOffset + 1 : seedOffset;
    if (bumpSeed) setSeedOffset(nextSeed);
    const { remarksMap } = generateClassRemarks(sortedStudents, {
      grades: grades || classObj?.grades || {},
      controls,
      language: nextLang,
      tone: nextTone,
      useTrajectory: nextTraj,
      seedOffset: nextSeed,
    });
    setDraftRemarks(remarksMap);
    showTempNotice('تم توليد ملاحظات تربوية متنوّعة بلا تكرار لجميع تلاميذ القسم!');
  };

  const handleCycleSingle = (studentKey) => {
    const profile = profilesMap[studentKey];
    if (!profile || !profile.tierId) return;
    const nextIdx = (variantCounters[studentKey] ?? seedOffset) + 1;
    setVariantCounters((prev) => ({ ...prev, [studentKey]: nextIdx }));
    const nextText = generateStudentRemark(profile, {
      language,
      tone,
      useTrajectory,
      variantIndex: nextIdx,
    });
    setDraftRemarks((prev) => ({ ...prev, [studentKey]: nextText }));
  };

  const handleAiPersonalizeAll = async () => {
    const targetList = filterBand === 'all' ? sortedStudents : filteredStudents;
    if (targetList.length === 0) {
      showTempNotice('لا يوجد تلاميذ في هذه الفئة للتخصيص.');
      return;
    }
    setAiBusy(true);
    try {
      const aiMap = await generateAiPersonalizedRemarks(targetList, profilesMap, {
        language,
        tone,
        useTrajectory,
        className: classObj?.name || '',
        subject: classObj?.subject || 'الرياضيات',
      });
      const count = Object.keys(aiMap || {}).length;
      if (count > 0) {
        setDraftRemarks((prev) => ({ ...prev, ...aiMap }));
        const toneLabel = REMARK_TONES.find((t) => t.id === tone)?.labelAr || '';
        const trajLabel = useTrajectory ? 'مع تطوّر النقط' : 'بدون تطوّر النقط';
        showTempNotice(`✨ تم تخصيص ${count} ملاحظة بالـ IA (${language === 'fr' ? 'BIOF' : 'العربية'} · ${toneLabel} · ${trajLabel})!`);
      } else {
        showTempNotice('لم تُعثر نقط كافية للتخصيص بالذكاء الاصطناعي.');
      }
    } catch (err) {
      showTempNotice(`⚠️ ${err?.message || 'تعذر الاتصال بالذكاء الاصطناعي — يمكنك استخدام المولّد الذكي الفوري.'}`);
    } finally {
      setAiBusy(false);
    }
  };

  const handleCopyMassarColumn = async () => {
    const lines = sortedStudents.map((st) => {
      const key = st?.id || st?.massarCode || '';
      return String(draftRemarks[key] || '').replace(/[\r\n]+/g, ' ').trim();
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      showTempNotice('تم نسخ عمود الملاحظات بالترتيب الدقيق! ضع المؤشر في أول خانة بملف مسار واضغط Ctrl+V.');
      setTimeout(() => setCopied(false), 2600);
    } catch {
      showTempNotice('تعذر النسخ التلقائي — يرجى السماح بصلاحية الحافظة.');
    }
  };

  const handleSave = async (exportAfter = false) => {
    setSaving(true);
    try {
      if (exportAfter && onSaveAndExportMassar) {
        await onSaveAndExportMassar(draftRemarks);
      } else if (onSaveRemarks) {
        await onSaveRemarks(draftRemarks);
      }
      showTempNotice(exportAfter ? 'تم حفظ الملاحظات وتصدير ملف Excel مسار بنجاح!' : 'تم حفظ ملاحظات القسم بنجاح في قاعدة البيانات.');
      if (exportAfter) {
        setTimeout(() => onClose?.(), 600);
      }
    } catch (err) {
      showTempNotice(`⚠️ ${err?.message || 'تعذر حفظ الملاحظات.'}`);
    } finally {
      setSaving(false);
    }
  };

  const stats = useMemo(() => {
    let graded = 0;
    let below = 0;
    let near = 0;
    let top = 0;
    Object.values(profilesMap).forEach((p) => {
      if (p?.avg !== null && p?.avg !== undefined) {
        graded += 1;
        if (p.avg < 10) below += 1;
        if (p.avg >= 8.5 && p.avg < 10) near += 1;
        if (p.avg >= 14) top += 1;
      }
    });
    return { graded, below, near, top };
  }, [profilesMap]);

  if (!isOpen) return null;

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isMobile ? '0.4rem' : '1.2rem',
        fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '980px',
          maxHeight: isMobile ? '96dvh' : '91vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '16px' : '22px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 70px -15px rgba(15, 23, 42, 0.5)',
        }}
      >
        {/* Header */}
        <header
          style={{
            padding: isMobile ? '0.85rem 1rem' : '1rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            background: 'linear-gradient(135deg, rgba(99,102,241,0.12), rgba(16,185,129,0.08))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #4f46e5, #10b981)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MessageSquareText size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: isMobile ? '0.98rem' : '1.12rem', fontWeight: 900, color: 'var(--text-main)' }}>
                مولّد الملاحظات التربوية لمنظومة مسار — {classObj?.name}
              </h3>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                9 شرائح تربوية دقيقة · تنويع ذكي بلا تكرار · نسخ مباشر للّصق في ملف مسار الرسمي
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            style={{
              width: 34,
              height: 34,
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--bg-glass)',
              color: 'var(--text-main)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={17} />
          </button>
        </header>

        {/* Controls & Generator Toolbar */}
        <div
          style={{
            padding: isMobile ? '0.75rem 0.9rem' : '0.85rem 1.35rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-glass)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            {/* Language + Tone */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', padding: '3px', borderRadius: '9px', background: 'var(--surface-2)', border: '1px solid var(--border)', gap: '2px' }}>
                {[
                  { id: 'ar', label: 'العربية (مسار)' },
                  { id: 'fr', label: 'Français (BIOF)' },
                ].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setLanguage(l.id);
                      handleRegenerateAll(l.id, tone, useTrajectory, false);
                    }}
                    style={{
                      border: 'none',
                      borderRadius: '7px',
                      padding: '0.28rem 0.68rem',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      background: language === l.id ? 'var(--violet)' : 'transparent',
                      color: language === l.id ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <select
                className="input-control"
                value={tone}
                onChange={(e) => {
                  const nextTone = e.target.value;
                  setTone(nextTone);
                  handleRegenerateAll(language, nextTone, useTrajectory, false);
                }}
                style={{ padding: '0.35rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem', fontWeight: 750 }}
              >
                {REMARK_TONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    النبرة: {t.labelAr}
                  </option>
                ))}
              </select>

              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.74rem',
                  fontWeight: 750,
                  color: 'var(--text-main)',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useTrajectory}
                  onChange={(e) => {
                    const nextVal = e.target.checked;
                    setUseTrajectory(nextVal);
                    handleRegenerateAll(language, tone, nextVal, false);
                  }}
                  style={{ accentColor: 'var(--violet)' }}
                />
                <span>مراعاة تطوّر النقط (↗/↘)</span>
              </label>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleRegenerateAll(language, tone, useTrajectory, true)}
                className="btn-outline"
                style={{
                  padding: '0.38rem 0.78rem',
                  borderRadius: '9px',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  color: 'var(--violet)',
                  borderColor: 'rgba(99,102,241,0.4)',
                }}
              >
                <RefreshCw size={13} />
                <span>تبديل وتنويع للجميع</span>
              </button>

              <button
                type="button"
                disabled={aiBusy}
                onClick={handleAiPersonalizeAll}
                title="يولّد ملاحظات مخصصة بالذكاء الاصطناعي وفق اللغة والنبرة وخيار تطور النقط والفئة المعروضة"
                style={{
                  border: 'none',
                  background: 'linear-gradient(135deg, #6366f1, #0ea5e9)',
                  color: '#fff',
                  padding: '0.4rem 0.85rem',
                  borderRadius: '9px',
                  fontSize: '0.76rem',
                  fontWeight: 850,
                  cursor: aiBusy ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                }}
              >
                {aiBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                <span>
                  {aiBusy
                    ? 'جاري التخصيص بالذكاء...'
                    : filterBand !== 'all'
                      ? `تخصيص إبداعي بالـ IA (${filteredStudents.length})`
                      : 'تخصيص إبداعي بالـ IA'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyMassarColumn}
                className="btn-outline"
                style={{
                  padding: '0.38rem 0.8rem',
                  borderRadius: '9px',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  color: copied ? '#059669' : '#0284c7',
                  borderColor: copied ? 'rgba(16,185,129,0.5)' : 'rgba(14,165,233,0.4)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                }}
                title="ينسخ عمود الملاحظات بالترتيب الدقيق للّصق المباشر في Excel مسار عبر Ctrl+V"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'تم النسخ لـ Ctrl+V ✓' : 'نسخ عمود مسار'}</span>
              </button>
            </div>
          </div>

          {/* Filter Pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: `الكل (${sortedStudents.length})` },
                { id: 'top', label: `المتفوقون ≥ 14 (${stats.top})` },
                { id: 'near', label: `قريب من المعدل 8.5–10 (${stats.near})` },
                { id: 'below', label: `دون المعدل < 10 (${stats.below})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterBand(f.id)}
                  style={{
                    border: filterBand === f.id ? '1px solid var(--violet)' : '1px solid var(--border)',
                    background: filterBand === f.id ? 'var(--violet-soft)' : 'var(--bg-card)',
                    color: filterBand === f.id ? 'var(--violet)' : 'var(--text-muted)',
                    borderRadius: '99px',
                    padding: '0.18rem 0.65rem',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {notice && (
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: notice.includes('⚠️') ? '#dc2626' : '#059669' }}>
                {notice}
              </span>
            )}
          </div>
        </div>

        {/* Editable Students Table */}
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '0.65rem 0.75rem' : '0.85rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filteredStudents.map((st, idx) => {
            const key = st?.id || st?.massarCode || '';
            const num = Number(st?.studentNumber ?? st?.numero ?? (idx + 1));
            const profile = profilesMap[key];
            const tier = profile?.tierId ? getTierMeta(profile.tierId) : null;
            const remarkVal = draftRemarks[key] || '';
            const tooLong = remarkVal.length > 75;

            return (
              <div
                key={key || idx}
                style={{
                  padding: '0.62rem 0.8rem',
                  borderRadius: '12px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-glass)',
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '220px 115px minmax(0, 1fr) auto',
                  gap: '0.6rem',
                  alignItems: 'center',
                }}
              >
                {/* Student Name & Number */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                  <span style={{ width: 24, height: 24, borderRadius: '7px', background: 'var(--surface-2)', color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {num}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 850, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {st?.name || 'Élève'}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      {st?.massarCode || st?.id || '—'}
                    </div>
                  </div>
                </div>

                {/* Avg + Trend + Tier */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      padding: '0.2rem 0.52rem',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      background: tier ? tier.bg : 'var(--surface-2)',
                      color: tier ? tier.color : 'var(--text-muted)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {profile?.avg !== null && profile?.avg !== undefined ? `${profile.avg}/20` : profile?.tierId === 'absent' ? 'غائب' : '—'}
                  </span>
                  {profile?.trend === 'up' && (
                    <span title={`تحسّن +${profile.delta}`} style={{ color: '#059669', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                      <TrendingUp size={12} />+{profile.delta}
                    </span>
                  )}
                  {profile?.trend === 'down' && (
                    <span title={`تراجع ${profile.delta}`} style={{ color: '#dc2626', fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                      <TrendingDown size={12} />{profile.delta}
                    </span>
                  )}
                  {profile?.trend === 'stable' && (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }} title="استقرار">
                      <Minus size={12} />
                    </span>
                  )}
                </div>

                {/* Editable Remark Input */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <input
                    type="text"
                    dir={language === 'fr' ? 'ltr' : 'rtl'}
                    className="input-control"
                    value={remarkVal}
                    onChange={(e) => setDraftRemarks((prev) => ({ ...prev, [key]: e.target.value }))}
                    placeholder={language === 'fr' ? 'Appréciation pédagogique...' : 'أدخل أو عدّل الملاحظة التربوية...'}
                    style={{
                      width: '100%',
                      padding: '0.42rem 0.72rem',
                      borderRadius: '9px',
                      fontSize: '0.81rem',
                      fontWeight: 700,
                      borderColor: tooLong ? '#f59e0b' : undefined,
                    }}
                  />
                  {tooLong && (
                    <span style={{ fontSize: '0.66rem', color: '#d97706', fontWeight: 700 }}>
                      نص طويل قليلاً لخانة مسار ({remarkVal.length} حرفاً — يُفضّل ≤ 68)
                    </span>
                  )}
                </div>

                {/* Single-row quick variation cycle */}
                <button
                  type="button"
                  onClick={() => handleCycleSingle(key)}
                  disabled={!profile?.tierId}
                  className="btn-outline"
                  title="تبديل بصياغة تربوية أخرى"
                  style={{
                    padding: '0.38rem 0.58rem',
                    borderRadius: '8px',
                    fontSize: '0.73rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    opacity: profile?.tierId ? 1 : 0.35,
                  }}
                >
                  <RefreshCw size={12} />
                  <span>تبديل</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Sticky Footer */}
        <footer
          style={{
            padding: isMobile ? '0.75rem 0.9rem' : '0.9rem 1.35rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-glass)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
            تُحفظ الملاحظات في سجل القسم وتظهر تلقائياً في ملف Excel مسار وكشوف نقط التلاميذ.
          </span>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="btn-outline"
              style={{
                padding: '0.48rem 0.95rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 800,
                color: '#059669',
                borderColor: 'rgba(16,185,129,0.45)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Save size={14} />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الملاحظات'}</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(true)}
              style={{
                border: 'none',
                background: 'linear-gradient(135deg, #059669, #10b981)',
                color: '#fff',
                padding: '0.5rem 1.1rem',
                borderRadius: '10px',
                fontSize: '0.81rem',
                fontWeight: 850,
                cursor: saving ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem',
                boxShadow: '0 6px 18px -6px rgba(16,185,129,0.55)',
              }}
            >
              <FileSpreadsheet size={15} />
              <span>حفظ وتصدير Excel مسار</span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
