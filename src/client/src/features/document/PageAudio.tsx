import { useSyncExternalStore } from "react";
import { ControlIcon } from "../classroom/ControlIcon";
import type { AudioMarker, LessonAudio } from "./contracts";
import type { LessonAudioController } from "./LessonAudioController";
import type { ListeningCue } from "./LiveStudy";
import type { ResolvedTrack } from "./spatialReading";
import styles from "./reader.module.css";

export function PageAudio({
  clips,
  pageId,
  pageLabel,
  controller,
  language,
  cue,
  controlsClassAudio,
  lockedByTeacher,
}: {
  clips: LessonAudio[];
  pageId: string;
  pageLabel?: string;
  controller: LessonAudioController;
  language: "vi" | "en";
  cue?: ListeningCue;
  controlsClassAudio: boolean;
  lockedByTeacher: boolean;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot);

  function isMarkerActive(track: LessonAudio, marker?: AudioMarker) {
    if (state.playingTrackId !== track.id) return false;
    if (
      marker?.startSec === undefined ||
      marker.endSec === undefined ||
      !state.activeRange
    ) {
      return true;
    }
    return (
      Math.abs(state.activeRange.startSec - marker.startSec) < 0.05 &&
      Math.abs(state.activeRange.endSec - marker.endSec) < 0.05
    );
  }

  function button(
    track: LessonAudio,
    marker?: AudioMarker,
    markerIndex?: number,
  ) {
    const active = isMarkerActive(track, marker);
    const label = `${active ? (language === "vi" ? "Tạm dừng" : "Pause") : language === "vi" ? "Phát" : "Play"} ${track.label}${marker?.label ? ` · ${marker.label}` : ""}`;
    const region = marker?.region ?? track.region;
    const number = track.label.match(/^Track 0?(\d{2,3})$/i)?.[1];
    const resolved: ResolvedTrack = {
      track,
      originPageId: pageId,
      originPageLabel: pageLabel,
      fromAdjacentPage: false,
    };
    const canUnblock = state.blocked && cue?.clipId === track.id;
    const disabled =
      !controlsClassAudio &&
      (lockedByTeacher || cue?.playing === true) &&
      !canUnblock;

    return (
      <button
        key={
          markerIndex === undefined ? track.id : `${track.id}-${markerIndex}`
        }
        type="button"
        className={styles.audioButton}
        data-audio-region={!!region}
        data-audio-marker={!!marker}
        data-track={track.id}
        aria-label={label}
        title={label}
        aria-pressed={active}
        disabled={disabled}
        style={
          marker
            ? {
                left: `clamp(clamp(0.85rem, 2.1cqi, 1.3rem), ${(marker.region.x + marker.region.width / 2) * 100}%, calc(100% - clamp(0.85rem, 2.1cqi, 1.3rem)))`,
                top: `${(marker.region.y + marker.region.height / 2) * 100}%`,
              }
            : region && {
                left: `${region.x * 100}%`,
                top: `${region.y * 100}%`,
              }
        }
        onClick={() => void controller.toggleShortcut(resolved, marker)}
      >
        <ControlIcon name={active ? "pause" : "play"} />
        {marker ? number && <span>{number}</span> : !region && track.label}
      </button>
    );
  }

  const positioned = clips.flatMap((track) =>
    track.markers
      ? track.markers.map((marker, index) => button(track, marker, index))
      : track.region
        ? [button(track)]
        : [],
  );

  if (positioned.length === 0) return null;
  return <>{positioned}</>;
}
