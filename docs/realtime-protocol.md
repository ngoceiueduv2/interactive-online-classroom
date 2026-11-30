# API + real-time contract

Same-origin HTTPS API and WSS SignalR hub (/hubs/classroom), versioned typed envelopes. Proposed surface is normative behavior, exact route naming may be refined with tests and OpenAPI in ILW-001/003. No untyped arbitrary user-supplied method dispatch. All access scoped by workspace capability/session authorization; server derives authoritative role and membership, never trusts role/client display name for authorization.

## HTTP
- POST /api/v1/workspaces — teacher-authorized creation for pinned lesson and existing/new stable student; return scoped invite links. Gate teacher creation by locally configured owner secret or existing app identity, not public anonymous creation. Do not log link tokens.
- GET /api/v1/workspaces/{id}/snapshot — authorized snapshot including revision, session state, lesson manifest URI, responses, reviews, selected page vector annotations, notes and messages page. Request subsequent page state by page ID.
- GET /api/v1/workspaces/{id}/history — paginated sessions and participation.
- POST /api/v1/turn-credentials — bounded, short-lived, scoped coturn credentials if joined; no shared secret in client.
- GET /health/live, /health/ready — no sensitive detail. Static lesson URLs versioned immutable.

## Session flow
JoinWorkspace(capability/session credential, reconnect token) -> authorized seat, membership, initial snapshot/revision, session id. Atomically admit exactly one teacher and one student; reject third distinct seat with clear UI. Reconnect within grace period resumes seat for same participant; stale connection cannot both send. End/leave semantics explicit: participant leaves, server tracks close/timeout; if both absent beyond grace window end session. New session can reuse workspace. On SignalR automatic reconnect explicitly rejoin group and request resync (new connection ID); do not assume membership retained. First startup retries separate. Media reconnect separately; no forced stop of useful P2P during brief signaling trouble.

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

Durable envelope example [mutation](../contracts/examples/mutation.example.json). Server revision assigned at commit; duplicates safe. API/hub limits configurable starting values: command 16 KiB; SDP max 64 KiB via explicit signaling method; ICE 4 KiB; chat 2 KiB; note 4 KiB; field text according metadata up to 8 KiB. Limit preview updates by role and type; avoid raising all SignalR message limits indiscriminately. If a stroke exceeds budget, bounded segments with same stroke group and explicit final commit, no unbounded partial buffering. Validate page rect and finite coordinates, max point count, and message kinds. Never store raw SDP/ICE or send it to other rooms.

## Delivery
HTTP durable snapshot + SignalR live commands and committed patches, versioned revisions and stable operation IDs. Server acknowledges only committed data. Client can continue local edits when disconnected with bounded IndexedDB outbox; no duplicate durable operation, resync on gaps. On reconnect, re-auth and request snapshot, retain pending outbox until ACK; do not lose local text or duplicate strokes. Persistent learning state unaffected by media path or recording errors.

## No server media path
Do not call any upload APIs with audio/video, capture streams, blob chunks or recording paths. Media flows RTCPeerConnection directly or through coturn; SignalR communicates only negotiation data + classroom operations. Test forced relay and direct on real independent networks; candidate pair telemetry checks both endpoints; distinguish direct success, relay, failure and durations.
