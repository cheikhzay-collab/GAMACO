// src/services/qrService.js
// Service client pour la gestion et la résolution des QR Codes intelligents (QR Studio)

import { localDb } from '../lib/localDbClient';
import { queryCache } from '../utils/queryCache';
import { getDefaultQrSettings, mergeQrSettings, saveQrSettingsCache } from '../utils/qrEngine';

const QR_SETTINGS_CACHE_KEY = 'config_qr_settings';
const QR_LINKS_CACHE_KEY = 'admin_qr_links';

export const getQrSettingsConfig = async (options = {}) => {
  const { forceRefresh = false } = options;
  return queryCache.fetchWithCache(QR_SETTINGS_CACHE_KEY, async () => {
    try {
      const cfg = await localDb.config.getAll();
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
  const res = await fetch('/api/admin/qr-settings', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(merged)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de la sauvegarde des paramètres QR');
  return data.settings || merged;
};

export const getAdminQrLinks = async (options = {}) => {
  const { forceRefresh = false } = options;
  return queryCache.fetchWithCache(QR_LINKS_CACHE_KEY, async () => {
    const res = await fetch('/api/admin/qr-links', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Erreur de chargement des liens QR');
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
  const res = await fetch('/api/admin/qr-links', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de l’enregistrement du lien QR');
  return data;
};

export const updateAdminQrLink = async (idOrCode, patch) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  const res = await fetch(`/api/admin/qr-links/${encodeURIComponent(idOrCode)}`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de la mise à jour');
  return data.link;
};

export const deleteAdminQrLink = async (idOrCode) => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  const res = await fetch(`/api/admin/qr-links/${encodeURIComponent(idOrCode)}`, {
    method: 'DELETE',
    credentials: 'include'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de la suppression');
  return true;
};

export const migrateLegacyQrUrls = async () => {
  queryCache.invalidate(QR_LINKS_CACHE_KEY);
  queryCache.invalidate(QR_SETTINGS_CACHE_KEY);
  const res = await fetch('/api/admin/qr-migrate-legacy', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Erreur lors de la migration');
  return data;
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
    credentials: 'include'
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
