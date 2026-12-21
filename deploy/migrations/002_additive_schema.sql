-- Additive migration for databases created by any earlier ILW schema version.
-- Safe to run repeatedly; existing tables, columns, constraints and data are preserved.

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS teacher_account_id CHAR(36) CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS teacher_invite_protected TEXT CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS student_invite_protected TEXT CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS label VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS link_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN IF NOT EXISTS lesson_version INT NULL,
  ADD COLUMN IF NOT EXISTS state_revision BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tutor_mode VARCHAR(12) CHARACTER SET ascii NOT NULL DEFAULT 'authored',
  ADD COLUMN IF NOT EXISTS cloud_recording_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT fk_workspaces_teacher_account
    FOREIGN KEY IF NOT EXISTS (teacher_account_id) REFERENCES accounts(account_id),
  ADD CONSTRAINT fk_workspace_lesson
    FOREIGN KEY IF NOT EXISTS (lesson_id, lesson_version) REFERENCES lesson_versions(lesson_id, version);

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS tracks_paired_time BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE chat_messages
  ADD COLUMN IF NOT EXISTS anchor_page VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN IF NOT EXISTS anchor_question VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN IF NOT EXISTS anchor_document CHAR(36) CHARACTER SET ascii NULL;

INSERT INTO workspace_documents
  (document_id, workspace_id, lesson_id, lesson_version, state_revision)
SELECT workspace_id, workspace_id, lesson_id, lesson_version, state_revision
FROM workspaces
WHERE lesson_id IS NOT NULL
ON DUPLICATE KEY UPDATE document_id = workspace_documents.document_id;

UPDATE chat_messages m
JOIN workspace_documents d ON m.workspace_id = d.document_id
SET m.anchor_document = d.document_id
WHERE m.anchor_page IS NOT NULL
  AND m.anchor_document IS NULL;

SET @constraint_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'responses'
    AND CONSTRAINT_NAME = 'fk_response_document'
);
SET @constraint_sql = IF(
  @constraint_exists = 0,
  'ALTER TABLE responses DROP FOREIGN KEY IF EXISTS responses_ibfk_1, ADD CONSTRAINT fk_response_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)',
  'DO 0'
);
PREPARE migration_constraint FROM @constraint_sql;
EXECUTE migration_constraint;
DEALLOCATE PREPARE migration_constraint;

SET @constraint_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'reviews'
    AND CONSTRAINT_NAME = 'fk_review_document'
);
SET @constraint_sql = IF(
  @constraint_exists = 0,
  'ALTER TABLE reviews DROP FOREIGN KEY IF EXISTS reviews_ibfk_1, ADD CONSTRAINT fk_review_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)',
  'DO 0'
);
PREPARE migration_constraint FROM @constraint_sql;
EXECUTE migration_constraint;
DEALLOCATE PREPARE migration_constraint;

SET @constraint_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'annotations'
    AND CONSTRAINT_NAME = 'fk_annotation_document'
);
SET @constraint_sql = IF(
  @constraint_exists = 0,
  'ALTER TABLE annotations DROP FOREIGN KEY IF EXISTS annotations_ibfk_1, ADD CONSTRAINT fk_annotation_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)',
  'DO 0'
);
PREPARE migration_constraint FROM @constraint_sql;
EXECUTE migration_constraint;
DEALLOCATE PREPARE migration_constraint;

SET @constraint_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'notes'
    AND CONSTRAINT_NAME = 'fk_note_document'
);
SET @constraint_sql = IF(
  @constraint_exists = 0,
  'ALTER TABLE notes DROP FOREIGN KEY IF EXISTS notes_ibfk_1, ADD CONSTRAINT fk_note_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)',
  'DO 0'
);
PREPARE migration_constraint FROM @constraint_sql;
EXECUTE migration_constraint;
DEALLOCATE PREPARE migration_constraint;

SET @constraint_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'applied_operations'
    AND CONSTRAINT_NAME = 'fk_operation_document'
);
SET @constraint_sql = IF(
  @constraint_exists = 0,
  'ALTER TABLE applied_operations DROP FOREIGN KEY IF EXISTS applied_operations_ibfk_1, ADD CONSTRAINT fk_operation_document FOREIGN KEY (workspace_id) REFERENCES workspace_documents(document_id)',
  'DO 0'
);
PREPARE migration_constraint FROM @constraint_sql;
EXECUTE migration_constraint;
DEALLOCATE PREPARE migration_constraint;

ALTER TABLE class_recording_segments
  ADD COLUMN IF NOT EXISTS local_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS journal_closed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS client_seen_at DATETIME(6) NULL,
  ADD COLUMN IF NOT EXISTS published_partial BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS replacement_file_id VARCHAR(160) CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS replacement_ticket TEXT CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS replacement_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0;
