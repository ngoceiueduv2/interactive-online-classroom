CREATE TABLE IF NOT EXISTS chat_messages (
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  message_id CHAR(36) CHARACTER SET ascii NOT NULL,
  ordinal BIGINT NOT NULL AUTO_INCREMENT,
  session_id CHAR(36) CHARACTER SET ascii NOT NULL,
  author_role ENUM('teacher', 'student') NOT NULL,
  body VARCHAR(500) NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT UTC_TIMESTAMP(6),
  PRIMARY KEY (workspace_id, message_id),
  UNIQUE KEY uq_chat_ordinal (ordinal),
  INDEX workspace_history (workspace_id, ordinal),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id),
  FOREIGN KEY (session_id) REFERENCES sessions(session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
