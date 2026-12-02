import { useId, useState } from "react";
import type { LessonAudio } from "./contracts";
import styles from "./reader.module.css";

export function PageAudio({
  clips,
  manifestPath,
  language,
}: {
  clips: LessonAudio[];
  manifestPath: string;
  language: "vi" | "en";
}) {
  const [open, setOpen] = useState(false);
  const [index, select] = useState(0);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const selected = clips[index];
  const folder = manifestPath.slice(0, manifestPath.lastIndexOf("/") + 1);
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
