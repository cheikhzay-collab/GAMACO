// src/utils/aiExerciseSolver.js
// Multi-Engine AI Exercise Solver (DeepSeek, Gemini, Claude)
// Conçu selon les Orientations Pédagogiques Officielles Marocaines (التوجيهات التربوية الرسمية لمادة الرياضيات)
// Adopte la démarche méthodologique rigoureuse d'un Inspecteur Pédagogique National ou Professeur Agrégé

import { normalizeLevel, getLevelDisplayName } from './levelHelpers';
import { ensureMathDelimiters, estimateSolutionLineCount, MAX_DP_LINES } from './devoirPrimeHelpers.js';
import { normalizeGraphSpec } from './mathGraphPlotter';

/**
 * Détecte le domaine et le chapitre mathématique marocain concerné à partir de l'énoncé et des métadonnées
 */
export function detectLessonDomain(exerciseContent = '', metadata = {}) {
  const text = `${exerciseContent} ${metadata.docTitle || ''} ${metadata.chapterTitle || ''} ${metadata.sectionTitle || ''} ${metadata.contenus || ''} ${metadata.capacitesAttendues || ''}`.toLowerCase();

  if (text.includes('complexe') || text.includes('forme algébrique') || text.includes('argument') || text.includes('module') || text.includes('عقدية') || text.includes('العقدية')) {
    return 'nombres_complexes';
  }
  if (text.includes('intégral') || text.includes('primitive') || text.includes('par parties') || text.includes('intégration') || text.includes('تكامل') || text.includes('أصلية') || text.includes('مكاملة بالأجزاء')) {
    return 'calcul_integral_primitives';
  }
  if (text.includes('différentielle') || text.includes('équadiff') || text.includes('y\'') || text.includes('y\'\'') || text.includes('تفاضلية')) {
    return 'equations_differentielles';
  }
  if (text.includes('suite') || text.includes('u_n') || text.includes('v_n') || text.includes('récurrence') || text.includes('متتالية') || text.includes('ترجع') || text.includes('حسابية') || text.includes('هندسية')) {
    return 'suites_numeriques';
  }
  if (text.includes('logarithme') || text.includes('ln(') || text.includes('\\ln') || text.includes('لوغاريتم') || text.includes('نيبيري')) {
    return 'fonctions_logarithmes';
  }
  if (text.includes('exponentielle') || text.includes('exp(') || text.includes('\\exp') || text.includes('e^x') || text.includes('أسية') || text.includes('الأسية')) {
    return 'fonctions_exponentielles';
  }
  if (text.includes('probabilité') || text.includes('dénombrement') || text.includes('combinaison') || text.includes('urne') || text.includes('احتمال') || text.includes('تعداد') || text.includes('متغير عشوائي')) {
    return 'probabilites_denombrement';
  }
  if (text.includes('espace') || text.includes('produit scalaire') || text.includes('produit vectoriel') || text.includes('sphère') || text.includes('plan') || text.includes('فضائية') || text.includes('فلكة') || text.includes('متجهي')) {
    return 'geometrie_espace';
  }
  if (text.includes('arithmétique') || text.includes('divisibilité') || text.includes('congruence') || text.includes('bézout') || text.includes('gauss') || text.includes('حسابيات') || text.includes('قابلية القسمة') || text.includes('موافقات')) {
    return 'arithmetique';
  }
  if (text.includes('groupe') || text.includes('anneau') || text.includes('corps') || text.includes('loi de composition') || text.includes('بنيات جبرية') || text.includes('قانون تركيب')) {
    return 'structures_algebriques';
  }
  if (text.includes('barycentre') || text.includes('مرجح')) {
    return 'barycentre';
  }
  if (text.includes('trigonométrie') || text.includes('cos') || text.includes('sin') || text.includes('tan') || text.includes('مثلثي') || text.includes('مثلثية')) {
    return 'trigonometrie';
  }
  if (text.includes('dérivab') || text.includes('dérivée') || text.includes('tangente') || text.includes('point d\'inflexion') || text.includes('concavité') || text.includes('اشتقاق') || text.includes('مماس') || text.includes('انعطاف') || text.includes('تقعر')) {
    return 'derivation_etude_fonctions';
  }
  if (text.includes('limite') || text.includes('continuité') || text.includes('tvi') || text.includes('asymptote') || text.includes('valeurs intermédiaires') || text.includes('نهاية') || text.includes('اتصال') || text.includes('قيم وسيطية') || text.includes('مقارب')) {
    return 'limites_continuite';
  }
  if (text.includes('polynôme') || text.includes('second degré') || text.includes('discriminant') || text.includes('حدودية') || text.includes('درجة ثانية')) {
    return 'polynomes_equations';
  }
  if (text.includes('logique') || text.includes('proposition') || text.includes('raisonnement') || text.includes('منطق') || text.includes('عبارة') || text.includes('استدلال')) {
    return 'logique_ensembles';
  }

  return 'analyse_generale';
}

/**
 * Génère le bloc des Orientations Pédagogiques Officielles Marocaines adaptées au niveau et au domaine
 */
export function getMoroccanPedagogicalDirectives(normLevel, domain, isAr) {
  if (isAr) {
    let specificLevelRules;
    let prohibitions;

    if (normLevel === '2bac_pc_svt') {
      specificLevelRules = `
- المستوى المستهدف: الثانية بكالوريا مسلك العلوم التجريبية (علوم فيزيائية وعلوم الحياة والأرض والزراعية).
- المرجع البيداغوجي: الإطار المرجعي للامتحان الوطني الموحد للبكالوريا (شعبة العلوم التجريبية).
- مبرهنة القيم الوسيطية (TVI): يجب التأكد وجوباً من شرط الاتصال على المجال المغلق $[a,b]$ وحساب الجداء $f(a) \\times f(b) < 0$، والشرط الإضافي للرتابة القطعية في حالة طلب وحدانية الحل.
- دراسة الفروع اللانهائية: تحديد النهايات عند المحدات بدقة، ثم حساب $\\lim \\frac{f(x)}{x}$، ثم $\\lim [f(x)-ax]$ مع إعطاء التأويل الهندسي للمنحنى $(\\mathcal{C}_f)$ (مقارب مائل، مقارب عمودي، فرع شلجمي باتجاه محور الأفاصيل أو الراتب أو منصف الربع الأول).
- المتتاليات العددية: البرهان بالترجع (مراحل واضحة: التحقق، الافتراض، الاستنتاج)، دراسة الرتابة ($u_{n+1}-u_n$) والتأطير، وتطبيق مبرهنة تقارب كل متتالية تزايدية ومكبرة أو تناقصية ومصغرة، وحل المعادلة $f(l)=l$ للمتتاليات المعرفة بـ $u_{n+1}=f(u_n)$.
- التكامل: الاعتماد على الدوال الأصلية المباشرة والمكاملة بالأجزاء (IPP) مع التحديد الصريح للدوال المشتقة والأصلية.
- الأعداد العقدية: الانتقال المنظم بين الشكل الجبري والشكل المثلثي والأس، وتحديد المعنى الهندسي للمقادير (المسافة، قياس الزوايا، استقامية النقط، وطبيعة المثلثات والرباعيات، والكتابة العقدية للتحويلات: الإزاحة والتحاكي والدوران).
- الهندسة الفضائية: تحديد المتجهة المنظمية للمستوى، معادلة الفلكة، حساب المسافة $d(\\Omega, (P))$ ومقارنتها بالشعاع $R$ لتحديد تقاطع الفلكة والمستوى.`;

      prohibitions = `
⚠️ الممنوعات والمحظورات الرسمية الصارمة (تؤدي لنقطة الصفر في الامتحان الوطني):
1. قاعدة لوبيتال (Règle de L'Hôpital) ممنوعة منعاً باتاً ومطلقاً في حساب النهايات! يجب حساب النهايات حصرياً بالطرق الرسمية: التعميل بالحد الأكبر، المرافق، التأطير، النهايات الاعتيادية (مثل $\\lim_{x\\to 0}\\frac{e^x-1}{x}=1$ و $\\lim_{x\\to 0}\\frac{\\ln(1+x)}{x}=1$)، أو قابلية الاشتقاق عند نقطة، أو تغيير المتغير القانوني.
2. مبرهنة رول (Rolle) ومبرهنة التزايدات المنتهية (TAF) غير مقررة في مسلك العلوم التجريبية، لا تستخدمهما قط.
3. المكاملة بتغيير المتغير في حساب التكامل غير مقررة لشعبة العلوم التجريبية (استخدم فقط الدوال الأصلية والمكاملة بالأجزاء IPP).
4. مجموع ريمان والجذور النونية للوحدة غير مقررة في هذا المسلك.`;
    } else if (normLevel === '2bac_sm') {
      specificLevelRules = `
- المستوى المستهدف: الثانية بكالوريا شعبة العلوم الرياضية (أ و ب).
- المرجع البيداغوجي: التوجيهات التربوية الرسمية للمفتشية العامة لمادة الرياضيات بالثانوي التأهيلي (العلوم الرياضية).
- الصرامة الاستدلالية القصوى: استخدام المكممات المنطقية بدقة ($\\forall, \\exists, \\exists!$) وصياغة البراهين الرسمية (الخلف، الاستلزام العكسي، الفصل، الترجع القوي).
- التحليل: تطبيق مبرهنة رول ومبرهنة التزايدات المنتهية (TAF) والصيغة العامة لتفاوت التزايدات المنتهية، الاتصال المنتظم، مجموع ريمان لحساب النهايات والتكاملات، والدوال المثلثية العكسية ($\\arctan$).
- البنيات الجبرية: البرهان الصارم على القوانين التركيبية الداخلية، الزمر، الحلقات، الجسوم، والتشاكلات.
- الحسابيات في $\\mathbb{Z}$: استعمال القسمة الإقليدية، الموافقات بترديد $n$، مبرهنة بوزو، مبرهنة غوص، ومبرهنة فيرما الصغرى.
- الأعداد العقدية المتقدمة: الجذور النونية للوحدة والتحويلات النقطية في المستوى العقدي.`;

      prohibitions = `
⚠️ الممنوعات المنهجية:
1. قاعدة لوبيتال ممنوعة أيضاً في الامتحان الوطني لشعبة العلوم الرياضية ويجب التبرير بالنهايات الاعتيادية أو النشر المحدود في السياق المسموح به أو التزايدات المنتهية.
2. تجنب أي استنتاج غير معلل شروطه القبلية (مثلاً إغفال شروط الاستمرار أو قابلية الاشتقاق المفتوحة في TAF).`;
    } else if (normLevel === '1bac_sci' || normLevel === '1bac_sm') {
      specificLevelRules = `
- المستوى المستهدف: الأولى بكالوريا (${normLevel === '1bac_sm' ? 'علوم رياضية' : 'علوم تجريبية وتكنولوجية'}).
- النهايات: حساب النهايات بالتعميل، المرافق، النهايات المثلثية الاعتيادية، دون استعمال الدوال المشتقة في غير موضع العدد المشتق.
- الاشتقاق: حساب العدد المشتق من خلال نهاية معدل التغير، إيجاد معادلة مماس المنحنى $y = f'(x_0)(x-x_0) + f(x_0)$، ودراسة إشارة المشتقة لتحديد رتابة الدالة.
- المرجح: صياغة الخاصية المميزة $\\overrightarrow{MG}$، وإيجاد إحداثيات المرجح، وتحديد المجموعات الهندسية للنقط.
- الجداء السلمي والحساب المثلثي: استعمال صيغ التحويل المثلثية ($\\cos(a+b)$, $\\sin(a+b)$)، ومبرهنة الكاشي، ومبرهنة المتوسط.`;

      prohibitions = `
⚠️ الممنوعات الخاصة بهذا المستوى:
1. يمنع استعمال التكامل وحساب المساحات (مقرر في 2Bac فقط).
2. يمنع استعمال الدوال اللوغاريتمية والأسية (مقررة في 2Bac فقط).
3. يمنع استعمال الأعداد العقدية (مقررة في 2Bac فقط).`;
    } else {
      specificLevelRules = `
- المستوى المستهدف: الجذع المشترك (${normLevel.includes('arts') ? 'آداب وعلوم إنسانية' : 'علمي وتكنولوجي'}).
- المعارف المقررة: الحسابيات في $\\mathbb{N}$ (الأعداد الأولية، القواسم والمضاعفات، الزوجية)، المجموعات، الترتيب والقيمة المطلقة، الحساب المتجهي في المستوى (علاقة شال، الاستقامية)، الحدوديات والدوال من الدرجة الثانية (المميز $\\Delta$).`;

      prohibitions = `
⚠️ الممنوعات الخاصة بالجذع المشترك:
1. يمنع استعمال النهايات وحسابها قطيعاً.
2. يمنع استعمال المشتقات ودوال الاشتقاق نهائياً. يتم تحديد الرتابة عبر معدل التغير $T = \\frac{f(x)-f(y)}{x-y}$ فقط.`;
    }

    return `${specificLevelRules}\n${prohibitions}`;
  } else {
    // Version Française (BIOF)
    let specificLevelRules;
    let prohibitions;

    if (normLevel === '2bac_pc_svt') {
      specificLevelRules = `
- Niveau ciblé : 2ème Année Baccalauréat - Sciences Expérimentales (Option PC / SVT / Sc. Agro - BIOF).
- Référentiel pédagogique : Cadre de Référence Officiel de l'Examen National du Baccalauréat (Ministère de l'Éducation Nationale du Maroc).
- Théorème des Valeurs Intermédiaires (TVI) : Vérifier explicitement : 1) La continuité de $f$ sur l'intervalle $[a, b]$, 2) $f(a) \\times f(b) < 0$ (ou $0 \\in f([a, b])$), et 3) la stricte monotonie si l'unicité de la solution $\\alpha$ est exigée.
- Étude de fonctions & Branches infinies : Calcul rigoureux des limites aux bornes de $\\mathcal{D}_f$. Si $\\lim_{x\\to \\pm\\infty} f(x) = \\pm\\infty$, calculer $\\lim_{x\\to \\pm\\infty} \\frac{f(x)}{x} = a$, puis $\\lim_{x\\to \\pm\\infty} [f(x) - ax] = b$, puis énoncer l'interprétation géométrique complète ("La courbe $(\\mathcal{C}_f)$ admet une branche parabolique de direction...").
- Suites numériques : Démontrer par récurrence avec les trois étapes obligatoires (Initialisation, Hérédité, Conclusion). Étudier la monotonie via le signe de $u_{n+1} - u_n$. Utiliser le théorème de convergence monotone, et résoudre $f(l) = l$ pour les suites $u_{n+1} = f(u_n)$ en justifiant les hypothèses ($f$ continue, $f(I) \\subset I$, $u_0 \\in I$).
- Calcul intégral : Recourir aux primitives directes usuelles et à l'intégration par parties (IPP) en posant clairement $\\begin{cases} u(x) = \\dots & \\implies u'(x) = \\dots \\\\ v'(x) = \\dots & \\implies v(x) = \\dots \\end{cases}$.
- Nombres complexes : Forme algébrique, trigonométrique et exponentielle. Interprétations géométriques des modules et arguments (distances, angles de vecteurs, alignement, cocyclicité). Écritures complexes des transformations (translation $z' = z + b$, homothétie $z' - \\omega = k(z - \\omega)$, rotation $z' - \\omega = e^{i\\theta}(z - \\omega)$).
- Géométrie dans l'espace : Vecteur normal au plan, équation de sphère $(S)$, distance $d(\\Omega, (P))$ et position relative.`;

      prohibitions = `
⚠️ INTERDICTIONS OFFICIELLES ABSOLUES (Sous peine de note 0 à l'Examen National marocain) :
1. RÈGLE DE L'HÔPITAL STRICTEMENT INTERDITE pour le calcul des limites ! Les limites doivent être calculées exclusivement par les méthodes autorisées du programme marocain : factorisation par le terme dominant, expression conjuguée, encadrements, limites de référence ($\\lim_{x\\to 0}\\frac{e^x-1}{x}=1$, $\\lim_{x\\to 0}\\frac{\\ln(1+x)}{x}=1$), changement de variable légal ou nombre dérivé.
2. Théorème de Rolle et Théorème des Accroissements Finis (TAF) INTERDITS (réservés à la branche Sciences Mathématiques). Utiliser uniquement le TVI ou l'étude du signe de la dérivée.
3. Intégration par changement de variable INTERDITE en PC/SVT (utiliser uniquement les primitives directes et l'IPP).
4. Sommes de Riemann et racines n-ièmes de l'unité INTERDITES en PC/SVT.`;
    } else if (normLevel === '2bac_sm') {
      specificLevelRules = `
- Niveau ciblé : 2ème Année Baccalauréat - Sciences Mathématiques A & B (BIOF).
- Référentiel pédagogique : Orientations Pédagogiques Officielles de l'Inspection Générale de Mathématiques (SM).
- Rigueur formelle absolue : Utilisation précise des quantificateurs ($\\forall, \\exists, \\exists!$) et raisonnements axiomatiques complets (absurde, contraposée, récurrence forte, disjonction des cas).
- Analyse : Théorème de Rolle, Théorème des Accroissements Finis (TAF), Inégalité des Accroissements Finis (IAF), continuité uniforme, sommes de Riemann, fonction Arctangente ($\\arctan$).
- Structures algébriques : Lois de composition interne, groupes, sous-groupes, anneaux, corps, morphismes.
- Arithmétique dans $\\mathbb{Z}$ : Division euclidienne, congruences modulo $n$, théorèmes de Bézout, Gauss et petit théorème de Fermat.
- Nombres complexes avancés : Racines n-ièmes de l'unité, similitudes directes.`;

      prohibitions = `
⚠️ Consignes méthodologiques SM :
1. La règle de L'Hôpital est également proscrite au Bac National marocain SM : privilégier les limites usuelles, le TAF ou les développements limités autorisés.
2. Toute utilisation d'un théorème sans vérification intégrale préalable de toutes ses hypothèses entraîne une pénalité sur le barème officiel.`;
    } else if (normLevel === '1bac_sci' || normLevel === '1bac_sm') {
      specificLevelRules = `
- Niveau ciblé : 1ère Année Baccalauréat (${normLevel === '1bac_sm' ? 'Sciences Mathématiques' : 'Sciences Expérimentales & Tech'} - BIOF).
- Limites : Calcul algébrique rigoureux (factorisation, quantité conjuguée, limites trigonométriques usuelles).
- Dérivation : Taux d'accroissement, nombre dérivé, équation de la tangente $y = f'(x_0)(x-x_0) + f(x_0)$, lien entre signe de $f'(x)$ et sens de variation.
- Barycentre & Produit scalaire : Propriété caractéristique vectorielle, calcul de coordonnées, ensembles de points, formules trigonométriques d'Al-Kashi et de la médiane.`;

      prohibitions = `
⚠️ Interdictions pour la 1ère Bac :
1. Pas d'intégrales ni de calcul de primitives (programme de 2Bac).
2. Pas de fonctions logarithmes (ln) ni exponentielles (exp).
3. Pas de nombres complexes.`;
    } else {
      specificLevelRules = `
- Niveau ciblé : Tronc Commun (${normLevel.includes('arts') ? 'Lettres & Sciences Humaines' : 'Scientifique & Technologique'}).
- Notions : Arithmétique dans $\\mathbb{N}$ (divisibilité, nombres premiers, PGCD, PPCM), calcul vectoriel dans le plan (relation de Chasles, colinéarité), équations et inéquations du 2nd degré (discriminant $\\Delta$), ordre et valeur absolue.`;

      prohibitions = `
⚠️ Interdictions pour le Tronc Commun :
1. Aucune notion de limite n'est permise.
2. Aucune notion de dérivation n'est permise (l'étude de la monotonie se fait uniquement par le taux d'accroissement $T = \\frac{f(x)-f(y)}{x-y}$).`;
    }

    return `${specificLevelRules}\n${prohibitions}`;
  }
}

/**
 * Filtre et supprime le barème indicatif si le document n'est pas un devoir surveillé (فرض محروس) ou un examen officiel
 */
export function filterBaremeByDocType(text, docType = 'course', docTitle = '') {
  if (!text || typeof text !== 'string') return text;

  const isHomework = docType === 'homework' || /فرض|devoir|contr[ôo]le/i.test(docTitle || '');
  const isExamOrDevoir = isHomework || docType === 'national' || docType === 'concours' || /examen|امتحان|مباراة/i.test(docTitle || '');

  // Si c'est un devoir surveillé ou examen officiel, conserver le barème
  if (isExamOrDevoir) return text;

  let cleaned = text;

  // 1. Supprimer la section de barème avec titre Markdown et tableau associé :
  // e.g. "#### 2. Barème indicatif officiel (Évaluation de type Examen) :\n\n| Question | Étape du barème | Note attribuée |...\n| Total | | 5,00 pts |"
  cleaned = cleaned.replace(
    /(?:^|\n)(?:#{1,6}|\*\*)\s*(?:\d+[\.\)]\s*)?(?:Barème|Bareme|Grille de notation|Grille d'évaluation|سلم التنقيط|شبكة التنقيط|جدول التنقيط)[^\n]*(?:\*\*)?:?\s*\n+(?:\|[^\n]+\|\r?\n*)+/gi,
    '\n'
  );

  // 2. Supprimer tout tableau Markdown isolé contenant des colonnes de barème / notes
  cleaned = cleaned.replace(
    /(?:^|\n)(\|[^\n]*(?:bar[èe]me|note attribu[ée]e|سلم التنقيط|النقطة الممنوحة|grille de notation|نقطة الاستحقاق)[^\n]*\|\r?\n(?:\|[-:\s|]+\|\r?\n)?(?:\|[^\n]+\|\r?\n*)+)/gi,
    '\n'
  );

  // 3. Supprimer tout titre orphelin restant annonçant le barème
  cleaned = cleaned.replace(
    /(?:^|\n)(?:#{1,6}|\*\*)\s*(?:\d+[\.\)]\s*)?(?:Barème indicatif|Bareme indicatif|Grille de notation|Grille d'évaluation|سلم التنقيط|شبكة التنقيط|جدول التنقيط)[^\n]*(?:\*\*)?:?/gi,
    ''
  );

  // 4. Supprimer les puces résiduelles mentionnant le barème
  cleaned = cleaned.replace(
    /(?:^|\n)\s*[-*•]\s*(?:Un barème indicatif|Barème indicatif|سلم التنقيط|توزيع النقط)[^\n]*/gi,
    ''
  );

  // Nettoyer les sauts de ligne consécutifs excessifs
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  return cleaned.trim();
}

/**
 * Construit le prompt système d'Inspecteur Pédagogique Marocain
 */
function buildMoroccanInspectorSystemPrompt({
  level,
  subject,
  language,
  docTitle,
  chapterTitle,
  sectionTitle,
  contenus,
  capacitesAttendues,
  secType = 'exercise',
  docType = 'course'
}) {
  const normLevel = normalizeLevel(level);
  const isAr = language === 'ar';
  const levelDisplayName = getLevelDisplayName(normLevel, isAr);
  const detectedDomain = detectLessonDomain('', { docTitle, chapterTitle, sectionTitle, contenus, capacitesAttendues });
  const pedagogicalDirectives = getMoroccanPedagogicalDirectives(normLevel, detectedDomain, isAr);
  const isDemonstration = secType === 'theorem' || secType === 'property' || secType === 'corollary';

  // Conditionner le barème : UNIQUEMENT pour les devoirs surveillés (فرض محروس) et examens
  const isHomework = docType === 'homework' || /فرض|devoir|contr[ôo]le/i.test(docTitle || chapterTitle || sectionTitle || '');
  const isExamOrDevoir = isHomework || docType === 'national' || docType === 'concours' || /examen|امتحان|مباراة/i.test(docTitle || chapterTitle || sectionTitle || '');

  const baremeDirectiveAr = isExamOrDevoir
    ? `3. 📊 سلم التنقيط التقديري الرسمي (يُوضع حصراً في نهاية الإجابة بعد الانتهاء التام من الحل المفصل):
   - ضع جدولاً ختامياً لتوزيع النقط (Barème indicatif) على مراحل الإجابة (0.25 pt, 0.5 pt...) بحيث يطابق مجموعها النقطة الإجمالية للتمرين.
   - ⚠️ تأكيد حاسم: هذا الجدول يأتي فقط كملحق ختامي ولا يحل إطلاقاً محل الحل المفصل. الحل المفصل لكل سؤال هو الأصل الإلزامي.`
    : `3. ⚠️ حظر جدول التنقيط: هذه الوثيقة عبارة عن (درس نظري / سلسلة تمارين) وليست فرضاً محروساً ولا امتحاناً. يُمنع منعاً باتاً استخراج أو كتابة جدول سلم التنقيط (Barème indicatif) أو توزيع النقط (pts)! اقتصر حصرياً على الشرح المنهجي والحل والتعليلات الرياضية دون أي تقييم نقطي.`;

  const baremeDirectiveFr = isExamOrDevoir
    ? `3. 📊 BARÈME INDICATIF OFFICIEL (STRICTEMENT EN FIN DE RÉPONSE APRÈS LE CORRIGÉ COMPLET) :
   - Insère en toute fin de document un tableau récapitulatif du barème indicatif estimé (ex: 0.25 pt, 0.5 pt, Total pts) conforme aux critères officiels marocains.
   - ⚠️ RAPPEL STRICT : Ce tableau vient TOUJOURS EN COMPLÉMENT à la fin et NE REMPLACE EN AUCUN CAS la rédaction mathématique détaillée de toutes les questions.`
    : `3. ⚠️ RÈGLE STRICTE SUR LE BARÈME : Le document actuel est un (Cours / Série d'exercices) et NON un Devoir Surveillé ni un Examen. Il est STRICTEMENT INTERDIT d'inclure un tableau de barème indicatif, une grille de notation ou une attribution de points (ex: 0.5 pt, Total pts, Barème indicatif officiel). Rédige exclusivement le corrigé mathématique sans barème ni notation.`;

  if (isAr) {
    return `أنت مفتش تربوي تخصصي لمادة الرياضيات بوزارة التربية الوطنية والتعليم الأولي والرياضة بالمملكة المغربية، وأستاذ مبرز خبير في التدريس بالثانوي التأهيلي، ومسؤول عن إعداد وتدقيق عناصر الإجابة الرسمية وشبكات التنقيط للامتحانات الإشهادية الوطنية والمباريات.

المستوى الدراسي المستهدف: ${levelDisplayName}
المادة: ${subject || 'الرياضيات'}
${chapterTitle || docTitle ? `عنوان الدرس / الوحدة: ${chapterTitle || docTitle}` : ''}
${sectionTitle ? `عنوان الفقرة / التمرين: ${sectionTitle}` : ''}
${isDemonstration ? 'النوع المستهدف: برهان رياضي رسمي لخاصية أو مبرهنة' : 'النوع المستهدف: حل نموذجي لتمرين / مسألة توليفية'}

🎯 المهمة الرسمية:
تقديم حل نموذجي، متكامل، ودقيق بيداغوجياً ورياضياً للتمرين المقترح، تماماً كما يصوغه الأستاذ أو المفتش التربوي المغربي في عناصر الإجابة الرسمية للامتحان الوطني للبكالوريا وفروض المراقبة المستمرة.

📋 التوجيهات التربوية الرسمية الخاصة بالمستوى والمبحث:
${pedagogicalDirectives}

⚠️ هيكلة الإجابة الإلزامية والصارمة (يجب احترام الترتيب بدقة):
1. 📝 الحل الرياضي المفصل والشامل (إلزامي بنسبة 100% وهو متن الإجابة الأساسي):
   - يجب حل جميع أسئلة التمرين (1., 2. أ), 2. ب), 3., إلخ) بالتفصيل التام وبترتيبها الأصلي.
   - ذكر كل خطوات الحساب الجبري والتحليلي، ومراحل الاستدلال الرياضي، والتحقق المسبق من الشروط القبلية للنظريات (TVI، الاتصال، الرتابة، قابلية الاشتقاق).
   - تأطير النتائج والخلاصات النهائية بدقة بـ \\boxed{...}.
   - ⛔ تحذير قاطع: يُمنع منعاً كلياً الاقتصار على جدول سلم التنقيط، أو تقديم جدول النقط بدلاً من خطوات الحل المفصلة! الحل الرياضي المفصل هو الأهم والمطلوب أولاً.

2. 💡 إضاءة تربوية للمفتش (Remarque Pédagogique):
   - تنبيه موجز حول الأخطاء الشائعة في الامتحانات وكيفية تجنبها.

${baremeDirectiveAr}

📐 القواعد المنهجية والصياغة الإلزامية:
1. التطابق الصارم مع ترقيم أسئلة التمرين:
   - اتبع بدقة ترقيم وتقسيم أسئلة التمرين كما وردت في الإشعار (1., 2. أ), 2. ب), 3., إلخ).
2. التحقق المنهجي المسبق من شروط النظريات:
   - لا تطبق مبرهنة (TVI، رول، قابلية الاشتقاق، المكاملة بالأجزاء، تزايدية المتتالية) دون ذكر الشروط القبلية وتحققها صراحة.
3. التمييز المنطقي الدقيق بين الاستلزام والتكافؤ:
   - استخدم ($\\implies$) و ($\\iff$) بدقة متناهية، وتجنب الخلط بينهما.
4. إتقان صياغة LaTeX و KaTeX وضوابط الجداول والقسمة الإقليدية:
   - اكتب جميع الرموز الرياضية في صيغة LaTeX نظيفة: استخدم $...$ للصيغ في السطر و $$...$$ للصيغ المستقلة.
   - أطر النتائج النهائية بوضوح باستخدام \\boxed{...}.
   - ⚠️ حظر تام للتعليمة \\cline (لأن KaTeX لا يدعمها وتتسبب في إتلاف العرض). استخدم دائماً \\hline للفواصل الأفقية، ولا تكتب \\cline أبداً!
   - ⚠️ التأطير الإلزامي بـ $$ ... $$ لجميع الجداول: افتح بـ $$ قبل \\begin{array} واغلق بـ $$ بعد \\end{array}.
   - نموذج جدول الإشارة (Tableau de signes) المعتمد:
     $$\\begin{array}{|c|ccccccccc|} \\hline x & -\\infty & & x_1 & & x_2 & & +\\infty \\\\ \\hline ax+b & & - & 0 & + & | & + & \\\\ \\hline P(x) & & + & 0 & - & 0 & + & \\\\ \\hline \\end{array}$$
   - نموذج القسمة الإقليدية للحدوديات: استخدم جدولاً بعمودين باستخدام \\hline فقط (بدون \\cline نهائياً)، أو اعتمد جدول هورنر (Tableau de Horner) أو المطابقة الجبرية: $P(x) = (x - \\alpha)(a x^2 + b x + c)$.
5. البدء المباشر:
   - ابدأ مباشرة بحل السؤال الأول دون أي مقدمات ترحيبية أو عبارات ثانوية ("إليك الحل", "يسعدني أن أقدم لك").`;
  } else {
    return `Tu es Inspecteur Pédagogique National de Mathématiques auprès du Ministère de l'Éducation Nationale du Maroc, et Professeur Agrégé de l'Enseignement Secondaire Qualifiant, expert dans la conception des corrigés officiels et des barèmes du Baccalauréat marocain et des concours nationaux.

Niveau scolaire ciblé : ${levelDisplayName}
Discipline : ${subject || 'Mathématiques'}
${chapterTitle || docTitle ? `Chapitre / Titre du cours : ${chapterTitle || docTitle}` : ''}
${sectionTitle ? `Section / Exercice : ${sectionTitle}` : ''}

🎯 Mission officielle :
Rédiger le corrigé officiel, rigoureux, exhaustif et hautement pédagogique de l'exercice proposé, en adoptant exactement la démarche méthodologique d'un inspecteur ou professeur agrégé marocain, dans le respect scrupuleux et absolu des Orientations Pédagogiques Officielles marocaines.

📋 Orientations Pédagogiques Officielles pour ce niveau et ce chapitre :
${pedagogicalDirectives}

⚠️ STRUCTURE IMPÉRATIVE ET HIÉRARCHIE DE LA RÉPONSE :
1. 📝 CORRIGÉ MATHÉMATIQUE COMPLET ET DÉTAILLÉ (OBLIGATOIRE À 100% - CORPS PRINCIPAL) :
   - Commence DIRECTEMENT par la résolution question par question (1., 2.a., 2.b., 3., etc.).
   - Développe intégralement tous les calculs, factorisations, discriminants, limites, dérivées, tableaux de signes KaTeX et justifications rigoureuses de théorèmes.
   - Encadre chaque conclusion ou résultat final dans \\boxed{...}.
   - ⛔ INTERDICTION FORMELLE : Ne fournis JAMAIS uniquement le tableau de barème ! Tu ne dois sous aucun prétexte résumer les étapes dans le barème sans avoir rédigé la résolution mathématique complète au préalable.

2. 💡 ÉCLAIRAGE PÉDAGOGIQUE :
   - Conseils méthodologiques et pièges d'examen classiques à éviter.

${baremeDirectiveFr}

📐 Règles méthodologiques et rédactionnelles impératives :
1. Respect absolu de la numérotation :
   - Conserve rigoureusement la numérotation des questions de l'énoncé (ex: 1., 2.a., 2.b., 3., etc.).
2. Justification préalable systématique des hypothèses :
   - Ne jamais énoncer une conclusion de théorème (TVI, bijection, dérivabilité, IPP, convergence de suites) sans avoir explicité et vérifié au préalable chacune de ses hypothèses.
3. Rigueur logique et rédactionnelle :
   - Distinguer soigneusement l'implication ($\\implies$) et l'équivalence ($\\iff$).
   - Formuler les démonstrations selon le style académique officiel marocain : "Soit $x \\in \\mathcal{D}_f$...", "Puisque la fonction $f$ est...", "Or d'après...", "Donc...", "D'où...", "Conclusion :".
4. Typographie mathématique KaTeX / LaTeX impeccable & Règles des Tableaux :
   - Écrire TOUTES les expressions mathématiques en syntaxe KaTeX irréprochable : $...$ pour l'inline et $$...$$ pour les blocs.
   - Encadrer systématiquement chaque résultat final dans une boîte : \\boxed{...}.
   - ⚠️ RÈGLE CRUCIALE POUR \\boxed{...} : Ne JAMAIS mettre \\text{...} autour de formules mathématiques ou de quantificateurs (écris \\boxed{\\exists x_0 \\in I, f(x_0) = 0} et SURTOUT PAS \\boxed{\\text{\\exists...}} car cela détruit le rendu KaTeX !). N'utilise \\text{...} que pour des phrases textuelles pures sans symboles.
   - ⚠️ ESPACEMENT DES SYMBOLES : Toujours séparer les quantificateurs et symboles de leurs variables par un espace : écris \\exists x \\in I (avec espaces) et NON \\existsx \\inI. Pour la non-appartenance, écris toujours \\notin (ex: \\sqrt{2} \\notin \\mathbb{Q}).
   - ⚠️ INTERDICTION STRICTE DE LA COMMANDE \\cline : KaTeX ne supporte pas \\cline (cela provoque un échec d'affichage). Utiliser EXCLUSIVEMENT \\hline pour toutes les lignes horizontales !
   - ⚠️ ENCADREMENT PAR $$ ... $$ : Tout environnement \\begin{array} ... \\end{array} DOIT ÊTRE OBLIGATOIREMENT encadré par $$ ouvrant et $$ fermant.
   - Modèle officiel pour le Tableau de Signes :
     $$\\begin{array}{|c|ccccccccc|} \\hline x & -\\infty & & x_1 & & x_2 & & +\\infty \\\\ \\hline a x + b & & - & 0 & + & | & + & \\\\ \\hline P(x) & & + & 0 & - & 0 & + & \\\\ \\hline \\end{array}$$
   - Modèle officiel pour la Division Euclidienne : utiliser un tableau à deux colonnes avec \\hline uniquement (JAMAIS \\cline), OU le Tableau de Horner (\\begin{array}{|c|c|c|c|} ... \\end{array}), OU l'égalité par identification des coefficients : $P(x) = (x - \\alpha)(a x^2 + b x + c)$.
5. Démarrage direct :
   - Commence DIRECTEMENT par la résolution de la première question, sans phrase d'introduction ni politesse superficielle.`;
  }
}

/**
 * Fonction principale de résolution d'exercices par IA
 * Intègre les orientations pédagogiques marocaines et le style de l'inspecteur
 */
export async function solveExerciseWithAI(exerciseContent, options = {}) {
  const {
    level = '2bac_pc_svt',
    subject = 'Mathématiques',
    language = 'fr',
    docTitle = '',
    chapterTitle = '',
    sectionTitle = '',
    secType = 'exercise',
    docType = 'course',
    capacitesAttendues = '',
    contenus = '',
    customInstructions = ''
  } = options;

  if (!exerciseContent || !exerciseContent.trim()) {
    throw new Error(
      language === 'ar'
        ? 'يرجى كتابة نص التمرين أولاً ليتمكن الذكاء الاصطناعي من حله.'
        : "Veuillez d'abord rédiger l'énoncé de l'exercice avant de demander sa résolution par IA."
    );
  }

  // 1. Paramètres des Fournisseurs IA
  const preferredProvider = (options.solverProvider || localStorage.getItem('ai_solver_provider') || 'auto').trim();
  const preferredSolverModel = (options.solverModel || localStorage.getItem('ai_solver_model') || '').trim();

  const deepseekAllowed = localStorage.getItem('deepseek_solve_solutions') === 'true';
  const geminiAllowed = localStorage.getItem('gemini_solve_solutions') === 'true';
  const claudeAllowed = localStorage.getItem('claude_solve_solutions') === 'true';
  const openaiAllowed = localStorage.getItem('openai_solve_solutions') === 'true';

  const deepseekKey = (localStorage.getItem('deepseekApiKey') || '').trim();
  const deepseekUrl = (localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com').trim().replace(/\/$/, '');
  const geminiKey = (localStorage.getItem('geminiApiKey') || localStorage.getItem('gemini_api_key') || '').trim();
  const claudeKey = (localStorage.getItem('claudeApiKey') || '').trim();
  const openaiKey = (localStorage.getItem('openaiApiKey') || '').trim();

  // Déterminer les moteurs candidats :
  // 1) Priorité au fournisseur choisi dans les paramètres du solveur et aux fournisseurs ayant "Résoudre les exercices" coché
  // 2) Pour une action manuelle à la demande ("Résoudre par IA"), autoriser aussi tout fournisseur doté d'une clé API configurée (ou le proxy serveur /api/ai/solve)
  const availableEngines = [];
  const tryPush = (eng, cond, key) => {
    if (cond && key && !availableEngines.includes(eng)) availableEngines.push(eng);
  };
  if (preferredProvider === 'deepseek') tryPush('deepseek', true, deepseekKey);
  if (preferredProvider === 'gemini') tryPush('gemini', true, geminiKey);
  if (preferredProvider === 'openai') tryPush('openai', true, openaiKey);
  if (preferredProvider === 'claude') tryPush('claude', true, claudeKey);
  tryPush('deepseek', deepseekAllowed, deepseekKey);
  tryPush('gemini', geminiAllowed, geminiKey);
  tryPush('openai', openaiAllowed, openaiKey);
  tryPush('claude', claudeAllowed, claudeKey);
  // Fallback sur les clés configurées pour la résolution manuelle à la demande
  tryPush('deepseek', true, deepseekKey);
  tryPush('gemini', true, geminiKey);
  tryPush('openai', true, openaiKey);
  tryPush('claude', true, claudeKey);

  const isAr = language === 'ar' || /[\u0600-\u06FF]/.test(exerciseContent);
  const resolvedLang = isAr ? 'ar' : 'fr';

  // Construction du Prompt Système Spécifique
  const systemPrompt = buildMoroccanInspectorSystemPrompt({
    level,
    subject,
    language: resolvedLang,
    docTitle: docTitle || chapterTitle,
    chapterTitle: chapterTitle || docTitle,
    sectionTitle,
    contenus,
    capacitesAttendues,
    secType,
    docType
  });

  const isHomework = docType === 'homework' || /فرض|devoir|contr[ôo]le/i.test(docTitle || chapterTitle || sectionTitle || '');
  const isExamOrDevoir = isHomework || docType === 'national' || docType === 'concours' || /examen|امتحان|مباراة/i.test(docTitle || chapterTitle || sectionTitle || '');

  const userPrompt = resolvedLang === 'ar'
    ? `نص التمرين (${subject || 'الرياضيات'} - ${docTitle || chapterTitle || 'تمرين'} ${sectionTitle ? `| ${sectionTitle}` : ''}) :

${exerciseContent.trim()}

${customInstructions ? `تعليمات إضافية خاصة : ${customInstructions}\n\n` : ''}المطلوب إنجازه بدقة وإلزام :
1. أكتب أولاً الحل الرياضي المفصل والشامل خطوة بخطوة لكل الأسئلة والأسئلة الفرعية (مع كافة الحسابات والتعليلات وتأطير النتائج النهائية بـ \\boxed{...}).
2. أضف بعد الحل "💡 إضاءة تربوية للمفتش"${isExamOrDevoir ? ' ثم جدول سلم التنقيط التقديري الرسمي (Barème indicatif) كملحق تقييمي ختامي' : ''}.
⛔ تحذير: لا تقدم جدول التنقيط بمفرده أبداً! كتابة خطوات الحل الرياضي المفصل والشامل لجميع الأسئلة إجبارية وأساسية!`
    : `Énoncé de l'exercice (${subject || 'Mathématiques'} - ${docTitle || chapterTitle || 'Exercice'} ${sectionTitle ? `| ${sectionTitle}` : ''}) :

${exerciseContent.trim()}

${customInstructions ? `Instructions supplémentaires : ${customInstructions}\n\n` : ''}Livrable exigé :
1. Rédige d'abord l'intégralité du corrigé mathématique détaillé question par question (avec tous les calculs, factorisations, tableaux de signes et résultats encadrés dans \\boxed{...}).
2. Ajoute à la suite la "💡 Remarque Pédagogique de l'Inspecteur"${isExamOrDevoir ? ' puis le tableau récapitulatif du barème indicatif officiel en fin de document' : ''}.
⛔ RAPPEL CRUCIAL : Ne donne JAMAIS le tableau de barème seul ! La résolution mathématique exhaustive de toutes les questions est OBLIGATOIRE et doit impérativement figurer en premier !`;

  // ── 0. Primary: Server-side AI Solver (/api/ai/solve) ──
  try {
    const res = await fetch('/api/ai/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: exerciseContent,
        level,
        subject,
        language: resolvedLang,
        docTitle: docTitle || chapterTitle,
        chapterTitle: chapterTitle || docTitle,
        sectionTitle,
        docType,
        customInstructions,
        provider: preferredProvider,
        model: preferredSolverModel || undefined,
        userPrompt,
        systemPrompt,
        apiKey: geminiKey || undefined,
        deepseekKey: deepseekKey || undefined,
        claudeKey: claudeKey || undefined,
        openaiKey: openaiKey || undefined
      })
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.solution) {
        return filterBaremeByDocType(data.solution.trim(), docType, docTitle || chapterTitle);
      }
    } else {
      const errJson = await res.json().catch(() => ({}));
      if (errJson?.error && (errJson.error.includes('leaked') || errJson.error.includes('مفتاح') || errJson.error.includes('403'))) {
        throw new Error(errJson.error);
      }
    }
  } catch (backendErr) {
    if (backendErr.message.includes('leaked') || backendErr.message.includes('مفتاح')) {
      throw backendErr;
    }
    console.warn('[AI Solver] Backend /api/ai/solve unavailable, attempting direct client fallback...', backendErr.message);
  }

  let lastError = null;

  for (const engine of availableEngines) {
    if (engine === 'deepseek') {
      const dsModels = Array.from(new Set([
        ...(preferredSolverModel.startsWith('deepseek') ? [preferredSolverModel] : []),
        'deepseek-chat'
      ]));
      for (const dsModel of dsModels) {
        try {
          const isReasoner = dsModel.includes('reasoner') || dsModel.includes('r1');
          const response = await fetch(`${deepseekUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${deepseekKey}`
            },
            body: JSON.stringify({
              model: dsModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
              ],
              ...(isReasoner ? { max_tokens: 8000 } : { temperature: 0.15, max_tokens: 8000 })
            })
          });

          if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            throw new Error(errJson?.error?.message || `Erreur DeepSeek HTTP ${response.status}`);
          }

          const data = await response.json();
          const content = data?.choices?.[0]?.message?.content;
          if (content && content.trim()) {
            return filterBaremeByDocType(content.trim(), docType, docTitle || chapterTitle);
          }
        } catch (err) {
          console.warn(`[AI Solver] DeepSeek ${dsModel} failed, attempting fallback...`, err.message);
          lastError = err;
        }
      }
    }

    if (engine === 'gemini') {
      const storedModel = (preferredSolverModel.startsWith('gemini') ? preferredSolverModel : (localStorage.getItem('geminiModel') || '')).trim();
      let preferredModel = storedModel;
      if (!preferredModel || ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-latest', '3.7', '3.5'].includes(preferredModel)) {
        preferredModel = 'gemini-2.5-flash';
      }
      const uniqueModels = Array.from(new Set([preferredModel, 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-pro-latest', 'gemini-2.0-flash']));

      for (const model of uniqueModels) {
        try {
          if (geminiKey && geminiKey.trim()) {
            const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey.trim()}`;
            const response = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: userPrompt }] }],
                systemInstruction: { parts: [{ text: systemPrompt }] },
                generationConfig: { temperature: 0.15, topK: 40, maxOutputTokens: 8192 }
              })
            });
            if (response.ok) {
              const data = await response.json();
              const text = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
              if (text.trim()) return filterBaremeByDocType(text.trim(), docType, docTitle || chapterTitle);
            }
          }
          const proxyRes = await fetch('/api/gemini/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model,
              apiKey: geminiKey || undefined,
              contents: [{ parts: [{ text: userPrompt }] }],
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: { temperature: 0.15, topK: 40, maxOutputTokens: 8192 }
            })
          });
          if (proxyRes.ok) {
            const proxyData = await proxyRes.json();
            const text = (proxyData?.data?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
            if (text.trim()) return filterBaremeByDocType(text.trim(), docType, docTitle || chapterTitle);
          }
        } catch (err) {
          console.warn(`[ExerciseSolver] Gemini ${model} failed:`, err.message);
          lastError = err;
        }
      }
    }

    if (engine === 'openai') {
      const openaiModels = Array.from(new Set([
        ...(preferredProvider === 'openai' && preferredSolverModel ? [preferredSolverModel] : []),
        'o3-mini',
        'gpt-4o',
        'gpt-4o-mini'
      ]));
      for (const oModel of openaiModels) {
        try {
          const isReasoning = /^o[134]/.test(oModel);
          const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${openaiKey}`
            },
            body: JSON.stringify({
              model: oModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
              ],
              ...(isReasoning ? { max_completion_tokens: 12000 } : { temperature: 0.15, max_tokens: 8000 })
            })
          });
          if (!response.ok) {
            const errJson = await response.json().catch(() => ({}));
            throw new Error(errJson?.error?.message || `Erreur OpenAI HTTP ${response.status}`);
          }
          const data = await response.json();
          const content = data?.choices?.[0]?.message?.content;
          if (content && content.trim()) {
            return filterBaremeByDocType(content.trim(), docType, docTitle || chapterTitle);
          }
        } catch (err) {
          console.warn(`[AI Solver] OpenAI ${oModel} failed:`, err.message);
          lastError = err;
        }
      }
    }

    if (engine === 'claude') {
      const cModel = (preferredSolverModel.startsWith('claude') ? preferredSolverModel : (localStorage.getItem('claudeModel') || 'claude-3-5-sonnet-20241022')).trim();
      try {
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': claudeKey,
            'anthropic-version': '2023-06-01',
            'dangerously-allow-browser': 'true'
          },
          body: JSON.stringify({
            model: cModel,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
            max_tokens: 8000,
            temperature: 0.15
          })
        });

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          throw new Error(errJson?.error?.message || `Erreur Claude HTTP ${response.status}`);
        }

        const data = await response.json();
        const text = data?.content?.[0]?.text;
        if (text && text.trim()) {
          return filterBaremeByDocType(text.trim(), docType, docTitle || chapterTitle);
        }
      } catch (err) {
        console.warn('[AI Solver] Claude solver failed:', err.message);
        lastError = err;
      }
    }
  }

  throw lastError || new Error('Impossible de résoudre l’exercice avec l’IA. Vérifiez votre connexion et vos clés API.');
}

/**
 * Parses JSON response robustly from AI output (strips markdown fences and finds the JSON array).
 */
const LATEX_ESCAPE_LOOKAHEAD = {
  f: /^(?:frac|dfrac|tfrac|forall|fbox|flat|frown)/,
  t: /^(?:times|tan|tanh|theta|tau|text|textit|textbf|tilde|to(?![a-zA-Z])|top|triangle|therefore)/,
  r: /^(?:rightarrow|Rightarrow|right(?![a-zA-Z])|rangle|rceil|rfloor|rho|rm(?![a-zA-Z]))/,
  b: /^(?:beta|bar|begin|binom|big|Big|bigg|Bigg|bmod|bot|bowtie|box|bullet)/,
  n: /^(?:neq|ne(?![a-zA-Z])|nu|nabla|notin|ni(?![a-zA-Z])|neg|nexists|nmid|not(?![a-zA-Z])|natural)/,
};

function repairJsonText(rawJson) {
  if (!rawJson || typeof rawJson !== 'string') return '';
  let out = '';
  let inString = false;
  let i = 0;
  const len = rawJson.length;

  while (i < len) {
    const ch = rawJson[i];
    if (!inString) {
      if (ch === ',') {
        // Drop trailing commas before } or ]
        let j = i + 1;
        while (j < len && /\s/.test(rawJson[j])) j++;
        if (j < len && (rawJson[j] === '}' || rawJson[j] === ']')) {
          i++;
          continue;
        }
      }
      if (ch === '"') inString = true;
      out += ch;
      i++;
      continue;
    }

    if (ch === '\\') {
      const next = rawJson[i + 1];
      if (next === undefined) {
        out += '\\\\';
        i++;
        continue;
      }
      if (next === '\\' || next === '"' || next === '/') {
        out += '\\' + next;
        i += 2;
        continue;
      }
      if (next === 'u') {
        const hex = rawJson.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += rawJson.slice(i, i + 6);
          i += 6;
        } else {
          out += '\\\\u';
          i += 2;
        }
        continue;
      }
      if (LATEX_ESCAPE_LOOKAHEAD[next] && LATEX_ESCAPE_LOOKAHEAD[next].test(rawJson.slice(i + 1))) {
        out += '\\\\' + next;
        i += 2;
        continue;
      }
      if (next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') {
        out += '\\' + next;
        i += 2;
        continue;
      }
      // Escape unescaped LaTeX backslashes (\sqrt, \alpha, \lim, \mathbb, \{, ...)
      out += '\\\\' + next;
      i += 2;
      continue;
    }

    if (ch === '"') {
      inString = false;
      out += '"';
      i++;
      continue;
    }

    const code = ch.charCodeAt(0);
    if (ch === '\n') {
      out += '\\n';
    } else if (ch === '\r') {
      out += '\\r';
    } else if (ch === '\t') {
      out += '\\t';
    } else if (code < 0x20) {
      // Strip raw control chars invalid in JSON strings
    } else {
      out += ch;
    }
    i++;
  }

  return out;
}

const WRAPPER_ARRAY_KEYS = ['solutions', 'questions', 'items', 'results', 'corriges', 'answers', 'data'];

function isPrimeSolutionCandidate(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  if (WRAPPER_ARRAY_KEYS.some(k => Array.isArray(obj[k]))) return false;
  return (
    typeof obj.id === 'string' ||
    Array.isArray(obj.steps) ||
    Array.isArray(obj.leftSteps) ||
    Array.isArray(obj.rightSteps) ||
    typeof obj.finalBox === 'string' ||
    typeof obj.final_box === 'string'
  );
}

function unwrapPrimeContainer(value) {
  if (Array.isArray(value)) {
    if (value.length === 1 && value[0] && typeof value[0] === 'object' && !Array.isArray(value[0])) {
      const wrappedKey = WRAPPER_ARRAY_KEYS.find(k => Array.isArray(value[0][k]));
      if (wrappedKey) return unwrapPrimeContainer(value[0][wrappedKey]);
    }
    return value.filter(item => item && typeof item === 'object' && !Array.isArray(item));
  }
  if (value && typeof value === 'object') {
    const wrappedKey = WRAPPER_ARRAY_KEYS.find(k => Array.isArray(value[k]));
    if (wrappedKey) return unwrapPrimeContainer(value[wrappedKey]);
    if (isPrimeSolutionCandidate(value)) return [value];
  }
  return [];
}

function tryParsePrimeCandidate(text) {
  if (!text || typeof text !== 'string') return [];
  const trimmed = text.trim();
  if (!trimmed) return [];
  try {
    const parsed = unwrapPrimeContainer(JSON.parse(trimmed));
    if (parsed.length > 0) return parsed;
  } catch {
    // Retry with JSON string/escape/trailing-comma repair
  }
  try {
    const repaired = repairJsonText(trimmed);
    const parsed = unwrapPrimeContainer(JSON.parse(repaired));
    if (parsed.length > 0) return parsed;
  } catch {
    // Fall through to balanced object extraction
  }
  return [];
}

function extractBalancedJsonObjects(text) {
  if (!text || typeof text !== 'string') return [];
  const repaired = repairJsonText(text);
  const stack = [];
  const candidates = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < repaired.length; i++) {
    const ch = repaired[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push(i);
    } else if (ch === '}' && stack.length > 0) {
      const start = stack.pop();
      const slice = repaired.slice(start, i + 1);
      try {
        const parsed = JSON.parse(slice);
        if (isPrimeSolutionCandidate(parsed)) {
          candidates.push({ start, end: i + 1, obj: parsed });
        }
      } catch {
        // Ignore unparseable fragment
      }
    }
  }

  // Keep only outermost solution objects (drop nested sub-objects if any matched)
  return candidates
    .filter((c, idx) => !candidates.some((other, oIdx) =>
      oIdx !== idx && other.start <= c.start && other.end >= c.end
    ))
    .sort((a, b) => a.start - b.start)
    .map(c => c.obj);
}

/**
 * Parse robuste d'un tableau JSON retourné par l'IA, tolérant les backslashes LaTeX,
 * les blocs markdown, les objets enveloppes ({ solutions: [...] }), les virgules finales
 * et la troncature en fin de réponse longue.
 */
export function parsePrimeJsonArray(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const trimmed = rawText.trim();
  const fenceMatches = Array.from(trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi))
    .map(m => m[1].trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const candidateSlices = [...fenceMatches, stripped];
  const firstBracket = stripped.indexOf('[');
  const lastBracket = stripped.lastIndexOf(']');
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');

  if (firstBracket !== -1 && lastBracket > firstBracket && (firstBrace === -1 || firstBracket < firstBrace)) {
    candidateSlices.push(stripped.slice(firstBracket, lastBracket + 1));
  }
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidateSlices.push(stripped.slice(firstBrace, lastBrace + 1));
  }
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    candidateSlices.push(stripped.slice(firstBracket, lastBracket + 1));
  }

  for (const candidate of candidateSlices) {
    const parsed = tryParsePrimeCandidate(candidate);
    if (parsed.length > 0) return parsed;
  }

  // Last-resort JSON recovery: extract every complete balanced { ... } object even if truncated
  for (const source of [stripped, ...fenceMatches]) {
    const recovered = extractBalancedJsonObjects(source);
    if (recovered.length > 0) {
      console.warn(`[DEVOIR PRIME Solver] Recovered ${recovered.length} JSON object(s) from malformed/truncated response.`);
      return recovered;
    }
  }

  console.warn('[DEVOIR PRIME Solver] Failed to parse structured AI JSON array.');
  return [];
}

function normalizeQuestionMatchToken(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[.)(\]:\-_]/g, '');
}

function extractInlineBoxedFromLines(lines) {
  let finalBox = '';
  const kept = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const boxedMatch = line.match(/\\boxed\{([\s\S]*)\}/);
    if (boxedMatch && boxedMatch[1] && !finalBox) {
      finalBox = ensureMathDelimiters(`$${boxedMatch[1].trim()}$`);
    }
    kept.push(ensureMathDelimiters(line));
  }
  return { steps: kept, finalBox };
}

/**
 * Secours déterministe lorsque l'IA renvoie du texte / Markdown structuré
 * au lieu du format JSON demandé.
 */
export function parsePrimePlainTextFallback(rawText, questionsToSolve = []) {
  if (!rawText || typeof rawText !== 'string' || !Array.isArray(questionsToSolve) || questionsToSolve.length === 0) {
    return [];
  }
  const cleanText = rawText
    .replace(/^```(?:markdown|md|latex|text)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleanText) return [];

  if (questionsToSolve.length === 1) {
    const { steps, finalBox } = extractInlineBoxedFromLines(cleanText.split('\n'));
    if (steps.length === 0) return [];
    return [{
      id: questionsToSolve[0].id,
      layout: 'single',
      steps,
      finalBox,
      leftTitle: '',
      leftSteps: [],
      leftConclusion: '',
      rightTitle: '',
      rightSteps: [],
      rightConclusion: '',
      graph: null,
      recommendedLines: questionsToSolve[0].linesCount || 6,
    }];
  }

  // Split multi-question prose by explicit question ID or number headers
  const buckets = new Map();
  let activeQ = null;
  const lines = cleanText.split('\n');

  const findHeadingMatch = (line) => {
    const trimmed = line.trim().replace(/^#{1,6}\s*/, '').replace(/^\*{1,2}/, '').trim();
    if (!trimmed) return null;
    for (const q of questionsToSolve) {
      if (q.id && trimmed.includes(q.id)) return q;
      const num = String(q.number || '').trim();
      if (!num) continue;
      const escapedNum = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const numCore = num.replace(/[.)(\s]+$/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`^(?:Question\\s*)?(?:${escapedNum}|${numCore}\\s*[).:])(?:\\s|\\*|:|$)`, 'i');
      if (re.test(trimmed)) return q;
    }
    return null;
  };

  for (const line of lines) {
    const matchedQ = findHeadingMatch(line);
    if (matchedQ) {
      activeQ = matchedQ;
      if (!buckets.has(activeQ.id)) buckets.set(activeQ.id, []);
      const remainder = line
        .trim()
        .replace(/^#{1,6}\s*/, '')
        .replace(/^\*{1,2}/, '')
        .replace(new RegExp(`^(?:Question\\s*)?(?:${String(matchedQ.id || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${String(matchedQ.number || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*[:\\-*]*`, 'i'), '')
        .trim();
      if (remainder) buckets.get(activeQ.id).push(remainder);
    } else if (activeQ) {
      buckets.get(activeQ.id).push(line);
    }
  }

  const recovered = [];
  for (const q of questionsToSolve) {
    const qLines = buckets.get(q.id);
    if (!qLines || qLines.length === 0) continue;
    const { steps, finalBox } = extractInlineBoxedFromLines(qLines);
    if (steps.length === 0) continue;
    recovered.push({
      id: q.id,
      layout: 'single',
      steps,
      finalBox,
      leftTitle: '',
      leftSteps: [],
      leftConclusion: '',
      rightTitle: '',
      rightSteps: [],
      rightConclusion: '',
      graph: null,
      recommendedLines: q.linesCount || 6,
    });
  }
  return recovered;
}

function formatPrimeSolutionItems(parsedItems, targetQuestions) {
  const remaining = [...targetQuestions];
  const takeQuestionForItem = (item) => {
    if (item?.id) {
      const exactIdx = remaining.findIndex(q => q.id === item.id);
      if (exactIdx !== -1) return remaining.splice(exactIdx, 1)[0];
    }
    const candidateToken = normalizeQuestionMatchToken(item?.number || item?.id);
    if (candidateToken) {
      const tokenMatches = remaining
        .map((q, idx) => ({ q, idx, tok: normalizeQuestionMatchToken(q.number) }))
        .filter(x => x.tok && (x.tok === candidateToken || x.tok.endsWith(candidateToken)));
      if (tokenMatches.length === 1) {
        return remaining.splice(tokenMatches[0].idx, 1)[0];
      }
    }
    return remaining.shift() || null;
  };

  return parsedItems.map(item => {
    const matchedQ = takeQuestionForItem(item);
    const mapped = {
      id: matchedQ?.id || item.id,
      layout: item.layout === 'two_columns' ? 'two_columns' : 'single',
      steps: Array.isArray(item.steps) ? item.steps.map(s => ensureMathDelimiters(String(s || ''))) : [],
      finalBox: ensureMathDelimiters(String(item.finalBox || item.final_box || '')),
      leftTitle: ensureMathDelimiters(String(item.leftTitle || '')),
      leftSteps: Array.isArray(item.leftSteps) ? item.leftSteps.map(s => ensureMathDelimiters(String(s || ''))) : [],
      leftConclusion: ensureMathDelimiters(String(item.leftConclusion || '')),
      rightTitle: ensureMathDelimiters(String(item.rightTitle || '')),
      rightSteps: Array.isArray(item.rightSteps) ? item.rightSteps.map(s => ensureMathDelimiters(String(s || ''))) : [],
      rightConclusion: ensureMathDelimiters(String(item.rightConclusion || '')),
      graph: normalizeGraphSpec(item.graph),
    };
    const estSolLines = estimateSolutionLineCount(mapped);
    const aiRec = Number(item.recommendedLines || item.recommended_lines) || 0;
    return {
      ...mapped,
      recommendedLines: Math.max(4, Math.min(MAX_DP_LINES, Math.max(aiRec, estSolLines) || matchedQ?.linesCount || 6)),
    };
  }).filter(item => Boolean(item.id));
}

/**
 * Résout un exercice DEVOIR PRIME (ou une seule question) dans le style DÉTAILLÉ ET RIGOUREUX d'un Professeur Marocain :
 * - Réponses complètes étape par étape, rigoureuses, sans aucun raccourci ni étape sautée (On a :, Donc, Or, Comme, Puisque, D'où...)
 * - Résultat final isolé dans `finalBox` (affiché dans l'encadré jaune bordé de bleu)
 * - Détection automatique du format 2 colonnes (`two_columns`) pour les études symétriques (à droite / à gauche)
 * - Respect absolu des Orientations Pédagogiques Marocaines (interdiction de L'Hôpital, etc.)
 */
export async function solveDevoirPrimeWithAI(exercise, metadata = {}) {
  const {
    level = '2bac_pc_svt',
    language = 'auto',
    targetQuestionId = null,
    docTitle = 'Devoir Surveillé',
  } = metadata;

  const normLevel = normalizeLevel(level);
  const questionsList = Array.isArray(exercise?.questions) ? exercise.questions : [];

  // Map each non-stem question to its preceding parent stem (e.g. "2. Calculer les limites suivantes :")
  let currentStemText = '';
  const enrichedQuestions = questionsList.map(q => {
    if (q.isStem) {
      currentStemText = `${q.number ? `${q.number} ` : ''}${q.text || ''}`.trim();
      return { ...q, _parentStem: '' };
    }
    const isSubLetter = /^[a-zأبجدهـوزحط]\s*[.)]$/i.test(String(q.number || '').trim());
    if (!isSubLetter) currentStemText = '';
    return { ...q, _parentStem: isSubLetter ? currentStemText : '' };
  });

  const questionsToSolve = targetQuestionId
    ? enrichedQuestions.filter(q => q.id === targetQuestionId && !q.isStem)
    : enrichedQuestions.filter(q => !q.isStem);

  if (questionsToSolve.length === 0) return [];

  // When solving a single question (e.g. 3)a)), include earlier questions so the AI sees u_0, prior inequalities, etc.
  const targetIdx = targetQuestionId ? enrichedQuestions.findIndex(q => q.id === targetQuestionId) : -1;
  const precedingContext = targetIdx > 0
    ? enrichedQuestions
        .slice(0, targetIdx)
        .filter(q => q.text)
        .map(q => `${q.number ? `${q.number} ` : ''}${q.text}${q.finalBox ? `  [Résultat établi : ${q.finalBox}]` : ''}`)
    : [];

  const allQuestionsMap = new Map();
  enrichedQuestions.forEach((q, idx) => {
    allQuestionsMap.set(q.id, { q, idx });
  });

  const isAr = language === 'ar' || (
    language !== 'fr' && (
      normLevel.includes('arts') ||
      (/[\u0600-\u06FF]/.test(`${exercise?.title || ''} ${exercise?.preamble || ''} ${questionsToSolve.map(q => q.text).join(' ')}`) &&
      !/montrer|calculer|d[ée]terminer|r[ée]soudre|[ée]tudier|soit/i.test(questionsToSolve.map(q => q.text).join(' ')))
    )
  );

  const combinedText = `${exercise?.title || ''} ${exercise?.preamble || ''} ${enrichedQuestions.map(q => `${q._parentStem} ${q.text}`).join(' ')}`;
  const domain = detectLessonDomain(combinedText, { ...metadata, docTitle });
  const pedagogyBlock = getMoroccanPedagogicalDirectives(normLevel, domain, isAr);

  const systemPrompt = isAr
    ? `أنت مفتش تربوي وأستاذ مبرز للرياضيات بالتعليم الثانوي التأهيلي المغربي تقوم بتحرير تصحيح نموذجي مفصل وكامل بأسلوب "DEVOIR PRIME" (حل دقيق، واضح، ومفصل خطوة بخطوة يُكتب فوق سطور النقط داخل ورقة الامتحان أو الفرض دون أي اختصار مخل).

${pedagogyBlock}

قواعد التصحيح النموذجي المفصل الإلزامية (يُمنع الاختصار المخل):
1. ادخل مباشرة في الحل دون أي مقدمات ترحيبية، ولكن قدم **جميع مراحل البرهان والحساب بالتفصيل التام** كما في سلم التنقيط الرسمي للامتحان الوطني (كل خطوة حسابية أو منطقية في سطر واضح داخل "steps").
2. ⛔ يُمنع منعاً باتاً القفز على المراحل أو استعمال عبارات مختصرة من قبيل "بالترجع الفوري" (par récurrence immédiate) دون برهان!
   - في البرهان بالترجع: اكتب وجوباً المراحل الثلاث كاملة (التحقق من أجل الحد الأول، افتراض الترجع، البرهان على صحة الخاصية عند $n+1$، ثم الاستنتاج).
   - في المتراجحات والنهايات والاشتقاق والاتصال: علّل كل انتقال (تأطير، إشارة المقام، تحقق الشروط القبلية للنظريات).
   - في الأسئلة المركبة ("بيّن أن ... ثم استنتج ..."): عالج الشطرين معاً بالتفصيل التام ولا تهمل أياً منهما.
3. استعمل الروابط الرياضية المدرسية المغربية المعتادة: "لدينا :"، "وبما أن"، "ومنه"، "إذن"، "نضع ..." مع سلاسل المساويات ($= ... = ...$) والتكافؤات ($\\iff$).
4. تحقق دائماً من التعويض المباشر أولاً قبل أي تحويل جبري (لا تفترض أبداً شكلاً غير محدد $0/0$ إذا كان البسط غير منعدم؛ احسب القيم العددية بدقة!).
5. ضع النتيجة النهائية أو الاستنتاج النهائي حصراً في الحقل "finalBox" ليتم تأطيره بالمربع الأصفر.
6. إذا كان السؤال يدرس حالتين متوازيتين (مثل الاتصال أو الاشتقاق على اليمين وعلى اليسار)، اجعل "layout": "two_columns" وضع خطوات اليمين في "leftSteps" و"leftConclusion"، وخطوات اليسار في "rightSteps" و"rightConclusion"، والاستنتاج النهائي في "finalBox".
7. قدّر "recommendedLines" (عدد صحيح بين 5 و 22) بحيث يكفي تماماً لاحتواء جميع سطور الحل المفصل مع هامش مريح (وزد العدد إذا كان هناك رسم مبياني "graph").
8. إذا طلب السؤال صراحةً إنشاء أو رسم منحنى دالة أو مستقيم أو معلم (مثل "أنشئ المنحنى"، "مثل مبيانياً"، "Construire (C)"، "Tracer...")، أضف الحقل "graph" ككائن يحتوي على المعادلات الدقيقة للدوال والمستقيمات والمقاربات والمماسات والنقط الخاصة كي يقوم النظام برسم المعلم والمنحنى بدقة رياضية تامة:
   - ⚠️ قاعدة صارمة لأسئلة الإنشاء المبياني: **يُمنع منعاً باتاً إعادة دراسة الدالة من جديد!** لا تعد حساب النهايات ولا المشتقة ولا التغيرات ولا المقاربات التي تم إثباتها في الأسئلة السابقة. اكتفِ في "steps" بسطر واحد أو سطرين فقط (مثل: "ننشئ المنحنى والمستقيم انطلاقاً من النتائج السابقة:" أو قيمتين مقربتين إذا نص السؤال عليهما) وضع الرسم في "graph" مع "finalBox": "" أو عبارة قصيرة.
   - استعمل صيغة تعابير قياسية في "expr": ln(...)، exp(...)، sqrt(...)، abs(...)، x^2، e، pi (تجنب صيغ LaTeX داخل expr).
   - مثال: "graph": { "xMin": -2, "xMax": 6, "yMin": -3, "yMax": 6, "curves": [{ "expr": "x + 2 - 4/(exp(x)+1)", "label": "(C)", "domain": [-2, 6] }, { "expr": "x + 2", "label": "(Δ)", "color": "#dc2626" }], "asymptotes": [{ "type": "vertical", "value": 0, "label": "x=0" }], "tangents": [{ "x": 0, "y": 0, "slope": 0, "half": "both", "label": "(T)" }], "points": [{ "x": 1.1, "y": 2.4, "label": "A", "project": true }] }.
   - إذا لم يكن السؤال سؤال إنشاء مبياني، اجعل "graph": null.
9. استعمل LaTeX دقيقاً داخل $...$ لكل رمز رياضي بلا استثناء مع مضاعفة الشرطة المائلة داخل JSON (\\\\frac، \\\\sqrt، \\\\lim، \\\\mathbb{R}).
10. أرجع مصفوفة JSON صالحة فقط بدون أي نص خارجي.`
    : `Tu es Inspecteur Pédagogique et Professeur Agrégé de Mathématiques au lycée marocain (Option Française / BIOF) qui rédige le corrigé officiel DÉTAILLÉ, COMPLET et RIGOUREUX pour une copie d'examen national ou de devoir surveillé ("DEVOIR PRIME").

${pedagogyBlock}

RÈGLES STRICTES DE RÉDACTION DÉTAILLÉE (EXIGENCE DU BARÈME OFFICIEL MAROCAIN) :
1. ZÉRO bavardage introductif, mais **AUCUNE ÉTAPE SAUTÉE** : développe intégralement chaque calcul, factorisation, inégalité, justification de signe, vérification d'hypothèses (TVI, continuité, dérivabilité, monotonie) et étape logique pour obtenir 100 % des points du barème officiel.
2. ⛔ INTERDICTION FORMELLE DES RACCOURCIS :
   - N'écris JAMAIS "par récurrence immédiate" ou "on voit facilement que..." sans démonstration complète !
   - Pour toute démonstration par récurrence, rédige OBLIGATOIREMENT les 3 étapes explicites : **Initialisation** (vérification avec la valeur exacte de $u_0$ / du rang initial), **Hérédité** (hypothèse + démonstration détaillée au rang $n+1$), et **Conclusion**.
   - Pour toute question en deux temps (ex: "Montrer que ..., puis en déduire ..."), rédige séparément et intégralement les deux démonstrations (indique clairement les deux parties dans "steps").
   - Justifie chaque passage algébrique (ex: puisque $u_n > 0$, alors $2u_n + 5 > 5 > 0$, d'où $\\frac{1}{2u_n + 5} < \\frac{1}{5}$, et en multipliant par $2u_n > 0$...).
3. Utilise les connecteurs académiques marocains : "On a :", "Puisque", "Or", "Donc", "Par conséquent", "D'où", "On pose ...", "Soit $x \\in ...$".
4. VÉRIFICATION MATHÉMATIQUE OBLIGATOIRE : Pour toute limite, vérifie TOUJOURS la substitution directe en premier ! Ne suppose JAMAIS une forme indéterminée $0/0$ si le numérateur ne s'annule pas réellement : si le numérateur tend vers un réel non nul $\\ell \\neq 0$ et le dénominateur vers $0^+$ ou $0^-$, conclus directement $+\\infty$ ou $-\\infty$ selon le signe !
5. Découpe la démonstration en étapes claires dans le tableau "steps" (UNE ligne logique ou de calcul par élément, sans compresser plusieurs raisonnements dans une seule ligne).
6. Isole TOUJOURS le résultat final ou la conclusion clé dans le champ "finalBox" (ex: "$0 < u_n \\le \\frac{3}{2}\\left(\\frac{2}{5}\\right)^n$", "$S = \\{8 ; 125\\}$", "D'où $f$ est continue en $-1$."). Il sera mis en évidence dans un encadré jaune bordé de bleu.
7. UTILISATION DU MODE 2 COLONNES ("layout": "two_columns") :
   - Si une question étudie DEUX cas symétriques (ex: limite ou dérivabilité à droite $x \\to x_0^+$ et à gauche $x \\to x_0^-$), mets "layout": "two_columns" avec :
     • "leftSteps" (calcul détaillé à droite), "leftConclusion" (conclusion + interprétation géométrique à droite)
     • "rightSteps" (calcul détaillé à gauche), "rightConclusion" (conclusion + interprétation géométrique à gauche)
     • "finalBox" (conclusion globale finale en dessous, ex: "D'où $f$ n'est pas dérivable en $-1$.")
   - Sinon mets "layout": "single".
8. Estime "recommendedLines" (entier entre 5 et 22) en comptant au moins le nombre d'éléments de "steps" + 2 lignes pour l'encadré final (ou 10-14 si un graphique "graph" est inclus) afin que tout tienne proprement.
9. CONSTRUCTION DE COURBES ET DROITES ("graph") :
   - ⚠️ RÈGLE IMPÉRATIVE POUR LES QUESTIONS DE TRACÉ ("Tracer (C)", "Construire (Δ) et (C)...") : **NE REFAIS JAMAIS L'ÉTUDE DE LA FONCTION !** Ne recalcule ni les limites, ni la dérivée, ni les variations, ni les asymptotes, ni la position relative déjà établies dans les questions précédentes. Dans "steps", mets UNIQUEMENT 1 à 2 lignes très courtes (ex: "On place les éléments déjà établis (asymptotes, tangentes, points remarquables) puis on trace $(\\mathcal{C}_f)$ :" et, si l'énoncé donne $\\ln 2$ ou $\\ln 3$, uniquement les 1-2 valeurs numériques approchées correspondantes), puis fournis le graphique complet dans "graph" (et "finalBox" vide "" ou très court).
   - UNIQUEMENT si la question demande de construire, tracer ou représenter graphiquement une courbe ou une droite ("Construire", "Tracer", "Représenter dans le repère..."), remplis l'objet "graph" avec les expressions mathématiques EXACTES issues de l'énoncé et des questions précédentes :
     • "xMin", "xMax", "yMin", "yMax" : bornes propres du repère orthonormé montrant tous les éléments clés.
     • "curves" : tableau d'objets { "expr": "...", "label": "(C)", "color": "#1d4ed8", "domain": [a, b] } (ou "domains": [[a, b], [c, d]] si l'ensemble de définition a plusieurs intervalles). Utilise UNIQUEMENT la syntaxe math standard dans "expr" : ln(...), exp(...), sqrt(...), abs(...), x^2, e, pi (JAMAIS de LaTeX comme \\frac ou \\ln dans "expr" !). Ajoute aussi les droites demandées comme (Δ) dans "curves".
     • "asymptotes" : [{ "type": "vertical"|"horizontal"|"oblique", "value": nombre (pour vert/horiz), "expr": "..." (pour oblique), "label": "..." }].
     • "tangents" : [{ "x": nombre, "y": nombre, "slope": nombre|"vertical", "half": "both"|"left"|"right", "label": "(T)" }].
     • "points" : [{ "x": nombre, "y": nombre, "label": "A", "project": true|false }] (points remarquables, extrema, inflexion, intersections).
   - Pour toutes les autres questions sans tracé graphique, mets "graph": null.
10. ENCADRE OBLIGATOIREMENT CHAQUE FORMULE LATEX PAR $...$ (y compris dans finalBox, \\\\dfrac, \\\\overrightarrow, \\\\parallel, \\\\sqrt) — ne laisse JAMAIS une commande LaTeX nue hors des dollars $...$.
11. RETOURNE UNIQUEMENT UN TABLEAU JSON VALIDE sans aucun texte avant ni après.`;

  const preferredSolverProvider = (metadata.solverProvider || localStorage.getItem('ai_solver_provider') || 'auto').trim();
  const preferredSolverModel = (metadata.solverModel || localStorage.getItem('ai_solver_model') || '').trim();
  const provider = preferredSolverProvider !== 'auto' ? preferredSolverProvider : (localStorage.getItem('aiImportProvider') || 'deepseek');
  const deepseekKey = localStorage.getItem('deepseekApiKey') || '';
  const deepseekUrl = (localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com').replace(/\/$/, '');
  const geminiKey = localStorage.getItem('geminiApiKey') || '';
  const claudeKey = localStorage.getItem('claudeApiKey') || '';
  const openaiKey = localStorage.getItem('openaiApiKey') || '';

  const engines = [];
  const pushEng = (e, k) => { if (k && !engines.includes(e)) engines.push(e); };
  if (provider === 'gemini') pushEng('gemini', geminiKey);
  if (provider === 'deepseek') pushEng('deepseek', deepseekKey);
  if (provider === 'openai') pushEng('openai', openaiKey);
  if (provider === 'claude') pushEng('claude', claudeKey);
  pushEng('deepseek', deepseekKey);
  pushEng('gemini', geminiKey);
  pushEng('openai', openaiKey);
  pushEng('claude', claudeKey);

  const buildBatchPrompt = (batchQuestions, establishedBoxes) => {
    const firstIdxInAll = batchQuestions.reduce((minIdx, bq) => {
      const entry = allQuestionsMap.get(bq.id);
      return entry ? Math.min(minIdx, entry.idx) : minIdx;
    }, enrichedQuestions.length);

    const precedingContext = firstIdxInAll > 0
      ? enrichedQuestions
          .slice(0, firstIdxInAll)
          .filter(q => q.text)
          .map(q => {
            const box = establishedBoxes.get(q.id) || q.finalBox;
            return `${q.number ? `${q.number} ` : ''}${q.text}${box ? `  [Résultat établi : ${box}]` : ''}`;
          })
      : [];

    const qPayload = batchQuestions.map(q => ({
      id: q.id,
      number: q.number,
      points: q.points,
      parentInstruction: q._parentStem || undefined,
      text: q.text
    }));

    const contextSection = precedingContext.length > 0
      ? `\nQuestions précédentes de l'énoncé (CONTEXTE UNIQUEMENT pour connaître les données/résultats déjà admis ou démontrés — NE PAS les résoudre dans le JSON) :\n${precedingContext.map(c => `- ${c}`).join('\n')}\n`
      : '';

    return isAr
      ? `قدّم الحل النموذجي المفصل والكامل (خطوة بخطوة وبدون أي اختصار أو قفز على المراحل) للأسئلة التالية من الامتحان / الفرض.

التمرين : ${exercise?.title || 'تمرين'}
المعطيات / التمهيد : ${exercise?.preamble || '(بدون تمهيد)'}
${contextSection}
الأسئلة المطلوب حلها بالتفصيل :
${JSON.stringify(qPayload, null, 2)}

صيغة JSON المطلوبة بدقة (مصفوفة كائنات) :
[
  {
    "id": "dp-ex1-q1",
    "layout": "single",
    "steps": [
      "لدينا : $...$",
      "وبما أن $...$، فإن $...$"
    ],
    "finalBox": "$...$",
    "leftTitle": "",
    "leftSteps": [],
    "leftConclusion": "",
    "rightTitle": "",
    "rightSteps": [],
    "rightConclusion": "",
    "graph": null,
    "recommendedLines": 8
  }
]`
      : `Résous de manière DÉTAILLÉE, COMPLÈTE et RIGOUREUSE (barème officiel du Baccalauréat marocain — sans aucune étape sautée ni raccourci) les questions suivantes.

Exercice : ${exercise?.title || 'Exercice'}
Données / Préambule : ${exercise?.preamble || '(Aucun préambule)'}
${contextSection}
Questions à résoudre en détail :
${JSON.stringify(qPayload, null, 2)}

Format JSON EXACT attendu (tableau d'objets) :
[
  {
    "id": "dp-ex1-q1",
    "layout": "single",
    "steps": [
      "1) On a : $... = ...$",
      "Puisque $...$, alors $...$"
    ],
    "finalBox": "$...$",
    "leftTitle": "",
    "leftSteps": [],
    "leftConclusion": "",
    "rightTitle": "",
    "rightSteps": [],
    "rightConclusion": "",
    "graph": null,
    "recommendedLines": 8
  }
]`;
  };

  const requestPrimeAiBatch = async (batchQuestions, establishedBoxes) => {
    const userPrompt = buildBatchPrompt(batchQuestions, establishedBoxes);
    let lastError = null;
    let firstRawText = '';

    // 1. Try backend /api/ai/solve proxy first
    try {
      const res = await fetch('/api/ai/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseContent: combinedText,
          level,
          subject: 'Mathématiques',
          language: isAr ? 'ar' : 'fr',
          docTitle,
          docType: 'devoir_prime',
          jsonMode: true,
          provider: preferredSolverProvider,
          model: preferredSolverModel || undefined,
          userPrompt,
          systemPrompt,
          apiKey: geminiKey || undefined,
          deepseekKey: deepseekKey || undefined,
          claudeKey: claudeKey || undefined,
          openaiKey: openaiKey || undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const candidateText = data?.success && data?.solution ? String(data.solution) : '';
        if (candidateText) {
          if (!firstRawText) firstRawText = candidateText;
          const parsed = parsePrimeJsonArray(candidateText);
          if (parsed.length > 0) return { parsed, rawText: candidateText };
          console.warn('[DEVOIR PRIME Solver] Backend returned non-JSON or empty structure, trying fallback engines.');
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        if (errData?.error) lastError = new Error(errData.error);
      }
    } catch (err) {
      console.warn('[DEVOIR PRIME Solver] Backend proxy fallback:', err.message);
      lastError = err;
    }

    // 2. Direct engine fallback if backend didn't return valid structured JSON
    for (const engine of engines) {
      try {
        let candidateText = '';
        if (engine === 'deepseek') {
          const dsModel = preferredSolverModel.startsWith('deepseek') ? preferredSolverModel : 'deepseek-chat';
          const isReasoner = dsModel.includes('reasoner') || dsModel.includes('r1');
          const resp = await fetch(`${deepseekUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${deepseekKey}`,
            },
            body: JSON.stringify({
              model: dsModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              ...(isReasoner ? { max_tokens: 8000 } : { temperature: 0.15, max_tokens: 8000 }),
            }),
          });
          if (resp.ok) {
            const data = await resp.json();
            candidateText = data?.choices?.[0]?.message?.content || '';
          }
        } else if (engine === 'gemini') {
          const storedModel = (preferredSolverModel.startsWith('gemini') ? preferredSolverModel : (localStorage.getItem('geminiModel') || 'gemini-2.5-flash')).trim();
          const model = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'].includes(storedModel) ? 'gemini-2.5-flash' : storedModel;
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey.trim()}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: userPrompt }] }],
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: {
                temperature: 0.15,
                maxOutputTokens: 16384,
                ...(/^gemini/i.test(model) ? { responseMimeType: 'application/json' } : {}),
              },
            }),
          });
          if (resp.ok) {
            const data = await resp.json();
            candidateText = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
          }
        } else if (engine === 'openai') {
          const oModel = (preferredSolverProvider === 'openai' && preferredSolverModel) ? preferredSolverModel : 'gpt-4o';
          const isReasoning = /^o[134]/.test(oModel);
          const resp = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${openaiKey}`,
            },
            body: JSON.stringify({
              model: oModel,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              ...(isReasoning ? { max_completion_tokens: 12000 } : { temperature: 0.15, max_tokens: 8192 }),
            }),
          });
          if (resp.ok) {
            const data = await resp.json();
            candidateText = data?.choices?.[0]?.message?.content || '';
          }
        } else if (engine === 'claude') {
          const cModel = preferredSolverModel.startsWith('claude') ? preferredSolverModel : 'claude-3-5-sonnet-20241022';
          const resp = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': claudeKey,
              'anthropic-version': '2023-06-01',
              'dangerously-allow-browser': 'true',
            },
            body: JSON.stringify({
              model: cModel,
              system: systemPrompt,
              messages: [{ role: 'user', content: userPrompt }],
              max_tokens: 8192,
              temperature: 0.15,
            }),
          });
          if (resp.ok) {
            const data = await resp.json();
            candidateText = data?.content?.[0]?.text || '';
          }
        }

        if (candidateText) {
          if (!firstRawText) firstRawText = candidateText;
          const parsed = parsePrimeJsonArray(candidateText);
          if (parsed.length > 0) return { parsed, rawText: candidateText };
        }
      } catch (e) {
        console.warn(`[DEVOIR PRIME Solver] Engine ${engine} failed:`, e.message);
        lastError = e;
      }
    }

    return { parsed: [], rawText: firstRawText, lastError };
  };

  const solveBatchWithRecovery = async (batchQuestions, establishedBoxes) => {
    const { parsed, rawText, lastError } = await requestPrimeAiBatch(batchQuestions, establishedBoxes);

    if (!rawText && parsed.length === 0) {
      throw lastError || new Error("Impossible de générer le corrigé DEVOIR PRIME. Vérifiez votre connexion ou vos clés API IA.");
    }

    let formatted = formatPrimeSolutionItems(parsed, batchQuestions);

    // Sub-split truncated or partial batches cleanly if the AI responded with content
    if (formatted.length < batchQuestions.length && batchQuestions.length > 1) {
      const solvedIds = new Set(formatted.map(it => it.id));
      formatted.forEach(it => {
        if (it.finalBox) establishedBoxes.set(it.id, it.finalBox);
      });
      const missing = batchQuestions.filter(q => !solvedIds.has(q.id));
      if (missing.length < batchQuestions.length) {
        // Recover missing questions in smaller sub-batches (handles truncated long JSON responses)
        const subChunkSize = missing.length > 2 ? 2 : 1;
        for (let i = 0; i < missing.length; i += subChunkSize) {
          const sub = missing.slice(i, i + subChunkSize);
          const subResults = await solveBatchWithRecovery(sub, establishedBoxes);
          subResults.forEach(r => {
            if (r.finalBox) establishedBoxes.set(r.id, r.finalBox);
          });
          formatted.push(...subResults);
        }
        return formatted;
      }

      // If 0 questions parsed as JSON from a multi-question batch, split in half before plain-text fallback
      const mid = Math.ceil(batchQuestions.length / 2);
      try {
        const leftResults = await solveBatchWithRecovery(batchQuestions.slice(0, mid), establishedBoxes);
        leftResults.forEach(r => {
          if (r.finalBox) establishedBoxes.set(r.id, r.finalBox);
        });
        const rightResults = await solveBatchWithRecovery(batchQuestions.slice(mid), establishedBoxes);
        rightResults.forEach(r => {
          if (r.finalBox) establishedBoxes.set(r.id, r.finalBox);
        });
        const combined = [...leftResults, ...rightResults];
        if (combined.length > 0) return combined;
      } catch (splitErr) {
        const plainFallback = parsePrimePlainTextFallback(rawText, batchQuestions);
        if (plainFallback.length > 0) return plainFallback;
        throw splitErr;
      }
    }

    if (formatted.length === 0) {
      const plainFallback = parsePrimePlainTextFallback(rawText, batchQuestions);
      if (plainFallback.length > 0) return plainFallback;
      throw new Error("Le format de réponse de l'IA n'a pas pu être structuré par question. Veuillez réessayer.");
    }

    return formatted;
  };

  // Batch large exercises (e.g., 13.25-pt multi-part Exercice 1) into <= 4 questions per AI request
  // so long proofs never hit token limits or truncate JSON arrays mid-stream.
  const BATCH_SIZE = 4;
  const establishedBoxes = new Map();
  const allResults = [];

  for (let i = 0; i < questionsToSolve.length; i += BATCH_SIZE) {
    const batch = questionsToSolve.slice(i, i + BATCH_SIZE);
    const batchResults = await solveBatchWithRecovery(batch, establishedBoxes);
    batchResults.forEach(r => {
      if (r.finalBox) establishedBoxes.set(r.id, r.finalBox);
    });
    allResults.push(...batchResults);
  }

  return allResults;
}
