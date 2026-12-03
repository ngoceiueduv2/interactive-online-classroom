# Versioned document and interaction package

Canonical machine-readable schemas: [manifest](../contracts/schemas/lesson-manifest.schema.json), [page](../contracts/schemas/page-metadata.schema.json). Examples are synthetic metadata, not production content. Validate in CI before deployment. Contract v1; any incompatible change requires schemaVersion bump and ADR.

## Package and invariants
Serve each immutable lesson version at `/lessons/{lessonId}/v{version}/manifest.json`. Each ordered page declares exactly one source, `pdf` for a single-page PDF or `image` for PNG, JPEG, WebP or SVG. Both use a separate `metadata` JSON file. Keep filenames relative to the version folder and publish asset changes in a new version. Page IDs are stable within a version. Field IDs are unique within a version, and question IDs group related fields. Use normalized rectangles measured from the top left of the displayed page. PDF pages must have normalized rotation. A standalone SVG should declare width, height and a matching `viewBox`. Source assets are limited to 16 MiB per page and raster images to eight megapixels. [Example manifest](../contracts/examples/lesson-surfaces/v1/manifest.json) · [Example interaction metadata](../contracts/examples/lesson-surfaces/v1/page-003.json)

Point `Content__Root` to a dedicated directory of prepared lesson/version folders. The endpoint serves JSON, PDF, image and MP3 assets, rejects linked descendants and sets the correct MIME type. GET and HEAD support ETags. PDF and MP3 support byte ranges. The reader treats SVG as an image and keeps it vector at zoom. Direct SVG responses are sandboxed. [SVG image processing modes](https://www.w3.org/TR/svg-integration/#secure-animated-mode)

An optional page `label` supplies the printed page number or a short title. The selector, pair presence and anchored chat use it when the manifest is loaded. Optional `sections` entries identify chapter starts using `id`, `label` and `pageId`, in book order. Selecting a section uses the same page sync as direct navigation. Saved operations use the immutable page ID.

An optional page `audio` array lists MP3 clips with IDs, labels and safe filenames. Use `markers` for one or more verified positions on the printed page. Each entry includes a normalized `region` and an optional label for the exercise. Repeated positions for one clip share the playback state. Older packages may use the original single `region`. Tracks without positions appear at the top of the page. Each browser loads clips on demand, and a page change stops the previous clip.

Use [pack_lesson.py](../scripts/pack_lesson.py) to prepare a local pilot from a PDF or numbered JPEGs. It validates the versioned output using the same schemas and prevents overwriting an existing version. [Pilot and grading workflow](ket-pilot.md)

In **Quản lý link**, select prepared documents by title. The classroom can open several assigned document versions with the same links. Each keeps its own responses, feedback, notes and revisions. The browser remembers the latest document and page per role. A screen share takes the stage when it starts. The local viewer can switch back to the book, and stopping the share restores the book on both seats. At most two later file pairs may be in flight as prefetch, with a three-pair byte cache and a rendered canvas budget of eight million pixels across three entries. Disable prefetch on signal reconnect, while sharing, and as soon as the media controller reduces bitrate or frame rate.

## Field registry
| kind | metadata | value on server |
|---|---|---|
| text | region, multiline, maxLength | string or null (unanswered) |
| number | region, maxLength optional | canonical decimal string or null; preserve unfinished draft separately |
| single-choice | options [{id,region}], optional label and underline/circle presentation | one option ID or null |
| multiple-choice | options [{id,region}] | array of unique option IDs |
| ink | region | references to vector annotation IDs anchored to field, no image bytes |

Free-form text/highlights/pen/geometry markers are annotation objects, not metadata fields. Do not execute arbitrary metadata JS. To support matching/ordering, define a typed field and value validator when its structure requires one. An optional page `exercises` array associates each in-page Check button with its `id`, `label`, `region` and `fieldIds`. Place its region at the end of the exercise instructions or in the action row directly after them. Field IDs belong to that page and to at most one check. Keep the private rubric outside the content root and web root. Students receive per-field statuses only for an opted-in exercise, and teachers can still grade the full document and inspect manual criteria. [Authoring rules](book-authoring-rules.md) · [Prepare and validate a book](book-package-workflow.md)

## Rendering and cache
- Fetch manifest then current PDF/metadata immediately; fetch next 1–2 file pairs in priority order only while bandwidth healthy. Do not request all pages. Cancel stale prefetch with AbortController after navigation jump; deduplicate fetch, respect network budget and low device memory; prefetch never delays urgent page.
- Two caches: immutable file cache (browser HTTP cache; additional bounded memory cache only if measured) and render cache (LRU, current page + previous/next, max three full-size canvases; reduce by memory budget, current never evicted). Default render cap 8 megapixels total retained canvases (~32 MB raw RGBA, actual memory may exceed this). For large or high-DPR pages, target current view + sharper on zoom as requested and evict ahead. Render only current + at most one next, keep other next raw bytes; release PDF.js page/document/worker/resources when no longer needed; avoid worker per page process churn. Do not use an unbounded cache or render all pages. Measure repeated navigation and memory plateau.
- Separate static PDF canvas, HTML form controls, vector annotation canvas, transient pointer layer. Pan/zoom applies same transform to all. Annotation repaint does not call PDF render. Inputs must retain composition/caret across remote changes; stable component keys; render overlay with logical CSS coordinates.
- Page fonts/assets: split upstream using an audited offline tool; splitting may duplicate fonts/images; measure transfer size and validate visual rendering/searchability. Synthetic fixture generator in ILW-002; no real lesson content in repo. Authoring tool ILW-013 after MVP: manually draw field regions and export validated JSON; use existing schemas.

## Acceptance
Test different aspect ratios, zoom (50/100/200%), DPR 1/2, rotated/cropped assets after normalization, simultaneous writing, choice hit zones, student Vietnamese composition, reload. Verify exactly one current page request plus <=2 next requests, no unwanted fetch after jump, page switch p95 target in quality doc. Validate all sample and actual package metadata before publishing. See [state](state-and-data.md) for persistent responses.
