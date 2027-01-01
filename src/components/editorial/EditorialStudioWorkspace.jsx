// src/components/editorial/EditorialStudioWorkspace.jsx
// Atelier de Rédaction d'Articles de Haut Niveau :
// 1) Charte stylistique préalable (Langue, 6 Registres, Longueur, Voix)
// 2) Architecte d'idées & Plan détaillé (importable depuis le Second Cerveau)
// 3) Recherche de références RÉELLES vérifiées (OpenAlex, Crossref, OpenLibrary, Wikipedia)
// 4) Rédaction sourcée & Outils de polissage d'auteur + Export PDF de revue.

import { useState, useMemo, useRef } from 'react';
import {
  Feather, Sparkles, Search, Plus, Trash2, Save, Printer, Eye, Edit3,
  BookOpen, ExternalLink, Check, Loader2, Lightbulb, Wand2, RefreshCw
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
  polishArticleText,
  suggestEditorialTitles,
} from '../../services/editorialStudioService';
import { openSingleArticlePrintWindow, renderEditorialBodyHtml } from '../../utils/generateEditorialBookPDF';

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
  thesis: '',
  originalAngles: [],
  outline: [],
  seedNotes: '',
  content: '',
  references: [],
  tags: [],
  status: 'in_progress',
});

export default function EditorialStudioWorkspace({
  articles = [],
  brainNotes = [],
  profName = '',
  isMobile = false,
  onSaveArticle,
  onDeleteArticle,
  onNotify,
}) {
  const [draft, setDraft] = useState(() => EMPTY_ARTICLE(profName));
  const [viewMode, setViewMode] = useState('edit'); // edit | preview
  const [saving, setSaving] = useState(false);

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

  // Writing & Polishing
  const [drafting, setDrafting] = useState(false);
  const [polishingAction, setPolishingAction] = useState('');
  const bodyTextareaRef = useRef(null);

  const isAr = draft.language === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const activeRegister = getRegisterMeta(draft.register);
  const wordCount = useMemo(() => countArticleWords(draft.content), [draft.content]);
  const readMinutes = Math.max(1, Math.round(wordCount / 190));

  const selectExistingArticle = (art) => {
    setDraft({
      ...EMPTY_ARTICLE(profName),
      ...art,
      outline: Array.isArray(art.outline) ? art.outline : [],
      references: Array.isArray(art.references) ? art.references : [],
      originalAngles: Array.isArray(art.originalAngles) ? art.originalAngles : [],
    });
    setRefQuery(art.topic || art.title || '');
    setSuggestedTitles([]);
    setViewMode('edit');
  };

  const handleImportBrainNote = (noteId) => {
    const note = brainNotes.find((n) => n.id === noteId);
    if (!note) return;
    const hasAr = /[\u0600-\u06FF]/.test(`${note.title || ''} ${note.content || ''}`);
    setDraft((prev) => ({
      ...prev,
      title: prev.title || note.title || '',
      topic: prev.topic || note.title || '',
      language: hasAr ? 'ar' : 'fr',
      seedNotes: prev.seedNotes ? `${prev.seedNotes}\n\n${note.content || ''}` : (note.content || ''),
      tags: Array.from(new Set([...(prev.tags || []), ...(note.tags || [])])),
    }));
    if (!refQuery) setRefQuery(note.title || '');
    onNotify?.('💡 الفكرة مستوردة من عقلك الثاني وجاهزة للتوسيع!');
  };

  const handleSave = async (silent = false) => {
    if (!draft.title.trim() && !draft.topic.trim() && !draft.content.trim()) {
      onNotify?.('أدخل عنواناً أو موضوعاً قبل الحفظ.');
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        ...draft,
        kind: 'article',
        title: draft.title.trim() || draft.topic.trim() || 'مقال بدون عنوان',
        author: draft.author || profName || '',
        status: wordCount > 250 ? 'published' : 'in_progress',
      };
      const saved = await onSaveArticle(payload);
      if (saved) {
        setDraft((prev) => ({ ...prev, ...saved }));
        if (!silent) onNotify?.('✅ تم حفظ المقال ومراجعه في قاعدة البيانات.');
      }
      return saved;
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
        onNotify?.('لم تُعثر نتائج بهذه الصيغة — جرّب كلمة مفتاحية بالفرنسية أو الإنجليزية (للمصادر الأكاديمية OpenAlex/Crossref).');
      } else {
        onNotify?.(`📚 تم العثور على ${res.references.length} مرجعاً حقيقياً موثّقاً!`);
      }
    } catch (err) {
      onNotify?.(err.message || 'تعذر البحث عن المراجع.');
    } finally {
      setSearchingRefs(false);
    }
  };

  const toggleAdoptReference = (ref) => {
    setDraft((prev) => {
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
    setDraft((prev) => ({ ...prev, references: [...(prev.references || []), item] }));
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
      setDraft((prev) => ({
        ...prev,
        title: prev.title.trim() || arch.suggestedTitles?.[0] || topic,
        thesis: arch.centralThesis || prev.thesis,
        originalAngles: Array.isArray(arch.originalAngles) ? arch.originalAngles : prev.originalAngles,
        outline: Array.isArray(arch.outline) ? arch.outline : prev.outline,
      }));
      if (!refQuery && arch.searchKeywords?.[0]) setRefQuery(arch.searchKeywords[0]);
      onNotify?.('🧠 تم بناء الإشكالية وزوايا المعالجة والمخطط العميق!');
    } catch (err) {
      onNotify?.(err.message || 'تعذر توليد المخطط.');
    } finally {
      setBuildingArch(false);
    }
  };

  const handleDraftFullArticle = async () => {
    const topic = (draft.topic || draft.title || '').trim();
    if (!topic) {
      onNotify?.('أدخل موضوع المقال أو عنوانه أولاً.');
      return;
    }
    setDrafting(true);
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
      setDraft((prev) => ({ ...prev, content: text }));
      onNotify?.('✒️ تم صياغة المقال بالأسلوب المحدّد والمراجع المعتمدة!');
    } catch (err) {
      onNotify?.(err.message || 'تعذر صياغة المقال.');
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
    try {
      if (action === 'titles') {
        const titles = await suggestEditorialTitles({
          title: draft.title || draft.topic,
          content: draft.content,
          language: draft.language,
          register: draft.register,
        });
        setSuggestedTitles(titles);
        onNotify?.('🎯 تم توليد 5 عناوين بديلة احترافية!');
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

      if (action === 'pullquotes') {
        setDraft((prev) => ({ ...prev, content: `${polished}\n\n${prev.content}` }));
        onNotify?.('💬 أضيفت الجمل المحورية البارزة أعلى المقال.');
      } else if (hasSelection) {
        setDraft((prev) => ({
          ...prev,
          content: prev.content.slice(0, selStart) + polished + prev.content.slice(selEnd),
        }));
        onNotify?.('✒️ تم صقل الفقرة المحددة بنجاح!');
      } else {
        setDraft((prev) => ({ ...prev, content: polished }));
        onNotify?.('✒️ تم صقل المقال بالكامل بنجاح!');
      }
    } catch (err) {
      onNotify?.(err.message || 'تعذر تنفيذ أداة الصقل.');
    } finally {
      setPolishingAction('');
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '270px 1fr', gap: '1rem', alignItems: 'start' }}>
      {/* ── LEFT SIDEBAR: Saved Articles Library ── */}
      <aside
        className="glass-panel"
        style={{
          padding: '0.95rem',
          borderRadius: '16px',
          border: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <div style={{ fontWeight: 850, fontSize: '0.88rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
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
            }}
            className="btn"
            style={{ padding: '0.3rem 0.65rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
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
            style={{ width: '100%', padding: '0.4rem 0.55rem', borderRadius: '9px', fontSize: '0.74rem' }}
          >
            <option value="">💡 استيراد بذرة فكرة من العقل الثاني...</option>
            {brainNotes.slice(0, 40).map((n) => (
              <option key={n.id} value={n.id}>{n.title || 'فكرة'}</option>
            ))}
          </select>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '560px', overflowY: 'auto' }}>
          {articles.length === 0 ? (
            <div style={{ padding: '1.5rem 0.5rem', textAlign: 'center', fontSize: '0.77rem', color: 'var(--text-muted)' }}>
              ابدأ بصياغة أول مقال رصين لك، ثم اجمع مقالاتك لاحقاً في كتاب مفهرس ومغلّف.
            </div>
          ) : (
            articles.map((art) => {
              const active = draft.id && draft.id === art.id;
              const reg = getRegisterMeta(art.register);
              const wCount = countArticleWords(art.content);
              return (
                <div
                  key={art.id}
                  onClick={() => selectExistingArticle(art)}
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: '11px',
                    border: active ? `1.5px solid ${reg.color}` : '1px solid var(--border)',
                    background: active ? 'var(--violet-soft)' : 'var(--bg-glass)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.28rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                    <span style={{ fontSize: '0.66rem', fontWeight: 800, color: reg.color }}>
                      {reg.icon} {art.language === 'ar' ? reg.labelAr : reg.labelFr}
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
                    style={{ fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.35 }}
                  >
                    {art.title || art.topic || 'مقال بدون عنوان'}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{wCount} كلمة</span>
                    <span>{(art.references || []).length} مراجع</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* ── MAIN CANVAS: Style Charter + Architecture + Real References + Writing Studio ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', minWidth: 0 }}>
        {/* 1) Style Charter Card */}
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.9rem', color: 'var(--text-main)' }}>
              1. الميثاق التحريري (اللغة والأسلوب المسبق)
            </div>
            <div style={{ display: 'inline-flex', gap: '4px', padding: '3px', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
              {EDITORIAL_LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, language: l.id }))}
                  style={{
                    border: 'none',
                    borderRadius: '7px',
                    padding: '0.26rem 0.65rem',
                    fontSize: '0.74rem',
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
          </div>

          {/* 6 Style Registers */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.45rem' }}>
            {EDITORIAL_REGISTERS.map((reg) => {
              const selected = draft.register === reg.id;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, register: reg.id }))}
                  style={{
                    textAlign: 'right',
                    padding: '0.55rem 0.7rem',
                    borderRadius: '11px',
                    border: selected ? `1.5px solid ${reg.color}` : '1px solid var(--border)',
                    background: selected ? `${reg.color}16` : 'var(--bg-glass)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.18rem',
                  }}
                >
                  <div style={{ fontWeight: 850, fontSize: '0.78rem', color: selected ? reg.color : 'var(--text-main)' }}>
                    {reg.icon} {isAr ? reg.labelAr : reg.labelFr}
                  </div>
                  <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                    {reg.desc}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Length, Voice & Audience */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.55rem' }}>
            <select className="input-control" value={draft.length} onChange={(e) => setDraft((p) => ({ ...p, length: e.target.value }))} style={{ padding: '0.42rem 0.65rem', borderRadius: '9px', fontSize: '0.77rem' }}>
              {EDITORIAL_LENGTHS.map((l) => <option key={l.id} value={l.id}>📏 {l.label}</option>)}
            </select>
            <select className="input-control" value={draft.voice} onChange={(e) => setDraft((p) => ({ ...p, voice: e.target.value }))} style={{ padding: '0.42rem 0.65rem', borderRadius: '9px', fontSize: '0.77rem' }}>
              {EDITORIAL_VOICES.map((v) => <option key={v.id} value={v.id}>🎙️ {v.label}</option>)}
            </select>
            <input
              type="text"
              className="input-control"
              value={draft.audience}
              onChange={(e) => setDraft((p) => ({ ...p, audience: e.target.value }))}
              placeholder="الجمهور المستهدف (مثلاً: أساتذة، قرّاء النخبة...)"
              style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
            />
          </div>
        </section>

        {/* 2) Topic, Expansion & Architecture */}
        <section className="glass-panel" dir={dir} style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.9rem', color: 'var(--text-main)' }}>
              2. الموضوع وتوسيع الأفكار وهيكلة المحاور
            </div>
            <button
              type="button"
              disabled={buildingArch}
              onClick={handleBuildArchitecture}
              style={{
                border: '1px solid rgba(99,102,241,0.4)',
                background: 'linear-gradient(135deg, rgba(99,102,241,0.14), rgba(14,165,233,0.12))',
                color: 'var(--violet)',
                padding: '0.42rem 0.85rem',
                borderRadius: '10px',
                fontSize: '0.77rem',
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
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.6rem' }}>
            <input
              type="text"
              className="input-control"
              value={draft.topic}
              onChange={(e) => setDraft((p) => ({ ...p, topic: e.target.value }))}
              placeholder={isAr ? 'موضوع المقال أو الإشكالية الأولية...' : 'Sujet ou problématique de départ...'}
              style={{ padding: '0.52rem 0.8rem', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 700 }}
            />
            <input
              type="text"
              className="input-control"
              value={draft.title}
              onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder={isAr ? 'العنوان النهائي للمقال...' : 'Titre éditorial final...'}
              style={{ padding: '0.52rem 0.8rem', borderRadius: '10px', fontSize: '0.86rem', fontWeight: 800 }}
            />
          </div>

          {suggestedTitles.length > 0 && (
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--violet)' }}>عناوين مقترحة:</span>
              {suggestedTitles.map((t, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, title: t }))}
                  style={{
                    border: '1px solid rgba(99,102,241,0.3)',
                    background: 'var(--surface-2)',
                    color: 'var(--text-main)',
                    borderRadius: '8px',
                    padding: '0.24rem 0.6rem',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          <textarea
            className="input-control"
            rows={2}
            value={draft.seedNotes}
            onChange={(e) => setDraft((p) => ({ ...p, seedNotes: e.target.value }))}
            placeholder={isAr ? 'أفكارك الخاصة أو زواياك أو أمثلة تريد من الكاتب تعميقها وإدماجها (اختياري)...' : 'Vos idées personnelles, exemples ou intuitions à approfondir (optionnel)...'}
            style={{ width: '100%', padding: '0.55rem 0.8rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }}
          />

          {/* Generated Thesis, Original Angles & Editable Outline */}
          {(draft.thesis || (draft.outline || []).length > 0) && (
            <div style={{ padding: '0.8rem', borderRadius: '12px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {draft.thesis && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.6 }}>
                  <strong style={{ color: 'var(--violet)' }}>الأطروحة المركزية: </strong>
                  {draft.thesis}
                </div>
              )}
              {(draft.originalAngles || []).length > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {draft.originalAngles.map((ang, i) => (
                    <span key={i} style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem', borderRadius: '99px', background: 'rgba(14,165,233,0.1)', color: '#0284c7', fontWeight: 700 }}>
                      ✦ {ang}
                    </span>
                  ))}
                </div>
              )}
              {(draft.outline || []).length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 850, color: 'var(--text-muted)' }}>
                      محاور المقال ({draft.outline.length}) — قابلة للتعديل قبل الكتابة:
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, outline: [...(p.outline || []), { id: `sec_${Date.now()}`, heading: '', goal: '' }] }))}
                      className="btn-outline"
                      style={{ padding: '0.18rem 0.5rem', borderRadius: '7px', fontSize: '0.7rem', fontWeight: 750 }}
                    >
                      + محور
                    </button>
                  </div>
                  {draft.outline.map((item, idx) => (
                    <div key={item.id || idx} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1.4fr auto', gap: '0.4rem', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="input-control"
                        value={item.heading}
                        onChange={(e) => setDraft((p) => ({ ...p, outline: p.outline.map((o, i) => (i === idx ? { ...o, heading: e.target.value } : o)) }))}
                        placeholder={`عنوان المحور ${idx + 1}`}
                        style={{ padding: '0.36rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem', fontWeight: 750 }}
                      />
                      <input
                        type="text"
                        className="input-control"
                        value={item.goal}
                        onChange={(e) => setDraft((p) => ({ ...p, outline: p.outline.map((o, i) => (i === idx ? { ...o, goal: e.target.value } : o)) }))}
                        placeholder="الفكرة والحجة..."
                        style={{ padding: '0.36rem 0.6rem', borderRadius: '8px', fontSize: '0.76rem' }}
                      />
                      <button
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, outline: p.outline.filter((_, i) => i !== idx) }))}
                        style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3) Real Bibliographic References Finder */}
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid rgba(14,165,233,0.28)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <div style={{ fontWeight: 850, fontSize: '0.9rem', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <BookOpen size={15} style={{ color: '#0284c7' }} />
                <span>3. باحث المراجع الحقيقية الموثّقة (OpenAlex · Crossref · OpenLibrary · Wikipedia)</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                اختر مراجع حقيقية لتُدمج تلقائياً في المقال بترقيم [1]، [2] دون أي اختلاق مرجعي.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowManualRef((s) => !s)}
              className="btn-outline"
              style={{ padding: '0.32rem 0.65rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 750 }}
            >
              + إضافة مرجع من مكتبتك
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input-control"
              value={refQuery}
              onChange={(e) => setRefQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleSearchReferences(); } }}
              placeholder="ابحث عن أبحاث وكتب حقيقية (بالعربية أو الفرنسية أو الإنجليزية)..."
              style={{ flex: '1 1 240px', padding: '0.48rem 0.8rem', borderRadius: '10px', fontSize: '0.82rem' }}
            />
            <button
              type="button"
              disabled={searchingRefs}
              onClick={() => handleSearchReferences()}
              className="btn"
              style={{ padding: '0.48rem 1rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              {searchingRefs ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              <span>{searchingRefs ? 'جاري البحث...' : 'بحث عن مراجع حقيقية'}</span>
            </button>
          </div>

          {suggestedKeywords.length > 0 && (
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 750 }}>كلمات بحث مقترحة:</span>
              {suggestedKeywords.map((kw, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSearchReferences(kw)}
                  style={{ border: '1px solid var(--border)', background: 'var(--surface-2)', color: '#0284c7', borderRadius: '99px', padding: '0.16rem 0.55rem', fontSize: '0.71rem', fontWeight: 750, cursor: 'pointer' }}
                >
                  🔍 {kw}
                </button>
              ))}
            </div>
          )}

          {showManualRef && (
            <div style={{ padding: '0.75rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px dashed var(--border)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.45rem' }}>
              <input type="text" className="input-control" value={manualRef.title} onChange={(e) => setManualRef((p) => ({ ...p, title: e.target.value }))} placeholder="عنوان الكتاب / البحث *" style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.authors} onChange={(e) => setManualRef((p) => ({ ...p, authors: e.target.value }))} placeholder="المؤلف(ون)" style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.year} onChange={(e) => setManualRef((p) => ({ ...p, year: e.target.value }))} placeholder="السنة (مثال: 2021)" style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <input type="text" className="input-control" value={manualRef.venue} onChange={(e) => setManualRef((p) => ({ ...p, venue: e.target.value }))} placeholder="دار النشر / المجلة" style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }} />
              <button type="button" onClick={handleAddManualRef} className="btn" style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800 }}>إضافة المرجع</button>
            </div>
          )}

          {/* Live Search Results */}
          {searchResults.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))', gap: '0.55rem', maxHeight: '260px', overflowY: 'auto', padding: '2px' }}>
              {searchResults.map((ref) => {
                const adopted = (draft.references || []).some((r) => r.id === ref.id);
                return (
                  <div
                    key={ref.id}
                    style={{
                      padding: '0.65rem 0.75rem',
                      borderRadius: '11px',
                      border: adopted ? '1.5px solid #10b981' : '1px solid var(--border)',
                      background: adopted ? 'rgba(16,185,129,0.08)' : 'var(--bg-glass)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.3rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.66rem', fontWeight: 800, padding: '0.1rem 0.45rem', borderRadius: '99px', background: 'rgba(14,165,233,0.12)', color: '#0284c7' }}>
                        {ref.source} {ref.year ? `· ${ref.year}` : ''}
                      </span>
                      {ref.citedBy > 0 && (
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {ref.citedBy} استشهاد
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.35 }}>
                      {ref.title}
                    </div>
                    {ref.authors?.length > 0 && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        {ref.authors.join(', ')}{ref.venue ? ` — ${ref.venue}` : ''}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.25rem' }}>
                      {ref.url ? (
                        <a href={ref.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.2rem', textDecoration: 'none' }}>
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
                          padding: '0.22rem 0.55rem',
                          fontSize: '0.71rem',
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

          {/* Adopted References List */}
          {(draft.references || []).length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 850, color: '#059669' }}>
                ✓ المراجع المعتمدة في هذا المقال ({draft.references.length}):
              </div>
              {draft.references.map((r, i) => (
                <div key={r.id || i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.73rem', color: 'var(--text-main)', background: 'var(--bg-glass)', padding: '0.32rem 0.6rem', borderRadius: '8px' }}>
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
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 850, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                4. ورشة الكتابة والصقل الأسلوبي
              </span>
              <span style={{ fontSize: '0.72rem', fontWeight: 750, padding: '0.16rem 0.55rem', borderRadius: '99px', background: 'var(--surface-2)', color: 'var(--text-muted)' }}>
                {wordCount} كلمة · ~{readMinutes} د قراءة
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={drafting}
                onClick={handleDraftFullArticle}
                style={{
                  border: 'none',
                  background: `linear-gradient(135deg, ${activeRegister.color}, #4f46e5)`,
                  color: '#fff',
                  padding: '0.46rem 0.95rem',
                  borderRadius: '10px',
                  fontSize: '0.79rem',
                  fontWeight: 850,
                  cursor: drafting ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.38rem',
                  boxShadow: '0 4px 14px -4px rgba(79,70,229,0.45)',
                }}
              >
                {drafting ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                <span>{drafting ? 'جاري الصياغة المتقنة...' : 'صياغة المقال الكامل'}</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode((v) => (v === 'edit' ? 'preview' : 'edit'))}
                className="btn-outline"
                style={{ padding: '0.44rem 0.78rem', borderRadius: '10px', fontSize: '0.77rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                {viewMode === 'edit' ? <><Eye size={14} /> معاينة فاخرة</> : <><Edit3 size={14} /> تحرير</>}
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="btn-outline"
                style={{ padding: '0.44rem 0.85rem', borderRadius: '10px', fontSize: '0.77rem', fontWeight: 800, color: '#059669', borderColor: 'rgba(16,185,129,0.4)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Save size={14} />
                <span>{saving ? 'حفظ...' : 'حفظ'}</span>
              </button>

              <button
                type="button"
                onClick={() => openSingleArticlePrintWindow(draft, { profName })}
                disabled={!draft.content.trim()}
                className="btn-outline"
                style={{ padding: '0.44rem 0.78rem', borderRadius: '10px', fontSize: '0.77rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Printer size={14} />
                <span>PDF</span>
              </button>
            </div>
          </div>

          {/* Authorial Polishing Ribbon */}
          <div style={{ display: 'flex', gap: '0.38rem', flexWrap: 'wrap', padding: '0.45rem 0.6rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', alignItems: 'center' }}>
            <span style={{ fontSize: '0.71rem', fontWeight: 800, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <Wand2 size={13} style={{ color: 'var(--violet)' }} />
              صقل الكاتب (حدد فقرة أو طبّق على الكل):
            </span>
            {[
              { id: 'elevate', label: '✒️ رفع البلاغة والسبك' },
              { id: 'deepen', label: '🔍 تعميق الحجاج' },
              { id: 'condense', label: '✂️ تكثيف وإيجاز' },
              { id: 'expand', label: '➕ توسيع فقرة' },
              { id: 'pullquotes', label: '💬 اقتباسات بارزة' },
              { id: 'titles', label: '🎯 5 عناوين بديلة' },
            ].map((tool) => (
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
                  padding: '0.26rem 0.62rem',
                  fontSize: '0.73rem',
                  fontWeight: 750,
                  cursor: polishingAction ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.28rem',
                }}
              >
                {polishingAction === tool.id && <RefreshCw size={12} className="animate-spin" />}
                <span>{tool.label}</span>
              </button>
            ))}
          </div>

          {viewMode === 'edit' ? (
            <textarea
              ref={bodyTextareaRef}
              dir={dir}
              className="input-control"
              rows={15}
              value={draft.content}
              onChange={(e) => setDraft((p) => ({ ...p, content: e.target.value }))}
              placeholder={
                isAr
                  ? 'اكتب مقالك هنا أو اضغط «صياغة المقال الكامل» لتوليد مسودة رصينة متكاملة وفق الميثاق والمراجع المعتمدة...\nاستخدم ## للعناوين الفرعية و > للاقتباسات البارزة.'
                  : 'Rédigez votre article ici ou cliquez sur « صياغة المقال الكامل »...'
              }
              style={{
                width: '100%',
                padding: '0.95rem 1.1rem',
                borderRadius: '12px',
                fontSize: isAr ? '1rem' : '0.94rem',
                lineHeight: isAr ? 1.9 : 1.75,
                fontFamily: isAr ? "'Cairo', 'Amiri', serif" : "'Plus Jakarta Sans', Georgia, serif",
                resize: 'vertical',
              }}
            />
          ) : (
            <div
              dir={dir}
              style={{
                padding: '1.4rem 1.65rem',
                borderRadius: '14px',
                background: '#ffffff',
                color: '#0f172a',
                border: '1px solid #e2e8f0',
                fontFamily: isAr ? "'Amiri', 'Cairo', serif" : "'Crimson Pro', Georgia, serif",
                fontSize: isAr ? '1.1rem' : '1.05rem',
                lineHeight: isAr ? 1.95 : 1.75,
                boxShadow: 'inset 0 1px 4px rgba(15,23,42,0.04)',
              }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: activeRegister.color, marginBottom: '0.35rem', fontFamily: "'Cairo', sans-serif" }}>
                {activeRegister.icon} {isAr ? activeRegister.labelAr : activeRegister.labelFr}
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
      </div>
    </div>
  );
}
