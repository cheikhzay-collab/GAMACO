// src/utils/tactileFeedback.js
// Zero-latency Haptics (Android Vibration API) + Synthetic Tactile Audio (Web Audio API for iOS/Android/Desktop).
// Zero external MP3 files, works 100% offline, auto-unlocks AudioContext on first user gesture.

const LS_MODE_KEY = 'lconq_tactile_mode_v1';

export const TACTILE_MODES = [
  { id: 'both', label: 'Son + Vibreur', short: 'Son+Vib', sound: true, haptic: true },
  { id: 'haptic', label: 'Vibreur seul', short: 'Vibreur', sound: false, haptic: true },
  { id: 'sound', label: 'Son seul', short: 'Son', sound: true, haptic: false },
  { id: 'silent', label: 'Silencieux', short: 'Muet', sound: false, haptic: false },
];

let _cachedMode = null;
let _audioCtx = null;

export function getTactileMode() {
  if (_cachedMode) return _cachedMode;
  if (typeof window === 'undefined' || !window.localStorage) return 'both';
  try {
    const saved = window.localStorage.getItem(LS_MODE_KEY);
    if (TACTILE_MODES.some((m) => m.id === saved)) {
      _cachedMode = saved;
      return saved;
    }
  } catch { /* ignore */ }
  return 'both';
}

export function setTactileMode(modeId) {
  const valid = TACTILE_MODES.some((m) => m.id === modeId) ? modeId : 'both';
  _cachedMode = valid;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LS_MODE_KEY, valid);
    } catch { /* ignore */ }
  }
  return valid;
}

export function cycleTactileMode() {
  const cur = getTactileMode();
  const idx = TACTILE_MODES.findIndex((m) => m.id === cur);
  const next = TACTILE_MODES[(idx + 1) % TACTILE_MODES.length];
  setTactileMode(next.id);
  return next;
}

export function getTactileModeMeta(modeId) {
  const id = modeId || getTactileMode();
  return TACTILE_MODES.find((m) => m.id === id) || TACTILE_MODES[0];
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!_audioCtx) {
    try {
      _audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (_audioCtx.state === 'suspended') {
    _audioCtx.resume().catch(() => {});
  }
  return _audioCtx;
}

export function unlockTactileAudio() {
  getAudioContext();
}

function scheduleTone(ctx, { freqStart, freqEnd, duration, delay = 0, gainPeak = 0.08, type = 'sine' }) {
  try {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.006, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch { /* ignore */ }
}

const HAPTIC_PATTERNS = {
  digit: 12,
  decimal: 18,
  nav: 9,
  clear: [14, 22, 14],
  absent: [22, 30, 22],
  save: [14, 26, 30],
  error: [42, 32, 42],
  complete: [18, 35, 18, 35, 55],
};

function triggerVibration(pattern) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch { /* ignore */ }
}

/**
 * Plays a distinct tactile haptic + soft synthetic sound cue for mobile/desktop keypad interactions.
 * @param {'digit'|'decimal'|'nav'|'clear'|'absent'|'save'|'error'|'complete'} type
 * @param {string} [overrideMode]
 */
export function playTactile(type = 'digit', overrideMode) {
  const meta = getTactileModeMeta(overrideMode);
  if (!meta.sound && !meta.haptic) return;

  if (meta.haptic && HAPTIC_PATTERNS[type]) {
    triggerVibration(HAPTIC_PATTERNS[type]);
  }

  if (!meta.sound) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (type) {
    case 'digit':
      scheduleTone(ctx, { freqStart: 540, freqEnd: 340, duration: 0.028, gainPeak: 0.075, type: 'triangle' });
      break;
    case 'decimal':
      scheduleTone(ctx, { freqStart: 760, freqEnd: 940, duration: 0.036, gainPeak: 0.07, type: 'sine' });
      break;
    case 'nav':
      scheduleTone(ctx, { freqStart: 430, freqEnd: 490, duration: 0.022, gainPeak: 0.05, type: 'sine' });
      break;
    case 'clear':
      scheduleTone(ctx, { freqStart: 350, freqEnd: 175, duration: 0.048, gainPeak: 0.075, type: 'triangle' });
      break;
    case 'absent':
      scheduleTone(ctx, { freqStart: 420, freqEnd: 330, duration: 0.055, gainPeak: 0.07, type: 'triangle' });
      scheduleTone(ctx, { freqStart: 330, freqEnd: 290, duration: 0.06, delay: 0.055, gainPeak: 0.06, type: 'sine' });
      break;
    case 'save':
      scheduleTone(ctx, { freqStart: 587.33, freqEnd: 587.33, duration: 0.055, gainPeak: 0.07, type: 'sine' });
      scheduleTone(ctx, { freqStart: 880, freqEnd: 880, duration: 0.085, delay: 0.048, gainPeak: 0.075, type: 'sine' });
      break;
    case 'error':
      scheduleTone(ctx, { freqStart: 195, freqEnd: 135, duration: 0.07, gainPeak: 0.095, type: 'triangle' });
      scheduleTone(ctx, { freqStart: 170, freqEnd: 115, duration: 0.085, delay: 0.075, gainPeak: 0.095, type: 'triangle' });
      break;
    case 'complete':
      scheduleTone(ctx, { freqStart: 523.25, freqEnd: 523.25, duration: 0.07, gainPeak: 0.075, type: 'sine' });
      scheduleTone(ctx, { freqStart: 659.25, freqEnd: 659.25, duration: 0.07, delay: 0.065, gainPeak: 0.075, type: 'sine' });
      scheduleTone(ctx, { freqStart: 783.99, freqEnd: 783.99, duration: 0.08, delay: 0.13, gainPeak: 0.08, type: 'sine' });
      scheduleTone(ctx, { freqStart: 1046.5, freqEnd: 1046.5, duration: 0.14, delay: 0.2, gainPeak: 0.085, type: 'sine' });
      break;
    default:
      scheduleTone(ctx, { freqStart: 500, freqEnd: 350, duration: 0.026, gainPeak: 0.06, type: 'triangle' });
  }
}
