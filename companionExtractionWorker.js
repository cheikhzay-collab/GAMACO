// companionExtractionWorker.js
// Asynchronous Background Queue Worker & Resilient AI Extraction Engine
// Handles lesson extraction tasks detached from the client browser with auto-retry and persistent queue.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseAiJsonResponse } from './src/utils/safeJsonParser.js';
import { DEFAULT_LESSON_SYSTEM_PROMPT } from './src/utils/extractionPrompts.js';
import { buildUnifiedSectionText } from './src/utils/mathEnvHelper.js';
import { resolveNationalExamMetadata, formatNationalExamExerciseTitle, isNationalExamMetaSection } from './src/utils/nationalExamHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const TASKS_FILE = path.join(DATA_DIR, 'extraction_tasks.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Helper: read tasks
const readTasks = () => {
  if (!fs.existsSync(TASKS_FILE)) {
    fs.writeFileSync(TASKS_FILE, JSON.stringify([], null, 2), 'utf8');
    return [];
  }
  try {
    const raw = fs.readFileSync(TASKS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[Worker] Error reading extraction_tasks.json:', err);
    return [];
  }
};

// Helper: write tasks
const writeTasks = (tasks) => {
  try {
    fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2), 'utf8');
  } catch (err) {
    console.error('[Worker] Error writing extraction_tasks.json:', err);
  }
};

// ─── Moroccan Curriculum System Prompt ────────────────────────────────────────

const SYSTEM_PROMPT = DEFAULT_LESSON_SYSTEM_PROMPT;

const MOROCCAN_SOLVE_ADDENDUM = `
════════════════════════════════════════════════════════════
🎯 RÈGLES DE RÉSOLUTION OFFICIELLES (INSPECTEUR PÉDAGOGIQUE MAROCAIN)
════════════════════════════════════════════════════════════
Pour chaque exercice, activité ou application résolue dans le champ "solution" :
1. Respecte scrupuleusement le programme officiel marocain du niveau détecté.
2. ⚠️ RÈGLE DE L'HÔPITAL STRICTEMENT INTERDITE pour les limites (utiliser méthodes officielles : factorisation, quantité conjuguée, encadrements).
3. Rédige d'abord l'intégralité du corrigé mathématique détaillé question par question.
`;

const NO_SOLUTION_ADDENDUM = `
⚠️ INSTRUCTION STRICTE — MODE EXTRACTION UNIQUEMENT (SANS RÉSOLUTION) :
- Tu dois extraire et structurer FIDÈLEMENT tout le contenu du document (énoncés, cours, définitions, théorèmes, propriétés, remarques, activités, applications) SANS RÉSOUDRE AUCUN EXERCICE.
- Pour le champ "solution" de chaque exercice, écris UNIQUEMENT la chaîne vide "" — ne fournis AUCUNE résolution, aucune étape de calcul, aucune réponse numérique.
- Pour le tableau "interactive_answers", retourne un tableau vide [].
- N'explique pas pourquoi tu ne résous pas. Mets juste "" dans le champ solution.
- Cette consigne est ABSOLUE et PRIORITAIRE sur toutes les autres instructions ou directives du prompt.
`;

const buildExtractionUserPrompt = (pageCount, solveSolutions, preExtractedPdfText = '', hasVisualDocument = true, fileName = '') => {
  const pageNote = pageCount && pageCount > 1
    ? `⚠️ CE DOCUMENT COMPORTE EXACTEMENT ${pageCount} PAGES (de la page 1 à la page ${pageCount}).\nTu DOIS IMPÉRATIVEMENT lire, parcourir et extraire l'intégralité de CHAQUE page de la page 1 jusqu'à la dernière page ${pageCount} sans t'arrêter en cours de route et sans sauter aucune section.`
    : `⚠️ Tu DOIS IMPÉRATIVEMENT extraire l'intégralité absolue du document du début à la toute fin sans rien omettre.`;

  const fileHint = fileName ? `\n📎 NOM DU FICHIER SOURCE : "${fileName}" (indice utile si l'en-tête scanné mentionne l'année ou Normale/Rattrapage ; vérifie toujours sur le document).\n` : '';

  const visualAnchor = hasVisualDocument
    ? `\n🔬 LECTURE VISUELLE STRICTE : Lis CHAQUE formule, nombre, racine carrée (\\sqrt{...}), valeur absolue (|...|), signe (-/+) et exposant directement sur l'image visuelle de la page, sans jamais modifier un chiffre ni compléter de mémoire.\n`
    : '';

  const textFusion = !hasVisualDocument && preExtractedPdfText && preExtractedPdfText.trim()
    ? `\n\n📄 TEXTE BRUT DÉTECTÉ DU PDF :\n"""\n${preExtractedPdfText.trim()}\n"""\n`
    : '';

  const commonRules = `
${pageNote}${fileHint}
${visualAnchor}${textFusion}
🎯 EXIGENCES STRICTES D'EXHAUSTIVITÉ TOTALE (AUCUN MANQUE TOLÉRÉ) :
1. COURS THÉORIQUES (الدروس النظرية) : Extrais L'INTÉGRALITÉ des chapitres, sections, définitions, théorèmes et exemples.
2. SÉRIES D'EXERCICES (سلاسل التمارين) : Extrais TOUS les exercices du premier au dernier avec toutes les sous-questions.
3. CONSERVATION DE LA LANGUE D'ORIGINE (arabe ou français).
4. SYNTAXE LATEX RIGOUREUSE avec $...$ et $$...$$.
`;

  if (solveSolutions) {
    return `${commonRules}\nTranscris et extrais l'intégralité absolue du document, résous les exercices de manière détaillée dans "solution" et génère le JSON complet.`;
  } else {
    return `${commonRules}\nExtrais et structure fidèlement tout le contenu sans résoudre. IMPORTANT : Laisse le champ "solution" vide ("") pour chaque exercice et "interactive_answers" comme tableau vide []. Ne résous rien et génère le JSON complet.`;
  }
};

// ─── JSON Repair & Sanitization Pipeline ──────────────────────────────────────

const repairTruncatedJson = (str) => {
  if (!str) return str;
  let s = str.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();

  const firstBrace = s.indexOf('{');
  const firstBracket = s.indexOf('[');
  let start = -1;
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
  } else if (firstBracket !== -1) {
    start = firstBracket;
  }
  if (start > 0) s = s.slice(start);

  const stack = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) { escaped = false; continue; }
    if (c === '\\') { escaped = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (!inString) {
      if (c === '{') stack.push('}');
      else if (c === '[') stack.push(']');
      else if (c === '}' || c === ']') {
        if (stack.length > 0 && stack[stack.length - 1] === c) {
          stack.pop();
        }
      }
    }
  }

  if (inString) s += '"';
  s = s.replace(/,\s*$/, '');
  s = s.replace(/:\s*$/, ': ""');

  while (stack.length > 0) {
    s += stack.pop();
  }
  return s;
};

const sanitizeLatexJson = (str) => {
  if (!str) return str;
  let result = '';
  let i = 0;
  while (i < str.length) {
    if (str[i] === '\\') {
      const next = str[i + 1];
      if (next === '"') {
        result += '\\"';
        i += 2;
      } else if (next === '\\') {
        result += '\\\\';
        i += 2;
      } else if (next === 'n') {
        const afterN = str[i + 2];
        const isLetterAfterN = afterN && /[a-zA-Z]/.test(afterN);
        if (isLetterAfterN) {
          result += '\\\\';
          i += 1;
        } else {
          result += '\\n';
          i += 2;
        }
      } else {
        result += '\\\\';
        i += 1;
      }
    } else {
      result += str[i];
      i += 1;
    }
  }
  return result;
};

const escapeLiteralNewlinesInJson = (str) => {
  let inString = false;
  let escaped = false;
  let result = '';
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escaped) {
      result += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      result += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      result += char;
      continue;
    }
    if (inString && (char === '\n' || char === '\r')) {
      if (char === '\n') result += '\\n';
      continue;
    }
    result += char;
  }
  return result;
};

const escapeUnescapedQuotesInJson = (str) => {
  if (!str) return str;
  let inString = false;
  let escaped = false;
  let result = '';
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escaped) {
      result += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      result += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      if (!inString) {
        inString = true;
        result += char;
      } else {
        let isClosing = false;
        let j = i + 1;
        while (j < str.length && /\s/.test(str[j])) j++;
        if (j < str.length) {
          const nextChar = str[j];
          if (nextChar === ',' || nextChar === '}' || nextChar === ']' || nextChar === ':') {
            isClosing = true;
          }
        } else {
          isClosing = true;
        }
        if (isClosing) {
          inString = false;
          result += char;
        } else {
          result += '\\"';
        }
      }
      continue;
    }
    result += char;
  }
  return result;
};

const extractJsonFromText = (str) => {
  if (!str) return str;
  let s = str.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const firstBrace = s.indexOf('{');
  const firstBracket = s.indexOf('[');
  let start = -1;
  if (firstBrace === -1 && firstBracket === -1) return s;
  if (firstBrace === -1) start = firstBracket;
  else if (firstBracket === -1) start = firstBrace;
  else start = Math.min(firstBrace, firstBracket);

  const lastBrace = s.lastIndexOf('}');
  const lastBracket = s.lastIndexOf(']');
  const end = Math.max(lastBrace, lastBracket);

  if (start !== -1 && end !== -1 && end > start) {
    return s.slice(start, end + 1);
  }
  return start !== -1 ? s.slice(start) : s;
};

const parseJsonWithResilience = (rawText) => {
  let cleanText = rawText.trim();
  if (cleanText.includes('</think>')) {
    cleanText = cleanText.split('</think>').pop().trim();
  }
  cleanText = sanitizeLatexJson(cleanText);

  const strategies = [
    (t) => JSON.parse(extractJsonFromText(t)),
    (t) => JSON.parse(escapeLiteralNewlinesInJson(extractJsonFromText(t))),
    (t) => JSON.parse(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(extractJsonFromText(t)))),
    (t) => JSON.parse(repairTruncatedJson(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(extractJsonFromText(t))))),
    (t) => JSON.parse(repairTruncatedJson(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(sanitizeLatexJson(extractJsonFromText(t))))))
  ];

  let lastError = null;
  for (let i = 0; i < strategies.length; i++) {
    try {
      const res = strategies[i](cleanText);
      console.log(`[Worker] JSON Parse Strategy ${i + 1} succeeded!`);
      return res;
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error(`Échec d'analyse du JSON produit par l'IA : ${lastError?.message || 'JSON invalide'}`);
};

// ─── AI API Drivers with Cascading Model Fallback & Quota Resilience ─────────

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Verified high-performing models per provider
const FALLBACK_MODELS = {
  gemini: [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-3-flash-preview',
    'gemini-flash-latest',
    'gemini-pro-latest',
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest'
  ],
  claude: [
    'claude-3-7-sonnet-20250219',
    'claude-3-5-sonnet-20241022',
    'claude-3-5-haiku-20241022'
  ],
  deepseek: [
    'deepseek-reasoner',
    'deepseek-chat'
  ],
  openai: [
    'gpt-4o',
    'gpt-4o-mini',
    'o3-mini',
    'o1'
  ]
};

// Build unique ordered cascade list of models to try
const resolveModelCascade = (provider, userPreferredModel) => {
  const defaults = FALLBACK_MODELS[provider] || FALLBACK_MODELS.gemini;
  let cleanUser = (userPreferredModel || '').trim().replace(/^models\//, '');

  // Normalize aliases and fictional/deprecated models ONLY (preserve gemini-2.5-flash & gemini-2.5-pro)
  if (provider === 'gemini') {
    const deprecatedOrFictional = [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash',
      'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', '2.5', '2.0', '1.5'
    ];
    if (!cleanUser || deprecatedOrFictional.includes(cleanUser)) {
      cleanUser = 'gemini-2.5-flash';
    }
  }

  const cascade = [];
  if (cleanUser && cleanUser !== 'default') {
    cascade.push(cleanUser);
  }
  for (const m of defaults) {
    if (!cascade.includes(m)) {
      cascade.push(m);
    }
  }
  return cascade;
};

// Quota wait helper with live countdown updates
const waitForQuotaRegeneration = async (seconds, modelName, onProgress) => {
  console.log(`[Worker] Quota exhausted for ${modelName}. Waiting ${seconds}s for quota regeneration...`);
  for (let rem = seconds; rem > 0; rem -= 5) {
    const chunk = Math.min(5, rem);
    if (onProgress) {
      onProgress(30, `Quota API saturé pour [${modelName}] (HTTP 429). Pause intelligente : reprise dans ${rem}s...`);
    }
    await sleep(chunk * 1000);
  }
};

// Strict Document Validation & Normalization: Ensure output is structured and non-empty
const validateExtractedDocument = (parsed, { solveSolutions = false, fileName = '', rawSourceText = '' } = {}) => {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error("Format JSON invalide : aucun objet structuré trouvé.");
  }

  let rawSections = [];
  if (Array.isArray(parsed)) {
    rawSections = parsed;
  } else if (Array.isArray(parsed.sections)) {
    rawSections = parsed.sections;
  } else if (Array.isArray(parsed.items)) {
    rawSections = parsed.items;
  } else if (Array.isArray(parsed.exercises)) {
    rawSections = parsed.exercises;
  } else if (Array.isArray(parsed.exercices)) {
    rawSections = parsed.exercices;
  } else if (Array.isArray(parsed.series)) {
    rawSections = parsed.series;
  } else if (Array.isArray(parsed.serie)) {
    rawSections = parsed.serie;
  } else if (Array.isArray(parsed.questions)) {
    rawSections = parsed.questions;
  } else if (Array.isArray(parsed.parties)) {
    rawSections = parsed.parties;
  } else if (Array.isArray(parsed.content)) {
    rawSections = parsed.content;
  } else if (Array.isArray(parsed.data)) {
    rawSections = parsed.data;
  } else if (Array.isArray(parsed.cours)) {
    rawSections = parsed.cours;
  } else if (parsed.course && Array.isArray(parsed.course.sections)) {
    rawSections = parsed.course.sections;
  } else if (parsed.course && Array.isArray(parsed.course.items)) {
    rawSections = parsed.course.items;
  } else {
    const arrayProp = Object.values(parsed).find(val => Array.isArray(val) && val.length > 0 && typeof val[0] === 'object');
    if (arrayProp) {
      rawSections = arrayProp;
    }
  }

  // Fallback if parsed is directly a single section object
  if (rawSections.length === 0) {
    if (parsed.content || parsed.questions || parsed.exercice || parsed.title || parsed.enonce) {
      rawSections = [parsed];
    }
  }

  if (!rawSections || rawSections.length === 0) {
    throw new Error("Document vide : aucune section ni exercice n'a été extrait par le modèle.");
  }

  // Normalize each section with comprehensive fallbacks for any LLM schema variations
  const normalizedSections = rawSections.map((sec, idx) => {
    if (typeof sec === 'string') {
      return {
        id: `sec-${idx + 1}`,
        title: '',
        content: sec,
        items: [{ type: 'text', text: sec }],
        type: 'content',
        points: '',
        solution: ''
      };
    }
    if (!sec || typeof sec !== 'object') {
      return { id: `sec-${idx + 1}`, title: '', content: '', items: [], type: 'content' };
    }

    const title = sec.title || sec.section_title || sec.titre || sec.name || '';
    let content = typeof sec.content === 'string' ? sec.content : (
      typeof sec.enonce === 'string' ? sec.enonce : (
        typeof sec.body === 'string' ? sec.body : (
          typeof sec.text === 'string' ? sec.text : (
            typeof sec.description === 'string' ? sec.description : ''
          )
        )
      )
    );

    let rawItems = Array.isArray(sec.items) ? sec.items : (Array.isArray(sec.questions) ? sec.questions : []);
    if (rawItems.length === 0 && Array.isArray(sec.sub_questions)) rawItems = sec.sub_questions;

    const items = rawItems.map(it => {
      if (typeof it === 'string') return { type: 'text', text: it };
      if (it && typeof it === 'object') {
        if (!it.text && it.enonce) return { ...it, text: it.enonce };
        if (!it.text && it.question) return { ...it, text: it.question };
        return it;
      }
      return { type: 'text', text: String(it || '') };
    });

    const mergedText = buildUnifiedSectionText({ content, items });
    if (mergedText) {
      content = mergedText;
    }
    if (items.length === 0 && content.trim()) {
      const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
      items.push(...lines.map(line => {
        const isBullet = /^(\d+|[a-zA-Z])[.)]|\*\*(\d+|[a-zA-Z])/.test(line);
        return { type: isBullet ? 'bullet' : 'text', text: line };
      }));
    }

    const rawSolution = typeof sec.solution === 'string' ? sec.solution : (
      typeof sec.corrigé === 'string' ? sec.corrigé : (
        typeof sec.corrige === 'string' ? sec.corrige : (
          typeof sec.answer === 'string' ? sec.answer : ''
        )
      )
    );
    const solution = solveSolutions ? rawSolution : '';

    const points = sec.points !== undefined && sec.points !== null ? sec.points : (sec.bareme || '');
    const cleanedSec = { ...sec };
    if (!solveSolutions) {
      delete cleanedSec.corrigé;
      delete cleanedSec.corrige;
      delete cleanedSec.answer;
      cleanedSec.interactive_answers = [];
    }

    return {
      ...cleanedSec,
      id: sec.id || `sec-${idx + 1}`,
      title,
      content,
      items,
      type: sec.type || (points ? 'exercise' : 'content'),
      points,
      solution
    };
  });

  // Ensure at least one section has substantial content
  const hasSubstantiveContent = normalizedSections.some(sec => {
    if (!sec) return false;
    const title = (sec.title || '').trim();
    const content = (typeof sec.content === 'string' ? sec.content : '').trim();
    const solution = (typeof sec.solution === 'string' ? sec.solution : '').trim();
    const items = Array.isArray(sec.items) ? sec.items : [];

    const hasItemText = items.some(it => {
      if (!it) return false;
      if (typeof it === 'string') return it.trim().length > 5;
      return (it.text && it.text.trim().length > 5) || it.url || it.type === 'table' || it.table_data;
    });

    return title.length > 3 || content.length > 10 || solution.length > 10 || hasItemText;
  });

  if (!hasSubstantiveContent) {
    throw new Error("Document vide : les sections retournées ne contiennent aucun texte, formule ou exercice exploitable.");
  }

  const rootMeta = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  const nestedHeader = (parsed?.header && typeof parsed.header === 'object' && !Array.isArray(parsed.header)) ? parsed.header : {};
  const header = { ...rootMeta, ...nestedHeader };

  const rawTitleCheck = `${header.fiche_title || header.title || ''} ${fileName || ''}`;
  const looksNational =
    header.doc_type === 'national' ||
    header.is_national_exam === true ||
    /^(الامتحان الوطني الموحد|examen national)/i.test((header.fiche_title || '').trim()) ||
    /\bN[SR]\s*\d+/i.test(rawTitleCheck);

  if (looksNational) {
    const resolvedNat = resolveNationalExamMetadata({
      header,
      sections: normalizedSections,
      docName: fileName,
      rawText: rawSourceText,
    });
    header.national_exam_meta = resolvedNat.national_exam_meta;
    if (resolvedNat.fiche_title) {
      header.fiche_title = resolvedNat.fiche_title;
    }
    let natExIdx = 0;
    normalizedSections.forEach((sec) => {
      if (sec && typeof sec === 'object' && !isNationalExamMetaSection(sec)) {
        sec.title = formatNationalExamExerciseTitle(sec, natExIdx++);
      }
    });
  }

  return {
    ...parsed,
    header,
    sections: normalizedSections
  };
};

// ─── Single Model Invocation Drivers ──────────────────────────────────────────

const callGeminiSingleAttempt = async ({ model, base64Data, safeMime, userText, systemContent, apiKey }) => {
  const effectiveKey = (apiKey || '').trim().replace(/^[\"']|[\"']$/g, '') || (process.env.GEMINI_API_KEY || '').trim().replace(/^[\"']|[\"']$/g, '');
  if (!effectiveKey) {
    const err = new Error("Clé API Google Gemini manquante. Veuillez renseigner votre clé API dans les paramètres.");
    err.status = 401;
    err.isAuthError = true;
    throw err;
  }

  const cleanModel = (model || '').trim().replace(/^models\//, '');
  const versions = ['v1beta', 'v1'];
  let lastErr = null;

  for (const apiVersion of versions) {
    const endpoint = `https://generativelanguage.googleapis.com/${apiVersion}/models/${cleanModel}:generateContent?key=${effectiveKey}`;

    const buildPayload = (useHighMediaRes) => ({
      contents: [
        {
          parts: [
            ...(base64Data ? [{
              inlineData: {
                mimeType: safeMime,
                data: base64Data
              }
            }] : []),
            { text: userText }
          ]
        }
      ],
      systemInstruction: {
        parts: [{ text: systemContent }]
      },
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: 65536,
        temperature: 0,
        ...(apiVersion === 'v1beta' && useHighMediaRes ? { mediaResolution: "MEDIA_RESOLUTION_HIGH" } : {})
      }
    });

    try {
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': effectiveKey
        },
        body: JSON.stringify(buildPayload(true))
      });

      if (!res.ok && res.status === 400 && apiVersion === 'v1beta') {
        const firstErr = await res.clone().json().catch(() => ({}));
        const firstMsg = firstErr?.error?.message || '';
        if (/mediaResolution|Unknown name/i.test(firstMsg)) {
          res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': effectiveKey
            },
            body: JSON.stringify(buildPayload(false))
          });
        }
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const status = res.status;
        const msg = errJson?.error?.message || `Erreur HTTP ${status}`;
        const err = new Error(`Gemini [${cleanModel}]: ${msg}`);
        err.status = status;
        err.apiMessage = msg;
        err.isQuotaExceeded = (status === 429 || /resource_exhausted|quota|rate limit/i.test(msg));
        err.isNotFound = (status === 404 || /not found/i.test(msg));
        err.isAuthError = (status === 400 && /API_KEY_INVALID|API key not valid/i.test(msg)) || status === 401 || status === 403;
        lastErr = err;

        if (status === 404 && apiVersion === 'v1beta') {
          continue; // Try v1 before giving up
        }
        throw err;
      }

      const data = await res.json();
      const candidate = data?.candidates?.[0];
      if (!candidate || !candidate.content?.parts) {
        throw new Error(`Gemini [${cleanModel}] n'a retourné aucun contenu.`);
      }

      const nonThoughtParts = candidate.content.parts.filter(p => !p.thought);
      const text = (nonThoughtParts.length > 0 ? nonThoughtParts : candidate.content.parts)
        .map(p => p.text || '')
        .join('');

      if (!text.trim()) {
        throw new Error(`Gemini [${cleanModel}] a produit une réponse textuelle vide.`);
      }

      return text;
    } catch (fetchErr) {
      if (fetchErr.isNotFound && apiVersion === 'v1beta') {
        continue;
      }
      throw fetchErr;
    }
  }

  throw lastErr || new Error(`Gemini [${cleanModel}]: indisponible`);
};

const callClaudeSingleAttempt = async ({ model, base64Data, safeMime, userText, systemContent, apiKey, proxyUrl }) => {
  const endpoint = proxyUrl || 'https://api.anthropic.com/v1/messages';
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['x-api-key'] = apiKey;
  headers['anthropic-version'] = '2023-06-01';

  const isPdf = safeMime === 'application/pdf';
  const sourceBlock = isPdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Data } }
    : { type: 'image', source: { type: 'base64', media_type: safeMime, data: base64Data } };

  const maxTokens = (model.includes('3-7') || model.includes('opus-4') || model.includes('sonnet-4')) ? 16000 : 8192;

  const payload = {
    model,
    max_tokens: maxTokens,
    system: systemContent,
    messages: [
      {
        role: 'user',
        content: [
          sourceBlock,
          { type: 'text', text: userText }
        ]
      }
    ]
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const status = res.status;
    const msg = errJson?.error?.message || `Erreur HTTP ${status}`;
    const err = new Error(`Claude [${model}]: ${msg}`);
    err.status = status;
    err.isQuotaExceeded = (status === 429 || /rate_limit|overloaded/i.test(msg));
    throw err;
  }

  const data = await res.json();
  const text = data?.content?.[0]?.text;
  if (!text || !text.trim()) {
    throw new Error(`Claude [${model}] n'a retourné aucun texte.`);
  }
  return text;
};

const callDeepSeekSingleAttempt = async ({ model, preExtractedPdfText, pageCount, solveSolutions = false, systemContent, apiKey, deepseekUrl }) => {
  const cleanUrl = (deepseekUrl || 'https://api.deepseek.com').trim().replace(/\/$/, '');
  const endpoint = `${cleanUrl}/v1/chat/completions`;

  const userContent = `TEXTE DU DOCUMENT EXTRAIT DU PDF :\n${preExtractedPdfText || ''}\n\n${buildExtractionUserPrompt(pageCount, solveSolutions, '', false)}`;

  const payload = {
    model,
    messages: [
      { role: "system", content: systemContent },
      { role: "user", content: userContent }
    ],
    max_tokens: 8192,
    response_format: !model.includes('reasoner') ? { type: 'json_object' } : undefined,
    temperature: 0
  };

  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const status = res.status;
    const msg = errJson?.error?.message || `Erreur HTTP ${status}`;
    const err = new Error(`DeepSeek [${model}]: ${msg}`);
    err.status = status;
    err.isQuotaExceeded = (status === 429 || /rate limit|quota/i.test(msg));
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new Error(`DeepSeek [${model}] n'a retourné aucun contenu.`);
  }
  return content;
};

const callOpenAISingleAttempt = async ({ model, base64Data, safeMime, preExtractedPdfText, userText, pageCount, systemContent, apiKey }) => {
  const endpoint = 'https://api.openai.com/v1/chat/completions';
  const isReasoning = model.startsWith('o1') || model.startsWith('o3');

  const contentParts = [];
  const isPdf = safeMime && safeMime.includes('pdf');

  if (!isPdf && base64Data) {
    contentParts.push({
      type: 'image_url',
      image_url: {
        url: `data:${safeMime};base64,${base64Data}`,
        detail: 'high'
      }
    });
  }

  const textMsg = (isPdf && preExtractedPdfText)
    ? `TEXTE DU DOCUMENT EXTRAIT DU PDF :\n${preExtractedPdfText}\n\n${userText}`
    : userText;

  contentParts.push({ type: 'text', text: textMsg });

  const payload = {
    model,
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: contentParts }
    ],
    ...(isReasoning
      ? { max_completion_tokens: 25000 }
      : {
          max_tokens: 16000,
          temperature: 0,
          response_format: { type: 'json_object' }
        })
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const status = res.status;
    const msg = errJson?.error?.message || `Erreur HTTP ${status}`;
    const err = new Error(`OpenAI [${model}]: ${msg}`);
    err.status = status;
    err.isQuotaExceeded = (status === 429 || /rate limit|quota/i.test(msg));
    throw err;
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content || !content.trim()) {
    throw new Error(`OpenAI [${model}] n'a retourné aucun contenu.`);
  }
  return content;
};

// ─── Background Task Queue Controller ─────────────────────────────────────────

let isWorkerRunning = false;

// Clean stuck tasks on startup
const initQueue = () => {
  const tasks = readTasks();
  let changed = false;
  tasks.forEach(t => {
    if (t.status === 'processing') {
      t.status = 'pending';
      t.progressMessage = 'Remis en attente après redémarrage du serveur.';
      changed = true;
    }
  });
  if (changed) writeTasks(tasks);
  setTimeout(processQueue, 1500);
};

// Main Queue Processing Loop with Multi-Model Fallback Cascade & Quota Resilience
export const processQueue = async () => {
  if (isWorkerRunning) return;

  const tasks = readTasks();
  const nextTask = tasks.find(t => t.status === 'pending');
  if (!nextTask) {
    isWorkerRunning = false;
    return;
  }

  isWorkerRunning = true;
  const taskId = nextTask.id;
  console.log(`[Worker] Starting extraction task: ${taskId} (${nextTask.fileName})`);

  const updateTaskState = (updates) => {
    const currentTasks = readTasks();
    const idx = currentTasks.findIndex(t => t.id === taskId);
    if (idx !== -1) {
      currentTasks[idx] = { ...currentTasks[idx], ...updates, updatedAt: new Date().toISOString() };
      writeTasks(currentTasks);
    }
  };

  try {
    updateTaskState({
      status: 'processing',
      attempts: (nextTask.attempts || 0) + 1,
      progressPercent: 10,
      progressMessage: 'Initialisation du document et analyse des modèles disponibles...'
    });

    const onProgress = (percent, message) => {
      updateTaskState({ progressPercent: percent, progressMessage: message });
    };

    const provider = nextTask.provider || 'gemini';
    const modelsToTry = resolveModelCascade(provider, nextTask.model);
    console.log(`[Worker] Task ${taskId}: cascade list [${modelsToTry.join(' -> ')}]`);

    const isPdf = (nextTask.fileType && nextTask.fileType.includes('pdf'));
    const safeMime = isPdf ? 'application/pdf' : (nextTask.fileType && nextTask.fileType.includes('/') ? nextTask.fileType : 'image/jpeg');
    const solveSolutions = nextTask.solveSolutions === true;

    let systemContent = (nextTask.customPrompt && nextTask.customPrompt.trim())
      ? nextTask.customPrompt.trim()
      : SYSTEM_PROMPT;
    if (nextTask.customDirectives && nextTask.customDirectives.trim()) {
      systemContent += `\n\n════════════════════════════════════════\n📌 DIRECTIVES SPÉCIALES D'EXTRACTION :\n${nextTask.customDirectives.trim()}\n════════════════════════════════════════`;
    }
    systemContent += solveSolutions ? MOROCCAN_SOLVE_ADDENDUM : NO_SOLUTION_ADDENDUM;

    const hasVisualDocument = provider !== 'deepseek';
    const userText = buildExtractionUserPrompt(
      nextTask.pageCount || 1,
      solveSolutions,
      hasVisualDocument ? '' : (nextTask.preExtractedPdfText || ''),
      hasVisualDocument,
      nextTask.fileName || ''
    );

    let extractedResult = null;
    let usedModel = null;
    const failureLog = [];

    // Cascading model failover loop
    for (let i = 0; i < modelsToTry.length; i++) {
      const currentModel = modelsToTry[i];
      const modelIndex = i + 1;
      const totalModels = modelsToTry.length;
      const baseProgress = 20 + Math.floor((i / totalModels) * 60);

      onProgress(baseProgress, `Essai du modèle [${currentModel}] (${modelIndex}/${totalModels})...`);
      console.log(`[Worker] Task ${taskId}: Trying model ${currentModel} (${modelIndex}/${totalModels})...`);

      let rawText = '';
      let modelSucceeded = false;

      // Inner retry loop for transient network glitches
      const MAX_INNER_RETRIES = 2;
      for (let attempt = 1; attempt <= MAX_INNER_RETRIES; attempt++) {
        try {
          if (provider === 'claude') {
            rawText = await callClaudeSingleAttempt({
              model: currentModel,
              base64Data: nextTask.base64Data,
              safeMime,
              userText,
              systemContent,
              apiKey: nextTask.apiKey,
              proxyUrl: nextTask.proxyUrl
            });
          } else if (provider === 'deepseek') {
            rawText = await callDeepSeekSingleAttempt({
              model: currentModel,
              preExtractedPdfText: nextTask.preExtractedPdfText || '',
              pageCount: nextTask.pageCount || 1,
              solveSolutions,
              systemContent, apiKey: nextTask.apiKey, deepseekUrl: nextTask.deepseekUrl
            });
          } else if (provider === 'openai') {
            rawText = await callOpenAISingleAttempt({
              model: currentModel,
              base64Data: nextTask.base64Data,
              safeMime,
              preExtractedPdfText: nextTask.preExtractedPdfText || '',
              userText,
              pageCount: nextTask.pageCount || 1,
              systemContent,
              apiKey: nextTask.apiKey
            });
          } else {
            // Default: Gemini
            rawText = await callGeminiSingleAttempt({
              model: currentModel,
              base64Data: nextTask.base64Data,
              safeMime,
              userText,
              systemContent,
              apiKey: nextTask.apiKey
            });
          }

          modelSucceeded = true;
          break; // API call succeeded
        } catch (apiErr) {
          const isQuota = Boolean(apiErr.isQuotaExceeded || apiErr.status === 429);
          const isNotFound = Boolean(apiErr.isNotFound || apiErr.status === 404);

          console.warn(`[Worker] Model ${currentModel} attempt ${attempt} failed: ${apiErr.message}`);

          const isAuth = Boolean(apiErr.isAuthError || apiErr.status === 401 || (apiErr.status === 400 && /API_KEY_INVALID|API key not valid/i.test(apiErr.apiMessage || '')));
          if (isAuth) {
            failureLog.push(`${currentModel}: مفتاح API غير صالح`);
            throw new Error(`خطأ في مصادقة مفتاح Google Gemini : المفتاح غير صالح أو منتهي الصلاحية (${apiErr.apiMessage || apiErr.message}). يرجى إدخال مفتاح صالح في صفحة الإعدادات.`);
          }

          if (isNotFound) {
            failureLog.push(`${currentModel}: غير متوفر (404)`);
            break;
          }

          if (isQuota) {
            failureLog.push(`${currentModel}: quota dépassé (429)`);
            const hasMoreModels = i < modelsToTry.length - 1;
            if (hasMoreModels) {
              // Try next model tier which often has separate quota (e.g. Flash vs Pro)
              onProgress(baseProgress, `Quota atteint sur [${currentModel}]. Bascule automatique vers le modèle de secours...`);
              await sleep(2000);
              break;
            } else {
              // If this was the last model, wait for quota regeneration and retry
              await waitForQuotaRegeneration(30, currentModel, onProgress);
              continue;
            }
          }

          // Transient network or server error
          if (attempt < MAX_INNER_RETRIES) {
            onProgress(baseProgress, `Incident temporaire sur [${currentModel}]. Réessai dans 4s...`);
            await sleep(4000);
          } else {
            failureLog.push(`${currentModel}: ${apiErr.message}`);
          }
        }
      }

      if (!modelSucceeded || !rawText.trim()) {
        continue; // Proceed to next model in cascade
      }

      // Model returned text: parse and strictly validate content
      try {
        onProgress(baseProgress + 10, `Validation et contrôle qualité du contenu extrait (${currentModel})...`);
        let parsed;
        try {
          parsed = parseAiJsonResponse(rawText).parsed;
        } catch (_) {
          parsed = parseJsonWithResilience(rawText);
        }
        const validatedDoc = validateExtractedDocument(parsed, {
          solveSolutions,
          fileName: nextTask.fileName || '',
          rawSourceText: nextTask.preExtractedPdfText || '',
        });

        // Document is verified NON-EMPTY with real sections!
        extractedResult = validatedDoc;
        usedModel = currentModel;
        console.log(`[Worker] Task ${taskId}: extraction succeeded with model ${currentModel}! Sections: ${validatedDoc.sections.length}`);
        break; // SUCCESS! Break out of model cascade
      } catch (parseOrValErr) {
        console.warn(`[Worker] Validation failed for model ${currentModel}: ${parseOrValErr.message}`);
        failureLog.push(`${currentModel}: ${parseOrValErr.message}`);
        onProgress(baseProgress + 5, `Contenu incomplet retourné par [${currentModel}]. Bascule vers le modèle suivant...`);
        await sleep(2000);
      }
    }

    // Check if any model in the cascade succeeded
    if (!extractedResult) {
      throw new Error(
        `Tous les modèles testés (${modelsToTry.join(', ')}) ont échoué ou ont retourné un contenu vide.\n` +
        `Détails : ${failureLog.join(' | ')}`
      );
    }

    // Finalize successful extraction
    const header = extractedResult.header || {};
    const sectionsCount = extractedResult.sections.length;

    updateTaskState({
      status: 'completed',
      progressPercent: 100,
      progressMessage: `Fiche extraite avec succès via [${usedModel}] ! (${sectionsCount} sections détectées)`,
      result: extractedResult,
      headerSummary: {
        ficheTitle: header.fiche_title || header.title || nextTask.fileName,
        subject: header.subject || 'Mathématiques',
        detectedLevel: header.detected_level || '2bac_pc_svt',
        docType: header.doc_type || 'course',
        sectionsCount,
        extractedWithModel: usedModel
      },
      // Remove heavy binary payloads
      base64Data: undefined,
      preExtractedPdfText: undefined,
      completedAt: new Date().toISOString(),
      error: null
    });

    console.log(`[Worker] Task ${taskId} successfully completed using model ${usedModel}!`);
  } catch (err) {
    console.error(`[Worker] Task ${taskId} failed completely:`, err.message);
    updateTaskState({
      status: 'failed',
      progressPercent: 0,
      progressMessage: `Échec de l'extraction : ${err.message}`,
      error: err.message,
      result: null, // STRICTLY NULL TO PREVENT EMPTY FILES
      base64Data: undefined,
      preExtractedPdfText: undefined
    });
  } finally {
    isWorkerRunning = false;
    setTimeout(processQueue, 500);
  }
};

// ─── Public CRUD API for Companion Server ─────────────────────────────────────

export const getExtractionTasks = ({ includeResult = false } = {}) => {
  const tasks = readTasks();
  return tasks
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .map(t => {
      if (includeResult) return t;
      const { base64Data, preExtractedPdfText, result, ...meta } = t;
      return {
        ...meta,
        hasResult: Boolean(result)
      };
    });
};

export const getExtractionTaskById = (id) => {
  const tasks = readTasks();
  const task = tasks.find(t => t.id === id);
  if (!task) return null;
  const { base64Data, preExtractedPdfText, ...safeTask } = task;
  return safeTask;
};

export const createExtractionTask = (data) => {
  const tasks = readTasks();
  const id = `TASK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const newTask = {
    id,
    fileName: data.fileName || 'document.pdf',
    fileType: data.fileType || 'application/pdf',
    pageCount: data.pageCount || 1,
    base64Data: data.base64Data || '',
    preExtractedPdfText: data.preExtractedPdfText || '',
    provider: data.provider || 'gemini',
    apiKey: data.apiKey || '',
    model: data.model || '',
    proxyUrl: data.proxyUrl || '',
    deepseekUrl: data.deepseekUrl || '',
    customPrompt: data.customPrompt || '',
    customDirectives: data.customDirectives || '',
    solveSolutions: data.solveSolutions === true,
    status: 'pending',
    progressPercent: 0,
    progressMessage: 'En attente dans la file...',
    attempts: 0,
    maxAttempts: 3,
    error: null,
    result: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  tasks.unshift(newTask);
  writeTasks(tasks);

  setTimeout(processQueue, 100);

  const { base64Data, preExtractedPdfText, ...safeTask } = newTask;
  return safeTask;
};

export const retryExtractionTask = (id, newApiKey = null) => {
  const tasks = readTasks();
  const idx = tasks.findIndex(t => t.id === id);
  if (idx === -1) return null;

  const task = tasks[idx];
  task.status = 'pending';
  task.attempts = 0;
  task.error = null;
  task.progressPercent = 0;
  task.progressMessage = 'Nouvelle tentative programmée...';
  task.updatedAt = new Date().toISOString();
  if (newApiKey) task.apiKey = newApiKey;

  tasks[idx] = task;
  writeTasks(tasks);

  setTimeout(processQueue, 100);
  const { base64Data, preExtractedPdfText, ...safeTask } = task;
  return safeTask;
};

export const deleteExtractionTask = (id) => {
  const tasks = readTasks();
  const filtered = tasks.filter(t => t.id !== id);
  writeTasks(filtered);
  return true;
};

// Initialize on load
initQueue();
