import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { WorkspaceHistory } from "./WorkspaceHistory";
import { MonthlyReport } from "./MonthlyReport";
import type { LessonReference } from "../document/contracts";
import styles from "./admin.module.css";

type Account = {
  id: string;
  username: string;
  displayName: string;
  role: "teacher" | "student";
};
type Mapping = {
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
type MappingPage = { rows: Mapping[]; hasMore: boolean };
type Draft = "create" | "profile";
const menu = {
  classes: "Lớp học",
  profiles: "Hồ sơ",
  reports: "Báo cáo",
} as const;
type Section = keyof typeof menu;
const calendar = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeZone: "Asia/Bangkok",
});

function readSection(): Section {
  const view = new URLSearchParams(location.search).get("view");
  return view === "profiles" || view === "reports" ? view : "classes";
}

function fold(value: string) {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d");
}

export function Dashboard({
  username,
  expired,
  signOut,
  busy,
  notice: sessionNotice,
}: {
  username: string;
  expired: () => void;
  signOut: () => void;
  busy: boolean;
  notice: string;
}) {
  const [section, setSection] = useState(readSection);
  const [accounts, setAccounts] = useState<Account[]>();
  const [mappings, setMappings] = useState<MappingPage>();
  const [page, setPage] = useState(1);
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [profileQuery, setProfileQuery] = useState("");
  const [role, setRole] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [links, setLinks] = useState<Mapping>();
  const [historyRow, setHistoryRow] = useState<Mapping>();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountError, setAccountError] = useState(false);
  const [mappingError, setMappingError] = useState(false);
  const [accountRetry, setAccountRetry] = useState(0);

  useEffect(() => {
    const onPop = () => setSection(readSection());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    document.title = menu[section] + " | Quản trị lớp học";
  }, [section]);

  useEffect(() => {
    const request = new AbortController();
    setAccountError(false);
    void fetch("/api/v1/accounts", { signal: request.signal })
      .then(async (response) => {
        if (request.signal.aborted) return;
        if (response.status === 401) return expired();
        if (!response.ok) throw new Error();
        const list = (await response.json()) as Account[];
        if (!request.signal.aborted) setAccounts(list);
      })
      .catch(() => {
        if (!request.signal.aborted) setAccountError(true);
      });
    return () => request.abort();
  }, [accountRetry, expired]);

  useEffect(() => {
    if (section !== "classes") return;
    const request = new AbortController();
    setMappingError(false);
    setMappings(undefined);
    const query = new URLSearchParams({ page: String(page) });
    if (search) query.set("search", search);
    if (status) query.set("status", status);
    void fetch("/api/v1/workspaces?" + query, { signal: request.signal })
      .then(async (response) => {
        if (request.signal.aborted) return;
        if (response.status === 401) return expired();
        if (!response.ok) throw new Error();
        const list = (await response.json()) as MappingPage;
        if (!request.signal.aborted) setMappings(list);
      })
      .catch(() => {
        if (!request.signal.aborted) setMappingError(true);
      });
    return () => request.abort();
  }, [expired, page, revision, search, section, status]);

  function navigate(next: Section) {
    if (next === section) return;
    window.history.pushState(
      null,
      "",
      next === "classes" ? "/admin" : `/admin?view=${next}`,
    );
    setSection(next);
    setNotice("");
  }

  function openDraft(value: Draft) {
    setFormError("");
    setDraft(value);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const isProfile = draft === "profile";
    setFormError("");
    setPending(true);
    try {
      const response = await send(
        isProfile ? "accounts" : "workspaces",
        "POST",
        values,
      );
      if (response.status === 401) return expired();
      if (response.status === 409)
        return setFormError("Mã hồ sơ đã được dùng.");
      if (response.status === 400)
        return setFormError("Hãy kiểm tra các trường đã nhập.");
      if (response.status === 429)
        return setFormError("Hãy đợi một phút rồi thử lại.");
      if (!response.ok) throw new Error();
      if (isProfile) {
        const created = (await response.json()) as Account;
        setAccounts((current) =>
          [...(current ?? []), created].sort((left, right) =>
            left.displayName.localeCompare(right.displayName, "vi"),
          ),
        );
        setProfileQuery("");
        setRole("");
        setNotice("Đã thêm " + created.displayName + ".");
      } else {
        const created = (await response.json()) as Pick<
          Mapping,
          "workspaceId" | "teacherPath" | "studentPath"
        >;
        const teacher = accounts!.find((item) => item.id === values.teacherId)!;
        const student = accounts!.find((item) => item.id === values.studentId)!;
        setLinks({
          ...created,
          teacherName: teacher.displayName,
          teacherUsername: teacher.username,
          studentName: student.displayName,
          studentUsername: student.username,
          label: String(values.label).trim(),
          linkEnabled: true,
          createdAt: new Date().toISOString(),
          document: null,
        });
        setDraftSearch("");
        setSearch("");
        setStatus("");
        setPage(1);
        setRevision(revision + 1);
      }
      setDraft(undefined);
    } catch {
      setFormError("Chưa lưu được thay đổi. Hãy thử lại.");
    } finally {
      setPending(false);
    }
  }

  async function pinLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!links || pending) return;
    const values = new FormData(event.currentTarget);
    const id = String(values.get("lessonId")).trim();
    const version = Number(values.get("version"));
    setFormError("");
    setPending(true);
    try {
      const response = await send(
        `workspaces/${links.workspaceId}/lesson`,
        "PUT",
        { lessonId: id, version },
      );
      if (response.status === 401) return expired();
      if (response.status === 404 || response.status === 422)
        return setFormError(
          "Chưa tìm thấy gói PDF hợp lệ cho mã và phiên bản này.",
        );
      if (response.status === 409)
        return setFormError(
          "Lớp này đã có tài liệu. Mở lại quản lý link để xem.",
        );
      if (!response.ok) throw new Error();
      setLinks(undefined);
      setRevision(revision + 1);
      setNotice("Đã gắn tài liệu. Tài liệu mở ở lần vào lớp tiếp theo.");
    } catch {
      setFormError("Chưa gắn được tài liệu. Hãy thử lại.");
    } finally {
      setPending(false);
    }
  }

  async function toggleLinks() {
    if (!links || pending) return;
    setFormError("");
    setPending(true);
    const enabled = !links.linkEnabled;
    try {
      const response = await send(
        `workspaces/${links.workspaceId}/links`,
        "PATCH",
        { enabled },
      );
      if (response.status === 401) return expired();
      if (!response.ok) throw new Error();
      setLinks({ ...links, linkEnabled: enabled });
      setRevision(revision + 1);
      setNotice(enabled ? "Đã bật cả hai link." : "Đã tạm khóa cả hai link.");
    } catch {
      setFormError("Chưa đổi được trạng thái link. Hãy thử lại.");
    } finally {
      setPending(false);
    }
  }

  const teachers = accounts?.filter((item) => item.role === "teacher") ?? [];
  const students = accounts?.filter((item) => item.role === "student") ?? [];
  const profiles = accounts?.filter(
    (item) =>
      (!role || item.role === role) &&
      fold(item.displayName + " " + item.username).includes(
        fold(profileQuery.trim()),
      ),
  );
  return (
    <div className={styles.admin}>
      <aside className={styles.rail}>
        <div className={styles.product}>Quản trị lớp học</div>
        <nav aria-label="Quản trị">
          {(Object.keys(menu) as Section[]).map((item) => (
            <button
              type="button"
              key={item}
              aria-current={section === item ? "page" : undefined}
              onClick={() => navigate(item)}
            >
              <NavIcon section={item} />
              {menu[item]}
            </button>
          ))}
        </nav>
        <div className={styles.account}>
          <strong>{username}</strong>
          <button type="button" disabled={busy || pending} onClick={signOut}>
            Đăng xuất
          </button>
        </div>
      </aside>
      <main className={styles.content}>
        <header className={styles.pageHeader}>
          <h1>{menu[section]}</h1>
          {section === "classes" && (
            <button
              type="button"
              className={styles.primary}
              onClick={() => openDraft("create")}
            >
              Tạo lớp
            </button>
          )}
          {section === "profiles" && (
            <button
              type="button"
              className={styles.primary}
              onClick={() => openDraft("profile")}
            >
              Thêm hồ sơ
            </button>
          )}
        </header>
        {(notice || sessionNotice) && (
          <p className={styles.notice} role="status">
            {sessionNotice || notice}
          </p>
        )}
        {section === "classes" && (
          <section className={styles.listCard} aria-label="Danh sách lớp">
            <div className={styles.filters}>
              <form
                className={styles.search}
                onSubmit={(event) => {
                  event.preventDefault();
                  setPage(1);
                  setSearch(draftSearch.trim());
                }}
              >
                <input
                  type="search"
                  value={draftSearch}
                  onChange={(event) => {
                    setDraftSearch(event.target.value);
                    if (!event.target.value) {
                      setPage(1);
                      setSearch("");
                    }
                  }}
                  aria-label="Tìm lớp học"
                  placeholder="Tìm theo lớp, giáo viên hoặc học sinh"
                  maxLength={100}
                />
                <button type="submit">Tìm</button>
              </form>
              <select
                aria-label="Trạng thái link"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Mọi trạng thái link</option>
                <option value="enabled">Đang bật</option>
                <option value="disabled">Tạm khóa</option>
              </select>
            </div>
            {mappingError ? (
              <LoadError retry={() => setRevision(revision + 1)} />
            ) : !mappings ? (
              <p className={styles.emptyList} role="status">
                Đang tải lớp học…
              </p>
            ) : !mappings.rows.length ? (
              <p className={styles.emptyList}>
                {search || status
                  ? "Không tìm thấy lớp phù hợp."
                  : "Chưa có lớp học."}
              </p>
            ) : (
              <div className={styles.tableScroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Lớp</th>
                      <th>Giáo viên</th>
                      <th>Học sinh</th>
                      <th>Trạng thái link</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mappings.rows.map((row) => (
                      <tr key={row.workspaceId}>
                        <td>
                          <strong>{className(row)}</strong>
                          <small>
                            Tạo {calendar.format(new Date(row.createdAt))}
                          </small>
                        </td>
                        <td>
                          <Person
                            name={row.teacherName}
                            code={row.teacherUsername}
                          />
                        </td>
                        <td>
                          <Person
                            name={row.studentName}
                            code={row.studentUsername}
                          />
                        </td>
                        <td>
                          <Status enabled={row.linkEnabled} />
                        </td>
                        <td>
                          <div className={styles.actions}>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError("");
                                setLinks(row);
                              }}
                            >
                              Quản lý link
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryRow(row)}
                            >
                              Lịch sử
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(mappings?.hasMore || page > 1) && (
              <div className={styles.pageControls}>
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Trang trước
                </button>
                <span>Trang {page}</span>
                <button
                  type="button"
                  disabled={!mappings?.hasMore}
                  onClick={() => setPage(page + 1)}
                >
                  Trang sau
                </button>
              </div>
            )}
          </section>
        )}
        {section === "profiles" && (
          <section className={styles.listCard} aria-label="Danh sách hồ sơ">
            <div className={styles.filters}>
              <input
                type="search"
                aria-label="Tìm hồ sơ"
                placeholder="Tìm theo tên hoặc mã hồ sơ"
                value={profileQuery}
                onChange={(event) => setProfileQuery(event.target.value)}
              />
              <select
                aria-label="Lọc vai trò"
                value={role}
                onChange={(event) => setRole(event.target.value)}
              >
                <option value="">Mọi vai trò</option>
                <option value="teacher">Giáo viên</option>
                <option value="student">Học sinh</option>
              </select>
            </div>
            {accountError ? (
              <LoadError retry={() => setAccountRetry(accountRetry + 1)} />
            ) : !profiles ? (
              <p className={styles.emptyList} role="status">
                Đang tải hồ sơ…
              </p>
            ) : profiles.length ? (
              <div className={styles.tableScroll}>
                <table>
                  <thead>
                    <tr>
                      <th>Tên hiển thị</th>
                      <th>Mã hồ sơ</th>
                      <th>Vai trò</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profiles.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.displayName}</strong>
                        </td>
                        <td>{item.username}</td>
                        <td>
                          {item.role === "teacher" ? "Giáo viên" : "Học sinh"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className={styles.emptyList}>Không tìm thấy hồ sơ phù hợp.</p>
            )}
          </section>
        )}
        {section === "reports" && <MonthlyReport expired={expired} />}
      </main>
      {draft && (
        <Dialog
          title={draft === "create" ? "Tạo lớp 1–1" : "Thêm hồ sơ"}
          close={() => setDraft(undefined)}
          busy={pending}
        >
          {draft === "create" && !accounts ? (
            accountError ? (
              <LoadError retry={() => setAccountRetry(accountRetry + 1)} />
            ) : (
              <p role="status">Đang tải hồ sơ…</p>
            )
          ) : draft === "create" && (!teachers.length || !students.length) ? (
            <>
              <p>Thêm ít nhất một giáo viên và một học sinh để tạo lớp.</p>
              <button
                type="button"
                onClick={() => {
                  navigate("profiles");
                  openDraft("profile");
                }}
              >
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
                  <label>
                    Mã hồ sơ
                    <input
                      name="username"
                      minLength={3}
                      maxLength={32}
                      pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,31}"
                      required
                    />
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
        <Dialog
          title={className(links)}
          close={() => setLinks(undefined)}
          busy={pending}
        >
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
          {links.document ? (
            <p>
              {links.document.title} · v{links.document.version}
            </p>
          ) : (
            <details>
              <summary>Gắn tài liệu PDF</summary>
              <form
                className={styles.editor}
                onSubmit={(event) => void pinLesson(event)}
              >
                <label>
                  Mã tài liệu
                  <input
                    name="lessonId"
                    defaultValue="lesson-001"
                    maxLength={100}
                    required
                  />
                </label>
                <label>
                  Phiên bản
                  <input
                    name="version"
                    type="number"
                    min="1"
                    max="2147483647"
                    defaultValue="1"
                    required
                  />
                </label>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={pending}
                >
                  Gắn tài liệu
                </button>
              </form>
            </details>
          )}
          {formError && (
            <p className={styles.problem} role="alert">
              {formError}
            </p>
          )}
        </Dialog>
      )}
      {historyRow && (
        <WorkspaceHistory
          workspace={{ ...historyRow, label: className(historyRow) }}
          close={() => setHistoryRow(undefined)}
          expired={expired}
        />
      )}
    </div>
  );
}

function send(path: string, method: string, values: object) {
  return fetch("/api/v1/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
}

function LoadError({ retry }: { retry: () => void }) {
  return (
    <div className={styles.emptyList}>
      <p role="status">Chưa tải được danh sách.</p>
      <button type="button" onClick={retry}>
        Tải lại
      </button>
    </div>
  );
}

function className(row: Mapping) {
  return row.label || "Lớp " + row.workspaceId.slice(0, 8).toUpperCase();
}

function Person({ name, code }: { name: string; code: string | null }) {
  return (
    <>
      <strong>{name}</strong>
      {code && code !== name && <small>{code}</small>}
    </>
  );
}

function Status({ enabled }: { enabled: boolean }) {
  return (
    <span className={enabled ? styles.enabled : styles.disabled}>
      {enabled ? "Đang bật" : "Tạm khóa"}
    </span>
  );
}

function AccountSelect({
  name,
  accounts,
}: {
  name: string;
  accounts: Account[];
}) {
  return (
    <select id={name} name={name} defaultValue="" required>
      <option value="" disabled>
        Chọn hồ sơ
      </option>
      {accounts.map((item) => (
        <option key={item.id} value={item.id}>
          {item.displayName === item.username
            ? item.displayName
            : `${item.displayName} (${item.username})`}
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
        <small>Chưa có link để sao chép.</small>
      )}
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}

function NavIcon({ section }: { section: Section }) {
  const paths = {
    classes: "M3 5h18v11H3z M9 20h6m-3-4v4",
    profiles:
      "M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m15 0v-2a4 4 0 0 0-3-4m-6-3a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm6-8a4 4 0 0 1 0 8",
    reports: "M5 3h14v18H5z M8 16v-3m4 3v-6m4 6V7",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[section]} />
    </svg>
  );
}
