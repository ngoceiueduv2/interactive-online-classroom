# Workspace data and persistence (MariaDB)

## Domain model
A lesson version is immutable static content. A workspace belongs to one stable student and optionally a pinned lesson version, and continues across days. A live session is a single meeting of two participants within it. G1 persists student, workspace, session and participation in MariaDB; G2 adds lesson assignment and learning tables. The owner provisions distinct high-entropy teacher and student links. Store hashed capabilities scoped to workspace and role, submit them inside the hub join request, and authorize subsequent commands against the current connection. Strip invite fragments from the visible URL and avoid logging them. Display names label the provisioned seats. The share reservation lives only in active room state.

## Proposed tables (names may map to existing schema after inspection)
Use explicit versioned SQL migrations or existing vetted ORM; agents must inspect host schema and provider before committing migration. UTC timestamps with microsecond precision if supported, unique IDs generated server-side or validated UUIDs, utf8mb4, InnoDB, indexes and FK constraints. Don't execute on production.

| Entity | Fields / keys |
|---|---|
| lesson_versions | lesson_id and version PK; title, SHA-256 of manifest and ordered page metadata |
| students | student_id PK, display_name; don't require sensitive identifiers |
| workspaces | workspace_id PK; student_id FK; optional lesson_id/version FK when lessons are introduced; teacher/student capability digests, teacher display name, state_revision; last_focus_page, created_at, updated_at; unique logical assignment or explicit separate attempt workspace |
| sessions | session_id PK; workspace_id FK; created_at, started_at (both seats joined), ended_at, close_reason; one active session/room at a time |
| participation | participant_id PK; session_id, role, display_name, joined_at, last_seen_at, left_at, disconnect_reason; separate participation for reconnect if needed |
| lessons and paired_intervals | Attendance ID per workspace and durable overlapping intervals, independent of room transport sessions and document versions |
| responses | (workspace_id, field_id) PK; value JSON, response_revision, updated_at, actor; latest student's committed answer; check kind/options from lesson metadata |
| reviews | (workspace_id, question_id) PK; status, comment, reviewer, revision, updated_at; independent from response |
| annotations | (workspace_id, annotation_id) PK; page_id, field_id optional, author_role, kind, geometry JSON, style JSON, revision, deleted_at tombstone optional |
| notes | (workspace_id, note_id) PK; page_id/question_id optional, region optional, author_role, body plain text, revision, timestamps |
| chat_messages | (workspace_id, message_id) PK; global ordinal for ordered pages, session_id, author_role, body plain text, created_at (server). G3 adds optional PDF context. |
| applied_operations | (workspace_id, operation_id) PK; actor_role, resulting_revision, applied_at; bounded retention long enough for outbox retry; retain state/object revision guards so expired op IDs cannot duplicate irreversible effects |

The first room schema is in [migration 001](../deploy/migrations/001_classroom.sql). [Migration 002](../deploy/migrations/002_accounts.sql) adds admin authentication, participant profiles, a teacher-to-workspace association and protected invite copies. A student profile references its stable student row, so multiple workspaces can use the same identity. The DB retains legacy invitation digests for admission. Legacy rows lack recoverable copies and the admin list displays those links as unavailable.

ILW-003 adds the learning schema. Draft vs persisted: student local draft can be broadcast ephemerally, teacher sees label; persisted answers update latest value and revision only after validation/commit. Persist completed vector strokes rather than frame captures or every pointer movement. Teacher feedback never overwrites response. Chat/notes shared per workspace, authored by both; no private notes MVP.

[Migration 006](../deploy/migrations/006_learning_state.sql) preserves existing rooms with no assignment. Pinning a version verifies the manifest and its page metadata, advances the workspace revision and preserves its two invitations. The first assignment is immutable for that workspace. Responses, reviews, annotations and notes are separate tables. A deleted object retains a tombstone and its revision. A workspace write locks its own row and stores the object and operation receipt in one transaction. Receipts stay for at least seven days and the latest 4,096 revisions.

[Migration 003](../deploy/migrations/003_chat.sql) stores first-release chat. [Migration 007](../deploy/migrations/007_chat_anchors.sql) adds nullable page and question IDs, preserving existing messages. The workspace's immutable PDF version supplies the content identity. The message ID acts as the retry key and an insertion commits before the hub sends an ACK. The current tab keeps one pending chat message, including its original anchor, in session storage until it is committed.

## Durable writes and concurrency
- Each mutation: stable operationId UUID, workspace and session capability (server derives role), object ID, expected object revision for edits/deletes, schemaVersion, typed payload. One transaction validates scope/current pinned metadata/ownership/limits, detects duplicate, updates relevant entity, increments workspace revision, writes dedupe record, commits. ACK returns committed revision; broadcast only after commit. Retries return same result; stale conflict returns authoritative object and explicit retry/merge UI rather than silent overwrite.
- Treat server revision as canonical monotonic order, not wall clock. Do not assume SignalR delivers exactly once. Snapshot includes workspace revision and known objects; if gap/overflow/restart, rehydrate from snapshot. Capture object revisions for concurrency.
- Client optimistic updates immediate, persist pending operations in IndexedDB prior to submission; coalesce drafts, autosave ~500–1000 ms or blur/navigation (IME-safe), commit choices immediately and strokes at pointer up. If reload/offline, restore outbox and reconcile pending IDs with current snapshot. Never mark 'saved' until server ACK. Conflicts retain local draft for explicit recovery, especially failed text edits.
- Ephemeral cursor, presence, partial stroke previews, focus and camera/recording status do not write DB per message. Lifecycle history/presence uses heartbeat with expiry and server timestamps; abrupt disconnect left_at approximate. Recording indicator not a durable file event and no upload. Store coarse operational direct/relay/reconnect duration if enabled, no payloads/IPs/SDP.
- Limit payload size (default 16 KiB command; bounded final vector stroke chunking if > limit, documented in protocol); enforce max text lengths and field IDs, bounds, content version, role ownership. HTML escape user content, no arbitrary HTML or script. Parameterized DB queries. No raw answer/chat contents in logs.
- Index workspace/page on annotations; workspace/time on messages; student/version on workspaces; session_id on participation. Load only selected workspace and needed page state; paginate history if large. Do not use a DB row for each cursor position. Backups and restore verification required prior to deployment. Keep historical lesson versions immutable; migration between versions explicitly mapped by field/page IDs (not by page number alone), not MVP.

## Acceptance
Integration test against actual supported MariaDB version in disposable DB: two workspaces on same lesson isolated; duplicate retry; stale edit; failed transaction; student cannot overwrite teacher review and vice versa; field invalid choice/value rejected; 2-person session admission; app restart and next-day resume preserves data; migration up & rollback/restore plan. Verify no writes to production and no media file in DB.
