// src/components/editorial/EditorialStudioWorkspace.jsx
// استوديو المقالات الرصينة — واجهة عربية متقنة RTL مع ميثاق أسلوبي، معماري أفكار، باحث مراجع حقيقية، وصقل تحريري.

import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Feather, Sparkles, Search, Plus, Trash2, Save, Printer, Eye, Edit3,
  BookOpen, ExternalLink, Check, Loader2, Lightbulb, Wand2, RefreshCw,
  Landmark, Newspaper, GraduationCap, Compass, BookMarked, CheckCircle2,
  AlignRight, Quote, Target, ArrowUp, ArrowDown, Link2, Layers, ChevronDown, ChevronUp,
  Maximize2, Activity, Dna, Fingerprint
} from 'lucide-react';
import {
  EDITORIAL_LANGUAGES,
  EDITORIAL_REGISTERS,
  EDITORIAL_LENGTHS,
  EDITORIAL_VOICES,
  getRegisterMeta,
  countArticleWords,
  formatReferenceCitation,
  searchRealReferences,
  generateArticleArchitecture,
  draftFullEditorialArticle,
  draftContextualAxis,
  expandContextualAxis,
  assembleArticleFromWovenParts,
  weaveSequentialArticle,
  polishArticleText,
  suggestEditorialTitles,
  analyzeEditorialRadar,
  analyzeStylometryHumanity,
} from '../../services/editorialStudioService';
import { openSingleArticlePrintWindow, renderEditorialBodyHtml } from '../../utils/generateEditorialBookPDF';
import EditorialSanctuaryModal from './EditorialSanctuaryModal';
import EditorialAuthorSuitePanel from './EditorialAuthorSuitePanel';

const REGISTER_ICONS = {
  eloquent: Landmark,
  journalistic: Newspaper,
  academic: GraduationCap,
  didactic: Compass,
  philosophical: Feather,
  vulgarisation: Sparkles,
};

const EMPTY_ARTICLE = (profName = '') => ({
  id: null,
  kind: 'article',
  title: '',
  topic: '',
  language: 'ar',
  register: 'eloquent',
  length: 'medium',
  voice: 'we',
  audience: '',
  author: profName || '',
  authorRole: '',
  publishedDate: '',
  publicationLabel: '',
  footerNote: '',
  thesis: '',
  originalAngles: [],
  outline: [],
  seedNotes: '',
  content: '',
  references: [],
  versions: [],
  tags: [],
  status: 'in_progress',
});

function withVersionSnapshot(currentDraft, label = 'نسخة سابقة') {
  const prevText = String(currentDraft?.content || '').trim();
  if (!prevText) return Array.isArray(currentDraft?.versions) ? currentDraft.versions : [];
  const existing = Array.isArray(currentDraft?.versions) ? currentDraft.versions : [];
  if (existing[0]?.content === prevText) return existing;
  const snap = {
    id: `ver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label,
    content: currentDraft.content,
    createdAt: new Date().toISOString(),
  };
  return [snap, ...existing].slice(0, 15);
}

function StepHeading({ num, icon: Icon, title, subtitle, color = '#6366f1', action = null }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', paddingBottom: '0.6rem', borderBottom: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
        <span
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '8px',
            background: `${color}1c`,
            color,
            border: `1px solid ${color}40`,
            fontWeight: 900,
            fontSize: '0.8rem',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {num}
        </span>
        <div>
          <div style={{ fontWeight: 850, fontSize: '0.92rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            {Icon && <Icon size={15} style={{ color }} />}
            <span>{title}</span>
          </div>
          {subtitle && (
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '1px' }}>{subtitle}</div>
          )}
        </div>
      </div>
      {action}
    </div>
  );
}

export default function EditorialStudioWorkspace({
  articles = [],
  brainNotes = [],
  voiceDna = null,
  quotesVault = [],
  profName = '',
  isMobile = false,
  onSaveArticle,
  onDeleteArticle,
  onSaveVoiceDna,
  onSaveQuote,
  onDeleteQuote,
  onOpenBookStudio,
  onNotify,
}) {
  const [draft, setDraft] = useState(() => EMPTY_ARTICLE(profName));
  const [viewMode, setViewMode] = useState('edit'); // edit | preview
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [inlineError, setInlineError] = useState('');
  const [sanctuaryOpen, setSanctuaryOpen] = useState(false);
  const [suiteTab, setSuiteTab] = useState('radar');
  const authorSuiteRef = useRef(null);

  // Architecture & Ideas expansion
  const [buildingArch, setBuildingArch] = useState(false);
  const [suggestedTitles, setSuggestedTitles] = useState([]);
  const [suggestedKeywords, setSuggestedKeywords] = useState([]);

  // Real References Finder
  const [refQuery, setRefQuery] = useState('');
  const [searchingRefs, setSearchingRefs] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [manualRef, setManualRef] = useState({ title: '', authors: '', year: '', venue: '', url: '' });
  const [showManualRef, setShowManualRef] = useState(false);

  // Writing, Sequential Weaver & Polishing
  const [drafting, setDrafting] = useState(false);
  const [weavingProgress, setWeavingProgress] = useState(null); // { step, total, label } | null
  const [busyAxisKey, setBusyAxisKey] = useState(''); // `${idx}:draft` | `${idx}:expand`
  const [expandedAxisId, setExpandedAxisId] = useState(null);
  const [polishingAction, setPolishingAction] = useState('');
  const bodyTextareaRef = useRef(null);

  const isAr = draft.language === 'ar';
  const contentDir = isAr ? 'rtl' : 'ltr';
  const activeRegister = getRegisterMeta(draft.register);
  const wordCount = useMemo(() => countArticleWords(draft.content), [draft.content]);
  const readMinutes = Math.max(1, Math.round(wordCount / 190));
  const liveRadar = useMemo(
    () => analyzeEditorialRadar(draft.content, draft.references),
    [draft.content, draft.references]
  );
  const liveStylometry = useMemo(
    () => analyzeStylometryHumanity(draft.content, draft.references),
    [draft.content, draft.references]
  );

  // Sync edits made inside the interactive Print Studio back into the article draft
  useEffect(() => {
    const onMsg = (e) => {
      const data = e?.data;
      if (!data || data.type !== 'EDITORIAL_PRINT_META_SYNC' || !data.payload) return;
      const p = data.payload;
      setDraft((prev) => {
        if (data.articleId && prev.id && data.articleId !== prev.id) return prev;
        return {
          ...prev,
          ...(p.title ? { title: p.title } : {}),
          author: p.author ?? prev.author,
          authorRole: p.authorRole ?? prev.authorRole,
          publishedDate: p.publishedDate ?? prev.publishedDate,
          publicationLabel: p.publicationLabel ?? prev.publicationLabel,
          footerNote: p.footerNote ?? prev.footerNote,
        };
      });
      setIsDirty(true);
      onNotify?.('تمت مزامنة بيانات الكاتب والنشر من استوديو الطباعة — اضغط «حفظ المقال» لتثبيتها في السحابة.');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onNotify]);

  const jumpToAuthorSuite = (tabId) => {
    setSuiteTab(tabId);
    setTimeout(() => {
      authorSuiteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  const patchDraft = (updater) => {
    setIsDirty(true);
    setDraft(updater);
  };

  const selectExistingArticle = (art) => {
    setDraft({
      ...EMPTY_ARTICLE(profName),
      ...art,
      outline: Array.isArray(art.outline) ? art.outline : [],
      references: Array.isArray(art.references) ? art.references : [],
      originalAngles: Array.isArray(art.originalAngles) ? art.originalAngles : [],
      versions: Array.isArray(art.versions) ? art.versions : [],
    });
    setRefQuery(art.topic || art.title || '');
    setSuggestedTitles([]);
    setIsDirty(false);
    setViewMode('edit');
  };

  const handleImportBrainNote = (noteId) => {
    const note = brainNotes.find((n) => n.id === noteId);
    if (!note) return;
    const hasAr = /[\u0600-\u06FF]/.test(`${note.title || ''} ${note.content || ''}`);
    patchDraft((prev) => ({
      ...prev,
      title: prev.title || note.title || '',
      topic: prev.topic || note.title || '',
      language: hasAr ? 'ar' : 'fr',
      seedNotes: prev.seedNotes ? `${prev.seedNotes}\n\n${note.content || ''}` : (note.content || ''),
      tags: Array.from(new Set([...(prev.tags || []), ...(note.tags || [])])),
    }));
    if (!refQuery) setRefQuery(note.title || '');
    onNotify?.('تم استيراد الفكرة من عقلك الثاني بنجاح.');
  };

  const persistDraft = async (nextDraftObj, { silent = false } = {}) => {
    const target = nextDraftObj || draft;
    if (!target.title?.trim() && !target.topic?.trim() && !target.content?.trim()) {
      if (!silent) onNotify?.('أدخل عنواناً أو موضوعاً قبل الحفظ.');
      return null;
    }
    setSaving(true);
    try {
      const wCount = countArticleWords(target.content);
      const payload = {
        ...target,
        kind: 'article',
        title: (target.title || target.topic || 'مقال بدون عنوان').trim(),
        author: target.author || profName || '',
        status: wCount > 200 ? 'published' : 'in_progress',
      };
      const saved = await onSaveArticle(payload);
      if (saved) {
        setDraft((prev) => ({ ...prev, ...saved }));
        setIsDirty(false);
        if (!silent) onNotify?.('تم حفظ المقال ومراجعه بنجاح.');
      }
      return saved;
    } catch (err) {
      if (!silent) onNotify?.(err.message || 'تعذر حفظ المقال.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSearchReferences = async (customQ = '') => {
    const q = String(customQ || refQuery || draft.topic || draft.title || '').trim();
    if (!q) {
      onNotify?.('اكتب موضوعاً أو كلمة مفتاحية للبحث عن مراجع حقيقية.');
      return;
    }
    setRefQuery(q);
    setSearchingRefs(true);
    try {
      const res = await searchRealReferences({ query: q, language: draft.language, limit: 12 });
      setSearchResults(res.references || []);
      if ((res.references || []).length === 0) {
        onNotify?.('لم تُعثر نتائج بهذه الصيغة — جرّب كلمة أقصر أو كلمة مفتاحية بالفرنسية/الإنجليزية.');
      } else {
        onNotify?.(`تم العثور على ${res.references.length} مرجعاً حقيقياً موثّقاً.`);
      }
    } catch (err) {
      onNotify?.(err.message || 'تعذر البحث عن المراجع.');
    } finally {
      setSearchingRefs(false);
    }
  };

  const toggleAdoptReference = (ref) => {
    patchDraft((prev) => {
      const list = prev.references || [];
      const exists = list.some((r) => r.id === ref.id || (r.doi && ref.doi && r.doi === ref.doi));
      return {
        ...prev,
        references: exists ? list.filter((r) => r.id !== ref.id) : [...list, ref],
      };
    });
  };

  const handleAddManualRef = () => {
    if (!manualRef.title.trim()) return;
    const item = {
      id: `man_${Date.now().toString(36)}`,
      source: 'مرجع شخصي',
      type: 'book',
      title: manualRef.title.trim(),
      authors: manualRef.authors.split(',').map((s) => s.trim()).filter(Boolean),
      year: manualRef.year.trim(),
      venue: manualRef.venue.trim(),
      url: manualRef.url.trim(),
      doi: '',
    };
    patchDraft((prev) => ({ ...prev, references: [...(prev.references || []), item] }));
    setManualRef({ title: '', authors: '', year: '', venue: '', url: '' });
    setShowManualRef(false);
  };

  const handleBuildArchitecture = async () => {
    const topic = (draft.topic || draft.title || '').trim();
    if (!topic) {
      onNotify?.('حدّد موضوع المقال أولاً لتوسيعه وهيكلة محاوره.');
      return;
    }
    setBuildingArch(true);
    setInlineError('');
    try {
      const arch = await generateArticleArchitecture({
        topic,
        seedNotes: draft.seedNotes,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
        audience: draft.audience,
        references: draft.references || [],
      });
      setSuggestedTitles(arch.suggestedTitles || []);
      setSuggestedKeywords(arch.searchKeywords || []);
      const nextDraft = {
        ...draft,
        title: draft.title.trim() || arch.suggestedTitles?.[0] || topic,
        thesis: arch.centralThesis || draft.thesis,
        originalAngles: Array.isArray(arch.originalAngles) ? arch.originalAngles : draft.originalAngles,
        outline: Array.isArray(arch.outline) ? arch.outline : draft.outline,
      };
      setDraft(nextDraft);
      if (!refQuery && arch.searchKeywords?.[0]) setRefQuery(arch.searchKeywords[0]);
      await persistDraft(nextDraft, { silent: true });
      onNotify?.('تم بناء الإشكالية والمخطط العميق وحفظ المسودة تلقائياً.');
    } catch (err) {
      const msg = err.message || 'تعذر توليد المخطط.';
      setInlineError(msg);
      onNotify?.(`❌ ${msg}`);
    } finally {
      setBuildingArch(false);
    }
  };

  const moveOutlineAxis = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= (draft.outline || []).length) return;
    patchDraft((p) => {
      const next = [...(p.outline || [])];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...p, outline: next };
    });
  };

  const handleDraftSingleAxis = async (idx, isExpand = false) => {
    const topic = (draft.topic || draft.title || '').trim();
    if (!topic) {
      onNotify?.('أدخل موضوع المقال أو عنوانه أولاً.');
      return;
    }
    const key = `${idx}:${isExpand ? 'expand' : 'draft'}`;
    setBusyAxisKey(key);
    setInlineError('');
    try {
      const text = isExpand
        ? await expandContextualAxis({
            title: draft.title || topic,
            thesis: draft.thesis,
            outline: draft.outline,
            axisIndex: idx,
            language: draft.language,
            register: draft.register,
            voice: draft.voice,
            audience: draft.audience,
            references: draft.references || [],
          })
        : await draftContextualAxis({
            title: draft.title || topic,
            topic,
            thesis: draft.thesis,
            outline: draft.outline,
            axisIndex: idx,
            introText: draft.intro || '',
            language: draft.language,
            register: draft.register,
            length: draft.length,
            voice: draft.voice,
            audience: draft.audience,
            references: draft.references || [],
          });

      const nextOutline = (draft.outline || []).map((o, i) => (i === idx ? { ...o, draft: text } : o));
      const assembled = assembleArticleFromWovenParts({
        intro: draft.intro || '',
        outline: nextOutline,
        conclusion: draft.conclusion || '',
      });
      const nextDraft = { ...draft, outline: nextOutline, content: assembled };
      setDraft(nextDraft);
      setExpandedAxisId(nextOutline[idx]?.id || idx);
      await persistDraft(nextDraft, { silent: true });
      onNotify?.(
        isExpand
          ? `تم تعميق وتوسيع المحور ${idx + 1} ودمجه بسلاسة في المقال.`
          : `تمت كتابة المحور ${idx + 1} بربط سياقي سلس مع ما قبله وما بعده.`
      );
    } catch (err) {
      const msg = err.message || 'تعذر كتابة المحور.';
      setInlineError(msg);
      onNotify?.(`❌ ${msg}`);
    } finally {
      setBusyAxisKey('');
    }
  };

  const handleWeaveSequential = async () => {
    const topic = (draft.topic || draft.title || '').trim();
    if (!topic) {
      onNotify?.('أدخل موضوع المقال أو عنوانه أولاً.');
      return;
    }
    if (!Array.isArray(draft.outline) || draft.outline.length === 0) {
      onNotify?.('اضغط أولاً على «توسيع الفكرة وبناء المخطط العميق» لتكوين المحاور.');
      return;
    }
    setWeavingProgress({ step: 0, total: draft.outline.length + 2, label: 'تهيئة محرك النسج المتسلسل السياقي...' });
    setInlineError('');
    try {
      const result = await weaveSequentialArticle({
        title: draft.title || topic,
        topic,
        thesis: draft.thesis,
        outline: draft.outline,
        intro: draft.intro || '',
        conclusion: draft.conclusion || '',
        language: draft.language,
        register: draft.register,
        length: draft.length,
        voice: draft.voice,
        audience: draft.audience,
        references: draft.references || [],
        onProgress: (prog) => {
          setWeavingProgress({ step: prog.step, total: prog.total, label: prog.label });
          if (prog.partialContent || prog.updatedOutline) {
            setDraft((prev) => ({
              ...prev,
              ...(prog.intro !== undefined ? { intro: prog.intro } : {}),
              ...(prog.conclusion !== undefined ? { conclusion: prog.conclusion } : {}),
              ...(prog.updatedOutline ? { outline: prog.updatedOutline } : {}),
              ...(prog.partialContent ? { content: prog.partialContent } : {}),
            }));
          }
        },
      });
      const finalDraft = {
        ...draft,
        versions: withVersionSnapshot(draft, 'قبل النسج المتسلسل'),
        intro: result.intro,
        outline: result.outline,
        conclusion: result.conclusion,
        content: result.content,
      };
      setDraft(finalDraft);
      await persistDraft(finalDraft, { silent: true });
      onNotify?.('اكتمل النسج المتسلسل المترابط للمقال وحُفظ تلقائياً في السحابة!');
    } catch (err) {
      const msg = err.message || 'تعذر إتمام النسج المتسلسل.';
      setInlineError(msg);
      onNotify?.(`❌ ${msg}`);
    } finally {
      setTimeout(() => setWeavingProgress(null), 1200);
    }
  };

  const handleDraftFullArticle = async () => {
    const topic = (draft.topic || draft.title || '').trim();
    if (!topic) {
      onNotify?.('أدخل موضوع المقال أو عنوانه أولاً.');
      return;
    }
    setDrafting(true);
    setInlineError('');
    try {
      const text = await draftFullEditorialArticle({
        title: draft.title || topic,
        topic,
        thesis: draft.thesis,
        outline: draft.outline,
        seedNotes: draft.seedNotes,
        language: draft.language,
        register: draft.register,
        length: draft.length,
        voice: draft.voice,
        audience: draft.audience,
        references: draft.references || [],
      });
      const nextDraft = {
        ...draft,
        versions: withVersionSnapshot(draft, 'قبل صياغة كاملة جديدة'),
        content: text,
      };
      setDraft(nextDraft);
      await persistDraft(nextDraft, { silent: true });
      onNotify?.('تمت صياغة المقال بالأسلوب المختار وحفظه تلقائياً.');
    } catch (err) {
      const msg = err.message || 'تعذر صياغة المقال.';
      setInlineError(msg);
      onNotify?.(`❌ ${msg}`);
    } finally {
      setDrafting(false);
    }
  };

  const handlePolish = async (action) => {
    const el = bodyTextareaRef.current;
    const selStart = el ? el.selectionStart : 0;
    const selEnd = el ? el.selectionEnd : 0;
    const hasSelection = el && selEnd > selStart + 10;
    const targetText = hasSelection ? draft.content.slice(selStart, selEnd) : draft.content;

    if (!targetText.trim()) {
      onNotify?.('اكتب نصاً أو ولّد المقال أولاً لتطبيق أدوات الصقل.');
      return;
    }

    setPolishingAction(action);
    setInlineError('');
    try {
      if (action === 'titles') {
        const titles = await suggestEditorialTitles({
          title: draft.title || draft.topic,
          content: draft.content,
          language: draft.language,
          register: draft.register,
        });
        setSuggestedTitles(titles);
        onNotify?.('تم اقتراح 5 عناوين بديلة رصينة.');
        return;
      }

      const polished = await polishArticleText({
        text: targetText,
        action,
        language: draft.language,
        register: draft.register,
        voice: draft.voice,
        references: draft.references || [],
      });

      let nextContent = polished;
      if (action === 'pullquotes') {
        nextContent = `${polished}\n\n${draft.content}`;
      } else if (hasSelection) {
        nextContent = draft.content.slice(0, selStart) + polished + draft.content.slice(selEnd);
      }

      const nextDraft = {
        ...draft,
        versions: withVersionSnapshot(draft, `قبل صقل (${action})`),
        content: nextContent,
      };
      setDraft(nextDraft);
      await persistDraft(nextDraft, { silent: true });
      onNotify?.(
        action === 'pullquotes'
          ? 'أُضيفت الجمل المحورية البارزة أعلى المقال.'
          : hasSelection
            ? 'تم صقل الفقرة المحددة وحفظ التعديل.'
            : 'تم صقل المقال بالكامل وحفظه.'
      );
    } catch (err) {
      const msg = err.message || 'تعذر تنفيذ أداة الصقل.';
      setInlineError(msg);
      onNotify?.(`❌ ${msg}`);
    } finally {
      setPolishingAction('');
    }
  };

  const handleUpdateContentWithSnapshot = async (nextContent, label = 'تحديث تحريري') => {
    const nextDraft = {
      ...draft,
      versions: withVersionSnapshot(draft, label),
      content: nextContent,
    };
    setDraft(nextDraft);
    await persistDraft(nextDraft, { silent: true });
  };

  const handleCreateManualSnapshot = (label = 'لقطة يدوية') => {
    if (!draft.content?.trim()) {
      onNotify?.('لا يوجد نص لحفظ لقطة منه بعد.');
      return;
    }
    const nextVersions = withVersionSnapshot(draft, label);
    const nextDraft = { ...draft, versions: nextVersions };
    setDraft(nextDraft);
    persistDraft(nextDraft, { silent: true });
    onNotify?.('تم حفظ لقطة من النص الحالي في آلة الزمن.');
  };

  const handleRestoreVersion = (ver) => {
    if (!ver?.content) return;
    const nextDraft = {
      ...draft,
      versions: withVersionSnapshot(draft, 'قبل استرجاع نسخة سابقة'),
      content: ver.content,
    };
    setDraft(nextDraft);
    persistDraft(nextDraft, { silent: true });
    onNotify?.(`تم استرجاع النسخة: ${ver.label || 'نسخة سابقة'}`);
  };

  const handleSendToBook = async () => {
    const saved = await persistDraft(draft, { silent: true });
    if (saved) {
      onNotify?.('تم حفظ المقال — يمكنك الآن إدراجه داخل أي باب في مصنع الكتب.');
      onOpenBookStudio?.();
    }
  };

  return (
    <div
      dir="rtl"
      style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr' : '265px minmax(0, 1fr)',
        gap: '1rem',
        alignItems: 'start',
        fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      {/* ── RIGHT SIDEBAR (in RTL): Saved Articles Library ── */}
      <aside
        className="glass-panel"
        style={{
          padding: '1rem',
          borderRadius: '16px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          position: isMobile ? 'static' : 'sticky',
          top: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <div style={{ fontWeight: 850, fontSize: '0.92rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Feather size={15} style={{ color: 'var(--violet)' }} />
            <span>مقالاتي ({articles.length})</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(EMPTY_ARTICLE(profName));
              setSuggestedTitles([]);
              setSearchResults([]);
              setRefQuery('');
              setIsDirty(false);
            }}
            className="btn"
            style={{ padding: '0.32rem 0.7rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
          >
            <Plus size={13} />
            <span>جديد</span>
          </button>
        </div>

        {/* Import seed idea from Second Brain */}
        {brainNotes.length > 0 && (
          <select
            className="input-control"
            value=""
            onChange={(e) => {
              if (e.target.value) handleImportBrainNote(e.target.value);
            }}
            style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '10px', fontSize: '0.76rem', fontWeight: 650 }}
          >
            <option value="">استيراد بذرة فكرة من العقل الثاني...</option>
            {brainNotes.slice(0, 40).map((n) => (
              <option key={n.id} value={n.id}>{n.title || 'فكرة'}</option>
            ))}
          </select>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '560px', overflowY: 'auto' }}>
          {articles.length === 0 ? (
            <div style={{ padding: '1.6rem 0.6rem', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
              ابدأ بصياغة أول مقال رصين لك، ثم اجمع مقالاتك لاحقاً في كتاب مفهرس ومغلّف.
            </div>
          ) : (
            articles.map((art) => {
              const active = draft.id && draft.id === art.id;
              const reg = getRegisterMeta(art.register);
              const RegIcon = REGISTER_ICONS[reg.id] || Feather;
              const wCount = countArticleWords(art.content);
              return (
                <div
                  key={art.id}
                  onClick={() => selectExistingArticle(art)}
                  style={{
                    padding: '0.68rem 0.78rem',
                    borderRadius: '12px',
                    border: active ? `1.5px solid ${reg.color}` : '1px solid var(--border)',
                    background: active ? `${reg.color}12` : 'var(--bg-glass)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.3rem',
                    transition: 'border-color 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, color: reg.color, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                      <RegIcon size={12} />
                      <span>{art.language === 'ar' ? reg.labelAr : reg.labelFr}</span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm('حذف هذا المقال نهائياً؟')) {
                          onDeleteArticle(art.id);
                          if (draft.id === art.id) setDraft(EMPTY_ARTICLE(profName));
                        }
                      }}
                      style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div
                    dir={art.language === 'ar' ? 'rtl' : 'ltr'}
                    style={{ fontWeight: 800, fontSize: '0.83rem', color: 'var(--text-main)', lineHeight: 1.4 }}
                  >
                    {art.title || art.topic || 'مقال بدون عنوان'}
                  </div>
                  <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{wCount} كلمة</span>
                    <span>{(art.references || []).length} مراجع</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* ── MAIN WORKBENCH: 4 Clean Numbered Steps ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', minWidth: 0 }}>
        {/* Compact Status & Quick Actions Bar */}
        <div
          className="glass-panel"
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '14px',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', fontSize: '0.78rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.18rem 0.6rem',
                borderRadius: '99px',
                fontWeight: 800,
                background: !isDirty && draft.id ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)',
                color: !isDirty && draft.id ? '#059669' : '#b45309',
              }}
            >
              <CheckCircle2 size={13} />
              <span>{!isDirty && draft.id ? 'محفوظ في السحابة' : 'مسودة قيد التحرير'}</span>
            </span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
              {wordCount} كلمة · ~{readMinutes} د قراءة · {(draft.references || []).length} مراجع
            </span>

            {wordCount >= 20 && (
              <button
                type="button"
                onClick={() => jumpToAuthorSuite('radar')}
                style={{
                  border: `1px solid ${liveRadar.score >= 75 ? 'rgba(16,185,129,0.4)' : liveRadar.score >= 50 ? 'rgba(245,158,11,0.4)' : 'rgba(239,68,68,0.4)'}`,
                  background: liveRadar.score >= 75 ? 'rgba(16,185,129,0.1)' : liveRadar.score >= 50 ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)',
                  color: liveRadar.score >= 75 ? '#059669' : liveRadar.score >= 50 ? '#b45309' : '#dc2626',
                  borderRadius: '99px',
                  padding: '0.16rem 0.6rem',
                  fontSize: '0.73rem',
                  fontWeight: 850,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                }}
                title="افتح رادار الجودة وكاشف الكليشيهات"
              >
                <Activity size={12} />
                <span>رادار {liveRadar.score}/100</span>
                {liveRadar.cliches.length > 0 && (
                  <span style={{ background: '#ef4444', color: '#fff', borderRadius: '99px', padding: '0 5px', fontSize: '0.65rem' }}>
                    {liveRadar.cliches.length}
                  </span>
                )}
              </button>
            )}

            {wordCount >= 25 && (
              <button
                type="button"
                onClick={() => jumpToAuthorSuite('humanizer')}
                style={{
                  border: `1px solid ${liveStylometry.humanityScore >= 80 ? 'rgba(16,185,129,0.4)' : liveStylometry.humanityScore >= 60 ? 'rgba(245,158,11,0.4)' : 'rgba(239,68,68,0.4)'}`,
                  background: liveStylometry.humanityScore >= 80 ? 'rgba(16,185,129,0.1)' : liveStylometry.humanityScore >= 60 ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)',
                  color: liveStylometry.humanityScore >= 80 ? '#059669' : liveStylometry.humanityScore >= 60 ? '#b45309' : '#dc2626',
                  borderRadius: '99px',
                  padding: '0.16rem 0.6rem',
                  fontSize: '0.73rem',
                  fontWeight: 850,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                }}
                title="افتح مُختبر الأنسنة وكسر البصمة الآلية"
              >
                <Fingerprint size={12} />
                <span>بشري {liveStylometry.humanityScore}%</span>
              </button>
            )}

            {voiceDna?.signatureStyle && voiceDna?.enabled !== false && (
              <button
                type="button"
                onClick={() => jumpToAuthorSuite('dna')}
                style={{
                  border: '1px solid rgba(99,102,241,0.38)',
                  background: 'rgba(99,102,241,0.1)',
                  color: 'var(--violet)',
                  borderRadius: '99px',
                  padding: '0.16rem 0.58rem',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                }}
                title="بصمتك الأسلوبية الشخصية مفعّلة على جميع أدوات الكتابة"
              >
                <Dna size={12} />
                <span>بصمتي مفعّلة</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setSanctuaryOpen(true)}
              style={{
                border: '1px solid rgba(99,102,241,0.38)',
                background: 'linear-gradient(135deg, rgba(99,102,241,0.12), rgba(217,119,6,0.1))',
                color: 'var(--violet)',
                padding: '0.36rem 0.78rem',
                borderRadius: '9px',
                fontSize: '0.76rem',
                fontWeight: 850,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.32rem',
              }}
              title="وضع الخلوة العميقة: كتابة بملء الشاشة + بومودورو + قراءة صوتية + آلة الزمن"
            >
              <Maximize2 size={13} />
              <span>وضع الخلوة</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistDraft(draft, { silent: false })}
              className="btn-outline"
              style={{ padding: '0.36rem 0.78rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 800, color: '#059669', borderColor: 'rgba(16,185,129,0.4)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            >
              <Save size={13} />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ المقال'}</span>
            </button>

            {onOpenBookStudio && (
              <button
                type="button"
                onClick={handleSendToBook}
                className="btn-outline"
                style={{ padding: '0.36rem 0.78rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 800, color: 'var(--violet)', borderColor: 'rgba(99,102,241,0.35)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <BookMarked size={13} />
                <span>إدراج في كتاب</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openSingleArticlePrintWindow(draft, { profName })}
              disabled={!draft.content.trim()}
              className="btn-outline"
              style={{ padding: '0.36rem 0.72rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            >
              <Printer size={13} />
              <span>طباعة <bdi dir="ltr">PDF</bdi></span>
            </button>
          </div>
        </div>

        {inlineError && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '12px',
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.38)',
              color: '#b91c1c',
              fontSize: '0.82rem',
              fontWeight: 750,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
            }}
          >
            <span>⚠️ {inlineError}</span>
            <button
              type="button"
              onClick={() => setInlineError('')}
              style={{ border: 'none', background: 'transparent', color: '#b91c1c', cursor: 'pointer', fontWeight: 900 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* 1) Style Charter Card */}
        <section className="glass-panel" style={{ padding: '1.05rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <StepHeading
            num="1"
            icon={AlignRight}
            title="الميثاق التحريري (اللغة والأسلوب المسبق)"
            subtitle="حدّد لغة المقال ومستوى السبك الأدبي أو البحثي قبل الشروع في التوسيع والصياغة"
            color={activeRegister.color}
            action={
              <div style={{ display: 'inline-flex', gap: '3px', padding: '3px', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                {EDITORIAL_LANGUAGES.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => patchDraft((p) => ({ ...p, language: l.id }))}
                    style={{
                      border: 'none',
                      borderRadius: '7px',
                      padding: '0.28rem 0.7rem',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      background: draft.language === l.id ? 'var(--violet)' : 'transparent',
                      color: draft.language === l.id ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            }
          />

          {/* Balanced 3x2 Grid for the 6 Style Registers */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', gap: '0.55rem' }}>
            {EDITORIAL_REGISTERS.map((reg) => {
              const selected = draft.register === reg.id;
              const RegIcon = REGISTER_ICONS[reg.id] || Feather;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => patchDraft((p) => ({ ...p, register: reg.id }))}
                  style={{
                    textAlign: 'right',
                    padding: '0.7rem 0.85rem',
                    borderRadius: '12px',
                    border: selected ? `1.5px solid ${reg.color}` : '1px solid var(--border)',
                    background: selected ? `${reg.color}14` : 'var(--bg-glass)',
                    boxShadow: selected ? `0 4px 14px -6px ${reg.color}66` : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 850, fontSize: '0.82rem', color: selected ? reg.color : 'var(--text-main)' }}>
                    <RegIcon size={15} style={{ color: reg.color, flexShrink: 0 }} />
                    <span>{isAr ? reg.labelAr : reg.labelFr}</span>
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    {reg.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Length, Voice & Audience */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1.2fr', gap: '0.55rem' }}>
            <select className="input-control" value={draft.length} onChange={(e) => patchDraft((p) => ({ ...p, length: e.target.value }))} style={{ padding: '0.46rem 0.7rem', borderRadius: '10px', fontSize: '0.79rem', fontWeight: 650 }}>
              {EDITORIAL_LENGTHS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
            <select className="input-control" value={draft.voice} onChange={(e) => patchDraft((p) => ({ ...p, voice: e.target.value }))} style={{ padding: '0.46rem 0.7rem', borderRadius: '10px', fontSize: '0.79rem', fontWeight: 650 }}>
              {EDITORIAL_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
            <input
              type="text"
              className="input-control"
              value={draft.audience}
              onChange={(e) => patchDraft((p) => ({ ...p, audience: e.target.value }))}
              placeholder="الجمهور المستهدف (مثلاً: أساتذة، قرّاء النخبة...)"
              style={{ padding: '0.46rem 0.75rem', borderRadius: '10px', fontSize: '0.79rem' }}
            />
          </div>

          {/* Publishing Byline Metadata (Author, Role, Date, Publication) */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, minmax(0, 1fr))', gap: '0.5rem', paddingTop: '0.35rem', borderTop: '1px dashed var(--border)' }}>
            <input
              type="text"
              className="input-control"
              value={draft.author || ''}
              onChange={(e) => patchDraft((p) => ({ ...p, author: e.target.value }))}
              placeholder="اسم الكاتب (بقلم...)"
              style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem', fontWeight: 700 }}
            />
            <input
              type="text"
              className="input-control"
              value={draft.authorRole || ''}
              onChange={(e) => patchDraft((p) => ({ ...p, authorRole: e.target.value }))}
              placeholder="صفة الكاتب (أستاذ، باحث...)"
              style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
            />
            <input
              type="text"
              className="input-control"
              value={draft.publishedDate || ''}
              onChange={(e) => patchDraft((p) => ({ ...p, publishedDate: e.target.value }))}
              placeholder="تاريخ النشر (تلقائي أو مخصّص)"
              style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
            />
            <input
              type="text"
              className="input-control"
              value={draft.publicationLabel || ''}
              onChange={(e) => patchDraft((p) => ({ ...p, publicationLabel: e.target.value }))}
              placeholder="اسم المجلة / السلسلة (اختياري)"
              style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
            />
          </div>
        </section>

        {/* 2) Topic, Expansion & Architecture */}
        <section className="glass-panel" style={{ padding: '1.05rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <StepHeading
            num="2"
            icon={Lightbulb}
            title="الموضوع وتوسيع الأفكار وهيكلة المحاور"
            subtitle="حوّل فكرة أولية إلى إشكالية عميقة وزوايا غير تقليدية ومخطط محكم قابل للتعديل"
            color="#4f46e5"
            action={
              <button
                type="button"
                disabled={buildingArch}
                onClick={handleBuildArchitecture}
                style={{
                  border: '1px solid rgba(99,102,241,0.4)',
                  background: 'linear-gradient(135deg, rgba(99,102,241,0.14), rgba(14,165,233,0.12))',
                  color: 'var(--violet)',
                  padding: '0.42rem 0.88rem',
                  borderRadius: '10px',
                  fontSize: '0.78rem',
                  fontWeight: 850,
                  cursor: buildingArch ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                {buildingArch ? <Loader2 size={14} className="animate-spin" /> : <Lightbulb size={14} />}
                <span>{buildingArch ? 'جاري التعميق والهيكلة...' : 'توسيع الفكرة وبناء المخطط العميق'}</span>
              </button>
            }
          />

          <div dir={contentDir} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.6rem' }}>
            <input
              type="text"
              className="input-control"
              value={draft.topic}
              onChange={(e) => patchDraft((p) => ({ ...p, topic: e.target.value }))}
              placeholder={isAr ? 'موضوع المقال أو الإشكالية الأولية...' : 'Sujet ou problématique de départ...'}
              style={{ padding: '0.55rem 0.85rem', borderRadius: '10px', fontSize: '0.88rem', fontWeight: 700 }}
            />
            <input
              type="text"
              className="input-control"
              value={draft.title}
              onChange={(e) => patchDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder={isAr ? 'العنوان النهائي للمقال...' : 'Titre éditorial final...'}
              style={{ padding: '0.55rem 0.85rem', borderRadius: '10px', fontSize: '0.88rem', fontWeight: 800 }}
            />
          </div>

          {suggestedTitles.length > 0 && (
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--violet)' }}>عناوين مقترحة (انقر للاختيار):</span>
              {suggestedTitles.map((t, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => patchDraft((p) => ({ ...p, title: t }))}
                  style={{
                    border: '1px solid rgba(99,102,241,0.32)',
                    background: 'var(--surface-2)',
                    color: 'var(--text-main)',
                    borderRadius: '8px',
                    padding: '0.26rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          <textarea
            dir={contentDir}
            className="input-control"
            rows={2}
            value={draft.seedNotes}
            onChange={(e) => patchDraft((p) => ({ ...p, seedNotes: e.target.value }))}
            placeholder={isAr ? 'أفكارك الخاصة أو أمثلة وتأملات تريد إدماجها وتعميقها في المقال (اختياري)...' : 'Vos idées personnelles, exemples ou intuitions à approfondir (optionnel)...'}
            style={{ width: '100%', padding: '0.58rem 0.85rem', borderRadius: '10px', fontSize: '0.83rem', resize: 'vertical' }}
          />

          {(draft.thesis || (draft.outline || []).length > 0) && (
            <div dir={contentDir} style={{ padding: '0.85rem', borderRadius: '12px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {draft.thesis && (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: 1.65 }}>
                  <strong style={{ color: 'var(--violet)' }}>الأطروحة المركزية: </strong>
                  {draft.thesis}
                </div>
              )}
              {(draft.originalAngles || []).length > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {draft.originalAngles.map((ang, i) => (
                    <span key={i} style={{ fontSize: '0.73rem', padding: '0.22rem 0.6rem', borderRadius: '99px', background: 'rgba(14,165,233,0.1)', color: '#0284c7', fontWeight: 700 }}>
                      ✦ {ang}
                    </span>
                  ))}
                </div>
              )}
              {(draft.outline || []).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 850, color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Layers size={14} style={{ color: 'var(--violet)' }} />
                      <span>محاور المقال ({draft.outline.length}) — اكتب محوراً بمحور بربط سياقي أو انسجها متسلسلاً:</span>
                    </span>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={Boolean(weavingProgress) || Boolean(busyAxisKey)}
                        onClick={handleWeaveSequential}
                        style={{
                          border: 'none',
                          background: 'linear-gradient(135deg, #4f46e5, #0ea5e9)',
                          color: '#fff',
                          padding: '0.34rem 0.78rem',
                          borderRadius: '8px',
                          fontSize: '0.74rem',
                          fontWeight: 850,
                          cursor: weavingProgress ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.32rem',
                          boxShadow: '0 4px 12px -4px rgba(79,70,229,0.45)',
                        }}
                      >
                        {weavingProgress ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
                        <span>{weavingProgress ? 'جاري النسج المتسلسل...' : 'النسج المتسلسل المترابط للكل'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => patchDraft((p) => ({ ...p, outline: [...(p.outline || []), { id: `sec_${Date.now()}`, heading: '', goal: '', draft: '' }] }))}
                        className="btn-outline"
                        style={{ padding: '0.3rem 0.62rem', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 750 }}
                      >
                        + محور
                      </button>
                    </div>
                  </div>

                  {/* Live Sequential Weaver Progress Strip */}
                  {weavingProgress && (
                    <div style={{ padding: '0.65rem 0.85rem', borderRadius: '10px', background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.3)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 800, color: 'var(--violet)' }}>
                        <span>{weavingProgress.label}</span>
                        <span>{Math.round((weavingProgress.step / Math.max(1, weavingProgress.total)) * 100)}%</span>
                      </div>
                      <div style={{ height: '6px', borderRadius: '99px', background: 'rgba(99,102,241,0.18)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.round((weavingProgress.step / Math.max(1, weavingProgress.total)) * 100)}%`,
                            height: '100%',
                            background: 'linear-gradient(90deg, #4f46e5, #0ea5e9)',
                            transition: 'width 0.3s ease',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {draft.outline.map((item, idx) => {
                    const axisId = item.id || idx;
                    const axisWords = countArticleWords(item.draft || '');
                    const isDraftingThis = busyAxisKey === `${idx}:draft`;
                    const isExpandingThis = busyAxisKey === `${idx}:expand`;
                    const isExpanded = expandedAxisId === axisId;

                    return (
                      <div
                        key={axisId}
                        style={{
                          padding: '0.72rem 0.85rem',
                          borderRadius: '12px',
                          background: 'var(--bg-card)',
                          border: axisWords > 0 ? '1px solid rgba(16,185,129,0.4)' : '1px solid var(--border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem',
                        }}
                      >
                        {/* Top row: index badge + heading + status + reorder/delete */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.71rem', fontWeight: 900, padding: '0.16rem 0.52rem', borderRadius: '7px', background: 'var(--violet-soft)', color: 'var(--violet)', flexShrink: 0 }}>
                            المحور {idx + 1}
                          </span>
                          <input
                            type="text"
                            className="input-control"
                            value={item.heading}
                            onChange={(e) => patchDraft((p) => ({ ...p, outline: p.outline.map((o, i) => (i === idx ? { ...o, heading: e.target.value } : o)) }))}
                            placeholder={`عنوان المحور ${idx + 1}`}
                            style={{ flex: '1 1 200px', padding: '0.4rem 0.7rem', borderRadius: '8px', fontSize: '0.84rem', fontWeight: 800 }}
                          />
                          <span
                            style={{
                              fontSize: '0.69rem',
                              fontWeight: 800,
                              padding: '0.16rem 0.52rem',
                              borderRadius: '99px',
                              background: axisWords > 0 ? 'rgba(16,185,129,0.12)' : 'var(--surface-2)',
                              color: axisWords > 0 ? '#059669' : 'var(--text-muted)',
                              flexShrink: 0,
                            }}
                          >
                            {axisWords > 0 ? `مكتوب · ${axisWords} كلمة` : 'مخطط'}
                          </span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                            <button type="button" onClick={() => moveOutlineAxis(idx, -1)} disabled={idx === 0} style={{ border: '1px solid var(--border)', background: 'var(--bg-glass)', borderRadius: '6px', padding: '4px', cursor: 'pointer', opacity: idx === 0 ? 0.35 : 1 }} title="تحريك لأعلى"><ArrowUp size={12} /></button>
                            <button type="button" onClick={() => moveOutlineAxis(idx, 1)} disabled={idx === draft.outline.length - 1} style={{ border: '1px solid var(--border)', background: 'var(--bg-glass)', borderRadius: '6px', padding: '4px', cursor: 'pointer', opacity: idx === draft.outline.length - 1 ? 0.35 : 1 }} title="تحريك لأسفل"><ArrowDown size={12} /></button>
                            <button type="button" onClick={() => patchDraft((p) => ({ ...p, outline: p.outline.filter((_, i) => i !== idx) }))} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '4px' }} title="حذف المحور"><Trash2 size={13} /></button>
                          </div>
                        </div>

                        {/* Full multi-line goal textarea (no horizontal clipping!) */}
                        <textarea
                          className="input-control"
                          rows={2}
                          value={item.goal}
                          onChange={(e) => patchDraft((p) => ({ ...p, outline: p.outline.map((o, i) => (i === idx ? { ...o, goal: e.target.value } : o)) }))}
                          placeholder="الفكرة الجوهرية والحجة والمثال المقترح في هذا المحور..."
                          style={{ width: '100%', padding: '0.45rem 0.7rem', borderRadius: '8px', fontSize: '0.79rem', lineHeight: 1.55, resize: 'vertical' }}
                        />

                        {/* Axis Contextual Writing & Expansion Actions */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={Boolean(busyAxisKey) || Boolean(weavingProgress)}
                              onClick={() => handleDraftSingleAxis(idx, false)}
                              style={{
                                border: '1px solid rgba(99,102,241,0.38)',
                                background: isDraftingThis ? 'var(--violet)' : 'rgba(99,102,241,0.09)',
                                color: isDraftingThis ? '#fff' : 'var(--violet)',
                                borderRadius: '8px',
                                padding: '0.28rem 0.65rem',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                cursor: busyAxisKey ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                              }}
                            >
                              {isDraftingThis ? <Loader2 size={12} className="animate-spin" /> : <Feather size={12} />}
                              <span>{axisWords > 0 ? 'إعادة كتابة المحور سياقياً' : 'كتابة المحور سياقياً'}</span>
                            </button>

                            {axisWords > 0 && (
                              <button
                                type="button"
                                disabled={Boolean(busyAxisKey) || Boolean(weavingProgress)}
                                onClick={() => handleDraftSingleAxis(idx, true)}
                                style={{
                                  border: '1px solid rgba(16,185,129,0.38)',
                                  background: isExpandingThis ? '#10b981' : 'rgba(16,185,129,0.09)',
                                  color: isExpandingThis ? '#fff' : '#059669',
                                  borderRadius: '8px',
                                  padding: '0.28rem 0.65rem',
                                  fontSize: '0.73rem',
                                  fontWeight: 800,
                                  cursor: busyAxisKey ? 'wait' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                }}
                              >
                                {isExpandingThis ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                                <span>تعميق وتوسيع هذا المحور</span>
                              </button>
                            )}
                          </div>

                          {axisWords > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedAxisId(isExpanded ? null : axisId)}
                              style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 750, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}
                            >
                              {isExpanded ? <><ChevronUp size={13} /> إخفاء متن المحور</> : <><ChevronDown size={13} /> معاينة/تعديل متن المحور</>}
                            </button>
                          )}
                        </div>

                        {isExpanded && axisWords > 0 && (
                          <textarea
                            className="input-control"
                            rows={6}
                            value={item.draft || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              patchDraft((p) => {
                                const nextOut = p.outline.map((o, i) => (i === idx ? { ...o, draft: val } : o));
                                return {
                                  ...p,
                                  outline: nextOut,
                                  content: assembleArticleFromWovenParts({ intro: p.intro || '', outline: nextOut, conclusion: p.conclusion || '' }),
                                };
                              });
                            }}
                            style={{ width: '100%', padding: '0.65rem 0.85rem', borderRadius: '9px', fontSize: '0.84rem', lineHeight: 1.75, background: 'var(--bg-glass)', resize: 'vertical' }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3) Real Bibliographic References Finder */}
        <section className="glass-panel" style={{ padding: '1.05rem 1.15rem', borderRadius: '16px', border: '1px solid rgba(14,165,233,0.28)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <StepHeading
            num="3"
            icon={BookOpen}
            title="باحث المراجع الحقيقية الموثّقة"
            subtitle={
              <span>
                يبحث في <bdi dir="ltr">Google Books · OpenAlex · Crossref · OpenLibrary · Wikipedia</bdi> لتوثيق حقيقي بلا اختلاق
              </span>
            }
            color="#0284c7"
            action={
              <button
                type="button"
                onClick={() => setShowManualRef((s) => !s)}
                className="btn-outline"
                style={{ padding: '0.34rem 0.7rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 750 }}
              >
                + إضافة مرجع من مكتبتك
              </button>
            }
          />

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input-control"
              value={refQuery}
              onChange={(e) => setRefQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSearchReferences(); } }}
              placeholder="ابحث عن كتب وأبحاث حقيقية (بالعربية أو الفرنسية أو الإنجليزية)..."
              style={{ flex: '1 1 240px', padding: '0.5rem 0.85rem', borderRadius: '10px', fontSize: '0.83rem' }}
            />
            <button
              type="button"
              disabled={searchingRefs}
              onClick={() => handleSearchReferences()}
              className="btn"
              style={{ padding: '0.5rem 1.05rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.38rem' }}
            >
              {searchingRefs ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              <span>{searchingRefs ? 'جاري البحث...' : 'بحث عن مراجع حقيقية'}</span>
            </button>
          </div>

          {suggestedKeywords.length > 0 && (
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 750 }}>كلمات بحث مقترحة:</span>
              {suggestedKeywords.map((kw, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSearchReferences(kw)}
                  style={{ border: '1px solid var(--border)', background: 'var(--surface-2)', color: '#0284c7', borderRadius: '99px', padding: '0.18rem 0.6rem', fontSize: '0.72rem', fontWeight: 750, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <Search size={11} />
                  <span>{kw}</span>
                </button>
              ))}
            </div>
          )}

          {showManualRef && (
            <div style={{ padding: '0.8rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px dashed var(--border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.45rem' }}>
              <input type="text" className="input-control" value={manualRef.title} onChange={(e) => setManualRef((p) => ({ ...p, title: e.target.value }))} placeholder="عنوان الكتاب / البحث *" style={{ padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.authors} onChange={(e) => setManualRef((p) => ({ ...p, authors: e.target.value }))} placeholder="المؤلف(ون)" style={{ padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.year} onChange={(e) => setManualRef((p) => ({ ...p, year: e.target.value }))} placeholder="السنة (مثال: 2021)" style={{ padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.venue} onChange={(e) => setManualRef((p) => ({ ...p, venue: e.target.value }))} placeholder="دار النشر / المجلة" style={{ padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <button type="button" onClick={handleAddManualRef} className="btn" style={{ padding: '0.42rem 0.85rem', borderRadius: '8px', fontSize: '0.77rem', fontWeight: 800 }}>إضافة المرجع</button>
            </div>
          )}

          {searchResults.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 285px), 1fr))', gap: '0.55rem', maxHeight: '270px', overflowY: 'auto', padding: '2px' }}>
              {searchResults.map((ref) => {
                const adopted = (draft.references || []).some((r) => r.id === ref.id);
                return (
                  <div
                    key={ref.id}
                    style={{
                      padding: '0.7rem 0.8rem',
                      borderRadius: '11px',
                      border: adopted ? '1.5px solid #10b981' : '1px solid var(--border)',
                      background: adopted ? 'rgba(16,185,129,0.08)' : 'var(--bg-glass)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.32rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.67rem', fontWeight: 800, padding: '0.12rem 0.48rem', borderRadius: '99px', background: 'rgba(14,165,233,0.12)', color: '#0284c7' }}>
                        <bdi dir="ltr">{ref.source}</bdi>{ref.year ? ` · ${ref.year}` : ''}
                      </span>
                      {ref.citedBy > 0 && (
                        <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {ref.citedBy} استشهاد
                        </span>
                      )}
                    </div>
                    <div dir={/[\u0600-\u06FF]/.test(ref.title) ? 'rtl' : 'ltr'} style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.4 }}>
                      {ref.title}
                    </div>
                    {ref.authors?.length > 0 && (
                      <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                        {ref.authors.join(', ')}{ref.venue ? ` — ${ref.venue}` : ''}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.25rem' }}>
                      {ref.url ? (
                        <a href={ref.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.71rem', color: '#0284c7', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.22rem', textDecoration: 'none' }}>
                          <span>المصدر</span>
                          <ExternalLink size={11} />
                        </a>
                      ) : <span />}
                      <button
                        type="button"
                        onClick={() => toggleAdoptReference(ref)}
                        style={{
                          border: adopted ? '1px solid #10b981' : '1px solid var(--border)',
                          background: adopted ? '#10b981' : 'var(--bg-card)',
                          color: adopted ? '#fff' : 'var(--text-main)',
                          borderRadius: '7px',
                          padding: '0.24rem 0.6rem',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                        }}
                      >
                        {adopted ? <><Check size={12} /> معتمد</> : '+ اعتماد'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(draft.references || []).length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 850, color: '#059669' }}>
                المراجع المعتمدة في هذا المقال ({draft.references.length}):
              </div>
              {draft.references.map((r, i) => (
                <div key={r.id || i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.74rem', color: 'var(--text-main)', background: 'var(--bg-glass)', padding: '0.35rem 0.65rem', borderRadius: '8px' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {formatReferenceCitation(r, i)}
                  </span>
                  <button type="button" onClick={() => toggleAdoptReference(r)} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', flexShrink: 0 }}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4) Writing & Authorial Polishing Studio */}
        <section className="glass-panel" style={{ padding: '1.05rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <StepHeading
            num="4"
            icon={Feather}
            title="ورشة الكتابة والصقل الأسلوبي"
            subtitle="ولّد مسودة متكاملة بأسلوب كاتب متمرس، ثم صقل النص أو أي فقرة محددة"
            color="#059669"
            action={
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                {(draft.outline || []).length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(weavingProgress) || drafting}
                    onClick={handleWeaveSequential}
                    style={{
                      border: 'none',
                      background: 'linear-gradient(135deg, #4f46e5, #0ea5e9)',
                      color: '#fff',
                      padding: '0.48rem 0.95rem',
                      borderRadius: '10px',
                      fontSize: '0.79rem',
                      fontWeight: 850,
                      cursor: weavingProgress ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.36rem',
                      boxShadow: '0 4px 14px -4px rgba(79,70,229,0.45)',
                    }}
                    title="يكتب المقدمة ثم كل محور بالتتابع بذاكرة متدحرجة وجسور انتقال سلسة ثم الخاتمة"
                  >
                    {weavingProgress ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />}
                    <span>{weavingProgress ? 'جاري النسج المتسلسل...' : 'النسج المتسلسل (محوراً بمحور)'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={drafting || Boolean(weavingProgress)}
                  onClick={handleDraftFullArticle}
                  style={{
                    border: '1px solid rgba(99,102,241,0.38)',
                    background: (draft.outline || []).length > 0 ? 'var(--bg-card)' : `linear-gradient(135deg, ${activeRegister.color}, #4f46e5)`,
                    color: (draft.outline || []).length > 0 ? 'var(--violet)' : '#fff',
                    padding: '0.46rem 0.92rem',
                    borderRadius: '10px',
                    fontSize: '0.79rem',
                    fontWeight: 850,
                    cursor: drafting ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.36rem',
                  }}
                >
                  {drafting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{drafting ? 'جاري الصياغة...' : 'صياغة سريعة دفعة واحدة'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode((v) => (v === 'edit' ? 'preview' : 'edit'))}
                  className="btn-outline"
                  style={{ padding: '0.44rem 0.82rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}
                >
                  {viewMode === 'edit' ? <><Eye size={14} /> معاينة فاخرة</> : <><Edit3 size={14} /> تحرير</>}
                </button>
              </div>
            }
          />

          {/* Authorial Polishing Ribbon */}
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', padding: '0.5rem 0.65rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', alignItems: 'center' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.28rem' }}>
              <Wand2 size={13} style={{ color: 'var(--violet)' }} />
              صقل الكاتب (على الفقرة المحددة أو المقال كاملاً):
            </span>
            {[
              { id: 'cohesion', label: 'سبك الترابط والانتقالات', icon: Link2 },
              { id: 'elevate', label: 'رفع البلاغة والسبك', icon: Feather },
              { id: 'deepen', label: 'تعميق الحجاج', icon: Search },
              { id: 'condense', label: 'تكثيف وإيجاز', icon: AlignRight },
              { id: 'expand', label: 'توسيع فقرة', icon: Plus },
              { id: 'pullquotes', label: 'اقتباسات بارزة', icon: Quote },
              { id: 'titles', label: '5 عناوين بديلة', icon: Target },
            ].map((tool) => {
              const ToolIcon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  disabled={Boolean(polishingAction)}
                  onClick={() => handlePolish(tool.id)}
                  style={{
                    border: '1px solid var(--border)',
                    background: polishingAction === tool.id ? 'var(--violet)' : 'var(--bg-card)',
                    color: polishingAction === tool.id ? '#fff' : 'var(--text-main)',
                    borderRadius: '8px',
                    padding: '0.28rem 0.65rem',
                    fontSize: '0.74rem',
                    fontWeight: 750,
                    cursor: polishingAction ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  {polishingAction === tool.id ? <RefreshCw size={12} className="animate-spin" /> : <ToolIcon size={12} />}
                  <span>{tool.label}</span>
                </button>
              );
            })}
          </div>

          {viewMode === 'edit' ? (
            <textarea
              ref={bodyTextareaRef}
              dir={contentDir}
              className="input-control"
              rows={15}
              value={draft.content}
              onChange={(e) => patchDraft((p) => ({ ...p, content: e.target.value }))}
              placeholder={
                isAr
                  ? 'اكتب مقالك هنا أو اضغط «صياغة المقال الكامل» لتوليد مسودة رصينة متكاملة وفق الميثاق والمراجع المعتمدة...\nاستخدم ## للعناوين الفرعية و > للاقتباسات البارزة.'
                  : 'Rédigez votre article ici ou cliquez sur « صياغة المقال الكامل »...'
              }
              style={{
                width: '100%',
                padding: '1rem 1.15rem',
                borderRadius: '12px',
                fontSize: isAr ? '1rem' : '0.94rem',
                lineHeight: isAr ? 1.92 : 1.75,
                fontFamily: isAr ? "'Cairo', 'Amiri', serif" : "'Plus Jakarta Sans', Georgia, serif",
                resize: 'vertical',
              }}
            />
          ) : (
            <div
              dir={contentDir}
              style={{
                padding: '1.5rem 1.75rem',
                borderRadius: '14px',
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #e2e8f0',
                fontFamily: isAr ? "'Amiri', 'Cairo', serif" : "'Crimson Pro', Georgia, serif",
                fontSize: isAr ? '1.12rem' : '1.05rem',
                lineHeight: isAr ? 1.95 : 1.75,
                boxShadow: 'inset 0 1px 4px rgba(15,23,42,0.04)',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: activeRegister.color, marginBottom: '0.35rem', fontFamily: "'Cairo', sans-serif" }}>
                {isAr ? activeRegister.labelAr : activeRegister.labelFr}
              </div>
              <h1 style={{ margin: '0 0 0.85rem', fontSize: '1.65rem', fontWeight: 900, fontFamily: "'Cairo', 'Plus Jakarta Sans', sans-serif", color: '#0f172a' }}>
                {draft.title || draft.topic || 'معاينة المقال'}
              </h1>
              <div dangerouslySetInnerHTML={{ __html: renderEditorialBodyHtml(draft.content || '') }} />
              {(draft.references || []).length > 0 && (
                <div style={{ marginTop: '1.4rem', paddingTop: '0.9rem', borderTop: '1.5px solid #e2e8f0' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: '0.5rem', fontFamily: "'Cairo', sans-serif" }}>
                    {isAr ? 'المراجع المعتمدة' : 'Références'}
                  </div>
                  <ol style={{ margin: 0, paddingInlineStart: '1.35rem', fontSize: '0.84rem', color: '#475569' }}>
                    {draft.references.map((r, i) => <li key={r.id || i}>{formatReferenceCitation(r)}</li>)}
                  </ol>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 5) Authorial Excellence Suite (Radar · Council of 3 Critics · Voice DNA · Quotes Vault · PNG & Multi-Format) */}
        <div ref={authorSuiteRef}>
          <EditorialAuthorSuitePanel
            activeToolTab={suiteTab}
            onChangeToolTab={setSuiteTab}
            draft={draft}
            voiceDna={voiceDna}
            quotesVault={quotesVault}
            profName={profName}
            onSaveVoiceDna={onSaveVoiceDna}
            onSaveQuote={onSaveQuote}
            onDeleteQuote={onDeleteQuote}
            onUpdateArticleContent={handleUpdateContentWithSnapshot}
            onNotify={onNotify}
          />
        </div>
      </div>

      {/* Fullscreen Sanctuary Deep Writing Modal */}
      {sanctuaryOpen && (
        <EditorialSanctuaryModal
          draft={draft}
          onChangeContent={(val) => patchDraft((p) => ({ ...p, content: val }))}
          onCreateSnapshot={handleCreateManualSnapshot}
          onRestoreVersion={handleRestoreVersion}
          onSave={() => persistDraft(draft, { silent: false })}
          onClose={() => setSanctuaryOpen(false)}
        />
      )}
    </div>
  );
}
