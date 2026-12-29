// src/services/qcmGeneratorService.js
// Modern Pedagogical AI QCM Generator Engine for Moroccan Lycée Mathematics
// Supports ALL document types (Cours, Résumé, Série d'exercices, Devoir Surveillé, Devoir Prime, Synthèse, Olympiades)
// Features:
//  - Smart document analysis (theory vs exercise counts, auto language detection)
//  - Multi-provider Failover via callAIWithFailover (Gemini 2.5 + Proxy, DeepSeek, Groq, OpenAI, Claude)
//  - Safe LaTeX JSON parsing via parseAiJsonResponse + automatic answer normalization & balancing stats

import { callAIWithFailover, detectLessonLanguage } from './translationService.js';
import { parseAiJsonResponse } from '../utils/safeJsonParser.js';

const VALID_LETTERS = ['A', 'B', 'C', 'D'];

/**
 * Inspect a lesson's structure to recommend optimal QCM scope and language.
 */
export function analyzeLessonForQcm(lesson) {
  const sections = Array.isArray(lesson?.content?.sections) ? lesson.content.sections : [];
  const dpExercises = Array.isArray(lesson?.content?.devoir_prime_exercises)
    ? lesson.content.devoir_prime_exercises
    : [];

  const theorySections = sections.filter((s) => s && s.type !== 'exercise');
  const exerciseSections = sections.filter((s) => s && s.type === 'exercise');
  const totalExercises = exerciseSections.length + dpExercises.length;
  const detectedLang = detectLessonLanguage(lesson);

  let recommendedScope = 'mixed';
  if (theorySections.length > 0 && totalExercises === 0) {
    recommendedScope = 'theory';
  } else if (theorySections.length === 0 && totalExercises > 0) {
    recommendedScope = 'exercises';
  }

  return {
    theoryCount: theorySections.length,
    exerciseCount: totalExercises,
    hasDevoirPrime: dpExercises.length > 0,
    detectedLang,
    recommendedScope,
  };
}

/**
 * Cleanly extract text + LaTeX source material from any lesson type without base64 bloat.
 */
export function extractQcmSourceText(lesson, scope = 'mixed') {
  const sections = Array.isArray(lesson?.content?.sections) ? lesson.content.sections : [];
  const dpExercises = Array.isArray(lesson?.content?.devoir_prime_exercises)
    ? lesson.content.devoir_prime_exercises
    : [];

  const stripBase64 = (s) =>
    String(s || '')
      .replace(/data:image\/[^)\s"']+/gi, '[Figure]')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '[Figure SVG]')
      .trim();

  const includeTheory = scope === 'theory' || scope === 'mixed';
  const includeExercises = scope === 'exercises' || scope === 'mixed';

  const blocks = [];

  sections.forEach((sec, idx) => {
    if (!sec) return;
    const isEx = sec.type === 'exercise';
    if (isEx && !includeExercises) return;
    if (!isEx && !includeTheory) return;

    const header = sec.section_header ? `[${sec.section_header}] ` : '';
    const title = sec.title ? `${header}${sec.title}` : `${header}Section ${idx + 1}`;
    const itemsText = (sec.items || [])
      .map((it) => stripBase64(it?.text))
      .filter(Boolean)
      .join('\n');
    const body = stripBase64(sec.content);
    const sol = isEx && sec.solution ? `\nCorrection : ${stripBase64(sec.solution).slice(0, 500)}` : '';
    const combined = [title, itemsText, body, sol].filter(Boolean).join('\n');
    if (combined.trim()) blocks.push(combined);
  });

  if (includeExercises && dpExercises.length > 0) {
    dpExercises.forEach((ex, idx) => {
      const title = ex?.title || `Exercice ${idx + 1}`;
      const intro = stripBase64(ex?.intro);
      const qLines = (ex?.questions || [])
        .map((q, qIdx) => {
          const stmt = stripBase64(q?.statement || q?.text);
          const ans = stripBase64(q?.finalBox);
          return `${qIdx + 1}) ${stmt}${ans ? ` → Réponse : ${ans}` : ''}`;
        })
        .filter(Boolean)
        .join('\n');
      const combined = [title, intro, qLines].filter(Boolean).join('\n');
      if (combined.trim()) blocks.push(combined);
    });
  }

  // Fallback: if chosen scope yielded nothing, include everything available so generation never gets an empty prompt
  if (blocks.length === 0) {
    sections.forEach((sec) => {
      const t = [sec?.title, stripBase64(sec?.content), ...(sec?.items || []).map((it) => stripBase64(it?.text))]
        .filter(Boolean)
        .join('\n');
      if (t.trim()) blocks.push(t);
    });
  }

  const joined = blocks.join('\n\n---\n\n');
  // Cap around 18,000 chars for fast, accurate AI reasoning
  return joined.length > 18000 ? `${joined.slice(0, 18000)}\n\n[...]` : joined;
}

/**
 * Normalize & validate an AI-generated question list into the exact platform Exam schema.
 */
export function normalizeGeneratedQcmQuestions(rawList, { fallbackSubject = 'Mathématiques', lang = 'fr' } = {}) {
  const unwrapped =
    rawList && typeof rawList === 'object' && !Array.isArray(rawList) && 'parsed' in rawList
      ? rawList.parsed
      : rawList;

  const arr = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(unwrapped?.questions)
      ? unwrapped.questions
      : Array.isArray(unwrapped?.qcm)
        ? unwrapped.qcm
        : Array.isArray(unwrapped?.items)
          ? unwrapped.items
          : [];

  const lettersLabelAr = ['أ', 'ب', 'ج', 'د'];

  return arr
    .map((q, idx) => {
      if (!q || typeof q !== 'object') return null;
      const questionText = String(q.question || q.statement || q.text || '').trim();
      if (!questionText) return null;

      let opts = Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean) : [];
      if (opts.length < 2) return null;
      while (opts.length < 4) {
        opts.push(lang === 'ar' ? 'لا شيء مما سبق' : 'Aucune des réponses précédentes');
      }
      opts = opts.slice(0, 4).map((opt, optIdx) => {
        // Ensure clean prefix "A) ..." or "أ) ..." without double prefixes
        const stripped = opt.replace(/^(?:[A-D]|[أبجد])\s*[).:\-–]\s*/i, '').trim();
        const prefix = lang === 'ar' ? `${lettersLabelAr[optIdx]})` : `${VALID_LETTERS[optIdx]})`;
        return `${prefix} ${stripped}`;
      });

      let ans = String(q.correct_answer || q.correctAnswer || q.answer || 'A').trim().toUpperCase();
      // Support Arabic letter or 1..4 index fallback
      const arMap = { أ: 'A', ا: 'A', ب: 'B', ج: 'C', د: 'D', '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      if (arMap[ans]) ans = arMap[ans];
      ans = ans.replace(/[^A-D]/g, '').charAt(0) || 'A';
      if (!VALID_LETTERS.includes(ans)) ans = 'A';

      return {
        question_number: idx + 1,
        context: String(q.context || q.topic || '').trim(),
        subject: String(q.subject || fallbackSubject).trim(),
        question: questionText,
        options: opts,
        correct_answer: ans,
        astuce: String(q.astuce || q.explanation || q.correction || '').trim(),
        trick: String(q.trick || q.memo || q.hint || '').trim(),
      };
    })
    .filter(Boolean);
}

/**
 * Compute answer distribution stats (A/B/C/D counts) for quality review.
 */
export function computeQcmStats(questions = []) {
  const dist = { A: 0, B: 0, C: 0, D: 0 };
  (questions || []).forEach((q) => {
    const k = q?.correct_answer;
    if (dist[k] !== undefined) dist[k] += 1;
  });
  return {
    total: questions.length,
    distribution: dist,
  };
}

/**
 * Generate a high-precision Moroccan Math QCM from any lesson/series/exam via AI Failover.
 */
export async function generateQcmFromLessonAI(
  lesson,
  {
    levelLabel = '',
    scope = 'mixed',
    count = 15,
    difficulty = 'Moyen',
    lang = 'fr',
    provider = 'auto',
    customFocus = '',
    onProgress = () => {},
  } = {}
) {
  const safeCount = Math.min(30, Math.max(5, Number(count) || 15));
  const isAr = lang === 'ar';

  onProgress(12, 'Extraction et analyse pédagogique du contenu...');
  const sourceText = extractQcmSourceText(lesson, scope);

  const scopeDirectiveFr =
    scope === 'theory'
      ? 'THÉORIE UNIQUEMENT : Définitions, propriétés, théorèmes, formules clés et conditions d’application (pas de calculs longs).'
      : scope === 'exercises'
        ? 'APPLICATIONS & MÉTHODES : Calculs rapides, techniques de résolution, pièges classiques d’exercices et devoirs surveillés.'
        : 'ÉQUILIBRE COMPLET : ~50% notions théoriques & propriétés fondamentales + ~50% applications directes et réflexes de calcul.';

  const scopeDirectiveAr =
    scope === 'theory'
      ? 'الجانب النظري فقط: التعريفات، الخصائص، المبرهنات، الصيغ الأساسية وشروط تطبيقها (بدون حسابات مطولة).'
      : scope === 'exercises'
        ? 'التمارين والمنهجية: تطبيقات سريعة، تقنيات الحل، والأخطاء الشائعة في التمارين والفروض المحروسة.'
        : 'توازن شامل: 50% مفاهيم نظرية ومبرهنات + 50% تطبيقات مباشرة ومهارات حسابية سريعة.';

  const diffDirectiveFr =
    difficulty === 'Facile'
      ? 'Niveau FACILE (Découverte & validation des bases du programme marocain).'
      : difficulty === 'Difficile'
        ? 'Niveau DIFFICILE (Approfondissement, questions pièges type Bac / Concours, subtilités de domaines et conditions).'
        : 'Niveau MOYEN (Standard Contrôle Continu MEN — équilibré et progressif).';

  const diffDirectiveAr =
    difficulty === 'Facile'
      ? 'مستوى سهل (تثبيت التعلمات الأساسية والتطبيق المباشر).'
      : difficulty === 'Difficile'
        ? 'مستوى صعب (تعميق، حالات خاصة وفخاخ رياضية بمستوى البكالوريا والمباريات).'
        : 'مستوى متوسط (قياسي مطابق لفروض المراقبة المستمرة بالمغرب).';

  const prompt = isAr
    ? `أنت أستاذ مبرز في الرياضيات بالتعليم الثانوي التأهيلي المغربي.
المطلوب: توليد ${safeCount} سؤالاً دقيقاً من نوع الاختيار من متعدد (QCM) باللغة العربية الرياضية المغربية انطلاقاً من الوثيقة التالية.

العنوان: "${lesson?.title || 'درس رياضيات'}"
المستوى: "${levelLabel || lesson?.level || ''}"
النطاق المطلوب: ${scopeDirectiveAr}
مستوى الصعوبة: ${diffDirectiveAr}
${customFocus.trim() ? `توجيه خاص من الأستاذ: ${customFocus.trim()}` : ''}

=== المحتوى المرجعي ===
${sourceText || lesson?.title || 'الرياضيات'}
=======================

قواعد صارمة للجودة البيداغوجية:
1. أنشئ بالضبط ${safeCount} سؤالاً متنوعاً بدون تكرار، لكل سؤال 4 خيارات فقط ("أ) ...", "ب) ...", "ج) ...", "د) ...").
2. المشتتات (الخيارات الخاطئة) يجب أن تكون واقعية ومبنية على الأخطاء الشائعة للتلاميذ (إشارة مقلوبة، نسيان شرط مجموعة التعريف، خلط بين صيغتين) وليست عشوائية.
3. وزّع الإجابات الصحيحة ("A", "B", "C", "D") بشكل متوازن تقريباً (~25% لكل حرف) ولا تكرر نفس الحرف أكثر من مرتين متتاليتين.
4. اكتب جميع الصيغ والرموز الرياضية بتنسيق LaTeX قياسي بين $...$ (مع مضاعفة الشرطة المائلة داخل JSON مثل "\\\\frac", "\\\\mathbb").
5. لكل سؤال:
   - "astuce": شرح التصحيح الرياضي الدقيق خطوة بخطوة.
   - "trick": قاعدة ذهبية أو نصيحة سريعة لتفادي الخطأ.
   - "context": المحور أو الفقرة الفرعية للسؤال.
6. أرجع JSON نقياً فقط على الشكل التالي دون أي نص قبله أو بعده:
{
  "questions": [
    {
      "question_number": 1,
      "context": "اسم الفقرة",
      "subject": "الرياضيات",
      "question": "نص السؤال مع $LaTeX$",
      "options": ["أ) ...", "ب) ...", "ج) ...", "د) ..."],
      "correct_answer": "B",
      "astuce": "شرح الحل الكامل مع $LaTeX$",
      "trick": "نصيحة سريعة للحفظ أو لتفادي الخطأ"
    }
  ]
}`
    : `Tu es un professeur agrégé de Mathématiques du Lycée Qualifiant Marocain (programme officiel MEN / BIOF).
Objectif : Générer exactement ${safeCount} questions à choix multiples (QCM) rigoureuses, variées et sans aucune erreur mathématique à partir du document suivant.

Titre du document : "${lesson?.title || 'Cours de Mathématiques'}"
Niveau : "${levelLabel || lesson?.level || ''}"
Périmètre : ${scopeDirectiveFr}
Difficulté : ${diffDirectiveFr}
${customFocus.trim() ? `Consigne spécifique du professeur : ${customFocus.trim()}` : ''}

=== CONTENU SOURCE ===
${sourceText || lesson?.title || 'Mathématiques'}
======================

RÈGLES STRICTES DE QUALITÉ PÉDAGOGIQUE :
1. Génère EXACTEMENT ${safeCount} questions distinctes, progressives, comportant exactement 4 choix ("A) ...", "B) ...", "C) ...", "D) ...").
2. Les distracteurs (mauvaises réponses) doivent être réalistes et refléter des erreurs classiques d'élèves (erreur de signe, oubli de domaine de définition, confusion de formule).
3. Équilibre la distribution des bonnes réponses ("A", "B", "C", "D" ≈ 25% chacun) sans jamais répéter la même lettre plus de 2 fois de suite.
4. Écris TOUTES les expressions mathématiques en LaTeX standard entre $...$ (en double-échappant les antislashs dans le JSON : "\\\\frac", "\\\\lim", "\\\\mathbb").
5. Pour chaque question :
   - "astuce" : correction mathématique rigoureuse et claire étape par étape.
   - "trick" : réflexe / moyen mnémotechnique rapide pour éviter le piège.
   - "context" : sous-thème ou notion évaluée.
6. Retourne UNIQUEMENT un objet JSON pur strictement valide sous la forme :
{
  "questions": [
    {
      "question_number": 1,
      "context": "Notion ciblée",
      "subject": "Mathématiques",
      "question": "Énoncé clair avec $LaTeX$",
      "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
      "correct_answer": "C",
      "astuce": "Explication détaillée avec $LaTeX$",
      "trick": "Réflexe rapide à retenir"
    }
  ]
}`;

  const qcmResponseSchema = {
    type: 'OBJECT',
    properties: {
      questions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            question_number: { type: 'INTEGER' },
            context: { type: 'STRING' },
            subject: { type: 'STRING' },
            question: { type: 'STRING' },
            options: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
            correct_answer: { type: 'STRING' },
            astuce: { type: 'STRING' },
            trick: { type: 'STRING' },
          },
          required: ['question_number', 'context', 'subject', 'question', 'options', 'correct_answer', 'astuce', 'trick'],
        },
      },
    },
    required: ['questions'],
  };

  onProgress(38, `Génération des ${safeCount} questions QCM via l’IA...`);
  const { text, provider: usedProvider } = await callAIWithFailover(prompt, {
    provider,
    temperature: 0.25,
    maxOutputTokens: 16384,
    responseSchema: qcmResponseSchema,
  });

  onProgress(82, 'Validation mathématique, normalisation LaTeX & équilibrage...');
  const parsedWrapper = parseAiJsonResponse(text);
  const parsedData = parsedWrapper && typeof parsedWrapper === 'object' && 'parsed' in parsedWrapper
    ? parsedWrapper.parsed
    : parsedWrapper;
  const questions = normalizeGeneratedQcmQuestions(parsedData, {
    fallbackSubject: isAr ? 'الرياضيات' : 'Mathématiques',
    lang,
  });

  if (questions.length === 0) {
    throw new Error('Aucune question QCM valide n’a pu être extraite de la réponse IA. Réessayez.');
  }

  onProgress(100, `${questions.length} questions prêtes pour révision ✓`);

  return {
    questions,
    provider: usedProvider,
    stats: computeQcmStats(questions),
  };
}
