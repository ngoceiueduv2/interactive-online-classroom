# AGENTS.md — execution contract

## Mission
Build a small, reliable, two-person PDF-first classroom. Optimize for learning quality, low server load, audio continuity, recoverable student work and local/Drive recordings, not general meetings. Human owner reviews outcomes; agents perform implementation, testing and routine decisions within approved scope.

## Read order and authority
1. [README.md](README.md) and this file; [docs/specs/product.md](docs/specs/product.md) is the accepted product scope.
2. [docs/specs/decisions.md](docs/specs/decisions.md) and [docs/specs/architecture.md](docs/specs/architecture.md) establish architectural constraints.
3. Relevant specs, operations and contract documents indexed in [docs/README.md](docs/README.md) and [contracts/README.md](contracts/README.md).
   For lesson or book content, read [book authoring rules](docs/authoring/book-authoring-rules.md) and [books catalog](docs/authoring/books-catalog.md) before changing metadata.
4. Existing source and tests. Read tracked changes before editing; never overwrite others' work.

In case of contradiction: explicit latest owner instructions > accepted decisions/scope > specific contracts > existing code. Document consistent changes in the affected spec/ADR and tests. Don't silently reintroduce rejected features.

## Hard constraints
- Only two simultaneous participants; stable student workspace identity, distinct session identity. Desktop Chrome Windows/macOS only for MVP.
- Existing ASP.NET Core/MariaDB must be reused. No production access, schema changes, host upgrades or deployments without owner authorization. Target .NET 10 LTS for new code.
- Direct WebRTC media with ICE/STUN and authenticated TURN fallback. Keep the call peer-to-peer. When enabled for a class, the browser sends teacher recordings directly to private Google Drive storage. Either participant can share an entire screen, with one active source per room. Share video uses the existing WebRTC video sender. Keep the mic independent.
- A link-based room must work before a lesson is assigned. Source PDF/image per page + paired versioned metadata when available; no full-book fetch. Preload at most next two page files, bounded render cache. No media encoded for document sync.
- Audio is highest priority; camera degrades independently, default 240–360p at 15 FPS. Stop prefetch and suppress camera when necessary, never silently disable audio.
- Keep learning state durable in MariaDB, not tied solely to a session. Separate answers from teacher feedback and vector annotations. Server validates writes and versions; commit before ACK; no unsaved-state success claims.
- Record with whole-screen capture, mixed audio, MediaRecorder and a local recoverable OPFS journal. Include the mic and system audio when Chrome provides it, or mix the mic, remote voice and lesson audio. Keep capture permission, recording status and disk errors visible. Drive recording is separately enabled per workspace and supports private replay. Local export remains available through the emergency configuration.
- Minimal security is non-negotiable: HTTPS/WSS, unpredictable room/capability tokens, capacity and workspace isolation, session-gated encrypted lesson JSON (`X-Lesson-Ticket` + `ILW1`), input validation, no public TURN relay, never commit credentials. No elaborate identity/RBAC system.

## Work discipline
- Use small coherent commits and keep unrelated refactors separate. Use a task branch when work needs isolation.
- Prefer native capabilities and stable libraries; inspect official docs, license and actual maintained versions. Pin SDK/tool versions and lockfiles. No unneeded runtime dependency, magic globals, duplicate state, copied full conferencing app, or speculative abstractions.
- Modular monolith; one ASP.NET Core deployment + static client. Use feature-based frontend modules; keep WebRTC, PDF rendering, collaboration, persistence and recorder outside React component lifecycles where feasible. No per-frame React state updates.
- C#: nullable enabled, async I/O + CancellationToken, parameterized SQL or compatible existing ORM, transaction and concurrency semantics, DI; public errors safe. TS strict, typed contracts, lint/format, use native HTML accessibility and IME-safe input. CSS modules/tokens, no inline styling except geometry computed from PDF.
- Validate both paths: expected use and failure/reconnect, stale/duplicate operations, concurrent join/leave, incomplete saves, cache eviction. Unit + integration + two-context tests where relevant.
- Use a synthetic PDF/sample data, never real learner data in tests or logs. Record only operational metrics; no auth tokens, SDP, answers, chat or recording payloads in logs.
- Do not claim a test passed without execution. If impossible, explain infrastructure gap, exact command, expected result and risk. Never mask a failing test or delete tests to get green.
- No destructive action, data migration on live DB, secret rotation, account changes, network policy changes or production deployment without explicit approval. Routine reversible design choices: make them, document them.
- The owner allows committing and pushing directly to `main`. Keep CI and branch protection in place, avoid force pushes, and resolve conflicts before integrating. Record architectural decisions in [docs/specs/decisions.md](docs/specs/decisions.md).

## Definition of done
- Scope and acceptance checks met; contracts, affected specs/ADRs and tests updated together, no regressions.
- Run relevant commands and contract checks (`python scripts/check_project.py`); CI green where available. Add evidence for real browser/media/network tests, not only mocks.
- Summarize the changes, test commands and results, measured performance changes, risks and remaining work concisely in Vietnamese.
