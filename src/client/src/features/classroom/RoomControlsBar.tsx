import type { Classroom } from "./Classroom";
import type { RoomWords, RoomLanguage } from "./roomLanguage";
import styles from "../../classroom.module.css";
import { ControlIcon } from "./ControlIcon";
import { AudioMeter } from "../media/AudioMeter";
import { DeviceControl } from "../media/DeviceControl";
import {
  CloudRecordButton,
  RecordButton,
  RecordingResult,
} from "../recording/RecordingControl";
export function RoomControlsBar({
  classroom,
  view,
  text,
  language,
  connected,
  mineSharing,
  peerSharing,
  openSettings,
  settingsOpen,
}: {
  classroom: Classroom;
  view: ReturnType<Classroom["snapshot"]>;
  text: RoomWords;
  language: RoomLanguage;
  connected: boolean;
  mineSharing: boolean;
  peerSharing: boolean;
  openSettings: () => void;
  settingsOpen: boolean;
}) {
  const settings = language === "vi" ? "Cài đặt lớp học" : "Classroom settings";
  return (
    <div className={styles.dock}>
      <RecordingResult
        recorder={classroom.recording}
        text={text}
        constrained={view.constrained}
      />
      <nav className={styles.toolbar} aria-label={text.controls}>
        {view.linkOffline && (
          <button type="button" onClick={() => void classroom.reconnect()}>
            {language === "vi" ? "Kết nối lại" : "Reconnect"}
          </button>
        )}
        <DeviceControl
          kind="mic"
          text={text}
          input={view.inputs.mic}
          meter={
            <AudioMeter
              activity={classroom.audioActivity}
              slot="local"
              label={text.inputLevel}
            />
          }
          active={!view.muted}
          disabled={view.phase !== "joined"}
          toggle={() => void classroom.toggleMic()}
          refresh={() => void classroom.refreshInputs()}
          allowList={() => void classroom.allowInputList("mic")}
          select={(id) => void classroom.selectInput("mic", id)}
        />
        <DeviceControl
          kind="camera"
          text={text}
          input={view.inputs.camera}
          active={!!view.camera}
          disabled={view.phase !== "joined"}
          toggleDisabled={mineSharing}
          toggle={() => void classroom.toggleCamera()}
          refresh={() => void classroom.refreshInputs()}
          allowList={() => void classroom.allowInputList("camera")}
          select={(id) => void classroom.selectInput("camera", id)}
        />
        {mineSharing ? (
          <button
            className={styles.primary}
            aria-label={text.stopShare}
            title={text.stopShare}
            onClick={() => void classroom.stopShare()}
          >
            <ControlIcon name="screen" off />
          </button>
        ) : (
          <button
            aria-label={view.picking ? text.picking : text.share}
            title={view.picking ? text.picking : text.share}
            disabled={!connected || peerSharing || view.picking}
            onClick={() => void classroom.startShare()}
          >
            <ControlIcon name="share" />
          </button>
        )}
        {view.recordingPolicy?.legacyLocal && (
          <RecordButton recorder={classroom.recording} text={text} />
        )}
        {view.recordingPolicy?.configured && view.room?.role === "teacher" && (
          <CloudRecordButton
            recorder={classroom.recording}
            text={text}
            enabled={
              view.recordingPolicy.cloud ||
              view.recordingPolicy.teacherCanEnable === true
            }
            onStart={() => void classroom.startCloudRecording()}
          />
        )}
        <button
          type="button"
          aria-label={settings}
          title={settings}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          onClick={openSettings}
        >
          <ControlIcon name="settings" />
        </button>
        <button
          className={styles.leave}
          aria-label={text.leave}
          title={text.leave}
          onClick={() => void classroom.leave()}
        >
          <ControlIcon name="hangup" />
        </button>
      </nav>
    </div>
  );
}
