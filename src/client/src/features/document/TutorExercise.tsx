import { useEffect, useState } from "react";
import type { Exercise } from "./contracts";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { StudyReview, TutorExerciseHelp } from "./tutorTypes";
import styles from "./tutor.module.css";

type Props = {
  workspace: LearningWorkspace;
  pageId: string;
  exercises: Exercise[];
  revision: number;
  pending: boolean;
  review: boolean;
};

export function TutorExercise({
  workspace,
  pageId,
  exercises,
  revision,
  pending,
  review,
}: Props) {
  const [selected, setSelected] = useState(exercises[0]?.id ?? "");
  const [help, setHelp] = useState<{
    hint: string;
    authored?: TutorExerciseHelp | null;
    review?: StudyReview;
  }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState<string>();
  const exercise = exercises.find((item) => item.id === selected);
  const [access, setAccess] = useState<{ version: string; allowed: boolean }>();
  const version = `${pageId}:${selected}:${revision}`;
  useEffect(() => {
    if (!review || !selected || pending) return;
    let active = true;
    void workspace.study("CanRevealStudyAnswers", pageId, selected).then(
      (allowed) => {
        if (active) setAccess({ version, allowed });
      },
      () => {
        if (active) setAccess({ version, allowed: false });
      },
    );
    return () => {
      active = false;
    };
  }, [pageId, selected, pending, version, review, workspace]);
  const unlocked =
    review && !pending && access?.version === version && access.allowed;

  async function read() {
    if (!exercise || (review && !unlocked)) return;
    setBusy(true);
    setMessage("");
    setHelp(undefined);
    setTransfer(undefined);
    try {
      if (review) {
        const answers = await workspace.study(
          "RevealStudyAnswers",
          pageId,
          exercise.id,
        );
        if (!answers) {
          setMessage(
            "Hãy điền đủ ô bắt buộc, lưu xong và bấm Kiểm tra bài này.",
          );
          return;
        }
        const authored = await workspace.study(
          "ReadTutorExercise",
          pageId,
          exercise.id,
          true,
        );
        setHelp({ hint: "", review: answers, authored });
      } else {
        const version = await workspace.study(
          "ReadTutorExercise",
          pageId,
          exercise.id,
          false,
        );
        const legacy =
          !version?.hintVi && exercise.hasStudyHint
            ? await workspace.readStudyHint(pageId, exercise.id)
            : null;
        setHelp({
          hint:
            version?.hintVi ??
            legacy?.vi ??
            "Gạch dưới yêu cầu chính. Tìm câu có ý tương đương rồi thử một ô trước.",
        });
      }
    } catch {
      setMessage("Chưa mở được trợ giúp. Hãy thử lại khi đang tự học.");
    } finally {
      setBusy(false);
    }
  }

  async function checkTransfer(choice: number) {
    if (!exercise) return;
    setBusy(true);
    try {
      const result = await workspace.study(
        "CheckTutorTransfer",
        pageId,
        exercise.id,
        choice,
      );
      setTransfer(
        result
          ? `${result.correct ? "Đúng." : "Em thử hiểu lại nhé."} ${result.whyVi}`
          : "Hãy kiểm tra lại bài trước khi làm câu vận dụng.",
      );
    } catch {
      setTransfer("Chưa kiểm tra được câu vận dụng.");
    } finally {
      setBusy(false);
    }
  }

  if (!exercises.length)
    return <p>Trang này chưa có nhóm bài để tự kiểm tra.</p>;
  const current =
    help?.review?.revision === revision && !pending ? help : undefined;
  return (
    <>
      <label className={styles.field}>
        Bài tập
        <select
          value={selected}
          disabled={busy}
          onChange={(event) => {
            setSelected(event.currentTarget.value);
            setHelp(undefined);
            setTransfer(undefined);
            setMessage("");
          }}
        >
          {exercises.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <button
        disabled={busy || (review && !unlocked)}
        type="button"
        onClick={() => void read()}
      >
        {review ? "Xem đáp án" : "Xin gợi ý cho bài"}
      </button>
      {review && !unlocked && (
        <p>Hãy điền đủ ô bắt buộc, lưu xong và bấm Kiểm tra bài này.</p>
      )}
      {message && <p role="status">{message}</p>}
      {!review && help && <p>{help.hint}</p>}
      {review && help && !current && (
        <p>Bài đã thay đổi. Hãy kiểm tra lại để xem đáp án cho lượt mới.</p>
      )}
      {current?.review && (
        <>
          <ol>
            {current.review.answers.map((answer) => (
              <li key={answer.fieldId}>
                {answer.values.length
                  ? answer.values.join(" · ")
                  : answer.criteria?.map((item) => item.label).join(" · ") ||
                    "Giáo viên nhận xét."}
              </li>
            ))}
          </ol>
          {current.authored?.explanationVi && (
            <p>{current.authored.explanationVi}</p>
          )}
          {current.authored?.transfer && (
            <article className={styles.card}>
              <p lang="en">{current.authored.transfer.question}</p>
              <div className={styles.actions}>
                {current.authored.transfer.options.map((option, index) => (
                  <button
                    key={option}
                    type="button"
                    disabled={busy || !!transfer}
                    onClick={() => void checkTransfer(index)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {transfer && <p role="status">{transfer}</p>}
            </article>
          )}
        </>
      )}
    </>
  );
}
