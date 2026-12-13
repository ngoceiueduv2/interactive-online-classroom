import { useEffect, useRef, useState } from "react";
import {
  useLexicalSupportLevel,
  type LexicalSupportLevel,
} from "../document/lexicalSupportSetting";
import { TutorKeySettings } from "../document/TutorKeySettings";
import type { LearningWorkspace } from "../document/LearningWorkspace";
import type { TutorProvider } from "../document/tutorTypes";
import { RecordingHistory } from "../recording/RecordingHistory";
import styles from "../../classroom.module.css";
import type { RoomLanguage } from "./roomLanguage";

type LevelOption = {
  level: LexicalSupportLevel;
  titleVi: string;
  titleEn: string;
  badgeVi: string;
  badgeEn: string;
  descVi: string;
  descEn: string;
};

const LEXICAL_OPTIONS: readonly LevelOption[] = [
  {
    level: 0,
    titleVi: "Tắt gợi ý tra từ",
    titleEn: "Off (unassisted)",
    badgeVi: "0 mục",
    badgeEn: "0 items",
    descVi: "Đọc trơn không gạch chân để tự kiểm tra năng lực đọc độc lập.",
    descEn: "Plain text without underlines for independent self-testing.",
  },
  {
    level: 1,
    titleVi: "Mức 1 · Từ trọng tâm",
    titleEn: "Level 1 · Core target words",
    badgeVi: "10 mục/bài",
    badgeEn: "10/unit",
    descVi: "Chỉ hiển thị các từ vựng mục tiêu in đỏ bắt buộc của sách.",
    descEn: "Shows only the textbook's red target vocabulary.",
  },
  {
    level: 2,
    titleVi: "Mức 2 · Chuẩn (98% độ phủ)",
    titleEn: "Level 2 · Standard (98% coverage)",
    badgeVi: "~20–24 mục/bài",
    badgeEn: "~20–24/unit",
    descVi:
      "Từ đỏ + cụm từ bất khả quy, chú thích chân trang & từ học thuật then chốt.",
    descEn:
      "Target words + key multi-word phrases, footnotes & core academic terms.",
  },
  {
    level: 3,
    titleVi: "Mức 3 · Mở rộng",
    titleEn: "Level 3 · Extended",
    badgeVi: "~30–35 mục/bài",
    badgeEn: "~30–35/unit",
    descVi:
      "Bổ sung kết hợp từ (collocations), từ B1 chủ đề & từ dễ phát âm sai.",
    descEn:
      "Adds topic collocations, B1 vocabulary & pronunciation challenges.",
  },
  {
    level: 4,
    titleVi: "Mức 4 · Hỗ trợ tối đa",
    titleEn: "Level 4 · Full support",
    badgeVi: "~40–46 mục/bài",
    badgeEn: "~40–46/unit",
    descVi:
      "Thêm cụm giới từ, từ nối & động từ nền tảng cho học sinh mới bắt đầu.",
    descEn: "Adds A2 prepositional frames, connectors & foundation verbs.",
  },
];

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
  const { level, defaultLevel, setLevel } = useLexicalSupportLevel();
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

  const tutorBadge = teacherPresent
    ? vi
      ? "Chế độ lớp 1–1"
      : "Live class"
    : studyMode === "server"
      ? vi
        ? "Máy chủ quản lý"
        : "Managed"
      : studyMode === "browser"
        ? vi
          ? "Kết nối trình duyệt"
          : "Browser key"
        : vi
          ? "Biên soạn chuẩn"
          : "Authored";

  return (
    <dialog
      ref={dialog}
      className={styles.roomSettings}
      aria-labelledby="room-settings-title"
      onClose={close}
    >
      <header className={styles.settingsHeader}>
        <div>
          <h2 id="room-settings-title">
            {vi ? "Cài đặt lớp học" : "Classroom settings"}
          </h2>
          <p className={styles.settingsSubtitle}>
            {vi
              ? "Tùy chỉnh trải nghiệm tự đọc, trợ lý học tập và bản ghi."
              : "Customize reading support, study assistant, and lesson recordings."}
          </p>
        </div>
        <button
          type="button"
          className={styles.settingsClose}
          onClick={() => dialog.current?.close()}
        >
          {vi ? "Đóng" : "Close"}
        </button>
      </header>

      <div className={styles.settingsBody}>
        {role === "student" && (
          <section
            className={styles.settingsCard}
            data-testid="lexical-support-section"
          >
            <div className={styles.settingsCardHeader}>
              <div>
                <h3>
                  {vi ? "Hỗ trợ đọc & Từ vựng" : "Reading & Lexical Support"}
                </h3>
                <p className={styles.settingsLead}>
                  {vi
                    ? "Chọn mức độ hiển thị từ khó và cụm từ khi tự học (theo ngưỡng độ phủ từ vựng khoa học)."
                    : "Choose how many difficult words and phrases are clickable during solo study."}
                </p>
              </div>
              <span className={styles.settingsBadge}>
                {level === 0
                  ? vi
                    ? "Đang tắt"
                    : "Off"
                  : vi
                    ? `Mức ${level}`
                    : `Level ${level}`}
              </span>
            </div>

            <div
              className={styles.lexicalOptions}
              role="radiogroup"
              aria-label={
                vi ? "Mức hỗ trợ từ vựng" : "Vocabulary support level"
              }
            >
              {LEXICAL_OPTIONS.map((item) => {
                const selected = level === item.level;
                const isDefault = defaultLevel === item.level;
                return (
                  <button
                    key={item.level}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={styles.lexicalOption}
                    data-selected={selected ? "true" : undefined}
                    data-testid={`lexical-level-${item.level}`}
                    onClick={() => setLevel(item.level)}
                  >
                    <span className={styles.lexicalRadioDot} aria-hidden="true">
                      {selected ? "●" : ""}
                    </span>
                    <span className={styles.lexicalOptionMain}>
                      <span className={styles.lexicalOptionTop}>
                        <strong>{vi ? item.titleVi : item.titleEn}</strong>
                        <span className={styles.lexicalOptionTags}>
                          {isDefault && (
                            <span className={styles.defaultPill}>
                              {vi ? "Mặc định" : "Default"}
                            </span>
                          )}
                          <span className={styles.countPill}>
                            {vi ? item.badgeVi : item.badgeEn}
                          </span>
                        </span>
                      </span>
                      <span className={styles.lexicalOptionDesc}>
                        {vi ? item.descVi : item.descEn}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className={styles.lexicalLegend}>
              <span>
                <i className={styles.legendTarget} aria-hidden="true" />
                {vi ? "Từ trọng tâm (Mức 1)" : "Target word"}
              </span>
              <span>
                <i className={styles.legendPhrase} aria-hidden="true" />
                {vi ? "Cụm từ (Mức 2–4)" : "Phrase"}
              </span>
              <span>
                <i className={styles.legendWord} aria-hidden="true" />
                {vi ? "Từ mở rộng (Mức 2–4)" : "Support word"}
              </span>
            </div>

            {teacherPresent && (
              <p className={styles.settingsNotice}>
                {vi
                  ? "Đang học cùng Giáo viên: gạch chân tra từ trên trang tạm ẩn để tập trung theo bài giảng."
                  : "Live class active: word lookup is paused while studying with your teacher."}
              </p>
            )}
          </section>
        )}

        {role === "student" && (
          <section className={styles.settingsCard}>
            <div className={styles.settingsCardHeader}>
              <h3>Gemini API Key</h3>
              <span className={styles.settingsBadgeMuted}>{tutorBadge}</span>
            </div>
            {teacherPresent ? (
              <p className={styles.settingsMuted}>
                {vi
                  ? "Có thể thiết lập khi tự học."
                  : "Available during solo study."}
              </p>
            ) : studyMode === "server" ? (
              <p className={styles.settingsMuted}>
                {vi
                  ? "Tutor AI do quản trị viên cấu hình."
                  : "Tutor AI is configured by your administrator."}
              </p>
            ) : studyMode === "authored" || studyMode === "off" ? (
              <>
                <p className={styles.settingsMuted}>
                  {vi
                    ? "Lớp chưa bật kết nối Gemini."
                    : "Gemini is unavailable for this class."}
                </p>
                <TutorKeySettings />
              </>
            ) : !browserSetupAvailable || !pageId ? (
              <p className={styles.settingsMuted}>
                {vi
                  ? "Mở một trang sách và kết nối lại để thiết lập."
                  : "Open a book page and reconnect to set up Gemini."}
              </p>
            ) : provider === undefined ? (
              <p role="status" className={styles.settingsMuted}>
                {vi ? "Đang kiểm tra cấu hình…" : "Checking configuration…"}
              </p>
            ) : provider?.mode === "browser" && provider.models.length ? (
              <TutorKeySettings models={provider.models} />
            ) : (
              <p role="status" className={styles.settingsMuted}>
                {vi
                  ? "Chưa mở được cấu hình Gemini của lớp."
                  : "Gemini settings are unavailable."}
              </p>
            )}
          </section>
        )}

        <section className={styles.settingsCard}>
          {recordingToken ? (
            <RecordingHistory token={recordingToken} />
          ) : (
            <>
              <div className={styles.settingsCardHeader}>
                <h3>{vi ? "Các buổi học gần đây" : "Recent lessons"}</h3>
                <span className={styles.settingsBadgeMuted}>
                  {vi ? "30 ngày" : "30 days"}
                </span>
              </div>
              <p className={styles.settingsMuted}>
                {vi
                  ? "Lớp chưa có kho bản ghi."
                  : "Recording storage is unavailable."}
              </p>
            </>
          )}
        </section>
      </div>
    </dialog>
  );
}
