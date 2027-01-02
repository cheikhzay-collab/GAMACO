// src/components/QrStudioTab.jsx
// Centre d'administration moderne des QR Codes intelligents (QR Studio & Liens dynamiques)

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  QrCode, Link2, Lock, Unlock, Clock, KeyRound, Eye, Copy, Download,
  Trash2, Plus, Sparkles, RefreshCw, Sliders, Palette, Printer, CheckCircle2,
  AlertTriangle, Search, ExternalLink, Wand2, Layers, BarChart3, HelpCircle,
  Loader2, ShieldCheck, ShieldAlert, Check, Globe, ChevronDown, ChevronRight
} from 'lucide-react';
import {
  QR_COLOR_PRESETS,
  QR_FRAME_PRESETS,
  QR_DOC_TYPE_META,
  getDefaultQrSettings,
  mergeQrSettings,
  normalizeQrDocType,
  getQrContrastRatio,
  resolvePublicQrOrigin,
  buildShortQrCode,
  generateStyledQrDataUrl,
  generateStyledQrSvg
} from '../utils/qrEngine';
import {
  getAdminQrLinks,
  upsertAdminQrLink,
  syncAllDocumentsQrLinks,
  updateAdminQrLink,
  deleteAdminQrLink,
  lockLessonQrLinks,
  saveQrSettingsConfig,
  migrateLegacyQrUrls
} from '../services/qrService';
import { getAllLessons } from '../services/lessonService';
import { openHtmlPrintWindow } from '../utils/levelHelpers';

const MODE_META = {
  active: { label: 'Actif', color: '#10b981', bg: 'rgba(16, 185, 129, 0.14)', icon: Unlock },
  locked: { label: 'Verrouillé (Devoir)', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.14)', icon: Lock },
  scheduled: { label: 'Ouverture planifiée', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', icon: Clock },
  pin: { label: 'Protégé par PIN', color: '#6366f1', bg: 'rgba(99, 102, 241, 0.14)', icon: KeyRound }
};

const DEST_OPTIONS = [
  { id: 'solution', label: 'Micro-Solveur / Corrigé (3 étapes)' },
  { id: 'lesson', label: 'Fiche / Cours interactif' },
  { id: 'whatsapp', label: 'WhatsApp Professeur (Pré-rempli)' },
  { id: 'video', label: 'Vidéo Explication (YouTube / Drive)' },
  { id: 'url', label: 'URL Externe personnalisée' }
];

const downloadBlob = (content, filename, mimeType) => {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function QrStudioTab() {
  const [subTab, setSubTab] = useState('links'); // links | routing | studio | custom
  const [loading, setLoading] = useState(true);
  const [links, setLinks] = useState([]);
  const [settings, setSettings] = useState(() => getDefaultQrSettings());
  const [lessons, setLessons] = useState([]);
  const [toast, setToast] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [syncingDocs, setSyncingDocs] = useState(false);

  // Filters & Inline Link Editor
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('all');
  const [editingLink, setEditingLink] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState({});
  const [groupActionLessonId, setGroupActionLessonId] = useState(null);
  const [groupConfig, setGroupConfig] = useState(null); // { lessonId, mode, unlockAt, pinCode, title, docType, level }
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    shortCode: '',
    title: '',
    docType: 'exercises',
    lessonId: '',
    questionRef: '',
    destinationType: 'solution',
    targetUrl: '',
    mode: 'active',
    unlockAt: '',
    pinCode: ''
  });
  const [bulkLessonId, setBulkLessonId] = useState('');
  const [bulkIncludeQuestions, setBulkIncludeQuestions] = useState(true);
  const [bulkGenerating, setBulkGenerating] = useState(false);

  // Live Studio Preview
  const [studioPreviewUrl, setStudioPreviewUrl] = useState('');

  // Custom Sticker Maker
  const [customQr, setCustomQr] = useState({
    label: 'Groupe WhatsApp 2Bac PC',
    caption: 'REJOINDRE',
    url: 'https://lconq.com/',
    trackShortLink: true,
    shortCode: 'grp-2bac',
    copies: 12,
    previewDataUrl: ''
  });

  const showNotice = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 3800);
  }, []);

  const loadWorkspace = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const [qrRes, lessonsList] = await Promise.all([
        getAdminQrLinks({ forceRefresh: force }),
        getAllLessons().catch(() => [])
      ]);
      setLinks(Array.isArray(qrRes?.links) ? qrRes.links : []);
      if (qrRes?.settings) setSettings(mergeQrSettings(qrRes.settings));
      setLessons(Array.isArray(lessonsList) ? lessonsList : []);
    } catch (err) {
      showNotice(err.message || 'Impossible de charger QR Studio');
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    loadWorkspace(false);
  }, [loadWorkspace]);

  // Update Studio live QR preview whenever style changes
  useEffect(() => {
    let active = true;
    const origin = resolvePublicQrOrigin(settings);
    generateStyledQrDataUrl(`${origin}/q/demo-2bac`, {
      qrSettings: settings,
      width: 220,
      allowFrame: true
    })
      .then(url => { if (active) setStudioPreviewUrl(url); })
      .catch(() => { if (active) setStudioPreviewUrl(''); });
    return () => { active = false; };
  }, [settings]);

  // Update Custom Sticker live preview
  useEffect(() => {
    let active = true;
    const origin = resolvePublicQrOrigin(settings);
    const payload = customQr.trackShortLink && customQr.shortCode.trim()
      ? `${origin}/q/${customQr.shortCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`
      : (customQr.url || origin);
    generateStyledQrDataUrl(payload, {
      qrSettings: settings,
      width: 220,
      allowFrame: Boolean(customQr.caption),
      showFrame: Boolean(customQr.caption),
      frameText: customQr.caption
    })
      .then(url => { if (active) setCustomQr(prev => ({ ...prev, previewDataUrl: url })); })
      .catch(() => { });
    return () => { active = false; };
  }, [customQr.url, customQr.trackShortLink, customQr.shortCode, customQr.caption, settings]);

  const contrastRatio = useMemo(
    () => getQrContrastRatio(settings.style?.darkColor || '#0f172a', settings.style?.lightColor || '#ffffff'),
    [settings.style?.darkColor, settings.style?.lightColor]
  );

  const filteredLinks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return links.filter(l => {
      if (filterMode !== 'all' && l.mode !== filterMode) return false;
      if (!q) return true;
      return (
        String(l.title || '').toLowerCase().includes(q) ||
        String(l.shortCode || '').toLowerCase().includes(q) ||
        String(l.level || '').toLowerCase().includes(q) ||
        String(l.targetUrl || '').toLowerCase().includes(q)
      );
    });
  }, [links, searchTerm, filterMode]);

  const stats = useMemo(() => ({
    totalLinks: links.filter(l => l.isActive !== false).length,
    totalScans: links.reduce((sum, l) => sum + Number(l.scanCount || 0), 0),
    totalConfused: links.reduce((sum, l) => sum + Number(l.confusedCount || 0), 0),
    totalBlocked: links.reduce((sum, l) => sum + Number(l.blockedScanCount || 0), 0),
    lockedCount: links.filter(l => l.mode === 'locked' || l.mode === 'scheduled' || l.mode === 'pin').length
  }), [links]);

  // Group multi-question exams & DEVOIR PRIME documents into unified collapsible Master Exam Cards
  const groupedItems = useMemo(() => {
    const byLesson = new Map();
    const standalone = [];
    for (const l of filteredLinks) {
      const lid = String(l.lessonId || '').trim();
      if (!lid) {
        standalone.push({ type: 'single', key: `s-${l.id}`, link: l });
        continue;
      }
      if (!byLesson.has(lid)) byLesson.set(lid, []);
      byLesson.get(lid).push(l);
    }

    const result = [];
    const emittedLessons = new Set();
    for (const l of filteredLinks) {
      const lid = String(l.lessonId || '').trim();
      if (!lid) {
        result.push({ type: 'single', key: `s-${l.id}`, link: l });
        continue;
      }
      if (emittedLessons.has(lid)) continue;
      emittedLessons.add(lid);
      const bucket = byLesson.get(lid) || [];
      const isDevoirPrimeGroup = bucket.some(x => String(x.docType || '').toLowerCase() === 'devoir_prime' || String(x.shortCode || '').toLowerCase().startsWith('dp-'));
      if (bucket.length > 1 || isDevoirPrimeGroup) {
        const rootLink = bucket.find(x => !String(x.questionRef || '').trim()) || null;
        const questionLinks = bucket
          .filter(x => String(x.questionRef || '').trim())
          .sort((a, b) => String(a.questionRef || '').localeCompare(String(b.questionRef || ''), undefined, { numeric: true }));
        const orderedLinks = rootLink ? [rootLink, ...questionLinks] : questionLinks;
        const first = rootLink || orderedLinks[0] || l;
        const cleanTitle = String(first.title || '').replace(/\s*·\s*Ex\d+.*$/i, '').trim() || first.shortCode;
        const totalScans = orderedLinks.reduce((s, x) => s + Number(x.scanCount || 0), 0);
        const totalBlocked = orderedLinks.reduce((s, x) => s + Number(x.blockedScanCount || 0), 0);
        const totalConfused = orderedLinks.reduce((s, x) => s + Number(x.confusedCount || 0), 0);
        const lockedChildrenCount = orderedLinks.filter(x => x.mode === 'locked' || x.mode === 'scheduled' || x.mode === 'pin').length;
        const effectiveMode = rootLink?.mode
          || (lockedChildrenCount === orderedLinks.length ? (orderedLinks[0]?.mode || 'locked') : (lockedChildrenCount > 0 ? 'locked' : 'active'));
        result.push({
          type: 'group',
          key: `g-${lid}`,
          lessonId: lid,
          title: cleanTitle,
          docType: first.docType || (isDevoirPrimeGroup ? 'devoir_prime' : 'exercises'),
          level: first.level || '',
          isDevoirPrimeGroup,
          rootLink,
          links: orderedLinks,
          questionCount: questionLinks.length,
          totalScans,
          totalBlocked,
          totalConfused,
          effectiveMode,
          unlockAt: rootLink?.unlockAt || orderedLinks.find(x => x.unlockAt)?.unlockAt || '',
          pinCode: rootLink?.pinCode || orderedLinks.find(x => x.pinCode)?.pinCode || '',
          hasMixedStates: lockedChildrenCount > 0 && lockedChildrenCount < orderedLinks.length,
        });
      } else if (bucket.length === 1) {
        result.push({ type: 'single', key: `s-${bucket[0].id}`, link: bucket[0] });
      }
    }
    return result;
  }, [filteredLinks]);

  const activeOrigin = resolvePublicQrOrigin(settings);

  const handleSyncAllDocuments = async () => {
    setSyncingDocs(true);
    try {
      const res = await syncAllDocumentsQrLinks();
      await loadWorkspace(true);
      const created = Number(res?.createdCount || 0);
      const totalDocs = Number(res?.totalDocuments || 0);
      showNotice(
        created > 0
          ? `✅ ${created} nouvelle(s) fiche(s) synchronisée(s) sur ${totalDocs} documents de la plateforme !`
          : `✅ Tous les ${totalDocs} documents de la plateforme sont déjà synchronisés !`
      );
    } catch (err) {
      showNotice(err.message || 'Erreur lors de la synchronisation des documents');
    } finally {
      setSyncingDocs(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const saved = await saveQrSettingsConfig(settings);
      setSettings(mergeQrSettings(saved));
      showNotice('✅ Configuration QR Studio enregistrée et synchronisée !');
    } catch (err) {
      showNotice(err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleQuickUpdateLink = async (link, patch) => {
    try {
      const updated = await updateAdminQrLink(link.id, patch);
      setLinks(prev => prev.map(x => (x.id === link.id ? updated : x)));
      setEditingLink(null);
      showNotice('✅ Lien QR mis à jour instantanément !');
    } catch (err) {
      showNotice(err.message);
    }
  };

  const handleLockLessonGroup = async (payload) => {
    if (!payload?.lessonId) return;
    if (payload.mode === 'scheduled' && !payload.unlockAt) {
      showNotice('⚠️ Veuillez choisir une date/heure d’ouverture planifiée.');
      return;
    }
    if (payload.mode === 'pin' && !String(payload.pinCode || '').trim()) {
      showNotice('⚠️ Veuillez saisir un code PIN.');
      return;
    }
    setGroupActionLessonId(payload.lessonId);
    try {
      const res = await lockLessonQrLinks(payload);
      if (Array.isArray(res?.links)) {
        const updatedMap = new Map(res.links.map(l => [l.id, l]));
        setLinks(prev => {
          const next = prev.map(x => (updatedMap.has(x.id) ? updatedMap.get(x.id) : x));
          const existingIds = new Set(next.map(x => x.id));
          for (const fresh of res.links) {
            if (!existingIds.has(fresh.id)) next.unshift(fresh);
          }
          return next;
        });
      } else {
        await loadWorkspace(true);
      }
      setGroupConfig(null);
      const labelMap = {
        locked: `🔒 Tout le devoir "${payload.title}" est verrouillé (${res?.updatedCount || 0} QR synchronisés).`,
        scheduled: `⏰ Ouverture planifiée activée sur tout le devoir "${payload.title}".`,
        pin: `🔑 Code PIN appliqué à tous les QR de "${payload.title}".`,
        active: `🔓 Tous les corrigés de "${payload.title}" sont maintenant ouverts.`
      };
      showNotice(labelMap[payload.mode] || '✅ Verrou maître mis à jour !');
    } catch (err) {
      showNotice(err.message || 'Erreur lors de la mise à jour du verrou maître.');
    } finally {
      setGroupActionLessonId(null);
    }
  };

  const handleCreateSingleLink = async (e) => {
    e.preventDefault();
    try {
      const matchedLesson = lessons.find(l => l.id === newForm.lessonId);
      const res = await upsertAdminQrLink({
        ...newForm,
        title: newForm.title.trim() || matchedLesson?.title || newForm.shortCode || 'Lien QR',
        level: matchedLesson?.level || '',
        docType: matchedLesson?.docType || newForm.docType
      });
      if (res?.link) {
        setLinks(prev => [res.link, ...prev.filter(x => x.id !== res.link.id)]);
      }
      setShowNewModal(false);
      setNewForm({
        shortCode: '', title: '', docType: 'exercises', lessonId: '', questionRef: '',
        destinationType: 'solution', targetUrl: '', mode: 'active', unlockAt: '', pinCode: ''
      });
      showNotice('✨ Nouveau lien QR intelligent créé !');
    } catch (err) {
      showNotice(err.message);
    }
  };

  const handleBulkGenerateForLesson = async () => {
    const lesson = lessons.find(l => l.id === bulkLessonId);
    if (!lesson) return;
    setBulkGenerating(true);
    try {
      const rawDocType = lesson.docType || lesson.doc_type || 'exercises';
      const docType = normalizeQrDocType(rawDocType);
      const defaultBatchMode = (docType === 'devoir_prime' && settings.lockDevoirPrimeByDefault !== false)
        ? 'locked'
        : 'active';
      const batch = [{
        shortCode: buildShortQrCode({ docType, lessonId: lesson.id }),
        title: lesson.title || 'Document',
        docType,
        level: lesson.level || '',
        lessonId: lesson.id,
        questionRef: '',
        destinationType: settings.routingRules?.[docType] === 'disabled'
          ? 'solution'
          : (settings.routingRules?.[docType] || 'solution'),
        mode: defaultBatchMode
      }];

      if (bulkIncludeQuestions) {
        const dpExs = Array.isArray(lesson.content?.devoir_prime_exercises) ? lesson.content.devoir_prime_exercises : [];
        const secs = Array.isArray(lesson.content?.sections) ? lesson.content.sections : [];
        if (dpExs.length > 0) {
          dpExs.forEach((ex, eIdx) => {
            (ex.questions || []).forEach((q, qIdx) => {
              batch.push({
                shortCode: buildShortQrCode({ docType, lessonId: lesson.id, exIdx: eIdx, qIdx }),
                title: `${lesson.title} · Ex${eIdx + 1} Q${q.number || qIdx + 1}`,
                docType,
                level: lesson.level || '',
                lessonId: lesson.id,
                questionRef: `ex${eIdx + 1}_q${qIdx + 1}`,
                destinationType: 'solution',
                mode: defaultBatchMode
              });
            });
          });
        } else {
          secs.forEach((sec, sIdx) => {
            batch.push({
              shortCode: buildShortQrCode({ docType, lessonId: lesson.id, exIdx: sIdx }),
              title: `${lesson.title} · ${sec.title || `Ex ${sIdx + 1}`}`,
              docType,
              level: lesson.level || '',
              lessonId: lesson.id,
              questionRef: `ex${sIdx + 1}`,
              destinationType: 'solution',
              mode: defaultBatchMode
            });
          });
        }
      }

      await upsertAdminQrLink({ batch });
      if (defaultBatchMode === 'locked') {
        await lockLessonQrLinks({
          lessonId: lesson.id,
          mode: 'locked',
          title: lesson.title || 'Devoir',
          docType,
          level: lesson.level || ''
        }).catch(() => {});
      }
      await loadWorkspace(true);
      setBulkLessonId('');
      showNotice(
        defaultBatchMode === 'locked'
          ? `🔒 ${batch.length} lien(s) QR générés et verrouillés par défaut pour "${lesson.title}" !`
          : `⚡ ${batch.length} lien(s) QR intelligents générés pour "${lesson.title}" !`
      );
    } catch (err) {
      showNotice(err.message);
    } finally {
      setBulkGenerating(false);
    }
  };

  const handleDownloadLinkAsset = async (link, format = 'png') => {
    const url = `${activeOrigin}/q/${link.shortCode}`;
    if (format === 'svg') {
      const svg = await generateStyledQrSvg(url, { qrSettings: settings, width: 320 });
      downloadBlob(svg, `qr-${link.shortCode}.svg`, 'image/svg+xml');
      return;
    }
    const pngUrl = await generateStyledQrDataUrl(url, { qrSettings: settings, width: 360, allowFrame: true });
    const res = await fetch(pngUrl);
    const blob = await res.blob();
    downloadBlob(blob, `qr-${link.shortCode}.png`, 'image/png');
  };

  const handleMigrateLegacy = async () => {
    setMigrating(true);
    try {
      const res = await migrateLegacyQrUrls();
      await loadWorkspace(true);
      showNotice(`🌐 Migration vers https://lconq.com terminée (${res.updatedCount || 0} liens actualisés).`);
    } catch (err) {
      showNotice(err.message);
    } finally {
      setMigrating(false);
    }
  };

  const handlePrintStickerSheet = async () => {
    const origin = activeOrigin;
    let finalPayload = customQr.url || origin;
    if (customQr.trackShortLink && customQr.shortCode.trim()) {
      const slug = customQr.shortCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
      finalPayload = `${origin}/q/${slug}`;
      try {
        await upsertAdminQrLink({
          shortCode: slug,
          title: customQr.label || slug,
          docType: 'custom',
          destinationType: 'url',
          targetUrl: customQr.url || origin,
          mode: 'active'
        });
        loadWorkspace(true);
      } catch { /* ignore */ }
    }
    const imgUrl = await generateStyledQrDataUrl(finalPayload, {
      qrSettings: settings,
      width: 240,
      allowFrame: Boolean(customQr.caption),
      showFrame: Boolean(customQr.caption),
      frameText: customQr.caption
    });
    const count = Math.max(1, Math.min(24, Number(customQr.copies) || 12));
    const cards = Array.from({ length: count }, () => `
      <div class="sticker">
        <img src="${imgUrl}" alt="QR" />
        <div class="lbl">${(customQr.label || '').replace(/</g, '&lt;')}</div>
        <div class="sub">${finalPayload.replace(/^https?:\/\//, '')}</div>
      </div>
    `).join('');

    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8" /><title>Planche QR — ${customQr.label}</title>
      <style>
        @page { size: A4; margin: 10mm; }
        body { font-family: system-ui, -apple-system, sans-serif; margin: 0; color: #0f172a; }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; }
        .sticker { border: 1px dashed #cbd5e1; border-radius: 10px; padding: 8px; text-align: center; page-break-inside: avoid; }
        .sticker img { width: 120px; height: auto; display: block; margin: 0 auto 6px; }
        .lbl { font-size: 11px; font-weight: 800; line-height: 1.25; }
        .sub { font-size: 9px; color: #475569; margin-top: 2px; word-break: break-all; }
      </style></head><body><div class="grid">${cards}</div></body></html>`;
    openHtmlPrintWindow(html, { autoPrint: true });
  };

  const SUB_TABS = [
    { id: 'links', label: 'Liens intelligents & Analytics', icon: BarChart3 },
    { id: 'routing', label: 'Règles de routage', icon: Layers },
    { id: 'studio', label: 'Studio Visuel QR', icon: Palette },
    { id: 'custom', label: 'Créateur & Planche A4', icon: Printer }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header Banner */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem',
        padding: '1.15rem 1.35rem', borderRadius: '18px',
        background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12), rgba(16, 185, 129, 0.08))',
        border: '1px solid rgba(99, 102, 241, 0.22)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{
            width: '44px', height: '44px', borderRadius: '13px',
            background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 8px 20px -6px rgba(99, 102, 241, 0.5)'
          }}>
            <QrCode size={22} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 850, color: 'var(--text-main)' }}>
              QR Studio &amp; Liens Intelligents ({activeOrigin.replace(/^https?:\/\//, '')})
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Imprimez une fois, mettez à jour la destination, verrouillez pendant un devoir ou suivez les scans à tout moment.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={syncingDocs}
            onClick={handleSyncAllDocuments}
            className="btn-outline"
            style={{
              padding: '0.45rem 0.85rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 700,
              display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
              borderColor: 'rgba(16, 185, 129, 0.45)', color: '#059669'
            }}
            title="Créer automatiquement un lien QR intelligent pour chaque document de la plateforme qui n'en a pas encore"
          >
            {syncingDocs ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            <span>{syncingDocs ? 'Synchronisation...' : `Synchroniser les fiches (${lessons.length})`}</span>
          </button>
          <button
            type="button"
            onClick={() => loadWorkspace(true)}
            className="btn-outline"
            style={{ padding: '0.45rem 0.85rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Actualiser</span>
          </button>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="btn"
            style={{ padding: '0.48rem 0.95rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Plus size={15} />
            <span>Nouveau lien QR</span>
          </button>
        </div>
      </div>

      {toast && (
        <div style={{
          padding: '0.7rem 1rem', borderRadius: '12px',
          background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)',
          color: '#10b981', fontWeight: 700, fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.5rem'
        }}>
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
        {[
          { label: 'Liens actifs', val: stats.totalLinks, icon: Link2, color: '#6366f1' },
          { label: 'Scans totaux', val: stats.totalScans, icon: Eye, color: '#10b981' },
          { label: 'Devoirs verrouillés / planifiés', val: stats.lockedCount, icon: Lock, color: '#f59e0b' },
          { label: 'Tentatives bloquées (Anti-triche)', val: stats.totalBlocked, icon: ShieldAlert, color: '#dc2626' },
          { label: 'Demandes d’aide', val: stats.totalConfused, icon: HelpCircle, color: '#ec4899' }
        ].map((k) => (
          <div key={k.label} style={{
            padding: '0.9rem 1rem', borderRadius: '14px',
            background: 'var(--bg-glass)', border: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', gap: '0.75rem'
          }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: `${k.color}18`, color: k.color,
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <k.icon size={18} />
            </div>
            <div>
              <div style={{ fontSize: '1.25rem', fontWeight: 850, lineHeight: 1.1, color: 'var(--text-main)' }}>{k.val}</div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: '0.15rem' }}>{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Sub-Navigation Pills */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {SUB_TABS.map(st => {
          const active = subTab === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setSubTab(st.id)}
              style={{
                border: active ? '1px solid var(--violet)' : '1px solid var(--border)',
                background: active ? 'var(--violet-soft)' : 'var(--bg-glass)',
                color: active ? 'var(--violet)' : 'var(--text-muted)',
                borderRadius: '11px', padding: '0.5rem 0.9rem',
                fontSize: '0.8rem', fontWeight: 750, cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', gap: '0.45rem'
              }}
            >
              <st.icon size={15} />
              <span>{st.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── SUBTAB 1: SMART LINKS & ANALYTICS ── */}
      {subTab === 'links' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Quick Bulk Generator Bar */}
          <div style={{
            padding: '1rem 1.15rem', borderRadius: '16px',
            background: 'var(--bg-glass)', border: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 260px' }}>
              <Wand2 size={17} style={{ color: 'var(--violet)', flexShrink: 0 }} />
              <select
                className="input-control"
                value={bulkLessonId}
                onChange={(e) => setBulkLessonId(e.target.value)}
                style={{ flex: 1, minWidth: '210px', borderRadius: '10px', padding: '0.48rem 0.7rem', fontSize: '0.8rem' }}
              >
                <option value="">⚡ Générer automatiquement les QR d’une ressource...</option>
                {lessons.map(l => (
                  <option key={l.id} value={l.id}>{l.title} ({l.docType || 'course'})</option>
                ))}
              </select>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', fontWeight: 650, color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={bulkIncludeQuestions} onChange={e => setBulkIncludeQuestions(e.target.checked)} />
              <span>Inclure un QR par exercice/question</span>
            </label>
            <button
              type="button"
              disabled={!bulkLessonId || bulkGenerating}
              onClick={handleBulkGenerateForLesson}
              className="btn"
              style={{ padding: '0.46rem 0.95rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 750 }}
            >
              {bulkGenerating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Générer le lot</span>
            </button>
          </div>

          {/* Search + Mode Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input-control"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Rechercher par titre, slug (/q/...), niveau ou URL..."
                style={{ width: '100%', padding: '0.5rem 0.85rem 0.5rem 2.2rem', borderRadius: '11px', fontSize: '0.82rem' }}
              />
            </div>
            {['all', 'active', 'locked', 'scheduled', 'pin'].map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setFilterMode(m)}
                style={{
                  border: '1px solid var(--border)',
                  background: filterMode === m ? 'var(--violet-soft)' : 'var(--bg-glass)',
                  color: filterMode === m ? 'var(--violet)' : 'var(--text-muted)',
                  borderRadius: '9px', padding: '0.42rem 0.72rem', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer'
                }}
              >
                {m === 'all' ? 'Tous' : MODE_META[m]?.label}
              </button>
            ))}
          </div>

          {/* Links List (Grouped Master Exam Cards + Standalone Links) */}
          {groupedItems.length === 0 ? (
            <div style={{
              padding: '2.25rem 1rem', textAlign: 'center', borderRadius: '16px',
              border: '1px dashed var(--border)', color: 'var(--text-muted)'
            }}>
              <QrCode size={34} style={{ opacity: 0.4, margin: '0 auto 0.65rem' }} />
              <div style={{ fontWeight: 750, color: 'var(--text-main)' }}>Aucun lien QR enregistré pour l’instant</div>
              <p style={{ fontSize: '0.8rem', margin: '0.35rem 0 0' }}>
                Sélectionnez un cours ci-dessus ou cliquez sur « Nouveau lien QR » pour créer votre premier QR dynamique.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {groupedItems.map(item => {
                const renderLinkRow = (link, nested = false) => {
                  const modeInfo = MODE_META[link.mode] || MODE_META.active;
                  const ModeIcon = modeInfo.icon;
                  const shortUrl = `${activeOrigin}/q/${link.shortCode}`;
                  const isEditing = editingLink?.id === link.id;
                  return (
                    <div key={link.id} style={{
                      padding: nested ? '0.72rem 0.9rem' : '0.9rem 1.05rem',
                      borderRadius: nested ? '11px' : '14px',
                      background: nested ? 'var(--surface-1)' : 'var(--bg-glass)',
                      border: '1px solid var(--border)',
                      display: 'flex', flexDirection: 'column', gap: '0.65rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.7rem' }}>
                        <div style={{ minWidth: '210px', flex: '1 1 260px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.22rem' }}>
                            <span style={{
                              fontSize: '0.69rem', fontWeight: 800, padding: '0.16rem 0.48rem', borderRadius: '6px',
                              background: modeInfo.bg, color: modeInfo.color, display: 'inline-flex', alignItems: 'center', gap: '0.25rem'
                            }}>
                              <ModeIcon size={11} />
                              <span>{modeInfo.label}</span>
                            </span>
                            <span style={{ fontSize: '0.69rem', fontWeight: 750, padding: '0.15rem 0.48rem', borderRadius: '6px', background: 'var(--surface-2)', color: 'var(--text-muted)' }}>
                              {link.destinationType}
                            </span>
                            {link.questionRef ? (
                              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--violet)' }}>
                                #{link.questionRef}
                              </span>
                            ) : nested ? (
                              <span style={{ fontSize: '0.69rem', fontWeight: 800, color: '#059669' }}>
                                ★ QR Principal
                              </span>
                            ) : null}
                          </div>
                          <div style={{ fontWeight: 800, fontSize: nested ? '0.84rem' : '0.9rem', color: 'var(--text-main)' }}>
                            {link.title || link.shortCode}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.18rem', display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                            <code style={{ color: 'var(--violet)', fontWeight: 700 }}>{shortUrl}</code>
                            <span>👁️ {link.scanCount || 0} scans</span>
                            {Number(link.blockedScanCount || 0) > 0 && (
                              <span style={{ color: '#dc2626', fontWeight: 800 }}>🛡️ {link.blockedScanCount} bloqués</span>
                            )}
                            {Number(link.confusedCount || 0) > 0 && (
                              <span style={{ color: '#ec4899', fontWeight: 700 }}>❓ {link.confusedCount} aides</span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => handleQuickUpdateLink(link, { mode: link.mode === 'locked' ? 'active' : 'locked' })}
                            className="btn-outline"
                            title={link.mode === 'locked' ? 'Déverrouiller ce QR' : 'Verrouiller ce QR'}
                            style={{ padding: '0.34rem 0.6rem', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.28rem' }}
                          >
                            {link.mode === 'locked' ? <Unlock size={13} /> : <Lock size={13} />}
                            <span>{link.mode === 'locked' ? 'Ouvrir' : 'Verrouiller'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLink(isEditing ? null : { ...link })}
                            className="btn-outline"
                            style={{ padding: '0.34rem 0.6rem', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 700 }}
                          >
                            {isEditing ? 'Fermer' : 'Configurer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => { navigator.clipboard.writeText(shortUrl); showNotice('📋 Lien court copié !'); }}
                            className="btn-outline"
                            title="Copier le lien"
                            style={{ padding: '0.34rem 0.52rem', borderRadius: '8px' }}
                          >
                            <Copy size={13} />
                          </button>
                          <a
                            href={`/q/${link.shortCode}?preview=1&noCount=1`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-outline"
                            title="Prévisualiser"
                            style={{ padding: '0.34rem 0.52rem', borderRadius: '8px', display: 'inline-flex', alignItems: 'center' }}
                          >
                            <ExternalLink size={13} />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDownloadLinkAsset(link, 'png')}
                            className="btn-outline"
                            title="Télécharger PNG"
                            style={{ padding: '0.34rem 0.56rem', borderRadius: '8px', fontSize: '0.71rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                          >
                            <Download size={13} />
                            <span>PNG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadLinkAsset(link, 'svg')}
                            className="btn-outline"
                            title="Télécharger SVG"
                            style={{ padding: '0.34rem 0.56rem', borderRadius: '8px', fontSize: '0.71rem', fontWeight: 700 }}
                          >
                            SVG
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteAdminQrLink(link.id);
                              setLinks(prev => prev.filter(x => x.id !== link.id));
                              showNotice('🗑️ Lien QR supprimé.');
                            }}
                            style={{ border: 'none', background: 'rgba(239,68,68,0.12)', color: '#ef4444', borderRadius: '8px', padding: '0.36rem 0.52rem', cursor: 'pointer' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div style={{
                          paddingTop: '0.75rem', borderTop: '1px solid var(--border)',
                          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.65rem'
                        }}>
                          <div>
                            <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>Mode d’accès</label>
                            <select
                              className="input-control"
                              value={editingLink.mode}
                              onChange={e => setEditingLink(prev => ({ ...prev, mode: e.target.value }))}
                              style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }}
                            >
                              {Object.entries(MODE_META).map(([k, v]) => (
                                <option key={k} value={k}>{v.label}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>Destination</label>
                            <select
                              className="input-control"
                              value={editingLink.destinationType}
                              onChange={e => setEditingLink(prev => ({ ...prev, destinationType: e.target.value }))}
                              style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }}
                            >
                              {DEST_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                            </select>
                          </div>
                          {editingLink.mode === 'scheduled' && (
                            <div>
                              <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>Date/Heure d’ouverture</label>
                              <input
                                type="datetime-local"
                                className="input-control"
                                value={editingLink.unlockAt ? editingLink.unlockAt.slice(0, 16) : ''}
                                onChange={e => setEditingLink(prev => ({ ...prev, unlockAt: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                                style={{ width: '100%', padding: '0.38rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }}
                              />
                            </div>
                          )}
                          {editingLink.mode === 'pin' && (
                            <div>
                              <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>Code PIN (4 chiffres)</label>
                              <input
                                type="text"
                                className="input-control"
                                value={editingLink.pinCode || ''}
                                onChange={e => setEditingLink(prev => ({ ...prev, pinCode: e.target.value }))}
                                placeholder="Ex: 2026"
                                style={{ width: '100%', padding: '0.4rem 0.6rem', borderRadius: '8px', fontSize: '0.78rem' }}
                              />
                            </div>
                          )}
                          {['url', 'video', 'whatsapp'].includes(editingLink.destinationType) && (
                            <div style={{ gridColumn: '1 / -1' }}>
                              <label style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>URL cible personnalisée</label>
                              <input
                                type="url"
                                className="input-control"
                                value={editingLink.targetUrl || ''}
                                onChange={e => setEditingLink(prev => ({ ...prev, targetUrl: e.target.value }))}
                                placeholder="https://youtube.com/... ou https://lconq.com/..."
                                style={{ width: '100%', padding: '0.4rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }}
                              />
                            </div>
                          )}
                          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                            <button type="button" onClick={() => setEditingLink(null)} className="btn-outline" style={{ padding: '0.4rem 0.85rem', borderRadius: '8px', fontSize: '0.76rem' }}>
                              Annuler
                            </button>
                            <button type="button" onClick={() => handleQuickUpdateLink(link, editingLink)} className="btn" style={{ padding: '0.4rem 0.95rem', borderRadius: '8px', fontSize: '0.76rem' }}>
                              <Check size={14} />
                              <span>Enregistrer</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                };

                if (item.type === 'single') {
                  return renderLinkRow(item.link, false);
                }

                const gModeInfo = MODE_META[item.effectiveMode] || MODE_META.locked;
                const GModeIcon = gModeInfo.icon;
                const isExpanded = Boolean(expandedGroups[item.lessonId]);
                const isBusy = groupActionLessonId === item.lessonId;
                const isConfiguring = groupConfig?.lessonId === item.lessonId;

                return (
                  <div
                    key={item.key}
                    style={{
                      borderRadius: '16px',
                      background: 'var(--bg-glass)',
                      border: item.effectiveMode === 'locked'
                        ? '1.5px solid rgba(239, 68, 68, 0.35)'
                        : item.effectiveMode === 'scheduled'
                          ? '1.5px solid rgba(245, 158, 11, 0.38)'
                          : item.effectiveMode === 'pin'
                            ? '1.5px solid rgba(99, 102, 241, 0.38)'
                            : '1.5px solid rgba(16, 185, 129, 0.32)',
                      overflow: 'hidden',
                    }}
                  >
                    {/* Master Exam / Document Header */}
                    <div style={{
                      padding: '0.95rem 1.1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                    }}>
                      <div style={{ minWidth: '230px', flex: '1 1 300px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                          {item.isDevoirPrimeGroup && (
                            <span style={{
                              fontSize: '0.68rem', fontWeight: 900, padding: '0.16rem 0.52rem', borderRadius: '99px',
                              background: 'linear-gradient(135deg, #f59e0b, #d97706)', color: '#fff', letterSpacing: '0.3px'
                            }}>
                              ⭐ DEVOIR PRIME
                            </span>
                          )}
                          <span style={{
                            fontSize: '0.71rem', fontWeight: 850, padding: '0.18rem 0.55rem', borderRadius: '6px',
                            background: gModeInfo.bg, color: gModeInfo.color,
                            display: 'inline-flex', alignItems: 'center', gap: '0.28rem'
                          }}>
                            <GModeIcon size={12} />
                            <span>{gModeInfo.label} (Tout le document)</span>
                          </span>
                          <span style={{
                            fontSize: '0.7rem', fontWeight: 800, padding: '0.16rem 0.52rem', borderRadius: '6px',
                            background: 'var(--violet-soft)', color: 'var(--violet)'
                          }}>
                            {item.links.length} QR {item.questionCount > 0 ? `(${item.questionCount} questions)` : ''}
                          </span>
                          {item.hasMixedStates && (
                            <span style={{
                              fontSize: '0.68rem', fontWeight: 800, padding: '0.16rem 0.48rem', borderRadius: '6px',
                              background: 'rgba(245, 158, 11, 0.16)', color: '#b45309'
                            }}>
                              ⚠️ États mixtes — cliquez Verrouiller tout pour unifier
                            </span>
                          )}
                        </div>
                        <div style={{ fontWeight: 850, fontSize: '0.96rem', color: 'var(--text-main)' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.22rem', display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
                          {item.level && <span style={{ fontWeight: 700 }}>{item.level}</span>}
                          <span>👁️ {item.totalScans} scans</span>
                          {item.totalBlocked > 0 && (
                            <span style={{
                              padding: '0.1rem 0.48rem', borderRadius: '99px',
                              background: 'rgba(220, 38, 38, 0.14)', color: '#dc2626', fontWeight: 850
                            }}>
                              🛡️ {item.totalBlocked} tentatives bloquées
                            </span>
                          )}
                          {item.totalConfused > 0 && (
                            <span style={{ color: '#ec4899', fontWeight: 750 }}>❓ {item.totalConfused} demandes d’aide</span>
                          )}
                        </div>
                      </div>

                      {/* Atomic Master Lock Controls */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {item.effectiveMode !== 'locked' || item.hasMixedStates ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLockLessonGroup({
                              lessonId: item.lessonId,
                              mode: 'locked',
                              title: item.title,
                              docType: item.docType,
                              level: item.level
                            })}
                            style={{
                              padding: '0.42rem 0.78rem', borderRadius: '9px', border: 'none',
                              background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff',
                              fontSize: '0.75rem', fontWeight: 800, cursor: isBusy ? 'wait' : 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: '0.32rem',
                              boxShadow: '0 3px 10px rgba(220, 38, 38, 0.25)'
                            }}
                          >
                            {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Lock size={13} />}
                            <span>Verrouiller tout</span>
                          </button>
                        ) : null}

                        {item.effectiveMode !== 'active' || item.hasMixedStates ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLockLessonGroup({
                              lessonId: item.lessonId,
                              mode: 'active',
                              title: item.title,
                              docType: item.docType,
                              level: item.level
                            })}
                            style={{
                              padding: '0.42rem 0.78rem', borderRadius: '9px', border: 'none',
                              background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff',
                              fontSize: '0.75rem', fontWeight: 800, cursor: isBusy ? 'wait' : 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: '0.32rem',
                              boxShadow: '0 3px 10px rgba(5, 150, 105, 0.25)'
                            }}
                          >
                            {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Unlock size={13} />}
                            <span>Ouvrir tout</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => setGroupConfig(isConfiguring ? null : {
                            lessonId: item.lessonId,
                            mode: item.effectiveMode === 'pin' ? 'pin' : 'scheduled',
                            unlockAt: item.unlockAt || '',
                            pinCode: item.pinCode || '',
                            title: item.title,
                            docType: item.docType,
                            level: item.level
                          })}
                          className="btn-outline"
                          style={{
                            padding: '0.4rem 0.7rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 750,
                            display: 'inline-flex', alignItems: 'center', gap: '0.3rem'
                          }}
                        >
                          <Clock size={13} />
                          <span>Planifier / PIN</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setExpandedGroups(prev => ({ ...prev, [item.lessonId]: !prev[item.lessonId] }))}
                          className="btn-outline"
                          style={{
                            padding: '0.4rem 0.72rem', borderRadius: '9px', fontSize: '0.74rem', fontWeight: 750,
                            display: 'inline-flex', alignItems: 'center', gap: '0.3rem'
                          }}
                        >
                          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          <span>{isExpanded ? 'Masquer les QR' : `Voir les ${item.links.length} QR`}</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Master Lock Scheduler / PIN Configuration */}
                    {isConfiguring && (
                      <div style={{
                        padding: '0.85rem 1.1rem',
                        borderTop: '1px solid var(--border)',
                        background: 'var(--surface-1)',
                        display: 'flex',
                        alignItems: 'flex-end',
                        flexWrap: 'wrap',
                        gap: '0.65rem'
                      }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                            Mode maître (tout le devoir)
                          </label>
                          <select
                            className="input-control"
                            value={groupConfig.mode}
                            onChange={e => setGroupConfig(prev => ({ ...prev, mode: e.target.value }))}
                            style={{ padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }}
                          >
                            <option value="scheduled">⏰ Ouverture planifiée (Date/Heure)</option>
                            <option value="pin">🔑 Protégé par code PIN</option>
                            <option value="locked">🔒 Verrouillé immédiatement</option>
                            <option value="active">🔓 Ouvert à tous</option>
                          </select>
                        </div>

                        {groupConfig.mode === 'scheduled' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                              Date &amp; heure d’ouverture automatique
                            </label>
                            <input
                              type="datetime-local"
                              className="input-control"
                              value={groupConfig.unlockAt ? new Date(new Date(groupConfig.unlockAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''}
                              onChange={e => setGroupConfig(prev => ({ ...prev, unlockAt: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                              style={{ padding: '0.4rem 0.65rem', borderRadius: '8px', fontSize: '0.78rem' }}
                            />
                          </div>
                        )}

                        {groupConfig.mode === 'pin' && (
                          <div>
                            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                              Code PIN unique du devoir
                            </label>
                            <input
                              type="text"
                              className="input-control"
                              value={groupConfig.pinCode || ''}
                              onChange={e => setGroupConfig(prev => ({ ...prev, pinCode: e.target.value }))}
                              placeholder="Ex: 2027"
                              style={{ width: '130px', padding: '0.42rem 0.65rem', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 800 }}
                            />
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '0.45rem', marginLeft: 'auto' }}>
                          <button type="button" onClick={() => setGroupConfig(null)} className="btn-outline" style={{ padding: '0.42rem 0.8rem', borderRadius: '8px', fontSize: '0.75rem' }}>
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLockLessonGroup(groupConfig)}
                            className="btn"
                            style={{ padding: '0.42rem 0.95rem', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800 }}
                          >
                            <Check size={14} />
                            <span>Appliquer à tous les QR</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Collapsible Individual Question QR List */}
                    {isExpanded && (
                      <div style={{
                        padding: '0.75rem 0.95rem 0.95rem',
                        borderTop: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        background: 'rgba(15, 23, 42, 0.02)',
                      }}>
                        {item.links.map(subLink => renderLinkRow(subLink, true))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── SUBTAB 2: ROUTING RULES ── */}
      {subTab === 'routing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ padding: '1.15rem', borderRadius: '16px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.76rem', fontWeight: 750, color: 'var(--text-main)', display: 'block', marginBottom: '0.3rem' }}>
                  Domaine officiel des QR Codes
                </label>
                <input
                  type="url"
                  className="input-control"
                  value={settings.baseDomain || ''}
                  onChange={e => setSettings(prev => ({ ...prev, baseDomain: e.target.value }))}
                  placeholder="https://lconq.com"
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '10px', fontSize: '0.82rem' }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', justifyContent: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.useSmartLinks)}
                    onChange={e => setSettings(prev => ({ ...prev, useSmartLinks: e.target.checked }))}
                  />
                  <span>
                    Activer les liens courts intelligents{' '}
                    <code style={{ fontSize: '0.74rem', padding: '0.1rem 0.35rem', borderRadius: '6px', background: 'var(--surface-2)', color: 'var(--violet)' }}>
                      {activeOrigin.replace(/^https?:\/\//, '')}/q/...
                    </code>
                  </span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={settings.progressiveReveal !== false}
                    onChange={e => setSettings(prev => ({ ...prev, progressiveReveal: e.target.checked }))}
                  />
                  <span>Révélation pédagogique en 3 étapes (Indice → Étape 1 → Corrigé)</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', fontWeight: 750, color: '#dc2626', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={settings.lockDevoirPrimeByDefault !== false}
                    onChange={e => setSettings(prev => ({ ...prev, lockDevoirPrimeByDefault: e.target.checked }))}
                  />
                  <span>🔒 Verrouiller automatiquement les DEVOIR PRIME par défaut (anti-triche avant l’épreuve)</span>
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.7rem', marginTop: '0.25rem' }}>
              {QR_DOC_TYPE_META.map(dt => (
                <div key={dt.id} style={{ padding: '0.85rem', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--surface-1)' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-main)' }}>{dt.label}</div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginBottom: '0.45rem' }}>{dt.desc}</div>
                  <select
                    className="input-control"
                    value={settings.routingRules?.[dt.id] || 'solution'}
                    onChange={e => setSettings(prev => ({
                      ...prev,
                      routingRules: { ...(prev.routingRules || {}), [dt.id]: e.target.value }
                    }))}
                    style={{ width: '100%', padding: '0.42rem 0.65rem', borderRadius: '9px', fontSize: '0.78rem' }}
                  >
                    <option value="solution">Micro-Solveur interactif (3 étapes)</option>
                    <option value="lesson">Fiche complète en ligne</option>
                    <option value="whatsapp">WhatsApp Professeur intelligent</option>
                    <option value="url">Site principal (lconq.com)</option>
                    <option value="disabled">Désactiver / Masquer le QR</option>
                  </select>
                </div>
              ))}
            </div>

            <div>
              <label style={{ fontSize: '0.76rem', fontWeight: 750, color: 'var(--text-main)', display: 'block', marginBottom: '0.3rem' }}>
                Modèle de message WhatsApp automatique (variables : {'{title}'}, {'{level}'})
              </label>
              <input
                type="text"
                className="input-control"
                value={settings.waMessageTemplate || ''}
                onChange={e => setSettings(prev => ({ ...prev, waMessageTemplate: e.target.value }))}
                style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '10px', fontSize: '0.8rem' }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                disabled={migrating}
                onClick={handleMigrateLegacy}
                className="btn-outline"
                style={{ padding: '0.48rem 0.9rem', borderRadius: '10px', fontSize: '0.77rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Globe size={14} />
                <span>{migrating ? 'Migration...' : 'Migrer anciens liens (lconq.ma) → lconq.com'}</span>
              </button>

              <button
                type="button"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                className="btn"
                style={{ padding: '0.5rem 1.25rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 750 }}
              >
                {savingSettings ? 'Enregistrement...' : 'Enregistrer les règles'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── SUBTAB 3: VISUAL QR DESIGNER ── */}
      {subTab === 'studio' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          <div style={{ padding: '1.15rem', borderRadius: '16px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div>
              <div style={{ fontSize: '0.82rem', fontWeight: 800, marginBottom: '0.45rem' }}>Palettes de marque</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
                {QR_COLOR_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSettings(prev => ({
                      ...prev,
                      style: { ...prev.style, preset: p.id, darkColor: p.dark, lightColor: p.light }
                    }))}
                    style={{
                      border: settings.style?.preset === p.id ? `2px solid ${p.dark}` : '1px solid var(--border)',
                      background: 'var(--surface-1)', borderRadius: '10px', padding: '0.5rem 0.65rem',
                      display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700
                    }}
                  >
                    <span style={{ width: '16px', height: '16px', borderRadius: '5px', background: p.dark, flexShrink: 0 }} />
                    <span style={{ color: 'var(--text-main)' }}>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Couleur Modules</label>
                <input
                  type="color"
                  value={settings.style?.darkColor || '#005086'}
                  onChange={e => setSettings(prev => ({ ...prev, style: { ...prev.style, preset: 'custom', darkColor: e.target.value } }))}
                  style={{ width: '100%', height: '36px', borderRadius: '8px', border: '1px solid var(--border)', cursor: 'pointer' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Couleur Fond</label>
                <input
                  type="color"
                  value={settings.style?.lightColor || '#ffffff'}
                  onChange={e => setSettings(prev => ({ ...prev, style: { ...prev.style, preset: 'custom', lightColor: e.target.value } }))}
                  style={{ width: '100%', height: '36px', borderRadius: '8px', border: '1px solid var(--border)', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div style={{
              padding: '0.55rem 0.75rem', borderRadius: '10px', fontSize: '0.75rem', fontWeight: 700,
              background: contrastRatio >= 4.5 ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.14)',
              color: contrastRatio >= 4.5 ? '#10b981' : '#d97706',
              display: 'flex', alignItems: 'center', gap: '0.45rem'
            }}>
              {contrastRatio >= 4.5 ? <ShieldCheck size={15} /> : <AlertTriangle size={15} />}
              <span>Contraste impression : {contrastRatio}:1 ({contrastRatio >= 4.5 ? 'Excellent pour caméras' : 'Augmentez le contraste'})</span>
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, marginBottom: '0.4rem' }}>Cadre &amp; Étiquette d’action (PDF / Fiches)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {QR_FRAME_PRESETS.map(fp => {
                  const active = Boolean(settings.style?.showFrame) === fp.showFrame && (!fp.showFrame || settings.style?.frameText === fp.frameText);
                  return (
                    <button
                      key={fp.id}
                      type="button"
                      onClick={() => setSettings(prev => ({
                        ...prev,
                        style: { ...prev.style, showFrame: fp.showFrame, frameText: fp.frameText, ecc: fp.showFrame ? 'H' : prev.style.ecc }
                      }))}
                      style={{
                        border: active ? '1px solid var(--violet)' : '1px solid var(--border)',
                        background: active ? 'var(--violet-soft)' : 'var(--surface-1)',
                        color: active ? 'var(--violet)' : 'var(--text-main)',
                        borderRadius: '8px', padding: '0.35rem 0.65rem', fontSize: '0.73rem', fontWeight: 700, cursor: 'pointer'
                      }}
                    >
                      {fp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Tolérance erreurs (ECC)</label>
                <select
                  className="input-control"
                  value={settings.style?.ecc || 'M'}
                  onChange={e => setSettings(prev => ({ ...prev, style: { ...prev.style, ecc: e.target.value } }))}
                  style={{ width: '100%', padding: '0.42rem 0.6rem', borderRadius: '9px', fontSize: '0.78rem' }}
                >
                  <option value="M">M (Standard — Plus dense)</option>
                  <option value="Q">Q (Équilibré)</option>
                  <option value="H">H (Haute robustesse)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Marge blanche ({settings.style?.margin ?? 1})</label>
                <input
                  type="range" min={0} max={4} step={1}
                  value={settings.style?.margin ?? 1}
                  onChange={e => setSettings(prev => ({ ...prev, style: { ...prev.style, margin: Number(e.target.value) } }))}
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingSettings}
              onClick={handleSaveSettings}
              className="btn"
              style={{ padding: '0.52rem 1.15rem', borderRadius: '10px', fontSize: '0.8rem', fontWeight: 750, alignSelf: 'flex-end' }}
            >
              {savingSettings ? 'Enregistrement...' : 'Appliquer ce style à tous les PDF'}
            </button>
          </div>

          {/* Live Preview Card */}
          <div style={{
            padding: '1.5rem', borderRadius: '16px', background: 'var(--bg-glass)', border: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.85rem', textAlign: 'center'
          }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--violet)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Aperçu temps réel sur papier
            </div>
            <div style={{ background: '#fff', padding: '1rem', borderRadius: '16px', boxShadow: '0 10px 25px rgba(15,23,42,0.12)' }}>
              {studioPreviewUrl ? (
                <img src={studioPreviewUrl} alt="Aperçu QR" style={{ width: '185px', height: 'auto', display: 'block' }} />
              ) : (
                <div style={{ width: '185px', height: '185px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Loader2 size={24} className="animate-spin" />
                </div>
              )}
            </div>
            <code style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{activeOrigin}/q/demo-2bac</code>
          </div>
        </div>
      )}

      {/* ── SUBTAB 4: CUSTOM QR & A4 STICKER SHEET ── */}
      {subTab === 'custom' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
          <div style={{ padding: '1.15rem', borderRadius: '16px', background: 'var(--bg-glass)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div>
              <label style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>Titre / Étiquette du sticker</label>
              <input
                type="text"
                className="input-control"
                value={customQr.label}
                onChange={e => setCustomQr(p => ({ ...p, label: e.target.value }))}
                style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>Lien cible (WhatsApp, Drive, YouTube, Formulaire...)</label>
              <input
                type="url"
                className="input-control"
                value={customQr.url}
                onChange={e => setCustomQr(p => ({ ...p, url: e.target.value }))}
                style={{ width: '100%', padding: '0.48rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem' }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              <div>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>Bandeau sous QR</label>
                <input
                  type="text"
                  className="input-control"
                  value={customQr.caption}
                  onChange={e => setCustomQr(p => ({ ...p, caption: e.target.value }))}
                  placeholder="CORRIGÉ / REJOINDRE"
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '9px', fontSize: '0.8rem' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)' }}>Nombre sur planche A4</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  className="input-control"
                  value={customQr.copies}
                  onChange={e => setCustomQr(p => ({ ...p, copies: Number(e.target.value) }))}
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '9px', fontSize: '0.8rem' }}
                />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={customQr.trackShortLink}
                onChange={e => setCustomQr(p => ({ ...p, trackShortLink: e.target.checked }))}
              />
              <span>
                Enregistrer comme lien court suivi{' '}
                <code style={{ fontSize: '0.74rem', padding: '0.1rem 0.35rem', borderRadius: '6px', background: 'var(--surface-2)', color: 'var(--violet)' }}>
                  {activeOrigin}/q/...
                </code>
              </span>
            </label>
            {customQr.trackShortLink && (
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Slug personnalisé</label>
                <input
                  type="text"
                  className="input-control"
                  value={customQr.shortCode}
                  onChange={e => setCustomQr(p => ({ ...p, shortCode: e.target.value }))}
                  style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '9px', fontSize: '0.8rem' }}
                />
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.4rem' }}>
              <button
                type="button"
                onClick={handlePrintStickerSheet}
                className="btn"
                style={{ padding: '0.5rem 1rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 750, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Printer size={15} />
                <span>Imprimer planche A4 ({customQr.copies} stickers)</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const slug = customQr.shortCode.trim() || 'custom';
                  const payload = customQr.trackShortLink ? `${activeOrigin}/q/${slug}` : customQr.url;
                  const svg = await generateStyledQrSvg(payload, { qrSettings: settings, width: 320 });
                  downloadBlob(svg, `sticker-${slug}.svg`, 'image/svg+xml');
                }}
                className="btn-outline"
                style={{ padding: '0.5rem 0.85rem', borderRadius: '10px', fontSize: '0.78rem', fontWeight: 700 }}
              >
                Export SVG
              </button>
            </div>
          </div>

          <div style={{
            padding: '1.5rem', borderRadius: '16px', background: 'var(--bg-glass)', border: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.65rem', textAlign: 'center'
          }}>
            <div style={{ background: '#fff', padding: '1rem', borderRadius: '14px', border: '1px dashed #cbd5e1' }}>
              {customQr.previewDataUrl && (
                <img src={customQr.previewDataUrl} alt="Custom Sticker" style={{ width: '175px', height: 'auto', display: 'block', margin: '0 auto 0.45rem' }} />
              )}
              <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>{customQr.label}</div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: NEW SMART QR LINK ── */}
      {showNewModal && (
        <div
          onClick={e => { if (e.target === e.currentTarget) setShowNewModal(false); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(2, 6, 23, 0.72)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
          }}
        >
          <form
            onSubmit={handleCreateSingleLink}
            style={{
              width: '100%', maxWidth: '500px', background: 'var(--bg-card)',
              border: '1px solid var(--border)', borderRadius: '20px', padding: '1.35rem',
              display: 'flex', flexDirection: 'column', gap: '0.75rem'
            }}
          >
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 850 }}>Créer un lien QR dynamique</h3>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Code court (laisser vide pour auto)</label>
              <input
                type="text" className="input-control"
                value={newForm.shortCode} onChange={e => setNewForm(f => ({ ...f, shortCode: e.target.value }))}
                placeholder="ex: ds1-2bac-ln"
                style={{ width: '100%', padding: '0.46rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem' }}
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Titre descriptif</label>
              <input
                type="text" className="input-control" required
                value={newForm.title} onChange={e => setNewForm(f => ({ ...f, title: e.target.value }))}
                placeholder="Corrigé Devoir 1 — Logarithme"
                style={{ width: '100%', padding: '0.46rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem' }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Destination</label>
                <select
                  className="input-control"
                  value={newForm.destinationType} onChange={e => setNewForm(f => ({ ...f, destinationType: e.target.value }))}
                  style={{ width: '100%', padding: '0.44rem 0.6rem', borderRadius: '9px', fontSize: '0.78rem' }}
                >
                  {DEST_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Contrôle d’accès</label>
                <select
                  className="input-control"
                  value={newForm.mode} onChange={e => setNewForm(f => ({ ...f, mode: e.target.value }))}
                  style={{ width: '100%', padding: '0.44rem 0.6rem', borderRadius: '9px', fontSize: '0.78rem' }}
                >
                  {Object.entries(MODE_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
            </div>
            {['solution', 'lesson'].includes(newForm.destinationType) ? (
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.6rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Document lié</label>
                  <select
                    className="input-control"
                    value={newForm.lessonId} onChange={e => setNewForm(f => ({ ...f, lessonId: e.target.value }))}
                    style={{ width: '100%', padding: '0.44rem 0.6rem', borderRadius: '9px', fontSize: '0.78rem' }}
                  >
                    <option value="">-- Choisir un cours/devoir --</option>
                    {lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>Question (opt.)</label>
                  <input
                    type="text" className="input-control"
                    value={newForm.questionRef} onChange={e => setNewForm(f => ({ ...f, questionRef: e.target.value }))}
                    placeholder="ex1_q2"
                    style={{ width: '100%', padding: '0.44rem 0.6rem', borderRadius: '9px', fontSize: '0.78rem' }}
                  />
                </div>
              </div>
            ) : (
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>URL cible</label>
                <input
                  type="url" className="input-control"
                  value={newForm.targetUrl} onChange={e => setNewForm(f => ({ ...f, targetUrl: e.target.value }))}
                  placeholder="https://..."
                  style={{ width: '100%', padding: '0.46rem 0.7rem', borderRadius: '9px', fontSize: '0.82rem' }}
                />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
              <button type="button" onClick={() => setShowNewModal(false)} className="btn-outline" style={{ padding: '0.45rem 0.9rem', borderRadius: '9px', fontSize: '0.78rem' }}>
                Annuler
              </button>
              <button type="submit" className="btn" style={{ padding: '0.45rem 1rem', borderRadius: '9px', fontSize: '0.78rem', fontWeight: 750 }}>
                Créer le QR
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
