// src/services/selfLearningService.js
// Gestion complète de la formation continue du professeur (التعلم الذاتي):
// Persistance MySQL (/api/self-learning) -> localStorage + Moteur IA unifié + Suivi de maîtrise.

import { localDb } from '../lib/localDbClient';

const LS_KEY = 'self_learning_notes';
const LS_MASTERY_KEY = 'self_learning_mastery_v1';
const MASTERY_RECORD_ID = '__mastery_map__';

// ─── LocalStorage helpers ────────────────────────────────────────────────────
function lsGetAll() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '[]');
  } catch {
    return [];
  }
}

function lsSave(notes) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(notes));
  } catch (_) {}
}

function lsGetMastery() {
  try {
    return JSON.parse(localStorage.getItem(LS_MASTERY_KEY) || '{}');
  } catch {
    return {};
  }
}

function lsSaveMastery(map) {
  try {
    localStorage.setItem(LS_MASTERY_KEY, JSON.stringify(map));
  } catch (_) {}
}

// ─── Public CRUD API ─────────────────────────────────────────────────────────

/**
 * Enregistre une nouvelle ressource d'auto-formation (résumé, exercices, quiz QCM, session coach).
 */
export async function saveSelfLearningNote(data) {
  const note = {
    id: crypto.randomUUID?.() || `sl_${Date.now().toString(36)}`,
    isFavorite: false,
    ...data,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // 1. Server MySQL + JSON persistence
  try {
    const res = await localDb.post('/self-learning', note);
    if (res?.note) {
      const merged = res.note;
      const all = lsGetAll().filter((n) => n.id !== merged.id);
      all.unshift(merged);
      lsSave(all);
      return merged;
    }
  } catch (e) {
    console.warn('[selfLearningService] Server save failed, checking fallbacks:', e?.message || e);
  }

  // 2. LocalStorage fallback
  const all = lsGetAll().filter((n) => n.id !== note.id);
  all.unshift(note);
  lsSave(all);
  return note;
}

/**
 * Récupère toutes les notes sauvegardées (hors carte de maîtrise interne).
 */
export async function getSelfLearningNotes(filters = {}) {
  const applyFilters = (list) => {
    let items = (list || []).filter((n) => n && n.id !== MASTERY_RECORD_ID && n.type !== 'mastery_map');
    if (filters.type) items = items.filter((n) => n.type === filters.type);
    if (filters.cycle) items = items.filter((n) => n.cycle === filters.cycle);
    if (filters.module) items = items.filter((n) => n.module === filters.module);
    return items.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  };

  // 1. Server MySQL + JSON
  try {
    const serverList = await localDb.get('/self-learning');
    if (Array.isArray(serverList)) {
      const cleanNotes = serverList.filter((n) => n && n.id !== MASTERY_RECORD_ID && n.type !== 'mastery_map');
      const localList = lsGetAll().filter((n) => n && n.id !== MASTERY_RECORD_ID);
      if (cleanNotes.length > 0) {
        lsSave(cleanNotes);
        return applyFilters(cleanNotes);
      }
      if (localList.length > 0) {
        return applyFilters(localList);
      }
      return [];
    }
  } catch (_) {}

  return applyFilters(lsGetAll());
}

/**
 * Supprime une note par ID.
 */
export async function deleteSelfLearningNote(id) {
  if (!id) return false;
  try {
    await localDb.delete('/self-learning', id);
  } catch (_) {}

  lsSave(lsGetAll().filter((n) => n.id !== id));
  return true;
}

/**
 * Met à jour une note (ex: favoris, contenu édité, titre).
 */
export async function updateSelfLearningNote(id, patch) {
  if (!id) return null;
  const updated = { ...patch, updated_at: new Date().toISOString() };

  try {
    const res = await localDb.put(`/self-learning/${encodeURIComponent(id)}`, updated);
    if (res?.note) {
      const all = lsGetAll();
      const idx = all.findIndex((n) => n.id === id);
      if (idx !== -1) all[idx] = res.note;
      else all.unshift(res.note);
      lsSave(all);
      return res.note;
    }
  } catch (_) {}

  const all = lsGetAll();
  const idx = all.findIndex((n) => n.id === id);
  if (idx !== -1) {
    all[idx] = { ...all[idx], ...updated };
    lsSave(all);
    return all[idx];
  }
  return null;
}

// ─── Curriculum Mastery Progress Tracking ────────────────────────────────────

export async function getSelfLearningMastery() {
  const localMap = lsGetMastery();
  try {
    const serverList = await localDb.get('/self-learning');
    if (Array.isArray(serverList)) {
      const rec = serverList.find((x) => x.id === MASTERY_RECORD_ID || x.type === 'mastery_map');
      if (rec?.mastery && typeof rec.mastery === 'object') {
        const merged = { ...localMap, ...rec.mastery };
        lsSaveMastery(merged);
        return merged;
      }
    }
  } catch (_) {}
  return localMap;
}

export async function updateTopicMastery(topicKey, patch) {
  if (!topicKey) return {};
  const current = await getSelfLearningMastery();
  const prevEntry = current[topicKey] || { status: 'not_started' };
  const nextEntry = {
    ...prevEntry,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  const nextMap = { ...current, [topicKey]: nextEntry };
  lsSaveMastery(nextMap);

  localDb
    .post('/self-learning', {
      id: MASTERY_RECORD_ID,
      type: 'mastery_map',
      cycle: 'ALL',
      module: 'Progression',
      topic: 'Mastery Map',
      mastery: nextMap,
    })
    .catch(() => {});

  return nextMap;
}

// ─── Unified AI Execution Helper ─────────────────────────────────────────────

/**
 * Exécute une génération IA Gemini fiable via le proxy sécurisé du serveur (`/api/gemini/generate`,
 * qui résout automatiquement la clé serveur, Paramètres DB, ou clé locale), avec fallback direct.
 */
export async function callSelfLearningAI({
  systemPrompt = '',
  userPrompt = '',
  contents = null,
  temperature = 0.35,
  maxOutputTokens = 8192,
  responseMimeType = undefined,
}) {
  const ls = (k) => (typeof window !== 'undefined' ? (localStorage.getItem(k) || '').trim() : '');
  const clientKey = ls('geminiApiKey') || ls('gemini_api_key');

  let preferredModel = ls('geminiModel');
  const legacyBad = ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-latest', '3.7', '3.5', 'gemini-1.5-flash', 'gemini-1.5-pro'];
  if (!preferredModel || legacyBad.includes(preferredModel)) {
    preferredModel = 'gemini-2.5-flash';
  }

  const finalContents = Array.isArray(contents) && contents.length > 0
    ? contents
    : [
        {
          role: 'user',
          parts: [{ text: userPrompt }],
        },
      ];

  const systemInstruction = systemPrompt
    ? { parts: [{ text: systemPrompt }] }
    : undefined;

  const generationConfig = {
    temperature,
    maxOutputTokens,
    ...(responseMimeType ? { responseMimeType } : {}),
  };

  const formatAiError = (err) => {
    const rawMsg = String(err?.message || err || '');
    if (
      err?.name === 'AbortError' ||
      err?.name === 'TimeoutError' ||
      /aborted|timeout/i.test(rawMsg)
    ) {
      return 'La génération IA a dépassé le délai d’attente. Réessayez ou réduisez la longueur demandée.';
    }
    return rawMsg;
  };

  // 1. Primary path for text prompts: unified multi-provider /api/ai/solve
  // Automatically cascades across DeepSeek, Gemini, OpenAI & Claude using server/DB/local keys!
  let proxyErrMsg = '';
  const isPureText = !Array.isArray(contents) || contents.length === 0;
  if (isPureText && userPrompt) {
    try {
      const preferredProvider = ls('aiProvider') || ls('ai_provider') || 'deepseek';
      const deepseekKey = ls('deepseekApiKey') || ls('deepseek_api_key');
      const openaiKey = ls('openaiApiKey') || ls('openai_api_key');
      const claudeKey = ls('claudeApiKey') || ls('claude_api_key');
      const solveRes = await localDb.post(
        '/ai/solve',
        {
          provider: preferredProvider,
          model: preferredModel,
          customSystemPrompt: systemPrompt || undefined,
          customUserPrompt: userPrompt,
          isJsonMode: responseMimeType === 'application/json',
          language: /[\u0600-\u06FF]/.test(userPrompt) ? 'ar' : 'fr',
          ...(clientKey ? { geminiKey: clientKey } : {}),
          ...(deepseekKey ? { deepseekKey } : {}),
          ...(openaiKey ? { openaiKey } : {}),
          ...(claudeKey ? { claudeKey } : {}),
        },
        { timeoutMs: 120000 }
      );
      if (solveRes?.solution && String(solveRes.solution).trim()) {
        return String(solveRes.solution);
      }
    } catch (solveErr) {
      proxyErrMsg = formatAiError(solveErr);
    }
  }

  // 2. Multimodal / Gemini direct proxy fallback (/api/gemini/generate)
  try {
    const proxyData = await localDb.post(
      '/gemini/generate',
      {
        model: preferredModel,
        apiKey: clientKey || undefined,
        ...(systemInstruction ? { systemInstruction } : {}),
        contents: finalContents,
        generationConfig,
      },
      { timeoutMs: 120000 }
    );
    const parts = (proxyData?.data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
    const text = parts.map((p) => p.text || '').join('');
    if (text) return text;
    if (!proxyErrMsg) proxyErrMsg = 'Réponse IA vide reçue du serveur.';
  } catch (err) {
    if (!proxyErrMsg) proxyErrMsg = formatAiError(err);
  }

  // 2. Fallback direct client call if clientKey is available locally and proxy failed
  if (clientKey) {
    const directModels = Array.from(new Set([preferredModel, 'gemini-2.5-flash', 'gemini-2.5-pro']));
    for (const model of directModels) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(clientKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(systemInstruction ? { systemInstruction } : {}),
              contents: finalContents,
              generationConfig,
            }),
            signal: AbortSignal.timeout(120000),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const parts = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
          const text = parts.map((p) => p.text || '').join('');
          if (text) return text;
        }
      } catch (directErr) {
        if (!proxyErrMsg) proxyErrMsg = formatAiError(directErr);
      }
    }
  }

  throw new Error(
    proxyErrMsg || "Impossible de joindre le service IA Gemini. Vérifiez votre clé API dans les Paramètres."
  );
}
