// src/services/homeShowcaseService.js
// Frontend client for the Public Home Showcase & Admin Curation Workspace.

import { localDb } from '../lib/localDbClient';
import { normalizeLevel } from '../utils/levelHelpers';

export const LYCEE_QUALIFIANT_CATALOG = [
  {
    cycleId: '2bac',
    cycleFr: '2ème Année Baccalauréat',
    cycleAr: 'السنة الثانية بكالوريا',
    badge: 'Bac',
    accent: '#6E74E8',
    branches: [
      {
        id: '2bac_pc_svt',
        short: '2Bac PC / SVT',
        labelFr: '2ème Bac Sciences Expérimentales (PC / SVT)',
        labelAr: 'الثانية باك علوم تجريبية (فيزياء / ح.أ)',
        color: '#6E74E8',
        bgSoft: 'rgba(110, 116, 232, 0.12)',
      },
      {
        id: '2bac_sm',
        short: '2Bac SM',
        labelFr: '2ème Bac Sciences Mathématiques (A / B)',
        labelAr: 'الثانية باك علوم رياضية (أ / ب)',
        color: '#52C19E',
        bgSoft: 'rgba(82, 193, 158, 0.12)',
      },
      {
        id: '2bac_arts',
        short: '2Bac Lettres',
        labelFr: '2ème Bac Lettres & Sciences Humaines',
        labelAr: 'الثانية باك آداب وعلوم إنسانية',
        color: '#DFAA56',
        bgSoft: 'rgba(223, 170, 86, 0.12)',
      },
    ],
  },
  {
    cycleId: '1bac',
    cycleFr: '1ère Année Baccalauréat',
    cycleAr: 'السنة الأولى بكالوريا',
    badge: '1Bac',
    accent: '#52C19E',
    branches: [
      {
        id: '1bac_sci',
        short: '1Bac Sci',
        labelFr: '1ère Bac Sciences Expérimentales',
        labelAr: 'الأولى باك علوم تجريبية',
        color: '#6EB0EC',
        bgSoft: 'rgba(110, 176, 236, 0.12)',
      },
      {
        id: '1bac_sm',
        short: '1Bac SM',
        labelFr: '1ère Bac Sciences Mathématiques',
        labelAr: 'الأولى باك علوم رياضية',
        color: '#52C19E',
        bgSoft: 'rgba(82, 193, 158, 0.12)',
      },
      {
        id: '1bac_arts',
        short: '1Bac Lettres',
        labelFr: '1ère Bac Lettres & Sciences Humaines',
        labelAr: 'الأولى باك آداب وعلوم إنسانية',
        color: '#D984A7',
        bgSoft: 'rgba(217, 132, 167, 0.12)',
      },
    ],
  },
  {
    cycleId: 'tc',
    cycleFr: 'Tronc Commun',
    cycleAr: 'الجذع المشترك',
    badge: 'TC',
    accent: '#6EB0EC',
    branches: [
      {
        id: 'common_core_sci',
        short: 'TCS',
        labelFr: 'Tronc Commun Scientifique & Technologique',
        labelAr: 'الجذع المشترك العلمي والتكنولوجي',
        color: '#6EB0EC',
        bgSoft: 'rgba(110, 176, 236, 0.12)',
      },
      {
        id: 'common_core_arts',
        short: 'TCL',
        labelFr: 'Tronc Commun Lettres & Sciences Humaines',
        labelAr: 'الجذع المشترك للآداب والعلوم الإنسانية',
        color: '#DFAA56',
        bgSoft: 'rgba(223, 170, 86, 0.12)',
      },
    ],
  },
];

export const ALL_QUALIFIANT_BRANCHES = LYCEE_QUALIFIANT_CATALOG.flatMap(c =>
  c.branches.map(b => ({ ...b, cycleId: c.cycleId, cycleFr: c.cycleFr, cycleAr: c.cycleAr }))
);

export function classifyShowcaseCategory(docType) {
  const dt = String(docType || '').toLowerCase().trim();
  if (dt === 'exercises' || dt === 'serie' || dt === 'exercice' || dt === 'exercice_synthese' || dt === 'olympiades') return 'exercises';
  if (dt === 'devoir_maison' || dt === 'devoir_libre') return 'devoir_dm';
  if (dt === 'homework' || dt === 'devoir' || dt === 'devoir_prime' || dt === 'national' || dt === 'concours') return 'devoir_ds';
  return 'course';
}

export async function getPublicHomeData() {
  const data = await localDb.get(`/public/home?_t=${Date.now()}`);
  return {
    items: (data?.items || []).map(it => ({
      ...it,
      normalizedLevel: normalizeLevel(it.level),
      chapterKey: it.chapterKey || '',
      category: it.category || classifyShowcaseCategory(it.docType),
    })),
    customChapters: Array.isArray(data?.customChapters) ? data.customChapters : [],
    settings: data?.settings || {},
    branding: data?.branding || {},
    totalApproved: Number(data?.totalApproved || 0),
  };
}

export async function getStudentSyllabus(classId = '') {
  const qs = classId ? `classId=${encodeURIComponent(classId)}&_t=${Date.now()}` : `_t=${Date.now()}`;
  const data = await localDb.get(`/student/syllabus?${qs}`);
  return {
    items: (data?.items || []).map(it => ({
      ...it,
      normalizedLevel: normalizeLevel(it.level),
      chapterKey: it.chapterKey || '',
      category: it.category || classifyShowcaseCategory(it.docType),
    })),
    customChapters: Array.isArray(data?.customChapters) ? data.customChapters : [],
    currentClassChapterKey: data?.currentClassChapterKey || '',
    latestClassTopic: data?.latestClassTopic || '',
  };
}

export async function getPublicLessonById(lessonId) {
  return localDb.get(`/public/lessons/${encodeURIComponent(lessonId)}`);
}

export async function getAdminHomeShowcase() {
  const data = await localDb.get('/admin/home-showcase');
  return {
    items: (data?.items || []).map(it => ({
      ...it,
      normalizedLevel: normalizeLevel(it.level),
      chapterKey: it.chapterKey || '',
      category: it.category || classifyShowcaseCategory(it.docType),
    })),
    customChapters: Array.isArray(data?.customChapters) ? data.customChapters : [],
    settings: data?.settings || {},
  };
}

export async function saveHomeShowcaseApprovals(payload) {
  return localDb.post('/admin/home-showcase/approve', payload);
}

export async function saveOfficialChapter(chapter) {
  return localDb.post('/admin/home-showcase/chapters', chapter);
}

export async function saveHomeShowcaseSettings(settings) {
  return localDb.put('/admin/home-showcase/settings', settings);
}
