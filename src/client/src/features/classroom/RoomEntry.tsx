import type { ReactNode } from "react";
import type { Classroom } from "./Classroom";
import type { RoomLanguage, RoomWords } from "./roomLanguage";
import { RecordingResult } from "../recording/RecordingControl";
import { RecordingHistory } from "../recording/RecordingHistory";
import { BrandFooter } from "../brand/Brand";
import styles from "../../classroom.module.css";
export function RoomEntry({
  classroom,
  view,
  text,
  language,
  notice,
  languagePicker,
}: {
  classroom: Classroom;
  view: ReturnType<Classroom["snapshot"]>;
  text: RoomWords;
  language: RoomLanguage;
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
          disabled={view.phase !== "idle" || view.recordingPolicy === undefined}
          onClick={() => void classroom.join()}
        >
          {view.phase === "joining"
            ? text.joining
            : view.recordingPolicy?.autoStart
              ? "Vào phòng & tự động ghi buổi dạy"
              : text.join}
        </button>
        {view.recordingPolicy?.cloud && (
          <p>
            Máy giáo viên có thể ghi hình và âm thanh buổi học. Bản ghi được lưu
            tối đa 30 ngày.
          </p>
        )}
        {notice && (
          <p role="status" className={styles.notice}>
            {notice}
          </p>
        )}
        <RecordingResult recorder={classroom.recording} text={text} />
        {view.recordingPolicy?.configured && (
          <RecordingHistory token={classroom.recordingHistoryToken()} />
        )}
        <BrandFooter language={language} />
      </section>
    </main>
  );
}
