# Learning-centered interaction

## Layout (desktop Chrome)
- The first classroom fills the viewport with the shared stage. Put status and compact participant tiles above the chat in a 250–368 px side rail on desktop. In narrow windows put the rail below the stage. Keep the message list scrollable and the composer visible. Place the room controls in a small dock over the lower edge of the stage.
- Put a VI/EN picker beside connection status and in the invitation join view. Switch the classroom controls, accessibility labels and notices in place. Remember the choice in the browser and use Vietnamese by default.
- PDF workbench is ~80% of available viewport, visible controls compact; right rail with two small labeled camera tiles, mic/camera buttons, connection and record status. Remote student tile remains clearly visible to teacher; click expands, does not obscure critical controls.
- One consistent toolbar: select/pointer, pen, highlighter, eraser, text, undo/redo (own operations), zoom, page navigation. Keyboard shortcuts with visible tooltips; don't intercept typing/IME. Support mouse, touchpad and pen pressure where present.
- Toggle Chat/Notes pane (collapsed by default), page thumbnail/navigation optional if it does not hurt primary view. Compact progress by question; no dashboards during teaching.
- Distinguish teacher/student colors and role labels; color is not sole status indicator. Native inputs, keyboard tab order, focus indicators and readable contrast.
- Give each mic and camera toggle its own device menu on the same toolbar. Show the selected input name and on/off state. Put the system default and available inputs in the menu, with a visible mark beside the selected item. Opening the menu does not activate capture. If Chrome hides labels, let the user explicitly grant permission to list inputs.
- Show a four-level audio meter beside each participant and inside the mic chooser. A person can speak after switching mics and check that the bars respond. Keep silence or mute at zero and respect reduced motion. [Google Meet mic checks and device switching](https://support.google.com/meet/answer/10409699)

## Workflows

In the first release, the admin signs in, selects a teacher and student, and provisions two role links without assigning a book. The admin can add profiles and copy links from the classroom list. Participants enter by their own links. The shared-screen area is the main stage. Either role can use the Chrome picker and start sharing when the other role has stopped. Show the current sharer to both participants, allow the sharer to stop in Chrome or in the app, and restore the sharer's camera if it was enabled and conditions allow. Microphone controls stay available during sharing. If capture is canceled or the peer leaves, return the stage to its ready/waiting view. The PDF workbench is introduced by the following workflows.

### Administration

- Open on the classroom list. Search across pages by class name, class ID, participant name or profile code. Filter by invitation availability. Give each class an optional name so recurring classes for the same pair are easy to distinguish.
- Put participant profiles and monthly reports in their own navigation sections. Open creation forms when requested and keep the form open with an actionable error on failure. Immediately show both role links after successful class creation.
- Keep links inside the class detail dialog with clear teacher/student labels, copy actions and a selectable text fallback. Give each class one switch for both role links. Disabling blocks new admission and rejoin while letting currently connected seats finish. Enabling restores the exact links.
- Open lesson and chat history from the class row. Show the start, end and shared duration of each merged lesson. Display the report with the chosen month, school time zone, totals and per-class details before the CSV action.
- Check the workflows with a keyboard, several classes for the same pair, long Vietnamese names, an empty result, and a failed request. After pilot use, count the steps to find a class, copy the correct role link, audit a lesson and export a month. Use the resulting friction points to prioritize further changes.

1. Teacher opens prepared lesson and creates/reopens workspace; gets separate high-entropy teacher/student capability links; both join respective seat; device preview with explicit Join. No account setup.
2. Page opens quickly; data hydrates for the correct content version. Show loading/error retry if fetch or cached asset fails. Never blank an existing usable page while prefetching.
3. Teacher issues focus command to page/question. Student in follow mode navigates to target; independent view can decline/return to current teacher focus. Do not forcibly scroll input while IME composing or dragging. Teacher sees student's page presence (no monitoring beyond explicit classroom state).
4. Student interacts with metadata-driven fields; local immediate feedback; teacher sees live draft, not a substitution for persisted value. Student edits own answer. Teacher comments/reviews separately.
5. Draw pen/highlighter with smooth local preview at pointer event rate; batch points ~20–30 Hz. Final immutable stroke points saved on pointer up; two users can draw simultaneously with unique IDs. Eraser/undo affects own objects by default; teacher may request explicit clear within own layer; do not delete student work silently.
6. Enter free text via native textarea overlay; commit on blur/explicit save, IME-safe. Share only meaningful updates, not per DOM render. Notes anchored to page/question/region and author; shared by default. Personal notes not in MVP because privacy/role complexity.
7. Chat is short plain text, persisted per workspace with session context. Enter sends outside IME composition and Shift+Enter adds a line. Show unsent messages and retry. G3 adds optional PDF anchors. Keep the message list focused on the conversation.
8. Question-level progress derived from responses and teacher review: not_started, in_progress, answered, needs_revision, complete. Teacher feedback separate; no automatic grading or hidden answer key in static metadata.
9. Visible save state: unsaved/pending, saving, saved, retry/failure. Reload or reconnect rehydrates latest ACKed revision and retries local outbox. Never claim saved for data only in RAM.
10. Record button on either client: acknowledge permission, select file, indicate recording to both; local cancel/error; explicit stop and completion state; only the current classroom view + voices captured by default. Never include other tabs or desktop intentionally.
11. Reopen next day -> same workspace, previous answers/annotations/notes/chat, new session and timestamps. Session history is independent of continuing learning.

## Essential UX test
Use a synthetic 3-page PDF with choice and free-text fields. Teacher navigates p2, student types Vietnamese, draws a solution, chooses an answer; teacher sees updates, leaves anchored note and feedback. Disconnect one client during edit, reconnect, reload both and reopen next session: no duplicated strokes or lost acknowledged work. Audio and camera remain separate. Record 90-second sample: readable PDF + both voices, correct camera view, local only.
