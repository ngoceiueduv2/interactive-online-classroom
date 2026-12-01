import { useSyncExternalStore } from "react";
import type { RoomWords } from "../classroom/roomLanguage";
import type { LocalRecorder } from "./LocalRecorder";
import styles from "./recordingPanel.module.css";

export function RecordingPanel({
  recorder,
  text,
  resultOnly = false,
}: {
  recorder: LocalRecorder;
  text: RoomWords;
  resultOnly?: boolean;
}) {
  const state = useSyncExternalStore(recorder.subscribe, recorder.snapshot);
  const words = text.recording;
  if (resultOnly) {
    if (state.phase === "saving") return <p role="status">{words.saving}</p>;
    if (state.phase === "saved") return <p role="status">{words.saved}</p>;
    if (state.error) return <p role="alert">{words.errors[state.error]}</p>;
    return null;
  }
  const own = state.own;
  const peer = state.peer;
  const busy =
    state.phase === "choosing" ||
    state.phase === "starting" ||
    state.phase === "saving";
  return (
    <section className={styles.recording} aria-label={words.title}>
      <div className={styles.actions}>
        {state.phase === "recording" ? (
          <button
            type="button"
            className={styles.active}
            onClick={() => recorder.stop()}
          >
            {words.stop}
          </button>
        ) : !own || own.status === "declined" ? (
          <button
            type="button"
            disabled={!state.available || busy}
            onClick={() => void recorder.request()}
          >
            {words.title}
          </button>
        ) : own.status === "requested" ? (
          <button
            type="button"
            onClick={() => void recorder.endConsent(own.id)}
          >
            {words.cancel}
          </button>
        ) : own.status === "approved" ? (
          <>
            {state.phase === "ready" ? (
              <button type="button" onClick={() => void recorder.start()}>
                {words.start}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void recorder.chooseFile()}
              >
                {words.choose}
              </button>
            )}
            <button
              type="button"
              onClick={() => void recorder.endConsent(own.id)}
            >
              {words.cancel}
            </button>
          </>
        ) : null}
        {(state.phase === "recording" || peer?.status === "recording") && (
          <span className={styles.live}>{words.live}</span>
        )}
      </div>
      {own?.status === "requested" && <p>{words.waiting}</p>}
      {own?.status === "declined" && <p>{words.declined}</p>}
      {state.phase === "ready" && <p>{state.fileName}</p>}
      {state.phase === "starting" && <p>{words.pickTab}</p>}
      {state.phase === "saving" && <p>{words.saving}</p>}
      {state.phase === "saved" && <p role="status">{words.saved}</p>}
      {state.error && <p role="alert">{words.errors[state.error]}</p>}
      {peer?.status === "requested" && (
        <div className={styles.consent}>
          <p>{words.peerRequests}</p>
          <div className={styles.actions}>
            <button
              type="button"
              onClick={() => void recorder.respond(peer.id, true)}
            >
              {words.allow}
            </button>
            <button
              type="button"
              onClick={() => void recorder.respond(peer.id, false)}
            >
              {words.decline}
            </button>
          </div>
        </div>
      )}
      {(peer?.status === "approved" || peer?.status === "recording") && (
        <button type="button" onClick={() => void recorder.endConsent(peer.id)}>
          {words.withdraw}
        </button>
      )}
    </section>
  );
}
