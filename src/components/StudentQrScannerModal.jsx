// src/components/StudentQrScannerModal.jsx
// Lightweight, Mobile-First QR Code Scanner Modal for Students
// Scans printed worksheet/lesson/homework QR codes (Hardware BarcodeDetector + jsQR fallback)
// or accepts a manual short QR code and navigates seamlessly inside the app.

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { QrCode, X, Camera, Loader2, AlertCircle, ArrowRight, SwitchCamera, Zap, ZapOff } from 'lucide-react';
import jsQR from 'jsqr';
import { parseQRData } from '../utils/OMRScanner';

function resolveQrTarget(rawValue) {
  const txt = String(rawValue || '').trim();
  if (!txt) return null;

  // 1. Check URLs pointing to this app or lconq.com (/q/:code, /solve, /lessons/:id, /study, /exam)
  try {
    const url = new URL(txt.startsWith('http') ? txt : `https://lconq.com${txt.startsWith('/') ? '' : '/'}${txt}`);
    const path = url.pathname || '';
    const search = url.search || '';
    if (
      path.startsWith('/q/') ||
      path === '/solve' ||
      path.startsWith('/lessons/') ||
      path.startsWith('/study') ||
      path.startsWith('/exam') ||
      path.startsWith('/scanner')
    ) {
      return { type: 'route', to: `${path}${search}` };
    }
  } catch {
    // not a URL — check structured payloads below
  }

  // 2. Check OMR QCM sheet payload (examId)
  const omr = parseQRData(txt);
  if (omr?.examId) {
    return { type: 'route', to: `/study?exam=${encodeURIComponent(omr.examId)}` };
  }

  // 3. Treat short alphanumeric code as /q/<code>
  if (/^[a-zA-Z0-9_-]{3,32}$/.test(txt)) {
    return { type: 'route', to: `/q/${encodeURIComponent(txt)}` };
  }

  return null;
}

export default function StudentQrScannerModal({ isOpen, onClose }) {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const barcodeDetectorRef = useRef(null);
  const barcodeBusyRef = useRef(false);
  const handledRef = useRef(false);

  const [status, setStatus] = useState('init'); // 'init' | 'scanning' | 'error' | 'found'
  const [errorMsg, setErrorMsg] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [facingMode, setFacingMode] = useState('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const handleDecoded = useCallback(
    (rawText) => {
      if (handledRef.current) return;
      const target = resolveQrTarget(rawText);
      if (!target) {
        setErrorMsg('QR détecté mais non reconnu par L’CONQ.');
        return;
      }
      handledRef.current = true;
      setStatus('found');
      if (navigator.vibrate) navigator.vibrate([30, 20, 45]);
      stopCamera();
      setTimeout(() => {
        onClose?.();
        navigate(target.to);
      }, 220);
    },
    [navigate, onClose, stopCamera]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return undefined;
    }

    handledRef.current = false;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        barcodeDetectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        barcodeDetectorRef.current = null;
      }
    }

    let cancelled = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let frameCount = 0;

    const scanLoop = () => {
      if (cancelled || handledRef.current) return;
      const video = videoRef.current;
      if (video && video.readyState >= video.HAVE_ENOUGH_DATA) {
        frameCount += 1;
        if (frameCount % 4 === 0) {
          if (barcodeDetectorRef.current && !barcodeBusyRef.current) {
            barcodeBusyRef.current = true;
            barcodeDetectorRef.current
              .detect(video)
              .then((codes) => {
                if (!cancelled && Array.isArray(codes) && codes.length > 0 && codes[0].rawValue) {
                  handleDecoded(codes[0].rawValue);
                }
              })
              .catch(() => {})
              .finally(() => {
                barcodeBusyRef.current = false;
              });
          } else if (frameCount % 8 === 0) {
            const vw = video.videoWidth || 640;
            const vh = video.videoHeight || 640;
            const size = Math.min(vw, vh);
            const sx = Math.round((vw - size) / 2);
            const sy = Math.round((vh - size) / 2);
            const targetSize = Math.min(400, size);
            canvas.width = targetSize;
            canvas.height = targetSize;
            ctx.drawImage(video, sx, sy, size, size, 0, 0, targetSize, targetSize);
            const imgData = ctx.getImageData(0, 0, targetSize, targetSize);
            const decoded = jsQR(imgData.data, targetSize, targetSize, { inversionAttempts: 'dontInvert' });
            if (decoded?.data) {
              handleDecoded(decoded.data);
              return;
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanLoop);
    };

    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      setStatus('init');
      setErrorMsg('');
      setTorchOn(false);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Caméra indisponible — utilisez le code manuel ci-dessous.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.();
        setTorchSupported(Boolean(caps?.torch));
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play().catch(() => {});
            setStatus('scanning');
            rafRef.current = requestAnimationFrame(scanLoop);
          };
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(
            err.name === 'NotAllowedError'
              ? 'Autorisez la caméra ou saisissez le code QR ci-dessous.'
              : err.message || 'Impossible d’ouvrir la caméra.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, facingMode, handleDecoded, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // ignore
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    handleDecoded(manualCode.trim());
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.9rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 430,
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 22,
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.45)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{ padding: '0.95rem 1.1rem', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <QrCode size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 850, fontSize: '0.94rem', color: 'var(--text-main)' }}>Scanner un QR Code</div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Cours, série, devoir ou corrigé interactif</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            style={{ width: 32, height: 32, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Camera Viewport */}
        <div style={{ position: 'relative', width: '100%', aspectRatio: '1 / 1', maxHeight: '52dvh', background: '#05070c', overflow: 'hidden' }}>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />

          {/* Centered QR reticle */}
          {status !== 'error' && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <div style={{ width: '64%', aspectRatio: '1 / 1', borderRadius: 18, boxShadow: '0 0 0 9999px rgba(5, 7, 12, 0.52)', border: `2.5px solid ${status === 'found' ? '#10b981' : '#818cf8'}`, position: 'relative' }}>
                {status === 'scanning' && (
                  <div style={{ position: 'absolute', left: '6%', right: '6%', height: 2, background: 'linear-gradient(90deg, transparent, #818cf8, transparent)', boxShadow: '0 0 10px #818cf8', animation: 'qrLaser 2s ease-in-out infinite' }} />
                )}
              </div>
            </div>
          )}

          {/* Top camera controls */}
          {status === 'scanning' && (
            <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', gap: 6 }}>
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', background: torchOn ? 'rgba(234,179,8,0.4)' : 'rgba(15,23,42,0.72)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                >
                  {torchOn ? <Zap size={16} /> : <ZapOff size={16} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
                style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(15,23,42,0.72)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <SwitchCamera size={16} />
              </button>
            </div>
          )}

          {status === 'init' && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#fff', background: 'rgba(5,7,12,0.65)' }}>
              <Loader2 size={24} className="spin" />
              <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>Activation de la caméra...</span>
            </div>
          )}

          {status === 'error' && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '1.25rem', textAlign: 'center', color: '#e2e8f0', background: '#0f172a' }}>
              <Camera size={28} color="#94a3b8" />
              <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{errorMsg}</div>
            </div>
          )}
        </div>

        {/* Manual Code Fallback */}
        <form onSubmit={handleManualSubmit} style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {errorMsg && status !== 'error' && (
            <div style={{ fontSize: '0.74rem', color: 'var(--danger)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
              <AlertCircle size={13} /> {errorMsg}
            </div>
          )}
          <label style={{ fontSize: '0.73rem', fontWeight: 750, color: 'var(--text-muted)' }}>
            Ou saisissez directement le code ou lien imprimé sur la fiche :
          </label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input
              type="text"
              className="input-control"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Ex : EX2026 ou https://lconq.com/q/..."
              style={{ flex: 1, fontSize: '0.82rem', padding: '0.55rem 0.75rem', borderRadius: 10 }}
            />
            <button
              type="submit"
              className="btn"
              style={{ padding: '0.55rem 0.9rem', borderRadius: 10, fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <span>Ouvrir</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </form>
      </div>
      <style>{`
        @keyframes qrLaser {
          0% { top: 8%; opacity: 0.35; }
          50% { top: 90%; opacity: 1; }
          100% { top: 8%; opacity: 0.35; }
        }
      `}</style>
    </div>,
    document.body
  );
}
