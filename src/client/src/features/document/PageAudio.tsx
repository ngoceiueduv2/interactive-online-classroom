import { useEffect, useId, useRef, useState } from "react";
import type { LessonAudio } from "./contracts";
import styles from "./reader.module.css";

export function PageAudio({
  clips,
  manifestPath,
  language,
  onTrack,
}: {
  clips: LessonAudio[];
  manifestPath: string;
  language: "vi" | "en";
  onTrack?: (track: MediaStreamTrack | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [index, select] = useState(0);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const selected = clips[index];
  const folder = manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1);
  const player = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const audio = player.current as
      (HTMLAudioElement & { captureStream?: () => MediaStream }) | null;
    if (!audio?.captureStream || !onTrack) return;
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
    if (!audio.paused) start();
    return () => {
      audio.removeEventListener("playing", start);
      audio.removeEventListener("pause", sync);
      audio.removeEventListener("ended", sync);
      stream?.removeEventListener("addtrack", sync);
      stream?.removeEventListener("removetrack", sync);
      stream?.getTracks().forEach((track) => track.stop());
      onTrack(null);
    };
  }, [onTrack, open, selected.id]);
  return (
    <div className={styles.pageAudio}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setOpen(!open);
          setFailed(false);
        }}
      >
        {language === "vi" ? "Nghe audio" : "Listen"}
      </button>
      {open && (
        <div id={id} className={styles.audioPlayer}>
          <select
            aria-label={
              language === "vi" ? "Chọn đoạn nghe" : "Choose audio track"
            }
            value={index}
            onChange={(event) => {
              select(Number(event.target.value));
              setFailed(false);
            }}
          >
            {clips.map((clip, position) => (
              <option key={clip.id} value={position}>
                {clip.label}
              </option>
            ))}
          </select>
          <audio
            ref={player}
            key={selected.id}
            controls
            preload="none"
            aria-label={selected.label}
            src={folder + selected.file}
            onError={() => setFailed(true)}
          />
          {failed && (
            <span role="alert">
              {language === "vi"
                ? "Không mở được audio."
                : "Could not open audio."}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
