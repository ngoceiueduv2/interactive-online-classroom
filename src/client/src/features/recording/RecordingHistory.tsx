import { useEffect, useState } from "react";
import { recordingRequest } from "./DriveChunkUploader";
import styles from "./recordingControl.module.css";

type Part = {
  id: string;
  number: number;
  bytes: number;
  seconds: number;
  status: string;
};
type Session = {
  id: string;
  startedAt: string;
  expiresAt: string;
  parts: Part[];
};

export function RecordingHistory({
  token,
  workspace,
}: {
  token?: string;
  workspace?: string;
}) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [sessions, setSessions] = useState<Session[]>();
  const [error, setError] = useState(false);
  const [salvageNotice, setSalvageNotice] = useState("");
  const [salvaging, setSalvaging] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const selected = sessions?.find((session) => session.id === selectedId);
  const path = workspace
    ? `/admin/workspaces/${workspace}/history`
    : "/history";
  useEffect(() => {
    if (!open) return;
    let current = true;
    const read = async () => {
      try {
        const response = await recordingRequest(token, path);
        if (!response.ok) throw new Error("History unavailable");
        const results: Session[] = await response.json();
        if (!current) return;
        setSessions(results);
        setError(false);
      } catch {
        if (current) setError(true);
      }
    };
    void read();
    const interval = window.setInterval(() => void read(), 15_000);
    return () => {
      current = false;
      window.clearInterval(interval);
    };
  }, [open, path, token, refresh]);

  async function remove(session: Session) {
    if (!window.confirm("Thu hồi quyền xem và xóa bản ghi này khỏi kho Drive?"))
      return;
    try {
      const response = await fetch(`/api/v1/recordings${path}/${session.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Deletion unavailable");
      if (selectedId === session.id) setSelectedId(undefined);
      setRefresh((value) => value + 1);
    } catch {
      setError(true);
    }
  }

  async function salvage(part: Part) {
    setSalvaging(part.id);
    setSalvageNotice("");
    try {
      const response = await recordingRequest(
        undefined,
        `/admin/workspaces/${workspace}/segments/${part.id}/salvage`,
        {},
      );
      setSalvageNotice(
        response.ok
          ? "Đã yêu cầu chốt phần Drive đã nhận."
          : response.status === 409
            ? "Giáo viên vẫn đang ghi tệp này."
            : "Chưa thể yêu cầu chốt tệp.",
      );
      setRefresh((value) => value + 1);
    } catch {
      setSalvageNotice("Chưa gửi được yêu cầu chốt tệp.");
    } finally {
      setSalvaging(undefined);
    }
  }

  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Các buổi học gần đây (30 ngày)</summary>
      {salvageNotice && <p role="status">{salvageNotice}</p>}
      {error && <p role="alert">Chưa tải được lịch sử bản ghi.</p>}
      {!error && !sessions && open && <p role="status">Đang tải bản ghi…</p>}
      {sessions?.length === 0 && <p>Chưa có bản ghi.</p>}
      {sessions?.length ? (
        <ul className={styles.history}>
          {sessions.map((session) => {
            const ready = session.parts.filter(
              (part) => part.status === "ready",
            );
            const seconds = ready.reduce((sum, part) => sum + part.seconds, 0);
            const bytes = ready.reduce((sum, part) => sum + part.bytes, 0);
            const days = Math.max(
              0,
              Math.ceil(
                (Date.parse(session.expiresAt) - Date.now()) / 86_400_000,
              ),
            );
            return (
              <li key={session.id}>
                <time dateTime={session.startedAt}>
                  {new Date(session.startedAt).toLocaleString("vi-VN", {
                    weekday: "long",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>{" "}
                <small>
                  {!seconds && ready.length > 0
                    ? "Chưa xác định thời lượng"
                    : seconds < 60
                      ? `${seconds} giây`
                      : `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`}{" "}
                  · còn {days} ngày
                  {workspace &&
                    ` · ${ready.length} phần · ${Math.round(bytes / 1048576)} MiB`}
                </small>
                <div>
                  {ready.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedId(session.id)}
                    >
                      Xem lại buổi học
                    </button>
                  )}
                  {ready.length !== session.parts.length && (
                    <span> Đang đồng bộ… </span>
                  )}
                  {workspace &&
                    session.parts
                      .filter(
                        (part) =>
                          part.status === "uploading" ||
                          part.status === "closing",
                      )
                      .map((part) => (
                        <button
                          key={part.id}
                          type="button"
                          disabled={!!salvaging}
                          onClick={() => void salvage(part)}
                        >
                          Thử chốt tệp {part.number}
                        </button>
                      ))}
                  {workspace && (
                    <button type="button" onClick={() => void remove(session)}>
                      Xóa sớm
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {selected && (
        <SessionPlaylistPlayer
          key={selected.id}
          parts={selected.parts.filter((part) => part.status === "ready")}
          token={token}
          close={() => setSelectedId(undefined)}
        />
      )}
    </details>
  );
}

function SessionPlaylistPlayer({
  parts,
  token,
  close,
}: {
  parts: Part[];
  token?: string;
  close: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<string>();
  const [nextReady, setNextReady] = useState<string>();
  const [rate, setRate] = useState(1);
  const [error, setError] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const id = parts[index]?.id;
  const next = parts[index + 1]?.id;
  useEffect(() => {
    if (!id) return;
    let current = true;
    const authorize = async (part: string) => {
      const response = await recordingRequest(
        token,
        `/segments/${part}/play`,
        {},
      );
      if (!response.ok) throw new Error("Playback unavailable");
    };
    const load = async () => {
      try {
        await authorize(id);
        if (current) {
          setLoaded(id);
          setError(false);
        }
        if (next)
          void authorize(next)
            .then(() => {
              if (current) setNextReady(next);
            })
            .catch(() => undefined);
      } catch {
        if (current) setError(true);
      }
    };
    void load();
    const renewal = window.setInterval(() => void load(), 6 * 60_000);
    return () => {
      current = false;
      window.clearInterval(renewal);
    };
  }, [id, next, token]);
  return (
    <section
      role="dialog"
      aria-label="Xem lại buổi học"
      className={styles.player}
    >
      <button type="button" onClick={close}>
        Đóng bản ghi
      </button>
      {id === loaded && (
        <a
          href={`/api/v1/recordings/segments/${id}/stream`}
          download={`Buoi-hoc-phan-${parts[index].number}.webm`}
        >
          Tải bản ghi về máy
        </a>
      )}
      <label>
        Phần{" "}
        <select
          aria-label="Phần bản ghi"
          value={index}
          onChange={(event) => {
            setAutoplay(false);
            setIndex(Number(event.target.value));
          }}
        >
          {parts.map((part, i) => (
            <option key={part.id} value={i}>
              Phần {part.number}
            </option>
          ))}
        </select>
      </label>
      <label>
        Tốc độ{" "}
        <select
          aria-label="Tốc độ phát"
          value={rate}
          onChange={(event) => setRate(Number(event.target.value))}
        >
          {[0.75, 1, 1.25, 1.5, 2].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      {next && nextReady === next && (
        <video
          src={`/api/v1/recordings/segments/${next}/stream`}
          preload="metadata"
          hidden
        />
      )}
      {error ? (
        <p role="alert">Không mở được bản ghi.</p>
      ) : id !== loaded ? (
        <p role="status">Đang mở bản ghi…</p>
      ) : (
        <video
          key={id}
          src={`/api/v1/recordings/segments/${id}/stream`}
          controls
          preload="metadata"
          autoPlay={autoplay}
          ref={(player) => {
            if (player) player.playbackRate = rate;
          }}
          onEnded={() => {
            if (next) {
              setAutoplay(true);
              setIndex(index + 1);
            }
          }}
          onError={() => setError(true)}
        />
      )}
    </section>
  );
}
