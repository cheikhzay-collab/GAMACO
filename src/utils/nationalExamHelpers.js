/**
 * nationalExamHelpers.js — L'CONQ / GAMACO
 * Domain detection, normalization, metadata extraction and sorting for Moroccan National Exams.
 */

import {
  FIGURE_TOKEN_GLOBAL_RE,
  getSectionImageEntries,
  getImageItemUrl,
  hasFigureToken,
  isSideFigurePosition,
  isStandaloneFigureLine,
  normalizeFigurePosition,
  resolveSideFigureWidthPct,
  stripFigureTokens,
} from './figureShortcodes.js';

export const NATIONAL_EXAM_DOMAINS = [
  { id: 'all', labelAr: 'جميع المجالات', labelFr: 'Tous les domaines', icon: '📚', color: '#005086' },
  { id: 'analysis', labelAr: 'دراسة الدوال وحساب التكامل', labelFr: 'Analyse & Intégrales', icon: '📈', color: '#2563eb' },
  { id: 'suites', labelAr: 'المتتاليات العددية', labelFr: 'Suites Numériques', icon: '🔢', color: '#0891b2' },
  { id: 'complexes', labelAr: 'الأعداد العقدية', labelFr: 'Nombres Complexes', icon: '🌐', color: '#7c3aed' },
  { id: 'geometrie', labelAr: 'الهندسة الفضائية', labelFr: "Géométrie dans l'Espace", icon: '📐', color: '#d97706' },
  { id: 'probabilites', labelAr: 'حساب الاحتمالات', labelFr: 'Calcul des Probabilités', icon: '🎲', color: '#059669' },
  { id: 'arithmetique', labelAr: 'الحسابيات (علوم رياضية)', labelFr: 'Arithmétique (SM)', icon: '➗', color: '#dc2626' },
  { id: 'structures', labelAr: 'البنيات الجبرية (علوم رياضية)', labelFr: 'Structures Algébriques', icon: '🏛️', color: '#4f46e5' },
];

const VALID_DOMAIN_IDS = new Set(NATIONAL_EXAM_DOMAINS.filter(d => d.id !== 'all').map(d => d.id));
const CANONICAL_DOMAIN_ORDER = ['analysis', 'suites', 'complexes', 'geometrie', 'probabilites', 'arithmetique', 'structures'];

/**
 * Shared prompt instructions injected into AI National Exam extractors so newly imported
 * exams tag each exercise and `subject_components` accurately using official Moroccan Bac rules.
 */
export const NATIONAL_EXAM_CLASSIFICATION_PROMPT = `
RÈGLES STRICTES DE CLASSIFICATION DES COMPOSANTES ET DOMAINES (EXAMEN NATIONAL MAROCAIN — PC / SVT / AGRI & SM) :
1. Les 5 composantes officielles d'un Examen National (PC / SVT / Agronomie) sont :
   - "analysis" (📈 Analyse & Intégrales / Étude de Fonctions — 8 à 11 pts) : Problème d'étude de fonction (limites, continuité, dérivabilité, tableau de variations, branches infinies, courbe (C_f), fonctions ln/exp, intégrale, calcul d'aire). ATTENTION : la mention "repère orthonormé (O, i, j)" dans l'étude de courbe appartient à "analysis" et JAMAIS à "geometrie" !
   - "suites" (🔢 Suites Numériques — 3 à 4 pts) : Exercice indépendant de suites OU dernière partie du Problème (u_{n+1} = f(u_n)). Si le Problème d'Analyse se termine par une suite u_{n+1} = f(u_n), classe sa composante principale en "analysis" ET attribue "domains": ["analysis", "suites"] pour que l'examen apparaisse sous les deux filtres.
   - "complexes" (🌐 Nombres Complexes — ~3 pts) : Présence de i, conjugué \\bar{z}, module, argument, affixe, forme trigonométrique/exponentielle, translation/homothétie/rotation dans le plan complexe.
   - "geometrie" (📐 Géométrie dans l'Espace — ~3 pts) : Repère de l'espace (O, i, j, k), produit scalaire, produit vectoriel (\\wedge), équation de plan (P), sphère (S), droite dans l'espace.
   - "probabilites" (🎲 Calcul des Probabilités — 2.5 à 3 pts) : Urne, boules, tirage, événements, probabilité conditionnelle, variable aléatoire, loi binomiale.
   - (Sciences Mathématiques uniquement si applicable) : "arithmetique" et "structures".
2. Pour chaque exercice / problème dans "sections", extrais obligatoirement :
   - "domain": identifiant principal parmi ("analysis" | "suites" | "complexes" | "geometrie" | "probabilites" | "arithmetique" | "structures")
   - "domains": tableau des identifiants couverts (ex: ["analysis"] ou ["analysis", "suites"] si le Problème inclut une partie suite).
3. Dans "national_exam_meta.subject_components", liste fidèlement les exercices/problème avec {"name", "topic", "points", "domain", "domains"}.`.trim();

/**
 * Returns true if a section holds non-exercise metadata (instructions, subject components, notations).
 */
export function isNationalExamMetaSection(section) {
  if (!section) return true;
  const title = (section.title || section.name || '').toLowerCase().trim();
  if (!title) return false;
  if (/\b(?:exercice|probl[èe]me)\b|تمرين|مسألة/i.test(title)) return false;
  return /composante|instruction|notation|consigne|تعليمات|مكونات|رموز/i.test(title);
}

const extractSectionPoints = (section) => {
  const num = parseFloat(section?.points);
  if (Number.isFinite(num) && num > 0) return num;
  const m = String(section?.title || section?.name || '').match(/(\d+(?:[.,]\d+)?)\s*(?:pts?|points?|نقطة|نقط|ن)\b/i);
  return m ? parseFloat(m[1].replace(',', '.')) || 0 : 0;
};

/**
 * Detect ALL mathematical domains covered by an exercise/problem section.
 * Returns an ordered array `[primaryDomain, ...secondaryDomains]`:
 * - Any Problème / function study (`ln`, `exp`, variations, `(C_f)`, intégrale, 8-11 pts) -> primary `'analysis'`.
 * - If that Problème also contains a sequence part (`u_{n+1} = f(u_n)`), returns `['analysis', 'suites']`.
 * - Never misclassifies 2D `"repère orthonormé (O, i, j)"` in Analyse as `'geometrie'`.
 */
export function detectExerciseDomains(section, examContext = {}) {
  if (!section || isNationalExamMetaSection(section)) return [];

  const title = String(section.title || section.name || '');
  const header = String(section.section_header || '');
  const content = String(section.content || section.description || '');
  const itemsText = Array.isArray(section.items)
    ? section.items.map(it => (typeof it === 'string' ? it : (it?.text || ''))).join(' ')
    : '';
  const text = `${title} ${header} ${content} ${itemsText}`.toLowerCase();
  const points = extractSectionPoints(section);

  const branchSource = `${examContext?.branchKey || ''} ${examContext?.branch || ''} ${examContext?.level || ''} ${examContext?.title || ''}`;
  const isSmBranch = /sciences?\s*math|علوم\s*رياضية|2bac_sm|\bsm\b/i.test(branchSource);

  const isProbleme = /\bprobl[èe]me\b|مسألة/i.test(`${title} ${header}`) || points >= 7;

  // 1. Structures algébriques (SM-specific algebraic structures only)
  const isStructures = (isSmBranch || /\bloi de composition interne\b|قانون تركيب داخلي/i.test(text)) &&
    /\b(?:loi de composition interne|sous-groupe|groupe commutatif|anneau commutatif|anneau unitaire|corps commutatif|morphisme|homomorphisme)\b|زمرة|بنيات جبرية|قانون تركيب داخلي|حلقة واحدية/i.test(text);

  // 2. Arithmétique (SM-specific modular arithmetic / divisibility, never "première partie")
  const isArithmetique = /\b(?:arithm[ée]tique|congruence|pgcd|ppcm|b[ée]zout|fermat|gauss|divisibilit[ée]|nombres?\s+premiers?|premiers\s+entre\s+eux)\b|\\equiv|حسابيات|موافقات|أوليان فيما بينهما/i.test(text);

  // 3. Géométrie dans l'espace (3D indicators only — NEVER bare "repère orthonormé")
  const has3DPoint = /[a-z]\s*\(\s*-?\d+(?:[.,]\d+)?\s*[,;]\s*-?\d+(?:[.,]\d+)?\s*[,;]\s*-?\d+(?:[.,]\d+)?\s*\)/i.test(text);
  const has3DFrame = /\\(?:vec|overrightarrow)\s*\{\s*k\s*\}|produit\s+vectoriel|\\wedge\b|جداء\s+متجهي/i.test(text);
  const isGeometrie = has3DPoint || has3DFrame ||
    /\b(?:dans\s+l['’]espace|g[ée]om[ée]trie\s+dans\s+l['’]espace|sph[èe]re|produit\s+scalaire|vecteur\s+normal|[ée]quation\s+cart[ée]sienne\s+d['’]un\s+plan|repr[ée]sentation\s+param[ée]trique|plan\s+\([pqr]\)|distance\s+d['’]un\s+point\s+[àa]\s+(?:un\s+plan|une\s+droite))\b|في\s+الفضاء|الهندسة\s+الفضائية|فلكة|جداء\s+سلمي|متجهة\s+منظمية|معادلة\s+(?:ديكارتية\s+)?لمستوى/i.test(text);

  // 4. Calcul des Probabilités
  const isProbabilites = /\b(?:probabilit[ée]s?|urne|boules?|tirage|tirer|indiscernables?\s+au\s+toucher|variable\s+al[ée]atoire|loi\s+binomiale|esp[ée]rance\s+math[ée]matique|[ée]v[ée]nements?\s+(?:ind[ée]pendants?|contraire)|pi[èe]ce\s+de\s+monnaie|d[ée]s?\s+cubiques?|jetons?|sch[ée]ma\s+de\s+bernoulli)\b|احتمال|احتمالات|صندوق|كرات|سحب|متغير\s+عشوائي|أمل\s+رياضي|لا\s+يمكن\s+التمييز/i.test(text);

  // 5. Nombres Complexes
  const hasComplexAlgebra = /\b(?:nombres?\s+complexes?|plan\s+complexe|affixe|forme\s+(?:alg[ée]brique|trigonom[ée]trique|exponentielle)|cocyclique|module\s+et\s+argument|\\arg\s*\()\b|\\overline\{?z\}?|\\bar\{z\}|e\^\{?i\s*(?:\\frac|\\pi|\\theta)|الأعداد\s+العقدية|عدد\s+عقدي|لحق|الشكل\s+المثلثي|الشكل\s+الأسي|عمدة/i.test(text);
  const hasComplexTransform = hasComplexAlgebra && /\b(?:rotation|translation|homoth[ée]tie|image\s+du\s+point)\b|دوران|تحاكي|إزاحة/i.test(text);
  const isComplexes = hasComplexAlgebra || hasComplexTransform;

  // 6. Analyse & Étude de fonctions + Intégration
  const hasStrongAnalysisKeywords = /\b(?:[ée]tude\s+de\s+fonctions?|tableau\s+de\s+variations?|variations?\s+de\s+[fgh]|branches?\s+infinies?|asymptote|point\s+d['’]inflexion|convexit[ée]|concavit[ée]|d[ée]rivable|d[ée]riv[ée]e|primitive|int[ée]grale?|aire\s+du\s+domaine|valeurs\s+interm[ée]diaires|\btvi\b|fonction\s+r[ée]ciproque|bijection|courbe\s+repr[ée]sentative|domaine\s+de\s+d[ée]finition|fonction\s+num[ée]rique|\(c_?[fgh]\)|\\mathcal\{c\})\b|\\int\b|جدول\s+التغيرات|الفروع\s+اللانهائية|مقارب|منحنى|دالة\s+مشتقة|دالة\s+أصلية|حساب\s+التكامل|تكامل|المساحة|القيم\s+الوسيطية|الدالة\s+العكسية|دراسة\s+دالة/i.test(text);
  const isAnalysis = isProbleme || hasStrongAnalysisKeywords;

  // 7. Suites Numériques (independent OR nested inside Problème as u_{n+1} = f(u_n))
  const isSuites = /\b(?:suite\s+num[ée]rique|suite\s+r[ée]currente|suite\s+(?:arithm[ée]tique|g[ée]om[ée]trique)|terme\s+g[ée]n[ée]ral|monotonie|major[ée]e?|minor[ée]e?|born[ée]e?|convergente|diverge|par\s+r[ée]currence|r[ée]currence)\b|[uvw]_\{?n(?:\+1)?\}?\s*=|\([uvw]_n\)|متتالية|الترجع|متقاربة|رتابة/i.test(text);

  // Explicit saved domains (normalized to canonical IDs)
  const savedExplicit = [];
  if (Array.isArray(section.domains)) {
    section.domains.forEach(d => {
      const id = String(d || '').trim().toLowerCase();
      if (VALID_DOMAIN_IDS.has(id) && !savedExplicit.includes(id)) savedExplicit.push(id);
    });
  }
  if (typeof section.domain === 'string') {
    const id = section.domain.trim().toLowerCase();
    if (VALID_DOMAIN_IDS.has(id) && !savedExplicit.includes(id)) savedExplicit.unshift(id);
  }

  const detected = [];

  // Rule 1 & 2: Analysis / Problème takes priority; if coupled with sequences (u_{n+1}=f(u_n)), add 'suites' as secondary
  if (isAnalysis) {
    detected.push('analysis');
    if (isSuites) detected.push('suites');
  } else if (isComplexes) {
    detected.push('complexes');
  } else if (isProbabilites) {
    detected.push('probabilites');
  } else if (isGeometrie) {
    detected.push('geometrie');
  } else if (isSuites) {
    detected.push('suites');
  } else if (isStructures) {
    detected.push('structures');
  } else if (isArithmetique) {
    detected.push('arithmetique');
  }

  // Merge any explicit AI-saved domain tags that were not contradicted (keep Problème anchored in analysis)
  savedExplicit.forEach(id => {
    if (id === 'geometrie' && detected.includes('analysis') && !isGeometrie) return;
    if (!detected.includes(id)) detected.push(id);
  });

  return detected.length > 0 ? detected : ['analysis'];
}

/**
 * Detect the primary mathematical domain of an exercise section.
 */
export function detectExerciseDomain(section, examContext = {}) {
  const domains = detectExerciseDomains(section, examContext);
  return domains[0] || 'analysis';
}

/**
 * Extract all unique domains present across all math exercises/problems of an exam,
 * sorted in canonical Bac exam order and excluding metadata sections.
 */
export function getExamDomains(exam) {
  const sections = exam?.content?.sections || exam?.sections || exam?.items || [];
  const domainSet = new Set();

  sections.forEach(sec => {
    detectExerciseDomains(sec, exam).forEach(d => domainSet.add(d));
  });

  // Also check national_exam_meta.subject_components if explicit domains exist there
  const neMeta = exam?.content?.header?.national_exam_meta || exam?.header?.national_exam_meta || exam?.national_exam_meta || {};
  if (Array.isArray(neMeta.subject_components)) {
    neMeta.subject_components.forEach(comp => {
      if (comp && VALID_DOMAIN_IDS.has(String(comp.domain || '').toLowerCase())) {
        domainSet.add(String(comp.domain).toLowerCase());
      }
      if (Array.isArray(comp?.domains)) {
        comp.domains.forEach(d => {
          const id = String(d || '').toLowerCase();
          if (VALID_DOMAIN_IDS.has(id)) domainSet.add(id);
        });
      }
    });
  }

  return CANONICAL_DOMAIN_ORDER.filter(id => domainSet.has(id));
}

const VALID_EXAM_YEAR_RE = /(?:^|\D)(199\d|20[0-3]\d)(?=\D|$)/g;
const RATTRAPAGE_STRICT_RE = /(?:ال?دورة\s*ال?استدراك|استدراكية|الاستدراك|rattrap+age|(?:^|[\s_./-])(?:rattr?|nr)(?=\s*[-_]?\s*\d+[a-zA-Z]?|[\s_./-]|$))/i;
const NORMAL_META_RE = /(?:ال?دورة\s*ال?عادية|عادية|session\s*normale?|\bnormale?\b|(?:^|[\s_./-])(?:norm|ns)(?=\s*[-_]?\s*\d+[a-zA-Z]?|[\s_./-]|$))/i;
const NORMAL_COVER_RE = /(?:ال?دورة\s*ال?عادية|session\s*normale?|(?:^|[\s_./-])ns\s*[-_]?\s*\d+[a-zA-Z]?)/i;
const NR_CODE_RE = /(?:^|[^a-zA-Z0-9])NR\s*[-_]?\s*\d*[a-zA-Z]?/i;
const NS_CODE_RE = /(?:^|[^a-zA-Z0-9])NS\s*[-_]?\s*\d*[a-zA-Z]?/i;

function extractValidYears(text = '') {
  if (!text || typeof text !== 'string') return [];
  const matches = [];
  let m;
  VALID_EXAM_YEAR_RE.lastIndex = 0;
  while ((m = VALID_EXAM_YEAR_RE.exec(text)) !== null) {
    const num = parseInt(m[1], 10);
    if (num >= 1995 && num <= 2030) {
      matches.push(String(num));
    }
  }
  return matches;
}

function extractContextYearsFromCoverText(text = '') {
  if (!text || typeof text !== 'string') return [];
  const snippet = text.slice(0, 3500);
  const results = [];
  const nearKeywordPatterns = [
    /(?:دورة|امتحان|بكالوريا|موضوع|يونيو|يوليوز|session|examen|baccalaur[ée]at|normale?|rattrap+age|juin|juillet|NS|NR)\D{0,35}?(199\d|20[0-3]\d)(?=\D|$)/gi,
    /(?:^|\D)(199\d|20[0-3]\d)\D{0,35}?(?:دورة|امتحان|بكالوريا|session|examen|normale?|rattrap+age)/gi,
  ];
  for (const re of nearKeywordPatterns) {
    let m;
    while ((m = re.exec(snippet)) !== null) {
      const num = parseInt(m[1], 10);
      if (num >= 1995 && num <= 2030) results.push(String(num));
    }
  }
  if (results.length > 0) return results;
  return extractValidYears(snippet.slice(0, 600));
}

function detectExamBranchKey(sourceText = '') {
  if (/sciences?\s*math|علوم\s*رياضية|2bac_sm|\bsm\b/i.test(sourceText)) return 'sm';
  if (/techno|ste|stm|علوم\s*وتكنولوجيات/i.test(sourceText)) return 'tech';
  if (/[ée]co|gestion|اقتصاد/i.test(sourceText)) return 'eco';
  return 'pc_svt';
}

function buildCoverTextSnippet({ rawText = '', rawMeta = {}, sections = [] }) {
  const parts = [];
  if (rawText) parts.push(rawText.slice(0, 3500));
  if (Array.isArray(rawMeta.general_instructions)) parts.push(rawMeta.general_instructions.join(' '));
  if (Array.isArray(sections)) {
    for (const sec of sections.slice(0, 3)) {
      if (!sec) continue;
      if (sec.title) parts.push(sec.title);
      if (typeof sec.content === 'string') parts.push(sec.content.slice(0, 400));
    }
  }
  return parts.join(' ').trim();
}

/**
 * Deterministically resolve exact year, session (Normale vs Rattrapage), and code (NS vs NR)
 * across AI metadata, exam title, filename, and cover/section text.
 */
export function resolveNationalExamMetadata({
  header = {},
  sections = [],
  docName = '',
  rawText = '',
  title = '',
} = {}) {
  const rawMeta = (header?.national_exam_meta && typeof header.national_exam_meta === 'object')
    ? header.national_exam_meta
    : {};
  const baseTitle = String(title || header?.fiche_title || header?.title || '').trim();
  const rawSession = String(rawMeta.session || '').trim();
  const rawSessionType = String(rawMeta.session_type || '').toLowerCase().trim();
  const rawCode = String(rawMeta.code || '').trim();
  const coverSnippet = buildCoverTextSnippet({ rawText, rawMeta, sections });

  const currentCalYear = new Date().getFullYear();
  const suspectYears = new Set(['2026', String(currentCalYear)]);

  const metaYears = extractValidYears(String(rawMeta.year || ''));
  const sessionYears = extractValidYears(rawSession);
  const titleYears = extractValidYears(baseTitle);
  const fileYears = extractValidYears(String(docName || ''));
  const coverYears = extractContextYearsFromCoverText(coverSnippet);

  const nonDefaultHistoricalYear =
    fileYears.find(y => !suspectYears.has(y)) ||
    coverYears.find(y => !suspectYears.has(y)) ||
    sessionYears.find(y => !suspectYears.has(y)) ||
    titleYears.find(y => !suspectYears.has(y)) ||
    '';

  const primaryMetaYear = metaYears[0] || '';
  const firstCandidate = primaryMetaYear || sessionYears[0] || titleYears[0] || fileYears[0] || coverYears[0] || '';
  const year = (firstCandidate && suspectYears.has(firstCandidate) && nonDefaultHistoricalYear)
    ? nonDefaultHistoricalYear
    : firstCandidate;

  // Determine session: Normal vs Rattrapage
  const isGenericDefaultSession = !rawSession || /^(?:الدورة العادية|Session Normale)\s*(?:2026)?$/i.test(rawSession);
  const isGenericDefaultCode = !rawCode || /^NS\s*2[26]F?$/i.test(rawCode);

  const coverHasRat = RATTRAPAGE_STRICT_RE.test(coverSnippet);
  const coverHasNorm = NORMAL_COVER_RE.test(coverSnippet);
  const fileHasRat = RATTRAPAGE_STRICT_RE.test(docName || '');
  const fileHasNorm = NORMAL_META_RE.test(docName || '');
  const titleHasRat = RATTRAPAGE_STRICT_RE.test(baseTitle);
  const titleHasNorm = NORMAL_META_RE.test(baseTitle);
  const metaHasRat = rawSessionType === 'rattrapage' || RATTRAPAGE_STRICT_RE.test(rawSession);
  const metaHasNorm = rawSessionType === 'normal' || rawSessionType === 'normale' || (!isGenericDefaultSession && NORMAL_META_RE.test(rawSession));
  const codeHasNR = NR_CODE_RE.test(rawCode);
  const codeHasExplicitNS = !isGenericDefaultCode && NS_CODE_RE.test(rawCode);

  let isRattrapage = false;
  if (coverHasRat && !coverHasNorm) {
    isRattrapage = true;
  } else if (coverHasNorm && !coverHasRat && !fileHasRat && !codeHasNR && !metaHasRat) {
    isRattrapage = false;
  } else if (codeHasNR || fileHasRat || titleHasRat || metaHasRat) {
    isRattrapage = true;
  } else if (codeHasExplicitNS || fileHasNorm || titleHasNorm || metaHasNorm) {
    isRattrapage = false;
  }

  const branchSource = `${rawMeta.branch || ''} ${header?.detected_level || header?.level || ''} ${baseTitle} ${docName || ''}`;
  const branchKey = detectExamBranchKey(branchSource);
  const defaultCodeSuffix = branchKey === 'sm' ? '26F' : '22F';

  let code = rawCode;
  if (!code) {
    code = `${isRattrapage ? 'NR' : 'NS'} ${defaultCodeSuffix}`;
  } else if (isRattrapage && /^NS\b/i.test(code)) {
    code = code.replace(/^NS/i, 'NR');
  } else if (!isRattrapage && /^NR\b/i.test(code) && (coverHasNorm || fileHasNorm || metaHasNorm) && !coverHasRat && !fileHasRat) {
    code = code.replace(/^NR/i, 'NS');
  }

  const prefersArabic =
    /[\u0600-\u06FF]/.test(rawSession) ||
    (!rawSession && /[\u0600-\u06FF]/.test(`${baseTitle} ${rawMeta.subject || ''}`)) ||
    header?.language === 'ar';

  const sessionAr = isRattrapage
    ? (year ? `الدورة الاستدراكية ${year}` : 'الدورة الاستدراكية')
    : (year ? `الدورة العادية ${year}` : 'الدورة العادية');
  const sessionFr = isRattrapage
    ? (year ? `Session de Rattrapage ${year}` : 'Session de Rattrapage')
    : (year ? `Session Normale ${year}` : 'Session Normale');
  const sessionShortFr = isRattrapage ? 'Rattrapage' : 'Session Normale';

  let session = rawSession;
  const sessionYearMismatched = year && sessionYears.length > 0 && !sessionYears.includes(year);
  const sessionTypeMismatched = (isRattrapage && !RATTRAPAGE_STRICT_RE.test(rawSession)) || (!isRattrapage && RATTRAPAGE_STRICT_RE.test(rawSession));
  if (!session || sessionYearMismatched || sessionTypeMismatched || (year && !sessionYears.length)) {
    session = prefersArabic ? sessionAr : sessionFr;
  }

  // Repair hallucinated 2026 or mismatched session wording in fiche_title
  let resolvedTitle = baseTitle;
  if (resolvedTitle) {
    if (year && !suspectYears.has(year)) {
      resolvedTitle = resolvedTitle.replace(/\b2026\b/g, year);
    }
    if (isRattrapage) {
      resolvedTitle = resolvedTitle
        .replace(/الدورة\s*العادية/g, 'الدورة الاستدراكية')
        .replace(/Session\s+Normale/gi, 'Session de Rattrapage');
    } else if (!isGenericDefaultSession || fileHasNorm || coverHasNorm) {
      resolvedTitle = resolvedTitle
        .replace(/الدورة\s*الاستدراكية/g, 'الدورة العادية')
        .replace(/Session\s+(?:de\s+)?Rattrap+age/gi, 'Session Normale');
    }
  }

  const defaultBranchArMap = {
    sm: 'شعبة العلوم الرياضية (أ) و (ب) خيار فرنسية',
    tech: 'شعبة العلوم والتكنولوجيات (STE / STM)',
    eco: 'شعبة العلوم الاقتصادية والتدبير',
    pc_svt: 'مسلك العلوم الفيزيائية ومسلك علوم الحياة والأرض (خيار فرنسية)',
  };

  return {
    year,
    yearNum: year ? parseInt(year, 10) : null,
    isRattrapage,
    session_type: isRattrapage ? 'rattrapage' : 'normal',
    session,
    sessionAr,
    sessionFr,
    sessionShortFr,
    code,
    branchKey,
    fiche_title: resolvedTitle,
    national_exam_meta: {
      ...rawMeta,
      year,
      session_type: isRattrapage ? 'rattrapage' : 'normal',
      session,
      code,
      branch: rawMeta.branch || defaultBranchArMap[branchKey],
      subject: rawMeta.subject || header?.subject || 'الرياضيات',
    },
  };
}

/**
 * Normalize and extract metadata from a national exam document.
 */
export function normalizeNationalExam(exam) {
  if (!exam) return null;

  const content = exam.content || {};
  const header = content.header || exam.header || {};
  const rawMeta = content.national_exam_meta || header.national_exam_meta || exam.national_exam_meta || {};

  const rawTitle = exam.title || header.fiche_title || '';
  const sections = Array.isArray(content.sections) && content.sections.length > 0
    ? content.sections
    : (Array.isArray(exam.sections) ? exam.sections : (Array.isArray(content.exercises) ? content.exercises : []));

  const resolved = resolveNationalExamMetadata({
    header: { ...header, national_exam_meta: rawMeta },
    sections,
    docName: exam.fileName || header.fileName || '',
    title: rawTitle,
  });

  const year = resolved.year;
  const yearNum = resolved.yearNum;
  const isRattrapage = resolved.isRattrapage;
  const session = resolved.session;
  const sessionFr = resolved.sessionFr;
  const sessionShortFr = resolved.sessionShortFr;
  const branchKey = resolved.branchKey;

  let branch = rawMeta.branch || header.level || exam.level || '';
  if (!branch || branch === '2bac' || branch === 'national' || branch === '2bac_pc_svt' || branch === '2bac_sm') {
    branch = resolved.national_exam_meta.branch;
  }

  const branchFrMap = {
    sm: 'Sciences Mathématiques (A & B) — BIOF',
    tech: 'Sciences et Technologies (STE / STM)',
    eco: 'Sciences Économiques et Gestion',
    pc_svt: 'Sciences Physiques & SVT — BIOF',
  };
  const branchFr = /[\u0600-\u06FF]/.test(branch) || !rawMeta.branch || rawMeta.branch === '2bac_pc_svt' || rawMeta.branch === '2bac_sm'
    ? branchFrMap[branchKey]
    : branch;

  const shortBranchFrMap = {
    sm: 'Sciences Maths A & B',
    tech: 'STE / STM',
    eco: 'Éco & Gestion',
    pc_svt: 'PC / SVT',
  };
  const cleanDisplayTitle = resolved.fiche_title || rawTitle;
  const titleHasArabic = /[\u0600-\u06FF]/.test(cleanDisplayTitle);
  const yearDisplay = year || '—';
  const titleFr = (!cleanDisplayTitle || titleHasArabic)
    ? `Examen National ${yearDisplay} — ${sessionShortFr} (${shortBranchFrMap[branchKey]})`
    : cleanDisplayTitle;

  const domains = getExamDomains({ ...exam, branchKey, branch, sections });
  const exerciseCount = sections.filter(s => !isNationalExamMetaSection(s)).length;
  const rawSubject = rawMeta.subject || header.subject || 'Mathématiques';
  const subjectFr = /[\u0600-\u06FF]/.test(rawSubject) ? 'Mathématiques' : rawSubject;

  const rawDurationStr = String(rawMeta.duration || '').trim();
  const durMatch = rawDurationStr.match(/(\d+(?:[.,]\d+)?)/);
  const durationFr = rawDurationStr
    ? (/ساعات|ساعة|س|\bh\b/i.test(rawDurationStr) && durMatch ? `${durMatch[1]}h` : rawDurationStr.replace(/ساعات|ساعة|س/g, 'h').trim())
    : (branchKey === 'sm' ? '4h' : '3h');

  return {
    ...exam,
    id: exam.id,
    title: cleanDisplayTitle || `الامتحان الوطني الموحد — ${session}`,
    titleFr,
    year: yearNum,
    session,
    sessionFr,
    sessionShortFr,
    session_type: resolved.session_type,
    isRattrapage,
    branch,
    branchFr,
    branchKey,
    code: resolved.code,
    duration: rawMeta.duration || (branchKey === 'sm' ? '4س' : '3س'),
    durationFr,
    coefficient: rawMeta.coefficient || (branchKey === 'sm' ? '9' : '7'),
    subject: rawMeta.subject || header.subject || 'الرياضيات',
    subjectFr,
    totalPoints: header.total_points || 20,
    sections,
    exerciseCount,
    domains,
    hasSolutions: sections.some(s => Boolean(s.solution && String(s.solution).trim())),
  };
}

/**
 * Check if a lesson is a National Exam.
 */
export function isNationalExamDocument(doc) {
  if (!doc) return false;
  return Boolean(
    doc.docType === 'national' ||
    doc.type === 'national' ||
    doc.content?.doc_type === 'national' ||
    doc.content?.type === 'national' ||
    doc.content?.header?.doc_type === 'national' ||
    doc.content?.header?.is_national_exam ||
    doc.content?.is_national_exam ||
    doc.is_national_exam ||
    /examen\s*national|الامتحان\s*الوطني/i.test(doc.title || doc.content?.header?.fiche_title || '')
  );
}

/**
 * Sort a list of normalized exams.
 */
export function sortNationalExams(exams, sortMode = 'year_desc') {
  const sorted = [...exams];
  switch (sortMode) {
    case 'year_desc':
      return sorted.sort((a, b) => (b.year || 0) - (a.year || 0) || (a.isRattrapage ? 1 : -1));
    case 'year_asc':
      return sorted.sort((a, b) => (a.year || 0) - (b.year || 0) || (a.isRattrapage ? 1 : -1));
    case 'session':
      return sorted.sort((a, b) => (a.isRattrapage ? 1 : -1) || (b.year || 0) - (a.year || 0));
    case 'title':
      return sorted.sort((a, b) => (a.titleFr || a.title || '').localeCompare(b.titleFr || b.title || '', 'fr'));
    default:
      return sorted.sort((a, b) => (b.year || 0) - (a.year || 0));
  }
}

// ─── Shared Official National Exam Parser & Cleaner ───────────────────────────

/**
 * Clean corrupted LaTeX escapes, AI extraction notes, and stray punctuation
 * while preserving markdown **bold** (for inline formatting) and valid math.
 */
export function cleanNationalExamLatex(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    // Convert literal escaped \n (except LaTeX commands like \neq, \notin, \nabla, \nu...)
    .replace(/\\n(?!(?:eq|ne|notin|nabla|nsubseteq|nsupseteq|nexists|nparallel|natural|nearrow|nwarrow|ni|not|neg|nu|nolimits|nleftarrow|nrightarrow)\b)/g, '\n')
    // Fix corrupted \notin (otin -> \notin)
    .replace(/(?<![a-zA-Z\\])otin(?=[\\{\sA-Z0-9([]|$)/g, '\\notin ')
    // Fix double-escaped LaTeX commands (\\overrightarrow -> \overrightarrow), but keep \\ followed by space/newline
    .replace(/\\\\([a-zA-Z]+)/g, '\\$1')
    // Strip leaked AI OCR notes like [Note: formule exacte...] or [ou formule équivalente]
    .replace(/\[(?:Note\s*:|ou formule|ou limite)[^\]]*\]/gi, '')
    // Clean stray markdown headings ### inside text
    .replace(/(^|\n)\s*#{1,4}\s*/g, '$1')
    // Collapse excessive whitespace lines
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const isMeaninglessFragment = (txt) => {
  if (!txt) return true;
  const stripped = String(txt).replace(/\*\*/g, '').replace(/\s+/g, '').trim();
  return !stripped || /^[.,;:!?–—\-_]+$/.test(stripped);
};

const stripOuterMarkdownBold = (txt) => String(txt || '').replace(/\*\*/g, '').trim();

const QUESTION_POINTS_RE = /\(\s*(\d+(?:[.,]\d+)?)\s*(?:pt|pts|point|points|ن|نقطة|نقط)\s*\)/i;
const LEADING_Q_LABEL_RE = /^(?:\*\*)?\s*((?:[IVX]+\.\s*)?\d+\s*[.)]\s*[a-zA-Z\u0621-\u064A]\s*[.)]?|\d+\s*[.)]|[a-zA-Z\u0621-\u064A]\s*[.)])\s*(?:\*\*)?\s*/i;
const CONTEXT_PHRASE_RE = /^(?:on\s+consid[èe]re|soit\b|soient\b|dans\s+(?:le\s+plan|l'espace)|une\s+urne|la\s+courbe|le\s+graphique|la\s+figure|le\s+tableau|partie\s+[IVX0-9]+|نعتبر|لتكن|ليكن|في\s+(?:الفضاء|المستوى)|يحتوي\s+صندوق)/i;
const QUESTION_VERB_RE = /\b(?:montrer|v[ée]rifier|calculer|d[ée]duire|en\s+d[ée]duire|r[ée]soudre|d[ée]terminer|justifier|tracer|[ée]tudier|etudier|copier|donner|interpr[ée]ter|exprimer|[ée]crire|ecrire|pr[ée]ciser|comparer)\b|بين|تحقق|احسب|استنتج|حدد|حل|أنشئ|ادرس|أعط|اكتب/i;

function classifyBlockKind(rawText, explicitType = '', explicitPoints = '') {
  const cleaned = cleanNationalExamLatex(rawText);
  if (isMeaninglessFragment(cleaned)) return null;

  let text = cleaned;
  let points = explicitPoints ? String(explicitPoints).trim() : '';

  const ptMatch = text.match(QUESTION_POINTS_RE);
  if (ptMatch) {
    if (!points) points = `${ptMatch[1].replace(',', '.')} pt`;
    text = text.replace(ptMatch[0], '').replace(/\s{2,}/g, ' ').trim();
  }

  // Re-check if only punctuation remains after stripping points
  if (isMeaninglessFragment(text)) return null;

  // Check if text has a leading question number/letter
  let number = '';
  const bodyCandidateForTest = stripOuterMarkdownBold(text);
  const labelMatch = text.match(LEADING_Q_LABEL_RE);
  if (labelMatch) {
    const extractedLabel = labelMatch[1].trim();
    const restText = text.slice(labelMatch[0].length).trim();
    if (isMeaninglessFragment(restText)) return null;
    number = extractedLabel;
    text = restText;
  }

  const plainRest = stripOuterMarkdownBold(text);

  // Determine whether this is an intro/context statement OR an actual graded question
  const hasExplicitPoints = Boolean(points);
  const isPartHeading = /^partie\s+[IVX0-9]+/i.test(bodyCandidateForTest);
  const startsWithContext = CONTEXT_PHRASE_RE.test(plainRest) && !QUESTION_VERB_RE.test(plainRest.slice(0, 65));
  const isBareNumberIntro = /^\d+\s*[.)]$/.test(number) && startsWithContext && !hasExplicitPoints;
  const isTextIntro = (explicitType === 'text' && !hasExplicitPoints && !QUESTION_VERB_RE.test(plainRest.slice(0, 50))) ||
    isPartHeading ||
    (!number && !hasExplicitPoints && startsWithContext) ||
    isBareNumberIntro;

  if (isTextIntro) {
    // Re-attach bare number (e.g. "3. Soit (v_n)...") cleanly inside paragraph text
    const fullParagraph = number ? `**${number}** ${text}` : text;
    return { kind: 'text', text: fullParagraph };
  }

  return {
    kind: 'question',
    number,
    points,
    text,
    solution: '',
  };
}

/**
 * Split a single concatenated exercise text string into ordered text/question blocks
 * while safely ignoring anything inside $...$ or $$...$$ math blocks.
 */
export function splitExerciseTextToBlocks(rawText) {
  const cleaned = cleanNationalExamLatex(rawText);
  if (isMeaninglessFragment(cleaned)) return [];

  // Mask math expressions so markers inside LaTeX are never matched
  const mathTokens = [];
  const masked = cleaned.replace(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g, (m) => {
    const idx = mathTokens.length;
    mathTokens.push(m);
    return `__MATH_TOK_${idx}__`;
  });
  const unmask = (s) => s.replace(/__MATH_TOK_(\d+)__/g, (_, i) => mathTokens[Number(i)] || '');

  // Match question markers at line starts or sentence boundaries:
  // e.g. **1.a.** | **1. a)** | 1.a. | 1. a) | 2. | a) | b)
  const markerRe = /(?:^|\n|\s)(\*\*(?:\d+\s*[.)]\s*[a-zA-Z\u0621-\u064A]\s*[.)]?|\d+\s*[.)]|[a-zA-Z\u0621-\u064A]\s*[.)])\*\*)|(?:^|\n|\s)(\d+\s*[.)]\s*[a-zA-Z\u0621-\u064A]\s*[.)]?)(?=\s)|(?:^|\n|[.?!:]\s+)(\d+\s*[.)])(?=\s)|(?:^|\n|\s)([a-zA-Z\u0621-\u064A]\))(?=\s)/g;

  const matches = [];
  let m;
  while ((m = markerRe.exec(masked)) !== null) {
    const full = m[0];
    const labelRaw = m[1] || m[2] || m[3] || m[4] || '';
    const trimmedLabel = labelRaw.replace(/\*\*/g, '').trim();
    if (!trimmedLabel) continue;
    const matchStart = m.index + full.indexOf(labelRaw);
    const matchEnd = m.index + full.length;
    matches.push({ start: matchStart, end: matchEnd, label: trimmedLabel });
  }

  if (matches.length === 0) {
    return [{ kind: 'text', text: cleaned }];
  }

  const blocks = [];
  const leading = unmask(masked.slice(0, matches[0].start)).trim();
  if (!isMeaninglessFragment(leading)) {
    // Split multi-line intro paragraphs cleanly
    leading.split(/\n+/).forEach(p => {
      const t = p.trim();
      if (!isMeaninglessFragment(t)) blocks.push({ kind: 'text', text: t });
    });
  }

  for (let i = 0; i < matches.length; i++) {
    const curr = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : masked.length;
    const bodyRaw = unmask(masked.slice(curr.end, nextStart)).trim();
    if (isMeaninglessFragment(bodyRaw)) continue;

    const classified = classifyBlockKind(`**${curr.label}** ${bodyRaw}`);
    if (classified) blocks.push(classified);
  }

  return blocks;
}

/**
 * Ensure a national exam section title always explicitly carries its "Exercice N" / "Problème" / "التمرين N" label.
 */
export function formatNationalExamExerciseTitle(sec, idx = 0) {
  const rawTitle = stripOuterMarkdownBold(sec?.title || sec?.name || '').replace(/:\s*$/, '').trim();
  const rawHeader = stripOuterMarkdownBold(sec?.section_header || '').replace(/:\s*$/, '').trim();
  const hasExerciseKeyword = (s) => /\b(?:exercice|exo|probl[èe]me)\b|تمرين|التمرين|مسألة|المسألة/i.test(s || '');

  if (!rawTitle) {
    return (rawHeader && hasExerciseKeyword(rawHeader)) ? rawHeader : `Exercice ${idx + 1}`;
  }
  if (hasExerciseKeyword(rawTitle)) {
    return rawTitle;
  }
  if (rawHeader && hasExerciseKeyword(rawHeader)) {
    return rawHeader.toLowerCase().includes(rawTitle.toLowerCase())
      ? rawHeader
      : `${rawHeader} : ${rawTitle}`;
  }

  const isAr = /[\u0600-\u06FF]/.test(rawTitle);
  const prefixWord = isAr ? 'التمرين' : 'Exercice';
  const numPrefixMatch = rawTitle.match(/^\s*(\d+)\s*[:.)\-–—]\s*(.+)$/);
  if (numPrefixMatch) {
    return `${prefixWord} ${numPrefixMatch[1]} : ${numPrefixMatch[2].trim()}`;
  }

  const explicitNum = sec?.section_number && /^\d+$/.test(String(sec.section_number).trim())
    ? String(sec.section_number).trim()
    : String(idx + 1);
  return `${prefixWord} ${explicitNum} : ${rawTitle}`;
}

/**
 * Parse a national exam section into clean, non-duplicated ordered blocks:
 *   - { kind: 'text', text }
 *   - { kind: 'question', number, points, text, solution }
 *   - { kind: 'table', cols, grid_items }
 */
const NE_CUE_RE = /(?:(?:graphique|courbe[s]?|figure|rep[èe]re|sch[ée]ma|tableau)\s*(?:ci[- ]?(?:contre|dessous)|suivante?)|repr[ée]sente.*(?:courbe|graphique)|dans\s+un\s+(?:m[êe]me\s+)?rep[èe]re|الشكل(?:\s*(?:جانبه|أسفله))?|المبيان(?:\s*(?:جانبه|أسفله))?)/i;
const NE_SIDE_CUE_RE = /(?:ci[- ]?contre|جانبه)/i;

function collectFigIdsFromStrings(strs = []) {
  const ids = new Set();
  const re = new RegExp(FIGURE_TOKEN_GLOBAL_RE.source, 'gi');
  for (const s of strs) {
    if (!s || typeof s !== 'string') continue;
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      const id = (m[1] || m[2] || '').trim().toLowerCase();
      if (id) ids.add(id);
    }
  }
  return ids;
}

export function parseNationalExamExercise(sec, idx = 0) {
  const cleanTitle = formatNationalExamExerciseTitle(sec, idx);
  const points = sec.points ? `${sec.points} points` : '';
  const rawContent = cleanNationalExamLatex(sec.content || sec.description || sec.intro || '');
  const rawItems = Array.isArray(sec.items)
    ? sec.items
    : (Array.isArray(sec.questions) ? sec.questions : (Array.isArray(sec.sub_questions) ? sec.sub_questions : []));

  const nonTableItems = rawItems.filter(it => !(it && (it.type === 'grid_items' || Array.isArray(it.grid_items))));
  const tableItems = rawItems.filter(it => it && (it.type === 'grid_items' || Array.isArray(it.grid_items)));
  const sectionImgEntries = getSectionImageEntries(sec);
  const sectionFigures = sectionImgEntries.map(e => ({
    figId: e.figId,
    url: getImageItemUrl(e.item),
    caption: e.item.caption || e.item.alt || '',
    width_pct: Number(e.item.width_pct) || 75,
    align: e.item.align || 'center',
    position: e.item.position || '',
  })).filter(f => f.url);
  const figIdByRawItemIdx = new Map(sectionImgEntries.map(e => [e.itemIdx, String(e.figId).toLowerCase()]));
  const figPosById = new Map(sectionFigures.map(f => [String(f.figId).toLowerCase(), normalizeFigurePosition(f.position)]));

  const blocks = [];

  const meaningfulNonTableItems = nonTableItems.filter(it =>
    (it && it.type === 'image') ||
    !isMeaninglessFragment(typeof it === 'string' ? it : (it?.text || it?.question || it?.content || ''))
  );

  if (meaningfulNonTableItems.length > 0) {
    const textItemsOnly = nonTableItems.filter(it => typeof it === 'string' || (it && it.type !== 'image'));
    let rawContentEmitted = false;
    // Check if rawContent is a distinct preamble/partial block NOT duplicated in nonTableItems
    if (rawContent && !isMeaninglessFragment(rawContent)) {
      const firstItemText = textItemsOnly.length > 0
        ? (typeof textItemsOnly[0] === 'string'
          ? textItemsOnly[0]
          : (textItemsOnly[0]?.text || textItemsOnly[0]?.question || textItemsOnly[0]?.content || ''))
        : '';
      const normContent = stripOuterMarkdownBold(rawContent).replace(/\s+/g, ' ').toLowerCase();
      const normFirst = stripOuterMarkdownBold(cleanNationalExamLatex(firstItemText)).replace(/\s+/g, ' ').toLowerCase();
      const snippet = normFirst.slice(0, Math.min(32, normFirst.length));

      const isDuplicateDump = snippet.length >= 12 && normContent.includes(snippet);
      if (!isDuplicateDump) {
        blocks.push(...splitExerciseTextToBlocks(rawContent));
        rawContentEmitted = true;
      }
    }

    // Track ONLY figure tokens that are actually present in emitted text/items (never a discarded rawContent!)
    const itemRefFigIds = collectFigIdsFromStrings([
      ...(rawContentEmitted ? [rawContent] : []),
      ...textItemsOnly.map(it => (typeof it === 'string' ? it : `${it?.text || ''} ${it?.question || ''} ${it?.content || ''}`)),
      sec.solution || '',
    ]);
    const claimedCueBlocks = new Set();

    // Insert tables & images in their exact item order
    let tablesInjected = false;
    rawItems.forEach((it, itemIdx) => {
      if (it && (it.type === 'grid_items' || Array.isArray(it.grid_items))) {
        blocks.push({ kind: 'table', cols: it.cols || 4, grid_items: it.grid_items || [] });
        tablesInjected = true;
        return;
      }

      if (it && it.type === 'image') {
        const fid = figIdByRawItemIdx.get(itemIdx);
        if (fid && itemRefFigIds.has(fid)) {
          return;
        }
        const url = getImageItemUrl(it);
        if (url) {
          const imgBlock = {
            kind: 'image',
            url,
            caption: it.caption || it.alt || '',
            width_pct: Number(it.width_pct) || 75,
            align: it.align || 'center',
            position: it.position || '',
          };
          const prevBlk = blocks[blocks.length - 1];
          const isSide = isSideFigurePosition(imgBlock.position);
          // Search unclaimed visual-cue blocks so each figure pairs with its own cue ("Partie I", "4.", etc.)
          const cueIdx = blocks.findIndex((b, bPos) =>
            !claimedCueBlocks.has(b) &&
            blocks[bPos - 1]?.kind !== 'image' &&
            (b.kind === 'text' || b.kind === 'question') &&
            NE_CUE_RE.test(b.text || '')
          );
          if (cueIdx !== -1) {
            const cueBlock = blocks[cueIdx];
            claimedCueBlocks.add(cueBlock);
            const effSide = isSide || NE_SIDE_CUE_RE.test(cueBlock.text || '');
            if (effSide && !isSide) imgBlock.position = 'side_right';
            blocks.splice(effSide ? cueIdx : cueIdx + 1, 0, imgBlock);
            return;
          }
          if (isSide && prevBlk && (prevBlk.kind === 'text' || prevBlk.kind === 'question')) {
            claimedCueBlocks.add(prevBlk);
            blocks.splice(blocks.length - 1, 0, imgBlock);
            return;
          }
          blocks.push(imgBlock);
        }
        return;
      }

      const qText = typeof it === 'string' ? it : (it?.text || it?.question || it?.content || '');
      const explicitPoints = it?.points || it?.pts || '';
      const explicitNumber = it?.number || it?.label || it?.index || '';
      const classified = classifyBlockKind(qText, it?.type || '', explicitPoints);
      if (!classified) return;

      if (classified.kind === 'question') {
        if (!classified.number && explicitNumber) {
          classified.number = String(explicitNumber).trim();
        }
        classified.solution = cleanNationalExamLatex(it?.solution || it?.answer || '');
      }
      blocks.push(classified);
    });

    if (!tablesInjected && tableItems.length > 0) {
      tableItems.forEach(t => blocks.push({ kind: 'table', cols: t.cols || 4, grid_items: t.grid_items || [] }));
    }
  } else {
    // No text/bullet items — parse rawContent + any grid tables
    if (rawContent) {
      blocks.push(...splitExerciseTextToBlocks(rawContent));
    }
    tableItems.forEach(t => blocks.push({ kind: 'table', cols: t.cols || 4, grid_items: t.grid_items || [] }));
  }

  // Merge standalone side-positioned [[FIG:...]] blocks into their immediately preceding text or question block
  // (also promote trailing standalone [[FIG:...]] to side_right when preceded by a "ci-contre" / "جانبه" cue)
  for (let bIdx = blocks.length - 1; bIdx >= 1; bIdx--) {
    if (blocks[bIdx].kind === 'text' && (blocks[bIdx - 1].kind === 'text' || blocks[bIdx - 1].kind === 'question')) {
      const standalone = isStandaloneFigureLine(blocks[bIdx].text);
      if (standalone) {
        const storedPos = figPosById.get(standalone.figId.toLowerCase()) || '';
        const effPos = standalone.posOverride || storedPos;
        const prevHasSideCue = NE_SIDE_CUE_RE.test(blocks[bIdx - 1].text || '');
        if (isSideFigurePosition(effPos) || (!effPos && prevHasSideCue)) {
          const tokenToMerge = (!effPos && prevHasSideCue)
            ? `[[FIG:${standalone.figId}|side_right]]`
            : standalone.rawToken;
          blocks[bIdx - 1] = {
            ...blocks[bIdx - 1],
            text: `${blocks[bIdx - 1].text}\n${tokenToMerge}`,
          };
          blocks.splice(bIdx, 1);
        }
      }
    }
  }

  const emittedUrls = new Set(blocks.filter(b => b.kind === 'image' && b.url).map(b => b.url));
  const blocksRefFigIds = collectFigIdsFromStrings([
    ...blocks.map(b => b.text || ''),
    sec.solution || '',
  ]);

  sectionFigures.forEach((fig) => {
    if (!fig.url || emittedUrls.has(fig.url)) return;
    if (fig.figId && blocksRefFigIds.has(fig.figId.toLowerCase())) return;
    const imgBlock = {
      kind: 'image',
      url: fig.url,
      caption: fig.caption,
      width_pct: fig.width_pct,
      align: fig.align,
      position: fig.position,
    };
    const normPos = normalizeFigurePosition(fig.position);
    if (normPos === 'top' || fig.position === 'before') {
      blocks.unshift(imgBlock);
      emittedUrls.add(fig.url);
      return;
    }
    const cueIdx = blocks.findIndex((b, bPos) =>
      blocks[bPos - 1]?.kind !== 'image' &&
      blocks[bPos + 1]?.kind !== 'image' &&
      (b.kind === 'text' || b.kind === 'question') &&
      NE_CUE_RE.test(b.text || '')
    );
    if (cueIdx !== -1) {
      const effSide = isSideFigurePosition(normPos) || (!normPos && NE_SIDE_CUE_RE.test(blocks[cueIdx].text || ''));
      if (effSide && !normPos) imgBlock.position = 'side_right';
      blocks.splice(effSide ? cueIdx : cueIdx + 1, 0, imgBlock);
    } else if (isSideFigurePosition(normPos)) {
      blocks.unshift(imgBlock);
    } else {
      blocks.push(imgBlock);
    }
    emittedUrls.add(fig.url);
  });

  // Backward-compatible summary fields
  const items = blocks.filter(b => b.kind === 'question');
  const firstTextIdx = blocks.findIndex(b => b.kind === 'text');
  const preamble = firstTextIdx === 0 ? blocks[0].text : '';

  return {
    title: cleanTitle,
    points,
    preamble,
    items,
    blocks,
    figures: sectionFigures,
    solution: cleanNationalExamLatex(sec.solution || ''),
  };
}

/**
 * Extract official Moroccan Baccalaureate metadata cleanly with proper defaults.
 */
export function extractNationalExamMeta(examData) {
  const header = examData?.header || {};
  const meta = header.national_exam_meta || examData?.national_exam_meta || {};
  const rawTitle = examData?.title || header.fiche_title || '';
  const resolved = resolveNationalExamMetadata({
    header: { ...header, national_exam_meta: meta },
    sections: examData?.sections || [],
    docName: examData?.fileName || '',
    title: rawTitle,
  });

  const year = resolved.year;
  const session = resolved.session;
  const subject = resolved.national_exam_meta.subject;
  const branch = meta.branch || header.level || resolved.national_exam_meta.branch;
  const code = resolved.code;

  let duration = meta.duration || '3 ساعات';
  if (/^\s*(\d+)\s*س\s*$/i.test(duration)) {
    duration = duration.replace(/^\s*(\d+)\s*س\s*$/i, '$1 ساعات');
  } else if (/^\s*(\d+)\s*h\s*$/i.test(duration)) {
    duration = duration.replace(/^\s*(\d+)\s*h\s*$/i, '$1 ساعات');
  }

  const coeff = meta.coefficient || (/sciences?\s*math|علوم\s*رياضية/i.test(branch + ' ' + rawTitle) ? '9' : '7');
  const subjectNumber = meta.subject_number || '3';
  const totalPages = meta.total_pages || 4;

  const instructions = meta.general_instructions || [
    "L'utilisation de la calculatrice non programmable est autorisée ;",
    "Le candidat peut traiter les exercices de l'épreuve suivant l'ordre qui lui convient ;",
    "L'utilisation de la couleur rouge lors de la rédaction des solutions est à éviter."
  ];

  const components = meta.subject_components || [
    { name: "Exercice 1", topic: "Suites numériques", points: "3 points" },
    { name: "Exercice 2", topic: "Géométrie dans l'espace", points: "3 points" },
    { name: "Exercice 3", topic: "Nombres complexes", points: "4 points" },
    { name: "Exercice 4", topic: "Calcul des probabilités", points: "2 points" },
    { name: "Problème", topic: "Étude de fonctions numériques et calcul intégral", points: "8 points" }
  ];

  const notations = meta.notations || [
    "On désigne par $\\bar{z}$ le conjugué du nombre complexe $z$ et par $|z|$ son module.",
    "$\\ln$ désigne la fonction logarithme népérien."
  ];

  return {
    year,
    session,
    subject,
    branch,
    code,
    duration,
    coeff,
    subjectNumber,
    totalPages,
    instructions,
    components,
    notations,
  };
}

const estimateSideBlockHeight = (blk, showSolutions = false) => {
  if (!blk) return 0;
  const cleanText = stripFigureTokens(String(blk.text || '')).trim();
  const explicitBreaks = (cleanText.match(/\n/g) || []).length;
  if (blk.kind === 'text') {
    const lines = Math.max(1, Math.ceil(cleanText.length / 66) + Math.ceil(explicitBreaks * 0.5));
    return lines * 21 + 12;
  }
  const lines = Math.max(1, Math.ceil(cleanText.length / 56) + Math.ceil(explicitBreaks * 0.5));
  let h = Math.max(46, lines * 21 + 22);
  if (showSolutions && blk.solution) {
    const solLen = stripFigureTokens(String(blk.solution)).trim().length;
    h += Math.max(38, Math.ceil(solLen / 60) * 19 + 18);
  }
  return h;
};

/**
 * Computes the inclusive last block index to stack inside `.ne-side-main` beside a side figure,
 * keeping consecutive non-image blocks aligned at the top without overflowing past the figure height.
 */
export function collectSidePairedEndIndex(blocks = [], firstMainIdx = 0, sideFigs = [], showSolutions = false) {
  if (!Array.isArray(blocks) || firstMainIdx < 0 || firstMainIdx >= blocks.length) {
    return firstMainIdx;
  }

  const maxWidthPct = Math.max(
    ...(Array.isArray(sideFigs) && sideFigs.length > 0
      ? sideFigs.map(f => resolveSideFigureWidthPct(f?.width_pct))
      : [36]),
    24
  );
  const targetHeight = maxWidthPct <= 28 ? 140 : 195;
  const maxTotalHeight = maxWidthPct <= 28 ? 190 : 265;
  const maxExtraBlocks = 3;

  let endIdx = firstMainIdx;
  let accHeight = estimateSideBlockHeight(blocks[firstMainIdx], showSolutions);
  let extraCount = 0;

  while (endIdx + 1 < blocks.length && extraCount < maxExtraBlocks) {
    const cand = blocks[endIdx + 1];
    if (!cand || cand.kind === 'image' || cand.kind === 'table') break;
    if (cand.kind === 'text') {
      if (hasFigureToken(cand.text)) break;
      if (/^\s*(?:Partie\s+(?:[IVXLCDM]+|\d+)\b|Part\s+(?:[IVXLCDM]+|\d+)\b|الجزء)/i.test(String(cand.text || ''))) {
        break;
      }
      // Always keep immediate continuation intro text paragraphs together
      if (blocks[endIdx]?.kind === 'text') {
        accHeight += estimateSideBlockHeight(cand, showSolutions);
        endIdx += 1;
        extraCount += 1;
        continue;
      }
    }
    if (cand.kind === 'question' && hasFigureToken(cand.text)) break;
    if (accHeight >= targetHeight) break;

    const candHeight = estimateSideBlockHeight(cand, showSolutions);
    if (accHeight + candHeight > maxTotalHeight) break;

    accHeight += candHeight;
    endIdx += 1;
    extraCount += 1;
  }

  return endIdx;
}

