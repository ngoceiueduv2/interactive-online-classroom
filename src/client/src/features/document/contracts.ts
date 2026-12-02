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
      options: { id: string; region: Rect }[];
    });
export type PageMetadata = {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  pageId: string;
  fields: Field[];
};

export type LessonAudio = {
  id: string;
  label: string;
  file: string;
  region?: Rect;
};
export type PageFiles = {
  id: string;
  metadata: string;
  label?: string;
  audio?: LessonAudio[];
} & ({ pdf: string; image?: never } | { pdf?: never; image: string });
export type Manifest = {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  title: string;
  pages: PageFiles[];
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
          (clip.region === undefined || validRect(clip.region)),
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
  const reply = await fetch(lesson.manifestPath, { signal });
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
        (page.label !== undefined &&
          (typeof page.label !== "string" ||
            !page.label.trim() ||
            page.label.length > 40)) ||
        !validSource(page) ||
        typeof page.metadata !== "string" ||
        !/^[a-z0-9][a-z0-9_-]{0,96}\.json$/i.test(page.metadata),
    ) ||
    new Set(manifest.pages.map((page) => page.id)).size !==
      manifest.pages.length
  )
    throw new Error("Invalid lesson manifest");
  return manifest;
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
  return metadata as PageMetadata;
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
