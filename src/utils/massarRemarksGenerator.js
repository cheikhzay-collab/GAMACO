// src/utils/massarRemarksGenerator.js
// محرّك توليد الملاحظات التربوية الذكية لمنظومة مسار (Massar Pedagogical Remarks Engine)
// - 9 شرائح تربوية دقيقة (بدل 5 شرائح سطحية) + حالة الغياب
// - تحليل تلقائي لتطور النقط بين الفروض (تحسّن ↗ / تراجع ↘ / استقرار →)
// - 3 نبرات (تربوي تحفيزي / رسمي موجز لمسار / توجيهي للأسرة) باللغتين العربية والفرنسية
// - خوارزمية تنويع ذكية تمنع التكرار الآلي بين التلاميذ المتجاورين + خيار التخصيص بالذكاء الاصطناعي.

import { callSelfLearningAI } from '../services/selfLearningService.js';

export const REMARK_TONES = [
  { id: 'encouraging', labelAr: 'تربوي تحفيزي وإيجابي', labelFr: 'Pédagogique & Motivant', desc: 'يثمّن الجهد ويحفّز التلميذ بلغة راقية بنّاءة' },
  { id: 'official', labelAr: 'رسمي موجز لمسار', labelFr: 'Officiel & Concis', desc: 'صياغات قصيرة ودقيقة تلائم جداول وبيانات مسار' },
  { id: 'family', labelAr: 'توجيهي عملي للأسرة', labelFr: 'Conseil aux Parents', desc: 'يحدّد لولي الأمر الخطوة العملية المطلوبة بدقة' },
];

export const REMARK_TIERS = [
  { id: 'exceptional', min: 18, max: 20, labelAr: 'تفوّق استثنائي (18–20)', labelFr: 'Excellence (18–20)', color: '#059669', bg: 'rgba(16,185,129,0.14)' },
  { id: 'excellent', min: 16, max: 17.99, labelAr: 'امتياز وثبات (16–18)', labelFr: 'Très Bien (16–18)', color: '#10b981', bg: 'rgba(16,185,129,0.11)' },
  { id: 'very_good', min: 14, max: 15.99, labelAr: 'حسن جداً (14–16)', labelFr: 'Bien+ (14–16)', color: '#0284c7', bg: 'rgba(14,165,233,0.12)' },
  { id: 'good', min: 12, max: 13.99, labelAr: 'حسن (12–14)', labelFr: 'Assez Bien (12–14)', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  { id: 'passable', min: 10, max: 11.99, labelAr: 'متوسط (10–12)', labelFr: 'Passable (10–12)', color: '#d97706', bg: 'rgba(245,158,11,0.12)' },
  { id: 'near_pass', min: 8.5, max: 9.99, labelAr: 'قريب من المعدل (8.5–10)', labelFr: 'Proche de la moyenne', color: '#ea580c', bg: 'rgba(234,88,12,0.12)' },
  { id: 'developing', min: 6, max: 8.49, labelAr: 'تعثر قابل للاستدراك (6–8.5)', labelFr: 'Fragile (6–8.5)', color: '#e11d48', bg: 'rgba(225,29,72,0.11)' },
  { id: 'struggling', min: 3.5, max: 5.99, labelAr: 'صعوبات ملحوظة (3.5–6)', labelFr: 'En difficulté (3.5–6)', color: '#dc2626', bg: 'rgba(220,38,38,0.12)' },
  { id: 'critical', min: 0, max: 3.49, labelAr: 'تعثر حاد (أقل من 3.5)', labelFr: 'Insuffisant (< 3.5)', color: '#991b1b', bg: 'rgba(153,27,27,0.14)' },
  { id: 'absent', min: -1, max: -1, labelAr: 'غائب عن الفروض', labelFr: 'Absent(e)', color: '#64748b', bg: 'rgba(100,116,139,0.14)' },
];

export function getTierMeta(tierId) {
  return REMARK_TIERS.find((t) => t.id === tierId) || REMARK_TIERS[4];
}

export function resolveTierFromAvg(avg, isAbsentOnly = false) {
  if (isAbsentOnly) return 'absent';
  if (avg === null || avg === undefined || Number.isNaN(Number(avg))) return null;
  const n = Number(avg);
  if (n >= 18) return 'exceptional';
  if (n >= 16) return 'excellent';
  if (n >= 14) return 'very_good';
  if (n >= 12) return 'good';
  if (n >= 10) return 'passable';
  if (n >= 8.5) return 'near_pass';
  if (n >= 6) return 'developing';
  if (n >= 3.5) return 'struggling';
  return 'critical';
}

// ─── Curated High-Value Pedagogical Banks (AR + FR × 3 Tones) ────────────────

const AR_BANKS = {
  encouraging: {
    exceptional: [
      'تفوّق استثنائي ونضج منهجي رفيع؛ واصل التألق.',
      'أداء باهر يجمع بين الدقة وعمق الاستيعاب، أحسنت.',
      'نتائج مشرّفة جداً تعكس تمكّناً متميزاً ومثابرة لافتة.',
      'مستوى رفيع وإتقان متفرّد؛ إلى مزيد من التميّز.',
      'تألّق مستمر ومنهجية عمل مثالية، بارك الله في جهدك.',
    ],
    excellent: [
      'نتائج ممتازة وتحكّم متقن في المهارات الأساسية.',
      'أداء متميز وجهد منتظم يبعث على الفخر، واصل.',
      'استيعاب عميق ومنهجية واضحة في التحرير، أحسنت.',
      'عمل متقن ونتائج رفيعة؛ حافظ على هذا النسق المميز.',
      'تميّز ملحوظ وانضباط دراسي مشرّف، بالتوفيق.',
    ],
    very_good: [
      'نتائج مشرّفة وجهد ملموس؛ قليل من الدقة يبلغك الامتياز.',
      'مستوى حسن جداً واستيعاب متين؛ القمة في متناولك.',
      'عمل جاد ومنظّم يبشّر بمزيد من التفوق، واصل الاجتهاد.',
      'تحكّم جيد جداً في التعلمات؛ ثابر لبلوغ الامتياز.',
      'أداء موفّق وتفاعل إيجابي؛ واصل بهذا الحماس.',
    ],
    good: [
      'مستوى حسن واستيعاب واضح؛ بإمكانك تحقيق نتائج أعلى.',
      'نتائج إيجابية ومجهود طيّب؛ مزيد من التركيز يرفع مردودك.',
      'قاعدة معرفية سليمة؛ استثمر قدراتك في تمارين التعمق.',
      'أداء حسن ومنتظم؛ قليل من التنظيم يمنحك قفزة نوعية.',
      'عمل جيد يبشّر بالأفضل مع مواصلة المراجعة المنتظمة.',
    ],
    passable: [
      'نتائج مقبولة قابلة للتطور بالمواظبة وكثرة التمارين.',
      'مستوى متوسط؛ تنظيم المراجعة اليومية سيُحدث فرقاً واضحاً.',
      'تمكّن جزئي من الأساسيات؛ تحتاج مزيداً من التدرّب والتركيز.',
      'بداية مشجّعة نحو التثبيت؛ ضاعف الجهد لنتائج أفضل.',
      'أداء متوازن نسبياً؛ بإمكانك تجاوز هذه العتبة بالاجتهاد.',
    ],
    near_pass: [
      'قريب جداً من المعدل؛ مجهود إضافي بسيط كفيل بالنجاح.',
      'على أعتاب المعدل؛ قليل من التركيز والمراجعة يحقق التجاوز.',
      'إمكانات واعدة تنقصها المراجعة المنتظمة لتجاوز العتبة.',
      'تبقّى القليل لبلوغ المعدل؛ ثابر على التمارين التطبيقية.',
      'نتيجة قريبة جداً من النجاح؛ لا تستسلم وضاعف التدرّب.',
    ],
    developing: [
      'دون المطلوب؛ مراجعة الدروس الأساسية والتدرّب ضروريان.',
      'تعثر قابل للاستدراك بالانتظام في التمارين والمواظبة.',
      'يحتاج إلى تثبيت القواعد الأولية وتنظيم أوقات المراجعة.',
      'مستوى يحتاج دفعة جديدة عبر إنجاز التمارين الصفية بانتظام.',
      'ثغرات قابلة للتجاوز بالمثابرة وطرح الأسئلة داخل الفصل.',
    ],
    struggling: [
      'صعوبات واضحة في الاستيعاب؛ يستلزم دعماً مركّزاً ومواكبة.',
      'نتائج ضعيفة تتطلب خطة مراجعة تدريجية للأساسيات.',
      'يحتاج إلى مواكبة مستمرة وإعادة بناء المهارات القاعدية.',
      'تعثر ملحوظ؛ الانخراط الجاد في حصص الدعم كفيل بالتحسّن.',
      'مجهود مضاعف ومراجعة يومية للأساسيات أمران ملحّان.',
    ],
    critical: [
      'نتائج متعثرة جداً؛ تدخّل تربوي عاجل ومراجعة للأساسيات.',
      'تعثر حاد يستدعي تعبئة جدية ومواكبة تربوية وأسرية.',
      'مستوى مقلق؛ لا بد من البدء الفوري بتدارك التعلمات الأساس.',
      'صعوبات عميقة تتطلب اهتماماً خاصاً ومتابعة منتظمة.',
      'نتائج دون الحد الأدنى؛ يُرجى تكثيف المواكبة والدعم الفوري.',
    ],
    absent: [
      'غائب عن الفروض؛ يُرجى تبرير الغياب واستدراك التقويم.',
      'لم يُجتز الفرض بسبب الغياب؛ المرجو تسوية الوضعية.',
    ],
    trendUp: [
      'تحسّن لافت ومجهود مشجّع؛ واصل هذا النسق التصاعدي.',
      'تطوّر إيجابي واضح بين الفروض يعكس إرادة حقيقية للنجاح.',
      'قفزة نوعية محمودة في النتائج؛ حافظ على هذا الاجتهاد.',
      'تقدّم ملموس يثبت قدرتك على التطور المستمر، أحسنت.',
    ],
    trendDown: [
      'تراجع ملحوظ عن الفرض السابق؛ يُنصح بمضاعفة التركيز.',
      'انخفاض غير معتاد في الأداء؛ تدارك ذلك بالمراجعة المنتظمة.',
      'تراجع قابل للتصحيح السريع بالعودة إلى إيقاع العمل الجاد.',
    ],
  },
  official: {
    exceptional: ['ممتاز جداً، أداء متفوق.', 'تفوق لافت وإتقان تام.', 'نتائج رفيعة ومتميزة.', 'تمكّن تام ومنهجية مثالية.'],
    excellent: ['ممتاز، عمل متقن ومنتظم.', 'أداء ممتاز وثابت.', 'نتائج ممتازة وتحكم جيد.', 'تميّز ملحوظ في المادة.'],
    very_good: ['حسن جداً، جهد مشكور.', 'نتائج حسنة جداً ومنتظمة.', 'مستوى جيد جداً، واصل.', 'أداء حسن جداً ومشرف.'],
    good: ['حسن، مستوى مستقر.', 'نتائج حسنة وقابلة للتطور.', 'عمل جيد ومنهجي.', 'أداء حسن، مزيداً من الدقة.'],
    passable: ['متوسط، يحتاج مزيداً من التدرّب.', 'نتائج مقبولة، يُنصح بالمواظبة.', 'مستوى متوسط قابل للتحسن.', 'لا بأس به، ضاعف المجهود.'],
    near_pass: ['قريب من المعدل، يحتاج مجهوداً إضافياً.', 'دون المعدل بقليل، قابل للاستدراك.', 'عتبة النجاح قريبة، واصل التمرين.', 'يحتاج تثبيتاً بسيطاً لبلوغ المعدل.'],
    developing: ['دون المطلوب، يحتاج دعماً ومراجعة.', 'نتائج متعثرة، يستلزم التدرّب المنتظم.', 'مكتسبات غير كافية، مراجعة ضرورية.', 'يحتاج تعزيزاً للمهارات الأساسية.'],
    struggling: ['ضعيف، يستلزم دعماً تربوياً مركّزاً.', 'صعوبات واضحة، مواكبة مستمرة مطلوبة.', 'تعثر ملحوظ، إعادة تثبيت الأساسيات.', 'نتائج ضعيفة، انخراط في الدعم ضروري.'],
    critical: ['تعثر حاد، تدخّل تربوي عاجل.', 'نتائج متعثرة جداً، مواكبة فورية.', 'نقص حاد في الأساسيات، دعم مستعجل.', 'مستوى مقلق يتطلب تتبعاً خاصاً.'],
    absent: ['غائب عن الفروض المحروسة.', 'غياب غير مبرّر عن التقويم.'],
    trendUp: ['تحسّن واضح بين الفروض، واصل.', 'تطوّر إيجابي ملموس في النتائج.'],
    trendDown: ['تراجع ملحوظ مقارنة بالفرض السابق.', 'انخفاض في المردود، يُنصح بالتدارك.'],
  },
  family: {
    exceptional: [
      'متفوّق جداً؛ نشكر الأسرة على المواكبة، شجّعوه على التعمق.',
      'تميّز رائع وانضباط مثالي؛ يستحق كل التشجيع الأسري.',
      'نتائج باهرة؛ حافظوا على هذه البيئة المحفّزة للتفوق.',
    ],
    excellent: [
      'أداء ممتاز؛ مواصلة التشجيع كفيلة بالحفاظ على هذا المستوى.',
      'نتائج ممتازة وانضباط محمود في العمل المنزلي.',
      'تحكّم ممتاز في المادة؛ واصلوا دعمه نحو التميّز الدائم.',
    ],
    very_good: [
      'نتائج مشرّفة؛ مزيد من التمارين المركّبة يبلغه الامتياز.',
      'جهد ممتاز في البيت والقسم؛ قريب جداً من أعلى المراتب.',
      'مستوى حسن جداً؛ شجّعوه على مراجعة أخطاء الدقة البسيطة.',
    ],
    good: [
      'نتائج حسنة؛ تخصيص وقت منتظم للتمارين سيرفع معدله أكثر.',
      'استيعاب جيد؛ متابعة إنجاز الواجبات المنزلية ستعزّز تفوقه.',
      'أداء حسن مع إمكانات أكبر تنتظر التنظيم والمواظبة.',
    ],
    passable: [
      'متوسط؛ يُرجى متابعة مراجعته اليومية وإنجاز التمارين.',
      'نتائج مقبولة؛ تنظيم وقت المراجعة بالمنزل ضروري للتطور.',
      'يحتاج تشجيعاً على حلّ التمارين بانتظام لتثبيت المكتسبات.',
    ],
    near_pass: [
      'قريب جداً من المعدل؛ متابعة أسرية بسيطة ستضمن نجاحه.',
      'ينقصه القليل لبلوغ المعدل؛ مراجعة ملخصات الدروس كافية.',
      'على أعتاب النجاح؛ حفّزوه على المراجعة قبل الفروض بوقت كافٍ.',
    ],
    developing: [
      'دون المعدل؛ يُرجى المواكبة المنزلية لمراجعة الدروس الأساسية.',
      'يحتاج إلى خطة مراجعة أسبوعية منتظمة وحلّ تمارين تطبيقية.',
      'تعثر قابل للتجاوز بتتبع الواجبات المنزلية والمواظبة.',
    ],
    struggling: [
      'صعوبات واضحة؛ يُرجى الحرص على حضوره حصص الدعم والمواكبة.',
      'نتائج ضعيفة؛ التواصل مع الأستاذ ومتابعة العمل المنزلي ضروريان.',
      'يحتاج مواكبة أسرية لصيقة لتدارك النقص في الأساسيات.',
    ],
    critical: [
      'تعثر حاد؛ يُرجى التواصل العاجل لوضع خطة دعم ومواكبة.',
      'نتائج مقلقة جداً؛ تتبع أسري يومي ودعم تربوي عاجل ضروريان.',
      'يستدعي اهتماماً أسرياً فورياً وإعادة بناء القواعد الأساسية.',
    ],
    absent: ['غياب عن الفروض؛ يُرجى إخبار الإدارة وتبرير الغياب.'],
    trendUp: ['تحسّن مشجّع جداً؛ شكراً للمواكبة وواصلوا هذا الدعم.'],
    trendDown: ['تراجع عن الفرض السابق؛ يُرجى الانتباه لانتظام المراجعة.'],
  },
};

const FR_BANKS = {
  encouraging: {
    exceptional: [
      'Excellence remarquable et rigueur exemplaire, félicitations.',
      'Résultats brillants et maîtrise approfondie, continue ainsi.',
      'Performance exceptionnelle alliant précision et autonomie.',
      'Travail d’une grande finesse méthodologique, bravo !',
    ],
    excellent: [
      'Très bon niveau et excellente maîtrise des notions clés.',
      'Travail sérieux, régulier et très soigné, félicitations.',
      'Excellents résultats qui confirment un bel investissement.',
      'Très belle régularité et rigueur appréciable, continue.',
    ],
    very_good: [
      'Bons résultats ; un peu plus de rigueur mènera à l’excellence.',
      'Travail solide et motivé ; le très haut niveau est à portée.',
      'Très bonne compréhension ; poursuis tes efforts avec constance.',
      'Ensemble très satisfaisant, continue sur cette belle lancée.',
    ],
    good: [
      'Bon niveau d’ensemble ; tu peux viser encore plus haut.',
      'Résultats positifs ; approfondis les exercices de synthèse.',
      'Acquis solides ; davantage de régularité amplifiera tes progrès.',
      'Travail encourageant et sérieux, poursuis tes efforts.',
    ],
    passable: [
      'Résultats convenables, perfectibles par un entraînement régulier.',
      'Bases partiellement acquises ; intensifie la pratique d’exercices.',
      'Niveau moyen ; une révision plus méthodique portera ses fruits.',
      'Potentiel réel à confirmer par plus de constance en classe.',
    ],
    near_pass: [
      'Très proche de la moyenne ; un léger effort suffira à réussir.',
      'Au seuil de la moyenne ; renforce tes révisions pour franchir le cap.',
      'Des progrès possibles dès que les exercices types seront repris.',
      'Presque la moyenne ; ne relâche pas tes efforts, tu y es presque.',
    ],
    developing: [
      'Résultats fragiles ; reprends les bases et multiplie les exercices.',
      'Lacunes surmontables par un travail quotidien plus rigoureux.',
      'Niveau insuffisant ; une révision structurée des cours s’impose.',
      'Des difficultés récupérables avec plus d’implication et de méthode.',
    ],
    struggling: [
      'Difficultés marquées ; un soutien ciblé et régulier est nécessaire.',
      'Bases à consolider d’urgence avec un accompagnement suivi.',
      'Résultats faibles ; participe activement aux séances de remédiation.',
      'Efforts soutenus indispensables pour combler les lacunes de base.',
    ],
    critical: [
      'Grandes difficultés ; remédiation urgente et suivi étroit requis.',
      'Résultats très insuffisants ; reprise complète des fondamentaux.',
      'Niveau alarmant nécessitant un plan de soutien immédiat.',
    ],
    absent: ['Absent(e) aux évaluations ; justificatif et rattrapage requis.'],
    trendUp: [
      'Très belle progression entre les contrôles, poursuis cet élan !',
      'Progrès nets et encourageants qui récompensent tes efforts.',
      'Hausse remarquable des résultats ; maintiens ce rythme positif.',
    ],
    trendDown: [
      'Baisse notable par rapport au contrôle précédent ; ressaisis-toi.',
      'Fléchissement à corriger rapidement par un travail plus régulier.',
    ],
  },
  official: {
    exceptional: ['Excellent, maîtrise remarquable.', 'Très haut niveau, félicitations.', 'Résultats excellents et constants.'],
    excellent: ['Très bien, travail rigoureux.', 'Excellents résultats, régularité confirmée.', 'Maîtrise solide des compétences.'],
    very_good: ['Bien à très bien, travail sérieux.', 'Résultats honorables, poursuivez.', 'Bonne maîtrise d’ensemble.'],
    good: ['Assez bien, bases acquises.', 'Travail satisfaisant, perfectible.', 'Résultats convenables et réguliers.'],
    passable: ['Passable, entraînement à renforcer.', 'Niveau moyen, plus de régularité.', 'Acquis fragiles, travail à approfondir.'],
    near_pass: ['Proche de la moyenne, effort à poursuivre.', 'Juste sous la moyenne, récupérable.', 'Seuil presque atteint, persévérez.'],
    developing: ['Insuffisant, révision des bases requise.', 'Niveau fragile, soutien recommandé.', 'Lacunes méthodologiques à combler.'],
    struggling: ['Faible, remédiation ciblée nécessaire.', 'Difficultés nettes, suivi requis.', 'Bases non maîtrisées, soutien utile.'],
    critical: ['Très insuffisant, soutien urgent.', 'Grandes lacunes, intervention nécessaire.', 'Niveau critique, reprise fondamentale.'],
    absent: ['Absent(e) aux contrôles continus.'],
    trendUp: ['Progression notable, efforts à maintenir.'],
    trendDown: ['Baisse sensible, vigilance et reprise conseillées.'],
  },
  family: {
    exceptional: ['Excellent travail ; merci pour le suivi familial, encouragez-le.'],
    excellent: ['Très bons résultats ; maintenez cet environnement studieux.'],
    very_good: ['Travail sérieux ; un suivi sur les exercices avancés visera l’excellence.'],
    good: ['Bon niveau ; la régularité des devoirs à la maison renforcera ces acquis.'],
    passable: ['Niveau moyen ; un rythme de révision quotidien à la maison est conseillé.'],
    near_pass: ['Très proche de la moyenne ; un léger accompagnement garantira la réussite.'],
    developing: ['Résultats fragiles ; un suivi des devoirs et révisions est recommandé.'],
    struggling: ['Difficultés importantes ; veillez à sa participation aux séances de soutien.'],
    critical: ['Grandes difficultés ; un entretien pédagogique et un suivi quotidien s’imposent.'],
    absent: ['Absence aux contrôles ; merci de contacter l’administration.'],
    trendUp: ['Nette amélioration ; merci pour votre accompagnement, poursuivez !'],
    trendDown: ['Baisse par rapport au contrôle précédent ; suivi des révisions conseillé.'],
  },
};

/**
 * Analyse les notes d'un élève (moyenne, absences, tendance Δ entre 1er et dernier contrôle, tranche).
 */
export function analyzeStudentGradeProfile(student, gradesMap = {}, controls = []) {
  const code = String(student?.massarCode || student?.codeMassar || student?.id || '').trim();
  const stGrades =
    gradesMap[student?.id] ||
    gradesMap[code] ||
    gradesMap[code.toUpperCase()] ||
    gradesMap[code.toLowerCase()] ||
    {};

  const cols = Array.isArray(controls) && controls.length > 0
    ? controls
    : Object.keys(stGrades || {});

  const validScores = [];
  let absCount = 0;

  cols.forEach((col) => {
    const raw = stGrades[col];
    if (raw === undefined || raw === null || raw === '') return;
    const str = String(raw).trim().toUpperCase();
    if (str === 'ABS' || str === 'ABSENT' || str === 'غ') {
      absCount += 1;
      return;
    }
    const num = parseFloat(String(raw).replace(',', '.'));
    if (Number.isFinite(num) && num >= 0 && num <= 20) {
      validScores.push(num);
    }
  });

  const avg = validScores.length > 0
    ? Number((validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(2))
    : null;

  const isAbsentOnly = validScores.length === 0 && absCount > 0;
  const delta = validScores.length >= 2
    ? Number((validScores[validScores.length - 1] - validScores[0]).toFixed(2))
    : 0;

  let trend = 'none';
  if (validScores.length >= 2) {
    if (delta >= 2) trend = 'up';
    else if (delta <= -2) trend = 'down';
    else trend = 'stable';
  }

  const tierId = resolveTierFromAvg(avg, isAbsentOnly);

  return {
    studentId: student?.id || code,
    avg,
    validScores,
    absCount,
    totalControls: cols.length,
    delta,
    trend,
    tierId,
  };
}

/**
 * Retourne la liste complète des formulations pédagogiques recommandées pour un profil donné
 * (utile pour le sélecteur rapide d'une ligne dans l'éditeur).
 */
export function getRemarkCandidatesForProfile(
  profile,
  { language = 'ar', tone = 'encouraging', useTrajectory = true } = {}
) {
  if (!profile || !profile.tierId) return [];
  const langBank = language === 'fr' ? FR_BANKS : AR_BANKS;
  const toneBank = langBank[tone] || langBank.encouraging;
  const tierPool = Array.isArray(toneBank[profile.tierId]) ? toneBank[profile.tierId] : [];
  const extra = [];

  if (useTrajectory && profile.trend === 'up' && profile.avg !== null && profile.avg >= 7 && profile.avg < 18 && Array.isArray(toneBank.trendUp)) {
    extra.push(...toneBank.trendUp);
  } else if (useTrajectory && profile.trend === 'down' && profile.avg !== null && profile.avg < 15 && Array.isArray(toneBank.trendDown)) {
    extra.push(...toneBank.trendDown);
  }

  return Array.from(new Set([...extra, ...tierPool]));
}

/**
 * Génère UNE remarque pédagogique courte et variée selon le profil de l'élève.
 */
export function generateStudentRemark(
  profile,
  { language = 'ar', tone = 'encouraging', useTrajectory = true, variantIndex = 0 } = {}
) {
  if (!profile || !profile.tierId) return '';
  const langBank = language === 'fr' ? FR_BANKS : AR_BANKS;
  const toneBank = langBank[tone] || langBank.encouraging;

  // Use trajectory remark when meaningful jump/drop happened (except extreme top/critical where score tier stays primary)
  const useTrendUp =
    useTrajectory &&
    profile.trend === 'up' &&
    profile.avg !== null &&
    profile.avg >= 7 &&
    profile.avg < 18 &&
    Array.isArray(toneBank.trendUp) &&
    toneBank.trendUp.length > 0;

  const useTrendDown =
    useTrajectory &&
    profile.trend === 'down' &&
    profile.avg !== null &&
    profile.avg < 15 &&
    Array.isArray(toneBank.trendDown) &&
    toneBank.trendDown.length > 0;

  let pool;
  if (useTrendUp) pool = toneBank.trendUp;
  else if (useTrendDown) pool = toneBank.trendDown;
  else pool = toneBank[profile.tierId] || toneBank.passable;

  if (!Array.isArray(pool) || pool.length === 0) return '';
  const safeIdx = Math.abs(Number(variantIndex) || 0) % pool.length;
  return pool[safeIdx];
}

/**
 * Génère les remarques pour toute une classe avec anti-répétition entre élèves voisins.
 */
export function generateClassRemarks(
  students = [],
  { grades = {}, controls = [], language = 'ar', tone = 'encouraging', useTrajectory = true, seedOffset = 0 } = {}
) {
  const tierCounters = {};
  const remarksMap = {};
  const profilesMap = {};

  (students || []).forEach((st) => {
    const key = st?.id || st?.massarCode || '';
    if (!key) return;
    const profile = analyzeStudentGradeProfile(st, grades, controls);
    profilesMap[key] = profile;
    if (!profile.tierId) {
      remarksMap[key] = '';
      return;
    }
    const bucketKey =
      useTrajectory && profile.trend === 'up' && profile.avg >= 7 && profile.avg < 18
        ? 'trendUp'
        : useTrajectory && profile.trend === 'down' && profile.avg < 15
          ? 'trendDown'
          : profile.tierId;

    const count = tierCounters[bucketKey] || 0;
    tierCounters[bucketKey] = count + 1;
    remarksMap[key] = generateStudentRemark(profile, {
      language,
      tone,
      useTrajectory,
      variantIndex: count + seedOffset,
    });
  });

  return { remarksMap, profilesMap };
}

/**
 * Option avancée : Personnalisation par IA (1 seul appel JSON groupé respectant strictement
 * la langue, la tonalité choisie et l'option de trajectoire ↗/↘).
 */
export async function generateAiPersonalizedRemarks(
  students = [],
  profilesMap = {},
  { language = 'ar', tone = 'encouraging', useTrajectory = true, className = '', subject = 'الرياضيات' } = {}
) {
  const gradedList = (students || [])
    .map((st) => {
      const key = st?.id || st?.massarCode || '';
      const p = profilesMap[key];
      if (!key || !p || !p.tierId) return null;
      const tierMeta = getTierMeta(p.tierId);
      const base = {
        id: key,
        avg: p.avg,
        tier: language === 'fr' ? tierMeta.labelFr : tierMeta.labelAr,
        abs: p.absCount,
      };
      if (useTrajectory) {
        return {
          ...base,
          scores: p.validScores,
          delta: p.delta,
          trend: p.trend,
        };
      }
      return base;
    })
    .filter(Boolean);

  if (gradedList.length === 0) return {};

  const isFr = language === 'fr';

  const toneSpec = isFr
    ? tone === 'official'
      ? {
          label: 'Officiel & Concis (style bulletin Massar)',
          rules: 'Style administratif sobre et très concis : 3 à 6 mots maximum (≤ 48 caractères). Aucun lyrisme. Exemples : "Très bien, travail sérieux.", "Niveau satisfaisant, poursuivez.", "Proche de la moyenne, effort requis."',
          maxChars: 50,
        }
      : tone === 'family'
        ? {
            label: 'Conseil pratique aux Parents (Famille)',
            rules: 'Style bienveillant et concret s’adressant à la famille avec une action précise à la maison : 6 à 12 mots (≤ 78 caractères). Exemples : "Bons acquis ; encouragez une révision régulière des exercices.", "Proche de la moyenne ; un suivi quotidien à la maison assurera la réussite."',
            maxChars: 80,
          }
        : {
            label: 'Pédagogique & Motivant',
            rules: 'Style éducatif positif, valorisant et stimulant : 5 à 10 mots (≤ 68 caractères). Exemples : "Excellente maîtrise et méthode rigoureuse, bravo !", "Potentiel prometteur ; un peu plus de régularité vous mènera au sommet."',
            maxChars: 70,
          }
    : tone === 'official'
      ? {
          label: 'رسمي موجز لمسار (أسلوب إداري مختصر جداً)',
          rules: 'صياغة إدارية رسمية شديدة الإيجاز: 3 إلى 6 كلمات فقط (أقل من 48 حرفاً)، بدون إنشائية أو عاطفة زائدة. أمثلة: "ممتاز، عمل متقن ومنتظم."، "حسن جداً، جهد مشكور."، "قريب من المعدل، يُنصح بالمراجعة."، "دون المطلوب، يحتاج دعماً."',
          maxChars: 50,
        }
      : tone === 'family'
        ? {
            label: 'توجيهي عملي للأسرة وولي الأمر',
            rules: 'صياغة تخاطب الأسرة وولي الأمر بأدب وتحدّد خطوة عملية واضحة في البيت: 6 إلى 12 كلمة (أقل من 78 حرفاً). أمثلة: "نتائج ممتازة؛ نثمن مواكبة الأسرة ونشجع على مواصلة الدعم."، "قريب من المعدل؛ تنظيم مراجعة يومية بالبيت كفيل بتجاوز العتبة."',
            maxChars: 80,
          }
        : {
            label: 'تربوي تحفيزي وإيجابي',
            rules: 'صياغة تربوية بليغة وملهمة تثمّن الجهد وتحفّز التلميذ: 5 إلى 10 كلمات (أقل من 68 حرفاً). أمثلة: "أداء متميز ومنهجية دقيقة؛ واصل هذا التألق."، "على أعتاب المعدل؛ مزيد من التدرّب كفيل بالنجاح."',
            maxChars: 70,
          };

  const trajectoryRule = isFr
    ? useTrajectory
      ? 'TRAJECTOIRE ACTIVÉE : Tiens compte de `trend` (`up` = progression nette, `down` = baisse notable, `stable` = régularité) et `delta` lorsque l’évolution est significative, tout en restant fidèle à la moyenne `avg`.'
      : 'TRAJECTOIRE DÉSACTIVÉE (STRICT) : Ne mentionne JAMAIS de progression, d’amélioration, de baisse, de recul, de stabilité ou de comparaison entre contrôles. Évalue UNIQUEMENT le niveau de la moyenne globale `avg` (et l’absence si `abs` > 0 et `avg` est null).'
    : useTrajectory
      ? 'مراعاة تطوّر النقط (مفعّلة): راعِ تطور التلميذ (`trend`: `up`=تحسّن، `down`=تراجع، `stable`=استقرار) ومقدار الفرق (`delta`) عند وجود تغيّر ملموس، مع التوافق الدقيق مع معدله العام `avg`.'
      : 'مراعاة تطوّر النقط (معطّلة — قاعدة صارمة): ممنوع منعاً باتاً ذكر أي تحسّن أو تراجع أو انخفاض أو استقرار أو تطور أو مقارنة بين الفروض! قيّم مستوى المعدل العام `avg` وحده (أو حالة الغياب إن لم توجد نقط).';

  const prompt = isFr
    ? `Tu es un enseignant marocain expérimenté rédigeant les appréciations officielles du bulletin Massar en FRANÇAIS (filière BIOF) exclusivement.
Matière : ${subject} · Classe : ${className}
Tonalité obligatoire : ${toneSpec.label}
Consigne de style : ${toneSpec.rules}
${trajectoryRule}

Règles strictes :
1. Rédige UNIQUEMENT en français (aucun mot arabe) une appréciation courte (≤ ${toneSpec.maxChars} caractères) parfaitement fidèle à la tonalité demandée et au niveau \`avg\` / \`tier\` de chaque élève.
2. Interdiction stricte de répéter la même phrase mot pour mot entre deux élèves — varie les formulations avec élégance.
3. Un élève proche de la moyenne (8.5 à 9.99) doit recevoir un message constructif qui l’encourage à franchir le seuil.
4. Si \`avg\` est null et \`abs\` > 0, indique clairement l’absence aux contrôles.
5. Retourne UNIQUEMENT un JSON valide au format exact : {"remarks":{"studentId":"Appréciation..."}} sans aucun texte autour.

Données des élèves :
${JSON.stringify(gradedList)}`
    : `أنت أستاذ تربوي مغربي متمرس تعدّ ملاحظات كشف النقط الرسمي لمنظومة مسار بالعربية الفصحى حصراً.
المادة: ${subject} · القسم: ${className}
النبرة الإلزامية: ${toneSpec.label}
ضوابط النبرة: ${toneSpec.rules}
${trajectoryRule}

قواعد صارمة:
1. اكتب بالعربية الفصحى فقط (بدون أي كلمات فرنسية) ملاحظة قصيرة (أقل من ${toneSpec.maxChars} حرفاً) مطابقة تماماً للنبرة المحددة أعلاه ولمستوى المعدل \`avg\` والشريحة \`tier\`.
2. ممنوع تكرار نفس الجملة الحرفية بين تلميذين — نوّع الصياغات بذكاء ورصانة.
3. التلميذ القريب من المعدل (8.5 إلى 9.99) يُوجّه بعبارة بنّاءة تشجّعه على بلوغ العتبة.
4. إذا كان \`avg\` يساوي null و\`abs\` > 0، اكتب ملاحظة مناسبة للغياب عن الفروض.
5. أعد JSON صالحاً فقط على الشكل: {"remarks":{"studentId":"الملاحظة..."}} بدون أي شرح خارجي.

لائحة المعطيات:
${JSON.stringify(gradedList)}`;

  const raw = await callSelfLearningAI({
    systemPrompt: isFr
      ? `Tu es un expert en évaluation pédagogique marocaine. Tu respectes à la lettre la langue (Français), la tonalité (${toneSpec.label}) et la consigne de trajectoire (${useTrajectory ? 'activée' : 'désactivée'}).`
      : `أنت خبير تقويم تربوي مغربي. تلتزم حرفياً باللغة العربية الفصحى، وبالنبرة المطلوبة (${toneSpec.label})، وبإعداد مراعاة تطور النقط (${useTrajectory ? 'مفعّل' : 'معطّل — يُمنع ذكر أي تحسن أو تراجع أو استقرار'}).`,
    userPrompt: prompt,
    temperature: tone === 'official' ? 0.45 : 0.65,
    maxOutputTokens: 4096,
    responseMimeType: 'application/json',
  });

  const cleaned = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  const parsed = JSON.parse(first !== -1 && last > first ? cleaned.slice(first, last + 1) : cleaned);
  return parsed?.remarks && typeof parsed.remarks === 'object' ? parsed.remarks : {};
}
