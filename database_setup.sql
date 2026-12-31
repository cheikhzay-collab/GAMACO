-- ============================================================================
-- L'CONQ / GAMACO — Complete Production MySQL Schema & Safe Migrations
-- Version: 2026.12.31 (All 15 Platform Tables · UTF8MB4 / InnoDB)
-- Supports: Academic Seasons & Semesters (S1/S2 auto-detection & archiving),
--   QCM custom scoring (global + per-question points/wrongPenalty),
--   Live Homework barème auto-sum, Section multi-column/table layouts,
--   Olympiades, Devoir Prime, Note 142-08 planning, OMR v3, Smart QR Studio.
-- Compatible with Hostinger MySQL 8 / MariaDB (Safe to re-run via phpMyAdmin)
-- ============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 1. QCM & Concours Bank
CREATE TABLE IF NOT EXISTS tbl_exams (
  id VARCHAR(64) PRIMARY KEY,
  title TEXT,
  level VARCHAR(100),
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_exams_level (level),
  INDEX idx_exams_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Pedagogical Library (Cours, Séries, Devoirs, Devoir Prime, Synthèse, Olympiades, E-Book)
CREATE TABLE IF NOT EXISTS tbl_lessons (
  id VARCHAR(64) PRIMARY KEY,
  title TEXT,
  subject VARCHAR(255),
  level VARCHAR(100),
  doc_type VARCHAR(64) DEFAULT 'course',
  total_points DECIMAL(6,2) DEFAULT 20.00,
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_lessons_doctype (doc_type),
  INDEX idx_lessons_level (level),
  INDEX idx_lessons_updated (updated_at),
  INDEX idx_lessons_doctype_level (doc_type, level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Classes, Rosters, Homework, Continuous Grades, Program & OMR Records
CREATE TABLE IF NOT EXISTS tbl_classes (
  id VARCHAR(64) PRIMARY KEY,
  name TEXT,
  academic_year VARCHAR(16) DEFAULT '',
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_classes_updated (updated_at),
  INDEX idx_classes_season (academic_year)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Teacher Logbook (Cahier de Textes)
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

-- 5. Users (Admins, Professors, Students)
CREATE TABLE IF NOT EXISTS tbl_users (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(255) UNIQUE,
  password VARCHAR(255),
  role VARCHAR(50) DEFAULT 'student',
  tier VARCHAR(50) DEFAULT 'freemium',
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Global Configuration (Branding, AI Keys, Note 142-08 Annual Planning, Schedule, OMR)
CREATE TABLE IF NOT EXISTS tbl_config (
  key_name VARCHAR(128) PRIMARY KEY,
  value LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Uploaded Assets (Logos, Figures, Scans)
CREATE TABLE IF NOT EXISTS tbl_assets (
  asset_path VARCHAR(255) PRIMARY KEY,
  data LONGTEXT NOT NULL,
  mime_type VARCHAR(100) DEFAULT 'image/png',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Grading Scales & Evaluations
CREATE TABLE IF NOT EXISTS tbl_grades (
  id VARCHAR(64) PRIMARY KEY,
  lesson_id VARCHAR(64),
  exam_id VARCHAR(64),
  class_id VARCHAR(64),
  title TEXT,
  doc_type VARCHAR(64) DEFAULT 'homework',
  total_points DECIMAL(6,2) DEFAULT 20.00,
  academic_year VARCHAR(16) DEFAULT '',
  semester VARCHAR(8) DEFAULT '',
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_grades_lesson (lesson_id),
  INDEX idx_grades_class (class_id),
  INDEX idx_grades_updated (updated_at),
  INDEX idx_grades_season (academic_year, semester)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Devoir Prime & National Exams Structured Exercises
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
  INDEX idx_dp_level (level),
  INDEX idx_dp_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. AI Solutions & Detailed Corrections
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
  INDEX idx_sol_section (lesson_id, section_id),
  INDEX idx_sol_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Self-Learning Summaries & Flashcards
CREATE TABLE IF NOT EXISTS tbl_self_learning (
  id VARCHAR(64) PRIMARY KEY,
  type VARCHAR(32) DEFAULT 'summary',
  cycle VARCHAR(32) DEFAULT '',
  module TEXT,
  topic TEXT,
  data LONGTEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sl_type (type),
  INDEX idx_sl_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Public Home Showcase & Chapter Mapping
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

-- 13. Official Moroccan Curriculum Chapters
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

-- 14. Public Home Page Settings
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

-- 15. Dynamic QR Code Manager (Smart Links, Schedules, PINs & Scan Telemetry)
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

-- 16. Teacher Second Brain & Didactic Atelier (Ideas, Astuces, Erreurs, Lectures & Formation Goals)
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
