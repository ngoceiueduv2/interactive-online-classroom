import type { LessonReference } from "../document/contracts";
import { classroomName } from "../classroom/className";
import styles from "./admin.module.css";
export type Account = {
  id: string;
  username: string;
  displayName: string;
  role: "teacher" | "student";
};
export type Mapping = {
  workspaceId: string;
  label: string | null;
  linkEnabled: boolean;
  document: LessonReference | null;
  createdAt: string;
  teacherName: string;
  teacherUsername: string | null;
  studentName: string;
  studentUsername: string | null;
  teacherPath: string | null;
  studentPath: string | null;
};
export type MappingPage = { rows: Mapping[]; hasMore: boolean };
export function LoadError({ retry }: { retry: () => void }) {
  return (
    <div className={styles.emptyList}>
      <p role="status">Chưa tải được danh sách.</p>
      <button type="button" onClick={retry}>
        Tải lại
      </button>
    </div>
  );
}

export function className(row: Mapping) {
  return classroomName(row.workspaceId, row.label);
}

export const bookValue = (book: LessonReference) =>
  `${book.id}/${book.version}`;

export function Person({ name, code }: { name: string; code: string | null }) {
  return (
    <>
      <strong>{name}</strong>
      {code && code !== name && <small>{code}</small>}
    </>
  );
}

export function Status({ enabled }: { enabled: boolean }) {
  return (
    <span className={enabled ? styles.enabled : styles.disabled}>
      {enabled ? "Đang bật" : "Tạm khóa"}
    </span>
  );
}
