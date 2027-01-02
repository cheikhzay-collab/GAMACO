// src/components/MassarRemarksStudioModal.jsx
// استوديو توليد وتخصيص الملاحظات التربوية لمنظومة مسار (Massar Pedagogical Remarks Studio v2)
// - شريط علوي مضغوط في صفّين فقط لتوسيع مساحة عرض التلاميذ
// - قفل ذكي (🔒) لحماية الملاحظات المعدّلة يدوياً من التبديل الجماعي أو الـ IA
// - تراجع فوري (Undo ↩️) + بحث فوري + فرز ذكي (مع الحفاظ التام على ترتيب مسار عند النسخ والتصدير)
// - قائمة اقتراحات سريعة لكل تلميذ حسب شريحته + عداد حروف + مؤشر جودة وتكرارات حي

import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Sparkles, RefreshCw, Copy, Check, Save, FileSpreadsheet,
  TrendingUp, TrendingDown, Minus, Loader2, MessageSquareText,
  Search, Lock, Unlock, Undo2, ListFilter, ArrowUpDown, AlertTriangle
} from 'lucide-react';
import {
  REMARK_TONES,
  getTierMeta,
  analyzeStudentGradeProfile,
  getRemarkCandidatesForProfile,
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
  const [language, setLanguage] = useState('ar');
  const [tone, setTone] = useState('encouraging');
  const [useTrajectory, setUseTrajectory] = useState(true);
  const [seedOffset, setSeedOffset] = useState(0);
  const [filterBand, setFilterBand] = useState('all'); // all | top | near | below | empty
  const [sortBy, setSortBy] = useState('massar'); // massar | avg_desc | avg_asc
  const [searchQuery, setSearchQuery] = useState('');
  const [draftRemarks, setDraftRemarks] = useState({});
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [lockedKeys, setLockedKeys] = useState(() => new Set());
  const [openPickerKey, setOpenPickerKey] = useState('');
  const [variantCounters, setVariantCounters] = useState({});
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');

  // Official Massar student order (ALWAYS preserved for Copy & Excel Export!)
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
    const q = searchQuery.trim().toLowerCase();
    const list = sortedStudents.filter((st) => {
      const key = st?.id || st?.massarCode || '';
      const p = profilesMap[key];
      if (q) {
        const hay = `${st?.name || ''} ${st?.massarCode || ''} ${st?.id || ''} ${draftRemarks[key] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterBand === 'all') return true;
      if (filterBand === 'top') return p?.avg !== null && p.avg >= 14;
      if (filterBand === 'near') return p?.avg !== null && p.avg >= 8.5 && p.avg < 10;
      if (filterBand === 'below') return p?.avg !== null && p.avg < 10;
      if (filterBand === 'empty') {
        const txt = String(draftRemarks[key] || '').trim();
        return !txt || p?.tierId === 'absent';
      }
      return true;
    });

    if (sortBy === 'avg_desc') {
      return [...list].sort((a, b) => {
        const pa = profilesMap[a?.id || a?.massarCode || '']?.avg ?? -1;
        const pb = profilesMap[b?.id || b?.massarCode || '']?.avg ?? -1;
        return pb - pa;
      });
    }
    if (sortBy === 'avg_asc') {
      return [...list].sort((a, b) => {
        const pa = profilesMap[a?.id || a?.massarCode || '']?.avg ?? 999;
        const pb = profilesMap[b?.id || b?.massarCode || '']?.avg ?? 999;
        return pa - pb;
      });
    }
    return list;
  }, [sortedStudents, profilesMap, filterBand, searchQuery, sortBy, draftRemarks]);

  const stats = useMemo(() => {
    let graded = 0;
    let avgSum = 0;
    let below = 0;
    let near = 0;
    let top = 0;
    let emptyOrAbs = 0;
    let filledCount = 0;
    let adjacentDupCount = 0;
    let prevRemark = '';

    sortedStudents.forEach((st) => {
      const key = st?.id || st?.massarCode || '';
      const p = profilesMap[key];
      const txt = String(draftRemarks[key] || '').trim();
      if (txt) {
        filledCount += 1;
        if (prevRemark && txt === prevRemark) adjacentDupCount += 1;
      }
      prevRemark = txt;

      if (!txt || p?.tierId === 'absent') emptyOrAbs += 1;

      if (p?.avg !== null && p?.avg !== undefined) {
        graded += 1;
        avgSum += p.avg;
        if (p.avg < 10) below += 1;
        if (p.avg >= 8.5 && p.avg < 10) near += 1;
        if (p.avg >= 14) top += 1;
      }
    });

    const classAvg = graded > 0 ? (avgSum / graded).toFixed(2) : null;
    return { graded, classAvg, below, near, top, emptyOrAbs, filledCount, adjacentDupCount };
  }, [sortedStudents, profilesMap, draftRemarks]);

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
    setUndoSnapshot(null);
    setLockedKeys(new Set());
    setOpenPickerKey('');
    setNotice('');
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const showTempNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 4200);
  };

  const toggleLock = (key) => {
    setLockedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleManualEdit = (key, val) => {
    setDraftRemarks((prev) => ({ ...prev, [key]: val }));
    setLockedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const handlePickCandidate = (key, text) => {
    setUndoSnapshot({ ...draftRemarks });
    setDraftRemarks((prev) => ({ ...prev, [key]: text }));
    setLockedKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setOpenPickerKey('');
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    setDraftRemarks(undoSnapshot);
    setUndoSnapshot(null);
    showTempNotice('↩️ تم التراجع واستعادة الملاحظات السابقة.');
  };

  const handleRegenerateAll = (nextLang = language, nextTone = tone, nextTraj = useTrajectory, bumpSeed = true) => {
    const nextSeed = bumpSeed ? seedOffset + 1 : seedOffset;
    if (bumpSeed) setSeedOffset(nextSeed);
    setUndoSnapshot({ ...draftRemarks });

    const { remarksMap } = generateClassRemarks(sortedStudents, {
      grades: grades || classObj?.grades || {},
      controls,
      language: nextLang,
      tone: nextTone,
      useTrajectory: nextTraj,
      seedOffset: nextSeed,
    });

    let keptLocked = 0;
    const merged = {};
    sortedStudents.forEach((st) => {
      const key = st?.id || st?.massarCode || '';
      if (!key) return;
      if (lockedKeys.has(key) && draftRemarks[key]) {
        merged[key] = draftRemarks[key];
        keptLocked += 1;
      } else {
        merged[key] = remarksMap[key] || '';
      }
    });

    setDraftRemarks(merged);
    showTempNotice(
      keptLocked > 0
        ? `تم تنويع الملاحظات بلا تكرار (مع حماية ${keptLocked} ملاحظة مقفلة 🔒).`
        : 'تم توليد ملاحظات تربوية متنوّعة بلا تكرار لجميع تلاميذ القسم!'
    );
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
    const baseList = filterBand === 'all' && !searchQuery.trim() ? sortedStudents : filteredStudents;
    const unlockedList = baseList.filter((st) => {
      const key = st?.id || st?.massarCode || '';
      return key && !lockedKeys.has(key);
    });
    const skippedLocked = baseList.length - unlockedList.length;

    if (unlockedList.length === 0) {
      showTempNotice(
        skippedLocked > 0
          ? 'جميع التلاميذ في هذه القائمة مقفلون 🔒 — افتح القفل لتخصيصهم بالذكاء.'
          : 'لا يوجد تلاميذ في هذه الفئة للتخصيص.'
      );
      return;
    }

    setAiBusy(true);
    setUndoSnapshot({ ...draftRemarks });
    try {
      const aiMap = await generateAiPersonalizedRemarks(unlockedList, profilesMap, {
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
        const lockNote = skippedLocked > 0 ? ` · حُفظت ${skippedLocked} مقفلة 🔒` : '';
        showTempNotice(`✨ تم تخصيص ${count} ملاحظة بالـ IA (${language === 'fr' ? 'BIOF' : 'العربية'} · ${toneLabel} · ${trajLabel}${lockNote})`);
      } else {
        showTempNotice('لم تُعثر نقط كافية للتخصيص بالذكاء الاصطناعي.');
      }
    } catch (err) {
      showTempNotice(`⚠️ ${err?.message || 'تعذر الاتصال بالذكاء الاصطناعي — يمكنك استخدام المولّد الذكي الفوري.'}`);
    } finally {
      setAiBusy(false);
    }
  };

  // ALWAYS copies in strict Massar order (independent of current search/filter/sort!)
  const handleCopyMassarColumn = async () => {
    const lines = sortedStudents.map((st) => {
      const key = st?.id || st?.massarCode || '';
      return String(draftRemarks[key] || '').replace(/[\r\n]+/g, ' ').trim();
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      showTempNotice(`تم نسخ عمود الملاحظات (${lines.length} تلميذ بالترتيب الرسمي لمسار) — الصق بـ Ctrl+V في Excel.`);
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

  if (!isOpen) return null;

  const isFilteredView = filterBand !== 'all' || Boolean(searchQuery.trim());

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
        padding: isMobile ? '0.3rem' : '1rem',
        fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '1060px',
          maxHeight: isMobile ? '97dvh' : '93vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '16px' : '20px',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 25px 70px -15px rgba(15, 23, 42, 0.5)',
        }}
      >
        {/* Compact Header */}
        <header
          style={{
            padding: isMobile ? '0.72rem 0.9rem' : '0.82rem 1.25rem',
            borderBottom: '1px solid var(--border)',
            background: 'linear-gradient(135deg, rgba(99,102,241,0.11), rgba(16,185,129,0.08))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.65rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
            <div
              style={{
                width: isMobile ? 34 : 38,
                height: isMobile ? 34 : 38,
                borderRadius: '11px',
                background: 'linear-gradient(135deg, #4f46e5, #10b981)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MessageSquareText size={isMobile ? 17 : 19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ margin: 0, fontSize: isMobile ? '0.92rem' : '1.06rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span>مولّد الملاحظات التربوية لمسار</span>
                {classObj?.name && (
                  <bdi
                    dir="ltr"
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 850,
                      padding: '1px 8px',
                      borderRadius: '99px',
                      background: 'var(--violet-soft)',
                      color: 'var(--violet)',
                    }}
                  >
                    {classObj.name}
                  </bdi>
                )}
              </h3>
              {!isMobile && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '1px' }}>
                  9 شرائح تربوية دقيقة · قفل ذكي لحماية التعديلات · نسخ بالترتيب الرسمي لمسار
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            style={{
              width: 32,
              height: 32,
              borderRadius: '9px',
              border: '1px solid var(--border)',
              background: 'var(--bg-glass)',
              color: 'var(--text-main)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </header>

        {/* Compact 2-Row Controls Dock (saves ~45% height on desktop!) */}
        <div
          style={{
            padding: isMobile ? '0.62rem 0.78rem' : '0.68rem 1.25rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-glass)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.52rem',
            flexShrink: 0,
          }}
        >
          {/* ROW 1: Compact Settings (Right) + Primary Actions (Left) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              {/* Language Switch */}
              <div style={{ display: 'inline-flex', padding: '2px', borderRadius: '9px', background: 'var(--surface-2)', border: '1px solid var(--border)', gap: '2px' }}>
                {[
                  { id: 'ar', label: 'العربية' },
                  { id: 'fr', label: 'BIOF' },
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
                      padding: '0.26rem 0.62rem',
                      fontSize: '0.74rem',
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

              {/* Compact Tone Select (override .input-control width: 100%) */}
              <select
                className="input-control"
                value={tone}
                onChange={(e) => {
                  const nextTone = e.target.value;
                  setTone(nextTone);
                  handleRegenerateAll(language, nextTone, useTrajectory, false);
                }}
                style={{
                  width: 'auto',
                  minWidth: isMobile ? '150px' : '185px',
                  maxWidth: '230px',
                  padding: '0.32rem 0.65rem',
                  borderRadius: '9px',
                  fontSize: '0.75rem',
                  fontWeight: 750,
                }}
              >
                {REMARK_TONES.map((t) => (
                  <option key={t.id} value={t.id}>
                    النبرة: {t.labelAr}
                  </option>
                ))}
              </select>

              {/* Trajectory Toggle */}
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  fontSize: '0.73rem',
                  fontWeight: 750,
                  color: useTrajectory ? 'var(--violet)' : 'var(--text-muted)',
                  padding: '0.29rem 0.6rem',
                  borderRadius: '9px',
                  border: `1px solid ${useTrajectory ? 'rgba(99,102,241,0.4)' : 'var(--border)'}`,
                  background: useTrajectory ? 'var(--violet-soft)' : 'var(--bg-card)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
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
                  style={{ accentColor: 'var(--violet)', width: 14, height: 14 }}
                />
                <span>تطوّر النقط (↗/↘)</span>
              </label>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.38rem', flexWrap: 'wrap' }}>
              {undoSnapshot && (
                <button
                  type="button"
                  onClick={handleUndo}
                  className="btn-outline"
                  title="تراجع عن آخر تبديل أو تخصيص"
                  style={{
                    padding: '0.34rem 0.65rem',
                    borderRadius: '9px',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    color: '#d97706',
                    borderColor: 'rgba(217,119,6,0.45)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.26rem',
                  }}
                >
                  <Undo2 size={13} />
                  <span>تراجع</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleRegenerateAll(language, tone, useTrajectory, true)}
                className="btn-outline"
                style={{
                  padding: '0.34rem 0.72rem',
                  borderRadius: '9px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                  color: 'var(--violet)',
                  borderColor: 'rgba(99,102,241,0.4)',
                }}
              >
                <RefreshCw size={13} />
                <span>{isMobile ? 'تنويع' : 'تنويع للجميع'}</span>
              </button>

              <button
                type="button"
                disabled={aiBusy}
                onClick={handleAiPersonalizeAll}
                title="تخصيص بالذكاء الاصطناعي وفق اللغة والنبرة وخيار تطور النقط مع حماية الملاحظات المقفلة"
                style={{
                  border: 'none',
                  background: 'linear-gradient(135deg, #6366f1, #0ea5e9)',
                  color: '#fff',
                  padding: '0.36rem 0.8rem',
                  borderRadius: '9px',
                  fontSize: '0.74rem',
                  fontWeight: 850,
                  cursor: aiBusy ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                {aiBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                <span>
                  {aiBusy
                    ? 'جاري التخصيص...'
                    : isFilteredView
                      ? `تخصيص بالـ IA (${filteredStudents.length})`
                      : 'تخصيص بالـ IA'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyMassarColumn}
                className="btn-outline"
                style={{
                  padding: '0.34rem 0.72rem',
                  borderRadius: '9px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  color: copied ? '#059669' : '#0284c7',
                  borderColor: copied ? 'rgba(16,185,129,0.5)' : 'rgba(14,165,233,0.4)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                }}
                title="ينسخ عمود الملاحظات بالترتيب الرسمي لمسار للّصق المباشر بـ Ctrl+V"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'تم النسخ ✓' : 'نسخ لمسار'}</span>
              </button>
            </div>
          </div>

          {/* ROW 2: Search + Sort + RTL-Safe Filter Pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', flex: '1 1 auto' }}>
              {/* Search Box */}
              <div style={{ position: 'relative', width: isMobile ? '100%' : '195px', flexShrink: 0 }}>
                <Search size={13} style={{ position: 'absolute', right: '0.62rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                <input
                  type="text"
                  className="input-control"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالاسم أو مسار..."
                  style={{
                    width: '100%',
                    padding: '0.26rem 1.8rem 0.26rem 1.5rem',
                    borderRadius: '8px',
                    fontSize: '0.73rem',
                    fontWeight: 650,
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="مسح البحث"
                    style={{
                      position: 'absolute',
                      left: '0.4rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'inline-flex',
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* RTL-Safe Filter Pills (zero mirrored < / > symbols!) */}
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `الكل (${sortedStudents.length})` },
                  { id: 'top', label: `المتفوقون 14+ (${stats.top})` },
                  { id: 'near', label: `قريب 8.5–10 (${stats.near})` },
                  { id: 'below', label: `أقل من 10 (${stats.below})` },
                  ...(stats.emptyOrAbs > 0 ? [{ id: 'empty', label: `فارغة/غياب (${stats.emptyOrAbs})` }] : []),
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterBand(f.id)}
                    style={{
                      border: filterBand === f.id ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: filterBand === f.id ? 'var(--violet-soft)' : 'var(--bg-card)',
                      color: filterBand === f.id ? 'var(--violet)' : 'var(--text-muted)',
                      borderRadius: '99px',
                      padding: '0.18rem 0.6rem',
                      fontSize: '0.71rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sort Selector */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
              <ArrowUpDown size={13} color="var(--text-muted)" />
              <select
                className="input-control"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  width: 'auto',
                  padding: '0.24rem 0.55rem',
                  borderRadius: '8px',
                  fontSize: '0.72rem',
                  fontWeight: 750,
                }}
              >
                <option value="massar">ترتيب مسار</option>
                <option value="avg_desc">الأعلى نقطة</option>
                <option value="avg_asc">الأدنى نقطة</option>
              </select>
            </div>
          </div>

          {notice && (
            <div
              style={{
                fontSize: '0.74rem',
                fontWeight: 800,
                padding: '0.3rem 0.65rem',
                borderRadius: '8px',
                background: notice.includes('⚠️') ? 'rgba(220,38,38,0.09)' : 'rgba(16,185,129,0.1)',
                color: notice.includes('⚠️') ? '#dc2626' : '#059669',
              }}
            >
              {notice}
            </div>
          )}
        </div>

        {/* Editable Students List (Maximized Scrollable Viewport) */}
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '0.6rem 0.72rem' : '0.75rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {filteredStudents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 700 }}>
              لا يوجد تلاميذ مطابقون لهذا البحث أو الفلتر.
            </div>
          ) : (
            filteredStudents.map((st, idx) => {
              const key = st?.id || st?.massarCode || '';
              const num = Number(st?.studentNumber ?? st?.numero ?? (idx + 1));
              const profile = profilesMap[key];
              const tier = profile?.tierId ? getTierMeta(profile.tierId) : null;
              const remarkVal = draftRemarks[key] || '';
              const tooLong = remarkVal.length > 68;
              const isLocked = lockedKeys.has(key);
              const pickerOpen = openPickerKey === key;
              const candidates = pickerOpen
                ? getRemarkCandidatesForProfile(profile, { language, tone, useTrajectory })
                : [];

              return (
                <div
                  key={key || idx}
                  style={{
                    padding: isMobile ? '0.58rem 0.68rem' : '0.52rem 0.78rem',
                    borderRadius: '11px',
                    border: `1px solid ${isLocked ? 'rgba(16,185,129,0.38)' : 'var(--border)'}`,
                    background: isLocked ? 'rgba(16,185,129,0.035)' : 'var(--bg-glass)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : '215px 112px minmax(0, 1fr) auto',
                      gap: isMobile ? '0.45rem' : '0.55rem',
                      alignItems: 'center',
                    }}
                  >
                    {/* Student Info + (on mobile: Grade right beside it!) */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.48rem', minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: '7px',
                            background: 'var(--surface-2)',
                            color: 'var(--text-muted)',
                            fontSize: '0.71rem',
                            fontWeight: 900,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {num}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.81rem', fontWeight: 850, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {st?.name || 'Élève'}
                          </div>
                          <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                            {st?.massarCode || st?.id || '—'}
                          </div>
                        </div>
                      </div>

                      {isMobile && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                          <span
                            style={{
                              padding: '0.18rem 0.48rem',
                              borderRadius: '7px',
                              fontSize: '0.75rem',
                              fontWeight: 900,
                              background: tier ? tier.bg : 'var(--surface-2)',
                              color: tier ? tier.color : 'var(--text-muted)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {profile?.avg !== null && profile?.avg !== undefined ? `${profile.avg}/20` : profile?.tierId === 'absent' ? 'غائب' : '—'}
                          </span>
                          {profile?.trend === 'up' && (
                            <span style={{ color: '#059669', fontSize: '0.68rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center' }}>
                              <TrendingUp size={11} />+{profile.delta}
                            </span>
                          )}
                          {profile?.trend === 'down' && (
                            <span style={{ color: '#dc2626', fontSize: '0.68rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center' }}>
                              <TrendingDown size={11} />{profile.delta}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Desktop Avg + Trend */}
                    {!isMobile && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            padding: '0.18rem 0.5rem',
                            borderRadius: '8px',
                            fontSize: '0.77rem',
                            fontWeight: 900,
                            background: tier ? tier.bg : 'var(--surface-2)',
                            color: tier ? tier.color : 'var(--text-muted)',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {profile?.avg !== null && profile?.avg !== undefined ? `${profile.avg}/20` : profile?.tierId === 'absent' ? 'غائب' : '—'}
                        </span>
                        {profile?.trend === 'up' && (
                          <span title={`تحسّن +${profile.delta}`} style={{ color: '#059669', fontSize: '0.69rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '1px' }}>
                            <TrendingUp size={11} />+{profile.delta}
                          </span>
                        )}
                        {profile?.trend === 'down' && (
                          <span title={`تراجع ${profile.delta}`} style={{ color: '#dc2626', fontSize: '0.69rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '1px' }}>
                            <TrendingDown size={11} />{profile.delta}
                          </span>
                        )}
                        {profile?.trend === 'stable' && (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.69rem' }} title="استقرار">
                            <Minus size={11} />
                          </span>
                        )}
                      </div>
                    )}

                    {/* Editable Remark Input with Inline Character Counter */}
                    <div style={{ position: 'relative', minWidth: 0 }}>
                      <input
                        type="text"
                        dir={language === 'fr' ? 'ltr' : 'rtl'}
                        className="input-control"
                        value={remarkVal}
                        onChange={(e) => handleManualEdit(key, e.target.value)}
                        placeholder={language === 'fr' ? 'Appréciation pédagogique...' : 'أدخل أو عدّل الملاحظة التربوية...'}
                        style={{
                          width: '100%',
                          padding: language === 'fr' ? '0.38rem 3.1rem 0.38rem 0.68rem' : '0.38rem 0.68rem 0.38rem 3.1rem',
                          borderRadius: '9px',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          borderColor: tooLong ? '#f59e0b' : undefined,
                        }}
                      />
                      <span
                        title={tooLong ? 'نص طويل قليلاً لخانة مسار (يُفضّل ≤ 68 حرفاً)' : 'عدد الحروف'}
                        style={{
                          position: 'absolute',
                          [language === 'fr' ? 'right' : 'left']: '0.5rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          fontSize: '0.64rem',
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          color: tooLong ? '#d97706' : 'var(--text-subtle)',
                          pointerEvents: 'none',
                        }}
                      >
                        {remarkVal.length}/68
                      </span>
                    </div>

                    {/* Row Mini-Actions: Lock | Phrase Picker | Cycle */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', justifyContent: isMobile ? 'flex-end' : 'flex-start' }}>
                      <button
                        type="button"
                        onClick={() => toggleLock(key)}
                        title={isLocked ? 'مقفلة ضد التبديل الجماعي — اضغط لفتح القفل' : 'قفل الملاحظة لحمايتها من التبديل الجماعي'}
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: '8px',
                          border: `1px solid ${isLocked ? 'rgba(16,185,129,0.5)' : 'var(--border)'}`,
                          background: isLocked ? 'rgba(16,185,129,0.14)' : 'var(--bg-card)',
                          color: isLocked ? '#059669' : 'var(--text-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        {isLocked ? <Lock size={13} /> : <Unlock size={13} />}
                      </button>

                      <button
                        type="button"
                        disabled={!profile?.tierId}
                        onClick={() => setOpenPickerKey(pickerOpen ? '' : key)}
                        title="اختيار مباشر من العبارات المقترحة لهذه الشريحة"
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: '8px',
                          border: `1px solid ${pickerOpen ? 'var(--violet)' : 'var(--border)'}`,
                          background: pickerOpen ? 'var(--violet-soft)' : 'var(--bg-card)',
                          color: pickerOpen ? 'var(--violet)' : 'var(--text-muted)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: profile?.tierId ? 'pointer' : 'default',
                          opacity: profile?.tierId ? 1 : 0.35,
                        }}
                      >
                        <ListFilter size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCycleSingle(key)}
                        disabled={!profile?.tierId}
                        className="btn-outline"
                        title="تبديل بصياغة تربوية أخرى"
                        style={{
                          height: 30,
                          padding: '0 0.52rem',
                          borderRadius: '8px',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.24rem',
                          opacity: profile?.tierId ? 1 : 0.35,
                        }}
                      >
                        <RefreshCw size={12} />
                        <span>تبديل</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Phrase Picker Drawer */}
                  {pickerOpen && candidates.length > 0 && (
                    <div
                      style={{
                        padding: '0.52rem 0.65rem',
                        borderRadius: '9px',
                        background: 'var(--bg-card)',
                        border: '1px dashed rgba(99,102,241,0.4)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.35rem',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--violet)', width: '100%' }}>
                        اختر عبارة مباشرة ({tier ? tier.labelAr : ''}):
                      </span>
                      {candidates.map((cand, cIdx) => {
                        const isCurr = cand === remarkVal;
                        return (
                          <button
                            key={cIdx}
                            type="button"
                            dir={language === 'fr' ? 'ltr' : 'rtl'}
                            onClick={() => handlePickCandidate(key, cand)}
                            style={{
                              padding: '0.26rem 0.58rem',
                              borderRadius: '8px',
                              border: `1px solid ${isCurr ? 'var(--violet)' : 'var(--border)'}`,
                              background: isCurr ? 'var(--violet-soft)' : 'var(--bg-glass)',
                              color: isCurr ? 'var(--violet)' : 'var(--text-main)',
                              fontSize: '0.74rem',
                              fontWeight: isCurr ? 800 : 650,
                              cursor: 'pointer',
                              textAlign: language === 'fr' ? 'left' : 'right',
                            }}
                          >
                            {cand}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Readiness Telemetry & Action Footer */}
        <footer
          style={{
            padding: isMobile ? '0.68rem 0.82rem' : '0.75rem 1.25rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-glass)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.55rem',
            flexShrink: 0,
          }}
        >
          {/* Live Readiness Indicators */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.72rem', fontWeight: 800 }}>
            <span
              style={{
                padding: '0.18rem 0.58rem',
                borderRadius: '99px',
                background: stats.filledCount === sortedStudents.length ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
                color: stats.filledCount === sortedStudents.length ? '#059669' : '#d97706',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              <Check size={12} /> {stats.filledCount}/{sortedStudents.length} مملوءة
            </span>

            {stats.adjacentDupCount > 0 ? (
              <span
                style={{
                  padding: '0.18rem 0.58rem',
                  borderRadius: '99px',
                  background: 'rgba(245,158,11,0.14)',
                  color: '#d97706',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
              >
                <AlertTriangle size={12} /> {stats.adjacentDupCount} تكرار متجاور
              </span>
            ) : (
              <span style={{ padding: '0.18rem 0.55rem', borderRadius: '99px', background: 'var(--surface-2)', color: 'var(--text-muted)' }}>
                0 تكرار متجاور
              </span>
            )}

            {stats.classAvg && (
              <span style={{ padding: '0.18rem 0.55rem', borderRadius: '99px', background: 'var(--violet-soft)', color: 'var(--violet)', fontVariantNumeric: 'tabular-nums' }}>
                معدل القسم: {stats.classAvg}/20
              </span>
            )}

            {lockedKeys.size > 0 && (
              <span style={{ padding: '0.18rem 0.55rem', borderRadius: '99px', background: 'rgba(16,185,129,0.12)', color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                <Lock size={11} /> {lockedKeys.size} مقفلة
              </span>
            )}
          </div>

          {/* Save & Export Actions */}
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="btn-outline"
              style={{
                flex: isMobile ? 1 : 'none',
                padding: '0.46rem 0.9rem',
                borderRadius: '10px',
                fontSize: '0.79rem',
                fontWeight: 800,
                color: '#059669',
                borderColor: 'rgba(16,185,129,0.45)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.32rem',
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
                flex: isMobile ? 1.4 : 'none',
                border: 'none',
                background: 'linear-gradient(135deg, #059669, #10b981)',
                color: '#fff',
                padding: '0.48rem 1.05rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 850,
                cursor: saving ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.36rem',
                boxShadow: '0 6px 18px rgba(16, 185, 129, 0.28)',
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
