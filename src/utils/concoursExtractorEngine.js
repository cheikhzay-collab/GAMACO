// src/utils/concoursExtractorEngine.js
// Dedicated High-Precision Concours AI Extractor, Moroccan Curriculum Aligner & Audit Engine.
// Strictly scoped to Concours / QCM extraction — leaves Lesson Extractor untouched.

import * as pdfjsLib from 'pdfjs-dist';
import { OFFICIAL_MOROCCAN_SYLLABUS } from './moroccanSyllabus';
import { cropFromPageSnapshot } from './pdfImageExtractor';
import { parseAiJsonResponse } from './safeJsonParser';
import {
  fixLinguisticAndOcrErrors,
  smartFormatMathAndLatex,
  smartNormalizeOptions,
  smartNumberQuestions,
  smartFixBidiMath,
} from './smartExtractorFormatter';
import { getEffectiveExamPrompt } from './extractionPrompts';

if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.mjs',
    import.meta.url
  ).toString();
}

export const GEMINI_DEPRECATED_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-pro',
  'gemini-1.5-flash',
  '2.5',
  '2.0',
  '1.5',
];

export const DEFAULT_GEMINI_CONCOURS_MODEL = 'gemini-2.5-flash';

export const GEMINI_CONCOURS_CASCADE = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemini-pro-latest',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
];

export const normalizeGeminiConcoursModel = (raw) => {
  const clean = String(raw || '').trim().replace(/^models\//, '');
  if (!clean || GEMINI_DEPRECATED_MODELS.includes(clean)) {
    return DEFAULT_GEMINI_CONCOURS_MODEL;
  }
  return clean;
};

export const CONCOURS_PRESETS = [
  {
    id: 'medecine',
    label: 'Médecine / Pharmacie / Dentaire (FMP-FMD)',
    school: 'Médecine / Pharmacie',
    level: '2bac_pc_svt',
    scoringRule: '+1 / 0 (ou -0.25)',
    duration: '1h30',
    calculatorAllowed: false,
  },
  {
    id: 'ensa',
    label: 'ENSA Maroc',
    school: 'ENSA',
    level: '2bac_pc_svt',
    scoringRule: '+1 / -0.25 / 0',
    duration: '1h30',
    calculatorAllowed: false,
  },
  {
    id: 'ensam',
    label: 'ENSAM (Meknès / Casablanca)',
    school: 'ENSAM',
    level: '2bac_pc_svt',
    scoringRule: '+1 / -0.25 / 0',
    duration: '2h00',
    calculatorAllowed: false,
  },
  {
    id: 'encg',
    label: 'ENCG (TAFEM)',
    school: 'ENCG',
    level: '2bac_pc_svt',
    scoringRule: '+3 / -1 / 0',
    duration: '2h00',
    calculatorAllowed: false,
  },
  {
    id: 'iav',
    label: 'IAV Hassan II / APESA',
    school: 'IAV / APESA',
    level: '2bac_pc_svt',
    scoringRule: '+1 / -0.25 / 0',
    duration: '1h30',
    calculatorAllowed: false,
  },
  {
    id: 'ena',
    label: 'ENA Architecture',
    school: 'ENA Architecture',
    level: '2bac_pc_svt',
    scoringRule: 'Barème concours',
    duration: '1h30',
    calculatorAllowed: false,
  },
  {
    id: 'ispits',
    label: 'ISPITS (Sciences Infirmières)',
    school: 'ISPITS',
    level: '2bac_pc_svt',
    scoringRule: '+1 / 0',
    duration: '1h30',
    calculatorAllowed: false,
  },
  {
    id: '2bac_sm',
    label: '2ème Bac Sciences Mathématiques (A/B)',
    school: '2bac_sm',
    level: '2bac_sm',
    scoringRule: '+1 / -0.25 / 0',
    duration: '2h00',
    calculatorAllowed: true,
  },
  {
    id: '2bac_pc_svt',
    label: '2ème Bac Sciences Expérimentales (PC/SVT)',
    school: '2bac_pc_svt',
    level: '2bac_pc_svt',
    scoringRule: '+1 / -0.25 / 0',
    duration: '2h00',
    calculatorAllowed: true,
  },
];

// Syllabus chapter keyword matching for Moroccan Lycée curriculum
const SYLLABUS_KEYWORDS = [
  { pattern: /\b(limite|continuit[eé]|tvi|valeurs?\s*interm[eé]diaires?|asymptote|prolongement)\b|النهايات|الاتصال|القيم الوسيطية/i, titleFr: 'Limites et continuité', titleAr: 'النهايات والاتصال' },
  { pattern: /\b(d[eé]riv[eé]e|d[eé]rivation|tangente|variations?|extremum|convexit[eé]|inflexion|rolle|accroissements?\s*finis|taf)\b|الاشتقاق|التقعر|التزايدات/i, titleFr: 'Dérivation et étude des fonctions', titleAr: 'الاشتقاق ودراسة الدوال' },
  { pattern: /\b(suite|u_n|u_\{?n\+?1\}?|v_n|arithm[eé]tique.*suite|g[eé]om[eé]trique.*suite|r[eé]currence|monotone|adjacente)\b|المتتاليات|الترجع/i, titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
  { pattern: /\b(primitive|antid[eé]riv[eé]e)\b|الدوال الأصلية/i, titleFr: 'Fonctions primitives', titleAr: 'الدوال الأصلية' },
  { pattern: /\\ln\b|\bln\s*\(|logarithm/i, titleFr: 'Fonctions logarithmiques', titleAr: 'الدوال اللوغاريتمية' },
  { pattern: /e\^|\bexp\s*\(|exponentiel/i, titleFr: 'Fonctions exponentielles', titleAr: 'الدوال الأسية' },
  { pattern: /\b(int[eé]grale|int[eé]gration|\\int\b|ipp|aire\s*du\s*domaine|volume\s*de\s*r[eé]volution)\b|التكامل|المكاملة بالأجزاء/i, titleFr: 'Calcul intégral', titleAr: 'الحساب التكاملي' },
  { pattern: /\b([eé]quation\s*diff[eé]rentielle|y''|y'\s*[+-]\s*\d*y)\b|المعادلات التفاضلية/i, titleFr: 'Équations différentielles', titleAr: 'المعادلات التفاضلية' },
  { pattern: /\b(complexe|module|argument|\barg\b|affixe|moivre|euler|rotation.*z'|homoth[eé]tie.*z')\b|الأعداد العقدية|المعيار|العمدة/i, titleFr: 'Nombres complexes', titleAr: 'الأعداد العقدية' },
  { pattern: /\b(espace|sph[eè]re|plan\s*\(?p\)?|produit\s*vectoriel|\\wedge|vecteur\s*normal|distance.*plan|intersection.*sph[eè]re)\b|الهندسة الفضائية|الجداء المتجهي|الفلكة/i, titleFr: "Géométrie analytique dans l'espace", titleAr: 'الهندسة الفضائية' },
  { pattern: /\b(probabilit[eé]|urne|boule|tirage|d[eé]nombrement|binomiale|esp[eé]rance|variance|al[eé]atoire|bayes|conditionnelle|c_n\^|a_n\^)\b|الاحتمالات|التعداد|سحب/i, titleFr: 'Calcul des probabilités', titleAr: 'حساب الاحتمالات' },
  { pattern: /\b(congru|pgcd|ppcm|b[eé]zout|gauss|premier|divisibilit[eé]|mod\b)\b|الحسابيات|التوافق بترديد/i, titleFr: 'Arithmétique dans Z', titleAr: 'الحسابيات في Z' },
  { pattern: /\b(trigonom[eé]tri|sin\b|cos\b|tan\b|arctan|arcsin)\b|الحساب المثلثي/i, titleFr: 'Calcul trigonométrique', titleAr: 'الحساب المثلثي' },
  { pattern: /\b(cin[eé]tique|ordre\s*1|demi-vie|acide|base|ph\b|titrage|oxydo|r[eé]duct|pka|ester|pile|quotient\s*de\s*r[eé]action)\b|الكيمياء|التفاعل|معايرة/i, titleFr: 'Chimie (Programme Bac)', titleAr: 'الكيمياء (المنهاج المغربي)' },
  { pattern: /\b(newton|chute|projectile|oscillateur|pendule|circuit|rc\b|rl\b|rlc\b|onde|diffraction|nucl[eé]aire|radioactiv|rutherford|photon)\b|الفيزياء|الميكانيك|الكهرباء|الموجات/i, titleFr: 'Physique (Programme Bac)', titleAr: 'الفيزياء (المنهاج المغربي)' },
  { pattern: /\b(g[eé]n[eé]tique|mendel|adn|arn|mitose|m[eé]iose|immunit[eé]|anticorps|lymphocyte|synapse|atp|respiration|fermentation|muscle|tectonique)\b|الوراثة|المناعة|العصبية|الجيولوجيا/i, titleFr: 'SVT (Programme Bac)', titleAr: 'علوم الحياة والأرض' },
];

/**
 * Matches a question to the official Moroccan curriculum chapter.
 */
export function matchMoroccanSyllabusChapter(question = {}, levelKey = '2bac_pc_svt') {
  const haystack = `${question.subject || ''} ${question.topic || ''} ${question.context || ''} ${question.question || ''}`;
  const isAr = /[\u0600-\u06FF]/.test(haystack);

  // If question already has a valid chapter label from AI, keep/refine it
  const syllabusList = OFFICIAL_MOROCCAN_SYLLABUS[levelKey] || OFFICIAL_MOROCCAN_SYLLABUS['2bac_pc_svt'] || [];

  for (const ch of syllabusList) {
    const cleanTitleFr = ch.titleFr.replace(/\$.*?\$/g, '').trim().toLowerCase();
    if (
      question.chapter_key === ch.key ||
      (question.chapter_label && question.chapter_label.toLowerCase().includes(cleanTitleFr.slice(0, 12)))
    ) {
      return {
        chapter_key: ch.key,
        chapter_label: isAr ? ch.titleAr : ch.titleFr.replace(/\$\\mathbb\{([A-Z])\}\$/g, '$1'),
        chapter_num: ch.num,
      };
    }
  }

  for (const rule of SYLLABUS_KEYWORDS) {
    if (rule.pattern.test(haystack)) {
      const matchedOfficial = syllabusList.find((c) =>
        c.titleFr.toLowerCase().includes(rule.titleFr.toLowerCase().slice(0, 10))
      );
      return {
        chapter_key: matchedOfficial?.key || null,
        chapter_label: isAr ? (matchedOfficial?.titleAr || rule.titleAr) : (matchedOfficial?.titleFr?.replace(/\$\\mathbb\{([A-Z])\}\$/g, '$1') || rule.titleFr),
        chapter_num: matchedOfficial?.num || null,
      };
    }
  }

  return {
    chapter_key: null,
    chapter_label: question.subject || question.topic || (isAr ? 'عام' : 'Général'),
    chapter_num: null,
  };
}

/**
 * Enhanced Moroccan Curriculum System Prompt strictly built for Concours QCMs.
 */
export function buildConcoursSystemPrompt({
  school = 'Médecine / Pharmacie',
  level = '2bac_pc_svt',
  scoringRule = '+1 / -0.25 / 0',
  withCorrection = false,
  customDirectives = '',
} = {}) {
  const baseDirectives = getEffectiveExamPrompt ? '' : ''; // Intentionally keeping clean dedicated Concours prompt below while honoring user's custom extractor directives if set
  void baseDirectives;

  let userDirectives = customDirectives;
  if (!userDirectives && typeof window !== 'undefined') {
    try {
      const savedDir = localStorage.getItem('lconq_extractor_directives');
      if (savedDir && savedDir.trim()) userDirectives = savedDir.trim();
    } catch {}
  }

  const prompt = `Tu es un Inspecteur Pédagogique Principal et Professeur Agrégé du Secondaire Qualifiant au Maroc (Ministère de l'Éducation Nationale — Orientations Pédagogiques Officielles), spécialiste de la préparation aux Concours d'Accès aux Grandes Écoles Marocaines (${school} — niveau cible : ${level}, barème : ${scoringRule}).

════════════════════════════════════════════════════════════
1. RÈGLE D'OR — FIDÉLITÉ VISUELLE & EXHAUSTIVITÉ 100%
════════════════════════════════════════════════════════════
• Extrais ABSOLUMENT TOUTES les questions QCM des pages fournies, de la première à la dernière, SANS en omettre ni en fusionner une seule.
• PRIORITÉ VISUELLE SUR L'IMAGE : Vérifie chaque racine carrée $\\sqrt{\\dots}$, racine $n$-ième $\\sqrt[n]{\\dots}$, valeur absolue $|\\dots|$, exposant $e^{-x}$, indice $u_{n+1}$, fraction $\\dfrac{a}{b}$, et crochet d'intervalle \`]a; b]\` directement sur l'image de la page ! Ne corrige ni ne devine une valeur numérique : copie EXACTEMENT les données imprimées.
• LANGUE D'ORIGINE STRICTE : Si le document est en ARABE → tout le JSON (questions, options, chapitres, astuces, tricks) DOIT être en ARABE. Si le document est en FRANÇAIS → tout en FRANÇAIS. Ne traduis jamais.
• OPTIONS SÉPARÉES : Chaque question doit contenir ses choix séparés proprement dans "options": ["A) ...", "B) ...", "C) ...", "D) ..."] (ou jusqu'à E si l'original a 5 options). N'amalgame jamais deux choix dans une même chaîne.

════════════════════════════════════════════════════════════
2. CONFORMITÉ STRICTE AU PROGRAMME MAROCAIN (المنهاج المغربي)
════════════════════════════════════════════════════════════
• PROGRAMME OFFICIEL 2ème BAC MAROC (SM-A / SM-B / PC-SVT) :
  ✅ Analyse : Limites usuelles, taux d'accroissement (nombre dérivé), théorème des gendarmes/ordre, croissances comparées, TVI, bijection réciproque $f^{-1}$, dérivation, convexité, suites récurrentes (récurrence + suite auxiliaire + critère de convergence), primitives, IPP ($u, v'$ explicités), changement de variable simple, équations différentielles ($y'=ay+b$, $y''+ay'+by=0$).
  ✅ Algèbre & Géométrie : Nombres complexes (formes algébrique/trigonométrique/exponentielle, Moivre, Euler, transformations), arithmétique dans $\\mathbb{Z}$ (SM), produit scalaire & produit vectoriel marocain $\\overrightarrow{AB} \\wedge \\overrightarrow{AC}$, sphère, dénombrement ($C_n^k, A_n^k, n^p$), probabilités conditionnelles, Bayes, loi binomiale $\\mathcal{B}(n,p)$.
  ✅ Physique-Chimie & SVT : Lois de Newton, RC/RL/RLC, ondes, nucléaire, pH, $Q_r$, cinétique, génétique mendélienne, immunologie, neurophysiologie.
  ⛔ STRICTEMENT INTERDIT DANS LA MÉTHODE OFFICIELLE ("astuce") :
     - ❌ Règle de l'Hôpital (jamais dans "astuce" ! Utilise le taux d'accroissement, factorisation, conjugué, ou croissances comparées).
     - ❌ Développements limités (Taylor-Young, Maclaurin), séries de Fourier/Laplace, matrices d'ordre $\\ge 3$ / diagonalisation / valeurs propres, intégrales généralisées CPGE.
     - Remarque : Si une astuce rapide type concours (comme L'Hôpital ou test de valeurs) aide à gagner 30 secondes au QCM, mets-la UNIQUEMENT dans "trick" avec la mention explicite "(Astuce QCM hors programme Bac)".

• NOTATIONS MAROCAINES OBLIGATOIRES :
  - Intervalles français/marocains : \`[0; +\\infty[\`, \`]-\\infty; 1]\` (point-virgule et crochets ouverts vers l'extérieur, jamais \`(0, \\infty)\`).
  - Produit vectoriel : \`\\overrightarrow{u} \\wedge \\overrightarrow{v}\` (jamais \`\\times\`).
  - Combinaisons / Arrangements : \`C_n^k\`, \`A_n^k\` (jamais \`\\binom{n}{k}\`).
  - Logarithme népérien : \`\\ln\`, domaine \`D_f\`, courbe \`(C_f)\`, différentielle \`\\mathrm{d}x\`.
  - Connecteurs marocains (FR) : \`On a\`, \`D'où\`, \`Or\`, \`Il vient\`, \`Donc\`, \`Par suite\`, \`Ainsi\`.
  - Connecteurs marocains (AR) : \`لدينا\`, \`ومنه\`, \`بما أن ... فإن\`, \`إذن\`, \`حسب مبرهنة ...\`.

════════════════════════════════════════════════════════════
3. FORMAT COMPACT ET PÉDAGOGIQUE DES SOLUTIONS
════════════════════════════════════════════════════════════
• "chapter_label" : Nom exact du chapitre officiel du programme marocain (ex: "Limites et continuité", "Suites numériques", "Nombres complexes", "Calcul intégral", "Probabilités", ou en arabe "النهايات والاتصال"...).
• "difficulty" : "Fondamental" | "Concours" | "Sélectif".
• "astuce" (Méthode Officielle — Programme Marocain) :
  - Titre concis : \`**[Chapitre] — Programme Bac Marocain**\`
  - Étapes claires et compactes (1 étape par ligne avec \`\\n\`, AUCUN calcul sauté, sans bavardage inutile, connecteurs officiels).
  - Conclusion claire : \`**Réponse : [Lettre]) [Valeur]**\`
• "trick" (Flair Concours < 20 secondes) :
  - Commence OBLIGATOIREMENT par \`⚡\`
  - Donne la technique d'élimination ultra-rapide (test $x=0,1$, limites, parité, signe, unité SI, cas particulier, ou astuce hors-programme signalée comme telle) et nomme les mauvaises options éliminées + piège classique.
• "figure_bbox" : Si la question possède un graphe, schéma, repère ou figure géométrique imprimée, fournis \`{"page": <n>, "ymin": 0..1000, "xmin": 0..1000, "ymax": 0..1000, "xmax": 0..1000, "position": "side_by_side" | "below_statement"}\`, sinon \`null\`.

════════════════════════════════════════════════════════════
4. FORMAT JSON DE SORTIE STRICT (UNIQUEMENT UN TABLEAU JSON)
════════════════════════════════════════════════════════════
Retourne UNIQUEMENT un tableau JSON valide \`[ { ... }, ... ]\` (zéro texte autour). Chaque objet contient :
{
  "question_number": 1,
  "context": "Énoncé commun éventuel (sinon chaîne vide)",
  "subject": "Analyse | Algèbre | Complexes | Géométrie | Probabilités | Physique | Chimie | SVT",
  "chapter_label": "Nom officiel du chapitre du programme marocain",
  "difficulty": "Fondamental | Concours | Sélectif",
  "question": "Énoncé complet avec $...$ et $$...$$ (double antislashs dans JSON)",
  "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
  "correct_answer": "B",
  "astuce": "**Chapitre — Programme Bac Marocain**\\n\\nÉtape 1 — ...\\nÉtape 2 — ...\\n\\n**Réponse : B) ...**",
  "trick": "⚡ ...",
  "figure_bbox": null
}
${withCorrection ? '\n⚠️ MODE CORRIGÉ INCLUS ACTIVÉ : Extrais la réponse exacte ("correct_answer") STRICTEMENT depuis les pages de grille/corrigé fournies, puis rédige/structure "astuce" conformément au corrigé officiel et au programme marocain.' : ''}
${userDirectives ? `\n📌 DIRECTIVES UTILISATEUR ADDITIONNELLES :\n${userDirectives}` : ''}`;

  return prompt;
}

/**
 * Extracts layout-ordered text from specific pages of a PDF (supports multi-column & preserves line breaks).
 */
export async function extractLayoutAwarePdfText(file, pageNumbers = []) {
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf }).promise;
  const pages = pageNumbers.length > 0
    ? pageNumbers.filter((p) => p >= 1 && p <= doc.numPages)
    : Array.from({ length: doc.numPages }, (_, i) => i + 1);

  let output = '';
  for (const pageNum of pages) {
    const page = await doc.getPage(pageNum);
    const content = await page.getTextContent();
    // Group items by Y coordinate (bucketed to 4px)
    const linesMap = new Map();
    for (const item of content.items) {
      if (!item.str || !item.str.trim()) continue;
      const y = Math.round((item.transform?.[5] || 0) / 4) * 4;
      const x = item.transform?.[4] || 0;
      if (!linesMap.has(y)) linesMap.set(y, []);
      linesMap.get(y).push({ x, str: item.str });
    }
    // Sort Y descending (top of PDF page to bottom)
    const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
    const pageLines = sortedYs.map((y) => {
      const row = linesMap.get(y).sort((a, b) => a.x - b.x);
      return row.map((r) => r.str).join(' ').replace(/\s+/g, ' ').trim();
    });
    output += `--- PAGE ${pageNum} ---\n${pageLines.join('\n')}\n\n`;
  }
  return output;
}

/**
 * Renders specific PDF page numbers to high-res JPEG/PNG dataUrls for Vision AI + figure cropping.
 */
export async function renderSelectedPdfPages(file, pageNumbers = [], scale = 1.9, format = 'image/jpeg', quality = 0.88) {
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf }).promise;
  const pages = Array.from(new Set(pageNumbers.filter((p) => p >= 1 && p <= doc.numPages))).sort((a, b) => a - b);
  const snapshots = {};

  for (const pageNum of pages) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    snapshots[pageNum] = canvas.toDataURL(format, quality);
  }
  return snapshots;
}

export function chunkRange(from, to, batchSize = 4) {
  const start = Math.max(1, Number(from) || 1);
  const end = Math.max(start, Number(to) || start);
  const batches = [];
  for (let p = start; p <= end; p += batchSize) {
    const batchPages = [];
    for (let k = p; k < p + batchSize && k <= end; k++) {
      batchPages.push(k);
    }
    batches.push(batchPages);
  }
  return batches;
}

function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('token') || '';
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

const cleanDoubleBackslashesDeep = (obj) => {
  if (typeof obj === 'string') return obj.replace(/\\\\([a-zA-Z]+)\b/g, '\\$1');
  if (Array.isArray(obj)) return obj.map(cleanDoubleBackslashesDeep);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const k of Object.keys(obj)) out[k] = cleanDoubleBackslashesDeep(obj[k]);
    return out;
  }
  return obj;
};

const normalizeKeysLower = (obj) => {
  if (Array.isArray(obj)) return obj.map(normalizeKeysLower);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const k of Object.keys(obj)) out[k.toLowerCase()] = normalizeKeysLower(obj[k]);
    return out;
  }
  return obj;
};

export function extractArrayFromAiRaw(rawText) {
  const parsed = parseAiJsonResponse(rawText);
  let arr = null;
  if (Array.isArray(parsed)) arr = parsed;
  else if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.questions)) arr = parsed.questions;
    else if (Array.isArray(parsed.items)) arr = parsed.items;
    else {
      for (const v of Object.values(parsed)) {
        if (Array.isArray(v)) { arr = v; break; }
      }
    }
    if (!arr && (parsed.question || parsed.question_number)) arr = [parsed];
  }
  if (!arr || arr.length === 0) {
    throw new Error("La réponse JSON reçue de l'IA ne contient aucune question exploitable.");
  }
  return cleanDoubleBackslashesDeep(normalizeKeysLower(arr));
}

/**
 * Gemini extraction for a batch of rendered page images + layout text hint.
 */
async function callGeminiConcoursBatch({
  pageNumbers,
  snapshots,
  layoutText,
  systemPrompt,
  userPrompt,
  geminiKey,
  geminiModel,
  signal,
  onProgress,
}) {
  const rawModel = normalizeGeminiConcoursModel(geminiModel);
  const cascade = Array.from(new Set([rawModel, ...GEMINI_CONCOURS_CASCADE]));

  const parts = [];
  for (const pNum of pageNumbers) {
    const dataUrl = snapshots[pNum];
    if (dataUrl) {
      const [meta, b64] = dataUrl.split(',');
      const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
      parts.push({ text: `[IMAGE PAGE ${pNum}]` });
      parts.push({ inlineData: { mimeType: mime, data: b64 } });
    }
  }
  parts.push({
    text: `${userPrompt}\n\n[REPÈRE TEXTE BRUT DES PAGES ${pageNumbers.join(', ')} — NE SERT QU'À AIDER LE REPÉRAGE, PRIORITÉ ABSOLUE AUX IMAGES CI-DESSUS POUR LES SIGNES, RACINES, FRACTIONS ET EXPOSANTS]\n${layoutText}`,
  });

  const basePayload = (allowMediaRes) => ({
    contents: [{ parts }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: 65536,
      temperature: 0,
      ...(allowMediaRes ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {}),
    },
  });

  let lastError = null;
  for (let i = 0; i < cascade.length; i++) {
    const model = cascade[i];
    onProgress?.(`Gemini Vision HD [${model}] (${i + 1}/${cascade.length})...`);

    if (geminiKey && geminiKey.trim()) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey.trim()}`;
        let res = await fetch(endpoint, {
          signal,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey.trim() },
          body: JSON.stringify(basePayload(true)),
        });
        if (!res.ok && res.status === 400) {
          const errClone = await res.clone().json().catch(() => ({}));
          if (/mediaResolution|Unknown name/i.test(errClone?.error?.message || '')) {
            res = await fetch(endpoint, {
              signal,
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey.trim() },
              body: JSON.stringify(basePayload(false)),
            });
          }
        }
        if (res.ok) {
          const data = await res.json();
          const candidate = data?.candidates?.[0];
          const textParts = (candidate?.content?.parts || []).filter((p) => !p.thought);
          const rawText = (textParts.length ? textParts : candidate?.content?.parts || [])
            .map((p) => p.text || '')
            .join('');
          if (rawText.trim()) return extractArrayFromAiRaw(rawText);
        } else {
          const err = await res.json().catch(() => ({}));
          const msg = err?.error?.message || `HTTP ${res.status}`;
          if (res.status === 403 || /leaked|permission_denied|api_key_invalid|api key not valid/i.test(msg)) {
            throw new Error(`Clé Google Gemini révoquée ou invalide (${msg}).`);
          }
          lastError = new Error(`Gemini [${model}] (${res.status}): ${msg}`);
        }
      } catch (err) {
        if (err.name === 'AbortError') throw err;
        if (/révoquée ou invalide|leaked|api_key_invalid|api key not valid/i.test(err.message)) throw err;
        lastError = err;
      }
    }

    // Authenticated server proxy fallback
    try {
      onProgress?.(`Passerelle serveur sécurisée [${model}]...`);
      const pRes = await fetch('/api/gemini/generate', {
        signal,
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          model,
          apiKey: geminiKey || undefined,
          ...basePayload(true),
        }),
      });
      if (pRes.ok) {
        const pData = await pRes.json();
        const candidate = pData?.data?.candidates?.[0];
        const textParts = (candidate?.content?.parts || []).filter((p) => !p.thought);
        const rawText = (textParts.length ? textParts : candidate?.content?.parts || [])
          .map((p) => p.text || '')
          .join('');
        if (rawText.trim()) return extractArrayFromAiRaw(rawText);
      } else {
        const pErr = await pRes.json().catch(() => ({}));
        const msg = pErr?.error || `HTTP ${pRes.status}`;
        lastError = new Error(msg);
        if (pRes.status === 403 || /leaked|api_key_invalid|api key not valid/i.test(msg)) throw lastError;
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      if (/révoquée ou invalide|leaked|api_key_invalid|api key not valid/i.test(err.message)) throw err;
      lastError = err;
    }
  }

  throw lastError || new Error("Tous les modèles Gemini ont échoué sur ce lot.");
}

/**
 * OpenAI Multimodal Vision + Reasoning extraction batch
 */
async function callOpenAIConcoursBatch({
  pageNumbers,
  snapshots,
  layoutText,
  systemPrompt,
  userPrompt,
  openaiKey,
  openaiModel = 'gpt-4o',
  signal,
  onProgress,
}) {
  const model = (openaiModel || 'gpt-4o').trim();
  const isReasoning = model.startsWith('o1') || model.startsWith('o3');
  onProgress?.(`OpenAI [${model}] — Analyse en cours...`);

  const userContent = isReasoning
    ? `${userPrompt}\n\nTEXTE EXTRAIT DES PAGES ${pageNumbers.join(', ')}:\n${layoutText}`
    : [
        ...pageNumbers
          .filter((p) => snapshots[p])
          .map((p) => ({
            type: 'image_url',
            image_url: { url: snapshots[p], detail: 'high' },
          })),
        {
          type: 'text',
          text: `${userPrompt}\n\nRepère texte brut des pages ${pageNumbers.join(', ')}:\n${layoutText}`,
        },
      ];

  const payload = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
    ...(isReasoning
      ? { max_completion_tokens: 16000 }
      : { max_tokens: 16000, temperature: 0 }),
  };

  let rawText = '';
  if (openaiKey && openaiKey.trim()) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey.trim()}` },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        rawText = data?.choices?.[0]?.message?.content || '';
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  if (!rawText) {
    const pRes = await fetch('/api/openai/generate', {
      signal,
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({
        apiKey: openaiKey || undefined,
        model,
        messages: payload.messages,
        max_tokens: 16000,
        temperature: isReasoning ? undefined : 0,
      }),
    });
    if (!pRes.ok) {
      const err = await pRes.json().catch(() => ({}));
      throw new Error(err?.error || `OpenAI HTTP ${pRes.status}`);
    }
    const pData = await pRes.json();
    rawText = pData?.data?.choices?.[0]?.message?.content || '';
  }

  if (!rawText.trim()) throw new Error("OpenAI n'a retourné aucune donnée.");
  return extractArrayFromAiRaw(rawText);
}

/**
 * DeepSeek Extraction Batch (with proxy fallback)
 */
async function callDeepSeekConcoursBatch({
  pageNumbers,
  layoutText,
  systemPrompt,
  userPrompt,
  deepseekKey,
  deepseekUrl = 'https://api.deepseek.com',
  deepseekModel = 'deepseek-reasoner',
  signal,
  onProgress,
}) {
  const rawModel = deepseekModel || 'deepseek-reasoner';
  const model =
    rawModel === 'deepseek-v4-pro' || rawModel === 'deepseek-r1'
      ? 'deepseek-reasoner'
      : rawModel === 'deepseek-v4-flash' || rawModel === 'deepseek-v3'
      ? 'deepseek-chat'
      : rawModel;

  onProgress?.(`DeepSeek [${model}] — Raisonnement sur pages ${pageNumbers.join(', ')}...`);

  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `${userPrompt}\n\nTEXTE DU SUJET (Pages ${pageNumbers.join(', ')}):\n${layoutText}` },
  ];

  let rawText = '';
  if (deepseekKey && deepseekKey.trim()) {
    try {
      const cleanUrl = deepseekUrl.trim().replace(/\/$/, '');
      const res = await fetch(`${cleanUrl}/v1/chat/completions`, {
        signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deepseekKey.trim()}` },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 8192,
          ...(model.includes('reasoner') ? {} : { temperature: 0.1 }),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        rawText = data?.choices?.[0]?.message?.content || '';
      }
    } catch (err) {
      if (err.name === 'AbortError') throw err;
    }
  }

  if (!rawText) {
    const pRes = await fetch('/api/deepseek/generate', {
      signal,
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({
        apiKey: deepseekKey || undefined,
        baseUrl: deepseekUrl,
        model,
        messages,
        max_tokens: 8192,
        temperature: 0.1,
      }),
    });
    if (!pRes.ok) {
      const err = await pRes.json().catch(() => ({}));
      throw new Error(err?.error || `DeepSeek HTTP ${pRes.status}`);
    }
    const pData = await pRes.json();
    rawText = pData?.data?.choices?.[0]?.message?.content || '';
  }

  return extractArrayFromAiRaw(rawText);
}

/**
 * Claude Vision + Streaming Extraction Batch
 */
async function callClaudeConcoursBatch({
  pageNumbers,
  snapshots,
  layoutText,
  systemPrompt,
  userPrompt,
  apiKey,
  proxyUrl,
  claudeModel = 'claude-3-5-sonnet-20241022',
  signal,
  onProgress,
}) {
  const endpoint = proxyUrl || 'https://api.anthropic.com/v1/messages';
  const headers = { 'Content-Type': 'application/json' };
  if (proxyUrl) {
    if (apiKey) headers['x-api-key'] = apiKey;
  } else {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  }

  const contentBlocks = [];
  for (const pNum of pageNumbers) {
    const dataUrl = snapshots[pNum];
    if (dataUrl) {
      const [meta, b64] = dataUrl.split(',');
      const mime = (meta.match(/data:(.*?);/) || [])[1] || 'image/jpeg';
      contentBlocks.push({
        type: 'image',
        source: { type: 'base64', media_type: mime, data: b64 },
      });
    }
  }
  contentBlocks.push({
    type: 'text',
    text: `${userPrompt}\n\nRepère texte brut des pages ${pageNumbers.join(', ')}:\n${layoutText}`,
  });

  const res = await fetch(endpoint, {
    signal,
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: claudeModel,
      max_tokens: 16000,
      stream: true,
      system: systemPrompt,
      messages: [{ role: 'user', content: contentBlocks }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Claude ${res.status}: ${err?.error?.message || err?.message || JSON.stringify(err)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    for (const line of chunk.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();
      if (data === '[DONE]') break;
      try {
        const evt = JSON.parse(data);
        if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta') {
          accumulated += evt.delta.text;
          const qCount = (accumulated.match(/"question_number"/g) || []).length;
          onProgress?.(`Claude Vision — ${qCount} questions détectées (${(accumulated.length / 1000).toFixed(1)}k)...`);
        }
      } catch {}
    }
  }

  return extractArrayFromAiRaw(accumulated);
}

/**
 * Full High-Precision Multi-Batch Concours PDF Extraction Orchestrator
 */
export async function runConcoursExtractionPipeline({
  pdfFile,
  provider = 'gemini',
  mode = 'simple',
  pageFrom = 1,
  pageTo = 10,
  correctionPageFrom = 1,
  correctionPageTo = 1,
  school = 'Médecine / Pharmacie',
  level = '2bac_pc_svt',
  scoringRule = '+1 / -0.25 / 0',
  credentials = {},
  signal,
  onProgress,
}) {
  const batches = chunkRange(pageFrom, pageTo, mode === 'with_correction' ? 8 : 4);
  const systemPrompt = buildConcoursSystemPrompt({
    school,
    level,
    scoringRule,
    withCorrection: mode === 'with_correction',
  });

  // Collect all pages needed to render & extract text
  const allQuestionPages = Array.from(
    { length: Math.max(1, pageTo - pageFrom + 1) },
    (_, i) => pageFrom + i
  );
  const allCorrectionPages =
    mode === 'with_correction'
      ? Array.from(
          { length: Math.max(1, correctionPageTo - correctionPageFrom + 1) },
          (_, i) => correctionPageFrom + i
        )
      : [];

  const uniquePagesToRender =
    provider === 'deepseek'
      ? []
      : Array.from(new Set([...allQuestionPages, ...allCorrectionPages]));

  onProgress?.('Rendu haute définition des pages du concours...');
  const snapshots =
    uniquePagesToRender.length > 0
      ? await renderSelectedPdfPages(pdfFile, uniquePagesToRender, 1.9, 'image/jpeg', 0.9)
      : {};

  let correctionTextHint = '';
  if (mode === 'with_correction' && allCorrectionPages.length > 0) {
    correctionTextHint = await extractLayoutAwarePdfText(pdfFile, allCorrectionPages);
  }

  const allRawQuestions = [];
  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    const batchPages = batches[bIdx];
    const batchRangeLabel = `Pages ${batchPages[0]}–${batchPages[batchPages.length - 1]}`;
    onProgress?.(`Lot ${bIdx + 1}/${batches.length} (${batchRangeLabel})...`);

    const batchLayoutText = await extractLayoutAwarePdfText(pdfFile, batchPages);
    const pagesForBatchVision =
      mode === 'with_correction'
        ? Array.from(new Set([...batchPages, ...allCorrectionPages]))
        : batchPages;

    const userPrompt =
      mode === 'with_correction'
        ? `Extrais TOUTES les questions QCM visibles sur les pages ${batchPages.join(', ')} et associe à chacune la réponse officielle exacte tirée des pages de corrigé (${allCorrectionPages.join(', ')}).\n${correctionTextHint ? `TEXTE DU CORRIGÉ OFFICIEL:\n${correctionTextHint}\n` : ''}\nRédige l'astuce conformément au programme marocain et au corrigé officiel.`
        : `Extrais TOUTES les questions QCM des pages ${batchPages.join(', ')} de la première à la dernière sans en omettre aucune. Rédige pour chacune une méthode officielle stricte conforme au Programme Marocain ("astuce") et une astuce rapide d'élimination ("trick").`;

    let batchQuestions;
    if (provider === 'openai') {
      batchQuestions = await callOpenAIConcoursBatch({
        pageNumbers: pagesForBatchVision,
        snapshots,
        layoutText: batchLayoutText,
        systemPrompt,
        userPrompt,
        openaiKey: credentials.openaiKey,
        openaiModel: credentials.openaiModel,
        signal,
        onProgress,
      });
    } else if (provider === 'deepseek') {
      batchQuestions = await callDeepSeekConcoursBatch({
        pageNumbers: batchPages,
        layoutText: batchLayoutText,
        systemPrompt,
        userPrompt,
        deepseekKey: credentials.deepseekKey,
        deepseekUrl: credentials.deepseekUrl,
        deepseekModel: credentials.deepseekModel,
        signal,
        onProgress,
      });
    } else if (provider === 'claude') {
      batchQuestions = await callClaudeConcoursBatch({
        pageNumbers: pagesForBatchVision,
        snapshots,
        layoutText: batchLayoutText,
        systemPrompt,
        userPrompt,
        apiKey: credentials.apiKey,
        proxyUrl: credentials.proxyUrl,
        claudeModel: credentials.claudeModel,
        signal,
        onProgress,
      });
    } else {
      batchQuestions = await callGeminiConcoursBatch({
        pageNumbers: pagesForBatchVision,
        snapshots,
        layoutText: batchLayoutText,
        systemPrompt,
        userPrompt,
        geminiKey: credentials.geminiKey,
        geminiModel: credentials.geminiModel,
        signal,
        onProgress,
      });
    }

    allRawQuestions.push(...batchQuestions);
  }

  onProgress?.('Cropping automatique des figures & alignement Programme Marocain...');
  const enhanced = await auditAndEnhanceConcoursQuestions(allRawQuestions, {
    levelKey: level,
    snapshots,
  });

  return enhanced;
}

/**
 * Normalizes, auto-crops figures from PDF snapshots, aligns to Moroccan Syllabus, and builds quality report.
 */
export async function auditAndEnhanceConcoursQuestions(rawQuestions, { levelKey = '2bac_pc_svt', snapshots = {} } = {}) {
  const numbered = smartNumberQuestions(rawQuestions || []);
  const results = [];

  for (let i = 0; i < numbered.length; i++) {
    const q = numbered[i];
    const cleanQ = smartFixBidiMath(q.question || '');
    const cleanCtx = smartFixBidiMath(q.context || '');
    const cleanAstuce = smartFixBidiMath(q.astuce || '');
    const cleanTrick = smartFixBidiMath(q.trick || '');

    const chapterMatch = matchMoroccanSyllabusChapter(
      { ...q, question: cleanQ, context: cleanCtx },
      levelKey
    );

    // Crop geometric figure if figure_bbox was detected and we don't already have an image
    let image = q.image || '';
    let imagePosition = q.imagePosition || 'below_statement';
    if (!image && q.figure_bbox && typeof q.figure_bbox === 'object') {
      const pNum = Number(q.figure_bbox.page);
      const snap = snapshots[pNum];
      if (snap && q.figure_bbox.xmax > q.figure_bbox.xmin && q.figure_bbox.ymax > q.figure_bbox.ymin) {
        try {
          image = await cropFromPageSnapshot(snap, q.figure_bbox, 10);
          imagePosition = q.figure_bbox.position === 'side_by_side' ? 'side_by_side' : 'below_statement';
        } catch (err) {
          console.warn(`[ConcoursCrop] Q${q.question_number} crop skipped:`, err.message);
        }
      }
    }

    results.push({
      id: q.id || crypto.randomUUID(),
      question_number: q.question_number || i + 1,
      context: cleanCtx,
      subject: q.subject || 'Général',
      chapter_key: chapterMatch.chapter_key,
      chapter_label: chapterMatch.chapter_label,
      difficulty: q.difficulty || 'Concours',
      question: cleanQ,
      options: smartNormalizeOptions(q.options),
      correct_answer: q.correct_answer || 'A',
      astuce: cleanAstuce,
      trick: cleanTrick,
      image,
      imagePosition,
      imageSize: q.imageSize || 'medium',
    });
  }

  return results;
}

/**
 * Computes quality & Moroccan curriculum compliance audit for UI feedback.
 */
export function evaluateConcoursQuality(questions = []) {
  const issues = [];
  let hospitalLeakCount = 0;
  let emptyOptionCount = 0;
  let unbalancedMathCount = 0;
  let missingAstuceCount = 0;
  const chaptersCount = {};

  questions.forEach((q, idx) => {
    const qNum = q.question_number || idx + 1;
    const astuceLower = String(q.astuce || '').toLowerCase();

    if (/h[ôo]pital|taylor|développement\s*limité|maclaurin|لوبيتال|تايلور/i.test(astuceLower)) {
      hospitalLeakCount++;
      issues.push({ qNum, type: 'syllabus', msg: `Q${qNum}: Mention hors-programme (Hôpital/Taylor) détectée dans la méthode officielle.` });
    }
    const emptyOpts = (q.options || []).filter((o) => !String(o || '').replace(/^[A-E][).]\s*/i, '').trim());
    if (emptyOpts.length > 0) {
      emptyOptionCount++;
      issues.push({ qNum, type: 'options', msg: `Q${qNum}: ${emptyOpts.length} option(s) vide(s).` });
    }
    const withoutDisplay = String(q.question || '').replace(/\$\$[\s\S]*?\$\$/g, '');
    if (((withoutDisplay.match(/(?<!\\)\$/g) || []).length % 2) !== 0) {
      unbalancedMathCount++;
      issues.push({ qNum, type: 'latex', msg: `Q${qNum}: Délimiteur LaTeX $ non fermé.` });
    }
    if (!q.astuce || q.astuce.trim().length < 25) {
      missingAstuceCount++;
      issues.push({ qNum, type: 'solution', msg: `Q${qNum}: Solution Programme Marocain incomplète.` });
    }

    const ch = q.chapter_label || q.subject || 'Général';
    chaptersCount[ch] = (chaptersCount[ch] || 0) + 1;
  });

  const penalty = hospitalLeakCount * 10 + emptyOptionCount * 8 + unbalancedMathCount * 6 + missingAstuceCount * 4;
  const score = questions.length === 0 ? 0 : Math.max(0, Math.min(100, 100 - Math.round(penalty / Math.max(1, questions.length / 4))));

  return {
    score,
    issues,
    chaptersCount,
    stats: {
      total: questions.length,
      hospitalLeakCount,
      emptyOptionCount,
      unbalancedMathCount,
      missingAstuceCount,
    },
  };
}

/**
 * Repairs local formatting, LaTeX delimiters, Arabic/French OCR, and syllabus tags without AI cost.
 */
export function repairConcoursQuestionsLocally(questions = [], levelKey = '2bac_pc_svt') {
  return smartNumberQuestions(questions).map((q, idx) => {
    const cleanQ = smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(q.question || '')));
    const cleanCtx = smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(q.context || '')));
    const cleanAstuce = smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(q.astuce || '')));
    const cleanTrick = smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(q.trick || '')));
    const chapterMatch = matchMoroccanSyllabusChapter({ ...q, question: cleanQ }, levelKey);
    return {
      ...q,
      question_number: idx + 1,
      question: cleanQ,
      context: cleanCtx,
      astuce: cleanAstuce,
      trick: cleanTrick,
      chapter_key: q.chapter_key || chapterMatch.chapter_key,
      chapter_label: q.chapter_label || chapterMatch.chapter_label,
      options: smartNormalizeOptions(q.options),
    };
  });
}

/**
 * Copilot / Batch Moroccan Solver — uses Gemini Direct OR authenticated server proxy (/api/gemini/generate).
 */
export async function runConcoursCopilotAction({
  action = 'moroccan_solve',
  question,
  level = '2bac_pc_svt',
  geminiKey = '',
  geminiModel = DEFAULT_GEMINI_CONCOURS_MODEL,
}) {
  const isAr = /[\u0600-\u06FF]/.test(`${question.question} ${question.context}`);
  const model = normalizeGeminiConcoursModel(geminiModel);

  let taskInstruction;
  if (action === 'variant') {
    taskInstruction = `Génère une VARIANTE inédite équivalente (même chapitre et compétence du programme marocain, nouvelles valeurs numériques/fonctions) avec 4 options plausibles, la réponse exacte, la méthode programme marocain et le trick ⚡.`;
  } else if (action === 'harder') {
    taskInstruction = `Transforme cette question en question SÉLECTIVE de concours marocain (plus fine, distracteurs réalistes) tout en restant 100% dans le programme Bac Marocain.`;
  } else if (action === 'easier') {
    taskInstruction = `Adapte cette question en application directe et pédagogique de niveau Bac Marocain.`;
  } else {
    taskInstruction = `Rédige un CORRIGÉ MODÈLE 100% CONFORME AU PROGRAMME MAROCAIN ("astuce") :
- INTERDICTION ABSOLUE d'utiliser la règle de l'Hôpital ou des outils hors programme Bac dans "astuce" (utilise taux d'accroissement, croissances comparées, TVI, TAF, IPP, produit vectoriel $\\wedge$).
- Identifie le chapitre exact dans "chapter_label".
- Ajoute une astuce concours ultra-rapide <20s dans "trick" commençant par ⚡.`;
  }

  const sys = `Tu es Inspecteur Principal de Mathématiques/Sciences du Baccalauréat Marocain (niveau ${level}).
Langue obligatoire : ${isAr ? 'ARABE (العربية) uniquement' : 'FRANÇAIS uniquement'}.
Notations marocaines strictes : intervalles \`]a; b]\`, $\\overrightarrow{u} \\wedge \\overrightarrow{v}$, $C_n^k$, $\\ln$, $D_f$, $(C_f)$.
Retourne UNIQUEMENT un objet JSON valide :
{
  "question": "...",
  "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
  "correct_answer": "A",
  "chapter_label": "Nom du chapitre du programme marocain",
  "astuce": "**Chapitre — Programme Bac Marocain**\\n\\nÉtape 1 — ...\\n\\n**Réponse : X) ...**",
  "trick": "⚡ ..."
}`;

  const prompt = `${taskInstruction}\n\nQuestion actuelle :\n${question.context ? `Contexte: ${question.context}\n` : ''}Énoncé: ${question.question}\nOptions:\n${(question.options || []).join('\n')}\nRéponse indiquée: ${question.correct_answer || '?'}`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    systemInstruction: { parts: [{ text: sys }] },
    generationConfig: { responseMimeType: 'application/json', temperature: 0.15 },
  };

  let rawText = '';
  if (geminiKey && geminiKey.trim()) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey.trim() },
          body: JSON.stringify(payload),
        }
      );
      if (res.ok) {
        const d = await res.json();
        const parts = (d?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
        rawText = parts.map((p) => p.text || '').join('');
      }
    } catch {}
  }

  if (!rawText) {
    const pRes = await fetch('/api/gemini/generate', {
      method: 'POST',
      headers: getAuthHeaders(),
      credentials: 'include',
      body: JSON.stringify({ model, apiKey: geminiKey || undefined, ...payload }),
    });
    if (!pRes.ok) {
      const err = await pRes.json().catch(() => ({}));
      throw new Error(err?.error || `Erreur Copilot (${pRes.status})`);
    }
    const pData = await pRes.json();
    const parts = (pData?.data?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought);
    rawText = parts.map((p) => p.text || '').join('');
  }

  const parsed = parseAiJsonResponse(rawText);
  const obj = cleanDoubleBackslashesDeep(normalizeKeysLower(Array.isArray(parsed) ? parsed[0] : parsed));
  const chapterMatch = matchMoroccanSyllabusChapter({ ...question, ...obj }, level);

  return {
    ...question,
    question: smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(obj.question || question.question))),
    options: smartNormalizeOptions(obj.options || question.options),
    correct_answer: String(obj.correct_answer || question.correct_answer || 'A').toUpperCase().replace(/[^A-E]/g, '') || 'A',
    chapter_label: obj.chapter_label || question.chapter_label || chapterMatch.chapter_label,
    chapter_key: chapterMatch.chapter_key || question.chapter_key,
    astuce: smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(obj.astuce || question.astuce))),
    trick: smartFixBidiMath(smartFormatMathAndLatex(fixLinguisticAndOcrErrors(obj.trick || question.trick))),
  };
}
