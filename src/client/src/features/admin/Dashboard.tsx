import { useEffect, useState, type FormEvent } from "react";
import { WorkspaceHistory } from "./WorkspaceHistory";
import { MonthlyReport } from "./MonthlyReport";
import { LiveRecordingOverview, useLiveClasses } from "./RecordingOperations";
import { sendAdminRequest } from "./adminRequest";
import type { LessonReference } from "../document/contracts";
import {
  className,
  bookValue,
  type Account,
  type Mapping,
  type MappingPage,
} from "./adminViewParts";
import { AdminDialogs, type Draft } from "./AdminDialogs";
import { WorkspacesSection, AccountsSection } from "./AdminSections";
import { menu, NavIcon, type Section } from "./adminNavigation";
import styles from "./admin.module.css";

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
  brandName,
  expired,
  signOut,
  busy,
  notice: sessionNotice,
}: {
  username: string;
  brandName?: string;
  expired: () => void;
  signOut: () => void;
  busy: boolean;
  notice: string;
}) {
  const [section, setSection] = useState(readSection);
  const presence = useLiveClasses(section === "classes");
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
  const [catalog, setCatalog] = useState<LessonReference[]>();
  const [attachedBooks, setAttachedBooks] = useState<LessonReference[]>();
  const [bookLoadError, setBookLoadError] = useState(false);
  const [historyRow, setHistoryRow] = useState<Mapping>();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [accountError, setAccountError] = useState(false);
  const [mappingError, setMappingError] = useState(false);
  const [accountRetry, setAccountRetry] = useState(0);
  const linksWorkspace = links?.workspaceId;

  useEffect(() => {
    const onPop = () => setSection(readSection());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!linksWorkspace) return;
    const request = new AbortController();
    setCatalog(undefined);
    setAttachedBooks(undefined);
    setBookLoadError(false);
    const loadBooks = async (url: string) => {
      const response = await fetch(url, { signal: request.signal });
      if (response.status === 401) expired();
      if (!response.ok) throw new Error();
      return (await response.json()) as LessonReference[];
    };
    void Promise.all([
      loadBooks("/api/v1/documents"),
      loadBooks(`/api/v1/workspaces/${linksWorkspace}/documents`),
    ])
      .then(([books, attached]) => {
        if (request.signal.aborted) return;
        setCatalog(books);
        setAttachedBooks(attached);
      })
      .catch(() => {
        if (!request.signal.aborted) setBookLoadError(true);
      });
    return () => request.abort();
  }, [linksWorkspace, revision, expired]);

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
      const response = await sendAdminRequest(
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
    const chosen = catalog?.find(
      (book) => bookValue(book) === values.get("document"),
    );
    if (!chosen) return;
    setFormError("");
    setPending(true);
    try {
      const response = await sendAdminRequest(
        `workspaces/${links.workspaceId}/documents`,
        "POST",
        { lessonId: chosen.id, version: chosen.version },
      );
      if (response.status === 401) return expired();
      if (response.status === 404 || response.status === 422)
        return setFormError("Chưa mở được tài liệu đã chọn.");
      if (response.status === 409)
        return setFormError(
          "Phiên bản này đã có nội dung khác. Hãy chọn phiên bản khác.",
        );
      if (!response.ok) throw new Error();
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
      const response = await sendAdminRequest(
        `workspaces/${links.workspaceId}/links`,
        "POST",
        { enabled },
      );
      if (response.status === 401) return expired();
      if (!response.ok) {
        const messages: Record<number, string> = {
          403: "Máy chủ từ chối yêu cầu đổi trạng thái link (HTTP 403).",
          404: "Không tìm thấy lớp hoặc chức năng đổi trạng thái link (HTTP 404). Hãy tải lại trang.",
          405: "Máy chủ chưa hỗ trợ thao tác đổi trạng thái link (HTTP 405). Hãy tải lại trang.",
          429: "Có quá nhiều thao tác. Hãy đợi một phút rồi thử lại.",
          503: "Dịch vụ lớp học tạm thời không thể lưu thay đổi (HTTP 503).",
        };
        setFormError(
          messages[response.status] ??
            `Chưa đổi được trạng thái link (HTTP ${response.status}).`,
        );
        return;
      }
      setLinks({ ...links, linkEnabled: enabled });
      setRevision(revision + 1);
      setNotice(enabled ? "Đã bật cả hai link." : "Đã tạm khóa cả hai link.");
    } catch {
      setFormError(
        "Không kết nối được với máy chủ. Hãy kiểm tra mạng và thử lại.",
      );
    } finally {
      setPending(false);
    }
  }

  async function copySeat(row: Mapping, seat: "teacher" | "student") {
    const path = seat === "teacher" ? row.teacherPath : row.studentPath;
    if (!path) return;
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      setNotice(
        seat === "teacher"
          ? "Đã sao chép link giáo viên."
          : "Đã sao chép link học sinh.",
      );
    } catch {
      setFormError("");
      setLinks(row);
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
        <a className={styles.product} href="/">
          <img src="/brand/mathbook-mark.png" width="35" height="35" alt="" />
          <span>{brandName ?? "Quản trị lớp học"}</span>
        </a>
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
        {section === "classes" && <LiveRecordingOverview {...presence} />}
        {(notice || sessionNotice) && (
          <p className={styles.notice} role="status">
            {sessionNotice || notice}
          </p>
        )}
        {section === "classes" && (
          <WorkspacesSection
            presence={presence}
            draftSearch={draftSearch}
            setDraftSearch={setDraftSearch}
            setSearch={setSearch}
            page={page}
            setPage={setPage}
            status={status}
            setStatus={setStatus}
            search={search}
            mappings={mappings}
            mappingError={mappingError}
            retry={() => setRevision(revision + 1)}
            copySeat={copySeat}
            history={setHistoryRow}
            manage={(row) => {
              setFormError("");
              setLinks(row);
            }}
          />
        )}
        {section === "profiles" && (
          <AccountsSection
            profileQuery={profileQuery}
            setProfileQuery={setProfileQuery}
            role={role}
            setRole={setRole}
            profiles={profiles}
            accountError={accountError}
            retry={() => setAccountRetry(accountRetry + 1)}
          />
        )}
        {section === "reports" && <MonthlyReport expired={expired} />}
      </main>
      <AdminDialogs
        draft={draft}
        links={links}
        accounts={accounts}
        accountError={accountError}
        teachers={teachers}
        students={students}
        pending={pending}
        formError={formError}
        closeDraft={() => setDraft(undefined)}
        closeLinks={() => setLinks(undefined)}
        retryAccounts={() => setAccountRetry(accountRetry + 1)}
        openNewProfile={() => {
          navigate("profiles");
          openDraft("profile");
        }}
        save={save}
        toggleLinks={toggleLinks}
        attachedBooks={attachedBooks}
        catalog={catalog}
        bookLoadError={bookLoadError}
        retryBooks={() => setRevision(revision + 1)}
        pinLesson={pinLesson}
      />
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
