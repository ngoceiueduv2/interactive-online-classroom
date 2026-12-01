ALTER TABLE sessions ADD COLUMN IF NOT EXISTS tracks_paired_time BOOLEAN NOT NULL DEFAULT FALSE;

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
