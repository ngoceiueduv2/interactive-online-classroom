# Product requirements — accepted baseline

Baseline: 2026-11-30. First usable release updated 2026-12-01. The project is a personal tutoring tool, not a commercial conferencing platform.

## Users and workflow

The public MathBook English homepage describes the service and links to the privacy policy and terms without requiring sign-in. Classroom invitation links use `/room`. Administrators sign in at `/admin`.

First usable release (G1): the admin signs in at `/admin`, adds teacher and student profiles, and creates and reviews 1–1 classroom mappings with separate links. Teachers and students enter by link, use their microphones, chat with persistent history, and take turns sharing an entire screen chosen in Chrome. The room works without a lesson or book. G2 and later introduce the versioned PDF and learning workflows below.

A prepared, versioned lesson opens in the stable classroom. The student opens their link and joins the teacher. Students type or select answers and write solutions. The teacher sees live changes, gives separate feedback and annotations, and can focus a page or question. A classroom enabled for Google Drive lets the teacher capture a chosen entire screen and mixed audio. Both seats see the recording status and can access the classroom’s recent recordings.

The usability pass in ILW-023–028 brings device setup into Join, restores an active tab after reload, and keeps local recording active across brief reconnects. A classroom can revisit named documents with separate saved work and restore its latest page. The teacher can start a shared listening exercise and assess saved answers in the classroom. Chat recovers queued messages, and admin can copy links and group monthly hours directly.

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Stable student workspace and repeat sessions, separate teacher/student links, exactly two active seats. A room can start without a lesson. Once assigned, PDF interactions use a pinned lesson version. | MVP |
| FR-02 | Static one-page PDF, raster image or SVG paired with page JSON in a versioned manifest. Render the current page, prefetch at most two later pages and bound the cache. | MVP |
| FR-03 | Metadata-driven text, multiline, number, single choice, multiple choice, handwriting zone; free text, pen/highlighter/eraser/undo. | MVP |
| FR-04 | Students can navigate, zoom and scroll locally. Teacher navigation, question focus, zoom and scroll automatically synchronize the student view. Students retain full control when studying alone. Use normalized geometry for viewport, live drafts, annotations and cursors. | MVP |
| FR-05 | Auto-save responses, annotations, feedback, notes, chat and progress per student workspace; restore after reload/day/host restart with explicit pending/saved labels. | MVP |
| FR-06 | Teacher feedback independent of response, progress summary by question; teacher can't silently overwrite student's answer. | MVP |
| FR-07 | Two-way mic, speaker and camera; permission preview, mute, camera controls, two thumbnails, enlarge remote camera. | MVP |
| FR-08 | Direct P2P preferred, TURN fallback, reconnect and audio-first adaptive quality; page controls remain available during media disruption. | MVP |
| FR-09 | Either seat chooses an entire screen to record at ~15 FPS. Include the mic and system audio when provided, or mix mic, remote voice and lesson media. Chrome receives a download request with the class, participants, timestamp and role in the filename. The other seat sees the recording indicator. | MVP |
| FR-10 | Session history: created/start/end/join/leave/reconnect timestamps; stable display names; optional operational ICE/quality aggregates. | MVP |
| FR-11 | Lightweight metadata authoring: select page region, field type, ID, option region; generate JSON. | After core (MVP+ if time) |
| FR-12 | Matching/order/custom structured tools via versioned registry, no breaking existing fields. | Post-MVP |
| FR-13 | Either participant can share an entire screen, with one active source per room. The other participant can share after the current one stops. Mic remains independent. Available in the first usable release. | MVP |
| FR-14 | Admin signs in, stays signed in for up to 365 days of admin inactivity, manages teacher and student profiles, creates 1–1 classrooms, and retrieves both links from the mapping list. Participants enter by link. Development can seed demo profiles. | MVP |
| FR-15 | Admin reviews lesson history and chat per long-lived classroom. A lesson is counted when both seats were present together. A short interruption keeps the same lesson and contributes zero paired duration. | MVP |
| FR-16 | Admin exports month-level classroom attendance in CSV, including paired duration by teacher and student. | MVP |
| FR-17 | Admin searches and manages independent, optionally named classroom links, participant profiles and link availability. The same pair can have several classes. | MVP |
| FR-18 | Prepared lesson audio can play locally in sync for both seats. A teacher can check saved answers against the pinned rubric and review manually graded items in the classroom. | G4 |
| FR-19 | Prepared, versioned lesson video plays on demand next to the interactive page. Authored study hints are available to the student during solo study, with server-side checks for teacher presence and reconnect reservation. | Post-MVP |
| FR-20 | Solo-study Tutor provides authored reading guidance, revision-bound answers, review cards and evidence-based progress. An authorized teacher can read classroom progress. Optional AI uses approved configurations and keeps browser-entered credentials on the device. | Post-MVP |
| FR-21 | An enabled workspace can record from the teacher’s browser to private Drive storage while a lesson continues. Participants can replay a workspace recording for up to 30 days. Admin can revoke playback and inspect live presence and storage status. | Post-MVP |

## Non-goals
No simultaneous screen sharing, shared system audio, virtual backgrounds, SFU/MCU, group meetings, public recording sharing, arbitrary video uploads, AI attention detection, advanced analytics, AI grading, payments, elaborate roles, calendar, LMS, multi-tenant infrastructure. Optional RNNoise only after A/B evidence; maintain native audio baseline. Do not implement a custom encoder or full generic whiteboard product.

## First release acceptance

- Open distinct links on two desktop Chrome clients without a PDF assignment. A third connection cannot take an occupied seat.
- Both participants can speak, mute and use a camera. Teacher shares and stops, then student shares and stops. Verify audio during the handoff, cancellation, concurrent requests, browser capture stop, and reconnect.
- Only one screen source appears. The classroom indicates who is sharing, and an interrupted share releases its reservation. Validate direct and forced TURN on approved networks before internet rollout.

## Owner acceptance
- Two Chrome desktop users can join by link, speak clearly, see each other, interact on PDF.
- Teacher sees student's response and live handwriting, can reference a question and leave feedback. Student sees own work and feedback tomorrow, not a blank document.
- Each page is loaded separately; 1–2 preloads do not harm audio. Network loss never presents unsaved work as saved. Reconnect restores current state without duplication.
- Slow network sacrifices camera rather than audio. Direct and forced TURN calls tested; no media sent through ASP.NET Core. No guarantee of a universal percentage of direct P2P.
- Both users can independently save a playable local recording containing readable PDF and both voices, no upload, visible status.
- Agents deliver working demos, automated test evidence, measured CPU/RAM/network and clear limitations. Product comparison with Google Meet is empirical, not a promise.
