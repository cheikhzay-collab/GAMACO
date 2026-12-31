import { useState, useEffect, useMemo } from 'react';
import {
  Calendar, CheckCircle2, Archive, Sparkles, Plus, Save,
  Clock, Users, ArrowRight, Check, Layers, AlertTriangle, Loader2, X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAllClasses, addClass } from '../services/classService';
import {
  buildDefaultSeasonRecord,
  getNextAcademicYear,
  matchesAcademicSeason,
  formatSemesterLabel,
  normalizeAcademicYear,
} from '../utils/academicSeason';

export default function AcademicSeasonsTab() {
  const {
    seasonsRegistry,
    primaryActiveSeasonId,
    activeSeason,
    activeSeasonRecord,
    semesterMode,
    activeSemester,
    currentAcademicPeriod,
    setSelectedSeason,
    setSemesterMode,
    saveSeasonDates,
    activateAcademicSeason,
  } = useAuth();

  const [classes, setClasses] = useState([]);
  const [editingDates, setEditingDates] = useState({});
  const [savingYear, setSavingYear] = useState('');
  const [toast, setToast] = useState(null);

  // New Season Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardYear, setWizardYear] = useState(() => getNextAcademicYear(primaryActiveSeasonId));
  const [wizardDates, setWizardDates] = useState(() => buildDefaultSeasonRecord(getNextAcademicYear(primaryActiveSeasonId)));
  const [cloneStructure, setCloneStructure] = useState(true);
  const [selectedCloneIds, setSelectedCloneIds] = useState([]);
  const [wizardBusy, setWizardBusy] = useState(false);

  const showToast = (text, tone = 'success') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    getAllClasses().then((cls) => setClasses(Array.isArray(cls) ? cls : [])).catch(() => {});
  }, [activeSeason, primaryActiveSeasonId]);

  const currentSeasonClasses = useMemo(
    () => classes.filter((c) => matchesAcademicSeason(c.academicYear, primaryActiveSeasonId, primaryActiveSeasonId)),
    [classes, primaryActiveSeasonId]
  );

  const statsBySeason = useMemo(() => {
    const map = {};
    const years = seasonsRegistry?.yearIds || [];
    years.forEach((yr) => {
      const list = classes.filter((c) => matchesAcademicSeason(c.academicYear, yr, primaryActiveSeasonId));
      const studentsCount = list.reduce(
        (sum, c) => sum + (Array.isArray(c.students) && c.students.length > 0 ? c.students.length : (Number(c.studentCount) || 0)),
        0
      );
      map[yr] = { classCount: list.length, studentsCount };
    });
    return map;
  }, [classes, seasonsRegistry, primaryActiveSeasonId]);

  const openWizard = () => {
    const nextYr = getNextAcademicYear(primaryActiveSeasonId);
    setWizardYear(nextYr);
    setWizardDates(buildDefaultSeasonRecord(nextYr));
    setCloneStructure(currentSeasonClasses.length > 0);
    setSelectedCloneIds(currentSeasonClasses.map((c) => c.id));
    setWizardStep(1);
    setWizardOpen(true);
  };

  const handleWizardYearChange = (val) => {
    setWizardYear(val);
    const norm = normalizeAcademicYear(val);
    if (norm) {
      setWizardDates(buildDefaultSeasonRecord(norm));
    }
  };

  const handleSaveDatesForSeason = async (yr) => {
    const draft = editingDates[yr];
    if (!draft) return;
    setSavingYear(yr);
    try {
      await saveSeasonDates(yr, draft);
      setEditingDates((prev) => {
        const copy = { ...prev };
        delete copy[yr];
        return copy;
      });
      showToast(`Dates des semestres enregistrées pour ${yr} ✓`);
    } catch (err) {
      showToast(err?.message || 'Erreur lors de la sauvegarde.', 'error');
    } finally {
      setSavingYear('');
    }
  };

  const handleConfirmNewSeason = async () => {
    const norm = normalizeAcademicYear(wizardYear);
    if (!norm) {
      showToast('Format de saison invalide (ex: 2027/2028).', 'error');
      return;
    }
    setWizardBusy(true);
    try {
      await activateAcademicSeason(norm, {
        s1Start: wizardDates.s1Start,
        s1End: wizardDates.s1End,
        s2Start: wizardDates.s2Start,
        s2End: wizardDates.s2End,
      });

      let clonedCount = 0;
      if (cloneStructure && selectedCloneIds.length > 0) {
        const slug = norm.replace('/', '-');
        const toClone = currentSeasonClasses.filter((c) => selectedCloneIds.includes(c.id));
        for (const cls of toClone) {
          const baseName = String(cls.name || cls.id).trim();
          const newId = `${baseName}__${slug}`;
          await addClass({
            id: newId,
            name: baseName,
            level: cls.level || '',
            language: cls.language || 'fr',
            academicYear: norm,
            students: [],
            studentCount: 0,
            controls: [],
            controlSemesters: {},
            grades: {},
            homework: {},
            competitions: [],
            competitionGrades: {},
            program: Array.isArray(cls.program) ? cls.program : undefined,
          });
          clonedCount += 1;
        }
      }

      const refreshed = await getAllClasses({ forceRefresh: true }).catch(() => null);
      if (Array.isArray(refreshed)) setClasses(refreshed);

      setWizardOpen(false);
      showToast(
        clonedCount > 0
          ? `Saison ${norm} activée avec ${clonedCount} classe(s) prête(s) ! L’ancienne saison est archivée en sécurité.`
          : `Saison ${norm} activée avec succès ! L’ancienne saison est archivée en sécurité.`
      );
    } catch (err) {
      showToast(err?.message || 'Erreur lors de l’ouverture de la nouvelle saison.', 'error');
    } finally {
      setWizardBusy(false);
    }
  };

  const yearIds = seasonsRegistry?.yearIds || [activeSeason];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Toast */}
      {toast && (
        <div
          style={{
            padding: '0.7rem 1rem',
            borderRadius: '11px',
            background: toast.tone === 'error' ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
            border: `1px solid ${toast.tone === 'error' ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
            color: toast.tone === 'error' ? 'var(--danger)' : 'var(--emerald)',
            fontWeight: 700,
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header + Launch Wizard CTA */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={20} color="var(--violet)" />
            <span>Saisons Scolaires & Semestres (S1 / S2)</span>
          </h2>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.83rem', color: 'var(--text-muted)', maxWidth: 680 }}>
            Pilotez chaque année scolaire indépendamment (classes, élèves, notes S1/S2, cahier de textes et planification 142-08) tout en conservant votre bibliothèque de cours et QCM intacte d’une saison à l’autre.
          </p>
        </div>

        <button
          type="button"
          onClick={openWizard}
          className="btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.62rem 1.05rem',
            borderRadius: '11px',
            fontSize: '0.82rem',
            fontWeight: 800,
          }}
        >
          <Plus size={16} />
          <span>Ouvrir une nouvelle saison</span>
        </button>
      </div>

      {/* Live Period Detection Card */}
      <div
        style={{
          padding: '1.15rem 1.25rem',
          borderRadius: '16px',
          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(16, 185, 129, 0.06) 100%)',
          border: '1px solid rgba(99, 102, 241, 0.24)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--violet)' }}>
            Détection automatique active
          </span>
          <div style={{ fontSize: '1.15rem', fontWeight: 900, color: 'var(--text-main)' }}>
            Saison {activeSeason} · {formatSemesterLabel(activeSemester, 'fr')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <Clock size={13} />
            <span>{currentAcademicPeriod?.phaseLabelFr}</span>
            {currentAcademicPeriod?.isWithinSeason && (
              <span>· Semaine {currentAcademicPeriod.weekInSemester}/{currentAcademicPeriod.totalWeeksInSemester} ({currentAcademicPeriod.progressPct}%)</span>
            )}
          </div>
          {currentAcademicPeriod && (
            <div style={{ marginTop: '0.35rem', height: 6, borderRadius: 99, background: 'rgba(148,163,184,0.22)', overflow: 'hidden', maxWidth: 320 }}>
              <div
                style={{
                  width: `${currentAcademicPeriod.progressPct}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: activeSemester === 'S2' ? 'var(--emerald)' : 'var(--violet)',
                }}
              />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
            Mode de sélection du semestre dans la plateforme :
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
            {[
              { id: 'auto', label: 'Auto ✨' },
              { id: 'S1', label: 'S1' },
              { id: 'S2', label: 'S2' },
              { id: 'all', label: 'S1+S2' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSemesterMode(opt.id)}
                style={{
                  padding: '0.46rem 0.35rem',
                  borderRadius: '9px',
                  border: `1.5px solid ${semesterMode === opt.id ? 'var(--violet)' : 'var(--border)'}`,
                  background: semesterMode === opt.id ? 'var(--violet)' : 'var(--bg-card)',
                  color: semesterMode === opt.id ? '#fff' : 'var(--text-main)',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-subtle)' }}>
            S1 : {activeSeasonRecord?.s1Start} → {activeSeasonRecord?.s1End} &nbsp;|&nbsp; S2 : {activeSeasonRecord?.s2Start} → {activeSeasonRecord?.s2End}
          </span>
        </div>
      </div>

      {/* Seasons Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.9rem' }}>
        {yearIds.map((yr) => {
          const rec = seasonsRegistry?.seasons?.[yr] || buildDefaultSeasonRecord(yr);
          const draft = editingDates[yr] || rec;
          const isDirty = Boolean(editingDates[yr]);
          const isPrimary = yr === primaryActiveSeasonId;
          const isViewed = yr === activeSeason;
          const st = statsBySeason[yr] || { classCount: 0, studentsCount: 0 };

          const updateDraftField = (field, value) => {
            setEditingDates((prev) => ({
              ...prev,
              [yr]: {
                s1Start: rec.s1Start,
                s1End: rec.s1End,
                s2Start: rec.s2Start,
                s2End: rec.s2End,
                ...(prev[yr] || {}),
                [field]: value,
              },
            }));
          };

          return (
            <div
              key={yr}
              style={{
                padding: '1rem',
                borderRadius: '14px',
                background: 'var(--bg-card)',
                border: `1.5px solid ${isPrimary ? 'var(--violet)' : isViewed ? '#f59e0b' : 'var(--border)'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.02rem', fontWeight: 900, color: 'var(--text-main)' }}>{yr}</span>
                  <span
                    style={{
                      fontSize: '0.67rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: isPrimary
                        ? 'rgba(16, 185, 129, 0.14)'
                        : yr < primaryActiveSeasonId
                          ? 'rgba(245, 158, 11, 0.14)'
                          : 'rgba(99, 102, 241, 0.12)',
                      color: isPrimary
                        ? 'var(--emerald)'
                        : yr < primaryActiveSeasonId
                          ? '#d97706'
                          : 'var(--violet)',
                    }}
                  >
                    {isPrimary ? 'Saison Active' : yr < primaryActiveSeasonId ? 'Archive' : 'À venir'}
                  </span>
                </div>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Users size={13} /> {st.classCount} cl. · {st.studentsCount} él.
                </span>
              </div>

              {/* Editable Semester Dates */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                {[
                  { key: 's1Start', label: 'Début S1' },
                  { key: 's1End', label: 'Fin S1' },
                  { key: 's2Start', label: 'Début S2' },
                  { key: 's2End', label: 'Fin S2' },
                ].map((f) => (
                  <label key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: '0.67rem', fontWeight: 700, color: 'var(--text-muted)' }}>{f.label}</span>
                    <input
                      type="date"
                      value={draft[f.key] || ''}
                      onChange={(e) => updateDraftField(f.key, e.target.value)}
                      style={{
                        padding: '0.32rem 0.45rem',
                        borderRadius: '7px',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-base)',
                        color: 'var(--text-main)',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                      }}
                    />
                  </label>
                ))}
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', paddingTop: '0.25rem', borderTop: '1px solid var(--border)' }}>
                {isDirty && (
                  <button
                    type="button"
                    disabled={savingYear === yr}
                    onClick={() => handleSaveDatesForSeason(yr)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '0.36rem 0.65rem',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'var(--emerald)',
                      color: '#fff',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {savingYear === yr ? <Loader2 size={12} className="spin" /> : <Save size={12} />}
                    <span>Enregistrer dates</span>
                  </button>
                )}

                {!isViewed && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSeason(yr);
                      showToast(`Affichage basculé sur la saison ${yr}`);
                    }}
                    style={{
                      flex: 1,
                      padding: '0.36rem 0.6rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-base)',
                      color: 'var(--text-main)',
                      fontSize: '0.73rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {yr < primaryActiveSeasonId ? 'Consulter l’archive' : 'Prévisualiser'}
                  </button>
                )}

                {!isPrimary && (
                  <button
                    type="button"
                    onClick={async () => {
                      await activateAcademicSeason(yr);
                      showToast(`Saison ${yr} définie comme saison active principale ✓`);
                    }}
                    style={{
                      flex: 1,
                      padding: '0.36rem 0.6rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(99, 102, 241, 0.35)',
                      background: 'var(--violet-soft)',
                      color: 'var(--violet)',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Définir active
                  </button>
                )}

                {isViewed && isPrimary && !isDirty && (
                  <span style={{ fontSize: '0.72rem', color: 'var(--emerald)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Check size={13} /> Saison actuellement affichée
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ══ NEW SEASON WIZARD MODAL ══ */}
      {wizardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1350,
            background: 'rgba(15, 23, 42, 0.68)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 560,
              borderRadius: '18px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={18} color="var(--violet)" />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-main)' }}>
                  Ouvrir une nouvelle saison scolaire ({wizardStep}/3)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {wizardStep === 1 && (
                <>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Choisissez l’année scolaire à ouvrir et vérifiez les dates des deux semestres (pré-remplies selon le calendrier ministériel marocain) :
                  </p>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-main)' }}>Année scolaire (ex: 2027/2028)</span>
                    <input
                      type="text"
                      value={wizardYear}
                      onChange={(e) => handleWizardYearChange(e.target.value)}
                      placeholder="2027/2028"
                      style={{ padding: '0.55rem 0.75rem', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontWeight: 800 }}
                    />
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                    {[
                      { key: 's1Start', label: 'Début Semestre 1' },
                      { key: 's1End', label: 'Fin Semestre 1' },
                      { key: 's2Start', label: 'Début Semestre 2' },
                      { key: 's2End', label: 'Fin Semestre 2' },
                    ].map((f) => (
                      <label key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>{f.label}</span>
                        <input
                          type="date"
                          value={wizardDates[f.key] || ''}
                          onChange={(e) => setWizardDates((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          style={{ padding: '0.42rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontSize: '0.8rem' }}
                        />
                      </label>
                    ))}
                  </div>
                </>
              )}

              {wizardStep === 2 && (
                <>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Souhaitez-vous copier la structure de vos classes actuelles (noms, niveaux et programmes — <strong>sans les anciens élèves ni les anciennes notes</strong>) ?
                  </p>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.65rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-base)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={cloneStructure}
                      onChange={(e) => setCloneStructure(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: 'var(--violet)' }}
                    />
                    <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      Copier les classes sélectionnées ({selectedCloneIds.length}/{currentSeasonClasses.length})
                    </span>
                  </label>
                  {cloneStructure && currentSeasonClasses.length > 0 && (
                    <div style={{ maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.35rem', paddingRight: 4 }}>
                      {currentSeasonClasses.map((cls) => {
                        const checked = selectedCloneIds.includes(cls.id);
                        return (
                          <label
                            key={cls.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.48rem 0.7rem',
                              borderRadius: '9px',
                              border: `1px solid ${checked ? 'var(--violet)' : 'var(--border)'}`,
                              background: checked ? 'var(--violet-soft)' : 'var(--bg-base)',
                              cursor: 'pointer',
                              fontSize: '0.8rem',
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--text-main)' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setSelectedCloneIds((prev) =>
                                    prev.includes(cls.id) ? prev.filter((x) => x !== cls.id) : [...prev, cls.id]
                                  )
                                }
                              />
                              <Layers size={13} />
                              {cls.name}
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{cls.level}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {wizardStep === 3 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ padding: '0.85rem 1rem', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.6 }}>
                    <div><strong>Nouvelle saison active :</strong> {wizardYear}</div>
                    <div><strong>S1 :</strong> {wizardDates.s1Start} → {wizardDates.s1End}</div>
                    <div><strong>S2 :</strong> {wizardDates.s2Start} → {wizardDates.s2End}</div>
                    <div><strong>Classes préparées :</strong> {cloneStructure ? `${selectedCloneIds.length} classe(s) vide(s) prête(s) pour import Massar` : 'Aucune (création manuelle)'}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.28)', fontSize: '0.78rem', color: '#b45309' }}>
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      Toutes vos données de <strong>{primaryActiveSeasonId}</strong> (classes, élèves, notes, cahier de textes) resteront <strong>archivées et consultables</strong> à tout moment via le sélecteur de saison. Vos cours, séries et QCM restent disponibles automatiquement.
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div style={{ padding: '0.85rem 1.25rem', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => (wizardStep > 1 ? setWizardStep((s) => s - 1) : setWizardOpen(false))}
                style={{ padding: '0.5rem 0.9rem', borderRadius: '9px', border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer' }}
              >
                {wizardStep > 1 ? 'Précédent' : 'Annuler'}
              </button>

              {wizardStep < 3 ? (
                <button
                  type="button"
                  onClick={() => setWizardStep((s) => s + 1)}
                  className="btn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.5rem 1rem', borderRadius: '9px', fontSize: '0.8rem', fontWeight: 800 }}
                >
                  <span>Suivant</span>
                  <ArrowRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={wizardBusy}
                  onClick={handleConfirmNewSeason}
                  className="btn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.5rem 1.15rem', borderRadius: '9px', fontSize: '0.8rem', fontWeight: 800 }}
                >
                  {wizardBusy ? <Loader2 size={14} className="spin" /> : <Archive size={14} />}
                  <span>Activer la saison {wizardYear}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
