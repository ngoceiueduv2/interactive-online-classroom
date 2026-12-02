import { useSyncExternalStore } from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import type { LocalRecorder } from "./LocalRecorder";
import styles from "./recordingControl.module.css";

type Props = { recorder: LocalRecorder; text: RoomWords };

function useRecording(recorder: LocalRecorder) {
  return useSyncExternalStore(recorder.subscribe, recorder.snapshot);
}

export function RecordButton({ recorder, text }: Props) {
  const { phase, available, legacyServer } = useRecording(recorder);
  const words = text.recording;
  const active = phase === "recording";
  const busy =
    phase === "choosing" || phase === "starting" || phase === "saving";
  const label = active
    ? words.stop
    : phase === "ready"
      ? words.pickScreen
      : words.title;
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
      disabled={!active && (!available || busy)}
      onClick={() => (active ? recorder.stop() : void recorder.record())}
    >
      <span className={styles.glyph} aria-hidden="true" />
      <span>{active ? words.stopShort : label}</span>
    </button>
  );
}

export function RecordingFolderButton({ recorder, text }: Props) {
  const { phase, folderName, available } = useRecording(recorder);
  if (!folderName || !available || !["idle", "saved", "failed"].includes(phase))
    return null;
  return (
    <button
      type="button"
      className={styles.folder}
      title={text.recording.changeFolder + " · " + folderName}
      aria-label={text.recording.changeFolder}
      onClick={() => void recorder.changeFolder()}
    >
      <span aria-hidden="true" />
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
  const { phase, error } = useRecording(recorder);
  const words = text.recording;
  const message = error
    ? words.errors[error]
    : phase === "saving"
      ? words.saving
      : phase === "saved"
        ? words.saved
        : phase === "ready"
          ? words.continueScreen
          : phase === "starting"
            ? words.allowScreen
            : "";
  return message ? (
    <p className={styles.result} role={error ? "alert" : "status"}>
      {message}
    </p>
  ) : null;
}
