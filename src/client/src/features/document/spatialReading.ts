import {
  safeId,
  type LessonAudio,
  type Manifest,
  type PageFiles,
  type Rect,
} from "./contracts";
import { fetchLessonJsonResponse } from "./lessonAssetAccess";

export type TutorControlKind = "word" | "sentence" | "coach" | "hotspot";

export type LinkedRegion = {
  role:
    | "clue"
    | "antecedent"
    | "footnote"
    | "heading"
    | "chart-slot"
    | "cross-page-evidence"
    | "hotspot-target";
  pageId?: string;
  label?: string;
  regions: Rect[];
};

export type TutorControl = {
  controlId: string;
  kind: TutorControlKind;
  label: string;
  targetRefId?: string;
  regions: Rect[];
  parentSentenceId?: string;
  relatedFieldIds?: string[];
  protectionZone:
    | "PASSAGE"
    | "QUESTION_STEM"
    | "CHOICE_OPTION"
    | "WORD_BANK"
    | "ILLUSTRATION";
  isTargetVocab?: boolean;
  isParagraphLead?: boolean;
  lexicalLevel?: 1 | 2 | 3 | 4;
  isPhrase?: boolean;
  importanceRank?: number;
  tier: "scripted" | "ai1";
  segmentId?: string;
  order?: number;
  wordAudioFile?: string;
  audioClip?: {
    trackId: string;
    startSec: number;
    endSec: number;
  };
  linkedRegions?: LinkedRegion[];
};

export type TutorSpatialPage = {
  schemaVersion: 1;
  lessonId: string;
  version: number;
  pageId: string;
  printedPageNumber?: number;
  controls: TutorControl[];
};

export type ResolvedTrack = {
  track: LessonAudio;
  originPageId: string;
  originPageLabel?: string;
  fromAdjacentPage: boolean;
};

const spatialCache = new Map<string, TutorSpatialPage>();

function validRect(value: Rect | undefined): value is Rect {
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

function validControl(ctrl: TutorControl | undefined): ctrl is TutorControl {
  if (!ctrl || !safeId(ctrl.controlId)) return false;
  if (
    ctrl.kind !== "word" &&
    ctrl.kind !== "sentence" &&
    ctrl.kind !== "coach" &&
    ctrl.kind !== "hotspot"
  )
    return false;
  if (
    typeof ctrl.label !== "string" ||
    !ctrl.label.trim() ||
    ctrl.label.length > 140
  )
    return false;
  if (
    !Array.isArray(ctrl.regions) ||
    ctrl.regions.length < 1 ||
    ctrl.regions.length > 12 ||
    !ctrl.regions.every(validRect)
  )
    return false;
  if (
    ctrl.lexicalLevel !== undefined &&
    ctrl.lexicalLevel !== 1 &&
    ctrl.lexicalLevel !== 2 &&
    ctrl.lexicalLevel !== 3 &&
    ctrl.lexicalLevel !== 4
  )
    return false;
  if (ctrl.isPhrase !== undefined && typeof ctrl.isPhrase !== "boolean")
    return false;
  if (
    ctrl.importanceRank !== undefined &&
    (!Number.isInteger(ctrl.importanceRank) ||
      ctrl.importanceRank < 1 ||
      ctrl.importanceRank > 1000)
  )
    return false;
  if (
    ctrl.wordAudioFile !== undefined &&
    (typeof ctrl.wordAudioFile !== "string" ||
      !/^[a-z0-9][a-z0-9_-]{0,96}\.mp3$/i.test(ctrl.wordAudioFile))
  )
    return false;
  if (ctrl.audioClip !== undefined) {
    const { trackId, startSec, endSec } = ctrl.audioClip;
    if (
      !safeId(trackId) ||
      !Number.isFinite(startSec) ||
      !Number.isFinite(endSec) ||
      startSec < 0 ||
      endSec <= startSec ||
      endSec > 21600
    )
      return false;
  }
  return true;
}

export async function getSpatialPage(
  manifestPath: string,
  manifest: Manifest,
  page: PageFiles,
  signal: AbortSignal,
): Promise<TutorSpatialPage | null> {
  if (!page.spatial) return null;
  const folder = manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1);
  const url = folder + page.spatial;
  const cached = spatialCache.get(url);
  if (cached) return cached;

  const reply = await fetchLessonJsonResponse(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (!reply.ok) return null;
  const raw = (await reply.json()) as Partial<TutorSpatialPage> | null;
  if (
    !raw ||
    raw.schemaVersion !== 1 ||
    raw.lessonId !== manifest.lessonId ||
    raw.version !== manifest.version ||
    raw.pageId !== page.id ||
    !Array.isArray(raw.controls) ||
    raw.controls.length > 240 ||
    !raw.controls.every(validControl)
  )
    return null;

  const validated = raw as TutorSpatialPage;
  if (spatialCache.size >= 8) {
    const oldest = spatialCache.keys().next().value;
    if (oldest !== undefined) spatialCache.delete(oldest);
  }
  spatialCache.set(url, validated);
  return validated;
}

function mergeSegments(
  primary: LessonAudio,
  secondary: LessonAudio,
): LessonAudio {
  return {
    ...primary,
    spanPageIds: primary.spanPageIds ?? secondary.spanPageIds,
    segments: primary.segments ?? secondary.segments,
  };
}

export function resolveTracksForPage(
  manifest: Manifest | undefined,
  pageIndex: number,
): ResolvedTrack[] {
  if (!manifest || pageIndex < 0 || pageIndex >= manifest.pages.length)
    return [];
  const current = manifest.pages[pageIndex];
  const byId = new Map<string, ResolvedTrack>();

  // 1. Tracks explicitly declared on the current page.
  for (const clip of current.audio ?? []) {
    byId.set(clip.id, {
      track: clip,
      originPageId: current.id,
      originPageLabel: current.label,
      fromAdjacentPage: false,
    });
  }

  // 2. Tracks declared on other pages that explicitly span this page via spanPageIds.
  for (const other of manifest.pages) {
    if (other.id === current.id || !other.audio?.length) continue;
    for (const clip of other.audio) {
      if (!clip.spanPageIds?.includes(current.id)) continue;
      const existing = byId.get(clip.id);
      if (existing) {
        existing.track = mergeSegments(existing.track, clip);
      } else {
        byId.set(clip.id, {
          track: clip,
          originPageId: other.id,
          originPageLabel: other.label,
          fromAdjacentPage: true,
        });
      }
    }
  }

  // 3. Backward-compatible 2-page reading continuity: if current page has no audio,
  // carry the audio from an earlier page in the same manifest section (e.g. RE1 v6/v7).
  if (
    byId.size === 0 &&
    manifest.lessonId === "reading-explorer-1" &&
    manifest.version < 12 &&
    manifest.sections?.length
  ) {
    const sectionStart = manifest.sections.reduce<number>((start, section) => {
      const idx = manifest.pages.findIndex((p) => p.id === section.pageId);
      return idx >= 0 && idx <= pageIndex ? idx : start;
    }, -1);
    if (sectionStart >= 0 && sectionStart < pageIndex) {
      for (let i = pageIndex - 1; i >= sectionStart; i--) {
        const candidate = manifest.pages[i];
        if (!candidate.audio?.length) continue;
        for (const clip of candidate.audio) {
          byId.set(clip.id, {
            track: clip,
            originPageId: candidate.id,
            originPageLabel: candidate.label,
            fromAdjacentPage: true,
          });
        }
        break;
      }
    }
  }

  return [...byId.values()];
}

export function findTrackInManifest(
  manifest: Manifest | undefined,
  clipId: string,
  preferredPageId?: string,
): ResolvedTrack | undefined {
  if (!manifest) return undefined;
  if (preferredPageId) {
    const page = manifest.pages.find((p) => p.id === preferredPageId);
    const clip = page?.audio?.find((a) => a.id === clipId);
    if (page && clip) {
      return {
        track: clip,
        originPageId: page.id,
        originPageLabel: page.label,
        fromAdjacentPage: false,
      };
    }
  }
  for (const page of manifest.pages) {
    const clip = page.audio?.find((a) => a.id === clipId);
    if (clip) {
      return {
        track: clip,
        originPageId: page.id,
        originPageLabel: page.label,
        fromAdjacentPage: false,
      };
    }
  }
  return undefined;
}

export function orderedSentences(
  spatialPage: TutorSpatialPage | null | undefined,
  trackId?: string,
): TutorControl[] {
  if (!spatialPage) return [];
  return spatialPage.controls
    .filter(
      (ctrl) =>
        ctrl.kind === "sentence" &&
        ctrl.audioClip !== undefined &&
        (!trackId || ctrl.audioClip.trackId === trackId),
    )
    .sort((a, b) => {
      const ao = a.order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.order ?? Number.MAX_SAFE_INTEGER;
      if (ao !== bo) return ao - bo;
      const aStart = a.audioClip?.startSec ?? 0;
      const bStart = b.audioClip?.startSec ?? 0;
      return aStart - bStart;
    });
}

/**
 * Voronoi-clamped hit rect expansion so thin text lines remain comfortable to click
 * without encroaching on neighboring controls of the same kind.
 */
export function computeVoronoiHitRect(
  rect: Rect,
  sameKindNeighbors: readonly Rect[],
  padY = 0.0025,
  padX = 0.0018,
): Rect {
  let top = Math.max(0, rect.y - padY);
  let bottom = Math.min(1, rect.y + rect.height + padY);
  const left = Math.max(0, rect.x - padX);
  const right = Math.min(1, rect.x + rect.width + padX);

  for (const other of sameKindNeighbors) {
    if (other === rect) continue;
    const horizOverlap =
      Math.min(right, other.x + other.width) - Math.max(left, other.x);
    if (horizOverlap <= 0) continue;

    const otherBottom = other.y + other.height;
    if (otherBottom <= rect.y + 1e-6) {
      const midY = (otherBottom + rect.y) / 2;
      if (top < midY) top = midY;
    } else if (other.y >= rect.y + rect.height - 1e-6) {
      const midY = (rect.y + rect.height + other.y) / 2;
      if (bottom > midY) bottom = midY;
    }
  }

  return {
    x: left,
    y: top,
    width: Math.max(0.004, right - left),
    height: Math.max(0.004, bottom - top),
  };
}
