import { useSyncExternalStore } from "react";
import { ControlIcon } from "../classroom/ControlIcon";
import type {
  LessonAudioController,
  PlaybackRate,
} from "./LessonAudioController";
import type { Role } from "./learningTypes";
import styles from "./reading.module.css";

const RATES: PlaybackRate[] = [0.75, 0.85, 1, 1.15, 1.25];

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

type Props = {
  controller: LessonAudioController;
  language: "vi" | "en";
  role: Role;
  selfStudy: boolean;
  hasSentences: boolean;
  onJumpPage?: (pageId: string) => void;
};

export function AudioTaskbar({
  controller,
  language,
  role,
  selfStudy,
  hasSentences,
  onJumpPage,
}: Props) {
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot);
  if (state.tracks.length === 0) return null;

  const active =
    state.tracks.find((item) => item.track.id === state.activeTrackId) ??
    state.tracks[0];
  const segments = active.track.segments ?? [];
  const showSentenceControls = hasSentences && state.hasSentences;
  const lockedByTeacher = role === "student" && !selfStudy;
  const maxTime =
    state.duration > 0 ? state.duration : (state.activeRange?.endSec ?? 0);

  return (
    <div
      className={styles.taskbar}
      role="region"
      aria-label={
        language === "vi" ? "Thanh điều khiển đọc" : "Audio reading taskbar"
      }
      data-testid="audio-taskbar"
    >
      <div className={styles.taskbarGroup}>
        {state.tracks.length > 1 ? (
          <select
            aria-label={language === "vi" ? "Chọn bài nghe" : "Select track"}
            value={active.track.id}
            disabled={lockedByTeacher}
            onChange={(event) => controller.selectTrack(event.target.value)}
          >
            {state.tracks.map((item) => (
              <option key={item.track.id} value={item.track.id}>
                {item.track.label}
              </option>
            ))}
          </select>
        ) : (
          <span className={styles.trackBadge}>{active.track.label}</span>
        )}
        {active.fromAdjacentPage && (
          <button
            type="button"
            className={styles.originBadge}
            title={
              language === "vi"
                ? "Audio tiếp tục từ trang trước — bấm để quay lại"
                : "Audio continues from previous page — click to return"
            }
            onClick={() => onJumpPage?.(active.originPageId)}
          >
            {language === "vi" ? "Trang " : "Page "}
            {active.originPageLabel ?? active.originPageId}
          </button>
        )}
      </div>

      <div className={styles.taskbarGroup}>
        <div className={styles.transportCluster}>
          {showSentenceControls && (
            <button
              type="button"
              aria-label={language === "vi" ? "Câu trước" : "Previous sentence"}
              title={language === "vi" ? "Câu trước" : "Previous sentence"}
              data-testid="audio-prev-sentence"
              disabled={lockedByTeacher}
              onClick={() => void controller.stepSentence(-1)}
            >
              ⏮
            </button>
          )}
          <button
            type="button"
            className={styles.playPrimary}
            data-testid="audio-taskbar-play"
            aria-pressed={state.playing}
            aria-label={
              state.playing
                ? language === "vi"
                  ? "Dừng phát"
                  : "Stop audio"
                : language === "vi"
                  ? "Phát bài đọc"
                  : "Play audio"
            }
            disabled={lockedByTeacher}
            onClick={() => void controller.togglePlay()}
          >
            <ControlIcon name={state.playing ? "pause" : "play"} />
            <span>
              {state.playing
                ? language === "vi"
                  ? "Dừng"
                  : "Stop"
                : language === "vi"
                  ? "Phát"
                  : "Play"}
            </span>
          </button>
          {showSentenceControls && (
            <button
              type="button"
              aria-label={language === "vi" ? "Câu tiếp" : "Next sentence"}
              title={language === "vi" ? "Câu tiếp" : "Next sentence"}
              data-testid="audio-next-sentence"
              disabled={lockedByTeacher}
              onClick={() => void controller.stepSentence(1)}
            >
              ⏭
            </button>
          )}
        </div>

        <div className={styles.scrubberWrap}>
          <input
            type="range"
            className={styles.scrubber}
            aria-label={language === "vi" ? "Vị trí phát" : "Audio position"}
            min={0}
            max={maxTime > 0 ? maxTime : 1}
            step={0.1}
            value={Math.min(maxTime > 0 ? maxTime : 1, state.currentTime)}
            disabled={lockedByTeacher || maxTime <= 0}
            onChange={(event) =>
              void controller.seekTo(Number(event.currentTarget.value))
            }
          />
          <span className={styles.timeText}>
            {formatClock(state.currentTime)}
            {maxTime > 0 ? ` / ${formatClock(maxTime)}` : ""}
          </span>
        </div>
      </div>

      {segments.length > 0 && (
        <div className={styles.taskbarGroup}>
          <select
            aria-label={
              language === "vi" ? "Chọn đoạn đọc" : "Select passage segment"
            }
            data-testid="audio-segment-select"
            value={state.selectedSegmentId}
            disabled={lockedByTeacher}
            onChange={(event) =>
              void controller.selectSegment(event.target.value, true)
            }
          >
            <option value="all">
              {language === "vi" ? "Cả bài" : "Full track"}
            </option>
            {segments.map((segment) => (
              <option key={segment.id} value={segment.id}>
                {segment.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {showSentenceControls && (
        <div
          className={styles.modeSwitch}
          role="group"
          aria-label={language === "vi" ? "Chế độ đọc" : "Reading mode"}
        >
          <button
            type="button"
            data-testid="audio-full-mode"
            aria-pressed={!state.sentenceMode}
            disabled={lockedByTeacher}
            onClick={() => controller.setSentenceMode(false)}
          >
            {language === "vi" ? "Đọc cả bài" : "Full passage"}
          </button>
          <button
            type="button"
            data-testid="audio-sentence-mode"
            aria-pressed={state.sentenceMode}
            disabled={lockedByTeacher}
            onClick={() => controller.setSentenceMode(true)}
          >
            {language === "vi" ? "Đọc từng câu" : "By sentence"}
          </button>
        </div>
      )}

      <div className={styles.taskbarGroup}>
        <select
          aria-label={language === "vi" ? "Tốc độ đọc" : "Playback speed"}
          data-testid="audio-speed-select"
          value={state.rate}
          disabled={lockedByTeacher}
          onChange={(event) =>
            controller.setRate(Number(event.target.value) as PlaybackRate)
          }
        >
          {RATES.map((rate) => (
            <option key={rate} value={rate}>
              {rate}x
            </option>
          ))}
        </select>
      </div>

      {lockedByTeacher && state.playing && (
        <span className={styles.statusNote}>
          {language === "vi" ? "Đang nghe theo giáo viên" : "Following teacher"}
        </span>
      )}

      {state.blocked && (
        <button
          type="button"
          onClick={() => void controller.resumeBlocked()}
          data-testid="audio-unblock-btn"
        >
          <ControlIcon name="play" />
          {language === "vi" ? "Bật bài nghe" : "Enable lesson audio"}
        </button>
      )}

      {state.failed && (
        <span role="alert" className={styles.errorNote}>
          {language === "vi" ? "Không mở được audio." : "Could not open audio."}
        </span>
      )}
    </div>
  );
}
