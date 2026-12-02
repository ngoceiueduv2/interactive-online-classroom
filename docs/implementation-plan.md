# Implementation plan

The canonical queue is [planning/tasks.json](../planning/tasks.json). Task IDs are stable. Every task has dependencies, output paths, acceptance and validation. Start GitHub issue titles with [ILW-NNN]. Mark tasks completed with evidence when they land on `main`. The owner allows direct commits to `main`. Coordinate shared contracts before overlapping work.

## Sequence, gates and estimates

| Gate | Tasks | Deliverable | Estimate (developer+agent; not SLA) |
|---|---|---|---|
| G0 Bootstrap | ILW-001 | Runnable skeleton, actual host compatibility report, reproducible CI. | 1–2 days |
| G1 First usable 1–1 classroom | ILW-006, 009, 010, 015–021, 011 | Provision two links, teach with audio, screen sharing and chat, and save recordings locally. Admin organizes named classes, controls link admission, reviews history and exports monthly attendance. | Review after local pilot |
| G2 Learning core | ILW-002, 003, 004, 005 | Synthetic lesson, lesson binding, page loading, interactive metadata, persisted answers and annotation. | 3–6 days |
| G3 Live PDF teaching | ILW-007, 008, 022 | Real-time focus, PDF anchors in chat and notes, reconnect and next-day restore, local book pilot with page audio and a private grading rubric. | 3–6 days |
| G4 Everyday classroom use | ILW-023–034 | One-step entry, a compact stage, native book navigation, printed audio markers, saved-answer checks, recoverable chat, and a reusable book packaging and validation workflow. | Review with prepared local lessons |
| G5 Validate and ready | ILW-012 | E2E, real devices and networks, 90-minute soak, benchmark, staged rollout/rollback report. | 3–7 days |
| After MVP | ILW-013, 014 | Metadata authoring and optional advanced interactions/noise suppression. | Evidence-driven |

G1 is the first classroom a teacher can use. The owner authorized moving it before the learning core on 2026-12-01 because course books are unavailable for the first release. G0 remains the technical bootstrap. Tasks can overlap if dependencies are satisfied and file boundaries do not conflict. Critical defects (data loss, room leak, audio unusable, corrupt recording) block release. Other defects are prioritized by direct learning impact.

Implement local recording before PDF workflows. Follow with the compact chat and tab title, then durable session history and monthly CSV. For attendance, separate the stable classroom link, the lesson identity, and periods of overlapping presence. Count a started lesson once when both seats were present. A three-minute grace period rolls short interruptions into the same lesson without adding those minutes to paired duration. Two explicit leaves close the current lesson. Reports aggregate time clipped to the selected local calendar month for review and billing.

Admin usability work starts with search, named classes, admission status and direct access to history. Keep class and profile creation available in context. Follow with report preview and export verification, then continue with the G2 document package. Pilot checklists for admin and the classroom are in [learning UX](learning-ux.md).

The PDF reader depends on the served lesson package and the stored classroom binding. Its prefetch uses the media controller already exercised in the coturn latency test. Physical-device and independent-network qualification remains part of ILW-009/010/015 and the release gate. [Media evidence](../reports/009-media-verification.md)

For the usability pass, start with entry and recording, then book selection and classroom exercises, then chat and administration. Use the links, books and participants already in the system. Verify the full path from opening a link through revisiting a saved exercise, recording a short interruption, grading, and exporting the month. Keep the existing release qualification for deployed media and long-running sessions.

ILW-032 verifies audio and fixed-answer interactions on the first KET sample. ILW-033 imports and navigates the entire KET source with a shared package format. ILW-034 extends checked exercises in unit order. For each batch, use the book page and its corresponding answer references, then review geometry, exercise membership and grading before publishing a new version. [Book workflow](book-package-workflow.md)

## First handoff to coding agents
Start with ILW-001, then follow the G1 dependency chain. If host context is unavailable, use disposable local infrastructure and keep deployment blocked. Requirements trace through the [product requirements](product.md).

## Definition of milestone completion
Working features demonstrable, all relevant tests run, evidence and performance results recorded, no unresolved high-severity design deviations, exact list of skipped real-world scenarios and next task. Owner reviews results rather than choosing routine implementation details. Production deployment is separate authorization.
