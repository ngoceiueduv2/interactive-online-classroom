-- Browser backlog bookkeeping for Drive recordings. local_bytes is the size the teacher's
-- browser has durably journaled; byte_count stays the size Drive confirmed. The finalizer
-- publishes a shorter prefix only after client_seen_at is older than the backlog grace.
ALTER TABLE class_recording_segments
  ADD COLUMN IF NOT EXISTS local_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS journal_closed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS client_seen_at DATETIME(6) NULL,
  ADD COLUMN IF NOT EXISTS published_partial BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS replacement_file_id VARCHAR(160) CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS replacement_ticket TEXT CHARACTER SET ascii NULL,
  ADD COLUMN IF NOT EXISTS replacement_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0;
