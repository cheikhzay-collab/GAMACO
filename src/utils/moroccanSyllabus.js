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
