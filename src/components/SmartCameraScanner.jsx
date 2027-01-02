// src/components/SmartCameraScanner.jsx
// SmartCameraScanner v5 — Pro Vision A4 Viewfinder (Zero-Overlap 3-Zone Mobile UI + Pixel-True 3D AR)
// Features:
//  - Zero-restart ref-based 60fps analysis loop (fixes camera reset on quad lock)
//  - Pixel-true CSS SVG AR overlay (no stretched ovals) + Live 3D Perspective A4 Blueprint Wireframe
//  - Individual 4-corner lock illumination ([TL, TR, BR, BL]) + Live Tilt/Flatness Guard (Plan ✓)
//  - Strict 3-Zone Zero-Overlap 100dvh Mobile Layout (Top Command Bar | True-Scale A4 Zone | Bottom Thumb Dock)
//  - Native hardware BarcodeDetector + High-Res Top-Right QR ROI crop (jsQR fallback)
//  - Hardware ImageCapture full-sensor HD photo, Tap-to-Focus reticle, Zoom pills, Torch, Auto/Manual & Express Batch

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
  Sparkles,
  Hand,
} from 'lucide-react';
import jsQR from 'jsqr';
import {
  OMR_GEOMETRY,
  solvePerspective,
  parseQRData,
  enhanceContrastData,
  computeFrameSharpness,
  detectLiveAnchorsFast,
  computeQuadMotion,
} from '../utils/OMRScanner';

const STABILITY_THRESHOLD = 7; // ~0.55s of locked sharp steady flat frames before auto-capture
const BLUR_THRESHOLD = 42; // Calibrated for aspect-preserved ~440px analysis frames
const MAX_STEADY_MOTION = 0.015; // Max normalized corner drift to consider hand steady
const MAX_SKEW_RATIO = 0.16; // Max trapezoidal perspective distortion before coaching "à plat"
const A4_ASPECT = OMR_GEOMETRY.PAGE_W / OMR_GEOMETRY.PAGE_H; // 210 / 297 = 0.70707

/**
 * Map video-normalized coordinates (0..1, 0..1) into exact CSS pixels inside the video container,
 * accounting accurately for CSS `object-fit: cover` cropping.
 */
function mapVideoNormToCoverPx(pt, videoW, videoH, containerW, containerH) {
  if (!videoW || !videoH || !containerW || !containerH) {
    return { x: pt.x * (containerW || 100), y: pt.y * (containerH || 100) };
  }
  const scale = Math.max(containerW / videoW, containerH / videoH);
  const renderedW = videoW * scale;
  const renderedH = videoH * scale;
  const offsetX = (containerW - renderedW) * 0.5;
  const offsetY = (containerH - renderedH) * 0.5;
  return {
    x: pt.x * renderedW + offsetX,
    y: pt.y * renderedH + offsetY,
  };
}

/**
 * Project a list of A4 millimetre coordinates into an SVG polygon points string via homography.
 */
function projectMmPolygon(proj, mmPoints) {
  return mmPoints
    .map(([mx, my]) => {
      const p = proj(mx, my);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');
}

export default function SmartCameraScanner({
  onCapture,
  onCancel,
  activeExam,
  sessionCount = 0,
  autoScanNext = false,
  expressMode = false,
  onToggleExpressMode = null,
  expressStatus = null,
  onInspectLastExpress = null,
  onUndoLastExpress = null,
  resumeToken = 0,
}) {
  const [hasPermission, setHasPermission] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomCaps, setZoomCaps] = useState(null); // { min, max, step }
  const [zoomLevel, setZoomLevel] = useState(1);
  const [facingMode, setFacingMode] = useState('environment');
  const [autoCapture, setAutoCapture] = useState(true);

  // Live HUD state
  const [scannerStatus, setScannerStatus] = useState('initializing'); // 'initializing' | 'scanning' | 'detected' | 'capturing'
  const [stabilityProgress, setStabilityProgress] = useState(0);
  const [coachHint, setCoachHint] = useState('Alignez les 4 carrés noirs');
  const [lowLight, setLowLight] = useState(false);
  const [isSharp, setIsSharp] = useState(true);
  const [isFlat, setIsFlat] = useState(true);
  const [cornersCount, setCornersCount] = useState(0);
  const [cornerLocks, setCornerLocks] = useState([false, false, false, false]); // [TL, TR, BR, BL]
  const [liveQuadPx, setLiveQuadPx] = useState(null); // [{x,y}x4 in CSS container pixels]
  const [liveQrLocked, setLiveQrLocked] = useState(false);
  const [focusRing, setFocusRing] = useState(null); // { x, y, id }

  // Measured pixel sizes for zero-distortion SVG & exact A4 guide fitting
  const [viewportSize, setViewportSize] = useState({ w: 0, h: 0 });
  const [guideFramePx, setGuideFramePx] = useState(null); // { w, h } exact 210:297 px inside Zone 2

  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && (window.innerWidth < 820 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent))
  );

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 820 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Refs (never trigger camera restarts!)
  const containerRef = useRef(null);
  const guideZoneRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const animationFrameId = useRef(null);
  const isCapturingRef = useRef(false);
  const stabilityCountRef = useRef(0);
  const frameCounterRef = useRef(0);
  const smoothedQuadRef = useRef(null);
  const prevRawQuadRef = useRef(null);
  const quadMissFramesRef = useRef(0);
  const qrHoldFramesRef = useRef(0);
  const barcodeBusyRef = useRef(false);
  const barcodeDetectorRef = useRef(null);
  const activeExamRef = useRef(activeExam);
  const autoCaptureRef = useRef(autoCapture);
  const onCaptureRef = useRef(onCapture);
  const expressProcessingRef = useRef(false);

  // Measure video container & center A4 zone with ResizeObserver for pixel-exact AR + exact 210:297 framing
  useEffect(() => {
    if (hasPermission === false) return undefined;
    const contEl = containerRef.current;
    const zoneEl = guideZoneRef.current;
    if (!contEl && !zoneEl) return undefined;

    const measure = () => {
      if (contEl) {
        const w = contEl.clientWidth;
        const h = contEl.clientHeight;
        if (w > 0 && h > 0) {
          setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
        }
      }
      if (zoneEl) {
        const padX = isMobile ? 22 : 28;
        const padY = isMobile ? 14 : 24;
        const availW = Math.max(120, zoneEl.clientWidth - padX);
        const availH = Math.max(160, zoneEl.clientHeight - padY);
        let fw = availW;
        let fh = fw / A4_ASPECT;
        if (fh > availH) {
          fh = availH;
          fw = fh * A4_ASPECT;
        }
        const rw = Math.round(fw);
        const rh = Math.round(fh);
        setGuideFramePx((prev) => (prev && prev.w === rw && prev.h === rh ? prev : { w: rw, h: rh }));
      }
    };

    const rafId = requestAnimationFrame(measure);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      if (contEl) ro.observe(contEl);
      if (zoneEl) ro.observe(zoneEl);
    }
    window.addEventListener('resize', measure);

    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isMobile, hasPermission]);

  useEffect(() => {
    expressProcessingRef.current = expressStatus?.state === 'processing';
  }, [expressStatus?.state]);

  useEffect(() => {
    activeExamRef.current = activeExam;
  }, [activeExam]);

  useEffect(() => {
    autoCaptureRef.current = autoCapture;
    if (!autoCapture) {
      stabilityCountRef.current = 0;
      setStabilityProgress(0);
    }
  }, [autoCapture]);

  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  // Initialize hardware BarcodeDetector if available (Chrome / Brave / Edge Android)
  useEffect(() => {
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        barcodeDetectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        barcodeDetectorRef.current = null;
      }
    }
  }, []);

  const playShutterSound = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1520, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(860, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.004, ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch {
      // ignore blocked audio context
    }
  }, []);

  const triggerHapticFeedback = useCallback((pattern = [35, 25, 45]) => {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }, []);

  const captureHighRes = useCallback(async () => {
    const video = videoRef.current;
    if (!video || isCapturingRef.current) return;
    isCapturingRef.current = true;
    setScannerStatus('capturing');

    // Crisp shutter feedback
    const flashEl = document.createElement('div');
    flashEl.style.cssText =
      'position:fixed;inset:0;background:#fff;z-index:999999;opacity:0.78;transition:opacity 0.18s ease-out;pointer-events:none;';
    document.body.appendChild(flashEl);
    playShutterSound();
    triggerHapticFeedback([40, 25, 50]);
    setTimeout(() => {
      flashEl.style.opacity = '0';
      setTimeout(() => flashEl.remove(), 210);
    }, 45);

    const deliverBlob = (blob) => {
      if (blob) {
        const file = new File([blob], `omr-scan-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
        onCaptureRef.current?.(file);
      } else {
        isCapturingRef.current = false;
        stabilityCountRef.current = 0;
        setStabilityProgress(0);
        setScannerStatus('scanning');
      }
    };

    // 1. Prefer hardware ImageCapture.takePhoto() for full-sensor sharpness when supported on mobile
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (track && typeof window !== 'undefined' && 'ImageCapture' in window) {
      try {
        const imageCapture = new window.ImageCapture(track);
        const photoBlob = await Promise.race([
          imageCapture.takePhoto(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('takePhoto timeout')), 1800)),
        ]);
        if (photoBlob && photoBlob.size > 15000) {
          deliverBlob(photoBlob);
          return;
        }
      } catch {
        // Fallback seamlessly to full-resolution video frame canvas
      }
    }

    // 2. High-resolution video canvas fallback
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1920;
      canvas.height = video.videoHeight || 1080;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(deliverBlob, 'image/jpeg', 0.95);
    } catch {
      deliverBlob(null);
    }
  }, [playShutterSound, triggerHapticFeedback]);

  // ── Real-time 60fps Analysis Engine (ZERO dependency on live UI state!) ──
  const startAnalysis = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const analysisCanvas = document.createElement('canvas');
    const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });

    // Dedicated high-res crop canvas for Top-Right QR decoding (reads small QRs cleanly)
    const qrCanvas = document.createElement('canvas');
    const qrCtx = qrCanvas.getContext('2d', { willReadFrequently: true });
    qrCanvas.width = 340;
    qrCanvas.height = 340;

    const validateQrText = (rawText) => {
      if (!rawText) return false;
      const payload = parseQRData(rawText);
      if (!payload || !payload.examId) return false;
      const curExam = activeExamRef.current;
      if (curExam) {
        const isMatch =
          payload.examId.length <= 8
            ? String(curExam.id).toLowerCase().startsWith(payload.examId.toLowerCase())
            : curExam.id === payload.examId;
        if (!isMatch) {
          setErrorMessage('Ce QR Code appartient à un autre examen.');
          return false;
        }
      }
      setErrorMessage('');
      return true;
    };

    const scanFrame = () => {
      if (video.readyState >= video.HAVE_ENOUGH_DATA && !isCapturingRef.current && !expressProcessingRef.current) {
        frameCounterRef.current += 1;
        const vw = video.videoWidth || 1080;
        const vh = video.videoHeight || 1920;

        // Preserve exact native video aspect ratio so square anchors & QR are NEVER stretched!
        const scaleDown = Math.min(1, 440 / Math.min(vw, vh));
        const aW = Math.max(160, Math.round(vw * scaleDown));
        const aH = Math.max(160, Math.round(vh * scaleDown));
        if (analysisCanvas.width !== aW || analysisCanvas.height !== aH) {
          analysisCanvas.width = aW;
          analysisCanvas.height = aH;
        }

        // Run vision checks every 3rd animation frame (~20Hz — silky smooth & low battery)
        if (frameCounterRef.current % 3 === 0) {
          analysisCtx.drawImage(video, 0, 0, aW, aH);
          const imgData = analysisCtx.getImageData(0, 0, aW, aH);
          const data = imgData.data;

          // 1. Ambient brightness check
          let bSum = 0;
          let bCnt = 0;
          for (let i = 0; i < data.length; i += 48) {
            bSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            bCnt += 1;
          }
          const avgLight = bCnt > 0 ? bSum / bCnt : 128;
          const isDim = avgLight < 65;
          setLowLight(isDim);

          // 2. Laplacian Sharpness
          const sharpness = computeFrameSharpness(data, aW, aH);
          const sharpEnough = sharpness >= BLUR_THRESHOLD;
          setIsSharp(sharpEnough);

          // 3. Fast 4-Corner Anchor Detection (individual locks + skew guard + EMA smoothing)
          const det = detectLiveAnchorsFast(data, aW, aH);
          let quadSteady = false;
          const areaRatio = det?.areaRatio || 0;
          const skewRatio = det?.skewRatio || 0;
          const tooCloseToEdge = Boolean(det?.tooCloseToEdge);
          const has4Corners = Boolean(det?.corners && det.detectedCount >= 4);
          const flatEnough = !has4Corners || skewRatio <= MAX_SKEW_RATIO;

          setIsFlat(flatEnough);
          setCornerLocks(
            Array.isArray(det?.cornerLocks) && det.cornerLocks.length === 4
              ? det.cornerLocks
              : [false, false, false, false]
          );

          if (has4Corners) {
            quadMissFramesRef.current = 0;
            const motion = prevRawQuadRef.current ? computeQuadMotion(prevRawQuadRef.current, det.corners) : 0.05;
            quadSteady = motion <= MAX_STEADY_MOTION;
            prevRawQuadRef.current = det.corners;

            // EMA smoothing for jitter-free AR wireframe
            if (!smoothedQuadRef.current) {
              smoothedQuadRef.current = det.corners;
            } else {
              const alpha = 0.45;
              smoothedQuadRef.current = det.corners.map((p, i) => ({
                x: smoothedQuadRef.current[i].x * (1 - alpha) + p.x * alpha,
                y: smoothedQuadRef.current[i].y * (1 - alpha) + p.y * alpha,
              }));
            }

            const cont = containerRef.current;
            const cw = cont?.clientWidth || window.innerWidth;
            const ch = cont?.clientHeight || window.innerHeight;
            setViewportSize((prev) => (prev.w === cw && prev.h === ch ? prev : { w: cw, h: ch }));
            setLiveQuadPx(
              smoothedQuadRef.current.map((p) => mapVideoNormToCoverPx(p, vw, vh, cw, ch))
            );
            setCornersCount(4);
          } else {
            quadMissFramesRef.current += 1;
            setCornersCount(det?.detectedCount || 0);
            if (quadMissFramesRef.current > 4) {
              smoothedQuadRef.current = null;
              prevRawQuadRef.current = null;
              setLiveQuadPx(null);
            }
          }

          // 4. Hybrid QR Detection: Hardware BarcodeDetector + High-Res Top-Right ROI Crop
          if (qrHoldFramesRef.current > 0) {
            qrHoldFramesRef.current -= 1;
          }

          // 4a. Hardware BarcodeDetector (async, <5ms on Android Chrome/Brave)
          if (barcodeDetectorRef.current && !barcodeBusyRef.current) {
            barcodeBusyRef.current = true;
            barcodeDetectorRef.current
              .detect(video)
              .then((barcodes) => {
                if (Array.isArray(barcodes)) {
                  for (const bc of barcodes) {
                    if (validateQrText(bc.rawValue)) {
                      qrHoldFramesRef.current = 12;
                      setLiveQrLocked(true);
                      break;
                    }
                  }
                }
              })
              .catch(() => {})
              .finally(() => {
                barcodeBusyRef.current = false;
              });
          }

          // 4b. High-Res Top-Right Sheet Crop for jsQR (works on every browser including iOS Safari)
          if (qrHoldFramesRef.current === 0 && frameCounterRef.current % 6 === 0) {
            let sx = Math.round(vw * 0.45);
            let sy = Math.round(vh * 0.08);
            let sw = Math.round(vw * 0.45);
            let sh = Math.round(vh * 0.32);

            if (smoothedQuadRef.current) {
              const [tl, tr, br] = smoothedQuadRef.current;
              const qMinX = Math.max(0, (tl.x + (tr.x - tl.x) * 0.52) * vw);
              const qMaxX = Math.min(vw, (tr.x + 0.03) * vw);
              const qMinY = Math.max(0, (Math.min(tl.y, tr.y) - 0.02) * vh);
              const qMaxY = Math.min(vh, (tr.y + (br.y - tr.y) * 0.34) * vh);
              if (qMaxX - qMinX > 60 && qMaxY - qMinY > 60) {
                sx = Math.round(qMinX);
                sy = Math.round(qMinY);
                sw = Math.round(qMaxX - qMinX);
                sh = Math.round(qMaxY - qMinY);
              }
            }

            qrCtx.drawImage(video, sx, sy, sw, sh, 0, 0, 340, 340);
            const qrImgData = qrCtx.getImageData(0, 0, 340, 340);
            let code = jsQR(qrImgData.data, 340, 340, { inversionAttempts: 'dontInvert' });
            if (!code) {
              const enh = enhanceContrastData(qrImgData);
              code = jsQR(enh, 340, 340, { inversionAttempts: 'dontInvert' });
            }
            if (code && validateQrText(code.data)) {
              qrHoldFramesRef.current = 12;
            }
          }

          const qrValid = qrHoldFramesRef.current > 0;
          setLiveQrLocked(qrValid);

          // 5. Smart Coaching & Auto-Capture Decision (including flatness check!)
          const goodDistance = !has4Corners || (areaRatio >= 0.14 && !tooCloseToEdge);

          const readyForAuto =
            sharpEnough &&
            flatEnough &&
            ((has4Corners && goodDistance && quadSteady) || (qrValid && (!has4Corners || quadSteady)));

          if (autoCaptureRef.current && readyForAuto) {
            stabilityCountRef.current += 1;
            const pct = Math.min(100, Math.round((stabilityCountRef.current / STABILITY_THRESHOLD) * 100));
            setStabilityProgress(pct);
            setScannerStatus('detected');
            setCoachHint(pct >= 75 ? 'Parfait ! Capture auto…' : `Ne bougez plus… (${pct}%)`);

            if (stabilityCountRef.current >= STABILITY_THRESHOLD) {
              captureHighRes();
              return;
            }
          } else {
            if (stabilityCountRef.current > 0) {
              stabilityCountRef.current = Math.max(0, stabilityCountRef.current - 1);
              setStabilityProgress(Math.round((stabilityCountRef.current / STABILITY_THRESHOLD) * 100));
            }
            setScannerStatus(has4Corners || qrValid ? 'detected' : 'scanning');

            // Single concise actionable coaching hint
            if (isDim) {
              setCoachHint('Lumière faible — activez le flash ⚡');
            } else if (has4Corners && tooCloseToEdge) {
              setCoachHint('Reculez pour voir les 4 coins');
            } else if (has4Corners && areaRatio < 0.14) {
              setCoachHint('Approchez légèrement la feuille');
            } else if (has4Corners && !flatEnough) {
              setCoachHint('Tenez le téléphone bien à plat');
            } else if ((has4Corners || qrValid) && !sharpEnough) {
              setCoachHint('Mise au point… touchez la feuille');
            } else if (has4Corners && !quadSteady) {
              setCoachHint('Stabilisez le téléphone…');
            } else if (has4Corners && !autoCaptureRef.current) {
              setCoachHint('Feuille cadrée — appuyez pour capturer');
            } else if (det?.detectedCount > 0) {
              setCoachHint(`${det.detectedCount}/4 coins verrouillés — alignez la feuille`);
            } else {
              setCoachHint('Alignez les 4 carrés noirs');
            }
          }
        }
      }

      if (!isCapturingRef.current) {
        animationFrameId.current = requestAnimationFrame(scanFrame);
      }
    };

    if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
    animationFrameId.current = requestAnimationFrame(scanFrame);
  }, [captureHighRes]);

  const initCamera = useCallback(
    async (modeOverride = null) => {
      const targetFacing = modeOverride || facingMode;
      setScannerStatus('initializing');
      setErrorMessage('');
      setLiveQuadPx(null);
      setLiveQrLocked(false);
      setCornersCount(0);
      setCornerLocks([false, false, false, false]);
      setIsFlat(true);
      setStabilityProgress(0);
      smoothedQuadRef.current = null;
      prevRawQuadRef.current = null;
      stabilityCountRef.current = 0;
      qrHoldFramesRef.current = 0;
      isCapturingRef.current = false;

      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
        animationFrameId.current = null;
      }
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
          if (caps?.zoom && caps.zoom.max > caps.zoom.min) {
            setZoomCaps({ min: caps.zoom.min, max: Math.min(caps.zoom.max, 3), step: caps.zoom.step || 0.1 });
            setZoomLevel(Math.max(1, caps.zoom.min));
          } else {
            setZoomCaps(null);
          }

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
          setErrorMessage(
            "Accès à la caméra refusé. Autorisez la caméra dans les paramètres du navigateur ou importez directement une photo."
          );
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

    return () => {
      clearTimeout(timer);
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
  }, [initCamera]);

  // Seamless in-camera resume for OMR Express Batch Mode (zero camera restart!)
  useEffect(() => {
    if (!resumeToken) return undefined;
    isCapturingRef.current = false;
    stabilityCountRef.current = 0;
    smoothedQuadRef.current = null;
    prevRawQuadRef.current = null;
    const t = setTimeout(() => {
      setStabilityProgress(0);
      setLiveQuadPx(null);
      setCornerLocks([false, false, false, false]);
      setIsFlat(true);
      setScannerStatus('scanning');
      setCoachHint('Prêt — présentez la copie suivante');
      if (videoRef.current && videoRef.current.readyState >= videoRef.current.HAVE_ENOUGH_DATA) {
        startAnalysis();
      }
    }, 0);
    return () => clearTimeout(t);
  }, [resumeToken, startAnalysis]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch
    }
  };

  const handleSetZoom = async (targetZoom) => {
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (!track || !zoomCaps) return;
    const clamped = Math.max(zoomCaps.min, Math.min(zoomCaps.max, targetZoom));
    try {
      await track.applyConstraints({ advanced: [{ zoom: clamped }] });
      setZoomLevel(clamped);
    } catch {
      // ignore unsupported zoom
    }
  };

  const handleTapToFocus = async (e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = Date.now();
    setFocusRing({ x, y, id });
    setTimeout(() => {
      setFocusRing((prev) => (prev && prev.id === id ? null : prev));
    }, 750);

    const track = streamRef.current?.getVideoTracks?.()?.[0];
    const caps = track?.getCapabilities?.();
    if (track && caps) {
      const nx = Math.max(0, Math.min(1, x / rect.width));
      const ny = Math.max(0, Math.min(1, y / rect.height));
      try {
        if (caps.focusMode?.includes?.('single-shot')) {
          await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: nx, y: ny }] }] });
          setTimeout(() => {
            if (caps.focusMode?.includes?.('continuous')) {
              track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
            }
          }, 900);
        }
      } catch {
        // ignore unsupported focus points
      }
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    initCamera(next);
  };

  // ── Theme-Native Permission Denied Card ──
  if (hasPermission === false) {
    const errorCard = (
      <div
        style={
          isMobile
            ? {
                position: 'fixed',
                inset: 0,
                height: '100dvh',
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

        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.6rem', width: '100%', maxWidth: '380px', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onCancel}
            className="btn"
            style={{
              flex: 1,
              fontSize: '0.84rem',
              fontWeight: 700,
              background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
              color: '#fff',
              border: 'none',
              padding: '0.72rem 1.2rem',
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
              fontWeight: 700,
              background: 'var(--bg-card)',
              color: 'var(--text-main)',
              border: '1px solid var(--border)',
              padding: '0.72rem 1.2rem',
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

  // ── Pixel-True Live AR SVG Overlay + 3D Perspective A4 Blueprint Wireframe ──
  // Uses exact CSS pixel viewBox (ZERO preserveAspectRatio="none" distortion!)
  const renderLiveQuadSvg = () => {
    if (!liveQuadPx || liveQuadPx.length !== 4 || !viewportSize.w || !viewportSize.h) return null;

    const quadPts = liveQuadPx.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const isOptimal = cornersCount >= 4 && isSharp && isFlat;
    const strokeCol = isOptimal ? '#10b981' : '#f59e0b';
    const fillCol = isOptimal ? 'rgba(16, 185, 129, 0.09)' : 'rgba(245, 158, 11, 0.08)';
    const wireCol = isOptimal ? 'rgba(52, 211, 153, 0.58)' : 'rgba(251, 191, 36, 0.5)';

    // Solve live 3D perspective homography from canonical A4 mm anchors -> live screen pixels
    const proj = solvePerspective(OMR_GEOMETRY.ANCHORS_MM, liveQuadPx);

    let paperPoly = null;
    let qrPoly = null;
    let leftColPoly = null;
    let rightColPoly = null;

    if (proj) {
      paperPoly = projectMmPolygon(proj, [
        [0, 0],
        [OMR_GEOMETRY.PAGE_W, 0],
        [OMR_GEOMETRY.PAGE_W, OMR_GEOMETRY.PAGE_H],
        [0, OMR_GEOMETRY.PAGE_H],
      ]);
      qrPoly = projectMmPolygon(proj, [
        [164.65, 20.5],
        [185.85, 20.5],
        [185.85, 41.7],
        [164.65, 41.7],
      ]);
      leftColPoly = projectMmPolygon(proj, [
        [14, 96],
        [102.5, 96],
        [102.5, 248],
        [14, 248],
      ]);
      rightColPoly = projectMmPolygon(proj, [
        [105, 96],
        [193.5, 96],
        [193.5, 248],
        [105, 248],
      ]);
    }

    return (
      <svg
        width={viewportSize.w}
        height={viewportSize.h}
        viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 4 }}
      >
        {/* True A4 Physical Paper Perimeter */}
        {paperPoly && (
          <polygon
            points={paperPoly}
            fill="none"
            stroke={wireCol}
            strokeWidth="1.25"
            strokeDasharray="6 4"
            strokeLinejoin="round"
          />
        )}

        {/* Live 3D Perspective Answer Grid Columns */}
        {leftColPoly && (
          <polygon
            points={leftColPoly}
            fill="rgba(16, 185, 129, 0.035)"
            stroke={wireCol}
            strokeWidth="1"
            strokeDasharray="3 3"
            strokeLinejoin="round"
          />
        )}
        {rightColPoly && (
          <polygon
            points={rightColPoly}
            fill="rgba(16, 185, 129, 0.035)"
            stroke={wireCol}
            strokeWidth="1"
            strokeDasharray="3 3"
            strokeLinejoin="round"
          />
        )}

        {/* Live 3D Perspective QR Target Box */}
        {qrPoly && (
          <polygon
            points={qrPoly}
            fill={liveQrLocked ? 'rgba(16, 185, 129, 0.24)' : 'rgba(255, 255, 255, 0.06)'}
            stroke={liveQrLocked ? '#34d399' : wireCol}
            strokeWidth={liveQrLocked ? '1.8' : '1.1'}
            strokeLinejoin="round"
          />
        )}

        {/* Anchor Quad Connecting Frame */}
        <polygon
          points={quadPts}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* True-Circle Precision Target Reticles at each of the 4 Anchors */}
        {liveQuadPx.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="11" fill={isOptimal ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)'} />
            <circle cx={p.x} cy={p.y} r="8" fill="none" stroke={strokeCol} strokeWidth="1.6" />
            <circle cx={p.x} cy={p.y} r="3.4" fill="#ffffff" stroke={strokeCol} strokeWidth="1.4" />
          </g>
        ))}
      </svg>
    );
  };

  // ── Shared True-Scale A4 Blueprint Guide Frame (exact 210:297 proportions + 4 independent corner targets) ──
  const renderA4BlueprintGuide = () => {
    const isAllLocked = cornersCount >= 4;
    const frameStyle = guideFramePx
      ? { width: `${guideFramePx.w}px`, height: `${guideFramePx.h}px` }
      : { width: 'min(86%, 340px)', aspectRatio: '210 / 297' };

    // Anchor target positions match real A4 ratios: 11.5/210 = 5.48% X, 11.5/297 = 3.87% Y
    const anchorTargets = [
      { idx: 0, label: 'TL', style: { top: '2.2%', left: '3.2%' }, cornerBorder: { borderTop: true, borderLeft: true, radius: 'borderTopLeftRadius' } },
      { idx: 1, label: 'TR', style: { top: '2.2%', right: '3.2%' }, cornerBorder: { borderTop: true, borderRight: true, radius: 'borderTopRightRadius' } },
      { idx: 2, label: 'BR', style: { bottom: '2.2%', right: '3.2%' }, cornerBorder: { borderBottom: true, borderRight: true, radius: 'borderBottomRightRadius' } },
      { idx: 3, label: 'BL', style: { bottom: '2.2%', left: '3.2%' }, cornerBorder: { borderBottom: true, borderLeft: true, radius: 'borderBottomLeftRadius' } },
    ];

    return (
      <div
        style={{
          ...frameStyle,
          position: 'relative',
          borderRadius: '10px',
          boxShadow: '0 0 0 9999px rgba(5, 7, 12, 0.56)',
          border: `1.5px solid ${
            isAllLocked
              ? 'rgba(16, 185, 129, 0.45)'
              : cornersCount > 0 || liveQrLocked
                ? 'rgba(245, 158, 11, 0.5)'
                : 'rgba(255, 255, 255, 0.28)'
          }`,
          opacity: isAllLocked ? 0.22 : 1,
          transition: 'opacity 0.24s ease, border-color 0.2s ease',
        }}
      >
        {/* 4 Independent Corner Anchor Target Boxes [■] */}
        {anchorTargets.map((t) => {
          const locked = Boolean(cornerLocks[t.idx]);
          const col = locked ? '#10b981' : 'rgba(255, 255, 255, 0.85)';
          return (
            <div
              key={t.label}
              style={{
                position: 'absolute',
                ...t.style,
                width: 24,
                height: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 5,
                border: `1.8px solid ${locked ? '#10b981' : 'rgba(255, 255, 255, 0.42)'}`,
                background: locked ? 'rgba(16, 185, 129, 0.24)' : 'rgba(5, 7, 12, 0.24)',
                boxShadow: locked ? '0 0 12px rgba(16, 185, 129, 0.65)' : 'none',
                transition: 'all 0.18s ease',
              }}
            >
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 1.5,
                  background: locked ? '#10b981' : 'transparent',
                  border: `1.6px solid ${col}`,
                  transition: 'all 0.18s ease',
                }}
              />
            </div>
          );
        })}

        {/* Outer Corner L-Brackets */}
        {[
          { idx: 0, pos: { top: -2, left: -2, borderTopLeftRadius: 10 }, sides: { borderTop: true, borderLeft: true } },
          { idx: 1, pos: { top: -2, right: -2, borderTopRightRadius: 10 }, sides: { borderTop: true, borderRight: true } },
          { idx: 2, pos: { bottom: -2, right: -2, borderBottomRightRadius: 10 }, sides: { borderBottom: true, borderRight: true } },
          { idx: 3, pos: { bottom: -2, left: -2, borderBottomLeftRadius: 10 }, sides: { borderBottom: true, borderLeft: true } },
        ].map((b) => {
          const locked = Boolean(cornerLocks[b.idx]);
          const col = locked ? '#10b981' : 'rgba(255, 255, 255, 0.85)';
          return (
            <div
              key={b.idx}
              style={{
                position: 'absolute',
                width: 20,
                height: 20,
                ...b.pos,
                borderTop: b.sides.borderTop ? `3px solid ${col}` : undefined,
                borderBottom: b.sides.borderBottom ? `3px solid ${col}` : undefined,
                borderLeft: b.sides.borderLeft ? `3px solid ${col}` : undefined,
                borderRight: b.sides.borderRight ? `3px solid ${col}` : undefined,
                transition: 'border-color 0.18s ease',
              }}
            />
          );
        })}

        {/* Subtle Top-Right QR Target Zone (matches real sheet position 164.65..185.85 x 20.5..41.7 mm) */}
        <div
          style={{
            position: 'absolute',
            top: '6.8%',
            right: '11.2%',
            width: '10.6%',
            aspectRatio: '1 / 1',
            borderRadius: 4,
            border: `1.4px ${liveQrLocked ? 'solid #10b981' : 'dashed rgba(255, 255, 255, 0.4)'}`,
            background: liveQrLocked ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255, 255, 255, 0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all 0.2s ease',
          }}
        >
          <span
            style={{
              fontSize: '0.5rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              color: liveQrLocked ? '#6ee7b7' : 'rgba(255, 255, 255, 0.52)',
            }}
          >
            QR
          </span>
        </div>

        {/* Subtle Answer Grid Blueprint Columns (matches 14..102.5 & 105..193.5 x 96..248 mm) */}
        <div
          style={{
            position: 'absolute',
            top: '32.3%',
            left: '6.7%',
            width: '42.1%',
            height: '51.2%',
            borderRadius: 4,
            border: '1px dashed rgba(255, 255, 255, 0.16)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '32.3%',
            left: '50%',
            width: '42.1%',
            height: '51.2%',
            borderRadius: 4,
            border: '1px dashed rgba(255, 255, 255, 0.16)',
          }}
        />

        {/* Subtle Technical A4 Watermark */}
        <div
          style={{
            position: 'absolute',
            bottom: '3%',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '0.56rem',
            fontWeight: 700,
            letterSpacing: '0.09em',
            color: 'rgba(255, 255, 255, 0.42)',
            whiteSpace: 'nowrap',
          }}
        >
          A4 · 210 × 297 mm
        </div>

        {/* Subtle scanning laser only while searching */}
        {scannerStatus === 'scanning' && cornersCount < 4 && (
          <div
            style={{
              position: 'absolute',
              left: '4%',
              right: '4%',
              height: '2px',
              background: 'linear-gradient(90deg, transparent, rgba(52, 211, 153, 0.85), transparent)',
              boxShadow: '0 0 10px rgba(52, 211, 153, 0.7)',
              animation: 'mobileScanLaser 2.2s ease-in-out infinite',
            }}
          />
        )}
      </div>
    );
  };

  // Compact micro-telemetry bar shared across mobile dock & desktop footer
  const renderTelemetryPills = () => (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'nowrap' }}>
      {/* 4 individual corner mini-squares */}
      <span
        style={{
          fontSize: '0.65rem',
          fontWeight: 800,
          padding: '2px 7px',
          borderRadius: 99,
          background: cornersCount >= 4 ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255, 255, 255, 0.08)',
          border: `1px solid ${cornersCount >= 4 ? 'rgba(16, 185, 129, 0.55)' : 'rgba(255, 255, 255, 0.14)'}`,
          color: cornersCount >= 4 ? '#6ee7b7' : '#e2e8f0',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <span style={{ display: 'inline-grid', gridTemplateColumns: '4px 4px', gap: 1.5 }}>
          {[0, 1, 3, 2].map((idx) => (
            <span
              key={idx}
              style={{
                width: 4,
                height: 4,
                borderRadius: 1,
                background: cornerLocks[idx] ? '#10b981' : 'rgba(255,255,255,0.3)',
              }}
            />
          ))}
        </span>
        <span>{cornersCount}/4</span>
      </span>

      {/* QR Status */}
      <span
        style={{
          fontSize: '0.65rem',
          fontWeight: 800,
          padding: '2px 7px',
          borderRadius: 99,
          background: liveQrLocked ? 'rgba(16, 185, 129, 0.22)' : 'rgba(255, 255, 255, 0.08)',
          border: `1px solid ${liveQrLocked ? 'rgba(16, 185, 129, 0.55)' : 'rgba(255, 255, 255, 0.14)'}`,
          color: liveQrLocked ? '#6ee7b7' : 'rgba(255, 255, 255, 0.65)',
        }}
      >
        {liveQrLocked ? 'QR ✓' : 'QR'}
      </span>

      {/* Sharpness Status */}
      <span
        style={{
          fontSize: '0.65rem',
          fontWeight: 800,
          padding: '2px 7px',
          borderRadius: 99,
          background: isSharp ? 'rgba(255, 255, 255, 0.08)' : 'rgba(220, 38, 38, 0.35)',
          border: `1px solid ${isSharp ? 'rgba(255, 255, 255, 0.14)' : 'rgba(248, 113, 113, 0.6)'}`,
          color: isSharp ? '#a7f3d0' : '#fecaca',
        }}
      >
        {isSharp ? 'Net ✓' : 'Flou'}
      </span>

      {/* Flatness / Skew Guard Status */}
      <span
        style={{
          fontSize: '0.65rem',
          fontWeight: 800,
          padding: '2px 7px',
          borderRadius: 99,
          background: isFlat ? 'rgba(255, 255, 255, 0.08)' : 'rgba(217, 119, 6, 0.35)',
          border: `1px solid ${isFlat ? 'rgba(255, 255, 255, 0.14)' : 'rgba(251, 191, 36, 0.65)'}`,
          color: isFlat ? '#a7f3d0' : '#fde68a',
        }}
      >
        {isFlat ? 'Plan ✓' : 'Incliné'}
      </span>
    </div>
  );

  // SVG shutter countdown ring math
  const ringRadius = 32;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - stabilityProgress / 100);

  // ── Fullscreen Mobile Pro Vision Viewfinder (Strict 3-Zone Zero-Overlap 100dvh Layout) ──
  if (isMobile) {
    return createPortal(
      <div
        ref={containerRef}
        onClick={handleTapToFocus}
        style={{
          position: 'fixed',
          inset: 0,
          height: '100dvh',
          width: '100vw',
          zIndex: 99999,
          background: '#05070c',
          display: 'flex',
          flexDirection: 'column',
          color: '#fff',
          overflow: 'hidden',
          touchAction: 'manipulation',
          userSelect: 'none',
        }}
      >
        {/* Layer 1: Full-Bleed Camera Feed */}
        <video
          ref={videoRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 1 }}
          playsInline
          muted
          autoPlay
        />

        {/* Layer 2: Pixel-True 3D Perspective AR Overlay (zero distortion) */}
        {renderLiveQuadSvg()}

        {/* Layer 3: Tap-to-Focus Reticle */}
        {focusRing && (
          <div
            style={{
              position: 'absolute',
              left: focusRing.x - 28,
              top: focusRing.y - 28,
              width: 56,
              height: 56,
              borderRadius: '50%',
              border: '2px solid #fde047',
              boxShadow: '0 0 12px rgba(253, 224, 71, 0.55)',
              zIndex: 14,
              pointerEvents: 'none',
              animation: 'focusPulse 0.7s ease-out forwards',
            }}
          />
        )}

        {/* ════════════════════════════════════════════════════════════════
            STRICT 3-ZONE ZERO-OVERLAP HUD & VIEWFINDER LAYOUT
           ════════════════════════════════════════════════════════════════ */}
        <div
          style={{
            position: 'relative',
            zIndex: 8,
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            pointerEvents: 'none',
          }}
        >
          {/* ── ZONE 1: Compact Top Command Bar (Cleanly ABOVE the A4 Viewfinder) ── */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              flexShrink: 0,
              pointerEvents: 'auto',
              padding: 'calc(env(safe-area-inset-top, 0px) + 0.55rem) 0.7rem 0.55rem',
              background: 'rgba(5, 7, 12, 0.82)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.42rem' }}>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Fermer la caméra"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <ArrowLeft size={16} />
              </button>

              {/* Dynamic Single Coaching Pill */}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.34rem',
                  height: 34,
                  padding: '0 0.72rem',
                  borderRadius: '999px',
                  background:
                    scannerStatus === 'capturing'
                      ? 'rgba(16, 185, 129, 0.95)'
                      : stabilityProgress > 0
                        ? 'rgba(16, 185, 129, 0.88)'
                        : lowLight || (cornersCount >= 4 && !isFlat)
                          ? 'rgba(217, 119, 6, 0.88)'
                          : 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {scannerStatus === 'capturing' ? (
                  <Loader2 size={13} className="spin" style={{ flexShrink: 0 }} />
                ) : cornersCount >= 4 && isFlat && isSharp ? (
                  <CheckCircle2 size={13} style={{ flexShrink: 0 }} />
                ) : (
                  <Focus size={13} style={{ flexShrink: 0 }} />
                )}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {scannerStatus === 'capturing' ? 'Capture HD…' : coachHint}
                </span>
              </div>

              {/* Session Counter (when scanning a batch) */}
              {(sessionCount > 0 || autoScanNext) && (
                <span
                  style={{
                    height: 30,
                    padding: '0 0.5rem',
                    borderRadius: 99,
                    background: 'rgba(99, 102, 241, 0.85)',
                    color: '#fff',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  {sessionCount}
                </span>
              )}

              {/* Compact Auto / Manual Toggle */}
              <button
                type="button"
                onClick={() => setAutoCapture((v) => !v)}
                title={autoCapture ? 'Capture automatique active' : 'Mode manuel'}
                style={{
                  height: 32,
                  padding: '0 0.55rem',
                  borderRadius: '999px',
                  border: `1px solid ${autoCapture ? 'rgba(16, 185, 129, 0.6)' : 'rgba(255,255,255,0.2)'}`,
                  background: autoCapture ? 'rgba(16, 185, 129, 0.24)' : 'rgba(255, 255, 255, 0.08)',
                  color: autoCapture ? '#6ee7b7' : '#e2e8f0',
                  fontSize: '0.67rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {autoCapture ? <Sparkles size={11} /> : <Hand size={11} />}
                <span>{autoCapture ? 'Auto' : 'Man'}</span>
              </button>

              {/* Compact Express Toggle (Cleanly inside Top Bar — NEVER overlapping the A4 guide!) */}
              {typeof onToggleExpressMode === 'function' && (
                <button
                  type="button"
                  onClick={onToggleExpressMode}
                  title={expressMode ? 'Mode Express actif' : 'Activer le mode Express'}
                  style={{
                    height: 32,
                    padding: '0 0.55rem',
                    borderRadius: 99,
                    border: `1px solid ${expressMode ? 'rgba(16, 185, 129, 0.85)' : 'rgba(255,255,255,0.2)'}`,
                    background: expressMode ? 'rgba(16, 185, 129, 0.9)' : 'rgba(255, 255, 255, 0.08)',
                    color: '#fff',
                    fontSize: '0.67rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    flexShrink: 0,
                  }}
                >
                  <Zap size={11} />
                  <span>{expressMode ? 'ON' : 'Exp'}</span>
                </button>
              )}
            </div>

            {errorMessage && (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 10px',
                    borderRadius: 99,
                    background: 'rgba(220, 38, 38, 0.9)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <AlertCircle size={12} /> {errorMessage}
                </span>
              </div>
            )}
          </div>

          {/* ── ZONE 2: Dedicated True-Scale A4 Blueprint Viewfinder (Zero HUD Overlap!) ── */}
          <div
            ref={guideZoneRef}
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              pointerEvents: 'none',
            }}
          >
            {renderA4BlueprintGuide()}
          </div>

          {/* ── ZONE 3: Bottom Ergonomic Thumb Dock (Cleanly BELOW the A4 Viewfinder) ── */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              flexShrink: 0,
              pointerEvents: 'auto',
              padding: '0.52rem 0.95rem calc(env(safe-area-inset-bottom, 0px) + 0.72rem)',
              background: 'rgba(5, 7, 12, 0.86)',
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              borderTop: '1px solid rgba(255, 255, 255, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.52rem',
            }}
          >
            {/* Express Batch Live Result Toast inside Dock */}
            {expressStatus && (
              <div
                style={{
                  width: '100%',
                  maxWidth: 390,
                  padding: '0.54rem 0.78rem',
                  borderRadius: 13,
                  background:
                    expressStatus.state === 'saved'
                      ? 'rgba(6, 78, 59, 0.94)'
                      : expressStatus.state === 'duplicate'
                        ? 'rgba(120, 53, 15, 0.94)'
                        : expressStatus.state === 'error'
                          ? 'rgba(127, 29, 29, 0.94)'
                          : 'rgba(15, 23, 42, 0.94)',
                  border: `1px solid ${
                    expressStatus.state === 'saved'
                      ? 'rgba(52, 211, 153, 0.55)'
                      : expressStatus.state === 'duplicate'
                        ? 'rgba(251, 191, 36, 0.55)'
                        : expressStatus.state === 'error'
                          ? 'rgba(248, 113, 113, 0.55)'
                          : 'rgba(129, 140, 248, 0.5)'
                  }`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.48rem', minWidth: 0, flex: 1 }}>
                  {expressStatus.state === 'processing' ? (
                    <Loader2 size={16} color="#a5b4fc" className="spin" style={{ flexShrink: 0 }} />
                  ) : expressStatus.state === 'saved' ? (
                    <CheckCircle2 size={17} color="#34d399" style={{ flexShrink: 0 }} />
                  ) : (
                    <AlertCircle size={16} color={expressStatus.state === 'duplicate' ? '#fbbf24' : '#f87171'} style={{ flexShrink: 0 }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {expressStatus.title}
                      {typeof expressStatus.note20 === 'number' && (
                        <span style={{ marginLeft: 6, padding: '1px 6px', borderRadius: 99, background: 'rgba(16,185,129,0.28)', color: '#6ee7b7', fontSize: '0.72rem' }}>
                          {expressStatus.note20.toFixed(2)}/20
                        </span>
                      )}
                    </div>
                    {expressStatus.subtitle && (
                      <div style={{ fontSize: '0.66rem', color: 'rgba(255,255,255,0.82)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {expressStatus.subtitle}
                      </div>
                    )}
                  </div>
                </div>

                {expressStatus.state === 'saved' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    {onInspectLastExpress && (
                      <button
                        type="button"
                        onClick={onInspectLastExpress}
                        style={{
                          padding: '0.28rem 0.55rem',
                          borderRadius: 7,
                          border: '1px solid rgba(255,255,255,0.25)',
                          background: 'rgba(255,255,255,0.12)',
                          color: '#fff',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Voir
                      </button>
                    )}
                    {onUndoLastExpress && (
                      <button
                        type="button"
                        onClick={onUndoLastExpress}
                        style={{
                          padding: '0.28rem 0.5rem',
                          borderRadius: 7,
                          border: '1px solid rgba(248,113,113,0.45)',
                          background: 'rgba(239,68,68,0.22)',
                          color: '#fecaca',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Slim Combined Strip: Micro-Telemetry + Hardware Zoom Pills */}
            <div
              style={{
                width: '100%',
                maxWidth: 390,
                display: 'flex',
                alignItems: 'center',
                justifyContent: zoomCaps ? 'space-between' : 'center',
                gap: '0.45rem',
              }}
            >
              {renderTelemetryPills()}

              {zoomCaps && (
                <div
                  style={{
                    display: 'inline-flex',
                    gap: 2,
                    padding: 2,
                    borderRadius: 99,
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    flexShrink: 0,
                  }}
                >
                  {[1, 1.5, 2]
                    .filter((z) => z >= zoomCaps.min && z <= zoomCaps.max + 0.05)
                    .map((z) => {
                      const active = Math.abs(zoomLevel - z) < 0.2;
                      return (
                        <button
                          key={z}
                          type="button"
                          onClick={() => handleSetZoom(z)}
                          style={{
                            padding: '0.16rem 0.48rem',
                            borderRadius: 99,
                            border: 'none',
                            background: active ? '#fff' : 'transparent',
                            color: active ? '#0f172a' : 'rgba(255,255,255,0.78)',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                          }}
                        >
                          {z}x
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Balanced 3-Column Bottom Row: [Gallery] — [Shutter + Countdown Ring] — [Torch + Flip] */}
            <div style={{ width: '100%', maxWidth: 360, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
              {/* Left: Upload from Gallery */}
              <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={onCancel}
                  title="Importer depuis la galerie"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Upload size={18} />
                </button>
              </div>

              {/* Center: Tactile Shutter with Live Circular Auto-Capture Progress Ring */}
              <button
                type="button"
                onClick={captureHighRes}
                disabled={scannerStatus === 'capturing'}
                aria-label="Capturer la feuille OMR"
                style={{
                  position: 'relative',
                  width: 72,
                  height: 72,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <svg width="72" height="72" viewBox="0 0 72 72" style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
                  <circle cx="36" cy="36" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="3.5" />
                  {stabilityProgress > 0 && (
                    <circle
                      cx="36"
                      cy="36"
                      r={ringRadius}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCirc}
                      strokeDashoffset={ringOffset}
                      style={{ transition: 'stroke-dashoffset 0.12s linear' }}
                    />
                  )}
                </svg>
                <div
                  style={{
                    width: 54,
                    height: 54,
                    borderRadius: '50%',
                    background:
                      scannerStatus === 'capturing'
                        ? '#10b981'
                        : cornersCount >= 4 && isFlat && isSharp
                          ? '#ecfdf5'
                          : '#fff',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'transform 0.12s ease, background 0.2s ease',
                  }}
                >
                  {scannerStatus === 'capturing' && <Loader2 size={22} color="#fff" className="spin" />}
                </div>
              </button>

              {/* Right: Torch + Camera Flip */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8 }}>
                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    aria-label="Activer/désactiver le flash"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      border: `1px solid ${torchOn ? '#fde047' : 'rgba(255,255,255,0.2)'}`,
                      background: torchOn ? 'rgba(234, 179, 8, 0.35)' : 'rgba(255, 255, 255, 0.08)',
                      color: torchOn ? '#fef08a' : '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    {torchOn ? <Zap size={18} /> : <ZapOff size={18} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  aria-label="Changer de caméra"
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <SwitchCamera size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>

        <style>{`
          @keyframes mobileScanLaser {
            0% { top: 4%; opacity: 0.35; }
            50% { top: 94%; opacity: 1; }
            100% { top: 4%; opacity: 0.35; }
          }
          @keyframes focusPulse {
            0% { transform: scale(1.25); opacity: 1; }
            60% { transform: scale(0.95); opacity: 0.9; }
            100% { transform: scale(1); opacity: 0; }
          }
        `}</style>
      </div>,
      document.body
    );
  }

  // ── Desktop Pro Vision Viewfinder (3-Zone Parity + Pixel-True 3D AR Wireframe) ──
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem', width: '100%' }}>
      <div
        ref={containerRef}
        onClick={handleTapToFocus}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '580px',
          aspectRatio: '3 / 4',
          maxHeight: '76vh',
          background: '#05070c',
          borderRadius: '20px',
          overflow: 'hidden',
          border: `2px solid ${cornersCount >= 4 && isFlat && isSharp ? '#10b981' : 'var(--border)'}`,
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
          cursor: 'crosshair',
          display: 'flex',
          flexDirection: 'column',
          color: '#fff',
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

        <div
          style={{
            position: 'relative',
            zIndex: 8,
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            pointerEvents: 'none',
          }}
        >
          {/* Desktop Top Command Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              flexShrink: 0,
              pointerEvents: 'auto',
              padding: '0.6rem 0.75rem',
              background: 'rgba(5, 7, 12, 0.8)',
              backdropFilter: 'blur(10px)',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.34rem 0.75rem',
                borderRadius: 99,
                background:
                  stabilityProgress > 0
                    ? 'rgba(16,185,129,0.9)'
                    : cornersCount >= 4 && !isFlat
                      ? 'rgba(217,119,6,0.88)'
                      : 'rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: '0.75rem',
                fontWeight: 700,
                minWidth: 0,
              }}
            >
              {cornersCount >= 4 && isFlat && isSharp ? <CheckCircle2 size={14} /> : <Focus size={14} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{coachHint}</span>
            </div>

            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {typeof onToggleExpressMode === 'function' && (
                <button
                  type="button"
                  onClick={onToggleExpressMode}
                  style={{
                    padding: '0.32rem 0.65rem',
                    borderRadius: 99,
                    border: `1px solid ${expressMode ? 'rgba(16,185,129,0.7)' : 'rgba(255,255,255,0.2)'}`,
                    background: expressMode ? 'rgba(16,185,129,0.85)' : 'rgba(255,255,255,0.08)',
                    color: '#fff',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Zap size={12} />
                  {expressMode ? 'Express ON' : 'Express'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoCapture((v) => !v)}
                style={{
                  padding: '0.32rem 0.65rem',
                  borderRadius: 99,
                  border: `1px solid ${autoCapture ? 'rgba(16,185,129,0.6)' : 'rgba(255,255,255,0.2)'}`,
                  background: autoCapture ? 'rgba(16,185,129,0.24)' : 'rgba(255,255,255,0.08)',
                  color: autoCapture ? '#6ee7b7' : '#fff',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {autoCapture ? <Sparkles size={12} /> : <Hand size={12} />}
                {autoCapture ? 'Auto' : 'Manuel'}
              </button>
              <button
                type="button"
                onClick={handleFlipCamera}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <SwitchCamera size={14} />
              </button>
            </div>
          </div>

          {/* Desktop Center True-Scale A4 Blueprint Guide */}
          <div
            ref={guideZoneRef}
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              pointerEvents: 'none',
            }}
          >
            {renderA4BlueprintGuide()}
          </div>

          {/* Desktop Bottom Control Dock */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              flexShrink: 0,
              pointerEvents: 'auto',
              padding: '0.6rem 0.85rem 0.75rem',
              background: 'rgba(5, 7, 12, 0.84)',
              backdropFilter: 'blur(12px)',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {expressStatus && (
              <div
                style={{
                  width: '100%',
                  maxWidth: 460,
                  padding: '0.52rem 0.8rem',
                  borderRadius: 12,
                  background:
                    expressStatus.state === 'saved'
                      ? 'rgba(6, 78, 59, 0.94)'
                      : expressStatus.state === 'duplicate'
                        ? 'rgba(120, 53, 15, 0.94)'
                        : expressStatus.state === 'error'
                          ? 'rgba(127, 29, 29, 0.94)'
                          : 'rgba(15, 23, 42, 0.92)',
                  border: '1px solid rgba(255,255,255,0.18)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: '0.76rem',
                  fontWeight: 700,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {expressStatus.title}
                  {typeof expressStatus.note20 === 'number' ? ` — ${expressStatus.note20.toFixed(2)}/20` : ''}
                  {expressStatus.subtitle ? ` · ${expressStatus.subtitle}` : ''}
                </span>
                {expressStatus.state === 'saved' && (
                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    {onInspectLastExpress && (
                      <button
                        type="button"
                        onClick={onInspectLastExpress}
                        style={{
                          padding: '0.24rem 0.55rem',
                          borderRadius: 7,
                          border: '1px solid rgba(255,255,255,0.28)',
                          background: 'rgba(255,255,255,0.12)',
                          color: '#fff',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Voir
                      </button>
                    )}
                    {onUndoLastExpress && (
                      <button
                        type="button"
                        onClick={onUndoLastExpress}
                        style={{
                          padding: '0.24rem 0.55rem',
                          borderRadius: 7,
                          border: '1px solid rgba(248,113,113,0.45)',
                          background: 'rgba(239,68,68,0.22)',
                          color: '#fecaca',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              {renderTelemetryPills()}
              <button
                type="button"
                onClick={captureHighRes}
                disabled={scannerStatus === 'capturing'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '0.54rem 1.15rem',
                  borderRadius: 99,
                  border: 'none',
                  background: 'linear-gradient(135deg, #059669, #4f46e5)',
                  color: '#fff',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  boxShadow: '0 6px 20px rgba(15, 23, 42, 0.45)',
                }}
              >
                {scannerStatus === 'capturing' ? <Loader2 size={15} className="spin" /> : <Camera size={15} />}
                <span>{scannerStatus === 'capturing' ? 'Capture…' : 'Capturer'}</span>
              </button>
            </div>
          </div>
        </div>

        <style>{`
          @keyframes mobileScanLaser {
            0% { top: 4%; opacity: 0.35; }
            50% { top: 94%; opacity: 1; }
            100% { top: 4%; opacity: 0.35; }
          }
        `}</style>
      </div>
    </div>
  );
}
