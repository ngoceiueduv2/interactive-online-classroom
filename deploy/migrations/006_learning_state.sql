CREATE TABLE IF NOT EXISTS lesson_versions (
  lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  metadata_hash BINARY(32) NOT NULL,
  PRIMARY KEY (lesson_id, version),
  CHECK (version > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN IF NOT EXISTS lesson_version INT NULL,
  ADD COLUMN IF NOT EXISTS state_revision BIGINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT fk_workspace_lesson
    FOREIGN KEY IF NOT EXISTS (lesson_id, lesson_version) REFERENCES lesson_versions(lesson_id, version);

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
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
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
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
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
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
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
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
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
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
