import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ControlIcon } from "../classroom/ControlIcon";
import LessonReader from "./LessonReader";
import { StudyHints } from "./StudyHints";
import { TutorLauncher } from "./TutorDesk";
import type { LessonReference, Manifest } from "./contracts";
import type { Role, Stroke } from "./learningTypes";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { ListeningCue, LiveStudy, StudyViewport } from "./LiveStudy";
import { LessonDiscussion } from "./LessonDiscussion";
import { AssessmentPanel, type AssessmentView } from "./AssessmentPanel";
import type { Tool } from "./VectorLayer";
import { PageWorkbench } from "./PageWorkbench";
import { words, type Language } from "./workbenchWords";
import styles from "./workbench.module.css";
type History = { stroke: Stroke; removed: boolean };
type Props = {
  workspace: LearningWorkspace;
  live: LiveStudy;
  lesson: LessonReference;
  role: Role;
  selfStudy: boolean;
  followTeacher: boolean;
  openSettings: () => void;
  studyMode?: string;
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
    followTeacher,
    openSettings,
    studyMode,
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
  const [tutorOutlet, setTutorOutlet] = useState<HTMLDivElement | null>(null);
  const conflicts = page.drafts.filter((draft) => draft.issue === "conflict");
  const rejected = page.drafts.filter((draft) => draft.issue === "rejected");
  const retry = page.drafts.some((draft) => draft.issue === "retry");
  const queued =
    page.drafts.some((draft) => draft.issue !== "rejected") || page.unsaved > 0;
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
      role={role}
      selfStudy={selfStudy}
      language={language}
      active={active}
      showTitle={showTitle}
      followTeacher={followTeacher}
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
      tools={(manifest, frame) => (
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
            {page.unsaved > 0
              ? (page.queueFull ? labels.queueFull : labels.storage) +
                " · " +
                labels.unsaved(page.unsaved)
              : page.storageError
                ? labels.storage
                : page.error
                  ? labels.readError
                  : conflicts.length
                    ? labels.conflict
                    : rejected.length
                      ? labels.rejected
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
            {(retry || page.storageError || page.unsaved > 0) && (
              <button type="button" onClick={() => workspace.retry()}>
                {labels.retry}
              </button>
            )}
            {rejected.map((draft) => (
              <button
                key={draft.id}
                type="button"
                onClick={() => workspace.discardRejected(draft.id)}
              >
                {labels.discardRejected}
              </button>
            ))}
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
          {frame &&
            studyMode !== undefined &&
            lesson.documentId &&
            page.online &&
            page.page === frame.metadata.pageId &&
            (selfStudy || role === "teacher") && (
              <TutorLauncher
                key={frame.metadata.pageId + ":" + role + ":" + studyMode}
                workspace={workspace}
                openSettings={openSettings}
                role={role}
                pageId={frame.metadata.pageId}
                outlet={role === "student" ? tutorOutlet : undefined}
                question={question}
                selectedExercise={
                  frame.metadata.exercises?.find((exercise) =>
                    frame.metadata.fields.some(
                      (field) =>
                        field.questionId === question &&
                        exercise.fieldIds.includes(field.id),
                    ),
                  )?.id
                }
                exercises={frame.metadata.exercises ?? []}
                revision={page.revision}
                pending={page.drafts.some(
                  (draft) =>
                    draft.page === frame.metadata.pageId &&
                    draft.change.kind === "response.upsert",
                )}
                jump={(destination, questionId) =>
                  onFocus?.(destination, questionId, true)
                }
              />
            )}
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
      overlay={(frame, audioController, spatialPage) => (
        <PageWorkbench
          key={frame.metadata.pageId}
          frame={frame}
          workspace={workspace}
          live={live}
          state={page}
          role={role}
          selfStudy={selfStudy}
          audioController={audioController}
          spatialPage={spatialPage}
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
            role === "student" &&
            studyMode !== undefined &&
            lesson.documentId &&
            page.online && (
              <div className={styles.tutorOutlet} ref={setTutorOutlet} />
            )}
          {selfStudy &&
            page.online &&
            lesson.documentId &&
            frame.metadata.exercises?.some(
              (exercise) => exercise.hasStudyHint,
            ) && (
              <div className={styles.bookHints}>
                <StudyHints
                  key={frame.metadata.pageId + language}
                  workspace={workspace}
                  pageId={frame.metadata.pageId}
                  exercises={frame.metadata.exercises.filter(
                    (exercise) => exercise.hasStudyHint,
                  )}
                  language={language}
                />
              </div>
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
