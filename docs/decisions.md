# Architecture decisions (accepted 2026-11-30)

These records consolidate the owner conversation. Changes need explicit rationale, impacts and tests; scope expansion requires owner approval. Routine compatible implementation decisions can be made by agents.

| ADR | Decision | Rationale / rejected alternative |
|---|---|---|
| ADR-001 | Two participants, desktop Chrome Windows/macOS; PDF-first | Avoid multi-party conferencing and compatibility burden. |
| ADR-002 | Existing ASP.NET Core + SignalR + MariaDB; modular monolith | Reuse host, no standalone Node backend/Redis/SFU. .NET 10 LTS new-code baseline, inspect existing runtime. |
| ADR-003 | Native WebRTC direct-priority ICE, STUN/TURN fallback | No server media processing; reliable internet needs fallback. No promised universal direct percentage. |
| ADR-004 | 240p/360p @15 FPS cameras, no background/screen share | Small thumbnails; audio + learning interaction more important than video. |
| ADR-005 | Immutable one-page PDF+metadata pairs and prefetch 1–2 | Avoid full document transfer and screen bitrate. Bounded render cache; normalized geometry. |
| ADR-006 | PDF.js + HTML interactive fields + Konva vectors | Preserve fidelity, real editable inputs, reuse maintained modules. No generic whiteboard framework/CRDT by default. |
| ADR-007 | Persistent workspace, per-field IDs, durable DB state + idempotent commands | Next-day learning continuity, separate teacher feedback, no full event sourcing. |
| ADR-008 | SignalR for signaling and collaboration; REST for snapshot/history | Very small interaction payloads; room authority independent of WebRTC; avoid DataChannel lifecycle complexity initially. |
| ADR-009 | Local video recording, tab capture + audio mixer + MediaRecorder | User's FFmpeg observations support acceptable 90-min size; prefer ordinary video over replay/player complexity. No server recording. |
| ADR-010 | Chat + anchored shared notes, teacher support and student ownership | Learning workflow, not general chat service. |
| ADR-011 | Minimal scoped invite capability + HTTPS + TURN auth | Personal app; prevent accidental cross-student data access/open relay without account/role platform. |
| ADR-012 | Native audio enhancement baseline; RNNoise optional evidence-driven | Avoid degrading intelligibility by stacking filters; measure A/B. |
| ADR-013 | Agent-first development, human review of outcomes | Task-based PRs, written contracts, automated gates, milestone evidence in Vietnamese; no daily human implementation. |

## Rejected / deferred
SFU, group calls, full screen data transfer, virtual backgrounds, AI attention detection, event-based video replay, cloud recording, arbitrary external format/browser/mobile support, elaborate authorization, auto-grading, Redis, microservices. Metadata authoring, richer field types and optional noise model are post-core.
