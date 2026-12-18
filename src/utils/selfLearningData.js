// src/utils/selfLearningData.js
// Référentiel académique multi-parcours & moteur d'impression PDF Pro (KaTeX 0.19.1)
// pour l'espace Auto-Formation du Professeur.

import { openHtmlPrintWindow } from './levelHelpers.js';
import { getInstitutionProfile } from './generateClassDocumentsPDF.js';

export const SL_CURRICULA = {
  S1: {
    track: 'Licence MA',
    label: 'Semestre 1 — Tronc Commun (Licence)',
    shortLabel: 'S1 · Tronc Commun',
    modules: [
      {
        id: 'S1_analyse1',
        name: 'Analyse 1',
        topics: [
          'Logique mathématique et raisonnement',
          'Nombres réels — Construction et propriétés',
          'Suites numériques — Convergence et divergence',
          'Limites et continuité des fonctions',
          "Dérivation et règle de L'Hôpital",
          'Étude de fonctions et représentation graphique',
          'Formules de Taylor et Maclaurin',
          'Développements limités — Applications',
        ],
      },
      {
        id: 'S1_algebre1',
        name: 'Algèbre 1',
        topics: [
          'Logique et théorie des ensembles',
          "Relations d'équivalence et d'ordre",
          'Applications (injection, surjection, bijection)',
          'Arithmétique dans Z (PGCD, PPCM, Bézout, Gauss)',
          'Congruences et arithmétique modulaire',
          'Nombres complexes — Forme algébrique et trigonométrique',
          'Polynômes — Divisibilité et racines',
          'Fractions rationnelles — Décomposition en éléments simples',
        ],
      },
      {
        id: 'S1_algo1',
        name: 'Algorithmique & Programmation 1',
        topics: [
          'Introduction aux algorithmes et à la complexité',
          'Structures de contrôle (conditions, boucles)',
          'Tableaux et matrices',
          'Fonctions et récursivité',
          'Tri et recherche (tri bulle, insertion, sélection, fusion)',
        ],
      },
    ],
  },

  S2: {
    track: 'Licence MA',
    label: 'Semestre 2 — Tronc Commun (Licence)',
    shortLabel: 'S2 · Tronc Commun',
    modules: [
      {
        id: 'S2_analyse2',
        name: 'Analyse 2',
        topics: [
          'Intégration de Riemann — Définition et propriétés',
          'Primitives et théorème fondamental du calcul intégral',
          'Intégration par parties et changement de variable',
          'Intégrales des fractions rationnelles et trigonométriques',
          'Intégrales impropres (convergence, critères)',
          'Séries numériques — Critères de convergence',
          'Séries alternées et absolument convergentes',
        ],
      },
      {
        id: 'S2_algebre2',
        name: 'Algèbre 2 — Algèbre Linéaire',
        topics: [
          'Espaces vectoriels — Définition et exemples',
          'Sous-espaces vectoriels et sommes directes',
          'Familles libres, génératrices, bases et dimension',
          'Applications linéaires — Noyau, image et théorème du rang',
          'Matrices — Opérations, rang et inversibilité',
          'Déterminants — Calcul et propriétés',
          'Systèmes linéaires — Méthode de Gauss-Jordan',
          'Valeurs propres, vecteurs propres et diagonalisation',
          'Trigonalisation et théorème de Cayley-Hamilton',
        ],
      },
      {
        id: 'S2_proba1',
        name: 'Probabilités & Statistiques 1',
        topics: [
          'Espaces de probabilité — Axiomes de Kolmogorov',
          'Probabilité conditionnelle — Théorème de Bayes',
          'Variables aléatoires discrètes',
          'Lois classiques : Bernoulli, binomiale, de Poisson',
          'Variables aléatoires continues — Loi uniforme, exponentielle',
          'Loi normale (Gauss) et centrage réduction',
          'Espérance, variance et inégalité de Bienaymé-Tchebychev',
        ],
      },
    ],
  },

  S3: {
    track: 'Licence MA',
    label: 'Semestre 3 — Spécialisation (Licence)',
    shortLabel: 'S3 · Spécialisation',
    modules: [
      {
        id: 'S3_analyse3',
        name: 'Analyse 3',
        topics: [
          'Séries de fonctions — Convergence simple et uniforme',
          'Séries entières — Rayon de convergence',
          'Séries de Fourier — Coefficients et convergence',
          'Transformée de Fourier — Propriétés et applications',
          'Équations différentielles du 1er ordre',
          'Équations différentielles linéaires du 2nd ordre à coefficients constants',
          "Systèmes d'équations différentielles",
        ],
      },
      {
        id: 'S3_analyse_num1',
        name: 'Analyse Numérique 1',
        topics: [
          "Erreurs d'arrondi et arithmétique flottante",
          "Résolution d'équations non linéaires (Dichotomie, Newton, Sécante)",
          'Interpolation polynomiale — Lagrange et Newton',
          'Interpolation par splines cubiques',
          'Intégration numérique — Rectangles, trapèzes, Simpson',
          'Formules de quadrature de Gauss',
          'Résolution de systèmes linéaires — Décomposition LU et Cholesky',
          'Méthodes itératives (Jacobi, Gauss-Seidel)',
        ],
      },
      {
        id: 'S3_proba2',
        name: 'Probabilités & Statistiques 2',
        topics: [
          'Vecteurs aléatoires — Lois jointes et marginales',
          'Covariance et corrélation',
          'Lois conditionnelles et espérance conditionnelle',
          'Fonctions génératrices et transformées de Laplace',
          'Loi des grands nombres et théorème central limite',
          'Estimation ponctuelle — Maximum de vraisemblance',
          'Intervalles de confiance',
          "Tests d'hypothèses paramétriques",
        ],
      },
      {
        id: 'S3_structures',
        name: 'Structures Algébriques',
        topics: [
          'Groupes — Définition, sous-groupes, quotients',
          'Théorème de Lagrange et groupes cycliques',
          'Homomorphismes et isomorphismes de groupes',
          'Anneaux et idéaux',
          'Anneaux factoriels et euclidiens',
          'Corps — Extensions algébriques',
        ],
      },
    ],
  },

  S4: {
    track: 'Licence MA',
    label: 'Semestre 4 — Spécialisation (Licence)',
    shortLabel: 'S4 · Spécialisation',
    modules: [
      {
        id: 'S4_analyse4',
        name: 'Analyse 4 — Variables Complexes',
        topics: [
          'Fonctions holomorphes et équations de Cauchy-Riemann',
          'Séries de Laurent',
          'Intégration dans le plan complexe',
          'Théorème de Cauchy et ses conséquences',
          "Pôles et résidus — Calcul d'intégrales réelles",
          'Transformée de Laplace — Définition et propriétés',
          'Transformée de Laplace inverse',
        ],
      },
      {
        id: 'S4_analyse_num2',
        name: 'Analyse Numérique 2',
        topics: [
          'Valeurs propres — Méthode de la puissance itérée',
          'Méthode de Householder et QR',
          "Résolution d'EDO — Méthodes d'Euler",
          'Méthodes de Runge-Kutta (RK2, RK4)',
          'Méthodes multi-pas (Adams-Bashforth)',
          'Analyse de stabilité des schémas numériques',
        ],
      },
      {
        id: 'S4_ro1',
        name: 'Recherche Opérationnelle 1',
        topics: [
          'Introduction à la programmation linéaire',
          "Modélisation des problèmes d'optimisation",
          'Méthode du simplexe — Phase 1 et Phase 2',
          'Dualité — Théorème des écarts complémentaires',
          'Analyse de sensibilité',
          "Problème de transport et d'affectation",
        ],
      },
      {
        id: 'S4_topologie',
        name: 'Topologie',
        topics: [
          'Espaces métriques — Définitions et exemples',
          'Ouverts, fermés, adhérence, intérieur',
          'Continuité et caractérisations dans les espaces métriques',
          'Compacité — Théorème de Bolzano-Weierstrass et Heine-Borel',
          'Connexité et connexité par arcs',
          'Espaces complets et théorème du point fixe de Banach',
        ],
      },
    ],
  },

  S5: {
    track: 'Licence MA',
    label: 'Semestre 5 — Avancé (Licence)',
    shortLabel: 'S5 · Avancé',
    modules: [
      {
        id: 'S5_optimisation',
        name: 'Optimisation',
        topics: [
          "Optimisation sans contraintes — Conditions d'optimalité",
          'Méthodes de descente — Gradient, gradient conjugué',
          'Méthode de Newton et quasi-Newton (BFGS)',
          'Optimisation sous contraintes — Conditions KKT',
          'Méthode des multiplicateurs de Lagrange',
          'Programmation quadratique et pénalisation',
        ],
      },
      {
        id: 'S5_edp',
        name: 'Équations aux Dérivées Partielles (EDP)',
        topics: [
          'Classification des EDP (elliptiques, paraboliques, hyperboliques)',
          'Équation de la chaleur — Séparation des variables',
          'Équation des ondes',
          'Équation de Laplace et de Poisson',
          'Conditions aux limites (Dirichlet, Neumann, Robin)',
          'Méthode des différences finies pour les EDP',
        ],
      },
      {
        id: 'S5_ro2',
        name: 'Recherche Opérationnelle 2',
        topics: [
          'Théorie des graphes — Parcours BFS et DFS',
          'Arbres couvrants minimaux (Kruskal, Prim)',
          'Plus courts chemins (Dijkstra, Bellman-Ford, Floyd-Warshall)',
          'Flots dans les réseaux — Algorithme de Ford-Fulkerson',
          "Problèmes d'ordonnancement (PERT, CPM)",
          'Programmation dynamique — Principe de Bellman',
        ],
      },
      {
        id: 'S5_stats_multivariees',
        name: 'Statistiques Multivariées',
        topics: [
          'Analyse en Composantes Principales (ACP)',
          'Analyse Factorielle des Correspondances (AFC)',
          'Analyse Discriminante Linéaire (ADL)',
          'Régression linéaire multiple — MCO et diagnostic',
          'Régression logistique',
          'Séries temporelles — Modèles ARMA/ARIMA',
        ],
      },
    ],
  },

  S6: {
    track: 'Licence MA',
    label: 'Semestre 6 — Avancé (Licence)',
    shortLabel: 'S6 · Avancé',
    modules: [
      {
        id: 'S6_machine_learning',
        name: 'Machine Learning & IA',
        topics: [
          'Apprentissage supervisé — K-NN, arbres de décision',
          'Machines à vecteurs de support (SVM)',
          'Réseaux de neurones — Perceptron et rétropropagation',
          'Apprentissage non supervisé — K-means, DBSCAN',
          'Validation croisée et compromis biais-variance',
          'Régularisation (Ridge L2, Lasso L1)',
        ],
      },
      {
        id: 'S6_calcul_stochastique',
        name: 'Calcul Stochastique',
        topics: [
          'Chaînes de Markov à temps discret — Ergodicité',
          'Processus de Poisson',
          'Mouvement Brownien — Propriétés',
          'Intégrale de Itô et lemme de Itô',
          'Équations différentielles stochastiques (EDS)',
        ],
      },
      {
        id: 'S6_analyse_fonctionnelle',
        name: 'Analyse Fonctionnelle',
        topics: [
          'Espaces normés et de Banach',
          'Espaces de Hilbert — Bases hilbertiennes et projection orthogonale',
          'Opérateurs linéaires bornés',
          'Théorème de Hahn-Banach',
          "Théorème du graphe fermé et de l'application ouverte",
          'Opérateurs compacts et théorie spectrale',
          'Distributions et espaces de Sobolev',
        ],
      },
    ],
  },

  PREP: {
    track: 'CRMEF & Agrégation',
    label: 'Prépa MPSI/MP · CRMEF · Agrégation',
    shortLabel: 'CRMEF & Agrégation',
    modules: [
      {
        id: 'PREP_algebre_av',
        name: 'Algèbre Générale & Bilinéaire',
        topics: [
          'Réduction des endomorphismes — Dunford et Jordan',
          'Espaces euclidiens et hermitiens — Endomorphismes orthogonaux',
          'Formes quadratiques et loi d’inertie de Sylvester',
          'Groupes symétriques, actions de groupes et théorèmes de Sylow',
          'Polynômes irréductibles et critères (Eisenstein)',
        ],
      },
      {
        id: 'PREP_analyse_av',
        name: 'Analyse Approfondie & Calcul Différentiel',
        topics: [
          'Intégrales à paramètres — Continuité et dérivabilité sous le signe ∫',
          'Théorèmes de convergence (TCD de Lebesgue, Beppo-Levi)',
          'Calcul différentiel dans ℝⁿ — Inversion locale et fonctions implicites',
          'Théorème de Cauchy-Lipschitz pour les EDO',
          "Théorème de Stone-Weierstrass et d'Ascoli",
        ],
      },
    ],
  },

  LYCEE: {
    track: 'Didactique & Lycée BIOF',
    label: 'Didactique · 2ème Bac SM/PC · Concours',
    shortLabel: 'Lycée & Didactique',
    modules: [
      {
        id: 'LYCEE_didactique',
        name: 'Didactique des Mathématiques (Maroc)',
        topics: [
          'Transposition didactique et situations-problèmes (Brousseau)',
          'Gestion des erreurs fréquentes en Analyse au Lycée BIOF',
          'Enseignement du raisonnement logique et de la récurrence',
          'Évaluation diagnostique et remédiation ciblée',
          'Usage pédagogique de GeoGebra et des outils numériques',
        ],
      },
      {
        id: 'LYCEE_concours',
        name: 'Problèmes d’Excellence (2ème Bac SM / CNC / ENSA)',
        topics: [
          'Inégalités classiques (Cauchy-Schwarz, Jensen, AM-GM) et astuces',
          'Suites récurrentes complexes (un+1 = f(un)) et théorème du point fixe',
          'Équations fonctionnelles et théorème de Darboux / Rolle généralisé',
          'Arithmétique avancée (Fermat, Euler, restes chinois)',
          'Géométrie complexe — Transformations planes et similitudes',
        ],
      },
    ],
  },
};

export function makeTopicKey(cycle, moduleName, topic) {
  return `${cycle || ''}::${moduleName || ''}::${topic || ''}`.toLowerCase().trim();
}

/**
 * Exporte n'importe quelle ressource Auto-Formation (Résumé, Série TD, Quiz, Coach)
 * au format HTML/PDF haute qualité avec KaTeX 0.19.1 et en-tête académique.
 */
export function openSelfLearningPrintWindow({
  docTypeLabel = 'DOCUMENT DE FORMATION',
  title = '',
  moduleName = '',
  cycleLabel = '',
  subtitle = '',
  bodyHtml = '',
  accentColor = '#004475',
}) {
  const profile = getInstitutionProfile();
  const safeEsc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const html = `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <title>${safeEsc(title || 'Auto-Formation')} — ${safeEsc(moduleName)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 13mm 14mm 13mm;
      @bottom-left {
        content: "Auto-Formation • ${safeEsc(profile.teacher)}";
        font-family: 'Inter', sans-serif;
        font-size: 8pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " / " counter(pages);
        font-family: 'Inter', sans-serif;
        font-size: 8pt;
        font-weight: 700;
        color: ${accentColor};
      }
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: #0f172a;
      font-family: 'STIX Two Text', 'Georgia', serif;
      font-size: 10.6pt;
      line-height: 1.68;
    }
    #slToolbar {
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #0f172a;
      color: #f8fafc;
      padding: 9px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-family: 'Inter', sans-serif;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
    }
    .sl-print-btn {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 7px 16px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      font-family: inherit;
    }
    #slSheet {
      width: 210mm;
      max-width: calc(100% - 24px);
      margin: 14px auto 28px;
      background: #ffffff;
      padding: 13mm 14mm;
      border-radius: 6px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
    }
    @media print {
      body { background: #ffffff !important; }
      #slToolbar { display: none !important; }
      #slSheet { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
    }
    .sl-header {
      border: 1.5px solid ${accentColor};
      border-top: 4px solid ${accentColor};
      border-radius: 7px;
      padding: 12px 16px;
      background: linear-gradient(180deg, #ffffff 0%, #f8fbff 100%);
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .sl-badge {
      display: inline-block;
      font-family: 'Inter', sans-serif;
      font-size: 8pt;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: ${accentColor};
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      padding: 2px 10px;
      border-radius: 999px;
      margin-bottom: 5px;
    }
    .sl-title {
      margin: 0;
      font-size: 16pt;
      font-weight: 700;
      color: #004475;
      line-height: 1.25;
    }
    .sl-meta {
      margin-top: 4px;
      font-family: 'Inter', sans-serif;
      font-size: 8.8pt;
      color: #475569;
      font-weight: 500;
    }
    .sl-meta-right {
      text-align: right;
      font-family: 'Inter', sans-serif;
      font-size: 8.5pt;
      color: #334155;
      line-height: 1.5;
      flex-shrink: 0;
    }
    .sl-body h1, .sl-body h2 {
      font-family: 'Inter', sans-serif;
      font-size: 12pt;
      font-weight: 800;
      color: #004475;
      background: #f0f9ff;
      border-left: 4px solid ${accentColor};
      padding: 5px 10px;
      border-radius: 0 5px 5px 0;
      margin: 18px 0 9px;
      break-after: avoid;
    }
    .sl-body h3 {
      font-family: 'Inter', sans-serif;
      font-size: 10.6pt;
      font-weight: 700;
      color: #0369a1;
      margin: 12px 0 6px;
      break-after: avoid;
    }
    .sl-body p { margin: 6px 0; }
    .sl-body ul, .sl-body ol { padding-left: 1.5rem; margin: 6px 0; }
    .sl-body li { margin: 4px 0; }
    .sl-body hr { border: none; border-top: 1px dashed #cbd5e1; margin: 16px 0; }
    .sl-body blockquote {
      margin: 10px 0;
      padding: 8px 12px;
      background: #fffbeb;
      border-left: 3.5px solid #d97706;
      border-radius: 4px;
    }
    .sl-ex-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      margin-bottom: 14px;
      overflow: hidden;
      break-inside: auto;
    }
    .sl-ex-head {
      background: #f8fafc;
      border-bottom: 1px solid #cbd5e1;
      padding: 6px 12px;
      font-family: 'Inter', sans-serif;
      font-weight: 800;
      color: #004475;
      font-size: 10.5pt;
      break-after: avoid;
    }
    .sl-ex-body { padding: 10px 13px; }
    .sl-ex-hint {
      background: #fffbeb;
      border-top: 1px dashed #fcd34d;
      padding: 8px 13px;
      font-size: 9.8pt;
    }
    .sl-ex-sol {
      background: #f8fafc;
      border-top: 1.5px solid #059669;
      padding: 10px 13px;
    }
    /* KaTeX 0.19.1 exact box-sizing & sizing integrity */
    .katex, .katex *, .katex *::before, *::after {
      box-sizing: content-box !important;
    }
    .katex {
      font-size: 1.03em;
      line-height: 1.2 !important;
      font-family: KaTeX_Main, 'STIX Two Text', serif;
      direction: ltr !important;
    }
    .katex .katex-base, .katex .base {
      display: inline-block;
      white-space: nowrap;
    }
    .katex-display {
      overflow-x: auto;
      margin: 0.7em 0;
    }
  </style>
</head>
<body>
  <div id="slToolbar">
    <strong style="font-size: 12.5px;">Aperçu PDF — ${safeEsc(title)}</strong>
    <button type="button" class="sl-print-btn" onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  </div>
  <div id="slSheet">
    <header class="sl-header">
      <div>
        <div class="sl-badge">${safeEsc(docTypeLabel)}</div>
        <h1 class="sl-title">${safeEsc(title)}</h1>
        <div class="sl-meta">${safeEsc(moduleName)}${cycleLabel ? ` · ${safeEsc(cycleLabel)}` : ''}${subtitle ? ` · ${safeEsc(subtitle)}` : ''}</div>
      </div>
      <div class="sl-meta-right">
        <div><strong>Professeur :</strong> ${safeEsc(profile.teacher)}</div>
        <div><strong>Établissement :</strong> ${safeEsc(profile.school)}</div>
        <div><strong>Année :</strong> ${safeEsc(profile.academicYear)}</div>
      </div>
    </header>
    <main class="sl-body">
      ${bodyHtml}
    </main>
  </div>
</body>
</html>`;

  return openHtmlPrintWindow(html, {
    fallbackAlert: 'Veuillez autoriser les fenêtres pop-up pour afficher et imprimer ce document.',
    autoPrint: false,
  });
}
