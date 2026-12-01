# Quality and acceptance test plan

All numerical values are engineering targets/budgets, not benchmarks already achieved. Record browser/OS/CPU/GPU/RAM, connection path, input resolution/FPS/codec, lesson fixture sizes, network setup and duration for every measurement. Compare baseline and candidate at equal media/visual quality. Do not claim Google Meet parity without controlled comparable test.

## First usable classroom (G1)

- Provision a room with no lesson and distinct links. Verify authorization, session persistence and rejection of an occupied seat.
- Open two independent Chrome contexts. Verify teacher-to-student and student-to-teacher frame delivery with audio alongside both. Test simultaneous requests, capture cancel, browser stop, leave and signal reconnect.
- With several synthetic input labels over Chrome fake devices, verify that selecting a mic or camera reuses the peer connection, capture permission alone sends no media, failed switches preserve the old mic, mute remains set, and choosing a camera during a share preserves the shared screen.
- Inject silent, low- and high-level audio into a room and verify distinct levels in the local meter and peer meter. Verify that muting clears both. Check that connection status is in the side rail and the stage uses the viewport with the toolbar docked inside it.
- Switch to English next to connection status. Verify translated device choices, canceled-share feedback and the join screen after reload.
- Before internet rollout, repeat on physical Chrome Windows/macOS with the native picker and physical mics, direct and forced TURN. Record the actual device/network coverage and assess audio under constrained uplink.

## Test layers
- Unit: metadata schema/coordinate transforms, cache LRU/generation cancellation, field validators, optimistic reducer/outbox and revision gaps, quality controller hysteresis, recording state/error handling, admission/expiry, command validation/dedupe. Test Vietnamese IME (browser E2E too).
- Integration: ASP.NET Core + disposable supported MariaDB (actual engine), migration, transactional ACK, idempotency, stale conflicts, workspace isolation and rehydration, session join race, restart, history consistency, API/hub payload validation. No test writes to actual server.
- Browser E2E: two isolated contexts using synthetic PDFs and fake mic/cam; navigate both; field events, typed text, stroke previews/final commit/undo, anchored note, chat; offline/reconnect and reload; third seat denied; camera/mic permissions/mute and graceful teardown. Fake media tests do not establish real network/device compatibility.
- Manual/real device: Chrome current stable on Windows/macOS, physical mics/cameras, LAN and WAN, mobile hotspot/managed firewall where authorized, direct vs forced TURN, packet loss and network degradation, sound/noise/AEC, recording picker/File System Access. Verify local playback with appropriate OS player or browser. Record matrix pass/fail/not run.
- Soak: 90-minute class with varied annotation, pages, chat, camera and local recording; then 10 join/leave cycles and navigation 100 transitions. Compare CPU/RAM across idle + call + annotations + recording; no unbounded growth or increasing active tracks/sockets. Test disk error and reconnect.

## Target budgets
| Metric | Target / method |
|---|---|
| Cached next page switch | p95 <= 250 ms after click on representative laptop and synthetic 1-page 100–500 KB fixture; measure cold separately; no fetch beyond current+2 except prior cached |
| Draw responsiveness | immediate local preview; p95 remote visible response <= 250 ms on healthy network; batch preview 20–30 Hz; final exactly once |
| Field sync | draft after ~150–300ms debounce (IME-safe), committed answer <=1s on healthy network; final ACK state verified, no silent overwrite |
| Durable state | all ACKed operations survive refresh, reconnect, host restart/day; pending outbox survives browser reload; no duplicates |
| Camera | default 240p–360p @15fps, actual camera stats reported; no 720p dependency, degradation prioritizes audio |
| Audio | clear speech in real test; log jitter/loss/RTT and interruptions, A/B RNNoise only after baseline; under controlled restriction camera auto-pauses before audio is intentionally sacrificed |
| PDF memory | <=3 rendered full-size canvases with total <=8 MP retained raw pixels, adjust current page cap if needed; bounded raw cache, no monotonic growth in 100 jumps |
| Network | no screen/recording media over ASP.NET Core; test via server logs/traffic excluding metadata; report direct/relay duration from selected candidates; prefetch stops under poor network |
| Capture | 10–15 FPS, 1080p where source permits, both voices, readable text at normal playback; target 300–600 MB/90 min (user ffmpeg observed ~300 MB); report actual codec/resolution/size, not guaranteed |
| CPU/RAM | report delta from clean Chrome baseline, browser process tree incl GPU, mean/p95 and peak; compare matching scenarios and record hardware; no fixed unverified promise |
| Error recovery | permission denied, invalid metadata/HTTP failure, no mic/cam, DB offline, wrong token/third join, network change, failed ICE, disk full, recorder stop; useful UI + retained state |
| Accessibility | keyboard navigation, input focus/IME, visible text labels, contrast, pointer/pen; no keyboard shortcuts while typing |

## Required artifacts per gate
Sanitized test summary, commands + exit results, screenshots or short local synthetic demo artifact paths (no personal data), benchmark CSV/JSON with methodology/conditions, known defects severity, owner-readable Vietnamese summary in reports/. No generated video or huge logs committed, use bounded local or CI artifacts. Mark blocked/manual requirements explicitly; do not set status complete merely because test files exist.

## CI
Bootstrap workflow verifies schemas/examples/task DAG/docs. ILW-001 must add build/lint/format/typecheck and server + client unit checks. Later tasks add MariaDB integration and two-context tests with synthetic media. GitHub Actions least permission, pinned actions, no production secrets. Flaky tests need diagnosis and real fix, not retry-until-green.
