import { HubConnectionState, type HubConnection } from "@microsoft/signalr";
import type { Point, Result } from "./learningTypes";

export type Place = {
  pageId: string;
  questionId: string | null;
  documentId?: string | null;
};
export type ListeningCue = {
  documentId: string;
  pageId: string;
  clipId: string;
  playing: boolean;
  position: number;
  at: number;
  rate?: number;
  endPosition?: number | null;
  controlId?: string | null;
};
export type StudyViewport = {
  pageId: string;
  documentId?: string | null;
  x: number;
  y: number;
  zoom: number;
};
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

// Normalized coordinates need four decimals (0.01% of the page) for previews.
function round({ x, y, pressure }: Point): Point {
  const point = { x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4 };
  return pressure === undefined
    ? point
    : { ...point, pressure: Math.round(pressure * 100) / 100 };
}

export class LiveStudy {
  private workspace?: string;
  private documentId?: string;
  private place?: Place;
  private state: Activity = {};
  private readonly timers: Partial<Record<Preview["kind"], number>> = {};
  private readonly listeners = new Set<() => void>();
  private draftTimer?: number;
  private viewportTimer?: number;
  private lastViewport?: StudyViewport;
  private lastCursor = 0;
  private lastStroke = 0;
  private peerPresent = true;
  private constrained = false;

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

  attach(workspace: string, documentId?: string) {
    const scope = documentId ?? workspace;
    if (scope !== this.workspace) this.reset();
    this.workspace = scope;
    this.documentId = documentId;
    if (this.place) this.sendPlace(this.place);
    if (this.lastViewport) this.sendViewport(this.lastViewport);
  }

  reset(clearPlace = true) {
    for (const timeout of Object.values(this.timers)) clearTimeout(timeout);
    clearTimeout(this.draftTimer);
    clearTimeout(this.viewportTimer);
    this.viewportTimer = undefined;
    if (clearPlace) {
      this.workspace = undefined;
      this.documentId = undefined;
      this.place = undefined;
      this.lastViewport = undefined;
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

  listen(
    pageId: string,
    clipId: string,
    playing: boolean,
    position: number,
    rate = 1,
    endPosition: number | null = null,
    controlId: string | null = null,
  ) {
    if (!this.documentId) return Promise.reject(new Error("No document open"));
    return this.hub.invoke<void>(
      "SetListeningRange",
      this.documentId,
      pageId,
      clipId,
      playing,
      position,
      rate,
      endPosition,
      controlId,
    );
  }

  viewport(viewport: StudyViewport) {
    const previous = this.lastViewport;
    if (
      previous?.pageId === viewport.pageId &&
      previous.zoom === viewport.zoom &&
      previous.x === viewport.x &&
      previous.y === viewport.y
    )
      return;
    this.lastViewport = viewport;
    if (this.viewportTimer !== undefined) return;
    this.viewportTimer = window.setTimeout(() => {
      this.viewportTimer = undefined;
      if (this.lastViewport) this.sendViewport(this.lastViewport);
    }, 160);
  }

  private sendViewport({ pageId, x, y, zoom }: StudyViewport) {
    if (
      this.place?.pageId === pageId &&
      this.hub.state === HubConnectionState.Connected
    )
      void this.hub
        .send("SetStudyViewport", this.documentId ?? null, pageId, x, y, zoom)
        .catch(() => undefined);
  }

  /**
   * Live previews are a courtesy for the other seat. Skip them when nobody can see them
   * and slow them down while the call is protecting audio on a weak link.
   */
  setConditions(peerPresent: boolean, constrained: boolean) {
    this.peerPresent = peerPresent;
    this.constrained = constrained;
  }

  cursor(pageId: string, position: Point) {
    if (!this.peerPresent) return;
    const now = performance.now();
    if (now - this.lastCursor < (this.constrained ? 250 : 50)) return;
    this.lastCursor = now;
    this.send({ pageId, kind: "cursor", payload: round(position) });
  }

  stroke(pageId: string, tool: "pen" | "highlight", points: Point[]) {
    if (points.length) {
      if (!this.peerPresent) return;
      const now = performance.now();
      if (this.constrained && now - this.lastStroke < 250) return;
      this.lastStroke = now;
    }
    this.send({
      pageId,
      kind: "stroke",
      payload: { tool, points: points.map(round) },
    });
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
      void (
        this.documentId
          ? this.hub.invoke(
              "SetDocumentPlace",
              this.documentId,
              place.pageId,
              place.questionId,
            )
          : this.hub.invoke("SetStudyPlace", place.pageId, place.questionId)
      ).catch(() => undefined);
  }

  private send(preview: Preview) {
    if (this.workspace && this.hub.state === HubConnectionState.Connected)
      void (
        this.documentId
          ? this.hub.send(
              "PreviewDocument",
              this.documentId,
              preview.pageId,
              preview.kind,
              preview.payload,
            )
          : this.hub.send(
              "PreviewStudy",
              preview.pageId,
              preview.kind,
              preview.payload,
            )
      ).catch(() => undefined);
  }

  private update(kind: Preview["kind"], event?: Preview) {
    if (!event && !this.state[kind]) return;
    this.state = { ...this.state, [kind]: event };
    this.listeners.forEach((callback) => callback());
  }
}
