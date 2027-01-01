// src/components/editorial/EditorialBookStudio.jsx
// Studio d'Assemblage & Édition de Livres Complets :
// - Créer / gérer plusieurs projets de livres
// - Organiser les articles en الأبواب (Parties) et الفصول (Chapitres) avec réordonnancement ▲/▼
// - Rédiger Dédicace, Préface (avec assistance IA), Conclusion & 4ème de couverture
// - Designer la Couverture (5 thèmes maison d'édition + image personnalisée + aperçu en direct)
// - Compiler & Imprimer le Livre PDF complet (Couverture + Sommaire + Abwab + Bibliographie consolidée + Dos).

import { useState, useMemo, useRef } from 'react';
import {
  BookMarked, Plus, Trash2, Save, Printer, Sparkles, ArrowUp, ArrowDown,
  Image as ImageIcon, Loader2, CheckCircle2, Layers, BookOpen, X
} from 'lucide-react';
import {
  BOOK_COVER_THEMES,
  EDITORIAL_LANGUAGES,
  getCoverTheme,
  countArticleWords,
  generateBookPreface,
  suggestEditorialTitles,
} from '../../services/editorialStudioService';
import { openEditorialBookPrintWindow } from '../../utils/generateEditorialBookPDF';

const EMPTY_BOOK = (profName = '') => ({
  id: null,
  kind: 'book',
  title: '',
  subtitle: '',
  author: profName || '',
  publisher: "دار التأليف · L'CONQ",
  year: String(new Date().getFullYear()),
  language: 'ar',
  coverTheme: 'royal_classic',
  coverImage: '',
  dedication: '',
  preface: '',
  conclusion: '',
  backBlurb: '',
  parts: [
    { id: 'part_1', title: 'الباب الأول : التأسيس والمفاهيم', intro: '', articleIds: [] },
  ],
  status: 'in_progress',
});

export default function EditorialBookStudio({
  books = [],
  articles = [],
  profName = '',
  isMobile = false,
  onSaveBook,
  onDeleteBook,
  onNotify,
}) {
  const [book, setBook] = useState(() => EMPTY_BOOK(profName));
  const [saving, setSaving] = useState(false);
  const [busyAi, setBusyAi] = useState('');
  const [suggestedTitles, setSuggestedTitles] = useState([]);
  const coverInputRef = useRef(null);

  const articlesMap = useMemo(() => {
    const map = {};
    articles.forEach((a) => {
      if (a?.id) map[a.id] = a;
    });
    return map;
  }, [articles]);

  const assignedArticleIds = useMemo(() => {
    const set = new Set();
    (book.parts || []).forEach((p) => (p.articleIds || []).forEach((id) => set.add(id)));
    return set;
  }, [book.parts]);

  const stats = useMemo(() => {
    let chapters = 0;
    let words = 0;
    const refKeys = new Set();
    (book.parts || []).forEach((p) => {
      (p.articleIds || []).forEach((aid) => {
        const a = articlesMap[aid];
        if (!a) return;
        chapters += 1;
        words += countArticleWords(a.content);
        (a.references || []).forEach((r) => {
          const k = String(r.doi || r.url || r.title || '').toLowerCase().trim();
          if (k) refKeys.add(k);
        });
      });
    });
    return {
      parts: (book.parts || []).length,
      chapters,
      words,
      estPages: Math.max(4, Math.ceil(words / 290) + 4 + (book.parts || []).length),
      references: refKeys.size,
    };
  }, [book.parts, articlesMap]);

  const isAr = book.language === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const theme = getCoverTheme(book.coverTheme);

  const selectBook = (b) => {
    setBook({
      ...EMPTY_BOOK(profName),
      ...b,
      parts: Array.isArray(b.parts) && b.parts.length > 0 ? b.parts : EMPTY_BOOK(profName).parts,
    });
    setSuggestedTitles([]);
  };

  const handleSave = async () => {
    if (!book.title.trim()) {
      onNotify?.('أدخل عنوان الكتاب أولاً قبل الحفظ.');
      return;
    }
    setSaving(true);
    try {
      const saved = await onSaveBook({
        ...book,
        kind: 'book',
        title: book.title.trim(),
        author: book.author || profName || '',
        status: stats.chapters > 0 ? 'published' : 'in_progress',
      });
      if (saved) {
        setBook((prev) => ({ ...prev, ...saved }));
        onNotify?.('📕 تم حفظ مشروع الكتاب وهيكلته في قاعدة البيانات!');
      }
    } finally {
      setSaving(false);
    }
  };

  const addPart = () => {
    const nextIdx = (book.parts || []).length + 1;
    setBook((p) => ({
      ...p,
      parts: [
        ...(p.parts || []),
        {
          id: `part_${Date.now().toString(36)}`,
          title: isAr ? `الباب ${nextIdx}` : `Partie ${nextIdx}`,
          intro: '',
          articleIds: [],
        },
      ],
    }));
  };

  const updatePart = (partId, patch) => {
    setBook((p) => ({
      ...p,
      parts: (p.parts || []).map((pt) => (pt.id === partId ? { ...pt, ...patch } : pt)),
    }));
  };

  const removePart = (partId) => {
    setBook((p) => ({
      ...p,
      parts: (p.parts || []).filter((pt) => pt.id !== partId),
    }));
  };

  const movePart = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= (book.parts || []).length) return;
    const next = [...book.parts];
    [next[idx], next[target]] = [next[target], next[idx]];
    setBook((p) => ({ ...p, parts: next }));
  };

  const addArticleToPart = (partId, articleId) => {
    if (!articleId) return;
    setBook((p) => ({
      ...p,
      parts: (p.parts || []).map((pt) => {
        if (pt.id !== partId) return pt;
        const ids = pt.articleIds || [];
        if (ids.includes(articleId)) return pt;
        return { ...pt, articleIds: [...ids, articleId] };
      }),
    }));
  };

  const removeArticleFromPart = (partId, articleId) => {
    setBook((p) => ({
      ...p,
      parts: (p.parts || []).map((pt) =>
        pt.id === partId ? { ...pt, articleIds: (pt.articleIds || []).filter((id) => id !== articleId) } : pt
      ),
    }));
  };

  const moveChapterInPart = (partId, cIdx, delta) => {
    setBook((p) => ({
      ...p,
      parts: (p.parts || []).map((pt) => {
        if (pt.id !== partId) return pt;
        const ids = [...(pt.articleIds || [])];
        const target = cIdx + delta;
        if (target < 0 || target >= ids.length) return pt;
        [ids[cIdx], ids[target]] = [ids[target], ids[cIdx]];
        return { ...pt, articleIds: ids };
      }),
    }));
  };

  const handleCoverImageUpload = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBook((p) => ({ ...p, coverImage: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const handleAiBookTitles = async () => {
    const sample = (book.parts || [])
      .flatMap((p) => [p.title, ...(p.articleIds || []).map((id) => articlesMap[id]?.title || '')])
      .filter(Boolean)
      .join('\n');
    if (!sample.trim() && !book.title.trim()) {
      onNotify?.('أضف بعض الأبواب أو المقالات أولاً ليقترح الذكاء الاصطناعي عناوين للكتاب.');
      return;
    }
    setBusyAi('titles');
    try {
      const titles = await suggestEditorialTitles({
        title: book.title,
        content: sample,
        language: book.language,
        register: 'eloquent',
        isBook: true,
      });
      setSuggestedTitles(titles);
      onNotify?.('✨ تم اقتراح 5 عناوين راقية للكتاب!');
    } catch (err) {
      onNotify?.(err.message || 'تعذر توليد العناوين.');
    } finally {
      setBusyAi('');
    }
  };

  const handleAiPreface = async () => {
    if (stats.chapters === 0) {
      onNotify?.('أدرج فصلاً واحداً على الأقل داخل الأبواب ليصوغ الذكاء الاصطناعي مقدمة رابطة.');
      return;
    }
    setBusyAi('preface');
    try {
      const resolvedParts = (book.parts || []).map((p) => ({
        title: p.title,
        chapters: (p.articleIds || []).map((id) => articlesMap[id]).filter(Boolean),
      }));
      const preface = await generateBookPreface({
        bookTitle: book.title || 'الكتاب',
        subtitle: book.subtitle,
        author: book.author || profName,
        language: book.language,
        register: 'eloquent',
        parts: resolvedParts,
      });
      setBook((p) => ({ ...p, preface }));
      onNotify?.('✒️ تم صياغة مقدمة الكتاب (التصدير) بنجاح!');
    } catch (err) {
      onNotify?.(err.message || 'تعذر صياغة المقدمة.');
    } finally {
      setBusyAi('');
    }
  };

  const handleCompileBookPdf = () => {
    if (stats.chapters === 0) {
      onNotify?.('أضف مقالاً واحداً على الأقل داخل أحد أبواب الكتاب قبل التصدير.');
      return;
    }
    openEditorialBookPrintWindow(book, articlesMap, { profName });
  };

  return (
    <div
      dir="rtl"
      style={{
        display: 'grid',
        gridTemplateColumns: isMobile ? '1fr' : '245px minmax(0, 1fr) 305px',
        gap: '1rem',
        alignItems: 'start',
        fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      {/* ── COL 1: Saved Books Projects ── */}
      <aside className="glass-panel" style={{ padding: '0.95rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontWeight: 850, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <BookMarked size={15} style={{ color: 'var(--violet)' }} />
            <span>مشاريع الكتب ({books.length})</span>
          </div>
          <button
            type="button"
            onClick={() => { setBook(EMPTY_BOOK(profName)); setSuggestedTitles([]); }}
            className="btn"
            style={{ padding: '0.28rem 0.6rem', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
          >
            <Plus size={13} /> جديد
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          {books.length === 0 ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1.25rem 0.4rem' }}>
              أنشئ أول كتاب لك وجمّع فيه مقالاتك داخل أبواب وفصول منظّمة.
            </div>
          ) : (
            books.map((b) => {
              const active = book.id && book.id === b.id;
              const chCount = (b.parts || []).reduce((s, pt) => s + (pt.articleIds || []).length, 0);
              return (
                <div
                  key={b.id}
                  onClick={() => selectBook(b)}
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: '11px',
                    border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                    background: active ? 'var(--violet-soft)' : 'var(--bg-glass)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-main)' }}>
                      {b.title || 'كتاب بدون عنوان'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm('حذف مشروع هذا الكتاب؟')) {
                          onDeleteBook(b.id);
                          if (book.id === b.id) setBook(EMPTY_BOOK(profName));
                        }
                      }}
                      style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>
                    {(b.parts || []).length} أبواب · {chCount} فصول
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* ── COL 2: Book Structure (Title, Abwab/Parts, Chapters, Preface/Conclusion) ── */}
      <div dir={dir} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem', minWidth: 0 }}>
        {/* Book Identity & Title */}
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.92rem' }}>1. هوية الكتاب والعنونة</div>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              <select className="input-control" value={book.language} onChange={(e) => setBook((p) => ({ ...p, language: e.target.value }))} style={{ padding: '0.3rem 0.55rem', borderRadius: '8px', fontSize: '0.75rem' }}>
                {EDITORIAL_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
              <button
                type="button"
                disabled={Boolean(busyAi)}
                onClick={handleAiBookTitles}
                className="btn-outline"
                style={{ padding: '0.32rem 0.7rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 800, color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                {busyAi === 'titles' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                <span>اقتراح عناوين للكتاب</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr', gap: '0.55rem' }}>
            <input type="text" className="input-control" value={book.title} onChange={(e) => setBook((p) => ({ ...p, title: e.target.value }))} placeholder={isAr ? 'عنوان الكتاب الرئيسي...' : 'Titre principal du livre...'} style={{ padding: '0.52rem 0.75rem', borderRadius: '10px', fontWeight: 850, fontSize: '0.9rem' }} />
            <input type="text" className="input-control" value={book.subtitle} onChange={(e) => setBook((p) => ({ ...p, subtitle: e.target.value }))} placeholder={isAr ? 'العنوان الفرعي (اختياري)...' : 'Sous-titre (optionnel)...'} style={{ padding: '0.52rem 0.75rem', borderRadius: '10px', fontSize: '0.84rem' }} />
          </div>

          {suggestedTitles.length > 0 && (
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              {suggestedTitles.map((t, i) => (
                <button key={i} type="button" onClick={() => setBook((p) => ({ ...p, title: t }))} style={{ border: '1px solid rgba(99,102,241,0.35)', background: 'var(--surface-2)', color: 'var(--text-main)', borderRadius: '8px', padding: '0.24rem 0.6rem', fontSize: '0.73rem', fontWeight: 750, cursor: 'pointer' }}>
                  {t}
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '0.5rem' }}>
            <input type="text" className="input-control" value={book.author} onChange={(e) => setBook((p) => ({ ...p, author: e.target.value }))} placeholder="اسم المؤلف" style={{ padding: '0.44rem 0.7rem', borderRadius: '9px', fontSize: '0.8rem' }} />
            <input type="text" className="input-control" value={book.publisher} onChange={(e) => setBook((p) => ({ ...p, publisher: e.target.value }))} placeholder="دار النشر / السلسلة" style={{ padding: '0.44rem 0.7rem', borderRadius: '9px', fontSize: '0.8rem' }} />
            <input type="text" className="input-control" value={book.year} onChange={(e) => setBook((p) => ({ ...p, year: e.target.value }))} placeholder="السنة" style={{ padding: '0.44rem 0.7rem', borderRadius: '9px', fontSize: '0.8rem' }} />
          </div>
        </section>

        {/* Parts (Abwab) & Chapters Assembly */}
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Layers size={15} style={{ color: 'var(--violet)' }} />
              <span>2. تبويب الكتاب (الأبواب والفصول)</span>
            </div>
            <button type="button" onClick={addPart} className="btn-outline" style={{ padding: '0.32rem 0.72rem', borderRadius: '9px', fontSize: '0.75rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <Plus size={14} /> إضافة باب جديد
            </button>
          </div>

          {articles.length === 0 && (
            <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', fontSize: '0.78rem', color: '#b45309' }}>
              ℹ️ احفظ مقالاً واحداً على الأقل في قسم <strong>«استوديو المقالات»</strong> ليظهر هنا وتدرجه داخل أبواب كتابك.
            </div>
          )}

          {(book.parts || []).map((part, pIdx) => (
            <div key={part.id} style={{ padding: '0.85rem', borderRadius: '13px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 900, padding: '0.2rem 0.55rem', borderRadius: '8px', background: 'var(--violet-soft)', color: 'var(--violet)', flexShrink: 0 }}>
                  {isAr ? `الباب ${pIdx + 1}` : `Partie ${pIdx + 1}`}
                </span>
                <input
                  type="text"
                  className="input-control"
                  value={part.title}
                  onChange={(e) => updatePart(part.id, { title: e.target.value })}
                  placeholder="عنوان الباب..."
                  style={{ flex: 1, padding: '0.4rem 0.65rem', borderRadius: '8px', fontSize: '0.83rem', fontWeight: 800 }}
                />
                <button type="button" onClick={() => movePart(pIdx, -1)} disabled={pIdx === 0} style={{ border: '1px solid var(--border)', background: 'var(--bg-card)', borderRadius: '7px', padding: '4px', cursor: 'pointer', opacity: pIdx === 0 ? 0.35 : 1 }}><ArrowUp size={13} /></button>
                <button type="button" onClick={() => movePart(pIdx, 1)} disabled={pIdx === book.parts.length - 1} style={{ border: '1px solid var(--border)', background: 'var(--bg-card)', borderRadius: '7px', padding: '4px', cursor: 'pointer', opacity: pIdx === book.parts.length - 1 ? 0.35 : 1 }}><ArrowDown size={13} /></button>
                {book.parts.length > 1 && (
                  <button type="button" onClick={() => removePart(part.id)} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '4px' }}><Trash2 size={14} /></button>
                )}
              </div>

              <input
                type="text"
                className="input-control"
                value={part.intro || ''}
                onChange={(e) => updatePart(part.id, { intro: e.target.value })}
                placeholder="مدخل وجيز للباب يظهر في صفحة الفاصل (اختياري)..."
                style={{ width: '100%', padding: '0.36rem 0.65rem', borderRadius: '8px', fontSize: '0.76rem' }}
              />

              {/* Chapters inside this Part */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingInlineStart: '0.4rem' }}>
                {(part.articleIds || []).map((aid, cIdx) => {
                  const art = articlesMap[aid];
                  if (!art) return null;
                  return (
                    <div key={aid} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', padding: '0.42rem 0.65rem', borderRadius: '9px', background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                        <BookOpen size={13} style={{ color: '#0284c7', flexShrink: 0 }} />
                        <span style={{ fontSize: '0.8rem', fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {art.title}
                        </span>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                          ({countArticleWords(art.content)} كلمة)
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                        <button type="button" onClick={() => moveChapterInPart(part.id, cIdx, -1)} disabled={cIdx === 0} style={{ border: '1px solid var(--border)', background: 'transparent', borderRadius: '6px', padding: '2px', cursor: 'pointer', opacity: cIdx === 0 ? 0.3 : 1 }}><ArrowUp size={12} /></button>
                        <button type="button" onClick={() => moveChapterInPart(part.id, cIdx, 1)} disabled={cIdx === part.articleIds.length - 1} style={{ border: '1px solid var(--border)', background: 'transparent', borderRadius: '6px', padding: '2px', cursor: 'pointer', opacity: cIdx === part.articleIds.length - 1 ? 0.3 : 1 }}><ArrowDown size={12} /></button>
                        <button type="button" onClick={() => removeArticleFromPart(part.id, aid)} style={{ border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', padding: '2px' }}><X size={13} /></button>
                      </div>
                    </div>
                  );
                })}

                <select
                  className="input-control"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) addArticleToPart(part.id, e.target.value);
                  }}
                  style={{ width: '100%', padding: '0.4rem 0.65rem', borderRadius: '8px', fontSize: '0.76rem', borderStyle: 'dashed' }}
                >
                  <option value="">+ إدراج مقال كفصل داخل هذا الباب...</option>
                  {articles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {assignedArticleIds.has(a.id) ? '✓ ' : ''}{a.title} ({countArticleWords(a.content)} كلمة)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </section>

        {/* Front & Back Matter (Dedication, Preface, Conclusion, Back Blurb) */}
        <section className="glass-panel" style={{ padding: '1rem 1.15rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ fontWeight: 850, fontSize: '0.92rem' }}>3. الإهداء، التصدير (المقدمة)، الخاتمة، والغلاف الخلفي</div>
            <button
              type="button"
              disabled={Boolean(busyAi)}
              onClick={handleAiPreface}
              className="btn-outline"
              style={{ padding: '0.32rem 0.72rem', borderRadius: '8px', fontSize: '0.74rem', fontWeight: 800, color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            >
              {busyAi === 'preface' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              <span>صياغة مقدمة رابطة بالذكاء الاصطناعي</span>
            </button>
          </div>

          <input type="text" className="input-control" value={book.dedication} onChange={(e) => setBook((p) => ({ ...p, dedication: e.target.value }))} placeholder="الإهداء (اختياري)..." style={{ padding: '0.45rem 0.75rem', borderRadius: '9px', fontSize: '0.8rem' }} />
          <textarea className="input-control" rows={4} value={book.preface} onChange={(e) => setBook((p) => ({ ...p, preface: e.target.value }))} placeholder="تصدير ومقدمة الكتاب..." style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }} />
          <textarea className="input-control" rows={3} value={book.conclusion} onChange={(e) => setBook((p) => ({ ...p, conclusion: e.target.value }))} placeholder="خاتمة الكتاب (اختياري)..." style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }} />
          <textarea className="input-control" rows={3} value={book.backBlurb} onChange={(e) => setBook((p) => ({ ...p, backBlurb: e.target.value }))} placeholder="كلمة الغلاف الخلفي ونبذة عن المؤلف..." style={{ padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem', resize: 'vertical' }} />
        </section>
      </div>

      {/* ── COL 3: Live Cover Designer & Export Studio ── */}
      <aside className="glass-panel" style={{ padding: '1rem', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.85rem', position: isMobile ? 'static' : 'sticky', top: '1rem' }}>
        <div style={{ fontWeight: 850, fontSize: '0.9rem' }}>🎨 استوديو الغلاف والطباعة</div>

        {/* Live Book Cover Mockup */}
        <div
          dir={dir}
          style={{
            aspectRatio: '210 / 297',
            width: '100%',
            borderRadius: '12px',
            background: theme.bg,
            color: theme.text,
            padding: '16px',
            boxShadow: '0 18px 34px -12px rgba(15,23,42,0.45)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ border: `1px solid ${theme.frame}`, borderRadius: '8px', flex: 1, padding: '16px 12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', textAlign: 'center' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: theme.accent }}>
              {book.author || profName || 'المؤلف'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', margin: 'auto 0' }}>
              <div style={{ width: '36px', height: '2px', background: theme.accent, borderRadius: '99px' }} />
              <div style={{ fontSize: '1.15rem', fontWeight: 900, lineHeight: 1.3, color: theme.text }}>
                {book.title || (isAr ? 'عنوان كتابك هنا' : 'Titre de votre livre')}
              </div>
              {book.subtitle && (
                <div style={{ fontSize: '0.72rem', color: theme.sub, lineHeight: 1.4 }}>{book.subtitle}</div>
              )}
              {book.coverImage && (
                <img src={book.coverImage} alt="Cover" style={{ maxWidth: '80%', maxHeight: '90px', objectFit: 'cover', borderRadius: '6px', border: `1px solid ${theme.frame}` }} />
              )}
              <div style={{ width: '36px', height: '2px', background: theme.accent, borderRadius: '99px' }} />
            </div>
            <div style={{ fontSize: '0.66rem', color: theme.sub, fontWeight: 700 }}>
              {book.publisher} · {book.year}
            </div>
          </div>
        </div>

        {/* Cover Themes */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px' }}>
          {BOOK_COVER_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setBook((p) => ({ ...p, coverTheme: t.id }))}
              title={t.label}
              style={{
                height: '30px',
                borderRadius: '8px',
                background: t.bg,
                border: book.coverTheme === t.id ? `2.5px solid ${t.accent}` : '1px solid var(--border)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        {/* Cover Image Upload */}
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <input ref={coverInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { handleCoverImageUpload(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" onClick={() => coverInputRef.current?.click()} className="btn-outline" style={{ flex: 1, padding: '0.4rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
            <ImageIcon size={13} /> {book.coverImage ? 'تغيير صورة الغلاف' : 'صورة للغلاف'}
          </button>
          {book.coverImage && (
            <button type="button" onClick={() => setBook((p) => ({ ...p, coverImage: '' }))} className="btn-outline" style={{ padding: '0.4rem 0.55rem', borderRadius: '9px', color: '#ef4444' }}>
              <X size={13} />
            </button>
          )}
        </div>

        {/* Book Metrics Summary */}
        <div style={{ padding: '0.7rem 0.85rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', fontSize: '0.75rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.38rem', color: 'var(--text-muted)' }}>
          <span>الأبواب: <strong style={{ color: 'var(--text-main)' }}>{stats.parts}</strong></span>
          <span>الفصول: <strong style={{ color: 'var(--text-main)' }}>{stats.chapters}</strong></span>
          <span>الكلمات: <strong style={{ color: 'var(--text-main)' }}>{stats.words}</strong></span>
          <span>المراجع: <strong style={{ color: 'var(--text-main)' }}>{stats.references}</strong></span>
          <span style={{ gridColumn: '1 / -1', color: '#059669', fontWeight: 750 }}>
            <CheckCircle2 size={12} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
            تقدير الطباعة: ~{stats.estPages} صفحة <bdi dir="ltr">A4</bdi> (غلاف + فهرس + بيبليوغرافيا)
          </span>
        </div>

        {/* Live Book TOC Preview */}
        {stats.chapters > 0 && (
          <div style={{ padding: '0.7rem 0.85rem', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '190px', overflowY: 'auto' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 850, color: 'var(--violet)' }}>معاينة الفهرس التلقائي</div>
            {(book.parts || []).map((pt, pIdx) => (
              <div key={pt.id} style={{ fontSize: '0.72rem' }}>
                <div style={{ fontWeight: 800, color: 'var(--text-main)' }}>
                  {pIdx + 1}. {pt.title}
                </div>
                {(pt.articleIds || []).map((aid, cIdx) => {
                  const a = articlesMap[aid];
                  if (!a) return null;
                  return (
                    <div key={aid} style={{ paddingInlineStart: '0.85rem', color: 'var(--text-muted)', fontSize: '0.7rem', lineHeight: 1.5 }}>
                      • {cIdx + 1}) {a.title}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {/* Save & Compile Book Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn-outline"
            style={{ padding: '0.52rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.38rem' }}
          >
            <Save size={15} />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ مشروع الكتاب'}</span>
          </button>

          <button
            type="button"
            onClick={handleCompileBookPdf}
            className="btn"
            style={{
              padding: '0.68rem',
              borderRadius: '11px',
              fontSize: '0.85rem',
              fontWeight: 900,
              background: 'linear-gradient(135deg, #4f46e5, #0ea5e9)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              boxShadow: '0 8px 20px -6px rgba(79,70,229,0.5)',
            }}
          >
            <Printer size={16} />
            <span>تجميع وطباعة الكتاب PDF</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
