-- Canonical schema extension for Scripted Adaptive Pedagogy (Gate SAP-2)
-- Numbered 011 after deploy/migrations/010_cloud_recordings.sql
-- Concurrency rule: execute writes under IsolationLevel.ReadCommitted after locking
--   SELECT student_id FROM students WHERE student_id = @studentId FOR UPDATE;
-- to serialize multi-tab learner updates in < 2ms with zero InnoDB Gap-Lock Deadlock (1213).

CREATE TABLE IF NOT EXISTS student_lexical_memory (
  student_id CHAR(36) CHARACTER SET ascii NOT NULL,
  lemma VARCHAR(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  cue_vi VARCHAR(160) CHARACTER SET utf8mb4 NOT NULL DEFAULT '',
  first_lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  first_unit_code VARCHAR(16) CHARACTER SET ascii NOT NULL,
  last_unit_code VARCHAR(16) CHARACTER SET ascii NOT NULL,
  total_clicks SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  window_clicks TINYINT UNSIGNED NOT NULL DEFAULT 1,
  discovery_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  discovery_hits SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  mastery_level TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0: New, 1: Familiarizing, 2: Receptive Recall, 3: Active Production',
  review_streak TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Consecutive cross-session due recall hits (caps interval at 90d)',
  last_rescue_unit VARCHAR(16) CHARACTER SET ascii NULL,
  teacher_pinned BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'Teacher 1-1 pin (+100 WarmupScore on next solo session)',
  last_production_en VARCHAR(280) CHARACTER SET utf8mb4 NULL,
  last_production_status ENUM('verified', 'pending_teacher') CHARACTER SET ascii NULL,
  last_clicked_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  next_review_at DATETIME(6) NOT NULL,
  updated_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6) ON UPDATE UTC_TIMESTAMP(6),
  PRIMARY KEY (student_id, lemma),
  KEY idx_lexical_due (student_id, teacher_pinned, next_review_at),
  CONSTRAINT fk_lexical_memory_student FOREIGN KEY (student_id) REFERENCES students(student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS student_skill_profile (
  student_id CHAR(36) CHARACTER SET ascii NOT NULL,
  skill_type VARCHAR(32) CHARACTER SET ascii NOT NULL COMMENT 'GIST, DETAIL_PARAPHRASE, INFERENCE, REFERENCE_PRONOUN, VOCAB_IN_CONTEXT, PURPOSE',
  attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  correct_first_try SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  trap_hits SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  remediation_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'AI-2 parallel drill attempts (kept separate from book IRT)',
  remediation_hits SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  recent_trap_types VARCHAR(160) CHARACTER SET ascii NOT NULL DEFAULT '[]' CHECK (JSON_VALID(recent_trap_types)),
  updated_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6) ON UPDATE UTC_TIMESTAMP(6),
  PRIMARY KEY (student_id, skill_type),
  CONSTRAINT fk_skill_profile_student FOREIGN KEY (student_id) REFERENCES students(student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS student_question_first_attempts (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  question_id VARCHAR(32) CHARACTER SET ascii NOT NULL,
  first_outcome ENUM('correct', 'incorrect', 'aided') CHARACTER SET ascii NOT NULL,
  first_choice VARCHAR(16) CHARACTER SET ascii NULL,
  first_trap_type VARCHAR(32) CHARACTER SET ascii NULL,
  recorded_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (document_id, question_id),
  CONSTRAINT fk_q_first_attempt_doc FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS student_pedagogy_ops (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL,
  operation_id CHAR(36) CHARACTER SET ascii NOT NULL,
  actor_role ENUM('student', 'teacher') CHARACTER SET ascii NOT NULL DEFAULT 'student',
  fingerprint BINARY(32) NOT NULL,
  response_json VARCHAR(512) CHARACTER SET utf8mb4 NOT NULL,
  applied_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (document_id, operation_id),
  KEY idx_pedagogy_ops_prune (applied_at),
  CONSTRAINT fk_pedagogy_ops_doc FOREIGN KEY (document_id) REFERENCES workspace_documents(document_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
