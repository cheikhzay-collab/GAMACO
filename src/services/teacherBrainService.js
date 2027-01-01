// src/services/teacherBrainService.js
// Service du Second Cerveau & Atelier Pédagogique du Professeur :
// Persistance MySQL (/api/admin/teacher-brain) + localStorage fallback + 4 workflows IA (Feynman, Approfondir, Activité, Vision) + Pont direct vers tbl_lessons.

import { localDb } from '../lib/localDbClient';
import { callSelfLearningAI } from './selfLearningService';
import { addLesson } from './lessonService';

const LS_KEY = 'lconq_teacher_brain_v1';

export const BRAIN_CARD_KINDS = [
  { id: 'idea', label: 'Idée & Intuition', short: 'Idée', icon: '💡', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.35)' },
  { id: 'astuce', label: 'Astuce & Preuve', short: 'Astuce', icon: '🧩', color: '#6366f1', bg: 'rgba(99, 102, 241, 0.12)', border: 'rgba(99, 102, 241, 0.35)' },
  { id: 'erreur', label: 'Erreur d’Élèves', short: 'Erreur', icon: '⚠️', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.11)', border: 'rgba(239, 68, 68, 0.35)' },
  { id: 'lecture', label: 'Lecture & Veille', short: 'Lecture', icon: '📖', color: '#0ea5e9', bg: 'rgba(14, 165, 233, 0.12)', border: 'rgba(14, 165, 233, 0.35)' },
  { id: 'exercice', label: 'Graine d’Exercice', short: 'Exercice', icon: '🎯', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.35)' },
];

export const getKindMeta = (kind) =>
  BRAIN_CARD_KINDS.find((k) => k.id === kind) || BRAIN_CARD_KINDS[0];

function lsLoad() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function lsSave(items) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(items));
  } catch { /* ignore */ }
}

/**
 * Extrait automatiquement les #tags et les [[liens wiki]] d'un texte.
 */
export function extractTagsAndLinks(text = '', extraTags = []) {
  const src = String(text || '');
  const tagSet = new Set(
    (Array.isArray(extraTags) ? extraTags : [])
      .map((t) => String(t || '').trim().replace(/^#/, ''))
      .filter(Boolean)
  );
  const tagRegex = /#([A-Za-zÀ-ÿ0-9_\-\u0600-\u06FF]{2,32})/g;
  let m;
  while ((m = tagRegex.exec(src)) !== null) {
    tagSet.add(m[1]);
  }

  const linkSet = new Set();
  const linkRegex = /\[\[([^\[\]]{2,80})\]\]/g;
  while ((m = linkRegex.exec(src)) !== null) {
    linkSet.add(m[1].trim());
  }

  return {
    tags: Array.from(tagSet).slice(0, 16),
    links: Array.from(linkSet).slice(0, 24),
  };
}

/**
 * Calcule la série de jours actifs (streak) de capture/révision du professeur.
 */
export function computeWritingStreak(items = []) {
  const dayKeys = new Set();
  (items || []).forEach((it) => {
    [it.createdAt, it.updatedAt, it.lastReviewedAt].forEach((d) => {
      if (!d) return;
      const dt = new Date(d);
      if (!Number.isNaN(dt.getTime())) {
        dayKeys.add(dt.toISOString().slice(0, 10));
      }
    });
  });
  if (dayKeys.size === 0) return 0;

  let streak = 0;
  const cursor = new Date();
  const todayKey = cursor.toISOString().slice(0, 10);
  if (!dayKeys.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (dayKeys.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/**
 * Sélectionne jusqu'à 3 cartes anciennes/peu révisées pour la révision espacée quotidienne (style Readwise).
 */
export function pickDailyFlashbacks(cards = [], limit = 3) {
  const eligible = (cards || []).filter(
    (c) => !['goal', 'article', 'book', 'voice_dna', 'quote_vault'].includes(c.kind) && c.status !== 'archived'
  );
  if (eligible.length === 0) return [];
  const now = Date.now();
  return [...eligible]
    .sort((a, b) => {
      const aLast = Date.parse(a.lastReviewedAt || a.createdAt || 0) || 0;
      const bLast = Date.parse(b.lastReviewedAt || b.createdAt || 0) || 0;
      const aScore = (now - aLast) / (1 + Number(a.reviewCount || 0) * 0.6);
      const bScore = (now - bLast) / (1 + Number(b.reviewCount || 0) * 0.6);
      return bScore - aScore;
    })
    .slice(0, limit);
}

// ─── CRUD API ────────────────────────────────────────────────────────────────

export async function getBrainItems({ forceRefresh = false } = {}) {
  try {
    const res = await localDb.get('/admin/teacher-brain', { fresh: forceRefresh });
    if (Array.isArray(res?.items)) {
      lsSave(res.items);
      return res.items;
    }
  } catch (err) {
    console.warn('[teacherBrainService] Falling back to localStorage:', err?.message || err);
  }
  return lsLoad();
}

export async function createBrainItem(payload) {
  const extracted = extractTagsAndLinks(
    `${payload.title || ''}\n${payload.content || ''}`,
    payload.tags || []
  );
  const fullPayload = {
    ...payload,
    tags: extracted.tags,
    links: Array.from(new Set([...(payload.links || []), ...extracted.links])),
  };
  try {
    const res = await localDb.post('/admin/teacher-brain', fullPayload);
    if (res?.item) {
      const all = lsLoad().filter((x) => x.id !== res.item.id);
      all.unshift(res.item);
      lsSave(all);
      return res.item;
    }
  } catch (err) {
    console.warn('[teacherBrainService] Local fallback save:', err?.message || err);
  }
  const now = new Date().toISOString();
  const localItem = {
    id: `br_${Date.now().toString(36)}`,
    kind: 'idea',
    status: 'active',
    isPinned: false,
    reviewCount: 0,
    aiInsights: [],
    ...fullPayload,
    createdAt: now,
    updatedAt: now,
  };
  const all = lsLoad();
  all.unshift(localItem);
  lsSave(all);
  return localItem;
}

export async function updateBrainItem(id, patch) {
  const nextPatch = { ...patch };
  if (patch.content !== undefined || patch.title !== undefined) {
    const extracted = extractTagsAndLinks(
      `${patch.title || ''}\n${patch.content || ''}`,
      patch.tags || []
    );
    if (patch.tags !== undefined || extracted.tags.length > 0) {
      nextPatch.tags = extracted.tags;
    }
    if (patch.links !== undefined || extracted.links.length > 0) {
      nextPatch.links = Array.from(new Set([...(patch.links || []), ...extracted.links]));
    }
  }
  try {
    const res = await localDb.put(`/admin/teacher-brain/${encodeURIComponent(id)}`, nextPatch);
    if (res?.item) {
      const all = lsLoad();
      const idx = all.findIndex((x) => x.id === id);
      if (idx >= 0) all[idx] = res.item;
      else all.unshift(res.item);
      lsSave(all);
      return res.item;
    }
  } catch (err) {
    console.warn('[teacherBrainService] Local fallback update:', err?.message || err);
  }
  const all = lsLoad();
  const idx = all.findIndex((x) => x.id === id);
  if (idx >= 0) {
    all[idx] = { ...all[idx], ...nextPatch, updatedAt: new Date().toISOString() };
    lsSave(all);
    return all[idx];
  }
  return null;
}

export async function deleteBrainItem(id) {
  try {
    await fetch(`/api/admin/teacher-brain/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: (() => {
        const h = {};
        try {
          const tok = localStorage.getItem('auth_token');
          if (tok) h.Authorization = `Bearer ${tok}`;
        } catch { /* ignore */ }
        return h;
      })(),
    });
  } catch { /* ignore */ }
  lsSave(lsLoad().filter((x) => x.id !== id));
  return true;
}

// ─── AI Didactic Lab Workflows ───────────────────────────────────────────────

const BRAIN_AI_SYSTEM = `Tu es un mentor agrégé de mathématiques et expert en didactique des mathématiques (programme marocain Lycée BIOF & Arabe + Olympiades + CPGE).
Réponds dans la même langue que la note du professeur (français ou arabe).
Utilise TOUJOURS la notation LaTeX propre délimitée par $...$ en ligne et $$...$$ en bloc.
Sois concis, rigoureux, inspirant et directement exploitable pour la formation continue ou la classe.`;

export async function runBrainAiAction(card, mode = 'feynman') {
  const modePrompts = {
    feynman: `Applique la méthode de Feynman sur cette note du professeur :
1. **Diagnostic de rigueur** : Y a-t-il une hypothèse implicite, un cas limite ou une nuance subtile à renforcer ?
2. **Contre-exemple éclairant** : Donne un contre-exemple frappant si une hypothèse est retirée.
3. **Intuition visuelle / analogie** : Comment le faire "voir" immédiatement à un élève ?
4. **Double niveau** : Comment l'expliquer en Tronc Commun vs en 2ème Bac SM ?`,

    deepen: `Approfondis mathématiquement cette note pour la formation continue du professeur :
1. **Généralisation** : Vers quel théorème ou cadre supérieur (CPGE / Licence / Olympiades) cette idée s'étend-elle ?
2. **Preuve ou astuce alternative** : Propose une approche particulièrement élégante ou rapide.
3. **Piège classique** : Quel est le piège que même les bons élèves manquent ?`,

    activity: `Transforme cette note brute en une **Activité d'approche / Exercice de synthèse** prête pour la classe :
1. **Objectif didactique** (1 ligne)
2. **Situation de départ** courte et motivante
3. **3 à 4 questions progressives** (de l'observation à la généralisation)
4. **Éléments de correction synthétique**`,
  };

  const userPrompt = `${modePrompts[mode] || modePrompts.feynman}

---
Titre : ${card.title || 'Sans titre'}
Type : ${getKindMeta(card.kind).label}
Niveau : ${card.level || 'Non précisé'}
Contenu :
${card.content || '(vide)'}`;

  const text = await callSelfLearningAI({
    systemPrompt: BRAIN_AI_SYSTEM,
    userPrompt,
    temperature: 0.4,
    maxOutputTokens: 4096,
  });

  const labelMap = {
    feynman: 'Miroir de Feynman',
    deepen: 'Approfondissement Mathématique',
    activity: 'Activité / Exercice Généré',
  };

  return {
    id: `ins_${Date.now().toString(36)}`,
    mode,
    label: labelMap[mode] || 'Analyse IA',
    content: text.trim(),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Extrait une photo de tableau / brouillon papier en carte structurée LaTeX via Gemini Vision.
 */
export async function extractBrainCardFromImage(dataUrl) {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error("Format d'image invalide.");
  const [, mimeType, base64Data] = match;

  const raw = await callSelfLearningAI({
    systemPrompt: `Tu es un assistant mathématique expert en OCR manuscrit et tableaux de classe.
Réponds UNIQUEMENT en JSON valide (sans markdown autour) au format :
{"title":"...","kind":"idea|astuce|erreur|lecture|exercice","content":"...avec formules LaTeX $...$...","tags":["Tag1","Tag2"]}`,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: "Extrais fidèlement ce brouillon / tableau mathématique en une note structurée claire avec formules LaTeX propres ($...$ et $$...$$). Propose un titre court, le type le plus adapté et 2 à 4 tags pertinents.",
          },
          { inlineData: { mimeType, data: base64Data } },
        ],
      },
    ],
    temperature: 0.2,
    maxOutputTokens: 4096,
    responseMimeType: 'application/json',
  });

  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  return {
    title: parsed.title || 'Note capturée depuis image',
    kind: BRAIN_CARD_KINDS.some((k) => k.id === parsed.kind) ? parsed.kind : 'idea',
    content: parsed.content || '',
    tags: Array.isArray(parsed.tags) ? parsed.tags : [],
  };
}

// ─── Bridge: Convert Brain Cards -> Real Platform Lesson ─────────────────────

export async function convertBrainCardsToLesson(
  cards,
  { title = '', level = '2bac_pc', docType = 'exercises', profName = '', profPhone = '' } = {}
) {
  const list = Array.isArray(cards) ? cards.filter(Boolean) : [];
  if (list.length === 0) throw new Error('Sélectionnez au moins une carte.');

  const finalTitle =
    title.trim() ||
    (list.length === 1 ? list[0].title || 'Nouvelle fiche depuis l’Atelier' : `Atelier : ${list[0].title || 'Compilation d’idées'}`);

  const sections = list.map((c, idx) => {
    const kindMeta = getKindMeta(c.kind);
    const aiText = (c.aiInsights || [])
      .map((ins) => `**${ins.label}**\n${ins.content}`)
      .join('\n\n');
    const secType =
      c.kind === 'exercice'
        ? 'exercise'
        : c.kind === 'astuce'
          ? 'technique'
          : c.kind === 'erreur'
            ? 'remark'
            : 'content';
    return {
      id: `sec-brain-${idx + 1}-${Date.now().toString(36)}`,
      type: secType,
      section_header: idx === 0 ? `${kindMeta.icon} ${kindMeta.label}` : '',
      title: c.title || `Note ${idx + 1}`,
      content: c.content || '',
      solution: aiText,
      items: [],
      content_layout: '1col',
    };
  });

  const created = await addLesson({
    title: finalTitle,
    subject: 'Mathématiques',
    level: level || list[0]?.level || '2bac_pc',
    docType,
    teacher: profName || '',
    phone: profPhone || '',
    isActive: true,
    content: {
      level: level || list[0]?.level || '2bac_pc',
      doc_type: docType,
      header: {
        fiche_title: finalTitle,
        subject: 'Mathématiques',
        teacher: profName || '',
        phone: profPhone || '',
      },
      sections,
    },
  });

  const newId = created?.id || created?.lesson?.id || '';
  if (newId) {
    await Promise.all(
      list.map((c) => updateBrainItem(c.id, { convertedLessonId: newId, status: 'published' }).catch(() => {}))
    );
  }
  return { lessonId: newId, lesson: created };
}
