# Contracts

JSON Schema Draft 2020-12 is canonical for the lesson manifest, page metadata and durable operation envelope. Use `python scripts/check_project.py` to check schema, unique IDs, package identity, normalized regions and corresponding single-page PDFs. The example at [lesson-001/v1](examples/lesson-001/v1/) is synthetic. Recreate the pages with `python scripts/generate_lesson_fixture.py` or check the tracked fixtures with `python scripts/generate_lesson_fixture.py --check`.

For operation validation, expectedObjectRevision=0 creates a new object; existing update/delete requires matching object revision; server assigns new object/workspace revisions. The server derives role from session membership; the envelope provides no trusted actor field. IDs of field/option/question must resolve to pinned metadata. JSON Schema alone cannot verify MariaDB state. See docs/realtime-protocol.md and docs/state-and-data.md.
