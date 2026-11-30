# Workspace data and persistence (MariaDB)

## Domain model
A lesson version is immutable static content. A workspace belongs to one stable student and one lesson version, continues across days; a live session is a single meeting of two participants inside it. Initial approach: owner/teacher creates a workspace with minimal high-entropy invite capabilities (teacher and student distinct), no public registration or account UI. Store hashed capabilities, scope to workspace/role, exchange for short-lived session authorization; avoid putting tokens in logs or requests to third parties. User-facing display name is self-declared, not identity proof. Implement only what is necessary for isolation. Do not allow entry from guessed display names. Do not persist camera/audio or recording state file path.

## Proposed tables (names may map to existing schema after inspection)
Use explicit versioned SQL migrations or existing vetted ORM; agents must inspect host schema and provider before committing migration. UTC timestamps with microsecond precision if supported, unique IDs generated server-side or validated UUIDs, utf8mb4, InnoDB, indexes and FK constraints. Don't execute on production.

| Entity | Fields / keys |
|---|---|
| lessons | lesson_id, version PK; title, manifest_path, manifest_hash, created_at |
| students | student_id PK, display_name; don't require sensitive identifiers |
| workspaces | workspace_id PK; student_id, lesson_id/version FK; teacher/student capability digests, state_revision; last_focus_page, created_at, updated_at; unique logical assignment or explicit separate attempt workspace |
| sessions | session_id PK; workspace_id FK; created_at, started_at (both seats joined), ended_at, close_reason; one active session/room at a time |
| participation | participant_id PK; session_id, role, display_name, joined_at, last_seen_at, left_at, disconnect_reason; separate participation for reconnect if needed |
| responses | (workspace_id, field_id) PK; value JSON, response_revision, updated_at, actor; latest student's committed answer; check kind/options from lesson metadata |
| reviews | (workspace_id, question_id) PK; status, comment, reviewer, revision, updated_at; independent from response |
| annotations | (workspace_id, annotation_id) PK; page_id, field_id optional, author_role, kind, geometry JSON, style JSON, revision, deleted_at tombstone optional |
| notes | (workspace_id, note_id) PK; page_id/question_id optional, region optional, author_role, body plain text, revision, timestamps |
| messages | (workspace_id, message_id) PK; session_id optional, author_role, body plain text, created_at (server), revision |
| applied_operations | (workspace_id, operation_id) PK; actor_role, resulting_revision, applied_at; bounded retention long enough for outbox retry; retain state/object revision guards so expired op IDs cannot duplicate irreversible effects |

Defer detailed schema until ILW-003; no separate recording database or full event sourcing. Draft vs persisted: student local draft can be broadcast ephemerally, teacher sees label; persisted answers update latest value and revision only after validation/commit. Persist completed vector strokes rather than frame captures or every pointer movement. Teacher feedback never overwrites response. Chat/notes shared per workspace, authored by both; no private notes MVP.

## Durable writes and concurrency
- Each mutation: stable operationId UUID, workspace and session capability (server derives role), object ID, expected object revision for edits/deletes, schemaVersion, typed payload. One transaction validates scope/current pinned metadata/ownership/limits, detects duplicate, updates relevant entity, increments workspace revision, writes dedupe record, commits. ACK returns committed revision; broadcast only after commit. Retries return same result; stale conflict returns authoritative object and explicit retry/merge UI rather than silent overwrite.
- Treat server revision as canonical monotonic order, not wall clock. Do not assume SignalR delivers exactly once. Snapshot includes workspace revision and known objects; if gap/overflow/restart, rehydrate from snapshot. Capture object revisions for concurrency.
- Client optimistic updates immediate, persist pending operations in IndexedDB prior to submission; coalesce drafts, autosave ~500–1000 ms or blur/navigation (IME-safe), commit choices immediately and strokes at pointer up. If reload/offline, restore outbox and reconcile pending IDs with current snapshot. Never mark 'saved' until server ACK. Conflicts retain local draft for explicit recovery, especially failed text edits.
- Ephemeral cursor, presence, partial stroke previews, focus and camera/recording status do not write DB per message. Lifecycle history/presence uses heartbeat with expiry and server timestamps; abrupt disconnect left_at approximate. Recording indicator not a durable file event and no upload. Store coarse operational direct/relay/reconnect duration if enabled, no payloads/IPs/SDP.
- Limit payload size (default 16 KiB command; bounded final vector stroke chunking if > limit, documented in protocol); enforce max text lengths and field IDs, bounds, content version, role ownership. HTML escape user content, no arbitrary HTML or script. Parameterized DB queries. No raw answer/chat contents in logs.
- Index workspace/page on annotations; workspace/time on messages; student/version on workspaces; session_id on participation. Load only selected workspace and needed page state; paginate history if large. Do not use a DB row for each cursor position. Backups and restore verification required prior to deployment. Keep historical lesson versions immutable; migration between versions explicitly mapped by field/page IDs (not by page number alone), not MVP.

## Acceptance
Integration test against actual supported MariaDB version in disposable DB: two workspaces on same lesson isolated; duplicate retry; stale edit; failed transaction; student cannot overwrite teacher review and vice versa; field invalid choice/value rejected; 2-person session admission; app restart and next-day resume preserves data; migration up & rollback/restore plan. Verify no writes to production and no media file in DB.
