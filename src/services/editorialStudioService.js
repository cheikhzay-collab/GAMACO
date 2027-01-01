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

  return `أنت كاتب متمرس ومحرّر أدبي وفكري من الطراز الرفيع.
اللغة المطلوبة حصراً: ${langLabel}.
الأسلوب المحدّد مسبقاً: ${reg.labelAr} (${reg.labelFr}).
توجيهات السبك: ${styleGuide}
نبرة الكاتب: ${voiceRule}
${audience ? `الجمهور المستهدف: ${audience}.` : ''}
قواعد صارمة:
1. لا تختلق أبداً أي مرجع أو كتاب أو باحث أو إحصائية غير موجودة في قائمة المراجع المعتمدة المرفقة.
2. عند الإحالة إلى مرجع معتمد من القائمة، استخدم رقمه بدقة هكذا [1] أو [2].
3. تجنب تماماً المقدمات الإنشائية المبتذلة ("في عالمنا المعاصر..." / "لا يخفى على أحد...") وادخل مباشرة في صلب الفكرة بزاوية ذكية وسبك متين.
4. إذا تضمن النص صيغاً رياضية فاكتبها بصيغة LaTeX سليمة ($...$ و$$...$$).`;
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
