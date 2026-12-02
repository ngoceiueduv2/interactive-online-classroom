import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import type { Point, Result } from "./learningTypes";

export type Place = { pageId: string; questionId: string | null };
type Preview =
  | { pageId: string; kind: "cursor"; payload: Point }
  | {
      pageId: string;
      kind: "stroke";
      payload: { tool: "pen" | "highlight"; points: Point[] };
    }
  | {
      pageId: string;
      kind: "draft";
      payload: { fieldId: string; text: string };
    };
type Activity = Partial<Record<Preview["kind"], Preview>>;

export class LiveStudy {
  private workspace?: string;
  private place?: Place;
  private state: Activity = {};
  private readonly timers: Partial<Record<Preview["kind"], number>> = {};
  private readonly listeners = new Set<() => void>();
  private draftTimer?: number;
  private lastCursor = 0;

  constructor(private readonly hub: HubConnection) {
    hub.on("StudySignal", (workspace: string, preview: Preview) => {
      if (workspace !== this.workspace) return;
      clearTimeout(this.timers[preview.kind]);
      this.update(preview.kind, preview);
      this.timers[preview.kind] = window.setTimeout(
        () => this.update(preview.kind),
        preview.kind === "draft" ? 3500 : 1200,
      );
    });
    hub.on("LearningChanged", (workspace: string, result: Result) => {
      if (workspace !== this.workspace) return;
      if (result.value?.kind === "annotations") this.update("stroke");
      const draft = this.state.draft;
      if (
        draft?.kind === "draft" &&
        result.value?.kind === "responses" &&
        result.value.id === draft.payload.fieldId
      )
        this.update("draft");
    });
  }

  snapshot = () => this.state;
  subscribe = (callback: () => void) => {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  };

  attach(workspace: string) {
    if (workspace !== this.workspace) this.reset();
    this.workspace = workspace;
    if (this.place) this.sendPlace(this.place);
  }

  reset(clearPlace = true) {
    for (const timeout of Object.values(this.timers)) clearTimeout(timeout);
    clearTimeout(this.draftTimer);
    if (clearPlace) {
      this.workspace = undefined;
      this.place = undefined;
    }
    this.state = {};
    this.listeners.forEach((callback) => callback());
  }

  visit(pageId: string, questionId: string | null = null) {
    if (this.place?.pageId === pageId && this.place.questionId === questionId)
      return;
    this.place = { pageId, questionId };
    this.sendPlace(this.place);
  }

  cursor(pageId: string, position: Point) {
    const now = performance.now();
    if (now - this.lastCursor < 50) return;
    this.lastCursor = now;
    this.send({ pageId, kind: "cursor", payload: position });
  }

  stroke(pageId: string, tool: "pen" | "highlight", points: Point[]) {
    this.send({ pageId, kind: "stroke", payload: { tool, points } });
  }

  draft(pageId: string, fieldId: string, text: string) {
    clearTimeout(this.draftTimer);
    this.draftTimer = window.setTimeout(
      () =>
        this.send({
          pageId,
          kind: "draft",
          payload: { fieldId, text: text.slice(0, 384) },
        }),
      220,
    );
  }

  private sendPlace(place: Place) {
    if (this.hub.state === HubConnectionState.Connected)
      void this.hub
        .invoke("SetStudyPlace", place.pageId, place.questionId)
        .catch(() => undefined);
  }

  private send(preview: Preview) {
    if (this.workspace && this.hub.state === HubConnectionState.Connected)
      void this.hub
        .send("PreviewStudy", preview.pageId, preview.kind, preview.payload)
        .catch(() => undefined);
  }

  private update(kind: Preview["kind"], event?: Preview) {
    if (!event && !this.state[kind]) return;
    this.state = { ...this.state, [kind]: event };
    this.listeners.forEach((callback) => callback());
  }
}
