// src/lib/localDbClient.js
// Client API wrapper for communicating with the API backend.

const getBaseUrl = () => '/api';
const getPingUrl = () => '/ping';

const PROBE_TIMEOUT_MS = 2500;
const REQUEST_TIMEOUT_MS = 15000;
const AI_REQUEST_TIMEOUT_MS = 120000;
const OFFLINE_COOLDOWN_MS = 5000;
const GET_CACHE_TTL_MS = 2000;

let companionAvailable = null;
let companionUnavailableUntil = 0;
let companionProbe = null;
const inFlightGets = new Map();
const getCache = new Map();

// Immediately clear offline cooldown when mobile app wakes up or regains connectivity
if (typeof window !== 'undefined') {
  const resetTransportState = () => {
    companionAvailable = null;
    companionUnavailableUntil = 0;
    getCache.clear();
  };
  window.addEventListener('online', resetTransportState);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) resetTransportState();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resetTransportState();
  });
}

const unavailableError = () => {
  const error = new Error('Database API server unavailable');
  error.code = 'API_UNAVAILABLE';
  return error;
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

  const { timeoutMs: customTimeoutMs, ...fetchOptions } = options;
  const isAiEndpoint = endpoint.startsWith('/gemini/') || endpoint.startsWith('/openai/');
  const isGetMethod = !fetchOptions.method || fetchOptions.method.toUpperCase() === 'GET';
  const effectiveTimeoutMs = Number(customTimeoutMs) > 0
    ? Number(customTimeoutMs)
    : (isAiEndpoint ? AI_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS);

  const controller = new AbortController();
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
    clearTimeout(timeoutId);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && response.status === 200) {
      // Static-only host or deploy-restart window returned HTML instead of API JSON
      if (isGetMethod && !retried) {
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
      const httpErr = new Error(errBody.error || `HTTP error! status: ${response.status}`);
      httpErr.status = response.status;
      throw httpErr;
    }
    return await response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.code === 'API_UNAVAILABLE') throw error;
    const isTransientNetErr = !isAiEndpoint && (error.name === 'AbortError' || error.name === 'TypeError' || error.name === 'TimeoutError');
    if (isTransientNetErr && isGetMethod && !retried) {
      await new Promise((r) => setTimeout(r, 350));
      if (await probeCompanion(true)) {
        return request(endpoint, options, true);
      }
    }
    if (!isAiEndpoint && (error.name === 'AbortError' || error.name === 'TypeError' || error.name === 'TimeoutError')) {
      companionAvailable = false;
      companionUnavailableUntil = Date.now() + OFFLINE_COOLDOWN_MS;
    } else if (error.code !== 'COMPANION_UNAVAILABLE') {
      console.warn(`[LocalDB Client] Request to ${endpoint} failed:`, error.message);
    }
    throw error;
  }
};

const get = (endpoint, { fresh = false } = {}) => {
  if (!fresh) {
    const cached = getCache.get(endpoint);
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);

    const pending = inFlightGets.get(endpoint);
    if (pending) return pending;
  }

  const getRequest = request(endpoint, { method: 'GET' })
    .then((value) => {
      getCache.set(endpoint, { value, expiresAt: Date.now() + GET_CACHE_TTL_MS });
      return value;
    })
    .finally(() => {
      inFlightGets.delete(endpoint);
    });

  if (!fresh) {
    inFlightGets.set(endpoint, getRequest);
  }
  return getRequest;
};

const mutate = async (endpoint, options) => {
  const result = await request(endpoint, options);
  getCache.clear();
  return result;
};

export const localDb = {
  get,
  post: (endpoint, body, options = {}) => mutate(endpoint, { ...options, method: 'POST', body: JSON.stringify(body) }),
  put: (endpoint, body, options = {}) => mutate(endpoint, { ...options, method: 'PUT', body: JSON.stringify(body) }),
  delete: (endpoint, id) => mutate(`${endpoint}?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
};

export default localDb;
