# Product requirements — accepted baseline

Date: 2026-11-30. Status: design approved by conversation; implementation not started. The project is a personal tutoring tool, not a commercial conferencing platform.

## Users and workflow

A teacher selects a prepared, versioned lesson and creates/reopens a student workspace. The student opens the workspace link, joins the two-person classroom, permits camera/mic and collaborates on the same page. Students type/select answers and write solutions; teacher sees live changes, gives separate feedback and annotations. They may chat, add page/question notes and navigate independently or follow the teacher. After leaving, both reopen the same workspace with saved work. Either participant can explicitly record the visible tab and mixed audio locally; both see recording status.

## Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Stable student workspace linked to a pinned lesson version; repeat sessions, teacher/student link, exactly two active seats. | MVP |
| FR-02 | Static, pre-split one-page PDF + manifest + page JSON; render current page, prefetch 1–2 next files; bounded cache. | MVP |
| FR-03 | Metadata-driven text, multiline, number, single choice, multiple choice, handwriting zone; free text, pen/highlighter/eraser/undo. | MVP |
| FR-04 | Page-level/shared focus + independent view; normalized coordinates; live answer drafts/annotations/cursors. | MVP |
| FR-05 | Auto-save responses, annotations, feedback, notes, chat and progress per student workspace; restore after reload/day/host restart with explicit pending/saved labels. | MVP |
| FR-06 | Teacher feedback independent of response, progress summary by question; teacher can't silently overwrite student's answer. | MVP |
| FR-07 | Two-way mic, speaker and camera; permission preview, mute, camera controls, two thumbnails, enlarge remote camera. | MVP |
| FR-08 | Direct P2P preferred, TURN fallback, reconnect and audio-first adaptive quality; page controls remain available during media disruption. | MVP |
| FR-09 | Capture current classroom tab locally at ~15 FPS with both voices; user-selected file, recording status visible to both; never upload media. | MVP |
| FR-10 | Session history: created/start/end/join/leave/reconnect timestamps; stable display names; optional operational ICE/quality aggregates. | MVP |
| FR-11 | Lightweight metadata authoring: select page region, field type, ID, option region; generate JSON. | After core (MVP+ if time) |
| FR-12 | Matching/order/custom structured tools via versioned registry, no breaking existing fields. | Post-MVP |

## Non-goals
No full-screen sharing, virtual backgrounds, SFU/MCU, group meetings, cloud recording, bespoke replay player, AI attention detection, advanced analytics or auto grading, payments, video upload, elaborate roles, calendar, LMS, multi-tenant infrastructure. Optional RNNoise only after A/B evidence; maintain native audio baseline. Do not implement a custom encoder or full generic whiteboard product.

## Owner acceptance
- Two Chrome desktop users can join by link, speak clearly, see each other, interact on PDF.
- Teacher sees student's response and live handwriting, can reference a question and leave feedback. Student sees own work and feedback tomorrow, not a blank document.
- Each page is loaded separately; 1–2 preloads do not harm audio. Network loss never presents unsaved work as saved. Reconnect restores current state without duplication.
- Slow network sacrifices camera rather than audio. Direct and forced TURN calls tested; no media sent through ASP.NET Core. No guarantee of a universal percentage of direct P2P.
- Both users can independently save a playable local recording containing readable PDF and both voices, no upload, visible status.
- Agents deliver working demos, automated test evidence, measured CPU/RAM/network and clear limitations. Product comparison with Google Meet is empirical, not a promise.
