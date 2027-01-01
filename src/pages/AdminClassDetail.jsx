// src/pages/AdminClassDetail.jsx
import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useLocation, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getClassById, getAllClasses, updateClass, saveClassLevelProgram, removeCompetitionFromClass, updateCompetitionGrade } from '../services/classService';
import { getAllUsers, createUserDoc, updateUserDoc } from '../services/userService';
import { localDb } from '../lib/localDbClient';
import { getAllLessons } from '../services/lessonService';
import { getLogbookEntries } from '../services/logbookService';
import { getAllExams, getExamById, getExamQuestionsOnly } from '../services/examService';
import { generateBatchAnswerSheets } from '../utils/generateAnswerSheet';
import { exportToMassarExcel, parseMassarRosterFile, computeMassarRosterSync, normalizeUniqueStudentNumbers } from '../utils/massarBridge';
import ClassDiagnosticRemediationModal from '../components/ClassDiagnosticRemediationModal';
import ClassDossierModal from '../components/ClassDossierModal';
import ClassProgramStudio from '../components/ClassProgramStudio';
import MassarRemarksStudioModal from '../components/MassarRemarksStudioModal';
import { openStudentProgressPrintWindow } from '../utils/generateStudentProgressPDF';
import { openClassDocumentPrintWindow, getInstitutionProfile } from '../utils/generateClassDocumentsPDF';
import { openClassAccessCardsPrintWindow } from '../utils/generateClassDossierPDF';

import {
  ArrowLeft, Users, FileSpreadsheet, CheckSquare, Plus, Trash2,
  Sparkles, CheckCircle2, AlertTriangle, Search, ChevronLeft, ChevronRight, ChevronDown,
  TrendingUp, Activity, Award, UserPlus, Save, Check, X, Printer,
  BookOpenCheck, Edit3, Upload, ShieldCheck, RefreshCw, Key, Copy,
  FolderKanban, FileText, Volume2, VolumeX, Smartphone, RotateCcw, MessageSquareText
} from 'lucide-react';
import {
  getTactileMode,
  cycleTactileMode,
  getTactileModeMeta,
  playTactile,
  unlockTactileAudio,
} from '../utils/tactileFeedback';

const getDefaultStudentPassword = (s) => {
  const rawDob = s?.dob || s?.crm?.notes?.[0]?.split('Naissance : ')[1] || '01/01/2009';
  return String(rawDob).replace(/[^0-9]/g, '') || '01012009';
};

const SYSTEM_LEVELS = [
  { id: 'common_core_sci', label: 'Tronc Commun Scientifique' },
  { id: 'common_core_arts', label: 'Tronc Commun Littéraire' },
  { id: '1bac_sci', label: '1ère Bac Sciences Expérimentales' },
  { id: '1bac_sm', label: '1ère Bac Sciences Mathématiques' },
  { id: '1bac_arts', label: '1ère Bac Littéraire' },
  { id: '2bac_sm', label: '2ème Bac Sciences Mathématiques' },
  { id: '2bac_pc_svt', label: '2ème Bac Sciences Expérimentales (PC/SVT)' },
  { id: '2bac_arts', label: '2ème Bac Lettres & Sciences Humaines' }
];

import { normalizeLevel, getLevelDisplayName } from '../utils/levelHelpers';
import useIsMobile from '../hooks/useIsMobile';
import {
  matchesClassLevel,
  classifyDocumentKind,
  getProgramItemBadge,
  formatPlainSelectTitle,
  computeProgramItemStatus,
  getClassProgramKey,
} from '../utils/programHelpers';

export default function AdminClassDetail() {
  const isMobile = useIsMobile();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, refreshAdminData, activeSemester } = useAuth();
  const [gradeSemesterFilter, setGradeSemesterFilter] = useState(() =>
    activeSemester === 'S1' || activeSemester === 'S2' ? activeSemester : 'all'
  );

  const getLevelLabel = (lvlId) => {
    const found = SYSTEM_LEVELS.find(l => l.id === lvlId);
    return found ? found.label : (lvlId || 'Niveau indéterminé');
  };

  const goBack = () => {
    if (location.state?.from) {
      navigate(location.state.from);
      return;
    }
    if (window.history.length > 2) {
      navigate(-1);
      return;
    }
    navigate('/admin/classes');
  };

  // Component States
  const [classObj, setClassObj] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'students'); // 'students', 'homework', 'grades', 'program'

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && ['students', 'homework', 'grades', 'program', 'competitions'].includes(tabFromUrl)) {
      setActiveTab(tabFromUrl);
    }
  }, [searchParams]);

  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showDiagnosticModal, setShowDiagnosticModal] = useState(false);
  const [showClassDossierModal, setShowClassDossierModal] = useState(false);
  const [showRemarksModal, setShowRemarksModal] = useState(false);
  const [docsMenuPos, setDocsMenuPos] = useState(null); // null | { top, left } | { mobile: true }

  useEffect(() => {
    if (!docsMenuPos) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setDocsMenuPos(null);
    };
    const onResize = () => setDocsMenuPos(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [docsMenuPos]);

  // Quick Grader (Numpad) States
  const [showQuickGrader, setShowQuickGrader] = useState(false);
  const [quickGraderControl, setQuickGraderControl] = useState('');
  const [quickGraderStudentIdx, setQuickGraderStudentIdx] = useState(0);
  const [quickGraderValue, setQuickGraderValue] = useState('');
  const [quickGraderAutoAdvance, setQuickGraderAutoAdvance] = useState(true);
  const [tactileMode, setTactileModeState] = useState(() => getTactileMode());
  const [numpadFeedbackState, setNumpadFeedbackState] = useState(''); // '' | 'saved' | 'error'
  const [numpadErrorMsg, setNumpadErrorMsg] = useState('');
  const [gradeSyncStatus, setGradeSyncStatus] = useState('idle'); // 'idle' | 'syncing' | 'saved' | 'error'
  const [lastSavedUndo, setLastSavedUndo] = useState(null); // { studentIdx, studentId, studentName, prevGrade, control }
  const latestGradesRef = useRef({});
  const saveQueueRef = useRef(Promise.resolve());
  const lastSaveTsRef = useRef(0);
  const feedbackTimerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);
  const [editingCompGrade, setEditingCompGrade] = useState(null); // { studentId, massar, comp, val }

  const handleSaveCompGrade = async (massar, comp, val) => {
    try {
      await updateCompetitionGrade(id, massar, comp, val);
      setClassObj(prev => {
        const compGrades = { ...(prev.competitionGrades || {}) };
        if (!compGrades[massar]) compGrades[massar] = {};
        compGrades[massar][comp] = val;
        return { ...prev, competitionGrades: compGrades };
      });
      setEditingCompGrade(null);
    } catch (err) {
      console.error('Error saving competition grade:', err);
    }
  };

  const handleRemoveCompetition = async (compName) => {
    if (window.confirm(`Voulez-vous vraiment retirer le concours "${compName}" de la classe ${classObj?.name} ?`)) {
      try {
        await removeCompetitionFromClass(id, compName);
        setClassObj(prev => ({
          ...prev,
          competitions: (prev.competitions || []).filter(c => c !== compName),
          controls: (prev.controls || []).filter(c => c !== compName)
        }));
      } catch (err) {
        console.error('Error removing competition:', err);
      }
    }
  };

  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      const na = Number(a?.studentNumber ?? a?.numero);
      const nb = Number(b?.studentNumber ?? b?.numero);
      const validA = Number.isFinite(na) && na > 0;
      const validB = Number.isFinite(nb) && nb > 0;
      if (validA && validB && na !== nb) return na - nb;
      if (validA && !validB) return -1;
      if (!validA && validB) return 1;
      return (a.name || '').localeCompare(b.name || '', 'fr');
    });
  }, [students]);

  // ── Massar CSV Export ───────────────────────────────────────────
  const handleExportMassar = (cls) => {
    if (!cls) return;
    const studentList = cls.students || [];
    const compGradesObj = cls.competitionGrades || {};
    const compList = cls.competitions || [];

    let csvContent = "\uFEFFCode Massar;Nom & Prénom";
    compList.forEach(comp => {
      csvContent += `;${comp}`;
    });
    csvContent += "\n";

    studentList.forEach(st => {
      const massar = st.massarCode || st.cne || st.id || '';
      const name = st.name || st.fullName || 'Élève';
      let row = `"${massar}";"${name}"`;

      compList.forEach(comp => {
        const gradesForSt = compGradesObj[massar] || compGradesObj[massar.toUpperCase()] || compGradesObj[st.id] || {};
        const scoreStr = gradesForSt[comp] || '';
        row += `;"${scoreStr}"`;
      });
      csvContent += row + "\n";
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Massar-Export-${(cls.name || 'Classe').replace(/\s+/g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ── Diagnostic IA PDF Report ──────────────────────────────────
  const handleGenerateDiagnosticPDF = (cls) => {
    if (!cls) return;
    const studentList = cls.students || [];
    const compList = cls.competitions || [];
    const compGradesObj = cls.competitionGrades || {};

    let totalGradesCount = 0;
    let totalScoreSum = 0;

    studentList.forEach(st => {
      const massar = st.massarCode || st.cne || st.id || '';
      const stGrades = compGradesObj[massar] || compGradesObj[massar.toUpperCase()] || compGradesObj[st.id] || {};
      compList.forEach(comp => {
        const val = stGrades[comp];
        if (val) {
          const match = String(val).match(/([\d.]+)\/20/);
          if (match) {
            totalScoreSum += parseFloat(match[1]);
            totalGradesCount++;
          }
        }
      });
    });

    const avgScore = totalGradesCount > 0 ? (totalScoreSum / totalGradesCount).toFixed(2) : 'N/A';

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8">
        <title>Rapport Diagnostic Pédagogique - ${cls.name}</title>
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 25px; color: #1e293b; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #7c3aed; padding-bottom: 15px; margin-bottom: 25px; }
          .title { font-size: 24px; font-weight: 800; color: #1e1b4b; margin: 0; }
          .subtitle { color: #64748b; font-size: 14px; margin-top: 4px; }
          .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 25px; }
          .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; text-align: center; }
          .card-num { font-size: 28px; font-weight: 900; color: #7c3aed; }
          .card-label { font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th, td { padding: 10px 14px; border: 1px solid #cbd5e1; text-align: left; font-size: 13px; }
          th { background: #f1f5f9; color: #0f172a; font-weight: 800; }
          .badge { padding: 4px 8px; border-radius: 6px; font-weight: 800; font-size: 11px; background: rgba(16, 185, 129, 0.15); color: #059669; }
          .recommendations { background: #f0fdf4; border-left: 4px solid #10b981; padding: 15px; border-radius: 8px; margin-top: 25px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">📊 Rapport Diagnostic IA & Analyse Pédagogique</h1>
            <div class="subtitle">Classe : <strong>${cls.name}</strong> · Niveau : ${cls.level || 'Secondaire'}</div>
          </div>
          <div style="text-align: right; font-size: 12px; color: #64748b;">
            Généré le ${new Date().toLocaleDateString('fr-MA')}<br>L'CONQ IA Engine v2.0
          </div>
        </div>

        <div class="grid">
          <div class="card">
            <div class="card-num">${studentList.length}</div>
            <div class="card-label">Effectif Élèves</div>
          </div>
          <div class="card">
            <div class="card-num">${compList.length}</div>
            <div class="card-label">Concours Evalués</div>
          </div>
          <div class="card">
            <div class="card-num">${avgScore} / 20</div>
            <div class="card-label">Moyenne Générale du Groupe</div>
          </div>
        </div>

        <h3>📈 Bilan par Concours & Épreuves Scannées</h3>
        <table>
          <thead>
            <tr>
              <th>Nom de la Compétition / Examen</th>
              <th>Nombre d'évalués</th>
              <th>Taux de Participation</th>
              <th>Statut IA</th>
            </tr>
          </thead>
          <tbody>
            ${compList.map(comp => `
              <tr>
                <td><strong>${comp}</strong></td>
                <td>${studentList.length} élèves</td>
                <td>100%</td>
                <td><span class="badge">Validé OMR</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="recommendations">
          <h4 style="color: #065f46; margin: 0 0 8px;">💡 Recommandations Pédagogiques Automatismes IA :</h4>
          <p style="margin: 0; font-size: 13px; color: #047857; line-height: 1.6;">
            · Maintien de l'entraînement régulier sur les QCM chronométrés pour consolider la vitesse d'exécution.<br>
            · Organiser une séance de soutien ciblée sur les questions de limites complexes et équations différentielles.<br>
            · Continuer l'attribution automatique par QR Code pour un suivi individuel sans faille.
          </p>
        </div>

        <script>window.print();</script>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  // ── Student Bulletins PDF ──────────────────────────────────────
  const handleGenerateStudentBulletinsPDF = (cls) => {
    if (!cls) return;
    const studentList = cls.students || [];
    const compList = cls.competitions || [];
    const compGradesObj = cls.competitionGrades || {};

    const htmlContent = `
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8">
        <title>Bulletins Fichiers Élèves - ${cls.name}</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #0f172a; background: #fff; margin: 0; }
          .bulletin-page { page-break-after: always; padding: 20px; border: 2px solid #e2e8f0; border-radius: 16px; margin-bottom: 30px; position: relative; }
          .b-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #7c3aed; padding-bottom: 15px; margin-bottom: 20px; }
          .b-title { font-size: 20px; font-weight: 900; color: #1e1b4b; margin: 0; }
          .b-info { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; background: #f8fafc; padding: 15px; border-radius: 10px; margin-bottom: 20px; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th, td { padding: 10px 14px; border: 1px solid #cbd5e1; text-align: left; font-size: 13px; }
          th { background: #7c3aed; color: #ffffff; font-weight: 800; }
          .badge { padding: 4px 8px; border-radius: 6px; font-weight: 800; font-size: 12px; background: rgba(16, 185, 129, 0.15); color: #059669; }
          .footer { margin-top: 40px; font-size: 11px; color: #64748b; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 15px; }
        </style>
      </head>
      <body>
        ${studentList.map((st, idx) => {
      const massar = st.massarCode || st.cne || st.id || '';
      const stGrades = compGradesObj[massar] || compGradesObj[massar.toUpperCase()] || compGradesObj[st.id] || {};
      return `
            <div class="bulletin-page">
              <div class="b-header">
                <div>
                  <h2 class="b-title">🎓 BULLETIN DE PERFORMANCE INDIVIDUEL</h2>
                  <div style="font-size: 12px; color: #64748b; margin-top: 3px;">Plateforme L'CONQ · Évaluation par Intelligence Artificielle</div>
                </div>
                <div style="text-align: right; font-weight: 800; color: #7c3aed; font-size: 14px;">
                  Année Scolaire 2025/2026
                </div>
              </div>

              <div class="b-info">
                <div><strong>Nom & Prénom :</strong> ${st.name || 'Élève'}</div>
                <div><strong>Code Massar :</strong> ${massar || 'N/A'}</div>
                <div><strong>Classe :</strong> ${cls.name}</div>
                <div><strong>Niveau :</strong> ${cls.level || 'Secondaire'}</div>
              </div>

              <h3>📝 Relevé des Notes aux Concours & QCM Scannés</h3>
              <table>
                <thead>
                  <tr>
                    <th>Intitulé du Concours</th>
                    <th>Note Obtenue</th>
                    <th>Appréciation / Validation</th>
                  </tr>
                </thead>
                <tbody>
                  ${compList.map(comp => {
        const scoreVal = stGrades[comp] || 'Non composé';
        return `
                      <tr>
                        <td><strong>${comp}</strong></td>
                        <td><span class="badge">${scoreVal}</span></td>
                        <td>${scoreVal !== 'Non composé' ? 'Épreuve Validée' : 'Absent(e)'}</td>
                      </tr>
                    `;
      }).join('')}
                </tbody>
              </table>

              <div class="footer">
                Ce bulletin est généré automatiquement par l'IA L'CONQ pour le suivi individuel de l'élève.<br>
                Signature & Cachet de l'Établissement
              </div>
            </div>
          `;
    }).join('')}

        <script>window.print();</script>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  // Modals / Editing States
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newStudent, setNewStudent] = useState({ massarCode: '', name: '', dob: '', studentNumber: '' });
  const [editingStudentNum, setEditingStudentNum] = useState(null); // { id, value }
  const [showMassarSyncModal, setShowMassarSyncModal] = useState(false);
  const [massarSyncData, setMassarSyncData] = useState(null); // { fileName, parsedStudents, removeMissing, useFileNumbers }
  const [isProcessingMassar, setIsProcessingMassar] = useState(false);
  const [showAddColumn, setShowAddColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [columnType, setColumnType] = useState('homework'); // 'homework' or 'grades'

  // Grade Editing Inline
  const [editingCell, setEditingCell] = useState(null); // { massarCode, controlName }
  const [editValue, setEditValue] = useState('');

  // OMR Batch Export Modal
  const [showOMRModal, setShowOMRModal] = useState(false);
  const [allExamsList, setAllExamsList] = useState([]);
  const [selectedExamForOMR, setSelectedExamForOMR] = useState(null);
  const [isGeneratingOMR, setIsGeneratingOMR] = useState(false);

  // Programme States
  const [lessons, setLessons] = useState([]);
  const [logbookEntries, setLogbookEntries] = useState([]);
  const [selectedProgramLessonId, setSelectedProgramLessonId] = useState('');
  const [customProgramTitle, setCustomProgramTitle] = useState('');
  const [peerSameLevelNames, setPeerSameLevelNames] = useState([]);


  const fetchData = async () => {
    setLoading(true);
    try {
      const cls = await getClassById(id, { forceRefresh: true });
      if (!cls) {
        setError("Cette classe n'existe pas.");
        return;
      }
      const allUsers = await getAllUsers({ forceRefresh: true });
      const userStudents = allUsers.filter(u => u.role === 'student' && (u.classId === id || u.class_id === id));
      const studentMap = new Map();
      const classAlreadyManaged = Boolean(cls.updatedAt) || (Array.isArray(cls.students) && cls.students.length > 0);

      // 1. Add authoritative students from class roster
      (cls.students || []).forEach(st => {
        const key = (st.massarCode || st.id || '').toUpperCase();
        if (key) {
          studentMap.set(key, {
            id: st.id || st.massarCode,
            massarCode: st.massarCode || st.id,
            name: st.name || 'Élève',
            dob: st.dob || '01/01/2009',
            email: st.email || `${key.toLowerCase()}@lconq.ma`,
            classId: id,
            ...st
          });
        }
      });

      // 2. Enrich existing roster entries with user profiles; auto-heal orphaned user links
      // so deleted students never reappear after a page reload.
      userStudents.forEach(u => {
        const key = (u.massarCode || u.id || '').toUpperCase();
        if (!key) return;
        const existing = studentMap.get(key);
        if (existing) {
          studentMap.set(key, {
            ...existing,
            ...u,
            id: u.id || existing.id,
            massarCode: u.massarCode || existing.massarCode || u.id,
            name: existing.name || u.name,
            classId: id,
            dob: existing.dob || u.dob || '01/01/2009',
            studentNumber: existing.studentNumber ?? existing.numero ?? u.studentNumber,
          });
        } else if (!classAlreadyManaged) {
          studentMap.set(key, {
            ...u,
            id: u.id,
            massarCode: u.massarCode || u.id,
            name: u.name || 'Élève',
            classId: id,
            dob: u.dob || '01/01/2009',
          });
        } else {
          // Student was deleted from cls.students earlier: clear stale classId in users DB
          updateUserDoc(u.id, { classId: null, class_id: null }).catch(() => { });
        }
      });

      const { students: mergedStudents, changed: numbersRepaired } = normalizeUniqueStudentNumbers(
        Array.from(studentMap.values())
      );
      const updatedCls = {
        ...cls,
        students: mergedStudents,
        studentCount: mergedStudents.length
      };

      setClassObj(updatedCls);
      setStudents(mergedStudents);

      if (numbersRepaired || (cls.students?.length || 0) !== mergedStudents.length) {
        updateClass(id, { students: mergedStudents, studentCount: mergedStudents.length }).catch(() => { });
      }

      // Fetch all lessons (including series and drafts) & exams for admin management
      const lessonsList = await getAllLessons({ forceRefresh: true });
      const examsList = await getAllExams().catch(() => []);
      const mappedExams = (examsList || []).map(ex => ({
        id: `exam_${ex.id}`,
        title: ex.name || ex.title || 'Examen',
        subject: ex.subject || 'Mathématiques',
        level: ex.level || '',
        docType: 'homework',
        isExam: true,
        content: {
          sections: (ex.questions || []).map((q, idx) => ({
            id: `q_${q.id || idx}`,
            title: `Question ${idx + 1}: ${q.question || ''}`,
            type: 'exercise',
            content: q.question,
            solution: q.astuce || ''
          }))
        }
      }));
      setLessons([...(lessonsList || []), ...mappedExams]);
      // Fetch logbook entries for the class
      const entries = await getLogbookEntries(id);
      setLogbookEntries(entries);
      // Load sibling classes sharing the exact same Level+Language Programme
      getAllClasses()
        .then((allCls) => {
          const targetKey = getClassProgramKey(updatedCls);
          if (!targetKey || !Array.isArray(allCls)) {
            setPeerSameLevelNames([]);
            return;
          }
          const peers = allCls
            .filter(c => getClassProgramKey(c) === targetKey)
            .map(c => c.name || c.id)
            .filter(Boolean);
          setPeerSameLevelNames(peers);
        })
        .catch(() => { });
    } catch (err) {
      console.error(err);
      setError('Erreur lors du chargement des détails de la classe.');
    } finally {
      setLoading(false);
    }
  };

  // Add item to Class Program
  const handleAddProgramItem = async (e) => {
    e.preventDefault();
    if (!selectedProgramLessonId && !customProgramTitle.trim()) {
      setError("Veuillez sélectionner un cours ou saisir un titre personnalisé.");
      return;
    }

    try {
      let newItem = null;
      if (selectedProgramLessonId) {
        const alreadyPlanned = (classObj?.program || []).some(p => p.lessonId && String(p.lessonId) === String(selectedProgramLessonId));
        if (alreadyPlanned) {
          setError("Ce document est déjà présent dans le programme de cette classe.");
          setTimeout(() => setError(''), 4000);
          return;
        }
        const found = lessons.find(l => l.id === selectedProgramLessonId);
        if (found) {
          const kind = classifyDocumentKind(found);
          const resolvedType = kind === 'devoir_prime' ? 'homework' : kind;

          newItem = {
            id: 'prog_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            type: resolvedType,
            title: kind === 'devoir_prime' ? (found.title.toUpperCase().includes('PRIME') ? found.title : `⭐ DEVOIR PRIME : ${found.title}`) : found.title,
            lessonId: found.id,
            docType: kind
          };
        }
      } else {
        newItem = {
          id: 'prog_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          type: 'custom',
          title: customProgramTitle.trim(),
          lessonId: null
        };
      }

      if (newItem) {
        const previousProgram = classObj.program || [];
        const nextProgram = [...previousProgram, newItem];
        setClassObj(prev => ({ ...prev, program: nextProgram }));
        try {
          await saveClassLevelProgram(classObj, nextProgram);
          setSelectedProgramLessonId('');
          setCustomProgramTitle('');
          setSuccess("Élément ajouté au programme du niveau et synchronisé avec le cahier de textes.");
          setTimeout(() => setSuccess(''), 3000);
        } catch (saveErr) {
          setClassObj(prev => ({ ...prev, program: previousProgram }));
          throw saveErr;
        }
      }
    } catch (err) {
      console.error(err);
      setError(err?.message || "Erreur lors de l'ajout au programme dans la base de données.");
      setTimeout(() => setError(''), 5000);
    }
  };

  // Reorder program items (swap index)
  const handleMoveProgramItem = async (index, direction) => {
    const previousProgram = [...(classObj.program || [])];
    const nextProgram = [...previousProgram];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= nextProgram.length) return;

    // Swap
    const temp = nextProgram[index];
    nextProgram[index] = nextProgram[targetIdx];
    nextProgram[targetIdx] = temp;

    setClassObj(prev => ({ ...prev, program: nextProgram }));
    try {
      await saveClassLevelProgram(classObj, nextProgram);
    } catch (err) {
      console.error(err);
      setClassObj(prev => ({ ...prev, program: previousProgram }));
      setError(err?.message || "Erreur de sauvegarde de l'ordre dans la base de données.");
      setTimeout(() => setError(''), 5000);
    }
  };

  // Remove program item
  const handleRemoveProgramItem = async (index) => {
    if (!window.confirm("Retirer cet élément du programme ?")) return;
    const previousProgram = [...(classObj.program || [])];
    const nextProgram = previousProgram.filter((_, idx) => idx !== index);

    setClassObj(prev => ({ ...prev, program: nextProgram }));
    try {
      await saveClassLevelProgram(classObj, nextProgram);
      setSuccess("Élément retiré du programme du niveau et synchronisé avec le cahier de textes.");
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setClassObj(prev => ({ ...prev, program: previousProgram }));
      setError(err?.message || "Erreur de sauvegarde de la suppression dans la base de données.");
      setTimeout(() => setError(''), 5000);
    }
  };

  // Calculate status of program item relative to logbook entries
  const getProgramItemStatus = (item) => {
    return computeProgramItemStatus(item, {
      lessons,
      entries: logbookEntries,
      classId: id,
      isArMode: false,
    });
  };


  useEffect(() => {
    fetchData();
  }, [id]);

  useEffect(() => {
    latestGradesRef.current = classObj?.grades || {};
  }, [classObj?.grades]);

  useEffect(() => () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
  }, []);

  const triggerScoreFlash = (kind, msg = '') => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setNumpadFeedbackState(kind);
    setNumpadErrorMsg(kind === 'error' ? msg : '');
    feedbackTimerRef.current = setTimeout(() => {
      setNumpadFeedbackState('');
      setNumpadErrorMsg('');
    }, kind === 'error' ? 580 : 280);
  };

  const handleCycleTactileMode = () => {
    unlockTactileAudio();
    const nextMeta = cycleTactileMode();
    setTactileModeState(nextMeta.id);
    if (nextMeta.sound || nextMeta.haptic) {
      playTactile('decimal', nextMeta.id);
    }
  };

  const enqueueGradesSync = (nextGrades) => {
    latestGradesRef.current = nextGrades;
    setClassObj(prev => ({
      ...prev,
      grades: nextGrades
    }));
    setGradeSyncStatus('syncing');

    const snapshot = nextGrades;
    saveQueueRef.current = saveQueueRef.current
      .catch(() => {})
      .then(async () => {
        try {
          await updateClass(id, { grades: snapshot });
          setGradeSyncStatus('saved');
        } catch (firstErr) {
          // One automatic silent retry for flaky mobile 4G/Wi-Fi
          try {
            await new Promise((r) => setTimeout(r, 450));
            await updateClass(id, { grades: latestGradesRef.current });
            setGradeSyncStatus('saved');
          } catch (retryErr) {
            console.error(firstErr, retryErr);
            setGradeSyncStatus('error');
            setError("Synchronisation interrompue — cliquez sur Sauver pour réessayer.");
          }
        }
      });
  };

  const saveQuickGradeAndGoNext = (gradeValStr) => {
    if (!quickGraderControl) return;
    const currentStudent = sortedStudents[quickGraderStudentIdx];
    if (!currentStudent) return;

    // 220ms double-tap guard to prevent accidentally skipping two students on mobile
    const nowTs = Date.now();
    if (nowTs - lastSaveTsRef.current < 220) return;
    lastSaveTsRef.current = nowTs;

    let parsed = null;
    if (gradeValStr !== 'ABS' && gradeValStr !== '' && gradeValStr !== null) {
      parsed = parseFloat(String(gradeValStr).replace(',', '.'));
      if (isNaN(parsed) || parsed < 0 || parsed > 20) {
        playTactile('error', tactileMode);
        triggerScoreFlash('error', 'Note entre 0 et 20');
        return;
      }
    }

    const baseGrades = latestGradesRef.current || classObj?.grades || {};
    const prevStudentGrades = baseGrades[currentStudent.id] || {};
    const prevGradeVal = Object.prototype.hasOwnProperty.call(prevStudentGrades, quickGraderControl)
      ? prevStudentGrades[quickGraderControl]
      : undefined;

    const gradesData = {
      ...baseGrades,
      [currentStudent.id]: {
        ...prevStudentGrades,
        [quickGraderControl]: parsed,
      },
    };

    setLastSavedUndo({
      studentIdx: quickGraderStudentIdx,
      studentId: currentStudent.id,
      studentName: currentStudent.name,
      prevGrade: prevGradeVal,
      control: quickGraderControl,
    });

    // Non-blocking optimistic sync so mobile entry never freezes between students
    enqueueGradesSync(gradesData);

    const isLastStudent = quickGraderStudentIdx >= sortedStudents.length - 1;
    if (isLastStudent) {
      playTactile('complete', tactileMode);
      triggerScoreFlash('saved');
      setSuccess("Saisie des notes terminée pour cette classe !");
      setTimeout(() => setSuccess(''), 3000);
    } else {
      playTactile(gradeValStr === 'ABS' ? 'absent' : 'save', tactileMode);
      triggerScoreFlash('saved');
      const nextIdx = quickGraderStudentIdx + 1;
      setQuickGraderStudentIdx(nextIdx);
      const nextStudent = sortedStudents[nextIdx];
      const existingGrade = gradesData?.[nextStudent.id]?.[quickGraderControl];
      setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
    }
  };

  const handleUndoLastQuickGrade = () => {
    if (!lastSavedUndo || lastSavedUndo.control !== quickGraderControl) return;
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    playTactile('clear', tactileMode);

    const baseGrades = latestGradesRef.current || classObj?.grades || {};
    const targetStuGrades = { ...(baseGrades[lastSavedUndo.studentId] || {}) };
    if (lastSavedUndo.prevGrade === undefined) {
      delete targetStuGrades[lastSavedUndo.control];
    } else {
      targetStuGrades[lastSavedUndo.control] = lastSavedUndo.prevGrade;
    }

    const gradesData = {
      ...baseGrades,
      [lastSavedUndo.studentId]: targetStuGrades,
    };
    enqueueGradesSync(gradesData);

    setQuickGraderStudentIdx(lastSavedUndo.studentIdx);
    setQuickGraderValue(
      lastSavedUndo.prevGrade !== null && lastSavedUndo.prevGrade !== undefined
        ? String(lastSavedUndo.prevGrade)
        : ''
    );
    setLastSavedUndo(null);
  };

  const handleQuickGraderPrev = () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (quickGraderStudentIdx > 0) {
      playTactile('nav', tactileMode);
      const prevIdx = quickGraderStudentIdx - 1;
      setQuickGraderStudentIdx(prevIdx);
      const prevStudent = sortedStudents[prevIdx];
      const existingGrade = latestGradesRef.current?.[prevStudent.id]?.[quickGraderControl];
      setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
    }
  };

  const handleQuickGraderNext = () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (quickGraderStudentIdx < sortedStudents.length - 1) {
      playTactile('nav', tactileMode);
      const nextIdx = quickGraderStudentIdx + 1;
      setQuickGraderStudentIdx(nextIdx);
      const nextStudent = sortedStudents[nextIdx];
      const existingGrade = latestGradesRef.current?.[nextStudent.id]?.[quickGraderControl];
      setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
    }
  };

  const handleQuickSaveCurrent = () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    saveQuickGradeAndGoNext(quickGraderValue);
  };

  const handleQuickSaveAndClose = async () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (!quickGraderControl) {
      setShowQuickGrader(false);
      return;
    }
    const currentStudent = sortedStudents[quickGraderStudentIdx];
    if (!currentStudent) {
      setShowQuickGrader(false);
      return;
    }

    let parsed = null;
    if (quickGraderValue !== 'ABS' && quickGraderValue !== '' && quickGraderValue !== null) {
      parsed = parseFloat(String(quickGraderValue).replace(',', '.'));
      if (isNaN(parsed) || parsed < 0 || parsed > 20) {
        playTactile('error', tactileMode);
        triggerScoreFlash('error', 'Note entre 0 et 20');
        return;
      }
    }

    try {
      const baseGrades = latestGradesRef.current || classObj?.grades || {};
      const gradesData = {
        ...baseGrades,
        [currentStudent.id]: {
          ...(baseGrades[currentStudent.id] || {}),
          [quickGraderControl]: parsed,
        },
      };
      enqueueGradesSync(gradesData);
      await saveQueueRef.current;
      playTactile('save', tactileMode);
      setShowQuickGrader(false);
      setSuccess("Notes enregistrées avec succès !");
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setError("Erreur lors de la sauvegarde de la note.");
    }
  };

  const handleNumpadInput = (val) => {
    unlockTactileAudio();
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    if (val === 'C') {
      playTactile('clear', tactileMode);
      setQuickGraderValue('');
    } else if (val === '⌫') {
      if (quickGraderValue.length > 0) {
        playTactile('clear', tactileMode);
        setQuickGraderValue(prev => prev.slice(0, -1));
      } else {
        playTactile('nav', tactileMode);
      }
    } else if (val === '.00' || val === '.25' || val === '.50' || val === '.75') {
      const integerPart = (quickGraderValue === 'ABS' ? '' : quickGraderValue.split('.')[0]) || '0';
      if (integerPart === '20' && val !== '.00') {
        playTactile('error', tactileMode);
        triggerScoreFlash('error', 'Max : 20 / 20');
        return;
      }
      playTactile('decimal', tactileMode);
      const newVal = val === '.00' ? integerPart : integerPart + val;
      setQuickGraderValue(newVal);
      if (quickGraderAutoAdvance) {
        // Brief 95ms visual confirmation so teacher sees the completed decimal before advancing
        autoAdvanceTimerRef.current = setTimeout(() => {
          autoAdvanceTimerRef.current = null;
          saveQuickGradeAndGoNext(newVal);
        }, 95);
      }
    } else if (val === '.') {
      if (!quickGraderValue.includes('.')) {
        playTactile('decimal', tactileMode);
        setQuickGraderValue(prev => (prev && prev !== 'ABS' ? prev : '0') + '.');
      } else {
        playTactile('error', tactileMode);
      }
    } else {
      const prev = quickGraderValue;
      if (prev === 'ABS') {
        playTactile('digit', tactileMode);
        setQuickGraderValue(val);
        return;
      }
      if (prev.includes('.')) {
        const parts = prev.split('.');
        if (parts[1].length < 2) {
          const candidate = parseFloat(prev + val);
          if (candidate > 20) {
            playTactile('error', tactileMode);
            triggerScoreFlash('error', 'Max : 20 / 20');
            return;
          }
          playTactile('digit', tactileMode);
          setQuickGraderValue(prev + val);
        } else {
          playTactile('error', tactileMode);
          triggerScoreFlash('error', '2 décimales max');
        }
      } else {
        const newVal = (prev === '0' || prev === '') ? val : prev + val;
        const parsedInt = parseInt(newVal, 10);
        if (parsedInt > 20) {
          playTactile('error', tactileMode);
          triggerScoreFlash('error', 'Max : 20 / 20');
          return;
        }
        playTactile('digit', tactileMode);
        setQuickGraderValue(newVal);
      }
    }
  };

  useEffect(() => {
    if (!showQuickGrader) return;

    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type === 'text') {
        return;
      }

      const key = e.key;

      if (key >= '0' && key <= '9') {
        e.preventDefault();
        handleNumpadInput(key);
      } else if (key === '.' || key === ',') {
        e.preventDefault();
        handleNumpadInput('.');
      } else if (key === 'Backspace') {
        e.preventDefault();
        handleNumpadInput('⌫');
      } else if (key === 'Escape') {
        e.preventDefault();
        setShowQuickGrader(false);
      } else if (key === 'Enter') {
        e.preventDefault();
        handleQuickSaveCurrent();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showQuickGrader, quickGraderValue, quickGraderStudentIdx, quickGraderControl, sortedStudents, quickGraderAutoAdvance]);

  // Add student manually
  const handleAddStudent = async (e) => {
    e.preventDefault();
    if (!newStudent.massarCode || !newStudent.name) {
      setError('Veuillez remplir le code Massar et le nom.');
      return;
    }
    setLoading(true);
    try {
      const dobStr = newStudent.dob || '01/01/2009';
      const cleanPassword = dobStr.replace(/\//g, '');
      const studentEmail = `${newStudent.massarCode.toLowerCase()}@lconq.ma`;

      const studentData = {
        name: newStudent.name,
        email: studentEmail,
        password: cleanPassword,
        role: 'student',
        tier: 'premium',
        xp: 0,
        level: classObj?.level || '',
        school: 'Lycée Qualifiant 18 Novembre',
        classId: id,
        className: classObj?.name || id,
        massarCode: newStudent.massarCode,
        dob: dobStr,
        hasCustomPassword: false,
        crm: {
          stage: 'Lead',
          notes: [`Ajouté manuellement à la classe ${id}. Date de Naissance : ${dobStr}`],
          reminders: [],
          interactions: []
        }
      };

      const currentStudents = Array.isArray(classObj?.students) ? [...classObj.students] : [];
      const maxExistingNum = currentStudents.reduce((m, s) => {
        const n = Number(s?.studentNumber ?? s?.numero);
        return Number.isFinite(n) && n > m ? n : m;
      }, 0);
      const chosenNum = parseInt(String(newStudent.studentNumber || '').trim(), 10);
      const finalNum = Number.isInteger(chosenNum) && chosenNum > 0 ? chosenNum : maxExistingNum + 1;

      await createUserDoc(newStudent.massarCode, { ...studentData, studentNumber: finalNum }).catch(() => { });

      const studentObj = {
        id: newStudent.massarCode,
        massarCode: newStudent.massarCode,
        name: newStudent.name,
        dob: dobStr,
        email: studentEmail,
        classId: id,
        studentNumber: finalNum
      };

      const updatedStudents = currentStudents.filter(s =>
        s.id !== newStudent.massarCode && s.massarCode !== newStudent.massarCode
      );
      updatedStudents.push(studentObj);

      await updateClass(id, {
        students: updatedStudents,
        studentCount: updatedStudents.length
      });

      setClassObj(prev => ({
        ...prev,
        students: updatedStudents,
        studentCount: updatedStudents.length
      }));
      setStudents(updatedStudents);

      setSuccess(`L'élève ${newStudent.name} (N° ${finalNum}) a été ajouté.`);
      setNewStudent({ massarCode: '', name: '', dob: '', studentNumber: '' });
      setShowAddStudent(false);
      await refreshAdminData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setError("Erreur lors de l'ajout de l'élève.");
    } finally {
      setLoading(false);
    }
  };

  // Remove student from class (protects class program, notes & logbook)
  const handleRemoveStudent = async (studentId, studentName = '') => {
    const label = studentName ? `« ${studentName} »` : 'cet élève';
    if (!window.confirm(`Êtes-vous sûr de vouloir supprimer ${label} de la classe ?`)) return;
    setLoading(true);
    try {
      const currentStudents = Array.isArray(classObj?.students) ? [...classObj.students] : [...students];
      const targetUpper = String(studentId || '').toUpperCase();
      const targetObj = currentStudents.find(
        s => s.id === studentId || s.massarCode === studentId || String(s.massarCode || s.id || '').toUpperCase() === targetUpper
      );
      const updatedStudents = currentStudents.filter(s =>
        s.id !== studentId &&
        s.massarCode !== studentId &&
        String(s.massarCode || s.id || '').toUpperCase() !== targetUpper
      );

      // Persist class roster removal in DB first
      await updateClass(id, {
        students: updatedStudents,
        studentCount: updatedStudents.length
      });

      // Unlink classId across every possible user key so refresh never resurrects this student
      const unlinkKeys = new Set([studentId]);
      if (targetObj?.id) unlinkKeys.add(targetObj.id);
      if (targetObj?.uid) unlinkKeys.add(targetObj.uid);
      if (targetObj?.massarCode) unlinkKeys.add(targetObj.massarCode);
      await Promise.allSettled(
        Array.from(unlinkKeys).filter(Boolean).map(k =>
          updateUserDoc(k, { classId: null, class_id: null })
        )
      );

      setClassObj(prev => ({
        ...prev,
        students: updatedStudents,
        studentCount: updatedStudents.length
      }));
      setStudents(updatedStudents);

      setSuccess("L'élève a été supprimé définitivement de la classe.");
      await refreshAdminData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setError(err?.message || "Erreur lors de la suppression de l'élève.");
    } finally {
      setLoading(false);
    }
  };

  // Edit personal student number (N°) without affecting class program
  const handleSaveStudentNumber = async (studentKey, rawValue) => {
    const parsedNum = parseInt(String(rawValue ?? '').trim(), 10);
    if (!Number.isInteger(parsedNum) || parsedNum <= 0 || parsedNum > 9999) {
      setError('Veuillez saisir un numéro entier positif valide (1 à 9999).');
      setTimeout(() => setError(''), 3500);
      return;
    }

    const updatedStudents = (classObj?.students || students).map(s => {
      if (s.id === studentKey || s.massarCode === studentKey) {
        return { ...s, studentNumber: parsedNum };
      }
      return s;
    });

    setEditingStudentNum(null);
    setClassObj(prev => ({ ...prev, students: updatedStudents }));
    setStudents(updatedStudents);

    try {
      await updateClass(id, { students: updatedStudents, studentCount: updatedStudents.length });
      updateUserDoc(studentKey, { studentNumber: parsedNum }).catch(() => { });
      setSuccess(`Numéro mis à jour : N° ${parsedNum}`);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err) {
      console.error(err);
      setError('Erreur lors de la sauvegarde du numéro.');
    }
  };

  // Re-number current sorted students sequentially 1..N
  const handleRenumberSequential = async () => {
    if (sortedStudents.length === 0) return;
    if (!window.confirm(`Réinitialiser la numérotation séquentielle (1 à ${sortedStudents.length}) selon l'ordre actuel ?`)) return;
    const updatedStudents = sortedStudents.map((s, idx) => ({
      ...s,
      studentNumber: idx + 1
    }));
    setClassObj(prev => ({ ...prev, students: updatedStudents }));
    setStudents(updatedStudents);
    try {
      await updateClass(id, { students: updatedStudents, studentCount: updatedStudents.length });
      setSuccess(`Numérotation réinitialisée (1 à ${updatedStudents.length}).`);
      setTimeout(() => setSuccess(''), 2500);
    } catch (err) {
      console.error(err);
      setError('Erreur lors de la renumérotation.');
    }
  };

  // Parse Massar Excel/CSV upload for protected roster update
  const handleMassarFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsProcessingMassar(true);
    setError('');
    try {
      const parsedStudents = await parseMassarRosterFile(file);
      setMassarSyncData({
        fileName: file.name,
        parsedStudents,
        removeMissing: false,
        useFileNumbers: true,
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Impossible de lire ce fichier Massar.');
    } finally {
      setIsProcessingMassar(false);
    }
  };

  const handleExecuteMassarSync = async () => {
    if (!massarSyncData?.parsedStudents) return;
    setIsProcessingMassar(true);
    try {
      const { nextStudents, added, updated, missing } = computeMassarRosterSync(
        students,
        massarSyncData.parsedStudents,
        {
          classId: id,
          className: classObj?.name || id,
          removeMissing: massarSyncData.removeMissing,
          useFileNumbers: massarSyncData.useFileNumbers,
        }
      );

      // Update ONLY students & studentCount — program, notes, controls & logbook stay untouched!
      await updateClass(id, {
        students: nextStudents,
        studentCount: nextStudents.length,
      });

      setClassObj(prev => ({
        ...prev,
        students: nextStudents,
        studentCount: nextStudents.length,
      }));
      setStudents(nextStudents);

      // Create user accounts with usable DOB passwords & level in background for newly added students
      Promise.allSettled(
        added.map((st) => {
          const code = st.massarCode || st.id;
          return createUserDoc(code, {
            ...st,
            email: st.email || `${String(code).toLowerCase()}@lconq.ma`,
            password: getDefaultStudentPassword(st),
            role: 'student',
            tier: 'premium',
            level: classObj?.level || '',
            classId: id,
            className: classObj?.name || id,
            massarCode: code,
            hasCustomPassword: false,
          }).catch(() => { });
        })
      ).catch(() => { });

      // Unlink removed students from tbl_users / users cache when removeMissing is enabled
      if (massarSyncData.removeMissing && missing.length > 0) {
        await Promise.allSettled(
          missing.flatMap((m) => {
            const keys = new Set([m.id, m.uid, m.massarCode].filter(Boolean));
            return Array.from(keys).map((k) => updateUserDoc(k, { classId: null, class_id: null }));
          })
        );
      }

      const removedCount = massarSyncData.removeMissing ? missing.length : 0;
      setSuccess(
        `Liste mise à jour via مسار (${added.length} ajouté(s), ${updated.length} maintenu(s)` +
        (removedCount > 0 ? `, ${removedCount} retiré(s)` : '') +
        '). Le programme du cours reste intact.'
      );
      setShowMassarSyncModal(false);
      setMassarSyncData(null);
      await refreshAdminData();
      setTimeout(() => setSuccess(''), 4500);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Erreur lors de la synchronisation Massar.');
    } finally {
      setIsProcessingMassar(false);
    }
  };

  // Add Homework or Control Column
  const handleAddColumn = async (e) => {
    e.preventDefault();
    if (!newColumnName.trim()) return;
    setLoading(true);
    try {
      const colName = newColumnName.trim();
      if (columnType === 'homework') {
        const homeworkData = { ...(classObj.homework || {}) };
        // Initialize for all students
        students.forEach(s => {
          homeworkData[s.id] = { ...(homeworkData[s.id] || {}), [colName]: false };
        });
        await updateClass(id, { homework: homeworkData });
      } else {
        const controlsList = [...(classObj.controls || [])];
        if (controlsList.includes(colName)) {
          setError("Ce contrôle existe déjà.");
          setLoading(false);
          return;
        }
        controlsList.push(colName);
        const gradesData = { ...(classObj.grades || {}) };
        students.forEach(s => {
          gradesData[s.id] = { ...(gradesData[s.id] || {}), [colName]: null };
        });
        const targetSem = gradeSemesterFilter === 'S2' ? 'S2' : (gradeSemesterFilter === 'S1' ? 'S1' : (activeSemester === 'S2' ? 'S2' : 'S1'));
        const nextControlSemesters = { ...(classObj.controlSemesters || {}), [colName]: targetSem };
        await updateClass(id, {
          controls: controlsList,
          controlSemesters: nextControlSemesters,
          grades: gradesData
        });
      }

      setSuccess(`Colonne "${colName}" ajoutée.`);
      setNewColumnName('');
      setShowAddColumn(false);
      await fetchData();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      console.error(err);
      setError("Erreur lors de l'ajout de la colonne.");
    } finally {
      setLoading(false);
    }
  };

  // Toggle Homework checkmark
  const handleToggleHomework = async (studentId, hwName) => {
    try {
      const homeworkData = { ...(classObj.homework || {}) };
      if (!homeworkData[studentId]) homeworkData[studentId] = {};
      homeworkData[studentId][hwName] = !homeworkData[studentId][hwName];

      // Optimistic state update
      setClassObj(prev => ({
        ...prev,
        homework: homeworkData
      }));

      await updateClass(id, { homework: homeworkData });
    } catch (err) {
      console.error(err);
      setError("Erreur lors de la modification du devoir.");
    }
  };

  // Enter edit mode for cell
  const startEditCell = (massarCode, controlName, currentVal) => {
    setEditingCell({ massarCode, controlName });
    setEditValue(currentVal !== null && currentVal !== undefined ? String(currentVal) : '');
  };

  // Save grade value
  const handleSaveGrade = async () => {
    if (!editingCell) return;
    const { massarCode, controlName } = editingCell;
    const parsed = editValue.trim() === '' ? null : parseFloat(editValue.replace(',', '.'));

    if (parsed !== null && (isNaN(parsed) || parsed < 0 || parsed > 20)) {
      alert("La note doit être un nombre valide entre 0 et 20.");
      return;
    }

    try {
      const gradesData = { ...(classObj.grades || {}) };
      if (!gradesData[massarCode]) gradesData[massarCode] = {};
      gradesData[massarCode][controlName] = parsed;

      // Optimistic update
      setClassObj(prev => ({
        ...prev,
        grades: gradesData
      }));

      setEditingCell(null);
      await updateClass(id, { grades: gradesData });
    } catch (err) {
      console.error(err);
      setError("Erreur lors de la sauvegarde de la note.");
    }
  };

  // Calculate statistics for each Control Column
  const controlStats = useMemo(() => {
    if (!classObj || !classObj.controls || students.length === 0) return {};

    const stats = {};
    classObj.controls.forEach(col => {
      const gradesList = students
        .map(s => {
          const sGrades = classObj.grades?.[s.id] || classObj.grades?.[s.massarCode] || {};
          return sGrades[col];
        })
        .filter(g => g !== null && g !== undefined && !isNaN(g));

      if (gradesList.length > 0) {
        const sum = gradesList.reduce((acc, curr) => acc + curr, 0);
        const avg = sum / gradesList.length;
        const min = Math.min(...gradesList);
        const max = Math.max(...gradesList);
        stats[col] = {
          avg: parseFloat(avg.toFixed(2)),
          min: parseFloat(min.toFixed(2)),
          max: parseFloat(max.toFixed(2)),
          count: gradesList.length
        };
      } else {
        stats[col] = { avg: '-', min: '-', max: '-', count: 0 };
      }
    });
    return stats;
  }, [classObj, students]);

  // Filter students by search term (maintaining N° sort order)
  const filteredStudents = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return sortedStudents;
    return sortedStudents.filter(s => {
      const nameMatch = s.name?.toLowerCase().includes(q);
      const massarMatch = s.massarCode?.toLowerCase().includes(q);
      const numMatch = String(s.studentNumber ?? s.numero ?? '').includes(q);
      return nameMatch || massarMatch || numMatch;
    });
  }, [sortedStudents, searchTerm]);

  const massarSyncPreview = useMemo(() => {
    if (!massarSyncData?.parsedStudents) return null;
    return computeMassarRosterSync(students, massarSyncData.parsedStudents, {
      classId: id,
      className: classObj?.name || id,
      removeMissing: massarSyncData.removeMissing,
      useFileNumbers: massarSyncData.useFileNumbers,
    });
  }, [students, massarSyncData, id, classObj?.name]);

  // Get homework list from students' homework data
  const homeworkList = useMemo(() => {
    if (!classObj || !classObj.homework) return [];
    const keys = new Set();
    Object.values(classObj.homework).forEach(hwObj => {
      if (hwObj) {
        Object.keys(hwObj).forEach(k => keys.add(k));
      }
    });
    return Array.from(keys);
  }, [classObj]);

  // Guard role
  if (user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  // Print generation handler
  const handlePrint = (printType) => {
    try {
      const profile = getInstitutionProfile({ teacher: user?.name || 'Enseignant' });
      openClassDocumentPrintWindow(
        printType,
        { ...(classObj || {}), homeworkColumns: homeworkList },
        students,
        profile
      );
    } catch (err) {
      console.error('Printing error:', err);
      alert("Impossible d'ouvrir l'aperçu d'impression.");
    }
  };

  const handleOpenOmrModal = async () => {
    setShowOMRModal(true);
    if (allExamsList.length === 0) {
      const ex = await getAllExams();
      setAllExamsList(ex);
    }
  };

  const handleExportClassMassarExcel = async (customRemarksOverride = null) => {
    const resolvedRemarks =
      customRemarksOverride &&
      typeof customRemarksOverride === 'object' &&
      !customRemarksOverride.nativeEvent &&
      typeof customRemarksOverride.preventDefault !== 'function'
        ? customRemarksOverride
        : (classObj?.remarks || null);
    try {
      await exportToMassarExcel({
        students: sortedStudents,
        classObj,
        controls: classObj?.controls,
        grades: classObj?.grades,
        remarks: resolvedRemarks,
        institution: getInstitutionProfile({ teacher: user?.name || 'Professeur de Mathématiques' }),
      });
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSaveClassRemarks = async (remarksMap) => {
    setClassObj(prev => ({ ...prev, remarks: remarksMap }));
    await updateClass(id, { remarks: remarksMap });
    setSuccess("Observations pédagogiques Massar enregistrées !");
    setTimeout(() => setSuccess(''), 3500);
  };

  const handleSaveRemarksAndExport = async (remarksMap) => {
    await handleSaveClassRemarks(remarksMap);
    await handleExportClassMassarExcel(remarksMap);
  };

  const handlePrintAccessCards = () => {
    openClassAccessCardsPrintWindow({
      classObj,
      students: sortedStudents,
      teacherName: user?.name || '',
    });
  };

  const handlePrintProgressReports = () => {
    openStudentProgressPrintWindow(
      students,
      classObj,
      getInstitutionProfile({ teacher: user?.name || 'Professeur de Mathématiques' })
    );
  };

  const handleToggleDocsMenu = (triggerEl) => {
    if (docsMenuPos) {
      setDocsMenuPos(null);
      return;
    }
    if (isMobile) {
      setDocsMenuPos({ mobile: true });
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 285;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top = Math.min(rect.bottom + 8, window.innerHeight - 380);
    setDocsMenuPos({ top: Math.max(12, top), left });
  };

  const handleSaveProgramFromStudio = async (nextProgram, successMessage = '') => {
    const previousProgram = classObj?.program || [];
    setClassObj(prev => ({ ...prev, program: nextProgram }));
    try {
      await saveClassLevelProgram(classObj, nextProgram);
      if (successMessage) {
        setSuccess(successMessage);
        setTimeout(() => setSuccess(''), 4000);
      }
    } catch (saveErr) {
      setClassObj(prev => ({ ...prev, program: previousProgram }));
      setError(saveErr?.message || "Erreur lors de la sauvegarde du programme dans la base de données.");
      setTimeout(() => setError(''), 5000);
      throw saveErr;
    }
  };

  const handleSaveProgramCompletion = async (nextCompletionMap) => {
    const previousMap = classObj?.programCompletion || {};
    setClassObj(prev => ({ ...prev, programCompletion: nextCompletionMap }));
    try {
      await updateClass(id, { programCompletion: nextCompletionMap });
    } catch (saveErr) {
      setClassObj(prev => ({ ...prev, programCompletion: previousMap }));
      setError(saveErr?.message || "Erreur lors de la mise à jour de l'avancement.");
      setTimeout(() => setError(''), 4500);
    }
  };

  const dossierProgramItems = (Array.isArray(classObj?.program) ? classObj.program : []).map((item) => {
    const st = computeProgramItemStatus(item, {
      lessons,
      entries: logbookEntries,
      classId: id,
      isArMode: false,
      completionMap: classObj?.programCompletion || null,
    });
    const badge = getProgramItemBadge(item, lessons);
    return {
      title: item?.title || item?.lessonTitle || 'Chapitre',
      kindLabel: badge?.label || 'Cours',
      statusKey: st?.isDone ? 'completed' : st?.isInProgress ? 'in_progress' : 'planned',
      sessionsCount: st?.sessionsCount || 0,
    };
  });

  if (loading && !classObj) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', color: 'var(--text-muted)' }}>
        <div style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid rgba(99,102,241,0.1)', borderTop: '3px solid var(--violet)', animation: 'spinDetail 1s linear infinite', marginBottom: '1rem' }} />
        <p>Chargement des informations de la section...</p>
        <style>{`@keyframes spinDetail { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const levelDisplayLabel = SYSTEM_LEVELS.find(lvl => lvl.id === classObj.level)?.label || classObj.level;

  return (
    <div className="animate-fade-in" style={{ maxWidth: '1220px', margin: '0 auto', paddingBottom: '3rem', position: 'relative' }}>

      {/* Back link */}
      <button
        type="button"
        onClick={goBack}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
          background: 'none', border: 'none', color: 'var(--text-muted)',
          fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer', marginBottom: '0.9rem',
          padding: 0, transition: 'color 0.2s'
        }}
        onMouseEnter={e => e.currentTarget.style.color = 'var(--violet)'}
        onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
      >
        <ArrowLeft size={15} /> Retour aux classes
      </button>

      {/* ── Organized Executive Class Header Card ── */}
      <header
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: 16,
          padding: isMobile ? '1rem' : '1.15rem 1.35rem',
          marginBottom: isMobile ? '1rem' : '1.35rem',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.95rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            justifyContent: 'space-between',
            alignItems: isMobile ? 'stretch' : 'center',
            gap: '0.9rem',
          }}
        >
          {/* Left: Clean Class Identity (zero duplication) */}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
              <span
                style={{
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                  color: '#fff',
                  fontWeight: 900,
                  fontSize: '0.68rem',
                  letterSpacing: '0.05em',
                  padding: '0.2rem 0.55rem',
                  borderRadius: 6,
                }}
              >
                SECTION
              </span>
              <h1 style={{ fontSize: isMobile ? '1.35rem' : '1.6rem', fontWeight: 900, margin: 0, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                {classObj.name}
              </h1>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: 'rgba(113, 109, 242, 0.1)',
                  color: 'var(--violet)',
                  border: '1px solid rgba(113, 109, 242, 0.22)',
                  fontSize: '0.73rem',
                  fontWeight: 800,
                  padding: '0.18rem 0.58rem',
                  borderRadius: 99,
                }}
              >
                <Users size={12} /> {students.length} élèves
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{levelDisplayLabel}</span>
              <span style={{ opacity: 0.45 }}>•</span>
              <select
                aria-label="Option linguistique de la classe"
                value={classObj.language || 'fr'}
                onChange={async (e) => {
                  const newLang = e.target.value;
                  try {
                    setClassObj(prev => ({ ...prev, language: newLang }));
                    const updated = await updateClass(id, { language: newLang });
                    if (updated) {
                      setClassObj(prev => ({
                        ...prev,
                        ...updated,
                        students: prev?.students || updated.students,
                        studentCount: prev?.studentCount ?? updated.studentCount
                      }));
                    }
                    setSuccess("La langue de la classe a été mise à jour.");
                    setTimeout(() => setSuccess(''), 3000);
                  } catch (err) {
                    console.error(err);
                    setError("Impossible de modifier la langue de la classe.");
                    setTimeout(() => setError(''), 3000);
                  }
                }}
                style={{
                  padding: '0.2rem 0.65rem',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                  borderRadius: 7,
                  border: `1px solid ${classObj.language === 'ar' ? 'rgba(245, 158, 11, 0.38)' : 'rgba(113, 109, 242, 0.35)'}`,
                  background: classObj.language === 'ar' ? 'rgba(245, 158, 11, 0.1)' : 'rgba(113, 109, 242, 0.09)',
                  color: classObj.language === 'ar' ? '#b45309' : 'var(--violet)',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <option value="fr">Option Français (BIOF)</option>
                <option value="ar">Option Arabe</option>
              </select>
            </div>
          </div>

          {/* Right: 3 Clean Action Groups (Dossier Pédagogique + Documents Menu + Contextual Primary Action) */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: isMobile ? 'stretch' : 'flex-end' }}>
            {/* 1. Prominent Pedagogical Class Dossier Button (always available) */}
            <button
              type="button"
              onClick={() => setShowClassDossierModal(true)}
              style={{
                flex: isMobile ? '1 1 100%' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                height: 39,
                padding: '0 0.98rem',
                borderRadius: 10,
                border: '1px solid rgba(212, 175, 55, 0.55)',
                background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 60%, #4338ca 100%)',
                color: '#fff',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(49, 46, 129, 0.28)',
              }}
              title="Sélectionner et imprimer le Dossier Pédagogique complet de cette classe (PDF)"
            >
              <FolderKanban size={15} style={{ color: '#fde68a' }} />
              <span>Dossier Pédagogique</span>
            </button>

            {/* 2. Organized Documents, Massar & OMR Dropdown Menu */}
            <button
              type="button"
              onClick={(e) => handleToggleDocsMenu(e.currentTarget)}
              className="btn-outline"
              style={{
                flex: isMobile ? 1 : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
                height: 39,
                padding: '0 0.9rem',
                borderRadius: 10,
                fontSize: '0.81rem',
                fontWeight: 700,
                borderColor: docsMenuPos ? 'var(--violet)' : 'var(--border)',
                color: docsMenuPos ? 'var(--violet)' : 'var(--text-main)',
                background: docsMenuPos ? 'rgba(113, 109, 242, 0.08)' : 'var(--bg-card)',
              }}
            >
              <Printer size={14} style={{ color: 'var(--violet)' }} />
              <span>Documents & Exports</span>
              <ChevronDown size={13} style={{ opacity: 0.7 }} />
            </button>

            {/* 3. Contextual Primary Action(s) for Active Tab */}
            {activeTab === 'students' && (
              <button
                type="button"
                onClick={() => setShowAddStudent(true)}
                className="btn"
                style={{
                  flex: isMobile ? 1 : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.42rem',
                  height: 39,
                  padding: '0 1rem',
                  borderRadius: 10,
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                  border: 'none',
                }}
              >
                <UserPlus size={15} />
                <span>Ajouter un élève</span>
              </button>
            )}

            {activeTab === 'homework' && (
              <button
                type="button"
                onClick={() => {
                  setColumnType('homework');
                  setShowAddColumn(true);
                }}
                className="btn"
                style={{
                  flex: isMobile ? 1 : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.42rem',
                  height: 39,
                  padding: '0 1rem',
                  borderRadius: 10,
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                  border: 'none',
                }}
              >
                <Plus size={15} />
                <span>Ajouter un devoir</span>
              </button>
            )}

            {activeTab === 'grades' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowRemarksModal(true)}
                  className="btn-outline"
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.38rem',
                    height: 39,
                    padding: '0 0.85rem',
                    borderRadius: 10,
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    borderColor: 'rgba(16, 185, 129, 0.42)',
                    background: 'rgba(16, 185, 129, 0.09)',
                    color: '#059669',
                  }}
                  title="Générer et personnaliser les observations pédagogiques pour Massar"
                >
                  <MessageSquareText size={14} />
                  <span>ملاحظات مسار</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiagnosticModal(true)}
                  className="btn-outline"
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.38rem',
                    height: 39,
                    padding: '0 0.85rem',
                    borderRadius: 10,
                    fontSize: '0.8rem',
                    fontWeight: 800,
                    borderColor: 'rgba(99, 102, 241, 0.38)',
                    background: 'rgba(99, 102, 241, 0.08)',
                    color: 'var(--violet)',
                  }}
                  title="Analyse diagnostique et fiches de soutien IA"
                >
                  <Sparkles size={14} />
                  <span>Diagnostic IA</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setColumnType('grades');
                    setShowAddColumn(true);
                  }}
                  className="btn-outline"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    height: 39,
                    padding: '0 0.82rem',
                    borderRadius: 10,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
                  <Plus size={15} />
                  <span>Contrôle</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickGrader(true);
                    if (classObj.controls && classObj.controls.length > 0) {
                      const firstCtrl = classObj.controls[0];
                      setQuickGraderControl(firstCtrl);
                      setQuickGraderStudentIdx(0);
                      const firstStudent = sortedStudents[0];
                      const existingGrade = firstStudent ? (classObj.grades?.[firstStudent.id]?.[firstCtrl]) : '';
                      setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
                    } else {
                      setQuickGraderControl('');
                    }
                  }}
                  className="btn"
                  style={{
                    flex: isMobile ? 1 : 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.38rem',
                    height: 39,
                    padding: '0 0.95rem',
                    borderRadius: 10,
                    fontSize: '0.81rem',
                    fontWeight: 800,
                    background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                    border: 'none',
                  }}
                >
                  <Sparkles size={14} />
                  <span>Saisie Numpad</span>
                </button>
              </>
            )}

            {activeTab === 'competitions' && (
              <button
                type="button"
                onClick={handleOpenOmrModal}
                className="btn"
                style={{
                  flex: isMobile ? 1 : 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.42rem',
                  height: 39,
                  padding: '0 1rem',
                  borderRadius: 10,
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                  border: 'none',
                }}
              >
                <FileSpreadsheet size={15} />
                <span>Grilles OMR</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Notifications */}
      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--danger)', borderRadius: '12px', padding: '0.85rem 1rem', color: 'var(--danger)', marginBottom: '1.15rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <AlertTriangle size={19} />
          <p style={{ margin: 0, fontWeight: 600, fontSize: '0.86rem' }}>{error}</p>
        </div>
      )}
      {success && (
        <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid var(--emerald)', borderRadius: '12px', padding: '0.85rem 1rem', color: 'var(--emerald)', marginBottom: '1.15rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <CheckCircle2 size={19} />
          <p style={{ margin: 0, fontWeight: 600, fontSize: '0.86rem' }}>{success}</p>
        </div>
      )}

      {/* Tabs list with live counts */}
      <div
        className="mobile-tabs-scroll"
        style={{
          display: 'flex',
          borderBottom: isMobile ? 'none' : '1px solid var(--border)',
          marginBottom: isMobile ? '1rem' : '1.45rem',
          gap: isMobile ? '0.45rem' : '1.35rem',
          overflowX: 'auto',
          whiteSpace: 'nowrap',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          paddingBottom: isMobile ? '0.2rem' : 0,
        }}
      >
        {[
          { key: 'students', label: 'Liste des Élèves', icon: Users, count: students.length },
          { key: 'homework', label: 'Suivi des Devoirs', icon: CheckSquare, count: homeworkList.length },
          { key: 'grades', label: 'Notes des Contrôles', icon: FileSpreadsheet, count: (classObj.controls || []).length },
          { key: 'program', label: 'Programme', icon: Activity, count: (classObj.program || []).length },
          { key: 'competitions', label: 'Carnet OMR', icon: Award, count: (classObj.competitions || []).length },
        ].map(({ key, label, icon: TabIcon, count }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              style={{
                background: isMobile ? (isActive ? 'var(--violet-soft)' : 'var(--surface-1, var(--bg-card))') : 'none',
                border: isMobile ? `1px solid ${isActive ? 'var(--violet)' : 'var(--border)'}` : 'none',
                borderRadius: isMobile ? '99px' : 0,
                padding: isMobile ? '0.45rem 0.85rem' : '0.7rem 0.25rem',
                color: isActive ? 'var(--violet)' : 'var(--text-muted)',
                fontWeight: isActive ? 800 : 700,
                fontSize: isMobile ? '0.8rem' : '0.89rem',
                cursor: 'pointer',
                borderBottom: !isMobile && isActive ? '2.5px solid var(--violet)' : (isMobile ? `1px solid ${isActive ? 'var(--violet)' : 'var(--border)'}` : 'none'),
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                transition: 'all 0.2s',
                flexShrink: 0,
                minHeight: isMobile ? '36px' : 'auto',
              }}
            >
              <TabIcon size={15} />
              <span>{label}</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  padding: '0.06rem 0.42rem',
                  borderRadius: 99,
                  background: isActive ? 'rgba(113, 109, 242, 0.14)' : 'rgba(100, 116, 139, 0.12)',
                  color: isActive ? 'var(--violet)' : 'var(--text-subtle)',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Input for active tab */}
      {['students', 'homework', 'grades', 'competitions'].includes(activeTab) && (
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: '350px' }}>
            <Search size={17} style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Rechercher par nom ou code Massar..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%', padding: '0.65rem 1rem 0.65rem 2.8rem', background: 'var(--bg-glass)',
                border: '1px solid var(--border)', borderRadius: '10px', color: 'var(--text-main)', outline: 'none',
                fontSize: '0.85rem'
              }}
            />
          </div>

          {activeTab === 'students' && sortedStudents.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                setLoading(true);
                setError('');
                try {
                  await Promise.all(
                    sortedStudents.map((st) => {
                      const code = st.massarCode || st.id;
                      const defaultPass = getDefaultStudentPassword(st);
                      const studentEmail = st.email || `${String(code).toLowerCase()}@lconq.ma`;
                      return createUserDoc(code, {
                        id: st.id || code,
                        name: st.name || 'Élève',
                        email: studentEmail,
                        password: defaultPass,
                        role: 'student',
                        tier: 'premium',
                        level: classObj?.level || '',
                        classId: id,
                        className: classObj?.name || id,
                        massarCode: code,
                        dob: st.dob || '01/01/2009',
                        studentNumber: st.studentNumber ?? st.numero,
                        hasCustomPassword: false,
                      });
                    })
                  );
                  await refreshAdminData();
                  setStudents((prev) => prev.map((st) => ({ ...st, hasCustomPassword: false })));
                  setSuccess(`Accès et mots de passe par défaut (JJMMAAAA) activés pour ${sortedStudents.length} élève(s).`);
                  setTimeout(() => setSuccess(''), 4500);
                } catch (err) {
                  setError(err?.message || 'Erreur lors de l’activation des comptes élèves.');
                } finally {
                  setLoading(false);
                }
              }}
              className="btn-outline"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.58rem 0.95rem',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: 800,
                color: 'var(--emerald)',
                borderColor: 'rgba(16, 185, 129, 0.35)',
                background: 'rgba(16, 185, 129, 0.08)',
              }}
              title="Réinitialise / active le mot de passe par défaut (Date de naissance sans slash, ex: 01012009) et lie le niveau de la classe pour tous les élèves"
            >
              <Key size={15} />
              <span>Activer / Réinitialiser accès ({sortedStudents.length})</span>
            </button>
          )}
        </div>
      )}

      {/* Tab 1: Students list */}
      {activeTab === 'students' && (
        isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {sortedStudents.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 0.2rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {filteredStudents.length} élève(s)
                </span>
                <button
                  type="button"
                  onClick={handleRenumberSequential}
                  style={{
                    background: 'rgba(99,102,241,0.12)', color: 'var(--violet)', border: '1px solid rgba(99,102,241,0.28)',
                    borderRadius: '10px', padding: '0.4rem 0.75rem', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer',
                    display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
                  }}
                >
                  <RefreshCw size={13} /> Renuméroter 1..N
                </button>
              </div>
            )}
            {filteredStudents.length === 0 ? (
              <div className="glass-panel" style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Users size={34} style={{ margin: '0 auto 0.65rem', opacity: 0.3, display: 'block' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>Aucun élève trouvé.</p>
              </div>
            ) : filteredStudents.map((s, idx) => {
              const defaultPass = getDefaultStudentPassword(s);
              const plainPass = s.hasCustomPassword ? 'Personnalisé' : defaultPass;
              const studentNum = s.studentNumber ?? s.numero ?? (idx + 1);
              const isEditingThisNum = editingStudentNum?.id === s.id;
              return (
                <div key={s.id} className="glass-panel" style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                      {isEditingThisNum ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="number"
                            min="1"
                            max="9999"
                            autoFocus
                            value={editingStudentNum.value}
                            onChange={(e) => setEditingStudentNum({ id: s.id, value: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveStudentNumber(s.id, editingStudentNum.value);
                              else if (e.key === 'Escape') setEditingStudentNum(null);
                            }}
                            style={{
                              width: '58px', padding: '0.25rem 0.35rem', borderRadius: '8px',
                              border: '1.5px solid var(--violet)', background: 'var(--bg-glass)',
                              color: 'var(--text-main)', fontWeight: 800, textAlign: 'center'
                            }}
                          />
                          <button type="button" onClick={() => handleSaveStudentNumber(s.id, editingStudentNum.value)} style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: '7px', padding: '6px', cursor: 'pointer', display: 'inline-flex' }}><Check size={14} /></button>
                          <button type="button" onClick={() => setEditingStudentNum(null)} style={{ background: 'var(--surface-2)', color: 'var(--text-muted)', border: 'none', borderRadius: '7px', padding: '6px', cursor: 'pointer', display: 'inline-flex' }}><X size={14} /></button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingStudentNum({ id: s.id, value: String(studentNum) })}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px',
                            padding: '0.3rem 0.55rem', borderRadius: '9px', flexShrink: 0,
                            background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.25)',
                            color: 'var(--violet)', fontWeight: 800, fontSize: '0.82rem', cursor: 'pointer'
                          }}
                        >
                          <span>{String(studentNum).padStart(2, '0')}</span>
                          <Edit3 size={11} />
                        </button>
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.92rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Massar: <strong>{s.massarCode || s.id}</strong> • {s.dob || s.crm?.notes?.[0]?.split('Naissance : ')[1] || '01/01/2009'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveStudent(s.id, s.name)}
                      style={{
                        background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)',
                        color: '#ef4444', borderRadius: '10px', padding: '0.45rem', cursor: 'pointer', display: 'inline-flex', flexShrink: 0
                      }}
                      title="Supprimer cet élève de la classe"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', fontSize: '0.72rem', color: 'var(--text-subtle)', paddingTop: '0.45rem', borderTop: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <span>Email: <code style={{ color: 'var(--emerald)' }}>{s.email}</code></span>
                      <span>•</span>
                      <span>Pass: <code style={{ color: 'var(--violet)', fontWeight: 700 }}>{plainPass}</code></span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`Email: ${s.email}\nMot de passe: ${plainPass}`).catch(() => { });
                        setSuccess(`Identifiants copiés pour ${s.name}`);
                        setTimeout(() => setSuccess(''), 2500);
                      }}
                      style={{ background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.2rem 0.45rem', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <Copy size={11} /> Copier
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: '1rem 1rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', width: '110px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span>N°</span>
                        {sortedStudents.length > 0 && (
                          <button
                            type="button"
                            onClick={handleRenumberSequential}
                            title="Renuméroter séquentiellement (1..N)"
                            style={{
                              background: 'rgba(99,102,241,0.12)', color: 'var(--violet)', border: '1px solid rgba(99,102,241,0.28)',
                              borderRadius: '6px', padding: '1px 6px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: '2px'
                            }}
                          >
                            <RefreshCw size={10} /> 1..N
                          </button>
                        )}
                      </div>
                    </th>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Élève</th>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Code Massar</th>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Date Naissance</th>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Identifiants par défaut</th>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        <Users size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.3, display: 'block' }} />
                        <p style={{ margin: 0, fontWeight: 600 }}>Aucun élève trouvé.</p>
                      </td>
                    </tr>
                  ) : filteredStudents.map((s, idx) => {
                    const defaultPass = getDefaultStudentPassword(s);
                    const plainPass = s.hasCustomPassword ? 'Personnalisé' : defaultPass;
                    const studentNum = s.studentNumber ?? s.numero ?? (idx + 1);
                    const isEditingThisNum = editingStudentNum?.id === s.id;
                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '0.85rem 1rem' }}>
                          {isEditingThisNum ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <input
                                type="number"
                                min="1"
                                max="9999"
                                autoFocus
                                value={editingStudentNum.value}
                                onChange={(e) => setEditingStudentNum({ id: s.id, value: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveStudentNumber(s.id, editingStudentNum.value);
                                  else if (e.key === 'Escape') setEditingStudentNum(null);
                                }}
                                style={{
                                  width: '54px', padding: '0.25rem 0.4rem', borderRadius: '6px',
                                  border: '1.5px solid var(--violet)', background: 'var(--bg-glass)',
                                  color: 'var(--text-main)', fontWeight: 800, fontSize: '0.85rem', textAlign: 'center'
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveStudentNumber(s.id, editingStudentNum.value)}
                                title="Enregistrer"
                                style={{ background: '#10b981', color: '#fff', border: 'none', borderRadius: '5px', padding: '4px', cursor: 'pointer', display: 'inline-flex' }}
                              >
                                <Check size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStudentNum(null)}
                                title="Annuler"
                                style={{ background: 'rgba(100,116,139,0.2)', color: 'var(--text-muted)', border: 'none', borderRadius: '5px', padding: '4px', cursor: 'pointer', display: 'inline-flex' }}
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingStudentNum({ id: s.id, value: String(studentNum) })}
                              title="Cliquer pour modifier le numéro de l'élève"
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: '5px',
                                padding: '0.28rem 0.65rem', borderRadius: '8px',
                                background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)',
                                color: 'var(--violet)', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer'
                              }}
                            >
                              <span>{String(studentNum).padStart(2, '0')}</span>
                              <Edit3 size={11} style={{ opacity: 0.7 }} />
                            </button>
                          )}
                        </td>
                        <td style={{ padding: '1rem 1.25rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              width: '32px', height: '32px', borderRadius: '50%',
                              background: 'linear-gradient(45deg, var(--violet), var(--emerald))',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: 'white', fontSize: '0.82rem'
                            }}>
                              {s.name?.charAt(0) || '?'}
                            </div>
                            <div>
                              <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.88rem' }}>{s.name}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-subtle)' }}>{s.email}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem', fontWeight: 700, color: 'var(--text-main)', fontSize: '0.85rem' }}>
                          {s.massarCode || s.id}
                        </td>
                        <td style={{ padding: '1rem 1.25rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                          {s.dob || s.crm?.notes?.[0]?.split('Naissance : ')[1] || '01/01/2009'}
                        </td>
                        <td style={{ padding: '1rem 1.25rem', fontSize: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                              <div>Email: <code style={{ color: 'var(--emerald)' }}>{s.email}</code></div>
                              <div>Pass: <code style={{ color: 'var(--violet)', fontWeight: 700 }}>{plainPass}</code></div>
                            </div>
                            <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(`Email: ${s.email}\nMot de passe: ${plainPass}`).catch(() => { });
                                  setSuccess(`Identifiants copiés pour ${s.name}`);
                                  setTimeout(() => setSuccess(''), 2500);
                                }}
                                title="Copier les identifiants"
                                style={{ background: 'var(--bg-glass)', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.25rem', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const code = s.massarCode || s.id;
                                    const uid = s.id || code;
                                    await localDb.post('/admin/reset-student-password', {
                                      id: uid,
                                      email: s.email || `${String(code).toLowerCase()}@lconq.ma`,
                                      password: defaultPass,
                                      isCustom: false,
                                      profile: {
                                        name: s.name || 'Élève',
                                        level: classObj?.level || '',
                                        classId: id,
                                        className: classObj?.name || id,
                                        massarCode: code,
                                        dob: s.dob || '01/01/2009',
                                        studentNumber: studentNum,
                                      },
                                    });
                                    setStudents((prev) => prev.map((st) => st.id === s.id ? { ...st, hasCustomPassword: false } : st));
                                    setSuccess(`Mot de passe réinitialisé pour ${s.name} : ${defaultPass}`);
                                    setTimeout(() => setSuccess(''), 3000);
                                  } catch (err) {
                                    setError(err?.message || 'Erreur lors de la réinitialisation.');
                                  }
                                }}
                                title={`Activer / Réinitialiser le mot de passe par défaut (${defaultPass})`}
                                style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: '6px', padding: '0.25rem', cursor: 'pointer', color: 'var(--violet)', display: 'inline-flex' }}
                              >
                                <Key size={12} />
                              </button>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                          <button
                            type="button"
                            onClick={() => handleRemoveStudent(s.id, s.name)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                              background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.28)',
                              color: '#ef4444', cursor: 'pointer', padding: '0.35rem 0.65rem',
                              borderRadius: '8px', fontSize: '0.76rem', fontWeight: 700
                            }}
                            title="Supprimer cet élève de la classe"
                          >
                            <Trash2 size={14} /> Supprimer
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Tab 2: Homework Tracker */}
      {activeTab === 'homework' && (
        <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table style={{ borderCollapse: 'collapse', textAlign: 'left', minWidth: '100%' }}>
              <thead>
                <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', minWidth: '220px', sticky: 'left', background: 'var(--bg-card)' }}>Élève</th>
                  {homeworkList.map((hw, idx) => (
                    <th key={idx} style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center', minWidth: '130px' }}>
                      {hw}
                    </th>
                  ))}
                  {homeworkList.length === 0 && (
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-subtle)', fontStyle: 'italic' }}>Aucun devoir enregistré</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={homeworkList.length + 1} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      <CheckSquare size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.3, display: 'block' }} />
                      <p style={{ margin: 0, fontWeight: 600 }}>Aucun élève trouvé.</p>
                    </td>
                  </tr>
                ) : filteredStudents.map(s => (
                  <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '1rem 1.25rem', fontWeight: 700, color: 'var(--text-main)', fontSize: '0.88rem', sticky: 'left', background: 'var(--bg-card)' }}>
                      {s.name}
                    </td>
                    {homeworkList.map((hw, idx) => {
                      const isChecked = classObj.homework?.[s.id]?.[hw] || false;
                      return (
                        <td key={idx} style={{ padding: '1rem 1.25rem', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleHomework(s.id, hw)}
                            style={{
                              width: '18px', height: '18px', cursor: 'pointer',
                              accentColor: 'var(--violet)'
                            }}
                          />
                        </td>
                      );
                    })}
                    {homeworkList.length === 0 && (
                      <td style={{ padding: '1rem 1.25rem', color: 'var(--text-subtle)', fontStyle: 'italic', fontSize: '0.85rem' }}>
                        Cliquez sur "Ajouter un devoir" en haut à droite pour commencer le suivi.
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Grades Tracker (S1 / S2 / Bilan Annuel) */}
      {activeTab === 'grades' && (() => {
        const getControlSemester = (colName) => {
          const saved = classObj?.controlSemesters?.[colName];
          if (saved === 'S1' || saved === 'S2') return saved;
          const lower = String(colName || '').toLowerCase();
          if (/\bs2\b|semestre\s*2|دورة\s*2|الأسدوس\s*2|الأسدس\s*2/i.test(lower)) return 'S2';
          return 'S1';
        };
        const allControls = classObj.controls || [];
        const s1Controls = allControls.filter((c) => getControlSemester(c) === 'S1');
        const s2Controls = allControls.filter((c) => getControlSemester(c) === 'S2');
        const visibleControls =
          gradeSemesterFilter === 'S1'
            ? s1Controls
            : gradeSemesterFilter === 'S2'
              ? s2Controls
              : allControls;

        const computeStudentAverage = (studentGrades, cols) => {
          const vals = cols
            .map((c) => studentGrades[c])
            .filter((v) => v !== null && v !== undefined && !isNaN(v));
          if (vals.length === 0) return null;
          return Number((vals.reduce((a, b) => a + Number(b), 0) / vals.length).toFixed(2));
        };

        return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* Semester Filter Bar (S1 / S2 / Annuel) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div style={{ display: 'inline-flex', padding: '3px', borderRadius: '11px', background: 'var(--bg-glass)', border: '1px solid var(--border)', gap: '3px', flexWrap: 'wrap' }}>
              {[
                { id: 'S1', label: `1er Semestre (S1)`, count: s1Controls.length },
                { id: 'S2', label: `2ème Semestre (S2)`, count: s2Controls.length },
                { id: 'all', label: `Bilan Annuel`, count: allControls.length },
              ].map((tabItem) => {
                const isActive = gradeSemesterFilter === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setGradeSemesterFilter(tabItem.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.4rem 0.78rem',
                      borderRadius: '8px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      background: isActive ? 'var(--violet)' : 'transparent',
                      color: isActive ? '#fff' : 'var(--text-muted)',
                      transition: 'all 0.16s ease',
                    }}
                  >
                    <span>{tabItem.label}</span>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '999px',
                      background: isActive ? 'rgba(255,255,255,0.2)' : 'var(--surface-2)',
                      color: isActive ? '#fff' : 'var(--text-subtle)',
                    }}>
                      {tabItem.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              {gradeSemesterFilter === 'all'
                ? 'Moyenne annuelle calculée sur l’ensemble des contrôles'
                : `Nouveau contrôle ajouté automatiquement dans ${gradeSemesterFilter}`}
            </span>
          </div>

        {isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {students.length > 0 && visibleControls.length > 0 && (
              <div className="glass-panel" style={{ padding: '0.85rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--violet)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <TrendingUp size={15} /> Moyennes ({gradeSemesterFilter === 'all' ? 'Annuel' : gradeSemesterFilter}) :
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {visibleControls.map((col, idx) => {
                    const stat = controlStats[col];
                    return (
                      <span key={idx} style={{ fontSize: '0.74rem', fontWeight: 700, padding: '0.25rem 0.55rem', borderRadius: '8px', background: 'var(--violet-soft)', color: 'var(--violet)' }}>
                        {col}: {stat?.avg !== '-' ? `${stat?.avg}/20` : '-'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
            {filteredStudents.length === 0 ? (
              <div className="glass-panel" style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <FileSpreadsheet size={34} style={{ margin: '0 auto 0.65rem', opacity: 0.3, display: 'block' }} />
                <p style={{ margin: 0, fontWeight: 600 }}>Aucun élève trouvé.</p>
              </div>
            ) : filteredStudents.map((s, sIdx) => {
              const studentKey = s.id?.toUpperCase();
              const emailPrefix = s.email?.split('@')[0]?.toUpperCase();
              const studentGrades = classObj.grades?.[s.id] ||
                (s.massarCode && classObj.grades?.[s.massarCode]) ||
                classObj.grades?.[studentKey] ||
                classObj.grades?.[emailPrefix] ||
                {};
              const avgVal = computeStudentAverage(studentGrades, visibleControls);
              return (
                <div key={s.id} className="glass-panel" style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.92rem' }}>
                      {String(s.studentNumber ?? s.numero ?? (sIdx + 1)).padStart(2, '0')} • {s.name}
                    </div>
                    {avgVal !== null && (
                      <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: '999px', background: avgVal >= 10 ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)', color: avgVal >= 10 ? 'var(--emerald)' : 'var(--danger)' }}>
                        Moy. {avgVal}/20
                      </span>
                    )}
                  </div>
                  {visibleControls.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-subtle)', fontStyle: 'italic' }}>
                      Aucun contrôle enregistré pour {gradeSemesterFilter === 'all' ? 'cette classe' : gradeSemesterFilter}. Utilisez « Ajouter un contrôle ».
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.5rem' }}>
                      {visibleControls.map((col, idx) => {
                        const grade = studentGrades[col];
                        const isEditing = editingCell?.massarCode === s.id && editingCell?.controlName === col;
                        return (
                          <div key={idx} style={{ padding: '0.45rem 0.6rem', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{col}</span>
                            {isEditing ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <input
                                  type="text"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveGrade();
                                    if (e.key === 'Escape') setEditingCell(null);
                                  }}
                                  style={{ width: '56px', padding: '0.25rem', background: 'var(--surface-1)', border: '1px solid var(--violet)', borderRadius: '6px', color: 'var(--text-main)', textAlign: 'center', outline: 'none' }}
                                  autoFocus
                                />
                                <button type="button" onClick={handleSaveGrade} style={{ background: 'var(--violet)', border: 'none', color: '#fff', padding: '0.3rem', borderRadius: '6px', cursor: 'pointer', display: 'inline-flex' }}><Check size={13} /></button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => startEditCell(s.id, col, grade)}
                                style={{
                                  textAlign: 'left', border: 'none', padding: '0.25rem 0.45rem', borderRadius: '7px', cursor: 'pointer',
                                  background: grade === null || grade === undefined ? 'rgba(255,255,255,0.03)' : grade >= 10 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                                  color: grade === null || grade === undefined ? 'var(--text-subtle)' : grade >= 10 ? 'var(--emerald)' : 'var(--danger)',
                                  fontWeight: 800, fontSize: '0.88rem'
                                }}
                              >
                                {grade !== null && grade !== undefined ? `${grade} / 20` : 'Saisir —'}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <table style={{ borderCollapse: 'collapse', textAlign: 'left', minWidth: '100%' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', minWidth: '220px' }}>Élève</th>
                    {visibleControls.map((col, idx) => (
                      <th key={idx} style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center', minWidth: '150px' }}>
                        <span>{col}</span>
                        {gradeSemesterFilter === 'all' && (
                          <span style={{ display: 'inline-block', marginLeft: 5, fontSize: '0.62rem', padding: '1px 5px', borderRadius: 99, background: getControlSemester(col) === 'S2' ? 'rgba(16,185,129,0.14)' : 'var(--violet-soft)', color: getControlSemester(col) === 'S2' ? 'var(--emerald)' : 'var(--violet)' }}>
                            {getControlSemester(col)}
                          </span>
                        )}
                      </th>
                    ))}
                    {visibleControls.length > 0 && (
                      <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--violet)', textTransform: 'uppercase', textAlign: 'center', minWidth: '120px' }}>
                        Moy. {gradeSemesterFilter === 'all' ? 'Annuelle' : gradeSemesterFilter}
                      </th>
                    )}
                    {visibleControls.length === 0 && (
                      <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.8rem', color: 'var(--text-subtle)', fontStyle: 'italic' }}>Aucun contrôle enregistré ({gradeSemesterFilter === 'all' ? 'S1+S2' : gradeSemesterFilter})</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={visibleControls.length + 2} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        <FileSpreadsheet size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.3, display: 'block' }} />
                        <p style={{ margin: 0, fontWeight: 600 }}>Aucun élève trouvé.</p>
                      </td>
                    </tr>
                  ) : filteredStudents.map(s => {
                    const studentKey = s.id?.toUpperCase();
                    const emailPrefix = s.email?.split('@')[0]?.toUpperCase();
                    const rowGrades = classObj.grades?.[s.id] ||
                      (s.massarCode && classObj.grades?.[s.massarCode]) ||
                      classObj.grades?.[studentKey] ||
                      classObj.grades?.[emailPrefix] ||
                      {};
                    const rowAvg = computeStudentAverage(rowGrades, visibleControls);
                    return (
                    <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '1rem 1.25rem', fontWeight: 700, color: 'var(--text-main)', fontSize: '0.88rem' }}>
                        {s.name}
                      </td>
                      {visibleControls.map((col, idx) => {
                        const grade = rowGrades[col];

                        const isEditing = editingCell?.massarCode === s.id && editingCell?.controlName === col;

                        return (
                          <td
                            key={idx}
                            style={{ padding: '0.8rem 1rem', textAlign: 'center' }}
                          >
                            {isEditing ? (
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                                <input
                                  type="text"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSaveGrade();
                                    if (e.key === 'Escape') setEditingCell(null);
                                  }}
                                  style={{
                                    width: '55px', padding: '0.3rem', background: 'var(--bg-glass)',
                                    border: '1px solid var(--violet)', borderRadius: '6px', color: 'var(--text-main)',
                                    textAlign: 'center', fontSize: '0.82rem', outline: 'none'
                                  }}
                                  autoFocus
                                />
                                <button onClick={handleSaveGrade} style={{ background: 'var(--violet)', border: 'none', color: 'white', padding: '0.25rem', borderRadius: '4px', cursor: 'pointer', display: 'flex' }}><Check size={12} /></button>
                                <button onClick={() => setEditingCell(null)} style={{ background: 'var(--border)', border: 'none', color: 'var(--text-muted)', padding: '0.25rem', borderRadius: '4px', cursor: 'pointer', display: 'flex' }}><X size={12} /></button>
                              </div>
                            ) : (
                              <div
                                onClick={() => startEditCell(s.id, col, grade)}
                                style={{
                                  display: 'inline-block',
                                  padding: '0.4rem 0.8rem',
                                  borderRadius: '8px',
                                  background: grade === null || grade === undefined ? 'rgba(255,255,255,0.03)' : grade >= 10 ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                                  color: grade === null || grade === undefined ? 'var(--text-subtle)' : grade >= 10 ? 'var(--emerald)' : 'var(--danger)',
                                  fontWeight: 700,
                                  minWidth: '45px',
                                  cursor: 'pointer',
                                  transition: 'all 0.2s',
                                  border: '1px solid transparent'
                                }}
                                onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--violet)'}
                                onMouseLeave={e => e.currentTarget.style.borderColor = 'transparent'}
                                title="Double-cliquez pour modifier"
                              >
                                {grade !== null && grade !== undefined ? grade : '-'}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      {visibleControls.length > 0 && (
                        <td style={{ padding: '0.8rem 1rem', textAlign: 'center', fontWeight: 800, color: rowAvg === null ? 'var(--text-subtle)' : rowAvg >= 10 ? 'var(--emerald)' : 'var(--danger)' }}>
                          {rowAvg !== null ? `${rowAvg} / 20` : '—'}
                        </td>
                      )}
                    </tr>
                  );
                  })}
                  {visibleControls.length === 0 && (
                    <tr>
                      <td colSpan={2} style={{ padding: '1.5rem', color: 'var(--text-subtle)', fontStyle: 'italic', fontSize: '0.85rem', textAlign: 'center' }}>
                        Cliquez sur "Ajouter un contrôle" en haut à droite pour saisir des notes dans {gradeSemesterFilter === 'all' ? 'cette classe' : gradeSemesterFilter}.
                      </td>
                    </tr>
                  )}

                  {/* Stats Row 1: Average */}
                  {students.length > 0 && visibleControls.length > 0 && (
                    <tr style={{ background: 'rgba(99, 102, 241, 0.03)', borderTop: '2px solid var(--border)' }}>
                      <td style={{ padding: '1rem 1.25rem', fontWeight: 800, color: 'var(--violet)' }}>
                        Moyenne de Classe
                      </td>
                      {visibleControls.map((col, idx) => {
                        const stat = controlStats[col];
                        return (
                          <td key={idx} style={{ padding: '1rem 1.25rem', textAlign: 'center', fontWeight: 800, color: 'var(--violet)' }}>
                            {stat?.avg !== '-' ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                <TrendingUp size={14} /> {stat?.avg} / 20
                              </span>
                            ) : '-'}
                          </td>
                        );
                      })}
                      <td style={{ padding: '1rem 1.25rem', textAlign: 'center', fontWeight: 800, color: 'var(--violet)' }}>—</td>
                    </tr>
                  )}

                  {/* Stats Row 2: Min / Max */}
                  {students.length > 0 && visibleControls.length > 0 && (
                    <tr style={{ background: 'rgba(255,255,255,0.01)', borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.8rem 1.25rem', fontWeight: 700, color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        Notes Min / Max
                      </td>
                      {visibleControls.map((col, idx) => {
                        const stat = controlStats[col];
                        return (
                          <td key={idx} style={{ padding: '0.8rem 1.25rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', fontWeight: 600 }}>
                            {stat?.min !== '-' ? `${stat?.min} / ${stat?.max}` : '-'}
                          </td>
                        );
                      })}
                      <td style={{ padding: '0.8rem 1.25rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>—</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </div>
        );
      })()}

      {/* Tab 4: Interactive Programme Studio (Periodic Distribution 142-08, Drag&Drop, Inline Insert, Doc Linker & Manual Completion) */}
      {activeTab === 'program' && (
        <ClassProgramStudio
          classObj={classObj}
          lessons={lessons}
          logbookEntries={logbookEntries}
          peerSameLevelNames={peerSameLevelNames}
          isMobile={isMobile}
          academicYear={getInstitutionProfile({ teacher: user?.name || '' }).academicYear}
          onSaveProgram={handleSaveProgramFromStudio}
          onSaveCompletion={handleSaveProgramCompletion}
          onOpenLesson={(lesson) => {
            if (lesson?.id) {
              navigate(`/admin/lessons/${encodeURIComponent(lesson.id)}`, {
                state: { from: `/admin/classes/${id}?tab=program` },
              });
            }
          }}
        />
      )}

      {/* Tab 5: Competitions & Exams Dedicated Gradebook */}
      {activeTab === 'competitions' && (
        <div className="glass-panel" style={{ overflow: 'hidden', padding: 0 }}>
          <div style={{ padding: '1.25rem 1.5rem', background: 'rgba(124, 58, 237, 0.05)', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ width: 42, height: 42, borderRadius: '12px', background: 'rgba(124, 58, 237, 0.15)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Award size={22} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)' }}>Carnet de Notes des Concours & Examens (OMR)</h3>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>Suivi dédié des résultats aux concours et feuilles de réponses scannées via QR Code</p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                onClick={() => handleExportMassar(classObj)}
                className="btn-outline"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1rem', borderRadius: '10px',
                  fontSize: '0.82rem', fontWeight: 800, color: '#3B82F6', border: '1px solid rgba(59, 130, 246, 0.3)',
                  background: 'rgba(59, 130, 246, 0.08)'
                }}
                title="Exporter les notes au format CSV compatible Massar"
              >
                <FileSpreadsheet size={15} /> Export Massar (.csv)
              </button>

              <button
                onClick={() => handleGenerateDiagnosticPDF(classObj)}
                className="btn-outline"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1rem', borderRadius: '10px',
                  fontSize: '0.82rem', fontWeight: 800, color: 'var(--violet)', border: '1px solid rgba(124, 58, 237, 0.3)',
                  background: 'rgba(124, 58, 237, 0.08)'
                }}
                title="Générer un rapport d'analyse diagnostic pédagogique IA"
              >
                <Sparkles size={15} /> Rapport Diagnostic IA
              </button>

              <button
                onClick={() => {
                  navigate('/admin/ai-import', {
                    state: {
                      docType: 'exercises',
                      promptHint: `Générer une série de soutien et remédiation pédagogique pour la classe ${classObj?.name} (Niveau: ${classObj?.level}). Focus sur les lacunes identifiées : Limites, Dérivation, et Etude de Fonctions.`
                    }
                  });
                }}
                className="btn-outline"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1rem', borderRadius: '10px',
                  fontSize: '0.82rem', fontWeight: 800, color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)',
                  background: 'rgba(59, 130, 246, 0.08)'
                }}
                title="Générer une série de soutien IA ciblée sur les lacunes du groupe"
              >
                <BookOpenCheck size={15} /> ⚡ Série de Soutien IA
              </button>

              <button
                onClick={() => handleGenerateStudentBulletinsPDF(classObj)}
                className="btn-outline"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.4rem',
                  padding: '0.6rem 1rem', borderRadius: '10px',
                  fontSize: '0.82rem', fontWeight: 800, color: 'var(--emerald)', border: '1px solid rgba(16, 185, 129, 0.3)',
                  background: 'rgba(16, 185, 129, 0.08)'
                }}
                title="Imprimer les bulletins de résultats individuels pour chaque élève"
              >
                <Printer size={15} /> Bulletins Élèves (PDF)
              </button>

              <button
                onClick={async () => {
                  setShowOMRModal(true);
                  if (allExamsList.length === 0) {
                    const ex = await getAllExams();
                    setAllExamsList(ex);
                  }
                }}
                className="btn"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  padding: '0.65rem 1.25rem', borderRadius: '10px',
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))', border: 'none',
                  color: '#fff', fontWeight: 800, fontSize: '0.85rem'
                }}
              >
                <FileSpreadsheet size={16} /> Attribuer un concours & Grilles OMR
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table style={{ borderCollapse: 'collapse', textAlign: 'left', minWidth: '100%' }}>
              <thead>
                <tr style={{ background: 'rgba(255,255,255,0.02)', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-muted)', textTransform: 'uppercase', minWidth: '220px' }}>Nom & Prénom de l'élève</th>
                  <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-muted)', textTransform: 'uppercase', minWidth: '120px', textAlign: 'center' }}>Code Massar</th>

                  {/* Competitions Columns */}
                  {(() => {
                    const compList = (classObj.competitions && classObj.competitions.length > 0)
                      ? classObj.competitions
                      : (classObj.controls || []).filter(c => c.toLowerCase().includes('مباراة') || c.toLowerCase().includes('concours') || c.toLowerCase().includes('ensa') || c.toLowerCase().includes('medecine') || c.toLowerCase().includes('fst'));

                    if (compList.length === 0) {
                      return <th style={{ padding: '1rem 1.25rem', fontWeight: 800, fontSize: '0.82rem', color: 'var(--text-subtle)', fontStyle: 'italic', textAlign: 'center' }}>Aucun résultat de concours enregistré pour le moment</th>;
                    }

                    return compList.map((comp, idx) => (
                      <th key={idx} style={{ padding: '0.85rem 1rem', fontWeight: 800, fontSize: '0.85rem', color: 'var(--violet)', textTransform: 'uppercase', textAlign: 'center', minWidth: '180px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                          <span>🏆 {comp}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveCompetition(comp);
                            }}
                            title="Retirer ce concours de la classe"
                            style={{
                              background: 'rgba(239, 68, 68, 0.1)', border: 'none', borderRadius: '6px',
                              color: 'var(--danger)', cursor: 'pointer', padding: '3px 6px', display: 'flex',
                              alignItems: 'center', transition: 'all 0.2s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)'}
                            onMouseLeave={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)'}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </th>
                    ));
                  })()}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const compList = (classObj.competitions && classObj.competitions.length > 0)
                    ? classObj.competitions
                    : (classObj.controls || []).filter(c => c.toLowerCase().includes('مباراة') || c.toLowerCase().includes('concours') || c.toLowerCase().includes('ensa') || c.toLowerCase().includes('medecine') || c.toLowerCase().includes('fst'));

                  if (filteredStudents.length === 0) {
                    return (
                      <tr>
                        <td colSpan={Math.max(3, compList.length + 2)} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                          <Award size={40} style={{ margin: '0 auto 0.75rem', opacity: 0.3, display: 'block' }} />
                          <p style={{ margin: 0, fontWeight: 700 }}>Aucun élève enregistré dans cette classe.</p>
                        </td>
                      </tr>
                    );
                  }

                  return filteredStudents.map(s => {
                    const massar = s.massarCode || s.id;
                    const compGradesObj = classObj.competitionGrades?.[massar] || classObj.competitionGrades?.[s.id] || classObj.grades?.[massar] || classObj.grades?.[s.id] || {};

                    return (
                      <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '1rem 1.25rem', fontWeight: 800, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                          {s.name}
                        </td>
                        <td style={{ padding: '1rem 1.25rem', fontWeight: 700, color: 'var(--text-muted)', fontSize: '0.82rem', textAlign: 'center' }}>
                          {s.massarCode || s.id}
                        </td>

                        {compList.length === 0 ? (
                          <td style={{ padding: '1rem 1.25rem', color: 'var(--text-subtle)', fontStyle: 'italic', fontSize: '0.85rem', textAlign: 'center' }}>
                            Cliquez sur "Attribuer un concours" pour scanner les feuilles et enregistrer les notes.
                          </td>
                        ) : compList.map((comp, idx) => {
                          const val = compGradesObj[comp];
                          const cleanedVal = typeof val === 'string' ? val.replace(/^([\d.]+)\/20\s*\(\s*[\d.]+\/20\s*\)$/i, '$1/20') : val;
                          const isEditing = editingCompGrade?.studentId === s.id && editingCompGrade?.comp === comp;

                          return (
                            <td key={idx} style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                              {isEditing ? (
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  <input
                                    type="text"
                                    autoFocus
                                    className="input-control"
                                    style={{ width: '85px', padding: '0.25rem 0.4rem', fontSize: '0.82rem', textAlign: 'center' }}
                                    value={editingCompGrade.val}
                                    onChange={e => setEditingCompGrade({ ...editingCompGrade, val: e.target.value })}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') handleSaveCompGrade(massar, comp, editingCompGrade.val);
                                      if (e.key === 'Escape') setEditingCompGrade(null);
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveCompGrade(massar, comp, editingCompGrade.val)}
                                    style={{ background: 'var(--emerald)', border: 'none', color: '#fff', borderRadius: '4px', padding: '3px 6px', cursor: 'pointer' }}
                                  >
                                    <Check size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCompGrade(null)}
                                    style={{ background: 'var(--bg-hover)', border: 'none', color: 'var(--text-muted)', borderRadius: '4px', padding: '3px 6px', cursor: 'pointer' }}
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                              ) : (
                                <div
                                  onClick={() => setEditingCompGrade({ studentId: s.id, massar, comp, val: cleanedVal ? String(cleanedVal) : '' })}
                                  title="Cliquer pour modifier la note"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    padding: '0.35rem 0.75rem',
                                    borderRadius: '8px',
                                    background: cleanedVal ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255,255,255,0.03)',
                                    color: cleanedVal ? 'var(--emerald)' : 'var(--text-subtle)',
                                    fontWeight: 800,
                                    fontSize: '0.86rem',
                                    cursor: 'pointer',
                                    border: cleanedVal ? '1px solid rgba(16, 185, 129, 0.3)' : '1px dashed var(--border)',
                                    transition: 'all 0.15s'
                                  }}
                                  onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.04)'}
                                  onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                >
                                  <span>{cleanedVal ? cleanedVal : 'Non composé'}</span>
                                  <Edit3 size={11} style={{ opacity: 0.6 }} />
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Add Student Modal */}
      {showAddStudent && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifycontent: 'center', zIndex: 9999 }}>
          <div className="glass-panel animate-scale-in" style={{ padding: '2rem', maxWidth: '440px', width: '95%', border: '1px solid var(--border)', position: 'relative', margin: 'auto' }}>
            <button
              onClick={() => setShowAddStudent(false)}
              style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>

            <h3 style={{ margin: '0 0 1.5rem', fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <UserPlus size={20} className="text-violet" /> Ajouter un Élève Manuellement
            </h3>

            <form onSubmit={handleAddStudent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', display: 'block', marginBottom: '0.4rem' }}>Code Massar (Identifiant)</label>
                <input
                  type="text"
                  className="input-control"
                  placeholder="Ex: N152008459"
                  value={newStudent.massarCode}
                  onChange={(e) => setNewStudent({ ...newStudent, massarCode: e.target.value.toUpperCase() })}
                  required
                />
              </div>

              <div className="input-group">
                <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', display: 'block', marginBottom: '0.4rem' }}>Nom Complet</label>
                <input
                  type="text"
                  className="input-control"
                  placeholder="Ex: Yassine Belkadi"
                  value={newStudent.name}
                  onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                  required
                />
              </div>

              <div className="input-group">
                <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', display: 'block', marginBottom: '0.4rem' }}>Date de Naissance</label>
                <input
                  type="text"
                  className="input-control"
                  placeholder="Ex: 14/08/2009"
                  value={newStudent.dob}
                  onChange={(e) => setNewStudent({ ...newStudent, dob: e.target.value })}
                />
              </div>

              <div className="input-group">
                <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', display: 'block', marginBottom: '0.4rem' }}>Numéro de l&apos;élève (N°)</label>
                <input
                  type="number"
                  min="1"
                  max="9999"
                  className="input-control"
                  placeholder={`Automatique (${students.length + 1})`}
                  value={newStudent.studentNumber}
                  onChange={(e) => setNewStudent({ ...newStudent, studentNumber: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowAddStudent(false)} className="btn-outline" style={{ padding: '0.5rem 1rem', borderRadius: '8px' }}>Annuler</button>
                <button type="submit" className="btn" style={{ padding: '0.5rem 1.25rem', borderRadius: '8px' }}>Ajouter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Homework or Control Column Modal */}
      {showAddColumn && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifycontent: 'center', zIndex: 9999 }}>
          <div className="glass-panel animate-scale-in" style={{ padding: '2rem', maxWidth: '420px', width: '95%', border: '1px solid var(--border)', position: 'relative', margin: 'auto' }}>
            <button
              onClick={() => setShowAddColumn(false)}
              style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>

            <h3 style={{ margin: '0 0 1.25rem', fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Plus size={20} className="text-violet" /> Ajouter {columnType === 'homework' ? 'un Devoir Maison' : 'un Contrôle Continu'}
            </h3>

            <form onSubmit={handleAddColumn} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', display: 'block', marginBottom: '0.4rem' }}>Nom de l'évaluation</label>
                <input
                  type="text"
                  className="input-control"
                  placeholder={columnType === 'homework' ? "Ex: Devoir Maison 2" : "Ex: Contrôle Continu 4"}
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowAddColumn(false)} className="btn-outline" style={{ padding: '0.5rem 1rem', borderRadius: '8px' }}>Annuler</button>
                <button type="submit" className="btn" style={{ padding: '0.5rem 1.25rem', borderRadius: '8px' }}>Ajouter</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OMR Batch PDF Generation Modal */}
      {showOMRModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(5px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
        }}>
          <div className="animate-scale-up" style={{
            background: 'var(--bg-card, #18181b)', border: '1px solid var(--border)',
            borderRadius: '1.25rem', width: '100%', maxWidth: '540px', padding: '1.75rem',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)', color: 'var(--text-main)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{
                  width: 42, height: 42, borderRadius: '12px',
                  background: 'rgba(124, 58, 237, 0.15)', color: 'var(--violet)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center'
                }}>
                  <FileSpreadsheet size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)' }}>Génération des Feuilles de Réponses OMR</h3>
                  <p style={{ margin: '0.1rem 0 0', fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
                    Impression des grilles personnalisées avec QR Code pour les ({students.length}) élèves de la classe.
                  </p>
                </div>
              </div>
              <button onClick={() => setShowOMRModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-subtle)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.4rem', color: 'var(--text-main)' }}>
                Sélectionner le concours / examen à attribuer :
              </label>
              <select
                className="input-control"
                style={{
                  width: '100%', padding: '0.65rem 0.85rem', borderRadius: '10px',
                  background: 'var(--bg-card)', border: '1px solid var(--border)',
                  color: 'var(--text-main)', fontSize: '0.9rem', cursor: 'pointer'
                }}
                value={selectedExamForOMR ? selectedExamForOMR.id : ''}
                onChange={(e) => {
                  const found = allExamsList.find(ex => String(ex.id) === String(e.target.value));
                  setSelectedExamForOMR(found || null);
                }}
              >
                <option value="" style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>-- Choisir un concours dans la liste --</option>
                {(() => {
                  const classNorm = normalizeLevel(classObj?.level);
                  const matching = allExamsList.filter(ex => {
                    const exNorm = normalizeLevel(ex.level || ex.school);
                    return exNorm === classNorm ||
                      ((classNorm === '2bac_pc_svt' || classNorm === '2bac_sm') && (exNorm === '2bac_pc_svt' || exNorm === '2bac_sm'));
                  });
                  const others = allExamsList.filter(ex => !matching.includes(ex));

                  return (
                    <>
                      {matching.length > 0 && (
                        <optgroup label="⭐ Concours recommandés pour cette classe">
                          {matching.map(ex => (
                            <option key={ex.id} value={ex.id} style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>
                              {ex.school ? `[${ex.school}] ` : ''}{ex.name} ({ex.questionsCount || ex.questions?.length || 0} questions QCM)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {others.length > 0 && (
                        <optgroup label="Autres concours & examens">
                          {others.map(ex => (
                            <option key={ex.id} value={ex.id} style={{ background: 'var(--bg-card)', color: 'var(--text-main)' }}>
                              {ex.school ? `[${ex.school}] ` : ''}{ex.name} ({ex.questionsCount || ex.questions?.length || 0} questions QCM)
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  );
                })()}
              </select>
            </div>

            {selectedExamForOMR && (
              <div style={{
                background: 'rgba(124, 58, 237, 0.08)', border: '1px solid rgba(124, 58, 237, 0.25)',
                borderRadius: '12px', padding: '1rem', marginBottom: '1.25rem', fontSize: '0.85rem', lineHeight: '1.6',
                color: 'var(--text-main)'
              }}>
                <div style={{ fontWeight: 800, color: 'var(--violet)', marginBottom: '0.4rem', fontSize: '0.9rem' }}>
                  Détails du fichier à générer :
                </div>
                <div>• <strong>Classe :</strong> {classObj.name} ({students.length} feuilles individuelles)</div>
                <div>• <strong>Concours :</strong> {selectedExamForOMR.school ? `[${selectedExamForOMR.school}] ` : ''}{selectedExamForOMR.name}</div>
                <div>• <strong>Nombre de questions :</strong> {(selectedExamForOMR.questions || []).length || selectedExamForOMR.questionsCount || selectedExamForOMR.questions_count || 20} questions QCM</div>
                <div>• <strong>Guidage intelligent :</strong> Inclut un QR Code ultra-compact contenant le Code Massar de chaque élève pour une attribution automatique lors du scan OMR.</div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button
                onClick={() => setShowOMRModal(false)}
                className="btn-outline"
                style={{ padding: '0.65rem 1.25rem', borderRadius: '10px', color: 'var(--text-main)', borderColor: 'var(--border)' }}
              >
                Annuler
              </button>
              <button
                disabled={!selectedExamForOMR || isGeneratingOMR}
                onClick={async () => {
                  if (!selectedExamForOMR) return;
                  setIsGeneratingOMR(true);
                  try {
                    let fullExam = selectedExamForOMR;
                    if (!fullExam.questions || fullExam.questions.length === 0) {
                      const loaded = await getExamById(selectedExamForOMR.id);
                      if (loaded && loaded.questions) fullExam = loaded;
                    }
                    if (!fullExam.questions || fullExam.questions.length === 0) {
                      const qList = await getExamQuestionsOnly(selectedExamForOMR.id);
                      if (qList && qList.length > 0) fullExam = { ...fullExam, questions: qList };
                    }

                    // 1. Persist competition assignment to class record in database
                    const compName = fullExam.name;
                    const currentComps = Array.isArray(classObj.competitions) ? [...classObj.competitions] : [];
                    const currentControls = Array.isArray(classObj.controls) ? [...classObj.controls] : [];

                    let updatedComps = [...currentComps];
                    if (!updatedComps.includes(compName)) {
                      updatedComps.push(compName);
                    }

                    let updatedControls = [...currentControls];
                    if (!updatedControls.includes(compName)) {
                      updatedControls.push(compName);
                    }

                    await updateClass(id, { competitions: updatedComps, controls: updatedControls });
                    setClassObj(prev => ({ ...prev, competitions: updatedComps, controls: updatedControls }));

                    // 2. Generate and download PDF
                    await generateBatchAnswerSheets(fullExam, classObj, students);

                    setShowOMRModal(false);
                    setSuccess(`Le concours "${compName}" a été attribué avec succès à la classe ${classObj.name} !`);
                    setActiveTab('competitions');
                  } catch (err) {
                    console.error('Error assigning competition:', err);
                    alert(`Erreur lors de l'attribution du concours: ${err?.message || err}`);
                  } finally {
                    setIsGeneratingOMR(false);
                  }
                }}
                className="btn"
                style={{
                  padding: '0.65rem 1.35rem', borderRadius: '10px',
                  background: 'linear-gradient(135deg, var(--violet), var(--emerald))', border: 'none',
                  display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#fff', fontWeight: 800
                }}
              >
                {isGeneratingOMR ? <Sparkles size={16} className="animate-spin" /> : <Printer size={16} />}
                Télécharger les Grilles OMR (PDF)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Grader (Numpad) Modal — Zero-Scroll Mobile Sheet & Ergonomic Desktop */}
      {showQuickGrader && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.72)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: isMobile ? 0 : '0.85rem'
        }}>
          <div className="glass-panel animate-scale-in" style={{
            padding: isMobile
              ? '0.6rem 0.75rem calc(0.65rem + env(safe-area-inset-bottom, 0px))'
              : '1.35rem 1.5rem',
            maxWidth: isMobile ? '100%' : '900px',
            width: '100%',
            height: isMobile ? '100dvh' : 'min(94dvh, 740px)',
            maxHeight: isMobile ? '100dvh' : '94dvh',
            border: isMobile ? 'none' : '1px solid var(--border)',
            position: 'relative',
            margin: 'auto',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: isMobile ? 0 : '22px',
            background: '#18181b',
            touchAction: 'manipulation'
          }}>
            <style>{`
              .numpad-key {
                touch-action: manipulation;
                user-select: none;
                -webkit-user-select: none;
                -webkit-tap-highlight-color: transparent;
                transition: transform 0.08s cubic-bezier(0.2, 0, 0, 1), background-color 0.12s ease, border-color 0.12s ease, filter 0.08s ease;
              }
              .numpad-key:active {
                transform: scale(0.92);
                filter: brightness(1.24);
              }
              @keyframes numpadShake {
                0%, 100% { transform: translateX(0); }
                20%, 60% { transform: translateX(-6px); }
                40%, 80% { transform: translateX(6px); }
              }
              @keyframes numpadSavedPulse {
                0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.55); border-color: rgba(16, 185, 129, 0.9); }
                100% { box-shadow: 0 0 0 10px rgba(16, 185, 129, 0); border-color: rgba(16, 185, 129, 0.35); }
              }
              .numpad-screen-error {
                animation: numpadShake 0.34s ease;
                border-color: rgba(239, 68, 68, 0.85) !important;
                background: rgba(239, 68, 68, 0.14) !important;
              }
              .numpad-screen-saved {
                animation: numpadSavedPulse 0.3s ease;
                border-color: rgba(16, 185, 129, 0.8) !important;
              }
            `}</style>
            {/* Header — ultra-compact single row on mobile */}
            {isMobile ? (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.45rem',
                paddingBottom: '0.55rem',
                marginBottom: '0.5rem',
                borderBottom: '1px solid var(--border)',
                flexShrink: 0
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0, flex: 1 }}>
                  <div style={{ width: 28, height: 28, borderRadius: '8px', background: 'rgba(124,58,237,0.16)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <FileSpreadsheet size={15} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 900, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {quickGraderControl || 'Saisie Numpad'}
                    </div>
                    <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span>{classObj?.name}{quickGraderControl ? ` • ${quickGraderStudentIdx + 1}/${sortedStudents.length}` : ''}</span>
                      {gradeSyncStatus === 'syncing' && <span style={{ color: '#a78bfa' }}>• Sync...</span>}
                      {gradeSyncStatus === 'saved' && <span style={{ color: '#34d399' }}>• ✓</span>}
                      {gradeSyncStatus === 'error' && <span style={{ color: '#f87171' }}>• Hors-ligne</span>}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                  {(() => {
                    const meta = getTactileModeMeta(tactileMode);
                    return (
                      <button
                        type="button"
                        onClick={handleCycleTactileMode}
                        className="numpad-key"
                        title={`Retour tactile : ${meta.label} (cliquer pour changer)`}
                        aria-label={`Retour tactile : ${meta.label}`}
                        style={{
                          height: 30, padding: '0 0.48rem', borderRadius: '8px', fontSize: '0.67rem', fontWeight: 800,
                          background: meta.sound || meta.haptic ? 'rgba(16,185,129,0.14)' : 'rgba(255,255,255,0.06)',
                          border: `1px solid ${meta.sound || meta.haptic ? 'rgba(16,185,129,0.42)' : 'var(--border)'}`,
                          color: meta.sound || meta.haptic ? '#34d399' : 'var(--text-muted)',
                          cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.22rem'
                        }}
                      >
                        {meta.sound ? <Volume2 size={13} /> : meta.haptic ? <Smartphone size={13} /> : <VolumeX size={13} />}
                        <span>{meta.short}</span>
                      </button>
                    );
                  })()}
                  {quickGraderControl && (
                    <button
                      type="button"
                      onClick={() => setQuickGraderControl('')}
                      className="numpad-key"
                      style={{
                        padding: '0.34rem 0.5rem', borderRadius: '8px', fontSize: '0.69rem', fontWeight: 700,
                        background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)', color: 'var(--text-muted)', cursor: 'pointer'
                      }}
                    >
                      Contrôle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleQuickSaveAndClose}
                    className="numpad-key"
                    style={{
                      padding: '0.36rem 0.58rem', borderRadius: '8px', fontSize: '0.71rem', fontWeight: 800,
                      color: '#c084fc', border: '1px solid rgba(168, 85, 247, 0.45)', background: 'rgba(168, 85, 247, 0.14)',
                      cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.24rem'
                    }}
                  >
                    <Save size={13} /> Sauver
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuickGrader(false)}
                    className="numpad-key"
                    aria-label="Fermer"
                    style={{
                      width: 30, height: 30, borderRadius: '8px', background: 'rgba(255,255,255,0.06)',
                      border: '1px solid var(--border)', color: 'var(--text-muted)', cursor: 'pointer',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center'
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.28rem', fontWeight: 900, color: '#fff', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <FileSpreadsheet className="text-violet" size={22} /> Saisie Rapide des Notes (Numpad)
                  </h3>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span>Saisissez les notes de la classe {classObj?.name} rapidement à l'aide du pavé numérique.</span>
                    {gradeSyncStatus === 'syncing' && <span style={{ color: '#a78bfa', fontWeight: 700 }}>• Synchronisation...</span>}
                    {gradeSyncStatus === 'saved' && <span style={{ color: '#34d399', fontWeight: 700 }}>• ✓ Enregistré</span>}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  {(() => {
                    const meta = getTactileModeMeta(tactileMode);
                    return (
                      <button
                        type="button"
                        onClick={handleCycleTactileMode}
                        className="numpad-key"
                        title={`Retour tactile : ${meta.label} (cliquer pour changer)`}
                        style={{
                          padding: '0.46rem 0.78rem', borderRadius: '10px', fontSize: '0.76rem', fontWeight: 800,
                          background: meta.sound || meta.haptic ? 'rgba(16,185,129,0.14)' : 'rgba(255,255,255,0.06)',
                          border: `1px solid ${meta.sound || meta.haptic ? 'rgba(16,185,129,0.42)' : 'var(--border)'}`,
                          color: meta.sound || meta.haptic ? '#34d399' : 'var(--text-muted)',
                          cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem'
                        }}
                      >
                        {meta.sound ? <Volume2 size={14} /> : meta.haptic ? <Smartphone size={14} /> : <VolumeX size={14} />}
                        <span>{meta.label}</span>
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={handleQuickSaveAndClose}
                    className="numpad-key"
                    style={{
                      padding: '0.5rem 1rem', borderRadius: '10px',
                      fontSize: '0.82rem', fontWeight: 800, color: '#c084fc',
                      border: '1px solid rgba(168, 85, 247, 0.4)', background: 'rgba(168, 85, 247, 0.12)', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: '0.4rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Save size={15} /> Sauver &amp; Fermer
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQuickGrader(false)}
                    aria-label="Fermer"
                    style={{
                      width: 34, height: 34, borderRadius: '10px', background: 'rgba(255,255,255,0.06)',
                      border: '1px solid var(--border)', color: 'var(--text-muted)', cursor: 'pointer',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center'
                    }}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>
            )}

            {/* Main Modal Content */}
            {!quickGraderControl ? (
              /* Step 1: Select or Create Control */
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '1.5rem', textAlign: 'center', maxWidth: '400px', margin: '0 auto' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'rgba(124,58,237,0.1)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Plus size={32} />
                </div>
                <div>
                  <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', fontWeight: 800, color: '#fff' }}>Sélectionner une évaluation</h4>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                    Choisissez le contrôle continu pour lequel vous souhaitez saisir les notes, ou créez-en un nouveau.
                  </p>
                </div>

                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {(classObj?.controls || []).length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', width: '100%' }}>
                      <select
                        style={{ width: '100%', padding: '0.75rem', borderRadius: '12px', background: '#27272a', border: '1px solid var(--border)', color: '#fff', fontSize: '0.9rem', outline: 'none' }}
                        value={quickGraderControl}
                        onChange={(e) => {
                          const ctrl = e.target.value;
                          setQuickGraderControl(ctrl);
                          if (ctrl && sortedStudents.length > 0) {
                            setQuickGraderStudentIdx(0);
                            const firstStudent = sortedStudents[0];
                            const existingGrade = classObj.grades?.[firstStudent.id]?.[ctrl];
                            setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
                          }
                        }}
                      >
                        <option value="" style={{ background: '#27272a', color: '#fff' }}>-- Choisir un contrôle --</option>
                        {(classObj?.controls || []).map((ctrl, cIdx) => (
                          <option key={cIdx} value={ctrl} style={{ background: '#27272a', color: '#fff' }}>{ctrl}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '0.5rem 0' }}>
                    <div style={{ flex: 1, height: '1px', background: 'var(--border)' }}></div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-subtle)', fontWeight: 700, textTransform: 'uppercase' }}>ou créer</span>
                    <div style={{ flex: 1, height: '1px', background: 'var(--border)' }}></div>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const val = newColumnName.trim();
                      if (!val) return;
                      try {
                        const controlsList = [...(classObj?.controls || [])];
                        if (controlsList.includes(val)) {
                          alert("Ce contrôle existe déjà.");
                          return;
                        }
                        controlsList.push(val);
                        const gradesData = classObj.grades || {};
                        students.forEach(s => {
                          if (!gradesData[s.id]) gradesData[s.id] = {};
                          gradesData[s.id][val] = null;
                        });

                        await updateClass(id, {
                          controls: controlsList,
                          grades: gradesData
                        });

                        setClassObj(prev => ({
                          ...prev,
                          controls: controlsList,
                          grades: gradesData
                        }));

                        setQuickGraderControl(val);
                        setQuickGraderStudentIdx(0);
                        setQuickGraderValue('');
                        setNewColumnName('');
                      } catch (err) {
                        console.error(err);
                        alert("Erreur lors de la création de la colonne.");
                      }
                    }}
                    style={{ display: 'flex', gap: '0.5rem', width: '100%' }}
                  >
                    <input
                      type="text"
                      placeholder="Nom du nouveau contrôle..."
                      className="input-control"
                      value={newColumnName}
                      onChange={(e) => setNewColumnName(e.target.value)}
                      style={{ flex: 1, padding: '0.65rem 0.85rem', borderRadius: '10px', fontSize: '0.85rem' }}
                      required
                    />
                    <button type="submit" className="btn" style={{ padding: '0.65rem 1.1rem', borderRadius: '10px', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>Créer</button>
                  </form>
                </div>
              </div>
            ) : isMobile ? (
              /* Step 2 (Mobile Zero-Scroll Layout) */
              (() => {
                const student = sortedStudents[quickGraderStudentIdx];
                const progressPct = sortedStudents.length > 0 ? Math.round(((quickGraderStudentIdx + 1) / sortedStudents.length) * 100) : 0;
                return (
                  <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: '0.48rem', overflow: 'hidden' }}>
                    {/* Compact Student Navigator Ribbon with Prev/Next */}
                    <div style={{
                      flexShrink: 0,
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid var(--border)',
                      borderRadius: '13px',
                      padding: '0.45rem 0.5rem 0.5rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.38rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <button
                          type="button"
                          disabled={quickGraderStudentIdx === 0}
                          onClick={handleQuickGraderPrev}
                          aria-label="Élève précédent"
                          style={{
                            width: 36, height: 38, borderRadius: '10px', flexShrink: 0,
                            background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
                            color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            opacity: quickGraderStudentIdx === 0 ? 0.3 : 1, cursor: 'pointer'
                          }}
                        >
                          <ChevronLeft size={18} />
                        </button>

                        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <div style={{
                            width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                            background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.9rem', fontWeight: 900, color: '#fff'
                          }}>
                            {student?.name?.charAt(0) || '?'}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <select
                              value={quickGraderStudentIdx}
                              onChange={(e) => {
                                const idx = parseInt(e.target.value, 10);
                                setQuickGraderStudentIdx(idx);
                                const sel = sortedStudents[idx];
                                const existingGrade = classObj.grades?.[sel.id]?.[quickGraderControl];
                                setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
                              }}
                              style={{
                                width: '100%', background: 'transparent', border: 'none', color: '#fff',
                                fontSize: '0.88rem', fontWeight: 800, outline: 'none', padding: 0, cursor: 'pointer'
                              }}
                            >
                              {sortedStudents.map((st, sIdx) => {
                                const sc = classObj.grades?.[st.id]?.[quickGraderControl];
                                const scDisplay = sc !== null && sc !== undefined ? `${sc}/20` : 'Sans note';
                                return (
                                  <option key={st.id} value={sIdx} style={{ background: '#27272a', color: '#fff' }}>
                                    {sIdx + 1}. {st.name} ({scDisplay})
                                  </option>
                                );
                              })}
                            </select>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-subtle)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              Massar : <strong style={{ color: 'var(--text-muted)' }}>{student?.massarCode || student?.id || '—'}</strong> • {quickGraderStudentIdx + 1}/{sortedStudents.length} ({progressPct}%)
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={quickGraderStudentIdx === sortedStudents.length - 1}
                          onClick={handleQuickGraderNext}
                          aria-label="Élève suivant"
                          style={{
                            width: 36, height: 38, borderRadius: '10px', flexShrink: 0,
                            background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
                            color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            opacity: quickGraderStudentIdx === sortedStudents.length - 1 ? 0.3 : 1, cursor: 'pointer'
                          }}
                        >
                          <ChevronRight size={18} />
                        </button>
                      </div>

                      <div style={{ width: '100%', height: '3px', background: 'rgba(255,255,255,0.07)', borderRadius: '99px', overflow: 'hidden' }}>
                        <div style={{ width: `${progressPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--violet), var(--emerald))', transition: 'width 0.25s ease' }} />
                      </div>
                    </div>

                    {/* Compact Split Score + Auto-Next + Undo Bar */}
                    <div
                      className={
                        numpadFeedbackState === 'error'
                          ? 'numpad-screen-error'
                          : numpadFeedbackState === 'saved'
                            ? 'numpad-screen-saved'
                            : ''
                      }
                      style={{
                        flexShrink: 0,
                        background: 'rgba(0,0,0,0.42)',
                        borderRadius: '13px',
                        border: '1px solid var(--border)',
                        padding: '0.45rem 0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.45rem',
                        transition: 'border-color 0.15s ease, background-color 0.15s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem', minWidth: 0 }}>
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-subtle)', fontWeight: 800, textTransform: 'uppercase' }}>Note</span>
                        <span style={{ fontSize: '1.65rem', fontWeight: 900, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: quickGraderValue === '' ? 'rgba(255,255,255,0.2)' : quickGraderValue === 'ABS' ? 'var(--danger)' : 'var(--emerald)' }}>
                          {quickGraderValue === '' ? '--' : quickGraderValue}
                        </span>
                        {quickGraderValue !== '' && quickGraderValue !== 'ABS' && (
                          <span style={{ fontSize: '0.95rem', color: 'var(--text-muted)', fontWeight: 700 }}>/ 20</span>
                        )}
                        {numpadErrorMsg && (
                          <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#f87171', marginLeft: '0.2rem' }}>
                            {numpadErrorMsg}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                        {lastSavedUndo && lastSavedUndo.control === quickGraderControl && (
                          <button
                            type="button"
                            onClick={handleUndoLastQuickGrade}
                            className="numpad-key"
                            title={`Annuler la note précédente (${lastSavedUndo.studentName})`}
                            style={{
                              padding: '0.34rem 0.52rem', borderRadius: '9px',
                              background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.42)',
                              color: '#fbbf24', fontSize: '0.69rem', fontWeight: 800, cursor: 'pointer',
                              display: 'inline-flex', alignItems: 'center', gap: '0.22rem'
                            }}
                          >
                            <RotateCcw size={12} />
                            <span>Annuler</span>
                          </button>
                        )}

                        <label
                          htmlFor="autoAdvanceCheckMobile"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                            padding: '0.34rem 0.6rem', borderRadius: '9px',
                            background: quickGraderAutoAdvance ? 'rgba(99,102,241,0.16)' : 'rgba(255,255,255,0.04)',
                            border: `1px solid ${quickGraderAutoAdvance ? 'rgba(99,102,241,0.45)' : 'var(--border)'}`,
                            fontSize: '0.7rem', fontWeight: 800, color: quickGraderAutoAdvance ? '#c7d2fe' : 'var(--text-muted)',
                            cursor: 'pointer', userSelect: 'none'
                          }}
                        >
                          <input
                            type="checkbox"
                            id="autoAdvanceCheckMobile"
                            checked={quickGraderAutoAdvance}
                            onChange={(e) => {
                              playTactile('nav', tactileMode);
                              setQuickGraderAutoAdvance(e.target.checked);
                            }}
                            style={{ width: '14px', height: '14px', accentColor: 'var(--violet)', cursor: 'pointer', margin: 0 }}
                          />
                          Auto ⚡
                        </label>
                      </div>
                    </div>

                    {/* Adaptive Proportional Numpad Grid (Fills remaining height with zero scroll) */}
                    <div style={{
                      flex: 1,
                      minHeight: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gridTemplateRows: 'repeat(4, minmax(42px, 1fr))',
                      gap: '0.45rem'
                    }}>
                      {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map(digit => (
                        <button
                          key={digit}
                          type="button"
                          className="numpad-key"
                          onClick={() => handleNumpadInput(digit)}
                          style={{
                            background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
                            borderRadius: '13px', fontSize: '1.4rem', fontWeight: 800, color: '#fff',
                            cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            minHeight: 0, height: '100%'
                          }}
                        >
                          {digit}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="numpad-key"
                        onClick={() => handleNumpadInput('C')}
                        style={{
                          background: '#ef4444', border: 'none', borderRadius: '13px',
                          fontSize: '0.96rem', fontWeight: 800, color: '#fff', cursor: 'pointer', minHeight: 0, height: '100%'
                        }}
                      >
                        Effacer
                      </button>
                      <button
                        type="button"
                        className="numpad-key"
                        onClick={() => handleNumpadInput('0')}
                        style={{
                          background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
                          borderRadius: '13px', fontSize: '1.4rem', fontWeight: 800, color: '#fff',
                          cursor: 'pointer', minHeight: 0, height: '100%'
                        }}
                      >
                        0
                      </button>
                      <button
                        type="button"
                        className="numpad-key"
                        onClick={() => handleNumpadInput('⌫')}
                        style={{
                          background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border)',
                          borderRadius: '13px', fontSize: '1.3rem', fontWeight: 800, color: '#fff',
                          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, height: '100%'
                        }}
                      >
                        ⌫
                      </button>
                    </div>

                    {/* Single-Row Decimal Shortcuts (.00 / .25 / .50 / .75) */}
                    <div style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>
                      {['.00', '.25', '.50', '.75'].map(val => (
                        <button
                          key={val}
                          type="button"
                          className="numpad-key"
                          onClick={() => handleNumpadInput(val)}
                          style={{
                            background: 'rgba(52, 211, 153, 0.14)', border: '1px solid rgba(52, 211, 153, 0.38)',
                            borderRadius: '11px', height: '42px', fontSize: '1rem', fontWeight: 900,
                            color: '#34d399', cursor: 'pointer'
                          }}
                        >
                          {val}
                        </button>
                      ))}
                    </div>

                    {/* Thumb-Zone Bottom Action Row */}
                    <div style={{ flexShrink: 0, display: 'flex', gap: '0.45rem' }}>
                      <button
                        type="button"
                        className="numpad-key"
                        onClick={() => {
                          unlockTactileAudio();
                          setQuickGraderValue('ABS');
                          if (quickGraderAutoAdvance) saveQuickGradeAndGoNext('ABS');
                          else playTactile('absent', tactileMode);
                        }}
                        style={{
                          flex: '0.32', height: '48px', borderRadius: '12px',
                          fontSize: '0.92rem', fontWeight: 800, color: '#f87171',
                          border: '1px solid rgba(239, 68, 68, 0.42)', background: 'rgba(239, 68, 68, 0.14)', cursor: 'pointer'
                        }}
                      >
                        Absent
                      </button>

                      <button
                        type="button"
                        onClick={handleQuickSaveCurrent}
                        className="btn numpad-key"
                        style={{
                          flex: '1', height: '48px', borderRadius: '12px',
                          fontSize: '0.95rem', fontWeight: 850,
                          background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                          color: '#fff', border: 'none', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem'
                        }}
                      >
                        <Save size={16} /> Enregistrer &amp; Suivant
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              /* Step 2 (Desktop Two-Column Layout — Flexible Numpad Height, Zero Clipping) */
              <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '300px 1fr', gap: '1.5rem', overflow: 'hidden' }}>

                {/* Left Column: Student Detail & Selector */}
                <div style={{
                  display: 'flex', flexDirection: 'column', gap: '1rem',
                  borderRight: '1px solid var(--border)',
                  paddingRight: '1.5rem',
                  minHeight: 0,
                  overflowY: 'auto'
                }}>

                  {/* Select Control Dropdown & change button */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.02)', padding: '0.75rem 1rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-subtle)', fontWeight: 800, textTransform: 'uppercase' }}>Évaluation Active</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--violet)' }}>{quickGraderControl}</div>
                    </div>
                    <button
                      onClick={() => setQuickGraderControl('')}
                      className="btn-outline"
                      style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700 }}
                    >
                      Changer
                    </button>
                  </div>

                  {/* Student Navigation Dropdown */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-subtle)', fontWeight: 700 }}>Liste des élèves ({sortedStudents.length}) :</label>
                    <select
                      value={quickGraderStudentIdx}
                      onChange={(e) => {
                        const idx = parseInt(e.target.value);
                        setQuickGraderStudentIdx(idx);
                        const selectedStudent = sortedStudents[idx];
                        const existingGrade = classObj.grades?.[selectedStudent.id]?.[quickGraderControl];
                        setQuickGraderValue(existingGrade !== null && existingGrade !== undefined ? String(existingGrade) : '');
                      }}
                      style={{ width: '100%', padding: '0.75rem', borderRadius: '12px', background: '#27272a', border: '1px solid var(--border)', color: '#fff', fontSize: '0.9rem', outline: 'none', cursor: 'pointer' }}
                    >
                      {sortedStudents.map((st, sIdx) => {
                        const score = classObj.grades?.[st.id]?.[quickGraderControl];
                        const scoreDisplay = score !== null && score !== undefined ? `${score}/20` : 'Sans note';
                        return (
                          <option key={st.id} value={sIdx} style={{ background: '#27272a', color: '#fff' }}>
                            {sIdx + 1}. {st.name} ({scoreDisplay})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Active Student Display Card */}
                  {(() => {
                    const student = sortedStudents[quickGraderStudentIdx];
                    if (!student) return null;
                    const progressPct = Math.round(((quickGraderStudentIdx + 1) / sortedStudents.length) * 100);

                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', background: 'rgba(255,255,255,0.01)', padding: '1.5rem', borderRadius: '16px', border: '1px dashed var(--border)', flex: 1, justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
                        {/* Huge Avatar */}
                        <div style={{
                          width: '80px', height: '80px', borderRadius: '50%',
                          background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '2rem', fontWeight: 900, color: '#fff',
                          boxShadow: '0 8px 16px rgba(0,0,0,0.2)'
                        }}>
                          {student.name?.charAt(0) || '?'}
                        </div>

                        <div>
                          <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fff' }}>{student.name}</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-subtle)', marginTop: '0.2rem' }}>Code Massar: <strong>{student.massarCode || student.id}</strong></div>
                        </div>

                        {/* Progress Indicator */}
                        <div style={{ width: '100%', marginTop: '0.5rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.3rem', fontWeight: 700 }}>
                            <span>PROGRESSION DE LA SAISIE</span>
                            <span>{quickGraderStudentIdx + 1} / {sortedStudents.length} ({progressPct}%)</span>
                          </div>
                          <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '10px', overflow: 'hidden' }}>
                            <div style={{ width: `${progressPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--violet), var(--emerald))', borderRadius: '10px', transition: 'width 0.3s ease' }}></div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                </div>

                {/* Right Column: Score Display & Numpad */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%', minHeight: 0, gap: '0.65rem' }}>

                  {/* Huge Score Screen */}
                  <div
                    className={
                      numpadFeedbackState === 'error'
                        ? 'numpad-screen-error'
                        : numpadFeedbackState === 'saved'
                          ? 'numpad-screen-saved'
                          : ''
                    }
                    style={{
                      background: 'rgba(0,0,0,0.4)', borderRadius: '14px', border: '1px solid var(--border)',
                      padding: '0.7rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      flexShrink: 0, transition: 'border-color 0.15s ease, background-color 0.15s ease'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-subtle)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span>Note à attribuer</span>
                        {numpadErrorMsg && <span style={{ color: '#f87171' }}>• {numpadErrorMsg}</span>}
                      </div>
                      <div style={{ fontSize: '1.85rem', fontWeight: 900, lineHeight: 1.1, color: quickGraderValue === '' ? 'rgba(255,255,255,0.15)' : quickGraderValue === 'ABS' ? 'var(--danger)' : 'var(--emerald)' }}>
                        {quickGraderValue === '' ? '- -' : quickGraderValue}
                        {quickGraderValue !== '' && quickGraderValue !== 'ABS' && <span style={{ fontSize: '1.15rem', color: 'var(--text-muted)', fontWeight: 700 }}> / 20</span>}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {lastSavedUndo && lastSavedUndo.control === quickGraderControl && (
                        <button
                          type="button"
                          onClick={handleUndoLastQuickGrade}
                          className="numpad-key"
                          style={{
                            padding: '0.4rem 0.7rem', borderRadius: '10px',
                            background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.42)',
                            color: '#fbbf24', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer',
                            display: 'inline-flex', alignItems: 'center', gap: '0.3rem'
                          }}
                        >
                          <RotateCcw size={13} /> Annuler
                        </button>
                      )}
                      {/* Auto-advance Option */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.02)', padding: '0.4rem 0.8rem', borderRadius: '10px', border: '1px solid var(--border)' }}>
                        <input
                          type="checkbox"
                          id="autoAdvanceCheck"
                          checked={quickGraderAutoAdvance}
                          onChange={(e) => {
                            playTactile('nav', tactileMode);
                            setQuickGraderAutoAdvance(e.target.checked);
                          }}
                          style={{ width: '16px', height: '16px', accentColor: 'var(--violet)', cursor: 'pointer' }}
                        />
                        <label htmlFor="autoAdvanceCheck" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none' }}>
                          Suivant auto. ⚡
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Numpad Grid — scales proportionally so bottom buttons never clip */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gridTemplateRows: 'repeat(4, minmax(44px, 1fr))',
                    gap: '0.55rem',
                    flex: 1,
                    minHeight: 0
                  }}>
                    {/* Digits 1-9 */}
                    {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map(digit => (
                      <button
                        key={digit}
                        type="button"
                        className="numpad-key"
                        onClick={() => handleNumpadInput(digit)}
                        style={{
                          background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
                          borderRadius: '12px', fontSize: '1.4rem', fontWeight: 800, color: '#fff',
                          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0, height: '100%'
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(124, 58, 237, 0.25)'; e.currentTarget.style.borderColor = 'var(--violet)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'var(--border)'; }}
                      >
                        {digit}
                      </button>
                    ))}

                    {/* Bottom row: C, 0, ⌫ */}
                    <button
                      type="button"
                      className="numpad-key"
                      onClick={() => handleNumpadInput('C')}
                      style={{
                        background: '#ef4444', border: 'none',
                        borderRadius: '12px', fontSize: '1.05rem', fontWeight: 800, color: '#fff',
                        cursor: 'pointer', minHeight: 0, height: '100%'
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = '#dc2626'}
                      onMouseLeave={e => e.currentTarget.style.background = '#ef4444'}
                    >
                      Effacer
                    </button>
                    <button
                      type="button"
                      className="numpad-key"
                      onClick={() => handleNumpadInput('0')}
                      style={{
                        background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
                        borderRadius: '12px', fontSize: '1.4rem', fontWeight: 800, color: '#fff',
                        cursor: 'pointer', minHeight: 0, height: '100%'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(124, 58, 237, 0.25)'; e.currentTarget.style.borderColor = 'var(--violet)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'var(--border)'; }}
                    >
                      0
                    </button>
                    <button
                      type="button"
                      className="numpad-key"
                      onClick={() => handleNumpadInput('⌫')}
                      style={{
                        background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
                        borderRadius: '12px', fontSize: '1.35rem', fontWeight: 800, color: '#fff',
                        cursor: 'pointer', minHeight: 0, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(124, 58, 237, 0.25)'; e.currentTarget.style.borderColor = 'var(--violet)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.borderColor = 'var(--border)'; }}
                    >
                      ⌫
                    </button>
                  </div>

                  {/* Decimal Shortcuts Row */}
                  <div style={{ flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.55rem' }}>
                    {['.00', '.25', '.50', '.75'].map(val => (
                      <button
                        key={val}
                        type="button"
                        className="numpad-key"
                        onClick={() => handleNumpadInput(val)}
                        style={{
                          background: 'rgba(52, 211, 153, 0.15)', border: '1px solid rgba(52, 211, 153, 0.4)',
                          borderRadius: '11px', padding: '0.62rem 0', fontSize: '1.05rem', fontWeight: 900,
                          color: '#34d399', cursor: 'pointer'
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(52, 211, 153, 0.25)'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(52, 211, 153, 0.15)'; }}
                      >
                        {val}
                      </button>
                    ))}
                  </div>

                  {/* Absent and Save Buttons */}
                  <div style={{ flexShrink: 0, display: 'flex', gap: '0.65rem' }}>
                    <button
                      type="button"
                      className="numpad-key"
                      onClick={() => {
                        unlockTactileAudio();
                        setQuickGraderValue('ABS');
                        if (quickGraderAutoAdvance) {
                          saveQuickGradeAndGoNext('ABS');
                        } else {
                          playTactile('absent', tactileMode);
                        }
                      }}
                      style={{
                        flex: '0.3', padding: '0.72rem', borderRadius: '12px',
                        fontSize: '0.95rem', fontWeight: 800, color: '#f87171',
                        border: '1px solid rgba(239, 68, 68, 0.4)', background: 'rgba(239, 68, 68, 0.15)', cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.25)'; e.currentTarget.style.color = '#fca5a5'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)'; e.currentTarget.style.color = '#f87171'; }}
                    >
                      Absent
                    </button>

                    <button
                      type="button"
                      onClick={handleQuickSaveCurrent}
                      className="btn"
                      style={{
                        flex: '1', padding: '0.72rem', borderRadius: '12px',
                        fontSize: '0.95rem', fontWeight: 800, background: 'linear-gradient(135deg, var(--violet), var(--emerald))',
                        color: '#fff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
                        transition: 'opacity 0.15s ease'
                      }}
                      onMouseEnter={e => e.currentTarget.style.opacity = '0.9'}
                      onMouseLeave={e => e.currentTarget.style.opacity = '1'}
                    >
                      <Save size={17} /> Enregistrer &amp; Suivant
                    </button>
                  </div>

                  {/* Previous / Next Manual Navigation */}
                  <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'space-between' }}>
                    <button
                      type="button"
                      disabled={quickGraderStudentIdx === 0}
                      onClick={handleQuickGraderPrev}
                      className="btn-outline"
                      style={{ padding: '0.42rem 0.85rem', borderRadius: '8px', fontSize: '0.78rem', opacity: quickGraderStudentIdx === 0 ? 0.3 : 1, cursor: 'pointer' }}
                    >
                      ← Élève Précédent
                    </button>

                    <button
                      type="button"
                      disabled={quickGraderStudentIdx === sortedStudents.length - 1}
                      onClick={handleQuickGraderNext}
                      className="btn-outline"
                      style={{ padding: '0.42rem 0.85rem', borderRadius: '8px', fontSize: '0.78rem', opacity: quickGraderStudentIdx === sortedStudents.length - 1 ? 0.3 : 1, cursor: 'pointer' }}
                    >
                      Ignorer / Suivant →
                    </button>
                  </div>

                </div>

              </div>
            )}

          </div>
        </div>
      )}

      {/* ── Diagnostic & Remediation Modal ── */}
      <ClassDiagnosticRemediationModal
        isOpen={showDiagnosticModal}
        onClose={() => setShowDiagnosticModal(false)}
        classObj={classObj || {}}
        students={students || []}
        teacherName={user?.name || 'Professeur de Mathématiques'}
      />

      {/* ── Massar Protected Roster Update Modal ── */}
      {showMassarSyncModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.72)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div className="glass-panel animate-scale-in" style={{ padding: '1.75rem', maxWidth: '620px', width: '100%', maxHeight: '90vh', overflowY: 'auto', border: '1px solid var(--border)', position: 'relative', margin: 'auto' }}>
            <button
              onClick={() => { setShowMassarSyncModal(false); setMassarSyncData(null); }}
              style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>

            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Upload size={20} style={{ color: '#f59e0b' }} /> Actualiser la Liste des Élèves via مسار
            </h3>

            {/* Program & Grades Protection Guarantee */}
            <div style={{
              display: 'flex', alignItems: 'flex-start', gap: '0.6rem',
              background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)',
              borderRadius: '10px', padding: '0.75rem 0.9rem', marginBottom: '1rem', fontSize: '0.82rem', color: '#059669'
            }}>
              <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
              <div>
                <strong>Protection du programme garantie :</strong> cette mise à jour modifie uniquement la liste nominative de <strong>{classObj?.name}</strong>. Le programme du cours ({classObj?.program?.length || 0} éléments), le cahier de textes, les contrôles et les notes existantes restent 100% intacts.
              </div>
            </div>

            {!massarSyncData ? (
              <label style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.6rem',
                padding: '2rem 1.25rem', border: '2px dashed rgba(245,158,11,0.45)', borderRadius: '12px',
                background: 'rgba(245,158,11,0.04)', cursor: 'pointer', textAlign: 'center'
              }}>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleMassarFileUpload}
                  style={{ display: 'none' }}
                />
                <FileSpreadsheet size={34} style={{ color: '#d97706' }} />
                <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                  {isProcessingMassar ? 'Analyse du fichier Massar en cours...' : 'Cliquez pour sélectionner un fichier Excel ou CSV مسار'}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Formats supportés : .xlsx, .xls, .csv (avec colonnes Code Massar, Nom &amp; Prénom, et N° optionnel)
                </div>
              </label>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-glass)', padding: '0.65rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
                    📄 {massarSyncData.fileName} ({massarSyncData.parsedStudents.length} élèves détectés)
                  </div>
                  <button
                    type="button"
                    onClick={() => setMassarSyncData(null)}
                    style={{ background: 'none', border: 'none', color: '#0284c7', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Changer de fichier
                  </button>
                </div>

                {massarSyncPreview && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.6rem' }}>
                      <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#059669' }}>+{massarSyncPreview.added.length}</div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>Nouveaux</div>
                      </div>
                      <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(2,132,199,0.1)', border: '1px solid rgba(2,132,199,0.25)', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0284c7' }}>{massarSyncPreview.updated.length}</div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>Maintenus / MàJ</div>
                      </div>
                      <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#d97706' }}>{massarSyncPreview.missing.length}</div>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>Absents du fichier</div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'var(--bg-glass)', padding: '0.75rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.83rem', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={massarSyncData.useFileNumbers}
                          onChange={(e) => setMassarSyncData(prev => ({ ...prev, useFileNumbers: e.target.checked }))}
                          style={{ accentColor: 'var(--violet)' }}
                        />
                        Appliquer les numéros d&apos;ordre (N°) extraits du fichier مسار
                      </label>

                      {massarSyncPreview.missing.length > 0 && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.83rem', fontWeight: 600, color: '#d97706', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={massarSyncData.removeMissing}
                            onChange={(e) => setMassarSyncData(prev => ({ ...prev, removeMissing: e.target.checked }))}
                            style={{ accentColor: '#d97706' }}
                          />
                          Retirer les {massarSyncPreview.missing.length} élève(s) absent(s) du fichier مسار
                        </label>
                      )}
                    </div>

                    {massarSyncPreview.missing.length > 0 && (
                      <div style={{ maxHeight: '110px', overflowY: 'auto', fontSize: '0.78rem', padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)' }}>
                        <div style={{ fontWeight: 700, color: '#d97706', marginBottom: '0.25rem' }}>
                          Élèves absents du fichier ({massarSyncData.removeMissing ? 'seront retirés' : 'seront conservés'}) :
                        </div>
                        {massarSyncPreview.missing.map((m) => (
                          <div key={m.id} style={{ color: 'var(--text-muted)' }}>• {m.name} ({m.massarCode || m.id})</div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => { setShowMassarSyncModal(false); setMassarSyncData(null); }}
                    className="btn-outline"
                    style={{ padding: '0.55rem 1rem', borderRadius: '8px' }}
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingMassar}
                    onClick={handleExecuteMassarSync}
                    className="btn"
                    style={{ padding: '0.55rem 1.25rem', borderRadius: '8px', background: 'linear-gradient(135deg, #059669, #10b981)', border: 'none', color: '#fff', fontWeight: 800 }}
                  >
                    {isProcessingMassar ? 'Synchronisation...' : `Appliquer (${massarSyncPreview?.nextStudents.length || 0} élèves)`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Documents & Exports Floating Portal Menu (Desktop Popover / Mobile Bottom Sheet) ── */}
      {docsMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setDocsMenuPos(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10070,
              background: docsMenuPos.mobile ? 'rgba(15, 23, 42, 0.5)' : 'transparent',
              backdropFilter: docsMenuPos.mobile ? 'blur(4px)' : 'none',
              display: docsMenuPos.mobile ? 'flex' : 'block',
              alignItems: 'flex-end',
            }}
          >
            <div
              className="animate-fade-in"
              style={
                docsMenuPos.mobile
                  ? {
                    width: '100%',
                    background: 'var(--bg-card)',
                    borderTop: '1px solid var(--border)',
                    borderRadius: '20px 20px 0 0',
                    padding: '0.75rem 0.9rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
                    boxShadow: '0 -12px 40px rgba(15, 23, 42, 0.32)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '3px',
                  }
                  : {
                    position: 'fixed',
                    top: docsMenuPos.top,
                    left: docsMenuPos.left,
                    width: 285,
                    background: 'var(--bg-card)',
                    backdropFilter: 'blur(16px)',
                    borderRadius: 14,
                    border: '1px solid var(--border)',
                    boxShadow: '0 18px 42px -6px rgba(15, 23, 42, 0.32)',
                    padding: '0.45rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }
              }
            >
              {docsMenuPos.mobile && (
                <div style={{ width: 38, height: 4, borderRadius: 99, background: 'var(--border)', margin: '0 auto 0.6rem' }} />
              )}

              <div style={{ padding: '0.22rem 0.65rem', fontSize: '0.66rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)' }}>
                Impressions PDF individuelles
              </div>

              {[
                { label: 'Liste Officielle des Élèves', icon: Printer, color: '#0284c7', action: () => handlePrint('list') },
                { label: 'Fiche de Suivi des Devoirs', icon: CheckSquare, color: '#d97706', action: () => handlePrint('homework') },
                { label: 'Relevé des Notes (Contrôles)', icon: FileSpreadsheet, color: '#059669', action: () => handlePrint('grades') },
                { label: "Cartes d'Accès Élèves (PDF)", icon: Key, color: 'var(--violet)', action: handlePrintAccessCards },
                { label: 'Bilans Individuels (PDF)', icon: FileText, color: '#0369a1', action: handlePrintProgressReports },
              ].map((item) => {
                const ItemIcon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setDocsMenuPos(null);
                      item.action();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '0.52rem 0.7rem',
                      border: 'none',
                      borderRadius: 9,
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontSize: '0.81rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <ItemIcon size={15} style={{ color: item.color, flexShrink: 0 }} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div style={{ height: 1, background: 'var(--border)', margin: '5px 6px' }} />

              <div style={{ padding: '0.22rem 0.65rem', fontSize: '0.66rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-subtle)' }}>
                Massar (مسار) & Grilles OMR
              </div>

              {[
                { label: 'Grilles de réponses OMR', icon: FileSpreadsheet, color: 'var(--violet)', action: handleOpenOmrModal },
                { label: 'Exporter Massar (Excel .xlsx)', icon: FileSpreadsheet, color: '#059669', action: handleExportClassMassarExcel },
                {
                  label: 'Actualiser la liste via مسار',
                  icon: Upload,
                  color: '#d97706',
                  action: () => {
                    setMassarSyncData(null);
                    setShowMassarSyncModal(true);
                  },
                },
              ].map((item) => {
                const ItemIcon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setDocsMenuPos(null);
                      item.action();
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 9,
                      padding: '0.52rem 0.7rem',
                      border: 'none',
                      borderRadius: 9,
                      background: 'transparent',
                      color: 'var(--text-main)',
                      fontSize: '0.81rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <ItemIcon size={15} style={{ color: item.color, flexShrink: 0 }} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {/* ── Class Pedagogical Dossier Selector Modal ── */}
      <ClassDossierModal
        isOpen={showClassDossierModal}
        onClose={() => setShowClassDossierModal(false)}
        classObj={classObj}
        students={sortedStudents}
        homeworkCols={homeworkList}
        programItems={dossierProgramItems}
        logbookEntries={logbookEntries}
        teacherName={user?.name || ''}
        isMobile={isMobile}
      />

      {/* ── Massar Pedagogical Remarks Studio Modal ── */}
      <MassarRemarksStudioModal
        isOpen={showRemarksModal}
        onClose={() => setShowRemarksModal(false)}
        students={sortedStudents}
        classObj={classObj}
        controls={classObj?.controls || []}
        grades={classObj?.grades || {}}
        onSaveRemarks={handleSaveClassRemarks}
        onSaveAndExportMassar={handleSaveRemarksAndExport}
        isMobile={isMobile}
      />

    </div>
  );
}
