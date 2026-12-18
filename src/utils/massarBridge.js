// src/utils/massarBridge.js
// وحدة تصدير واستيراد نقط وتلاميذ منظومة مسار (Massar Integration Engine)

/**
 * توليد ملف CSV متوافق مع منظومة مسار لرفع النقط مباشرة
 * @param {Array} students - قائمة التلاميذ
 * @param {Array} examResults - نتائج الامتحان أو الفرض (اختياري)
 * @param {string} className - اسم الفصل
 */
export function exportToMassarCSV(students = [], examResults = [], className = 'Classe') {
  if (!students || students.length === 0) {
    throw new Error('Aucun élève à exporter vers le fichier Massar');
  }

  // Construction du dictionnaire des notes
  const gradeMap = {};
  examResults.forEach(res => {
    if (res.studentId) gradeMap[res.studentId] = res.score;
    if (res.massarCode) gradeMap[res.massarCode] = res.score;
  });

  const headers = ['Code Massar', 'Nom & Prénom', 'Note /20', 'Appréciation'];

  const rows = students.map(st => {
    const code = st.massarCode || st.codeMassar || st.id || '';
    const name = st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Élève';
    const rawNote = gradeMap[st.id] ?? gradeMap[code] ?? st.note ?? st.score ?? '';
    const noteNum = parseFloat(rawNote);
    const noteStr = isNaN(noteNum) ? '' : noteNum.toFixed(2);

    let appreciation = '';
    if (!isNaN(noteNum)) {
      if (noteNum >= 16) appreciation = 'Excellent';
      else if (noteNum >= 14) appreciation = 'Très bien';
      else if (noteNum >= 12) appreciation = 'Bien';
      else if (noteNum >= 10) appreciation = 'Moyen';
      else appreciation = 'À soutenir';
    }

    return [
      `"${code}"`,
      `"${name}"`,
      `"${noteStr}"`,
      `"${appreciation}"`
    ].join(',');
  });

  // الترويسة بترميز UTF-8 مع BOM ليدعمه Excel بطلاقة
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `Notes_Massar_${className.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * تحليل واستيراد لائحة تلاميذ مسار من ملف CSV/Excel
 */
export function parseMassarCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length <= 1) return [];

  const students = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim());
    if (cols.length >= 2 && cols[0]) {
      students.push({
        massarCode: cols[0],
        name: cols[1] || 'Nouvel élève',
        note: cols[2] || '',
        appreciation: cols[3] || ''
      });
    }
  }
  return students;
}

const isMassarHeaderCell = (val) => {
  const v = String(val || '').toLowerCase().trim();
  return (
    v.includes('مسار') ||
    v.includes('massar') ||
    v.includes('رقم التلميذ') ||
    v.includes('رقم التلميد') ||
    v.includes('الرقم الوطني') ||
    v.includes('c.n.e') ||
    v.includes('cne') ||
    v.includes('code élève') ||
    v.includes('code eleve') ||
    v.includes('code éléve') ||
    v.includes("code de l'élève") ||
    v.includes('code de l’élève')
  );
};

const isNameHeaderCell = (val) => {
  const v = String(val || '').toLowerCase().trim();
  return (
    v.includes('إسم التلميذ') ||
    v.includes('اسم التلميذ') ||
    v.includes('إسم التلميد') ||
    v.includes('اسم التلميد') ||
    v.includes('الاسم والنسب') ||
    v.includes('الاسم الكامل') ||
    v.includes('nom') ||
    v.includes('prénom') ||
    v.includes('prenom') ||
    v.includes('élève') ||
    v.includes('eleve')
  );
};

const isDobHeaderCell = (val) => {
  const v = String(val || '').toLowerCase().trim();
  return (
    v.includes('تاريخ') ||
    v.includes('ازدياد') ||
    v.includes('إزدياد') ||
    v.includes('ميلاد') ||
    v.includes('naissance') ||
    v.includes('né') ||
    v.includes('ne le')
  );
};

const isNumberHeaderCell = (val) => {
  const v = String(val || '').toLowerCase().trim();
  return (
    v === 'n°' ||
    v === 'n' ||
    v === 'no' ||
    v === 'num' ||
    v.includes('numéro') ||
    v.includes('numero') ||
    v.includes('ordre') ||
    v.includes('الرقم الترتيبي') ||
    v === 'ر.ت' ||
    v === 'الرقم'
  );
};

const formatMassarDob = (rawDob) => {
  if (!rawDob) return '01/01/2009';
  if (typeof rawDob === 'number' && rawDob > 20000 && rawDob < 60000) {
    // Excel serial date
    const utcDays = Math.floor(rawDob - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    const d = String(date.getUTCDate()).padStart(2, '0');
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${date.getUTCFullYear()}`;
  }
  if (rawDob instanceof Date && !isNaN(rawDob.getTime())) {
    const d = String(rawDob.getDate()).padStart(2, '0');
    const m = String(rawDob.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}/${rawDob.getFullYear()}`;
  }
  return String(rawDob).trim() || '01/01/2009';
};

/**
 * Analyse une matrice de lignes issue d'un fichier Excel/CSV Massar
 * et extrait la liste structurée des élèves avec numéro d'ordre, code Massar, nom et date de naissance.
 */
export function parseMassarRosterRows(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Le fichier Massar est vide.');
  }

  let headerRowIdx = -1;
  let massarColIdx = -1;
  let nameColIdx = -1;
  let dobColIdx = -1;
  let numColIdx = -1;

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    let foundMassar = -1;
    let foundName = -1;
    let foundDob = -1;
    let foundNum = -1;

    for (let c = 0; c < row.length; c++) {
      const val = row[c];
      if (val === undefined || val === null || String(val).trim() === '') continue;
      if (foundMassar === -1 && isMassarHeaderCell(val)) foundMassar = c;
      if (foundName === -1 && isNameHeaderCell(val)) foundName = c;
      if (foundDob === -1 && isDobHeaderCell(val)) foundDob = c;
      if (foundNum === -1 && isNumberHeaderCell(val)) foundNum = c;
    }

    if (foundMassar !== -1 && foundName !== -1) {
      headerRowIdx = r;
      massarColIdx = foundMassar;
      nameColIdx = foundName;
      dobColIdx = foundDob;
      numColIdx = foundNum;
      break;
    }
  }

  // Fallback pour export standard Massar (lignes 17+, col C Massar, col D Nom, col E Naissance)
  if (headerRowIdx === -1) {
    headerRowIdx = Math.min(16, rows.length > 2 ? 0 : -1);
    // Détection par motif Code Massar (lettre + 7-12 chiffres) si pas d'en-tête standard
    let detectedByPattern = false;
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      const row = rows[r] || [];
      for (let c = 0; c < row.length; c++) {
        const cell = String(row[c] || '').replace(/\s+/g, '').toUpperCase();
        if (/^[A-Z]\d{8,11}$/.test(cell)) {
          headerRowIdx = r - 1;
          massarColIdx = c;
          nameColIdx = c + 1 < row.length ? c + 1 : 0;
          dobColIdx = c + 2 < row.length ? c + 2 : -1;
          if (c > 0 && /^\d{1,3}$/.test(String(row[c - 1] || '').trim())) {
            numColIdx = c - 1;
          }
          detectedByPattern = true;
          break;
        }
      }
      if (detectedByPattern) break;
    }
    if (!detectedByPattern) {
      headerRowIdx = 16;
      massarColIdx = 2;
      nameColIdx = 3;
      dobColIdx = 4;
      numColIdx = 1;
    }
  }

  const parsed = [];
  const seenCodes = new Set();

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;

    const rawMassar = String(row[massarColIdx] ?? '').replace(/\s+/g, '').toUpperCase();
    const isStrictMassar = /^[A-Z]\d{7,12}$/.test(rawMassar);
    const isNumeric = /^\d{5,12}$/.test(rawMassar);
    const isAlphaCode =
      rawMassar.length >= 5 &&
      !rawMassar.includes('CODE') &&
      !rawMassar.includes('MASSAR') &&
      !rawMassar.includes('رقم') &&
      !rawMassar.includes('تلميذ');

    if (!rawMassar || (!isStrictMassar && !isNumeric && !isAlphaCode)) continue;
    if (seenCodes.has(rawMassar)) continue;
    seenCodes.add(rawMassar);

    const name = String(row[nameColIdx] ?? '').trim() || 'Élève Sans Nom';
    const dob = dobColIdx !== -1 ? formatMassarDob(row[dobColIdx]) : '01/01/2009';
    const rawNum = numColIdx !== -1 ? parseInt(String(row[numColIdx] ?? '').trim(), 10) : NaN;
    const studentNumber = Number.isInteger(rawNum) && rawNum > 0 ? rawNum : parsed.length + 1;

    parsed.push({
      studentNumber,
      massarCode: rawMassar,
      name,
      dob,
    });
  }

  if (parsed.length === 0) {
    throw new Error('Aucun élève avec un code Massar valide n’a été détecté dans ce fichier.');
  }

  return parsed;
}

/**
 * Lit un fichier Massar (.xlsx, .xls, .csv) côté navigateur et retourne la liste d'élèves extraite.
 */
export async function parseMassarRosterFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné.');
  const ext = (file.name || '').toLowerCase().split('.').pop();

  if (ext === 'csv' || ext === 'txt') {
    const text = await file.text();
    const sep = text.includes(';') ? ';' : text.includes('\t') ? '\t' : ',';
    const rows = text
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map((line) => line.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()));
    return parseMassarRosterRows(rows);
  }

  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  const workbook = XLSX.read(data, { type: 'array', cellDates: true });
  const firstSheet = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
  return parseMassarRosterRows(rows);
}

/**
 * Calcule la synchronisation sécurisée de la liste d'élèves sans toucher au programme, notes ou devoirs.
 */
export function computeMassarRosterSync(currentStudents = [], parsedStudents = [], options = {}) {
  const {
    classId = '',
    school = 'Établissement Scolaire',
    className = classId,
    removeMissing = false,
    useFileNumbers = true,
  } = options;

  const existingByCode = new Map();
  (currentStudents || []).forEach((st, idx) => {
    const code = String(st.massarCode || st.id || '').replace(/\s+/g, '').toUpperCase();
    if (code) {
      existingByCode.set(code, { ...st, fallbackIndex: idx + 1 });
    }
  });

  const nextStudents = [];
  const added = [];
  const updated = [];
  const matchedCodes = new Set();

  parsedStudents.forEach((p, idx) => {
    const code = String(p.massarCode || '').replace(/\s+/g, '').toUpperCase();
    if (!code) return;
    matchedCodes.add(code);

    const existing = existingByCode.get(code);
    if (existing) {
      const preservedNum = Number(existing.studentNumber ?? existing.numero);
      const nextNum = useFileNumbers
        ? (p.studentNumber || idx + 1)
        : (Number.isFinite(preservedNum) && preservedNum > 0 ? preservedNum : (p.studentNumber || idx + 1));

      const merged = {
        ...existing,
        id: existing.id || code,
        massarCode: code,
        name: p.name || existing.name,
        dob: p.dob || existing.dob || '01/01/2009',
        email: existing.email || `${code.toLowerCase()}@lconq.ma`,
        classId: classId || existing.classId,
        studentNumber: nextNum,
      };
      delete merged.fallbackIndex;
      nextStudents.push(merged);
      updated.push(merged);
    } else {
      const dobClean = p.dob || '01/01/2009';
      const newSt = {
        id: code,
        massarCode: code,
        name: p.name || 'Élève',
        dob: dobClean,
        email: `${code.toLowerCase()}@lconq.ma`,
        role: 'student',
        tier: 'premium',
        school,
        classId,
        className,
        studentNumber: p.studentNumber || idx + 1,
        crm: {
          stage: 'Lead',
          notes: [`Synchronisé via Massar (${className}). Date de Naissance : ${dobClean}`],
          reminders: [],
          interactions: [],
        },
      };
      nextStudents.push(newSt);
      added.push(newSt);
    }
  });

  const missing = [];
  (currentStudents || []).forEach((st) => {
    const code = String(st.massarCode || st.id || '').replace(/\s+/g, '').toUpperCase();
    if (code && !matchedCodes.has(code)) {
      missing.push(st);
      if (!removeMissing) {
        const preservedNum = Number(st.studentNumber ?? st.numero);
        nextStudents.push({
          ...st,
          studentNumber: Number.isFinite(preservedNum) && preservedNum > 0 ? preservedNum : 0,
        });
      }
    }
  });

  const { students: normalizedNext } = normalizeUniqueStudentNumbers(nextStudents);

  return {
    nextStudents: normalizedNext,
    added,
    updated,
    missing,
  };
}

/**
 * Garantit que chaque élève dispose d'un numéro unique (> 0),
 * en conservant les numéros valides uniques et en comblant sans doublons.
 */
export function normalizeUniqueStudentNumbers(studentsList = []) {
  const used = new Set();
  let changed = false;

  const firstPass = (studentsList || []).map((st) => {
    const raw = Number(st?.studentNumber ?? st?.numero);
    const valid = Number.isInteger(raw) && raw > 0 && !used.has(raw);
    if (valid) {
      used.add(raw);
      return { ...st, studentNumber: raw };
    }
    changed = true;
    return { ...st, studentNumber: null };
  });

  let nextFree = 1;
  const students = firstPass.map((st) => {
    if (st.studentNumber !== null) return st;
    while (used.has(nextFree)) nextFree += 1;
    used.add(nextFree);
    const assigned = nextFree;
    nextFree += 1;
    return { ...st, studentNumber: assigned };
  });

  return { students, changed };
}
