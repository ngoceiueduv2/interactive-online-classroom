import { useEffect, useRef, useState } from "react";
import { TutorKeySettings } from "../document/TutorKeySettings";
import type { LearningWorkspace } from "../document/LearningWorkspace";
import type { TutorProvider } from "../document/tutorTypes";
import { RecordingHistory } from "../recording/RecordingHistory";
import styles from "../../classroom.module.css";
import type { RoomLanguage } from "./roomLanguage";

export function RoomSettings({
  workspace,
  language,
  role,
  teacherPresent,
  studyMode,
  browserSetupAvailable,
  pageId,
  recordingToken,
  close,
}: {
  workspace: LearningWorkspace;
  language: RoomLanguage;
  role: "teacher" | "student";
  teacherPresent: boolean;
  studyMode: string;
  browserSetupAvailable: boolean;
  pageId?: string;
  recordingToken?: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [provider, setProvider] = useState<TutorProvider | null>();
  const vi = language === "vi";
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!browserSetupAvailable || !pageId) return;
    let active = true;
    setProvider(undefined);
    void workspace.study("ReadTutorContext", pageId).then(
      (context) => {
        if (active) setProvider(context.provider);
      },
      () => {
        if (active) setProvider(null);
      },
    );
    return () => {
      active = false;
    };
  }, [browserSetupAvailable, pageId, workspace]);

  return (
    <dialog
      ref={dialog}
      className={styles.roomSettings}
      aria-labelledby="room-settings-title"
      onClose={close}
    >
      <header>
        <h2 id="room-settings-title">
          {vi ? "Cài đặt lớp học" : "Classroom settings"}
        </h2>
        <button type="button" onClick={() => dialog.current?.close()}>
          {vi ? "Đóng" : "Close"}
        </button>
      </header>
      {role === "student" && (
        <section>
          <h3>Gemini API Key</h3>
          {teacherPresent ? (
            <p>
              {vi
                ? "Có thể thiết lập khi tự học."
                : "Available during solo study."}
            </p>
          ) : studyMode === "server" ? (
            <p>
              {vi
                ? "Tutor AI do quản trị viên cấu hình."
                : "Tutor AI is configured by your administrator."}
            </p>
          ) : studyMode === "authored" || studyMode === "off" ? (
            <>
              <p>
                {vi
                  ? "Lớp chưa bật kết nối Gemini."
                  : "Gemini is unavailable for this class."}
              </p>
              <TutorKeySettings />
            </>
          ) : !browserSetupAvailable || !pageId ? (
            <p>
              {vi
                ? "Mở một trang sách và kết nối lại để thiết lập."
                : "Open a book page and reconnect to set up Gemini."}
            </p>
          ) : provider === undefined ? (
            <p role="status">
              {vi ? "Đang kiểm tra cấu hình…" : "Checking configuration…"}
            </p>
          ) : provider?.mode === "browser" && provider.models.length ? (
            <TutorKeySettings models={provider.models} />
          ) : (
            <p role="status">
              {vi
                ? "Chưa mở được cấu hình Gemini của lớp."
                : "Gemini settings are unavailable."}
            </p>
          )}
        </section>
      )}
      <section>
        {recordingToken ? (
          <RecordingHistory token={recordingToken} />
        ) : (
          <>
            <h3>{vi ? "Các buổi học gần đây" : "Recent lessons"}</h3>
            <p>
              {vi
                ? "Lớp chưa có kho bản ghi."
                : "Recording storage is unavailable."}
            </p>
          </>
        )}
      </section>
    </dialog>
  );
}
