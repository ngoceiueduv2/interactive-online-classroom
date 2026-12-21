import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useExerciseChecks } from "./ExerciseCheckLayer";
import type { Rect } from "./contracts";
import type { Frame } from "./LessonPages";
import type { LessonAudioController } from "./LessonAudioController";
import { ReadingInteractiveLayer } from "./ReadingInteractiveLayer";
import type { TutorSpatialPage } from "./spatialReading";
import {
  latestDraft,
  type AnswerValue,
  type Point,
  type Role,
  type Stroke,
} from "./learningTypes";
import type { LearningWorkspace } from "./LearningWorkspace";
import type { LiveStudy } from "./LiveStudy";
import { AnswerField, placement } from "./AnswerFields";
import {
  VectorLayer,
  lineStyle,
  type DisplayStroke,
  type Tool,
} from "./VectorLayer";
import { words, type Language } from "./workbenchWords";
import styles from "./workbench.module.css";
export function PageWorkbench({
  frame,
  workspace,
  live,
  state,
  role,
  selfStudy,
  audioController,
  spatialPage,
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
  selfStudy: boolean;
  audioController: LessonAudioController;
  spatialPage: TutorSpatialPage | null;
  language: Language;
  tool: Tool;
  record: (stroke: Stroke, removed: boolean) => void;
  focus?: (page: string, question: string | null, navigate?: boolean) => void;
  scrollToQuestion?: boolean;
  question?: string | null;
  onShown: (page: string) => void;
  canCheck: boolean;
}) {
  const labels = words[language];
  const { pageId, fields } = frame.metadata;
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
  // Edits refused by the device outbox are still shown, newest first.
  const unsaved = useMemo(
    () =>
      new Map(
        state.unsavedChanges
          .filter((item) => item.page === pageId)
          .map((item) => [item.target, item.change]),
      ),
    [state.unsavedChanges, pageId],
  );
  const responses = new Map(
    objects
      .filter((object) => object.kind === "responses")
      .map((object) => [object.id, object]),
  );
  const { gradeByField, exerciseActions } = useExerciseChecks({
    frame,
    workspace,
    language,
    canCheck,
    valid,
    online: state.online,
    drafts,
    responses,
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
    for (const change of unsaved.values()) {
      if (change.kind === "annotation.upsert")
        strokeMap.set(change.payload.annotationId, {
          stroke: change.payload,
          mine: true,
        });
      if (change.kind === "annotation.delete")
        strokeMap.delete(change.payload.annotationId);
    }
    return [...strokeMap.values()];
  }, [state.page, state.objects, drafts, unsaved, role, pageId]);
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
  const focusedFields = question
    ? fields.filter((field) => field.questionId === question)
    : [];
  const isChoiceQuestion =
    focusedFields.length > 0 &&
    focusedFields.every((field) => !("region" in field));
  const box = (() => {
    if (!scrollToQuestion || focusedFields.length === 0) return undefined;
    const regions: Rect[] = focusedFields.flatMap((field) =>
      "region" in field
        ? [field.region]
        : field.options.map((option) => option.region),
    );
    if (regions.length === 0) return undefined;
    const minX = Math.min(...regions.map((r) => r.x));
    const minY = Math.min(...regions.map((r) => r.y));
    const maxX = Math.max(...regions.map((r) => r.x + r.width));
    const maxY = Math.max(...regions.map((r) => r.y + r.height));
    const padX = isChoiceQuestion ? 0.004 : 0;
    const padY = isChoiceQuestion ? 0.003 : 0;
    const x = Math.max(0, minX - padX);
    const y = Math.max(0, minY - padY);
    const right = Math.min(1, maxX + padX);
    const bottom = Math.min(1, maxY + padY);
    return {
      x,
      y,
      width: Math.max(0.001, right - x),
      height: Math.max(0.001, bottom - y),
    };
  })();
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
      <ReadingInteractiveLayer
        spatialPage={spatialPage}
        controller={audioController}
        workspace={workspace}
        pageId={pageId}
        role={role}
        selfStudy={selfStudy}
        canLookup={canCheck && state.online}
        language={language}
        disabled={tool !== "select"}
      />
      {exerciseActions}
      {box && (
        <div
          ref={focusBox}
          style={placement(box)}
          className={styles.question}
          data-study-question={question}
          data-choice-group={isChoiceQuestion || undefined}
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
        const optimistic =
          unsaved.get(target) ?? latestDraft(drafts, target)?.change;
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
            // An edit the device outbox refuses stays in memory as unsaved; keep typing possible.
            writable={valid && role === "student"}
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
