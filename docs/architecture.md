# Architecture

## Deployment model

One modular ASP.NET Core application on the existing host. Same-origin static frontend over HTTPS, HTTP API for durable state/content and SignalR hub for real-time signaling/collaboration. Existing MariaDB holds learning data. coturn is a separate network service on a reachable host; it relays encrypted media only when necessary. Prefer direct WebRTC peer-to-peer. No Node server at runtime; Vite's Node runtime is only development/build tooling.

```mermaid
flowchart LR
  A[Teacher Chrome] <-->|WebRTC mic + camera or share video| B[Student Chrome]
  A <-->|HTTPS static files/API + WSS SignalR| S[ASP.NET Core]
  B <-->|HTTPS static files/API + WSS SignalR| S
  S --> DB[(MariaDB)]
  S --> F[Versioned static lesson assets]
  A -. fallback .-> T[coturn]
  B -. fallback .-> T
  A --> LA[Local video file]
  B --> LB[Local video file]
```

## Separation of concerns

| Boundary | Responsibilities | Never does |
|---|---|---|
| Document | Manifest validation, page loading, PDF.js worker/render, viewport/cache | Render media, change source PDF |
| Interactive fields | Kind registry, native controls, validation, answer mapping | Write DB directly |
| Annotation | Vector scene, stroke preview, final commit, text, undo | Re-render static PDF every frame |
| Workspace state | Hydration, cached snapshot, ACK/revision, pending queue | Trust client IDs as authorization |
| Collaboration | SignalR groups, focus/presence, committed state, ephemeral messages | Carry media or raw PDF/recordings |
| Media | One RTCPeerConnection, native audio and video, stats, replace sharer's camera with screen video | Upload recording, carry document state |
| Recording | Entire-screen capture, audio mix, MediaRecorder, stream-to-disk | Send video to server |
| Server | Room admission, single share reservation, API, protocol validation, persistence, timestamps, STUN/TURN configuration | Decode/record/mix audio or video |

## Repository layout

```
src/
  server/ILW.Api/             # endpoints, admin sessions, hub, room registry, persistence
  client/
    src/
      features/admin/         # profiles, classroom links, history and reports
      features/chat/          # chat and its outbox
      features/classroom/     # room entry and coordination
      features/document/      # reader, overlays, practice and collaboration
      features/media/         # WebRTC, capture and input selection
      features/recording/     # local recording journal, Drive upload and replay UI
    tests/e2e/                  # Playwright two-context tests
contracts/                    # canonical JSON schemas and synthetic examples
deploy/                       # IIS packaging and versioned MariaDB migrations
docs/                         # product and engineering documentation
planning/                     # task queue and dependencies
reports/                      # dated test evidence
scripts/                      # package authoring and repository verification
```

Create projects only when they have behavior/tests; avoid unnecessary library projects, layered CQRS/mediator scaffolding, Redux by default, or one microservice per module.

## Technology baseline (checked 2026-11-30)

| Part | Selection | Decision |
|---|---|---|
| Server | ASP.NET Core .NET 10 LTS | .NET 11 STS exists; LTS baseline. Exact patched SDK pinned in ILW-001 after verifying current host. |
| DB | Existing MariaDB; async MySqlConnector or compatible existing ORM | Verify actual version and provider. No SQLite substitute in integration tests or silent production upgrade. |
| Client | React + strict TypeScript + Vite | Stable supported versions pinned and lockfile committed in ILW-001. Node 24 LTS, verify Vite compatibility. |
| Collaboration | Native ASP.NET Core SignalR + JS client | Reuse host; version compatible with API. |
| PDF/annotations | PDF.js (pdfjs-dist), Konva/optional react-konva, perfect-freehand if useful | Native HTML input overlay, no generic whiteboard dependency. |
| Media | Native browser WebRTC, Opus; coturn | Use official webrtc/samples as reference. Chrome handles codecs, AEC, noise suppression and AGC. |
| Recording | Screen Capture API, Web Audio, MediaRecorder, File System Access API | Tab-local only; supported MIME and capability check. |
| Test | .NET test framework matching existing app, Vitest, Playwright Chromium/Chrome | Real host/browser tests are separate from CI with fake devices. |
| Build | dotnet + npm lockfile, GitHub Actions | Reproducible install, minimal permissions, no deploy workflow until authorized. |

Sources: [Microsoft support policy](https://dotnet.microsoft.com/en-us/platform/support/policy), [Node releases](https://nodejs.org/en/about/previous-releases), [MySqlConnector compatibility](https://mysqlconnector.net/), [SignalR](https://learn.microsoft.com/en-us/aspnet/core/signalr/javascript-client), [WebRTC samples](https://github.com/webrtc/samples), [PDF.js](https://github.com/mozilla/pdf.js), [Konva](https://github.com/konvajs/konva), [coturn](https://github.com/coturn/coturn). Verify exact release and license at introduction, pin dependencies, retain notices.

## Reliability boundaries

Persistent data: MariaDB, versioned content assets as read-only static files. Pending edits survive transient disconnect in client IndexedDB. In-memory room registry is ephemeral, rehydrated from DB on restart/rejoin; never use it as sole source of saved work. Single instance initially; multi-instance requires explicit presence/state coordination, out of scope. Camera/media can remain active through short signaling disruptions; state rejoin independently; stop recording and release tracks on user stop/leave according to lifecycle spec.

Do not expose the existing server to new traffic until its runtime, proxy, TLS, DNS, database, firewall, deployment and rollback constraints are inspected and reported.
