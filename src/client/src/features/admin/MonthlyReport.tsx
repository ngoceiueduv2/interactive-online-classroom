import { useEffect, useState } from "react";
import styles from "./admin.module.css";

type ReportRow = {
  workspaceId: string;
  label: string | null;
  teacherName: string;
  studentName: string;
  lessonCount: number;
  pairedSeconds: number;
};
type Group = "class" | "teacher" | "student";
type PersonRow = {
  id: string;
  name: string;
  code?: string;
  lessonCount: number;
  pairedSeconds: number;
};
type Report = { month: string; totalSeconds: number } & (
  | { group: "class"; rows: ReportRow[] }
  | { group: "teacher" | "student"; rows: PersonRow[] }
);
const grouping = { class: "Lớp", teacher: "Giáo viên", student: "Học sinh" };
const monthFormat = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  timeZone: "Asia/Bangkok",
});
const numberFormat = new Intl.NumberFormat("vi-VN");
const currentMonth = () => monthFormat.format(new Date());

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [
    hours && `${numberFormat.format(hours)} giờ`,
    minutes && `${minutes} phút`,
    (remainder || (!hours && !minutes)) && `${remainder} giây`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function MonthlyReport({ expired }: { expired: () => void }) {
  const [month, setMonth] = useState(currentMonth);
  const [group, setGroup] = useState<Group>("class");
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);

  useEffect(() => {
    if (!month) return;
    const request = new AbortController();
    setError(false);
    setReport(undefined);
    const query = new URLSearchParams({ month, group });
    void fetch("/api/v1/reports/monthly?" + query, {
      signal: request.signal,
    })
      .then(async (response) => {
        if (request.signal.aborted) return;
        if (response.status === 401) return expired();
        if (!response.ok) throw new Error();
        const data = (await response.json()) as Report;
        if (!request.signal.aborted) setReport(data);
      })
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, [expired, month, group, revision]);

  async function download() {
    setDownloadError(false);
    setDownloading(true);
    try {
      const response = await fetch(
        "/api/v1/reports/monthly.csv?" + new URLSearchParams({ month, group }),
      );
      if (response.status === 401) return expired();
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `ilw-bao-cao-${month}${group === "class" ? "" : `-${group}`}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  }

  const active =
    report?.month === month && report.group === group ? report : undefined;
  return (
    <section className={styles.listCard} aria-label="Báo cáo học theo tháng">
      <div className={styles.filters}>
        <label className={styles.month}>
          Tháng báo cáo
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            disabled={downloading}
          />
        </label>
        <label>
          Xem theo
          <select
            value={group}
            onChange={(event) => setGroup(event.target.value as Group)}
            disabled={downloading}
          >
            <option value="class">Lớp</option>
            <option value="teacher">Giáo viên</option>
            <option value="student">Học sinh</option>
          </select>
        </label>
        <button
          type="button"
          className={styles.primary}
          disabled={!active || downloading}
          onClick={() => void download()}
        >
          {downloading ? "Đang tải…" : "Tải CSV"}
        </button>
      </div>
      <p className={styles.reportHint}>
        Giờ Việt Nam (UTC+7). Báo cáo tính thời lượng cả hai cùng có mặt trong
        tháng đã chọn.
      </p>
      {downloadError && (
        <p className={styles.reportHint} role="alert">
          Chưa tải được CSV. Hãy thử lại.
        </p>
      )}
      {!month ? (
        <p className={styles.emptyList}>Chọn tháng để xem báo cáo.</p>
      ) : error ? (
        <div className={styles.emptyList}>
          <p role="status">Chưa tải được báo cáo.</p>
          <button type="button" onClick={() => setRevision(revision + 1)}>
            Tải lại
          </button>
        </div>
      ) : !active ? (
        <p className={styles.emptyList} role="status">
          Đang tổng hợp…
        </p>
      ) : !active.rows.length ? (
        <p className={styles.emptyList}>
          Tháng này chưa có buổi học có dữ liệu thời lượng.
        </p>
      ) : (
        <>
          <dl className={styles.totals}>
            <div>
              <dt>{grouping[group]} có buổi học</dt>
              <dd>{numberFormat.format(active.rows.length)}</dd>
            </div>
            <div>
              <dt>Số buổi</dt>
              <dd>
                {numberFormat.format(
                  active.rows.reduce(
                    (total, row) => total + row.lessonCount,
                    0,
                  ),
                )}
              </dd>
            </div>
            <div>
              <dt>Thời lượng học</dt>
              <dd>{duration(active.totalSeconds)}</dd>
            </div>
          </dl>
          <div className={styles.tableScroll}>
            {active.group === "class" ? (
              <table>
                <thead>
                  <tr>
                    <th>Lớp</th>
                    <th>Giáo viên</th>
                    <th>Học sinh</th>
                    <th>Số buổi</th>
                    <th>Thời lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {active.rows.map((row) => (
                    <tr key={row.workspaceId}>
                      <td>
                        <strong>
                          {row.label ||
                            "Lớp " + row.workspaceId.slice(0, 8).toUpperCase()}
                        </strong>
                      </td>
                      <td>{row.teacherName}</td>
                      <td>{row.studentName}</td>
                      <td>{numberFormat.format(row.lessonCount)}</td>
                      <td>{duration(row.pairedSeconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>{grouping[active.group]}</th>
                    <th>Số buổi</th>
                    <th>Thời lượng</th>
                  </tr>
                </thead>
                <tbody>
                  {active.rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.name}</strong>
                        {row.code && <div>{row.code}</div>}
                      </td>
                      <td>{numberFormat.format(row.lessonCount)}</td>
                      <td>{duration(row.pairedSeconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
}
