import { useId, useRef, useState } from "react";
import type { LessonVideo } from "./contracts";
import { useMediaAudioTrack } from "./useMediaAudioTrack";
import styles from "./reader.module.css";

type Props = {
  clips: LessonVideo[];
  manifestPath: string;
  language: "vi" | "en";
  onTrack?: (track: MediaStreamTrack | null) => void;
};

export function PageVideo({ clips, manifestPath, language, onTrack }: Props) {
  const [selected, setSelected] = useState<LessonVideo>();
  const opener = useRef<HTMLButtonElement>(null);
  const label = language === "vi" ? "Xem video" : "Watch video";
  return (
    <>
      {clips.map((clip) => (
        <button
          key={clip.id}
          type="button"
          aria-label={label + " · " + clip.label}
          aria-haspopup="dialog"
          title={clip.label}
          onClick={(event) => {
            opener.current = event.currentTarget;
            setSelected(clip);
          }}
        >
          {clips.length === 1 ? "Video" : clip.label}
        </button>
      ))}
      {selected && (
        <VideoPanel
          key={selected.id}
          clip={selected}
          src={
            manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1) +
            selected.file
          }
          language={language}
          onTrack={onTrack}
          close={() => {
            setSelected(undefined);
            opener.current?.focus();
          }}
        />
      )}
    </>
  );
}

function VideoPanel({
  clip,
  src,
  language,
  onTrack,
  close,
}: Pick<Props, "language" | "onTrack"> & {
  clip: LessonVideo;
  src: string;
  close: () => void;
}) {
  const title = useId();
  const player = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useMediaAudioTrack(player, onTrack);
  return (
    <dialog
      open
      className={styles.videoPanel}
      aria-labelledby={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <div className={styles.videoTitle}>
        <strong id={title}>{clip.label}</strong>
        <button type="button" onClick={close} autoFocus>
          {language === "vi" ? "Đóng video" : "Close video"}
        </button>
      </div>
      <video
        ref={player}
        src={src}
        controls
        playsInline
        preload="none"
        aria-label={clip.label}
        onError={() => setFailed(true)}
      />
      {failed && (
        <div role="alert">
          {language === "vi"
            ? "Chưa mở được video."
            : "Could not open the video."}{" "}
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              player.current?.load();
            }}
          >
            {language === "vi" ? "Thử lại" : "Retry"}
          </button>
        </div>
      )}
    </dialog>
  );
}
