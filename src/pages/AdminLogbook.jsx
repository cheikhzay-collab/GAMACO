// src/pages/AdminLogbook.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { 
  Plus, Trash2, Edit, Printer, Calendar, BookOpen, Clock, Tag, AlertCircle,
  User, ArrowLeft, FileText, CheckCircle2, ClipboardList, X, Check, Save, Sparkles,
  Eye, EyeOff, Settings, ListOrdered, RefreshCw, Search, Download, ArrowUpDown
} from 'lucide-react';
import { getAllClasses, updateClass, saveClassLevelProgram, syncLocalClassProgramsToCloud } from '../services/classService';
import { getAllLessons } from '../services/lessonService';
import { getAllExams } from '../services/examService';
import { 
  getLogbookEntries, addLogbookEntry, updateLogbookEntry, deleteLogbookEntry, syncLocalLogbookToCloud
} from '../services/logbookService';
import { 
  getSchoolHolidaysConfig, 
  saveSchoolHolidaysConfig, 
  getTeacherAbsencesConfig, 
  saveTeacherAbsencesConfig, 
  getTeacherScheduleConfig, 
  saveTeacherScheduleConfig, 
  getLogbookStyleConfig, 
  saveLogbookStyleConfig,
  getOfficialMoroccanHolidays
} from '../services/schoolService';
import { renderWithMath } from '../utils/mathRenderer';
import { openLogbookPrintWindow } from '../utils/generateLogbookPDF';
import { openMasterLogbookBookPrintWindow } from '../utils/generateMasterLogbookBookPDF';
import { normalizeLevel, getLevelDisplayName } from '../utils/levelHelpers';
import {
  matchesClassLevel,
  classifyDocumentKind,
  getProgramItemComponent,
  getProgramItemBadge,
  formatPlainSelectTitle,
  getSectionKey,
  getNormalizedLessonSections,
  computeLessonCoverage,
  computeProgramItemStatus,
  getClassProgramKey,
} from '../utils/programHelpers';
import { 
  ORDERED_TIME_SLOTS,
  getMergedDaySessions, 
  mergeConsecutiveEntries, 
  checkTimeOverlap as checkScheduleOverlap,
  parseTimeRange,
  findNextScheduledDate
} from '../utils/scheduleHelpers';
import {
  computeNextSmartCounter,
  extractLastSessionHomework,
  computeLogbookStats,
  filterAndSortLogbookEntries,
  buildLogbookCsvContent,
} from '../utils/logbookAnalytics';

// Standard Curriculum Templates for Moroccan High School levels
const STANDARD_CURRICULA = {
  common_core_arts: [
    { id: 'prog_tcl_01', type: 'course', title: 'التقويم التشخيصي والدعم الاستدراكي', matchKeywords: ['diagnostique', 'تشخيصي'] },
    { id: 'prog_tcl_02', type: 'course', title: 'الحساب العددي والعمليات في المجموعة IR', matchKeywords: ['révision', 'calcul numérique', 'حساب'] },
    { id: 'prog_tcl_03', type: 'exercises', title: 'سلسلة تمارين: الحساب العددي وقوى الأعداد', matchKeywords: ['série', 'exercices', 'تمارين'] },
    { id: 'prog_tcl_04', type: 'course', title: 'الترتيب في IR والمعادلات والمتراجحات من الدرجة الأولى', matchKeywords: ['ordre', 'équations', 'ترتيب'] },
    { id: 'prog_tcl_05', type: 'exercises', title: 'سلسلة تمارين: المعادلات والمتراجحات وحل المسائل', matchKeywords: ['inéquations', 'متراجحات'] },
    { id: 'prog_tcl_06', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_tcl_07', type: 'course', title: 'الإحصاء: الجداول، الترددات والتمثيلات المبيانية', matchKeywords: ['statistique', 'إحصاء'] },
    { id: 'prog_tcl_08', type: 'exercises', title: 'تطبيقات إحصائية ومميزات الموضع والتشتت', matchKeywords: ['statistiques', 'تشتت'] },
    { id: 'prog_tcl_09', type: 'course', title: 'الهندسة الفضائية: المستقيمات والمستويات وحساب الحجوم', matchKeywords: ['géométrie', 'espace', 'هندسة'] },
    { id: 'prog_tcl_10', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir 2', 'فرض 2'] },
    { id: 'prog_tcl_11', type: 'homework', title: 'دعم الحصيلة وتقويم نهاية الأسدس الأول', matchKeywords: ['bilan', 'حصيلة'] }
  ],
  common_core_sci: [
    { id: 'prog_tcs_01', type: 'course', title: 'التقويم التشخيصي والدعم الاستدراكي', matchKeywords: ['diagnostique', 'mise à niveau', 'révision'] },
    { id: 'prog_tcs_02', type: 'course', title: 'مبادئ في الحسابيات في المجموعة IN', matchKeywords: ['arithmétique', 'حسابيات', 'ensemble n'] },
    { id: 'prog_tcs_03', type: 'exercises', title: 'سلسلة تمارين: الحسابيات في IN', matchKeywords: ['série', 'arithmétique', 'notion d\'arithmétiques'] },
    { id: 'prog_tcs_04', type: 'course', title: 'الحساب المتجهي في المستوى', matchKeywords: ['vecteurs', 'متجهي', 'متجهات'] },
    { id: 'prog_tcs_05', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir surveillé n°1', 'فرض 1'] },
    { id: 'prog_tcs_06', type: 'course', title: 'مجموعات الأعداد والحساب العددي في IR', matchKeywords: ['ensembles', 'calcul numérique'] },
    { id: 'prog_tcs_07', type: 'course', title: 'الإسقاط في المستوى', matchKeywords: ['projection', 'إسقاط'] },
    { id: 'prog_tcs_08', type: 'course', title: 'الترتيب في IR ومجالاته', matchKeywords: ['ordre dans r', 'ordre', 'ترتيب'] },
    { id: 'prog_tcs_09', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir surveillé n°2', 'فرض 2'] },
    { id: 'prog_tcs_10', type: 'course', title: 'المستقيم في المستوى والحدوديات والدوال', matchKeywords: ['droite', 'polynômes', 'fonctions'] },
    { id: 'prog_tcs_11', type: 'homework', title: 'الفرض المحروس رقم 3 (الدورة الأولى)', matchKeywords: ['devoir 3', 'فرض 3'] }
  ],
  '1bac_sci': [
    { id: 'prog_1bs_01', type: 'course', title: 'التقويم التشخيصي وأنشطة التذكير', matchKeywords: ['diagnostique', 'révision'] },
    { id: 'prog_1bs_02', type: 'course', title: 'مبادئ في المنطق الرياضي', matchKeywords: ['logique', 'منطق'] },
    { id: 'prog_1bs_03', type: 'course', title: 'عموميات حول الدوال العددية', matchKeywords: ['généralités', 'fonctions', 'دوال'] },
    { id: 'prog_1bs_04', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_1bs_05', type: 'course', title: 'المتتاليات العددية', matchKeywords: ['suites', 'متتاليات'] },
    { id: 'prog_1bs_06', type: 'course', title: 'المرجح في المستوى', matchKeywords: ['barycentre', 'مرجح'] },
    { id: 'prog_1bs_07', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir 2', 'فرض 2'] },
    { id: 'prog_1bs_08', type: 'course', title: 'الجداء السلمي وتطبيقاته والحساب المثلثي', matchKeywords: ['produit scalaire', 'trigonométrie'] },
    { id: 'prog_1bs_09', type: 'homework', title: 'الفرض المحروس رقم 3 (الدورة الأولى)', matchKeywords: ['devoir 3', 'فرض 3'] }
  ],
  '1bac_sm': [
    { id: 'prog_1bsm_01', type: 'course', title: 'مبادئ في المنطق الرياضي', matchKeywords: ['logique', 'منطق'] },
    { id: 'prog_1bsm_02', type: 'course', title: 'المجموعات والتطبيقات', matchKeywords: ['ensembles', 'applications', 'مجموعات'] },
    { id: 'prog_1bsm_03', type: 'course', title: 'عموميات حول الدوال العددية', matchKeywords: ['généralités', 'fonctions', 'دوال'] },
    { id: 'prog_1bsm_04', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_1bsm_05', type: 'course', title: 'المرجح في المستوى والجداء السلمي', matchKeywords: ['barycentre', 'produit scalaire', 'مرجح'] },
    { id: 'prog_1bsm_06', type: 'course', title: 'الحساب المثلثي والمتتاليات العددية', matchKeywords: ['trigonométrie', 'suites', 'متتاليات'] },
    { id: 'prog_1bsm_07', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir 2', 'فرض 2'] },
    { id: 'prog_1bsm_08', type: 'course', title: 'النهايات والاشتقاق والحسابيات في Z', matchKeywords: ['limites', 'dérivation', 'arithmétique'] },
    { id: 'prog_1bsm_09', type: 'homework', title: 'الفرض المحروس رقم 3 (الدورة الأولى)', matchKeywords: ['devoir 3', 'فرض 3'] }
  ],
  '1bac_arts': [
    { id: 'prog_1ba_01', type: 'course', title: 'مبادئ في المنطق والحساب العددي', matchKeywords: ['logique', 'calcul', 'منطق'] },
    { id: 'prog_1ba_02', type: 'course', title: 'التعداد والمعادلات والمتراجحات', matchKeywords: ['dénombrement', 'équations', 'تعداد'] },
    { id: 'prog_1ba_03', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_1ba_04', type: 'course', title: 'المتتاليات العددية', matchKeywords: ['suites', 'متتاليات'] },
    { id: 'prog_1ba_05', type: 'course', title: 'عموميات حول الدوال والنهايات', matchKeywords: ['fonctions', 'limites', 'دوال'] },
    { id: 'prog_1ba_06', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir 2', 'فرض 2'] }
  ],
  '2bac_pc_svt': [
    { id: 'prog_2b_01', type: 'course', title: 'التقويم التشخيصي والتذكير بالمكتسبات', matchKeywords: ['diagnostique', 'révision', 'mise à niveau'] },
    { id: 'prog_2b_02', type: 'course', title: 'الاتصال والنهايات', matchKeywords: ['continuité', 'limites', 'اتصال', 'نهايات'] },
    { id: 'prog_2b_03', type: 'exercises', title: 'سلسلة تمارين: الاتصال وحساب النهايات', matchKeywords: ['série', 'continuité', 'limites'] },
    { id: 'prog_2b_04', type: 'course', title: 'المتتاليات العددية', matchKeywords: ['suites', 'متتاليات'] },
    { id: 'prog_2b_05', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir surveillé n° 1', 'فرض 1'] },
    { id: 'prog_2b_06', type: 'course', title: 'الاشتقاق ودراسة الدوال والفروع اللانهائية', matchKeywords: ['dérivation', 'اشتقاق', 'branches infinies'] },
    { id: 'prog_2b_07', type: 'course', title: 'الدوال اللوغاريتمية (Ln)', matchKeywords: ['logarithme', 'ln', 'لوغاريتم'] },
    { id: 'prog_2b_08', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir surveillé n° 2', 'فرض 2'] },
    { id: 'prog_2b_09', type: 'course', title: 'الأعداد العقدية (الجزء الأول)', matchKeywords: ['complexes', 'عقدية'] },
    { id: 'prog_2b_10', type: 'course', title: 'الدوال الأسية (Exp)', matchKeywords: ['exponentielle', 'exp', 'أسية'] },
    { id: 'prog_2b_11', type: 'homework', title: 'الفرض المحروس رقم 3 (الدورة الأولى)', matchKeywords: ['devoir 3', 'فرض 3'] }
  ],
  '2bac_sm': [
    { id: 'prog_2bsm_01', type: 'course', title: 'التقويم التشخيصي والمكتسبات السابقة', matchKeywords: ['diagnostique', 'révision'] },
    { id: 'prog_2bsm_02', type: 'course', title: 'الاتصال وحساب النهايات', matchKeywords: ['continuité', 'limites'] },
    { id: 'prog_2bsm_03', type: 'course', title: 'المتتاليات العددية', matchKeywords: ['suites', 'متتاليات'] },
    { id: 'prog_2bsm_04', type: 'homework', title: 'الفرض المحروس رقم 1', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_2bsm_05', type: 'course', title: 'الاشتقاق ودراسة الدوال', matchKeywords: ['dérivation', 'fonctions'] },
    { id: 'prog_2bsm_06', type: 'course', title: 'الدوال الأسية واللوغاريتمية', matchKeywords: ['exponentielle', 'logarithme'] },
    { id: 'prog_2bsm_07', type: 'homework', title: 'الفرض المحروس رقم 2', matchKeywords: ['devoir 2', 'فرض 2'] },
    { id: 'prog_2bsm_08', type: 'course', title: 'الحسابيات في Z', matchKeywords: ['arithmétique', 'حسابيات'] },
    { id: 'prog_2bsm_09', type: 'homework', title: 'الفرض المحروس رقم 3', matchKeywords: ['devoir 3', 'فرض 3'] }
  ],
  '2bac_arts': [
    { id: 'prog_2ba_01', type: 'course', title: 'المتتاليات العددية', matchKeywords: ['suites', 'متتاليات'] },
    { id: 'prog_2ba_02', type: 'course', title: 'نهاية دالة عددية والاستمرارية', matchKeywords: ['limites', 'continuité', 'نهايات'] },
    { id: 'prog_2ba_03', type: 'homework', title: 'الفرض المحروس رقم 1 (الدورة الأولى)', matchKeywords: ['devoir 1', 'فرض 1'] },
    { id: 'prog_2ba_04', type: 'course', title: 'الاشتقاق ودراسة الدوال واللوغاريتم', matchKeywords: ['dérivation', 'logarithme', 'اشتقاق'] },
    { id: 'prog_2ba_05', type: 'course', title: 'الدوال الأسية والتعداد والاحتمالات', matchKeywords: ['exponentielle', 'probabilités', 'احتمالات'] },
    { id: 'prog_2ba_06', type: 'homework', title: 'الفرض المحروس رقم 2 (الدورة الأولى)', matchKeywords: ['devoir 2', 'فرض 2'] }
  ]
};



// Convert **bold** markdown to React strong elements
const parseBold = (text) => {
  if (!text || !text.includes('**')) return text;
  const parts = text.split(/\*\*/);
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} style={{ fontWeight: 800 }}>{part}</strong> : part
  );
};


const SYSTEM_LEVELS = [
  { id: 'common_core_sci', label: 'Tronc Commun Scientifique' },
  { id: 'common_core_arts', label: 'Tronc Commun Lettres' },
  { id: '1bac_sci', label: '1ère Année Bac Sciences' },
  { id: '1bac_sm', label: '1ère Année Bac Sciences Mathématiques' },
  { id: '1bac_arts', label: '1ère Année Bac Lettres' },
  { id: '2bac_pc_svt', label: '2ème Année Bac PC / SVT' },
  { id: '2bac_sm', label: '2ème Année Bac Sciences Math' },
  { id: '2bac_arts', label: '2ème Année Bac Lettres' }
];

const WEEKDAYS_MAP = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi'
};

const CLASS_COLORS = [
  '#0f4c81', // Classic Navy Blue (like in the photo)
  '#065f46', // Dark Emerald Green
  '#7c2d12', // Dark Amber Rust
  '#4c1d95', // Deep Purple
  '#1e3a8a', // Dark Royal Blue
  '#831843', // Deep Rose/Magenta
  '#0369a1'  // Ocean Blue
];

const getClassColor = (cls) => {
  if (!cls) return '#0f4c81';
  let hash = 0;
  for (let i = 0; i < cls.name.length; i++) {
    hash = cls.name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const idx = Math.abs(hash) % CLASS_COLORS.length;
  return CLASS_COLORS[idx];
};

const getShortLevelLabel = (levelId) => {
  if (levelId === 'common_core_sci') return 'TCS';
  if (levelId === 'common_core_arts') return 'TCL';
  if (levelId === '1bac_sci') return '1Bac';
  if (levelId === '1bac_sm') return '1Bac SM';
  if (levelId === '1bac_arts') return '1Bac Lettres';
  if (levelId === '2bac_pc_svt') return '2Bac';
  if (levelId === '2bac_sm') return '2Bac SM';
  if (levelId === '2bac_arts') return '2Bac Lettres';
  return levelId || '';
};

const getAcademicYearDates = (date = new Date()) => {
  const currentYear = date.getFullYear();
  const currentMonth = date.getMonth() + 1; // 1-indexed
  let startYear, endYear;
  if (currentMonth >= 9) { // September to December
    startYear = currentYear;
    endYear = currentYear + 1;
  } else { // January to August
    startYear = currentYear - 1;
    endYear = currentYear;
  }
  const startDate = new Date(`${startYear}-09-01T00:00:00`);
  const endDate = new Date(`${endYear}-08-31T23:59:59`);
  const label = `${startYear}/${endYear}`;
  return { startDate, endDate, label };
};

const getAcademicYearMonths = () => {
  const today = new Date();
  const currentAcademicYear = getAcademicYearDates(today);
  const start = currentAcademicYear.startDate;
  const end = new Date(Math.min(today.getTime(), currentAcademicYear.endDate.getTime()));

  const months = [];
  let current = new Date(start.getFullYear(), start.getMonth(), 1);

  const monthNamesAr = [
    'يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو', 
    'يوليوز', 'غشت', 'شتمبر', 'أكتوبر', 'نونبر', 'دجنبر'
  ];

  while (current <= end) {
    const year = current.getFullYear();
    const monthIndex = current.getMonth();
    const month = monthIndex + 1; // 1-indexed
    const formatted = `${year}-${String(month).padStart(2, '0')}`;
    
    const dateLabel = current.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const capitalizedLabel = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);
    const labelAr = `${monthNamesAr[monthIndex]} ${year}`;

    months.push({
      value: formatted,
      labelFr: capitalizedLabel,
      labelAr: labelAr
    });
    
    current.setMonth(current.getMonth() + 1);
  }
  
  return months.reverse();
};

const parseLocalDate = (dateStr, isEnd = false) => {
  if (!dateStr) return new Date(NaN);
  const [year, month, day] = dateStr.split('-').map(Number);
  const hour = isEnd ? 23 : 0;
  const minute = isEnd ? 59 : 0;
  const second = isEnd ? 59 : 0;
  const ms = isEnd ? 999 : 0;
  return new Date(year, month - 1, day, hour, minute, second, ms);
};

const formatLocalDate = (date = new Date()) => {
  if (!date || isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const isTimeOverlapping = (slotTime, entryTime) => {
  if (!entryTime || !slotTime) return false;
  const slotNums = slotTime.match(/\d+/g)?.map(Number) || [];
  const entryHours = entryTime.split('-').map(t => {
    const hrMatch = t.match(/(\d+)(?::\d+)?/);
    return hrMatch ? parseInt(hrMatch[1], 10) : null;
  }).filter(h => h !== null);
  
  if (slotNums.length >= 2 && entryHours.length >= 2) {
    const [sStart, sEnd] = slotNums;
    const [eStart, eEnd] = entryHours;
    return Math.max(sStart, eStart) < Math.min(sEnd, eEnd);
  }
  const slotStartStr = slotNums[0]?.toString().padStart(2, '0') || '';
  return entryTime.includes(slotStartStr) || entryTime.includes(slotNums[0]?.toString() || '');
};

const getSelectedComponents = (compString) => {
  if (!compString || typeof compString !== 'string') return [];
  return compString.split(/\s*[\+&]\s*/).map(s => s.trim());
};

const getTranslatedComponent = (comp, isAr) => {
  if (!comp) return '';
  const map = {
    'Cours': isAr ? 'درس' : 'Cours',
    'Exercices': isAr ? 'تمارين' : 'Exercices',
    'Contrôle': isAr ? 'فرض' : 'Contrôle',
    'Activité': isAr ? 'نشاط' : 'Activité'
  };
  return comp.split(/\s*\+\s*/).map(c => map[c] || c).join(isAr ? ' + ' : ' + ');
};

const checkTimeOverlap = (t1, t2) => {
  if (!t1 || !t2) return false;
  const getRange = (t) => {
    const nums = t.match(/\d+/g)?.map(Number) || [];
    if (nums.length >= 2) {
      const parts = t.split('-').map(p => {
        const matches = p.match(/(\d+)(?::(\d+))?/);
        if (matches) {
          const h = parseInt(matches[1], 10);
          const m = matches[2] ? parseInt(matches[2], 10) / 60 : 0;
          return h + m;
        }
        return null;
      }).filter(x => x !== null);
      if (parts.length >= 2) return [parts[0], parts[1]];
    }
    const first = nums[0];
    const last = nums[nums.length - 2] || nums[nums.length - 1];
    return [first, last];
  };

  const range1 = getRange(t1);
  const range2 = getRange(t2);

  if (range1 && range2) {
    const [start1, end1] = range1;
    const [start2, end2] = range2;
    return Math.max(start1, start2) < Math.min(end1, end2);
  }
  return false;
};

/**
 * Merges actual recorded entries with official school holidays and teacher absences.
 * Each holiday appears cleanly in its chronological position with standard banner styling.
 */
const buildCombinedEntries = (rawEntries = [], holidaysList = [], absencesList = [], currentClass) => {
  if (!currentClass) return [];
  const yearDates = getAcademicYearDates();
  const isAr = currentClass.language === 'ar' || 
               currentClass.isArabic || 
               (currentClass.name && currentClass.name.includes('عرب')) ||
               (currentClass.level && currentClass.level.includes('arts'));

  // 1. Filter manual entries to current academic year
  const actualFiltered = (rawEntries || []).filter(e => {
    if (!e || !e.date) return false;
    const d = parseLocalDate(e.date);
    return !isNaN(d.getTime()) && d >= yearDates.startDate && d <= yearDates.endDate;
  });

  // Automatically merge any two consecutive sessions on the same day for the same class into a unified 2-hour session
  const mergedActual = mergeConsecutiveEntries(actualFiltered);

  // Calculate effective date cutoff:
  // Holidays & absences should NOT be inserted into the logbook table in advance.
  // They only appear once their date has arrived/passed in reality (or preceding an already recorded session).
  const todayStr = formatLocalDate(new Date());
  let maxEntryDate = '';
  for (const e of mergedActual) {
    if (e.date && e.date > maxEntryDate) {
      maxEntryDate = e.date;
    }
  }
  const effectiveCutoff = todayStr > maxEntryDate ? todayStr : maxEntryDate;

  // 2. Generate unified official holiday entries
  const holidayEntries = (holidaysList || []).map(h => {
    if (!h || !h.startDate || !h.endDate) return null;
    const isSingleDay = h.startDate === h.endDate;

    const hStart = parseLocalDate(h.startDate);
    const hEnd = parseLocalDate(h.endDate, true);
    if (hEnd < yearDates.startDate || hStart > yearDates.endDate) return null;

    // Do not insert future holidays until their date has actually arrived/passed
    if (h.startDate > effectiveCutoff) return null;

    const dateDisplay = isSingleDay 
      ? h.startDate 
      : (isAr ? `من ${h.startDate} إلى ${h.endDate}` : `Du ${h.startDate} au ${h.endDate}`);

    const bannerText = isAr 
      ? `=== عطلة مدرسية: ${h.label} ===` 
      : `=== Vacances scolaires : ${h.label} ===`;

    return {
      id: `holiday-${h.id || h.startDate}`,
      classId: currentClass.id,
      date: h.startDate,
      displayDate: dateDisplay,
      endDate: h.endDate,
      time: '—',
      component: isAr ? 'عطلة مدرسية' : 'Vacances scolaires',
      subject: currentClass.subject || (isAr ? 'الرياضيات' : 'Mathématiques'),
      customContent: bannerText,
      holidayLabel: h.label,
      isHeaderSéance: true,
      isHolidayEntry: true
    };
  }).filter(Boolean);

  // 3. Generate teacher absence entries
  const absenceEntries = (absencesList || []).map(a => {
    if (!a || !a.startDate || !a.endDate) return null;
    const isSingleDay = a.startDate === a.endDate;
    const aStart = parseLocalDate(a.startDate);
    const aEnd = parseLocalDate(a.endDate, true);
    if (aEnd < yearDates.startDate || aStart > yearDates.endDate) return null;

    // Do not insert future absences until their date has actually arrived/passed
    if (a.startDate > effectiveCutoff) return null;

    const dateDisplay = isSingleDay 
      ? a.startDate 
      : (isAr ? `من ${a.startDate} إلى ${a.endDate}` : `Du ${a.startDate} au ${a.endDate}`);

    const bannerText = isAr 
      ? `=== رخصة/غياب: ${a.type} ===\nالسبب: ${a.reason || 'غير محدد'}` 
      : `=== Absence/Congé : ${a.type} ===\nMotif : ${a.reason || 'non spécifié'}`;

    return {
      id: `absence-${a.id || a.startDate}`,
      classId: currentClass.id,
      date: a.startDate,
      displayDate: dateDisplay,
      endDate: a.endDate,
      time: '—',
      component: isAr ? 'رخصة/غياب' : 'Absence/Congé',
      subject: currentClass.subject || (isAr ? 'الرياضيات' : 'Mathématiques'),
      customContent: bannerText,
      isHeaderSéance: true,
      isAbsenceEntry: true
    };
  }).filter(Boolean);

  // 4. Combine and sort chronologically by date
  return [...mergedActual, ...holidayEntries, ...absenceEntries].sort((a, b) => {
    const dComp = (a.date || '').localeCompare(b.date || '');
    if (dComp !== 0) return dComp;
    if (a.isHolidayEntry) return -1;
    if (b.isHolidayEntry) return 1;
    return (a.time || '').localeCompare(b.time || '');
  });
};

export default function AdminLogbook() {
  const { profName, profAcademy, profSchool } = useAuth();
  
  // State
  const [classes, setClasses] = useState([]);
  const [selectedClass, setSelectedClass] = useState(null);
  const [allLogbookEntries, setAllLogbookEntries] = useState([]);
  const [isSyncingDb, setIsSyncingDb] = useState(false);
  const [manualLanguage, setManualLanguage] = useState(null); // null = auto, 'ar', 'fr'
  const [showHoraireCol, setShowHoraireCol] = useState(() => {
    try { return localStorage.getItem('logbook_show_horaire') !== 'false'; } catch { return true; }
  });
  const [showComposantCol, setShowComposantCol] = useState(() => {
    try { return localStorage.getItem('logbook_show_composant') !== 'false'; } catch { return true; }
  });

  const persistColumnPrefsToDb = (nextHoraire, nextComposant) => {
    saveLogbookStyleConfig({
      arFont,
      frFont,
      fontSize: baseFontSize,
      lineHeight: gridLineHeight,
      colorInk,
      colorChapter,
      colorAxis,
      colorExercise,
      showHoraireCol: nextHoraire,
      showComposantCol: nextComposant
    }).catch(() => {});
  };

  const toggleHoraireCol = () => {
    setShowHoraireCol(prev => {
      const next = !prev;
      try { localStorage.setItem('logbook_show_horaire', String(next)); } catch {}
      persistColumnPrefsToDb(next, showComposantCol);
      return next;
    });
  };
  const toggleComposantCol = () => {
    setShowComposantCol(prev => {
      const next = !prev;
      try { localStorage.setItem('logbook_show_composant', String(next)); } catch {}
      persistColumnPrefsToDb(showHoraireCol, next);
      return next;
    });
  };
  const visibleLogbookColCount = 4 + (showHoraireCol ? 1 : 0) + (showComposantCol ? 1 : 0);
  const activityColWidth = `${52 + (showHoraireCol ? 0 : 12) + (showComposantCol ? 0 : 12)}%`;

  // Automatic RTL / Arabic mode detection with manual override option
  const isArMode = useMemo(() => {
    if (manualLanguage) return manualLanguage === 'ar';
    if (!selectedClass) return false;
    const lang = String(selectedClass.language || selectedClass.lang || selectedClass.option || '').toLowerCase();
    if (lang === 'ar' || lang === 'arabic' || lang === 'arabe' || lang.includes('عرب')) return true;
    if (selectedClass.isArabic || selectedClass.isAr) return true;
    const name = String(selectedClass.name || '').toLowerCase();
    if (name.includes('عرب') || name.includes('عام') || name.includes('(ar)') || name.includes(' ar')) return true;
    const level = String(selectedClass.level || '').toLowerCase();
    if (level.includes('arts') || level.includes('lettres') || level.includes('آداب')) return true;
    return false;
  }, [selectedClass, manualLanguage]);
  const [entries, setEntries] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [levelLessons, setLevelLessons] = useState([]);
  const [activeSessionSuggestion, setActiveSessionSuggestion] = useState(null);
  const [missingSessions, setMissingSessions] = useState([]);
  const [missingDaysFilter, setMissingDaysFilter] = useState('30days');

  // Timetable and calendar configurations state
  const [schedule, setSchedule] = useState({});
  const [holidays, setHolidays] = useState([]);
  const [absences, setAbsences] = useState([]);
  
  // Style states
  const [arFont, setArFont] = useState('UKIJ Merdane');
  const [frFont, setFrFont] = useState('Outfit');
  const [baseFontSize, setBaseFontSize] = useState('0.8rem');
  const [gridLineHeight, setGridLineHeight] = useState(20);
  const [colorInk, setColorInk] = useState('#334155');
  const [colorChapter, setColorChapter] = useState('#0f172a');
  const [colorAxis, setColorAxis] = useState('#2563eb');
  const [colorExercise, setColorExercise] = useState('#d97706');

  // Control settings modal open & tabs
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('timetable'); // 'timetable' | 'holidays' | 'absences' | 'style'

  // Temp states for unsaved modal changes
  const [tempSchedule, setTempSchedule] = useState({});
  const [tempHolidays, setTempHolidays] = useState([]);
  const [tempAbsences, setTempAbsences] = useState([]);
  const [tempArFont, setTempArFont] = useState('UKIJ Merdane');
  const [tempFrFont, setTempFrFont] = useState('Outfit');
  const [tempBaseFontSize, setTempBaseFontSize] = useState('0.8rem');
  const [tempGridLineHeight, setTempGridLineHeight] = useState(20);
  const [tempColorInk, setTempColorInk] = useState('#334155');
  const [tempColorChapter, setTempColorChapter] = useState('#0f172a');
  const [tempColorAxis, setTempColorAxis] = useState('#2563eb');
  const [tempColorExercise, setTempColorExercise] = useState('#d97706');

  // Temp forms for adding holiday/absence
  const [holidayLabel, setHolidayLabel] = useState('');
  const [holidayStart, setHolidayStart] = useState('');
  const [holidayEnd, setHolidayEnd] = useState('');

  const [absenceType, setAbsenceType] = useState('Maladie');
  const [absenceReason, setAbsenceReason] = useState('');
  const [absenceStart, setAbsenceStart] = useState('');
  const [absenceEnd, setAbsenceEnd] = useState('');

  const handleTempScheduleChange = (slotKey, field, value) => {
    setTempSchedule(prev => ({
      ...prev,
      [slotKey]: {
        ...(prev[slotKey] || {}),
        [field]: value
      }
    }));
  };

  const handleAddHoliday = () => {
    if (!holidayLabel || !holidayStart || !holidayEnd) return;
    const newHol = {
      id: `hol-${Date.now()}`,
      label: holidayLabel,
      startDate: holidayStart,
      endDate: holidayEnd
    };
    setTempHolidays([...tempHolidays, newHol]);
    setHolidayLabel('');
    setHolidayStart('');
    setHolidayEnd('');
  };

  const handleAddAbsence = () => {
    if (!absenceStart || !absenceEnd) return;
    const newAbs = {
      id: `abs-${Date.now()}`,
      type: absenceType,
      reason: absenceReason,
      startDate: absenceStart,
      endDate: absenceEnd
    };
    setTempAbsences([...tempAbsences, newAbs]);
    setAbsenceReason('');
    setAbsenceStart('');
    setAbsenceEnd('');
  };

  const handleSaveSettings = async () => {
    try {
      localStorage.setItem('teacher_schedule_current', JSON.stringify(tempSchedule));
      setSchedule(tempSchedule);

      localStorage.setItem('school_holidays', JSON.stringify(tempHolidays));
      setHolidays(tempHolidays);

      localStorage.setItem('teacher_absences', JSON.stringify(tempAbsences));
      setAbsences(tempAbsences);

      localStorage.setItem('logbook_ar_font', tempArFont);
      setArFont(tempArFont);
      
      localStorage.setItem('logbook_fr_font', tempFrFont);
      setFrFont(tempFrFont);
      
      localStorage.setItem('logbook_font_size', tempBaseFontSize);
      setBaseFontSize(tempBaseFontSize);
      
      localStorage.setItem('logbook_line_height', String(tempGridLineHeight));
      setGridLineHeight(tempGridLineHeight);
      
      localStorage.setItem('logbook_color_ink', tempColorInk);
      setColorInk(tempColorInk);
      
      localStorage.setItem('logbook_color_chapter', tempColorChapter);
      setColorChapter(tempColorChapter);
      
      localStorage.setItem('logbook_color_axis', tempColorAxis);
      setColorAxis(tempColorAxis);
      
      localStorage.setItem('logbook_color_exercise', tempColorExercise);
      setColorExercise(tempColorExercise);

      // Persist to Cloud Database (MySQL /api/config)
      const results = await Promise.allSettled([
        saveTeacherScheduleConfig(tempSchedule),
        saveSchoolHolidaysConfig(tempHolidays),
        saveTeacherAbsencesConfig(tempAbsences),
        saveLogbookStyleConfig({
          arFont: tempArFont,
          frFont: tempFrFont,
          fontSize: tempBaseFontSize,
          lineHeight: tempGridLineHeight,
          colorInk: tempColorInk,
          colorChapter: tempColorChapter,
          colorAxis: tempColorAxis,
          colorExercise: tempColorExercise,
          showHoraireCol,
          showComposantCol
        })
      ]);

      const rejected = results.find(r => r.status === 'rejected');
      if (rejected) {
        throw rejected.reason || new Error('Échec de sauvegarde dans MySQL');
      }

      setSettingsModalOpen(false);
      setSuccess(isArMode ? 'تم تحديث الإعدادات والجدول بنجاح وحفظها في قاعدة البيانات!' : 'Paramètres enregistrés avec succès dans la base de données MySQL !');
      setTimeout(() => setSuccess(''), 3000);
      
      scanMissingSessions();
    } catch (e) {
      console.error("Error saving settings:", e);
      setError(e?.message || (isArMode ? 'حدث خطأ أثناء حفظ الإعدادات.' : 'Erreur lors de l\'enregistrement des paramètres.'));
      setTimeout(() => setError(''), 4500);
    }
  };

  const displayMissingSessions = useMemo(() => {
    let filtered = missingSessions;
    
    if (selectedClass) {
      filtered = filtered.filter(s => s.class && s.class.id === selectedClass.id);
    }
    
    if (missingDaysFilter === '30days') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(today.getDate() - 30);
      thirtyDaysAgo.setHours(0, 0, 0, 0);
      
      filtered = filtered.filter(s => {
        const sessionDate = parseLocalDate(s.date);
        return sessionDate >= thirtyDaysAgo && sessionDate <= today;
      });
    } else {
      filtered = filtered.filter(s => s.date.startsWith(missingDaysFilter));
    }
    
    return filtered;
  }, [missingSessions, selectedClass, missingDaysFilter]);
  const [missingPanelOpen, setMissingPanelOpen] = useState(false);
  const [programDrawerOpen, setProgramDrawerOpen] = useState(false);
  const [previewSections, setPreviewSections] = useState({});

  const getLessonCoverage = (targetLessonId, excludeEntryId = null, targetProgramItemId = null, customEntries = null) => {
    return computeLessonCoverage({
      entries: customEntries || entries,
      classId: selectedClass?.id || null,
      lessonId: targetLessonId,
      programItemId: targetProgramItemId,
      excludeEntryId,
    });
  };

  const toggleSectionPreview = (sectionId) => {
    setPreviewSections(prev => ({
      ...prev,
      [sectionId]: !prev[sectionId]
    }));
  };

  const getSectionContentString = (s) => {
    if (!s) return '';
    if (s.content) {
      return s.content;
    }
    if (s.items && s.items.length > 0) {
      return s.items.map(item => item.text || '').filter(t => t.trim() !== '').join('\n');
    }
    return '';
  };

  const insertAtCursor = (rawSnippet, { asNewLine = false } = {}) => {
    const snippet = String(rawSnippet || '');
    if (!snippet) return;
    const el = contentTextareaRef.current;

    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      setFormData(prev => {
        const cur = prev.customContent || '';
        let toInsert = snippet;
        if (asNewLine && start > 0 && cur[start - 1] !== '\n') {
          toInsert = `\n${snippet}`;
        }
        const before = cur.slice(0, start);
        const after = cur.slice(end);
        const spacer = (!asNewLine && after && !after.startsWith(' ') && !after.startsWith('\n') && !toInsert.endsWith(' ')) ? ' ' : '';
        const needsLeadingSpace = (!asNewLine && before && !before.endsWith(' ') && !before.endsWith('\n') && !toInsert.startsWith(' ')) ? ' ' : '';
        const fullInsert = `${needsLeadingSpace}${toInsert}${spacer}`;
        const nextVal = `${before}${fullInsert}${after}`;
        const nextCaret = before.length + fullInsert.length;

        requestAnimationFrame(() => {
          if (contentTextareaRef.current) {
            contentTextareaRef.current.focus();
            contentTextareaRef.current.setSelectionRange(nextCaret, nextCaret);
          }
        });
        return { ...prev, customContent: nextVal };
      });
      setHasManualContentEdit(true);
      return;
    }

    setFormData(prev => {
      const cur = prev.customContent || '';
      if (asNewLine) {
        const nextVal = cur.trim() === '' ? snippet : (cur.endsWith('\n') ? `${cur}${snippet}` : `${cur}\n${snippet}`);
        return { ...prev, customContent: nextVal };
      }
      const nextVal = (cur === '' || cur.endsWith(' ') || cur.endsWith('\n')) ? `${cur}${snippet} ` : `${cur} ${snippet} `;
      return { ...prev, customContent: nextVal };
    });
    setHasManualContentEdit(true);
  };

  const insertTextToContent = (text, asBullet = false) => {
    if (!text || !text.trim()) return;
    const cleanText = text.replace(/\*\*/g, '').trim();
    const formatted = asBullet ? `• ${cleanText}` : cleanText;
    insertAtCursor(formatted, { asNewLine: true });
  };

  const insertSectionContent = (s, mode = 'full', secKey = null) => {
    const rawTitle = (s.title || '').replace(/\*\*/g, '').trim();
    const resolvedKey = secKey || (s._secKey ? String(s._secKey) : (s.id ? String(s.id) : null));
    if (mode === 'title') {
      insertTextToContent(rawTitle, true);
      setFormData(prev => ({
        ...prev,
        selectedSections: prev.selectedSections.includes(s.title)
          ? prev.selectedSections
          : [...prev.selectedSections, s.title],
        selectedSectionIds: resolvedKey
          ? ((prev.selectedSectionIds || []).includes(resolvedKey)
              ? prev.selectedSectionIds
              : [...(prev.selectedSectionIds || []), resolvedKey])
          : (prev.selectedSectionIds || [])
      }));
      return;
    }

    const contentToInsert = getSectionContentString(s);
    const textToInsert = contentToInsert || rawTitle;
    if (!textToInsert) return;
    
    setFormData(prev => {
      let currentContent = prev.customContent || '';
      if (currentContent.trim() === '') {
        currentContent = textToInsert;
      } else {
        currentContent = currentContent.endsWith('\n') 
          ? `${currentContent}${textToInsert}` 
          : `${currentContent}\n${textToInsert}`;
      }
      
      // Check the checkbox if not checked
      const nextSections = prev.selectedSections.includes(s.title)
        ? prev.selectedSections
        : [...prev.selectedSections, s.title];
      const prevIds = prev.selectedSectionIds || [];
      const nextSectionIds = resolvedKey
        ? (prevIds.includes(resolvedKey) ? prevIds : [...prevIds, resolvedKey])
        : prevIds;

      return {
        ...prev,
        selectedSections: nextSections,
        selectedSectionIds: nextSectionIds,
        customContent: currentContent
      };
    });
  };
  
  // Form modal state
  const contentTextareaRef = useRef(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalEditorTab, setModalEditorTab] = useState('edit'); // 'edit' | 'preview'
  const [isProgramOnlyMode, setIsProgramOnlyMode] = useState(true);
  const [editingEntry, setEditingEntry] = useState(null); // null for new entry
  const [modalError, setModalError] = useState('');
  const [hasManualContentEdit, setHasManualContentEdit] = useState(false);
  const [showCoveredSections, setShowCoveredSections] = useState(false);
  const [formData, setFormData] = useState({
    date: formatLocalDate(),
    time: '08:00 - 10:00',
    component: 'Cours',
    subject: 'Mathématiques',
    lessonId: '',
    selectedSections: [],
    selectedSectionIds: [],
    customContent: '',
    isHeaderSéance: false
  });

  // Table search, filters, and sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState('all'); // 'all' | 'S1' | 'S2' | 'YYYY-MM'
  const [componentFilter, setComponentFilter] = useState('all'); // 'all' | 'Cours' | 'Exercices' | 'Contrôle'
  const [sortOrder, setSortOrder] = useState('asc'); // 'asc' | 'desc'
  
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const handleCloseModal = () => {
    if (hasManualContentEdit && (formData.customContent || '').trim().length > 0) {
      const msg = isArMode
        ? 'لديك تعديلات غير محفوظة في محتوى الحصة. هل تريد الإغلاق وتجاهل التغييرات؟'
        : 'Vous avez des modifications non enregistrées. Voulez-vous fermer sans enregistrer ?';
      if (!window.confirm(msg)) return;
    }
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);
    setModalOpen(false);
  };

  const logbookStats = useMemo(() => {
    return computeLogbookStats({ entries, classObj: selectedClass, lessons, isArMode });
  }, [entries, selectedClass, lessons, isArMode]);

  const displayedEntries = useMemo(() => {
    return filterAndSortLogbookEntries(entries, {
      searchQuery,
      periodFilter,
      componentFilter,
      sortOrder,
    });
  }, [entries, searchQuery, periodFilter, componentFilter, sortOrder]);

  const liveOverlapWarning = useMemo(() => {
    if (!modalOpen || !selectedClass || !formData.date || !formData.time) return false;
    const allList = Array.isArray(allLogbookEntries) ? allLogbookEntries : [];
    const editedIds = new Set(
      editingEntry
        ? (Array.isArray(editingEntry.originalEntryIds) && editingEntry.originalEntryIds.length > 0
            ? editingEntry.originalEntryIds
            : [editingEntry.id])
        : []
    );
    return allList.some(entry => {
      if (!entry || entry.classId !== selectedClass.id || entry.date !== formData.date) return false;
      if (editedIds.has(entry.id)) return false;
      return checkTimeOverlap(entry.time, formData.time);
    });
  }, [modalOpen, selectedClass, formData.date, formData.time, allLogbookEntries, editingEntry]);

  const lastSessionHomework = useMemo(() => {
    if (!modalOpen || !selectedClass || editingEntry) return null;
    return extractLastSessionHomework({
      entries,
      classId: selectedClass.id,
      excludeEntryId: editingEntry?.id || null,
    });
  }, [modalOpen, selectedClass, entries, editingEntry]);

  const handleExportCsv = () => {
    if (!selectedClass) return;
    const csv = buildLogbookCsvContent(entries, selectedClass.name, isArMode);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cahier-textes-${selectedClass.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleMarkMissingSessionExcused = async (session) => {
    if (!session?.class) return;
    const cls = classes.find(c => c.id === session.class.id) || session.class;
    const clsIsAr = Boolean(cls.language === 'ar' || cls.isArabic || (cls.level && cls.level.includes('arts')));
    const defaultReason = clsIsAr ? 'حصة ملغاة / غياب التلاميذ' : 'Séance non assurée (absence élèves / activité)';
    const reason = window.prompt(
      clsIsAr
        ? `توثيق سبب عدم إنجاز حصة ${cls.name} (${session.date} • ${session.time}):`
        : `Motif de non-tenue de la séance ${cls.name} (${session.date} • ${session.time}) :`,
      defaultReason
    );
    if (reason === null) return;

    const cleanReason = reason.trim() || defaultReason;
    const payload = {
      classId: cls.id,
      date: session.date,
      time: session.time,
      component: 'Activité',
      subject: cls.subject || (clsIsAr ? 'الرياضيات' : 'Mathématiques'),
      lessonId: '',
      selectedProgramItemId: null,
      selectedSections: [],
      selectedSectionIds: [],
      customContent: clsIsAr
        ? `=== حصة غير منجزة ===\n• السبب : ${cleanReason}`
        : `=== SÉANCE NON ASSURÉE ===\n• Motif : ${cleanReason}`,
      isHeaderSéance: true,
      activities: [cleanReason],
    };

    try {
      await addLogbookEntry(payload);
      const freshAll = await getLogbookEntries();
      setAllLogbookEntries(freshAll || []);
      if (selectedClass?.id === cls.id) {
        const data = (freshAll || []).filter(e => e.classId === cls.id);
        setEntries(buildCombinedEntries(data, holidays, absences, cls));
      }
      setSuccess(isArMode ? 'تم توثيق الحصة وإزالتها من قائمة التأخر.' : 'Séance justifiée et retirée des retards.');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err?.message || (isArMode ? 'تعذر حفظ المبرر.' : 'Erreur lors de l\'enregistrement.'));
      setTimeout(() => setError(''), 4000);
    }
  };

  // Manual / Initial full MySQL sync for both Logbook and Class Programs
  const handleManualCloudSync = async (silent = false) => {
    setIsSyncingDb(true);
    try {
      const [lbRes, clsRes] = await Promise.all([
        syncLocalLogbookToCloud(),
        syncLocalClassProgramsToCloud()
      ]);

      if (Array.isArray(lbRes?.entries)) {
        setAllLogbookEntries(lbRes.entries);
      }
      if (Array.isArray(clsRes?.classes)) {
        setClasses(clsRes.classes);
        setSelectedClass(prev => {
          if (!prev) return prev;
          return clsRes.classes.find(c => c.id === prev.id) || prev;
        });
      }

      if (selectedClass && Array.isArray(lbRes?.entries)) {
        const clsEntries = lbRes.entries.filter(e => e.classId === selectedClass.id);
        setEntries(buildCombinedEntries(clsEntries, holidays, absences, selectedClass));
      }

      if (!silent) {
        const uploadedNote = lbRes?.uploaded > 0
          ? (isArMode ? ` (تم رفع ${lbRes.uploaded} حصة محلية إلى قاعدة البيانات)` : ` (${lbRes.uploaded} séance(s) locale(s) migrée(s) vers MySQL)`)
          : '';
        setSuccess(
          (isArMode
            ? `تمت مزامنة دفتر النصوص (${lbRes?.total || 0} حصة) وبرامج الأقسام مع قاعدة البيانات بنجاح`
            : `Cahier de textes (${lbRes?.total || 0} séances) et programmes des classes synchronisés avec MySQL`) + uploadedNote
        );
        setTimeout(() => setSuccess(''), 4000);
      }
    } catch (err) {
      console.error('[AdminLogbook] Manual DB sync error:', err);
      if (!silent) {
        setError(err?.message || (isArMode ? 'تعذرت المزامنة مع قاعدة البيانات.' : 'Erreur de synchronisation avec MySQL.'));
        setTimeout(() => setError(''), 4500);
      }
    } finally {
      setIsSyncingDb(false);
    }
  };

  // Load classes, logbook entries, lessons, and exams on mount directly from MySQL
  useEffect(() => {
    const initData = async () => {
      try {
        const [cls, allEntries] = await Promise.all([
          getAllClasses({ forceRefresh: true }),
          getLogbookEntries()
        ]);
        setClasses(cls || []);
        setAllLogbookEntries(allEntries || []);
        
        const lsns = await getAllLessons({ forceRefresh: true });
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

        setLessons([...(lsns || []), ...mappedExams]);
      } catch (err) {
        console.error("Error loading data:", err);
      }
    };
    initData();
  }, []);

  // Initialize configurations from local cache and sync with Cloud DB on mount
  useEffect(() => {
    try {
      const sched = localStorage.getItem('teacher_schedule_current');
      if (sched) setSchedule(JSON.parse(sched));
      
      const hols = localStorage.getItem('school_holidays');
      if (hols) setHolidays(JSON.parse(hols));
      
      const abs = localStorage.getItem('teacher_absences');
      if (abs) setAbsences(JSON.parse(abs));
      
      setArFont(localStorage.getItem('logbook_ar_font') || 'UKIJ Merdane');
      setFrFont(localStorage.getItem('logbook_fr_font') || 'Outfit');
      setBaseFontSize(localStorage.getItem('logbook_font_size') || '0.8rem');
      setGridLineHeight(parseInt(localStorage.getItem('logbook_line_height') || '20', 10));
      setColorInk(localStorage.getItem('logbook_color_ink') || '#334155');
      setColorChapter(localStorage.getItem('logbook_color_chapter') || '#0f172a');
      setColorAxis(localStorage.getItem('logbook_color_axis') || '#2563eb');
      setColorExercise(localStorage.getItem('logbook_color_exercise') || '#d97706');
    } catch (e) {
      console.error("Error loading schedule settings from cache:", e);
    }

    // Fetch latest data from Cloud Database (Supabase)
    const syncFromCloud = async () => {
      try {
        const [cloudSched, cloudHols, cloudAbs, cloudStyle] = await Promise.all([
          getTeacherScheduleConfig({ forceRefresh: true }),
          getSchoolHolidaysConfig({ forceRefresh: true }),
          getTeacherAbsencesConfig({ forceRefresh: true }),
          getLogbookStyleConfig({ forceRefresh: true })
        ]);

        if (cloudSched && typeof cloudSched === 'object' && Object.keys(cloudSched).length > 0) {
          setSchedule(cloudSched);
        }
        if (Array.isArray(cloudHols) && cloudHols.length > 0) {
          setHolidays(cloudHols);
        }
        if (Array.isArray(cloudAbs) && cloudAbs.length > 0) {
          setAbsences(cloudAbs);
        }
        if (cloudStyle && typeof cloudStyle === 'object') {
          if (cloudStyle.arFont) setArFont(cloudStyle.arFont);
          if (cloudStyle.frFont) setFrFont(cloudStyle.frFont);
          if (cloudStyle.fontSize) setBaseFontSize(cloudStyle.fontSize);
          if (cloudStyle.lineHeight) setGridLineHeight(cloudStyle.lineHeight);
          if (cloudStyle.colorInk) setColorInk(cloudStyle.colorInk);
          if (cloudStyle.colorChapter) setColorChapter(cloudStyle.colorChapter);
          if (cloudStyle.colorAxis) setColorAxis(cloudStyle.colorAxis);
          if (cloudStyle.colorExercise) setColorExercise(cloudStyle.colorExercise);
          if (typeof cloudStyle.showHoraireCol === 'boolean') {
            setShowHoraireCol(cloudStyle.showHoraireCol);
            try { localStorage.setItem('logbook_show_horaire', String(cloudStyle.showHoraireCol)); } catch {}
          }
          if (typeof cloudStyle.showComposantCol === 'boolean') {
            setShowComposantCol(cloudStyle.showComposantCol);
            try { localStorage.setItem('logbook_show_composant', String(cloudStyle.showComposantCol)); } catch {}
          }
        }
      } catch (err) {
        console.warn('[AdminLogbook] Cloud config fetch warning:', err);
      }
    };
    syncFromCloud();
  }, []);

  // Sync temp states when settings modal opens
  useEffect(() => {
    if (settingsModalOpen) {
      setTempSchedule({ ...schedule });
      setTempHolidays([...holidays]);
      setTempAbsences([...absences]);
      setTempArFont(arFont);
      setTempFrFont(frFont);
      setTempBaseFontSize(baseFontSize);
      setTempGridLineHeight(gridLineHeight);
      setTempColorInk(colorInk);
      setTempColorChapter(colorChapter);
      setTempColorAxis(colorAxis);
      setTempColorExercise(colorExercise);
    }
  }, [settingsModalOpen, schedule, holidays, absences, arFont, frFont, baseFontSize, gridLineHeight, colorInk, colorChapter, colorAxis, colorExercise]);

  // Auto-detect current session from schedule
  useEffect(() => {
    const checkActiveSession = () => {
      const now = new Date();
      const dayNum = now.getDay(); // 0 is Sunday, 1 is Monday, etc.
      const dayName = WEEKDAYS_MAP[dayNum];
      if (!dayName) return; // Sunday

      const currentHour = now.getHours();
      const daySessions = getMergedDaySessions(dayName, schedule, classes);
      const activeSession = daySessions.find(s => {
        const r = parseTimeRange(s.time);
        if (!r) return false;
        return currentHour >= r.start && currentHour < r.end;
      });

      if (activeSession && activeSession.class) {
        setActiveSessionSuggestion({
          class: activeSession.class,
          time: activeSession.displayTime.replace(/:00/g, 'h').replace('-', ' - '),
          rawSlot: activeSession.displayTime,
          displayTime: activeSession.displayTime,
          room: activeSession.room || '—',
          day: dayName,
          isDoubleHour: activeSession.isDoubleHour
        });
      } else {
        setActiveSessionSuggestion(null);
      }
    };

    if (classes.length > 0) {
      checkActiveSession();
    }
  }, [classes, schedule]);

  // Scan for missing sessions using MySQL-backed logbook entries
  const scanMissingSessions = () => {
    if (!schedule || Object.keys(schedule).length === 0) {
      setMissingSessions([]);
      return;
    }

    const allEntries = Array.isArray(allLogbookEntries) ? allLogbookEntries : [];

    const list = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const checkAcademicYear = getAcademicYearDates(today);

    if (missingDaysFilter === '30days') {
      // Scan last 30 calendar days
      for (let i = 1; i <= 30; i++) {
        const scanDate = new Date();
        scanDate.setDate(today.getDate() - i);
        scanDate.setHours(0, 0, 0, 0);

        // Exclude outside academic year
        if (scanDate < checkAcademicYear.startDate || scanDate > checkAcademicYear.endDate) {
          continue;
        }

        // Exclude Sunday
        const dayNum = scanDate.getDay();
        if (dayNum === 0) continue;

        const dayName = WEEKDAYS_MAP[dayNum];
        if (!dayName) continue;

        const dateStr = formatLocalDate(scanDate);

        // Exclude Holidays
        const isHoliday = holidays.some(h => {
          if (!h.startDate || !h.endDate) return false;
          return dateStr >= h.startDate && dateStr <= h.endDate;
        });
        if (isHoliday) continue;

        // Exclude Teacher Absences
        const isAbsent = absences.some(a => {
          if (!a.startDate || !a.endDate) return false;
          return dateStr >= a.startDate && dateStr <= a.endDate;
        });
        if (isAbsent) continue;

        // Find merged schedule sessions for this day
        const daySessions = getMergedDaySessions(dayName, schedule, classes);

        daySessions.forEach(session => {
          if (!session.class) return;

          const hasEntry = allEntries.some(e => {
            if (e.classId !== session.class.id) return false;
            if (e.date !== dateStr) return false;
            return checkTimeOverlap(session.displayTime, e.time);
          });

          if (!hasEntry) {
            list.push({
              id: `${dateStr}-${session.slotKey}`,
              date: dateStr,
              dayName,
              time: session.displayTime,
              class: session.class,
              room: session.room || '—',
              isDoubleHour: session.isDoubleHour
            });
          }
        });
      }
    } else {
      // Scan specific month (YYYY-MM)
      const [yearStr, monthStr] = missingDaysFilter.split('-');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10) - 1; // 0-indexed month

      // Get number of days in this month
      const numDays = new Date(year, month + 1, 0).getDate();

      for (let d = 1; d <= numDays; d++) {
        const scanDate = new Date(year, month, d);
        scanDate.setHours(0, 0, 0, 0);

        // Do not scan future dates
        if (scanDate > today) continue;

        // Exclude outside academic year
        if (scanDate < checkAcademicYear.startDate || scanDate > checkAcademicYear.endDate) {
          continue;
        }

        // Exclude Sunday
        const dayNum = scanDate.getDay();
        if (dayNum === 0) continue;

        const dayName = WEEKDAYS_MAP[dayNum];
        if (!dayName) continue;

        const dateStr = formatLocalDate(scanDate);

        // Exclude Holidays
        const isHoliday = holidays.some(h => {
          if (!h.startDate || !h.endDate) return false;
          return dateStr >= h.startDate && dateStr <= h.endDate;
        });
        if (isHoliday) continue;

        // Exclude Teacher Absences
        const isAbsent = absences.some(a => {
          if (!a.startDate || !a.endDate) return false;
          return dateStr >= a.startDate && dateStr <= a.endDate;
        });
        if (isAbsent) continue;

        // Find merged schedule sessions for this day
        const daySessions = getMergedDaySessions(dayName, schedule, classes);

        daySessions.forEach(session => {
          if (!session.class) return;

          const hasEntry = allEntries.some(e => {
            if (e.classId !== session.class.id) return false;
            if (e.date !== dateStr) return false;
            return checkTimeOverlap(session.displayTime, e.time);
          });

          if (!hasEntry) {
            list.push({
              id: `${dateStr}-${session.slotKey}`,
              date: dateStr,
              dayName,
              time: session.displayTime,
              class: session.class,
              room: session.room || '—',
              isDoubleHour: session.isDoubleHour
            });
          }
        });
      }
    }

    list.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
    setMissingSessions(list);
  };

  // Trigger scan when entries, classes, schedule, holidays, absences, or month filter change
  useEffect(() => {
    if (classes.length > 0) {
      scanMissingSessions();
    }
  }, [classes, entries, allLogbookEntries, schedule, holidays, absences, missingDaysFilter]);

  // Load entries when selected class changes or when holidays/absences update
  useEffect(() => {
    if (selectedClass) {
      const loadEntries = async () => {
        const data = await getLogbookEntries(selectedClass.id);
        const combined = buildCombinedEntries(data || [], holidays, absences, selectedClass);
        setEntries(combined);
      };
      loadEntries();
      
      const filtered = lessons.filter(l => matchesClassLevel(l, selectedClass));
      setLevelLessons(filtered);
    } else {
      setEntries([]);
      setLevelLessons([]);
    }
  }, [selectedClass, lessons, schedule, holidays, absences]);

  // Handle lesson select in form: load sections for checkbox selection
  const handleLessonChange = (val) => {
    if (
      hasManualContentEdit &&
      formData.customContent &&
      formData.customContent.trim().length > 0 &&
      val !== (formData.selectedProgramItemId ? `prog_item_${formData.selectedProgramItemId}` : formData.lessonId)
    ) {
      const confirmMsg = isArMode
        ? 'لقد عدّلت نص الحصة يدوياً. هل تريد استبداله بمحتوى العنصر الجديد؟'
        : 'Vous avez modifié manuellement le contenu. Remplacer par le nouvel élément du programme ?';
      if (!window.confirm(confirmMsg)) return;
    }
    setHasManualContentEdit(false);
    setShowCoveredSections(false);

    if (val.startsWith('prog_item_') || val.startsWith('custom_prog_')) {
      const itemId = val.replace('prog_item_', '').replace('custom_prog_', '');
      const progItem = selectedClass?.program?.find(item => item.id === itemId);
      if (progItem) {
        const lesson = progItem.lessonId ? lessons.find(l => String(l.id) === String(progItem.lessonId)) : null;
        const comp = getProgramItemComponent(progItem, lesson);

        let customContent = '';
        let isHeader = false;
        let suggestedSections = [];
        let suggestedSectionIds = [];

        if (progItem.lessonId && lesson) {
          const coverage = getLessonCoverage(progItem.lessonId, editingEntry?.id || null, progItem.id);
          const allSections = getNormalizedLessonSections(lesson);
          const uncovered = allSections
            .map((s, idx) => ({ ...s, _origIdx: idx, _secKey: getSectionKey(s, idx) }))
            .filter(s => !coverage.isSectionCovered(s, s._origIdx));
          if (uncovered.length > 0) {
            const cleanSec = String(uncovered[0].title || '').replace(/\*\*/g, '').trim();
            suggestedSections = [uncovered[0].title];
            suggestedSectionIds = [uncovered[0]._secKey];
            customContent = `• ${cleanSec}`;
            if (uncovered.length === allSections.length) {
              isHeader = true;
              customContent = `=== ${formatPlainSelectTitle(lesson.title).toUpperCase()} ===\n` + customContent;
            }
          } else {
            isHeader = true;
            customContent = `=== ${formatPlainSelectTitle(lesson?.title || progItem.title).toUpperCase()} ===\n`;
          }
        } else {
          isHeader = true;
          customContent = `=== ${formatPlainSelectTitle(progItem.title).toUpperCase()} ===\n`;
        }

        setFormData(prev => ({
          ...prev,
          lessonId: progItem.lessonId || '',
          selectedProgramItemId: itemId,
          selectedSections: suggestedSections,
          selectedSectionIds: suggestedSectionIds,
          customContent: customContent,
          component: comp,
          isHeaderSéance: isHeader
        }));
      }
    } else {
      const fallbackLesson = val ? lessons.find(l => String(l.id) === String(val)) : null;
      const fallbackKind = fallbackLesson ? classifyDocumentKind(fallbackLesson) : 'course';
      const fallbackComp = (fallbackKind === 'devoir_prime' || fallbackKind === 'homework' || fallbackKind === 'national' || fallbackKind === 'concours')
        ? 'Contrôle'
        : (fallbackKind === 'exercises' ? 'Exercices' : 'Cours');
      setFormData(prev => ({
        ...prev,
        lessonId: val,
        selectedProgramItemId: '',
        selectedSections: [],
        selectedSectionIds: [],
        component: val ? fallbackComp : prev.component
      }));
    }
  };

  // Toggle section checkbox selection incrementally
  const handleToggleSection = (sectionTitle, sectionKey = null) => {
    setFormData(prev => {
      const prevIds = prev.selectedSectionIds || [];
      const key = sectionKey ? String(sectionKey) : `axe::${sectionTitle}`;
      const isSelected = prevIds.includes(key) || (prevIds.length === 0 && prev.selectedSections.includes(sectionTitle));

      const nextSectionIds = isSelected
        ? prevIds.filter(k => k !== key)
        : Array.from(new Set([...prevIds, key]));

      let titleStillNeeded = false;
      if (isSelected && prev.lessonId) {
        const lsn = lessons.find(l => l.id === prev.lessonId);
        const secs = lsn?.content?.sections || [];
        titleStillNeeded = secs.some((sec, i) => nextSectionIds.includes(getSectionKey(sec, i)) && sec.title === sectionTitle);
      }

      const nextSections = isSelected
        ? (titleStillNeeded ? prev.selectedSections : prev.selectedSections.filter(s => s !== sectionTitle))
        : (prev.selectedSections.includes(sectionTitle) ? prev.selectedSections : [...prev.selectedSections, sectionTitle]);
      
      let currentContent = prev.customContent || '';
      const cleanTitle = sectionTitle.replace(/\*\*/g, '').trim();
      const escapedRaw = sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedClean = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      
      if (isSelected) {
        // Unchecked: remove the bullet point line for this section (raw or clean)
        const regexRaw = new RegExp(`^\\s*•\\s*${escapedRaw}\\s*\\n?`, 'm');
        const regexClean = new RegExp(`^\\s*•\\s*${escapedClean}\\s*\\n?`, 'm');
        currentContent = currentContent.replace(regexRaw, '').replace(regexClean, '');
      } else {
        // Checked: append the bullet point
        const line = `• ${cleanTitle}`;
        if (currentContent.trim() === '') {
          currentContent = line;
        } else {
          currentContent = currentContent.endsWith('\n') 
            ? `${currentContent}${line}` 
            : `${currentContent}\n${line}`;
        }
      }
      
      return {
        ...prev,
        selectedSections: nextSections,
        selectedSectionIds: nextSectionIds,
        customContent: currentContent
      };
    });
  };

  const handleSelectAllVisibleSections = (sectionsList) => {
    if (!sectionsList || sectionsList.length === 0) return;
    setFormData(prev => {
      const currentSelectedTitles = new Set(prev.selectedSections);
      const currentSelectedIds = new Set(prev.selectedSectionIds || []);
      let content = prev.customContent || '';
      
      sectionsList.forEach((s, idx) => {
        const secKey = s._secKey || getSectionKey(s, idx);
        if (!currentSelectedIds.has(secKey)) {
          currentSelectedIds.add(secKey);
          currentSelectedTitles.add(s.title);
          const cleanTitle = (s.title || '').replace(/\*\*/g, '').trim();
          const line = `• ${cleanTitle}`;
          if (content.trim() === '') {
            content = line;
          } else {
            content = content.endsWith('\n') ? `${content}${line}` : `${content}\n${line}`;
          }
        }
      });
      
      return {
        ...prev,
        selectedSections: Array.from(currentSelectedTitles),
        selectedSectionIds: Array.from(currentSelectedIds),
        customContent: content
      };
    });
  };

  const handleDeselectAllVisibleSections = (sectionsList) => {
    if (!sectionsList || sectionsList.length === 0) return;
    setFormData(prev => {
      const idsToRemove = new Set(sectionsList.map((s, idx) => s._secKey || getSectionKey(s, idx)));
      const titlesToRemove = new Set(sectionsList.map(s => s.title));
      let content = prev.customContent || '';
      
      sectionsList.forEach(s => {
        const cleanTitle = (s.title || '').replace(/\*\*/g, '').trim();
        const escapedRaw = s.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escapedClean = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        content = content.replace(new RegExp(`^\\s*•\\s*${escapedRaw}\\s*\\n?`, 'm'), '');
        content = content.replace(new RegExp(`^\\s*•\\s*${escapedClean}\\s*\\n?`, 'm'), '');
      });
      
      return {
        ...prev,
        selectedSections: prev.selectedSections.filter(t => !titlesToRemove.has(t)),
        selectedSectionIds: (prev.selectedSectionIds || []).filter(id => !idsToRemove.has(id)),
        customContent: content
      };
    });
  };

  const toggleComponent = (compName) => {
    setFormData(prev => {
      const currentList = getSelectedComponents(prev.component);
      let nextList;
      if (currentList.includes(compName)) {
        nextList = currentList.filter(c => c !== compName);
      } else {
        nextList = [...currentList, compName];
      }
      if (nextList.length === 0) {
        nextList = [compName];
      }
      return { ...prev, component: nextList.join(' + ') };
    });
  };

  // Get scheduled slots for a given date from timetable
  const getScheduledSlotsForDate = (dateStr, clsOrId) => {
    const clsId = typeof clsOrId === 'object' ? clsOrId?.id : clsOrId;
    const clsName = typeof clsOrId === 'object' ? clsOrId?.name : (classes.find(c => c.id === clsId)?.name || selectedClass?.name);
    if (!dateStr || (!clsId && !clsName) || !schedule) return [];
    const parts = dateStr.split('-');
    if (parts.length !== 3) return [];
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const dayNum = d.getDay();
    const dayName = WEEKDAYS_MAP[dayNum];
    if (!dayName) return [];
    const daySessions = getMergedDaySessions(dayName, schedule, classes);
    return daySessions.filter(s => (clsId && s.class?.id === clsId) || (clsName && s.class?.name === clsName));
  };

  const scheduledSlotsForDate = useMemo(() => {
    return getScheduledSlotsForDate(formData.date, selectedClass);
  }, [formData.date, selectedClass, schedule, classes]);

  // Advance to next scheduled teaching session date (respects weekly timetable, holidays, and absences)
  const getNextSessionDate = (currentDateStr, classObj = selectedClass) => {
    return findNextScheduledDate({
      fromDateStr: currentDateStr,
      classObj,
      schedule,
      classes,
      holidays,
      absences
    });
  };

  // Smart tag insertion with continuous auto-counting across sessions and cursor insertion
  const handleSmartTagInsert = (tagType) => {
    const baseOpts = {
      entries,
      classId: selectedClass?.id || null,
      lessonId: formData.lessonId || null,
      selectedProgramItemId: formData.selectedProgramItemId || null,
      currentContent: formData.customContent || '',
    };

    let insertStr = '';
    if (tagType === 'exercise') {
      const nextNum = computeNextSmartCounter({ ...baseOpts, tagType: 'exercise' });
      insertStr = isArMode ? `• تمرين ${nextNum} : ` : `• Exercice ${nextNum} : `;
    } else if (tagType === 'application') {
      const nextNum = computeNextSmartCounter({ ...baseOpts, tagType: 'application' });
      insertStr = isArMode ? `• تطبيق ${nextNum} : ` : `• Application ${nextNum} : `;
    } else if (tagType === 'activity') {
      const nextNum = computeNextSmartCounter({ ...baseOpts, tagType: 'activity' });
      insertStr = isArMode ? `• نشاط ${nextNum} : ` : `• Activité ${nextNum} : `;
    } else if (tagType === 'homework') {
      insertStr = isArMode ? `• **واجب منزلي :** تمرين ... ص ...` : `• **Travail à faire :** Exercice ... page ...`;
    } else if (tagType === 'definition') {
      insertStr = isArMode ? `• **تعريف :** ` : `• **Définition :** `;
    } else if (tagType === 'property') {
      insertStr = isArMode ? `• **خاصية :** ` : `• **Propriété :** `;
    } else if (tagType === 'theorem') {
      insertStr = isArMode ? `• **مبرهنة :** ` : `• **Théorème :** `;
    } else if (tagType === 'remark') {
      insertStr = isArMode ? `• **ملاحظة :** ` : `• **Remarque :** `;
    } else if (tagType === 'example') {
      insertStr = isArMode ? `• **مثال :** ` : `• **Exemple :** `;
    } else if (tagType === 'correction') {
      insertStr = isArMode ? `• **تصحيح :** ` : `• **Correction :** `;
    } else if (tagType === 'synthesis') {
      insertStr = isArMode ? `• **خلاصة :** ` : `• **Synthèse :** `;
    } else if (tagType === 'title') {
      insertStr = isArMode ? `• عنوان : ` : `• Titre : `;
    } else if (tagType === 'axe') {
      insertStr = isArMode ? `• محور : ` : `• Axe : `;
    }

    insertAtCursor(insertStr, { asNewLine: true });
  };

  // Math shortcuts inserter (at textarea cursor position)
  const handleInsertMathSnippet = (snippet) => {
    insertAtCursor(snippet, { asNewLine: false });
  };

  // Quick session templates
  const handleApplyTemplate = (templateType) => {
    if (formData.customContent && formData.customContent.trim().length > 0) {
      const confirmMsg = isArMode 
        ? 'هل ترغب في استبدال الأنشطة الحالية بالنموذج المختار؟' 
        : 'Voulez-vous remplacer les activités actuelles par ce modèle ?';
      if (!window.confirm(confirmMsg)) return;
    }

    if (templateType === 'controle') {
      setFormData(prev => ({
        ...prev,
        component: 'Contrôle',
        isHeaderSéance: true,
        customContent: isArMode 
          ? `=== فرض محروس رقم 1 ===\n• إنجاز الفرض المحروس رقم 1 للأسدس الأول\n• مدة الإنجاز : ساعتان (2h)`
          : `=== CONTRÔLE SURVEILLÉ N°1 ===\n• Passation du contrôle surveillé N°1 du 1er semestre\n• Durée : 2 heures`
      }));
    } else if (templateType === 'correction') {
      setFormData(prev => ({
        ...prev,
        component: 'Exercices',
        isHeaderSéance: false,
        customContent: isArMode
          ? `• **تصحيح مفصل للفرض المحروس**\n• معالجة الأخطاء الشائعة والدعم الفردي وتوزيع أوراق التحرير`
          : `• **Correction détaillée du contrôle surveillé**\n• Remédiation des erreurs fréquentes et bilan des acquis`
      }));
    } else if (templateType === 'cours_concept') {
      setFormData(prev => ({
        ...prev,
        component: 'Cours',
        isHeaderSéance: false,
        customContent: isArMode
          ? `• نشاط تمهيدي لبناء المفهوم\n• **تعريف :** \n• **خاصية :** \n• تطبيق 01 : `
          : `• Activité préparatoire et introduction de la notion\n• **Définition :** \n• **Propriété :** \n• Application 01 : `
      }));
    } else if (templateType === 'exercices_synthese') {
      setFormData(prev => ({
        ...prev,
        component: 'Exercices',
        isHeaderSéance: false,
        customContent: isArMode
          ? `• تمرين 01 : \n• تمرين 02 : \n• **واجب منزلي :** تمرين ... ص ...`
          : `• Exercice 01 : \n• Exercice 02 : \n• **Travail à faire :** Exercice ... page ...`
      }));
    }
  };

  // Get status details of a specific program item
  const getProgramItemStatus = (item) => {
    return computeProgramItemStatus(item, {
      lessons,
      entries,
      classId: selectedClass?.id || null,
      isArMode,
    });
  };

  // Auto-generate standard Moroccan curriculum program for the selected class
  const handleAutoGenerateProgram = async () => {
    if (!selectedClass) return;
    const normLevel = normalizeLevel(selectedClass.level);
    const template = STANDARD_CURRICULA[normLevel] || STANDARD_CURRICULA['common_core_arts'];
    
    // Match each item strictly with available levelLessons, preferring matching document kind
    const generated = template.map(t => {
      const keywordMatches = levelLessons.filter(l => {
        const title = (l.title || '').toLowerCase();
        return t.matchKeywords.some(kw => title.includes(kw.toLowerCase()));
      });
      const exactKindMatch = keywordMatches.find(l => {
        const kind = classifyDocumentKind(l);
        if (t.type === 'homework') return kind === 'homework' || kind === 'devoir_prime';
        return kind === t.type;
      });
      const foundLesson = exactKindMatch || keywordMatches[0] || null;
      const foundKind = foundLesson ? classifyDocumentKind(foundLesson) : t.type;
      return {
        id: t.id + '_' + Date.now().toString(36),
        type: foundKind === 'devoir_prime' ? 'homework' : foundKind,
        docType: foundKind,
        title: isArMode ? t.title : (foundLesson?.title || t.title),
        lessonId: foundLesson ? foundLesson.id : null
      };
    });

    try {
      await saveClassLevelProgram(selectedClass, generated);
      const targetKey = getClassProgramKey(selectedClass);
      const updatedCls = { ...selectedClass, program: generated };
      setSelectedClass(updatedCls);
      setClasses(prev => prev.map(c => (
        (targetKey && getClassProgramKey(c) === targetKey) || c.id === selectedClass.id
          ? { ...c, program: generated }
          : c
      )));
      setSuccess(isArMode ? 'تم توليد برنامج المستوى بنجاح وربطه بدفتر النصوص لجميع أقسام هذا المستوى!' : 'Programme du niveau généré avec succès et lié au cahier de textes !');
      setTimeout(() => setSuccess(''), 3500);
    } catch (err) {
      console.error(err);
      setError(err?.message || (isArMode ? 'حدث خطأ أثناء توليد البرنامج وحفظه في قاعدة البيانات.' : 'Erreur lors de la génération du programme.'));
      setTimeout(() => setError(''), 5000);
    }
  };

  // Get the first uncompleted planned item in the program
  const getNextPlannedItem = (clsOverride = selectedClass, entriesOverride = entries) => {
    if (!clsOverride || !clsOverride.program || clsOverride.program.length === 0) return null;

    for (const item of clsOverride.program) {
      const status = computeProgramItemStatus(item, {
        lessons,
        entries: entriesOverride,
        classId: clsOverride.id || null,
        isArMode,
      });
      if (status.isDone) continue;

      if (item.lessonId) {
        const lesson = lessons.find(l => String(l.id) === String(item.lessonId)) || null;
        if (!lesson) return item;
        const sections = getNormalizedLessonSections(lesson);
        const coverage = computeLessonCoverage({
          entries: entriesOverride,
          classId: clsOverride.id || null,
          lessonId: item.lessonId,
          programItemId: item.id,
        });
        const uncoveredSections = sections.filter((sec, idx) => !coverage.isSectionCovered(sec, idx));
        return {
          ...item,
          lesson,
          uncoveredSections,
        };
      }
      return item;
    }
    return null; // All completed
  };

  // Intelligently compute the suggested continuation item based on the previous recorded session
  const getContinuationSuggestion = (clsOverride = selectedClass, entriesOverride = entries) => {
    if (!clsOverride || !clsOverride.program || clsOverride.program.length === 0) return null;

    // 1. Find the last recorded session for this class
    const actualEntries = (entriesOverride || [])
      .filter(e => !e.isHolidayEntry && !e.isAbsenceEntry && e.date)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));

    const lastEntry = actualEntries.length > 0 ? actualEntries[actualEntries.length - 1] : null;

    if (!lastEntry) {
      // First session ever: suggest the first planned item in the program
      const firstPlanned = getNextPlannedItem(clsOverride, entriesOverride);
      const firstProgItem = firstPlanned || clsOverride.program[0];
      if (!firstProgItem) return null;

      let firstSec = null;
      let firstLesson = null;
      if (firstProgItem.lessonId) {
        firstLesson = lessons.find(l => String(l.id) === String(firstProgItem.lessonId));
        firstSec = getNormalizedLessonSections(firstLesson)[0];
      }

      const todayFirst = formatLocalDate();
      const firstSlots = getScheduledSlotsForDate(todayFirst, clsOverride);
      const firstSuggestedTime = firstSlots.length > 0 ? firstSlots[0].displayTime : '08:00 - 10:00';

      return {
        type: 'first',
        isContinuation: false,
        lastEntry: null,
        progItem: firstProgItem,
        suggestedDate: todayFirst,
        suggestedTime: firstSuggestedTime,
        suggestedComponent: getProgramItemComponent(firstProgItem, firstLesson),
        suggestedSections: firstSec ? [firstSec.title] : [],
        suggestedSectionIds: firstSec ? [getSectionKey(firstSec, 0)] : [],
        suggestedContent: `=== ${formatPlainSelectTitle(firstProgItem.title).toUpperCase()} ===\n` + (firstSec ? `• ${firstSec.title.replace(/\*\*/g, '').trim()}` : ''),
        isHeaderSéance: true,
        reasonAr: 'أول عنصر في البرنامج الدراسي المقرر لهذا القسم',
        reasonFr: 'Premier élément du programme officiel de la classe'
      };
    }

    // 2. Identify the program item of the last recorded session
    let lastProgItem = null;
    if (lastEntry.selectedProgramItemId) {
      lastProgItem = clsOverride.program.find(p => p.id === lastEntry.selectedProgramItemId);
    }
    if (!lastProgItem && lastEntry.lessonId) {
      lastProgItem = clsOverride.program.find(p => p.lessonId === lastEntry.lessonId);
    }
    if (!lastProgItem && lastEntry.customContent) {
      lastProgItem = clsOverride.program.find(p => lastEntry.customContent.includes(p.title));
    }

    // Fallback: If not found, use getNextPlannedItem
    if (!lastProgItem) {
      const planned = getNextPlannedItem(clsOverride, entriesOverride);
      if (!planned) return null;
      lastProgItem = planned;
    }

    // 3. Check if lastProgItem is still in progress (has uncovered sections/exercises)
    let isStillInProgress = false;
    let nextUncoveredSection = null;
    let uncoveredCount = 0;

    if (lastProgItem.lessonId) {
      const lesson = lessons.find(l => String(l.id) === String(lastProgItem.lessonId));
      const allSections = getNormalizedLessonSections(lesson);
      const coverage = computeLessonCoverage({
        entries: entriesOverride,
        classId: clsOverride.id || null,
        lessonId: lastProgItem.lessonId,
        programItemId: lastProgItem.id,
      });
      const uncovered = allSections
        .map((s, idx) => ({ ...s, _origIdx: idx, _secKey: getSectionKey(s, idx) }))
        .filter(s => !coverage.isSectionCovered(s, s._origIdx));

      if (uncovered.length > 0) {
        isStillInProgress = true;
        nextUncoveredSection = uncovered[0];
        uncoveredCount = uncovered.length;
      }
    }

    // Compute suggested date and time based on previous session date & class schedule
    const nextDate = getNextSessionDate(lastEntry.date, clsOverride);
    const today = formatLocalDate();
    let suggestedDate = nextDate;
    if (nextDate < today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      suggestedDate = getNextSessionDate(formatLocalDate(yesterday), clsOverride);
      if (suggestedDate < today) suggestedDate = today;
    }
    const dateSlots = getScheduledSlotsForDate(suggestedDate, clsOverride);
    const suggestedTime = dateSlots.length > 0 ? dateSlots[0].displayTime : (lastEntry.time || '08:00 - 10:00');

    if (isStillInProgress) {
      // Continuation of the same lesson/series!
      const lastLesson = lastProgItem.lessonId ? lessons.find(l => String(l.id) === String(lastProgItem.lessonId)) : null;
      const secTitleClean = nextUncoveredSection ? nextUncoveredSection.title.replace(/\*\*/g, '').trim() : '';
      return {
        type: 'continuation',
        isContinuation: true,
        lastEntry,
        progItem: lastProgItem,
        suggestedDate,
        suggestedTime,
        suggestedComponent: getProgramItemComponent(lastProgItem, lastLesson) || lastEntry.component,
        suggestedSections: nextUncoveredSection ? [nextUncoveredSection.title] : [],
        suggestedSectionIds: nextUncoveredSection ? [nextUncoveredSection._secKey] : [],
        suggestedContent: secTitleClean ? `• ${secTitleClean}` : '',
        isHeaderSéance: false,
        uncoveredCount,
        reasonAr: `استكمال الحصة السابقة (${lastEntry.date}) : متبقي ${uncoveredCount} فقرة/تمرين`,
        reasonFr: `Suite de la séance précédente (${lastEntry.date}) : ${uncoveredCount} élément(s) restant(s)`
      };
    } else {
      // Last item was fully completed, advance to the next UNCOMPLETED program item in order!
      const curIdx = clsOverride.program.findIndex(p => p.id === lastProgItem.id);
      let nextProgItem = null;
      if (curIdx !== -1) {
        for (let i = curIdx + 1; i < clsOverride.program.length; i++) {
          const cand = clsOverride.program[i];
          const candStatus = computeProgramItemStatus(cand, {
            lessons,
            entries: entriesOverride,
            classId: clsOverride.id || null,
            isArMode,
          });
          if (!candStatus.isDone) {
            nextProgItem = cand;
            break;
          }
        }
      }
      if (!nextProgItem) {
        nextProgItem = getNextPlannedItem(clsOverride, entriesOverride) || null;
      }
      if (!nextProgItem) return null;

      let firstSec = null;
      let nextLsn = null;
      if (nextProgItem.lessonId) {
        nextLsn = lessons.find(l => String(l.id) === String(nextProgItem.lessonId));
        const cov = computeLessonCoverage({
          entries: entriesOverride,
          classId: clsOverride.id || null,
          lessonId: nextProgItem.lessonId,
          programItemId: nextProgItem.id,
        });
        const annotated = getNormalizedLessonSections(nextLsn).map((s, idx) => ({
          ...s,
          _origIdx: idx,
          _secKey: getSectionKey(s, idx),
        }));
        const uncoveredList = annotated.filter(s => !cov.isSectionCovered(s, s._origIdx));
        firstSec = uncoveredList[0] || annotated[0] || null;
      }

      const comp = getProgramItemComponent(nextProgItem, nextLsn);
      const secTitleClean = firstSec ? firstSec.title.replace(/\*\*/g, '').trim() : '';
      return {
        type: 'next_item',
        isContinuation: false,
        lastEntry,
        progItem: nextProgItem,
        suggestedDate,
        suggestedTime,
        suggestedComponent: comp,
        suggestedSections: firstSec ? [firstSec.title] : [],
        suggestedSectionIds: firstSec ? [firstSec._secKey] : [],
        suggestedContent: `=== ${formatPlainSelectTitle(nextProgItem.title).toUpperCase()} ===\n` + (secTitleClean ? `• ${secTitleClean}` : ''),
        isHeaderSéance: true,
        reasonAr: `المقرر الموالي بعد اكتمال الحصة السابقة (${lastEntry.date})`,
        reasonFr: `Élément suivant après complétion de la séance précédente (${lastEntry.date})`
      };
    }
  };

  const continuationSuggestion = useMemo(() => {
    return getContinuationSuggestion();
  }, [entries, selectedClass, lessons, holidays, absences]);

  // Open "Add Séance" modal pre-filled with a specific program item
  const handleOpenAddSpecificProgramItem = (item, isProgramOnly = true) => {
    setIsProgramOnlyMode(isProgramOnly);
    setModalEditorTab('edit');
    setEditingEntry(null);
    const lesson = item.lessonId ? lessons.find(l => String(l.id) === String(item.lessonId)) : null;
    const docTypeComponent = getProgramItemComponent(item, lesson);

    let suggestedSections = [];
    let suggestedSectionIds = [];
    let customContent = '';
    let isHeaderSéance = false;

    if (item.lessonId && lesson) {
      const coverage = getLessonCoverage(item.lessonId, null, item.id);
      const allSections = getNormalizedLessonSections(lesson);
      const uncovered = allSections
        .map((s, idx) => ({ ...s, _origIdx: idx, _secKey: getSectionKey(s, idx) }))
        .filter(s => !coverage.isSectionCovered(s, s._origIdx));
      if (uncovered.length > 0) {
        const cleanSec = String(uncovered[0].title || '').replace(/\*\*/g, '').trim();
        suggestedSections = [uncovered[0].title];
        suggestedSectionIds = [uncovered[0]._secKey];
        customContent = `• ${cleanSec}`;
        if (uncovered.length === allSections.length) {
          isHeaderSéance = true;
          customContent = `=== ${formatPlainSelectTitle(lesson.title).toUpperCase()} ===\n` + customContent;
        }
      } else {
        customContent = `=== ${formatPlainSelectTitle(lesson?.title || item.title).toUpperCase()} ===\n`;
        isHeaderSéance = true;
      }
    } else {
      isHeaderSéance = true;
      customContent = `=== ${formatPlainSelectTitle(item.title).toUpperCase()} ===\n`;
    }

    const actualEntries = (entries || [])
      .filter(e => !e.isHolidayEntry && !e.isAbsenceEntry && e.date)
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
    const lastEntry = actualEntries.length > 0 ? actualEntries[actualEntries.length - 1] : null;
    const todayStr = formatLocalDate();
    const candidateDate = lastEntry ? getNextSessionDate(lastEntry.date, selectedClass) : todayStr;
    let targetDate = candidateDate;
    if (candidateDate < todayStr) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      targetDate = getNextSessionDate(formatLocalDate(yesterday), selectedClass);
      if (targetDate < todayStr) targetDate = todayStr;
    }
    const slotsForDate = selectedClass ? getScheduledSlotsForDate(targetDate, selectedClass) : [];
    const targetTime = slotsForDate.length > 0 ? slotsForDate[0].displayTime : (lastEntry?.time || '08:00 - 10:00');

    setFormData({
      date: targetDate,
      time: targetTime,
      component: docTypeComponent,
      subject: 'Mathématiques',
      lessonId: item.lessonId || '',
      selectedProgramItemId: item.id,
      selectedSections: suggestedSections,
      selectedSectionIds: suggestedSectionIds,
      customContent: customContent,
      isHeaderSéance: isHeaderSéance
    });
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);
    setProgramDrawerOpen(false);
    setModalOpen(true);
  };

  // Open "Add Séance" modal pre-filled with the next planned item (Filters strictly to programme items)
  const handleOpenAddFromProgram = () => {
    setIsProgramOnlyMode(true);
    setModalEditorTab('edit');
    setEditingEntry(null);
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);

    const suggestion = continuationSuggestion || getContinuationSuggestion();
    if (suggestion && suggestion.progItem) {
      setFormData({
        date: suggestion.suggestedDate || formatLocalDate(),
        time: suggestion.suggestedTime || '08:00 - 10:00',
        component: suggestion.suggestedComponent || 'Cours',
        subject: 'Mathématiques',
        lessonId: suggestion.progItem.lessonId || '',
        selectedProgramItemId: suggestion.progItem.id,
        selectedSections: suggestion.suggestedSections || [],
        selectedSectionIds: suggestion.suggestedSectionIds || [],
        customContent: suggestion.suggestedContent || '',
        isHeaderSéance: suggestion.isHeaderSéance || false
      });
      setProgramDrawerOpen(false);
      setModalOpen(true);
      return;
    }

    const nextItem = getNextPlannedItem();
    if (!nextItem) {
      alert(isArMode ? "لقد تم إنجاز جميع دروس البرنامج المعتمد للقسم!" : "Tous les éléments du programme ont été complétés !");
      return;
    }
    handleOpenAddSpecificProgramItem(nextItem, true);
  };

  // Open modal for a specific scheduled slot (active session banner or missing session card) with smart programme pre-fill
  const openAddModalForScheduledSlot = (targetClass, targetDate, targetTime) => {
    if (!targetClass) return;
    const cls = classes.find(c => c.id === targetClass.id) || targetClass;
    const clsEntries = (selectedClass?.id === cls.id)
      ? entries
      : (allLogbookEntries || []).filter(e => e.classId === cls.id);

    const clsIsAr = Boolean(
      cls.language === 'ar' ||
      cls.isArabic ||
      (cls.name && cls.name.includes('عرب')) ||
      (cls.level && cls.level.includes('arts'))
    );
    const suggestion = getContinuationSuggestion(cls, clsEntries);

    setSelectedClass(cls);
    setIsProgramOnlyMode(true);
    setModalEditorTab('edit');
    setEditingEntry(null);
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);

    if (suggestion && suggestion.progItem) {
      setFormData({
        date: targetDate || suggestion.suggestedDate || formatLocalDate(),
        time: targetTime || suggestion.suggestedTime || '08:00 - 10:00',
        component: suggestion.suggestedComponent || 'Cours',
        subject: cls.subject || (clsIsAr ? 'الرياضيات' : 'Mathématiques'),
        lessonId: suggestion.progItem.lessonId || '',
        selectedProgramItemId: suggestion.progItem.id,
        selectedSections: suggestion.suggestedSections || [],
        selectedSectionIds: suggestion.suggestedSectionIds || [],
        customContent: suggestion.suggestedContent || '',
        isHeaderSéance: suggestion.isHeaderSéance || false
      });
    } else {
      setFormData({
        date: targetDate || formatLocalDate(),
        time: targetTime || '08:00 - 10:00',
        component: 'Cours',
        subject: cls.subject || (clsIsAr ? 'الرياضيات' : 'Mathématiques'),
        lessonId: '',
        selectedProgramItemId: '',
        selectedSections: [],
        selectedSectionIds: [],
        customContent: '',
        isHeaderSéance: false
      });
    }
    setModalOpen(true);
  };

  // Primary Add Séance handler (strictly focused on class curriculum with automatic continuation suggestion)
  const handleOpenAddModal = () => {
    setIsProgramOnlyMode(true);
    setModalEditorTab('edit');
    setEditingEntry(null);
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);

    const suggestion = continuationSuggestion || getContinuationSuggestion();

    if (suggestion && suggestion.progItem) {
      setFormData({
        date: suggestion.suggestedDate || formatLocalDate(),
        time: suggestion.suggestedTime || '08:00 - 10:00',
        component: suggestion.suggestedComponent || 'Cours',
        subject: 'Mathématiques',
        lessonId: suggestion.progItem.lessonId || '',
        selectedProgramItemId: suggestion.progItem.id,
        selectedSections: suggestion.suggestedSections || [],
        selectedSectionIds: suggestion.suggestedSectionIds || [],
        customContent: suggestion.suggestedContent || '',
        isHeaderSéance: suggestion.isHeaderSéance || false
      });
    } else {
      const todayStr = formatLocalDate();
      const todaySlots = getScheduledSlotsForDate(todayStr, selectedClass?.id);
      const defaultTime = todaySlots.length > 0 ? todaySlots[0].displayTime : '08:00 - 10:00';

      setFormData({
        date: todayStr,
        time: defaultTime,
        component: 'Cours',
        subject: 'Mathématiques',
        lessonId: '',
        selectedProgramItemId: '',
        selectedSections: [],
        selectedSectionIds: [],
        customContent: '',
        isHeaderSéance: false
      });
    }

    setModalOpen(true);
  };


  const handleOpenEditModal = (entry) => {
    setIsProgramOnlyMode(true);
    setModalEditorTab('edit');
    setEditingEntry(entry);
    setModalError('');
    setHasManualContentEdit(false);
    setShowCoveredSections(false);

    // Hydrate selectedSectionIds cleanly for both new and legacy entries
    let initialSectionIds = Array.isArray(entry.selectedSectionIds) ? [...entry.selectedSectionIds] : [];
    if (initialSectionIds.length === 0 && entry.lessonId && Array.isArray(entry.selectedSections) && entry.selectedSections.length > 0) {
      const lesson = lessons.find(l => String(l.id) === String(entry.lessonId));
      const secs = getNormalizedLessonSections(lesson);
      const titleSet = new Set(entry.selectedSections);
      secs.forEach((sec, idx) => {
        if (titleSet.has(sec.title)) initialSectionIds.push(getSectionKey(sec, idx));
        if (sec.section_header && titleSet.has(sec.section_header)) {
          initialSectionIds.push(`axe::${sec.section_header}`);
        }
      });
      initialSectionIds = Array.from(new Set(initialSectionIds));
    }

    const resolvedProgItemId = entry.selectedProgramItemId || (
      entry.lessonId && Array.isArray(selectedClass?.program)
        ? (selectedClass.program.find(p => p.lessonId && String(p.lessonId) === String(entry.lessonId))?.id || '')
        : ''
    );

    setFormData({
      date: entry.date,
      time: entry.time,
      component: entry.component || 'Cours',
      subject: entry.subject || 'Mathématiques',
      lessonId: entry.lessonId || '',
      selectedProgramItemId: resolvedProgItemId,
      selectedSections: entry.selectedSections || [],
      selectedSectionIds: initialSectionIds,
      customContent: entry.customContent || entry.activities?.join('\n') || '',
      isHeaderSéance: entry.isHeaderSéance || false
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e, continueNext = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!selectedClass) return;
    setModalError('');

    // Validation: Check for duplicate/overlapping session against live MySQL entries
    const allEntries = Array.isArray(allLogbookEntries) ? allLogbookEntries : [];
    const editedIds = new Set(
      editingEntry
        ? (Array.isArray(editingEntry.originalEntryIds) && editingEntry.originalEntryIds.length > 0
            ? editingEntry.originalEntryIds
            : [editingEntry.id])
        : []
    );

    const overlapExists = allEntries.some(entry => {
      // Must be same class and same date
      if (entry.classId !== selectedClass.id) return false;
      if (entry.date !== formData.date) return false;

      // If editing (including a merged 2-hour session), ignore all original record(s) being updated
      if (editedIds.has(entry.id)) return false;

      // Check if times overlap
      return checkTimeOverlap(entry.time, formData.time);
    });

    if (overlapExists) {
      setModalError(isArMode
        ? "تنبيه: توجد بالفعل حصة مسجلة في هذا التاريخ وهذا التوقيت!" 
        : "Erreur : Une séance est déjà enregistrée pour cette date et cet horaire !"
      );
      return; // Stop form submission
    }

    // Validation: Check if selected date is on a school holiday
    const holidayConflict = holidays.find(h => 
      h.startDate && h.endDate && formData.date >= h.startDate && formData.date <= h.endDate
    );
    if (holidayConflict) {
      const confirmMsg = isArMode
        ? `تنبيه: التاريخ المحدد (${formData.date}) يوافق عطلة مدرسية: "${holidayConflict.label}".\nهل تود تأكيد تسجيل هذه الحصة (مثلاً كحصة دعم أو استدراك)؟`
        : `Attention : La date sélectionnée (${formData.date}) coïncide avec des vacances scolaires : "${holidayConflict.label}".\nSouhaitez-vous confirmer l'enregistrement d'une séance exceptionnelle ?`;
      if (!window.confirm(confirmMsg)) {
        return;
      }
    }

    const entryPayload = {
      classId: selectedClass.id,
      date: formData.date,
      time: formData.time,
      component: formData.component,
      subject: formData.subject,
      lessonId: formData.lessonId,
      selectedProgramItemId: formData.selectedProgramItemId || null,
      selectedSections: formData.selectedSections,
      selectedSectionIds: formData.selectedSectionIds || [],
      customContent: formData.customContent,
      isHeaderSéance: formData.isHeaderSéance,
      activities: formData.customContent.split('\n').filter(line => line.trim().length > 0)
    };

    try {
      if (editingEntry) {
        await updateLogbookEntry(editingEntry.id, entryPayload);
        // If this was a merged 2-hour session, remove the secondary split record(s) so MySQL stays unified
        if (editingEntry.isMergedDoubleSession && Array.isArray(editingEntry.originalEntryIds)) {
          const extraMergedIds = editingEntry.originalEntryIds.filter(id => id && id !== editingEntry.id);
          if (extraMergedIds.length > 0) {
            await Promise.all(extraMergedIds.map(id => deleteLogbookEntry(id)));
          }
        }
        setSuccess(isArMode ? "تم تعديل الحصة بنجاح في قاعدة البيانات." : "Séance modifiée avec succès.");
      } else {
        await addLogbookEntry(entryPayload);
        setSuccess(isArMode ? "تمت إضافة الحصة إلى دفتر النصوص بنجاح." : "Séance ajoutée au cahier de textes.");
      }
      
      // Reload entries from MySQL preserving holidays and absences
      const freshAll = await getLogbookEntries();
      setAllLogbookEntries(freshAll || []);
      const data = (freshAll || []).filter(e => e.classId === selectedClass.id);
      setEntries(buildCombinedEntries(data, holidays, absences, selectedClass));
      
      if (continueNext) {
        const nextDate = getNextSessionDate(formData.date, selectedClass);
        const nextSlots = getScheduledSlotsForDate(nextDate, selectedClass);
        const nextTime = nextSlots.length > 0 ? nextSlots[0].displayTime : formData.time;

        // Check if the current program item still has uncovered sections after this session
        let nextProgItem = null;
        let isContinuation = false;
        let nextUncovered = [];

        if (formData.selectedProgramItemId && selectedClass.program) {
          const curProgItem = selectedClass.program.find(p => p.id === formData.selectedProgramItemId);
          if (curProgItem && curProgItem.lessonId) {
            const lesson = lessons.find(l => String(l.id) === String(curProgItem.lessonId));
            const allSections = getNormalizedLessonSections(lesson);
            
            // Recompute coverage strictly against freshly fetched MySQL entries
            const coverage = getLessonCoverage(curProgItem.lessonId, null, curProgItem.id, data);
            
            nextUncovered = allSections
              .map((s, idx) => ({ ...s, _origIdx: idx, _secKey: getSectionKey(s, idx) }))
              .filter(s => !coverage.isSectionCovered(s, s._origIdx));

            if (nextUncovered.length > 0) {
              nextProgItem = curProgItem;
              isContinuation = true;
            }
          }
        }

        // If the current item is complete or has no more sections, advance to the next UNCOMPLETED program item in order
        if (!nextProgItem && selectedClass.program && selectedClass.program.length > 0) {
          const curIdx = selectedClass.program.findIndex(p => p.id === formData.selectedProgramItemId);
          const checkPending = (cand) => !computeProgramItemStatus(cand, {
            lessons,
            entries: data,
            classId: selectedClass.id,
            isArMode,
          }).isDone;
          if (curIdx !== -1) {
            for (let i = curIdx + 1; i < selectedClass.program.length; i++) {
              if (checkPending(selectedClass.program[i])) {
                nextProgItem = selectedClass.program[i];
                break;
              }
            }
          }
          if (!nextProgItem) {
            nextProgItem = selectedClass.program.find(checkPending) || null;
          }
          isContinuation = false;
        }

        let nextProgId = nextProgItem?.id || '';
        let nextLessonId = nextProgItem?.lessonId || '';
        let nextContent = '';
        let nextComp = formData.component || 'Cours';
        let nextIsHeader = false;
        let nextSections = [];
        let nextSectionIds = [];

        if (nextProgItem) {
          const nextLsn = nextProgItem.lessonId ? lessons.find(l => String(l.id) === String(nextProgItem.lessonId)) : null;
          if (isContinuation) {
            // Continuation of same item
            nextComp = getProgramItemComponent(nextProgItem, nextLsn) || formData.component;
            nextIsHeader = false;
            if (nextUncovered.length > 0) {
              const cleanSec = nextUncovered[0].title.replace(/\*\*/g, '').trim();
              nextContent = `• ${cleanSec}`;
              nextSections = [nextUncovered[0].title];
              nextSectionIds = [nextUncovered[0]._secKey];
            }
          } else {
            // New item in program
            nextIsHeader = true;
            nextContent = `=== ${formatPlainSelectTitle(nextProgItem.title).toUpperCase()} ===\n`;
            nextComp = getProgramItemComponent(nextProgItem, nextLsn);
            
            if (nextLsn) {
              const cov = getLessonCoverage(nextProgItem.lessonId, null, nextProgItem.id, data);
              const annotated = getNormalizedLessonSections(nextLsn).map((s, idx) => ({
                ...s,
                _origIdx: idx,
                _secKey: getSectionKey(s, idx),
              }));
              const firstSec = annotated.find(s => !cov.isSectionCovered(s, s._origIdx)) || annotated[0];
              if (firstSec) {
                const cleanSec = firstSec.title.replace(/\*\*/g, '').trim();
                nextContent += `• ${cleanSec}`;
                nextSections = [firstSec.title];
                nextSectionIds = [firstSec._secKey];
              }
            }
          }
        }

        setEditingEntry(null);
        setHasManualContentEdit(false);
        setShowCoveredSections(false);
        setFormData({
          date: nextDate,
          time: nextTime,
          component: nextComp,
          subject: formData.subject,
          lessonId: nextLessonId,
          selectedProgramItemId: nextProgId,
          selectedSections: nextSections,
          selectedSectionIds: nextSectionIds,
          customContent: nextContent,
          isHeaderSéance: nextIsHeader
        });
        setModalEditorTab('edit');
        setSuccess(isArMode 
          ? (isContinuation ? '⚡ تم حفظ الحصة بنجاح! تم اقتراح باقي فقرات الحصة...' : '⚡ تم حفظ الحصة بنجاح! جاهز لتسجيل الدرس الموالي...') 
          : (isContinuation ? '⚡ Séance enregistrée ! Prêt pour la suite de cette fiche...' : '⚡ Séance enregistrée ! Prêt pour la séance suivante...')
        );
        setTimeout(() => setSuccess(''), 3500);
      } else {
        setHasManualContentEdit(false);
        setShowCoveredSections(false);
        setModalOpen(false);
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch (err) {
      setModalError(err?.message || (isArMode ? "تعذر حفظ الحصة في قاعدة البيانات." : "Impossible d'enregistrer la séance dans la base de données."));
    }
  };

  const handleDelete = async (entryIdOrEntry) => {
    const confirmMsg = isArMode ? "هل أنت متأكد من حذف هذه الحصة من دفتر النصوص؟" : "Voulez-vous supprimer cette séance du cahier de textes ?";
    if (window.confirm(confirmMsg)) {
      try {
        // Support deleting merged double-hour sessions (which may have two underlying DB records)
        const entryToDelete = typeof entryIdOrEntry === 'object' ? entryIdOrEntry : null;
        const realId = typeof entryIdOrEntry === 'string' || typeof entryIdOrEntry === 'number' ? entryIdOrEntry : entryIdOrEntry?.id;

        if (entryToDelete?.isMergedDoubleSession && entryToDelete?.originalEntryIds?.length > 0) {
          // Delete all underlying split records
          await Promise.all(entryToDelete.originalEntryIds.map(id => deleteLogbookEntry(id)));
        } else {
          await deleteLogbookEntry(realId);
        }

        const freshAll = await getLogbookEntries();
        setAllLogbookEntries(freshAll || []);
        const data = (freshAll || []).filter(e => e.classId === selectedClass.id);
        setEntries(buildCombinedEntries(data, holidays, absences, selectedClass));
        setSuccess(isArMode ? "تم حذف الحصة بنجاح من قاعدة البيانات." : "Séance supprimée de la base de données.");
        setTimeout(() => setSuccess(''), 2500);
      } catch (err) {
        setError(err?.message || (isArMode ? "حدث خطأ أثناء الحذف من قاعدة البيانات." : "Erreur lors de la suppression."));
        setTimeout(() => setError(''), 5000);
      }
    }
  };

  const triggerPrint = () => {
    openLogbookPrintWindow(selectedClass, entries, profName, {
      isArMode,
      arFont,
      frFont,
      baseFontSize,
      gridLineHeight,
      colorInk,
      colorChapter,
      colorAxis,
      colorExercise,
      showHoraire: showHoraireCol,
      showComposant: showComposantCol
    });
  };

  const triggerMasterBookPrint = () => {
    const teacherInfo = {
      profName: profName || localStorage.getItem('profName') || '',
      profSchool: profSchool || localStorage.getItem('profSchool') || '',
      profDirection: localStorage.getItem('profDirection') || '',
      profAcademy: profAcademy || localStorage.getItem('profAcademy') || '',
      profSOM: localStorage.getItem('profSOM') || '',
      profSubject: localStorage.getItem('profSubject') || 'الرياضيات / Mathématiques',
      profEmail: localStorage.getItem('profEmail') || '',
      profPhone: localStorage.getItem('profPhone') || '',
      profAcademicYear: localStorage.getItem('profAcademicYear') || getAcademicYearDates().label,
      profCity: localStorage.getItem('profCity') || '',
      profCIN: localStorage.getItem('profCIN') || '',
      profCadre: localStorage.getItem('profCadre') || 'أستاذ التعليم الثانوي التأهيلي',
      profGrade: localStorage.getItem('profGrade') || 'الدرجة الأولى (ممتازة)',
      profEchelon: localStorage.getItem('profEchelon') || '',
    };

    openMasterLogbookBookPrintWindow({
      classes,
      allLogbookEntries,
      schedule,
      holidays,
      absences,
      teacherInfo,
      styleConfig: {
        isArMode,
        arFont,
        frFont,
        baseFontSize,
        gridLineHeight,
        colorInk,
        colorChapter,
        colorAxis,
        colorExercise,
        showHoraire: showHoraireCol,
        showComposant: showComposantCol
      }
    });
  };

  const selectedClassLevelLabel = selectedClass
    ? SYSTEM_LEVELS.find(lvl => lvl.id === selectedClass.level)?.label || selectedClass.level
    : '';

  // Style properties are bound to React state variables

  const hexToRgba = (hex, alpha) => {
    if (!hex || hex.charAt(0) !== '#') return `rgba(245, 158, 11, ${alpha})`;
    const r = parseInt(hex.slice(1, 3), 16) || 0;
    const g = parseInt(hex.slice(3, 5), 16) || 0;
    const b = parseInt(hex.slice(5, 7), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const renderActivityContent = (content, isHeader) => {
    if (!content) return null;

    // 1. Normalize line breaks and merge orphan continuation lines (e.g. solitary "$J$." or "." after text)
    const rawLines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const cleanedLines = [];

    for (let i = 0; i < rawLines.length; i++) {
      let cur = rawLines[i].trim();

      // Skip stray dots, periods, hyphens on their own lines
      if (/^[.\-•▪■*,;:~]+$/.test(cur)) {
        if (cur === '.' && cleanedLines.length > 0 && !cleanedLines[cleanedLines.length - 1].endsWith('.')) {
          cleanedLines[cleanedLines.length - 1] += '.';
        }
        continue;
      }

      if (!cur) {
        cleanedLines.push('');
        continue;
      }

      // Check if this line is an orphan short token that belongs to the preceding line
      // e.g. "$J$." or "$E$." or single letter with dot
      if (cleanedLines.length > 0 && /^(\$[A-Za-z0-9_\\^+\-=*<>]+\$[.,;]?|[A-Za-z][.,;])$/.test(cur)) {
        const prevIdx = cleanedLines.length - 1;
        if (cleanedLines[prevIdx] && !cleanedLines[prevIdx].endsWith('.')) {
          cleanedLines[prevIdx] += ' ' + cur;
          continue;
        }
      }

      // Filter out redundant empty exercise stubs ONLY when immediately followed by the SAME exercise number
      // e.g. "• **Exercice 08 :**" followed by "• Exercice 08 : Étude de fonction..."
      // Never drop distinct consecutive exercises like "Exercice 01 :", "Exercice 02 :", "Exercice 03 :"
      const curClean = cur.replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '').replace(/\*\*/g, '').trim();
      const stubMatch = curClean.match(/^(exercice|تمرين|devoir|contrôle|فرض)\s*(?:n°|nº|num)?\s*(\d+)\s*:?\s*$/i);
      if (stubMatch && i + 1 < rawLines.length) {
        const nextClean = rawLines[i + 1].trim().replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '').replace(/\*\*/g, '').trim();
        const nextMatch = nextClean.match(/^(exercice|تمرين|devoir|contrôle|فرض)\s*(?:n°|nº|num)?\s*(\d+)\b/i);
        if (
          nextMatch &&
          stubMatch[1].toLowerCase() === nextMatch[1].toLowerCase() &&
          Number(stubMatch[2]) === Number(nextMatch[2])
        ) {
          continue;
        }
      }

      cleanedLines.push(rawLines[i]);
    }

    const lines = cleanedLines;

    const startsWithArabic = (str) => {
      if (!str) return false;
      const clean = str.trim();
      if (!clean) return false;
      const cleanFormatting = clean.replace(/^[\*\s_#\-✏■▪›–—]+/, '').trim();
      if (!cleanFormatting) return false;
      const firstChar = cleanFormatting.charAt(0);
      return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(firstChar);
    };

    // Detect the type and styling of a single content line
    const getLineStyle = (raw, index) => {
      const trimmed = raw.trim();
      if (trimmed === '') return { type: 'empty', text: '' };

      // Strip true bullets (•, ▪, ■, ›, –, — or a lone - / * followed by whitespace) without touching ** bold markers
      let clean = trimmed.replace(/^(\s*(?:[•▪■›–—]|-(?!-)\s+|\*(?!\*)\s+))+/, '').trim();
      // Plain text stripped of markdown ** for robust regex matching
      const plain = clean.replace(/\*\*/g, '').trim();

      // 1. Chapter Title: === TITLE === or first line header or all-caps header
      if (/^={2,}\s*(.*?)\s*={2,}$/.test(clean)) {
        const m = clean.match(/^={2,}\s*(.*?)\s*={2,}$/);
        return { type: 'chapter', text: m[1].replace(/\*\*/g, '').trim() };
      }
      if ((isHeader && index === 0) || (/^[A-ZÀ-ÖØ-ß\s\-_:]{5,}$/.test(plain) && index === 0)) {
        return { type: 'chapter', text: plain };
      }

      // 2. Exercise Title: Exercice 4..., تمرين..., etc.
      if (/^(exercice|تمرين|devoir|contrôle|فرض)\s*n?°?\s*\d*/i.test(plain)) {
        const exerciseText = clean.replace(/\*\*/g, '').replace(/\s*:\s*$/, ' :').trim();
        return { type: 'exercise', text: exerciseText };
      }

      // 3. Series / Section / Subheader: e.g. "Série de Révision : ...", "Partie A : ..."
      if (/^(série|serie|partie|châpitre|chapitre|axe|محور|سلسلة|جزء)\s*[:\d\-]/i.test(plain)) {
        return { type: 'section', text: clean.replace(/\*\*/g, '').trim() };
      }

      // 4. Roman numeral axis: I., II., III. …
      if (/^(I{1,3}|IV|V?I{0,3}|IX|X{0,3})\.\s+/i.test(plain)) {
        return { type: 'axis', text: clean };
      }

      // 5. Numbered items: 1., 2., 3., 1), a), 2.a), etc. (with or without **)
      const numMatch = clean.match(/^(\*\*)?(\d+(?:\.[a-zA-Z0-9]+)*|[a-zA-Z])([.)])(\*\*)?\s*(.*)$/);
      if (numMatch) {
        const numLabel = numMatch[2] + numMatch[3];
        const bodyText = numMatch[5].trim();
        return { type: 'numbered', numLabel, text: bodyText };
      }

      // 6. Math formula block on its own line: $$ ... $$ or starting with $$
      if (/^\$\$.*\$\$$/.test(clean) || clean.startsWith('$$') || clean.endsWith('$$')) {
        return { type: 'formula', text: clean };
      }

      // 7. Context / Statement introduction: "Soient ...", "On considère ...", "Dans un repère ...", "لتكن ..."
      if (/^(soient|soit|on considère|on pose|considérons|dans un|supposons|montrer que|démontrer que|déterminer|sachant que|ليكن|لتكن|نعتبر|في معلم|بين أن|أثبت أن)/i.test(plain)) {
        return { type: 'intro_text', text: clean };
      }

      // 8. Pedagogical blocks by keyword: Définition, Propriété, Théorème, Remarque, Application, Exemple...
      const lower = plain.toLowerCase();
      const pedagKeywords = {
        activité:    { color: '#d97706', bg: 'rgba(245,158,11,0.06)' },
        نشاط:        { color: '#d97706', bg: 'rgba(245,158,11,0.06)' },
        définition:  { color: '#4f46e5', bg: 'rgba(79,70,229,0.06)' },
        تعريف:       { color: '#4f46e5', bg: 'rgba(79,70,229,0.06)' },
        propriété:   { color: '#7c3aed', bg: 'rgba(124,58,237,0.06)' },
        خاصية:       { color: '#7c3aed', bg: 'rgba(124,58,237,0.06)' },
        théorème:    { color: '#db2777', bg: 'rgba(219,39,119,0.06)' },
        مبرهنة:      { color: '#db2777', bg: 'rgba(219,39,119,0.06)' },
        remarque:    { color: '#475569', bg: 'rgba(71,85,105,0.06)' },
        ملاحظة:      { color: '#475569', bg: 'rgba(71,85,105,0.06)' },
        application: { color: '#059669', bg: 'rgba(5,150,105,0.06)' },
        تطبيق:       { color: '#059669', bg: 'rgba(5,150,105,0.06)' },
        correction:  { color: '#dc2626', bg: 'rgba(220,38,38,0.06)' },
        تصحيح:       { color: '#dc2626', bg: 'rgba(220,38,38,0.06)' },
        exemple:     { color: '#0284c7', bg: 'rgba(2,132,199,0.06)' },
        مثال:        { color: '#0284c7', bg: 'rgba(2,132,199,0.06)' },
      };
      for (const [kw, style] of Object.entries(pedagKeywords)) {
        if (lower.startsWith(kw)) {
          return { type: 'block', text: clean, ...style };
        }
      }

      // 9. If the line originally had an explicit bullet marker (•, -, *, etc.), treat as bullet, otherwise normal text
      const hadBullet = /^[\s•▪■›–—]/.test(trimmed) || /^-(?!-)\s+/.test(trimmed) || /^\*(?!\*)\s+/.test(trimmed);
      return { type: hadBullet ? 'bullet' : 'text', text: clean };
    };

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0px', padding: '0' }}>
        {lines.map((raw, idx) => {
          const { type, text, numLabel, color, bg } = getLineStyle(raw, idx);

          if (type === 'empty') {
            return <div key={idx} style={{ minHeight: `${Math.max(4, Math.round(gridLineHeight * 0.25))}px`, height: `${Math.max(4, Math.round(gridLineHeight * 0.25))}px` }} />;
          }

          const isArabic = isArMode || startsWithArabic(text);
          const lineDirection = isArabic ? 'rtl' : 'ltr';
          const lineTextAlign = isArabic ? 'right' : 'left';
          const editorialFont = isArabic
            ? "'Cairo', 'Noto Naskh Arabic', sans-serif"
            : "'Plus Jakarta Sans', 'Outfit', sans-serif";
          const bodyFontFamily = `'${isArabic ? arFont : frFont}', ${editorialFont}`;
          const blockRadius = lineDirection === 'ltr' ? '0 4px 4px 0' : '4px 0 0 4px';

          const commonBodyStyle = {
            direction: lineDirection,
            textAlign: lineTextAlign,
            boxSizing: 'border-box',
            fontFamily: bodyFontFamily,
            fontWeight: 400,
            fontStyle: 'normal',
            margin: '0',
            lineHeight: `${gridLineHeight}px`,
            minHeight: `${gridLineHeight}px`,
            color: colorInk,
            fontSize: baseFontSize
          };

          const commonEditorialStyle = {
            direction: lineDirection,
            textAlign: lineTextAlign,
            boxSizing: 'border-box',
            fontFamily: editorialFont,
            fontStyle: 'normal',
            margin: '0',
            lineHeight: `${gridLineHeight}px`,
            minHeight: `${gridLineHeight}px`,
            fontSize: baseFontSize
          };

          if (type === 'chapter') {
            return (
              <div key={idx} className="logbook-keep-bg" style={{
                ...commonEditorialStyle,
                fontSize: `calc(${baseFontSize} * 1.12)`,
                fontWeight: 800,
                color: colorChapter,
                background: hexToRgba(colorChapter, 0.06),
                borderLeft: lineDirection === 'ltr' ? `3.5px solid ${colorChapter}` : 'none',
                borderRight: lineDirection === 'rtl' ? `3.5px solid ${colorChapter}` : 'none',
                borderRadius: blockRadius,
                letterSpacing: '0.015em',
                textTransform: 'uppercase',
                padding: '0 0.55rem',
                display: 'block'
              }}>
                {renderWithMath(text)}
              </div>
            );
          }

          if (type === 'exercise') {
            const colonIdx = text.indexOf(':');
            const hasSplit = colonIdx !== -1 && colonIdx < 28;
            const exPrefix = hasSplit ? text.slice(0, colonIdx + 1) : text;
            const exBody = hasSplit ? text.slice(colonIdx + 1).trim() : '';
            return (
              <div key={idx} className="logbook-keep-bg" style={{
                ...commonEditorialStyle,
                color: colorExercise,
                background: hexToRgba(colorExercise, 0.07),
                borderLeft: lineDirection === 'ltr' ? `3px solid ${colorExercise}` : 'none',
                borderRight: lineDirection === 'rtl' ? `3px solid ${colorExercise}` : 'none',
                borderRadius: blockRadius,
                padding: '0 0.55rem',
                display: 'block'
              }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700, color: colorExercise }}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: '-1.5px', flexShrink: 0 }}>
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                  <span>{renderWithMath(exPrefix)}</span>
                </span>
                {exBody && (
                  <span style={{ fontWeight: 600, color: '#1e293b' }}> {renderWithMath(exBody)}</span>
                )}
              </div>
            );
          }

          if (type === 'section') {
            return (
              <div key={idx} style={{
                ...commonEditorialStyle,
                fontSize: `calc(${baseFontSize} * 1.02)`,
                fontWeight: 700,
                color: '#4338ca',
                borderLeft: lineDirection === 'ltr' ? '2.5px solid #6366f1' : 'none',
                borderRight: lineDirection === 'rtl' ? '2.5px solid #6366f1' : 'none',
                paddingLeft: lineDirection === 'ltr' ? '0.5rem' : '0',
                paddingRight: lineDirection === 'rtl' ? '0.5rem' : '0',
                display: 'block'
              }}>
                {renderWithMath(text)}
              </div>
            );
          }

          if (type === 'axis') {
            return (
              <div key={idx} className="logbook-keep-bg" style={{
                ...commonEditorialStyle,
                fontSize: `calc(${baseFontSize} * 1.06)`,
                fontWeight: 700,
                color: colorAxis,
                background: hexToRgba(colorAxis, 0.045),
                borderLeft: lineDirection === 'ltr' ? `3px solid ${colorAxis}` : 'none',
                borderRight: lineDirection === 'rtl' ? `3px solid ${colorAxis}` : 'none',
                borderRadius: blockRadius,
                padding: '0 0.55rem',
                display: 'block'
              }}>
                {renderWithMath(text)}
              </div>
            );
          }

          if (type === 'numbered') {
            return (
              <div key={idx} style={{
                ...commonBodyStyle,
                paddingLeft: lineDirection === 'ltr' ? '0.65rem' : '0',
                paddingRight: lineDirection === 'rtl' ? '0.65rem' : '0',
                display: 'flex',
                alignItems: 'baseline',
                gap: '0.42rem'
              }}>
                <span style={{ fontFamily: editorialFont, fontWeight: 700, color: '#2563eb', flexShrink: 0, minWidth: '16px' }}>{numLabel}</span>
                <span style={{ flex: 1 }}>{renderWithMath(text)}</span>
              </div>
            );
          }

          if (type === 'formula') {
            return (
              <div key={idx} style={{
                ...commonBodyStyle,
                display: 'flex',
                justifyContent: 'center',
                padding: '0'
              }}>
                {renderWithMath(text)}
              </div>
            );
          }

          if (type === 'intro_text') {
            return (
              <div key={idx} style={{
                ...commonBodyStyle,
                paddingLeft: lineDirection === 'ltr' ? '0.35rem' : '0',
                paddingRight: lineDirection === 'rtl' ? '0.35rem' : '0',
                display: 'block'
              }}>
                {renderWithMath(text)}
              </div>
            );
          }

          if (type === 'block') {
            const colonIdx = text.indexOf(':');
            const hasSplit = colonIdx !== -1 && colonIdx < 36;
            const kwPrefix = hasSplit ? text.slice(0, colonIdx + 1) : text;
            const restText = hasSplit ? text.slice(colonIdx + 1).trim() : '';
            return (
              <div key={idx} className="logbook-keep-bg" style={{
                ...commonBodyStyle,
                background: bg,
                borderLeft: lineDirection === 'ltr' ? `2.5px solid ${color}` : 'none',
                borderRight: lineDirection === 'rtl' ? `2.5px solid ${color}` : 'none',
                borderRadius: blockRadius,
                padding: '0 0.55rem',
                display: 'block'
              }}>
                <span style={{ fontFamily: editorialFont, fontWeight: 700, color }}>{renderWithMath(kwPrefix)}</span>
                {restText && (
                  <span style={{ fontFamily: bodyFontFamily, fontWeight: 400, color: colorInk }}> {renderWithMath(restText)}</span>
                )}
              </div>
            );
          }

          if (type === 'bullet') {
            return (
              <div key={idx} className="notebook-line-text" style={{ 
                ...commonBodyStyle,
                display: 'flex', 
                alignItems: 'baseline', 
                gap: '0.4rem',
                paddingLeft: lineDirection === 'ltr' ? '0.4rem' : '0',
                paddingRight: lineDirection === 'rtl' ? '0.4rem' : '0'
              }}>
                <span style={{ color: '#64748b', fontSize: '0.45rem', flexShrink: 0, transform: 'translateY(-1px)' }}>■</span>
                <span style={{ flex: 1 }}>{renderWithMath(text)}</span>
              </div>
            );
          }

          // Default text
          return (
            <div key={idx} className="notebook-line-text" style={{ 
              ...commonBodyStyle,
              display: 'block'
            }}>
              {renderWithMath(text)}
            </div>
          );
        })}
      </div>
    );
  };


  return (
    <div className="animate-fade-in" style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '3rem' }}>
      
      <style>{`
        /* Notebook Squared Grid Look */
        .squared-grid-cell {
          background-color: #fafbfd;
          background-image: 
            linear-gradient(rgba(148, 163, 184, 0.22) 1px, transparent 1px),
            linear-gradient(90deg, rgba(148, 163, 184, 0.22) 1px, transparent 1px);
          background-size: ${gridLineHeight}px ${gridLineHeight}px;
          padding: 8px 12px !important;
          vertical-align: top;
          min-height: 100px;
        }

        /* Harmonize KaTeX formulas with notebook text size and baseline alignment */
        .squared-grid-cell .katex {
          font-size: 1.04em !important;
          line-height: inherit !important;
          font-weight: inherit !important;
          white-space: nowrap !important;
        }
        .squared-grid-cell .katex-html {
          vertical-align: -0.04em !important;
        }
        .squared-grid-cell .inline-math-container {
          display: inline !important;
          vertical-align: baseline !important;
          white-space: nowrap !important;
        }
        .squared-grid-cell .katex-display {
          margin: 4px 0 !important;
          padding: 2px 0 !important;
          display: block !important;
          text-align: center !important;
        }
        .squared-grid-cell .katex-display .katex {
          display: inline-block !important;
          font-size: 1.08em !important;
        }
        .katex .msupsub {
          font-size: 1.0em !important;
        }
        .katex .msupsub .sizing.size3,
        .katex .msupsub .sizing.reset-size6.size3,
        .katex .msupsub .vlist-t:not(.vlist-t2) .sizing.size3,
        .katex .msupsub .vlist-t:not(.vlist-t2) .sizing.reset-size6.size3,
        .katex .msupsub .vlist-t.vlist-t2 span[style*="top:-3"] .sizing.size3,
        .katex .msupsub .vlist-t.vlist-t2 span[style*="top:-3"] .sizing.reset-size6.size3,
        .katex .msupsub .vlist-t .sizing.size3,
        .katex .msupsub .vlist-t .sizing.reset-size6.size3 {
          font-size: 0.70em !important;
        }
        .katex .msupsub .sizing > span,
        .katex .msupsub .sizing .mord,
        .katex .msupsub .sizing .mtight {
          font-size: inherit !important;
        }
        .katex .sqrt > .root {
          font-size: 1.0em !important;
        }
        .katex .sqrt > .root .sizing,
        .katex .sqrt > .root .sizing.size1,
        .katex .sqrt > .root .sizing.reset-size6.size1,
        .katex .sizing.reset-size6.size1,
        .katex .fontsize-ensurer.reset-size6.size1 {
          font-size: 0.58em !important;
        }
        .katex .sqrt > .root .sizing > span,
        .katex .sqrt > .root .sizing .mord,
        .katex .sqrt > .root .sizing .mtight {
          font-size: inherit !important;
        }

        .notebook-line-text {
          font-family: '${isArMode ? arFont : frFont}', ${isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif"};
          font-size: ${baseFontSize};
          line-height: ${gridLineHeight}px; /* Aligns text with grid size */
          color: ${colorInk};
          font-weight: 400;
          white-space: pre-wrap;
        }

        @media print {
          /* Force everything to be visible and ignore animations/opacities */
          *, *::before, *::after {
            box-shadow: none !important;
            text-shadow: none !important;
            opacity: 1 !important;
            visibility: visible !important;
            animation: none !important;
            transition: none !important;
          }

          /* Hide navigation & screen-only elements */
          .sidebar, 
          .sidebar-float-toggle, 
          .mobile-bottom-nav, 
          .whatsapp-floating-btn,
          .whatsapp-tooltip-bubble,
          .no-print,
          .no-print * {
            display: none !important;
          }

          /* Show print-only elements */
          .print-only {
            display: flex !important;
          }

          /* Reset layouts for full page printing */
          body, html, #root, .app-layout, .main-content {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
            overflow: visible !important;
            position: static !important;
            display: block !important;
          }

          /* Force text to black except inside th */
          body, html, #root, .app-layout, .main-content, td, div, p, span {
            color: #000000 !important;
          }

          .main-content {
            margin-left: 0 !important;
            padding: 0 !important;
          }

          /* Reset flexbox columns to normal block layout except print-only headers */
          div[style*="display: flex"]:not(.print-only), 
          div[style*="display:flex"]:not(.print-only) {
            display: block !important;
            float: none !important;
            width: 100% !important;
            max-width: 100% !important;
            position: static !important;
          }

          .glass-panel {
            border: none !important;
            box-shadow: none !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
          }

          /* Force black text variables */
          :root {
            --text-main: #000000 !important;
            --text-muted: #334155 !important;
            --text-subtle: #475569 !important;
            --border: #000000 !important;
          }

          /* Dotted line fills */
          .print-header-dotted {
            border-bottom: 1px dotted #000000 !important;
            display: inline-block;
            min-width: 120px;
            padding: 0 0.5rem;
            font-weight: bold;
          }

          /* High fidelity squared grid print adjust */
          .squared-grid-cell {
            background-color: #ffffff !important;
            background-image: 
              linear-gradient(#cbd5e1 1px, transparent 1px),
              linear-gradient(90deg, #cbd5e1 1px, transparent 1px) !important;
            background-size: ${gridLineHeight}px ${gridLineHeight}px !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }

          .squared-grid-cell *:not(.logbook-keep-bg):not(.katex):not(.katex *) {
            background: transparent !important;
          }

          .notebook-table {
            border: 1.5px solid #0f172a !important;
            width: 100% !important;
            border-collapse: collapse !important;
            border-radius: 0 !important;
          }

          .notebook-table th {
            border: 1.5px solid #0f172a !important;
            background-color: #1e3a8a !important; /* Premium navy header */
            color: #ffffff !important;
            font-size: 10px !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            padding: 6px 8px !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
            border-radius: 0 !important;
          }

          .notebook-table td {
            border: 1px solid #cbd5e1 !important; /* Soft gray cell borders */
            color: #000000 !important;
            border-radius: 0 !important;
            vertical-align: top !important;
            padding: 6px 8px !important;
          }

          .notebook-table tr {
            border-radius: 0 !important;
            page-break-inside: auto !important;
            break-inside: auto !important;
          }

          .print-page-header-row {
            display: table-row !important;
          }
        }
      `}</style>

      {/* ── Screen Header (Hidden on Print) ── */}
      <header className="no-print" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.4rem' }}>
            <div style={{ width: 40, height: 40, borderRadius: '12px', background: 'linear-gradient(135deg, var(--violet), var(--emerald))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ClipboardList size={22} color="#fff" />
            </div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.02em', margin: 0 }}>
              {isArMode ? 'دفتر النصوص' : 'Cahier de Textes'}
            </h1>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', margin: 0 }}>
            {isArMode 
              ? 'ملء دفتر النصوص يتم من خلال البرنامج المخصص للقسم المعني.' 
              : 'Le remplissage du cahier de textes se fait à partir du programme officiel attribué à la classe.'}
          </p>
        </div>

        {/* Class Selection Dropdown + MySQL Sync + Settings Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            title={isArMode ? 'إعدادات استعمال الزمن، العطل، الغيابات، والخطوط' : 'Paramètres : Emploi du temps, Vacances, Absences & Style'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.52rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'rgba(99, 102, 241, 0.08)',
              color: 'var(--violet)',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <Settings size={14} />
            <span>{isArMode ? 'الإعدادات' : 'Paramètres'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleManualCloudSync(false)}
            disabled={isSyncingDb}
            title={isArMode ? 'مزامنة دفتر النصوص وبرامج الأقسام مع قاعدة البيانات MySQL' : 'Synchroniser le cahier de textes et les programmes avec MySQL'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.52rem 0.85rem',
              borderRadius: '10px',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              background: 'rgba(16, 185, 129, 0.08)',
              color: '#059669',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: isSyncingDb ? 'wait' : 'pointer'
            }}
          >
            <RefreshCw size={14} style={{ animation: isSyncingDb ? 'spin 1s linear infinite' : 'none' }} />
            <span>{isSyncingDb ? (isArMode ? 'جاري المزامنة...' : 'Sync...') : (isArMode ? 'مزامنة MySQL' : 'Sync MySQL')}</span>
          </button>

          <button
            type="button"
            onClick={triggerMasterBookPrint}
            title={isArMode ? 'تجميع دفتر النصوص كاملاً لجميع الأقسام في كتاب رسمي شامل ومنظم' : 'Générer le livre complet du cahier de textes pour toutes les classes'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.52rem 0.95rem',
              borderRadius: '10px',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
              color: '#ffffff',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(4, 120, 87, 0.35)',
              transition: 'all 0.2s ease'
            }}
          >
            <BookOpen size={15} />
            <span>{isArMode ? '📚 دفتر النصوص الشامل (جميع الأقسام)' : '📚 Livre Complet (Toutes Classes)'}</span>
          </button>

          <label style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            {isArMode ? 'القسم :' : 'Classe :'}
          </label>
          <select
            className="input-control"
            value={selectedClass ? selectedClass.id : ''}
            onChange={(e) => {
              const cls = classes.find(c => c.id === e.target.value);
              setSelectedClass(cls || null);
            }}
            style={{ width: 'min(220px, 100%)', flex: '1 1 180px', fontWeight: 700 }}
          >
            <option value="">{isArMode ? '-- اختر قسماً --' : '-- Choisir une classe --'}</option>
            {classes.map(c => {
              const isArClass = c.language === 'ar' || c.level?.includes('arts');
              return (
                <option key={c.id} value={c.id}>
                  {c.name} ({isArClass ? (isArMode ? 'عربي' : 'Arabe') : (isArMode ? 'فرنسي' : 'Français')})
                </option>
              );
            })}
          </select>
        </div>
      </header>

      {/* Notifications */}
      {success && (
        <div className="no-print" style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid var(--emerald)', borderRadius: '12px', padding: '1rem', color: 'var(--emerald)', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <CheckCircle2 size={20} />
          <p style={{ margin: 0, fontWeight: 600, fontSize: '0.9rem' }}>{success}</p>
        </div>
      )}
      {error && (
        <div className="no-print" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid var(--danger)', borderRadius: '12px', padding: '1rem', color: 'var(--danger)', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <CheckCircle2 size={20} />
          <p style={{ margin: 0, fontWeight: 600, fontSize: '0.9rem' }}>{error}</p>
        </div>
      )}

      {/* activeSessionSuggestion Banner */}
      {activeSessionSuggestion && (
        <div className="no-print" style={{ 
          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(139, 92, 246, 0.12) 100%)', 
          border: '1px solid var(--violet)', 
          borderRadius: '16px', 
          padding: '1.25rem', 
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          boxShadow: '0 4px 20px rgba(99, 102, 241, 0.1)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ width: 36, height: 36, borderRadius: '10px', background: 'rgba(99, 102, 241, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--violet)' }}>
              <Clock size={18} />
            </div>
            <div>
              <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-main)' }}>
                {activeSessionSuggestion.class.language === 'ar' ? 'حصة مجدولة حالياً!' : 'Séance en cours détectée !'}
              </h4>
              <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {activeSessionSuggestion.class.language === 'ar' 
                  ? `لديك حصة مع ${activeSessionSuggestion.class.name} (${activeSessionSuggestion.time}) في القاعة ${activeSessionSuggestion.room}` 
                  : `Vous avez un cours prévu avec ${activeSessionSuggestion.class.name} (${activeSessionSuggestion.time}) en Salle ${activeSessionSuggestion.room}`}
              </p>
            </div>
          </div>
          
          <button
            onClick={() => openAddModalForScheduledSlot(
              activeSessionSuggestion.class,
              formatLocalDate(),
              activeSessionSuggestion.displayTime || activeSessionSuggestion.rawSlot
            )}
            className="btn"
            style={{ 
              fontSize: '0.82rem', 
              padding: '0.45rem 1rem', 
              borderRadius: '8px', 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.3rem', 
              boxShadow: 'var(--shadow-sm)' 
            }}
          >
            <Check size={14} />
            {activeSessionSuggestion.class.language === 'ar' ? 'تعبئة دفتر النصوص' : 'Remplir le cahier'}
          </button>
        </div>
      )}

      {/* ── Smart Missing Sessions Alert Banner ── */}
      {schedule && Object.keys(schedule).length > 0 && (
        <div className="no-print" style={{ 
          background: displayMissingSessions.length === 0
            ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(16, 185, 129, 0.08) 100%)'
            : 'linear-gradient(135deg, rgba(245, 158, 11, 0.07) 0%, rgba(217, 119, 6, 0.1) 100%)', 
          border: displayMissingSessions.length === 0
            ? '1px solid rgba(16, 185, 129, 0.35)'
            : '1px solid rgba(217, 119, 6, 0.45)', 
          borderRadius: '14px', 
          padding: '0.85rem 1.15rem', 
          marginBottom: '0.85rem',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.03)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{ 
                width: 36, 
                height: 36, 
                borderRadius: '10px', 
                background: displayMissingSessions.length === 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                color: displayMissingSessions.length === 0 ? 'var(--emerald)' : 'var(--warning)', 
                position: 'relative' 
              }}>
                {displayMissingSessions.length === 0 ? <Check size={18} strokeWidth={3} /> : <Calendar size={18} />}
                {displayMissingSessions.length > 0 && (
                  <span className="animate-pulse" style={{ position: 'absolute', top: -3, right: -3, width: 10, height: 10, borderRadius: '50%', background: 'var(--warning)' }} />
                )}
              </div>
              
              {(() => {
                const activeMonthObj = getAcademicYearMonths().find(m => m.value === missingDaysFilter);
                const monthLabel = activeMonthObj ? (isArMode ? activeMonthObj.labelAr : activeMonthObj.labelFr) : '';
                return (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-main)' }}>
                        {displayMissingSessions.length === 0
                          ? (isArMode ? 'رائع! الحصص مكتملة' : 'Séances au complet !')
                          : (isArMode ? 'تنبيه: حصص غير مسجلة متأخرة!' : 'Séances en retard de saisie !')}
                      </h4>
                      <select
                        value={missingDaysFilter}
                        onChange={e => setMissingDaysFilter(e.target.value)}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.2rem 1.6rem 0.2rem 0.5rem',
                          borderRadius: '8px',
                          border: displayMissingSessions.length === 0
                            ? '1px solid rgba(16, 185, 129, 0.3)'
                            : '1px solid rgba(245, 158, 11, 0.3)',
                          background: 'rgba(255, 255, 255, 0.05)',
                          color: 'var(--text-main)',
                          cursor: 'pointer',
                          outline: 'none',
                          fontWeight: 700,
                          marginLeft: isArMode ? undefined : '0.5rem',
                          marginRight: isArMode ? '0.5rem' : undefined
                        }}
                      >
                        <option value="30days" style={{ background: 'var(--bg-base)', color: 'var(--text-main)' }}>
                          {isArMode ? 'آخر 30 يوماً' : '30 derniers jours'}
                        </option>
                        {getAcademicYearMonths().map(m => (
                          <option key={m.value} value={m.value} style={{ background: 'var(--bg-base)', color: 'var(--text-main)' }}>
                            {isArMode ? m.labelAr : m.labelFr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {displayMissingSessions.length === 0
                        ? (isArMode
                            ? `عمل رائع! جميع حصصك مسجلة بالكامل لشهر ${monthLabel || 'المحدد'}.`
                            : `Excellent travail ! Toutes vos séances sont documentées pour ${monthLabel || 'la période sélectionnée'}.`)
                        : (isArMode 
                            ? (missingDaysFilter === '30days' 
                                ? `لديك ${displayMissingSessions.length} حصص في الـ 30 يوماً الماضية لم يتم ملؤها في دفتر النصوص.` 
                                : `لديك ${displayMissingSessions.length} حصص غير مسجلة في شهر ${monthLabel}.`) 
                            : (missingDaysFilter === '30days'
                                ? `Vous avez ${displayMissingSessions.length} séances programmées dans les 30 derniers jours et non documentées.`
                                : `Vous avez ${displayMissingSessions.length} séances programmées en ${monthLabel} et non documentées.`))}
                    </p>
                  </div>
                );
              })()}
            </div>
            
            {displayMissingSessions.length > 0 && (
              <button
                onClick={() => setMissingPanelOpen(!missingPanelOpen)}
                className="btn-outline"
                style={{ 
                  fontSize: '0.82rem', 
                  padding: '0.45rem 1rem', 
                  borderRadius: '8px', 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '0.3rem',
                  borderColor: 'var(--warning)',
                  color: 'var(--warning)',
                  background: 'transparent'
                }}
              >
                {missingPanelOpen 
                  ? (isArMode ? 'إخفاء الحصص' : 'Masquer la liste') 
                  : (isArMode ? 'عرض الحصص المتأخرة' : 'Voir les séances en retard')}
              </button>
            )}
          </div>

          {/* Collapsible Panel with list of missing sessions */}
          {displayMissingSessions.length > 0 && missingPanelOpen && (
            <div style={{ 
              marginTop: '1.25rem', 
              paddingTop: '1.25rem', 
              borderTop: '1px solid rgba(245, 158, 11, 0.2)',
              display: 'grid', 
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', 
              gap: '0.75rem' 
            }}>
              {displayMissingSessions.map(session => (
                <div key={session.id} style={{ 
                  background: 'var(--bg-glass)', 
                  border: '1px solid var(--border)', 
                  borderRadius: '12px', 
                  padding: '0.85rem 1rem', 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center' 
                }}>
                  <div>
                    <h5 style={{ margin: 0, fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      {session.class.name}
                    </h5>
                    <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {parseLocalDate(session.date).toLocaleDateString(isArMode ? 'ar-MA' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} • {session.time}{session.isDoubleHour ? ' (2h)' : ''}
                    </p>
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-subtle)' }}>
                      {isArMode ? `القاعة : ${session.room}` : `Salle : ${session.room}`}
                    </span>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => openAddModalForScheduledSlot(session.class, session.date, session.time)}
                      className="btn"
                      style={{ 
                        fontSize: '0.75rem', 
                        padding: '0.35rem 0.75rem', 
                        borderRadius: '6px',
                        background: 'var(--warning)',
                        color: '#fff',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.2rem',
                        fontWeight: 750,
                        boxShadow: '0 2px 6px rgba(217, 119, 6, 0.2)'
                      }}
                    >
                      {isArMode ? 'تعبئة' : 'Saisir'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkMissingSessionExcused(session)}
                      title={isArMode ? 'توثيق كحصة ملغاة أو غياب تلاميذ أو نشاط مؤسساتي' : 'Justifier comme séance annulée / absence élèves'}
                      style={{
                        fontSize: '0.72rem',
                        padding: '0.35rem 0.6rem',
                        borderRadius: '6px',
                        background: 'rgba(100, 116, 139, 0.14)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border)',
                        cursor: 'pointer',
                        fontWeight: 700
                      }}
                    >
                      {isArMode ? 'ظرف / ملغاة' : 'Excuser'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Empty State ── */}
      {!selectedClass ? (
        <div className="glass-panel no-print" style={{ padding: '3.5rem 2rem', textAlign: 'center', borderRadius: '24px' }}>
          <ClipboardList size={48} style={{ color: 'var(--text-subtle)', marginBottom: '1.25rem', opacity: 0.4 }} />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '0.5rem' }}>
            {isArMode ? 'لم يتم اختيار أي قسم' : 'Aucune classe sélectionnée'}
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '420px', margin: '0 auto' }}>
            {isArMode
              ? 'يرجى اختيار قسم من القائمة المنسدلة أعلاه لعرض وتدبير دفتر النصوص الخاص به.'
              : 'Veuillez sélectionner une classe dans le menu déroulant en haut à droite pour afficher et gérer son cahier de textes.'}
          </p>
        </div>
      ) : (
        <div style={{ width: '100%' }}>
          
          {/* Left / Main column: Table & Headers */}
          <div>

          {/* Missing Program Notice Banner */}
          {selectedClass && (!selectedClass.program || selectedClass.program.length === 0) && (
            <div className="no-print" style={{ 
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.06) 0%, rgba(217, 119, 6, 0.09) 100%)', 
              border: '1px solid rgba(217, 119, 6, 0.35)', 
              borderRadius: '14px', 
              padding: '0.85rem 1.15rem', 
              marginBottom: '0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.85rem',
              direction: isArMode ? 'rtl' : 'ltr'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: '260px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Sparkles size={18} color="#d97706" />
                </div>
                <div>
                  <h4 style={{ margin: '0 0 0.15rem 0', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    {isArMode ? 'تنبيه: لم يتم بعد تعيين برنامج هذا المستوى (Programme)' : 'Programme du niveau non configuré'}
                  </h4>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    {isArMode 
                      ? 'يعتمد دفتر النصوص على البرنامج الموحد للمستوى مع تتبع مستقل لكل قسم.' 
                      : 'Le cahier s\'appuie sur le programme partagé du niveau avec suivi par classe.'}
                  </p>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleAutoGenerateProgram}
                  className="btn"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    fontSize: '0.8rem', padding: '0.48rem 0.95rem', borderRadius: '9px',
                    background: 'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
                    border: 'none', color: 'white', fontWeight: 700
                  }}
                >
                  <Sparkles size={14} />
                  {isArMode ? 'توليد برنامج المستوى' : 'Générer le programme'}
                </button>
                <Link
                  to={`/admin/classes/${selectedClass.id}?tab=program`}
                  className="btn-outline"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.4rem',
                    fontSize: '0.8rem', padding: '0.48rem 0.95rem', borderRadius: '9px',
                    color: 'var(--text-main)', borderColor: 'var(--border)',
                    background: 'rgba(255,255,255,0.55)'
                  }}
                >
                  <Settings size={14} />
                  {isArMode ? 'إعداد البرنامج' : 'Gérer le programme'}
                </Link>
              </div>
            </div>
          )}
          
          {/* ── Class Header Block (Dotted print style at top) ── */}
          <div className="glass-panel logbook-static-card logbook-header-card">
            <style dangerouslySetInnerHTML={{__html: `
              .logbook-header-card {
                padding: 1.15rem 1.4rem;
                border-radius: 18px;
                margin-bottom: 1rem;
                border: 1px solid var(--border);
              }
              .logbook-toolbar-row {
                display: flex;
                justify-content: space-between;
                align-items: center;
                flex-wrap: wrap;
                gap: 0.9rem 1.25rem;
              }
              .logbook-actions-group {
                display: flex;
                gap: 0.55rem;
                align-items: center;
                flex-wrap: wrap;
              }
              .logbook-action-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 0.42rem;
                height: 38px;
                padding: 0 0.95rem;
                border-radius: 10px;
                font-size: 0.82rem;
                font-weight: 750;
                cursor: pointer;
                transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                white-space: nowrap;
                user-select: none;
                text-decoration: none;
                box-sizing: border-box;
                border: 1.5px solid transparent;
              }
              .logbook-action-btn:hover {
                transform: translateY(-2px);
              }
              .logbook-action-btn:active {
                transform: translateY(0) scale(0.97);
              }

              /* Primary: Ajouter une séance */
              .logbook-btn-primary {
                background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
                color: #ffffff !important;
                border: 1px solid rgba(255, 255, 255, 0.2);
                box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);
              }
              .logbook-btn-primary:hover {
                box-shadow: 0 6px 20px rgba(79, 70, 229, 0.48);
                background: linear-gradient(135deg, #4338ca 0%, #4f46e5 100%);
              }

              /* Remplir auto: Emerald smart fill */
              .logbook-btn-auto {
                background: linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(5, 150, 105, 0.16) 100%);
                border: 1.5px solid rgba(16, 185, 129, 0.45);
                color: var(--emerald, #10b981) !important;
                box-shadow: 0 2px 8px rgba(16, 185, 129, 0.12);
              }
              .logbook-btn-auto:hover {
                background: linear-gradient(135deg, rgba(16, 185, 129, 0.22) 0%, rgba(5, 150, 105, 0.26) 100%);
                border-color: rgba(16, 185, 129, 0.65);
                box-shadow: 0 4px 14px rgba(16, 185, 129, 0.25);
              }

              /* Programme & Progression: Violet subtle */
              .logbook-btn-prog {
                background: rgba(99, 102, 241, 0.08);
                border: 1.5px solid rgba(99, 102, 241, 0.35);
                color: var(--violet, #6366f1) !important;
              }
              .logbook-btn-prog:hover {
                background: rgba(99, 102, 241, 0.16);
                border-color: rgba(99, 102, 241, 0.55);
              }

              /* Imprimer: Neutral glass */
              .logbook-btn-print {
                background: rgba(255, 255, 255, 0.03);
                border: 1.5px solid var(--border, rgba(255, 255, 255, 0.15));
                color: var(--text-main, #0f172a) !important;
              }
              .logbook-btn-print:hover {
                background: rgba(255, 255, 255, 0.08);
                border-color: var(--border-hover, rgba(255, 255, 255, 0.3));
              }

              /* Livre Complet: Master Book official green gradient */
              .logbook-btn-master-book {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff !important;
                border: 1px solid rgba(255, 255, 255, 0.25);
                box-shadow: 0 4px 14px rgba(4, 120, 87, 0.35);
              }
              .logbook-btn-master-book:hover {
                background: linear-gradient(135deg, #047857 0%, #065f46 100%);
                box-shadow: 0 6px 18px rgba(4, 120, 87, 0.5);
              }

              /* Responsive Rules for Mobile */
              @media (max-width: 768px) {
                .logbook-header-card {
                  padding: 1.15rem 1rem !important;
                  border-radius: 16px !important;
                  margin-bottom: 1.25rem !important;
                }
                .logbook-toolbar-row {
                  flex-direction: column !important;
                  align-items: stretch !important;
                  gap: 1rem !important;
                }
                .logbook-actions-group {
                  display: grid !important;
                  grid-template-columns: 1fr 1fr !important;
                  gap: 0.55rem !important;
                  width: 100% !important;
                }
                .logbook-action-btn {
                  width: 100% !important;
                  height: 44px !important;
                  padding: 0 0.4rem !important;
                  font-size: 0.82rem !important;
                  border-radius: 11px !important;
                }
                .logbook-btn-label-long {
                  display: none !important;
                }
                .logbook-btn-label-short {
                  display: inline !important;
                }
              }
              @media (min-width: 769px) {
                .logbook-btn-label-long {
                  display: inline !important;
                }
                .logbook-btn-label-short {
                  display: none !important;
                }
              }
            `}} />
            
            {/* Screen layout */}
            <div className="no-print logbook-toolbar-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.3rem' }}>
                  <button 
                    onClick={() => setManualLanguage(prev => (isArMode ? 'fr' : 'ar'))}
                    title="Cliquez pour basculer la langue d'affichage et d'impression entre l'arabe et le français"
                    style={{ 
                      background: isArMode ? 'linear-gradient(135deg, #d97706 0%, #b45309 100%)' : 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)', 
                      color: 'white', fontWeight: 900, fontSize: '0.75rem', padding: '0.35rem 0.8rem', borderRadius: '8px',
                      border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', boxShadow: '0 2px 6px rgba(0,0,0,0.12)'
                    }}
                  >
                    🌐 {isArMode ? 'خيار عربي (RTL)' : 'Option Français (BIOF)'}
                  </button>
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 900, margin: 0, color: 'var(--text-main)' }}>{selectedClass.name}</h2>
                </div>
                <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>
                  {isArMode ? (
                    <>المستوى : <strong>{selectedClassLevelLabel}</strong> • السنة الدراسية : <strong>{getAcademicYearDates().label}</strong> • الأستاذ : <strong>{profName || 'الأستاذ'}</strong></>
                  ) : (
                    <>Niveau : <strong>{selectedClassLevelLabel}</strong> • Année Scolaire : <strong>{getAcademicYearDates().label}</strong> • Enseignant : <strong>{profName || 'Professeur'}</strong></>
                  )}
                </p>
              </div>

              {/* Action Buttons Toolbar - 2x2 on Mobile, Inline on Desktop */}
              <div className="logbook-actions-group">
                {selectedClass && selectedClass.program && selectedClass.program.length > 0 && (
                  <button
                    onClick={handleOpenAddFromProgram}
                    className="logbook-action-btn logbook-btn-auto"
                    title={isArMode ? 'تعبئة سريعة للحصة التالية من المقرر' : 'Remplir automatiquement la prochaine séance du programme'}
                  >
                    <Sparkles size={16} /> 
                    <span>{isArMode ? 'تعبئة تلقائية' : 'Remplir auto'}</span>
                  </button>
                )}

                <button
                  onClick={handleOpenAddModal}
                  className="logbook-action-btn logbook-btn-primary"
                  title={isArMode ? 'إضافة حصة جديدة في دفتر النصوص' : 'Ajouter manuellement une séance au cahier de textes'}
                >
                  <Plus size={17} strokeWidth={2.5} /> 
                  <span className="logbook-btn-label-long">{isArMode ? 'إضافة حصة' : 'Ajouter une séance'}</span>
                  <span className="logbook-btn-label-short">{isArMode ? 'إضافة حصة' : '+ Séance'}</span>
                </button>

                {selectedClass && selectedClass.program && selectedClass.program.length > 0 && (
                  <button
                    onClick={() => setProgramDrawerOpen(true)}
                    className="logbook-action-btn logbook-btn-prog"
                    title={isArMode ? 'عرض البرنامج الرسمي ومؤشر التقدم' : 'Consulter le programme officiel et la progression'}
                  >
                    <ListOrdered size={16} /> 
                    <span className="logbook-btn-label-long">
                      {isArMode ? `البرنامج والتقدم (${selectedClass.program.length})` : `Programme & Progression (${selectedClass.program.length})`}
                    </span>
                    <span className="logbook-btn-label-short">
                      {isArMode ? `البرنامج (${selectedClass.program.length})` : `Prog. (${selectedClass.program.length})`}
                    </span>
                  </button>
                )}
                
                <button
                  onClick={triggerPrint}
                  className="logbook-action-btn logbook-btn-print"
                  title={isArMode ? 'طباعة دفتر النصوص لهذا القسم' : 'Imprimer le cahier de textes de cette classe'}
                >
                  <Printer size={16} /> 
                  <span>{isArMode ? 'طباعة القسم' : 'Imprimer'}</span>
                </button>
              </div>
            </div>

            {/* Print Dotted Layout (Only visible when printing) */}
            <div className="print-only" style={{ 
              display: 'none', 
              width: '100%', 
              flexDirection: 'column',
              fontFamily: "'UKIJ Merdane', 'Outfit', 'Cairo', sans-serif", 
              color: '#0f172a',
              marginBottom: '1.5rem' 
            }}>
              {/* Top Official Header Card */}
              <div style={{ 
                borderTop: '4px solid #1e3a8a',
                background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)',
                borderRadius: '12px',
                padding: '14px 18px 12px',
                border: '1px solid #e2e8f0',
                marginBottom: '14px',
                boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', direction: isArMode ? 'rtl' : 'ltr' }}>
                  {/* Left Dept */}
                  <div style={{
                    fontSize: '0.72rem',
                    lineHeight: 1.45,
                    color: '#334155',
                    textAlign: isArMode ? 'right' : 'left',
                    borderLeft: isArMode ? 'none' : '3.5px solid #3b82f6',
                    borderRight: isArMode ? '3.5px solid #3b82f6' : 'none',
                    paddingLeft: isArMode ? 0 : '10px',
                    paddingRight: isArMode ? '10px' : 0,
                  }}>
                    {isArMode ? (
                      <>
                        <div style={{ fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', fontSize: '0.78rem', letterSpacing: '0.04em' }}>المملكة المغربية</div>
                        <div style={{ fontWeight: 700, color: '#1e293b' }}>وزارة التربية الوطنية والتعليم الأولي والرياضة</div>
                        <div style={{ color: '#475569', fontWeight: 600 }}>{profAcademy || 'الأكاديمية الجهوية للتربية والتكوين'}</div>
                        <div style={{ color: '#1e3a8a', fontWeight: 800, marginTop: '2px' }}>{profSchool || "مؤسسة L'CONQ للتميز"}</div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', fontSize: '0.78rem', letterSpacing: '0.04em' }}>Royaume du Maroc</div>
                        <div style={{ fontWeight: 700, color: '#1e293b' }}>Ministère de l'Éducation Nationale</div>
                        <div style={{ color: '#475569', fontWeight: 600 }}>{profAcademy || "Académie Régionale de l'Éducation et de la Formation"}</div>
                        <div style={{ color: '#1e3a8a', fontWeight: 800, marginTop: '2px' }}>{profSchool || "Établissement L'CONQ d'Excellence"}</div>
                      </>
                    )}
                  </div>

                  {/* Center Brand & Document Title Banner */}
                  <div style={{ textAlign: 'center', padding: '0 10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ fontSize: '1.85rem', fontWeight: 900, color: '#1e1b4b', letterSpacing: '-0.04em', lineHeight: 1, fontFamily: 'Outfit, sans-serif' }}>
                        L'CONQ
                      </span>
                      <span style={{ fontSize: '0.55rem', fontWeight: 900, letterSpacing: '0.2em', color: '#6366f1', textTransform: 'uppercase', marginTop: '1px' }}>
                        EXCELLENCE ACADÉMIQUE
                      </span>
                    </div>
                    <div style={{
                      fontSize: '0.78rem',
                      fontWeight: 900,
                      color: '#ffffff',
                      background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
                      padding: '5px 16px',
                      borderRadius: '8px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      marginTop: '6px',
                      display: 'inline-block',
                      whiteSpace: 'nowrap',
                      boxShadow: '0 3px 8px rgba(15, 23, 42, 0.18)',
                      border: '1px solid rgba(255,255,255,0.2)'
                    }}>
                      {isArMode ? 'دفتر النصوص الإلكتروني' : 'CAHIER DE TEXTES ÉLECTRONIQUE'}
                    </div>
                    <div style={{ fontSize: '0.58rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '3px' }}>
                      {isArMode ? 'وثيقة رسمية للتتبع التربوي' : 'DOCUMENT OFFICIEL DE SUIVI PÉDAGOGIQUE'}
                    </div>
                  </div>

                  {/* Right Metadata */}
                  <div style={{ textAlign: isArMode ? 'left' : 'right', fontSize: '0.72rem', lineHeight: 1.6 }}>
                    <div>
                      <span style={{ color: '#64748b', fontWeight: 700 }}>{isArMode ? 'السنة الدراسية: ' : 'Année Scolaire : '}</span>
                      <span style={{ background: '#dbeafe', color: '#1e40af', border: '1px solid #bfdbfe', fontWeight: 900, padding: '2px 8px', borderRadius: '5px', fontSize: '0.75rem' }}>
                        {getAcademicYearDates().label}
                      </span>
                    </div>
                    <div style={{ marginTop: '4px', color: '#0f172a', fontWeight: 700 }}>
                      {isArMode ? 'تاريخ الطبع: ' : 'Imprimé le : '} <strong>{new Date().toLocaleDateString('fr-FR')}</strong>
                    </div>
                    <div style={{ marginTop: '2px', background: '#d1fae5', color: '#059669', fontWeight: 900, padding: '1px 7px', borderRadius: '4px', display: 'inline-block', fontSize: '0.65rem' }}>
                      L'CONQ OS 2026
                    </div>
                  </div>
                </div>

                {/* Coordinates Grid */}
                <div className="logbook-meta-grid" style={{ 
                  display: 'grid', 
                  gridTemplateColumns: 'repeat(4, 1fr)', 
                  gap: '8px', 
                  marginTop: '12px',
                  fontSize: '0.75rem',
                  direction: isArMode ? 'rtl' : 'ltr'
                }}>
                  <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem 0.75rem', textAlign: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                    <span style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 800, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {isArMode ? 'المستوى' : 'Niveau'}
                    </span>
                    <strong style={{ color: '#0f172a', fontSize: '0.85rem' }}>{selectedClassLevelLabel}</strong>
                  </div>
                  <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem 0.75rem', textAlign: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                    <span style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 800, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {isArMode ? 'القسم / الفوج' : 'Classe / Groupe'}
                    </span>
                    <strong style={{ color: '#4f46e5', fontSize: '0.85rem' }}>{selectedClass.name}</strong>
                  </div>
                  <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem 0.75rem', textAlign: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                    <span style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 800, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {isArMode ? 'المادة الدراسية' : 'Matière'}
                    </span>
                    <strong style={{ color: '#059669', fontSize: '0.85rem' }}>{selectedClass.subject || 'Mathématiques'}</strong>
                  </div>
                  <div style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', borderRadius: '8px', padding: '0.5rem 0.75rem', textAlign: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.02)' }}>
                    <span style={{ fontSize: '0.6rem', color: '#64748b', fontWeight: 800, display: 'block', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {isArMode ? 'الأستاذ المؤطر' : 'Enseignant'}
                    </span>
                    <strong style={{ color: '#0f172a', fontSize: '0.85rem' }}>{profName || 'Prof. L\'CONQ'}</strong>
                  </div>
                </div>
              </div>

          </div>
          </div>

          {/* ── KPI Summary Strip (Screen Only) ── */}
          <div
            className="no-print"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
              gap: '0.75rem',
              marginBottom: '1rem',
              direction: isArMode ? 'rtl' : 'ltr'
            }}
          >
            <div style={{ padding: '0.85rem 1.05rem', borderRadius: '14px', border: '1px solid var(--border)', borderTop: '3px solid var(--violet)', background: 'var(--bg-card)', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isArMode ? 'الحصص والساعات المنجزة' : 'Séances & Volume horaire'}
              </div>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '0.25rem', fontVariantNumeric: 'tabular-nums' }}>
                {logbookStats.sessionsCount} {isArMode ? 'حصة' : 'séances'} • <span style={{ color: 'var(--violet)' }}>{logbookStats.totalHours}h</span>
              </div>
            </div>

            <div style={{ padding: '0.85rem 1.05rem', borderRadius: '14px', border: '1px solid var(--border)', borderTop: '3px solid #6366f1', background: 'var(--bg-card)', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                <span>{isArMode ? 'نسبة تقدم البرنامج' : 'Progression du programme'}</span>
                <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{logbookStats.programDoneCount}/{logbookStats.programTotalCount}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.25rem' }}>
                <span style={{ fontSize: '1.18rem', fontWeight: 800, color: logbookStats.programPct === 100 ? 'var(--emerald)' : 'var(--violet)', fontVariantNumeric: 'tabular-nums' }}>
                  {logbookStats.programPct}%
                </span>
                <div style={{ flex: 1, height: '6px', borderRadius: '99px', background: 'rgba(99, 102, 241, 0.14)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, logbookStats.programPct)}%`, height: '100%', background: logbookStats.programPct === 100 ? 'var(--emerald)' : 'var(--violet)', borderRadius: '99px' }} />
                </div>
              </div>
            </div>

            <div style={{ padding: '0.85rem 1.05rem', borderRadius: '14px', border: '1px solid var(--border)', borderTop: '3px solid #d97706', background: 'var(--bg-card)', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isArMode ? 'توزيع الحصص (درس / تمارين)' : 'Répartition Cours / Exos'}
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '0.3rem', fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ color: 'var(--violet)' }}>{logbookStats.coursHours}h</span> {isArMode ? 'درس' : 'Cours'} • <span style={{ color: '#d97706' }}>{logbookStats.exercicesHours}h</span> {isArMode ? 'تمارين' : 'Exos'}
              </div>
            </div>

            <div style={{ padding: '0.85rem 1.05rem', borderRadius: '14px', border: '1px solid var(--border)', borderTop: '3px solid var(--emerald)', background: 'var(--bg-card)', boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                {isArMode ? 'الفروض والتقويمات المنجزة' : 'Contrôles réalisés'}
              </div>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--emerald)', marginTop: '0.25rem', fontVariantNumeric: 'tabular-nums' }}>
                {logbookStats.examsCount} <span style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)' }}>({logbookStats.controleHours}h)</span>
              </div>
            </div>
          </div>

          {/* ── Timetable Logbook entries table ── */}
          <div className="glass-panel logbook-static-card" style={{ padding: '1.2rem', borderRadius: '20px', overflowX: 'auto', border: '1px solid var(--border)' }}>
            {/* Search, Filter, Sort & Column visibility bar */}
            <div className="no-print" style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              marginBottom: '0.95rem',
              direction: isArMode ? 'rtl' : 'ltr'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem' }}>
                {/* Search + Period + Component + Sort */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: 1 }}>
                  <div style={{ position: 'relative', minWidth: '190px', flex: '1 1 200px', maxWidth: '280px' }}>
                    <Search size={14} style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', [isArMode ? 'right' : 'left']: '0.65rem', color: 'var(--text-subtle)' }} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder={isArMode ? 'بحث في الأنشطة أو الدروس...' : 'Rechercher une séance ou notion...'}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: isArMode ? '0.42rem 2rem 0.42rem 0.7rem' : '0.42rem 0.7rem 0.42rem 2rem',
                        borderRadius: '10px',
                        border: '1px solid var(--border)',
                        background: 'rgba(255, 255, 255, 0.03)',
                        color: 'var(--text-main)',
                        fontSize: '0.78rem',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <select
                    value={periodFilter}
                    onChange={e => setPeriodFilter(e.target.value)}
                    style={{
                      padding: '0.42rem 0.65rem',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-base)',
                      color: 'var(--text-main)',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    <option value="all">{isArMode ? 'كل السنة الدراسية' : 'Toute l\'année'}</option>
                    <option value="S1">{isArMode ? 'الأسدس الأول (S1)' : '1er Semestre (S1)'}</option>
                    <option value="S2">{isArMode ? 'الأسدس الثاني (S2)' : '2ème Semestre (S2)'}</option>
                    {getAcademicYearMonths().map(m => (
                      <option key={m.value} value={m.value}>
                        {isArMode ? m.labelAr : m.labelFr}
                      </option>
                    ))}
                  </select>

                  <select
                    value={componentFilter}
                    onChange={e => setComponentFilter(e.target.value)}
                    style={{
                      padding: '0.42rem 0.65rem',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-base)',
                      color: 'var(--text-main)',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    <option value="all">{isArMode ? 'جميع المكونات' : 'Tous composants'}</option>
                    <option value="Cours">{isArMode ? 'درس' : 'Cours'}</option>
                    <option value="Exercices">{isArMode ? 'تمارين' : 'Exercices'}</option>
                    <option value="Contrôle">{isArMode ? 'فرض' : 'Contrôle'}</option>
                    <option value="Activité">{isArMode ? 'نشاط' : 'Activité'}</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
                    style={{
                      padding: '0.42rem 0.75rem',
                      borderRadius: '10px',
                      border: '1px solid var(--border)',
                      background: sortOrder === 'desc' ? 'rgba(99, 102, 241, 0.14)' : 'rgba(255, 255, 255, 0.03)',
                      color: sortOrder === 'desc' ? 'var(--violet)' : 'var(--text-main)',
                      fontSize: '0.76rem',
                      fontWeight: 750,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem'
                    }}
                    title={isArMode ? 'ترتيب عرض الحصص في الجدول' : 'Inverser l\'ordre chronologique à l\'écran'}
                  >
                    <ArrowUpDown size={13} />
                    <span>{sortOrder === 'desc' ? (isArMode ? 'الأحدث أولاً' : 'Plus récentes') : (isArMode ? 'الأقدم أولاً' : 'Chronologique')}</span>
                  </button>
                </div>

                {/* CSV Export */}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  style={{
                    padding: '0.42rem 0.85rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    background: 'rgba(16, 185, 129, 0.08)',
                    color: '#059669',
                    fontSize: '0.76rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                  title={isArMode ? 'تصدير سجل القسم بصيغة CSV متوافقة مع Excel' : 'Exporter le cahier en CSV (Excel)'}
                >
                  <Download size={13} />
                  <span>{isArMode ? 'تصدير Excel (CSV)' : 'Exporter CSV'}</span>
                </button>
              </div>

              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.6rem',
                background: 'var(--bg-glass)',
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '0.45rem 0.75rem'
              }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  {isArMode
                    ? `عرض ${displayedEntries.length} من أصل ${entries.length} سجل • الأعمدة الاختيارية (تُطبق على PDF):`
                    : `${displayedEntries.length} / ${entries.length} ligne(s) affichée(s) • Colonnes optionnelles (PDF inclus) :`}
                </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={toggleHoraireCol}
                  style={{
                    padding: '0.28rem 0.75rem',
                    borderRadius: '99px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${showHoraireCol ? 'rgba(16, 185, 129, 0.45)' : 'var(--border)'}`,
                    background: showHoraireCol ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                    color: showHoraireCol ? '#059669' : 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s'
                  }}
                >
                  <span>{showHoraireCol ? '✓' : '+'}</span>
                  <span>{isArMode ? 'عمود التوقيت (Horaire)' : 'Horaire'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleComposantCol}
                  style={{
                    padding: '0.28rem 0.75rem',
                    borderRadius: '99px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: `1px solid ${showComposantCol ? 'rgba(16, 185, 129, 0.45)' : 'var(--border)'}`,
                    background: showComposantCol ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                    color: showComposantCol ? '#059669' : 'var(--text-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s'
                  }}
                >
                  <span>{showComposantCol ? '✓' : '+'}</span>
                  <span>{isArMode ? 'عمود المكون (Composant)' : 'Composant'}</span>
                </button>
              </div>
              </div>
            </div>
            
            {/* Mobile Timeline Cards View (Screen <= 768px only; print uses official table below) */}
            <div className="no-print logbook-mobile-cards" style={{ direction: isArMode ? 'rtl' : 'ltr' }}>
              {displayedEntries.length === 0 ? (
                <div style={{
                  padding: '2rem 1rem',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  background: 'var(--surface-1)',
                  border: '1px solid var(--border)',
                  borderRadius: '16px'
                }}>
                  {entries.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
                      <span>{isArMode ? 'لا توجد حصص تطابق معايير البحث أو التصفية المحددة.' : 'Aucune séance ne correspond aux filtres actifs.'}</span>
                      <button
                        type="button"
                        onClick={() => { setSearchQuery(''); setPeriodFilter('all'); setComponentFilter('all'); }}
                        className="btn-outline"
                        style={{ fontSize: '0.8rem', padding: '0.45rem 1rem', borderRadius: '10px' }}
                      >
                        {isArMode ? 'إعادة ضبط التصفية' : 'Réinitialiser les filtres'}
                      </button>
                    </div>
                  ) : (isArMode ? 'لا توجد حصص مسجلة حالياً. اضغط على "إضافة حصة".' : 'Aucune séance enregistrée. Touchez "+ Séance" pour commencer.')}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {displayedEntries.map(e => (
                    <div
                      key={`mob_${e.id}`}
                      style={{
                        background: e.isHolidayEntry
                          ? 'rgba(16, 185, 129, 0.06)'
                          : e.isAbsenceEntry
                            ? 'rgba(239, 68, 68, 0.06)'
                            : 'var(--surface-1)',
                        border: e.isHolidayEntry
                          ? '1px dashed rgba(16, 185, 129, 0.4)'
                          : e.isAbsenceEntry
                            ? '1px dashed rgba(239, 68, 68, 0.35)'
                            : '1px solid var(--border)',
                        borderRadius: '16px',
                        padding: '0.9rem 1rem',
                        boxShadow: 'var(--shadow-card)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.6rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '0.76rem', fontWeight: 800, color: 'var(--text-main)',
                            background: 'var(--surface-2)', padding: '0.25rem 0.6rem', borderRadius: '8px'
                          }}>
                            📅 {e.displayDate ? e.displayDate : parseLocalDate(e.date).toLocaleDateString('fr-FR')}
                          </span>
                          {showHoraireCol && e.time && e.time !== '—' && (
                            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                              🕒 {e.time}
                            </span>
                          )}
                        </div>
                        {showComposantCol && (
                          <span style={{
                            fontSize: '0.72rem', fontWeight: 800, padding: '0.22rem 0.6rem', borderRadius: '99px',
                            background: e.isHolidayEntry ? 'rgba(16,185,129,0.14)' : e.isAbsenceEntry ? 'rgba(239,68,68,0.14)' : 'var(--violet-soft)',
                            color: e.isHolidayEntry ? '#059669' : e.isAbsenceEntry ? '#dc2626' : 'var(--violet)'
                          }}>
                            {e.isHolidayEntry
                              ? (isArMode ? 'عطلة مدرسية' : 'Vacances')
                              : e.isAbsenceEntry
                                ? (isArMode ? 'رخصة' : 'Absence')
                                : getTranslatedComponent(e.component, isArMode)}
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--text-main)' }}>
                        {e.isHolidayEntry ? (
                          <div style={{ color: '#059669', fontWeight: 800 }}>🌴 {e.customContent.replace(/===/g, '').trim()}</div>
                        ) : e.isAbsenceEntry ? (
                          <div style={{ color: '#dc2626', fontWeight: 800 }}>{e.customContent.replace(/===/g, '').trim()}</div>
                        ) : (
                          renderActivityContent(e.customContent, e.isHeaderSéance)
                        )}
                      </div>

                      {!e.isHolidayEntry && !e.isAbsenceEntry && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', paddingTop: '0.45rem', borderTop: '1px solid var(--border)' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(e)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                              padding: '0.35rem 0.75rem', borderRadius: '9px',
                              border: '1px solid var(--border)', background: 'var(--bg-glass)',
                              color: 'var(--violet)', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer'
                            }}
                          >
                            <Edit size={14} /> {isArMode ? 'تعديل' : 'Modifier'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(e)}
                            style={{
                              display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                              padding: '0.35rem 0.75rem', borderRadius: '9px',
                              border: '1px solid rgba(239,68,68,0.25)', background: 'rgba(239,68,68,0.08)',
                              color: 'var(--danger)', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer'
                            }}
                          >
                            <Trash2 size={14} /> {isArMode ? 'حذف' : 'Supprimer'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Official Desktop & Print Table */}
            <div className="logbook-desktop-table-wrap">
            {/* Arabic Class Table (RTL) */}
            {isArMode ? (
              <table className="notebook-table" style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid var(--border)', direction: 'rtl', textAlign: 'right' }}>
                <thead>
                  {/* Print-only page header repeating row */}
                  <tr className="print-page-header-row" style={{ display: 'none' }}>
                    <th colSpan={visibleLogbookColCount} style={{ 
                      padding: '10px 16px', 
                      backgroundColor: '#f8fafc', 
                      border: '1.5px solid #0f172a',
                      color: '#0f172a',
                      textAlign: 'right',
                      fontFamily: "'Cairo', sans-serif"
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', direction: 'rtl' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: '#4f46e5', fontWeight: 900, fontSize: '1rem', letterSpacing: '-0.02em' }}>L'CONQ</span>
                          <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 600 }}>| دفتر النصوص المنجزة</span>
                        </div>
                        <div style={{ display: 'flex', gap: '24px', fontSize: '0.8rem', fontWeight: 700 }}>
                          <div>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>القسم:</span>
                            <span style={{ marginRight: '6px', color: '#0f172a', background: 'rgba(79, 70, 229, 0.08)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(79, 70, 229, 0.15)' }}>{selectedClass.name}</span>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>المادة:</span>
                            <span style={{ marginRight: '6px', color: '#0f172a', background: 'rgba(16, 185, 129, 0.08)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.15)' }}>{selectedClass.subject || 'الرياضيات'}</span>
                          </div>
                        </div>
                      </div>
                    </th>
                  </tr>
                  <tr style={{ background: getClassColor(selectedClass), borderBottom: `2px solid ${getClassColor(selectedClass)}` }}>
                    <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>التاريخ</th>
                    {showHoraireCol && <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>التوقيت</th>}
                    {showComposantCol && <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>المكون</th>}
                    <th style={{ padding: '0.85rem', width: activityColWidth, fontWeight: 800, border: '1px solid var(--border)', color: '#ffffff' }}>طبيعة الأنشطة المنجزة</th>
                    <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>التوقيع</th>
                    <th className="no-print" style={{ padding: '0.85rem', width: '100px', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>إجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedEntries.map(e => (
                    <tr key={e.id} style={{ borderBottom: '1px solid var(--border)', background: e.isHolidayEntry ? 'rgba(22, 163, 74, 0.02)' : 'transparent' }}>
                      <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif", fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-main)', fontSize: e.displayDate ? '0.8rem' : '0.84rem' }}>
                        {e.displayDate ? e.displayDate : parseLocalDate(e.date).toLocaleDateString('fr-FR')}
                      </td>
                      {showHoraireCol && (
                        <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif", fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>
                          {e.time || '—'}
                        </td>
                      )}
                      {showComposantCol && (
                        <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)' }}>
                          {e.isHolidayEntry ? (
                            <span style={{ background: 'rgba(22, 163, 74, 0.12)', color: '#15803d', padding: '3px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.76rem' }}>
                              عطلة مدرسية
                            </span>
                          ) : e.isAbsenceEntry ? (
                            <span style={{ background: 'rgba(239, 68, 68, 0.12)', color: '#b91c1c', padding: '3px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.76rem' }}>
                              رخصة
                            </span>
                          ) : (
                            getTranslatedComponent(e.component, true)
                          )}
                        </td>
                      )}
                      <td className={e.isHolidayEntry || e.isAbsenceEntry ? "normal-cell" : "squared-grid-cell"} style={{ border: '1px solid var(--border)', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry ? (
                          <div style={{
                            padding: '0.65rem 1rem',
                            background: 'linear-gradient(135deg, rgba(22, 163, 74, 0.09) 0%, rgba(16, 185, 129, 0.04) 100%)',
                            border: '1px dashed rgba(22, 163, 74, 0.4)',
                            borderRadius: '8px',
                            color: '#15803d',
                            fontWeight: 800,
                            textAlign: 'center',
                            fontSize: '0.86rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.5rem'
                          }}>
                            <span>🌴</span>
                            <span>{e.customContent.replace(/===/g, '').trim()}</span>
                          </div>
                        ) : e.isAbsenceEntry ? (
                          <div style={{
                            padding: '0.65rem 1rem',
                            background: 'rgba(239, 68, 68, 0.07)',
                            border: '1px dashed rgba(239, 68, 68, 0.35)',
                            borderRadius: '8px',
                            color: '#b91c1c',
                            fontWeight: 800,
                            textAlign: 'center',
                            fontSize: '0.86rem'
                          }}>
                            {e.customContent.replace(/===/g, '').trim()}
                          </div>
                        ) : (
                          renderActivityContent(e.customContent, e.isHeaderSéance)
                        )}
                      </td>
                      <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry || e.isAbsenceEntry ? (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                        ) : (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '99px',
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            color: '#047857',
                            fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif",
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap'
                          }}>
                            {isArMode ? '✓ موقّع' : '✓ Signé'}
                          </span>
                        )}
                      </td>
                      <td className="no-print" style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry || e.isAbsenceEntry ? (
                          <span style={{ fontSize: '0.75rem', color: e.isHolidayEntry ? '#15803d' : '#b91c1c', fontStyle: 'italic', fontWeight: 700 }}>
                            {e.isHolidayEntry ? 'عطلة' : 'رخصة'}
                          </span>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                            <button onClick={() => handleOpenEditModal(e)} style={{ background: 'transparent', border: 'none', color: 'var(--violet)', cursor: 'pointer', padding: '0.3rem' }} title="Modifier">
                              <Edit size={16} />
                            </button>
                            <button onClick={() => handleDelete(e)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.3rem' }} title="Supprimer">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {displayedEntries.length === 0 && (
                    <tr>
                      <td colSpan={visibleLogbookColCount} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        {entries.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
                            <span>لا توجد حصص تطابق معايير البحث أو التصفية المحددة.</span>
                            <button
                              type="button"
                              onClick={() => { setSearchQuery(''); setPeriodFilter('all'); setComponentFilter('all'); }}
                              className="btn-outline"
                              style={{ fontSize: '0.78rem', padding: '0.35rem 0.9rem', borderRadius: '8px' }}
                            >
                              إعادة ضبط التصفية
                            </button>
                          </div>
                        ) : 'لا توجد حصص مسجلة في دفتر النصوص حالياً. اضغط على "إضافة حصة" لبدء التعبئة.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              /* French Class Table (LTR) */
              <table className="notebook-table" style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid var(--border)', direction: 'ltr', textAlign: 'left' }}>
                <thead>
                  {/* Print-only page header repeating row */}
                  <tr className="print-page-header-row" style={{ display: 'none' }}>
                    <th colSpan={visibleLogbookColCount} style={{ 
                      padding: '10px 16px', 
                      backgroundColor: '#f8fafc', 
                      border: '1.5px solid #0f172a',
                      color: '#0f172a',
                      textAlign: 'left',
                      fontFamily: "'Outfit', sans-serif"
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', direction: 'ltr' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ color: '#4f46e5', fontWeight: 900, fontSize: '1rem', letterSpacing: '-0.02em' }}>L'CONQ</span>
                          <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 600 }}>| Cahier de Textes</span>
                        </div>
                        <div style={{ display: 'flex', gap: '24px', fontSize: '0.8rem', fontWeight: 700 }}>
                          <div>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>Classe :</span>
                            <span style={{ marginLeft: '6px', color: '#0f172a', background: 'rgba(79, 70, 229, 0.08)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(79, 70, 229, 0.15)' }}>{selectedClass.name}</span>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontWeight: 700 }}>Matière :</span>
                            <span style={{ marginLeft: '6px', color: '#0f172a', background: 'rgba(16, 185, 129, 0.08)', padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(16, 185, 129, 0.15)' }}>{selectedClass.subject || 'Mathématiques'}</span>
                          </div>
                        </div>
                      </div>
                    </th>
                  </tr>
                  <tr style={{ background: getClassColor(selectedClass), borderBottom: `2px solid ${getClassColor(selectedClass)}` }}>
                    <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>Date</th>
                    {showHoraireCol && <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>Horaire</th>}
                    {showComposantCol && <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>Composant</th>}
                    <th style={{ padding: '0.85rem', width: activityColWidth, fontWeight: 800, border: '1px solid var(--border)', color: '#ffffff' }}>Nature des activités réalisées</th>
                    <th style={{ padding: '0.85rem', width: '12%', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>Signature</th>
                    <th className="no-print" style={{ padding: '0.85rem', width: '100px', fontWeight: 800, border: '1px solid var(--border)', textAlign: 'center', color: '#ffffff' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedEntries.map(e => (
                    <tr key={e.id} style={{ borderBottom: '1px solid var(--border)', background: e.isHolidayEntry ? 'rgba(22, 163, 74, 0.02)' : 'transparent' }}>
                      <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif", fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-main)', fontSize: e.displayDate ? '0.8rem' : '0.84rem' }}>
                        {e.displayDate ? e.displayDate : parseLocalDate(e.date).toLocaleDateString('fr-FR')}
                      </td>
                      {showHoraireCol && (
                        <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif", fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>
                          {e.time || '—'}
                        </td>
                      )}
                      {showComposantCol && (
                        <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)' }}>
                          {e.isHolidayEntry ? (
                            <span style={{ background: 'rgba(22, 163, 74, 0.12)', color: '#15803d', padding: '3px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.76rem' }}>
                              Vacances scolaires
                            </span>
                          ) : e.isAbsenceEntry ? (
                            <span style={{ background: 'rgba(239, 68, 68, 0.12)', color: '#b91c1c', padding: '3px 8px', borderRadius: '6px', fontWeight: 800, fontSize: '0.76rem' }}>
                              Absence
                            </span>
                          ) : (
                            getTranslatedComponent(e.component, false)
                          )}
                        </td>
                      )}
                      <td className={e.isHolidayEntry || e.isAbsenceEntry ? "normal-cell" : "squared-grid-cell"} style={{ border: '1px solid var(--border)', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry ? (
                          <div style={{
                            padding: '0.65rem 1rem',
                            background: 'linear-gradient(135deg, rgba(22, 163, 74, 0.09) 0%, rgba(16, 185, 129, 0.04) 100%)',
                            border: '1px dashed rgba(22, 163, 74, 0.4)',
                            borderRadius: '8px',
                            color: '#15803d',
                            fontWeight: 800,
                            textAlign: 'center',
                            fontSize: '0.86rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.5rem'
                          }}>
                            <span>🌴</span>
                            <span>{e.customContent.replace(/===/g, '').trim()}</span>
                          </div>
                        ) : e.isAbsenceEntry ? (
                          <div style={{
                            padding: '0.65rem 1rem',
                            background: 'rgba(239, 68, 68, 0.07)',
                            border: '1px dashed rgba(239, 68, 68, 0.35)',
                            borderRadius: '8px',
                            color: '#b91c1c',
                            fontWeight: 800,
                            textAlign: 'center',
                            fontSize: '0.86rem'
                          }}>
                            {e.customContent.replace(/===/g, '').trim()}
                          </div>
                        ) : (
                          renderActivityContent(e.customContent, e.isHeaderSéance)
                        )}
                      </td>
                      <td style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry || e.isAbsenceEntry ? (
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                        ) : (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 8px',
                            borderRadius: '99px',
                            background: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            color: '#047857',
                            fontFamily: isArMode ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'Outfit', sans-serif",
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap'
                          }}>
                            {isArMode ? '✓ موقّع' : '✓ Signé'}
                          </span>
                        )}
                      </td>
                      <td className="no-print" style={{ padding: '0.75rem', border: '1px solid var(--border)', textAlign: 'center', verticalAlign: 'middle' }}>
                        {e.isHolidayEntry || e.isAbsenceEntry ? (
                          <span style={{ fontSize: '0.75rem', color: e.isHolidayEntry ? '#15803d' : '#b91c1c', fontStyle: 'italic', fontWeight: 700 }}>
                            {e.isHolidayEntry ? 'Vacances' : 'Absence'}
                          </span>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                            <button onClick={() => handleOpenEditModal(e)} style={{ background: 'transparent', border: 'none', color: 'var(--violet)', cursor: 'pointer', padding: '0.3rem' }} title="Modifier">
                              <Edit size={16} />
                            </button>
                            <button onClick={() => handleDelete(e)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.3rem' }} title="Supprimer">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {displayedEntries.length === 0 && (
                    <tr>
                      <td colSpan={visibleLogbookColCount} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        {entries.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
                            <span>Aucune séance ne correspond aux filtres actifs.</span>
                            <button
                              type="button"
                              onClick={() => { setSearchQuery(''); setPeriodFilter('all'); setComponentFilter('all'); }}
                              className="btn-outline"
                              style={{ fontSize: '0.78rem', padding: '0.35rem 0.9rem', borderRadius: '8px' }}
                            >
                              Réinitialiser les filtres
                            </button>
                          </div>
                        ) : 'Aucune séance enregistrée pour le moment. Cliquez sur "Ajouter une séance" pour commencer.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
            </div>
            
          </div>

          {/* Dotted Signatures block at bottom (only visible on print) */}
          <div className="print-only" style={{ display: 'none', marginTop: '3.5rem', width: '100%', fontFamily: "'UKIJ Merdane', 'Outfit', 'Cairo', sans-serif" }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', width: '100%', direction: isArMode ? 'rtl' : 'ltr' }}>
              <div style={{ border: '1px dashed #94a3b8', borderRadius: '8px', padding: '1rem', textAlign: 'center', background: '#f8fafc' }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                  {isArMode ? 'توقيع المفتش التربوي' : "Signature de l'Inspecteur"}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '3.5rem' }}>..........................................</div>
              </div>
              <div style={{ border: '1px dashed #94a3b8', borderRadius: '8px', padding: '1rem', textAlign: 'center', background: '#f8fafc' }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                  {isArMode ? 'توقيع رئيس المؤسسة' : "Signature du Directeur"}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '3.5rem' }}>..........................................</div>
              </div>
              <div style={{ border: '1px dashed #94a3b8', borderRadius: '8px', padding: '1rem', textAlign: 'center', background: '#f8fafc' }}>
                <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                  {isArMode ? 'توقيع الأستاذ' : "Signature de l'Enseignant"}
                </div>
                <div style={{ fontSize: '0.8rem', color: '#0f172a', fontWeight: 700, marginTop: '1.5rem', marginBottom: '0.5rem' }}>{profName || 'Professeur'}</div>
                <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '1rem' }}>..........................................</div>
              </div>
            </div>
          </div>

        </div>
      </div>
    )}

      {/* ── Programme & Progression de la classe Drawer (Unified) ── */}
      {programDrawerOpen && (
        <>
          <div 
            onClick={() => setProgramDrawerOpen(false)}
            style={{
              position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)',
              zIndex: 9999, animation: 'fadeInLogbook 0.2s ease-out'
            }}
          />
          <div 
            className="no-print"
            style={{
              position: 'fixed', top: 0, right: isArMode ? 'auto' : 0, left: isArMode ? 0 : 'auto', bottom: 0,
              width: '430px', maxWidth: '92vw', background: 'var(--bg-card)',
              borderLeft: isArMode ? 'none' : '1px solid var(--border)',
              borderRight: isArMode ? '1px solid var(--border)' : 'none',
              boxShadow: '0 0 35px rgba(0,0,0,0.4)', zIndex: 10000,
              padding: '1.75rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem',
              direction: isArMode ? 'rtl' : 'ltr', animation: 'slideInRightLogbook 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '1.18rem', fontWeight: 900, color: 'var(--text-main)', margin: '0 0 0.2rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ListOrdered size={20} color="var(--violet)" />
                  {isArMode ? 'برنامج وتقدم المقرر' : 'Programme & Progression'}
                </h3>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {selectedClass ? `${selectedClass.name} • ${selectedClassLevelLabel} • ${selectedClass.program?.length || 0} ${isArMode ? 'عناصر ببرنامج المستوى' : 'activités (programme du niveau)'}` : ''}
                </p>
              </div>
              <button 
                onClick={() => setProgramDrawerOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.25rem' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Overall Progress Summary Card */}
            {selectedClass?.program && selectedClass.program.length > 0 && (() => {
              const total = selectedClass.program.length;
              const doneCount = selectedClass.program.filter(item => getProgramItemStatus(item).isDone).length;
              const overallPct = Math.round((doneCount / total) * 100);
              return (
                <div style={{
                  background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%)',
                  border: '1px solid var(--border)',
                  borderRadius: '14px',
                  padding: '1rem 1.15rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <CheckCircle2 size={16} color="var(--emerald)" />
                      {isArMode ? 'مستوى الإنجاز العام' : 'Progression Globale'}
                    </span>
                    <span style={{ fontSize: '1.1rem', fontWeight: 900, color: overallPct === 100 ? 'var(--emerald)' : 'var(--violet)' }}>
                      {overallPct}%
                    </span>
                  </div>
                  <div style={{ width: '100%', height: '8px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.08)', overflow: 'hidden' }}>
                    <div style={{
                      width: `${overallPct}%`,
                      height: '100%',
                      borderRadius: '4px',
                      background: overallPct === 100
                        ? 'linear-gradient(90deg, var(--emerald) 0%, #34d399 100%)'
                        : 'linear-gradient(90deg, var(--violet) 0%, var(--emerald) 100%)',
                      transition: 'width 0.4s ease'
                    }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.45rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    <span>{doneCount} / {total} {isArMode ? 'عناصر منجزة' : 'éléments complétés'}</span>
                    <span>{total - doneCount} {isArMode ? 'متبقية' : 'restants'}</span>
                  </div>
                </div>
              );
            })()}

            <style dangerouslySetInnerHTML={{__html: `
              @keyframes fadeInLogbook {
                from { opacity: 0; }
                to { opacity: 1; }
              }
              @keyframes slideInRightLogbook {
                from { transform: translateX(100%); }
                to { transform: translateX(0); }
              }
            `}} />

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingRight: '0.25rem' }}>
              {(!selectedClass?.program || selectedClass.program.length === 0) ? (
                <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <p style={{ fontWeight: 700 }}>{isArMode ? 'لم يتم تحديد برنامج لهذا القسم بعد.' : 'Aucun programme défini.'}</p>
                  <button onClick={handleAutoGenerateProgram} className="btn" style={{ marginTop: '0.75rem', fontSize: '0.8rem' }}>
                    ⚡ {isArMode ? 'توليد البرنامج تلقائياً' : 'Générer le programme'}
                  </button>
                </div>
              ) : (
                selectedClass.program.map((item, pIdx) => {
                  const status = getProgramItemStatus(item);
                  const linkedLesson = item.lessonId ? lessons.find(l => String(l.id) === String(item.lessonId)) : null;
                  const badge = getProgramItemBadge(item, linkedLesson, isArMode);
                  return (
                    <div 
                      key={item.id} 
                      style={{
                        background: 'rgba(255, 255, 255, 0.02)',
                        border: status.isDone ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid var(--border)',
                        borderRadius: '12px', padding: '0.85rem 1rem',
                        display: 'flex', flexDirection: 'column', gap: '0.5rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
                          <span style={{
                            width: '24px', height: '24px', borderRadius: '50%',
                            background: 'var(--bg-glass)', border: '1px solid var(--border)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-muted)', flexShrink: 0
                          }}>
                            {pIdx + 1}
                          </span>
                          <span style={{ fontWeight: 800, fontSize: '0.85rem', color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {formatPlainSelectTitle(item.title)}
                          </span>
                        </div>
                        <span style={{
                          fontSize: '0.68rem', fontWeight: 800,
                          color: status.color, background: status.bg,
                          padding: '0.15rem 0.45rem', borderRadius: '4px', flexShrink: 0
                        }}>
                          {status.label}
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '0.4rem' }}>
                        <span style={{
                          fontSize: '0.65rem', fontWeight: 700,
                          color: badge.color,
                          textTransform: 'uppercase'
                        }}>
                          {badge.icon} {badge.label}
                        </span>
                        {!status.isDone ? (
                          <button
                            type="button"
                            onClick={() => handleOpenAddSpecificProgramItem(item)}
                            className="btn"
                            style={{
                              padding: '0.25rem 0.75rem', fontSize: '0.72rem', borderRadius: '8px',
                              background: 'linear-gradient(135deg, var(--violet) 0%, #4338ca 100%)',
                              border: 'none', fontWeight: 700
                            }}
                          >
                            ⚡ {isArMode ? 'تعبئة في دفتر النصوص' : 'Saisir cette séance'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: 'var(--emerald)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                            <Check size={13} strokeWidth={3} /> {isArMode ? 'منجز' : 'Validé'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {selectedClass && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', textAlign: 'center' }}>
                <Link
                  to={`/admin/classes/${selectedClass.id}?tab=program`}
                  className="btn-outline"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.5rem 1rem', borderRadius: '8px' }}
                >
                  <Settings size={14} /> {isArMode ? 'إعداد وترتيب برنامج القسم' : 'Modifier le programme'}
                </Link>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Add / Edit Séance Modal ── */}
      {modalOpen && (
        <div style={{
          position: 'fixed', 
          inset: 0, 
          background: 'rgba(9, 9, 11, 0.65)', 
          backdropFilter: 'blur(10px)', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          zIndex: 9999, 
          padding: '1rem',
          animation: 'modalFadeIn 0.25s ease'
        }}>
          {/* Custom style overrides for modal controls */}
          <style dangerouslySetInnerHTML={{__html: `
            @keyframes modalFadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes modalScaleIn {
              from { transform: scale(0.96); opacity: 0; }
              to { transform: scale(1); opacity: 1; }
            }
            .modal-input {
              background: rgba(255, 255, 255, 0.02) !important;
              border: 1px solid var(--border) !important;
              color: var(--text-main) !important;
              border-radius: 12px !important;
              padding: 0.75rem 1rem !important;
              font-size: 0.9rem !important;
              transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
              width: 100% !important;
              outline: none !important;
            }
            .modal-input:focus {
              border-color: var(--violet) !important;
              box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.15) !important;
              background: rgba(255, 255, 255, 0.04) !important;
            }
            .modal-close-btn {
              background: transparent;
              border: none;
              color: var(--text-muted);
              cursor: pointer;
              padding: 0.5rem;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              transition: all 0.2s ease;
            }
            .modal-close-btn:hover {
              background: rgba(255, 255, 255, 0.05);
              color: var(--text-main);
              transform: rotate(90deg);
            }
            .quick-tag-btn-ar {
              font-size: 0.75rem !important;
              padding: 0.35rem 0.8rem !important;
              border-radius: 20px !important;
              background: rgba(245, 158, 11, 0.05) !important;
              border: 1px solid rgba(245, 158, 11, 0.2) !important;
              color: var(--warning) !important;
              cursor: pointer !important;
              font-weight: 700 !important;
              transition: all 0.2s ease !important;
            }
            .quick-tag-btn-ar:hover {
              background: rgba(245, 158, 11, 0.12) !important;
              border-color: var(--warning) !important;
              transform: translateY(-1px);
              box-shadow: 0 4px 12px rgba(245, 158, 11, 0.1);
            }
            .quick-tag-btn-fr {
              font-size: 0.75rem !important;
              padding: 0.35rem 0.8rem !important;
              border-radius: 20px !important;
              background: rgba(139, 92, 246, 0.05) !important;
              border: 1px solid rgba(139, 92, 246, 0.2) !important;
              color: var(--violet) !important;
              cursor: pointer !important;
              font-weight: 700 !important;
              transition: all 0.2s ease !important;
            }
            .quick-tag-btn-fr:hover {
              background: rgba(139, 92, 246, 0.12) !important;
              border-color: var(--violet) !important;
              transform: translateY(-1px);
              box-shadow: 0 4px 12px rgba(139, 92, 246, 0.1);
            }
            .modal-save-btn {
              background: linear-gradient(135deg, #8b5cf6 0%, #4f46e5 100%) !important;
              color: #ffffff !important;
              border: none !important;
              box-shadow: 0 4px 15px rgba(139, 92, 246, 0.3) !important;
              transition: all 0.2s ease !important;
              display: inline-flex !important;
              align-items: center !important;
              justify-content: center !important;
              gap: 0.5rem !important;
            }
            .modal-save-btn:hover {
              background: linear-gradient(135deg, #7c3aed 0%, #4338ca 100%) !important;
              transform: translateY(-1px) !important;
              box-shadow: 0 6px 20px rgba(139, 92, 246, 0.4) !important;
            }
          `}} />

          <div className="glass-panel" style={{ 
            maxWidth: '840px', 
            width: '95%', 
            padding: '2.25rem', 
            maxHeight: '92vh', 
            overflowY: 'auto', 
            borderRadius: '24px', 
            border: '1px solid rgba(255, 255, 255, 0.08)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.4)',
            background: 'var(--bg-card)',
            direction: isArMode ? 'rtl' : 'ltr',
            animation: 'modalScaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
          }}>
            
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.75rem' }}>
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 900, margin: 0, color: 'var(--text-main)', letterSpacing: '-0.01em' }}>
                  {editingEntry 
                    ? (isArMode ? "تعديل حصة دفتر النصوص" : "Modifier la séance") 
                    : (isArMode ? "إضافة حصة جديدة" : "Ajouter une séance")}
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {selectedClass?.name} • {getAcademicYearDates().label}
                </p>
              </div>
              <button 
                type="button"
                onClick={handleCloseModal}
                className="modal-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div className="animate-fade-in" style={{ 
                background: 'rgba(239, 68, 68, 0.1)', 
                border: '1px solid var(--danger)', 
                borderRadius: '12px', 
                padding: '0.85rem 1.25rem', 
                color: 'var(--danger)', 
                marginBottom: '1rem', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.6rem', 
                fontSize: '0.85rem' 
              }}>
                <AlertCircle size={18} />
                <p style={{ margin: 0, fontWeight: 700 }}>{modalError}</p>
              </div>
            )}

            {liveOverlapWarning && !modalError && (
              <div className="animate-fade-in" style={{ 
                background: 'rgba(245, 158, 11, 0.12)', 
                border: '1px solid rgba(245, 158, 11, 0.45)', 
                borderRadius: '12px', 
                padding: '0.75rem 1.1rem', 
                color: '#d97706', 
                marginBottom: '1rem', 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.6rem', 
                fontSize: '0.82rem',
                fontWeight: 750
              }}>
                <AlertCircle size={16} />
                <span>
                  {isArMode
                    ? 'تنبيه فوري: توجد حصة أخرى مسجلة في نفس التاريخ وهذا التوقيت لهذا القسم.'
                    : 'Attention : Une autre séance existe déjà pour cette classe à cette date et cet horaire.'}
                </span>
              </div>
            )}

            {lastSessionHomework && (
              <div style={{
                background: 'linear-gradient(135deg, rgba(236, 72, 153, 0.08) 0%, rgba(168, 85, 247, 0.06) 100%)',
                border: '1px solid rgba(236, 72, 153, 0.3)',
                borderRadius: '12px',
                padding: '0.7rem 1rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap'
              }}>
                <div style={{ flex: 1, minWidth: '200px' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#ec4899' }}>
                    {isArMode ? `🏠 تذكير بواجب الحصة السابقة (${lastSessionHomework.entryDate}) :` : `🏠 Rappel devoir séance précédente (${lastSessionHomework.entryDate}) :`}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-main)', marginTop: '0.15rem', fontWeight: 600 }}>
                    {lastSessionHomework.summaryText}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => insertTextToContent(
                    isArMode
                      ? `**تصحيح الواجب المنزلي :** (${lastSessionHomework.homeworkLines[0]})`
                      : `**Correction du travail à faire :** (${lastSessionHomework.homeworkLines[0]})`,
                    true
                  )}
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '0.32rem 0.7rem',
                    borderRadius: '8px',
                    background: 'rgba(236, 72, 153, 0.14)',
                    border: '1px solid rgba(236, 72, 153, 0.35)',
                    color: '#ec4899',
                    cursor: 'pointer'
                  }}
                >
                  + {isArMode ? 'إدراج تصحيح الواجب' : 'Insérer correction'}
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              
              {/* Form Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
                {/* Date */}
                <div className="input-group">
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.45rem' }}>
                    {isArMode ? 'التاريخ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    required
                    className="modal-input"
                    value={formData.date}
                    onChange={e => setFormData(prev => ({ ...prev, date: e.target.value }))}
                  />
                  {(() => {
                    const activeHol = holidays.find(h => 
                      h.startDate && h.endDate && formData.date >= h.startDate && formData.date <= h.endDate
                    );
                    if (!activeHol) return null;
                    return (
                      <div style={{
                        marginTop: '0.45rem',
                        padding: '0.45rem 0.75rem',
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        borderRadius: '8px',
                        color: 'var(--warning)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem'
                      }}>
                        <span>🌴</span>
                        <span>
                          {isArMode 
                            ? `تنبيه: هذا التاريخ يوافق عطلة مدرسية: "${activeHol.label}"`
                            : `Attention : Cette date coïncide avec des vacances scolaires : "${activeHol.label}"`}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                
                {/* Time with Timetable Smart Chips */}
                <div className="input-group">
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.45rem' }}>
                    {isArMode ? 'التوقيت / المدة' : 'Horaire / Durée'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: 08:00 - 10:00"
                    className="modal-input"
                    value={formData.time}
                    onChange={e => setFormData(prev => ({ ...prev, time: e.target.value }))}
                  />

                  {/* Fast Schedule Chips & Standard Presets */}
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                    {scheduledSlotsForDate && scheduledSlotsForDate.length > 0 && scheduledSlotsForDate.map(slot => (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, time: slot.displayTime }))}
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          padding: '0.22rem 0.55rem',
                          borderRadius: '6px',
                          background: formData.time === slot.displayTime ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'rgba(16, 185, 129, 0.12)',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          color: formData.time === slot.displayTime ? '#ffffff' : 'var(--emerald)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.25rem'
                        }}
                        title={isArMode ? `توقيت مقرر في جدول الحصص لهذا اليوم (${slot.dayName})` : `Créneau d'emploi du temps pour ce jour (${slot.dayName})`}
                      >
                        <span>⚡</span>
                        <span>{slot.displayTime}</span>
                        {slot.room && slot.room !== '—' && <span style={{ opacity: 0.85 }}>({slot.room})</span>}
                      </button>
                    ))}
                    {['08:00 - 10:00', '10:00 - 12:00', '14:00 - 16:00', '16:00 - 18:00'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, time: t }))}
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 650,
                          padding: '0.2rem 0.45rem',
                          borderRadius: '6px',
                          background: formData.time === t ? 'rgba(99, 102, 241, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                          border: formData.time === t ? '1px solid var(--violet)' : '1px solid var(--border)',
                          color: formData.time === t ? 'var(--violet)' : 'var(--text-subtle)',
                          cursor: 'pointer'
                        }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Component Pills Selection */}
              <div className="input-group">
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.45rem' }}>
                  {isArMode ? 'المكون (ات)' : 'Composant(s)'}
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                  {[
                    { value: 'Cours', labelAr: 'درس', labelFr: 'Cours' },
                    { value: 'Exercices', labelAr: 'تمارين', labelFr: 'Exercices' },
                    { value: 'Contrôle', labelAr: 'فرض', labelFr: 'Contrôle' },
                    { value: 'Activité', labelAr: 'نشاط', labelFr: 'Activité' }
                  ].map(item => {
                    const isSelected = getSelectedComponents(formData.component).includes(item.value);
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => toggleComponent(item.value)}
                        style={{
                          fontSize: '0.82rem',
                          padding: '0.5rem 1.15rem',
                          borderRadius: '20px',
                          cursor: 'pointer',
                          fontWeight: 700,
                          transition: 'all 0.2s ease',
                          background: isSelected 
                            ? 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)' 
                            : 'rgba(255, 255, 255, 0.04)',
                          border: isSelected ? 'none' : '1px solid rgba(255, 255, 255, 0.08)',
                          color: isSelected ? '#ffffff' : '#a1a1aa',
                          boxShadow: isSelected ? '0 4px 15px rgba(139, 92, 246, 0.3)' : 'none'
                        }}
                      >
                        {isArMode ? item.labelAr : item.labelFr}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Programme Selection (STRICTLY Class Program Items Only) */}
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                    {isArMode ? 'عنصر من مقرر البرنامج الدراسي للقسم :' : 'Élément du programme officiel de la classe :'}
                  </label>
                  {selectedClass?.program && selectedClass.program.length > 0 && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--violet)', fontWeight: 800 }}>
                      ⭐ {selectedClass.program.length} {isArMode ? 'عناصر مقررة' : 'éléments au programme'}
                    </span>
                  )}
                </div>

                {/* Intelligent Continuation Suggestion Banner */}
                {(() => {
                  const suggestion = continuationSuggestion || getContinuationSuggestion();
                  if (!suggestion || !suggestion.progItem || editingEntry) return null;
                  const isCurrentSelected = formData.selectedProgramItemId === suggestion.progItem.id;
                  return (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      padding: '0.65rem 0.95rem',
                      background: suggestion.isContinuation 
                        ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(5, 150, 105, 0.05) 100%)' 
                        : 'linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(139, 92, 246, 0.05) 100%)',
                      border: suggestion.isContinuation 
                        ? '1px solid rgba(16, 185, 129, 0.35)' 
                        : '1px solid rgba(99, 102, 241, 0.35)',
                      borderRadius: '12px',
                      marginBottom: '0.75rem',
                      flexWrap: 'wrap'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                        <span style={{ fontSize: '1.2rem', flexShrink: 0 }}>
                          {suggestion.isContinuation ? '🔄' : '⏩'}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                            {isArMode ? suggestion.reasonAr : suggestion.reasonFr}
                          </div>
                          <div style={{ fontSize: '0.86rem', fontWeight: 900, color: suggestion.isContinuation ? 'var(--emerald)' : 'var(--violet)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {suggestion.progItem.title}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                        {isCurrentSelected ? (
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '0.25rem 0.65rem',
                            borderRadius: '6px',
                            background: suggestion.isContinuation ? 'rgba(16, 185, 129, 0.2)' : 'rgba(99, 102, 241, 0.2)',
                            color: suggestion.isContinuation ? '#059669' : 'var(--violet)',
                            border: suggestion.isContinuation ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(99, 102, 241, 0.4)'
                          }}>
                            ✓ {isArMode ? 'محدد تلقائياً للاستكمال' : 'Appliqué automatiquement'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setFormData(prev => ({
                                ...prev,
                                lessonId: suggestion.progItem.lessonId || '',
                                selectedProgramItemId: suggestion.progItem.id,
                                component: suggestion.suggestedComponent,
                                selectedSections: suggestion.suggestedSections || [],
                                selectedSectionIds: suggestion.suggestedSectionIds || [],
                                customContent: suggestion.suggestedContent || prev.customContent,
                                isHeaderSéance: suggestion.isHeaderSéance || false
                              }));
                            }}
                            style={{
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              padding: '0.3rem 0.75rem',
                              borderRadius: '7px',
                              background: suggestion.isContinuation ? 'var(--emerald)' : 'var(--violet)',
                              color: '#ffffff',
                              border: 'none',
                              cursor: 'pointer',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.15)'
                            }}
                          >
                            ⚡ {isArMode ? 'تطبيق اقتراح الاستكمال' : 'Appliquer la suggestion'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {selectedClass?.program && selectedClass.program.length > 0 ? (
                  <select
                    className="modal-input"
                    value={formData.selectedProgramItemId ? `prog_item_${formData.selectedProgramItemId}` : formData.lessonId}
                    onChange={e => handleLessonChange(e.target.value)}
                  >
                    <option value="">{isArMode ? '-- اختر عنصراً من البرنامج الدراسي للقسم --' : '-- Sélectionner un élément du programme --'}</option>
                    {selectedClass.program.map((item, pIdx) => {
                      const status = getProgramItemStatus(item);
                      const linkedLesson = item.lessonId ? lessons.find(l => String(l.id) === String(item.lessonId)) : null;
                      const badgeMeta = getProgramItemBadge(item, linkedLesson, isArMode);
                      const isSuggested = continuationSuggestion?.progItem?.id === item.id;
                      const statusTag = isSuggested
                        ? (isArMode ? ' ⭐ [مقترح للاستكمال تلقائياً]' : ' ⭐ [Suggéré automatiquement]')
                        : (status.isDone ? (isArMode ? ' ✓ (منجز)' : ' ✓ (Terminé)') : (status.pct > 0 ? ` (${status.pct}%)` : ''));
                      return (
                        <option key={`prog_${item.id}`} value={`prog_item_${item.id}`}>
                          {pIdx + 1}. {badgeMeta.icon} [{badgeMeta.label}] {formatPlainSelectTitle(item.title)}{statusTag}
                        </option>
                      );
                    })}
                    {formData.lessonId && !formData.selectedProgramItemId && (() => {
                      const legacyLsn = lessons.find(l => String(l.id) === String(formData.lessonId));
                      if (!legacyLsn) return null;
                      return (
                        <option value={formData.lessonId}>
                          📖 {formatPlainSelectTitle(legacyLsn.title)}
                        </option>
                      );
                    })()}
                  </select>
                ) : (
                  <div style={{
                    padding: '0.85rem 1rem',
                    background: 'rgba(99, 102, 241, 0.08)',
                    border: '1px dashed rgba(99, 102, 241, 0.35)',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.6rem'
                  }}>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {isArMode ? 'لم يتم ضبط برنامج هذا القسم بعد.' : 'Le programme officiel de cette classe n\'est pas encore configuré.'}
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoGenerateProgram}
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        padding: '0.35rem 0.85rem',
                        borderRadius: '8px',
                        background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                        color: '#ffffff',
                        border: 'none',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(139, 92, 246, 0.3)'
                      }}
                    >
                      ⚡ {isArMode ? 'توليد برنامج المستوى تلقائياً' : 'Générer le programme officiel'}
                    </button>
                  </div>
                )}
                <p style={{ marginTop: '0.35rem', fontSize: '0.72rem', color: 'var(--text-subtle)', margin: '0.35rem 0 0 0' }}>
                  {isArMode 
                    ? '✨ يتم عرض عناصر المقرر الدراسي للقسم حصرياً لتسهيل التسجيل السريع والمنظم.' 
                    : '✨ Seuls les éléments du programme officiel sont présentés pour une saisie rapide et ordonnée.'}
                </p>
              </div>

              {/* Start new Chapter or Exam header toggle */}
              <div 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  gap: '0.75rem', 
                  background: formData.isHeaderSéance 
                    ? 'linear-gradient(135deg, rgba(139, 92, 246, 0.06) 0%, rgba(99, 102, 241, 0.08) 100%)' 
                    : 'rgba(255, 255, 255, 0.01)', 
                  padding: '1rem 1.25rem', 
                  borderRadius: '16px', 
                  border: formData.isHeaderSéance ? '1px solid rgba(139, 92, 246, 0.3)' : '1px solid var(--border)',
                  boxShadow: formData.isHeaderSéance ? '0 4px 15px rgba(139, 92, 246, 0.05)' : 'none',
                  transition: 'all 0.25s ease',
                  cursor: 'pointer'
                }}
                onClick={(e) => {
                  if (e.target.id === 'isHeaderSéance' || e.target.tagName === 'LABEL' || e.target.closest('label')) {
                    return;
                  }
                  const nextChecked = !formData.isHeaderSéance;
                  setFormData(prev => {
                    let customContent = prev.customContent;
                    if (nextChecked) {
                      if (prev.lessonId) {
                        const selectedLesson = lessons.find(l => l.id === prev.lessonId);
                        if (selectedLesson) {
                          customContent = `=== ${formatPlainSelectTitle(selectedLesson.title).toUpperCase()} ===\n` + prev.customContent;
                        }
                      } else if (prev.component === 'Contrôle') {
                        customContent = `=== CONTRÔLE N°1 ===\n` + prev.customContent;
                      } else {
                        customContent = `=== NOUVEAU CHAPITRE ===\n` + prev.customContent;
                      }
                    } else {
                      customContent = prev.customContent.replace(/^===.*===\n?/, '');
                    }
                    return { ...prev, isHeaderSéance: nextChecked, customContent };
                  });
                }}
              >
                <input
                  type="checkbox"
                  id="isHeaderSéance"
                  checked={formData.isHeaderSéance || false}
                  onChange={(e) => {
                    const nextChecked = e.target.checked;
                    setFormData(prev => {
                      let customContent = prev.customContent;
                      if (nextChecked) {
                        if (prev.lessonId) {
                          const selectedLesson = lessons.find(l => l.id === prev.lessonId);
                          if (selectedLesson) {
                            customContent = `=== ${formatPlainSelectTitle(selectedLesson.title).toUpperCase()} ===\n` + prev.customContent;
                          }
                        } else if (prev.component === 'Contrôle') {
                          customContent = `=== CONTRÔLE N°1 ===\n` + prev.customContent;
                        } else {
                          customContent = `=== NOUVEAU CHAPITRE ===\n` + prev.customContent;
                        }
                      } else {
                        customContent = prev.customContent.replace(/^===.*===\n?/, '');
                      }
                      return { ...prev, isHeaderSéance: nextChecked, customContent };
                    });
                  }}
                  style={{ width: '18px', height: '18px', accentColor: 'var(--violet)', cursor: 'pointer' }}
                />
                <label 
                  htmlFor="isHeaderSéance" 
                  style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-main)', cursor: 'pointer', userSelect: 'none', lineHeight: 1.35 }}
                >
                  {isArMode
                    ? 'بداية فصل جديد أو فرض (إظهار عنوان كبير وواضح في الدفتر)'
                    : 'Début de chapitre ou contrôle (Afficher un grand titre centré et élégant)'}
                </label>
              </div>

              {/* Checkbox selector for Sections */}
              {formData.lessonId && (
                <div style={{ background: 'rgba(255, 255, 255, 0.01)', border: '1px solid var(--border)', borderRadius: '16px', padding: '1.25rem' }}>
                  {(() => {
                    const selectedLesson = lessons.find(l => l.id === formData.lessonId);
                    const sections = getNormalizedLessonSections(selectedLesson);
                    if (sections.length === 0) {
                      return (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-subtle)' }}>
                          {isArMode ? 'لا توجد فقرات محددة في هذه الوثيقة.' : 'Aucune section dans cette fiche.'}
                        </span>
                      );
                    }

                    // Hide all sections & Axes already selected in previous sessions for this class & lesson
                    const coverage = getLessonCoverage(formData.lessonId, editingEntry?.id || null);
                    const annotatedSections = sections.map((s, idx) => ({
                      ...s,
                      _origIdx: idx,
                      _secKey: getSectionKey(s, idx),
                      _isCoveredPrev: coverage.isSectionCovered(s, idx),
                    }));
                    const remainingSections = annotatedSections.filter(s => !s._isCoveredPrev);
                    const visibleSections = showCoveredSections ? annotatedSections : remainingSections;

                    const totalCount = sections.length;
                    const remainingCount = remainingSections.length;
                    const coveredCount = totalCount - remainingCount;

                    // Detect block type from text prefix
                    const getBlockType = (s) => {
                      const t = (s.items?.[0]?.text || s.title || '').toLowerCase();
                      if (/^\*\*(activité|نشاط)/.test(t)) return { label: isArMode ? 'نشاط' : 'Activité', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' };
                      if (/^\*\*(définition|تعريف)/.test(t)) return { label: isArMode ? 'تعريف' : 'Déf.', color: '#6366f1', bg: 'rgba(99,102,241,0.12)' };
                      if (/^\*\*(propriété|خاصية)/.test(t)) return { label: isArMode ? 'خاصية' : 'Prop.', color: '#8b5cf6', bg: 'rgba(139,92,246,0.12)' };
                      if (/^\*\*(théorème|مبرهنة)/.test(t)) return { label: isArMode ? 'مبرهنة' : 'Thm.', color: '#ec4899', bg: 'rgba(236,72,153,0.12)' };
                      if (/^\*\*(remarque|ملاحظة)/.test(t)) return { label: isArMode ? 'ملاحظة' : 'Rem.', color: '#64748b', bg: 'rgba(100,116,139,0.12)' };
                      if (/^\*\*(application|تطبيق)/.test(t)) return { label: isArMode ? 'تطبيق' : 'Appl.', color: '#10b981', bg: 'rgba(16,185,129,0.12)' };
                      if (/^\*\*(correction|تصحيح)/.test(t)) return { label: isArMode ? 'تصحيح' : 'Corr.', color: '#ef4444', bg: 'rgba(239,68,68,0.12)' };
                      if (s.type === 'exercise') return { label: isArMode ? 'تمرين' : 'Exo', color: '#f59e0b', bg: 'rgba(245,158,11,0.12)' };
                      return { label: isArMode ? 'درس' : 'Cours', color: '#6366f1', bg: 'rgba(99,102,241,0.12)' };
                    };

                    let lastHeader = null;
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                        {/* Header Banner: Document / Series title */}
                        <div style={{ 
                          display: 'flex', 
                          alignItems: 'center', 
                          justifyContent: 'space-between', 
                          flexWrap: 'wrap', 
                          gap: '0.5rem', 
                          padding: '0.6rem 0.85rem', 
                          background: 'rgba(99, 102, 241, 0.06)', 
                          border: '1px solid rgba(99, 102, 241, 0.2)', 
                          borderRadius: '10px' 
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
                            <BookOpen size={16} color="var(--violet)" style={{ flexShrink: 0 }} />
                            <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {selectedLesson.title}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                            <button
                              type="button"
                              onClick={() => insertTextToContent(`=== ${formatPlainSelectTitle(selectedLesson.title).toUpperCase()} ===\n`)}
                              style={{ 
                                fontSize: '0.68rem', 
                                fontWeight: 700, 
                                padding: '0.2rem 0.5rem', 
                                borderRadius: '6px', 
                                background: 'rgba(99, 102, 241, 0.14)', 
                                border: '1px solid rgba(99, 102, 241, 0.35)', 
                                color: 'var(--violet)', 
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem'
                              }}
                              title={isArMode ? 'إدراج كعنوان رئيسي كبير' : 'Insérer comme grand titre centré'}
                            >
                              <Plus size={11} />
                              {isArMode ? 'عنوان رئيسي' : 'Grand Titre'}
                            </button>
                            <button
                              type="button"
                              onClick={() => insertTextToContent(selectedLesson.title, true)}
                              style={{ 
                                fontSize: '0.68rem', 
                                fontWeight: 700, 
                                padding: '0.2rem 0.5rem', 
                                borderRadius: '6px', 
                                background: 'rgba(255, 255, 255, 0.05)', 
                                border: '1px solid var(--border)', 
                                color: 'var(--text-main)', 
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem'
                              }}
                              title={isArMode ? 'إدراج كسطر نقطي' : 'Insérer comme puce'}
                            >
                              <Plus size={11} />
                              {isArMode ? 'نقطة عنوان' : 'Puce'}
                            </button>
                          </div>
                        </div>

                        {/* Remaining Progress Summary & Bulk Actions */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span style={{
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              padding: '0.22rem 0.65rem',
                              borderRadius: '7px',
                              border: '1px solid rgba(99, 102, 241, 0.35)',
                              background: 'rgba(99, 102, 241, 0.12)',
                              color: 'var(--violet)'
                            }}>
                              {isArMode ? `العناصر المتبقية (${remainingCount} / ${totalCount})` : `Éléments restants (${remainingCount} / ${totalCount})`}
                            </span>
                            {coveredCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowCoveredSections(prev => !prev)}
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '7px',
                                  background: showCoveredSections ? 'rgba(99, 102, 241, 0.14)' : 'rgba(16, 185, 129, 0.1)',
                                  border: showCoveredSections ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid rgba(16, 185, 129, 0.25)',
                                  color: showCoveredSections ? 'var(--violet)' : '#059669',
                                  cursor: 'pointer'
                                }}
                                title={isArMode ? 'تبديل عرض العناصر المنجزة سابقاً' : 'Afficher / masquer les éléments déjà abordés'}
                              >
                                {showCoveredSections
                                  ? (isArMode ? `👁️ إخفاء المنجزة (${coveredCount})` : `👁️ Masquer déjà abordés (${coveredCount})`)
                                  : (isArMode ? `✓ ${coveredCount} منجزة (اضغط لعرضها)` : `✓ ${coveredCount} abordé${coveredCount > 1 ? 's' : ''} (afficher)`)}
                              </button>
                            )}
                          </div>

                          {visibleSections.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                              <button
                                type="button"
                                onClick={() => handleSelectAllVisibleSections(visibleSections)}
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '6px',
                                  background: 'rgba(99, 102, 241, 0.09)',
                                  border: '1px solid rgba(99, 102, 241, 0.25)',
                                  color: 'var(--violet)',
                                  cursor: 'pointer'
                                }}
                              >
                                {isArMode ? 'تحديد الكل' : 'Tout sélectionner'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeselectAllVisibleSections(visibleSections)}
                                style={{
                                  fontSize: '0.68rem',
                                  fontWeight: 600,
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '6px',
                                  background: 'rgba(255, 255, 255, 0.03)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text-subtle)',
                                  cursor: 'pointer'
                                }}
                              >
                                {isArMode ? 'إلغاء التحديد' : 'Tout désélectionner'}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* List of Visible Sections */}
                        {visibleSections.length === 0 ? (
                          <div style={{
                            padding: '1rem',
                            textAlign: 'center',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            color: '#059669',
                            background: 'rgba(16, 185, 129, 0.08)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            borderRadius: '10px'
                          }}>
                            {isArMode
                              ? '✓ تم إنجاز جميع عناصر هذا الدرس في الحصص السابقة'
                              : '✓ Tous les éléments de cette fiche ont été abordés dans les séances précédentes'}
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '280px', overflowY: 'auto', paddingRight: '0.25rem' }}>
                            {visibleSections.map(s => {
                              const secKey = s._secKey;
                              const selectedIds = formData.selectedSectionIds || [];
                              const isChecked = selectedIds.includes(secKey) || (selectedIds.length === 0 && formData.selectedSections.includes(s.title));
                              const isPreviewOpen = !!previewSections[secKey];
                              const blockType = getBlockType(s);
                              const isNewHeader = Boolean(s.section_header && s.section_header !== lastHeader);
                              if (isNewHeader) lastHeader = s.section_header;
                              const showHeader = isNewHeader && (showCoveredSections || !coverage.isHeaderCovered(s.section_header));

                              return (
                                <div key={secKey} style={{ marginBottom: '0.35rem' }}>
                                  {/* Section Header (Axe) — hidden completely if already selected in a previous session */}
                                  {showHeader && (() => {
                                    const headerTitle = s.section_header;
                                    const headerKey = `axe::${headerTitle}`;
                                    const isHeaderChecked = selectedIds.includes(headerKey) || formData.selectedSections.includes(headerTitle);
                                    return (
                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          gap: '0.55rem',
                                          padding: '0.4rem 0.75rem',
                                          marginTop: '0.35rem',
                                          background: isHeaderChecked
                                            ? 'linear-gradient(135deg, rgba(99,102,241,0.14) 0%, rgba(139,92,246,0.08) 100%)'
                                            : 'linear-gradient(135deg, rgba(99,102,241,0.06) 0%, rgba(139,92,246,0.02) 100%)',
                                          borderLeft: `3px solid ${isHeaderChecked ? 'var(--violet)' : 'rgba(99,102,241,0.4)'}`,
                                          borderRadius: '6px',
                                          transition: 'all 0.18s ease'
                                        }}
                                      >
                                        <label
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.55rem',
                                            cursor: 'pointer',
                                            userSelect: 'none',
                                            flex: 1,
                                            margin: 0
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isHeaderChecked}
                                            onChange={() => handleToggleSection(headerTitle, headerKey)}
                                            style={{ accentColor: 'var(--violet)', width: '14px', height: '14px', flexShrink: 0 }}
                                          />
                                          <span style={{
                                            fontSize: '0.75rem',
                                            fontWeight: 900,
                                            color: isHeaderChecked ? 'var(--violet)' : 'rgba(99,102,241,0.7)',
                                            letterSpacing: '0.02em',
                                            flex: 1
                                          }}>
                                            {parseBold(headerTitle)}
                                          </span>
                                        </label>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              insertTextToContent(headerTitle, true);
                                              setFormData(prev => ({
                                                ...prev,
                                                selectedSections: prev.selectedSections.includes(headerTitle)
                                                  ? prev.selectedSections
                                                  : [...prev.selectedSections, headerTitle],
                                                selectedSectionIds: (prev.selectedSectionIds || []).includes(headerKey)
                                                  ? prev.selectedSectionIds
                                                  : [...(prev.selectedSectionIds || []), headerKey]
                                              }));
                                            }}
                                            style={{
                                              background: 'rgba(99, 102, 241, 0.1)',
                                              border: '1px solid rgba(99, 102, 241, 0.25)',
                                              color: 'var(--violet)',
                                              cursor: 'pointer',
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: '0.2rem',
                                              padding: '0.15rem 0.45rem',
                                              borderRadius: '5px',
                                              fontSize: '0.64rem',
                                              fontWeight: 700
                                            }}
                                            title={isArMode ? 'إدراج عنوان المحور' : "Insérer l'axe dans la séance"}
                                          >
                                            <Plus size={10} />
                                            {isArMode ? 'إدراج المحور' : '+ Axe'}
                                          </button>
                                          <span style={{
                                            fontSize: '0.6rem',
                                            fontWeight: 800,
                                            color: 'var(--violet)',
                                            background: 'rgba(99,102,241,0.1)',
                                            padding: '0.1rem 0.4rem',
                                            borderRadius: '4px'
                                          }}>
                                            {isArMode ? 'محور' : 'Axe'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })()}

                                  {/* Section Row */}
                                  <div
                                    style={{
                                      display: 'flex',
                                      flexDirection: 'column',
                                      background: isChecked ? 'rgba(99, 102, 241, 0.08)' : 'rgba(255, 255, 255, 0.01)',
                                      border: isChecked ? '1px solid rgba(99, 102, 241, 0.3)' : '1px solid rgba(255, 255, 255, 0.04)',
                                      borderRadius: '10px',
                                      transition: 'all 0.18s ease',
                                      padding: '0.55rem 0.9rem',
                                      marginTop: '0.2rem'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: '100%' }}>
                                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1, cursor: 'pointer', margin: 0 }}>
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => handleToggleSection(s.title, secKey)}
                                          style={{ accentColor: 'var(--violet)', width: '15px', height: '15px', flexShrink: 0 }}
                                        />
                                        <span style={{
                                          fontWeight: isChecked ? 700 : 500,
                                          fontSize: '0.8rem',
                                          color: isChecked ? 'var(--text-main)' : 'var(--text-muted)',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap'
                                        }}>
                                          {parseBold(s.title)}
                                        </span>
                                      </label>

                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                                        {/* Insert Title Button */}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            insertSectionContent(s, 'title', secKey);
                                          }}
                                          style={{
                                            background: 'rgba(99, 102, 241, 0.08)',
                                            border: '1px solid rgba(99, 102, 241, 0.25)',
                                            color: 'var(--violet)',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.2rem',
                                            padding: '0.2rem 0.45rem',
                                            borderRadius: '6px',
                                            fontSize: '0.65rem',
                                            fontWeight: 700,
                                            transition: 'all 0.2s',
                                          }}
                                          title={isArMode ? 'إدراج عنوان هذا العنصر كنقطة' : 'Insérer le titre comme puce'}
                                        >
                                          <Plus size={10} />
                                          {isArMode ? 'عنوان' : 'Titre'}
                                        </button>

                                        {/* Insert Full Statement / Content Button */}
                                        {(s.content || (s.items && s.items.length > 0)) && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              insertSectionContent(s, 'full', secKey);
                                            }}
                                            style={{
                                              background: 'rgba(16, 185, 129, 0.08)',
                                              border: '1px solid rgba(16, 185, 129, 0.25)',
                                              color: 'var(--emerald)',
                                              cursor: 'pointer',
                                              display: 'flex',
                                              alignItems: 'center',
                                              gap: '0.2rem',
                                              padding: '0.2rem 0.45rem',
                                              borderRadius: '6px',
                                              fontSize: '0.65rem',
                                              fontWeight: 700,
                                              transition: 'all 0.2s',
                                            }}
                                            title={isArMode ? 'إدراج نص المحتوى / التمرين كاملاً' : "Insérer tout l'énoncé"}
                                          >
                                            <Plus size={10} />
                                            {isArMode ? 'نص' : 'Énoncé'}
                                          </button>
                                        )}

                                        {/* Preview Toggle Button */}
                                        {(s.content || (s.items && s.items.length > 0)) && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              toggleSectionPreview(secKey);
                                            }}
                                            style={{
                                              border: 'none',
                                              color: isPreviewOpen ? 'var(--violet)' : 'var(--text-muted)',
                                              cursor: 'pointer',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              padding: '0.25rem',
                                              borderRadius: '6px',
                                              transition: 'all 0.2s',
                                              background: isPreviewOpen ? 'rgba(99, 102, 241, 0.1)' : 'transparent'
                                            }}
                                            title={isArMode ? 'عرض المحتوى والفقرات الفرعية' : 'Voir le contenu et sous-éléments'}
                                          >
                                            {isPreviewOpen ? <EyeOff size={14} /> : <Eye size={14} />}
                                          </button>
                                        )}

                                        {/* Block Type Tag */}
                                        <span style={{
                                          fontSize: '0.66rem',
                                          fontWeight: 800,
                                          color: blockType.color,
                                          background: blockType.bg,
                                          padding: '0.12rem 0.45rem',
                                          borderRadius: '6px',
                                          whiteSpace: 'nowrap'
                                        }}>
                                          {blockType.label}
                                        </span>
                                      </div>
                                    </div>

                                    {/* Content & Sub-items Breakdown Drawer */}
                                    {isPreviewOpen && (s.content || (s.items && s.items.length > 0)) && (
                                      <div style={{
                                        marginTop: '0.55rem',
                                        marginLeft: isArMode ? 0 : '1.8rem',
                                        marginRight: isArMode ? '1.8rem' : 0,
                                        padding: '0.75rem',
                                        background: 'rgba(255, 255, 255, 0.02)',
                                        border: '1px solid var(--border)',
                                        borderRadius: '8px',
                                        fontSize: '0.75rem',
                                        color: 'var(--text-muted)',
                                        maxHeight: '230px',
                                        overflowY: 'auto'
                                      }}>
                                        {/* Drawer Top Toolbar */}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '0.4rem' }}>
                                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-main)' }}>
                                            {isArMode ? 'الفقرات الفرعية والأسئلة (إدراج انتقائي) :' : 'Sous-éléments et questions (insertion sélective) :'}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => insertSectionContent(s, 'full', secKey)}
                                            style={{
                                              fontSize: '0.65rem',
                                              fontWeight: 700,
                                              padding: '0.15rem 0.45rem',
                                              borderRadius: '4px',
                                              background: 'rgba(16, 185, 129, 0.1)',
                                              border: '1px solid rgba(16, 185, 129, 0.3)',
                                              color: 'var(--emerald)',
                                              cursor: 'pointer'
                                            }}
                                          >
                                            <Plus size={10} style={{ display: 'inline', verticalAlign: '-1px' }} />
                                            {isArMode ? 'إدراج كل النص' : 'Insérer tout le texte'}
                                          </button>
                                        </div>

                                        {/* Granular Items / Questions Breakdown */}
                                        {s.items && s.items.length > 0 ? (
                                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                            {s.items.map((it, itIdx) => {
                                              const itemText = it.text || it.content || '';
                                              if (!itemText.trim()) return null;
                                              return (
                                                <div
                                                  key={itIdx}
                                                  style={{
                                                    display: 'flex',
                                                    alignItems: 'flex-start',
                                                    justifyContent: 'space-between',
                                                    gap: '0.5rem',
                                                    padding: '0.4rem 0.55rem',
                                                    background: 'rgba(255, 255, 255, 0.02)',
                                                    borderRadius: '6px',
                                                    border: '1px solid rgba(255, 255, 255, 0.04)'
                                                  }}
                                                >
                                                  <div style={{ flex: 1, minWidth: 0, direction: 'ltr', textAlign: 'left', fontSize: '0.72rem', whiteSpace: 'pre-wrap' }}>
                                                    {renderWithMath(itemText)}
                                                  </div>
                                                  <button
                                                    type="button"
                                                    onClick={() => insertTextToContent(itemText, false)}
                                                    style={{
                                                      fontSize: '0.62rem',
                                                      fontWeight: 700,
                                                      padding: '0.15rem 0.45rem',
                                                      borderRadius: '4px',
                                                      background: 'rgba(99, 102, 241, 0.1)',
                                                      border: '1px solid rgba(99, 102, 241, 0.25)',
                                                      color: 'var(--violet)',
                                                      cursor: 'pointer',
                                                      flexShrink: 0
                                                    }}
                                                    title={isArMode ? 'إدراج هذه الفقرة/السؤال فقط' : 'Insérer cet élément uniquement'}
                                                  >
                                                    + {isArMode ? 'إدراج' : 'Insérer'}
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        ) : (
                                          <div style={{ direction: 'ltr', textAlign: 'left', whiteSpace: 'pre-wrap' }}>
                                            {renderWithMath(getSectionContentString(s))}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Nature of activities realized with Edit & Live Preview Tabs */}
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <label style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-muted)' }}>
                    {isArMode ? 'تفاصيل وأنشطة الحصة المنجزة' : 'Nature des activités réalisées'}
                  </label>
                  {/* Tab Switcher */}
                  <div style={{
                    display: 'flex',
                    background: 'rgba(255, 255, 255, 0.04)',
                    borderRadius: '10px',
                    padding: '2px',
                    border: '1px solid var(--border)'
                  }}>
                    <button
                      type="button"
                      onClick={() => setModalEditorTab('edit')}
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 750,
                        padding: '0.3rem 0.75rem',
                        borderRadius: '8px',
                        border: 'none',
                        cursor: 'pointer',
                        background: modalEditorTab === 'edit' ? 'var(--violet)' : 'transparent',
                        color: modalEditorTab === 'edit' ? '#ffffff' : 'var(--text-muted)',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <span>✍️</span>
                      <span>{isArMode ? 'تحرير' : 'Édition'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalEditorTab('preview')}
                      style={{
                        fontSize: '0.74rem',
                        fontWeight: 750,
                        padding: '0.3rem 0.75rem',
                        borderRadius: '8px',
                        border: 'none',
                        cursor: 'pointer',
                        background: modalEditorTab === 'preview' ? 'var(--violet)' : 'transparent',
                        color: modalEditorTab === 'preview' ? '#ffffff' : 'var(--text-muted)',
                        transition: 'all 0.2s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <span>👁️</span>
                      <span>{isArMode ? 'معاينة بالدفتر' : 'Aperçu Seyès'}</span>
                    </button>
                  </div>
                </div>

                {modalEditorTab === 'edit' ? (
                  <div>
                    {/* 1. Quick Session Templates Bar */}
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '0.4rem', 
                      flexWrap: 'wrap', 
                      marginBottom: '0.55rem', 
                      padding: '0.45rem 0.65rem', 
                      background: 'rgba(99, 102, 241, 0.04)', 
                      borderRadius: '10px', 
                      border: '1px solid rgba(99, 102, 241, 0.15)' 
                    }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--violet)' }}>
                        {isArMode ? '⚡ نماذج جاهزة:' : '⚡ Modèles types :'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate('controle')}
                        style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: '6px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#ef4444', cursor: 'pointer' }}
                      >
                        📑 {isArMode ? 'فرض محروس' : 'Contrôle'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate('correction')}
                        style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#f59e0b', cursor: 'pointer' }}
                      >
                        🔍 {isArMode ? 'تصحيح ودعم' : 'Correction'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate('cours_concept')}
                        style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.25)', color: 'var(--violet)', cursor: 'pointer' }}
                      >
                        📐 {isArMode ? 'بناء المفهوم' : 'Cours & Découverte'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate('exercices_synthese')}
                        style={{ fontSize: '0.68rem', fontWeight: 700, padding: '0.2rem 0.55rem', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', color: 'var(--emerald)', cursor: 'pointer' }}
                      >
                        📝 {isArMode ? 'تمارين وتوليف' : 'Exercices & Synthèse'}
                      </button>
                    </div>

                    {/* 2. Smart Tag Insertion Bar */}
                    <div style={{ 
                      display: 'flex', 
                      flexWrap: 'wrap', 
                      gap: '0.4rem', 
                      marginBottom: '0.55rem', 
                      background: 'rgba(255, 255, 255, 0.02)', 
                      padding: '0.5rem 0.75rem', 
                      borderRadius: '10px', 
                      border: '1px solid var(--border)' 
                    }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-subtle)', fontWeight: 800, alignSelf: 'center', marginRight: '0.2rem' }}>
                        {isArMode ? 'إدراج ذكي مرقم:' : 'Balises intelligentes :'}
                      </span>

                      {/* Numbered Auto-Counters */}
                      <button
                        type="button"
                        onClick={() => handleSmartTagInsert('exercise')}
                        style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.25rem 0.6rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.35)', color: '#d97706', cursor: 'pointer' }}
                        title={isArMode ? 'إدراج تمرين مع ترقيم تلقائي متتالي' : 'Insère Exercice avec numérotation automatique'}
                      >
                        + {isArMode ? 'تمرين (مرقم)' : 'Exercice (auto)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSmartTagInsert('application')}
                        style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.25rem 0.6rem', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.35)', color: 'var(--emerald)', cursor: 'pointer' }}
                        title={isArMode ? 'إدراج تطبيق مع ترقيم تلقائي' : 'Insère Application avec numérotation'}
                      >
                        + {isArMode ? 'تطبيق (مرقم)' : 'Application (auto)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSmartTagInsert('activity')}
                        style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.25rem 0.6rem', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.35)', color: 'var(--violet)', cursor: 'pointer' }}
                        title={isArMode ? 'إدراج نشاط مع ترقيم تلقائي' : 'Insère Activité avec numérotation'}
                      >
                        + {isArMode ? 'نشاط (مرقم)' : 'Activité (auto)'}
                      </button>

                      {/* Pedagogical Badges */}
                      {[
                        { type: 'definition', labelAr: 'تعريف', labelFr: 'Définition' },
                        { type: 'property', labelAr: 'خاصية', labelFr: 'Propriété' },
                        { type: 'theorem', labelAr: 'مبرهنة', labelFr: 'Théorème' },
                        { type: 'example', labelAr: 'مثال', labelFr: 'Exemple' },
                        { type: 'remark', labelAr: 'ملاحظة', labelFr: 'Remarque' },
                        { type: 'correction', labelAr: 'تصحيح', labelFr: 'Correction' },
                        { type: 'synthesis', labelAr: 'خلاصة', labelFr: 'Synthèse' }
                      ].map(badge => (
                        <button
                          key={badge.type}
                          type="button"
                          onClick={() => handleSmartTagInsert(badge.type)}
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '0.22rem 0.5rem',
                            borderRadius: '6px',
                            background: 'rgba(255, 255, 255, 0.04)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-main)',
                            cursor: 'pointer'
                          }}
                        >
                          + {isArMode ? badge.labelAr : badge.labelFr}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => handleSmartTagInsert('homework')}
                        style={{ fontSize: '0.7rem', fontWeight: 800, padding: '0.25rem 0.6rem', borderRadius: '6px', background: 'rgba(236, 72, 153, 0.12)', border: '1px solid rgba(236, 72, 153, 0.35)', color: '#ec4899', cursor: 'pointer' }}
                        title={isArMode ? 'إدراج واجب منزلي مع تمارين الصفحة' : 'Insérer un travail à faire pour la maison'}
                      >
                        🏠 {isArMode ? '+ واجب منزلي' : '+ Devoir'}
                      </button>
                    </div>

                    {/* 3. Quick Math Palette */}
                    <div style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      gap: '0.35rem',
                      marginBottom: '0.65rem',
                      padding: '0.4rem 0.65rem',
                      background: 'rgba(255, 255, 255, 0.015)',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.05)'
                    }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: 750, color: 'var(--text-subtle)', marginRight: '0.25rem' }}>
                        ∑ Math :
                      </span>
                      {[
                        { code: '$f(x)$', label: 'f(x)' },
                        { code: '$\\lim_{x \\to +\\infty}$', label: 'lim' },
                        { code: '$\\frac{a}{b}$', label: 'a/b' },
                        { code: '$\\mathbb{R}$', label: 'ℝ' },
                        { code: '$\\vec{u}$', label: 'u⃗' },
                        { code: '$\\sqrt{x}$', label: '√x' },
                        { code: '$\\in$', label: '∈' },
                        { code: '$\\le$', label: '≤' },
                        { code: '$\\ge$', label: '≥' },
                        { code: '$\\neq$', label: '≠' },
                        { code: '$D_f$', label: 'Df' }
                      ].map(item => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => handleInsertMathSnippet(item.code)}
                          style={{
                            fontSize: '0.72rem',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            padding: '0.18rem 0.45rem',
                            borderRadius: '5px',
                            background: 'rgba(99, 102, 241, 0.08)',
                            border: '1px solid rgba(99, 102, 241, 0.2)',
                            color: 'var(--violet)',
                            cursor: 'pointer'
                          }}
                          title={`Insérer ${item.code}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <textarea
                      ref={contentTextareaRef}
                      required
                      rows={6}
                      placeholder={isArMode ? "اكتب أو أدرج أنشطة الحصة هنا... يدعم KaTeX مثل $f(x)=2x+1$" : "Écrivez les activités réalisées... Compatible LaTeX/KaTeX comme $f(x)=2x+1$"}
                      className="modal-input"
                      value={formData.customContent}
                      onChange={e => {
                        setHasManualContentEdit(true);
                        setFormData(prev => ({ ...prev, customContent: e.target.value }));
                      }}
                      style={{ fontFamily: 'inherit', resize: 'vertical', fontSize: '0.92rem', lineHeight: 1.5 }}
                    />
                  </div>
                ) : (
                  /* Live Seyès Notebook Preview */
                  <div style={{
                    borderRadius: '12px',
                    overflow: 'hidden',
                    border: '1.5px solid #cbd5e1',
                    boxShadow: '0 4px 15px rgba(0, 0, 0, 0.08)',
                    background: '#fafbfd'
                  }}>
                    {/* Seyès Sheet Header */}
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.5rem 1rem',
                      background: 'rgba(99, 102, 241, 0.08)',
                      borderBottom: '1.5px solid #cbd5e1',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: 'var(--text-main)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span>📅 {formData.date}</span>
                        <span>⏰ {formData.time}</span>
                      </div>
                      <div>
                        <span style={{ 
                          padding: '0.2rem 0.6rem', 
                          borderRadius: '6px', 
                          background: 'var(--violet)', 
                          color: '#ffffff', 
                          fontSize: '0.72rem', 
                          fontWeight: 800 
                        }}>
                          {formData.component}
                        </span>
                      </div>
                    </div>

                    {/* Seyès Grid Canvas with margin line */}
                    <div 
                      className="squared-grid-cell"
                      style={{
                        padding: '1.25rem 1.5rem',
                        minHeight: '160px',
                        maxHeight: '340px',
                        overflowY: 'auto',
                        borderLeft: isArMode ? 'none' : '3px solid rgba(239, 68, 68, 0.55)',
                        borderRight: isArMode ? '3px solid rgba(239, 68, 68, 0.55)' : 'none',
                        direction: isArMode ? 'rtl' : 'ltr'
                      }}
                    >
                      {formData.customContent && formData.customContent.trim().length > 0 ? (
                        renderActivityContent(formData.customContent, formData.isHeaderSéance)
                      ) : (
                        <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem', padding: '2rem 1rem' }}>
                          <span>✍️ </span>
                          <span>{isArMode ? 'المحتوى فارغ حالياً. اكتب أو أدرج أنشطة الحصة لمعاينتها فورياً بالدفتر.' : 'Contenu vide. Ajoutez des activités pour voir le rendu sur le cahier Seyès.'}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="btn-outline"
                  style={{ padding: '0.65rem 1.5rem', borderRadius: '12px', background: 'transparent', fontSize: '0.86rem' }}
                >
                  {isArMode ? 'إلغاء' : 'Annuler'}
                </button>
                
                {!editingEntry && (
                  <button
                    type="button"
                    onClick={(e) => handleSubmit(e, true)}
                    style={{
                      padding: '0.65rem 1.5rem',
                      borderRadius: '12px',
                      fontSize: '0.86rem',
                      fontWeight: 800,
                      background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                      color: '#ffffff',
                      border: 'none',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)'
                    }}
                    title={isArMode ? 'حفظ الحصة والانتقال فوراً لتسجيل الحصة الموالية' : 'Enregistre cette séance et prépare directement la suivante'}
                  >
                    <span>⚡</span>
                    <span>{isArMode ? 'حفظ وإضافة الحصة التالية' : 'Enregistrer & Suivante'}</span>
                  </button>
                )}

                <button
                  type="submit"
                  className="btn modal-save-btn"
                  style={{ 
                    padding: '0.65rem 2rem', 
                    borderRadius: '12px', 
                    fontSize: '0.86rem',
                    fontWeight: 800
                  }}
                >
                  <Save size={16} /> {isArMode ? 'حفظ' : 'Enregistrer'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ── Settings Modal (Timetable, Holidays, Absences, Typography & Colors) ── */}
      {settingsModalOpen && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 9, 11, 0.72)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10010,
            padding: '1rem'
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '920px',
              width: '96%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.75rem',
              borderRadius: '24px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
              direction: isArMode ? 'rtl' : 'ltr'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Settings size={20} color="var(--violet)" />
                  {isArMode ? 'إعدادات دفتر النصوص واستعمال الزمن' : 'Paramètres du Cahier de Textes & Emploi du temps'}
                </h3>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {isArMode
                    ? 'ضبط جدول الحصص الأسبوعي، العطل الرسمية، الغيابات، ومظهر الشبكة والخطوط.'
                    : 'Configurez votre emploi du temps, vacances scolaires, absences et style du cahier.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="modal-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
              {[
                { id: 'timetable', labelAr: '📅 استعمال الزمن', labelFr: '📅 Emploi du temps' },
                { id: 'holidays', labelAr: '🌴 العطل المدرسية', labelFr: '🌴 Vacances scolaires' },
                { id: 'absences', labelAr: '🩺 الغيابات والرخص', labelFr: '🩺 Absences / Congés' },
                { id: 'style', labelAr: '🎨 الخطوط والألوان', labelFr: '🎨 Police & Couleurs' }
              ].map(tab => {
                const active = settingsTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSettingsTab(tab.id)}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: '10px',
                      fontSize: '0.82rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: active ? 'none' : '1px solid var(--border)',
                      background: active ? 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)' : 'rgba(255, 255, 255, 0.03)',
                      color: active ? '#ffffff' : 'var(--text-muted)'
                    }}
                  >
                    {isArMode ? tab.labelAr : tab.labelFr}
                  </button>
                );
              })}
            </div>

            {/* Tab 1: Timetable */}
            {settingsTab === 'timetable' && (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '0.5rem', border: '1px solid var(--border)', background: 'rgba(99, 102, 241, 0.08)', textAlign: 'center' }}>
                        {isArMode ? 'اليوم / الحصة' : 'Jour / Horaire'}
                      </th>
                      {ORDERED_TIME_SLOTS.map(slotId => (
                        <th key={slotId} style={{ padding: '0.5rem', border: '1px solid var(--border)', background: 'rgba(99, 102, 241, 0.08)', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {slotId.replace('-', ':00 - ')}:00
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(WEEKDAYS_MAP).map(([dayNum, dayName]) => (
                      <tr key={dayNum}>
                        <td style={{ padding: '0.5rem', border: '1px solid var(--border)', fontWeight: 800, textAlign: 'center', background: 'rgba(255, 255, 255, 0.02)' }}>
                          {dayName}
                        </td>
                        {ORDERED_TIME_SLOTS.map(slotId => {
                          const slotKey = `${dayName}-${slotId}`;
                          const cell = tempSchedule[slotKey] || {};
                          const matchedCls = classes.find(c => c.id === cell.classId || c.name === cell.classId);
                          return (
                            <td key={slotId} style={{ padding: '0.35rem', border: '1px solid var(--border)', minWidth: '105px' }}>
                              <select
                                value={matchedCls ? matchedCls.id : (cell.classId || '')}
                                onChange={e => handleTempScheduleChange(slotKey, 'classId', e.target.value)}
                                style={{ width: '100%', padding: '0.25rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-main)', fontSize: '0.72rem', marginBottom: '0.25rem' }}
                              >
                                <option value="">—</option>
                                {classes.map(c => (
                                  <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                              </select>
                              <input
                                type="text"
                                placeholder={isArMode ? 'القاعة' : 'Salle'}
                                value={cell.room || ''}
                                onChange={e => handleTempScheduleChange(slotKey, 'room', e.target.value)}
                                style={{ width: '100%', padding: '0.2rem 0.3rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-base)', color: 'var(--text-muted)', fontSize: '0.7rem', boxSizing: 'border-box' }}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: Holidays */}
            {settingsTab === 'holidays' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    {isArMode ? `العطل المبرمجة (${tempHolidays.length})` : `Vacances configurées (${tempHolidays.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const official = getOfficialMoroccanHolidays(getAcademicYearDates().label);
                      const existingIds = new Set(tempHolidays.map(h => h.id));
                      const merged = [...tempHolidays, ...official.filter(h => !existingIds.has(h.id))];
                      setTempHolidays(merged);
                    }}
                    style={{ padding: '0.4rem 0.85rem', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', color: '#059669', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}
                  >
                    🌴 {isArMode ? 'استيراد العطل الرسمية المغربية' : 'Importer les vacances officielles (Maroc)'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder={isArMode ? 'اسم العطلة...' : 'Libellé des vacances...'}
                    className="modal-input"
                    value={holidayLabel}
                    onChange={e => setHolidayLabel(e.target.value)}
                  />
                  <input type="date" className="modal-input" value={holidayStart} onChange={e => setHolidayStart(e.target.value)} />
                  <input type="date" className="modal-input" value={holidayEnd} onChange={e => setHolidayEnd(e.target.value)} />
                  <button type="button" onClick={handleAddHoliday} className="btn" style={{ padding: '0.65rem 1rem', borderRadius: '10px' }}>
                    <Plus size={16} />
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '260px', overflowY: 'auto' }}>
                  {tempHolidays.map(h => (
                    <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.55rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'rgba(255, 255, 255, 0.02)' }}>
                      <div>
                        <strong style={{ fontSize: '0.84rem', color: 'var(--text-main)' }}>{h.label}</strong>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginInlineStart: '0.75rem' }}>
                          {h.startDate} → {h.endDate}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTempHolidays(prev => prev.filter(item => item.id !== h.id))}
                        style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.25rem' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 3: Absences */}
            {settingsTab === 'absences' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr 1fr 1fr auto', gap: '0.5rem', alignItems: 'center' }}>
                  <select className="modal-input" value={absenceType} onChange={e => setAbsenceType(e.target.value)}>
                    <option value="Maladie">{isArMode ? 'رخصة مرضية' : 'Maladie'}</option>
                    <option value="Formation">{isArMode ? 'تكوين / لقاء تربوي' : 'Formation'}</option>
                    <option value="Autorisation">{isArMode ? 'إذن بالغياب' : 'Autorisation'}</option>
                  </select>
                  <input
                    type="text"
                    placeholder={isArMode ? 'السبب (اختياري)...' : 'Motif (optionnel)...'}
                    className="modal-input"
                    value={absenceReason}
                    onChange={e => setAbsenceReason(e.target.value)}
                  />
                  <input type="date" className="modal-input" value={absenceStart} onChange={e => setAbsenceStart(e.target.value)} />
                  <input type="date" className="modal-input" value={absenceEnd} onChange={e => setAbsenceEnd(e.target.value)} />
                  <button type="button" onClick={handleAddAbsence} className="btn" style={{ padding: '0.65rem 1rem', borderRadius: '10px' }}>
                    <Plus size={16} />
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '260px', overflowY: 'auto' }}>
                  {tempAbsences.map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.55rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'rgba(255, 255, 255, 0.02)' }}>
                      <div>
                        <strong style={{ fontSize: '0.84rem', color: 'var(--text-main)' }}>{a.type}</strong>
                        {a.reason && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginInlineStart: '0.5rem' }}>({a.reason})</span>}
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginInlineStart: '0.75rem' }}>
                          {a.startDate} → {a.endDate}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTempAbsences(prev => prev.filter(item => item.id !== a.id))}
                        style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.25rem' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: Typography & Colors */}
            {settingsTab === 'style' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    {isArMode ? 'الخط العربي' : 'Police Arabe'}
                  </label>
                  <input type="text" className="modal-input" value={tempArFont} onChange={e => setTempArFont(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    {isArMode ? 'الخط الفرنسي' : 'Police Française'}
                  </label>
                  <input type="text" className="modal-input" value={tempFrFont} onChange={e => setTempFrFont(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    {isArMode ? 'حجم الخط (CSS)' : 'Taille de police (CSS)'}
                  </label>
                  <input type="text" className="modal-input" value={tempBaseFontSize} onChange={e => setTempBaseFontSize(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    {isArMode ? 'ارتفاع السطر / الشبكة (px)' : 'Hauteur ligne / grille (px)'}
                  </label>
                  <input
                    type="number"
                    min={14}
                    max={36}
                    className="modal-input"
                    value={tempGridLineHeight}
                    onChange={e => setTempGridLineHeight(parseInt(e.target.value || '20', 10))}
                  />
                </div>
                {[
                  { label: isArMode ? 'لون الحبر الأساسي' : 'Couleur du texte', val: tempColorInk, set: setTempColorInk },
                  { label: isArMode ? 'لون عنوان الفصل' : 'Couleur Chapitre', val: tempColorChapter, set: setTempColorChapter },
                  { label: isArMode ? 'لون المحاور' : 'Couleur Axe', val: tempColorAxis, set: setTempColorAxis },
                  { label: isArMode ? 'لون التمارين' : 'Couleur Exercice', val: tempColorExercise, set: setTempColorExercise }
                ].map(c => (
                  <div key={c.label}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                      {c.label}
                    </label>
                    <input type="color" value={c.val} onChange={e => c.set(e.target.value)} style={{ width: '100%', height: '40px', borderRadius: '10px', border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer' }} />
                  </div>
                ))}
              </div>
            )}

            {/* Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="btn-outline"
                style={{ padding: '0.6rem 1.25rem', borderRadius: '10px' }}
              >
                {isArMode ? 'إغلاق' : 'Fermer'}
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="btn modal-save-btn"
                style={{ padding: '0.6rem 1.5rem', borderRadius: '10px', fontWeight: 800 }}
              >
                <Save size={15} /> {isArMode ? 'حفظ الإعدادات' : 'Enregistrer les paramètres'}
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
}
