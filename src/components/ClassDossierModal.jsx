// src/components/ClassDossierModal.jsx
// Interactive Document Picker Modal for « Dossier Pédagogique de la Classe »

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  FolderKanban,
  Users,
  FileSpreadsheet,
  CheckSquare,
  Activity,
  BookOpenCheck,
  Award,
  Key,
  FileText,
  Sparkles,
  Check,
  ShieldCheck,
  Leaf,
} from 'lucide-react';
import { openClassDossierPrintWindow } from '../utils/generateClassDossierPDF';

export default function ClassDossierModal({
  isOpen,
  onClose,
  classObj,
  students = [],
  homeworkCols = [],
  programItems = [],
  logbookEntries = [],
  teacherName = '',
  isMobile = false,
}) {
  const competitionsCount = Array.isArray(classObj?.competitions) ? classObj.competitions.length : 0;
  const controlsCount = Array.isArray(classObj?.controls) ? classObj.controls.length : 0;

  const [selected, setSelected] = useState(() => ({
    cover: true,
    roster: true,
    grades: true,
    homework: true,
    program: true,
    logbook: true,
    competitions: competitionsCount > 0,
    accessCards: false,
    progressReports: false,
  }));

  const [ecoInk, setEcoInk] = useState(false);
  const [showSignatures, setShowSignatures] = useState(true);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const docItems = useMemo(
    () => [
      {
        key: 'cover',
        group: 'core',
        label: 'Page de Garde & Sommaire',
        desc: 'En-tête ministériel, identité de la section, table des matières & visas',
        meta: '1 page',
        icon: ShieldCheck,
        color: '#4f46e5',
      },
      {
        key: 'roster',
        group: 'core',
        label: 'Liste Officielle & Émargement',
        desc: 'Effectif classé par N°, Massar, date de naissance et colonnes de présence',
        meta: `${students.length} élève${students.length > 1 ? 's' : ''}`,
        icon: Users,
        color: '#0284c7',
      },
      {
        key: 'grades',
        group: 'core',
        label: 'Relevé des Notes & Statistiques',
        desc: 'Contrôles continus, moyenne de classe, taux ≥ 10 et répartition des mentions',
        meta: `${controlsCount} contrôle${controlsCount > 1 ? 's' : ''}`,
        icon: FileSpreadsheet,
        color: '#059669',
      },
      {
        key: 'homework',
        group: 'core',
        label: 'Fiche de Suivi des Devoirs',
        desc: 'Tableau de réalisation des devoirs à la maison et taux d’assiduité',
        meta: homeworkCols.length > 0 ? `${homeworkCols.length} devoir${homeworkCols.length > 1 ? 's' : ''}` : 'Grille vierge',
        icon: CheckSquare,
        color: '#d97706',
      },
      {
        key: 'program',
        group: 'core',
        label: 'Avancement Programme & Note 142-08',
        desc: 'Statut des chapitres assignés + plan officiel des devoirs (/20)',
        meta: `${programItems.length} chapitre${programItems.length > 1 ? 's' : ''}`,
        icon: Activity,
        color: '#7c3aed',
      },
      {
        key: 'logbook',
        group: 'core',
        label: 'Extrait du Cahier de Textes',
        desc: 'Historique chronologique des séances enseignées à cette classe',
        meta: `${logbookEntries.length} séance${logbookEntries.length > 1 ? 's' : ''}`,
        icon: BookOpenCheck,
        color: '#0f766e',
      },
      {
        key: 'competitions',
        group: 'core',
        label: 'Carnet des Concours (QCM / OMR)',
        desc: 'Résultats des tests QCM et évaluations corrigées par scanner OMR',
        meta: `${competitionsCount} épreuve${competitionsCount > 1 ? 's' : ''}`,
        icon: Award,
        color: '#b45309',
      },
      {
        key: 'accessCards',
        group: 'optional',
        label: 'Cartes d’Accès Élèves (à découper)',
        desc: 'Identifiants Massar, email et mot de passe initial pour chaque élève',
        meta: `${students.length} cartes`,
        icon: Key,
        color: '#6366f1',
      },
      {
        key: 'progressReports',
        group: 'optional',
        label: 'Bilans Individuels de Progression',
        desc: 'Fiche synthétique individuelle par élève (notes, moyenne, appréciation)',
        meta: `${students.length} fiches`,
        icon: FileText,
        color: '#0369a1',
      },
    ],
    [students.length, controlsCount, homeworkCols.length, programItems.length, logbookEntries.length, competitionsCount]
  );

  const selectedCount = useMemo(
    () => Object.values(selected).filter(Boolean).length,
    [selected]
  );

  const toggleDoc = (key) => {
    setSelected((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyPreset = (preset) => {
    if (preset === 'all') {
      setSelected({
        cover: true,
        roster: true,
        grades: true,
        homework: true,
        program: true,
        logbook: true,
        competitions: true,
        accessCards: true,
        progressReports: true,
      });
    } else if (preset === 'inspection') {
      setSelected({
        cover: true,
        roster: true,
        grades: true,
        homework: true,
        program: true,
        logbook: true,
        competitions: competitionsCount > 0,
        accessCards: false,
        progressReports: false,
      });
    } else if (preset === 'none') {
      setSelected({
        cover: false,
        roster: false,
        grades: false,
        homework: false,
        program: false,
        logbook: false,
        competitions: false,
        accessCards: false,
        progressReports: false,
      });
    }
  };

  const handlePrintDossier = () => {
    if (selectedCount === 0) return;
    openClassDossierPrintWindow({
      classObj,
      students,
      homeworkCols,
      programItems,
      logbookEntries,
      sections: selected,
      ecoInk,
      showSignatures,
      teacherName,
    });
    onClose?.();
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const coreDocs = docItems.filter((d) => d.group === 'core');
  const optionalDocs = docItems.filter((d) => d.group === 'optional');

  const renderDocCard = (doc) => {
    const Icon = doc.icon;
    const isChecked = Boolean(selected[doc.key]);
    return (
      <button
        key={doc.key}
        type="button"
        onClick={() => toggleDoc(doc.key)}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.7rem',
          padding: '0.72rem 0.82rem',
          borderRadius: 12,
          border: `1.5px solid ${isChecked ? 'var(--violet)' : 'var(--border)'}`,
          background: isChecked ? 'rgba(113, 109, 242, 0.08)' : 'var(--bg-base)',
          cursor: 'pointer',
          textAlign: 'left',
          transition: 'all 0.15s ease',
          width: '100%',
        }}
      >
        <div
          style={{
            width: 20,
            height: 20,
            borderRadius: 6,
            border: `1.5px solid ${isChecked ? 'var(--violet)' : 'var(--border)'}`,
            background: isChecked ? 'var(--violet)' : 'var(--bg-card)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginTop: 2,
          }}
        >
          {isChecked && <Check size={13} strokeWidth={3} />}
        </div>

        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: `${doc.color}18`,
            color: doc.color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Icon size={15} />
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)' }}>
              {doc.label}
            </span>
            <span
              style={{
                fontSize: '0.67rem',
                fontWeight: 700,
                padding: '0.1rem 0.45rem',
                borderRadius: 99,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap',
              }}
            >
              {doc.meta}
            </span>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.38 }}>
            {doc.desc}
          </div>
        </div>
      </button>
    );
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dossier Pédagogique de la Classe"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10080,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: isMobile ? 'flex-end' : 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '1rem',
      }}
    >
      <div
        className="animate-fade-in"
        style={{
          width: '100%',
          maxWidth: 740,
          maxHeight: isMobile ? '93vh' : '90vh',
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: isMobile ? '20px 20px 0 0' : '18px',
          boxShadow: '0 28px 65px rgba(15, 23, 42, 0.36)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* ── Header ── */}
        <div
          style={{
            padding: isMobile ? '1rem 1rem 0.85rem' : '1.15rem 1.4rem 0.95rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-surface, var(--bg-glass))',
            flexShrink: 0,
          }}
        >
          {isMobile && (
            <div style={{ width: 38, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto 0.65rem' }} />
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 65%, #b45309 100%)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <FolderKanban size={20} />
              </div>
              <div>
                <h2 style={{ margin: 0, fontSize: isMobile ? '1.05rem' : '1.18rem', fontWeight: 900, color: 'var(--text-main)' }}>
                  Dossier Pédagogique — {classObj?.name || 'Classe'}
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Sélectionnez exactement les documents à compiler dans votre PDF officiel unifié
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={17} />
            </button>
          </div>

          {/* Quick Selection Presets */}
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.8rem' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-subtle)', marginRight: 2 }}>
              Sélection rapide :
            </span>
            <button
              type="button"
              onClick={() => applyPreset('inspection')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '0.3rem 0.65rem',
                borderRadius: 8,
                border: '1px solid rgba(113, 109, 242, 0.35)',
                background: 'rgba(113, 109, 242, 0.1)',
                color: 'var(--violet)',
                fontSize: '0.73rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={12} /> Dossier Inspection
            </button>
            <button
              type="button"
              onClick={() => applyPreset('all')}
              style={{
                padding: '0.3rem 0.65rem',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '0.73rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Tout sélectionner ({docItems.length})
            </button>
            <button
              type="button"
              onClick={() => applyPreset('none')}
              style={{
                padding: '0.3rem 0.65rem',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'transparent',
                color: 'var(--text-muted)',
                fontSize: '0.73rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tout désélectionner
            </button>
          </div>
        </div>

        {/* ── Scrollable Checklist Body ── */}
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '0.9rem' : '1.1rem 1.4rem' }}>
          <div style={{ fontSize: '0.71rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)', marginBottom: '0.5rem' }}>
            Documents principaux du dossier de classe
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.55rem', marginBottom: '1rem' }}>
            {coreDocs.map(renderDocCard)}
          </div>

          <div style={{ fontSize: '0.71rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)', marginBottom: '0.5rem' }}>
            Annexes individuelles optionnelles (multi-pages)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0.55rem', marginBottom: '1rem' }}>
            {optionalDocs.map(renderDocCard)}
          </div>

          {/* Print Preferences Row */}
          <div
            style={{
              display: 'flex',
              gap: '0.75rem',
              flexWrap: 'wrap',
              padding: '0.72rem 0.9rem',
              borderRadius: 11,
              background: 'var(--bg-surface, var(--bg-glass))',
              border: '1px solid var(--border)',
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={ecoInk}
                onChange={(e) => setEcoInk(e.target.checked)}
                style={{ width: 15, height: 15, accentColor: 'var(--violet)' }}
              />
              <Leaf size={14} color="#059669" />
              <span>Mode Éco-Encre (fond clair)</span>
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showSignatures}
                onChange={(e) => setShowSignatures(e.target.checked)}
                style={{ width: 15, height: 15, accentColor: 'var(--violet)' }}
              />
              <ShieldCheck size={14} color="var(--violet)" />
              <span>Inclure visas (Prof · Directeur · Inspecteur)</span>
            </label>
          </div>
        </div>

        {/* ── Sticky Footer ── */}
        <div
          style={{
            padding: isMobile
              ? '0.8rem 1rem calc(0.95rem + env(safe-area-inset-bottom, 0px))'
              : '0.9rem 1.4rem',
            borderTop: '1px solid var(--border)',
            background: 'var(--bg-surface, var(--bg-glass))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.65rem',
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: selectedCount > 0 ? 'var(--text-main)' : 'var(--danger)' }}>
            {selectedCount > 0
              ? `${selectedCount} document${selectedCount > 1 ? 's' : ''} prêt${selectedCount > 1 ? 's' : ''} à imprimer`
              : 'Sélectionnez au moins un document'}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '0.58rem 0.95rem',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--bg-card)',
                color: 'var(--text-main)',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handlePrintDossier}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '0.6rem 1.15rem',
                borderRadius: 10,
                border: 'none',
                background: selectedCount > 0
                  ? 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 55%, #059669 100%)'
                  : 'var(--bg-glass)',
                color: selectedCount > 0 ? '#fff' : 'var(--text-subtle)',
                fontSize: '0.83rem',
                fontWeight: 800,
                cursor: selectedCount > 0 ? 'pointer' : 'not-allowed',
                boxShadow: selectedCount > 0 ? '0 6px 18px rgba(79, 70, 229, 0.28)' : 'none',
              }}
            >
              <Printer size={15} />
              <span>Imprimer le Dossier ({selectedCount})</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
