// src/services/editorialStudioService.js
// Moteur éditorial complet pour la rédaction d'articles de haut niveau et la conception de livres :
// - 6 registres stylistiques (Fصيح بليغ, صحفي تحليلي, أكاديمي محكّم, تربوي ديداكتيكي, فكري فلسفي, تبسيط علمي)
// - Recherche de références RÉELLES vérifiées (/api/admin/editorial/search-references : OpenAlex, Crossref, OpenLibrary, Wikipedia)
// - Architecte d'idées & plan détaillé, rédaction sourcée anti-hallucination, outils de polissage d'auteur, titres & préface de livre.

import { localDb } from '../lib/localDbClient';
import { callSelfLearningAI } from './selfLearningService';

export const EDITORIAL_LANGUAGES = [
  { id: 'ar', label: 'العربية الفصحى', dir: 'rtl', badge: 'AR' },
  { id: 'fr', label: 'Français soutenu', dir: 'ltr', badge: 'FR' },
  { id: 'en', label: 'English', dir: 'ltr', badge: 'EN' },
];

export const EDITORIAL_REGISTERS = [
  {
    id: 'eloquent',
    labelAr: 'فصيح بليغ أدبي',
    labelFr: 'Littéraire & Éloquent',
    icon: '🏛️',
    color: '#7c3aed',
    desc: 'جزالة لفظية، سبك رصين، إيقاع أدبي وبلاغة راقية ككبار الكتّاب',
    promptGuideAr: 'اكتب بلغة عربية فصيحة بليغة رصينة عالية السبك، غنية بالتراكيب المحكمة والصور البيانية الرزينة دون تكلّف مصطنع، وتجنب تماماً العبارات المترجمة الركيكة أو الكليشيهات الصحفية السطحية.',
    promptGuideFr: 'Écris dans un français littéraire soutenu, élégant, rythmé et ciselé, digne d’un grand essayiste, avec des transitions fluides et une grande précision lexicale.',
    promptGuideEn: 'Write in eloquent, literary, refined prose with crisp rhythm, precision, and intellectual depth.',
  },
  {
    id: 'journalistic',
    labelAr: 'صحفي تحليلي رصين',
    labelFr: 'Journalistique Analytique',
    icon: '📰',
    color: '#0284c7',
    desc: 'عنوان جاذب، استهلال قوي، فقرات رشيقة وإيقاع صحافة الرأي الراقية',
    promptGuideAr: 'اكتب بأسلوب صحفي تحليلي رفيع (كصحافة الرأي والمجلات الفكرية الكبرى): استهلال مشوّق يضع القارئ في قلب الحدث أو الإشكالية، عناوين فرعية ذكية، فقرات مركّزة وإيقاع حيّ وواضح.',
    promptGuideFr: 'Écris dans un style journalistique analytique de haute tenue (type grande presse d’idées) : attaque percutante, intertitres incisifs, paragraphes rythmés et angle éditorial clair.',
    promptGuideEn: 'Write in sharp, high-brow analytical journalism style: gripping lead, crisp subheadings, lucid pacing, and concrete framing.',
  },
  {
    id: 'academic',
    labelAr: 'أكاديمي بحثي محكّم',
    labelFr: 'Académique & Scientifique',
    icon: '🎓',
    color: '#0f766e',
    desc: 'صرامة منهجية، حياد علمي، توثيق دقيق بالهوامش ومناقشة نقدية',
    promptGuideAr: 'اكتب بأسلوب أكاديمي بحثي محكّم: طرح إشكالية دقيقة، تعريف المصطلحات، تدرج منهجي صارم، حياد علمي، إحالة دقيقة للمراجع المعتمدة [1]، [2]، ومناقشة نقدية للأدلة.',
    promptGuideFr: 'Écris dans un style académique rigoureux : problématique explicite, définition des concepts, neutralité scientifique, citations rigoureuses [1], [2] et discussion critique.',
    promptGuideEn: 'Write in rigorous peer-reviewed academic prose: explicit thesis, conceptual precision, scholarly neutrality, and disciplined citations [1], [2].',
  },
  {
    id: 'didactic',
    labelAr: 'تربوي ديداكتيكي',
    labelFr: 'Pédagogique & Didactique',
    icon: '🧭',
    color: '#059669',
    desc: 'بناء تدريجي للمفاهيم، أمثلة حيّة من الممارسة الصفية ولغة ملهمة',
    promptGuideAr: 'اكتب بأسلوب تربوي ديداكتيكي متمكّن يزاوج بين العمق النظري والواقع الصفي: تدرج واضح في بناء الفكرة، أمثلة تطبيقية ملموسة، وتوجيهات عملية رصينة للمعلمين والمتعلمين.',
    promptGuideFr: 'Écris dans un style pédagogique et didactique lumineux : progression claire des concepts, exemples concrets issus de la classe, clarté et inspiration.',
    promptGuideEn: 'Write in illuminating pedagogical prose bridging deep theory and concrete classroom practice.',
  },
  {
    id: 'philosophical',
    labelAr: 'فكري فلسفي تأملي',
    labelFr: 'Essai Philosophique',
    icon: '🪶',
    color: '#b45309',
    desc: 'تفكيك المفاهيم، مساءلة عميقة، حجاج منطقي هادئ وآفاق مفتوحة',
    promptGuideAr: 'اكتب بأسلوب المقال الفكري الفلسفي التأملي: تفكيك المسلمات، طرح أسئلة جوهرية، حجاج منطقي هادئ متماسك، وفتح آفاق للتفكير بدل تقديم إجابات مغلقة.',
    promptGuideFr: 'Écris dans le ton d’un essai philosophique méditatif : problématisation fine, déconstruction des évidences, argumentation serrée et ouverture intellectuelle.',
    promptGuideEn: 'Write as a reflective philosophical essay: questioning assumptions, rigorous dialectics, and nuanced depth.',
  },
  {
    id: 'vulgarisation',
    labelAr: 'تبسيط علمي وثقافي',
    labelFr: 'Vulgarisation Éclairée',
    icon: '✨',
    color: '#db2777',
    desc: 'تقريب الأفكار العميقة بأسلوب سلس، تشبيهات ذكية دون تبسيط مخلّ',
    promptGuideAr: 'اكتب بأسلوب التبسيط العلمي والثقافي الراقي: تحويل المفاهيم المعقدة إلى صور ذهنية واضحة وتشبيهات دقيقة مع الحفاظ التام على الصدق العلمي والرصانة اللغوية.',
    promptGuideFr: 'Écris dans un style de vulgarisation intelligente : analogies parlantes, clarté limpide et plaisir de lecture sans jamais sacrifier l’exactitude.',
    promptGuideEn: 'Write in intelligent popular-science prose: vivid analogies, clarity, and narrative pull without losing rigor.',
  },
];

export const EDITORIAL_LENGTHS = [
  { id: 'short', label: 'قصير (~700 كلمة)', words: 700 },
  { id: 'medium', label: 'متوسط (~1300 كلمة)', words: 1300 },
  { id: 'long', label: 'معمّق (~2400 كلمة)', words: 2400 },
];

export const EDITORIAL_VOICES = [
  { id: 'we', label: 'ضمير الجمع الرصين (نرى / نلاحظ)' },
  { id: 'impersonal', label: 'موضوعي محايد (يتضح / يُلاحَظ)' },
  { id: 'first', label: 'صوت الكاتب الشخصي (أرى / في تجربتي)' },
];

export const BOOK_COVER_THEMES = [
  {
    id: 'royal_classic',
    label: 'كلاسيكي أدبي ملكي',
    bg: 'linear-gradient(155deg, #1b1730 0%, #2d2248 55%, #161224 100%)',
    accent: '#d4af37',
    text: '#f8fafc',
    sub: '#cbd5e1',
    frame: 'rgba(212, 175, 55, 0.55)',
  },
  {
    id: 'academic_navy',
    label: 'أكاديمي كحلي رصين',
    bg: 'linear-gradient(160deg, #0b2545 0%, #133c68 60%, #081c36 100%)',
    accent: '#38bdf8',
    text: '#ffffff',
    sub: '#bae6fd',
    frame: 'rgba(56, 189, 248, 0.45)',
  },
  {
    id: 'ivory_literary',
    label: 'ورقي عاجي فاخر',
    bg: 'linear-gradient(160deg, #fdfbf7 0%, #f5efe3 65%, #ede3d0 100%)',
    accent: '#8b5e34',
    text: '#1f1914',
    sub: '#5c4d3c',
    frame: 'rgba(139, 94, 52, 0.45)',
  },
  {
    id: 'emerald_scholar',
    label: 'زمردي تراثي أصيل',
    bg: 'linear-gradient(155deg, #06372c 0%, #0c5243 58%, #04251e 100%)',
    accent: '#eab308',
    text: '#f8fafc',
    sub: '#a7f3d0',
    frame: 'rgba(234, 179, 8, 0.5)',
  },
  {
    id: 'modern_minimal',
    label: 'عصري مينيمال',
    bg: 'linear-gradient(155deg, #ffffff 0%, #f1f5f9 100%)',
    accent: '#4f46e5',
    text: '#0f172a',
    sub: '#475569',
    frame: 'rgba(79, 70, 229, 0.35)',
  },
];

export const getRegisterMeta = (id) =>
  EDITORIAL_REGISTERS.find((r) => r.id === id) || EDITORIAL_REGISTERS[0];

export const getCoverTheme = (id) =>
  BOOK_COVER_THEMES.find((t) => t.id === id) || BOOK_COVER_THEMES[0];

export function countArticleWords(text = '') {
  const clean = String(text || '')
    .replace(/[#*_>`[\]()]/g, ' ')
    .trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function formatReferenceCitation(ref, index = null) {
  if (!ref) return '';
  const num = index !== null ? `[${index + 1}] ` : '';
  const authors = Array.isArray(ref.authors) && ref.authors.length > 0
    ? ref.authors.slice(0, 3).join(', ') + (ref.authors.length > 3 ? ' et al.' : '')
    : (ref.author || '');
  const year = ref.year ? ` (${ref.year})` : '';
  const title = ref.title ? `« ${ref.title} »` : '';
  const venue = ref.venue ? `, ${ref.venue}` : '';
  const doiOrUrl = ref.doi ? ` · DOI: ${ref.doi}` : (ref.url ? ` · ${ref.url}` : '');
  return `${num}${authors}${year}. ${title}${venue}${doiOrUrl}`.replace(/\s+/g, ' ').trim();
}

// ─── Real References Search (Server-side OpenAlex + Crossref + OpenLibrary + Wikipedia) ──

export async function searchRealReferences({ query, language = 'ar', limit = 12 }) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) return { references: [], sources: {} };
  const data = await localDb.post(
    '/admin/editorial/search-references',
    { query: cleanQuery, language, limit },
    { timeoutMs: 30000 }
  );
  return {
    references: Array.isArray(data?.references) ? data.references : [],
    sources: data?.sources || {},
  };
}

// ─── 1. Author Voice DNA (بصمة الكاتب الشخصية) ───────────────────────────────
const VOICE_DNA_LS_KEY = 'lconq_author_voice_dna_v1';
let _memoryVoiceDna = null;

export function getCachedVoiceDna() {
  if (_memoryVoiceDna) return _memoryVoiceDna;
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(VOICE_DNA_LS_KEY);
    if (!raw) return null;
    _memoryVoiceDna = JSON.parse(raw);
    return _memoryVoiceDna;
  } catch {
    return null;
  }
}

export function cacheVoiceDna(dna) {
  _memoryVoiceDna = dna || null;
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!dna) window.localStorage.removeItem(VOICE_DNA_LS_KEY);
    else window.localStorage.setItem(VOICE_DNA_LS_KEY, JSON.stringify(dna));
  } catch { /* ignore */ }
}

function getActiveVoiceDnaPrompt() {
  const dna = getCachedVoiceDna();
  if (!dna || dna.enabled === false) return '';
  const parts = [];
  if (dna.signatureStyle) parts.push(`البصمة الأسلوبية الشخصية للكاتب: ${dna.signatureStyle}`);
  if (dna.cadence) parts.push(`إيقاع الجمل المفضّل: ${dna.cadence}`);
  if (Array.isArray(dna.toneRules) && dna.toneRules.length > 0) {
    parts.push(`قواعد نَفَس الكاتب: ${dna.toneRules.join(' | ')}`);
  }
  if (Array.isArray(dna.bannedPhrases) && dna.bannedPhrases.length > 0) {
    parts.push(`تراكيب ممنوعة تماماً يكرهها الكاتب: ${dna.bannedPhrases.join('، ')}`);
  }
  return parts.length > 0 ? `\n--- بصمة الكاتب الشخصية المفعّلة (التزم بها بدقة) ---\n${parts.join('\n')}` : '';
}

// ─── AI Editorial Workflows ──────────────────────────────────────────────────

function buildStyleCharterSystem({ language = 'ar', register = 'eloquent', voice = 'we', audience = '' }) {
  const reg = getRegisterMeta(register);
  const langLabel = language === 'ar' ? 'العربية الفصحى' : language === 'fr' ? 'Français' : 'English';
  const styleGuide =
    language === 'ar'
      ? reg.promptGuideAr
      : language === 'fr'
        ? reg.promptGuideFr
        : reg.promptGuideEn;

  const voiceRule =
    voice === 'first'
      ? (language === 'ar' ? 'استعمل صوت الكاتب الشخصي الواعي (ضمير المتكلم بأسلوب رصين).' : 'Utilise la première personne du singulier avec maîtrise.')
      : voice === 'impersonal'
        ? (language === 'ar' ? 'استعمل أسلوباً موضوعياً محايداً (المبني للمجهول أو الإسناد العلمي).' : 'Utilise un ton impersonnel et objectif.')
        : (language === 'ar' ? 'استعمل ضمير الجمع الرصين (نرى، نخلص، نقف عند...).' : 'Utilise le « nous » de modestie éditorial.');

  const dnaBlock = getActiveVoiceDnaPrompt();

  return `أنت كاتب متمرس ومحرّر أدبي وفكري من الطراز الرفيع.
اللغة المطلوبة حصراً: ${langLabel}.
الأسلوب المحدّد مسبقاً: ${reg.labelAr} (${reg.labelFr}).
توجيهات السبك: ${styleGuide}
نبرة الكاتب: ${voiceRule}
${audience ? `الجمهور المستهدف: ${audience}.` : ''}${dnaBlock}
قواعد صارمة للكتابة البشرية الأصيلة (كسر البصمة الآلية):
1. لا تختلق أبداً أي مرجع أو كتاب أو باحث أو إحصائية غير موجودة في قائمة المراجع المعتمدة المرفقة.
2. عند الإحالة إلى مرجع معتمد من القائمة، استخدم رقمه بدقة هكذا [1] أو [2].
3. تجنب تماماً المقدمات الإنشائية المبتذلة ("في عالمنا المعاصر..." / "لا يخفى على أحد..." / "في هذا السياق..." / "مما لا شك فيه...") وادخل مباشرة في صلب الفكرة.
4. امتنع عن القوالب البنيوية الآلية المفضوحة: لا تكرر تركيب «ليس مجرد X بل Y» أو «لم يعد... بل...» أو «لا يقتصر على... بل...» (بحد أقصى مرة واحدة في كامل المقال إن اضطررت)، ولا تجعل كل العناوين الفرعية بصيغة «عنوان: شرح»، ولا تُفرط في الشرطات الطويلة (—) ولا في الثلاثيات المتوازية المصطنعة.
5. اصنع إيقاعاً بشرياً متفجّراً (Burstiness): زاوج طبيعياً بين جمل تحليلية طويلة وجمل قصيرة حادة من 4–8 كلمات، ونوّع أطوال الفقرات عمداً (لا تجعل كل الفقرات متساوية الطول)، واتخذ موقفاً فكرياً حياً مدعوماً بصور ملموسة لا بتجريدات محايدة باردة.
6. إذا تضمن النص صيغاً رياضية فاكتبها بصيغة LaTeX سليمة ($...$ و$$...$$).`;
}

/**
 * Analyseur JSON tolérant pour les réponses IA (gère les balises ```json, le texte parasite,
 * les virgules finales et les retours à la ligne bruts dans les chaînes arabes/françaises).
 */
export function safeParseEditorialJson(raw) {
  const src = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(src);
  if (parsed) return parsed;

  // Extract outermost {...}
  const firstBrace = src.indexOf('{');
  const lastBrace = src.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = src.slice(firstBrace, lastBrace + 1);
    parsed = tryParse(sliced);
    if (parsed) return parsed;

    // Repair trailing commas & unescaped newlines inside quoted strings
    const repaired = sliced
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\r?\n/g, ' ');
    parsed = tryParse(repaired);
    if (parsed) return parsed;
  }

  return null;
}

/**
 * المرحلة 2: توسيع الفكرة وبناء المخطط التحريري + زوايا المعالجة + عناوين مقترحة.
 */
export async function generateArticleArchitecture({
  topic,
  seedNotes = '',
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
  audience = '',
  references = [],
}) {
  const refsBlock = references.length > 0
    ? references.map((r, i) => formatReferenceCitation(r, i)).join('\n')
    : '(لم تُضف مراجع بعد)';

  const prompt = `الموضوع المطلوب: ${topic}
${seedNotes ? `بذور وأفكار الكاتب الأولية:\n${seedNotes}` : ''}
المراجع الحقيقية المتوفرة حالياً:
${refsBlock}

أعدّ لي ملف التخطيط العميق لهذا المقال بصيغة JSON صالحة فقط (بدون markdown خارجي ولا شرح إضافي) وفق البنية التالية:
{
  "suggestedTitles": ["عنوان 1", "عنوان 2", "عنوان 3", "عنوان 4", "عنوان 5"],
  "centralThesis": "الإشكالية المركزية والأطروحة العميقة للمقال في 2-3 جمل محكمة",
  "originalAngles": ["زاوية معالجة غير تقليدية 1", "زاوية 2", "زاوية 3"],
  "outline": [
    {"id": "sec1", "heading": "عنوان المحور", "goal": "الفكرة الجوهرية والحجة والمثال المقترح في هذا المحور"}
  ],
  "searchKeywords": ["كلمة بحث مرجعية 1", "keyword 2", "mot-clé 3"]
}`;

  const raw = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice, audience }),
    userPrompt: prompt,
    temperature: 0.45,
    maxOutputTokens: 4096,
    responseMimeType: 'application/json',
  });

  const parsed = safeParseEditorialJson(raw);
  if (parsed && typeof parsed === 'object') {
    return {
      suggestedTitles: Array.isArray(parsed.suggestedTitles) ? parsed.suggestedTitles.filter(Boolean) : [topic],
      centralThesis: String(parsed.centralThesis || '').trim(),
      originalAngles: Array.isArray(parsed.originalAngles) ? parsed.originalAngles.filter(Boolean) : [],
      outline: Array.isArray(parsed.outline)
        ? parsed.outline
            .filter((o) => o && (o.heading || o.title))
            .map((o, idx) => ({
              id: o.id || `sec_${idx + 1}`,
              heading: String(o.heading || o.title || '').trim(),
              goal: String(o.goal || o.description || '').trim(),
            }))
        : [],
      searchKeywords: Array.isArray(parsed.searchKeywords) ? parsed.searchKeywords.filter(Boolean) : [topic],
    };
  }

  // Graceful fallback if the provider returned structured prose instead of strict JSON
  const lines = String(raw || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const headings = lines
    .filter((l) => /^(?:#+|\d+[.)\-]|[-•*])\s+/.test(l))
    .slice(0, 6)
    .map((l, idx) => ({
      id: `sec_${idx + 1}`,
      heading: l.replace(/^(?:#+|\d+[.)\-]|[-•*])\s+/, '').replace(/\*\*/g, '').trim(),
      goal: '',
    }));

  return {
    suggestedTitles: [topic],
    centralThesis: lines.slice(0, 2).join(' ').slice(0, 320),
    originalAngles: [],
    outline: headings.length > 0 ? headings : [
      { id: 'sec_1', heading: language === 'ar' ? 'مدخل إشكالي' : 'Introduction problématisée', goal: topic },
      { id: 'sec_2', heading: language === 'ar' ? 'التحليل والتفكيك' : 'Analyse approfondie', goal: '' },
      { id: 'sec_3', heading: language === 'ar' ? 'آفاق وخاتمة' : 'Perspectives et conclusion', goal: '' },
    ],
    searchKeywords: [topic],
  };
}

/**
 * المرحلة 4: كتابة المقال الكامل وفق الميثاق الأسلوبي والمخطط والمراجع الحقيقية المعتمدة.
 */
export async function draftFullEditorialArticle({
  title,
  topic,
  thesis = '',
  outline = [],
  seedNotes = '',
  language = 'ar',
  register = 'eloquent',
  length = 'medium',
  voice = 'we',
  audience = '',
  references = [],
}) {
  const targetWords = EDITORIAL_LENGTHS.find((l) => l.id === length)?.words || 1300;
  const outlineText = Array.isArray(outline) && outline.length > 0
    ? outline.map((o, i) => `${i + 1}. ${o.heading} — ${o.goal || ''}`).join('\n')
    : '(ابنِ هيكلاً محكماً من مقدمة ومحاور متدرجة وخاتمة مفتوحة)';

  const refsBlock = references.length > 0
    ? references.map((r, i) => formatReferenceCitation(r, i)).join('\n')
    : '(لا توجد مراجع مرفقة — اكتب بالاعتماد على التحليل الفكري والمنطقي دون اختلاق أي مرجع أو رقم استشهاد).';

  const prompt = `اكتب مقالاً متكاملاً رصيناً جاهزاً للنشر في كتاب أو مجلة رفيعة.

العنوان: ${title || topic}
الموضوع: ${topic}
${thesis ? `الأطروحة المركزية: ${thesis}` : ''}
الطول المستهدف: حوالي ${targetWords} كلمة.
${seedNotes ? `أفكار الكاتب الخاصة الواجب إدماجها وتعميقها:\n${seedNotes}` : ''}

المخطط المعتمد:
${outlineText}

المراجع الحقيقية المعتمدة (استشهد بها حصراً بأرقامها [1]، [2]... عند الاقتضاء ولا تخترع أي مرجع من خارجها):
${refsBlock}

تنسيق الإخراج:
- اكتب نص المقال مباشرة بـ Markdown نظيف: عناوين فرعية بـ \`## \`, اقتباسات محورية بارزة بـ \`> \`, وتأكيدات متزنة بـ \`**...**\`.
- لا تكتب في البداية "إليك المقال" ولا تكرر العنوان الرئيسي في أول سطر (العنوان محفوظ في حقل مستقل).
- لا تدرج قائمة المراجع في نهاية النص لأن المنصة تولّد قائمة المراجع الموثقة تلقائياً أسفل المقال.`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice, audience }),
    userPrompt: prompt,
    temperature: 0.52,
    maxOutputTokens: 8192,
  });

  return String(text || '').trim();
}

/**
 * Extrait la dernière phrase / paragraphe de clôture d'un texte pour servir de pont organique au محور suivant.
 */
function getClosingExcerpt(text = '', maxChars = 480) {
  const paras = String(text || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith('#'));
  if (paras.length === 0) return '';
  const last = paras[paras.length - 1];
  return last.length > maxChars ? last.slice(-maxChars) : last;
}

/**
 * Assemble proprement l'introduction, chaque محور rédigé (avec son titre ##) et la conclusion en un article unifié.
 */
export function assembleArticleFromWovenParts({ intro = '', outline = [], conclusion = '' } = {}) {
  const blocks = [];
  if (String(intro || '').trim()) {
    blocks.push(String(intro).trim());
  }
  (outline || []).forEach((item) => {
    const body = String(item?.draft || '').trim();
    if (!body) return;
    const heading = String(item?.heading || '').trim();
    // Avoid duplicating heading if AI accidentally prefixed it
    const cleanedBody = heading
      ? body.replace(new RegExp(`^#{1,3}\\s*${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n+`, 'i'), '').trim()
      : body;
    blocks.push(heading ? `## ${heading}\n\n${cleanedBody}` : cleanedBody);
  });
  if (String(conclusion || '').trim()) {
    blocks.push(String(conclusion).trim());
  }
  return blocks.join('\n\n');
}

/**
 * Rédige l'introduction ou la conclusion en lien étroit avec la thèse centrale et les axes adjacents.
 */
export async function draftIntroOrConclusion({
  kind = 'intro',
  title,
  topic,
  thesis = '',
  outline = [],
  lastAxisClosing = '',
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
  audience = '',
  references = [],
}) {
  const refsBlock = references.length > 0
    ? references.map((r, i) => formatReferenceCitation(r, i)).join('\n')
    : '(بدون مراجع مرفقة)';
  const firstHeading = outline?.[0]?.heading || '';
  const outlineList = (outline || []).map((o, i) => `${i + 1}. ${o.heading}`).join('\n');

  const prompt = kind === 'intro'
    ? `اكتب مقدمة افتتاحية بليغة ومكثّفة (180 إلى 260 كلمة، فقرتان إلى ثلاث فقرات) لمقال بعنوان: "${title || topic}".
الأطروحة المركزية (الخيط الناظم): ${thesis || topic}
محاور المقال القادمة:
${outlineList}
المراجع المعتمدة:
${refsBlock}

شروط دقيقة:
- افتتح بمشهد فكري أو مفارقة جاذبة (تجنب المقدمات المبتذلة تماماً).
- اختم الفقرة الأخيرة بتمهيد عضوي سلس يقود طبيعياً إلى المحور الأول: «${firstHeading}».
- اكتب نص المقدمة فقط بدون عنوان "مقدمة" وبدون مقدمات جانبية.`
    : `اكتب خاتمة رصينة مفتوحة الآفاق (180 إلى 260 كلمة، فقرتان إلى ثلاث فقرات) لمقال بعنوان: "${title || topic}".
الأطروحة المركزية: ${thesis || topic}
آخر فقرة في المحور الأخير قبل الخاتمة (ابنِ منها جسراً انتقالياً سلساً دون تكرار حرفي):
"""
${lastAxisClosing}
"""
محاور المقال التي تمت معالجتها:
${outlineList}
المراجع المعتمدة:
${refsBlock}

شروط دقيقة:
- اربط الخاتمة عضوياً بنهاية المحور الأخير، ثم اجمع خيوط الأطروحة في نظرة تركيبية عليا تترك أثراً ذهنياً لدى القارئ.
- لا تكتب كلمة "خاتمة" كعنوان، ولا تدرج قائمة مراجع.`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice, audience }),
    userPrompt: prompt,
    temperature: 0.48,
    maxOutputTokens: 2048,
  });
  return String(text || '').trim();
}

/**
 * كتابة محور واحد بربط سياقي محكم (الذاكرة المتدحرجة للمحور السابق + الاستشراف التمهيدي للمحور اللاحق).
 */
export async function draftContextualAxis({
  title,
  topic,
  thesis = '',
  outline = [],
  axisIndex = 0,
  introText = '',
  language = 'ar',
  register = 'eloquent',
  length = 'medium',
  voice = 'we',
  audience = '',
  references = [],
}) {
  const axis = outline[axisIndex];
  if (!axis) throw new Error('المحور المطلوب غير موجود.');

  const prevAxis = axisIndex > 0 ? outline[axisIndex - 1] : null;
  const nextAxis = axisIndex < outline.length - 1 ? outline[axisIndex + 1] : null;
  const prevClosing = prevAxis?.draft
    ? getClosingExcerpt(prevAxis.draft)
    : getClosingExcerpt(introText);

  const priorSummary = outline
    .slice(0, axisIndex)
    .map((o, i) => `- المحور ${i + 1} (${o.heading}): ${o.goal || ''}`)
    .join('\n');

  const targetAxisWords = length === 'long' ? 600 : length === 'short' ? 260 : 420;
  const refsBlock = references.length > 0
    ? references.map((r, i) => formatReferenceCitation(r, i)).join('\n')
    : '(لا توجد مراجع مرفقة — لا تخترع أي مرجع أو رقم استشهاد).';

  const prompt = `أنت تكتب الآن **المحور رقم ${axisIndex + 1} من أصل ${outline.length}** داخل مقال بعنوان: "${title || topic}".

الأطروحة المركزية (الخيط الناظم للمقال كله):
${thesis || topic}

${priorSummary ? `المحاور التي كُتبت سابقاً (ممنوع تكرار حججها أو أمثلتها):\n${priorSummary}\n` : ''}
${prevClosing ? `الفقرة الختامية لما سبق مباشرة (ابنِ منها جسراً انتقالياً طبيعياً في مستهل هذا المحور):\n"""\n${prevClosing}\n"""\n` : ''}

المحور المطلوب كتابته الآن:
- العنوان: ${axis.heading}
- الهدف والحجة المركزية: ${axis.goal || '(طوّر الفكرة بعمق وتحليل محكم)'}

${nextAxis ? `المحور اللاحق الذي سيأتي بعد هذا المحور مباشرة (مهّد له عضوياً في الجملة/الفقرة الأخيرة دون الإعلان الفج عنه):\n- ${nextAxis.heading}: ${nextAxis.goal || ''}` : 'هذا هو المحور الأخير قبل الخاتمة: ارتقِ بالحجاج نحو ذروة فكرية تمهّد للخاتمة التركيبية.'}

الطول المستهدف لهذا المحور: حوالي ${targetAxisWords} كلمة.
المراجع الحقيقية المعتمدة (استشهد بها حصراً بأرقامها [1]، [2]... عند الاقتضاء):
${refsBlock}

قواعد الإخراج الصارمة:
- اكتب متن هذا المحور فقط (فقرات متماسكة ويمكن تضمين اقتباس محوري واحد مسبوق بـ > إذا خدم المعنى).
- لا تكرر عنوان المحور في السطر الأول (المنصة تضيفه تلقائياً كـ ## ${axis.heading}).
- لا تكتب مقدمة عامة للمقال ولا خاتمة عامة له؛ ركّز على هذا المحور بوصفه حلقة عضوية داخل سياق واحد متصل.`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice, audience }),
    userPrompt: prompt,
    temperature: 0.48,
    maxOutputTokens: 4096,
  });

  return String(text || '')
    .trim()
    .replace(/^#{1,3}\s*[^\n]+\n+/, (m) => (m.includes(axis.heading.slice(0, 12)) ? '' : m))
    .trim();
}

/**
 * تعميق وتوسيع محور مكتوب بالفعل مع الحفاظ التام على جسور الانتقال قبله وبعده.
 */
export async function expandContextualAxis({
  title,
  thesis = '',
  outline = [],
  axisIndex = 0,
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
  audience = '',
  references = [],
}) {
  const axis = outline[axisIndex];
  if (!axis?.draft?.trim()) {
    return draftContextualAxis({ title, topic: title, thesis, outline, axisIndex, language, register, length: 'long', voice, audience, references });
  }
  const nextAxis = axisIndex < outline.length - 1 ? outline[axisIndex + 1] : null;
  const refsBlock = references.length > 0
    ? references.map((r, i) => formatReferenceCitation(r, i)).join('\n')
    : '(بدون مراجع إضافية)';

  const prompt = `وسّع وعمّق المحور التالي بنسبة 50%–70% بأسلوب كاتب متمرس، مع إضافة مثال ملموس أو مناقشة نقدية أعمق وربط أدق بالأطروحة والمراجع المعتمدة، مع الحفاظ التام على سلاسة بدايته وتمهيده في نهايته للمحور اللاحق${nextAxis ? ` («${nextAxis.heading}»)` : ''}.

الأطروحة المركزية: ${thesis || title}
عنوان المحور: ${axis.heading}
المراجع المعتمدة:
${refsBlock}

النص الحالي للمحور:
${axis.draft}

أعد النص الموسّع لهذا المحور فقط دون تكرار العنوان.`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice, audience }),
    userPrompt: prompt,
    temperature: 0.45,
    maxOutputTokens: 4096,
  });
  return String(text || '').trim();
}

/**
 * محرك النسج المتسلسل الكامل (Sequential Contextual Weaver):
 * يكتب المقدمة ← ثم كل محور بالتتابع بذاكرة متدحرجة ← ثم الخاتمة، ويُحدّث الواجهة لحظياً بعد كل مرحلة.
 */
export async function weaveSequentialArticle({
  title,
  topic,
  thesis = '',
  outline = [],
  intro = '',
  conclusion = '',
  language = 'ar',
  register = 'eloquent',
  length = 'medium',
  voice = 'we',
  audience = '',
  references = [],
  onProgress = null,
}) {
  if (!Array.isArray(outline) || outline.length === 0) {
    throw new Error('أضف محوراً واحداً على الأقل أو اضغط «توسيع الفكرة وبناء المخطط العميق» أولاً.');
  }

  const totalSteps = outline.length + 2; // intro + N axes + conclusion
  let currentIntro = String(intro || '').trim();
  const workingOutline = outline.map((o) => ({ ...o }));

  // Step 1: Intro
  onProgress?.({ step: 1, total: totalSteps, label: 'جاري نسج المقدمة الافتتاحية وربطها بالمحور الأول...' });
  if (!currentIntro) {
    currentIntro = await draftIntroOrConclusion({
      kind: 'intro',
      title,
      topic,
      thesis,
      outline: workingOutline,
      language,
      register,
      voice,
      audience,
      references,
    });
  }
  onProgress?.({
    step: 1,
    total: totalSteps,
    label: 'تم نسج المقدمة ✓',
    intro: currentIntro,
    updatedOutline: workingOutline.map((o) => ({ ...o })),
    partialContent: assembleArticleFromWovenParts({ intro: currentIntro, outline: workingOutline, conclusion }),
  });

  // Steps 2..N+1: Each Axis sequentially with rolling previous closing + next axis lookahead
  for (let i = 0; i < workingOutline.length; i += 1) {
    const stepNum = i + 2;
    onProgress?.({
      step: stepNum,
      total: totalSteps,
      label: `جاري نسج المحور ${i + 1}/${workingOutline.length}: «${workingOutline[i].heading || '...'}»...`,
    });
    const axisBody = await draftContextualAxis({
      title,
      topic,
      thesis,
      outline: workingOutline,
      axisIndex: i,
      introText: currentIntro,
      language,
      register,
      length,
      voice,
      audience,
      references,
    });
    workingOutline[i] = { ...workingOutline[i], draft: axisBody };
    onProgress?.({
      step: stepNum,
      total: totalSteps,
      label: `تم نسج المحور ${i + 1}/${workingOutline.length} ✓`,
      intro: currentIntro,
      updatedOutline: workingOutline.map((o) => ({ ...o })),
      partialContent: assembleArticleFromWovenParts({ intro: currentIntro, outline: workingOutline, conclusion }),
    });
  }

  // Final Step: Conclusion bridged from last axis
  onProgress?.({ step: totalSteps, total: totalSteps, label: 'جاري نسج الخاتمة التركيبية المفتوحة...' });
  const lastClosing = getClosingExcerpt(workingOutline[workingOutline.length - 1]?.draft || '');
  const finalConclusion = await draftIntroOrConclusion({
    kind: 'conclusion',
    title,
    topic,
    thesis,
    outline: workingOutline,
    lastAxisClosing: lastClosing,
    language,
    register,
    voice,
    audience,
    references,
  });

  const assembled = assembleArticleFromWovenParts({
    intro: currentIntro,
    outline: workingOutline,
    conclusion: finalConclusion,
  });

  onProgress?.({
    step: totalSteps,
    total: totalSteps,
    label: 'اكتمل النسج المتسلسل المترابط للمقال ✓',
    intro: currentIntro,
    conclusion: finalConclusion,
    updatedOutline: workingOutline.map((o) => ({ ...o })),
    partialContent: assembled,
  });

  return {
    intro: currentIntro,
    outline: workingOutline,
    conclusion: finalConclusion,
    content: assembled,
  };
}

/**
 * أدوات الصقل التحريري على النص الكامل أو الفقرة المحددة.
 */
export async function polishArticleText({
  text,
  action = 'elevate',
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
  references = [],
}) {
  const actionMap = {
    cohesion: 'قم بمراجعة تحريرية شاملة للترابط والانتقالات بين محاور المقال (Cohesion Pass): عزّز الجسور الانتقالية بين نهاية كل محور وبداية المحور الذي يليه، أزل أي تكرار فكري أو لفظي بين المحاور، وحّد الإيقاع الأسلوبي وصوت الكاتب، مع الإبقاء التام على جميع العناوين الفرعية (##) والمراجع [n] دون حذف أي فكرة جوهرية.',
    anti_cliche: 'أزل تماماً كل العبارات المبتذلة والكليشيهات النمطية وعبارات الذكاء الاصطناعي المستهلكة (مثل: «في عالمنا المعاصر»، «لا يخفى على أحد»، «مما لا شك فيه»، «وفي الختام»، «بشكل عام»، «يجدر بالذكر») واستبدلها بتراكيب حية دقيقة وعميقة، مع الحفاظ على جميع الأفكار والعناوين (##) والمراجع [n].',
    elevate: 'أعد سبك النص بأسلوب أكثر بلاغة وإحكاماً ورشاقة ككاتب متمرس، مع إزالة أي تكرار أو ركاكة أو جمل مترجمة حرفياً، والحفاظ التام على جميع الأفكار والإحالات المرجعية [n].',
    deepen: 'عمّق الحجاج الفكري والتحليلي في هذا النص، أضف نقاشاً نقدياً أو مثالاً دقيقاً يثريه، واربطه بسلاسة بالمراجع المعتمدة المتاحة دون اختلاق مراجع جديدة.',
    condense: 'كثّف النص وأوجزه بنسبة تقارب 30% ليكون أكثر قوة وحدةً وتأثيراً مع الحفاظ على جوهر الأفكار وجمال السبك.',
    expand: 'وسّع هذا النص أو الفقرة بعمق فكري وأمثلة ملموسة وتفصيل متماسك ينسجم تماماً مع الأسلوب المحدّد.',
    pullquotes: 'استخرج 3 جمل محورية بليغة ومكثّفة من هذا النص تصلح كاقتباسات بارزة (Pull-Quotes) داخل تصميم الكتاب، كل جملة في سطر مسبوق بـ > .',
  };

  const refsBlock = references.length > 0
    ? `\nالمراجع المعتمدة المتاحة:\n${references.map((r, i) => formatReferenceCitation(r, i)).join('\n')}`
    : '';

  const userPrompt = `${actionMap[action] || actionMap.elevate}${refsBlock}

أعد النص المحرّر فقط دون مقدمات أو شروحات جانبية.

النص:
${text}`;

  const result = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice }),
    userPrompt,
    temperature: 0.4,
    maxOutputTokens: 8192,
  });

  return String(result || '').trim();
}

/**
 * توليد 5 عناوين بديلة احترافية لمقال أو لكتاب.
 */
export async function suggestEditorialTitles({ title, content, language = 'ar', register = 'eloquent', isBook = false }) {
  const prompt = `اقترح 5 عناوين احترافية رصينة لـ ${isBook ? 'كتاب يجمع هذه المقالات' : 'هذا المقال'} (مزيج من العنوان الأدبي البليغ، والتحليلي العميق، والأكاديمي الرصين).
أعد النتيجة بصيغة JSON صالحة فقط: {"titles":["...","...","...","...","..."]}.

العنوان الحالي: ${title || '(غير محدد)'}
مقتطف من المحتوى:
${String(content || '').slice(0, 2200)}`;

  const raw = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register }),
    userPrompt: prompt,
    temperature: 0.6,
    maxOutputTokens: 1024,
    responseMimeType: 'application/json',
  });
  const parsed = safeParseEditorialJson(raw);
  if (Array.isArray(parsed?.titles)) return parsed.titles.filter(Boolean);
  return String(raw || '')
    .split('\n')
    .map((l) => l.replace(/^(?:\d+[.)\-]|[-•*])\s*/, '').replace(/^["'«]+|["'»]+$/g, '').trim())
    .filter((l) => l.length > 4)
    .slice(0, 5);
}

/**
 * كتابة مقدمة (تصدير) متماسكة للكتاب تربط بين أبوابه وفصوله.
 */
export async function generateBookPreface({ bookTitle, subtitle, author, language = 'ar', register = 'eloquent', parts = [] }) {
  const structure = parts
    .map((p, idx) => `الباب ${idx + 1}: ${p.title}\n` + (p.chapters || []).map((c, ci) => `  - الفصل ${ci + 1}: ${c.title}`).join('\n'))
    .join('\n');

  const prompt = `اكتب مقدمة (تصدير مؤلف) رصينة ومؤثرة في حدود 350-450 كلمة لكتاب بعنوان: "${bookTitle}"${subtitle ? ` — ${subtitle}` : ''} للمؤلف ${author || 'المؤلف'}.
اربط فيها بذكاء بين أبواب الكتاب وفصوله التالية وبيّن الخيط الناظم بينها ورسالة الكتاب للقارئ:
${structure}

أعد نص المقدمة مباشرة دون عبارات تمهيدية.`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice: 'first' }),
    userPrompt: prompt,
    temperature: 0.5,
    maxOutputTokens: 2048,
  });
  return String(text || '').trim();
}

// ─── 1B. Extract Author Voice DNA from Sample Writings ───────────────────────

export async function extractAuthorVoiceDna({ sampleText, bannedPhrases = '', language = 'ar' }) {
  const prompt = `حلّل بدقة البصمة الأسلوبية واللغوية (Voice DNA) لهذا الكاتب انطلاقاً من عيّنة كتاباته التالية.
أعد النتيجة بصيغة JSON صالحة فقط بدون نص خارجي:
{
  "signatureStyle": "وصف دقيق ومكثّف في جملتين لهوية أسلوب الكاتب ونبرته المعجمية والفكرية",
  "cadence": "وصف إيقاع الجمل (طولها، توازنها، استخدام الاستفهام أو التضاد أو الجمل القصيرة الحاسمة)",
  "toneRules": ["قاعدة أسلوبية 1", "قاعدة أسلوبية 2", "قاعدة أسلوبية 3", "قاعدة أسلوبية 4"],
  "bannedPhrases": ["عبارة تتنافر مع أسلوبه 1", "عبارة 2", "عبارة 3"]
}

عيّنة كتابات الكاتب:
"""
${String(sampleText || '').slice(0, 3500)}
"""
${bannedPhrases ? `عبارات صرّح الكاتب أنه يكرهها: ${bannedPhrases}` : ''}`;

  const raw = await callSelfLearningAI({
    systemPrompt: `أنت ناقد أسلوبي متخصص في تحليل بصمة الكتّاب (${language === 'ar' ? 'العربية الفصحى' : 'Français'}).`,
    userPrompt: prompt,
    temperature: 0.3,
    maxOutputTokens: 2048,
    responseMimeType: 'application/json',
  });

  const parsed = safeParseEditorialJson(raw) || {};
  const userBanned = String(bannedPhrases || '')
    .split(/[،,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    enabled: true,
    sampleExcerpt: String(sampleText || '').slice(0, 800),
    signatureStyle: String(parsed.signatureStyle || 'أسلوب رصين متزن يجمع بين العمق التحليلي والوضوح البلاغي.').trim(),
    cadence: String(parsed.cadence || 'مزج متوازن بين الجمل التحليلية والجمل الختامية الحاسمة.').trim(),
    toneRules: Array.isArray(parsed.toneRules) ? parsed.toneRules.filter(Boolean) : [],
    bannedPhrases: Array.from(new Set([...userBanned, ...(Array.isArray(parsed.bannedPhrases) ? parsed.bannedPhrases : [])])).slice(0, 12),
    updatedAt: new Date().toISOString(),
  };
}

// ─── 2. Council of 3 Critics (مجلس النقّاد الثلاثة) ──────────────────────────

export async function runCouncilOfCritics({ title, thesis = '', content, language = 'ar', register = 'eloquent', references = [] }) {
  const prompt = `اقرأ هذا المقال بعين **مجلس من 3 نقّاد صارمين ومحترفين**، وأعد تقريراً دقيقاً بصيغة JSON صالحة فقط:
{
  "overallScore": 8.4,
  "devilAdvocate": {
    "score": 8,
    "verdict": "تقييم موجز لقوة الحجاج",
    "issues": ["ثغرة منطقية أو اعتراض محتمل لم يُجب عنه 1", "اعتراض 2"],
    "recommendation": "تعديل محدد وعملي لتقوية الحجاج والرد على الاعتراض"
  },
  "rhetoricEditor": {
    "score": 8.5,
    "verdict": "تقييم موجز للسبك والبلاغة",
    "issues": ["عبارة مكررة أو ركيكة أو افتتاحية ضعيفة 1", "ملاحظة أسلوبية 2"],
    "recommendation": "تعديل بلاغي ملموس لرفع الجزالة والإيقاع"
  },
  "smartReader": {
    "score": 8.5,
    "verdict": "تقييم موجز لتجربة القراءة والانشداد",
    "issues": ["موضع يبرد فيه الإيقاع أو يحتاج مثالاً حياً 1", "ملاحظة 2"],
    "recommendation": "تعديل محدد لإحياء الإيقاع أو إضافة مثال ملموس"
  }
}

العنوان: ${title || '(غير محدد)'}
الأطروحة: ${thesis || '(غير محددة)'}
عدد المراجع المعتمدة: ${(references || []).length}
المقال:
"""
${String(content || '').slice(0, 7500)}
"""`;

  const raw = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register }),
    userPrompt: prompt,
    temperature: 0.35,
    maxOutputTokens: 3072,
    responseMimeType: 'application/json',
  });

  const parsed = safeParseEditorialJson(raw);
  if (parsed && (parsed.devilAdvocate || parsed.rhetoricEditor || parsed.smartReader)) {
    return parsed;
  }
  throw new Error('تعذر تحليل تقرير مجلس النقّاد — يرجى المحاولة مجدداً.');
}

export async function applyCriticRecommendation({ content, criticLabel, recommendation, language = 'ar', register = 'eloquent', voice = 'we', references = [] }) {
  const refsBlock = references.length > 0
    ? `\nالمراجع المعتمدة:\n${references.map((r, i) => formatReferenceCitation(r, i)).join('\n')}`
    : '';
  const prompt = `طبّق التوصية النقدية التالية بدقة واحترافية على نص المقال، مع الحفاظ على جميع العناوين الفرعية (##) والمراجع [n] وهوية الكاتب، ثم أعد نص المقال المنقّح كاملاً دون شروحات جانبية.

الناقد: ${criticLabel}
التوصية المطلوب تطبيقها: ${recommendation}${refsBlock}

المقال الحالي:
${content}`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice }),
    userPrompt: prompt,
    temperature: 0.4,
    maxOutputTokens: 8192,
  });
  return String(text || '').trim();
}

// ─── 3. Live Client-Side Anti-AI & Rhythm Radar (فوري 0ms) ──────────────────

const CLICHE_PATTERNS = [
  // Arabic overused clichés / AI-isms
  'في عالمنا المعاصر', 'في عصرنا الحديث', 'في عصرنا الحالي', 'في ظل التطورات', 'لا يخفى على أحد',
  'مما لا شك فيه', 'في نهاية المطاف', 'وفي الختام', 'ختاماً يمكن القول', 'جدير بالذكر',
  'يجدر بالذكر', 'بشكل عام', 'من ناحية أخرى', 'علاوة على ذلك', 'تلعب دوراً محورياً', 'يلعب دوراً محورياً',
  'سلاح ذو حدين', 'في هذا السياق', 'يُعدّ من أهم', 'تُعدّ من أهم',
  // French overused AI-isms
  'dans un monde en constante évolution', 'il est indéniable que', 'force est de constater',
  'en conclusion', 'en somme', 'à l’ère du numérique', 'joue un rôle crucial', 'arme à double tranchant',
];

export function analyzeEditorialRadar(content = '', references = []) {
  const raw = String(content || '');
  const totalWords = countArticleWords(raw);
  if (totalWords === 0) {
    return {
      score: 0,
      totalWords: 0,
      cliches: [],
      sections: [],
      sectionImbalance: false,
      avgSentenceWords: 0,
      rhythmVariety: '—',
      citationCount: 0,
      uniqueCitations: 0,
      totalRefs: (references || []).length,
    };
  }

  // 1. Detect clichés
  const lower = raw.toLowerCase();
  const cliches = [];
  CLICHE_PATTERNS.forEach((phrase) => {
    const idx = lower.indexOf(phrase.toLowerCase());
    if (idx !== -1) {
      const count = lower.split(phrase.toLowerCase()).length - 1;
      cliches.push({ phrase, count });
    }
  });

  // 2. Section balance across ## headings
  const parts = raw.split(/^##\s+/m);
  const sections = [];
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i += 1) {
      const lines = parts[i].split('\n');
      const heading = (lines[0] || '').trim();
      const body = lines.slice(1).join('\n');
      sections.push({ heading, words: countArticleWords(body) });
    }
  }
  const secWords = sections.map((s) => s.words).filter((w) => w > 0);
  const maxSec = secWords.length ? Math.max(...secWords) : 0;
  const minSec = secWords.length ? Math.min(...secWords) : 0;
  const sectionImbalance = secWords.length >= 2 && maxSec > Math.max(120, minSec * 2.4);

  // 3. Sentence cadence / rhythm variety
  const plain = raw.replace(/^#{1,4}\s+.+$/gm, '').replace(/\[(\d{1,2})\]/g, '');
  const sentences = plain.split(/[.!؟?\n]+/).map((s) => countArticleWords(s)).filter((w) => w >= 3);
  const avgSentenceWords = sentences.length
    ? Math.round(sentences.reduce((a, b) => a + b, 0) / sentences.length)
    : 0;
  const hasShort = sentences.some((w) => w <= 10);
  const hasLong = sentences.some((w) => w >= 22);
  const rhythmVariety = sentences.length < 3
    ? 'قصير'
    : (hasShort && hasLong ? 'متنوّع ورشيق' : avgSentenceWords > 26 ? 'جمل طويلة متكررة' : 'متوسط الرتابة');

  // 4. Citations distribution
  const citeMatches = Array.from(raw.matchAll(/\[(\d{1,2})\]/g)).map((m) => Number(m[1]));
  const uniqueCitations = new Set(citeMatches).size;

  // Composite editorial score (0..100)
  let score = 88;
  score -= Math.min(28, cliches.reduce((s, c) => s + c.count * 6, 0));
  if (sectionImbalance) score -= 9;
  if (rhythmVariety === 'متنوّع ورشيق') score += 7;
  if (avgSentenceWords > 30) score -= 8;
  if ((references || []).length > 0 && uniqueCitations === 0) score -= 10;
  else if (uniqueCitations > 0) score += 5;
  if (totalWords < 180) score -= 12;
  score = Math.max(25, Math.min(100, Math.round(score)));

  return {
    score,
    totalWords,
    cliches,
    sections,
    sectionImbalance,
    avgSentenceWords,
    rhythmVariety,
    citationCount: citeMatches.length,
    uniqueCitations,
    totalRefs: (references || []).length,
  };
}

const CLICHE_FALLBACK_MAP = {
  'في عالمنا المعاصر': 'في واقعنا الراهن',
  'في عصرنا الحديث': 'في زمننا الحاضر',
  'في عصرنا الحالي': 'في راهننا الفكري',
  'في ظل التطورات': 'في خضم التحولات',
  'لا يخفى على أحد': 'يدرك المتأمّل',
  'مما لا شك فيه': 'من الجليّ',
  'في نهاية المطاف': 'في محصّلة الأمر',
  'وفي الختام': 'وإجمالاً للقول',
  'ختاماً يمكن القول': 'وتأسيساً على ما سبق',
  'جدير بالذكر': 'يُلاحظ هنا',
  'يجدر بالذكر': 'حريّ بالتنبيه',
  'بشكل عام': 'على وجه الإجمال',
  'من ناحية أخرى': 'وعلى صعيد موازٍ',
  'علاوة على ذلك': 'وفضلاً عن هذا',
  'تلعب دوراً محورياً': 'تؤدّي وظيفة تأسيسية',
  'يلعب دوراً محورياً': 'يؤدّي وظيفة تأسيسية',
  'سلاح ذو حدين': 'أداة مزدوجة الأثر',
  'في هذا السياق': 'ضمن هذا الأفق',
  'يُعدّ من أهم': 'يأتي في طليعة',
  'تُعدّ من أهم': 'تأتي في طليعة',
  'dans un monde en constante évolution': 'dans le contexte actuel',
  'il est indéniable que': 'on observe clairement que',
  'force est de constater': 'l’analyse révèle',
  'en conclusion': 'en définitive',
  'en somme': 'au terme de cette analyse',
  'à l’ère du numérique': 'à l’heure des écrans',
  'joue un rôle crucial': 'exerce une fonction décisive',
  'arme à double tranchant': 'instrument ambivalent',
};

function applyFallbackClicheSweep(text, phrases) {
  let out = String(text || '');
  for (const phrase of phrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const replacement = CLICHE_FALLBACK_MAP[phrase] || '';
    out = out.replace(new RegExp(escaped, 'gi'), replacement);
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * تنظيف جراحي ذكي للكليشيهات المرصودة:
 * يعيد صياغة الفقرات المصابة فقط (لا المقال كاملاً) في ثوانٍ معدودة دون المساس بباقي النص أو اقتطاعه،
 * مع ضمان إزالة 100% من العبارات النمطية المرصودة.
 */
export async function cleanArticleCliches({
  content,
  cliches = [],
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
}) {
  const raw = String(content || '');
  if (!raw.trim()) return { cleanedContent: raw, cleanedParagraphsCount: 0, removedCount: 0 };

  const targetPhrases = (Array.isArray(cliches) && cliches.length > 0
    ? cliches.map((c) => (typeof c === 'string' ? c : c?.phrase)).filter(Boolean)
    : analyzeEditorialRadar(raw).cliches.map((c) => c.phrase)
  );

  if (targetPhrases.length === 0) {
    return { cleanedContent: raw, cleanedParagraphsCount: 0, removedCount: 0 };
  }

  // Split preserving exact blank-line separators so untouched paragraphs stay byte-identical
  const tokens = raw.split(/(\n\n+)/);
  const flagged = [];
  for (let i = 0; i < tokens.length; i += 2) {
    const para = tokens[i];
    const lower = para.toLowerCase();
    const hits = targetPhrases.filter((p) => lower.includes(p.toLowerCase()));
    if (hits.length > 0) {
      flagged.push({ tokenIndex: i, text: para, hits });
    }
  }

  if (flagged.length === 0) {
    return { cleanedContent: raw, cleanedParagraphsCount: 0, removedCount: 0 };
  }

  const beforeTotal = flagged.reduce(
    (sum, item) => sum + item.hits.reduce((s, p) => s + (item.text.toLowerCase().split(p.toLowerCase()).length - 1), 0),
    0
  );

  // Surgical AI rewrite of ONLY the flagged paragraphs
  try {
    const payloadJson = flagged.map((f, idx) => ({
      id: idx,
      clichesToRemove: f.hits,
      paragraph: f.text,
    }));

    const userPrompt = `أنت محرّر أدبي صارم. أمامك فقرات محدّدة من مقال تحتوي على عبارات نمطية/كليشيهات يجب استئصالها تماماً.
المطلوب:
1. أعد صياغة كل فقرة بحيث تختفي منها العبارات المذكورة في clichesToRemove نهائياً دون استبدالها بأي عبارة نمطية أخرى (مثل: «في عالمنا المعاصر»، «لا يخفى على أحد»، «مما لا شك فيه»، «في هذا السياق»، «بشكل عام»، «يجدر بالذكر»، «وفي الختام»).
2. حافظ تماماً على المعنى والفكرة والنبرة وجميع الإحالات المرجعية [n] وعلامات العناوين (##) أو الاقتباس (>).
3. أعد النتيجة بصيغة JSON صالحة فقط بدون أي شرح خارجي:
{"rewrites":[{"id":0,"paragraph":"الفقرة المنقّحة..."}]}

الفقرات المطلوب تنظيفها:
${JSON.stringify(payloadJson, null, 2)}`;

    const aiRaw = await callSelfLearningAI({
      systemPrompt: buildStyleCharterSystem({ language, register, voice }),
      userPrompt,
      temperature: 0.35,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
    });

    const parsed = safeParseEditorialJson(aiRaw);
    const rewrites = Array.isArray(parsed?.rewrites) ? parsed.rewrites : [];
    rewrites.forEach((rw) => {
      const idx = Number(rw?.id);
      const nextPara = String(rw?.paragraph || '').trim();
      if (Number.isInteger(idx) && flagged[idx] && nextPara.length > 10) {
        tokens[flagged[idx].tokenIndex] = nextPara;
      }
    });
  } catch (err) {
    console.warn('[cleanArticleCliches] AI surgical rewrite fallback:', err?.message || err);
  }

  // Guarantee pass: ensure zero detected clichés survive in flagged paragraphs
  flagged.forEach((f) => {
    const cur = tokens[f.tokenIndex];
    const stillHas = CLICHE_PATTERNS.filter((p) => cur.toLowerCase().includes(p.toLowerCase()));
    if (stillHas.length > 0) {
      tokens[f.tokenIndex] = applyFallbackClicheSweep(cur, stillHas);
    }
  });

  return {
    cleanedContent: tokens.join(''),
    cleanedParagraphsCount: flagged.length,
    removedCount: beforeTotal,
  };
}

// ─── 5. Multi-Format Publisher (Podcast / Thread / Executive Summary) ────────

export async function repurposeArticleFormat({ title, content, format = 'thread', language = 'ar', register = 'eloquent' }) {
  const formatPrompts = {
    thread: `حوّل هذا المقال إلى سلسلة منشورات فكرية عميقة وجذابة (6 إلى 8 منشورات مرقّمة 1/7، 2/7...) صالحة للنشر على LinkedIn أو X أو Facebook دون تسطيح الفكرة:
- المنشور 1: خطّاف فكري قوي (Hook) يطرح المفارقة.
- المنشورات الوسطى: كل منشور يحمل فكرة مركّزة + جملة بليغة قابلة للاقتباس.
- المنشور الأخير: خلاصة مؤثرة وسؤال مفتوح للنقاش.`,

    podcast: `حوّل هذا المقال إلى نص حلقة بودكاست أو فيديو فكري رصين (4–6 دقائق قراءة مسموعة):
- أضف إشارات إلقاء خفيفة بين قوسين مثل [وقفة قصيرة]، [نبرة تساؤل]، [تركيز].
- اجعل الجمل طبيعية للإلقاء الصوتي مع الحفاظ على رصانة الفكر وبلاغة الأسلوب.`,

    executive: `لخّص هذا المقال في بطاقة فكرية تنفيذية فاخرة تضم:
1. **الفكرة المركزية في جملتين**
2. **أقوى 5 خلاصات مركّزة**
3. **3 اقتباسات ذهبية** من روح المقال
4. **سؤال تأملي للقارئ**`,
  };

  const prompt = `${formatPrompts[format] || formatPrompts.thread}

العنوان: ${title || ''}
نص المقال:
${String(content || '').slice(0, 7500)}`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register }),
    userPrompt: prompt,
    temperature: 0.5,
    maxOutputTokens: 4096,
  });
  return String(text || '').trim();
}

// ─── 6. Organic Quote Weaving from Personal Vault ────────────────────────────

export async function weaveQuoteIntoArticle({ content, quoteText, quoteAuthor = '', language = 'ar', register = 'eloquent', voice = 'we' }) {
  const prompt = `ادمج الشاهد/المقولة التالية **عضوياً وبسلاسة أدبية عالية** في أنسب موضع داخل هذا المقال بحيث يخدم الحجاج ويعزّز جمال النص دون إقحام مصطنع، ثم أعد النص الكامل مع الحفاظ على العناوين الفرعية (##) والمراجع [n].

الشاهد المطلوب دمجه:
«${quoteText}»${quoteAuthor ? ` — ${quoteAuthor}` : ''}

المقال الحالي:
${content}`;

  const text = await callSelfLearningAI({
    systemPrompt: buildStyleCharterSystem({ language, register, voice }),
    userPrompt: prompt,
    temperature: 0.42,
    maxOutputTokens: 8192,
  });
  return String(text || '').trim();
}

// ─── 7. Stylometry & Deep Humanizer Engine (مُختبر الأنسنة وكسر البصمة الآلية) ─

const NOT_JUST_BUT_PATTERNS = [
  /ليس\s+(?:مجرد|فقط|مقصوراً)[^.!\n؟?]{3,90}(?:بل|وإنما)/g,
  /ليست\s+(?:مجرد|فقط)[^.!\n؟?]{3,90}(?:بل|وإنما)/g,
  /لم\s+يعد[^.!\n؟?]{3,80}مجرد[^.!\n؟?]{3,80}(?:بل|وإنما)/g,
  /لا\s+يقتصر\s+على[^.!\n؟?]{3,90}(?:بل|وإنما)/g,
  /لا\s+تقتصر\s+على[^.!\n؟?]{3,90}(?:بل|وإنما)/g,
  /لا\s+يُعدّ?\s+مجرد[^.!\n؟?]{3,90}(?:بل|وإنما)/g,
  /non\s+seulement[^.!\n?]{3,90}mais/gi,
  /ne\s+se\s+limite\s+pas[^.!\n?]{3,90}mais/gi,
  /n’est\s+pas\s+(?:seulement|simplement)[^.!\n?]{3,90}mais/gi,
];

const ROBOTIC_OPENERS = [
  'ومع ذلك', 'علاوة على ذلك', 'وبالتالي', 'ومن ثم', 'في الختام', 'وفي الختام',
  'من ناحية أخرى', 'في هذا السياق', 'تجدر الإشارة', 'يجدر بالذكر', 'جدير بالذكر',
  'بشكل عام', 'في نهاية المطاف', 'إن هذه', 'إن هذا', 'en outre', 'par ailleurs',
  'de plus', 'en conclusion', 'force est de constater', 'il convient de noter',
];

/**
 * تحليل أسلوبي-إحصائي فوري (0ms) يحاكي مؤشرات كواشف الذكاء الاصطناعي الحديثة:
 * - Burstiness (الانحراف المعياري لطول الجمل σ)
 * - Paragraph Length Variance (تباين طول الفقرات)
 * - Lexical Diversity (MATTR - التنوع المعجمي)
 * - Structural AI Tells (ليس مجرد.. بل / عناوين X: Y / شرطات طويلة / بدايات مكررة / كليشيهات)
 * - Top 4 Robotic Sentences للتعديل اليدوي السريع (Human-in-the-Loop)
 */
export function analyzeStylometryHumanity(content = '', references = []) {
  const raw = String(content || '');
  const totalWords = countArticleWords(raw);
  if (totalWords < 25) {
    return {
      humanityScore: 0,
      verdict: 'نص قصير جداً للتحليل',
      burstinessStdDev: 0,
      burstinessLabel: '—',
      paragraphCv: 0,
      paragraphLabel: '—',
      lexicalDiversity: 0,
      structuralTells: [],
      roboticSentences: [],
    };
  }

  const radar = analyzeEditorialRadar(raw, references);

  // 1. Sentence lengths & Burstiness (standard deviation σ)
  const plainBody = raw
    .replace(/^#{1,4}\s+.+$/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\[(\d{1,2})\]/g, '');
  const rawSentences = plainBody
    .split(/(?<=[.!؟?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => countArticleWords(s) >= 3);

  const sentLengths = rawSentences.map((s) => countArticleWords(s));
  const meanSent = sentLengths.length
    ? sentLengths.reduce((a, b) => a + b, 0) / sentLengths.length
    : 0;
  const varianceSent = sentLengths.length > 1
    ? sentLengths.reduce((acc, len) => acc + (len - meanSent) ** 2, 0) / sentLengths.length
    : 0;
  const burstinessStdDev = Number(Math.sqrt(varianceSent).toFixed(1));
  const burstinessLabel =
    burstinessStdDev >= 8.5
      ? 'بشري متنوّع ومُتفجّر'
      : burstinessStdDev >= 5.5
        ? 'متوسط الرتابة'
        : 'رتيب آلي (أطوال متقاربة)';

  // 2. Paragraph length variance (Coefficient of Variation %)
  const paragraphs = raw
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter((p) => p && !/^#{1,4}\s+/.test(p));
  const paraLens = paragraphs.map((p) => countArticleWords(p)).filter((w) => w >= 5);
  const meanPara = paraLens.length ? paraLens.reduce((a, b) => a + b, 0) / paraLens.length : 0;
  const stdPara = paraLens.length > 1
    ? Math.sqrt(paraLens.reduce((acc, len) => acc + (len - meanPara) ** 2, 0) / paraLens.length)
    : 0;
  const paragraphCv = meanPara > 0 ? Math.round((stdPara / meanPara) * 100) : 0;
  const paragraphLabel =
    paraLens.length < 3
      ? 'فقرات قليلة'
      : paragraphCv >= 32
        ? 'تفاوت طبيعي بشري'
        : paragraphCv >= 18
          ? 'تفاوت متوسط'
          : 'تماثل هندسي مريب';

  // 3. Moving-Average Lexical Diversity (MATTR window = 50 words)
  const words = plainBody
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  let lexicalDiversity = 0;
  if (words.length > 0) {
    const win = Math.min(50, words.length);
    let sumRatio = 0;
    const steps = Math.max(1, words.length - win + 1);
    for (let i = 0; i < steps; i += 1) {
      sumRatio += new Set(words.slice(i, i + win)).size / win;
    }
    lexicalDiversity = Math.round((sumRatio / steps) * 100);
  }

  // 4. Structural AI Tells
  let notJustButCount = 0;
  NOT_JUST_BUT_PATTERNS.forEach((rx) => {
    const m = raw.match(rx);
    if (m) notJustButCount += m.length;
  });

  const headings = Array.from(raw.matchAll(/^#{2,3}\s+(.+)$/gm)).map((m) => m[1].trim());
  const colonHeadingsCount = headings.filter((h) => /[:：]/.test(h)).length;
  const colonHeadingsRatio = headings.length >= 2 ? colonHeadingsCount / headings.length : 0;

  const emDashCount = (raw.match(/—|–/g) || []).length;
  const emDashPer500 = totalWords > 0 ? Number(((emDashCount / totalWords) * 500).toFixed(1)) : 0;

  let repetitiveOpeners = 0;
  for (let i = 1; i < paragraphs.length; i += 1) {
    const w1 = paragraphs[i - 1].split(/\s+/)[0] || '';
    const w2 = paragraphs[i].split(/\s+/)[0] || '';
    if (w1 && w1 === w2 && w1.length >= 2) repetitiveOpeners += 1;
  }

  const structuralTells = [];
  if (notJustButCount >= 2) {
    structuralTells.push({
      id: 'not_just_but',
      label: `قالب «ليس مجرد... بل...» (${notJustButCount}×)`,
      severity: notJustButCount >= 4 ? 'high' : 'med',
      tip: 'أكثر بصمة تكشف النماذج اللغوية؛ استبدلها بأحكام مباشرة أو تساؤل.',
    });
  }
  if (headings.length >= 2 && colonHeadingsRatio >= 0.5) {
    structuralTells.push({
      id: 'colon_headings',
      label: `عناوين نمطية بنقطتين (${colonHeadingsCount}/${headings.length})`,
      severity: 'med',
      tip: 'نوّع العناوين بين عنوان قصير وسؤال وعنوان بلا نقطتين.',
    });
  }
  if (emDashPer500 >= 4) {
    structuralTells.push({
      id: 'em_dash',
      label: `إفراط في الشرطات الطويلة — (${emDashCount}×)`,
      severity: 'med',
      tip: 'الاعتماد الكثيف على (—) علامة شائعة للنصوص الآلية؛ استعمل الفواصل أو جملتين مستقلتين.',
    });
  }
  if (radar.cliches.length > 0) {
    const totalCl = radar.cliches.reduce((s, c) => s + c.count, 0);
    structuralTells.push({
      id: 'cliches',
      label: `عبارات وكليشيهات آلية (${totalCl}×)`,
      severity: 'high',
      tip: 'استأصلها فوراً عبر الأنسنة أو التنظيف الجراحي.',
    });
  }
  if (repetitiveOpeners >= 2) {
    structuralTells.push({
      id: 'openers',
      label: `تكرار بدايات الفقرات (${repetitiveOpeners}×)`,
      severity: 'low',
      tip: 'ابدأ كل فقرة بمدخل تركيبي مختلف (فعل، ظرف، استفهام، مشهد).',
    });
  }
  if (paraLens.length >= 4 && paragraphCv < 18) {
    structuralTells.push({
      id: 'para_symmetry',
      label: `تماثل هندسي لطول الفقرات (${paragraphCv}%)`,
      severity: 'med',
      tip: 'اخلط بين فقرة عميقة مطوّلة وفقرة قصيرة خاطفة من سطرين.',
    });
  }

  // 5. Score top 4 most robotic sentences for 2-minute Human-in-the-Loop touch
  const scoredSentences = rawSentences
    .filter((s) => s.length >= 35 && s.length <= 340)
    .map((sentence) => {
      let risk = 0;
      const reasons = [];
      const low = sentence.toLowerCase();
      if (NOT_JUST_BUT_PATTERNS.some((rx) => { rx.lastIndex = 0; return rx.test(sentence); })) {
        risk += 40;
        reasons.push('قالب «ليس مجرد.. بل»');
      }
      const clicheHit = CLICHE_PATTERNS.find((p) => low.includes(p.toLowerCase()));
      if (clicheHit) {
        risk += 35;
        reasons.push(`كليشيه «${clicheHit}»`);
      }
      if (ROBOTIC_OPENERS.some((op) => low.startsWith(op.toLowerCase()))) {
        risk += 22;
        reasons.push('بداية انتقالية نمطية');
      }
      if ((sentence.match(/—|–/g) || []).length >= 2) {
        risk += 18;
        reasons.push('شرطات اعتراضية مكررة');
      }
      const wLen = countArticleWords(sentence);
      if (wLen >= 20 && wLen <= 28 && Math.abs(wLen - meanSent) <= 3 && burstinessStdDev < 7) {
        risk += 12;
        reasons.push('إيقاع طولي رتيب');
      }
      return { text: sentence, risk, reasons };
    })
    .filter((s) => s.risk >= 18)
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 4);

  // 6. Composite Humanity Score (0..100%)
  let humanityScore = 84;
  if (burstinessStdDev >= 9) humanityScore += 9;
  else if (burstinessStdDev >= 6.5) humanityScore += 3;
  else if (burstinessStdDev < 5) humanityScore -= 16;
  else humanityScore -= 8;

  if (paraLens.length >= 3) {
    if (paragraphCv >= 32) humanityScore += 5;
    else if (paragraphCv < 18) humanityScore -= 11;
  }
  if (lexicalDiversity >= 82) humanityScore += 5;
  else if (lexicalDiversity < 68) humanityScore -= 9;

  humanityScore -= Math.min(24, notJustButCount * 6);
  if (headings.length >= 2 && colonHeadingsRatio >= 0.5) humanityScore -= 8;
  if (emDashPer500 >= 4) humanityScore -= 7;
  humanityScore -= Math.min(20, radar.cliches.reduce((s, c) => s + c.count * 5, 0));
  if (repetitiveOpeners >= 2) humanityScore -= 5;

  humanityScore = Math.max(18, Math.min(99, Math.round(humanityScore)));

  const verdict =
    humanityScore >= 82
      ? 'نَفَس بشري أصيل (مخاطرة كشف منخفضة جداً)'
      : humanityScore >= 62
        ? 'بشري متوسط (يُنصح بكسر بعض الأنماط)'
        : 'بصمة آلية مرتفعة (يحتاج تمريرة أنسنة عميقة)';

  return {
    humanityScore,
    verdict,
    burstinessStdDev,
    burstinessLabel,
    paragraphCv,
    paragraphLabel,
    lexicalDiversity,
    structuralTells,
    roboticSentences: scoredSentences,
  };
}

/**
 * استبدال جملة محددة داخل المقال بدقة (للتعديل اليدوي السريع في 2 دقيقة).
 */
export function replaceSentenceInArticle(content = '', targetSentence = '', replacementSentence = '') {
  const src = String(content || '');
  const target = String(targetSentence || '').trim();
  const replacement = String(replacementSentence || '').trim();
  if (!target || !replacement) return src;
  const idx = src.indexOf(target);
  if (idx === -1) return src;
  return src.slice(0, idx) + replacement + src.slice(idx + target.length);
}

/**
 * محرك الأنسنة العميقة متعدد المراحل (Section-by-Section Deep Humanizer):
 * - يقسّم المقال الطويل إلى مقاطع (مقدمة + محاور ##) لعدم اقتطاع أي حرف حتى في مقالات 3000 كلمة.
 * - يضخّ «بذرة التجربة الحية» (موقف شخصي، رأي جريء، مثال محلي) عضوياً في المقاطع المناسبة.
 * - يرفع التنوع الإيقاعي (Burstiness) والحيرة اللغوية (Perplexity) بحرارة مدروسة (0.72).
 * - يستأصل قوالب «ليس مجرد.. بل»، عناوين النقطتين المتكررة، الشرطات الطويلة، والكليشيهات.
 */
export async function runDeepHumanizerPass({
  content,
  title = '',
  language = 'ar',
  register = 'eloquent',
  voice = 'we',
  references = [],
  intensity = 'balanced', // balanced | deep
  anchors = {}, // { scene, boldOpinion, concreteExample }
  onProgress,
}) {
  const raw = String(content || '').trim();
  if (!raw) throw new Error('لا يوجد نص لتطبيق الأنسنة عليه.');

  // Split by ## headings so every section is processed in full without token truncation
  const rawChunks = raw.split(/(?=^##\s+)/m).map((c) => c.trim()).filter(Boolean);
  const chunks = rawChunks.length > 0 ? rawChunks : [raw];
  const totalSteps = chunks.length;

  const anchorEntries = [
    anchors?.scene?.trim() ? { kind: 'مشهد أو تجربة حية للكاتب', text: anchors.scene.trim() } : null,
    anchors?.boldOpinion?.trim() ? { kind: 'موقف أو رأي جريء خاص بالكاتب', text: anchors.boldOpinion.trim() } : null,
    anchors?.concreteExample?.trim() ? { kind: 'مثال محلي ملموس من بيئة الكاتب', text: anchors.concreteExample.trim() } : null,
  ].filter(Boolean);

  const refsBlock = references.length > 0
    ? `\nالمراجع المعتمدة (حافظ على أرقامها [n] بدقة دون اختلاق مراجع):\n${references.map((r, i) => formatReferenceCitation(r, i)).join('\n')}`
    : '';

  const intensityInstruction =
    intensity === 'deep'
      ? 'أعد صياغة التراكيب بجرأة أدبية أكبر: فكّك الجمل الملساء المتوقعة، استعمل جملاً قصيرة حادة من 4–7 كلمات تتخلل الفقرات، أدرج فقرة قصيرة خاطفة من جملة واحدة لكسر تماثل الفقرات، واستبدل التجريد العام بتعبيرات حية محسوسة وصوت كاتب ذي موقف واضح.'
      : 'حافظ على الرصانة الفكرية والمستوى اللغوي الراقي مع كسر التماثل الآلي: نوّع أطوال الجمل والفقرات بوضوح، وأزل أي صياغة تبدو آلية أو متوقعة.';

  const rewrittenChunks = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const headingMatch = chunk.match(/^##\s+(.+)/);
    const labelName = headingMatch ? `«${headingMatch[1].slice(0, 38)}»` : (i === 0 ? 'المقدمة' : `المقطع ${i + 1}`);

    onProgress?.({
      step: i + 1,
      total: totalSteps,
      label: `جاري أنسنة ${labelName} (${i + 1}/${totalSteps}) وكسر البصمة الإيقاعية...`,
    });

    // Distribute author's lived-experience anchors naturally across chunks
    const assignedAnchor = anchorEntries[i] || (i === chunks.length - 1 && anchorEntries.length > chunks.length ? anchorEntries[anchorEntries.length - 1] : null);
    const anchorPrompt = assignedAnchor
      ? `\n--- بذرة بشرية حقيقية من الكاتب (ادمجها عضوياً بذكاء داخل هذا المقطع) ---\n${assignedAnchor.kind}: ${assignedAnchor.text}\n`
      : '';

    const prevClosing = rewrittenChunks.length > 0
      ? `\nنهاية المقطع السابق (لضمان انتقال سلس دون تكرار):\n«${getClosingExcerpt(rewrittenChunks[rewrittenChunks.length - 1], 320)}»\n`
      : '';

    const userPrompt = `أعد تحرير هذا المقطع من مقال بعنوان «${title || 'مقال فكري'}» ليكون **نصاً بشرياً أصيلاً لا تظهر عليه أي بصمة آلية**، مع الالتزام الصارم بـ:
1. ${intensityInstruction}
2. **استئصال تام للأنماط البنيوية الآلية**:
   - احذف تماماً قالب «ليس مجرد... بل...» و«لم يعد... بل...» و«لا يقتصر على... بل...» وعبّر عن الفكرة بتراكيب عربية/فرنسية أصيلة متنوعة.
   - إذا كان العنوان الفرعي (##) بصيغة «عنوان: شرح» فحوّله إلى عنوان أدبي/فكري طبيعي بلا نقطتين (أبقِ علامة ## في أول السطر).
   - قلّل الشرطات الطويلة (—) واستبدل معظمها بفواصل أو جمل مستقلة، وتجنب الثلاثيات المتوازية المصطنعة.
   - احذف أي كليشيه («في عالمنا المعاصر»، «في هذا السياق»، «لا يخفى على أحد»، «مما لا شك فيه»، «وفي الختام»، «بشكل عام»، «يجدر بالذكر»).
3. حافظ على **كل الأفكار الجوهرية** وكل الإحالات المرجعية [n] وعلامات الاقتباس (>) وصيغ LaTeX إن وجدت دون تقليص مضر لطول المقطع.${anchorPrompt}${prevClosing}${refsBlock}

أعد المقطع المحرّر مباشرة دون أي مقدمات أو تعليقات جانبية.

المقطع المطلوب أنسنته:
${chunk}`;

    const out = await callSelfLearningAI({
      systemPrompt: buildStyleCharterSystem({ language, register, voice }),
      userPrompt,
      temperature: intensity === 'deep' ? 0.78 : 0.68,
      maxOutputTokens: 4096,
    });

    const cleanedChunk = String(out || '').trim();
    rewrittenChunks.push(cleanedChunk.length > 40 ? cleanedChunk : chunk);
  }

  let finalContent = rewrittenChunks.join('\n\n');

  // Final guaranteed cliché safety sweep (0ms local fallback if any cliché slipped back in)
  const postRadar = analyzeEditorialRadar(finalContent, references);
  if (postRadar.cliches.length > 0) {
    finalContent = applyFallbackClicheSweep(
      finalContent,
      postRadar.cliches.map((c) => c.phrase)
    );
  }

  return finalContent;
}
