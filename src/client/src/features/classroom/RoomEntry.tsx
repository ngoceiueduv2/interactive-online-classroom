import type { ReactNode } from "react";
import type { Classroom } from "./Classroom";
import type { RoomWords } from "./roomLanguage";
import { RecordingResult } from "../recording/RecordingControl";
import styles from "../../classroom.module.css";
export function RoomEntry({
  classroom,
  view,
  text,
  notice,
  languagePicker,
}: {
  classroom: Classroom;
  view: ReturnType<Classroom["snapshot"]>;
  text: RoomWords;
  notice: string;
  languagePicker: ReactNode;
}) {
  return (
    <main className={styles.entry}>
      <section className={styles.panel}>
        <div className={styles.joinTitle}>
          <h1>{text.joinTitle}</h1>
          {languagePicker}
        </div>
        <p>{text.joinHelp}</p>
        <button
          className={styles.primary}
          disabled={view.phase !== "idle"}
          onClick={() => void classroom.join()}
        >
          {view.phase === "joining" ? text.joining : text.join}
        </button>
        {notice && (
          <p role="status" className={styles.notice}>
            {notice}
          </p>
        )}
        <RecordingResult recorder={classroom.recording} text={text} />
      </section>
    </main>
  );
}
