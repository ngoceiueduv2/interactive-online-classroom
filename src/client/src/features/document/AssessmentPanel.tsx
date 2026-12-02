import { pageLabel, type Manifest } from "./contracts";
import type { GradedAnswer, LessonAssessment } from "./learningTypes";
import styles from "./discussion.module.css";

export type AssessmentView = LessonAssessment | "loading" | "missing" | "error";
const words = {
  vi: {
    title: "Kết quả chấm bài",
    loading: "Đang chấm bài đã lưu…",
    missing: "Tài liệu này chưa có phiếu chấm.",
    error: "Chưa chấm được bài. Hãy thử lại.",
    review: "Mở câu để nhận xét",
    page: "Trang",
    correct: "Đúng",
    incorrect: "Sai",
    blank: "Bỏ trống",
    manual: "Cần chấm tay",
  },
  en: {
    title: "Exercise results",
    loading: "Checking saved answers…",
    missing: "This document has no rubric yet.",
    error: "Could not check saved answers. Try again.",
    review: "Open question for feedback",
    page: "Page",
    correct: "Correct",
    incorrect: "Incorrect",
    blank: "Blank",
    manual: "Needs manual review",
  },
} as const;

export function AssessmentPanel({
  result,
  language,
  manifest,
  review,
}: {
  result: AssessmentView;
  language: keyof typeof words;
  manifest?: Manifest;
  review: (answer: GradedAnswer) => void;
}) {
  const text = words[language];
  return (
    <aside className={styles.discussion} aria-label={text.title}>
      <h2>{text.title}</h2>
      {typeof result === "string" ? (
        <p role="status">{text[result]}</p>
      ) : (
        <ul>
          {result.answers.map((answer) => (
            <li key={answer.fieldId}>
              <strong>
                {text.page}{" "}
                {pageLabel(manifest, answer.pageId) ?? answer.pageId} ·{" "}
                {answer.questionId}
              </strong>
              <p>
                {text[answer.status]}
                {!answer.criteria && ` · ${answer.points}/${answer.maximum}`}
              </p>
              {answer.criteria?.length ? (
                <ul>
                  {answer.criteria.map((criterion, index) => (
                    <li key={index}>
                      {criterion.label} · {criterion.points}
                    </li>
                  ))}
                </ul>
              ) : null}
              <button type="button" onClick={() => review(answer)}>
                {text.review}
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
