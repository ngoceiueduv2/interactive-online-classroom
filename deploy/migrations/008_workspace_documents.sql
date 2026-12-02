CREATE TABLE IF NOT EXISTS workspace_documents (
  document_id CHAR(36) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  workspace_id CHAR(36) CHARACTER SET ascii NOT NULL,
  lesson_id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  lesson_version INT NOT NULL,
  state_revision BIGINT NOT NULL DEFAULT 1,
  UNIQUE KEY workspace_lesson (workspace_id, lesson_id, lesson_version),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(workspace_id),
  FOREIGN KEY (lesson_id, lesson_version) REFERENCES lesson_versions(lesson_id, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO workspace_documents (document_id, workspace_id, lesson_id, lesson_version, state_revision)
SELECT workspace_id, workspace_id, lesson_id, lesson_version, state_revision FROM workspaces WHERE lesson_id IS NOT NULL
ON DUPLICATE KEY UPDATE document_id = workspace_documents.document_id;

ALTER TABLE responses DROP FOREIGN KEY IF EXISTS responses_ibfk_1,
  ADD CONSTRAINT fk_response_document FOREIGN KEY IF NOT EXISTS (workspace_id) REFERENCES workspace_documents(document_id);
ALTER TABLE reviews DROP FOREIGN KEY IF EXISTS reviews_ibfk_1,
  ADD CONSTRAINT fk_review_document FOREIGN KEY IF NOT EXISTS (workspace_id) REFERENCES workspace_documents(document_id);
ALTER TABLE annotations DROP FOREIGN KEY IF EXISTS annotations_ibfk_1,
  ADD CONSTRAINT fk_annotation_document FOREIGN KEY IF NOT EXISTS (workspace_id) REFERENCES workspace_documents(document_id);
ALTER TABLE notes DROP FOREIGN KEY IF EXISTS notes_ibfk_1,
  ADD CONSTRAINT fk_note_document FOREIGN KEY IF NOT EXISTS (workspace_id) REFERENCES workspace_documents(document_id);
ALTER TABLE applied_operations DROP FOREIGN KEY IF EXISTS applied_operations_ibfk_1,
  ADD CONSTRAINT fk_operation_document FOREIGN KEY IF NOT EXISTS (workspace_id) REFERENCES workspace_documents(document_id);

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS anchor_document CHAR(36) CHARACTER SET ascii NULL;
UPDATE chat_messages m JOIN workspace_documents d ON m.workspace_id = d.document_id
SET m.anchor_document = d.document_id WHERE m.anchor_page IS NOT NULL AND m.anchor_document IS NULL;
