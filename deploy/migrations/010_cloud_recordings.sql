ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS cloud_recording_enabled BOOLEAN NOT NULL DEFAULT FALSE;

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
  UNIQUE KEY recording_part (session_id, part_number),
  KEY recording_stale (status, touched_at),
  FOREIGN KEY (session_id) REFERENCES class_recording_sessions(session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
