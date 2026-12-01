CREATE TABLE IF NOT EXISTS students (
  student_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  display_name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspaces (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  student_id CHAR(36) CHARACTER SET ascii NOT NULL,
  teacher_name VARCHAR(100) NOT NULL,
  teacher_capability BINARY(32) NOT NULL UNIQUE,
  student_capability BINARY(32) NOT NULL UNIQUE,
  created_at DATETIME(6) NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(student_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sessions (
  session_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  created_at DATETIME(6) NOT NULL,
  started_at DATETIME(6) NULL,
  ended_at DATETIME(6) NULL,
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
