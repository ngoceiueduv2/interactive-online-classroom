import {
  useRef,
  useEffect,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import type { LessonReference } from "../document/contracts";
import { WorkspaceTutorSettings } from "./WorkspaceTutorSettings";
import { WorkspaceRecordingSettings } from "./RecordingOperations";
import {
  LoadError,
  Status,
  bookValue,
  className,
  type Account,
  type Mapping,
} from "./adminViewParts";
import styles from "./admin.module.css";

export type Draft = "create" | "profile";
export function AdminDialogs({
  draft,
  links,
  accounts,
  accountError,
  teachers,
  students,
  formError,
  pending,
  closeDraft,
  closeLinks,
  retryAccounts,
  openNewProfile,
  save,
  toggleLinks,
  attachedBooks,
  catalog,
  bookLoadError,
  retryBooks,
  pinLesson,
}: {
  draft?: Draft;
  links?: Mapping;
  accounts?: Account[];
  teachers: Account[];
  students: Account[];
  accountError: boolean;
  formError: string;
  pending: boolean;
  closeDraft: () => void;
  closeLinks: () => void;
  retryAccounts: () => void;
  openNewProfile: () => void;
  save: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  toggleLinks: () => Promise<void>;
  attachedBooks?: LessonReference[];
  catalog?: LessonReference[];
  bookLoadError: boolean;
  retryBooks: () => void;
  pinLesson: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  return (
    <>
      {" "}
      {draft && (
        <Dialog
          title={draft === "create" ? "Tạo lớp 1–1" : "Thêm hồ sơ"}
          close={closeDraft}
          busy={pending}
        >
          {draft === "create" && !accounts ? (
            accountError ? (
              <LoadError retry={() => retryAccounts()} />
            ) : (
              <p role="status">Đang tải hồ sơ…</p>
            )
          ) : draft === "create" && (!teachers.length || !students.length) ? (
            <>
              <p>Thêm ít nhất một giáo viên và một học sinh để tạo lớp.</p>
              <button type="button" onClick={openNewProfile}>
                Thêm hồ sơ
              </button>
            </>
          ) : (
            <form
              className={styles.editor}
              onSubmit={(event) => void save(event)}
            >
              {draft === "create" ? (
                <>
                  <label>
                    Tên lớp <small>Không bắt buộc</small>
                    <input
                      name="label"
                      maxLength={100}
                      placeholder="Ví dụ: Toán chiều thứ Ba"
                    />
                  </label>
                  <div className={styles.field}>
                    <label htmlFor="teacherId">Giáo viên</label>
                    <AccountSelect name="teacherId" accounts={teachers} />
                  </div>
                  <div className={styles.field}>
                    <label htmlFor="studentId">Học sinh</label>
                    <AccountSelect name="studentId" accounts={students} />
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.field}>
                    <label htmlFor="profile-role">Vai trò</label>
                    <select id="profile-role" name="role">
                      <option value="teacher">Giáo viên</option>
                      <option value="student">Học sinh</option>
                    </select>
                  </div>
                  <label>
                    Tên hiển thị
                    <input name="displayName" maxLength={100} required />
                  </label>
                </>
              )}
              {formError && (
                <p className={styles.problem} role="alert">
                  {formError}
                </p>
              )}
              <button
                type="submit"
                className={styles.primary}
                disabled={pending}
              >
                {pending
                  ? "Đang lưu…"
                  : draft === "create"
                    ? "Tạo link lớp"
                    : "Lưu hồ sơ"}
              </button>
            </form>
          )}
        </Dialog>
      )}
      {links && (
        <Dialog title={className(links)} close={closeLinks} busy={pending}>
          <div className={styles.linkStatus}>
            <Status enabled={links.linkEnabled} />
            <button
              type="button"
              disabled={pending}
              onClick={() => void toggleLinks()}
            >
              {pending
                ? "Đang lưu…"
                : links.linkEnabled
                  ? "Tạm khóa link"
                  : "Bật lại link"}
            </button>
          </div>
          <p className={styles.caption}>
            Tạm khóa ngăn lượt vào mới. Người đang học có thể tiếp tục.
          </p>
          <Invite
            path={links.teacherPath}
            label="Link giáo viên"
            name={links.teacherName}
          />
          <Invite
            path={links.studentPath}
            label="Link học sinh"
            name={links.studentName}
          />
          <WorkspaceTutorSettings
            key={links.workspaceId}
            workspace={links.workspaceId}
          />
          <WorkspaceRecordingSettings
            key={"recording-" + links.workspaceId}
            workspace={links.workspaceId}
          />
          <section aria-label="Tài liệu của lớp">
            <h3>Tài liệu của lớp</h3>
            {attachedBooks?.length ? (
              <ul>
                {attachedBooks.map((book) => (
                  <li key={bookValue(book)}>
                    {book.title} · v{book.version}
                  </li>
                ))}
              </ul>
            ) : null}
            {bookLoadError ? (
              <LoadError retry={() => retryBooks()} />
            ) : catalog && attachedBooks ? (
              <form
                className={styles.editor}
                onSubmit={(event) => void pinLesson(event)}
              >
                <label>
                  Tài liệu
                  <select name="document" defaultValue="" required>
                    <option value="" disabled>
                      Chọn theo tên
                    </option>
                    {catalog
                      .filter(
                        (book) =>
                          !attachedBooks.some(
                            (item) => bookValue(item) === bookValue(book),
                          ),
                      )
                      .map((book) => (
                        <option key={bookValue(book)} value={bookValue(book)}>
                          {book.title} · v{book.version}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={pending}
                >
                  Gắn tài liệu
                </button>
              </form>
            ) : (
              <p role="status">Đang tải tài liệu…</p>
            )}
          </section>
          {formError && (
            <p className={styles.problem} role="alert">
              {formError}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}

function AccountSelect({
  name,
  accounts,
}: {
  name: string;
  accounts: Account[];
}) {
  const counts = new Map<string, number>();
  for (const { displayName: name } of accounts) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (
    <select id={name} name={name} defaultValue="" required>
      <option value="" disabled>
        Chọn hồ sơ
      </option>
      {accounts.map((item) => (
        <option key={item.id} value={item.id}>
          {(counts.get(item.displayName) ?? 0) > 1
            ? `${item.displayName} (${item.username})`
            : item.displayName}
        </option>
      ))}
    </select>
  );
}

function Dialog({
  title,
  close,
  busy,
  children,
}: {
  title: string;
  close: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const node = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    node.current?.showModal();
  }, []);
  return (
    <dialog
      className={styles.history}
      ref={node}
      onClose={close}
      aria-labelledby="admin-dialog-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <section className={styles.card}>
        <header className={styles.header}>
          <h2 id="admin-dialog-title">{title}</h2>
          <form method="dialog">
            <button type="submit" disabled={busy}>
              Đóng
            </button>
          </form>
        </header>
        {children}
      </section>
    </dialog>
  );
}

function Invite({
  path,
  label,
  name,
}: {
  path: string | null;
  label: string;
  name: string;
}) {
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const url = path ? new URL(path, location.origin).href : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Đã sao chép.");
    } catch {
      input.current?.focus();
      input.current?.select();
      setNotice("Link đã được chọn. Hãy nhấn Ctrl+C hoặc ⌘C để sao chép.");
    }
  }
  return (
    <div className={styles.inviteCard}>
      <label>
        {label} <small>{name}</small>
        {url && (
          <input
            aria-label={label + " cho " + name}
            ref={input}
            value={url}
            readOnly
            onFocus={(event) => event.target.select()}
          />
        )}
      </label>
      {url ? (
        <button
          type="button"
          aria-label={"Sao chép " + label}
          disabled={!url}
          onClick={() => void copy()}
        >
          Sao chép
        </button>
      ) : (
        <small>Không đọc được link đã lưu.</small>
      )}
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}
