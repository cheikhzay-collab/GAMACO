// src/components/editorial/EditorialAuthorSuitePanel.jsx
// مُختبر الكاتب المتقدم (5 أدوات إبداعية في لوحة تبويب أنيقة واحدة):
// 1) رادار الجودة وكاشف الكليشيهات الحي
// 2) مجلس النقّاد الثلاثة (محامي الشيطان + المدقّق البلاغي + القارئ النبيه) مع تطبيق التوصية بنقرة واحدة
// 3) بصمة الكاتب الشخصية (Author Voice DNA)
// 4) خزانة الشواهد والاستعارات الحية (إدراج مباشر أو دمج عضوي بالذكاء الاصطناعي)
// 5) مصنع بطاقات الاقتباسات PNG الفاخرة + التحويل متعدد المنصات (سلسلة منشورات / بودكاست / خلاصة)

import { useState, useMemo, useEffect } from 'react';
import {
  Activity, ShieldAlert, Dna, Quote, Share2, Sparkles, Loader2,
  CheckCircle2, Plus, Trash2, Download, Copy, Check, Wand2, AlertTriangle,
  Scale, Feather, Eye, Fingerprint, Edit3
} from 'lucide-react';
import {
  analyzeEditorialRadar,
  analyzeStylometryHumanity,
  cleanArticleCliches,
  runDeepHumanizerPass,
  replaceSentenceInArticle,
  extractAuthorVoiceDna,
  runCouncilOfCritics,
  applyCriticRecommendation,
  repurposeArticleFormat,
  weaveQuoteIntoArticle,
  cacheVoiceDna,
} from '../../services/editorialStudioService';

const QUOTE_CARD_PALETTES = [
  { id: 'royal', label: 'ملكي داكن', bg1: '#18142c', bg2: '#2d234a', accent: '#d4af37', text: '#f8fafc', sub: '#cbd5e1' },
  { id: 'ivory', label: 'عاجي أدبي', bg1: '#fdfaf3', bg2: '#f2e8d5', accent: '#8b5e34', text: '#1f1914', sub: '#5c4d3c' },
  { id: 'navy', label: 'كحلي أكاديمي', bg1: '#0a2240', bg2: '#133c68', accent: '#38bdf8', text: '#ffffff', sub: '#bae6fd' },
  { id: 'emerald', label: 'زمردي أصيل', bg1: '#063329', bg2: '#0c5243', accent: '#eab308', text: '#f8fafc', sub: '#a7f3d0' },
];

function downloadQuoteCardPng({ quote, author, articleTitle, palette, isAr }) {
  const canvas = document.createElement('canvas');
  const W = 1080;
  const H = 1080;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Gradient background
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(1, palette.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Decorative inner border
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.55;
  ctx.strokeRect(54, 54, W - 108, H - 108);
  ctx.globalAlpha = 1;

  // Top ornamental quote mark
  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 120px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('«', W / 2, 220);

  // Word-wrap main quote
  const fontFamily = isAr ? 'Cairo, Amiri, Tahoma, sans-serif' : 'Georgia, serif';
  const cleanQuote = String(quote || '').trim();
  const fontSize = cleanQuote.length > 180 ? 38 : cleanQuote.length > 110 ? 44 : 52;
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.fillStyle = palette.text;
  ctx.direction = isAr ? 'rtl' : 'ltr';

  const maxLineW = W - 210;
  const words = cleanQuote.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxLineW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);

  const lineH = Math.round(fontSize * 1.6);
  const totalTextH = lines.length * lineH;
  let y = Math.max(300, Math.round((H - totalTextH) / 2) + 20);
  lines.slice(0, 8).forEach((ln) => {
    ctx.fillText(ln, W / 2, y);
    y += lineH;
  });

  // Divider line
  ctx.fillStyle = palette.accent;
  ctx.fillRect(W / 2 - 70, H - 220, 140, 4);

  // Footer: Author & Article Title
  ctx.font = `800 30px ${fontFamily}`;
  ctx.fillStyle = palette.accent;
  ctx.fillText(author || 'الكاتب', W / 2, H - 160);

  if (articleTitle) {
    ctx.font = `600 23px ${fontFamily}`;
    ctx.fillStyle = palette.sub;
    ctx.fillText(String(articleTitle).slice(0, 62), W / 2, H - 112);
  }

  const link = document.createElement('a');
  link.download = `quote-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export default function EditorialAuthorSuitePanel({
  activeToolTab = 'radar',
  onChangeToolTab,
  draft,
  voiceDna,
  quotesVault = [],
  profName = '',
  onSaveVoiceDna,
  onSaveQuote,
  onDeleteQuote,
  onUpdateArticleContent,
  onNotify,
}) {
  // 0. Radar Cliché Cleaner & Deep Humanizer State
  const [cleaningCliches, setCleaningCliches] = useState(false);
  const [humanizingProgress, setHumanizingProgress] = useState(null); // { step, total, label } | null
  const [humanizeIntensity, setHumanizeIntensity] = useState('balanced'); // balanced | deep
  const [anchorScene, setAnchorScene] = useState('');
  const [anchorOpinion, setAnchorOpinion] = useState('');
  const [anchorExample, setAnchorExample] = useState('');
  const [editingSentenceIdx, setEditingSentenceIdx] = useState(null);
  const [editingSentenceVal, setEditingSentenceVal] = useState('');

  // 1. Voice DNA State
  const [dnaSample, setDnaSample] = useState(voiceDna?.sampleExcerpt || '');
  const [dnaBanned, setDnaBanned] = useState((voiceDna?.bannedPhrases || []).join('، '));
  const [extractingDna, setExtractingDna] = useState(false);

  useEffect(() => {
    if (voiceDna?.sampleExcerpt && !dnaSample) {
      setDnaSample(voiceDna.sampleExcerpt);
    }
    if (Array.isArray(voiceDna?.bannedPhrases) && voiceDna.bannedPhrases.length > 0 && !dnaBanned) {
      setDnaBanned(voiceDna.bannedPhrases.join('، '));
    }
  }, [voiceDna, dnaSample, dnaBanned]);

  // 2. Critics State
  const [criticsReport, setCriticsReport] = useState(null);
  const [runningCritics, setRunningCritics] = useState(false);
  const [applyingCriticKey, setApplyingCriticKey] = useState('');

  // 4. Vault State
  const [quoteText, setQuoteText] = useState('');
  const [quoteAuthor, setQuoteAuthor] = useState('');
  const [quoteTag, setQuoteTag] = useState('');
  const [vaultSearch, setVaultSearch] = useState('');
  const [weavingQuoteId, setWeavingQuoteId] = useState('');

  // 5. Quote Card PNG + Multi-Format State
  const [cardQuote, setCardQuote] = useState('');
  const [cardPaletteId, setCardPaletteId] = useState('royal');
  const [repurposeFmt, setRepurposeFmt] = useState('thread');
  const [repurposing, setRepurposing] = useState(false);
  const [repurposedOut, setRepurposedOut] = useState('');
  const [copiedOut, setCopiedOut] = useState(false);

  const radar = useMemo(
    () => analyzeEditorialRadar(draft?.content || '', draft?.references || []),
    [draft?.content, draft?.references]
  );

  const stylometry = useMemo(
    () => analyzeStylometryHumanity(draft?.content || '', draft?.references || []),
    [draft?.content, draft?.references]
  );

  // Auto-suggest pull-quotes from article body for PNG cards
  const candidateQuotes = useMemo(() => {
    const raw = String(draft?.content || '');
    const explicitQuotes = Array.from(raw.matchAll(/^>\s*(.+)$/gm)).map((m) => m[1].trim());
    if (explicitQuotes.length > 0) return explicitQuotes.slice(0, 5);
    const sentences = raw
      .replace(/^#{1,4}\s+.+$/gm, '')
      .split(/[.!؟?\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 35 && s.length <= 190);
    return sentences.slice(0, 4);
  }, [draft?.content]);

  const activeQuoteText = cardQuote || candidateQuotes[0] || draft?.thesis || '';
  const activePalette = QUOTE_CARD_PALETTES.find((p) => p.id === cardPaletteId) || QUOTE_CARD_PALETTES[0];
  const isAr = (draft?.language || 'ar') === 'ar';

  const filteredQuotes = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    if (!q) return quotesVault;
    return quotesVault.filter(
      (item) =>
        String(item.content || '').toLowerCase().includes(q) ||
        String(item.sourceRef || '').toLowerCase().includes(q) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [quotesVault, vaultSearch]);

  const handleExtractDna = async () => {
    if (dnaSample.trim().length < 60) {
      onNotify?.('ألصق فقرتين على الأقل من كتاباتك الحقيقية لاستخلاص بصمتك الأسلوبية بدقة.');
      return;
    }
    setExtractingDna(true);
    try {
      const extracted = await extractAuthorVoiceDna({
        sampleText: dnaSample,
        bannedPhrases: dnaBanned,
        language: draft?.language || 'ar',
      });
      cacheVoiceDna(extracted);
      await onSaveVoiceDna?.(extracted);
      onNotify?.('تم استخلاص بصمتك الأسلوبية الشخصية وتفعيلها على جميع مقالاتك!');
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر تحليل البصمة الأسلوبية.'}`);
    } finally {
      setExtractingDna(false);
    }
  };

  const handleToggleDnaEnabled = async () => {
    if (!voiceDna) return;
    const next = { ...voiceDna, enabled: voiceDna.enabled === false };
    cacheVoiceDna(next);
    await onSaveVoiceDna?.(next);
    onNotify?.(next.enabled ? 'تم تفعيل بصمتك الأسلوبية الشخصية.' : 'تم إيقاف البصمة الأسلوبية مؤقتاً.');
  };

  const handleSurgicalCleanCliches = async () => {
    if (!draft?.content?.trim() || radar.cliches.length === 0) return;
    setCleaningCliches(true);
    try {
      const beforeScore = radar.score;
      const { cleanedContent, cleanedParagraphsCount, removedCount } = await cleanArticleCliches({
        content: draft.content,
        cliches: radar.cliches,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
      });
      if (cleanedContent && cleanedContent !== draft.content) {
        await onUpdateArticleContent?.(cleanedContent, 'قبل تنظيف الكليشيهات تلقائياً');
        const afterScore = analyzeEditorialRadar(cleanedContent, draft.references || []).score;
        onNotify?.(
          `تم تنظيف ${removedCount} عبارة نمطية من ${cleanedParagraphsCount} فقرة بدقة! مؤشر الرصانة: ${beforeScore} ← ${afterScore}/100`
        );
      } else {
        onNotify?.('لم يتم رصد تغييرات مطلوبة.');
      }
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر تنظيف الكليشيهات.'}`);
    } finally {
      setCleaningCliches(false);
    }
  };

  const handleRunDeepHumanizer = async () => {
    if (!draft?.content?.trim() || radar.totalWords < 35) {
      onNotify?.('اكتب أو صُغ المقال أولاً (35 كلمة على الأقل) قبل تشغيل محرك الأنسنة.');
      return;
    }
    const beforeHumanity = stylometry.humanityScore;
    setHumanizingProgress({ step: 0, total: 1, label: 'تهيئة محرك الأنسنة وكسر البصمة الإيقاعية...' });
    try {
      const humanized = await runDeepHumanizerPass({
        content: draft.content,
        title: draft.title || draft.topic,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
        references: draft.references || [],
        intensity: humanizeIntensity,
        anchors: {
          scene: anchorScene,
          boldOpinion: anchorOpinion,
          concreteExample: anchorExample,
        },
        onProgress: (prog) => setHumanizingProgress(prog),
      });
      await onUpdateArticleContent?.(humanized, 'قبل الأنسنة العميقة');
      const afterHumanity = analyzeStylometryHumanity(humanized, draft.references || []).humanityScore;
      onNotify?.(
        `تمت الأنسنة العميقة وحُفظت نسخة احتياطية في آلة الزمن! مؤشر البشرية: ${beforeHumanity}% ← ${afterHumanity}%`
      );
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر إتمام الأنسنة العميقة.'}`);
    } finally {
      setTimeout(() => setHumanizingProgress(null), 900);
    }
  };

  const handleApplyManualSentenceEdit = async (originalSentence) => {
    const cleanNew = editingSentenceVal.trim();
    if (!cleanNew || cleanNew === originalSentence.trim()) {
      setEditingSentenceIdx(null);
      return;
    }
    const updated = replaceSentenceInArticle(draft.content, originalSentence, cleanNew);
    if (updated !== draft.content) {
      await onUpdateArticleContent?.(updated, 'لمسة بشرية يدوية على جملة');
      onNotify?.('تم تثبيت صياغتك البشرية داخل المقال وتحديث مؤشر البشرية!');
    }
    setEditingSentenceIdx(null);
    setEditingSentenceVal('');
  };

  const handleSummonCritics = async () => {
    if (!draft?.content?.trim() || radar.totalWords < 40) {
      onNotify?.('اكتب أو صُغ المقال أولاً (40 كلمة على الأقل) قبل استدعاء مجلس النقّاد.');
      return;
    }
    setRunningCritics(true);
    try {
      const report = await runCouncilOfCritics({
        title: draft.title || draft.topic,
        thesis: draft.thesis,
        content: draft.content,
        language: draft.language,
        register: draft.register,
        references: draft.references || [],
      });
      setCriticsReport(report);
      onNotify?.('اكتملت مراجعة مجلس النقّاد الثلاثة!');
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر استدعاء مجلس النقّاد.'}`);
    } finally {
      setRunningCritics(false);
    }
  };

  const handleApplyCritic = async (key, criticLabel, recommendation) => {
    if (!recommendation) return;
    setApplyingCriticKey(key);
    try {
      const updatedText = await applyCriticRecommendation({
        content: draft.content,
        criticLabel,
        recommendation,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
        references: draft.references || [],
      });
      await onUpdateArticleContent?.(updatedText, `تطبيق توصية: ${criticLabel}`);
      onNotify?.(`تم تطبيق توصية «${criticLabel}» وحفظ نسخة سابقة في سجل النسخ!`);
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر تطبيق التوصية.'}`);
    } finally {
      setApplyingCriticKey('');
    }
  };

  const handleAddQuoteToVault = async (e) => {
    e.preventDefault();
    if (!quoteText.trim()) return;
    await onSaveQuote?.({
      kind: 'quote_vault',
      title: quoteAuthor.trim() || 'شاهد محفوظ',
      content: quoteText.trim(),
      sourceRef: quoteAuthor.trim(),
      tags: quoteTag.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
    });
    setQuoteText('');
    setQuoteAuthor('');
    setQuoteTag('');
    onNotify?.('تم حفظ الشاهد في خزانتك الشخصية.');
  };

  const handleDirectInsertQuote = (qItem) => {
    const formatted = `> «${qItem.content}»${qItem.sourceRef ? ` — ${qItem.sourceRef}` : ''}`;
    const next = draft?.content ? `${draft.content.trim()}\n\n${formatted}` : formatted;
    onUpdateArticleContent?.(next, 'إدراج شاهد من الخزانة');
    onNotify?.('أُدرج الشاهد في متن المقال.');
  };

  const handleOrganicWeaveQuote = async (qItem) => {
    if (!draft?.content?.trim()) {
      handleDirectInsertQuote(qItem);
      return;
    }
    setWeavingQuoteId(qItem.id);
    try {
      const woven = await weaveQuoteIntoArticle({
        content: draft.content,
        quoteText: qItem.content,
        quoteAuthor: qItem.sourceRef,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
      });
      await onUpdateArticleContent?.(woven, 'دمج عضوي لشاهد');
      onNotify?.('تم دمج الشاهد عضوياً في أنسب فقرة داخل المقال!');
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر دمج الشاهد.'}`);
    } finally {
      setWeavingQuoteId('');
    }
  };

  const handleRepurpose = async (fmt) => {
    if (!draft?.content?.trim()) {
      onNotify?.('اكتب المقال أولاً لتحويله إلى صيغ النشر.');
      return;
    }
    setRepurposeFmt(fmt);
    setRepurposing(true);
    try {
      const out = await repurposeArticleFormat({
        title: draft.title || draft.topic,
        content: draft.content,
        format: fmt,
        language: draft.language,
        register: draft.register,
      });
      setRepurposedOut(out);
      onNotify?.('تم التحويل بنجاح وجاهز للنسخ والنشر!');
    } catch (err) {
      onNotify?.(`❌ ${err.message || 'تعذر التحويل.'}`);
    } finally {
      setRepurposing(false);
    }
  };

  const SUITE_TABS = [
    { id: 'radar', label: `رادار الجودة (${radar.score}/100)`, icon: Activity, color: radar.score >= 80 ? '#059669' : '#d97706' },
    { id: 'humanizer', label: `الأنسنة (${stylometry.humanityScore}%)`, icon: Fingerprint, color: stylometry.humanityScore >= 80 ? '#059669' : stylometry.humanityScore >= 60 ? '#d97706' : '#dc2626' },
    { id: 'critics', label: 'مجلس النقّاد الـ 3', icon: ShieldAlert, color: '#dc2626' },
    { id: 'dna', label: voiceDna?.enabled ? 'بصمتي ✓' : 'بصمة الكاتب DNA', icon: Dna, color: '#7c3aed' },
    { id: 'vault', label: `خزانة الشواهد (${quotesVault.length})`, icon: Quote, color: '#0284c7' },
    { id: 'publish', label: 'بطاقات PNG والنشر', icon: Share2, color: '#db2777' },
  ];

  return (
    <section
      className="glass-panel"
      style={{
        padding: '1rem 1.15rem',
        borderRadius: '16px',
        border: '1px solid rgba(99,102,241,0.28)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.85rem',
      }}
    >
      {/* Suite Header & Tabs */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.65rem' }}>
        <div style={{ fontWeight: 900, fontSize: '0.92rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Sparkles size={16} style={{ color: 'var(--violet)' }} />
          <span>مُختبر الكاتب المتقدم (الجودة · النقّاد · البصمة · الشواهد · النشر)</span>
        </div>
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {SUITE_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeToolTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeToolTab?.(t.id)}
                style={{
                  border: active ? `1.5px solid ${t.color}` : '1px solid var(--border)',
                  background: active ? `${t.color}16` : 'var(--bg-card)',
                  color: active ? t.color : 'var(--text-muted)',
                  borderRadius: '9px',
                  padding: '0.32rem 0.68rem',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                }}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ══════════ TAB 1: LIVE ANTI-AI & RHYTHM RADAR ══════════ */}
      {activeToolTab === 'radar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.55rem' }}>
            <div style={{ padding: '0.7rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>مؤشر الرصانة التحريرية</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: radar.score >= 80 ? '#059669' : '#d97706' }}>{radar.score} / 100</div>
            </div>
            <div style={{ padding: '0.7rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>إيقاع وتنوّع الجمل</div>
              <div style={{ fontSize: '0.92rem', fontWeight: 850, color: 'var(--text-main)', marginTop: 4 }}>{radar.rhythmVariety}</div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>متوسط {radar.avgSentenceWords} كلمة/جملة</div>
            </div>
            <div style={{ padding: '0.7rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>كاشف الكليشيهات</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: radar.cliches.length > 0 ? '#dc2626' : '#059669' }}>
                {radar.cliches.length === 0 ? 'نظيف 100%' : `${radar.cliches.length} عبارة نمطية`}
              </div>
            </div>
            <div style={{ padding: '0.7rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>تغطية التوثيق المرجعي</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#0284c7' }}>
                {radar.uniqueCitations} / {radar.totalRefs} مراجع
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{radar.citationCount} إحالة في المتن</div>
            </div>
          </div>

          {radar.cliches.length > 0 && (
            <div style={{ padding: '0.75rem', borderRadius: '11px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <AlertTriangle size={14} style={{ color: '#dc2626' }} />
                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#b91c1c' }}>كليشيهات مرصودة:</span>
                {radar.cliches.map((c) => (
                  <span key={c.phrase} style={{ fontSize: '0.72rem', padding: '0.14rem 0.5rem', borderRadius: '7px', background: '#fff', border: '1px solid rgba(239,68,68,0.35)', color: '#b91c1c', fontWeight: 750 }}>
                    «{c.phrase}» ×{c.count}
                  </span>
                ))}
              </div>
              <button
                type="button"
                disabled={cleaningCliches}
                onClick={handleSurgicalCleanCliches}
                style={{
                  border: 'none',
                  background: cleaningCliches ? '#991b1b' : '#dc2626',
                  color: '#fff',
                  borderRadius: '8px',
                  padding: '0.38rem 0.82rem',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  cursor: cleaningCliches ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.34rem',
                  opacity: cleaningCliches ? 0.9 : 1,
                }}
              >
                {cleaningCliches ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                <span>{cleaningCliches ? 'جاري تنظيف الفقرة بدقة...' : 'تنظيف الكليشيهات تلقائياً'}</span>
              </button>
            </div>
          )}

          {radar.sections.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 800, color: radar.sectionImbalance ? '#d97706' : 'var(--text-muted)' }}>
                توازن طول المحاور {radar.sectionImbalance ? '— يُنصح بتوسيع المحور الأقصر لتحقيق التوازن' : '— توزيع متوازن ✓'}
              </div>
              {radar.sections.map((sec, i) => {
                const maxW = Math.max(1, ...radar.sections.map((s) => s.words));
                const pct = Math.round((sec.words / maxW) * 100);
                return (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '160px 1fr 64px', gap: '0.5rem', alignItems: 'center', fontSize: '0.73rem' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700 }}>{sec.heading}</span>
                    <div style={{ height: '7px', borderRadius: '99px', background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #6366f1, #0ea5e9)' }} />
                    </div>
                    <span style={{ color: 'var(--text-muted)', textAlign: 'left', fontWeight: 700 }}>{sec.words} كلمة</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════ TAB 1B: STYLOMETRY & DEEP HUMANIZER ENGINE ══════════ */}
      {activeToolTab === 'humanizer' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* 4 Live Stylometry KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.55rem' }}>
            <div style={{ padding: '0.72rem', borderRadius: '11px', background: 'var(--bg-glass)', border: `1px solid ${stylometry.humanityScore >= 80 ? 'rgba(16,185,129,0.4)' : stylometry.humanityScore >= 60 ? 'rgba(245,158,11,0.4)' : 'rgba(239,68,68,0.4)'}` }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>مؤشر البصمة البشرية</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 900, color: stylometry.humanityScore >= 80 ? '#059669' : stylometry.humanityScore >= 60 ? '#d97706' : '#dc2626' }}>
                {stylometry.humanityScore}%
              </div>
              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 700 }}>{stylometry.verdict}</div>
            </div>

            <div style={{ padding: '0.72rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>التفجّر الإيقاعي (Burstiness σ)</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 900, color: stylometry.burstinessStdDev >= 8.5 ? '#059669' : '#d97706' }}>
                σ = {stylometry.burstinessStdDev}
              </div>
              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>{stylometry.burstinessLabel}</div>
            </div>

            <div style={{ padding: '0.72rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>التنوّع المعجمي (Entropy)</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 900, color: stylometry.lexicalDiversity >= 80 ? '#059669' : '#0284c7' }}>
                {stylometry.lexicalDiversity}%
              </div>
              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>ثراء المفردات غير المكررة</div>
            </div>

            <div style={{ padding: '0.72rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>تباين أطوال الفقرات</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 900, color: stylometry.paragraphCv >= 30 ? '#059669' : '#d97706', marginTop: 2 }}>
                {stylometry.paragraphLabel}
              </div>
              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>معامل التباين: {stylometry.paragraphCv}%</div>
            </div>
          </div>

          {/* Detected Structural AI Tells */}
          {stylometry.structuralTells.length > 0 ? (
            <div style={{ padding: '0.75rem', borderRadius: '11px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.32)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 850, color: '#b45309', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <AlertTriangle size={14} />
                <span>بصمات بنيوية آلية مرصودة (تكشفها أدوات الفحص الحديثة):</span>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {stylometry.structuralTells.map((tell) => (
                  <span
                    key={tell.id}
                    title={tell.tip}
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      padding: '0.2rem 0.6rem',
                      borderRadius: '8px',
                      background: tell.severity === 'high' ? 'rgba(239,68,68,0.12)' : 'var(--bg-card)',
                      border: `1px solid ${tell.severity === 'high' ? 'rgba(239,68,68,0.4)' : 'rgba(245,158,11,0.4)'}`,
                      color: tell.severity === 'high' ? '#b91c1c' : '#92400e',
                    }}
                  >
                    {tell.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            radar.totalWords >= 25 && (
              <div style={{ padding: '0.62rem 0.85rem', borderRadius: '10px', background: 'rgba(16,185,129,0.09)', border: '1px solid rgba(16,185,129,0.35)', color: '#047857', fontSize: '0.78rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <CheckCircle2 size={15} />
                <span>ممتاز! لم تُرصد أي بصمات بنيوية آلية مفضوحة في بنية مقالك.</span>
              </div>
            )
          )}

          {/* Lived-Experience Grounding (Optional high-impact human anchors) */}
          <div style={{ padding: '0.85rem', borderRadius: '12px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 850, color: 'var(--text-main)' }}>
              بذرة التجربة الحية (اختياري — أقوى وسيلة لجعل المقال بشرياً 100%):
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.5rem' }}>
              <input
                type="text"
                className="input-control"
                value={anchorScene}
                onChange={(e) => setAnchorScene(e.target.value)}
                placeholder="موقف أو مشهد حقيقي عشته (في القسم أو الواقع)..."
                style={{ padding: '0.46rem 0.72rem', borderRadius: '9px', fontSize: '0.77rem' }}
              />
              <input
                type="text"
                className="input-control"
                value={anchorOpinion}
                onChange={(e) => setAnchorOpinion(e.target.value)}
                placeholder="رأي جريء أو نقد شخصي تخالف فيه السائد..."
                style={{ padding: '0.46rem 0.72rem', borderRadius: '9px', fontSize: '0.77rem' }}
              />
              <input
                type="text"
                className="input-control"
                value={anchorExample}
                onChange={(e) => setAnchorExample(e.target.value)}
                placeholder="مثال محلي ملموس أو شاهد من بيئتك..."
                style={{ padding: '0.46rem 0.72rem', borderRadius: '9px', fontSize: '0.77rem' }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem', paddingTop: '0.2rem' }}>
              <div style={{ display: 'inline-flex', gap: '4px', padding: '3px', borderRadius: '9px', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                {[
                  { id: 'balanced', label: 'أنسنة متوازنة (تحفظ الرصانة)' },
                  { id: 'deep', label: 'أنسنة عميقة (كسر جذري للرتابة)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHumanizeIntensity(opt.id)}
                    style={{
                      border: 'none',
                      borderRadius: '7px',
                      padding: '0.28rem 0.65rem',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      background: humanizeIntensity === opt.id ? '#059669' : 'transparent',
                      color: humanizeIntensity === opt.id ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={Boolean(humanizingProgress)}
                onClick={handleRunDeepHumanizer}
                style={{
                  border: 'none',
                  background: 'linear-gradient(135deg, #059669, #0284c7)',
                  color: '#fff',
                  borderRadius: '10px',
                  padding: '0.48rem 1.05rem',
                  fontSize: '0.8rem',
                  fontWeight: 850,
                  cursor: humanizingProgress ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.38rem',
                  boxShadow: '0 6px 16px -6px rgba(5,150,105,0.55)',
                }}
              >
                {humanizingProgress ? <Loader2 size={14} className="animate-spin" /> : <Fingerprint size={14} />}
                <span>{humanizingProgress ? 'جاري الأنسنة العميقة...' : 'تشغيل محرك الأنسنة العميقة (محوراً بمحور)'}</span>
              </button>
            </div>

            {humanizingProgress && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', fontWeight: 800, color: '#059669' }}>
                  <span>{humanizingProgress.label}</span>
                  <span>{Math.round((humanizingProgress.step / Math.max(1, humanizingProgress.total)) * 100)}%</span>
                </div>
                <div style={{ height: '6px', borderRadius: '99px', background: 'rgba(16,185,129,0.16)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round((humanizingProgress.step / Math.max(1, humanizingProgress.total)) * 100)}%`, height: '100%', background: 'linear-gradient(90deg, #059669, #0ea5e9)', transition: 'width 0.3s ease' }} />
                </div>
              </div>
            )}
          </div>

          {/* Human-in-the-Loop Top 4 Robotic Sentences Quick Editor */}
          {stylometry.roboticSentences.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 850, color: 'var(--text-main)' }}>
                اللمسة البشرية السريعة (عدّل بيدك هذه الجمل ذات البصمة الآلية الأعلى — تستغرق دقيقتين فقط):
              </div>
              {stylometry.roboticSentences.map((item, idx) => {
                const isEditing = editingSentenceIdx === idx;
                return (
                  <div
                    key={idx}
                    style={{
                      padding: '0.7rem 0.85rem',
                      borderRadius: '11px',
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.35rem' }}>
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        {item.reasons.map((r, ri) => (
                          <span key={ri} style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.12rem 0.48rem', borderRadius: '99px', background: 'rgba(239,68,68,0.1)', color: '#b91c1c' }}>
                            {r}
                          </span>
                        ))}
                      </div>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSentenceIdx(idx);
                            setEditingSentenceVal(item.text);
                          }}
                          className="btn-outline"
                          style={{ padding: '0.24rem 0.62rem', borderRadius: '7px', fontSize: '0.72rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                        >
                          <Edit3 size={12} /> عدّلها بأسلوبك
                        </button>
                      )}
                    </div>

                    {isEditing ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        <textarea
                          className="input-control"
                          rows={2}
                          value={editingSentenceVal}
                          onChange={(e) => setEditingSentenceVal(e.target.value)}
                          style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '8px', fontSize: '0.82rem', lineHeight: 1.6 }}
                        />
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button
                            type="button"
                            onClick={() => handleApplyManualSentenceEdit(item.text)}
                            className="btn"
                            style={{ padding: '0.3rem 0.78rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 800 }}
                          >
                            تثبيت في المقال
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSentenceIdx(null)}
                            className="btn-outline"
                            style={{ padding: '0.3rem 0.65rem', borderRadius: '8px', fontSize: '0.73rem' }}
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.65 }}>
                        «{item.text}»
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════ TAB 2: COUNCIL OF 3 CRITICS ══════════ */}
      {activeToolTab === 'critics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              يقرأ مقالك 3 نقّاد افتراضيين (المنطقي، البلاغي، والقارئ النبيه) ويكشفون الثغرات مع إمكانية تطبيق أي توصية بنقرة واحدة.
            </div>
            <button
              type="button"
              disabled={runningCritics}
              onClick={handleSummonCritics}
              style={{
                border: 'none',
                background: 'linear-gradient(135deg, #dc2626, #ea580c)',
                color: '#fff',
                borderRadius: '10px',
                padding: '0.46rem 0.95rem',
                fontSize: '0.79rem',
                fontWeight: 850,
                cursor: runningCritics ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              {runningCritics ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
              <span>{runningCritics ? 'المجلس يقرأ المقال...' : 'استدعاء مجلس النقّاد الثلاثة'}</span>
            </button>
          </div>

          {criticsReport && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.65rem' }}>
              {[
                { key: 'devilAdvocate', label: 'محامي الشيطان (المنطق والحجاج)', icon: Scale, color: '#dc2626', data: criticsReport.devilAdvocate },
                { key: 'rhetoricEditor', label: 'المدقّق البلاغي والأدبي', icon: Feather, color: '#7c3aed', data: criticsReport.rhetoricEditor },
                { key: 'smartReader', label: 'القارئ النبيه (الإيقاع والأثر)', icon: Eye, color: '#0284c7', data: criticsReport.smartReader },
              ].map((c) => {
                if (!c.data) return null;
                const Icon = c.icon;
                const busy = applyingCriticKey === c.key;
                return (
                  <div
                    key={c.key}
                    style={{
                      padding: '0.85rem',
                      borderRadius: '13px',
                      background: 'var(--bg-glass)',
                      border: `1px solid ${c.color}38`,
                      borderTop: `3px solid ${c.color}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 850, color: c.color, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Icon size={14} /> {c.label}
                      </span>
                      <span style={{ fontSize: '0.76rem', fontWeight: 900, padding: '0.12rem 0.5rem', borderRadius: '99px', background: `${c.color}16`, color: c.color }}>
                        {c.data.score || '—'}/10
                      </span>
                    </div>
                    {c.data.verdict && <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)' }}>{c.data.verdict}</div>}
                    {Array.isArray(c.data.issues) && c.data.issues.length > 0 && (
                      <ul style={{ margin: 0, paddingInlineStart: '1.1rem', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.55 }}>
                        {c.data.issues.map((iss, idx) => <li key={idx}>{iss}</li>)}
                      </ul>
                    )}
                    {c.data.recommendation && (
                      <div style={{ marginTop: 'auto', paddingTop: '0.45rem', borderTop: '1px dashed var(--border)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-main)', lineHeight: 1.5 }}>
                          <strong>التوصية:</strong> {c.data.recommendation}
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(applyingCriticKey)}
                          onClick={() => handleApplyCritic(c.key, c.label, c.data.recommendation)}
                          style={{
                            border: `1px solid ${c.color}`,
                            background: busy ? c.color : `${c.color}12`,
                            color: busy ? '#fff' : c.color,
                            borderRadius: '8px',
                            padding: '0.34rem 0.65rem',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            cursor: busy ? 'wait' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          {busy ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                          <span>{busy ? 'جاري التنقيح...' : 'تطبيق هذه التوصية على المقال'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════ TAB 3: AUTHOR VOICE DNA ══════════ */}
      {activeToolTab === 'dna' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              ألصق 2–3 فقرات من كتاباتك الحقيقية ليستخلص النظام بصمتك الأسلوبية ويحقنها تلقائياً في كل مقال تكتبه.
            </div>
            {voiceDna && (
              <button
                type="button"
                onClick={handleToggleDnaEnabled}
                style={{
                  border: `1px solid ${voiceDna.enabled ? '#059669' : 'var(--border)'}`,
                  background: voiceDna.enabled ? 'rgba(16,185,129,0.12)' : 'var(--surface-2)',
                  color: voiceDna.enabled ? '#059669' : 'var(--text-muted)',
                  borderRadius: '99px',
                  padding: '0.28rem 0.78rem',
                  fontSize: '0.75rem',
                  fontWeight: 850,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <CheckCircle2 size={13} />
                <span>{voiceDna.enabled ? 'بصمتي مفعّلة في كل المقالات' : 'البصمة متوقفة مؤقتاً'}</span>
              </button>
            )}
          </div>

          <textarea
            className="input-control"
            rows={4}
            value={dnaSample}
            onChange={(e) => setDnaSample(e.target.value)}
            placeholder="ألصق هنا عيّنة من نصوصك السابقة أو أسلوب كاتب تُعجب به..."
            style={{ width: '100%', padding: '0.6rem 0.85rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }}
          />
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input-control"
              value={dnaBanned}
              onChange={(e) => setDnaBanned(e.target.value)}
              placeholder="عبارات تكرهها وتمنع ظهورها (مفصولة بفاصلة، مثلاً: لا يخفى على أحد، مما لا شك فيه)..."
              style={{ flex: '1 1 240px', padding: '0.45rem 0.75rem', borderRadius: '9px', fontSize: '0.78rem' }}
            />
            <button
              type="button"
              disabled={extractingDna}
              onClick={handleExtractDna}
              className="btn"
              style={{ padding: '0.46rem 0.95rem', borderRadius: '9px', fontSize: '0.79rem', fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              {extractingDna ? <Loader2 size={14} className="animate-spin" /> : <Dna size={14} />}
              <span>{extractingDna ? 'جاري التحليل...' : 'استخلاص بصمتي الأسلوبية'}</span>
            </button>
          </div>

          {voiceDna && (
            <div style={{ padding: '0.85rem', borderRadius: '12px', background: 'rgba(124,58,237,0.07)', border: '1px solid rgba(124,58,237,0.28)', display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.79rem' }}>
              <div><strong style={{ color: '#7c3aed' }}>الهوية الأسلوبية:</strong> {voiceDna.signatureStyle}</div>
              <div><strong style={{ color: '#7c3aed' }}>إيقاع الجمل:</strong> {voiceDna.cadence}</div>
              {voiceDna.toneRules?.length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {voiceDna.toneRules.map((r, i) => (
                    <span key={i} style={{ fontSize: '0.72rem', padding: '0.18rem 0.55rem', borderRadius: '99px', background: 'var(--bg-card)', border: '1px solid var(--border)', fontWeight: 700 }}>
                      ✦ {r}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ══════════ TAB 4: QUOTES & METAPHORS VAULT ══════════ */}
      {activeToolTab === 'vault' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <form onSubmit={handleAddQuoteToVault} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.45rem' }}>
            <input type="text" className="input-control" value={quoteText} onChange={(e) => setQuoteText(e.target.value)} placeholder="الشاهد / المقولة / البيت الشعري / الاستعارة *" style={{ gridColumn: '1 / -1', padding: '0.48rem 0.75rem', borderRadius: '9px', fontSize: '0.81rem' }} />
            <input type="text" className="input-control" value={quoteAuthor} onChange={(e) => setQuoteAuthor(e.target.value)} placeholder="القائل أو المصدر (مثلاً: ابن خلدون، بوانكاريه...)" style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.78rem' }} />
            <input type="text" className="input-control" value={quoteTag} onChange={(e) => setQuoteTag(e.target.value)} placeholder="الوسم (تربية، علم، فلسفة...)" style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.78rem' }} />
            <button type="submit" disabled={!quoteText.trim()} className="btn" style={{ padding: '0.42rem 0.85rem', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
              <Plus size={14} /> حفظ في الخزانة
            </button>
          </form>

          {quotesVault.length > 0 && (
            <input
              type="text"
              className="input-control"
              value={vaultSearch}
              onChange={(e) => setVaultSearch(e.target.value)}
              placeholder="ابحث في شواهدك المحفوظة..."
              style={{ padding: '0.4rem 0.75rem', borderRadius: '9px', fontSize: '0.78rem' }}
            />
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '0.55rem', maxHeight: '260px', overflowY: 'auto' }}>
            {filteredQuotes.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '1.2rem', fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                احفظ شواهدك ومقولاتك المفضلة هنا لإدراجها أو دمجها عضوياً داخل أي مقال.
              </div>
            ) : (
              filteredQuotes.map((q) => (
                <div key={q.id} style={{ padding: '0.7rem 0.8rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.55 }}>«{q.content}»</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                    <span>— {q.sourceRef || 'شاهد شخصي'}</span>
                    <button type="button" onClick={() => onDeleteQuote?.(q.id)} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer' }}><Trash2 size={12} /></button>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', marginTop: 'auto' }}>
                    <button type="button" onClick={() => handleDirectInsertQuote(q)} className="btn-outline" style={{ flex: 1, padding: '0.26rem 0.45rem', borderRadius: '7px', fontSize: '0.71rem', fontWeight: 750 }}>إدراج مباشر</button>
                    <button
                      type="button"
                      disabled={Boolean(weavingQuoteId)}
                      onClick={() => handleOrganicWeaveQuote(q)}
                      style={{ flex: 1, border: '1px solid rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.1)', color: 'var(--violet)', borderRadius: '7px', padding: '0.26rem 0.45rem', fontSize: '0.71rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}
                    >
                      {weavingQuoteId === q.id ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                      <span>دمج عضوي</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ══════════ TAB 5: QUOTE CARDS PNG & MULTI-FORMAT PUBLISHER ══════════ */}
      {activeToolTab === 'publish' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '0.95rem', alignItems: 'start' }}>
          {/* Left: Luxury Quote Card PNG Maker */}
          <div style={{ padding: '0.85rem', borderRadius: '13px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.84rem' }}>مصنع بطاقات الاقتباس البصرية (<bdi dir="ltr">PNG HD</bdi>)</div>

            {candidateQuotes.length > 0 && (
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {candidateQuotes.map((cq, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCardQuote(cq)}
                    style={{ border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', borderRadius: '7px', padding: '0.18rem 0.5rem', fontSize: '0.7rem', cursor: 'pointer', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    اقتباس {idx + 1}
                  </button>
                ))}
              </div>
            )}

            <textarea
              className="input-control"
              rows={2}
              value={activeQuoteText}
              onChange={(e) => setCardQuote(e.target.value)}
              placeholder="اكتب أو اختر أجمل جملة من مقالك..."
              style={{ width: '100%', padding: '0.45rem 0.7rem', borderRadius: '9px', fontSize: '0.79rem' }}
            />

            {/* Live Card Preview */}
            <div
              dir={isAr ? 'rtl' : 'ltr'}
              style={{
                padding: '1.25rem 1rem',
                borderRadius: '12px',
                background: `linear-gradient(145deg, ${activePalette.bg1}, ${activePalette.bg2})`,
                color: activePalette.text,
                border: `1.5px solid ${activePalette.accent}88`,
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem',
              }}
            >
              <div style={{ fontSize: '1.5rem', color: activePalette.accent, lineHeight: 1 }}>«</div>
              <div style={{ fontSize: '0.9rem', fontWeight: 800, lineHeight: 1.65 }}>
                {activeQuoteText || 'أجمل جملة من مقالك ستظهر هنا بتصميم فاخر...'}
              </div>
              <div style={{ width: '40px', height: '2px', background: activePalette.accent, margin: '2px auto' }} />
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: activePalette.accent }}>
                {draft?.author || profName || 'الكاتب'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem' }}>
              <div style={{ display: 'flex', gap: '5px' }}>
                {QUOTE_CARD_PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setCardPaletteId(p.id)}
                    title={p.label}
                    style={{ width: '24px', height: '24px', borderRadius: '7px', background: `linear-gradient(135deg, ${p.bg1}, ${p.bg2})`, border: cardPaletteId === p.id ? `2px solid ${p.accent}` : '1px solid var(--border)', cursor: 'pointer' }}
                  />
                ))}
              </div>
              <button
                type="button"
                disabled={!activeQuoteText.trim()}
                onClick={() => downloadQuoteCardPng({ quote: activeQuoteText, author: draft?.author || profName, articleTitle: draft?.title || draft?.topic, palette: activePalette, isAr })}
                className="btn"
                style={{ padding: '0.4rem 0.85rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}
              >
                <Download size={13} /> تحميل البطاقة <bdi dir="ltr">PNG</bdi>
              </button>
            </div>
          </div>

          {/* Right: Multi-Format Repurposing */}
          <div style={{ padding: '0.85rem', borderRadius: '13px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.84rem' }}>تحويل المقال لصيغ النشر الفوري</div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {[
                { id: 'thread', label: 'سلسلة منشورات فكرية' },
                { id: 'podcast', label: 'نص بودكاست / فيديو' },
                { id: 'executive', label: 'بطاقة خلاصة تنفيذية' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={repurposing}
                  onClick={() => handleRepurpose(f.id)}
                  style={{
                    border: `1px solid ${repurposeFmt === f.id && repurposedOut ? 'var(--violet)' : 'var(--border)'}`,
                    background: repurposeFmt === f.id && repurposing ? 'var(--violet)' : 'var(--bg-card)',
                    color: repurposeFmt === f.id && repurposing ? '#fff' : 'var(--text-main)',
                    borderRadius: '8px',
                    padding: '0.36rem 0.7rem',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    cursor: repurposing ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  {repurposeFmt === f.id && repurposing && <Loader2 size={12} className="animate-spin" />}
                  <span>{f.label}</span>
                </button>
              ))}
            </div>

            {repurposedOut ? (
              <>
                <textarea
                  className="input-control"
                  rows={9}
                  value={repurposedOut}
                  onChange={(e) => setRepurposedOut(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem 0.8rem', borderRadius: '10px', fontSize: '0.8rem', lineHeight: 1.7 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(repurposedOut);
                    setCopiedOut(true);
                    setTimeout(() => setCopiedOut(false), 2000);
                  }}
                  className="btn-outline"
                  style={{ alignSelf: 'flex-start', padding: '0.34rem 0.75rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  {copiedOut ? <><Check size={13} /> تم النسخ</> : <><Copy size={13} /> نسخ النص</>}
                </button>
              </>
            ) : (
              <div style={{ padding: '2rem 0.75rem', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                اختر صيغة من الأعلى لتحويل مقالك الرصين إلى سلسلة منشورات فكرية أو نص صوتي أو خلاصة تنفيذية بضغطة واحدة.
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
