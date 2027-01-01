// src/components/SessionGuardOverlay.jsx
// حارس الجلسة الذكي غير الهدّام (Non-Destructive Session Warning + Lock / Re-Auth Overlay)
// يحافظ على الملف المفتوح (درس / مقال / نقط) سليماً 100% في الذاكرة دون إعادة تحميل الصفحة أو فقدان أي تعديل.

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, ShieldCheck, Eye, EyeOff, LogOut, Clock, Loader2, CheckCircle2 } from 'lucide-react';

export default function SessionGuardOverlay({
  user,
  warningSecondsLeft = 0,
  lockReason = null, // null | 'idle_lock' | 'session_expired' | 'manual_lock'
  onExtendSession,
  onUnlockWithPassword,
  onForceLogout,
}) {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  if (typeof document === 'undefined') return null;

  // 1) Non-blocking 60-second Warning Toast (when idle auto-lock is enabled by user)
  if (!lockReason && warningSecondsLeft > 0) {
    return createPortal(
      <div
        dir="rtl"
        style={{
          position: 'fixed',
          bottom: '22px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 99990,
          maxWidth: 'min(94vw, 540px)',
          background: 'rgba(15, 23, 42, 0.96)',
          color: '#f8fafc',
          border: '1.5px solid rgba(245, 158, 11, 0.6)',
          borderRadius: '16px',
          padding: '0.85rem 1.15rem',
          boxShadow: '0 20px 50px -10px rgba(15, 23, 42, 0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.9rem',
          flexWrap: 'wrap',
          fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.18)',
              color: '#fbbf24',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', fontWeight: 850 }}>
              سيُقفل العرض مؤقتاً بعد <span style={{ color: '#fbbf24' }}>{warningSecondsLeft} ثانية</span>
            </div>
            <div style={{ fontSize: '0.73rem', color: '#94a3b8' }}>
              لن يُمسح أي ملف تعمل عليه — اضغط لمتابعة العمل فوراً.
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onExtendSession}
          style={{
            border: 'none',
            background: 'linear-gradient(135deg, #10b981, #059669)',
            color: '#fff',
            borderRadius: '10px',
            padding: '0.48rem 1rem',
            fontSize: '0.8rem',
            fontWeight: 850,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          <CheckCircle2 size={15} />
          <span>متابعة العمل</span>
        </button>
      </div>,
      document.body
    );
  }

  // 2) Fullscreen Non-Destructive Lock / Re-Authentication Overlay
  if (!lockReason) return null;

  const isExpired = lockReason === 'session_expired';
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrMsg('يرجى إدخال كلمة المرور للمتابعة.');
      return;
    }
    setSubmitting(true);
    setErrMsg('');
    try {
      await onUnlockWithPassword?.(password);
      setPassword('');
    } catch (err) {
      setErrMsg(err?.message || 'كلمة المرور غير صحيحة — حاول مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.78)',
        backdropFilter: 'blur(14px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          background: 'var(--bg-card, #ffffff)',
          color: 'var(--text-main, #0f172a)',
          border: '1px solid var(--border, rgba(148,163,184,0.3))',
          borderRadius: '22px',
          padding: '1.65rem 1.55rem',
          boxShadow: '0 30px 80px -20px rgba(0, 0, 0, 0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: '14px',
              background: isExpired
                ? 'linear-gradient(135deg, #f59e0b, #ea580c)'
                : 'linear-gradient(135deg, #4f46e5, #0ea5e9)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Lock size={22} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 900 }}>
              {isExpired ? 'تجديد الجلسة دون فقدان عملك' : 'الشاشة مقفلة مؤقتاً لحماية عملك'}
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.77rem', color: 'var(--text-muted, #64748b)' }}>
              {isExpired
                ? 'انتهت الجلسة على الخادم — أعد تأكيد كلمة المرور لتعود إلى نفس الصفحة والملف سليماً.'
                : 'ملفك وتعديلاتك محفوظة كما هي في الخلفية؛ أدخل كلمة المرور لاستئناف العمل فوراً.'}
            </p>
          </div>
        </div>

        <div
          style={{
            padding: '0.6rem 0.85rem',
            borderRadius: '11px',
            background: 'rgba(16, 185, 129, 0.09)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            color: '#047857',
            fontSize: '0.77rem',
            fontWeight: 750,
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <ShieldCheck size={16} style={{ flexShrink: 0 }} />
          <span>الحساب النشط: <bdi dir="ltr">{user?.email || user?.name || 'Admin'}</bdi></span>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ position: 'relative' }}>
            <input
              type={showPwd ? 'text' : 'password'}
              autoFocus
              className="input-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="أدخل كلمة المرور لفتح القفل..."
              disabled={submitting}
              style={{
                width: '100%',
                padding: '0.65rem 0.9rem',
                paddingInlineEnd: '2.6rem',
                borderRadius: '12px',
                fontSize: '0.88rem',
              }}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              style={{
                position: 'absolute',
                top: '50%',
                insetInlineEnd: '10px',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: 'var(--text-muted, #64748b)',
                cursor: 'pointer',
              }}
            >
              {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          {errMsg && (
            <div style={{ fontSize: '0.77rem', fontWeight: 750, color: '#dc2626' }}>
              ⚠️ {errMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              border: 'none',
              background: 'linear-gradient(135deg, #4f46e5, #059669)',
              color: '#fff',
              borderRadius: '12px',
              padding: '0.7rem 1rem',
              fontSize: '0.88rem',
              fontWeight: 850,
              cursor: submitting ? 'wait' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
            }}
          >
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <Lock size={15} />}
            <span>{submitting ? 'جاري التحقق...' : 'فتح القفل ومتابعة العمل'}</span>
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '0.2rem', borderTop: '1px solid var(--border, rgba(148,163,184,0.25))' }}>
          <button
            type="button"
            onClick={onForceLogout}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted, #64748b)',
              fontSize: '0.76rem',
              fontWeight: 750,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.6rem',
            }}
          >
            <LogOut size={13} />
            <span>تسجيل الخروج النهائي والذهاب لصفحة الدخول</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
