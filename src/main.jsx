import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/mobile-app.css'
import App from './App.jsx'
import { logError } from './services/logger'
import { queryCache } from './services/queryCache'
import { normalizeKatexPrintSvgs } from './utils/levelHelpers'

// ── Automatic Same-Origin Auth Header Attachment for /api/* ────────────────
// Ensures every API request across all services sends the HMAC Bearer token
// and HttpOnly session cookie seamlessly without duplicating header logic.
if (typeof window !== 'undefined' && typeof window.fetch === 'function' && !window.__gamacoAuthFetchPatched) {
  window.__gamacoAuthFetchPatched = true;
  const _origFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    try {
      const url = typeof input === 'string' ? input : (input?.url || '');
      const isSameOriginApi =
        url.startsWith('/api/') ||
        url.startsWith(`${window.location.origin}/api/`);
      if (isSameOriginApi) {
        const token = localStorage.getItem('auth_token');
        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        if (token && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return _origFetch(input, {
          cache: init?.cache || 'no-store',
          ...init,
          credentials: init?.credentials || 'same-origin',
          headers,
        });
      }
    } catch (_) {}
    return _origFetch(input, init);
  };
}

// ── Stale Build / Chunk Mismatch Self-Recovery (preserves auth session) ────
const isChunkOrModuleError = (msg) => {
  const s = String(msg || '');
  return (
    s.includes('ChunkLoadError') ||
    s.includes('Failed to fetch dynamically imported module') ||
    s.includes('Importing a module script failed') ||
    s.includes('error loading dynamically imported module') ||
    s.includes('Unable to preload CSS') ||
    (s.includes('MIME type') && s.includes('text/html'))
  );
};

let staleRecoveryRunning = false;
const recoverFromStaleBuild = async (reason = 'update') => {
  if (typeof window === 'undefined' || staleRecoveryRunning) return;
  staleRecoveryRunning = true;
  try {
    const now = Date.now();
    const lastTs = Number(sessionStorage.getItem('gamaco_stale_reload_ts') || '0');
    if (now - lastTs < 15_000) {
      return;
    }
    sessionStorage.setItem('gamaco_stale_reload_ts', String(now));
    console.warn(`[PWA] Recovering from stale bundle (${reason}) — clearing asset caches without touching login...`);

    if ('caches' in window) {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => {})));
    }
    await queryCache.clearAll().catch(() => {});
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      } else if (reg) {
        await reg.update().catch(() => {});
      }
    }
    window.location.reload();
  } catch {
    window.location.reload();
  }
};

// ── Build-Change Cache Invalidator (wipes stale IDB/local query cache on deploy) ─
try {
  // eslint-disable-next-line no-undef
  const currentBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? String(__APP_BUILD_ID__) : '';
  if (currentBuildId) {
    const prevBuildId = localStorage.getItem('gamaco_build_id');
    if (prevBuildId && prevBuildId !== currentBuildId) {
      localStorage.setItem('gamaco_build_id', currentBuildId);
      queryCache.clearAll().catch(() => {});
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('lconq_lesson_')) {
          localStorage.removeItem(k);
        }
      }
    } else if (!prevBuildId) {
      localStorage.setItem('gamaco_build_id', currentBuildId);
    }
  }
} catch (_) {}

// ── Global Error & Preload Recovery Listeners ──────────────────────────────
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  recoverFromStaleBuild('vite:preloadError');
});

window.addEventListener('error', (event) => {
  const errorObj = event.error || new Error(event.message || 'Global Window Error');
  if (isChunkOrModuleError(errorObj?.message || event.message)) {
    recoverFromStaleBuild('window-error');
    return;
  }
  logError(errorObj);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const errorObj = reason instanceof Error
    ? reason
    : new Error(reason ? String(reason) : 'Unhandled Promise Rejection');
  if (isChunkOrModuleError(errorObj?.message)) {
    event.preventDefault();
    recoverFromStaleBuild('unhandledrejection');
    return;
  }
  logError(errorObj);
});

// ── Cache Warm-up (non-blocking) ───────────────────────────────────────────
// Pre-populate memory cache from IndexedDB before first render.
// This ensures 0ms reads for frequently accessed data on app startup.
queryCache.warmUp([
  'classes_all',
  'lessons_all',
  'users_all',
  'school_config',
]).then(() => {
  // After warm-up, evict stale entries in background (runs once per session)
  return queryCache.evictExpired();
}).catch(() => {
  // Non-critical — ignore if IndexedDB is unavailable
});

// ── Mount React ────────────────────────────────────────────────────────────
const root = createRoot(document.getElementById('root'));
root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// ── Hide Splash Screen once React has mounted ──────────────────────────────
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    if (typeof window.__hideSplash === 'function') {
      window.__hideSplash();
    }
  });
});

// ── Global KaTeX Print SVG Guard ───────────────────────────────────────────
if (typeof window !== 'undefined') {
  window.addEventListener('beforeprint', () => {
    normalizeKatexPrintSvgs(document);
  });
}

// ── Auto-reload cleanly on Service Worker update & check on mobile resume ──
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let swReloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloading) return;
    const now = Date.now();
    const lastTs = Number(sessionStorage.getItem('gamaco_stale_reload_ts') || '0');
    if (now - lastTs < 10_000) return;
    swReloading = true;
    sessionStorage.setItem('gamaco_stale_reload_ts', String(now));
    window.location.reload();
  });

  let lastSwCheckTs = 0;
  const checkForSwUpdate = () => {
    const now = Date.now();
    if (now - lastSwCheckTs < 25_000) return;
    lastSwCheckTs = now;
    navigator.serviceWorker.getRegistration()
      .then((reg) => {
        if (!reg) return;
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        else reg.update().catch(() => {});
      })
      .catch(() => {});
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForSwUpdate();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) checkForSwUpdate();
  });
}
