# Implementation plan

Canonical task queue: [planning/tasks.json](../planning/tasks.json). IDs immutable. Every task has dependencies, output paths, acceptance and validation. GitHub issue title should begin [ILW-NNN]. If GitHub Issues are not available, the task JSON remains canonical. Task statuses change only after evidence and merge; don't mark passed on planning alone. One agent owns each task branch; coordinate shared contracts before parallel work.

## Sequence, gates and estimates

| Gate | Tasks | Deliverable | Estimate (developer+agent; not SLA) |
|---|---|---|---|
| G0 Bootstrap | ILW-001 | Runnable skeleton, actual host compatibility report, reproducible CI. | 1–2 days |
| G1 First usable 1–1 classroom | ILW-006, 009, 010, 015, 016, 017 | Admin provisions and retrieves two role links without a book. Audio/camera, one share source at a time, authenticated TURN fallback, and persistent classroom chat. | Review after local pilot |
| G2 Learning core | ILW-002, 003, 004, 005 | Synthetic lesson, lesson binding, page loading, interactive metadata, persisted answers and annotation. | 3–6 days |
| G3 Live PDF teaching | ILW-007, 008 | Real-time focus, PDF anchors in chat and notes, reconnect and next-day restore. | 3–6 days |
| G4 Record | ILW-011 | Independent local tab recordings; both voices and readable text. | 2–4 days |
| G5 Validate and ready | ILW-012 | E2E, real devices and networks, 90-minute soak, benchmark, staged rollout/rollback report. | 3–7 days |
| After MVP | ILW-013, 014 | Metadata authoring and optional advanced interactions/noise suppression. | Evidence-driven |

G1 is the first classroom a teacher can use. The owner authorized moving it before the learning core on 2026-12-01 because course books are unavailable for the first release. G0 remains the technical bootstrap. Tasks can overlap if dependencies are satisfied and file boundaries do not conflict. Critical defects (data loss, room leak, audio unusable, corrupt recording) block release. Other defects are prioritized by direct learning impact.

## First handoff to coding agents
Start with ILW-001, then follow the G1 dependency chain. If host context is unavailable, use disposable local infrastructure and keep deployment blocked. Requirements trace through the [product requirements](product.md).

## Definition of milestone completion
Working features demonstrable, all relevant tests run, evidence and performance results recorded, no unresolved high-severity design deviations, exact list of skipped real-world scenarios and next task. Owner reviews results rather than choosing routine implementation details. Production deployment is separate authorization.
