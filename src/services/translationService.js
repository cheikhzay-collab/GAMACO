// src/services/translationService.js
// Modern AI Translation & Multi-Provider Failover Engine for Moroccan Lycée Math Documents
// Features:
//  - Media/Image/SVG Vaulting & Re-hydration (zero lost curves/figures, zero base64 token bloat)
//  - Automatic Source Language Detection (Arabic RTL <-> French BIOF LTR / English)
//  - Smart Chunked Translation for long lessons, series, homework, devoir_prime, synthese, olympiades
//  - LaTeX-Safe JSON Parsing via parseAiJsonResponse
//  - Multi-provider Failover (Gemini 2.5 Flash + server proxy, DeepSeek, Groq, OpenAI, Claude)

import { parseAiJsonResponse } from '../utils/safeJsonParser.js';
import { localDb } from '../lib/localDbClient.js';

/**
 * Official Moroccan Mathematics Terminology Glossary (French BIOF <-> Arabic MEN)
 */
const MOROCCAN_MATH_GLOSSARY = `
=== قاموس مصطلحات الرياضيات المغربية الرسمية (المنهاج المغربي) ===
- Suite numérique ↔ متتالية عددية
- Suite arithmétique ↔ متتالية حسابية (وليس "عددية")
- Suite géométrique ↔ متتالية هندسية
- Suite croissante / décroissante / monotone / bornée ↔ متتالية تزايدية / تناقصية / رتيبة / محدودة
- Suite convergente / divergente ↔ متتالية متقاربة / متباعدة
- Raison ↔ الأساس | Premier terme ↔ الحد الأول | Terme général ↔ الحد العام
- Récurrence ↔ الترجع / بالترجع
- Continuité ↔ الاتصال | Limite d'une fonction ↔ نهاية دالة
- Dérivée / Dérivabilité ↔ المشتقة / قابلية الاشتقاق
- Tangente ↔ المماس | Branche infinie / Asymptote ↔ فرع لا نهائي / مقارب
- Tableau de variations ↔ جدول التغيرات | Point d'inflexion ↔ نقطة انعطاف
- Primitive ↔ الدالة الأصلية | Intégrale ↔ التكامل | Intégration par parties ↔ المكاملة بالأجزاء
- Nombres complexes ↔ الأعداد العقدية | Module ↔ المعيار | Argument ↔ العمدة | Affixe ↔ اللحق
- Produit scalaire ↔ الجداء السلمي | Produit vectoriel ↔ الجداء المتجهي | Sphère ↔ الفلكة
- Vecteur ↔ متجهة | Norme ↔ المنظم | Plan ↔ المستوى | Droite ↔ المستقيم
- Probabilité ↔ الاحتمال | Variable aléatoire ↔ متغير عشوائي | Espérance ↔ الأمل الرياضي | Variance ↔ المغايرة
- Proposition / Assertion ↔ عبارة | Implication ↔ استلزام | Équivalence ↔ تكافؤ | Négation ↔ نفي
- Quantificateur universel (∀) ↔ المكمم الكوني | Quantificateur existentiel (∃) ↔ المكمم الوجودي
- Barycentre ↔ المرجح | Polynôme ↔ حدودية | Système ↔ نظمة | Équation / Inéquation ↔ معادلة / متراجحة
- Verbes & connecteurs: "On a" ↔ "لدينا" | "Soit" ↔ "ليكن/لتكن" | "Donc" ↔ "إذن" | "D'où" ↔ "ومنه" | "Or" ↔ "وبما أن" | "Montrer que" ↔ "بيّن أن" | "Déduire" ↔ "استنتج" | "Vérifier" ↔ "تحقق أن" | "Calculer" ↔ "احسب" | "Résoudre" ↔ "حل"
- Unités de barème: "(0.5 pt)" / "(1 pt)" / "(2 pts)" ↔ "(0.5 ن)" / "(1 ن)" / "(2 ن)"
`;

/**
 * Detect primary language of a lesson ('ar' | 'fr')
 */
export function detectLessonLanguage(lesson) {
  if (!lesson) return 'fr';
  const explicit = String(
    lesson.language || lesson.content?.header?.language || lesson.content?.metadata?.language || ''
  ).toLowerCase();
  if (explicit === 'ar') return 'ar';

  const parts = [
    lesson.title || '',
    lesson.content?.header?.fiche_title || '',
    ...(lesson.content?.sections || []).slice(0, 4).map((s) => `${s?.title || ''} ${s?.content || ''}`),
    ...(lesson.content?.devoir_prime_exercises || []).slice(0, 2).map((ex) => `${ex?.title || ''} ${ex?.intro || ''}`),
  ].join(' ');

  const arabicChars = (parts.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (parts.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return arabicChars > latinChars * 0.45 ? 'ar' : 'fr';
}

/**
 * Vault heavy binary/image/SVG payloads so they never bloat AI prompts or get dropped.
 */
const MEDIA_KEYS = new Set([
  'image',
  'image_data',
  'imageData',
  'imageUrl',
  'image_url',
  'figure_svg',
  'figureSvg',
  'svg',
  'svg_code',
  'svgCode',
  'images',
  'figures',
  'attachments',
  'qr_image',
  'qrImage',
  'logo',
]);

function isHeavyMediaValue(key, val) {
  if (MEDIA_KEYS.has(key) && val !== null && val !== undefined && val !== '') return true;
  if (typeof val === 'string') {
    if (val.startsWith('data:image/') || val.startsWith('blob:') || val.startsWith('/api/assets')) return true;
    if (val.length > 600 && /<svg[\s>]/i.test(val)) return true;
  }
  return false;
}

export function vaultMediaAssets(obj) {
  const vault = new Map();
  let counter = 0;

  const walk = (node) => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== 'object') return node;

    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (isHeavyMediaValue(k, v)) {
        const token = `__MEDIA_VAULT_${counter++}__`;
        vault.set(token, v);
        out[k] = token;
      } else {
        out[k] = walk(v);
      }
    }
    return out;
  };

  return { stripped: walk(obj), vault, assetCount: vault.size };
}

export function restoreMediaAssets(obj, vault) {
  if (!vault || vault.size === 0) return obj;

  const walk = (node) => {
    if (typeof node === 'string' && vault.has(node)) {
      return vault.get(node);
    }
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== 'object') return node;

    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = walk(v);
    }
    return out;
  };

  return walk(obj);
}

/**
 * Gemini API call (Direct key if available -> automatic server proxy fallback)
 */
async function callGemini(prompt, geminiKey, model = 'gemini-2.5-flash', { maxOutputTokens = 16384, temperature = 0.1, responseSchema = undefined } = {}) {
  let cleanModel = (model || '').trim();
  if (
    !cleanModel ||
    ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-latest', '3.7', '3.5'].includes(cleanModel)
  ) {
    cleanModel = 'gemini-2.5-flash';
  }

  const generationConfig = {
    temperature,
    topK: 40,
    topP: 0.95,
    maxOutputTokens,
    responseMimeType: 'application/json',
    ...(responseSchema ? { responseSchema } : {}),
  };

  // 1. Direct client call if key is configured
  if (geminiKey && geminiKey.trim()) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${geminiKey.trim()}`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const candidate = data?.candidates?.[0];
        if (candidate?.content?.parts) {
          const nonThoughtParts = candidate.content.parts.filter((p) => !p.thought);
          const text = (nonThoughtParts.length > 0 ? nonThoughtParts : candidate.content.parts)
            .map((p) => p.text || '')
            .join('');
          if (text.trim()) return text;
        }
      }
    } catch {
      // fall through to server proxy
    }
  }

  // 2. Server proxy fallback (uses server-side GEMINI_API_KEY if configured)
  const proxyRes = await fetch('/api/gemini/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cleanModel,
      apiKey: geminiKey?.trim() || undefined,
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig,
    }),
  });

  if (!proxyRes.ok) {
    const err = await proxyRes.json().catch(() => ({}));
    throw new Error(err?.error || `Gemini HTTP ${proxyRes.status}`);
  }

  const proxyData = await proxyRes.json();
  const candidate = proxyData?.data?.candidates?.[0];
  if (!candidate || !candidate.content?.parts) {
    throw new Error('لم يُرجع Gemini أي محتوى');
  }

  const nonThoughtParts = candidate.content.parts.filter((p) => !p.thought);
  const text = (nonThoughtParts.length > 0 ? nonThoughtParts : candidate.content.parts)
    .map((p) => p.text || '')
    .join('');
  if (!text.trim()) throw new Error('لم يُرجع Gemini أي نص');
  return text;
}

/**
 * DeepSeek API (prefers secure server proxy /api/deepseek/generate so MySQL-stored keys work automatically)
 */
async function callDeepSeek(prompt, deepseekKey, deepseekUrl, model = 'deepseek-chat', { temperature = 0.1 } = {}) {
  const baseUrl = (deepseekUrl || 'https://api.deepseek.com').replace(/\/$/, '');
  const rawModel = model || 'deepseek-chat';
  const normalizedModel =
    rawModel === 'deepseek-v4-pro' || rawModel === 'deepseek-r1'
      ? 'deepseek-reasoner'
      : rawModel === 'deepseek-v4-flash' || rawModel === 'deepseek-v3'
        ? 'deepseek-chat'
        : rawModel;

  const messages = [
    {
      role: 'system',
      content: 'Tu es un expert en mathématiques du lycée marocain (MEN/BIOF). Réponds uniquement en JSON pur valide sans texte autour.',
    },
    { role: 'user', content: prompt },
  ];

  // 1. Try secure server proxy first (supports server-configured keys in MySQL tbl_config)
  if (typeof window !== 'undefined') {
    try {
      const proxyRes = await localDb.post('/deepseek/generate', {
        apiKey: deepseekKey || undefined,
        baseUrl,
        model: normalizedModel,
        messages,
        temperature,
        max_tokens: 8192,
      });
      let text = proxyRes?.data?.choices?.[0]?.message?.content;
      if (text) {
        if (text.includes('</think>')) text = text.split('</think>').pop().trim();
        return text;
      }
    } catch (proxyErr) {
      if (!deepseekKey) throw proxyErr;
    }
  }

  if (!deepseekKey) throw new Error('Aucune clé API DeepSeek configurée.');

  const payload = {
    model: normalizedModel,
    messages,
    temperature,
    max_tokens: 8192,
  };
  if (!normalizedModel.includes('reasoner') && !normalizedModel.includes('pro')) {
    payload.response_format = { type: 'json_object' };
  }

  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${deepseekKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `DeepSeek HTTP ${response.status}`);
  }

  const data = await response.json();
  let text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('لم يُرجع DeepSeek أي نص');
  if (text.includes('</think>')) {
    text = text.split('</think>').pop().trim();
  }
  return text;
}

/**
 * Groq API (Fast Llama 3.3 70B)
 */
async function callGroq(prompt, groqKey, model = 'llama-3.3-70b-versatile', { temperature = 0.1 } = {}) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${groqKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'Tu es un expert en mathématiques du lycée marocain. Retourne uniquement un JSON strictement valide.' },
        { role: 'user', content: prompt },
      ],
      temperature,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Groq HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('لم يُرجع Groq أي نص');
  return text;
}

/**
 * OpenAI API (prefers secure server proxy /api/openai/generate so MySQL-stored keys work automatically)
 */
async function callOpenAI(prompt, openaiKey, model = 'gpt-4o-mini', { temperature = 0.1 } = {}) {
  const messages = [
    { role: 'system', content: 'Tu es un expert en mathématiques du lycée marocain. Retourne uniquement un JSON strictement valide.' },
    { role: 'user', content: prompt },
  ];

  if (typeof window !== 'undefined') {
    try {
      const proxyRes = await localDb.post('/openai/generate', {
        apiKey: openaiKey || undefined,
        model,
        messages,
        temperature,
        response_format: { type: 'json_object' },
      });
      const text = proxyRes?.data?.choices?.[0]?.message?.content;
      if (text) return text;
    } catch (proxyErr) {
      if (!openaiKey) throw proxyErr;
    }
  }

  if (!openaiKey) throw new Error('Aucune clé API OpenAI configurée.');

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `OpenAI HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('لم يُرجع OpenAI أي نص');
  return text;
}

/**
 * Anthropic Claude API
 */
async function callClaude(prompt, claudeKey, proxyUrl = '') {
  const baseUrl = proxyUrl ? proxyUrl.replace(/\/$/, '') : 'https://api.anthropic.com';
  const response = await fetch(`${baseUrl}/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': claudeKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 8192,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Claude HTTP ${response.status}`);
  }

  const data = await response.json();
  const text = data?.content?.[0]?.text;
  if (!text) throw new Error('لم يُرجع Claude أي نص');
  return text;
}

/**
 * Safe storage getter (works in browser AND Node smoke tests)
 */
function safeGetStorage(key) {
  try {
    return typeof localStorage !== 'undefined' ? (localStorage.getItem(key) || '') : '';
  } catch {
    return '';
  }
}

let cachedServerAiStatus = null;
let cachedServerAiStatusAt = 0;

async function getServerAiStatus() {
  if (typeof window === 'undefined') return {};
  if (cachedServerAiStatus && (Date.now() - cachedServerAiStatusAt) < 60000) {
    return cachedServerAiStatus;
  }
  try {
    const status = await localDb.get('/ai/status');
    if (status && typeof status === 'object') {
      cachedServerAiStatus = status;
      cachedServerAiStatusAt = Date.now();
      return status;
    }
  } catch {}
  return {};
}

/**
 * Automatic AI Failover Engine (Gemini + Server Proxy -> DeepSeek -> Groq -> OpenAI -> Claude)
 */
export async function callAIWithFailover(prompt, options = {}) {
  const preferredProvider = options.provider && options.provider !== 'auto' ? options.provider : 'gemini';
  const providers = [preferredProvider];
  ['gemini', 'deepseek', 'groq', 'openai', 'claude'].forEach((p) => {
    if (!providers.includes(p)) providers.push(p);
  });

  const serverStatus = await getServerAiStatus();
  const errors = [];

  for (const prov of providers) {
    try {
      if (prov === 'gemini') {
        const key = options.geminiKey ?? safeGetStorage('geminiApiKey');
        const rawModel = (options.geminiModel || safeGetStorage('geminiModel') || 'gemini-2.5-flash').trim();
        const model = rawModel.includes('3.') || !rawModel ? 'gemini-2.5-flash' : rawModel;
        // Always allow Gemini attempt because server proxy may hold a server-side GEMINI_API_KEY
        const text = await callGemini(prompt, key, model, {
          maxOutputTokens: options.maxOutputTokens || 16384,
          temperature: options.temperature ?? 0.1,
          responseSchema: options.responseSchema,
        });
        return { text, provider: 'gemini' };
      }

      if (prov === 'deepseek') {
        const key = options.deepseekKey ?? safeGetStorage('deepseekApiKey');
        if (!key && !serverStatus.deepseek) continue;
        const url = options.deepseekUrl || safeGetStorage('deepseekApiUrl') || 'https://api.deepseek.com';
        const model = options.deepseekModel || safeGetStorage('deepseekModel') || 'deepseek-chat';
        const text = await callDeepSeek(prompt, key, url, model, { temperature: options.temperature ?? 0.1 });
        return { text, provider: 'deepseek' };
      }

      if (prov === 'groq') {
        const key = options.groqKey ?? safeGetStorage('groqApiKey');
        if (!key) continue;
        const text = await callGroq(prompt, key, undefined, { temperature: options.temperature ?? 0.1 });
        return { text, provider: 'groq' };
      }

      if (prov === 'openai') {
        const key = options.openaiKey ?? safeGetStorage('openaiApiKey');
        if (!key && !serverStatus.openai) continue;
        const text = await callOpenAI(prompt, key, undefined, { temperature: options.temperature ?? 0.1 });
        return { text, provider: 'openai' };
      }

      if (prov === 'claude') {
        const key = options.claudeKey ?? safeGetStorage('claudeApiKey');
        if (!key) continue;
        const proxy = options.proxyUrl || safeGetStorage('claudeProxyUrl');
        const text = await callClaude(prompt, key, proxy);
        return { text, provider: 'claude' };
      }
    } catch (err) {
      console.warn(`[AI Failover] Provider ${prov} failed:`, err.message);
      errors.push(`${prov}: ${err.message}`);
    }
  }

  const joinedErrors = errors.join(' | ');
  if (/high demand|503|overloaded|temporarily unavailable/i.test(joinedErrors)) {
    throw new Error(
      `Les serveurs Google Gemini subissent un pic de demande temporaire (erreur 503). Patientez quelques secondes puis cliquez sur « Réessayer », ou ajoutez une clé DeepSeek / OpenAI de secours dans Paramètres.\nDétails : ${joinedErrors}`
    );
  }

  throw new Error(
    `Impossible de contacter le service IA. Vérifiez qu'une clé API (Gemini, DeepSeek, Groq ou OpenAI) est configurée dans les Paramètres.\nDétails : ${joinedErrors}`
  );
}

/**
 * Build focused translation prompt for any JSON chunk (header / sections batch / devoir_prime batch)
 */
function buildChunkTranslationPrompt(chunkPayload, targetLang, kindLabel) {
  const langName =
    targetLang === 'ar'
      ? 'العربية المغربية (المنهاج الرسمي للثانوي التأهيلي)'
      : targetLang === 'en'
        ? 'Academic English (High School Mathematics)'
        : 'Français officiel du programme marocain BIOF';

  const langDirectives =
    targetLang === 'ar'
      ? `- الصياغة يجب أن تكون عربية رياضية مغربية سليمة (RTL) مطابقة للكتب المدرسية المغربية.
- حوّل وحدات التنقيط: "(0.5 pt)" → "(0.5 ن)" و "(1 pt)" → "(1 ن)".
${MOROCCAN_MATH_GLOSSARY}`
      : targetLang === 'en'
        ? `- Use crisp, standard academic English mathematical terminology.
- Convert score markers to "(x pt)" / "(x pts)".`
        : `- Utilise rigoureusement la terminologie officielle du programme marocain BIOF (LTR).
- Convertis les unités de barème arabes "(1 ن)" en "(1 pt)" ou "(x pts)".
${MOROCCAN_MATH_GLOSSARY}`;

  return `Tu es un traducteur expert en mathématiques du lycée marocain. Traduis ce bloc JSON (${kindLabel}) vers : ${langName}.

RÈGLES STRICTES :
1. PRÉSERVATION TOTALE DU LATEX : Ne traduis JAMAIS le contenu mathématique entre $...$, $$...$$ ou \\begin{...}...\\end{...}. Conserve exactement les symboles, variables et équations (ex: $f(x)$, $\\mathbb{R}$, $\\lim_{x \\to +\\infty}$).
2. PRÉSERVATION DES JETONS MÉDIA : Toute valeur commençant par "__MEDIA_VAULT_" doit rester 100% IDENTIQUE caractère par caractère.
3. PRÉSERVATION STRUCTURELLE : Garde EXACTEMENT les mêmes clés JSON, les mêmes tableaux, les mêmes champs techniques (id, type, section_number, question_idx, expected_answer, layout, points, bareme, width, position, level, doc_type).
4. TRADUCTION COMPLÈTE : Traduis tous les champs textuels visibles (fiche_title, prep_title, title, subtitle, section_header, accent_text, text, content, solution, intro, statement, finalBox, steps, leftSteps, rightSteps, caption, label, hint, header_title, duration, etc.).
5. JSON STRICT : Retourne UNIQUEMENT un objet JSON valide sans aucun texte explicatif avant ou après. Double-échappe les antislashs LaTeX dans les chaînes JSON (ex: "\\\\frac", "\\\\mathbb").

${langDirectives}

BLOC JSON À TRADUIRE :
${JSON.stringify(chunkPayload)}

Retourne exactement le même objet JSON traduit :`;
}

async function translateJsonChunk(payload, targetLang, kindLabel, options) {
  const prompt = buildChunkTranslationPrompt(payload, targetLang, kindLabel);
  const { text, provider } = await callAIWithFailover(prompt, options);
  const result = parseAiJsonResponse(text);
  const data = result && typeof result === 'object' && 'parsed' in result ? result.parsed : result;
  if (!data || typeof data !== 'object') {
    throw new Error(`Réponse JSON invalide reçue de ${provider} pour "${kindLabel}".`);
  }
  return { data, provider };
}

/**
 * Translate an entire lesson/series/exam/devoir_prime with media vaulting + chunking + real-time progress.
 */
export async function translateLesson(lesson, targetLang, options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const sourceContent = lesson?.content && typeof lesson.content === 'object' ? lesson.content : {};

  onProgress(6, 'Préparation et sécurisation des figures & équations...');
  const { stripped: safeContent, vault, assetCount } = vaultMediaAssets(sourceContent);

  const sections = Array.isArray(safeContent.sections) ? safeContent.sections : [];
  const dpExercises = Array.isArray(safeContent.devoir_prime_exercises) ? safeContent.devoir_prime_exercises : [];

  const SECTION_BATCH_SIZE = 4;
  const DP_BATCH_SIZE = 2;

  const sectionBatches = [];
  for (let i = 0; i < sections.length; i += SECTION_BATCH_SIZE) {
    sectionBatches.push(sections.slice(i, i + SECTION_BATCH_SIZE));
  }
  const dpBatches = [];
  for (let i = 0; i < dpExercises.length; i += DP_BATCH_SIZE) {
    dpBatches.push(dpExercises.slice(i, i + DP_BATCH_SIZE));
  }

  const totalSteps = 1 + sectionBatches.length + dpBatches.length;
  let completedSteps = 0;
  let usedProvider;

  const advance = (label) => {
    completedSteps += 1;
    const pct = Math.min(94, Math.round(10 + (completedSteps / totalSteps) * 82));
    onProgress(pct, label);
  };

  // Step 1: Translate Header + Title + devoir_prime_meta
  const headerPayload = {
    title: lesson.title || safeContent?.header?.fiche_title || '',
    header: safeContent.header || {},
    ...(safeContent.devoir_prime_meta ? { devoir_prime_meta: safeContent.devoir_prime_meta } : {}),
  };

  onProgress(14, 'Traduction de l’en-tête et des titres...');
  const headerRes = await translateJsonChunk(headerPayload, targetLang, 'En-tête & métadonnées', options);
  usedProvider = headerRes.provider;
  advance('En-tête traduit ✓');

  // Step 2: Translate Sections in batches
  const translatedSections = [];
  for (let idx = 0; idx < sectionBatches.length; idx += 1) {
    const batch = sectionBatches[idx];
    onProgress(
      Math.min(92, Math.round(12 + ((completedSteps + 0.35) / totalSteps) * 82)),
      `Traduction des sections (${idx + 1}/${sectionBatches.length})...`
    );
    const res = await translateJsonChunk({ sections: batch }, targetLang, `Sections lot ${idx + 1}/${sectionBatches.length}`, {
      ...options,
      provider: usedProvider,
    });
    usedProvider = res.provider;
    const arr = Array.isArray(res.data?.sections) ? res.data.sections : batch;
    // Preserve critical technical fields from originals if AI omitted any
    arr.forEach((trSec, j) => {
      const orig = batch[j] || {};
      translatedSections.push({
        ...orig,
        ...trSec,
        id: orig.id || trSec?.id,
        type: orig.type || trSec?.type,
        language: targetLang,
      });
    });
    advance(`Sections (${idx + 1}/${sectionBatches.length}) traduites ✓`);
  }

  // Step 3: Translate Devoir Prime exercises in batches (if present)
  const translatedDpExercises = [];
  for (let idx = 0; idx < dpBatches.length; idx += 1) {
    const batch = dpBatches[idx];
    onProgress(
      Math.min(92, Math.round(12 + ((completedSteps + 0.35) / totalSteps) * 82)),
      `Traduction des exercices Devoir Prime (${idx + 1}/${dpBatches.length})...`
    );
    const res = await translateJsonChunk(
      { devoir_prime_exercises: batch },
      targetLang,
      `Devoir Prime lot ${idx + 1}/${dpBatches.length}`,
      { ...options, provider: usedProvider }
    );
    usedProvider = res.provider;
    const arr = Array.isArray(res.data?.devoir_prime_exercises) ? res.data.devoir_prime_exercises : batch;
    arr.forEach((trEx, j) => {
      const orig = batch[j] || {};
      translatedDpExercises.push({
        ...orig,
        ...trEx,
        id: orig.id || trEx?.id,
      });
    });
    advance(`Exercices Devoir Prime (${idx + 1}/${dpBatches.length}) traduits ✓`);
  }

  onProgress(96, 'Restauration des figures et finalisation...');

  const mergedContent = {
    ...safeContent,
    header: {
      ...(safeContent.header || {}),
      ...(headerRes.data?.header || {}),
    },
    ...(sections.length > 0 ? { sections: translatedSections } : {}),
    ...(dpExercises.length > 0 ? { devoir_prime_exercises: translatedDpExercises } : {}),
    ...(headerRes.data?.devoir_prime_meta
      ? { devoir_prime_meta: { ...(safeContent.devoir_prime_meta || {}), ...headerRes.data.devoir_prime_meta } }
      : {}),
  };

  // Re-hydrate every original image, curve, and SVG untouched!
  const restoredContent = restoreMediaAssets(mergedContent, vault);

  const langSuffix =
    {
      ar: '(نسخة عربية)',
      en: '(English)',
      fr: '(Version FR)',
    }[targetLang] || '';

  const subjectMap = {
    ar: 'الرياضيات',
    fr: 'Mathématiques',
    en: 'Mathematics',
  };

  const rawTitle = headerRes.data?.title || restoredContent?.header?.fiche_title || lesson.title || 'Fiche';
  const cleanBaseTitle = String(rawTitle)
    .replace(/\s*\((?:نسخة عربية|Version Fran[çc]aise|Version FR|English Version|English)\)/gi, '')
    .trim();

  const finalTitle = `${cleanBaseTitle} ${langSuffix}`.trim();
  const finalSubject = subjectMap[targetLang] || restoredContent?.header?.subject || lesson.subject || 'Mathématiques';

  restoredContent.header = {
    ...(restoredContent.header || {}),
    fiche_title: cleanBaseTitle,
    subject: finalSubject,
    language: targetLang,
    dir: targetLang === 'ar' ? 'rtl' : 'ltr',
  };

  restoredContent.metadata = {
    ...(restoredContent.metadata || {}),
    translatedFrom: lesson.id,
    translatedFromTitle: lesson.title,
    language: targetLang,
    dir: targetLang === 'ar' ? 'rtl' : 'ltr',
    translatedAt: new Date().toISOString(),
    translatedBy: usedProvider,
    preservedAssetsCount: assetCount,
  };

  onProgress(100, 'Traduction terminée ✓');

  return {
    ...lesson,
    id: undefined,
    title: finalTitle,
    subject: finalSubject,
    language: targetLang,
    docType: lesson.docType || lesson.doc_type || restoredContent.doc_type || 'course',
    content: restoredContent,
    isActive: options.publishActive !== undefined ? Boolean(options.publishActive) : true,
    _metaStats: {
      provider: usedProvider,
      preservedAssetsCount: assetCount,
      sectionsCount: translatedSections.length || translatedDpExercises.length,
    },
  };
}

export const SUPPORTED_LANGUAGES = [
  { code: 'ar', label: 'العربية (المنهاج المغربي)', shortLabel: 'العربية', dir: 'rtl', badge: 'AR · RTL' },
  { code: 'fr', label: 'Français (Programme BIOF)', shortLabel: 'Français BIOF', dir: 'ltr', badge: 'FR · LTR' },
  { code: 'en', label: 'English (Academic Math)', shortLabel: 'English', dir: 'ltr', badge: 'EN · LTR' },
];

export const TRANSLATION_PROVIDERS = [
  { id: 'auto', name: 'Auto (Recommandé)', label: 'Auto · Gemini + Failover', color: '#4f46e5', badge: 'Smart' },
  { id: 'gemini', name: 'Gemini', label: 'Google Gemini 2.5', color: '#2563eb', storageKey: 'geminiApiKey', badge: 'Rapide' },
  { id: 'deepseek', name: 'DeepSeek', label: 'DeepSeek AI', color: '#0f766e', storageKey: 'deepseekApiKey', badge: 'Précis' },
  { id: 'groq', name: 'Groq', label: 'Groq Llama 3.3', color: '#b45309', storageKey: 'groqApiKey', badge: 'Ultra' },
  { id: 'openai', name: 'OpenAI', label: 'OpenAI GPT-4o', color: '#334155', storageKey: 'openaiApiKey', badge: 'Pro' },
];
