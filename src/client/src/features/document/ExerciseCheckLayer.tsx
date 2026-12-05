import { useState } from "react";
import { ControlIcon } from "../classroom/ControlIcon";
import type { Frame } from "./LessonPages";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { Draft, LearningObject, LessonAssessment } from "./learningTypes";
import { words, type Language } from "./workbenchWords";
import styles from "./workbench.module.css";

export function useExerciseChecks({
  frame,
  workspace,
  language,
  canCheck,
  valid,
  online,
  drafts,
  responses,
}: {
  frame: Frame;
  workspace: LearningWorkspace;
  language: Language;
  canCheck: boolean;
  valid: boolean;
  online: boolean;
  drafts: Draft[];
  responses: ReadonlyMap<string, LearningObject>;
}) {
  const labels = words[language];
  const { pageId } = frame.metadata;
  const exercises = canCheck ? (frame.metadata.exercises ?? []) : [];
  const [checks, setChecks] = useState<
    Record<string, LessonAssessment | "pending" | "missing" | "failed">
  >({});
  const pendingResponses = new Set(
    drafts.flatMap((draft) =>
      draft.change.kind === "response.upsert"
        ? [draft.change.payload.fieldId]
        : [],
    ),
  );
  const gradeByField = new Map<string, "correct" | "incorrect">();
  const exerciseActions = exercises.map((exercise) => {
    const result = checks[exercise.id];
    const pending = exercise.fieldIds.some((id) => pendingResponses.has(id));
    const current =
      result &&
      typeof result !== "string" &&
      !pending &&
      exercise.fieldIds.every(
        (id) => (responses.get(id)?.revision ?? 0) <= result.revision,
      )
        ? result
        : undefined;
    if (current)
      for (const answer of current.answers)
        if (answer.status === "correct" || answer.status === "incorrect")
          gradeByField.set(answer.fieldId, answer.status);
    const count = current?.answers.filter(
      (answer) => answer.status === "correct",
    ).length;
    const checkable =
      current?.answers.filter(
        (answer) => !answer.requiresTeacher && answer.status !== "manual",
      ).length ?? 0;
    const manual = current?.answers.some(
      (answer) => answer.status === "manual",
    );
    const action = language === "vi" ? "Kiểm tra" : "Check";
    const correct = language === "vi" ? "đúng" : "correct";
    const teacherReview = language === "vi" ? "cần chấm tay" : "teacher review";
    const blank = language === "vi" ? "Chưa trả lời" : "No answer yet";
    const summary = checkable
      ? `${count}/${checkable} ${correct}${manual ? ` · ${teacherReview}` : ""}`
      : manual
        ? teacherReview
        : blank;
    return (
      <div
        key={exercise.id}
        className={styles.exerciseCheck}
        style={{
          left: `${exercise.region.x * 100}%`,
          top: `${exercise.region.y * 100}%`,
          width: `${exercise.region.width * 100}%`,
        }}
      >
        <button
          type="button"
          aria-label={`${action} · ${exercise.label}`}
          title={
            pending
              ? labels.saving
              : current
                ? `${exercise.label} · ${summary}`
                : `${action} · ${exercise.label}`
          }
          disabled={!valid || !online || pending || result === "pending"}
          onClick={(event) => {
            const invalid = Array.from(
              event.currentTarget
                .closest("[data-pdf-page]")
                ?.querySelectorAll<HTMLInputElement>(
                  "input[data-field-id][aria-invalid=true]",
                ) ?? [],
            ).find((input) =>
              exercise.fieldIds.includes(input.dataset.fieldId ?? ""),
            );
            if (invalid) {
              invalid.focus();
              return;
            }
            setChecks((previous) => ({
              ...previous,
              [exercise.id]: "pending",
            }));
            void workspace
              .checkExercise(pageId, exercise.id)
              .then((result) => {
                setChecks((previous) => ({
                  ...previous,
                  [exercise.id]: result ?? "missing",
                }));
              })
              .catch(() =>
                setChecks((previous) => ({
                  ...previous,
                  [exercise.id]: "failed",
                })),
              );
          }}
        >
          {current ? (
            <span className={styles.compactCheck}>
              {checkable
                ? `${count}/${checkable}`
                : manual
                  ? language === "vi"
                    ? "GV"
                    : "Review"
                  : "–"}
            </span>
          ) : (
            <ControlIcon name="check" />
          )}
          <span className={styles.checkLabel}>
            {result === "pending"
              ? language === "vi"
                ? "Đang chấm…"
                : "Checking…"
              : current && checkable
                ? correct
                : action}
          </span>
        </button>
        {current && (
          <output
            className={
              checkable && manual ? undefined : styles.checkAnnouncement
            }
            aria-label={exercise.label}
          >
            {summary}
          </output>
        )}
        {(result === "missing" || result === "failed") && (
          <span role="status">
            {result === "missing"
              ? language === "vi"
                ? "Chưa có đáp án"
                : "No answer key"
              : language === "vi"
                ? "Chưa chấm được"
                : "Check unavailable"}
          </span>
        )}
      </div>
    );
  });
  return { gradeByField, exerciseActions };
}
