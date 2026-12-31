// src/components/brain/LegacyQcmEbookCompiler.jsx
// Compilateur historique de livres PDF QCM (conservé intact dans un onglet dédié de l'Atelier).

import { useState, useMemo, useCallback, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BookOpen, RefreshCw, Download, Settings, ChevronDown, ChevronUp, Layers, Eye } from 'lucide-react';
import { generateEbookHTML, openPrintWindow, generateCompilationEbookHTML } from '../../utils/generateExamPDF';
import { getExamQuestionsOnly } from '../../services/examService';

const SETTINGS_KEY = 'ebookSettings';

const defaultSettings = () => ({
  showCover: true,
  showTricks: true,
  showPageNumbers: true,
  startPage: 1,
  questionsPerPage: 3,
});

const loadSettings = () => {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; }
};
const saveSettings = (data) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(data));

const estimatePages = (qCount, qPerPage, hasCover) =>
  (hasCover ? 1 : 0) + Math.max(1, Math.ceil(qCount / Math.max(1, qPerPage)));

export default function LegacyQcmEbookCompiler({ isMobile = false }) {
  const { exams, profName, profPhone, profSite } = useAuth();
  const [activeTab, setActiveTab] = useState('topics');
  const [allSettings, setAllSettings] = useState(loadSettings);
  const [expanded, setExpanded] = useState(null);
  const [generated, setGenerated] = useState({});

  const [compTitle, setCompTitle] = useState("CONCOURS D'ACCÈS AUX GRANDES ÉCOLES");
  const [compSubtitle, setCompSubtitle] = useState('ARCHIVES & CORRECTIONS DÉTAILLÉES');
  const [schoolOrder, setSchoolOrder] = useState([]);
  const [selectedExams, setSelectedExams] = useState({});
  const [incCover, setIncCover] = useState(true);
  const [incTOC, setIncTOC] = useState(true);
  const [incSubject, setIncSubject] = useState(true);
  const [incOMR, setIncOMR] = useState(true);
  const [incCorrection, setIncCorrection] = useState(true);
  const [incTricks, setIncTricks] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);

  const availableSchools = useMemo(
    () => [...new Set((exams || []).filter((e) => e.isArchived !== true).map((e) => e.school))].filter(Boolean).sort(),
    [exams]
  );

  useEffect(() => {
    setSchoolOrder((prev) => {
      const filteredPrev = prev.filter((s) => availableSchools.includes(s));
      const newSchools = availableSchools.filter((s) => !filteredPrev.includes(s));
      return [...filteredPrev, ...newSchools];
    });
  }, [availableSchools]);

  const topicMap = useMemo(() => {
    const map = {};
    (exams || []).filter((exam) => exam.isArchived !== true).forEach((exam) => {
      (exam.questions || []).forEach((q) => {
        const t = q.subject || q.topic || 'Général';
        if (!map[t]) map[t] = [];
        map[t].push({ ...q, _source: exam.name, _year: exam.year });
      });
    });
    return map;
  }, [exams]);

  const topics = useMemo(() => Object.entries(topicMap).sort((a, b) => b[1].length - a[1].length), [topicMap]);

  const getSettings = useCallback((topic) => ({ ...defaultSettings(), ...(allSettings[topic] || {}) }), [allSettings]);

  const updateSetting = (topic, key, value) => {
    const next = { ...allSettings, [topic]: { ...getSettings(topic), [key]: value } };
    setAllSettings(next);
    saveSettings(next);
  };

  const handleGenerate = useCallback((topic, questions) => {
    const s = getSettings(topic);
    s.profName = profName || '';
    s.profPhone = profPhone || '';
    s.profSite = profSite && !/lconq\.ma/i.test(profSite) ? profSite : 'lconq.com';
    const html = generateEbookHTML(topic, questions, s);
    openPrintWindow(html, `ebook-${topic}`);
    setGenerated((prev) => ({ ...prev, [topic]: Date.now() }));
  }, [getSettings, profName, profPhone, profSite]);

  const moveSchool = (index, direction) => {
    const nextOrder = [...schoolOrder];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= nextOrder.length) return;
    [nextOrder[index], nextOrder[targetIndex]] = [nextOrder[targetIndex], nextOrder[index]];
    setSchoolOrder(nextOrder);
  };

  const toggleSchoolActive = (school) => {
    setSelectedExams((prev) => {
      const next = { ...prev };
      if (next[school]) delete next[school];
      else next[school] = exams.filter((e) => e.school === school && e.isArchived !== true).map((e) => e.id);
      return next;
    });
  };

  const toggleExamSelected = (school, examId) => {
    setSelectedExams((prev) => {
      const next = { ...prev };
      const cur = next[school] || [];
      if (cur.includes(examId)) {
        next[school] = cur.filter((id) => id !== examId);
        if (next[school].length === 0) delete next[school];
      } else {
        next[school] = [...cur, examId];
      }
      return next;
    });
  };

  const handleGenerateCompilation = async () => {
    const activeSchools = schoolOrder.filter((s) => selectedExams[s] && selectedExams[s].length > 0);
    if (activeSchools.length === 0) {
      alert('Veuillez sélectionner au moins une école et un concours.');
      return;
    }
    setIsGenerating(true);
    try {
      const allIds = activeSchools.flatMap((s) => selectedExams[s] || []);
      const results = await Promise.all(allIds.map(async (examId) => ({ examId, questions: await getExamQuestionsOnly(examId) })));
      const qMap = Object.fromEntries(results.map((r) => [r.examId, r.questions]));
      const compiledExams = exams.map((e) => (allIds.includes(e.id) ? { ...e, questions: qMap[e.id] || [] } : e));
      const cleanSite = profSite && !/lconq\.ma/i.test(profSite) ? profSite : 'lconq.com';
      const config = {
        title: compTitle,
        subtitle: compSubtitle,
        selectedSchools: activeSchools,
        selectedExams,
        schoolOrder: activeSchools,
        includeCover: incCover,
        includeTOC: incTOC,
        includeSubject: incSubject,
        includeOMR: incOMR,
        includeCorrection: incCorrection,
        showTricks: incTricks,
        profName: profName || '',
        profPhone: profPhone || '',
        profSite: cleanSite,
      };
      const html = generateCompilationEbookHTML(config, compiledExams, { profName, profPhone, profSite: cleanSite });
      openPrintWindow(html, `compilation-${compTitle.toLowerCase().replace(/\s+/g, '-')}`);
    } catch (err) {
      console.error('Failed to generate compilation ebook:', err);
      alert('Une erreur est survenue lors de la génération du livre.');
    } finally {
      setIsGenerating(false);
    }
  };

  const badge = (color, bg, text) => (
    <span style={{ background: bg, color, padding: '0.15rem 0.55rem', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, border: `1px solid ${color}22`, display: 'inline-block' }}>
      {text}
    </span>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.2rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('topics')}
          style={{
            background: 'none', border: 'none',
            borderBottom: activeTab === 'topics' ? '3px solid var(--violet)' : '3px solid transparent',
            color: activeTab === 'topics' ? 'var(--text-main)' : 'var(--text-muted)',
            padding: '0.45rem 0.9rem', cursor: 'pointer', fontWeight: 750, fontSize: '0.86rem'
          }}
        >
          Livres thématiques QCM ({topics.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('compilations')}
          style={{
            background: 'none', border: 'none',
            borderBottom: activeTab === 'compilations' ? '3px solid var(--violet)' : '3px solid transparent',
            color: activeTab === 'compilations' ? 'var(--text-main)' : 'var(--text-muted)',
            padding: '0.45rem 0.9rem', cursor: 'pointer', fontWeight: 750, fontSize: '0.86rem',
            display: 'inline-flex', alignItems: 'center', gap: 6
          }}
        >
          <Layers size={15} /> Compilations d’annales complètes
        </button>
      </div>

      {activeTab === 'topics' ? (
        topics.length === 0 ? (
          <div className="glass-panel" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Aucun domaine QCM disponible pour le moment.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '0.9rem' }}>
            {topics.map(([topic, questions]) => {
              const s = getSettings(topic);
              const sources = [...new Set(questions.map((q) => q._source))];
              const estPages = estimatePages(questions.length, s.questionsPerPage, s.showCover);
              const isExpanded = expanded === topic;
              return (
                <div key={topic} className="glass-panel" style={{ padding: 0, overflow: 'hidden', border: isExpanded ? '1px solid var(--violet)' : '1px solid var(--border)' }}>
                  <div style={{ padding: '1rem 1.15rem', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <BookOpen size={14} style={{ color: 'var(--violet)', flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{topic}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {badge('#1a56db', 'rgba(30,86,219,0.1)', `${questions.length} Q`)}
                          {badge('var(--emerald)', 'rgba(16,185,129,0.1)', `${sources.length} concours`)}
                          {badge('#7c3aed', 'rgba(124,58,237,0.1)', `~${estPages} p.`)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpanded(isExpanded ? null : topic)}
                        style={{ background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.3rem 0.45rem', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}
                      >
                        <Settings size={13} />
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>
                  {isExpanded && (
                    <div style={{ padding: '0.85rem 1.15rem', borderBottom: '1px solid var(--border)', background: 'rgba(124,58,237,0.03)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <label style={{ fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Couverture</span>
                        <input type="checkbox" checked={s.showCover} onChange={() => updateSetting(topic, 'showCover', !s.showCover)} />
                      </label>
                      <label style={{ fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Section Coup de Grâce</span>
                        <input type="checkbox" checked={s.showTricks} onChange={() => updateSetting(topic, 'showTricks', !s.showTricks)} />
                      </label>
                    </div>
                  )}
                  <div style={{ padding: '0.75rem 1.15rem', display: 'flex', gap: '0.45rem', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => handleGenerate(topic, questions)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0.48rem 0.9rem', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg,#7c3aed,#6366f1)', color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                    >
                      {generated[topic] ? <RefreshCw size={13} /> : <Download size={13} />}
                      <span>Générer PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerate(topic, questions)}
                      style={{ padding: '0.48rem 0.55rem', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-glass)', color: 'var(--text-muted)', cursor: 'pointer' }}
                    >
                      <Eye size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.15rem' }}>
          <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--violet)' }}>1. Écoles &amp; Concours à compiler</h3>
            {schoolOrder.map((school, idx) => {
              const schoolExams = exams.filter((e) => e.school === school && e.isArchived !== true);
              const isSchoolActive = !!selectedExams[school];
              return (
                <div key={school} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '0.65rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 750, fontSize: '0.85rem', cursor: 'pointer' }}>
                      <input type="checkbox" checked={isSchoolActive} onChange={() => toggleSchoolActive(school)} />
                      <span>{school}</span>
                    </label>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" onClick={() => moveSchool(idx, -1)} disabled={idx === 0} style={{ padding: '2px 6px', borderRadius: 4, border: '1px solid var(--border)', cursor: 'pointer' }}>▲</button>
                      <button type="button" onClick={() => moveSchool(idx, 1)} disabled={idx === schoolOrder.length - 1} style={{ padding: '2px 6px', borderRadius: 4, border: '1px solid var(--border)', cursor: 'pointer' }}>▼</button>
                    </div>
                  </div>
                  {isSchoolActive && (
                    <div style={{ marginTop: 8, paddingLeft: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {schoolExams.map((ex) => (
                        <label key={ex.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.76rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={selectedExams[school]?.includes(ex.id)} onChange={() => toggleExamSelected(school, ex.id)} />
                          <span>{ex.year || ex.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--violet)' }}>2. Personnalisation &amp; Export</h3>
            <input type="text" className="input-control" value={compTitle} onChange={(e) => setCompTitle(e.target.value)} style={{ padding: '0.5rem 0.75rem', borderRadius: 9 }} />
            <input type="text" className="input-control" value={compSubtitle} onChange={(e) => setCompSubtitle(e.target.value)} style={{ padding: '0.5rem 0.75rem', borderRadius: 9 }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', fontSize: '0.78rem' }}>
              {[
                { label: 'Couverture', val: incCover, set: setIncCover },
                { label: 'Sommaire', val: incTOC, set: setIncTOC },
                { label: 'Sujets', val: incSubject, set: setIncSubject },
                { label: 'Grilles OMR', val: incOMR, set: setIncOMR },
                { label: 'Corrigés', val: incCorrection, set: setIncCorrection },
                { label: 'Coup de Grâce', val: incTricks, set: setIncTricks },
              ].map((opt) => (
                <label key={opt.label} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={opt.val} onChange={() => opt.set(!opt.val)} />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={handleGenerateCompilation}
              disabled={isGenerating}
              className="btn"
              style={{ padding: '0.68rem 1rem', borderRadius: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <Download size={15} />
              <span>{isGenerating ? 'Génération...' : 'Générer la Compilation PDF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
