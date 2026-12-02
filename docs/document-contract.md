# Versioned PDF and interaction package

Canonical machine-readable schemas: [manifest](../contracts/schemas/lesson-manifest.schema.json), [page](../contracts/schemas/page-metadata.schema.json). Examples are synthetic metadata, not production content. Validate in CI before deployment. Contract v1; any incompatible change requires schemaVersion bump and ADR.

## Package and invariants
Serve each immutable lesson version by a path such as /lessons/{lessonId}/v{version}/manifest.json. Each ordered page references a separate PDF containing exactly one page and paired metadata. Relative safe file names only; no absolute URL, traversal, remote scripts or external content. Use immutable versioned URLs, cache-control & ETag, correct MIME, no per-learner state inside static assets. Manifest lists page order; pageId stable within a version, fieldId globally unique within lesson version (questionId groups fields). Metadata identifies pinned lesson/version/page. If source PDF changes, issue new version; never overwrite old assets in place. Record content hash or verified version in ingestion; reject mismatch. Use fixed visual crop orientation: coordinates origin top left of the displayed, rotation-normalized page, x/y/w/h in [0,1]; map via PDF.js viewport, zoom and device pixel ratio. Validate x+w <=1 and y+h<=1; choice hit zones should not overlap accidentally. Multiple answers to same question have distinct field IDs.

The app bundles two synthetic packages. A deployment may point `Content__Root` to a dedicated directory containing validated lesson/version folders. The endpoint serves JSON, PDF and MP3 from those folders and rejects linked descendants. GET and HEAD support ETags. PDF and MP3 responses support byte ranges. Validate packages before publishing and add a new folder for every changed version.

An optional page `label` supplies the printed page number or a short title. The selector, pair presence and anchored chat use it when the manifest is loaded. Saved operations use the immutable page ID. An optional page `audio` array lists MP3 clips with IDs, labels and safe filenames. A learner can listen locally or follow a teacher's shared play and pause cue. Each browser loads the original clip on demand. Page prefetch keeps audio out of its file pairs. Changing the visible page stops the previous clip.

Use [pack_lesson.py](../scripts/pack_lesson.py) to prepare a local pilot from a PDF or numbered JPEGs. It validates the versioned output using the same schemas and prevents overwriting an existing version. [Pilot and grading workflow](ket-pilot.md)

In **Quản lý link**, select prepared documents by title. The classroom can open several assigned document versions with the same links. Each keeps its own responses, feedback, notes and revisions. The browser remembers the latest document and page per role. When a screen share starts, the reader remains visible and provides an action to view the shared screen. At most two later file pairs may be in flight as prefetch, with a three-pair byte cache and a rendered canvas budget of eight million pixels across three entries. Disable prefetch on signal reconnect, while sharing, and as soon as the media controller reduces bitrate or frame rate.

## Field registry
| kind | metadata | value on server |
|---|---|---|
| text | region, multiline, maxLength | string or null (unanswered) |
| number | region, maxLength optional | canonical decimal string or null; preserve unfinished draft separately |
| single-choice | options [{id,region}] | one option ID or null |
| multiple-choice | options [{id,region}] | array of unique option IDs |
| ink | region | references to vector annotation IDs anchored to field, no image bytes |

Free-form text/highlights/pen/geometry markers are annotation objects, not metadata fields. Do not execute arbitrary metadata JS. Unknown kinds trigger explicit unsupported field indicator and safe read-only rendering; no silent deletion. To support matching/ordering, define new schema kind and value validation + view component + tests; no arbitrary dynamic script. An optional private rubric provides fixed-answer checks and criteria for teacher review. Only the teacher receives results. Keep the rubric outside the content root and web root. [Configure a rubric](ket-pilot.md)

## Rendering and cache
- Fetch manifest then current PDF/metadata immediately; fetch next 1–2 file pairs in priority order only while bandwidth healthy. Do not request all pages. Cancel stale prefetch with AbortController after navigation jump; deduplicate fetch, respect network budget and low device memory; prefetch never delays urgent page.
- Two caches: immutable file cache (browser HTTP cache; additional bounded memory cache only if measured) and render cache (LRU, current page + previous/next, max three full-size canvases; reduce by memory budget, current never evicted). Default render cap 8 megapixels total retained canvases (~32 MB raw RGBA, actual memory may exceed this). For large or high-DPR pages, target current view + sharper on zoom as requested and evict ahead. Render only current + at most one next, keep other next raw bytes; release PDF.js page/document/worker/resources when no longer needed; avoid worker per page process churn. Do not use an unbounded cache or render all pages. Measure repeated navigation and memory plateau.
- Separate static PDF canvas, HTML form controls, vector annotation canvas, transient pointer layer. Pan/zoom applies same transform to all. Annotation repaint does not call PDF render. Inputs must retain composition/caret across remote changes; stable component keys; render overlay with logical CSS coordinates.
- Page fonts/assets: split upstream using an audited offline tool; splitting may duplicate fonts/images; measure transfer size and validate visual rendering/searchability. Synthetic fixture generator in ILW-002; no real lesson content in repo. Authoring tool ILW-013 after MVP: manually draw field regions and export validated JSON; use existing schemas.

## Acceptance
Test different aspect ratios, zoom (50/100/200%), DPR 1/2, rotated/cropped assets after normalization, simultaneous writing, choice hit zones, student Vietnamese composition, reload. Verify exactly one current page request plus <=2 next requests, no unwanted fetch after jump, page switch p95 target in quality doc. Validate all sample and actual package metadata before publishing. See [state](state-and-data.md) for persistent responses.
