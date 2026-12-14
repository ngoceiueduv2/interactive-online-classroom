# Contracts

JSON Schema Draft 2020-12 in `schemas/` is canonical for lesson packages, durable operations, reading support and pedagogy packs:

| Schema | Purpose |
|---|---|
| [lesson-manifest.schema.json](schemas/lesson-manifest.schema.json) | Versioned book manifest, pages, TOC sections, audio tracks/segments and video clips |
| [page-metadata.schema.json](schemas/page-metadata.schema.json) | Per-page interactive fields, options and exercise check regions |
| [tutor-spatial-page.schema.json](schemas/tutor-spatial-page.schema.json) | Pre-authored `[0,1]^4` sentence/word/phrase spatial controls, audio ranges and 4-tier lexical metadata |
| [lesson-glossary.schema.json](schemas/lesson-glossary.schema.json) | Deduplicated sense-keyed bilingual reading glossary (`v<N>.glossary.json`) |
| [page-corpus.schema.json](schemas/page-corpus.schema.json) | Private per-page reading context, vocabulary and grammar notes (`v<N>.corpus.json`) |
| [private-tutor.schema.json](schemas/private-tutor.schema.json) | Private exercise hints, explanations and transfer checks (`v<N>.tutor.json`) |
| [durable-operation.schema.json](schemas/durable-operation.schema.json) | Idempotent learning-state mutation envelope |
| [pedagogy-unit-pack.schema.json](schemas/pedagogy-unit-pack.schema.json) | Scripted Adaptive Pedagogy unit pack schema |
| [pedagogy-review-report.schema.json](schemas/pedagogy-review-report.schema.json) | Independent 4-persona pedagogy review report schema |

Use `python scripts/check_project.py` to validate all schemas, unique IDs, normalized regions, linked private rubrics/glossaries and synthetic E2E fixtures in [examples/](examples/). Recreate or verify the synthetic PDFs at [lesson-001/v1](examples/lesson-001/v1/) with `python scripts/generate_lesson_fixture.py --check`.

For durable operations: `expectedObjectRevision=0` creates a new object; updating/deleting an existing object requires a matching revision; the server derives actor role from session membership and assigns new object/workspace revisions. See [realtime-protocol.md](../docs/specs/realtime-protocol.md) and [state-and-data.md](../docs/specs/state-and-data.md).
