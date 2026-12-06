import { useSyncExternalStore } from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import type { LocalRecorder } from "./LocalRecorder";
import { formatRecordingSize } from "./recordingSize";
import styles from "./recordingControl.module.css";

type Props = { recorder: LocalRecorder; text: RoomWords };

function useRecording(recorder: LocalRecorder) {
  return useSyncExternalStore(recorder.subscribe, recorder.snapshot);
}

export function RecordButton({ recorder, text }: Props) {
  const { phase, available, legacyServer, recovering } = useRecording(recorder);
  const words = text.recording;
  const active = phase === "recording";
  const busy = phase === "starting" || phase === "saving";
  const label = active ? words.stop : words.title;
  return (
    <button
      type="button"
      className={styles.button}
      data-recording={active}
      title={
        legacyServer
          ? words.legacyServer
          : active
            ? words.live + " · " + label
            : words.details
      }
      aria-description={
        legacyServer ? words.legacyServer : active ? undefined : words.details
      }
      aria-label={label}
      disabled={!active && (!available || busy || recovering)}
      onClick={() => (active ? recorder.stop() : void recorder.record())}
    >
      <span className={styles.glyph} aria-hidden="true" />
    </button>
  );
}

export function CloudRecordButton({
  recorder,
  text,
  enabled,
  onStart,
}: Props & { enabled: boolean; onStart: () => void }) {
  const { phase, available, canEnableCloud, recovering } =
    useRecording(recorder);
  const recording = phase === "recording";
  const busy =
    recovering ||
    phase === "starting" ||
    phase === "waiting" ||
    recording ||
    phase === "paused" ||
    phase === "saving";
  const title = !enabled
    ? "Lớp chưa bật ghi Drive"
    : recording
      ? text.recording.live
      : canEnableCloud && !available
        ? "Bật ghi cho lớp và chọn Toàn màn hình"
        : "Chọn Toàn màn hình để ghi tự động";
  return (
    <button
      type="button"
      title={title}
      className={styles.button}
      data-cloud="true"
      data-recording={recording}
      disabled={!enabled || busy || (!available && !canEnableCloud)}
      onClick={onStart}
    >
      <span className={styles.glyph} aria-hidden="true" />
      {text.recording.title}
    </button>
  );
}

export function PeerRecording({
  recorder,
  text,
  name,
}: Props & { name: string }) {
  const { peerRecording } = useRecording(recorder);
  const label = text.recording.peerRecording(name);
  return (
    <span className={styles.peerStatus} role="status" aria-atomic="true">
      {peerRecording && (
        <span
          className={styles.peerGlyph}
          role="img"
          aria-label={label}
          title={label}
        />
      )}
    </span>
  );
}

export function RecordingResult({ recorder, text }: Props) {
  const {
    phase,
    error,
    draft,
    recovering,
    backupLink,
    cloud,
    canEnableCloud,
    available,
    cloudBytes,
    localBytes,
    driveIssue,
    driveYielding,
    pendingParts,
    partial,
    screenEnded,
    audioWarning,
    seconds,
  } = useRecording(recorder);
  if (cloud || canEnableCloud) {
    const active = phase === "recording" || phase === "paused";
    const message = recovering
      ? "Đang khôi phục bản ghi…"
      : phase === "starting"
        ? text.recording.allowScreen
        : phase === "waiting"
          ? "Đã chọn màn hình. Ghi tự động khi học sinh vào lớp."
          : phase === "paused"
            ? "Đã tạm dừng ghi. Ghi tiếp khi cả hai kết nối lại."
            : phase === "saving"
              ? "Đang đồng bộ bản ghi lên Drive…"
              : active
                ? `Đang ghi buổi dạy · ${localBytes ? "Máy " + formatRecordingSize(localBytes) : "chờ dữ liệu từ Chrome"} · ${cloudBytes ? "Drive đã nhận " + formatRecordingSize(cloudBytes) : "Drive đang chờ dữ liệu đầu tiên"}`
                : partial
                  ? "Drive đã chốt phần nhận được. Bản trên máy có thể chứa thêm phần cuối."
                  : phase === "requested" || phase === "recovered"
                    ? "Đã lưu bản ghi lên Drive."
                    : error
                      ? text.recording.errors[error]
                      : available || canEnableCloud
                        ? "Chọn Toàn màn hình trên Chrome để ghi tự động."
                        : undefined;
    if (!message) return null;
    return (
      <div className={styles.result}>
        {screenEnded && (
          <p role="alert">
            Chrome đã dừng chia sẻ màn hình. Khi lưu xong, bấm Ghi hình để tiếp
            tục buổi học.
          </p>
        )}
        {active && audioWarning && (
          <p role="alert">
            {text.recording.audioWarning}{" "}
            <button type="button" onClick={() => recorder.reconnectAudio()}>
              {text.recording.repairAudio}
            </button>
          </p>
        )}
        <span role="status">{message}</span>{" "}
        {active && (
          <span>
            {" "}
            · {text.recording.recordedSource} ·{" "}
            {new Date((seconds ?? 0) * 1000).toISOString().slice(11, 19)}{" "}
          </span>
        )}
        {phase === "requested" && error && (
          <p role="alert">{text.recording.errors[error]}</p>
        )}
        {!!pendingParts && (active || phase === "saving") && (
          <span role="status">
            {pendingParts} đoạn đang chờ Drive xác nhận.{" "}
          </span>
        )}
        {(active || phase === "saving") &&
          (localBytes ?? 0) > (cloudBytes ?? 0) && (
            <span>
              {text.recording.pendingBytes(
                formatRecordingSize((localBytes ?? 0) - (cloudBytes ?? 0)),
              )}
            </span>
          )}
        {(active || phase === "saving") && driveIssue && (
          <span role="status">{text.recording.driveIssues[driveIssue]}</span>
        )}{" "}
        {(active || phase === "saving") && driveYielding && (
          <span role="status">Đang hoãn tải lên để ưu tiên âm thanh.</span>
        )}
        {(error === "write" || error === "download") &&
          available &&
          !recovering && (
            <button type="button" onClick={() => void recorder.recoverOnJoin()}>
              Thử tải bản ghi dở
            </button>
          )}
        {partial && backupLink && (
          <a href={backupLink.url} download={backupLink.name}>
            Tải bản ghi trên máy
          </a>
        )}{" "}
        {(error || partial) && draft && !recovering && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Xóa bản ghi dở trên thiết bị?"))
                void recorder.discardDraft();
            }}
          >
            Xóa bản ghi dở
          </button>
        )}
      </div>
    );
  }
  const words = text.recording;
  const message = error
    ? words.errors[error]
    : phase === "saving"
      ? words.saving
      : phase === "requested"
        ? words.requested
        : phase === "recovered"
          ? words.recovered
          : phase === "starting"
            ? words.allowScreen
            : "";
  const canRecover =
    draft && ["idle", "requested", "recovered", "failed"].includes(phase);
  if (!message && !canRecover) return null;
  return (
    <div className={styles.result}>
      {message && <div role={error ? "alert" : "status"}>{message}</div>}
      {canRecover && (
        <div className={styles.draftActions}>
          {backupLink && !recovering && (
            <a
              href={backupLink.url}
              download={backupLink.name}
              onClick={() => recorder.backupRequested()}
              title={draft.name}
            >
              {words.recover}
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              if (window.confirm(words.confirmDiscard(draft.name)))
                void recorder.discardDraft();
            }}
            disabled={recovering}
          >
            {words.discard}
          </button>
        </div>
      )}
    </div>
  );
}
