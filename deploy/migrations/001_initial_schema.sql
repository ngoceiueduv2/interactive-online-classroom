-- MathBook English (ILW) — Clean Initial Database Schema (MariaDB 11.4+, utf8mb4, UTC)

CREATE TABLE IF NOT EXISTS students (
  student_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  display_name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS accounts (
  account_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  username VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  display_name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(512) CHARACTER SET ascii COLLATE ascii_bin NULL,
  role ENUM('admin', 'teacher', 'student') NOT NULL,
  student_id CHAR(36) CHARACTER SET ascii NULL UNIQUE,
  CONSTRAINT fk_accounts_student FOREIGN KEY (student_id) REFERENCES students(student_id),
  CONSTRAINT ck_accounts_student_role CHECK ((role = 'student') = (student_id IS NOT NULL)),
  CONSTRAINT ck_accounts_admin_password CHECK ((role = 'admin') = (password_hash IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lesson_versions (
  lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  metadata_hash BINARY(32) NOT NULL,
  PRIMARY KEY (lesson_id, version),
  CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspaces (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  student_id CHAR(36) CHARACTER SET ascii NOT NULL,
  teacher_name VARCHAR(100) NOT NULL,
  teacher_capability BINARY(32) NOT NULL UNIQUE,
  student_capability BINARY(32) NOT NULL UNIQUE,
  created_at DATETIME(6) NOT NULL,
  teacher_account_id CHAR(36) CHARACTER SET ascii NULL,
  teacher_invite_protected TEXT CHARACTER SET ascii NULL,
  student_invite_protected TEXT CHARACTER SET ascii NULL,
  label VARCHAR(100) NULL,
  link_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  lesson_version INT NULL,
  state_revision BIGINT NOT NULL DEFAULT 0,
  tutor_mode VARCHAR(12) CHARACTER SET ascii NOT NULL DEFAULT 'authored',
  cloud_recording_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY (student_id) REFERENCES students(student_id),
  CONSTRAINT fk_workspaces_teacher_account FOREIGN KEY (teacher_account_id) REFERENCES accounts(account_id),
  CONSTRAINT fk_workspace_lesson FOREIGN KEY (lesson_id, lesson_version) REFERENCES lesson_versions(lesson_id, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspace_documents (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lesson_version INT NOT NULL,
  state_revision BIGINT NOT NULL DEFAULT 1,
  UNIQUE KEY workspace_lesson (workspace_id, lesson_id, lesson_version),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id),
  FOREIGN KEY (lesson_id, lesson_version) REFERENCES lesson_versions(lesson_id, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
  session_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  created_at DATETIME(6) NOT NULL,
  started_at DATETIME(6) NULL,
  ended_at DATETIME(6) NULL,
  tracks_paired_time BOOLEAN NOT NULL DEFAULT FALSE,
  INDEX workspace_time (workspace_id, created_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS participation (
  participant_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  session_id CHAR(36) CHARACTER SET ascii NOT NULL,
  role ENUM('teacher', 'student') NOT NULL,
  joined_at DATETIME(6) NOT NULL,
  last_joined_at DATETIME(6) NOT NULL,
  left_at DATETIME(6) NULL,
  reconnect_count INT UNSIGNED NOT NULL DEFAULT 0,
  INDEX session_participants (session_id),
  FOREIGN KEY (session_id) REFERENCES sessions(session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS lessons (
  lesson_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  started_at DATETIME(6) NOT NULL,
  last_paired_at DATETIME(6) NOT NULL,
  ended_at DATETIME(6) NULL,
  active_workspace_id CHAR(36) CHARACTER SET ascii NULL,
  UNIQUE KEY one_active_lesson (active_workspace_id),
  CHECK (active_workspace_id <=> IF(ended_at IS NULL, workspace_id, NULL)),
  INDEX workspace_lessons (workspace_id, started_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS paired_intervals (
  interval_id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lesson_id BIGINT NOT NULL,
  started_at DATETIME(6) NOT NULL,
  ended_at DATETIME(6) NULL,
  active_lesson_id BIGINT NULL,
  UNIQUE KEY one_active_interval (active_lesson_id),
  CHECK (active_lesson_id <=> IF(ended_at IS NULL, lesson_id, NULL)),
  INDEX lesson_intervals (lesson_id, started_at),
  INDEX report_window (started_at),
  FOREIGN KEY (lesson_id) REFERENCES lessons(lesson_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS chat_messages (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  message_id CHAR(36) CHARACTER SET ascii NOT NULL,
  ordinal BIGINT NOT NULL AUTO_INCREMENT,
  session_id CHAR(36) CHARACTER SET ascii NOT NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  body VARCHAR(500) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  anchor_page VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  anchor_question VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  anchor_document CHAR(36) CHARACTER SET ascii NULL,
  PRIMARY KEY (workspace_id, message_id),
  UNIQUE KEY uq_chat_ordinal (ordinal),
  INDEX workspace_history (workspace_id, ordinal),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id),
  FOREIGN KEY (session_id) REFERENCES sessions(session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS responses (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  object_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  payload JSON NOT NULL,
  revision BIGINT NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (workspace_id, object_id),
  INDEX workspace_page (workspace_id, page_id),
  CONSTRAINT fk_response_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS reviews (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  object_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  payload JSON NOT NULL,
  revision BIGINT NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (workspace_id, object_id),
  INDEX workspace_page (workspace_id, page_id),
  CONSTRAINT fk_review_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS annotations (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  object_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  payload JSON NOT NULL,
  revision BIGINT NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (workspace_id, object_id),
  INDEX workspace_page (workspace_id, page_id),
  CONSTRAINT fk_annotation_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notes (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  object_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  payload JSON NOT NULL,
  revision BIGINT NOT NULL,
  deleted BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (workspace_id, object_id),
  INDEX workspace_page (workspace_id, page_id),
  CONSTRAINT fk_note_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS applied_operations (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  operation_id CHAR(36) CHARACTER SET ascii NOT NULL,
  actor_role ENUM('teacher', 'student') NOT NULL,
  fingerprint BINARY(32) NOT NULL,
  workspace_revision BIGINT NOT NULL,
  committed_object JSON NOT NULL,
  applied_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (workspace_id, operation_id),
  INDEX workspace_retention (workspace_id, workspace_revision),
  CONSTRAINT fk_operation_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS exercise_check_events (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  exercise_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  response_version BINARY(32) NOT NULL,
  completed BOOLEAN NOT NULL,
  assisted BOOLEAN NOT NULL,
  correct_count SMALLINT UNSIGNED NOT NULL,
  gradable_count SMALLINT UNSIGNED NOT NULL,
  checked_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (document_id, page_id, exercise_id, response_version),
  KEY check_events_month (document_id, checked_at),
  FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS study_exercise_aids (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  exercise_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (document_id, page_id, exercise_id),
  FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS study_review_cards (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  card_id BINARY(32) NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  rule_note VARCHAR(480) NOT NULL,
  example_en VARCHAR(300) NOT NULL,
  review_step TINYINT UNSIGNED NOT NULL DEFAULT 0,
  due_at DATETIME(6) NOT NULL,
  PRIMARY KEY (document_id, card_id),
  KEY study_cards_due (document_id, due_at),
  FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS study_transfer_events (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  exercise_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  correct BOOLEAN NOT NULL,
  tried_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (document_id, page_id, exercise_id),
  FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS study_lookup_history (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  page_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  control_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  control_kind ENUM('word', 'sentence') CHARACTER SET ascii NOT NULL,
  target_ref VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  open_count SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  audio_replay_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  vi_reveal_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  last_dwell_ms INT UNSIGNED NOT NULL DEFAULT 0,
  first_opened_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  last_opened_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (document_id, page_id, control_id),
  KEY idx_lookup_doc_recent (document_id, last_opened_at),
  CONSTRAINT fk_lookup_history_doc FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS class_recording_sessions (
  session_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  started_at DATETIME(6) NOT NULL,
  last_activity_at DATETIME(6) NOT NULL,
  expires_at DATETIME(6) NOT NULL,
  revoked_at DATETIME(6) NULL,
  KEY recording_history (workspace_id, started_at),
  KEY recording_expiry (expires_at),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS class_recording_segments (
  segment_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  session_id CHAR(36) CHARACTER SET ascii NOT NULL,
  part_number TINYINT UNSIGNED NOT NULL,
  drive_file_id VARCHAR(160) CHARACTER SET ascii NULL,
  upload_ticket TEXT CHARACTER SET ascii NULL,
  created_at DATETIME(6) NOT NULL,
  touched_at DATETIME(6) NOT NULL,
  byte_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  duration_seconds INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(16) CHARACTER SET ascii NOT NULL,
  local_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  journal_closed BOOLEAN NOT NULL DEFAULT FALSE,
  client_seen_at DATETIME(6) NULL,
  published_partial BOOLEAN NOT NULL DEFAULT FALSE,
  replacement_file_id VARCHAR(160) CHARACTER SET ascii NULL,
  replacement_ticket TEXT CHARACTER SET ascii NULL,
  replacement_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY recording_part (session_id, part_number),
  KEY recording_stale (status, touched_at),
  FOREIGN KEY (session_id) REFERENCES class_recording_sessions(session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
