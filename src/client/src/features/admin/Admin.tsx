import { useEffect, useState, type FormEvent } from "react";
import ui from "../../classroom.module.css";
import { WorkspaceHistory } from "./WorkspaceHistory";
import styles from "./admin.module.css";

type Session = { username: string };
type Account = {
  id: string;
  username: string;
  displayName: string;
  role: "teacher" | "student";
};
type Mapping = {
  workspaceId: string;
  teacherName: string;
  teacherUsername: string | null;
  studentName: string;
  studentUsername: string | null;
  teacherPath: string | null;
  studentPath: string | null;
};
type Mappings = { rows: Mapping[]; hasMore: boolean };

function post(path: string, data?: object) {
  return fetch("/api/v1/" + path, {
    method: "POST",
    ...(data && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  });
}

export function Admin() {
  const [session, setSession] = useState<Session | null>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/v1/session", { signal: controller.signal })
      .then(async (response) =>
        setSession(response.ok ? ((await response.json()) as Session) : null),
      )
      .catch(() => {
        if (!controller.signal.aborted) setSession(null);
      });
    return () => controller.abort();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form);
    setBusy(true);
    setNotice("");
    try {
      const response = await post("login", {
        username: input.get("username"),
        password: input.get("password"),
      });
      if (response.status === 401) {
        setNotice("Tên đăng nhập hoặc mật khẩu chưa đúng.");
        return;
      }
      if (response.status === 429) {
        setNotice("Đã thử quá nhiều lần. Hãy đợi một phút.");
        return;
      }
      if (!response.ok) throw new Error();
      form.reset();
      setSession((await response.json()) as Session);
    } catch {
      setNotice("Chưa đăng nhập được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setNotice("");
    try {
      const response = await post("logout");
      if (!response.ok) throw new Error();
      setSession(null);
    } catch {
      setNotice("Chưa đăng xuất được. Hãy thử lại.");
    } finally {
      setBusy(false);
    }
  }

  if (session)
    return (
      <Dashboard
        session={session}
        busy={busy}
        notice={notice}
        signOut={() => void signOut()}
        expired={() => {
          setSession(null);
          setNotice("Phiên quản trị đã hết. Hãy đăng nhập lại.");
        }}
      />
    );
  return (
    <main className={ui.entry}>
      <section className={ui.panel}>
        <h1>Đăng nhập quản trị</h1>
        {session === undefined ? (
          <p role="status">Đang kiểm tra phiên đăng nhập…</p>
        ) : (
          <form onSubmit={signIn}>
            <label>
              Tên đăng nhập
              <input
                name="username"
                autoComplete="username"
                maxLength={32}
                required
              />
            </label>
            <label>
              Mật khẩu
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </label>
            <button className={ui.primary} disabled={busy}>
              {busy ? "Đang đăng nhập…" : "Đăng nhập"}
            </button>
          </form>
        )}
        {notice && (
          <p className={ui.notice} role="status">
            {notice}
          </p>
        )}
      </section>
    </main>
  );
}

function Dashboard({
  session,
  signOut,
  expired,
  busy,
  notice: sessionNotice,
}: {
  session: Session;
  signOut: () => void;
  expired: () => void;
  busy: boolean;
  notice: string;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [mappings, setMappings] = useState<Mappings>();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState("");
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [history, setHistory] = useState<Mapping>();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoadError("");
      try {
        const [participants, workspaces] = await Promise.all([
          fetch("/api/v1/accounts", { signal: controller.signal }),
          fetch("/api/v1/workspaces?page=" + page, {
            signal: controller.signal,
          }),
        ]);
        if (!participants.ok || !workspaces.ok) throw new Error();
        const [accountList, mappingList] = await Promise.all([
          participants.json(),
          workspaces.json(),
        ]);
        if (controller.signal.aborted) return;
        setAccounts(accountList as Account[]);
        setMappings(mappingList as Mappings);
      } catch {
        if (!controller.signal.aborted)
          setLoadError("Chưa tải được danh sách. Hãy thử lại.");
      }
    }
    void load();
    return () => controller.abort();
  }, [page, revision]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "accounts" | "workspaces",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSaving(kind);
    setNotice("");
    try {
      const response = await post(kind, values);
      if (response.status === 401) {
        expired();
        return;
      }
      if (response.status === 409) {
        setNotice("Tên tài khoản này đã được dùng.");
        return;
      }
      if (response.status === 400) {
        setNotice("Hãy kiểm tra lại thông tin và vai trò đã chọn.");
        return;
      }
      if (response.status === 429) {
        setNotice("Đã gửi quá nhiều yêu cầu. Hãy đợi một phút.");
        return;
      }
      if (!response.ok) throw new Error();
      form.reset();
      if (kind === "workspaces") setPage(1);
      setRevision((value) => value + 1);
      setNotice(
        kind === "workspaces" ? "Đã tạo hai link vào lớp." : "Đã thêm hồ sơ.",
      );
    } catch {
      setNotice("Chưa lưu được. Hãy thử lại.");
    } finally {
      setSaving("");
    }
  }

  const teachers = accounts.filter((account) => account.role === "teacher");
  const students = accounts.filter((account) => account.role === "student");
  return (
    <main className={styles.admin}>
      <header className={styles.header}>
        <div>
          <h1>Quản trị lớp học</h1>
          <p>{session.username}</p>
        </div>
        <button onClick={signOut} disabled={busy || !!saving}>
          Đăng xuất
        </button>
      </header>
      <div className={styles.forms}>
        <section className={styles.card}>
          <h2>Thêm giáo viên hoặc học sinh</h2>
          <form onSubmit={(event) => void submit(event, "accounts")}>
            <div className={styles.field}>
              <label htmlFor="profile-role">Vai trò</label>
              <select id="profile-role" name="role">
                <option value="teacher">Giáo viên</option>
                <option value="student">Học sinh</option>
              </select>
            </div>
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
            <label>
              Tên hiển thị
              <input name="displayName" maxLength={100} required />
            </label>
            <button className={ui.primary} disabled={!!saving || busy}>
              {saving === "accounts" ? "Đang thêm…" : "Thêm hồ sơ"}
            </button>
          </form>
        </section>
        <section className={styles.card}>
          <h2>Tạo link lớp 1–1</h2>
          <form onSubmit={(event) => void submit(event, "workspaces")}>
            <div className={styles.field}>
              <label htmlFor="teacherId">Giáo viên</label>
              <AccountSelect
                name="teacherId"
                accounts={teachers}
                placeholder="Chọn giáo viên"
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="studentId">Học sinh</label>
              <AccountSelect
                name="studentId"
                accounts={students}
                placeholder="Chọn học sinh"
              />
            </div>
            <button
              className={ui.primary}
              disabled={
                !!saving || busy || !teachers.length || !students.length
              }
            >
              {saving === "workspaces" ? "Đang tạo…" : "Tạo link lớp"}
            </button>
          </form>
        </section>
      </div>
      {(notice || sessionNotice) && (
        <p className={styles.notice} role="status">
          {sessionNotice || notice}
        </p>
      )}
      <section className={styles.card} aria-labelledby="classrooms-title">
        <h2 id="classrooms-title">Danh sách lớp</h2>
        {loadError ? (
          <div className={styles.pagination}>
            <p role="status">{loadError}</p>
            <button onClick={() => setRevision((value) => value + 1)}>
              Tải lại
            </button>
          </div>
        ) : !mappings ? (
          <p role="status">Đang tải danh sách…</p>
        ) : mappings.rows.length === 0 ? (
          <p>Chưa có lớp học.</p>
        ) : (
          <div className={styles.tableScroll}>
            <table>
              <thead>
                <tr>
                  <th>Giáo viên</th>
                  <th>Học sinh</th>
                  <th>Link giáo viên</th>
                  <th>Link học sinh</th>
                  <th>Hoạt động</th>
                </tr>
              </thead>
              <tbody>
                {mappings.rows.map((row) => (
                  <tr key={row.workspaceId}>
                    <td>
                      {row.teacherName}
                      {row.teacherUsername &&
                        row.teacherUsername !== row.teacherName && (
                          <small>{row.teacherUsername}</small>
                        )}
                    </td>
                    <td>
                      {row.studentName}
                      {row.studentUsername &&
                        row.studentUsername !== row.studentName && (
                          <small>{row.studentUsername}</small>
                        )}
                    </td>
                    <td>
                      <Invite
                        path={row.teacherPath}
                        label={"Link giáo viên cho " + row.teacherName}
                      />
                    </td>
                    <td>
                      <Invite
                        path={row.studentPath}
                        label={"Link học sinh cho " + row.studentName}
                      />
                    </td>
                    <td>
                      <button type="button" onClick={() => setHistory(row)}>
                        Xem lịch sử
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(mappings?.hasMore || page > 1) && (
          <div className={styles.pagination}>
            <button
              disabled={page === 1}
              onClick={() => {
                setMappings(undefined);
                setPage(page - 1);
              }}
            >
              Trang trước
            </button>
            <span>Trang {page}</span>
            <button
              disabled={!mappings?.hasMore}
              onClick={() => {
                setMappings(undefined);
                setPage(page + 1);
              }}
            >
              Trang sau
            </button>
          </div>
        )}
      </section>
      {history && (
        <WorkspaceHistory
          key={history.workspaceId}
          workspace={history}
          close={() => setHistory(undefined)}
          expired={expired}
        />
      )}
    </main>
  );
}

function AccountSelect({
  name,
  accounts,
  placeholder,
}: {
  name: string;
  accounts: Account[];
  placeholder: string;
}) {
  return (
    <select id={name} name={name} defaultValue="" required>
      <option value="" disabled>
        {placeholder}
      </option>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {account.displayName === account.username
            ? account.username
            : account.displayName + " (" + account.username + ")"}
        </option>
      ))}
    </select>
  );
}

function Invite({ path, label }: { path: string | null; label: string }) {
  const [copied, setCopied] = useState(false);
  if (!path) return <span>Chưa lưu link để sao chép</span>;
  const url = new URL(path, location.origin).href;
  return (
    <div className={styles.invite}>
      <input
        aria-label={label}
        value={url}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <button
        aria-label={copied ? "Đã sao chép " + label : "Sao chép " + label}
        onClick={() =>
          void navigator.clipboard
            .writeText(url)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }
      >
        {copied ? "Đã chép" : "Sao chép"}
      </button>
    </div>
  );
}
