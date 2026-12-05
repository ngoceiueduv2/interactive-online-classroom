import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { ControlIcon } from "../classroom/ControlIcon";
import LessonReader from "./LessonReader";
import { StudyHints } from "./StudyHints";
import type { Frame } from "./LessonPages";
import type { LessonReference, Manifest } from "./contracts";
import {
  latestDraft,
  type AnswerValue,
  type LessonAssessment,
  type Point,
  type Role,
  type Stroke,
} from "./learningTypes";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { ListeningCue, LiveStudy, StudyViewport } from "./LiveStudy";
import { AnswerField, placement } from "./AnswerFields";
import { LessonDiscussion } from "./LessonDiscussion";
import { AssessmentPanel, type AssessmentView } from "./AssessmentPanel";
import {
  VectorLayer,
  lineStyle,
  type DisplayStroke,
  type Tool,
} from "./VectorLayer";
import styles from "./workbench.module.css";

const words = {
  vi: {
    select: "Chọn / trả lời",
    pen: "Bút",
    highlight: "Tô sáng",
    text: "Văn bản",
    erase: "Tẩy",
    undo: "Hoàn tác",
    redo: "Làm lại",
    saved: "Đã lưu",
    saving: "Đang lưu…",
    local: "Chờ gửi",
    offline: "Đang ngoại tuyến",
    conflict: "Bản lưu đã thay đổi",
    retry: "Gửi lại",
    keep: "Giữ bản của tôi",
    useRemote: "Dùng bản đã lưu",
    storage: "Chưa lưu được trên thiết bị",
    readError: "Chưa tải được bài làm",
    add: "Thêm chữ",
    cancel: "Hủy",
    annotation: "Chữ trên PDF",
  },
  en: {
    select: "Select / answer",
    pen: "Pen",
    highlight: "Highlight",
    text: "Text",
    erase: "Erase",
    undo: "Undo",
    redo: "Redo",
    saved: "Saved",
    saving: "Saving…",
    local: "Waiting to send",
    offline: "Offline",
    conflict: "The saved version changed",
    retry: "Retry",
    keep: "Keep my edit",
    useRemote: "Use saved version",
    storage: "Could not save on this device",
    readError: "Could not load saved work",
    add: "Add text",
    cancel: "Cancel",
    annotation: "Text on the PDF",
  },
} as const;
type Language = keyof typeof words;
type History = { stroke: Stroke; removed: boolean };
type Props = {
  workspace: LearningWorkspace;
  live: LiveStudy;
  lesson: LessonReference;
  role: Role;
  selfStudy: boolean;
  language: Language;
  active: boolean;
  showTitle: boolean;
  discussionOutlet: HTMLDivElement | null;
  openDiscussion: () => void;
  canPrefetch: boolean;
  pageId?: string;
  onPage?: (page: string) => void;
  onFocus?: (page: string, question: string | null, navigate?: boolean) => void;
  scrollToQuestion?: boolean;
  question?: string | null;
  onShown: (page: string) => void;
  onManifest?: (manifest: Manifest) => void;
  onLessonAudio?: (track: MediaStreamTrack | null) => void;
  onLessonVideoAudio?: (track: MediaStreamTrack | null) => void;
  listening?: ListeningCue | null;
  viewport?: StudyViewport;
  onViewport?: LiveStudy["viewport"];
  onComposition: (active: boolean) => void;
  extra?: (manifest: Manifest) => React.ReactNode;
};

export default function LearningDocument(props: Props) {
  const {
    workspace,
    live,
    lesson,
    role,
    selfStudy,
    language,
    active,
    showTitle,
    discussionOutlet,
    openDiscussion,
    canPrefetch,
    pageId,
    onPage,
    onFocus,
    scrollToQuestion,
    question,
    onShown,
    onManifest,
    onLessonAudio,
    onLessonVideoAudio,
    listening,
    viewport,
    onViewport,
    onComposition,
    extra,
  } = props;
  const labels = words[language];
  const page = useSyncExternalStore(workspace.subscribe, workspace.snapshot);
  const [tool, setTool] = useState<Tool>("select");
  const [undo, setUndo] = useState<History[]>([]);
  const [redo, setRedo] = useState<History[]>([]);
  const [assessment, setAssessment] = useState<AssessmentView>();
  const conflicts = page.drafts.filter((draft) => draft.issue === "conflict");
  const retry = page.drafts.some((draft) => draft.issue === "retry");
  const queued = page.drafts.length > 0;
  const onThisPage = (entry: History) => entry.stroke.pageId === page.page;

  function put(stroke: Stroke) {
    workspace.submit(
      { kind: "annotation.upsert", payload: stroke },
      "annotations/" + stroke.annotationId,
      stroke.pageId,
    );
  }
  function remove(stroke: Stroke) {
    workspace.submit(
      {
        kind: "annotation.delete",
        payload: { annotationId: stroke.annotationId },
      },
      "annotations/" + stroke.annotationId,
      stroke.pageId,
    );
  }
  function record(stroke: Stroke, removed: boolean) {
    if (removed) remove(stroke);
    else put(stroke);
    setUndo((history) => [...history.slice(-39), { stroke, removed }]);
    setRedo([]);
  }
  function rewind(backward: boolean) {
    const history = backward ? undo : redo;
    const index = history.findLastIndex(onThisPage);
    const previous = history[index];
    if (!previous) return;
    const removed = !previous.removed;
    const stroke = removed
      ? previous.stroke
      : { ...previous.stroke, annotationId: crypto.randomUUID() };
    if (removed) remove(stroke);
    else put(stroke);
    if (backward) {
      setUndo(undo.filter((_, i) => i !== index));
      setRedo([...redo, { stroke, removed }]);
    } else {
      setRedo(redo.filter((_, i) => i !== index));
      setUndo([...undo, { stroke, removed }]);
    }
  }

  return (
    <LessonReader
      lesson={lesson}
      language={language}
      active={active}
      showTitle={showTitle}
      canPrefetch={canPrefetch}
      pageId={pageId}
      onPage={onPage}
      onManifest={onManifest}
      onLessonAudio={onLessonAudio}
      onLessonVideoAudio={onLessonVideoAudio}
      listening={listening}
      viewport={viewport}
      onViewport={onViewport}
      onListen={
        role === "teacher" && lesson.documentId && page.online
          ? live.listen.bind(live)
          : undefined
      }
      onComposition={onComposition}
      onCursor={(pageId, point) => live.cursor(pageId, point)}
      tools={(manifest) => (
        <>
          <div
            className={styles.tools}
            aria-label={language === "vi" ? "Công cụ PDF" : "PDF tools"}
          >
            {(["select", "pen", "highlight", "text", "erase"] as const).map(
              (mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={tool === mode}
                  aria-label={labels[mode]}
                  title={labels[mode]}
                  onClick={() => setTool(mode)}
                  disabled={!page.ready}
                >
                  <ControlIcon name={mode} />
                </button>
              ),
            )}
            <button
              type="button"
              aria-label={labels.undo}
              title={labels.undo}
              disabled={!undo.some(onThisPage) || queued}
              onClick={() => rewind(true)}
            >
              <ControlIcon name="undo" />
            </button>
            <button
              type="button"
              aria-label={labels.redo}
              title={labels.redo}
              disabled={!redo.some(onThisPage) || queued}
              onClick={() => rewind(false)}
            >
              <ControlIcon name="redo" />
            </button>
          </div>
          <div className={styles.saves} role="status">
            {page.storageError
              ? labels.storage
              : page.error
                ? labels.readError
                : conflicts.length
                  ? labels.conflict
                  : !page.online
                    ? queued
                      ? labels.local
                      : labels.offline
                    : queued
                      ? retry
                        ? labels.local
                        : labels.saving
                      : page.ready
                        ? labels.saved
                        : ""}
            {(retry || page.storageError) && (
              <button type="button" onClick={() => workspace.retry()}>
                {labels.retry}
              </button>
            )}
            {page.error && (
              <button type="button" onClick={() => void workspace.refresh()}>
                {labels.retry}
              </button>
            )}
            {conflicts.map((draft) => (
              <span key={draft.id}>
                <button
                  type="button"
                  onClick={() => workspace.resolveConflict(draft.target, true)}
                >
                  {labels.keep}
                </button>
                <button
                  type="button"
                  onClick={() => workspace.resolveConflict(draft.target, false)}
                >
                  {labels.useRemote}
                </button>
              </span>
            ))}
          </div>
          {extra?.(manifest)}
          {role === "teacher" && lesson.documentId && (
            <button
              type="button"
              aria-label={language === "vi" ? "Chấm bài" : "Check answers"}
              title={language === "vi" ? "Chấm bài" : "Check answers"}
              aria-expanded={!!assessment}
              disabled={!page.online || assessment === "loading"}
              onClick={() => {
                if (assessment && assessment !== "error") {
                  setAssessment(undefined);
                  return;
                }
                setAssessment("loading");
                void workspace
                  .grade()
                  .then((result) => setAssessment(result ?? "missing"))
                  .catch(() => setAssessment("error"));
              }}
            >
              <ControlIcon name="check" />
            </button>
          )}
        </>
      )}
      overlay={(frame) => (
        <PageWorkbench
          key={frame.metadata.pageId}
          frame={frame}
          workspace={workspace}
          live={live}
          state={page}
          role={role}
          language={language}
          tool={tool}
          record={record}
          focus={onFocus}
          question={question}
          scrollToQuestion={scrollToQuestion}
          onShown={onShown}
          canCheck={!!lesson.documentId}
        />
      )}
      panel={(frame, manifest) => (
        <>
          {selfStudy &&
            page.online &&
            lesson.documentId &&
            frame.metadata.exercises?.some(
              (exercise) => exercise.hasStudyHint,
            ) && (
              <StudyHints
                key={frame.metadata.pageId + language}
                workspace={workspace}
                pageId={frame.metadata.pageId}
                exercises={frame.metadata.exercises.filter(
                  (exercise) => exercise.hasStudyHint,
                )}
                language={language}
              />
            )}
          {assessment && (
            <AssessmentPanel
              result={assessment}
              manifest={manifest}
              language={language}
              review={(answer) => {
                onFocus?.(answer.pageId, answer.questionId, true);
                setAssessment(undefined);
                openDiscussion();
              }}
            />
          )}
          {discussionOutlet &&
            createPortal(
              <LessonDiscussion
                key={frame.metadata.pageId}
                metadata={frame.metadata}
                question={question}
                role={role}
                language={language}
                workspace={workspace}
                state={page}
                focus={(questionId) =>
                  onFocus?.(frame.metadata.pageId, questionId, true)
                }
              />,
              discussionOutlet,
            )}
        </>
      )}
    />
  );
}

function PageWorkbench({
  frame,
  workspace,
  live,
  state,
  role,
  language,
  tool,
  record,
  focus,
  question,
  scrollToQuestion = true,
  onShown,
  canCheck,
}: {
  frame: Frame;
  workspace: LearningWorkspace;
  live: LiveStudy;
  state: ReturnType<LearningWorkspace["snapshot"]>;
  role: Role;
  language: Language;
  tool: Tool;
  record: (stroke: Stroke, removed: boolean) => void;
  focus?: Props["onFocus"];
  scrollToQuestion?: boolean;
  question?: string | null;
  onShown: Props["onShown"];
  canCheck: boolean;
}) {
  const labels = words[language];
  const { pageId, fields } = frame.metadata;
  const exercises = canCheck ? (frame.metadata.exercises ?? []) : [];
  const [checks, setChecks] = useState<
    Record<string, LessonAssessment | "pending" | "missing" | "failed">
  >({});
  const activity = useSyncExternalStore(live.subscribe, live.snapshot);
  const [writing, setWriting] = useState<Point>();
  const focusBox = useRef<HTMLDivElement>(null);
  const shown = useRef(onShown);
  shown.current = onShown;
  const valid = state.page === pageId && state.ready;
  useEffect(() => {
    workspace.showPage(pageId);
    shown.current(pageId);
  }, [pageId, workspace]);
  useEffect(() => {
    if (scrollToQuestion)
      focusBox.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [question, scrollToQuestion]);
  const objects = state.page === pageId ? state.objects : [];
  const drafts = useMemo(
    () => state.drafts.filter((draft) => draft.page === pageId),
    [state.drafts, pageId],
  );
  const responses = new Map(
    objects
      .filter((object) => object.kind === "responses")
      .map((object) => [object.id, object]),
  );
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
          disabled={!valid || !state.online || pending || result === "pending"}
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
  const strokes = useMemo(() => {
    const strokeMap = new Map<string, DisplayStroke>();
    for (const value of state.page === pageId ? state.objects : [])
      if (value.kind === "annotations") {
        strokeMap.set(value.id, {
          stroke: value.payload,
          mine: value.authorRole === role,
        });
      }
    for (const draft of drafts) {
      if (latestDraft(drafts, draft.target) !== draft) continue;
      if (draft.change.kind === "annotation.upsert")
        strokeMap.set(draft.change.payload.annotationId, {
          stroke: draft.change.payload,
          mine: true,
        });
      if (draft.change.kind === "annotation.delete")
        strokeMap.delete(draft.change.payload.annotationId);
    }
    return [...strokeMap.values()];
  }, [state.page, state.objects, drafts, role, pageId]);
  const marker =
    activity.cursor?.kind === "cursor" && activity.cursor.pageId === pageId
      ? activity.cursor.payload
      : undefined;
  const remoteStroke =
    activity.stroke?.kind === "stroke" && activity.stroke.pageId === pageId
      ? activity.stroke.payload
      : undefined;
  const remoteDraft =
    activity.draft?.kind === "draft" && activity.draft.pageId === pageId
      ? activity.draft.payload
      : undefined;
  const focused = fields.find((field) => field.questionId === question);
  const box =
    focused &&
    ("region" in focused ? focused.region : focused.options[0]?.region);
  const ink = fields.filter((field) => field.type === "ink");
  const hitInk = (point: Point) =>
    ink.find(
      ({ region }) =>
        point.x >= region.x &&
        point.x <= region.x + region.width &&
        point.y >= region.y &&
        point.y <= region.y + region.height,
    );
  return (
    <div className={styles.sheet} data-editable={valid && tool === "select"}>
      {exerciseActions}
      {box && (
        <div
          ref={focusBox}
          style={placement(box)}
          className={styles.question}
          data-study-question={question}
        />
      )}
      {marker && (
        <span
          style={{ left: marker.x * 100 + "%", top: marker.y * 100 + "%" }}
          className={styles.cursor}
          data-remote-cursor
          aria-hidden="true"
        />
      )}
      {remoteDraft && role === "teacher" && (
        <output className={styles.draft} data-study-draft aria-live="off">
          {language === "vi" ? "Đang nhập" : "Live draft"} · {remoteDraft.text}
        </output>
      )}
      {fields.map((field) => {
        const target = "responses/" + field.id;
        const optimistic = latestDraft(drafts, target)?.change;
        const stored = responses.get(field.id);
        const value: AnswerValue =
          optimistic?.kind === "response.upsert"
            ? optimistic.payload.value
            : stored?.kind === "responses"
              ? stored.payload.value
              : null;
        return (
          <AnswerField
            key={field.id}
            field={field}
            value={value}
            grade={gradeByField.get(field.id)}
            role={role}
            language={language}
            writable={valid && role === "student" && !state.storageError}
            focus={() => focus?.(pageId, field.questionId)}
            draftPreview={(text) => live.draft(pageId, field.id, text)}
            submit={(value, debounce) => {
              if (
                stored?.kind === "responses" &&
                JSON.stringify(value) ===
                  JSON.stringify(stored.payload.value) &&
                !optimistic
              )
                return;
              workspace.submit(
                {
                  kind: "response.upsert",
                  payload: { fieldId: field.id, value },
                },
                target,
                pageId,
                undefined,
                debounce,
              );
            }}
          />
        );
      })}
      <VectorLayer
        width={frame.width}
        height={frame.height}
        tool={valid ? tool : "select"}
        strokes={strokes}
        remoteStroke={remoteStroke}
        commit={(points, kind) =>
          record(
            {
              annotationId: crypto.randomUUID(),
              pageId,
              fieldId: hitInk(points[0])?.id,
              kind,
              points,
              style: lineStyle(kind),
            },
            false,
          )
        }
        erase={(stroke) => record(stroke, true)}
        openText={setWriting}
        preview={(points, kind) => live.stroke(pageId, kind, points)}
      />
      {writing && (
        <form
          className={styles.annotation}
          style={placement({
            x: Math.min(writing.x, 0.58),
            y: Math.min(writing.y, 0.8),
            width: 0.42,
            height: 0.2,
          })}
          onSubmit={(event) => {
            event.preventDefault();
            const content = String(
              new FormData(event.currentTarget).get("text"),
            ).trim();
            if (content)
              record(
                {
                  annotationId: crypto.randomUUID(),
                  pageId,
                  kind: "text",
                  text: content,
                  region: {
                    x: Math.min(writing.x, 0.58),
                    y: Math.min(writing.y, 0.86),
                    width: 0.42,
                    height: 0.14,
                  },
                  style: { color: "#253f81", width: 0.01, opacity: 1 },
                },
                false,
              );
            setWriting(undefined);
          }}
        >
          <textarea
            name="text"
            aria-label={labels.annotation}
            maxLength={300}
            autoFocus
            required
          />
          <div>
            <button type="submit">{labels.add}</button>{" "}
            <button type="button" onClick={() => setWriting(undefined)}>
              {labels.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
