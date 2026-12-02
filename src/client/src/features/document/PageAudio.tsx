import { useEffect, useId, useRef, useState } from "react";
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
  const [open, setOpen] = useState(false);
  const [index, select] = useState(0);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const id = useId();
  const selected = clips[index];
  const folder = manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1);
  const player = useRef<HTMLAudioElement>(null);
  const shared = useRef(false);
  const clip = cue?.clipId;
  const playing = cue?.playing === true;
  const sharedAt = cue?.at;
  const position = cue?.position ?? 0;

  useEffect(() => {
    if (!clip) return;
    const track = clips.findIndex((item) => item.id === clip);
    if (track < 0) return;
    setOpen(true);
    select(track);
  }, [clips, clip]);

  useEffect(() => {
    const audio = player.current;
    if (!audio) return;
    if (sharedAt === undefined) {
      if (shared.current) audio.pause();
      shared.current = false;
      setBlocked(false);
      return;
    }
    if (selected.id !== clip) return;
    shared.current = true;
    let present = true;
    const seek = () => {
      const delay = playing ? Math.max(0, (Date.now() - sharedAt) / 1000) : 0;
      audio.currentTime = Math.min(audio.duration, position + delay);
    };
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
    else audio.addEventListener("loadedmetadata", seek, { once: true });
    setBlocked(false);
    if (playing)
      void audio.play().catch(() => {
        if (present) setBlocked(true);
      });
    else audio.pause();
    return () => {
      present = false;
      audio.removeEventListener("loadedmetadata", seek);
    };
  }, [clip, open, playing, position, selected.id, sharedAt]);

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
        disabled={playing}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setOpen(!open);
          setFailed(false);
        }}
      >
        {language === "vi" ? "Nghe audio" : "Listen"}
      </button>
      {onListen && (
        <button
          type="button"
          onClick={() => {
            const next = !(playing && clip === selected.id);
            setFailed(false);
            void onListen(
              selected.id,
              next,
              player.current?.currentTime ?? 0,
            ).catch(() => setFailed(true));
          }}
        >
          {playing && clip === selected.id
            ? language === "vi"
              ? "Tạm dừng cả lớp"
              : "Pause for everyone"
            : language === "vi"
              ? "Cả lớp nghe"
              : "Play for everyone"}
        </button>
      )}
      {open && (
        <div id={id} className={styles.audioPlayer}>
          <select
            aria-label={
              language === "vi" ? "Chọn đoạn nghe" : "Choose audio track"
            }
            value={index}
            disabled={playing}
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
            onEnded={() => {
              if (playing && onListen)
                void onListen(selected.id, false, 0).catch(() =>
                  setFailed(true),
                );
            }}
          />
          {blocked && (
            <button
              type="button"
              onClick={() => {
                void player.current
                  ?.play()
                  .then(() => setBlocked(false))
                  .catch(() => setFailed(true));
              }}
            >
              {language === "vi" ? "Phát bài nghe" : "Play lesson audio"}
            </button>
          )}
        </div>
      )}
      {failed && (
        <span role="alert">
          {language === "vi" ? "Không mở được audio." : "Could not open audio."}
        </span>
      )}
    </div>
  );
}
