import { useEffect, useState } from "react";
import {
  recordingRequest,
  recordingStorageIssue,
  type DriveIssue,
} from "../recording/DriveChunkUploader";
import { formatRecordingSize } from "../recording/recordingSize";
import styles from "./admin.module.css";

export type ActiveClass = {
  workspaceId: string;
  label?: string;
  teacher: string;
  student: string;
  startedAt: string;
  pairedSeconds: number;
  teacherOnline: boolean;
  studentOnline: boolean;
  book?: { title: string };
  page?: string;
  teacherRecording: boolean;
  cloudRecordingEnabled: boolean;
  recordingStorageIssue?: DriveIssue;
};
type Live = {
  classes: ActiveClass[];
  uploading?: Record<string, number>;
  savedParts?: Record<string, number>;
  configured: boolean;
};
const mib = (bytes: number) => Math.round(bytes / 1048576);
const storageIssueText: Record<DriveIssue, string> = {
  authorization_required: "Kho Google Drive cần cấp lại quyền",
  quota_exceeded: "Kho Drive đã đầy",
  storage_permission: "Ứng dụng thiếu quyền ghi vào kho Drive",
  classroom_permission: "Cần kiểm tra quyền ghi của lớp",
  unavailable: "Kết nối với kho Drive tạm gián đoạn",
};

export function useLiveClasses(enabled: boolean) {
  const [snapshot, setSnapshot] = useState<{ data: Live; received: number }>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const lifetime = new AbortController();
    const read = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const response = await fetch("/api/v1/recordings/admin/live", {
          cache: "no-store",
          signal: AbortSignal.any([
            lifetime.signal,
            AbortSignal.timeout(8_000),
          ]),
        });
        if (!response.ok) throw new Error("Live classes unavailable");
        const data: Live = await response.json();
        if (!lifetime.signal.aborted) {
          setSnapshot({ data, received: Date.now() });
          setError(false);
        }
      } catch {
        if (!lifetime.signal.aborted) setError(true);
      } finally {
        busy = false;
      }
    };
    void read();
    const refresh = window.setInterval(() => void read(), 10_000);
    const refreshOnVisible = () => void read();
    document.addEventListener("visibilitychange", refreshOnVisible);
    return () => {
      lifetime.abort();
      window.clearInterval(refresh);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, [enabled, revision]);
  return { snapshot, error, refresh: () => setRevision((value) => value + 1) };
}

function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, []);
  return now;
}

const duration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, "0");
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${minutes}:${remainder}` : `${minutes}:${remainder}`;
};

export function ClassActivity({
  room,
  received,
  known,
}: {
  room?: ActiveClass;
  received?: number;
  known: boolean;
}) {
  const both = room?.teacherOnline && room.studentOnline;
  const label = !known
    ? "Chưa rõ"
    : both
      ? "Đang học"
      : room?.teacherOnline
        ? "Giáo viên đang chờ"
        : room?.studentOnline
          ? "Đang tự học"
          : "Đã dừng";
  return (
    <span
      className={styles.activity}
      data-active={known && !!room}
      data-paired={known && !!both}
    >
      <span className={styles.activityDot} aria-hidden="true" />
      <span>{label}</span>
      {known && both && room && received !== undefined && (
        <PairedTime seconds={room.pairedSeconds} received={received} />
      )}
    </span>
  );
}

function PairedTime({
  seconds,
  received,
}: {
  seconds: number;
  received: number;
}) {
  const now = useClock();
  return (
    <time title="Thời gian hai người học cùng nhau">
      {duration(seconds + Math.max(0, Math.floor((now - received) / 1000)))}
    </time>
  );
}

export function LiveRecordingOverview({
  snapshot,
  error,
  refresh,
}: ReturnType<typeof useLiveClasses>) {
  const live = snapshot?.data;
  const now = useClock();
  const [quota, setQuota] = useState<{ used: number; limit: number | null }>();
  const [quotaIssue, setQuotaIssue] = useState<DriveIssue>();
  const [folder, setFolder] = useState<{
    folderId: string;
    writable: boolean;
  }>();
  const [folderCheck, setFolderCheck] = useState("");
  async function checkFolder() {
    setFolder(undefined);
    setFolderCheck("Đang kiểm tra…");
    try {
      const response = await recordingRequest(undefined, "/admin/folder");
      if (response.status !== 200) {
        setFolderCheck(
          storageIssueText[await recordingStorageIssue(response)] + ".",
        );
        return;
      }
      setFolder(await response.json());
      setFolderCheck("");
    } catch {
      setFolderCheck("Chưa kiểm tra được thư mục ghi Drive.");
    }
  }
  useEffect(() => {
    let active = true;
    const readQuota = async () => {
      try {
        const response = await recordingRequest(undefined, "/admin/quota");
        if (response.status === 200) {
          const result = await response.json();
          if (active) {
            setQuota(result);
            setQuotaIssue(undefined);
          }
        } else {
          const issue =
            response.status === 204
              ? undefined
              : await recordingStorageIssue(response);
          if (active) {
            setQuota(undefined);
            setQuotaIssue(issue);
          }
        }
      } catch {
        if (active) {
          setQuota(undefined);
          setQuotaIssue("unavailable");
        }
      }
    };
    void readQuota();
    const capacity = window.setInterval(() => {
      if (!document.hidden) void readQuota();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(capacity);
    };
  }, []);
  return (
    <section
      aria-label="Lớp đang học ngay lúc này"
      className={styles.livePanel}
    >
      <div className={styles.liveTop}>
        <div>
          <h2>Lớp đang học ngay lúc này</h2>
          {error && <p role="status">Chưa cập nhật được trạng thái lớp.</p>}
          {!error && live?.classes.length === 0 && (
            <p>Hiện chưa có lớp đang mở.</p>
          )}
          {!error && !!live?.classes.length && (
            <p>{live.classes.length} lớp đang kết nối</p>
          )}
        </div>
        <div className={styles.liveDrive}>
          {live && !live.configured && <p>Kho Google Drive chưa bật.</p>}
          {quota && (
            <p>
              Kho Drive đã dùng {mib(quota.used)} MiB
              {quota.limit ? ` / ${mib(quota.limit)} MiB` : ""}
              {quota.limit && quota.used >= quota.limit
                ? " · Đã đầy"
                : quota.limit && quota.used >= quota.limit * 0.85
                  ? " · Sắp đầy"
                  : ""}
            </p>
          )}
          {live?.configured && (
            <button type="button" onClick={() => void checkFolder()}>
              Kiểm tra thư mục ghi
            </button>
          )}
          {folderCheck && <p role="status">{folderCheck}</p>}
          {folder && (
            <p role="status">
              <a
                href={`https://drive.google.com/drive/folders/${encodeURIComponent(folder.folderId)}`}
                target="_blank"
                rel="noreferrer"
              >
                Mở thư mục gốc
              </a>
              {" · "}
              {folder.writable ? "Có quyền ghi" : "Ứng dụng chưa có quyền ghi"}
            </p>
          )}
        </div>
      </div>
      {quotaIssue && (
        <p role="status" className={styles.liveWarning}>
          {storageIssueText[quotaIssue]}.{" "}
          {quotaIssue === "authorization_required" &&
            "Cấp lại quyền cho tài khoản lưu trữ và cập nhật refresh token."}
        </p>
      )}
      {!error && live && live.classes.length > 0 && (
        <ul className={styles.liveList}>
          {live.classes.map((room) => {
            const seconds = Math.max(
              0,
              Math.floor((now - Date.parse(room.startedAt)) / 1000),
            );
            const committed = live.uploading?.[room.workspaceId];
            const saved = live.savedParts?.[room.workspaceId] ?? 0;
            return (
              <li key={room.workspaceId}>
                <strong>
                  {room.label || `Lớp ${room.workspaceId.slice(0, 8)}`}
                </strong>{" "}
                · {room.teacher} và {room.student} ·{" "}
                <ClassActivity
                  room={room}
                  received={snapshot?.received}
                  known
                />
                <span title="Thời gian phòng đã mở">
                  {" "}
                  · Mở {duration(seconds)}
                </span>
                {room.book &&
                  ` · ${room.book.title}${room.page ? ` · ${room.page}` : ""}`}
                {live.configured &&
                  (room.teacherRecording ? (
                    committed === undefined && room.recordingStorageIssue ? (
                      " · Đang ghi trên máy giáo viên"
                    ) : committed === undefined ? (
                      " · Đang chờ kho Drive"
                    ) : committed > 0 ? (
                      ` · Đang ghi, Drive đã nhận ${formatRecordingSize(committed)}`
                    ) : (
                      " · Đang ghi, Drive đang chờ dữ liệu"
                    )
                  ) : committed !== undefined ? (
                    " · Chờ chốt bản ghi trên Drive"
                  ) : room.cloudRecordingEnabled ? (
                    room.teacherOnline && room.studentOnline ? (
                      " · Chờ máy giáo viên bắt đầu ghi"
                    ) : (
                      " · Ghi tự động khi đủ hai người"
                    )
                  ) : (
                    <EnableLiveRecording
                      workspace={room.workspaceId}
                      refresh={refresh}
                    />
                  ))}
                {room.recordingStorageIssue && (
                  <span> · {storageIssueText[room.recordingStorageIssue]}</span>
                )}
                {live.configured && saved > 0 && ` · ${saved} tệp đã lưu`}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EnableLiveRecording({
  workspace,
  refresh,
}: {
  workspace: string;
  refresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  async function enable() {
    setSaving(true);
    setError(false);
    try {
      const response = await recordingRequest(
        undefined,
        `/admin/workspaces/${workspace}/settings`,
        { enabled: true },
      );
      if (!response.ok) throw new Error("Settings unavailable");
      refresh();
    } catch {
      setSaving(false);
      setError(true);
    }
  }
  return (
    <span className={styles.liveRecordingOptIn}>
      <button type="button" disabled={saving} onClick={() => void enable()}>
        {saving ? "Đang bật…" : "Bật ghi tự động"}
      </button>
      {error && <span role="alert">Chưa bật được ghi.</span>}
    </span>
  );
}

export function WorkspaceRecordingSettings({
  workspace,
}: {
  workspace: string;
}) {
  const [settings, setSettings] = useState<{
    configured: boolean;
    enabled: boolean;
  }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const path = `/admin/workspaces/${workspace}/settings`;
  useEffect(() => {
    let current = true;
    void recordingRequest(undefined, path)
      .then(async (response) => {
        if (!response.ok) throw new Error("Settings unavailable");
        const result = await response.json();
        if (current) setSettings(result);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
    };
  }, [path]);
  async function toggle(enabled: boolean) {
    setSaving(true);
    setError(false);
    try {
      const response = await recordingRequest(undefined, path, { enabled });
      if (!response.ok) throw new Error("Settings unavailable");
      setSettings((previous) => previous && { ...previous, enabled });
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <section aria-label="Ghi hình buổi học">
      <h3>Ghi hình buổi học</h3>
      {settings && (
        <label>
          <input
            type="checkbox"
            checked={settings.enabled}
            disabled={!settings.configured || saving}
            onChange={(event) => void toggle(event.target.checked)}
          />{" "}
          Cho phép ghi và lưu lên Drive
        </label>
      )}
      {settings && !settings.configured && <p>Kho Google Drive chưa bật.</p>}
      {error && <p role="alert">Chưa cập nhật được cài đặt ghi hình.</p>}
    </section>
  );
}
