import type { ReactNode } from "react";
import type { Classroom } from "./Classroom";
import type { RoomLanguage, RoomWords } from "./roomLanguage";
import { RecordingResult } from "../recording/RecordingControl";
import { RecordingHistory } from "../recording/RecordingHistory";
import { BrandFooter, useBrand } from "../brand/Brand";
import { ControlIcon } from "./ControlIcon";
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
  const brand = useBrand();
  return (
    <main className={styles.entry}>
      <section className={styles.joinCard} aria-labelledby="join-title">
        <div className={styles.joinTitle}>
          <a className={styles.joinBrand} href="/">
            <img src="/brand/mathbook-mark.png" width="36" height="36" alt="" />
            {brand?.name ?? "MathBook English"}
          </a>
          {languagePicker}
        </div>
        <div className={styles.joinIntro}>
          <h1 id="join-title">{text.joinTitle}</h1>
          <p>{text.joinHelp}</p>
        </div>
        <button
          className={`${styles.primary} ${styles.joinButton}`}
          disabled={view.phase !== "idle" || view.recordingPolicy === undefined}
          onClick={() => void classroom.join()}
        >
          {view.phase === "joining"
            ? text.joining
            : view.recordingPolicy?.autoStart
              ? language === "vi"
                ? "Vào phòng và ghi buổi dạy"
                : "Join and record"
              : text.join}
          <ControlIcon name="next" />
        </button>
        {view.recordingPolicy?.cloud && (
          <p className={styles.joinRecording}>
            {language === "vi"
              ? "Giáo viên có thể ghi hình và âm thanh. Bản ghi được lưu tối đa 30 ngày."
              : "The teacher can record screen and audio. Recordings are available for up to 30 days."}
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
        <BrandFooter language={language} showBrand={false} />
      </section>
    </main>
  );
}
