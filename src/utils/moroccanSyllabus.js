// src/utils/moroccanSyllabus.js
// Official Moroccan Lycée Qualifiant (Thanaoui Taahili) Mathematics Syllabus
// Ordered and numbered according to the Ministry of National Education Orientations Pédagogiques.

export const OFFICIAL_MOROCCAN_SYLLABUS = {
  common_core_sci: [
    { key: 'tcs_01', num: 1, semester: 'S1', titleFr: "Arithmétique dans $\\mathbb{N}$", titleAr: 'مبادئ في الحسابيات في المجموعة IN' },
    { key: 'tcs_02', num: 2, semester: 'S1', titleFr: 'Calcul vectoriel dans le plan', titleAr: 'الحساب المتجهي في المستوى' },
    { key: 'tcs_03', num: 3, semester: 'S1', titleFr: 'La projection dans le plan', titleAr: 'الإسقاط في المستوى' },
    { key: 'tcs_04', num: 4, semester: 'S1', titleFr: "Les ensembles de nombres $\\mathbb{N}, \\mathbb{Z}, \\mathbb{D}, \\mathbb{Q}, \\mathbb{R}$", titleAr: 'المجموعات IN و Z و D و Q و IR' },
    { key: 'tcs_05', num: 5, semester: 'S1', titleFr: "L'ordre dans $\\mathbb{R}$", titleAr: 'الترتيب في IR' },
    { key: 'tcs_06', num: 6, semester: 'S1', titleFr: 'La droite dans le plan', titleAr: 'المستقيم في المستوى' },
    { key: 'tcs_07', num: 7, semester: 'S1', titleFr: 'Les polynômes', titleAr: 'الحدوديات' },
    { key: 'tcs_08', num: 8, semester: 'S1', titleFr: 'Équations, inéquations et systèmes', titleAr: 'المعادلات والمتراجحات والنظمات' },
    { key: 'tcs_09', num: 9, semester: 'S2', titleFr: 'Calcul trigonométrique (Partie 1 & 2)', titleAr: 'الحساب المثلثي (الجزء 1 و 2)' },
    { key: 'tcs_10', num: 10, semester: 'S2', titleFr: 'Généralités sur les fonctions numériques', titleAr: 'عموميات حول الدوال العددية' },
    { key: 'tcs_11', num: 11, semester: 'S2', titleFr: 'Les transformations du plan', titleAr: 'التحويلات الاعتيادية في المستوى' },
    { key: 'tcs_12', num: 12, semester: 'S2', titleFr: 'Le produit scalaire dans le plan', titleAr: 'الجداء السلمي في المستوى' },
    { key: 'tcs_13', num: 13, semester: 'S2', titleFr: "Géométrie dans l'espace", titleAr: 'الهندسة الفضائية' },
    { key: 'tcs_14', num: 14, semester: 'S2', titleFr: 'Statistiques', titleAr: 'الإحصاء' },
  ],

  common_core_arts: [
    { key: 'tca_01', num: 1, semester: 'S1', titleFr: "Calcul numérique dans $\\mathbb{R}$", titleAr: 'الحساب العددي في IR' },
    { key: 'tca_02', num: 2, semester: 'S1', titleFr: "L'ordre dans $\\mathbb{R}$", titleAr: 'الترتيب في IR' },
    { key: 'tca_03', num: 3, semester: 'S1', titleFr: 'Équations, inéquations et systèmes', titleAr: 'المعادلات والمتراجحات والنظمات' },
    { key: 'tca_04', num: 4, semester: 'S2', titleFr: 'Statistiques', titleAr: 'الإحصاء' },
    { key: 'tca_05', num: 5, semester: 'S2', titleFr: 'La droite dans le plan', titleAr: 'المستقيم في المستوى' },
    { key: 'tca_06', num: 6, semester: 'S2', titleFr: 'Généralités sur les fonctions numériques', titleAr: 'عموميات حول الدوال العددية' },
    { key: 'tca_07', num: 7, semester: 'S2', titleFr: "Géométrie dans l'espace", titleAr: 'الهندسة الفضائية' },
  ],

  '1bac_sci': [
    { key: '1bsci_01', num: 1, semester: 'S1', titleFr: 'Notions de logique', titleAr: 'مبادئ في المنطق الرياضي' },
    { key: '1bsci_02', num: 2, semester: 'S1', titleFr: 'Généralités sur les fonctions numériques', titleAr: 'عموميات حول الدوال العددية' },
    { key: '1bsci_03', num: 3, semester: 'S1', titleFr: 'Le barycentre dans le plan', titleAr: 'المرجح في المستوى' },
    { key: '1bsci_04', num: 4, semester: 'S1', titleFr: 'Analytique du produit scalaire et applications', titleAr: 'تحليلية الجداء السلمي وتطبيقاته' },
    { key: '1bsci_05', num: 5, semester: 'S1', titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
    { key: '1bsci_06', num: 6, semester: 'S2', titleFr: 'Calcul trigonométrique', titleAr: 'الحساب المثلثي' },
    { key: '1bsci_07', num: 7, semester: 'S2', titleFr: 'La rotation dans le plan', titleAr: 'الدوران في المستوى' },
    { key: '1bsci_08', num: 8, semester: 'S2', titleFr: "Limite d'une fonction numérique", titleAr: 'نهاية دالة عددية' },
    { key: '1bsci_09', num: 9, semester: 'S2', titleFr: "Dérivation d'une fonction numérique", titleAr: 'اشتقاق دالة عددية' },
    { key: '1bsci_10', num: 10, semester: 'S2', titleFr: "Représentation graphique d'une fonction", titleAr: 'تمثيل دالة عددية ودراسة الدوال' },
    { key: '1bsci_11', num: 11, semester: 'S2', titleFr: "Vecteurs de l'espace & géométrie analytique", titleAr: 'متجهات الفضاء وتحليلية الفضاء' },
  ],

  '1bac_sm': [
    { key: '1bsm_01', num: 1, semester: 'S1', titleFr: 'Notions de logique', titleAr: 'مبادئ في المنطق الرياضي' },
    { key: '1bsm_02', num: 2, semester: 'S1', titleFr: 'Ensembles et applications', titleAr: 'المجموعات والتطبيقات' },
    { key: '1bsm_03', num: 3, semester: 'S1', titleFr: 'Généralités sur les fonctions numériques', titleAr: 'عموميات حول الدوال العددية' },
    { key: '1bsm_04', num: 4, semester: 'S1', titleFr: 'Le barycentre dans le plan', titleAr: 'المرجح في المستوى' },
    { key: '1bsm_05', num: 5, semester: 'S1', titleFr: 'Produit scalaire dans le plan (Étude analytique)', titleAr: 'الجداء السلمي في المستوى (الدراسة التحليلية)' },
    { key: '1bsm_06', num: 6, semester: 'S1', titleFr: 'Calcul trigonométrique', titleAr: 'الحساب المثلثي' },
    { key: '1bsm_07', num: 7, semester: 'S1', titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
    { key: '1bsm_08', num: 8, semester: 'S2', titleFr: "Limite d'une fonction numérique", titleAr: 'نهاية دالة عددية' },
    { key: '1bsm_09', num: 9, semester: 'S2', titleFr: 'La rotation dans le plan', titleAr: 'الدوران في المستوى' },
    { key: '1bsm_10', num: 10, semester: 'S2', titleFr: 'Dérivation et étude des fonctions', titleAr: 'الاشتقاق ودراسة الدوال' },
    { key: '1bsm_11', num: 11, semester: 'S2', titleFr: "Arithmétique dans $\\mathbb{Z}$", titleAr: 'الحسابيات في Z' },
    { key: '1bsm_12', num: 12, semester: 'S2', titleFr: 'Dénombrement', titleAr: 'التعداد' },
    { key: '1bsm_13', num: 13, semester: 'S2', titleFr: "Géométrie dans l'espace (Vecteurs & produit scalaire)", titleAr: 'الهندسة الفضائية وتحليلية الجداء السلمي' },
  ],

  '1bac_arts': [
    { key: '1barts_01', num: 1, semester: 'S1', titleFr: 'Notions de logique', titleAr: 'مبادئ في المنطق' },
    { key: '1barts_02', num: 2, semester: 'S1', titleFr: 'Calcul numérique (Proportionnalité, équations)', titleAr: 'الحساب العددي (التناسبية والمعادلات)' },
    { key: '1barts_03', num: 3, semester: 'S1', titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
    { key: '1barts_04', num: 4, semester: 'S2', titleFr: 'Dénombrement', titleAr: 'التعداد' },
    { key: '1barts_05', num: 5, semester: 'S2', titleFr: 'Généralités sur les fonctions & limites', titleAr: 'عموميات حول الدوال العددية والنهايات' },
    { key: '1barts_06', num: 6, semester: 'S2', titleFr: 'Dérivation et représentation graphique', titleAr: 'الاشتقاق والتمثيل المبياني للدوال' },
  ],

  '2bac_pc_svt': [
    { key: '2bpc_01', num: 1, semester: 'S1', titleFr: 'Limites et continuité', titleAr: 'النهايات والاتصال' },
    { key: '2bpc_02', num: 2, semester: 'S1', titleFr: 'Dérivation et étude des fonctions', titleAr: 'الاشتقاق ودراسة الدوال' },
    { key: '2bpc_03', num: 3, semester: 'S1', titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
    { key: '2bpc_04', num: 4, semester: 'S1', titleFr: 'Fonctions primitives', titleAr: 'الدوال الأصلية' },
    { key: '2bpc_05', num: 5, semester: 'S1', titleFr: 'Fonctions logarithmiques', titleAr: 'الدوال اللوغاريتمية' },
    { key: '2bpc_06', num: 6, semester: 'S1', titleFr: 'Nombres complexes (Partie 1)', titleAr: 'الأعداد العقدية (الجزء الأول)' },
    { key: '2bpc_07', num: 7, semester: 'S2', titleFr: 'Fonctions exponentielles', titleAr: 'الدوال الأسية' },
    { key: '2bpc_08', num: 8, semester: 'S2', titleFr: 'Calcul intégral', titleAr: 'الحساب التكاملي' },
    { key: '2bpc_09', num: 9, semester: 'S2', titleFr: 'Équations différentielles', titleAr: 'المعادلات التفاضلية' },
    { key: '2bpc_10', num: 10, semester: 'S2', titleFr: 'Nombres complexes (Partie 2)', titleAr: 'الأعداد العقدية (الجزء الثاني)' },
    { key: '2bpc_11', num: 11, semester: 'S2', titleFr: "Géométrie analytique dans l'espace", titleAr: 'الهندسة الفضائية (الجداء السلمي والمتجهي)' },
    { key: '2bpc_12', num: 12, semester: 'S2', titleFr: 'Calcul des probabilités', titleAr: 'حساب الاحتمالات' },
  ],

  '2bac_sm': [
    { key: '2bsm_01', num: 1, semester: 'S1', titleFr: 'Limites et continuité', titleAr: 'النهايات والاتصال' },
    { key: '2bsm_02', num: 2, semester: 'S1', titleFr: 'Dérivation et étude des fonctions', titleAr: 'الاشتقاق ودراسة الدوال' },
    { key: '2bsm_03', num: 3, semester: 'S1', titleFr: 'Théorème des accroissements finis & suites', titleAr: 'التزايدات المنتهية والمتتاليات العددية' },
    { key: '2bsm_04', num: 4, semester: 'S1', titleFr: 'Fonctions logarithmiques et exponentielles', titleAr: 'الدوال اللوغاريتمية والأسية' },
    { key: '2bsm_05', num: 5, semester: 'S1', titleFr: 'Fonctions primitives & Calcul intégral', titleAr: 'الدوال الأصلية والحساب التكاملي' },
    { key: '2bsm_06', num: 6, semester: 'S1', titleFr: 'Équations différentielles', titleAr: 'المعادلات التفاضلية' },
    { key: '2bsm_07', num: 7, semester: 'S2', titleFr: 'Nombres complexes', titleAr: 'الأعداد العقدية' },
    { key: '2bsm_08', num: 8, semester: 'S2', titleFr: "Arithmétique dans $\\mathbb{Z}$", titleAr: 'الحسابيات في Z' },
    { key: '2bsm_09', num: 9, semester: 'S2', titleFr: 'Structures algébriques', titleAr: 'البنيات الجبرية' },
    { key: '2bsm_10', num: 10, semester: 'S2', titleFr: 'Espaces vectoriels réels', titleAr: 'الفضاءات المتجهية الحقيقية' },
    { key: '2bsm_11', num: 11, semester: 'S2', titleFr: 'Calcul des probabilités', titleAr: 'حساب الاحتمالات' },
  ],

  '2bac_arts': [
    { key: '2barts_01', num: 1, semester: 'S1', titleFr: 'Les suites numériques', titleAr: 'المتتاليات العددية' },
    { key: '2barts_02', num: 2, semester: 'S1', titleFr: "Limite d'une fonction numérique et continuité", titleAr: 'نهاية دالة عددية والاستمرارية' },
    { key: '2barts_03', num: 3, semester: 'S2', titleFr: 'Dérivation et étude des fonctions', titleAr: 'الاشتقاق ودراسة الدوال' },
    { key: '2barts_04', num: 4, semester: 'S2', titleFr: 'Fonctions logarithmiques', titleAr: 'الدوال اللوغاريتمية' },
    { key: '2barts_05', num: 5, semester: 'S2', titleFr: 'Fonctions exponentielles', titleAr: 'الدوال الأسية' },
    { key: '2barts_06', num: 6, semester: 'S2', titleFr: 'Probabilités', titleAr: 'الاحتمالات' },
  ],
};

/**
 * Official Moroccan Ministerial Note 142-08 Periodic Devoir Milestones per Lycée Branch.
 * Each milestone sits AFTER a specific sequence of chapters (`afterChapterKey`)
 * and covers the chapters listed in `coveredChapterKeys`.
 */
export const OFFICIAL_DEVOIR_MILESTONES = {
  common_core_sci: [
    { key: 'devoir::tcs_s1_d1', num: 1, semester: 'S1', afterChapterKey: 'tcs_03', coveredChapterKeys: ['tcs_01', 'tcs_02', 'tcs_03'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::tcs_s1_d2', num: 2, semester: 'S1', afterChapterKey: 'tcs_06', coveredChapterKeys: ['tcs_04', 'tcs_05', 'tcs_06'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::tcs_s1_d3', num: 3, semester: 'S1', afterChapterKey: 'tcs_08', coveredChapterKeys: ['tcs_07', 'tcs_08'], titleFr: 'Devoir N°3 — Semestre 1', titleAr: 'الفرض الثالث — الدورة الأولى' },
    { key: 'devoir::tcs_s2_d1', num: 1, semester: 'S2', afterChapterKey: 'tcs_09', coveredChapterKeys: ['tcs_09'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::tcs_s2_d2', num: 2, semester: 'S2', afterChapterKey: 'tcs_10', coveredChapterKeys: ['tcs_10'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
    { key: 'devoir::tcs_s2_d3', num: 3, semester: 'S2', afterChapterKey: 'tcs_14', coveredChapterKeys: ['tcs_11', 'tcs_12', 'tcs_13', 'tcs_14'], titleFr: 'Devoir N°3 — Semestre 2', titleAr: 'الفرض الثالث — الدورة الثانية' },
  ],

  common_core_arts: [
    { key: 'devoir::tca_s1_d1', num: 1, semester: 'S1', afterChapterKey: 'tca_02', coveredChapterKeys: ['tca_01', 'tca_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::tca_s1_d2', num: 2, semester: 'S1', afterChapterKey: 'tca_03', coveredChapterKeys: ['tca_02', 'tca_03'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::tca_s2_d1', num: 1, semester: 'S2', afterChapterKey: 'tca_05', coveredChapterKeys: ['tca_04', 'tca_05'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::tca_s2_d2', num: 2, semester: 'S2', afterChapterKey: 'tca_07', coveredChapterKeys: ['tca_06', 'tca_07'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
  ],

  '1bac_sci': [
    { key: 'devoir::1bsci_s1_d1', num: 1, semester: 'S1', afterChapterKey: '1bsci_02', coveredChapterKeys: ['1bsci_01', '1bsci_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::1bsci_s1_d2', num: 2, semester: 'S1', afterChapterKey: '1bsci_04', coveredChapterKeys: ['1bsci_03', '1bsci_04'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::1bsci_s1_d3', num: 3, semester: 'S1', afterChapterKey: '1bsci_05', coveredChapterKeys: ['1bsci_04', '1bsci_05'], titleFr: 'Devoir N°3 — Semestre 1', titleAr: 'الفرض الثالث — الدورة الأولى' },
    { key: 'devoir::1bsci_s2_d1', num: 1, semester: 'S2', afterChapterKey: '1bsci_08', coveredChapterKeys: ['1bsci_06', '1bsci_07', '1bsci_08'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::1bsci_s2_d2', num: 2, semester: 'S2', afterChapterKey: '1bsci_09', coveredChapterKeys: ['1bsci_08', '1bsci_09'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
    { key: 'devoir::1bsci_s2_d3', num: 3, semester: 'S2', afterChapterKey: '1bsci_11', coveredChapterKeys: ['1bsci_10', '1bsci_11'], titleFr: 'Devoir N°3 — Semestre 2', titleAr: 'الفرض الثالث — الدورة الثانية' },
  ],

  '1bac_sm': [
    { key: 'devoir::1bsm_s1_d1', num: 1, semester: 'S1', afterChapterKey: '1bsm_02', coveredChapterKeys: ['1bsm_01', '1bsm_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::1bsm_s1_d2', num: 2, semester: 'S1', afterChapterKey: '1bsm_05', coveredChapterKeys: ['1bsm_03', '1bsm_04', '1bsm_05'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::1bsm_s1_d3', num: 3, semester: 'S1', afterChapterKey: '1bsm_07', coveredChapterKeys: ['1bsm_06', '1bsm_07'], titleFr: 'Devoir N°3 — Semestre 1', titleAr: 'الفرض الثالث — الدورة الأولى' },
    { key: 'devoir::1bsm_s2_d1', num: 1, semester: 'S2', afterChapterKey: '1bsm_09', coveredChapterKeys: ['1bsm_08', '1bsm_09'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::1bsm_s2_d2', num: 2, semester: 'S2', afterChapterKey: '1bsm_11', coveredChapterKeys: ['1bsm_10', '1bsm_11'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
    { key: 'devoir::1bsm_s2_d3', num: 3, semester: 'S2', afterChapterKey: '1bsm_13', coveredChapterKeys: ['1bsm_12', '1bsm_13'], titleFr: 'Devoir N°3 — Semestre 2', titleAr: 'الفرض الثالث — الدورة الثانية' },
  ],

  '1bac_arts': [
    { key: 'devoir::1barts_s1_d1', num: 1, semester: 'S1', afterChapterKey: '1barts_02', coveredChapterKeys: ['1barts_01', '1barts_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::1barts_s1_d2', num: 2, semester: 'S1', afterChapterKey: '1barts_03', coveredChapterKeys: ['1barts_02', '1barts_03'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::1barts_s2_d1', num: 1, semester: 'S2', afterChapterKey: '1barts_05', coveredChapterKeys: ['1barts_04', '1barts_05'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::1barts_s2_d2', num: 2, semester: 'S2', afterChapterKey: '1barts_06', coveredChapterKeys: ['1barts_05', '1barts_06'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
  ],

  '2bac_pc_svt': [
    { key: 'devoir::2bpc_s1_d1', num: 1, semester: 'S1', afterChapterKey: '2bpc_02', coveredChapterKeys: ['2bpc_01', '2bpc_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::2bpc_s1_d2', num: 2, semester: 'S1', afterChapterKey: '2bpc_04', coveredChapterKeys: ['2bpc_02', '2bpc_03', '2bpc_04'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::2bpc_s1_d3', num: 3, semester: 'S1', afterChapterKey: '2bpc_06', coveredChapterKeys: ['2bpc_05', '2bpc_06'], titleFr: 'Devoir N°3 — Semestre 1', titleAr: 'الفرض الثالث — الدورة الأولى' },
    { key: 'devoir::2bpc_s2_d1', num: 1, semester: 'S2', afterChapterKey: '2bpc_09', coveredChapterKeys: ['2bpc_07', '2bpc_08', '2bpc_09'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::2bpc_s2_d2', num: 2, semester: 'S2', afterChapterKey: '2bpc_11', coveredChapterKeys: ['2bpc_08', '2bpc_10', '2bpc_11'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
    { key: 'devoir::2bpc_s2_d3', num: 3, semester: 'S2', afterChapterKey: '2bpc_12', coveredChapterKeys: ['2bpc_11', '2bpc_12'], titleFr: 'Devoir N°3 — Semestre 2', titleAr: 'الفرض الثالث — الدورة الثانية' },
  ],

  '2bac_sm': [
    { key: 'devoir::2bsm_s1_d1', num: 1, semester: 'S1', afterChapterKey: '2bsm_02', coveredChapterKeys: ['2bsm_01', '2bsm_02'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::2bsm_s1_d2', num: 2, semester: 'S1', afterChapterKey: '2bsm_03', coveredChapterKeys: ['2bsm_02', '2bsm_03'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::2bsm_s1_d3', num: 3, semester: 'S1', afterChapterKey: '2bsm_04', coveredChapterKeys: ['2bsm_04'], titleFr: 'Devoir N°3 — Semestre 1', titleAr: 'الفرض الثالث — الدورة الأولى' },
    { key: 'devoir::2bsm_s1_d4', num: 4, semester: 'S1', afterChapterKey: '2bsm_06', coveredChapterKeys: ['2bsm_05', '2bsm_06'], titleFr: 'Devoir N°4 — Semestre 1', titleAr: 'الفرض الرابع — الدورة الأولى' },
    { key: 'devoir::2bsm_s2_d1', num: 1, semester: 'S2', afterChapterKey: '2bsm_07', coveredChapterKeys: ['2bsm_07'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::2bsm_s2_d2', num: 2, semester: 'S2', afterChapterKey: '2bsm_08', coveredChapterKeys: ['2bsm_08'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
    { key: 'devoir::2bsm_s2_d3', num: 3, semester: 'S2', afterChapterKey: '2bsm_10', coveredChapterKeys: ['2bsm_09', '2bsm_10'], titleFr: 'Devoir N°3 — Semestre 2', titleAr: 'الفرض الثالث — الدورة الثانية' },
    { key: 'devoir::2bsm_s2_d4', num: 4, semester: 'S2', afterChapterKey: '2bsm_11', coveredChapterKeys: ['2bsm_10', '2bsm_11'], titleFr: 'Devoir N°4 — Semestre 2', titleAr: 'الفرض الرابع — الدورة الثانية' },
  ],

  '2bac_arts': [
    { key: 'devoir::2barts_s1_d1', num: 1, semester: 'S1', afterChapterKey: '2barts_01', coveredChapterKeys: ['2barts_01'], titleFr: 'Devoir N°1 — Semestre 1', titleAr: 'الفرض الأول — الدورة الأولى' },
    { key: 'devoir::2barts_s1_d2', num: 2, semester: 'S1', afterChapterKey: '2barts_02', coveredChapterKeys: ['2barts_01', '2barts_02'], titleFr: 'Devoir N°2 — Semestre 1', titleAr: 'الفرض الثاني — الدورة الأولى' },
    { key: 'devoir::2barts_s2_d1', num: 1, semester: 'S2', afterChapterKey: '2barts_04', coveredChapterKeys: ['2barts_03', '2barts_04'], titleFr: 'Devoir N°1 — Semestre 2', titleAr: 'الفرض الأول — الدورة الثانية' },
    { key: 'devoir::2barts_s2_d2', num: 2, semester: 'S2', afterChapterKey: '2barts_06', coveredChapterKeys: ['2barts_05', '2barts_06'], titleFr: 'Devoir N°2 — Semestre 2', titleAr: 'الفرض الثاني — الدورة الثانية' },
  ],
};

export function isDevoirMilestoneKey(key) {
  return Boolean(key && String(key).startsWith('devoir::'));
}

export function isDevoirCategory(category, docType = '') {
  const cat = String(category || '').toLowerCase().trim();
  if (cat === 'devoir' || cat === 'devoir_ds' || cat === 'devoir_dm') return true;
  const dt = String(docType || '').toLowerCase().trim();
  return ['homework', 'devoir', 'devoir_prime', 'devoir_maison', 'devoir_libre', 'national', 'concours'].includes(dt);
}

/**
 * Classifies a devoir item into 'dm' (Devoir à la maison / فرض منزلي) or 'ds' (Devoir surveillé / فرض محروس).
 */
export function resolveDevoirKind(item) {
  if (!item) return 'ds';
  const cat = String(item.category || '').toLowerCase().trim();
  if (cat === 'devoir_dm') return 'dm';
  if (cat === 'devoir_ds') return 'ds';
  const dt = String(item.docType || '').toLowerCase().trim();
  if (dt === 'devoir_maison' || dt === 'devoir_libre') return 'dm';
  if (dt === 'devoir_prime') return 'ds';
  const hay = `${item.customTitle || ''} ${item.title || ''} ${item.originalTitle || ''} ${item.customBadge || ''}`.toLowerCase();
  if (/(منزلي|devoir\s*(à|a)\s*la\s*maison|devoir\s*libre|\bdm\s*\d*\b|\bdl\s*\d*\b|maison)/i.test(hay)) {
    return 'dm';
  }
  return 'ds';
}

export function getDevoirMilestonesForLevel(levelId) {
  const list = OFFICIAL_DEVOIR_MILESTONES[levelId] || [];
  return list.map(m => ({ ...m, level: levelId, isDevoirMilestone: true }));
}

/**
 * Backward-compatibility helper: if a devoir was previously assigned to a chapterKey (e.g. `2bpc_03`),
 * route it seamlessly to the official devoir milestone covering that chapter.
 */
export function findMilestoneForLegacyChapter(levelId, chapterKey) {
  if (!chapterKey) return null;
  const milestones = getDevoirMilestonesForLevel(levelId);
  if (milestones.length === 0) return null;
  const exactAfter = milestones.find(m => m.afterChapterKey === chapterKey);
  if (exactAfter) return exactAfter;
  const covering = milestones.find(m => Array.isArray(m.coveredChapterKeys) && m.coveredChapterKeys.includes(chapterKey));
  return covering || null;
}

/**
 * Merges base official Moroccan syllabus for a level with optional admin custom chapters from DB.
 */
export function getSyllabusForLevel(levelId, customChapters = []) {
  const base = OFFICIAL_MOROCCAN_SYLLABUS[levelId] || [];
  const customForLevel = (customChapters || []).filter(c => c && c.level === levelId);
  if (customForLevel.length === 0) return base;

  const mergedMap = new Map(base.map(c => [c.key, { ...c }]));
  for (const c of customForLevel) {
    if (!c.key) continue;
    mergedMap.set(c.key, {
      ...mergedMap.get(c.key),
      ...c,
      num: Number(c.num) || mergedMap.get(c.key)?.num || 99,
      semester: c.semester || 'S1',
    });
  }
  return Array.from(mergedMap.values()).sort((a, b) => (a.num - b.num) || String(a.key).localeCompare(String(b.key)));
}

/**
 * Builds the interleaved official timeline of Chapters + Devoir Milestones
 * so each Devoir Milestone appears right after its group of chapters.
 */
export function buildSyllabusTimeline(levelId, customChapters = []) {
  const chapters = getSyllabusForLevel(levelId, customChapters);
  const milestones = getDevoirMilestonesForLevel(levelId);
  const byAfter = new Map();
  const placed = new Set();

  for (const m of milestones) {
    const arr = byAfter.get(m.afterChapterKey) || [];
    arr.push(m);
    byAfter.set(m.afterChapterKey, arr);
  }

  const timeline = [];
  for (const ch of chapters) {
    timeline.push({ kind: 'chapter', ...ch });
    const afterList = byAfter.get(ch.key);
    if (afterList) {
      for (const m of afterList) {
        timeline.push({ kind: 'devoir', ...m });
        placed.add(m.key);
      }
    }
  }

  // Append any remaining milestones whose afterChapterKey wasn't present
  for (const m of milestones) {
    if (!placed.has(m.key)) {
      timeline.push({ kind: 'devoir', ...m });
    }
  }

  return timeline;
}
