import { fetchLessonJsonResponse } from "./lessonAssetAccess";

export type LessonReference = {
  id: string;
  version: number;
  title: string;
  manifestPath: string;
  documentId?: string | null;
};

export type Rect = { x: number; y: number; width: number; height: number };
type FieldBase = { id: string; questionId: string };
export type Field =
  | (FieldBase & {
      type: "text" | "number";
      region: Rect;
      maxLength: number;
      multiline?: boolean;
    })
  | (FieldBase & { type: "ink"; region: Rect })
  | (FieldBase & {
      type: "single-choice" | "multiple-choice";
      presentation?: "underline" | "circle";
      label?: string;
      options: { id: string; region: Rect }[];
    });
export type PageMetadata = {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  pageId: string;
  fields: Field[];
  exercises?: Exercise[];
};
export type Exercise = {
  id: string;
  label: string;
  region: Rect;
  fieldIds: string[];
  hasStudyHint?: boolean;
};

export type AudioSegment = {
  id: string;
  label: string;
  pageId?: string;
  startSec: number;
  endSec: number;
};
export type LessonAudio = {
  id: string;
  label: string;
  file: string;
  region?: Rect;
  markers?: AudioMarker[];
  spanPageIds?: string[];
  segments?: AudioSegment[];
};
export type AudioMarker = {
  region: Rect;
  label?: string;
  segmentId?: string;
  startSec?: number;
  endSec?: number;
};
export type LessonVideo = { id: string; label: string; file: string };
export type PageFiles = {
  id: string;
  metadata: string;
  spatial?: string;
  label?: string;
  audio?: LessonAudio[];
  video?: LessonVideo[];
} & ({ pdf: string; image?: never } | { pdf?: never; image: string });
export type Manifest = {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  title: string;
  pages: PageFiles[];
  sections?: { id: string; label: string; pageId: string }[];
};

export function pageLabel(manifest: Manifest | undefined, pageId: string) {
  const index = manifest?.pages.findIndex((page) => page.id === pageId) ?? -1;
  return index < 0
    ? undefined
    : (manifest?.pages[index].label ?? String(index + 1));
}

export const safeId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(id);

const pdfFile = /^[a-z0-9][a-z0-9_-]{0,96}\.pdf$/i;
const imageFile = /^[a-z0-9][a-z0-9_-]{0,96}\.(png|jpg|jpeg|webp|svg)$/i;

function validSource(page: PageFiles) {
  return page.pdf === undefined
    ? typeof page.image === "string" && imageFile.test(page.image)
    : page.image === undefined &&
        typeof page.pdf === "string" &&
        pdfFile.test(page.pdf);
}

function validAudio(clips: LessonAudio[] | undefined) {
  return (
    clips === undefined ||
    (Array.isArray(clips) &&
      clips.length <= 15 &&
      clips.every(
        (clip) =>
          clip &&
          safeId(clip.id) &&
          typeof clip.label === "string" &&
          !!clip.label.trim() &&
          clip.label.length <= 80 &&
          typeof clip.file === "string" &&
          /^[a-z0-9][a-z0-9_-]{0,96}\.mp3$/i.test(clip.file) &&
          (clip.region === undefined || validRect(clip.region)) &&
          (clip.spanPageIds === undefined ||
            (Array.isArray(clip.spanPageIds) &&
              clip.spanPageIds.length >= 1 &&
              clip.spanPageIds.length <= 6 &&
              clip.spanPageIds.every(safeId) &&
              new Set(clip.spanPageIds).size === clip.spanPageIds.length)) &&
          (clip.segments === undefined ||
            (Array.isArray(clip.segments) &&
              clip.segments.length >= 1 &&
              clip.segments.length <= 40 &&
              clip.segments.every(
                (segment) =>
                  segment &&
                  safeId(segment.id) &&
                  typeof segment.label === "string" &&
                  validLabel(segment.label) &&
                  (segment.pageId === undefined || safeId(segment.pageId)) &&
                  Number.isFinite(segment.startSec) &&
                  Number.isFinite(segment.endSec) &&
                  segment.startSec >= 0 &&
                  segment.endSec > segment.startSec &&
                  segment.endSec <= 21600,
              ) &&
              new Set(clip.segments.map((segment) => segment.id)).size ===
                clip.segments.length)) &&
          (clip.markers === undefined ||
            (clip.region === undefined &&
              Array.isArray(clip.markers) &&
              clip.markers.length >= 1 &&
              clip.markers.length <= 6 &&
              clip.markers.every(
                (marker) =>
                  marker &&
                  validRect(marker.region) &&
                  validLabel(marker.label) &&
                  (marker.segmentId === undefined ||
                    safeId(marker.segmentId)) &&
                  ((marker.startSec === undefined &&
                    marker.endSec === undefined) ||
                    (marker.startSec !== undefined &&
                      marker.endSec !== undefined &&
                      Number.isFinite(marker.startSec) &&
                      Number.isFinite(marker.endSec) &&
                      marker.startSec >= 0 &&
                      marker.endSec > marker.startSec &&
                      marker.endSec <= 21600)),
              ))),
      ) &&
      new Set(clips.map((clip) => clip.id)).size === clips.length)
  );
}

function validVideo(clips: LessonVideo[] | undefined) {
  return (
    clips === undefined ||
    (Array.isArray(clips) &&
      clips.length >= 1 &&
      clips.length <= 6 &&
      clips.every(
        (clip) =>
          clip &&
          safeId(clip.id) &&
          typeof clip.label === "string" &&
          !!clip.label.trim() &&
          clip.label.length <= 80 &&
          typeof clip.file === "string" &&
          /^[A-Za-z0-9][A-Za-z0-9_-]{0,96}\.mp4$/.test(clip.file),
      ) &&
      new Set(clips.map((clip) => clip.id)).size === clips.length)
  );
}

export async function getManifest(
  lesson: LessonReference,
  signal: AbortSignal,
): Promise<Manifest> {
  if (
    !safeId(lesson.id) ||
    !Number.isSafeInteger(lesson.version) ||
    lesson.manifestPath !==
      `/lessons/${lesson.id}/v${lesson.version}/manifest.json`
  )
    throw new Error("Invalid lesson reference");
  const reply = await fetchLessonJsonResponse(lesson.manifestPath, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (!reply.ok) throw new Error("Lesson unavailable");
  const manifest = (await reply.json()) as Manifest;
  if (
    manifest.schemaVersion !== 1 ||
    manifest.lessonId !== lesson.id ||
    manifest.version !== lesson.version ||
    !Array.isArray(manifest.pages) ||
    !manifest.pages.length ||
    manifest.pages.some(
      (page) =>
        !page ||
        !safeId(page.id) ||
        !validAudio(page.audio) ||
        !validVideo(page.video) ||
        (page.label !== undefined &&
          (typeof page.label !== "string" ||
            !page.label.trim() ||
            page.label.length > 40)) ||
        !validSource(page) ||
        typeof page.metadata !== "string" ||
        !/^[a-z0-9][a-z0-9_-]{0,96}\.json$/i.test(page.metadata) ||
        (page.spatial !== undefined &&
          (typeof page.spatial !== "string" ||
            !/^[a-z0-9][a-z0-9_-]{0,96}\.json$/i.test(page.spatial))),
    ) ||
    new Set(manifest.pages.map((page) => page.id)).size !==
      manifest.pages.length
  )
    throw new Error("Invalid lesson manifest");
  if (!validSections(manifest)) throw new Error("Invalid table of contents");
  return manifest;
}

function validSections({ sections, pages }: Manifest) {
  if (sections === undefined) return true;
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 200)
    return false;
  const positions = new Map(pages.map(({ id }, index) => [id, index]));
  const ids = new Set<string>();
  let previous = -1;
  return sections.every((section) => {
    if (
      !section ||
      !safeId(section.id) ||
      typeof section.label !== "string" ||
      !validLabel(section.label) ||
      ids.has(section.id)
    )
      return false;
    const index = positions.get(section.pageId) ?? -1;
    if (index <= previous) return false;
    ids.add(section.id);
    previous = index;
    return true;
  });
}

export function readMetadata(
  value: unknown,
  manifest: Manifest,
  page: PageFiles,
): PageMetadata {
  const metadata = value as Partial<PageMetadata> | null;
  if (
    !metadata ||
    metadata.schemaVersion !== 1 ||
    metadata.lessonId !== manifest.lessonId ||
    metadata.version !== manifest.version ||
    metadata.pageId !== page.id ||
    !Array.isArray(metadata.fields) ||
    metadata.fields.some(
      (field) =>
        !field ||
        !safeId(field.id) ||
        !safeId(field.questionId) ||
        !validField(field),
    )
  )
    throw new Error("Invalid page metadata");
  if (!validExercises(metadata.exercises, metadata.fields))
    throw new Error("Invalid exercise layout");
  return metadata as PageMetadata;
}

function validExercises(exercises: Exercise[] | undefined, fields: Field[]) {
  if (exercises === undefined) return true;
  if (!Array.isArray(exercises) || exercises.length > 24) return false;
  const ids = new Set<string>();
  const available = new Set(
    fields.filter((field) => field.type !== "ink").map((field) => field.id),
  );
  return exercises.every((exercise) => {
    if (
      !exercise ||
      !safeId(exercise.id) ||
      ids.has(exercise.id) ||
      typeof exercise.label !== "string" ||
      !validLabel(exercise.label) ||
      (exercise.hasStudyHint !== undefined &&
        typeof exercise.hasStudyHint !== "boolean") ||
      !validRect(exercise.region) ||
      !Array.isArray(exercise.fieldIds) ||
      exercise.fieldIds.length < 1 ||
      exercise.fieldIds.length > 60
    )
      return false;
    ids.add(exercise.id);
    return exercise.fieldIds.every((id) => available.delete(id));
  });
}

function validField(field: Field) {
  switch (field.type) {
    case "number":
    case "text":
      return (
        validRect(field.region) &&
        Number.isInteger(field.maxLength) &&
        field.maxLength > 0 &&
        field.maxLength <= 2048
      );
    case "ink":
      return validRect(field.region);
    case "single-choice":
    case "multiple-choice":
      return (
        (field.label === undefined ||
          (field.type === "single-choice" && validLabel(field.label))) &&
        (field.presentation === undefined ||
          (field.type === "single-choice" &&
            (field.presentation === "underline" ||
              field.presentation === "circle"))) &&
        Array.isArray(field.options) &&
        field.options.length >= 2 &&
        field.options.every(
          (option) => option && safeId(option.id) && validRect(option.region),
        )
      );
    default:
      return false;
  }
}

function validLabel(label: unknown) {
  return (
    label === undefined ||
    (typeof label === "string" &&
      label.trim().length > 0 &&
      label.length <= 100)
  );
}

function validRect(value: Rect) {
  if (!value) return false;
  const { x, y, width, height } = value;
  return (
    [x, y, width, height].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= 1.000000001 &&
    y + height <= 1.000000001
  );
}
