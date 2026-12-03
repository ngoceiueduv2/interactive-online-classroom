# Architecture decisions (baseline 2026-11-30)

These records consolidate the owner conversation. Changes need explicit rationale, impacts and tests; scope expansion requires owner approval. Routine compatible implementation decisions can be made by agents.

| ADR | Decision | Rationale / rejected alternative |
|---|---|---|
| ADR-001 | Two participants, desktop Chrome Windows/macOS; PDF-first | Avoid multi-party conferencing and compatibility burden. |
| ADR-002 | Existing ASP.NET Core + SignalR + MariaDB; modular monolith | Reuse host, no standalone Node backend/Redis/SFU. .NET 10 LTS new-code baseline, inspect existing runtime. |
| ADR-003 | Native WebRTC direct-priority ICE, STUN/TURN fallback | No server media processing; reliable internet needs fallback. No promised universal direct percentage. |
| ADR-004 | 240p/360p @15 FPS cameras, no backgrounds; screen sharing per ADR-014 | Small thumbnails; audio + learning interaction more important than video. |
| ADR-005 | Immutable one-page PDF or image (PNG, JPEG, WebP, SVG) paired with metadata | Reuse existing course sources. Prefetch at most two page pairs, keep normalized geometry, and render SVG as an image without rasterizing it into a PDF or canvas. |
| ADR-006 | PDF.js + HTML interactive fields + Konva vectors | Preserve fidelity, real editable inputs, reuse maintained modules. No generic whiteboard framework/CRDT by default. |
| ADR-007 | Persistent workspace, per-field IDs, durable DB state + idempotent commands | Next-day learning continuity, separate teacher feedback, no full event sourcing. |
| ADR-008 | SignalR for signaling and collaboration; REST for snapshot/history | Very small interaction payloads; room authority independent of WebRTC; avoid DataChannel lifecycle complexity initially. |
| ADR-009 | Local video recording of a chosen entire screen with a single dock control, audio mixer and MediaRecorder | Prompt for a filename for every recording, then select the same type of capture source as screen sharing. Mix the mic with system audio or the classroom audio tracks. Chrome manages capture permission and the peer sees a status icon. |
| ADR-010 | Chat + anchored shared notes, teacher support and student ownership | Learning workflow, not general chat service. |
| ADR-011 | Minimal scoped invite capability + HTTPS + TURN auth | Personal app; prevent accidental cross-student data access/open relay without account/role platform. |
| ADR-012 | Native audio enhancement baseline; RNNoise optional evidence-driven | Avoid degrading intelligibility by stacking filters; measure A/B. |
| ADR-013 | Agent-first development, human review of outcomes | Task-based PRs, written contracts, automated gates, milestone evidence in Vietnamese; no daily human implementation. |
| ADR-014 | The first usable 1–1 classroom works without a lesson. Either role can take the single sharing slot. | Screen selection is restricted to entire monitors per the owner on 2026-12-02. A server-authorized ephemeral reservation arbitrates sharing. The share takes the stage and each viewer can switch locally back to the book. The sharer switches the existing video sender from camera to screen while preserving the independent mic. PDF sync retains semantic page operations. Verify races, handoff, reconnect and audio on desktop Chrome. |
| ADR-015 | Accepted 2026-12-01. One admin login protects profile creation, classroom mapping and saved invitation links. Participants enter by invitation without passwords. | Use an ASP.NET Core authentication cookie and the built-in password hasher. MariaDB holds profiles, the admin hash and the workspace mapping. Store protected copies of new invitations for admin retrieval and retain digests for admission. Seed only configured Development databases. |
| ADR-016 | Prioritize local recordings of the shared classroom before PDF workflows. Define lesson history by paired presence on a stable workspace, with a three-minute resume window and local calendar-month export. | A refresh or short network/server interruption should keep the same lesson. Actual paired time supports later billing review and ignores single-seat tests and interruption time. Recording status remains ephemeral. |
| ADR-017 | Treat each classroom link pair as an independent, optionally named workspace. Admin can enable or disable both role links for that workspace. | The same participants may have separate courses. Admission status does not rewrite invitations or classroom activity. An existing connection continues when the links are disabled, but its next admission requires enabled links. |
| ADR-018 | Place answer fields within printed gaps and actions beside the exercise instructions. | Keep print readable in focus and graded states. Preserve the printed Play position. Put Check before the first response, after the final instruction or in the following action row. Use the same authoring rules and visual checks across book formats. |

## Rejected / deferred
SFU, group calls, simultaneous screen sharing, system audio sharing, virtual backgrounds, AI attention detection, event-based video replay, cloud recording, arbitrary external format/browser/mobile support, elaborate authorization, AI grading, Redis, microservices. Metadata authoring, richer field types and optional noise model are post-core.
