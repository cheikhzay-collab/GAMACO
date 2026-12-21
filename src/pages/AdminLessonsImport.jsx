import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { 
  UploadCloud, Sparkles, Loader2, CheckCircle2, 
  Trash2, Plus, ArrowLeft, AlertCircle, Save,
  Crop, Eye, Columns, Maximize2, ZoomIn, ZoomOut,
  ChevronLeft, ChevronRight, Image as ImageIcon,
  CheckCircle, AlertTriangle, FileText, BookOpen, Layers, Award, Target,
  Clock, RefreshCw, Check, Play, ListFilter, Inbox, ArrowRight, Key
} from 'lucide-react';
import { addLesson } from '../services/lessonService';
import { saveGrade, extractPointsTableFromSections, calculateTotalPointsFromTable } from '../services/gradeService';
import {
  getExtractionTasks,
  getExtractionTaskById,
  createExtractionTask,
  updateExtractionTask,
  retryExtractionTask,
  deleteExtractionTask,
  isCompanionAvailable
} from '../services/extractionTaskService';
import { SafeInlineMath } from '../utils/mathRenderer';
import SmartTableRenderer, { parseMarkdownTable } from '../components/SmartTableRenderer';
import NationalExamTemplate from '../components/NationalExamTemplate';
import CourseSummaryTemplate from '../components/CourseSummaryTemplate';
import EbookTemplate from '../components/EbookTemplate';
import DevoirPrimeTemplate from '../components/DevoirPrimeTemplate';
import PdfFigureCropperModal from '../components/PdfFigureCropperModal';
import { openNationalExamPrintWindow } from '../utils/generateNationalExamPDF';
import { openCourseSummaryPrintWindow } from '../utils/generateCourseSummaryPDF';
import { openEbookTemplatePrintWindow } from '../utils/generateEbookTemplatePDF';
import { openDevoirPrimePrintWindow } from '../utils/generateDevoirPrimePDF';
import { buildPointsTableFromPrimeExercises } from '../utils/devoirPrimeHelpers';
import { openLessonPrintWindow } from '../utils/generateLessonPDF';
import { loadPdfDocument, renderPdfPageToCanvas, cropPdfRegion } from '../utils/pdfFigureExtractor';
import { buildPageSnapshotsMap, attachImagesToSections } from '../utils/pdfImageExtractor';
import { validateExercisePoints, sanitizeMoroccanLatex } from '../utils/scoreBalancingValidator';
import { getEffectiveLessonPrompt, isAutoSolveOnExtractionEnabled } from '../utils/extractionPrompts';
import { buildUnifiedSectionText } from '../utils/mathEnvHelper';
import { parseAiJsonResponse } from '../utils/safeJsonParser';
import { resolveNationalExamMetadata, formatNationalExamExerciseTitle, isNationalExamMetaSection } from '../utils/nationalExamHelpers';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;

// Attempt to repair a truncated JSON string by closing all open structures
const repairTruncatedJson = (str) => {
  if (!str) return str;
  let s = str.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();

  // Find first opening { or [
  const firstBrace = s.indexOf('{');
  const firstBracket = s.indexOf('[');
  let start = -1;
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
  } else if (firstBracket !== -1) {
    start = firstBracket;
  }
  if (start > 0) {
    s = s.slice(start);
  }

  // Count open braces and brackets
  const stack = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) { escaped = false; continue; }
    if (c === '\\') { escaped = true; continue; }
    if (c === '"') { inString = !inString; continue; }
    if (!inString) {
      if (c === '{') stack.push('}');
      else if (c === '[') stack.push(']');
      else if (c === '}' || c === ']') {
        if (stack.length > 0 && stack[stack.length - 1] === c) {
          stack.pop();
        }
      }
    }
  }

  // If inside an open string, close it
  if (inString) {
    s += '"';
  }

  // Clean trailing comma, colon, or dangling property
  s = s.replace(/,\s*$/, '');
  s = s.replace(/:\s*$/, ': ""');

  // Close all open structures in reverse order
  while (stack.length > 0) {
    s += stack.pop();
  }
  return s;
};

// Preprocess LaTeX backslashes to avoid JavaScript string escape issues
const sanitizeLatexJson = (str) => {
  if (!str) return str;
  let result = '';
  let i = 0;
  while (i < str.length) {
    if (str[i] === '\\') {
      const next = str[i + 1];
      if (next === '"') {
        result += '\\"';
        i += 2;
      } else if (next === '\\') {
        result += '\\\\';
        i += 2;
      } else if (next === 'n') {
        const afterN = str[i + 2];
        const isLetterAfterN = afterN && /[a-zA-Z]/.test(afterN);
        if (isLetterAfterN) {
          result += '\\\\';
          i += 1;
        } else {
          result += '\\n';
          i += 2;
        }
      } else {
        result += '\\\\';
        i += 1;
      }
    } else {
      result += str[i];
      i += 1;
    }
  }
  return result;
};

// Escape literal newlines inside JSON string values to prevent JSON.parse syntax errors
const escapeLiteralNewlinesInJson = (str) => {
  let inString = false;
  let escaped = false;
  let result = '';
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (escaped) {
      result += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      result += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      result += char;
      continue;
    }
    if (inString && (char === '\n' || char === '\r')) {
      if (char === '\n') {
        result += '\\n';
      }
      continue;
    }
    result += char;
  }
  return result;
};

// Escape unescaped double quotes inside JSON string values
const escapeUnescapedQuotesInJson = (str) => {
  if (!str) return str;
  let inString = false;
  let escaped = false;
  let result = '';
  
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    
    if (escaped) {
      result += char;
      escaped = false;
      continue;
    }
    
    if (char === '\\') {
      result += char;
      escaped = true;
      continue;
    }
    
    if (char === '"') {
      if (!inString) {
        inString = true;
        result += char;
      } else {
        // We are inside a string. Is this the closing quote?
        // Check the next non-whitespace characters to see if they match JSON separators
        let isClosing = false;
        let j = i + 1;
        while (j < str.length && /\s/.test(str[j])) {
          j++;
        }
        if (j < str.length) {
          const nextChar = str[j];
          if (nextChar === ',' || nextChar === '}' || nextChar === ']' || nextChar === ':') {
            isClosing = true;
          }
        } else {
          isClosing = true; // End of string is closing
        }
        
        if (isClosing) {
          inString = false;
          result += char;
        } else {
          // This is an unescaped double quote inside the string! Escape it.
          result += '\\"';
        }
      }
      continue;
    }
    
    result += char;
  }
  return result;
};


// Extract JSON object/array from a string that may contain markdown fences or leading text
const extractJsonFromText = (str) => {
  if (!str) return str;
  // Strip markdown code fences
  let s = str.trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  // Find the first { or [ that starts a JSON structure
  const firstBrace = s.indexOf('{');
  const firstBracket = s.indexOf('[');
  let start = -1;
  if (firstBrace === -1 && firstBracket === -1) return s;
  if (firstBrace === -1) start = firstBracket;
  else if (firstBracket === -1) start = firstBrace;
  else start = Math.min(firstBrace, firstBracket);

  // Find the last matching closing character across the whole response to avoid premature truncation
  const lastBrace = s.lastIndexOf('}');
  const lastBracket = s.lastIndexOf(']');
  const end = Math.max(lastBrace, lastBracket);

  if (start !== -1 && end !== -1 && end > start) {
    return s.slice(start, end + 1);
  }
  return start !== -1 ? s.slice(start) : s;
};

// Convert file to base64 string
const fileToBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

// Unified prompt imported from ../utils/extractionPrompts (getEffectiveLessonPrompt)

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return isMobile;
}

import { normalizeLevel } from '../utils/levelHelpers';

export default function AdminLessonsImport({ onBack }) {
  const isMobile = useIsMobile();
  const { schools, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const fileInputRef = useRef();

  // Setup state
  const [provider, setProvider] = useState(() => localStorage.getItem('aiImportProvider') || 'gemini');
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('geminiApiKey') || '');
  const [geminiModel, setGeminiModel] = useState(() => {
    const m = (localStorage.getItem('geminiModel') || '').trim();
    const deprecatedOrFictional = [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash',
      'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', '2.5', '2.0', '1.5'
    ];
    if (!m || deprecatedOrFictional.includes(m)) {
      localStorage.setItem('geminiModel', 'gemini-2.5-flash');
      return 'gemini-2.5-flash';
    }
    return m;
  });

  const [claudeKey, setClaudeKey] = useState(() => localStorage.getItem('claudeApiKey') || '');
  const [claudeModel, setClaudeModel] = useState(() => {
    const m = localStorage.getItem('claudeModel');
    if (!m || m.includes('4-5') || m === 'claude-3-haiku-20240307') return 'claude-3-5-sonnet-20241022';
    return m;
  });
  const [proxyUrl, setProxyUrl] = useState(() => localStorage.getItem('claudeProxyUrl') || '');

  const [deepseekKey, setDeepseekKey] = useState(() => localStorage.getItem('deepseekApiKey') || '');
  const [deepseekUrl, setDeepseekUrl] = useState(() => localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com');
  const [deepseekModel, setDeepseekModel] = useState(() => {
    const m = localStorage.getItem('deepseekModel') || 'deepseek-reasoner';
    if (m === 'deepseek-v4-pro' || m === 'deepseek-r1') return 'deepseek-reasoner';
    if (m === 'deepseek-v4-flash' || m === 'deepseek-v3') return 'deepseek-chat';
    return m;
  });

  const [openaiKey, setOpenaiKey] = useState(() => localStorage.getItem('openaiApiKey') || '');
  const [openaiModel, setOpenaiModel] = useState(() => localStorage.getItem('openaiModel') || 'gpt-4o');
  const [serverAiReady, setServerAiReady] = useState({ gemini: false, openai: false, deepseek: false, claude: false });
  
  const [uploadFile, setUploadFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [detectedModels, setDetectedModels] = useState([]);

  // ── Background Tasks State ──
  const [activeTab, setActiveTab] = useState('upload'); // 'upload' | 'queue'
  const [tasks, setTasks] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [submittingTasks, setSubmittingTasks] = useState(false);
  const [loadingTaskDetails, setLoadingTaskDetails] = useState(null);
  const [taskUnderReview, setTaskUnderReview] = useState(null);
  const [isCompanionOnline, setIsCompanionOnline] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // Form State for editing the parsed result
  const [phase, setPhase] = useState(1); // 1 = Upload & Parse, 2 = Review & Edit
  const [ficheTitle, setFicheTitle] = useState('');
  const [isNationalExam, setIsNationalExam] = useState(false);
  const [nationalExamMeta, setNationalExamMeta] = useState(null);
  const [viewNationalTemplate, setViewNationalTemplate] = useState(false);
  const [isSummarySheet, setIsSummarySheet] = useState(false);
  const [summaryMeta, setSummaryMeta] = useState(null);
  const [viewSummaryTemplate, setViewSummaryTemplate] = useState(false);
  const [viewEbookTemplate, setViewEbookTemplate] = useState(false);
  const [viewDevoirPrimeTemplate, setViewDevoirPrimeTemplate] = useState(false);
  const [devoirPrimeMeta, setDevoirPrimeMeta] = useState(null);
  const [devoirPrimeExercises, setDevoirPrimeExercises] = useState(null);
  const [subject, setSubject] = useState('Algèbre');
  const [chapterNumber, setChapterNumber] = useState('');
  const [teacher, setTeacher] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedSchools, setSelectedSchools] = useState([]);
  const [sections, setSections] = useState([]);
  const [prepTitle, setPrepTitle] = useState('Préparation aux concours');
  const [selectedLevel, setSelectedLevel] = useState('2bac_pc_svt');
  const [docType, setDocType] = useState('course');
  const [docLanguage, setDocLanguage] = useState('fr');
  const [topics, setTopics] = useState([]);
  const [totalPoints, setTotalPoints] = useState(20);
  const [pointsTable, setPointsTable] = useState([]);
  const [showPointsTable, setShowPointsTable] = useState(true);

  // Page snapshots map — { [pageNum]: dataUrl } — built after AI analysis for figure placeholders
  const [pageSnapshotsMap, setPageSnapshotsMap] = useState({});

  // PDF Document & Interactive Cropping Canvas State
  const [pdfDocProxy, setPdfDocProxy] = useState(null);
  const [pdfPageNum, setPdfPageNum] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(1);
  const [pdfScale, setPdfScale] = useState(1.3);
  const [isSplitView, setIsSplitView] = useState(true);
  const [isCropping, setIsCropping] = useState(false);
  const [cropTargetSectionIdx, setCropTargetSectionIdx] = useState(null);
  const [cropTargetItemIdx, setCropTargetItemIdx] = useState(null);
  const [cropBox, setCropBox] = useState(null); // { x, y, width, height }
  const [isDraggingCrop, setIsDraggingCrop] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const pdfCanvasRef = useRef(null);
  const pdfContainerRef = useRef(null);

  // Initialize PDF doc proxy when file is uploaded or analyzed
  useEffect(() => {
    if (!uploadFile) {
      setPdfDocProxy(null);
      return;
    }
    if (uploadFile.type === 'application/pdf' || uploadFile.name?.endsWith('.pdf')) {
      loadPdfDocument(uploadFile).then(doc => {
        setPdfDocProxy(doc);
        setPdfTotalPages(doc.numPages);
        setPdfPageNum(1);
      }).catch(err => {
        console.warn('PDF Preview init error:', err);
      });
    }
  }, [uploadFile]);

  // Render current PDF page to canvas
  const renderCurrentPdfPage = useCallback(async () => {
    if (!pdfDocProxy || !pdfCanvasRef.current) return;
    try {
      await renderPdfPageToCanvas(pdfDocProxy, pdfPageNum, pdfCanvasRef.current, pdfScale);
    } catch (err) {
      console.warn('Error rendering PDF page to canvas:', err);
    }
  }, [pdfDocProxy, pdfPageNum, pdfScale]);

  useEffect(() => {
    if (phase === 2 && pdfDocProxy) {
      renderCurrentPdfPage();
    }
  }, [phase, pdfDocProxy, pdfPageNum, pdfScale, renderCurrentPdfPage]);

  // Cropper Modal State
  const [isCropperModalOpen, setIsCropperModalOpen] = useState(false);
  const [cropModalSecIdx, setCropModalSecIdx] = useState(0);
  const [cropModalItemIdx, setCropModalItemIdx] = useState(null);

  // Open interactive cropper modal for a section/item, optionally jumping to a specific PDF page
  const handleOpenCropperModal = (secIdx = 0, itemIdx = null) => {
    setCropModalSecIdx(secIdx);
    setCropModalItemIdx(itemIdx);
    setIsCropperModalOpen(true);
  };

  // Jump to the figure's page in the PDF viewer and open the cropper modal
  const handleJumpAndCrop = (secIdx, itemIdx, pageNum) => {
    if (pageNum && pdfDocProxy) {
      setPdfPageNum(Math.max(1, Math.min(pdfTotalPages, pageNum)));
    }
    handleOpenCropperModal(secIdx, itemIdx);
  };

  // Handle completed crop from modal
  const handleCropComplete = ({ url, alt, width_pct, align, position, targetSectionIdx, targetItemIdx }) => {
    setSections(prev => {
      const next = [...prev];
      const secIdx = (targetSectionIdx !== undefined && targetSectionIdx !== null && next[targetSectionIdx]) ? targetSectionIdx : 0;
      if (!next[secIdx]) return prev;

      const sec = { ...next[secIdx] };
      const items = Array.isArray(sec.items) ? [...sec.items] : [];

      const newImageItem = {
        type: 'image',
        url,
        alt: alt || 'Figure géométrique',
        width_pct: width_pct || 80,
        align: align || 'center',
        position: position || ''
      };

      if (targetItemIdx !== null && targetItemIdx >= 0 && items[targetItemIdx]?.type === 'image') {
        items[targetItemIdx] = {
          ...items[targetItemIdx],
          url,
          alt: alt || items[targetItemIdx].alt || 'Figure géométrique',
          width_pct: width_pct || items[targetItemIdx].width_pct || 80,
          align: align || items[targetItemIdx].align || 'center',
          position: position || items[targetItemIdx].position || ''
        };
      } else if (targetItemIdx !== null && targetItemIdx >= 0) {
        items.splice(targetItemIdx + 1, 0, newImageItem);
      } else {
        items.push(newImageItem);
      }

      sec.items = items;
      next[secIdx] = sec;
      return next;
    });
  };

  // Trigger inline crop for a section/item
  const startCropForSection = (secIdx, itemIdx = null) => {
    handleOpenCropperModal(secIdx, itemIdx);
  };

  // Perform split-screen inline crop extraction
  const handleConfirmCrop = async () => {
    if (!pdfDocProxy || !cropBox || cropTargetSectionIdx === null) {
      setIsCropping(false);
      return;
    }
    try {
      const canvas = pdfCanvasRef.current;
      if (!canvas) return;

      const normRect = {
        x: cropBox.x / canvas.width,
        y: cropBox.y / canvas.height,
        width: cropBox.width / canvas.width,
        height: cropBox.height / canvas.height
      };

      const croppedDataUrl = await cropPdfRegion(pdfDocProxy, pdfPageNum, normRect, true, 2.5);

      handleCropComplete({
        url: croppedDataUrl,
        alt: `Figure extraite de la page ${pdfPageNum}`,
        width_pct: 80,
        align: 'center',
        targetSectionIdx: cropTargetSectionIdx,
        targetItemIdx: cropTargetItemIdx
      });

      setIsCropping(false);
      setCropBox(null);
      setCropTargetSectionIdx(null);
      setCropTargetItemIdx(null);
    } catch (err) {
      alert("Erreur lors de l'extraction de l'image : " + err.message);
    }
  };

  // Load API key from settings if updated
  useEffect(() => {
    const sync = () => {
      setProvider(localStorage.getItem('aiImportProvider') || 'gemini');
      setGeminiKey(localStorage.getItem('geminiApiKey') || '');
      let rawGemini = (localStorage.getItem('geminiModel') || '').trim();
      const deprecatedOrFictional = [
        'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash',
        'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', '2.5', '2.0', '1.5'
      ];
      if (!rawGemini || deprecatedOrFictional.includes(rawGemini)) {
        rawGemini = 'gemini-2.5-flash';
        localStorage.setItem('geminiModel', rawGemini);
      }
      setGeminiModel(rawGemini);
      setClaudeKey(localStorage.getItem('claudeApiKey') || '');
      const rawClaude = localStorage.getItem('claudeModel');
      setClaudeModel((!rawClaude || rawClaude.includes('4-5') || rawClaude === 'claude-3-haiku-20240307') ? 'claude-3-5-sonnet-20241022' : rawClaude);
      setProxyUrl(localStorage.getItem('claudeProxyUrl') || '');
      setDeepseekKey(localStorage.getItem('deepseekApiKey') || '');
      setDeepseekUrl(localStorage.getItem('deepseekApiUrl') || 'https://api.deepseek.com');
      const rawDs = localStorage.getItem('deepseekModel') || 'deepseek-reasoner';
      const dsModel = (rawDs === 'deepseek-v4-pro' || rawDs === 'deepseek-r1')
        ? 'deepseek-reasoner'
        : (rawDs === 'deepseek-v4-flash' || rawDs === 'deepseek-v3')
          ? 'deepseek-chat'
          : rawDs;
      setDeepseekModel(dsModel);
      setOpenaiKey(localStorage.getItem('openaiApiKey') || '');
      setOpenaiModel(localStorage.getItem('openaiModel') || 'gpt-4o');
    };

    sync();

    // Also fetch server-side config to auto-populate keys if not in localStorage
    fetch('/api/config')
      .then(r => r.ok ? r.json() : null)
      .then(cfg => {
        const ai = cfg?.ai_settings;
        if (ai) {
          if (ai.openaiApiKey && !localStorage.getItem('openaiApiKey')) {
            localStorage.setItem('openaiApiKey', ai.openaiApiKey);
            setOpenaiKey(ai.openaiApiKey);
          }
          if (ai.geminiApiKey && !localStorage.getItem('geminiApiKey')) {
            localStorage.setItem('geminiApiKey', ai.geminiApiKey);
            setGeminiKey(ai.geminiApiKey);
          }
          if (ai.deepseekApiKey && !localStorage.getItem('deepseekApiKey')) {
            localStorage.setItem('deepseekApiKey', ai.deepseekApiKey);
            setDeepseekKey(ai.deepseekApiKey);
          }
          if (ai.claudeApiKey && !localStorage.getItem('claudeApiKey')) {
            localStorage.setItem('claudeApiKey', ai.claudeApiKey);
            setClaudeKey(ai.claudeApiKey);
          }
          for (const prov of ['gemini', 'deepseek', 'claude', 'openai', 'groq']) {
            const flagKey = `${prov}_solve_solutions`;
            if (ai[flagKey] !== undefined) {
              const enabled = ai[flagKey] === true || ai[flagKey] === 'true';
              localStorage.setItem(flagKey, String(enabled));
            }
          }
        }
      })
      .catch(() => {});

    // Check which AI providers are ready on the server (including .env keys without exposing secrets)
    fetch('/api/ai/status')
      .then(r => r.ok ? r.json() : null)
      .then(st => {
        if (st && typeof st === 'object') {
          setServerAiReady({
            gemini: Boolean(st.gemini),
            openai: Boolean(st.openai),
            deepseek: Boolean(st.deepseek),
            claude: Boolean(st.claude)
          });
        }
      })
      .catch(() => {});

    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  // Poll background tasks list
  const fetchTasksList = useCallback(async () => {
    try {
      const list = await getExtractionTasks();
      setTasks(list || []);
      const online = await isCompanionAvailable();
      setIsCompanionOnline(online);
    } catch (err) {
      console.warn('[TasksList] fetch failed:', err);
    }
  }, []);

  useEffect(() => {
    fetchTasksList();
    const interval = setInterval(fetchTasksList, 2500);
    return () => clearInterval(interval);
  }, [fetchTasksList]);

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setSelectedFiles(files);
    setUploadFile(files[0]);
    setFileName(files.length === 1 ? files[0].name : `${files.length} fichiers sélectionnés`);
    setError('');
  };

  const handleRemoveSelectedFile = (idxToRemove) => {
    const next = selectedFiles.filter((_, idx) => idx !== idxToRemove);
    setSelectedFiles(next);
    if (next.length > 0) {
      setUploadFile(next[0]);
      setFileName(next.length === 1 ? next[0].name : `${next.length} fichiers sélectionnés`);
    } else {
      setUploadFile(null);
      setFileName('');
    }
  };

  const buildExtractionUserPrompt = (pageCount, solveSolutions, preExtractedPdfText = '', hasVisualDocument = true, sourceFileName = '') => {
    const pageNote = pageCount && pageCount > 1
      ? `⚠️ CE DOCUMENT COMPORTE EXACTEMENT ${pageCount} PAGES (de la page 1 à la page ${pageCount}).\nTu DOIS IMPÉRATIVEMENT lire, parcourir et extraire l'intégralité de CHAQUE page de la page 1 jusqu'à la dernière page ${pageCount} sans t'arrêter en cours de route et sans sauter aucune section.`
      : `⚠️ Tu DOIS IMPÉRATIVEMENT extraire l'intégralité absolue du document du début à la toute fin sans rien omettre.`;

    const activeSourceName = sourceFileName || fileName || uploadFile?.name || '';
    const fileHint = activeSourceName
      ? `\n📎 NOM DU FICHIER SOURCE : "${activeSourceName}" (indice utile pour repérer l'année exacte et Normale/Rattrapage ; vérifie toujours avec le sujet).\n`
      : '';

    const visualAnchor = hasVisualDocument
      ? `\n🔬 LECTURE VISUELLE STRICTE : Lis CHAQUE formule, nombre, racine carrée (\\sqrt{...}), valeur absolue (|...|), signe (-/+) et exposant directement sur l'image visuelle de la page, sans jamais modifier un chiffre ni compléter de mémoire.\n`
      : '';

    const textFusion = !hasVisualDocument && preExtractedPdfText && preExtractedPdfText.trim()
      ? `\n\n📄 TEXTE BRUT DÉTECTÉ DU PDF :\n"""\n${preExtractedPdfText.trim()}\n"""\n`
      : '';

    const commonRules = `
${pageNote}${fileHint}
${visualAnchor}${textFusion}
🎯 EXIGENCES STRICTES D'EXHAUSTIVITÉ TOTALE (AUCUN MANQUE TOLÉRÉ) :
1. COURS THÉORIQUES (الدروس النظرية) :
   - Extrais L'INTÉGRALITÉ des chapitres, sections et sous-sections.
   - Inclus CHAQUE définition (تعريف), propriété (خاصية), théorème (مبرهنة), corollaire (نتيجة), démonstration/preuve (برهان), exemple (مثال), remarque (ملاحظة), activité (نشاط) et application (تطبيق).
   - Ne résume RIEN, ne tronque AUCUNE formule mathématique.

2. SÉRIES D'EXERCICES ET DEVOIRS (سلاسل التمارين والفروض والامتحانات) :
   - Extrais TOUS les exercices du premier au dernier (Exercice 1, Exercice 2, Exercice 3, etc.).
   - Pour CHAQUE exercice, extrais l'énoncé COMPLET avec ABSOLUMENT TOUTES les questions et sous-questions (1., 2.a., 2.b., 3.a., etc.) dans "content" et dans "items".
   - Il est STRICTEMENT INTERDIT de ne copier que la première ligne d'un exercice.
   - Ne retourne JAMAIS une liste vide de sections si le document contient des exercices ou du cours.

3. CONSERVATION STRICTE DE LA LANGUE D'ORIGINE :
   - Si le document est en ARABE, extrais TOUT en arabe (titres, cours, énoncés, remarques). Ne traduis JAMAIS vers le français.
   - Si le document est en FRANÇAIS, extrais TOUT en français.

4. SYNTAXE LATEX RIGOUREUSE :
   - Encadre CHAQUE symbole, lettre de variable ($x, y, n, u_n$) et formule mathématique par $...$ (inline) ou $$...$$ (display).
`;

    if (solveSolutions) {
      return `${commonRules}\nTranscris et extrais l'intégralité absolue du document, résous les exercices de manière détaillée dans "solution" et génère le JSON complet.`;
    } else {
      return `${commonRules}\nExtrais et structure fidèlement tout le contenu sans résoudre. IMPORTANT : Laisse le champ "solution" vide ("") pour chaque exercice et "interactive_answers" comme tableau vide []. Ne résous rien et génère le JSON complet.`;
    }
  };

  const MOROCCAN_SOLVE_ADDENDUM = `
════════════════════════════════════════════════════════════
🎯 RÈGLES DE RÉSOLUTION OFFICIELLES (INSPECTEUR PÉDAGOGIQUE MAROCAIN)
════════════════════════════════════════════════════════════
Pour chaque exercice, activité ou application résolue dans le champ "solution" :
1. DÉMARCHE D'UN INSPECTEUR PÉDAGOGIQUE / PROFESSEUR AGRÉGÉ MAROCAIN :
   - Respecte scrupuleusement le programme officiel marocain du niveau détecté (Tronc Commun, 1Bac, 2Bac PC/SVT, 2Bac SM).
   - ⚠️ RÈGLE DE L'HÔPITAL STRICTEMENT INTERDITE pour les limites (sanctionnée par 0 pt au Baccalauréat marocain). Utiliser exclusivement les méthodes officielles : factorisation par le monôme dominant, quantité conjuguée, encadrements, ou limites usuelles ($\\lim_{x\\to 0}\\frac{e^x-1}{x}=1$, $\\lim_{x\\to 0}\\frac{\\ln(1+x)}{x}=1$).
   - Pour 2Bac PC/SVT : ni Rolle ni TAF (utiliser uniquement le TVI et le signe de la dérivée) ; pas d'intégrales par changement de variable (uniquement IPP et primitives directes).
   - Pour 1Bac : pas de calculs de limites par les dérivées, pas de ln/exp ni intégrales.
   - Pour Tronc Commun : pas de limites ni de dérivées (monotonie par taux d'accroissement $T$).
2. RIGUEUR DES HYPOTHÈSES : Énoncer et vérifier toutes les hypothèses avant d'appliquer un théorème (continuité sur $[a,b]$ pour TVI, monotonie stricte pour bijection, récurrence en 3 étapes : initialisation, hérédité, conclusion).
3. FORMULATION & LATEX : Numérotation exacte des questions (1., 2.a., 2.b...), formules KaTeX soignées ($...$ et $$...$$), et encadrement des résultats finaux dans \\boxed{...}.
   - ⚠️ INTERDICTION STRICTE DE \\cline : KaTeX ne supporte pas \\cline. Utiliser EXCLUSIVEMENT \\hline pour toutes les lignes de séparation !
   - ⚠️ ENCADREMENT PAR $$ ... $$ : Tout environnement \\begin{array} ... \\end{array} (tableaux de signes, matrices) DOIT être encadré par $$ ouvrant et $$ fermant.
4. ÉCLAIRAGE PÉDAGOGIQUE & BARÈME :
   - RÈGLE ABSOLUE : Tu DOIS OBLIGATOIREMENT rédiger d'abord l'intégralité du corrigé mathématique détaillé question par question.
   - N'inclure un barème indicatif de notation que SI le document est explicitement un Devoir Surveillé (Contrôle continu / فرض محروس) ou un Examen officiel. Ce barème doit être placé STRICTEMENT À LA FIN du corrigé en tant que tableau récapitulatif additionnel, et ne doit JAMAIS remplacer ni occulter la résolution détaillée. Pour les cours et séries d'exercices ordinaires, ne JAMAIS générer de tableau de barème.`;

  const fetchGeminiWithPdf = async (base64Data, fileType, pageCount) => {
    const isPdf = (fileType && fileType.includes('pdf')) || uploadFile?.name?.toLowerCase().endsWith('.pdf');
    const safeMime = isPdf ? 'application/pdf' : (fileType && fileType.includes('/') ? fileType : 'image/jpeg');

    const solveSolutions = isAutoSolveOnExtractionEnabled('gemini');
    const NO_SOLUTION_ADDENDUM = `
⚠️ INSTRUCTION STRICTE — MODE EXTRACTION UNIQUEMENT (SANS RÉSOLUTION) :
- Tu dois extraire et structurer FIDÈLEMENT tout le contenu du document (énoncés, cours, définitions, théorèmes, propriétés, remarques, activités, applications).
- Pour le champ "solution" de chaque exercice, écris UNIQUEMENT la chaîne vide "" — ne fournis AUCUNE résolution, aucune étape de calcul, aucune réponse numérique.
- Pour le tableau "interactive_answers", retourne un tableau vide [].
- N'explique pas pourquoi tu ne résous pas. Mets juste "" dans le champ solution.
- Cette consigne est ABSOLUE et PRIORITAIRE sur toutes les autres instructions du prompt système.`;

    const systemContent = solveSolutions
      ? getEffectiveLessonPrompt() + MOROCCAN_SOLVE_ADDENDUM
      : getEffectiveLessonPrompt() + NO_SOLUTION_ADDENDUM;

    const userText = buildExtractionUserPrompt(pageCount, solveSolutions, '', true);

    // Dynamic model cascade for Gemini with high-precision OCR models first & backend fallback
    let userPref = (geminiModel || '').trim().replace(/^models\//, '');
    const deprecatedOrFictional = [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash',
      'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', '2.5', '2.0', '1.5'
    ];
    if (!userPref || deprecatedOrFictional.includes(userPref)) {
      userPref = 'gemini-2.5-flash';
    }
    const defaultCascade = [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-3-flash-preview',
      'gemini-flash-latest',
      'gemini-pro-latest',
      'gemini-2.5-flash-lite',
      'gemini-flash-lite-latest'
    ];
    const cascade = Array.from(new Set([userPref, ...defaultCascade].filter(Boolean)));

    let lastErr = null;

    // Helper: try backend server proxy which uses server GEMINI_API_KEY
    const tryServerProxy = async (modelToUse) => {
      try {
        const clientToken = localStorage.getItem('token') || '';
        const proxyRes = await fetch('/api/gemini/generate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(clientToken ? { 'Authorization': `Bearer ${clientToken}` } : {})
          },
          credentials: 'include',
          body: JSON.stringify({
            model: modelToUse,
            apiKey: geminiKey || undefined,
            contents: [
              {
                parts: [
                  {
                    inlineData: {
                      mimeType: safeMime,
                      data: base64Data
                    }
                  },
                  { text: userText }
                ]
              }
            ],
            systemInstruction: { parts: [{ text: systemContent }] },
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens: 65536,
              temperature: 0,
              mediaResolution: "MEDIA_RESOLUTION_HIGH"
            }
          })
        });
        if (proxyRes.ok) {
          const proxyData = await proxyRes.json();
          const candidate = proxyData?.data?.candidates?.[0];
          if (candidate?.content?.parts) {
            const nonThoughtParts = candidate.content.parts.filter(p => !p.thought);
            const textParts = (nonThoughtParts.length > 0 ? nonThoughtParts : candidate.content.parts)
              .map(p => p.text || '')
              .join('');
            if (textParts.trim()) return textParts;
          }
        } else {
          const proxyErrData = await proxyRes.json().catch(() => ({}));
          const pMsg = proxyErrData?.error || `Erreur serveur ${proxyRes.status}`;
          lastErr = new Error(pMsg);
          if (proxyRes.status === 401) {
            throw new Error('Session expirée — veuillez vous reconnecter pour utiliser les outils d\'extraction.');
          }
          if (proxyRes.status === 403 || /leaked|permission_denied|api key not valid|api_key_invalid/i.test(pMsg)) {
            throw lastErr;
          }
        }
      } catch (proxyErr) {
        if (/Session expirée|انتهت صلاحية الجلسة|leaked|permission_denied|api key not valid|api_key_invalid/i.test(proxyErr.message)) {
          throw proxyErr;
        }
        console.warn('[Server Proxy Fallback] Failed:', proxyErr.message);
      }
      return null;
    };

    for (let i = 0; i < cascade.length; i++) {
      const modelToUse = cascade[i];
      setProgress(`Envoi à Google Gemini [${modelToUse}] (${i + 1}/${cascade.length})...`);

      // If geminiKey is available, try direct endpoint first
      if (geminiKey && geminiKey.trim()) {
        const cleanModelToUse = modelToUse.replace(/^models\//, '');
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModelToUse}:generateContent?key=${geminiKey.trim()}`;

        const buildGeminiPayload = (useHighMediaRes) => ({
          contents: [
            {
              parts: [
                {
                  inlineData: {
                    mimeType: safeMime,
                    data: base64Data
                  }
                },
                {
                  text: userText
                }
              ]
            }
          ],
          systemInstruction: {
            parts: [{ text: systemContent }]
          },
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 65536,
            temperature: 0,
            ...(useHighMediaRes ? { mediaResolution: "MEDIA_RESOLUTION_HIGH" } : {})
          }
        });

        try {
          let res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildGeminiPayload(true))
          });

          if (!res.ok && res.status === 400) {
            const firstErr = await res.clone().json().catch(() => ({}));
            const firstMsg = firstErr?.error?.message || '';
            if (/mediaResolution|Unknown name/i.test(firstMsg)) {
              res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(buildGeminiPayload(false))
              });
            }
          }

          if (res.ok) {
            const data = await res.json();
            const candidate = data?.candidates?.[0];
            if (candidate?.content?.parts) {
              const nonThoughtParts = candidate.content.parts.filter(p => !p.thought);
              const textParts = (nonThoughtParts.length > 0 ? nonThoughtParts : candidate.content.parts)
                .map(p => p.text || '')
                .join('');
              if (textParts.trim()) {
                return textParts;
              }
            }
          } else {
            const err = await res.json().catch(() => ({}));
            const msg = err?.error?.message || `Erreur HTTP ${res.status}`;
            console.warn(`[Gemini Direct] Model ${modelToUse} failed (${res.status}): ${msg}`);
            if (res.status === 403 || /leaked|permission_denied|api key not valid|api_key_invalid/i.test(msg)) {
              throw new Error(`Clé Google Gemini révoquée ou invalide (${msg}). Veuillez saisir une nouvelle clé ci-dessous.`);
            }
            lastErr = new Error(`Gemini [${modelToUse}] (${res.status}): ${msg}`);
          }
        } catch (err) {
          lastErr = err;
          if (/leaked|permission_denied|api key not valid|api_key_invalid|révoquée ou invalide|ملغى أو غير صالح/i.test(err.message)) {
            throw err;
          }
          console.warn(`[Gemini Direct] Model ${modelToUse} direct fetch failed:`, err.message);
        }
      }

      // Try server proxy fallback (uses server-side GEMINI_API_KEY)
      setProgress(`Connexion via passerelle serveur sécurisée [${modelToUse}]...`);
      try {
        const proxyResult = await tryServerProxy(modelToUse);
        if (proxyResult) {
          return proxyResult;
        }
      } catch (proxyErr) {
        lastErr = proxyErr;
        if (/leaked|permission_denied|api key not valid|api_key_invalid/i.test(proxyErr.message)) {
          throw proxyErr;
        }
      }

      if (i < cascade.length - 1) {
        setProgress(`Bascule vers le modèle de secours suivant...`);
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    throw lastErr || new Error("Tous les modèles Gemini de secours ont échoué.");
  };

  const streamClaudeWithPdf = async (base64Data, fileType, pageCount) => {
    const endpoint = proxyUrl || 'https://api.anthropic.com/v1/messages';
    const headers = {
      'Content-Type': 'application/json',
    };
    if (proxyUrl) {
      if (claudeKey) headers['x-api-key'] = claudeKey;
    } else {
      headers['x-api-key'] = claudeKey;
      headers['anthropic-version'] = '2023-06-01';
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    }

    const isPdf = (fileType && fileType.includes('pdf')) || uploadFile?.name?.toLowerCase().endsWith('.pdf');
    const safeMime = isPdf ? 'application/pdf' : (fileType && fileType.includes('/') ? fileType : 'image/jpeg');
    const sourceBlock = isPdf
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Data } }
      : { type: 'image', source: { type: 'base64', media_type: safeMime, data: base64Data } };

    const solveSolutions = isAutoSolveOnExtractionEnabled('claude');
    const NO_SOLUTION_ADDENDUM = `
⚠️ INSTRUCTION STRICTE — MODE EXTRACTION UNIQUEMENT (SANS RÉSOLUTION) :
- Tu dois extraire et structurer FIDÈLEMENT tout le contenu du document (énoncés, cours, définitions, théorèmes, propriétés, remarques, activités, applications).
- Pour le champ "solution" de chaque exercice, écris UNIQUEMENT la chaîne vide "" — ne fournis AUCUNE résolution, aucune étape de calcul, aucune réponse numérique.
- Pour le tableau "interactive_answers", retourne un tableau vide [].
- N'explique pas pourquoi tu ne résous pas. Mets juste "" dans le champ solution.
- Cette consigne est ABSOLUE et PRIORITAIRE sur toutes les autres instructions du prompt système.`;

    const systemContent = solveSolutions
      ? getEffectiveLessonPrompt() + MOROCCAN_SOLVE_ADDENDUM
      : getEffectiveLessonPrompt() + NO_SOLUTION_ADDENDUM;

    const userText = buildExtractionUserPrompt(pageCount, solveSolutions, '', true);
    const maxTokens = (claudeModel && (claudeModel.includes('3-7') || claudeModel.includes('opus-4') || claudeModel.includes('sonnet-4'))) ? 16000 : 8192;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: claudeModel,
        max_tokens: maxTokens,
        stream: true,
        system: systemContent,
        messages: [{
          role: 'user',
          content: [
            sourceBlock,
            { type: 'text', text: userText }
          ]
        }]
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err?.error?.message || err?.message || JSON.stringify(err);
      throw new Error(`Erreur Claude ${res.status}: ${msg}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let accumulated = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const dataStr = line.slice(6).trim();
        if (dataStr === '[DONE]') break;
        try {
          const evt = JSON.parse(dataStr);
          if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta') {
            accumulated += evt.delta.text;
            const secCount = (accumulated.match(/"id"/g) || []).length;
            setProgress(`⚡ Réception en cours... ${secCount > 0 ? `${secCount} sections détectées` : ''} (${(accumulated.length/1000).toFixed(1)}k caractères)`);
          }
        } catch { /* skip */ }
      }
    }

    return accumulated;
  };

  const extractTextFromPdf = async (file) => {
    const arrayBuffer = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map(item => item.str).join(' ');
      fullText += `--- PAGE ${i} ---\n${pageText}\n\n`;
    }
    return fullText;
  };

  const fetchDeepSeekWithText = async (pdfText, pageCount) => {
    const rawModel = deepseekModel || 'deepseek-reasoner';
    const modelToUse = (rawModel === 'deepseek-v4-pro' || rawModel === 'deepseek-r1')
      ? 'deepseek-reasoner'
      : (rawModel === 'deepseek-v4-flash' || rawModel === 'deepseek-v3')
        ? 'deepseek-chat'
        : rawModel;
    const cleanUrl = deepseekUrl.trim().replace(/\/$/, '');
    const endpoint = `${cleanUrl}/v1/chat/completions`;

    const solveSolutions = isAutoSolveOnExtractionEnabled('deepseek');

    const NO_SOLUTION_ADDENDUM = `
⚠️ INSTRUCTION STRICTE — MODE EXTRACTION UNIQUEMENT (SANS RÉSOLUTION) :
- Tu dois extraire et structurer FIDÈLEMENT tout le contenu du document (énoncés, cours, définitions, théorèmes, propriétés, remarques, activités, applications).
- Pour le champ "solution" de chaque exercice, écris UNIQUEMENT la chaîne vide "" — ne fournis AUCUNE résolution, aucune étape de calcul, aucune réponse numérique.
- Pour le tableau "interactive_answers", retourne un tableau vide [].
- N'explique pas pourquoi tu ne résous pas. Mets juste "" dans le champ solution.
- Cette consigne est ABSOLUE et PRIORITAIRE sur toutes les autres instructions du prompt système.`;

    const systemContent = solveSolutions
      ? getEffectiveLessonPrompt() + MOROCCAN_SOLVE_ADDENDUM
      : getEffectiveLessonPrompt() + NO_SOLUTION_ADDENDUM;

    const userContent = `TEXTE DU DOCUMENT EXTRAIT DU PDF :
${pdfText}

${buildExtractionUserPrompt(pageCount, solveSolutions, '', false)}`;

    const payload = {
      model: modelToUse,
      messages: [
        { role: "system", content: systemContent },
        { role: "user",   content: userContent }
      ],
      max_tokens: 8192,
      response_format: !modelToUse.includes('reasoner') ? { type: 'json_object' } : undefined,
      temperature: 0
    };

    // 1. If deepseekKey is provided locally, prefer direct call or use server proxy with auth
    const clientToken = localStorage.getItem('token') || '';

    // If local key is provided, try direct call or server proxy with fallback
    if (deepseekKey && deepseekKey.trim()) {
      try {
        const headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${deepseekKey.trim()}`
        };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const data = await res.json();
          const content = data?.choices?.[0]?.message?.content;
          if (content && content.trim()) return content;
        } else {
          const err = await res.json().catch(() => ({}));
          const msg = err?.error?.message || err?.message || `HTTP ${res.status}`;
          console.warn(`[DeepSeek Direct] Call returned ${res.status}: ${msg}. Attempting server proxy...`);
        }
      } catch (directErr) {
        console.warn('[DeepSeek Direct Call Failed, trying server proxy]:', directErr.message);
      }
    }

    // 2. Try secure server proxy (/api/deepseek/generate)
    try {
      const proxyRes = await fetch('/api/deepseek/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(clientToken ? { 'Authorization': `Bearer ${clientToken}` } : {})
        },
        credentials: 'include',
        body: JSON.stringify({
          ...payload,
          baseUrl: cleanUrl,
          apiKey: deepseekKey?.trim() || undefined
        })
      });
      if (proxyRes.ok) {
        const proxyJson = await proxyRes.json();
        const content = proxyJson?.data?.choices?.[0]?.message?.content;
        if (content && content.trim()) return content;
      } else if (proxyRes.status === 401) {
        if (!deepseekKey?.trim()) {
          throw new Error('Session expirée — veuillez vous reconnecter pour utiliser DeepSeek.');
        }
      } else if (!deepseekKey?.trim()) {
        const err = await proxyRes.json().catch(() => ({}));
        throw new Error(err?.error || `Erreur DeepSeek ${proxyRes.status}`);
      }
    } catch (proxyErr) {
      if (/Session expirée|انتهت صلاحية الجلسة/.test(proxyErr.message) && !deepseekKey?.trim()) {
        throw proxyErr;
      }
      console.warn('[DeepSeek Proxy] Server proxy error:', proxyErr.message);
    }

    // 3. Final Direct Fallback if local key exists and wasn't successful yet
    if (deepseekKey && deepseekKey.trim()) {
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${deepseekKey.trim()}`
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg = err?.error?.message || err?.message || JSON.stringify(err);
        throw new Error(`Erreur DeepSeek ${res.status}: ${msg}`);
      }

      const data = await res.json();
      return data?.choices?.[0]?.message?.content;
    }

    throw new Error('Veuillez configurer une clé API DeepSeek valide.');
  };

  const fetchOpenAIWithDocument = async (activeFile, base64Data, fileType, pageCount) => {
    const solveSolutions = isAutoSolveOnExtractionEnabled('openai');
    const NO_SOLUTION_ADDENDUM = `
⚠️ INSTRUCTION STRICTE — MODE EXTRACTION UNIQUEMENT (SANS RÉSOLUTION) :
- Tu dois extraire et structurer FIDÈLEMENT tout le contenu du document (énoncés, cours, définitions, théorèmes, propriétés, remarques, activités, applications).
- Pour le champ "solution" de chaque exercice, écris UNIQUEMENT la chaîne vide "" — ne fournis AUCUNE résolution, aucune étape de calcul, aucune réponse numérique.
- Pour le tableau "interactive_answers", retourne un tableau vide [].
- N'explique pas pourquoi tu ne résous pas. Mets juste "" dans le champ solution.
- Cette consigne est ABSOLUE et PRIORITAIRE sur toutes les autres instructions du prompt système.`;

    const systemContent = solveSolutions
      ? getEffectiveLessonPrompt() + MOROCCAN_SOLVE_ADDENDUM
      : getEffectiveLessonPrompt() + NO_SOLUTION_ADDENDUM;

    const isPdf = (fileType && fileType.includes('pdf')) || activeFile?.name?.toLowerCase().endsWith('.pdf');
    const safeMime = isPdf ? 'application/pdf' : (fileType && fileType.includes('/') ? fileType : 'image/jpeg');

    let pageImages = [];

    if (isPdf && activeFile) {
      try {
        setProgress('Génération des aperçus visuels haute résolution pour OpenAI Vision...');
        const snapshots = await buildPageSnapshotsMap(activeFile, Math.min(Math.max(pageCount || 1, 1), 12), 2.2);
        pageImages = Object.values(snapshots).filter(Boolean);
      } catch (err) {
        console.warn('[PDF Snapshot rendering for OpenAI Vision failed]:', err);
      }
    }

    const userText = buildExtractionUserPrompt(pageCount, solveSolutions, '', true);
    const contentParts = [];

    if (!isPdf && base64Data) {
      contentParts.push({
        type: 'image_url',
        image_url: {
          url: `data:${safeMime};base64,${base64Data}`,
          detail: 'high'
        }
      });
    } else if (pageImages.length > 0) {
      for (const imgUrl of pageImages) {
        contentParts.push({
          type: 'image_url',
          image_url: {
            url: imgUrl,
            detail: 'high'
          }
        });
      }
    }

    contentParts.push({
      type: 'text',
      text: userText
    });

    const targetModel = openaiModel || 'gpt-4o';
    const isReasoning = targetModel.startsWith('o1') || targetModel.startsWith('o3');

    const payload = {
      model: targetModel,
      messages: [
        { role: 'system', content: systemContent },
        { role: 'user', content: contentParts }
      ],
      ...(isReasoning
        ? { max_completion_tokens: 25000 }
        : {
            max_tokens: 16000,
            temperature: 0,
            response_format: { type: 'json_object' }
          })
    };

    let lastErr = null;

    // 1. Direct fetch to OpenAI API
    if (openaiKey && openaiKey.trim()) {
      try {
        setProgress(`Envoi direct à OpenAI [${targetModel}]...`);
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${openaiKey.trim()}`
          },
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content;
          if (text && text.trim()) return text;
        } else {
          const errData = await res.json().catch(() => ({}));
          const msg = errData?.error?.message || `HTTP ${res.status}`;
          lastErr = new Error(`OpenAI Direct (${res.status}): ${msg}`);
        }
      } catch (directErr) {
        lastErr = directErr;
      }
    }

    // 2. Fallback to server proxy (/api/openai/generate)
    try {
      setProgress(`Passerelle serveur OpenAI [${targetModel}]...`);
      const proxyRes = await fetch('/api/openai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: openaiKey?.trim() || undefined,
          model: targetModel,
          messages: [
            { role: 'system', content: systemContent },
            { role: 'user', content: contentParts }
          ],
          max_tokens: isReasoning ? 25000 : 16000,
          temperature: isReasoning ? undefined : 0.1,
          response_format: isReasoning ? undefined : { type: 'json_object' }
        })
      });

      if (proxyRes.ok) {
        const proxyData = await proxyRes.json();
        const text = proxyData?.data?.choices?.[0]?.message?.content;
        if (text && text.trim()) return text;
      } else {
        const errData = await proxyRes.json().catch(() => ({}));
        const msg = errData?.error || `HTTP ${proxyRes.status}`;
        lastErr = new Error(`OpenAI Server Proxy: ${msg}`);
      }
    } catch (proxyErr) {
      lastErr = proxyErr;
    }

    throw lastErr || new Error("Échec de l'extraction avec OpenAI.");
  };

  const handleAnalyze = async () => {
    if (provider === 'openai' && !openaiKey && !serverAiReady.openai) {
      setError('Clé API OpenAI manquante. Veuillez la configurer.');
      return;
    }
    if (provider === 'gemini' && !geminiKey && !serverAiReady.gemini) {
      setError('Clé API Gemini manquante. Veuillez la configurer.');
      return;
    }
    if (provider === 'claude' && !claudeKey && !serverAiReady.claude) {
      setError('Clé API Claude manquante. Veuillez la configurer.');
      return;
    }
    if (provider === 'deepseek' && !deepseekKey && !serverAiReady.deepseek) {
      setError('Clé API DeepSeek manquante. Veuillez la configurer.');
      return;
    }
    const activeFile = uploadFile || selectedFiles[0];
    if (!activeFile) {
      setError('Veuillez sélectionner un fichier PDF ou une image.');
      return;
    }
    if (!uploadFile) {
      setUploadFile(activeFile);
    }

    setLoading(true);
    setError('');
    setDetectedModels([]);
    setProgress('Préparation du fichier...');
    setProgressPercent(5);

    let progressInterval = setInterval(() => {
      setProgressPercent(prev => {
        if (prev < 30) {
          setProgress('Lecture et encodage du document...');
          return prev + 5;
        } else if (prev < 65) {
          setProgress('Envoi à l\'IA & traitement...');
          return prev + 3;
        } else if (prev < 92) {
          setProgress('Génération de la fiche structurée LaTeX...');
          return prev + 1;
        }
        return prev;
      });
    }, 800);

    try {
      let pageCount = pdfTotalPages || 1;
      let pdfCoverText = '';
      const isPdfFile = activeFile.type === 'application/pdf' || activeFile.name?.toLowerCase().endsWith('.pdf');
      if (isPdfFile) {
        try {
          const buf = await activeFile.arrayBuffer();
          const d = await pdfjsLib.getDocument({ data: buf }).promise;
          pageCount = d.numPages;
          setPdfTotalPages(d.numPages);
          try {
            const p1 = await d.getPage(1);
            const tc = await p1.getTextContent();
            pdfCoverText = tc.items.map(it => it.str).join(' ');
          } catch (_) {}
        } catch (pageErr) {
          console.warn('[PageCount] Error getting page count:', pageErr);
        }
      }

      let rawText = '';
      
      if (provider === 'claude') {
        const base64Data = await fileToBase64(activeFile);
        setProgress(`Envoi du document (${pageCount} page(s)) à Anthropic Claude...`);
        rawText = await streamClaudeWithPdf(base64Data, activeFile.type, pageCount);
      } else if (provider === 'deepseek') {
        if (!isPdfFile) {
          throw new Error("DeepSeek ne prend en charge que les fichiers textuels (PDF). Veuillez utiliser Gemini ou Claude pour les images.");
        }
        setProgress(`Extraction du texte du PDF (${pageCount} page(s))...`);
        const pdfText = await extractTextFromPdf(activeFile);
        if (pdfText) pdfCoverText = pdfText;
        setProgress('Envoi du texte à DeepSeek...');
        rawText = await fetchDeepSeekWithText(pdfText, pageCount);
      } else if (provider === 'openai') {
        const base64Data = await fileToBase64(activeFile);
        setProgress(`Envoi du document (${pageCount} page(s)) à OpenAI [${openaiModel}]...`);
        rawText = await fetchOpenAIWithDocument(activeFile, base64Data, activeFile.type, pageCount);
      } else {
        const base64Data = await fileToBase64(activeFile);
        setProgress(`Envoi du fichier (${pageCount} page(s)) à Google Gemini...`);
        rawText = await fetchGeminiWithPdf(base64Data, activeFile.type, pageCount);
      }

      if (!rawText) {
        throw new Error("L'API n'a retourné aucun contenu.");
      }

      let parsed;
      let parseError = null;
      try {
        const res = parseAiJsonResponse(rawText);
        parsed = res.parsed;
        console.log(`[JSON Parse] Succeeded via strategy: ${res.strategyUsed}`);
      } catch (e) {
        parseError = e;
        console.warn('[JSON Parse] safeJsonParser failed, trying legacy fallback:', e.message);
        let cleanText = rawText.trim();
        if (cleanText.includes('</think>')) cleanText = cleanText.split('</think>').pop().trim();
        cleanText = sanitizeLatexJson(cleanText);
        const legacyStrategies = [
          (txt) => JSON.parse(extractJsonFromText(txt)),
          (txt) => JSON.parse(escapeLiteralNewlinesInJson(extractJsonFromText(txt))),
          (txt) => JSON.parse(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(extractJsonFromText(txt)))),
          (txt) => JSON.parse(repairTruncatedJson(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(extractJsonFromText(txt)))))
        ];
        for (let i = 0; i < legacyStrategies.length; i++) {
          try {
            parsed = legacyStrategies[i](cleanText);
            break;
          } catch (le) {
            parseError = le;
          }
        }
      }

      if (!parsed) {
        throw new Error(
          `Impossible de lire la réponse JSON.\n` +
          `Erreur : ${parseError ? parseError.message : 'JSON invalide'}\n\n` +
          `💡 Solutions :\n` +
          `• Essayez un autre modèle/moteur d'IA\n` +
          `• Découpez le document en sections plus courtes\n` +
          `• Vérifiez ou saisissez votre clé API`
        );
      }

      console.log('[Extraction Response]:', parsed);

      const header = parsed?.header || (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {});
      let rawSections = [];
      if (Array.isArray(parsed)) {
        rawSections = parsed;
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.sections)) rawSections = parsed.sections;
        else if (Array.isArray(parsed.items)) rawSections = parsed.items;
        else if (Array.isArray(parsed.exercises)) rawSections = parsed.exercises;
        else if (Array.isArray(parsed.exercices)) rawSections = parsed.exercices;
        else if (Array.isArray(parsed.series)) rawSections = parsed.series;
        else if (Array.isArray(parsed.serie)) rawSections = parsed.serie;
        else if (Array.isArray(parsed.questions)) rawSections = parsed.questions;
        else if (Array.isArray(parsed.parties)) rawSections = parsed.parties;
        else if (Array.isArray(parsed.content)) rawSections = parsed.content;
        else if (Array.isArray(parsed.data)) rawSections = parsed.data;
        else if (Array.isArray(parsed.cours)) rawSections = parsed.cours;
        else if (parsed.course && Array.isArray(parsed.course.sections)) rawSections = parsed.course.sections;
        else if (parsed.course && Array.isArray(parsed.course.items)) rawSections = parsed.course.items;
        else {
          const skipKeys = new Set(['points_table', 'topics', 'general_instructions', 'subject_components', 'notations']);
          const arrayEntry = Object.entries(parsed).find(([k, val]) => !skipKeys.has(k) && Array.isArray(val) && val.length > 0 && typeof val[0] === 'object');
          if (arrayEntry) {
            rawSections = arrayEntry[1];
          }
        }
      }

      if (rawSections.length === 0) {
        if (parsed.content || parsed.questions || parsed.exercice || parsed.enonce) {
          rawSections = [parsed];
        } else {
          throw new Error("L'IA n'a retourné aucun exercice ni contenu pour ce document. Veuillez vérifier le document ou réessayer avec un autre modèle d'IA.");
        }
      }

      // Populate form state safely
      setFicheTitle(header.fiche_title || header.title || '');
      setSubject(header.subject || 'Mathématiques');
      setPrepTitle(header.prep_title || 'Préparation aux concours');
      setTeacher(header.teacher || '');
      setPhone(header.phone || '');
      setTopics(Array.isArray(header.topics) ? header.topics : []);
      if (header.total_points) setTotalPoints(header.total_points);

      // Deterministic Document Architecture Classifier
      const rawTitle = ((header.fiche_title || header.title || '') + ' ' + (header.prep_title || '')).trim();
      const isSeries = /سلسلة|s[ée]rie|travaux dirig[ée]s|fiche d['’]exercices|تمارين تطبيقية|أعمال موجهة/i.test(rawTitle);
      const isHomework = /فرض|devoir|contr[ôo]le continu|ds\s*n?°?|dm\s*n?°?/i.test(rawTitle);
      const isConcours = /مباراة|concours|fmp|ensam?|apesa/i.test(rawTitle);
      
      const isOfficialNational = !isSeries && !isHomework && !isConcours && Boolean(
        header.doc_type === 'national' ||
        (header.is_national_exam && /^(الامتحان الوطني الموحد|examen national)/i.test((header.fiche_title || '').trim())) ||
        /NS\s*\d+|NR\s*\d+/i.test(rawTitle)
      );

      const isSummary = !isSeries && !isHomework && !isConcours && !isOfficialNational && Boolean(
        header.doc_type === 'summary' ||
        header.is_summary ||
        header.summary_meta ||
        /ملخص|r[ée]sum[ée]|synth[èe]se|fiche m[ée]mo/i.test(rawTitle)
      );

      let finalDocType = header.doc_type || 'course';
      if (isSeries) {
        finalDocType = 'exercises';
      } else if (isHomework) {
        finalDocType = 'homework';
      } else if (isConcours) {
        finalDocType = 'concours';
      } else if (isOfficialNational) {
        finalDocType = 'national';
      } else if (isSummary) {
        finalDocType = 'summary';
      } else if (header.doc_type) {
        finalDocType = header.doc_type;
      }

      const resolvedNatMeta = isOfficialNational
        ? resolveNationalExamMetadata({
            header,
            sections: rawSections,
            docName: activeFile?.name || '',
            rawText: pdfCoverText,
          })
        : null;

      if (resolvedNatMeta?.fiche_title) {
        setFicheTitle(resolvedNatMeta.fiche_title);
      }

      setDocType(finalDocType);
      setIsNationalExam(isOfficialNational);
      if (isOfficialNational) {
        setNationalExamMeta(resolvedNatMeta?.national_exam_meta || header.national_exam_meta || null);
      }
      setViewNationalTemplate(isOfficialNational);

      setIsSummarySheet(isSummary);
      if (header.summary_meta) {
        setSummaryMeta(header.summary_meta);
      }
      setViewSummaryTemplate(isSummary);

      const detectedLvl = header.detected_level || header.level;
      if (detectedLvl) {
        setSelectedLevel(normalizeLevel(detectedLvl));
      }

      let natExCounter = 0;
      let mappedSections = rawSections.map((sec, sIdx) => {
        const rawItemsList = Array.isArray(sec.items) ? sec.items : [];
        let content = typeof sec.content === 'string' ? sec.content : '';
        const normalizedSecTitle = (isOfficialNational && !isNationalExamMetaSection(sec))
          ? formatNationalExamExerciseTitle(sec, natExCounter++)
          : (sec.title || '');

        // Normalize and preserve table items
        const items = rawItemsList.map(it => {
          if (typeof it === 'string') {
            if (it.trim().startsWith('|') && it.trim().endsWith('|') && it.includes('\n')) {
              const parsedTbl = parseMarkdownTable(it);
              if (parsedTbl) {
                return {
                  type: 'table',
                  table_data: { headers: parsedTbl.headers, rows: parsedTbl.rows, alignment: parsedTbl.alignment },
                  headers: parsedTbl.headers,
                  rows: parsedTbl.rows,
                  isVariationTable: parsedTbl.isVariationTable
                };
              }
            }
            return { type: 'text', text: it };
          }
          if (it && typeof it === 'object') {
            if (it.type === 'table' || it.headers || it.table_data || (it.text && it.text.trim().startsWith('|') && it.text.trim().endsWith('|') && it.text.includes('\n'))) {
              const headers = it.table_data?.headers || it.headers || [];
              const rows = it.table_data?.rows || it.rows || [];
              if (headers.length > 0 && rows.length > 0) {
                return {
                  ...it,
                  type: 'table',
                  table_data: { headers, rows, alignment: it.alignment || it.table_data?.alignment || [] },
                  headers,
                  rows
                };
              }
              if (it.text && it.text.trim().startsWith('|')) {
                const parsedTbl = parseMarkdownTable(it.text);
                if (parsedTbl) {
                  return {
                    ...it,
                    type: 'table',
                    table_data: { headers: parsedTbl.headers, rows: parsedTbl.rows, alignment: parsedTbl.alignment },
                    headers: parsedTbl.headers,
                    rows: parsedTbl.rows,
                    isVariationTable: parsedTbl.isVariationTable
                  };
                }
              }
            }
          }
          return it;
        });

        // Unify content and non-media text items whenever items hold questions missing from content (e.g. preamble + items)
        content = buildUnifiedSectionText({ content, items });

        // If content exists and items has no text/bullet/highlight_box entries (e.g. only figures/tables or empty),
        // prepend the content lines so Phase 2 always shows the full extracted text alongside figures/tables
        let finalItems = items;
        const hasTextualItems = finalItems.some(it => it && ['text', 'bullet', 'highlight_box', 'notation_grid'].includes(it.type) && (it.text || '').trim().length > 0);
        if (!hasTextualItems && content.trim()) {
          const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
          const contentItems = lines.map(line => {
            const isBullet = /^(\d+|[a-zA-Z])[.)]|\*\*(\d+|[a-zA-Z])/.test(line);
            return { type: isBullet ? 'bullet' : 'text', text: line };
          });
          finalItems = [...contentItems, ...finalItems];
        }

        const allowAutoSolutions = isAutoSolveOnExtractionEnabled(provider);
        const cleanedSec = { ...sec };
        if (!allowAutoSolutions) {
          delete cleanedSec.corrigé;
          delete cleanedSec.corrige;
          delete cleanedSec.answer;
          cleanedSec.solution = '';
          cleanedSec.interactive_answers = [];
        }
        const hasAr = /[\u0600-\u06FF]/.test((sec.title || '') + ' ' + content + ' ' + (cleanedSec.solution || '') + ' ' + finalItems.map(it => it.text || '').join(' '));
        return {
          ...cleanedSec,
          title: normalizedSecTitle || cleanedSec.title,
          content,
          items: finalItems,
          solution: allowAutoSolutions ? (sec.solution || '') : '',
          points: sec.points !== undefined && sec.points !== null ? sec.points : '',
          language: sec.language || (hasAr ? 'ar' : 'fr')
        };
      }).filter(sec => {
        const hasTitle = Boolean((sec.title || '').trim());
        const hasContent = Boolean((sec.content || '').trim());
        const hasItems = Array.isArray(sec.items) && sec.items.length > 0;
        return hasTitle || hasContent || hasItems;
      });

      if (mappedSections.length === 0) {
        throw new Error("L'IA a renvoyé une structure vide (0 section exploitable). Veuillez vérifier la clé API ou essayer un autre modèle.");
      }

      // Build page snapshots for figure placeholders (lightweight — just for preview thumbnails)
      let activePdfProxy = pdfDocProxy;
      if (!activePdfProxy && uploadFile && (uploadFile.type === 'application/pdf' || uploadFile.name?.endsWith('.pdf'))) {
        try {
          activePdfProxy = await loadPdfDocument(uploadFile);
          setPdfDocProxy(activePdfProxy);
          setPdfTotalPages(activePdfProxy.numPages);
        } catch (pdfErr) {
          console.warn('[FigurePlaceholder] Failed to load PDF proxy:', pdfErr);
        }
      }

      // Count image items that need a placeholder
      const imageItemsCount = mappedSections.reduce((total, sec) =>
        total + (Array.isArray(sec.items) ? sec.items.filter(it => it.type === 'image' && !it.url).length : 0), 0
      );

      if (imageItemsCount > 0 && uploadFile && (uploadFile.type === 'application/pdf' || uploadFile.name?.endsWith('.pdf'))) {
        setProgress(`🖼️ Préparation des aperçus de ${imageItemsCount} figure(s)...`);
        try {
          const snaps = await buildPageSnapshotsMap(uploadFile, Math.min(activePdfProxy?.numPages || 20, 20), 1.2);
          setPageSnapshotsMap(snaps);

          // Auto-resolve figure_bbox → cropped image URLs
          setProgress(`🖼️ Extraction automatique de ${imageItemsCount} figure(s)...`);
          try {
            const resolvedSections = await attachImagesToSections(
              mappedSections,
              activePdfProxy,
              uploadFile,
              snaps,
              cropPdfRegion,
              (msg) => setProgress(msg)
            );
            mappedSections = resolvedSections;
          } catch (resolveErr) {
            console.warn('[AutoResolve] attachImagesToSections failed, images will need manual crop:', resolveErr);
          }
        } catch (snapErr) {
          console.warn('[FigurePlaceholder] Snapshot build failed:', snapErr);
        }
      } else if (imageItemsCount > 0 && uploadFile && uploadFile.type?.startsWith('image/')) {
        // For image files: use the full image as the figure source
        const reader = new FileReader();
        const imageDataUrl = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(uploadFile);
        });
        mappedSections = mappedSections.map(sec => {
          if (!Array.isArray(sec.items)) return sec;
          return {
            ...sec,
            items: sec.items.map(it => (it.type === 'image' && !it.url ? { ...it, url: imageDataUrl, _isSourceImage: true } : it))
          };
        });
      }

      setSections(mappedSections);

      // Extract and tabulate points table from header or exercises
      let extractedPtsTable = [];
      if (Array.isArray(header.points_table) && header.points_table.length > 0) {
        extractedPtsTable = header.points_table;
      } else if (Array.isArray(parsed?.points_table) && parsed.points_table.length > 0) {
        extractedPtsTable = parsed.points_table;
      } else {
        extractedPtsTable = extractPointsTableFromSections(mappedSections, header.total_points || 20);
      }
      setPointsTable(extractedPtsTable);
      if (extractedPtsTable.length > 0) {
        const calculatedTot = calculateTotalPointsFromTable(extractedPtsTable);
        if (calculatedTot > 0) setTotalPoints(calculatedTot);
      }

      const isAr = /[\u0600-\u06FF]/.test((header.fiche_title || '') + ' ' + (header.subject || ''));
      setDocLanguage(parsed?.metadata?.language || (isAr ? 'ar' : 'fr'));
      
      const numMatch = (header.fiche_title || '').match(/Fiche\s*(\d+)/i);
      if (numMatch) setChapterNumber(numMatch[1]);

      clearInterval(progressInterval);
      setProgressPercent(100);
      setProgress('Analyse terminée !');
      
      setTimeout(() => {
        setPhase(2);
        setLoading(false);
      }, 500);
    } catch (e) {
      clearInterval(progressInterval);
      setProgressPercent(0);
      setLoading(false);
      console.error(e);
      let diagMsg = `Erreur lors de l'extraction : ${e.message}`;
      setError(diagMsg);
    }
  };

  // Helper: Populate Phase 2 form with parsed extraction result
  const loadParsedLesson = (parsed, docName = '', allowSolutionsOverride = null) => {
    if (!parsed) return;
    const allowSolutions = typeof allowSolutionsOverride === 'boolean'
      ? allowSolutionsOverride
      : isAutoSolveOnExtractionEnabled(provider);
    const rootMeta = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    const nestedHeader = (parsed?.header && typeof parsed.header === 'object' && !Array.isArray(parsed.header)) ? parsed.header : {};
    const header = { ...rootMeta, ...nestedHeader };

    let rawSections = [];
    if (Array.isArray(parsed)) {
      rawSections = parsed;
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.sections)) rawSections = parsed.sections;
      else if (Array.isArray(parsed.items)) rawSections = parsed.items;
      else if (Array.isArray(parsed.exercises)) rawSections = parsed.exercises;
      else if (Array.isArray(parsed.exercices)) rawSections = parsed.exercices;
      else if (Array.isArray(parsed.series)) rawSections = parsed.series;
      else if (Array.isArray(parsed.serie)) rawSections = parsed.serie;
      else if (Array.isArray(parsed.questions)) rawSections = parsed.questions;
      else if (Array.isArray(parsed.parties)) rawSections = parsed.parties;
      else if (Array.isArray(parsed.content)) rawSections = parsed.content;
      else if (Array.isArray(parsed.data)) rawSections = parsed.data;
      else if (Array.isArray(parsed.cours)) rawSections = parsed.cours;
      else if (parsed.course && Array.isArray(parsed.course.sections)) rawSections = parsed.course.sections;
      else if (parsed.course && Array.isArray(parsed.course.items)) rawSections = parsed.course.items;
      else {
        const arrayProp = Object.values(parsed).find(val => Array.isArray(val) && val.length > 0 && typeof val[0] === 'object');
        if (arrayProp) rawSections = arrayProp;
      }
    }

    if (rawSections.length === 0) {
      if (parsed.content || parsed.questions || parsed.exercice || parsed.title || parsed.enonce) {
        rawSections = [parsed];
      }
    }

    if (!rawSections || rawSections.length === 0) {
      setError("Cette fiche ne contient aucune section exploitable ou est vide. Le document ne peut pas être chargé sans contenu.");
      return;
    }

    const defaultTitle = docName ? docName.replace(/\.[^/.]+$/, "") : '';
    setFicheTitle(header.fiche_title || header.title || defaultTitle || 'Fiche de cours');
    setSubject(header.subject || 'Mathématiques');
    setPrepTitle(header.prep_title || 'Préparation aux concours');
    setTeacher(header.teacher || '');
    setPhone(header.phone || '');
    setTopics(Array.isArray(header.topics) ? header.topics : []);
    if (header.total_points) setTotalPoints(header.total_points);

    const rawTitle = ((header.fiche_title || header.title || '') + ' ' + (header.prep_title || '')).trim();
    const isSeries = /سلسلة|s[ée]rie|travaux dirig[ée]s|fiche d['’]exercices|تمارين تطبيقية|أعمال موجهة/i.test(rawTitle);
    const isHomework = /فرض|devoir|contr[ôo]le continu|ds\s*n?°?|dm\s*n?°?/i.test(rawTitle);
    const isConcours = /مباراة|concours|fmp|ensam?|apesa/i.test(rawTitle);
    const isOfficialNational = !isSeries && !isHomework && !isConcours && Boolean(
      header.doc_type === 'national' ||
      (header.is_national_exam && /^(الامتحان الوطني الموحد|examen national)/i.test((header.fiche_title || '').trim())) ||
      /NS\s*\d+|NR\s*\d+/i.test(rawTitle)
    );
    const isSummary = !isSeries && !isHomework && !isConcours && !isOfficialNational && Boolean(
      header.doc_type === 'summary' ||
      header.is_summary ||
      header.summary_meta ||
      /ملخص|r[ée]sum[ée]|synth[èe]se|fiche m[ée]mo/i.test(rawTitle)
    );

    let finalDocType = header.doc_type || 'course';
    if (isSeries) finalDocType = 'exercises';
    else if (isHomework) finalDocType = 'homework';
    else if (isConcours) finalDocType = 'concours';
    else if (isOfficialNational) finalDocType = 'national';
    else if (isSummary) finalDocType = 'summary';

    const resolvedNatMeta = isOfficialNational
      ? resolveNationalExamMetadata({
          header,
          sections: rawSections,
          docName,
        })
      : null;

    if (resolvedNatMeta?.fiche_title) {
      setFicheTitle(resolvedNatMeta.fiche_title);
    }

    setDocType(finalDocType);
    setIsNationalExam(isOfficialNational);
    if (isOfficialNational) {
      setNationalExamMeta(resolvedNatMeta?.national_exam_meta || header.national_exam_meta || null);
    }
    setViewNationalTemplate(isOfficialNational);

    setIsSummarySheet(isSummary);
    if (header.summary_meta) setSummaryMeta(header.summary_meta);
    setViewSummaryTemplate(isSummary);

    const detectedLvl = header.detected_level || header.level;
    if (detectedLvl) setSelectedLevel(normalizeLevel(detectedLvl));

    let natExLoadCounter = 0;
    let mappedSections = rawSections.map((sec, idx) => {
      if (typeof sec === 'string') {
        sec = { title: '', content: sec, items: [] };
      } else if (!sec || typeof sec !== 'object') {
        sec = { title: '', content: '', items: [] };
      }

      const rawTitleCandidate = sec.title || sec.section_title || sec.titre || sec.name || '';
      const title = (isOfficialNational && !isNationalExamMetaSection({ ...sec, title: rawTitleCandidate }))
        ? formatNationalExamExerciseTitle({ ...sec, title: rawTitleCandidate }, natExLoadCounter++)
        : rawTitleCandidate;
      let content = typeof sec.content === 'string' ? sec.content : (
        typeof sec.enonce === 'string' ? sec.enonce : (
          typeof sec.body === 'string' ? sec.body : (
            typeof sec.text === 'string' ? sec.text : (
              typeof sec.description === 'string' ? sec.description : ''
            )
          )
        )
      );

      const rawItemsList = Array.isArray(sec.items)
        ? sec.items
        : (Array.isArray(sec.questions) ? sec.questions : (Array.isArray(sec.sub_questions) ? sec.sub_questions : []));

      const items = rawItemsList.map(it => {
        if (typeof it === 'string') {
          if (it.trim().startsWith('|') && it.trim().endsWith('|') && it.includes('\n')) {
            const parsedTbl = parseMarkdownTable(it);
            if (parsedTbl) {
              return {
                type: 'table',
                table_data: { headers: parsedTbl.headers, rows: parsedTbl.rows, alignment: parsedTbl.alignment },
                headers: parsedTbl.headers,
                rows: parsedTbl.rows,
                isVariationTable: parsedTbl.isVariationTable
              };
            }
          }
          return { type: 'text', text: it };
        }
        if (it && typeof it === 'object') {
          if (!it.text && it.enonce) it = { ...it, text: it.enonce };
          else if (!it.text && it.question) it = { ...it, text: it.question };

          if (it.type === 'table' || it.headers || it.table_data || (it.text && it.text.trim().startsWith('|') && it.text.trim().endsWith('|') && it.text.includes('\n'))) {
            const headers = it.table_data?.headers || it.headers || [];
            const rows = it.table_data?.rows || it.rows || [];
            if (headers.length > 0 && rows.length > 0) {
              return {
                ...it,
                type: 'table',
                table_data: { headers, rows, alignment: it.alignment || it.table_data?.alignment || [] },
                headers,
                rows
              };
            }
          }
        }
        return it;
      });

      content = buildUnifiedSectionText({ content, items });
      let finalItems = items;
      const hasTextualItems = finalItems.some(it => it && ['text', 'bullet', 'highlight_box', 'notation_grid'].includes(it.type) && (it.text || '').trim().length > 0);
      if (!hasTextualItems && content.trim()) {
        const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
        const contentItems = lines.map(line => {
          const isBullet = /^(\d+|[a-zA-Z])[.)]|\*\*(\d+|[a-zA-Z])/.test(line);
          return { type: isBullet ? 'bullet' : 'text', text: line };
        });
        finalItems = [...contentItems, ...finalItems];
      }

      const rawSolution = typeof sec.solution === 'string' ? sec.solution : (
        typeof sec.corrigé === 'string' ? sec.corrigé : (
          typeof sec.corrige === 'string' ? sec.corrige : (
            typeof sec.answer === 'string' ? sec.answer : ''
          )
        )
      );
      const solution = allowSolutions ? rawSolution : '';
      const cleanedSec = { ...sec };
      if (!allowSolutions) {
        delete cleanedSec.corrigé;
        delete cleanedSec.corrige;
        delete cleanedSec.answer;
        cleanedSec.interactive_answers = [];
      }

      const points = sec.points !== undefined && sec.points !== null ? sec.points : (sec.bareme || '');
      const hasAr = /[\u0600-\u06FF]/.test(title + ' ' + content + ' ' + solution + ' ' + finalItems.map(it => it.text || '').join(' '));

      return {
        ...cleanedSec,
        id: sec.id || `sec-${idx + 1}`,
        title,
        content,
        items: finalItems,
        solution,
        points,
        type: sec.type || (points ? 'exercise' : 'content'),
        language: sec.language || (hasAr ? 'ar' : 'fr')
      };
    });

    setSections(mappedSections);

    // Extract and tabulate points table from header or exercises
    let extractedPtsTable = [];
    if (Array.isArray(header.points_table) && header.points_table.length > 0) {
      extractedPtsTable = header.points_table;
    } else if (Array.isArray(parsed?.points_table) && parsed.points_table.length > 0) {
      extractedPtsTable = parsed.points_table;
    } else {
      extractedPtsTable = extractPointsTableFromSections(mappedSections, header.total_points || 20);
    }
    setPointsTable(extractedPtsTable);
    if (extractedPtsTable.length > 0) {
      const calculatedTot = calculateTotalPointsFromTable(extractedPtsTable);
      if (calculatedTot > 0) setTotalPoints(calculatedTot);
    }

    const isAr = /[\u0600-\u06FF]/.test((header.fiche_title || '') + ' ' + (header.subject || ''));
    setDocLanguage(parsed?.metadata?.language || (isAr ? 'ar' : 'fr'));
    const numMatch = (header.fiche_title || '').match(/Fiche\s*(\d+)/i);
    if (numMatch) setChapterNumber(numMatch[1]);
    setPhase(2);
  };


  // Asynchronous queue processor for Web mode (when local port 5002 companion is offline)
  const processWebQueueTask = async (task, file, base64Data, preExtractedPdfText, pageCount) => {
    try {
      await updateExtractionTask(task.id, {
        status: 'processing',
        progressPercent: 25,
        progressMessage: 'Envoi du document à l\'IA et extraction...'
      });
      fetchTasksList();

      let rawText = '';
      if (provider === 'claude') {
        rawText = await streamClaudeWithPdf(base64Data, file.type, pageCount);
      } else if (provider === 'deepseek') {
        rawText = await fetchDeepSeekWithText(preExtractedPdfText, pageCount);
      } else if (provider === 'openai') {
        rawText = await fetchOpenAIWithDocument(file, base64Data, file.type, pageCount);
      } else {
        rawText = await fetchGeminiWithPdf(base64Data, file.type, pageCount);
      }

      await updateExtractionTask(task.id, {
        status: 'processing',
        progressPercent: 80,
        progressMessage: 'Traitement et validation des sections LaTeX...'
      });
      fetchTasksList();

      let parsed = null;
      try {
        parsed = parseAiJsonResponse(rawText).parsed;
      } catch {
        let cleanText = rawText.trim();
        if (cleanText.includes('</think>')) {
          cleanText = cleanText.split('</think>').pop().trim();
        }
        cleanText = sanitizeLatexJson(cleanText);
        parsed = JSON.parse(repairTruncatedJson(escapeUnescapedQuotesInJson(escapeLiteralNewlinesInJson(cleanText))));
      }

      if (!parsed) {
        throw new Error("Impossible de lire la structure JSON retournée par l'IA.");
      }

      const header = parsed.header || {};
      const taskSolveSolutions = task?.solveSolutions === true;
      const stripSecSolutions = (arr) => Array.isArray(arr)
        ? arr.map(s => (s && typeof s === 'object' ? { ...s, solution: '', corrigé: undefined, corrige: undefined, answer: undefined, interactive_answers: [] } : s))
        : arr;
      if (!taskSolveSolutions && parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.sections)) parsed.sections = stripSecSolutions(parsed.sections);
        if (Array.isArray(parsed.items)) parsed.items = stripSecSolutions(parsed.items);
        if (Array.isArray(parsed.exercises)) parsed.exercises = stripSecSolutions(parsed.exercises);
      }
      const sections = parsed.sections || parsed.items || parsed.exercises || [];
      const looksNationalTask =
        header.doc_type === 'national' ||
        header.is_national_exam === true ||
        /^(الامتحان الوطني الموحد|examen national)/i.test((header.fiche_title || '').trim()) ||
        /\bN[SR]\s*\d+/i.test(`${header.fiche_title || ''} ${file.name || ''}`);
      if (looksNationalTask) {
        const resolvedTaskMeta = resolveNationalExamMetadata({
          header,
          sections,
          docName: file.name || task?.fileName || '',
          rawText: preExtractedPdfText || '',
        });
        header.national_exam_meta = resolvedTaskMeta.national_exam_meta;
        if (resolvedTaskMeta.fiche_title) header.fiche_title = resolvedTaskMeta.fiche_title;
        parsed.header = header;
      }
      const headerSummary = {
        ficheTitle: header.fiche_title || header.title || file.name,
        subject: header.subject || 'Mathématiques',
        detectedLevel: header.detected_level || '2bac_pc_svt',
        docType: header.doc_type || 'course',
        sectionsCount: sections.length,
        extractedWithModel: provider === 'openai' ? openaiModel : (provider === 'gemini' ? geminiModel : (provider === 'claude' ? claudeModel : deepseekModel))
      };

      await updateExtractionTask(task.id, {
        status: 'completed',
        progressPercent: 100,
        progressMessage: `Fiche extraite avec succès ! (${sections.length} sections détectées)`,
        result: parsed,
        headerSummary
      });
      fetchTasksList();
    } catch (err) {
      console.error(`[WebQueueTask] Error on task ${task.id}:`, err);
      await updateExtractionTask(task.id, {
        status: 'failed',
        progressPercent: 0,
        error: err.message,
        progressMessage: `Échec : ${err.message}`
      });
      fetchTasksList();
    }
  };

  const handleLaunchBackgroundTasks = async () => {
    const filesToQueue = selectedFiles.length > 0 ? selectedFiles : (uploadFile ? [uploadFile] : []);
    if (filesToQueue.length === 0) {
      setError('Veuillez sélectionner au moins un fichier PDF ou Image.');
      return;
    }

    if (provider === 'openai' && !openaiKey && !serverAiReady.openai) {
      setError('Clé API OpenAI requise. Veuillez la renseigner.');
      return;
    }
    if (provider === 'gemini' && !geminiKey && !serverAiReady.gemini) {
      setError('Clé API Gemini requise. Veuillez la renseigner.');
      return;
    }
    if (provider === 'claude' && !claudeKey && !serverAiReady.claude) {
      setError('Clé API Claude requise. Veuillez la renseigner.');
      return;
    }
    if (provider === 'deepseek' && !deepseekKey && !serverAiReady.deepseek) {
      setError('Clé API DeepSeek requise. Veuillez la renseigner.');
      return;
    }

    setSubmittingTasks(true);
    setError('');

    try {
      for (const file of filesToQueue) {
        let pageCount = 1;
        let preExtractedPdfText = '';
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

        if (isPdf) {
          try {
            const buf = await file.arrayBuffer();
            const d = await pdfjsLib.getDocument({ data: buf }).promise;
            pageCount = d.numPages;
            preExtractedPdfText = await extractTextFromPdf(file);
          } catch (e) {
            console.warn('[Background Queue] PDF pre-read note:', e);
          }
        }

        const base64Data = await fileToBase64(file);

        const createdTask = await createExtractionTask({
          fileName: file.name,
          fileType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
          pageCount,
          base64Data,
          preExtractedPdfText,
          provider,
          apiKey: provider === 'openai' ? (openaiKey || localStorage.getItem('openaiApiKey') || '') : (provider === 'gemini' ? (geminiKey || localStorage.getItem('geminiApiKey') || '') : (provider === 'claude' ? (claudeKey || localStorage.getItem('claudeApiKey') || '') : (deepseekKey || localStorage.getItem('deepseekApiKey') || ''))),
          model: provider === 'openai' ? (openaiModel || 'gpt-4o') : (provider === 'gemini' ? (geminiModel || 'gemini-2.5-flash') : (provider === 'claude' ? claudeModel : deepseekModel)),
          proxyUrl,
          deepseekUrl,
          customPrompt: typeof getEffectiveLessonPrompt === 'function' ? getEffectiveLessonPrompt() : (localStorage.getItem('lesson_extraction_prompt') || ''),
          customDirectives: localStorage.getItem('extractor_custom_directives') || '',
          solveSolutions: isAutoSolveOnExtractionEnabled(provider)
        });

        // If local companion port 5002 is offline, process via the in-page asynchronous queue runner
        if (!isCompanionOnline && createdTask && createdTask.id) {
          processWebQueueTask(createdTask, file, base64Data, preExtractedPdfText, pageCount);
        }
      }

      setSelectedFiles([]);
      setUploadFile(null);
      setFileName('');
      setActiveTab('queue');
      setToastMessage(`${filesToQueue.length} tâche(s) d'extraction lancée(s) en arrière-plan avec succès !`);
      setTimeout(() => setToastMessage(''), 6000);
      fetchTasksList();
    } catch (err) {
      setError(`Erreur lors de la mise en file : ${err.message}`);
    } finally {
      setSubmittingTasks(false);
    }
  };

  // Review a completed task in Phase 2
  const handleReviewTask = async (taskSummary) => {
    setLoadingTaskDetails(taskSummary.id);
    setError('');
    try {
      const fullTask = await getExtractionTaskById(taskSummary.id);
      if (!fullTask || !fullTask.result) {
        throw new Error("Données extraites introuvables pour cette tâche. Veuillez patienter ou relancer.");
      }
      const res = fullTask.result;
      const secs = res.sections || res.items || res.exercises || res.exercices || [];
      if (Array.isArray(secs) && secs.length === 0 && !res.content && !res.questions) {
        throw new Error("Le résultat extrait est vide (0 section). Aucune donnée exploitable à afficher.");
      }
      const combinedResult = {
        ...res,
        header: {
          fiche_title: fullTask.headerSummary?.ficheTitle,
          subject: fullTask.headerSummary?.subject,
          detected_level: fullTask.headerSummary?.detectedLevel,
          doc_type: fullTask.headerSummary?.docType,
          ...(res?.header || {})
        }
      };
      setTaskUnderReview(fullTask);
      loadParsedLesson(combinedResult, fullTask.fileName, fullTask.solveSolutions === true);
    } catch (err) {
      setError(`Erreur lors du chargement de la fiche : ${err.message}`);
    } finally {
      setLoadingTaskDetails(null);
    }
  };

  // Retry a failed task
  const handleRetryTask = async (taskId) => {
    try {
      const activeKey = provider === 'gemini' 
        ? (geminiKey || localStorage.getItem('geminiApiKey') || '').trim()
        : (provider === 'claude' ? (claudeKey || localStorage.getItem('claudeApiKey') || '').trim() : (deepseekKey || localStorage.getItem('deepseekApiKey') || '').trim());
      await retryExtractionTask(taskId, activeKey);
      fetchTasksList();
    } catch (err) {
      setError(`Impossible de relancer la tâche : ${err.message}`);
    }
  };

  // Delete a task from queue
  const handleDeleteTask = async (taskId) => {
    try {
      await deleteExtractionTask(taskId);
      fetchTasksList();
    } catch (err) {
      setError(`Erreur lors de la suppression : ${err.message}`);
    }
  };

  // State modifiers
  const handleAddSection = (type) => {
    const newId = `sec-${Date.now()}`;
    const newSec = type === 'content' 
      ? { id: newId, title: 'Nouvelle Section', type: 'content', section_number: '', section_header: '', accent_text: '', items: [{ type: 'text', text: '' }], language: docLanguage }
      : { id: newId, title: 'Nouvel Exercice', type: 'exercise', section_number: '', section_header: '', content: '', solution: '', interactive_answers: [], language: docLanguage };
    setSections([...sections, newSec]);
  };

  const handleRemoveSection = (index) => {
    setSections(sections.filter((_, i) => i !== index));
  };

  const handleUpdateSection = (index, field, value) => {
    setSections(sections.map((sec, i) => i === index ? { ...sec, [field]: value } : sec));
  };

  const handleAddItemToContentSection = (secIndex) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        return {
          ...sec,
          items: [...(sec.items || []), { type: 'text', text: '' }]
        };
      }
      return sec;
    }));
  };

  const handleRemoveItemFromContentSection = (secIndex, itemIndex) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        return {
          ...sec,
          items: sec.items.filter((_, idx) => idx !== itemIndex)
        };
      }
      return sec;
    }));
  };

  const handleUpdateContentItem = (secIndex, itemIndex, field, value) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        const newItems = sec.items.map((item, idx) => {
          if (idx === itemIndex) {
            return { ...item, [field]: value };
          }
          return item;
        });
        return { ...sec, items: newItems };
      }
      return sec;
    }));
  };

  const handleAddInteractiveAnswer = (secIndex) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        const nextIdx = (sec.interactive_answers?.length || 0) + 1;
        return {
          ...sec,
          interactive_answers: [...(sec.interactive_answers || []), { question_idx: nextIdx, label: '', expected_answer: '' }]
        };
      }
      return sec;
    }));
  };

  const handleRemoveInteractiveAnswer = (secIndex, ansIndex) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        return {
          ...sec,
          interactive_answers: sec.interactive_answers.filter((_, idx) => idx !== ansIndex)
        };
      }
      return sec;
    }));
  };

  const handleUpdateInteractiveAnswer = (secIndex, ansIndex, field, value) => {
    setSections(sections.map((sec, i) => {
      if (i === secIndex) {
        const newAns = sec.interactive_answers.map((ans, idx) => {
          if (idx === ansIndex) {
            return { ...ans, [field]: value };
          }
          return ans;
        });
        return { ...sec, interactive_answers: newAns };
      }
      return sec;
    }));
  };

  const handleSaveLesson = async () => {
    if (!ficheTitle.trim() || !subject.trim()) {
      setError('Le titre et la matière sont obligatoires.');
      return;
    }
    if (!sections || sections.length === 0) {
      setError("Impossible d'enregistrer une fiche sans section ou sans contenu. Veuillez d'abord ajouter du contenu ou relancer l'extraction.");
      return;
    }

    setLoading(true);
    setError('');

    try {
      const effectiveDocType = isNationalExam ? 'national' : (docType === 'devoir_prime' ? 'devoir_prime' : (docType === 'ebook' ? 'ebook' : (isSummarySheet ? 'summary' : docType)));
      const effectiveIsSummary = isSummarySheet && effectiveDocType !== 'ebook' && effectiveDocType !== 'devoir_prime';
      const effectiveSummaryMeta = effectiveIsSummary ? (summaryMeta || {
        prof: teacher,
        website: phone,
        title: ficheTitle,
        level_name: selectedLevel,
        school: schools?.[0] || 'Lycée ABDE EL MOUMENE'
      }) : null;

      const effectivePointsTable = (effectiveDocType === 'devoir_prime' && Array.isArray(devoirPrimeExercises) && devoirPrimeExercises.length > 0)
        ? buildPointsTableFromPrimeExercises(devoirPrimeExercises)
        : pointsTable;
      const effectiveTotalPoints = effectivePointsTable.length > 0
        ? (calculateTotalPointsFromTable(effectivePointsTable) || totalPoints)
        : totalPoints;

      const lessonData = {
        title: (effectiveDocType === 'devoir_prime' && devoirPrimeMeta?.title) ? devoirPrimeMeta.title : ficheTitle,
        subject,
        chapterNumber,
        teacher,
        phone,
        level: selectedLevel,
        docType: effectiveDocType,
        is_national_exam: isNationalExam,
        national_exam_meta: isNationalExam ? nationalExamMeta : null,
        is_summary: effectiveIsSummary,
        summary_meta: effectiveSummaryMeta,
        content: {
          level: selectedLevel,
          doc_type: effectiveDocType,
          is_national_exam: isNationalExam,
          national_exam_meta: isNationalExam ? nationalExamMeta : null,
          is_summary: effectiveIsSummary,
          summary_meta: effectiveSummaryMeta,
          devoir_prime_meta: effectiveDocType === 'devoir_prime' ? devoirPrimeMeta : null,
          devoir_prime_exercises: effectiveDocType === 'devoir_prime' ? devoirPrimeExercises : null,
          points_table: effectivePointsTable,
          total_points: effectiveTotalPoints,
          metadata: {
            language: docLanguage
          },
          header: {
            prep_title: prepTitle,
            schools: [],
            subject,
            fiche_title: (effectiveDocType === 'devoir_prime' && devoirPrimeMeta?.title) ? devoirPrimeMeta.title : ficheTitle,
            teacher,
            phone,
            doc_type: effectiveDocType,
            is_national_exam: isNationalExam,
            national_exam_meta: isNationalExam ? nationalExamMeta : null,
            is_summary: effectiveIsSummary,
            summary_meta: effectiveSummaryMeta,
            points_table: effectivePointsTable,
            total_points: effectiveTotalPoints
          },
          sections
        },
        isActive: true
      };

      const savedLessonId = await addLesson(lessonData);

      // Save structured points table in tbl_grades
      if (effectivePointsTable && effectivePointsTable.length > 0) {
        try {
          await saveGrade({
            id: `grade-${savedLessonId || ('l_' + Date.now())}`,
            lesson_id: savedLessonId,
            title: lessonData.title,
            doc_type: effectiveDocType,
            total_points: effectiveTotalPoints,
            data: {
              points_table: effectivePointsTable,
              total_points: effectiveTotalPoints,
              title: lessonData.title,
              level: selectedLevel
            }
          });
        } catch (gradeErr) {
          console.warn('[handleSaveLesson] Grade save to tbl_grades warning:', gradeErr);
        }
      }
      if (taskUnderReview?.id) {
        try {
          await deleteExtractionTask(taskUnderReview.id);
        } catch (delErr) {
          console.warn('[handleSaveLesson] Note deleting reviewed task:', delErr);
        }
      }
      navigate('/admin/lessons');
    } catch (e) {
      console.error(e);
      setError(`Erreur d'enregistrement : ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const toggleSchool = (sch) => {
    if (selectedSchools.includes(sch)) {
      setSelectedSchools(selectedSchools.filter(s => s !== sch));
    } else {
      setSelectedSchools([...selectedSchools, sch]);
    }
  };

  // Points table handlers for homework / exams
  const handleRecalculatePointsFromSections = () => {
    const extracted = extractPointsTableFromSections(sections, totalPoints);
    setPointsTable(extracted);
    if (extracted.length > 0) {
      const tot = calculateTotalPointsFromTable(extracted);
      if (tot > 0) setTotalPoints(tot);
    }
  };

  const handleUpdateExercisePoints = (index, newPts) => {
    const updated = [...pointsTable];
    const val = parseFloat(newPts);
    updated[index] = { ...updated[index], points: isNaN(val) ? 0 : val };
    setPointsTable(updated);
  };

  const handleUpdateExerciseTitle = (index, newTitle) => {
    const updated = [...pointsTable];
    updated[index] = { ...updated[index], title: newTitle };
    setPointsTable(updated);
  };

  const handleUpdateExerciseNumber = (index, newEx) => {
    const updated = [...pointsTable];
    updated[index] = { ...updated[index], exercise: newEx };
    setPointsTable(updated);
  };

  const handleAddPointsTableRow = () => {
    const nextIdx = pointsTable.length + 1;
    const newRow = {
      exercise: `Exercice ${nextIdx}`,
      title: '',
      points: 4,
      subpoints: []
    };
    const updated = [...pointsTable, newRow];
    setPointsTable(updated);
    const tot = calculateTotalPointsFromTable(updated);
    if (tot > 0) setTotalPoints(tot);
  };

  const handleDeletePointsTableRow = (index) => {
    const updated = pointsTable.filter((_, i) => i !== index);
    setPointsTable(updated);
    const tot = calculateTotalPointsFromTable(updated);
    if (tot > 0) setTotalPoints(tot);
  };

  const handleAddSubpoint = (exIdx) => {
    const updated = [...pointsTable];
    const sub = updated[exIdx].subpoints || [];
    const nextQ = `${sub.length + 1}.`;
    updated[exIdx] = {
      ...updated[exIdx],
      subpoints: [...sub, { question: nextQ, points: 1 }]
    };
    const subSum = updated[exIdx].subpoints.reduce((s, p) => s + (parseFloat(p.points) || 0), 0);
    if (subSum > 0) updated[exIdx].points = subSum;
    setPointsTable(updated);
    const tot = calculateTotalPointsFromTable(updated);
    if (tot > 0) setTotalPoints(tot);
  };

  const handleUpdateSubpoint = (exIdx, subIdx, field, val) => {
    const updated = [...pointsTable];
    const sub = [...(updated[exIdx].subpoints || [])];
    sub[subIdx] = {
      ...sub[subIdx],
      [field]: field === 'points' ? (parseFloat(val) || 0) : val
    };
    updated[exIdx] = { ...updated[exIdx], subpoints: sub };
    const subSum = sub.reduce((s, p) => s + (parseFloat(p.points) || 0), 0);
    if (subSum > 0) updated[exIdx].points = subSum;
    setPointsTable(updated);
    const tot = calculateTotalPointsFromTable(updated);
    if (tot > 0) setTotalPoints(tot);
  };

  const handleDeleteSubpoint = (exIdx, subIdx) => {
    const updated = [...pointsTable];
    const sub = (updated[exIdx].subpoints || []).filter((_, i) => i !== subIdx);
    updated[exIdx] = { ...updated[exIdx], subpoints: sub };
    const subSum = sub.reduce((s, p) => s + (parseFloat(p.points) || 0), 0);
    if (subSum > 0) updated[exIdx].points = subSum;
    setPointsTable(updated);
    const tot = calculateTotalPointsFromTable(updated);
    if (tot > 0) setTotalPoints(tot);
  };

  // Renders the smart image item editor with thumbnail preview and Jump & Crop button
  const renderImageItemEditor = (item, secIdx, itemIdx) => {
    const bbox = item.figure_bbox;
    const figPage = bbox?.page || 1;
    const snapUrl = pageSnapshotsMap[figPage];
    const hasUrl = Boolean(item.url);

    // Compute CSS background-* to zoom into the bbox region as a thumbnail
    const thumbStyle = (snapUrl && bbox) ? (() => {
      const x1 = (bbox.xmin || 0) / 10;       // convert 0-1000 → 0-100%
      const y1 = (bbox.ymin || 0) / 10;
      const x2 = (bbox.xmax || 1000) / 10;
      const y2 = (bbox.ymax || 1000) / 10;
      const w = Math.max(1, x2 - x1);
      const h = Math.max(1, y2 - y1);
      const scaleX = 100 / w;
      const scaleY = 100 / h;
      return {
        backgroundImage: `url(${snapUrl})`,
        backgroundSize: `${scaleX}% ${scaleY}%`,
        backgroundPosition: `${-(x1 / w) * 100}% ${-(y1 / h) * 100}%`,
        backgroundRepeat: 'no-repeat'
      };
    })() : null;

    return (
      <div style={{
        flex: 1, display: 'flex', flexDirection: 'column', gap: '0.75rem',
        background: hasUrl ? 'rgba(16,185,129,0.04)' : 'rgba(99,102,241,0.04)',
        padding: '0.85rem', borderRadius: '10px',
        border: `1.5px dashed ${hasUrl ? 'rgba(16,185,129,0.4)' : 'rgba(99,102,241,0.35)'}`
      }}>

        {/* Header badge */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
            fontSize: '0.72rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '99px',
            background: hasUrl ? 'rgba(16,185,129,0.15)' : 'rgba(99,102,241,0.15)',
            color: hasUrl ? '#10b981' : 'var(--violet)',
            border: `1px solid ${hasUrl ? 'rgba(16,185,129,0.3)' : 'rgba(99,102,241,0.25)'}`
          }}>
            {hasUrl
              ? (item._isSourceImage ? '📸 Image source' : '✅ Figure renseignée')
              : `🖼️ Figure détectée — Page ${figPage}${bbox ? ` (${bbox.xmin},${bbox.ymin}→${bbox.xmax},${bbox.ymax})` : ''}`}
          </span>
          {!hasUrl && (
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              Recadrez ou uploadez l'image ci-dessous
            </span>
          )}
        </div>

        {/* Thumbnail + actions OR preview */}
        {!hasUrl ? (
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'stretch' }}>

            {/* Thumbnail: shows zoomed-in bbox region from page snapshot */}
            <div
              onClick={() => handleJumpAndCrop(secIdx, itemIdx, figPage)}
              title={`Cliquez pour ouvrir le recadreur sur la page ${figPage}`}
              style={{
                width: '100px', minWidth: '100px', height: '90px',
                borderRadius: '8px', overflow: 'hidden',
                border: '1px solid rgba(99,102,241,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, cursor: 'pointer', position: 'relative',
                background: (snapUrl && thumbStyle) ? undefined : 'rgba(99,102,241,0.08)',
                ...(snapUrl && thumbStyle ? thumbStyle : {})
              }}
            >
              {(!snapUrl || !thumbStyle) && (
                <div style={{ textAlign: 'center', padding: '0.5rem' }}>
                  <ImageIcon size={22} style={{ color: 'var(--violet)', opacity: 0.6 }} />
                  <div style={{ fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>Page {figPage}</div>
                </div>
              )}
              <div style={{
                position: 'absolute', inset: 0, borderRadius: '8px',
                background: 'rgba(99,102,241,0.28)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: 0, transition: 'opacity 0.18s'
              }}
                onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                onMouseLeave={e => e.currentTarget.style.opacity = '0'}
              >
                <Crop size={20} color="#fff" />
              </div>
            </div>

            {/* Action buttons */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => handleJumpAndCrop(secIdx, itemIdx, figPage)}
                className="btn"
                style={{
                  width: '100%', padding: '0.55rem 0.75rem', fontSize: '0.8rem', fontWeight: 800,
                  background: 'linear-gradient(135deg, var(--violet), #8b5cf6)',
                  justifyContent: 'center', gap: '0.4rem'
                }}
              >
                <Crop size={14} />
                ✂️ Recadrer depuis PDF (Page {figPage})
              </button>

              <label style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem',
                width: '100%', padding: '0.45rem 0.75rem', fontSize: '0.78rem', fontWeight: 700,
                cursor: 'pointer', borderRadius: '8px', border: '1px solid var(--border)',
                background: 'rgba(255,255,255,0.04)', color: 'var(--text-main)', transition: 'background 0.15s'
              }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
              >
                <ImageIcon size={14} />
                📁 Uploader une image
                <input type="file" accept="image/*" style={{ display: 'none' }}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = ev => handleUpdateContentItem(secIdx, itemIdx, 'url', ev.target.result);
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </label>
            </div>
          </div>
        ) : (
          /* Image already set: preview + re-crop button */
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
            <div style={{ borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border)', background: '#fff', flexShrink: 0 }}>
              <img src={item.url} alt={item.alt || 'Figure'}
                style={{ display: 'block', maxWidth: '120px', maxHeight: '100px', objectFit: 'contain' }} />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <button type="button" onClick={() => handleJumpAndCrop(secIdx, itemIdx, figPage)}
                className="btn-outline"
                style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: 'var(--violet)' }}>
                <Crop size={12} /> Rogner depuis le PDF
              </button>
              <label style={{
                display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                fontSize: '0.75rem', padding: '0.3rem 0.6rem', cursor: 'pointer',
                borderRadius: '8px', border: '1px solid var(--border)',
                background: 'transparent', color: 'var(--text-muted)'
              }}>
                <ImageIcon size={12} /> Remplacer par une image
                <input type="file" accept="image/*" style={{ display: 'none' }}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = ev => handleUpdateContentItem(secIdx, itemIdx, 'url', ev.target.result);
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {/* Legend + size/align controls */}
        <input type="text" className="input-control"
          placeholder="Légende de la figure (ex: Figure 1 — Courbes de f et g)"
          value={item.alt || ''}
          onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'alt', e.target.value)}
          style={{ padding: '0.35rem', fontSize: '0.8rem' }}
        />
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>📐 Taille :</label>
            <select className="input-control" value={item.width_pct || 80}
              onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'width_pct', parseInt(e.target.value))}
              style={{ padding: '0.2rem 0.4rem', fontSize: '0.78rem' }}>
              <option value={100}>100%</option>
              <option value={80}>80%</option>
              <option value={60}>60%</option>
              <option value={50}>50%</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>📍 Alignement :</label>
            <select className="input-control" value={item.align || 'center'}
              onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'align', e.target.value)}
              style={{ padding: '0.2rem 0.4rem', fontSize: '0.78rem' }}>
              <option value="center">Centré</option>
              <option value="right">À droite</option>
              <option value="left">À gauche</option>
            </select>
          </div>
        </div>
      </div>
    );
  };

  const isArMode = /[\u0600-\u06FF]/.test(ficheTitle + ' ' + subject + ' ' + (sections || []).map(s => s.title + ' ' + (s.content || '')).join(' '));

  // Role Guard (Must run after all hooks)
  if (!authLoading && user?.role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="animate-fade-in" style={{ maxWidth: '1000px', margin: '0 auto', paddingBottom: '3rem' }}>
      {isArMode && (
        <style>{`
          @font-face {
            font-family: 'UKIJ Merdane';
            src: local('UKIJ Merdane'), local('UKIJMerdane'), url('/fonts/UKIJMerdaneRegular.ttf') format('truetype');
            font-weight: 100 900;
            font-style: normal;
            font-display: swap;
          }
          @font-face {
            font-family: 'UKIJMerdaneRegular';
            src: local('UKIJ Merdane'), local('UKIJMerdane'), url('/fonts/UKIJMerdaneRegular.ttf') format('truetype');
            font-weight: 100 900;
            font-style: normal;
            font-display: swap;
          }
          .input-control, textarea, select {
            font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', Arial, sans-serif !important;
            direction: rtl !important;
            text-align: right !important;
          }
          select.input-control {
            background-position: left 0.75rem center !important;
            padding-left: 2.25rem !important;
            padding-right: 1rem !important;
          }
          label, h2, h3, h4 {
            font-family: 'UKIJ Merdane', 'UKIJMerdane', 'UKIJMerdaneRegular', 'Cairo', 'Amiri', Arial, sans-serif !important;
            direction: rtl !important;
            text-align: right !important;
          }
        `}</style>
      )}
      
      {/* ── Header ── */}
      <header style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '2rem' }}>
        <button onClick={onBack || (() => navigate('/admin/lessons'))} className="btn-outline" style={{ padding: '0.5rem 0.75rem' }}>
          <ArrowLeft size={16} />
        </button>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={24} className="text-violet" />
            Générateur de Fiches de Cours IA
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>
            Importez des résumés de cours au format PDF ou Image et laissez l'IA créer des fiches interactives LaTeX.
          </p>
        </div>
      </header>

      {error && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: '1.25rem', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', marginBottom: '1.5rem', color: 'var(--danger)', fontSize: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span style={{ fontWeight: 600 }}>{error}</span>
          </div>

          {/* Quick API Key recovery box when key fails or is leaked */}
          {/leaked|403|api[ _]key|permission_denied|secours ont échoué|manquante|révoquée ou invalide|ملغى أو غير صالح/i.test(error) && (
            <div style={{
              marginTop: '0.5rem',
              padding: '1rem',
              borderRadius: 10,
              background: 'rgba(239,68,68,0.06)',
              border: '1px dashed rgba(239,68,68,0.3)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem'
            }}>
              <div style={{ fontWeight: 800, color: 'var(--danger)', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>🔑</span>
                <span>Actualiser la clé API Google Gemini</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-main)', lineHeight: 1.5 }}>
                La clé actuelle a expiré ou été révoquée par Google (Leaked key ou erreur 403). Collez une nouvelle clé et cliquez sur « Enregistrer &amp; Réessayer » :
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="Collez votre nouvelle clé Gemini (AIzaSy...)"
                  className="input-control"
                  defaultValue={geminiKey}
                  id="inlineGeminiKeyInput"
                  style={{ flex: 1, minWidth: '240px', padding: '0.45rem 0.65rem', fontSize: '0.82rem' }}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const el = document.getElementById('inlineGeminiKeyInput');
                    const val = (el?.value || '').trim();
                    if (!val) return;
                    setGeminiKey(val);
                    localStorage.setItem('geminiApiKey', val);
                    try {
                      await fetch('/api/config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ai_settings: { geminiApiKey: val } })
                      });
                    } catch (_) {}
                    setError('');
                    setToastMessage('✅ Clé Gemini mise à jour avec succès !');
                    setTimeout(() => setToastMessage(''), 3000);
                    setTimeout(() => {
                      handleAnalyze();
                    }, 300);
                  }}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: 700 }}
                >
                  ⚡ Enregistrer &amp; Réessayer
                </button>
              </div>
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: '#4285F4', textDecoration: 'underline', fontSize: '0.78rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', width: 'fit-content' }}
              >
                🔗 Cliquez ici pour créer une nouvelle clé Google AI Studio gratuite en 10 s ↗
              </a>
            </div>
          )}
          
          {detectedModels.length > 0 && (
            <div style={{ marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(239,68,68,0.15)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontWeight: 800, color: 'var(--text-main)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>💡</span> Modèles disponibles (Cliquez pour sélectionner) :
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                {detectedModels.map(m => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setGeminiModel(m);
                      localStorage.setItem('geminiModel', m);
                    }}
                    style={{
                      padding: '0.25rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: geminiModel === m ? '1px solid var(--violet)' : '1px solid rgba(255,255,255,0.1)',
                      background: geminiModel === m ? 'var(--violet-soft)' : 'rgba(255,255,255,0.03)',
                      color: geminiModel === m ? 'var(--violet)' : 'var(--text-muted)',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={e => {
                      if (geminiModel !== m) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                        e.currentTarget.style.color = 'var(--text-main)';
                      }
                    }}
                    onMouseLeave={e => {
                      if (geminiModel !== m) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                        e.currentTarget.style.color = 'var(--text-muted)';
                      }
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {toastMessage && (
        <div className="animate-fade-in" style={{
          padding: '1rem 1.5rem',
          borderRadius: 14,
          background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.15) 0%, rgba(5, 150, 105, 0.08) 100%)',
          border: '1px solid rgba(16, 185, 129, 0.35)',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          color: 'var(--emerald)'
        }}>
          <CheckCircle2 size={20} />
          <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>{toastMessage}</span>
        </div>
      )}

      {/* ── PHASE 1: Upload and Parse OR Background Task Queue ── */}
      {phase === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

          {/* Tab Navigation Switcher */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            padding: '0.5rem',
            borderRadius: '16px',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid var(--border)'
          }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={activeTab === 'upload' ? 'btn' : 'btn-outline'}
                style={{
                  padding: '0.6rem 1.25rem',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: activeTab === 'upload' ? 'var(--violet)' : 'transparent',
                  color: activeTab === 'upload' ? '#fff' : 'var(--text-muted)'
                }}
              >
                <UploadCloud size={17} />
                Nouvelle Extraction (Fichiers)
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('queue')}
                className={activeTab === 'queue' ? 'btn' : 'btn-outline'}
                style={{
                  padding: '0.6rem 1.25rem',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: activeTab === 'queue' ? 'linear-gradient(135deg, #10b981, #059669)' : 'transparent',
                  color: activeTab === 'queue' ? '#fff' : 'var(--text-muted)'
                }}
              >
                <Clock size={17} />
                File des Tâches en Arrière-Plan
                {tasks.length > 0 && (
                  <span style={{
                    padding: '0.15rem 0.5rem',
                    borderRadius: '20px',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    background: activeTab === 'queue' ? 'rgba(0,0,0,0.25)' : 'var(--violet)',
                    color: '#fff'
                  }}>
                    {tasks.length}
                  </span>
                )}
                {tasks.some(t => t.status === 'processing') && (
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#38bdf8', boxShadow: '0 0 8px #38bdf8' }} />
                )}
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', paddingRight: '0.5rem' }}>
              <span style={{
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: isCompanionOnline ? 'var(--emerald)' : '#38bdf8',
                fontWeight: 600
              }}>
                <span style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: isCompanionOnline ? '#10b981' : '#0284c7',
                  boxShadow: isCompanionOnline ? '0 0 8px rgba(16, 185, 129, 0.6)' : '0 0 8px rgba(2, 132, 199, 0.6)',
                  display: 'inline-block'
                }} />
                {isCompanionOnline ? 'Serveur API actif' : 'File d\'attente Cloud active'}
              </span>
            </div>
          </div>

          {/* ── SUB-TAB 1: Upload Form ── */}
          {activeTab === 'upload' && (
            <div className="glass-panel" style={{ padding: '2.5rem', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '1.5rem' }}>
                <div className="input-group" style={{ flex: 1 }}>
                  <label>Moteur d'intelligence artificielle</label>
                  <select
                    className="input-control"
                    value={provider}
                    onChange={e => {
                      const val = e.target.value;
                      setProvider(val);
                      localStorage.setItem('aiImportProvider', val);
                    }}
                  >
                    <option value="gemini">Google Gemini (Recommandé - Sécurisé & Rapide)</option>
                    <option value="openai">OpenAI Platform (GPT-4o / GPT-4o-mini / o3-mini - دقة فائقة)</option>
                    <option value="claude">Anthropic Claude (Modèle d'Examen)</option>
                    <option value="deepseek">DeepSeek AI (Super Économique)</option>
                  </select>
                </div>

                <div className="input-group" style={{ flex: 1 }}>
                  <label>Modèle de traitement IA</label>
                  {provider === 'openai' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      <select
                        className="input-control"
                        value={openaiModel}
                        onChange={e => { setOpenaiModel(e.target.value); localStorage.setItem('openaiModel', e.target.value); }}
                      >
                        <option value="gpt-4o">🌟 GPT-4o (Vision Multimodale &amp; Haute Précision - Recommandé)</option>
                        <option value="gpt-4o-mini">⚡ GPT-4o-mini (Rapide, efficace et économique)</option>
                        <option value="o3-mini">🧠 o3-mini (Raisonnement mathématique avancé)</option>
                        <option value="o1">🚀 o1 (Raisonnement approfondi &amp; Olympiades)</option>
                        <option value="chatgpt-4o-latest">✨ ChatGPT-4o Latest (Dernière version auto)</option>
                      </select>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {[
                          { id: 'gpt-4o', label: '🌟 GPT-4o' },
                          { id: 'gpt-4o-mini', label: '⚡ 4o-mini' },
                          { id: 'o3-mini', label: '🧠 o3-mini' },
                          { id: 'o1', label: '🚀 o1' }
                        ].map(m => {
                          const isSel = openaiModel === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => { setOpenaiModel(m.id); localStorage.setItem('openaiModel', m.id); }}
                              style={{
                                padding: '0.2rem 0.55rem',
                                borderRadius: 6,
                                border: isSel ? '1.5px solid #10b981' : '1px solid var(--border)',
                                background: isSel ? 'rgba(16, 185, 129, 0.18)' : 'var(--bg-glass)',
                                color: isSel ? '#10b981' : 'var(--text-muted)',
                                fontSize: '0.72rem',
                                fontWeight: isSel ? 700 : 500,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : provider === 'claude' ? (
                    <select
                      className="input-control"
                      value={claudeModel}
                      onChange={e => { setClaudeModel(e.target.value); localStorage.setItem('claudeModel', e.target.value); }}
                    >
                      <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet (Stable & Précis)</option>
                      <option value="claude-3-7-sonnet-20250219">Claude 3.7 Sonnet (Raisonnement Hybride)</option>
                      <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku (Ultra Rapide)</option>
                      <option value="claude-3-opus-20240229">Claude 3 Opus (Haute précision)</option>
                    </select>
                  ) : provider === 'deepseek' ? (
                    <select
                      className="input-control"
                      value={deepseekModel}
                      onChange={e => { setDeepseekModel(e.target.value); localStorage.setItem('deepseekModel', e.target.value); }}
                    >
                      <option value="deepseek-reasoner">DeepSeek-R1 (Reasoner - Déduction Approfondie)</option>
                      <option value="deepseek-chat">DeepSeek-V3 (Chat - Flash & Rapide)</option>
                    </select>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      <select
                        className="input-control"
                        value={geminiModel || 'gemini-2.5-flash'}
                        onChange={e => { setGeminiModel(e.target.value); localStorage.setItem('geminiModel', e.target.value); }}
                      >
                        <option value="gemini-2.5-flash">⭐ Gemini 2.5 Flash (Recommandé — Haute précision OCR)</option>
                        <option value="gemini-2.5-pro">🧠 Gemini 2.5 Pro (Précision maximale Maths &amp; Racines)</option>
                        <option value="gemini-3-flash-preview">✨ Gemini 3.0 Flash Preview (Nouvelle génération)</option>
                        <option value="gemini-flash-latest">🔄 Gemini Flash Latest (Dernière version)</option>
                        <option value="gemini-2.5-flash-lite">⚡ Gemini 2.5 Flash-Lite (Économique)</option>
                      </select>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {[
                          { id: 'gemini-2.5-flash', label: '⭐ 2.5 Flash (Précis)' },
                          { id: 'gemini-2.5-pro', label: '🧠 2.5 Pro (Maths++)' },
                          { id: 'gemini-3-flash-preview', label: '✨ 3.0 Preview' },
                          { id: 'gemini-flash-latest', label: '🔄 Flash Latest' },
                          { id: 'gemini-2.5-flash-lite', label: '⚡ 2.5 Lite' }
                        ].map(m => {
                          const isSel = (geminiModel === m.id) || (!['gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-flash-latest', 'gemini-2.5-flash-lite'].includes(geminiModel) && m.id === 'gemini-2.5-flash');
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => { setGeminiModel(m.id); localStorage.setItem('geminiModel', m.id); }}
                              style={{
                                padding: '0.2rem 0.55rem',
                                borderRadius: 6,
                                border: isSel ? '1.5px solid #4285F4' : '1px solid var(--border)',
                                background: isSel ? 'rgba(66, 133, 244, 0.18)' : 'var(--bg-glass)',
                                color: isSel ? '#4285F4' : 'var(--text-muted)',
                                fontSize: '0.72rem',
                                fontWeight: isSel ? 700 : 500,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* API Key configurator - Always visible & synchronizing */}
              {provider === 'claude' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '1rem', borderRadius: 12, background: 'rgba(124,58,237,0.05)', border: '1px solid rgba(124,58,237,0.2)', fontSize: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, color: '#7c3aed', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Key size={14} /> Clé API Claude {claudeKey ? '(Active)' : '(Requise)'}
                    </span>
                    {claudeKey && <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700 }}>✓ Prête</span>}
                  </div>
                  <input
                    type="password"
                    placeholder="Collez votre clé API Anthropic (sk-ant-...)"
                    className="input-control"
                    value={claudeKey}
                    onChange={e => {
                      const val = e.target.value.trim();
                      setClaudeKey(val);
                      localStorage.setItem('claudeApiKey', val);
                      fetch('/api/config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ai_settings: { claudeApiKey: val } })
                      }).catch(() => {});
                    }}
                    style={{ padding: '0.4rem 0.65rem', fontSize: '0.82rem' }}
                  />
                </div>
              )}
              {provider === 'deepseek' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '1rem', borderRadius: 12, background: 'rgba(0,186,124,0.05)', border: '1px solid rgba(0,186,124,0.2)', fontSize: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, color: '#00BA7C', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Key size={14} /> Clé API DeepSeek {deepseekKey ? '(Active)' : '(Requise)'}
                    </span>
                    {deepseekKey && <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700 }}>✓ Prête</span>}
                  </div>
                  <input
                    type="password"
                    placeholder="Collez votre clé API DeepSeek (sk-...)"
                    className="input-control"
                    value={deepseekKey}
                    onChange={e => {
                      const val = e.target.value.trim();
                      setDeepseekKey(val);
                      localStorage.setItem('deepseekApiKey', val);
                      fetch('/api/config', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ai_settings: { deepseekApiKey: val } })
                      }).catch(() => {});
                    }}
                    style={{ padding: '0.4rem 0.65rem', fontSize: '0.82rem' }}
                  />
                </div>
              )}
              {provider === 'openai' && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  padding: '1rem',
                  borderRadius: 12,
                  background: openaiKey ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.06)',
                  border: openaiKey ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(239, 68, 68, 0.3)',
                  fontSize: '0.8rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, color: openaiKey ? '#10b981' : '#ef4444' }}>
                      <Key size={14} />
                      <span>Clé API OpenAI {openaiKey ? '(Active)' : '(Requise)'}</span>
                    </div>
                    <a
                      href="https://platform.openai.com/api-keys"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#10b981', fontSize: '0.75rem', fontWeight: 700, textDecoration: 'none' }}
                    >
                      Obtenir une clé sur OpenAI Platform ↗
                    </a>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      type="password"
                      placeholder="Collez votre clé API OpenAI (sk-...)"
                      className="input-control"
                      value={openaiKey}
                      onChange={e => {
                        const val = e.target.value.trim();
                        setOpenaiKey(val);
                        localStorage.setItem('openaiApiKey', val);
                        fetch('/api/config', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ ai_settings: { openaiApiKey: val } })
                        }).catch(() => {});
                      }}
                      style={{ padding: '0.4rem 0.65rem', fontSize: '0.82rem', flex: 1 }}
                    />
                    {openaiKey ? (
                      <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ✓ Prête
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: '#ef4444', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ⚠️ Manquante
                      </span>
                    )}
                  </div>
                </div>
              )}
              {provider === 'gemini' && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  padding: '1rem',
                  borderRadius: 12,
                  background: geminiKey ? 'rgba(66, 133, 244, 0.05)' : 'rgba(239, 68, 68, 0.06)',
                  border: geminiKey ? '1px solid rgba(66, 133, 244, 0.25)' : '1px solid rgba(239, 68, 68, 0.3)',
                  fontSize: '0.8rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, color: geminiKey ? '#4285F4' : '#ef4444' }}>
                      <Key size={14} />
                      <span>Clé API Google Gemini {geminiKey ? '(Active)' : '(Requise)'}</span>
                    </div>
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#4285F4', fontSize: '0.75rem', fontWeight: 700, textDecoration: 'none' }}
                    >
                      Créer une clé gratuite (10s) ↗
                    </a>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      type="password"
                      placeholder="Collez votre clé API Google Gemini (AIzaSy...)"
                      className="input-control"
                      value={geminiKey}
                      onChange={e => {
                        const val = e.target.value.trim();
                        setGeminiKey(val);
                        localStorage.setItem('geminiApiKey', val);
                        fetch('/api/config', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ ai_settings: { geminiApiKey: val } })
                        }).catch(() => {});
                      }}
                      style={{ padding: '0.4rem 0.65rem', fontSize: '0.82rem', flex: 1 }}
                    />
                    {geminiKey ? (
                      <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ✓ Prête
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: '#ef4444', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        ⚠️ Manquante
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Multi-file Dropzone */}
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label style={{ margin: 0 }}>Sélectionnez 1 ou plusieurs fiches de cours (PDF ou Images)</label>
                  {selectedFiles.length > 0 && (
                    <span style={{ fontSize: '0.8rem', color: 'var(--violet)', fontWeight: 700 }}>
                      {selectedFiles.length} fichier(s) prêt(s) pour la mise en file
                    </span>
                  )}
                </div>

                <label className="upload-zone" style={{ minHeight: '190px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    accept="application/pdf, image/*" 
                    multiple
                    onChange={handleFileSelect} 
                    style={{ display: 'none' }} 
                  />
                  <UploadCloud size={46} className="text-violet" style={{ marginBottom: '0.75rem' }} />
                  <p style={{ fontWeight: 800, fontSize: '1.05rem', margin: '0 0 0.25rem 0' }}>
                    Glissez-déposez 1 ou plusieurs fichiers ici
                  </p>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Sélection multiple supportée (PDF, PNG, JPG). Vous pouvez envoyer plusieurs fiches en un clic !
                  </span>
                </label>
              </div>

              {/* Selected Files List */}
              {selectedFiles.length > 0 && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                  padding: '1.25rem',
                  borderRadius: '14px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid var(--border)'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      📑 Documents sélectionnés ({selectedFiles.length}) :
                    </span>
                    <button
                      type="button"
                      onClick={() => { setSelectedFiles([]); setUploadFile(null); setFileName(''); }}
                      className="btn-outline"
                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                    >
                      Tout désélectionner
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.6rem' }}>
                    {selectedFiles.map((f, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.6rem 0.85rem',
                          borderRadius: '10px',
                          background: 'rgba(255,255,255,0.03)',
                          border: '1px solid rgba(255,255,255,0.06)',
                          fontSize: '0.82rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden' }}>
                          <FileText size={16} className="text-violet" style={{ flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>
                            {f.name}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {(f.size / (1024 * 1024)).toFixed(1)} Mo
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveSelectedFile(idx)}
                            style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.2rem' }}
                            title="Retirer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '1rem' }}>
                <button
                  type="button"
                  onClick={handleLaunchBackgroundTasks}
                  disabled={submittingTasks || (selectedFiles.length === 0 && !uploadFile)}
                  className="btn"
                  style={{
                    flex: 2,
                    padding: '1.1rem 1.5rem',
                    fontSize: '1rem',
                    fontWeight: 800,
                    justifyContent: 'center',
                    background: 'linear-gradient(135deg, var(--violet), #10b981)',
                    boxShadow: '0 8px 24px rgba(16, 185, 129, 0.25)',
                    color: '#fff'
                  }}
                >
                  {submittingTasks ? (
                    <>
                      <Loader2 className="animate-spin" size={20} style={{ marginRight: '0.5rem' }} />
                      Mise en file sur le serveur...
                    </>
                  ) : (
                    <>
                      <Sparkles size={20} style={{ marginRight: '0.5rem' }} />
                      🚀 Lancer en tâche d'arrière-plan {selectedFiles.length > 1 ? `(${selectedFiles.length} fichiers)` : (selectedFiles.length === 1 ? '(1 fichier)' : '')}
                    </>
                  )}
                </button>

                {selectedFiles.length <= 1 && (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={loading || (!uploadFile && selectedFiles.length === 0)}
                    className="btn-outline"
                    style={{
                      flex: 1,
                      padding: '1.1rem 1.25rem',
                      fontSize: '0.9rem',
                      fontWeight: 700,
                      justifyContent: 'center'
                    }}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="animate-spin" size={18} style={{ marginRight: '0.5rem' }} />
                        Extraction directe...
                      </>
                    ) : (
                      <>
                        <Play size={18} style={{ marginRight: '0.5rem' }} />
                        ⚡ Analyser directement
                      </>
                    )}
                  </button>
                )}
              </div>

              {loading && (
                <div className="animate-fade-in" style={{ marginTop: '0.5rem', width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem', fontSize: '0.85rem' }}>
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{progress}</span>
                    <span style={{ color: 'var(--violet)', fontWeight: 800 }}>{progressPercent}%</span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.05)', borderRadius: '99px', overflow: 'hidden', border: '1px solid var(--border)' }}>
                    <div style={{
                      width: `${progressPercent}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, var(--violet), var(--emerald))',
                      borderRadius: '99px',
                      transition: 'width 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
                      boxShadow: '0 0 10px rgba(113, 109, 242, 0.5)'
                    }} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── SUB-TAB 2: Background Task Queue Dashboard ── */}
          {activeTab === 'queue' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

              {/* Server Background Persistence Notice */}
              <div style={{
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                borderRadius: '12px',
                padding: '1rem 1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.85rem',
                fontSize: '0.88rem',
                color: '#e2e8f0'
              }}>
                <Sparkles size={22} style={{ color: '#10b981', flexShrink: 0 }} />
                <div>
                  <strong style={{ color: '#10b981' }}>Extraction en arrière-plan permanente :</strong> Les tâches sont enregistrées et traitées sur le serveur (base de données Supabase). Vous pouvez quitter cette page, fermer votre navigateur ou naviguer ailleurs : à votre retour, vos fiches extraites seront conservées et prêtes avec le bouton <strong>« 👁️ Revoir & Importer »</strong> !
                </div>
              </div>

              {/* Queue Controls & Stats Header */}
              <div className="glass-panel" style={{
                padding: '1.25rem 1.75rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Total :</span>
                    <span style={{ fontWeight: 800, fontSize: '0.95rem' }}>{tasks.length}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#38bdf8' }} />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>En cours :</span>
                    <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#38bdf8' }}>
                      {tasks.filter(t => t.status === 'processing').length}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Prêts pour révision :</span>
                    <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--emerald)' }}>
                      {tasks.filter(t => t.status === 'completed').length}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#f59e0b' }} />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>En attente :</span>
                    <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#f59e0b' }}>
                      {tasks.filter(t => t.status === 'pending').length}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button
                    type="button"
                    onClick={fetchTasksList}
                    className="btn-outline"
                    style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <RefreshCw size={14} />
                    Actualiser
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('upload')}
                    className="btn"
                    style={{ fontSize: '0.82rem', padding: '0.45rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                  >
                    <Plus size={15} />
                    Ajouter une fiche
                  </button>
                </div>
              </div>

              {/* Tasks List */}
              {tasks.length === 0 ? (
                <div className="glass-panel" style={{
                  padding: '4rem 2rem',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '1rem'
                }}>
                  <div style={{
                    width: 68,
                    height: 68,
                    borderRadius: '50%',
                    background: 'rgba(124, 58, 237, 0.1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}>
                    <Inbox size={32} className="text-violet" />
                  </div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>Aucune tâche dans la file</h3>
                  <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '450px' }}>
                    Déposez une ou plusieurs fiches de cours dans l'onglet d'extraction. Le traitement s'exécutera de façon autonome en tâche de fond.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('upload')}
                    className="btn"
                    style={{ marginTop: '0.5rem', padding: '0.65rem 1.5rem', fontWeight: 700 }}
                  >
                    <UploadCloud size={16} style={{ marginRight: '0.5rem' }} />
                    Déposer des fiches maintenant
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {tasks.map(task => {
                    const isProcessing = task.status === 'processing';
                    const isCompleted = task.status === 'completed';
                    const isFailed = task.status === 'failed';
                    const isPending = task.status === 'pending';

                    return (
                      <div
                        key={task.id}
                        className="glass-panel animate-fade-in"
                        style={{
                          padding: '1.5rem',
                          borderRadius: '16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '1rem',
                          border: isCompleted
                            ? '1px solid rgba(16, 185, 129, 0.35)'
                            : isProcessing
                              ? '1px solid rgba(56, 189, 248, 0.35)'
                              : isFailed
                                ? '1px solid rgba(239, 68, 68, 0.35)'
                                : '1px solid var(--border)',
                          background: isCompleted
                            ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.04) 0%, rgba(255,255,255,0.01) 100%)'
                            : isProcessing
                              ? 'linear-gradient(135deg, rgba(56, 189, 248, 0.04) 0%, rgba(255,255,255,0.01) 100%)'
                              : 'var(--bg-card)'
                        }}
                      >
                        {/* Task Card Header */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              width: 42,
                              height: 42,
                              borderRadius: 12,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: isCompleted
                                ? 'rgba(16, 185, 129, 0.12)'
                                : isProcessing
                                  ? 'rgba(56, 189, 248, 0.12)'
                                  : isFailed
                                    ? 'rgba(239, 68, 68, 0.12)'
                                    : 'rgba(245, 158, 11, 0.12)',
                              color: isCompleted
                                ? 'var(--emerald)'
                                : isProcessing
                                  ? '#38bdf8'
                                  : isFailed
                                    ? 'var(--danger)'
                                    : '#f59e0b'
                            }}>
                              {isCompleted && <CheckCircle2 size={22} />}
                              {isProcessing && <Loader2 size={22} className="animate-spin" />}
                              {isFailed && <AlertCircle size={22} />}
                              {isPending && <Clock size={22} />}
                            </div>

                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                                  {task.headerSummary?.ficheTitle || task.fileName}
                                </h4>
                                <span style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: 6,
                                  background: task.provider === 'openai' ? 'rgba(16, 185, 129, 0.15)' : (task.provider === 'claude' ? 'rgba(124, 58, 237, 0.15)' : (task.provider === 'deepseek' ? 'rgba(0, 186, 124, 0.15)' : 'rgba(66, 133, 244, 0.15)')),
                                  color: task.provider === 'openai' ? '#10b981' : (task.provider === 'claude' ? '#7c3aed' : (task.provider === 'deepseek' ? '#00BA7C' : '#4285F4')),
                                  border: `1px solid ${task.provider === 'openai' ? 'rgba(16, 185, 129, 0.3)' : (task.provider === 'claude' ? 'rgba(124, 58, 237, 0.3)' : (task.provider === 'deepseek' ? 'rgba(0, 186, 124, 0.3)' : 'rgba(66, 133, 244, 0.3)'))}`
                                }}>
                                  {task.provider || 'gemini'}
                                </span>
                              </div>
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                Fichier : {task.fileName} • {task.pageCount || 1} page(s) • Soumis à {new Date(task.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          </div>

                          {/* Status Badge */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            {isCompleted && (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.3rem 0.75rem',
                                borderRadius: '20px',
                                background: 'rgba(16, 185, 129, 0.15)',
                                color: 'var(--emerald)',
                                fontSize: '0.8rem',
                                fontWeight: 800
                              }}>
                                <Check size={14} /> Prêt pour validation
                              </span>
                            )}
                            {isProcessing && (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.3rem 0.75rem',
                                borderRadius: '20px',
                                background: 'rgba(56, 189, 248, 0.15)',
                                color: '#38bdf8',
                                fontSize: '0.8rem',
                                fontWeight: 800
                              }}>
                                <Loader2 size={14} className="animate-spin" /> En cours ({task.progressPercent}%)
                              </span>
                            )}
                            {isPending && (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.3rem 0.75rem',
                                borderRadius: '20px',
                                background: 'rgba(245, 158, 11, 0.15)',
                                color: '#f59e0b',
                                fontSize: '0.8rem',
                                fontWeight: 800
                              }}>
                                <Clock size={14} /> En attente
                              </span>
                            )}
                            {isFailed && (
                              <span style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.3rem 0.75rem',
                                borderRadius: '20px',
                                background: 'rgba(239, 68, 68, 0.15)',
                                color: 'var(--danger)',
                                fontSize: '0.8rem',
                                fontWeight: 800
                              }}>
                                <AlertTriangle size={14} /> Échec
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteTask(task.id)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '0.35rem',
                                borderRadius: 6
                              }}
                              title="Supprimer de l'historique"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>

                        {/* Progress Bar (if processing) */}
                        {isProcessing && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                              <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{task.progressMessage}</span>
                              <span style={{ color: '#38bdf8', fontWeight: 800 }}>{task.progressPercent}%</span>
                            </div>
                            <div style={{ width: '100%', height: '7px', background: 'rgba(255,255,255,0.05)', borderRadius: '99px', overflow: 'hidden' }}>
                              <div style={{
                                width: `${task.progressPercent}%`,
                                height: '100%',
                                background: 'linear-gradient(90deg, #38bdf8, #818cf8)',
                                borderRadius: '99px',
                                transition: 'width 0.4s ease'
                              }} />
                            </div>
                          </div>
                        )}

                        {/* Completed Summary Pills */}
                        {isCompleted && task.headerSummary && (
                          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.78rem', padding: '0.2rem 0.6rem', borderRadius: 8, background: 'rgba(255,255,255,0.04)', color: 'var(--text-main)' }}>
                              📚 Matière : <strong>{task.headerSummary.subject}</strong>
                            </span>
                            <span style={{ fontSize: '0.78rem', padding: '0.2rem 0.6rem', borderRadius: 8, background: 'rgba(255,255,255,0.04)', color: 'var(--text-main)' }}>
                              🎯 Niveau : <strong>{task.headerSummary.detectedLevel}</strong>
                            </span>
                            <span style={{ fontSize: '0.78rem', padding: '0.2rem 0.6rem', borderRadius: 8, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--emerald)' }}>
                              📑 Sections extraites : <strong>{task.headerSummary.sectionsCount}</strong>
                            </span>
                          </div>
                        )}

                        {/* Error details (if failed) */}
                        {isFailed && (
                          <div style={{
                            padding: '0.75rem 1rem',
                            borderRadius: 10,
                            background: 'rgba(239, 68, 68, 0.08)',
                            fontSize: '0.8rem',
                            color: 'var(--danger)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.5rem'
                          }}>
                            <span>{task.error || task.progressMessage}</span>
                            <button
                              type="button"
                              onClick={() => handleRetryTask(task.id)}
                              className="btn-outline"
                              style={{
                                fontSize: '0.78rem',
                                padding: '0.25rem 0.65rem',
                                color: 'var(--danger)',
                                borderColor: 'rgba(239,68,68,0.35)'
                              }}
                            >
                              <RefreshCw size={12} style={{ marginRight: '0.35rem' }} />
                              Réessayer maintenant
                            </button>
                          </div>
                        )}

                        {/* Actions Bottom Bar */}
                        {isCompleted && (
                          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                            <button
                              type="button"
                              onClick={() => handleReviewTask(task)}
                              disabled={loadingTaskDetails === task.id}
                              className="btn"
                              style={{
                                padding: '0.65rem 1.4rem',
                                fontSize: '0.9rem',
                                fontWeight: 800,
                                background: 'linear-gradient(135deg, var(--emerald), #059669)',
                                color: '#fff',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)'
                              }}
                            >
                              {loadingTaskDetails === task.id ? (
                                <>
                                  <Loader2 size={16} className="animate-spin" />
                                  Chargement de la fiche...
                                </>
                              ) : (
                                <>
                                  <Eye size={16} />
                                  Examiner & Valider la fiche
                                  <ArrowRight size={15} />
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── PHASE 2: Edit & Review ── */}
      {phase === 2 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

          {/* National Exam Banner & Actions */}
          {isNationalExam && (
            <div className="glass-panel" style={{
              padding: '1.25rem 1.75rem',
              borderRadius: '16px',
              border: '1px solid rgba(234, 179, 8, 0.4)',
              background: 'linear-gradient(135deg, rgba(234, 179, 8, 0.12) 0%, rgba(245, 158, 11, 0.04) 100%)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ fontSize: '1.75rem' }}>🏆</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    Examen National officiel détecté (Baccalauréat)
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    Mise en page automatique selon la charte officielle des examens nationaux (en-tête ministériel, cadre d'évaluation, QR Code par exercice).
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Split View & Toolbar Controls */}
          <div className="glass-panel" style={{ padding: '1rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button onClick={() => setPhase(1)} className="btn-outline" style={{ fontSize: '0.85rem' }}>
                <ArrowLeft size={16} /> Revenir aux tâches
              </button>
              <button
                type="button"
                onClick={() => handleOpenCropperModal(0)}
                className="btn-outline"
                style={{ fontSize: '0.85rem', color: 'var(--emerald)', borderColor: 'rgba(16,185,129,0.35)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                title="Outil de rognage et capture de figures PDF"
              >
                <Crop size={15} /> ✂️ Rognage figures (PDF)
              </button>
              {pdfDocProxy && (
                <button
                  onClick={() => setIsSplitView(!isSplitView)}
                  className={isSplitView ? 'btn' : 'btn-outline'}
                  style={{ fontSize: '0.85rem', background: isSplitView ? 'var(--violet)' : undefined }}
                >
                  <Columns size={16} /> {isSplitView ? 'Vue scindée (Active)' : 'Activer vue scindée (Split-View)'}
                </button>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              {isNationalExam && (
                <>
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => {
                      setViewNationalTemplate(!viewNationalTemplate);
                      if (viewSummaryTemplate) setViewSummaryTemplate(false);
                    }}
                    style={{
                      background: viewNationalTemplate ? 'var(--violet)' : 'rgba(255,255,255,0.05)',
                      color: viewNationalTemplate ? '#fff' : 'inherit',
                      fontWeight: 700,
                      fontSize: '0.85rem'
                    }}
                  >
                    {viewNationalTemplate ? '✏️ Mode édition' : '👁️ Modèle Examen National'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => openNationalExamPrintWindow({
                      header: { fiche_title: ficheTitle, subject, level: selectedLevel, is_national_exam: isNationalExam, national_exam_meta: nationalExamMeta },
                      sections: sections.map(s => ({ title: s.title, points: s.points, content: s.content, items: s.items || s.questions || [] }))
                    })}
                    style={{ background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 700, fontSize: '0.85rem' }}
                  >
                    🖨️ Imprimer format officiel (PDF)
                  </button>
                </>
              )}

              {/* DEVOIR PRIME Template Toggle */}
              {(docType === 'devoir_prime' || docType === 'homework') && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    const next = !viewDevoirPrimeTemplate;
                    setViewDevoirPrimeTemplate(next);
                    if (next) {
                      setDocType('devoir_prime');
                      setViewNationalTemplate(false);
                      setViewSummaryTemplate(false);
                      setViewEbookTemplate(false);
                    }
                  }}
                  style={{
                    background: viewDevoirPrimeTemplate ? 'linear-gradient(135deg, #f59e0b, #d97706)' : 'rgba(245,158,11,0.1)',
                    color: viewDevoirPrimeTemplate ? '#fff' : '#d97706',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    borderColor: '#f59e0b'
                  }}
                >
                  {viewDevoirPrimeTemplate ? '✏️ Mode édition classique' : '⭐ Aperçu DEVOIR PRIME'}
                </button>
              )}

              {/* E-Book Template Toggle when docType === 'ebook' */}
              {docType === 'ebook' && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    setViewEbookTemplate(!viewEbookTemplate);
                    if (viewNationalTemplate) setViewNationalTemplate(false);
                    if (viewSummaryTemplate) setViewSummaryTemplate(false);
                  }}
                  style={{
                    background: viewEbookTemplate ? 'linear-gradient(135deg, #003865, #005086)' : 'rgba(255,255,255,0.05)',
                    color: viewEbookTemplate ? '#fff' : 'inherit',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    borderColor: '#005086'
                  }}
                >
                  {viewEbookTemplate ? '✏️ Mode édition' : '📚 Aperçu Modèle E-Book (3 Colonnes)'}
                </button>
              )}

              {/* Course Summary Template Buttons */}
              {docType !== 'ebook' && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    setViewSummaryTemplate(!viewSummaryTemplate);
                    if (viewNationalTemplate) setViewNationalTemplate(false);
                    if (viewEbookTemplate) setViewEbookTemplate(false);
                  }}
                  style={{
                    background: viewSummaryTemplate ? 'linear-gradient(135deg, #0284c7, #0070ba)' : 'rgba(255,255,255,0.05)',
                    color: viewSummaryTemplate ? '#fff' : 'inherit',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    borderColor: '#0284c7'
                  }}
                >
                  {viewSummaryTemplate ? '📄 Mode Fiche Standard' : '👁️ Modèle Résumé (3 Colonnes)'}
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const lessonPayload = {
                    title: ficheTitle,
                    subject,
                    level: selectedLevel,
                    docType,
                    teacher,
                    phone,
                    content: {
                      doc_type: docType,
                      metadata: { language: docLanguage },
                      header: {
                        fiche_title: ficheTitle,
                        subject,
                        level: selectedLevel,
                        teacher,
                        phone,
                        summary_meta: summaryMeta || {
                          prof: teacher,
                          website: phone,
                          title: ficheTitle,
                          level_name: selectedLevel,
                          school: schools?.[0] || 'Lycée ABDE EL MOUMENE'
                        }
                      },
                      sections
                    }
                  };
                  if (docType === 'devoir_prime' || viewDevoirPrimeTemplate) {
                    openDevoirPrimePrintWindow(lessonPayload, {
                      showSolutions: true,
                      metaOverride: devoirPrimeMeta || undefined,
                      exercisesOverride: devoirPrimeExercises || undefined,
                    });
                  } else if (docType === 'ebook' && viewEbookTemplate) {
                    openEbookTemplatePrintWindow(lessonPayload, { columnsCount: 3, showSolutions: true });
                  } else if (viewSummaryTemplate) {
                    openCourseSummaryPrintWindow(lessonPayload.content);
                  } else if (docType === 'ebook') {
                    openEbookTemplatePrintWindow(lessonPayload, { columnsCount: 3, showSolutions: true });
                  } else {
                    openLessonPrintWindow(lessonPayload, { layoutMode: 'standard', forceStandard: true });
                  }
                }}
                style={{
                  background: (docType === 'devoir_prime' || viewDevoirPrimeTemplate)
                    ? 'linear-gradient(135deg, #f59e0b, #d97706)'
                    : ((viewSummaryTemplate || docType === 'ebook') ? 'linear-gradient(135deg, #0284c7, #0070ba)' : 'linear-gradient(135deg, #005086, #007cc6)'),
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.85rem'
                }}
                title={docType === 'devoir_prime' ? 'Imprimer DEVOIR PRIME (PDF)' : (docType === 'ebook' ? 'Imprimer / Télécharger E-Book (3 Colonnes)' : (viewSummaryTemplate ? 'Imprimer / Télécharger au format Résumé (3 Colonnes)' : 'Imprimer / Télécharger au format Fiche Standard'))}
              >
                {docType === 'devoir_prime' ? '🖨️ Imprimer DEVOIR PRIME' : (docType === 'ebook' ? '🖨️ Imprimer E-Book (3 Colonnes)' : (viewSummaryTemplate ? '🖨️ Imprimer Résumé (3 Colonnes)' : '🖨️ Imprimer Format Standard'))}
              </button>
            </div>
          </div>

          {/* DEVOIR PRIME Template View Mode */}
          {viewDevoirPrimeTemplate ? (
            <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '16px', border: '1px solid var(--border)', overflowX: 'auto' }}>
              <DevoirPrimeTemplate
                lesson={{
                  title: ficheTitle,
                  subject,
                  level: selectedLevel,
                  docType: 'devoir_prime',
                  teacher,
                  phone,
                  content: {
                    doc_type: 'devoir_prime',
                    devoir_prime_meta: devoirPrimeMeta,
                    devoir_prime_exercises: devoirPrimeExercises,
                    header: { fiche_title: ficheTitle, subject, level: selectedLevel, teacher, phone },
                    sections
                  }
                }}
                editable={true}
                onChange={(m, exs) => {
                  setDevoirPrimeMeta(m);
                  setDevoirPrimeExercises(exs);
                }}
              />
            </div>
          ) : docType === 'ebook' && viewEbookTemplate ? (
            <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border)', background: 'var(--surface-1, #ffffff)', overflowX: 'auto' }}>
              <EbookTemplate
                data={{
                  title: ficheTitle,
                  subject,
                  level: selectedLevel,
                  docType: 'ebook',
                  teacher,
                  phone,
                  content: {
                    doc_type: 'ebook',
                    metadata: { language: docLanguage },
                    header: {
                      fiche_title: ficheTitle,
                      subject,
                      level: selectedLevel,
                      teacher,
                      phone
                    },
                    sections
                  }
                }}
              />
            </div>
          ) : viewSummaryTemplate ? (
            <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '16px', border: '1px solid var(--border)', background: 'var(--surface-1, #ffffff)', overflowX: 'auto' }}>
              <CourseSummaryTemplate
                data={{
                  header: {
                    fiche_title: ficheTitle,
                    subject,
                    level: selectedLevel,
                    teacher,
                    phone,
                    summary_meta: summaryMeta || {
                      prof: teacher,
                      website: phone,
                      title: ficheTitle,
                      level_name: selectedLevel,
                      school: schools?.[0] || 'Lycée ABDE EL MOUMENE'
                    }
                  },
                  sections
                }}
              />
            </div>
          ) : isNationalExam && viewNationalTemplate ? (
            <div className="glass-panel" style={{ padding: '2rem', borderRadius: '16px', border: '1px solid var(--border)' }}>
              <NationalExamTemplate
                examData={{
                  header: { fiche_title: ficheTitle, subject, level: selectedLevel, is_national_exam: isNationalExam, national_exam_meta: nationalExamMeta },
                  sections: sections.map(s => ({ title: s.title, points: s.points, content: s.content, items: s.items || s.questions || [] }))
                }}
              />
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: (isSplitView && pdfDocProxy && !isMobile) ? '460px 1fr' : '1fr', gap: '1.5rem', alignItems: 'start' }}>
              
              {/* Left Pane: Interactive High-DPI PDF Viewer & Cropper */}
              {isSplitView && pdfDocProxy && (
                <div className="glass-panel" style={{ padding: '1.25rem', position: 'sticky', top: '1rem', maxHeight: 'calc(100vh - 2rem)', display: 'flex', flexDirection: 'column', gap: '0.75rem', zIndex: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--violet)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      📄 Document source (PDF)
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <button
                        className="btn-outline"
                        style={{ padding: '0.2rem 0.4rem' }}
                        disabled={pdfPageNum <= 1}
                        onClick={() => setPdfPageNum(p => Math.max(1, p - 1))}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
                        {pdfPageNum} / {pdfTotalPages}
                      </span>
                      <button
                        className="btn-outline"
                        style={{ padding: '0.2rem 0.4rem' }}
                        disabled={pdfPageNum >= pdfTotalPages}
                        onClick={() => setPdfPageNum(p => Math.min(pdfTotalPages, p + 1))}
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Cropper controls bar */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <button
                      onClick={() => {
                        setIsCropping(!isCropping);
                        setCropBox(null);
                      }}
                      className={isCropping ? 'btn' : 'btn-outline'}
                      style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', flex: 1, background: isCropping ? 'var(--emerald)' : undefined }}
                    >
                      <Crop size={14} /> {isCropping ? 'Annuler le rognage' : '✂️ Activer outil de capture'}
                    </button>

                    <div style={{ display: 'flex', gap: '0.2rem' }}>
                      <button className="btn-outline" style={{ padding: '0.2rem 0.4rem' }} onClick={() => setPdfScale(s => Math.min(2.5, s + 0.2))}>
                        <ZoomIn size={14} />
                      </button>
                      <button className="btn-outline" style={{ padding: '0.2rem 0.4rem' }} onClick={() => setPdfScale(s => Math.max(0.8, s - 0.2))}>
                        <ZoomOut size={14} />
                      </button>
                    </div>
                  </div>

                  {/* PDF Canvas Container */}
                  <div
                    ref={pdfContainerRef}
                    style={{
                      flex: 1,
                      overflow: 'auto',
                      border: isCropping ? '2px dashed #10b981' : '1px solid var(--border)',
                      borderRadius: '8px',
                      position: 'relative',
                      background: '#33373b',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'flex-start',
                      minHeight: '380px',
                      cursor: isCropping ? 'crosshair' : 'default',
                      userSelect: 'none'
                    }}
                    onMouseDown={(e) => {
                      if (!isCropping) return;
                      const canvas = pdfCanvasRef.current;
                      if (!canvas) return;
                      const rect = canvas.getBoundingClientRect();
                      const scaleX = canvas.width / rect.width;
                      const scaleY = canvas.height / rect.height;
                      const x = (e.clientX - rect.left) * scaleX;
                      const y = (e.clientY - rect.top) * scaleY;
                      setIsDraggingCrop(true);
                      setDragStart({ x, y });
                      setCropBox({ x, y, width: 0, height: 0 });
                    }}
                    onMouseMove={(e) => {
                      if (!isCropping || !isDraggingCrop) return;
                      const canvas = pdfCanvasRef.current;
                      if (!canvas) return;
                      const rect = canvas.getBoundingClientRect();
                      const scaleX = canvas.width / rect.width;
                      const scaleY = canvas.height / rect.height;
                      const curX = (e.clientX - rect.left) * scaleX;
                      const curY = (e.clientY - rect.top) * scaleY;
                      const x = Math.min(dragStart.x, curX);
                      const y = Math.min(dragStart.y, curY);
                      const width = Math.abs(curX - dragStart.x);
                      const height = Math.abs(curY - dragStart.y);
                      setCropBox({ x, y, width, height });
                    }}
                    onMouseUp={() => {
                      if (isDraggingCrop) setIsDraggingCrop(false);
                    }}
                  >
                    <canvas ref={pdfCanvasRef} style={{ maxWidth: '100%', height: 'auto', display: 'block' }} />

                    {/* Render Crop Overlay Box */}
                    {isCropping && cropBox && cropBox.width > 5 && cropBox.height > 5 && pdfCanvasRef.current && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${(cropBox.x / pdfCanvasRef.current.width) * 100}%`,
                          top: `${(cropBox.y / pdfCanvasRef.current.height) * 100}%`,
                          width: `${(cropBox.width / pdfCanvasRef.current.width) * 100}%`,
                          height: `${(cropBox.height / pdfCanvasRef.current.height) * 100}%`,
                          border: '2px solid #10b981',
                          background: 'rgba(16, 185, 129, 0.25)',
                          boxShadow: '0 0 12px rgba(16, 185, 129, 0.6)',
                          pointerEvents: 'none'
                        }}
                      />
                    )}
                  </div>

                  {/* Confirm crop action box */}
                  {isCropping && cropBox && cropBox.width > 20 && cropBox.height > 20 && (
                    <div style={{ background: 'rgba(0,0,0,0.85)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--emerald)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
                        <span style={{ color: 'var(--emerald)', fontWeight: 800 }}>✂️ Zone sélectionnée</span>
                        <select
                          className="input-control"
                          style={{ padding: '0.2rem 0.4rem', fontSize: '0.75rem' }}
                          value={cropTargetSectionIdx !== null ? cropTargetSectionIdx : 0}
                          onChange={e => setCropTargetSectionIdx(parseInt(e.target.value))}
                        >
                          {sections.map((s, idx) => (
                            <option key={idx} value={idx}>
                              Associer à : {s.title || `Section ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button onClick={handleConfirmCrop} className="btn" style={{ flex: 1, padding: '0.35rem', fontSize: '0.8rem', background: 'var(--emerald)' }}>
                          <CheckCircle size={14} /> Valider et insérer la figure
                        </button>
                        <button onClick={() => setCropBox(null)} className="btn-outline" style={{ padding: '0.35rem', fontSize: '0.8rem' }}>
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Right Pane: Lesson & Exercises Structure Editor */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                {/* Section 1: Header metadata */}
                <div className="glass-panel" style={{ padding: isMobile ? '1.25rem' : '1.75rem', border: '1px solid var(--border)', borderRadius: '16px' }}>
                  
                  {/* Header */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '1.25rem',
                    paddingBottom: '0.85rem',
                    borderBottom: '1px solid var(--border)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '10px',
                        background: 'rgba(99, 102, 241, 0.1)',
                        color: 'var(--violet)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <FileText size={18} />
                      </div>
                      <div>
                        <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                          Informations Générales du Document
                        </h2>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          Structure, niveau académique et métadonnées d'affichage
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 1. Type de Document - Segmented Pill Selector */}
                  <div style={{ marginBottom: '1.25rem' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.45rem', display: 'block' }}>
                      Type de document
                    </label>
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: '0.5rem'
                    }}>
                      {[
                        { id: 'exercises', label: "Série d'exercices", icon: Layers },
                        { id: 'course', label: 'Cours théorique', icon: BookOpen },
                        { id: 'ebook', label: 'E-Book (3 Colonnes)', icon: BookOpen },
                        { id: 'homework', label: 'Devoir surveillé', icon: FileText },
                        { id: 'devoir_prime', label: 'DEVOIR PRIME ⭐', icon: Sparkles },
                        { id: 'national', label: 'Examen National', icon: Award },
                        { id: 'concours', label: "Concours d'accès", icon: Target },
                      ].map(t => {
                        const isSelected = isNationalExam ? t.id === 'national' : docType === t.id;
                        const IconComp = t.icon;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              if (t.id === 'national') {
                                setIsNationalExam(true);
                                setDocType('national');
                                setViewNationalTemplate(true);
                                setViewEbookTemplate(false);
                                setViewDevoirPrimeTemplate(false);
                              } else if (t.id === 'ebook') {
                                setIsNationalExam(false);
                                setIsSummarySheet(false);
                                setDocType('ebook');
                                setViewNationalTemplate(false);
                                setViewSummaryTemplate(false);
                                setViewEbookTemplate(true);
                                setViewDevoirPrimeTemplate(false);
                              } else if (t.id === 'devoir_prime') {
                                setIsNationalExam(false);
                                setIsSummarySheet(false);
                                setDocType('devoir_prime');
                                setViewNationalTemplate(false);
                                setViewSummaryTemplate(false);
                                setViewEbookTemplate(false);
                                setViewDevoirPrimeTemplate(true);
                              } else {
                                setIsNationalExam(false);
                                setDocType(t.id);
                                setViewNationalTemplate(false);
                                setViewEbookTemplate(false);
                                setViewDevoirPrimeTemplate(false);
                              }
                            }}
                            style={{
                              padding: '0.55rem 0.75rem',
                              borderRadius: '10px',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease',
                              border: isSelected ? '1.5px solid var(--violet)' : '1px solid var(--border)',
                              background: isSelected ? 'rgba(99, 102, 241, 0.12)' : 'rgba(255,255,255,0.02)',
                              color: isSelected ? 'var(--violet)' : 'var(--text-muted)',
                              fontWeight: isSelected ? 800 : 600,
                              fontSize: '0.8rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.45rem',
                              boxShadow: isSelected ? '0 2px 10px rgba(99, 102, 241, 0.15)' : 'none'
                            }}
                          >
                            <IconComp size={15} />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Responsive Form Grid */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '0.85rem'
                  }}>
                    {/* Titre */}
                    <div style={{ gridColumn: isMobile ? 'span 1' : 'span 2' }}>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Titre de la fiche
                      </label>
                      <input 
                        type="text" 
                        className="input-control" 
                        value={ficheTitle}
                        onChange={e => setFicheTitle(e.target.value)}
                        placeholder="Ex : Notions sur l'arithmétique"
                        style={{ width: '100%', fontSize: '0.85rem', fontWeight: 700, padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                      />
                    </div>

                    {/* Niveau */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Niveau scolaire
                      </label>
                      <select 
                        className="input-control" 
                        value={selectedLevel} 
                        onChange={e => setSelectedLevel(e.target.value)}
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.65rem', borderRadius: '10px' }}
                      >
                        <option value="common_core_sci">Tronc Commun Scientifique</option>
                        <option value="common_core_arts">Tronc Commun Littéraire</option>
                        <option value="1bac_sci">1ère Bac Sciences</option>
                        <option value="1bac_arts">1ère Bac Lettres</option>
                        <option value="2bac_sm">2ème Bac Sciences Maths</option>
                        <option value="2bac_pc_svt">2ème Bac PC/SVT</option>
                        <option value="2bac_arts">2ème Bac Lettres</option>
                      </select>
                    </div>

                    {/* En-tête de préparation */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        En-tête de préparation
                      </label>
                      <input 
                        type="text" 
                        className="input-control" 
                        value={prepTitle}
                        onChange={e => setPrepTitle(e.target.value)}
                        placeholder="Ex : A.S : 2025/2026"
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                      />
                    </div>

                    {/* Enseignant */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Enseignant
                      </label>
                      <input 
                        type="text" 
                        className="input-control" 
                        value={teacher}
                        onChange={e => setTeacher(e.target.value)}
                        placeholder="Ex : Pr. Zayani"
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                      />
                    </div>

                    {/* Téléphone */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Téléphone
                      </label>
                      <input 
                        type="text" 
                        className="input-control" 
                        value={phone}
                        onChange={e => setPhone(e.target.value)}
                        placeholder="06XXXXXXXX"
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                      />
                    </div>

                    {/* Numéro / Chapitre */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Chapitre / Numéro
                      </label>
                      <input 
                        type="text" 
                        className="input-control" 
                        value={chapterNumber}
                        onChange={e => setChapterNumber(e.target.value)}
                        placeholder="Ex : 01"
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                      />
                    </div>

                    {/* Langue du document */}
                    <div>
                      <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                        Langue du document
                      </label>
                      <select 
                        className="input-control" 
                        value={docLanguage} 
                        onChange={e => setDocLanguage(e.target.value)}
                        style={{ width: '100%', fontSize: '0.82rem', padding: '0.5rem 0.65rem', borderRadius: '10px' }}
                      >
                        <option value="fr">Français</option>
                        <option value="ar">Arabe</option>
                      </select>
                    </div>
                  </div>

                  {/* National Exam Year / Session / Code Verification Strip */}
                  {isNationalExam && (
                    <div style={{
                      marginTop: '1rem',
                      paddingTop: '1rem',
                      borderTop: '1px dashed rgba(99, 102, 241, 0.25)',
                      display: 'grid',
                      gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))',
                      gap: '0.85rem'
                    }}>
                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--violet)', marginBottom: '0.25rem', display: 'block' }}>
                          Année de l&apos;examen
                        </label>
                        <input
                          type="text"
                          className="input-control"
                          value={nationalExamMeta?.year || ''}
                          placeholder="Ex : 2018"
                          onChange={e => {
                            const nextYear = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
                            setNationalExamMeta(prev => {
                              const cur = prev || {};
                              const isRat = cur.session_type === 'rattrapage' || /rattrap+age|استدراك/i.test(cur.session || '');
                              const usesAr = /[\u0600-\u06FF]/.test(cur.session || ficheTitle || '');
                              const nextSession = usesAr
                                ? `${isRat ? 'الدورة الاستدراكية' : 'الدورة العادية'}${nextYear ? ' ' + nextYear : ''}`
                                : `${isRat ? 'Session de Rattrapage' : 'Session Normale'}${nextYear ? ' ' + nextYear : ''}`;
                              return { ...cur, year: nextYear, session: nextSession, session_type: isRat ? 'rattrapage' : 'normal' };
                            });
                            if (/^\d{4}$/.test(nextYear)) {
                              setFicheTitle(prevTitle => /\b(199\d|20[0-3]\d)\b/.test(prevTitle)
                                ? prevTitle.replace(/\b(199\d|20[0-3]\d)\b/, nextYear)
                                : prevTitle);
                            }
                          }}
                          style={{ width: '100%', fontSize: '0.85rem', fontWeight: 800, padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--violet)', marginBottom: '0.25rem', display: 'block' }}>
                          Session (Normale / Rattrapage)
                        </label>
                        <select
                          className="input-control"
                          value={(nationalExamMeta?.session_type === 'rattrapage' || /rattrap+age|استدراك/i.test(nationalExamMeta?.session || '')) ? 'rattrapage' : 'normal'}
                          onChange={e => {
                            const isRat = e.target.value === 'rattrapage';
                            setNationalExamMeta(prev => {
                              const cur = prev || {};
                              const y = cur.year || '';
                              const usesAr = /[\u0600-\u06FF]/.test(cur.session || ficheTitle || '');
                              const nextSession = usesAr
                                ? `${isRat ? 'الدورة الاستدراكية' : 'الدورة العادية'}${y ? ' ' + y : ''}`
                                : `${isRat ? 'Session de Rattrapage' : 'Session Normale'}${y ? ' ' + y : ''}`;
                              const curCode = cur.code || (selectedLevel === '2bac_sm' ? 'NS 26F' : 'NS 22F');
                              const nextCode = isRat ? curCode.replace(/^NS\b/i, 'NR') : curCode.replace(/^NR\b/i, 'NS');
                              return { ...cur, session_type: isRat ? 'rattrapage' : 'normal', session: nextSession, code: nextCode };
                            });
                            setFicheTitle(prevTitle => {
                              if (!prevTitle) return prevTitle;
                              if (isRat) {
                                return prevTitle
                                  .replace(/الدورة\s*العادية/g, 'الدورة الاستدراكية')
                                  .replace(/Session\s+Normale/gi, 'Session de Rattrapage');
                              }
                              return prevTitle
                                .replace(/الدورة\s*الاستدراكية/g, 'الدورة العادية')
                                .replace(/Session\s+(?:de\s+)?Rattrap+age/gi, 'Session Normale');
                            });
                          }}
                          style={{ width: '100%', fontSize: '0.84rem', fontWeight: 700, padding: '0.5rem 0.65rem', borderRadius: '10px' }}
                        >
                          <option value="normal">Session Normale (الدورة العادية)</option>
                          <option value="rattrapage">Session de Rattrapage (الدورة الاستدراكية)</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--violet)', marginBottom: '0.25rem', display: 'block' }}>
                          Code officiel du sujet (NS / NR)
                        </label>
                        <input
                          type="text"
                          className="input-control"
                          value={nationalExamMeta?.code || ''}
                          placeholder="Ex : NS 22F ou NR 22F"
                          onChange={e => setNationalExamMeta(prev => ({ ...(prev || {}), code: e.target.value }))}
                          style={{ width: '100%', fontSize: '0.84rem', fontWeight: 700, padding: '0.5rem 0.75rem', borderRadius: '10px' }}
                        />
                      </div>
                    </div>
                  )}

                </div>

                {/* Section: Points Table / Grille de notation & Barème */}
                {(docType === 'homework' || isNationalExam || (pointsTable && pointsTable.length > 0) || sections.some(s => s.points)) && (
                  <div className="glass-panel" style={{
                    padding: '1.5rem',
                    borderRadius: '16px',
                    border: '1.5px solid rgba(14, 165, 233, 0.35)',
                    background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.04) 0%, rgba(99, 102, 241, 0.04) 100%)',
                    boxShadow: '0 4px 20px rgba(14, 165, 233, 0.08)'
                  }}>
                    {/* Header */}
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '1rem',
                      marginBottom: '1rem',
                      borderBottom: '1px solid rgba(14, 165, 233, 0.15)',
                      paddingBottom: '0.75rem'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '10px',
                          background: 'linear-gradient(135deg, #0ea5e9, #6366f1)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#fff',
                          fontSize: '1.2rem',
                          fontWeight: 'bold',
                          boxShadow: '0 2px 8px rgba(14, 165, 233, 0.3)'
                        }}>
                          📊
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: 'var(--text-main)' }}>
                              Grille &amp; Barème des Points
                            </h2>
                            <span style={{
                              fontSize: '0.75rem',
                              fontWeight: 800,
                              padding: '0.15rem 0.6rem',
                              borderRadius: '20px',
                              background: 'rgba(14, 165, 233, 0.15)',
                              color: '#0284c7',
                              border: '1px solid rgba(14, 165, 233, 0.3)'
                            }}>
                              {pointsTable.reduce((sum, row) => sum + (parseFloat(row.points) || 0), 0).toFixed(2)} / {totalPoints} pts
                            </span>
                          </div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Extraction automatique du barème et répartition des points par exercice et sous-question avec enregistrement en base (tbl_grades)
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={handleRecalculatePointsFromSections}
                          className="btn-outline"
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.35rem 0.75rem',
                            borderColor: 'rgba(14, 165, 233, 0.4)',
                            color: '#0284c7',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                          title="Extraire automatiquement les points depuis le contenu des exercices actuels"
                        >
                          <RefreshCw size={13} /> Extraire des exercices
                        </button>
                        <button
                          type="button"
                          onClick={handleAddPointsTableRow}
                          className="btn-outline"
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.35rem 0.75rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Plus size={13} /> + Ajouter un exercice
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPointsTable(!showPointsTable)}
                          className="btn-outline"
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem' }}
                        >
                          {showPointsTable ? 'Réduire ▲' : 'Afficher ▼'}
                        </button>
                      </div>
                    </div>

                    {/* Table View */}
                    {showPointsTable && (
                      <div style={{ overflowX: 'auto' }}>
                        <table style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '0.82rem',
                          background: 'rgba(255, 255, 255, 0.02)',
                          borderRadius: '12px',
                          overflow: 'hidden'
                        }}>
                          <thead>
                            <tr style={{ background: 'rgba(14, 165, 233, 0.08)', borderBottom: '1px solid rgba(14, 165, 233, 0.2)' }}>
                              <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 800, width: '130px' }}>Exercice</th>
                              <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 800 }}>Thème</th>
                              <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: 800, width: '120px' }}>Barème</th>
                              <th style={{ padding: '0.6rem 0.75rem', textAlign: 'left', fontWeight: 800 }}>Détail des sous-questions</th>
                              <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: 800, width: '60px' }}>Suppr.</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pointsTable.length === 0 ? (
                              <tr>
                                <td colSpan={5} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                  Aucun point extrait pour le moment. Cliquez sur « Extraire des exercices » pour calculer automatiquement le barème.
                                </td>
                              </tr>
                            ) : (
                              pointsTable.map((row, idx) => (
                                <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                                  <td style={{ padding: '0.5rem 0.75rem' }}>
                                    <input
                                      type="text"
                                      className="input-control"
                                      value={row.exercise || `Exercice ${idx + 1}`}
                                      onChange={(e) => handleUpdateExerciseNumber(idx, e.target.value)}
                                      style={{ width: '100%', fontSize: '0.8rem', padding: '0.35rem 0.5rem', fontWeight: 700 }}
                                    />
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem' }}>
                                    <input
                                      type="text"
                                      className="input-control"
                                      value={row.title || ''}
                                      onChange={(e) => handleUpdateExerciseTitle(idx, e.target.value)}
                                      placeholder="Thème de l'exercice (ex: Étude de fonctions, Suites...)"
                                      style={{ width: '100%', fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                    />
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                      <input
                                        type="number"
                                        step="0.25"
                                        min="0"
                                        max="20"
                                        className="input-control"
                                        value={row.points !== undefined ? row.points : 0}
                                        onChange={(e) => handleUpdateExercisePoints(idx, e.target.value)}
                                        style={{ width: '70px', textAlign: 'center', fontSize: '0.85rem', fontWeight: 800, padding: '0.35rem 0.4rem', color: '#0284c7' }}
                                      />
                                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>pts</span>
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem' }}>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                                      {(row.subpoints || []).map((sub, sIdx) => (
                                        <div
                                          key={sIdx}
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.25rem',
                                            background: 'rgba(14, 165, 233, 0.08)',
                                            border: '1px solid rgba(14, 165, 233, 0.25)',
                                            borderRadius: '6px',
                                            padding: '0.15rem 0.4rem',
                                            fontSize: '0.75rem'
                                          }}
                                        >
                                          <input
                                            type="text"
                                            value={sub.question || `${sIdx + 1}.`}
                                            onChange={(e) => handleUpdateSubpoint(idx, sIdx, 'question', e.target.value)}
                                            style={{
                                              width: '32px',
                                              border: 'none',
                                              background: 'transparent',
                                              fontWeight: 700,
                                              fontSize: '0.72rem',
                                              color: 'inherit',
                                              padding: 0,
                                              textAlign: 'center'
                                            }}
                                          />
                                          <span style={{ color: 'var(--text-muted)' }}>:</span>
                                          <input
                                            type="number"
                                            step="0.25"
                                            min="0"
                                            max="20"
                                            value={sub.points !== undefined ? sub.points : 0}
                                            onChange={(e) => handleUpdateSubpoint(idx, sIdx, 'points', e.target.value)}
                                            style={{
                                              width: '42px',
                                              border: 'none',
                                              background: 'transparent',
                                              fontWeight: 800,
                                              fontSize: '0.75rem',
                                              color: '#0284c7',
                                              padding: 0,
                                              textAlign: 'center'
                                            }}
                                          />
                                          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>pt</span>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteSubpoint(idx, sIdx)}
                                            style={{
                                              background: 'none',
                                              border: 'none',
                                              color: 'var(--rose, #f43f5e)',
                                              cursor: 'pointer',
                                              padding: '0 0.15rem',
                                              fontSize: '0.8rem',
                                              lineHeight: 1
                                            }}
                                            title="Supprimer cette sous-question"
                                          >
                                            ×
                                          </button>
                                        </div>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() => handleAddSubpoint(idx)}
                                        style={{
                                          background: 'rgba(255, 255, 255, 0.05)',
                                          border: '1px dashed rgba(14, 165, 233, 0.4)',
                                          borderRadius: '6px',
                                          color: '#0284c7',
                                          cursor: 'pointer',
                                          fontSize: '0.7rem',
                                          padding: '0.15rem 0.45rem',
                                          fontWeight: 700
                                        }}
                                        title="Ajouter une sous-question avec son barème"
                                      >
                                        + Question
                                      </button>
                                    </div>
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePointsTableRow(idx)}
                                      className="btn-outline"
                                      style={{ padding: '0.25rem 0.45rem', color: 'var(--rose, #f43f5e)', borderColor: 'rgba(244,63,94,0.3)' }}
                                      title="Supprimer cet exercice de la grille"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                          {pointsTable.length > 0 && (
                            <tfoot>
                              <tr style={{ background: 'rgba(14, 165, 233, 0.08)', fontWeight: 800 }}>
                                <td colSpan={2} style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>
                                  Total des points :
                                </td>
                                <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center', color: '#0284c7', fontSize: '0.95rem' }}>
                                  {pointsTable.reduce((sum, row) => sum + (parseFloat(row.points) || 0), 0).toFixed(2)} pts
                                </td>
                                <td colSpan={2} style={{ padding: '0.65rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                  {Math.abs(pointsTable.reduce((sum, row) => sum + (parseFloat(row.points) || 0), 0) - totalPoints) < 0.01 ? (
                                    <span style={{ color: '#10b981', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                      <CheckCircle size={14} /> Conforme au total ({totalPoints} pts)
                                    </span>
                                  ) : (
                                    <span style={{ color: '#f59e0b', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                      <AlertTriangle size={14} /> Attention : le total ({pointsTable.reduce((sum, row) => sum + (parseFloat(row.points) || 0), 0).toFixed(2)}) diffère du barème global ({totalPoints} pts)
                                    </span>
                                  )}
                                </td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Section 2: Course Contents */}
                <div className="glass-panel" style={{ padding: '2rem' }}>
                  <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', justifyContent: 'space-between', alignItems: isMobile ? 'stretch' : 'center', gap: '1rem', marginBottom: '1.5rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>
                      📝 Sections du Cours / Exercices
                    </h2>
                    <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.5rem' }}>
                      <button onClick={() => handleAddSection('content')} className="btn-outline" style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', justifyContent: 'center' }}>
                        <Plus size={14} /> + Section Théorique
                      </button>
                      <button onClick={() => handleAddSection('exercise')} className="btn-outline" style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', justifyContent: 'center' }}>
                        <Plus size={14} /> + Exercice
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    {sections.map((sec, secIdx) => (
                      <div 
                        key={sec.id} 
                        className={docLanguage === 'ar' ? 'rtl-section' : 'ltr-section'}
                        style={{
                          border: '1px solid var(--border)',
                          borderRadius: '12px',
                          padding: '1.5rem',
                          background: 'rgba(255,255,255,0.02)',
                          position: 'relative'
                        }}
                      >
                        {/* Delete Button & Quick Crop Header */}
                        <div style={{ position: 'absolute', top: '1.25rem', right: '1.25rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenCropperModal(secIdx)}
                            className="btn-outline"
                            style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', color: 'var(--emerald)', borderColor: 'rgba(16,185,129,0.3)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            title="Découper une figure depuis le PDF et l'associer à cette section"
                          >
                            <Crop size={13} /> ✂️ Découper du PDF
                          </button>
                          <button 
                            onClick={() => handleRemoveSection(secIdx)}
                            style={{
                              background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)',
                              border: 'none', borderRadius: '8px', padding: '0.4rem', cursor: 'pointer'
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>

                        {/* Section Title & Score Balance Badge */}
                        <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '1rem', width: '100%', marginBottom: '1.25rem', alignItems: 'flex-start', paddingRight: '150px' }}>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.3rem' }}>
                              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)' }}>Titre du Bloc</label>
                              {sec.type === 'exercise' && (() => {
                                const scoreBalance = validateExercisePoints(sec);
                                return (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    padding: '0.15rem 0.5rem',
                                    borderRadius: 99,
                                    fontSize: '0.7rem',
                                    fontWeight: 800,
                                    background: scoreBalance.isBalanced ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                                    color: scoreBalance.isBalanced ? '#10b981' : '#f59e0b',
                                    border: `1px solid ${scoreBalance.isBalanced ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`
                                  }}>
                                    {scoreBalance.isBalanced ? (
                                      <><CheckCircle size={12} /> {scoreBalance.declaredPoints || scoreBalance.calculatedSum} ن متوازنة</>
                                    ) : (
                                      <><AlertTriangle size={12} /> مجموع الأسئلة: {scoreBalance.calculatedSum} ن / المصرّح به: {scoreBalance.declaredPoints} ن</>
                                    )}
                                  </span>
                                );
                              })()}
                            </div>
                              <input 
                                type="text" 
                                className="input-control" 
                                value={sec.title || ''} 
                                onChange={e => handleUpdateSection(secIdx, 'title', e.target.value)}
                                style={{ fontWeight: 800, fontSize: '1rem', width: '100%' }}
                              />
                            </div>
                            <div style={{ width: isMobile ? '100%' : '150px' }}>
                              <label style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)' }}>Type</label>
                              <select 
                                className="input-control"
                                value={sec.type}
                                onChange={e => handleUpdateSection(secIdx, 'type', e.target.value)}
                                style={{ width: '100%', fontWeight: 700 }}
                              >
                                <option value="content">Théorie (Général)</option>
                                <option value="definition">Définition</option>
                                <option value="property">Propriété</option>
                                <option value="theorem">Théorème</option>
                                <option value="corollary">Corollaire</option>
                                <option value="example">Exemple</option>
                                <option value="remark">Remarque</option>
                                <option value="activity">Activité / Application</option>
                                <option value="exercise">Exercice / Corrigé</option>
                              </select>
                            </div>
                          </div>

                          {/* Section Metadata Grid */}
                          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '80px 100px 1.5fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                            <div>
                              <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>N° Section</label>
                              <input 
                                type="text" 
                                className="input-control" 
                                value={sec.section_number || ''} 
                                onChange={e => handleUpdateSection(secIdx, 'section_number', e.target.value)}
                                placeholder="Ex: 1"
                                style={{ padding: '0.35rem', fontSize: '0.85rem' }}
                              />
                            </div>

                            <div>
                              <label style={{ fontSize: '0.75rem', color: 'var(--amber)', fontWeight: 800 }}>⭐ Points</label>
                              <input 
                                type="text" 
                                className="input-control" 
                                value={sec.points !== undefined && sec.points !== null ? sec.points : ''} 
                                onChange={e => handleUpdateSection(secIdx, 'points', e.target.value)}
                                placeholder="Ex: 3.5"
                                style={{ padding: '0.35rem', fontSize: '0.85rem', borderColor: 'var(--amber)', fontWeight: 800 }}
                              />
                            </div>

                            <div>
                              <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>En-tête de Section Pill (ex: Résumé : Suites Numériques)</label>
                              <input 
                                type="text" 
                                className="input-control" 
                                value={sec.section_header || ''} 
                                onChange={e => handleUpdateSection(secIdx, 'section_header', e.target.value)}
                                placeholder="Laisse vide pour continuer la section précédente"
                                style={{ padding: '0.35rem', fontSize: '0.85rem' }}
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Sous-titre Accent Vert (ex: Définitions-Notations-Vocabulaire)</label>
                              <input 
                                type="text" 
                                className="input-control" 
                                value={sec.accent_text || ''} 
                                onChange={e => handleUpdateSection(secIdx, 'accent_text', e.target.value)}
                                placeholder="Optionnel"
                                style={{ padding: '0.35rem', fontSize: '0.85rem' }}
                              />
                            </div>
                          </div>

                          {/* Type 1: Content Block Editor */}
                          {sec.type !== 'exercise' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--violet)' }}>Éléments de texte</span>
                                <button onClick={() => handleAddItemToContentSection(secIdx)} className="btn-outline" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}>
                                  <Plus size={12} /> Ajouter un point
                                </button>
                              </div>

                              {sec.items?.map((item, itemIdx) => (
                                <div key={itemIdx} style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.75rem', alignItems: isMobile ? 'stretch' : 'flex-start', width: '100%' }}>
                                  <select
                                    className="input-control"
                                    value={item.type}
                                    onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'type', e.target.value)}
                                    style={{ width: isMobile ? '100%' : '150px', flexShrink: 0, padding: '0.4rem' }}
                                  >
                                    <option value="text">Texte Standard</option>
                                    <option value="bullet">Puce (Bullet)</option>
                                    <option value="highlight_box">Formule (Encadré)</option>
                                    <option value="notation_grid">Grille de Notations</option>
                                    <option value="table">Tableau Comparatif</option>
                                    <option value="image">🖼️ Figure / Image (شكل/مبيان)</option>
                                  </select>

                                  {item.type === 'notation_grid' ? (
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'rgba(255,255,255,0.01)', padding: '0.75rem', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <strong style={{ fontSize: '0.8rem' }}>Colonnes de Notations :</strong>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const cols = item.notation_columns || [];
                                            handleUpdateContentItem(secIdx, itemIdx, 'notation_columns', [...cols, { title: '', math_blocks: [''] }]);
                                          }}
                                          className="btn-outline"
                                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                        >
                                          + Ajouter Colonne
                                        </button>
                                      </div>
                                      {item.notation_columns?.map((col, colIdx) => (
                                        <div key={colIdx} style={{ border: '1px solid var(--border)', padding: '0.5rem', borderRadius: '6px', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                          <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            <input
                                              type="text"
                                              className="input-control"
                                              placeholder="Titre de colonne (ex: • Notation fonctionnelle)"
                                              value={col.title || ''}
                                              onChange={e => {
                                                const newCols = item.notation_columns.map((c, ci) => ci === colIdx ? { ...c, title: e.target.value } : c);
                                                handleUpdateContentItem(secIdx, itemIdx, 'notation_columns', newCols);
                                              }}
                                              style={{ flex: 1, padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                                            />
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const newCols = item.notation_columns.filter((_, ci) => ci !== colIdx);
                                                handleUpdateContentItem(secIdx, itemIdx, 'notation_columns', newCols);
                                              }}
                                              style={{ background: 'transparent', color: 'var(--danger)', border: 'none', cursor: 'pointer' }}
                                            >
                                              <Trash2 size={14} />
                                            </button>
                                          </div>
                                          <textarea
                                            className="input-control"
                                            placeholder="Blocs mathématiques (un par ligne, ex: u : E \\rightarrow \\mathbb{R})"
                                            value={col.math_blocks?.join('\n') || ''}
                                            onChange={e => {
                                              const lines = e.target.value.split('\n');
                                              const newCols = item.notation_columns.map((c, ci) => ci === colIdx ? { ...c, math_blocks: lines } : c);
                                              handleUpdateContentItem(secIdx, itemIdx, 'notation_columns', newCols);
                                            }}
                                            rows={2}
                                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                                          />
                                        </div>
                                      ))}
                                    </div>
                                  ) : item.type === 'table' ? (
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'rgba(255,255,255,0.01)', padding: '0.75rem', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                                      <div>
                                        <label style={{ fontSize: '0.75rem', fontWeight: 800 }}>En-têtes du Tableau (séparés par | )</label>
                                        <input
                                          type="text"
                                          className="input-control"
                                          placeholder="ex: Concept | une suite arithmétique | une suite géométrique"
                                          value={item.table_data?.headers?.join(' | ') || ''}
                                          onChange={e => {
                                            const headers = e.target.value.split('|').map(s => s.trim());
                                            const rows = item.table_data?.rows || [[]];
                                            handleUpdateContentItem(secIdx, itemIdx, 'table_data', { headers, rows });
                                          }}
                                          style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                                        />
                                      </div>
                                      <div>
                                        <label style={{ fontSize: '0.75rem', fontWeight: 800 }}>Lignes du Tableau (une ligne par rangée, cellules séparées par | )</label>
                                        <textarea
                                          className="input-control"
                                          placeholder="ex: Définition | U_{n+1} = U_n + r | U_{n+1} = qU_n"
                                          value={item.table_data?.rows?.map(r => r.join(' | ')).join('\n') || ''}
                                          onChange={e => {
                                            const rows = e.target.value.split('\n').map(line => line.split('|').map(s => s.trim()));
                                            const headers = item.table_data?.headers || [];
                                            handleUpdateContentItem(secIdx, itemIdx, 'table_data', { headers, rows });
                                          }}
                                          rows={3}
                                          style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                                        />
                                      </div>
                                    </div>
                                  ) : item.type === 'image' ? (
                                    renderImageItemEditor(item, secIdx, itemIdx)
                                  ) : (
                                    <textarea
                                      className="input-control"
                                      value={item.text || ''}
                                      onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'text', e.target.value)}
                                      placeholder="Entrez le contenu (LaTeX supporté avec $ ... $)"
                                      rows={2}
                                      style={{ flex: 1, padding: '0.4rem' }}
                                    />
                                  )}

                                  <button
                                    onClick={() => handleRemoveItemFromContentSection(secIdx, itemIdx)}
                                    style={{ background: 'transparent', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', marginTop: '0.5rem' }}
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Type 2: Exercise Block Editor */}
                          {sec.type === 'exercise' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                              <div className="input-group">
                                <label>Énoncé de l'Exercice</label>
                                <textarea
                                  className="input-control"
                                  value={sec.content}
                                  onChange={e => handleUpdateSection(secIdx, 'content', e.target.value)}
                                  placeholder="Entrez l'énoncé de l'exercice..."
                                  rows={4}
                                />
                              </div>

                              {/* Sub-items & Attached Images Editor for Exercises */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', border: '1px dashed var(--border)', borderRadius: '8px', padding: '0.75rem', background: 'rgba(255,255,255,0.01)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--violet)' }}>
                                    🖼️ Éléments &amp; Figures de l&apos;exercice
                                  </span>
                                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenCropperModal(secIdx)}
                                      className="btn-outline"
                                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem', color: 'var(--emerald)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                      title="Découper une figure du document PDF et l'insérer dans cet exercice"
                                    >
                                      <Crop size={12} /> ✂️ Découper du PDF
                                    </button>
                                    <button onClick={() => handleAddItemToContentSection(secIdx)} className="btn-outline" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}>
                                      <Plus size={12} /> + Ajouter question / figure
                                    </button>
                                  </div>
                                </div>

                                {sec.items?.map((item, itemIdx) => (
                                  <div key={itemIdx} style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.75rem', alignItems: isMobile ? 'stretch' : 'flex-start', width: '100%' }}>
                                    <select
                                      className="input-control"
                                      value={item.type}
                                      onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'type', e.target.value)}
                                      style={{ width: isMobile ? '100%' : '150px', flexShrink: 0, padding: '0.4rem' }}
                                    >
                                      <option value="text">Texte Standard</option>
                                      <option value="bullet">Puce / Question</option>
                                      <option value="highlight_box">Formule (Encadré)</option>
                                      <option value="table">📊 Tableau (Variations / Valeurs)</option>
                                      <option value="image">🖼️ Figure / Graphique</option>
                                    </select>

                                    {item.type === 'table' ? (
                                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.6rem', background: 'rgba(255,255,255,0.01)', padding: '0.75rem', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                                      <div>
                                        <label style={{ fontSize: '0.75rem', fontWeight: 800 }}>En-têtes du Tableau (séparés par | )</label>
                                        <input
                                          type="text"
                                          className="input-control"
                                          placeholder="ex: x | -\infty | 0 | +\infty"
                                          value={(item.table_data?.headers || item.headers || []).join(' | ')}
                                          onChange={e => {
                                            const headers = e.target.value.split('|').map(s => s.trim());
                                            const rows = item.table_data?.rows || item.rows || [[]];
                                            handleUpdateContentItem(secIdx, itemIdx, 'table_data', { headers, rows });
                                            handleUpdateContentItem(secIdx, itemIdx, 'headers', headers);
                                            handleUpdateContentItem(secIdx, itemIdx, 'rows', rows);
                                          }}
                                          style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                                        />
                                      </div>
                                      <div>
                                        <label style={{ fontSize: '0.75rem', fontWeight: 800 }}>Lignes du Tableau (une ligne par rangée, cellules séparées par | )</label>
                                        <textarea
                                          className="input-control"
                                          placeholder="ex: f'(x) | - | 0 | +&#10;f(x) | +\infty | \searrow -2 | \nearrow +\infty"
                                          value={(item.table_data?.rows || item.rows || []).map(r => Array.isArray(r) ? r.join(' | ') : String(r)).join('\n')}
                                          onChange={e => {
                                            const rows = e.target.value.split('\n').map(line => line.split('|').map(s => s.trim()));
                                            const headers = item.table_data?.headers || item.headers || [];
                                            handleUpdateContentItem(secIdx, itemIdx, 'table_data', { headers, rows });
                                            handleUpdateContentItem(secIdx, itemIdx, 'headers', headers);
                                            handleUpdateContentItem(secIdx, itemIdx, 'rows', rows);
                                          }}
                                          rows={3}
                                          style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                                        />
                                      </div>
                                      <div style={{ marginTop: '0.4rem' }}>
                                        <SmartTableRenderer table={item} />
                                      </div>
                                    </div>
                                  ) : item.type === 'image' ? (
                                      renderImageItemEditor(item, secIdx, itemIdx)
                                    ) : (
                                      <textarea
                                        className="input-control"
                                        value={item.text || ''}
                                        onChange={e => handleUpdateContentItem(secIdx, itemIdx, 'text', e.target.value)}
                                        placeholder="Texte de la question (LaTeX supporté avec $ ... $)"
                                        rows={2}
                                        style={{ flex: 1, padding: '0.4rem' }}
                                      />
                                    )}

                                    <button
                                      onClick={() => handleRemoveItemFromContentSection(secIdx, itemIdx)}
                                      style={{ background: 'transparent', color: 'var(--text-muted)', border: 'none', cursor: 'pointer', marginTop: '0.5rem' }}
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </div>
                                ))}
                              </div>

                              <div className="input-group">
                                <label>Solution Détaillée</label>
                                <textarea
                                  className="input-control"
                                  value={sec.solution}
                                  onChange={e => handleUpdateSection(secIdx, 'solution', e.target.value)}
                                  placeholder="Entrez la correction rédigée..."
                                  rows={6}
                                />
                              </div>

                              {/* Interactive Verification Checks */}
                              <div style={{ marginTop: '0.5rem', borderTop: '1px dashed var(--border)', paddingTop: '1rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                                  <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                                    Champs de vérification interactive (Optionnel - Pour s'entraîner)
                                  </span>
                                  <button onClick={() => handleAddInteractiveAnswer(secIdx)} className="btn-outline" style={{ fontSize: '0.7rem', padding: '0.25rem 0.5rem' }}>
                                    <Plus size={12} /> Ajouter une question interactive
                                  </button>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                  {sec.interactive_answers?.map((ans, ansIdx) => (
                                    <div key={ansIdx} style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '0.75rem', alignItems: isMobile ? 'stretch' : 'center', width: '100%' }}>
                                      <span style={{ fontSize: '0.8rem', fontWeight: 900 }}>Q{ans.question_idx} :</span>
                                      <input
                                        type="text"
                                        className="input-control"
                                        value={ans.label}
                                        onChange={e => handleUpdateInteractiveAnswer(secIdx, ansIdx, 'label', e.target.value)}
                                        placeholder="Libellé (ex: Entrez la valeur de x)"
                                        style={{ flex: 1, width: isMobile ? '100%' : 'auto', padding: '0.4rem' }}
                                      />
                                      <input
                                        type="text"
                                        className="input-control"
                                        value={ans.expected_answer}
                                        onChange={e => handleUpdateInteractiveAnswer(secIdx, ansIdx, 'expected_answer', e.target.value)}
                                        placeholder="Réponse exacte attendue"
                                        style={{ width: isMobile ? '100%' : '180px', padding: '0.4rem' }}
                                      />
                                      <button
                                        onClick={() => handleRemoveInteractiveAnswer(secIdx, ansIdx)}
                                        style={{ background: 'transparent', color: 'var(--text-muted)', border: 'none', cursor: 'pointer' }}
                                      >
                                        <Trash2 size={16} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

          <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '1rem', justifyContent: 'flex-end', marginTop: '1rem', width: '100%' }}>
            <button onClick={() => setPhase(1)} className="btn-outline" style={{ padding: '1rem 2rem', width: isMobile ? '100%' : 'auto', justifyContent: 'center' }} disabled={loading}>
              Retour à l'import
            </button>
            <button onClick={handleSaveLesson} className="btn" style={{ padding: '1rem 2rem', width: isMobile ? '100%' : 'auto', justifyContent: 'center' }} disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="animate-spin" size={18} style={{ marginRight: '0.5rem' }} />
                  Publication en cours...
                </>
              ) : (
                <>
                  <Save size={18} style={{ marginRight: '0.5rem' }} />
                  Publier la fiche interactive
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Interactive PDF & Image Figure Cropper Modal */}
      <PdfFigureCropperModal
        isOpen={isCropperModalOpen}
        onClose={() => setIsCropperModalOpen(false)}
        initialPdfDoc={pdfDocProxy}
        initialFile={uploadFile}
        sections={sections}
        targetSectionIdx={cropModalSecIdx}
        targetItemIdx={cropModalItemIdx}
        onCropComplete={handleCropComplete}
      />
    </div>
  );
}
