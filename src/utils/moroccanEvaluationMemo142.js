// src/utils/moroccanEvaluationMemo142.js
// Complete Official Reference Dataset from Moroccan Ministry of National Education
// Ministerial Note N° 142-08 (16 November 2007) — Pedagogical Evaluation in Qualifying Secondary Education (Mathematics)
// Covers all 12 official Lycée tracks (TC, 1ère Bac, 2ème Bac) in Arabic & French BIOF.

export const MEMO_142_METADATA = {
  number: '142-08',
  dateAr: '16 نونبر 2007',
  dateFr: '16 novembre 2007',
  titleAr: 'التقويم التربوي بالسلك الثانوي التأهيلي لمادة الرياضيات',
  titleFr: 'Évaluation pédagogique au cycle secondaire qualifiant — Mathématiques',
  ministryAr: 'المملكة المغربية — وزارة التربية الوطنية والتعليم الأولي والرياضة',
  ministryFr: 'Royaume du Maroc — Ministère de l’Éducation Nationale, du Préscolaire et des Sports',
  homeworkRules: {
    ar: 'يخصص ما بين 30% و60% من مجموع نقط الفرض المنزلي للمستويين المهاريين الثاني والثالث (التطبيق في وضعيات مركبة وحل المسائل).',
    fr: '30% à 60% du barème du devoir à la maison (DM) sont consacrés aux niveaux de maîtrise 2 et 3 (application complexe et résolution de problèmes).',
  },
  coverageRule: {
    ar: 'ينبغي أن يغطي كل فرض محروس على الأقل 75% من فقرات الدروس المنجزة خلال الفترة المعنية.',
    fr: 'Chaque devoir surveillé (DS) doit couvrir au moins 75% des chapitres enseignés durant la période concernée.',
  },
};

export const SKILL_PROFILES = {
  scientific: {
    id: 'scientific',
    labelAr: 'الشعب العلمية والتكنولوجية والعلوم الرياضية والاقتصادية',
    labelFr: 'Filières scientifiques, mathématiques, technologiques & économiques',
    n1: 45,
    n2: 40,
    n3: 15,
    ruleAr: 'تخصيص 10% إلى 20% للمستوى المهاري الثالث (حل المسائل المركبة)، مع توازن بين المستوى الأول (تطبيق مباشر) والمستوى الثاني (تطبيق مركب).',
    ruleFr: '10% à 20% pour le Niveau 3 (résolution de problèmes complexes), avec équilibre entre le Niveau 1 (application directe) et le Niveau 2 (application non immédiate).',
    homeworkAr: '30% إلى 60% من الفرض المنزلي للمستويين المهاريين الثاني والثالث.',
    homeworkFr: '30% à 60% du devoir maison dédiés aux Niveaux 2 et 3.',
  },
  literary: {
    id: 'literary',
    labelAr: 'شعب التعليم الأصيل والآداب والعلوم الإنسانية والفنون التطبيقية',
    labelFr: 'Lettres, Sciences Humaines, Enseignement Originel & Arts Appliqués',
    n1: 60,
    n2: 40,
    n3: 0,
    ruleAr: 'تخصيص حوالي 60% للمستوى المهاري الأول (تطبيق مباشر للمعارف) وحوالي 40% للمستوى المهاري الثاني (معالجة وضعيات مألوفة).',
    ruleFr: 'Environ 60% pour le Niveau 1 (application directe des savoirs) et environ 40% pour le Niveau 2 (traitement de situations familières).',
    homeworkAr: '30% إلى 60% من الفرض المنزلي للمستويين المهاريين الثاني والثالث.',
    homeworkFr: '30% à 60% du devoir maison dédiés aux Niveaux 2 et 3.',
  },
};

export const CYCLE_GROUPS = [
  { id: 'tc', labelAr: 'الجذع المشترك', labelFr: 'Tronc Commun', shortAr: 'الجذع المشترك', shortFr: 'TC' },
  { id: '1bac', labelAr: 'الأولى باكالوريا', labelFr: '1ère Année Bac', shortAr: '1 باك', shortFr: '1 BAC' },
  { id: '2bac', labelAr: 'الثانية باكالوريا', labelFr: '2ème Année Bac', shortAr: '2 باك', shortFr: '2 BAC' },
];

/**
 * Helper to create an exam component cleanly
 */
const comp = (titleAr, titleFr, weightPercent, suggestedNormalized = null) => ({
  titleAr,
  titleFr,
  weightPercent,
  ...(suggestedNormalized !== null ? { suggestedNormalized } : {}),
});

/**
 * Helper to create a lesson entry in the official semester progression
 */
const lesson = (id, titleAr, titleFr, hours, startWeek, endWeek) => ({
  id,
  titleAr,
  titleFr,
  hours,
  startWeek,
  endWeek,
});

/**
 * All 12 Official Tracks from Ministerial Memo 142-08 (16 Nov 2007)
 */
export const MEMO_142_TRACKS = [
  // ═══════════════════════════════════════════════════════════════════════════
  // 1. TRONC COMMUN SCIENTIFIQUE & TECHNOLOGIQUE
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: 'common_core_sci',
    aiLevelId: 'common_core_sci',
    cycle: 'tc',
    code: 'TCS / TCT',
    nameAr: 'الجذع المشترك العلمي والتكنولوجي',
    nameFr: 'Tronc Commun Scientifique & Technologique',
    shortAr: 'جذع مشترك علمي',
    shortFr: 'TC Scientifique',
    weeklyHours: 5,
    examsPerSemester: 3,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 3,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('tcs-s1-1', 'المجموعة IN ومبادئ في الحسابيات', 'Arithmétique dans IN', 7, 1, 2),
          lesson('tcs-s1-2', 'الحساب المتجهي في المستوى', 'Calcul vectoriel dans le plan', 5, 2, 3),
          lesson('tcs-s1-3', 'الإسقاط في المستوى', 'La projection dans le plan', 5, 3, 4),
          lesson('tcs-s1-4', 'المجموعات IN, Z, ID, Q, IR', 'Ensembles des nombres IN, Z, ID, Q, IR', 7, 5, 7),
          lesson('tcs-s1-5', 'الترتيب في المجموعة IR', 'L’ordre dans IR', 8, 7, 9),
          lesson('tcs-s1-6', 'المستقيم في المستوى', 'La droite dans le plan', 6, 9, 10),
          lesson('tcs-s1-7', 'الحدوديات', 'Les polynômes', 5, 11, 12),
          lesson('tcs-s1-8', 'المعادلات والمتراجحات والنظمات', 'Équations, inéquations et systèmes', 10, 12, 14),
          lesson('tcs-s1-9', 'الحساب المثلثي (الجزء الأول)', 'Calcul trigonométrique (Partie 1)', 10, 14, 15),
          lesson('tcs-s1-10', 'الإحصاء', 'Statistiques', 5, 16, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('المجموعة IN ومبادئ في الحسابيات', 'Arithmétique dans IN', 60),
              comp('الحساب المتجهي في المستوى', 'Calcul vectoriel dans le plan', 25),
              comp('الإسقاط في المستوى', 'La projection dans le plan', 15),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 7,
            dmCorrectWeek: 9,
            dsWeek: 10,
            dsCorrectWeek: 11,
            durationHours: 2,
            components: [
              comp('المجموعات IN, Z, ID, Q, IR', 'Ensembles des nombres', 30),
              comp('الترتيب في المجموعة IR', 'L’ordre dans IR', 40),
              comp('المستقيم في المستوى', 'La droite dans le plan', 30),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            memoTypoNoteAr: 'ملاحظة مرجعية: مجموع النسب المطبوعة في المذكرة 142-08 هو 90% (15+30+30+15). تم توفير الضبط المتوازن لـ 100% (20 نقطة) مع إمكانية التخصيص.',
            memoTypoNoteFr: 'Note de référence : les pourcentages imprimés dans la note 142-08 totalisent 90% (15+30+30+15). Un équilibrage automatique sur 100% (20 pts) est proposé.',
            components: [
              comp('الحدوديات', 'Les polynômes', 15, 15),
              comp('المعادلات والمتراجحات والنظمات', 'Équations, inéquations et systèmes', 30, 35),
              comp('الحساب المثلثي (الجزء 1)', 'Calcul trigonométrique (Partie 1)', 30, 35),
              comp('الإحصاء', 'Statistiques', 15, 15),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('tcs-s2-1', 'الحساب المثلثي (الجزء الثاني)', 'Calcul trigonométrique (Partie 2)', 12, 1, 4),
          lesson('tcs-s2-2', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 18, 5, 10),
          lesson('tcs-s2-3', 'التحويلات في المستوى', 'Transformations du plan', 8, 11, 12),
          lesson('tcs-s2-4', 'الجداء السلمي في المستوى', 'Produit scalaire dans le plan', 8, 13, 14),
          lesson('tcs-s2-5', 'الهندسة الفضائية', 'Géométrie dans l’espace', 12, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('الحساب المثلثي (الجزء الثاني)', 'Calcul trigonométrique (Partie 2)', 100),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 7,
            dmCorrectWeek: 9,
            dsWeek: 10,
            dsCorrectWeek: 11,
            durationHours: 2,
            components: [
              comp('الدوال العددية', 'Fonctions numériques', 100),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('التحويلات في المستوى', 'Transformations du plan', 30),
              comp('الجداء السلمي', 'Produit scalaire', 20),
              comp('الهندسة الفضائية', 'Géométrie dans l’espace', 50),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. TRONC COMMUN LETTRES, SCIENCES HUMAINES & ENSEIGNEMENT ORIGINEL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: 'common_core_arts',
    aiLevelId: 'common_core_arts',
    cycle: 'tc',
    code: 'TCL / TCO',
    nameAr: 'الجذع المشترك للآداب والعلوم الإنسانية والتعليم الأصيل',
    nameFr: 'Tronc Commun Lettres, Sciences Humaines & Enseignement Originel',
    shortAr: 'جذع مشترك آداب وأصيل',
    shortFr: 'TC Lettres & Originel',
    weeklyHours: 2,
    examsPerSemester: 2,
    examDurationHours: 1,
    skillProfile: 'literary',
    memoPage: 3,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('tca-s1-1', 'الحساب العددي (العمليات، التناسبية، المعادلات)', 'Calcul numérique (opérations, proportionnalité, équations)', 18, 1, 10),
          lesson('tca-s1-2', 'الإحصاء (الساكنة، التمثيلات والمؤشرات)', 'Statistiques (représentations et paramètres)', 12, 11, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('الحساب العددي', 'Calcul numérique', 60),
              comp('الإحصاء', 'Statistiques', 40),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('الحساب العددي (تتمة)', 'Calcul numérique (suite)', 60),
              comp('الإحصاء (تتمة)', 'Statistiques (suite)', 40),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('tca-s2-1', 'الهندسة المستوية (المعلم، المستقيم، النظمات)', 'Géométrie plane (repère, droite, systèmes)', 14, 1, 8),
          lesson('tca-s2-2', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 16, 9, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('الهندسة المستوية', 'Géométrie plane', 40),
              comp('الدوال العددية', 'Fonctions numériques', 60),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('الهندسة المستوية (تتمة)', 'Géométrie plane (suite)', 40),
              comp('الدوال العددية (تتمة)', 'Fonctions numériques (suite)', 60),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. 1ÈRE BAC SCIENCES EXPÉRIMENTALES & SCIENCES ET TECHNOLOGIES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '1bac_sci',
    aiLevelId: '1bac_sci',
    cycle: '1bac',
    code: '1BAC SE / ST',
    nameAr: 'الأولى باكالوريا علوم تجريبية وعلوم وتكنولوجيات',
    nameFr: '1ère Bac Sciences Expérimentales & Sciences et Technologies',
    shortAr: '1 باك علوم تجريبية',
    shortFr: '1ère Bac Sc. Exp.',
    weeklyHours: 5,
    examsPerSemester: 3,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 4,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1bse-s1-1', 'مبادئ في المنطق', 'Notions de logique', 8, 1, 2),
          lesson('1bse-s1-2', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 12, 3, 5),
          lesson('1bse-s1-3', 'المرجح في المستوى', 'Barycentre dans le plan', 8, 6, 7),
          lesson('1bse-s1-4', 'تحليلية الجداء السلمي وتطبيقاته', 'Étude analytique du produit scalaire et applications', 12, 8, 11),
          lesson('1bse-s1-5', 'المتتاليات العددية', 'Suites numériques', 12, 11, 13),
          lesson('1bse-s1-6', 'الحساب المثلثي', 'Calcul trigonométrique', 12, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('مبادئ في المنطق', 'Notions de logique', 35),
              comp('عموميات حول الدوال العددية', 'Généralités sur les fonctions', 65),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 7,
            dmCorrectWeek: 9,
            dsWeek: 10,
            dsCorrectWeek: 11,
            durationHours: 2,
            components: [
              comp('المرجح في المستوى', 'Barycentre dans le plan', 40),
              comp('تحليلية الجداء السلمي', 'Analytique du produit scalaire', 60),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('تحليلية الجداء السلمي', 'Analytique du produit scalaire', 10),
              comp('المتتاليات العددية', 'Suites numériques', 50),
              comp('الحساب المثلثي', 'Calcul trigonométrique', 40),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1bse-s2-1', 'نهاية دالة عددية', 'Limite d’une fonction numérique', 10, 1, 3),
          lesson('1bse-s2-2', 'الدوران في المستوى', 'La rotation dans le plan', 8, 3, 5),
          lesson('1bse-s2-3', 'الاشتقاق وتطبيقاته', 'Dérivation et applications', 12, 6, 9),
          lesson('1bse-s2-4', 'متجهات الفضاء', 'Vecteurs de l’espace', 8, 9, 11),
          lesson('1bse-s2-5', 'دراسة الدوال وتمثيلها المبياني', 'Étude et représentation graphique des fonctions', 12, 12, 14),
          lesson('1bse-s2-6', 'تحليلية الفضاء', 'Étude analytique de l’espace', 10, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('نهاية دالة عددية', 'Limites d’une fonction', 50),
              comp('الدوران في المستوى', 'La rotation dans le plan', 50),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 8,
            dmCorrectWeek: 10,
            dsWeek: 11,
            dsCorrectWeek: 12,
            durationHours: 2,
            components: [
              comp('الاشتقاق', 'Dérivation', 60),
              comp('متجهات الفضاء', 'Vecteurs de l’espace', 40),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('دراسة الدوال وتمثيلها', 'Étude et représentation des fonctions', 60),
              comp('تحليلية الفضاء', 'Analytique de l’espace', 40),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. 1ÈRE BAC SCIENCES MATHÉMATIQUES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '1bac_sm',
    aiLevelId: '1bac_sm',
    cycle: '1bac',
    code: '1BAC SM',
    nameAr: 'الأولى باكالوريا علوم رياضية',
    nameFr: '1ère Bac Sciences Mathématiques',
    shortAr: '1 باك علوم رياضية',
    shortFr: '1ère Bac Sc. Math',
    weeklyHours: 7,
    examsPerSemester: 4,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 5,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1bsm-s1-1', 'مبادئ في المنطق', 'Notions de logique', 10, 1, 2),
          lesson('1bsm-s1-2', 'المجموعات والتطبيقات', 'Ensembles et applications', 14, 2, 4),
          lesson('1bsm-s1-3', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 12, 4, 6),
          lesson('1bsm-s1-4', 'المرجح في المستوى', 'Barycentre dans le plan', 8, 6, 7),
          lesson('1bsm-s1-5', 'تحليلية الجداء السلمي وتطبيقاته', 'Analytique du produit scalaire et applications', 14, 7, 9),
          lesson('1bsm-s1-6', 'الحساب المثلثي', 'Calcul trigonométrique', 12, 10, 11),
          lesson('1bsm-s1-7', 'المتتاليات العددية', 'Suites numériques', 14, 11, 13),
          lesson('1bsm-s1-8', 'نهاية دالة عددية', 'Limite d’une fonction numérique', 12, 13, 15),
          lesson('1bsm-s1-9', 'الدوران في المستوى', 'La rotation dans le plan', 10, 15, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 3,
            dsWeek: 4,
            dsCorrectWeek: 5,
            durationHours: 2,
            components: [
              comp('مبادئ في المنطق', 'Notions de logique', 30),
              comp('المجموعات والتطبيقات', 'Ensembles et applications', 50),
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 20),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 6,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 2,
            components: [
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 40),
              comp('المرجح في المستوى', 'Barycentre dans le plan', 30),
              comp('تحليلية الجداء السلمي', 'Analytique du produit scalaire', 30),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 10,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('تحليلية الجداء السلمي', 'Analytique du produit scalaire', 20),
              comp('الحساب المثلثي', 'Calcul trigonométrique', 40),
              comp('المتتاليات العددية', 'Suites numériques', 40),
            ],
          },
          {
            num: 4,
            dmGiveWeek: 13,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('المتتاليات العددية', 'Suites numériques', 30),
              comp('نهاية دالة عددية', 'Limite d’une fonction', 40),
              comp('الدوران في المستوى', 'La rotation dans le plan', 30),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1bsm-s2-1', 'الاشتقاق وتطبيقاته', 'Dérivation et applications', 12, 1, 2),
          lesson('1bsm-s2-2', 'دراسة الدوال وتمثيلها المبياني', 'Étude et représentation graphique des fonctions', 14, 3, 5),
          lesson('1bsm-s2-3', 'متجهات الفضاء', 'Vecteurs de l’espace', 8, 5, 6),
          lesson('1bsm-s2-4', 'تحليلية الفضاء', 'Étude analytique de l’espace', 14, 7, 9),
          lesson('1bsm-s2-5', 'التعداد', 'Dénombrement', 12, 9, 11),
          lesson('1bsm-s2-6', 'الجداء السلمي في الفضاء وتطبيقاته', 'Produit scalaire dans l’espace et applications', 12, 11, 13),
          lesson('1bsm-s2-7', 'الحسابيات في Z', 'Arithmétique dans Z', 18, 13, 15),
          lesson('1bsm-s2-8', 'الجداء المتجهي وتطبيقاته', 'Produit vectoriel et applications', 8, 16, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 3,
            dsWeek: 4,
            dsCorrectWeek: 5,
            durationHours: 2,
            components: [
              comp('الاشتقاق', 'Dérivation', 40),
              comp('دراسة الدوال وتمثيلها', 'Étude et représentation des fonctions', 60),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 6,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 2,
            components: [
              comp('متجهات الفضاء', 'Vecteurs de l’espace', 30),
              comp('تحليلية الفضاء', 'Analytique de l’espace', 70),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 10,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('التعداد', 'Dénombrement', 50),
              comp('الجداء السلمي في الفضاء وتطبيقاته', 'Produit scalaire dans l’espace', 50),
            ],
          },
          {
            num: 4,
            dmGiveWeek: 14,
            dmCorrectWeek: 15,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('الحسابيات في Z', 'Arithmétique dans Z', 80),
              comp('الجداء المتجهي', 'Produit vectoriel', 20),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. 1ÈRE BAC SCIENCES ÉCONOMIQUES & GESTION
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '1bac_eco',
    aiLevelId: '1bac_sci',
    cycle: '1bac',
    code: '1BAC ECO',
    nameAr: 'الأولى باكالوريا علوم الاقتصاد والتدبير',
    nameFr: '1ère Bac Sciences Économiques et Gestion',
    shortAr: '1 باك اقتصاد وتدبير',
    shortFr: '1ère Bac Éco & Gestion',
    weeklyHours: 4,
    examsPerSemester: 3,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 5,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1beco-s1-1', 'مبادئ في المنطق', 'Notions de logique', 8, 1, 2),
          lesson('1beco-s1-2', 'المعادلات والمتراجحات والنظمات', 'Équations, inéquations et systèmes', 12, 3, 6),
          lesson('1beco-s1-3', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 14, 7, 10),
          lesson('1beco-s1-4', 'المتتاليات العددية', 'Suites numériques', 12, 10, 13),
          lesson('1beco-s1-5', 'التعداد', 'Dénombrement', 12, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 3,
            dmCorrectWeek: 5,
            dsWeek: 6,
            dsCorrectWeek: 7,
            durationHours: 2,
            components: [
              comp('مبادئ في المنطق', 'Notions de logique', 40),
              comp('المعادلات والمتراجحات', 'Équations et inéquations', 60),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 8,
            dmCorrectWeek: 10,
            dsWeek: 11,
            dsCorrectWeek: 12,
            durationHours: 2,
            components: [
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 65),
              comp('المتتاليات العددية', 'Suites numériques', 35),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('المتتاليات العددية', 'Suites numériques', 40),
              comp('التعداد', 'Dénombrement', 60),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1beco-s2-1', 'المصفوفات والنظمات', 'Matrices et systèmes linéaires', 12, 1, 4),
          lesson('1beco-s2-2', 'اللوغاريتم العشري', 'Logarithme décimal', 8, 4, 6),
          lesson('1beco-s2-3', 'النهايات', 'Limites d’une fonction', 10, 7, 9),
          lesson('1beco-s2-4', 'الاشتقاق وتطبيقاته', 'Dérivation et applications', 12, 10, 12),
          lesson('1beco-s2-5', 'دراسة وتمثيل الدوال', 'Étude et représentation des fonctions', 14, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 3,
            dmCorrectWeek: 5,
            dsWeek: 6,
            dsCorrectWeek: 7,
            durationHours: 2,
            components: [
              comp('المصفوفات والنظمات', 'Matrices et systèmes', 60),
              comp('اللوغاريتم العشري', 'Logarithme décimal', 40),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 9,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('النهايات', 'Limites', 50),
              comp('الاشتقاق', 'Dérivation', 50),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 13,
            dmCorrectWeek: 15,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('دراسة الدوال', 'Étude de fonctions', 100),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. 1ÈRE BAC LETTRES, SCIENCES HUMAINES & ENSEIGNEMENT ORIGINEL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '1bac_arts',
    aiLevelId: '1bac_arts',
    cycle: '1bac',
    code: '1BAC L / O',
    nameAr: 'الأولى باكالوريا آداب وعلوم إنسانية وتعليم أصيل',
    nameFr: '1ère Bac Lettres, Sciences Humaines & Enseignement Originel',
    shortAr: '1 باك آداب وأصيل',
    shortFr: '1ère Bac Lettres',
    weeklyHours: 2,
    examsPerSemester: 2,
    examDurationHours: 1,
    skillProfile: 'literary',
    memoPage: 4,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1barts-s1-1', 'مبادئ في المنطق', 'Notions de logique', 6, 1, 3),
          lesson('1barts-s1-2', 'الحساب العددي (التناسبية، المعادلات، النظمات)', 'Calcul numérique (proportionnalité, équations, systèmes)', 10, 4, 8),
          lesson('1barts-s1-3', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions numériques', 8, 9, 13),
          lesson('1barts-s1-4', 'المتتاليات العددية', 'Suites numériques', 8, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('مبادئ في المنطق', 'Notions de logique', 30),
              comp('الحساب العددي', 'Calcul numérique', 70),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 50),
              comp('المتتاليات العددية', 'Suites numériques', 50),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1barts-s2-1', 'التعداد', 'Dénombrement', 8, 1, 4),
          lesson('1barts-s2-2', 'نهاية دالة عددية', 'Limite d’une fonction numérique', 8, 5, 8),
          lesson('1barts-s2-3', 'الاشتقاق', 'Dérivation', 8, 9, 12),
          lesson('1barts-s2-4', 'دراسة وتمثيل الدوال', 'Étude et représentation des fonctions', 8, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('التعداد', 'Dénombrement', 50),
              comp('النهايات', 'Limites', 50),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('الاشتقاق', 'Dérivation', 40),
              comp('دراسة وتمثيل الدوال', 'Étude et représentation des fonctions', 60),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 7. 1ÈRE BAC ARTS APPLIQUÉS
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '1bac_art_app',
    aiLevelId: '1bac_arts',
    cycle: '1bac',
    code: '1BAC AA',
    nameAr: 'الأولى باكالوريا الفنون التطبيقية',
    nameFr: '1ère Bac Arts Appliqués',
    shortAr: '1 باك فنون تطبيقية',
    shortFr: '1ère Bac Arts Appliqués',
    weeklyHours: 2,
    examsPerSemester: 2,
    examDurationHours: 1,
    skillProfile: 'literary',
    memoPage: 6,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1baa-s1-1', 'مبادئ في المنطق', 'Notions de logique', 5, 1, 3),
          lesson('1baa-s1-2', 'الحساب العددي', 'Calcul numérique', 7, 3, 6),
          lesson('1baa-s1-3', 'عموميات حول الدوال العددية', 'Généralités sur les fonctions', 8, 7, 10),
          lesson('1baa-s1-4', 'المتتاليات العددية', 'Suites numériques', 6, 11, 13),
          lesson('1baa-s1-5', 'الهندسة المستوية', 'Géométrie plane', 6, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 5,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('مبادئ في المنطق', 'Notions de logique', 30),
              comp('الحساب العددي', 'Calcul numérique', 40),
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 30),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 13,
            dmCorrectWeek: 15,
            dsWeek: 16,
            dsCorrectWeek: 17,
            durationHours: 1,
            components: [
              comp('عموميات حول الدوال', 'Généralités sur les fonctions', 20),
              comp('المتتاليات العددية', 'Suites numériques', 40),
              comp('الهندسة المستوية', 'Géométrie plane', 40),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('1baa-s2-1', 'النهايات', 'Limites d’une fonction', 8, 1, 4),
          lesson('1baa-s2-2', 'الاشتقاق', 'Dérivation', 8, 5, 8),
          lesson('1baa-s2-3', 'دراسة وتمثيل الدوال', 'Étude et représentation des fonctions', 8, 9, 13),
          lesson('1baa-s2-4', 'الهندسة الفضائية', 'Géométrie dans l’espace', 8, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 5,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('النهايات', 'Limites', 50),
              comp('الاشتقاق', 'Dérivation', 50),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 13,
            dmCorrectWeek: 15,
            dsWeek: 16,
            dsCorrectWeek: 17,
            durationHours: 1,
            components: [
              comp('دراسة وتمثيل الدوال', 'Étude et représentation des fonctions', 50),
              comp('الهندسة الفضائية', 'Géométrie dans l’espace', 50),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 8. 2ÈME BAC SCIENCES EXPÉRIMENTALES (PC / SVT) & SC. TECHNOLOGIES
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '2bac_pc_svt',
    aiLevelId: '2bac_pc_svt',
    cycle: '2bac',
    code: '2BAC PC / SVT / ST',
    nameAr: 'الثانية باكالوريا علوم تجريبية (PC/SVT) وعلوم وتكنولوجيات',
    nameFr: '2ème Bac Sciences Expérimentales (PC / SVT) & Sc. Technologies',
    shortAr: '2 باك علوم فيزيائية وSVT',
    shortFr: '2ème Bac PC / SVT',
    weeklyHours: 5,
    examsPerSemester: 3,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 6,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2bpc-s1-1', 'الاتصال (النهايات والاتصال)', 'Limites et continuité', 10, 1, 2),
          lesson('2bpc-s1-2', 'الاشتقاق', 'Dérivation', 10, 3, 5),
          lesson('2bpc-s1-3', 'دراسة الدوال', 'Étude de fonctions', 10, 6, 7),
          lesson('2bpc-s1-4', 'المتتاليات العددية', 'Suites numériques', 10, 8, 9),
          lesson('2bpc-s1-5', 'الدوال الأصلية', 'Fonctions primitives', 6, 10, 11),
          lesson('2bpc-s1-6', 'الدوال اللوغاريتمية', 'Fonctions logarithmiques', 12, 11, 13),
          lesson('2bpc-s1-7', 'الأعداد العقدية (الجزء الأول والثاني)', 'Nombres complexes', 16, 14, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('الاتصال', 'Continuité', 50),
              comp('الاشتقاق', 'Dérivation', 50),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 7,
            dmCorrectWeek: 9,
            dsWeek: 11,
            dsCorrectWeek: 12,
            durationHours: 2,
            components: [
              comp('دراسة الدوال', 'Étude de fonctions', 40),
              comp('المتتاليات العددية', 'Suites numériques', 45),
              comp('الدوال الأصلية', 'Fonctions primitives', 15),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('الدوال اللوغاريتمية', 'Fonctions logarithmiques', 40),
              comp('الأعداد العقدية', 'Nombres complexes', 60),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2bpc-s2-1', 'الدوال الأسية', 'Fonctions exponentielles', 12, 1, 3),
          lesson('2bpc-s2-2', 'المعادلات التفاضلية', 'Équations différentielles', 6, 3, 4),
          lesson('2bpc-s2-3', 'الحساب التكاملي', 'Calcul intégral', 12, 5, 8),
          lesson('2bpc-s2-4', 'الهندسة الفضائية (الجداء السلمي والمتجهي)', 'Géométrie dans l’espace (Produit scalaire & vectoriel)', 16, 8, 12),
          lesson('2bpc-s2-5', 'حساب الاحتمالات', 'Calcul des probabilités', 14, 12, 16),
          lesson('2bpc-s2-6', 'مراجعة شاملة واستعداد للامتحان الوطني', 'Révision générale & Préparation au Bac National', 6, 16, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 4,
            dsWeek: 5,
            dsCorrectWeek: 6,
            durationHours: 2,
            components: [
              comp('الدوال اللوغاريتمية والدوال الأسية', 'Fonctions logarithmiques et exponentielles', 70),
              comp('المعادلات التفاضلية', 'Équations différentielles', 20),
              comp('الحساب التكاملي (مدخل)', 'Calcul intégral (introduction)', 10),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 8,
            dmCorrectWeek: 10,
            dsWeek: 11,
            dsCorrectWeek: 12,
            durationHours: 2,
            components: [
              comp('الحساب التكاملي', 'Calcul intégral', 30),
              comp('الهندسة الفضائية', 'Géométrie dans l’espace', 70),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('الهندسة الفضائية', 'Géométrie dans l’espace', 20),
              comp('حساب الاحتمالات', 'Calcul des probabilités', 80),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 9. 2ÈME BAC SCIENCES MATHÉMATIQUES (A & B)
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '2bac_sm',
    aiLevelId: '2bac_sm',
    cycle: '2bac',
    code: '2BAC SM A/B',
    nameAr: 'الثانية باكالوريا علوم رياضية (أ و ب)',
    nameFr: '2ème Bac Sciences Mathématiques (A & B)',
    shortAr: '2 باك علوم رياضية',
    shortFr: '2ème Bac Sc. Math',
    weeklyHours: 7,
    examsPerSemester: 4,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 7,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2bsm-s1-1', 'النهايات والاتصال', 'Limites et continuité', 14, 1, 2),
          lesson('2bsm-s1-2', 'المتتاليات العددية', 'Suites numériques', 14, 3, 5),
          lesson('2bsm-s1-3', 'الاشتقاق ومبرهنة التزايدات المنتهية', 'Dérivation et Théorème des Accroissements Finis (TAF)', 16, 5, 7),
          lesson('2bsm-s1-4', 'الدوال الأصلية', 'Fonctions primitives', 8, 7, 8),
          lesson('2bsm-s1-5', 'الدوال اللوغاريتمية', 'Fonctions logarithmiques', 12, 9, 10),
          lesson('2bsm-s1-6', 'الدوال الأسية', 'Fonctions exponentielles', 12, 10, 12),
          lesson('2bsm-s1-7', 'المعادلات التفاضلية', 'Équations différentielles', 8, 12, 13),
          lesson('2bsm-s1-8', 'الأعداد العقدية', 'Nombres complexes', 22, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 3,
            dsWeek: 4,
            dsCorrectWeek: 5,
            durationHours: 2,
            components: [
              comp('النهايات والاتصال', 'Limites et continuité', 60),
              comp('المتتاليات العددية', 'Suites numériques', 40),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 6,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 2,
            memoTypoNoteAr: 'ملاحظة مرجعية: مجموع النسب المطبوعة في المذكرة 142-08 (ص 7) هو 130% (30+70+30). تم توفير الضبط المتوازن لـ 100% (20 نقطة) مع إمكانية التخصيص.',
            memoTypoNoteFr: 'Note de référence : les pourcentages imprimés dans la note 142-08 (p. 7) totalisent 130% (30+70+30). Un équilibrage sur 100% (20 pts) est proposé.',
            components: [
              comp('المتتاليات العددية', 'Suites numériques', 30, 25),
              comp('الاشتقاق ومبرهنة التزايدات المنتهية', 'Dérivation et TAF', 70, 50),
              comp('الدوال الأصلية', 'Fonctions primitives', 30, 25),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 10,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('الدوال اللوغاريتمية', 'Fonctions logarithmiques', 50),
              comp('الدوال الأسية', 'Fonctions exponentielles', 50),
            ],
          },
          {
            num: 4,
            dmGiveWeek: 13,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('المعادلات التفاضلية', 'Équations différentielles', 30),
              comp('الأعداد العقدية', 'Nombres complexes', 70),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2bsm-s2-1', 'تتمة الأعداد العقدية وتطبيقاتها الهندسية', 'Nombres complexes (suite et applications géométriques)', 10, 1, 2),
          lesson('2bsm-s2-2', 'الحساب التكاملي', 'Calcul intégral', 18, 2, 5),
          lesson('2bsm-s2-3', 'الحسابيات في Z', 'Arithmétique dans Z', 20, 5, 8),
          lesson('2bsm-s2-4', 'البنيات الجبرية (الزمر، الحلقات، الأجسام، الفضاءات المتجهية)', 'Structures algébriques (Groupes, Anneaux, Corps, Espaces vectoriels)', 28, 9, 13),
          lesson('2bsm-s2-5', 'حساب الاحتمالات', 'Calcul des probabilités', 16, 13, 16),
          lesson('2bsm-s2-6', 'مراجعة شاملة واستعداد للامتحان الوطني', 'Révision générale & Préparation au Bac National', 8, 16, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 2,
            dmCorrectWeek: 3,
            dsWeek: 4,
            dsCorrectWeek: 5,
            durationHours: 2,
            components: [
              comp('الأعداد العقدية', 'Nombres complexes', 30),
              comp('الحساب التكاملي', 'Calcul intégral', 70),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 6,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 2,
            components: [
              comp('الحساب التكاملي', 'Calcul intégral', 30),
              comp('الحسابيات في Z', 'Arithmétique dans Z', 70),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 10,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('البنيات الجبرية', 'Structures algébriques', 100),
            ],
          },
          {
            num: 4,
            dmGiveWeek: 14,
            dmCorrectWeek: 15,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('البنيات الجبرية', 'Structures algébriques', 50),
              comp('حساب الاحتمالات', 'Calcul des probabilités', 50),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 10. 2ÈME BAC SCIENCES ÉCONOMIQUES & GESTION COMPTABLE
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '2bac_eco',
    aiLevelId: '2bac_pc_svt',
    cycle: '2bac',
    code: '2BAC ECO / SGC',
    nameAr: 'الثانية باكالوريا علوم اقتصادية وتدبير محاسباتي',
    nameFr: '2ème Bac Sciences Économiques et Gestion Comptable',
    shortAr: '2 باك اقتصاد وتدبير',
    shortFr: '2ème Bac Éco & SGC',
    weeklyHours: 4,
    examsPerSemester: 3,
    examDurationHours: 2,
    skillProfile: 'scientific',
    memoPage: 8,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2beco-s1-1', 'الاتصال والاشتقاق', 'Continuité et dérivation', 18, 1, 6),
          lesson('2beco-s1-2', 'دراسة الدوال وتمثيلها المبياني', 'Étude et représentation des fonctions', 16, 7, 11),
          lesson('2beco-s1-3', 'المتتاليات العددية', 'Suites numériques', 14, 11, 14),
          lesson('2beco-s1-4', 'الدوال الأصلية', 'Fonctions primitives', 8, 15, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 3,
            dmCorrectWeek: 5,
            dsWeek: 6,
            dsCorrectWeek: 7,
            durationHours: 2,
            components: [
              comp('الاتصال والاشتقاق', 'Continuité et dérivation', 100),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 8,
            dmCorrectWeek: 10,
            dsWeek: 11,
            dsCorrectWeek: 12,
            durationHours: 2,
            components: [
              comp('الاتصال والاشتقاق', 'Continuité et dérivation', 20),
              comp('دراسة الدوال', 'Étude de fonctions', 80),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 12,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('المتتاليات العددية', 'Suites numériques', 70),
              comp('الدوال الأصلية', 'Fonctions primitives', 30),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2beco-s2-1', 'الدوال اللوغاريتمية', 'Fonctions logarithmiques', 14, 1, 4),
          lesson('2beco-s2-2', 'الدوال الأسية', 'Fonctions exponentielles', 14, 5, 8),
          lesson('2beco-s2-3', 'الحساب التكاملي', 'Calcul intégral', 14, 9, 12),
          lesson('2beco-s2-4', 'حساب الاحتمالات', 'Calcul des probabilités', 14, 13, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 3,
            dmCorrectWeek: 5,
            dsWeek: 6,
            dsCorrectWeek: 7,
            durationHours: 2,
            components: [
              comp('الدوال اللوغاريتمية', 'Fonctions logarithmiques', 70),
              comp('الدوال الأسية', 'Fonctions exponentielles', 30),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 9,
            dmCorrectWeek: 11,
            dsWeek: 12,
            dsCorrectWeek: 13,
            durationHours: 2,
            components: [
              comp('الدوال الأسية', 'Fonctions exponentielles', 40),
              comp('الحساب التكاملي', 'Calcul intégral', 60),
            ],
          },
          {
            num: 3,
            dmGiveWeek: 13,
            dmCorrectWeek: 15,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 2,
            components: [
              comp('الحساب التكاملي', 'Calcul intégral', 30),
              comp('حساب الاحتمالات', 'Calcul des probabilités', 70),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 11. 2ÈME BAC LETTRES, SCIENCES HUMAINES & ENSEIGNEMENT ORIGINEL
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '2bac_arts',
    aiLevelId: '2bac_arts',
    cycle: '2bac',
    code: '2BAC L / O',
    nameAr: 'الثانية باكالوريا آداب وعلوم إنسانية وتعليم أصيل',
    nameFr: '2ème Bac Lettres, Sciences Humaines & Enseignement Originel',
    shortAr: '2 باك آداب وأصيل',
    shortFr: '2ème Bac Lettres',
    weeklyHours: 2,
    examsPerSemester: 2,
    examDurationHours: 1,
    skillProfile: 'literary',
    memoPage: 8,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2barts-s1-1', 'المتتاليات الترجعية (الحسابية والهندسية)', 'Suites récurrentes (arithmétiques et géométriques)', 10, 1, 5),
          lesson('2barts-s1-2', 'نهاية المتتاليات العددية', 'Limite des suites numériques', 10, 6, 10),
          lesson('2barts-s1-3', 'حساب الاحتمالات', 'Calcul des probabilités', 12, 11, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('المتتاليات الترجعية', 'Suites récurrentes', 70),
              comp('نهاية المتتاليات العددية', 'Limite des suites numériques', 30),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('نهاية المتتاليات العددية', 'Limite des suites numériques', 30),
              comp('حساب الاحتمالات', 'Calcul des probabilités', 70),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2barts-s2-1', 'الاشتقاق ودراسة الدوال', 'Dérivation et étude de fonctions', 12, 1, 6),
          lesson('2barts-s2-2', 'الدالة اللوغاريتمية النبيرية', 'Fonction logarithme népérien', 10, 7, 11),
          lesson('2barts-s2-3', 'الدالة الأسية النبيرية', 'Fonction exponentielle népérienne', 10, 12, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('الاشتقاق ودراسة الدوال', 'Dérivation et étude de fonctions', 60),
              comp('الدالة اللوغاريتمية', 'Fonction logarithmique', 40),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('الدالة اللوغاريتمية', 'Fonction logarithmique', 30),
              comp('الدالة الأسية النبيرية', 'Fonction exponentielle népérienne', 70),
            ],
          },
        ],
      },
    },
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // 12. 2ÈME BAC ARTS APPLIQUÉS
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: '2bac_art_app',
    aiLevelId: '2bac_arts',
    cycle: '2bac',
    code: '2BAC AA',
    nameAr: 'الثانية باكالوريا الفنون التطبيقية',
    nameFr: '2ème Bac Arts Appliqués',
    shortAr: '2 باك فنون تطبيقية',
    shortFr: '2ème Bac Arts Appliqués',
    weeklyHours: 2,
    examsPerSemester: 2,
    examDurationHours: 1,
    skillProfile: 'literary',
    memoPage: 9,
    semesters: {
      S1: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2baa-s1-1', 'التعداد', 'Dénombrement', 10, 1, 5),
          lesson('2baa-s1-2', 'حساب الاحتمالات', 'Calcul des probabilités', 10, 6, 10),
          lesson('2baa-s1-3', 'الاشتقاق ودراسة الدوال', 'Dérivation et étude de fonctions', 12, 11, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('التعداد', 'Dénombrement', 70),
              comp('حساب الاحتمالات', 'Calcul des probabilités', 30),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('حساب الاحتمالات', 'Calcul des probabilités', 30),
              comp('الاشتقاق ودراسة الدوال', 'Dérivation et étude de fonctions', 70),
            ],
          },
        ],
      },
      S2: {
        effectiveWeeks: 17,
        lessons: [
          lesson('2baa-s2-1', 'الاشتقاق ودراسة الدوال (تعميق)', 'Dérivation et étude de fonctions (approfondissement)', 12, 1, 6),
          lesson('2baa-s2-2', 'الدالة اللوغاريتمية النبيرية', 'Fonction logarithme népérien', 10, 7, 11),
          lesson('2baa-s2-3', 'الدالة الأسية النبيرية', 'Fonction exponentielle népérienne', 10, 12, 17),
        ],
        exams: [
          {
            num: 1,
            dmGiveWeek: 4,
            dmCorrectWeek: 7,
            dsWeek: 8,
            dsCorrectWeek: 9,
            durationHours: 1,
            components: [
              comp('الاشتقاق ودراسة الدوال', 'Dérivation et étude de fonctions', 60),
              comp('الدالة اللوغاريتمية', 'Fonction logarithmique', 40),
            ],
          },
          {
            num: 2,
            dmGiveWeek: 11,
            dmCorrectWeek: 14,
            dsWeek: 15,
            dsCorrectWeek: 16,
            durationHours: 1,
            components: [
              comp('الدالة اللوغاريتمية', 'Fonction logarithmique', 30),
              comp('الدالة الأسية النبيرية', 'Fonction exponentielle népérienne', 70),
            ],
          },
        ],
      },
    },
  },
];

export const getMemoTrackById = (trackId) =>
  MEMO_142_TRACKS.find((t) => t.id === trackId) || MEMO_142_TRACKS[0];

/**
 * Computes exact points out of /20 for each exam component, transparently handling
 * both official percentages and normalized /20 splits (for the 2 Memo 142-08 print typos
 * or custom teacher weights).
 */
export function computeExamBreakdown(exam, customWeights = null, useNormalized = true) {
  const baseComponents = exam?.components || [];
  const rawMemoSum = baseComponents.reduce((acc, c) => acc + (Number(c.weightPercent) || 0), 0);
  const hasMemoTypo = rawMemoSum !== 100;

  const effectiveWeights = baseComponents.map((c, idx) => {
    if (Array.isArray(customWeights) && Number.isFinite(Number(customWeights[idx]))) {
      return Math.max(0, Number(customWeights[idx]));
    }
    if (hasMemoTypo && useNormalized && Number.isFinite(Number(c.suggestedNormalized))) {
      return Number(c.suggestedNormalized);
    }
    return Number(c.weightPercent) || 0;
  });

  const effectiveSum = effectiveWeights.reduce((acc, w) => acc + w, 0) || 100;

  const items = baseComponents.map((c, idx) => {
    const appliedPercent = effectiveWeights[idx];
    const ratio = appliedPercent / effectiveSum;
    const rawPts = ratio * 20;
    const points = Math.round(rawPts * 4) / 4; // quarter-point precision
    return {
      ...c,
      appliedPercent,
      normalizedPercent: Math.round(ratio * 1000) / 10,
      points,
    };
  });

  // Adjust rounding remainder on the largest component so total points strictly equal 20.00
  if (items.length > 0) {
    const sumPts = items.reduce((acc, it) => acc + it.points, 0);
    const diff = Math.round((20 - sumPts) * 4) / 4;
    if (diff !== 0) {
      let maxIdx = 0;
      for (let i = 1; i < items.length; i += 1) {
        if (items[i].points > items[maxIdx].points) maxIdx = i;
      }
      items[maxIdx].points = Math.round((items[maxIdx].points + diff) * 4) / 4;
    }
  }

  return {
    items,
    rawMemoSum,
    effectiveSum,
    hasMemoTypo,
    totalPoints: items.reduce((acc, it) => acc + it.points, 0),
  };
}

export function formatPointsValue(pts, lang = 'ar') {
  const num = Number(pts) || 0;
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
  return lang === 'ar' ? `${formatted} ن` : `${formatted} pts`;
}
