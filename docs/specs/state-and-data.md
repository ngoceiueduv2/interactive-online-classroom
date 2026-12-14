# Workspace data and persistence (MariaDB)

## Domain model
A lesson version is immutable static content. A workspace belongs to one stable student and continues across days. It can have several assigned documents. A live session is a single meeting of two participants within that workspace. The owner provisions distinct high-entropy teacher and student links. Store hashed capabilities scoped to workspace and role, submit them inside the hub join request, and authorize subsequent commands against the current connection. Strip invite fragments from the visible URL and avoid logging them. Display names label the provisioned seats. The share reservation lives only in active room state.

## Proposed tables (names may map to existing schema after inspection)
Use explicit versioned SQL migrations or existing vetted ORM; agents must inspect host schema and provider before committing migration. UTC timestamps with microsecond precision if supported, unique IDs generated server-side or validated UUIDs, utf8mb4, InnoDB, indexes and FK constraints. Don't execute on production.

| Entity | Fields / keys |
|---|---|
| lesson_versions | lesson_id and version PK; title, SHA-256 of manifest and ordered page metadata |
| students | student_id PK, display_name; don't require sensitive identifiers |
| workspaces | workspace_id PK; student_id FK; optional lesson_id/version FK when lessons are introduced; teacher/student capability digests, teacher display name, state_revision; last_focus_page, created_at, updated_at; unique logical assignment or explicit separate attempt workspace |
| workspace_documents | document_id PK; workspace_id FK; unique lesson ID/version within a classroom; revision for committed learning objects |
| sessions | session_id PK; workspace_id FK; created_at, started_at (both seats joined), ended_at, close_reason; one active session/room at a time |
| participation | participant_id PK; session_id, role, display_name, joined_at, last_seen_at, left_at, disconnect_reason; separate participation for reconnect if needed |
| lessons and paired_intervals | Attendance ID per workspace and durable overlapping intervals, independent of room transport sessions and document versions |
| responses | (workspace_id, field_id) PK; value JSON, response_revision, updated_at, actor; latest student's committed answer; check kind/options from lesson metadata |
| reviews | (workspace_id, question_id) PK; status, comment, reviewer, revision, updated_at; independent from response |
| annotations | (workspace_id, annotation_id) PK; page_id, field_id optional, author_role, kind, geometry JSON, style JSON, revision, deleted_at tombstone optional |
| notes | (workspace_id, note_id) PK; page_id/question_id optional, region optional, author_role, body plain text, revision, timestamps |
| chat_messages | (workspace_id, message_id) PK; global ordinal for ordered pages, session_id, author_role, body plain text, created_at (server). G3 adds optional PDF context. |
| applied_operations | (workspace_id, operation_id) PK; actor_role, resulting_revision, applied_at; bounded retention long enough for outbox retry; retain state/object revision guards so expired op IDs cannot duplicate irreversible effects |
| exercise_check_events | Document, page, exercise and digest of answer revisions. The first saved solo check for that digest stores completion, item counts, assistance flag and timestamp. |
| study_exercise_aids | Document, page and exercise. Marks that this workspace used help for the exercise before a subsequent check. |
| study_transfer_events | Document, page and exercise. First result on the authored transfer question, independent from the scored exercise. |
| study_review_cards | Document and content-derived card ID. Student-saved note, example, review step and next due time. |

All 22 tables are defined in [001_initial_schema.sql](../../deploy/migrations/001_initial_schema.sql):

- **Accounts & Workspaces**: Admin password hashes (`accounts`), participant profiles (`students`, `accounts`), workspace links (`workspaces`) with SHA-256 admission digests and recoverable invite copies, optional labels, `link_enabled`, `tutor_mode` and `cloud_recording_enabled`.
- **Documents & Learning State**: `lesson_versions` and `workspace_documents` separate each pinned book edition and revision sequence. Learning tables (`responses`, `reviews`, `annotations`, `notes`, `applied_operations`) reference `workspace_documents(document_id)` via their `workspace_id` column. A write locks its document row, saves the object and operation receipt together, and ACKs after commit. Receipts stay for at least seven days and the latest 4,096 revisions. Draft vs persisted: student local draft can be broadcast ephemerally; persisted answers update latest value and revision only after validation/commit. Teacher feedback never overwrites response.
- **Chat & Anchors**: `chat_messages` stores messages with retry key `message_id` and optional `(anchor_document, anchor_page, anchor_question)`. The tab keeps up to ten queued messages in session storage and sends them in order when the connection returns.
- **Solo Study & Reading Lookup**: `exercise_check_events`, `study_exercise_aids`, `study_review_cards`, `study_transfer_events` and `study_lookup_history` track solo-study progress, Tutor unlock checks and per-word/sentence lookup counts.
- **Google Drive Recordings**: `class_recording_sessions` and `class_recording_segments` store Drive upload sessions, `byte_count` (Drive-confirmed), `local_bytes`, `journal_closed`, `client_seen_at`, `published_partial` and `replacement_*` columns for full-copy replacement after partial publish.

## Durable writes and concurrency
- Each mutation: stable operationId UUID, workspace and session capability (server derives role), object ID, expected object revision for edits/deletes, schemaVersion, typed payload. One transaction validates scope/current pinned metadata/ownership/limits, detects duplicate, updates relevant entity, increments workspace revision, writes dedupe record, commits. ACK returns committed revision; broadcast only after commit. Retries return same result; stale conflict returns authoritative object and explicit retry/merge UI rather than silent overwrite.
- Treat server revision as canonical monotonic order, not wall clock. Do not assume SignalR delivers exactly once. Snapshot includes workspace revision and known objects; if gap/overflow/restart, rehydrate from snapshot. Capture object revisions for concurrency.
- Client optimistic updates immediate, persist pending operations in IndexedDB prior to submission; coalesce drafts, autosave ~500–1000 ms or blur/navigation (IME-safe), commit choices immediately and strokes at pointer up. If reload/offline, restore outbox and reconcile pending IDs with current snapshot. Never mark 'saved' until server ACK. Conflicts retain local draft for explicit recovery, especially failed text edits.
- Ephemeral cursor, presence, partial stroke previews, focus and camera/recording status do not write DB per message. Lifecycle history/presence uses heartbeat with expiry and server timestamps; abrupt disconnect left_at approximate. Recording indicator not a durable file event and no upload. Store coarse operational direct/relay/reconnect duration if enabled, no payloads/IPs/SDP.
- Limit payload size (default 16 KiB command; bounded final vector stroke chunking if > limit, documented in protocol); enforce max text lengths and field IDs, bounds, content version, role ownership. HTML escape user content, no arbitrary HTML or script. Parameterized DB queries. No raw answer/chat contents in logs.
- Index workspace/page on annotations; workspace/time on messages; student/version on workspaces; session_id on participation. Load only selected workspace and needed page state; paginate history if large. Do not use a DB row for each cursor position. Backups and restore verification required prior to deployment. Keep historical lesson versions immutable; migration between versions explicitly mapped by field/page IDs (not by page number alone), not MVP.

## Acceptance
Integration test against actual supported MariaDB version in disposable DB: two workspaces on same lesson isolated; duplicate retry; stale edit; failed transaction; student cannot overwrite teacher review and vice versa; field invalid choice/value rejected; 2-person session admission; app restart and next-day resume preserves data; migration up & rollback/restore plan. Verify no writes to production and no media file in DB.
