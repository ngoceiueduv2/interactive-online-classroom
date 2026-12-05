import { useEffect, useState } from "react";
import { recordingRequest } from "../recording/DriveChunkUploader";
import styles from "./admin.module.css";

type ActiveClass = {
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
};
type Live = {
  classes: ActiveClass[];
  uploading?: Record<string, number>;
  configured: boolean;
};
const mib = (bytes: number) => Math.round(bytes / 1048576);

export function LiveRecordingOverview() {
  const [now, setNow] = useState(Date.now);
  const [live, setLive] = useState<Live>();
  const [quota, setQuota] = useState<{ used: number; limit: number | null }>();
  const [driveNeedsAuthorization, setDriveNeedsAuthorization] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const read = async () => {
      try {
        const response = await recordingRequest(undefined, "/admin/live");
        if (!response.ok) throw new Error("Live classes unavailable");
        const data: Live = await response.json();
        if (active) {
          setLive(data);
          setError(false);
        }
      } catch {
        if (active) setError(true);
      }
    };
    const readQuota = async () => {
      try {
        const response = await recordingRequest(undefined, "/admin/quota");
        if (response.status === 200) {
          const result = await response.json();
          if (active) {
            setQuota(result);
            setDriveNeedsAuthorization(false);
          }
        } else if (response.status === 503) {
          const detail = await response.json().catch(() => null);
          if (active) {
            setQuota(undefined);
            if (detail?.status === "authorization_required")
              setDriveNeedsAuthorization(true);
          }
        }
      } catch {
        if (active) setQuota(undefined);
      }
    };
    void read();
    void readQuota();
    const refresh = window.setInterval(() => {
      if (!document.hidden) void read();
    }, 10_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const capacity = window.setInterval(() => {
      if (!document.hidden) void readQuota();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
      window.clearInterval(clock);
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
          {live?.classes.length === 0 && <p>Hiện chưa có lớp đang mở.</p>}
          {!!live?.classes.length && (
            <p>{live.classes.length} lớp đang kết nối</p>
          )}
        </div>
        <div className={styles.liveDrive}>
          {live && !live.configured && <p>Kho Google Drive chưa bật.</p>}
          {quota && (
            <p>
              Kho Drive đã dùng {mib(quota.used)} MiB
              {quota.limit ? ` / ${mib(quota.limit)} MiB` : ""}
              {quota.limit && quota.used >= quota.limit * 0.85
                ? " · Sắp đầy"
                : ""}
            </p>
          )}
        </div>
      </div>
      {driveNeedsAuthorization && (
        <p role="status" className={styles.liveWarning}>
          Kho Google Drive cần cấp lại quyền. Phòng học vẫn hoạt động. Quản trị
          viên hãy cấp lại quyền cho tài khoản lưu trữ và cập nhật refresh
          token.
        </p>
      )}
      {live && live.classes.length > 0 && (
        <ul className={styles.liveList}>
          {live.classes.map((room) => {
            const seconds = Math.max(
              0,
              Math.floor((now - Date.parse(room.startedAt)) / 1000),
            );
            const committed = live.uploading?.[room.workspaceId];
            return (
              <li key={room.workspaceId}>
                <strong>
                  {room.label || `Lớp ${room.workspaceId.slice(0, 8)}`}
                </strong>{" "}
                · {room.teacher} và {room.student} ·{" "}
                {room.teacherOnline && room.studentOnline
                  ? "Đủ 2 người"
                  : room.teacherOnline
                    ? "Chỉ có giáo viên"
                    : "Học sinh đang tự học"}
                {" · "}
                {Math.floor(seconds / 60)} phút {seconds % 60} giây · Học cùng{" "}
                {Math.floor(room.pairedSeconds / 60)} phút
                {room.book &&
                  ` · ${room.book.title}${room.page ? ` · ${room.page}` : ""}`}
                {live.configured &&
                  room.teacherOnline &&
                  (room.teacherRecording
                    ? committed === undefined
                      ? " · Đang chờ kho Drive"
                      : ` · Đang ghi, đã tải ${mib(committed)} MiB`
                    : " · Chưa ghi hình")}
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
      const response = await fetch("/api/v1/recordings" + path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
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
