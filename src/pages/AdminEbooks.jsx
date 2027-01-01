// src/pages/AdminEbooks.jsx
// Second Cerveau & Atelier Pédagogique du Professeur (L'CONQ) :
// Capture Éclair (Voix FR/AR + LaTeX + Photo tableau IA), Labo Feynman/Approfondissement/Activité,
// Graphe de Connaissances (style Obsidian), Flashback Readwise, Journal de Formation & Pont direct vers Fiches/Livret PDF.

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles, Mic, MicOff, Camera, Plus, Search, Pin, Trash2,
  Network, Target, Layers, Printer, Rocket, Brain, CheckCircle2,
  X, Loader2, Eye, Edit3, Flame, CheckSquare, Square, Link2, ExternalLink, Feather, BookMarked
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useIsMobile from '../hooks/useIsMobile';
import { renderWithMath } from '../utils/mathRenderer';
import { getAllLessons } from '../services/lessonService';
import {
  BRAIN_CARD_KINDS,
  getKindMeta,
  getBrainItems,
  createBrainItem,
  updateBrainItem,
  deleteBrainItem,
  runBrainAiAction,
  extractBrainCardFromImage,
  convertBrainCardsToLesson,
  computeWritingStreak,
  pickDailyFlashbacks,
} from '../services/teacherBrainService';
import { openBrainBookPrintWindow } from '../utils/generateBrainBookPDF';
import BrainKnowledgeGraph from '../components/brain/BrainKnowledgeGraph';
import BrainFormationGoals from '../components/brain/BrainFormationGoals';
import LegacyQcmEbookCompiler from '../components/brain/LegacyQcmEbookCompiler';
import EditorialStudioWorkspace from '../components/editorial/EditorialStudioWorkspace';
import EditorialBookStudio from '../components/editorial/EditorialBookStudio';
import { cacheVoiceDna } from '../services/editorialStudioService';

const LEVEL_OPTIONS = [
  { id: '', label: 'Tous niveaux' },
  { id: 'common_core_sci', label: 'Tronc Commun Sci' },
  { id: 'common_core_arts', label: 'Tronc Commun Lettres' },
  { id: '1bac_se', label: '1ère Bac SE' },
  { id: '1bac_sm', label: '1ère Bac SM' },
  { id: '2bac_pc', label: '2ème Bac PC / SVT' },
  { id: '2bac_sm', label: '2ème Bac SM' },
  { id: 'olympiades', label: 'Olympiades / CPGE' },
];

const QUICK_SNIPPETS = [
  { label: '$...$', text: '$x$' },
  { label: '$$...$$', text: '\n$$\n\n$$\n' },
  { label: 'a/b', text: '$\\frac{a}{b}$' },
  { label: '∀', text: '$\\forall x \\in \\mathbb{R},\\ $' },
  { label: '⇒', text: '$\\implies$' },
  { label: '#Tag', text: ' #Analyse' },
  { label: '[[Lien]]', text: ' [[Titre d’une idée]]' },
];

export default function AdminEbooks() {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { profName, profPhone, profAcademicYear } = useAuth();

  const [activeTab, setActiveTab] = useState('atelier'); // atelier | graph | formation | editorial
  const [editorialSubTab, setEditorialSubTab] = useState('articles'); // articles | books | legacy_qcm
  const [items, setItems] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Quick Capture State
  const [capKind, setCapKind] = useState('idea');
  const [capTitle, setCapTitle] = useState('');
  const [capContent, setCapContent] = useState('');
  const [capTags, setCapTags] = useState('');
  const [capLevel, setCapLevel] = useState('');
  const [capLessonId, setCapLessonId] = useState('');
  const [capSourceRef, setCapSourceRef] = useState('');
  const [capPreview, setCapPreview] = useState(false);
  const [savingCapture, setSavingCapture] = useState(false);

  // Voice Dictation (Web Speech API)
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('fr-FR');
  const recognitionRef = useRef(null);
  const captureTextareaRef = useRef(null);
  const imageInputRef = useRef(null);
  const [extractingImage, setExtractingImage] = useState(false);

  // Filters & Selection
  const [searchTerm, setSearchTerm] = useState('');
  const [filterKind, setFilterKind] = useState('all'); // all | pinned | idea | astuce | erreur | lecture | exercice
  const [activeTagFilter, setActiveTagFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  // Active Card Studio Modal (Edit + AI Lab)
  const [activeCard, setActiveCard] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState({ title: '', content: '', kind: 'idea', level: '', tags: '', sourceRef: '', lessonId: '' });
  const [aiBusyMode, setAiBusyMode] = useState('');
  const [converting, setConverting] = useState(false);

  const showNotice = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 4000);
  }, []);

  const loadAll = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [brainList, lessonsList] = await Promise.all([
        getBrainItems({ forceRefresh: force }),
        getAllLessons().catch(() => []),
      ]);
      setItems(Array.isArray(brainList) ? brainList : []);
      setLessons(Array.isArray(lessonsList) ? lessonsList : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    return () => {
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    };
  }, [loadAll]);

  const noteCards = useMemo(
    () => items.filter((i) => !['goal', 'article', 'book', 'voice_dna', 'quote_vault'].includes(i.kind)),
    [items]
  );
  const formationGoals = useMemo(() => items.filter((i) => i.kind === 'goal'), [items]);
  const editorialArticles = useMemo(() => items.filter((i) => i.kind === 'article'), [items]);
  const editorialBooks = useMemo(() => items.filter((i) => i.kind === 'book'), [items]);
  const voiceDnaRecord = useMemo(() => items.find((i) => i.kind === 'voice_dna') || null, [items]);
  const quotesVault = useMemo(() => items.filter((i) => i.kind === 'quote_vault'), [items]);

  useEffect(() => {
    if (voiceDnaRecord) {
      cacheVoiceDna(voiceDnaRecord);
    }
  }, [voiceDnaRecord]);

  const streakDays = useMemo(() => computeWritingStreak(items), [items]);
  const flashbackCount = useMemo(() => pickDailyFlashbacks(noteCards, 3).length, [noteCards]);
  const publishedCount = useMemo(
    () => noteCards.filter((c) => Boolean(c.convertedLessonId) || c.status === 'published').length,
    [noteCards]
  );

  const allTags = useMemo(() => {
    const counts = new Map();
    noteCards.forEach((c) => {
      (c.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
  }, [noteCards]);

  const filteredCards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return noteCards.filter((c) => {
      if (filterKind === 'pinned' && !c.isPinned) return false;
      if (filterKind !== 'all' && filterKind !== 'pinned' && c.kind !== filterKind) return false;
      if (activeTagFilter && !(c.tags || []).some((t) => t.toLowerCase() === activeTagFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        String(c.title || '').toLowerCase().includes(q) ||
        String(c.content || '').toLowerCase().includes(q) ||
        String(c.sourceRef || '').toLowerCase().includes(q) ||
        (c.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [noteCards, searchTerm, filterKind, activeTagFilter]);

  // ── Voice Dictation Handler ──
  const toggleVoiceDictation = () => {
    if (isListening) {
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
      setIsListening(false);
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showNotice('Dictée vocale non supportée sur ce navigateur (utilisez Chrome / Edge).');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = voiceLang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          transcript += `${event.results[i][0].transcript} `;
        }
      }
      if (transcript.trim()) {
        setCapContent((prev) => (prev ? `${prev.trimEnd()} ${transcript.trim()}` : transcript.trim()));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
    showNotice(`🎙️ Dictée vocale active (${voiceLang === 'ar-MA' ? 'العربية' : 'Français'})... Parlez librement !`);
  };

  // ── Image / Whiteboard AI Extraction ──
  const handleImageFile = async (file) => {
    if (!file) return;
    setExtractingImage(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const extracted = await extractBrainCardFromImage(dataUrl);
      if (extracted.title && !capTitle.trim()) setCapTitle(extracted.title);
      if (extracted.kind) setCapKind(extracted.kind);
      if (extracted.content) {
        setCapContent((prev) => (prev ? `${prev}\n\n${extracted.content}` : extracted.content));
      }
      if (extracted.tags?.length) {
        setCapTags((prev) => {
          const existing = prev.split(',').map((s) => s.trim()).filter(Boolean);
          return Array.from(new Set([...existing, ...extracted.tags])).join(', ');
        });
      }
      showNotice('✨ Brouillon / tableau converti en note LaTeX avec succès !');
    } catch (err) {
      showNotice(err.message || 'Impossible de lire cette image avec l’IA.');
    } finally {
      setExtractingImage(false);
    }
  };

  const handleCapturePaste = (e) => {
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    for (const ci of clipboardItems) {
      if (ci.type && ci.type.startsWith('image/')) {
        const file = ci.getAsFile();
        if (file) {
          e.preventDefault();
          handleImageFile(file);
          return;
        }
      }
    }
  };

  const insertQuickSnippet = (snippet) => {
    const el = captureTextareaRef.current;
    if (!el) {
      setCapContent((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? capContent.length;
    const end = el.selectionEnd ?? capContent.length;
    const next = capContent.slice(0, start) + snippet + capContent.slice(end);
    setCapContent(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + snippet.length, start + snippet.length);
    }, 10);
  };

  const handleSaveCapture = async (e) => {
    if (e) e.preventDefault();
    if (!capTitle.trim() && !capContent.trim()) return;
    setSavingCapture(true);
    try {
      const matchedLesson = lessons.find((l) => l.id === capLessonId);
      const extraTags = capTags.split(',').map((t) => t.trim()).filter(Boolean);
      const created = await createBrainItem({
        kind: capKind,
        title: capTitle.trim() || capContent.trim().split('\n')[0].slice(0, 70),
        content: capContent.trim(),
        tags: extraTags,
        level: capLevel || matchedLesson?.level || '',
        lessonId: capLessonId || '',
        lessonTitle: matchedLesson?.title || '',
        sourceRef: capSourceRef.trim(),
      });
      setItems((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      setCapTitle('');
      setCapContent('');
      setCapTags('');
      setCapSourceRef('');
      setCapLessonId('');
      showNotice('⚡ Idée capturée dans votre Second Cerveau !');
    } catch (err) {
      showNotice(err.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingCapture(false);
    }
  };

  const openCardStudio = (card, startEditing = false) => {
    setActiveCard(card);
    setEditMode(startEditing);
    setEditDraft({
      title: card.title || '',
      content: card.content || '',
      kind: card.kind || 'idea',
      level: card.level || '',
      tags: (card.tags || []).join(', '),
      sourceRef: card.sourceRef || '',
      lessonId: card.lessonId || '',
    });
  };

  const handleSaveCardEdit = async () => {
    if (!activeCard) return;
    const matchedLesson = lessons.find((l) => l.id === editDraft.lessonId);
    const updated = await updateBrainItem(activeCard.id, {
      title: editDraft.title.trim() || 'Note sans titre',
      content: editDraft.content,
      kind: editDraft.kind,
      level: editDraft.level,
      tags: editDraft.tags.split(',').map((t) => t.trim()).filter(Boolean),
      sourceRef: editDraft.sourceRef.trim(),
      lessonId: editDraft.lessonId || '',
      lessonTitle: matchedLesson?.title || '',
    });
    if (updated) {
      setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setActiveCard(updated);
      setEditMode(false);
      showNotice('✅ Carte mise à jour !');
    }
  };

  const handleRunAiLab = async (card, mode) => {
    setAiBusyMode(mode);
    try {
      const insight = await runBrainAiAction(card, mode);
      const nextInsights = [insight, ...(card.aiInsights || [])];
      const updated = await updateBrainItem(card.id, { aiInsights: nextInsights });
      if (updated) {
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
        setActiveCard((cur) => (cur?.id === updated.id ? updated : cur));
      }
      showNotice(`✨ ${insight.label} généré et sauvegardé !`);
    } catch (err) {
      showNotice(err.message || 'Erreur lors de la génération IA.');
    } finally {
      setAiBusyMode('');
    }
  };

  const handleTogglePin = async (card) => {
    const updated = await updateBrainItem(card.id, { isPinned: !card.isPinned });
    if (updated) {
      setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (activeCard?.id === updated.id) setActiveCard(updated);
    }
  };

  const handleMarkReviewed = async (card) => {
    const updated = await updateBrainItem(card.id, {
      reviewCount: Number(card.reviewCount || 0) + 1,
      lastReviewedAt: new Date().toISOString(),
    });
    if (updated) {
      setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (activeCard?.id === updated.id) setActiveCard(updated);
      showNotice('✓ Carte marquée comme révisée aujourd’hui !');
    }
  };

  const handleDeleteCard = async (id) => {
    if (!window.confirm('Supprimer cette carte définitivement ?')) return;
    await deleteBrainItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    if (activeCard?.id === id) setActiveCard(null);
    showNotice('🗑️ Carte supprimée.');
  };

  const toggleSelectCard = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handlePrintBook = (cardsToPrint, customTitle = '') => {
    const list = cardsToPrint?.length ? cardsToPrint : filteredCards;
    if (list.length === 0) {
      showNotice('Aucune carte à imprimer.');
      return;
    }
    openBrainBookPrintWindow(list, {
      bookTitle: customTitle || (activeTagFilter ? `Carnet #${activeTagFilter}` : "Carnet d'Idées & Astuces du Professeur"),
      profName: profName || 'Professeur de Mathématiques',
      academicYear: profAcademicYear || '2026 / 2027',
      includeAiInsights: true,
    });
  };

  const handleConvertToLesson = async (cardsToConvert) => {
    const list = Array.isArray(cardsToConvert) ? cardsToConvert : [cardsToConvert];
    if (list.length === 0) return;
    setConverting(true);
    try {
      const { lessonId } = await convertBrainCardsToLesson(list, {
        profName,
        profPhone,
        docType: list.every((c) => c.kind === 'exercice') ? 'exercises' : 'course',
      });
      await loadAll(true);
      setSelectedIds([]);
      if (lessonId) {
        showNotice('🚀 Fiche créée dans L’CONQ ! Ouverture de l’éditeur...');
        navigate(`/admin/lessons/${lessonId}/edit`);
      } else {
        showNotice('🚀 Fiche créée dans votre bibliothèque de cours !');
      }
    } catch (err) {
      showNotice(err.message || 'Erreur lors de la conversion en fiche.');
    } finally {
      setConverting(false);
    }
  };

  // Goal handlers
  const handleCreateGoal = async (goalPayload) => {
    const created = await createBrainItem(goalPayload);
    setItems((prev) => [created, ...prev]);
    showNotice('🎯 Nouveau parcours de formation ajouté !');
  };

  const handleUpdateGoal = async (id, patch) => {
    const updated = await updateBrainItem(id, patch);
    if (updated) setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
  };

  const handleDeleteGoal = async (id) => {
    await deleteBrainItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
    showNotice('Parcours supprimé.');
  };

  const handleQuickNoteForGoal = (goal) => {
    setCapKind('lecture');
    setCapSourceRef(goal.title || '');
    setCapTags(goal.title ? goal.title.split(/\s+/).slice(0, 2).join('_').replace(/[^A-Za-zÀ-ÿ0-9_\u0600-\u06FF]/g, '') : 'Formation');
    setActiveTab('atelier');
    setTimeout(() => captureTextareaRef.current?.focus(), 60);
  };

  const handleSaveEditorialItem = async (payload) => {
    const saved = payload.id
      ? await updateBrainItem(payload.id, payload)
      : await createBrainItem(payload);
    if (saved) {
      setItems((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    }
    return saved;
  };

  const handleDeleteEditorialItem = async (id) => {
    await deleteBrainItem(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
    showNotice('🗑️ Supprimé avec succès.');
  };

  const handleSaveVoiceDna = async (dnaPayload) => {
    const payload = {
      ...dnaPayload,
      id: voiceDnaRecord?.id || undefined,
      kind: 'voice_dna',
      title: 'بصمة الكاتب الشخصية',
    };
    const saved = await handleSaveEditorialItem(payload);
    if (saved) cacheVoiceDna(saved);
    return saved;
  };

  const TABS = [
    { id: 'atelier', label: 'Atelier & Capture', icon: Sparkles, count: noteCards.length },
    { id: 'graph', label: 'Graphe & Flashback', icon: Network, count: flashbackCount },
    { id: 'formation', label: 'Journal de Formation', icon: Target, count: formationGoals.length },
    { id: 'editorial', label: 'دار التأليف والمقالات', icon: Feather, count: editorialArticles.length + editorialBooks.length },
  ];

  const selectedCardsList = useMemo(
    () => noteCards.filter((c) => selectedIds.includes(c.id)),
    [noteCards, selectedIds]
  );

  return (
    <div className="animate-fade-in" style={{ maxWidth: '1220px', margin: '0 auto', paddingBottom: '3.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* ── Hero Header Banner ── */}
      <div
        style={{
          padding: isMobile ? '1.1rem' : '1.35rem 1.55rem',
          borderRadius: '20px',
          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.14) 0%, rgba(14, 165, 233, 0.1) 55%, rgba(16, 185, 129, 0.09) 100%)',
          border: '1px solid rgba(99, 102, 241, 0.24)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, #4f46e5, #0ea5e9)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 10px 24px -8px rgba(79, 70, 229, 0.55)',
              flexShrink: 0,
            }}
          >
            <Brain size={25} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: isMobile ? '1.25rem' : '1.55rem', fontWeight: 900, letterSpacing: '-0.02em', color: 'var(--text-main)' }}>
              Second Cerveau &amp; Atelier du Prof
            </h1>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Capturez vos intuitions à la voix ou en photo, affinez vos preuves avec l’IA et transformez vos idées en cours ou en livrets PDF.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => handlePrintBook(selectedCardsList.length > 0 ? selectedCardsList : filteredCards)}
            className="btn-outline"
            style={{ padding: '0.5rem 0.9rem', borderRadius: '11px', fontSize: '0.79rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Printer size={15} />
            <span>
              {selectedCardsList.length > 0
                ? `Publier Carnet PDF (${selectedCardsList.length})`
                : 'Imprimer Carnet PDF'}
            </span>
          </button>
        </div>
      </div>

      {/* ── Live KPI Strip ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
        {[
          { label: 'Cartes & Idées', val: noteCards.length, icon: Sparkles, color: '#6366f1' },
          { label: 'Série active (Streak)', val: `${streakDays} j`, icon: Flame, color: '#f59e0b' },
          { label: 'Transformées en fiches', val: publishedCount, icon: Rocket, color: '#10b981' },
          { label: 'Parcours de formation', val: formationGoals.length, icon: Target, color: '#0ea5e9' },
        ].map((k) => (
          <div
            key={k.label}
            className="glass-panel"
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '14px',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <div style={{ width: '38px', height: '38px', borderRadius: '11px', background: `${k.color}18`, color: k.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <k.icon size={18} />
            </div>
            <div>
              <div style={{ fontSize: '1.25rem', fontWeight: 900, lineHeight: 1.1, color: 'var(--text-main)' }}>{k.val}</div>
              <div style={{ fontSize: '0.72rem', fontWeight: 650, color: 'var(--text-muted)', marginTop: '0.12rem' }}>{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      {toast && (() => {
        const isErr = /تعذر|خطأ|فشل|erreur|impossible|invalide|aucune clé|حظره|401|500|⚠️|❌/i.test(toast);
        return (
          <div
            dir={/[\u0600-\u06FF]/.test(toast) ? 'rtl' : 'ltr'}
            style={{
              position: 'fixed',
              bottom: '22px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 3000,
              maxWidth: 'min(92vw, 560px)',
              padding: '0.78rem 1.15rem',
              borderRadius: '14px',
              background: isErr ? '#fef2f2' : '#ecfdf5',
              border: `1.5px solid ${isErr ? '#ef4444' : '#10b981'}`,
              color: isErr ? '#b91c1c' : '#047857',
              fontWeight: 800,
              fontSize: '0.84rem',
              boxShadow: '0 14px 36px -8px rgba(15, 23, 42, 0.3)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
            }}
          >
            <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
            <span>{toast}</span>
          </div>
        );
      })()}

      {/* ── Main Tabs Bar ── */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: '0.65rem' }}>
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              style={{
                border: active ? '1px solid var(--violet)' : '1px solid var(--border)',
                background: active ? 'var(--violet-soft)' : 'var(--bg-card)',
                color: active ? 'var(--violet)' : 'var(--text-muted)',
                borderRadius: '11px',
                padding: '0.5rem 0.95rem',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <t.icon size={15} />
              <span>{t.label}</span>
              {t.count !== null && (
                <span style={{ fontSize: '0.7rem', padding: '0.08rem 0.45rem', borderRadius: '99px', background: active ? 'var(--violet)' : 'var(--surface-2)', color: active ? '#fff' : 'var(--text-muted)' }}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ══════════════════ TAB 1: ATELIER & CAPTURE ══════════════════ */}
      {activeTab === 'atelier' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* ⚡ Capture Éclair Studio Box */}
          <form
            onSubmit={handleSaveCapture}
            onPaste={handleCapturePaste}
            className="glass-panel"
            style={{
              padding: isMobile ? '1rem' : '1.25rem',
              borderRadius: '18px',
              border: '1px solid rgba(99, 102, 241, 0.28)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.8rem',
            }}
          >
            {/* Row 1: Kind Pills + Voice & Vision Tools */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {BRAIN_CARD_KINDS.map((k) => {
                  const selected = capKind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setCapKind(k.id)}
                      style={{
                        border: `1px solid ${selected ? k.color : 'var(--border)'}`,
                        background: selected ? k.bg : 'transparent',
                        color: selected ? k.color : 'var(--text-muted)',
                        borderRadius: '99px',
                        padding: '0.32rem 0.72rem',
                        fontSize: '0.76rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {k.icon} {k.short}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <select
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value)}
                  className="input-control"
                  style={{ padding: '0.32rem 0.5rem', borderRadius: '8px', fontSize: '0.73rem', fontWeight: 700 }}
                  title="Langue de dictée vocale"
                >
                  <option value="fr-FR">FR</option>
                  <option value="ar-MA">AR</option>
                </select>
                <button
                  type="button"
                  onClick={toggleVoiceDictation}
                  style={{
                    border: `1px solid ${isListening ? '#ef4444' : 'var(--border)'}`,
                    background: isListening ? 'rgba(239, 68, 68, 0.14)' : 'var(--bg-card)',
                    color: isListening ? '#ef4444' : 'var(--text-main)',
                    borderRadius: '9px',
                    padding: '0.36rem 0.7rem',
                    fontSize: '0.75rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  {isListening ? <MicOff size={14} /> : <Mic size={14} />}
                  <span>{isListening ? 'Arrêter' : 'Dicter'}</span>
                </button>

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={extractingImage}
                  onClick={() => imageInputRef.current?.click()}
                  className="btn-outline"
                  style={{ padding: '0.36rem 0.7rem', borderRadius: '9px', fontSize: '0.75rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  title="Importer ou coller (Ctrl+V) une photo de tableau / brouillon papier"
                >
                  {extractingImage ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                  <span>{extractingImage ? 'Lecture IA...' : 'Photo / Tableau'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCapPreview((p) => !p)}
                  className="btn-outline"
                  style={{ padding: '0.36rem 0.7rem', borderRadius: '9px', fontSize: '0.75rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: capPreview ? 'var(--violet)' : undefined }}
                >
                  <Eye size={14} />
                  <span>KaTeX</span>
                </button>
              </div>
            </div>

            {/* Row 2: Title + Quick LaTeX Chips */}
            <input
              type="text"
              className="input-control"
              value={capTitle}
              onChange={(e) => setCapTitle(e.target.value)}
              placeholder="Titre court de votre idée, astuce, erreur observée ou lecture..."
              style={{ width: '100%', padding: '0.55rem 0.8rem', borderRadius: '11px', fontSize: '0.9rem', fontWeight: 750 }}
            />

            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
              {QUICK_SNIPPETS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => insertQuickSnippet(s.text)}
                  style={{
                    border: '1px solid var(--border)',
                    background: 'var(--surface-2)',
                    color: 'var(--text-main)',
                    borderRadius: '7px',
                    padding: '0.18rem 0.5rem',
                    fontSize: '0.72rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Row 3: Editor / Live Preview */}
            <div style={{ display: 'grid', gridTemplateColumns: capPreview && !isMobile ? '1fr 1fr' : '1fr', gap: '0.75rem' }}>
              <textarea
                ref={captureTextareaRef}
                className="input-control"
                rows={4}
                value={capContent}
                onChange={(e) => setCapContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleSaveCapture(e);
                }}
                placeholder="Déversez librement votre pensée ici... Utilisez $...$ pour les maths, #Analyse pour classer, [[Autre idée]] pour relier, ou collez (Ctrl+V) une photo de brouillon !"
                style={{ width: '100%', padding: '0.65rem 0.8rem', borderRadius: '11px', fontSize: '0.86rem', lineHeight: 1.6, resize: 'vertical' }}
              />
              {capPreview && (
                <div
                  dir={/[\u0600-\u06FF]/.test(capContent) ? 'rtl' : 'ltr'}
                  style={{
                    padding: '0.75rem 0.9rem',
                    borderRadius: '11px',
                    background: 'var(--bg-card)',
                    border: '1px dashed var(--violet)',
                    fontSize: '0.88rem',
                    lineHeight: 1.65,
                    minHeight: '105px',
                  }}
                >
                  {capContent ? renderWithMath(capContent) : <span style={{ color: 'var(--text-muted)' }}>Aperçu KaTeX en direct...</span>}
                </div>
              )}
            </div>

            {/* Row 4: Metadata + Save CTA */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <select
                className="input-control"
                value={capLevel}
                onChange={(e) => setCapLevel(e.target.value)}
                style={{ padding: '0.42rem 0.65rem', borderRadius: '9px', fontSize: '0.77rem' }}
              >
                {LEVEL_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>{l.label}</option>
                ))}
              </select>

              <select
                className="input-control"
                value={capLessonId}
                onChange={(e) => setCapLessonId(e.target.value)}
                style={{ padding: '0.42rem 0.65rem', borderRadius: '9px', fontSize: '0.77rem', maxWidth: '230px' }}
              >
                <option value="">🔗 Lier à une fiche (optionnel)</option>
                {lessons.slice(0, 80).map((l) => (
                  <option key={l.id} value={l.id}>{l.title}</option>
                ))}
              </select>

              <input
                type="text"
                className="input-control"
                value={capTags}
                onChange={(e) => setCapTags(e.target.value)}
                placeholder="Tags (ex: Analyse, Erreurs, 2Bac)"
                style={{ flex: '1 1 160px', padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
              />

              <input
                type="text"
                className="input-control"
                value={capSourceRef}
                onChange={(e) => setCapSourceRef(e.target.value)}
                placeholder="Source / Livre (optionnel)"
                style={{ flex: '1 1 150px', padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.77rem' }}
              />

              <button
                type="submit"
                disabled={savingCapture || (!capTitle.trim() && !capContent.trim())}
                className="btn"
                style={{
                  marginLeft: 'auto',
                  padding: '0.52rem 1.15rem',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  fontWeight: 850,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Plus size={16} />
                <span>{savingCapture ? 'Enregistrement...' : 'Capturer (Ctrl+↵)'}</span>
              </button>
            </div>
          </form>

          {/* ── Filter & Selection Bar ── */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', flex: '1 1 320px' }}>
              <div style={{ position: 'relative', flex: '1 1 210px', maxWidth: '300px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="input-control"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Rechercher une idée, formule, tag..."
                  style={{ width: '100%', padding: '0.45rem 0.75rem 0.45rem 2.1rem', borderRadius: '10px', fontSize: '0.8rem' }}
                />
              </div>

              {[
                { id: 'all', label: 'Tout' },
                { id: 'pinned', label: '📌 Épinglées' },
                ...BRAIN_CARD_KINDS.map((k) => ({ id: k.id, label: `${k.icon} ${k.short}` })),
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterKind(f.id)}
                  style={{
                    border: filterKind === f.id ? '1px solid var(--violet)' : '1px solid var(--border)',
                    background: filterKind === f.id ? 'var(--violet-soft)' : 'var(--bg-card)',
                    color: filterKind === f.id ? 'var(--violet)' : 'var(--text-muted)',
                    borderRadius: '99px',
                    padding: '0.32rem 0.7rem',
                    fontSize: '0.74rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                  }}
                >
                  {f.label}
                </button>
              ))}

              {activeTagFilter && (
                <button
                  type="button"
                  onClick={() => setActiveTagFilter('')}
                  style={{
                    border: '1px solid var(--violet)',
                    background: 'var(--violet)',
                    color: '#fff',
                    borderRadius: '99px',
                    padding: '0.3rem 0.7rem',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <span>#{activeTagFilter}</span>
                  <X size={12} />
                </button>
              )}
            </div>

            {selectedIds.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={converting}
                  onClick={() => handleConvertToLesson(selectedCardsList)}
                  style={{
                    border: 'none',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#fff',
                    borderRadius: '10px',
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.77rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <Rocket size={14} />
                  <span>{converting ? 'Création...' : `Transformer en Fiche (${selectedIds.length})`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="btn-outline"
                  style={{ padding: '0.42rem 0.7rem', borderRadius: '9px', fontSize: '0.75rem', fontWeight: 700 }}
                >
                  Annuler sélection
                </button>
              </div>
            )}
          </div>

          {/* Tag Quick Ribbon */}
          {allTags.length > 0 && (
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {allTags.map(([tag, cnt]) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTagFilter((prev) => (prev === tag ? '' : tag))}
                  style={{
                    border: '1px solid var(--border)',
                    background: activeTagFilter === tag ? 'var(--violet-soft)' : 'var(--surface-2)',
                    color: activeTagFilter === tag ? 'var(--violet)' : 'var(--text-muted)',
                    borderRadius: '8px',
                    padding: '0.16rem 0.52rem',
                    fontSize: '0.71rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  #{tag} <span style={{ opacity: 0.65 }}>({cnt})</span>
                </button>
              ))}
            </div>
          )}

          {/* ── Cards Grid ── */}
          {loading ? (
            <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
              Chargement de votre Second Cerveau...
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3.2rem 1.5rem', borderRadius: '18px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Brain size={44} style={{ margin: '0 auto 0.75rem', opacity: 0.35, color: 'var(--violet)' }} />
              <div style={{ fontWeight: 850, fontSize: '1rem', color: 'var(--text-main)' }}>
                {noteCards.length === 0
                  ? 'Votre Second Cerveau attend votre première idée !'
                  : 'Aucune carte ne correspond à ce filtre.'}
              </div>
              <p style={{ fontSize: '0.83rem', maxWidth: '470px', margin: '0.45rem auto 0' }}>
                Notez une astuce mathématique, dictez une erreur d’élèves observée aujourd’hui ou collez une photo de tableau dans la boîte ci-dessus.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 315px), 1fr))', gap: '0.95rem' }}>
              {filteredCards.map((card) => {
                const meta = getKindMeta(card.kind);
                const isSelected = selectedIds.includes(card.id);
                const isAr = /[\u0600-\u06FF]/.test(`${card.title || ''} ${card.content || ''}`);
                const aiCount = Array.isArray(card.aiInsights) ? card.aiInsights.length : 0;

                return (
                  <div
                    key={card.id}
                    className="glass-panel"
                    style={{
                      padding: '1rem 1.1rem',
                      borderRadius: '16px',
                      border: isSelected ? '2px solid var(--violet)' : `1px solid ${card.isPinned ? meta.border : 'var(--border)'}`,
                      borderTop: `3.5px solid ${meta.color}`,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.6rem',
                      transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                  >
                    {/* Card Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <button
                          type="button"
                          onClick={() => toggleSelectCard(card.id)}
                          style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: isSelected ? 'var(--violet)' : 'var(--text-muted)', display: 'flex' }}
                          title="Sélectionner pour livret PDF ou conversion en fiche"
                        >
                          {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                        </button>
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.16rem 0.52rem', borderRadius: '99px', background: meta.bg, color: meta.color }}>
                          {meta.icon} {meta.short}
                        </span>
                        {aiCount > 0 && (
                          <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '0.15rem 0.48rem', borderRadius: '99px', background: 'rgba(99,102,241,0.12)', color: 'var(--violet)' }}>
                            ✨ {aiCount} IA
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => handleTogglePin(card)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: card.isPinned ? '#f59e0b' : 'var(--text-muted)', padding: '0.2rem' }}
                          title={card.isPinned ? 'Désépingler' : 'Épingler'}
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCard(card.id)}
                          style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', padding: '0.2rem' }}
                          title="Supprimer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Title & KaTeX Body */}
                    <div
                      dir={isAr ? 'rtl' : 'ltr'}
                      onClick={() => openCardStudio(card, false)}
                      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1 }}
                    >
                      <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 850, color: 'var(--text-main)', lineHeight: 1.35 }}>
                        {card.title || 'Note sans titre'}
                      </h3>
                      <div style={{ fontSize: '0.83rem', color: 'var(--text-muted)', lineHeight: 1.6, maxHeight: '132px', overflow: 'hidden' }}>
                        {renderWithMath((card.content || '').slice(0, 280))}
                      </div>
                    </div>

                    {/* Linked Lesson / Source / Tags */}
                    {(card.lessonTitle || card.convertedLessonId || (card.tags && card.tags.length > 0)) && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingTop: '0.3rem', borderTop: '1px dashed var(--border)' }}>
                        {card.lessonId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/lessons/${card.lessonId}`)}
                            style={{ border: 'none', background: 'transparent', padding: 0, color: '#0284c7', fontSize: '0.73rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textAlign: 'left' }}
                          >
                            <Link2 size={12} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              Liée à : {card.lessonTitle || 'Fiche de cours'}
                            </span>
                          </button>
                        )}
                        {card.convertedLessonId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/lessons/${card.convertedLessonId}/edit`)}
                            style={{ border: 'none', background: 'transparent', padding: 0, color: '#059669', fontSize: '0.73rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', textAlign: 'left' }}
                          >
                            <ExternalLink size={12} />
                            <span>Ouvrir la fiche publiée</span>
                          </button>
                        )}
                        {card.tags?.length > 0 && (
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            {card.tags.slice(0, 5).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() => setActiveTagFilter(t)}
                                style={{ border: 'none', background: 'var(--surface-2)', color: 'var(--violet)', borderRadius: '6px', padding: '0.12rem 0.45rem', fontSize: '0.69rem', fontWeight: 750, cursor: 'pointer' }}
                              >
                                #{t}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Card Footer Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', paddingTop: '0.4rem', borderTop: '1px solid var(--border)' }}>
                      <button
                        type="button"
                        onClick={() => openCardStudio(card, false)}
                        style={{
                          flex: 1,
                          border: '1px solid rgba(99,102,241,0.35)',
                          background: 'rgba(99,102,241,0.1)',
                          color: 'var(--violet)',
                          borderRadius: '9px',
                          padding: '0.38rem 0.65rem',
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <Sparkles size={13} />
                        <span>Ouvrir &amp; Labo IA</span>
                      </button>

                      <button
                        type="button"
                        disabled={converting}
                        onClick={() => handleConvertToLesson([card])}
                        className="btn-outline"
                        style={{ padding: '0.38rem 0.6rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                        title="Transformer directement en fiche de cours dans L'CONQ"
                      >
                        <Rocket size={13} />
                        <span>Fiche</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════ TAB 2: GRAPHE & FLASHBACK ══════════════════ */}
      {activeTab === 'graph' && (
        <BrainKnowledgeGraph
          cards={noteCards}
          onSelectCard={(card) => openCardStudio(card, false)}
          onMarkReviewed={handleMarkReviewed}
          onFilterTag={(tag) => {
            setActiveTagFilter(tag);
            setActiveTab('atelier');
          }}
        />
      )}

      {/* ══════════════════ TAB 3: JOURNAL DE FORMATION ══════════════════ */}
      {activeTab === 'formation' && (
        <BrainFormationGoals
          goals={formationGoals}
          onCreateGoal={handleCreateGoal}
          onUpdateGoal={handleUpdateGoal}
          onDeleteGoal={handleDeleteGoal}
          onQuickNoteForGoal={handleQuickNoteForGoal}
        />
      )}

      {/* ══════════════════ TAB 4: DAR AL-TA'LIF (EDITORIAL ARTICLES & BOOKS STUDIO) ══════════════════ */}
      {activeTab === 'editorial' && (
        <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontFamily: "'Cairo', 'Plus Jakarta Sans', system-ui, sans-serif" }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div style={{ display: 'inline-flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              {[
                { id: 'articles', label: `استوديو المقالات (${editorialArticles.length})`, icon: Feather },
                { id: 'books', label: `مصنع الكتب والأبواب والغلاف (${editorialBooks.length})`, icon: BookMarked },
              ].map((st) => {
                const active = editorialSubTab === st.id;
                const StIcon = st.icon;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setEditorialSubTab(st.id)}
                    style={{
                      border: active ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                      background: active ? 'linear-gradient(135deg, rgba(99,102,241,0.16), rgba(14,165,233,0.12))' : 'var(--bg-card)',
                      color: active ? 'var(--violet)' : 'var(--text-main)',
                      borderRadius: '11px',
                      padding: '0.5rem 1rem',
                      fontSize: '0.84rem',
                      fontWeight: 850,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.42rem',
                    }}
                  >
                    <StIcon size={15} />
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setEditorialSubTab((cur) => (cur === 'legacy_qcm' ? 'articles' : 'legacy_qcm'))}
              className="btn-outline"
              style={{
                padding: '0.4rem 0.85rem',
                borderRadius: '9px',
                fontSize: '0.77rem',
                fontWeight: 750,
                color: editorialSubTab === 'legacy_qcm' ? 'var(--violet)' : 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.38rem',
              }}
            >
              <Layers size={14} />
              <span>
                {editorialSubTab === 'legacy_qcm'
                  ? 'العودة إلى دار التأليف'
                  : <>مجمّع <bdi dir="ltr">QCM</bdi> القديم</>}
              </span>
            </button>
          </div>

          {editorialSubTab === 'articles' && (
            <EditorialStudioWorkspace
              articles={editorialArticles}
              brainNotes={noteCards}
              voiceDna={voiceDnaRecord}
              quotesVault={quotesVault}
              profName={profName}
              isMobile={isMobile}
              onSaveArticle={handleSaveEditorialItem}
              onDeleteArticle={handleDeleteEditorialItem}
              onSaveVoiceDna={handleSaveVoiceDna}
              onSaveQuote={handleSaveEditorialItem}
              onDeleteQuote={handleDeleteEditorialItem}
              onOpenBookStudio={() => setEditorialSubTab('books')}
              onNotify={showNotice}
            />
          )}

          {editorialSubTab === 'books' && (
            <EditorialBookStudio
              books={editorialBooks}
              articles={editorialArticles}
              profName={profName}
              isMobile={isMobile}
              onSaveBook={handleSaveEditorialItem}
              onDeleteBook={handleDeleteEditorialItem}
              onNotify={showNotice}
            />
          )}

          {editorialSubTab === 'legacy_qcm' && (
            <div dir="ltr">
              <LegacyQcmEbookCompiler isMobile={isMobile} />
            </div>
          )}
        </div>
      )}

      {/* ══════════════════ CARD STUDIO & AI LAB MODAL ══════════════════ */}
      {activeCard && (
        <div
          onClick={() => setActiveCard(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: isMobile ? '0.6rem' : '1.5rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '90vh',
              overflowY: 'auto',
              borderRadius: '20px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              padding: isMobile ? '1rem' : '1.45rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 25px 60px -15px rgba(15, 23, 42, 0.45)',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 850, padding: '0.2rem 0.65rem', borderRadius: '99px', background: getKindMeta(activeCard.kind).bg, color: getKindMeta(activeCard.kind).color }}>
                  {getKindMeta(activeCard.kind).icon} {getKindMeta(activeCard.kind).label}
                </span>
                {activeCard.level && (
                  <span style={{ fontSize: '0.73rem', fontWeight: 700, padding: '0.18rem 0.55rem', borderRadius: '99px', background: 'var(--surface-2)', color: 'var(--text-muted)' }}>
                    {activeCard.level}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setEditMode((e) => !e)}
                  className="btn-outline"
                  style={{ padding: '0.35rem 0.7rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Edit3 size={13} />
                  <span>{editMode ? 'Aperçu' : 'Modifier'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintBook([activeCard], activeCard.title)}
                  className="btn-outline"
                  style={{ padding: '0.35rem 0.7rem', borderRadius: '9px', fontSize: '0.76rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Printer size={13} />
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCard(null)}
                  style={{ border: '1px solid var(--border)', background: 'var(--surface-2)', borderRadius: '9px', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-main)' }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Body: View vs Edit */}
            {editMode ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                <input
                  type="text"
                  className="input-control"
                  value={editDraft.title}
                  onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))}
                  style={{ padding: '0.55rem 0.8rem', borderRadius: '10px', fontWeight: 800, fontSize: '0.95rem' }}
                />
                <textarea
                  className="input-control"
                  rows={6}
                  value={editDraft.content}
                  onChange={(e) => setEditDraft((p) => ({ ...p, content: e.target.value }))}
                  style={{ padding: '0.65rem 0.8rem', borderRadius: '10px', fontSize: '0.88rem', lineHeight: 1.65 }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.55rem' }}>
                  <select className="input-control" value={editDraft.kind} onChange={(e) => setEditDraft((p) => ({ ...p, kind: e.target.value }))} style={{ padding: '0.45rem', borderRadius: '9px' }}>
                    {BRAIN_CARD_KINDS.map((k) => <option key={k.id} value={k.id}>{k.icon} {k.label}</option>)}
                  </select>
                  <select className="input-control" value={editDraft.level} onChange={(e) => setEditDraft((p) => ({ ...p, level: e.target.value }))} style={{ padding: '0.45rem', borderRadius: '9px' }}>
                    {LEVEL_OPTIONS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                  <input type="text" className="input-control" value={editDraft.tags} onChange={(e) => setEditDraft((p) => ({ ...p, tags: e.target.value }))} placeholder="Tags séparés par virgules" style={{ padding: '0.45rem 0.65rem', borderRadius: '9px' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                  <button type="button" onClick={() => setEditMode(false)} className="btn-outline" style={{ padding: '0.45rem 0.9rem', borderRadius: '9px' }}>Annuler</button>
                  <button type="button" onClick={handleSaveCardEdit} className="btn" style={{ padding: '0.45rem 1.1rem', borderRadius: '9px', fontWeight: 800 }}>Enregistrer</button>
                </div>
              </div>
            ) : (
              <div dir={/[\u0600-\u06FF]/.test(`${activeCard.title || ''} ${activeCard.content || ''}`) ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 900, color: 'var(--text-main)' }}>
                  {activeCard.title || 'Note sans titre'}
                </h2>
                <div style={{ fontSize: '0.94rem', lineHeight: 1.75, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                  {renderWithMath(activeCard.content || '')}
                </div>
                {activeCard.sourceRef && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    📚 Source : <strong>{activeCard.sourceRef}</strong>
                  </div>
                )}
              </div>
            )}

            {/* ── AI Lab Action Strip (Feynman / Deepen / Activity) ── */}
            <div
              style={{
                padding: '0.95rem 1.05rem',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, rgba(99,102,241,0.09), rgba(14,165,233,0.07))',
                border: '1px solid rgba(99,102,241,0.22)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 850, color: 'var(--violet)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Sparkles size={15} />
                <span>Laboratoire Didactique IA — Développer cette pensée</span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {[
                  { id: 'feynman', label: '🧠 Miroir de Feynman (Rigueur & Contre-exemple)' },
                  { id: 'deepen', label: '🔬 Approfondir (CPGE / Olympiades)' },
                  { id: 'activity', label: '📝 Transformer en Activité de Classe' },
                ].map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    disabled={Boolean(aiBusyMode)}
                    onClick={() => handleRunAiLab(activeCard, btn.id)}
                    style={{
                      border: '1px solid rgba(99,102,241,0.35)',
                      background: aiBusyMode === btn.id ? 'var(--violet)' : 'var(--bg-card)',
                      color: aiBusyMode === btn.id ? '#fff' : 'var(--text-main)',
                      borderRadius: '10px',
                      padding: '0.48rem 0.85rem',
                      fontSize: '0.78rem',
                      fontWeight: 750,
                      cursor: aiBusyMode ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    {aiBusyMode === btn.id && <Loader2 size={13} className="animate-spin" />}
                    <span>{btn.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Saved AI Insights */}
            {Array.isArray(activeCard.aiInsights) && activeCard.aiInsights.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                {activeCard.aiInsights.map((ins) => (
                  <div
                    key={ins.id}
                    dir={/[\u0600-\u06FF]/.test(ins.content || '') ? 'rtl' : 'ltr'}
                    style={{
                      padding: '0.95rem 1.05rem',
                      borderRadius: '14px',
                      background: 'var(--bg-glass)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 850, color: 'var(--violet)' }}>
                        ✨ {ins.label}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextIns = (activeCard.aiInsights || []).filter((x) => x.id !== ins.id);
                          const upd = await updateBrainItem(activeCard.id, { aiInsights: nextIns });
                          if (upd) {
                            setItems((prev) => prev.map((x) => (x.id === upd.id ? upd : x)));
                            setActiveCard(upd);
                          }
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.72rem' }}
                      >
                        Supprimer
                      </button>
                    </div>
                    <div style={{ fontSize: '0.88rem', lineHeight: 1.7, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                      {renderWithMath(ins.content || '')}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Modal Footer: Bridge Actions */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
              <button
                type="button"
                onClick={() => handleMarkReviewed(activeCard)}
                className="btn-outline"
                style={{ padding: '0.45rem 0.9rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 750, color: '#059669', borderColor: 'rgba(16,185,129,0.4)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <CheckCircle2 size={14} />
                <span>Marquer révisée ({Number(activeCard.reviewCount || 0)})</span>
              </button>

              <button
                type="button"
                disabled={converting}
                onClick={() => handleConvertToLesson([activeCard])}
                className="btn"
                style={{ padding: '0.52rem 1.15rem', borderRadius: '10px', fontSize: '0.82rem', fontWeight: 850, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Rocket size={15} />
                <span>{converting ? 'Création en cours...' : 'Créer une Fiche de Cours L’CONQ'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
