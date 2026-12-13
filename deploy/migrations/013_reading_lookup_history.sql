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
