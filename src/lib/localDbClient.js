// src/lib/localDbClient.js
// Client API wrapper for communicating with the API backend.
// Hardened for mobile reliability: full-body abort timeout, longer write/upload budgets,
// stale in-flight cleanup on app/tab resume, and 401 session-expired notification.

const getBaseUrl = () => '/api';
const getPingUrl = () => '/ping';

const PROBE_TIMEOUT_MS = 2500;
const REQUEST_TIMEOUT_MS = 18000;
const MUTATION_TIMEOUT_MS = 45000;
const AI_REQUEST_TIMEOUT_MS = 120000;
const OFFLINE_COOLDOWN_MS = 3500;
const GET_CACHE_TTL_MS = 2000;

let companionAvailable = null;
let companionUnavailableUntil = 0;
let companionProbe = null;
let lastAuthExpiredNotifyAt = 0;
const inFlightGets = new Map(); // endpoint -> { promise, startedAt, controller }
const getCache = new Map();

// Immediately recover transport & clear stale pre-sleep in-flight GETs when mobile resumes
if (typeof window !== 'undefined') {
  const resetTransportState = (abortStale = false) => {
    companionAvailable = null;
    companionUnavailableUntil = 0;
    getCache.clear();
    if (abortStale) {
      const now = Date.now();
      for (const [ep, entry] of inFlightGets.entries()) {
        if (!entry || (now - entry.startedAt) > 2500) {
          try { entry?.controller?.abort(); } catch {}
          inFlightGets.delete(ep);
        }
      }
    }
  };
  window.addEventListener('online', () => resetTransportState(true));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) resetTransportState(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resetTransportState(true);
  });
}

const unavailableError = () => {
  const error = new Error('Database API server unavailable');
  error.code = 'API_UNAVAILABLE';
  return error;
};

const notifyAuthExpiredIfNeeded = (endpoint) => {
  if (typeof window === 'undefined') return;
  if (String(endpoint || '').startsWith('/auth/')) return;
  const now = Date.now();
  if (now - lastAuthExpiredNotifyAt < 8000) return;
  lastAuthExpiredNotifyAt = now;
  try {
    window.dispatchEvent(new CustomEvent('gamaco:auth-expired', { detail: { endpoint } }));
  } catch {}
};

const probeCompanion = async (force = false) => {
  if (!force && companionAvailable === true) return true;
  if (!force && companionAvailable === false && Date.now() < companionUnavailableUntil) return false;
  if (companionProbe) return companionProbe;

  companionProbe = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      const response = await fetch(getPingUrl(), {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      companionAvailable = response.ok;
      if (!companionAvailable) companionUnavailableUntil = Date.now() + OFFLINE_COOLDOWN_MS;
      return companionAvailable;
    } catch {
      companionAvailable = false;
      companionUnavailableUntil = Date.now() + OFFLINE_COOLDOWN_MS;
      return false;
    } finally {
      clearTimeout(timeoutId);
      companionProbe = null;
    }
  })();

  return companionProbe;
};

const request = async (endpoint, options = {}, retried = false) => {
  // Fast-path: only block on /ping recovery probe when we recently detected offline state.
  if (companionAvailable === false) {
    if (Date.now() < companionUnavailableUntil) throw unavailableError();
    if (!(await probeCompanion(true))) throw unavailableError();
  }

  const url = `${getBaseUrl()}${endpoint}`;
  let authHeader = {};
  try {
    const token = localStorage.getItem('auth_token');
    if (token) authHeader = { Authorization: `Bearer ${token}` };
  } catch {}
  const headers = {
    'Content-Type': 'application/json',
    ...authHeader,
    ...(options.headers || {})
  };

  const { timeoutMs: customTimeoutMs, externalController, ...fetchOptions } = options;
  const methodUpper = (fetchOptions.method || 'GET').toUpperCase();
  const isAiEndpoint = endpoint.startsWith('/gemini/') || endpoint.startsWith('/openai/') || endpoint.startsWith('/deepseek/');
  const isGetMethod = methodUpper === 'GET';
  const isMutation = methodUpper === 'POST' || methodUpper === 'PUT' || methodUpper === 'DELETE';

  const effectiveTimeoutMs = Number(customTimeoutMs) > 0
    ? Number(customTimeoutMs)
    : (isAiEndpoint
        ? AI_REQUEST_TIMEOUT_MS
        : (isMutation ? MUTATION_TIMEOUT_MS : REQUEST_TIMEOUT_MS));

  const controller = externalController || new AbortController();
  const timeoutId = setTimeout(() => {
    try {
      controller.abort(new DOMException(`Request timeout after ${Math.round(effectiveTimeoutMs / 1000)}s`, 'TimeoutError'));
    } catch {
      controller.abort();
    }
  }, effectiveTimeoutMs);

  const config = {
    credentials: 'same-origin',
    cache: 'no-store',
    ...fetchOptions,
    headers,
    signal: controller.signal
  };

  try {
    const response = await fetch(url, config);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && response.status === 200) {
      if (isGetMethod && !retried) {
        clearTimeout(timeoutId);
        await new Promise((r) => setTimeout(r, 400));
        if (await probeCompanion(true)) {
          return request(endpoint, options, true);
        }
      }
      companionAvailable = false;
      companionUnavailableUntil = Date.now() + OFFLINE_COOLDOWN_MS;
      throw unavailableError();
    }
    companionAvailable = true;
    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      if (response.status === 401) {
        notifyAuthExpiredIfNeeded(endpoint);
      }
      const httpErr = new Error(errBody.error || `HTTP error! status: ${response.status}`);
      httpErr.status = response.status;
      throw httpErr;
    }
    // Keep AbortController active until body download & JSON parsing finish cleanly
    return await response.json();
  } catch (error) {
    if (error.code === 'API_UNAVAILABLE') throw error;
    const isTransientNetErr = !isAiEndpoint && (error.name === 'AbortError' || error.name === 'TypeError' || error.name === 'TimeoutError');
    if (isTransientNetErr && isGetMethod && !retried) {
      clearTimeout(timeoutId);
      await new Promise((r) => setTimeout(r, 350));
      if (await probeCompanion(true)) {
        return request(endpoint, options, true);
      }
    }
    // Only mark offline for GET/ping failures — never poison future GETs when a large POST upload times out!
    if (isGetMethod && !isAiEndpoint && (error.name === 'AbortError' || error.name === 'TypeError' || error.name === 'TimeoutError')) {
      companionAvailable = false;
      companionUnavailableUntil = Date.now() + OFFLINE_COOLDOWN_MS;
    } else if (error.code !== 'COMPANION_UNAVAILABLE') {
      console.warn(`[LocalDB Client] Request to ${endpoint} failed:`, error.message);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

const get = (endpoint, { fresh = false } = {}) => {
  const now = Date.now();
  if (!fresh) {
    const cached = getCache.get(endpoint);
    if (cached && cached.expiresAt > now) return Promise.resolve(cached.value);

    const pending = inFlightGets.get(endpoint);
    if (pending && (now - pending.startedAt) < REQUEST_TIMEOUT_MS) {
      return pending.promise;
    }
    if (pending) {
      try { pending.controller?.abort(); } catch {}
      inFlightGets.delete(endpoint);
    }
  }

  const controller = new AbortController();
  const startedAt = Date.now();
  const requestEndpoint = fresh
    ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}fresh=1&_t=${startedAt}`
    : endpoint;
  const getRequest = request(requestEndpoint, { method: 'GET', externalController: controller })
    .then((value) => {
      getCache.set(endpoint, { value, expiresAt: Date.now() + GET_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      const cur = inFlightGets.get(endpoint);
      if (cur && cur.startedAt === startedAt) {
        inFlightGets.delete(endpoint);
      }
    });

  if (!fresh) {
    inFlightGets.set(endpoint, { promise: getRequest, startedAt, controller });
  }
  return getRequest;
};

const mutate = async (endpoint, options) => {
  const result = await request(endpoint, options);
  getCache.clear();
  // Also abort/clear any overlapping in-flight GETs so post-mutation reads get fresh server state
  for (const [ep, entry] of inFlightGets.entries()) {
    try { entry?.controller?.abort(); } catch {}
    inFlightGets.delete(ep);
  }
  return result;
};

export const localDb = {
  get,
  post: (endpoint, body, options = {}) => mutate(endpoint, { ...options, method: 'POST', body: JSON.stringify(body) }),
  put: (endpoint, body, options = {}) => mutate(endpoint, { ...options, method: 'PUT', body: JSON.stringify(body) }),
  delete: (endpoint, id) => mutate(`${endpoint}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
};

export default localDb;
