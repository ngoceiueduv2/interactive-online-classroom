import { useEffect, useRef, useState } from "react";
import { ControlIcon } from "../classroom/ControlIcon";
import type { LessonAudio } from "./contracts";
import type { ListeningCue } from "./LiveStudy";
import styles from "./reader.module.css";

export function PageAudio({
  clips,
  manifestPath,
  language,
  onTrack,
  cue,
  onListen,
}: {
  clips: LessonAudio[];
  manifestPath: string;
  language: "vi" | "en";
  onTrack?: (track: MediaStreamTrack | null) => void;
  cue?: ListeningCue;
  onListen?: (
    clipId: string,
    playing: boolean,
    position: number,
  ) => Promise<void>;
}) {
  const player = useRef<HTMLAudioElement>(null);
  const current = useRef<string | undefined>(undefined);
  const shared = useRef(false);
  const [playing, setPlaying] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const folder = manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1);
  const cueTrack = cue?.clipId;
  const cuePlaying = cue?.playing;
  const cueAt = cue?.at;
  const cuePosition = cue?.position ?? 0;
  const controlsClassAudio = !!onListen;

  useEffect(() => {
    const audio = player.current!;
    if (cueAt === undefined) {
      if (shared.current) audio.pause();
      shared.current = false;
      setBlocked(false);
      return;
    }
    const track = clips.find(({ id }) => id === cueTrack);
    if (!track) return;
    if (controlsClassAudio && current.current === track.id) return;
    shared.current = true;
    if (current.current !== track.id) {
      current.current = track.id;
      audio.src = folder + track.file;
    }
    let active = true;
    const seek = () => {
      const elapsed = cuePlaying ? Math.max(0, (Date.now() - cueAt) / 1000) : 0;
      audio.currentTime = Math.min(audio.duration, cuePosition + elapsed);
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
    else audio.addEventListener("loadedmetadata", seek, { once: true });
    setBlocked(false);
    if (cuePlaying)
      void audio.play().catch(() => {
        if (active) setBlocked(true);
      });
    else audio.pause();
    return () => {
      active = false;
      audio.removeEventListener("loadedmetadata", seek);
    };
  }, [
    clips,
    cueTrack,
    cuePlaying,
    cueAt,
    cuePosition,
    controlsClassAudio,
    folder,
  ]);

  useEffect(() => {
    const audio = player.current as HTMLAudioElement & {
      captureStream?: () => MediaStream;
    };
    if (!audio.captureStream || !onTrack) return;
    let stream: MediaStream | undefined;
    const sync = () =>
      onTrack(
        !audio.paused && !audio.ended
          ? (stream
              ?.getAudioTracks()
              .find((track) => track.readyState === "live") ?? null)
          : null,
      );
    const start = () => {
      if (!stream) {
        try {
          stream = audio.captureStream?.();
        } catch {
          return;
        }
        stream?.addEventListener("addtrack", sync);
        stream?.addEventListener("removetrack", sync);
      }
      sync();
    };
    audio.addEventListener("playing", start);
    audio.addEventListener("pause", sync);
    audio.addEventListener("ended", sync);
    return () => {
      audio.removeEventListener("playing", start);
      audio.removeEventListener("pause", sync);
      audio.removeEventListener("ended", sync);
      stream?.removeEventListener("addtrack", sync);
      stream?.removeEventListener("removetrack", sync);
      stream?.getTracks().forEach((track) => track.stop());
      onTrack(null);
    };
  }, [onTrack]);

  async function toggle(track: LessonAudio) {
    const audio = player.current!;
    const resumeShared =
      cue?.playing === true && blocked && cue.clipId === track.id;
    const start = resumeShared || current.current !== track.id || audio.paused;
    setFailed(false);
    try {
      if (!start) audio.pause();
      else {
        if (current.current !== track.id) {
          current.current = track.id;
          audio.src = folder + track.file;
        }
        if (resumeShared && Number.isFinite(audio.duration))
          audio.currentTime = Math.min(
            audio.duration,
            cue.position + Math.max(0, (Date.now() - cue.at) / 1000),
          );
        await audio.play();
        if (current.current !== track.id || audio.paused) return;
        setBlocked(false);
      }
      await onListen?.(track.id, start, audio.currentTime);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setFailed(true);
    }
  }

  const buttons = clips.map((track) => {
    const active = playing === track.id;
    const label = `${active ? (language === "vi" ? "Tạm dừng" : "Pause") : language === "vi" ? "Phát" : "Play"} ${track.label}`;
    return (
      <button
        key={track.id}
        type="button"
        className={styles.audioButton}
        data-audio-region={!!track.region}
        data-track={track.id}
        aria-label={label}
        title={label}
        aria-pressed={active}
        disabled={
          !controlsClassAudio &&
          cue?.playing &&
          (!blocked || cue.clipId !== track.id)
        }
        style={
          track.region && {
            left: `${track.region.x * 100}%`,
            top: `${track.region.y * 100}%`,
          }
        }
        onClick={() => void toggle(track)}
      >
        <ControlIcon name={active ? "pause" : "play"} />
        {!track.region && track.label}
      </button>
    );
  });

  return (
    <>
      <audio
        ref={player}
        data-lesson-audio
        preload="none"
        onPlaying={() => setPlaying(current.current)}
        onPause={() => setPlaying(undefined)}
        onError={() => setFailed(true)}
        onEnded={() => {
          setPlaying(undefined);
          if (current.current)
            void onListen?.(current.current, false, 0).catch(() =>
              setFailed(true),
            );
        }}
      />
      {buttons.filter((_, index) => clips[index].region)}
      {(buttons.some((_, index) => !clips[index].region) ||
        failed ||
        blocked) && (
        <div className={styles.audioStrip}>
          {buttons.filter((_, index) => !clips[index].region)}
          {blocked &&
            clips.some((track) => track.id === cue?.clipId && track.region) && (
              <button
                type="button"
                className={styles.audioButton}
                onClick={() => {
                  const track = clips.find(({ id }) => id === cue?.clipId);
                  if (track) void toggle(track);
                }}
              >
                <ControlIcon name="play" />
                {language === "vi" ? "Bật bài nghe" : "Enable lesson audio"}
              </button>
            )}
          {failed && (
            <span role="alert">
              {language === "vi"
                ? "Không mở được audio."
                : "Could not open audio."}
            </span>
          )}
        </div>
      )}
    </>
  );
}
