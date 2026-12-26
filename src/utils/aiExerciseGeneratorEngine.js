// src/utils/aiExerciseGeneratorEngine.js
// Moteur avancé de génération, d'inspiration multimodale (Vision) et d'audit mathématique
// Conçu selon les Orientations Pédagogiques Officielles du MEN (Maroc).

import { normalizeLevel } from './levelHelpers';
import { parseAiJsonResponse } from './safeJsonParser';
import { detectLessonDomain, getMoroccanPedagogicalDirectives, filterBaremeByDocType } from './aiExerciseSolver';
import {
  fixLinguisticAndOcrErrors,
  smartFormatMathAndLatex,
  smartFixBidiMath,
  smartNormalizeTables,
} from './smartExtractorFormatter';
import { ensureMathDelimiters } from './devoirPrimeHelpers';

// ── Curricula Officiels Marocains ──
export const MOROCCAN_CURRICULA = {
  common_core_sci: {
    labelFr: 'Tronc Commun Scientifique (BIOF)',
    labelAr: 'جذع مشترك علمي',
    defaultLang: 'fr',
    chapters: [
      { id: 'tcs_01', fr: 'Arithmétique dans l\'ensemble N', ar: 'مبادئ في الحسابيات في المجموعة N' },
      { id: 'tcs_02', fr: 'Calcul vectoriel dans le plan', ar: 'الحساب المتجهي في المستوى' },
      { id: 'tcs_03', fr: 'La projection dans le plan', ar: 'الإسقاط في المستوى' },
      { id: 'tcs_04', fr: 'Ensembles de nombres et calcul dans R', ar: 'مجموعات الأعداد والحساب العددي في R' },
      { id: 'tcs_05', fr: 'L\'ordre dans R et valeur absolue', ar: 'الترتيب في R والقيمة المطلقة' },
      { id: 'tcs_06', fr: 'La droite dans le plan', ar: 'المستقيم في المستوى' },
      { id: 'tcs_07', fr: 'Les polynômes', ar: 'الحدوديات' },
      { id: 'tcs_08', fr: 'Équations, inéquations et systèmes', ar: 'المعادلات والمتراجحات والنظمات' },
      { id: 'tcs_09', fr: 'Trigonométrie (Partie 1)', ar: 'الحساب المثلثي (الجزء الأول)' },
      { id: 'tcs_10', fr: 'Statistiques et caractéristiques', ar: 'الإحصاء ومميزات الموضع والتشتت' },
      { id: 'tcs_11', fr: 'Géométrie dans l\'espace', ar: 'الهندسة الفضائية وحساب الحجوم' }
    ]
  },
  common_core_arts: {
    labelFr: 'Tronc Commun Lettres & Sciences Humaines',
    labelAr: 'جذع مشترك آداب وعلوم إنسانية',
    defaultLang: 'ar',
    chapters: [
      { id: 'tcl_01', fr: 'Calcul numérique et puissances', ar: 'الحساب العددي وقوى الأعداد والنسب المئوية' },
      { id: 'tcl_02', fr: 'Ordre dans R et équations du premier degré', ar: 'الترتيب في R والمعادلات والمتراجحات من الدرجة الأولى' },
      { id: 'tcl_03', fr: 'Statistiques et pourcentages', ar: 'الإحصاء والجداول والتمثيلات المبيانية' },
      { id: 'tcl_04', fr: 'Géométrie dans l\'espace et volumes', ar: 'الهندسة الفضائية وحساب الحجوم' }
    ]
  },
  '1bac_sci': {
    labelFr: '1ère Bac Sciences Expérimentales',
    labelAr: 'أولى باك علوم تجريبية',
    defaultLang: 'fr',
    chapters: [
      { id: '1bs_01', fr: 'Notions de logique mathématique', ar: 'مبادئ في المنطق الرياضي' },
      { id: '1bs_02', fr: 'Généralités sur les fonctions numériques', ar: 'عموميات حول الدوال العددية' },
      { id: '1bs_03', fr: 'Le barycentre dans le plan', ar: 'المرجح في المستوى' },
      { id: '1bs_04', fr: 'Les suites numériques', ar: 'المتتاليات العددية (حسابية وهندسية)' },
      { id: '1bs_05', fr: 'Produit scalaire dans le plan et applications', ar: 'الجداء السلمي في المستوى وتطبيقاته' },
      { id: '1bs_06', fr: 'Trigonométrie (Formules de transformation)', ar: 'الحساب المثلثي (صيغ التحويل)' },
      { id: '1bs_07', fr: 'La rotation dans le plan', ar: 'الدوران في المستوى' },
      { id: '1bs_08', fr: 'Limites d\'une fonction numérique', ar: 'نهايات دالة عددية' },
      { id: '1bs_09', fr: 'Dérivation et étude des fonctions', ar: 'الاشتقاق ودراسة الدوال' },
      { id: '1bs_10', fr: 'Géométrie dans l\'espace (Produit scalaire)', ar: 'الهندسة الفضائية والجداء السلمي' }
    ]
  },
  '1bac_arts': {
    labelFr: '1ère Bac Lettres & Sciences Humaines',
    labelAr: 'أولى باك آداب وعلوم إنسانية',
    defaultLang: 'ar',
    chapters: [
      { id: '1ba_01', fr: 'Calcul numérique et proportionnalité', ar: 'مبادئ في الحساب العددي والنسب المئوية' },
      { id: '1ba_02', fr: 'Suites numériques (Arithmétiques et Géométriques)', ar: 'المتتاليات العددية (الحسابية والهندسية)' },
      { id: '1ba_03', fr: 'Fonctions numériques usuelles', ar: 'عموميات حول الدوال ودراسة دوال بسيطة' },
      { id: '1ba_04', fr: 'Dénombrement et probabilités simples', ar: 'التعداد والاحتمالات البسيطة' }
    ]
  },
  '2bac_pc_svt': {
    labelFr: '2ème Bac Sciences Expérimentales (PC / SVT)',
    labelAr: 'ثانية باك علوم تجريبية (PC / SVT)',
    defaultLang: 'fr',
    chapters: [
      { id: '2b_01', fr: 'Continuité et limites (TVI, Bijection, Racine n-ème)', ar: 'الاتصال وحساب النهايات (مبرهنة القيم الوسيطية، الدالة العكسية)' },
      { id: '2b_02', fr: 'Dérivation, branches infinies et étude de fonctions', ar: 'الاشتقاق ودراسة الدوال والفروع اللانهائية والتقعر' },
      { id: '2b_03', fr: 'Suites numériques (Suites récurrentes et convergence)', ar: 'المتتاليات العددية (المتتاليات الترجعية والتقارب)' },
      { id: '2b_04', fr: 'Fonction logarithme népérien (ln)', ar: 'الدوال اللوغاريتمية (دالة Ln وتطبيقاتها)' },
      { id: '2b_05', fr: 'Fonction exponentielle (exp)', ar: 'الدوال الأسية (دالة Exp والمعادلات)' },
      { id: '2b_06', fr: 'Nombres complexes (Forme algébrique, trigo, géométrie)', ar: 'الأعداد العقدية (الجبرية والمثلثية والتحويلات)' },
      { id: '2b_07', fr: 'Calcul intégral et primitives (Intégration par parties)', ar: 'الحساب التكاملي والدوال الأصلية والمساحات' },
      { id: '2b_08', fr: 'Équations différentielles linéaires', ar: 'المعادلات التفاضلية الخطية' },
      { id: '2b_09', fr: 'Géométrie dans l\'espace (Produit scalaire et vectoriel)', ar: 'الهندسة الفضائية والجداء السلمي والمتجهي والفلكة' },
      { id: '2b_10', fr: 'Calcul des probabilités et variables aléatoires', ar: 'حساب الاحتمالات والمتغيرات العشوائية' }
    ]
  },
  '2bac_sm': {
    labelFr: '2ème Bac Sciences Mathématiques (A & B)',
    labelAr: 'ثانية باك علوم رياضية (A & B)',
    defaultLang: 'fr',
    chapters: [
      { id: '2bsm_01', fr: 'Logique mathématique, Ensembles et Applications', ar: 'المنطق والمجموعات والتطبيقات' },
      { id: '2bsm_02', fr: 'Continuité, Dérivation et Théorème de Rolle / TAF', ar: 'الاتصال والاشتقاق ومبرهنات رول والتزايدات المنتهية' },
      { id: '2bsm_03', fr: 'Suites numériques et suites de Cauchy', ar: 'المتتاليات العددية والتقارب المونوطوني' },
      { id: '2bsm_04', fr: 'Structures algébriques (Groupes, Anneaux, Corps)', ar: 'البنيات الجبرية (الزمر، الحلقات، الأجسام)' },
      { id: '2bsm_05', fr: 'Arithmétique dans Z (Bézout, Gauss, Congruences)', ar: 'الحسابيات في Z (بيزو، غوص، الموافقة بترديد n)' },
      { id: '2bsm_06', fr: 'Nombres complexes et transformations planes', ar: 'الأعداد العقدية والبنيات والتحويلات الهندسية' },
      { id: '2bsm_07', fr: 'Fonctions logarithmes et exponentielles', ar: 'الدوال اللوغاريتمية والأسية' },
      { id: '2bsm_08', fr: 'Calcul intégral et sommes de Riemann', ar: 'الحساب التكاملي ومجاميع ريمان' },
      { id: '2bsm_09', fr: 'Équations différentielles', ar: 'المعادلات التفاضلية' },
      { id: '2bsm_10', fr: 'Espaces vectoriels réels', ar: 'الفضاءات المتجهية الحقيقية' },
      { id: '2bsm_11', fr: 'Probabilités et variables aléatoires', ar: 'الاحتمالات والمتغيرات العشوائية' }
    ]
  },
  '2bac_arts': {
    labelFr: '2ème Bac Lettres & Sciences Humaines',
    labelAr: 'ثانية باك آداب وعلوم إنسانية',
    defaultLang: 'ar',
    chapters: [
      { id: '2ba_01', fr: 'Suites numériques (Arithmétiques et géométriques)', ar: 'المتتاليات العددية (الحسابية والهندسية)' },
      { id: '2ba_02', fr: 'Fonctions numériques et intégrales simples', ar: 'الدوال العددية والتكامل المبسط' },
      { id: '2ba_03', fr: 'Dénombrement et probabilités', ar: 'الاحتمالات والتعداد' }
    ]
  }
};

export const DIFFICULTIES = [
  { id: 'facile', labelFr: 'Facile — Application directe du cours', labelAr: 'سهل — تطبيق مباشر للمكتسبات والقواعد', color: '#10B981', badgeFr: 'Application', badgeAr: 'تطبيق' },
  { id: 'moyen', labelFr: 'Moyen — Exercices types et devoirs surveillés', labelAr: 'متوسط — تمارين نموذجية والفروض المحروسة', color: '#3B82F6', badgeFr: 'Standard', badgeAr: 'نموذجي' },
  { id: 'difficile', labelFr: 'Difficile — Approfondissement et raisonnement', labelAr: 'صعب — تعمق واستدلال رياضي متقدم', color: '#F59E0B', badgeFr: 'Avancé', badgeAr: 'متقدم' },
  { id: 'olympiades', labelFr: 'Concours & Olympiades — Défis et astuces', labelAr: 'مباريات وأولمبياد — تميز ومسائل مفتوحة', color: '#EC4899', badgeFr: 'Excellence', badgeAr: 'تميز' },
  { id: 'progressif', labelFr: 'Trousse progressive — De l\'application au défi', labelAr: 'تدرج بيداغوجي — من المباشر إلى المركب', color: '#8B5CF6', badgeFr: 'Progressif', badgeAr: 'تدرجي' }
];

export const DOC_PRESETS = [
  { id: 'exercises', labelFr: 'Série d\'exercices', labelAr: 'سلسلة تمارين', docType: 'exercises' },
  { id: 'exercice_synthese', labelFr: '✍️ Exercice de Synthèse', labelAr: '✍️ تمرين توليفي (ورقة واحدة)', docType: 'exercice_synthese' },
  { id: 'olympiades', labelFr: '🏆 Olympiades (Excellence)', labelAr: '🏆 أولمبياد (إصدار التميز الذهبي)', docType: 'olympiades' },
  { id: 'homework', labelFr: 'Devoir Surveillé', labelAr: 'فرض محروس', docType: 'homework' },
  { id: 'application', labelFr: 'Fiche d\'application', labelAr: 'جذاذة تطبيقية', docType: 'exercises' },
  { id: 'exam_prep', labelFr: 'Prépa Bac / Concours', labelAr: 'تحضير للبكالوريا', docType: 'exercises' }
];

export const INSPIRATION_MODES = [
  {
    id: 'variation',
    labelFr: 'S\'inspirer & Varier',
    labelAr: 'استلهام وتنويع',
    descFr: 'Génère de nouveaux exercices parallèles avec d\'autres fonctions et données',
    descAr: 'ينتج تمارين جديدة شبيهة بالصورة مع تغيير الدوال والمعطيات'
  },
  {
    id: 'extract_clean',
    labelFr: 'Extraire & Corriger',
    labelAr: 'استخراج وتصحيح',
    descFr: 'Transcrit fidèlement l\'exercice de l\'image, corrige les coquilles et rédige le corrigé',
    descAr: 'ينسخ التمرين بدقة LaTeX ويصلح أخطاءه مع حل نموذجي كامل'
  },
  {
    id: 'remix_harder',
    labelFr: 'Approfondir l\'image',
    labelAr: 'تطوير وتعميق',
    descFr: 'Reprend l\'idée de l\'image et l\'enrichit avec des questions de synthèse MEN',
    descAr: 'يبني على فكرة التمرين ويطورها بأسئلة تركيبية معمقة'
  }
];

/**
 * Compresse et normalise une image (fichier ou collage presse-papier) en JPEG optimisé pour Gemini Vision.
 */
export async function prepareReferenceImage(file) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Format de fichier non supporté. Veuillez importer une image (PNG, JPG, WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de charger l\'image sélectionnée.'));
      el.src = objectUrl;
    });

    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas non disponible pour traiter l\'image.');

    // Fond blanc pour éviter les artefacts noirs sur PNG transparents contenant du texte sombre
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) throw new Error('Échec de l\'encodage de l\'image.');

    return {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name || 'image-exercice.jpg',
      mimeType: 'image/jpeg',
      base64,
      previewUrl: dataUrl,
      width,
      height
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Normalise le texte mathématique et linguistique généré par l'IA.
 */
export function cleanGeneratedMathText(text) {
  if (!text || typeof text !== 'string') return '';
  let s = text.trim();
  s = fixLinguisticAndOcrErrors(s);
  s = smartFormatMathAndLatex(s);
  s = smartNormalizeTables(s);
  s = smartFixBidiMath(s);
  s = ensureMathDelimiters(s);
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

export function buildSectionItems(fullContent = '') {
  const rawLines = String(fullContent || '').split('\n').map(l => l.trim()).filter(Boolean);
  const items = rawLines.map(line => {
    const isBullet = /^(\d+[\.\)]|[a-zA-Z][\.\)]|[-*•])\s+/.test(line);
    return {
      type: isBullet ? 'bullet' : 'text',
      text: line
    };
  });
  return items.length > 0 ? items : [{ type: 'text', text: fullContent }];
}

/**
 * Audit déterministe côté client : vérifie la syntaxe LaTeX et détecte les théorèmes hors programme.
 */
export function auditExerciseCompliance(ex, normLevel, language = 'fr') {
  const isAr = language === 'ar';
  const combined = `${ex.title || ''}\n${ex.content || ex.statement || ''}\n${ex.solution || ''}`;
  const warnings = [];
  const checksPassed = [];

  // 1. Vérification de complétude de l'énoncé
  const statement = (ex.content || ex.statement || '').trim();
  const questionMatches = statement.match(/(?:^|\n)\s*(?:\d+[\)\.]|[a-d]\))/g) || [];
  if (statement.length < 40 || questionMatches.length === 0) {
    warnings.push(isAr ? 'تدرج الأسئلة المرقمة غير كافٍ' : 'Questions numérotées insuffisantes');
  } else {
    checksPassed.push(isAr ? `${questionMatches.length} أسئلة مرقمة` : `${questionMatches.length} questions structurées`);
  }

  // 2. Vérification des délimiteurs LaTeX ($ et \begin/\end)
  const noDisplay = statement.replace(/\$\$[\s\S]*?\$\$/g, '') + '\n' + (ex.solution || '').replace(/\$\$[\s\S]*?\$\$/g, '');
  const singleDollars = (noDisplay.match(/(?<!\\)\$/g) || []).length;
  const displayDollars = (combined.match(/\$\$/g) || []).length;
  if (singleDollars % 2 !== 0 || displayDollars % 2 !== 0) {
    warnings.push(isAr ? 'وسم LaTeX غير مغلق ($)' : 'Délimiteur LaTeX ($) non fermé');
  } else {
    checksPassed.push('LaTeX OK');
  }

  const beginCount = (combined.match(/\\begin\{/g) || []).length;
  const endCount = (combined.match(/\\end\{/g) || []).length;
  if (beginCount !== endCount) {
    warnings.push(isAr ? 'بيئة LaTeX غير مكتملة (begin/end)' : 'Environnement LaTeX begin/end asymétrique');
  }

  // 3. Respect strict des interdictions par niveau (MEN Maroc)
  if (/l['’]?h[oô]pital|لوبيتال/i.test(combined)) {
    warnings.push(isAr ? 'محظور رسمياً: ذكر قاعدة لوبيتال' : 'Interdiction MEN : Règle de L\'Hôpital détectée');
  }

  if (normLevel === '2bac_pc_svt') {
    if (/\brolle\b|th[ée]or[èe]me des accroissements finis|\bTAF\b|التزايدات المنتهية|مبرهنة رول/i.test(combined)) {
      warnings.push(isAr ? 'خارج إطار PC/SVT: رول أو TAF' : 'Hors programme PC/SVT : Rolle ou TAF');
    }
    if (/changement de variable|تغيير المتغير في التكامل|sommes? de riemann|مجموع ريمان/i.test(combined)) {
      warnings.push(isAr ? 'خارج إطار PC/SVT: ريمان/تغيير المتغير في التكامل' : 'Hors programme PC/SVT : Riemann ou changement de variable');
    }
  } else if (normLevel === '1bac_sci' || normLevel === '1bac_sm' || normLevel === '1bac_arts') {
    if (/\\int(?:\b|_)|\\ln\b|\\exp\b|لوغاريتم|تكامل|أصلية/i.test(combined)) {
      warnings.push(isAr ? 'خارج مقرر الأولى باك: التكامل أو ln/exp' : 'Hors programme 1Bac : Intégrales ou ln/exp');
    }
  } else if (normLevel === 'common_core_sci' || normLevel === 'common_core_arts') {
    if (/\\lim\b|d[ée]riv[ée]e|\\int\b|\\ln\b|\\exp\b|النهايات|المشتقة/i.test(combined)) {
      warnings.push(isAr ? 'خارج مقرر الجذع المشترك: النهايات أو الاشتقاق' : 'Hors programme TC : Limites ou Dérivation');
    }
  }

  if (warnings.length === 0) {
    checksPassed.push(isAr ? 'مطابق للتوجيهات الرسمية' : 'Conforme MEN');
  }

  return {
    isCompliant: warnings.length === 0,
    warnings,
    checksPassed
  };
}

const MIN_SUBSTANTIAL_STATEMENT_LEN = 25;

/**
 * Formate récursivement un tableau/objet structuré de questions en texte numéroté.
 */
function formatStructuredQuestions(items, depth = 0) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const indent = depth > 0 ? '   '.repeat(depth) : '';
  return items
    .map((q, idx) => {
      if (typeof q === 'string') return `${indent}${q.trim()}`;
      if (!q || typeof q !== 'object') return '';
      const rawLabel = q.label || q.num || q.number || '';
      const defaultLabel = depth === 0 ? `${idx + 1})` : `${String.fromCharCode(97 + (idx % 26))})`;
      const labelStr = String(rawLabel).trim();
      const prefix = labelStr
        ? (/[).:-]$/.test(labelStr) ? labelStr : `${labelStr})`)
        : defaultLabel;
      const body = String(
        q.statement || q.question || q.text || q.enonce || q['énoncé'] || q.prompt || q.content || ''
      ).trim();
      const head = body ? `${indent}${prefix} ${body}` : '';
      const nested = formatStructuredQuestions(
        q.sub_questions || q.subQuestions || q.parts || q.sous_questions,
        depth + 1
      );
      return [head, nested].filter(Boolean).join('\n');
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Extrait de manière résiliente l'énoncé d'un exercice quels que soient les noms de champs retournés par l'IA.
 */
export function extractExerciseStatementText(ex) {
  if (!ex) return '';
  if (typeof ex === 'string') return ex.trim();
  if (typeof ex !== 'object') return '';

  const stringFields = [
    ex.statement,
    ex.content,
    ex.enonce,
    ex['énoncé'],
    ex.problem,
    ex.body,
    ex.text,
    ex.contenu,
    ex.description
  ];
  for (const val of stringFields) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = extractExerciseStatementText(val);
      if (nested) return nested;
    }
  }

  const intro = String(ex.preamble || ex.intro || ex.context || ex.consigne || '').trim();
  const qList = ex.questions || ex.parts || ex.sub_questions || ex.items;
  const formattedQuestions = formatStructuredQuestions(Array.isArray(qList) ? qList : []);
  return [intro, formattedQuestions].filter(Boolean).join('\n').trim();
}

/**
 * Extrait de manière résiliente le corrigé d'un exercice (chaîne ou étapes structurées).
 */
export function extractExerciseSolutionText(ex) {
  if (!ex || typeof ex !== 'object') return '';
  const stringFields = [
    ex.solution,
    ex.corrige,
    ex['corrigé'],
    ex.correction,
    ex.detailed_solution,
    ex.answer,
    ex.reponse,
    ex['réponse']
  ];
  for (const val of stringFields) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  const steps = ex.solution_steps || ex.steps;
  if (Array.isArray(steps) && steps.length > 0) {
    return steps
      .map((s) => {
        if (typeof s === 'string') return s.trim();
        if (s && typeof s === 'object') {
          const label = s.step || s.label || s.title || '';
          const txt = s.text || s.explanation || s.detail || s.result || '';
          return [label ? `**${label}**` : '', txt].filter(Boolean).join(' : ');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function hasSubstantialStatement(ex) {
  return extractExerciseStatementText(ex).length >= MIN_SUBSTANTIAL_STATEMENT_LEN;
}

/**
 * Post-traite un exercice brut retourné par le modèle.
 */
export function normalizeExerciseSection(ex, idx, { normLevel, language, docType, sheetTitle }) {
  const isAr = language === 'ar';
  const rawStatement = extractExerciseStatementText(ex);
  const statement = cleanGeneratedMathText(rawStatement);

  let solution = extractExerciseSolutionText(ex);
  if (solution) {
    solution = filterBaremeByDocType(solution, docType, sheetTitle);
    solution = cleanGeneratedMathText(solution);
  }

  const normalized = {
    id: ex.id || `ex-${idx + 1}-${Date.now()}`,
    type: 'exercise',
    title: fixLinguisticAndOcrErrors(ex.title || `${isAr ? 'التمرين ' : 'Exercice '}${idx + 1}`),
    axis: (ex.axis || '').trim(),
    bloom_level: (ex.bloom_level || '').trim(),
    points: (ex.points || '').trim(),
    content: statement,
    items: buildSectionItems(statement),
    solution,
    verification_note: (ex.verification_note || '').trim(),
    language,
    section_number: `${idx + 1}`
  };

  normalized.audit = auditExerciseCompliance(normalized, normLevel, language);
  return normalized;
}

function extractGeminiCandidateText(candidate) {
  const parts = candidate?.content?.parts || [];
  const nonThought = parts.filter(p => !p.thought);
  const text = (nonThought.length > 0 ? nonThought : parts).map(p => p.text || '').join('');
  return {
    text,
    finishReason: candidate?.finishReason || ''
  };
}

/**
 * Appel unifié Gemini Multimodal : priorise le proxy serveur sécurisé (/api/gemini/generate)
 * puis bascule vers les modèles actifs directs si nécessaire.
 */
async function callGeminiMultimodal({
  systemInstruction,
  userPrompt,
  images = [],
  geminiKey = '',
  temperature = 0.35,
  maxOutputTokens = 32768,
  preferPro = false
}) {
  const storedModel = (typeof localStorage !== 'undefined' ? (localStorage.getItem('geminiModel') || '') : '').trim().replace(/^models\//, '');
  const primaryModel = preferPro
    ? 'gemini-2.5-pro'
    : (storedModel && !/gemini-(?:1\.5|2\.0|3\.5|3\.1)/.test(storedModel) ? storedModel : 'gemini-2.5-flash');

  const userParts = [{ text: userPrompt }];
  for (const img of images) {
    if (img?.base64) {
      userParts.push({
        inlineData: {
          mimeType: img.mimeType || 'image/jpeg',
          data: img.base64
        }
      });
    }
  }

  const genConfig = {
    temperature,
    maxOutputTokens,
    responseMimeType: 'application/json',
  };
  if (images.length > 0) {
    genConfig.mediaResolution = 'MEDIA_RESOLUTION_HIGH';
  }

  const requestBody = {
    model: primaryModel,
    apiKey: geminiKey?.trim() || undefined,
    systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
    contents: [{ role: 'user', parts: userParts }],
    generationConfig: genConfig
  };

  let lastError = null;

  // 1) Proxy serveur sécurisé (gère la clé serveur et la cascade officielle)
  try {
    const proxyRes = await fetch('/api/gemini/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (proxyRes.ok) {
      const proxyData = await proxyRes.json();
      const extracted = extractGeminiCandidateText(proxyData?.data?.candidates?.[0]);
      if (extracted.text) return extracted;
    } else {
      const errBody = await proxyRes.json().catch(() => ({}));
      lastError = new Error(errBody?.error || `Erreur serveur IA (${proxyRes.status})`);
    }
  } catch (proxyErr) {
    lastError = proxyErr;
  }

  // 2) Fallback direct REST uniquement si clé locale fournie
  const cleanKey = geminiKey?.trim();
  if (cleanKey) {
    const directCascade = Array.from(new Set([
      primaryModel,
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.5-flash-lite'
    ]));

    for (const m of directCascade) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(cleanKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: requestBody.systemInstruction,
            contents: requestBody.contents,
            generationConfig: genConfig
          })
        });

        if (res.ok) {
          const data = await res.json();
          const extracted = extractGeminiCandidateText(data?.candidates?.[0]);
          if (extracted.text) return extracted;
        } else {
          const errData = await res.json().catch(() => ({}));
          lastError = new Error(errData?.error?.message || `HTTP ${res.status}`);
        }
      } catch (e) {
        lastError = e;
      }
    }
  }

  throw lastError || new Error('Impossible de joindre le moteur Gemini. Vérifiez la clé API dans les paramètres.');
}

/**
 * Extrait et normalise l'objet JSON retourné par parseAiJsonResponse ({ parsed, strategyUsed }).
 */
function unwrapParsedAiPayload(rawResult) {
  const rawText = typeof rawResult === 'string' ? rawResult : (rawResult?.text || '');
  const finishReason = typeof rawResult === 'object' ? (rawResult?.finishReason || '') : '';
  const res = parseAiJsonResponse(rawText);
  const obj = res?.parsed !== undefined ? res.parsed : res;
  const strategyUsed = res?.strategyUsed || '';
  const isTruncated = finishReason === 'MAX_TOKENS' || strategyUsed === 'truncated_full_repair';

  const attachMeta = (payload) => {
    if (!payload || typeof payload !== 'object') return payload;
    return { ...payload, __truncated: isTruncated, __strategyUsed: strategyUsed };
  };

  if (Array.isArray(obj)) {
    return attachMeta({ exercises: obj });
  }
  if (!obj || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj.exercises) && obj.exercises.length > 0) {
    return attachMeta(obj);
  }
  if (Array.isArray(obj.sections) && obj.sections.length > 0) {
    return attachMeta({ ...obj, exercises: obj.sections });
  }
  if (Array.isArray(obj.items) && obj.items.length > 0) {
    return attachMeta({ ...obj, exercises: obj.items });
  }
  if (Array.isArray(obj.data?.exercises) && obj.data.exercises.length > 0) {
    return attachMeta({ ...obj.data });
  }
  if (Array.isArray(obj.data?.sections) && obj.data.sections.length > 0) {
    return attachMeta({ ...obj.data, exercises: obj.data.sections });
  }
  if (hasSubstantialStatement(obj)) {
    return attachMeta({ sheet_title: obj.sheet_title || obj.title || '', exercises: [obj] });
  }
  return attachMeta(obj);
}

/**
 * Fusionne prudemment les exercices audités (Pass 2) avec le brouillon (Pass 1)
 * pour ne jamais écraser un énoncé ou un corrigé valide par un champ vidé/tronqué.
 */
function mergeAuditedExercisesSafely(draft, audited) {
  if (!audited?.exercises || !Array.isArray(audited.exercises) || audited.exercises.length === 0) {
    return draft;
  }
  const draftList = draft?.exercises || [];
  const validAuditedCount = audited.exercises.filter(hasSubstantialStatement).length;
  if (validAuditedCount === 0) {
    return draft;
  }

  const mergedExercises = [];
  const totalLen = Math.max(draftList.length, audited.exercises.length);
  for (let i = 0; i < totalLen; i++) {
    const dEx = draftList[i];
    const aEx = audited.exercises[i];
    if (!aEx || !hasSubstantialStatement(aEx)) {
      if (dEx && hasSubstantialStatement(dEx)) {
        mergedExercises.push(dEx);
      }
      continue;
    }
    const keptSolution = extractExerciseSolutionText(aEx) ? undefined : extractExerciseSolutionText(dEx);
    mergedExercises.push({
      ...dEx,
      ...aEx,
      title: (aEx.title && aEx.title.trim()) || dEx?.title || '',
      ...(keptSolution ? { solution: keptSolution } : {})
    });
  }

  if (mergedExercises.length === 0) {
    return draft;
  }

  return {
    ...draft,
    ...audited,
    sheet_title: (audited.sheet_title && audited.sheet_title.trim()) || draft.sheet_title || '',
    exercises: mergedExercises
  };
}

/**
 * Pass 2 : Audit mathématique et vérification de conformité aux programmes marocains.
 */
async function auditAndRepairDraftWithAI({
  draft,
  normLevel,
  levelLabel,
  chapterTitle,
  language,
  docType,
  pedagogicalDirectives,
  geminiKey
}) {
  const isAr = language === 'ar';

  const auditSystem = `Tu es Vérificateur Scientifique et Inspecteur Général de Mathématiques au Maroc (MEN).
Ta mission est d'AUDITER et CORRIGER avec une rigueur mathématique absolue le brouillon JSON d'exercices fourni.

CONTRÔLES OBLIGATOIRES SUR CHAQUE EXERCICE :
1. EXACTITUDE MATHÉMATIQUE :
   - Recalcule mentalement chaque limite, dérivée, primitive, intégrale, discriminant, suite récurrente, module, argument, distance et probabilité.
   - Vérifie la cohérence entre l'énoncé et la solution : si l'énoncé demande "Montrer que $f'(x) = ...$", vérifie que la formule donnée dans l'énoncé EST EXACTEMENT égale à la dérivée réelle de $f(x)$ ! Sinon, CORRIGE l'énoncé et la solution !
   - Vérifie les domaines de définition ($\\mathcal{D}_f$), les bornes d'inégalités, les signes, et les hypothèses des théorèmes (TVI : continuité sur $[a,b]$, changement de signe, monotonie stricte).
2. CONFORMITÉ AU PROGRAMME MAROCAIN (${levelLabel}) :
${pedagogicalDirectives}
   - Supprime et remplace immédiatement toute méthode hors programme (ex: L'Hôpital, Rolle/TAF en PC/SVT, changement de variable en intégration PC/SVT, etc.).
3. QUALITÉ LATEX & LANGUE (${isAr ? 'Arabe officiel + LaTeX LTR' : 'Français BIOF + LaTeX'}) :
   - Tous les symboles mathématiques doivent être encadrés proprement par \`$...$\` ou \`$$...$$\`.
   - Aucun backslash cassé ni troncature.

Retourne UNIQUEMENT le JSON corrigé complet avec exactement la même structure + un champ court \`"verification_note"\` dans chaque exercice indiquant ce qui a été vérifié/corrigé (ex: "${isAr ? 'تم التحقق من المشتقة، النهايات، ومطابقة التوجيهات الرسمية' : 'Dérivées, limites et conformité MEN vérifiées'}").`;

  const auditUser = `Chapitre : ${chapterTitle}\nType de document : ${docType}\nBrouillon JSON à vérifier et réparer :\n${JSON.stringify(draft)}`;

  const rawVerified = await callGeminiMultimodal({
    systemInstruction: auditSystem,
    userPrompt: auditUser,
    geminiKey,
    temperature: 0.12,
    maxOutputTokens: 32768
  });

  const parsed = unwrapParsedAiPayload(rawVerified);
  return mergeAuditedExercisesSafely(draft, parsed);
}

/**
 * Pipeline principal : Conception multimodale (texte et/ou image) + Audit Mathématique & Pédagogique.
 */
export async function generateExerciseSeries({
  level,
  chapterTitle,
  difficulty,
  count,
  language,
  docPreset = 'exercises',
  respectGuidelines = true,
  customDirectives = '',
  includeSolutions = true,
  includeBareme = true,
  autoVerify = true,
  referenceImages = [],
  inspirationMode = 'variation',
  geminiKey = '',
  onProgress
}) {
  const isAr = language === 'ar';
  const normLevel = normalizeLevel(level);
  const levelMeta = MOROCCAN_CURRICULA[normLevel] || MOROCCAN_CURRICULA[level] || MOROCCAN_CURRICULA['2bac_pc_svt'];
  const levelLabel = isAr ? levelMeta.labelAr : levelMeta.labelFr;
  const diffObj = DIFFICULTIES.find(d => d.id === difficulty) || DIFFICULTIES[1];
  const diffDesc = isAr ? diffObj.labelAr : diffObj.labelFr;
  const presetObj = DOC_PRESETS.find(p => p.id === docPreset) || DOC_PRESETS[0];

  const domain = detectLessonDomain(chapterTitle, { chapterTitle, docTitle: chapterTitle });
  const pedagogicalDirectives = respectGuidelines
    ? getMoroccanPedagogicalDirectives(normLevel, domain, isAr)
    : '';

  const hasImages = Array.isArray(referenceImages) && referenceImages.length > 0;

  if (onProgress) {
    onProgress(
      hasImages
        ? (isAr ? 'قراءة وتحليل صورة التمرين وتطبيق التوجيهات البيداغوجية...' : 'Analyse visuelle de l\'image et cadrage pédagogique MEN...')
        : (isAr ? 'تصميم تمارين مبتكرة ومطابقة للأطر المرجعية المغربية...' : 'Conception des exercices inédits selon le cadre de référence...')
    );
  }

  let imageInstructionBlock = '';
  if (hasImages) {
    if (inspirationMode === 'extract_clean') {
      imageInstructionBlock = `
MODE VISION — EXTRACTION FIDÈLE & CORRECTION PÉDAGOGIQUE :
- Analyse avec une précision maximale les images d'exercices jointes (symboles, puissances, indices, racines, fractions, matrices, courbes).
- Extrais le ou les exercices présents dans l'image en conservant l'intention mathématique exacte, tout en corrigeant d'éventuelles fautes de frappe, notation non standard ou erreurs mathématiques.
- Complète obligatoirement les questions tronquées si nécessaire pour la cohérence, et rédige le corrigé officiel conforme au MEN marocain.
${count > 1 ? `- Si l'image ne contient qu'un seul exercice et que ${count} exercices sont demandés, extrais d'abord fidèlement celui de l'image comme Exercice 1, puis crée les exercices suivants en variation directe du même style.` : ''}`;
    } else if (inspirationMode === 'remix_harder') {
      imageInstructionBlock = `
MODE VISION — APPROFONDISSEMENT & PROLONGEMENT INSPIRÉ DE L'IMAGE :
- Identifie le cœur mathématique, les méthodes et les techniques présentes dans l'image jointe.
- Conçois ${count} exercices originaux qui prennent cet exercice comme point de départ et le prolongent vers des questions de raisonnement avancé, d'interprétation géométrique ou de synthèse type Examen National marocain.
- Ne recopie pas mécaniquement les mêmes expressions : crée de nouveaux objets mathématiques (nouvelles fonctions/suites/configurations) plus riches et progressifs.`;
    } else {
      imageInstructionBlock = `
MODE VISION — INSPIRATION & VARIATION PARALLÈLE :
- Observe attentivement l'image jointe pour comprendre : le type d'exercice, la structure de l'enchaînement des questions, les compétences ciblées et le niveau de difficulté.
- Conçois ${count} exercices 100% NOUVEAUX ET ISOMORPHES inspirés de cette image : change les fonctions, suites, coefficients, points et valeurs numériques de manière mathématiquement saine (résultats propres et vérifiés), tout en gardant le même esprit didactique et en respectant le programme de "${levelLabel}".`;
    }
  }

  const presetRules =
    docPreset === 'olympiades'
      ? `FORMAT DOCUMENT : OLYMPIADES DE MATHÉMATIQUES (ÉDITION PRESTIGE — RÉSERVÉ AUX ÉLÈVES EXCELLENTS). Conçois des PROBLÈMES D'OLYMPIADES ORIGINAUX ET STIMULANTS inspirés des Olympiades Nationales Marocaines / IMO autour du thème "${chapterTitle}" : astuces élégantes, invariants, inégalités, raisonnements non routiniers, questions ouvertes ou enchaînées. Inclus optionnellement une ligne "Indication : ..." subtile, et rédige dans le champ solution une démonstration rigoureuse mettant en avant "Idée clé : ..." et chaque étape logique.`
      : docPreset === 'exercice_synthese'
      ? `FORMAT DOCUMENT : EXERCICE DE SYNTHÈSE (FICHE UNIQUE GRAND FORMAT). Conçois UN EXERCICE COMPLET ET RICHE (enchaîné, structuré en questions progressives 1) a) b), 2) a) b), 3)... ou Partie I / Partie II) mobilisant plusieurs théorèmes clés du chapitre "${chapterTitle}" avec une rédaction claire adaptée à une fiche A4 dédiée et son corrigé séparé.`
      : docPreset === 'homework'
      ? `FORMAT DOCUMENT : DEVOIR SURVEILLÉ OFFICIEL MAROCAIN. Chaque exercice comporte un barème précis totalisant ~20 pts, une structure calibrée pour un contrôle écrit (application + raisonnement), et des consignes rigoureuses.`
      : docPreset === 'application'
        ? `FORMAT DOCUMENT : FICHE D'APPLICATIONS DIRECTES DU COURS. Exercices courts, ciblés et immédiatement exploitables en classe pour fixer les théorèmes.`
        : docPreset === 'exam_prep'
          ? `FORMAT DOCUMENT : PRÉPARATION EXAMEN NATIONAL / CONCOURS. Style rédactionnel exact des épreuves nationales du Maroc avec questions enchaînées et barème détaillé.`
          : `FORMAT DOCUMENT : SÉRIE D'EXERCICES COMPLÈTE. Couverture équilibrée des différents axes du chapitre "${chapterTitle}" avec progression logique.`;

  const baremeInstruction = includeBareme
    ? `Attribue un barème cohérent à chaque exercice ("points": "4 pts", "6 pts", etc.) adapté au niveau et totalisant ~20 points.`
    : `Laisse "points": "".`;

  const solutionInstruction = includeSolutions
    ? `Rédige pour CHAQUE exercice une "solution" modèle détaillée, étape par étape, avec justifications explicites des théorèmes (sans jamais sauter de calcul ni d'étape logique).`
    : `Laisse "solution": "".`;

  const langInstruction = isAr
    ? `Rédige TOUT en ARABE mathématique officiel marocain (المصطلحات الرسمية المعتمدة في الكتاب المدرسي، مثل: دالة متصلة، مبرهنة القيم الوسيطية، رتابة قطعية، متتالية مكبورة، فرع شلجمي...) مع الإبقاء على الرموز الرياضية اللاتينية داخل LaTeX ($f(x)$, $\\mathbb{R}$, $\\lim_{x \\to +\\infty}$).`
    : `Rédige TOUT en FRANÇAIS BIOF officiel du Maroc (terminologie exacte du manuel marocain et des examens nationaux).`;

  const systemPrompt = `Tu es Inspecteur Général Pédagogique et Agrégé de Mathématiques au Ministère de l'Éducation Nationale du Maroc.
Ta mission est de concevoir une production mathématique SANS AUCUNE ERREUR DE CALCUL NI ÉCART AU PROGRAMME pour "${levelLabel}", chapitre "${chapterTitle}".

${respectGuidelines ? `ORIENTATIONS PÉDAGOGIQUES OFFICIELLES MAROCAINES (${levelLabel}) :\n${pedagogicalDirectives}\n` : ''}
${presetRules}
${imageInstructionBlock}
${langInstruction}
${baremeInstruction}
${solutionInstruction}
${customDirectives.trim() ? `\nCONSIGNES PRIORITAIRES DE L'ENSEIGNANT :\n"${customDirectives.trim()}"\n` : ''}

EXIGENCES DE QUALITÉ NON NÉGOCIABLES :
1. ZÉRO ERREUR MATHÉMATIQUE : Avant d'écrire une équation, dérivée, limite ou intégrale, calcule-la exactement. Choisis des coefficients qui donnent des racines, limites et résultats propres et exacts.
2. COUVERTURE PÉDAGOGIQUE : ${count} exercices distincts, complets, avec au minimum 3 à 5 questions numérotées et hiérarchisées (` + '`1) a) ... b) ... 2) ...`' + `). Jamais de phrase vague sans questions !
3. TAXONOMIE DE BLOOM : Chaque exercice indique son axe pédagogique ("axis") et son niveau cognitif ("bloom_level" : ex. Application / Analyse / Synthèse).
4. FORMAT JSON STRICT :
Retourne UNIQUEMENT un objet JSON valide :
{
  "sheet_title": "${isAr ? 'سلسلة تمارين : ' : `${presetObj.labelFr} : `}${chapterTitle}",
  "vision_summary": "${hasImages ? (isAr ? 'ملخص ما تم استخلاصه من الصورة...' : 'Analyse concise de l\'exercice de référence...') : ''}",
  "exercises": [
    {
      "id": "ex-1",
      "title": "${isAr ? 'التمرين 1 : ...' : 'Exercice 1 : ...'}",
      "axis": "${isAr ? 'المحور' : 'Axe ciblé'}",
      "bloom_level": "${isAr ? 'التطبيق / التحليل' : 'Application / Raisonnement'}",
      "points": "${includeBareme ? '5 pts' : ''}",
      "statement": "Énoncé complet avec LaTeX $...$ et questions 1) a), b), 2), 3)...",
      "solution": "Corrigé complet vérifié mathématiquement étape par étape..."
    }
  ]
}
RÈGLE JSON CRITIQUE : Double impérativement les antislashs LaTeX dans les chaînes JSON ("\\\\frac", "\\\\lim", "\\\\sqrt", "\\\\mathbb{R}").`;

  const userPrompt = hasImages
    ? `En te basant sur l'(les) image(s) d'exercice jointe(s) selon le mode "${inspirationMode}", génère ${count} exercice(s) complet(s) de difficulté "${diffDesc}" pour "${levelLabel}" sur "${chapterTitle}".`
    : `Conçois une série de ${count} exercice(s) 100% inédits et complets de difficulté "${diffDesc}" pour "${levelLabel}" sur le chapitre "${chapterTitle}". Vérifie chaque calcul avant de répondre.`;

  const runDraftPass = async (retryAttempt = false) => {
    const rawDraft = await callGeminiMultimodal({
      systemInstruction: systemPrompt,
      userPrompt: retryAttempt
        ? `${userPrompt}\nIMPORTANT : Retourne impérativement un champ "statement" complet et non vide avec toutes les questions numérotées (1), a), b), 2)...) pour chaque exercice.`
        : userPrompt,
      images: referenceImages,
      geminiKey,
      temperature: retryAttempt ? 0.2 : (inspirationMode === 'extract_clean' && hasImages ? 0.15 : 0.4),
      maxOutputTokens: retryAttempt ? 65536 : 32768
    });

    const candidateParsed = unwrapParsedAiPayload(rawDraft);
    const list = Array.isArray(candidateParsed?.exercises) ? candidateParsed.exercises : [];
    const validOnly = list.filter(hasSubstantialStatement);
    return { parsed: candidateParsed, validOnly };
  };

  let { parsed, validOnly } = await runDraftPass(false);
  if (validOnly.length === 0) {
    if (onProgress) {
      onProgress(isAr ? 'إعادة طلب التوليد بسبب رد ناقص من النموذج...' : 'Réponse IA incomplète détectée — relance automatique avec plus de capacité...');
    }
    const retried = await runDraftPass(true);
    parsed = retried.parsed;
    validOnly = retried.validOnly;
  }

  if (validOnly.length === 0) {
    throw new Error(
      isAr
        ? 'أرجع نموذج الذكاء الاصطناعي تمريناً فارغاً أو مبتوراً. يرجى إعادة المحاولة أو تقليل عدد التمارين.'
        : 'Le modèle IA a retourné une réponse tronquée ou sans énoncé. Veuillez réessayer.'
    );
  }
  parsed = { ...parsed, exercises: validOnly };

  // Pass 2 : Audit mathématique & conformité MEN autonome
  if (autoVerify) {
    if (onProgress) {
      onProgress(isAr ? 'مراجعة الحسابات الرياضية والتحقق من مطابقة التوجيهات الرسمية...' : 'Audit mathématique autonome et vérification des programmes MEN...');
    }
    try {
      parsed = await auditAndRepairDraftWithAI({
        draft: parsed,
        normLevel,
        levelLabel,
        chapterTitle,
        language,
        docType: presetObj.docType,
        pedagogicalDirectives,
        geminiKey
      });
    } catch (auditErr) {
      console.warn('[AI Exercise Gen] Pass 2 audit fallback to draft:', auditErr?.message || auditErr);
    }
  }

  if (onProgress) {
    onProgress(isAr ? 'تنسيق الصيغ الرياضية وإعداد المعاينة التفاعلية...' : 'Finalisation du rendu LaTeX et inspection finale...');
  }

  const sheetTitle = fixLinguisticAndOcrErrors(parsed.sheet_title || `${isAr ? 'سلسلة تمارين : ' : `${presetObj.labelFr} : `}${chapterTitle}`);
  const sections = parsed.exercises.map((ex, idx) =>
    normalizeExerciseSection(ex, idx, {
      normLevel,
      language,
      docType: presetObj.docType,
      sheetTitle
    })
  );

  return {
    title: sheetTitle,
    level: selectedLevelOrNormalized(level, normLevel),
    subject: isAr ? 'الرياضيات' : 'Mathématiques',
    docType: presetObj.docType,
    chapterNumber: '',
    isActive: true,
    visionSummary: (parsed.vision_summary || '').trim(),
    content: {
      level: selectedLevelOrNormalized(level, normLevel),
      doc_type: presetObj.docType,
      metadata: {
        language,
        difficulty,
        docPreset,
        verifiedByAi: autoVerify,
        inspiredByImage: hasImages
      },
      header: {
        subject: isAr ? 'الرياضيات' : 'Mathématiques',
        prep_title: levelLabel,
        fiche_title: sheetTitle,
        teacher: (typeof localStorage !== 'undefined' ? localStorage.getItem('teacher_name') : '') || 'Professeur',
        phone: '',
        schools: [isAr ? 'الثانوي التأهيلي' : 'Lycée Qualifiant']
      },
      sections
    }
  };
}

function selectedLevelOrNormalized(rawLevel, normLevel) {
  return rawLevel || normLevel || '2bac_pc_svt';
}

/**
 * Actions Copilot ciblées sur un seul exercice (sans régénérer toute la série).
 */
export async function transformSingleExercise({
  exercise,
  exerciseIndex,
  action = 'variant', // 'variant' | 'simplify' | 'deepen' | 'verify_enrich' | 'add_one'
  level,
  chapterTitle,
  language,
  docType = 'exercises',
  includeSolutions = true,
  includeBareme = true,
  geminiKey = ''
}) {
  const isAr = language === 'ar';
  const normLevel = normalizeLevel(level);
  const levelMeta = MOROCCAN_CURRICULA[normLevel] || MOROCCAN_CURRICULA['2bac_pc_svt'];
  const levelLabel = isAr ? levelMeta.labelAr : levelMeta.labelFr;
  const domain = detectLessonDomain(`${chapterTitle} ${exercise?.content || ''}`, { chapterTitle });
  const directives = getMoroccanPedagogicalDirectives(normLevel, domain, isAr);

  const actionInstructions = {
    variant: isAr
      ? 'أنشئ تمريناً بديلاً جديداً كلياً بنفس المحور والهدف البيداغوجي مع تغيير الدالة والمعطيات والأرقام، مع ضمان صحة جميع الحسابات.'
      : 'Génère un NOUVEL exercice parallèle sur le même axe pédagogique, avec de nouvelles fonctions/données numériques vérifiées.',
    simplify: isAr
      ? 'أعد صياغة هذا التمرين ليكون أسهل وأكثر تدرجاً ومباشرة للتلاميذ (تطبيق مباشر للقواعد مع تفكيك الأسئلة).'
      : 'Réécris cet exercice de manière plus accessible et guidée (application directe avec sous-questions détaillées).',
    deepen: isAr
      ? 'ارتقِ بمستوى هذا التمرين بإضافة أسئلة استدلالية أو تركيبية أعمق مع الحفاظ التام على حدود المقرر الرسمي.'
      : 'Approfondis cet exercice avec des questions de synthèse et de raisonnement avancé tout en restant strictement dans le programme.',
    verify_enrich: isAr
      ? 'دقق كافة الحسابات في التمرين، أصلح أي خلل رياضي أو خرق للتوجيهات الرسمية، وأغنِ الحل النموذجي بخطوات واضحة ومفصلة.'
      : 'Audite mathématiquement l\'énoncé et la solution, corrige toute imprécision ou méthode hors-programme, et enrichis le corrigé pas à pas.',
    add_one: isAr
      ? 'ابتكر تمريناً إضافياً جديداً ومكملاً للتمارين الموجودة في هذا المحور، مع حله الكامل.'
      : 'Crée un nouvel exercice complémentaire sur ce chapitre avec énoncé complet et corrigé détaillé.'
  };

  const sys = `Tu es Inspecteur Général de Mathématiques au Maroc (${levelLabel}).
Langue requise : ${isAr ? 'Arabe officiel marocain + LaTeX' : 'Français BIOF + LaTeX'}.
Règles du programme :
${directives}

Instruction spécifique : ${actionInstructions[action] || actionInstructions.variant}
${includeSolutions ? 'Fournis une solution complète et vérifiée.' : 'Laisse "solution": "".'}
${includeBareme ? 'Inclus "points" (ex: "5 pts").' : 'Laisse "points": "".'}

Retourne UNIQUEMENT un objet JSON :
{
  "title": "${isAr ? `التمرين ${exerciseIndex + 1} : ...` : `Exercice ${exerciseIndex + 1} : ...`}",
  "axis": "...",
  "bloom_level": "...",
  "points": "${exercise?.points || (includeBareme ? '5 pts' : '')}",
  "statement": "Énoncé complet avec 1) a), b), 2)...",
  "solution": "Corrigé vérifié étape par étape...",
  "verification_note": "${isAr ? 'تمت المراجعة والتحقق' : 'Vérifié mathématiquement & conforme MEN'}"
}`;

  const user = action === 'add_one'
    ? `Chapitre : ${chapterTitle}\nNuméro d'ordre : ${exerciseIndex + 1}\nCrée un nouvel exercice complémentaire.`
    : `Chapitre : ${chapterTitle}\nExercice actuel :\nTitre : ${exercise?.title || ''}\nÉnoncé :\n${exercise?.content || ''}\nSolution actuelle :\n${exercise?.solution || ''}\n\nApplique l'action "${action}" et retourne le JSON.`;

  const raw = await callGeminiMultimodal({
    systemInstruction: sys,
    userPrompt: user,
    geminiKey,
    temperature: action === 'verify_enrich' ? 0.12 : 0.4,
    maxOutputTokens: 16384
  });

  const parsed = unwrapParsedAiPayload(raw);
  const exObj = parsed?.exercises?.[0] || parsed;
  if (!exObj || !hasSubstantialStatement(exObj)) {
    throw new Error(isAr ? 'تعذر تحديث التمرين. يرجى المحاولة مرة أخرى.' : 'Réponse invalide lors de la transformation de l\'exercice.');
  }

  return normalizeExerciseSection(exObj, exerciseIndex, {
    normLevel,
    language,
    docType,
    sheetTitle: chapterTitle
  });
}
