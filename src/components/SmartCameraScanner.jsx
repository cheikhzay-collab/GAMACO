// src/components/SmartCameraScanner.jsx
// SmartCameraScanner v3 — Live 4-Corner AR Quad Lock, Blur Rejection (Laplacian Sharpness),
// Multi-Camera Switcher, Proper LCQ:examId:massar QR Parsing & Theme-Native Confort/Dark UI.

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Zap,
  ZapOff,
  Upload,
  RotateCw,
  AlertCircle,
  ShieldAlert,
  Loader2,
  ArrowLeft,
  Focus,
  SwitchCamera,
  CheckCircle2,
} from 'lucide-react';
import jsQR from 'jsqr';
import {
  parseQRData,
  enhanceContrastData,
  computeFrameSharpness,
  detectLiveAnchorsFast,
} from '../utils/OMRScanner';

const STABILITY_THRESHOLD = 10; // Consecutive sharp locked frames before auto-capture
const BLUR_THRESHOLD = 46; // Minimum Laplacian variance for sharp capture

export default function SmartCameraScanner({ onCapture, onCancel, activeExam }) {
  const [hasPermission, setHasPermission] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [scannerStatus, setScannerStatus] = useState('initializing'); // 'initializing' | 'scanning' | 'detected' | 'capturing'
  const [stabilityProgress, setStabilityProgress] = useState(0);
  const [tilt, setTilt] = useState({ beta: 0, gamma: 0, supported: false });
  const [lowLight, setLowLight] = useState(false);
  const [isBlurry, setIsBlurry] = useState(false);
  const [liveQuad, setLiveQuad] = useState(null); // [{x,y}x4 normalized 0..1]
  const [liveQrLocked, setLiveQrLocked] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && (window.innerWidth < 768 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent))
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameId = useRef(null);
  const stabilityCount = useRef(0);
  const frameCounter = useRef(0);
  const isCapturing = useRef(false);

  const playShutterSound = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1450, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(820, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // ignore blocked audio context
    }
  }, []);

  const triggerHapticFeedback = useCallback(() => {
    if (navigator.vibrate) navigator.vibrate([45, 30, 45]);
  }, []);

  const captureHighRes = useCallback(() => {
    if (!videoRef.current || isCapturing.current) return;
    isCapturing.current = true;
    setScannerStatus('capturing');

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1920;
    canvas.height = video.videoHeight || 1080;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Subtle shutter flash
    const flashEl = document.createElement('div');
    flashEl.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:999999;opacity:0.75;transition:opacity 0.18s ease-out;pointer-events:none;';
    document.body.appendChild(flashEl);
    playShutterSound();
    triggerHapticFeedback();
    setTimeout(() => {
      flashEl.style.opacity = '0';
      setTimeout(() => flashEl.remove(), 200);
    }, 45);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], `omr-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });
          onCapture(file);
        } else {
          isCapturing.current = false;
          setScannerStatus('scanning');
        }
      },
      'image/jpeg',
      0.94
    );
  }, [onCapture, playShutterSound, triggerHapticFeedback]);

  // Real-time analysis loop (QR + Sharpness + Fast 4-Corner AR Quad every 4th frame)
  const startAnalysis = useCallback(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const analysisW = 420;
    const analysisH = 560;
    canvas.width = analysisW;
    canvas.height = analysisH;

    const scanFrame = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA && !isCapturing.current) {
        frameCounter.current += 1;
        ctx.drawImage(video, 0, 0, analysisW, analysisH);
        const imgData = ctx.getImageData(0, 0, analysisW, analysisH);
        const data = imgData.data;

        // 1. Brightness check (sampled every 10th pixel)
        let bSum = 0;
        let bCnt = 0;
        for (let i = 0; i < data.length; i += 40) {
          bSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          bCnt++;
        }
        const avgLight = bCnt > 0 ? bSum / bCnt : 128;
        setLowLight(avgLight < 70);

        // 2. Laplacian Sharpness (Blur Rejection)
        const sharpness = computeFrameSharpness(data, analysisW, analysisH);
        const sharpEnough = sharpness >= BLUR_THRESHOLD;
        setIsBlurry(!sharpEnough);

        // 3. Fast 4-Corner AR Quad Detection every 5th frame (keeps 60fps silky smooth)
        let quadFound = liveQuad;
        if (frameCounter.current % 5 === 0) {
          const det = detectLiveAnchorsFast(data, analysisW, analysisH);
          quadFound = det?.corners || null;
          setLiveQuad(quadFound);
        }

        // 4. QR Detection (raw -> fast contrast fallback)
        let code = jsQR(data, analysisW, analysisH, { inversionAttempts: 'dontInvert' });
        if (!code && frameCounter.current % 2 === 0) {
          const enh = enhanceContrastData(imgData);
          code = jsQR(enh, analysisW, analysisH, { inversionAttempts: 'dontInvert' });
        }

        let qrValid = false;
        if (code) {
          const payload = parseQRData(code.data);
          if (payload && payload.examId) {
            const isMatch = activeExam
              ? payload.examId.length <= 8
                ? String(activeExam.id).toLowerCase().startsWith(payload.examId.toLowerCase())
                : activeExam.id === payload.examId
              : true;

            if (activeExam && !isMatch) {
              setErrorMessage('Ce QR Code appartient à un autre examen.');
            } else {
              setErrorMessage('');
              qrValid = true;
            }
          }
        }
        setLiveQrLocked(qrValid);

        // Auto-capture fires when sharp AND (QR locked OR [activeExam manually chosen + 4-corner quad locked])
        const readySignal = qrValid || (Boolean(activeExam) && Boolean(quadFound));

        if (readySignal && sharpEnough) {
          stabilityCount.current += 1;
          const pct = Math.min(100, Math.round((stabilityCount.current / STABILITY_THRESHOLD) * 100));
          setStabilityProgress(pct);
          setScannerStatus('detected');
          if (stabilityCount.current >= STABILITY_THRESHOLD) {
            captureHighRes();
            return;
          }
        } else {
          if (stabilityCount.current > 0) {
            stabilityCount.current = Math.max(0, stabilityCount.current - 0.6);
            setStabilityProgress(Math.round((stabilityCount.current / STABILITY_THRESHOLD) * 100));
          }
          if (stabilityCount.current === 0) {
            setScannerStatus(readySignal ? 'detected' : 'scanning');
          }
        }
      }

      if (!isCapturing.current) {
        animationFrameId.current = requestAnimationFrame(scanFrame);
      }
    };

    animationFrameId.current = requestAnimationFrame(scanFrame);
  }, [activeExam, captureHighRes, liveQuad]);

  const initCamera = useCallback(
    async (modeOverride = null) => {
      const targetFacing = modeOverride || facingMode;
      setScannerStatus('initializing');
      setErrorMessage('');
      setLiveQuad(null);
      setLiveQrLocked(false);
      stabilityCount.current = 0;

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }

      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Caméra non prise en charge sur ce navigateur (HTTPS requis).');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          const track = stream.getVideoTracks()[0];
          const caps = track?.getCapabilities?.();
          setTorchSupported(Boolean(caps?.torch));

          // Request continuous autofocus if supported
          if (caps?.focusMode?.includes?.('continuous')) {
            track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
          }

          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play().catch(() => {});
            setScannerStatus('scanning');
            startAnalysis();
          };
        }
        setHasPermission(true);
      } catch (err) {
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setErrorMessage("Accès à la caméra refusé. Autorisez la caméra dans les paramètres du navigateur ou importez directement une photo.");
        } else {
          setErrorMessage(err.message || "Impossible d'accéder à la caméra.");
        }
        setHasPermission(false);
        setScannerStatus('initializing');
      }
    },
    [facingMode, startAnalysis]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      initCamera();
    }, 0);

    const handleOrientation = (e) => {
      if (e.beta !== null && e.gamma !== null) {
        setTilt({ beta: e.beta, gamma: e.gamma, supported: true });
      }
    };
    window.addEventListener('deviceorientation', handleOrientation);

    return () => {
      clearTimeout(timer);
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [initCamera]);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    initCamera(next);
  };

  const isFlat = Math.hypot(tilt.beta, tilt.gamma) < 7;

  // ── Theme-Native Permission Denied / No Camera Card (Matches Confort, Light & Dark!) ──
  if (hasPermission === false) {
    const errorCard = (
      <div
        style={
          isMobile
            ? {
                position: 'fixed',
                inset: 0,
                zIndex: 99999,
                background: 'var(--bg-body, #0f172a)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1.75rem',
                color: 'var(--text-main)',
              }
            : {
                textAlign: 'center',
                padding: '2.4rem 1.75rem',
                background: 'var(--bg-surface, var(--bg-glass))',
                borderRadius: '18px',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1.1rem',
              }
        }
      >
        <div
          style={{
            width: 58,
            height: 58,
            borderRadius: '50%',
            background: 'rgba(220, 38, 38, 0.1)',
            border: '1px solid rgba(220, 38, 38, 0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ShieldAlert size={26} color="var(--danger)" />
        </div>

        <div style={{ maxWidth: '420px', textAlign: 'center' }}>
          <h4 style={{ fontWeight: 700, fontSize: '1.08rem', color: 'var(--text-main)', margin: '0 0 0.4rem' }}>
            Accès caméra indisponible
          </h4>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', lineHeight: 1.55, margin: 0 }}>
            {errorMessage || "Autorisez l'accès à la caméra dans votre navigateur, ou importez une photo de la feuille de réponses."}
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            gap: '0.6rem',
            width: '100%',
            maxWidth: '380px',
            justifyContent: 'center',
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            className="btn"
            style={{
              flex: 1,
              fontSize: '0.84rem',
              fontWeight: 600,
              background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
              color: '#fff',
              border: 'none',
              padding: '0.7rem 1.2rem',
              borderRadius: '11px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              cursor: 'pointer',
            }}
          >
            <Upload size={15} /> Importer une photo
          </button>
          <button
            type="button"
            onClick={() => initCamera()}
            style={{
              flex: 1,
              fontSize: '0.84rem',
              fontWeight: 600,
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              padding: '0.7rem 1.2rem',
              borderRadius: '11px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              cursor: 'pointer',
            }}
          >
            <RotateCw size={14} /> Réessayer
          </button>
        </div>
      </div>
    );
    return isMobile ? createPortal(errorCard, document.body) : errorCard;
  }

  // Shared live AR quad SVG overlay (maps normalized 0..1 quad corners onto viewfinder)
  const renderLiveQuadSvg = () => {
    if (!liveQuad || liveQuad.length !== 4) return null;
    const pts = liveQuad.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 4 }}
      >
        <polygon
          points={pts}
          fill="rgba(16, 185, 129, 0.14)"
          stroke="#10b981"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        {liveQuad.map((p, i) => (
          <circle key={i} cx={p.x * 100} cy={p.y * 100} r="1.4" fill="#10b981" stroke="#fff" strokeWidth="0.4" />
        ))}
      </svg>
    );
  };

  // ── Fullscreen Mobile Viewfinder ──
  if (isMobile) {
    return createPortal(
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999,
          background: '#000',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          color: '#fff',
          overflow: 'hidden',
        }}
      >
        <video
          ref={videoRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1 }}
          playsInline
          muted
          autoPlay
        />

        {renderLiveQuadSvg()}

        {/* A4 Guide Cutout */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          <div
            style={{
              width: 'min(80vw, calc(64vh / 1.414))',
              aspectRatio: '1 / 1.414',
              position: 'relative',
              borderRadius: '12px',
              boxShadow: '0 0 0 9999px rgba(9, 9, 11, 0.65)',
              border: `2px ${scannerStatus === 'detected' ? 'solid #10b981' : 'dashed rgba(129, 140, 248, 0.85)'}`,
              transition: 'border-color 0.25s ease',
            }}
          >
            {scannerStatus === 'scanning' && (
              <div
                style={{
                  position: 'absolute',
                  left: '2%',
                  right: '2%',
                  height: '2px',
                  background: 'linear-gradient(90deg, transparent, #818cf8, transparent)',
                  boxShadow: '0 0 12px #818cf8',
                  animation: 'mobileScanLaser 2.2s ease-in-out infinite',
                }}
              />
            )}
          </div>
        </div>

        {/* Top Bar */}
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: 'calc(env(safe-area-inset-top, 0px) + 0.85rem) 1rem 0.75rem',
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.82), transparent)',
          }}
        >
          <button
            type="button"
            onClick={onCancel}
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(15, 23, 42, 0.68)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ArrowLeft size={18} />
          </button>

          {/* Status Pill */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.42rem 0.9rem',
              borderRadius: '999px',
              background:
                scannerStatus === 'detected'
                  ? 'rgba(16, 185, 129, 0.9)'
                  : scannerStatus === 'capturing'
                    ? 'rgba(239, 68, 68, 0.9)'
                    : 'rgba(15, 23, 42, 0.78)',
              border: '1px solid rgba(255,255,255,0.16)',
              fontSize: '0.76rem',
              fontWeight: 700,
            }}
          >
            {scannerStatus === 'detected' ? <CheckCircle2 size={13} /> : <Focus size={13} />}
            <span>
              {scannerStatus === 'capturing'
                ? 'Capture HD...'
                : scannerStatus === 'detected'
                  ? `Verrouillé (${stabilityProgress}%)`
                  : 'Aligner les 4 coins & QR'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.2)',
                  background: torchOn ? '#4f46e5' : 'rgba(15, 23, 42, 0.68)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                {torchOn ? <Zap size={17} /> : <ZapOff size={17} />}
              </button>
            )}
            <button
              type="button"
              onClick={handleFlipCamera}
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(15, 23, 42, 0.68)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <SwitchCamera size={17} />
            </button>
          </div>
        </div>

        {/* Live Guidance Chips (QR / 4-Corners / Sharpness / Light / Level) */}
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            display: 'flex',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '0.35rem',
            padding: '0 0.85rem',
            pointerEvents: 'none',
          }}
        >
          {liveQrLocked && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(16,185,129,0.85)' }}>
              QR OK ✓
            </span>
          )}
          {liveQuad && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(16,185,129,0.85)' }}>
              4 Coins OK ✓
            </span>
          )}
          {isBlurry && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(217,119,6,0.9)' }}>
              Image floue — Stabilisez
            </span>
          )}
          {lowLight && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(220,38,38,0.88)' }}>
              Faible lumière — Activez le flash
            </span>
          )}
          {tilt.supported && !isFlat && (
            <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: '999px', background: 'rgba(217,119,6,0.88)' }}>
              Tenir parallèle à la feuille
            </span>
          )}
        </div>

        {/* Bottom Controls */}
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            padding: '1.1rem 1.5rem calc(env(safe-area-inset-bottom, 0px) + 1.25rem)',
            background: 'linear-gradient(to top, rgba(0,0,0,0.92), transparent)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.9rem',
          }}
        >
          {errorMessage && (
            <div style={{ fontSize: '0.75rem', fontWeight: 700, padding: '0.4rem 0.85rem', borderRadius: '10px', background: 'rgba(220,38,38,0.88)' }}>
              {errorMessage}
            </div>
          )}

          {stabilityProgress > 0 && (
            <div style={{ width: '100%', maxWidth: '240px', height: 5, background: 'rgba(255,255,255,0.2)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${stabilityProgress}%`, height: '100%', background: '#10b981', transition: 'width 0.08s linear' }} />
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: '280px' }}>
            <button
              type="button"
              onClick={onCancel}
              style={{
                width: 46,
                height: 46,
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.1)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="Importer depuis la galerie"
            >
              <Upload size={18} />
            </button>

            <button
              type="button"
              onClick={captureHighRes}
              disabled={scannerStatus === 'initializing' || scannerStatus === 'capturing'}
              style={{
                width: 74,
                height: 74,
                borderRadius: '50%',
                border: '4px solid rgba(255,255,255,0.4)',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: scannerStatus === 'capturing' ? '#ef4444' : '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {scannerStatus === 'capturing' && <Loader2 size={22} color="#fff" className="spin" />}
              </div>
            </button>

            <div style={{ width: 46 }} />
          </div>
        </div>

        <style>{`
          @keyframes mobileScanLaser {
            0% { top: 4%; opacity: 0.2; }
            50% { top: 96%; opacity: 1; }
            100% { top: 4%; opacity: 0.2; }
          }
        `}</style>
      </div>,
      document.body
    );
  }

  // ── Desktop Viewfinder ──
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', width: '100%' }}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '3 / 4',
          maxHeight: '540px',
          background: '#0a0a0c',
          borderRadius: '18px',
          overflow: 'hidden',
          border: '1px solid var(--border)',
        }}
      >
        <video
          ref={videoRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          playsInline
          muted
          autoPlay
        />

        {renderLiveQuadSvg()}

        {/* A4 Guide Overlay */}
        <div
          style={{
            position: 'absolute',
            inset: '8% 12%',
            borderRadius: '12px',
            border: `2px ${scannerStatus === 'detected' ? 'solid #10b981' : 'dashed rgba(129, 140, 248, 0.75)'}`,
            pointerEvents: 'none',
            zIndex: 3,
          }}
        />

        {/* Top Telemetry Bar */}
        <div
          style={{
            position: 'absolute',
            top: '0.85rem',
            left: '0.85rem',
            right: '0.85rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            zIndex: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.38rem 0.8rem',
                borderRadius: '999px',
                background: scannerStatus === 'detected' ? 'rgba(16,185,129,0.92)' : 'rgba(15, 23, 42, 0.82)',
                color: '#fff',
                fontSize: '0.73rem',
                fontWeight: 700,
              }}
            >
              <Camera size={13} />
              {scannerStatus === 'detected'
                ? `Verrouillé (${stabilityProgress}%)`
                : 'Recherche QR & 4 repères...'}
            </span>
            {liveQrLocked && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: 'rgba(16,185,129,0.88)', color: '#fff' }}>
                QR ✓
              </span>
            )}
            {liveQuad && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: 'rgba(16,185,129,0.88)', color: '#fff' }}>
                4 Coins ✓
              </span>
            )}
            {isBlurry && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: 'rgba(217,119,6,0.9)', color: '#fff' }}>
                Flou détecté
              </span>
            )}
            {lowLight && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '999px', background: 'rgba(220,38,38,0.88)', color: '#fff' }}>
                Faible luminosité
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleFlipCamera}
            title="Changer de caméra"
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(15, 23, 42, 0.8)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <SwitchCamera size={15} />
          </button>
        </div>

        {/* Bottom Progress Bar */}
        {stabilityProgress > 0 && (
          <div style={{ position: 'absolute', bottom: '1rem', left: '2rem', right: '2rem', zIndex: 10 }}>
            <div style={{ height: 5, background: 'rgba(255,255,255,0.2)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${stabilityProgress}%`, height: '100%', background: '#10b981', transition: 'width 0.08s linear' }} />
            </div>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          style={{
            padding: '0.6rem 0.9rem',
            background: 'var(--danger-soft)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            borderRadius: '10px',
            color: 'var(--danger)',
            fontSize: '0.78rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <AlertCircle size={14} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Theme-Native Desktop Shutter Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.65rem 1.2rem',
          background: 'var(--bg-surface, var(--bg-card))',
          borderRadius: '14px',
          border: '1px solid var(--border)',
        }}
      >
        <div style={{ width: 42 }}>
          {torchSupported && (
            <button
              type="button"
              onClick={toggleTorch}
              title="Flash"
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                border: '1px solid var(--border)',
                background: torchOn ? 'var(--violet)' : 'var(--bg-glass)',
                color: torchOn ? '#fff' : 'var(--text-main)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {torchOn ? <Zap size={15} /> : <ZapOff size={15} />}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={captureHighRes}
          disabled={scannerStatus === 'initializing' || scannerStatus === 'capturing'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.64rem 1.35rem',
            borderRadius: '999px',
            border: 'none',
            background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
            color: '#fff',
            fontSize: '0.84rem',
            fontWeight: 600,
            cursor: 'pointer',
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.2)',
          }}
        >
          {scannerStatus === 'capturing' ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}
          <span>{scannerStatus === 'capturing' ? 'Capture...' : 'Capturer la feuille'}</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          title="Importer un fichier"
          style={{
            width: 36,
            height: 36,
            borderRadius: '50%',
            border: '1px solid var(--border)',
            background: 'var(--bg-glass)',
            color: 'var(--text-main)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Upload size={15} />
        </button>
      </div>
    </div>
  );
}
