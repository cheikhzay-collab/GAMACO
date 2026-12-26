// src/utils/selfLearningData.js
// Référentiel académique multi-parcours & moteur d'impression PDF Pro (KaTeX 0.19.1)
// pour l'espace Auto-Formation du Professeur.

import katexCss from './katexInlineCss.js';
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
 * Résout de manière déterministe le parcours, module et sujet depuis un contexte
 * (supporte `cycle` et `semester`, ainsi que `moduleId` ou `moduleName`).
 */
export function resolveSelfLearningContext(ctx) {
  const rawCycle = ctx?.cycle || ctx?.semester || 'S1';
  const cycleKey = SL_CURRICULA[rawCycle] ? rawCycle : 'S1';
  const mods = SL_CURRICULA[cycleKey]?.modules || [];
  const mod =
    mods.find((m) => m.id === ctx?.moduleId) ||
    mods.find((m) => m.name === ctx?.moduleName) ||
    mods[0];
  const requestedTopic = String(ctx?.topic || '').trim();
  const isCustomTopic = Boolean(
    requestedTopic && mod?.topics?.length && !mod.topics.includes(requestedTopic)
  );
  return {
    cycleKey,
    moduleId: mod?.id || '',
    moduleName: mod?.name || '',
    topic: requestedTopic || mod?.topics?.[0] || '',
    isCustomTopic,
  };
}

/**
 * Détecte les encadrés pédagogiques dans les blockquotes HTML (Définition, Théorème, Piège, Méthode...)
 * et leur attribue des styles LaTeX tcolorbox dédiés.
 */
function enhanceSelfLearningBodyHtml(rawHtml = '') {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  return rawHtml.replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (full, inner) => {
    const plain = inner.replace(/<[^>]+>/g, '').trim();
    let cls = 'sl-callout-note';
    if (/^(définition|axiome|notation)\b/i.test(plain)) cls = 'sl-callout-def';
    else if (/^(théorème|proposition|corollaire|lemme|propriété)\b/i.test(plain)) cls = 'sl-callout-thm';
    else if (/^(méthode|astuce|stratégie|exemple|idée|conclusion|résultat)\b/i.test(plain)) cls = 'sl-callout-met';
    else if (/^(piège|attention|contre-exemple|erreur|remarque importante)\b/i.test(plain)) cls = 'sl-callout-warn';
    else if (/^(passerelle|biof|didactique|transposition)\b/i.test(plain)) cls = 'sl-callout-biof';
    return `<blockquote class="sl-callout ${cls}">${inner}</blockquote>`;
  });
}

/**
 * Exporte n'importe quelle ressource Auto-Formation (Résumé, Série TD, Quiz, Coach)
 * au format HTML/PDF haute qualité type LaTeX/tcolorbox avec KaTeX 0.19.1,
 * barre d'impression interactive (1/2 colonnes, zoom, solutions/indices) et en-tête académique.
 */
export function openSelfLearningPrintWindow({
  docTypeLabel = 'DOCUMENT DE FORMATION',
  title = '',
  moduleName = '',
  cycleLabel = '',
  subtitle = '',
  bodyHtml = '',
  accentColor = '#1e3a8a',
  hasToggleableSolutions = false,
  initialShowSolutions = true,
  solutionToggleLabels = ['Avec Corrigé', 'Sans Corrigé'],
  hasToggleableHints = false,
  initialShowHints = true,
  hasPageBreakToggle = false,
  initialPageBreaks = true,
}) {
  const profile = getInstitutionProfile();
  const safeEsc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const todayStr = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const embeddedKatexCss = String(katexCss || '').replace(
    /url\((['"]?)fonts\//g,
    'url($1https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/fonts/'
  );

  const enhancedBodyHtml = enhanceSelfLearningBodyHtml(bodyHtml);
  const bodyInitClasses = [
    hasToggleableSolutions && !initialShowSolutions ? 'hide-solutions' : '',
    hasToggleableHints && !initialShowHints ? 'hide-hints' : '',
    hasPageBreakToggle && initialPageBreaks ? 'dossier-breaks' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const html = `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <title>${safeEsc(title || 'Auto-Formation')} — ${safeEsc(moduleName)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/katex.min.css">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=STIX+Two+Text:ital,wght@0,400;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <style>${embeddedKatexCss}</style>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 13mm 15mm 13mm;
      @top-left {
        content: "${safeEsc(moduleName || 'Auto-Formation')}";
        font-family: 'Inter', sans-serif;
        font-size: 7.5pt;
        font-weight: 700;
        color: #64748b;
      }
      @top-right {
        content: "${safeEsc(title)}";
        font-family: 'Inter', sans-serif;
        font-size: 7.5pt;
        color: #64748b;
      }
      @bottom-left {
        content: "Auto-Formation • ${safeEsc(profile.teacher)}${profile.school ? ` • ${safeEsc(profile.school)}` : ''}";
        font-family: 'Inter', sans-serif;
        font-size: 7.8pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " / " counter(pages);
        font-family: 'Inter', sans-serif;
        font-size: 8pt;
        font-weight: 800;
        color: ${accentColor};
      }
    }
    @page :first {
      margin-top: 10mm;
      @top-left { content: none; }
      @top-right { content: none; }
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html { font-size: 10.2pt; }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: #0f172a;
      font-family: 'STIX Two Text', 'Georgia', serif;
      line-height: 1.65;
    }

    /* Interactive Toolbar */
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
      flex-wrap: wrap;
      gap: 10px;
      font-family: 'Inter', sans-serif;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.28);
    }
    .sl-tb-left {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .sl-tb-title {
      font-size: 12px;
      font-weight: 700;
      color: #e2e8f0;
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sl-bar-group {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.14);
      padding: 3px;
      border-radius: 99px;
    }
    .sl-bar-btn {
      background: transparent;
      border: none;
      color: rgba(255,255,255,0.82);
      padding: 4px 10px;
      border-radius: 99px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
    }
    .sl-bar-btn.active { background: #2563eb; color: #ffffff; }
    .sl-bar-btn:hover:not(.active) { background: rgba(255,255,255,0.14); color: #ffffff; }
    .sl-print-btn {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #ffffff;
      border: none;
      border-radius: 99px;
      padding: 7px 17px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      font-family: inherit;
    }

    /* A4 Sheet */
    #slSheet {
      width: 210mm;
      max-width: calc(100% - 24px);
      margin: 16px auto 32px;
      background: #ffffff;
      padding: 12mm 14mm 16mm;
      border-radius: 6px;
      box-shadow: 0 12px 34px rgba(15, 23, 42, 0.16);
    }
    @media print {
      body { background: #ffffff !important; }
      #slToolbar { display: none !important; }
      #slSheet { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
    }

    /* Executive Institutional Masthead */
    .sl-masthead {
      border: 1.5px solid #0f294a;
      border-radius: 8px;
      overflow: hidden;
      margin-bottom: 16px;
      break-inside: avoid;
    }
    .sl-masthead-top {
      background: linear-gradient(135deg, #0f294a 0%, ${accentColor} 100%);
      color: #ffffff;
      padding: 11px 16px 13px;
      position: relative;
    }
    .sl-masthead-top::after {
      content: "";
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      height: 3px;
      background: linear-gradient(90deg, #d97706, #fbbf24, #d97706);
    }
    .sl-eyebrow {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      font-family: 'Inter', sans-serif;
      font-size: 7.5pt;
      font-weight: 700;
      letter-spacing: 0.05em;
      color: #dbeafe;
      text-transform: uppercase;
      margin-bottom: 5px;
    }
    .sl-badge {
      background: rgba(251, 191, 36, 0.2);
      border: 1px solid rgba(251, 191, 36, 0.6);
      color: #fef3c7;
      padding: 2px 9px;
      border-radius: 99px;
      font-weight: 800;
      font-size: 7.4pt;
    }
    .sl-title {
      margin: 0;
      font-size: 16.5pt;
      font-weight: 700;
      color: #ffffff;
      line-height: 1.24;
    }
    .sl-subtitle {
      margin-top: 4px;
      font-family: 'Inter', sans-serif;
      font-size: 8.6pt;
      color: #e0f2fe;
      font-weight: 500;
    }
    .sl-masthead-meta {
      background: #f8fafc;
      padding: 6px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-family: 'Inter', sans-serif;
      font-size: 8pt;
      color: #334155;
    }
    .sl-masthead-meta strong { color: #0f294a; }

    /* Body & Optional 2-Column Layout */
    .sl-body.sl-cols-2 {
      column-count: 2;
      column-gap: 16px;
      column-rule: 1px solid #e2e8f0;
    }
    .sl-body h1, .sl-body h2 {
      font-family: 'Inter', sans-serif;
      font-size: 11.4pt;
      font-weight: 800;
      color: #0f294a;
      background: #f1f5f9;
      border-left: 4px solid ${accentColor};
      padding: 6px 11px;
      border-radius: 0 5px 5px 0;
      margin: 16px 0 9px;
      break-after: avoid;
      column-span: none;
    }
    .sl-body h3 {
      font-family: 'Inter', sans-serif;
      font-size: 10.2pt;
      font-weight: 800;
      color: ${accentColor};
      margin: 11px 0 5px;
      break-after: avoid;
    }
    .sl-body p { margin: 5px 0 7px; }
    .sl-body ul, .sl-body ol { padding-left: 1.45rem; margin: 5px 0 8px; }
    .sl-body li { margin: 3.5px 0; }
    .sl-body hr { border: none; border-top: 1px dashed #cbd5e1; margin: 14px 0; }

    /* Styled Academic Tables */
    .sl-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 11px 0;
      font-family: 'Inter', sans-serif;
      font-size: 8.8pt;
      break-inside: avoid;
    }
    .sl-body thead th {
      background: #0f294a;
      color: #ffffff;
      font-weight: 700;
      text-align: left;
      padding: 7px 9px;
      border: 1px solid #0f294a;
    }
    .sl-body tbody td {
      padding: 6px 9px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
    }
    .sl-body tbody tr:nth-child(even) { background: #f8fafc; }

    /* Semantic tcolorbox Callouts */
    .sl-body blockquote.sl-callout {
      margin: 10px 0;
      padding: 9px 13px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
      border-left-width: 4px;
      break-inside: avoid;
    }
    .sl-callout-def  { background: #f0f9ff; border-color: #bae6fd; border-left-color: #0284c7 !important; }
    .sl-callout-thm  { background: #eef2ff; border-color: #c7d2fe; border-left-color: #4f46e5 !important; }
    .sl-callout-met  { background: #ecfdf5; border-color: #a7f3d0; border-left-color: #059669 !important; }
    .sl-callout-warn { background: #fef2f2; border-color: #fecaca; border-left-color: #dc2626 !important; }
    .sl-callout-biof { background: #f5f3ff; border-color: #ddd6fe; border-left-color: #7c3aed !important; }
    .sl-callout-note { background: #fffbeb; border-color: #fde68a; border-left-color: #d97706 !important; }

    /* Exercise & QCM Cards */
    .sl-ex-card {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      margin-bottom: 14px;
      overflow: hidden;
      break-inside: auto;
      background: #ffffff;
    }
    .sl-ex-head {
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      padding: 6px 12px;
      font-family: 'Inter', sans-serif;
      font-weight: 800;
      color: #0f294a;
      font-size: 10.2pt;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      break-after: avoid;
    }
    .sl-ex-num-tag {
      font-size: 7.8pt;
      font-weight: 700;
      color: ${accentColor};
      background: #ffffff;
      border: 1px solid #cbd5e1;
      padding: 1px 8px;
      border-radius: 99px;
    }
    .sl-ex-body { padding: 10px 13px; }
    .sl-ex-hint {
      background: #fffbeb;
      border-top: 1px dashed #fbbf24;
      padding: 8px 13px;
      font-size: 9.6pt;
    }
    .sl-ex-sol {
      background: #f8fafc;
      border-top: 1.5px solid #059669;
      padding: 10px 13px;
    }

    /* QCM Grid Styling */
    .sl-qcm-question { margin-bottom: 9px; font-weight: 600; }
    .sl-qcm-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 7px;
    }
    .sl-qcm-opt {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 7px 10px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #ffffff;
      font-size: 9.6pt;
      break-inside: avoid;
    }
    .sl-qcm-letter {
      width: 19px;
      height: 19px;
      border-radius: 5px;
      background: #f1f5f9;
      color: #334155;
      font-family: 'Inter', sans-serif;
      font-size: 8.2pt;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
    }
    .sl-qcm-opt-correct {
      background: #ecfdf5;
      border-color: #10b981;
    }
    .sl-qcm-opt-correct .sl-qcm-letter {
      background: #10b981;
      color: #ffffff;
    }
    .sl-qcm-opt-wrong {
      background: #fef2f2;
      border-color: #ef4444;
    }
    .sl-qcm-opt-wrong .sl-qcm-letter {
      background: #ef4444;
      color: #ffffff;
    }

    /* Neutralize highlights when Solutions hidden ("Version Vierge") */
    body.hide-solutions .sl-toggle-sol { display: none !important; }
    body.hide-solutions .sl-qcm-opt-correct,
    body.hide-solutions .sl-qcm-opt-wrong {
      background: #ffffff !important;
      border-color: #cbd5e1 !important;
    }
    body.hide-solutions .sl-qcm-opt-correct .sl-qcm-letter,
    body.hide-solutions .sl-qcm-opt-wrong .sl-qcm-letter {
      background: #f1f5f9 !important;
      color: #334155 !important;
    }
    body.hide-hints .sl-toggle-hint { display: none !important; }

    /* Coach Session Cards */
    .sl-coach-msg {
      border: 1px solid #cbd5e1;
      border-radius: 7px;
      padding: 10px 13px;
      margin-bottom: 12px;
      break-inside: auto;
    }
    .sl-coach-user { background: #f8fafc; border-left: 4px solid #64748b; }
    .sl-coach-ai   { background: #ffffff; border-left: 4px solid ${accentColor}; }
    .sl-coach-role {
      font-family: 'Inter', sans-serif;
      font-size: 7.8pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: ${accentColor};
      margin-bottom: 5px;
      break-after: avoid;
    }
    .sl-coach-user .sl-coach-role { color: #475569; }

    /* Compiled Module Dossier (Sommaire / Index & Chapter Sections) */
    .sl-dossier-toc {
      border: 1.5px solid #cbd5e1;
      border-radius: 8px;
      padding: 12px 15px;
      background: #f8fafc;
      margin-bottom: 18px;
      break-inside: avoid;
    }
    .sl-dossier-toc-title {
      font-family: 'Inter', sans-serif;
      font-size: 11pt;
      font-weight: 800;
      color: #0f294a;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0 0 8px;
      padding-bottom: 6px;
      border-bottom: 1.5px solid #cbd5e1;
    }
    .sl-dossier-stats {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 10px;
      font-family: 'Inter', sans-serif;
      font-size: 8pt;
      font-weight: 700;
    }
    .sl-dossier-stat-pill {
      padding: 2px 9px;
      border-radius: 99px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #0f294a;
    }
    .sl-dossier-toc-list {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .sl-dossier-toc-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 5px 9px;
      border-radius: 6px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      text-decoration: none;
      color: #0f172a;
      font-family: 'Inter', sans-serif;
      font-size: 8.6pt;
    }
    .sl-dossier-toc-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .sl-dossier-num {
      font-weight: 800;
      color: #ffffff;
      background: #0f294a;
      padding: 1px 7px;
      border-radius: 4px;
      font-size: 7.8pt;
      flex-shrink: 0;
    }
    .sl-dossier-type-tag {
      font-weight: 800;
      font-size: 7.4pt;
      padding: 1px 7px;
      border-radius: 99px;
      flex-shrink: 0;
    }
    .sl-dossier-section {
      margin-top: 16px;
    }
    body.dossier-breaks .sl-dossier-section {
      break-before: page;
      page-break-before: always;
    }
    .sl-dossier-doc-banner {
      border: 1px solid #cbd5e1;
      border-left: 5px solid #0f294a;
      border-radius: 6px;
      background: #f1f5f9;
      padding: 8px 13px;
      margin-bottom: 12px;
      break-after: avoid;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .sl-dossier-doc-kicker {
      font-family: 'Inter', sans-serif;
      font-size: 7.6pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .sl-dossier-doc-title {
      margin: 2px 0 0;
      font-family: 'Inter', sans-serif;
      font-size: 12pt;
      font-weight: 800;
      color: #0f294a;
    }

    /* KaTeX 0.19.1 Strict Box-Sizing & Display Alignment */
    .katex, .katex *, .katex *::before, .katex *::after {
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
      overflow-y: hidden;
      margin: 0.65em 0 !important;
      padding: 2px 0;
      text-align: center;
    }
  </style>
</head>
<body class="${bodyInitClasses}">
  <div id="slToolbar">
    <div class="sl-tb-left">
      <span class="sl-tb-title">📄 ${safeEsc(title)}</span>
      <div class="sl-bar-group">
        <button type="button" id="slBtnCol1" class="sl-bar-btn active" onclick="setSlCols(1)">1 Col</button>
        <button type="button" id="slBtnCol2" class="sl-bar-btn" onclick="setSlCols(2)">2 Cols</button>
      </div>
      ${hasToggleableSolutions ? `
      <div class="sl-bar-group">
        <button type="button" id="slBtnSolOn" class="sl-bar-btn ${initialShowSolutions ? 'active' : ''}" onclick="setSlSolutions(true)">${safeEsc(solutionToggleLabels[0])}</button>
        <button type="button" id="slBtnSolOff" class="sl-bar-btn ${!initialShowSolutions ? 'active' : ''}" onclick="setSlSolutions(false)">${safeEsc(solutionToggleLabels[1])}</button>
      </div>` : ''}
      ${hasToggleableHints ? `
      <div class="sl-bar-group">
        <button type="button" id="slBtnHintOn" class="sl-bar-btn ${initialShowHints ? 'active' : ''}" onclick="setSlHints(true)">Indices ✓</button>
        <button type="button" id="slBtnHintOff" class="sl-bar-btn ${!initialShowHints ? 'active' : ''}" onclick="setSlHints(false)">Sans indices</button>
      </div>` : ''}
      ${hasPageBreakToggle ? `
      <div class="sl-bar-group">
        <button type="button" id="slBtnBreakOn" class="sl-bar-btn ${initialPageBreaks ? 'active' : ''}" onclick="setSlBreaks(true)">1 doc/page</button>
        <button type="button" id="slBtnBreakOff" class="sl-bar-btn ${!initialPageBreaks ? 'active' : ''}" onclick="setSlBreaks(false)">Continu</button>
      </div>` : ''}
      <div class="sl-bar-group">
        <button type="button" class="sl-bar-btn" onclick="stepSlFont(-0.4)">A-</button>
        <span id="slFontVal" style="padding:0 6px;font-size:11px;font-weight:700;">10.2pt</span>
        <button type="button" class="sl-bar-btn" onclick="stepSlFont(0.4)">A+</button>
      </div>
    </div>
    <button type="button" class="sl-print-btn" onclick="window.print()">🖨️ Imprimer / Enregistrer PDF</button>
  </div>

  <div id="slSheet">
    <header class="sl-masthead">
      <div class="sl-masthead-top">
        <div class="sl-eyebrow">
          <span>Formation Continue &amp; Agrégation • Mathématiques</span>
          <span class="sl-badge">${safeEsc(docTypeLabel)}</span>
        </div>
        <h1 class="sl-title">${safeEsc(title)}</h1>
        <div class="sl-subtitle">${safeEsc(moduleName)}${cycleLabel ? ` · ${safeEsc(cycleLabel)}` : ''}${subtitle ? ` · ${safeEsc(subtitle)}` : ''}</div>
      </div>
      <div class="sl-masthead-meta">
        <span><strong>Professeur :</strong> ${safeEsc(profile.teacher)}</span>
        <span><strong>Établissement :</strong> ${safeEsc(profile.school)}</span>
        <span><strong>Année :</strong> ${safeEsc(profile.academicYear)}</span>
        <span><strong>Édité le :</strong> ${todayStr}</span>
      </div>
    </header>
    <main id="slBody" class="sl-body">
      ${enhancedBodyHtml}
    </main>
  </div>

  <script>
    var _slFontPt = 10.2;
    function setSlCols(n) {
      var b = document.getElementById('slBody');
      if (b) b.classList.toggle('sl-cols-2', n === 2);
      var b1 = document.getElementById('slBtnCol1');
      var b2 = document.getElementById('slBtnCol2');
      if (b1) b1.classList.toggle('active', n === 1);
      if (b2) b2.classList.toggle('active', n === 2);
    }
    function setSlSolutions(on) {
      document.body.classList.toggle('hide-solutions', !on);
      var s1 = document.getElementById('slBtnSolOn');
      var s2 = document.getElementById('slBtnSolOff');
      if (s1) s1.classList.toggle('active', on);
      if (s2) s2.classList.toggle('active', !on);
    }
    function setSlHints(on) {
      document.body.classList.toggle('hide-hints', !on);
      var h1 = document.getElementById('slBtnHintOn');
      var h2 = document.getElementById('slBtnHintOff');
      if (h1) h1.classList.toggle('active', on);
      if (h2) h2.classList.toggle('active', !on);
    }
    function setSlBreaks(on) {
      document.body.classList.toggle('dossier-breaks', on);
      var p1 = document.getElementById('slBtnBreakOn');
      var p2 = document.getElementById('slBtnBreakOff');
      if (p1) p1.classList.toggle('active', on);
      if (p2) p2.classList.toggle('active', !on);
    }
    function stepSlFont(delta) {
      _slFontPt = Math.max(8, Math.min(13, Math.round((_slFontPt + delta) * 10) / 10));
      document.documentElement.style.fontSize = _slFontPt + 'pt';
      var el = document.getElementById('slFontVal');
      if (el) el.textContent = _slFontPt + 'pt';
    }
  </script>
</body>
</html>`;

  return openHtmlPrintWindow(html, {
    fallbackAlert: 'Veuillez autoriser les fenêtres pop-up pour afficher et imprimer ce document.',
    autoPrint: false,
  });
}

export function extractExercises(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const exercises = [];
  const cleanRaw = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = cleanRaw.split(/(?=^##\s+(?:Exercice|Problème|TD|Question)\s*\d*)/im);

  blocks.forEach((block) => {
    const trimmed = block.trim();
    if (!trimmed || !trimmed.startsWith('##')) return;

    const titleMatch = trimmed.match(/^##\s+(?:Exercice|Problème|TD|Question)?\s*(\d*)\s*[:\-–]?\s*([^\n]+)?/i);
    const num = titleMatch?.[1] || `${exercises.length + 1}`;
    const restOfTitle = titleMatch?.[2]?.trim() || '';
    const title = restOfTitle ? `Exercice ${num} : ${restOfTitle}` : `Exercice ${num}`;

    const bodyWithoutTitle = trimmed.replace(/^##[^\n]*\n?/, '').trim();
    const solParts = bodyWithoutTitle.split(/^###\s*(?:Corrigé|Solution|Correction|Résolution)[^\n]*/im);
    const beforeSol = solParts[0]?.trim() || '';
    const solution = solParts[1]?.trim() || '';

    const hintParts = beforeSol.split(/^###\s*(?:Indication|Indice|Piste)[^\n]*/im);
    const statement = hintParts[0]?.trim() || '';
    const hint = hintParts[1]?.trim() || '';

    if (statement || hint || solution) {
      exercises.push({
        id: `ex-${exercises.length + 1}`,
        title,
        statement,
        hint,
        solution,
      });
    }
  });

  if (exercises.length > 0) return exercises;
  return [{ id: 'ex-1', title: 'Exercices générés', statement: raw.trim(), hint: '', solution: '' }];
}

// ─── Smart Topic Matching, Curriculum Grouping & Duplicate Detection ─────────

export function normalizeSlText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[—–\-_:/()[\].,'’"]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SL_STOP_WORDS = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'un', 'une', 'dans', 'sur',
  'pour', 'avec', 'par', 'au', 'aux', 'resume', 'standard', 'serie', 'td', 'exos',
  'coach', 'preuve', 'rigoureuse', 'quiz', 'qcm', 'cours', 'fiche'
]);

function extractTokens(str) {
  return normalizeSlText(str)
    .split(' ')
    .filter((w) => w.length >= 3 && !SL_STOP_WORDS.has(w));
}

function topicMatchScore(candidateText, topicName) {
  const normCand = normalizeSlText(candidateText);
  const normTopic = normalizeSlText(topicName);
  if (!normCand || !normTopic) return 0;
  if (normCand === normTopic) return 100;
  if (normCand.includes(normTopic)) return 88;
  if (normTopic.includes(normCand) && normCand.length >= 12) return 76;

  const topicTokens = extractTokens(normTopic);
  if (topicTokens.length === 0) return 0;
  const candSet = new Set(extractTokens(normCand));
  const overlap = topicTokens.filter((t) => candSet.has(t)).length;
  const ratio = overlap / topicTokens.length;
  if (overlap >= 2 && ratio >= 0.65) return Math.round(50 + ratio * 25);
  return 0;
}

/**
 * Rattache intelligemment une note sauvegardée au cycle, module et thème officiel correspondant.
 * Retourne { cycleKey, moduleId, moduleName, topicName, exact } ou null si non classée.
 */
export function resolveNoteCurriculumPlacement(note) {
  if (!note) return null;
  const normCycle = String(note.cycle || '').trim();
  const normMod = normalizeSlText(note.module);
  const noteTopic = String(note.topic || '').trim();
  const noteTitle = String(note.title || '').trim();

  const cycleKeys = normCycle && SL_CURRICULA[normCycle]
    ? [normCycle, ...Object.keys(SL_CURRICULA).filter((k) => k !== normCycle)]
    : Object.keys(SL_CURRICULA);

  let best = null;

  for (const cKey of cycleKeys) {
    const cur = SL_CURRICULA[cKey];
    if (!cur?.modules) continue;
    const sameCycle = normCycle && cKey === normCycle;

    for (const mod of cur.modules) {
      const mNorm = normalizeSlText(mod.name);
      const sameModule = Boolean(normMod && (mNorm === normMod || mNorm.includes(normMod) || normMod.includes(mNorm)));

      // Si cycle + module sont renseignés sur la note, ne pas sauter sur un autre module sauf si score très fort
      for (const topicName of (mod.topics || [])) {
        const sTopic = topicMatchScore(noteTopic, topicName);
        const sTitle = topicMatchScore(noteTitle, topicName);
        const baseScore = Math.max(sTopic, sTitle);
        if (baseScore === 0) continue;

        const bonus = (sameCycle ? 20 : 0) + (sameModule ? 25 : 0);
        const total = baseScore + bonus;

        // Éviter les faux positifs hors-module quand un module valide existe déjà
        if (normMod && !sameModule && baseScore < 85) continue;

        if (!best || total > best.score) {
          best = {
            cycleKey: cKey,
            moduleId: mod.id,
            moduleName: mod.name,
            topicName,
            exact: sameCycle && sameModule && sTopic === 100,
            score: total,
          };
        }
      }
    }
  }

  return best && best.score >= 70 ? best : null;
}

/**
 * Identifie les IDs de doublons potentiels (même thème/titre normalisé + même type).
 * Conserve la version la plus récente comme principale et marque les doublons plus anciens.
 */
export function detectDuplicateNoteIds(notes = []) {
  const sorted = [...notes].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const seen = new Set();
  const duplicateIds = new Set();

  for (const n of sorted) {
    if (!n?.id) continue;
    const placement = resolveNoteCurriculumPlacement(n);
    const keyBase = placement
      ? `${placement.cycleKey}|${placement.moduleId}|${normalizeSlText(placement.topicName)}|${n.type || 'summary'}`
      : `${normalizeSlText(n.title || n.topic)}|${n.type || 'summary'}`;
    if (seen.has(keyBase) && normalizeSlText(n.title || n.topic)) {
      duplicateIds.add(n.id);
    } else {
      seen.add(keyBase);
    }
  }
  return duplicateIds;
}

/**
 * Regroupe les ressources selon l'arborescence officielle (Cycle -> Module -> Thème)
 * et retourne aussi les index O(1) par thème et par cycle pour la Feuille de route.
 */
export function groupNotesByCurriculum(notes = []) {
  const TYPE_ORDER = { summary: 0, exercises: 1, quiz: 2, coach: 3 };
  const sortNotes = (arr) =>
    [...arr].sort((a, b) => {
      const ta = TYPE_ORDER[a.type] ?? 9;
      const tb = TYPE_ORDER[b.type] ?? 9;
      if (ta !== tb) return ta - tb;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

  const topicNotesMap = new Map();
  const cycleCountMap = new Map();
  const placementByNoteId = new Map();
  const unclassified = [];

  for (const note of notes) {
    const placement = resolveNoteCurriculumPlacement(note);
    if (!placement) {
      unclassified.push(note);
      continue;
    }
    placementByNoteId.set(note.id, placement);
    const tKey = makeTopicKey(placement.cycleKey, placement.moduleName, placement.topicName);
    if (!topicNotesMap.has(tKey)) topicNotesMap.set(tKey, []);
    topicNotesMap.get(tKey).push(note);
    cycleCountMap.set(placement.cycleKey, (cycleCountMap.get(placement.cycleKey) || 0) + 1);
  }

  for (const [k, list] of topicNotesMap.entries()) {
    topicNotesMap.set(k, sortNotes(list));
  }

  const cycles = [];
  for (const [cycleKey, cur] of Object.entries(SL_CURRICULA)) {
    const modules = [];
    let cycleTotal = 0;

    for (const mod of (cur.modules || [])) {
      const topics = [];
      let modTotal = 0;

      (mod.topics || []).forEach((topicName, idx) => {
        const tKey = makeTopicKey(cycleKey, mod.name, topicName);
        const list = topicNotesMap.get(tKey) || [];
        if (list.length > 0) {
          topics.push({ topicName, topicIndex: idx + 1, topicKey: tKey, notes: list });
          modTotal += list.length;
        }
      });

      if (topics.length > 0) {
        modules.push({
          moduleId: mod.id,
          moduleName: mod.name,
          totalCount: modTotal,
          topics,
        });
        cycleTotal += modTotal;
      }
    }

    if (modules.length > 0) {
      cycles.push({
        cycleKey,
        label: cur.label,
        shortLabel: cur.shortLabel || cycleKey,
        totalCount: cycleTotal,
        modules,
      });
    }
  }

  return {
    cycles,
    unclassified: sortNotes(unclassified),
    topicNotesMap,
    cycleCountMap,
    placementByNoteId,
  };
}
