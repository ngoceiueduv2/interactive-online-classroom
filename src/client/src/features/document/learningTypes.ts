import type { LessonReference, Rect } from "./contracts";

export type Role = "teacher" | "student";
export type Point = { x: number; y: number; pressure?: number };
export type ShapeStyle = { color: string; width: number; opacity: number };
export type Stroke = {
  annotationId: string;
  pageId: string;
  fieldId?: string;
  style: ShapeStyle;
} & (
  | { kind: "pen" | "highlight"; points: Point[] }
  | { kind: "text"; text: string; region: Rect }
  | { kind: "rectangle" | "ellipse" | "line"; region: Rect }
);
export type AnswerValue = string | string[] | null;
export type ReviewStatus =
  "not_started" | "in_progress" | "answered" | "needs_revision" | "complete";
export type Review = {
  questionId: string;
  status: ReviewStatus;
  comment: string;
};
export type Note = {
  noteId: string;
  body: string;
  pageId?: string;
  questionId?: string;
  region?: Rect;
};

export type Change =
  | {
      kind: "response.upsert";
      payload: { fieldId: string; value: AnswerValue };
    }
  | { kind: "annotation.upsert"; payload: Stroke }
  | { kind: "annotation.delete"; payload: { annotationId: string } }
  | { kind: "note.upsert"; payload: Note }
  | { kind: "note.delete"; payload: { noteId: string } }
  | { kind: "review.upsert"; payload: Review };

type ObjectBase = {
  id: string;
  pageId: string | null;
  revision: number;
  authorRole: Role;
  deleted: boolean;
};
export type LearningObject = ObjectBase &
  (
    | { kind: "responses"; payload: { fieldId: string; value: AnswerValue } }
    | { kind: "annotations"; payload: Stroke }
    | { kind: "notes"; payload: Note }
    | { kind: "reviews"; payload: Review }
  );
export type Result = {
  status: "committed" | "duplicate" | "conflict";
  workspaceRevision: number;
  operationId: string;
  value: LearningObject | null;
};
export type LearningSnapshot = {
  lesson: LessonReference | null;
  pageId: string | null;
  workspaceRevision: number;
  objects: LearningObject[];
  nextAfter: number | null;
};
export type GradedAnswer = {
  fieldId: string;
  pageId: string;
  questionId: string;
  status: "correct" | "incorrect" | "blank" | "manual";
  points: number;
  maximum: number;
  requiresTeacher?: boolean;
  criteria?: { label: string; points: number }[];
};
export type LessonAssessment = { revision: number; answers: GradedAnswer[] };
export type Draft = {
  id: string;
  scope: string;
  target: string;
  page: string;
  expected: number;
  before?: string;
  attempted: boolean;
  sendAfter?: number;
  issue?: "conflict" | "retry" | "rejected";
  conflictRevision?: number;
  change: Change;
};
export const objectKey = (value: LearningObject) => value.kind + "/" + value.id;
export const latestDraft = (drafts: Draft[], target: string) =>
  drafts.find(
    (draft) =>
      draft.target === target &&
      !drafts.some((item) => item.before === draft.id),
  );
