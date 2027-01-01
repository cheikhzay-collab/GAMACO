// src/components/editorial/EditorialSanctuaryModal.jsx
// خَلوة الكتابة العميقة (Sanctuary Mode):
// 1) كتابة بملء الشاشة بلا تشتيت بـ 3 ثيمات ورقية (عاجي دافئ / ليلي هادئ / أبيض ناصع)
// 2) مؤقت بومودورو حيّ (25 / 15 دقيقة)
// 3) الاستماع للنص بصوت مسموع (Web Speech TTS AR/FR/EN) لكشف ثقل الإيقاع بالأذن
// 4) سجل النسخ / آلة الزمن (Snapshots) مع استرجاع أي نسخة سابقة بنقرة واحدة.

import { useState, useEffect, useRef } from 'react';
import {
  X, Volume2, Square, Play, Pause, RotateCcw, History, Clock,
  Save, Sun, Moon, FileText, CheckCircle2
} from 'lucide-react';
import { countArticleWords } from '../../services/editorialStudioService';

const PAPER_THEMES = [
  { id: 'ivory', label: 'ورق عاجي دافئ', bg: '#f8f4ec', card: '#fdfbf7', text: '#241e18', muted: '#7a6c5d', border: '#e5dccb' },
  { id: 'night', label: 'ليلي هادئ', bg: '#0f1420', card: '#161c2c', text: '#e2e8f0', muted: '#94a3b8', border: '#27324a' },
  { id: 'crisp', label: 'أبيض ناصع', bg: '#f8fafc', card: '#ffffff', text: '#0f172a', muted: '#64748b', border: '#e2e8f0' },
];

export default function EditorialSanctuaryModal({
  draft,
  onChangeContent,
  onRestoreVersion,
  onCreateSnapshot,
  onSave,
  onClose,
}) {
  const [paperThemeId, setPaperThemeId] = useState('ivory');
  const [showHistory, setShowHistory] = useState(false);

  // Pomodoro Timer (default 25 min)
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  // Audio Proofreading (Web Speech TTS)
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechRate, setSpeechRate] = useState(1.0);
  const utteranceRef = useRef(null);

  const paper = PAPER_THEMES.find((p) => p.id === paperThemeId) || PAPER_THEMES[0];
  const isAr = (draft?.language || 'ar') === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const words = countArticleWords(draft?.content || '');
  const versions = Array.isArray(draft?.versions) ? draft.versions : [];

  useEffect(() => {
    if (!timerRunning) return undefined;
    const id = setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    return () => {
      try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    };
  }, []);

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const toggleAudioProofread = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const cleanText = String(draft?.content || '')
      .replace(/^#{1,4}\s*/gm, '')
      .replace(/[*>`[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanText) return;

    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(cleanText);
    u.lang = draft?.language === 'fr' ? 'fr-FR' : draft?.language === 'en' ? 'en-US' : 'ar-SA';
    u.rate = speechRate;
    u.onend = () => setIsSpeaking(false);
    u.onerror = () => setIsSpeaking(false);
    utteranceRef.current = u;
    setIsSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2400,
        background: paper.bg,
        color: paper.text,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: "'Cairo', 'Amiri', system-ui, sans-serif",
      }}
    >
      {/* Top Quiet Studio Bar */}
      <header
        style={{
          padding: '0.65rem 1.25rem',
          borderBottom: `1px solid ${paper.border}`,
          background: paper.card,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 900, fontSize: '0.94rem' }}>خَلوة الكتابة العميقة</span>
          <span style={{ fontSize: '0.76rem', color: paper.muted, fontWeight: 700 }}>
            {words} كلمة · ~{Math.max(1, Math.round(words / 190))} د قراءة
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Paper Theme Switcher */}
          <div style={{ display: 'inline-flex', gap: '3px', padding: '3px', borderRadius: '9px', border: `1px solid ${paper.border}`, background: paper.bg }}>
            {[
              { id: 'ivory', icon: Sun, title: 'ورق عاجي دافئ' },
              { id: 'night', icon: Moon, title: 'ليلي هادئ' },
              { id: 'crisp', icon: FileText, title: 'أبيض ناصع' },
            ].map((th) => {
              const Icon = th.icon;
              const active = paperThemeId === th.id;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => setPaperThemeId(th.id)}
                  title={th.title}
                  style={{
                    border: 'none',
                    borderRadius: '6px',
                    padding: '4px 8px',
                    cursor: 'pointer',
                    background: active ? '#6366f1' : 'transparent',
                    color: active ? '#fff' : paper.muted,
                    display: 'inline-flex',
                    alignItems: 'center',
                  }}
                >
                  <Icon size={14} />
                </button>
              );
            })}
          </div>

          {/* Pomodoro Focus Timer */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.26rem 0.65rem', borderRadius: '9px', border: `1px solid ${paper.border}`, background: paper.bg, fontSize: '0.78rem', fontWeight: 800 }}>
            <Clock size={13} style={{ color: '#6366f1' }} />
            <bdi dir="ltr">{formatTimer(timerSec)}</bdi>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              style={{ border: 'none', background: 'transparent', color: paper.text, cursor: 'pointer', display: 'flex', padding: '2px' }}
              title={timerRunning ? 'إيقاف مؤقت' : 'بدء جلسة تركيز'}
            >
              {timerRunning ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              type="button"
              onClick={() => { setTimerRunning(false); setTimerSec(25 * 60); }}
              style={{ border: 'none', background: 'transparent', color: paper.muted, cursor: 'pointer', display: 'flex', padding: '2px' }}
              title="إعادة ضبط 25 دقيقة"
            >
              <RotateCcw size={12} />
            </button>
          </div>

          {/* Audio Proofreading (TTS) */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <button
              type="button"
              onClick={toggleAudioProofread}
              style={{
                border: `1px solid ${isSpeaking ? '#ef4444' : paper.border}`,
                background: isSpeaking ? 'rgba(239,68,68,0.14)' : paper.bg,
                color: isSpeaking ? '#ef4444' : paper.text,
                borderRadius: '9px',
                padding: '0.34rem 0.72rem',
                fontSize: '0.76rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.32rem',
              }}
              title="الاستماع للمقال بصوت مسموع لاكتشاف الثقل الإيقاعي بالأذن"
            >
              {isSpeaking ? <Square size={12} /> : <Volume2 size={14} />}
              <span>{isSpeaking ? 'إيقاف القراءة' : 'استمع لنصك'}</span>
            </button>
            <select
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              style={{ border: `1px solid ${paper.border}`, background: paper.bg, color: paper.text, borderRadius: '8px', padding: '0.3rem 0.4rem', fontSize: '0.72rem', fontWeight: 700 }}
              title="سرعة القراءة"
            >
              <option value={0.85}>0.85x</option>
              <option value={1}>1.0x</option>
              <option value={1.15}>1.15x</option>
            </select>
          </div>

          {/* Version History Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            style={{
              border: `1px solid ${showHistory ? '#6366f1' : paper.border}`,
              background: showHistory ? 'rgba(99,102,241,0.14)' : paper.bg,
              color: showHistory ? '#6366f1' : paper.text,
              borderRadius: '9px',
              padding: '0.34rem 0.72rem',
              fontSize: '0.76rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <History size={14} />
            <span>سجل النسخ ({versions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onSave?.()}
            style={{
              border: 'none',
              background: '#059669',
              color: '#fff',
              borderRadius: '9px',
              padding: '0.38rem 0.85rem',
              fontSize: '0.77rem',
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.32rem',
            }}
          >
            <Save size={14} />
            <span>حفظ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
              onClose?.();
            }}
            style={{
              border: `1px solid ${paper.border}`,
              background: paper.bg,
              color: paper.text,
              borderRadius: '9px',
              padding: '0.36rem 0.65rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              fontSize: '0.76rem',
              fontWeight: 800,
            }}
          >
            <X size={15} />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Main Writing Sanctuary + Optional Version History Drawer */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <div style={{ flex: 1, overflowY: 'auto', padding: '2rem 1.25rem 4rem', display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: '780px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h1
              dir={dir}
              style={{
                margin: 0,
                fontSize: '1.75rem',
                fontWeight: 900,
                color: paper.text,
                borderBottom: `1px solid ${paper.border}`,
                paddingBottom: '0.75rem',
              }}
            >
              {draft?.title || draft?.topic || 'مسودة بدون عنوان'}
            </h1>

            <textarea
              dir={dir}
              value={draft?.content || ''}
              onChange={(e) => onChangeContent?.(e.target.value)}
              placeholder={isAr ? 'اكتب بهدوء وعمق بلا أي تشتيت...' : 'Écrivez en toute sérénité...'}
              style={{
                width: '100%',
                minHeight: '68vh',
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: paper.text,
                fontSize: isAr ? '1.22rem' : '1.12rem',
                lineHeight: isAr ? 2.05 : 1.85,
                fontFamily: isAr ? "'Amiri', 'Cairo', Georgia, serif" : "'Crimson Pro', Georgia, serif",
                resize: 'none',
              }}
            />
          </div>
        </div>

        {/* Version History Sidebar */}
        {showHistory && (
          <aside
            style={{
              width: '320px',
              maxWidth: '88vw',
              borderInlineStart: `1px solid ${paper.border}`,
              background: paper.card,
              padding: '1rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 850, fontSize: '0.9rem' }}>آلة الزمن (سجل النسخ)</div>
              <button
                type="button"
                onClick={() => onCreateSnapshot?.('لقطة يدوية')}
                style={{
                  border: `1px solid ${paper.border}`,
                  background: paper.bg,
                  color: '#6366f1',
                  borderRadius: '8px',
                  padding: '0.26rem 0.6rem',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                + حفظ لقطة الآن
              </button>
            </div>

            {versions.length === 0 ? (
              <div style={{ fontSize: '0.78rem', color: paper.muted, lineHeight: 1.65 }}>
                تُحفظ لقطة تلقائياً قبل كل صقل أو إعادة صياغة بالذكاء الاصطناعي، ويمكنك حفظ لقطة يدوية في أي لحظة.
              </div>
            ) : (
              versions.map((v) => (
                <div
                  key={v.id}
                  style={{
                    padding: '0.7rem',
                    borderRadius: '11px',
                    border: `1px solid ${paper.border}`,
                    background: paper.bg,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
                    <strong style={{ color: paper.text }}>{v.label || 'نسخة محفوظة'}</strong>
                    <span style={{ color: paper.muted, fontSize: '0.68rem' }}>{countArticleWords(v.content)} كلمة</span>
                  </div>
                  <div style={{ fontSize: '0.68rem', color: paper.muted }}>
                    {new Date(v.createdAt).toLocaleString('ar-MA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: paper.muted, maxHeight: '54px', overflow: 'hidden', lineHeight: 1.5 }}>
                    {String(v.content || '').slice(0, 120)}...
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestoreVersion?.(v)}
                    style={{
                      marginTop: '0.2rem',
                      border: '1px solid rgba(16,185,129,0.4)',
                      background: 'rgba(16,185,129,0.12)',
                      color: '#059669',
                      borderRadius: '8px',
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.28rem',
                    }}
                  >
                    <CheckCircle2 size={12} />
                    <span>استرجاع هذه النسخة</span>
                  </button>
                </div>
              ))
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
