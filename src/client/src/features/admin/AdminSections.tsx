import {
  LoadError,
  Person,
  Status,
  className,
  type Account,
  type Mapping,
  type MappingPage,
} from "./adminViewParts";
import { ClassActivity, type useLiveClasses } from "./RecordingOperations";
import styles from "./admin.module.css";
const calendar = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeZone: "Asia/Bangkok",
});

export function WorkspacesSection({
  presence,
  draftSearch,
  setDraftSearch,
  setSearch,
  page,
  setPage,
  status,
  setStatus,
  mappingError,
  mappings,
  search,
  retry,
  copySeat,
  manage,
  history,
}: {
  presence: ReturnType<typeof useLiveClasses>;
  draftSearch: string;
  setDraftSearch: (text: string) => void;
  setSearch: (text: string) => void;
  page: number;
  setPage: (page: number) => void;
  status: string;
  setStatus: (status: string) => void;
  mappingError: boolean;
  mappings?: MappingPage;
  search: string;
  retry: () => void;
  copySeat: (mapping: Mapping, seat: "teacher" | "student") => Promise<void>;
  manage: (row: Mapping) => void;
  history: (row: Mapping) => void;
}) {
  return (
    <section className={styles.listCard} aria-label="Danh sách lớp">
      <div className={styles.listHeading}>
        <h2>Danh sách lớp đã lưu</h2>
        {mappings && <span>{mappings.rows.length} lớp trên trang</span>}
      </div>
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
        <div className={styles.filterActions}>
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
          {(search || status) && (
            <button
              type="button"
              onClick={() => {
                setDraftSearch("");
                setSearch("");
                setStatus("");
                setPage(1);
              }}
            >
              Xóa lọc
            </button>
          )}
        </div>
      </div>
      {mappingError ? (
        <LoadError retry={() => retry()} />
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
        <div
          className={styles.tableScroll}
          role="region"
          aria-label="Bảng lớp học"
          tabIndex={0}
        >
          <table className={styles.workspaceTable}>
            <thead>
              <tr>
                <th>Lớp</th>
                <th>Buổi học</th>
                <th>Giáo viên</th>
                <th>Học sinh</th>
                <th>Tài liệu chính</th>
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
                    <ClassActivity
                      room={presence.snapshot?.data.classes.find(
                        (entry) => entry.workspaceId === row.workspaceId,
                      )}
                      received={presence.snapshot?.received}
                      known={!!presence.snapshot && !presence.error}
                    />
                  </td>
                  <td>
                    <Person name={row.teacherName} code={row.teacherUsername} />
                  </td>
                  <td>
                    <Person name={row.studentName} code={row.studentUsername} />
                  </td>
                  <td>{row.document?.title ?? "—"}</td>
                  <td>
                    <Status enabled={row.linkEnabled} />
                  </td>
                  <td>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        aria-label="Sao chép link giáo viên"
                        disabled={!row.teacherPath}
                        onClick={() => void copySeat(row, "teacher")}
                      >
                        Link giáo viên
                      </button>
                      <button
                        type="button"
                        aria-label="Sao chép link học sinh"
                        disabled={!row.studentPath}
                        onClick={() => void copySeat(row, "student")}
                      >
                        Link học sinh
                      </button>
                      <button type="button" onClick={() => manage(row)}>
                        Quản lý link
                      </button>
                      <button type="button" onClick={() => history(row)}>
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
  );
}

export function AccountsSection({
  profileQuery,
  setProfileQuery,
  role,
  setRole,
  accountError,
  profiles,
  retry,
}: {
  profileQuery: string;
  setProfileQuery: (q: string) => void;
  role: string;
  setRole: (role: string) => void;
  accountError: boolean;
  profiles?: Account[];
  retry: () => void;
}) {
  return (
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
        <LoadError retry={() => retry()} />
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
                  <td>{item.role === "teacher" ? "Giáo viên" : "Học sinh"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.emptyList}>Không tìm thấy hồ sơ phù hợp.</p>
      )}
    </section>
  );
}
