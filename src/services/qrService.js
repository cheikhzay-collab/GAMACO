// src/services/qrService.js
// Service client pour la gestion et la résolution des QR Codes intelligents (QR Studio)

import { localDb } from '../lib/localDbClient';
import { queryCache } from './queryCache';
import { getDefaultQrSettings, mergeQrSettings, saveQrSettingsCache } from '../utils/qrEngine';

const QR_SETTINGS_CACHE_KEY = 'config_qr_settings';
const QR_LINKS_CACHE_KEY = 'admin_qr_links';

const buildAuthHeaders = (extra = {}) => {
  const headers = { ...extra };
  try {
    const token = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('auth_token')
      : null;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch { /* ignore */ }
  return headers;
};

const qrAdminFetch = async (url, options = {}) => {
  const res = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
    headers: buildAuthHeaders({
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur HTTP ${res.status}`);
  }
  return data;
};

export const getQrSettingsConfig = async (options = {}) => {
  const { forceRefresh = false } = options;
  return queryCache.fetchWithCache(QR_SETTINGS_CACHE_KEY, async () => {
    try {
      const cfg = await localDb.get('/config', { fresh: forceRefresh });
      const merged = mergeQrSettings(cfg?.qr_settings || getDefaultQrSettings());
      saveQrSettingsCache(merged);
      return merged;
    } catch {
      return mergeQrSettings(getDefaultQrSettings());
    }
  }, {
    forceRefresh,
    staleTime: 1000 * 15,
    cacheTime: 1000 * 60 * 60
  });
};

export const saveQrSettingsConfig = async (settings) => {
  const merged = mergeQrSettings(settings);
  saveQrSettingsCache(merged);
  queryCache.invalidate(QR_SETTINGS_CACHE_KEY);
  const data = await qrAdminFetch('/api/admin/qr-settings', {
    method: 'POST',
    body: JSON.stringify(merged)
  });
  const finalSettings = mergeQrSettings(data.settings || merged);
  saveQrSettingsCache(finalSettings);
  return finalSettings;
};

export const getAdminQrLinks = async (options = {}) => {
  const { forceRefresh = false } = options;
  return queryCache.fetchWithCache(QR_LINKS_CACHE_KEY, async () => {
    const data = await qrAdminFetch('/api/admin/qr-links');
    if (data.settings) saveQrSettingsCache(data.settings);
    return data;
  }, {
    forceRefresh,
    staleTime: 1000 * 5,
    cacheTime: 1000 * 60 * 15
  });
};

export const upsertAdminQrLink = async (payload) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  return qrAdminFetch('/api/admin/qr-links', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
};

export const syncAllDocumentsQrLinks = async () => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  return qrAdminFetch('/api/admin/qr-sync-documents', {
    method: 'POST',
    body: JSON.stringify({})
  });
};

export const updateAdminQrLink = async (idOrCode, patch) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  const data = await qrAdminFetch(`/api/admin/qr-links/${encodeURIComponent(idOrCode)}`, {
    method: 'PUT',
    body: JSON.stringify(patch)
  });
  return data.link;
};

export const deleteAdminQrLink = async (idOrCode) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  await qrAdminFetch(`/api/admin/qr-links/${encodeURIComponent(idOrCode)}`, {
    method: 'DELETE'
  });
  return true;
};

/**
 * Récupère l'état du verrou maître (Document Master Lock) d'un DEVOIR PRIME / document
 * ainsi que le nombre de QR associés et les tentatives de scan bloquées pendant l'épreuve.
 */
export const getLessonQrLockStatus = async (lessonId) => {
  if (!lessonId) return null;
  return qrAdminFetch(`/api/admin/qr-links/lesson-lock/${encodeURIComponent(lessonId)}`);
};

/**
 * Applique atomiquement un verrou maître (locked / scheduled / pin / active)
 * à un document entier (devoir_prime_meta.qrLock + lien racine + tous les QR de questions).
 */
export const lockLessonQrLinks = async ({ lessonId, mode, unlockAt = '', pinCode = '', title = '', docType = 'devoir_prime', level = '' }) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  return qrAdminFetch('/api/admin/qr-links/lock-lesson', {
    method: 'POST',
    body: JSON.stringify({ lessonId, mode, unlockAt, pinCode, title, docType, level })
  });
};

export const migrateLegacyQrUrls = async () => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  queryCache.invalidate(QR_SETTINGS_CACHE_KEY);
  return qrAdminFetch('/api/admin/qr-migrate-legacy', {
    method: 'POST',
    body: JSON.stringify({})
  });
};

export const fetchPublicQrPayload = async (code, query = {}) => {
  const qs = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`/api/public/qr/${encodeURIComponent(code)}${suffix}`, {
    credentials: 'include',
    headers: buildAuthHeaders()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && !data.status) {
    throw new Error(data.error || 'Lien QR introuvable');
  }
  return data;
};

export const submitQrConfusedFeedback = async (code) => {
  const res = await fetch(`/api/public/qr/${encodeURIComponent(code)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  return res.ok;
};
