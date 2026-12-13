import { useCallback, useEffect, useRef, useState } from "react";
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
    pageNoteTitle: "Ghi chú trang này",
    note: "Nội dung ghi chú",
    placeholder: "Gõ ghi chú cho trang này — tự động lưu khi gõ…",
    autoHint: "Tự động lưu",
    saving: "Đang lưu…",
    saved: "Đã tự lưu",
    peerTeacher: "Ghi chú của giáo viên",
    peerStudent: "Ghi chú của học sinh",
    extraNotes: "Ghi chú trước đó",
    remove: "Xóa",
    wholePage: "Cả trang",
    question: "Câu",
    target: "Câu hỏi",
    progress: "Tiến độ và nhận xét",
    status: "Tiến độ",
    comment: "Nhận xét của giáo viên",
    commentPlaceholder: "Nhập nhận xét ngắn cho câu hỏi này…",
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
    pageNoteTitle: "Page note",
    note: "Note text",
    placeholder: "Type notes for this page — saved automatically…",
    autoHint: "Auto-save",
    saving: "Saving…",
    saved: "Saved",
    peerTeacher: "Teacher's note",
    peerStudent: "Student's note",
    extraNotes: "Earlier notes",
    remove: "Delete",
    wholePage: "Whole page",
    question: "Question",
    target: "Question",
    progress: "Progress and feedback",
    status: "Progress",
    comment: "Teacher feedback",
    commentPlaceholder: "Add a short comment for this question…",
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

const AUTOSAVE_MS = 450;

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

  const myNotes = [...notes.values()].filter((entry) => entry.author === role);
  const primaryNote = myNotes[0]?.note;
  const extraLegacyNotes = myNotes.slice(1);
  const peerNotes = [...notes.values()].filter(
    (entry) => entry.author !== role,
  );

  const remoteBody = primaryNote?.body ?? "";
  const [body, setBody] = useState(remoteBody);
  const [savePhase, setSavePhase] = useState<"idle" | "saving" | "saved">(
    remoteBody ? "saved" : "idle",
  );

  const noteIdRef = useRef<string>(primaryNote?.noteId ?? crypto.randomUUID());
  const bodyRef = useRef(body);
  const dirtyRef = useRef(false);
  const composingRef = useRef(false);
  const lastSubmittedRef = useRef(remoteBody);
  const hasPersistedRef = useRef(Boolean(primaryNote));
  const timerRef = useRef<number | undefined>(undefined);
  const writableRef = useRef(writable);

  useEffect(() => {
    writableRef.current = writable;
  }, [writable]);

  useEffect(() => {
    if (primaryNote?.noteId) {
      noteIdRef.current = primaryNote.noteId;
      hasPersistedRef.current = true;
    }
    if (!dirtyRef.current && remoteBody !== bodyRef.current) {
      bodyRef.current = remoteBody;
      lastSubmittedRef.current = remoteBody;
      setBody(remoteBody);
      setSavePhase(remoteBody ? "saved" : "idle");
    }
  }, [primaryNote?.noteId, remoteBody]);

  const flushSave = useCallback(() => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    if (!writableRef.current || composingRef.current) return;
    const trimmed = bodyRef.current.trim();
    dirtyRef.current = false;

    if (trimmed === lastSubmittedRef.current) {
      setSavePhase(trimmed ? "saved" : "idle");
      return;
    }

    const noteId = noteIdRef.current;
    if (trimmed.length > 0) {
      workspace.submit(
        {
          kind: "note.upsert",
          payload: { noteId, body: trimmed, pageId },
        },
        "notes/" + noteId,
        pageId,
      );
      lastSubmittedRef.current = trimmed;
      hasPersistedRef.current = true;
      setSavePhase("saved");
    } else if (hasPersistedRef.current || lastSubmittedRef.current.length > 0) {
      workspace.submit(
        { kind: "note.delete", payload: { noteId } },
        "notes/" + noteId,
        pageId,
      );
      lastSubmittedRef.current = "";
      hasPersistedRef.current = false;
      setSavePhase("idle");
    }
  }, [pageId, workspace]);

  const scheduleSave = useCallback(() => {
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    setSavePhase("saving");
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      flushSave();
    }, AUTOSAVE_MS);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (dirtyRef.current) flushSave();
      else if (timerRef.current !== undefined)
        window.clearTimeout(timerRef.current);
    };
  }, [flushSave]);

  const pendingNoteDraft = drafts.some(
    (entry) =>
      entry.target === "notes/" + noteIdRef.current &&
      entry.issue !== "rejected",
  );
  const badgeText =
    savePhase === "saving" || pendingNoteDraft
      ? text.saving
      : savePhase === "saved" && body.trim()
        ? text.saved
        : text.autoHint;
  const badgeTone =
    savePhase === "saving" || pendingNoteDraft
      ? "saving"
      : savePhase === "saved" && body.trim()
        ? "saved"
        : "idle";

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
  const effectiveStatus = review?.status ?? derived;

  return (
    <aside
      id="lesson-discussion"
      className={styles.discussion}
      aria-label={text.title}
    >
      <section className={styles.card} aria-label={text.notes}>
        <header className={styles.cardHeader}>
          <h2>{text.pageNoteTitle}</h2>
          <span
            className={styles.statusBadge}
            data-tone={badgeTone}
            role="status"
          >
            {badgeText}
          </span>
        </header>

        <div className={styles.notepadWrap}>
          <textarea
            className={styles.notepad}
            aria-label={text.note}
            placeholder={text.placeholder}
            value={body}
            maxLength={1024}
            rows={5}
            disabled={!writable}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={(event) => {
              composingRef.current = false;
              const next = event.currentTarget.value;
              bodyRef.current = next;
              dirtyRef.current = true;
              setBody(next);
              scheduleSave();
            }}
            onChange={(event) => {
              const next = event.currentTarget.value;
              bodyRef.current = next;
              dirtyRef.current = true;
              setBody(next);
              if (!composingRef.current) scheduleSave();
            }}
            onBlur={() => {
              if (dirtyRef.current) flushSave();
            }}
          />
          {body.length >= 820 && (
            <span className={styles.charCount}>{body.length}/1024</span>
          )}
        </div>

        {peerNotes.length > 0 && (
          <div className={styles.peerList}>
            {peerNotes.map(({ note, author }) => (
              <div key={note.noteId} className={styles.peerCard}>
                <span className={styles.peerAuthor}>
                  {author === "teacher" ? text.peerTeacher : text.peerStudent}
                </span>
                <p className={styles.peerBody}>{note.body}</p>
              </div>
            ))}
          </div>
        )}

        {extraLegacyNotes.length > 0 && (
          <div className={styles.legacyBlock}>
            <span className={styles.legacyLabel}>{text.extraNotes}</span>
            <ul className={styles.notes}>
              {extraLegacyNotes.map(({ note }) => (
                <li key={note.noteId}>
                  <p>{note.body}</p>
                  <button
                    type="button"
                    className={styles.subtleBtn}
                    disabled={!writable}
                    onClick={() =>
                      workspace.submit(
                        {
                          kind: "note.delete",
                          payload: { noteId: note.noteId },
                        },
                        "notes/" + note.noteId,
                        pageId,
                      )
                    }
                  >
                    {text.remove}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {chosen && (
        <section className={styles.card} aria-label={text.progress}>
          <header className={styles.cardHeader}>
            <h2>
              {text.progress} · {labelFor(chosen)}
            </h2>
            {questions.length > 1 && (
              <select
                className={styles.questionPicker}
                aria-label={text.target}
                value={chosen}
                onChange={(event) => focus(event.target.value || null)}
              >
                {questions.map((id) => (
                  <option key={id} value={id}>
                    {labelFor(id)}
                  </option>
                ))}
              </select>
            )}
          </header>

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
            <div className={styles.studentReview}>
              <span
                className={styles.progressPill}
                data-status={effectiveStatus}
              >
                {text.states[effectiveStatus]}
              </span>
              {review?.comment && (
                <p className={styles.comment}>{review.comment}</p>
              )}
            </div>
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
      className={styles.reviewForm}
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
      <label className={styles.fieldRow}>
        <span>{text.status}</span>
        <select
          name="status"
          value={status ?? initial.status}
          onChange={(event) => setStatus(event.target.value as ReviewStatus)}
          disabled={!writable}
        >
          {(Object.keys(text.states) as ReviewStatus[]).map((item) => (
            <option key={item} value={item}>
              {text.states[item]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.fieldRow}>
        <span>{text.comment}</span>
        <textarea
          name="comment"
          defaultValue={initial.comment}
          placeholder={text.commentPlaceholder}
          maxLength={2048}
          rows={3}
          disabled={!writable}
        />
      </label>
      <button type="submit" className={styles.primaryBtn} disabled={!writable}>
        {text.save}
      </button>
    </form>
  );
}
