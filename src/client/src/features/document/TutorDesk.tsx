import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ControlIcon } from "../classroom/ControlIcon";
import type { Exercise } from "./contracts";
import type { LearningWorkspace } from "./LearningWorkspace";
import { TutorCards } from "./TutorCards";
import { TutorConnection } from "./TutorConnection";
import { TutorExercise } from "./TutorExercise";
import { TutorProgress } from "./TutorProgress";
import type { TutorContext, TutorEntry } from "./tutorTypes";
import styles from "./tutor.module.css";

const modes = {
  reading: "Đọc hiểu",
  vocabulary: "Từ vựng",
  grammar: "Ngữ pháp",
  hint: "Gợi ý bài tập",
  review: "Sau kiểm tra",
  writing: "Tự rà bài viết",
  video: "Nghe và xem video",
  lesson: "Nhìn lại cuối bài",
  spaced: "Sổ ôn tập",
  monthly: "Tổng kết tháng",
} as const;
type Mode = keyof typeof modes;
type Props = {
  workspace: LearningWorkspace;
  openSettings: () => void;
  role: "student" | "teacher";
  pageId: string;
  exercises: Exercise[];
  revision: number;
  pending: boolean;
  outlet?: HTMLElement | null;
  question?: string | null;
  selectedExercise?: string | null;
  jump?: (page: string, question: string | null) => void;
};

export function TutorLauncher(props: Props) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const title = props.role === "teacher" ? "Tiến độ tự học" : "Tutor";
  const desk = open ? (
    <TutorDesk
      {...props}
      title={title}
      close={() => {
        setOpen(false);
        anchor.current?.focus();
      }}
    />
  ) : null;
  return (
    <>
      <button
        type="button"
        ref={anchor}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {title}
      </button>
      {desk && (props.outlet ? createPortal(desk, props.outlet) : desk)}
    </>
  );
}

function TutorDesk({
  workspace,
  openSettings,
  role,
  pageId,
  exercises,
  revision,
  pending,
  outlet,
  question,
  selectedExercise,
  jump,
  title,
  close,
}: Props & {
  title: string;
  close: () => void;
}) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("reading");
  const [target, setTarget] = useState<string | null>(null);
  const [context, setContext] = useState<TutorContext | null>();
  useEffect(() => {
    if (role !== "student") return;
    let active = true;
    void workspace.study("ReadTutorContext", pageId).then(
      (result) => {
        if (active) setContext(result);
      },
      () => {
        if (active) setContext(null);
      },
    );
    return () => {
      active = false;
    };
  }, [role, pageId, workspace]);
  const page = context?.page;
  const reading = context?.reading;
  const exercise = exercises.find((item) => item.id === selectedExercise);
  const entries =
    (mode === "vocabulary" ? page?.vocabulary : page?.grammar) ?? [];
  const chosen = entries.find((entry) => entry.id === target);
  return (
    <dialog
      open
      className={outlet ? `${styles.desk} ${styles.split}` : styles.desk}
      aria-labelledby={id}
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <header>
        <div>
          <strong id={id}>{title}</strong>
          {reading && (
            <small>
              {reading.unit} · {reading.reading}
            </small>
          )}
        </div>
        <div className={styles.actions}>
          {context?.provider.mode === "browser" && (
            <button
              type="button"
              onClick={openSettings}
              aria-label="Cài đặt Tutor"
              title="Cài đặt Tutor"
            >
              <ControlIcon name="settings" />
            </button>
          )}
          <button type="button" autoFocus onClick={close}>
            Đóng
          </button>
        </div>
      </header>
      {role === "teacher" ? (
        <TutorProgress workspace={workspace} monthly jump={jump} />
      ) : (
        <>
          {reading && (
            <section
              className={styles.readingContext}
              aria-label="Ngữ cảnh bài đọc"
            >
              {question && (
                <p>
                  {exercise?.label ? `${exercise.label} · ` : ""}Câu {question}
                </p>
              )}
              {!!reading.sources.length && (
                <details>
                  <summary>Xem nhanh phần đọc</summary>
                  {reading.sources.map((source, index) => (
                    <div key={source.pageId}>
                      <p lang="en">{source.text}</p>
                      <button
                        type="button"
                        onClick={() => jump?.(source.pageId, null)}
                      >
                        Mở trang nguồn {index + 1}
                      </button>
                    </div>
                  ))}
                </details>
              )}
              <div className={styles.actions}>
                <button
                  type="button"
                  onClick={() => {
                    setMode("reading");
                    setTarget(null);
                  }}
                >
                  Tìm bằng chứng
                </button>
                {!!page?.vocabulary.length && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("vocabulary");
                      setTarget(null);
                    }}
                  >
                    Đoán nghĩa từ ngữ cảnh
                  </button>
                )}
                {!!exercises.length && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("hint");
                      setTarget(null);
                    }}
                  >
                    Gợi ý bài tập
                  </button>
                )}
              </div>
            </section>
          )}
          <label className={styles.field}>
            Em muốn học gì?
            <select
              value={mode}
              onChange={(event) => {
                setMode(event.currentTarget.value as Mode);
                setTarget(null);
              }}
            >
              {Object.entries(modes).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {context === undefined && (
            <p role="status">Đang tải ngữ cảnh bài học…</p>
          )}
          {context === null && (
            <p role="status">
              Chưa mở được ngữ cảnh. Em vẫn có thể thử các hoạt động tự học.
            </p>
          )}
          {mode === "reading" && (
            <>
              {page?.goalVi && <p>{page.goalVi}</p>}
              {page?.readingEn ? (
                <p lang="en">{page.readingEn}</p>
              ) : (
                <p>Đọc đoạn trên trang sách trước.</p>
              )}
              <p>
                Tìm một câu chứa bằng chứng. Em thử diễn đạt lại ý chính trong
                một câu tiếng Anh.
              </p>
            </>
          )}
          {(mode === "vocabulary" || mode === "grammar") && (
            <TutorExamples
              key={mode}
              entries={entries}
              chosen={chosen}
              choose={setTarget}
              save={(entry) =>
                workspace.study(
                  "SaveStudyCard",
                  pageId,
                  entry.guideVi,
                  entry.exampleEn,
                )
              }
            />
          )}
          {(mode === "hint" || mode === "review") && (
            <TutorExercise
              key={mode}
              workspace={workspace}
              pageId={pageId}
              exercises={exercises}
              revision={revision}
              pending={pending}
              review={mode === "review"}
            />
          )}
          {mode === "writing" && <WritingCoach />}
          {mode === "video" && (
            <p>
              Đọc câu hỏi trên trang trước. Khi xem, dừng ở đoạn liên quan và
              ghi lại một chi tiết nghe hoặc thấy được. Dùng chi tiết đó để tự
              viết câu trả lời.
            </p>
          )}
          {mode === "lesson" && (
            <TutorProgress workspace={workspace} currentPage={pageId} />
          )}
          {mode === "spaced" && <TutorCards workspace={workspace} />}
          {mode === "monthly" && (
            <TutorProgress workspace={workspace} monthly />
          )}
          {context && (
            <TutorConnection
              key={mode + ":" + (target ?? "")}
              workspace={workspace}
              pageId={pageId}
              scenario={mode}
              target={
                mode === "reading" || mode === "hint"
                  ? (exercise?.id ?? null)
                  : target
              }
              provider={context.provider}
              openSettings={openSettings}
            />
          )}
        </>
      )}
    </dialog>
  );
}

function TutorExamples({
  entries,
  chosen,
  choose,
  save,
}: {
  entries: TutorEntry[];
  chosen?: TutorEntry;
  choose: (id: string) => void;
  save: (entry: TutorEntry) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  if (!entries.length)
    return (
      <p>
        Trang này chưa có ví dụ đã biên soạn. Em có thể đọc lại đoạn và ghi từ
        hoặc cấu trúc chưa hiểu.
      </p>
    );
  return (
    <>
      <div className={styles.actions}>
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={entry.id === chosen?.id}
            onClick={() => {
              setNotice("");
              choose(entry.id);
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {chosen && (
        <article className={styles.card}>
          <p>{chosen.guideVi}</p>
          <p lang="en">{chosen.exampleEn}</p>
          <p>Em thử nói hoặc viết một ví dụ khác.</p>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setSaving(true);
              void save(chosen)
                .then(
                  () => setNotice("Đã lưu vào sổ ôn."),
                  () => setNotice("Chưa lưu được ghi chú."),
                )
                .finally(() => setSaving(false));
            }}
          >
            Lưu vào sổ ôn
          </button>
          {notice && <p role="status">{notice}</p>}
        </article>
      )}
    </>
  );
}

function WritingCoach() {
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState("");
  return (
    <>
      <label className={styles.field}>
        Dán đoạn em muốn tự rà
        <textarea
          rows={4}
          maxLength={1200}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setFeedback("");
          }}
        />
      </label>
      <button
        type="button"
        disabled={!draft.trim()}
        onClick={() => {
          const answer = draft.trim();
          const missingEnd = !/[.!?]["')\]]*$/.test(answer);
          const lowerStart = /^[a-z]/.test(answer);
          setFeedback(
            lowerStart
              ? "Em đã có câu nháp. Đọc lại từ đầu và viết hoa chữ cái mở đầu."
              : missingEnd
                ? "Em đã bắt đầu câu rõ ràng. Thử thêm dấu câu ở cuối và đọc lại thành tiếng."
                : "Bản nháp đã có dấu kết câu. Em gạch dưới câu nêu ý chính và thêm một chi tiết làm rõ.",
          );
        }}
      >
        Góp ý bản nháp
      </button>
      {feedback && <p role="status">{feedback}</p>}
    </>
  );
}
