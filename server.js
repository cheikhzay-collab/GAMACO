import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import {
  getExtractionTasks,
  getExtractionTaskById,
  createExtractionTask,
  retryExtractionTask,
  deleteExtractionTask
} from './companionExtractionWorker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env if present
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const envLines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of envLines) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const k = match[1].trim();
        let val = (match[2] || '').trim();
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
        if (val && !process.env[k]) {
          process.env[k] = val;
        }
      }
    }
  }
} catch (_) { }

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.join(__dirname, 'data');
const DIST_DIR = path.join(__dirname, 'dist');

// ── Security: Dynamic Cryptographic Session Secret, HMAC-SHA256 & scrypt ──
let runtimeAuthSecret = process.env.AUTH_SECRET || '';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const loginAttemptMap = new Map(); // key -> { count, firstAt, lockedUntil }

const getClientIp = (req) => {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
};

const checkLoginRateLimit = (ip, email = '') => {
  const now = Date.now();
  const keys = [`ip:${ip}`, email ? `acct:${ip}:${email.toLowerCase().trim()}` : null].filter(Boolean);
  for (const k of keys) {
    const rec = loginAttemptMap.get(k);
    if (!rec) continue;
    if (rec.lockedUntil && now < rec.lockedUntil) {
      const waitMin = Math.max(1, Math.ceil((rec.lockedUntil - now) / 60000));
      return { blocked: true, waitMin };
    }
    if (now - rec.firstAt > LOGIN_LOCKOUT_MS) {
      loginAttemptMap.delete(k);
    }
  }
  return { blocked: false, waitMin: 0 };
};

const recordFailedLogin = (ip, email = '') => {
  const now = Date.now();
  const updates = [
    { key: `ip:${ip}`, limit: MAX_LOGIN_FAILURES * 3 },
    ...(email ? [{ key: `acct:${ip}:${email.toLowerCase().trim()}`, limit: MAX_LOGIN_FAILURES }] : []),
  ];
  for (const { key, limit } of updates) {
    const cur = loginAttemptMap.get(key);
    if (!cur || now - cur.firstAt > LOGIN_LOCKOUT_MS) {
      loginAttemptMap.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
    } else {
      const nextCount = cur.count + 1;
      loginAttemptMap.set(key, {
        count: nextCount,
        firstAt: cur.firstAt,
        lockedUntil: nextCount >= limit ? now + LOGIN_LOCKOUT_MS : 0,
      });
    }
  }
};

const clearLoginFailures = (ip, email = '') => {
  if (email) loginAttemptMap.delete(`acct:${ip}:${email.toLowerCase().trim()}`);
  loginAttemptMap.delete(`ip:${ip}`);
};

const getAuthSecret = () => {
  if (runtimeAuthSecret) return runtimeAuthSecret;
  try {
    const cfg = readDataFile('config.json', {});
    if (cfg?.auth_secret && String(cfg.auth_secret).length >= 32) {
      runtimeAuthSecret = String(cfg.auth_secret);
      return runtimeAuthSecret;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    runtimeAuthSecret = generated;
    writeDataFile('config.json', { ...(cfg || {}), auth_secret: generated });
    return runtimeAuthSecret;
  } catch {
    runtimeAuthSecret = crypto.randomBytes(48).toString('hex');
    return runtimeAuthSecret;
  }
};

const getSessionEpochSync = () => {
  try {
    const cfg = readDataFile('config.json', {});
    return Number(cfg?.session_epoch || 1);
  } catch {
    return 1;
  }
};

function signSessionToken(payload) {
  const data = {
    uid: payload.uid,
    role: payload.role || 'student',
    email: payload.email || '',
    epoch: getSessionEpochSync(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getAuthSecret()).update(encoded).digest('base64url');
  return `v2.${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.startsWith('v2.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', getAuthSecret()).update(encoded).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed?.uid || !parsed?.exp || Date.now() > parsed.exp) return null;
    const currentEpoch = getSessionEpochSync();
    if (Number(parsed.epoch || 0) < currentEpoch) return null;
    return parsed;
  } catch {
    return null;
  }
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain || ''), salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored) return { ok: false, needsUpgrade: false };
  const s = String(stored);
  if (s.startsWith('scrypt$')) {
    const [, salt, hash] = s.split('$');
    if (!salt || !hash) return { ok: false, needsUpgrade: false };
    try {
      const derived = crypto.scryptSync(String(plain || ''), salt, 32);
      const storedBuf = Buffer.from(hash, 'hex');
      if (derived.length !== storedBuf.length) return { ok: false, needsUpgrade: false };
      return { ok: crypto.timingSafeEqual(derived, storedBuf), needsUpgrade: false };
    } catch {
      return { ok: false, needsUpgrade: false };
    }
  }
  // Legacy plaintext compatibility: auto-upgrades to scrypt hash upon successful login
  return { ok: String(plain || '') === s, needsUpgrade: true };
}

function stripSensitiveUser(u) {
  if (!u || typeof u !== 'object') return u;
  const { password, ...safe } = u;
  return safe;
}

function parseCookies(req) {
  const out = {};
  const header = req.headers?.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function getRequestSession(req) {
  let verified = null;
  const authHeader = req.headers?.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    verified = verifySessionToken(authHeader.slice(7).trim());
  }
  if (!verified) {
    const cookies = parseCookies(req);
    if (cookies.gamaco_session) {
      verified = verifySessionToken(cookies.gamaco_session);
    }
  }
  if (!verified) return null;

  // Immediately invalidate older admin tokens if the Admin updated their email (Gmail)
  if (verified.role === 'admin') {
    try {
      const cfg = readDataFile('config.json', {});
      const storedEmail = cfg?.admin_credentials?.email;
      if (storedEmail && String(verified.email || '').toLowerCase().trim() !== String(storedEmail).toLowerCase().trim()) {
        return null;
      }
    } catch (_) { }
  }

  return verified;
}

function setSessionCookie(req, res, token) {
  const isHttps = req.headers['x-forwarded-proto'] === 'https' || req.socket?.encrypted;
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = [
    `gamaco_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
    ...(isHttps ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'gamaco_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function filterPublicConfig(cfg = {}) {
  const safe = {};
  const secretRe = /(apikey|api_key|deepseek|gemini|openai|anthropic|secret|password|token|private|credential)/i;
  for (const [k, v] of Object.entries(cfg)) {
    if (secretRe.test(k)) continue;
    safe[k] = v;
  }
  return safe;
}

const appendLoginAuditLog = async ({ email, role, status, ip, req, reason = '' }) => {
  try {
    const entry = {
      id: crypto.randomBytes(5).toString('hex'),
      at: new Date().toISOString(),
      email: String(email || '').toLowerCase().trim(),
      role: role || 'unknown',
      status, // 'success' | 'failed' | 'blocked' | 'recovery' | 'google'
      ip: String(ip || ''),
      ua: String(req?.headers?.['user-agent'] || '').slice(0, 140),
      reason: String(reason || ''),
    };
    const cfg = readDataFile('config.json', {});
    const prev = Array.isArray(cfg?.security_login_logs) ? cfg.security_login_logs : [];
    const next = [entry, ...prev].slice(0, 80);
    writeDataFile('config.json', { ...(cfg || {}), security_login_logs: next });
    if (isMySqlActive) {
      dbPool.query(
        "INSERT INTO tbl_config (key_name, value) VALUES ('security_login_logs', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
        [JSON.stringify(next)]
      ).catch(() => { });
    }
  } catch (_) { }
};

const bumpSessionEpoch = async () => {
  const cfg = readDataFile('config.json', {});
  const nextEpoch = Number(cfg?.session_epoch || 1) + 1;
  writeDataFile('config.json', { ...(cfg || {}), session_epoch: nextEpoch });
  if (isMySqlActive) {
    await dbPool.query(
      "INSERT INTO tbl_config (key_name, value) VALUES ('session_epoch', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
      [JSON.stringify(nextEpoch)]
    ).catch(() => { });
  }
  return nextEpoch;
};

const getStoredAdminCredentials = async () => {
  const fileCfg = readDataFile('config.json', {});
  let stored = fileCfg?.admin_credentials || null;
  if (isMySqlActive) {
    try {
      const [rows] = await dbPool.query("SELECT value FROM tbl_config WHERE key_name = 'admin_credentials' LIMIT 1");
      if (rows.length > 0) {
        const parsed = safeJsonParse(rows[0].value, null);
        if (parsed && parsed.email && parsed.passwordHash) {
          stored = parsed;
          if (fileCfg?.admin_credentials?.email !== parsed.email || fileCfg?.admin_credentials?.passwordHash !== parsed.passwordHash) {
            writeDataFile('config.json', { ...fileCfg, admin_credentials: parsed });
          }
        }
      }
    } catch (_) { }
  }
  return (stored && stored.email && stored.passwordHash) ? stored : null;
};

const verifyAdminLogin = async (email, password) => {
  const cleanEmail = String(email || '').toLowerCase().trim();
  const pwd = String(password || '');
  if (!cleanEmail || !pwd) return { ok: false, activeEmail: null };

  const stored = await getStoredAdminCredentials();
  if (stored) {
    const matchEmail = cleanEmail === String(stored.email).toLowerCase().trim();
    const matchPass = verifyPassword(pwd, stored.passwordHash).ok;
    return { ok: matchEmail && matchPass, activeEmail: stored.email, isCustom: true };
  }

  const defaultEmail = (process.env.ADMIN_EMAIL || 'admin@lconq.ma').toLowerCase().trim();
  const defaultPass = process.env.ADMIN_PASSWORD || 'admin123';
  return {
    ok: cleanEmail === defaultEmail && pwd === defaultPass,
    activeEmail: defaultEmail,
    isCustom: false,
  };
};

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ── External Persistent Directory & JSON Cache (Survives Ephemeral Redeploys) ──
const getExternalPersistentDir = () => {
  if (process.env.PERSISTENT_DATA_DIR && fs.existsSync(process.env.PERSISTENT_DATA_DIR)) {
    return process.env.PERSISTENT_DATA_DIR;
  }
  const hostingerHome = '/home/u663560985';
  if (fs.existsSync(hostingerHome)) {
    const p = path.join(hostingerHome, 'gamaco_persistent_data');
    try {
      if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
      return p;
    } catch (_) { }
  }
  return null;
};

const PERSISTENT_DIR = getExternalPersistentDir();
if (PERSISTENT_DIR) {
  console.log(`[Server] External persistent backup directory active at: ${PERSISTENT_DIR}`);
}

const memoryCache = new Map();
const pendingWrites = new Map();
const apiResponseCache = new Map();

const invalidateApiCache = (prefix = null) => {
  if (!prefix) {
    apiResponseCache.clear();
    return;
  }
  for (const key of apiResponseCache.keys()) {
    if (key.startsWith(prefix)) apiResponseCache.delete(key);
  }
};

const safeJsonParse = (val, fallback = val) => {
  if (typeof val !== 'string') return val;
  try {
    return JSON.parse(val);
  } catch (_) {
    return fallback;
  }
};

const readDataFile = (fileName, defaultValue = []) => {
  if (memoryCache.has(fileName)) {
    return memoryCache.get(fileName);
  }

  const localPath = path.join(DATA_DIR, fileName);
  const persistentPath = PERSISTENT_DIR ? path.join(PERSISTENT_DIR, fileName) : null;

  // 1. If persistent external file exists, verify whether it has richer data than local
  if (persistentPath && fs.existsSync(persistentPath)) {
    try {
      const pContent = fs.readFileSync(persistentPath, 'utf8');
      const pParsed = JSON.parse(pContent);

      // If local doesn't exist or is empty, copy from persistent
      if (!fs.existsSync(localPath)) {
        try { fs.writeFileSync(localPath, pContent, 'utf8'); } catch (_) { }
        memoryCache.set(fileName, pParsed);
        return pParsed;
      }

      const lContent = fs.readFileSync(localPath, 'utf8');
      const lParsed = JSON.parse(lContent);

      if (Array.isArray(pParsed) && Array.isArray(lParsed) && pParsed.length > lParsed.length) {
        // Persistent has more items (e.g. after a redeploy checked out an older branch)
        memoryCache.set(fileName, pParsed);
        try { fs.writeFileSync(localPath, pContent, 'utf8'); } catch (_) { }
        return pParsed;
      }
    } catch (e) {
      console.warn(`[Server] Persistent read error for ${fileName}:`, e.message);
    }
  }

  // 2. Read local file
  if (!fs.existsSync(localPath)) {
    try {
      fs.writeFileSync(localPath, JSON.stringify(defaultValue, null, 2), 'utf8');
      if (persistentPath) {
        fs.writeFileSync(persistentPath, JSON.stringify(defaultValue, null, 2), 'utf8');
      }
    } catch (_) { }
    memoryCache.set(fileName, defaultValue);
    return defaultValue;
  }

  try {
    const content = fs.readFileSync(localPath, 'utf8');
    const parsed = JSON.parse(content);
    memoryCache.set(fileName, parsed);
    // Sync to persistent folder if not yet copied
    if (persistentPath && !fs.existsSync(persistentPath)) {
      try { fs.writeFileSync(persistentPath, content, 'utf8'); } catch (_) { }
    }
    return parsed;
  } catch (err) {
    console.error(`[Server] Error reading ${fileName}:`, err.message);
    memoryCache.set(fileName, defaultValue);
    return defaultValue;
  }
};

const atomicWriteFileSync = (targetPath, content) => {
  const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, targetPath);
};

const writeDataFile = (fileName, data) => {
  memoryCache.set(fileName, data);
  if (fileName === 'lessons.json' || fileName === 'devoir_prime.json' || fileName === 'solutions.json') {
    invalidateApiCache('lessons');
  } else if (fileName === 'exams.json') {
    invalidateApiCache('exams');
  } else if (fileName === 'classes.json') {
    invalidateApiCache('classes');
  } else if (fileName === 'logbook.json') {
    invalidateApiCache('logbook');
  }
  const localPath = path.join(DATA_DIR, fileName);
  const persistentPath = PERSISTENT_DIR ? path.join(PERSISTENT_DIR, fileName) : null;

  if (pendingWrites.has(fileName)) {
    clearTimeout(pendingWrites.get(fileName));
  }

  const timer = setTimeout(() => {
    pendingWrites.delete(fileName);
    const jsonStr = JSON.stringify(data, null, 2);
    try {
      atomicWriteFileSync(localPath, jsonStr);
    } catch (err) {
      console.error(`[Server] Error writing local ${fileName}:`, err.message);
    }

    if (persistentPath) {
      try {
        atomicWriteFileSync(persistentPath, jsonStr);
      } catch (err) {
        console.error(`[Server] Error writing persistent ${fileName}:`, err.message);
      }
    }
  }, 100);

  pendingWrites.set(fileName, timer);
};

const flushPendingWritesSync = () => {
  if (pendingWrites.size === 0) return;
  for (const [fileName, timer] of pendingWrites.entries()) {
    clearTimeout(timer);
    const data = memoryCache.get(fileName);
    if (data !== undefined) {
      const jsonStr = JSON.stringify(data, null, 2);
      try {
        atomicWriteFileSync(path.join(DATA_DIR, fileName), jsonStr);
      } catch (_) { }
      if (PERSISTENT_DIR) {
        try {
          atomicWriteFileSync(path.join(PERSISTENT_DIR, fileName), jsonStr);
        } catch (_) { }
      }
    }
  }
  pendingWrites.clear();
};

process.on('SIGINT', () => { flushPendingWritesSync(); process.exit(0); });
process.on('SIGTERM', () => { flushPendingWritesSync(); process.exit(0); });
process.on('beforeExit', () => { flushPendingWritesSync(); });

// ── MySQL Connection, Transactions & Schema Helpers ───────────────────────────
let dbPool = null;
let isMySqlActive = false;

/**
 * Executes multiple SQL statements atomically inside a single ACID MySQL transaction.
 */
const withDbTransaction = async (workFn) => {
  if (!isMySqlActive || !dbPool) return null;
  const conn = await dbPool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await workFn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { }
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * Idempotently creates an index only if it does not yet exist in INFORMATION_SCHEMA.
 */
const ensureIndex = async (connection, dbName, tableName, indexName, columnsSql) => {
  try {
    const [existing] = await connection.query(
      'SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1',
      [dbName, tableName, indexName]
    );
    if (existing.length === 0) {
      await connection.query(`ALTER TABLE ${tableName} ADD INDEX ${indexName} (${columnsSql})`);
    }
  } catch (_) { }
};

const initMySQL = async () => {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = parseInt(process.env.DB_PORT || '3306', 10);
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;

  if (!user || !database) {
    console.log('[Server] No MySQL user/database specified in env. Using resilient JSON file storage mode.');
    isMySqlActive = false;
    return;
  }

  // Candidate hosts to attempt connection on Hostinger
  const candidateHosts = [host];
  if (host === '127.0.0.1' && !candidateHosts.includes('localhost')) candidateHosts.push('localhost');
  if (host === 'localhost' && !candidateHosts.includes('127.0.0.1')) candidateHosts.push('127.0.0.1');
  if (!candidateHosts.includes('srv977.hstgr.io')) candidateHosts.push('srv977.hstgr.io');

  try {
    const mysqlModule = await import('mysql2/promise').catch(() => null);
    const mysql = mysqlModule ? (mysqlModule.default || mysqlModule) : null;
    if (!mysql) {
      console.log('[Server] mysql2 module not available. Running in JSON file storage mode.');
      isMySqlActive = false;
      return;
    }

    let connection = null;
    let connectedHost = null;

    for (const h of candidateHosts) {
      try {
        const pool = mysql.createPool({
          host: h,
          port,
          user,
          password,
          database,
          waitForConnections: true,
          connectionLimit: 10,
          queueLimit: 0,
          connectTimeout: 4000,
          enableKeepAlive: true,
          keepAliveInitialDelay: 10000,
          charset: 'utf8mb4'
        });

        connection = await pool.getConnection();
        connectedHost = h;
        dbPool = pool;
        console.log(`[Server] Connected to MySQL database "${database}" on ${h}:${port}`);
        break;
      } catch (connErr) {
        console.warn(`[Server] MySQL connection attempt to ${h}:${port} failed (${connErr.code || connErr.message})`);
      }
    }

    if (!connection) {
      console.log('[Server] Could not connect to MySQL on candidate hosts. Running in resilient persistent JSON mode.');
      isMySqlActive = false;
      return;
    }

    // Create tables if they do not exist with optimal UTF8MB4 schema
    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_exams (
        id VARCHAR(64) PRIMARY KEY,
        title TEXT,
        level VARCHAR(100),
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_lessons (
        id VARCHAR(64) PRIMARY KEY,
        title TEXT,
        subject VARCHAR(255),
        level VARCHAR(100),
        doc_type VARCHAR(64) DEFAULT 'course',
        total_points DECIMAL(6,2) DEFAULT 20.00,
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_classes (
        id VARCHAR(64) PRIMARY KEY,
        name TEXT,
        academic_year VARCHAR(16) DEFAULT '',
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_logbook (
        id VARCHAR(128) PRIMARY KEY,
        class_id VARCHAR(128),
        entry_date VARCHAR(20),
        academic_year VARCHAR(16) DEFAULT '',
        semester VARCHAR(8) DEFAULT '',
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_logbook_class (class_id),
        INDEX idx_logbook_date (entry_date),
        INDEX idx_logbook_class_date (class_id, entry_date),
        INDEX idx_logbook_season (academic_year, semester)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_users (
        id VARCHAR(64) PRIMARY KEY,
        email VARCHAR(255) UNIQUE,
        password VARCHAR(255),
        role VARCHAR(50) DEFAULT 'student',
        tier VARCHAR(50) DEFAULT 'freemium',
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_config (
        key_name VARCHAR(128) PRIMARY KEY,
        value LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    await connection.query("DELETE FROM tbl_config WHERE key_name = 'key'").catch(() => null);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_assets (
        asset_path VARCHAR(255) PRIMARY KEY,
        data LONGTEXT NOT NULL,
        mime_type VARCHAR(100) DEFAULT 'image/png',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_grades (
        id VARCHAR(64) PRIMARY KEY,
        lesson_id VARCHAR(64),
        exam_id VARCHAR(64),
        class_id VARCHAR(64),
        title TEXT,
        doc_type VARCHAR(50) DEFAULT 'homework',
        total_points DECIMAL(6,2) DEFAULT 20.00,
        academic_year VARCHAR(16) DEFAULT '',
        semester VARCHAR(8) DEFAULT '',
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_grades_lesson (lesson_id),
        INDEX idx_grades_class (class_id),
        INDEX idx_grades_season (academic_year, semester)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_devoir_prime (
        id VARCHAR(64) PRIMARY KEY,
        lesson_id VARCHAR(64) NOT NULL,
        title TEXT,
        level VARCHAR(100),
        semester VARCHAR(100),
        academic_year VARCHAR(50),
        teacher VARCHAR(255),
        total_points DECIMAL(6,2) DEFAULT 20.00,
        meta_json LONGTEXT,
        exercises_json LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_dp_lesson (lesson_id),
        INDEX idx_dp_level (level)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_solutions (
        id VARCHAR(128) PRIMARY KEY,
        lesson_id VARCHAR(64) NOT NULL,
        section_id VARCHAR(128) NOT NULL,
        question_id VARCHAR(128) DEFAULT '',
        doc_type VARCHAR(64) DEFAULT 'homework',
        solution_text LONGTEXT,
        solution_json LONGTEXT,
        updated_by VARCHAR(100) DEFAULT 'admin',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_sol_lesson (lesson_id),
        INDEX idx_sol_section (lesson_id, section_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_self_learning (
        id VARCHAR(64) PRIMARY KEY,
        type VARCHAR(32) DEFAULT 'summary',
        cycle VARCHAR(32) DEFAULT '',
        module TEXT,
        topic TEXT,
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_sl_type (type)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_home_showcase (
        lesson_id VARCHAR(64) PRIMARY KEY,
        level VARCHAR(100) NOT NULL DEFAULT '',
        chapter_key VARCHAR(64) NOT NULL DEFAULT '',
        category VARCHAR(32) NOT NULL DEFAULT 'course',
        is_approved TINYINT(1) NOT NULL DEFAULT 0,
        is_featured TINYINT(1) NOT NULL DEFAULT 0,
        display_order INT NOT NULL DEFAULT 100,
        custom_title TEXT,
        custom_badge VARCHAR(64) DEFAULT '',
        approved_by VARCHAR(100) DEFAULT 'admin',
        approved_at DATETIME DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_showcase_approved (is_approved, category, level),
        INDEX idx_showcase_chapter (level, chapter_key, is_approved),
        INDEX idx_showcase_order (display_order, updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_official_chapters (
        chapter_key VARCHAR(64) PRIMARY KEY,
        level VARCHAR(100) NOT NULL,
        num INT NOT NULL DEFAULT 1,
        semester VARCHAR(10) NOT NULL DEFAULT 'S1',
        title_fr TEXT NOT NULL,
        title_ar TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_ochap_level (level, num)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_home_settings (
        id VARCHAR(32) PRIMARY KEY,
        hero_title TEXT,
        hero_title_ar TEXT,
        hero_subtitle TEXT,
        hero_subtitle_ar TEXT,
        announcement_text TEXT,
        show_solutions_public TINYINT(1) NOT NULL DEFAULT 1,
        show_stats_banner TINYINT(1) NOT NULL DEFAULT 1,
        allow_public_pdf TINYINT(1) NOT NULL DEFAULT 1,
        data LONGTEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_qr_links (
        id VARCHAR(64) PRIMARY KEY,
        short_code VARCHAR(64) NOT NULL UNIQUE,
        title VARCHAR(255) DEFAULT '',
        doc_type VARCHAR(48) DEFAULT 'custom',
        level VARCHAR(100) DEFAULT '',
        lesson_id VARCHAR(64) DEFAULT '',
        question_ref VARCHAR(64) DEFAULT '',
        destination_type VARCHAR(32) NOT NULL DEFAULT 'solution',
        target_url TEXT,
        mode VARCHAR(24) NOT NULL DEFAULT 'active',
        unlock_at VARCHAR(40) DEFAULT '',
        expires_at VARCHAR(40) DEFAULT '',
        pin_code VARCHAR(32) DEFAULT '',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        scan_count INT NOT NULL DEFAULT 0,
        confused_count INT NOT NULL DEFAULT 0,
        last_scanned_at DATETIME DEFAULT NULL,
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_qr_lesson (lesson_id),
        INDEX idx_qr_mode (mode, is_active),
        INDEX idx_qr_scans (scan_count)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS tbl_teacher_brain (
        id VARCHAR(64) PRIMARY KEY,
        kind VARCHAR(32) NOT NULL DEFAULT 'idea',
        title VARCHAR(255) DEFAULT '',
        level VARCHAR(100) DEFAULT '',
        lesson_id VARCHAR(64) DEFAULT '',
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        is_pinned TINYINT(1) NOT NULL DEFAULT 0,
        review_count INT NOT NULL DEFAULT 0,
        last_reviewed_at DATETIME DEFAULT NULL,
        data LONGTEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_brain_kind (kind, status),
        INDEX idx_brain_lesson (lesson_id),
        INDEX idx_brain_updated (updated_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Run safe column migrations to upgrade existing tables without dropping data
    const safeAlters = [
      // tbl_lessons
      "ALTER TABLE tbl_lessons ADD COLUMN title TEXT",
      "ALTER TABLE tbl_lessons ADD COLUMN subject VARCHAR(255)",
      "ALTER TABLE tbl_lessons ADD COLUMN level VARCHAR(100)",
      "ALTER TABLE tbl_lessons ADD COLUMN doc_type VARCHAR(64) DEFAULT 'course'",
      "ALTER TABLE tbl_lessons ADD COLUMN total_points DECIMAL(6,2) DEFAULT 20.00",
      "ALTER TABLE tbl_lessons MODIFY COLUMN title TEXT",
      "ALTER TABLE tbl_lessons MODIFY COLUMN subject VARCHAR(255)",
      "ALTER TABLE tbl_lessons MODIFY COLUMN level VARCHAR(100)",
      "ALTER TABLE tbl_lessons MODIFY COLUMN doc_type VARCHAR(64) DEFAULT 'course'",
      "ALTER TABLE tbl_lessons MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_classes
      "ALTER TABLE tbl_classes ADD COLUMN name TEXT",
      "ALTER TABLE tbl_classes ADD COLUMN academic_year VARCHAR(16) DEFAULT ''",
      "ALTER TABLE tbl_classes MODIFY COLUMN name TEXT",
      "ALTER TABLE tbl_classes MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_logbook
      "ALTER TABLE tbl_logbook ADD COLUMN class_id VARCHAR(128)",
      "ALTER TABLE tbl_logbook ADD COLUMN entry_date VARCHAR(20)",
      "ALTER TABLE tbl_logbook ADD COLUMN academic_year VARCHAR(16) DEFAULT ''",
      "ALTER TABLE tbl_logbook ADD COLUMN semester VARCHAR(8) DEFAULT ''",
      "ALTER TABLE tbl_logbook MODIFY COLUMN id VARCHAR(128) NOT NULL",
      "ALTER TABLE tbl_logbook MODIFY COLUMN class_id VARCHAR(128)",
      "ALTER TABLE tbl_logbook MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_exams
      "ALTER TABLE tbl_exams ADD COLUMN title TEXT",
      "ALTER TABLE tbl_exams ADD COLUMN level VARCHAR(100)",
      "ALTER TABLE tbl_exams MODIFY COLUMN name TEXT NULL",
      "ALTER TABLE tbl_exams MODIFY COLUMN title TEXT",
      "ALTER TABLE tbl_exams MODIFY COLUMN level VARCHAR(100)",
      "ALTER TABLE tbl_exams MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_users
      "ALTER TABLE tbl_users ADD COLUMN email VARCHAR(255)",
      "ALTER TABLE tbl_users ADD COLUMN password VARCHAR(255)",
      "ALTER TABLE tbl_users ADD COLUMN role VARCHAR(50) DEFAULT 'student'",
      "ALTER TABLE tbl_users ADD COLUMN tier VARCHAR(50) DEFAULT 'freemium'",
      "ALTER TABLE tbl_users MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_config & tbl_assets
      "ALTER TABLE tbl_config MODIFY COLUMN key_name VARCHAR(128)",
      "ALTER TABLE tbl_config MODIFY COLUMN value LONGTEXT NOT NULL",
      "ALTER TABLE tbl_assets ADD COLUMN mime_type VARCHAR(100) DEFAULT 'image/png'",
      "ALTER TABLE tbl_assets MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_grades
      "ALTER TABLE tbl_grades ADD COLUMN lesson_id VARCHAR(64)",
      "ALTER TABLE tbl_grades ADD COLUMN exam_id VARCHAR(64)",
      "ALTER TABLE tbl_grades ADD COLUMN class_id VARCHAR(64)",
      "ALTER TABLE tbl_grades ADD COLUMN title TEXT",
      "ALTER TABLE tbl_grades ADD COLUMN doc_type VARCHAR(64) DEFAULT 'homework'",
      "ALTER TABLE tbl_grades ADD COLUMN total_points DECIMAL(6,2) DEFAULT 20.00",
      "ALTER TABLE tbl_grades ADD COLUMN academic_year VARCHAR(16) DEFAULT ''",
      "ALTER TABLE tbl_grades ADD COLUMN semester VARCHAR(8) DEFAULT ''",
      "ALTER TABLE tbl_grades MODIFY COLUMN doc_type VARCHAR(64) DEFAULT 'homework'",
      "ALTER TABLE tbl_grades MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_devoir_prime
      "ALTER TABLE tbl_devoir_prime ADD COLUMN semester VARCHAR(100)",
      "ALTER TABLE tbl_devoir_prime ADD COLUMN academic_year VARCHAR(50)",
      "ALTER TABLE tbl_devoir_prime ADD COLUMN teacher VARCHAR(255)",
      "ALTER TABLE tbl_devoir_prime ADD COLUMN total_points DECIMAL(6,2) DEFAULT 20.00",
      "ALTER TABLE tbl_devoir_prime ADD COLUMN meta_json LONGTEXT",
      "ALTER TABLE tbl_devoir_prime ADD COLUMN exercises_json LONGTEXT NOT NULL",
      "ALTER TABLE tbl_devoir_prime MODIFY COLUMN meta_json LONGTEXT",
      "ALTER TABLE tbl_devoir_prime MODIFY COLUMN exercises_json LONGTEXT NOT NULL",
      // tbl_solutions
      "ALTER TABLE tbl_solutions ADD COLUMN question_id VARCHAR(128) DEFAULT ''",
      "ALTER TABLE tbl_solutions ADD COLUMN doc_type VARCHAR(64) DEFAULT 'homework'",
      "ALTER TABLE tbl_solutions ADD COLUMN solution_text LONGTEXT",
      "ALTER TABLE tbl_solutions ADD COLUMN solution_json LONGTEXT",
      "ALTER TABLE tbl_solutions ADD COLUMN updated_by VARCHAR(100) DEFAULT 'admin'",
      "ALTER TABLE tbl_solutions MODIFY COLUMN solution_text LONGTEXT",
      "ALTER TABLE tbl_solutions MODIFY COLUMN solution_json LONGTEXT",
      // tbl_self_learning
      "ALTER TABLE tbl_self_learning ADD COLUMN type VARCHAR(32) DEFAULT 'summary'",
      "ALTER TABLE tbl_self_learning ADD COLUMN cycle VARCHAR(32) DEFAULT ''",
      "ALTER TABLE tbl_self_learning ADD COLUMN module TEXT",
      "ALTER TABLE tbl_self_learning ADD COLUMN topic TEXT",
      "ALTER TABLE tbl_self_learning MODIFY COLUMN data LONGTEXT NOT NULL",
      // tbl_home_showcase
      "ALTER TABLE tbl_home_showcase ADD COLUMN chapter_key VARCHAR(64) NOT NULL DEFAULT ''",
      "ALTER TABLE tbl_home_showcase ADD COLUMN custom_title TEXT",
      "ALTER TABLE tbl_home_showcase ADD COLUMN custom_badge VARCHAR(64) DEFAULT ''",
      "ALTER TABLE tbl_home_showcase ADD COLUMN display_order INT NOT NULL DEFAULT 100",
      // tbl_home_settings
      "ALTER TABLE tbl_home_settings ADD COLUMN hero_title_ar TEXT",
      "ALTER TABLE tbl_home_settings ADD COLUMN hero_subtitle_ar TEXT",
      "ALTER TABLE tbl_home_settings ADD COLUMN announcement_text TEXT",
      "ALTER TABLE tbl_home_settings ADD COLUMN data LONGTEXT",
      // tbl_qr_links
      "ALTER TABLE tbl_qr_links ADD COLUMN question_ref VARCHAR(64) DEFAULT ''",
      "ALTER TABLE tbl_qr_links ADD COLUMN destination_type VARCHAR(32) NOT NULL DEFAULT 'solution'",
      "ALTER TABLE tbl_qr_links ADD COLUMN pin_code VARCHAR(32) DEFAULT ''",
      "ALTER TABLE tbl_qr_links ADD COLUMN confused_count INT NOT NULL DEFAULT 0",
      "ALTER TABLE tbl_qr_links ADD COLUMN last_scanned_at DATETIME DEFAULT NULL",
      "ALTER TABLE tbl_qr_links MODIFY COLUMN data LONGTEXT NOT NULL"
    ];
    for (const alt of safeAlters) {
      await connection.query(alt).catch(() => { });
    }

    // Ensure optimal indexes exist idempotently across every table
    const indexSpecs = [
      ['tbl_lessons', 'idx_lessons_doctype', 'doc_type'],
      ['tbl_lessons', 'idx_lessons_level', 'level'],
      ['tbl_lessons', 'idx_lessons_updated', 'updated_at'],
      ['tbl_lessons', 'idx_lessons_doctype_level', 'doc_type, level'],
      ['tbl_exams', 'idx_exams_level', 'level'],
      ['tbl_exams', 'idx_exams_updated', 'updated_at'],
      ['tbl_classes', 'idx_classes_updated', 'updated_at'],
      ['tbl_classes', 'idx_classes_season', 'academic_year'],
      ['tbl_logbook', 'idx_logbook_class', 'class_id'],
      ['tbl_logbook', 'idx_logbook_date', 'entry_date'],
      ['tbl_logbook', 'idx_logbook_class_date', 'class_id, entry_date'],
      ['tbl_logbook', 'idx_logbook_season', 'academic_year, semester'],
      ['tbl_users', 'idx_users_role', 'role'],
      ['tbl_users', 'idx_users_updated', 'updated_at'],
      ['tbl_grades', 'idx_grades_updated', 'updated_at'],
      ['tbl_grades', 'idx_grades_season', 'academic_year, semester'],
      ['tbl_devoir_prime', 'idx_dp_updated', 'updated_at'],
      ['tbl_solutions', 'idx_sol_updated', 'updated_at'],
      ['tbl_self_learning', 'idx_sl_updated', 'updated_at'],
      ['tbl_home_showcase', 'idx_showcase_approved', 'is_approved, category, level'],
      ['tbl_home_showcase', 'idx_showcase_chapter', 'level, chapter_key, is_approved'],
      ['tbl_home_showcase', 'idx_showcase_order', 'display_order, updated_at'],
      ['tbl_official_chapters', 'idx_ochap_level', 'level, num'],
    ];
    for (const [tbl, idxName, cols] of indexSpecs) {
      await ensureIndex(connection, database, tbl, idxName, cols);
    }

    // 1. Synchronize Configuration: MySQL is authoritative (seed from config.json ONLY if tbl_config is empty)
    const fileConfig = readDataFile('config.json', {});
    const [dbConfigRows] = await connection.query('SELECT key_name, value FROM tbl_config');
    const dbConfig = {};
    if (dbConfigRows.length > 0) {
      for (const r of dbConfigRows) {
        dbConfig[r.key_name] = safeJsonParse(r.value, r.value);
      }
    } else {
      for (const [k, v] of Object.entries(fileConfig)) {
        if (k && v !== undefined && k !== 'key') {
          await connection.query(
            'INSERT IGNORE INTO tbl_config (key_name, value) VALUES (?, ?)',
            [k, JSON.stringify(v)]
          ).catch(() => { });
          dbConfig[k] = v;
        }
      }
    }
    if (!dbConfig.auth_secret) {
      const secretVal = fileConfig.auth_secret || getAuthSecret();
      dbConfig.auth_secret = secretVal;
      await connection.query(
        "INSERT IGNORE INTO tbl_config (key_name, value) VALUES ('auth_secret', ?)",
        [JSON.stringify(secretVal)]
      ).catch(() => { });
    } else if (!process.env.AUTH_SECRET) {
      runtimeAuthSecret = String(dbConfig.auth_secret);
    }
    if (!dbConfig.session_epoch) {
      dbConfig.session_epoch = fileConfig.session_epoch || 1;
      await connection.query(
        "INSERT IGNORE INTO tbl_config (key_name, value) VALUES ('session_epoch', ?)",
        [JSON.stringify(dbConfig.session_epoch)]
      ).catch(() => { });
    }
    writeDataFile('config.json', dbConfig);
    console.log(`[Server] Synced ${Object.keys(dbConfig).length} configuration settings from MySQL.`);

    // 2. Synchronize Lessons: MySQL is the authoritative source of truth!
    // Only seed from JSON if tbl_lessons is completely empty (prevents resurrecting deleted lessons after redeploys).
    const fileLessons = readDataFile('lessons.json', []);
    const [dbLessonRows] = await connection.query('SELECT id, updated_at, data FROM tbl_lessons');
    const consolidatedLessons = new Map();

    if (dbLessonRows.length > 0) {
      for (const row of dbLessonRows) {
        const parsed = safeJsonParse(row.data, null);
        if (parsed && row.id) {
          consolidatedLessons.set(row.id, parsed);
        }
      }
    } else {
      for (const l of fileLessons) {
        if (!l || !l.id) continue;
        const dt = l.docType || l.doc_type || l.content?.doc_type || 'course';
        await connection.query(
          'INSERT IGNORE INTO tbl_lessons (id, title, subject, level, doc_type, data) VALUES (?, ?, ?, ?, ?, ?)',
          [l.id, l.title || '', l.subject || '', l.level || '', dt, JSON.stringify(l)]
        ).catch(() => { });
        consolidatedLessons.set(l.id, l);
      }
    }

    const allLessonsList = Array.from(consolidatedLessons.values()).sort((a, b) => {
      const tA = new Date(a.updatedAt || a.updated_at || a.createdAt || 0).getTime();
      const tB = new Date(b.updatedAt || b.updated_at || b.createdAt || 0).getTime();
      return tB - tA;
    });
    writeDataFile('lessons.json', allLessonsList);
    console.log(`[Server] Synced ${allLessonsList.length} lessons from MySQL database.`);

    // 3. Synchronize Exams: MySQL is authoritative (seed only if tbl_exams is empty)
    const fileExams = readDataFile('exams.json', []);
    const [dbExamRows] = await connection.query('SELECT id, updated_at, data FROM tbl_exams');
    const consolidatedExams = new Map();

    if (dbExamRows.length > 0) {
      for (const row of dbExamRows) {
        const parsed = safeJsonParse(row.data, null);
        if (parsed && row.id) {
          consolidatedExams.set(row.id, parsed);
        }
      }
    } else {
      for (const ex of fileExams) {
        if (!ex || !ex.id) continue;
        const title = ex.name || ex.title || '';
        const level = ex.level || '';
        await connection.query(
          'INSERT IGNORE INTO tbl_exams (id, title, level, data) VALUES (?, ?, ?, ?)',
          [ex.id, title, level, JSON.stringify(ex)]
        ).catch(() => { });
        consolidatedExams.set(ex.id, ex);
      }
    }

    const allExamsList = Array.from(consolidatedExams.values()).sort((a, b) => {
      const tA = new Date(a.updatedAt || a.updated_at || a.dateAdded || 0).getTime();
      const tB = new Date(b.updatedAt || b.updated_at || b.dateAdded || 0).getTime();
      return tB - tA;
    });
    writeDataFile('exams.json', allExamsList);
    console.log(`[Server] Synced ${allExamsList.length} exams from MySQL database.`);

    // 4. Synchronize Classes: MySQL is authoritative (seed only if tbl_classes is empty)
    const fileClasses = readDataFile('classes.json', []);
    const [dbClassRows] = await connection.query('SELECT id, updated_at, data FROM tbl_classes');
    const consolidatedClasses = new Map();

    if (dbClassRows.length > 0) {
      for (const row of dbClassRows) {
        const parsed = safeJsonParse(row.data, null);
        if (parsed && row.id) {
          consolidatedClasses.set(row.id, parsed);
        }
      }
    } else {
      for (const c of fileClasses) {
        if (!c || !c.id) continue;
        await connection.query(
          'INSERT IGNORE INTO tbl_classes (id, name, data) VALUES (?, ?, ?)',
          [c.id, c.name || '', JSON.stringify(c)]
        ).catch(() => { });
        consolidatedClasses.set(c.id, c);
      }
    }

    const allClassesList = Array.from(consolidatedClasses.values());
    writeDataFile('classes.json', allClassesList);
    console.log(`[Server] Synced ${allClassesList.length} classes from MySQL database.`);

    // 5. Synchronize Users: MySQL is authoritative (seed only if tbl_users is empty)
    const fileUsers = readDataFile('users.json', []);
    const [dbUserRows] = await connection.query('SELECT id, updated_at, data FROM tbl_users');
    const consolidatedUsers = new Map();

    if (dbUserRows.length > 0) {
      for (const row of dbUserRows) {
        const parsed = safeJsonParse(row.data, null);
        if (parsed && row.id) {
          consolidatedUsers.set(row.id, parsed);
        }
      }
    } else {
      for (const u of fileUsers) {
        const uid = u.id || u.uid;
        if (!uid) continue;
        await connection.query(
          'INSERT IGNORE INTO tbl_users (id, email, password, role, tier, data) VALUES (?, ?, ?, ?, ?, ?)',
          [uid, u.email || `${uid}@local.user`, u.password || hashPassword(crypto.randomBytes(16).toString('hex')), u.role || 'student', u.tier || 'freemium', JSON.stringify(u)]
        ).catch(() => { });
        consolidatedUsers.set(uid, u);
      }
    }

    const allUsersList = Array.from(consolidatedUsers.values());
    writeDataFile('users.json', allUsersList);
    console.log(`[Server] Synced ${allUsersList.length} users from MySQL database.`);

    // 6. Synchronize Grades / Points Tables: MySQL is authoritative (seed only if tbl_grades is empty)
    const fileGrades = readDataFile('grades.json', []);
    const [dbGradeRows] = await connection.query('SELECT id, updated_at, data FROM tbl_grades').catch(() => [[]]);
    const consolidatedGrades = new Map();

    if (dbGradeRows.length > 0) {
      for (const row of dbGradeRows) {
        const parsed = safeJsonParse(row.data, null);
        if (parsed && row.id) {
          consolidatedGrades.set(row.id, parsed);
        }
      }
    } else {
      for (const g of fileGrades) {
        if (!g || !g.id) continue;
        await connection.query(
          'INSERT IGNORE INTO tbl_grades (id, lesson_id, exam_id, class_id, title, doc_type, total_points, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [g.id, g.lessonId || g.lesson_id || null, g.examId || g.exam_id || null, g.classId || g.class_id || null, g.title || '', g.docType || g.doc_type || 'homework', parseFloat(g.totalPoints || g.total_points) || 20, JSON.stringify(g)]
        ).catch(() => { });
        consolidatedGrades.set(g.id, g);
      }
    }

    const allGradesList = Array.from(consolidatedGrades.values()).sort((a, b) => {
      const tA = new Date(a.updatedAt || a.updated_at || a.createdAt || 0).getTime();
      const tB = new Date(b.updatedAt || b.updated_at || b.createdAt || 0).getTime();
      return tB - tA;
    });
    writeDataFile('grades.json', allGradesList);
    console.log(`[Server] Synced ${allGradesList.length} grade sheets from MySQL database.`);

    // 6.5 Synchronize Logbook Entries: MySQL is authoritative (seed/migrate only if tbl_logbook is empty)
    try {
      const fileLogbook = readDataFile('logbook.json', []);
      const [dbLogbookRows] = await connection.query('SELECT id, updated_at, data FROM tbl_logbook').catch(() => [[]]);
      const consolidatedLogbook = new Map();

      if (dbLogbookRows.length > 0) {
        for (const row of dbLogbookRows) {
          const parsed = safeJsonParse(row.data, null);
          if (parsed && row.id) {
            consolidatedLogbook.set(row.id, parsed);
          }
        }
      } else {
        const [legacyCfgRows] = await connection.query("SELECT value FROM tbl_config WHERE key_name = 'logbook_entries'").catch(() => [[]]);
        const legacyEntries = legacyCfgRows.length > 0 ? safeJsonParse(legacyCfgRows[0].value, []) : [];
        const combinedSources = [
          ...(Array.isArray(legacyEntries) ? legacyEntries : []),
          ...(Array.isArray(fileLogbook) ? fileLogbook : [])
        ];
        for (const item of combinedSources) {
          if (!item || !item.id) continue;
          await connection.query(
            'INSERT IGNORE INTO tbl_logbook (id, class_id, entry_date, data) VALUES (?, ?, ?, ?)',
            [String(item.id).slice(0, 128), item.classId || item.class_id || null, item.date || null, JSON.stringify(item)]
          ).catch(() => { });
          consolidatedLogbook.set(item.id, item);
        }
      }

      const allLogbookList = Array.from(consolidatedLogbook.values()).sort((a, b) => {
        const tA = new Date(a.date || a.createdAt || 0).getTime();
        const tB = new Date(b.date || b.createdAt || 0).getTime();
        return tA - tB;
      });
      writeDataFile('logbook.json', allLogbookList);
      console.log(`[Server] Synced ${allLogbookList.length} logbook entries from MySQL database.`);
    } catch (lbSyncErr) {
      console.warn('[Server] Logbook startup sync warning:', lbSyncErr.message);
    }

    // 7. Backfill doc_type on tbl_lessons and sync DEVOIR PRIME records into tbl_devoir_prime
    try {
      const [allLessonRows] = await connection.query('SELECT id, doc_type, data FROM tbl_lessons').catch(() => [[]]);
      let dpSyncedCount = 0;
      for (const lr of allLessonRows) {
        const parsed = safeJsonParse(lr.data, null);
        if (!parsed) continue;
        const resolvedDocType = parsed.docType || parsed.doc_type || parsed.content?.doc_type || (parsed.title && /s[ée]rie|تمر|exercices?/i.test(parsed.title) ? 'exercises' : 'course');
        parsed.docType = resolvedDocType;
        parsed.doc_type = resolvedDocType;

        let dataModified = false;
        if (parsed.isActive === false && !parsed.isArchived && !parsed.is_archived) {
          parsed.isActive = true;
          parsed.is_active = true;
          dataModified = true;
        }
        if (!lr.doc_type || lr.doc_type !== resolvedDocType || dataModified) {
          await connection.query('UPDATE tbl_lessons SET doc_type = ?, data = ? WHERE id = ?', [resolvedDocType, JSON.stringify(parsed), lr.id]).catch(() => { });
        }
        if (resolvedDocType === 'devoir_prime' || parsed.content?.devoir_prime_exercises) {
          const dpMeta = parsed.content?.devoir_prime_meta || {};
          const dpExercises = parsed.content?.devoir_prime_exercises || [];
          const totalPts = parseFloat(parsed.content?.total_points || parsed.total_points) || 20;
          await connection.query(
            `INSERT INTO tbl_devoir_prime (id, lesson_id, title, level, semester, academic_year, teacher, total_points, meta_json, exercises_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), semester = VALUES(semester), academic_year = VALUES(academic_year), teacher = VALUES(teacher), total_points = VALUES(total_points), meta_json = VALUES(meta_json), exercises_json = VALUES(exercises_json), updated_at = NOW()`,
            [
              `dp-${lr.id}`,
              lr.id,
              dpMeta.title || parsed.title || '',
              dpMeta.level || parsed.level || '',
              dpMeta.semester || '',
              dpMeta.academicYear || '',
              dpMeta.teacher || parsed.teacher || '',
              totalPts,
              JSON.stringify(dpMeta),
              JSON.stringify(dpExercises)
            ]
          ).catch(() => { });
          dpSyncedCount++;
        }

        // Backfill existing section solutions into tbl_solutions
        const secs = Array.isArray(parsed.content?.sections) ? parsed.content.sections : (Array.isArray(parsed.sections) ? parsed.sections : []);
        for (const sec of secs) {
          if (sec && sec.id && sec.solution && String(sec.solution).trim()) {
            const solId = `sol-${lr.id}-${sec.id}`.slice(0, 128);
            await connection.query(
              `INSERT IGNORE INTO tbl_solutions (id, lesson_id, section_id, question_id, doc_type, solution_text, solution_json)
               VALUES (?, ?, ?, '', ?, ?, NULL)`,
              [solId, lr.id, String(sec.id).slice(0, 128), resolvedDocType, String(sec.solution)]
            ).catch(() => { });
          }
        }
      }
      console.log(`[Server] Verified tbl_lessons.doc_type, tbl_solutions, and synced ${dpSyncedCount} DEVOIR PRIME sheets.`);
    } catch (_) { }

    // 8. Sync Smart QR Links: MySQL <-> qr_links.json
    try {
      const fileQrLinks = readDataFile('qr_links.json', []);
      const [dbQrRows] = await connection.query('SELECT * FROM tbl_qr_links ORDER BY updated_at DESC').catch(() => [[]]);
      if (dbQrRows.length > 0) {
        const synced = dbQrRows.map(r => {
          const extra = safeJsonParse(r.data, {});
          return {
            ...(extra && typeof extra === 'object' ? extra : {}),
            id: r.id,
            shortCode: r.short_code,
            title: r.title || extra?.title || '',
            docType: r.doc_type || 'custom',
            level: r.level || '',
            lessonId: r.lesson_id || '',
            questionRef: r.question_ref || '',
            destinationType: r.destination_type || 'solution',
            targetUrl: r.target_url || '',
            mode: r.mode || 'active',
            unlockAt: r.unlock_at || '',
            expiresAt: r.expires_at || '',
            pinCode: r.pin_code || '',
            isActive: Boolean(r.is_active),
            scanCount: Number(r.scan_count || 0),
            confusedCount: Number(r.confused_count || 0),
            lastScannedAt: r.last_scanned_at ? new Date(r.last_scanned_at).toISOString() : (extra?.lastScannedAt || null),
            createdAt: r.created_at ? new Date(r.created_at).toISOString() : (extra?.createdAt || new Date().toISOString()),
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : (extra?.updatedAt || new Date().toISOString())
          };
        });
        writeDataFile('qr_links.json', synced);
        console.log(`[Server] Synced ${synced.length} Smart QR links from MySQL.`);
      } else if (Array.isArray(fileQrLinks) && fileQrLinks.length > 0) {
        for (const q of fileQrLinks) {
          if (!q || !q.id || !q.shortCode) continue;
          await connection.query(
            `INSERT IGNORE INTO tbl_qr_links
             (id, short_code, title, doc_type, level, lesson_id, question_ref, destination_type, target_url, mode, unlock_at, expires_at, pin_code, is_active, scan_count, confused_count, data)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              String(q.id).slice(0, 64),
              String(q.shortCode).slice(0, 64),
              String(q.title || '').slice(0, 255),
              String(q.docType || 'custom').slice(0, 48),
              String(q.level || '').slice(0, 100),
              String(q.lessonId || '').slice(0, 64),
              String(q.questionRef || '').slice(0, 64),
              String(q.destinationType || 'solution').slice(0, 32),
              String(q.targetUrl || ''),
              String(q.mode || 'active').slice(0, 24),
              String(q.unlockAt || '').slice(0, 40),
              String(q.expiresAt || '').slice(0, 40),
              String(q.pinCode || '').slice(0, 32),
              q.isActive === false ? 0 : 1,
              Number(q.scanCount || 0),
              Number(q.confusedCount || 0),
              JSON.stringify(q)
            ]
          ).catch(() => { });
        }
      }
    } catch (qrSyncErr) {
      console.warn('[Server] QR links startup sync warning:', qrSyncErr.message);
    }

    connection.release();
    isMySqlActive = true;
    console.log('[Server] MySQL storage active and bidirectional sync verified.');
  } catch (err) {
    console.warn(`[Server] MySQL initialization failed: ${err.message}. Operating in resilient JSON storage mode.`);
    isMySqlActive = false;
  }
};

// ── HTTP Helpers (with Gzip compression, ETag revalidation & static RAM cache) ──
const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest']);
const MAX_STATIC_CACHE_BYTES = 24 * 1024 * 1024;
const staticBufferCache = new Map(); // filePath -> { mtimeMs, size, etag, rawBuf, gzipBuf }
let staticBufferCacheBytes = 0;

const acceptsGzip = (req) => {
  const enc = req?.headers?.['accept-encoding'];
  return typeof enc === 'string' && /\bgzip\b/i.test(enc);
};

const buildPrecompressedJson = (data) => {
  const rawBuf = Buffer.from(JSON.stringify(data), 'utf8');
  const etag = `W/"${crypto.createHash('md5').update(rawBuf).digest('hex').slice(0, 16)}"`;
  const gzipBuf = rawBuf.length >= 1024 ? zlib.gzipSync(rawBuf, { level: 6 }) : null;
  return { rawBuf, gzipBuf, etag };
};

const sendCachedJsonPayload = (req, res, statusCode, payload) => {
  if (res.headersSent || res.writableEnded) return true;
  if (req?.headers?.['if-none-match'] === payload.etag) {
    res.writeHead(304, {
      'ETag': payload.etag,
      'Cache-Control': 'private, no-cache',
      'Vary': 'Accept-Encoding',
    });
    res.end();
    return true;
  }
  const useGzip = Boolean(payload.gzipBuf) && acceptsGzip(req);
  const body = useGzip ? payload.gzipBuf : payload.rawBuf;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'ETag': payload.etag,
    'Cache-Control': 'private, no-cache',
    'Vary': 'Accept-Encoding',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  };
  if (useGzip) headers['Content-Encoding'] = 'gzip';
  res.writeHead(statusCode, headers);
  res.end(body);
  return true;
};

const sendJSON = (res, statusCode, data) => {
  if (res.headersSent || res.writableEnded) return true;
  const rawBuf = Buffer.from(JSON.stringify(data), 'utf8');
  const useGzip = rawBuf.length >= 1024 && acceptsGzip(res._req);
  const body = useGzip ? zlib.gzipSync(rawBuf, { level: 5 }) : rawBuf;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Pragma': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  };
  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = 'Accept-Encoding';
  }
  res.writeHead(statusCode, headers);
  res.end(body);
  return true;
};

const getBody = (req) => {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    req.on('data', chunk => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('aborted', () => {
      if (settled) return;
      settled = true;
      reject(new Error('Requête interrompue par le client'));
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf'
};

const putStaticCache = (filePath, entry) => {
  const entryBytes = entry.rawBuf.length + (entry.gzipBuf ? entry.gzipBuf.length : 0);
  if (entryBytes > 5 * 1024 * 1024) return;
  while (staticBufferCacheBytes + entryBytes > MAX_STATIC_CACHE_BYTES && staticBufferCache.size > 0) {
    const oldestKey = staticBufferCache.keys().next().value;
    const oldEntry = staticBufferCache.get(oldestKey);
    staticBufferCache.delete(oldestKey);
    if (oldEntry) {
      staticBufferCacheBytes -= oldEntry.rawBuf.length + (oldEntry.gzipBuf ? oldEntry.gzipBuf.length : 0);
    }
  }
  const prev = staticBufferCache.get(filePath);
  if (prev) {
    staticBufferCacheBytes -= prev.rawBuf.length + (prev.gzipBuf ? prev.gzipBuf.length : 0);
  }
  staticBufferCache.set(filePath, entry);
  staticBufferCacheBytes += entryBytes;
};

const getStaticCacheControl = (filePath, ext) => {
  const baseName = path.basename(filePath);
  if (
    ext === '.html' ||
    baseName === 'sw.js' ||
    baseName === 'registerSW.js' ||
    baseName.startsWith('workbox-') ||
    baseName === 'manifest.json' ||
    baseName === 'manifest.webmanifest'
  ) {
    return 'no-cache, must-revalidate';
  }
  const normalized = filePath.replace(/\\/g, '/');
  if (normalized.includes('/assets/') || ext === '.woff2' || ext === '.woff' || ext === '.ttf') {
    return 'public, max-age=31536000, immutable';
  }
  return 'public, max-age=3600';
};

const serveStaticFile = (req, res, filePath, stats) => {
  if (res.headersSent || res.writableEnded) return;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = getStaticCacheControl(filePath, ext);
  const etag = `W/"${stats.size}-${Math.floor(stats.mtimeMs)}"`;

  if (req?.headers?.['if-none-match'] === etag) {
    res.writeHead(304, {
      'ETag': etag,
      'Cache-Control': cacheControl,
      'Vary': 'Accept-Encoding',
    });
    res.end();
    return;
  }

  const cached = staticBufferCache.get(filePath);
  if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
    const useGzip = Boolean(cached.gzipBuf) && acceptsGzip(req);
    const body = useGzip ? cached.gzipBuf : cached.rawBuf;
    const headers = {
      'Content-Type': contentType,
      'Content-Length': body.length,
      'Cache-Control': cacheControl,
      'ETag': etag,
    };
    if (COMPRESSIBLE_EXTS.has(ext)) headers['Vary'] = 'Accept-Encoding';
    if (useGzip) headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    res.end(body);
    return;
  }

  if (stats.size <= 5 * 1024 * 1024 && COMPRESSIBLE_EXTS.has(ext)) {
    fs.readFile(filePath, (readErr, rawBuf) => {
      if (res.headersSent || res.writableEnded) return;
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
        return;
      }
      const gzipBuf = rawBuf.length >= 1024 ? zlib.gzipSync(rawBuf, { level: 6 }) : null;
      const entry = { mtimeMs: stats.mtimeMs, size: stats.size, etag, rawBuf, gzipBuf };
      putStaticCache(filePath, entry);
      const useGzip = Boolean(gzipBuf) && acceptsGzip(req);
      const body = useGzip ? gzipBuf : rawBuf;
      const headers = {
        'Content-Type': contentType,
        'Content-Length': body.length,
        'Cache-Control': cacheControl,
        'ETag': etag,
        'Vary': 'Accept-Encoding',
      };
      if (useGzip) headers['Content-Encoding'] = 'gzip';
      res.writeHead(200, headers);
      res.end(body);
    });
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stats.size,
    'Cache-Control': cacheControl,
    'ETag': etag,
  });
  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
};

const STATIC_ASSET_EXT_RE = /\.(?:js|mjs|css|map|json|webmanifest|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|pdf|wasm)$/i;

const serveStatic = (req, res, filePath) => {
  const distRoot = path.resolve(DIST_DIR);
  const resolved = path.resolve(filePath);
  const safeTarget = resolved.startsWith(distRoot) ? resolved : path.join(distRoot, 'index.html');

  fs.stat(safeTarget, (err, stats) => {
    if (!err && stats.isFile()) {
      serveStaticFile(req, res, safeTarget, stats);
      return;
    }

    // Never serve index.html (text/html) for missing static assets or old hashed JS/CSS chunks
    const reqPath = (req?.url || '').split('?')[0];
    const relPath = path.relative(distRoot, resolved).replace(/\\/g, '/');
    if (
      relPath.startsWith('assets/') ||
      reqPath.startsWith('/assets/') ||
      STATIC_ASSET_EXT_RE.test(reqPath)
    ) {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        });
        res.end('Asset not found');
      }
      return;
    }

    const indexPath = path.join(distRoot, 'index.html');
    fs.stat(indexPath, (idxErr, idxStats) => {
      if (res.headersSent || res.writableEnded) return;
      if (idxErr || !idxStats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }
      serveStaticFile(req, res, indexPath, idxStats);
    });
  });
};

// ── Unified Server-Side AI Key Resolver (MySQL tbl_config -> config.json -> .env -> process.env) ──
const AI_PROVIDER_KEY_MAP = {
  gemini: { cfgField: 'geminiApiKey', envVars: ['GEMINI_API_KEY'], minLen: 20 },
  openai: { cfgField: 'openaiApiKey', envVars: ['OPENAI_API_KEY'], minLen: 15 },
  deepseek: { cfgField: 'deepseekApiKey', envVars: ['DEEPSEEK_API_KEY'], minLen: 10 },
  claude: { cfgField: 'claudeApiKey', envVars: ['CLAUDE_API_KEY', 'ANTHROPIC_API_KEY'], minLen: 15 },
};

const readEnvFileKey = (envVarName) => {
  try {
    const envPath = path.join(__dirname, '.env');
    if (!fs.existsSync(envPath)) return '';
    const raw = fs.readFileSync(envPath, 'utf8');
    const re = new RegExp(`^\\s*${envVarName}\\s*=\\s*([^\\r\\n]+)`, 'm');
    const m = raw.match(re);
    if (m && m[1]) {
      return m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch (_) { }
  return '';
};

const isValidAiKeyValue = (val, minLen = 10) => {
  if (typeof val !== 'string') return false;
  const cleaned = val.trim().replace(/^["']|["']$/g, '');
  if (!cleaned || cleaned.length < minLen) return false;
  if (/^(MY_GEMINI_API_KEY|YOUR_API_KEY|PLACEHOLDER)/i.test(cleaned)) return false;
  return true;
};

const resolveServerAiKey = async (provider, clientKey = '') => {
  const spec = AI_PROVIDER_KEY_MAP[provider] || AI_PROVIDER_KEY_MAP.gemini;
  const minLen = spec.minLen || 10;

  if (isValidAiKeyValue(clientKey, minLen)) {
    return clientKey.trim().replace(/^["']|["']$/g, '');
  }

  // 1. Live MySQL tbl_config -> ai_settings
  if (isMySqlActive && dbPool) {
    try {
      const [rows] = await dbPool.query("SELECT value FROM tbl_config WHERE key_name = 'ai_settings'");
      if (rows.length > 0) {
        const aiCfg = safeJsonParse(rows[0].value, {});
        const dbVal = aiCfg?.[spec.cfgField];
        if (isValidAiKeyValue(dbVal, minLen)) {
          return dbVal.trim().replace(/^["']|["']$/g, '');
        }
      }
    } catch (_) { }
  }

  // 2. config.json -> ai_settings
  try {
    const cfg = readDataFile('config.json', {});
    const cfgVal = cfg?.ai_settings?.[spec.cfgField];
    if (isValidAiKeyValue(cfgVal, minLen)) {
      return cfgVal.trim().replace(/^["']|["']$/g, '');
    }
  } catch (_) { }

  // 3. .env file or process.env
  for (const envName of spec.envVars) {
    const fromEnvFile = readEnvFileKey(envName);
    if (isValidAiKeyValue(fromEnvFile, minLen)) return fromEnvFile;
    const fromProcess = (process.env[envName] || '').trim().replace(/^["']|["']$/g, '');
    if (isValidAiKeyValue(fromProcess, minLen)) return fromProcess;
  }

  return '';
};

// ── Automatic Rolling Database Protection & Snapshot Engine ──────────────────
const MAX_ROLLING_SNAPSHOTS = 30;
let lastSnapshotContentHash = null;

const getSnapshotsDir = () => {
  const base = PERSISTENT_DIR || DATA_DIR;
  const dir = path.join(base, 'snapshots');
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  } catch (_) { }
  return dir;
};

const buildFullDatabaseBackupPayload = async () => {
  let exams = [];
  let lessons = [];
  let classes = [];
  let users = [];
  let grades = [];
  let logbook = [];
  let devoirPrime = [];
  let solutions = [];
  let selfLearning = [];
  let homeShowcase = [];
  let officialChapters = [];
  let homeSettings = [];
  let qrLinks = [];
  let assets = [];
  let config = {};

  if (isMySqlActive && dbPool) {
    const [examRows] = await dbPool.query('SELECT data FROM tbl_exams').catch(() => [[]]);
    exams = examRows.map(r => safeJsonParse(r.data, {}));

    const [lessonRows] = await dbPool.query('SELECT data FROM tbl_lessons').catch(() => [[]]);
    lessons = lessonRows.map(r => safeJsonParse(r.data, {}));

    const [classRows] = await dbPool.query('SELECT data FROM tbl_classes').catch(() => [[]]);
    classes = classRows.map(r => safeJsonParse(r.data, {}));

    const [userRows] = await dbPool.query('SELECT data FROM tbl_users').catch(() => [[]]);
    users = userRows.map(r => safeJsonParse(r.data, {}));

    const [gradeRows] = await dbPool.query('SELECT data FROM tbl_grades').catch(() => [[]]);
    grades = gradeRows.map(r => safeJsonParse(r.data, {}));

    const [logbookRows] = await dbPool.query('SELECT data FROM tbl_logbook').catch(() => [[]]);
    logbook = logbookRows.map(r => safeJsonParse(r.data, {}));

    const [dpRows] = await dbPool.query('SELECT * FROM tbl_devoir_prime').catch(() => [[]]);
    devoirPrime = dpRows.map(r => ({
      ...r,
      meta: safeJsonParse(r.meta_json, {}),
      exercises: safeJsonParse(r.exercises_json, [])
    }));

    const [solRows] = await dbPool.query('SELECT * FROM tbl_solutions').catch(() => [[]]);
    solutions = solRows;

    const [slRows] = await dbPool.query('SELECT data FROM tbl_self_learning').catch(() => [[]]);
    selfLearning = slRows.map(r => safeJsonParse(r.data, {})).filter(Boolean);

    const [hsRows] = await dbPool.query('SELECT * FROM tbl_home_showcase').catch(() => [[]]);
    homeShowcase = hsRows;

    const [ocRows] = await dbPool.query('SELECT * FROM tbl_official_chapters').catch(() => [[]]);
    officialChapters = ocRows;

    const [hsetRows] = await dbPool.query('SELECT * FROM tbl_home_settings').catch(() => [[]]);
    homeSettings = hsetRows;

    const [qrRows] = await dbPool.query('SELECT data FROM tbl_qr_links').catch(() => [[]]);
    qrLinks = qrRows.map(r => safeJsonParse(r.data, {})).filter(Boolean);

    const [assetRows] = await dbPool.query('SELECT asset_path, mime_type, data FROM tbl_assets').catch(() => [[]]);
    assets = assetRows;

    const [configRows] = await dbPool.query('SELECT key_name, value FROM tbl_config').catch(() => [[]]);
    for (const row of configRows) {
      config[row.key_name] = safeJsonParse(row.value, row.value);
    }
  } else {
    exams = readDataFile('exams.json', []);
    lessons = readDataFile('lessons.json', []);
    classes = readDataFile('classes.json', []);
    users = readDataFile('users.json', []);
    grades = readDataFile('grades.json', []);
    logbook = readDataFile('logbook.json', []);
    devoirPrime = readDataFile('devoir_prime.json', []);
    solutions = readDataFile('solutions.json', []);
    selfLearning = readDataFile('self_learning.json', []);
    homeShowcase = readDataFile('home_showcase.json', []);
    officialChapters = readDataFile('official_chapters.json', []);
    homeSettings = readDataFile('home_settings.json', []);
    qrLinks = readDataFile('qr_links.json', []);
    config = readDataFile('config.json', {});
  }

  return {
    version: '2.0',
    timestamp: new Date().toISOString(),
    stats: {
      examsCount: exams.length,
      lessonsCount: lessons.length,
      classesCount: classes.length,
      usersCount: users.length,
      gradesCount: grades.length,
      logbookCount: logbook.length,
      devoirPrimeCount: devoirPrime.length,
      solutionsCount: solutions.length,
      selfLearningCount: selfLearning.length,
      homeShowcaseCount: homeShowcase.length,
      officialChaptersCount: officialChapters.length,
      qrLinksCount: qrLinks.length,
      assetsCount: assets.length
    },
    exams,
    lessons,
    classes,
    users,
    grades,
    logbook,
    devoirPrime,
    solutions,
    selfLearning,
    homeShowcase,
    officialChapters,
    homeSettings,
    qrLinks,
    assets,
    config
  };
};

const restoreFullDatabasePayload = async (payload) => {
  const {
    exams = [],
    lessons = [],
    classes = [],
    users = [],
    grades = [],
    logbook = [],
    devoirPrime = [],
    solutions = [],
    selfLearning = [],
    homeShowcase = [],
    officialChapters = [],
    homeSettings = [],
    qrLinks = [],
    assets = [],
    config = {}
  } = payload || {};

  if (isMySqlActive && dbPool) {
    if (Array.isArray(exams) && exams.length > 0) {
      for (const ex of exams) {
        if (ex && ex.id) {
          await dbPool.query(
            'INSERT INTO tbl_exams (id, title, level, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), data = VALUES(data), updated_at = NOW()',
            [ex.id, ex.name || ex.title || '', String(ex.level || '').slice(0, 100), JSON.stringify(ex)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(lessons) && lessons.length > 0) {
      for (const l of lessons) {
        if (l && l.id) {
          const dt = l.docType || l.doc_type || l.content?.doc_type || 'course';
          await dbPool.query(
            'INSERT INTO tbl_lessons (id, title, subject, level, doc_type, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), subject = VALUES(subject), level = VALUES(level), doc_type = VALUES(doc_type), data = VALUES(data), updated_at = NOW()',
            [l.id, l.title || '', l.subject || '', l.level || '', dt, JSON.stringify(l)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(classes) && classes.length > 0) {
      for (const c of classes) {
        if (c && c.id) {
          await dbPool.query(
            'INSERT INTO tbl_classes (id, name, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), data = VALUES(data), updated_at = NOW()',
            [c.id, c.name || '', JSON.stringify(c)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(users) && users.length > 0) {
      for (const u of users) {
        const uid = u?.id || u?.uid;
        if (uid) {
          await dbPool.query(
            'INSERT INTO tbl_users (id, email, password, role, tier, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email), role = VALUES(role), tier = VALUES(tier), data = VALUES(data), updated_at = NOW()',
            [uid, u.email || `${uid}@local.user`, u.password || hashPassword(crypto.randomBytes(16).toString('hex')), u.role || 'student', u.tier || 'freemium', JSON.stringify(u)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(grades) && grades.length > 0) {
      for (const g of grades) {
        if (g && g.id) {
          await dbPool.query(
            'INSERT INTO tbl_grades (id, lesson_id, exam_id, class_id, title, doc_type, total_points, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE lesson_id = VALUES(lesson_id), exam_id = VALUES(exam_id), class_id = VALUES(class_id), title = VALUES(title), doc_type = VALUES(doc_type), total_points = VALUES(total_points), data = VALUES(data), updated_at = NOW()',
            [g.id, g.lessonId || g.lesson_id || null, g.examId || g.exam_id || null, g.classId || g.class_id || null, g.title || '', g.docType || g.doc_type || 'homework', parseFloat(g.totalPoints || g.total_points) || 20, JSON.stringify(g)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(logbook) && logbook.length > 0) {
      for (const lb of logbook) {
        if (lb && lb.id) {
          await dbPool.query(
            'INSERT INTO tbl_logbook (id, class_id, entry_date, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE class_id = VALUES(class_id), entry_date = VALUES(entry_date), data = VALUES(data), updated_at = NOW()',
            [String(lb.id).slice(0, 128), lb.classId || lb.class_id || null, lb.date || null, JSON.stringify(lb)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(devoirPrime) && devoirPrime.length > 0) {
      for (const dp of devoirPrime) {
        if (dp && dp.id && dp.lesson_id) {
          await dbPool.query(
            'INSERT INTO tbl_devoir_prime (id, lesson_id, title, level, semester, academic_year, teacher, total_points, meta_json, exercises_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), semester = VALUES(semester), academic_year = VALUES(academic_year), teacher = VALUES(teacher), total_points = VALUES(total_points), meta_json = VALUES(meta_json), exercises_json = VALUES(exercises_json), updated_at = NOW()',
            [dp.id, dp.lesson_id, dp.title || '', dp.level || '', dp.semester || '', dp.academic_year || '', dp.teacher || '', parseFloat(dp.total_points) || 20, typeof dp.meta_json === 'string' ? dp.meta_json : JSON.stringify(dp.meta || {}), typeof dp.exercises_json === 'string' ? dp.exercises_json : JSON.stringify(dp.exercises || [])]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(solutions) && solutions.length > 0) {
      for (const s of solutions) {
        if (s && s.id && s.lesson_id) {
          await dbPool.query(
            'INSERT INTO tbl_solutions (id, lesson_id, section_id, question_id, doc_type, solution_text, solution_json) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE doc_type = VALUES(doc_type), solution_text = VALUES(solution_text), solution_json = VALUES(solution_json), updated_at = NOW()',
            [s.id, s.lesson_id, s.section_id || 'sec-1', s.question_id || '', s.doc_type || 'homework', s.solution_text || '', s.solution_json || null]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(selfLearning) && selfLearning.length > 0) {
      for (const sl of selfLearning) {
        if (sl && sl.id) {
          await dbPool.query(
            'INSERT INTO tbl_self_learning (id, type, cycle, module, topic, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE type = VALUES(type), cycle = VALUES(cycle), module = VALUES(module), topic = VALUES(topic), data = VALUES(data), updated_at = NOW()',
            [sl.id, sl.type || 'summary', sl.cycle || '', sl.module || '', sl.topic || '', JSON.stringify(sl)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(homeShowcase) && homeShowcase.length > 0) {
      for (const hs of homeShowcase) {
        const lid = hs?.lesson_id || hs?.lessonId;
        if (lid) {
          await dbPool.query(
            'INSERT INTO tbl_home_showcase (lesson_id, level, chapter_key, category, is_approved, is_featured, display_order, custom_title, custom_badge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE level = VALUES(level), chapter_key = VALUES(chapter_key), category = VALUES(category), is_approved = VALUES(is_approved), is_featured = VALUES(is_featured), display_order = VALUES(display_order), custom_title = VALUES(custom_title), custom_badge = VALUES(custom_badge), updated_at = NOW()',
            [lid, hs.level || '', hs.chapter_key || hs.chapterKey || '', hs.category || 'course', hs.is_approved ? 1 : 0, hs.is_featured ? 1 : 0, Number(hs.display_order ?? hs.displayOrder ?? 100), hs.custom_title || hs.customTitle || null, hs.custom_badge || hs.customBadge || '']
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(officialChapters) && officialChapters.length > 0) {
      for (const oc of officialChapters) {
        const ck = oc?.chapter_key || oc?.key;
        if (ck) {
          await dbPool.query(
            'INSERT INTO tbl_official_chapters (chapter_key, level, num, semester, title_fr, title_ar) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE level = VALUES(level), num = VALUES(num), semester = VALUES(semester), title_fr = VALUES(title_fr), title_ar = VALUES(title_ar), updated_at = NOW()',
            [ck, oc.level || '', Number(oc.num || 1), oc.semester || 'S1', oc.title_fr || oc.titleFr || '', oc.title_ar || oc.titleAr || '']
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(homeSettings) && homeSettings.length > 0) {
      for (const hset of homeSettings) {
        if (hset && hset.id) {
          await dbPool.query(
            'INSERT INTO tbl_home_settings (id, hero_title, hero_title_ar, hero_subtitle, hero_subtitle_ar, announcement_text, show_solutions_public, show_stats_banner, allow_public_pdf, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE hero_title = VALUES(hero_title), hero_title_ar = VALUES(hero_title_ar), hero_subtitle = VALUES(hero_subtitle), hero_subtitle_ar = VALUES(hero_subtitle_ar), announcement_text = VALUES(announcement_text), show_solutions_public = VALUES(show_solutions_public), show_stats_banner = VALUES(show_stats_banner), allow_public_pdf = VALUES(allow_public_pdf), data = VALUES(data), updated_at = NOW()',
            [hset.id, hset.hero_title || null, hset.hero_title_ar || null, hset.hero_subtitle || null, hset.hero_subtitle_ar || null, hset.announcement_text || null, hset.show_solutions_public ? 1 : 0, hset.show_stats_banner ? 1 : 0, hset.allow_public_pdf ? 1 : 0, typeof hset.data === 'string' ? hset.data : JSON.stringify(hset.data || {})]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(qrLinks) && qrLinks.length > 0) {
      for (const qr of qrLinks) {
        if (qr && qr.id && (qr.short_code || qr.shortCode)) {
          const code = qr.short_code || qr.shortCode;
          await dbPool.query(
            'INSERT INTO tbl_qr_links (id, short_code, title, doc_type, level, lesson_id, question_ref, destination_type, target_url, mode, unlock_at, expires_at, pin_code, is_active, scan_count, confused_count, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), doc_type = VALUES(doc_type), level = VALUES(level), lesson_id = VALUES(lesson_id), destination_type = VALUES(destination_type), target_url = VALUES(target_url), mode = VALUES(mode), is_active = VALUES(is_active), data = VALUES(data), updated_at = NOW()',
            [qr.id, code, qr.title || '', qr.doc_type || qr.docType || 'custom', qr.level || '', qr.lesson_id || qr.lessonId || '', qr.question_ref || qr.questionRef || '', qr.destination_type || qr.destinationType || 'solution', qr.target_url || qr.targetUrl || null, qr.mode || 'active', qr.unlock_at || qr.unlockAt || '', qr.expires_at || qr.expiresAt || '', qr.pin_code || qr.pinCode || '', qr.is_active === false || qr.isActive === false ? 0 : 1, Number(qr.scan_count || qr.scanCount || 0), Number(qr.confused_count || qr.confusedCount || 0), JSON.stringify(qr)]
          ).catch(() => { });
        }
      }
    }
    if (Array.isArray(assets) && assets.length > 0) {
      for (const a of assets) {
        if (a && a.asset_path && a.data) {
          await dbPool.query(
            'INSERT INTO tbl_assets (asset_path, data, mime_type) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), mime_type = VALUES(mime_type), updated_at = NOW()',
            [a.asset_path, a.data, a.mime_type || 'image/png']
          ).catch(() => { });
        }
      }
    }
    if (config && typeof config === 'object') {
      for (const [k, v] of Object.entries(config)) {
        if (k && v !== undefined) {
          await dbPool.query(
            'INSERT INTO tbl_config (key_name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()',
            [k, JSON.stringify(v)]
          ).catch(() => { });
        }
      }
    }
  }

  if (Array.isArray(exams)) writeDataFile('exams.json', exams);
  if (Array.isArray(lessons)) writeDataFile('lessons.json', lessons);
  if (Array.isArray(classes)) writeDataFile('classes.json', classes);
  if (Array.isArray(users)) writeDataFile('users.json', users);
  if (Array.isArray(grades)) writeDataFile('grades.json', grades);
  if (Array.isArray(logbook)) writeDataFile('logbook.json', logbook);
  if (Array.isArray(devoirPrime)) writeDataFile('devoir_prime.json', devoirPrime);
  if (Array.isArray(solutions)) writeDataFile('solutions.json', solutions);
  if (Array.isArray(selfLearning)) writeDataFile('self_learning.json', selfLearning);
  if (Array.isArray(homeShowcase)) writeDataFile('home_showcase.json', homeShowcase);
  if (Array.isArray(officialChapters)) writeDataFile('official_chapters.json', officialChapters);
  if (Array.isArray(qrLinks)) writeDataFile('qr_links.json', qrLinks);
  if (config && typeof config === 'object') {
    const curr = readDataFile('config.json', {});
    writeDataFile('config.json', { ...curr, ...config });
  }
  flushPendingWritesSync();
  invalidateApiCache();

  return {
    exams: exams.length,
    lessons: lessons.length,
    classes: classes.length,
    users: users.length,
    qrLinks: qrLinks.length,
    homeShowcase: homeShowcase.length,
    grades: grades.length,
    logbook: logbook.length,
    devoirPrime: devoirPrime.length,
    solutions: solutions.length,
    assets: assets.length
  };
};

const createDatabaseSnapshot = async (reason = 'auto', options = {}) => {
  const { force = false } = options;
  try {
    const backup = await buildFullDatabaseBackupPayload();
    const totalRows =
      (backup.stats.lessonsCount || 0) +
      (backup.stats.examsCount || 0) +
      (backup.stats.classesCount || 0) +
      (backup.stats.logbookCount || 0) +
      (backup.stats.usersCount || 0);

    // Avoid overwriting good history with empty boot snapshots unless forced
    if (!force && totalRows === 0) {
      return { skipped: true, reason: 'empty_db' };
    }

    const hashPayload = JSON.stringify({
      stats: backup.stats,
      lessons: backup.lessons,
      classes: backup.classes,
      logbook: backup.logbook,
      exams: backup.exams,
      grades: backup.grades,
      users: backup.users,
      config: backup.config
    });
    const contentHash = crypto.createHash('sha256').update(hashPayload).digest('hex');

    if (!force && lastSnapshotContentHash === contentHash) {
      return { skipped: true, reason: 'unchanged' };
    }

    const dir = getSnapshotsDir();
    const existingFiles = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter(f => /^snapshot_[a-zA-Z0-9._-]+\.json$/.test(f)).sort().reverse()
      : [];

    // Check hash against latest snapshot on disk so restarts with zero DB changes don't duplicate
    if (!force && existingFiles.length > 0) {
      try {
        const latestObj = JSON.parse(fs.readFileSync(path.join(dir, existingFiles[0]), 'utf8'));
        if (latestObj?.meta?.contentHash === contentHash) {
          lastSnapshotContentHash = contentHash;
          return { skipped: true, reason: 'matches_latest_on_disk', file: existingFiles[0] };
        }
      } catch (_) { }
    }

    const safeReason = String(reason || 'auto').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'auto';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `snapshot_${stamp}_${safeReason}.json`;
    const filePath = path.join(dir, fileName);

    const snapshotDoc = {
      ...backup,
      meta: {
        fileName,
        reason: safeReason,
        createdAt: new Date().toISOString(),
        persistentVolume: Boolean(PERSISTENT_DIR),
        contentHash
      }
    };

    const jsonStr = JSON.stringify(snapshotDoc);
    atomicWriteFileSync(filePath, jsonStr);
    lastSnapshotContentHash = contentHash;

    // Prune older snapshots beyond rolling limit
    const updatedFiles = fs.readdirSync(dir)
      .filter(f => /^snapshot_[a-zA-Z0-9._-]+\.json$/.test(f))
      .sort()
      .reverse();
    if (updatedFiles.length > MAX_ROLLING_SNAPSHOTS) {
      for (const oldFile of updatedFiles.slice(MAX_ROLLING_SNAPSHOTS)) {
        try { fs.unlinkSync(path.join(dir, oldFile)); } catch (_) { }
      }
    }

    console.log(`[Snapshot] Saved ${fileName} (${Math.round(jsonStr.length / 1024)} KB, lessons=${backup.stats.lessonsCount}, classes=${backup.stats.classesCount}, logbook=${backup.stats.logbookCount})`);
    return {
      created: true,
      fileName,
      sizeKB: Math.round(jsonStr.length / 1024),
      reason: safeReason,
      createdAt: snapshotDoc.meta.createdAt,
      stats: backup.stats
    };
  } catch (err) {
    console.warn('[Snapshot] Snapshot creation warning:', err.message);
    return { created: false, error: err.message };
  }
};

const listDatabaseSnapshots = () => {
  const dir = getSnapshotsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir)
    .filter(f => /^snapshot_[a-zA-Z0-9._-]+\.json$/.test(f))
    .sort()
    .reverse();

  return files.map(fileName => {
    const fullPath = path.join(dir, fileName);
    try {
      const stat = fs.statSync(fullPath);
      const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      return {
        fileName,
        reason: raw?.meta?.reason || 'auto',
        createdAt: raw?.meta?.createdAt || raw?.timestamp || stat.mtime.toISOString(),
        sizeKB: Math.max(1, Math.round(stat.size / 1024)),
        stats: raw?.stats || {}
      };
    } catch (_) {
      return null;
    }
  }).filter(Boolean);
};

// ── API Request Handler (used by both Vite dev middleware & production server) ──
export const handleApiRequest = async (req, res, next) => {
  res._req = req;
  // CORS Headers (Restricted to trusted origins + same-origin credentials)
  const reqOrigin = req.headers?.origin || '';
  const allowedOrigins = new Set([
    'https://lconq.com',
    'https://www.lconq.com',
    'http://lconq.com',
    'http://www.lconq.com',
    'https://firebrick-rail-798462.hostingersite.com',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...(process.env.ALLOWED_ORIGIN ? process.env.ALLOWED_ORIGIN.split(',').map(s => s.trim()) : []),
  ]);
  if (reqOrigin && (allowedOrigins.has(reqOrigin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin))) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (pathname !== '/ping' && !pathname.startsWith('/api/')) {
    if (next) next();
    return false;
  }

  // 1. Health check
  if (pathname === '/ping') {
    return sendJSON(res, 200, {
      status: 'online',
      message: 'Gamaco Server & Database is active',
      storage: isMySqlActive ? 'mysql' : 'json'
    });
  }

  // ── Home Showcase Helpers (shared by /api/public/* & /api/admin/home-showcase*) ──
  const classifyShowcaseCategory = (docType) => {
    const dt = String(docType || '').toLowerCase().trim();
    if (dt === 'exercises' || dt === 'serie' || dt === 'exercice' || dt === 'exercice_synthese' || dt === 'olympiades') return 'exercises';
    if (dt === 'homework' || dt === 'devoir' || dt === 'devoir_prime' || dt === 'national' || dt === 'concours') return 'devoir';
    return 'course';
  };

  const getDefaultHomeSettings = () => ({
    id: 'default',
    heroTitle: 'Mathématiques au Lycée Qualifiant',
    heroTitleAr: 'الرياضيات بالثانوي التأهيلي',
    heroSubtitle: 'Cours structurés, séries d’exercices ciblées et devoirs corrigés conformes au programme officiel marocain.',
    heroSubtitleAr: 'دروس منظمة، سلاسل تمارين منتقاة وفروض محروسة مصححة وفق التوجيهات التربوية الرسمية.',
    announcementText: '',
    showSolutionsPublic: true,
    showStatsBanner: true,
    allowPublicPdf: true,
  });

  const loadHomeSettings = async () => {
    const defaults = getDefaultHomeSettings();
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query("SELECT * FROM tbl_home_settings WHERE id = 'default' LIMIT 1");
        if (rows.length > 0) {
          const r = rows[0];
          const extra = safeJsonParse(r.data, {});
          return {
            ...defaults,
            ...(typeof extra === 'object' && extra ? extra : {}),
            heroTitle: r.hero_title || defaults.heroTitle,
            heroTitleAr: r.hero_title_ar || defaults.heroTitleAr,
            heroSubtitle: r.hero_subtitle || defaults.heroSubtitle,
            heroSubtitleAr: r.hero_subtitle_ar || defaults.heroSubtitleAr,
            announcementText: r.announcement_text || '',
            showSolutionsPublic: r.show_solutions_public !== undefined ? Boolean(r.show_solutions_public) : defaults.showSolutionsPublic,
            showStatsBanner: r.show_stats_banner !== undefined ? Boolean(r.show_stats_banner) : defaults.showStatsBanner,
            allowPublicPdf: r.allow_public_pdf !== undefined ? Boolean(r.allow_public_pdf) : defaults.allowPublicPdf,
          };
        }
      } catch (_) { }
    }
    const fileSettings = readDataFile('home_settings.json', null);
    return fileSettings && typeof fileSettings === 'object' ? { ...defaults, ...fileSettings } : defaults;
  };

  const getPublicBranding = async () => {
    let cfg = readDataFile('config.json', {});
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT key_name, value FROM tbl_config');
        if (rows.length > 0) {
          const merged = { ...cfg };
          for (const r of rows) merged[r.key_name] = safeJsonParse(r.value, r.value);
          cfg = merged;
        }
      } catch (_) { }
    }
    const b = cfg?.branding && typeof cfg.branding === 'object' ? cfg.branding : {};
    return {
      profName: b.profName || cfg?.profName || 'L’CONQ',
      profSchool: b.profSchool || cfg?.profSchool || '',
      profAcademy: b.profAcademy || cfg?.profAcademy || '',
      profCity: b.profCity || cfg?.profCity || '',
      profSubject: b.profSubject || cfg?.profSubject || 'Mathématiques',
      profAcademicYear: b.profAcademicYear || cfg?.profAcademicYear || '2026 / 2027',
    };
  };

  const loadHydratedLessonById = async (singleId) => {
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT data, created_at, updated_at FROM tbl_lessons WHERE id = ?', [singleId]);
        if (rows.length > 0) {
          const lesson = safeJsonParse(rows[0].data, null);
          if (lesson) {
            const createdAt = lesson.createdAt || lesson.created_at || (rows[0].created_at ? new Date(rows[0].created_at).toISOString() : null) || lesson.updatedAt || lesson.updated_at || new Date().toISOString();
            const updatedAt = lesson.updatedAt || lesson.updated_at || (rows[0].updated_at ? new Date(rows[0].updated_at).toISOString() : null) || createdAt;
            const docType = lesson.docType || lesson.doc_type || lesson.content?.doc_type || 'course';
            const isActive = lesson.isActive !== undefined ? Boolean(lesson.isActive) : (lesson.is_active !== undefined ? Boolean(lesson.is_active) : true);
            const isArchived = lesson.isArchived !== undefined ? Boolean(lesson.isArchived) : (lesson.is_archived !== undefined ? Boolean(lesson.is_archived) : false);
            const archivedAt = lesson.archivedAt || lesson.archived_at || null;

            lesson.createdAt = createdAt;
            lesson.created_at = createdAt;
            lesson.updatedAt = updatedAt;
            lesson.updated_at = updatedAt;
            lesson.docType = docType;
            lesson.doc_type = docType;
            lesson.isActive = isActive;
            lesson.is_active = isActive;
            lesson.isArchived = isArchived;
            lesson.is_archived = isArchived;
            lesson.archivedAt = archivedAt;
            lesson.archived_at = archivedAt;

            try {
              const [dpRows] = await dbPool.query('SELECT meta_json, exercises_json, updated_at FROM tbl_devoir_prime WHERE lesson_id = ? ORDER BY updated_at DESC LIMIT 1', [singleId]);
              if (dpRows.length > 0) {
                const dpMeta = safeJsonParse(dpRows[0].meta_json, null);
                const dpExs = safeJsonParse(dpRows[0].exercises_json, null);
                const dpTime = dpRows[0].updated_at ? new Date(dpRows[0].updated_at).getTime() : 0;
                const lessonTime = updatedAt ? new Date(updatedAt).getTime() : 0;
                lesson.content = lesson.content || {};
                if (dpMeta && Object.keys(dpMeta).length > 0 && (!lesson.content.devoir_prime_meta || dpTime >= lessonTime)) {
                  lesson.content.devoir_prime_meta = dpMeta;
                }
                if (Array.isArray(dpExs) && dpExs.length > 0 && (!Array.isArray(lesson.content.devoir_prime_exercises) || lesson.content.devoir_prime_exercises.length === 0 || dpTime >= lessonTime)) {
                  lesson.content.devoir_prime_exercises = dpExs;
                }
              }
            } catch (_) { }

            try {
              const [gRows] = await dbPool.query('SELECT total_points, data, updated_at FROM tbl_grades WHERE lesson_id = ? ORDER BY updated_at DESC LIMIT 1', [singleId]);
              if (gRows.length > 0) {
                const gData = safeJsonParse(gRows[0].data, {});
                const gTable = gData?.data?.points_table || gData?.points_table;
                const gTotal = parseFloat(gData?.total_points || gRows[0].total_points);
                const gTime = gRows[0].updated_at ? new Date(gRows[0].updated_at).getTime() : 0;
                const lessonTime = updatedAt ? new Date(updatedAt).getTime() : 0;
                if (Array.isArray(gTable) && gTable.length > 0 && (!Array.isArray(lesson.content?.points_table) || lesson.content.points_table.length === 0 || gTime >= lessonTime)) {
                  lesson.content = lesson.content || {};
                  lesson.content.points_table = gTable;
                  lesson.content.header = { ...(lesson.content.header || {}), points_table: gTable };
                  if (Number.isFinite(gTotal) && gTotal > 0) {
                    lesson.content.total_points = gTotal;
                    lesson.content.header.total_points = gTotal;
                  }
                }
              }
            } catch (_) { }

            try {
              const [solRows] = await dbPool.query("SELECT section_id, question_id, solution_text FROM tbl_solutions WHERE lesson_id = ? AND (question_id IS NULL OR question_id = '')", [singleId]);
              if (solRows.length > 0) {
                const solMap = new Map(solRows.map(r => [r.section_id, r.solution_text]));
                const applySols = (arr) => Array.isArray(arr) ? arr.map(s => (s && s.id && solMap.has(s.id) && (!s.solution || !String(s.solution).trim())) ? { ...s, solution: solMap.get(s.id) } : s) : arr;
                if (lesson.content?.sections) lesson.content.sections = applySols(lesson.content.sections);
                if (lesson.sections) lesson.sections = applySols(lesson.sections);
              }
            } catch (_) { }

            return lesson;
          }
        }
      } catch (_) { }
    }

    const lessons = readDataFile('lessons.json', []);
    const found = lessons.find(l => l.id === singleId);
    if (!found) return null;
    const docType = found.docType || found.doc_type || found.content?.doc_type || 'course';
    const isActive = found.isActive !== undefined ? Boolean(found.isActive) : (found.is_active !== undefined ? Boolean(found.is_active) : true);
    const hydrated = { ...found, docType, doc_type: docType, isActive, is_active: isActive, content: { ...(found.content || {}) } };
    const foundTime = new Date(found.updatedAt || found.updated_at || 0).getTime();

    const dpList = readDataFile('devoir_prime.json', []);
    const dpRec = dpList.find(d => d.lesson_id === singleId || d.id === `dp-${singleId}`);
    if (dpRec) {
      const dpTime = new Date(dpRec.updated_at || 0).getTime();
      if (dpRec.meta && Object.keys(dpRec.meta).length > 0 && (!hydrated.content.devoir_prime_meta || dpTime >= foundTime)) {
        hydrated.content.devoir_prime_meta = dpRec.meta;
      }
      if (Array.isArray(dpRec.exercises) && dpRec.exercises.length > 0 && (!Array.isArray(hydrated.content.devoir_prime_exercises) || hydrated.content.devoir_prime_exercises.length === 0 || dpTime >= foundTime)) {
        hydrated.content.devoir_prime_exercises = dpRec.exercises;
      }
    }

    const gList = readDataFile('grades.json', []);
    const gRec = gList.find(g => g.lesson_id === singleId || g.lessonId === singleId);
    if (gRec) {
      const gTable = gRec?.data?.points_table || gRec?.points_table;
      const gTotal = parseFloat(gRec?.total_points || gRec?.totalPoints);
      const gTime = new Date(gRec.updatedAt || gRec.updated_at || 0).getTime();
      if (Array.isArray(gTable) && gTable.length > 0 && (!Array.isArray(hydrated.content.points_table) || hydrated.content.points_table.length === 0 || gTime >= foundTime)) {
        hydrated.content.points_table = gTable;
        hydrated.content.header = { ...(hydrated.content.header || {}), points_table: gTable };
        if (Number.isFinite(gTotal) && gTotal > 0) {
          hydrated.content.total_points = gTotal;
          hydrated.content.header.total_points = gTotal;
        }
      }
    }
    return hydrated;
  };

  // ── 1B. PUBLIC VISITOR SHOWCASE ENDPOINTS (Strictly Approved Content Only) ──
  const loadCustomChapters = async () => {
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT * FROM tbl_official_chapters ORDER BY num ASC, chapter_key ASC');
        return rows.map(r => ({
          key: r.chapter_key,
          level: r.level,
          num: Number(r.num) || 1,
          semester: r.semester || 'S1',
          titleFr: r.title_fr || '',
          titleAr: r.title_ar || '',
        }));
      } catch (_) { }
    }
    return readDataFile('official_chapters.json', []);
  };

  if (pathname === '/api/public/home' && req.method === 'GET') {
    const cachedHome = apiResponseCache.get('public:home');
    if (cachedHome) {
      return sendCachedJsonPayload(req, res, 200, cachedHome);
    }
    try {
      const [settings, branding, customChapters] = await Promise.all([loadHomeSettings(), getPublicBranding(), loadCustomChapters()]);
      let approvedEntries = [];
      let dbFailed = false;

      if (isMySqlActive) {
        try {
          // Query tbl_home_showcase and tbl_lessons separately and join in JS to avoid
          // collation mismatches across legacy vs newly created tables.
          const [sRows] = await dbPool.query(
            `SELECT lesson_id, level AS showcase_level, chapter_key, category, is_approved, is_featured,
                    display_order, custom_title, custom_badge, approved_at, updated_at
             FROM tbl_home_showcase
             WHERE is_approved = 1
             ORDER BY is_featured DESC, display_order ASC, updated_at DESC`
          );
          if (sRows.length > 0) {
            const lessonIds = [...new Set(sRows.map(r => String(r.lesson_id || '').trim()).filter(Boolean))];
            if (lessonIds.length > 0) {
              const placeholders = lessonIds.map(() => '?').join(',');
              const [lRows] = await dbPool.query(
                `SELECT id, title, subject, level AS lesson_level, doc_type, data, created_at, updated_at
                 FROM tbl_lessons
                 WHERE id IN (${placeholders})`,
                lessonIds
              );
              const lessonMap = new Map(lRows.map(l => [String(l.id || '').trim(), l]));
              approvedEntries = sRows.map(r => {
                const lRow = lessonMap.get(String(r.lesson_id || '').trim());
                if (!lRow) return null;
                const parsed = safeJsonParse(lRow.data, {});
                if (parsed?.isArchived === true || parsed?.is_archived === true) return null;
                const secs = Array.isArray(parsed?.content?.sections) ? parsed.content.sections : (Array.isArray(parsed?.sections) ? parsed.sections : []);
                const docType = lRow.doc_type || parsed?.docType || parsed?.doc_type || parsed?.content?.doc_type || 'course';
                const level = r.showcase_level || lRow.lesson_level || parsed?.level || parsed?.content?.level || 'common_core_sci';
                const hasSolutions = secs.some(s => s?.solution && String(s.solution).trim()) ||
                  (Array.isArray(parsed?.content?.devoir_prime_exercises) && parsed.content.devoir_prime_exercises.some(ex => (ex?.questions || []).some(q => (q?.steps || []).length > 0 || q?.finalBox)));
                return {
                  id: lRow.id,
                  title: (r.custom_title && String(r.custom_title).trim()) || lRow.title || parsed?.title || 'Document sans titre',
                  originalTitle: lRow.title || parsed?.title || '',
                  subject: lRow.subject || parsed?.subject || 'Mathématiques',
                  level,
                  chapterKey: r.chapter_key || '',
                  docType,
                  category: r.category || classifyShowcaseCategory(docType),
                  isFeatured: Boolean(r.is_featured),
                  displayOrder: Number(r.display_order ?? 100),
                  customBadge: r.custom_badge || '',
                  chapterNumber: parsed?.chapterNumber || parsed?.content?.chapter_number || '',
                  teacher: parsed?.teacher || parsed?.content?.header?.teacher || branding.profName || '',
                  sectionCount: secs.length,
                  hasSolutions,
                  approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
                  createdAt: parsed?.createdAt || (lRow.created_at ? new Date(lRow.created_at).toISOString() : null),
                  updatedAt: parsed?.updatedAt || (lRow.updated_at ? new Date(lRow.updated_at).toISOString() : null),
                };
              }).filter(Boolean);
            }
          }
        } catch (dbErr) {
          dbFailed = true;
          console.warn('[Server] GET /api/public/home MySQL error:', dbErr.message);
        }
      }

      if (approvedEntries.length === 0 && (!isMySqlActive || dbFailed)) {
        const showcaseList = readDataFile('home_showcase.json', []);
        const lessonsList = readDataFile('lessons.json', []);
        const lessonMap = new Map(lessonsList.map(l => [l.id, l]));
        approvedEntries = showcaseList
          .filter(s => s && s.isApproved)
          .sort((a, b) => (Number(b.isFeatured) - Number(a.isFeatured)) || ((a.displayOrder ?? 100) - (b.displayOrder ?? 100)))
          .map(s => {
            const l = lessonMap.get(s.lessonId);
            if (!l || l.isArchived === true || l.is_archived === true) return null;
            const secs = Array.isArray(l?.content?.sections) ? l.content.sections : (Array.isArray(l?.sections) ? l.sections : []);
            const docType = l.docType || l.doc_type || l.content?.doc_type || 'course';
            return {
              id: l.id,
              title: (s.customTitle && String(s.customTitle).trim()) || l.title || 'Document',
              originalTitle: l.title || '',
              subject: l.subject || 'Mathématiques',
              level: s.level || l.level || l.content?.level || 'common_core_sci',
              chapterKey: s.chapterKey || '',
              docType,
              category: s.category || classifyShowcaseCategory(docType),
              isFeatured: Boolean(s.isFeatured),
              displayOrder: Number(s.displayOrder ?? 100),
              customBadge: s.customBadge || '',
              chapterNumber: l.chapterNumber || l.content?.chapter_number || '',
              teacher: l.teacher || l.content?.header?.teacher || branding.profName || '',
              sectionCount: secs.length,
              hasSolutions: secs.some(sec => sec?.solution && String(sec.solution).trim()),
              approvedAt: s.approvedAt || null,
              createdAt: l.createdAt || null,
              updatedAt: l.updatedAt || null,
            };
          })
          .filter(Boolean);
      }

      const payload = buildPrecompressedJson({
        items: approvedEntries,
        customChapters,
        settings,
        branding,
        totalApproved: approvedEntries.length,
      });
      if (!dbFailed) {
        apiResponseCache.set('public:home', payload);
      }
      return sendCachedJsonPayload(req, res, 200, payload);
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // ── 1C. SMART QR STUDIO HELPERS & PUBLIC RESOLVER (/api/public/qr/*) ──
  const getDefaultQrSettings = () => ({
    baseDomain: 'https://lconq.com',
    useSmartLinks: true,
    progressiveReveal: true,
    lockDevoirPrimeByDefault: true,
    style: {
      preset: 'men_cobalt',
      darkColor: '#005086',
      lightColor: '#ffffff',
      ecc: 'M',
      sizePdf: 140,
      sizeQuestion: 96,
      margin: 1,
      showFrame: false,
      frameText: 'CORRIGÉ',
      badgeText: "L'CONQ"
    },
    routingRules: {
      course: 'solution',
      exercises: 'solution',
      exercice_synthese: 'solution',
      olympiades: 'solution',
      devoir_prime: 'solution',
      national: 'solution',
      ebook: 'whatsapp'
    },
    waMessageTemplate: 'Bonjour Professeur, je souhaite avoir de l’aide sur "{title}" ({level}).'
  });

  const loadQrSettings = async () => {
    const defaults = getDefaultQrSettings();
    let raw = readDataFile('config.json', {})?.qr_settings || null;
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query("SELECT value FROM tbl_config WHERE key_name = 'qr_settings' LIMIT 1");
        if (rows.length > 0) {
          raw = safeJsonParse(rows[0].value, raw);
        }
      } catch (_) { }
    }
    if (!raw || typeof raw !== 'object') return defaults;
    return {
      ...defaults,
      ...raw,
      style: { ...defaults.style, ...(raw.style || {}) },
      routingRules: { ...defaults.routingRules, ...(raw.routingRules || {}) }
    };
  };

  const loadWhatsAppSettings = async () => {
    let raw = readDataFile('config.json', {})?.whatsapp_settings || null;
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query("SELECT value FROM tbl_config WHERE key_name = 'whatsapp_settings' LIMIT 1");
        if (rows.length > 0) {
          raw = safeJsonParse(rows[0].value, raw);
        }
      } catch (_) { }
    }
    return raw && typeof raw === 'object' ? raw : {};
  };

  const normalizeQrDocTypeServer = (docType = 'course') => {
    const dt = String(docType || '').toLowerCase().trim();
    if (dt === 'homework' || dt === 'devoir' || dt === 'devoir_surveille' || dt === 'ds') return 'devoir_prime';
    if (dt === 'summary' || dt === 'cours' || dt === 'resume') return 'course';
    if (dt === 'concours' || dt === 'bac' || dt === 'exam_national') return 'national';
    if (dt === 'serie' || dt === 'exercices') return 'exercises';
    return dt || 'course';
  };

  const buildShortQrCodeServer = ({ docType = 'doc', lessonId = '', code = '', exIdx = null, qIdx = null } = {}) => {
    const canonicalType = normalizeQrDocTypeServer(docType);
    const prefixMap = {
      course: 'cr',
      exercises: 'ex',
      exercice_synthese: 'syn',
      olympiades: 'oly',
      devoir_prime: 'dp',
      national: 'nat',
      ebook: 'eb',
      custom: 'q'
    };
    const prefix = prefixMap[canonicalType] || prefixMap[docType] || 'qr';
    const rawSeed = String(lessonId || code || 'item')
      .toLowerCase()
      .replace(/^mock-l-/, '')
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 8) || 'doc';
    const suffix = (exIdx !== null && exIdx !== undefined)
      ? `-e${Number(exIdx) + 1}${qIdx !== null && qIdx !== undefined ? `q${Number(qIdx) + 1}` : ''}`
      : '';
    return `${prefix}-${rawSeed}${suffix}`.slice(0, 48);
  };

  const mapQrDbRow = (r) => {
    const extra = safeJsonParse(r.data, {});
    return {
      ...(extra && typeof extra === 'object' ? extra : {}),
      id: r.id,
      shortCode: r.short_code,
      title: r.title || extra?.title || '',
      docType: r.doc_type || 'custom',
      level: r.level || '',
      lessonId: r.lesson_id || '',
      questionRef: r.question_ref || '',
      destinationType: r.destination_type || 'solution',
      targetUrl: r.target_url || '',
      mode: r.mode || 'active',
      unlockAt: r.unlock_at || '',
      expiresAt: r.expires_at || '',
      pinCode: r.pin_code || '',
      isActive: Boolean(r.is_active),
      scanCount: Number(r.scan_count || 0),
      confusedCount: Number(r.confused_count || 0),
      blockedScanCount: Number(extra?.blockedScanCount || 0),
      lastScannedAt: r.last_scanned_at ? new Date(r.last_scanned_at).toISOString() : (extra?.lastScannedAt || null),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : (extra?.createdAt || null),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : (extra?.updatedAt || null)
    };
  };

  const loadAllQrLinks = async () => {
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT * FROM tbl_qr_links ORDER BY updated_at DESC');
        const list = rows.map(mapQrDbRow);
        writeDataFile('qr_links.json', list);
        return list;
      } catch (_) { }
    }
    return readDataFile('qr_links.json', []);
  };

  const findQrLinkByCodeOrId = async (codeOrId) => {
    const target = String(codeOrId || '').trim();
    if (!target) return null;
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query(
          'SELECT * FROM tbl_qr_links WHERE LOWER(short_code) = LOWER(?) OR id = ? LIMIT 1',
          [target, target]
        );
        if (rows.length > 0) return mapQrDbRow(rows[0]);
      } catch (_) { }
    }
    const list = readDataFile('qr_links.json', []);
    return list.find(l => String(l.shortCode || '').toLowerCase() === target.toLowerCase() || l.id === target) || null;
  };

  const upsertQrLinkRecord = async (input) => {
    const cleanSlug = String(input.shortCode || input.short_code || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || `qr-${crypto.randomBytes(3).toString('hex')}`;
    const existing = await findQrLinkByCodeOrId(cleanSlug);
    const now = new Date().toISOString();
    const record = {
      id: existing?.id || String(input.id || `qr_${crypto.randomBytes(6).toString('hex')}`).slice(0, 64),
      shortCode: cleanSlug,
      title: String(input.title ?? existing?.title ?? '').slice(0, 255),
      docType: String(input.docType ?? existing?.docType ?? 'custom').slice(0, 48),
      level: String(input.level ?? existing?.level ?? '').slice(0, 100),
      lessonId: String(input.lessonId ?? existing?.lessonId ?? '').slice(0, 64),
      questionRef: String(input.questionRef ?? existing?.questionRef ?? '').slice(0, 64),
      destinationType: String(input.destinationType ?? existing?.destinationType ?? 'solution').slice(0, 32),
      targetUrl: String(input.targetUrl ?? existing?.targetUrl ?? ''),
      mode: String(input.mode ?? existing?.mode ?? 'active').slice(0, 24),
      unlockAt: String(input.unlockAt ?? existing?.unlockAt ?? '').slice(0, 40),
      expiresAt: String(input.expiresAt ?? existing?.expiresAt ?? '').slice(0, 40),
      pinCode: String(input.pinCode ?? existing?.pinCode ?? '').slice(0, 32),
      isActive: input.isActive !== undefined ? Boolean(input.isActive) : (existing ? Boolean(existing.isActive) : true),
      scanCount: existing ? Number(existing.scanCount || 0) : Number(input.scanCount || 0),
      confusedCount: existing ? Number(existing.confusedCount || 0) : Number(input.confusedCount || 0),
      blockedScanCount: input.blockedScanCount !== undefined
        ? Number(input.blockedScanCount || 0)
        : (existing ? Number(existing.blockedScanCount || 0) : 0),
      lastScannedAt: existing?.lastScannedAt || null,
      hint: String(input.hint ?? existing?.hint ?? ''),
      step1: String(input.step1 ?? existing?.step1 ?? ''),
      notes: String(input.notes ?? existing?.notes ?? ''),
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };

    if (isMySqlActive) {
      await dbPool.query(
        `INSERT INTO tbl_qr_links
         (id, short_code, title, doc_type, level, lesson_id, question_ref, destination_type, target_url, mode, unlock_at, expires_at, pin_code, is_active, scan_count, confused_count, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title), doc_type = VALUES(doc_type), level = VALUES(level),
           lesson_id = VALUES(lesson_id), question_ref = VALUES(question_ref),
           destination_type = VALUES(destination_type), target_url = VALUES(target_url),
           mode = VALUES(mode), unlock_at = VALUES(unlock_at), expires_at = VALUES(expires_at),
           pin_code = VALUES(pin_code), is_active = VALUES(is_active),
           data = VALUES(data), updated_at = NOW()`,
        [
          record.id, record.shortCode, record.title, record.docType, record.level,
          record.lessonId, record.questionRef, record.destinationType, record.targetUrl,
          record.mode, record.unlockAt, record.expiresAt, record.pinCode,
          record.isActive ? 1 : 0, record.scanCount, record.confusedCount, JSON.stringify(record)
        ]
      );
    }
    const list = readDataFile('qr_links.json', []);
    const idx = list.findIndex(x => x.id === record.id || x.shortCode === record.shortCode);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    writeDataFile('qr_links.json', list);
    return record;
  };

  const findQrLinksByLessonId = async (lessonId) => {
    const target = String(lessonId || '').trim();
    if (!target) return [];
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT * FROM tbl_qr_links WHERE lesson_id = ?', [target]);
        return rows.map(mapQrDbRow);
      } catch (_) { }
    }
    return readDataFile('qr_links.json', []).filter(l => String(l.lessonId || '').trim() === target);
  };

  const isLockRestrictionActive = (lockObj) => {
    if (!lockObj || !lockObj.mode || lockObj.mode === 'active') return false;
    if (lockObj.mode === 'locked' || lockObj.mode === 'pin') return true;
    if (lockObj.mode === 'scheduled' && lockObj.unlockAt && !Number.isNaN(Date.parse(lockObj.unlockAt))) {
      return Date.now() < Date.parse(lockObj.unlockAt);
    }
    return false;
  };

  const LOCK_SEVERITY = { active: 0, pin: 1, scheduled: 2, locked: 3 };

  const pickStricterLock = (a, b) => {
    const aActive = isLockRestrictionActive(a);
    const bActive = isLockRestrictionActive(b);
    if (!aActive && !bActive) return { mode: 'active', unlockAt: '', pinCode: '' };
    if (aActive && !bActive) return a;
    if (!aActive && bActive) return b;
    return (LOCK_SEVERITY[a.mode] || 0) >= (LOCK_SEVERITY[b.mode] || 0) ? a : b;
  };

  /**
   * Authoritative Document-Level Master QR Lock Resolver.
   * Prevents any per-question QR (registered or unregistered) or legacy `/q/solve?l=...` link
   * from leaking solutions while an exam (DEVOIR PRIME or any locked lesson) is sealed.
   */
  const resolveDocumentMasterQrLock = async (lessonId, hydratedLesson = null, qrSettings = null, codeHint = '') => {
    const cleanId = String(lessonId || hydratedLesson?.id || '').trim();
    const rawDocType = String(hydratedLesson?.docType || hydratedLesson?.doc_type || '').toLowerCase().trim();
    const isDevoirPrimeDoc =
      rawDocType === 'devoir_prime' ||
      (Array.isArray(hydratedLesson?.content?.devoir_prime_exercises) && hydratedLesson.content.devoir_prime_exercises.length > 0) ||
      String(codeHint || '').toLowerCase().startsWith('dp-');

    const metaLock = hydratedLesson?.content?.devoir_prime_meta?.qrLock || null;
    const lessonLinks = cleanId ? await findQrLinksByLessonId(cleanId) : [];
    const rootLink = lessonLinks.find(l => !String(l.questionRef || '').trim()) || null;

    const metaExplicit = metaLock && typeof metaLock === 'object' && metaLock.mode
      ? { mode: String(metaLock.mode), unlockAt: String(metaLock.unlockAt || ''), pinCode: String(metaLock.pinCode || '') }
      : null;

    const rootExplicit = rootLink && rootLink.mode
      ? { mode: String(rootLink.mode), unlockAt: String(rootLink.unlockAt || ''), pinCode: String(rootLink.pinCode || '') }
      : null;

    // Fail-safe default: any DEVOIR PRIME without an explicit unlock starts LOCKED by default!
    const lockByDefault = qrSettings ? qrSettings.lockDevoirPrimeByDefault !== false : true;
    if (isDevoirPrimeDoc && lockByDefault && !metaExplicit && !rootExplicit) {
      return { mode: 'locked', unlockAt: '', pinCode: '', source: 'default_devoir_prime_lock', isDevoirPrimeDoc: true };
    }

    if (metaExplicit && rootExplicit) {
      const strict = pickStricterLock(metaExplicit, rootExplicit);
      return { ...strict, source: 'master_strict', isDevoirPrimeDoc };
    }
    if (metaExplicit) return { ...metaExplicit, source: 'document_meta', isDevoirPrimeDoc };
    if (rootExplicit) return { ...rootExplicit, source: 'root_qr_link', isDevoirPrimeDoc };
    return { mode: 'active', unlockAt: '', pinCode: '', source: 'none', isDevoirPrimeDoc };
  };

  const incrementQrField = async (record, field = 'scan') => {
    const nowIso = new Date().toISOString();
    const list = readDataFile('qr_links.json', []);
    const idx = list.findIndex(x => x.id === record.id);
    let updatedDataObj = { ...record };
    if (idx >= 0) {
      if (field === 'confused') {
        list[idx].confusedCount = Number(list[idx].confusedCount || 0) + 1;
      } else if (field === 'blocked') {
        list[idx].blockedScanCount = Number(list[idx].blockedScanCount || 0) + 1;
        list[idx].lastBlockedAt = nowIso;
      } else {
        list[idx].scanCount = Number(list[idx].scanCount || 0) + 1;
        list[idx].lastScannedAt = nowIso;
      }
      updatedDataObj = list[idx];
      writeDataFile('qr_links.json', list);
    } else if (field === 'blocked') {
      updatedDataObj.blockedScanCount = Number(updatedDataObj.blockedScanCount || 0) + 1;
      updatedDataObj.lastBlockedAt = nowIso;
    }

    if (isMySqlActive) {
      if (field === 'confused') {
        await dbPool.query('UPDATE tbl_qr_links SET confused_count = confused_count + 1 WHERE id = ?', [record.id]).catch(() => { });
      } else if (field === 'blocked') {
        await dbPool.query('UPDATE tbl_qr_links SET data = ?, last_scanned_at = NOW() WHERE id = ?', [JSON.stringify(updatedDataObj), record.id]).catch(() => { });
      } else {
        await dbPool.query('UPDATE tbl_qr_links SET scan_count = scan_count + 1, last_scanned_at = NOW() WHERE id = ?', [record.id]).catch(() => { });
      }
    }
  };

  const extractLessonSolverPayload = (lesson, questionRef = '', record = {}) => {
    if (!lesson) return null;
    const rawSections = Array.isArray(lesson.content?.sections)
      ? lesson.content.sections
      : (Array.isArray(lesson.sections) ? lesson.sections : []);
    const dpExercises = Array.isArray(lesson.content?.devoir_prime_exercises)
      ? lesson.content.devoir_prime_exercises
      : [];

    const buildProgressiveStages = (solutionText = '') => {
      const lines = String(solutionText || '').split('\n').map(l => l.trim()).filter(Boolean);
      const hint = record.hint || (lines.length > 0 ? lines[0] : '');
      const step1 = record.step1 || (lines.length > 1 ? lines.slice(0, Math.min(3, Math.ceil(lines.length / 2))).join('\n') : hint);
      return { hint, step1, fullSolution: String(solutionText || '') };
    };

    const ref = String(questionRef || '').trim();
    const matchExQ = ref.match(/^ex(\d+)(?:_q(\d+))?/i);
    if (matchExQ && dpExercises.length > 0) {
      const exIdx = Math.max(0, parseInt(matchExQ[1], 10) - 1);
      const exObj = dpExercises[exIdx];
      if (exObj) {
        const qIdx = matchExQ[2] ? Math.max(0, parseInt(matchExQ[2], 10) - 1) : -1;
        const qObj = qIdx >= 0 ? exObj.questions?.[qIdx] : null;
        if (qObj) {
          const solSteps = [
            ...(Array.isArray(qObj.steps) ? qObj.steps : []),
            ...(Array.isArray(qObj.leftSteps) ? qObj.leftSteps : []),
            ...(Array.isArray(qObj.rightSteps) ? qObj.rightSteps : []),
            qObj.finalBox ? `**Résultat :** ${qObj.finalBox}` : ''
          ].filter(Boolean).join('\n');
          return {
            lessonTitle: lesson.title || '',
            level: lesson.level || '',
            docType: lesson.docType || 'devoir_prime',
            sectionTitle: `${exObj.title || `Exercice ${exIdx + 1}`} — Question ${qObj.number || qIdx + 1}`,
            points: qObj.points || '',
            statement: [exObj.preamble, qObj.text].filter(Boolean).join('\n\n'),
            stages: buildProgressiveStages(solSteps)
          };
        }
      }
    }

    if (matchExQ && rawSections.length > 0) {
      const exIdx = Math.max(0, parseInt(matchExQ[1], 10) - 1);
      const sec = rawSections[exIdx];
      if (sec) {
        const st = sec.content || (Array.isArray(sec.items) ? sec.items.map(i => i?.text || '').filter(Boolean).join('\n') : '');
        return {
          lessonTitle: lesson.title || '',
          level: lesson.level || '',
          docType: lesson.docType || 'exercises',
          sectionTitle: sec.title || `Exercice ${exIdx + 1}`,
          points: sec.points || '',
          statement: st,
          stages: buildProgressiveStages(sec.solution || '')
        };
      }
    }

    const items = rawSections.map((sec, idx) => {
      const st = sec?.content || (Array.isArray(sec?.items) ? sec.items.map(i => i?.text || '').filter(Boolean).join('\n') : '');
      return {
        index: idx + 1,
        title: sec?.title || `Section ${idx + 1}`,
        points: sec?.points || '',
        statement: st,
        stages: buildProgressiveStages(sec?.solution || '')
      };
    });
    return {
      lessonTitle: lesson.title || '',
      level: lesson.level || '',
      docType: lesson.docType || 'course',
      items
    };
  };

  if (pathname.startsWith('/api/public/lessons/') && req.method === 'GET') {
    try {
      const rawId = pathname.replace('/api/public/lessons/', '').trim();
      const singleId = rawId ? decodeURIComponent(rawId).trim() : '';
      if (!singleId) return sendJSON(res, 400, { error: 'ID requis' });

      const callerSession = getRequestSession(req);
      let isApproved = false;
      if (isMySqlActive) {
        const [rows] = await dbPool.query('SELECT is_approved FROM tbl_home_showcase WHERE lesson_id = ? LIMIT 1', [singleId]);
        isApproved = rows.length > 0 && Boolean(rows[0].is_approved);
      } else {
        const showcaseList = readDataFile('home_showcase.json', []);
        isApproved = showcaseList.some(s => s.lessonId === singleId && s.isApproved);
      }

      if (!isApproved && callerSession?.role !== 'admin') {
        return sendJSON(res, 403, { error: 'Ce document n’est pas encore publié sur la page d’accueil publique.' });
      }

      const lesson = await loadHydratedLessonById(singleId);
      if (!lesson) return sendJSON(res, 404, { error: 'Document introuvable' });

      const settings = await loadHomeSettings();
      const qrSettingsForPublic = await loadQrSettings();
      const docMasterLock = await resolveDocumentMasterQrLock(singleId, lesson, qrSettingsForPublic);
      const isDocCurrentlyLocked = isLockRestrictionActive(docMasterLock);

      if ((!settings.showSolutionsPublic || isDocCurrentlyLocked) && callerSession?.role !== 'admin') {
        const stripSecSol = (arr) => Array.isArray(arr) ? arr.map(s => s ? { ...s, solution: '' } : s) : arr;
        if (lesson.sections) lesson.sections = stripSecSol(lesson.sections);
        if (lesson.content?.sections) lesson.content.sections = stripSecSol(lesson.content.sections);
        if (Array.isArray(lesson.content?.devoir_prime_exercises)) {
          lesson.content.devoir_prime_exercises = lesson.content.devoir_prime_exercises.map(ex => ({
            ...ex,
            questions: (ex.questions || []).map(q => ({ ...q, steps: [], leftSteps: [], rightSteps: [], finalBox: '' }))
          }));
        }
      }

      return sendJSON(res, 200, { ...lesson, publicSettings: settings, qrLock: { mode: docMasterLock.mode, unlockAt: docMasterLock.unlockAt || '' } });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname.startsWith('/api/public/qr/') && (req.method === 'GET' || req.method === 'POST')) {
    const rest = pathname.slice('/api/public/qr/'.length);
    const [rawCode, subAction] = rest.split('/');
    const code = decodeURIComponent(rawCode || '').trim();

    if (subAction === 'feedback' && req.method === 'POST') {
      try {
        const found = await findQrLinkByCodeOrId(code);
        if (!found) return sendJSON(res, 404, { error: 'Code QR introuvable' });
        await incrementQrField(found, 'confused');
        return sendJSON(res, 200, { success: true });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    try {
      const callerSess = getRequestSession(req);
      const isAdminCaller = callerSess?.role === 'admin';
      const [settings, branding, waCfg] = await Promise.all([
        loadQrSettings(),
        getPublicBranding(),
        loadWhatsAppSettings()
      ]);
      let record = await findQrLinkByCodeOrId(code);

      const fallbackLessonId = parsedUrl.searchParams.get('l') || parsedUrl.searchParams.get('lessonId') || parsedUrl.searchParams.get('id') || '';
      const fallbackEx = parsedUrl.searchParams.get('e') || parsedUrl.searchParams.get('ex') || '';
      const fallbackQ = parsedUrl.searchParams.get('q') || '';
      const pinAttempt = parsedUrl.searchParams.get('pin') || '';
      const noCount = Boolean(parsedUrl.searchParams.get('noCount'));

      if (!record && !fallbackLessonId) {
        return sendJSON(res, 404, { status: 'not_found', error: 'Ce lien QR est introuvable ou a été supprimé.' });
      }

      const targetLessonIdInitial = record?.lessonId || fallbackLessonId;
      let hydratedLesson = null;
      if (targetLessonIdInitial) {
        hydratedLesson = await loadHydratedLessonById(targetLessonIdInitial);
      }

      // Compute Authoritative Document-Level Master Lock BEFORE registering or serving any solution!
      const masterLock = await resolveDocumentMasterQrLock(targetLessonIdInitial, hydratedLesson, settings, code);

      // Auto-register scanned document QR links on first scan — INHERITING masterLock (never active if sealed!)
      if (!record && hydratedLesson) {
        const lessonDocType = normalizeQrDocTypeServer(
          hydratedLesson.docType || hydratedLesson.doc_type || hydratedLesson.type || 'exercises'
        );
        const configuredRule = settings.routingRules?.[lessonDocType] || 'solution';
        const qRef = fallbackEx ? `ex${fallbackEx}${fallbackQ ? `_q${fallbackQ}` : ''}` : '';
        if (!noCount && code && code !== 'solve') {
          try {
            record = await upsertQrLinkRecord({
              shortCode: code,
              title: hydratedLesson.title || 'Document',
              docType: lessonDocType,
              level: hydratedLesson.level || '',
              lessonId: hydratedLesson.id || fallbackLessonId,
              questionRef: qRef,
              destinationType: configuredRule === 'disabled' ? 'solution' : configuredRule,
              mode: masterLock.mode || 'active',
              unlockAt: masterLock.unlockAt || '',
              pinCode: masterLock.pinCode || '',
              isActive: configuredRule !== 'disabled'
            });
          } catch (_) { /* ignore auto-register race */ }
        }
      }

      const fallbackCanonicalDocType = normalizeQrDocTypeServer(
        hydratedLesson?.docType || hydratedLesson?.doc_type || hydratedLesson?.type || 'exercises'
      );
      const fallbackRule = settings.routingRules?.[fallbackCanonicalDocType] || 'solution';

      // Combine Document Master Lock + Individual QR Link Lock (strictest rule wins!)
      const recordLock = record
        ? { mode: record.mode || 'active', unlockAt: record.unlockAt || '', pinCode: record.pinCode || '' }
        : { mode: 'active', unlockAt: '', pinCode: '' };
      const effectiveLock = pickStricterLock(masterLock, recordLock);

      const safeLink = record ? {
        id: record.id,
        shortCode: record.shortCode,
        title: (record.title && record.title !== 'Exercice interactif') ? record.title : (hydratedLesson?.title || record.title || 'Document'),
        docType: record.docType,
        level: record.level || hydratedLesson?.level || '',
        lessonId: record.lessonId,
        questionRef: record.questionRef,
        destinationType: record.destinationType,
        targetUrl: record.targetUrl,
        mode: effectiveLock.mode,
        unlockAt: effectiveLock.unlockAt || record.unlockAt,
        expiresAt: record.expiresAt,
        isActive: record.isActive,
        notes: record.notes || ''
      } : {
        shortCode: code,
        title: hydratedLesson?.title || 'Document interactif',
        docType: fallbackCanonicalDocType,
        level: hydratedLesson?.level || '',
        lessonId: fallbackLessonId,
        questionRef: fallbackEx ? `ex${fallbackEx}${fallbackQ ? `_q${fallbackQ}` : ''}` : '',
        destinationType: fallbackRule === 'disabled' ? 'solution' : fallbackRule,
        mode: effectiveLock.mode,
        unlockAt: effectiveLock.unlockAt || '',
        isActive: fallbackRule !== 'disabled'
      };

      const bypassLock = isAdminCaller && parsedUrl.searchParams.get('preview') === '1';

      if (!bypassLock && !safeLink.isActive) {
        return sendJSON(res, 200, { status: 'disabled', link: safeLink, branding });
      }

      if (!bypassLock) {
        if (record && !record.isActive) {
          return sendJSON(res, 200, { status: 'disabled', link: safeLink, branding });
        }
        if (record?.expiresAt && !Number.isNaN(Date.parse(record.expiresAt)) && Date.now() > Date.parse(record.expiresAt)) {
          return sendJSON(res, 200, { status: 'expired', link: safeLink, branding });
        }
        if (effectiveLock.mode === 'locked') {
          if (record && !noCount) await incrementQrField(record, 'blocked');
          return sendJSON(res, 200, { status: 'locked', link: safeLink, branding, serverNow: new Date().toISOString() });
        }
        if (effectiveLock.mode === 'scheduled' && effectiveLock.unlockAt && !Number.isNaN(Date.parse(effectiveLock.unlockAt))) {
          if (Date.now() < Date.parse(effectiveLock.unlockAt)) {
            if (record && !noCount) await incrementQrField(record, 'blocked');
            return sendJSON(res, 200, { status: 'scheduled', unlockAt: effectiveLock.unlockAt, serverNow: new Date().toISOString(), link: safeLink, branding });
          }
        }
        if (effectiveLock.mode === 'pin' && effectiveLock.pinCode && String(pinAttempt).trim() !== String(effectiveLock.pinCode).trim()) {
          if (record && !noCount && pinAttempt) await incrementQrField(record, 'blocked');
          return sendJSON(res, 200, { status: 'pin_required', pinInvalid: Boolean(pinAttempt), link: safeLink, branding });
        }
      }

      if (record && !noCount) {
        await incrementQrField(record, 'scan');
      }

      const waPhone = waCfg?.phoneNumber || branding.profPhone || '';

      if (safeLink.destinationType === 'whatsapp' && !safeLink.targetUrl) {
        const digits = String(waPhone).replace(/[^\d]/g, '');
        const waDigits = digits.startsWith('0') && digits.length === 10 ? `212${digits.slice(1)}` : digits;
        const rawTpl = settings.waMessageTemplate || waCfg?.message || 'Bonjour Professeur, je souhaite consulter la correction de "{title}" ({level}).';
        const msg = String(rawTpl)
          .replace(/\{title\}/gi, safeLink.title || 'ce document')
          .replace(/\{level\}/gi, safeLink.level || '')
          .replace(/\(\s*\)/g, '')
          .trim();
        const redirectUrl = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}` : '';
        return sendJSON(res, 200, { status: 'ready', redirectUrl, link: safeLink, branding: { ...branding, profPhone: waPhone }, settings });
      }

      if (['url', 'video', 'whatsapp'].includes(safeLink.destinationType) && safeLink.targetUrl) {
        return sendJSON(res, 200, { status: 'ready', redirectUrl: safeLink.targetUrl, link: safeLink, branding: { ...branding, profPhone: waPhone }, settings });
      }

      const targetLessonId = safeLink.lessonId || fallbackLessonId;
      let solverData = null;
      let isPubliclyApproved = false;
      if (targetLessonId) {
        const lesson = hydratedLesson || await loadHydratedLessonById(targetLessonId);
        if (lesson) {
          solverData = extractLessonSolverPayload(lesson, safeLink.questionRef, record || {});
          if ((!safeLink.title || safeLink.title === 'Exercice interactif' || safeLink.title === 'Document interactif') && lesson.title) {
            safeLink.title = lesson.title;
          }
          if (!safeLink.level && lesson.level) safeLink.level = lesson.level;
        }
        if (isMySqlActive) {
          const [sRows] = await dbPool.query('SELECT is_approved FROM tbl_home_showcase WHERE lesson_id = ? LIMIT 1', [targetLessonId]).catch(() => [[]]);
          isPubliclyApproved = Boolean(sRows?.[0]?.is_approved);
        } else {
          const scList = readDataFile('home_showcase.json', []);
          isPubliclyApproved = scList.some(s => s.lessonId === targetLessonId && s.isApproved);
        }
      }

      return sendJSON(res, 200, {
        status: 'ready',
        link: safeLink,
        solverData,
        isPubliclyApproved,
        progressiveReveal: settings.progressiveReveal !== false,
        branding: { ...branding, profPhone: waPhone }
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 2. Authentication Endpoints
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    clearSessionCookie(res);
    return sendJSON(res, 200, { success: true });
  }

  if ((pathname === '/api/auth/me' && req.method === 'GET') || (pathname === '/api/auth/refresh' && req.method === 'POST')) {
    const sess = getRequestSession(req);
    if (!sess) return sendJSON(res, 401, { error: 'Non authentifié' });

    // Sliding session renewal: silently refresh the 30-day session cookie/token
    // whenever it passes half its lifetime or when explicitly refreshed.
    let refreshedToken = null;
    const remainingMs = Number(sess.exp || 0) - Date.now();
    if (pathname === '/api/auth/refresh' || remainingMs < SESSION_TTL_MS / 2) {
      refreshedToken = signSessionToken({
        uid: sess.uid,
        role: sess.role,
        email: sess.email,
      });
      setSessionCookie(req, res, refreshedToken);
    }

    return sendJSON(res, 200, {
      session: sess,
      ...(refreshedToken ? { token: refreshedToken, refreshed: true } : {}),
    });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const clientIp = getClientIp(req);
      const { email, password } = await getBody(req);
      const cleanEmail = (email || '').toLowerCase().trim();
      const rateCheck = checkLoginRateLimit(clientIp, cleanEmail);
      if (rateCheck.blocked) {
        await appendLoginAuditLog({ email: cleanEmail, role: 'unknown', status: 'blocked', ip: clientIp, req, reason: 'rate_limit' });
        return sendJSON(res, 429, {
          error: `Trop de tentatives échouées. Compte temporairement verrouillé pendant ${rateCheck.waitMin} minute(s).`
        });
      }

      const adminCheck = await verifyAdminLogin(cleanEmail, password);

      if (adminCheck.ok) {
        clearLoginFailures(clientIp, cleanEmail);
        await appendLoginAuditLog({ email: cleanEmail, role: 'admin', status: 'success', ip: clientIp, req });
        const adminUser = {
          uid: 'admin-001',
          id: 'admin-001',
          name: 'Directeur Général',
          email: cleanEmail,
          role: 'admin',
          tier: 'premium',
          xp: 9999,
          streak: 100,
          rank: 1,
          totalStudents: 1200
        };
        const token = signSessionToken({ uid: 'admin-001', role: 'admin', email: cleanEmail });
        setSessionCookie(req, res, token);
        return sendJSON(res, 200, { user: adminUser, token });
      }

      // Block legacy placeholder demo accounts with default 'student123' credentials
      const DEMO_PLACEHOLDER_EMAILS = new Set(['youssef@massar.ma', 'premium@lconq.ma', 'free@lconq.ma']);
      if (DEMO_PLACEHOLDER_EMAILS.has(cleanEmail) && String(password || '') === 'student123') {
        recordFailedLogin(clientIp, cleanEmail);
        await appendLoginAuditLog({ email: cleanEmail, role: 'student', status: 'failed', ip: clientIp, req, reason: 'demo_blocked' });
        return sendJSON(res, 401, { error: 'Identifiants incorrects' });
      }

      // Check in MySQL or JSON
      let user = null;
      let existingUserRow = null;
      let existingUserData = null;

      if (isMySqlActive) {
        const [rows] = await dbPool.query('SELECT * FROM tbl_users WHERE LOWER(email) = ? LIMIT 1', [cleanEmail]);
        if (rows.length > 0) {
          existingUserRow = rows[0];
          existingUserData = typeof existingUserRow.data === 'string'
            ? safeJsonParse(existingUserRow.data, null)
            : existingUserRow.data;
          const check = verifyPassword(password, existingUserRow.password);
          if (check.ok) {
            user = existingUserData;
            // Transparently upgrade legacy plaintext password to scrypt hash
            if (check.needsUpgrade && password) {
              const upgraded = hashPassword(password);
              const safeUserData = stripSensitiveUser(user);
              dbPool.query('UPDATE tbl_users SET password = ?, data = ? WHERE id = ?', [upgraded, JSON.stringify(safeUserData), existingUserRow.id]).catch(() => { });
            }
          }
        }
      } else {
        const users = readDataFile('users.json', []);
        const found = users.find(u => (u.email || '').toLowerCase().trim() === cleanEmail);
        if (found) {
          existingUserData = found;
          const check = verifyPassword(password, found.password);
          if (check.ok) user = found;
        }
      }

      // Fallback / self-heal for Massar class students whose default password is their DOB (JJMMAAAA)
      // Applies only when no account exists yet OR when account has never set a custom password (!hasCustomPassword).
      if (!user && password && (!existingUserData || !existingUserData.hasCustomPassword)) {
        let allClasses = [];
        if (isMySqlActive) {
          try {
            const [cRows] = await dbPool.query('SELECT data FROM tbl_classes');
            allClasses = cRows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          } catch (_) { }
        } else {
          allClasses = readDataFile('classes.json', []);
        }

        const emailLocal = cleanEmail.includes('@') ? cleanEmail.split('@')[0].trim() : cleanEmail;
        let matchedStudent = null;
        let matchedClass = null;

        for (const cls of allClasses) {
          const stList = Array.isArray(cls?.students) ? cls.students : [];
          const foundSt = stList.find((st) => {
            const stCode = String(st?.massarCode || st?.id || '').toLowerCase().trim();
            const stEmail = String(st?.email || (stCode ? `${stCode}@lconq.ma` : '')).toLowerCase().trim();
            return (stEmail && stEmail === cleanEmail) || (stCode && cleanEmail.endsWith('@lconq.ma') && stCode === emailLocal);
          });
          if (foundSt) {
            matchedStudent = foundSt;
            matchedClass = cls;
            break;
          }
        }

        if (matchedStudent && matchedClass) {
          const rawDob = matchedStudent.dob || existingUserData?.dob || matchedStudent.crm?.notes?.[0]?.split('Naissance : ')[1] || '01/01/2009';
          const dobPass = String(rawDob).replace(/[^0-9]/g, '') || '01012009';
          if (String(password).trim() === dobPass) {
            const stCode = matchedStudent.massarCode || matchedStudent.id || existingUserData?.massarCode || existingUserData?.id;
            const resolvedId = existingUserRow?.id || existingUserData?.id || stCode;
            const hydratedUser = {
              ...(existingUserData || {}),
              id: resolvedId,
              uid: resolvedId,
              name: existingUserData?.name || matchedStudent.name || 'Élève',
              email: cleanEmail,
              role: 'student',
              tier: existingUserData?.tier || 'premium',
              xp: existingUserData?.xp || 0,
              level: existingUserData?.level || matchedClass.level || '',
              school: existingUserData?.school || 'Lycée Qualifiant 18 Novembre',
              classId: matchedClass.id,
              className: matchedClass.name || matchedClass.id,
              massarCode: stCode,
              dob: rawDob,
              studentNumber: matchedStudent.studentNumber ?? matchedStudent.numero ?? existingUserData?.studentNumber ?? null,
              hasCustomPassword: false,
              joined: existingUserData?.joined || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            const hashedDobPw = hashPassword(dobPass);
            const safeHydrated = stripSensitiveUser(hydratedUser);

            if (isMySqlActive) {
              await dbPool.query(
                'INSERT INTO tbl_users (id, email, password, role, tier, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email), password = VALUES(password), role = VALUES(role), tier = VALUES(tier), data = VALUES(data), updated_at = NOW()',
                [resolvedId, cleanEmail, hashedDobPw, 'student', safeHydrated.tier, JSON.stringify(safeHydrated)]
              ).catch(() => { });
            } else {
              const users = readDataFile('users.json', []);
              const idx = users.findIndex(u => u.id === resolvedId || (u.email || '').toLowerCase().trim() === cleanEmail);
              if (idx > -1) users[idx] = { ...safeHydrated, password: hashedDobPw };
              else users.unshift({ ...safeHydrated, password: hashedDobPw });
              writeDataFile('users.json', users);
            }
            user = safeHydrated;
          }
        }
      }

      if (!user) {
        recordFailedLogin(clientIp, cleanEmail);
        await appendLoginAuditLog({ email: cleanEmail, role: cleanEmail === (await getStoredAdminCredentials())?.email ? 'admin' : 'student', status: 'failed', ip: clientIp, req, reason: 'bad_credentials' });
        return sendJSON(res, 401, { error: 'Identifiants incorrects' });
      }

      clearLoginFailures(clientIp, cleanEmail);
      const uid = user.id || user.uid;
      const role = user.role || 'student';
      await appendLoginAuditLog({ email: user.email || cleanEmail, role, status: 'success', ip: clientIp, req });
      const token = signSessionToken({ uid, role, email: user.email });
      setSessionCookie(req, res, token);
      return sendJSON(res, 200, {
        user: {
          uid,
          id: uid,
          name: user.name || 'Élève',
          email: user.email,
          role,
          tier: user.tier || 'freemium',
          xp: user.xp || 0,
          streak: user.streak || 0,
          rank: user.rank || null,
          totalStudents: user.totalStudents || 1200,
          subscription: user.subscription || null,
          classId: user.classId || user.class_id || null,
          className: user.className || null,
          level: user.level || null,
          massarCode: user.massarCode || null,
          studentNumber: user.studentNumber || null,
          city: user.city || null,
          phone: user.phone || null,
          dob: user.dob || null,
          school: user.school || null,
          hasCustomPassword: Boolean(user.hasCustomPassword),
        },
        token
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    return sendJSON(res, 403, {
      error: "L'inscription publique est désactivée. Seuls les comptes autorisés par la direction peuvent accéder à la plateforme."
    });
  }

  // Emergency Admin Recovery (Email + One-time Recovery Code -> resets password & invalidates old sessions)
  if (pathname === '/api/auth/admin-recover' && req.method === 'POST') {
    try {
      const clientIp = getClientIp(req);
      const body = await getBody(req);
      const cleanEmail = String(body?.email || '').toLowerCase().trim();
      const recoveryCode = String(body?.recoveryCode || '').trim().toUpperCase();
      const newPassword = String(body?.newPassword || '');

      const rateCheck = checkLoginRateLimit(clientIp, cleanEmail || 'admin-recover');
      if (rateCheck.blocked) {
        return sendJSON(res, 429, { error: `Trop de tentatives. Réessayez dans ${rateCheck.waitMin} minute(s).` });
      }

      const stored = await getStoredAdminCredentials();
      const activeEmail = String(stored?.email || process.env.ADMIN_EMAIL || 'admin@lconq.ma').toLowerCase().trim();
      const fileCfg = readDataFile('config.json', {});
      let recObj = fileCfg?.admin_recovery || null;
      if (isMySqlActive && !recObj?.hash) {
        const [rRows] = await dbPool.query("SELECT value FROM tbl_config WHERE key_name = 'admin_recovery' LIMIT 1").catch(() => [[]]);
        if (rRows.length > 0) recObj = safeJsonParse(rRows[0].value, null);
      }

      if (!recObj?.hash || cleanEmail !== activeEmail || !verifyPassword(recoveryCode, recObj.hash).ok) {
        recordFailedLogin(clientIp, cleanEmail || 'admin-recover');
        await appendLoginAuditLog({ email: cleanEmail, role: 'admin', status: 'failed', ip: clientIp, req, reason: 'bad_recovery_code' });
        return sendJSON(res, 401, { error: 'Adresse Gmail ou code de récupération invalide.' });
      }

      if (!newPassword || newPassword.length < 6) {
        return sendJSON(res, 400, { error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
      }

      const nextCreds = {
        email: activeEmail,
        passwordHash: hashPassword(newPassword),
        updatedAt: new Date().toISOString(),
      };
      if (isMySqlActive) {
        await dbPool.query(
          "INSERT INTO tbl_config (key_name, value) VALUES ('admin_credentials', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
          [JSON.stringify(nextCreds)]
        );
        await dbPool.query("DELETE FROM tbl_config WHERE key_name = 'admin_recovery'").catch(() => { });
      }
      const nextCfg = { ...fileCfg, admin_credentials: nextCreds };
      delete nextCfg.admin_recovery;
      writeDataFile('config.json', nextCfg);
      await bumpSessionEpoch();
      clearLoginFailures(clientIp, cleanEmail);
      await appendLoginAuditLog({ email: activeEmail, role: 'admin', status: 'recovery', ip: clientIp, req });

      const adminUser = {
        uid: 'admin-001',
        id: 'admin-001',
        name: 'Directeur Général',
        email: activeEmail,
        role: 'admin',
        tier: 'premium',
        xp: 9999,
        streak: 100,
        rank: 1,
        totalStudents: 1200,
      };
      const token = signSessionToken({ uid: 'admin-001', role: 'admin', email: activeEmail });
      setSessionCookie(req, res, token);
      return sendJSON(res, 200, { success: true, user: adminUser, token });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Verified Google Identity Sign-In strictly restricted to configured Admin Gmail whitelist
  if (pathname === '/api/auth/google-admin' && req.method === 'POST') {
    try {
      const clientIp = getClientIp(req);
      const rateCheck = checkLoginRateLimit(clientIp, 'google-admin');
      if (rateCheck.blocked) {
        return sendJSON(res, 429, { error: `Trop de tentatives. Réessayez dans ${rateCheck.waitMin} minute(s).` });
      }
      const body = await getBody(req);
      const idToken = String(body?.credential || body?.idToken || '').trim();
      if (!idToken) return sendJSON(res, 400, { error: 'Jeton Google manquant.' });

      const cfg = readDataFile('config.json', {});
      const clientId = String(cfg?.google_oauth_client_id || process.env.GOOGLE_CLIENT_ID || '').trim();
      if (!clientId) {
        return sendJSON(res, 403, { error: 'Connexion Google non activée par l’administration.' });
      }

      const verifyResp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
      if (!verifyResp.ok) {
        recordFailedLogin(clientIp, 'google-admin');
        return sendJSON(res, 401, { error: 'Jeton Google invalide ou expiré.' });
      }
      const payload = await verifyResp.json();
      const tokenEmail = String(payload?.email || '').toLowerCase().trim();
      const emailVerified = payload?.email_verified === 'true' || payload?.email_verified === true;
      const audMatch = String(payload?.aud || '').trim() === clientId;

      const stored = await getStoredAdminCredentials();
      const activeAdminEmail = String(stored?.email || process.env.ADMIN_EMAIL || 'admin@lconq.ma').toLowerCase().trim();

      if (!emailVerified || !audMatch || tokenEmail !== activeAdminEmail) {
        recordFailedLogin(clientIp, tokenEmail || 'google-admin');
        await appendLoginAuditLog({ email: tokenEmail || 'google-unknown', role: 'admin', status: 'failed', ip: clientIp, req, reason: 'google_not_whitelisted' });
        return sendJSON(res, 403, { error: 'Ce compte Gmail n’est pas autorisé à accéder à l’administration.' });
      }

      clearLoginFailures(clientIp, tokenEmail);
      await appendLoginAuditLog({ email: activeAdminEmail, role: 'admin', status: 'google', ip: clientIp, req });
      const adminUser = {
        uid: 'admin-001',
        id: 'admin-001',
        name: 'Directeur Général',
        email: activeAdminEmail,
        role: 'admin',
        tier: 'premium',
        xp: 9999,
        streak: 100,
        rank: 1,
        totalStudents: 1200,
      };
      const token = signSessionToken({ uid: 'admin-001', role: 'admin', email: activeAdminEmail });
      setSessionCookie(req, res, token);
      return sendJSON(res, 200, { success: true, user: adminUser, token });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // ── Centralized Route Authorization Gate ──
  const session = getRequestSession(req);
  const isAdminSession = session?.role === 'admin';
  const isWriteMethod = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';

  // 1) All /api/admin/* endpoints strictly require Admin authentication
  if (pathname.startsWith('/api/admin/')) {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Accès administrateur requis. Veuillez vous reconnecter.' });
    }
  }

  // Admin Account Management (Change Director login Gmail & password securely)
  if (pathname === '/api/admin/account') {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    }
    if (req.method === 'GET') {
      const stored = await getStoredAdminCredentials();
      const defaultEmail = (process.env.ADMIN_EMAIL || 'admin@lconq.ma').toLowerCase().trim();
      const cfg = readDataFile('config.json', {});
      return sendJSON(res, 200, {
        email: stored?.email || defaultEmail,
        isCustom: Boolean(stored),
        updatedAt: stored?.updatedAt || null,
        hasRecoveryCode: Boolean(cfg?.admin_recovery?.hash),
        googleClientId: cfg?.google_oauth_client_id || '',
        sessionEpoch: getSessionEpochSync(),
      });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      try {
        const body = await getBody(req);
        const currentPassword = String(body?.currentPassword || '');
        const newEmail = String(body?.newEmail || '').toLowerCase().trim();
        const newPassword = String(body?.newPassword || '');
        const googleClientId = body?.googleClientId !== undefined ? String(body.googleClientId || '').trim() : undefined;

        if (!currentPassword) {
          return sendJSON(res, 400, { error: 'Veuillez saisir votre mot de passe actuel.' });
        }

        const stored = await getStoredAdminCredentials();
        const currentActiveEmail = stored?.email || (process.env.ADMIN_EMAIL || 'admin@lconq.ma').toLowerCase().trim();
        const verifyCurrent = await verifyAdminLogin(currentActiveEmail, currentPassword);
        if (!verifyCurrent.ok) {
          return sendJSON(res, 401, { error: 'Mot de passe actuel incorrect.' });
        }

        const targetEmail = newEmail || currentActiveEmail;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
          return sendJSON(res, 400, { error: 'Veuillez saisir une adresse e-mail valide (ex: votre.nom@gmail.com).' });
        }

        if (newPassword && newPassword.length < 6) {
          return sendJSON(res, 400, { error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
        }

        const finalPasswordPlain = newPassword || currentPassword;
        const passwordHash = hashPassword(finalPasswordPlain);
        const updatedAt = new Date().toISOString();
        const nextCreds = {
          email: targetEmail,
          passwordHash,
          updatedAt,
        };

        const cfg = readDataFile('config.json', {});
        const nextCfg = { ...cfg, admin_credentials: nextCreds };
        if (googleClientId !== undefined) {
          nextCfg.google_oauth_client_id = googleClientId;
        }

        if (isMySqlActive) {
          await dbPool.query(
            "INSERT INTO tbl_config (key_name, value) VALUES ('admin_credentials', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
            [JSON.stringify(nextCreds)]
          );
          if (googleClientId !== undefined) {
            await dbPool.query(
              "INSERT INTO tbl_config (key_name, value) VALUES ('google_oauth_client_id', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
              [JSON.stringify(googleClientId)]
            );
          }
        }
        writeDataFile('config.json', nextCfg);
        flushPendingWritesSync();
        invalidateApiCache();

        const updatedAdminUser = {
          uid: 'admin-001',
          id: 'admin-001',
          name: 'Directeur Général',
          email: targetEmail,
          role: 'admin',
          tier: 'premium',
          xp: 9999,
          streak: 100,
          rank: 1,
          totalStudents: 1200,
        };
        const token = signSessionToken({ uid: 'admin-001', role: 'admin', email: targetEmail });
        setSessionCookie(req, res, token);

        return sendJSON(res, 200, {
          success: true,
          user: updatedAdminUser,
          token,
          account: {
            email: targetEmail,
            isCustom: true,
            updatedAt,
            googleClientId: nextCfg.google_oauth_client_id || '',
          },
        });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // Generate a 1-time Emergency Recovery Code for Admin
  if (pathname === '/api/admin/recovery-code' && req.method === 'POST') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
      const plainCode = `GAMACO-${part()}-${part()}-${part()}`;
      const recPayload = { hash: hashPassword(plainCode), createdAt: new Date().toISOString() };
      if (isMySqlActive) {
        await dbPool.query(
          "INSERT INTO tbl_config (key_name, value) VALUES ('admin_recovery', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
          [JSON.stringify(recPayload)]
        );
      }
      const cfg = readDataFile('config.json', {});
      writeDataFile('config.json', { ...(cfg || {}), admin_recovery: recPayload });
      return sendJSON(res, 200, { success: true, recoveryCode: plainCode, createdAt: recPayload.createdAt });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Login audit logs & remote session revocation
  if (pathname === '/api/admin/security-logs' && req.method === 'GET') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    const cfg = readDataFile('config.json', {});
    return sendJSON(res, 200, {
      logs: Array.isArray(cfg?.security_login_logs) ? cfg.security_login_logs : [],
      sessionEpoch: getSessionEpochSync(),
    });
  }

  if (pathname === '/api/admin/revoke-sessions' && req.method === 'POST') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const nextEpoch = await bumpSessionEpoch();
      const token = signSessionToken({ uid: session.uid || 'admin-001', role: 'admin', email: session.email || '' });
      setSessionCookie(req, res, token);
      return sendJSON(res, 200, { success: true, sessionEpoch: nextEpoch, token });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Authenticated Student self-service password change
  if (pathname === '/api/auth/change-password' && req.method === 'POST') {
    if (!session) return sendJSON(res, 401, { error: 'Authentification requise.' });
    try {
      const { currentPassword, newPassword } = await getBody(req);
      if (!currentPassword || !newPassword || String(newPassword).length < 6) {
        return sendJSON(res, 400, { error: 'Mot de passe actuel requis et nouveau mot de passe d’au moins 6 caractères.' });
      }
      const uid = session.uid;
      let userData = null;
      let dbRow = null;
      if (isMySqlActive) {
        const [rows] = await dbPool.query('SELECT * FROM tbl_users WHERE id = ? LIMIT 1', [uid]);
        if (rows.length > 0) {
          dbRow = rows[0];
          userData = safeJsonParse(dbRow.data, {});
        }
      }
      const users = readDataFile('users.json', []);
      const fileIdx = users.findIndex(u => u.id === uid || u.uid === uid);
      if (!userData && fileIdx > -1) userData = users[fileIdx];

      const storedPw = dbRow?.password || userData?.password;
      const defaultDobPass = userData?.dob ? String(userData.dob).replace(/[^0-9]/g, '') : '';
      const pwValid = (storedPw && verifyPassword(currentPassword, storedPw).ok) ||
        (!userData?.hasCustomPassword && defaultDobPass && String(currentPassword).trim() === defaultDobPass);

      if (!pwValid) {
        return sendJSON(res, 401, { error: 'Mot de passe actuel incorrect.' });
      }

      const nextHash = hashPassword(newPassword);
      const updatedUser = stripSensitiveUser({ ...(userData || {}), id: uid, uid, hasCustomPassword: true, updatedAt: new Date().toISOString() });
      if (isMySqlActive) {
        await dbPool.query(
          'UPDATE tbl_users SET password = ?, data = ?, updated_at = NOW() WHERE id = ?',
          [nextHash, JSON.stringify(updatedUser), uid]
        );
      }
      if (fileIdx > -1) {
        users[fileIdx] = { ...updatedUser, password: nextHash };
        writeDataFile('users.json', users);
      }
      return sendJSON(res, 200, { success: true, user: updatedUser });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Admin Home Page Showcase Curation & Public Settings
  if (pathname === '/api/admin/home-showcase' && req.method === 'GET') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const [settings, customChapters] = await Promise.all([loadHomeSettings(), loadCustomChapters()]);
      const showcaseMap = new Map();

      if (isMySqlActive) {
        const [sRows] = await dbPool.query('SELECT * FROM tbl_home_showcase');
        for (const r of sRows) {
          showcaseMap.set(r.lesson_id, {
            lessonId: r.lesson_id,
            level: r.level || '',
            chapterKey: r.chapter_key || '',
            category: r.category || 'course',
            isApproved: Boolean(r.is_approved),
            isFeatured: Boolean(r.is_featured),
            displayOrder: Number(r.display_order ?? 100),
            customTitle: r.custom_title || '',
            customBadge: r.custom_badge || '',
            approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
          });
        }
        const [lRows] = await dbPool.query('SELECT id, title, subject, level, doc_type, data, created_at, updated_at FROM tbl_lessons ORDER BY updated_at DESC');
        const items = lRows.map(r => {
          const parsed = safeJsonParse(r.data, {});
          if (parsed?.isArchived === true || parsed?.is_archived === true) return null;
          const docType = r.doc_type || parsed?.docType || parsed?.doc_type || parsed?.content?.doc_type || 'course';
          const level = r.level || parsed?.level || parsed?.content?.level || 'common_core_sci';
          const sc = showcaseMap.get(r.id);
          const secs = Array.isArray(parsed?.content?.sections) ? parsed.content.sections : (Array.isArray(parsed?.sections) ? parsed.sections : []);
          return {
            id: r.id,
            title: r.title || parsed?.title || 'Sans titre',
            subject: r.subject || parsed?.subject || 'Mathématiques',
            level: sc?.level || level,
            chapterKey: sc?.chapterKey || '',
            docType,
            category: sc?.category || classifyShowcaseCategory(docType),
            teacher: parsed?.teacher || parsed?.content?.header?.teacher || '',
            sectionCount: secs.length,
            isActive: parsed?.isActive !== undefined ? Boolean(parsed.isActive) : true,
            isApproved: sc ? sc.isApproved : false,
            isFeatured: sc ? sc.isFeatured : false,
            displayOrder: sc ? sc.displayOrder : 100,
            customTitle: sc?.customTitle || '',
            customBadge: sc?.customBadge || '',
            approvedAt: sc?.approvedAt || null,
            createdAt: parsed?.createdAt || (r.created_at ? new Date(r.created_at).toISOString() : null),
            updatedAt: parsed?.updatedAt || (r.updated_at ? new Date(r.updated_at).toISOString() : null),
          };
        }).filter(Boolean);
        return sendJSON(res, 200, { items, customChapters, settings });
      }

      const fileShowcase = readDataFile('home_showcase.json', []);
      for (const s of fileShowcase) showcaseMap.set(s.lessonId, s);
      const fileLessons = readDataFile('lessons.json', []);
      const items = fileLessons
        .filter(l => !(l.isArchived === true || l.is_archived === true))
        .map(l => {
          const docType = l.docType || l.doc_type || l.content?.doc_type || 'course';
          const sc = showcaseMap.get(l.id);
          const secs = Array.isArray(l?.content?.sections) ? l.content.sections : (Array.isArray(l?.sections) ? l.sections : []);
          return {
            id: l.id,
            title: l.title || 'Sans titre',
            subject: l.subject || 'Mathématiques',
            level: sc?.level || l.level || l.content?.level || 'common_core_sci',
            chapterKey: sc?.chapterKey || '',
            docType,
            category: sc?.category || classifyShowcaseCategory(docType),
            teacher: l.teacher || l.content?.header?.teacher || '',
            sectionCount: secs.length,
            isActive: l.isActive !== undefined ? Boolean(l.isActive) : true,
            isApproved: Boolean(sc?.isApproved),
            isFeatured: Boolean(sc?.isFeatured),
            displayOrder: Number(sc?.displayOrder ?? 100),
            customTitle: sc?.customTitle || '',
            customBadge: sc?.customBadge || '',
            approvedAt: sc?.approvedAt || null,
            createdAt: l.createdAt || null,
            updatedAt: l.updatedAt || null,
          };
        });
      return sendJSON(res, 200, { items, customChapters, settings });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/home-showcase/approve' && (req.method === 'POST' || req.method === 'PUT')) {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const body = await getBody(req);
      const updates = Array.isArray(body?.updates) ? body.updates : [body];
      const validUpdates = updates.filter(u => u && String(u.lessonId || u.lesson_id || '').trim());
      if (validUpdates.length === 0) {
        return sendJSON(res, 400, { error: 'Aucun document spécifié.' });
      }
      const nowIso = new Date().toISOString();
      const normalized = validUpdates.map(u => {
        const lessonId = String(u.lessonId || u.lesson_id).trim();
        const isApproved = u.isApproved !== undefined ? Boolean(u.isApproved) : true;
        const isFeatured = u.isFeatured !== undefined ? Boolean(u.isFeatured) : false;
        const displayOrder = Number.isFinite(Number(u.displayOrder)) ? Number(u.displayOrder) : 100;
        const category = u.category || classifyShowcaseCategory(u.docType);
        const level = String(u.level || '').trim();
        const chapterKey = String(u.chapterKey || u.chapter_key || '').trim();
        const customTitle = String(u.customTitle || '');
        const customBadge = String(u.customBadge || '').slice(0, 64);
        return { lessonId, level, chapterKey, category, isApproved, isFeatured, displayOrder, customTitle, customBadge, approvedAt: isApproved ? nowIso : null };
      });

      if (isMySqlActive) {
        await withDbTransaction(async (conn) => {
          for (const item of normalized) {
            await conn.query(
              `INSERT INTO tbl_home_showcase (lesson_id, level, chapter_key, category, is_approved, is_featured, display_order, custom_title, custom_badge, approved_by, approved_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE
                 level = VALUES(level),
                 chapter_key = VALUES(chapter_key),
                 category = VALUES(category),
                 is_approved = VALUES(is_approved),
                 is_featured = VALUES(is_featured),
                 display_order = VALUES(display_order),
                 custom_title = VALUES(custom_title),
                 custom_badge = VALUES(custom_badge),
                 approved_at = IF(VALUES(is_approved) = 1, COALESCE(approved_at, NOW()), NULL),
                 updated_at = NOW()`,
              [
                item.lessonId,
                item.level,
                item.chapterKey,
                item.category,
                item.isApproved ? 1 : 0,
                item.isFeatured ? 1 : 0,
                item.displayOrder,
                item.customTitle,
                item.customBadge,
                session?.email || 'admin',
                item.isApproved ? new Date() : null,
              ]
            );
          }
        });
      }

      const fileList = readDataFile('home_showcase.json', []);
      for (const item of normalized) {
        const idx = fileList.findIndex(x => x.lessonId === item.lessonId);
        if (idx > -1) fileList[idx] = { ...fileList[idx], ...item, updatedAt: nowIso };
        else fileList.push({ ...item, createdAt: nowIso, updatedAt: nowIso });
      }
      writeDataFile('home_showcase.json', fileList);
      invalidateApiCache('public:home');
      apiResponseCache.delete('public:home');
      return sendJSON(res, 200, { success: true, updated: normalized });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/home-showcase/chapters' && (req.method === 'POST' || req.method === 'PUT')) {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const body = await getBody(req);
      const chapKey = String(body?.key || body?.chapter_key || '').trim() || `custom_${Date.now().toString(36)}`;
      const level = String(body?.level || '').trim();
      const num = Math.max(1, Number(body?.num) || 1);
      const semester = body?.semester === 'S2' ? 'S2' : 'S1';
      const titleFr = String(body?.titleFr || body?.title_fr || '').trim();
      const titleAr = String(body?.titleAr || body?.title_ar || '').trim() || titleFr;
      if (!level || !titleFr) {
        return sendJSON(res, 400, { error: 'Niveau et titre du chapitre requis.' });
      }
      const nextChap = { key: chapKey, level, num, semester, titleFr, titleAr };
      if (isMySqlActive) {
        await dbPool.query(
          `INSERT INTO tbl_official_chapters (chapter_key, level, num, semester, title_fr, title_ar)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE level = VALUES(level), num = VALUES(num), semester = VALUES(semester), title_fr = VALUES(title_fr), title_ar = VALUES(title_ar), updated_at = NOW()`,
          [chapKey, level, num, semester, titleFr, titleAr]
        );
      }
      const list = readDataFile('official_chapters.json', []);
      const idx = list.findIndex(c => c.key === chapKey);
      if (idx > -1) list[idx] = nextChap;
      else list.push(nextChap);
      writeDataFile('official_chapters.json', list);
      invalidateApiCache('public:home');
      return sendJSON(res, 200, { success: true, chapter: nextChap });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/home-showcase/settings' && (req.method === 'PUT' || req.method === 'POST')) {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const body = await getBody(req);
      const next = {
        ...getDefaultHomeSettings(),
        ...(await loadHomeSettings()),
        ...(body || {}),
        id: 'default',
        updatedAt: new Date().toISOString(),
      };
      if (isMySqlActive) {
        await dbPool.query(
          `INSERT INTO tbl_home_settings (id, hero_title, hero_title_ar, hero_subtitle, hero_subtitle_ar, announcement_text, show_solutions_public, show_stats_banner, allow_public_pdf, data)
           VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             hero_title = VALUES(hero_title),
             hero_title_ar = VALUES(hero_title_ar),
             hero_subtitle = VALUES(hero_subtitle),
             hero_subtitle_ar = VALUES(hero_subtitle_ar),
             announcement_text = VALUES(announcement_text),
             show_solutions_public = VALUES(show_solutions_public),
             show_stats_banner = VALUES(show_stats_banner),
             allow_public_pdf = VALUES(allow_public_pdf),
             data = VALUES(data),
             updated_at = NOW()`,
          [
            String(next.heroTitle || ''),
            String(next.heroTitleAr || ''),
            String(next.heroSubtitle || ''),
            String(next.heroSubtitleAr || ''),
            String(next.announcementText || ''),
            next.showSolutionsPublic ? 1 : 0,
            next.showStatsBanner ? 1 : 0,
            next.allowPublicPdf ? 1 : 0,
            JSON.stringify(next),
          ]
        );
      }
      writeDataFile('home_settings.json', next);
      invalidateApiCache('public:home');
      return sendJSON(res, 200, { success: true, settings: next });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // ── Admin Master Document QR Lock Endpoints (Atomic Lock/Unlock/Schedule/PIN for ALL QRs of a lesson) ──
  if (pathname === '/api/admin/qr-links/lock-lesson' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const lessonId = String(body?.lessonId || '').trim();
      if (!lessonId) return sendJSON(res, 400, { error: 'lessonId requis' });

      const allowedModes = new Set(['active', 'locked', 'scheduled', 'pin']);
      const mode = allowedModes.has(body?.mode) ? body.mode : 'locked';
      const unlockAt = mode === 'scheduled' ? String(body?.unlockAt || '').trim() : '';
      const pinCode = mode === 'pin' ? String(body?.pinCode || '').trim() : '';
      const nowIso = new Date().toISOString();

      const hydrated = await loadHydratedLessonById(lessonId);
      const docType = normalizeQrDocTypeServer(
        body?.docType || hydrated?.docType || hydrated?.doc_type || 'devoir_prime'
      );
      const docTitle = String(body?.title || hydrated?.title || 'Devoir').slice(0, 255);
      const docLevel = String(body?.level || hydrated?.level || '').slice(0, 100);
      const qrLockObj = { mode, unlockAt, pinCode, updatedAt: nowIso };

      // 1. Persist authoritative master lock inside the lesson's devoir_prime_meta (MySQL + JSON)
      if (hydrated) {
        const nextContent = {
          ...(hydrated.content && typeof hydrated.content === 'object' ? hydrated.content : {}),
          devoir_prime_meta: {
            ...(hydrated.content?.devoir_prime_meta && typeof hydrated.content.devoir_prime_meta === 'object'
              ? hydrated.content.devoir_prime_meta
              : {}),
            qrLock: qrLockObj,
          },
        };
        const updatedLessonObj = { ...hydrated, content: nextContent, updatedAt: nowIso };
        if (isMySqlActive) {
          await dbPool.query('UPDATE tbl_lessons SET data = ?, updated_at = NOW() WHERE id = ?', [
            JSON.stringify(updatedLessonObj),
            lessonId,
          ]).catch(() => { });
          await dbPool.query(
            'UPDATE tbl_devoir_primes SET meta = ?, updated_at = NOW() WHERE lesson_id = ? OR id = ?',
            [JSON.stringify(nextContent.devoir_prime_meta), lessonId, `dp-${lessonId}`]
          ).catch(() => { });
        }
        const lessonsJson = readDataFile('lessons.json', []);
        const lIdx = lessonsJson.findIndex(l => l.id === lessonId);
        if (lIdx >= 0) {
          lessonsJson[lIdx] = updatedLessonObj;
          writeDataFile('lessons.json', lessonsJson);
        }
      }

      // 2. Ensure the root QR link exists and reflects the exact master lock
      const existingLessonLinks = await findQrLinksByLessonId(lessonId);
      const existingRoot = existingLessonLinks.find(l => !String(l.questionRef || '').trim());
      const rootShortCode = existingRoot?.shortCode || buildShortQrCodeServer({ docType, lessonId });
      await upsertQrLinkRecord({
        ...(existingRoot || {}),
        shortCode: rootShortCode,
        title: existingRoot?.title || docTitle,
        docType: existingRoot?.docType || docType,
        level: existingRoot?.level || docLevel,
        lessonId,
        questionRef: '',
        destinationType: existingRoot?.destinationType || 'solution',
        mode,
        unlockAt,
        pinCode,
        isActive: true,
      });

      // 3. Synchronize ALL existing per-question QR links for this lessonId atomically
      const updatedLinks = [];
      for (const lnk of existingLessonLinks) {
        if (!String(lnk.questionRef || '').trim()) continue;
        const saved = await upsertQrLinkRecord({
          ...lnk,
          id: lnk.id,
          mode,
          unlockAt,
          pinCode,
        });
        updatedLinks.push(saved);
      }

      const freshLinks = await findQrLinksByLessonId(lessonId);
      const blockedScans = freshLinks.reduce((s, l) => s + Number(l.blockedScanCount || 0), 0);
      return sendJSON(res, 200, {
        success: true,
        lessonId,
        lock: qrLockObj,
        updatedCount: freshLinks.length,
        blockedScans,
        links: freshLinks,
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname.startsWith('/api/admin/qr-links/lesson-lock/') && req.method === 'GET') {
    try {
      const lessonId = decodeURIComponent(pathname.slice('/api/admin/qr-links/lesson-lock/'.length)).trim();
      if (!lessonId) return sendJSON(res, 400, { error: 'lessonId requis' });
      const [hydrated, settings, lessonLinks] = await Promise.all([
        loadHydratedLessonById(lessonId),
        loadQrSettings(),
        findQrLinksByLessonId(lessonId),
      ]);
      const lock = await resolveDocumentMasterQrLock(lessonId, hydrated, settings);
      const blockedScans = lessonLinks.reduce((s, l) => s + Number(l.blockedScanCount || 0), 0);
      const totalScans = lessonLinks.reduce((s, l) => s + Number(l.scanCount || 0), 0);
      return sendJSON(res, 200, {
        lessonId,
        lock,
        totalQrCount: lessonLinks.length,
        blockedScans,
        totalScans,
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // ── Admin Smart QR Studio Endpoints ──
  if (pathname === '/api/admin/qr-links') {
    if (req.method === 'GET') {
      try {
        const [links, settings] = await Promise.all([loadAllQrLinks(), loadQrSettings()]);
        const totalScans = links.reduce((sum, l) => sum + Number(l.scanCount || 0), 0);
        const totalConfused = links.reduce((sum, l) => sum + Number(l.confusedCount || 0), 0);
        const totalBlocked = links.reduce((sum, l) => sum + Number(l.blockedScanCount || 0), 0);
        const lockedCount = links.filter(l => l.mode === 'locked' || l.mode === 'scheduled' || l.mode === 'pin').length;
        return sendJSON(res, 200, {
          links,
          settings,
          stats: {
            totalLinks: links.length,
            totalScans,
            totalConfused,
            totalBlocked,
            lockedCount
          }
        });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'POST') {
      try {
        const body = await getBody(req);
        if (Array.isArray(body?.batch)) {
          const created = [];
          for (const item of body.batch) {
            if (!item) continue;
            created.push(await upsertQrLinkRecord(item));
          }
          return sendJSON(res, 200, { success: true, links: created });
        }
        const saved = await upsertQrLinkRecord(body || {});
        return sendJSON(res, 200, { success: true, link: saved });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  if (pathname.startsWith('/api/admin/qr-links/')) {
    const idOrCode = decodeURIComponent(pathname.slice('/api/admin/qr-links/'.length)).trim();
    if (req.method === 'PUT') {
      try {
        const body = await getBody(req);
        const existing = await findQrLinkByCodeOrId(idOrCode);
        if (!existing) return sendJSON(res, 404, { error: 'Lien QR introuvable' });
        const saved = await upsertQrLinkRecord({ ...existing, ...body, id: existing.id });
        return sendJSON(res, 200, { success: true, link: saved });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
    if (req.method === 'DELETE') {
      try {
        const existing = await findQrLinkByCodeOrId(idOrCode);
        if (!existing) return sendJSON(res, 404, { error: 'Lien QR introuvable' });
        if (isMySqlActive) {
          await dbPool.query('DELETE FROM tbl_qr_links WHERE id = ?', [existing.id]);
        }
        const list = readDataFile('qr_links.json', []).filter(l => l.id !== existing.id);
        writeDataFile('qr_links.json', list);
        return sendJSON(res, 200, { success: true });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  if (pathname === '/api/admin/qr-settings' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const current = await loadQrSettings();
      const next = {
        ...current,
        ...(body || {}),
        style: { ...current.style, ...(body?.style || {}) },
        routingRules: { ...current.routingRules, ...(body?.routingRules || {}) }
      };
      const fileCfg = readDataFile('config.json', {});
      fileCfg.qr_settings = next;
      writeDataFile('config.json', fileCfg);
      if (isMySqlActive) {
        await dbPool.query(
          "INSERT INTO tbl_config (key_name, value) VALUES ('qr_settings', ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()",
          [JSON.stringify(next)]
        );
      }
      return sendJSON(res, 200, { success: true, settings: next });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/qr-migrate-legacy' && req.method === 'POST') {
    try {
      const targetOrigin = 'https://lconq.com';
      const rewriteLegacyUrl = (u) => String(u || '')
        .replace(/https?:\/\/(?:www\.)?lconq\.ma/gi, targetOrigin)
        .replace(/https?:\/\/(?:www\.)?elboutkhili\.jimdofree\.com/gi, targetOrigin);

      const links = await loadAllQrLinks();
      let updatedCount = 0;
      for (const l of links) {
        const nextUrl = rewriteLegacyUrl(l.targetUrl);
        if (nextUrl !== l.targetUrl) {
          await upsertQrLinkRecord({ ...l, targetUrl: nextUrl });
          updatedCount++;
        }
      }

      const fileCfg = readDataFile('config.json', {});
      if (fileCfg?.branding?.profSite && /lconq\.ma|elboutkhili\.jimdofree\.com/i.test(fileCfg.branding.profSite)) {
        fileCfg.branding.profSite = targetOrigin;
      }
      if (fileCfg?.qr_settings) {
        fileCfg.qr_settings.baseDomain = targetOrigin;
      }
      writeDataFile('config.json', fileCfg);
      if (isMySqlActive) {
        if (fileCfg?.branding) {
          await dbPool.query("INSERT INTO tbl_config (key_name, value) VALUES ('branding', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [JSON.stringify(fileCfg.branding)]).catch(() => { });
        }
        if (fileCfg?.qr_settings) {
          await dbPool.query("INSERT INTO tbl_config (key_name, value) VALUES ('qr_settings', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [JSON.stringify(fileCfg.qr_settings)]).catch(() => { });
        }
      }
      return sendJSON(res, 200, { success: true, updatedCount, baseDomain: targetOrigin });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/qr-sync-documents' && req.method === 'POST') {
    try {
      const [existingLinks, settings] = await Promise.all([loadAllQrLinks(), loadQrSettings()]);
      let allLessons = [];
      if (isMySqlActive) {
        const [rows] = await dbPool.query('SELECT id, title, level, doc_type, data FROM tbl_lessons ORDER BY updated_at DESC').catch(() => [[]]);
        allLessons = rows.map(r => {
          const parsed = safeJsonParse(r.data, {});
          return {
            id: r.id,
            title: r.title || parsed?.title || 'Document',
            level: r.level || parsed?.level || '',
            docType: r.doc_type || parsed?.docType || parsed?.doc_type || parsed?.type || 'course'
          };
        });
      } else {
        allLessons = readDataFile('lessons.json', []).map(l => ({
          id: l.id,
          title: l.title || 'Document',
          level: l.level || '',
          docType: l.docType || l.doc_type || l.type || 'course'
        }));
      }

      const existingByLessonRoot = new Set(
        existingLinks
          .filter(l => l.lessonId && !l.questionRef)
          .map(l => String(l.lessonId))
      );
      const existingByCode = new Set(
        existingLinks.map(l => String(l.shortCode || '').toLowerCase())
      );

      let createdCount = 0;
      let skippedCount = 0;

      for (const lesson of allLessons) {
        if (!lesson?.id) continue;
        const canonicalDocType = normalizeQrDocTypeServer(lesson.docType);
        const shortCode = buildShortQrCodeServer({ docType: canonicalDocType, lessonId: lesson.id });
        if (existingByLessonRoot.has(String(lesson.id)) || existingByCode.has(shortCode.toLowerCase())) {
          skippedCount++;
          continue;
        }
        const rule = settings.routingRules?.[canonicalDocType] || 'solution';
        const defaultMode = (canonicalDocType === 'devoir_prime' && settings.lockDevoirPrimeByDefault !== false)
          ? 'locked'
          : 'active';
        await upsertQrLinkRecord({
          shortCode,
          title: lesson.title || 'Document',
          docType: canonicalDocType,
          level: lesson.level || '',
          lessonId: lesson.id,
          questionRef: '',
          destinationType: rule === 'disabled' ? 'solution' : rule,
          mode: defaultMode,
          isActive: rule !== 'disabled'
        });
        existingByLessonRoot.add(String(lesson.id));
        existingByCode.add(shortCode.toLowerCase());
        createdCount++;
      }

      return sendJSON(res, 200, {
        success: true,
        createdCount,
        skippedCount,
        totalDocuments: allLessons.length,
        totalLinks: existingLinks.length + createdCount
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // ── Admin Teacher Second Brain & Didactic Atelier (/api/admin/teacher-brain) ──
  const mapBrainDbRow = (r) => {
    const extra = safeJsonParse(r.data, {});
    return {
      ...(extra && typeof extra === 'object' ? extra : {}),
      id: r.id,
      kind: r.kind || extra?.kind || 'idea',
      title: r.title || extra?.title || '',
      level: r.level || extra?.level || '',
      lessonId: r.lesson_id || extra?.lessonId || '',
      status: r.status || extra?.status || 'active',
      isPinned: Boolean(r.is_pinned ?? extra?.isPinned),
      reviewCount: Number(r.review_count ?? extra?.reviewCount ?? 0),
      lastReviewedAt: r.last_reviewed_at ? new Date(r.last_reviewed_at).toISOString() : (extra?.lastReviewedAt || null),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : (extra?.createdAt || new Date().toISOString()),
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : (extra?.updatedAt || new Date().toISOString()),
    };
  };

  const loadAllBrainItems = async () => {
    if (isMySqlActive) {
      try {
        const [rows] = await dbPool.query('SELECT * FROM tbl_teacher_brain ORDER BY is_pinned DESC, updated_at DESC');
        const list = rows.map(mapBrainDbRow);
        writeDataFile('teacher_brain.json', list);
        return list;
      } catch (_) { }
    }
    return readDataFile('teacher_brain.json', []);
  };

  const upsertBrainItem = async (input) => {
    const now = new Date().toISOString();
    const list = readDataFile('teacher_brain.json', []);
    const existing = input?.id ? list.find(x => x.id === input.id) : null;
    const id = String(input?.id || `br_${crypto.randomBytes(6).toString('hex')}`).slice(0, 64);
    const cleanTags = Array.isArray(input?.tags)
      ? Array.from(new Set(input.tags.map(t => String(t || '').trim().replace(/^#/, '')).filter(Boolean))).slice(0, 16)
      : (Array.isArray(existing?.tags) ? existing.tags : []);
    const cleanLinks = Array.isArray(input?.links)
      ? Array.from(new Set(input.links.map(l => String(l || '').trim()).filter(Boolean))).slice(0, 24)
      : (Array.isArray(existing?.links) ? existing.links : []);
    const record = {
      ...(existing || {}),
      ...(input || {}),
      id,
      kind: String(input?.kind ?? existing?.kind ?? 'idea').slice(0, 32),
      title: String(input?.title ?? existing?.title ?? '').slice(0, 255),
      content: String(input?.content ?? existing?.content ?? ''),
      level: String(input?.level ?? existing?.level ?? '').slice(0, 100),
      lessonId: String(input?.lessonId ?? existing?.lessonId ?? '').slice(0, 64),
      lessonTitle: String(input?.lessonTitle ?? existing?.lessonTitle ?? '').slice(0, 255),
      convertedLessonId: String(input?.convertedLessonId ?? existing?.convertedLessonId ?? '').slice(0, 64),
      status: String(input?.status ?? existing?.status ?? 'active').slice(0, 32),
      isPinned: input?.isPinned !== undefined ? Boolean(input.isPinned) : Boolean(existing?.isPinned),
      reviewCount: input?.reviewCount !== undefined ? Number(input.reviewCount || 0) : Number(existing?.reviewCount || 0),
      lastReviewedAt: input?.lastReviewedAt !== undefined ? input.lastReviewedAt : (existing?.lastReviewedAt || null),
      tags: cleanTags,
      links: cleanLinks,
      aiInsights: Array.isArray(input?.aiInsights) ? input.aiInsights : (Array.isArray(existing?.aiInsights) ? existing.aiInsights : []),
      sourceRef: String(input?.sourceRef ?? existing?.sourceRef ?? '').slice(0, 255),
      progress: input?.progress !== undefined ? Math.max(0, Math.min(100, Number(input.progress) || 0)) : Number(existing?.progress || 0),
      milestones: Array.isArray(input?.milestones) ? input.milestones : (Array.isArray(existing?.milestones) ? existing.milestones : []),
      createdAt: existing?.createdAt || input?.createdAt || now,
      updatedAt: now,
    };

    if (isMySqlActive) {
      const reviewedSql = record.lastReviewedAt ? new Date(record.lastReviewedAt) : null;
      await dbPool.query(
        `INSERT INTO tbl_teacher_brain
         (id, kind, title, level, lesson_id, status, is_pinned, review_count, last_reviewed_at, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           kind = VALUES(kind), title = VALUES(title), level = VALUES(level),
           lesson_id = VALUES(lesson_id), status = VALUES(status),
           is_pinned = VALUES(is_pinned), review_count = VALUES(review_count),
           last_reviewed_at = VALUES(last_reviewed_at), data = VALUES(data), updated_at = NOW()`,
        [
          record.id, record.kind, record.title, record.level, record.lessonId,
          record.status, record.isPinned ? 1 : 0, record.reviewCount,
          reviewedSql && !Number.isNaN(reviewedSql.getTime()) ? reviewedSql : null,
          JSON.stringify(record)
        ]
      );
    }

    const idx = list.findIndex(x => x.id === record.id);
    if (idx >= 0) list[idx] = record;
    else list.unshift(record);
    writeDataFile('teacher_brain.json', list);
    return record;
  };

  if (pathname === '/api/admin/teacher-brain') {
    if (req.method === 'GET') {
      try {
        const items = await loadAllBrainItems();
        return sendJSON(res, 200, { items });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
    if (req.method === 'POST') {
      try {
        const body = await getBody(req);
        const saved = await upsertBrainItem(body || {});
        return sendJSON(res, 200, { success: true, item: saved });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  if (pathname.startsWith('/api/admin/teacher-brain/')) {
    const itemId = decodeURIComponent(pathname.slice('/api/admin/teacher-brain/'.length)).trim();
    if (req.method === 'PUT') {
      try {
        const body = await getBody(req);
        const all = await loadAllBrainItems();
        const existing = all.find(x => x.id === itemId);
        const saved = await upsertBrainItem({ ...(existing || {}), ...(body || {}), id: itemId });
        return sendJSON(res, 200, { success: true, item: saved });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
    if (req.method === 'DELETE') {
      try {
        if (isMySqlActive) {
          await dbPool.query('DELETE FROM tbl_teacher_brain WHERE id = ?', [itemId]).catch(() => { });
        }
        const list = readDataFile('teacher_brain.json', []).filter(x => x.id !== itemId);
        writeDataFile('teacher_brain.json', list);
        return sendJSON(res, 200, { success: true });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // ── Real Bibliographic Reference Search (OpenAlex + Crossref + OpenLibrary + Wikipedia) ──
  if (pathname === '/api/admin/editorial/search-references' && req.method === 'POST') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const body = await getBody(req);
      const query = String(body?.query || '').trim();
      const lang = ['ar', 'fr', 'en'].includes(body?.language) ? body.language : 'ar';
      const limit = Math.min(20, Math.max(4, Number(body?.limit) || 12));
      if (!query) return sendJSON(res, 200, { references: [], sources: {} });

      const fetchJsonSafe = async (url, timeoutMs = 8000) => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const resp = await fetch(url, {
            signal: ctrl.signal,
            headers: {
              'User-Agent': 'LCONQ-EditorialStudio/1.0 (https://lconq.com)',
              Accept: 'application/json',
            },
          });
          if (!resp.ok) return null;
          return await resp.json();
        } catch {
          return null;
        } finally {
          clearTimeout(t);
        }
      };

      const encodedQ = encodeURIComponent(query);
      const wikiHost = lang === 'ar' ? 'ar.wikipedia.org' : lang === 'fr' ? 'fr.wikipedia.org' : 'en.wikipedia.org';

      const extractCoreKeywords = (raw) => {
        const stop = new Set([
          'في', 'من', 'على', 'عن', 'إلى', 'الى', 'مع', 'و', 'أو', 'او', 'بين', 'حول', 'زمن', 'عصر', 'كيف', 'لماذا', 'ما', 'هل', 'هذا', 'هذه', 'التي', 'الذي',
          'le', 'la', 'les', 'de', 'du', 'des', 'un', 'une', 'et', 'en', 'au', 'aux', 'dans', 'pour', 'par', 'sur', 'avec', 'sans', 'the', 'of', 'in', 'and', 'to', 'for', 'on'
        ]);
        const tokens = String(raw || '')
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .map((w) => w.trim())
          .filter((w) => w.length >= 3 && !stop.has(w.toLowerCase()));
        return tokens.slice(0, 3).join(' ');
      };

      const [googleBooksRes, openAlexRes, crossrefRes, openLibRes, wikiRes] = await Promise.all([
        fetchJsonSafe(`https://www.googleapis.com/books/v1/volumes?q=${encodedQ}&maxResults=5&printType=books`),
        fetchJsonSafe(`https://api.openalex.org/works?search=${encodedQ}&per-page=5&sort=cited_by_count:desc`),
        fetchJsonSafe(`https://api.crossref.org/works?query=${encodedQ}&rows=5`),
        fetchJsonSafe(`https://openlibrary.org/search.json?q=${encodedQ}&limit=5`),
        fetchJsonSafe(`https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodedQ}&srlimit=4&format=json&utf8=1`),
      ]);

      const references = [];
      const seen = new Set();
      const pushUnique = (ref) => {
        if (!ref?.title) return;
        const key = String(ref.doi || ref.title).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '').slice(0, 80);
        if (!key || seen.has(key)) return;
        seen.add(key);
        references.push(ref);
      };

      // 0. Google Books (rich Arabic, French & English real published books)
      (googleBooksRes?.items || []).forEach((item) => {
        const vi = item?.volumeInfo || {};
        if (!vi.title) return;
        const yearMatch = String(vi.publishedDate || '').match(/\d{4}/);
        pushUnique({
          id: `gb_${String(item.id || '').slice(0, 12) || crypto.randomBytes(4).toString('hex')}`,
          source: 'Google Books',
          type: 'book',
          title: vi.subtitle ? `${vi.title} — ${vi.subtitle}` : vi.title,
          authors: Array.isArray(vi.authors) ? vi.authors.slice(0, 4) : [],
          year: yearMatch ? yearMatch[0] : '',
          venue: vi.publisher || 'كتاب منشور (Google Books)',
          doi: '',
          url: vi.infoLink || vi.previewLink || '',
          citedBy: 0,
          snippet: String(vi.description || '').slice(0, 180),
        });
      });

      // 1. OpenAlex (academic papers & books with citation counts)
      (openAlexRes?.results || []).forEach((w) => {
        const authors = (w.authorships || []).map((a) => a?.author?.display_name).filter(Boolean).slice(0, 4);
        const doi = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '') : '';
        pushUnique({
          id: `oa_${crypto.createHash('md5').update(String(w.id || w.title || '')).digest('hex').slice(0, 8)}`,
          source: 'OpenAlex',
          type: w.type || 'article',
          title: w.display_name || w.title || '',
          authors,
          year: w.publication_year ? String(w.publication_year) : '',
          venue: w.primary_location?.source?.display_name || '',
          doi,
          url: w.primary_location?.landing_page_url || w.doi || w.id || '',
          citedBy: Number(w.cited_by_count || 0),
          snippet: '',
        });
      });

      // 2. Crossref (peer-reviewed DOI records)
      (crossrefRes?.message?.items || []).forEach((w) => {
        const title = Array.isArray(w.title) ? w.title[0] : (w.title || '');
        const authors = (w.author || [])
          .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
          .filter(Boolean)
          .slice(0, 4);
        const year = w.issued?.['date-parts']?.[0]?.[0] || w.created?.['date-parts']?.[0]?.[0] || '';
        const venue = Array.isArray(w['container-title']) ? w['container-title'][0] : '';
        pushUnique({
          id: `cr_${crypto.createHash('md5').update(String(w.DOI || title)).digest('hex').slice(0, 8)}`,
          source: 'Crossref',
          type: w.type || 'journal-article',
          title,
          authors,
          year: year ? String(year) : '',
          venue,
          doi: w.DOI || '',
          url: w.URL || (w.DOI ? `https://doi.org/${w.DOI}` : ''),
          citedBy: Number(w['is-referenced-by-count'] || 0),
          snippet: '',
        });
      });

      // 3. OpenLibrary (real published books)
      (openLibRes?.docs || []).forEach((b) => {
        const publisher = Array.isArray(b.publisher) ? b.publisher[0] : '';
        pushUnique({
          id: `ol_${crypto.createHash('md5').update(String(b.key || b.title || '')).digest('hex').slice(0, 8)}`,
          source: 'OpenLibrary',
          type: 'book',
          title: b.title || '',
          authors: Array.isArray(b.author_name) ? b.author_name.slice(0, 4) : [],
          year: b.first_publish_year ? String(b.first_publish_year) : '',
          venue: publisher || 'Livre publié (OpenLibrary)',
          doi: '',
          url: b.key ? `https://openlibrary.org${b.key}` : '',
          citedBy: 0,
          snippet: '',
        });
      });

      // 4. Wikipedia (verified encyclopedic context)
      (wikiRes?.query?.search || []).forEach((w) => {
        const cleanSnippet = String(w.snippet || '').replace(/<[^>]+>/g, '').trim();
        pushUnique({
          id: `wk_${w.pageid}`,
          source: `Wikipedia (${lang.toUpperCase()})`,
          type: 'encyclopedia',
          title: w.title || '',
          authors: [`Wikipedia (${lang.toUpperCase()})`],
          year: String(new Date().getFullYear()),
          venue: wikiHost,
          doi: '',
          url: `https://${wikiHost}/wiki/${encodeURIComponent(String(w.title || '').replace(/\s+/g, '_'))}`,
          citedBy: 0,
          snippet: cleanSnippet,
        });
      });

      // 5. Broadened core-keyword fallback for long literary/poetic Arabic or French titles
      if (references.length < 3) {
        const coreQ = extractCoreKeywords(query);
        if (coreQ && coreQ !== query) {
          const encCore = encodeURIComponent(coreQ);
          const [gb2, wk2, oa2] = await Promise.all([
            fetchJsonSafe(`https://www.googleapis.com/books/v1/volumes?q=${encCore}&maxResults=5&printType=books`),
            fetchJsonSafe(`https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encCore}&srlimit=4&format=json&utf8=1`),
            fetchJsonSafe(`https://api.openalex.org/works?search=${encCore}&per-page=4&sort=cited_by_count:desc`),
          ]);
          (gb2?.items || []).forEach((item) => {
            const vi = item?.volumeInfo || {};
            if (!vi.title) return;
            const yearMatch = String(vi.publishedDate || '').match(/\d{4}/);
            pushUnique({
              id: `gb_${String(item.id || '').slice(0, 12) || crypto.randomBytes(4).toString('hex')}`,
              source: 'Google Books',
              type: 'book',
              title: vi.subtitle ? `${vi.title} — ${vi.subtitle}` : vi.title,
              authors: Array.isArray(vi.authors) ? vi.authors.slice(0, 4) : [],
              year: yearMatch ? yearMatch[0] : '',
              venue: vi.publisher || 'كتاب منشور (Google Books)',
              doi: '',
              url: vi.infoLink || vi.previewLink || '',
              citedBy: 0,
              snippet: String(vi.description || '').slice(0, 180),
            });
          });
          (oa2?.results || []).forEach((w) => {
            const authors = (w.authorships || []).map((a) => a?.author?.display_name).filter(Boolean).slice(0, 4);
            const doi = w.doi ? String(w.doi).replace(/^https?:\/\/doi\.org\//i, '') : '';
            pushUnique({
              id: `oa_${crypto.createHash('md5').update(String(w.id || w.title || '')).digest('hex').slice(0, 8)}`,
              source: 'OpenAlex',
              type: w.type || 'article',
              title: w.display_name || w.title || '',
              authors,
              year: w.publication_year ? String(w.publication_year) : '',
              venue: w.primary_location?.source?.display_name || '',
              doi,
              url: w.primary_location?.landing_page_url || w.doi || w.id || '',
              citedBy: Number(w.cited_by_count || 0),
              snippet: '',
            });
          });
          (wk2?.query?.search || []).forEach((w) => {
            const cleanSnippet = String(w.snippet || '').replace(/<[^>]+>/g, '').trim();
            pushUnique({
              id: `wk_${w.pageid}`,
              source: `Wikipedia (${lang.toUpperCase()})`,
              type: 'encyclopedia',
              title: w.title || '',
              authors: [`Wikipedia (${lang.toUpperCase()})`],
              year: String(new Date().getFullYear()),
              venue: wikiHost,
              doi: '',
              url: `https://${wikiHost}/wiki/${encodeURIComponent(String(w.title || '').replace(/\s+/g, '_'))}`,
              citedBy: 0,
              snippet: cleanSnippet,
            });
          });
        }
      }

      return sendJSON(res, 200, {
        references: references.slice(0, limit),
        sources: {
          googleBooks: (googleBooksRes?.items || []).length,
          openAlex: (openAlexRes?.results || []).length,
          crossref: (crossrefRes?.message?.items || []).length,
          openLibrary: (openLibRes?.docs || []).length,
          wikipedia: (wikiRes?.query?.search || []).length,
        },
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Admin reset/set password for a specific class student
  if (pathname === '/api/admin/reset-student-password' && req.method === 'POST') {
    if (!isAdminSession) return sendJSON(res, 401, { error: 'Accès administrateur requis.' });
    try {
      const body = await getBody(req);
      const studentId = String(body?.id || '').trim();
      const email = String(body?.email || '').toLowerCase().trim();
      const newPassword = String(body?.password || '').trim();
      const isCustom = Boolean(body?.isCustom);
      if (!studentId || !email || !newPassword) {
        return sendJSON(res, 400, { error: 'Paramètres élève incomplets.' });
      }
      const nextHash = hashPassword(newPassword);
      const users = readDataFile('users.json', []);
      const idx = users.findIndex(u => u.id === studentId || u.uid === studentId || String(u.email || '').toLowerCase() === email);
      const baseUser = idx > -1 ? users[idx] : {};
      const nextUser = stripSensitiveUser({
        ...baseUser,
        ...body.profile,
        id: studentId,
        uid: studentId,
        email,
        role: 'student',
        tier: baseUser.tier || 'premium',
        hasCustomPassword: isCustom,
        updatedAt: new Date().toISOString(),
      });
      if (isMySqlActive) {
        await dbPool.query(
          'INSERT INTO tbl_users (id, email, password, role, tier, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email), password = VALUES(password), data = VALUES(data), updated_at = NOW()',
          [studentId, email, nextHash, 'student', nextUser.tier, JSON.stringify(nextUser)]
        );
      }
      if (idx > -1) users[idx] = { ...nextUser, password: nextHash };
      else users.unshift({ ...nextUser, password: nextHash });
      writeDataFile('users.json', users);
      return sendJSON(res, 200, { success: true, user: nextUser });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 2) All DELETE endpoints strictly require Admin authentication
  if (req.method === 'DELETE') {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise pour supprimer.' });
    }
  }

  // 3) Extraction tasks & AI proxy endpoints require Admin authentication
  if (
    pathname.startsWith('/api/extraction-tasks') ||
    pathname === '/api/gemini/generate' ||
    pathname === '/api/openai/generate' ||
    pathname === '/api/deepseek/generate' ||
    pathname === '/api/ai/status' ||
    pathname === '/api/ai/solve'
  ) {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise pour les outils IA.' });
    }
  }

  // 4) Write operations on core content/config tables require Admin authentication
  if (
    isWriteMethod &&
    (
      pathname === '/api/exams' || pathname.startsWith('/api/exams/') ||
      pathname === '/api/lessons' || pathname.startsWith('/api/lessons/') ||
      pathname === '/api/classes' || pathname.startsWith('/api/classes/') ||
      pathname === '/api/grades' || pathname.startsWith('/api/grades/') ||
      pathname === '/api/devoir-prime' || pathname.startsWith('/api/devoir-prime/') ||
      pathname === '/api/solutions' || pathname.startsWith('/api/solutions/') ||
      pathname === '/api/self-learning' || pathname.startsWith('/api/self-learning/') ||
      pathname === '/api/assets' ||
      pathname === '/api/config'
    )
  ) {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise pour modifier ces données.' });
    }
  }

  // 5) Users endpoints: listing all users requires Admin; reading/updating single user requires Admin OR self
  if (pathname === '/api/users' || pathname.startsWith('/api/users/')) {
    const rawTargetUid = pathname.startsWith('/api/users/') ? pathname.replace('/api/users/', '').trim() : null;
    const targetUid = rawTargetUid ? decodeURIComponent(rawTargetUid).trim() : null;
    if (req.method === 'GET' && !targetUid && !isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise.' });
    }
    if (req.method === 'GET' && targetUid && !isAdminSession && session?.uid !== targetUid) {
      return sendJSON(res, 403, { error: 'Accès non autorisé.' });
    }
    if ((req.method === 'POST' || req.method === 'PUT') && !session) {
      return sendJSON(res, 401, { error: 'Authentification requise.' });
    }
    if (req.method === 'DELETE' && !isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise.' });
    }
  }

  // 6) Read access to classes, lessons, exams, grades, logbook, devoir-prime, solutions strictly requires authenticated session
  if (
    req.method === 'GET' &&
    (
      pathname === '/api/classes' || pathname.startsWith('/api/classes/') ||
      pathname === '/api/lessons' || pathname.startsWith('/api/lessons/') ||
      pathname === '/api/exams' || pathname.startsWith('/api/exams/') ||
      pathname === '/api/grades' || pathname.startsWith('/api/grades/') ||
      pathname === '/api/student/syllabus' ||
      pathname === '/api/logbook' || pathname.startsWith('/api/logbook/') ||
      pathname === '/api/devoir-prime' || pathname.startsWith('/api/devoir-prime/') ||
      pathname === '/api/solutions' || pathname.startsWith('/api/solutions/')
    )
  ) {
    if (!session) {
      return sendJSON(res, 401, { error: 'Authentification requise pour accéder à ces données.' });
    }
  }

  // Authenticated Student / User Official Syllabus (all active docs mapped to official Moroccan chapters)
  if (pathname === '/api/student/syllabus' && req.method === 'GET') {
    try {
      const requestedClassId = String(parsedUrl.searchParams.get('classId') || '').trim();
      const customChapters = await loadCustomChapters();
      const showcaseMap = new Map();
      let lessonRows = [];
      let currentClassChapterKey = '';
      let latestClassTopic = '';

      if (isMySqlActive) {
        try {
          const [sRows] = await dbPool.query(
            'SELECT lesson_id, level, chapter_key, category, is_approved, is_featured, display_order, custom_title, custom_badge FROM tbl_home_showcase'
          );
          for (const r of sRows) {
            showcaseMap.set(String(r.lesson_id || '').trim(), {
              level: r.level || '',
              chapterKey: r.chapter_key || '',
              category: r.category || '',
              isApproved: Boolean(r.is_approved),
              isFeatured: Boolean(r.is_featured),
              displayOrder: Number(r.display_order ?? 100),
              customTitle: r.custom_title || '',
              customBadge: r.custom_badge || '',
            });
          }
          const [lRows] = await dbPool.query(
            'SELECT id, title, subject, level, doc_type, data, created_at, updated_at FROM tbl_lessons ORDER BY updated_at DESC'
          );
          lessonRows = lRows;
          if (requestedClassId) {
            const [logRows] = await dbPool.query(
              'SELECT data FROM tbl_logbook WHERE class_id = ? ORDER BY entry_date DESC, created_at DESC LIMIT 1',
              [requestedClassId]
            );
            if (logRows.length > 0) {
              const latestLog = safeJsonParse(logRows[0].data, null);
              if (latestLog) {
                const lid = String(latestLog.lessonId || latestLog.lesson_id || '').trim();
                if (lid && showcaseMap.get(lid)?.chapterKey) {
                  currentClassChapterKey = showcaseMap.get(lid).chapterKey;
                }
                latestClassTopic = String(latestLog.chapter || latestLog.lessonTitle || latestLog.title || '').trim();
              }
            }
          }
        } catch (dbErr) {
          console.warn('[Server] GET /api/student/syllabus MySQL error:', dbErr.message);
        }
      }

      let mappedItems = [];
      if (lessonRows.length > 0) {
        mappedItems = lessonRows.map(r => {
          const parsed = safeJsonParse(r.data, {});
          if (parsed?.isArchived === true || parsed?.is_archived === true) return null;
          if (parsed?.isActive === false || parsed?.is_active === false) return null;
          const sc = showcaseMap.get(String(r.id || '').trim());
          const secs = Array.isArray(parsed?.content?.sections) ? parsed.content.sections : (Array.isArray(parsed?.sections) ? parsed.sections : []);
          const docType = r.doc_type || parsed?.docType || parsed?.doc_type || parsed?.content?.doc_type || 'course';
          const level = sc?.level || r.level || parsed?.level || parsed?.content?.level || 'common_core_sci';
          const hasSolutions = secs.some(s => s?.solution && String(s.solution).trim()) ||
            (Array.isArray(parsed?.content?.devoir_prime_exercises) && parsed.content.devoir_prime_exercises.some(ex => (ex?.questions || []).some(q => (q?.steps || []).length > 0 || q?.finalBox)));
          return {
            id: r.id,
            title: (sc?.customTitle && String(sc.customTitle).trim()) || r.title || parsed?.title || 'Document sans titre',
            originalTitle: r.title || parsed?.title || '',
            subject: r.subject || parsed?.subject || 'Mathématiques',
            level,
            chapterKey: sc?.chapterKey || parsed?.chapterKey || '',
            docType,
            category: sc?.category || classifyShowcaseCategory(docType),
            isPublicApproved: Boolean(sc?.isApproved),
            isFeatured: Boolean(sc?.isFeatured),
            displayOrder: Number(sc?.displayOrder ?? 100),
            customBadge: sc?.customBadge || '',
            chapterNumber: parsed?.chapterNumber || parsed?.content?.chapter_number || '',
            teacher: parsed?.teacher || parsed?.content?.header?.teacher || '',
            sectionCount: secs.length,
            hasSolutions,
            createdAt: parsed?.createdAt || (r.created_at ? new Date(r.created_at).toISOString() : null),
            updatedAt: parsed?.updatedAt || (r.updated_at ? new Date(r.updated_at).toISOString() : null),
          };
        }).filter(Boolean);
      } else if (!isMySqlActive) {
        const fileShowcase = readDataFile('home_showcase.json', []);
        for (const s of fileShowcase) showcaseMap.set(String(s.lessonId || '').trim(), s);
        const fileLessons = readDataFile('lessons.json', []);
        mappedItems = fileLessons
          .filter(l => !(l.isArchived === true || l.is_archived === true) && l.isActive !== false && l.is_active !== false)
          .map(l => {
            const sc = showcaseMap.get(String(l.id || '').trim());
            const secs = Array.isArray(l?.content?.sections) ? l.content.sections : (Array.isArray(l?.sections) ? l.sections : []);
            const docType = l.docType || l.doc_type || l.content?.doc_type || 'course';
            return {
              id: l.id,
              title: (sc?.customTitle && String(sc.customTitle).trim()) || l.title || 'Document sans titre',
              originalTitle: l.title || '',
              subject: l.subject || 'Mathématiques',
              level: sc?.level || l.level || l.content?.level || 'common_core_sci',
              chapterKey: sc?.chapterKey || l.chapterKey || '',
              docType,
              category: sc?.category || classifyShowcaseCategory(docType),
              isPublicApproved: Boolean(sc?.isApproved),
              isFeatured: Boolean(sc?.isFeatured),
              displayOrder: Number(sc?.displayOrder ?? 100),
              customBadge: sc?.customBadge || '',
              chapterNumber: l.chapterNumber || l.content?.chapter_number || '',
              teacher: l.teacher || l.content?.header?.teacher || '',
              sectionCount: secs.length,
              hasSolutions: secs.some(sec => sec?.solution && String(sec.solution).trim()),
              createdAt: l.createdAt || null,
              updatedAt: l.updatedAt || null,
            };
          });
      }

      return sendJSON(res, 200, {
        items: mappedItems,
        customChapters,
        currentClassChapterKey,
        latestClassTopic,
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 3. Exams Endpoints
  if (pathname === '/api/exams') {
    if (req.method === 'GET') {
      const bypassCache = parsedUrl.searchParams.get('fresh') === '1';
      const cachedExams = !bypassCache ? apiResponseCache.get('exams:all') : null;
      const isFreshCache = cachedExams && (!cachedExams._cachedAt || (Date.now() - cachedExams._cachedAt) < 15000);
      if (isFreshCache) {
        return sendCachedJsonPayload(req, res, 200, cachedExams);
      }
      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data FROM tbl_exams ORDER BY updated_at DESC');
          const exams = rows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          const payload = buildPrecompressedJson(exams);
          payload._cachedAt = Date.now();
          apiResponseCache.set('exams:all', payload);
          return sendCachedJsonPayload(req, res, 200, payload);
        } catch (dbErr) {
          console.warn('[Server] GET /api/exams MySQL error:', dbErr.message);
        }
      }
      const fileExams = readDataFile('exams.json', []);
      const payload = buildPrecompressedJson(Array.isArray(fileExams) ? fileExams : []);
      payload._cachedAt = Date.now();
      apiResponseCache.set('exams:all', payload);
      return sendCachedJsonPayload(req, res, 200, payload);
    }

    if (req.method === 'POST') {
      try {
        const rawExam = await getBody(req);
        if (!rawExam || typeof rawExam !== 'object') {
          return sendJSON(res, 400, { error: 'Données du QCM invalides.' });
        }
        const now = new Date().toISOString();
        const exam = {
          ...rawExam,
          id: String(rawExam.id || Math.random().toString(36).substring(2, 11).toUpperCase()).trim().slice(0, 64),
          isActive: rawExam.isActive !== undefined ? Boolean(rawExam.isActive) : true,
          isArchived: rawExam.isArchived !== undefined ? Boolean(rawExam.isArchived) : false,
          questionsCount: Array.isArray(rawExam.questions)
            ? rawExam.questions.length
            : Number(rawExam.questionsCount || 0),
          dateAdded: rawExam.dateAdded || now,
          createdAt: rawExam.createdAt || rawExam.dateAdded || now,
          updatedAt: now,
        };
        const title = String(exam.name || exam.title || 'QCM sans titre').trim();
        const level = String(exam.level || '').trim().slice(0, 100);

        if (isMySqlActive) {
          const examJson = JSON.stringify(exam);
          const upsertSql =
            'INSERT INTO tbl_exams (id, title, level, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), data = VALUES(data), updated_at = NOW()';
          try {
            await dbPool.query(upsertSql, [exam.id, title, level, examJson]);
          } catch (sqlErr) {
            const msg = String(sqlErr?.message || '');
            if (sqlErr?.code === 'ER_BAD_FIELD_ERROR' || /Unknown column|doesn't have a default value/i.test(msg)) {
              console.warn('[Server] Self-healing tbl_exams schema after error:', msg);
              await dbPool.query('ALTER TABLE tbl_exams ADD COLUMN title TEXT').catch(() => { });
              await dbPool.query('ALTER TABLE tbl_exams ADD COLUMN level VARCHAR(100)').catch(() => { });
              await dbPool.query('ALTER TABLE tbl_exams MODIFY COLUMN name TEXT NULL').catch(() => { });
              await dbPool.query(upsertSql, [exam.id, title, level, examJson]);
            } else {
              throw sqlErr;
            }
          }
          invalidateApiCache('exams');
        }
        const existingFileExams = readDataFile('exams.json', []);
        const exams = Array.isArray(existingFileExams) ? [...existingFileExams] : [];
        const idx = exams.findIndex(e => e && e.id === exam.id);
        if (idx > -1) exams[idx] = { ...exams[idx], ...exam };
        else exams.unshift(exam);
        writeDataFile('exams.json', exams);
        flushPendingWritesSync();
        invalidateApiCache('exams');
        return sendJSON(res, 200, { success: true, id: exam.id, exam });
      } catch (err) {
        console.error('[Server] POST /api/exams error:', err.message);
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const rawId = parsedUrl.searchParams.get('id');
        const id = rawId ? decodeURIComponent(rawId).trim() : '';
        if (!id) return sendJSON(res, 400, { error: 'Missing exam id' });
        if (isMySqlActive) {
          await dbPool.query('DELETE FROM tbl_exams WHERE id = ?', [id]);
        }
        const exams = readDataFile('exams.json', []).filter(e => e.id !== id);
        writeDataFile('exams.json', exams);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, id });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  if (pathname.startsWith('/api/exams/')) {
    const id = pathname.replace('/api/exams/', '').trim();
    if (req.method === 'GET') {
      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data FROM tbl_exams WHERE id = ?', [id]);
          if (rows.length > 0) {
            const ex = safeJsonParse(rows[0].data, null);
            if (ex) return sendJSON(res, 200, ex);
          }
        } catch (_) { }
      }
      const exams = readDataFile('exams.json', []);
      const found = exams.find(e => e.id === id);
      if (found) return sendJSON(res, 200, found);
      return sendJSON(res, 404, { error: 'Exam not found' });
    }
  }

  // 4. Lessons Endpoints
  if (pathname === '/api/lessons' || pathname.startsWith('/api/lessons/')) {
    const singleId = pathname.startsWith('/api/lessons/') ? pathname.replace('/api/lessons/', '').trim() : null;

    if (req.method === 'GET') {
      if (singleId) {
        const hydrated = await loadHydratedLessonById(singleId);
        if (hydrated) return sendJSON(res, 200, hydrated);
        return sendJSON(res, 404, { error: 'Lesson not found' });
      }

      const cachedLessons = apiResponseCache.get('lessons:all');
      if (cachedLessons) {
        return sendCachedJsonPayload(req, res, 200, cachedLessons);
      }

      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data, created_at, updated_at FROM tbl_lessons ORDER BY updated_at DESC');
          const lessons = rows.map(r => {
            const l = safeJsonParse(r.data, null);
            if (!l) return null;
            const createdAt = l.createdAt || l.created_at || (r.created_at ? new Date(r.created_at).toISOString() : null) || l.updatedAt || l.updated_at || new Date().toISOString();
            const updatedAt = l.updatedAt || l.updated_at || (r.updated_at ? new Date(r.updated_at).toISOString() : null) || createdAt;
            const docType = l.docType || l.doc_type || l.content?.doc_type || 'course';
            const isActive = l.isActive !== undefined ? Boolean(l.isActive) : (l.is_active !== undefined ? Boolean(l.is_active) : true);
            const isArchived = l.isArchived !== undefined ? Boolean(l.isArchived) : (l.is_archived !== undefined ? Boolean(l.is_archived) : false);
            const archivedAt = l.archivedAt || l.archived_at || null;

            l.createdAt = createdAt;
            l.created_at = createdAt;
            l.updatedAt = updatedAt;
            l.updated_at = updatedAt;
            l.docType = docType;
            l.doc_type = docType;
            l.isActive = isActive;
            l.is_active = isActive;
            l.isArchived = isArchived;
            l.is_archived = isArchived;
            l.archivedAt = archivedAt;
            l.archived_at = archivedAt;
            return l;
          }).filter(Boolean);
          const payload = buildPrecompressedJson(lessons);
          apiResponseCache.set('lessons:all', payload);
          return sendCachedJsonPayload(req, res, 200, payload);
        } catch (dbErr) {
          console.warn('[Server] GET /api/lessons MySQL error:', dbErr.message);
        }
      }
      const fileLessons = readDataFile('lessons.json', []);
      const payload = buildPrecompressedJson(fileLessons);
      apiResponseCache.set('lessons:all', payload);
      return sendCachedJsonPayload(req, res, 200, payload);
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const lesson = await getBody(req);
        const targetId = singleId || lesson.id || ('MOCK-L-' + Math.random().toString(36).substring(2, 11).toUpperCase());
        lesson.id = targetId;
        const now = new Date().toISOString();
        lesson.updatedAt = now;
        lesson.updated_at = now;

        // Preserve created_at from existing record if not provided
        let existingCreatedAt = null;
        if (isMySqlActive) {
          try {
            const [exRows] = await dbPool.query('SELECT created_at, data FROM tbl_lessons WHERE id = ?', [targetId]);
            if (exRows.length > 0) {
              existingCreatedAt = exRows[0].created_at ? new Date(exRows[0].created_at).toISOString() : null;
              const parsedEx = safeJsonParse(exRows[0].data, {});
              if (parsedEx?.createdAt) existingCreatedAt = parsedEx.createdAt;
              else if (parsedEx?.created_at) existingCreatedAt = parsedEx.created_at;
            }
          } catch (_) { }
        }
        if (!existingCreatedAt) {
          const fileLessons = readDataFile('lessons.json', []);
          const existingFile = fileLessons.find(l => l.id === targetId);
          if (existingFile?.createdAt) existingCreatedAt = existingFile.createdAt;
          else if (existingFile?.created_at) existingCreatedAt = existingFile.created_at;
        }

        const createdAt = lesson.createdAt || lesson.created_at || existingCreatedAt || now;
        lesson.createdAt = createdAt;
        lesson.created_at = createdAt;

        // Normalize docType and isActive
        // Normalize docType, isActive and isArchived
        const docType = lesson.docType || lesson.doc_type || lesson.content?.doc_type || 'course';
        lesson.docType = docType;
        lesson.doc_type = docType;
        const isActive = lesson.isActive !== undefined ? Boolean(lesson.isActive) : (lesson.is_active !== undefined ? Boolean(lesson.is_active) : true);
        lesson.isActive = isActive;
        lesson.is_active = isActive;
        const isArchived = lesson.isArchived !== undefined ? Boolean(lesson.isArchived) : (lesson.is_archived !== undefined ? Boolean(lesson.is_archived) : false);
        lesson.isArchived = isArchived;
        lesson.is_archived = isArchived;
        const archivedAt = isArchived ? (lesson.archivedAt || lesson.archived_at || now) : null;
        lesson.archivedAt = archivedAt;
        lesson.archived_at = archivedAt;

        const lessonTotalPoints = parseFloat(lesson.content?.total_points || lesson.content?.header?.total_points || lesson.total_points) || 20;

        if (isMySqlActive) {
          await withDbTransaction(async (conn) => {
            await conn.query(
              'INSERT INTO tbl_lessons (id, title, subject, level, doc_type, total_points, data) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), subject = VALUES(subject), level = VALUES(level), doc_type = VALUES(doc_type), total_points = VALUES(total_points), data = VALUES(data), updated_at = NOW()',
              [targetId, lesson.title || '', lesson.subject || '', lesson.level || '', docType, lessonTotalPoints, JSON.stringify(lesson)]
            );

            // Auto-sync barème / points_table into tbl_grades when present in lesson content
            const ptsTable = lesson.content?.points_table || lesson.content?.header?.points_table || lesson.points_table;
            if (Array.isArray(ptsTable) && ptsTable.length > 0) {
              const gradeId = `grade-${targetId}`;
              const gradePayload = {
                id: gradeId,
                lesson_id: targetId,
                title: lesson.title || '',
                doc_type: docType,
                total_points: lessonTotalPoints,
                data: { points_table: ptsTable, total_points: lessonTotalPoints, title: lesson.title || '', level: lesson.level || '' },
                updatedAt: now,
              };
              await conn.query(
                'INSERT INTO tbl_grades (id, lesson_id, exam_id, class_id, title, doc_type, total_points, data) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title), doc_type = VALUES(doc_type), total_points = VALUES(total_points), data = VALUES(data), updated_at = NOW()',
                [gradeId, targetId, lesson.title || '', docType, lessonTotalPoints, JSON.stringify(gradePayload)]
              ).catch(() => { });
            }

            // Collect all solutions (DEVOIR PRIME + standard sections) and batch-upsert cleanly
            const solutionRowsToUpsert = [];
            if (docType === 'devoir_prime' || lesson.content?.devoir_prime_exercises) {
              const dpMeta = lesson.content?.devoir_prime_meta || {};
              const dpExercises = lesson.content?.devoir_prime_exercises || [];
              const totalPts = parseFloat(lesson.content?.total_points || lesson.total_points) || 20;
              await conn.query(
                `INSERT INTO tbl_devoir_prime (id, lesson_id, title, level, semester, academic_year, teacher, total_points, meta_json, exercises_json)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), semester = VALUES(semester), academic_year = VALUES(academic_year), teacher = VALUES(teacher), total_points = VALUES(total_points), meta_json = VALUES(meta_json), exercises_json = VALUES(exercises_json), updated_at = NOW()`,
                [
                  `dp-${targetId}`,
                  targetId,
                  dpMeta.title || lesson.title || '',
                  dpMeta.level || lesson.level || '',
                  dpMeta.semester || '',
                  dpMeta.academicYear || '',
                  dpMeta.teacher || lesson.teacher || '',
                  totalPts,
                  JSON.stringify(dpMeta),
                  JSON.stringify(dpExercises)
                ]
              ).catch(() => { });

              for (const ex of dpExercises) {
                for (const q of (ex.questions || [])) {
                  if (!q || q.isStem) continue;
                  const hasSol = (Array.isArray(q.steps) && q.steps.length > 0) || Boolean(q.finalBox) || (Array.isArray(q.leftSteps) && q.leftSteps.length > 0) || (Array.isArray(q.rightSteps) && q.rightSteps.length > 0);
                  if (hasSol) {
                    const solId = `dp-sol-${targetId}-${q.id}`.slice(0, 128);
                    const solText = [...(q.steps || []), ...(q.leftSteps || []), ...(q.rightSteps || []), q.finalBox || ''].filter(Boolean).join('\n');
                    solutionRowsToUpsert.push([
                      solId, targetId, String(ex.id || 'ex').slice(0, 128), String(q.id || '').slice(0, 128),
                      'devoir_prime', solText, JSON.stringify(q)
                    ]);
                  }
                }
              }
            }

            const secs = Array.isArray(lesson.content?.sections) ? lesson.content.sections : (Array.isArray(lesson.sections) ? lesson.sections : []);
            for (const sec of secs) {
              if (sec && sec.id && sec.solution && String(sec.solution).trim()) {
                const solId = `sol-${targetId}-${sec.id}`.slice(0, 128);
                solutionRowsToUpsert.push([
                  solId, targetId, String(sec.id).slice(0, 128), '', docType, String(sec.solution), null
                ]);
              }
            }

            if (solutionRowsToUpsert.length > 0) {
              await conn.query(
                `INSERT INTO tbl_solutions (id, lesson_id, section_id, question_id, doc_type, solution_text, solution_json)
                 VALUES ?
                 ON DUPLICATE KEY UPDATE solution_text = VALUES(solution_text), solution_json = VALUES(solution_json), doc_type = VALUES(doc_type), updated_at = NOW()`,
                [solutionRowsToUpsert]
              ).catch(() => { });
            }
          });
        }
        const lessons = readDataFile('lessons.json', []);
        const idx = lessons.findIndex(l => l.id === targetId);
        if (idx > -1) lessons[idx] = { ...lessons[idx], ...lesson };
        else lessons.unshift(lesson);
        writeDataFile('lessons.json', lessons);
        invalidateApiCache('lessons');
        invalidateApiCache('public:home');
        return sendJSON(res, 200, { success: true, lesson });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const rawId = singleId || parsedUrl.searchParams.get('id');
        const id = rawId ? decodeURIComponent(rawId).trim() : '';
        if (!id) return sendJSON(res, 400, { error: 'Missing lesson id' });

        let deletedRows = 0;
        if (isMySqlActive) {
          await withDbTransaction(async (conn) => {
            const [delRes] = await conn.query('DELETE FROM tbl_lessons WHERE id = ?', [id]);
            deletedRows = delRes?.affectedRows || 0;
            await conn.query('DELETE FROM tbl_devoir_prime WHERE lesson_id = ?', [id]).catch(() => { });
            await conn.query('DELETE FROM tbl_solutions WHERE lesson_id = ?', [id]).catch(() => { });
            await conn.query('DELETE FROM tbl_grades WHERE lesson_id = ?', [id]).catch(() => { });
            await conn.query('DELETE FROM tbl_home_showcase WHERE lesson_id = ?', [id]).catch(() => { });
          });
        }

        const lessons = readDataFile('lessons.json', []).filter(l => l.id !== id);
        writeDataFile('lessons.json', lessons);
        const showcaseList = readDataFile('home_showcase.json', []).filter(s => s.lessonId !== id);
        writeDataFile('home_showcase.json', showcaseList);
        flushPendingWritesSync();
        invalidateApiCache();

        return sendJSON(res, 200, { success: true, id, deletedRows, deletedFromDb: isMySqlActive });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 5. Classes Endpoints
  if (pathname === '/api/classes' || pathname.startsWith('/api/classes/')) {
    const rawSingleId = pathname.startsWith('/api/classes/') ? pathname.replace('/api/classes/', '').trim() : null;
    const singleId = rawSingleId ? decodeURIComponent(rawSingleId).trim() : null;

    if (req.method === 'GET') {
      if (singleId) {
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_classes WHERE id = ?', [singleId]);
            if (rows.length > 0) {
              const cls = safeJsonParse(rows[0].data, null);
              if (cls) return sendJSON(res, 200, cls);
            }
          } catch (_) { }
        }
        const classes = readDataFile('classes.json', []);
        const found = classes.find(c => c.id === singleId);
        if (found) return sendJSON(res, 200, found);
        return sendJSON(res, 404, { error: 'Class not found' });
      }

      const cachedClasses = apiResponseCache.get('classes:all');
      if (cachedClasses) {
        return sendCachedJsonPayload(req, res, 200, cachedClasses);
      }

      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data FROM tbl_classes ORDER BY updated_at DESC');
          const classes = rows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          const payload = buildPrecompressedJson(classes);
          apiResponseCache.set('classes:all', payload);
          return sendCachedJsonPayload(req, res, 200, payload);
        } catch (dbErr) {
          console.warn('[Server] GET /api/classes MySQL error:', dbErr.message);
        }
      }
      const fileClasses = readDataFile('classes.json', []);
      const payload = buildPrecompressedJson(fileClasses);
      apiResponseCache.set('classes:all', payload);
      return sendCachedJsonPayload(req, res, 200, payload);
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const incoming = await getBody(req);
        const targetId = incoming.id || singleId || ('CLASS-' + Math.random().toString(36).substring(2, 11).toUpperCase());

        let existingClass = null;
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_classes WHERE id = ?', [targetId]);
            if (rows.length > 0) existingClass = safeJsonParse(rows[0].data, null);
          } catch (_) { }
        }
        const classes = readDataFile('classes.json', []);
        const fileIdx = classes.findIndex(c => c.id === targetId);
        if (!existingClass && fileIdx > -1) existingClass = classes[fileIdx];

        const existingSafe = existingClass || {};
        const fromImport = incoming._fromImport === true;
        const incomingClean = { ...incoming };
        delete incomingClean._fromImport;

        // Protect existing class program, homework & competition data unless explicitly replaced
        const preservedProgram =
          fromImport || incomingClean.program === undefined
            ? existingSafe.program
            : incomingClean.program;
        const preservedHomework =
          fromImport && existingSafe.homework && Object.keys(existingSafe.homework).length > 0
            ? existingSafe.homework
            : (incomingClean.homework !== undefined ? incomingClean.homework : existingSafe.homework);
        const preservedCompetitions =
          fromImport && Array.isArray(existingSafe.competitions) && existingSafe.competitions.length > 0
            ? existingSafe.competitions
            : (incomingClean.competitions !== undefined ? incomingClean.competitions : existingSafe.competitions);
        const preservedCompGrades =
          fromImport && existingSafe.competitionGrades && Object.keys(existingSafe.competitionGrades).length > 0
            ? existingSafe.competitionGrades
            : (incomingClean.competitionGrades !== undefined ? incomingClean.competitionGrades : existingSafe.competitionGrades);

        const cls = {
          ...existingSafe,
          ...incomingClean,
          ...(preservedProgram !== undefined ? { program: preservedProgram } : {}),
          ...(preservedHomework !== undefined ? { homework: preservedHomework } : {}),
          ...(preservedCompetitions !== undefined ? { competitions: preservedCompetitions } : {}),
          ...(preservedCompGrades !== undefined ? { competitionGrades: preservedCompGrades } : {}),
          id: targetId,
          updatedAt: new Date().toISOString()
        };
        if (Array.isArray(cls.students)) {
          cls.studentCount = cls.students.length;
        }

        if (isMySqlActive) {
          const clsYear = String(cls.academicYear || cls.academic_year || '').trim().slice(0, 16);
          try {
            await dbPool.query(
              'INSERT INTO tbl_classes (id, name, academic_year, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), academic_year = VALUES(academic_year), data = VALUES(data), updated_at = NOW()',
              [cls.id, cls.name || '', clsYear, JSON.stringify(cls)]
            );
          } catch (sqlErr) {
            if (sqlErr?.code === 'ER_BAD_FIELD_ERROR') {
              await dbPool.query("ALTER TABLE tbl_classes ADD COLUMN academic_year VARCHAR(16) DEFAULT ''").catch(() => { });
              await dbPool.query(
                'INSERT INTO tbl_classes (id, name, academic_year, data) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name), academic_year = VALUES(academic_year), data = VALUES(data), updated_at = NOW()',
                [cls.id, cls.name || '', clsYear, JSON.stringify(cls)]
              );
            } else {
              throw sqlErr;
            }
          }
        }
        if (fileIdx > -1) classes[fileIdx] = cls;
        else classes.unshift(cls);
        writeDataFile('classes.json', classes);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, class: cls });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const rawId = singleId || parsedUrl.searchParams.get('id');
        const id = rawId ? decodeURIComponent(rawId).trim() : '';
        if (!id) return sendJSON(res, 400, { error: 'Missing class id' });

        if (isMySqlActive) {
          await withDbTransaction(async (conn) => {
            await conn.query('DELETE FROM tbl_classes WHERE id = ?', [id]);
            await conn.query('DELETE FROM tbl_logbook WHERE class_id = ?', [id]).catch(() => { });
          });
        }
        const classes = readDataFile('classes.json', []).filter(c => c.id !== id);
        writeDataFile('classes.json', classes);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, id });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 5.2 Logbook (Cahier de Textes) Endpoints — Dedicated MySQL tbl_logbook persistence
  if (pathname === '/api/logbook' || pathname.startsWith('/api/logbook/')) {
    const singleId = pathname.startsWith('/api/logbook/')
      ? decodeURIComponent(pathname.replace('/api/logbook/', '').trim())
      : null;

    if (req.method === 'GET') {
      const classIdFilter = parsedUrl.searchParams.get('classId') || parsedUrl.searchParams.get('class_id');

      if (singleId) {
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_logbook WHERE id = ?', [singleId]);
            if (rows.length > 0) {
              const entry = safeJsonParse(rows[0].data, null);
              if (entry) return sendJSON(res, 200, entry);
            }
          } catch (_) { }
        }
        const localEntries = readDataFile('logbook.json', []);
        const found = localEntries.find(e => e.id === singleId);
        if (found) return sendJSON(res, 200, found);
        return sendJSON(res, 404, { error: 'Logbook entry not found' });
      }

      if (!classIdFilter) {
        const cachedLogbook = apiResponseCache.get('logbook:all');
        if (cachedLogbook) {
          return sendCachedJsonPayload(req, res, 200, cachedLogbook);
        }
      }

      if (isMySqlActive) {
        try {
          const sql = classIdFilter
            ? 'SELECT data FROM tbl_logbook WHERE class_id = ? ORDER BY entry_date ASC, created_at ASC'
            : 'SELECT data FROM tbl_logbook ORDER BY entry_date ASC, created_at ASC';
          const params = classIdFilter ? [classIdFilter] : [];
          const [rows] = await dbPool.query(sql, params);
          const entries = rows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          if (!classIdFilter) {
            const payload = buildPrecompressedJson(entries);
            apiResponseCache.set('logbook:all', payload);
            return sendCachedJsonPayload(req, res, 200, payload);
          }
          return sendJSON(res, 200, entries);
        } catch (dbErr) {
          console.warn('[Server] GET /api/logbook MySQL error:', dbErr.message);
        }
      }

      const fileEntries = readDataFile('logbook.json', []);
      if (!classIdFilter) {
        const payload = buildPrecompressedJson(fileEntries);
        apiResponseCache.set('logbook:all', payload);
        return sendCachedJsonPayload(req, res, 200, payload);
      }
      return sendJSON(res, 200, fileEntries.filter(e => e.classId === classIdFilter));
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const body = await getBody(req);
        const now = new Date().toISOString();

        // Batch sync mode: accepts { entries: [...] } or raw array [...]
        const batchList = Array.isArray(body) ? body : (Array.isArray(body?.entries) ? body.entries : null);
        if (batchList) {
          const savedEntries = [];
          const fileEntries = readDataFile('logbook.json', []);
          const fileMap = new Map(fileEntries.map(e => [e.id, e]));
          const batchSqlRows = [];

          for (const raw of batchList) {
            if (!raw || typeof raw !== 'object') continue;
            const entryId = String(raw.id || ('entry_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9))).slice(0, 128);
            const entry = {
              ...raw,
              id: entryId,
              createdAt: raw.createdAt || now,
              updatedAt: raw.updatedAt || now
            };
            batchSqlRows.push([
              entry.id,
              entry.classId || entry.class_id || null,
              entry.date || null,
              String(entry.academicYear || entry.academic_year || '').trim().slice(0, 16),
              String(entry.semester || '').trim().slice(0, 8),
              JSON.stringify(entry)
            ]);
            fileMap.set(entry.id, entry);
            savedEntries.push(entry);
          }

          if (isMySqlActive && batchSqlRows.length > 0) {
            await withDbTransaction(async (conn) => {
              // Chunk into batches of 150 rows for safe packet sizes
              for (let i = 0; i < batchSqlRows.length; i += 150) {
                const slice = batchSqlRows.slice(i, i + 150);
                await conn.query(
                  'INSERT INTO tbl_logbook (id, class_id, entry_date, academic_year, semester, data) VALUES ? ON DUPLICATE KEY UPDATE class_id = VALUES(class_id), entry_date = VALUES(entry_date), academic_year = VALUES(academic_year), semester = VALUES(semester), data = VALUES(data), updated_at = NOW()',
                  [slice]
                );
              }
            });
          }

          writeDataFile('logbook.json', Array.from(fileMap.values()));
          invalidateApiCache('logbook');
          return sendJSON(res, 200, { success: true, count: savedEntries.length, entries: savedEntries });
        }

        // Single entry upsert
        const entryId = String(singleId || body?.id || ('entry_' + Date.now() + '_' + Math.random().toString(36).substring(2, 11))).slice(0, 128);
        const entry = {
          ...(body || {}),
          id: entryId,
          createdAt: body?.createdAt || now,
          updatedAt: now
        };

        if (isMySqlActive) {
          const entryYear = String(entry.academicYear || entry.academic_year || '').trim().slice(0, 16);
          const entrySem = String(entry.semester || '').trim().slice(0, 8);
          await dbPool.query(
            'INSERT INTO tbl_logbook (id, class_id, entry_date, academic_year, semester, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE class_id = VALUES(class_id), entry_date = VALUES(entry_date), academic_year = VALUES(academic_year), semester = VALUES(semester), data = VALUES(data), updated_at = NOW()',
            [entry.id, entry.classId || entry.class_id || null, entry.date || null, entryYear, entrySem, JSON.stringify(entry)]
          );
        }

        const fileEntries = readDataFile('logbook.json', []);
        const idx = fileEntries.findIndex(e => e.id === entry.id);
        if (idx > -1) fileEntries[idx] = { ...fileEntries[idx], ...entry };
        else fileEntries.push(entry);
        writeDataFile('logbook.json', fileEntries);

        return sendJSON(res, 200, { success: true, entry });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const id = singleId || parsedUrl.searchParams.get('id');
        if (!id) return sendJSON(res, 400, { error: 'Missing logbook entry id' });

        if (isMySqlActive) {
          await dbPool.query('DELETE FROM tbl_logbook WHERE id = ?', [id]);
        }
        const fileEntries = readDataFile('logbook.json', []).filter(e => e.id !== id);
        writeDataFile('logbook.json', fileEntries);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, id });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 5.5 Grades & Points Tables Endpoints
  if (pathname === '/api/grades' || pathname.startsWith('/api/grades/')) {
    const singleId = pathname.startsWith('/api/grades/') ? pathname.replace('/api/grades/', '').trim() : null;

    if (req.method === 'GET') {
      const lessonIdFilter = parsedUrl.searchParams.get('lesson_id') || parsedUrl.searchParams.get('lessonId');
      const classIdFilter = parsedUrl.searchParams.get('class_id') || parsedUrl.searchParams.get('classId');

      if (singleId) {
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_grades WHERE id = ?', [singleId]);
            if (rows.length > 0) {
              const gr = safeJsonParse(rows[0].data, null);
              if (gr) return sendJSON(res, 200, gr);
            }
          } catch (_) { }
        }
        const fileGrades = readDataFile('grades.json', []);
        const found = fileGrades.find(g => g.id === singleId);
        if (found) return sendJSON(res, 200, found);
        return sendJSON(res, 404, { error: 'Grade sheet not found' });
      }

      if (isMySqlActive) {
        try {
          let query = 'SELECT data FROM tbl_grades';
          const params = [];
          const where = [];
          if (lessonIdFilter) {
            where.push('lesson_id = ?');
            params.push(lessonIdFilter);
          }
          if (classIdFilter) {
            where.push('class_id = ?');
            params.push(classIdFilter);
          }
          if (where.length > 0) query += ' WHERE ' + where.join(' AND ');
          query += ' ORDER BY updated_at DESC';

          const [rows] = await dbPool.query(query, params);
          const grades = rows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          if (grades.length > 0) return sendJSON(res, 200, grades);
        } catch (_) { }
      }

      let fileGrades = readDataFile('grades.json', []);
      if (lessonIdFilter) {
        fileGrades = fileGrades.filter(g => (g.lessonId === lessonIdFilter || g.lesson_id === lessonIdFilter));
      }
      if (classIdFilter) {
        fileGrades = fileGrades.filter(g => (g.classId === classIdFilter || g.class_id === classIdFilter));
      }
      return sendJSON(res, 200, fileGrades);
    }

    if (req.method === 'POST') {
      try {
        const gradePayload = await getBody(req);
        if (!gradePayload.id) {
          gradePayload.id = gradePayload.lesson_id ? `GRADE-L-${gradePayload.lesson_id}` : ('GRADE-' + Math.random().toString(36).substring(2, 11).toUpperCase());
        }
        gradePayload.updatedAt = new Date().toISOString();
        if (!gradePayload.createdAt) gradePayload.createdAt = new Date().toISOString();

        const lessonId = gradePayload.lessonId || gradePayload.lesson_id || null;
        const examId = gradePayload.examId || gradePayload.exam_id || null;
        const classId = gradePayload.classId || gradePayload.class_id || null;
        const title = gradePayload.title || '';
        const docType = gradePayload.docType || gradePayload.doc_type || 'homework';
        const totalPoints = parseFloat(gradePayload.totalPoints || gradePayload.total_points) || 20;
        const gradeYear = String(gradePayload.academicYear || gradePayload.academic_year || '').trim().slice(0, 16);
        const gradeSem = String(gradePayload.semester || '').trim().slice(0, 8);

        if (isMySqlActive) {
          await dbPool.query(
            'INSERT INTO tbl_grades (id, lesson_id, exam_id, class_id, title, doc_type, total_points, academic_year, semester, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE lesson_id = VALUES(lesson_id), exam_id = VALUES(exam_id), class_id = VALUES(class_id), title = VALUES(title), doc_type = VALUES(doc_type), total_points = VALUES(total_points), academic_year = VALUES(academic_year), semester = VALUES(semester), data = VALUES(data), updated_at = NOW()',
            [gradePayload.id, lessonId, examId, classId, title, docType, totalPoints, gradeYear, gradeSem, JSON.stringify(gradePayload)]
          );
        }

        const fileGrades = readDataFile('grades.json', []);
        const idx = fileGrades.findIndex(g => g.id === gradePayload.id || (lessonId && (g.lesson_id === lessonId || g.lessonId === lessonId)));
        if (idx > -1) fileGrades[idx] = { ...fileGrades[idx], ...gradePayload };
        else fileGrades.unshift(gradePayload);
        writeDataFile('grades.json', fileGrades);

        // Sync barème back into tbl_lessons & lessons.json so edits persist everywhere
        const newPtsTable = gradePayload?.data?.points_table || gradePayload?.points_table;
        if (lessonId && Array.isArray(newPtsTable)) {
          if (isMySqlActive) {
            try {
              const [lRows] = await dbPool.query('SELECT data FROM tbl_lessons WHERE id = ?', [lessonId]);
              if (lRows.length > 0) {
                const lObj = safeJsonParse(lRows[0].data, {});
                lObj.content = lObj.content || {};
                lObj.content.points_table = newPtsTable;
                lObj.content.total_points = totalPoints;
                lObj.content.header = { ...(lObj.content.header || {}), points_table: newPtsTable, total_points: totalPoints };
                lObj.updatedAt = gradePayload.updatedAt;
                await dbPool.query(
                  'UPDATE tbl_lessons SET total_points = ?, data = ?, updated_at = NOW() WHERE id = ?',
                  [totalPoints, JSON.stringify(lObj), lessonId]
                );
              }
            } catch (_) { }
          }
          const lessons = readDataFile('lessons.json', []);
          const lIdx = lessons.findIndex(l => l.id === lessonId);
          if (lIdx > -1) {
            lessons[lIdx] = {
              ...lessons[lIdx],
              updatedAt: gradePayload.updatedAt,
              content: {
                ...(lessons[lIdx].content || {}),
                points_table: newPtsTable,
                total_points: totalPoints,
                header: { ...(lessons[lIdx].content?.header || {}), points_table: newPtsTable, total_points: totalPoints },
              },
            };
            writeDataFile('lessons.json', lessons);
          }
          invalidateApiCache('lessons');
        }

        return sendJSON(res, 200, { success: true, grade: gradePayload });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      const id = singleId || parsedUrl.searchParams.get('id') || parsedUrl.searchParams.get('lesson_id');
      if (isMySqlActive && id) {
        await dbPool.query('DELETE FROM tbl_grades WHERE id = ? OR lesson_id = ?', [id, id]).catch(() => { });
      }
      let fileGrades = readDataFile('grades.json', []);
      fileGrades = fileGrades.filter(g => g.id !== id && g.lessonId !== id && g.lesson_id !== id);
      writeDataFile('grades.json', fileGrades);
      return sendJSON(res, 200, { success: true, deleted: id });
    }
  }

  // 6. Users Endpoints
  if (pathname === '/api/users' || pathname.startsWith('/api/users/')) {
    const rawSingleId = pathname.startsWith('/api/users/') ? pathname.replace('/api/users/', '').trim() : null;
    const singleId = rawSingleId ? decodeURIComponent(rawSingleId).trim() : null;

    if (req.method === 'GET') {
      if (singleId) {
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_users WHERE id = ?', [singleId]);
            if (rows.length > 0) {
              const u = safeJsonParse(rows[0].data, null);
              if (u) return sendJSON(res, 200, stripSensitiveUser(u));
            }
          } catch (_) { }
        }
        const users = readDataFile('users.json', []);
        const found = users.find(u => u.id === singleId || u.uid === singleId || (u.massarCode && u.massarCode.toUpperCase() === singleId.toUpperCase()));
        if (found) return sendJSON(res, 200, stripSensitiveUser(found));
        return sendJSON(res, 404, { error: 'User not found' });
      }

      const fileUsers = readDataFile('users.json', []).map(stripSensitiveUser);
      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data FROM tbl_users ORDER BY updated_at DESC');
          const users = rows.map(r => stripSensitiveUser(safeJsonParse(r.data, null))).filter(Boolean);
          if (users.length > 0) return sendJSON(res, 200, users);
        } catch (_) { }
      }
      return sendJSON(res, 200, fileUsers);
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const incoming = await getBody(req);
        const id = incoming.id || incoming.uid || singleId || ('usr_' + crypto.randomBytes(6).toString('hex'));

        // Non-admin users may only update their own non-privileged profile fields
        if (!isAdminSession) {
          if (session?.uid !== id) {
            return sendJSON(res, 403, { error: 'Accès non autorisé.' });
          }
          delete incoming.role;
          delete incoming.tier;
          delete incoming.subscription;
        }

        // Load existing user first so PUT (or partial POST) merges cleanly without losing fields
        let existingDbRow = null;
        if (isMySqlActive) {
          try {
            const incomingEmail = incoming.email ? String(incoming.email).trim() : '';
            const [rows] = await dbPool.query(
              'SELECT id, email, password, role, tier, data FROM tbl_users WHERE id = ? OR (? <> "" AND LOWER(email) = LOWER(?)) LIMIT 1',
              [id, incomingEmail, incomingEmail]
            );
            if (rows.length > 0) existingDbRow = rows[0];
          } catch (_) { }
        }
        const users = readDataFile('users.json', []);
        const fileIdx = users.findIndex(
          u => u.id === id || u.uid === id || (u.massarCode && u.massarCode.toUpperCase() === String(id).toUpperCase())
        );
        const existingData = existingDbRow
          ? safeJsonParse(existingDbRow.data, null)
          : (fileIdx > -1 ? users[fileIdx] : null);

        // If PUT targets a user that doesn't exist yet, return cleanly without creating ghost empty accounts
        if (req.method === 'PUT' && !existingData && !incoming.email && !incoming.name) {
          return sendJSON(res, 200, { success: true, skipped: true, id });
        }

        const mergedUser = {
          ...(existingData || {}),
          ...incoming,
          id: existingData?.id || id,
          uid: existingData?.uid || existingData?.id || id,
          updatedAt: new Date().toISOString()
        };

        const hashedPw = incoming.password ? hashPassword(incoming.password) : null;
        const safeObj = stripSensitiveUser(mergedUser);
        const resolvedId = safeObj.id;

        if (isMySqlActive) {
          await dbPool.query(
            'INSERT INTO tbl_users (id, email, password, role, tier, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email), password = COALESCE(VALUES(password), password), role = COALESCE(?, role), tier = COALESCE(?, tier), data = VALUES(data), updated_at = NOW()',
            [
              resolvedId,
              safeObj.email || existingDbRow?.email || `${resolvedId}@local.user`,
              hashedPw || existingDbRow?.password || hashPassword(crypto.randomBytes(12).toString('hex')),
              isAdminSession ? (safeObj.role || existingDbRow?.role || 'student') : (existingDbRow?.role || 'student'),
              isAdminSession ? (safeObj.tier || existingDbRow?.tier || 'freemium') : (existingDbRow?.tier || 'freemium'),
              JSON.stringify(safeObj),
              isAdminSession ? (safeObj.role || null) : null,
              isAdminSession ? (safeObj.tier || null) : null,
            ]
          );
        }
        if (fileIdx > -1) users[fileIdx] = { ...users[fileIdx], ...safeObj, ...(hashedPw ? { password: hashedPw } : {}) };
        else users.unshift({ ...safeObj, ...(hashedPw ? { password: hashedPw } : {}) });
        writeDataFile('users.json', users);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, user: safeObj });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      const id = singleId || (parsedUrl.searchParams.get('id') ? decodeURIComponent(parsedUrl.searchParams.get('id')).trim() : '');
      if (isMySqlActive) {
        await dbPool.query('DELETE FROM tbl_users WHERE id = ?', [id]);
      }
      const users = readDataFile('users.json', []).filter(u => u.id !== id && u.uid !== id);
      writeDataFile('users.json', users);
      flushPendingWritesSync();
      invalidateApiCache();
      return sendJSON(res, 200, { success: true });
    }
  }

  if (pathname === '/api/self-learning' || pathname.startsWith('/api/self-learning/')) {
    if (!isAdminSession) {
      return sendJSON(res, 401, { error: 'Authentification administrateur requise.' });
    }
    const rawId = pathname.startsWith('/api/self-learning/') ? pathname.replace('/api/self-learning/', '').trim() : null;
    const singleId = rawId ? decodeURIComponent(rawId).trim() : null;

    if (req.method === 'GET') {
      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT data FROM tbl_self_learning ORDER BY updated_at DESC');
          const items = rows.map(r => safeJsonParse(r.data, null)).filter(Boolean);
          if (items.length > 0) return sendJSON(res, 200, items);
        } catch (dbErr) {
          console.warn('[Server] GET /api/self-learning MySQL error:', dbErr.message);
        }
      }
      return sendJSON(res, 200, readDataFile('self_learning.json', []));
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const incoming = await getBody(req);
        const targetId = incoming.id || singleId || ('sl_' + crypto.randomBytes(6).toString('hex'));
        let existingItem = null;
        if (isMySqlActive) {
          try {
            const [rows] = await dbPool.query('SELECT data FROM tbl_self_learning WHERE id = ?', [targetId]);
            if (rows.length > 0) existingItem = safeJsonParse(rows[0].data, null);
          } catch (_) { }
        }
        const fileList = readDataFile('self_learning.json', []);
        const fileIdx = fileList.findIndex(x => x.id === targetId);
        if (!existingItem && fileIdx > -1) existingItem = fileList[fileIdx];

        const nowIso = new Date().toISOString();
        const note = {
          ...(existingItem || {}),
          ...incoming,
          id: targetId,
          created_at: existingItem?.created_at || incoming.created_at || nowIso,
          updated_at: nowIso,
        };

        if (isMySqlActive) {
          await dbPool.query(
            'INSERT INTO tbl_self_learning (id, type, cycle, module, topic, data) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE type = VALUES(type), cycle = VALUES(cycle), module = VALUES(module), topic = VALUES(topic), data = VALUES(data), updated_at = NOW()',
            [note.id, note.type || 'summary', note.cycle || '', note.module || '', note.topic || '', JSON.stringify(note)]
          );
        }
        if (fileIdx > -1) fileList[fileIdx] = note;
        else fileList.unshift(note);
        writeDataFile('self_learning.json', fileList);
        flushPendingWritesSync();
        return sendJSON(res, 200, { success: true, note });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      try {
        const id = singleId || (parsedUrl.searchParams.get('id') ? decodeURIComponent(parsedUrl.searchParams.get('id')).trim() : '');
        if (!id) return sendJSON(res, 400, { error: 'Missing id' });
        if (isMySqlActive) {
          await dbPool.query('DELETE FROM tbl_self_learning WHERE id = ?', [id]);
        }
        const nextList = readDataFile('self_learning.json', []).filter(x => x.id !== id);
        writeDataFile('self_learning.json', nextList);
        flushPendingWritesSync();
        return sendJSON(res, 200, { success: true, id });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 7. General Config Endpoints
  if (pathname === '/api/config') {
    if (req.method === 'GET') {
      const fileConfig = readDataFile('config.json', {});
      const sanitizeCfg = (c) => {
        const {
          admin_credentials: _ac,
          admin_recovery: _ar,
          auth_secret: _as,
          security_login_logs: _sl,
          ...withoutCreds
        } = (c || {});
        return isAdminSession ? withoutCreds : filterPublicConfig(withoutCreds);
      };
      if (isMySqlActive) {
        try {
          const [rows] = await dbPool.query('SELECT key_name, value FROM tbl_config');
          const dbConfig = {};
          for (const row of rows) {
            dbConfig[row.key_name] = safeJsonParse(row.value, row.value);
          }
          return sendJSON(res, 200, sanitizeCfg({ ...fileConfig, ...dbConfig }));
        } catch (dbErr) {
          console.warn('[Server] DB config read error, falling back to file config:', dbErr.message);
          return sendJSON(res, 200, sanitizeCfg(fileConfig));
        }
      }
      return sendJSON(res, 200, sanitizeCfg(fileConfig));
    }

    if (req.method === 'POST') {
      try {
        const payload = await getBody(req);
        const existingFileCfg = readDataFile('config.json', {});
        const mergedOut = { ...existingFileCfg };

        const MERGEABLE_OBJECT_KEYS = new Set([
          'ai_settings',
          'branding',
          'logbook_style_settings',
          'pdf_settings',
          'flashcard_settings',
          'omr_scanner_settings',
          'whatsapp_settings',
          'qr_settings',
          'exam_settings',
          'security_settings',
          'classes_settings',
          'level_programs',
          'annual_planning_overrides'
        ]);

        for (const [k, v] of Object.entries(payload || {})) {
          if (
            !k ||
            v === undefined ||
            k === 'admin_credentials' ||
            k === 'admin_recovery' ||
            k === 'auth_secret' ||
            k === 'session_epoch' ||
            k === 'security_login_logs'
          ) {
            continue;
          }
          let finalVal = v;

          // Deep-merge nested config objects (especially ai_settings) so saving one API key NEVER wipes out other providers!
          if (MERGEABLE_OBJECT_KEYS.has(k) && v && typeof v === 'object' && !Array.isArray(v)) {
            let currentObj = (existingFileCfg[k] && typeof existingFileCfg[k] === 'object' && !Array.isArray(existingFileCfg[k]))
              ? existingFileCfg[k]
              : {};
            if (isMySqlActive) {
              try {
                const [rows] = await dbPool.query('SELECT value FROM tbl_config WHERE key_name = ?', [k]);
                if (rows.length > 0) {
                  const parsedDb = safeJsonParse(rows[0].value, {});
                  if (parsedDb && typeof parsedDb === 'object' && !Array.isArray(parsedDb)) {
                    currentObj = { ...currentObj, ...parsedDb };
                  }
                }
              } catch (_) { }
            }
            // For ai_settings, never let an empty string overwrite an existing non-empty key unless explicitly intended
            if (k === 'ai_settings') {
              const nextAi = { ...currentObj };
              for (const [ak, av] of Object.entries(v)) {
                if (av === undefined) continue;
                if (/ApiKey$/i.test(ak) && av === '' && currentObj[ak] && Object.keys(v).length === 1) {
                  nextAi[ak] = '';
                } else if (/ApiKey$/i.test(ak) && !av && currentObj[ak]) {
                  // Preserve existing key when bulk-saving settings without re-typing this key
                  continue;
                } else {
                  nextAi[ak] = av;
                }
              }
              finalVal = nextAi;
            } else if (k === 'annual_planning_overrides') {
              finalVal = {
                ...currentObj,
                ...v,
                tracks: { ...(currentObj.tracks || {}), ...(v.tracks || {}) },
                holidaysByYear: { ...(currentObj.holidaysByYear || {}), ...(v.holidaysByYear || {}) },
              };
            } else {
              finalVal = { ...currentObj, ...v };
            }
          }

          if (isMySqlActive) {
            await dbPool.query(
              'INSERT INTO tbl_config (key_name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = NOW()',
              [k, JSON.stringify(finalVal)]
            );
          }
          mergedOut[k] = finalVal;
        }

        writeDataFile('config.json', mergedOut);
        flushPendingWritesSync();
        invalidateApiCache();
        return sendJSON(res, 200, { success: true, config: mergedOut });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 8. Assets Endpoints
  if (pathname === '/api/assets') {
    if (req.method === 'GET') {
      const assetPath = parsedUrl.searchParams.get('path');
      if (!assetPath) return sendJSON(res, 400, { error: 'Missing path' });

      if (isMySqlActive) {
        const [rows] = await dbPool.query('SELECT data, mime_type FROM tbl_assets WHERE asset_path = ?', [assetPath]);
        if (rows.length > 0) {
          const base64Data = (rows[0].data || '').replace(/^data:image\/[^;]+;base64,/, '');
          const buffer = Buffer.from(base64Data, 'base64');
          res.writeHead(200, {
            'Content-Type': rows[0].mime_type || 'image/png',
            'Cache-Control': 'public, max-age=31536000, immutable'
          });
          return res.end(buffer);
        }
      }

      // Check local files
      const ASSETS_DIR = path.join(DATA_DIR, 'assets');
      const safeFileName = encodeURIComponent(assetPath).replace(/%/g, '_');
      const metaFilePath = path.join(ASSETS_DIR, `${safeFileName}.json`);
      if (fs.existsSync(metaFilePath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaFilePath, 'utf8'));
          const base64Data = (meta.data || '').replace(/^data:image\/[^;]+;base64,/, '');
          const buffer = Buffer.from(base64Data, 'base64');
          res.writeHead(200, {
            'Content-Type': meta.mimeType || 'image/png',
            'Cache-Control': 'public, max-age=31536000, immutable'
          });
          return res.end(buffer);
        } catch (_) { }
      }
      return sendJSON(res, 404, { error: 'Asset not found' });
    }

    if (req.method === 'POST') {
      try {
        const payload = await getBody(req);
        const { path: assetPath, data, mimeType = 'image/png' } = payload || {};
        if (!assetPath || !data) return sendJSON(res, 400, { error: 'Missing path or data' });

        if (isMySqlActive) {
          await dbPool.query(
            'INSERT INTO tbl_assets (asset_path, data, mime_type) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data), mime_type = VALUES(mime_type), updated_at = NOW()',
            [assetPath, data, mimeType]
          );
        }

        const ASSETS_DIR = path.join(DATA_DIR, 'assets');
        if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
        const safeFileName = encodeURIComponent(assetPath).replace(/%/g, '_');
        fs.writeFileSync(path.join(ASSETS_DIR, `${safeFileName}.json`), JSON.stringify({ path: assetPath, data, mimeType }), 'utf8');

        return sendJSON(res, 200, { success: true, publicUrl: `/api/assets?path=${encodeURIComponent(assetPath)}` });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // 8.5. Platform Factory Reset, Full Backup & Auto-Snapshots Protection Endpoints
  if (pathname === '/api/admin/backup-full' && req.method === 'GET') {
    try {
      const backup = await buildFullDatabaseBackupPayload();
      return sendJSON(res, 200, backup);
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/restore-full' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      // Always take an automatic safety snapshot BEFORE restoring
      await createDatabaseSnapshot('pre-restore', { force: true });
      const restored = await restoreFullDatabasePayload(payload);
      return sendJSON(res, 200, { success: true, restored });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // Rolling Server Snapshots Management (Survives Hostinger Redeploys via External Persistent Volume)
  if (pathname === '/api/admin/snapshots' && req.method === 'GET') {
    try {
      const snapshots = listDatabaseSnapshots();
      const liveTables = {};
      if (isMySqlActive && dbPool) {
        const tblNames = [
          'tbl_lessons', 'tbl_classes', 'tbl_logbook', 'tbl_exams',
          'tbl_users', 'tbl_grades', 'tbl_devoir_prime', 'tbl_solutions',
          'tbl_self_learning', 'tbl_home_showcase', 'tbl_official_chapters',
          'tbl_home_settings', 'tbl_qr_links', 'tbl_teacher_brain', 'tbl_config', 'tbl_assets'
        ];
        for (const t of tblNames) {
          try {
            const [rows] = await dbPool.query(`SELECT COUNT(*) AS cnt FROM ${t}`);
            liveTables[t] = Number(rows?.[0]?.cnt || 0);
          } catch (_) {
            liveTables[t] = 0;
          }
        }
      }
      return sendJSON(res, 200, {
        mysqlActive: isMySqlActive,
        persistentDirActive: Boolean(PERSISTENT_DIR),
        maxSnapshots: MAX_ROLLING_SNAPSHOTS,
        snapshotCount: snapshots.length,
        tables: liveTables,
        snapshots
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/snapshots/create' && req.method === 'POST') {
    try {
      const body = await getBody(req).catch(() => ({}));
      const reason = body?.reason || 'manual';
      const result = await createDatabaseSnapshot(reason, { force: true });
      if (!result.created) {
        return sendJSON(res, 500, { error: result.error || 'Échec de création du snapshot.' });
      }
      return sendJSON(res, 200, { success: true, snapshot: result });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/snapshots/download' && req.method === 'GET') {
    try {
      const rawFile = parsedUrl.searchParams.get('file') || '';
      const safeName = path.basename(rawFile);
      if (!/^snapshot_[a-zA-Z0-9._-]+\.json$/.test(safeName)) {
        return sendJSON(res, 400, { error: 'Nom de snapshot invalide.' });
      }
      const fullPath = path.join(getSnapshotsDir(), safeName);
      if (!fs.existsSync(fullPath)) {
        return sendJSON(res, 404, { error: 'Snapshot introuvable.' });
      }
      const content = fs.readFileSync(fullPath);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Length': content.length
      });
      return res.end(content);
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/snapshots/restore' && req.method === 'POST') {
    try {
      const body = await getBody(req);
      const safeName = path.basename(body?.fileName || '');
      if (!/^snapshot_[a-zA-Z0-9._-]+\.json$/.test(safeName)) {
        return sendJSON(res, 400, { error: 'Nom de snapshot invalide.' });
      }
      const fullPath = path.join(getSnapshotsDir(), safeName);
      if (!fs.existsSync(fullPath)) {
        return sendJSON(res, 404, { error: 'Snapshot introuvable sur le serveur.' });
      }
      const snapshotPayload = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      await createDatabaseSnapshot('pre-rollback', { force: true });
      const restored = await restoreFullDatabasePayload(snapshotPayload);
      return sendJSON(res, 200, { success: true, fileName: safeName, restored });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // DEVOIR PRIME Dedicated Endpoint (GET + POST/PUT)
  if (pathname === '/api/devoir-prime' || pathname.startsWith('/api/devoir-prime/')) {
    const lessonIdParam = pathname.startsWith('/api/devoir-prime/') ? pathname.replace('/api/devoir-prime/', '').trim() : parsedUrl.searchParams.get('lesson_id');
    if (req.method === 'GET') {
      try {
        if (isMySqlActive) {
          if (lessonIdParam) {
            const [rows] = await dbPool.query('SELECT * FROM tbl_devoir_prime WHERE lesson_id = ? OR id = ?', [lessonIdParam, lessonIdParam]);
            if (rows.length > 0) {
              const r = rows[0];
              return sendJSON(res, 200, {
                ...r,
                meta: safeJsonParse(r.meta_json, {}),
                exercises: safeJsonParse(r.exercises_json, [])
              });
            }
            return sendJSON(res, 404, { error: 'DEVOIR PRIME not found' });
          }
          const [rows] = await dbPool.query('SELECT id, lesson_id, title, level, semester, academic_year, teacher, total_points, created_at, updated_at FROM tbl_devoir_prime ORDER BY updated_at DESC');
          return sendJSON(res, 200, rows);
        }
        const dpList = readDataFile('devoir_prime.json', []);
        if (lessonIdParam) {
          const found = dpList.find(d => d.lesson_id === lessonIdParam || d.id === lessonIdParam);
          if (found) return sendJSON(res, 200, found);
          return sendJSON(res, 404, { error: 'DEVOIR PRIME not found' });
        }
        return sendJSON(res, 200, dpList);
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const body = await getBody(req);
        const lessonId = lessonIdParam || body.lesson_id || body.lessonId;
        if (!lessonId) return sendJSON(res, 400, { error: 'lesson_id is required' });
        const dpId = body.id || `dp-${lessonId}`;
        const now = new Date().toISOString();

        const isLinePatchOnly = Array.isArray(body.lineUpdates) && (!Array.isArray(body.exercises) || body.exercises.length === 0);
        let meta = body.meta || body.devoir_prime_meta || {};
        let exercises = Array.isArray(body.exercises) ? body.exercises : (Array.isArray(body.devoir_prime_exercises) ? body.devoir_prime_exercises : []);
        let totalPoints = parseFloat(body.total_points || body.totalPoints) || 20;

        if (isLinePatchOnly) {
          let existingMeta = null;
          let existingExercises = null;
          let existingTotalPts = null;

          if (isMySqlActive) {
            const [dpRows] = await dbPool.query('SELECT meta_json, exercises_json, total_points FROM tbl_devoir_prime WHERE lesson_id = ? OR id = ? ORDER BY updated_at DESC LIMIT 1', [lessonId, dpId]);
            if (dpRows.length > 0) {
              existingMeta = safeJsonParse(dpRows[0].meta_json, {});
              existingExercises = safeJsonParse(dpRows[0].exercises_json, null);
              existingTotalPts = parseFloat(dpRows[0].total_points) || 20;
            }
            if (!Array.isArray(existingExercises) || existingExercises.length === 0) {
              const [lRows] = await dbPool.query('SELECT data FROM tbl_lessons WHERE id = ?', [lessonId]);
              if (lRows.length > 0) {
                const lObj = safeJsonParse(lRows[0].data, {});
                existingMeta = lObj?.content?.devoir_prime_meta || existingMeta || {};
                existingExercises = lObj?.content?.devoir_prime_exercises || null;
                existingTotalPts = parseFloat(lObj?.content?.total_points) || existingTotalPts || 20;
              }
            }
          } else {
            const dpList = readDataFile('devoir_prime.json', []);
            const foundDp = dpList.find(d => d.lesson_id === lessonId || d.id === dpId);
            if (foundDp && Array.isArray(foundDp.exercises) && foundDp.exercises.length > 0) {
              existingMeta = foundDp.meta || {};
              existingExercises = foundDp.exercises;
              existingTotalPts = parseFloat(foundDp.total_points) || 20;
            } else {
              const lessons = readDataFile('lessons.json', []);
              const foundLesson = lessons.find(l => l.id === lessonId);
              if (foundLesson?.content?.devoir_prime_exercises?.length > 0) {
                existingMeta = foundLesson.content.devoir_prime_meta || {};
                existingExercises = foundLesson.content.devoir_prime_exercises;
                existingTotalPts = parseFloat(foundLesson.content.total_points) || 20;
              }
            }
          }

          if (!Array.isArray(existingExercises) || existingExercises.length === 0) {
            return sendJSON(res, 404, { error: 'NO_DP_EXERCISES' });
          }

          exercises = existingExercises.map(ex => ({
            ...ex,
            questions: Array.isArray(ex.questions) ? ex.questions.map(q => ({ ...q })) : [],
          }));
          meta = (existingMeta && Object.keys(existingMeta).length > 0) ? existingMeta : meta;
          totalPoints = existingTotalPts || totalPoints;

          for (const upd of body.lineUpdates) {
            if (!upd) continue;
            const eIdx = Number(upd.eIdx);
            const qIdx = Number(upd.qIdx);
            const targetLines = Math.max(2, Math.min(36, Number(upd.linesCount) || 5));
            const ex = Number.isInteger(eIdx) && exercises[eIdx] ? exercises[eIdx] : null;
            if (!ex || !Array.isArray(ex.questions)) continue;

            let targetQ = (upd.qId && ex.questions.find(q => String(q.id) === String(upd.qId))) || null;
            if (!targetQ && Number.isInteger(qIdx) && ex.questions[qIdx]) {
              targetQ = ex.questions[qIdx];
            }
            if (targetQ && !targetQ.isStem) {
              targetQ.linesCount = targetLines;
              targetQ._linesManuallySet = true;
            }
          }
        }

        if (isMySqlActive) {
          await withDbTransaction(async (conn) => {
            await conn.query(
              `INSERT INTO tbl_devoir_prime (id, lesson_id, title, level, semester, academic_year, teacher, total_points, meta_json, exercises_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE title = VALUES(title), level = VALUES(level), semester = VALUES(semester), academic_year = VALUES(academic_year), teacher = VALUES(teacher), total_points = VALUES(total_points), meta_json = VALUES(meta_json), exercises_json = VALUES(exercises_json), updated_at = NOW()`,
              [
                dpId,
                lessonId,
                meta.title || body.title || '',
                meta.level || body.level || '',
                meta.semester || '',
                meta.academicYear || '',
                meta.teacher || '',
                totalPoints,
                JSON.stringify(meta),
                JSON.stringify(exercises)
              ]
            );

            if (!isLinePatchOnly) {
              const dpSolRows = [];
              for (const ex of exercises) {
                for (const q of (ex.questions || [])) {
                  if (!q || q.isStem) continue;
                  const hasSol = (Array.isArray(q.steps) && q.steps.length > 0) || Boolean(q.finalBox) || (Array.isArray(q.leftSteps) && q.leftSteps.length > 0) || (Array.isArray(q.rightSteps) && q.rightSteps.length > 0);
                  if (hasSol) {
                    const solId = `dp-sol-${lessonId}-${q.id}`.slice(0, 128);
                    const solText = [...(q.steps || []), ...(q.leftSteps || []), ...(q.rightSteps || []), q.finalBox || ''].filter(Boolean).join('\n');
                    dpSolRows.push([solId, lessonId, String(ex.id || 'ex').slice(0, 128), String(q.id || '').slice(0, 128), 'devoir_prime', solText, JSON.stringify(q)]);
                  }
                }
              }
              if (dpSolRows.length > 0) {
                await conn.query(
                  `INSERT INTO tbl_solutions (id, lesson_id, section_id, question_id, doc_type, solution_text, solution_json)
                   VALUES ?
                   ON DUPLICATE KEY UPDATE solution_text = VALUES(solution_text), solution_json = VALUES(solution_json), updated_at = NOW()`,
                  [dpSolRows]
                ).catch(() => { });
              }
            }

            const [lRows] = await conn.query('SELECT data FROM tbl_lessons WHERE id = ?', [lessonId]);
            if (lRows.length > 0) {
              const lObj = safeJsonParse(lRows[0].data, {});
              if (!isLinePatchOnly && meta.title) {
                lObj.title = meta.title;
              }
              lObj.content = { ...(lObj.content || {}), devoir_prime_meta: meta, devoir_prime_exercises: exercises, total_points: totalPoints };
              lObj.updatedAt = now;
              await conn.query(
                'UPDATE tbl_lessons SET title = ?, total_points = ?, data = ?, updated_at = NOW() WHERE id = ?',
                [lObj.title || '', totalPoints, JSON.stringify(lObj), lessonId]
              );
            }
          });
        }

        const dpRecord = { id: dpId, lesson_id: lessonId, title: meta.title || body.title || '', meta, exercises, total_points: totalPoints, updated_at: now };
        const dpList = readDataFile('devoir_prime.json', []);
        const idx = dpList.findIndex(d => d.lesson_id === lessonId || d.id === dpId);
        if (idx > -1) dpList[idx] = dpRecord;
        else dpList.unshift(dpRecord);
        writeDataFile('devoir_prime.json', dpList);

        const lessons = readDataFile('lessons.json', []);
        const lIdx = lessons.findIndex(l => l.id === lessonId);
        if (lIdx > -1) {
          lessons[lIdx] = {
            ...lessons[lIdx],
            title: (!isLinePatchOnly && meta.title) ? meta.title : lessons[lIdx].title,
            updatedAt: now,
            content: { ...(lessons[lIdx].content || {}), devoir_prime_meta: meta, devoir_prime_exercises: exercises, total_points: totalPoints },
          };
          writeDataFile('lessons.json', lessons);
        }
        invalidateApiCache('lessons');

        return sendJSON(res, 200, { success: true, id: dpId, lesson_id: lessonId, exercises, updated_at: now });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }
  }

  // Dedicated Solutions Persistence Endpoint (tbl_solutions <-> solutions.json)
  if (pathname === '/api/solutions' || pathname.startsWith('/api/solutions/')) {
    const singleId = pathname.startsWith('/api/solutions/') ? pathname.replace('/api/solutions/', '').trim() : null;

    if (req.method === 'GET') {
      try {
        const lessonFilter = parsedUrl.searchParams.get('lesson_id');
        if (isMySqlActive) {
          if (singleId) {
            const [rows] = await dbPool.query('SELECT * FROM tbl_solutions WHERE id = ?', [singleId]);
            if (rows.length > 0) return sendJSON(res, 200, rows[0]);
            return sendJSON(res, 404, { error: 'Solution not found' });
          }
          const [rows] = lessonFilter
            ? await dbPool.query('SELECT * FROM tbl_solutions WHERE lesson_id = ? ORDER BY updated_at DESC', [lessonFilter])
            : await dbPool.query('SELECT * FROM tbl_solutions ORDER BY updated_at DESC LIMIT 500');
          return sendJSON(res, 200, rows);
        }
        const sols = readDataFile('solutions.json', []);
        if (singleId) {
          const found = sols.find(s => s.id === singleId);
          return found ? sendJSON(res, 200, found) : sendJSON(res, 404, { error: 'Solution not found' });
        }
        return sendJSON(res, 200, lessonFilter ? sols.filter(s => s.lesson_id === lessonFilter) : sols);
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      try {
        const body = await getBody(req);
        const lessonId = body.lesson_id || body.lessonId;
        const sectionId = body.section_id || body.sectionId || 'sec-1';
        const questionId = body.question_id || body.questionId || '';
        if (!lessonId) return sendJSON(res, 400, { error: 'lesson_id is required' });
        const solId = (singleId || body.id || `sol-${lessonId}-${sectionId}${questionId ? '-' + questionId : ''}`).slice(0, 128);
        const docType = body.doc_type || body.docType || 'homework';
        const solutionText = body.solution_text !== undefined ? String(body.solution_text) : (body.solution !== undefined ? String(body.solution) : '');
        const solutionJson = body.solution_json ? (typeof body.solution_json === 'string' ? body.solution_json : JSON.stringify(body.solution_json)) : null;
        const now = new Date().toISOString();

        if (isMySqlActive) {
          await dbPool.query(
            `INSERT INTO tbl_solutions (id, lesson_id, section_id, question_id, doc_type, solution_text, solution_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE doc_type = VALUES(doc_type), solution_text = VALUES(solution_text), solution_json = VALUES(solution_json), updated_at = NOW()`,
            [solId, lessonId, String(sectionId).slice(0, 128), String(questionId).slice(0, 128), docType, solutionText, solutionJson]
          );
        }

        const record = { id: solId, lesson_id: lessonId, section_id: sectionId, question_id: questionId, doc_type: docType, solution_text: solutionText, solution_json: solutionJson, updated_at: now };
        const sols = readDataFile('solutions.json', []);
        const idx = sols.findIndex(s => s.id === solId);
        if (idx > -1) sols[idx] = record;
        else sols.unshift(record);
        writeDataFile('solutions.json', sols);

        return sendJSON(res, 200, { success: true, solution: record });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      const id = singleId || parsedUrl.searchParams.get('id');
      if (isMySqlActive && id) {
        await dbPool.query('DELETE FROM tbl_solutions WHERE id = ?', [id]).catch(() => { });
      }
      const sols = readDataFile('solutions.json', []).filter(s => s.id !== id);
      writeDataFile('solutions.json', sols);
      return sendJSON(res, 200, { success: true });
    }
  }

  // Live Database Tables Health, Column Audit & Auto-Repair Endpoint (All 15 Platform Tables)
  if (pathname === '/api/admin/db-tables' && (req.method === 'GET' || req.method === 'POST')) {
    try {
      let repaired = false;
      if (req.method === 'POST' || !isMySqlActive) {
        await initMySQL();
        repaired = req.method === 'POST';
        if (repaired) invalidateApiCache();
      }
      const expectedSchema = {
        tbl_exams: ['id', 'title', 'level', 'data', 'updated_at'],
        tbl_lessons: ['id', 'title', 'subject', 'level', 'doc_type', 'total_points', 'data', 'updated_at'],
        tbl_classes: ['id', 'name', 'academic_year', 'data', 'updated_at'],
        tbl_logbook: ['id', 'class_id', 'entry_date', 'academic_year', 'semester', 'data', 'updated_at'],
        tbl_users: ['id', 'email', 'password', 'role', 'tier', 'data'],
        tbl_config: ['key_name', 'value'],
        tbl_assets: ['asset_path', 'data', 'mime_type'],
        tbl_grades: ['id', 'lesson_id', 'exam_id', 'class_id', 'title', 'doc_type', 'total_points', 'academic_year', 'semester', 'data'],
        tbl_devoir_prime: ['id', 'lesson_id', 'title', 'level', 'meta_json', 'exercises_json'],
        tbl_solutions: ['id', 'lesson_id', 'section_id', 'doc_type', 'solution_text', 'solution_json'],
        tbl_self_learning: ['id', 'type', 'module', 'topic', 'data'],
        tbl_home_showcase: ['lesson_id', 'level', 'chapter_key', 'category', 'is_approved', 'is_featured', 'display_order'],
        tbl_official_chapters: ['chapter_key', 'level', 'num', 'semester', 'title_fr', 'title_ar'],
        tbl_home_settings: ['id', 'hero_title', 'hero_title_ar', 'show_solutions_public', 'allow_public_pdf'],
        tbl_qr_links: ['id', 'short_code', 'title', 'doc_type', 'level', 'lesson_id', 'destination_type', 'mode', 'is_active', 'scan_count', 'data'],
        tbl_teacher_brain: ['id', 'kind', 'title', 'level', 'lesson_id', 'status', 'is_pinned', 'review_count', 'data']
      };
      const expectedTables = Object.keys(expectedSchema);
      const report = {};
      if (isMySqlActive && dbPool) {
        const pingStart = Date.now();
        let dbLatencyMs = null;
        try {
          await dbPool.query('SELECT 1');
          dbLatencyMs = Date.now() - pingStart;
        } catch (_) { }

        const tableChecks = await Promise.all(
          expectedTables.map(async (tbl) => {
            try {
              const [[cntRows], [colRows]] = await Promise.all([
                dbPool.query(`SELECT COUNT(*) AS cnt FROM ${tbl}`),
                dbPool.query(`SHOW COLUMNS FROM ${tbl}`)
              ]);
              const existingCols = new Set((colRows || []).map((c) => String(c.Field || '').toLowerCase()));
              const missingColumns = expectedSchema[tbl].filter((col) => !existingCols.has(col.toLowerCase()));
              return [tbl, {
                exists: true,
                rows: Number(cntRows?.[0]?.cnt || 0),
                columnsCount: existingCols.size,
                missingColumns,
                status: missingColumns.length === 0 ? 'ok' : 'missing_columns'
              }];
            } catch (e) {
              return [tbl, {
                exists: false,
                rows: 0,
                columnsCount: 0,
                missingColumns: expectedSchema[tbl],
                status: 'missing_table',
                error: e.message
              }];
            }
          })
        );
        let healthyTables = 0;
        let totalMissingColumns = 0;
        for (const [tbl, info] of tableChecks) {
          report[tbl] = info;
          if (info.status === 'ok') healthyTables += 1;
          totalMissingColumns += (info.missingColumns?.length || 0);
        }
        return sendJSON(res, 200, {
          storage: 'mysql',
          mysqlActive: true,
          repaired,
          schemaVersion: '2026.12.31',
          totalTables: expectedTables.length,
          healthyTables,
          totalMissingColumns,
          latencyMs: dbLatencyMs,
          tables: report
        });
      }
      return sendJSON(res, 200, {
        storage: 'json',
        mysqlActive: false,
        repaired: false,
        schemaVersion: '2026.12.31',
        totalTables: expectedTables.length,
        healthyTables: 0,
        totalMissingColumns: 0,
        tables: report
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  if (pathname === '/api/admin/reset-platform' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      const { confirm, includeConfig = false } = payload || {};

      if (confirm !== 'RESET_PLATFORM') {
        return sendJSON(res, 400, { error: 'Confirmation requise (confirm: "RESET_PLATFORM")' });
      }

      console.warn('[Server] ⚠️ INITIATING PLATFORM FACTORY RESET AND PURGE...');

      // 0. Always take an automatic safety snapshot BEFORE wiping!
      await createDatabaseSnapshot('pre-reset', { force: true });

      // 1. Wipe MySQL tables cleanly inside a transaction
      if (isMySqlActive) {
        await withDbTransaction(async (conn) => {
          await conn.query('DELETE FROM tbl_exams');
          await conn.query('DELETE FROM tbl_lessons');
          await conn.query('DELETE FROM tbl_classes');
          await conn.query('DELETE FROM tbl_logbook').catch(() => { });
          await conn.query('DELETE FROM tbl_users');
          await conn.query('DELETE FROM tbl_grades');
          await conn.query('DELETE FROM tbl_devoir_prime').catch(() => { });
          await conn.query('DELETE FROM tbl_solutions').catch(() => { });
          await conn.query('DELETE FROM tbl_self_learning').catch(() => { });
          await conn.query('DELETE FROM tbl_home_showcase').catch(() => { });
          await conn.query('DELETE FROM tbl_official_chapters').catch(() => { });
          await conn.query('DELETE FROM tbl_home_settings').catch(() => { });
          await conn.query('DELETE FROM tbl_qr_links').catch(() => { });
          await conn.query('DELETE FROM tbl_assets');
          if (includeConfig) {
            await conn.query('DELETE FROM tbl_config');
          } else {
            await conn.query("DELETE FROM tbl_config WHERE key_name = 'logbook_entries' OR key_name = 'teacher_schedule_current'");
          }
        });
        console.log('[Server] MySQL tables successfully emptied.');
      }

      // 2. Wipe JSON files in local data directory
      writeDataFile('exams.json', []);
      writeDataFile('lessons.json', []);
      writeDataFile('classes.json', []);
      writeDataFile('logbook.json', []);
      writeDataFile('users.json', []);
      writeDataFile('grades.json', []);
      writeDataFile('devoir_prime.json', []);
      writeDataFile('solutions.json', []);
      writeDataFile('self_learning.json', []);
      writeDataFile('extraction_tasks.json', []);

      if (includeConfig) {
        writeDataFile('config.json', {});
      } else {
        const existingCfg = readDataFile('config.json', {});
        delete existingCfg.logbook_entries;
        delete existingCfg.teacher_schedule_current;
        writeDataFile('config.json', existingCfg);
      }

      // 3. Wipe persistent directory files (Hostinger persistent volume)
      if (PERSISTENT_DIR) {
        try {
          fs.writeFileSync(path.join(PERSISTENT_DIR, 'exams.json'), '[]', 'utf8');
          fs.writeFileSync(path.join(PERSISTENT_DIR, 'lessons.json'), '[]', 'utf8');
          fs.writeFileSync(path.join(PERSISTENT_DIR, 'classes.json'), '[]', 'utf8');
          fs.writeFileSync(path.join(PERSISTENT_DIR, 'users.json'), '[]', 'utf8');
          fs.writeFileSync(path.join(PERSISTENT_DIR, 'extraction_tasks.json'), '[]', 'utf8');
          if (includeConfig) {
            fs.writeFileSync(path.join(PERSISTENT_DIR, 'config.json'), '{}', 'utf8');
          } else {
            const pPath = path.join(PERSISTENT_DIR, 'config.json');
            if (fs.existsSync(pPath)) {
              try {
                const pCfg = JSON.parse(fs.readFileSync(pPath, 'utf8'));
                delete pCfg.logbook_entries;
                delete pCfg.teacher_schedule_current;
                fs.writeFileSync(pPath, JSON.stringify(pCfg, null, 2), 'utf8');
              } catch (_) { }
            }
          }
          console.log('[Server] Persistent external backup files successfully emptied.');
        } catch (pErr) {
          console.warn('[Server] Error resetting persistent dir files:', pErr.message);
        }
      }

      // 4. Clear in-memory caches
      memoryCache.clear();

      console.log('[Server] Platform reset complete: all data emptied to factory state.');
      return sendJSON(res, 200, {
        success: true,
        message: 'Plateforme réinitialisée et vidée avec succès. Toutes les données ont été effacées.'
      });
    } catch (err) {
      console.error('[Server] Reset platform failed:', err);
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 9. Extraction Tasks Endpoints
  if (pathname === '/api/extraction-tasks' || pathname.startsWith('/api/extraction-tasks/')) {
    const id = parsedUrl.searchParams.get('id') || (pathname.split('/api/extraction-tasks/')[1] || '').trim();
    const action = parsedUrl.searchParams.get('action');

    if (req.method === 'GET') {
      if (id) {
        const task = getExtractionTaskById(id);
        if (!task) return sendJSON(res, 404, { error: 'Tâche introuvable' });
        return sendJSON(res, 200, task);
      }
      return sendJSON(res, 200, getExtractionTasks());
    }

    if (req.method === 'POST') {
      try {
        const body = await getBody(req);
        if (action === 'retry' || pathname.endsWith('/retry') || body.action === 'retry') {
          const targetId = id || body.id;
          if (!targetId) return sendJSON(res, 400, { error: 'ID de tâche manquant' });
          const existingTask = getExtractionTaskById(targetId);
          const resolvedRetryKey = await resolveServerAiKey(existingTask?.provider || body.provider || 'gemini', body.apiKey);
          const retriedTask = retryExtractionTask(targetId, resolvedRetryKey);
          return sendJSON(res, 200, { success: true, task: retriedTask });
        }
        // Automatically resolve API key from MySQL tbl_config / .env if client omitted it
        const provider = body.provider || 'gemini';
        body.apiKey = await resolveServerAiKey(provider, body.apiKey);
        const newTask = createExtractionTask(body);
        return sendJSON(res, 201, { success: true, task: newTask });
      } catch (err) {
        return sendJSON(res, 500, { error: err.message });
      }
    }

    if (req.method === 'DELETE') {
      if (!id) return sendJSON(res, 400, { error: 'ID de tâche manquant' });
      deleteExtractionTask(id);
      return sendJSON(res, 200, { success: true });
    }
  }

  // 9.5 AI Provider Availability Status Endpoint (Admin-only, never leaks raw keys)
  if (pathname === '/api/ai/status' && req.method === 'GET') {
    try {
      const [geminiK, openaiK, deepseekK, claudeK] = await Promise.all([
        resolveServerAiKey('gemini'),
        resolveServerAiKey('openai'),
        resolveServerAiKey('deepseek'),
        resolveServerAiKey('claude')
      ]);
      return sendJSON(res, 200, {
        gemini: Boolean(geminiK),
        openai: Boolean(openaiK),
        deepseek: Boolean(deepseekK),
        claude: Boolean(claudeK)
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 10. Gemini AI Proxy Endpoint (Secure Server-Side Execution with active model cascade)
  if (pathname === '/api/gemini/generate' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      const effectiveKey = await resolveServerAiKey('gemini', payload?.apiKey);

      if (!effectiveKey) {
        return sendJSON(res, 400, { error: 'Aucune clé API Gemini valide configurée sur le serveur ou fournie par le client.' });
      }

      let requestedModel = (payload?.model || 'gemini-2.5-flash').trim().replace(/^models\//, '');
      const deprecatedOrFictionalGemini = [
        'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash',
        'gemini-1.5-pro', 'gemini-1.5-flash', '2.5', '2.0', '1.5'
      ];
      if (!requestedModel || deprecatedOrFictionalGemini.includes(requestedModel)) {
        requestedModel = 'gemini-2.5-flash';
      }

      const cascade = Array.from(new Set([
        requestedModel,
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-2.5-pro',
        'gemini-flash-latest',
        'gemini-flash-lite-latest'
      ].filter(Boolean)));

      const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
      let lastError = null;
      for (let mIdx = 0; mIdx < cascade.length; mIdx += 1) {
        const modelToTry = cascade[mIdx];
        const cleanModel = modelToTry.replace(/^models\//, '');
        for (const apiVer of ['v1beta', 'v1']) {
          try {
            const endpoint = `https://generativelanguage.googleapis.com/${apiVer}/models/${cleanModel}:generateContent?key=${effectiveKey}`;
            const rawGenCfg = payload.generationConfig || {
              responseMimeType: "application/json",
              maxOutputTokens: 65536,
              temperature: 0
            };
            const buildServerGeminiPayload = (allowMediaRes) => {
              const cfg = { ...rawGenCfg };
              if (!allowMediaRes || apiVer !== 'v1beta') {
                delete cfg.mediaResolution;
              }
              if (apiVer !== 'v1beta') {
                delete cfg.responseSchema;
                delete cfg.thinkingConfig;
              }
              const bodyObj = {
                contents: payload.contents,
                generationConfig: cfg
              };
              if (payload.systemInstruction && apiVer === 'v1beta') {
                bodyObj.systemInstruction = payload.systemInstruction;
              }
              return bodyObj;
            };

            const doGeminiFetch = (allowMediaRes) => fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': effectiveKey
              },
              body: JSON.stringify(buildServerGeminiPayload(allowMediaRes)),
              signal: AbortSignal.timeout(110000)
            });

            let apiRes = await doGeminiFetch(true);

            // Brief jittered retry once on transient 503/429 spikes for primary models
            if (!apiRes.ok && (apiRes.status === 503 || apiRes.status === 429) && mIdx < 2 && apiVer === 'v1beta') {
              await sleepMs(1100 + Math.floor(Math.random() * 600));
              apiRes = await doGeminiFetch(true);
            }

            if (!apiRes.ok && apiRes.status === 400 && apiVer === 'v1beta' && rawGenCfg.mediaResolution) {
              const firstErrData = await apiRes.clone().json().catch(() => ({}));
              const firstMsg = firstErrData?.error?.message || '';
              if (/mediaResolution|Unknown name/i.test(firstMsg)) {
                apiRes = await doGeminiFetch(false);
              }
            }

            if (!apiRes.ok) {
              const errData = await apiRes.json().catch(() => ({}));
              const msg = errData?.error?.message || `HTTP ${apiRes.status}`;
              console.warn(`[Server Gemini Proxy] Model ${cleanModel} (${apiVer}) failed (${apiRes.status}): ${msg}`);
              if (apiRes.status === 403 || /leaked|permission_denied|api key not valid|api_key_invalid/i.test(msg)) {
                return sendJSON(res, 403, {
                  error: `Clé API Gemini révoquée ou invalide par Google (${msg}). Veuillez fournir une nouvelle clé API valide.`,
                  code: 'API_KEY_INVALID'
                });
              }
              if (apiRes.status === 404 && apiVer === 'v1beta') {
                continue; // Try v1 before skipping model
              }
              lastError = new Error(`Gemini [${cleanModel}]: ${msg}`);
              break; // Try next model in cascade
            }

            const data = await apiRes.json();
            return sendJSON(res, 200, {
              success: true,
              modelUsed: cleanModel,
              apiVersion: apiVer,
              data
            });
          } catch (callErr) {
            lastError = callErr;
          }
        }
      }

      throw lastError || new Error(`Tous les modèles Gemini de secours ont échoué.`);
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 10b. OpenAI Proxy Endpoint (Secure Server-Side Execution with Multimodal & JSON support)
  if (pathname === '/api/openai/generate' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      const effectiveKey = await resolveServerAiKey('openai', payload?.apiKey);

      if (!effectiveKey) {
        return sendJSON(res, 400, {
          error: 'Aucune clé API OpenAI valide configurée sur le serveur ou fournie par le client.'
        });
      }

      const model = (payload?.model || 'gpt-4o').trim();
      const isReasoning = model.startsWith('o1') || model.startsWith('o3');

      const reqBody = {
        model,
        messages: payload.messages || [],
        ...(isReasoning
          ? { max_completion_tokens: payload.max_tokens || 25000 }
          : {
            max_tokens: payload.max_tokens || 16000,
            temperature: payload.temperature !== undefined ? payload.temperature : 0.1,
            response_format: payload.response_format || { type: 'json_object' }
          })
      };

      const apiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${effectiveKey}`
        },
        body: JSON.stringify(reqBody)
      });

      if (!apiRes.ok) {
        const errData = await apiRes.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${apiRes.status}`;
        console.warn(`[Server OpenAI Proxy] ${model} failed (${apiRes.status}):`, msg);
        return sendJSON(res, apiRes.status, { error: `OpenAI [${model}]: ${msg}` });
      }

      const data = await apiRes.json();
      return sendJSON(res, 200, {
        success: true,
        modelUsed: model,
        data
      });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 10c. DeepSeek Proxy Endpoint (Secure Server-Side Execution — avoids exposing keys in frontend)
  if (pathname === '/api/deepseek/generate' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      const effectiveKey = await resolveServerAiKey('deepseek', payload?.apiKey);

      if (!effectiveKey) {
        return sendJSON(res, 400, {
          error: 'Aucune clé API DeepSeek valide configurée sur le serveur ou fournie par le client.'
        });
      }

      const rawUrl = (payload?.baseUrl || 'https://api.deepseek.com').trim().replace(/\/$/, '');
      const endpoint = `${rawUrl}/v1/chat/completions`;
      const model = (payload?.model || 'deepseek-chat').trim();

      const reqBody = {
        model,
        messages: payload.messages || [],
        max_tokens: payload.max_tokens || 8192,
        ...(model === 'deepseek-reasoner' ? {} : { temperature: payload.temperature !== undefined ? payload.temperature : 0.1 })
      };

      const apiRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${effectiveKey}`
        },
        body: JSON.stringify(reqBody)
      });

      if (!apiRes.ok) {
        const errData = await apiRes.json().catch(() => ({}));
        const msg = errData?.error?.message || `HTTP ${apiRes.status}`;
        return sendJSON(res, apiRes.status, { error: `DeepSeek [${model}]: ${msg}` });
      }

      const data = await apiRes.json();
      return sendJSON(res, 200, { success: true, modelUsed: model, data });
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  // 11. Unified Moroccan Inspector AI Solver & Correction Endpoint (/api/ai/solve)
  if (pathname === '/api/ai/solve' && req.method === 'POST') {
    try {
      const payload = await getBody(req);
      const {
        content: exerciseContent,
        level = '2bac_pc_svt',
        subject = 'Mathématiques',
        language = 'ar',
        docTitle = '',
        chapterTitle = '',
        sectionTitle = '',
        docType = 'course',
        jsonMode = false,
        isJsonMode: isJsonModeAlias = false,
        temperature: requestedTemp,
        provider: requestedProvider,
        model: requestedModel,
        userPrompt: rawUserPrompt,
        customUserPrompt: rawCustomUserPrompt,
        systemPrompt: rawSystemPrompt,
        customSystemPrompt: rawCustomSystemPrompt
      } = payload;
      const customUserPrompt = rawUserPrompt || rawCustomUserPrompt || '';
      const customSystemPrompt = rawSystemPrompt || rawCustomSystemPrompt || '';
      const isJsonMode = Boolean(jsonMode || isJsonModeAlias || docType === 'devoir_prime');
      const effectiveTemp = typeof requestedTemp === 'number' && !Number.isNaN(requestedTemp)
        ? Math.max(0, Math.min(1.2, requestedTemp))
        : 0.15;

      const cfg = readDataFile('config.json', {});
      const aiSettings = cfg?.ai_settings || {};
      const provider = (requestedProvider && requestedProvider !== 'auto' ? requestedProvider : (aiSettings.solverProvider || 'auto')).trim();
      const preferredModel = (requestedModel || aiSettings.solverModel || '').trim();

      let geminiKey = (
        payload.apiKey ||
        payload.geminiKey ||
        aiSettings.geminiApiKey ||
        process.env.GEMINI_API_KEY ||
        ''
      ).trim().replace(/^[\"']|[\"']$/g, '');

      let deepseekKey = (
        payload.deepseekKey ||
        aiSettings.deepseekApiKey ||
        process.env.DEEPSEEK_API_KEY ||
        ''
      ).trim().replace(/^[\"']|[\"']$/g, '');

      let deepseekUrl = (
        payload.deepseekUrl ||
        aiSettings.deepseekApiUrl ||
        'https://api.deepseek.com'
      ).trim().replace(/\/$/, '');

      let claudeKey = (
        payload.claudeKey ||
        aiSettings.claudeApiKey ||
        process.env.CLAUDE_API_KEY ||
        process.env.ANTHROPIC_API_KEY ||
        ''
      ).trim().replace(/^[\"']|[\"']$/g, '');

      let openaiKey = (
        payload.openaiKey ||
        payload.apiKey ||
        aiSettings.openaiApiKey ||
        process.env.OPENAI_API_KEY ||
        ''
      ).trim().replace(/^[\"']|[\"']$/g, '');

      const candidates = [];
      const pushCandidate = (name, key, minLen = 10) => {
        if (key && key.length > minLen && !candidates.includes(name)) candidates.push(name);
      };
      if (provider === 'openai') pushCandidate('openai', openaiKey, 15);
      else if (provider === 'gemini') pushCandidate('gemini', geminiKey, 15);
      else if (provider === 'deepseek') pushCandidate('deepseek', deepseekKey, 10);
      else if (provider === 'claude') pushCandidate('claude', claudeKey, 15);
      // Add fallbacks in clean order
      pushCandidate('deepseek', deepseekKey, 10);
      pushCandidate('gemini', geminiKey, 15);
      pushCandidate('openai', openaiKey, 15);
      pushCandidate('claude', claudeKey, 15);

      if (candidates.length === 0) {
        return sendJSON(res, 400, {
          error: 'Aucune clé API IA valide n’est configurée sur le serveur. Veuillez renseigner une clé Google Gemini ou DeepSeek dans les Paramètres.'
        });
      }

      const isAr = language === 'ar' || /[\u0600-\u06FF]/.test(exerciseContent || customUserPrompt || '');
      const userText = customUserPrompt || (isAr
        ? `نص التمرين (${subject || 'الرياضيات'} - ${docTitle || chapterTitle || 'تمرين'} ${sectionTitle ? `| ${sectionTitle}` : ''}) :\n\n${(exerciseContent || '').trim()}\n\nالمطلوب إنجازه بدقة وإلزام :\n1. أكتب أولاً الحل الرياضي المفصل والشامل خطوة بخطوة لكل الأسئلة والأسئلة الفرعية (مع كافة الحسابات والتعليلات وتأطير النتائج النهائية بـ \\boxed{...}).\n2. أضف بعد الحل "💡 إضاءة تربوية للمفتش" كملحق ختامي.\n⛔ تحذير: كتابة خطوات الحل الرياضي المفصل والشامل لجميع الأسئلة إجبارية وأساسية!`
        : `Énoncé de l'exercice (${subject || 'Mathématiques'} - ${docTitle || chapterTitle || 'Exercice'} ${sectionTitle ? `| ${sectionTitle}` : ''}) :\n\n${(exerciseContent || '').trim()}\n\nLivrable exigé :\n1. Rédige d'abord l'intégralité du corrigé mathématique détaillé question par question (avec tous les calculs, factorisations, tableaux de signes et résultats encadrés dans \\boxed{...}).\n2. Ajoute à la suite la "💡 Remarque Pédagogique de l'Inspecteur" en fin de document.\n⛔ RAPPEL CRUCIAL : La résolution mathématique exhaustive de toutes les questions est OBLIGATOIRE et doit impérativement figurer en premier !`
      );

      const systemText = customSystemPrompt || (isAr
        ? `أنت مفتش تربوي ممتاز لمادة الرياضيات بالتعليم الثانوي التأهيلي المغربي. مهمتك تقديم حل نموذجي مفصل وشامل وفق المنهاج والتوجيهات التربوية الرسمية للمملكة المغربية. يمنع استعمال قاعدة لوبيتال في حساب النهايات.`
        : `Tu es un Inspecteur Pédagogique Principal de mathématiques du secondaire qualifiant marocain. Ta mission est de fournir un corrigé officiel détaillé, rigoureux et exhaustif conforme au programme et aux orientations pédagogiques officielles du Ministère de l'Éducation Nationale du Maroc.`
      );

      let lastError = null;

      for (const prov of candidates) {
        // 1. DeepSeek Engine
        if (prov === 'deepseek') {
          const dsModels = Array.from(new Set([
            ...(preferredModel.startsWith('deepseek') ? [preferredModel] : []),
            'deepseek-chat'
          ]));
          for (const dsModel of dsModels) {
            try {
              const isReasoner = dsModel.includes('reasoner') || dsModel.includes('r1');
              const dsRes = await fetch(`${deepseekUrl}/v1/chat/completions`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${deepseekKey}`
                },
                body: JSON.stringify({
                  model: dsModel,
                  messages: [
                    { role: 'system', content: systemText },
                    { role: 'user', content: userText }
                  ],
                  ...(isReasoner ? { max_tokens: 8000 } : { temperature: effectiveTemp, max_tokens: 8000 })
                })
              });

              if (!dsRes.ok) {
                const errBody = await dsRes.json().catch(() => ({}));
                throw new Error(errBody?.error?.message || `HTTP ${dsRes.status}`);
              }

              const dsData = await dsRes.json();
              const solutionText = dsData?.choices?.[0]?.message?.content;
              if (solutionText && solutionText.trim()) {
                return sendJSON(res, 200, {
                  success: true,
                  solution: solutionText.trim(),
                  provider: 'deepseek',
                  model: dsModel
                });
              }
            } catch (dsErr) {
              console.warn(`[Server AI Solve] DeepSeek ${dsModel} failed:`, dsErr.message);
              lastError = dsErr;
            }
          }
        }

        // 2. Google Gemini Engine
        if (prov === 'gemini') {
          const geminiModels = Array.from(new Set([
            ...(preferredModel.startsWith('gemini') ? [preferredModel] : []),
            'gemini-2.5-pro',
            'gemini-2.5-flash',
            'gemini-2.5-flash-lite',
            'gemini-flash-latest',
            'gemini-pro-latest',
            'gemini-2.0-flash'
          ]));

          for (const gModel of geminiModels) {
            try {
              const gEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${geminiKey}`;
              const gRes = await fetch(gEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: userText }] }],
                  systemInstruction: { parts: [{ text: systemText }] },
                  generationConfig: {
                    temperature: effectiveTemp,
                    maxOutputTokens: isJsonMode ? 16384 : 8192,
                    ...(isJsonMode && /^gemini/i.test(gModel) ? { responseMimeType: 'application/json' } : {})
                  }
                })
              });

              if (!gRes.ok) {
                const gErr = await gRes.json().catch(() => ({}));
                const gMsg = gErr?.error?.message || `HTTP ${gRes.status}`;
                if (gMsg.includes('leaked') || gRes.status === 403) {
                  throw new Error(`مفتاح Google Gemini الحالي تم حظره من طرف جوجل بسبب تسريبه (${gMsg}). يرجى إنشاء مفتاح جديد من aistudio.google.com وإدخاله في صفحة الإعدادات.`);
                }
                throw new Error(`Gemini [${gModel}]: ${gMsg}`);
              }

              const gData = await gRes.json();
              const candidate = gData?.candidates?.[0];
              const parts = (candidate?.content?.parts || []).filter(p => !p.thought);
              const solutionText = parts.map(p => p.text || '').join('').trim();
              if (solutionText) {
                return sendJSON(res, 200, {
                  success: true,
                  solution: solutionText,
                  provider: 'gemini',
                  model: gModel
                });
              }
            } catch (gErr) {
              console.warn(`[Server AI Solve] Gemini ${gModel} failed:`, gErr.message);
              lastError = gErr;
              if (gErr.message.includes('leaked')) break;
            }
          }
        }

        // 3. OpenAI Engine
        if (prov === 'openai') {
          const openaiModels = Array.from(new Set([
            ...(provider === 'openai' && preferredModel ? [preferredModel] : []),
            'o3-mini',
            'gpt-4o',
            'gpt-4o-mini'
          ]));
          for (const oModel of openaiModels) {
            try {
              const isReasoning = /^o[134]/.test(oModel);
              const oRes = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${openaiKey}`
                },
                body: JSON.stringify({
                  model: oModel,
                  messages: [
                    { role: 'system', content: systemText },
                    { role: 'user', content: userText }
                  ],
                  ...(isReasoning
                    ? { max_completion_tokens: 16000 }
                    : { max_tokens: 8192, temperature: 0.15 })
                })
              });

              if (oRes.ok) {
                const oData = await oRes.json();
                const solutionText = oData?.choices?.[0]?.message?.content;
                if (solutionText && solutionText.trim()) {
                  return sendJSON(res, 200, {
                    success: true,
                    solution: solutionText.trim(),
                    provider: 'openai',
                    model: oModel
                  });
                }
              }
            } catch (oErr) {
              console.warn(`[Server AI Solve] OpenAI ${oModel} failed:`, oErr.message);
              lastError = oErr;
            }
          }
        }

        // 4. Anthropic Claude Engine
        if (prov === 'claude') {
          const claudeModels = Array.from(new Set([
            ...(preferredModel.startsWith('claude') ? [preferredModel] : []),
            'claude-sonnet-4-20250514',
            'claude-3-7-sonnet-20250219',
            'claude-3-5-sonnet-20241022'
          ]));
          for (const cModel of claudeModels) {
            try {
              const cRes = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'x-api-key': claudeKey,
                  'anthropic-version': '2023-06-01'
                },
                body: JSON.stringify({
                  model: cModel,
                  system: systemText,
                  messages: [{ role: 'user', content: userText }],
                  max_tokens: 8000,
                  temperature: 0.15
                })
              });
              if (cRes.ok) {
                const cData = await cRes.json();
                const solutionText = cData?.content?.[0]?.text;
                if (solutionText && solutionText.trim()) {
                  return sendJSON(res, 200, {
                    success: true,
                    solution: solutionText.trim(),
                    provider: 'claude',
                    model: cModel
                  });
                }
              }
            } catch (cErr) {
              console.warn(`[Server AI Solve] Claude ${cModel} failed:`, cErr.message);
              lastError = cErr;
            }
          }
        }
      }

      throw lastError || new Error('Impossible de résoudre l’exercice avec les moteurs IA disponibles.');
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  }

  sendJSON(res, 404, { error: 'API route not found' });
  return true;
};

// ── Main Production Server ──────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const handled = await handleApiRequest(req, res);
  if (handled) return;

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const cleanPath = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  const targetFile = path.join(DIST_DIR, cleanPath);
  return serveStatic(req, res, targetFile);
});

export { initMySQL, server };

// Immediate server.listen for Hostinger Node.js & local execution
const isVite = process.argv.some(arg => typeof arg === 'string' && arg.includes('vite'));

if (!isVite) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('=================================================');
    console.log('🚀 Gamaco Production Server & MySQL API is online!');
    console.log(`🔌 Address: http://0.0.0.0:${PORT}`);
    console.log('=================================================');
  });

  initMySQL()
    .then(async () => {
      // Automatic post-deploy / startup protection snapshot (stored safely on external persistent volume)
      await createDatabaseSnapshot('startup', { force: false });
      // Periodic 6-hour rolling snapshot (only writes if DB contents changed)
      const snapTimer = setInterval(() => {
        createDatabaseSnapshot('auto', { force: false }).catch(() => { });
      }, 6 * 60 * 60 * 1000);
      if (typeof snapTimer.unref === 'function') snapTimer.unref();
    })
    .catch(err => {
      console.error('[Server] MySQL initialization error:', err.message);
    });
}
