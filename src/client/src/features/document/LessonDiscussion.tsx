import { useState, type FormEvent } from "react";
import type { Field, PageMetadata } from "./contracts";
import type { LearningWorkspace } from "./LearningWorkspace";
import {
  latestDraft,
  type LearningObject,
  type Note,
  type Review,
  type ReviewStatus,
  type Role,
} from "./learningTypes";
import styles from "./discussion.module.css";

const words = {
  vi: {
    title: "Ghi chú và nhận xét",
    notes: "Ghi chú chung",
    note: "Nội dung ghi chú",
    add: "Thêm ghi chú",
    update: "Lưu ghi chú",
    edit: "Sửa ghi chú",
    remove: "Xóa ghi chú",
    cancel: "Hủy",
    teacher: "Giáo viên",
    student: "Học sinh",
    wholePage: "Cả trang",
    question: "Câu",
    target: "Trang hoặc câu hỏi",
    progress: "Tiến độ và nhận xét",
    status: "Tiến độ",
    comment: "Nhận xét của giáo viên",
    save: "Lưu nhận xét",
    states: {
      not_started: "Chưa làm",
      in_progress: "Đang làm",
      answered: "Đã trả lời",
      needs_revision: "Cần sửa",
      complete: "Hoàn thành",
    },
  },
  en: {
    title: "Notes and feedback",
    notes: "Shared notes",
    note: "Note text",
    add: "Add note",
    update: "Save note",
    edit: "Edit note",
    remove: "Delete note",
    cancel: "Cancel",
    teacher: "Teacher",
    student: "Student",
    wholePage: "Whole page",
    question: "Question",
    target: "Page or question",
    progress: "Progress and feedback",
    status: "Progress",
    comment: "Teacher feedback",
    save: "Save feedback",
    states: {
      not_started: "Not started",
      in_progress: "In progress",
      answered: "Answered",
      needs_revision: "Needs revision",
      complete: "Complete",
    },
  },
} as const;
type State = ReturnType<LearningWorkspace["snapshot"]>;
type Labels = (typeof words)[keyof typeof words];
type DisplayNote = { note: Note; author: Role };

function savedProgress(
  fields: Field[],
  objects: LearningObject[],
): ReviewStatus {
  const done = fields.filter(({ id, type }) =>
    objects.some((item) => {
      if (type === "ink")
        return (
          item.kind === "annotations" &&
          item.authorRole === "student" &&
          item.payload.fieldId === id
        );
      if (item.kind !== "responses" || item.id !== id) return false;
      const value = item.payload.value;
      return typeof value === "string" ? !!value.trim() : !!value?.length;
    }),
  ).length;
  return done === 0
    ? "not_started"
    : done < fields.length
      ? "in_progress"
      : "answered";
}

export function LessonDiscussion({
  metadata,
  role,
  language,
  question,
  state,
  workspace,
  focus,
}: {
  metadata: PageMetadata;
  role: Role;
  language: keyof typeof words;
  question?: string | null;
  state: State;
  workspace: LearningWorkspace;
  focus: (question: string | null) => void;
}) {
  const text = words[language];
  const { pageId, fields } = metadata;
  const [editing, setEditing] = useState<Note>();
  const questions = [...new Set(fields.map((field) => field.questionId))];
  const selected = question && questions.includes(question) ? question : null;
  const labelFor = (id: string) =>
    `${text.question} ${questions.indexOf(id) + 1}`;
  const objects = state.page === pageId ? state.objects : [];
  const drafts = state.drafts.filter((entry) => entry.page === pageId);
  const writable = state.page === pageId && state.ready && !state.storageError;
  const notes = new Map<string, DisplayNote>();
  for (const object of objects)
    if (object.kind === "notes")
      notes.set(object.id, { note: object.payload, author: object.authorRole });
  for (const draft of drafts) {
    if (latestDraft(drafts, draft.target) !== draft) continue;
    if (draft.change.kind === "note.upsert")
      notes.set(draft.change.payload.noteId, {
        note: draft.change.payload,
        author: role,
      });
    if (draft.change.kind === "note.delete")
      notes.delete(draft.change.payload.noteId);
  }
  const chosen = selected ?? questions[0];
  const storedReview = objects.find(
    (item) => item.kind === "reviews" && item.id === chosen,
  );
  const pendingReview =
    chosen && latestDraft(drafts, "reviews/" + chosen)?.change;
  const review =
    pendingReview && pendingReview.kind === "review.upsert"
      ? pendingReview.payload
      : storedReview?.kind === "reviews"
        ? storedReview.payload
        : undefined;
  const derived = savedProgress(
    fields.filter((field) => field.questionId === chosen),
    objects,
  );

  function submitNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = String(new FormData(event.currentTarget).get("body")).trim();
    if (!writable || !body) return;
    const note = editing
      ? { ...editing, body }
      : {
          noteId: crypto.randomUUID(),
          body,
          pageId,
          questionId: selected ?? undefined,
        };
    workspace.submit(
      { kind: "note.upsert", payload: note },
      "notes/" + note.noteId,
      pageId,
    );
    event.currentTarget.reset();
    setEditing(undefined);
  }

  return (
    <aside
      id="lesson-discussion"
      className={styles.discussion}
      aria-label={text.title}
    >
      {questions.length > 0 && (
        <label>
          {text.target}
          <select
            value={selected ?? ""}
            onChange={(event) => focus(event.target.value || null)}
          >
            <option value="">{text.wholePage}</option>
            {questions.map((id) => (
              <option key={id} value={id}>
                {labelFor(id)}
              </option>
            ))}
          </select>
        </label>
      )}
      <section aria-label={text.notes}>
        <h2>{text.notes}</h2>
        {notes.size > 0 && (
          <ul className={styles.notes}>
            {[...notes.values()].map(({ note, author }) => (
              <li key={note.noteId}>
                <small>
                  {text[author]}
                  {note.questionId && questions.includes(note.questionId) && (
                    <>
                      {" "}
                      ·{" "}
                      <button
                        type="button"
                        onClick={() => focus(note.questionId!)}
                      >
                        {labelFor(note.questionId)}
                      </button>
                    </>
                  )}
                </small>
                <p>{note.body}</p>
                {author === role && (
                  <div className={styles.actions}>
                    <button
                      type="button"
                      disabled={!writable}
                      onClick={() => setEditing(note)}
                    >
                      {text.edit}
                    </button>
                    <button
                      type="button"
                      disabled={!writable}
                      onClick={() => {
                        workspace.submit(
                          {
                            kind: "note.delete",
                            payload: { noteId: note.noteId },
                          },
                          "notes/" + note.noteId,
                          pageId,
                        );
                        if (editing?.noteId === note.noteId)
                          setEditing(undefined);
                      }}
                    >
                      {text.remove}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <form key={editing?.noteId ?? "new"} onSubmit={submitNote}>
          <label>
            {text.note}
            <textarea
              name="body"
              defaultValue={editing?.body}
              maxLength={1024}
              rows={2}
              disabled={!writable}
              required
            />
          </label>
          <div className={styles.actions}>
            <button type="submit" disabled={!writable}>
              {editing ? text.update : text.add}
            </button>
            {editing && (
              <button type="button" onClick={() => setEditing(undefined)}>
                {text.cancel}
              </button>
            )}
          </div>
        </form>
      </section>
      {chosen && (
        <section aria-label={text.progress}>
          <h2>
            {text.progress} · {labelFor(chosen)}
          </h2>
          {role === "teacher" ? (
            <ReviewForm
              key={chosen + "/" + (storedReview?.revision ?? 0)}
              text={text}
              initial={
                review ?? { questionId: chosen, status: derived, comment: "" }
              }
              writable={writable}
              save={(payload) =>
                workspace.submit(
                  { kind: "review.upsert", payload },
                  "reviews/" + chosen,
                  pageId,
                )
              }
            />
          ) : (
            <>
              <p>{text.states[review?.status ?? derived]}</p>
              {review?.comment && (
                <p className={styles.comment}>{review.comment}</p>
              )}
            </>
          )}
        </section>
      )}
    </aside>
  );
}

function ReviewForm({
  text,
  initial,
  writable,
  save,
}: {
  text: Labels;
  initial: Review;
  writable: boolean;
  save: (review: Review) => void;
}) {
  const [status, setStatus] = useState<ReviewStatus>();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!writable) return;
        const data = new FormData(event.currentTarget);
        save({
          questionId: initial.questionId,
          status: data.get("status") as ReviewStatus,
          comment: String(data.get("comment")).trim(),
        });
      }}
    >
      <label>
        {text.status}
        <select
          name="status"
          value={status ?? initial.status}
          onChange={(event) => setStatus(event.target.value as ReviewStatus)}
          disabled={!writable}
        >
          {(Object.keys(text.states) as ReviewStatus[]).map((status) => (
            <option key={status} value={status}>
              {text.states[status]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.comment}
        <textarea
          name="comment"
          defaultValue={initial.comment}
          maxLength={2048}
          rows={2}
          disabled={!writable}
        />
      </label>
      <button type="submit" disabled={!writable}>
        {text.save}
      </button>
    </form>
  );
}
