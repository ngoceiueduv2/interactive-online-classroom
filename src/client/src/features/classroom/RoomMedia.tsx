import type { Classroom } from "./Classroom";
import type { RoomWords } from "./roomLanguage";
import styles from "../../classroom.module.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ControlIcon } from "./ControlIcon";
import { AudioMeter } from "../media/AudioMeter";
import { PeerRecording } from "../recording/RecordingControl";
export function Media({
  stream,
  muted = false,
  audio = false,
  unblockLabel = "Bấm để nghe tiếng người còn lại",
}: {
  stream?: MediaStream;
  muted?: boolean;
  audio?: boolean;
  unblockLabel?: string;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.srcObject = stream ?? null;
    // After a reload Chrome may refuse sound until the user interacts with the page.
    if (audio && stream)
      element.play().then(
        () => setBlocked(false),
        (error: unknown) =>
          setBlocked(
            error instanceof DOMException && error.name === "NotAllowedError",
          ),
      );
  }, [stream, audio]);
  if (audio)
    return (
      <>
        <audio
          ref={(node) => {
            ref.current = node;
          }}
          autoPlay
        />
        {blocked && (
          <button
            type="button"
            className={styles.unmuteAudio}
            onClick={() =>
              void ref.current?.play().then(
                () => setBlocked(false),
                () => undefined,
              )
            }
          >
            {unblockLabel}
          </button>
        )}
      </>
    );
  return (
    <video
      ref={(node) => {
        ref.current = node;
      }}
      autoPlay
      playsInline
      muted={muted}
    />
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span className={styles.avatar} aria-hidden="true">
      {name.trim().split(/\s+/).at(-1)?.slice(0, 1).toLocaleUpperCase("vi")}
    </span>
  );
}

export function ParticipantTiles({
  classroom,
  view,
  text,
  connected,
  mine,
  other,
  mineSharing,
  peerSharing,
  status,
  languagePicker,
}: {
  classroom: Classroom;
  view: ReturnType<Classroom["snapshot"]>;
  text: RoomWords;
  connected: boolean;
  mine: string;
  other: string;
  mineSharing: boolean;
  peerSharing: boolean;
  status: string;
  languagePicker: ReactNode;
}) {
  return (
    <>
      <div className={styles.statusLine}>
        <div className={styles.status} role="status">
          <i aria-hidden="true" className={connected ? styles.online : ""} />
          <span>{status}</span>
        </div>
        {languagePicker}
      </div>
      <div className={styles.participantList}>
        <div className={styles.tile}>
          <div>
            {view.camera && !mineSharing ? (
              <Media stream={view.camera} muted />
            ) : (
              <Avatar name={mine} />
            )}
          </div>
          <footer>
            <span title={mine}>
              {mine} <small>({text.you})</small>
            </span>
            <AudioMeter
              activity={classroom.audioActivity}
              slot="local"
              label={text.audioLevel(mine)}
            />
          </footer>
        </div>
        <div className={styles.tile}>
          <div>
            {connected && view.remoteVideo && !peerSharing ? (
              <Media stream={view.remoteVideo} muted />
            ) : (
              <Avatar name={other} />
            )}
          </div>
          <footer>
            <span title={other}>{other}</span>
            <PeerRecording
              recorder={classroom.recording}
              text={text}
              name={other}
            />
            <AudioMeter
              activity={classroom.audioActivity}
              slot="remote"
              label={text.audioLevel(other)}
            />
          </footer>
        </div>
      </div>
    </>
  );
}

export function StageMedia({
  sharing,
  stage,
  reading,
  mineSharing,
  hasBook,
  text,
  other,
  videoPaused,
  switchStage,
  toggle,
}: {
  sharing: boolean;
  stage: MediaStream | undefined;
  reading: boolean;
  mineSharing: boolean;
  hasBook: boolean;
  text: RoomWords;
  other: string;
  videoPaused: boolean;
  switchStage: string;
  toggle: () => void;
}) {
  return (
    <>
      {" "}
      {sharing && stage && !reading ? (
        <Media
          key={mineSharing ? "local-share" : "remote-share"}
          stream={stage}
          muted
        />
      ) : !reading ? (
        <div className={styles.empty}>
          <h2>{sharing ? text.openingScreen : text.screen}</h2>
          {!sharing && !hasBook && <p>{text.noDocument}</p>}
        </div>
      ) : null}
      {sharing && (
        <div className={styles.badge} data-reading={reading}>
          {mineSharing ? text.myShare : text.otherShare(other)}
          {mineSharing && videoPaused ? " · " + text.paused : ""}
          {hasBook && (
            <button type="button" onClick={toggle}>
              <ControlIcon name={reading ? "screen" : "book"} />
              {switchStage}
            </button>
          )}
        </div>
      )}
    </>
  );
}
