ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tutor_mode VARCHAR(12) CHARACTER SET ascii NOT NULL DEFAULT 'authored';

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
