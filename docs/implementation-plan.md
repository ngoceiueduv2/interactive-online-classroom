# Implementation plan

Canonical task queue: [planning/tasks.json](../planning/tasks.json). IDs immutable. Every task has dependencies, output paths, acceptance and validation. GitHub issue title should begin [ILW-NNN]. If GitHub Issues are not available, the task JSON remains canonical. Task statuses change only after evidence and merge; don't mark passed on planning alone. One agent owns each task branch; coordinate shared contracts before parallel work.

## Sequence, gates and estimates

| Gate | Tasks | Deliverable | Estimate (developer+agent; not SLA) |
|---|---|---|---|
| G0 Bootstrap | ILW-001 | Runnable skeleton, actual host compatibility report, reproducible CI. | 1–2 days |
| G1 Learning core | ILW-002, 003, 004, 005 | Synthetic lesson, page loading, interactive metadata, persisted workspace, annotation. | 3–6 days |
| G2 Live teaching | ILW-006, 007, 008 | Two-seat room, real-time state/notes/chat, reconnect and next-day restore. | 3–6 days |
| G3 Media | ILW-009, 010 | 1:1 P2P/forced TURN, audio-first quality. | 2–5 days |
| G4 Record | ILW-011 | Independent local tab recordings; both voices and readable text. | 2–4 days |
| G5 Validate and ready | ILW-012 | E2E, real devices and networks, 90-minute soak, benchmark, staged rollout/rollback report. | 3–7 days |
| After MVP | ILW-013, 014 | Metadata authoring and optional advanced interactions/noise suppression. | Evidence-driven |

Tasks can overlap if dependencies satisfied and file boundaries do not conflict. Prioritize learning core (usable without WebRTC first). Do not implement speculative features while core defects remain. Critical defects (data loss, room leak, audio unusable, corrupt recording) block release. Other defects prioritized by direct learning impact.

## First handoff to coding agents
Start ILW-001 only. Read AGENTS.md and report existing infrastructure constraints; if no host context, scaffold disposable dev config and mark deployment blocked. Do not invent credentials. A valid G0 output is a runnable local Hello classroom skeleton with tests, implementation README commands, version-pin files and CI. After that, agent picks next unblocked task, opens a PR with task ID, verifies tests and updates report/status. Requirements trace via docs/product.md FR table.

## Definition of milestone completion
Working features demonstrable, all relevant tests run, evidence and performance results recorded, no unresolved high-severity design deviations, exact list of skipped real-world scenarios and next task. Owner reviews results rather than choosing routine implementation details. Production deployment is separate authorization.
