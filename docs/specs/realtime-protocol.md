# API + real-time contract

Same-origin HTTPS API and WSS SignalR hub (/hubs/classroom), versioned typed envelopes. Proposed surface is normative behavior, exact route naming may be refined with tests and OpenAPI in ILW-001/003. No untyped arbitrary user-supplied method dispatch. All access scoped by workspace capability/session authorization; server derives authoritative role and membership, never trusts role/client display name for authorization.

## HTTP
- POST /api/v1/login, GET /api/v1/session, POST /api/v1/logout — admin authentication with a same-origin HttpOnly session cookie.
- GET /api/v1/accounts, POST /api/v1/accounts — admin-only participant list and creation. Accept username, display name and teacher or student role. Participant profiles have no passwords.
- GET /api/v1/workspaces?page=1&search={query}&status={enabled|disabled} — admin-only paginated classroom mappings including two role links, optional name and availability. Legacy rows may have null links.
- POST /api/v1/workspaces — admin creates a distinct workspace from teacher and student profile IDs and an optional class name, and receives two scoped links. Multiple workspaces may use the same pair. Invite tokens are returned in URL fragments.
- PATCH /api/v1/workspaces/{id}/links with `{"enabled":false}` — admin sets the admission state of both links on that class. Active seat connections continue. Admission and rejoin recheck enabled status. History and invite tokens remain available to admin.
- PUT /api/v1/workspaces/{id}/lesson — admin pins a validated `lessonId` and `version`. Assigning the same version again succeeds. A different assignment to an already pinned workspace returns 409.
- GET /api/v1/workspaces/{id}/snapshot?page={pageId}&after={cursor} — enabled room invitation in the Bearer header, scoped to that workspace. Returns the pinned lesson, canonical revision and up to 100 live objects for the selected page, including workspace-wide notes. An omitted page selects the first page. Fetch `nextAfter` if present and use the latest revision to reconcile changes. Chat keeps its separate history method.
- GET /api/v1/workspaces/{id}/history?page=1 — admin-only lesson history for a stable classroom, with overlapping attendance duration.
- GET /api/v1/workspaces/{id}/chat?before={ordinal} — admin-only chat history for that classroom, with the same 50-message pagination as chat in the room.
- GET /api/v1/reports/monthly?month=YYYY-MM and /api/v1/reports/monthly.csv?month=YYYY-MM — admin-only preview and CSV using the UTC+7 school calendar. Each class gets one row. A lesson is counted once in each month in which it has actual overlap. Its duration is clipped to the selected month. The CSV excludes legacy unknown durations, chat and invitations.
- Hub `IceServers()` — configured STUN URLs and short-lived coturn credentials for a joined seat. The client never sees the TURN shared secret.
- GET /health/live, /health/ready — no sensitive detail. Static lesson URLs versioned immutable.

## Session flow
`Join(capability, reconnectKey, retainedMediaEpoch?)` returns authoritative role, display names and room state. Atomically admit one connection per role. Once SignalR observes a disconnect, any client with that role's link can join the empty seat immediately. The same reconnect key may also take over its seat while the server still holds the stale connection (for example after a Wi-Fi to 4G switch); the replaced connection receives `SeatReplaced` and stops. Another key still receives the busy answer. For 25 seconds the same reconnect key can resume the old seat state if nobody has taken the seat. `Join.state` and `RoomChanged` expose `studentReserved` while a disconnected student seat is within that grace. A client that resumes with a healthy peer on the same media epoch can preserve audio. A client with a fresh key starts a new media epoch. Explicit leave clears the old seat state immediately. Scope negotiation to the current media epoch so old offers or candidates cannot reach a new peer. The teacher initiates negotiation and the student answers. Within an epoch, `SendSignal(epoch, "restart", {})` from the student asks the teacher to re-offer with an ICE restart.

Paired lesson IDs are separate from media sessions. A lesson starts on the first overlap. A gap of up to three minutes resumes the same lesson with a new attendance interval. Two explicit leaves end it at the last overlap. The server checkpoints overlap every 12 seconds for recovery after process loss. If a network path silently drops, overlap closes when SignalR observes the disconnect, subject to its 20-second timeout and check cadence. Legacy sessions remain visible with unavailable paired duration.

### Screen sharing

The browser opens its capture picker from a user gesture. The classroom accepts only a monitor video track and stops tracks from other types of sources. After validating the capture, invoke `AcquireShare(mediaEpoch)`; the server atomically returns one opaque reservation ID (or null if occupied) and publishes `RoomChanged` with the share owner. A denied client stops its captured tracks. The winner attaches the screen to its existing video sender. The mic sender is independent. After stopping the track, the winner invokes `ReleaseShare(reservationId)`, which is idempotent and only applies to the current holder. An explicit departure, an expired seat or a new media epoch clears the reservation; a signaling reconnect within the seat grace keeps it. Ignore delayed releases that name a prior reservation.

### Local recording status

`Join.state` and `RoomChanged` declare `independentRecording: true` when supported. A client paired with an older server leaves Record unavailable and shows the version mismatch before opening browser dialogs. The client publishes `StartRecording(id)` after local recording starts. `RoomChanged.recordings` carries one active ID per recording role. A repeated start with the same ID is harmless. The server derives the role from admission and accepts `EndRecording(id)` for the caller's current ID. A departure clears that seat's status. A recorder keeps its local capture and file open when signaling drops and republishes the same recording ID after admission succeeds again. File data and the destination stay on that device.

`Join.state` and `RoomChanged` carry `cloudRecordingEnabled` for the workspace. The server saves a recording change before broadcasting it. A teacher in an already-open room can use the updated screen picker control without reconnecting. Chrome requests a new gesture if the current browser session has no capture stream.

Drive recording uses `/api/v1/recordings` with the teacher link as bearer token. `POST /segments/start` returns the resumable upload ticket. `POST /segments/{id}/progress` and `POST /segments/{id}/close` (also as `sendBeacon` with the token in the body) carry `{ bytes, seconds, localBytes, closed }`: Drive-confirmed bytes, journal seconds, bytes durably journaled on the device and whether the journal is closed. They answer `204`, or `409 { status: "ready" | "finalizing" }` when the file no longer accepts progress. `GET /segments/{id}/checkpoint` reads Drive's offset through the server. `POST /segments/{id}/complete` publishes after Drive confirms the exact size. For a file published as a shorter prefix, `POST /segments/{id}/replace`, `GET /segments/{id}/replace/checkpoint` and `POST /segments/{id}/replace/complete` upload the complete journal into a new Drive file that replaces the prefix. History parts include `localBytes` and `partial`.

When Drive permits teacher activation, an admitted teacher can call `EnableTeacherRecording` after Chrome grants a monitor. The hub takes the classroom from the current connection and persists the same workspace setting used by the admin control. It rejects the student seat and a workspace with suspended links.

### Solo-study hints

`Join.state` and `RoomChanged` expose `teacherReserved` while the teacher is connected or has a reconnect reservation. `ReadStudyHint(documentId, pageId, exerciseId)` uses the admitted student connection and resolves the document in that workspace. The hub checks the teacher seat before and after reading the authored hint. The client closes the hint on a room or connection change and discards a response to a replaced request. A server without `teacherReserved` leaves the hint control disabled.

`RoomChanged.tutorMode` reflects the classroom setting. `ReadTutorContext`, `ReadTutorExercise`, `CanRevealStudyAnswers`, `RevealStudyAnswers`, `CheckTutorTransfer`, `ReadStudyCards`, `SaveStudyCard`, `RateStudyCard` and `PrepareTutor` use the admitted student connection and the same solo-study gate. `ReadStudyHistory` also admits the teacher for their classroom. Checks in solo study commit one event for each document, page, exercise and response-revision digest. Reveal rechecks that digest and completion. Studio API keys entered in a browser are used directly with the provider.

### First classroom chat

`Join` includes the workspace ID and assigned documents. `ChatHistory(beforeOrdinal)` returns up to 50 messages and a flag for older history. `SendChat(messageId, body)` derives role, workspace and session from admission. `SendAnchoredChat(messageId, body, { documentId, pageId, questionId })` validates the location in an assigned document. Omit the document ID for the original assignment. The hub accepts trimmed plain text up to 500 UTF-16 code units. It commits one row per workspace/message ID before broadcasting `ChatMessage(workspaceId, message)` and returning its ACK. A retry with the same ID, body, role and anchor returns the existing message.

### Learning objects

`ApplyLearningOperation(operation)` takes the durable envelope for answers, reviews, annotations and notes. An optional `documentId` selects the assigned document. The first assignment retains the workspace ID and legacy operation scope. The server validates the admitted workspace, session and actor, then checks payloads against the selected pinned version. A successful commit publishes `LearningChanged(documentId, result)`. `duplicate` returns the original receipt for the same actor and payload after reconnect. `conflict` returns the current object and revision. Fetch `ReadDocumentPage(documentId, pageId, after)` to recover state. `ReadLearningPage(pageId, after)` reads the first assignment for older clients.

`CheckExercise(documentId, pageId, exerciseId)` reads committed student responses for the exercise declared on that page of the assigned document. The reply contains the document revision and per-field status and points. It omits keys and private criteria. Either seat can invoke the check. Marks are local to the caller and expire when an answer in the exercise changes. `GradeDocument(documentId)` remains teacher-only and includes manual criteria.

`SetDocumentPlace(documentId, page, question)` validates the pinned page and publishes the teacher's focus or the student's page presence via `RoomChanged`. The student sends page presence without a question. `PreviewDocument(documentId, page, kind, payload)` sends a cursor, bounded stroke segment or draft to the other seat. The receiver uses previews for its open document. Preview payloads expire and are rate-limited. Committed drafts stay in IndexedDB pending ACK and retry with the same operation ID. `SetListening(documentId, page, clip, playing, position)` and `SetListeningRange(documentId, page, clip, playing, position, rate, endPosition, controlId)` let the teacher publish an ephemeral cue for a prepared track, playback speed, authored segment/sentence stop boundary, and highlighted sentence control. `GradeDocument(documentId)` returns teacher-only results derived from one saved revision and a private rubric.

Solo-study reading lookup uses `ReadPageReadingSupport(documentId, pageId)` (returns English meanings/examples and configured `Study:WordVietnameseDelaySeconds`, default 15 s, omitting Vietnamese), `RecordReadingLookup(documentId, pageId, controlId, audioReplay)`, and `RevealWordVietnamese(documentId, pageId, controlId, dwellMs)` (verifies elapsed dwell time before revealing Vietnamese and increments `study_lookup_history`). All three enforce the solo-study gate (`selfStudy: true`). `ReadReadingLookupHistory(documentId)` admits both the classroom teacher and a solo-study student.

`SetStudyViewport(documentId, page, x, y, zoom)` publishes the teacher's scroll position as fractions of the available scroll range. Zoom accepts `0` for fit width, `1` for fit page, `0.5` for half the fit-page size, and `1.5` or `2` times fit width. The client coalesces changes at 160 ms. The server accepts the viewport for the teacher's current document and page and includes it in room snapshots for reconnects. The student applies a new teacher view after rendering that page. Local student navigation, zoom and scroll remain available between teacher updates. Identical teacher positions in unrelated room snapshots leave the local view in place. On joining or reconnecting with a teacher present, synchronize to the current teacher view.

## Messages
| Kind | Direction | Durable? | Behavior |
|---|---|---|---|
| rtc.offer / rtc.answer / rtc.ice | pair only | no | relay only to current peer; validate size/session; no SDP logging |
| peer.ready / peer.left | server -> peer | lifecycle | participant logic separate from WebRTC state |
| focus.set / presence.page | participant -> peer | no, optional last focus checkpoint | teacher-led focus only, page/field IDs |
| cursor.move | pair | no | normalized page coordinates, max 20 Hz, drop stale |
| stroke.preview | pair | no | batch points ~20–30 Hz, stable stroke ID, expiry/cancel |
| response.draft | pair | no | debounced, IME-safe; distinguish draft from saved |
| response.upsert | command | yes | student only, validate field/kind/expected revision |
| annotation.upsert/delete | command | yes | author-owned; immutable committed stroke or explicit edit |
| review.upsert | command | yes | teacher only; question ID and status |
| note.upsert/delete | command | yes | author-owned, shared read |
| chat.send | command | yes | plain text, author-derived |
| operation.ack / state.changed | server -> pair | after commit | operation ID, workspace/object revisions, canonical patch |
| snapshot.request / snapshot | client <-> server | read | recover gaps on reconnect; ordered revision merge |
| media.quality / recording.status | pair | no | ephemeral and bounded; no media/file path |

Durable envelope example [mutation](../../contracts/examples/mutation.example.json). Server revision assigned at commit; duplicates safe. API/hub limits configurable starting values: command 16 KiB; SDP max 64 KiB via explicit signaling method; ICE 4 KiB; chat 2 KiB; note 4 KiB; field text according metadata up to 8 KiB. Limit preview updates by role and type; avoid raising all SignalR message limits indiscriminately. If a stroke exceeds budget, bounded segments with same stroke group and explicit final commit, no unbounded partial buffering. Validate page rect and finite coordinates, max point count, and message kinds. Never store raw SDP/ICE or send it to other rooms.

## Delivery
HTTP durable snapshot + SignalR live commands and committed patches, versioned revisions and stable operation IDs. Server acknowledges only committed data. Client can continue local edits when disconnected with bounded IndexedDB outbox; no duplicate durable operation, resync on gaps. On reconnect, re-auth and request snapshot, retain pending outbox until ACK; do not lose local text or duplicate strokes. Persistent learning state unaffected by media path or recording errors.

## No server media path
Do not call any upload APIs with audio/video, capture streams, blob chunks or recording paths. Media flows RTCPeerConnection directly or through coturn; SignalR communicates only negotiation data + classroom operations. Test forced relay and direct on real independent networks; candidate pair telemetry checks both endpoints; distinguish direct success, relay, failure and durations.
